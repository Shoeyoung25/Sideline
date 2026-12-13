// @ts-nocheck
// Copyright (c) 2026 Shuyang Fei. All rights reserved. Not licensed for use, copying or distribution; see LICENSE.
/* The V2 court on the watch and live 4th screens: the only court players see (V1 is archived, Dec 4 2026).
   court.js (the Studio Ink court with PixiJS inside) is fetched ahead when a game starts; a trip that begins before it is
   here waits on the court (courtWait), never on the old board. A trip with no recording (a reloaded game, a friend's trip
   this phone could not re-run exactly) gets one rebuilt from its frames (recFor). Only ?v2=0 on a test machine still plays
   the archived V1 board. */
import { isV2 } from './v2';
import { Recorder, recFromFrames } from '@sl/sim';
import { C } from '@sl/coach';

/** Is "Try V2" on? (src/app/v2.ts holds the switch.) */
export function v2On() { try { return isV2(); } catch (e) { return false; } }

/** A recorder for one possession when V2 is on (pass rec.watch as the run's opt.watch), else null. */
export function maybeRecorder(seed) { return v2On() ? new Recorder(seed) : null; }

/** Keep a recording on a replay without ever saving it (saved games and friend docs stay as they were). */
export function attachRec(rep, rec) { try { Object.defineProperty(rep, 'rec', { value: rec, enumerable: false, configurable: true, writable: true }); } catch (e) { /* frozen */ } return rep; }

/** The trip's V2 recording: the one made while it was played, else rebuilt from its frames (kept on the replay, never saved). */
export function recFor(rep, res, ids) {
  if (rep && rep.rec) return rep.rec;
  var rec = null; res = res || (rep && rep.res);
  try { rec = recFromFrames(res, ids.map(function (id) { var p = C.P(id); return (p && p.r && p.r.hgt) || 78; }), rep ? +String(rep.id).split(':')[1] || 0 : 0); } catch (e) { rec = null; }
  if (rec && rep) attachRec(rep, rec);
  return rec;
}

/** A word on the stage while court.js is on its way (the first trip on a slow network). Returns a function that takes it off. */
export function courtWait(stage) {
  var el = document.createElement('div'); el.className = 'courtwait'; el.setAttribute('role', 'status'); el.textContent = 'Setting up the court…';
  stage.appendChild(el); return function () { if (el.parentNode) el.remove(); };
}

var loading = null;
/** court.js, loaded once. Resolves with the SLCourt global, or null (no WebGL, offline with nothing cached, too slow). */
export function loadCourt() {
  if (window.SLCourt) return Promise.resolve(window.SLCourt);
  if (loading) return loading;
  loading = new Promise(function (ok) {
    var s = document.createElement('script'), v = window.SIDELINE_BUILD ? '?v=' + encodeURIComponent(window.SIDELINE_BUILD) : '', timer = setTimeout(function () { loading = null; ok(null); }, 20000); // a slow first load gets its time: the court waits for it
    s.src = 'court.js' + v; s.onload = function () { clearTimeout(timer); ok(window.SLCourt || null); }; s.onerror = function () { clearTimeout(timer); loading = null; ok(null); };
    document.head.appendChild(s);
  });
  return loading;
}

var gl = null;
/** Can this browser draw the V2 court? (WebGL; asked once, and the test context is let go at once: phones allow only a few) */
export function canCourt() {
  if (gl !== null) return gl;
  try { var c = document.createElement('canvas'), x = c.getContext('webgl2') || c.getContext('webgl'); gl = !!x; var lose = x && x.getExtension('WEBGL_lose_context'); if (lose) lose.loseContext(); } catch (e) { gl = false; }
  return gl;
}
/** Fetch court.js ahead of the first possession (once V2 is on and a game is going), so the first trip never waits. */
export function warmCourt() { if (v2On() && !window.SLCourt && canCourt()) loadCourt(); }
