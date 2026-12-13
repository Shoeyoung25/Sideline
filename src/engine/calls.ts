// @ts-nocheck
// Copyright (c) 2026 Shuyang Fei. All rights reserved. Not licensed for use, copying or distribution; see LICENSE.
/* engine.js: live calls (split from engine.js). */
import { Sim } from './sim';
import { clamp, h2w, pd, w2h } from './core';

// ---------- live calls ----------
Sim.prototype.call = function (team, c) {
  if (this.done || !this.o) return false;
  var o = this.o, d = this.d, t = this.t, H = this.holder(), off = this.offTeam;
  if (team === off) {
    if (c.k === 'off') { o.plays = []; o.free = true; o.pendingRead = false; if (o.phase === 'reset') o.phase = 'run'; if (o.beats && !o.gen) { o.beats = null; o.think = 0.2; } o.ho = null; o.opt = null; this.ev('Play called off. Freelance.', 'call'); return true; }
    if (c.k === 'pnr') { if (c.a === c.b || c.a == null || c.b == null) return false; if (o.phase === 'adv') { o.plays = []; } if (o.phase === 'reset') o.phase = 'run'; o.liveQ = { a: c.a, b: c.b }; if (o.beats && !this.ball.fly) { o.beats = null; o.ho = null; o.opt = null; } this.tag(13, this.op(c.b)); this.ev('Coach calls a pick and roll: ' + this.op(c.a).name + ' and ' + this.op(c.b).name + '.', 'call'); return true; }
    if (c.k === 'cut') { var p = this.op(c.s); if (!p || p === H) return false; var hh = w2h(off, p.x, p.y), w = h2w(off, hh.hx > 0 ? 2.5 : -2.5, 7); p.tx = w.x; p.ty = w.y; p.sp = 1; p.scrUntil = 0; p.scrPending = false; if (!o.beats) o.think = Math.max(o.think, 0.55); this.tag(9, p); this.ev(p.name + ' cuts to the rim.', 'call'); return true; }
    return false;
  }
  if (c.k === 'match') { var k = d.assign.indexOf(c.o); if (k < 0 || c.d == null) return false; d.assign[k] = d.assign[c.d]; d.assign[c.d] = c.o; this.tag(2, this.dp(c.d)); this.ev(this.dp(c.d).name + ' switches onto ' + this.op(c.o).name + '.', 'call'); return true; }
  if (c.k === 'scheme') { var al = d.alts[c.i]; if (!al) return false; this.setScheme(al); d.shown = d.style; this.ev('Coach changes the defense: ' + (al.name || d.style) + '.', 'call'); return true; }
  if (c.k === 'double') { d.dbl = { o: c.o, until: t + 6 }; d.dblBy = -1; this.ev('Defense sends a double at ' + this.op(c.o).name + '.', 'call'); return true; }
  if (c.k === 'contest') { d.contest[c.d] = t + 3.5; this.tag(10, this.dp(c.d)); this.ev(this.dp(c.d).name + ' crowds his man.', 'call'); return true; }
  if (c.k === 'move') { d.mv[c.d] = { x: clamp(c.x, 1, 49), y: clamp(c.y, 1, 93), until: t + 3.5 }; return true; }
  if (c.k === 'watch') { d.watch[c.d] = { o: c.o, until: t + 5 }; this.tag(11, this.dp(c.d)); this.ev(this.dp(c.d).name + ' shades toward ' + this.op(c.o).name + '.', 'call'); return true; }
  if (c.k === 'steal') {
    var D = this.dp(c.d); if (!D) return false;
    if (H && !this.ball.fly && pd(D, H) < 6) {
      var ps = clamp(0.11 + (D.r.stl - H.r.hnd) / 200 + (H.driving ? 0.03 : 0), 0.03, 0.32);
      if (this.rand() < ps) { this.loseBall(D.name + ' goes for the steal and gets it!', D, 'Steal', 0, 0, 0.24); }
      else if (this.rand() < 0.15) { var made = 0; for (var q = 0; q < 2; q++) if (this.rand() < H.r.ft) made++; this.score[off] += made; this.st.fts += 2; this.st.ftm += made; this.ev(D.name + ' reaches in. Foul. ' + H.name + ' makes ' + made + ' of 2.', made ? 'score' : 'miss'); this.finish('ft', made, true); }
      else { D.stun = 1.0; this.ev(D.name + ' gambles for the steal and misses.', 'call'); }
    } else { d.gamble[c.d] = t + 2.5; this.tag(12, D); this.ev(D.name + ' jumps the passing lane.', 'call'); }
    return true;
  }
  return false;
};
