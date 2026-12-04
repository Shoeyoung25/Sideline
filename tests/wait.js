// The value of waiting, measured (src/engine/ai/objective.ts). Each time the V2 man with the ball weighs his options in decide and
// passes them all up, the trip goes on; what those trips went on to score, by shot clock, is what waiting is worth. The engine's
// table E.WAIT.TABLE must be that measured number, not a tuned one: this check fails when the table and play drift apart, or when
// the table lets less clock be worth more.
//   node tests/wait.js [trips per seed] [--json] [--seeds=99,7]     default 1500 on each of the 9 band seeds
// To re-measure after a change that moves decisions: run with 4000 a seed, put the "measured" column (made monotone) in the table,
// run again (the new bar changes who passes up what) and average the two rounds. The watcher draws no random numbers.
// A band with under 50 pass-ups uses the pooled per-trip spread of all pass-ups for its se (its own spread is unreliable at that size).
const path = require('path'), root = path.join(__dirname, '..');
require(path.join(root, 'data.js')); const E = require(path.join(root, 'engine.js')), C = require(path.join(root, 'coach.js'));
const { waitW } = { waitW: (sc) => { const T = E.WAIT.TABLE; if (sc >= T[0][0]) return T[0][1]; for (let i = 1; i < T.length; i++) if (sc >= T[i][0]) { const a = T[i - 1], b = T[i]; return b[1] + (a[1] - b[1]) * (sc - b[0]) / (a[0] - b[0]); } return T[T.length - 1][1]; } };
const args = process.argv.slice(2), N = +(args.find((a) => /^\d+$/.test(a)) || 1500), json = args.includes('--json');
const sArg = args.find((a) => a.startsWith('--seeds=')), SEEDS = sArg ? sArg.slice(8).split(',').map(Number) : [99, 7, 123, 11, 22, 33, 41, 52, 63];
// clock bands: [from, to, tolerance]. Late bands see few pass-ups (a few hundred in 13,500 trips), so they get more room.
const BANDS = [[24, 14, 0.06], [14, 12.5, 0.08], [12.5, 10, 0.1], [10, 7, 0.14], [7, 3.6, 0.18]];

C.v2.engine(true);
const P = E.Sim.prototype, od = P.decide, os = P.styleAction; let cur = null;
P.decide = function (onlyGood) { const r0 = { sc: this.sc, out: 0 }, prev = cur; cur = r0; try { const r = od.apply(this, arguments); if (onlyGood && r === false) r0.out = 1; (this._wl || (this._wl = [])).push(r0); return r; } finally { cur = prev; } };
P.styleAction = function () { if (cur) cur.out = 1; return os.apply(this, arguments); }; // nothing beat the bar: he goes on with the play
const ups = []; // [shot clock, trip points]
SEEDS.forEach((seed) => {
  const rand = C.rng(seed), drand = C.rng(seed * 7919 + 1); let n = 0;
  while (n < N) {
    const teams = C.deal(Math.floor(drand() * 1e9) + 1), G = { teams, off: 0, score: [0, 0], hist: [], hot: {}, calls: [[], []], pos: 0, total: 14, rv: true };
    for (let k = 0; k < 14 && n < N; k++, n++) {
      const off = G.off, lvl = 1 + (k % 2), call = C.aiDef(G, 1 - off, lvl, rand), ai = C.aiOff(G, off, lvl, rand, G.calls[off]); let sim = null;
      const res = C.run(G, C.offPlan(ai.play, G, false, ai.fb), C.defPlan(call, G.teams[1 - off]), seed * 100000 + n, { watch: (s) => { sim = s; } });
      if (sim && sim._wl) sim._wl.forEach((r) => { if (r.out && r.sc > 3.6) ups.push([r.sc, res.pts]); });
      G.hist.push({ off, pid: ai.base.id, kind: C.KIND[ai.base.id], name: ai.base.name, pts: res.pts }); G.calls[1 - off].push(call); if (G.calls[1 - off].length > 4) G.calls[1 - off].shift();
      G.score = res.score; G.hot = res.hot || {}; G.off = 1 - off; G.pos++;
    }
  }
});
// a band with under 50 pass-ups takes the pooled spread of trip points (all bands) for its se: its own spread is unreliable there
// (25 pass-ups that all scored 0 would give an se of 0 and fail on noise alone)
const PM = ups.reduce((s, u) => s + u[1], 0) / ups.length, PSD = Math.sqrt(ups.reduce((s, u) => s + (u[1] - PM) ** 2, 0) / ups.length);
let bad = 0; const rows = BANDS.map(([a, b, tol]) => {
  const L = ups.filter((u) => u[0] <= a && u[0] > b), n = L.length, m = n ? L.reduce((s, u) => s + u[1], 0) / n : NaN, se = !n ? NaN : n < 50 ? PSD / Math.sqrt(n) : Math.sqrt(L.reduce((s, u) => s + (u[1] - m) ** 2, 0) / n / n);
  const tab = n ? L.reduce((s, u) => s + waitW(u[0]), 0) / n : NaN, off = Math.abs(m - tab) > Math.max(tol, 3 * se); if (off) bad++;
  return { from: a, to: b, n, measured: m, se, table: tab, ok: !off };
});
let mono = true; for (let i = 1; i < E.WAIT.TABLE.length; i++) if (E.WAIT.TABLE[i][0] >= E.WAIT.TABLE[i - 1][0] || E.WAIT.TABLE[i][1] > E.WAIT.TABLE[i - 1][1]) mono = false;
if (!mono) bad++;
if (json) { console.log(JSON.stringify({ n: N, rows, mono })); process.exit(bad ? 1 : 0); }
console.log('Value of waiting: ' + N + ' trips on each of ' + SEEDS.length + ' seeds, ' + ups.length + ' pass-ups. What the trip went on to score after he passed up his options:\n');
rows.forEach((r) => console.log('  ' + (r.ok ? 'ok  ' : 'FAIL') + ' ' + (r.from + ' to ' + r.to + ' s').padEnd(14) + ' measured ' + r.measured.toFixed(3) + ' ± ' + r.se.toFixed(3) + '   table ' + r.table.toFixed(3) + '   (' + r.n + ' pass-ups)'));
console.log('  ' + (mono ? 'ok  ' : 'FAIL') + ' less clock is never worth more in the table');
console.log(bad ? '\nFAIL the table in src/engine/ai/objective.ts no longer matches play: re-measure it (see the top of this file).' : '\nThe table matches play.');
process.exit(bad ? 1 : 0);
