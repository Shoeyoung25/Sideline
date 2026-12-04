/* The court camera. Studio Ink looks straight down from high above the floor, with enough perspective that a jump, a lob
   or a shot reads as coming a little closer. It frames the half court, follows the ball where the screen is short, and on a
   shot eases in on the shooter, the man contesting and the rim together. Reduce Motion: it holds still.
   project() is a general pinhole camera, so other views (the replay) can share the drawing code. */

export interface Proj { x: number; y: number; s: number; d: number } // screen x, y (CSS px), pixels per foot there, depth

export class Camera {
  // camera position (ft), the point on the floor straight below it, and focal length (px)
  cx = 0; cy = 20; cz = 64; f = 400;
  sx = 0; sy = 0;          // screen point under the camera (CSS px)
  W = 0; H = 0;
  private init = false;
  private tgt = { x: 0, y: 20, f: 400 };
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
  aim(w: number, h: number, opts: { ball: { x: number; y: number }; box?: { x0: number; y0: number; x1: number; y1: number } | null; all?: { x: number; y: number }[]; depth: number; calm: boolean }) {
    this.W = w; this.H = h; this.sx = w / 2; this.sy = h / 2;
    // the whole width of the court with a sliver of the stands; the attacked baseline at the top
    const wide = 52.5, TOP = -2.5, base = Camera.fitScale(w, h, wide, opts.depth - TOP), visDeep = h / base, visWide = w / base;
    let x = 0, y = TOP + visDeep / 2, s = base;
    if (visDeep < opts.depth - TOP - 0.5) { // a short screen (sideways): follow the ball up and down the floor
      const half = visDeep / 2, by = opts.ball.y; y = Math.max(TOP + half, Math.min(opts.depth + 0.5 - half, by + 2));
    }
    if (visWide > wide + 1) x = 0;
    // a body past the fitted depth (a short, wide stage shows only ~30 ft): slide down far enough to keep him on screen,
    // never so far that the ball leaves the top
    if (opts.all && opts.all.length) {
      const half = visDeep / 2; let far = -1e9; for (const p of opts.all) far = Math.max(far, p.y);
      const want = far + 3.2 - half; if (want > y) y = Math.max(y, Math.min(want, opts.ball.y - 2 + half, 94 - half));
    }
    if (opts.box && !opts.calm) { // the shot: shooter, contest and rim, a little closer
      const b = opts.box, bw = Math.max(16, b.x1 - b.x0 + 12), bh = Math.max(16, b.y1 - b.y0 + 12), z = Math.min(1.32, Math.max(1, Math.min(w / bw, h / bh) / base));
      s = base * z;
      const place = () => { const hw = w / s / 2, hh = h / s / 2; x = hw * 2 >= 52.5 ? 0 : Math.max(-26.25 + hw, Math.min(26.25 - hw, (b.x0 + b.x1) / 2)); y = Math.max(TOP + hh, Math.min(opts.depth + 0.5 - hh, (b.y0 + b.y1) / 2)); };
      place();
      // never at the cost of the floor: all ten stay in the picture (a coach reads the whole play)
      if (opts.all) for (let it = 0; it < 3; it++) { const m = 2.6; for (const p of opts.all) { s = Math.min(s, w / (2 * (Math.abs(p.x - x) + m)), h / (2 * (Math.abs(p.y - y) + m))); } s = Math.max(base, s); place(); }
    }
    this.base = base; this.tgt.x = x; this.tgt.y = y; this.tgt.f = s * this.cz;
  }

  /** Ease toward the aim (dt seconds; snap when dt is large or the camera is new). */
  step(dt: number, snap = false) {
    const k = snap || !this.init || dt > 0.5 ? 1 : 1 - Math.pow(0.02, dt);
    this.init = true;
    this.cx += (this.tgt.x - this.cx) * k; this.cy += (this.tgt.y - this.cy) * k; this.f += (this.tgt.f - this.f) * k;
  }
  reset() { this.init = false; }
}
