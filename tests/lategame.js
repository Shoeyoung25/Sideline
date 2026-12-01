// Late game: the last possession. "Need a three" should produce threes, "No threes" should not be worse than plain man,
// and a player fouled on his team's last trip while behind should miss the last free throw on purpose only when making it
// cannot tie. node tests/lategame.js [trials]
const path = require('path'), root = path.join(__dirname, '..');
require(path.join(root, 'data.js')); const E = require(path.join(root, 'engine.js')), C = require(path.join(root, 'coach.js'));
const N = +process.argv[2] || 1500;
function trial(late, lead, pos, need3) {
  let win = 0, ot = 0, three = 0, trips = 0, tank = 0, putback = 0, badTank = 0;
  for (let i = 0; i < N; i++) {
    const teams = C.deal(1000 + i), G = { teams, off: 0, score: [50, 50 + lead], hist: [], hot: {}, calls: [[], []], pos, total: 14 };
    const ai = C.aiOff(G, 0, 2, C.rng(i + 5), []), call = { sch: 'man', cover: 'drop', match: C.bestMatch(teams[1], teams[0]), late };
    const r = C.run(G, C.offPlan(ai.play, G, true, need3 === false ? Object.assign({}, ai.fb, { need3: false }) : ai.fb), C.defPlan(call, teams[1]), 77 + i);
    const m = r.score[1] - r.score[0]; if (m > 0) win++; else if (m === 0) ot++;
    const txt = r.log.map(l => l[1]);
    if (r.shot && r.shot.type === 'three' && !r.shot.foul) three++;
    if (r.shot && r.shot.foul) trips++;
    if (txt.some(t => /on purpose/.test(t))) { tank++; if (r.shot.tank && r.pts > (r.shot.and1 ? r.shot.type === 'three' ? 3 : 2 : 0) + r.shot.ftm) putback++;
      // the miss is wrong if the score before the last free throw was within one
      const before = 50 + lead - 50 - (r.shot.and1 ? (r.shot.type === 'three' ? 3 : 2) : 0) - r.shot.ftm; if (before < 2) badTank++; }
  }
  return { win: win / N, ot: ot / N, wp: (win + ot / 2) / N, threeShare: three / N, trips: trips / N, tank: tank / N, putbackOfTanks: tank ? putback / tank : 0, badTank };
}
const fmt = o => Object.entries(o).map(([k, v]) => k + ' ' + (+v).toFixed(3)).join(', ');
const d = trial('no3', 3, 13), p = trial(null, 3, 13), b3 = trial(null, 3, 13, false), b2 = trial(null, 2, 13, false), mid = trial(null, 3, 5, false);
console.log('up 3, no threes:        ' + fmt(d)); console.log('up 3, plain man:        ' + fmt(p));
console.log('down 3, best shot:      ' + fmt(b3)); console.log('down 2, best shot:      ' + fmt(b2)); console.log('down 3, mid-game:       ' + fmt(mid));
let bad = 0;
if (d.wp < 0.85 || p.wp < 0.85) { bad++; console.log('OUT: up three with one possession left should win at least 85%'); }
if (d.wp < p.wp - 0.01) { bad++; console.log('OUT: taking threes away should not be worse than plain man when up three'); }
if (p.threeShare < 0.6) { bad++; console.log('OUT: down three with the last ball, the offense should mostly shoot threes'); }
if (b3.tank === 0 || b2.tank === 0) { bad++; console.log('OUT: fouled on the last trip while behind, players should sometimes miss on purpose'); }
if (b3.badTank + b2.badTank > 0) { bad++; console.log('OUT: a player missed on purpose when making it would have tied'); }
if (mid.tank > 0) { bad++; console.log('OUT: nobody misses on purpose before the last possession'); }
console.log(bad ? bad + ' check(s) failed.' : 'All late-game checks pass.'); process.exitCode = bad ? 1 : 0;
