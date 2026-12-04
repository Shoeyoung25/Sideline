// @ts-nocheck
/* DEFENSE: schemes and rules, help, rotations, zones, doubles, closeouts, and going through screens (split from the engine files by topic, Dec 4 2026; code unchanged). */
import { E, ZONE, clamp, dist, h2w, hoop, pd, segDist, unit, w2h } from '../core';
import { Sim, bg } from '../sim';

// ---------- range ----------
// V2: a man is guarded out to his range: the distance where his open three falls to E.V2.RANGE_P, worked out from the shot model's own
// deep falloff (ai/shots.ts: every foot past 24.5 costs E.DEEP3, a range shooter keeps most of the first 4 feet). A defender picks the
// ball up at 26.5 ft at least and stays within 25 ft of the rim off the ball at least; past that he goes as far as his man's range.
export function rangeOf(M) {
  var g = E.V2.B3 + E.THREE0 + (M.r.three - 80) * 0.006 - E.V2.RANGE_P, s1 = E.DEEP3 * (1 - 0.6 * Math.min(1, bg(M, 'lim')));
  if (g <= 0) return 24.5 + g / E.DEEP3;
  return g <= s1 * 4 ? 24.5 + g / s1 : 28.5 + (g - s1 * 4) / E.DEEP3;
}

// ---------- matching ----------
// The least-cost pairing of items with up to m helpers (m <= 5): cost(k, item) is the price of helper k taking that item (null when
// he cannot reach it), skip(item) the price of leaving it alone. Returns, for each item, its helper's index or -1. Exact: a small
// table over which helpers are already taken, so the answer does not depend on the order the items come in.
export function matchUp(items, m, cost, skip) {
  var n = items.length, M = 1 << m, INF = 1e18, dp = [], ch = [], i, mask, k, c;
  dp.push(new Array(M).fill(INF)); dp[0][0] = 0;
  for (i = 0; i < n; i++) {
    var nx = new Array(M).fill(INF), cc = new Array(M).fill(-2), sk = skip(items[i]), cs = [];
    for (k = 0; k < m; k++) cs.push(cost(k, items[i]));
    for (mask = 0; mask < M; mask++) { var v = dp[i][mask]; if (v >= INF) continue;
      if (v + sk < nx[mask]) { nx[mask] = v + sk; cc[mask] = -1; }
      for (k = 0; k < m; k++) { c = cs[k]; if (c == null || mask & (1 << k)) continue; var to = mask | (1 << k); if (v + c < nx[to]) { nx[to] = v + c; cc[to] = k; } }
    }
    dp.push(nx); ch.push(cc);
  }
  var best = 0, out = new Array(n).fill(-1); for (mask = 1; mask < M; mask++) if (dp[n][mask] < dp[n][best]) best = mask;
  for (i = n - 1; i >= 0; i--) { k = ch[i][best]; if (k >= 0) { out[i] = k; best &= ~(1 << k); } }
  return out;
}

