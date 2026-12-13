// @ts-nocheck
// Copyright (c) 2026 Shuyang Fei. All rights reserved. Not licensed for use, copying or distribution; see LICENSE.
/* why an open man was passed up: the play-by-play lines that explain a decision (split from the engine files by topic, Dec 4 2026; code unchanged). */
import { pasQ } from './vision';
import { behindArc, hoop, inCorner, pd, segDist, w2h } from '../core';
import { Sim } from '../sim';

Sim.prototype.spotName = function (T) {
  var hp = hoop(this.offTeam), d = pd(T, hp), w = w2h(this.offTeam, T.x, T.y);
  return d < 6.5 ? 'under the rim' : inCorner(w) ? 'in the corner' : d >= 23.5 ? (Math.abs(w.hx) > 12 ? 'on the wing' : 'up top') : d < 13 ? 'in the paint' : 'at the elbow';
};
// an open man nobody hits: say why, from the same numbers the passer used (at most two a possession)
Sim.prototype.watchOpen = function (H) { // keep track of who has been open, and since when
  var o = this.o; if (o.phase === 'adv' || this.t < (o.watchAt || 0)) return; o.watchAt = this.t + 0.15;
  if (o.wH !== H.i) { o.wH = H.i; o.openT = {}; }
  var self = this, hp = hoop(this.offTeam);
  this.offs().forEach(function (T) {
    if (T === H) return;
    var nd = 99; self.defs().forEach(function (q) { nd = Math.min(nd, pd(q, T)); });
    var dT = pd(T, hp), w = w2h(self.offTeam, T.x, T.y), three = behindArc(w, dT);
    if (nd < 5 || !(three || dT < 6 || (dT < 19 && T.r.mid >= 80)) || T.driving) o.openT[T.slot] = null; else if (!o.openT[T.slot]) o.openT[T.slot] = { t: self.t, three: three }; // open: nobody within 5 feet, at a spot he scores from
  });
};
// he commits (a shot, a pass, a drive) with a man open for a while: say why he passed him up, from the numbers he used (at most two a possession)
Sim.prototype.commitWhy = function (H, kind, T2) {
  var o = this.o; if (!o || !H || !o.openT || o.wH !== H.i || (o.whyN || 0) >= 3 || this.sc < 1.5 || o.phase === 'adv') return;
  var self = this, pick = null; o.told = o.told || {};
  this.offs().forEach(function (T) { var s0 = o.openT[T.slot]; if (T === H || T === T2 || o.told[T.slot] || !s0 || self.t - s0.t < 0.45) return; if (!pick || s0.t < o.openT[pick.slot].t) pick = T; });
  if (!pick) return;
  o.told[pick.slot] = 1; var why = this.whyNot(H, pick, o.openT[pick.slot].three, kind, T2, this.t - o.openT[pick.slot].t); if (!why) return;
  o.whyN = (o.whyN || 0) + 1; if (why[0]) this.tag(why[0], pick); this.ev(why[1], 'why'); this.st.why = this.st.why || {}; this.st.why[why[2]] = (this.st.why[why[2]] || 0) + 1;
};
Sim.prototype.whyNot = function (H, T, three, kind, T2, openFor) {
  var o = this.o, L = o.look && o.look[T.slot]; if (L && (L.h !== H.i || this.t - L.t > 1.2)) L = null;
  var cv = L ? L.cv : this.catchEV(H, T), sp = this.spotName(T), hn = H.name, tn = T.name;
  if (three && T.r.three < 72 && cv < 1.05) return this.doubled(H) || H.driving ? [12, 'They leave ' + tn + ' alone ' + sp + ': he is not a shooter.', 'poor shooter'] : null; // worth saying only when the help came and he was the man left
  if (cv < 1.0) return null; // not a look worth a pass: nothing to explain
  var G0 = this.guardOf(H), hp0 = hoop(this.offTeam), fx = H.driving ? H.tx - H.x : hp0.x - H.x, fy = H.driving ? H.ty - H.y : hp0.y - H.y, tx = T.x - H.x, ty = T.y - H.y;
  var facing = (fx * tx + fy * ty) / (Math.sqrt(fx * fx + fy * fy) * Math.sqrt(tx * tx + ty * ty) + 1e-6), far = Math.sqrt(tx * tx + ty * ty);
  if (openFor != null && openFor < 0.9 && (kind === 'sh' || kind === 'drv')) return [21, tn + ' comes open ' + sp + ' just as ' + hn + ' commits. A beat too late.', 'too late']; // the window opened after he had already decided
  if (!L || !L.seen) { // why he never saw him: the reason a coach would name
    if (G0 && pd(G0, H) < 4 && G0.r.hgt - H.r.hgt >= 5) return [23, hn + ' cannot see over ' + G0.name + ' to find ' + tn + ' ' + sp + '.', 'not seen'];
    if (this.doubled(H)) return [9, hn + '\u2019s eyes are on the trap. He never finds ' + tn + ' ' + sp + '.', 'not seen'];
    if (H.r.oiq < 72 && (kind === 'sh' || kind === 'drv')) return [22, hn + ' has tunnel vision: he is going to score and never looks at ' + tn + ' ' + sp + '.', 'not seen'];
    if (facing < -0.35) return [9, tn + ' is open behind ' + hn + ' ' + sp + ', and he never turns to look.', 'not seen'];
    if (far > 30) return [9, tn + ' is a skip pass away ' + sp + ', and ' + hn + ' never looks that far.', 'not seen'];
    return [9, hn + ' never sees ' + tn + ' open ' + sp + '.', 'not seen'];
  }
  if (L.per > 0.2 || L.risk > 0.2) {
    var lane = null, bd = 2.6; this.defs().forEach(function (q) { if (q.stun > 0.1 || pd(q, H) < 4) return; var sd = segDist(q.x, q.y, H.x, H.y, T.x, T.y, 0.22); if (sd < bd) { bd = sd; lane = q; } });
    if (this.doubled(H)) return [10, hn + ' is trapped and cannot get it out to ' + tn + ' ' + sp + (pasQ(H) < 0.5 ? ': not enough of a passer.' : '.'), 'cannot pass'];
    if (lane && pasQ(H) >= 0.5) return [11, tn + ' is open ' + sp + ', but ' + lane.name + ' is sitting in the passing lane.', 'lane closed'];
    return [10, hn + ' cannot make that pass to ' + tn + ' ' + sp + (pasQ(H) < 0.5 ? ': not enough of a passer.' : '.'), 'cannot pass'];
  }
  if (!o.gen && o.beats && L.v < L.bar) return [13, hn + ' sees ' + tn + ' ' + sp + ' but stays with the play.', 'stayed on play'];
  return [0, hn + ' sees ' + tn + ' ' + sp + (kind === 'sh' ? ' but takes his own shot.' : kind === 'drv' ? ' but goes to the rim himself.' : kind === 'post' ? ' but posts up himself.' : T2 ? ' but goes to ' + T2.name + ' instead.' : ' but likes another look better.'), 'better look'];
};
