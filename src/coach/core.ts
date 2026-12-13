// @ts-nocheck
// Copyright (c) 2026 Shuyang Fei. All rights reserved. Not licensed for use, copying or distribution; see LICENSE.
/* Sideline: the coaching layer. No DOM. Turns a coach's few calls into engine plans, runs possessions,
   holds the computer coach and the auction. Works in the browser and in node (for tests). */
var root: any = typeof window !== 'undefined' ? window : globalThis; // window on old Safari, which has no globalThis
import { BB } from '@sl/data';

export var C: any = {};
export function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
export function mulberry(a) { return function () { a |= 0; a = a + 0x6D2B79F5 | 0; var t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
C.rng = mulberry;
C.P = function (id) { return BB.players[id]; };
C.byName = function (n) { for (var i = 0; i < BB.players.length; i++) if (BB.players[i].name === n) return BB.players[i]; return null; };
// slot 1 to 5 runs small to big, the way a coach numbers a lineup
C.lineup = function (ids) { return ids.slice().sort(function (a, b) { var p = C.P(a), q = C.P(b); return p.r.hgt - q.r.hgt || q.r.ply - p.r.ply || a - b; }); };
C.ftin = function (inches) { return Math.floor(inches / 12) + '\'' + (inches % 12) + '"'; };
