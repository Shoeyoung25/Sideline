// The V2 open floor (Dec 3 2026): nobody sprints back up the court at the start of a trip.
// Shuyang saw players run the wrong way as a possession began after a rebound or a steal: defenders who were already back ran up
// the floor to pick up a man near the other baseline, and the outlet guard parked in the backcourt waiting for a pass. This plays
// seeded computer games with the V2 engine on and, for every trip, watches the first 3 seconds (until the first shot): how far any
// player moves away from the basket he is attacking (offense) or protecting (defense). A step or two is fine (a guard meeting the
// ball, a big popping out); 6 ft or more is a run the wrong way.
// node tests/transition.js [trips]   default 2500 a seed: at 1200 a seed (about 900 pushes) the rate swings ±0.5 points around a
// true ~1.4%, enough to cross the 2% limit on noise alone (Dec 4 2026: one seeded run read 2.0% while 5000 a seed read 1.4%).
const path = require('path'), root = path.join(__dirname, '..');
require(path.join(root, 'data.js')); const E = require(path.join(root, 'engine.js')), C = require(path.join(root, 'coach.js'));
const N = +process.argv[2] || 2500, was = E.REAL;
function sweep(seed) {
  const rand = C.rng(seed), drand = C.rng(seed * 7919 + 1), res = { push: 0, set: 0, bad: { off: 0, def: 0 }, ex: [] }; let n = 0;
  while (n < N) {
    const teams = C.deal(Math.floor(drand() * 1e9) + 1), G = { teams, off: 0, score: [0, 0], hist: [], hot: {}, calls: [[], []], pos: 0, total: 14 }; // teams from their own stream: an engine change does not reshuffle who plays (Dec 4 2026)
    for (let k = 0; k < 14 && n < N; k++, n++) {
      const off = G.off, def = 1 - off, lvl = 1 + Math.floor(rand() * 2), call = C.aiDef(G, def, lvl, rand), ai = C.aiOff(G, off, lvl, rand, G.calls[off]);
      const sim = new E.Sim([G.teams[0].map(C.P), G.teams[1].map(C.P)], 1000 + n); sim.score = G.score.slice(); sim.begin(off); sim.chain = G.chain || null; sim.use = C.v2.usage(G, off);
      sim.startPossession(off, C.offPlan(ai.play, G, false, ai.fb), C.defPlan(call, G.teams[def]));
      const kind = sim.startKind === 'push' ? 'push' : 'set', hp = E.hoop(off), d = (p) => Math.hypot(p.x - hp.x, p.y - hp.y), d0 = sim.P.map(d), worst = sim.P.map(() => 0); res[kind]++;
      let g = 0; while (!sim.done && g++ < 4000 && sim.t < 3 && !sim.st.shots.length && !(sim.ball.fly && sim.ball.fly.type === 'shot') && !sim.gath) { sim.step(1 / 30); sim.P.forEach((p, i) => { worst[i] = Math.max(worst[i], d(p) - d0[i]); }); }
      if (kind === 'push') ['off', 'def'].forEach((side) => { const tm = side === 'off' ? off : def, i = worst.findIndex((w, j) => w >= 6 && sim.P[j].team === tm); if (i >= 0) { res.bad[side]++; if (res.ex.length < 4) res.ex.push({ trip: n, side, player: sim.P[i].name, ft: +worst[i].toFixed(1) }); } });
      while (!sim.done && g++ < 4000) sim.step(1 / 30); if (!sim.done) sim.finish('to', 0, true);
      G.chain = sim.chainOut();
      G.hist.push({ off, pid: ai.base.id, kind: C.KIND[ai.base.id], pts: sim.score[off] - G.score[off] }); G.calls[def].push(call); if (G.calls[def].length > 4) G.calls[def].shift();
      G.score = sim.score.slice(); G.hot = sim.hot || {}; G.off = def; G.pos++;
    }
  }
  return res;
}
C.v2.engine(true);
try {
  let push = 0, bo = 0, bd = 0, ex = [];
  [5, 11].forEach((s) => { const r = sweep(s); push += r.push; bo += r.bad.off; bd += r.bad.def; ex = ex.concat(r.ex); });
  const ro = bo / Math.max(1, push), rd = bd / Math.max(1, push), ok = push > 100 && ro <= 0.02 && rd <= 0.02;
  console.log('V2 open floor: ' + push + ' pushed trips of ' + 2 * N + '. Ran 6+ ft the wrong way in the first 3 s: offense ' + (100 * ro).toFixed(1) + '%, defense ' + (100 * rd).toFixed(1) + '% (limit 2%; before the Dec 3 fix the defense did it on about a third of pushes).');
  if (!ok) { console.log('FAIL players run back up the floor at the start of a push', JSON.stringify(ex)); process.exitCode = 1; }
  else console.log('Nobody runs back up the floor at the start of a trip.');
} finally { C.v2.engine(was); }
