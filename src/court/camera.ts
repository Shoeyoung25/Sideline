// Copyright (c) 2026 Shuyang Fei. All rights reserved. Not licensed for use, copying or distribution; see LICENSE.
/* The court camera. Studio Ink looks straight down from high above the floor, with enough perspective that a jump, a lob
   or a shot reads as coming a little closer. It frames the half court with all ten in it, follows the ball where the screen
   is short (pulling back a little, and letting a far runner go before the ball or the rim), and on a shot eases in on the
   shooter, the man contesting and the rim together. Reduce Motion: no push-in on the shot.
   project() is a general pinhole camera, so other views (the replay) can share the drawing code. */

export interface Proj { x: number; y: number; s: number; d: number } // screen x, y (CSS px), pixels per foot there, depth

const RIM_Y = 5.25; // the rim's spot on the floor (ft from the baseline: see motion.ts RIM)

export class Camera {
  // camera position (ft), the point on the floor straight below it, and focal length (px)
  cx = 0; cy = 20; cz = 64; f = 400;
  sx = 0; sy = 0;          // screen point under the camera (CSS px)
  W = 0; H = 0;
  private init = false;
  private tgt = { x: 0, y: 20, f: 400 };
  private vel = { x: 0, y: 0, f: 0 };
  private last = { x: 0, y: 20, f: 400 }; // the aim a frame ago, and how fast the aim itself is moving (smoothed)
  private tv = { x: 0, y: 0, f: 0 };
  private lift = 0;   // room kept above the ball for its height (ft of floor), held and let go slowly
  private keepIn: { x: number; y: number }[] | null = null;
  /** The bodies this frame's framing holds in the picture (any other was let go so the ball and the rim stay). */
  get held() { return this.keepIn; }
  // (keepIn: what must stay on screen even while the camera is still easing)
  private base = 1;
  /** How far the camera is pushed in right now (1: the whole half court). */
  get zoom() { return this.f / (this.base * this.cz); }

  /** Straight-down projection: depth is the distance to the camera along its view. */
  project(x: number, y: number, z: number, out?: Proj): Proj {
    const d = Math.max(1, this.cz - z), s = this.f / d, o = out || ({} as Proj);
    o.x = this.sx + (x - this.cx) * s; o.y = this.sy + (y - this.cy) * s; o.s = s; o.d = d; return o;
  }
  /** Pixels per foot on the floor. */
  get floorScale() { return this.f / this.cz; }

  /** Fit the floor box [x0..x1] x [y0..y1] (ft) into a w x h screen. */
  static fitScale(w: number, h: number, wide: number, deep: number) { return Math.min(w / wide, h / deep); }

