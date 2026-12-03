// What friend games keep on the server for accounts (database.rules.json has the matching rules):
//   rooms/<room>/p/<seat>        the account in each seat, set once by the coach who sits there
//   rooms/<room>/c/<turn>/<seat> each coach's call for a turn, written once; the other seat can read it only after
//                                calling too (seal.ts)
//   rooms/<room>/f/<seat>        each coach's claim of the final result, set once: {s0, s1, lo (seat that forfeited, or -1), at}
//   users/<uid>/p                the coach's name, readable by other signed-in coaches
//   users/<uid>/g/<room>_<game>  each finished game from this coach's side. The rules take one only when both coaches'
//                                claims agree and it matches them and the seats, and never let one be changed or
//                                removed (except by deleting the whole account), so a record cannot be padded or cleaned.
/* eslint-disable @typescript-eslint/no-explicit-any */
import { account, ensure } from './account';
import { fbDb, now } from './fb';
import { Entry, Summary, summarize } from './records';
import { Call } from './seal';
import { S as ST } from '@sl/store';

export const roomKey = (code: string) => 't-' + String(code || '').toLowerCase();
const signedIn = () => { const m = account(); return m.state === 'guest' || m.state === 'apple' ? m.uid : ''; };
const ref = (path: string) => { const d = fbDb(); return d ? d.ref(path) : null; };
// ok false: could not be read (offline, refused); ok true with v null: there is nothing there
async function get(path: string): Promise<{ ok: boolean; v: any }> { const r = ref(path); if (!r) return { ok: false, v: null }; try { return { ok: true, v: (await r.once('value')).val() }; } catch (e) { return { ok: false, v: null }; } }
async function read(path: string): Promise<any> { return (await get(path)).v; }
async function write(path: string, v: unknown): Promise<boolean> { const r = ref(path); if (!r) return false; try { await r.set(v); return true; } catch (e) { return false; } }

export async function seatsOf(code: string): Promise<[string, string]> { const p = (await read('rooms/' + roomKey(code) + '/p')) || {}; return [p[0] || p['0'] || '', p[1] || p['1'] || '']; }
// Take a seat in a friend game. Resolves with the seats as they stand (a seat someone else already holds is left alone).
export async function claimSeat(code: string, seat: number): Promise<[string, string]> {
  await ensure(); const me = signedIn(); if (!me) return ['', ''];
  let s = await seatsOf(code);
  if (!s[seat] && s[1 - seat] !== me) { await write('rooms/' + roomKey(code) + '/p/' + seat, me); s = await seatsOf(code); }
  return s;
}

// ---- calls (seal.ts) ----
// Write this coach's call for a turn. If a call is already there (a retry, or this account on another phone), that one
// stands and is returned: the seal must always match what is on the server.
export async function putCall(code: string, stage: string, seat: number, c: Call): Promise<Call | null> {
  const path = 'rooms/' + roomKey(code) + '/c/' + stage + '/' + seat;
  if (await write(path, c)) return c;
  const was = await read(path); return was && typeof was.m === 'string' && typeof was.k === 'string' ? { m: was.m, k: was.k } : null;
}
// Both calls for a turn. The other seat's call can only be read once this coach's own call is in.
export async function getCalls(code: string, stage: string): Promise<[Call | null, Call | null]> {
  const at = 'rooms/' + roomKey(code) + '/c/' + stage + '/', a = await read(at + '0'), b = await read(at + '1');
  const ok = (x: any): Call | null => x && typeof x.m === 'string' && typeof x.k === 'string' ? { m: x.m, k: x.k } : null;
  return [ok(a), ok(b)];
}

// ---- the final result and the record ----
export interface Claim { code: string; seat: number; s0: number; s1: number; lo: number; seed: number; at?: number }
const QUEUE = 'sl2.file', QMAX = 30, QDAYS = 60;
function queue(): Claim[] { const q = ST.get(QUEUE, []); return Array.isArray(q) ? q : []; }
function setQueue(q: Claim[]) { ST.set(QUEUE, q.length ? q.slice(-QMAX) : null); }
function unqueue(c: Claim) { setQueue(queue().filter((x) => !(x.code === c.code && x.seed === c.seed))); }
function keepQueued(c: Claim) { const q = queue().filter((x) => !(x.code === c.code && x.seed === c.seed)); q.push({ ...c, at: c.at || Date.now() }); setQueue(q); }

// File a finished game into this coach's record: this coach's claim of the result first, then, once the other coach's
// claim is in and agrees, this coach's own entry. Until then it waits in a queue on the phone and is tried again each
// time the record loads. 'filed', 'waiting' (for the other coach or a connection) or 'never' (no account in this seat,
// or the claims disagree).
export async function fileResult(c: Claim): Promise<'filed' | 'waiting' | 'never'> {
  await ensure(); const me = signedIn();
  if (!me) { keepQueued(c); return 'waiting'; }
  const room = roomKey(c.code), at = 'rooms/' + room, key = room + '_' + c.seed;
  const seats = await get(at + '/p'); if (!seats.ok) { keepQueued(c); return 'waiting'; }
  const s = seats.v || {}, mine = s[c.seat], opp = s[1 - c.seat];
  if (mine !== me || !opp) { unqueue(c); return 'never'; }
  const done = await get('users/' + me + '/g/' + key); if (done.ok && done.v) { unqueue(c); return 'filed'; }
  const f0 = await get(at + '/f');
  if (!f0.ok) { keepQueued(c); return 'waiting'; }
  if (!(f0.v && f0.v[c.seat])) await write(at + '/f/' + c.seat, { s0: c.s0, s1: c.s1, lo: c.lo, at: now() });
  const f = (await read(at + '/f')) || {}, a = f[0] || f['0'], b = f[1] || f['1'];
  if (!a || !b) { keepQueued(c); return 'waiting'; }
  if (a.s0 !== b.s0 || a.s1 !== b.s1 || a.lo !== b.lo) { unqueue(c); return 'never'; } // the two apps saw different games: it counts for nobody
  const prof = (await read('users/' + opp + '/p')) || {};
  const e: any = { r: room, o: opp, a: c.seat === 0 ? a.s0 : a.s1, b: c.seat === 0 ? a.s1 : a.s0, e: a.lo === -1 ? 0 : a.lo === c.seat ? 1 : 2, at: now() };
  const n = String(prof.n || '').slice(0, 20); if (n) e.n = n;
  if (await write('users/' + me + '/g/' + key, e)) { unqueue(c); return 'filed'; }
  keepQueued(c); return 'waiting';
}
// games still waiting to be filed, tried again each time the record loads; given up after 60 days (the game is cleared then)
export async function retryFiling(): Promise<void> {
  const q = queue().filter((c) => Date.now() - (c.at || 0) < QDAYS * 864e5); setQueue(q);
  for (const c of q) { try { await fileResult(c); } catch (e) { /* next time */ } }
}

const CACHE = 'sl2.record';
// This coach's record. Kept on the phone too, so it shows straight away (and offline) while the server copy loads.
export function cachedRecord(): Summary | null { const v = ST.get(CACHE, null); return v && v.uid === account().uid && v.rec ? v.rec : null; }
export async function loadRecord(): Promise<Summary | null> {
  await ensure(); const me = signedIn(); if (!me) return null;
  await retryFiling();
  const r = await get('users/' + me + '/g'); if (!r.ok) return cachedRecord();
  const rec = summarize(r.v as { [k: string]: Entry }); ST.set(CACHE, { uid: me, rec }); return rec;
}
export function forgetRecord() { ST.set(CACHE, null); ST.set(QUEUE, null); }
