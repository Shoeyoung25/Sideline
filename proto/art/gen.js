// Builds real engine possessions for the art style frames: node proto/art/gen.js
const path = require('path'), fs = require('fs'), root = path.join(__dirname, '..', '..');
require(path.join(root, 'data.js')); const E = require(path.join(root, 'engine.js')); const C = require(path.join(root, 'coach.js'));
const want = process.argv[2] || 'hpnr';
let best = null;
for (let i = 0; i < 4000 && !best; i++) {
  const teams = C.deal(700 + (i >> 4)), G = { teams, off: 0, score: [50, 50], hist: [], hot: {}, calls: [[], []], pos: 3, total: 14 };
  const play = BB.PLAYS.find(p => p.id === want);
  const call = { sch: 'man', cover: 'drop' };
  let r; try { r = C.run(G, C.offPlan(play, G, false), C.defPlan(call, teams[1]), 3000 + i); } catch (e) { if (i === 0) console.log(e.message); continue; }
  const F = r.frames.map(s => s.split(',').map(Number));
  const scr = F.some(f => [0,1,2,3,4].some(k => f[7 + k * 3] & 1));
  const shotI = F.findIndex(f => f[54] >= 0);
  if (!scr || shotI < 0 || r.pts !== 3) continue;
  const f = F[shotI]; if (f[56] < 0 || f[57] > 45 || f[57] < 15) continue; // contested but not smothered
  if (F.length < 90 || F.length > 170) continue;
  best = { teams, r, i };
}
if (!best) { console.log('none'); process.exit(1); }
const ids = best.teams[0].concat(best.teams[1]);
const P = ids.map(id => { const p = BB.players[id]; return { name: p.name, last: p.last, pos: p.pos, ht: p.r.hgt, wt: p.r.wgt, team: p.team }; });
const off = best.r.off, H = (x, y) => { const h = E.w2h(off, x / 10, y / 10); return [Math.round(h.hx * 100) / 100, Math.round(h.hy * 100) / 100]; };
const F = best.r.frames.map(s => s.split(',').map(Number)).map(f => ({ b: H(f[1], f[2]).concat([f[3] / 10]), h: f[4], p: [...Array(10).keys()].map(i => H(f[5 + i * 3], f[6 + i * 3]).concat([f[7 + i * 3]])), as: f.slice(35, 40), sh: f[54], pm: f[55], ct: f[56], d1: f[57] / 10 }));
const out = { off, half: F, log: best.r.log, pts: best.r.pts, players: P, play: want };
fs.writeFileSync(path.join(__dirname, 'possession.js'), 'window.POSS = ' + JSON.stringify(out) + ';\n');
console.log('seed', best.i, 'frames', best.r.frames.length, 'pts', best.r.pts); best.r.log.forEach(l => console.log(l.join(' | ')));
