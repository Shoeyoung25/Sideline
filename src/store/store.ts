// @ts-nocheck
// Copyright (c) 2026 Shuyang Fei. All rights reserved. Not licensed for use, copying or distribution; see LICENSE.
/* Sideline: everything this phone keeps. One place reads and writes saved data, so the format can change safely.
   - get/set/remove: JSON values under the keys below. If storage is off or full the game still runs (set returns false).
   - In the iPhone app, every write is also copied to the app's own storage (Capacitor Preferences), because iOS may clear
     a web view's storage. At launch anything missing here is copied back before the game starts (SLStore.ready).
   - migrate(BB) runs once per launch, before any screen: it upgrades saves from older versions, drops anything damaged,
     and fixes saved games if the player list changed between versions (player ids are positions in data.js).
   Keys:
     sl2.v          schema version (a number)
     sl2.games      computer games still going (full game state, newest first, at most 10)
     sl2.log        finished games, summary only (at most 60)
     sl2.plays      plays the coach drew (at most 12 kept, plus a lesson's practice plays marked tmp)
     sl2.turns      friend games on this phone: [{code, me, at}] (at most 20)
     sl2.seen.CODE  which replays of friend game CODE were watched
     sl2.coachName, sl2.record, sl2.file  the account's coach name, a copy of its friend record, games waiting to be filed (src/online)
     sl2.setup      last quick-game settings; sl2.fb, sl2.ofree: offense fallback and leash; sl2.fast: replay speed
     sl2.learn      finished lessons; sideline.sound: sound on or off */
var root: any = typeof window !== 'undefined' ? window : globalThis; // window on old Safari, which has no globalThis

export var VERSION = 2;
export var LEGACY = ['sideline.ai', 'sideline.err', 'sideline.fast', 'sideline.game', 'sideline.join', 'sideline.len', 'sideline.net', 'sideline.noinstall',
  'sideline.plays', 'sideline.saved', 'sideline.turns', 'sideline.prog']; // the first version's keys: nothing reads them any more
export var MAX = { games: 10, log: 60, plays: 40, turns: 20 }; // plays: the app keeps 12 of the coach's own; this only stops runaway growth
export function ours(k) { return /^(sl2\.|sideline\.)/.test(k); }

// ---------- the backend: localStorage, or memory when the browser has it switched off ----------
export var mem = {}, LS = null;
try { LS = root.localStorage; var t = '__sl_probe'; LS.setItem(t, '1'); LS.removeItem(t); } catch (e) { LS = null; }
export function rawGet(k) { if (LS) { try { return LS.getItem(k); } catch (e) { /* fall through */ } } return Object.prototype.hasOwnProperty.call(mem, k) ? mem[k] : null; }
export function rawSet(k, s) {
  if (s == null) { if (LS) { try { LS.removeItem(k); } catch (e) { /* off */ } } delete mem[k]; mirror(k, null); return true; }
  if (LS) { try { LS.setItem(k, s); mirror(k, s); return true; } catch (e) { return false; } } // full: the caller decides what to drop
  mem[k] = s; mirror(k, s); return true;
}
export function rawKeys() {
  var out = [], i;
  if (LS) { try { for (i = 0; i < LS.length; i++) out.push(LS.key(i)); } catch (e) { /* off */ } }
  for (var k in mem) if (out.indexOf(k) < 0) out.push(k);
  return out.filter(function (k) { return k && ours(k); });
}

