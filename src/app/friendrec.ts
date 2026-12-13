// @ts-nocheck
// Copyright (c) 2026 Shuyang Fei. All rights reserved. Not licensed for use, copying or distribution; see LICENSE.
/* app.js: the V2 court in a friend game.
   A friend game's trip is played on one phone and put in the shared record without its recording (the recording is big and
   is never saved). So the phone that watches it plays the same trip again from the same start with a recorder: the engine
   is seeded, so it comes out the same, and the V2 court gets its recording. The new recording is used only when that
   second run gives exactly the frames in the record; two browsers may differ in the last bits of Math, and then the trip
   gets a recording rebuilt from the frames in the record (court2.ts recFor), never a different trip from the one in the books.
   Coached trips: friend.ts keeps the game as it was before the trip (rep.re.g0) and the offense's pick (rep.re.pick).
   Live 4th trips (q4friend.ts): the record's game is still the one before the trip until the trip goes in the books. */
import { C } from '@sl/coach';
import { attachRec, maybeRecorder } from './court2';

/** The same trip, frame by frame? */
export function sameTrip(a, b) {
  if (!a || !b || !a.frames || !b.frames || a.frames.length !== b.frames.length || a.pts !== b.pts || (a.log || []).length !== (b.log || []).length) return false;
  for (var i = 0; i < a.frames.length; i++) if (a.frames[i] !== b.frames[i]) return false;
  return true;
}
/** What to keep on a coached trip's replay so the other phone can play it again: the game before it, and the pick. */
export function replayKit(g0, g, pick) {
  var k = JSON.parse(JSON.stringify(g0)); delete k.auc; // the auction is over and the engine never reads it
  k.rv = g.rv; k.clutch = g.clutch; // playOut sets both before the trip is played, and the trip does not change them
  return { g0: k, pick: pick };
}
/** A coached friend trip from the shared record: give it its V2 court recording when this phone can make the same one. */
export function coachedRec(rep) {
  if (!rep || rep.rec || !rep.re || !rep.re.g0 || !rep.re.pick || !rep.res) return rep;
  try {
    var seed = +String(rep.id).split(':')[1], rc = maybeRecorder(seed); if (!rc || !seed) return rep;
    var g = JSON.parse(JSON.stringify(rep.re.g0)), pick = rep.re.pick, call = rep.call;
    var res = C.run(g, C.offPlan(pick.play, g, false, pick.fb), C.defPlan(call, g.teams[1 - g.off]), seed, { watch: rc.watch });
    if (sameTrip(res, rep.res)) attachRec(rep, rc.finish());
  } catch (e) { /* rebuilt from its frames when it is watched (court2.ts recFor) */ }
  return rep;
}
/** A live 4th quarter trip from the shared record (L = d.live), with G the game before it: its recording, or null. */
export function liveRec(G, L) {
  if (!G || !G.q4 || !L || !L.res || !L.pick || !L.call) return null;
  try {
    var rc = maybeRecorder(L.seed); if (!rc) return null;
    var g = JSON.parse(JSON.stringify(G)), res = C.v2.q4Run(g, L.pick, L.call, L.seed, { resume: g.q4.resume, watch: rc.watch });
    return sameTrip(res, L.res) ? rc.finish() : null;
  } catch (e) { return null; }
}