// ---------- defense ----------
// A scheme is man, switch, or a zone. A zone gives each defender a spot and a reach, and any defender can be pulled out to play one man instead.
Sim.prototype.zoneCover = function (p) { // how well the zone's shape covers the spot a shooter is standing on
  var d = this.d, best = 99, j;
  for (j = 0; j < 5; j++) { if (d.zman[j] != null || !d.zspots[j]) continue; var w = h2w(this.offTeam, d.zspots[j][0], d.zspots[j][1]), dd = dist(p.x, p.y, w.x, w.y) - (d.zr[j] - 14) * 0.25; if (dd < best) best = dd; }
  return best <= 7 ? E.ZC : best >= 13 ? 0 : E.ZC * (13 - best) / 6; // inside 7 feet of a zone defender's spot a shooter is covered, past 13 he is in a gap
};
Sim.prototype.setScheme = function (sc, quiet) {
  var d = this.d, self = this, z = sc.zone || {}, hpw = { x: 0, y: 5.25 }, j;
  d.style = sc.style === 'zone' ? 'zone' : sc.style === 'switch' ? 'switch' : 'man';
  d.assign = d.assign0.slice(); d.zspots = {}; d.zr = {}; d.zman = {}; d.zmanOf = {}; d.anchor = -1; d.zPrev = {};
  if (d.style !== 'zone') return;
  for (j = 0; j < 5; j++) {
    var sp = z.spots && z.spots[j] ? z.spots[j] : ZONE[d.zdef.indexOf(j)]; d.zspots[j] = [clamp(+sp[0] || 0, -24, 24), clamp(+sp[1] || 8, 2, 40)];
    d.zr[j] = clamp(z.r && +z.r[j] ? +z.r[j] : 20, 6, 26);
    var m = z.man ? z.man[j] : null; if (m != null && m >= 0 && m < 5 && !d.zmanOf[m]) { d.zman[j] = m; d.zmanOf[m] = 1; var k = d.assign.indexOf(m); if (k >= 0) { d.assign[k] = d.assign[j]; d.assign[j] = m; } }
  }
  var best = 1e9, low = 0; for (j = 0; j < 5; j++) if (d.zman[j] == null) { var dh = dist(d.zspots[j][0], d.zspots[j][1], hpw.x, hpw.y); if (d.zspots[j][1] < 12) low++; if (dh < best) { best = dh; d.anchor = j; } }
  d.zlow = [0.3, 0.45, 0.7, 0.72, 0.8, 0.8][low]; d.zn = low;
};
Sim.prototype.applyRule = function (H) {
  var d = this.d;
  d.deny = {}; d.ppRule = {}; d.ruleSwitch = false; d.ruleDbl = -1;
  for (var dk in d.pp) if (d.pp[dk] === 'deny') d.deny[dk] = true;
  if (H && d.dblOn === H.slot) d.ruleDbl = H.slot;
  if (H && d.spots) for (var ti = 0; ti < d.spots.length; ti++) if (d.spots[ti].k === 'trap' && dist(H.x, H.y, d.spots[ti].x, d.spots[ti].y) < 6.5) d.ruleDbl = H.slot; // the ball walked into a marked trap zone
  for (var ri = 0; ri < d.rules.length; ri++) this.applyOne(H, d.rules[ri]);
};
Sim.prototype.applyOne = function (H, r) {
  var d = this.d, hp = hoop(this.offTeam);
  if (!r) return;
  var cond = false, who = r.wo == null ? null : r.wo;
  if (r.w === 'always') cond = true;
  else if (!H) cond = false;
  else if (who != null && H.slot !== who) cond = false;
  else if (r.w === 'ball') cond = true;
  else if (r.w === 'drive') cond = H.driving && !H.post;
  else if (r.w === 'post') cond = H.post || (pd(H, hp) < 11.5 && !H.driving && H.r.size >= 3);
  else if (r.w === 'screen') cond = this.t - this.o.lastBallScreen < 2.5;
  if (!cond) return;
  var tgt = r.ao != null ? r.ao : (who != null ? who : (H ? H.slot : null));
  if (r.a === 'switch') d.ruleSwitch = true;
  if (tgt == null) return;
  if (r.a === 'double') d.ruleDbl = tgt;
  else if (r.a === 'deny') d.deny[tgt] = true;
  else if (r.a === 'sag' || r.a === 'tight') d.ppRule[tgt] = r.a;
};
Sim.prototype.updDefense = function (dt) {
  if ((this.ball.fly && this.ball.fly.type === 'shot') || this.ball.reb) return;
  if (this.d.trans) { this.updDefTrans(dt); return; } // V2: getting back in transition
  var d = this.d, o = this.o, off = this.offTeam, hp = hoop(off), H = this.holder(), self = this, t = this.t, j;
  var bx = this.ball.x, by = this.ball.y;
  this.applyRule(H);
  var zone = d.style === 'zone', pressing = d.style === 'press' && !o.crossed;
  // double team target
  var dt2 = -1;
  if (H) { if (d.dbl && d.dbl.until > t && d.dbl.o === H.slot) dt2 = H.slot; else if (d.ruleDbl === H.slot) dt2 = H.slot; }
  if (dt2 < 0) d.dblBy = -1;
  else if (d.dblBy < 0 || this.dp(d.dblBy) === this.guardOf(H)) {
    var g0 = this.guardOf(H), bd = 1e9; d.dblBy = -1;
    for (j = 0; j < 5; j++) { var q0 = this.dp(j); if (q0 === g0 || q0.stun > 0) continue; var m0 = zone ? null : this.op(d.assign[j]), dd0 = pd(q0, H) * (m0 ? clamp(m0.r.three / 78, 0.7, 1.35) : 1); if (dd0 < bd) { bd = dd0; d.dblBy = j; } }
    if (d.dblBy >= 0) this.tag(5, this.dp(d.dblBy));
  }
  // help on a drive
  var helper = null;
  var gH0 = H ? this.guardOf(H) : null, loose = H && !H.post && pd(H, hp) < 9.5 && gH0 && (gH0.trailUntil > t || gH0.stun > 0.15 || pd(gH0, hp) > pd(H, hp) + 1); // the ball in the paint with his man behind him: help comes whether or not he is still moving
  if (H && (H.driving || loose) && (d.help === 'help' || zone)) {
    var gH = gH0, hb = 20, u0 = unit(hp.x, hp.y, H.x, H.y), sx = hp.x + u0.x * 4.5, sy = hp.y + u0.y * 4.5;
    var hH = w2h(off, H.x, H.y), dH = pd(H, hp), walled = false;
    for (j = 0; j < 5 && !zone; j++) { var qw = this.dp(j); if (qw === gH || qw.stun > 0.1 || qw.trailUntil > t || !(qw.mode === 'drop' && qw.modeUntil > t)) continue; var dw = pd(qw, hp); if (dw < 10 && dw < dH - 2 && segDist(qw.x, qw.y, H.x, H.y, hp.x, hp.y) < 3.5) walled = true; } /* the big in the drop, already in the lane between the ball and the rim, is the first line: only the weak side low man steps in behind him, never a strong side shooter's man */
    for (j = 0; j < 5; j++) { var q1 = this.dp(j); if (q1 === gH || j === d.dblBy || q1.stun > 0 || (q1.mode && q1.modeUntil > t) || d.roles[j] === 'home' || (!zone && d.deny[d.assign[j]])) continue; if (!zone && d.stayT > t && dH > 12 && this.op(d.assign[j]).r.three >= 72) continue; /* staying home: nobody leaves a shooter to help, until the ball is about to be a layup */ var m1 = zone ? null : this.op(d.assign[j]), d1 = dist(q1.x, q1.y, sx, sy) * (d.roles[j] === 'help' ? 0.55 : 1) * (m1 ? clamp(m1.r.three / 78, 0.75, 1.3) : 1);
      if (m1 && m1.r.three >= 70 && pd(m1, hp) > 20) { var hm = w2h(off, m1.x, m1.y); if (hm.hx * hH.hx > 0 && Math.abs(hm.hx) > 8) { if (walled) continue; d1 *= 2.4; } } if (walled) d1 *= 1.5; /* never help off the strong side shooter, the corner above all: the help comes from the weak side, the low man */
      if (d1 < hb) { hb = d1; helper = q1; } }
  }
  // rotations: when a defender leaves his man (to double, to help on a drive, or to hedge a ball screen), the nearest teammate who
  // can afford to rotates over: to the rim to tag a roller or cutter, or halfway to an open shooter. Defensive IQ decides how soon.
  if (helper) d.lastHelp = { s: helper.slot, t: t };
  var rot = {}, abd = [], Hr = H || (this.ball.fly && this.ball.fly.type === 'pass' ? this.P[this.ball.fly.to] : null); // while a pass is in the air the rotations hold: the tag stays on the roller the ball is thrown to
  if (Hr && !zone && !pressing && d.help === 'help') {
    if (dt2 >= 0 && d.dblBy >= 0) abd.push([this.op(d.assign[d.dblBy]), d.dblBy]);
    if (helper) abd.push([this.op(d.assign[helper.slot]), helper.slot]);
    for (j = 0; j < 5; j++) { var Dh = this.dp(j); if (Dh.mode === 'hedge' && Dh.modeUntil > t) abd.push([this.op(d.assign[j]), j]); }
    if (abd.length < 2 && E.LOWMAN) for (j = 0; j < 5; j++) { var Mc = this.op(j), Gc = this.guardOf(Mc); if ((Mc === Hr && pd(Mc, hp) > 9) || !Gc || pd(Mc, hp) > 12 || abd.some(function (x) { return x[0] === Mc; })) continue; var vin = (Mc.vx * (hp.x - Mc.x) + Mc.vy * (hp.y - Mc.y)) / (pd(Mc, hp) || 1); if ((Gc.reactUntil > t || Gc.stun > 0.15 || Gc.trailUntil > t || pd(Gc, Mc) > 5 || pd(Gc, hp) > pd(Mc, hp) + 1.5) && (vin > 4 || pd(Mc, hp) < 7)) abd.push([Mc, Gc.slot]); } // a cutter or roller who lost his man on the way to the rim: the low man steps in to tag him (and leaves his own man in the corner)
    d.abT = d.abT || {}; d.abL = d.abL || {}; var nowAb = {}, used = {}, gB = this.guardOf(Hr); if (gB) used[gB.slot] = 1; abd.forEach(function (x) { used[x[1]] = 1; });
    abd.slice(0, 2).forEach(function (x) {
      var A = x[0], Gx = self.dp(x[1]); if (!A || (A === Hr && pd(A, hp) > 9) || (pd(Gx, A) < 6 && pd(Gx, hp) < pd(A, hp) + 1)) return; /* his own man is back: between him and the rim, not trailing him in */ nowAb[A.slot] = 1; if (d.abT[A.slot] == null) d.abT[A.slot] = t; d.abL[A.slot] = t;
      var nearRim = pd(A, hp) < 11, R = null, rb = 1e9;
      for (var jr = 0; jr < 5; jr++) { if (used[jr] || d.deny[d.assign[jr]] || d.roles[jr] === 'home') continue; var Dr = self.dp(jr), Mr = self.op(d.assign[jr]); if (Mr === Hr || Dr.stun > 0.2 || Dr.trailUntil > t || (Dr.mode && Dr.modeUntil > t)) continue; /* busy defenders (beaten, trailing, in a show) cannot rotate */ var sc = pd(Dr, A) * clamp(Mr.r.three / 78, 0.7, 1.3) * (pd(Mr, Hr) < 12 ? 1.6 : 1); if (nearRim && Mr.r.three >= 70 && pd(Mr, hp) > 20) { var hr0 = w2h(off, Mr.x, Mr.y), hb0 = w2h(off, Hr.x, Hr.y); if (hr0.hx * hb0.hx > 0 && Math.abs(hr0.hx) > 8) sc *= 2.4; } /* the tag on the roller comes from the weak side: the strong side corner stays home */ if (sc < rb) { rb = sc; R = Dr; } }
      var lh = d.lastHelp && t - d.lastHelp.t < 1 && !used[d.lastHelp.s] && nearRim ? self.dp(d.lastHelp.s) : null; if (lh && (lh.stun > 0.2 || pd(lh, A) > 7 || self.op(d.assign[lh.slot]) === Hr)) lh = null; if (lh) R = lh; /* the man who just helped on the drive is already in the paint: he stays on the roller the ball goes to */
      if (!R) return; used[R.slot] = 1;
      var go = R === lh ? 1 : clamp((t - d.abT[A.slot] - (0.12 + (99 - R.r.diq) / 99 * 0.55) * (1 - 0.6 * self.famQ(R))) / 0.35, 0, 1); if (!go) return; // a defense that knows what is coming rotates sooner
      var Mr2 = self.op(d.assign[R.slot]), rx, ry, w;
      if (nearRim) { var ua = unit(A.x, A.y, hp.x, hp.y); rx = A.x + ua.x * 2; ry = A.y + ua.y * 2; w = clamp(0.75 + (R.r.diq - 70) * 0.008, 0.6, 0.9); } // tag the roller or cutter: all the way in, a body on him, then back out
      else { var sw = clamp(0.5 + (A.r.three - Mr2.r.three) / 60, 0.3, 0.7); rx = Mr2.x + (A.x - Mr2.x) * sw; ry = Mr2.y + (A.y - Mr2.y) * sw; w = clamp(0.25 + (R.r.diq - 70) * 0.01, 0.1, 0.5); } // the X-out: split the two men, leaning to the better shooter
      rot[R.slot] = { x: rx, y: ry, w: w * go };
    });
    for (var ka in d.abT) if (!nowAb[ka] && !(t - (d.abL[ka] || -9) < 0.6)) delete d.abT[ka]; /* a man who is loose for a beat, then loose again (the show ends as he rolls), is the same rotation: the tag does not start over */
  } else if (d.abT) d.abT = {};
  // matchup zone: attackers nearest the ball get the nearest free perimeter defender, the biggest man stays home
  var zBall = -1, zMan = {};
  if (zone) {
    var zw = {}; [0, 1, 2, 3, 4].forEach(function (jj) { zw[jj] = h2w(off, d.zspots[jj][0], d.zspots[jj][1]); });
    var free = [0, 1, 2, 3, 4].filter(function (jj) { return jj !== d.anchor && d.zman[jj] == null && self.dp(jj).stun <= 0; });
    var zH = H || (this.rv && this.ball.fly && this.ball.fly.type === 'pass' ? this.P[this.ball.fly.to] : null); /* V2: a zone closes out on the flight of the pass: the man it is thrown to is the ball already */
    var atk = this.offs().filter(function (q) { return pd(q, hp) > 9 && pd(q, hp) < 34 && !d.zmanOf[q.slot]; }).sort(function (a, b) { return (a === zH ? -1 : dist(a.x, a.y, bx, by)) - (b === zH ? -1 : dist(b.x, b.y, bx, by)); });
    if (this.rv) { /* V2: one matching step. Every free zone man and every attacker in reach are paired at once, for the least total
      ground to cover (the ball counts double, so it is always picked up first), and changing a pairing costs E.V2.ZSW feet: a zone
      man keeps the attacker he has until another pairing is clearly better, instead of everyone swapping men after each pass */
      var zp0 = d.zPrev || {}, zc = function (k, q) { var D0 = self.dp(free[k]); if (dist(zw[free[k]].x, zw[free[k]].y, q.x, q.y) > d.zr[free[k]]) return null; return pd(D0, q) * (q === zH ? 2 : 1) + (zp0[free[k]] === q.slot ? 0 : E.V2.ZSW); };
      var mt = matchUp(atk, free.length, zc, function (q) { return q === zH ? 400 : 200; }); d.zPrev = {};
      atk.forEach(function (q, ai) { var k = mt[ai]; if (k < 0) return; var jj2 = free[k]; d.zPrev[jj2] = q.slot; if (q === zH) zBall = jj2; else zMan[jj2] = q; });
    } else
    atk.forEach(function (q) {
      if (!free.length) return;
      var bi2 = 0, bd2 = 1e9; free.forEach(function (jj, k2) { var dd2 = pd(self.dp(jj), q) + (dist(zw[jj].x, zw[jj].y, q.x, q.y) > d.zr[jj] ? 1000 : 0); if (dd2 < bd2) { bd2 = dd2; bi2 = k2; } });
      if (bd2 >= 1000) return; // nobody's zone reaches him: he is left alone
      var jj2 = free.splice(bi2, 1)[0];
      if (q === zH) zBall = jj2; else zMan[jj2] = q;
    });
  }
  // a pointed spot nobody's man is in yet: the nearest off-ball defender who took the pointer in shades toward it (help camped in the
  // dunker spot, a man sitting in the lane a pass must cross). His own man gets a little more room: that is the price of a pointer
  var shade = {}; if (d.spots && d.spots.length && !zone && H) d.spots.forEach(function (z) {
    if (z.k === 'screen') return; var bj = -1, bd2 = 17; for (var jj = 0; jj < 5; jj++) { var Dq = self.dp(jj), Mq = self.op(d.assign[jj]); if (!Mq || Mq === H || Dq.stun > 0.2 || !self.heeds(Dq) || dist(Mq.x, Mq.y, z.x, z.y) < 7 || shade[jj]) continue; var dq = dist(Dq.x, Dq.y, z.x, z.y); if (dq < bd2) { bd2 = dq; bj = jj; } }
    if (bj >= 0) shade[bj] = z; });
  for (j = 0; j < 5; j++) {
    var D = this.dp(j), tx, ty, u, r;
    if (D.reactUntil > t) continue; // caught flat-footed by a cut: he has not moved yet
    if (d.mv[j] && d.mv[j].until > t) { tx = d.mv[j].x; ty = d.mv[j].y; }
    else if (D.trailUntil > t && H && !zone && this.op(d.assign[j]) === H) { u = unit(H.x, H.y, hp.x, hp.y); tx = H.x - u.x * 2.4 - u.y * 1.2; ty = H.y - u.y * 2.4 + u.x * 1.2; }
    else if (D.mode && D.modeUntil > t && H) {
      if (D.mode === 'drop') { u = unit(hp.x, hp.y, bx, by); var dl = clamp(u.l * 0.36, 6.5, 9.5); tx = hp.x + u.x * dl; ty = hp.y + u.y * dl; var Rm = this.op(d.assign[j]); if (Rm && Rm !== H && pd(Rm, hp) < dl + 3) { var ur = unit(hp.x, hp.y, Rm.x, Rm.y), rr = Math.max(3, ur.l - 2.2); tx = (tx + hp.x + ur.x * rr) / 2; ty = (ty + hp.y + ur.y * rr) / 2; } } // in the drop: back toward the rim, between the ball and the roller, about at the level of the free throw line
      else if (D.mode === 'stay') { var Ms = this.op(d.assign[j]); u = unit(Ms.x, Ms.y, hp.x, hp.y); tx = Ms.x + u.x * 1.6; ty = Ms.y + u.y * 1.6; } // staying home: attached to the screener, between him and the rim, wherever he rolls or pops
      else { u = unit(H.x, H.y, hp.x, hp.y); tx = H.x + u.x * 2.2; ty = H.y + u.y * 2.2; }
    }
    else if (dt2 >= 0 && d.dblBy === j) { var X = this.op(dt2); u = unit(X.x, X.y, hp.x, hp.y); tx = X.x + u.x * 1.8 - u.y * 1.6; ty = X.y + u.y * 1.8 + u.x * 1.6; }
    else if (helper === D) { u = unit(hp.x, hp.y, H.x, H.y); tx = hp.x + u.x * 4.5; ty = hp.y + u.y * 4.5; }
    else if (zone && d.zman[j] == null) {
      if (zBall === j) { u = unit(zH.x, zH.y, hp.x, hp.y); tx = zH.x + u.x * 3.2; ty = zH.y + u.y * 3.2; }
      else {
        var zp = h2w(off, d.zspots[j][0], d.zspots[j][1]); if (d.anySp) { var zq = this.spotFor(D, zp.x, zp.y, 'deny', 11) || this.spotFor(D, zp.x, zp.y, 'steal', 11); if (zq) zp = { x: zp.x + (zq.x - zp.x) * 0.45, y: zp.y + (zq.y - zp.y) * 0.45 }; } // a zone man leans toward the spot his coach pointed to
        tx = zp.x + (bx - zp.x) * 0.3; ty = zp.y + (by - zp.y) * 0.3;
        var zn = zMan[j];
        if (j === d.anchor && !zn) { var zin = null, zid2 = 10.5; self.offs().forEach(function (q) { var dq = pd(q, hp) - (q === H ? 4 : 0); if (pd(q, hp) < 10.5 && dq < zid2 && !d.zmanOf[q.slot]) { zid2 = dq; zin = q; } }); if (zin) { var ua = unit(zin.x, zin.y, hp.x, hp.y); tx = zin.x + ua.x * 2.2; ty = zin.y + ua.y * 2.2; } }
        if (zn) { var uz = unit(zn.x, zn.y, hp.x, hp.y), sh2 = j === d.anchor ? 0.2 : 0.92; tx += (zn.x + uz.x * 2.9 - tx) * sh2; ty += (zn.y + uz.y * 2.9 - ty) * sh2; }
      }
    } else {
      var M = this.op(d.assign[j]), pr = d.ppRule[M.slot] || d.pp[M.slot] || d.press;
      if (d.contest[j] > t) pr = 'contest';
      var Mv = M; if (false && M !== H && M.slot === o.inb && !o.inbDone && o.setup && o.setup[M.slot]) { var sw = h2w(off, o.setup[M.slot][0], o.setup[M.slot][1]); if (pd(M, sw) > 1.5) Mv = sw; else if (o.inbPassed) o.inbDone = true; } // V2: the inbounder walks to his spot after the inbound: his man waits goal side of the spot, not above him on the way
      u = unit(hp.x, hp.y, Mv.x, Mv.y); var dm = u.l;
      var spP = d.lock && d.lock[j] > t && !pressing ? 'lock' : d.anySp && !pressing ? (this.spotFor(D, M.tx, M.ty, 'deny', 7) || this.spotFor(D, M.x, M.y, 'deny', 7) ? 'deny' : this.spotFor(D, M.tx, M.ty, 'steal', 7) ? 'steal' : null) : null; // a pointer he took in: his man is in (or headed for) that spot
      if (H === M) {
        var dOn = pr === 'sag' ? 4.3 : pr === 'tight' || spP === 'deny' || spP === 'lock' ? 1.9 : pr === 'contest' ? 1.4 : 3.2 + clamp((76 - M.r.three) / 16, -0.5, 1.1);
        if (this.rv && !M.dribbled && pr !== 'tight' && pr !== 'contest' && !spP && t - (M.catchT || -9) < 1.1 && t - (M.offScrT || -9) > 2) dOn += E.V2.CLGAP; // V2: a closeout on a catch arrives under control, a long arm away, so a shot fake does not send him flying (a man chasing a shooter off a screen stays on his hip instead)
        r = dm - dOn; if (!pressing) r = Math.min(r, this.rv ? Math.max(26.5, rangeOf(M)) : 26.5); r = Math.max(r, 1.5); /* V2: a deep shooter (Curry, Brunson) is picked up out to his range, so a deep pull-up is not a free look */
        tx = hp.x + u.x * r; ty = hp.y + u.y * r;
      } else {
        var dOff = pr === 'sag' ? 3.6 : pr === 'tight' ? 2.2 : pr === 'contest' ? 1.6 : 3.4 + clamp((78 - M.r.three) / 14, -0.8, 1.4);
        r = Math.max(1.5, Math.min(dm - dOff, pressing ? 999 : this.rv ? Math.max(25, rangeOf(M)) : 25)); /* V2: off the ball too, a man is guarded out to his range */
        var bxp = hp.x + u.x * r, byp = hp.y + u.y * r;
        var pT = this.rv && this.ball.fly && this.ball.fly.type === 'pass' && this.ball.fly.to === M.i; // V2: the ball is in the air to his man
        var mb = dist(M.x, M.y, bx, by), hf = (d.roles[j] === 'home' ? 0.04 : d.roles[j] === 'help' ? 0.55 : d.help === 'help' ? 0.62 : 0.1) * clamp(mb / 22, 0.2, 1.3) * (pr === 'tight' || pr === 'contest' ? 0.5 : 1) * clamp(1.75 - M.r.three / 66, 0.3, 1.1);
        var inb = this.rv && !pressing && M.slot === o.handler && (!o.inbPassed || t < (o.inbT1 || 0)); // V2: the half-court inbound cannot be stolen, so nobody stands in its line: his man takes him goal side
        if (this.rv && hf > 0 && E.V2.CORNER_H) { var hc = w2h(off, M.x, M.y), cz = clamp((Math.abs(hc.hx) - 17) / 3, 0, 1) * clamp((17 - hc.hy) / 3, 0, 1); hf *= 1 - E.V2.CORNER_H * cz * clamp((M.r.three - 60) / 25, 0, 1); } /* V2: the corner three is the shortest three and the one the help leaves open: the man guarding a corner shooter helps less, the better the shooter (no help off a 85+ corner shooter beyond 1 - CORNER_H) */
        if (pressing || d.deny[M.slot] || spP || inb) hf = 0;
        var ub = unit(hp.x, hp.y, bx, by), hx = hp.x + ub.x * 6, hy = hp.y + ub.y * 6;
        tx = bxp + (hx - bxp) * hf; ty = byp + (hy - byp) * hf;
        if ((d.deny[M.slot] || d.gamble[j] > t || spP) && !pressing && !inb) { var um = unit(M.x, M.y, bx, by), lean = spP === 'steal' ? 3.6 : spP === 'lock' ? 2.0 : 2.6; tx = M.x + um.x * lean + (-u.x) * 0.8; ty = M.y + um.y * lean + (-u.y) * 0.8; } // denying: between him and the ball (sitting on a pointed pass: a step farther into the lane)
        if (shade[j] && !spP) { var wz = shade[j].k === 'steal' ? 0.4 : 0.5; tx += (shade[j].x - tx) * wz; ty += (shade[j].y - ty) * wz; }
        if (d.watch[j] && d.watch[j].until > t) { var W = this.op(d.watch[j].o), uw = unit(W.x, W.y, hp.x, hp.y); tx = (tx + W.x + uw.x * 3) / 2; ty = (ty + W.y + uw.y * 3) / 2; }
        if (rot[j]) { tx += (rot[j].x - tx) * rot[j].w; ty += (rot[j].y - ty) * rot[j].w; }
        if (pT && !d.deny[M.slot] && !spP) { var fz = this.ball.fly, lx = M.x - fz.fx, ly = M.y - fz.fy, ll = Math.sqrt(lx * lx + ly * ly) || 1, ox = tx - fz.fx, oy = ty - fz.fy, along = (ox * lx + oy * ly) / ll, perp = (ox * ly - oy * lx) / ll; // he does not walk into its line on his way: he steps round it, on whichever side he already is
          if (along > 0 && along < ll + 1 && Math.abs(perp) < 1.6) { var sg = perp >= 0 ? 1 : -1, push = sg * 1.6 - perp; tx += ly / ll * push; ty -= lx / ll * push; } }
      }
    }
    var tau = 0.12 + (99 - D.r.diq) / 99 * 0.3;
    if (this.rv) { D.cgo = false; var Bm = H || (this.ball.fly && this.ball.fly.type === 'pass' ? this.P[this.ball.fly.to] : null); /* V2 closeout: the man he has (or the zone spot he owns) has the ball or is about to catch it out on the floor. He reads it sooner and sprints, then chops his feet (move) */
      if (Bm && pd(Bm, hp) > 15 && !Bm.driving && !(D.trailUntil > t) && !(D.mode && D.modeUntil > t) && D !== helper && j !== d.dblBy && (zone ? zBall === j : E.V2.CLMAN && this.op(d.assign[j]) === Bm) && dist(D.x, D.y, tx, ty) > 4) { tau *= E.V2.CLTAU; D.cgo = true; } }
    var k = 1 - Math.exp(-dt / tau);
    D.tx += (clamp(tx, 1, 49) - D.tx) * k; D.ty += (clamp(ty, 1, 93) - D.ty) * k; D.sp = 0.97;
  }
  this.screens(H, zone);
};
// Ball-screen coverages as data: how long the ball's man is held up (stun, s), what the screener's man does (big: drop, hedge or
// stay, for bigT s), a trap's double (dbl s), ice (the ball's man sits on the screen side for ice s), the ball's man trailing over
// the top (trail s), and "nobody leaves his man" (stayT s). v2: V2 engine only. fight: going over a screen with no call.
export var SCREEN_COVER = {
  drop: { stun: 0.3, big: 'drop', bigT: 2.4 },
  hedge: { stun: 0.25, big: 'hedge', bigT: 0.9 },
  trap: { stun: 0.2, dbl: 2.6 },
  ice: { v2: true, stun: function () { return E.V2.ICE_STUN; }, ice: 1.5, big: 'drop', bigT: 1.8 }, // the ball's man sits on the screen side and pushes him to the sideline, the big drops to meet him there: no middle pick and roll, the sideline drive and the skip are open
  level: { v2: true, stun: 0.22, big: 'hedge', bigT: 0.55 }, // the big steps up level with the screen, shows his body, and is back to the roller sooner than a hedge
  stay: { stun: 0.15, trail: 0.35, big: 'stay', bigT: 2.2, stayT: 2.5 }, // nobody leaves his man: the ball's man fights over the top alone and chases, the screener's man stays attached to the screener
  fight: { stun: 0.28 }
};

