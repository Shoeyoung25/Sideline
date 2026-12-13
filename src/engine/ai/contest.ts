// @ts-nocheck
// Copyright (c) 2026 Shuyang Fei. All rights reserved. Not licensed for use, copying or distribution; see LICENSE.
/* CONTESTING: where a defender's hand really is at release, how far a closeout gets, the pump fake (split from the engine files by topic, Dec 4 2026; code unchanged). */
import { E, clamp, closeoutSpeed, dist, pd, runSpeed, unit } from '../core';
import { Sim, bg } from '../sim';

// CONTESTS. A defender's hand follows his body: what bothers the shot at release is where he was a beat before it (HAND, about
// 0.2 s on a jumper), not where his feet land as the ball leaves. A man who has been in the shooter's face through the gather contests
// it in full; one still flying in at release gets the ground he covered only up to that beat. (V1, and V2 before Dec 3, gave a closing
// man back most of the ground he covered in the whole gather, so a shot with a defender right on him could still be scored wide open.)
Sim.prototype.handLag = function (G, lag) {
  var H = G.hist, at = this.t - lag, k = H.length - 1; while (k > 0 && H[k][0] > at) k--;
  var a = H[k], b = H[Math.min(H.length - 1, k + 1)]; if (a === b || at <= a[0]) return a[1].slice();
  var u = clamp((at - a[0]) / Math.max(1e-6, b[0] - a[0]), 0, 1); return a[1].map(function (v, j) { return v + (b[1][j] - v) * u; });
};
// The shooter reads the closeout: before he goes up, the distance that counts is where each defender will be a beat before the
// release (he is already running at his spot, and gets as far as his speed allows), so the look he judges is the look he will get.
// Used only for the man with the ball deciding to shoot, never at release.
Sim.prototype.projDist = function (q, p, tRel) {
  var avail = tRel - E.V2.HAND - 0.08 - Math.max(0, q.stun) * 0.8 - Math.max(0, (q.reactUntil || 0) - this.t); // 0.08: he has to get going
  var dd = pd(q, p); if (avail <= 0) return dd;
  var gx = q.tx - q.x, gy = q.ty - q.y, gl = Math.sqrt(gx * gx + gy * gy); if (gl < 1e-6) return dd;
  var v = runSpeed(q.r) * 0.97; if (q.cgo) v = Math.max(v, closeoutSpeed(q.r) * 0.97); /* he sees the sprint coming */
  // Nobody backs off a man rising to shoot. The distance that counts is the closest he comes on his way to his spot (never farther
  // than he stands now), but no closer than the ground he can cover before the release allows. Both parts only shrink as he gets
  // closer or the release gets slower, so a closer man, or a slower release, never makes the look more open (edge bank, tests/props.js).
  var ux = gx / gl, uy = gy / gl, a = clamp((p.x - q.x) * ux + (p.y - q.y) * uy, 0, gl);
  return Math.max(dd - v * avail, dist(q.x + ux * a, q.y + uy * a, p.x, p.y));
};

