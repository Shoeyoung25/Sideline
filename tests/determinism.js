// The same seed must give the same possession, frame for frame: friend games and replays depend on it.
// node tests/determinism.js
const path = require('path'), root = path.join(__dirname, '..');
require(path.join(root, 'data.js')); require(path.join(root, 'engine.js')); const C = require(path.join(root, 'coach.js'));
let fail = 0;
for (let i = 0; i < 40; i++) {
  const teams = C.deal(500 + i), G = { teams, off: i % 2, score: [10, 12], hist: [], hot: {}, calls: [[], []], pos: 12, total: 14 }, rand = C.rng(i + 1);
  const ai = C.aiOff(G, G.off, 2, rand, []), call = C.aiDef(G, 1 - G.off, 2, rand);
  if (i % 5 === 0) call.late = 'foul'; // the free throw sequence has its own state: cover it too
  const a = C.run(G, C.offPlan(ai.play, G, false, ai.fb), C.defPlan(call, G.teams[1 - G.off]), 9000 + i);
  const b = C.run(G, C.offPlan(ai.play, G, false, ai.fb), C.defPlan(call, G.teams[1 - G.off]), 9000 + i);
  if (a.frames.join('|') !== b.frames.join('|') || a.pts !== b.pts || JSON.stringify(a.log) !== JSON.stringify(b.log)) { fail++; console.log('different result for seed ' + (9000 + i)); }
}
console.log(fail ? fail + ' of 40 possessions were not repeatable.' : '40 of 40 possessions repeat exactly.');
process.exitCode = fail ? 1 : 0;
