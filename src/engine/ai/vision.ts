// @ts-nocheck
// Copyright (c) 2026 Shuyang Fei. All rights reserved. Not licensed for use, copying or distribution; see LICENSE.
/* PASSING VISION: what a player sees and how well he reads it, pass risk, bodies in the lane, how a pass is thrown (split from the engine files by topic, Dec 4 2026; code unchanged). */
import { selB } from './decide';
import { E, behindArc, clamp, dist, hoop, pd, segDist, unit, w2h } from '../core';
import { G32, apexFor } from '../physics/flight';
import { Sim, bg } from '../sim';

// ---------- reading the floor ----------
// Reading the floor is three skills (data.js builds them from 2K27 Shot IQ, Pass IQ, Pass Vision and Pass Accuracy):
//   IQ: how well he judges a look (matchups, the hot hand, the clock) and when he trusts the play or leaves it.
//   Vision: who he notices and how often he looks again. A man to his side or behind him, or a skip away, takes vision to find.
//   Passing: which passes he can complete, out of a double and through traffic, and knowing which ones he cannot.
// Every option is valued in expected points (as in EPV models of the NBA): the look the receiver gets, less the risk of losing
// the ball, plus the edge a smart passer sees (the mismatch, the hot hand), plus a judgment error that grows with low IQ and pressure.
export function sk(v) { return clamp((v - 60) / 36, 0, 1); }
export function iqQ(p) { return sk(p.r.oiq) + 0.06 * Math.min(1.2, bg(p, 'flg')); }
export function seeQ(p) { return sk(p.r.vis != null ? p.r.vis : p.r.pas) + 0.04 * Math.min(1.2, bg(p, 'vv')); }
export function pasQ(p) { return sk(p.r.pas) + 0.04 * Math.min(1.2, bg(p, 'vv')); }
export function readQ(p) { return iqQ(p) * 0.5 + seeQ(p) * 0.3 + pasQ(p) * 0.2; }
export function shotQ(p) { return sk(p.r.oiq); }
Sim.prototype.pressure = function (H) { return this.doubled(H) ? 1 : this.sc < 4.5 ? 0.6 : 0; }; // a second defender on him or the clock running out
Sim.prototype.sees = function (H, T) { // is T in his picture? Facing the rim or his drive, a man behind him or a skip away takes vision to find
  var hp = hoop(this.offTeam), fx = H.driving ? H.tx - H.x : hp.x - H.x, fy = H.driving ? H.ty - H.y : hp.y - H.y, tx = T.x - H.x, ty = T.y - H.y;
  var c = (fx * tx + fy * ty) / (Math.sqrt(fx * fx + fy * fy) * Math.sqrt(tx * tx + ty * ty) + 1e-6), q = Math.min(1, seeQ(H)), l = Math.sqrt(tx * tx + ty * ty);
  var pSee = c > 0.35 ? 1 : c > -0.35 ? 0.55 + 0.45 * q : 0.15 + 0.8 * q * q; // in front: always; to the side: most; behind him: the great passers
  if (l > 30) pSee *= 0.5 + 0.5 * q; // the skip pass
  if (this.doubled(H)) pSee *= 0.7 + 0.3 * q; // two men in his face: his eyes come down
  var G = this.guardOf(T); if (G && pd(G, T) > 8) pSee = Math.max(pSee, 0.3 + 0.6 * Math.min(1, iqQ(H))); // the help came from somewhere: a smart player knows where to look
  return pSee >= 1 || this.rand() < pSee;
};
Sim.prototype.readBonus = function (H, T) { // what a smart passer adds beyond "is he open": the matchup, the hot hand, the moment (seen in full by the best readers)
  var G = this.guardOf(T), v = 0;
  if (G) v += clamp(this.pBeat(T, G) - 0.36, -0.1, 0.17) * 0.35 + (T.r.size - G.r.size >= 1.5 ? 0.03 : 0); // his man cannot guard him
  v += Math.min(2, (this.hot && this.hot[T.i]) || 0) * 0.025; // feed the hot hand
  if (this.clutch) v += 0.04 * Math.min(1.2, bg(T, 'clu')) + (T.r.cmp - 75) * 0.001; // late and close: get it to the closer
  return v;
};
Sim.prototype.readNoise = function (q, press) { return (this.rand() - 0.5) * 2 * (0.03 + (1 - Math.min(1, q)) * 0.28) * (1 + 0.5 * (press || 0) * (1 - Math.min(1, q))); }; // how far off his judgment of a look can be; pressure hurts poor readers most
// one passing option, judged the way this passer judges it. tv is the truth (for the regret test), v is what he believes.
Sim.prototype.passOpt = function (H, T, base, need3, nz) {
  var iq = Math.min(1, iqQ(H)), jq = Math.min(1, iq * 0.7 + seeQ(H) * 0.3), kq = Math.min(1, iq * 0.5 + pasQ(H) * 0.5), press = this.pressure(H);
  var risk = this.passRisk(H, T), per = risk * (0.55 + 0.45 * kq); // a poor reader or a poor passer thinks a covered lane is open
  var cv = need3 ? this.catch3(H, T) : this.catchEV(H, T), pv = need3 ? -9 : this.postEV(T), post = pv > cv; if (post) cv = pv;
  var sel = this.o && this.o.sel; if (!post && sel && sel !== 'bal') { var hT = w2h(this.offTeam, T.x, T.y), dT = pd(T, hoop(this.offTeam)), t3 = behindArc(hT, dT); base += selB(sel, t3 ? 'three' : dT < 8 ? 'rim' : 'mid'); if (t3 && this.must2Now()) base -= 0.5; } // the shot the coach asked for, as in decide
  var rb = this.readBonus(H, T), tv = (1 - risk) * cv - risk + base + rb;
  var nzv = this.readNoise(jq, press) * (nz == null ? 1 : nz), si = this.cSi;
  var rt = need3 && cv <= -5 ? -9 : post ? (pv - 1) * E.V2.READ.POST : si ? this.mateRead(H, T, si) : -9; /* his read of the man: is that a shot the man should take? (ai/decide.ts) */
  return { T: T, risk: risk, per: per, cv: cv, post: post, open: post ? 1 : this.cOpen, typ: this.cType, tv: tv, v: (1 - per) * cv - per + base + rb * iq + nzv, seen: this.sees(H, T), rt: rt - risk, r: rt - per + nzv * E.V2.READ.ERR };
};
Sim.prototype.noteLook = function (H, L, bar) { var o = this.o; if (!o) return; o.look = o.look || {}; o.look[L.T.slot] = { h: H.i, t: this.t, seen: L.seen, risk: L.risk, per: L.per, cv: L.cv, v: L.v, bar: bar }; };
// ---------- passing ----------
Sim.prototype.doubled = function (p) {
  var n = 0; this.defs().forEach(function (q) { if (q.stun <= 0 && pd(q, p) < 4) n++; }); return n >= 2;
};
Sim.prototype.passRisk = function (H, T) {
  var d = this.d, l = pd(H, T), pq = Math.min(1, pasQ(H)), risk = 0.003 + l / 2600 + Math.max(0, l - 24) / 330 * (1.3 - 0.6 * pq) + (99 - H.r.pas) / 99 * 0.016, self = this, thr = 1.3 - 0.6 * pq; // a good passer threads a lane a poor one cannot
  this.defs().forEach(function (q) {
    if (q.stun > 0.1) return;
    var near = pd(q, H) < 4;
    var sd = segDist(q.x, q.y, H.x, H.y, T.x, T.y, 0.22);
    if (sd < 2.6 && !near) { var m = (1 - sd / 2.6) * (0.07 + ((q.r.stl * 0.6 + q.r.diq * 0.4) - 62) / 40 * 0.05) * (1 + 0.22 * bg(q, 'int')) * (1 - 0.2 * Math.min(1.2, bg(H, 'vv'))); if (d.deny[T.slot] || d.gamble[q.slot] > self.t || d.sit[q.slot] > self.t) m *= 1.7; risk += m * thr; }
    if (near) risk += 0.005;
  });
  var GT = this.guardOf(T); if (GT && d.sit && d.sit[GT.slot] > this.t) risk += 0.05; // he read the pass coming and is waiting to jump it
  if (this.doubled(H)) risk += 0.04 * (1.5 - pq) * (1 - 0.5 * Math.min(1.2, bg(H, 'bail'))); // out of a double: the passer's skill decides if it gets out
  risk *= E.TO_K * (d.press === 'tight' ? 1.3 : 1) * (d.dblBy >= 0 && d.dbl && d.dbl.o === H.slot ? 1.4 : 1); // a pass out of a double team is a hard pass
  if (d.anySp) { if (this.jumper(T)) risk += E.JUMP; else if (this.denier(T)) risk += E.DENY; } // the coach's pointers: a man sitting on the pass, or fighting his man for the spot
  { var gl = 0; this.laneBodies(H, T).forEach(function (B) { if (B.glued) gl = Math.max(gl, (1 - B.sd / E.V2.BODYW) * E.V2.BODY * clamp(0.75 + (B.q.r.stl - 70) / 60, 0.5, 1.2) * (B.q.stun > 0.1 ? 0.35 : 1)); }); risk += gl; } /* every body in the line is judged, not just the squarest: a man stepping into the middle can never hide the one glued to the catcher */ // a defender squarely in the line, right on the passer or the catcher: no lob or bounce gets past him, the ball would go into his chest, so it is a pass he gets a hand on
  return clamp(risk, 0.005, 0.9);
};
Sim.prototype.pass = function (H, T) {
  this.commitWhy(H, 'pass', T);
  var o = this.o, self = this, risk = o.safe ? 0 : this.passRisk(H, T), jp = o.safe ? null : this.jumper(T), dn = o.safe || jp ? null : this.denier(T);
  H.driving = false; H.post = false; o.passes++;
  var l = pd(H, T);
  if (this.rand() < risk) {
    var by = null, bd = 1e9; this.defs().forEach(function (q) { var sd = segDist(q.x, q.y, H.x, H.y, T.x, T.y, 0.18); if (sd < bd) { bd = sd; by = q; } });
    { var Bq = this.laneBody(H, T); if (Bq && Bq.sd < 0.75) { by = Bq.q; bd = 0; } } // a man with his body squarely in the line is the one who gets it
    if (jp && this.rand2() < 0.75) { by = jp.G; bd = 0; this.tag(25, by); this.ev(by.name + (jp.z.mem ? ' has seen this action and was sitting on that pass.' : ' was sitting on that pass, just as his coach pointed out.'), 'i'); jp.z.told = 2; } // the man the coach told to sit on it is the one who gets it
    var tip = !jp && !this.doubled(H) && this.rand() < E.TIP; // he only gets a hand on it: the ball pops loose and the offense chases it down
    if (tip && by && bd < 4.5) { this.ev(by.name + ' gets a hand on the pass, but ' + T.name + ' tracks it down.', 'i'); this.tag(7, by); o.lastPass = { from: H.slot, to: T.slot, t: this.t }; this.ball.h = -1; this.ball.fly = { type: 'pass', fx: H.x, fy: H.y, tx: T.x, ty: T.y, t0: this.t, dur: Math.max(0.5, l / 26 + 0.3), to: T.i }; { var tf = this.ball.fly, td = tf.dur; this.passRoute(H, T, tf); tf.dur = Math.max(td, tf.dur); if (tf.pap != null) tf.pap = Math.round(apexFor(tf.pz0, tf.pz1, tf.dur) * 100) / 100; } o.think = 0.5; return true; } // tipped on its way over (or under) him
    if (bd < 4.5 && (jp || this.rand() >= E.AWAY)) { this.loseBall(by.name + ' picks off the pass from ' + H.name + '.' + this.note(by, 'int'), by, 'Steal', 0, 0, Math.max(0.18, pd(H, by) / 38)); this.ball.fly.pass = T.i; } // most bad passes are picked off; some sail past everyone (V2: it was a pass, thrown toward T: the drawing shows the throw, not a ball popping loose)
    else { var u = unit(H.x, H.y, T.x, T.y), ox = clamp(T.x + u.x * 12, -1, 51), oy = clamp(T.y + u.y * 12, -1, 95); this.loseBall(H.name + ' throws it out of bounds.', null, 'Out of bounds', ox, oy, (l + 12) / 38); }
    return false;
  }
  o.lastPass = { from: H.slot, to: T.slot, t: this.t };
  if (jp) { jp.G.stun = Math.max(jp.G.stun, E.GAMBLE); jp.G.reactUntil = this.t + 0.4; this.spotNote(jp.z, jp.G, 27, jp.G.name + ' jumps the pass to ' + T.name + ' and misses it. ' + T.name + ' has room.', T); } // he gambled on the pointer and lost: a step behind
  else if (dn) this.spotNote(dn.z, dn.G, 26, dn.G.name + ' fights ' + T.name + ' for the spot his coach pointed to. The catch is a tough one.', T);
  this.ball.h = -1; this.ball.fly = { type: 'pass', fx: H.x, fy: H.y, tx: T.x, ty: T.y, t0: this.t, dur: Math.max(0.16, l / 38 + Math.max(0, l - 24) / 70), to: T.i };
  this.passRoute(H, T, this.ball.fly);
  return true;
};
// the defenders' bodies in the line of a pass (each torso within E.V2.BODYW ft of it, passer and catcher excepted), one entry
// per defender (laneBodies), or the one squarest in it (laneBody). end: 'from' or 'to' when he stands within E.V2.REACH ft (along the line) of the passer or the catcher, else ''. glued: he is
// right on him (within E.V2.GLUE ft), where no lob or bounce gets past him.
// Judged where everyone is now and where they will be as the ball gets there (the catcher and the defenders keep moving).
Sim.prototype.laneBody = function (H, T) { var b = null; this.laneBodies(H, T).forEach(function (B) { if (!b || B.sd < b.sd) b = B; }); return b; };
Sim.prototype.laneBodies = function (H, T) {
  var all = {}, l0 = pd(H, T); if (l0 < 1) return [];
  var fl = Math.max(0.16, l0 / 38), vT = Math.min(1, fl), sT = Math.sqrt((T.vx || 0) * (T.vx || 0) + (T.vy || 0) * (T.vy || 0)) * vT, left = T.tx != null ? dist(T.x, T.y, T.tx, T.ty) : 99, kT = sT > left && sT > 0 ? left / sT : 1, Tx = T.x + (T.vx || 0) * vT * kT, Ty = T.y + (T.vy || 0) * vT * kT; // no farther than the spot he is going to
  [[T.x, T.y, 0], [Tx, Ty, 1]].forEach(function (c) {
    var cx = c[0], cy = c[1], l = dist(H.x, H.y, cx, cy); if (l < 1) return;
    this.defs().forEach(function (q) {
      var qx = q.x, qy = q.y; if (c[2]) { var uq = clamp(((q.x - H.x) * (cx - H.x) + (q.y - H.y) * (cy - H.y)) / (l * l), 0, 1), tq = Math.min(0.6, fl * uq); qx += (q.vx || 0) * tq; qy += (q.vy || 0) * tq; }
      var u = ((qx - H.x) * (cx - H.x) + (qy - H.y) * (cy - H.y)) / (l * l); if (u <= 0 || u >= 1.04) return;
      var sd = segDist(qx, qy, H.x, H.y, cx, cy); if (sd >= E.V2.BODYW || (all[q.i] && sd >= all[q.i].sd)) return;
      var a = u * l, b = Math.max(0, (1 - u) * l);
      all[q.i] = { q: q, sd: sd, u: u, end: a < E.V2.REACH ? 'from' : b < E.V2.REACH ? 'to' : '', glued: Math.min(a, b) < E.V2.GLUE };
    });
  }, this);
  return Object.keys(all).map(function (k) { return all[k]; });
};
// how the pass travels past the bodies in its way (every one of them). A pass over a man in the middle of the lane or fronting
// the catcher (12+ ft), or to a man near the rim over any defender (15+ ft), is a lob: released overhead, caught high, its airtime real flight under gravity (32.2 ft/s/s), not
// a chest pass's. Over the passer's own man it goes overhead, released above his hands. A short one goes under them, off the floor.
// The drawing takes the route and the heights from the flight.
Sim.prototype.passRoute = function (H, T, f) {
  var l = pd(H, T), hp = hoop(this.offTeam), Bs = this.laneBodies(H, T), B = null, over = false, front = false, lane = 99, rim = pd(T, hp) < 9;
  Bs.forEach(function (b) { if (b.end !== 'from') over = true; if (b.end === 'to') front = true; if (!B || b.q.r.hgt > B.q.r.hgt) B = b; }); // a man in the middle or fronting the catcher has to be thrown over; the tallest sets the height
  this.defs().forEach(function (q) { lane = Math.min(lane, segDist(q.x, q.y, H.x, H.y, T.x, T.y)); });
  var lob = B && (rim ? l > 14 || front && l >= 12 : over && l >= 12), z0, z1, a; // only when a body is in its way: an open lane takes a chest pass
  if (lob) {
    z0 = 7.2; z1 = rim ? 8 : 7.2; a = Math.max(Math.max(z0, z1) + clamp(1.5 + l / 12, 2.5, 4.5), B ? B.q.r.hgt / 12 * 1.33 + 1 : 0);
    f.style = 'lob'; f.over = Bs.map(function (b) { return b.q.i; }); /* the men it went over (ai/contest.ts: behind the catcher) */ f.dur = Math.sqrt(2 * (a - z0) / G32) + Math.sqrt(2 * (a - z1) / G32);
  } else if (B && l >= 12) { z0 = 7.5; z1 = 6; a = apexFor(z0, z1, f.dur); f.style = 'overhead'; } // over his man's hands, a line drive
  else if (B) { f.style = 'bounce'; return; }
  else { f.style = l > 30 && Math.abs(T.x - H.x) > 22 ? 'skip' : l > 30 ? 'overhead' : l < 16 && lane < 2.5 ? 'bounce' : 'chest'; return; } // nobody in the way (the drawing's own guess would call some of these lobs)
  f.pz0 = z0; f.pz1 = z1; f.pap = Math.round(a * 100) / 100;
};
