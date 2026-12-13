// Copyright (c) 2026 Shuyang Fei. All rights reserved. Not licensed for use, copying or distribution; see LICENSE.
/* The engine event contract: what a possession reports to whatever draws it (the V2 court, replays, the film session).
   Agreed with the court art work (Dec 3 2026) so the engine and the art fit each other.

   Rules
   - The sim stays seeded and deterministic. Recording never draws a random number and never changes the sim, so a recorded
     possession plays out exactly like an unrecorded one (tests/contract.js checks it frame for frame).
   - The renderer never feeds anything back. It reads a Recording, interpolates between samples and draws at its own rate.
   - Units: feet, seconds, feet per second (real ones, so a gait can be chosen from speed), degrees.
   - World coordinates: x 0..50 across the court, y 0..94 along it. Team 0 attacks the hoop at y = 88.75, team 1 the hoop at
     y = 5.25. Angles are measured from the +x axis toward +y (atan2(dy, dx)), so 90 faces the team-0 hoop end.
   - Player index i is 0..9: team 0 is 0..4, team 1 is 5..9, slot = i % 5 (the same indices as the compact frames).
   - Where V1 does not really model something (the exact shot gather, how a miss hits the rim, pass kinds) the recorder works it
     out deterministically from what the sim did, and marks it with `derived: true`. An engine upgrade can make it real later
     without changing this shape. Bump CONTRACT_VERSION on any change a renderer has to know about. */

export const CONTRACT_VERSION = 1;

/** Samples per second in a Recording's tracks. The sim steps at 60 Hz; events carry exact sim time. */
export const TRACK_HZ = 30;

/** What a body is doing. A fixed list: the renderer has one animation (or blend) for each. */
export const ACTIONS = ['idle', 'stance', 'jog', 'run', 'sprint', 'slide', 'backpedal', 'screen', 'cut', 'closeout', 'contest',
  'dribble', 'drive', 'pass', 'catch', 'shoot', 'boxout', 'post', 'stun'] as const;
export type Action = typeof ACTIONS[number];

/** Speed bands (feet per second) the recorder uses for idle / jog / run / sprint. The art side may recalibrate them. */
export const GAIT = { idle: 1.0, jog: 8.5, run: 14.5 } as const;

/** A body holds a moving state (idle, stance, jog, run, sprint, slide, backpedal, cut, dribble, drive) at least this long
 *  before switching to another moving state, so bodies do not flicker. Actions (shoot, pass, catch, contest, screen,
 *  closeout, boxout, post, stun) start at once. */
export const MIN_HOLD = 0.25;

/** Phases of a shooting motion. A 'shoot' sample's phase (0..1) maps to them with shotPhase(); release is at 0.55. */
export type ShotPhase = 'gather' | 'rise' | 'release' | 'land';
export function shotPhase(phase: number): ShotPhase { return phase < 0.3 ? 'gather' : phase < 0.55 ? 'rise' : phase < 0.7 ? 'release' : 'land'; }
/** Seconds of shooting motion before the release (gather and rise) and after it (follow through, landing). */
export const SHOT_BEFORE = 0.3, SHOT_AFTER = 0.25;

export type FlightKind = 'chest' | 'bounce' | 'overhead' | 'lob' | 'skip' | 'shot' | 'ft' | 'loose';
export type ShotResult = 'swish' | 'rim-in' | 'front-rim' | 'back-rim' | 'side-rim' | 'airball' | 'blocked';
export type ShotType = 'rim' | 'short' | 'mid' | 'three' | 'ft';

/** The ball in the air: everything needed to draw the true arc instead of sampling it. */
export interface Flight {
  id: number;
  kind: FlightKind;
  from: number;          // player index who released it (-1 for a loose ball off a deflection)
  to: number;            // intended receiver (-1 for a shot, a free throw or a loose ball)
  t0: number;            // release time (s)
  t1: number;            // arrival time (s): the catch, the rim, or where a loose ball is picked up
  fx: number; fy: number; // release point (ft)
  tx: number; ty: number; // landing point (ft): where it was caught, the rim, or where it was picked up
  z0: number;            // height it leaves the hands (ft above the floor)
  z1: number;            // height it arrives (10 at the rim, about 4 into a receiver's hands)
  apex: number;          // highest point above the floor (ft); for shots, from the entry angle (see ShotInfo)
  derived: boolean;      // true when kind (and for shots the result) was worked out by the recorder, not the engine
  shot?: ShotInfo;
}

