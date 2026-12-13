// @ts-nocheck
// Copyright (c) 2026 Shuyang Fei. All rights reserved. Not licensed for use, copying or distribution; see LICENSE.
/* app.js: lessons and the practice game (split from app.js). */
import { VIEWS, add, h, ls, ui } from './base';
import { backBtn, btn, closeSheet, foot, go, sheet } from './frame';
import { tut } from './start';
import { BB } from '@sl/data';
import { gameRow } from './gamelist';
import { S } from './state';
import { netClose } from './friend';
import { newGame } from './cpu';
import { C } from '@sl/coach';
import { route, saveCpu } from './games';

// ---------- lessons: a list, and a practice game for the coach's notes to point at ----------
export function setupPrefs() { if (!ui.setup) { var sv = ls('sl2.setup', null); ui.setup = sv && [0, 1, 2].indexOf(sv.lvl) >= 0 && [5, 7, 10].indexOf(sv.n) >= 0 && /^(auction|deal|real)$/.test(sv.teams) ? sv : { lvl: 1, n: 7, teams: 'deal' }; } return ui.setup; } // a first game starts with dealt teams: the auction is one tap away // the last game's settings, kept on this phone
export function quick() { setupPrefs(); go('setup'); }
export function nextLesson() { var d = tut.done(); return BB.LESSONS.filter(function (L) { return !d[L.id]; })[0] || null; }
VIEWS.learn = function (sc, hud) {
  var d = tut.done(), nx = nextLesson(), n = BB.LESSONS.filter(function (L) { return d[L.id]; }).length, groups = [];
  BB.LESSONS.forEach(function (L) { if (groups.indexOf(L.group) < 0) groups.push(L.group); });
  add(hud, backBtn(function () { go('home'); }), h('.ttl', { text: 'Learn' }, h('small', { text: n >= BB.LESSONS.length ? 'Every lesson done. Run any of them again.' : n + ' of ' + BB.LESSONS.length + ' done · a minute or two each' })));
  add(sc, h('p', { text: 'Each lesson walks you through the real screens in a practice game. Nothing you do in one counts.', style: 'margin-top:4px' }));
  groups.forEach(function (gname) {
    add(sc, h('.sec', h('h3', { text: gname }), h('.glist', BB.LESSONS.filter(function (L) { return L.group === gname; }).map(function (L) {
      var k = BB.LESSONS.indexOf(L) + 1, ok = !!d[L.id], up = nx === L;
      return gameRow({ lead: h('span.mag' + (ok ? '.ok' : ''), { text: ok ? '✓' : k, 'aria-hidden': 'true' }), title: L.name, sub: L.note, tag: up ? 'Next up' : null, hot: up,
        open: function () { tut.start(L.id); }, label: 'Lesson ' + k + ': ' + L.name + '. ' + L.note + (ok ? ' Done.' : '') });
    }))));
  });
  foot(btn(nx ? 'Start lesson ' + (BB.LESSONS.indexOf(nx) + 1) : 'Play a game', function () { if (nx) tut.start(nx.id); else quick(); }, '.go'));
};
// a practice game: dealt teams, three trips each, never saved or counted. kind: off, def, auc, or a screen to open
export function practice(kind) {
  if (S.net.ref) netClose(); ui.learnBack = S.V === 'home' ? 'home' : 'learn'; S.ME = 0; ui.perms = {}; ui.pid = null; ui.call = null; ui.bids = {}; ui.shot = null; ui.swapA = null; ui.err = '';
  if (kind === 'games' || kind === 'friend') { S.G = null; go(kind); return; }
  var seed = 20261201; S.G = newGame('learn', 3, 1, seed);
  if (kind === 'auc') { S.G.auc = C.aucNew(seed); go('auction'); return; }
  if (kind === 'q4') { // straight to the game plan of a Possessions + 4th quarter game: 5 coached trips each played, a close score, your ball first
    S.G.n = 5; S.G.total = 10; S.G.pos = 10; S.G.fmt = 'q4'; S.G.teams = C.deal(seed); S.G.phase = 'play'; S.G.off = 0; S.G.score = [9, 8]; C.v2.q4Start(S.G); route(); return;
  }
  S.G.teams = C.deal(seed); S.G.phase = 'play'; S.G.off = kind === 'def' ? 1 : 0; ui.pid = C.PLAYS[0].id; route(); // a playbook play, so a lesson's edit makes a copy and never changes yours
}

// ---------- the ? on a game screen: what this screen is for, and the lessons that teach it ----------
var HELP = {
  off: ['Your ball. Pick a play from your hand, put each man in his spot, make the shot call, then Run it.', ['first', 'spots', 'calls', 'draw', 'edit']],
  def: ['Their ball. Pick a scheme, set who guards who, then Set it. Both calls play out together.', ['defense']],
  auction: ['Secret bids. Spread your $20 or go big on one player. The high bid takes him.', ['auction']],
  reveal: ['The bids are opened: what each coach bid, and who got each player.', ['auction']],
  plan: ['The game plan for the live 4th quarter: the plays to rotate, shot call, pace, who to feed, and your defense.', ['q4']]
};
export function helpFor(v) { return HELP[v] || null; }
export function helpSheet() {
  var hp = HELP[S.V] || HELP.off, d = tut.done(), cpu = S.G && S.G.mode === 'cpu', friend = S.G && S.G.mode === 'friend';
  var ls2 = hp[1].map(function (id) { return BB.lesson(id); }).filter(Boolean);
  sheet(h('h2', { text: 'Help' }), h('p', { text: hp[0] }),
    h('.sec', h('h3', { text: ls2.length > 1 ? 'Lessons for this screen' : 'Lesson for this screen' }), h('.glist', ls2.map(function (L) {
      var k = BB.LESSONS.indexOf(L) + 1;
      return gameRow({ lead: h('span.mag' + (d[L.id] ? '.ok' : ''), { text: d[L.id] ? '✓' : k, 'aria-hidden': 'true' }), title: L.name, sub: L.note, label: 'Lesson ' + k + ': ' + L.name + '. ' + L.note,
        open: function () { if (cpu) saveCpu(); closeSheet(true); tut.start(L.id); } });
    })), h('p.muted.small', { text: cpu ? 'A lesson is a practice game. This game is saved: pick it up from Home.' : friend ? 'A lesson is a practice game. This game waits for you under Friend.' : 'A lesson is a practice game. Nothing in it counts.' })),
    h('.row', { style: 'margin-top:14px' }, btn('All lessons', function () { if (cpu) saveCpu(); if (S.net.ref) netClose(); closeSheet(true); S.G = null; go('learn'); }), btn('Close', function () { closeSheet(); })));
}
