// Sealed calls for friend games (game record version 4): neither coach can see the other's call before locking their own.
//
// The shared game record is readable by both coaches, so a call written there in the clear could be peeked at by the
// coach who moves second. Instead:
//   1. Whoever moves first writes only a seal: SHA-256 of their call plus a 128-bit secret salt (and the game, the turn
//      and their seat, so a seal cannot be reused). The call and salt stay on their phone, and in a private copy on the
//      server that only their own account can read.
//   2. Whoever moves second sees only that seal. Nothing is left to hide, so they write their call in the clear, with a
//      random share of their own.
//   3. The first coach's app then opens the seal (as soon as it sees the second call, or the next time the game is
//      opened): it writes the call and salt, every app can check them against the seal, and the possession plays out.
// The possession's random seed comes from the first coach's salt and the second coach's share, so neither coach alone
// picks it and nobody knows it before both calls are locked. This stops peeking and seed fishing between two apps that
// play by the rules; it cannot stop someone who rewrites the app itself, which is why friend records are kept for fun.
import { randomHex, sha256 } from './sha256';

export interface Sealed { c: string }
export interface Opened { x: string; k: string } // x: the call as JSON, k: a random share for the seed
export type Slot = Sealed | Opened | null | undefined;
export interface Secret { room: string; stage: string; seat: number; salt: string; ms: string }
export interface Prepared { secret: Secret; seal: string; share: string }
export interface Result { moves: [unknown, unknown]; seed: number }

export const isSealed = (p: Slot): p is Sealed => !!p && typeof (p as Sealed).c === 'string';
export const isOpened = (p: Slot): p is Opened => !!p && typeof (p as Opened).x === 'string';

export function sealOf(s: Secret): string { return sha256(['sl-seal-1', s.room, s.stage, s.seat, s.salt, s.ms].join('|')); }

// Everything a coach needs before writing a call, made outside the database transaction (randomness is not allowed to
// change between a transaction's retries).
export function prepare(room: string, stage: string, seat: number, move: unknown): Prepared {
  const secret: Secret = { room, stage, seat, salt: randomHex(16), ms: JSON.stringify(move) };
  return { secret, seal: sealOf(secret), share: randomHex(16) };
}

// Write this coach's call into the pending pair. Sealed if the other coach has not called yet, in the clear if they have.
// Returns false (write nothing) if this coach already called.
export function place(pend: Slot[], seat: number, p: Prepared): boolean {
  if (pend[seat]) return false;
  const other = pend[1 - seat];
  pend[seat] = other ? { x: p.secret.ms, k: p.share } : { c: p.seal };
  return true;
}

// This coach sealed a call and the other coach has called since: the seal has to be opened before anything plays.
export function needsOpening(pend: Slot[], seat: number): boolean { return isSealed(pend[seat]) && isOpened(pend[1 - seat]); }

// The seed from both coaches' secrets, in seat order so every app gets the same number.
export function seedOf(a: string, b: string): number { return (parseInt(sha256(a + '|' + b).slice(0, 8), 16) % 1e9) + 1; }

// Open this coach's seal. Null if the secret does not match the seal (wrong turn, wrong game, or changed).
export function open(pend: Slot[], seat: number, s: Secret, room: string, stage: string): Result | null {
  const mine = pend[seat], other = pend[1 - seat];
  if (!isSealed(mine) || !isOpened(other) || s.room !== room || s.stage !== stage || s.seat !== seat || sealOf(s) !== mine.c) return null;
  let m: unknown, o: unknown;
  try { m = JSON.parse(s.ms); o = JSON.parse(other.x); } catch (e) { return null; }
  const parts = seat === 0 ? [s.salt, other.k] : [other.k, s.salt];
  return { moves: (seat === 0 ? [m, o] : [o, m]) as [unknown, unknown], seed: seedOf(parts[0], parts[1]) };
}

// The rare way out when a sealed call's secret is gone (a guest who cleared the app on another phone): the coach calls
// again, in the clear, and the game record says so, so the other coach can see it happened.
export function recall(pend: Slot[], seat: number, p: Prepared): boolean {
  if (!isSealed(pend[seat]) || !isOpened(pend[1 - seat])) return false;
  pend[seat] = { x: p.secret.ms, k: p.share };
  return true;
}

// Both calls in the clear (only after a recall): play them.
export function bothOpen(pend: Slot[]): Result | null {
  const a = pend[0], b = pend[1];
  if (!isOpened(a) || !isOpened(b)) return null;
  try { return { moves: [JSON.parse(a.x), JSON.parse(b.x)], seed: seedOf(a.k, b.k) }; } catch (e) { return null; }
}
