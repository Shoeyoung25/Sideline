// Realism gate (Dec 2 2026): the things a coach or a knowledgeable fan notices first.
// 1. A 24 second clock: the half court starts with about 19 on it (the ball came up the floor), an offensive board resets to 14.
// 2. Ball-screen coverages play like the real ones: drop gives the handler pull-ups, a trap takes the ball out of his hands,
//    a switch leaves the screener sealing a smaller man, stay keeps the shooters covered and gives the handler a step.
// 3. A real turnover mix: steals are most of it, but charges, moving screens and travels happen too, and a tipped pass is not always lost.
// 4. A family of actions the offense keeps going to (any ball screen, not only the same play) gets read by a smart defense.
// 5. The computer coach picks its coverage by personnel: it drops less against a handler who can pull up.
// 6. Each trip reports its four factors.
// 7. (Dec 2 2026, Shu spammed one ball screen) a man chasing over a screen still contests the jumper, the help on a drive never
//    comes from the strong side corner, and running the same pick and roll all game against a hard computer coach stops working.
// node tests/realism.js [possessions per case]
const path = require('path'), root = path.join(__dirname, '..');
const BB = require(path.join(root, 'data.js')), E = require(path.join(root, 'engine.js')), C = require(path.join(root, 'coach.js')), T = require('./test.js'), B = require('./balance.js');
const N = +process.argv[2] || 160;
let bad = 0; const check = (ok, msg) => { console.log((ok ? 'ok   ' : 'OUT  ') + msg); if (!ok) bad++; };

// 1. the clock
(function () {
  const teams = C.deal(11), sim = new E.Sim([teams[0].map(C.P), teams[1].map(C.P)], 3); sim.begin(0);
  const starts = ['quick', 'normal', 'patient'].map(pace => { const po = C.offPlan(C.PLAYS[0], null, true, { style: 'motion' }); po.pace = pace; sim.startPossession(0, po, C.defPlan({ sch: 'man' }, teams[1])); let g = 0; while (sim.o.phase === 'adv' && !sim.done && g++ < 600) sim.step(1 / 30); return sim.sc; }); // read the clock when the set starts, after the inbound
  check(starts.every(s => s >= 17.5 && s <= 21) && starts[0] > starts[2], 'the set starts with 17.5 to 21 on a 24 second clock, sooner when they push it (' + starts.map(s => s.toFixed(1)).join(', ') + ')');
})();

// 2. coverages
const P = (E.REAL ? E : E.V1 || E).Sim.prototype, sh0 = P.shoot; let rows = [];
P.shoot = function (p) { const s = this.shotInfo(p); rows.push({ who: p.slot === 0 ? 'hand' : p.slot === 4 ? 'scr' : 'oth', type: s.type, pu: !!p.dribbled, d1: s.d1 }); return sh0.call(this, p); };
const cov = {};
for (const cv of ['drop', 'hedge', 'trap', 'switch', 'stay']) {
  rows = []; let to = 0;
  for (const id of ['hpnr', 'ppop']) { const r = T.run({ style: 'motion', plays: [C.PLAYS.find(p => p.id === id)] }, { style: 'man', match: [0, 1, 2, 3, 4], cover: cv, press: 'normal', help: 'help' }, N); to += +r.to / 2; }
  const n = rows.length || 1, sh = f => rows.filter(f).length / n;
  cov[cv] = { handRim: sh(x => x.who === 'hand' && x.type === 'rim'), oth3w: sh(x => x.who === 'oth' && x.type === 'three' && x.d1 >= 5.3), hand: sh(x => x.who === 'hand'), handMid: sh(x => x.who === 'hand' && (x.type === 'mid' || x.type === 'short')), scrRim: sh(x => x.who === 'scr' && x.type === 'rim'), oth3: sh(x => x.who === 'oth' && x.type === 'three'), to };
  console.log('     ' + cv.padEnd(7) + ' handler shots ' + cov[cv].hand.toFixed(2) + '  handler mid ' + cov[cv].handMid.toFixed(2) + '  screener at rim ' + cov[cv].scrRim.toFixed(2) + '  others from three ' + cov[cv].oth3.toFixed(2) + '  turnovers ' + to.toFixed(3));
}
P.shoot = sh0;
check(cov.drop.handMid > cov.hedge.handMid + 0.05 && cov.drop.handMid > cov.trap.handMid + 0.1, 'drop gives the handler the pull-up jumper');
check(cov.trap.hand < cov.drop.hand - 0.1, 'a trap gets the ball out of the handler\'s hands');
check(cov.trap.oth3 > cov.drop.oth3 + 0.1 && cov.hedge.oth3 > cov.drop.oth3 + 0.05, 'hedge and trap leave the weak side open behind them');
check(cov.switch.scrRim > cov.hedge.scrRim + 0.05, 'a switch leaves the screener sealing a smaller man at the rim');
check(cov.stay.oth3w < cov.hedge.oth3w - 0.03 && cov.stay.oth3w < cov.trap.oth3w - 0.05, 'stay keeps the shooters covered: fewer wide open threes than a hedge or a trap');
check(cov.stay.handRim > cov.drop.handRim + 0.04 && cov.stay.handRim > cov.hedge.handRim + 0.04, 'stay gives the handler a step on the man chasing him: more of his own shots at the rim');

