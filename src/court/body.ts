// Copyright (c) 2026 Shuyang Fei. All rights reserved. Not licensed for use, copying or distribution; see LICENSE.
/* Drawing one Studio Ink body: an ink outline pass, then the fills, each part sorted by depth so arms cross over or under the
   trunk as they should. Every part is a set of 3D points whose silhouette is the convex hull of their projections, so the
   same body reads from straight above (the court) and from any other camera. Limbs are tapered capsules with a shaded side
   and a light edge; the trunk is a solid jersey with trim at the neck, arm holes and waist; shorts, socks, shoes and hair.
   One key light high and to the upper left. */
import type { Graphics } from 'pixi.js';
import type { Camera, Proj } from './camera';
import type { Body } from './motion';
import type { Joints, V3 } from './rig';
import { BODY_SCALE, LOOK, shade } from './look';
import type { Kit } from './look';

type P2 = [number, number];
const K = BODY_SCALE;

function hull(pts: P2[]): P2[] {
  pts.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const c = (o: P2, a: P2, b: P2) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo: P2[] = [], up: P2[] = [];
  for (let i = 0; i < pts.length; i++) { while (lo.length >= 2 && c(lo[lo.length - 2], lo[lo.length - 1], pts[i]) <= 0) lo.pop(); lo.push(pts[i]); }
  for (let i = pts.length - 1; i >= 0; i--) { while (up.length >= 2 && c(up[up.length - 2], up[up.length - 1], pts[i]) <= 0) up.pop(); up.push(pts[i]); }
  up.pop(); lo.pop(); return lo.concat(up);
}
/** The ink line: the same convex shape pushed out by d pixels and filled (much cheaper than stroking it with round joins). */
function grow(h: P2[], d: number): number[] {
  let cx = 0, cy = 0; for (const p of h) { cx += p[0]; cy += p[1]; } cx /= h.length || 1; cy /= h.length || 1;
  const a: number[] = []; for (const p of h) { const dx = p[0] - cx, dy = p[1] - cy, l = Math.hypot(dx, dy) || 1; a.push(p[0] + dx / l * d, p[1] + dy / l * d); } return a;
}
function flat(h: P2[]): number[] { const a: number[] = []; for (const p of h) a.push(p[0], p[1]); return a; }
const lerp3 = (a: V3, b: V3, u: number): V3 => [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u];

export interface BodyLabel { x: number; y: number; size: number; d: number; show: boolean }

/** Draw body i. `cam` projects; `kit` is the team's colors; `hair` 0..4 picks a haircut. Returns where the jersey number goes.
 *  `boxes`, when given, gets the screen box (x0, y0, x1, y1, four numbers each) of every inked part as it is drawn: the body's
 *  true footprint, part by part, so words can be kept off it (src/court/place.ts). */
