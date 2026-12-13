// Copyright (c) 2026 Shuyang Fei. All rights reserved. Not licensed for use, copying or distribution; see LICENSE.
/* Drawing the replay in the Studio Ink style: solid illustrated bodies with an ink edge, tapered limbs shaded across their
   width (key light from above the camera), jersey with trim and the number on the shorts, socks, high-top shoes, hair.
   Canvas 2D only, so it mounts over the PixiJS court or anywhere else. */
import { SEG, type Joints } from './body';
import { BALL_R, BOARD_GAP, RIM_R, RIM_Z, hash01 } from './math';

export interface Cam { cu: number; cz: number; k: number; W: number; H: number; dpr: number }
export const PITCH = 0.2, DEPTH = 26; // the camera looks a little down (so the ring reads as a ring) from 26 ft away
export function proj(c: Cam, u: number, v: number, z: number): [number, number, number] {
  const f = DEPTH / (DEPTH + v), k = c.k * f;
  return [c.W / 2 + (u - c.cu) * k, c.H * 0.56 - (z + v * PITCH - c.cz) * k, k];
}

export interface Kit { jersey: string; jerseyD: string; trim: string; shorts: string; shortsD: string; num: string; sock: string; shoe: string; sole: string; skin: string; skinD: string; skinL: string; hair: string }
export const KITS: Record<'mine' | 'theirs', Kit> = {
  mine: { jersey: '#f3eee3', jerseyD: '#c4baa6', trim: '#ff7a1a', shorts: '#ece6d9', shortsD: '#b9b09e', num: '#ff7a1a', sock: '#f7f5f0', shoe: '#f2f2f2', sole: '#ff7a1a', skin: '#9b7157', skinD: '#6b4b39', skinL: '#bd9073', hair: '#17110d' },
  theirs: { jersey: '#2e48b0', jerseyD: '#1b2c72', trim: '#a9c2ff', shorts: '#27409f', shortsD: '#172665', num: '#ffffff', sock: '#16204f', shoe: '#1a1f33', sole: '#a9c2ff', skin: '#9b7157', skinD: '#6b4b39', skinL: '#bd9073', hair: '#17110d' },
};
const INK = '#06070b';

export type Item = { v: number; draw: (g: CanvasRenderingContext2D) => void };

function dim(hex: string, f: number): string {
  const n = parseInt(hex.slice(1), 16), r = Math.min(255, Math.round(((n >> 16) & 255) * f)), g = Math.min(255, Math.round(((n >> 8) & 255) * f)), b = Math.min(255, Math.round((n & 255) * f));
  return '#' + ((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1);
}

/** A tapered capsule A to B (screen px), filled with a gradient across its width: lit edge up, shaded edge down. */
function capsule(g: CanvasRenderingContext2D, A: [number, number], B: [number, number], ra: number, rb: number, base: string, dark: string, light: string, ink: number) {
  const dx = B[0] - A[0], dy = B[1] - A[1], th = Math.atan2(dy, dx);
  g.beginPath();
  g.arc(B[0], B[1], rb, th - Math.PI / 2, th + Math.PI / 2);
  g.arc(A[0], A[1], ra, th + Math.PI / 2, th + Math.PI * 1.5);
  g.closePath();
  if (ink > 0) { g.lineWidth = ink; g.strokeStyle = INK; g.lineJoin = 'round'; g.stroke(); }
  // light from above: the side whose normal points up gets the light
  let nx = -Math.sin(th), ny = Math.cos(th); if (ny > 0) { nx = -nx; ny = -ny; } // the upward normal
  const r = Math.max(ra, rb), mx = (A[0] + B[0]) / 2, my = (A[1] + B[1]) / 2;
  const gr = g.createLinearGradient(mx + nx * r, my + ny * r, mx - nx * r, my - ny * r);
  gr.addColorStop(0, light); gr.addColorStop(0.35, base); gr.addColorStop(1, dark);
  g.fillStyle = gr; g.fill();
}
function poly(g: CanvasRenderingContext2D, pts: [number, number][], fill: string | CanvasGradient, ink: number) {
  g.beginPath(); pts.forEach((p, i) => (i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]))); g.closePath();
  if (ink > 0) { g.lineWidth = ink; g.strokeStyle = INK; g.lineJoin = 'round'; g.stroke(); }
  g.fillStyle = fill; g.fill();
}
/** A smooth closed shape through points (quadratic midpoints). */
function blob(g: CanvasRenderingContext2D, pts: [number, number][], fill: string | CanvasGradient, ink: number) {
  const n = pts.length; g.beginPath();
  const mid = (a: [number, number], b: [number, number]) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  let m = mid(pts[n - 1], pts[0]); g.moveTo(m[0], m[1]);
  for (let i = 0; i < n; i++) { const p = pts[i], q = pts[(i + 1) % n]; m = mid(p, q); g.quadraticCurveTo(p[0], p[1], m[0], m[1]); }
  g.closePath();
  if (ink > 0) { g.lineWidth = ink; g.strokeStyle = INK; g.lineJoin = 'round'; g.stroke(); }
  g.fillStyle = fill; g.fill();
}