// ---------- the iPhone app: copy every write to Capacitor Preferences, and copy back what iOS cleared ----------
export var prefs = null;
try {
  var Cap = root.Capacitor;
  if (Cap && typeof Cap.isNativePlatform === 'function' && Cap.isNativePlatform()) prefs = (Cap.Plugins && Cap.Plugins.Preferences) || (typeof Cap.registerPlugin === 'function' ? Cap.registerPlugin('Preferences') : null);
} catch (e) { prefs = null; }
export function mirror(k, s) {
  if (!prefs || !ours(k)) return;
  try { var p = s == null ? prefs.remove({ key: k }) : prefs.set({ key: k, value: s }); if (p && p.catch) p.catch(function () { /* the web copy is still there */ }); } catch (e) { /* ignore */ }
}
export function restore() {
  if (!prefs || typeof prefs.keys !== 'function') return Promise.resolve(0);
  return Promise.resolve(prefs.keys()).then(function (r) {
    var miss = ((r && r.keys) || []).filter(function (k) { return ours(k) && rawGet(k) == null; });
    return Promise.all(miss.map(function (k) {
      return Promise.resolve(prefs.get({ key: k })).then(function (v) { if (v && v.value != null && LS) { try { LS.setItem(k, v.value); } catch (e) { mem[k] = v.value; } } else if (v && v.value != null) mem[k] = v.value; });
    })).then(function () { return miss.length; });
  });
}
// the game waits for this before it starts (at most 1.5 s, so a stuck plugin never blocks it)
export var ready = Promise.race([restore().catch(function () { return 0; }), new Promise(function (ok) { setTimeout(function () { ok(0); }, 1500); })]);

export function get(k, d) { var s = rawGet(k); if (s == null) return d; try { return JSON.parse(s); } catch (e) { return d; } }
export function set(k, v) { return rawSet(k, v == null ? null : JSON.stringify(v)); }
export function remove(k) { rawSet(k, null); }

