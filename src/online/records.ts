// Copyright (c) 2026 Shuyang Fei. All rights reserved. Not licensed for use, copying or distribution; see LICENSE.
// A coach's record from friend games: overall, against each friend, streaks, points for and against.
// No ladder, no rating: just what happened. Pure functions over the finished-game entries kept under the account.

// One finished friend game, from this coach's side (stored at users/<uid>/g/<room>).
export interface Entry {
  o: string;          // the other coach's account id
  n?: string;         // the other coach's name when the game ended
  a: number;          // my final score
  b: number;          // theirs
  e: 0 | 1 | 2;       // 0 played to the end, 1 I ended it early, 2 they ended it early
  at: number;         // when it ended (ms)
}
export type Res = 'W' | 'L' | 'T';

// Ending a game early forfeits it, so ending a game you are losing never saves your record.
export function resultOf(x: Entry): Res { return x.e === 1 ? 'L' : x.e === 2 ? 'W' : x.a > x.b ? 'W' : x.a < x.b ? 'L' : 'T'; }

export interface Line { w: number; l: number; t: number; pf: number; pa: number; games: number }
export interface Streak { kind: Res | null; n: number }
export interface Friend extends Line { uid: string; name: string; last: number; streak: Streak; recent: Res[] }
export interface Summary extends Line { streak: Streak; bestWin: number; recent: Res[]; friends: Friend[] }

const line = (): Line => ({ w: 0, l: 0, t: 0, pf: 0, pa: 0, games: 0 });
function tally(L: Line, x: Entry) { const r = resultOf(x); L.games++; if (r === 'W') L.w++; else if (r === 'L') L.l++; else L.t++; L.pf += x.a; L.pa += x.b; }
// the run the latest games make: three wins in a row is W3; a tie ends any run
function streakOf(rs: Res[]): Streak {
  if (!rs.length || rs[rs.length - 1] === 'T') return { kind: rs.length ? 'T' : null, n: rs.length ? 1 : 0 };
  const k = rs[rs.length - 1]; let n = 0;
  for (let i = rs.length - 1; i >= 0 && rs[i] === k; i--) n++;
  return { kind: k, n };
}
function okEntry(x: unknown): x is Entry {
  const e = x as Entry;
  return !!e && typeof e.o === 'string' && [e.a, e.b].every((v) => typeof v === 'number' && isFinite(v)) && (e.e === 0 || e.e === 1 || e.e === 2) && typeof e.at === 'number';
}

// entries: the games as stored (an object keyed by game, or a list); damaged ones are skipped
export function summarize(entries: { [k: string]: unknown } | unknown[] | null | undefined): Summary {
  const L = (Array.isArray(entries) ? entries : Object.values(entries || {})).filter(okEntry).sort((a, b) => a.at - b.at);
  const all = line(), rs: Res[] = [], by: { [uid: string]: { L: Line; rs: Res[]; name: string; last: number } } = {};
  let best = 0, run = 0;
  for (const x of L) {
    const r = resultOf(x); tally(all, x); rs.push(r);
    run = r === 'W' ? run + 1 : 0; if (run > best) best = run;
    const f = by[x.o] = by[x.o] || { L: line(), rs: [], name: '', last: 0 };
    tally(f.L, x); f.rs.push(r); f.last = x.at; if (x.n) f.name = x.n;
  }
  const friends: Friend[] = Object.keys(by).map((uid) => ({ uid, name: by[uid].name || 'A friend', last: by[uid].last, streak: streakOf(by[uid].rs), recent: by[uid].rs.slice(-5), ...by[uid].L }))
    .sort((a, b) => b.last - a.last);
  return { ...all, streak: streakOf(rs), bestWin: best, recent: rs.slice(-10), friends };
}

// "7-3", or "7-3-1" with ties
export function wl(L: Line): string { return L.w + '-' + L.l + (L.t ? '-' + L.t : ''); }
// "Won 3 in a row", "Lost the last one", ...
export function streakText(s: Streak): string {
  if (!s.kind || !s.n) return 'No games yet';
  if (s.kind === 'T') return 'Tied the last one';
  const v = s.kind === 'W' ? 'Won' : 'Lost';
  return s.n === 1 ? v + ' the last one' : v + ' ' + s.n + ' in a row';
}
