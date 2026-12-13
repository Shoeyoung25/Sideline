// @ts-nocheck
// Copyright (c) 2026 Shuyang Fei. All rights reserved. Not licensed for use, copying or distribution; see LICENSE.
/* coach.js: the coaching side of the V2 engine switch (Dec 3 2026). Off by default.
   C.v2.engine(true) turns the V2 engine on (E.REAL) and adds what only it can run: the Ice and At-the-level coverages, and named
   actions from real playbooks (Spain pick and roll, Chicago, Floppy, Hammer, Ghost). C.v2.engine(false) takes them out again, so
   with the switch off the playbook, the looks and the computer coach are exactly V1's (tests/classic.js).
   A game remembers which engine it was started with (G.rv), so both phones in a friend game play the same one. */
import { E } from '@sl/engine';
import { C } from './core';
import { KTAB } from './computer';

function A(k, s, x, y) { return k === 'pass' ? { k: k, s: s, to: x } : k === 'sh' ? { k: k, s: s } : { k: k, s: s, x: x, y: y }; }
// Named actions. Each is a few lines of the same notation as the V1 playbook (data/card.ts). Sources: The Basketball Action
// Dictionary; coaching notes in the V2 basketball research.
export var PLAYS2 = [
  { id: 'spain', name: 'Spain pick and roll', group: 'Pick and roll', note: '5 screens for 1 and rolls. 2 back-screens the big who drops, then pops to the top for a three.',
    setup: [[0, 31], [0, 20], [-22.5, 6.5], [22.5, 6.5], [-4, 27]], ball: 0,
    beats: [[A('scr', 4, 3.5, 29.5)], [A('drv', 0, 9, 17), A('mv', 4, -1, 8), A('scr', 1, 1, 17)], [A('mv', 1, -4, 26.5), { k: 'opt', s: 0, list: [{ k: 'lay' }, { k: 'pass', to: 4 }, { k: 'pass', to: 1 }, { k: 'sh' }] }]] },
  { id: 'ghost', name: 'Ghost screen', group: 'Pick and roll', note: '5 runs up to screen for 1, then slips away before contact. Beats a hedge, a trap or a switch that jumps the screen.',
    setup: [[0, 31], [-18.5, 22], [18.5, 22], [-22.5, 6.5], [5, 20]], ball: 0,
    beats: [[{ k: 'mv', s: 4, x: 3.5, y: 28.5, ghost: 1 }], [A('drv', 0, -8, 16), A('mv', 4, 9, 24), { k: 'opt', s: 0, list: [{ k: 'pass', to: 4 }, { k: 'lay' }, { k: 'pass', to: 1 }, { k: 'sh' }] }]] },
  { id: 'chicago', name: 'Chicago', group: 'Handoffs', note: '2 comes up off a pin down from 4 and straight into a handoff from 5 at the top, going downhill.',
    setup: [[-6, 30], [-22.5, 6.5], [22.5, 6.5], [-13, 13], [0, 24]], ball: 0,
    beats: [[A('pass', 0, 4), A('mv', 0, 18, 24)], [A('scr', 3, -18.5, 11)], [{ k: 'ho', s: 4, to: 1, w: [[-19, 13], [-12, 21]] }, { k: 'drv', s: 1, x: 3, y: 12, w: [[-2, 22]] }], [A('mv', 4, 1, 8), { k: 'opt', s: 1, list: [{ k: 'lay' }, { k: 'pass', to: 4 }, { k: 'pass', to: 2 }, { k: 'sh' }] }]] },
  { id: 'floppy', name: 'Floppy', group: 'Off-ball screens', note: '2 starts under the rim between a single screen and a double. He comes off the double to the wing for the catch.',
    setup: [[0, 30], [0, 6], [-9, 10], [8.5, 9.5], [11.5, 13]], ball: 0,
    beats: [[A('scr', 2, -9, 10), A('scr', 3, 8, 9), A('scr', 4, 11, 12.5)], [{ k: 'mv', s: 1, x: 18.5, y: 21, w: [[6, 6.5], [14, 12]] }], [A('pass', 0, 1)], [{ k: 'opt', s: 1, list: [{ k: 'sh' }, { k: 'pass', to: 4 }, { k: 'lay' }] }]] },
  { id: 'hammer', name: 'Hammer', group: 'Isolation', note: '1 drives baseline from the wing. On the weak side 5 screens 2, who fades to the corner for the kick-out.',
    setup: [[18.5, 22], [-17, 15], [0, 28], [22.5, 6.5], [-11, 8]], ball: 0,
    beats: [[A('drv', 0, 13, 7), A('scr', 4, -16, 11.5)], [A('mv', 1, -22.5, 6.5), { k: 'opt', s: 0, list: [{ k: 'pass', to: 1 }, { k: 'lay' }, { k: 'pass', to: 2 }, { k: 'sh' }] }]] }
];
var ROLES2 = { spain: [[0, 'Ball handler', 'handler'], [4, 'Screener', 'roller'], [1, 'Back screens, pops', 'shooter']], ghost: [[0, 'Ball handler', 'handler'], [4, 'Fakes the screen', 'popper']],
  chicago: [[1, 'Comes off both', 'driver'], [4, 'Hands it off', 'screener']], floppy: [[1, 'Shooter', 'shooter'], [3, 'Screener', 'screener']], hammer: [[0, 'Drives baseline', 'handler'], [1, 'Corner shooter', 'shooter']] };