export function drawBody(g: Graphics, cam: Camera, b: Body, J: Joints, kit: Kit, hair: number, boxes?: number[]): BodyLabel {
  const box = (x0: number, y0: number, x1: number, y1: number) => { if (boxes) boxes.push(x0, y0, x1, y1); };
  const ink = (h: P2[]) => { const a = grow(h, olw); if (boxes) { let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; for (let k = 0; k < a.length; k += 2) { if (a[k] < x0) x0 = a[k]; if (a[k] > x1) x1 = a[k]; if (a[k + 1] < y0) y0 = a[k + 1]; if (a[k + 1] > y1) y1 = a[k + 1]; } boxes.push(x0, y0, x1, y1); } g.poly(a).fill(ol); };
  const inkC = (x: number, y: number, R: number) => { box(x - R, y - R, x + R, y + R); g.circle(x, y, R).fill(ol); };
  const P = (p: V3): Proj => cam.project(p[0], p[1], p[2]);
  const F = J.F, S = J.S, build = b.build, H = b.H, ol = LOOK.outline;
  const skin = LOOK.skin, skinD = LOOK.skinShade, skinL = LOOK.skinLight;
  const parts: { d: number; draw: (pass: number) => void }[] = [];
  const add = (d: number, draw: (pass: number) => void) => parts.push({ d, draw });
  const olw = Math.max(1.1, Math.min(2.2, cam.floorScale * 0.16));
  function ring(c: V3, a: number, bb: number, n: number, out: P2[]) { for (let k = 0; k < n; k++) { const t = k / n * Math.PI * 2, q = P([c[0] + (F[0] * Math.cos(t) * a + S[0] * Math.sin(t) * bb) * K, c[1] + (F[1] * Math.cos(t) * a + S[1] * Math.sin(t) * bb) * K, c[2]]); out.push([q.x, q.y]); } return out; }
  function cap(A: V3, B: V3, ra: number, rb: number) {
    const a = P(A), bq = P(B), out: P2[] = [], R1 = ra * a.s * K, R2 = rb * bq.s * K;
    for (let k = 0; k < 10; k++) { const t = k / 10 * Math.PI * 2; out.push([a.x + Math.cos(t) * R1, a.y + Math.sin(t) * R1]); out.push([bq.x + Math.cos(t) * R2, bq.y + Math.sin(t) * R2]); }
    return { h: hull(out), a, b: bq, R1, R2 };
  }
  function limb(A: V3, B: V3, ra: number, rb: number, col: number, colD: number) {
    const c = cap(A, B, ra, rb);
    add((c.a.d + c.b.d) / 2, (pass) => {
      if (!pass) { ink(c.h); return; }
      g.poly(flat(c.h)).fill(col);
      // shade the side away from the light (upper left), a lit edge on the near side
      const dx = c.b.x - c.a.x, dy = c.b.y - c.a.y, l = Math.hypot(dx, dy) || 1; let nx = -dy / l, ny = dx / l; if (nx + ny < 0) { nx = -nx; ny = -ny; }
      const o: P2[] = []; for (let k = 0; k < 8; k++) { const t = k / 8 * Math.PI * 2; o.push([c.a.x + nx * c.R1 * 0.38 + Math.cos(t) * c.R1 * 0.62, c.a.y + ny * c.R1 * 0.38 + Math.sin(t) * c.R1 * 0.62]); o.push([c.b.x + nx * c.R2 * 0.38 + Math.cos(t) * c.R2 * 0.62, c.b.y + ny * c.R2 * 0.38 + Math.sin(t) * c.R2 * 0.62]); }
      g.poly(flat(hull(o))).fill({ color: colD, alpha: 0.8 });
      if (c.R1 > 1.6) g.moveTo(c.a.x - nx * c.R1 * 0.5, c.a.y - ny * c.R1 * 0.5).lineTo(c.b.x - nx * c.R2 * 0.5, c.b.y - ny * c.R2 * 0.5).stroke({ width: Math.max(0.7, Math.min(c.R1, c.R2) * 0.35), color: skinL, alpha: 0.5, cap: 'round' });
    });
  }
  const hipC = lerp3(J.hips[0], J.hips[1], 0.5), shC = lerp3(J.sh[0], J.sh[1], 0.5), shW = J.shW;
  const lean: [number, number] = [shC[0] - hipC[0], shC[1] - hipC[1]];
  for (let sd = 0; sd < 2; sd++) {
    const hip = J.hips[sd], knee = J.knees[sd], foot = J.feet[sd], ank: V3 = [foot[0] - F[0] * 0.05, foot[1] - F[1] * 0.05, foot[2] + 0.28], calf = lerp3(knee, ank, 0.35);
    limb(hip, knee, 0.3 * build, 0.22 * build, skin, skinD);
    limb(knee, calf, 0.21 * build, 0.235 * build, skin, skinD);
    limb(calf, ank, 0.22 * build, 0.13, skin, skinD);
    limb(lerp3(calf, ank, 0.55), ank, 0.16, 0.14, kit.sock, shade(kit.sock, 0.8));
    { // the shoe: a solid from toe to heel with the sole's colour along it
      const pts: P2[] = [], toe: P2 = [foot[0] + F[0] * 0.62 * K, foot[1] + F[1] * 0.62 * K], heel: P2 = [foot[0] - F[0] * 0.28 * K, foot[1] - F[1] * 0.28 * K];
      for (const p of [toe, heel]) for (const w of [-1, 1]) for (const zz of [0, 0.24]) { const q = P([p[0] + S[0] * w * 0.17 * K, p[1] + S[1] * w * 0.17 * K, foot[2] + zz]); pts.push([q.x, q.y]); }
      const hh = hull(pts), d = P(foot).d;
      add(d + 0.02, (pass) => { if (!pass) { ink(hh); return; } g.poly(flat(hh)).fill(kit.shoe); const a = P([heel[0], heel[1], foot[2] + 0.04]), bq = P([toe[0], toe[1], foot[2] + 0.04]); g.moveTo(a.x, a.y).lineTo(bq.x, bq.y).stroke({ width: Math.max(0.8, 0.09 * a.s * K), color: kit.sole, alpha: 0.9, cap: 'round' }); });
    }
    const sh = J.sh[sd], el = J.el[sd], hand = J.hands[sd];
    limb(sh, el, 0.21 * build, 0.16 * build, skin, skinD);
    limb(el, lerp3(el, hand, 0.88), 0.155 * build, 0.12, skin, skinD);
    { const q = P(hand); add(q.d - 0.01, (pass) => { if (!pass) { inkC(q.x, q.y, 0.17 * q.s * K + olw); return; } g.circle(q.x, q.y, 0.17 * q.s * K).fill(skin); }); }
  }
  // shorts: the hip ring and both legs above the knee, trim at the waistband and down the sides
  {
    const pts: P2[] = []; ring([hipC[0], hipC[1], J.hipZ + 0.18], 0.38 * build, H * 0.07 + 0.3 * build, 14, pts);
    for (let k = 0; k < 2; k++) ring(lerp3(J.hips[k], J.knees[k], 0.78), 0.3 * build, 0.3 * build, 10, pts);
    const hh = hull(pts), d = Math.max(P(lerp3(J.hips[0], J.knees[0], 0.5)).d, P(lerp3(J.hips[1], J.knees[1], 0.5)).d, P(hipC).d) + 0.08;
    add(d, (pass) => {
      if (!pass) { ink(hh); return; }
      g.poly(flat(hh)).fill(kit.shorts);
      const wb: P2[] = []; ring([hipC[0], hipC[1], J.hipZ + 0.2], 0.38 * build, H * 0.07 + 0.3 * build, 14, wb);
      g.poly(flat(wb)).stroke({ width: Math.max(1, 0.13 * P(hipC).s * K), color: kit.trim, alpha: 0.95 });
    });
  }
  // the jersey: a tapered trunk, the side away from the light shaded, trim at the neck and arm holes
  const waist: V3 = [hipC[0] + lean[0] * 0.1, hipC[1] + lean[1] * 0.1, J.hipZ + 0.3], chest = lerp3(waist, [shC[0], shC[1], J.shZ], 0.62), top: V3 = [shC[0], shC[1], J.shZ - 0.05];
  const tp: P2[] = []; ring(waist, 0.36 * build, H * 0.085 + 0.22 * build, 14, tp); ring(chest, 0.45 * build, shW + 0.12 * build, 14, tp); ring(top, 0.38 * build, shW - 0.05, 14, tp);
  const trunk = hull(tp), chestQ = P(chest);
  add(chestQ.d, (pass) => {
    if (!pass) { ink(trunk); return; }
    g.poly(flat(trunk)).fill(kit.jersey);
    let cx = 0, cy = 0; for (const p of trunk) { cx += p[0]; cy += p[1]; } cx /= trunk.length; cy /= trunk.length;
    const half = trunk.filter((p) => (p[0] - cx) + (p[1] - cy) > -1.5); if (half.length > 3) g.poly(flat(hull(half.concat([[cx, cy]])))).fill({ color: kit.shade, alpha: 0.5 });
    const neck: V3 = [shC[0] + F[0] * 0.08 * K, shC[1] + F[1] * 0.08 * K, J.shZ], nr: P2[] = []; ring(neck, 0.2, 0.24, 12, nr);
    g.poly(flat(nr)).stroke({ width: Math.max(0.7, 0.07 * P(neck).s * K), color: kit.shade, alpha: 0.9 }); // a quiet collar: an orange ring there would read as the ball
    for (let k = 0; k < 2; k++) { const ar: P2[] = []; ring([J.sh[k][0], J.sh[k][1], J.shZ - 0.28], 0.28, 0.12, 10, ar); g.poly(flat(ar)).stroke({ width: Math.max(0.7, 0.07 * chestQ.s * K), color: kit.trim, alpha: 0.8 }); }
  });
  // neck and head, with hair (a cap seen from above) and ears
  const hq = P(J.head), r = 0.39 * hq.s * K;
  { const nk = cap([shC[0], shC[1], J.shZ - 0.1], [J.head[0], J.head[1], J.head[2] - 0.3], 0.16, 0.14); add(hq.d + 0.05, (pass) => { if (!pass) { ink(nk.h); return; } g.poly(flat(nk.h)).fill(skinD); }); }
  add(hq.d - 0.05, (pass) => {
    if (!pass) { inkC(hq.x, hq.y, r + olw); return; }
    g.circle(hq.x, hq.y, r).fill(skin);
    for (let k = -1; k <= 1; k += 2) { const e = P([J.head[0] + S[0] * k * 0.37 * K, J.head[1] + S[1] * k * 0.37 * K, J.head[2] - 0.02]); g.circle(e.x, e.y, r * 0.18).fill(skinD); }
    const hb = 0.1 + (hair === 4 ? 0.05 : 0), bk = P([J.head[0] - F[0] * hb * K, J.head[1] - F[1] * hb * K, J.head[2] + (hair === 2 ? 0.2 : 0.1)]), hr = r * (hair === 1 ? 0.86 : hair === 2 ? 0.96 : hair === 4 ? 1.0 : 0.9);
    box(bk.x - hr, bk.y - hr, bk.x + hr, bk.y + hr); g.circle(bk.x, bk.y, hr).fill({ color: LOOK.hair, alpha: hair === 1 ? 0.6 : 0.96 });
    if (hair === 2) { const t2 = P([J.head[0] - F[0] * 0.04 * K, J.head[1] - F[1] * 0.04 * K, J.head[2] + 0.38]); g.circle(t2.x, t2.y, r * 0.72).fill(LOOK.hair); }
    // the face catches the light: the front of the head in skin, so the hair reads as a cap and you can see which way he looks
    const fr = P([J.head[0] + F[0] * 0.24 * K, J.head[1] + F[1] * 0.24 * K, J.head[2] - 0.1]); g.circle(fr.x, fr.y, r * 0.58).fill(skin);
    const nose = P([J.head[0] + F[0] * 0.42 * K, J.head[1] + F[1] * 0.42 * K, J.head[2] - 0.12]); g.circle(nose.x, nose.y, r * 0.16).fill(skinD);
    if (hair === 3) { const band: P2[] = []; ring([J.head[0], J.head[1], J.head[2] + 0.1], 0.39, 0.39, 14, band); g.poly(flat(band)).stroke({ width: Math.max(1, 0.12 * hq.s * K), color: LOOK.chalk }); } // a white headband: an orange one would read as the ball
  });
  parts.sort((a, bq) => bq.d - a.d);
  for (const p of parts) p.draw(0);
  for (const p of parts) p.draw(1);
  // the jersey number sits on the upper back, between the shoulder blades
  const back = P([chest[0] - F[0] * 0.42 * K, chest[1] - F[1] * 0.42 * K, chest[2] + 0.2]);
  return { x: back.x, y: back.y, size: Math.max(7, Math.min(16, 0.92 * back.s * K)), d: back.d, show: true };
}
