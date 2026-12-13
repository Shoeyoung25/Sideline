// @ts-nocheck
// Copyright (c) 2026 Shuyang Fei. All rights reserved. Not licensed for use, copying or distribution; see LICENSE.
/* ball flight: true arcs, how a shot meets the rim, where a miss comes off, gravity for passes (split from the engine files by topic, Dec 4 2026; code unchanged). */
import { sk } from '../ai/vision';
import { E, clamp, dist, hoop, unit } from '../core';
import { Sim } from '../sim';

export var G32 = 32.2; // gravity, ft/s/s
// the peak of a shot: a parabola from height z0 to the rim (z1) d feet away that enters at `entry` degrees below level
export function arcApex(z0, z1, d, entry) {
  var T = Math.tan(entry * Math.PI / 180), H = z1 - z0, b = -(H + T * d) / (d * d), a = -T - 2 * b * d;
  if (b >= 0) return Math.max(z0, z1); var x = -a / (2 * b); return x <= 0 ? Math.max(z0, z1) : z0 + a * x + b * x * x;
}
// height at fraction u of a parabola from z0 to z1 that peaks at apex (the same curve the contract's flightAt draws)
export function arcZ(z0, z1, apex, u) {
  var a = Math.max(apex, z0, z1), r0 = Math.sqrt(a - z0), r1 = Math.sqrt(a - z1), s = r0 + r1 > 0 ? r0 / (r0 + r1) : 0.5;
  return u <= s ? a - (a - z0) * Math.pow((s - u) / (s || 1), 2) : a - (a - z1) * Math.pow((u - s) / ((1 - s) || 1), 2);
}
// ---------- the ball in the air ----------
// release height, entry angle, apex and flight time for a shot, and how it meets the rim (chosen now, so the rebound and the
// drawing agree). Real numbers: release a bit above the head; 45 degrees into the rim is ideal (Noah), flat shots clank the front.
Sim.prototype.flight2 = function (f, p, s, dunk) {
  var r = p.r, hgt = (r.hgt || 79) / 12, d = Math.max(1, s.dist), V = E.V2, P = 1 - s.open;
  var z0 = dunk ? 10.8 /* put down through the rim from above it: a dunk never rises */ : s.type === 'rim' ? hgt + 1.8 : hgt * 1.2 + 0.4, entry;
  if (dunk) entry = 80;
  else if (s.type === 'rim') entry = 55 + (this.rand() - 0.5) * 6;
  else if (s.type === 'short') entry = (p.driving || p.dribbled ? 54 : 48) + (this.rand() - 0.5) * 6; // a floater goes up high over the help
  else { var sk = s.type === 'three' ? r.three : r.mid; entry = clamp(V.ENTRY + (sk - 80) * 0.12 - (p.dribbled ? 1.5 : 0) - P * 5 - Math.max(0, d - 25) * 0.6 + (this.rand() - 0.5) * 5, 36, 52); } // a hand in his face or a deep one flattens it
  var apex = dunk ? z0 : arcApex(z0, 10, d, entry), dur = dunk ? 0.22 : Math.sqrt(2 * Math.max(0.05, apex - z0) / G32) + Math.sqrt(2 * Math.max(0.05, apex - 10) / G32);
  f.z0 = Math.round(z0 * 100) / 100; f.apex = Math.round(apex * 100) / 100; f.entry = Math.round(entry * 10) / 10; f.dur = Math.max(0.2, dur); f.g0 = this.relG0 != null ? this.relG0 : this.t; this.relG0 = null;
  f.result = this.rimResult(f, s, entry);
  (this.st.arc = this.st.arc || []).push([s.type, f.apex, Math.round(f.dur * 100) / 100, f.entry]);
};
// make: a swish or in off the rim. Miss: flat shots and long ones catch the front rim, high soft ones the back, a hand forces
// the odd one off the side; a heavily contested shot from distance can fall short entirely. A blocked shot never reaches the rim.
Sim.prototype.rimResult = function (f, s, entry) {
  if (f.blocked) return 'blocked';
  var u = this.rand();
  if (f.make) return s.type === 'rim' || f.label === 'dunk' ? 'rim-in' : u < 0.3 + 0.35 * s.pm + (entry - 44) * 0.01 ? 'swish' : 'rim-in';
  if (s.type !== 'rim' && s.d1 < 2.6 && s.dist > 15 && u < 0.05) return 'airball';
  var front = clamp(0.45 + (44 - entry) * 0.03 + (1 - s.open) * 0.1, 0.25, 0.7), back = clamp(0.35 - (44 - entry) * 0.02, 0.15, 0.55);
  var v = this.rand() * (front + back + 0.18); return v < front ? 'front-rim' : v < front + back ? 'back-rim' : 'side-rim';
};
// where the miss comes off, from how it hit the rim (Goldsberry: most land within 8 ft, threes carom long; the weak side on a
// miss from the side). Returns the landing point and the ball's height off the rim.
Sim.prototype.missLanding = function (f) {
  var hp = hoop(this.offTeam), sd = dist(f.fx, f.fy, hp.x, hp.y), us = unit(hp.x, hp.y, f.fx, f.fy), sgn = this.offTeam === 0 ? -1 : 1, res = f.result, rr, ux, uy, z0 = 10;
  var spread = function (self, a) { var ang = (self.rand() - 0.5) * a, c = Math.cos(ang), s = Math.sin(ang); var x = ux * c - uy * s, y = uy * c + ux * s; ux = x; uy = y; };
  ux = us.x; uy = us.y;
  if (res === 'blocked') { var ob = { x: f.fx + (hp.x - f.fx) * 0.25, y: f.fy + (hp.y - f.fy) * 0.25 }; ux = us.x; uy = us.y; spread(this, 2.4); rr = 3 + this.rand() * 5; return { fx: ob.x, fy: ob.y, x: clamp(ob.x + ux * rr, 2, 48), y: clamp(ob.y + uy * rr, 1.5, 92.5), z0: 7 }; }
  if (res === 'airball') { var bx = hp.x + (hp.x - f.fx) / Math.max(1, sd) * 3, by = hp.y - sgn * 3.5; return { fx: hp.x, fy: hp.y, x: clamp(bx + (this.rand() - 0.5) * 4, 2, 48), y: clamp(by, 1.5, 92.5), z0: 6 }; }
  if (res === 'front-rim') { spread(this, 1.4); rr = 2 + sd * 0.12 + this.rand() * 3; } // back toward the shooter, short
  else if (res === 'back-rim') { spread(this, 1.9); rr = 4 + sd * 0.25 + this.rand() * 5; z0 = 11; } // up off the back iron and long, mostly back out toward the shot
  else { ux = -us.x; uy = us.y; if (Math.abs(us.x) < 0.3) ux = (this.rand() < 0.5 ? -1 : 1) * 0.7; var l = Math.sqrt(ux * ux + uy * uy) || 1; ux /= l; uy /= l; spread(this, 1.0); rr = 3 + sd * 0.14 + this.rand() * 3.5; } // off the side of the rim: the weak side
  if (uy * sgn < 0.15) uy = 0.15 * sgn; // never behind the backboard
  return { fx: hp.x, fy: hp.y, x: clamp(hp.x + ux * rr, 2, 48), y: clamp(hp.y + uy * rr, 1.5, 92.5), z0: z0 };
};
// the offense's share of a rebound by how far out the shot was (NBA: about 35% on misses inside 4 ft, 17% from 13 to 21 ft,
// 25% on threes), as a weight on the offense's rebounders
Sim.prototype.orbK = function () {
  var ls = this.lastShot, V = E.V2; if (!ls || ls.tank) return 1;
  var d = ls.dist != null ? ls.dist : 15;
  return d < 5 ? V.ORB_RIM : d < 12 ? V.ORB_SHORT : ls.type === 'three' ? V.ORB_THREE : V.ORB_MID;
};
// the apex of a flight from z0 to z1 that takes T seconds under real gravity (none above the higher end when it must be thrown down)
export function apexFor(z0, z1, T) { var C = T * Math.sqrt(G32 / 2), lo = Math.max(z0, z1), a = lo, b = lo + 40, k; if (Math.sqrt(lo - Math.min(z0, z1)) >= C) return lo; for (k = 0; k < 40; k++) { var m = (a + b) / 2; if (Math.sqrt(m - z0) + Math.sqrt(m - z1) > C) b = m; else a = m; } return a; }
