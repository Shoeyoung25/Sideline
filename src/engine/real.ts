// @ts-nocheck
/* engine.js: the V2 realism upgrades, behind the engine switch (Dec 3 2026).
   Off by default: with sim.rv false nothing here runs and no extra random number is drawn, so the game plays exactly like
   Classic V1 (tests/classic.js). On (E.REAL, or G.rv for one game), a possession gets:
   - a real shooting motion: the catch or the stop is the gather, the ball leaves the hands at a release time that depends on the
     shooter (about 0.6 s from catch to release, quicker for great shooters), and the shot is judged where the defense is at release;
   - a true arc: release height, entry angle and apex (about 15 to 16 ft on a three), and a flight time from that arc;
   - how a miss hits the rim (front, back, side, airball), chosen by the engine, and a rebound that comes off that rim;
   - offensive rebounds that depend on how far out the shot was, and free throws drawn by zone;
   - the possession chain: a defensive rebound or a steal starts the next trip in the open floor (transition), a make starts it set.
   Constants live in E.V2 (api.ts) and are calibrated by tests/engine2.js. Numbers and sources: docs/ENGINE_V2.md. */
import { Sim, bg } from './sim';
import { clamp, dist, h2w, hoop, pd, unit, w2h } from './core';
import { E } from './core';

var G32 = 32.2; // gravity, ft/s/s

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
  var gx = q.tx - q.x, gy = q.ty - q.y, gl = Math.sqrt(gx * gx + gy * gy); if (gl < 0.3) return dd;
  var v = (10 + q.r.spd / 99 * 6) * 0.97; if (q.cgo) v = Math.max(v, (E.V2.CLV0 + q.r.spd / 99 * E.V2.CLVK) * 0.97); /* he sees the sprint coming */ var m = Math.min(gl, v * avail), nx = q.x + gx / gl * m, ny = q.y + gy / gl * m;
  return dist(nx, ny, p.x, p.y);
};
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
// the help is waiting at the rim: a driver with touch floats it before he looks to kick (shotmakers most)
Sim.prototype.floater = function (H, fs) {
  if (fs.type !== 'short' || this.need3Now()) return false;
  var touch = clamp(((fs.type === 'short' ? (H.r.ins + H.r.mid) / 2 : H.r.mid) - 72) / 20, 0, 1), v = fs.ev + E.V2.FLOAT * (0.5 + touch) + 0.5 * this.readNoise(0.5);
  if (v < 1.0) return false;
  var o = this.o; H.driving = false; o.beats = null; o.opt = null; o.late = null;
  this.ev(H.name + (fs.type === 'short' ? ' stops short of the help and floats one.' : ' pulls up in front of the help.'), 'play'); this.shoot(H); return true;
};

// THE CUT THAT KEEPS GOING. A cutter who catches it on the run toward the rim with nobody between him and the basket and his man
// behind him does not stop to look or to shoot from where the ball met him: he takes the last steps to the rim (NBA cutters finish
// at the rim on most of these, and the stop gives the help time to recover). A shot blocker waiting at the rim does not stop him
// from going, he contests the finish (and the finish can still kick it out). A lane that is shut, or a man still in front of him,
// is left to the usual reads: he can pull up, float it or move it. Called in the first moments after a catch, V2 only.
Sim.prototype.cutThrough = function (H) {
  var o = this.o, t = this.t; if (H.dribbled || H.post || H.cutAt === H.catchT || t - (H.catchT || -9) > 0.25 || t - (this.orebT || -9) < 0.5 || this.need3Now() || o.ho || o.late || o.liveQ) return false; // a pass caught, not a rebound; a live call the coach just made wins
  H.cutAt = H.catchT; // one look per catch
  var hp = hoop(this.offTeam), d = pd(H, hp), v = Math.sqrt((H.vx || 0) * (H.vx || 0) + (H.vy || 0) * (H.vy || 0));
  if (d < V2CUT.D0 || d > V2CUT.D1 || v < V2CUT.V || this.sc < 0.8 + d / 12) return false; // the clock has to leave him time to get there and up
  if (((hp.x - H.x) * H.vx + (hp.y - H.y) * H.vy) / (d * v) < V2CUT.DIR) return false; // running at the rim, not across or away
  if (!this.beaten(H) || !this.laneOpen(H)) return false;
  var hl = w2h(this.offTeam, H.x, H.y); H.cutGo = t; o.opt = null; o.defer = null; o.endSh = -1; o.caught = -1; this.tag(16, H); this.ev(H.name + ' catches it in stride and keeps going to the rim.', 'play');
  o.beats = [[{ k: 'lay', s: H.slot, x: clamp(hl.hx * 0.15, -3, 3), y: 6.5 }]]; o.bi = 0; o.gen = true; if (!this.startBeat(0)) { o.beats = null; o.think = 0.2; } return true;
};
var V2CUT = { D0: 6.8, D1: 18, V: 6, DIR: 0.6 };

