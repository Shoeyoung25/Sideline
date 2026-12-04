// @ts-nocheck
/* what a shot, a rebound, a turnover or a foul does to the trip (not a decision) (split from the engine files by topic, Dec 4 2026; code unchanged). */
import { E, clamp, dist, h2w, hoop, pd, unit, w2h } from '../core';
import { Sim, bg } from '../sim';

Sim.prototype.shoot = function (p) {
  var s = this.shotInfo(p), o = this.o, hp = hoop(this.offTeam), self = this;
  if ((this.need3Now() && s.type !== 'three') || (this.must2Now() && s.type === 'three')) { o.beats = null; o.opt = null; o.late = null; o.defer = null; o.think = 0.05; p.driving = false; p.lay = false; return; } // a two does not help: get it back out to the line
  if (this.rv && !this.relNow) { this.gather(p, s); return; } // V2: the gather and the rise come first; the shot is judged at release
  if (this.ball.h === p.i) this.commitWhy(p, 'sh');
  if (s.dnS) this.spotNote(s.dnS.z, s.dnS.G, 26, s.dnS.G.name + ' was told to fight for that spot, and he is there when ' + p.name + ' rises.', p);
  if (s.knS) this.knowNote(s.knS, p, 1);
  if (o.tr && !o.tr.why && ((o.beats && !o.gen) || this.t - (o.trT || -9) < 2.6)) { o.tr.shot = true; o.tr.done = true; s.pm = Math.min(0.92, s.pm + (o.jumped === 'shooter' ? -0.06 : o.jumped ? 0 : s.pts === 3 ? (this.rv && this.t - (p.offScrT || -9) < 3.5 ? E.V2.RHY3 : 0.02) : 0.07) + (o.fresh ? (s.pts === 3 ? 0.02 : 0.03) : 0)); } // the shot the play was drawn to get: taken in rhythm
  else if (!(o.audT && this.t - o.audT < 1.6 && o.audTo === p.slot && !p.dribbled) && !(this.rv && p.cutGo && this.t - p.cutGo < 2)) s.pm = Math.max(0.05, s.pm - E.FREE * (s.d1 >= 6 ? 0.3 : 1)); // the man found off the play shooting on the catch is in rhythm (V2: so is the open cutter who carried the catch to the rim); any other improvised shot, after the play is over or broken, is a harder shot
  if (this.sharp) { var q0 = s.pts === 3 ? 0.31 : 0.42; s.pm = clamp(s.pm + this.sharp * (s.pm - q0), 0.05, 0.95); } // challenge levels: a good look counts for more than in a real game, a bad one for less
  var dunk = false; if (s.qd > 0) { dunk = this.rand() < s.qd; var bl = s.pmL + s.qd * (s.pmD - s.pmL); s.pm = clamp(s.pm + (dunk ? s.pmD : s.pmL) - bl, 0.05, 0.98); } // he went up for the dunk, or laid it in
  o.beats = null; p.driving = false;
  var label = s.type === 'three' ? 'three' : dunk ? 'dunk' : s.type === 'rim' ? 'at the rim' : s.type === 'short' ? 'in the paint' : 'jumper';
  if (this.rand() < s.pf) { // shooting foul: two shots, three on a three, or the basket counts and one more
    var and1 = this.rand() < s.pm * E.AND1 * (s.type === 'rim' || s.type === 'short' ? clamp(1 + (p.r.str - 75) / 80, 0.7, 1.35) : 1), nft = and1 ? 1 : s.pts, made = 0, k;
    if (this.lastOwn && this.score[this.defTeam] - this.score[this.offTeam] - (and1 ? s.pts : 0) >= 2) { // his team's last trip and still behind: the free throws play out, and he may miss the last on purpose
      if (and1) { this.score[this.offTeam] += s.pts; this.box[p.i][0] += s.pts; this.box[p.i][3]++; this.box[p.i][4]++; this.st.and1++; this.st.shots.push({ type: s.type, make: 1, d1: s.d1, pu: p.dribbled ? 1 : 0, dist: s.dist, pm: s.pm, corner: s.corner ? 1 : 0, sc: this.sc }); }
      this.st.trips++;
      this.lastShot = { at: s.at, i: p.i, who: p.name, type: s.type, pm: s.pm, d1: s.d1, by: s.n1 ? s.n1.name : '', dr: s.dr, nr: s.nr ? s.nr.name : '', open: s.open, beaten: s.beaten, foul: true, and1: and1, pts: s.pts, ftm: 0, fta: nft, xpf: nft * p.r.ft };
      this.ev(and1 ? p.name + ' scores through the foul by ' + s.n1.name + '! One free throw to come.' : p.name + ' is fouled by ' + s.n1.name + (s.pts === 3 ? ' on the three. Three free throws.' : '. Two free throws.'), and1 ? 'score' : 'call');
      this.startFT(p, nft, and1 ? s.pts : 0); return;
    }
    for (k = 0; k < nft; k++) if (this.rand() < p.r.ft) made++;
    var got = made + (and1 ? s.pts : 0);
    this.score[this.offTeam] += got; this.box[p.i][0] += got; if (and1) { this.box[p.i][3]++; this.box[p.i][4]++; this.st.and1++; this.st.shots.push({ type: s.type, make: 1, d1: s.d1, pu: p.dribbled ? 1 : 0, dist: s.dist, pm: s.pm, corner: s.corner ? 1 : 0, sc: this.sc }); }
    this.st.trips++; this.st.fts += nft; this.st.ftm += made;
    this.lastShot = { at: s.at, i: p.i, who: p.name, type: s.type, pm: s.pm, d1: s.d1, by: s.n1 ? s.n1.name : '', dr: s.dr, nr: s.nr ? s.nr.name : '', open: s.open, beaten: s.beaten, foul: true, and1: and1, pts: s.pts, ftm: made, fta: nft, xpf: nft * p.r.ft };
    this.ev(and1 ? p.name + ' scores through the foul by ' + s.n1.name + '! ' + (made ? 'And one: he makes the free throw.' : 'He misses the free throw.') : p.name + ' is fouled by ' + s.n1.name + (s.pts === 3 ? ' on the three' : '') + '. ' + made + ' of ' + nft + ' free throws.', got ? 'score' : 'miss');
    this.finish('ft', got, true); return;
  }
  this.lastShot = { at: s.at, i: p.i, who: p.name, type: s.type, dunk: dunk, pm: s.pm, d1: s.d1, by: s.n1 ? s.n1.name : '', byI: s.n1 ? s.n1.i : -1, dr: s.dr, nr: s.nr ? s.nr.name : '', open: s.open, beaten: s.beaten, nrI: s.nr ? s.nr.i : -1, dist: s.dist };
  var make = this.rand() < s.pm; this.box[p.i][4]++;
  this.st.shots.push({ type: s.type, make: make ? 1 : 0, who: p.name, d1: s.d1, dr: s.dr, op: s.open, cost: s.cost, pu: p.dribbled ? 1 : 0, dist: s.dist, pm: s.pm, corner: s.corner ? 1 : 0, sc: this.sc });
  var lp = o.lastPass; this.astBy = make && lp && lp.to === p.slot && this.t - lp.t < 4.5 ? lp.from : -1;
  (this.shots = this.shots || []).push([s.type, make ? 1 : 0, Math.round(s.d1)]);
  var blocked = !make && s.type === 'rim' && s.d1 < 3 && this.rand() < (dunk ? 0.4 : 1) * 0.14 + s.n1.r.blk / 400 + 0.04 * bg(s.n1, 'pat') + 0.02 * bg(s.n1, 'hfd') - 0.04 * bg(p, 'pos');
  var bdg = null, bv = 0.0075; // the badge that mattered most on this shot: the offense's on a make, the defense's on a miss
  s.cr.forEach(function (c) { var mine = self.P[c[0]].team === self.offTeam; if (mine === make && c[2] > bv) { bv = c[2]; bdg = c; } });
  if (blocked) this.box[s.n1.i][7]++;
  this.ball.h = -1;
  this.ball.fly = { type: 'shot', fx: p.x, fy: p.y, tx: hp.x, ty: hp.y, t0: this.t, dur: 0.5 + s.dist / 42, make: make, pts: s.pts, shooter: p.i, label: label, blocked: blocked ? s.n1.name : null, bdg: bdg, open: s.dr >= 6, over: s.n1 && s.d1 < 4.5 && p.r.hgt - s.n1.r.hgt >= 4 ? s.n1.name : s.n1 && s.d1 < 3.2 && s.type === 'rim' && p.r.str - s.n1.r.str >= 14 ? '>' + s.n1.name : '' };
  if (this.rv) this.flight2(this.ball.fly, p, s, dunk); // V2: the true arc, and how it meets the rim
  if (this.ball.fly.over) this.tag(15, p);
  this.crashAndBox(p);
};
Sim.prototype.crashAndBox = function (shooter) {
  var o = this.o, d = this.d, off = this.offTeam, hp = hoop(off), self = this, k;
  var mates = this.offs().filter(function (q) { return q !== shooter; }).sort(function (a, b) { return pd(a, hp) - pd(b, hp); });
  var ci = 0;
  mates.forEach(function (q, idx0) {
    q.scrUntil = 0; q.scrPending = false; var isC = o.crash[q.slot], idx = isC ? ci++ : idx0;
    if (isC) { var ang = (idx - 1) * 1.1, u = unit(hp.x, hp.y, q.x, q.y); q.tx = hp.x + (u.x * Math.cos(ang) - u.y * Math.sin(ang)) * 5.5; q.ty = hp.y + (u.y * Math.cos(ang) + u.x * Math.sin(ang)) * 5.5; q.sp = 0.95; }
    else { var hh = w2h(off, q.x, q.y), w = h2w(off, hh.hx * 0.7, 36 + idx * 3); q.tx = w.x; q.ty = w.y; q.sp = 0.85; }
  });
  if (!o.crash[shooter.slot]) { var sh = w2h(off, shooter.x, shooter.y), sw = h2w(off, sh.hx * 0.6, Math.max(sh.hy, 32)); shooter.tx = sw.x; shooter.ty = sw.y; shooter.sp = 0.7; }
  var defs = this.defs(), leaker = null; if (this.rv) d.rbHome = {};
  defs.forEach(function (q) {
    q.mode = null;
    if (d.leak[q.slot]) { var hh = w2h(off, q.x, q.y), w = h2w(off, hh.hx * 0.5, 44); q.tx = w.x; q.ty = w.y; q.sp = 1; return; }
    var m = null, bd = 1e9; self.offs().forEach(function (x) { var dd = pd(x, q); if (dd < bd) { bd = dd; m = x; } });
    if (self.rv && d.style !== 'zone') { var mo = self.op(d.assign[q.slot]); if (mo && mo !== shooter && !o.crash[mo.slot] && pd(mo, hp) > 12) { d.rbHome[q.slot] = 1; var uo = unit(hp.x, hp.y, mo.x, mo.y); q.tx = hp.x + uo.x * uo.l * E.V2.HOME_R; q.ty = hp.y + uo.y * uo.l * E.V2.HOME_R; q.sp = 0.9; return; } } /* V2: a man who gets back is not boxed out: his defender stays in the gap between him and the rim, so a kick-out after an offensive rebound is not a free three from 30 ft */
    var u = unit(hp.x, hp.y, m.x, m.y), rr = clamp(u.l - 2.5, 2.5, 6.5);
    q.tx = hp.x + u.x * rr; q.ty = hp.y + u.y * rr; q.sp = 0.95;
  });
  this.leaker = leaker;
};
Sim.prototype.resolveRebound = function () {
  var self = this, o = this.o, d = this.d, hp = hoop(this.offTeam);
  var ang = this.rand() * Math.PI * 2, rr = 2 + this.rand() * 5;
  var bx = clamp(hp.x + Math.cos(ang) * rr, 2, 48), by = hp.y + Math.abs(Math.sin(ang)) * rr * (this.offTeam === 0 ? -1 : 1);
  if (this.ball.reb && this.ball.reb.x != null) { bx = this.ball.reb.x; by = this.ball.reb.y; }
  var tot = 0, w = [];
  this.P.forEach(function (p) {
    var dd = dist(p.x, p.y, bx, by), prox = 1 / (1 + Math.pow(dd / 5.5, 2));
    var tf = p.team === self.offTeam ? (o.crash[p.slot] ? 0.6 + 0.03 * (o.nCrash - 3) : 0.2) : (1.3 - 0.1 * d.nLeak) * (d.style === 'zone' ? 0.8 : 1) * (self.rv ? E.V2.DREB : 1); /* V2: E.V2.DREB keeps the league's rebound split with fewer defenders under the rim (the men in the gap) */
    if (p.team !== self.offTeam && d.leak[p.slot]) tf = 0.02;
    var v = Math.pow((p.r.reb * 0.85 + p.r.str * 0.15) / 70, 2.4) * (1 + ((p.r.hgt || 79) - 79) * 0.015 + ((p.r.vert || 75) - 75) * 0.004) * prox * tf * (p.stun > 0 ? 0.6 : 1) * (p.team === self.offTeam && self.rv ? self.orbK() : 1) * (p.team === self.offTeam ? (1 + 0.14 * bg(p, 'cra')) * (1 + 0.1 * bg(p, 'brk')) : (1 + 0.1 * bg(p, 'box')) * (1 + 0.08 * bg(p, 'clo'))) + 0.0005;
    w.push(v); tot += v;
  });
  var roll = this.rand() * tot, pick = 0;
  for (var k = 0; k < 10; k++) { roll -= w[k]; if (roll <= 0) { pick = k; break; } }
  var p = this.P[pick];
  this.ball.reb = null; this.ball.h = p.i; this.ball.x = p.x; this.ball.y = p.y; this.ball.z = 0; p.dribbled = false; p.catchT = this.t; this.box[p.i][1]++;
  if (this.rv) (this.st.rb = this.st.rb || []).push([this.lastShot && this.lastShot.dist != null ? Math.round(this.lastShot.dist) : -1, p.team === this.offTeam ? 1 : 0, this.lastShot ? this.lastShot.type : '']);
  if (p.team === this.offTeam) {
    this.orebT = this.t;
    this.st.oreb++; this.ev(p.name + ' grabs the offensive rebound.' + (this.note(p, 'cra') || this.note(p, 'brk')), 'i');
    this.sc = this.lateOreb ? 2.4 : 14; this.lateOreb = false; o.beats = null; o.ho = null; o.opt = null; o.free = true; o.forced = false; o.gen = false; o.think = 0.4; o.phase = 'run'; o.drives = 0; o.pendingRead = false; o.liveQ = null;
    this.offs().forEach(function (q) { q.driving = false; q.post = false; });
  } else {
    this.st.dreb++; this.ev(p.name + ' rebounds.', 'i');
    var edge = d.nLeak + Math.max(0, o.nCrash - 3) - (o.nCrash <= 1 ? 1 : 0); // leaking out and beating a heavy crash both mean a head start next time down
    if (edge >= 1) this.runout = { team: 1 - this.offTeam, lvl: Math.min(3, edge) };
    this.finish('dreb', 0, false);
  }
};
Sim.prototype.finish = function (type, pts, inbound) {
  if (this.rv) this.endPos = this.P.map(function (q) { return [q.x, q.y]; }); // V2: where everyone is when the trip ends (the next trip starts from here)
  this.done = { type: type, pts: pts || 0, label: type === 'to' ? (this.doneLabel || 'Turnover') : '' }; this.doneLabel = ''; this.inbound = !!inbound;
  this.ball.fly = null; this.ball.reb = null;
  if (inbound) { this.ball.h = -1; var hp = hoop(this.offTeam); this.ball.x = hp.x; this.ball.y = hp.y; this.ball.z = 0; }
  this.P.forEach(function (p) { p.driving = false; p.post = false; p.scrUntil = 0; p.scrPending = false; p.mode = null; p.cutUntil = 0; p.cutNext = 0; p.cheat = null; if (inbound || p.sp < 0.9) { p.tx = p.x; p.ty = p.y; } });
};
// the ball visibly leaves the offense first: poked loose, picked off, or thrown out of bounds
Sim.prototype.loseBall = function (txt, by, label, tx, ty, dur) {
  var b = this.ball, H = this.holder(), fx = H ? H.x : b.x, fy = H ? H.y : b.y;
  if (H) { H.driving = false; this.box[H.i][6]++; }
  if (by) this.box[by.i][5]++;
  b.h = -1; b.fly = { type: 'lost', fx: fx, fy: fy, tx: by ? by.x : tx, ty: by ? by.y : ty, t0: this.t, dur: dur || 0.25, by: by ? by.i : -1, txt: txt, label: label };
  this.o.beats = null; this.o.ho = null; this.o.opt = null;
};
Sim.prototype.offFoul = function (w) {
  if (this.gath) return false; // V2: he is already in his shooting motion
  var p = this.P[w.p], by = w.by >= 0 ? this.P[w.by] : null; if (!p || p.team !== this.offTeam || this.ball.fly || this.ball.reb) return false;
  if (w.k === 'charge' && !(p.driving && by && pd(by, p) < 4.5 && by.stun <= 0.1)) return false; if (w.k === 'travel' && this.holder() !== p) return false; // a charge needs him still going into a set man; a travel needs the ball still in his hands
  this.box[p.i][6]++; this.st[w.k] = (this.st[w.k] || 0) + 1; this.offs().forEach(function (q) { q.driving = false; });
  this.turnover(w.txt, by, w.label); return true;
};
Sim.prototype.turnover = function (txt, by, label) {
  var self = this; this.doneLabel = label || 'Turnover';
  if (!by) { var bd = 1e9; this.defs().forEach(function (q) { var dd = dist(q.x, q.y, self.ball.x, self.ball.y); if (dd < bd) { bd = dd; by = q; } }); }
  this.ev(txt, 'to'); this.st.to++;
  this.ball.fly = null; this.ball.h = by.i; this.ball.x = by.x; this.ball.y = by.y; this.ball.z = 0;
  this.finish('to', 0, false);
};