var GROUP2 = { spain: 'pnr', ghost: 'pnr', chicago: 'handoff', floppy: 'screen', hammer: 'drive' }, KIND2 = { spain: 'pnr', ghost: 'pnr', chicago: 'drive', floppy: 'screen', hammer: 'drive' };
// points per trip of every play against the eleven looks (V1's nine, then ice, at the level), measured with the V2 engine on:
// node tests/matrix2.js 100 (600 trips a cell, Dec 3 2026). With the switch on these replace the V1 table, and the computer's
// table by play kind (KTAB) becomes the average of its plays.
export var TABLE2 = { spain: [1.10, 1.25, 1.15, 1.21, 1.43, 1.41, 1.29, 1.06, 1.12, 1.08, 1.03], ghost: [1.01, 1.12, 1.12, 1.11, 1.36, 1.27, 1.28, 0.99, 1.01, 1.01, 1.12], chicago: [1.00, 1.04, 1.03, 1.01, 1.56, 1.31, 1.28, 0.91, 1.09, 1.02, 1.00], floppy: [1.07, 1.07, 1.07, 1.01, 1.46, 1.27, 1.27, 0.92, 1.07, 1.07, 1.07], hammer: [1.09, 1.09, 1.09, 1.10, 1.30, 1.36, 1.29, 1.05, 1.09, 1.09, 1.09] };
var TABLE1 = { hpnr: [1.16, 1.34, 1.23, 1.15, 1.43, 1.26, 1.29, 1.05, 1.19, 1.18, 1.14], ppop: [1.15, 1.10, 1.21, 1.23, 1.35, 1.44, 1.21, 0.99, 1.24, 1.12, 1.09], horns: [1.23, 1.35, 1.18, 1.14, 1.43, 1.45, 1.41, 1.04, 1.31, 1.19, 1.15], pin: [1.04, 1.04, 1.04, 1.10, 1.37, 1.25, 1.17, 0.95, 1.04, 1.04, 1.04], flare: [1.11, 1.11, 1.11, 1.05, 1.21, 1.26, 1.15, 1.06, 1.11, 1.11, 1.11], dho: [1.17, 1.10, 1.00, 1.20, 1.36, 1.50, 1.39, 0.92, 1.00, 1.14, 1.06], weave: [1.07, 1.06, 1.10, 1.09, 1.47, 1.37, 1.28, 1.02, 1.08, 1.09, 1.07], gng: [1.32, 1.32, 1.32, 1.31, 1.39, 1.44, 1.34, 1.30, 1.32, 1.32, 1.32], back: [1.11, 1.11, 1.11, 1.13, 1.26, 1.24, 1.33, 1.22, 1.11, 1.11, 1.11], post: [1.13, 1.13, 1.13, 1.13, 1.13, 1.15, 1.06, 1.08, 1.13, 1.13, 1.13], iso: [0.98, 0.98, 0.98, 0.98, 1.18, 1.19, 1.29, 0.97, 0.98, 0.98, 0.98], dnk: [1.07, 1.07, 1.07, 1.07, 1.37, 1.29, 1.23, 1.01, 1.07, 1.07, 1.07] };
// the V1 plays against the two new looks: ice takes the middle pick and roll away and gives up the sideline; at the level sits between drop and hedge
var LOOKS2 = [{ sch: 'man', cover: 'ice' }, { sch: 'man', cover: 'level' }];
var COVERS2 = [{ id: 'ice', name: 'Ice', note: 'Sit on the screen side and send the ball handler to the sideline, where the big waits. Takes the middle pick and roll away, but a quick guard gets the sideline drive and the skip pass is open.' },
  { id: 'level', name: 'At the level', note: 'The screener\'s man steps up level with the screen, shows his body, and is back on the roller sooner than a hedge. Fewer pull-ups than a drop, less open roll than a hedge.' }];

