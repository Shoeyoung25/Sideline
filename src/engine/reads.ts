// @ts-nocheck
/* engine.js: reads during a play (split from engine.js). */
import { Sim, bg } from './sim';
import { clamp, dist, h2w, hoop, pd, segDist, w2h } from './core';
import { E } from './core';
import { iqQ, pasQ, puTight, seeQ, selB, shotQ } from './reading';
import { tend, tendS } from './passing';

// ---------- reads during a play ----------
// A drawn play is the plan, not a blind script. At each drawn pass the passer weighs the man you drew against everyone he sees, and
// between passes he looks again on his vision's timer. A clearly better look (by how well he judges) makes him leave the play.
// Low IQ cuts both ways: he trusts the play too much, misjudges looks, and now and then forgets it and shoots.
Sim.prototype.spotName = function (T) {
  var hp = hoop(this.offTeam), d = pd(T, hp), w = w2h(this.offTeam, T.x, T.y);
  return d < 6.5 ? 'under the rim' : Math.abs(w.hx) >= 20 && w.hy < 14.5 ? 'in the corner' : d >= 23.5 ? (Math.abs(w.hx) > 12 ? 'on the wing' : 'up top') : d < 13 ? 'in the paint' : 'at the elbow';
};
/* the extra pass: he has a shot, but a teammate a quick swing away is clearly more open. Where that man stands, how open he is
   and whether the pass is clean decide it (not who the passer is): only a man he can see counts, and the lane must be safe.
   The catch counts the quick-swing closeout (catchEV): the man guarding the passer needs a beat to leave him. One extra pass
   at a time (xpT), so the ball does not ping-pong. A man a swing away (16 ft) is always in his picture; farther needs vision. */
Sim.prototype.extraPass = function (H, si) {
  if (this.sc <= 3 || si.d1 >= 4.5 || si.type === 'rim' || this.need3Now() || this.must2Now() || this.o.fr === 0 || this.t - (this.o.xpT || -9) < 1.5) return false;
  var self = this, best = null, bv = si.ev + E.XPASS;
  this.offs().forEach(function (T) {
    if (T === H || (pd(H, T) > 16 && !self.sees(H, T))) return; var r = self.passRisk(H, T); if (r > 0.1) return;
    var cv = self.catchEV(H, T), op = self.cOpen, ty = self.cType; if (op < (ty === 'three' ? openNeed(T, ty) : 0.8)) return;
    var v = (1 - r) * cv - r; if (v > bv) { bv = v; best = T; }
  });
  if (!best) return false;
  this.o.xpT = this.t; if (this.st.xp != null) this.st.xp++;
  return this.audible(H, best, H.name + ' passes up a good look for a better one: ' + best.name + ' ' + this.spotName(best) + '.');
};
Sim.prototype.audible = function (H, T, txt, post) { // he leaves the play for the better look (into the post: one line, and the big man goes to work)
  var o = this.o, pl = post && this.postLine(H, T); if (pl) txt = pl; if (o.tr && !o.gen && !o.tr.done) o.tr.done = true; o.trT = -9; // off script: the shot he finds is not the one the play was drawn to get
  o.opt = null; o.late = null; o.beats = null; o.gen = false; o.defer = null; o.endSh = -1; o.ho = null; o.caught = -1; o.soc = T.slot; o.free = true; o.audT = this.t; o.audTo = T.slot;
  this.offs().forEach(function (q) { q.driving = false; }); H.lay = false; this.tag(pl ? 15 : 17, T); this.ev(txt, 'play'); this.pass(H, T); if (post) o.postFeed = T.slot; o.think = 0.3; return true;
};
// how tightly he holds to the drawn play: the coach's leash, and what he remembers about this play against this defense
// (it got stopped before: a smart player is quicker to leave it; it worked: he trusts it)
Sim.prototype.leash = function (iq) { var o = this.o; return (o.fr === 0 ? 0.2 : o.fr > 1 ? -0.08 : 0) + 0.12 * iq * (o.mem || 0); };
Sim.prototype.need3Now = function () { var o = this.o; return !!((o.must === 3 || (o.need3 && this.score[this.defTeam] - this.score[this.offTeam] >= 3)) && this.sc > 0.8); }; // the coach said a three, or down three late
Sim.prototype.drawnRead = function (H, T) { // the drawn pass: is the man you drew still the right man?
  var o = this.o; if (o.gen || this.sc < 2) return null;
  var self = this, base = -0.03 - 0.015 * o.passes, iq = Math.min(1, iqQ(H)), n3 = this.need3Now(), D = this.passOpt(H, T, base + E.PLAYB, n3, 0.6); this.noteLook(H, D, 0);
  var rest = (o.beats || []).slice(o.bi + 1), fin = !rest.length || (rest.length === 1 && rest[0].every(function (a) { return a.s === T.slot && (a.k === 'lay' || a.k === 'sh'); }));
  var dv = fin ? D.v : Math.max(D.v, E.CONT); // a pass that starts the next action is worth what the play is worth, not just his catch
  var covered = D.per > 0.28, bv = covered ? 0.9 : dv + 0.15 - 0.08 * iq + this.leash(iq), best = null; // he trusts the call unless something is clearly better; a smart player needs less
  this.offs().forEach(function (U) { if (U === H || U === T) return; var L = self.passOpt(H, U, base, n3, 0.6); self.noteLook(H, L, bv); if (!L.seen || L.per > 0.2 || L.v < 0.8 || L.open < openNeed(U, L.typ)) return; if (L.v > bv) { bv = L.v; best = L; } });
  if (!best) return null;
  return this.audible(H, best.T, covered ? H.name + ' sees ' + T.name + ' is covered and finds ' + best.T.name + ' ' + this.spotName(best.T) + ' instead.' : H.name + ' reads it: ' + best.T.name + ' is the better look ' + this.spotName(best.T) + '.', best.post);
};
// leaving a drawn play for a man takes a good look, not just a good shooter: how open he must be falls with how well he makes that shot
// (a great shooter needs a step, a poor one needs to be all alone; on the openness scale, judged where the ball meets him: Curry from three 0.78, an average shooter 0.89, Adebayo from deep 0.99)
export function openNeed(T, typ) { var r = T.r, k = typ === 'rim' ? r.ins : r.three; if (typ !== 'three') return -1; return E.OGATE ? clamp(E.OGATE - (k - 75) * E.OSLOPE, E.OFLOOR, 0.99) : -1; } // jumpers judged by his shooting (mid-range ratings run lower on the same shooter)
/* the swing: in the middle of a play or between its steps, a teammate a pass away is wide open and his catch is a good shot
   (E.SWING) better than what the holder has himself. Where he is, how open and how clean the lane is decide it, not the passer's
   ratings: a man within 16 ft is always seen, one farther away (up to E.SWD) takes vision. The coach's leash still counts:
   "stick to it" turns it off, "freedom" lowers the bar a little. */
