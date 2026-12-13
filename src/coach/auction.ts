// @ts-nocheck
// Copyright (c) 2026 Shuyang Fei. All rights reserved. Not licensed for use, copying or distribution; see LICENSE.
/* coach.js: the auction and dealt teams (split from coach.js). */
import { C, mulberry } from './core';
import { BB } from '@sl/data';

// ---------- the auction ----------
// $20 each, three rounds: four guards, four forwards, two big men. Each round has as many strong players as weaker ones.
// Both coaches bid in secret on every player in the round. Each coach leaves a round with half of it: two guards, two forwards, one big.
// High bid takes the player and pays. On a tie the coach with more money left takes him.
C.CASH = 20; C.ROUNDS = 3; C.RNAME = ['Guards', 'Forwards', 'Big men'];
export function groupOf(p) { return p.pos === 'C' || (p.pos === 'PF' && p.r.hgt >= 82) ? 2 : p.pos === 'PG' || p.pos === 'SG' ? 0 : 1; }
C.groupOf = groupOf;
// Strength bands. The pool grew from 70 to 150 players on Dec 1 2026, but dealt teams and auction blocks keep the same strength as before:
// each pick takes a rating drawn from the original pool's band (its top 30 percent, or its bottom half) and then a random player with
// that rating (or the nearest one). So the matchups play the same, and the bigger pool shows up as variety. tests/feel.js guards it.
export var REF = [
  { hi: [97, 95, 93, 92, 92, 91, 90, 88, 88, 86], lo: [83, 82, 82, 82, 81, 81, 81, 81, 80, 80, 79, 79, 78, 78, 76, 76, 73] },
  { hi: [92, 91, 89, 89, 87, 87, 85], lo: [83, 83, 82, 82, 82, 81, 80, 78, 78, 78, 75, 73] },
  { hi: [98, 97, 95, 90], lo: [86, 85, 85, 83, 79, 75], all: [98, 97, 95, 90, 88, 87, 86, 85, 85, 83, 79, 75] }];