// ---------- the possession chain ----------
// How a trip ends decides how the next one starts (NBA 2025-26: after a make 15.2 s to the shot, after a defensive rebound 9.7,
// after a steal 6.9; transition is 15.6% of plays at 1.26 a play). The end of each trip is handed to the next one (G.chain).
Sim.prototype.chainOut = function () {
  var dn = this.done; if (!dn) return null;
  var k = dn.type === 'dreb' ? 'dreb' : dn.type === 'to' && dn.label === 'Steal' ? 'steal' : dn.type === 'make' ? 'make' : 'dead';
  var hp = hoop(this.offTeam), h = this.ball.h, pos = this.endPos || this.P.map(function (q) { return [q.x, q.y]; });
  return { k: k, team: this.defTeam, h: k === 'dreb' || k === 'steal' ? h : -1, long: k === 'dreb' && h >= 0 && dist(pos[h][0], pos[h][1], hp.x, hp.y) > 12, pos: pos.map(function (q) { return [Math.round(q[0] * 100) / 100, Math.round(q[1] * 100) / 100]; }) };
};
// called by startPossession once the trip is set up: after a defensive rebound or a steal the new offense may push it.
// Push (pace 'quick') always runs; Set it up (pace 'patient') walks it up into the half court as V1 does; normal pushes
// whenever the defense is not already back.
Sim.prototype.chainStart = function (po) {
  var c = this.chain, off = this.offTeam, self = this; this.startKind = 'set';
  if (!c || c.team !== off || !(c.k === 'dreb' || c.k === 'steal') || !c.pos || c.pos.length !== 10 || c.h < 0 || this.P[c.h].team !== off) return;
  var hpOld = hoop(1 - off), back = 0; for (var j = 0; j < 5; j++) { var q = c.pos[this.defTeam * 5 + j]; if (dist(q[0], q[1], hpOld.x, hpOld.y) > 47) back++; } // old offense already past half court on its way back
  var pace = po.pace || 'normal', push = pace === 'quick' || (pace !== 'patient' && (c.k === 'steal' || c.long || back <= E.V2.PUSH_BACK));
  if (!push) { this.startKind = 'setup'; return; }
  this.startKind = 'push';
  this.P.forEach(function (p, i) { p.x = p.tx = c.pos[i][0]; p.y = p.ty = c.pos[i][1]; p.cvx = p.cvy = 0; p.vx = p.vy = 0; p.stun = 0; p.spr = true; p.sp = 1; p.path = null; });
  this.ball.h = c.h; var H = this.P[c.h]; this.ball.x = H.x; this.ball.y = H.y; this.ball.z = 0; H.catchT = this.t; H.dribbled = true;
  var o = this.o; o.phase = 'trans'; o.inbPassed = true; o.trans = { t0: this.t, outlet: false, acted: false, steal: c.k === 'steal' }; o.think = c.k === 'steal' ? 0.1 : 0.35; // the rebounder turns and finds the outlet
  this.sc = E.CLOCK - (c.k === 'steal' ? 0.3 : 0.6);
  // lanes: the best handler takes the ball up, the two quickest wings sprint wide to the corners, a big runs to the rim, the other trails
  var offs = this.offs(), hd = offs.slice().sort(function (a, b) { return b.r.ply - a.r.ply; })[0], rest = offs.filter(function (q) { return q !== hd; });
  o.handler = hd.slot; var hx = w2h(off, H.x, H.y).hx, side = hx >= 0 ? 1 : -1;
  var wings = rest.slice().sort(function (a, b) { return (b.r.spd - b.r.size * 4) - (a.r.spd - a.r.size * 4); }).slice(0, 2), bigs = rest.filter(function (q) { return wings.indexOf(q) < 0; }).sort(function (a, b) { return b.r.size - a.r.size; });
  wings.sort(function (a, b) { return w2h(off, a.x, a.y).hx - w2h(off, b.x, b.y).hx; });
  var lane = function (p, x, y) { var w = h2w(off, x, y); p.tx = w.x; p.ty = w.y; };
  lane(wings[0], -21.5, 9); lane(wings[1], 21.5, 9); if (bigs[0]) lane(bigs[0], side * 2.5, 6.5); if (bigs[1]) lane(bigs[1], -side * 6, 27);
  var hyB = w2h(off, H.x, H.y).hy;
  if (hd === H) lane(H, side * 3, 24);
  else if (H.r.ply >= 72) lane(hd, -side * 17, Math.min(23, Math.max(9, w2h(off, hd.x, hd.y).hy))); // a rebounder who can handle it brings it himself: the guard runs the other lane (already ahead of it: he stays ahead)
  else { var hyG = w2h(off, hd.x, hd.y).hy, hyT = clamp(hyB - 10, 47, 70); lane(hd, side * 15, hyT > hyG + 3 ? hyG : hyT); } // the outlet: the guard comes to the ball's side, a step ahead of it (never back past where he already is)
  this.d.trans = true; this.ev(c.k === 'steal' ? 'Off the steal: they are out and running.' : 'Off the rebound, they push it up the floor.', 'play');
};
// the offense in the open floor: outlet, push, throw it ahead, and take what the numbers give; if the defense gets back, flow into
// the half court (the drawn play, with less on the clock)
Sim.prototype.updTrans = function (dt) {
  var o = this.o, T = o.trans, H = this.holder(), hp = hoop(this.offTeam), self = this, el = this.t - T.t0; if (!H) return;
  o.think -= dt; if (o.think > 0) return; o.think = 0.12;
  var hd = this.op(o.handler);
  if (H !== hd && !T.outlet && H.r.ply < 72 && pd(H, hp) > 50) { // the big who rebounded it gets it to the guard
    if (pd(H, hd) < 40 && this.passRisk(H, hd) < 0.2) { T.outlet = true; this.pass(H, hd); var w = h2w(this.offTeam, w2h(this.offTeam, H.x, H.y).hx > 0 ? -5 : 5, 27); H.tx = w.x; H.ty = w.y; o.think = 0.3; return; }
    if (el > 1) { T.outlet = true; var hg = w2h(this.offTeam, hd.x, hd.y), wg = h2w(this.offTeam, hg.hx >= 0 ? 17 : -17, Math.min(23, Math.max(9, hg.hy))); hd.tx = wg.x; hd.ty = wg.y; } // nobody got open for it: the big brings it and the guard runs ahead
  }
  if (H.tx === H.x && H.ty === H.y || dist(H.tx, H.ty, hp.x, hp.y) > 30) { var u = unit(hp.x, hp.y, H.x, H.y); H.tx = hp.x + u.x * 22; H.ty = hp.y + u.y * 22; H.tx = clamp(H.tx, 4, 46); } // push it at the top of the key
  var dH = pd(H, hp);
  if (dH > 26) { if (el > 0.4 && this.transition()) { T.acted = true; this.endTrans(false); } return; } // throw it ahead, or take it all the way when nobody is back
  if (this.transRead(H, el)) { T.acted = true; if (o.phase === 'trans') this.endTrans(false); return; } // a look worth taking: the layup, the open three, the pass to the man ahead
  if (dH < 19 || el > E.V2.TRANS_MAX || (el > 1.2 && dist(H.x, H.y, H.tx, H.ty) < 1.5)) { this.ev('The defense gets back. ' + H.name + ' pulls it out and sets it up.', 'i'); this.endTrans(true); }
};
// the read in the open floor: only the looks a break is for (the rim, a numbers drive, the man ahead, the trailer's open three);
// a pull-up two in transition is a bad shot, so it is never one of them
Sim.prototype.transRead = function (H, el) {
  var o = this.o, V = E.V2, hp = hoop(this.offTeam), self = this, best = null, bv = V.TRANS_BAR - Math.min(0.15, el * 0.03), noise = this.readNoise(Math.min(1, (H.r.oiq - 60) / 36));
  var si = this.shotInfo(H); if (si.type === 'rim' || (si.type === 'three' && si.d1 >= 4.5)) { var v0 = si.ev + noise * 0.5 + (si.type === 'three' ? tendT(H) + V.TRANS3 : 0); if (v0 > bv) { bv = v0; best = { k: 'sh' }; } }
  var dB = pd(H, hp), nO = 0, nD = 0; this.offs().forEach(function (q) { if (pd(q, hp) < dB + 4) nO++; }); this.defs().forEach(function (q) { if (pd(q, hp) < dB + 2) nD++; });
  if (nO - nD >= 2 || this.laneOpen(H)) { var dv = this.driveEV(H) + V.TRANS_DRV * Math.max(0, nO - nD) + noise * 0.5; if (dv > bv) { bv = dv; best = { k: 'drv' }; } } // numbers: attack the rim
  this.offs().forEach(function (T) { if (T === H) return; var L = self.passOpt(H, T, 0, false, 0.6); if (!L.seen || L.per > 0.2) return; if (L.typ === 'three') L.v += V.TRANS3; /* the trailer and the corner: the transition three */ if (L.v > bv) { bv = L.v; best = { k: 'pass', T: T, post: L.post }; } });
  if (!best) return false;
  if (best.k === 'sh') { this.shoot(H); return true; }
  if (best.k === 'pass') { this.pass(H, best.T); o.think = 0.3; return true; }
  this.fastBreak(H); return true;
};
function tendT(H) { return clamp((H.r.three - 80) * 0.006, -0.06, 0.06); } // a shooter likes his transition three
// end the break. set: nothing came of it, so set up the play; else something was taken and they play on from it (freelance)
Sim.prototype.endTrans = function (set) {
  var o = this.o; if (o.phase === 'trans') o.phase = 'run'; this.d.trans = false;
  this.offs().forEach(function (q) { q.spr = false; });
  if (set) { o.think = 0.2; o.drives = 0; o.passes = 0; this.offs().forEach(function (q) { if (q !== this.holder()) { q.tx = q.x; q.ty = q.y; } }, this); if (o.plays.length) this.loadPlay(0); else this.spaceOthers([]); }
  else { o.free = true; o.transHit = true; }
};
// the defense in the open floor: sprint back, the first man back takes the rim, the next stops the ball, the rest match up with
// whoever is nearest (cross-matches stay after the break: the matchups a coach then has to live with)
Sim.prototype.updDefTrans = function (dt) {
  var d = this.d, off = this.offTeam, hp = hoop(off), H = this.holder(), self = this, bx = this.ball.x, by = this.ball.y, dB = dist(bx, by, hp.x, hp.y);
  var defs = this.defs(), offs = this.offs(), ahead = defs.filter(function (q) { return pd(q, hp) < dB + 2; }).sort(function (a, b) { return pd(a, hp) - pd(b, hp); }), used = {}, tgt = {}, took = {};
  var cap = clamp(dB - 2, 8, 30); // nobody runs back up the floor to pick a man up: get below the ball (and inside 30 ft) first, then find him
  var guardSpot = function (M, gap) { var u = unit(M.x, M.y, hp.x, hp.y), r0 = Math.min(u.l - gap, M === H ? 1e9 : cap); if (M !== H && r0 < u.l - gap) return { x: hp.x - u.x * r0, y: hp.y - u.y * r0 }; return { x: M.x + u.x * gap, y: M.y + u.y * gap }; };
  var atk = offs.filter(function (q) { return q !== H; }).sort(function (a, b) { return pd(a, hp) - pd(b, hp); });
  if (ahead.length) { var R = ahead[0], near = atk[0]; used[R.slot] = 1; if (H && dB < 30 && ahead.length === 1) { tgt[R.slot] = guardSpot(H, Math.min(4, dB * 0.4)); took[R.slot] = H.slot; } else { var ub = unit(hp.x, hp.y, bx, by); tgt[R.slot] = { x: hp.x + ub.x * Math.min(8, dB * 0.4), y: hp.y + ub.y * Math.min(8, dB * 0.4) }; took[R.slot] = near && pd(near, hp) < 12 ? near.slot : -1; } } // protect the rim (one man back: he has to stop the ball)
  if (H && ahead.length > 1) { var S = null, sb = 1e9; ahead.forEach(function (q) { if (used[q.slot]) return; var dd = pd(q, H); if (dd < sb) { sb = dd; S = q; } }); if (S) { used[S.slot] = 1; var gs = guardSpot(H, dB > 30 ? 6 : 3.5); if (dB > 30) { var ub2 = unit(hp.x, hp.y, bx, by); gs = { x: hp.x + ub2.x * 28, y: hp.y + ub2.y * 28 }; } tgt[S.slot] = gs; took[S.slot] = H.slot; } } // stop the ball, meeting it at the top of the key
  atk.forEach(function (M) { if (Object.keys(took).some(function (k) { return took[k] === M.slot; })) return; var B = null, bd = 1e9; defs.forEach(function (q) { if (used[q.slot]) return; var dd = pd(q, M) + (pd(q, hp) < dB + 2 ? 0 : 15); if (dd < bd) { bd = dd; B = q; } }); if (B) { used[B.slot] = 1; tgt[B.slot] = guardSpot(M, 3); took[B.slot] = M.slot; } });
  defs.forEach(function (q) { if (!tgt[q.slot]) { var ub = unit(hp.x, hp.y, bx, by); tgt[q.slot] = { x: hp.x + ub.x * 10, y: hp.y + ub.y * 10 }; } });
  // the matchups that came out of it
  var free = [0, 1, 2, 3, 4].filter(function (m) { return !Object.keys(took).some(function (k) { return took[k] === m; }); }), asg = [];
  defs.forEach(function (q) { var m = took[q.slot]; asg[q.slot] = m != null && m >= 0 ? m : -1; });
  defs.forEach(function (q) { if (asg[q.slot] < 0) asg[q.slot] = free.shift(); });
  var okP = {}; asg.forEach(function (m) { okP[m] = 1; }); if (Object.keys(okP).length === 5) d.assign = asg;
  defs.forEach(function (q) { var g = tgt[q.slot], k = 1 - Math.exp(-dt / 0.12); q.tx += (clamp(g.x, 1, 49) - q.tx) * k; q.ty += (clamp(g.y, 1, 93) - q.ty) * k; q.sp = 1; q.spr = pd(q, hp) > dB - 4 || dist(q.x, q.y, g.x, g.y) > 10; q.mode = null; });
};

