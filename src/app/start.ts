// @ts-nocheck
// Copyright (c) 2026 Shuyang Fei. All rights reserved. Not licensed for use, copying or distribution; see LICENSE.
/* app.js: start (split from app.js). */
import { openDraw } from './draw';
import { S } from './state';
import { $, ui } from './base';
import { closeSheet, go, render } from './frame';
import { practice } from './lessons';
import { lockBids } from './auction';
import { dropTmpPlays, myPlays, submitOff } from './offense';
import { submitDef } from './defense';
import { netCreate, netOpen } from './friend';
import { BB } from '@sl/data';
import { C } from '@sl/coach';

// ---------- start ----------
// boot() runs once every screen module has loaded (app/index.ts calls it last), as the end of the old app.js did.
export var tut, gq;
// Back (the browser's, or Android's inside the native app) works like the in-app Back: it closes a sheet, or goes up one screen.
// One extra history entry is kept under every screen but Home, so Back never drops out of the game by surprise.
export var trap = false;
export function armBack() { var hs = window.history; if (!hs || !hs.pushState) return; if (S.V !== 'home' && !trap) { try { hs.pushState({ sl: 1 }, ''); /* window.history: history() here is the list of finished games */ trap = true; } catch (e) { /* sandboxed */ } } }
export function boot() {
  window.__sl = { openDraw: function (p) { openDraw(p); }, state: function () { return { V: S.V, G: S.G, ME: S.ME, pend: S.net.pend, code: S.net.code, busy: S.net.busy }; }, ui: ui, go: go, skip: function () { if (S.player) S.player.skip(); }, player: function () { return S.player; }, lesson: function (id) { tut.start(id); }, learn: function () { return tut; }, practice: practice,
    lock: function () { lockBids(); }, pick: function (pid) { ui.pid = pid; render(); }, run: function () { submitOff(); }, setDef: function (c) { ui.call = c; submitDef(); }, next: function () { var a = ui.after; ui.after = null; if (a) a(); }, open: netOpen, create: function (n, teams, fmt) { netCreate(n, teams, 0, false, false, fmt); } };
  tut = BB.Learn({ V: function () { return S.V; }, G: function () { return S.G; }, ui: ui, go: go, render: function () { render(); }, $: $, setup: practice, begin: function (id) { tut.start(id); },
    sheetOpen: function () { return $('#overlay').classList.contains('show'); }, cleanup: function () { dropTmpPlays(); if (ui.pid && !myPlays().concat(C.PLAYS).some(function (p) { return p.id === ui.pid; })) ui.pid = null; } });
  dropTmpPlays(); // a lesson cut short by closing the app
  window.addEventListener('popstate', function () {
    trap = false;
    if ($('#overlay').classList.contains('show')) closeSheet();
    else { var bk = document.querySelector('#hud .back'); if (bk) bk.click(); else if (S.V !== 'home') go('home'); }
    armBack();
  });
  gq = (location.search.match(/[?&]g=([A-Za-z]{4,6})/) || [])[1];
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { if (S.V !== 'watch' && S.V !== 'draw' && S.V !== 'live') render(); });
  if (gq) netOpen(gq, false); else { render(true); if (window.sidelineFb) setTimeout(function () { window.sidelineFb(); }, 1200); }
}
