// Openness and shot making, as two separate things.
// Openness is what you see: how close the defenders are, how tall and bouncy they are, and how good they are at that contest.
// The make chance is the shooter's own: his rating from that spot, then what the openness takes off it.
// This places players by hand on the court and checks each rule, then checks the labels against what is on the court in real games.
// node tests/openness.js   (run from the repo root)
const path = require('path'), root = path.join(__dirname, '..');
const BB = require(path.join(root, 'data.js')), E = require(path.join(root, 'engine.js')), C = require(path.join(root, 'coach.js'));
let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
const byLast = n => BB.players.find(p => p.last === n).id;
// a shooter and five defenders; a fake player sheet changes one rating at a time
function mk(r) { return Object.assign({}, r); }
function setup(shooterR, defR) {
  const off = [0, 1, 2, 3, 4].map(i => { const p = C.P(BB.players[i].id); return Object.assign({}, p, { r: mk(p.r) }); });
  const def = [5, 6, 7, 8, 9].map(i => { const p = C.P(BB.players[i].id); return Object.assign({}, p, { r: mk(p.r) }); });
  Object.assign(off[0].r, shooterR || {}); Object.assign(def[0].r, defR || {});
  off[0].r.b = {}; def[0].r.b = {}; // no badges: this is about the base rules
  const sim = new E.Sim([off, def], 3); sim.begin(0); sim.startPossession(0, C.offPlan(null, null, false, null), C.defPlan({ sch: 'man', cover: 'drop' }, [5, 6, 7, 8, 9]));
  sim.o.beats = null; sim.clutch = false; sim.hot = {}; sim.sc = 14; sim.d.spots = [];
  return sim;
}
// shooter at half-court spot (hx, hy), his man at gap feet toward the hoop, everyone else far away
function look(sim, hx, hy, gap, opt) {
  opt = opt || {}; const hp = E.hoop(0), w = E.h2w(0, hx, hy), S = sim.op(0); S.x = w.x; S.y = w.y; S.dribbled = !!opt.dribble; S.post = false;
  const ux = (hp.x - S.x), uy = (hp.y - S.y), L = Math.hypot(ux, uy), side = opt.behind ? -1 : 1;
  sim.defs().forEach((q, k) => { q.stun = 0; q.trailUntil = -1; if (k === 0) { q.x = S.x + side * ux / L * gap; q.y = S.y + side * uy / L * gap; } else { const f = E.h2w(0, k % 2 ? -24 : 24, 40 + k); q.x = f.x; q.y = f.y; } });
  sim.offs().forEach((q, k) => { if (k) { const f = E.h2w(0, k % 2 ? -20 : 20, 42 + k); q.x = f.x; q.y = f.y; } });
  if (opt.trail) sim.dp(0).trailUntil = sim.t + 5;
  return sim.shotInfo(S);
}
const avgD = { hgt: 78, vert: 75, pd: 65, rim: 65, blk: 65, str: 75, size: 2.5 };
const avgS = { hgt: 78, vert: 75, three: 80, mid: 76, ins: 75, str: 75, size: 2.5, dnk: 60, cmp: 80 };
const S3 = (sr, dr, gap, o) => look(setup(Object.assign({}, avgS, sr), Object.assign({}, avgD, dr)), 0, 30, gap, o);   // top of the key three, 24.75 feet
const SR = (sr, dr, gap, o) => look(setup(Object.assign({}, avgS, sr), Object.assign({}, avgD, dr)), 1.5, 8.5, gap, o); // a layup

console.log('Openness: what you see');
const gaps = [1.8, 2.5, 3.5, 4.5, 5.5, 7].map(g => S3({}, {}, g));
ok(gaps.every((s, i) => !i || s.open >= gaps[i - 1].open), 'a three gets more open as his man is farther away: ' + gaps.map(s => (s.open * 100).toFixed(0)).join(' '));
ok(gaps[0].open < 0.3 && gaps[gaps.length - 1].open === 1, 'a man in his chest smothers it, nobody within 7 feet is wide open');
ok(S3({}, { hgt: 86 }, 3.5).open < S3({}, {}, 3.5).open - 0.05, 'a taller defender at the same distance closes more of it');
ok(S3({}, { vert: 92 }, 3.5).open < S3({}, {}, 3.5).open, 'a bouncier defender (more ups) closes more of it');
ok(S3({}, { pd: 92 }, 3.5).open < S3({}, { pd: 45 }, 3.5).open - 0.08, 'a good perimeter defender closes more than a poor one');
ok(S3({ hgt: 86 }, {}, 3.5).open > S3({ hgt: 72 }, {}, 3.5).open, 'a taller shooter shoots over the same man');
ok(Math.abs(S3({ three: 95 }, {}, 3.5).open - S3({ three: 60 }, {}, 3.5).open) < 1e-9, 'openness does not depend on how good the shooter is');
ok(S3({}, {}, 2.5, { trail: true }).open > S3({}, {}, 2.5).open, 'a man who was beaten and is trailing contests less');
ok(S3({}, {}, 3, { behind: true }).open > S3({}, {}, 3).open, 'a man on the wrong side of him contests less');
const rg = [1.8, 2.8, 3.8, 5, 7].map(g => SR({}, {}, g));
ok(rg.every((s, i) => !i || s.open >= rg[i - 1].open) && rg[0].open < 0.3 && rg[4].open === 1, 'at the rim too: ' + rg.map(s => (s.open * 100).toFixed(0)).join(' '));
ok(SR({}, { rim: 95, blk: 92 }, 2.8).open < SR({}, { rim: 50, blk: 45 }, 2.8).open - 0.1, 'a rim protector closes more of a layup than a poor one');
ok(SR({}, { hgt: 87 }, 2.8).open < SR({}, { hgt: 76 }, 2.8).open, 'a taller man at the rim closes more of a layup');