/** All the draw items for one body. v = his depth; near limbs come a little forward, far limbs a little back and darker. */
export function bodyItems(c: Cam, j: Joints, v: number, kit: Kit, name: string, num: number | undefined, items: Item[]) {
  const H = j.H, fd = j.fd, P = (p: [number, number], dv = 0) => proj(c, p[0], v + dv, p[1]);
  const k = proj(c, j.pel[0], v, j.pel[1])[2], ink = Math.max(1, 0.018 * k), px = (ft: number) => ft * k;
  const hairStyle = Math.floor(hash01(name.length * 131 + name.charCodeAt(0), name.charCodeAt(name.length - 1)) * 5);
  const lean = j.lean * fd, rot = (x: number, y: number): [number, number] => [j.pel[0] + fd * (x * Math.cos(j.lean)) + y * Math.sin(lean), j.pel[1] + y * Math.cos(j.lean) - x * Math.sin(j.lean) * 0];
  void rot;
  for (let side = 1; side >= 0; side--) { // far (1) first
    const dv = side ? 0.22 : -0.22, f = side ? 0.74 : 1, L = j.legs[side], A = j.arms[side], foot = j.feet[side];
    const skin = dim(kit.skin, f), skinD = dim(kit.skinD, f), skinL = dim(kit.skinL, f);
    // leg: thigh, calf, sock, shoe, then the shorts leg over the thigh
    items.push({ v: v + dv + 0.01, draw: (g) => {
      const hp = P(L.a, dv), kn = P(L.b, dv), an = P(L.c, dv);
      capsule(g, [kn[0], kn[1]], [an[0], an[1]], px(0.041 * H), px(0.025 * H), skin, skinD, skinL, ink);
      // calf: a fuller back of the lower leg
      const cx = kn[0] + (an[0] - kn[0]) * 0.32 - fd * px(0.012 * H), cy = kn[1] + (an[1] - kn[1]) * 0.32;
      capsule(g, [kn[0] - fd * px(0.006 * H), kn[1]], [cx, cy + px(0.05 * H) * 0.6], px(0.044 * H), px(0.036 * H), skin, skinD, skinL, 0);
      capsule(g, [hp[0] + (kn[0] - hp[0]) * 0.3, hp[1] + (kn[1] - hp[1]) * 0.3], [kn[0], kn[1]], px(0.056 * H), px(0.043 * H), skin, skinD, skinL, ink); // the shorts hide the top of the thigh
      // sock
      const s0: [number, number] = [an[0] + (kn[0] - an[0]) * 0.3, an[1] + (kn[1] - an[1]) * 0.3];
      capsule(g, s0, [an[0], an[1]], px(0.03 * H), px(0.027 * H), dim(kit.sock, f), dim(kit.sock, f * 0.75), dim(kit.sock, f * 1.1), ink * 0.8);
      shoe(g, c, foot.u, v + dv, foot.z, foot.pitch, fd, H, kit, f, ink);
      // shorts leg: from the hip over the top 55% of the thigh, flaring in the air
      const hem: [number, number] = [hp[0] + (kn[0] - hp[0]) * 0.56, hp[1] + (kn[1] - hp[1]) * 0.56];
      { // a cut leg: wide at the hip, a flat hem that flares when he is in the air
        const dx = hem[0] - hp[0], dy = hem[1] - hp[1], l = Math.hypot(dx, dy) || 1, nx = -dy / l, ny = dx / l, r0 = px(0.085 * H), r1 = px((0.064 + 0.016 * j.shorts) * H), up = px(0.075 * H);
        const pts: [number, number][] = [[hp[0] + nx * r0 - dx / l * up, hp[1] + ny * r0 - dy / l * up], [hem[0] + nx * r1, hem[1] + ny * r1], [hem[0] - nx * r1, hem[1] - ny * r1], [hp[0] - nx * r0 - dx / l * up, hp[1] - ny * r0 - dy / l * up]];
        let lx = -ny, ly = nx; void lx; void ly;
        const gr = g.createLinearGradient(hp[0] + nx * r0, hp[1] + ny * r0, hp[0] - nx * r0, hp[1] - ny * r0);
        const lit = ny < 0; gr.addColorStop(0, lit ? dim(kit.shorts, f * 1.08) : dim(kit.shortsD, f)); gr.addColorStop(0.5, dim(kit.shorts, f)); gr.addColorStop(1, lit ? dim(kit.shortsD, f) : dim(kit.shorts, f * 1.08));
        const mid = (a: [number, number], b: [number, number], o: number): [number, number] => [(a[0] + b[0]) / 2 + nx * o, (a[1] + b[1]) / 2 + ny * o];
        const sm: [number, number][] = [pts[0], mid(pts[0], pts[1], r0 * 0.12), pts[1], mid(pts[1], pts[2], 0), pts[2], mid(pts[2], pts[3], -r0 * 0.12), pts[3], mid(pts[3], pts[0], 0)];
        blob(g, sm, gr, ink);
      }
      // trim stripe down the side of the shorts, and the number on the near leg (NBA shorts carry it on the leg)
      g.strokeStyle = dim(kit.trim, f); g.lineWidth = px(0.012 * H); g.beginPath(); g.moveTo(hp[0], hp[1] - px(0.02 * H)); g.lineTo(hem[0], hem[1]); g.stroke();
      if (!side && num != null) {
        const mx = hp[0] + (hem[0] - hp[0]) * 0.55, my = hp[1] + (hem[1] - hp[1]) * 0.55, ang = Math.atan2(hem[1] - hp[1], hem[0] - hp[0]) - Math.PI / 2;
        g.save(); g.translate(mx, my); g.rotate(ang * 0.6); g.fillStyle = kit.num; g.font = `800 ${Math.max(7, px(0.05 * H))}px system-ui, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(String(num), fd * px(0.012 * H), 0); g.restore();
      }
    } });
    // arm: deltoid, upper arm, forearm, hand
    const armV = side ? 0.26 : -0.26;
    items.push({ v: v + armV, draw: (g) => {
      const s0 = P(A.a, armV), el = P(A.b, armV), wr = P(A.c, armV), tp = P(j.tips[side], armV);
      capsule(g, [el[0], el[1]], [wr[0], wr[1]], px(0.034 * H), px(0.024 * H), skin, skinD, skinL, ink);
      capsule(g, [s0[0], s0[1]], [el[0], el[1]], px(0.045 * H), px(0.034 * H), skin, skinD, skinL, ink);
      hand(g, [wr[0], wr[1]], [tp[0], tp[1]], j.hands[side].grip, px(0.026 * H), skin, skinD, skinL, ink, fd);
      // the deltoid with the jersey's arm-hole trim around it
      g.beginPath(); g.arc(s0[0], s0[1], px(0.047 * H), 0, Math.PI * 2); g.fillStyle = skin; g.fill();
      if (!side) { g.beginPath(); g.arc(s0[0] - fd * px(0.004 * H), s0[1] + px(0.004 * H), px(0.052 * H), Math.PI * 0.15, Math.PI * 0.85, false); g.strokeStyle = kit.trim; g.lineWidth = px(0.012 * H); g.stroke(); }
    } });
  }
  // torso (jersey over the top of the shorts) and the head
  items.push({ v, draw: (g) => {
    const T = (x: number, y: number): [number, number] => { const u = j.pel[0] + fd * (x * Math.cos(j.lean) * H) + Math.sin(j.lean) * fd * y * H, z = j.pel[1] + Math.cos(j.lean) * y * H - Math.sin(j.lean) * x * H; const q = proj(c, u, v, z); return [q[0], q[1]]; };
    // shorts waist
    blob(g, [T(-0.085, -0.05), T(-0.09, 0.03), T(-0.03, 0.05), T(0.07, 0.045), T(0.08, -0.02), T(0.04, -0.07), T(-0.04, -0.075)], kit.shorts, ink);
    // neck
    const nk = proj(c, j.neck[0], v, j.neck[1]), hd = proj(c, j.head[0], v, j.head[1]);
    capsule(g, [nk[0], nk[1]], [hd[0] - fd * px(0.01 * H), hd[1] + px(0.03 * H)], px(0.033 * H), px(0.03 * H), kit.skin, kit.skinD, kit.skinL, ink);
    // jersey: a tank top, chest forward, shoulder blades behind
    const jp = [T(-0.088, 0.0), T(-0.08, 0.1), T(-0.096, 0.19), T(-0.086, 0.255), T(-0.05, 0.29), T(-0.015, 0.296), T(0.035, 0.28), T(0.082, 0.248), T(0.104, 0.19), T(0.09, 0.12), T(0.078, 0.05), T(0.08, -0.005)];
    const top = T(0, 0.3), bot = T(0, 0), gr = g.createLinearGradient(top[0] - px(0.1 * H), top[1], bot[0] + px(0.1 * H), bot[1]);
    gr.addColorStop(0, dim(kit.jersey, 1.06)); gr.addColorStop(0.55, kit.jersey); gr.addColorStop(1, kit.jerseyD);
    blob(g, jp, gr, ink);
    // neckline and side panel trim
    g.strokeStyle = kit.trim; g.lineWidth = px(0.012 * H); g.lineCap = 'round';
    g.beginPath(); const n0 = T(-0.03, 0.287), n1 = T(0.005, 0.255), n2 = T(0.035, 0.272); g.moveTo(n0[0], n0[1]); g.quadraticCurveTo(n1[0], n1[1], n2[0], n2[1]); g.stroke();
    g.beginPath(); const p0 = T(-0.005, 0.225), p1 = T(-0.012, 0.1), p2 = T(-0.004, 0.025); g.moveTo(p0[0], p0[1]); g.quadraticCurveTo(p1[0], p1[1], p2[0], p2[1]); g.stroke();
    head(g, c, j, v, kit, hairStyle, ink);
  } });
}

function shoe(g: CanvasRenderingContext2D, c: Cam, u: number, v: number, z: number, pitch: number, fd: number, H: number, kit: Kit, f: number, ink: number) {
  const ca = Math.cos(pitch), sa = Math.sin(pitch);
  const pt = (x: number, y: number): [number, number] => { const q = proj(c, u + fd * (x * ca - y * sa) * H, v, z + (x * sa + y * ca) * H); return [q[0], q[1]]; };
  const up = [pt(-0.048, -0.002), pt(-0.044, 0.05), pt(-0.012, 0.058), pt(0.02, 0.04), pt(0.07, 0.022), pt(0.118, 0.012), pt(0.142, -0.012), pt(0.134, -0.036), pt(-0.044, -0.036)];
  blob(g, up, dim(kit.shoe, f), ink);
  // sole and a swoosh-free side stripe
  const so = [pt(-0.05, -0.022), pt(0.14, -0.022), pt(0.142, -0.04), pt(-0.048, -0.042)];
  poly(g, so, dim(kit.sole, f), 0);
  g.strokeStyle = dim(kit.sole, f * 0.9); g.lineWidth = Math.max(1, ink * 0.9); g.beginPath(); const a = pt(-0.03, 0.02), b = pt(0.06, 0.004); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.stroke();
}

function hand(g: CanvasRenderingContext2D, wr: [number, number], tip: [number, number], grip: string, r: number, skin: string, skinD: string, skinL: string, ink: number, fd: number) {
  const dx = tip[0] - wr[0], dy = tip[1] - wr[1], L = Math.hypot(dx, dy) || 1, ux = dx / L, uy = dy / L;
  const palm: [number, number] = [wr[0] + ux * L * 0.45, wr[1] + uy * L * 0.45];
  if (grip === 'open') {
    // palm, four fingers fanned a little, thumb off to the side
    capsule(g, wr, palm, r * 0.95, r * 1.05, skin, skinD, skinL, ink);
    for (let i = -1; i <= 1; i++) { const a = Math.atan2(uy, ux) + i * 0.16, fl = L * (i === 0 ? 0.58 : 0.5); capsule(g, palm, [palm[0] + Math.cos(a) * fl, palm[1] + Math.sin(a) * fl], r * 0.45, r * 0.32, skin, skinD, skinL, ink * 0.7); }
    const ta = Math.atan2(uy, ux) - fd * 0.9; capsule(g, [wr[0] + ux * L * 0.2, wr[1] + uy * L * 0.2], [wr[0] + ux * L * 0.2 + Math.cos(ta) * L * 0.35, wr[1] + uy * L * 0.2 + Math.sin(ta) * L * 0.35], r * 0.42, r * 0.32, skin, skinD, skinL, ink * 0.7);
  } else if (grip === 'rim') {
    capsule(g, wr, [wr[0] + ux * L * 0.75, wr[1] + uy * L * 0.75], r, r * 0.8, skin, skinD, skinL, ink);
  } else {
    // ball / fist: a cupped mitten
    capsule(g, wr, [wr[0] + ux * L * (grip === 'fist' ? 0.55 : 0.85), wr[1] + uy * L * (grip === 'fist' ? 0.55 : 0.85)], r, r * (grip === 'fist' ? 1.15 : 0.75), skin, skinD, skinL, ink);
  }
}

function head(g: CanvasRenderingContext2D, c: Cam, j: Joints, v: number, kit: Kit, style: number, ink: number) {
  const H = j.H, R = SEG.head * H, fd = j.fd, t = j.headAng + j.lean * 0.0, ct = Math.cos(t), st = Math.sin(t);
  const P = (x: number, y: number): [number, number] => { const xx = x * ct - y * st, yy = x * st + y * ct, q = proj(c, j.head[0] + fd * xx * R, v, j.head[1] + yy * R); return [q[0], q[1]]; };
  const hk = proj(c, j.head[0], v, j.head[1])[2], ir = R * hk;
  // the back of the hair first (long styles), then the skull and face, then the ear, the eye, the hair cap
  if (style === 4) blob(g, [P(-0.2, 0.9), P(-1.02, 0.4), P(-1.1, -0.35), P(-0.85, -0.85), P(-0.45, -0.5), P(-0.4, 0.4)], kit.hair, ink);
  const face = [P(-0.95, 0.35), P(-0.6, 0.92), P(0.1, 1.02), P(0.72, 0.62), P(0.95, 0.2), P(1.18, -0.08), P(1.0, -0.26), P(1.04, -0.42), P(0.92, -0.72), P(0.45, -0.95), P(0.0, -0.82), P(-0.55, -0.7), P(-0.98, -0.25)];
  const hc = P(0, 0), gr = g.createRadialGradient(hc[0] + fd * ir * 0.3, hc[1] - ir * 0.4, ir * 0.1, hc[0], hc[1], ir * 1.25);
  gr.addColorStop(0, kit.skinL); gr.addColorStop(0.55, kit.skin); gr.addColorStop(1, kit.skinD);
  blob(g, face, gr, ink);
  const ear = P(-0.15, -0.08); g.beginPath(); g.ellipse(ear[0], ear[1], ir * 0.15, ir * 0.24, 0, 0, Math.PI * 2); g.fillStyle = kit.skinD; g.fill();
  const eye = P(0.7, 0.05); g.beginPath(); g.ellipse(eye[0], eye[1], ir * 0.07, ir * 0.1, 0, 0, Math.PI * 2); g.fillStyle = '#120c09'; g.fill();
  const b0 = P(0.5, 0.26), b1 = P(0.9, 0.22); g.strokeStyle = '#1a120d'; g.lineWidth = Math.max(1, ir * 0.08); g.beginPath(); g.moveTo(b0[0], b0[1]); g.lineTo(b1[0], b1[1]); g.stroke();
  // hair: short, buzz, high top, headband, long
  const capT = style === 1 ? 0.1 : 0.2;
  const cap = [P(0.62, 0.62 + capT * 0.4), P(0.12, 1.0 + capT), P(-0.62, 0.92 + capT * 0.6), P(-1.0 - capT * 0.4, 0.3), P(-0.92, -0.05), P(-0.55, 0.42), P(0.05, 0.72), P(0.55, 0.55)];
  if (style === 2) cap.splice(1, 2, P(0.45, 1.25), P(0.2, 1.5), P(-0.7, 1.45), P(-0.9, 0.95));
  blob(g, cap, kit.hair, ink * 0.8);
  if (style === 3) { const a = P(0.72, 0.5), m = P(0.0, 0.88), b = P(-0.95, 0.3); g.strokeStyle = kit.trim; g.lineWidth = ir * 0.2; g.beginPath(); g.moveTo(a[0], a[1]); g.quadraticCurveTo(m[0], m[1], b[0], b[1]); g.stroke(); }
}

/** The ball: leather gradient, the eight-panel seams turning with its spin, a floor shadow. */
export function ballItem(c: Cam, u: number, v: number, z: number, ang: number, items: Item[], key = v) {
  items.push({ v: key, draw: (g) => {
    const q = proj(c, u, v, z), r = BALL_R * q[2];
    const gr = g.createRadialGradient(q[0] - r * 0.35, q[1] - r * 0.4, r * 0.1, q[0], q[1], r);
    gr.addColorStop(0, '#f39a55'); gr.addColorStop(0.55, '#d8641f'); gr.addColorStop(1, '#7c3410');
    g.beginPath(); g.arc(q[0], q[1], r, 0, Math.PI * 2); g.fillStyle = gr; g.fill();
    g.lineWidth = Math.max(1, r * 0.1); g.strokeStyle = INK; g.stroke();
    g.save(); g.beginPath(); g.arc(q[0], q[1], r * 0.97, 0, Math.PI * 2); g.clip(); g.translate(q[0], q[1]); g.rotate(-ang);
    g.strokeStyle = 'rgba(20,10,6,0.9)'; g.lineWidth = Math.max(0.8, r * 0.075);
    g.beginPath(); g.moveTo(-r, 0); g.lineTo(r, 0); g.stroke();
    g.beginPath(); g.ellipse(0, 0, r * 0.32, r, 0, 0, Math.PI * 2); g.stroke();
    g.beginPath(); g.arc(-r * 1.35, 0, r * 0.95, -0.9, 0.9); g.stroke();
    g.beginPath(); g.arc(r * 1.35, 0, r * 0.95, Math.PI - 0.9, Math.PI + 0.9); g.stroke();
    g.restore();
  } });
}

/** Ring, net and glass, split into pieces with their own depth so the ball can drop in front of the back iron and behind the front. */
export function hoopItems(c: Cam, D: number, dip: number, net: (k: number, j: number) => [number, number, number], strings: number, nodes: number, items: Item[]) {
  // glass, edge-on, and the bracket
  items.push({ v: 4, draw: (g) => {
    const a = proj(c, D + BOARD_GAP, -3, 9), b = proj(c, D + BOARD_GAP, -3, 12.5), d = proj(c, D + BOARD_GAP, 3, 12.5), e = proj(c, D + BOARD_GAP, 3, 9), w = Math.max(2, 0.1 * a[2]);
    g.fillStyle = 'rgba(210,225,255,0.07)'; g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.lineTo(d[0] + w, d[1]); g.lineTo(e[0] + w, e[1]); g.closePath(); g.fill();
    g.strokeStyle = 'rgba(230,238,255,0.45)'; g.lineWidth = Math.max(1, 0.05 * a[2]); g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.stroke();
    const s0 = proj(c, D + RIM_R, 0, RIM_Z - 0.05), s1 = proj(c, D + BOARD_GAP, 0, RIM_Z - 0.05), s2 = proj(c, D + BOARD_GAP, 0, RIM_Z - 0.55);
    g.fillStyle = '#2b2f3d'; g.beginPath(); g.moveTo(s0[0], s0[1] - s0[2] * 0.04); g.lineTo(s1[0], s1[1] - s1[2] * 0.04); g.lineTo(s2[0], s2[1]); g.lineTo(s0[0], s0[1] + s0[2] * 0.12); g.closePath(); g.fill();
  } });
  // the ring in 24 pieces
  const n = 24;
  for (let i = 0; i < n; i++) {
    const a0 = i / n * Math.PI * 2, a1 = (i + 1) / n * Math.PI * 2, vm = Math.sin((a0 + a1) / 2) * RIM_R;
    items.push({ v: vm + 0.05, draw: (g) => {
      const z0 = RIM_Z - dip * Math.max(0, -Math.cos(a0)), z1 = RIM_Z - dip * Math.max(0, -Math.cos(a1));
      const p = proj(c, D + Math.cos(a0) * RIM_R, Math.sin(a0) * RIM_R, z0), q = proj(c, D + Math.cos(a1) * RIM_R, Math.sin(a1) * RIM_R, z1);
      g.strokeStyle = vm > 0 ? '#b8441a' : '#ff6a24'; g.lineWidth = Math.max(2, 0.075 * p[2]); g.lineCap = 'round';
      g.beginPath(); g.moveTo(p[0], p[1]); g.lineTo(q[0], q[1]); g.stroke();
    } });
  }
  // net cords: each knot to the next one down on its own cord and on the neighbouring cord (the diamond mesh)
  for (let k = 0; k < strings; k++) for (let j = 0; j < nodes - 1; j++) {
    const a = net(k, j), b1 = net(k, j + 1), b2 = net((k + (j % 2 ? 1 : strings - 1)) % strings, j + 1);
    for (const b of [b1, b2]) {
      const vm = (a[1] + b[1]) / 2;
      items.push({ v: vm, draw: (g) => {
        const p = proj(c, a[0], a[1], a[2]), q = proj(c, b[0], b[1], b[2]);
        g.strokeStyle = vm > 0 ? 'rgba(200,205,215,0.55)' : 'rgba(250,250,252,0.92)'; g.lineWidth = Math.max(1, 0.03 * p[2]);
        g.beginPath(); g.moveTo(p[0], p[1]); g.lineTo(q[0], q[1]); g.stroke();
      } });
    }
  }
}

/** The faint floor light under the action, and soft contact shadows (they shrink and fade as a body or the ball rises). */
export function floor(g: CanvasRenderingContext2D, c: Cam, shadows: { u: number; v: number; r: number; h: number }[]) {
  const a = proj(c, c.cu, 0, 0), w = c.W * 0.75;
  const gr = g.createRadialGradient(a[0], a[1], 0, a[0], a[1], w);
  gr.addColorStop(0, 'rgba(120,135,170,0.10)'); gr.addColorStop(1, 'rgba(120,135,170,0)');
  g.save(); g.translate(a[0], a[1]); g.scale(1, 0.16); g.translate(-a[0], -a[1]); g.fillStyle = gr; g.beginPath(); g.arc(a[0], a[1], w, 0, Math.PI * 2); g.fill(); g.restore();
  for (const s of shadows) {
    const q = proj(c, s.u, s.v, 0), fade = Math.max(0, 1 - s.h / 6), rr = s.r * q[2] * (1 - s.h * 0.05);
    if (fade <= 0 || rr <= 0) continue;
    g.save(); g.translate(q[0], q[1]); g.scale(1, 0.22); g.beginPath(); g.arc(0, 0, rr, 0, Math.PI * 2); g.fillStyle = `rgba(0,0,0,${0.55 * fade})`; g.fill(); g.restore();
  }
}
