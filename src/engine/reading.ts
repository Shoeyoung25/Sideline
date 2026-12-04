// @ts-nocheck
/* engine.js: reading the floor (split from engine.js). */
import { clamp, h2w, hoop, pd, w2h } from './core';
import { Sim, bg } from './sim';
import { E } from './core';
import { tend, tendS } from './passing';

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
// a post feed: a big with a smaller or weaker man on him near the block is worth more than his catch-and-shoot look
Sim.prototype.postEV = function (T) {
  var hp = hoop(this.offTeam), dT = pd(T, hp); if (dT > 13 || dT < 3.5 || T.r.size < 3) return -9;
  var G = this.guardOf(T); if (!G || pd(G, T) > 6 || (this.d && this.d.style === 'zone')) return -9;
  return 0.74 + this.pBeat(T, G, true) * 0.55 + clamp(T.r.size - G.r.size, -1, 3) * 0.05 + (T.r.ins - 75) * 0.006 + 0.03 * bg(T, 'pph');
};
/* V2: what a pull-up into a hand costs him in his own judgment (reads.ts puLeash): [cost in points, openness] */
export function puTight(sim, pu) { var op = pu.open != null ? pu.open : clamp((pu.d1 - 1.5) / 4.5, 0, 1), sc = sim.sc; return [E.V2.PU_TIGHT * clamp((E.V2.PU_OPEN - op) / 0.25, 0, 1) * (sc > 8 ? 1 : sc > 4.5 ? 0.6 : 0.25), op]; }
// the coach's shot call: lean toward the kind of shot asked for (try for 2 / try for 3), in points
export function selB(sel, type) { return sel === 'three' ? (type === 'three' ? 0.1 : -0.07) : sel === 'two' ? (type === 'three' ? -0.09 : type === 'rim' ? 0.08 : 0.04) : sel === 'paint' ? (type === 'rim' ? 0.08 : type === 'three' ? -0.09 : -0.03) : 0; }
Sim.prototype.must2Now = function () { return this.o.must === 2 && this.sc > 0.8; };
// one passing option, judged the way this passer judges it. tv is the truth (for the regret test), v is what he believes.
Sim.prototype.passOpt = function (H, T, base, need3, nz) {
  var iq = Math.min(1, iqQ(H)), jq = Math.min(1, iq * 0.7 + seeQ(H) * 0.3), kq = Math.min(1, iq * 0.5 + pasQ(H) * 0.5), press = this.pressure(H);
  var risk = this.passRisk(H, T), per = risk * (0.55 + 0.45 * kq); // a poor reader or a poor passer thinks a covered lane is open
  var cv = need3 ? this.catch3(H, T) : this.catchEV(H, T), pv = need3 ? -9 : this.postEV(T), post = pv > cv; if (post) cv = pv;
  var sel = this.o && this.o.sel; if (!post && sel && sel !== 'bal') { var hT = w2h(this.offTeam, T.x, T.y), dT = pd(T, hoop(this.offTeam)), t3 = dT >= 23.75 || (Math.abs(hT.hx) >= 22 && hT.hy < 14.2); base += selB(sel, t3 ? 'three' : dT < 8 ? 'rim' : 'mid'); if (t3 && this.must2Now()) base -= 0.5; } // the shot the coach asked for, as in decide
  var rb = this.readBonus(H, T), tv = (1 - risk) * cv - risk + base + rb;
  return { T: T, risk: risk, per: per, cv: cv, post: post, open: post ? 1 : this.cOpen, typ: this.cType, tv: tv, v: (1 - per) * cv - per + base + rb * iq + this.readNoise(jq, press) * (nz == null ? 1 : nz), seen: this.sees(H, T) };
};
Sim.prototype.postLine = function (H, T) { var G = this.guardOf(T); return G && T.r.size - G.r.size >= 1 ? H.name + ' sees ' + G.name + ' on ' + T.name + ' and throws it into the post.' : null; };
Sim.prototype.postNote = function (H, T) { var tx = this.postLine(H, T); this.o.postFeed = T.slot; if (tx) { this.tag(15, T); this.ev(tx, 'play'); } };
Sim.prototype.postUp = function (H) { var o = this.o, ph = w2h(this.offTeam, H.x, H.y); o.beats = [[{ k: 'drv', s: H.slot, x: (ph.hx >= 0 ? 1 : -1) * 2.5, y: 6.5, post: 1 }]]; o.gen = true; o.bi = 0; if (!this.startBeat(0)) { o.beats = null; o.think = 0.3; } };
Sim.prototype.noteLook = function (H, L, bar) { var o = this.o; if (!o) return; o.look = o.look || {}; o.look[L.T.slot] = { h: H.i, t: this.t, seen: L.seen, risk: L.risk, per: L.per, cv: L.cv, v: L.v, bar: bar }; };
Sim.prototype.decide = function (onlyGood) {
  var o = this.o, H = this.holder(), self = this, force = this.sc <= 3.6;
  var thr = force ? -9 : (this.sc > 12.5 ? 1.24 : this.sc > 8.5 ? 1.07 : this.sc > 5.5 ? 0.99 : 0.88) + (this.sc > 5 ? (o.pace === 'quick' ? -0.13 : o.pace === 'patient' ? 0.08 : 0) : 0) - Math.min(0.3, 0.09 * o.drives + 0.06 * o.fails + 0.02 * Math.min(4, o.passes));
  var rq = readQ(H), sq = shotQ(H), hero = clamp((72 - H.r.oiq) * 0.004, 0, 0.08); // low IQ overrates his own shot
  var si0 = this.shotInfo(H), sel = o.sel, sb = selB(sel, si0.type), must2 = this.must2Now() && si0.type === 'three';
  if ((si0.type === 'mid' || si0.type === 'short') && H.dribbled && si0.d1 >= (this.rv && si0.type === 'short' ? this.puRoom(si0) - 0.2 : this.sc > 6 ? 3.2 : 2.6)) sb += (this.rv ? (si0.type === 'short' ? E.V2.PULLUP : -E.V2.MIDCUT) : 0) + E.PULLUP + Math.max(0, (si0.type === 'mid' ? H.r.mid : (H.r.mid + H.r.ins) / 2) - 75) * 0.006; // shot makers take the pull-up the defense gives them: the habit of real scorers, not a pure points sum
  else if (si0.type === 'three' && H.dribbled && si0.d1 >= (this.sc > 6 ? (this.rv ? E.V2.PU3D : 3.4) : (this.rv ? E.V2.PU3D - 0.4 : 2.8))) sb += Math.max(0, H.r.three - 80) * 0.008 + 0.04 * bg(H, 'arc') + (this.rv ? E.V2.PU3 * Math.max(0, H.r.three - 76) : 0); // and the great shooters pull up from three (V2: as often as NBA handlers do, about a third of all threes)
  var need3 = this.need3Now();
  if (!need3) sb += tendS(this, H, si0);
  var no = (need3 && si0.type !== 'three') || must2, best = { k: 'sh', ev: no ? -5 : si0.ev + sb + hero + this.readNoise(sq) }, truth = [{ k: 'sh', v: no ? -5 : si0.ev + sb }]; // the truth keeps his habits: tendencies are a style, not a misread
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