// ---------- named actions ----------
// Ghost: the screener runs up as if to screen and slips away before contact. Against a coverage that jumps the screen (hedge,
// trap, switch) his man has already left him; against a drop nobody bites.
Sim.prototype.ghost = function (S) {
  var d = this.d, G = this.guardOf(S), H = this.holder(); if (!G || !H || d.style === 'zone' || pd(S, H) > 16) return;
  var cov = d.style === 'switch' ? 'switch' : d.cover; if (cov !== 'hedge' && cov !== 'trap' && cov !== 'switch' && cov !== 'level') return;
  if (this.rand() < clamp(0.25 + (G.r.diq - 75) / 50, 0.05, 0.6)) return; // a sharp big reads the fake
  G.mode = 'hedge'; G.modeUntil = this.t + 0.8; G.reactUntil = this.t + 0.35; this.tag(3, S); this.ev(G.name + ' jumps out for a screen that never comes. ' + S.name + ' ghosts away.', 'play');
};

// what the V2 upgrades add to the public objects (tests/lib/fingerprint.js leaves them out when it compares with Classic V1)
E.V2_API = { E: ['REAL', 'V2'], Sim: ['releaseTime', 'gather', 'updGather', 'flight2', 'rimResult', 'missLanding', 'orbK', 'foulZone', 'puRoom', 'floater', 'chainOut', 'chainStart', 'updTrans', 'endTrans', 'updDefTrans', 'transRead', 'ghost', 'handLag', 'projDist', 'pumpFake', 'cutThrough', 'laneBody', 'passRoute', 'forceDrawn'] };
