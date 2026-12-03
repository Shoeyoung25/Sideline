// A fingerprint of an engine: 400 seeded possessions (every look, every level, late-game fouls), each one's frames,
// play by play and result, hashed together with the shape of the public objects. Run in its own process per engine,
// because the classic files set page globals (BB, BBEngine, Coach) when they load.
//   node tests/lib/fingerprint.js <folder with data.js, engine.js, coach.js> [possessions]
const path = require('path'), crypto = require('crypto');
const dir = path.resolve(process.argv[2] || path.join(__dirname, '..', '..')), N = +process.argv[3] || 400;
require(path.join(dir, 'data.js')); const E = require(path.join(dir, 'engine.js')), C = require(path.join(dir, 'coach.js')), BB = globalThis.BB;
const h = crypto.createHash('sha256'), add = (x) => h.update(JSON.stringify(x));
function shape(o, d) { if (d > 1 || o == null || (typeof o !== 'object' && typeof o !== 'function')) return typeof o; return Object.keys(o).sort().map((k) => k + ':' + (typeof o[k] === 'function' ? 'f' : shape(o[k], d + 1))).join(','); }
const C1 = Object.assign({}, C); delete C1.v2; // V2's additions to the coach live under C.v2 (behind the Try V2 switch); V1's coach must keep its shape
// the V2 engine upgrades sit behind a switch (E.REAL, off here) and list the names they add to E and Sim, so the shapes compare like for like
const V2 = E.V2_API || { E: [], Sim: [] }, skip = (L) => (o) => { const c = Object.assign(Object.create(null), o); L.concat(['V2_API']).forEach((k) => { delete c[k]; }); return c; };
add({ BB: Object.keys(BB).sort().join(','), E: shape(skip(V2.E)(E), 0), C: shape(C1, 0), Sim: Object.keys(skip(V2.Sim)(E.Sim.prototype)).sort().join(',') });
let pts = 0;
for (let i = 0; i < N; i++) {
  const teams = C.deal(100 + i), G = { teams, off: i % 2, score: [i % 7, i % 5], hist: [], hot: {}, calls: [[], []], pos: i % 14, total: 14, lvl: i % 3 };
  const rand = C.rng(i + 7), ai = C.aiOff(G, G.off, i % 3, rand, []), call = C.aiDef(G, 1 - G.off, i % 3, rand); if (i % 9 === 0) call.late = 'foul';
  const r = C.run(G, C.offPlan(ai.play, G, false, ai.fb), C.defPlan(call, G.teams[1 - G.off]), 5000 + i); add(r); pts += r.pts;
}
console.log(JSON.stringify({ hash: h.digest('hex'), n: N, ppp: +(pts / N).toFixed(3) }));
