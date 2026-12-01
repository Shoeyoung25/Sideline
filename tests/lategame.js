// Late game: last possession, defense up three. Fouling and defending should be close (real NBA: about 92% either way),
// and "Need a three" should actually produce threes. node tests/lategame.js [trials]
const path = require('path'), root = path.join(__dirname, '..');
require(path.join(root, 'data.js')); const E = require(path.join(root, 'engine.js')), C = require(path.join(root, 'coach.js'));
const N = +process.argv[2] || 1500;
function trial(late) {
  let win = 0, ot = 0, three = 0, oreb = 0, trip3 = 0;
  for (let i = 0; i < N; i++) {
    const teams = C.deal(1000 + i), G = { teams, off: 0, score: [50, 53], hist: [], hot: {}, calls: [[], []], pos: 13, total: 14 };
    const ai = C.aiOff(G, 0, 2, C.rng(i + 5), []), call = { sch: 'man', cover: 'drop', match: C.bestMatch(teams[1], teams[0]), late };
    const r = C.run(G, C.offPlan(ai.play, G, true, ai.fb), C.defPlan(call, teams[1]), 77 + i);
    const m = r.score[1] - r.score[0]; if (m > 0) win++; else if (m === 0) ot++;
    if (r.shot && r.shot.type === 'three') three++; if (r.log.some(l => /offensive rebound/.test(l[1]))) oreb++; if (r.log.some(l => /Three free throws/.test(l[1]))) trip3++;
  }
  return { win: win / N, ot: ot / N, wp: (win + ot / 2) / N, threeShare: three / N, oreb: oreb / N, threeShotFoul: trip3 / N };
}
const f = trial('foul'), d = trial('no3'), p = trial(null), fmt = o => Object.entries(o).map(([k, v]) => k + ' ' + v.toFixed(3)).join(', ');
console.log('foul up 3:  ' + fmt(f)); console.log('no threes:  ' + fmt(d)); console.log('plain man:  ' + fmt(p));
let bad = 0;
if (Math.abs(f.wp - d.wp) > 0.04) { bad++; console.log('OUT: fouling and defending should be within 4 points of win probability'); }
if (f.wp < 0.85 || d.wp < 0.85) { bad++; console.log('OUT: up three with one possession left should win at least 85%'); }
if (d.wp < p.wp - 0.01) { bad++; console.log('OUT: taking threes away should not be worse than plain man when up three'); }
if (p.threeShare < 0.7) { bad++; console.log('OUT: down three with the last ball, the offense should mostly shoot threes'); }
console.log(bad ? bad + ' check(s) failed.' : 'All late-game checks pass.'); process.exitCode = bad ? 1 : 0;
