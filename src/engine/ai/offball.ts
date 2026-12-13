// @ts-nocheck
// Copyright (c) 2026 Shuyang Fei. All rights reserved. Not licensed for use, copying or distribution; see LICENSE.
/* OFF THE BALL: spacing, cuts and gap cuts, screens set, the computer's own actions when the play is over (split from the engine files by topic, Dec 4 2026; code unchanged). */
import { iqQ } from './vision';
import { E, SPOTS, clamp, dist, h2w, hoop, pd, w2h } from '../core';
import { Sim, bg } from '../sim';

// ---------- named actions ----------
// Ghost: the screener runs up as if to screen and slips away before contact. Against a coverage that jumps the screen (hedge,
// trap, switch) his man has already left him; against a drop nobody bites.
Sim.prototype.ghost = function (S) {
  var d = this.d, G = this.guardOf(S), H = this.holder(); if (!G || !H || d.style === 'zone' || pd(S, H) > 16) return;
  var cov = d.style === 'switch' ? 'switch' : d.cover; if (cov !== 'hedge' && cov !== 'trap' && cov !== 'switch' && cov !== 'level') return;
  if (this.rand() < clamp(0.25 + (G.r.diq - 75) / 50, 0.05, 0.6)) return; // a sharp big reads the fake
  G.mode = 'hedge'; G.modeUntil = this.t + 0.8; G.reactUntil = this.t + 0.35; this.tag(3, S); this.ev(G.name + ' jumps out for a screen that never comes. ' + S.name + ' ghosts away.', 'play');
};
// ---------- offense brain ----------
Sim.prototype.spaceOthers = function (busy) {
  var off = this.offTeam, self = this, taken = [], H = this.holder();
  var act = busy.map(function (s) { var q = self.op(s); return w2h(off, q.tx, q.ty); });
  this.offs().forEach(function (q) {
    if (busy.indexOf(q.slot) >= 0 || q === H) return;
    var h = w2h(off, q.x, q.y), best = -1, bd = 1e9;
    SPOTS.forEach(function (sp, k) {
      if (taken.indexOf(k) >= 0) return;
      for (var a = 0; a < act.length; a++) if (dist(sp[0], sp[1], act[a].hx, act[a].hy) < 9) return;
      if (H) { var hh = w2h(off, H.x, H.y); if (dist(sp[0], sp[1], hh.hx, hh.hy) < 9) return; }
      var dd = dist(sp[0], sp[1], h.hx, h.hy); if (dd < bd) { bd = dd; best = k; }
    });
    if (best >= 0) { taken.push(best); var w = h2w(off, SPOTS[best][0], SPOTS[best][1]); q.tx = w.x; q.ty = w.y; q.sp = 0.7; q.scrUntil = 0; q.scrPending = false; }
  });
};
Sim.prototype.genPnr = function (a, b) {
  var off = this.offTeam, H = this.holder(), A = this.op(a), B = this.op(b), beats = [];
  if (H !== A) beats.push([{ k: 'pass', s: H.slot, to: a }]);
  var h = w2h(off, A.x, A.y); if (h.hy < 20) h = { hx: h.hx * 0.6, hy: 27 };
  var side = h.hx >= 0 ? -1 : 1; if (Math.abs(h.hx) < 5) side = this.rand() < 0.5 ? -1 : 1;
  var pre = [{ k: 'scr', s: b, x: h.hx + side * 3.5, y: h.hy - 1.5 }];
  if (dist(h.hx, h.hy, w2h(off, A.x, A.y).hx, w2h(off, A.x, A.y).hy) > 3) pre.push({ k: H === A ? 'drv' : 'mv', s: a, x: h.hx, y: h.hy, soft: 1 });
  beats.push(pre);
  var pop = B.r.three >= 74 && B.r.three > B.r.ins - 12;
  beats.push([{ k: 'drv', s: a, x: h.hx * 0.3 + side * 8, y: Math.max(13, h.hy - 13) },
    pop ? { k: 'mv', s: b, x: h.hx - side * 10, y: 27 } : { k: 'mv', s: b, x: -side * 1.5, y: 8 }]);
  return { beats: beats, busy: [a, b] };
};
// freelance mismatch hunting: feed the post when a big has a small man on him, call a screen to get a weak defender switched onto the
// ball, or attack a weak defender one on one. Only what a coach would see from the bench, and only as often as the handler is smart.
// a switching defense: the screener to call is the man whose defender is the weakest on the ball (null if nobody is worth it)
Sim.prototype.huntScreener = function (H) {
  var d = this.d, gH = this.guardOf(H), self = this; if (!gH || !(d.style === 'switch' || d.cover === 'switch')) return null;
  var S = null, sv = gH.r.pd - 6; this.offs().forEach(function (q) { if (q === H) return; var G = self.guardOf(q); if (G && G.r.pd < sv) { sv = G.r.pd; S = q; } }); return S;
};
// freelance, a smart handler goes at the mismatch: calls the screen that switches the weak defender onto him, or takes the man in front of him.
// (Feeding a big man with a small man on him is a passing option in decide, valued by postEV.)
Sim.prototype.hunt = function (H) {
  var o = this.o, d = this.d, off = this.offTeam, hp = hoop(off), gH = this.guardOf(H), hh = w2h(off, H.x, H.y), side = hh.hx >= 0 ? 1 : -1;
  if (d.style === 'zone' || this.sc < 5 || !gH) return false;
  var S = H.r.ply >= 70 && pd(H, hp) > 18 ? this.huntScreener(H) : null;
  if (S) { var GS = this.guardOf(S), g = this.genPnr(H.slot, S.slot); o.beats = g.beats; o.gen = true; o.bi = 0; this.ev(H.name + ' calls ' + S.name + ' up to screen: he wants ' + GS.name + ' switched onto him.', 'play'); this.spaceOthers(g.busy); if (!this.startBeat(0)) { o.beats = null; o.think = 0.3; } return true; }
  if (H.r.hnd >= 74 && pd(H, hp) > 14 && this.pBeat(H, gH, false) >= 0.5) { // he has his man: take him
    o.beats = [[{ k: 'drv', s: H.slot, x: side * 3, y: 9 }]]; o.gen = true; o.bi = 0; this.ev(H.name + ' likes his matchup with ' + gH.name + ' and goes at him.', 'play'); this.spaceOthers([H.slot]); if (!this.startBeat(0)) { o.beats = null; o.think = 0.3; } return true;
  }
  return false;
};
// off the ball: a smart cutter reads his man. Denied or overplayed, he goes backdoor; his man turns his head to help, he cuts behind
// him (non-shooters cut, shooters stay spaced for the kick-out). One cutter at a time, into an empty paint, then back out to a spot.
Sim.prototype.offBall = function (H) {
  var o = this.o, d = this.d; if (o.phase !== 'run' || this.ball.fly || this.t < (o.obAt || 0)) return; o.obAt = this.t + 0.3;
  var self = this, hp = hoop(this.offTeam), off = this.offTeam, t = this.t, drawn = o.beats && !o.gen, busy = false, cands = [];
  if (this.findGap(H)) return;
  this.offs().forEach(function (q) { // cutters who are done head back out
    if (q === H) return;
    if (q.cutUntil && t > q.cutUntil) { q.cutUntil = 0; if (pd(q, hp) < 12 && (!o.movers || o.movers.indexOf(q) < 0)) { var bk = null, bd = 1e9; SPOTS.forEach(function (sp) { var w = h2w(off, sp[0], sp[1]), ok = true; self.offs().forEach(function (z) { if (z !== q && dist(z.tx, z.ty, w.x, w.y) < 9) ok = false; }); var dd = dist(q.x, q.y, w.x, w.y); if (ok && dd < bd) { bd = dd; bk = w; } }); if (bk) { q.tx = bk.x; q.ty = bk.y; q.sp = 0.8; q.path = null; } } }
    if (q.cutUntil > t || pd(q, hp) < 9 || q.driving) busy = true;
  });
  if (busy || this.sc < 3 || d.style === 'zone' || (H && H.post)) return;
  this.offs().forEach(function (q) {
    if (q === H || q.scrPending || q.scrUntil > t || (q.cutNext || 0) > t || dist(q.x, q.y, q.tx, q.ty) > 1.5 || pd(q, hp) < 15 || (o.movers && o.movers.indexOf(q) >= 0 && (o.beats || o.late))) return;
    var G = self.guardOf(q); if (!G || G.stun > 0.2 || G.reactUntil > t) return;
    var pr = d.ppRule[q.slot] || d.pp[q.slot] || d.press, bx = self.ball.x, by = self.ball.y, front = (G.x - q.x) * (bx - q.x) + (G.y - q.y) * (by - q.y) > 0;
    var deny = (d.deny[q.slot] || d.gamble[G.slot] > t || (!drawn && pr === 'tight' && q.r.three < 78)) && pd(G, q) < 4.5 && front; // a shooter pressed up stays a threat out there; in a drawn play only a real deny sends him
    var watch = !drawn && pd(G, q) > 8 && pd(G, hp) < pd(q, hp) - 6 && q.r.three < 76;
    if (deny || watch) cands.push([q, G, deny]);
  });
  if (!cands.length) return;
  var c = cands[Math.floor(this.rand() * cands.length)], Q = c[0], GQ = c[1];
  if (this.rand() > (0.12 + 0.45 * Math.min(1, iqQ(Q)) + (o.seenD ? 0.08 * Math.min(1, iqQ(Q)) : 0)) * (o.fr === 0 ? 0.5 : o.fr > 1 ? 1.25 : 1)) return; // seeing it and going takes IQ (and a defense he has seen before); the coach's leash holds him back or lets him go
  var qh = w2h(off, Q.x, Q.y), tw = h2w(off, qh.hx >= 0 ? 3 : -3, 6); Q.tx = tw.x; Q.ty = tw.y; Q.sp = 0.95; Q.path = null; Q.cutUntil = t + 1.8; Q.cutNext = t + 4;
  GQ.reactUntil = t + clamp((0.1 + (Q.r.oiq - GQ.r.diq) / 250 + (c[2] ? 0.15 : 0.05)) * (1 - E.FAM * 1.4 * this.famQ(GQ, 'cut')), 0.03, 0.45);
  if (H) H.scanAt = Math.min(H.scanAt || 0, t + 0.3);
  this.ev(Q.name + (c[2] ? ' goes backdoor on ' + GQ.name + '.' : ' cuts behind ' + GQ.name + ', who is watching the ball.'), 'play');
};
// IMPROVISING OFF THE BALL: a smart player reads where the defense is not and goes there. Against a zone he flashes into its
// seams (the middle, an elbow, a short corner); against a man defense he relocates to the spot the help just left. Where he
// goes is his kind of player: shooters find open threes, bigs and slashers the short corner and the dunker spot, passers and
// mid-range scorers the elbows and the middle. How often he sees it is his IQ, the coach's leash and the Zone Buster trait.
export var GAPS = [['the middle', 0, 15, 'mid'], ['the left elbow', -7, 19, 'mid'], ['the right elbow', 7, 19, 'mid'], ['the left short corner', -13, 5, 'in'], ['the right short corner', 13, 5, 'in'], ['the dunker spot', -6, 3.5, 'in'], ['the dunker spot', 6, 3.5, 'in'],
  ['the left corner', -22.5, 6.5, '3'], ['the right corner', 22.5, 6.5, '3'], ['the left wing', -18.5, 22, '3'], ['the right wing', 18.5, 22, '3'], ['the top', 0, 27, '3']];
