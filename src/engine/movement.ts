// @ts-nocheck
/* engine.js: movement and the ball (split from engine.js). */
import { Sim } from './sim';
import { clamp, dist, hoop, pd, segDist } from './core';
import { arcZ } from './physics/flight';
import { E } from './core';

// ---------- movement and ball ----------
Sim.prototype.move = function (dt) {
  var t = this.t, H = this.holder(), hedged = false, self = this;
  if (H && this.d) this.defs().forEach(function (q) { if (q.mode === 'hedge' && q.modeUntil > t && pd(q, H) < 3.6) hedged = true; });
  for (var i = 0; i < 10; i++) {
    var p = this.P[i], v = (10 + p.r.spd / 99 * 6) * p.sp;
    if (p.spr) { if (!this.d || !this.d.trans && dist(p.x, p.y, p.tx, p.ty) < 5) p.spr = false; else v = Math.max(v, E.V2.SPR0 + p.r.spd / 99 * E.V2.SPRK) * (p === H ? E.V2.DRIBV : 1); } // the man dribbling it up is a step slower than the men running the lanes // V2: the sprint gear, only in the open floor (top speeds about 18 to 24 ft/s)
    if (p.cgo && this.rv) v = Math.max(v, (E.V2.CLV0 + p.r.spd / 99 * E.V2.CLVK) * p.sp); // V2: a closeout is a sprint (about 16 to 19 ft/s), not the half-court shuffle
    if (p.stun > 0) { p.stun -= dt; v *= 0.2; }
    if (p === H && hedged) v *= 0.45;
    if (p.scrUntil > t) v = 0;
    var gx = p.tx, gy = p.ty;
    if (p.path) { // follow a drawn curve: waypoints first, then the end point
      if (p.path.ex !== p.tx || p.path.ey !== p.ty) p.path = null;
      else { while (p.path.pts.length && dist(p.x, p.y, p.path.pts[0][0], p.path.pts[0][1]) < 1.2) p.path.pts.shift(); if (p.path.pts.length) { gx = p.path.pts[0][0]; gy = p.path.pts[0][1]; } else p.path = null; }
    }
    if (this.d && p.team === this.defTeam && p.stun <= 0) { // a set screen is a body: go around it, and lose a step doing it
      for (var si = 0; si < 5; si++) {
        var S = this.op(si); if (!(S.scrUntil > t)) continue;
        var sx = S.x - p.x, sy = S.y - p.y, sl = Math.sqrt(sx * sx + sy * sy); if (sl > 6.5 || sl < 0.01) continue;
        var px = gx - p.x, py = gy - p.y, pl = Math.sqrt(px * px + py * py); if (pl < 2.5 || sx * px + sy * py <= 0) continue;
        if (segDist(S.x, S.y, p.x, p.y, gx, gy) > 2.5) continue;
        var cr = px * sy - py * sx, nx2 = (cr > 0 ? py : -py) / pl, ny2 = (cr > 0 ? -px : px) / pl;
        var man = this.op(this.d.assign[p.slot]), prs = man ? (this.d.ppRule[man.slot] || this.d.pp[man.slot] || this.d.press) : 'normal', hpS = hoop(this.offTeam);
        var told = !!this.spotFor(p, S.x, S.y, 'screen', 8), over = told || prs === 'tight' || prs === 'deny' || (prs !== 'sag' && man && man.r.three >= 82), c1x = S.x + nx2 * 3.2, c1y = S.y + ny2 * 3.2, c2x = S.x - nx2 * 3.2, c2y = S.y - ny2 * 3.2;
        var c1Under = dist(c1x, c1y, hpS.x, hpS.y) < dist(c2x, c2y, hpS.x, hpS.y), useC1 = over ? !c1Under : c1Under;
        gx = useC1 ? c1x : c2x; gy = useC1 ? c1y : c2y; v *= told ? 0.9 : over ? 0.74 : 0.86; break;
      }
    }
    var dx = gx - p.x, dy = gy - p.y, l0 = Math.sqrt(dx * dx + dy * dy), ox = p.x, oy = p.y;
    var lf = dist(p.x, p.y, p.tx, p.ty), want = l0 > 0.05 ? Math.min(v, Math.max(2.5, lf * 7)) : 0, ka = 1 - Math.exp(-dt / ((p.team === this.offTeam ? 0.11 : 0.09) * clamp(1.25 - p.r.spd / 250 + ((p.r.wgt || 215) - 215) / 1200, 0.75, 1.35)));
    var cs0 = Math.sqrt((p.cvx || 0) * (p.cvx || 0) + (p.cvy || 0) * (p.cvy || 0));
    if (cs0 > 6 && l0 > 0.05 && ((p.cvx * dx + p.cvy * dy) / (cs0 * l0)) < -0.2) want *= 0.5; // reversing at speed: he has to plant and stop before he can go the other way
    var wx = l0 > 0.05 ? dx / l0 * want : 0, wy = l0 > 0.05 ? dy / l0 * want : 0;
    p.cvx = (p.cvx || 0) + (wx - (p.cvx || 0)) * ka; p.cvy = (p.cvy || 0) + (wy - (p.cvy || 0)) * ka;
    var stp = Math.sqrt(p.cvx * p.cvx + p.cvy * p.cvy) * dt;
    if (l0 <= 0.05 || v === 0) { p.cvx *= 0.6; p.cvy *= 0.6; }
    else if (stp >= l0) { p.x = gx; p.y = gy; }
    else { p.x += p.cvx * dt; p.y += p.cvy * dt; }
    var l = dist(p.x, p.y, p.tx, p.ty);
    p.x = clamp(p.x, 0.8, 49.2); p.y = clamp(p.y, 0.8, 93.2);
    p.ox = ox; p.oy = oy;
    if (p.scrPending && l < 1) { p.scrPending = false; p.scrUntil = t + 2.6; }
  }
  for (var a2 = 0; a2 < 10; a2++) for (var b2 = a2 + 1; b2 < 10; b2++) { // push overlapping bodies apart; a set screener holds his ground
    var A = this.P[a2], B = this.P[b2], ddx = B.x - A.x, ddy = B.y - A.y, dd = Math.sqrt(ddx * ddx + ddy * ddy);
    if (dd >= 2.1 || dd < 0.001) continue;
    var push = (2.1 - dd) * 0.5, wa = A.scrUntil > t ? 0 : 1, wb = B.scrUntil > t ? 0 : 1; if (wa + wb === 0) continue;
    var mA = (A.r.wgt || 215) * (1 + A.r.str / 200), mB = (B.r.wgt || 215) * (1 + B.r.str / 200), fa = wa * mB, fb = wb * mA, sA = fa / (fa + fb), sB = fb / (fa + fb);
    var ux2 = ddx / dd, uy2 = ddy / dd; A.x -= ux2 * push * 2 * sA; A.y -= uy2 * push * 2 * sA; B.x += ux2 * push * 2 * sB; B.y += uy2 * push * 2 * sB;
  }
  for (i = 0; i < 10; i++) { p = this.P[i]; p.x = clamp(p.x, 0.8, 49.2); p.y = clamp(p.y, 0.8, 93.2); p.vx = (p.x - p.ox) / dt; p.vy = (p.y - p.oy) / dt; }
};

