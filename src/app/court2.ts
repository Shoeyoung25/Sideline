// @ts-nocheck
/* The V2 court on the watch screen, behind "Try V2" (V1 stays the default).
   court.js (the Studio Ink court with PixiJS inside) is fetched only the first time a V2 possession is watched; until it is
   there (it is fetched ahead, when a V2 game starts), or if it fails, or the possession has no recording (an older saved game; friendrec.ts makes one for a friend's trip),
   the V1 player plays it as before. */
import { isV2 } from './v2';
import { Recorder } from '@sl/sim';

/** Is "Try V2" on? (src/app/v2.ts holds the switch.) */
export function v2On() { try { return isV2(); } catch (e) { return false; } }

/** A recorder for one possession when V2 is on (pass rec.watch as the run's opt.watch), else null. */
export function maybeRecorder(seed) { return v2On() ? new Recorder(seed) : null; }

/** Keep a recording on a replay without ever saving it (saved games and friend docs stay as they were). */
export function attachRec(rep, rec) { try { Object.defineProperty(rep, 'rec', { value: rec, enumerable: false, configurable: true, writable: true }); } catch (e) { /* frozen */ } return rep; }

var loading = null;
/** court.js, loaded once. Resolves with the SLCourt global, or null (no WebGL, offline with nothing cached, too slow). */
export function loadCourt() {
  if (window.SLCourt) return Promise.resolve(window.SLCourt);
  if (loading) return loading;
  loading = new Promise(function (ok) {
    var s = document.createElement('script'), v = window.SIDELINE_BUILD ? '?v=' + encodeURIComponent(window.SIDELINE_BUILD) : '', timer = setTimeout(function () { ok(null); }, 8000);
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
