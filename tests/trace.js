// What the V2 engine's decision moments actually do, measured from seeded play (tests/lib/trace.js watches without changing it):
//   1. every commit (shot, pass, drive, post-up) by the chain of moments that led to it, how often, at what clock, and what the
//      trips that took that path scored;
//   2. the measured value of waiting: what a half-court trip still in progress (the ball in hand, nothing in the air) went on to
//      score, by shot clock. This is the number the scattered clock bars stand in for (decide's 1.24 / 1.07 / 0.99 / 0.88).
// node tests/trace.js [trips] [--json]
const path = require('path'), root = path.join(__dirname, '..');
require(path.join(root, 'data.js')); const E = require(path.join(root, 'engine.js')), C = require(path.join(root, 'coach.js')), T = require('./lib/trace.js');
const args = process.argv.slice(2), N = +(args.find((a) => /^\d+$/.test(a)) || 6000), json = args.includes('--json');
C.v2.engine(true); T.install(E);
const BK = [24, 18, 14, 12.5, 10, 8.5, 7, 5.5, 4.5, 3.6, 2, 0], bucket = (sc) => { for (let i = 1; i < BK.length; i++) if (sc > BK[i]) return i - 1; return BK.length - 2; };
const W = BK.slice(1).map(() => [0, 0]), paths = {};
const rand = C.rng(4242); let n = 0;
while (n < N) {
  const teams = C.deal(Math.floor(rand() * 1e9) + 1), G = { teams, off: 0, score: [0, 0], hist: [], hot: {}, calls: [[], []], pos: 0, total: 14, rv: true };
  for (let k = 0; k < 14 && n < N; k++, n++) {
    const off = G.off, lvl = 1 + (k % 2), call = C.aiDef(G, 1 - off, lvl, rand), ai = C.aiOff(G, off, lvl, rand, G.calls[off]);
    const seen = {}; // the buckets this trip reached with the ball in hand in the half court
    const res = C.run(G, C.offPlan(ai.play, G, false, ai.fb), C.defPlan(call, G.teams[1 - off]), 20000 + n, { watch: (sim) => {
      const o = sim.o, H = sim.holder(); if (sim.done || !o || o.phase === 'adv' || o.phase === 'trans' || !H || sim.ball.fly || sim.ball.reb || sim.gath) return;
      const b = bucket(sim.sc); if (!(b in seen)) seen[b] = 1; } });
    Object.keys(seen).forEach((b) => { W[b][0]++; W[b][1] += res.pts; });
    T.take().forEach((r) => { const key = r.path.replace(/^updOffense>/, '') + ' > ' + r.act; const p = paths[key] || (paths[key] = { n: 0, sc: 0, play: 0, pts: 0, said: {} }); p.n++; p.sc += r.sc; p.play += r.play ? 1 : 0; p.pts += res.pts; if (r.said) p.said[r.said] = (p.said[r.said] || 0) + 1; });
    G.hist.push({ off, pid: ai.base.id, kind: C.KIND[ai.base.id], name: ai.base.name, pts: res.pts }); G.calls[1 - off].push(call); if (G.calls[1 - off].length > 4) G.calls[1 - off].shift();
    G.score = res.score; G.hot = res.hot || {}; G.off = 1 - off; G.pos++;
  }
}
const rows = Object.keys(paths).map((k) => { const p = paths[k]; return { path: k, n: p.n, sc: p.sc / p.n, inPlay: p.play / p.n, ppp: p.pts / p.n, said: Object.entries(p.said).sort((a, b) => b[1] - a[1]).slice(0, 2).map((x) => x[0]) }; }).sort((a, b) => b.n - a.n);
const wv = W.map((w, i) => ({ from: BK[i], to: BK[i + 1], n: w[0], value: w[0] ? w[1] / w[0] : null }));
if (json) { console.log(JSON.stringify({ trips: N, paths: rows, wait: wv })); process.exit(0); }
const tot = rows.reduce((a, r) => a + r.n, 0);
console.log('V2 decision trace: ' + N + ' trips, ' + tot + ' commits\n\nCommits by the moments that led to them (share, mean shot clock, share made while a drawn play ran, points of those trips):');
rows.filter((r) => r.n / tot >= 0.004).forEach((r) => console.log('  ' + (100 * r.n / tot).toFixed(1).padStart(5) + '%  sc ' + r.sc.toFixed(1).padStart(4) + '  play ' + (100 * r.inPlay).toFixed(0).padStart(3) + '%  ' + r.ppp.toFixed(2) + '  ' + r.path + (r.said.length ? '   ("' + r.said[0].slice(0, 60) + '")' : '')));
console.log('\nMeasured value of waiting: what a half-court trip with the ball in hand went on to score, by shot clock');
wv.forEach((w) => console.log('  ' + (w.from + ' to ' + w.to + ' s').padEnd(14) + (w.value == null ? '   -' : w.value.toFixed(3)) + '   (' + w.n + ' trips)'));
