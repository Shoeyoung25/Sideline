// Statistical equivalence for the V2 engine: does a change that is meant to keep the game the same (a rule written more generally,
// a topic moved to its own module) still play like the saved baseline? tests/v2print.js answers "exactly the same"; this answers
// "the same within the noise", for changes that move individual trips but should not move the game.
//   node tests/equiv.js [possessions per seed]    compare with tests/equiv-baseline.json (default 2000 on each of 9 seeds)
//   node tests/equiv.js --save                    save a new baseline (do this on the commit you compare against)
// The 9 seeds are the ones the V2 bands are judged on (99/7/123, 11/22/33, 41/52/63). Each measure is compared seed by seed
// (paired: the same seed deals the same first teams), and fails only when the shift is both clear (a paired t over 3.5) and bigger
// than the measure's own tolerance, so a real move fails and seed noise does not.
const path = require('path'), fs = require('fs'), B = require('./balance.js');
const FILE = path.join(__dirname, 'equiv-baseline.json'), SEEDS = [99, 7, 123, 11, 22, 33, 41, 52, 63];
const args = process.argv.slice(2), save = args.includes('--save'), N = +(args.find((a) => /^\d+$/.test(a)) || 2000);
// [key, label, tolerance]: the smallest shift that matters for the game
const M = [
  ['ppp', 'Points per possession', 0.02], ['efg', 'Effective FG%', 0.01], ['tov', 'Turnovers per possession', 0.008], ['orb', 'Offensive rebound %', 0.012],
  ['ftr', 'Free throws per FGA', 0.015], ['par3', 'Three-point attempt share', 0.012], ['p3', 'Three-point %', 0.01], ['prim', 'At the rim FG%', 0.012],
  ['fmid', 'Mid-range share', 0.012], ['pmid', 'Mid-range FG%', 0.015], ['ctgap', 'Contest gap (open minus tight, expected)', 0.01], ['dur', 'Trip length (s)', 0.3],
  ['x.frim', 'Rim share of shots', 0.012], ['x.fcorner', 'Corner share of threes', 0.02], ['x.fpull3', 'Pull-up share of threes', 0.02], ['x.fga', 'Shots per possession', 0.02],
  ['x.trips', 'Free throw trips per possession', 0.01], ['x.cs3', 'Catch and shoot 3P%', 0.012], ['x.pullup3', 'Pull-up 3P%', 0.02]
];
const val = (r, k) => (k.startsWith('x.') ? +r.extra[k.slice(2)] : r[k]);
const t0 = Date.now(), now = SEEDS.map((s) => { const r = B.summarize(B.run(N, s, { v2: true })); const o = {}; M.forEach(([k]) => { o[k] = val(r, k); }); return o; });
const secs = ((Date.now() - t0) / 1000).toFixed(0);
if (save) { fs.writeFileSync(FILE, JSON.stringify({ n: N, seeds: SEEDS, runs: now }, null, 1) + '\n'); console.log('Saved the equivalence baseline: ' + N + ' possessions on each of ' + SEEDS.length + ' seeds (' + secs + ' s).'); process.exit(0); }
if (!fs.existsSync(FILE)) { console.log('FAIL no baseline yet: run node tests/equiv.js --save on the commit to compare against'); process.exit(1); }
const base = JSON.parse(fs.readFileSync(FILE, 'utf8'));
if (base.n !== N) console.log('note: the baseline has ' + base.n + ' possessions a seed, this run ' + N + ': the pairing is weaker');
let bad = 0;
console.log('V2 equivalence: ' + N + ' possessions on each of ' + SEEDS.length + ' seeds against the saved baseline (' + secs + ' s)\n');
M.forEach(([k, name, tol]) => {
  const d = now.map((o, i) => o[k] - base.runs[i][k]), n = d.length, mean = d.reduce((a, b) => a + b, 0) / n;
  const sd = Math.sqrt(d.reduce((a, b) => a + (b - mean) * (b - mean), 0) / (n - 1)) || 1e-9, t = mean / (sd / Math.sqrt(n));
  const b0 = base.runs.reduce((a, o) => a + o[k], 0) / n, off = Math.abs(t) > 3.5 && Math.abs(mean) > tol;
  if (off) bad++;
  console.log((off ? ' MOVED ' : '  ok   ') + name.padEnd(42) + b0.toFixed(3).padStart(7) + ' -> ' + (b0 + mean).toFixed(3).padEnd(7) + ' shift ' + (mean >= 0 ? '+' : '') + mean.toFixed(4) + '  t ' + t.toFixed(1).padStart(5) + '  tolerance ' + tol);
});
console.log(bad ? '\n' + bad + ' measure(s) moved: this change does not play like the baseline.' : '\nPlays like the baseline on every measure.');
process.exitCode = bad ? 1 : 0;
