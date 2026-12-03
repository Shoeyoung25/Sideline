// Load TypeScript from src/ in a Node test: bundles one entry (with the @sl/* package names) to a temporary CommonJS file
// and requires it. The bundle has its own copy of whatever it imports, like the sim worker does.
//   const { Recorder, runPossession } = require('./lib/src.js')('src/sim/index.ts');
const path = require('path'), fs = require('fs'), os = require('os');
const ROOT = path.join(__dirname, '..', '..');
module.exports = function loadSrc(entry) {
  const esbuild = require(path.join(ROOT, 'node_modules', 'esbuild'));
  const alias = {}; fs.readdirSync(path.join(ROOT, 'src')).forEach((p) => { const f = path.join(ROOT, 'src', p, 'index.ts'); if (fs.existsSync(f)) alias['@sl/' + p] = f; });
  const out = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'sl-src-')), 'bundle.cjs');
  esbuild.buildSync({ entryPoints: [path.join(ROOT, entry)], bundle: true, platform: 'node', format: 'cjs', outfile: out, alias, logLevel: 'error' });
  return require(out);
};