export function band(L, ref, rand, taken) {
  var t = ref[Math.floor(rand() * ref.length)], best = 1e9, c = [];
  L.forEach(function (p) { if (taken.indexOf(p) >= 0) return; var dd = Math.abs(p.r.ovr - t); if (dd < best) { best = dd; c = [p]; } else if (dd === best) c.push(p); });
  var p = c[Math.floor(rand() * c.length)]; taken.push(p); return p;
}
export function group(g) { return BB.players.filter(function (p) { return groupOf(p) === g; }).sort(function (x, y) { return y.r.ovr - x.r.ovr || x.id - y.id; }); }
export function pools(rand) { // for each group: half strong, half weaker
  return [0, 1, 2].map(function (g) {
    var L = group(g), n = g === 2 ? 1 : 2, taken = [], out = [], k;
    for (k = 0; k < n; k++) out.push(band(L, REF[g].hi, rand, taken));
    for (k = 0; k < n; k++) out.push(band(L, REF[g].lo, rand, taken));
    return out.sort(function (x, y) { return y.r.ovr - x.r.ovr; });
  });
}
C.aucNew = function (seed) {
  var P = pools(mulberry(seed));
  return { lots: P.map(function (L) { return L.map(function (p) { return p.id; }); }), block: [].concat.apply([], P).map(function (p) { return p.id; }), sold: {}, round: 1, cash: [C.CASH, C.CASH], own: [[], []], last: null, done: false, seed: seed };
};
C.aucOpen = function (A) { return A.done ? [] : A.lots[A.round - 1].slice(); };
C.aucQuota = function (A) { return A.lots[Math.min(A.round, C.ROUNDS) - 1].length / 2; };
C.aucCheck = function (A, team, bids) {
  var sum = 0, open = C.aucOpen(A);
  for (var id in bids) { var v = bids[id]; if (!v) continue; if (v !== Math.floor(v) || v < 0 || open.indexOf(+id) < 0) return 'Bad bid.'; sum += v; }
  if (sum > A.cash[team]) return 'That is $' + sum + '. You have $' + A.cash[team] + '.';
  return '';
};
C.aucResolve = function (A, bids) {
  var rand = mulberry(A.seed + A.round * 7919), open = C.aucOpen(A), q = open.length / 2, got = [0, 0], res = [], cash = A.cash.slice();
  function b(t, id) { return (bids[t] && bids[t][id]) || 0; }
  // the most wanted player is settled first; once a coach has his share of the round, the rest go to the other coach at his own bid
  open.slice().sort(function (x, y) { return Math.max(b(0, y), b(1, y)) - Math.max(b(0, x), b(1, x)) || (b(0, y) + b(1, y)) - (b(0, x) + b(1, x)); }).forEach(function (id) {
    var b0 = b(0, id), b1 = b(1, id), tie = b0 === b1, to = b0 > b1 ? 0 : b1 > b0 ? 1 : cash[0] > cash[1] ? 0 : cash[1] > cash[0] ? 1 : (rand() < 0.5 ? 0 : 1), forced = false;
    if (got[to] >= q) { to = 1 - to; forced = true; }
    var price = Math.min(to ? b1 : b0, A.cash[to]); A.sold[id] = to; A.own[to].push(id); A.cash[to] -= price; got[to]++;
    res.push({ id: id, b: [b0, b1], to: to, tie: tie && !forced, forced: forced, price: price });
  });
  A.last = res; A.round++; if (A.round > C.ROUNDS) A.done = true;
  return res;
};
C.aiBids = function (A, team, lvl, rand) {
  var open = C.aucOpen(A).map(C.P), cash = A.cash[team], bids = {}, q = open.length / 2, last = A.round >= C.ROUNDS;
  // how much of what is left to spend now: about what this round's share of a team is worth, with a coach's own temperament
  var share = last ? 1 : A.round === 1 ? 0.42 + rand() * 0.16 : 0.62 + rand() * 0.2, budget = Math.round(cash * share), v = open.map(function (p) { return Math.pow(Math.max(1, p.r.ovr - 72), 1.6) * (0.85 + rand() * (lvl === 0 ? 0.7 : 0.3)); });
  var order = open.map(function (p, i) { return i; }).sort(function (x, y) { return v[y] - v[x]; }), tot = 0, k; for (k = 0; k < q; k++) tot += v[order[k]];
  var left = budget; for (k = 0; k < q; k++) { var bid = k === q - 1 ? left : Math.round(budget * v[order[k]] / tot); bid = Math.max(0, Math.min(left, bid)); bids[open[order[k]].id] = bid; left -= bid; }
  if (lvl > 0) for (k = q; k < open.length; k++) { var ex = Math.min(cash - budget, last ? 0 : 1 + Math.floor(rand() * 2)); if (ex > 0) bids[open[order[k]].id] = ex; } // never leave a player on the block for nothing
  return bids;
};
// skip the auction: two teams with two guards, two forwards and a big each, matched position by position
C.deal = function (seed) {
  var rand = mulberry(seed), t = [[], []], sum = [0, 0];
  [0, 1, 2].forEach(function (g) { // a player and his nearest neighbour in the ranking are dealt as a pair, one to each team: a strong pair and a weaker pair of guards and forwards, one pair of bigs
    var L = group(g), taken = [];
    (g === 2 ? [REF[2].all] : [REF[g].hi, REF[g].lo]).forEach(function (ref) {
      var a = band(L, ref, rand, taken), i = L.indexOf(a), up = L[i - 1], dn = L[i + 1];
      if (up && taken.indexOf(up) >= 0) up = null; if (dn && taken.indexOf(dn) >= 0) dn = null;
      var b = !up ? dn : !dn ? up : (a.r.ovr - dn.r.ovr <= up.r.ovr - a.r.ovr ? dn : up); taken.push(b);
      var hi = sum[0] < sum[1] ? 0 : sum[1] < sum[0] ? 1 : (rand() < 0.5 ? 0 : 1), x = a.r.ovr >= b.r.ovr ? a : b, y = x === a ? b : a;
      t[hi].push(x.id); t[1 - hi].push(y.id); sum[hi] += x.r.ovr; sum[1 - hi] += y.r.ovr;
    });
  });
  return [C.lineup(t[0]), C.lineup(t[1])];
};
