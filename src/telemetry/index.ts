// Copyright (c) 2026 Shuyang Fei. All rights reserved. Not licensed for use, copying or distribution; see LICENSE.
/* A private event log and crash catcher: where games stall, which plays get used, and what breaks on real phones.
   Privacy first:
   - Nothing leaves the phone. Events stay in memory for this visit; the last few crash reports are kept on the phone
     (localStorage key slx.crash). A sink that sends them somewhere can be added later (addSink), together with a line in
     privacy.html; until then nothing is sent anywhere.
   - No names, no free text, no ids that follow a person: an event is a kind, a few small numbers or short codes (a screen,
     a play id, a defensive look) and the time since this visit started. A visit id is random and never saved.
   - Crash reports keep the message and the first lines of the stack, trimmed, and the build name. Nothing typed by a player.
   In the console: SLLog.events(), SLLog.crashes(), SLLog.summary(). */

export type LogValue = string | number | boolean | null;
export interface LogEvent { t: number; k: string; d?: Record<string, LogValue> }
export interface CrashReport { at: number; build: string; msg: string; stack: string; where: string; n: number }
type Sink = (e: LogEvent | { k: 'crash'; crash: CrashReport }) => void;

const MAX_EVENTS = 400, MAX_CRASH = 10, KEY = 'slx.crash';
const g: any = typeof window !== 'undefined' ? window : globalThis; // window on old Safari, which has no globalThis
const start = Date.now();
const events: LogEvent[] = [];
const sinks: Sink[] = [];
let counts: Record<string, number> = {};
let crashCount = 0;
export const visit = Math.random().toString(36).slice(2, 10); // random each visit, never saved

const clean = (v: unknown): LogValue => {
  if (v == null) return null;
  if (typeof v === 'number') return Number.isFinite(v) ? Math.round(v * 1000) / 1000 : null;
  if (typeof v === 'boolean') return v;
  return String(v).replace(/[^\w.:\-/]/g, '').slice(0, 24); // short codes only: no names, no sentences
};

/** Log one event: a kind and a few small values (codes and numbers only). */
export function log(k: string, d?: Record<string, unknown>): void {
  try {
    const e: LogEvent = { t: Date.now() - start, k: clean(k) as string };
    if (d) { e.d = {}; for (const key of Object.keys(d).slice(0, 8)) e.d[clean(key) as string] = clean(d[key]); }
    events.push(e); if (events.length > MAX_EVENTS) events.shift();
    counts[e.k] = (counts[e.k] || 0) + 1;
    sinks.forEach((s) => { try { s(e); } catch (err) { /* a sink never breaks the game */ } });
  } catch (err) { /* logging never breaks the game */ }
}

function readCrashes(): CrashReport[] {
  try { const s = g.localStorage && g.localStorage.getItem(KEY); const v = s ? JSON.parse(s) : []; return Array.isArray(v) ? v : []; } catch (e) { return []; }
}

/** Record a crash: an error that reached the top. Repeats of the same error are counted, not stored again. */
export function crash(err: unknown, where: string): void {
  try {
    if (++crashCount > 50) return; // a loop of errors: stop after 50 this visit
    const e = err as any, msg = String(e && e.message || e || 'error').slice(0, 200);
    const stack = String(e && e.stack || '').split('\n').slice(0, 6).map((l) => l.trim().replace(/https?:\/\/[^/\s)]+/g, '').replace(/\?v=[^:)\s]*/g, '')).join('\n').slice(0, 900);
    const L = readCrashes(), same = L.find((c) => c.msg === msg && c.stack === stack);
    if (same) { same.n++; same.at = Date.now(); } else L.push({ at: Date.now(), build: String(g.SIDELINE_BUILD || ''), msg, stack, where: clean(where) as string, n: 1 });
    while (L.length > MAX_CRASH) L.shift();
    try { g.localStorage && g.localStorage.setItem(KEY, JSON.stringify(L)); } catch (e2) { /* storage full or off */ }
    log('crash', { where });
    const c = same || L[L.length - 1];
    sinks.forEach((s) => { try { s({ k: 'crash', crash: c }); } catch (e3) { /* never breaks the game */ } });
  } catch (e4) { /* never breaks the game */ }
}

/** Send events and crashes somewhere as well (off by default; see the note at the top). */
export function addSink(s: Sink): void { sinks.push(s); }

/** What happened this visit, by kind, and how long it has lasted. */
export function summary(): { visit: string; secs: number; counts: Record<string, number>; crashes: number } {
  return { visit, secs: Math.round((Date.now() - start) / 1000), counts: Object.assign({}, counts), crashes: readCrashes().length };
}

/** Catch errors that reach the top of the page (once). */
export function catchCrashes(): void {
  if (!g.addEventListener || g.__slCrashes) return; g.__slCrashes = true;
  g.addEventListener('error', (e: any) => { if (e && (e.error || e.message)) crash(e.error || e.message, 'window'); });
  g.addEventListener('unhandledrejection', (e: any) => crash(e && e.reason, 'promise'));
}

export const SLLog = { log, crash, addSink, summary, events: () => events.slice(), crashes: readCrashes, clearCrashes: () => { try { g.localStorage.removeItem(KEY); } catch (e) { /* off */ } } };
g.SLLog = SLLog;
