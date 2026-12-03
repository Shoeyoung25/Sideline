// Copies the game into native/www, the folder the iPhone app is built from (Capacitor's webDir).
// Cloudflare serves the repo root as it is (the game files there are built from src/ and committed, see CODE.md). The app gets the same files, minus
// everything that is not part of the game (tests, research, tooling, this native project itself).
// npm run build (in native/)
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = join(dirname(fileURLToPath(import.meta.url)), '..'), root = join(here, '..');
const out = join(here, 'www');
const SKIP = new Set(['native', 'node_modules', 'scripts', 'tests', 'research', 'docs', 'wrangler.jsonc', 'database.rules.json',
  '_headers', 'README.md', 'SETUP.md', 'APP.md', 'README.txt', 'CODE.md', 'src', 'classic', 'package.json', 'package-lock.json', 'tsconfig.json', '.shots']);
const keep = (name) => !name.startsWith('.') && !SKIP.has(name);

rmSync(out, { recursive: true, force: true });
mkdirSync(out);
for (const name of readdirSync(root)) if (keep(name)) cpSync(join(root, name), join(out, name), { recursive: true, filter: (src) => !SKIP.has(src.split(/[\\/]/).pop()) || src === join(root, name) });

// Every file index.html loads must be in the app, or it opens on a blank screen with no network to fall back on.
const html = readFileSync(join(out, 'index.html'), 'utf8');
const wanted = new Set();
for (const m of html.matchAll(/['"]([\w./-]+\.(?:js|css|woff2?|png|json|webmanifest))(?:\?[^'"]*)?['"]/g)) if (!/^https?:|^\/\//.test(m[1])) wanted.add(m[1].replace(/^\.\//, ''));
const missing = [...wanted].filter((f) => !existsSync(join(out, f)));
if (missing.length) { console.error('www is missing files index.html loads: ' + missing.join(', ')); process.exit(1); }
const n = (d) => readdirSync(d).reduce((s, f) => s + (statSync(join(d, f)).isDirectory() ? n(join(d, f)) : 1), 0);
console.log('www ready: ' + n(out) + ' files');