C.v2 = C.v2 || {}; // everything V2 adds to the coach lives under C.v2, so V1's coach keeps its shape (tests/classic.js)
var on = false, saved = null;
C.v2.engine = function (v) {
  v = !!v; E.REAL = v; if (v === on) return on;
  on = v;
  if (v) {
    saved = { kt: {}, tb: {} };
    PLAYS2.forEach(function (p) { C.PLAYS.push(p); C.ROLES[p.id] = ROLES2[p.id]; C.GROUP[p.id] = GROUP2[p.id]; C.KIND[p.id] = KIND2[p.id]; C.TABLE[p.id] = TABLE2[p.id]; });
    LOOKS2.forEach(function (L) { C.LOOKS.push(L); }); COVERS2.forEach(function (c) { C.COVERS.push(c); });
    for (var id in TABLE1) if (C.TABLE[id]) { saved.tb[id] = C.TABLE[id]; C.TABLE[id] = TABLE1[id].slice(); }
    for (var k in KTAB) {
      var rows = []; for (var id3 in C.TABLE) if (C.KIND[id3] === k && C.TABLE[id3].length === 11) rows.push(C.TABLE[id3]);
      saved.kt[k] = KTAB[k]; KTAB[k] = rows.length ? rows[0].map(function (_, j) { return +(rows.reduce(function (a, r) { return a + r[j]; }, 0) / rows.length).toFixed(2); }) : KTAB[k].concat([KTAB[k][0], KTAB[k][0]]);
    }
  } else {
    C.PLAYS = C.PLAYS.filter(function (p) { return !TABLE2[p.id]; }); PLAYS2.forEach(function (p) { delete C.ROLES[p.id]; delete C.GROUP[p.id]; delete C.KIND[p.id]; delete C.TABLE[p.id]; });
    C.LOOKS.length = 9; C.COVERS = C.COVERS.filter(function (c) { return c.id !== 'ice' && c.id !== 'level'; });
    if (saved) { for (var id2 in saved.tb) C.TABLE[id2] = saved.tb[id2]; for (var k2 in saved.kt) KTAB[k2] = saved.kt[k2]; saved = null; }
  }
  return on;
};
// the computer's pick between the two new coverages, by personnel: ice a handler who lives in the middle pick and roll, at the level
// against a pull-up shooter when the big can move his feet
C.v2.def = function (exp, pw, hh, dbig) {
  if (exp.length < 11) return;
  exp[9] += pw * (clamp((hh.c.hdl - 84) * 0.004, -0.03, 0.05) - clamp((hh.c.spd - 84) * 0.004, -0.03, 0.04));
  exp[10] += pw * (clamp((Math.max(hh.r.mid, hh.r.three) - 82) * 0.005, -0.04, 0.06) - clamp((70 - dbig.r.spd) * 0.004, -0.03, 0.05));
};
function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
// usage: each player's share of his team's shots so far this game (the V2 engine's usage curve reads it); null early in a game
C.v2.usage = function (G, off) {
  var n = [0, 0, 0, 0, 0], t = 0; (G.hist || []).forEach(function (h) { if (h.off === off && h.whoSlot >= 0) { n[h.whoSlot]++; t++; } });
  if (t < 4) return null; var u = {}; for (var s = 0; s < 5; s++) u[s] = (n[s] + 0.6) / (t + 3); return u; // a light prior: four trips is not a pattern yet
};
// Crash or Get back (V2): who goes to the offensive glass when the shot goes up. 'crash' sends four, 'back' one big
C.v2.crashList = function (ids, mode) {
  var O = ids.map(C.P), by = [0, 1, 2, 3, 4].sort(function (a, b) { return O[b].r.size - O[a].r.size || O[b].r.reb - O[a].r.reb; }), hd = 0; for (var k = 1; k < 5; k++) if (O[k].r.ply > O[hd].r.ply) hd = k;
  return mode === 'back' ? by.slice(0, 1) : mode === 'crash' ? by.filter(function (s) { return s !== hd; }) : null;
};
