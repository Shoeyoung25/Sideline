// @ts-nocheck
/* running a drawn play step by step: the inbound, resets, steps, handoffs, lead passes, the offense each tick (split from the engine files by topic, Dec 4 2026; code unchanged). */
import { tendS } from './shots';
import { iqQ, seeQ, shotQ } from './vision';
import { E, clamp, dist, h2w, hoop, pd, w2h } from '../core';
import { Sim, bg } from '../sim';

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
