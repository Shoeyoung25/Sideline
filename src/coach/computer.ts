// @ts-nocheck
// Copyright (c) 2026 Shuyang Fei. All rights reserved. Not licensed for use, copying or distribution; see LICENSE.
/* coach.js: the computer coach (split from coach.js). */
import { C, clamp } from './core';
import { FIT } from './playbook';

// ---------- the computer coach ----------
// lvl 0 easy, 1 normal, 2 hard. It never sees the call you are making now: only the rosters and what you have already done.
// What each play is worth against each look, in points per possession. Measured with matrix.js (900 possessions a cell, random teams).
C.TABLE = { hpnr: [1.26, 1.35, 1.13, 1.33, 1.39, 1.37, 1.41, 1.07, 1.30], ppop: [1.09, 1.09, 1.23, 1.14, 1.26, 1.16, 1.24, 1.06, 1.23], horns: [1.20, 1.28, 1.21, 1.23, 1.43, 1.44, 1.36, 0.94, 1.38], pin: [1.33, 1.33, 1.33, 1.09, 1.32, 1.15, 1.18, 1.08, 1.33], flare: [1.13, 1.13, 1.13, 1.11, 1.27, 1.25, 1.19, 1.09, 1.13], dho: [1.18, 1.07, 1.02, 1.17, 1.41, 1.27, 1.25, 0.99, 1.13], weave: [1.13, 1.08, 1.11, 1.09, 1.37, 1.31, 1.23, 0.98, 1.12], gng: [1.30, 1.30, 1.30, 1.30, 1.40, 1.33, 1.27, 1.36, 1.30], back: [1.37, 1.37, 1.37, 1.37, 1.30, 1.34, 1.29, 1.30, 1.37], post: [1.23, 1.23, 1.23, 1.23, 1.09, 1.18, 1.17, 1.15, 1.23], iso: [1.09, 1.09, 1.09, 1.09, 1.29, 1.17, 1.17, 1.00, 1.09], dnk: [1.19, 1.19, 1.19, 1.18, 1.41, 1.32, 1.21, 1.11, 1.19] };
export var KTAB = { pnr: [1.18, 1.24, 1.19, 1.23, 1.36, 1.32, 1.34, 1.02, 1.30], screen: [1.23, 1.23, 1.23, 1.10, 1.29, 1.20, 1.19, 1.08, 1.23], drive: [1.15, 1.11, 1.10, 1.13, 1.37, 1.27, 1.21, 1.02, 1.13], cut: [1.33, 1.33, 1.33, 1.33, 1.35, 1.33, 1.28, 1.33, 1.33], post: [1.23, 1.23, 1.23, 1.23, 1.09, 1.18, 1.17, 1.15, 1.23] };
C.v2 = C.v2 || {}; C.v2.KTAB = KTAB; // what each kind of action is worth against each look (the reveal's verdict for a drawn play)
export var BASE = [1.21, 1.21, 1.20, 1.19, 1.33, 1.27, 1.25, 1.09, 1.23];
// what kind of play a drawn play is, so the computer can react to it the way it reacts to the playbook
C.kindOf = function (play) {
  if (C.KIND[play.id]) return C.KIND[play.id];
  var scr = 0, drv = 0, post = 0, cut = 0, sh = 0; (play.beats || []).forEach(function (bt) { bt.forEach(function (a) { if (a.k === 'scr') scr++; else if (a.k === 'drv' || a.k === 'lay') { drv++; if (a.post) post++; } else if (a.k === 'mv' && a.y < 11) cut++; else if (a.k === 'sh') sh++; }); });
  return post ? 'post' : scr && drv ? 'pnr' : scr ? 'screen' : cut ? 'cut' : 'drive';
};
export function quickEdge(o, d) { return (o.c.hdl * 0.6 + o.c.spd * 0.4) - (d.c.per * 0.65 + d.c.spd * 0.35); }
export function sizeEdge(o, d) { return (o.c.ins + o.c.pwr * 0.5 + o.r.hgt * 2) - (d.c.rmd + d.c.pwr * 0.5 + d.r.hgt * 2); }
export function guardFor(match, slot) { var j = match.indexOf(slot); return j < 0 ? slot : j; }
// how much this group of players adds to (or takes off) a play's usual value, given who is likely guarding them
export function fitBonus(playId, perm, O, D, match) {
  var ro = C.ROLES[playId] || [], kind = C.KIND[playId], a = ro[0] ? O[perm[ro[0][0]]] : O[0], b = ro[1] ? O[perm[ro[1][0]]] : null, da = D[guardFor(match, ro[0] ? perm[ro[0][0]] : 0)];
  if (kind === 'pnr') return 0.004 * (quickEdge(a, da) - 8) + 0.003 * ((b ? (ro[1][2] === 'popper' ? b.c.sht : b.c.ins) : 80) - 80) + 0.002 * (a.c.vis - 82);
  if (kind === 'screen') return 0.012 * (a.c.sht - 83);
  if (kind === 'post') return 0.004 * (sizeEdge(a, da) - 6);
  if (kind === 'cut') return 0.004 * (a.c.spd - da.c.spd) + 0.003 * (a.c.ins - 78) + 0.002 * ((b ? b.c.vis : 80) - 80);
  return 0.005 * (quickEdge(a, da) - 8) + 0.003 * (a.c.ins - 80);
}
export function lookOdds(calls) { // what look is coming, judged from the last few
  var n = C.LOOKS.length, w = [], k; for (k = 0; k < n; k++) w.push(calls && calls.length ? 0.05 : 1 / n);
  if (calls && calls.length) { var wt = 0.6; for (k = calls.length - 1; k >= 0 && k >= calls.length - 3; k--) { w[C.lookOf(calls[k])] += wt; wt /= 2; } }
  var t = 0; w.forEach(function (x) { t += x; }); return w.map(function (x) { return x / t; });
}
// the last possession of the game: who leads, and by how much (from the defense's side)
C.lateSpot = function (G) { var fin = !!G && G.total > 0 && G.pos === G.total - 1 && !C.v2.preQ4(G); /* before a 4th quarter the last coached trip is not the last trip */ return { final: fin, lead: G ? G.score[1 - G.off] - G.score[G.off] : 0 }; };
C.KINDS = ['pnr', 'screen', 'drive', 'cut', 'post'];
// what the offense is likely to run next: a prior from its roster, then what it has actually run (a scouting report)
C.kindOdds = function (G, team, lvl) {
  var O = G.teams[1 - team].map(C.P), w = {}, k, t = 0;
  var hdl = 0, sht = 0, big = 0, spd = 0; O.forEach(function (p) { hdl = Math.max(hdl, p.c.hdl); sht += p.c.sht / 5; big = Math.max(big, p.c.ins + (p.r.hgt - 80) * 2); spd += p.c.spd / 5; });
  w.pnr = 1 + clamp((hdl - 85) * 0.06, -0.4, 0.6); w.screen = 1 + clamp((sht - 78) * 0.06, -0.4, 0.6); w.drive = 1 + clamp((hdl - 85) * 0.04, -0.3, 0.4); w.cut = 0.8 + clamp((spd - 78) * 0.04, -0.3, 0.3); w.post = 0.5 + clamp((big - 88) * 0.05, -0.3, 0.6);
  var theirs = (G.hist || []).filter(function (h) { return h.off === 1 - team; }).slice(-6), r = lvl === 2 ? 1.5 : 1.15;
  theirs.forEach(function (h, i) { if (w[h.kind] != null) w[h.kind] += (lvl === 2 ? 1.4 : 1) * Math.pow(r, i - theirs.length + 1); });
  for (k in w) t += w[k]; for (k in w) w[k] /= t;
  return w;
};
// the computer coach's pointers: when one of their last three trips ran an action he has now seen at least twice, he points his
// defense at its screen and at the spot it was drawn to get the ball to (sometimes telling them to jump that pass instead)
C.aiSpots = function (theirs, lvl, rand) {
  if (!lvl || !theirs.length) return [];
  var best = null, bf = 0; theirs.slice(-3).forEach(function (h) { if (!h.sig || !h.keys || !h.keys.length) return; var f = 0, age = 0;
    for (var i = theirs.length - 1; i >= 0; i--) { f += Math.max(0, (C.likeSig(theirs[i].sig, h.sig) - 0.4) / 0.6) * Math.pow(0.8, age); age++; }
    if (f > bf) { bf = f; best = h; } });
  var out = [];
  if (best && bf >= 1.5 && rand() < (lvl === 2 ? 0.85 : 0.5)) out = best.keys.slice(0, lvl === 2 ? 2 : 1).map(function (k) { return { k: k[0] === 'deny' && Math.hypot(k[1], k[2] - 5.25) > 12 && rand() < 0.35 ? 'steal' : k[0], x: k[1], y: k[2] }; }); // never gamble on a pass at the rim
  // a shooter who keeps scoring from the same spot: tell them to fight him for it
  var made = theirs.slice(-4).filter(function (h) { return h.at && h.pts >= 2 && Math.hypot(h.at[0], h.at[1] - 5.25) > 9; }), hotAt = null;
  made.forEach(function (a, i) { made.forEach(function (b, j) { if (j > i && a.whoSlot === b.whoSlot && Math.hypot(a.at[0] - b.at[0], a.at[1] - b.at[1]) < 7) hotAt = [(a.at[0] + b.at[0]) / 2, (a.at[1] + b.at[1]) / 2]; }); });
  if (hotAt && out.length < 3 && !out.some(function (z) { return Math.hypot(z.x - hotAt[0], z.y - hotAt[1]) < 6; }) && rand() < (lvl === 2 ? 0.9 : 0.5)) out.push({ k: 'deny', x: hotAt[0], y: hotAt[1] });
  return C.cleanSpots(out);
};
C.aiDef = function (G, team, lvl, rand) {
  var defIds = G.teams[team], offIds = G.teams[1 - team], O = offIds.map(C.P), D = defIds.map(C.P), k;
  var call = { sch: 'man', cover: 'drop', match: [0, 1, 2, 3, 4], focus: null };
  if (lvl === 0) { if (rand() < 0.2) { call.sch = 'zone'; call.zone = 'z23'; } return call; }
  var theirs = (G.hist || []).filter(function (h) { return h.off === 1 - team; }), n = C.LOOKS.length;
  var pts = [0, 0, 0, 0, 0]; theirs.forEach(function (h) { if (h.whoSlot >= 0 && h.pts > 0) pts[h.whoSlot] += h.pts; });
  call.match = C.bestMatch(defIds, offIds, lvl === 2 ? pts : null); // a hard coach puts his best defender on whoever is hurting him
  // expected points against each look: the scouting report on what they run, times what each kind of play is worth against that look
  var odds = C.kindOdds(G, team, lvl), exp = [];
  for (k = 0; k < n; k++) { var v = 0; for (var kd in odds) v += odds[kd] * (KTAB[kd] || KTAB.drive)[k]; exp.push(v); }
  // roster read: shooters punish zones, a tall front line makes switching cost more, good ball handlers beat pressure
  var avgS = 0, avgH = 0, hmin = 99, hmax = 0; O.forEach(function (p) { avgS += p.c.sht / 5; avgH += (p.c.hdl + p.c.vis) / 10; }); D.forEach(function (p) { hmin = Math.min(hmin, p.r.hgt); hmax = Math.max(hmax, p.r.hgt); });
  var zs = clamp((avgS - 78) * 0.012, -0.08, 0.1);
  for (k = 4; k <= 7; k++) exp[k] += 0.08; exp[7] += 0.1; /* full-court pressure for a whole trip is rarer still: it costs legs and fouls */ // a coach's habit: man to man is home, a zone or full pressure is a change-up (NBA teams play zone on only a few percent of possessions)
  exp[4] += zs; exp[6] += zs; exp[5] -= zs * 0.5; exp[3] += clamp(((hmax - hmin) - 8) * 0.01, -0.05, 0.08); exp[7] += clamp((avgH - 80) * 0.012, -0.07, 0.08);
  // scheme to personnel, the way a real staff picks its ball-screen coverage: drop off a handler who cannot punish it from mid-range
  // or three, show against a downhill driver, trap the star who will not give it up, and stay home with everyone against a team of shooters
  var hh = O[0]; O.forEach(function (p) { if (p.c.hdl + p.c.vis > hh.c.hdl + hh.c.vis) hh = p; });
  var bg2 = O.slice().sort(function (a, b) { return b.r.hgt - a.r.hgt; }).slice(0, 2), pop = Math.max(bg2[0].r.three, bg2[1].r.three), dbig = D.slice().sort(function (a, b) { return b.r.hgt - a.r.hgt; })[0];
  var pull = Math.max(hh.r.mid, hh.r.three), pw = 0.5 + odds.pnr; // the more ball screens they run, the more the coverage matters
  exp[0] += pw * (clamp((pull - 82) * 0.007, -0.05, 0.08) + clamp((pop - 76) * 0.004, -0.02, 0.05) - clamp((dbig.r.rim - 75) * 0.003, -0.03, 0.05));
  exp[1] += pw * (clamp((70 - dbig.r.spd) * 0.004, -0.03, 0.06) - clamp((hh.r.ins - 82) * 0.003, -0.02, 0.04));
  exp[2] += pw * (clamp((hh.c.vis - 84) * 0.007, -0.06, 0.07) - clamp((hh.r.ovr - 88) * 0.006, -0.03, 0.05));
  exp[8] += pw * (clamp((Math.max(hh.c.hdl, hh.c.spd) - 84) * 0.005, -0.03, 0.05) - clamp((avgS - 79) * 0.005, -0.03, 0.04)); // stay home against a team of shooters; not against a handler who beats his man off the screen
  if (n > 9) C.v2.def(exp, pw, hh, dbig); // the V2 engine's two extra coverages (ice, at the level)
  // do not become predictable: a look they have just seen, and scored on, is worth less the next time
  var own = (G.calls && G.calls[team]) || [], run = 0; if (own.length) { var li = C.lookOf(own[own.length - 1]); for (k = own.length - 1; k >= 0 && C.lookOf(own[k]) === li; k--) run++; var lastH = theirs[theirs.length - 1]; exp[li] += 0.035 * run + (lastH && lastH.pts ? 0.03 * lastH.pts : -0.02); }
  // pick by softmax: the best look most often, a close second sometimes, so a human cannot simply read the computer
  var tau = lvl === 2 ? 0.03 : 0.06, mn = Math.min.apply(null, exp), wts = exp.map(function (v) { return Math.exp(-(v - mn) / tau); }), tw = 0; wts.forEach(function (x) { tw += x; });
  var roll = rand() * tw, best = 0; for (k = 0; k < n; k++) { roll -= wts[k]; if (roll <= 0) { best = k; break; } }
  var L = C.LOOKS[best]; call.sch = L.sch; if (L.cover) call.cover = L.cover; if (L.zone) call.zone = L.zone;
  // one man to take away: whoever is hurting us, or a non shooter to help off
  var star = 0, worst = 0; for (k = 1; k < 5; k++) { if (O[k].r.ovr + pts[k] * 2 > O[star].r.ovr + pts[star] * 2) star = k; if (O[k].c.sht < O[worst].c.sht) worst = k; }
  if (call.sch === 'zone' && lvl === 2 && pts[star] >= 7 && rand() < 0.5) { call.zone = 'box1'; call.chase = star; }
  var foci = [];
  if (O[star].r.ovr >= 90 || pts[star] >= 5) foci.push({ k: pts[star] >= 6 && O[star].c.vis < 86 && O[star].r.ovr >= 93 ? 'dbl' : 'deny', s: star });
  if (O[worst].c.sht <= 66 && worst !== star) foci.push({ k: 'sag', s: worst });
  if (call.sch !== 'zone' && foci.length && rand() < (lvl === 2 ? 0.75 : 0.45)) call.focus = pts[star] >= 5 || rand() < 0.5 ? foci[0] : foci[foci.length - 1];
  // scouting the actions: a play (or the same action with a cut changed) they keep running gets pointed out to the defense
  var pts0 = C.aiSpots(theirs, lvl, rand); if (pts0.length) call.pts = pts0;
  // the last possession, ahead: take the three away. Up three, a hard coach fouls when they have a shooter who can tie it
  var ls = C.lateSpot(G);
  if (ls.final && ls.lead >= 2 && ls.lead <= 3) { call.late = 'no3'; call.focus = null; }
  return call;
};
// what the computer falls back on when its play is stopped
C.aiFallback = function (ids) {
  var O = ids.map(C.P), h = 0, b = 0, k; for (k = 1; k < 5; k++) { if (O[k].c.hdl + O[k].c.vis > O[h].c.hdl + O[h].c.vis) h = k; if (FIT.post(O[k].c, O[k].r) > FIT.post(O[b].c, O[b].r)) b = k; }
  if (O[h].c.hdl >= 88) return { style: 'pnr', focus: h }; if (O[b].c.ins >= 86 && O[b].r.hgt >= 82) return { style: 'post', focus: b }; return { style: 'motion' };
};
// returns { base, play (ready for the engine), perm, fb }
C.aiOff = function (G, team, lvl, rand, theirCalls) {
  var ids = G.teams[team], plays = C.PLAYS, cands = [], k, O = ids.map(C.P), D = G.teams[1 - team].map(C.P), n = C.LOOKS.length, fb = lvl ? C.aiFallback(ids) : { style: 'motion' };
  if (lvl === 0) { var p0 = plays[Math.floor(rand() * plays.length)], f0 = C.fitPerm(p0.id, ids); return { base: p0, play: C.remap(p0, f0), perm: f0, fb: fb }; }
  plays.forEach(function (p) {
    cands.push([p, C.fitPerm(p.id, ids)]);
    if (lvl === 2) { // also try the next two men in the lead job: this is how it finds a mismatch
      var ro = (C.ROLES[p.id] || [])[0]; if (!ro) return;
      var order = [0, 1, 2, 3, 4].sort(function (a, b) { return FIT[ro[2]](O[b].c, O[b].r) - FIT[ro[2]](O[a].c, O[a].r); });
      for (k = 1; k < 3; k++) cands.push([p, C.fitPerm(p.id, ids, [order[k]])]);
    }
  });
  var lastC = theirCalls && theirCalls.length ? theirCalls[theirCalls.length - 1] : null, match = lastC && lastC.match ? lastC.match : C.bestMatch(G.teams[1 - team], ids);
  var odds = lookOdds(null); if (lvl === 2) { var ho = lookOdds(theirCalls); odds = odds.map(function (u, i) { return u * 0.75 + ho[i] * 0.25; }); } // a good coach changes looks, so the last one is only a hint
  var mine = (G.hist || []).filter(function (h) { return h.off === team; }).slice(-3), best = null, bs = -1e9;
  cands.forEach(function (cd) {
    var row = C.TABLE[cd[0].id], v = 0; for (k = 0; k < n; k++) v += odds[k] * row[k];
    v += fitBonus(cd[0].id, cd[1], O, D, match) * (lvl === 2 ? 1 : 0.6);
    var fo = lastC && lastC.focus, ro0 = (C.ROLES[cd[0].id] || [])[0], lead = ro0 ? cd[1][ro0[0]] : -1; // do not run the play straight at the man they are taking away
    if (fo && fo.s === lead) v += fo.k === 'deny' ? (cd[0].id === 'back' ? 0.08 : -0.12) : fo.k === 'dbl' ? -0.06 : (ro0[2] === 'shooter' ? 0.03 : -0.03);
    mine.forEach(function (h, hi) { if (h.pid === cd[0].id) v -= 0.09; else if (C.KIND[h.pid] === C.KIND[cd[0].id]) v -= 0.05 * Math.pow(0.8, mine.length - 1 - hi); }); // a defense that has seen it is waiting for it: rotate the calls, and the kind of action too (the recent ones count most)
    v += ({ pnr: 0.03, screen: 0.01, drive: 0.04, cut: -0.05, post: -0.04 })[C.KIND[cd[0].id]] || 0; // a coach's habit, like man on defense: an NBA offense lives in the pick and roll, and a cut or a post-up is a counter, not the whole playbook (cuts are about 6% of NBA plays, post-ups about 5%, isolations and handoffs about 15%)
    v += (rand() - 0.5) * (lvl === 2 ? 0.1 : 0.3);
    if (v > bs) { bs = v; best = { base: cd[0], play: C.remap(cd[0], cd[1]), perm: cd[1], fb: fb }; }
  });
  var ls = C.lateSpot(G); if (ls.final && ls.lead >= 3) best.fb = Object.assign({}, best.fb, { need3: true }); // down three with the last ball: only a three will do
  return best;
};
