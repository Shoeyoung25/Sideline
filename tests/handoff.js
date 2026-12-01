// Handoffs drawn in the editor: the taker dribbles on out of it, the giver screens or cuts after it, and by default he holds
// the screen and then rolls or pops. node tests/handoff.js
const path = require('path'), root = path.join(__dirname, '..');
require(path.join(root, 'data.js')); const E = require(path.join(root, 'engine.js')), C = require(path.join(root, 'coach.js')); require(path.join(root, 'board.js'));
const B = globalThis.Board;
const setup = [[0, 30], [-18, 22], [18, 22], [-20, 6], [8, 19]];
function play(beat2) { return { id: 'x', name: 'Test', setup, ball: 0, beats: [[{ k: 'pass', s: 0, to: 4 }, { k: 'mv', s: 0, x: -6, y: 24 }], beat2] }; }
const cases = {
  'dribble out': play([{ k: 'ho', s: 4, to: 0 }, { k: 'drv', s: 0, x: -3, y: 9 }]),
  'giver screens': play([{ k: 'ho', s: 4, to: 0 }, { k: 'drv', s: 0, x: -3, y: 9 }, { k: 'scr', s: 4, x: -12, y: 14 }]),
  'giver cuts': play([{ k: 'ho', s: 4, to: 0 }, { k: 'mv', s: 4, x: 2, y: 6 }]),
  'default': play([{ k: 'ho', s: 4, to: 0 }])
};
let bad = 0;
const cmp = B.compile(cases['giver screens']); if (cmp.beats.length !== 2) { bad++; console.log('OUT: the giver\'s screen must stay in the handoff step, got ' + cmp.beats.length + ' steps'); }
Object.entries(cases).forEach(([name, pl]) => {
  let ok = 0, moved = 0, giverEnd = 0, n = 40;
  for (let i = 0; i < n; i++) {
    const teams = C.deal(400 + i), G = { teams, off: 0, score: [0, 0], hist: [], hot: {}, calls: [[], []], pos: 2, total: 14 };
    const sim = new E.Sim([teams[0].map(C.P), teams[1].map(C.P)], 900 + i); sim.begin(0);
    sim.startPossession(0, C.offPlan(B.compile(pl), G, true), C.defPlan({ sch: 'man', cover: 'drop', match: C.bestMatch(teams[1], teams[0]) }, teams[1]));
    let handed = -1, g = 0; const P = sim.P;
    while (!sim.done && g++ < 900) { sim.step(1 / 30); if (handed < 0 && sim.events.some(e => /hands off/.test(e.txt))) { handed = sim.t; var x0 = P[0].x, y0 = P[0].y, gx = P[4].x, gy = P[4].y; } if (handed > 0 && sim.t - handed > 1.6) break; }
    if (handed > 0) { ok++; if (Math.hypot(P[0].x - x0, P[0].y - y0) > 3) moved++; giverEnd += Math.hypot(P[4].x - gx, P[4].y - gy); }
  }
  console.log(name.padEnd(14) + ' handoffs ' + ok + '/' + n + '   taker moved on ' + moved + '   giver moved ' + (giverEnd / Math.max(1, ok)).toFixed(1) + ' ft');
  if (ok < n * 0.7) { bad++; console.log('OUT: the handoff should usually happen'); }
  if (name !== 'giver cuts' && name !== 'default' && moved < ok * 0.6) { bad++; console.log('OUT: the taker should dribble on'); }
  if (giverEnd / Math.max(1, ok) < 2.5) { bad++; console.log('OUT: the giver should do something after the handoff'); }
});
console.log(bad ? bad + ' check(s) failed.' : 'All handoff checks pass.'); process.exitCode = bad ? 1 : 0;
