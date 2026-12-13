// Copyright (c) 2026 Shuyang Fei. All rights reserved. Not licensed for use, copying or distribution; see LICENSE.
// Sealed calls for friend games (game record version 4): neither coach can see the other's call before locking their own,
// and the second call still plays the possession at once, as in every friend game.
//
// The shared game record is readable by anyone with the code, so a call written there in the clear could be peeked at.
// Instead each coach, signed in to their account, writes their call once to rooms/<room>/c/<turn>/<seat>. The database
// rules (database.rules.json) let a coach read the other seat's call only after their own call for that turn exists, and
// never let a call be changed. Into the shared record goes only a seal of the call: SHA-256 of the turn, the seat, the
// call and a 128-bit random share. When both seals are in, either app reads both calls, checks them against the seals,
// and plays the possession. The random seed comes from both coaches' shares, so neither coach alone picks it and neither
// knows it before both calls are locked. This stops peeking and seed fishing between apps that play by the rules; it
// cannot stop someone who rewrites the app itself, which is why friend records are kept for fun.
import { randomHex, sha256 } from './sha256';

export interface Call { m: string; k: string } // m: the call as JSON, k: a random share for the seed
export interface Seal { h: string }
export type Slot = Seal | null | undefined;
export interface Result { moves: [unknown, unknown]; seed: number }

export const isSealed = (p: unknown): p is Seal => !!p && typeof (p as Seal).h === 'string';
export function sealOf(stage: string, seat: number, c: Call): string { return sha256(['sl-seal-2', stage, seat, c.k, c.m].join('|')); }
export function makeCall(move: unknown): Call { return { m: JSON.stringify(move), k: randomHex(16) }; }

// Both coaches have sealed a call for this turn: time to read both and play.
export function bothSealed(pend: Slot[]): boolean { return isSealed(pend[0]) && isSealed(pend[1]); }

// The seed from both coaches' shares, in seat order so every app gets the same number.
export function seedOf(a: string, b: string): number { return (parseInt(sha256(a + '|' + b).slice(0, 8), 16) % 1e9) + 1; }

// Both calls, checked against both seals. Null if either is missing or does not match (then nothing plays).
export function openBoth(pend: Slot[], stage: string, calls: [Call | null, Call | null]): Result | null {
  const [a, b] = calls, s0 = pend[0], s1 = pend[1];
  if (!a || !b || !isSealed(s0) || !isSealed(s1) || sealOf(stage, 0, a) !== s0.h || sealOf(stage, 1, b) !== s1.h) return null;
  try { return { moves: [JSON.parse(a.m), JSON.parse(b.m)], seed: seedOf(a.k, b.k) }; } catch (e) { return null; }
}