// 3. turnovers, from the league sweep
(function () {
  const f0 = P.finish, kind = {}; let n = 0;
  P.finish = function (type) { if (type === 'to') { const t = (this.events[this.events.length - 1] || {}).txt || ''; const k = /picks off|pokes|goes for the steal/.test(t) ? 'steal' : /charge|moving screen|Traveling/.test(t) ? 'foul' : 'other'; kind[k] = (kind[k] || 0) + 1; } return f0.apply(this, arguments); };
  let tips = 0; const e0 = P.ev; P.ev = function (txt) { if (/gets a hand on the pass/.test(txt)) tips++; return e0.apply(this, arguments); };
  const M = Math.max(1500, N * 12), r = B.summarize(B.run(M, 7)); P.finish = f0; P.ev = e0;
  const tot = (kind.steal || 0) + (kind.foul || 0) + (kind.other || 0);
  console.log('     turnovers ' + r.tov.toFixed(3) + ' a trip: steals ' + ((kind.steal || 0) / M).toFixed(3) + ', offensive fouls and travels ' + ((kind.foul || 0) / M).toFixed(3) + ', other ' + ((kind.other || 0) / M).toFixed(3) + '; tipped and kept ' + (tips / M).toFixed(3));
  check(tot && kind.steal / tot > 0.45 && kind.steal / tot < 0.85, 'steals are most turnovers, not all of them');
  check((kind.foul || 0) / M > 0.008 && (kind.foul || 0) / M < 0.035, 'charges, moving screens and travels happen about as often as in the NBA (1 to 3 a team a game)');
  check(tips / M > 0.01, 'a pass that gets tipped is sometimes tracked down by the offense');
  check(r.extra.frim < 0.5, 'the low man takes away free layups: under half of all shots are at the rim (' + r.extra.frim.toFixed(3) + ')');
})();

// 4. a family of actions: the same pick and roll every trip, seen as a family (fam 6) or not at all, against the smartest defenders
(function () {
  const byIQ = BB.players.slice().sort((a, b) => C.P(b.id).r.diq - C.P(a.id).r.diq).map(p => p.id), smart = byIQ.slice(0, 5);
  function xp(fam) { let s = 0; const M = N * 3; for (let i = 0; i < M; i++) { const off = C.deal(900 + i)[0], sim = new E.Sim([off.map(C.P), smart.map(C.P)], 7000 + i); sim.begin(0);
    const pd = C.defPlan({ sch: 'man', cover: 'drop' }, smart); pd.seen = { n: 0, k: 0, f: 0, fk: 'pnr', fam: fam };
    sim.startPossession(0, C.offPlan(C.PLAYS.find(p => p.id === (i % 2 ? 'hpnr' : 'horns')), null, true, { style: 'motion' }), pd); let g = 0; while (!sim.done && g++ < 5000) sim.step(1 / 30);
    const ls = sim.ftShot || sim.lastShot; s += !ls ? 0 : ls.foul ? (ls.and1 ? ls.pts + ls.xpf : ls.xpf) : ls.pm * (ls.type === 'three' ? 3 : 2); } return s / M; }
  const a = xp(0), b = xp(6);
  console.log('     ball screens, smart defense: fresh ' + a.toFixed(3) + ', after six of them ' + b.toFixed(3) + ' expected points');
  check(b < a - 0.02, 'a smart defense that keeps seeing ball screens gets through them better');
})();