  /** Where the camera wants to be this frame, given the view size and what is happening.
   *  focus: the ball (and, during a shot, the shooter, the contest and the rim: a box to keep in frame). */
  aim(w: number, h: number, opts: { ball: { x: number; y: number; z?: number }; box?: { x0: number; y0: number; x1: number; y1: number } | null; all?: { x: number; y: number }[]; depth: number; calm: boolean }) {
    this.W = w; this.H = h; this.sx = w / 2; this.sy = h / 2;
    // the whole width of the court with a sliver of the stands; the attacked baseline at the top
    const wide = 52.5, TOP = -2.5, base = Camera.fitScale(w, h, wide, opts.depth - TOP), visDeep = h / base;
    let y0 = TOP + visDeep / 2;
    const by = opts.ball.y, clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
    if (visDeep < opts.depth - TOP - 0.5) y0 = clamp(by + 2, TOP + visDeep / 2, opts.depth + 0.5 - visDeep / 2); // a short screen (sideways): follow the ball up and down the floor
    // what must be in the picture: the ball, and the rim and its board while the play is near them (a ball up in the air, and the rim, draw
    // further out from the middle of the screen than their spots on the floor: give them that room; the ball's is held at
    // its highest for a moment, so the framing does not breathe in and out with every arc)
    const up = (z: number) => (h / base / 2) * z / (this.cz - z), bz = Math.max(0, Math.min(30, opts.ball.z || 0));
    const lift = this.lift = Math.max(this.lift, bz > 0 ? up(bz) : 0);
    // (the rim is let go gradually as the ball moves from 20 to 26 ft out: switching it off at once jumped the aim 6 ft or
    // more in a frame on a long pass out, and the camera spent half a second easing a held man back onto the screen)
    const rimLo = RIM_Y - 1.8 - up(13), ballLo = by - 1.5 - lift, rimGo = by <= 20 ? 0 : by >= 26 ? 1 : ((u) => u * u * (3 - 2 * u))((by - 20) / 6);
    const solve = (mlo: number) => {
      const mhi = by + 3.2;
      let x = 0, y = y0, s = base;
      // and what it wants: all ten (a coach reads the whole play), heads at the top and the ring and name under the feet at the
      // bottom. Slide the camera, and on a short screen pull back a little; a man who still does not fit (running back on a
      // phone held sideways) is let go rather than the ball, the rim and the play around them shrinking to fit him.
      let lo = mlo, hi = mhi;
      if (opts.all) for (const p of opts.all) { lo = Math.min(lo, p.y - 1.2); hi = Math.max(hi, p.y + 3.2); }
      if (hi - lo > h / s) s = Math.max(base * 0.88, h / (hi - lo));
      const fit = s, frame = (hh: number, pref: number) => hi - lo <= 2 * hh + 0.01 ? clamp(pref, hi - hh, lo + hh) : clamp((lo + hi) / 2, mhi - hh, mlo + hh);
      const half = h / s / 2;
      y = frame(half, y);
      y = Math.min(Math.max(y, Math.min(TOP + half, lo + half)), Math.max(94 - half, hi - half));
      if (w / s > wide + 1) x = 0;
      if (opts.box && !opts.calm) { // the shot: shooter, contest and rim, a little closer
        const b = opts.box, bw = Math.max(16, b.x1 - b.x0 + 12), bh = Math.max(16, b.y1 - b.y0 + 12), z = Math.min(1.32, Math.max(1, Math.min(w / bw, h / bh) / base));
        s = Math.max(fit, base * z);
        const yMax = Math.max(opts.depth + 0.5, hi);
        const place = () => { const hw = w / s / 2, hh = h / s / 2; x = hw * 2 >= 52.5 ? 0 : Math.max(-26.25 + hw, Math.min(26.25 - hw, (b.x0 + b.x1) / 2)); y = frame(hh, Math.max(TOP + hh, Math.min(yMax - hh, (b.y0 + b.y1) / 2))); };
        place();
        // never at the cost of the floor: all ten stay in the picture
        if (opts.all) for (let it = 0; it < 3; it++) { const m = 2.6; for (const p of opts.all) { s = Math.min(s, w / (2 * (Math.abs(p.x - x) + m)), h / (2 * (Math.abs(p.y - y) + m))); } s = Math.max(fit, s); place(); }
      }
      return { x, y, s, lo, hi };
    };
    const A = solve(Math.min(ballLo, rimGo < 1 ? rimLo : 1e9)), Z = rimGo > 0 && rimGo < 1 ? solve(ballLo) : A, mix = (a: number, b: number) => a + (b - a) * rimGo;
    const x = mix(A.x, Z.x), y = mix(A.y, Z.y), s = mix(A.s, Z.s);
    // what the camera must keep on screen while it eases: the bodies this framing holds (never one it had to let go, or
    // the clamp and the aim would pull against each other)
    const hh = h / s / 2;
    this.keepIn = opts.all ? opts.all.filter((p) => p.y - 0.4 >= y - hh - 0.05 && p.y + 2.3 <= y + hh + 0.05) : null;
    this.base = base; this.tgt.x = x; this.tgt.y = y; this.tgt.f = s * this.cz;
  }