// ---------- the player list: saved games hold player ids, which are positions in data.js ----------
// A new version can add, drop or reorder players. Each saved game keeps the names behind its ids and a signature of
// the whole list; when the list changed, ids are matched back up by name.
export function sig(BB) { var s = BB.players.map(function (p) { return p.name; }).join('|'), h = 5381; for (var i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0; return BB.players.length + '-' + h.toString(36); }
export var SIG = null, BYNAME = null;
export function useRoster(BB) { if (SIG) return; SIG = sig(BB); BYNAME = {}; BB.players.forEach(function (p) { BYNAME[p.name] = p.id; }); }
export function gameIds(g) { // every player id a game holds: both fives and the whole auction
  var L = [];
  if (g.teams) g.teams.forEach(function (t) { L = L.concat(t); });
  var A = g.auc; if (A) { (A.lots || []).forEach(function (l) { L = L.concat(l); }); L = L.concat(A.block || []); (A.own || []).forEach(function (o) { L = L.concat(o); }); L = L.concat(Object.keys(A.sold || {}).map(Number)); if (Array.isArray(A.last)) L = L.concat(A.last.map(function (r) { return r && r.id; })); }
  return L.filter(function (x, i) { return typeof x === 'number' && L.indexOf(x) === i; });
}
export function stamp(g, BB) { // before saving: the roster signature and the names behind the ids
  useRoster(BB); g.rs = SIG; g.nm = {}; gameIds(g).forEach(function (id) { if (BB.players[id]) g.nm[id] = BB.players[id].name; }); return g;
}
export function remapObj(o, f) { var n = {}; for (var k in o) n[f(+k)] = o[k]; return n; }
export function refit(g, BB) { // after loading: the same game on this version's list, or null if one of its players is gone
  useRoster(BB);
  if (!g.rs) return stamp(g, BB); // saved before signatures: it was made on this list
  if (g.rs === SIG) return g;
  var map = {}, lost = false;
  gameIds(g).forEach(function (id) { var nm = g.nm && g.nm[id], to = nm != null ? BYNAME[nm] : undefined; if (to == null) lost = true; else map[id] = to; });
  if (lost) return null;
  function f(id) { return map[id]; }
  if (g.teams) g.teams = g.teams.map(function (t) { return t.map(f); });
  var A = g.auc;
  if (A) {
    if (A.lots) A.lots = A.lots.map(function (l) { return l.map(f); }); if (A.block) A.block = A.block.map(f); if (A.own) A.own = A.own.map(function (o) { return o.map(f); });
    if (A.sold) A.sold = remapObj(A.sold, f); if (Array.isArray(A.last)) A.last.forEach(function (r) { if (r) r.id = f(r.id); });
  }
  delete g.unseen; // a replay recorded on the old list: skip it rather than show the wrong names
  return stamp(g, BB);
}

// ---------- checks: what a damaged or half-written save is reduced to ----------
export function isObj(o) { return !!o && typeof o === 'object' && !Array.isArray(o); }
export function isId(BB, x) { return typeof x === 'number' && x === Math.floor(x) && x >= 0 && x < BB.players.length; }
export function five(BB, t) { return Array.isArray(t) && t.length === 5 && t.every(function (x) { return isId(BB, x); }); }
export function fixGame(g, BB) {
  if (!isObj(g) || typeof g.gid !== 'string' || !/^(auction|play|final)$/.test(g.phase)) return null;
  if ([5, 7, 10].indexOf(g.n) < 0) return null;
  g = refit(g, BB); if (!g) return null;
  if (g.teams != null && !(Array.isArray(g.teams) && g.teams.length === 2 && five(BB, g.teams[0]) && five(BB, g.teams[1]))) return null;
  if (g.phase === 'auction' ? !isObj(g.auc) : !g.teams) return null;
  // fields added after the first saves: the defaults a new game starts with
  if (!Array.isArray(g.score) || g.score.length !== 2) g.score = [0, 0];
  if (!Array.isArray(g.hist)) g.hist = [];
  if (!isObj(g.hot)) g.hot = {};
  if (!Array.isArray(g.calls) || g.calls.length !== 2) g.calls = [[], []];
  if (typeof g.total !== 'number') g.total = g.n * 2;
  if (typeof g.pos !== 'number') g.pos = g.hist.length;
  if (g.off !== 0 && g.off !== 1) g.off = (g.seed || 0) % 2;
  if ([0, 1, 2].indexOf(g.lvl) < 0) g.lvl = 1;
  if (g.fmt !== 'q4' || g.n === 10) { delete g.fmt; delete g.q4; } // V2's Possessions + 4th quarter (a 10 possession game never has one); a damaged 4th drops the game like any damaged save
  else if (g.q4 != null && !(isObj(g.q4) && /^(plan|live|to|done)$/.test(g.q4.stage) && typeof g.q4.clock === 'number' && Array.isArray(g.q4.to) && Array.isArray(g.q4.plans) && Array.isArray(g.q4.tos) && (g.q4.stage !== 'live' || (g.q4.plans[0] && g.q4.plans[1])))) return null;
  g.mode = 'cpu';
  return g;
}
export function fixLog(r) { return isObj(r) && typeof r.id === 'string' && Array.isArray(r.score) && r.score.length === 2 && Array.isArray(r.trips) ? r : null; }
export function fixPlay(p) { return isObj(p) && typeof p.id === 'string' && typeof p.name === 'string' && Array.isArray(p.setup) && p.setup.length === 5 && Array.isArray(p.beats) ? p : null; }
export function fixTurn(t) { return isObj(t) && typeof t.code === 'string' && /^[A-Za-z]{4,6}$/.test(t.code) && (t.me === 0 || t.me === 1) ? t : null; }
export function list(k, fix, max, newestLast) {
  var s = rawGet(k), L; if (s == null) return;
  try { L = JSON.parse(s); } catch (e) { L = null; }
  if (!Array.isArray(L)) { remove(k); return; }
  var seen = {}, out = [];
  L.forEach(function (x) { var y = fix(x), id = y && (y.gid || y.id || y.code); if (y && !seen[id]) { seen[id] = 1; out.push(y); } });
  out = newestLast ? out.slice(-max) : out.slice(0, max);
  if (JSON.stringify(out) !== rawGet(k)) set(k, out);
}
export function keepIf(k, ok) { var s = rawGet(k); if (s == null) return; var v; try { v = JSON.parse(s); } catch (e) { remove(k); return; } if (!ok(v)) remove(k); }

// ---------- upgrades, oldest first. Each takes the data from version i to i + 1 and must be safe to run twice. ----------
export var STEPS = [
  function v0to1() {
    // the version that kept one game: it joins the list of games still going
    var old = get('sl2.game', null), L = get('sl2.games', null);
    if (!Array.isArray(L)) { L = []; if (isObj(old) && old.phase && old.phase !== 'final') { old.gid = old.gid || 'c' + Date.now().toString(36); old.at = old.at || Date.now(); old.mode = 'cpu'; L.push(old); } set('sl2.games', L); }
    remove('sl2.game');
    LEGACY.forEach(remove);
  },
  function v1to2() {
    // Dec 3 2026: V2 launches as the game for everyone, fresh (Shuyang: "clear all current saved games and plays"). Games going,
    // finished games, drawn plays, friend games on this phone, last game setup and play-calling choices are cleared, along with the
    // old per-phone "Try V2" and V2 engine switches. Kept: lessons done, sound, Fast, the coach name and the friend-record account.
    // Only on a phone that played the earlier version (marked version 1, or holding its oldest keys): storage cleared
    // in the middle of a session reads as version 0 again, and must not wipe a game started since.
    if (!wasV1) return;
    ['sl2.game', 'sl2.games', 'sl2.log', 'sl2.plays', 'sl2.turns', 'sl2.file', 'sl2.record', 'sl2.setup', 'sl2.fb', 'sl2.ofree', 'sl2.v2', 'sl2.engine'].forEach(remove);
    rawKeys().forEach(function (k) { if (/^sl2\.seen\./.test(k)) remove(k); });
    set('sl2.news', 'v2'); // home says once what changed and that the old saves are gone
  }
];

var wasV1 = false;
export function migrate(BB) {
  var from = get('sl2.v', 0); if (typeof from !== 'number' || from < 0) from = 0;
  wasV1 = from === 1 || (from === 0 && (rawGet('sl2.game') != null || LEGACY.some(function (k) { return rawGet(k) != null; })));
  for (var i = Math.min(from, VERSION); i < STEPS.length; i++) { try { STEPS[i](); } catch (e) { /* a step that fails leaves the rest to the checks */ } }
  // every launch: drop what is damaged, fill what is missing, keep each list to its size
  list('sl2.games', function (g) { return fixGame(g, BB); }, MAX.games);
  list('sl2.log', fixLog, MAX.log);
  list('sl2.plays', fixPlay, MAX.plays, true);
  list('sl2.turns', fixTurn, MAX.turns);
  keepIf('sl2.setup', isObj); keepIf('sl2.fb', function (v) { return isObj(v) && typeof v.style === 'string'; }); keepIf('sl2.learn', isObj);
  keepIf('sl2.ofree', function (v) { return typeof v === 'string'; }); keepIf('sl2.fast', function (v) { return typeof v === 'boolean'; }); keepIf('sideline.sound', function (v) { return typeof v === 'boolean'; });
  keepIf('sl2.v', function (v) { return typeof v === 'number'; }); keepIf('sl2.news', function (v) { return typeof v === 'string'; });
  // watched-replay marks for friend games no longer on this phone
  var codes = {}; get('sl2.turns', []).forEach(function (t) { codes[t.code] = 1; });
  rawKeys().forEach(function (k) { var m = /^sl2\.seen\.(.*)$/.exec(k); if (m && !codes[m[1]]) remove(k); else if (m) keepIf(k, isObj); });
  keepIf('sl2.coachName', function (v) { return typeof v === 'string'; }); keepIf('sl2.record', isObj); keepIf('sl2.file', Array.isArray);
  if (from !== VERSION) set('sl2.v', Math.max(from, VERSION)); // a newer version's data is left marked newer
  useRoster(BB);
}

export var S = { VERSION: VERSION, MAX: MAX, ready: ready, get: get, set: set, remove: remove, raw: rawGet, rawSet: rawSet, keys: rawKeys, migrate: migrate,
  stamp: stamp, refit: refit, sig: function (BB) { useRoster(BB); return SIG; }, native: function () { return !!prefs; } };
