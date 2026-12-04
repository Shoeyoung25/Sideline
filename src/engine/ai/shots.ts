// @ts-nocheck
/* SHOT VALUE: the look (openness) and the make chance of a shot, the shooting motion, fouls by zone, shot habits, a catch's value (split from the engine files by topic, Dec 4 2026; code unchanged). */
import { sk } from './vision';
import { E, clamp, dist, hoop, pd, unit, w2h } from '../core';
import { jumperCost, jumperContact, rimCounters } from './contest';
import { Sim, bg, stackCut } from '../sim';

// ---------- the shooting motion ----------
// How long from the moment he decides (or catches it) until the ball leaves his hands. A catch and shoot runs about 0.6 s from the
// catch in the NBA (a quick release like Curry's about 0.4); the time he already spent deciding counts toward it, because the catch
// is the gather. A pull-up is the stop and the rise; a layup is the last step.
Sim.prototype.releaseTime = function (p, s) {
  var r = p.r, V = E.V2, t = this.t;
  if (s.type === 'rim') return { g: s.qd > 0.5 ? V.REL_DUNK : V.REL_RIM, g0: t };
  if (p.post) return { g: V.REL_POST, g0: t };
  var sk = s.type === 'three' ? r.three : s.type === 'mid' ? r.mid : (r.mid + r.ins) / 2;
  var full = clamp(V.REL_CS - (sk - 80) * V.REL_SK - 0.03 * bg(p, 'ded') - 0.02 * bg(p, 'smo'), V.REL_MIN, V.REL_MAX);
  if (p.dribbled) { var pu = clamp(V.REL_PU - (sk - 80) * V.REL_SK * 0.6, 0.24, 0.5); if (s.type === 'short') pu *= 0.85; return { g: pu, g0: t }; } // stop and rise (a floater is quicker)
  var e = clamp(t - (p.catchT != null ? p.catchT : t), 0, full); // already in his hands this long: the catch was the start of the gather
  return { g: Math.max(V.REL_LEFT, full - e), g0: t - e };
};
// he has decided to shoot: hold the ball through the gather and the rise, then release (updGather calls shoot() again)
Sim.prototype.gather = function (p, s) {
  var R = this.releaseTime(p, s), g = R.g;
  if (this.sc - 0.05 < g) g = Math.max(0.06, this.sc - 0.05); // the clock is going: he gets it off however he can
  var self = this; this.gath = { i: p.i, at: this.t + g, g0: R.g0, t0: this.t, type: s.type, d1: s.d1, ev: s.ev, d0: this.defs().map(function (q) { return pd(q, p); }) }; this.gath.hist = [[this.t, this.gath.d0]];
  if (s.type !== 'rim') { p.tx = p.x; p.ty = p.y; p.driving = false; p.path = null; } // a jumper stops and rises; a layup keeps its last step
  if (!p.dribbled && s.type !== 'rim' && !p.post) this.gath.rel = this.t + g - R.g0; // catch to release on a catch and shoot, for the calibration test // catch (or stop) to release, for the calibration test
};
Sim.prototype.updGather = function () {
  var G = this.gath, p = this.P[G.i]; if (this.ball.h !== p.i || this.done) { this.gath = null; return; } // he lost it in the gather
  G.hist.push([this.t, this.defs().map(function (q) { return pd(q, p); })]);
  if (this.t < G.at) { if (!G.pf && this.t >= G.at - 0.24) this.pumpFake(G, p); return; }
  this.gath = null; if (G.rel != null) (this.st.rel = this.st.rel || []).push(G.rel); // catch to release on a catch and shoot, for the calibration test (a pump fake never released)
  this.relNow = true; this.relG0 = G.g0; this.relDL = this.handLag(G, G.type === 'rim' ? E.V2.HAND_RIM : E.V2.HAND); try { this.shoot(p); } finally { this.relNow = false; this.relDL = null; }
};
// free throws drawn by zone (NBA: rim 21.5% of shots, short mid 11.5%, long mid 5.7%, threes about 1.5%): contact still needs a
// defender near him, a strong finisher draws more
Sim.prototype.foulZone = function (type, d1, r, n1, dist0) {
  var V = E.V2, near = clamp((5.5 - d1) / 3, 0, 1);
  if (type === 'rim') return near * (V.FOUL_RIM + Math.min(0.1, r.fta * 0.011) + clamp((r.str - 75) * 0.0015, -0.03, 0.03) - 0.012 * bg(n1, 'wal'));
  if (type === 'short') return near * (V.FOUL_SHORT + Math.min(0.05, r.fta * 0.005));
  if (type === 'mid') return near * V.FOUL_MID;
  return near * V.FOUL_THREE;
};
// ---------- the shot diet ----------
// Real offenses take 30% of their shots from mid-range (22.5% short, 7.5% long); V1 takes 12%. The reason is the drive that
// meets help: an NBA driver pulls up or floats it far more often than he kicks it out. How much room a pull-up needs:
Sim.prototype.puRoom = function (s) { return s.type === 'short' ? E.V2.PU_D1S : this.sc > 6 ? 3.4 : 2.8; }; // long twos as V1 (already about the NBA's 7.5%)
Sim.prototype.catch3 = function (H, T) { var e = this.catchEV(H, T), hp = hoop(this.offTeam), h = w2h(this.offTeam, T.x, T.y), three = pd(T, hp) >= 23.75 || (Math.abs(h.hx) >= 22 && h.hy < 14.2); return three ? e : -5; }; // only a catch beyond the arc counts
// V2: a habit is a lean toward his kind of shot when it is there, not a reason to shoot over a hand. The lean toward the three
// fades as the closeout arrives (gone with a man about 2.5 ft away, in full from about 4.5 ft), so a shooter's appetite for threes
// does not outweigh a contest (Shuyang, Dec 4 2026: players pulled up from three without weighing contests).
export function tendS(sim, p, s) { var t = tend(p, s.type); return sim.rv && s.type === 'three' && t > 0 ? t * clamp((s.d1 - E.V2.HABD) / 2, 0, 1) : t; }
// shot tendencies (data.js: where each player really shoots from): a small pull toward his own habits, in points per shot
export function tend(p, type) {
  var r = p.r; if (r.t3 == null) return type === 'three' ? E.HAB3 : 0;
  return (type === 'three' ? E.HAB3 : type === 'mid' ? E.HABM : 0) + E.TEND * (type === 'three' ? r.t3 - 0.417 : type === 'rim' ? r.tr - 0.227 : type === 'mid' ? r.tm - 0.153 : (r.tr + r.tm) / 2 - 0.190); // centred on the pool's average player (151 players, Dec 1 2026), so only a lean away from the average shows
}
Sim.prototype.catchEV = function (H, T) {
  var l0 = pd(H, T), fl = l0 / 38 + Math.max(0, l0 - 24) / 70 + 0.42, close = Math.max(0, fl - 0.22) * 11.5, sw0 = clamp((30 - l0) / 10, 0, 1); /* the man guarding the passer needs a beat to leave him on a quick swing (E.CLOSE0 s, less on a long pass he sees coming): see cbG below */
  // a cutter is judged where the ball will meet him, not where he is now (the lead pass): his man comes along only if he is with him
  var mx = 0, my = 0, G = null, sp = Math.min(26, Math.sqrt(T.vx * T.vx + T.vy * T.vy)), left = dist(T.x, T.y, T.tx, T.ty), zone = this.d && this.d.style === 'zone';
  if (sp > 7 && left > 2 && !T.scrPending) { var u = unit(T.x, T.y, T.tx, T.ty); G = this.guardOf(T); if (G && !zone && (pd(G, T) > 5 || G.reactUntil > this.t || G.stun > 0.2)) G = null; var go = G ? Math.min(left, sp * fl) : left; mx = u.x * go; my = u.y * go; } // a man who has lost his defender is led all the way to his spot (in a zone the next defender is always waiting)
  if (mx || my) { var l1 = dist(H.x, H.y, T.x + mx, T.y + my); fl = l1 / 38 + Math.max(0, l1 - 24) / 70 + 0.42; close = Math.max(0, fl - 0.22) * 11.5; sw0 = clamp((30 - l1) / 10, 0, 1); } // the ball travels to where he will be
  T.x += mx; T.y += my; if (G) { G.x += mx * 0.85; G.y += my * 0.85; }
  var HG = this.d && this.d.style !== 'zone' ? this.guardOf(H) : null; if (HG && pd(HG, H) < 6) { this.cbG = HG; this.cbC = Math.max(0, close - E.CLOSE0 * 11.5 * sw0); }
  var was = T.dribbled; T.dribbled = false; var s = this.shotInfo(T, close), s0 = this.shotInfo(T); T.dribbled = was; this.cbG = null;
  T.x -= mx; T.y -= my; if (G) { G.x -= mx * 0.85; G.y -= my * 0.85; }
  this.cOpen = s0.open; this.cType = s0.type; this.cSi = s; this.cTag = 0; /* the shot he will have at the catch, closeout included: the passer's read of it (ai/decide.ts mateRead) */ // how open he is where the ball will meet him, as the passer sees it now (before the closeout): the read that leaves a drawn play
  if (s.type === 'rim' && this.d && this.d.help !== 'none') { var hpT = hoop(this.offTeam), G0 = this.guardOf(T), tag = 0; var tN = this.t; this.defs().forEach(function (q) { if (q !== G0 && q.stun <= 0.1 && pd(q, hpT) < 9) tag = E.TAG; else if (q === G0 && q.mode === 'drop' && q.modeUntil > tN && pd(q, hpT) < pd(T, hpT) + 1) tag = Math.max(tag, E.TAG * 0.8); }); /* the big in a drop is already waiting in front of his roller */ if (G0 && this.d.fam && (this.d.fam.k === 'pnr' || this.d.fam.k === 'cut')) tag = Math.max(tag, E.TAG * 0.9 * this.famQ(G0)); /* they have been beaten at the rim by this kind of action all night: the help is already loaded toward it */ this.cTag = tag; return s.ev - tag + 0.5 * tend(T, 'rim'); } // a help defender sitting at the rim tags the roller or cutter: the read goes on to the next man
  return s.ev + 0.5 * tendS(this, T, s);
};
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
  var rim0 = type === 'rim', n1 = null, n2 = null, P1 = 0, P2 = 0, k, dd, sk, pr, q, beaten = false, prK = [0, 0, 0, 0, 0], C1 = 0, C2 = 0, ov; // V2 prices each man's contest on its own (ai/contest.ts)
  for (k = 0; k < 5; k++) {
    q = defs[k]; dd = pd(q, p); if (this.relDL && this.relDL[k] > dd) dd = this.relDL[k]; /* V2: his hand is where he was a beat before the release (ai/contest.ts handLag) */ else if (tRel != null) dd = this.projDist(q, p, tRel); /* V2: deciding to shoot, he reads the closeout */ if (closeBy) dd = Math.max(rim0 ? 0.9 : 1.3, dd - (q === this.cbG ? this.cbC : closeBy));
    var st0 = q.stun > 0.15 ? (rim0 ? 0.6 : 0.3) : q.trailUntil > this.t ? (rim0 ? 0.5 * (1 - 0.5 * bg(q, 'hfd')) : 0.25) : 0;
    ov = !!(this.rv && p.over && this.t - p.overT < E.V2.OVER_T && p.over.indexOf(q.i) >= 0 && !(d > 2.5 && (q.x - p.x) * (hp.x - p.x) + (q.y - p.y) * (hp.y - p.y) < 0));
    if ((d > 2.5 && (q.x - p.x) * (hp.x - p.x) + (q.y - p.y) * (hp.y - p.y) < 0) || ov) st0 += rim0 ? 1.0 : 0.3; /* V2: a man the lob went over is behind the catcher until he recovers (ai/contest.ts) */ // on the wrong side of the shooter: he can still reach, just not square up
    if (!rim0) st0 = Math.min(st0, 0.45); // a jumper is contested from behind too: the man chasing over the screen gets a hand up from the side or the back, it just bothers it a little less
    var reach = clamp((q.r.hgt - r.hgt) * 0.04 + ((q.r.vert || 75) - 75) * 0.02, -0.6, 0.9); // feet of extra reach: a taller, bouncier man gets there from farther
    if (rim0) { sk = clamp(1 + ((q.r.rim * 0.65 + q.r.blk * 0.35) - 65) / 40 * 0.25 + (q.r.str - r.str) * 0.002, 0.6, 1.25); pr = clamp((5 + reach - dd - st0) / 3.2, 0, 1) * sk; }
    else { sk = clamp(1 + (q.r.pd - 65) / 40 * 0.3, 0.75, 1.2); pr = clamp((6 + reach - dd - st0) / 4.5, 0, 1) * sk; }
    pr = Math.min(1, pr); prK[k] = pr;
    if (this.rv && rim0) { var pc = ov ? Math.min(1, clamp((5 + reach - dd - st0 + 1.0) / 3.2, 0, 1) * sk) : pr; if (pc > C1) { C2 = C1; C1 = pc; } else if (pc > C2) C2 = pc; } // V2: the man the lob went over cannot block it, but he can still foul it from behind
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
  function add(who, id, v, priced) { if (v > 0.0001) cr.push(priced ? [who.i, id, v, 1] : [who.i, id, v]); return v; } // remembers which badge mattered, so the game can show it
  if (type === 'rim') {
    pm = E.RIM0 + (r.ins - 75) * 0.006;
    var rc1 = E.RIMK * P1, rc2 = Math.max(0, E.RIMK * P - rc1); // the first man's share of the contest and the help's
    if (rc1 > 0 && n1) { x = rc1 * 0.22 * bg(n1, 'pat'); rc1 += x; add(n1, 'pat', x); }
    if (rc2 > 0 && n2) rc2 *= 1 + 0.22 * bg(n2, 'pat');
    if (this.rv) { rc1 = rimCounters(this, p, n1, rc1, add); if (n2) rc2 = rimCounters(this, p, n2, rc2, add); } // V2: the finisher's counters take a share of each man's contest, at any distance, so who counts as first and who as help does not change what the contact costs (ai/contest.ts)
    else if (d1 < 3.6 && n1) {
      x = rc1 * 0.1 * bg(p, 'lmx'); rc1 -= x; add(p, 'lmx', x);
      x = rc1 * 0.09 * bg(p, 'phy'); rc1 -= x; add(p, 'phy', x + 0.004 * bg(p, 'phy'));
      x = 0.02 * bg(n1, 'wal'); rc1 += x; add(n1, 'wal', x);
    }
    var craft = clamp((r.ins * 0.4 + r.hnd * 0.6 - 82) / 40, 0, 0.3) * (0.5 + 0.5 * clamp((E.SKFADE - P) / 0.35, 0, 1)); // a body takes half of it away: the reverse and the euro step still get around some of it // finishing craft: the guard's reverse, euro step and floater-touch layup get it around a hand that a straight-up finish does not
    cost = (rc1 + rc2) * (1 - craft); pm -= cost + (this.d && this.d.style === 'zone' ? E.ZRIM * (this.d.zlow || 1) : 0);
    if (!this.rv && p.dribbled && d1 < 4) pm += add(p, 'pos', 0.012 * bg(p, 'pos'));
    if (!p.dribbled) pm += add(p, 'ris', 0.016 * bg(p, 'ris'));
    if (o && (o.caught || this.t - (this.orebT || -9) < 3)) pm += add(p, 'aer', 0.02 * bg(p, 'aer'));
    if (p.post) pm += add(p, 'hok', 0.012 * bg(p, 'hok'));
    if (!this.rv && n1 && d1 < 4 && n1.r.hgt - r.hgt >= 4) pm += add(p, 'gia', 0.018 * bg(p, 'gia'));
    pm += ((r.vert || 75) - 75) * 0.0012; // leapers finish
    if (!this.rv && d1 < 3.2 && n1) pm += clamp((r.str - n1.r.str) * 0.0013, -0.04, 0.045); // a stronger finisher goes through the contact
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
    var c = 0, pm0 = 0, hand = 0;
    if (this.rv) { var J = jumperCost(this, p, defs, prK, P, type, add); c = J.c; hand = J.hand; } // V2: each man's contest priced on its own; wide open is the floor (ai/contest.ts)
    else if (P <= 0) c = this.rv ? -E.V2.OPEN0 : -0.03; // V2: wide open threes run about .387 in the NBA (V1 .427)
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
  if (this.rv) pf = type === 'rim' ? this.foulZone(type, Math.min(d1, 1.5 + 4.5 * (1 - C1) * (1 - hlp * C2)), r, n1, d) : jumperContact(hand, type, this.foulZone(type, 2.5, r, n1, d), 2 * r.ft, Math.max(0.08, pm), pts); // V2: free throws drawn by zone; on a jumper the contact comes with the hand (ai/contest.ts)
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
  if (!this.rv && n1 && d1 < 5) { // V2 prices these inside each man's contest (ai/contest.ts)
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
    var so = [], sdv = [], ci; for (ci = 0; ci < cr.length; ci++) if (!cr[ci][3]) (this.P[cr[ci][0]].team === this.offTeam ? so : sdv).push(cr[ci][2]);
    var co = stackCut(so), cd = stackCut(sdv); pm -= co; /* V2: badges priced inside a contest stack there (ai/contest.ts) */ pm += cd; cr.cut = [co, cd];
  }
  if (this.rv && this.use && this.use[p.slot] > E.V2.USE0) pm -= E.V2.USE * (this.use[p.slot] - E.V2.USE0); // V2 usage curve: the more of the team's shots he takes, the more the defense loads up and the worse each one gets (Skinner)
  pm = clamp(pm, 0.08, 0.92);
  var ev = (1 - pf) * pm * pts + pf * 2 * r.ft;
  return { at: [Math.round(h.hx * 2) / 2, Math.round(h.hy * 2) / 2], dnS: dnS, knS: knS, cost: cost, open: 1 - P, beaten: beaten, qd: qd || 0, pmL: pmL, pmD: pmD, ev: ev, pm: pm, pts: pts, pf: pf, type: type, d1: d1, dr: near0, nr: nr, n1: n1, dist: d, cr: cr, corner: isThree && Math.abs(h.hx) >= 20 && h.hy < 14.5 };
};