Sim.prototype.updBall = function () {
  var b = this.ball, f = b.fly, t = this.t;
  if (f) {
    var u = clamp((t - f.t0) / f.dur, 0, 1);
    if (f.type === 'pass') { var T = this.P[f.to]; f.tx = T.x; f.ty = T.y; }
    if (f.type === 'lost' && f.by >= 0) { f.tx = this.P[f.by].x; f.ty = this.P[f.by].y; }
    b.x = f.fx + (f.tx - f.fx) * u; b.y = f.fy + (f.ty - f.fy) * u; b.z = f.apex ? arcZ(f.z0, 10, f.apex, u) : f.type === 'shot' ? Math.sin(u * Math.PI) * 9 + u * 3 : f.type === 'pass' ? 3 + Math.sin(u * Math.PI) * Math.min(6, dist(f.fx, f.fy, f.tx, f.ty) / 7) : 1;
    if (u >= 1) {
      if (f.type === 'lost') { this.turnover(f.txt, f.by >= 0 ? this.P[f.by] : null, f.label); }
      else if (f.type === 'pass') { b.fly = null; b.h = f.to; b.z = 0; this.P[f.to].dribbled = false; this.P[f.to].catchT = t; if (this.rv) { var Pc = this.P[f.to]; Pc.catchV = Math.sqrt((Pc.vx || 0) * (Pc.vx || 0) + (Pc.vy || 0) * (Pc.vy || 0)); Pc.over = f.over || null; Pc.overT = t; } this.P[f.to].scanAt = t + 0.3; this.o.think = Math.max(this.o.think, 0.28); }
      else {
        var sh = this.P[f.shooter];
        this.hot = this.hot || {};
        if (f.make) {
          this.hot[sh.i] = (this.hot[sh.i] || 0) + 1; if (this.hot[sh.i] >= 2) this.tag(14, sh);
          this.score[this.offTeam] += f.pts; this.box[sh.i][0] += f.pts; this.box[sh.i][3]++; if (this.astBy >= 0) this.box[this.offTeam * 5 + this.astBy][2]++;
          var bn = f.bdg ? this.badgeNote(f.bdg, sh) : '';
          this.ev(sh.name + (f.pts === 3 ? ' hits the three' : f.label === 'dunk' ? ' throws it down' : f.label === 'at the rim' ? ' scores at the rim' : f.label === 'in the paint' ? ' scores in the paint' : ' hits the jumper') + (f.open ? ', wide open.' : f.over ? (f.over.charAt(0) === '>' ? ', right through ' + f.over.slice(1) + '.' : ' over the smaller ' + f.over + '.') : '.') + bn, 'score');
          this.finish('make', f.pts, true);
        } else {
          this.hot[sh.i] = 0;
          this.ev((f.blocked ? f.blocked + ' blocks ' + sh.name + '!' : sh.name + ' misses the ' + (f.pts === 3 ? 'three.' : f.label === 'dunk' ? 'dunk.' : f.label === 'jumper' ? 'jumper.' : 'shot ' + f.label + '.')) + (f.bdg ? this.badgeNote(f.bdg, sh) : ''), 'miss');
          // where a miss comes off (SportVU, Goldsberry 2014): longer shots carom longer, but most rebounds land within 8 feet;
          // a miss from the side kicks to the weak side a little more often than not; about one in five is a long rebound, and those stay strong side
          var selfR = this, ox0, oy0, rbx, rby, rz0;
          if (this.rv) { var ml = this.missLanding(f); ox0 = ml.fx; oy0 = ml.fy; rbx = ml.x; rby = ml.y; rz0 = ml.z0; } else { // V2 lands it off the rim it hit; V1 below
          var hpR = hoop(this.offTeam); ox0 = f.blocked ? f.fx + (hpR.x - f.fx) * 0.25 : hpR.x; oy0 = f.blocked ? f.fy + (hpR.y - f.fy) * 0.25 : hpR.y;
          var sDist = dist(f.fx, f.fy, hpR.x, hpR.y), side = (f.fx - hpR.x) / Math.max(1, sDist), long = !f.blocked && this.rand() < (f.pts === 3 ? 0.26 : 0.14);
          var rrR = long ? 9 + this.rand() * 6 : f.blocked ? 3 + this.rand() * 5 : 2.5 + sDist * 0.13 + (this.rand() - 0.5) * 3.5;
          var weak = Math.abs(side) > 0.35 && !long ? (this.rand() < 0.56 ? -1 : 1) : 1, bias = side * weak * (long ? 0.8 : 0.55);
          var angR = Math.PI / 2 + (Math.asin(clamp(bias, -0.95, 0.95)) * -1) + (this.rand() - 0.5) * 1.6; // 90 degrees is straight out from the rim, toward the court
          rbx = clamp(ox0 + Math.cos(angR) * rrR, 2, 48); rby = clamp(oy0 + Math.max(0.6, Math.sin(angR)) * rrR * (this.offTeam === 0 ? -1 : 1) * (f.blocked && this.rand() < 0.3 ? -1 : 1), 1.5, 92.5); rz0 = f.blocked ? 7 : 10; }
          b.fly = null; b.reb = { at: t + 0.72, t0: t, fx: ox0, fy: oy0, x: rbx, y: rby, z0: rz0 }; b.z = b.reb.z0;
          this.P.forEach(function (q) { var isOff = q.team === selfR.offTeam, inIt = isOff ? selfR.o.crash[q.slot] : !selfR.d.leak[q.slot] && !(selfR.d.rbHome && selfR.d.rbHome[q.slot]); if (inIt) { q.tx = q.tx + (rbx - q.tx) * 0.7; q.ty = q.ty + (rby - q.ty) * 0.7; q.sp = 1; } });
        }
      }
    }
    return;
  }
  if (b.reb) { if (b.reb.x != null) { var ur = clamp((t - b.reb.t0) / (b.reb.at - b.reb.t0), 0, 1); b.x = b.reb.fx + (b.reb.x - b.reb.fx) * ur; b.y = b.reb.fy + (b.reb.y - b.reb.fy) * ur; b.z = b.reb.z0 * (1 - ur) * (1 - ur) + Math.sin(ur * Math.PI) * 3.5 + 1; } if (t >= b.reb.at) this.resolveRebound(); return; }
  var H = this.holder();
  if (H) { b.x = H.x; b.y = H.y; b.z = 0; }
};

Sim.prototype.step = function (dt) {
  this.t += dt;
  if (this.ftSeq) { this.updFT(dt); return; }
  if (this.done) { this.move(dt); var H0 = this.holder(); if (H0) { this.ball.x = H0.x; this.ball.y = H0.y; } return; }
  if (!this.ball.reb && !(this.ball.fly && this.ball.fly.type === 'shot')) this.sc -= dt;
  this.updBall();
  if (this.done) return;
  if (this.whistle && this.t >= this.whistle.at) { var wh = this.whistle; this.whistle = null; if (this.offFoul(wh)) return; }
  this.updOffense(dt);
  if (this.done) return;
  var Hw = this.holder(); if (Hw && !this.ball.fly && !this.ball.reb && this.o) this.watchOpen(Hw); // after he has had his look: say why an open man was passed up
  if (!(this.ball.fly && this.ball.fly.type === 'lost')) this.updDefense(dt);
  this.move(dt);
  if (this.sc <= 0 && !this.done && !this.ball.reb && !(this.ball.fly && this.ball.fly.type === 'shot')) this.turnover('Shot clock violation.', null, 'Shot clock');
};
