// @ts-nocheck
/* DECISIONS: the man with the ball chooses (shoot, pass, drive, post up, stay with the play) at each moment of the trip (split from the engine files by topic, Dec 4 2026; code unchanged). */
import { tend, tendS } from './shots';
import { iqQ, readQ, shotQ } from './vision';
import { E, clamp, h2w, hoop, pd, w2h } from '../core';
import { Sim, bg } from '../sim';
import { waitBar } from './objective';

// ---------- reads during a play ----------
// A drawn play is the plan, not a blind script. At each drawn pass the passer weighs the man you drew against everyone he sees, and
// between passes he looks again on his vision's timer. A clearly better look (by how well he judges) makes him leave the play.
// Low IQ cuts both ways: he trusts the play too much, misjudges looks, and now and then forgets it and shoots.

// the floater habit: in the paint short of the rim, a man with touch likes the floater more than its points say (shotmakers most)
export function floatHab(H) { return E.V2.FLOAT * (0.5 + clamp(((H.r.ins + H.r.mid) / 2 - 72) / 20, 0, 1)); }
// the help is waiting at the rim: a driver with touch floats it before he looks to kick (shotmakers most): his shot read (wantsShot)
Sim.prototype.floater = function (H, fs) {
  if (fs.type !== 'short' || !this.wantsShot(H, fs, 'float')) return false;
  var o = this.o; H.driving = false; o.beats = null; o.opt = null; o.late = null;
  this.ev(H.name + ' stops short of the help and floats one.', 'play'); this.shoot(H); return true;
};
// THE CUT THAT KEEPS GOING. A cutter who catches it on the run toward the rim with nobody between him and the basket and his man
// behind him does not stop to look or to shoot from where the ball met him: he takes the last steps to the rim (NBA cutters finish
// at the rim on most of these, and the stop gives the help time to recover). A shot blocker waiting at the rim does not stop him
// from going, he contests the finish (and the finish can still kick it out). A lane that is shut, or a man still in front of him,
// is left to the usual reads: he can pull up, float it or move it. Called in the first moments after a catch, V2 only.
Sim.prototype.cutThrough = function (H) {
  var o = this.o, t = this.t; if (H.dribbled || H.post || H.cutAt === H.catchT || t - (H.catchT || -9) > 0.25 || t - (this.orebT || -9) < 0.5 || this.need3Now() || o.ho || o.late || o.liveQ) return false; // a pass caught, not a rebound; a live call the coach just made wins
  H.cutAt = H.catchT; // one look per catch
  var hp = hoop(this.offTeam), d = pd(H, hp), v = Math.sqrt((H.vx || 0) * (H.vx || 0) + (H.vy || 0) * (H.vy || 0));
  if (d < V2CUT.D0 || d > V2CUT.D1 || v < V2CUT.V || this.sc < 0.8 + d / 12) return false; // the clock has to leave him time to get there and up
  if (((hp.x - H.x) * H.vx + (hp.y - H.y) * H.vy) / (d * v) < V2CUT.DIR) return false; // running at the rim, not across or away
  if (!this.beaten(H) || !this.laneOpen(H)) return false;
  var hl = w2h(this.offTeam, H.x, H.y); H.cutGo = t; o.opt = null; o.defer = null; o.endSh = -1; o.caught = -1; this.tag(16, H); this.ev(H.name + ' catches it in stride and keeps going to the rim.', 'play');
  o.beats = [[{ k: 'lay', s: H.slot, x: clamp(hl.hx * 0.15, -3, 3), y: 6.5 }]]; o.bi = 0; o.gen = true; if (!this.startBeat(0)) { o.beats = null; o.think = 0.2; } return true;
};
export var V2CUT = { D0: 6.8, D1: 18, V: 6, DIR: 0.6 };
/* the extra pass: he has a shot, but a teammate a quick swing away is clearly more open. Where that man stands, how open he is
   and whether the pass is clean decide it (not who the passer is): only a man he can see counts, and the lane must be safe.
   The catch counts the quick-swing closeout (catchEV): the man guarding the passer needs a beat to leave him. One extra pass
   at a time (xpT), so the ball does not ping-pong. A man a swing away (16 ft) is always in his picture; farther needs vision. */
