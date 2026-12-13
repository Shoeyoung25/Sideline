// @ts-nocheck
// Copyright (c) 2026 Shuyang Fei. All rights reserved. Not licensed for use, copying or distribution; see LICENSE.
/* coach.js: the playbook (split from coach.js). */
import { C } from './core';
import { BB } from '@sl/data';

// ---------- the playbook ----------
C.PLAYS = BB.PLAYS.slice();
C.GROUPS = [['pnr', 'Pick and roll'], ['screen', 'Screens for shooters'], ['handoff', 'Handoffs'], ['cut', 'Cuts'], ['post', 'Post-ups'], ['drive', 'One on one']];
// the one or two jobs that decide whether a play works, so the coach can say who does them
C.ROLES = {
  hpnr: [[0, 'Ball handler', 'handler'], [4, 'Screener', 'roller']], ppop: [[0, 'Ball handler', 'handler'], [4, 'Screener', 'popper']],
  horns: [[0, 'Ball handler', 'handler'], [3, 'Rolls', 'roller'], [4, 'Pops', 'popper']], pin: [[1, 'Shooter', 'shooter'], [4, 'Screener', 'screener']],
  flare: [[2, 'Shooter', 'shooter'], [3, 'Screener', 'screener']], dho: [[1, 'Takes the handoff', 'driver'], [4, 'Hands it off', 'screener']],
  gng: [[0, 'Cutter', 'driver'], [1, 'Passer', 'passer']], back: [[1, 'Cutter', 'driver'], [4, 'Passer', 'passer']],
  post: [[4, 'Posts up', 'post']], iso: [[2, 'Goes one on one', 'scorer']], dnk: [[0, 'Driver', 'handler']], weave: [[1, 'Ends up with it', 'driver'], [0, 'Starts it', 'handler']]
};
C.GROUP = { hpnr: 'pnr', ppop: 'pnr', horns: 'pnr', pin: 'screen', flare: 'screen', dho: 'handoff', weave: 'handoff', gng: 'cut', back: 'cut', post: 'post', iso: 'drive', dnk: 'drive' };
C.KIND = { hpnr: 'pnr', ppop: 'pnr', horns: 'pnr', pin: 'screen', flare: 'screen', dho: 'drive', weave: 'drive', gng: 'cut', back: 'cut', post: 'post', iso: 'drive', dnk: 'drive' };
export var FIT = {
  handler: function (c) { return c.hdl * 0.5 + c.vis * 0.3 + c.spd * 0.2; }, roller: function (c, r) { return c.ins * 0.5 + c.pwr * 0.3 + (r.hgt - 70) * 1.2; },
  popper: function (c, r) { return c.sht * 0.6 + c.pwr * 0.2 + (r.hgt - 70) * 0.8; }, shooter: function (c) { return c.sht; },
  screener: function (c, r) { return c.pwr * 0.6 + (r.hgt - 70) * 1.5 - c.sht * 0.2; }, driver: function (c) { return c.hdl * 0.3 + c.spd * 0.3 + c.ins * 0.4; },
  passer: function (c) { return c.vis; }, post: function (c, r) { return c.ins * 0.5 + c.pwr * 0.4 + (r.hgt - 70) * 1.5; }, scorer: function (c) { return c.ins * 0.35 + c.hdl * 0.35 + c.sht * 0.3; }
};
// perm[playSlot] = lineup slot that does that job. Returns a play the engine can run with this lineup.
C.remap = function (play, perm) {
  var id = true, k; for (k = 0; k < 5; k++) if (perm[k] !== k) id = false;
  if (id) return play;
  function act(a) { var b = {}; for (var key in a) b[key] = a[key]; if (b.s != null) b.s = perm[b.s]; if (b.to != null) b.to = perm[b.to]; if (b.list) b.list = b.list.map(act); return b; }
  var setup = []; for (k = 0; k < 5; k++) setup[perm[k]] = play.setup[k];
  return { id: play.id, name: play.name, note: play.note, group: play.group, setup: setup, ball: perm[play.ball || 0], beats: play.beats.map(function (bt) { return bt.map(act); }), perm: perm.slice() };
};
C.swapPerm = function (perm, playSlot, lineupSlot) { var p = perm.slice(), j = p.indexOf(lineupSlot); p[j] = p[playSlot]; p[playSlot] = lineupSlot; return p; };
// put the best fitting players in the named jobs, leave everyone else where the play had them if possible
C.fitPerm = function (playId, ids, force) {
  var roles = C.ROLES[playId] || [], perm = [-1, -1, -1, -1, -1], used = {}, k;
  roles.forEach(function (ro, ri) {
    var best = -1, bs = -1e9;
    if (force && force[ri] != null && !used[force[ri]]) best = force[ri];
    else for (k = 0; k < 5; k++) { if (used[k]) continue; var p = C.P(ids[k]), s = FIT[ro[2]](p.c, p.r); if (s > bs) { bs = s; best = k; } }
    perm[ro[0]] = best; used[best] = 1;
  });
  for (k = 0; k < 5; k++) if (perm[k] < 0 && !used[k]) { perm[k] = k; used[k] = 1; }
  for (k = 0; k < 5; k++) if (perm[k] < 0) { for (var j = 0; j < 5; j++) if (!used[j]) { perm[k] = j; used[j] = 1; break; } }
  return perm;
};
