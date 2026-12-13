// @ts-nocheck
// Copyright (c) 2026 Shuyang Fei. All rights reserved. Not licensed for use, copying or distribution; see LICENSE.
/* Sideline: the whiteboard. Everything drawn on a canvas lives here: the printed court, the magnets,
   coaching notation (solid = cut, dashed = pass, zigzag = dribble, T = screen), the play diagrams,
   the recording player and the play drawing tool. Half-court coordinates: x -25..25, y = feet from the baseline, hoop at (0, 5.25). */
var root: any = typeof window !== 'undefined' ? window : globalThis; // window on old Safari, which has no globalThis
import { S } from './state';

export var B: any = {};
export var CHALK = '#fffdf8', DARK = '#14151c', GO = '#ffd23f';
export var INK = CHALK, GREY = 'rgba(255,253,248,0.42)', PRINT = CHALK, BLUE = CHALK, RED = DARK, GREEN = GO, ORANGE = '#ff7a1a', BOARD = '#1e8f8a';
export var OPEN = '#3ddc84', TIGHT = '#ff5a4e'; // an open look and a tight one (the V2 court's LOOK.open and LOOK.tight)
B.COL = { ink: INK, blue: BLUE, red: RED, green: GREEN, go: GO, chalk: CHALK, orange: ORANGE }; // the screens draw with these too
// every gym has its own paint. On defense the paint flips, so the floor itself says which end you are on.
export var GYMS = {
  home: { name: 'Sideline', out: '#0b1531', floor: '#13234c', arc: '#162956', key: '#1c3270' }, // the front door: night-game navy, the ball is the only color
  rec: { name: 'Rec Center', out: '#0d5a5e', floor: '#1e8f8a', arc: '#187d79', key: '#f2684a' },
  annex: { name: 'The Annex', out: '#232879', floor: '#3d49d6', arc: '#3440c2', key: '#ff8ab0' },
  top: { name: 'Blacktop', out: '#202229', floor: '#474b59', arc: '#3c404d', key: '#2fae7c' },
  gym: { name: 'Field House', out: '#152247', floor: '#cf9354', arc: '#cb8f51', key: '#24418c', wood: '#c4874a' } // every game screen: the V2 court's maple and navy paint (src/court/look.ts), so the board you call a play on is the floor it is played on
};
export function shade(hex, f) { var n = parseInt(hex.slice(1), 16), r = n >> 16, g = (n >> 8) & 255, b = n & 255; r = Math.round(r * f); g = Math.round(g * f); b = Math.round(b * f); return '#' + ((1 << 24) + (Math.min(255, r) << 16) + (Math.min(255, g) << 8) + Math.min(255, b)).toString(16).slice(1); }
S.T = GYMS.rec;
B.GYMS = GYMS;
B.theme = function (id, flip) {
  var g = GYMS[id] || GYMS.rec; if (g.wood) flip = false; // the V2 court never flips its paint (V1's flipped navy floor on defense is archived)
  S.T = flip ? { name: g.name, floor: shade(g.key, 0.92), arc: shade(g.key, 0.8), key: g.floor, out: shade(g.key, 0.46) } : g; BOARD = S.T.floor;
  if (root.document) { var st = root.document.documentElement.style; st.setProperty('--out', S.T.out); st.setProperty('--floor', S.T.floor); st.setProperty('--key', S.T.key); st.setProperty('--arc', S.T.arc); var m = root.document.querySelector('meta[name=theme-color]'); if (m) m.setAttribute('content', S.T.out); }
  return S.T;
};
export var HAND = '"Archivo", "Roboto", "Helvetica Neue", Arial, sans-serif';
export var PRINTF = HAND;
// keep a name on the canvas: a player on the sideline gets his label nudged in rather than cut in half
export function inside(ctx, x, half) { if (!ctx.getTransform) return x; var m = ctx.getTransform(), a = m.a || 1, sx = a * x + m.e, lo = (half + 2) * a, hi = ctx.canvas.width - (half + 2) * a; if (hi <= lo) return x; return (Math.max(lo, Math.min(hi, sx)) - m.e) / a; }
export function label(ctx, txt, x, y, px, col) { txt = String(txt).toUpperCase(); px = px * 0.9; ctx.save(); ctx.font = '800 ' + Math.round(px) + 'px ' + HAND; x = inside(ctx, x, ctx.measureText(txt).width / 2 + px * 0.15); ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round'; ctx.lineWidth = Math.max(2.5, px * 0.3); ctx.strokeStyle = 'rgba(20,21,28,0.55)'; ctx.strokeText(txt, x, y); ctx.fillStyle = col === RED ? 'rgba(255,253,248,0.72)' : CHALK; ctx.fillText(txt, x, y); ctx.restore(); }
B.DEPTH = 37; // feet of court shown, from the baseline out

export function fit(cv, wCss, hCss) {
  var dpr = Math.min(3, root.devicePixelRatio || 1);
  if (cv.width !== Math.round(wCss * dpr) || cv.height !== Math.round(hCss * dpr)) { cv.width = Math.round(wCss * dpr); cv.height = Math.round(hCss * dpr); cv.style.width = wCss + 'px'; cv.style.height = hCss + 'px'; }
  var ctx = cv.getContext('2d'); ctx.setTransform(dpr, 0, 0, dpr, 0, 0); return ctx;
}
// a view maps feet to pixels
export function view(w, h, depth) { var s = Math.min(w / 53, h / ((depth || B.DEPTH) + 2.5)); return { s: s, w: w, h: h, ox: w / 2, oy: s * 1.4, X: function (hx) { return w / 2 + hx * s; }, Y: function (hy) { return s * 1.4 + hy * s; }, hx: function (px) { return (px - w / 2) / s; }, hy: function (py) { return (py - s * 1.4) / s; } }; }
B.size = function (wCss, depth) { return Math.round(wCss / 53 * ((depth || B.DEPTH) + 2.5)); };
