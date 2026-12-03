// Module checks. Names: every name a module uses is defined or imported (see the end).
// Load order: every value a module uses while it loads (not inside a function) must come from a module that has
// already finished loading. Splitting one big script into modules can break this quietly: an import cycle makes the
// importing module run first, and the value it reads is still undefined. This walks the imports the way ES modules
// (and the bundler) do and fails on any such read.
// node tests/modorder.mjs
import ts from 'typescript';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..'), src = join(root, 'src');
const alias = (spec) => spec.startsWith('@sl/') ? join(src, spec.slice(4), 'index.ts') : null;
const mods = new Map(); // file -> { imports: [{ file, names: Map(local -> exported) }], exportsVar: Set, sf }

function load(file) {
  if (mods.has(file)) return mods.get(file);
  const sf = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.ES2020, true);
  const m = { file, imports: [], vars: new Set(), fns: new Set(), sf }; mods.set(file, m);
  sf.statements.forEach((st) => {
    if (ts.isImportDeclaration(st) || (ts.isExportDeclaration(st) && st.moduleSpecifier)) {
      const spec = st.moduleSpecifier.text, f = alias(spec) || resolve(dirname(file), spec + (spec.endsWith('.ts') ? '' : '.ts'));
      const names = new Map();
      const nb = ts.isImportDeclaration(st) ? st.importClause && st.importClause.namedBindings : null;
      if (nb && ts.isNamedImports(nb)) nb.elements.forEach((e) => names.set(e.name.text, (e.propertyName || e.name).text));
      if (existsSync(f)) m.imports.push({ file: f, names });
    }
    if (ts.isFunctionDeclaration(st) && st.name && st.modifiers && st.modifiers.some((x) => x.kind === ts.SyntaxKind.ExportKeyword)) m.fns.add(st.name.text);
    if (ts.isVariableStatement(st) && st.modifiers && st.modifiers.some((x) => x.kind === ts.SyntaxKind.ExportKeyword))
      st.declarationList.declarations.forEach((d) => ts.isIdentifier(d.name) && m.vars.add(d.name.text));
  });
  m.imports.forEach((i) => load(i.file));
  return m;
}

// evaluation order of ES modules: depth first over imports in source order, a module runs after its imports
function order(entry) {
  const seen = new Set(), out = [];
  (function visit(f) { if (seen.has(f)) return; seen.add(f); mods.get(f).imports.forEach((i) => visit(i.file)); out.push(f); })(entry);
  return out;
}

// identifiers a module reads while it loads: anything outside a function body
function loadTimeReads(sf) {
  const reads = new Set();
  (function walk(n, inFn) {
    if (ts.isFunctionLike(n) && n.body) { return; }
    if (ts.isIdentifier(n) && !inFn) {
      const p = n.parent;
      const isProp = p && ts.isPropertyAccessExpression(p) && p.name === n;
      const isKey = p && (ts.isPropertyAssignment(p) && p.name === n);
      const isDecl = p && ((ts.isVariableDeclaration(p) && p.name === n) || ts.isImportSpecifier(p) || ts.isFunctionDeclaration(p));
      if (!isProp && !isKey && !isDecl) reads.add(n.text);
    }
    ts.forEachChild(n, (c) => walk(c, inFn));
  })(sf, false);
  return reads;
}

// calls a module makes while it loads to a function imported from another part of its own package (that function may read
// state its module has not set up yet: the order parts load in is not the order they are listed in)
function loadTimeCalls(sf, local) {
  const out = [];
  (function walk(n) {
    if (ts.isFunctionLike(n) && n.body) return;
    if (ts.isCallExpression(n) && ts.isIdentifier(n.expression) && local.has(n.expression.text)) out.push(n.getText().slice(0, 60).replace(/\s+/g, ' '));
    ts.forEachChild(n, walk);
  })(sf);
  return out;
}

const entries = readdirSync(src).map((p) => join(src, p, 'index.ts')).filter(existsSync);
entries.push(...['worker.ts'].map((f) => join(src, 'sim', f)).filter(existsSync));
let bad = 0;
for (const entry of entries) {
  load(entry);
  const ord = order(entry), pos = new Map(ord.map((f, i) => [f, i]));
  for (const f of ord) {
    const m = mods.get(f), reads = loadTimeReads(m.sf);
    for (const imp of m.imports) {
      const from = mods.get(imp.file);
      if (!f.endsWith('index.ts') && !imp.file.endsWith('index.ts') && dirname(imp.file) === dirname(f)) {
        loadTimeCalls(m.sf, new Set([...imp.names].filter(([, e]) => from.fns.has(e)).map(([l]) => l))).forEach((c) => { bad++; console.log('FAIL ' + f.slice(root.length + 1) + ' calls ' + c + ' while loading: inside a package only index.ts may call into the other parts, once they have all loaded'); });
      }
      for (const [local, exported] of imp.names) {
        if (!reads.has(local) || !from.vars.has(exported)) continue;
        if (pos.get(imp.file) > pos.get(f)) { bad++; console.log('FAIL ' + f.slice(root.length + 1) + ' reads ' + exported + ' from ' + imp.file.slice(root.length + 1) + ' while loading, before that module has run'); }
      }
    }
  }
}
// Every name a module uses must be defined or imported. The parts ported from V1 start with // @ts-nocheck, which hides
// TypeScript's "Cannot find name" too, so check that here with the line taken out.
{
  const files = [...mods.keys()], host = ts.createCompilerHost({});
  const read = host.readFile.bind(host); host.readFile = (f) => { const s = read(f); return s != null && f.startsWith(src) ? s.replace(/^\/\/ @ts-nocheck\n/, '') : s; };
  const paths = {}; readdirSync(src).forEach((p) => { if (existsSync(join(src, p, 'index.ts'))) paths['@sl/' + p] = [join(src, p, 'index.ts')]; });
  const prog = ts.createProgram(files, { noEmit: true, allowJs: false, target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.ESNext, moduleResolution: ts.ModuleResolutionKind.Bundler, lib: ['lib.es2022.d.ts', 'lib.dom.d.ts'], types: [], baseUrl: root, paths }, host);
  ts.getPreEmitDiagnostics(prog).filter((d) => d.code === 2304 || d.code === 2552 || d.code === 2305 || d.code === 2307 || d.code === 2724).forEach((d) => {
    bad++; const at = d.file ? d.file.fileName.slice(root.length + 1) + ':' + (d.file.getLineAndCharacterOfPosition(d.start).line + 1) : '';
    console.log('FAIL ' + at + ' ' + ts.flattenDiagnosticMessageText(d.messageText, ' '));
  });
}
console.log(bad ? '\n' + bad + ' module problem(s).' : 'Modules are sound (names and load order): ' + mods.size + ' modules.');
process.exitCode = bad ? 1 : 0;