export interface ShotInfo {
  type: ShotType;
  pts: number;           // 2 or 3 (1 for a free throw)
  make: boolean;
  result: ShotResult;    // how it went in or out; `derived` on the flight says whether the engine chose it
  quality: number;       // the make chance the engine used, 0..1
  openFt: number;        // openness as feet of space (an average defender of the shooter's height this far away)
  open: number;          // openness 0 (smothered) .. 100 (nobody can reach it)
  contestBy: number;     // nearest defender's player index, -1 if nobody within 6 ft
  blockedBy: number;     // player index of the blocker, -1 if not blocked
  label: string;         // the engine's own words: 'dunk', 'at the rim', 'jumper', ...
  release: number;       // release time (s), the same as the flight's t0
  entry: number;         // entry angle at the rim (degrees below level): about 45 for a jumper, steeper for a dunk
  gather?: number;       // V2 engine only: when the shooting motion began (the catch or the stop), s; the 'shoot' action runs from here
}

export type EventKind = 'start' | 'release' | 'catch' | 'screen' | 'closeout' | 'contest' | 'rim' | 'rebound' | 'foul' | 'whistle'
  | 'steal' | 'turnover' | 'block' | 'drive' | 'end';

/** Something that happened, at the exact sim time it happened. */
export interface SimEvent {
  t: number;             // seconds since the possession started (sim time)
  k: EventKind;
  i: number;             // the main actor (player index), -1 if none
  j: number;             // the other player involved (receiver, the man screened or closed out on), -1 if none
  flight?: number;       // the Flight id for release, catch and rim events
  x?: number; y?: number; // where it happened, when it is a place (a rebound, a screen)
  note?: string;         // extra detail: a shot result, the turnover kind, the rebound side ('off' | 'def')
  derived?: boolean;
}

/** One player in one sample. Stored flat in Tracks.p, PLAYER_FIELDS numbers per player. */
export interface PlayerSample { x: number; y: number; vx: number; vy: number; facing: number; action: Action; phase: number }
/** Values per player per sample in Tracks.p: x, y, vx, vy, facing, action index (into ACTIONS), phase (0..1 within an action, or 0). */
export const PLAYER_FIELDS = 7;
/** Values per sample in Tracks.b: x, y, z (height ft), holder (-1 none), flight id (-1 none). */
export const BALL_FIELDS = 5;

/** The per-tick picture, sampled at TRACK_HZ. Flat number arrays so a Recording moves cheaply between threads. */
export interface Tracks {
  hz: number;
  t: number[];           // sample times (s)
  p: number[];           // t.length * 10 * PLAYER_FIELDS
  b: number[];           // t.length * BALL_FIELDS
}

export interface Recording {
  v: number;             // CONTRACT_VERSION
  seed: number;
  off: number;           // team with the ball (0 or 1)
  dur: number;           // seconds recorded
  tracks: Tracks;
  flights: Flight[];
  events: SimEvent[];
}

/** Read one player's sample k out of a Recording. */
export function playerAt(rec: Recording, k: number, i: number): PlayerSample {
  const o = (k * 10 + i) * PLAYER_FIELDS, p = rec.tracks.p;
  return { x: p[o], y: p[o + 1], vx: p[o + 2], vy: p[o + 3], facing: p[o + 4], action: ACTIONS[p[o + 5]], phase: p[o + 6] };
}

/** Read the ball in sample k. */
export function ballAt(rec: Recording, k: number): { x: number; y: number; z: number; holder: number; flight: number } {
  const o = k * BALL_FIELDS, b = rec.tracks.b;
  return { x: b[o], y: b[o + 1], z: b[o + 2], holder: b[o + 3], flight: b[o + 4] };
}

/** Where a flight is at time t (ft), on its true path: a straight line over the floor, a parabola in height. */
export function flightAt(f: Flight, t: number): { x: number; y: number; z: number } {
  const span = Math.max(1e-6, f.t1 - f.t0), u = Math.min(1, Math.max(0, (t - f.t0) / span));
  let z: number;
  if (f.kind === 'bounce') z = u < 0.55 ? f.z0 * (1 - u / 0.55) : f.z1 * (u - 0.55) / 0.45; // down to the floor a little past halfway, then up to the hands
  else if (f.kind === 'loose') z = f.z0 * (1 - u) + f.z1 * u;
  else z = arcZ(f.z0, f.z1, f.apex, u);
  return { x: f.fx + (f.tx - f.fx) * u, y: f.fy + (f.ty - f.fy) * u, z };
}

/** Height at fraction u of a parabola from z0 to z1 that peaks at apex (apex at least max(z0, z1)). */
export function arcZ(z0: number, z1: number, apex: number, u: number): number {
  const a = Math.max(apex, z0, z1), r0 = Math.sqrt(a - z0), r1 = Math.sqrt(a - z1), s = r0 + r1 > 0 ? r0 / (r0 + r1) : 0.5; // where along the flight the peak falls
  return u <= s ? a - (a - z0) * Math.pow((s - u) / (s || 1), 2) : a - (a - z1) * Math.pow((u - s) / ((1 - s) || 1), 2);
}
