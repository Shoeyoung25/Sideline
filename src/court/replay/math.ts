// Copyright (c) 2026 Shuyang Fei. All rights reserved. Not licensed for use, copying or distribution; see LICENSE.
/* Small math for the slow-mo replay. Everything here is deterministic (no Math.random): the same shot always replays the same. */

export const G = 32.17;          // gravity, ft/s^2
export const BALL_R = 0.39;      // a men's ball is 9.4 in across
export const RIM_R = 0.75;       // 18 in ring
export const RIM_Z = 10;
export const BOARD_GAP = 1.25;   // rim center to the face of the glass, ft

export const clamp = (x: number, a: number, b: number) => (x < a ? a : x > b ? b : x);
export const lerp = (a: number, b: number, u: number) => a + (b - a) * u;
export const smooth = (u: number) => { u = clamp(u, 0, 1); return u * u * (3 - 2 * u); };
/** 0 before a, 1 after b, smooth between. */
export const ramp = (s: number, a: number, b: number) => smooth((s - a) / (b - a || 1e-6));
export const hyp = Math.hypot;

/** A tiny deterministic hash in [0, 1). */
export function hash01(a: number, b: number): number {
  let h = (a * 374761393 + b * 668265263) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/** Keyframed value: [time, value] pairs (times ascending), smooth (cubic Hermite with zero end slopes, Catmull-Rom inside). */
export function keys(k: [number, number][], s: number): number {
  const n = k.length; if (s <= k[0][0]) return k[0][1]; if (s >= k[n - 1][0]) return k[n - 1][1];
  let i = 0; while (i < n - 2 && s > k[i + 1][0]) i++;
  const [t0, p0] = k[i], [t1, p1] = k[i + 1], h = t1 - t0, u = (s - t0) / h;
  const m0 = i > 0 ? (p1 - k[i - 1][1]) / (t1 - k[i - 1][0]) * h : 0, m1 = i < n - 2 ? (k[i + 2][1] - p0) / (k[i + 2][0] - t0) * h : 0;
  const u2 = u * u, u3 = u2 * u;
  return (2 * u3 - 3 * u2 + 1) * p0 + (u3 - 2 * u2 + u) * m0 + (-2 * u3 + 3 * u2) * p1 + (u3 - u2) * m1;
}
/** Keyframed 2D point. */
export function keys2(k: [number, number, number][], s: number): [number, number] {
  return [keys(k.map((q) => [q[0], q[1]] as [number, number]), s), keys(k.map((q) => [q[0], q[2]] as [number, number]), s)];
}

/** Two-bone IK in a plane: root, target, bone lengths, and a hint point the middle joint bends toward. Returns the middle joint. */
export function ik(rx: number, rz: number, tx: number, tz: number, l1: number, l2: number, hx: number, hz: number): [number, number] {
  const dx = tx - rx, dz = tz - rz, d = clamp(hyp(dx, dz), Math.abs(l1 - l2) + 1e-4, l1 + l2 - 1e-4);
  const a = Math.acos(clamp((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), -1, 1)), base = Math.atan2(dz, dx);
  const j1: [number, number] = [rx + l1 * Math.cos(base + a), rz + l1 * Math.sin(base + a)], j2: [number, number] = [rx + l1 * Math.cos(base - a), rz + l1 * Math.sin(base - a)];
  return hyp(j1[0] - hx, j1[1] - hz) < hyp(j2[0] - hx, j2[1] - hz) ? j1 : j2;
}
/** Clamp a target to within reach of a root. */
export function reach(rx: number, rz: number, tx: number, tz: number, max: number): [number, number] {
  const d = hyp(tx - rx, tz - rz); if (d <= max) return [tx, tz]; return [rx + (tx - rx) * max / d, rz + (tz - rz) * max / d];
}