// 5. coverage by personnel
(function () {
  const ps = BB.players.map(p => C.P(p.id)), byH = ps.filter(p => p.r.hnd >= 84);
  const shooter = byH.slice().sort((a, b) => Math.max(b.r.mid, b.r.three) - Math.max(a.r.mid, a.r.three))[0], slasher = byH.slice().sort((a, b) => Math.max(a.r.mid, a.r.three) - Math.max(b.r.mid, b.r.three))[0];
  const rest = ps.filter(p => p.r.hnd < 70 && p.r.hgt >= 80).slice(0, 4).map(p => p.id), def = ps.slice(20, 25).map(p => p.id);
  function drops(h) { const r = C.rng(3); let d = 0; for (let i = 0; i < 600; i++) { const G = { teams: [[h.id].concat(rest), def], off: 0, score: [0, 0], hist: [], calls: [[], []], pos: 0, total: 14 }; const c = C.aiDef(G, 1, 2, r); if (c.sch === 'man' && c.cover === 'drop') d++; } return d / 600; }
  const a = drops(shooter), b = drops(slasher);
  console.log('     computer drops on ' + shooter.name + ' ' + (a * 100).toFixed(0) + '% of trips, on ' + slasher.name + ' ' + (b * 100).toFixed(0) + '%');
  check(a < b, 'the computer drops less against a handler who can pull up');
})();

// 6. four factors on every trip
(function () {
  const teams = C.deal(5), G = { teams, off: 0, score: [0, 0], hist: [], hot: {}, calls: [[], []], pos: 0, total: 14 };
  const r = C.run(G, C.offPlan(C.PLAYS[0], G, true, { style: 'motion' }), C.defPlan({ sch: 'man' }, teams[1]), 77);
  check(Array.isArray(r.ff) && r.ff.length === 7 && r.ff[1] <= r.ff[0] && r.ff[2] <= r.ff[1], 'each trip reports FGA, FGM, 3PM, FTA, boards and turnovers');
})();

// 7. the spammed ball screen
(function () {
  const sim = new E.Sim([C.deal(3)[0].map(C.P), C.deal(3)[1].map(C.P)], 5); sim.begin(0); sim.startPossession(0, C.offPlan(C.PLAYS[0], null, true, { style: 'motion' }), C.defPlan({ sch: 'man' }, C.deal(3)[1]));
  const S = sim.op(0), D = sim.guardOf(S), hp = { x: 25, y: 88.75 }; sim.ball.h = S.i; S.x = 25; S.y = hp.y - 25; S.dribbled = true; sim.defs().forEach((q, j) => { q.x = 2 + j * 3; q.y = 40; }); D.x = 25; D.y = S.y - 3; D.stun = 0.4; D.trailUntil = sim.t + 1; // three feet behind him, still caught on the screen
  const s = sim.shotInfo(S); check((s.d1 - 1.5) / 4.5 < 0.55, 'a man three feet behind the shooter, chasing over the screen, still contests it (d1 ' + s.d1.toFixed(2) + ' ft)');
  const nyk = C.starters('NYK'), den = C.starters('DEN'), P0 = (E.REAL ? E : E.V1 || E).Sim.prototype, s0 = P0.shoot; let sh = 0, w3 = 0;
  P0.shoot = function (p) { const i = this.shotInfo(p); sh++; if (p.slot !== 0 && p.slot !== 4 && i.type === 'three' && i.d1 >= 5.3) w3++; return s0.call(this, p); };
  for (let i = 0; i < N * 2; i++) { const G = { teams: [nyk, den], off: 0, score: [0, 0], hist: [], hot: {}, calls: [[], []], pos: 0, total: 14 }; C.run(G, C.offPlan(C.PLAYS[0], G, true, { style: 'motion' }), C.defPlan({ sch: 'man', cover: 'drop' }, den), 7000 + i); }
  P0.shoot = s0; const tr = N * 2; console.log('     Brunson and Towns high pick and roll against Denver in a drop: wide open kick-out threes ' + (w3 / tr).toFixed(2) + ' a trip');
  check(w3 / tr < 0.1, 'the corner shooter\'s man does not leave him to help on the drive (it was about 0.9 a trip before)');
  const pts = [[], []], xps = [[], []]; /* 12 games: at 6 the realized points swing by 0.2 either way from luck alone */
  for (let g = 0; g < 12; g++) { const G = { teams: [nyk, den], off: 0, score: [0, 0], hist: [], hot: {}, calls: [[], []], pos: 0, total: 48, lvl: 2 }, rnd = C.rng(100 + g);
    for (let t = 0; t < 24; t++) { const call = C.aiDef(G, 1, 2, rnd); G.calls[1].push(call); const play = C.PLAYS[0], res = C.run(G, C.offPlan(play, G, false, { style: 'motion' }), C.defPlan(call, den), 1000 * g + t), sg = C.sig(play);
      G.hist.push({ at: res.shot && res.shot.at ? res.shot.at : null, sig: C.sigText(sg), keys: sg.keys, off: 0, pid: play.id, kind: C.kindOf(play), pts: res.pts, xp: res.xp || 0, whoSlot: res.who >= 0 ? res.who % 5 : -1, look: C.lookOf(call) });
      G.score = res.score; G.pos += 2; if (t < 8) { pts[0].push(res.pts); xps[0].push(res.xp || 0); } else if (t >= 16) { pts[1].push(res.pts); xps[1].push(res.xp || 0); } } }
  const av = a => a.reduce((x, y) => x + y, 0) / a.length; console.log('     the same pick and roll every trip against a hard computer coach: ' + av(pts[0]).toFixed(2) + ' points a trip in the first eight, ' + av(pts[1]).toFixed(2) + ' in the last eight (expected ' + av(xps[0]).toFixed(2) + ' and ' + av(xps[1]).toFixed(2) + ')');
  check(av(xps[1]) < 1.1 && av(pts[1]) < 1.25, 'running the same pick and roll all game does not work: below the league average by the end, in expected and in real points');
})();

