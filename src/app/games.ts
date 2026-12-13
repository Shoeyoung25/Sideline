// @ts-nocheck
// Copyright (c) 2026 Shuyang Fei. All rights reserved. Not licensed for use, copying or distribution; see LICENSE.
/* app.js: saved games (split from app.js). */
import { ls, lsSet, tag, ui } from './base';
import { S } from './state';
import { S as ST } from '@sl/store';
import { BB } from '@sl/data';
import { afterWatch, boxRows, watch } from './watch';
import { go } from './frame';
import { isV2 } from './v2';
import { fileResult } from '@sl/online';

// ---------- your games: computer games still going (several at once) and the history of finished ones, all on this phone ----------
export var MAXCPU = 10, MAXLOG = 60, MAXTURNS = 20;
export function cpuGames() {
  var L = ls('sl2.games', []); if (!Array.isArray(L)) L = []; // (saves from older versions were upgraded by store.js at launch)
  return L.filter(function (g) { return g && g.gid && g.phase; }).sort(function (a, b) { return (b.up || b.at || 0) - (a.up || a.at || 0); });
}
export function saveCpu() {
  if (!S.G || S.G.mode !== 'cpu') return; S.G.up = Date.now(); if (!S.G.gid) { S.G.gid = 'c' + S.G.up.toString(36); S.G.at = S.G.up; }
  var L = cpuGames().filter(function (g) { return g.gid !== S.G.gid; });
  if (S.G.phase === 'final') logGame(S.G, 0); else L.unshift(S.G); // (logGame keeps only the summary, never the replay)
  while (L.length > MAXCPU) logGame(endIt(L.pop()), 0); // too many going at once: the oldest is ended and kept in the history, never lost
  ST.stamp(S.G, BB); // the names behind the player ids, so a later version with a different player list can still open it
  if (lsSet('sl2.games', L)) return;
  // storage full: unwatched replays of the other games go first (they open at the call instead), then old box scores
  L.forEach(function (g) { if (g !== S.G) delete g.unseen; }); if (lsSet('sl2.games', L)) return;
  lsSet('sl2.log', history().slice(0, 20)); lsSet('sl2.games', L);
}
export function endIt(g) { g.phase = 'final'; g.ended = g.ended || { by: 0 }; return g; }
export function dropCpu(gid) { lsSet('sl2.games', cpuGames().filter(function (g) { return g.gid !== gid; })); }
export function resumeCpu(gid) { var L = cpuGames(), s = L.filter(function (g) { return !gid || g.gid === gid; })[0]; if (!s) return; S.G = s; S.G.mode = 'cpu'; S.ME = 0; ui.perms = {}; ui.pid = null; ui.call = null; ui.bids = {}; ui.shot = null; if (S.G.unseen && S.G.unseen.res && S.G.unseen.res.frames) { watch(S.G.unseen, afterWatch); return; } delete S.G.unseen; route(); }
export function history() { var L = ls('sl2.log', []); return Array.isArray(L) ? L : []; }
// a finished game, kept small: the score, each trip, the scorers and both fives
export function logGame(g, me, code) {
  code = code || S.net.code; var id = g.gid || ('f-' + code + '-' + g.seed), a = g.score[me], b = g.score[1 - me], opp = g.mode === 'friend' ? 'Friend' : 'CPU';
  function scorers(t) { var pts = [0, 0, 0, 0, 0]; g.hist.forEach(function (x) { if (x.off === t && x.whoSlot >= 0) pts[x.whoSlot] += x.pts; }); return g.teams ? g.teams[t].map(function (pid, i) { return [tag(pid), pts[i]]; }).filter(function (x) { return x[1] > 0; }).sort(function (x, y) { return y[1] - x[1]; }) : []; }
  var rec = { id: id, fmt: g.fmt === 'q4' ? 'q4' : undefined, mode: g.mode, opp: opp, code: g.mode === 'friend' ? code : null, lvl: g.lvl, n: g.n, deal: !!g.deal, real: g.real ? g.real.slice() : null, at: g.at || null, end: Date.now(), score: [a, b],
    res: g.ended ? 'ended' : a > b ? 'win' : a < b ? 'loss' : 'tie', endedBy: g.ended ? (g.ended.by === me ? 'you' : 'them') : null, trips: g.hist.map(function (x) { return [x.off === me ? 1 : 0, x.pts]; }),
    sc: [scorers(me), scorers(1 - me)], bx: g.teams && g.hist.some(function (x) { return x.bx; }) ? [boxRows(g, me), boxRows(g, 1 - me)] : null, five: g.teams ? [g.teams[me].map(tag), g.teams[1 - me].map(tag)] : null };
  var L = history().filter(function (r) { return r.id !== id; }); L.unshift(rec); lsSet('sl2.log', L.slice(0, MAXLOG));
  // into the friend record (src/online): games ended before tip-off count for nobody; one ended early is a forfeit (endLoser in gamelist.ts)
  if (g.mode === 'friend' && code && isV2() && g.score && !(g.ended && !(g.hist && g.hist.length))) fileResult({ code: code, seat: me, s0: g.score[0], s1: g.score[1], lo: g.ended ? (g.ended.lo != null ? g.ended.lo : g.ended.by) : -1, seed: g.seed }).catch(function () { /* queued, tried again when the record loads */ });
}
export function route() { // where a game in this state belongs
  if (!S.G) { go('home'); return; }
  if (S.G.phase !== 'final' && S.G.q4 && S.G.q4.stage !== 'done') { go(S.G.q4.stage === 'live' ? 'live' : 'plan'); return; } // the live 4th quarter
  if (S.G.phase === 'auction') go('auction'); else if (S.G.phase === 'final') go('final'); else go(S.G.off === S.ME ? 'off' : 'def');
}
