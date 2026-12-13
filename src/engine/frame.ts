// @ts-nocheck
// Copyright (c) 2026 Shuyang Fei. All rights reserved. Not licensed for use, copying or distribution; see LICENSE.
/* engine.js: the compact frame (split from engine.js). */
import { Sim } from './sim';

// compact state for drawing and for sending to the other phone
Sim.prototype.frame = function () {
  var a = [Math.round(this.sc * 10), Math.round(this.ball.x * 10), Math.round(this.ball.y * 10), Math.round(this.ball.z * 10), this.ball.h], t = this.t;
  for (var i = 0; i < 10; i++) { var p = this.P[i]; a.push(Math.round(p.x * 10), Math.round(p.y * 10), (p.scrUntil > t ? 1 : 0) + (p.stun > 0 ? 2 : 0)); }
  for (var j = 0; j < 5; j++) a.push(this.d && this.d.style !== 'zone' ? this.d.assign[j] : -1);
  a.push(this.offTeam);
  var o = this.o, ph = !o ? 0 : o.phase === 'adv' ? 0 : o.phase === 'reset' ? 1 : (o.beats && !o.gen) ? 2 : 3;
  a.push(o && (ph === 1 || ph === 2) ? o.pi : -1, o && ph === 2 ? o.bi : 0, ph);
  var tg = (this.tags || []).filter(function (q) { return t - q.t < 1.4; });
  for (var k = 0; k < 3; k++) { var q = tg[k]; a.push(q ? q.c : 0, q ? q.i : 0, q ? Math.round((t - q.t) * 10) : 0); }
  a.push(Math.round(t * 100)); // slot 53: replaced by the host's own clock before sending
  var sf = this.ball.fly && this.ball.fly.type === 'shot' && this.lastShot ? this.lastShot : null; a.push(sf ? sf.i : -1, sf ? Math.round(sf.pm * 100) : 0, sf && sf.d1 < 6 ? sf.byI : -1, sf ? Math.round(Math.min(9.9, sf.d1) * 10) : 0, sf && this.ball.fly.blocked ? 1 : 0); // a shot in the air: who took it and how good the look was
  return a;
};
