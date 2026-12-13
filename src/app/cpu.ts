// @ts-nocheck
// Copyright (c) 2026 Shuyang Fei. All rights reserved. Not licensed for use, copying or distribution; see LICENSE.
/* app.js: a game against the computer (split from app.js). */
import { setupPrefs } from './lessons';
import { VIEWS, add, h, lsSet, ui } from './base';
import { backBtn, btn, foot, go, render } from './frame';
import { MAXCPU, cpuGames, saveCpu } from './games';
import { C } from '@sl/coach';
import { S } from './state';
import { isV2 } from './v2';

// ---------- game against the computer ----------
VIEWS.setup = function (sc, hud) {
  var st = setupPrefs();
  add(hud, backBtn(function () { go('home'); }), h('.ttl', { text: 'New game' }));
  function seg(key, opts) { return h('.seg', opts.map(function (o) { return h('button' + (st[key] === o[0] ? '.on' : ''), { text: o[1], onclick: function () { st[key] = o[0]; render(); } }); })); }
  add(sc, h('.sec', h('h3', { text: 'The other coach' }), seg('lvl', [[0, 'Easy'], [1, 'Normal'], [2, 'Hard']]),
    h('p.muted.small', { text: st.lvl === 0 ? 'Calls plays at random and always plays you straight up.' : st.lvl === 1 ? 'Sets real matchups and changes its defense to fit your team.' : 'Hunts its best mismatch, remembers what you run, and takes your hot hand away.' })),
    lengthPick(st, seg),
    h('.sec', h('h3', { text: 'Your team' }), seg('teams', [['auction', 'Auction'], ['deal', 'Deal'], ['real', 'NBA teams']]),
      h('p.muted.small', { text: st.teams === 'auction' ? '$20 each, three rounds of secret bids: four guards, four forwards, two big men. You leave each round with half of them.' : st.teams === 'deal' ? 'Two matched teams, position by position: two guards, two forwards and a big man each.' : 'Pick a real team. Each plays its two best guards, two best forwards and best big man.' }),
      st.teams === 'real' ? realPick(st) : null));
  if (cpuGames().length >= MAXCPU) add(sc, h('p.banner', { text: 'You have ' + MAXCPU + ' games going. Starting this one ends your oldest and moves it to your finished games.' }));
  foot(btn(st.teams === 'auction' ? 'Open the auction' : st.teams === 'deal' ? 'Deal the teams' : 'Tip off', function () { startCpu(); }, '.go'));
};
// how long a game is. V1: possessions each. V2 adds the format: Possessions, or Possessions + a live 4th quarter (5+2, 7+3)
export function lengthPick(st, seg, friend) {
  var q4 = isV2() && st.fmt === 'q4'; if (!isV2()) st.fmt = 'pos'; if (q4 && st.n === 10) st.n = 7;
  return h(friend ? '.lenpick' : '.sec.lenpick', h(friend ? '.lab' : 'h3', { text: isV2() ? 'Game' : 'Possessions each' }),
    isV2() ? seg('fmt', [['pos', 'Possessions'], ['q4', 'Possessions + 4th']]) : null,
    q4 ? seg('n', [[5, '5 + 2 min'], [7, '7 + 3 min']]) : seg('n', [[5, '5'], [7, '7'], [10, '10']]),
    h('p.muted.small', { text: q4 ? st.n + ' coached possessions each, then a game plan and a live ' + (st.n === 7 ? 3 : 2) + ' minute 4th quarter on a running clock. ' + (st.n === 7 ? 3 : 2) + ' timeouts each, called while you have the ball. ' + (friend ? 'You play the 4th live, both online at once.' : 'About ' + (st.n === 7 ? 13 : 9) + ' minutes.') : friend ? 'Each coach calls when they have a minute.' : st.n === 5 ? 'About 5 minutes.' : st.n === 7 ? 'About 8 minutes.' : 'About 12 minutes.' }));
}
export function realPick(st) { // two team lists: yours, and the computer's (or a random one)
  var T = C.realTeams(); if (!T.some(function (t) { return t.code === st.mine; })) st.mine = T[0].code;
  if (st.theirs !== 'rand' && (!T.some(function (t) { return t.code === st.theirs; }) || st.theirs === st.mine)) st.theirs = 'rand';
  function pick(key, label, extra) {
    var sel = h('select.pick', { 'aria-label': label, onchange: function () { st[key] = sel.value; render(); } }, (extra ? [h('option', { value: 'rand', text: 'Any team, at random' })] : []).concat(T.filter(function (t) { return key === 'mine' || t.code !== st.mine; }).map(function (t) { return h('option', { value: t.code, text: t.name + ' · ' + t.ovr }); })));
    sel.value = st[key]; return h('.pickrow', h('.lab', { text: label }), sel);
  }
  var mine = T.filter(function (t) { return t.code === st.mine; })[0];
  return h('div', pick('mine', 'You coach'), h('p.small.rfive', { text: mine.ids.map(function (id) { return C.P(id).tag; }).join(' · ') }), pick('theirs', 'The computer coaches', true));
}
export function newGame(mode, n, lvl, seed) { var now = Date.now(); return { mode: mode, gid: (mode === 'cpu' ? 'c' : mode === 'learn' ? 'l' : 'f') + now.toString(36) + (seed % 1296).toString(36), at: now, n: n, lvl: lvl, seed: seed, phase: 'auction', auc: null, teams: null, off: seed % 2, pos: 0, total: n * 2, score: [0, 0], hist: [], hot: {}, calls: [[], []] }; }
export function startCpu() {
  var st = setupPrefs(), seed = Math.floor(Math.random() * 1e9) + 1; lsSet('sl2.setup', st); S.ME = 0; S.G = newGame('cpu', st.n, st.lvl, seed); if (isV2() && st.fmt === 'q4' && st.n !== 10) S.G.fmt = 'q4'; S.G.deal = st.teams === 'deal'; ui.perms = {}; ui.pid = null; ui.call = null; ui.bids = {}; ui.shot = null;
  if (st.teams === 'deal') { S.G.teams = C.deal(seed); S.G.phase = 'play'; saveCpu(); go('teams'); }
  else if (st.teams === 'real') { var T = C.realTeams().filter(function (t) { return t.code !== st.mine; }), th = st.theirs !== 'rand' ? st.theirs : T[seed % T.length].code; S.G.real = [st.mine, th]; S.G.teams = [C.starters(st.mine), C.starters(th)]; S.G.phase = 'play'; saveCpu(); go('teams'); }
  else { S.G.auc = C.aucNew(seed); saveCpu(); go('auction'); }
}
