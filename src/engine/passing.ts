// @ts-nocheck
/* engine.js: passing (split from engine.js). */
import { Sim, bg } from './sim';
import { clamp, dist, hoop, pd, segDist, unit, w2h } from './core';
import { pasQ } from './reading';
import { E } from './core';
var G32 = 32.2; // gravity, ft/s/s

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
  if (this.rv) { var B = this.laneBody(H, T); if (B && B.glued) risk += (1 - B.sd / E.V2.BODYW) * E.V2.BODY * clamp(0.75 + (B.q.r.stl - 70) / 60, 0.5, 1.2) * (B.q.stun > 0.1 ? 0.35 : 1); } // V2: a defender squarely in the line, right on the passer or the catcher: no lob or bounce gets past him, the ball would go into his chest, so it is a pass he gets a hand on
  return clamp(risk, 0.005, 0.9);
};
Sim.prototype.pass = function (H, T) {
  this.commitWhy(H, 'pass', T);
  var o = this.o, self = this, risk = o.safe ? 0 : this.passRisk(H, T), jp = o.safe ? null : this.jumper(T), dn = o.safe || jp ? null : this.denier(T);
  H.driving = false; H.post = false; o.passes++;
  var l = pd(H, T);
  if (this.rand() < risk) {
    var by = null, bd = 1e9; this.defs().forEach(function (q) { var sd = segDist(q.x, q.y, H.x, H.y, T.x, T.y, 0.18); if (sd < bd) { bd = sd; by = q; } });
    if (this.rv) { var Bq = this.laneBody(H, T); if (Bq && Bq.sd < 0.75) { by = Bq.q; bd = 0; } } // V2: a man with his body squarely in the line is the one who gets it
    if (jp && this.rand2() < 0.75) { by = jp.G; bd = 0; this.tag(25, by); this.ev(by.name + (jp.z.mem ? ' has seen this action and was sitting on that pass.' : ' was sitting on that pass, just as his coach pointed out.'), 'i'); jp.z.told = 2; } // the man the coach told to sit on it is the one who gets it
    var tip = !jp && !this.doubled(H) && this.rand() < E.TIP; // he only gets a hand on it: the ball pops loose and the offense chases it down
    if (tip && by && bd < 4.5) { this.ev(by.name + ' gets a hand on the pass, but ' + T.name + ' tracks it down.', 'i'); this.tag(7, by); o.lastPass = { from: H.slot, to: T.slot, t: this.t }; this.ball.h = -1; this.ball.fly = { type: 'pass', fx: H.x, fy: H.y, tx: T.x, ty: T.y, t0: this.t, dur: Math.max(0.5, l / 26 + 0.3), to: T.i }; if (this.rv) { var tf = this.ball.fly, td = tf.dur; this.passRoute(H, T, tf); tf.dur = Math.max(td, tf.dur); if (tf.pap != null) tf.pap = Math.round(apexFor(tf.pz0, tf.pz1, tf.dur) * 100) / 100; } o.think = 0.5; return true; } // V2: tipped on its way over (or under) him
    if (bd < 4.5 && (jp || this.rand() >= E.AWAY)) { this.loseBall(by.name + ' picks off the pass from ' + H.name + '.' + this.note(by, 'int'), by, 'Steal', 0, 0, Math.max(0.18, pd(H, by) / 38)); if (this.rv) this.ball.fly.pass = T.i; } // most bad passes are picked off; some sail past everyone (V2: it was a pass, thrown toward T: the drawing shows the throw, not a ball popping loose)
    else { var u = unit(H.x, H.y, T.x, T.y), ox = clamp(T.x + u.x * 12, -1, 51), oy = clamp(T.y + u.y * 12, -1, 95); this.loseBall(H.name + ' throws it out of bounds.', null, 'Out of bounds', ox, oy, (l + 12) / 38); }
    return false;
  }
  o.lastPass = { from: H.slot, to: T.slot, t: this.t };
  if (jp) { jp.G.stun = Math.max(jp.G.stun, E.GAMBLE); jp.G.reactUntil = this.t + 0.4; this.spotNote(jp.z, jp.G, 27, jp.G.name + ' jumps the pass to ' + T.name + ' and misses it. ' + T.name + ' has room.', T); } // he gambled on the pointer and lost: a step behind
  else if (dn) this.spotNote(dn.z, dn.G, 26, dn.G.name + ' fights ' + T.name + ' for the spot his coach pointed to. The catch is a tough one.', T);
  this.ball.h = -1; this.ball.fly = { type: 'pass', fx: H.x, fy: H.y, tx: T.x, ty: T.y, t0: this.t, dur: Math.max(0.16, l / 38 + Math.max(0, l - 24) / 70), to: T.i };
  if (this.rv) this.passRoute(H, T, this.ball.fly);
  return true;
};
// V2: a defender's body in the line of a pass (his torso within E.V2.BODYW ft of it, passer and catcher excepted), the one squarest
// in it. end: 'from' or 'to' when he stands within E.V2.REACH ft (along the line) of the passer or the catcher, else ''. glued: he is
// right on him (within E.V2.GLUE ft), where no lob or bounce gets past him.
// Judged where everyone is now and where they will be as the ball gets there (the catcher and the defenders keep moving).
Sim.prototype.laneBody = function (H, T) {
  var best = null, l0 = pd(H, T); if (l0 < 1) return null;
  var fl = Math.max(0.16, l0 / 38), vT = Math.min(1, fl), sT = Math.sqrt((T.vx || 0) * (T.vx || 0) + (T.vy || 0) * (T.vy || 0)) * vT, left = T.tx != null ? dist(T.x, T.y, T.tx, T.ty) : 99, kT = sT > left && sT > 0 ? left / sT : 1, Tx = T.x + (T.vx || 0) * vT * kT, Ty = T.y + (T.vy || 0) * vT * kT; // no farther than the spot he is going to
  [[T.x, T.y, 0], [Tx, Ty, 1]].forEach(function (c) {
    var cx = c[0], cy = c[1], l = dist(H.x, H.y, cx, cy); if (l < 1) return;
    this.defs().forEach(function (q) {
      var qx = q.x, qy = q.y; if (c[2]) { var uq = clamp(((q.x - H.x) * (cx - H.x) + (q.y - H.y) * (cy - H.y)) / (l * l), 0, 1), tq = Math.min(0.6, fl * uq); qx += (q.vx || 0) * tq; qy += (q.vy || 0) * tq; }
      var u = ((qx - H.x) * (cx - H.x) + (qy - H.y) * (cy - H.y)) / (l * l); if (u <= 0 || u >= 1.04) return;
      var sd = segDist(qx, qy, H.x, H.y, cx, cy); if (sd >= E.V2.BODYW || (best && sd >= best.sd)) return;
      var a = u * l, b = Math.max(0, (1 - u) * l);
      best = { q: q, sd: sd, u: u, end: a < E.V2.REACH ? 'from' : b < E.V2.REACH ? 'to' : '', glued: Math.min(a, b) < E.V2.GLUE };
    });
  }, this);
  return best;
};
// the apex of a flight from z0 to z1 that takes T seconds under real gravity (none above the higher end when it must be thrown down)
export function apexFor(z0, z1, T) { var C = T * Math.sqrt(G32 / 2), lo = Math.max(z0, z1), a = lo, b = lo + 40, k; if (Math.sqrt(lo - Math.min(z0, z1)) >= C) return lo; for (k = 0; k < 40; k++) { var m = (a + b) / 2; if (Math.sqrt(m - z0) + Math.sqrt(m - z1) > C) b = m; else a = m; } return a; }
// V2: how the pass travels past the bodies in its way. A pass to a man near the rim over a defender, or over a man in the middle of
// the lane or fronting the catcher, is a lob: released overhead, caught high, its airtime real flight under gravity (32.2 ft/s/s), not
// a chest pass's. Over the passer's own man it goes overhead, released above his hands. A short one goes under them, off the floor.
// The drawing takes the route and the heights from the flight.
Sim.prototype.passRoute = function (H, T, f) {
  var l = pd(H, T), hp = hoop(this.offTeam), B = this.laneBody(H, T), lane = 99, rim = pd(T, hp) < 9;
  this.defs().forEach(function (q) { lane = Math.min(lane, segDist(q.x, q.y, H.x, H.y, T.x, T.y)); });
  var lob = B && (rim ? l > 14 : B.end !== 'from' && l >= 12), z0, z1, a; // only when a body is in its way: an open lane takes a chest pass
  if (lob) {
    z0 = 7.2; z1 = rim ? 8 : 7.2; a = Math.max(Math.max(z0, z1) + clamp(1.5 + l / 12, 2.5, 4.5), B ? B.q.r.hgt / 12 * 1.33 + 1 : 0);
    f.style = 'lob'; f.dur = Math.sqrt(2 * (a - z0) / G32) + Math.sqrt(2 * (a - z1) / G32);
  } else if (B && l >= 12) { z0 = 7.5; z1 = 6; a = apexFor(z0, z1, f.dur); f.style = 'overhead'; } // over his man's hands, a line drive
  else if (B) { f.style = 'bounce'; return; }
  else { f.style = l > 30 && Math.abs(T.x - H.x) > 22 ? 'skip' : l > 30 ? 'overhead' : l < 16 && lane < 2.5 ? 'bounce' : 'chest'; return; } // nobody in the way (the drawing's own guess would call some of these lobs)
  f.pz0 = z0; f.pz1 = z1; f.pap = Math.round(a * 100) / 100;
};
Sim.prototype.catch3 = function (H, T) { var e = this.catchEV(H, T), hp = hoop(this.offTeam), h = w2h(this.offTeam, T.x, T.y), three = pd(T, hp) >= 23.75 || (Math.abs(h.hx) >= 22 && h.hy < 14.2); return three ? e : -5; }; // only a catch beyond the arc counts
// V2: a habit is a lean toward his kind of shot when it is there, not a reason to shoot over a hand. The lean toward the three
// fades as the closeout arrives (gone with a man about 2.5 ft away, in full from about 4.5 ft), so a shooter's appetite for threes
// does not outweigh a contest (Shuyang, Dec 4 2026: players pulled up from three without weighing contests).
export function tendS(sim, p, s) { var t = tend(p, s.type); return sim.rv && s.type === 'three' && t > 0 ? t * clamp((s.d1 - E.V2.HABD) / 2, 0, 1) : t; }
// shot tendencies (data.js: where each player really shoots from): a small pull toward his own habits, in points per shot
export function tend(p, type) {
  var r = p.r; if (r.t3 == null) return type === 'three' ? E.HAB3 : 0;
  return (type === 'three' ? E.HAB3 : type === 'mid' ? E.HABM : 0) + E.TEND * (type === 'three' ? r.t3 - 0.417 : type === 'rim' ? r.tr - 0.227 : type === 'mid' ? r.tm - 0.153 : (r.tr + r.tm) / 2 - 0.190); // centred on the pool's average player (151 players, Dec 1 2026), so only a lean away from the average shows
}
Sim.prototype.catchEV = function (H, T) {
  var l0 = pd(H, T), fl = l0 / 38 + Math.max(0, l0 - 24) / 70 + 0.42, close = Math.max(0, fl - 0.22) * 11.5, sw0 = clamp((30 - l0) / 10, 0, 1); /* the man guarding the passer needs a beat to leave him on a quick swing (E.CLOSE0 s, less on a long pass he sees coming): see cbG below */
  // a cutter is judged where the ball will meet him, not where he is now (the lead pass): his man comes along only if he is with him
  var mx = 0, my = 0, G = null, sp = Math.min(26, Math.sqrt(T.vx * T.vx + T.vy * T.vy)), left = dist(T.x, T.y, T.tx, T.ty), zone = this.d && this.d.style === 'zone';
  if (sp > 7 && left > 2 && !T.scrPending) { var u = unit(T.x, T.y, T.tx, T.ty); G = this.guardOf(T); if (G && !zone && (pd(G, T) > 5 || G.reactUntil > this.t || G.stun > 0.2)) G = null; var go = G ? Math.min(left, sp * fl) : left; mx = u.x * go; my = u.y * go; } // a man who has lost his defender is led all the way to his spot (in a zone the next defender is always waiting)
  if (mx || my) { var l1 = dist(H.x, H.y, T.x + mx, T.y + my); fl = l1 / 38 + Math.max(0, l1 - 24) / 70 + 0.42; close = Math.max(0, fl - 0.22) * 11.5; sw0 = clamp((30 - l1) / 10, 0, 1); } // the ball travels to where he will be
  T.x += mx; T.y += my; if (G) { G.x += mx * 0.85; G.y += my * 0.85; }
  var HG = this.d && this.d.style !== 'zone' ? this.guardOf(H) : null; if (HG && pd(HG, H) < 6) { this.cbG = HG; this.cbC = Math.max(0, close - E.CLOSE0 * 11.5 * sw0); }
  var was = T.dribbled; T.dribbled = false; var s = this.shotInfo(T, close), s0 = this.shotInfo(T); T.dribbled = was; this.cbG = null;
  T.x -= mx; T.y -= my; if (G) { G.x -= mx * 0.85; G.y -= my * 0.85; }
  this.cOpen = s0.open; this.cType = s0.type; // how open he is where the ball will meet him, as the passer sees it now (before the closeout): the read that leaves a drawn play
  if (s.type === 'rim' && this.d && this.d.help !== 'none') { var hpT = hoop(this.offTeam), G0 = this.guardOf(T), tag = 0; var tN = this.t; this.defs().forEach(function (q) { if (q !== G0 && q.stun <= 0.1 && pd(q, hpT) < 9) tag = E.TAG; else if (q === G0 && q.mode === 'drop' && q.modeUntil > tN && pd(q, hpT) < pd(T, hpT) + 1) tag = Math.max(tag, E.TAG * 0.8); }); /* the big in a drop is already waiting in front of his roller */ if (G0 && this.d.fam && (this.d.fam.k === 'pnr' || this.d.fam.k === 'cut')) tag = Math.max(tag, E.TAG * 0.9 * this.famQ(G0)); /* they have been beaten at the rim by this kind of action all night: the help is already loaded toward it */ return s.ev - tag + 0.5 * tend(T, 'rim'); } // a help defender sitting at the rim tags the roller or cutter: the read goes on to the next man
  return s.ev + 0.5 * tendS(this, T, s);
};
// the kick-out: a driver in the paint who drew the help finds the open shooter if that look beats his own finish
Sim.prototype.kickOut = function (H, ev) {
  if (this.sc < 2.2 || (H.kickAt != null && this.t >= H.kickAt && this.t - H.kickAt < 0.5)) return false; H.kickAt = this.t; // one look per moment, not a fresh one every frame
  var self = this, best = null, bv = ev + E.KICK + (this.rv && pd(H, hoop(this.offTeam)) > 5.5 ? E.V2.KICKS : 0); // V2: a driver stopped short of the rim likes his floater: the kick has to be clearly better
  this.offs().forEach(function (T) { if (T === H) return; var w = w2h(self.offTeam, T.x, T.y); if (Math.sqrt(w.hx * w.hx + (w.hy - 5.25) * (w.hy - 5.25)) < 21) return; var L = self.passOpt(H, T, 0, false, 0.6); self.noteLook(H, L, bv); if (L.per > 0.15 || !L.seen) return; if (L.v > bv) { bv = L.v; best = T; } }); // only the men he sees, judged as well as he reads
  if (!best) return false;
  var o = this.o; o.opt = null; o.late = null; o.beats = null; o.gen = false; o.soc = best.slot; H.driving = false; H.lay = false; this.tag(6, best);
  this.ev(H.name + ' draws the help and kicks it out to ' + best.name + '.', 'play'); this.pass(H, best); o.think = 0.3; return true;
};
