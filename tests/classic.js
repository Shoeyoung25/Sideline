// Classic (V1) side by side: the frozen V1 engine in classic/v1 and the engine the site serves now (built from src/) must
// play the same 400 seeded possessions identically, frame for frame. Also checks classic/v1 itself was never edited.
// When V2 engine upgrades arrive behind a switch, this runs with the switch off.   node tests/classic.js
const path = require('path'), fs = require('fs'), crypto = require('crypto'), { execFileSync } = require('child_process');
const root = path.join(__dirname, '..'), fp = path.join(__dirname, 'lib', 'fingerprint.js');
let bad = 0;
const want = {}; fs.readFileSync(path.join(root, 'classic', 'README.md'), 'utf8').replace(/\| (v1\/\w+\.js) \| ([0-9a-f]{64}) \|/g, (m, f, s) => { want[f] = s; });
['v1/data.js', 'v1/engine.js', 'v1/coach.js'].forEach((f) => {
  const got = crypto.createHash('sha256').update(fs.readFileSync(path.join(root, 'classic', f))).digest('hex');
  if (got !== want[f]) { bad++; console.log('FAIL classic/' + f + ' was edited (sha256 ' + got.slice(0, 12) + ', expected ' + String(want[f]).slice(0, 12) + ')'); }
});
// the frozen V1 engine copy in src/engine-v1 (V1 games play on it): its .ts files, hashed in path order, must match its README
(() => {
  const dir = path.join(root, 'src', 'engine-v1'), files = [];
  (function walk(d) { fs.readdirSync(d, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1)).forEach((e) => { const f = path.join(d, e.name); if (e.isDirectory()) walk(f); else if (e.name.endsWith('.ts')) files.push(f); }); })(dir);
  const h = crypto.createHash('sha256'); files.forEach((f) => { h.update(path.relative(dir, f)); h.update(fs.readFileSync(f)); });
  const got = h.digest('hex'), want = (/engine-v1 sha256: ([0-9a-f]{64})/.exec(fs.readFileSync(path.join(dir, 'README.md'), 'utf8')) || [])[1];
  if (got !== want) { bad++; console.log('FAIL src/engine-v1 was edited (sha256 ' + got.slice(0, 12) + ', expected ' + String(want).slice(0, 12) + '): the frozen V1 engine never changes'); }
})();
const run = (dir) => JSON.parse(execFileSync(process.execPath, [fp, dir], { encoding: 'utf8' }).trim().split('\n').pop());
const a = run(path.join(root, 'classic', 'v1')), b = run(root);
if (a.hash !== b.hash) { bad++; console.log('FAIL the current engine plays differently from Classic V1 (ppp ' + b.ppp + ' vs ' + a.ppp + ')'); }
console.log(bad ? '\n' + bad + ' classic check(s) failed.' : 'Current engine matches Classic V1 on ' + a.n + ' possessions (' + a.hash.slice(0, 12) + ', ppp ' + a.ppp + ').');
process.exitCode = bad ? 1 : 0;
