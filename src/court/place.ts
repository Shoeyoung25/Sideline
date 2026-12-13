// Copyright (c) 2026 Shuyang Fei. All rights reserved. Not licensed for use, copying or distribution; see LICENSE.
/* Where a word goes on the court: never on a player, the ball or the rim.
   Every frame the court collects the screen box of each inked body part (drawBody), the ball (now and where it is about to
   go) and the hoop. A label asks for a spot near the player it is about, in the order it likes best (a name under him, a
   call-out over him), and gets the nearest one that touches nothing, searched outward in rings. It keeps last frame's spot
   while that spot is still clear, so words do not jitter as bodies move; it only jumps when someone walks into it.
   Pure arithmetic on screen boxes: no drawing, no Pixi, so tests can run it on their own. */

export interface Spot { x: number; y: number; clear: boolean } // the label's centre (CSS px), and whether it touches nothing

export const GAP = 2; // pixels of floor kept between a word and anything it must not cover

export class Keepout {
  /** x0, y0, x1, y1 per box. */
  b: number[] = [];
  clear() { this.b.length = 0; }
  add(x0: number, y0: number, x1: number, y1: number) { this.b.push(x0, y0, x1, y1); }
  addCircle(x: number, y: number, r: number) { this.b.push(x - r, y - r, x + r, y + r); }
  addAll(a: number[]) { for (let k = 0; k < a.length; k++) this.b.push(a[k]); }
  /** How much of the rect (centre x, y, size w x h, grown by GAP) lies on boxes: 0 when it is clear. */
  hit(x: number, y: number, w: number, h: number): number {
    const x0 = x - w / 2 - GAP, x1 = x + w / 2 + GAP, y0 = y - h / 2 - GAP, y1 = y + h / 2 + GAP, b = this.b; let s = 0;
    for (let k = 0; k < b.length; k += 4) { const ox = Math.min(x1, b[k + 2]) - Math.max(x0, b[k]); if (ox <= 0) continue; const oy = Math.min(y1, b[k + 3]) - Math.max(y0, b[k + 1]); if (oy > 0) s += ox * oy; }
    return s;
  }
}

const RING = 16, RINGS = 9, SLACK = 28;
const ANG = Array.from({ length: RING }, (_, k) => [Math.cos(k / RING * Math.PI * 2), Math.sin(k / RING * Math.PI * 2)]);

/** The nearest clear spot for a w x h label about something at (ax, ay) on a W x H screen.
 *  prefs: offsets from (ax, ay) to the label's centre, best first (tried as they are, before the ring search).
 *  prev: last frame's offset for this label. A word keeps its spot while it is clear and drifts home 3 px a frame; when
 *  someone walks into it, it slides the least way that clears, and only jumps when sliding would carry it far from home. */
export function place(k: Keepout, w: number, h: number, ax: number, ay: number, prefs: number[][], W: number, H: number, prev?: number[] | null, step = 9): Spot {
  const m = 3, lx = w / 2 + m, hx = W - w / 2 - m, ly = h / 2 + m, hy = H - h / 2 - m;
  const cx = (x: number) => (lx > hx ? W / 2 : Math.max(lx, Math.min(hx, x))), cy = (y: number) => (ly > hy ? H / 2 : Math.max(ly, Math.min(hy, y)));
  const fresh = search(k, w, h, ax, ay, prefs, cx, cy, lx, hx, ly, hy, step);
  if (!prev || !fresh.clear) return fresh;
  const px = ax + prev[0], py = ay + prev[1], far = (x: number, y: number) => Math.hypot(x - fresh.x, y - fresh.y);
  const ok = (x: number, y: number) => Math.hypot(x - ax, y - ay) <= Math.hypot(fresh.x - ax, fresh.y - ay) + SLACK; // not much farther from the player than the fresh spot
  if (far(px, py) < 1) return fresh;
  // drift home: a step toward the fresh spot, if that step is clear
  const d = far(px, py), u = Math.min(1, 3 / d), sx = cx(px + (fresh.x - px) * u), sy = cy(py + (fresh.y - py) * u);
  if (k.hit(sx, sy, w, h) === 0) return { x: sx, y: sy, clear: true };
  if (k.hit(cx(px), cy(py), w, h) === 0 && ok(cx(px), cy(py))) return { x: cx(px), y: cy(py), clear: true };
  // slide: the least move that clears, unless the fresh spot is close anyway
  for (let r = 1; r <= 4; r++) {
    const dd = r * 3.5; let fb = Infinity, fx = 0, fy = 0;
    for (const a of ANG) { const x = cx(px + a[0] * dd), y = cy(py + a[1] * dd); if (k.hit(x, y, w, h) === 0 && ok(x, y)) { const c = far(x, y); if (c < fb) { fb = c; fx = x; fy = y; } } }
    if (fb < Infinity) return { x: fx, y: fy, clear: true };
  }
  return fresh;
}

function search(k: Keepout, w: number, h: number, ax: number, ay: number, prefs: number[][], cx: (x: number) => number, cy: (y: number) => number, lx: number, hx: number, ly: number, hy: number, step: number): Spot {
  let bx = cx(ax + prefs[0][0]), by = cy(ay + prefs[0][1]);
  for (let p = 0; p < prefs.length; p++) { const x = cx(ax + prefs[p][0]), y = cy(ay + prefs[p][1]); if (k.hit(x, y, w, h) === 0) return { x, y, clear: true }; }
  // rings outward around the best-liked spot: the first ring with a clear spot wins, its spot closest to the player
  const hx0 = ax + prefs[0][0], hy0 = ay + prefs[0][1];
  for (let r = 1; r <= RINGS; r++) {
    const d = r * step; let fb = Infinity, fx = 0, fy = 0;
    for (const a of ANG) { const x = cx(hx0 + a[0] * d * (1 + w / (w + h))), y = cy(hy0 + a[1] * d); if (k.hit(x, y, w, h) === 0) { const c = Math.hypot(x - ax, y - ay); if (c < fb) { fb = c; fx = x; fy = y; } } }
    if (fb < Infinity) return { x: fx, y: fy, clear: true };
  }
  // the whole screen as a last resort (a crowded paint on a small phone): any clear spot, nearest first; none: say so
  const sx = Math.max(4, w / 3), sy = Math.max(4, h / 2); let fb = Infinity, fx = 0, fy = 0;
  for (let y = ly; y <= Math.max(ly, hy); y += sy) for (let x = lx; x <= Math.max(lx, hx); x += sx) { if (k.hit(x, y, w, h) === 0) { const c = Math.hypot(x - ax, y - ay); if (c < fb) { fb = c; fx = x; fy = y; } } }
  if (fb < Infinity) return { x: fx, y: fy, clear: true };
  return { x: bx, y: by, clear: false };
}

/** True when the rect (centre x, y, w x h) touches the box x0, y0, x1, y1 (no gap). */
export function touches(x: number, y: number, w: number, h: number, b: number[], k: number) {
  return Math.min(x + w / 2, b[k + 2]) - Math.max(x - w / 2, b[k]) > 0 && Math.min(y + h / 2, b[k + 3]) - Math.max(y - h / 2, b[k + 1]) > 0;
}
