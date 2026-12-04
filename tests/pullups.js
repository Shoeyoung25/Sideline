// Pull-up discipline (V2 engine, Dec 4 2026): ball handlers do not rise into a hand in the middle of the coach's play.
// Shuyang saw Brunson and Shamet pull up into contests whatever the leash said. Two causes, fixed for every player:
//   - live() checked a pull-up eight times a second with no regard for the leash, so a borderline contested three was always
//     taken in the end (Brunson on "stick to it": 76% of his shots were pull-ups, 94% contested, 86% in the middle of the play);
//   - a poor reader who "forgets the play" let it fly with a man in his face (Shamet: ~190 contested threes per 3,000 trips he ran).
// And (Dec 4 2026, later): the shot a play draws went up whenever it was worth 0.45 points, a hand in his face or not, so at the
// last step of a play players chucked contested threes instead of passing or driving. Now a contested drawn shot with time on the
// clock is a read (Sim.forceDrawn): smart players force it about 15% of the time, poor readers up to about 65%.
// node tests/pullups.js [possessions per leash]   Exits 1 when a check fails.
const path = require('path'), root = path.join(__dirname, '..');
const B = require('./balance.js'), E = require(path.join(root, 'engine.js'));
const N = +process.argv[2] || 2000;
const gth = E.Sim.prototype.gather, sh = E.Sim.prototype.shoot, sp = E.Sim.prototype.startPossession;
let leash = 'normal';
E.Sim.prototype.startPossession = function (t, po, dp) { return sp.call(this, t, Object.assign({}, po, { free: leash }), dp); };
E.Sim.prototype.gather = function (p, s) { this._pg = { d1: s.d1, play: !!(this.o.beats && !this.o.gen), forgot: !!this._forgot, sc: this.sc }; this._forgot = false; return gth.apply(this, arguments); };
const ev = E.Sim.prototype.ev; E.Sim.prototype.ev = function (tx) { if (/forgets the play/.test(tx)) this._forgot = true; return ev.apply(this, arguments); };
E.Sim.prototype.shoot = function (p) { const n0 = this.st.shots.length, g = this._pg, r = sh.apply(this, arguments); if (this.relNow && g) for (let k = n0; k < this.st.shots.length; k++) Object.assign(this.st.shots[k], { dd1: g.d1, play: g.play, forgot: g.forgot, sc0: g.sc }); return r; };
// every time a drawn shot meets a hand with time on the clock: does he force it (one roll per step and man, so count each once)
const FD = { n: 0, forced: 0, lo: [0, 0], hi: [0, 0] }, fdOf = E.Sim.prototype.forceDrawn;
// the IQ check compares each reader's chance to force it (found by replaying the roll with the random stream stubbed, so play is
// untouched), not the few rolls themselves: the best readers meet only a handful of these moments in a sweep
function chance(sim, H, s, key) { const keep = sim.rand; let lo = 0, hi = 1; try { for (let k = 0; k < 14; k++) { const m = (lo + hi) / 2; sim.rand = () => m; sim.o.fdK[key] = null; delete sim.o.fdK[key]; if (fdOf.call(sim, H, s)) lo = m; else hi = m; } } finally { sim.rand = keep; delete sim.o.fdK[key]; } return (lo + hi) / 2; }
if (fdOf) E.Sim.prototype.forceDrawn = function (H, s) { const o = this.o, key = o.bi + ':' + H.slot, fresh = !(o.fdK && o.fdK[key] != null), r = fdOf.apply(this, arguments);
  if (fresh && o.fdK && o.fdK[key] != null && leash === 'normal') { FD.n++; FD.forced += r ? 1 : 0; const b = H.r.oiq < 72 ? FD.lo : H.r.oiq >= 90 ? FD.hi : null; if (b) { const was = o.fdK[key]; b[0] += chance(this, H, s, key); b[1]++; o.fdK[key] = was; } } return r; };
function measure(l) {
  leash = l; const a = B.run(N, 41, { v2: true }), S = a.shots, per = (L) => 100 * L.length / a.poss, tight = (s) => s.dd1 != null && s.dd1 < 3.975; // tighter than "open" on the court sticker
  const J = S.filter((s) => s.pu && (s.type === 'three' || s.type === 'mid'));
  return { ppp: a.pts / a.poss, pu: per(J), puTight: per(J.filter(tight)), playTight: per(J.filter((s) => s.play && tight(s))), forgotTight: per(S.filter((s) => s.forgot && tight(s))),  cs3: per(S.filter((s) => !s.pu && s.type === 'three')) };
}
const st = measure('stick'), nm = measure('normal');
const checks = [
  ['Stick to it: contested pull-up jumpers in the middle of the play, per 100 trips', st.playTight, 0, 2.8],
  ['Balanced: contested pull-up jumpers in the middle of the play, per 100 trips', nm.playTight, 0, 2.8],
  ['Balanced: contested pull-up jumpers, per 100 trips', nm.puTight, 0, 4.6],
  ['Balanced: pull-up jumpers still happen, per 100 trips', nm.pu, 2, 9],
  ['Balanced: a contested drawn shot with time left that he forces anyway (the rest are read)', FD.n ? FD.forced / FD.n : 1, 0.1, 0.5],
  ['Poor readers (IQ under 72) force it more often than the best (IQ 90+)', FD.lo[1] && FD.hi[1] ? FD.lo[0] / FD.lo[1] - FD.hi[0] / FD.hi[1] : -1, 0.1, 1],
  ['Balanced: catch-and-shoot threes still happen, per 100 trips', nm.cs3, 18, 40],
  ['Forgot the play and shot into a hand, per 100 trips', nm.forgotTight, 0, 0.5]
];
let bad = 0;
console.log('Pull-up discipline, V2 engine: ' + N + ' possessions per leash (ppp stick ' + st.ppp.toFixed(3) + ', balanced ' + nm.ppp.toFixed(3) + ')\n');
checks.forEach(([name, v, lo, hi]) => { const ok = v >= lo && v <= hi; if (!ok) bad++; console.log((ok ? '  ok  ' : ' FAIL ') + name.padEnd(82) + v.toFixed(2).padStart(6) + '   band ' + lo + ' to ' + hi); });
console.log(bad ? '\n' + bad + ' pull-up check(s) failed.' : '\nHandlers stick to the play and wait for room.');
process.exitCode = bad ? 1 : 0;