Sim.prototype.swing = function (H) {
  var o = this.o; if (this.sc <= 3 || o.fr === 0 || o.ho || this.t - (o.xpT || -9) < 1.5) return null;
  var self = this, own = H.driving ? -9 : this.shotInfo(H).ev, best = null, bv = Math.max(E.SWING - (o.fr > 1 ? 0.08 : 0), own + E.XPASS), n3 = this.need3Now(), m2 = this.must2Now();
  this.offs().forEach(function (T) {
    var l = pd(H, T); if (T === H || l > E.SWD || (o.late && T.slot === o.late.to) || (l > 16 && !self.sees(H, T))) return; var r = self.passRisk(H, T); if (r > 0.08) return;
    var cv = self.catchEV(H, T), op = self.cOpen, ty = self.cType; if ((n3 && ty !== 'three') || (m2 && ty === 'three') || op < Math.max(0.8, ty === 'three' ? openNeed(T, ty) : 0)) return;
    var v = (1 - r) * cv - r; if (v > bv) { bv = v; best = T; }
  });
  return best;
};
Sim.prototype.scan = function (H) { // a look around in the middle of a play
  if (this.rv && H.lay && H.cutGo && this.t - H.cutGo < 1.5) return false; // V2: a cutter going to the rim in stride is not looking to move it (the finish itself can still kick it out if the help comes)
  var o = this.o, self = this, iq = Math.min(1, iqQ(H)), dbl = this.doubled(H), base = -0.03 - 0.015 * o.passes, n3 = this.need3Now();
  var bar = E.BREAK - 0.18 * iq + (o.gen ? -0.05 : E.STICK * 2 * (1 - iq) + this.leash(iq)) - (dbl ? 0.12 : 0), best = null, bv = bar; // your drawn play gets the benefit of the doubt (the less he reads, the more he sticks to it): only a clearly better look pulls him off it
  var sw = this.swing(H); if (sw) { o.xpT = this.t; if (this.st.sw != null) this.st.sw++; return this.audible(H, sw, H.name + ' swings it to ' + sw.name + ', wide open ' + this.spotName(sw) + '.'); }
  this.offs().forEach(function (T) { if (T === H) return; var L = self.passOpt(H, T, base, n3, 0.6); self.noteLook(H, L, bar); if (!L.seen || L.per > 0.2) return; if (!o.gen && L.open < openNeed(T, L.typ)) return; if (L.v > bv) { bv = L.v; best = L; } });
  if (best && o.late && best.T.slot === o.late.to) best = null; // that pass is already the play
  if (best) return this.audible(H, best.T, (dbl ? H.name + ' gets out of the double to ' : H.name + ' spots ') + best.T.name + ' ' + this.spotName(best.T) + '.', best.post);
  if (!o.gen && !H.driving && !n3 && H.r.oiq < 72 && !o.late) { // a poor reader forgets the play and shoots
    var si = this.shotInfo(H); if (si.d1 >= (this.rv ? E.V2.FORGET_D1 : 2.5) && si.ev + (72 - H.r.oiq) * 0.012 - (this.rv ? puTight(this, si)[0] : 0) + this.readNoise(shotQ(H)) >= 1.1 && this.rand() < 0.3 * (o.fr === 0 ? 0.3 : o.fr > 1 ? 1.6 : 1)) { /* V2: even a man who forgets the play does not throw it up over a hand in his face (Dec 4 2026: Shamet took ~190 contested threes this way per 3,000 trips he ran) */
      if (o.tr && !o.tr.why && !o.tr.done) { o.tr.why = H.name + ' forgot the play and shot'; o.tr.at = o.bi + 1; }
      o.beats = null; o.opt = null; o.endSh = -1; o.free = true; this.offs().forEach(function (q) { q.driving = false; }); this.ev(H.name + ' forgets the play and lets it fly.', 'i'); this.shoot(H); return true;
    }
  }
  return false;
};
// an open man nobody hits: say why, from the same numbers the passer used (at most two a possession)
Sim.prototype.watchOpen = function (H) { // keep track of who has been open, and since when
  var o = this.o; if (o.phase === 'adv' || this.t < (o.watchAt || 0)) return; o.watchAt = this.t + 0.15;
  if (o.wH !== H.i) { o.wH = H.i; o.openT = {}; }
  var self = this, hp = hoop(this.offTeam);
  this.offs().forEach(function (T) {
    if (T === H) return;
    var nd = 99; self.defs().forEach(function (q) { nd = Math.min(nd, pd(q, T)); });
    var dT = pd(T, hp), w = w2h(self.offTeam, T.x, T.y), three = dT >= 23.75 || (Math.abs(w.hx) >= 22 && w.hy < 14.2);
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

// c: a list of waypoints in half-court coords ([[x,y],...]) or one curve control point ([x,y]); nothing means straight
Sim.prototype.setPath = function (p, c) {
  p.path = null; if (!c || !c.length) return;
  var off = this.offTeam, pts = [], x0 = p.x, y0 = p.y, k;
  if (typeof c[0] === 'number') {
    var cw = h2w(off, c[0], c[1]);
    [0.2, 0.4, 0.6, 0.8].forEach(function (u) { var a = (1 - u) * (1 - u), b = 2 * u * (1 - u), d2 = u * u; pts.push([a * x0 + b * cw.x + d2 * p.tx, a * y0 + b * cw.y + d2 * p.ty]); });
  } else {
    var raw = [[x0, y0]]; c.forEach(function (q) { var w = h2w(off, q[0], q[1]); raw.push([w.x, w.y]); }); raw.push([p.tx, p.ty]);
    for (k = 0; k < raw.length - 1; k++) { // Catmull-Rom through the drawn points so the run is as smooth as the line
      var p0 = raw[Math.max(0, k - 1)], p1 = raw[k], p2 = raw[k + 1], p3 = raw[Math.min(raw.length - 1, k + 2)];
      [0.34, 0.67, 1].forEach(function (u) { if (k === raw.length - 2 && u === 1) return; var u2 = u * u, u3 = u2 * u;
        pts.push([0.5 * (2 * p1[0] + (p2[0] - p0[0]) * u + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * u2 + (3 * p1[0] - p0[0] - 3 * p2[0] + p3[0]) * u3),
                  0.5 * (2 * p1[1] + (p2[1] - p0[1]) * u + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * u2 + (3 * p1[1] - p0[1] - 3 * p2[1] + p3[1]) * u3)]); });
    }
  }
  var len = 0, lx = x0, ly = y0; pts.forEach(function (q) { q[0] = clamp(q[0], 1.5, 48.5); q[1] = clamp(q[1], 1.5, 92.5); len += dist(lx, ly, q[0], q[1]); lx = q[0]; ly = q[1]; });
  p.path = { pts: pts, ex: p.tx, ey: p.ty, len: len + dist(lx, ly, p.tx, p.ty) };
};
// ordered reads attached to a step: take the first one that is really open. Returns true when one was taken.
Sim.prototype.tryOptions = function () {
  var o = this.o, H = this.holder(), op = o.opt, hp = hoop(this.offTeam), k;
  if (!H) return false;
  for (k = 0; k < op.list.length; k++) {
    var q = op.list[k];
    if (q.k === 'pass') { var T = this.op(q.to), L0 = T && T !== H ? this.passOpt(H, T, 0, false, 0.6) : null; if (L0) this.noteLook(H, L0, 0.9); if (L0 && L0.per < 0.2 && L0.v >= 0.9) { /* a drawn option: the coach told him to look there */ o.opt = null; o.beats = null; o.gen = false; o.soc = T.slot; this.tag(6, T); this.ev(H.name + ' finds ' + T.name + ', who is open.', 'play'); this.pass(H, T); o.think = 0.3; return true; } }
    else if (q.k === 'sh') { var qs = this.shotInfo(H); if ((!this.rv || this.forceDrawn(H, qs)) && qs.ev + this.readNoise(shotQ(H)) * 0.6 >= 0.88) { o.opt = null; this.shoot(H); return true; } }
    else if (q.k === 'lay' || q.k === 'drv') {
      if (pd(H, hp) < 6.8) { var e0 = this.shotInfo(H).ev; if (this.kickOut(H, e0)) return true; if (e0 >= 0.8) { o.opt = null; this.shoot(H); return true; } }
      else if (this.driveEV(H) >= (this.beaten(H) && this.laneOpen(H) ? 0.6 : 0.92)) { o.opt = null; var hh = w2h(this.offTeam, H.x, H.y); o.beats = [[{ k: 'lay', s: H.slot, x: clamp(hh.hx * 0.15, -3, 3), y: 6.5 }]]; o.gen = true; o.bi = 0; if (!this.startBeat(0)) { o.beats = null; o.think = 0.3; } return true; }
    }
  }
  return false;
};
Sim.prototype.doDrive = function (a, p) { // a drive or layup action, started now
  var o = this.o, w = h2w(this.offTeam, a.x, a.y);
  if (a.soft) { p.tx = w.x; p.ty = w.y; p.sp = 0.7; p.dribbled = true; }
  else { if (!this.startDrive(p, w.x, w.y, a.post)) return false; if ((a.w || a.c) && p.tx === w.x && p.ty === w.y) this.setPath(p, a.w || a.c); }
  p.lay = a.k === 'lay'; if (o.movers.indexOf(p) < 0) o.movers.push(p);
  return true;
};
Sim.prototype.startBeat = function (i) {
  var o = this.o, off = this.offTeam, movers = [], k, a, p, w, H;
  var ord = { pass: 0, ho: 0.5, drv: 1, lay: 1, sh: 2, opt: 2.5, scr: 3, mv: 4 }, b = o.beats[i].slice().sort(function (x, y) { return ord[x.k] - ord[y.k]; });
  var recv = -1, chain = false, mvK = {}, expl = {}; o.movers = movers; o.defer = null; o.endSh = -1; o.opt = null; o.late = null; o.caught = -1;
  for (k = 0; k < b.length; k++) { if (b[k].k === 'mv' || b[k].k === 'scr' || b[k].k === 'drv' || b[k].k === 'lay') mvK[b[k].s] = b[k].k; if (b[k].k === 'drv' || b[k].k === 'lay' || b[k].k === 'sh') expl[b[k].s] = 1; }
  for (k = 0; k < b.length; k++) { if (b[k].k === 'pass' || b[k].k === 'ho') recv = b[k].to; if (b[k].k === 'pass' || b[k].k === 'ho' || b[k].k === 'drv' || b[k].k === 'lay') chain = true; }
  for (k = 0; k < b.length; k++) {
    a = b[k]; p = this.op(a.s); H = this.holder();
    if (a.k === 'pass') {
      if (H !== p) { o.why = p.name + ' does not have the ball'; return false; }
      var T = this.op(a.to); if (!T || T === p) return false;
      if (!expl[a.to] && !o.gen) o.caught = a.to; // nothing drawn for him after the catch: he reads it himself
      // a pass to a cutter is led to his spot, and a driver passes at the end of his drive
      if (mvK[a.to] === 'mv' || mvK[a.to] === 'scr' || mvK[a.s] === 'drv' || mvK[a.s] === 'lay') { o.late = { s: a.s, to: a.to, t: 0, then: [] }; continue; }
      if (this.drawnRead(H, T)) return true; // a better man than the one drawn
      if (this.passRisk(H, T) > (o.gen ? 0.22 : 0.3 - 0.035 * o.read + (o.fresh ? 0.05 : 0) - (o.jumped === 'pass' ? 0.1 : 0) + (o.fooled ? 0.04 : 0))) { o.why = 'the pass to ' + T.name + ' is covered'; this.tag(7, this.guardOf(T)); return false; }
      if (!this.pass(H, T)) return true; // turnover ends it
    } else if (a.k === 'ho') {
      if (H !== p) { o.why = p.name + ' does not have the ball'; return false; }
      var R = this.op(a.to); if (!R || R === p) return false; if (!expl[a.to] && !o.gen) o.caught = a.to;
      R.tx = p.x; R.ty = p.y; R.sp = 0.9; R.scrUntil = 0; R.scrPending = false; this.setPath(R, a.w || a.c);
      p.tx = p.x; p.ty = p.y; o.ho = { g: p, r: R, then: [] };
    } else if (a.k === 'drv' || a.k === 'lay') {
      if (a.s === recv && !(o.late && o.late.s === a.s)) o.defer = a; // he gets the ball in this same step, then goes
      else if (H !== p) { o.why = p.name + ' does not have the ball'; return false; }
      else if (!this.doDrive(a, p)) return true;
    } else if (a.k === 'sh') {
      if (chain) o.endSh = a.s; // shot comes at the end of the step's action
      else { if (H !== p) { o.why = p.name + ' does not have the ball'; return false; } if (!o.gen && this.sc > 4.5 && this.shotInfo(p).ev < 0.45) { o.why = p.name + ' has no shot'; return false; } this.shoot(p); return true; }
    } else if (a.k === 'opt') {
      o.opt = { list: a.list || [], t: 0 };
    } else if (a.k === 'mv' || a.k === 'scr') {
      if (o.late && o.late.s === a.s) { o.late.then.push(a); continue; } // the passer moves once the ball is gone
      if (o.ho && o.ho.g === p) { o.ho.then.push(a); continue; } // the man handing off moves once the ball is gone
      w = h2w(off, a.x, a.y); p.tx = clamp(w.x, 1.5, 48.5); p.ty = clamp(w.y, 1.5, 92.5); p.sp = a.k === 'mv' ? 0.92 : 0.85; p.scrUntil = 0; p.scrPending = a.k === 'scr'; this.setPath(p, a.w || a.c);
      if (this.rv && a.ghost) this.ghost(p);
      if (a.k === 'mv' && p !== H && dist(p.x, p.y, p.tx, p.ty) > 8) {
        var cg = this.guardOf(p), toRim = pd(p, hoop(off)) - dist(p.tx, p.ty, hoop(off).x, hoop(off).y) > 5;
        if (cg && pd(cg, p) < 8) { var pr0 = this.d.ppRule[p.slot] || this.d.pp[p.slot] || this.d.press, dz = this.spotFor(cg, p.tx, p.ty, 'deny', 6), late = dz ? -0.2 : 0.1 + (this.o.fooled ? 0.1 : 0) - (this.o.jumped === 'screen' && !this.o.gen ? 0.14 : 0) + (this.o.fresh && !this.o.gen ? 0.12 : 0) - 0.05 * (this.o.gen ? 0 : this.o.read) + (p.r.oiq - cg.r.diq) / 250 + (toRim && (this.d.deny[p.slot] || pr0 === 'tight') ? 0.22 : 0) - (pr0 === 'sag' && toRim ? 0.1 : 0); var kw = this.d.knows && !this.o.gen ? this.d.knows[cg.slot] : 0; if (kw === 1) { late = -0.2; this.knowNote(cg, p, 1); } else if (kw === -1 && toRim) { late += 0.4; cg.stun = Math.max(cg.stun, 0.8); this.knowNote(cg, p, -1); } late = late * (1 - E.FAM * 1.4 * this.famQ(cg, 'cut')) + E.FAM * 0.4 * this.famQ(cg, 'scr'); cg.reactUntil = this.t + clamp(late, 0.03, 0.5); if (dz && kw !== 1) this.spotNote(dz, cg, 26, cg.name + ' beats ' + p.name + ' to the spot his coach pointed to.', p); }
      }
      movers.push(p);
    }
  }
  this.knowLanes(i);
  o.bt = this.t; o.movers = movers; o.minT = 0.3; if (!o.gen && o.tr) { o.tr.ran = Math.max(o.tr.ran, i + 1); o.trT = this.t; }
  return true;
};

// the play does not stop the game: while a step is still running, the man with the ball shoots the moment he catches it open (or
// when the play's shot is there) and takes a lane the moment it opens. Hitting a man who comes open mid-step is scan()'s job.
Sim.prototype.live = function (H) {
  var o = this.o, t = this.t, hp = hoop(this.offTeam), el = t - o.bt;
  if (this.ball.fly || o.ho || H.lay || H.post || this.sc < 1 || o.forced || (o.late && o.late.s === H.slot) || (o.defer && o.defer.s === H.slot) || t < (o.liveAt || 0)) return false;
  o.liveAt = t + 0.12;
  if (H.dribbled && this.sc > 2.5 && t - (H.catchT || 0) > 0.5 && !(o.endSh >= 0) && !(o.tr && o.tr.shot)) { // the pull-up: a shot maker on the move rises up when the defense gives him room
    var pu = this.shotInfo(H), pbad = (this.need3Now() && pu.type !== 'three') || (this.must2Now() && pu.type === 'three');
    if (!pbad && pu.type !== 'rim' && (!this.rv || pu.type === 'short' || pu.d1 >= puPlanRoom(this)) && pu.d1 >= (this.rv && pu.type === 'short' ? this.puRoom(pu) : this.rv && pu.type === 'three' ? (this.sc > 6 ? E.V2.PU3D : E.V2.PU3D - 0.4) : this.sc > 6 ? 3.4 : 2.8)) { /* early in the clock a pull-up needs real room: a hand in his face is a bad shot with 15 seconds left */
      var hab = pu.type === 'three' ? Math.max(0, H.r.three - 80) * 0.008 + 0.04 * bg(H, 'arc') + (this.rv ? E.V2.PU3 * Math.max(0, H.r.three - 76) : 0) : Math.max(0, (pu.type === 'mid' ? H.r.mid : (H.r.mid + H.r.ins) / 2) - 78) * 0.006 + 0.03 * bg(H, 'smo');
      var iqP = Math.min(1, iqQ(H)), early = pu.type !== 'three' ? 0 : this.sc > 12.5 ? 1 : this.sc > 8 ? 0.5 : 0, pbar = 1.0 + 0.08 * (1 - iqP) + (pu.type === 'three' ? early * (0.08 + 0.14 * iqP) : this.sc > 12.5 ? 0.1 : this.sc > 8 ? 0.03 : 0) - selB(o.sel, pu.type) + (H.driving ? 0.04 : 0) - (this.rv && pu.type === 'short' ? E.V2.PU_MID : 0); /* V2: the drive that meets a wall pulls up (the NBA's mid-range) */ /* early in the clock a smart player hunts a better look than a pull-up three: it has to be worth a good possession, not just a shot he likes (the mid pull-up a drop gives is left alone) */
      if (this.rv) pbar += puLeash(this, pu);
      if (pu.ev + hab * (1 - 0.5 * early) + 0.5 * tendS(this, H, pu) * (1 - 0.5 * early) + this.readNoise(shotQ(H)) * 0.4 >= pbar) { if (this.extraPass(H, pu)) return true; o.opt = null; H.driving = false; this.ev(H.name + (pu.type === 'three' ? ' pulls up from three.' : ' stops and pulls up.'), 'play'); this.shoot(H); return true; }
    }
  }
  if (H.driving) return false;
  var iq = Math.min(1, iqQ(H)), nb = o.beats && o.beats[o.bi + 1], mine = H.catchT > o.bt - 0.6 && t - H.catchT >= 0.12; // he caught it in this step and has it in his hands
  var drawnSh = o.endSh === H.slot || !!(nb && nb.some(function (a) { return a.s === H.slot && a.k === 'sh'; }) && nb.every(function (a) { return a.k === 'sh' || a.k === 'mv' || a.k === 'scr'; }));
  if ((mine || (drawnSh && o.movers.indexOf(H) < 0))) { // his own shot, in rhythm on the catch
    var si = this.shotInfo(H), rim = pd(H, hp) < 7, bad = (this.need3Now() && si.type !== 'three') || (this.must2Now() && si.type === 'three');
    var bar = drawnSh ? 0.45 : rim ? 1.02 : 1.12 + 0.08 * (1 - iq) + (this.sc > 12.5 ? 0.12 : this.sc > 8 ? 0.04 : 0) - selB(o.sel, si.type); // early in the clock he can wait for a better one
    if (this.rv && !rim && !bad) { if (drawnSh) { if (!this.forceDrawn(H, si)) drawnSh = false, bar = 9; } else bar += puTight(this, si)[0]; } /* V2: a drawn shot into a hand is a read, not an order (forceDrawn); a catch and shoot into a hand early in the clock needs more */
    if (!bad && (drawnSh ? el > 0.25 : si.d1 >= 3.5 || rim) && si.ev + 0.5 * tendS(this, H, si) + (drawnSh ? 0 : this.readNoise(shotQ(H)) * 0.4) >= bar) {
      if (rim && !drawnSh && this.kickOut(H, si.ev)) return true;
      if (!rim && this.extraPass(H, si)) return true;
      o.endSh = -1; o.opt = null; o.caught = -1; if (!drawnSh) { this.tag(6, H); this.ev(H.name + (rim ? ' catches it in close and goes straight up.' : ' catches it open and lets it fly.'), 'play'); }
      this.shoot(H); return true;
    }
  }
  if (H.dribbled && el > 0.4 && o.movers.indexOf(H) >= 0 && this.sc > 2.5 && pd(H, hp) > 6.8 && pd(H, hp) < 26 && !(o.endSh >= 0) && !this.need3Now() && this.beaten(H) && this.laneOpen(H)) { // he has his man beaten and nobody in front of him: he goes now
    var hl = w2h(this.offTeam, H.x, H.y); o.opt = null; this.tag(16, H); this.ev(H.name + ' has a lane and takes it.', 'play');
    o.beats = [[{ k: 'lay', s: H.slot, x: clamp(hl.hx * 0.15, -3, 3), y: 6.5 }]]; o.bi = 0; o.gen = true; if (!this.startBeat(0)) { o.beats = null; o.think = 0.2; } return true;
  }
  return false;
};
/* V2 (Dec 4 2026): the shot the coach drew, when a hand is in his face (tighter than open) with time on the clock, is a read, not an
   order: he looks for the open man or the drive first (decide). How often he forces it anyway falls with IQ: E.V2.FORCE0 for the
   smartest player, up to FORCE0 + FORCE_IQ for the poorest reader. One roll per step, so he does not keep re-rolling until it says shoot. */
Sim.prototype.forceDrawn = function (H, s) {
  var o = this.o; if (s.type === 'rim' || this.sc <= 6 || s.open >= E.V2.PU_OPEN || this.need3Now() || this.must2Now()) return true;
  o.fdK = o.fdK || {}; var key = o.bi + ':' + H.slot; if (o.fdK[key] == null) o.fdK[key] = this.rand() < E.V2.FORCE0 + E.V2.FORCE_IQ * (1 - Math.min(1, iqQ(H))) ? 1 : 0;
  return o.fdK[key] === 1;
};
/* V2: what a pull-up has to beat besides its points (Dec 4 2026). A hand in his face early in the clock is a shot the defense
   wanted him to take: the tighter it is, the more he needs (E.V2.PU_TIGHT, half of it once the clock is short). And while the
   coach's drawn play is still running he runs it: "stick to it" keeps him in the play unless he is open (E.V2.PU_STICK), the normal
   leash asks a little more of a shot that leaves the play (E.V2.PU_PLAN), and "freedom" lets him go. */
/* V2: room a pull-up jumper needs while the coach's play is still running and the clock is not short: open for "stick to it"
   (E.V2.PU_STICK_D1), a step more than a free read for the normal leash (E.V2.PU_PLAN_D1). Freedom and a play that is over keep the old room. */
function puPlanRoom(sim) { var o = sim.o; if (!(o.beats && !o.gen) || sim.sc <= 8 || o.fr > 1) return 0; return o.fr === 0 ? E.V2.PU_STICK_D1 : E.V2.PU_PLAN_D1; }
function puLeash(sim, pu) {
  var o = sim.o, V = E.V2, sc = sim.sc, T = puTight(sim, pu), op = T[1], v = T[0];
  if (o.beats && !o.gen && sc > 6) v += o.fr === 0 ? (op >= V.PU_OPEN ? V.PU_STICK * 0.3 : V.PU_STICK) : o.fr > 1 ? 0 : V.PU_PLAN;
  return v;
}
Sim.prototype.knowNote = function (G, M, ok) { var d = this.d; if (d.toldK[G.slot]) return; d.toldK[G.slot] = 1; this.tag(ok > 0 ? 18 : 20, G); this.ev(ok > 0 ? G.name + ' has seen this one and is a step ahead of ' + M.name + '.' : G.name + ' thinks he knows what is coming and guesses wrong on ' + M.name + '.', 'i'); };
Sim.prototype.knowLanes = function (i) { // a defender who reads the play sits in the lane of the pass it is building to
  var o = this.o, d = this.d, self = this; if (o.gen || !d.knows) return;
  [o.beats[i], o.beats[i + 1]].forEach(function (bt) { (bt || []).forEach(function (a) { if (a.k !== 'pass') return; var T = self.op(a.to), G = T && self.guardOf(T); if (!G || !d.knows[G.slot]) return;
    if (d.knows[G.slot] === 1) { d.sit[G.slot] = Math.max(d.sit[G.slot] || 0, self.t + 2.2); self.knowNote(G, T, 1); } else if (!d.toldK[G.slot]) { G.stun = Math.max(G.stun, 1.0); self.knowNote(G, T, -1); } }); });
};
Sim.prototype.runBeats = function () {
  var o = this.o, el = this.t - o.bt, all = true, k, H = this.holder(), hp = hoop(this.offTeam);
  if (H && !o.ho && !this.ball.fly && this.sc > 2.2 && this.t >= (H.scanAt || 0)) { H.scanAt = this.t + 0.9 - 0.6 * Math.min(1, seeQ(H)) - (this.doubled(H) ? 0.2 : 0); if (this.scan(H)) return; }
  if (H && o.beats && this.live(H)) return;
  if (o.ho) { // handoff: the ball changes hands when the receiver brushes past, and the giver acts as a screen
    var hg = o.ho.g, hr = o.ho.r;
    if (pd(hg, hr) < 2.8) {
      var hThen = o.ho.then || [], self = this; o.ho = null; this.ball.h = hr.i; hr.dribbled = true; hg.scrUntil = this.t + 1.0;
      var hgd = this.guardOf(hr); if (hgd && hgd.stun < 0.3 && !this.o.jumped) { var hs0 = hgd.stun; hgd.stun = clamp(0.3 + (hg.r.str - hgd.r.str) / 200, 0.2, 0.45); this.tag(1, hgd); this.readScreen(hgd, hg, hr, hs0); } // the man handing it off is a screen: the receiver's defender has to get around him
      var gd = this.guardOf(hr); if (gd) this.applyScreen(gd, hg, hr, hr, this.d.style === 'zone');
      this.ev(hg.name + ' hands off to ' + hr.name + '.', 'play'); o.bt = this.t - 0.2; H = hr;
      // then the giver: what was drawn for him, or by default he holds the screen for the man he handed it to, then rolls or pops
      if (hThen.length) hThen.forEach(function (la) { var lw = h2w(self.offTeam, la.x, la.y); hg.tx = clamp(lw.x, 1.5, 48.5); hg.ty = clamp(lw.y, 1.5, 92.5); hg.sp = la.k === 'mv' ? 0.95 : 0.85; hg.scrPending = la.k === 'scr'; hg.scrUntil = la.k === 'mv' ? self.t + 0.35 : 0; self.setPath(hg, la.w || la.c); if (o.movers.indexOf(hg) < 0) o.movers.push(hg); });
      else { var gh = w2h(this.offTeam, hg.x, hg.y), pop = hg.r.three >= 76 && hg.r.three >= hg.r.ins - 8, ang = Math.atan2(gh.hy - 5.25, gh.hx || 0.01), tw = pop ? h2w(this.offTeam, clamp(Math.cos(ang) * 24, -22, 22), Math.max(8, 5.25 + Math.sin(ang) * 24)) : h2w(this.offTeam, clamp(gh.hx * 0.25, -4, 4), 8); hg.tx = tw.x; hg.ty = tw.y; hg.sp = 0.8; hg.path = null; }
      if (!(o.defer && o.defer.s === hr.slot)) { hr.tx = hr.x; hr.ty = hr.y; hr.path = null; return; }
    } else { if (el > 3.4) { o.ho = null; o.why = 'the handoff never got there'; this.breakPlay(); } return; }
  }
  if (o.late) { // lead pass: released so the ball and the cutter get to the spot together
    var L = o.late, Pp = this.op(L.s), Tt = this.op(L.to), pgo = Pp.driving || Pp.lay, pleft = pgo ? dist(Pp.x, Pp.y, Pp.tx, Pp.ty) : 0, tleft = dist(Tt.x, Tt.y, Tt.tx, Tt.ty);
    var lead = Math.max(1.5, dist(Pp.x, Pp.y, Tt.tx, Tt.ty) * 0.3), ready = (pleft < 1.5 && tleft <= lead && !Tt.scrPending) || el > 5;
    if (!ready) return;
    if (Pp.lay) { Pp.lay = false; if (Pp === H && pd(Pp, hp) < 6.8) { var e1 = this.shotInfo(Pp).ev; if (this.kickOut(Pp, e1)) return; if (e1 >= 0.78) { o.late = null; o.opt = null; this.shoot(Pp); return; } } }
    if (H !== Pp) { o.late = null; o.why = Pp.name + ' does not have the ball'; this.breakPlay(); return; }
    if (!L.read) { L.read = true; if (this.drawnRead(H, Tt)) return; }
    if (this.passRisk(H, Tt) > 0.3 - 0.035 * o.read + (o.fresh ? 0.05 : 0) - (o.jumped === 'pass' ? 0.1 : 0) + (o.fooled ? 0.04 : 0)) { if (!L.t) L.t = this.t; if (this.t - L.t < 0.7 && this.sc > 3) return; o.late = null; o.why = 'the pass to ' + Tt.name + ' is covered'; this.tag(7, this.guardOf(Tt)); this.breakPlay(); return; }
    o.late = null; Pp.driving = false;
    if (!this.pass(H, Tt)) return;
    for (k = 0; k < L.then.length; k++) { var la = L.then[k], lw = h2w(this.offTeam, la.x, la.y); Pp.tx = clamp(lw.x, 1.5, 48.5); Pp.ty = clamp(lw.y, 1.5, 92.5); Pp.sp = 0.92; Pp.scrPending = la.k === 'scr'; this.setPath(Pp, la.w || la.c); if (o.movers.indexOf(Pp) < 0) o.movers.push(Pp); }
    o.bt = this.t - 0.1; return;
  }
  if (o.defer) { // the new ball handler goes straight into his drive, no pause
    if (H && H.slot === o.defer.s) { var da = o.defer; o.defer = null; if (!this.doDrive(da, H)) return; o.bt = this.t; return; }
    if (el > 3.4) { o.defer = null; this.breakPlay(); } return;
  }
  for (k = 0; k < o.movers.length; k++) { var p = o.movers[k], away = dist(p.x, p.y, p.tx, p.ty) > 1.3;
    if (away && Math.sqrt(p.vx * p.vx + p.vy * p.vy) < 1.2) { if (!p.stkT) p.stkT = this.t; } else p.stkT = 0; // held up: a body or a screen in his way
    var stuck = p.stkT && this.t - p.stkT > 0.45 + 0.8 * (1 - Math.min(1, iqQ(p))); // a smart player settles where he is and plays on; a poor one waits to get there
    if ((away || p.scrPending) && !stuck) all = false; }
  var cap = 3.2; for (k = 0; k < o.movers.length; k++) if (o.movers[k].path) cap = Math.max(cap, o.movers[k].path.len / 9 + 1.2);
  if (this.ball.fly && el < 6) return; // let the catch happen before the step is judged
  if ((all && el >= o.minT) || el > Math.min(cap, 6)) {
    o.movers.forEach(function (q) { q.driving = false; });
    // end of the step, in order: finish the layup, take the drawn shot, then look at the options
    for (k = 0; k < o.movers.length; k++) { var m = o.movers[k]; if (m.lay) { m.lay = false; if (m === H && pd(m, hp) < 6.8) { var e2 = this.shotInfo(m).ev; if (this.kickOut(m, e2)) return; if (this.sc <= 4.5 || e2 >= 0.78) { o.opt = null; this.shoot(m); return; } } } } // a layup goes up only if it is there
    if (H && H.dribbled && o.movers.indexOf(H) >= 0 && this.sc > 2.5 && pd(H, hp) > 6.8 && pd(H, hp) < 26 && !(o.endSh >= 0) && this.beaten(H) && this.laneOpen(H)) { // he has his man beaten and nobody in front of him: he does not stop to think
      var hl = w2h(this.offTeam, H.x, H.y); o.opt = null; this.tag(16, H); this.ev(H.name + ' has a lane and takes it.', 'play');
      o.beats = [[{ k: 'lay', s: H.slot, x: clamp(hl.hx * 0.15, -3, 3), y: 6.5 }]]; o.bi = 0; if (!this.startBeat(0)) { o.beats = null; o.think = 0.2; } return;
    }
    if (o.endSh >= 0 && H && H.slot === o.endSh) { o.endSh = -1; var es = this.shotInfo(H);
      if (this.rv && !o.gen && this.sc > 4.5 && !this.forceDrawn(H, es)) { o.opt = null; if (this.decide(true)) return; } /* V2: contested, he reads it: the open man or the drive first, his own shot only if it is still the best look */
      else if (o.gen || this.sc <= 4.5 || es.ev >= 0.45) { o.opt = null; this.shoot(H); return; } }
    o.endSh = -1;
    if (o.caught >= 0 && H && H.slot === o.caught && !o.opt) { // caught it with nothing drawn next: finish if it is clearly there
      var ci = this.shotInfo(H), atRim = pd(H, hp) < 7;
      if (atRim && this.kickOut(H, ci.ev)) return;
      if (atRim ? ci.ev >= 1.02 : (ci.ev >= 1.1 && o.beats && o.bi >= o.beats.length - 1)) { o.caught = -1; this.tag(6, H); this.ev(H.name + ' is open and ' + (atRim ? 'goes straight up.' : 'lets it fly.'), 'play'); this.shoot(H); return; }
    }
    o.caught = -1;
    if (o.opt) { if (!o.opt.t) o.opt.t = this.t; if (this.tryOptions()) return; if (this.t - o.opt.t < 0.45) return; o.opt = null; }
    o.bi++;
    if (!o.beats || o.bi >= o.beats.length) { if (!o.gen && o.tr) { o.tr.done = true; o.trT = this.t; } o.beats = null; o.think = 0.22; if (!o.gen) o.pendingRead = true; o.gen = false; return; }
    if (!this.startBeat(o.bi)) this.breakPlay();
  }
};
Sim.prototype.breakPlay = function () {
  var o = this.o;
  if (!o.gen && o.tr && !o.tr.why && !o.tr.done) { o.tr.why = o.why || 'the defense took it away'; o.tr.at = o.bi + 1; }
  if (!o.gen) this.ev('The play breaks down' + (o.why ? ': ' + o.why + '.' : '.'), 'i'); o.why = '';
  o.beats = null; o.gen = false; o.think = 0.3; o.pendingRead = false; o.ho = null; o.opt = null; o.defer = null; o.endSh = -1;
  this.offs().forEach(function (q) { q.driving = false; q.scrPending = false; });
};

Sim.prototype.loadPlay = function (i) {
  var o = this.o, play = o.plays[i], off = this.offTeam, self = this;
  o.pi = i; o.phase = 'reset'; o.reset = { t: this.t, passed: false };
  this.offs().forEach(function (q) { var w = h2w(off, play.setup[q.slot][0], play.setup[q.slot][1]); q.tx = w.x; q.ty = w.y; q.sp = 0.8; q.scrUntil = 0; q.scrPending = false; q.driving = false; });
  o.tr = { name: play.name, n: play.beats.length, ran: 0, why: '', at: 0, shot: false, done: false }; this.trace.push(o.tr);
  this.ev('Running ' + play.name + '.', 'play');
  if (o.jumped) this.ev('The defense was sitting on this exact play' + (o.jumped === 'pass' ? ' and is in the passing lanes.' : o.jumped === 'screen' ? ' and is already around the screens.' : ' and is glued to the shooter.'), 'i');
  else if (o.read) this.ev(o.read > 1 ? 'The defense is sitting on it: they have seen this call too often.' : 'The defense has seen this call before.', 'i');
};
Sim.prototype.resetStep = function () {
  var o = this.o, play = o.plays[o.pi], H = this.holder(), all = true, self = this;
  this.offs().forEach(function (q) { if (dist(q.x, q.y, q.tx, q.ty) > 2.2) all = false; });
  if (!all && this.t - o.reset.t < 2.4) return;
  if (H.slot !== (play.ball || 0)) {
    var T = this.op(play.ball || 0);
    if (!o.reset.passed && this.passRisk(H, T) < 0.34) { o.reset.passed = true; this.pass(H, T); return; }
    o.phase = 'run'; this.breakPlay(); return;
  }
  o.phase = 'run'; o.beats = play.beats; o.gen = false; o.bi = 0;
  if (!this.startBeat(0)) this.breakPlay();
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

Sim.prototype.advance = function (dt) { // the inbound: in to the ball handler, then everyone is set
  var o = this.o, off = this.offTeam, H = this.holder(), I = this.op(o.inb), hd = this.op(o.handler);
  if (!o.inbPassed) {
    if (this.t - o.t0 < 0.65) return;
    o.inbPassed = true; o.safe = true; this.pass(I, hd); o.safe = false; o.passes = 0; if (this.ball.fly) o.inbT1 = this.t + this.ball.fly.dur;
    var w = h2w(off, o.setup[I.slot][0], o.setup[I.slot][1]); I.tx = w.x; I.ty = w.y; I.sp = 0.9;
    this.ev(I.name + ' inbounds to ' + hd.name + '.', 'i'); return;
  }
  if (H && H !== hd) o.handler = H.slot;
  o.lastPass = null;
  if (dist(I.x, I.y, I.tx, I.ty) < 7 || this.t - o.t0 > 2.2) { o.phase = 'run'; o.think = 0.15; if (o.plays.length) this.loadPlay(0); }
};

Sim.prototype.updOffense = function (dt) {
  var o = this.o, H = this.holder();
  if (this.gath) { this.updGather(); return; } // V2: a shooter in his motion
  if (this.ball.fly || this.ball.reb || !H) return;
  if (!H.dribbled && this.t - (H.catchT || 0) > 1.1) H.dribbled = true; // he has held it long enough to be putting it on the floor: any shot now is off the bounce
  if (H.stripAt && this.t >= H.stripAt) { var sb = this.P[H.stripBy]; H.stripAt = 0; if (H.driving && sb && pd(sb, H) < 3.6) { this.loseBall(sb.name + ' pokes it away from ' + H.name + '.' + this.note(sb, 'glv'), sb, 'Steal', 0, 0, 0.24); return; } }
  if (o.phase === 'adv') { this.advance(dt); return; }
  if (o.phase === 'trans') { this.updTrans(dt); return; } // V2: the open floor
  this.offBall(H);
  if (this.sc <= 3.6 && !o.forced) { o.forced = true; o.beats = null; o.ho = null; o.opt = null; o.defer = null; this.offs().forEach(function (q) { q.driving = false; }); o.phase = 'run'; o.think = Math.min(o.think, 0.05); o.free = true; }
  if (o.phase === 'reset') { this.resetStep(); return; }
  if (this.rv && o.phase === 'run' && this.cutThrough(H)) return; // V2: an open cutter who caught it in stride keeps going to the rim
  if (o.liveQ && !o.forced) {
    var c = o.liveQ; o.liveQ = null;
    var g = this.genPnr(c.a, c.b); o.beats = g.beats; o.gen = true; o.bi = 0; o.free = true; o.pendingRead = false;
    this.spaceOthers(g.busy.concat([H.slot]));
    if (!this.startBeat(0)) { o.beats = null; o.think = 0.3; }
    return;
  }
  if (H.driving && !H.post && H.r.three >= 78 && this.sc > 2.6 && this.t - (o.lastBallScreen || -9) > 0.25 && this.t - (o.lastBallScreen || -9) < 1.3 && o.puAt !== o.lastBallScreen) { // coming off a ball screen: if his man went under it or got caught on it, a shooter pulls up from three
    var pu = this.shotInfo(H); o.puAt = o.lastBallScreen;
    if (pu.type === 'three' && pu.d1 >= 3 && pu.ev + Math.max(0, H.r.three - 80) * 0.008 + 0.04 * bg(H, 'arc') >= (this.sc > 7 ? 1.06 + 0.06 * Math.min(1, iqQ(H)) : 0.98)) { if (this.extraPass(H, pu)) return; var G0 = this.guardOf(H); H.driving = false; this.tag(6, H); this.ev((G0 && G0.stun > 0 ? G0.name + ' is caught on the screen' : G0 ? G0.name + ' goes under the screen' : 'Nobody steps up') + ' and ' + H.name + ' pulls up from three.', 'play'); this.shoot(H); return; }
  }
  if (H.driving && !H.post && !H.floatTried && this.sc > 1) { // the help is waiting at the rim: pull up for the floater, or kick it out
    var hpF = hoop(this.offTeam), drF = pd(H, hpF);
    if (drF > (this.rv ? 6 : 7) && drF < (this.rv ? 15 : 13) && !(this.rv && H.cutGo && this.t - H.cutGo < 1.5)) { /* V2: a cutter going in stride takes the help on at the rim, not with a stop short of it */
      var GF = this.guardOf(H), wallF = this.defs().some(function (q) { return q !== GF && q.stun <= 0.1 && pd(q, hpF) < 5.5 && pd(q, hpF) < drF - 2; });
      var fs = (wallF || (this.rv && !this.beaten(H))) ? this.shotInfo(H) : null; if (fs && this.rv && fs.type === 'mid') fs = null; /* V2: still 14 ft out, that is a long two, not a floater: keep going and look again a step closer */
      if (fs) { H.floatTried = true; /* V2: a driver his man stayed in front of stops and rises too */ if (this.rv && this.floater(H, fs)) return; if (this.kickOut(H, fs.ev + 0.05)) return; if (fs.type !== 'rim' && fs.ev + this.readNoise(shotQ(H)) * 0.5 >= 0.66 + (this.rv ? (this.sc > 12 ? 0.12 : this.sc > 8 ? 0.06 : 0) : 0)) { /* V2: early in the clock a contested floater is not the shot yet */ H.driving = false; this.ev(H.name + ' stops short of the help and floats one.', 'play'); o.beats = null; this.shoot(H); return; } }
    }
  }
  if (o.beats) { this.runBeats(); return; }
  o.think -= dt; if (o.think > 0) return;
  if (o.postFeed === H.slot) { o.postFeed = -1; o.soc = -1; o.free = true; if (this.postEV(H) > -9) { this.postUp(H); return; } } // fed in the post: he goes to work
  if (o.soc === H.slot) { o.soc = -1; o.free = true; var sc0 = this.shotInfo(H); if (sc0.type === 'rim' && this.kickOut(H, sc0.ev)) return; if (sc0.ev >= (this.rv && sc0.type === 'three' && this.sc > 4.5 && !this.need3Now() ? E.V2.SOC - (this.sc > 12 ? 0 : this.sc > 8 ? 0.06 : 0.12) - 0.5 * tendS(this, H, sc0) - this.readNoise(shotQ(H)) * 0.4 : 0.8)) { this.shoot(H); return; } } // a roller or cutter who draws the help finds the open man // V2: a shooter the kick-out found reads the closeout as the ball arrives: still open, he lets it fly; a man in his face, he attacks the closeout or swings it on (decide)
  if (o.pendingRead) { o.pendingRead = false; if (this.decide(true)) return; }
  if (!o.free && !o.forced && o.pi + 1 < o.plays.length) { this.loadPlay(o.pi + 1); return; }
  o.free = true; this.decide(false);
};
