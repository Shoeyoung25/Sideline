// @ts-nocheck
// Copyright (c) 2026 Shuyang Fei. All rights reserved. Not licensed for use, copying or distribution; see LICENSE.
/* engine.js: late game free throws (split from engine.js). */
import { Sim } from './sim';
import { clamp, h2w, hoop } from './core';

// ---------- late game: free throws on your last possession ----------
// Fouled on your team's last possession while still behind, the free throws play out one by one. If making the last one cannot
// tie, the shooter misses it on purpose and his team crashes for the rebound: the make, miss, putback that saves real games.
export var LANE = { d: [[-8, 7], [8, 7], [-8, 13.5], [0, 30], [8, 13.5]], o: [[-8, 10.2], [8, 10.2], [-17, 24], [17, 24]] };
Sim.prototype.startFT = function (H, n, base) {
  var o = this.o, off = this.offTeam, k = 0, j = 0;
  H.tx = h2w(off, 0, 19).x; H.ty = h2w(off, 0, 19).y; H.sp = 0.6;
  this.offs().forEach(function (q) { if (q === H) return; var w = h2w(off, LANE.o[k][0], LANE.o[k][1]); k++; q.tx = w.x; q.ty = w.y; q.sp = 0.6; q.driving = false; q.scrUntil = 0; q.scrPending = false; q.path = null; });
  this.defs().slice().sort(function (a, b) { return b.r.reb - a.r.reb; }).forEach(function (q) { var w = h2w(off, LANE.d[j][0], LANE.d[j][1]); j++; q.tx = w.x; q.ty = w.y; q.sp = 0.6; q.stun = 0; q.mode = null; });
  o.beats = null; o.ho = null; o.opt = null; o.late = null; o.defer = null; H.driving = false; H.lay = false;
  this.ball.fly = null; this.ball.reb = null; this.ball.h = H.i;
  this.ftSeq = { s: H.i, n: n, i: 0, made: 0, base: base || 0, at: this.t + 1.8, lead: this.score[this.defTeam] - this.score[off] };
  if (!this.ftShot) this.ftShot = this.lastShot; // the first trip is the story: kept for the result even if a putback follows
};
Sim.prototype.updFT = function (dt) {
  var F = this.ftSeq, b = this.ball, S = this.P[F.s], off = this.offTeam, hp = hoop(off);
  this.move(dt);
  if (b.fly) { // a free throw in the air
    var u = clamp((this.t - b.fly.t0) / b.fly.dur, 0, 1); b.x = b.fly.fx + (b.fly.tx - b.fly.fx) * u; b.y = b.fly.fy + (b.fly.ty - b.fly.fy) * u; b.z = Math.sin(u * Math.PI) * 8 + u * 3;
    if (u < 1) return;
    var fl = b.fly; b.fly = null;
    if (fl.make) { this.score[off]++; this.box[S.i][0]++; F.made++; this.st.ftm++; this.ev(S.name + ' makes free throw ' + F.i + ' of ' + F.n + '.', 'score'); }
    else if (fl.on) { // missed on purpose: a live ball
      this.ev(S.name + ' misses the last one on purpose. Live ball!', 'miss');
      this.ftSeq = null; this.lastShot.ftm = F.made; this.lastShot.tank = true;
      var ang = Math.PI / 2 + (this.rand() - 0.5) * 2.2, rr = 3 + this.rand() * 4;
      b.h = -1; b.reb = { at: this.t + 0.6, t0: this.t, fx: hp.x, fy: hp.y, x: clamp(hp.x + Math.cos(ang) * rr, 2, 48), y: hp.y + Math.sin(ang) * rr * (off === 0 ? -1 : 1), z0: 10 }; b.x = hp.x; b.y = hp.y; b.z = 10; // off the rim from the rim (not from where the ball was a step ago)
      this.lateOreb = true; this.o.sel = F.lead - F.made >= 3 ? 'three' : 'bal'; this.o.nCrash = 4; for (var c = 0; c < 5; c++) this.o.crash[c] = this.op(c) !== S;
      var R = b.reb; this.P.forEach(function (q) { if (q !== S) { q.tx = q.tx + (R.x - q.tx) * 0.6; q.ty = q.ty + (R.y - q.ty) * 0.6; q.sp = 1; } });
      return;
    } else this.ev(S.name + ' misses free throw ' + F.i + ' of ' + F.n + '.', 'miss');
    F.at = this.t + 0.7;
    if (F.i >= F.n) { this.ftSeq = null; this.lastShot.ftm = F.made; this.finish('ft', F.base + F.made, true); }
    return;
  }
  b.h = S.i; b.x = S.x; b.y = S.y; b.z = 0;
  if (this.t < F.at) return;
  F.i++; this.st.fts++;
  var behind = F.lead - F.made, last = F.i === F.n, tank = last && behind - 1 >= 1 && behind <= 3; // making it cannot tie: miss it and hope for the rebound
  b.fly = { type: 'ft', fx: S.x, fy: S.y, tx: hp.x, ty: hp.y, t0: this.t, dur: 0.75, make: !tank && this.rand() < S.r.ft, on: tank };
};
