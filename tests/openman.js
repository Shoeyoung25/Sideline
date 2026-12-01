// Open men: do players find the open man, and does better reading (IQ, vision, passing) find him more often? Custom drawn plays
// against man, zone and double teams. When an open man is passed up, the play-by-play must say why, without flooding the feed.
// node tests/openman.js [possessions per case]
const path = require('path'), root = path.join(__dirname, '..');
require(path.join(root, 'data.js')); const E = require(path.join(root, 'engine.js')), C = require(path.join(root, 'coach.js')); require(path.join(root, 'board.js'));
const B = globalThis.Board, N = +process.argv[2] || 150;
const PLAYS = {
  twocut: { id: 'x1', name: 'Two cutters', setup: [[0, 30], [-18, 20], [18, 20], [-22, 3], [22, 3]], ball: 0, beats: [[{ k: 'mv', s: 1, x: -4, y: 6 }, { k: 'mv', s: 2, x: 4, y: 6 }, { k: 'pass', s: 0, to: 1 }]], fin: 'shoot' },
  post: { id: 'x2', name: 'Post', setup: [[0, 28], [-21, 16], [22, 3], [-22, 3], [-9, 7]], ball: 0, beats: [[{ k: 'pass', s: 0, to: 4 }], [{ k: 'drv', s: 4, x: -3, y: 5, post: 1 }]] },
  pnr: { id: 'x3', name: 'PnR corners', setup: [[0, 30], [-22, 3], [22, 3], [-20, 18], [3, 23]], ball: 0, beats: [[{ k: 'scr', s: 4, x: 2, y: 28 }], [{ k: 'drv', s: 0, x: -4, y: 10 }, { k: 'mv', s: 4, x: 2, y: 8 }]], fin: 'shoot' }
};
const DEFS = { man: { sch: 'man', cover: 'drop' }, zone: { sch: 'zone' }, dbl0: { sch: 'man', cover: 'drop', focus: { k: 'dbl', s: 0 } }, dbl4: { sch: 'man', cover: 'drop', focus: { k: 'dbl', s: 4 } } };
const CASES = [['twocut', 'man'], ['twocut', 'zone'], ['post', 'man'], ['post', 'dbl4'], ['pnr', 'man'], ['pnr', 'dbl0'], ['ai', 'man'], ['ai', 'dbl0']];
function rq(H) { return Math.min(1, Math.max(0, (H.r.oiq * 0.5 + (H.r.vis || H.r.pas) * 0.3 + H.r.pas * 0.2 - 60) / 36)); }
function three(sim, T) { const hp = E.hoop(sim.offTeam), h = E.w2h(sim.offTeam, T.x, T.y); return Math.hypot(T.x - hp.x, T.y - hp.y) >= 23.75 || (Math.abs(h.hx) >= 22 && h.hy < 14.2); }
const W = { poor: [0, 0], avg: [0, 0], smart: [0, 0] }; let poss = 0, whyN = 0, bad = 0; const whyKinds = {};
CASES.forEach(([pn, dn], ci) => {
  for (let i = 0; i < N; i++) {
    const teams = C.deal(500 + i + ci * 1000), G = { teams, off: 0, score: [0, 0], hist: [], hot: {}, calls: [[], []], pos: 2, total: 14 };
    const sim = new E.Sim([teams[0].map(C.P), teams[1].map(C.P)], 7000 + i + ci * 1000); sim.begin(0);
    const pl = pn === 'ai' ? C.aiOff(G, 0, 2, C.rng(i + 3), []).play : B.compile(PLAYS[pn]);
    sim.startPossession(0, C.offPlan(pl, G, true), C.defPlan(Object.assign({ match: C.bestMatch(teams[1], teams[0]) }, DEFS[dn]), teams[1]));
    let g = 0, last = -1, win = null;
    while (!sim.done && g++ < 4000) {
      const H = sim.holder();
      if (win && (!H || H.i !== win.h || sim.t - win.t > 1.2)) { const lp = sim.o.lastPass; W[win.b][0]++; if (lp && lp.to === win.to && lp.t >= win.t) W[win.b][1]++; win = null; }
      if (H && !win && sim.o.phase === 'run' && sim.t - last > 0.2 && !sim.ball.fly) {
        last = sim.t; const R = sim.rand; sim.rand = () => 0.5; // looking must not change the possession
        const my = sim.shotInfo(H).ev, q = rq(H);
        sim.offs().forEach(T => { if (T === H || win) return; let nd = 99; sim.defs().forEach(d => nd = Math.min(nd, Math.hypot(d.x - T.x, d.y - T.y)));
          const ev = sim.catchEV(H, T); if (nd >= 7 && ev >= 1.3 && sim.passRisk(H, T) <= 0.12 && ev > my + 0.15) win = { h: H.i, to: T.slot, t: sim.t, b: q < 0.45 ? 'poor' : q < 0.75 ? 'avg' : 'smart' }; });
        sim.rand = R;
      }
      sim.step(1 / 30);
    }
    poss++; sim.events.forEach(e => { if (e.kind === 'why') { whyN++; whyKinds[e.txt.replace(/^.*?(never sees|not a shooter|cannot|passing lane|stays with the play|likes another).*$/, '$1')] = 1; } });
  }
});
const pct = b => W[b][1] / Math.max(1, W[b][0]);
Object.keys(W).forEach(b => console.log(('great open look, ' + b + ' reader').padEnd(30) + ' windows ' + String(W[b][0]).padStart(4) + '   found him ' + (pct(b) * 100).toFixed(0) + '%'));
console.log('why lines per 100 possessions: ' + (whyN / poss * 100).toFixed(1) + '  (' + Object.keys(whyKinds).join(', ') + ')');
if (pct('smart') < 0.65) { bad++; console.log('OUT: smart readers should find a great open look at least 65% of the time'); }
if (pct('smart') - pct('poor') < 0.15) { bad++; console.log('OUT: smart readers should find him at least 15 points more often than poor ones'); }
if (whyN / poss > 0.5 || whyN / poss < 0.03) { bad++; console.log('OUT: missed open men should be explained, but not on every possession'); }
console.log(bad ? bad + ' check(s) failed.' : 'All open-man checks pass.'); process.exitCode = bad ? 1 : 0;
