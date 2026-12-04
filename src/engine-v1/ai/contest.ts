// @ts-nocheck
/* CONTESTING: where a defender's hand really is at release, how far a closeout gets, the pump fake (split from the engine files by topic, Dec 4 2026; code unchanged). */
import { E, clamp, dist, pd, unit } from '../core';
import { Sim } from '../sim';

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