Sim.prototype.findGap = function (H) {
  var o = this.o, d = this.d, t = this.t, off = this.offTeam, self = this, zone = d.style === 'zone'; if (!H || this.sc < 3.5 || H.post || o.forced) return false;
  var nb = o.beats && !o.gen ? o.beats[o.bi + 1] : null, best = null;
  var openMan = this.offs().some(function (q) { if (q === H) return false; var n = 99; self.defs().forEach(function (z) { n = Math.min(n, pd(z, q)); }); return n >= 7 && self.passRisk(H, q) <= 0.15 && self.catchEV(H, q) >= 1.25; }); if (openMan) return false; // the pass is already there: hold your spot, don't walk through the lane
  this.offs().forEach(function (q) {
    if (q === H || q.scrPending || q.scrUntil > t || (q.cutNext || 0) > t || (q.gapNext || 0) > t || q.driving || dist(q.x, q.y, q.tx, q.ty) > 1.5) return;
    if (o.beats && o.movers && o.movers.indexOf(q) >= 0) return; // he has a job in this step
    if (nb && nb.some(function (a) { return a.s === q.slot || a.to === q.slot; })) return; // and the next step needs him where the play put him
    var iq = Math.min(1, iqQ(q)), see = (0.03 + 0.16 * iq * iq + (zone ? 0.05 * bg(q, 'zon') : 0) + (o.seenD ? 0.03 * iq : 0)) * (o.fr === 0 ? 0.35 : o.fr > 1 ? 1.4 : 1) * (o.beats && !o.gen ? 0.6 : 1);
    q.gapNext = t + 0.9; if (self.rand() > see) return;
    var here = 99; self.defs().forEach(function (z) { here = Math.min(here, pd(z, q)); });
    if (here >= 6) return; // already open where he is: stay in the passer's sight line
    var r = q.r, fit = { '3': clamp((r.three - 70) / 22, 0, 1.2) + (r.t3 || 0.35), mid: clamp((r.mid - 70) / 22, 0, 1.1) * 0.7 + clamp((r.pas - 70) / 25, 0, 1) * (zone ? 0.6 : 0.3), 'in': clamp((r.ins - 70) / 22, 0, 1.1) * 0.6 + (r.size >= 3.5 ? 0.4 : 0) + (r.tr || 0.25) };
    GAPS.forEach(function (g) {
      if (!zone && g[3] === 'mid' && g[1] === 0) return; // the middle is a zone seam; against a man it is just traffic
      var w = h2w(off, g[1], g[2]), go = dist(q.x, q.y, w.x, w.y); if (go < 5 || go > 24) return;
      var nd = 99, crowd = false; self.defs().forEach(function (z) { nd = Math.min(nd, dist(z.x, z.y, w.x, w.y)); });
      self.offs().forEach(function (z) { if (z !== q && (dist(z.x, z.y, w.x, w.y) < 9 || dist(z.tx, z.ty, w.x, w.y) < 9)) crowd = true; });
      if (crowd || nd < 7 || nd < here + 3) return;
      var v = fit[g[3]] * clamp((nd - 5) / 7, 0, 1.2) - go * 0.012;
      if (v > 0.45 && (!best || v > best.v)) best = { q: q, g: g, w: w, v: v };
    });
  });
  if (!best) return false;
  var Q = best.q; Q.tx = best.w.x; Q.ty = best.w.y; Q.sp = 0.95; Q.path = null; Q.cutNext = t + 3.5; Q.gapNext = t + 3.5; if (best.g[3] === 'in') Q.cutUntil = t + 2;
  if (H) H.scanAt = Math.min(H.scanAt || 0, t + 0.3);
  this.ev(Q.name + (zone ? ' reads the zone and flashes to ' : best.g[3] === '3' ? ' sees the help leave and relocates to ' : ' finds the open spot at ') + best.g[0] + '.', 'play');
  return true;
};
Sim.prototype.styleAction = function () {
  var o = this.o, off = this.offTeam, H = this.holder(), self = this, offs = this.offs(), beats = [], busy = [H.slot];
  var hh = w2h(off, H.x, H.y), style = o.style, others = offs.filter(function (q) { return q !== H; });
  function bestBy(arr, f) { var b = arr[0]; arr.forEach(function (q) { if (f(q) > f(b)) b = q; }); return b; }
  if (o.drives >= 2 && style !== 'motion') { // nothing there: swing it out and start again
    var outs = others.filter(function (q) { return pd(q, hoop(off)) > 15 && self.passRisk(H, q) < 0.25; });
    if (outs.length) { var out = bestBy(outs, function (q) { return -self.passRisk(H, q) * 100 + q.r.ply * 0.05; }); o.drives = 0; o.beats = [[{ k: 'pass', s: H.slot, to: out.slot }]]; o.gen = true; o.bi = 0; this.spaceOthers([H.slot, out.slot]); if (!this.startBeat(0)) { o.beats = null; o.think = 0.3; o.fails++; } return; }
  }
  if (style === 'pnr') {
    var hd = o.focus != null ? this.op(o.focus) : (H.r.ply >= 68 ? H : bestBy(offs, function (q) { return q.r.ply; }));
    if (hd !== H && this.passRisk(H, hd) > 0.3) hd = H;
    var scr = bestBy(offs.filter(function (q) { return q !== hd; }), function (q) { return q.r.size * 20 + q.r.ins * 0.3 - pd(q, hd) * 0.4; });
    var hs = hd === H && this.rand() < 0.2 + 0.6 * Math.min(1, iqQ(H)) ? this.huntScreener(H) : null; if (hs) { scr = hs; this.ev(H.name + ' calls ' + hs.name + ' up to screen: he wants ' + this.guardOf(hs).name + ' switched onto him.', 'play'); } // against a switch, a smart handler picks the screener whose man he wants
    var g = this.genPnr(hd.slot, scr.slot); beats = g.beats; busy = g.busy.concat([H.slot]);
  } else if (style === 'iso') {
    var star = o.focus != null ? this.op(o.focus) : bestBy(offs, function (q) { return q.r.ins * 0.5 + q.r.ply * 0.5; });
    if (star !== H) { if (this.passRisk(H, star) < 0.3) beats.push([{ k: 'pass', s: H.slot, to: star.slot }]); else star = H; }
    var sh = w2h(off, star.x, star.y), side = sh.hx >= 0 ? 1 : -1;
    beats.push([{ k: 'drv', s: star.slot, x: side * 2.5, y: 8 }]); busy = [star.slot, H.slot];
  } else if (style === 'post') {
    var big = o.focus != null ? this.op(o.focus) : bestBy(offs, function (q) { return q.r.ins + q.r.size * 9; });
    var bside = hh.hx >= 0 ? 1 : -1;
    if (big === H) { if (pd(H, hoop(off)) > 13) beats.push([{ k: 'drv', s: H.slot, x: bside * 7.5, y: 9.5, soft: 1 }]); }
    else { beats.push([{ k: 'mv', s: big.slot, x: bside * 7.5, y: 9.5 }]); beats.push([{ k: 'pass', s: H.slot, to: big.slot }]); }
    beats.push([{ k: 'drv', s: big.slot, x: bside * 2.5, y: 6.5, post: 1 }]); busy = [big.slot, H.slot];
  } else if (style === 'dnk') {
    var drv = H;
    if (H.r.ply < 66 || o.drives > 1) { var alt = bestBy(others, function (q) { return q.r.ply - pd(q, hoop(off)) * 0.2; }); if (this.passRisk(H, alt) < 0.3) { beats.push([{ k: 'pass', s: H.slot, to: alt.slot }]); drv = alt; } }
    var dh = w2h(off, drv.x, drv.y);
    beats.push([{ k: 'drv', s: drv.slot, x: (dh.hx >= 0 ? 1 : -1) * 2.5, y: 9 }]); busy = [drv.slot, H.slot];
  } else { // motion
    if (this.rand() < (0.2 + 0.6 * Math.min(1, iqQ(H))) * (o.fr === 0 ? 0.5 : o.fr > 1 ? 1.25 : 1) && this.hunt(H)) return; // a smart handler runs at the mismatch first
    var pick = Math.floor(this.rand() * 4); if (pick === o.lastStyle) pick = (pick + 1) % 4; o.lastStyle = pick;
    if (pick === 3 && (H.r.hnd < 70 || o.drives > 1)) pick = 2;
    var near = others.slice().sort(function (a, b) { return pd(a, H) - pd(b, H); });
    var rec = null; for (var k = 0; k < near.length; k++) if (this.passRisk(H, near[k]) < 0.22 && pd(near[k], hoop(off)) > 14) { rec = near[k]; break; }
    if (pick === 0 && rec) { // pass and cut
      beats.push([{ k: 'pass', s: H.slot, to: rec.slot }, { k: 'mv', s: H.slot, x: hh.hx > 0 ? 2 : -2, y: 7 }]); busy = [H.slot, rec.slot];
    } else if (pick === 1) { // screen away for the best shooter
      var shooter = bestBy(others, function (q) { return q.r.three + pd(q, H) * 0.5; });
      var scr2 = bestBy(others.filter(function (q) { return q !== shooter; }), function (q) { return q.r.size * 10 - pd(q, shooter); });
      var s2 = w2h(off, shooter.x, shooter.y), wing = { x: (s2.hx >= 0 ? 1 : -1) * 17, y: 23.5 };
      if (dist(s2.hx, s2.hy, wing.x, wing.y) < 6) wing = { x: (s2.hx >= 0 ? 1 : -1) * 22.5, y: 7 };
      beats.push([{ k: 'scr', s: scr2.slot, x: (s2.hx + wing.x) / 2 + (s2.hx >= 0 ? -1.5 : 1.5), y: (s2.hy + wing.y) / 2 }]);
      beats.push([{ k: 'mv', s: shooter.slot, x: wing.x, y: wing.y }]); busy = [H.slot, shooter.slot, scr2.slot];
    } else if (pick === 3) { // attack off the dribble, then read
      beats.push([{ k: 'drv', s: H.slot, x: (hh.hx >= 0 ? 1 : -1) * 3, y: 10 }]); busy = [H.slot];
    } else if (rec) { // swing
      beats.push([{ k: 'pass', s: H.slot, to: rec.slot }]); busy = [H.slot, rec.slot];
    } else { beats.push([{ k: 'drv', s: H.slot, x: hh.hx * 0.3, y: 12 }]); }
  }
  if (!beats.length) beats.push([{ k: 'drv', s: H.slot, x: hh.hx * 0.3, y: 12 }]);
  o.beats = beats; o.gen = true; o.bi = 0;
  this.spaceOthers(busy);
  if (!this.startBeat(0)) { o.beats = null; o.think = 0.3; o.fails++; }
};
