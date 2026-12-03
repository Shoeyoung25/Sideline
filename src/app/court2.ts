// @ts-nocheck
/* The V2 court on the watch screen, behind "Try V2" (V1 stays the default).
   court.js (the Studio Ink court with PixiJS inside) is fetched only the first time a V2 possession is watched; until it is
   there, or if it fails, or the possession has no recording (an older saved game, a friend game's replay from the server),
   the V1 player plays it as before. */
import { ls } from './base';
import { Recorder } from '@sl/sim';

/** Is "Try V2" on? (The switch itself lives with the V2 game formats; this reads the same saved key.) */
export function v2On() { try { return !!ls('sl2.v2', false) || /[?&]v2=1\b/.test(location.search); } catch (e) { return false; } }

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

/** Can this browser draw the V2 court? (WebGL) */
export function canCourt() { try { var c = document.createElement('canvas'); return !!(c.getContext('webgl2') || c.getContext('webgl')); } catch (e) { return false; } }