console.log('\nMaking it: the shooter\'s own chance, then openness');
const BB0 = E.BADGE_BASE, w3 = S3({}, {}, 8), t3 = S3({}, {}, 2.2); // the test strips badges; an average set of badges gives BADGE_BASE back
ok(w3.pm + BB0 >= 0.37 && w3.pm + BB0 <= 0.43, 'a shooter of this game\'s average (80) makes a wide open three ' + ((w3.pm + BB0) * 100).toFixed(0) + '% before rhythm (NBA wide open: about 39%)');
ok(S3({ three: 95 }, {}, 8).pm + BB0 >= 0.45, 'an elite shooter (95) makes a wide open three ' + ((S3({ three: 95 }, {}, 8).pm + BB0) * 100).toFixed(0) + '%');
ok(w3.pm - t3.pm >= 0.07 && w3.pm - t3.pm <= 0.2, 'smothered costs ' + ((w3.pm - t3.pm) * 100).toFixed(0) + ' points off his wide open three (NBA tracking: about 9 points from wide open to very tight; Shu wants a body in his chest to hurt more, Dec 1)');
ok(S3({ three: 95 }, {}, 3.5).pm > S3({ three: 60 }, {}, 3.5).pm + 0.1, 'at the same openness, the better shooter makes more');
const wl = SR({}, {}, 8), tl = SR({}, { rim: 90, blk: 88, hgt: 85 }, 1.9);
ok(wl.pm + BB0 >= 0.8, 'a wide open layup goes in ' + ((wl.pm + BB0) * 100).toFixed(0) + '% (never a coin flip)');
ok(tl.pm <= 0.6, 'a layup over a rim protector in his chest: ' + (tl.pm * 100).toFixed(0) + '%');
ok(SR({ ins: 92 }, {}, 3).pm > SR({ ins: 60 }, {}, 3).pm + 0.08, 'at the same openness, the better finisher makes more');
const dk = SR({ dnk: 95 }, {}, 3), nd = SR({ dnk: 40 }, {}, 3);
ok(dk.qd > 0 && dk.pm > nd.pm, 'a dunker gets up through the same contest more often: ' + (dk.pm * 100).toFixed(0) + '% against ' + (nd.pm * 100).toFixed(0) + '%');
ok(Math.abs(dk.open - nd.open) < 1e-9, 'dunk or layup, the openness is the same');

console.log('\nLabels match the court (real games)');
const rand = C.rng(5), S = []; let n = 0;
while (n < 3000) { const teams = C.deal(Math.floor(rand() * 1e9) + 1), G = { teams, off: 0, score: [0, 0], hist: [], hot: {}, calls: [[], []], pos: 0, total: 14 };
  for (let k = 0; k < 14 && n < 3000; k++, n++) { const off = G.off, def = 1 - off, call = C.aiDef(G, def, 1, rand), ai = C.aiOff(G, off, 1, rand, G.calls[off]);
    const sim = new E.Sim([teams[0].map(C.P), teams[1].map(C.P)], 900 + n); sim.score = G.score.slice(); sim.begin(off); sim.startPossession(off, C.offPlan(ai.play, G, false, ai.fb), C.defPlan(call, teams[def]));
    let g = 0; while (!sim.done && g++ < 4000) sim.step(1 / 30); sim.st.shots.forEach(s => S.push(s)); G.score = sim.score.slice(); G.off = def; } }
const wide = S.filter(s => s.op >= 0.85), close = wide.filter(s => s.dr < 3);
ok(close.length / Math.max(1, wide.length) < 0.03, 'a shot called wide open almost never has a man within 3 feet (' + close.length + ' of ' + wide.length + ', all beaten men)');
const tight = S.filter(s => s.op < 0.3); ok(tight.every(s => s.dr < 4.5), 'a shot called smothered always has a man within 4.5 feet');
const bin = (L, f) => { const B = L.filter(f); return B.length ? B.reduce((a, s) => a + s.make, 0) / B.length : 0; };
const th = S.filter(s => s.type === 'three');
const cst = (L, f) => { const B = L.filter(f); return B.length ? B.reduce((a, s) => a + s.cost, 0) / B.length : 0; };
const ow3 = cst(th, s => s.op >= 0.85), oc3 = cst(th, s => s.op < 0.3); // what the contest took off each shot: the makes alone mislead, because the tight threes are taken by the best shooters
ok(oc3 - ow3 > 0.05, 'the contest takes ' + (ow3 * 100).toFixed(1) + ' points off threes called wide open, ' + (oc3 * 100).toFixed(1) + ' off smothered ones (made ' + (bin(th, s => s.op >= 0.85) * 100).toFixed(1) + '% and ' + (bin(th, s => s.op < 0.3) * 100).toFixed(1) + '%)');
const rm = S.filter(s => s.type === 'rim'), owr = bin(rm, s => s.op >= 0.85), ocr = bin(rm, s => s.op < 0.3);
ok(owr > 0.78 && owr > ocr + 0.2, 'layups called wide open: ' + (owr * 100).toFixed(1) + '%, smothered: ' + (ocr * 100).toFixed(1) + '%');
console.log(fails ? '\n' + fails + ' failed' : '\nall passed'); process.exitCode = fails ? 1 : 0;