  /** Move toward the aim like a critically damped spring (dt seconds; snap when dt is large or the camera is new): it starts
   *  gently, settles in about as long as before, and never overshoots or wobbles. */
  step(dt: number, snap = false) {
    const T = this.tgt, L = this.last, TV = this.tv;
    if (snap || !this.init || dt > 0.5) { this.cx = T.x; this.cy = T.y; this.f = T.f; this.vel.x = this.vel.y = this.vel.f = 0; TV.x = TV.y = TV.f = 0; L.x = T.x; L.y = T.y; L.f = T.f; this.init = true; return; }
    if (!(dt > 0)) return; // paused: nothing moves (and the aim's speed is not a number)
    // the spring follows the aim's own speed too, so a framing that moves steadily (a man running back) is tracked without
    // trailing behind it; a framing that changes at once (a shot going up) is a step, eased as before
    const ff = (d: number, cap: number, big: number) => (Math.abs(d) > big ? 0 : Math.max(-cap, Math.min(cap, d / dt))), sm = 1 - Math.exp(-dt / 0.12);
    TV.x += (ff(T.x - L.x, 30, 1.5) - TV.x) * sm; TV.y += (ff(T.y - L.y, 30, 1.5) - TV.y) * sm; TV.f += (Math.min(0, ff(T.f - L.f, T.f * 0.45, T.f * 0.04)) - TV.f) * sm; // (pulling back keeps pace; pushing in stays gentle)
    L.x = T.x; L.y = T.y; L.f = T.f; this.lift *= Math.exp(-dt / 0.8);
    const w = 6, n = Math.max(1, Math.ceil(dt / (1 / 120))), h = dt / n, V = this.vel;
    // the bodies inside the margins now (and in the new framing) are the ones easing must not drop
    const s0 = this.floorScale, hw0 = this.W / 2 / s0, hh0 = this.H / 2 / s0;
    const keep = this.keepIn && this.keepIn.filter((p) => Math.abs(p.x - this.cx) <= hw0 - 0.4 + 0.6 && p.y - this.cy >= 0.4 - hh0 - 0.6 && p.y - this.cy <= hh0 - 2.3 + 0.6); // (0.6 ft: a frame's run past the margin)
    for (let k = 0; k < n; k++) {
      V.x += (w * w * (T.x - this.cx) + 2 * w * (TV.x - V.x)) * h; this.cx += V.x * h;
      V.y += (w * w * (T.y - this.cy) + 2 * w * (TV.y - V.y)) * h; this.cy += V.y * h;
      V.f += (w * w * (T.f - this.f) + 2 * w * (TV.f - V.f)) * h; this.f += V.f * h;
    }
    // easing never drops a player off the edge: if one would be, the camera takes the step it needs now
    if (keep && keep.length) {
      const s = this.floorScale, m = 0.4, mb = 2.3, hw = this.W / 2 / s, hh = this.H / 2 / s; let dx = 0, dy = 0, up = 0;
      for (const p of keep) {
        if (p.x - this.cx > hw - m && hw > m) dx = Math.max(dx, p.x - this.cx - (hw - m)); if (this.cx - p.x > hw - m && hw > m) dx = Math.min(dx, -(this.cx - p.x - (hw - m)));
        if (p.y - this.cy > hh - mb && hh > mb) dy = Math.max(dy, p.y - this.cy - (hh - mb)); if (this.cy - p.y > hh - m && hh > m) up = Math.min(up, -(this.cy - p.y - (hh - m)));
      }
      if (dy && up) dy = 0; else dy = dy || up; // pulled both ways (the framing is changing): the pull-back settles it
      // the camera takes the step and stops moving the other way (no more: carrying the step's speed on overshoots)
      if (dx) { this.cx += dx; V.x = dx > 0 ? Math.max(V.x, 0) : Math.min(V.x, 0); }
      if (dy) { this.cy += dy; V.y = dy > 0 ? Math.max(V.y, 0) : Math.min(V.y, 0); }
    }
  }
  reset() { this.init = false; }
}