// 8. (Dec 2 2026, Shu's screenshot) Shamet has a three with a man 3.7 ft in front of him and Anunoby wide open a swing away on the wing:
//    he makes the extra pass, and the pass is decided by where the men are and how open, not by who the passer is.
//    Shu again: the same look in the middle of a play or at the end of a step has to be found too (the swing read in scan).
(function () {
  const nyk = C.starters('NYK'), gsw = C.starters('GSW'); let passed = 0, lowPassed = 0, swung = 0, lowSwung = 0;
  for (let k = 0; k < 2; k++) for (let sd = 1; sd <= 10; sd++) {
    const ps = nyk.map(C.P); if (k) ps.forEach(p => { p.r.oiq = 40; p.r.pas = 40; p.r.vis = 40; });
    const sim = new E.Sim([ps, gsw.map(C.P)], sd); sim.begin(0);
    sim.startPossession(0, C.offPlan(C.PLAYS[0], null, true, { style: 'motion' }), C.defPlan({ sch: 'man' }, gsw)); let g = 0; while (sim.o.phase === 'adv' && g++ < 600) sim.step(1 / 30);
    const at = (p, hx, hy) => { const w = E.h2w(0, hx, hy); p.x = w.x; p.y = w.y; p.tx = p.x; p.ty = p.y; p.vx = 0; p.vy = 0; };
    const O = sim.offs(), f = re => O.find(p => re.test(p.name)), sh = f(/Shamet/), og = f(/Anunoby/), gd = p => sim.guardOf(p);
    at(f(/Brunson/), 3, 10.5); at(sh, -11, 28.05); at(og, -18.5, 22.05); at(f(/Bridges/), 0, 30); at(f(/Towns/), -22.5, 6.5);
    at(gd(sh), -9.3, 24.65); at(gd(f(/Bridges/)), 0, 26.3); at(gd(f(/Brunson/)), 4, 11.5); at(gd(og), -2.4, 12.7); at(gd(f(/Towns/)), -16.3, 7.4);
    sim.ball.h = sh.i; sh.dribbled = false;
    if (sim.extraPass(sh, sim.shotInfo(sh)) && sim.ball.fly) { if (k) lowPassed++; else passed++; }
    sim.ball.fly = null; sim.ball.h = sh.i; sim.o.xpT = -9; sim.o.late = null; sh.x += 0; /* the same floor in the middle of a play step (no shot decision): the swing read */
    at(og, -18.5, 22.05); const T2 = sim.swing(sh); if (T2 === og) { if (k) lowSwung++; else swung++; }
  }
  console.log('     Shamet contested, Anunoby open on the wing: extra pass ' + passed + ' of 10 (and ' + lowPassed + ' of 10 with a 40 IQ, 40 vision passer)');
  check(passed === 10 && lowPassed === 10, 'the extra pass to a wide open man a swing away does not depend on the passer\'s ratings');
  console.log('     the same floor in the middle of a play step: swings it to Anunoby ' + swung + ' of 10 (' + lowSwung + ' of 10 with the 40 IQ passer)');
  check(swung === 10 && lowSwung === 10, 'in the middle of a play he still finds the wide open man next to him');
})();

console.log(bad ? '\n' + bad + ' realism check(s) failed.' : '\nAll realism checks pass.'); process.exitCode = bad ? 1 : 0;
