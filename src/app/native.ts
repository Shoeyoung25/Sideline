// @ts-nocheck
// Copyright (c) 2026 Shuyang Fei. All rights reserved. Not licensed for use, copying or distribution; see LICENSE.
/* app.js: the native app (split from app.js). */
import { S } from './state';
import { db, netClose, netOpen, peek } from './friend';
import { ui } from './base';
import { saveCpu } from './games';

// ---------- the native app: launch screen, coming back to the app, links into a game (native.js; all no-ops on the website) ----------
export var NT;
// runs after boot() (app/index.ts), as the end of the old app.js did
export function bootNative() {
  NT = window.SLNative;
  if (NT) {
    requestAnimationFrame(function () { requestAnimationFrame(NT.hideSplash); }); // after the first screen has painted
    NT.onResume(function (away) {
      if (S.actx && S.actx.state !== 'running') { try { S.actx.close(); } catch (e) { /* gone */ } S.actx = null; } // a context the phone interrupted can stay silent for good: start a fresh one on the next sound
      if (away < 4000) return;
      if (S.net.ref) { var d0 = db(); if (d0) { try { d0.goOffline(); d0.goOnline(); } catch (e) { /* it reconnects on its own */ } } } // the phone dropped the socket while away: reconnect now, not after the library's back-off
      if (S.V === 'home' || S.V === 'games' || S.V === 'friend') { ui.peekAt = 0; peek(); } // whose move it is may have changed while away
    });
    NT.onGameLink(function (code) { if (S.net.code === code && S.net.ref) return; if (S.G && S.G.mode === 'cpu' && S.G.phase !== 'final') saveCpu(); if (S.net.ref) netClose(); S.G = null; ui.err = ''; netOpen(code, false); });
  }
}