Sim.prototype.extraPass = function (H, si) {
  if (this.sc <= 3 || si.d1 >= 4.5 || si.type === 'rim' || this.need3Now() || this.must2Now() || this.o.fr === 0 || this.t - (this.o.xpT || -9) < 1.5) return false;
  var self = this, best = null, bv = this.shotRead(H, si, H.dribbled ? 'move' : 'catch') + E.V2.READ.XP; /* his own read of his shot, and a man clearly better than that */
  this.offs().forEach(function (T) {
    if (T === H || (pd(H, T) > 16 && !self.sees(H, T))) return; var r = self.passRisk(H, T); if (r > 0.1) return;
    self.catchEV(H, T); var op = self.cOpen, ty = self.cType; if (op < (ty === 'three' ? openNeed(T, ty) : 0.8)) return;
    var v = self.mateRead(H, T, self.cSi) - r; if (v > bv) { bv = v; best = T; }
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
Sim.prototype.drawnRead = function (H, T) { // the drawn pass: is the man you drew still the right man?
  var o = this.o; if (o.gen || this.sc < 2) return null;
  var self = this, base = -0.03 - 0.015 * o.passes, iq = Math.min(1, iqQ(H)), n3 = this.need3Now(), D = this.passOpt(H, T, base + E.PLAYB, n3, 0.6); this.noteLook(H, D, 0);
  var rest = (o.beats || []).slice(o.bi + 1), fin = !rest.length || (rest.length === 1 && rest[0].every(function (a) { return a.s === T.slot && (a.k === 'lay' || a.k === 'sh'); }));
  var R = E.V2.READ, bar = this.shotBar(), dv = fin ? D.r : Math.max(D.r, bar + R.M); // a pass that starts the next action is worth what the play is: a good look's worth, not just his catch
  var covered = D.per > 0.28, bv = covered ? bar : dv + R.K * (0.15 - 0.08 * iq + this.leash(iq)), best = null; // he trusts the call unless he sees a clearly better shot for someone; a smart player needs less
  this.offs().forEach(function (U) { if (U === H || U === T) return; var L = self.passOpt(H, U, base, n3, 0.6); self.noteLook(H, L, bv); if (!L.seen || L.per > 0.2 || L.r < bar || L.open < openNeed(U, L.typ)) return; if (L.r > bv) { bv = L.r; best = L; } });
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
  var self = this, R = E.V2.READ, own = H.driving ? -9 : this.shotRead(H, this.shotInfo(H), H.dribbled ? 'move' : 'catch'), best = null, bv = Math.max(this.shotBar() + R.M - (o.fr > 1 ? R.K * 0.08 : 0), own + R.XP), n3 = this.need3Now(), m2 = this.must2Now(); /* a man wide open a pass away whose shot is a clear yes, and better than mine */
  this.offs().forEach(function (T) {
    var l = pd(H, T); if (T === H || l > E.SWD || (o.late && T.slot === o.late.to) || (l > 16 && !self.sees(H, T))) return; var r = self.passRisk(H, T); if (r > 0.08) return;
    self.catchEV(H, T); var op = self.cOpen, ty = self.cType; if ((n3 && ty !== 'three') || (m2 && ty === 'three') || op < Math.max(0.8, ty === 'three' ? openNeed(T, ty) : 0)) return;
    var v = self.mateRead(H, T, self.cSi) - r; if (v > bv) { bv = v; best = T; }
  });
  return best;
};
Sim.prototype.scan = function (H) { // a look around in the middle of a play
  if (this.rv && H.lay && H.cutGo && this.t - H.cutGo < 1.5) return false; // V2: a cutter going to the rim in stride is not looking to move it (the finish itself can still kick it out if the help comes)
  var o = this.o, self = this, iq = Math.min(1, iqQ(H)), dbl = this.doubled(H), base = -0.03 - 0.015 * o.passes, n3 = this.need3Now();
  var R = E.V2.READ, bar = this.shotBar() + R.M + R.K * (-0.18 * iq + (o.gen ? -0.05 : E.STICK * 2 * (1 - iq) + this.leash(iq)) - (dbl ? 0.12 : 0)), best = null, bv = bar; /* he leaves the play for a man whose shot he reads as a clear yes: clearer the less he reads (he sticks to the call), less clear when doubled */ // your drawn play gets the benefit of the doubt (the less he reads, the more he sticks to it): only a clearly better look pulls him off it
  var sw = this.swing(H); if (sw) { o.xpT = this.t; if (this.st.sw != null) this.st.sw++; return this.audible(H, sw, H.name + ' swings it to ' + sw.name + ', wide open ' + this.spotName(sw) + '.'); }
  this.offs().forEach(function (T) { if (T === H) return; var L = self.passOpt(H, T, base, n3, 0.6); self.noteLook(H, L, bar); if (!L.seen || L.per > 0.2) return; if (!o.gen && L.open < openNeed(T, L.typ)) return; if (L.r > bv) { bv = L.r; best = L; } });
  if (best && o.late && best.T.slot === o.late.to) best = null; // that pass is already the play
  if (best) return this.audible(H, best.T, (dbl ? H.name + ' gets out of the double to ' : H.name + ' spots ') + best.T.name + ' ' + this.spotName(best.T) + '.', best.post);
  if (!o.gen && !H.driving && !n3 && H.r.oiq < 72 && !o.late) { // a poor reader forgets the play and shoots
    var si = this.shotInfo(H); if (si.d1 >= (this.rv ? E.V2.FORGET_D1 : 2.5) && this.wantsShot(H, si, H.dribbled ? 'move' : 'catch') && this.rand() < 0.3 * (o.fr === 0 ? 0.3 : o.fr > 1 ? 1.6 : 1)) { /* V2: even a man who forgets the play does not throw it up over a hand in his face (Dec 4 2026: Shamet took ~190 contested threes this way per 3,000 trips he ran) */
      if (o.tr && !o.tr.why && !o.tr.done) { o.tr.why = H.name + ' forgot the play and shot'; o.tr.at = o.bi + 1; }
      o.beats = null; o.opt = null; o.endSh = -1; o.free = true; this.offs().forEach(function (q) { q.driving = false; }); this.ev(H.name + ' forgets the play and lets it fly.', 'i'); this.shoot(H); return true;
    }
  }
  return false;
};
// ordered reads attached to a step: take the first one that is really open. Returns true when one was taken.
Sim.prototype.tryOptions = function () {
  var o = this.o, H = this.holder(), op = o.opt, hp = hoop(this.offTeam), k;
  if (!H) return false;
  for (k = 0; k < op.list.length; k++) {
    var q = op.list[k];
    if (q.k === 'pass') { var T = this.op(q.to), L0 = T && T !== H ? this.passOpt(H, T, 0, false, 0.6) : null; if (L0) this.noteLook(H, L0, 0.9); if (L0 && L0.per < 0.2 && L0.r >= this.shotBar()) { /* a drawn option: the coach told him to look there */ o.opt = null; o.beats = null; o.gen = false; o.soc = T.slot; this.tag(6, T); this.ev(H.name + ' finds ' + T.name + ', who is open.', 'play'); this.pass(H, T); o.think = 0.3; return true; } }
    else if (q.k === 'sh') { var qs = this.shotInfo(H); if (this.forceDrawn(H, qs) && this.wantsShot(H, qs, H.dribbled ? 'move' : 'catch')) { o.opt = null; this.shoot(H); return true; } }
    else if (q.k === 'lay' || q.k === 'drv') {
      if (pd(H, hp) < 6.8) { var s0 = this.shotInfo(H), e0 = s0.ev; if (this.kickOut(H, e0)) return true; if (this.wantsShot(H, s0, 'move')) { o.opt = null; this.shoot(H); return true; } }
      else if (this.driveEV(H) >= (this.beaten(H) && this.laneOpen(H) ? 0.6 : 0.92)) { o.opt = null; var hh = w2h(this.offTeam, H.x, H.y); o.beats = [[{ k: 'lay', s: H.slot, x: clamp(hh.hx * 0.15, -3, 3), y: 6.5 }]]; o.gen = true; o.bi = 0; if (!this.startBeat(0)) { o.beats = null; o.think = 0.3; } return true; }
    }
  }
  return false;
};
// the play does not stop the game: while a step is still running, the man with the ball shoots the moment he catches it open (or
// when the play's shot is there) and takes a lane the moment it opens. Hitting a man who comes open mid-step is scan()'s job.
Sim.prototype.live = function (H) {
  var o = this.o, t = this.t, hp = hoop(this.offTeam), el = t - o.bt;
  if (this.ball.fly || o.ho || H.lay || H.post || this.sc < 1 || o.forced || (o.late && o.late.s === H.slot) || (o.defer && o.defer.s === H.slot) || t < (o.liveAt || 0)) return false;
  o.liveAt = t + 0.12;
  if (H.dribbled && this.sc > 2.5 && t - (H.catchT || 0) > 0.5 && !(o.endSh >= 0) && !(o.tr && o.tr.shot)) { // the pull-up: a shot maker on the move rises up when the defense gives him room
    var pu = this.shotInfo(H);
    if (pu.type !== 'rim' && (pu.type === 'short' || pu.d1 >= puPlanRoom(this)) && pu.d1 >= (pu.type === 'short' ? this.puRoom(pu) : pu.type === 'three' ? (this.sc > 6 ? E.V2.PU3D : E.V2.PU3D - 0.4) : this.sc > 6 ? 3.4 : 2.8) && this.wantsShot(H, pu, 'move')) { /* room to rise first, then his read of the shot */
      if (this.extraPass(H, pu)) return true; o.opt = null; H.driving = false; this.ev(H.name + (pu.type === 'three' ? ' pulls up from three.' : ' stops and pulls up.'), 'play'); this.shoot(H); return true;
    }
  }
  if (H.driving) return false;
  var iq = Math.min(1, iqQ(H)), nb = o.beats && o.beats[o.bi + 1], mine = H.catchT > o.bt - 0.6 && t - H.catchT >= 0.12; // he caught it in this step and has it in his hands
  var drawnSh = o.endSh === H.slot || !!(nb && nb.some(function (a) { return a.s === H.slot && a.k === 'sh'; }) && nb.every(function (a) { return a.k === 'sh' || a.k === 'mv' || a.k === 'scr'; }));
  if ((mine || (drawnSh && o.movers.indexOf(H) < 0))) { // his own shot, in rhythm on the catch
    var si = this.shotInfo(H), rim = pd(H, hp) < 7, bad = (this.need3Now() && si.type !== 'three') || (this.must2Now() && si.type === 'three'), take = false;
    if (!bad && drawnSh) take = (rim || this.forceDrawn(H, si)) && el > 0.25 && this.shotRead(H, si, 'catch') >= E.V2.READ.LATE; /* the shot the coach drew: his plan, unless a hand in his face makes it a read (forceDrawn) */
    else if (!bad && H.csAt !== H.catchT && (si.d1 >= 3.5 || rim)) { H.csAt = H.catchT; take = this.catchShot(H, si, rim); } /* his own catch: the one catch rule, one look per catch (more looks would let the read error decide) */
    if (take) {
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
export function puPlanRoom(sim) { var o = sim.o; if (!(o.beats && !o.gen) || sim.sc <= 8 || o.fr > 1) return 0; return o.fr === 0 ? E.V2.PU_STICK_D1 : E.V2.PU_PLAN_D1; }
export function puLeash(sim, pu) {
  var o = sim.o, V = E.V2, sc = sim.sc, T = puTight(sim, pu), op = T[1], v = T[0];
  if (o.beats && !o.gen && sc > 6) v += o.fr === 0 ? (op >= V.PU_OPEN ? V.PU_STICK * 0.3 : V.PU_STICK) : o.fr > 1 ? 0 : V.PU_PLAN;
  return v;
}
// a post feed: a big with a smaller or weaker man on him near the block is worth more than his catch-and-shoot look
Sim.prototype.postEV = function (T) {
  var hp = hoop(this.offTeam), dT = pd(T, hp); if (dT > 13 || dT < 3.5 || T.r.size < 3) return -9;
  var G = this.guardOf(T); if (!G || pd(G, T) > 6 || (this.d && this.d.style === 'zone')) return -9;
  return 0.74 + this.pBeat(T, G, true) * 0.55 + clamp(T.r.size - G.r.size, -1, 3) * 0.05 + (T.r.ins - 75) * 0.006 + 0.03 * bg(T, 'pph');
};
/* V2: what a pull-up into a hand costs him in his own judgment (ai/decide.ts puLeash): [cost in points, openness] */
export function puTight(sim, pu) { var op = pu.open != null ? pu.open : clamp((pu.d1 - 1.5) / 4.5, 0, 1), sc = sim.sc; return [E.V2.PU_TIGHT * clamp((E.V2.PU_OPEN - op) / 0.25, 0, 1) * (sc > 8 ? 1 : sc > 4.5 ? 0.6 : 0.25), op]; }
// the coach's shot call: lean toward the kind of shot asked for (try for 2 / try for 3), in points
export function selB(sel, type) { return sel === 'three' ? (type === 'three' ? 0.1 : -0.07) : sel === 'two' ? (type === 'three' ? -0.09 : type === 'rim' ? 0.08 : 0.04) : sel === 'paint' ? (type === 'rim' ? 0.08 : type === 'three' ? -0.09 : -0.03) : 0; }
Sim.prototype.waitNow = function () { var o = this.o; return waitBar(this) + /* what waiting is worth (ai/objective.ts) */ (this.sc > 5 ? (o.pace === 'quick' ? -0.13 : o.pace === 'patient' ? 0.08 : 0) : 0) - Math.min(0.3, 0.09 * o.drives + 0.06 * o.fails + 0.02 * Math.min(4, o.passes)); };
Sim.prototype.rhythm = function (H) { var a = this.t - (H.catchT == null ? -99 : H.catchT); return a < 0 ? 0 : E.V2.RHY * clamp(1 - a / E.V2.RHY_T, 0, 1); };
/* THE SHOT READ (Dec 4 2026, Shuyang: a player judges his shot like a player, not by what it is worth in points). Every moment a
   man could let it go (the catch, the pull-up, the floater at the help wall, the drawn shot, the read in decide) asks him one
   thing: is this my shot, now? He builds the answer from what a player feels, never from the shot's points:
   - his own make chance from this spot with nobody bothering it: his rating there, his range, the corner, the zone in front of him;
   - the contest as he sees it: what the hand (or the body at the rim) in front of him takes off that, with his man's closeout read
     ahead and his own counters and badges in it (shotInfo), weighed E.V2.READ.A times (a hand in the face puts a shooter off more
     than it costs him). A poor reader sees only part of it (SEE0: he ignores the defense), a smart one all of it. Contact at the
     rim he can draw a whistle from does not put him off;
   - what he likes: his shot diet (tendS), the coach's shot call, his pull-up or floater habit on the move, the rhythm of a fresh
     catch, the low-IQ hero streak, and the play's leash while the coach's play runs;
   - a read error he carries for a moment (E.V2.READ.T s, per catch), not a fresh roll every step, so looking again does not make
     a contested shot look better.
   That read has to clear what a shot of this kind must feel like to him (E.V2.READ.N: a three feels fine when it is open, a long
   two has to feel like a sure thing, a layup through contact is fine), plus his bar for the moment (shotBar): higher with the
   whole clock left, lower as it runs down, lower when the coach said play quick or the trip has gone stale, higher when he said be
   patient. A shot is a yes or no; passes and drives are still judged by what they get the team (decide). */
Sim.prototype.rdErr = function (H) { if (H.rdT == null || this.t - H.rdT > E.V2.READ.T || H.rdC !== H.catchT) { H.rdT = this.t; H.rdC = H.catchT; H.rdE = this.readNoise(shotQ(H)) * E.V2.READ.ERR; } return H.rdE; };
Sim.prototype.shotRead = function (H, si, how) {
  var R = E.V2.READ, o = this.o, cost = Math.max(0, si.cost || 0), clean = si.pm + cost, iq = Math.min(1, iqQ(H));
  var hand = Math.max(0, cost - (si.type === 'rim' || si.type === 'short' ? R.FOUL * (si.pf || 0) : 0)) * (R.SEE0 + (1 - R.SEE0) * iq); /* the contest as he sees it; contact he can draw a whistle from does not put him off */
  var like = tendS(this, H, si) + selB(o.sel, si.type) + clamp((72 - H.r.oiq) * 0.004, 0, 0.08) + (how === 'catch' ? this.rhythm(H) : how === 'float' ? floatHab(H) * R.FLT : how === 'move' ? shotHab(H, si) : 0);
  if (how === 'move' && o.beats && !o.gen && this.sc > 6) like -= o.fr === 0 ? (si.open >= E.V2.PU_OPEN ? E.V2.PU_STICK * 0.3 : E.V2.PU_STICK) : o.fr > 1 ? 0 : E.V2.PU_PLAN; /* the coach's play is still running: stick to it */
  return clean - R.A * hand + R.L * like + this.rdErr(H) - R.N[si.type];
};
Sim.prototype.shotBar = function () {
  var R = E.V2.READ, o = this.o, sc = this.sc; if (sc <= 3.6) return -9;
  return R.LATE + (R.EARLY - R.LATE) * clamp((sc - 4) / 12, 0, 1) + (sc > 5 ? (o.pace === 'quick' ? -R.PACE : o.pace === 'patient' ? R.PACE * 0.6 : 0) : 0) - Math.min(R.STALE, 0.3 * R.STALE * o.drives + 0.2 * R.STALE * o.fails + 0.07 * R.STALE * Math.min(4, o.passes));
};
Sim.prototype.wantsShot = function (H, si, how) {
  if ((this.need3Now() && si.type !== 'three') || (this.must2Now() && si.type === 'three')) return false;
  return this.shotRead(H, si, how) >= this.shotBar();
};
/* THE PASSER'S READ of a teammate (7c, Dec 4 2026): what a player sees when he looks at a man, the same read the man makes of his
   own shot (his make chance there, the hand that will be on him when the ball arrives, his shot diet), with the contest seen through
   the PASSER's eyes (a poor reader thinks a closing man is not there). passOpt adds the lane (a pass he thinks may be picked off
   is worth that much less) and his read error. Leaving the play, the swing and the extra pass all compare these reads. */
Sim.prototype.mateRead = function (H, T, si) {
  var R = E.V2.READ, cost = Math.max(0, si.cost || 0), clean = si.pm + cost, iq = Math.min(1, iqQ(H));
  var hand = cost * (R.SEE0 + (1 - R.SEE0) * iq); /* a man with a body on him is covered, whistle or not: nobody throws it to a covered roller hoping for a foul */
  return clean - R.A * hand - (si === this.cSi ? (this.cTag || 0) / 2 : 0) /* a help defender waiting at the rim for the roller or cutter */ + R.L * (tendS(this, T, si) + selB(this.o.sel, si.type)) - R.N[si.type];
};
Sim.prototype.catchShot = function (H, si) { return this.wantsShot(H, si, 'catch'); };
// his pull-up habit: shooters who pull up from three, and scorers who stop for the mid-range
export function shotHab(H, si) {
  if (si.type === 'rim') return 0;
  if (si.type === 'three') return Math.max(0, H.r.three - 80) * 0.008 + 0.04 * bg(H, 'arc') + E.V2.PU3 * Math.max(0, H.r.three - 76);
  return Math.max(0, (si.type === 'mid' ? H.r.mid : (H.r.mid + H.r.ins) / 2) - 78) * 0.006 + 0.03 * bg(H, 'smo') + (si.type === 'short' ? E.V2.PU_MID : 0);
}
Sim.prototype.postLine = function (H, T) { var G = this.guardOf(T); return G && T.r.size - G.r.size >= 1 ? H.name + ' sees ' + G.name + ' on ' + T.name + ' and throws it into the post.' : null; };
Sim.prototype.postNote = function (H, T) { var tx = this.postLine(H, T); this.o.postFeed = T.slot; if (tx) { this.tag(15, T); this.ev(tx, 'play'); } };
Sim.prototype.postUp = function (H) { var o = this.o, ph = w2h(this.offTeam, H.x, H.y); o.beats = [[{ k: 'drv', s: H.slot, x: (ph.hx >= 0 ? 1 : -1) * 2.5, y: 6.5, post: 1 }]]; o.gen = true; o.bi = 0; if (!this.startBeat(0)) { o.beats = null; o.think = 0.3; } };
Sim.prototype.decide = function (onlyGood) {
  var o = this.o, H = this.holder(), self = this, force = this.sc <= 3.6;
  var thr = force ? -9 : this.waitNow();
  var rq = readQ(H), sq = shotQ(H), hero = clamp((72 - H.r.oiq) * 0.004, 0, 0.08); // low IQ overrates his own shot
  var si0 = this.shotInfo(H), sel = o.sel, sb = selB(sel, si0.type), must2 = this.must2Now() && si0.type === 'three';
  if ((si0.type === 'mid' || si0.type === 'short') && H.dribbled && si0.d1 >= (this.rv && si0.type === 'short' ? this.puRoom(si0) - 0.2 : this.sc > 6 ? 3.2 : 2.6)) sb += (this.rv ? (si0.type === 'short' ? E.V2.PULLUP : -E.V2.MIDCUT) : 0) + E.PULLUP + Math.max(0, (si0.type === 'mid' ? H.r.mid : (H.r.mid + H.r.ins) / 2) - 75) * 0.006; // shot makers take the pull-up the defense gives them: the habit of real scorers, not a pure points sum
  else if (si0.type === 'three' && H.dribbled && si0.d1 >= (this.sc > 6 ? (this.rv ? E.V2.PU3D : 3.4) : (this.rv ? E.V2.PU3D - 0.4 : 2.8))) sb += Math.max(0, H.r.three - 80) * 0.008 + 0.04 * bg(H, 'arc') + (this.rv ? E.V2.PU3 * Math.max(0, H.r.three - 76) : 0); // and the great shooters pull up from three (V2: as often as NBA handlers do, about a third of all threes)
  var need3 = this.need3Now();
  if (!need3) sb += tendS(this, H, si0);
  var no = (need3 && si0.type !== 'three') || must2, best = { k: 'sh', ev: no || !force ? -5 : si0.ev + sb + hero + this.readNoise(sq) }, truth = [{ k: 'sh', v: no ? -5 : si0.ev + sb }]; /* with time on the clock the shot is his read (wantsShot), a yes or no; only a shot clock about to go off weighs it against the passes */
  var shotOK = !no && !force && this.wantsShot(H, si0, H.dribbled ? 'move' : 'catch'); // the truth keeps his habits: tendencies are a style, not a misread
  this.offs().forEach(function (T) {
    if (T === H) return;
    var L = self.passOpt(H, T, -0.03 - 0.015 * o.passes - (force ? 0.12 : 0), need3); self.noteLook(H, L, thr);
    if (L.risk <= 0.2) truth.push({ k: 'pass', v: L.tv });
    if (L.per > 0.2 || !L.seen || L.cv < -1) return; // a catch that cannot be the shot we need (a two when only a three will do) is no option
    if (L.v > best.ev) best = { k: 'pass', T: T, ev: L.v, tv: L.tv, post: L.post };
  });
  var pv0 = need3 || this.sc < 3.5 ? -9 : this.postEV(H) - 0.14 * o.drives; // each try he has already had costs time and the defense is ready // he has a smaller man on him on the block: back him down
  if (pv0 > -9) { truth.push({ k: 'post', v: pv0 }); var pv = pv0 + hero * 0.5 + this.readNoise(sq); if (pv > best.ev) best = { k: 'post', ev: pv, tv: pv0 }; }
  if (need3 && best.k === 'sh' && si0.type !== 'three') { var hh3 = w2h(this.offTeam, H.x, H.y), a3 = Math.atan2(hh3.hy - 5.25, hh3.hx || 0.01); o.beats = [[{ k: 'drv', soft: 1, s: H.slot, x: clamp(Math.cos(a3) * 25, -23, 23), y: Math.max(4, 5.25 + Math.sin(a3) * 25) }]]; o.gen = true; o.bi = 0; if (!this.startBeat(0)) { o.beats = null; o.think = 0.2; } return true; } // nothing there: get out beyond the arc
  if ((this.sc > 2.6 || must2) && !need3) { var dv0 = this.driveEV(H), dv = dv0 + tend(H, 'rim') + (sel === 'paint' ? 0.09 : sel === 'two' ? 0.07 : sel === 'three' ? -0.05 : 0) + hero * 0.5 + this.readNoise(sq); var dvt = dv0 + tend(H, 'rim') + (sel === 'paint' ? 0.09 : sel === 'two' ? 0.07 : sel === 'three' ? -0.05 : 0); truth.push({ k: 'drv', v: dvt }); if (dv > best.ev) best = { k: 'drv', ev: dv, tv: dvt }; }
  if (shotOK) best = { k: 'sh', ev: 9 };
  if (best.ev >= thr) {
    if (this.st.reads) { var cvv = best.k === 'sh' ? truth[0].v : best.tv, tb = cvv; truth.forEach(function (x) { tb = Math.max(tb, x.v); }); this.st.reads.push([rq, sq, tb - cvv]); } // regret: the best look on the floor minus the one he chose
    if (best.k === 'sh') { if (!this.extraPass(H, si0)) this.shoot(H); }
    else if (best.k === 'pass') { if (best.post) this.postNote(H, best.T); this.pass(H, best.T); o.think = 0.3; }
    else if (best.k === 'post') this.postUp(H);
    else {
      var h = w2h(this.offTeam, H.x, H.y), w = h2w(this.offTeam, clamp(h.hx * 0.15, -3, 3), 7);
      o.beats = [[{ k: 'drv', s: H.slot, x: clamp(h.hx * 0.15, -3, 3), y: 7 }]]; o.gen = true; o.bi = 0;
      if (!this.startBeat(0)) { o.beats = null; o.think = 0.3; }
    }
    return true;
  }
  if (onlyGood) return false;
  this.styleAction();
  return true;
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
