// @ts-nocheck
// Copyright (c) 2026 Shuyang Fei. All rights reserved. Not licensed for use, copying or distribution; see LICENSE.
/* the open floor (V2, live 4th quarter only): outlet, lanes, early offense, and the defense getting back (split from the engine files by topic, Dec 4 2026; code unchanged). */
import { E, clamp, dist, h2w, hoop, pd, unit, w2h } from '../core';
import { Sim } from '../sim';

// ---------- the possession chain ----------
// How a trip ends decides how the next one starts (NBA 2025-26: after a make 15.2 s to the shot, after a defensive rebound 9.7,
// after a steal 6.9; transition is 15.6% of plays at 1.26 a play). The end of each trip is handed to the next one (G.chain).
Sim.prototype.chainOut = function () {
  var dn = this.done; if (!dn) return null;
  var k = dn.type === 'dreb' ? 'dreb' : dn.type === 'to' && dn.label === 'Steal' ? 'steal' : dn.type === 'make' ? 'make' : 'dead';
  var hp = hoop(this.offTeam), h = this.ball.h, pos = this.endPos || this.P.map(function (q) { return [q.x, q.y]; });
  return { k: k, team: this.defTeam, h: k === 'dreb' || k === 'steal' ? h : -1, long: k === 'dreb' && h >= 0 && dist(pos[h][0], pos[h][1], hp.x, hp.y) > 12, pos: pos.map(function (q) { return [Math.round(q[0] * 100) / 100, Math.round(q[1] * 100) / 100]; }) };
};
// called by startPossession once the trip is set up: after a defensive rebound or a steal the new offense may push it.
// Push (pace 'quick') always runs; Set it up (pace 'patient') walks it up into the half court as V1 does; normal pushes
// whenever the defense is not already back.
Sim.prototype.chainStart = function (po) {
  var c = this.chain, off = this.offTeam, self = this; this.startKind = 'set';
  if (!c || c.team !== off || !(c.k === 'dreb' || c.k === 'steal') || !c.pos || c.pos.length !== 10 || c.h < 0 || this.P[c.h].team !== off) return;
  var hpOld = hoop(1 - off), back = 0; for (var j = 0; j < 5; j++) { var q = c.pos[this.defTeam * 5 + j]; if (dist(q[0], q[1], hpOld.x, hpOld.y) > 47) back++; } // old offense already past half court on its way back
  var pace = po.pace || 'normal', push = pace === 'quick' || (pace !== 'patient' && (c.k === 'steal' || c.long || back <= E.V2.PUSH_BACK));
  if (!push) { this.startKind = 'setup'; return; }
  this.startKind = 'push';
  this.P.forEach(function (p, i) { p.x = p.tx = c.pos[i][0]; p.y = p.ty = c.pos[i][1]; p.cvx = p.cvy = 0; p.vx = p.vy = 0; p.stun = 0; p.spr = true; p.sp = 1; p.path = null; });
  this.ball.h = c.h; var H = this.P[c.h]; this.ball.x = H.x; this.ball.y = H.y; this.ball.z = 0; H.catchT = this.t; H.dribbled = true;
  var o = this.o; o.phase = 'trans'; o.inbPassed = true; o.trans = { t0: this.t, outlet: false, acted: false, steal: c.k === 'steal' }; o.think = c.k === 'steal' ? 0.1 : 0.35; // the rebounder turns and finds the outlet
  this.sc = E.CLOCK - (c.k === 'steal' ? 0.3 : 0.6);
  // lanes: the best handler takes the ball up, the two quickest wings sprint wide to the corners, a big runs to the rim, the other trails
  var offs = this.offs(), hd = offs.slice().sort(function (a, b) { return b.r.ply - a.r.ply; })[0], rest = offs.filter(function (q) { return q !== hd; });
  o.handler = hd.slot; var hx = w2h(off, H.x, H.y).hx, side = hx >= 0 ? 1 : -1;
  var wings = rest.slice().sort(function (a, b) { return (b.r.spd - b.r.size * 4) - (a.r.spd - a.r.size * 4); }).slice(0, 2), bigs = rest.filter(function (q) { return wings.indexOf(q) < 0; }).sort(function (a, b) { return b.r.size - a.r.size; });
  wings.sort(function (a, b) { return w2h(off, a.x, a.y).hx - w2h(off, b.x, b.y).hx; });
  var lane = function (p, x, y) { var w = h2w(off, x, y); p.tx = w.x; p.ty = w.y; };
  lane(wings[0], -21.5, 9); lane(wings[1], 21.5, 9); if (bigs[0]) lane(bigs[0], side * 2.5, 6.5); if (bigs[1]) lane(bigs[1], -side * 6, 27);
  var hyB = w2h(off, H.x, H.y).hy;
  if (hd === H) lane(H, side * 3, 24);
  else if (H.r.ply >= 72) lane(hd, -side * 17, Math.min(23, Math.max(9, w2h(off, hd.x, hd.y).hy))); // a rebounder who can handle it brings it himself: the guard runs the other lane (already ahead of it: he stays ahead)
  else { var hyG = w2h(off, hd.x, hd.y).hy, hyT = clamp(hyB - 10, 47, 70); lane(hd, side * 15, hyT > hyG + 3 ? hyG : hyT); } // the outlet: the guard comes to the ball's side, a step ahead of it (never back past where he already is)
  this.d.trans = true; this.ev(c.k === 'steal' ? 'Off the steal: they are out and running.' : 'Off the rebound, they push it up the floor.', 'play');
};
// the offense in the open floor: outlet, push, throw it ahead, and take what the numbers give; if the defense gets back, flow into
// the half court (the drawn play, with less on the clock)
Sim.prototype.updTrans = function (dt) {
  var o = this.o, T = o.trans, H = this.holder(), hp = hoop(this.offTeam), self = this, el = this.t - T.t0; if (!H) return;
  o.think -= dt; if (o.think > 0) return; o.think = 0.12;
  var hd = this.op(o.handler);
  if (H !== hd && !T.outlet && H.r.ply < 72 && pd(H, hp) > 50) { // the big who rebounded it gets it to the guard
    if (pd(H, hd) < 40 && this.passRisk(H, hd) < 0.2) { T.outlet = true; this.pass(H, hd); var w = h2w(this.offTeam, w2h(this.offTeam, H.x, H.y).hx > 0 ? -5 : 5, 27); H.tx = w.x; H.ty = w.y; o.think = 0.3; return; }
    if (el > 1) { T.outlet = true; var hg = w2h(this.offTeam, hd.x, hd.y), wg = h2w(this.offTeam, hg.hx >= 0 ? 17 : -17, Math.min(23, Math.max(9, hg.hy))); hd.tx = wg.x; hd.ty = wg.y; } // nobody got open for it: the big brings it and the guard runs ahead
  }
  if (H.tx === H.x && H.ty === H.y || dist(H.tx, H.ty, hp.x, hp.y) > 30) { var u = unit(hp.x, hp.y, H.x, H.y); H.tx = hp.x + u.x * 22; H.ty = hp.y + u.y * 22; H.tx = clamp(H.tx, 4, 46); } // push it at the top of the key
  var dH = pd(H, hp);
  if (dH > 26) { if (el > 0.4 && this.transition()) { T.acted = true; this.endTrans(false); } return; } // throw it ahead, or take it all the way when nobody is back
  if (this.transRead(H, el)) { T.acted = true; if (o.phase === 'trans') this.endTrans(false); return; } // a look worth taking: the layup, the open three, the pass to the man ahead
  if (dH < 19 || el > E.V2.TRANS_MAX || (el > 1.2 && dist(H.x, H.y, H.tx, H.ty) < 1.5)) { this.ev('The defense gets back. ' + H.name + ' pulls it out and sets it up.', 'i'); this.endTrans(true); }
};
// the read in the open floor: only the looks a break is for (the rim, a numbers drive, the man ahead, the trailer's open three);
// a pull-up two in transition is a bad shot, so it is never one of them
Sim.prototype.transRead = function (H, el) {
  var o = this.o, V = E.V2, hp = hoop(this.offTeam), self = this, best = null, bv = V.TRANS_BAR - Math.min(0.15, el * 0.03), noise = this.readNoise(Math.min(1, (H.r.oiq - 60) / 36));
  var si = this.shotInfo(H); if (si.type === 'rim' || (si.type === 'three' && si.d1 >= 4.5)) { var v0 = si.ev + noise * 0.5 + (si.type === 'three' ? tendT(H) + V.TRANS3 : 0); if (v0 > bv) { bv = v0; best = { k: 'sh' }; } }
  var dB = pd(H, hp), nO = 0, nD = 0; this.offs().forEach(function (q) { if (pd(q, hp) < dB + 4) nO++; }); this.defs().forEach(function (q) { if (pd(q, hp) < dB + 2) nD++; });
  if (nO - nD >= 2 || this.laneOpen(H)) { var dv = this.driveEV(H) + V.TRANS_DRV * Math.max(0, nO - nD) + noise * 0.5; if (dv > bv) { bv = dv; best = { k: 'drv' }; } } // numbers: attack the rim
  this.offs().forEach(function (T) { if (T === H) return; var L = self.passOpt(H, T, 0, false, 0.6); if (!L.seen || L.per > 0.2) return; if (L.typ === 'three') L.v += V.TRANS3; /* the trailer and the corner: the transition three */ if (L.v > bv) { bv = L.v; best = { k: 'pass', T: T, post: L.post }; } });
  if (!best) return false;
  if (best.k === 'sh') { this.shoot(H); return true; }
  if (best.k === 'pass') { this.pass(H, best.T); o.think = 0.3; return true; }
  this.fastBreak(H); return true;
};
export function tendT(H) { return clamp((H.r.three - 80) * 0.006, -0.06, 0.06); } // a shooter likes his transition three
// end the break. set: nothing came of it, so set up the play; else something was taken and they play on from it (freelance)
Sim.prototype.endTrans = function (set) {
  var o = this.o; if (o.phase === 'trans') o.phase = 'run'; this.d.trans = false;
  this.offs().forEach(function (q) { q.spr = false; });
  if (set) { o.think = 0.2; o.drives = 0; o.passes = 0; this.offs().forEach(function (q) { if (q !== this.holder()) { q.tx = q.x; q.ty = q.y; } }, this); if (o.plays.length) this.loadPlay(0); else this.spaceOthers([]); }
  else { o.free = true; o.transHit = true; }
};
// the defense in the open floor: sprint back, the first man back takes the rim, the next stops the ball, the rest match up with
// whoever is nearest (cross-matches stay after the break: the matchups a coach then has to live with)
Sim.prototype.updDefTrans = function (dt) {
  var d = this.d, off = this.offTeam, hp = hoop(off), H = this.holder(), self = this, bx = this.ball.x, by = this.ball.y, dB = dist(bx, by, hp.x, hp.y);
  var defs = this.defs(), offs = this.offs(), ahead = defs.filter(function (q) { return pd(q, hp) < dB + 2; }).sort(function (a, b) { return pd(a, hp) - pd(b, hp); }), used = {}, tgt = {}, took = {};
  var cap = clamp(dB - 2, 8, 30); // nobody runs back up the floor to pick a man up: get below the ball (and inside 30 ft) first, then find him
  var guardSpot = function (M, gap) { var u = unit(M.x, M.y, hp.x, hp.y), r0 = Math.min(u.l - gap, M === H ? 1e9 : cap); if (M !== H && r0 < u.l - gap) return { x: hp.x - u.x * r0, y: hp.y - u.y * r0 }; return { x: M.x + u.x * gap, y: M.y + u.y * gap }; };
  var atk = offs.filter(function (q) { return q !== H; }).sort(function (a, b) { return pd(a, hp) - pd(b, hp); });
  if (ahead.length) { var R = ahead[0], near = atk[0]; used[R.slot] = 1; if (H && dB < 30 && ahead.length === 1) { tgt[R.slot] = guardSpot(H, Math.min(4, dB * 0.4)); took[R.slot] = H.slot; } else { var ub = unit(hp.x, hp.y, bx, by); tgt[R.slot] = { x: hp.x + ub.x * Math.min(8, dB * 0.4), y: hp.y + ub.y * Math.min(8, dB * 0.4) }; took[R.slot] = near && pd(near, hp) < 12 ? near.slot : -1; } } // protect the rim (one man back: he has to stop the ball)
  if (H && ahead.length > 1) { var S = null, sb = 1e9; ahead.forEach(function (q) { if (used[q.slot]) return; var dd = pd(q, H); if (dd < sb) { sb = dd; S = q; } }); if (S) { used[S.slot] = 1; var gs = guardSpot(H, dB > 30 ? 6 : 3.5); if (dB > 30) { var ub2 = unit(hp.x, hp.y, bx, by); gs = { x: hp.x + ub2.x * 28, y: hp.y + ub2.y * 28 }; } tgt[S.slot] = gs; took[S.slot] = H.slot; } } // stop the ball, meeting it at the top of the key
  atk.forEach(function (M) { if (Object.keys(took).some(function (k) { return took[k] === M.slot; })) return; var B = null, bd = 1e9; defs.forEach(function (q) { if (used[q.slot]) return; var dd = pd(q, M) + (pd(q, hp) < dB + 2 ? 0 : 15); if (dd < bd) { bd = dd; B = q; } }); if (B) { used[B.slot] = 1; tgt[B.slot] = guardSpot(M, 3); took[B.slot] = M.slot; } });
  defs.forEach(function (q) { if (!tgt[q.slot]) { var ub = unit(hp.x, hp.y, bx, by); tgt[q.slot] = { x: hp.x + ub.x * 10, y: hp.y + ub.y * 10 }; } });
  // the matchups that came out of it
  var free = [0, 1, 2, 3, 4].filter(function (m) { return !Object.keys(took).some(function (k) { return took[k] === m; }); }), asg = [];
  defs.forEach(function (q) { var m = took[q.slot]; asg[q.slot] = m != null && m >= 0 ? m : -1; });
  defs.forEach(function (q) { if (asg[q.slot] < 0) asg[q.slot] = free.shift(); });
  var okP = {}; asg.forEach(function (m) { okP[m] = 1; }); if (Object.keys(okP).length === 5) d.assign = asg;
  defs.forEach(function (q) { var g = tgt[q.slot], k = 1 - Math.exp(-dt / 0.12); q.tx += (clamp(g.x, 1, 49) - q.tx) * k; q.ty += (clamp(g.y, 1, 93) - q.ty) * k; q.sp = 1; q.spr = pd(q, hp) > dB - 4 || dist(q.x, q.y, g.x, g.y) > 10; q.mode = null; });
};
Sim.prototype.fastBreak = function (H) {
  var o = this.o;
  o.phase = 'run'; o.free = true; o.fb = -1; o.gen = true; o.bi = 0;
  o.beats = [[{ k: 'drv', s: H.slot, x: 0, y: 6.8 }]];
  this.ev('Fast break! ' + H.name + ' is out in front.', 'play');
  if (!this.startBeat(0)) { o.beats = null; }
};
Sim.prototype.transition = function () {
  var H = this.holder(), hp = hoop(this.offTeam), self = this, dH = pd(H, hp);
  if (dH < 24) return false;
  var dd = this.defs().map(function (q) { return pd(q, hp); });
  function back(T) { var dT = pd(T, hp), n = 0; dd.forEach(function (v) { if (v < dT + 1.5) n++; }); return n; }
  if (back(H) === 0 && H.r.ply >= 45) { this.fastBreak(H); return true; }
  var best = null;
  this.offs().forEach(function (T) { if (T === H) return; var dT = pd(T, hp); if (dT < dH - 12 && back(T) === 0 && (!best || dT < pd(best, hp))) best = T; });
  if (best && this.passRisk(H, best) + (pd(H, best) > 40 ? 0.08 : 0) < 0.38) { this.o.fb = best.slot; this.pass(H, best); return true; }
  return false;
};
