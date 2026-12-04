// A cutter who catches it on the run toward the rim with an open lane keeps going and finishes at the rim (V2 engine).
// node tests/cutters.js [possessions per seed]
// Shuyang (Dec 3 2026): a cutter with an open lane caught the pass and stopped for a shot instead of carrying on to the layup.
// Measured before the fix (open lane, his man beaten, 9 to 17 ft): 39% stopped for a short jumper or floater, 27% finished at the
// rim. After: about 8% and 79%.
// A catch counts when the ball arrives by pass while he runs at the rim (over 4 ft/s, within about 66 degrees of it) 9 to 17 ft
// out. "Open" means nobody stands between him and the basket (Sim.laneOpen) and his man is beaten (Sim.beaten). Exits 1 when a number is outside its band.
const B = require('./balance.js'), E = require('../engine.js');
const S = E.Sim.prototype, oStep = S.step, oPass = S.pass, oGather = S.gather, recs = [];
function done(sim, out, type) { const c = sim._cutQ; if (!c) return; sim._cutQ = null; c.out = out; c.type = type; recs.push(c); }
S.pass = function (H) { if (this._cutQ && this._cutQ.i === H.i) done(this, 'pass'); return oPass.apply(this, arguments); };
S.gather = function (p, s) { if (this._cutQ && this._cutQ.i === p.i) done(this, 'shot', s.type); return oGather.apply(this, arguments); };
S.step = function () {
  const wasPass = !!(this.ball.fly && this.ball.fly.type === 'pass'), r = oStep.apply(this, arguments);
  if (this.done) { done(this, 'end'); return r; }
  if (this._cutQ && this.t - this._cutQ.t > 3) done(this, 'end');
  const h = this.ball.h, p = h != null && h >= 0 ? this.P[h] : null;
  if (this.rv && wasPass && p && p.catchT === this.t && !this.ball.fly) {
    const hp = E.hoop(this.offTeam), d = Math.hypot(p.x - hp.x, p.y - hp.y), v = Math.hypot(p.vx || 0, p.vy || 0);
    done(this, 'other');
    if (d >= 9 && d < 17 && v > 4 && ((hp.x - p.x) * p.vx + (hp.y - p.y) * p.vy) / (d * v) > 0.4) this._cutQ = { i: h, t: this.t, lane: this.laneOpen(p), beat: this.beaten(p) };
  }
  return r;
};
const N = +process.argv[2] || 3000, t0 = Date.now();
[99, 7, 123].forEach((s) => B.run(N, s, { v2: true }));
S.step = oStep; S.pass = oPass; S.gather = oGather;
const share = (L, f) => L.length ? L.filter(f).length / L.length : 0, open = recs.filter((r) => r.lane && r.beat), shut = recs.filter((r) => !r.lane);
const rim = (r) => r.out === 'shot' && r.type === 'rim', jump = (r) => r.out === 'shot' && r.type !== 'rim';
const CHECKS = [
  ['Open lane: finishes at the rim', share(open, rim), 0.6, 1], // before: 0.27
  ['Open lane: stops for a jumper or floater', share(open, jump), 0, 0.18], // before: 0.39 (what is left: help that walls him off on the way)
  ['Lane shut: still pulls up, floats or moves it', share(shut, (r) => !rim(r)), 0.6, 1] // contested cutters keep their options
];
console.log('Cutters on the catch (V2): ' + recs.length + ' catches on the run 9 to 17 ft out, ' + open.length + ' with an open lane (' + ((Date.now() - t0) / 1000).toFixed(1) + 's)\n');
let bad = 0;
CHECKS.forEach(([lab, v, lo, hi]) => { const ok = v >= lo && v <= hi; if (!ok) bad++; console.log((ok ? '  ok  ' : '  FAIL') + '  ' + lab.padEnd(46) + v.toFixed(3) + '   band ' + lo + ' to ' + hi); });
if (open.length < 60) { bad++; console.log('  FAIL  too few open-lane catches to judge (' + open.length + ')'); }
console.log(bad ? '\n' + bad + ' cutter check(s) out of band.' : '\nOpen cutters keep going to the rim.');
process.exitCode = bad ? 1 : 0;
