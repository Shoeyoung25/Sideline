// @ts-nocheck
// Copyright (c) 2026 Shuyang Fei. All rights reserved. Not licensed for use, copying or distribution; see LICENSE.
/* BALL HANDLING: beating a man off the dribble, the lane, a drive's value, starting a drive (split from the engine files by topic, Dec 4 2026; code unchanged). */
import { E, clamp, dist, hoop, pd, segDist, unit } from '../core';
import { Sim, bg, stackCut } from '../sim';

// ---------- driving ----------
Sim.prototype.pBeat = function (H, G, post) {
  if (!G) return 0.95;
  if (G.stun > 0.2 || G.trailUntil > this.t || pd(G, H) > 7.5) return 0.92;
  var d = this.d, p, ovr = (!post && this.spotFor(G, H.x, H.y, 'deny', 6) ? E.OVERPLAY : 0) - (G.overT > this.t ? 0.1 : 0); // he is up on his man to take the spot away: easier to go by him
  if (post) p = 0.42 + ((H.r.ins + H.r.str * 0.5 + H.r.size * 4) - (G.r.rim + G.r.str * 0.5 + G.r.size * 4)) / 140 - (d.style === 'zone' ? 0.16 : 0) + 0.04 * bg(H, 'pph') - 0.04 * bg(G, 'pld') - E.FAM * 0.35 * this.famQ(G, 'post');
  else {
    p = 0.36 + clamp(((H.r.hnd * 0.6 + H.r.spd * 0.4) - (G.r.pd * 0.65 + G.r.spd * 0.35)) / 110, -0.17, 0.17) + clamp((H.r.str - G.r.str) / 500, -0.035, 0.04) * (H.r.str > G.r.str ? 1 - 0.7 * Math.min(1, bg(G, 'imm')) : 1);
    var bo = [0.035 * Math.max(0, bg(H, 'ank') - 0.7 * bg(G, 'abr')), 0.02 * bg(H, 'lit'), Math.abs(G.r.size - H.r.size) >= 0.8 ? 0.03 * bg(H, 'mis') : 0, this.t - (this.o.lastBallScreen || -9) < 3 ? 0.03 * bg(H, 'pnr') : 0];
    var bd = [0.04 * bg(G, 'sea'), this.aceOf === H.i ? 0.025 * bg(G, 'ace') : 0];
    p += bo[0] + bo[1] + bo[2] + bo[3] - stackCut(bo) - (bd[0] + bd[1] - stackCut(bd)); // the same rule as on shots: the best badge in full, the rest fading
    var pr = d.ppRule[H.slot] || d.pp[H.slot] || d.press;
    if (d.contest[G.slot] > this.t) p += 0.16; else if (d.deny[H.slot]) p += 0.26; else if (pr === 'tight') p += 0.18; else if (pr === 'sag') p -= 0.2;
    var hp = hoop(this.offTeam), u = unit(G.x, G.y, H.x, H.y);
    if (G.vx * u.x + G.vy * u.y > 8) p += 0.18; // closing out hard
    if (G.iceT > this.t) p += E.V2.ICE_BEAT; // iced, he gets the sideline (into the big waiting there)
    if (d.style === 'zone') p -= 0.08;
  }
  return clamp(p + ovr, 0.08, 0.9);
};
Sim.prototype.beaten = function (H) { // is the man guarding the ball out of the play
  var G = this.guardOf(H), hp = hoop(this.offTeam); if (!G) return true;
  return G.trailUntil > this.t || G.stun > 0.2 || ((G.x - H.x) * (hp.x - H.x) + (G.y - H.y) * (hp.y - H.y) < 0 && pd(G, H) > 2.2); // trailing, hung up on a screen, or on the wrong side of the ball
};
Sim.prototype.laneOpen = function (H) { // nobody standing between the ball and the basket (a shot blocker waiting at the rim does not close a lane, he contests)
  var hp = hoop(this.offTeam), dH = pd(H, hp), open = true;
  this.defs().forEach(function (q) { if (q.stun > 0.15) return; var dq = pd(q, hp); if (dq < dH - 1 && dq > 4.5 && segDist(q.x, q.y, H.x, H.y, hp.x, hp.y) < 3.6) open = false; });
  return open;
};
Sim.prototype.driveEV = function (H) {
  var o = this.o, d = this.d, hp = hoop(this.offTeam), dr = pd(H, hp);
  if (dr < 7.5) return -9;
  var G = this.guardOf(H), pb = this.pBeat(H, G, false), p0 = 0.575 + (H.r.ins - 75) * 0.006, hc = 0;
  this.defs().forEach(function (q) { if (q === G) return; if (pd(q, hp) < 8.5) hc = Math.max(hc, 0.55 * clamp(0.10 + (q.r.rim - 50) / 49 * 0.17, 0.03, 0.3)); });
  if (d.help === 'help' && d.style !== 'zone') hc = Math.max(hc, 0.11);
  var evb = clamp(p0 - hc - 0.04, 0.2, 0.9) * 2 * 0.88 + 0.12 * 2 * H.r.ft;
  var ev = pb * evb + (1 - pb) * 0.7 - 0.06 - 0.14 * o.drives;
  if (H.r.hnd < 66 && H.r.size >= 4) ev -= 0.15;
  return ev;
};
Sim.prototype.startDrive = function (p, tx, ty, post) {
  var o = this.o, G = this.guardOf(p), hp = hoop(this.offTeam);
  o.drives++;
  if (this.ball.h === p.i) this.commitWhy(p, post ? 'post' : 'drv');
  if (!post) for (var si = 0; si < 5; si++) { var S = this.op(si); if (S !== p && S.scrUntil > this.t && pd(S, p) < 6 && G) { this.applyScreen(G, S, p, p, this.d.style === 'zone'); G = this.guardOf(p); } }
  var ps = 0.006 + Math.max(0, (G ? G.r.stl - p.r.hnd : 0)) / 1400 + (this.doubled(p) ? 0.03 * (1 - 0.5 * Math.min(1, bg(p, 'shd'))) : 0);
  ps *= E.STRIP * E.TO_K * (this.d.press === 'tight' ? 1.6 : 1) * (1 - 0.3 * Math.min(1.2, bg(p, 'unp'))) * (1 + 0.4 * bg(G, 'glv')); if (G && (this.d.pp[p.slot] === 'tight' || this.d.press === 'tight')) ps *= 1 - 0.3 * Math.min(1, bg(p, 'shd'));
  p.stripAt = G && this.rand() < ps ? this.t + 0.35 + this.rand() * 0.45 : 0; p.stripBy = G ? G.i : -1;
  var beaten = this.rand() < this.pBeat(p, G, post) || p.cutGo === this.t, wall = null; /* a cutter who caught it in stride is already past his man */
  if (beaten && !post && (this.d.help === 'help' || this.d.style === 'zone')) { // he beat his man, but the help is there: a second defender walls off the lane and he has to kick it out (the reason most drives end in a pass, not a layup)
    var self = this, hpW = hoop(this.offTeam), wc = 0;
    this.defs().forEach(function (q) { if (q === G || q.stun > 0.1 || self.d.leak[q.slot]) return; var sd = segDist(q.x, q.y, p.x, p.y, hpW.x, hpW.y), c = sd < 7 && pd(q, hpW) < pd(p, hpW) ? clamp(E.WALL + (q.r.diq - 70) * 0.006 + (q.r.size - p.r.size) * 0.03 + (q.r.str - p.r.str) * 0.002 + (self.d.style === 'zone' ? 0.08 : 0) + E.FAM * 0.4 * self.famQ(q, 'drive'), 0.08, 0.6) * (1 - sd / 9) : 0; if (c > wc) { wc = c; wall = q; } });
    if (wall && this.rand() < wc * (1 - 0.3 * bg(p, 'ank'))) { beaten = false; p.cutGo = 0; /* walled off, the cutter reads it like any driver */ if (G) G.trailUntil = this.t + 0.5; this.tag(4, wall); if (!this.whistle && pd(wall, hpW) > 4.5 && this.rand() < E.CHARGE * clamp(1 + (p.r.spd - 75) / 40 + (wall.r.diq - 75) / 40 - (p.r.oiq - 75) / 60 + (p.r.str - 75) / 120, 0.3, 2.2)) this.whistle = { at: this.t + 0.4, k: 'charge', p: p.i, by: wall.i, label: 'Charge', txt: wall.name + ' slides over, plants his feet outside the circle and takes the charge from ' + p.name + '. Offensive foul.' }; } else wall = null; // a help defender who is set outside the restricted area draws the charge from a driver going too fast to stop
  }
  if (!this.whistle && this.rand() < E.TRAVEL * clamp(1 + (72 - p.r.hnd) / 22 + (this.doubled(p) || this.d.press === 'tight' ? 0.6 : 0) - (p.r.oiq - 75) / 80, 0.25, 3)) this.whistle = { at: this.t + 0.3 + this.rand() * 0.3, k: 'travel', p: p.i, by: -1, label: 'Travel', txt: post ? p.name + ' shuffles his pivot foot backing down. Traveling.' : p.name + ' gets his feet tangled starting the drive. Traveling.' };
  p.driving = true; p.floatTried = false; p.post = !!post; p.dribbled = true; p.drvEnd = this.t + 2.6; p.scrUntil = 0;
  if (beaten) { if (G && pd(G, p) < 7.5) { G.trailUntil = this.t + (post ? 0.3 : 0.7) + this.rand() * 0.25 + (post ? 0 : clamp((p.r.spd - G.r.spd) / 40, 0, 0.5) + 0.1 * bg(p, 'ank') + 0.08 * bg(p, 'lit') - 0.1 * bg(G, 'abr')); G.stun = Math.max(G.stun, 0.12); this.tag(3, p); if (post) this.badge(p, 'pph'); else if (!this.badge(p, 'ank')) this.badge(p, 'lit'); } p.tx = tx; p.ty = ty; p.sp = 0.92; }
  else {
    // the defender stays in front: the driver gets as deep as the defender lets him, then has to stop
    var minR = (post ? 6.5 : 9) + this.rand() * 2.5, dT = dist(tx, ty, hp.x, hp.y), dP = pd(p, hp), nx = tx, ny = ty;
    if (dT < minR) { if (dP <= minR + 0.5) { nx = p.x; ny = p.y; } else { var f = clamp((dP - minR) / ((dP - dT) || 1), 0, 1); nx = p.x + (tx - p.x) * f; ny = p.y + (ty - p.y) * f; } }
    p.tx = nx; p.ty = ny; p.sp = 0.62; if (G) { this.tag(4, G); if (!post) this.badge(G, 'sea'); else this.badge(G, 'pld'); }
  }
  return true;
};
