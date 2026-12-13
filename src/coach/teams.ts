// @ts-nocheck
// Copyright (c) 2026 Shuyang Fei. All rights reserved. Not licensed for use, copying or distribution; see LICENSE.
/* coach.js: real NBA teams (split from coach.js). */
import { C } from './core';
import { BB } from '@sl/data';
import { groupOf } from './auction';
var root: any = typeof window !== 'undefined' ? window : globalThis; // window on old Safari, which has no globalThis

// ---------- real NBA teams ----------
// A team's five: its two best guards, two best forwards and best big man by overall, from the players in the pool.
// If it is short at a spot, its next best player fills in. A team with fewer than five players in the pool cannot be picked.
C.TEAMNAME = { ATL: 'Atlanta Hawks', BOS: 'Boston Celtics', BRK: 'Brooklyn Nets', CHI: 'Chicago Bulls', CHO: 'Charlotte Hornets', CLE: 'Cleveland Cavaliers', DAL: 'Dallas Mavericks',
  DEN: 'Denver Nuggets', DET: 'Detroit Pistons', GSW: 'Golden State Warriors', HOU: 'Houston Rockets', IND: 'Indiana Pacers', LAC: 'LA Clippers', LAL: 'Los Angeles Lakers',
  MEM: 'Memphis Grizzlies', MIA: 'Miami Heat', MIL: 'Milwaukee Bucks', MIN: 'Minnesota Timberwolves', NOP: 'New Orleans Pelicans', NYK: 'New York Knicks', OKC: 'Oklahoma City Thunder',
  ORL: 'Orlando Magic', PHI: 'Philadelphia 76ers', PHO: 'Phoenix Suns', POR: 'Portland Trail Blazers', SAC: 'Sacramento Kings', SAS: 'San Antonio Spurs', TOR: 'Toronto Raptors',
  UTA: 'Utah Jazz', WAS: 'Washington Wizards' };
C.starters = function (code) {
  var L = BB.players.filter(function (p) { return p.team === code; }).sort(function (x, y) { return y.r.ovr - x.r.ovr || x.id - y.id; }), pick = [], need = [2, 2, 1];
  if (L.length < 5) return null;
  [0, 1, 2].forEach(function (g) { L.filter(function (p) { return groupOf(p) === g; }).slice(0, need[g]).forEach(function (p) { pick.push(p); }); });
  L.forEach(function (p) { if (pick.length < 5 && pick.indexOf(p) < 0) pick.push(p); });
  return C.lineup(pick.map(function (p) { return p.id; }));
};
C.realTeams = function () { // every team that can field five, A to Z, with its five's average overall
  return Object.keys(C.TEAMNAME).map(function (code) { var ids = C.starters(code); return ids && { code: code, name: C.TEAMNAME[code], ids: ids, ovr: Math.round(ids.reduce(function (s, id) { return s + C.P(id).r.ovr; }, 0) / 5) }; })
    .filter(Boolean).sort(function (a, b) { return a.name < b.name ? -1 : 1; });
};