Sim.prototype.applyScreen = function (D, S, U, H, zone) {
  var d = this.d, o = this.o, t = this.t;
  if ((D.imm[S.slot] || 0) > t || D === this.guardOf(S) && !zone) return;
  D.imm[S.slot] = t + 2.8;
  if (zone) { D.stun = Math.max(D.stun, 0.3); return; }
  var D2 = this.guardOf(S), onBall = H === U;
  if (onBall) { o.lastBallScreen = t; U.dribbled = true; } else if (this.rv) U.offScrT = t; // V2: he came off an off-ball screen (the defense knows where that shot comes from) // he comes off a ball screen on the bounce: a shot now is a pull-up
  var rs = !!d.rule && d.rule.a === 'switch' && (d.rule.wo == null || d.rule.wo === U.slot) && (d.rule.w !== 'drive' && d.rule.w !== 'post');
  var cov = onBall ? (rs ? 'switch' : d.cover) : (d.style === 'switch' || rs ? 'switch' : 'fight');
  if (cov === 'switch' && D2 && D2 !== D) { var a = d.assign[D.slot]; d.assign[D.slot] = d.assign[D2.slot]; d.assign[D2.slot] = a; D.tx = S.x; D.ty = S.y; D2.tx = U.x; D2.ty = U.y; if (!onBall) { d.swOn = d.swOn || {}; d.swOn[U.slot] = t + 3; } this.tag(2, D2); D2.imm[S.slot] = t + 2.8; this.nScr = (this.nScr || 0) + 1; return; }
  this.nScr = (this.nScr || 0) + 1; this.tag(cov === 'trap' ? 8 : 1, D);
  if (onBall && !this.whistle && this.rand() < E.MOVSCR * clamp(1 + (72 - S.r.oiq) / 30 + (S.r.str - 78) / 60 + (D.r.diq - 75) / 60, 0.3, 2.5)) this.whistle = { at: t + 0.2, k: 'mscr', p: S.i, by: D.i, label: 'Moving screen', txt: S.name + ' is still moving when ' + D.name + ' runs into the screen. Offensive foul, moving screen.' }; // a screener who leans or slides into the man: the whistle a sharp defender sells
  if (!onBall) D.stun = Math.max(D.stun, clamp(0.15 + (S.r.str - D.r.str) / 150, 0.08, 0.42) * (this.rv ? E.V2.OFFSCR : 1)); // V2: a chaser trails tight over an off-ball screen (NBA off-screen plays about 0.97 a play)
  else { var cv = SCREEN_COVER[cov]; if (!cv || (cv.v2 && !this.rv)) cv = SCREEN_COVER.fight; /* the coverage's rule, from the table above */
    D.stun = Math.max(D.stun, typeof cv.stun === 'function' ? cv.stun() : cv.stun);
    if (cv.ice) D.iceT = t + cv.ice;
    if (cv.trail) D.trailUntil = Math.max(D.trailUntil, t + cv.trail);
    if (cv.dbl) { d.dbl = { o: U.slot, until: t + cv.dbl }; d.dblBy = D2 ? D2.slot : -1; }
    if (cv.big && D2) { D2.mode = cv.big; D2.modeUntil = t + cv.bigT; }
    if (cv.stayT) d.stayT = t + cv.stayT; }
  if (onBall && D2 && !d.covSaid && (cov === 'drop' || cov === 'hedge' || cov === 'trap' || cov === 'stay' || (this.rv && (cov === 'ice' || cov === 'level')))) { d.covSaid = true; this.ev(cov === 'ice' ? D.name + ' ices the screen: he sends ' + U.name + ' to the sideline, where ' + D2.name + ' is waiting.' : cov === 'level' ? D2.name + ' steps up to the level of the screen, then gets back to ' + S.name + '.' : cov === 'drop' ? D2.name + ' drops back to protect the rim. ' + U.name + ' has room to pull up.' : cov === 'hedge' ? D2.name + ' hedges out on ' + U.name + ' to slow him down, then has to get back to ' + S.name + '.' : cov === 'stay' ? D2.name + ' stays home with ' + S.name + '. ' + D.name + ' has to fight over the screen on his own.' : D2.name + ' and ' + D.name + ' trap ' + U.name + '. Someone behind them is open for a moment.', 'i'); } // say the coverage once a trip, the way a broadcaster would
  var fq = this.famQ(D, 'scr'); if (fq && this.rand2() < E.FAM * 2.4 * fq) { D.stun *= 0.5; if (onBall) D.overT = t + 1.6; else (d.lock = d.lock || {})[D.slot] = t + 2.2; if (!d.famSaid) { d.famSaid = true; this.ev(D.name + ' has seen screen after screen tonight and gets over the top of this one.', 'i'); } } // a family of actions they keep running: a smart defender sees the screen coming, as if his coach had pointed to it
};
// a defender who saw the screen coming (his coach pointed to it, or he has seen this action) gets over it: he loses far less
Sim.prototype.readScreen = function (G, S, U, s0) {
  var z = this.spotFor(G, S.x, S.y, 'screen', 8), kw = !z && this.d.knows && this.o && !this.o.gen && this.d.knows[G.slot] === 1;
  if ((z || kw) && U !== this.holder()) (this.d.lock = this.d.lock || {})[G.slot] = this.t + 2.2; // off the ball: over the top and attached to his man, he top-locks him for the next couple of seconds
  else if (z || kw) G.overT = this.t + 1.6; // on the ball: he beat the screen, so the handler has no edge coming off it
  if (z) { G.stun = s0 + (G.stun - s0) * E.SCRSEE; this.spotNote(z, G, 24, G.name + ' was told to watch for that screen. He sees it coming and gets over the top' + (U ? ' to stay with ' + U.name : '') + '.', U || S); }
  else if (kw) { G.stun = s0 + (G.stun - s0) * 0.5; this.knowNote(G, S, 1); }
};
Sim.prototype.screens = function (H, zone) {
  var t = this.t, s, u;
  for (s = 0; s < 5; s++) {
    var S = this.op(s); if (!(S.scrUntil > t)) continue;
    for (u = 0; u < 5; u++) {
      if (u === s) continue;
      var U = this.op(u); if (pd(U, S) > 4.2 || (U.vx * U.vx + U.vy * U.vy) < 16) continue;
      var G = this.guardOf(U); if (!G || pd(G, U) > 12) continue;
      var blk = segDist(S.x, S.y, G.x, G.y, U.x, U.y), near = pd(G, S);
      if (blk > 2.7 && near > 3.2) continue; // he has a clear line to his man: the screen missed him
      var s0 = G.stun, mS = (S.r.wgt || 215) * (1 + S.r.str / 200), mG = (G.r.wgt || 215) * (1 + G.r.str / 200);
      this.applyScreen(G, S, U, H, zone);
      if (G.stun > s0) { var sq = clamp(1.15 - Math.min(blk, near) / 2.7 * 0.6, 0.5, 1.15), mf = clamp(1 + (mS - mG) / 520, 0.8, 1.3), bq = (1 + 0.14 * bg(S, 'bwl')) * (U === H ? 1 - 0.2 * bg(G, 'pkd') : (1 - 0.2 * bg(G, 'obp')) * (1 + 0.12 * bg(U, 'sli'))); G.stun = s0 + (G.stun - s0) * sq * mf * bq;
        this.readScreen(G, S, U, s0); }
    }
  }
};
