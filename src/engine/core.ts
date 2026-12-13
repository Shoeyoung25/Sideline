// @ts-nocheck
// Copyright (c) 2026 Shuyang Fei. All rights reserved. Not licensed for use, copying or distribution; see LICENSE.
/* Sideline: possession engine. No DOM. Runs one possession at a time on a full court.
   World: x 0..50 ft, y 0..94 ft. Team 0 attacks the hoop at y = 88.75, team 1 the hoop at y = 5.25.
   Plays use half-court coordinates (hx -25..25, hy = feet from the baseline of the hoop being attacked). */

export var CW = 50, CL = 94, RIMY = 5.25;
export function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
export function dist(ax, ay, bx, by) { var dx = ax - bx, dy = ay - by; return Math.sqrt(dx * dx + dy * dy); }
export function pd(a, b) { return dist(a.x, a.y, b.x, b.y); }
export function mulberry(a) { return function () { a |= 0; a = a + 0x6D2B79F5 | 0; var t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
export function h2w(team, hx, hy) { return team === 0 ? { x: 25 - hx, y: CL - hy } : { x: 25 + hx, y: hy }; }
export function w2h(team, x, y) { return team === 0 ? { hx: 25 - x, hy: CL - y } : { hx: x - 25, hy: y }; }
export function hoop(team) { return { x: 25, y: team === 0 ? CL - RIMY : RIMY }; }
export function unit(ax, ay, bx, by) { var dx = bx - ax, dy = by - ay, l = Math.sqrt(dx * dx + dy * dy) || 1; return { x: dx / l, y: dy / l, l: l }; }
export function segDist(px, py, ax, ay, bx, by, lo) {
  var dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy || 1;
  var u = clamp(((px - ax) * dx + (py - ay) * dy) / l2, lo || 0, 1);
  return dist(px, py, ax + dx * u, ay + dy * u);
}
// The court's lines, in half-court feet (h = w2h(...): hx across from the middle, hy up from the baseline; d = feet from the rim):
// behind the three-point arc (23.75 ft, 22 ft along the corners below 14.2 ft), and the corner, where the short three is taken.
export function behindArc(h, d) { return d >= 23.75 || (Math.abs(h.hx) >= 22 && h.hy < 14.2); }
export function inCorner(h) { return Math.abs(h.hx) >= 20 && h.hy < 14.5; }
// How fast a man moves (ft/s), from his speed rating: his half-court run (10 to 16), and the closeout sprint (E.V2.CLV0 plus up to E.V2.CLVK).
export function runSpeed(r) { return 10 + r.spd / 99 * 6; }
export function closeoutSpeed(r) { return E.V2.CLV0 + r.spd / 99 * E.V2.CLVK; }
export var F5 = [[0, 30], [-18.5, 22], [18.5, 22], [-22.5, 6.5], [22.5, 6.5]];
export var F41 = [[0, 30], [-18.5, 22], [18.5, 22], [22.5, 6.5], [-7.5, 9.5]];
export var FHS = [[0, 31], [-19, 21], [22.5, 6.5], [-22.5, 6.5], [7, 19]];
export var SPOTS = [[0, 30], [-18.5, 22], [18.5, 22], [-22.5, 6.5], [22.5, 6.5], [-11, 28], [11, 28]];
export var ZONE = [[-9, 21], [9, 21], [-13, 9.5], [13, 9.5], [0, 8]];

// The engine's public object. api.ts fills it in once every part has loaded; parts reach E.K and the flags through it.
export var E: any = {};