// PRICING A CONTEST (V2). Every defender's contest is priced on its own: his pressure, his badges (Challenger, Ace) and the shooter's
// counters against him (Mismatch, size). The shot pays the most expensive one, and never less than a wide-open look costs (OPEN0).
// Each man's price only grows as he closes, so the maximum does too: a closer defender never makes a shot easier. Shooting skill
// and Deadeye beat a hand, not the open floor, so they discount only the hand.
export function handCost(P, type) { return (Math.pow(P, 1.2) * E.CONTEST + E.SMOT * clamp((P - 0.7) / 0.3, 0, 1)) * (type === 'short' ? 0.6 : 1) * (type === 'three' ? E.V2.CK : 1); }
export function jumperCost(sim, p, defs, prK, Pd, type, add) {
  var r = p.r, B = E.V2.CTR, skr = type === 'three' ? r.three : type === 'mid' ? r.mid : (r.mid + r.ins) / 2;
  var sks = p.dribbled ? clamp((skr * 0.6 + r.hnd * 0.4 - 78) / 50, 0, 0.35) : clamp((skr - 80) / 80, 0, 0.15), ded = bg(p, 'ded'), aced = sim.aceOf === p.i;
  // one man's contest at pressure P: the hand (less the shooter's skill), less his counters, plus the man's own badges. Counters on one
  // contest stack the way badges do (the best in full, the next for half, the next a quarter).
  function price(P, q) { // (plain numbers, no lists: this runs ten times for every look at a shot)
    var f = clamp((E.SKFADE - P) / 0.35, 0, 1), h = handCost(P, type) * (1 - f * sks);
    var oDed = 0.14 * f * ded, oMini = q.r.hgt - r.hgt >= 3 ? B.mini * bg(p, 'mini') : 0, oMis = Math.abs(q.r.size - r.size) >= 0.8 ? B.mis * bg(p, 'mis') : 0;
    var dCha = 0.25 * bg(q, 'cha'), dAce = aced ? B.ace * bg(q, 'ace') : 0, So = stack3(oDed, oMini, oMis), Sd = stack2(dCha, dAce);
    return { c: h * (1 - So) * (1 + Sd), h: h, q: q, oDed: oDed, oMini: oMini, oMis: oMis, dCha: dCha, dAce: dAce, So: So, Sd: Sd };
  }
  var best = null, gen = null, k, x;
  for (k = 0; k < 5; k++) {
    if (prK[k] > 0) { x = price(prK[k], defs[k]); if (!best || x.c > best.c) best = x; }
    if (Pd > 0) { x = price(Pd, defs[k]); if (!gen || x.c < gen.c) gen = x; } // pressure the floor adds on top of the men (a denier, a known action, a switch, a must-have three): priced with his best counter, so it can only add
  }
  var w = best && (!gen || best.c >= gen.c) ? best : gen, hand = w ? w.c : 0, c = Math.max(-E.V2.OPEN0, hand);
  if (w && hand > -E.V2.OPEN0) { // which badges mattered, for the game to show (priced here, so the shot's own badge pile leaves them out)
    var so = w.h * w.So * (1 + w.Sd), sd = w.h * (1 - w.So) * w.Sd, to = 0, td = 0;
    var woff = [['ded', p, w.oDed], ['mini', p, w.oMini], ['mis', p, w.oMis]], wdfn = [['cha', w.q, w.dCha], ['ace', w.q, w.dAce]];
    woff.forEach(function (e) { to += e[2]; }); wdfn.forEach(function (e) { td += e[2]; });
    woff.forEach(function (e) { if (e[2] > 0) add(e[1], e[0], so * e[2] / to, true); }); wdfn.forEach(function (e) { if (e[2] > 0) add(e[1], e[0], sd * e[2] / td, true); });
  }
  return { c: c, hand: hand };
}
// Bonuses on one contest stack like badges: the biggest in full, the next for half, the next a quarter, at most 0.9 in all.
// (Sorted by hand and summed in the same order as a sorted list would be, so the numbers are the same to the last bit.)
function stack2(a, b) { return Math.min(0.9, b > a ? 0 + b + a * 0.5 : 0 + a + b * 0.5); }
function stack3(a, b, c) {
  var t; if (b > a) { t = a; a = b; b = t; } if (c > b) { t = b; b = c; c = t; if (b > a) { t = a; a = b; b = t; } }
  return Math.min(0.9, 0 + a + b * 0.5 + c * 0.25);
}
// A jumper's free throws come with the hand: none on a look that costs no more than an open one, the zone's full rate F (FOUL_MID,
// FOUL_THREE, FOUL_SHORT) from a tight one (pressure FT_P, about 2.5 ft). The rate never climbs faster than the contest takes points
// away, so the contact a closer man brings never makes the try worth more than it was (a floater, hurt least by a hand, ramps slowest).
export function jumperContact(hand, type, F, ftv, pm, pts) {
  var o = -E.V2.OPEN0, span = Math.max(handCost(E.V2.FT_P, type) - o, F * (ftv - pm * pts) / (pts * Math.max(0.05, 1 - F)));
  return F * clamp((hand - o) / Math.max(1e-6, span), 0, 1);
}
// At the rim the finisher's counters (Limitless, Physical, Giant Slayer, Post spin, size, strength) take a share of the first man's
// contest at any distance, and Wall and Ace add to it. No counter switches on at a line on the floor.
export function rimCounters(sim, p, n1, rc1, add) {
  if (!n1 || rc1 <= 0) return rc1;
  var r = p.r, B = E.V2.CTR, x, aced = sim.aceOf === p.i;
  x = rc1 * 0.1 * bg(p, 'lmx'); rc1 -= x; add(p, 'lmx', x);
  x = rc1 * B.phy * bg(p, 'phy'); rc1 -= x; add(p, 'phy', x);
  if (n1.r.hgt - r.hgt >= 4) { x = rc1 * B.gia * bg(p, 'gia'); rc1 -= x; add(p, 'gia', x); }
  if (p.dribbled) { x = rc1 * B.pos * bg(p, 'pos'); rc1 -= x; add(p, 'pos', x); }
  if (Math.abs(n1.r.size - r.size) >= 0.8) { x = rc1 * B.mis * bg(p, 'mis'); rc1 -= x; add(p, 'mis', x); }
  rc1 *= 1 - clamp((r.str - n1.r.str) * B.str, -0.2, 0.2); // a stronger finisher goes through the contact
  x = rc1 * B.wal * bg(n1, 'wal'); rc1 += x; add(n1, 'wal', x);
  if (aced) { x = rc1 * B.acer * bg(n1, 'ace'); rc1 += x; add(n1, 'ace', x); }
  return rc1;
}
// the pump fake: a beat before he lets it go, a shooter who sees a man flying at him who will bother it far more than he thought
// puts the ball down instead. A man flying at him at full speed cannot stop: he goes by, and the shooter gets the drive or a step-in.
Sim.prototype.pumpFake = function (G, p) {
  G.pf = true; if (G.type === 'rim' || p.post || this.sc < 2.5 || this.need3Now() || (this.o && this.o.forced)) return false;
  var dl = this.handLag(G, 0), k, F = null, fv = 0;
  for (k = 0; k < 5; k++) { var q = this.dp(k), u = unit(q.x, q.y, p.x, p.y), vc = (q.vx || 0) * u.x + (q.vy || 0) * u.y; if (dl[k] < 4.2 && vc > fv && G.d0[k] - dl[k] > 1.5) { fv = vc; F = q; } }
  if (!F || fv < E.V2.PFV) return false; // nobody closing hard: he shoots it
  var si = this.shotInfo(p); if (si.d1 > 3.2 || si.ev > G.ev + 0.1) return false; // the hand will not be in his face after all
  var iq = clamp((p.r.oiq - 60) / 36, 0, 1); if (this.rand() > 0.15 + 0.6 * iq) return false; // a smart shooter feels it coming
  this.gath = null; p.dribbled = true; p.catchT = this.t; F.stun = Math.max(F.stun, clamp(0.3 + (fv - 7) * 0.04 - (F.r.diq - 75) * 0.004, 0.25, 0.55)); F.trailUntil = this.t + 0.6;
  this.tag(3, p); this.ev(p.name + ' pump fakes and ' + F.name + ' flies by.', 'play'); (this.st.pf = this.st.pf || []).push(1);
  var o = this.o; o.beats = null; o.opt = null; o.late = null; o.defer = null; o.free = true; o.think = 0.08; return true;
};
