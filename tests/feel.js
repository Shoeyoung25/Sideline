// The game feel Shu signed off on (Dec 1 2026: "game mechanism is quite good... protect it from being ruined").
// Plays the same 6,000 seeded possessions as balance.js and compares the numbers that make up the feel of a possession
// with tests/feel-baseline.json. Any change that moves one past its tolerance fails here, on purpose: either it is a
// deliberate change Shu asked for (then re-save with --save and say so in the PR) or it is a regression.
// node tests/feel.js [--save]
const path = require('path'), fs = require('fs'), B = require('./balance.js');
const FILE = path.join(__dirname, 'feel-baseline.json');
// how far each number may drift from the baseline (the run is seeded, so most of the noise is gone; these allow small tuning)
const TOL = { ppp: 0.04, efg: 0.025, tov: 0.02, orb: 0.03, ftr: 0.04, par3: 0.04, p3: 0.02, prim: 0.025, fmid: 0.04, pmid: 0.03, ftp: 0.02, ctgap: 0.03, dur: 0.8,
  'x.frim': 0.05, 'x.fpull3': 0.03, 'x.open3': 0.03, 'x.tight3': 0.03, 'x.and1': 0.015, 'x.trips': 0.03 };
const r = B.summarize(B.run(6000, 99)), now = {};
Object.keys(TOL).forEach(k => { now[k] = k.startsWith('x.') ? +r.extra[k.slice(2)] : r[k]; });
if (process.argv.indexOf('--save') >= 0) { fs.writeFileSync(FILE, JSON.stringify(now, null, 1) + '\n'); console.log('saved the feel baseline'); return; }
const base = JSON.parse(fs.readFileSync(FILE, 'utf8')); let bad = 0;
Object.keys(TOL).forEach(k => { const d = now[k] - base[k], ok = Math.abs(d) <= TOL[k]; if (!ok) bad++;
  console.log((ok ? 'ok   ' : 'FAIL ') + k.padEnd(9) + now[k].toFixed(3).padStart(7) + '  baseline ' + base[k].toFixed(3) + '  (' + (d >= 0 ? '+' : '') + d.toFixed(3) + ', allowed ' + TOL[k] + ')'); });
console.log(bad ? '\nThe game feel moved: ' + bad + ' number(s) past tolerance.' : '\nThe game feel holds.'); process.exitCode = bad ? 1 : 0;
