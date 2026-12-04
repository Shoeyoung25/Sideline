// @ts-nocheck
/* engine.js: shooting and rebounds (split from engine.js). */
import { Sim, bg, stackCut } from './sim';
import { clamp, dist, h2w, hoop, pd, unit, w2h } from './core';
import { E } from './core';

// ---------- shooting ----------
Sim.prototype.shotInfo = function (p, closeBy) {
  var hp = hoop(this.offTeam), h = w2h(this.offTeam, p.x, p.y), d = pd(p, hp), r = p.r, defs = this.defs();
  var isThree = d >= 23.75 || (Math.abs(h.hx) >= 22 && h.hy < 14.2);
  var near0 = 99, nr = null; for (var k0 = 0; k0 < 5; k0++) { var dk0 = pd(defs[k0], p) - (closeBy ? (defs[k0] === this.cbG ? this.cbC : closeBy) : 0); if (dk0 < near0) { near0 = dk0; nr = defs[k0]; } } // the closest body on the court, as you see it
  var type = d < 5.5 || (d < 9 && near0 >= 5) ? 'rim' : isThree ? 'three' : d < 11 ? 'short' : 'mid';
  if (this.rv && type === 'mid' && d < 14) type = 'short'; // V2: the short mid-range runs to 14 ft, as the NBA's zones do (Cleaning the Glass)
  if (this.rv && p.post && type === 'rim' && d > 2.8 && near0 < 3.5) type = 'short'; // V2: backed down with his man on him, a big shoots the hook or the turnaround, not a layup // nobody near him eight feet out: he takes a step and lays it in
  // OPENNESS, the first of two separate things: how much the defense bothers this shot. Each defender's pressure comes from how close
  // he is (what you see on the court), how long he is next to the shooter (height and leap), and how good he is at this contest
  // (perimeter defense on a jumper; rim protection, shot blocking and strength at the rim). Beaten men (stunned, trailing, behind
  // him) count a little farther away. Pressure P runs 0 (nobody can reach it) to 1 (smothered); openness is 1 - P. d1 restates
  // openness as feet (an average defender of the same height standing d1 feet away), so every label and threshold reads one number.
  var tRel = this.rv && E.V2.PROJ && !this.relNow && !closeBy && this.ball.h === p.i && !this.gath ? this.releaseTime(p, { type: type, qd: 0 }).g : null; // V2: how long until the ball would leave his hands
  var rim0 = type === 'rim', n1 = null, n2 = null, P1 = 0, P2 = 0, k, dd, sk, pr, q, beaten = false;
  for (k = 0; k < 5; k++) {
    q = defs[k]; dd = pd(q, p); if (this.relDL && this.relDL[k] > dd) dd = this.relDL[k]; /* V2: his hand is where he was a beat before the release (real.ts handLag) */ else if (tRel != null) dd = this.projDist(q, p, tRel); /* V2: deciding to shoot, he reads the closeout */ if (closeBy) dd = Math.max(rim0 ? 0.9 : 1.3, dd - (q === this.cbG ? this.cbC : closeBy));
    var st0 = q.stun > 0.15 ? (rim0 ? 0.6 : 0.3) : q.trailUntil > this.t ? (rim0 ? 0.5 * (1 - 0.5 * bg(q, 'hfd')) : 0.25) : 0;
    if (d > 2.5 && (q.x - p.x) * (hp.x - p.x) + (q.y - p.y) * (hp.y - p.y) < 0) st0 += rim0 ? 1.0 : 0.3; // on the wrong side of the shooter: he can still reach, just not square up
    if (!rim0) st0 = Math.min(st0, 0.45); // a jumper is contested from behind too: the man chasing over the screen gets a hand up from the side or the back, it just bothers it a little less
    var reach = clamp((q.r.hgt - r.hgt) * 0.04 + ((q.r.vert || 75) - 75) * 0.02, -0.6, 0.9); // feet of extra reach: a taller, bouncier man gets there from farther
    if (rim0) { sk = clamp(1 + ((q.r.rim * 0.65 + q.r.blk * 0.35) - 65) / 40 * 0.25 + (q.r.str - r.str) * 0.002, 0.6, 1.25); pr = clamp((5 + reach - dd - st0) / 3.2, 0, 1) * sk; }
    else { sk = clamp(1 + (q.r.pd - 65) / 40 * 0.3, 0.75, 1.2); pr = clamp((6 + reach - dd - st0) / 4.5, 0, 1) * sk; }
    pr = Math.min(1, pr);
    if (pr > P1 || (!n1 && k === 4)) { P2 = P1; n2 = n1; P1 = pr; n1 = q; if (st0 > 0 && dd < 3.5) beaten = true; else beaten = false; } else if (pr > P2 || !n2) { P2 = pr; n2 = q; }
  }
  if (!P1 && nr) n1 = nr; // nobody can bother it: the closest man is the one in the story
  var hlp = rim0 ? (this.d && this.d.style === 'zone' ? 0.55 : this.d && this.d.help === 'help' ? 0.6 : 0.3) + clamp((r.ins - 84) / 10, 0, 1) * 0.25 : 0, P = rim0 ? 1 - (1 - P1) * (1 - hlp * P2) : P1; // at the rim a second man (help) adds to it // the help leans toward a finisher every scouting report warns about: the wall
  var d1 = 1.5 + 4.5 * (1 - P), dnS = null, knS = null;
  if (this.d && this.d.anySp) { dnS = this.denier(p); if (dnS && pd(dnS.G, p) < 7) d1 = Math.max(1.5, d1 - (rim0 ? E.DENYRIM : E.DENYD1)); else dnS = null; } // he was told to fight for this spot: he is already there when the shot goes up
  if (this.d && this.d.knows && this.o && !this.o.gen && type !== 'rim') { var kG = this.guardOf(p); if (kG && this.d.knows[kG.slot] === 1 && kG.stun <= 0.1 && pd(kG, p) < 8) { d1 = Math.max(1.5, d1 - 0.7); knS = kG; } } // he has seen this action: he knows where the shot comes from and gets there early
  if (type !== 'rim' && this.d && this.d.swOn && this.d.swOn[p.slot] > this.t) d1 = Math.min(d1, 3);
  if (type === 'three' && this.o && this.o.need3 && this.sc > 0.8) { d1 = Math.min(d1, this.d.noThree ? 2.4 : 3.2); } // everyone in the building knows a three is coming: the defense runs at every shooter
  P = clamp((6 - d1) / 4.5, 0, 1); var open = clamp((1 - P - 0.75) / 0.25, 0, 1); // open: how far past "nobody can reach it" this look is, 0 to 1
  // MAKING IT, the second thing: the shooter's own chance from this spot (type, distance, his rating there, traits, rhythm), then
  // the pressure above taken off it. What a contest costs depends on the shot: a layup is hurt most, a floater least.
  var cost = 0, pm, pts = isThree ? 3 : 2, pf = 0, o = this.o, cr = [], self = this, x, qd = 0, pmL = 0, pmD = 0;
  function add(who, id, v) { if (v > 0.0001) cr.push([who.i, id, v]); return v; } // remembers which badge mattered, so the game can show it
  if (type === 'rim') {
    pm = E.RIM0 + (r.ins - 75) * 0.006;
    var rc1 = E.RIMK * P1, rc2 = Math.max(0, E.RIMK * P - rc1); // the first man's share of the contest and the help's
    if (rc1 > 0 && n1) { x = rc1 * 0.22 * bg(n1, 'pat'); rc1 += x; add(n1, 'pat', x); }
    if (rc2 > 0 && n2) rc2 *= 1 + 0.22 * bg(n2, 'pat');
    if (d1 < 3.6 && n1) {
      x = rc1 * 0.1 * bg(p, 'lmx'); rc1 -= x; add(p, 'lmx', x);
      x = rc1 * 0.09 * bg(p, 'phy'); rc1 -= x; add(p, 'phy', x + 0.004 * bg(p, 'phy'));
      x = 0.02 * bg(n1, 'wal'); rc1 += x; add(n1, 'wal', x);
    }
    var craft = clamp((r.ins * 0.4 + r.hnd * 0.6 - 82) / 40, 0, 0.3) * (0.5 + 0.5 * clamp((E.SKFADE - P) / 0.35, 0, 1)); // a body takes half of it away: the reverse and the euro step still get around some of it // finishing craft: the guard's reverse, euro step and floater-touch layup get it around a hand that a straight-up finish does not
    cost = (rc1 + rc2) * (1 - craft); pm -= cost + (this.d && this.d.style === 'zone' ? E.ZRIM * (this.d.zlow || 1) : 0);
    if (p.dribbled && d1 < 4) pm += add(p, 'pos', 0.012 * bg(p, 'pos'));
    if (!p.dribbled) pm += add(p, 'ris', 0.016 * bg(p, 'ris'));
    if (o && (o.caught || this.t - (this.orebT || -9) < 3)) pm += add(p, 'aer', 0.02 * bg(p, 'aer'));
    if (p.post) pm += add(p, 'hok', 0.012 * bg(p, 'hok'));
    if (n1 && d1 < 4 && n1.r.hgt - r.hgt >= 4) pm += add(p, 'gia', 0.018 * bg(p, 'gia'));
    pm += ((r.vert || 75) - 75) * 0.0012; // leapers finish
    if (d1 < 3.2 && n1) pm += clamp((r.str - n1.r.str) * 0.0013, -0.04, 0.045); // a stronger finisher goes through the contact
    pm += 0.14 * open; // all alone: an uncontested layup
    // the dunk: how often he gets all the way up depends on his dunking and on who is waiting (size and rim protection); a dunk goes in
    // far more often and a hand barely touches it. The look is valued as the blend; shoot() decides which one it was.
    var dn = r.dnk || 60, cq = n1 && d1 < 4 ? clamp((n1.r.size - r.size) * 0.12 + ((n1.r.rim * 0.65 + n1.r.blk * 0.35) - dn) / 60 + (n1.r.str - r.str) / 150, -0.3, 0.8) : -0.3; // size, rim protection and strength decide if he can get up through him
    qd = d < 4.5 && !p.post ? clamp((dn - 74) / 22, 0, 1) * clamp(0.4 - cq, 0, 0.55) : 0; pmL = pm; pmD = clamp(0.93 - (rc1 + rc2) * 0.6 + 0.03 * open, 0.5, 0.96);
    if (qd > 0) pm = pmL + qd * (pmD - pmL);
    if (d1 < 4) pf = (E.FOUL_RIM + Math.min(0.1, r.fta * 0.011) + clamp((r.str - 75) * 0.0015, -0.03, 0.03) + 0.015 * bg(p, 'phy') - 0.012 * bg(n1, 'wal')) * (d1 < 2.5 ? 1 : 0.6); // contact at the rim: the closer the contest, the likelier the whistle
  } else {
    var base;
    if (type === 'three') base = (this.rv ? E.V2.B3 : 0) + E.THREE0 + (r.three - 80) * 0.006 + (Math.abs(h.hx) >= 20 && h.hy < 14.5 ? (this.rv ? E.V2.COR : E.CORNER) : 0) - Math.max(0, d - 24.5) * E.DEEP3 + clamp(d - 24.5, 0, 4) * E.DEEP3 * 0.6 * Math.min(1, bg(p, 'lim')) /* every foot past 24.5 costs about a point and a half (NBA: about 37% at 24 to 25 ft, 33% at 28, under 30% from 30 and out); range shooters keep most of it */ - (this.d && this.d.style === 'zone' ? this.zoneCover(p) * (1 - 0.3 * bg(p, 'zon')) - 0.016 * Math.max(0, (this.d.zn || 1) - 1) : 0); // every man a zone keeps low is one fewer on the shooters // zone closeouts arrive late but arrive: the model's rotations are slower than a real zone's
    else if (type === 'short') base = E.SHORT0 + (this.rv ? E.V2.SB : 0) + (r.ins * 0.5 + r.mid * 0.5 - 75) * 0.004; // floaters and short pull-ups: touch from both sides of the card
    else base = E.MID0 + (r.mid - 76) * 0.006; // elite pull-up shooters make about half their mid-range shots
    var c = 0, pm0 = 0;
    if (P <= 0) c = this.rv ? -E.V2.OPEN0 : -0.03; // V2: wide open threes run about .387 in the NBA (V1 .427)
    else { // a hand up costs a few points, a body in his chest costs a lot (NBA tracking: wide open threes go in about eight points more often than very tight ones)
      c = (Math.pow(P, 1.2) * E.CONTEST + E.SMOT * clamp((P - 0.7) / 0.3, 0, 1)) * (type === 'short' ? 0.6 : 1) * (this.rv && type === 'three' ? E.V2.CK : 1) - (this.rv ? E.V2.OPEN0 : 0.03) * open; // V2: a hand at release on a three costs what NBA tracking shows (CK); OPEN0 applies to every jumper // a body in his chest (smothered) costs extra on top of the hand
      var skr = type === 'three' ? r.three : type === 'mid' ? r.mid : (r.mid + r.ins) / 2; // shooting over a hand is a shooting skill: a quick, high release, and for a creator off the bounce, the handle to rise into it
      var fade = clamp((E.SKFADE - P) / 0.35, 0, 1); // skill beats a hand, not a body: a quick release still gets over a contest, but the closer he is the less it helps, and smothered takes it away
      c *= 1 - fade * (p.dribbled ? clamp((skr * 0.6 + r.hnd * 0.4 - 78) / 50, 0, 0.35) : clamp((skr - 80) / 80, 0, 0.15));
      x = c * 0.14 * fade * bg(p, 'ded'); c -= x; add(p, 'ded', x);
      x = c * 0.25 * bg(n1, 'cha'); c += x; add(n1, 'cha', x);
      if (d1 < 5 && n1.r.hgt - r.hgt >= 3) pm0 += add(p, 'mini', 0.014 * bg(p, 'mini'));
    }
    pm = base - c + pm0; cost = c;
    if (this.rv && !p.dribbled && p.catchV > 6 && this.t - (p.catchT || -9) < 1.2) pm -= E.V2.MOVE * clamp((p.catchV - 6) / 8, 0, 1); // V2: caught on the run coming off a screen, he has to square up first
    if (type === 'three') {
      if (d > 25) add(p, 'lim', clamp(d - 24.5, 0, 4) * E.DEEP3 * 0.6 * Math.min(1, bg(p, 'lim')));
      pm += p.dribbled ? add(p, 'arc', 0.016 * bg(p, 'arc')) : add(p, 'saf', 0.014 * bg(p, 'saf'));
      if (Math.abs(h.hx) >= 20 && h.hy < 14.5) pm += add(p, 'cor', 0.016 * bg(p, 'cor'));
    } else if (type === 'mid') pm += p.dribbled ? add(p, 'smo', 0.018 * bg(p, 'smo')) : add(p, 'stm', 0.014 * bg(p, 'stm'));
    else { pm += add(p, 'flo', 0.02 * bg(p, 'flo')); if (!p.dribbled) pm += add(p, 'pai', 0.012 * bg(p, 'pai')); if (p.post) pm += add(p, 'hok', 0.016 * bg(p, 'hok')); }
    if (p.post && type !== 'three') pm += add(p, 'pfp', 0.018 * bg(p, 'pfp'));
    if (this.d && this.d.style === 'zone') pm += add(p, 'zon', 0.006 * bg(p, 'zon') + (type === 'three' ? this.zoneCover(p) * 0.3 * bg(p, 'zon') : 0)) - (type === 'three' ? this.zoneCover(p) * 0.3 * bg(p, 'zon') : 0);
    if (p.dribbled) pm -= type === 'three' ? 0.035 : 0.015; // off the bounce: pull-up threes run about four points under catch and shoot ones, pull-up twos about two
    if (type === 'short' && d1 < 3) pf = 0.07 + Math.min(0.06, r.fta * 0.006);
    else if (d1 < 2.2) pf = type === 'three' ? 0.012 : 0.03; // a closeout that lands on the shooter
  }
  if (this.rv) pf = this.foulZone(type, d1, r, n1, d); // V2: free throws drawn by zone
  if (this.sc < 4.5) pm -= (99 - r.cmp) / 99 * 0.06 * (1 - 0.6 * Math.min(1, bg(p, 'clu'))); // rushed shots punish shaky players
  pm -= E.BADGE_BASE; // the average player's badges are already in the base numbers: this keeps league scoring where it was
  if (this.clutch || this.sc < 4.5) pm += add(p, 'clu', 0.02 * bg(p, 'clu'));
  if (((this.hot || {})[p.i] || 0) >= 1) pm += add(p, 'mic', 0.012 * bg(p, 'mic'));
  if (o) {
    var lp0 = o.lastPass; if (lp0 && lp0.to === p.slot && this.t - lp0.t < 3 && d1 >= 4) { var psr = this.op(lp0.from); x = 0.014 * bg(psr, 'dim'); pm += x; add(psr, 'dim', x); }
    if (p.dribbled && this.t - (o.lastBallScreen || -9) < 3) pm += add(p, 'pnr', 0.014 * bg(p, 'pnr'));
    var fg = 0, fgp = null; for (var fi = 0; fi < 5; fi++) { var mt = this.op(fi); if (mt !== p && bg(mt, 'flg') > fg) { fg = bg(mt, 'flg'); fgp = mt; } }
    if (fgp) pm += 0.005 * fg;
  }
  if (n1 && d1 < 5) {
    if (Math.abs(n1.r.size - r.size) >= 0.8) pm += add(p, 'mis', 0.014 * bg(p, 'mis'));
    if (this.aceOf === p.i) { x = 0.024 * bg(n1, 'ace'); pm -= x; add(n1, 'ace', x); }
  }
  pm += 0.025 * Math.min(2, Math.max(0, ((this.hot || {})[p.i] || 0) - 1)); // a shooter who has made two straight is feeling it
  var sp0 = this.d ? this.d.spots : null;
  if (sp0 && sp0.length) { var nearS = false; for (var wi = 0; wi < sp0.length; wi++) if (dist(p.x, p.y, sp0[wi].x, sp0[wi].y) < 9) nearS = true; if (!nearS) pm += E.SPOTCOST * sp0.length; } // every pointer pulls a man toward it: away from all of them, the cover is a little thinner
  if (this.o && this.o.read) pm -= 0.03 * this.o.read;
  if (this.o && this.o.fooled) pm += 0.075; // the defense guessed the wrong play and is leaning the wrong way // a call the defense has seen coming: every look is a little tougher
  if (this.clutch) pm += (r.cmp - 75) * 0.003; // late and close: composure shows
  if (type === 'three' && o && o.need3) pm -= 0.04; // a three everyone knows is coming, rushed against a set defense (NBA teams down late hit about 19% of their threes)
  if (cr.length > 1) { // badges on one shot do not simply add up: the best counts in full, the next for half, the next a quarter. Each side tops out near five points
    var so = [], sdv = [], ci; for (ci = 0; ci < cr.length; ci++) (this.P[cr[ci][0]].team === this.offTeam ? so : sdv).push(cr[ci][2]);
    var co = stackCut(so), cd = stackCut(sdv); pm -= co; pm += cd; cr.cut = [co, cd];
  }
  if (this.rv && this.use && this.use[p.slot] > E.V2.USE0) pm -= E.V2.USE * (this.use[p.slot] - E.V2.USE0); // V2 usage curve: the more of the team's shots he takes, the more the defense loads up and the worse each one gets (Skinner)
  pm = clamp(pm, 0.08, 0.92);
  var ev = (1 - pf) * pm * pts + pf * 2 * r.ft;
  return { at: [Math.round(h.hx * 2) / 2, Math.round(h.hy * 2) / 2], dnS: dnS, knS: knS, cost: cost, open: 1 - P, beaten: beaten, qd: qd || 0, pmL: pmL, pmD: pmD, ev: ev, pm: pm, pts: pts, pf: pf, type: type, d1: d1, dr: near0, nr: nr, n1: n1, dist: d, cr: cr, corner: isThree && Math.abs(h.hx) >= 20 && h.hy < 14.5 };
};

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
      if (and1) { this.score[this.offTeam] += s.pts; this.box[p.i][0] += s.pts; this.box[p.i][3]++; this.box[p.i][4]++; this.st.and1++; this.st.shots.push({ type: s.type, make: 1, d1: s.d1, pu: p.dribbled ? 1 : 0, dist: s.dist, pm: s.pm, corner: s.corner ? 1 : 0 }); }
      this.st.trips++;
      this.lastShot = { at: s.at, i: p.i, who: p.name, type: s.type, pm: s.pm, d1: s.d1, by: s.n1 ? s.n1.name : '', dr: s.dr, nr: s.nr ? s.nr.name : '', open: s.open, beaten: s.beaten, foul: true, and1: and1, pts: s.pts, ftm: 0, fta: nft, xpf: nft * p.r.ft };
      this.ev(and1 ? p.name + ' scores through the foul by ' + s.n1.name + '! One free throw to come.' : p.name + ' is fouled by ' + s.n1.name + (s.pts === 3 ? ' on the three. Three free throws.' : '. Two free throws.'), and1 ? 'score' : 'call');
      this.startFT(p, nft, and1 ? s.pts : 0); return;
    }
    for (k = 0; k < nft; k++) if (this.rand() < p.r.ft) made++;
    var got = made + (and1 ? s.pts : 0);
    this.score[this.offTeam] += got; this.box[p.i][0] += got; if (and1) { this.box[p.i][3]++; this.box[p.i][4]++; this.st.and1++; this.st.shots.push({ type: s.type, make: 1, d1: s.d1, pu: p.dribbled ? 1 : 0, dist: s.dist, pm: s.pm, corner: s.corner ? 1 : 0 }); }
    this.st.trips++; this.st.fts += nft; this.st.ftm += made;
    this.lastShot = { at: s.at, i: p.i, who: p.name, type: s.type, pm: s.pm, d1: s.d1, by: s.n1 ? s.n1.name : '', dr: s.dr, nr: s.nr ? s.nr.name : '', open: s.open, beaten: s.beaten, foul: true, and1: and1, pts: s.pts, ftm: made, fta: nft, xpf: nft * p.r.ft };
    this.ev(and1 ? p.name + ' scores through the foul by ' + s.n1.name + '! ' + (made ? 'And one: he makes the free throw.' : 'He misses the free throw.') : p.name + ' is fouled by ' + s.n1.name + (s.pts === 3 ? ' on the three' : '') + '. ' + made + ' of ' + nft + ' free throws.', got ? 'score' : 'miss');
    this.finish('ft', got, true); return;
  }
  this.lastShot = { at: s.at, i: p.i, who: p.name, type: s.type, dunk: dunk, pm: s.pm, d1: s.d1, by: s.n1 ? s.n1.name : '', byI: s.n1 ? s.n1.i : -1, dr: s.dr, nr: s.nr ? s.nr.name : '', open: s.open, beaten: s.beaten, nrI: s.nr ? s.nr.i : -1, dist: s.dist };
  var make = this.rand() < s.pm; this.box[p.i][4]++;
  this.st.shots.push({ type: s.type, make: make ? 1 : 0, who: p.name, d1: s.d1, dr: s.dr, op: s.open, cost: s.cost, pu: p.dribbled ? 1 : 0, dist: s.dist, pm: s.pm, corner: s.corner ? 1 : 0 });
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
  var defs = this.defs(), leaker = null;
  defs.forEach(function (q) {
    q.mode = null;
    if (d.leak[q.slot]) { var hh = w2h(off, q.x, q.y), w = h2w(off, hh.hx * 0.5, 44); q.tx = w.x; q.ty = w.y; q.sp = 1; return; }
    var m = null, bd = 1e9; self.offs().forEach(function (x) { var dd = pd(x, q); if (dd < bd) { bd = dd; m = x; } });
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
    var tf = p.team === self.offTeam ? (o.crash[p.slot] ? 0.6 + 0.03 * (o.nCrash - 3) : 0.2) : (1.3 - 0.1 * d.nLeak) * (d.style === 'zone' ? 0.8 : 1);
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
// an offensive foul or a violation: the whistle goes, the ball goes the other way (a dead ball, so no fast break)
// how much this defender leans toward the family of actions the offense keeps running (0 to 1): the coach's scouting, read with IQ
Sim.prototype.famQ = function (D, k) { var f = this.d && this.d.fam; if (!f || !f.q || !D || (k && f.k !== k && !(k === 'scr' && (f.k === 'pnr' || f.k === 'screen')))) return 0; return f.q * clamp((D.r.diq - 60) / 35, 0.15, 1); };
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
