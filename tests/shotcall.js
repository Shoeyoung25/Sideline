// The coach's shot call: best look, try for 2, try for 3, must get 2, must get 3. Must means only that shot (late clock aside);
// try leans the mix without forbidding the other shot.
// node tests/shotcall.js [possessions per call]
const path = require('path'), root = path.join(__dirname, '..');
require(path.join(root, 'data.js')); const E = require(path.join(root, 'engine.js')), C = require(path.join(root, 'coach.js')); require(path.join(root, 'board.js'));
const B = global.Board || (global.window && window.Board), N = +process.argv[2] || 1500, R = {};
['best', 'try2', 'try3', 'must2', 'must3'].forEach(sh => {
  let n3 = 0, n = 0, pts = 0;
  for (let i = 0; i < N; i++) {
    const teams = C.deal(700 + i), sim = new E.Sim([teams[0].map(C.P), teams[1].map(C.P)], 4000 + i); sim.begin(0);
    const play = C.remap(B.compile(C.PLAYS[i % C.PLAYS.length]), [0, 1, 2, 3, 4]);
    sim.startPossession(0, C.offPlan(play, null, true, { style: 'motion', shot: sh }), C.defPlan({ sch: 'man', cover: 'drop' }, teams[1]));
    let g = 0; while (!sim.done && g++ < 5000) sim.step(1 / 30);
    sim.st.shots.forEach(s => { n++; if (s.type === 'three') n3++; }); pts += sim.score[0];
  }
  R[sh] = { share3: n3 / Math.max(1, n), ppp: pts / N }; console.log(sh.padEnd(6) + ' three share ' + R[sh].share3.toFixed(3) + '  ppp ' + R[sh].ppp.toFixed(3));
});
let bad = 0;
if (R.must2.share3 > 0.03) { bad++; console.log('OUT: must get 2 should take almost no threes'); }
if (R.must3.share3 < 0.9) { bad++; console.log('OUT: must get 3 should take almost only threes'); }
if (R.try3.share3 <= R.best.share3 + 0.04) { bad++; console.log('OUT: try for 3 should take clearly more threes'); }
if (R.try2.share3 >= R.best.share3 - 0.04) { bad++; console.log('OUT: try for 2 should take clearly fewer threes'); }
if (R.best.ppp < Math.max(R.try2.ppp, R.try3.ppp) - 0.05) { bad++; console.log('OUT: the best look should not score clearly less than a leaning call'); }
console.log(bad ? bad + ' check(s) failed.' : 'All shot call checks pass.'); process.exit(bad ? 1 : 0);
