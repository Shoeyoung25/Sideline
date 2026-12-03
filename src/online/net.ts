// What friend games keep on the server for accounts (database.rules.json has the matching rules):
//   rooms/<room>/p/<seat>   the account in each seat, set once by the coach who sits there
//   rooms/<room>/f          the final result, set once: {s0, s1, by (-1 played out, else the seat that ended it), at}
//   users/<uid>/p           the coach's name, readable by other signed-in coaches
//   users/<uid>/g/<room>    each finished game from this coach's side; the rules only take one that matches the room's
//                           seats and final result, so a record cannot be padded with made-up wins
//   users/<uid>/k/<room>    the sealed call waiting to be opened, readable only by its owner
/* eslint-disable @typescript-eslint/no-explicit-any */
import { account, ensure } from './account';
import { fbDb, now } from './fb';
import { Entry, Summary, summarize } from './records';
import type { Secret } from './seal';
import { S as ST } from '@sl/store';

export const roomKey = (code: string) => 't-' + String(code || '').toLowerCase();
const signedIn = () => { const m = account(); return m.state === 'guest' || m.state === 'apple' ? m.uid : ''; };
const ref = (path: string) => { const d = fbDb(); return d ? d.ref(path) : null; };
async function read(path: string): Promise<any> { const r = ref(path); if (!r) return null; try { return (await r.once('value')).val(); } catch (e) { return null; } }
async function write(path: string, v: unknown): Promise<boolean> { const r = ref(path); if (!r) return false; try { await r.set(v); return true; } catch (e) { return false; } }

export async function seatsOf(code: string): Promise<[string, string]> { const p = (await read('rooms/' + roomKey(code) + '/p')) || {}; return [p[0] || p['0'] || '', p[1] || p['1'] || '']; }
// Take a seat in a friend game. Resolves with the seats as they stand (a seat someone else already holds is left alone).
export async function claimSeat(code: string, seat: number): Promise<[string, string]> {
  const me = (await ensure()).uid; if (!signedIn()) return ['', ''];
  let s = await seatsOf(code);
  if (!s[seat] && s[1 - seat] !== me) { await write('rooms/' + roomKey(code) + '/p/' + seat, me); s = await seatsOf(code); }
  return s;
}

export interface Final { s0: number; s1: number; by: number; at: number }
// File a finished game into this coach's record: the shared final result first (whoever gets there first writes it,
// the other finds it), then this coach's own entry. Quietly does nothing without an account or both seats.
// g: the game state (score, ended), seat: this coach's seat. Games ended before tip-off count for nobody.
export async function fileResult(code: string, g: { score: number[]; ended?: { by: number } | null; hist?: unknown[] }, seat: number): Promise<Entry | null> {
  if (!g || !g.score || (g.ended && !(g.hist && g.hist.length))) return null;
  await ensure(); const me = signedIn(); if (!me) return null;
  const s = await seatsOf(code); if (s[seat] !== me || !s[1 - seat]) return null;
  const room = roomKey(code), at = 'rooms/' + room, mine = await read('users/' + me + '/g/' + room); if (mine) return mine as Entry;
  let f: Final | null = await read(at + '/f');
  if (!f) { await write(at + '/f', { s0: g.score[0], s1: g.score[1], by: g.ended ? g.ended.by : -1, at: now() }); f = await read(at + '/f'); }
  if (!f) return null;
  const opp = s[1 - seat], prof = (await read('users/' + opp + '/p')) || {};
  const by = f.by === -1 ? 0 : f.by === seat ? 1 : 2;
  const e: Entry = { o: opp, n: String(prof.n || '').slice(0, 20), a: seat === 0 ? f.s0 : f.s1, b: seat === 0 ? f.s1 : f.s0, e: by as 0 | 1 | 2, at: f.at };
  if (!e.n) delete e.n;
  return (await write('users/' + me + '/g/' + room, e)) ? e : null;
}

const CACHE = 'sl2.record';
// This coach's record. Kept on the phone too, so it shows straight away (and offline) while the server copy loads.
export function cachedRecord(): Summary | null { const v = ST.get(CACHE, null); return v && v.uid === account().uid && v.rec ? v.rec : null; }
export async function loadRecord(): Promise<Summary | null> {
  await ensure(); const me = signedIn(); if (!me) return null;
  const r = ref('users/' + me + '/g'); if (!r) return cachedRecord();
  try { const rec = summarize((await r.once('value')).val()); ST.set(CACHE, { uid: me, rec }); return rec; } catch (e) { return cachedRecord(); }
}
export function forgetRecord() { ST.set(CACHE, null); }

// The private copy of a sealed call, so it can be opened from another phone signed in to the same account.
export async function keepSecret(code: string, s: Secret): Promise<boolean> { const me = signedIn(); return me ? write('users/' + me + '/k/' + roomKey(code), { st: s.stage, seat: s.seat, salt: s.salt, ms: s.ms }) : false; }
export async function findSecret(code: string): Promise<Secret | null> {
  if (!signedIn()) await ensure(); const me = signedIn(); if (!me) return null;
  const v = await read('users/' + me + '/k/' + roomKey(code)); if (!v) return null;
  return { room: roomKey(code), stage: v.st, seat: v.seat, salt: v.salt, ms: v.ms };
}
export async function dropSecret(code: string): Promise<void> { const me = signedIn(), r = me ? ref('users/' + me + '/k/' + roomKey(code)) : null; if (r) { try { await r.remove(); } catch (e) { /* best effort */ } } }
