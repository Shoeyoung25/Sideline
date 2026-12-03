// Saved data on the phone (store.js): upgrades from older versions, damaged saves, a changed player list, full storage,
// and the iPhone app's copy in Capacitor Preferences. Also checks the player data itself is clean. No browser needed.
// node tests/store.js
const path = require('path'), root = path.join(__dirname, '..');
const BB = require(path.join(root, 'data.js'));
let fails = 0; function ok(c, msg) { console.log((c ? 'ok   ' : 'FAIL ') + msg); if (!c) fails++; }

// a localStorage stand-in, with an optional size limit in characters
function fakeLS(limit) {
  const m = new Map();
  return { m, get length() { return m.size; }, key(i) { return [...m.keys()][i] ?? null; }, getItem(k) { return m.has(k) ? m.get(k) : null; },
    setItem(k, v) { v = String(v); let n = v.length; for (const [kk, vv] of m) if (kk !== k) n += vv.length; if (limit && n > limit) { const e = new Error('full'); e.name = 'QuotaExceededError'; throw e; } m.set(k, v); },
    removeItem(k) { m.delete(k); }, clear() { m.clear(); } };
}
function fresh(ls, cap) { // a new launch: store.js read again against this storage
  delete require.cache[require.resolve(path.join(root, 'store.js'))];
  try { if (ls.getItem('sl2.v') == null && !ls.legacy) ls.setItem('sl2.v', '2'); } catch (e) { /* storage switched off */ } // data saved by this version unless a test says it is older (the V2 launch clears older saves)
  globalThis.localStorage = ls; if (cap) globalThis.Capacitor = cap; else delete globalThis.Capacitor;
  return require(path.join(root, 'store.js'));
}
const J = (ls, k) => JSON.parse(ls.getItem(k));
const ids = n => BB.players.slice(0, n).map(p => p.id);
function game(extra) { return Object.assign({ mode: 'cpu', gid: 'c1', at: 1, n: 7, lvl: 1, seed: 5, phase: 'play', teams: [ids(5), ids(10).slice(5)], off: 1, pos: 2, total: 14, score: [3, 2], hist: [{ off: 0, pts: 3 }, { off: 1, pts: 2 }], hot: {}, calls: [[], []] }, extra || {}); }

// ---------- the player data ----------
{
  const P = BB.players, names = new Set(P.map(p => p.name)), teams = new Set(P.map(p => p.team));
  ok(names.size === P.length, 'every player name is unique (' + P.length + ' players)');
  ok(P.every((p, i) => p.id === i), 'player ids are their positions in the list');
  ok(teams.size === 30 && [...teams].every(t => /^[A-Z]{3}$/.test(t)), '30 teams, each a three-letter code');
  ok(P.every(p => /^(PG|SG|SF|PF|C)$/.test(p.pos)), 'every player has a real position');
  ok(P.every(p => Object.values(p.s).every(v => typeof v !== 'number' || isFinite(v))), 'no missing season stats');
  ok(P.every(p => Object.values(p.r).every(v => typeof v !== 'number' || isFinite(v))), 'no missing ratings');
  const C = require(path.join(root, 'coach.js'));
  ok(C.realTeams().length === 30, 'all 30 NBA teams can field five');
}

// ---------- upgrading a phone from the version that kept one game, and the first version's keys ----------
{
  const ls = fakeLS(); ls.legacy = true; const old = game({ gid: undefined });
  ls.setItem('sl2.game', JSON.stringify(old)); ls.setItem('sideline.prog', '{"a":1}'); ls.setItem('sideline.turns', '[]'); ls.setItem('sideline.sound', 'false');
  const S = fresh(ls); S.migrate(BB);
  const L = J(ls, 'sl2.games');
  ok(L == null, 'the one saved game is cleared with the rest at the V2 launch');
  ok(ls.getItem('sl2.game') == null && ls.getItem('sideline.prog') == null && ls.getItem('sideline.turns') == null, 'old keys nothing reads any more are removed');
  ok(J(ls, 'sideline.sound') === false, 'the sound setting is kept');
  ok(J(ls, 'sl2.v') === S.VERSION, 'the schema version is written');
  const before = [...ls.m.entries()].join(); S.migrate(BB); fresh(ls).migrate(BB);
  ok([...ls.m.entries()].join() === before, 'running the upgrade again changes nothing');
}

// ---------- a save from a version before some fields existed ----------
{
  const ls = fakeLS(), g = game(); delete g.hot; delete g.calls; delete g.total; delete g.hist; delete g.pos;
  ls.setItem('sl2.games', JSON.stringify([g])); ls.setItem('sl2.v', '2');
  fresh(ls).migrate(BB); const s = J(ls, 'sl2.games')[0];
  ok(s && Array.isArray(s.calls) && s.calls.length === 2 && s.hot && s.total === 14 && Array.isArray(s.hist) && s.pos === 0, 'missing fields get the defaults a new game starts with');
}

// ---------- V2 launch (Dec 3 2026): a fresh start. Saved games and plays are cleared once; lessons and settings stay ----------
{
  const ls = fakeLS();
  ls.setItem('sl2.games', JSON.stringify([game({ fmt: 'q4' })])); ls.setItem('sl2.v', '1'); ls.setItem('sl2.v2', 'false'); ls.setItem('sl2.engine', 'true');
  ls.setItem('sl2.log', '[{"id":"a","score":[1,2],"trips":[]}]'); ls.setItem('sl2.plays', '[{"id":"p","name":"Mine","setup":[1,2,3,4,5],"beats":[]}]');
  ls.setItem('sl2.turns', '[{"code":"ABCD","me":0}]'); ls.setItem('sl2.seen.ABCD', '{}'); ls.setItem('sl2.setup', '{"n":7}');
  ls.setItem('sideline.sound', 'false'); ls.setItem('sl2.learn', '{"first":1}'); ls.setItem('sl2.coachName', '"Shu"');
  const S = fresh(ls); S.migrate(BB);
  ok(['sl2.games', 'sl2.log', 'sl2.plays', 'sl2.turns', 'sl2.seen.ABCD', 'sl2.setup', 'sl2.v2', 'sl2.engine'].every(k => ls.getItem(k) == null), 'saved games, finished games, drawn plays, friend games and the old V2 switches are cleared');
  ok(J(ls, 'sideline.sound') === false && J(ls, 'sl2.learn').first === 1 && J(ls, 'sl2.coachName') === 'Shu' && J(ls, 'sl2.v') === 2, 'lessons, sound and the coach name are kept; the data is marked version 2');
  S.set('sl2.games', [game({ gid: 'c9' })]); fresh(ls).migrate(BB);
  ok(J(ls, 'sl2.games').length === 1, 'the wipe runs once: a game started after it is kept on the next launch');
  const ls2 = fakeLS(); ls2.legacy = true; ls2.setItem('sl2.games', JSON.stringify([game({ gid: 'c8' })])); fresh(ls2).migrate(BB);
  ok(J(ls2, 'sl2.games').length === 1, 'storage cleared mid-session (no version mark, no V1 keys) does not wipe a game started since');
}

// ---------- damaged saves: dropped, never a crash ----------
{
  const ls = fakeLS();
  ls.setItem('sl2.games', JSON.stringify([game(), null, 7, { gid: 'x' }, game({ gid: 'c2', teams: [[1, 2, 3], [4, 5, 6, 7, 8]] }), game({ gid: 'c3', teams: [[1, 2, 3, 4, 99999], ids(5)] }), game()]));
  ls.setItem('sl2.log', '{not json'); ls.setItem('sl2.plays', JSON.stringify([{ id: 'u1', name: 'A', setup: [[0, 0], [1, 1], [2, 2], [3, 3], [4, 4]], beats: [] }, { id: 'u2' }, 'x']));
  ls.setItem('sl2.turns', JSON.stringify([{ code: 'ABCD', me: 0, at: 1 }, { code: '<script>', me: 0 }, { code: 'WXYZ', me: 3 }]));
  ls.setItem('sl2.seen.ABCD', '{"1":1}'); ls.setItem('sl2.seen.GONE', '{"1":1}'); ls.setItem('sl2.setup', '"deal"'); ls.setItem('sl2.fast', '1'); ls.setItem('sl2.fb', '{"style":"motion"}');
  fresh(ls).migrate(BB);
  ok(J(ls, 'sl2.games').map(g => g.gid).join() === 'c1', 'broken games are dropped, a duplicate is kept once, the good one stays');
  ok(ls.getItem('sl2.log') == null, 'an unreadable history is cleared');
  ok(J(ls, 'sl2.plays').map(p => p.id).join() === 'u1', 'broken plays are dropped');
  ok(J(ls, 'sl2.turns').map(t => t.code).join() === 'ABCD', 'broken friend-game entries are dropped');
  ok(ls.getItem('sl2.seen.GONE') == null && ls.getItem('sl2.seen.ABCD') != null, 'watched marks for friend games no longer on the phone are removed');
  ok(ls.getItem('sl2.setup') == null && ls.getItem('sl2.fast') == null && J(ls, 'sl2.fb').style === 'motion', 'settings of the wrong shape are reset, good ones kept');
}

// ---------- a new version with a different player list ----------
{
  const S0 = fresh(fakeLS()), g = S0.stamp(game({ gid: 'c9', phase: 'auction', teams: null, auc: { lots: [[7, 8], [9, 10]], block: [7, 8, 9, 10], sold: { 7: 0 }, own: [[7], []], last: [{ id: 7, to: 0 }], round: 2, cash: [80, 100], done: false, seed: 1 } }), BB);
  const g2 = S0.stamp(game({ gid: 'c8' }), BB), names = g2.teams[1].map(id => BB.players[id].name);
  // the next version: same players, reversed, plus one new one at the front
  const list = [{ name: 'New Guy' }].concat(BB.players.slice().reverse()).map((p, i) => Object.assign({}, p, { id: i })), BB2 = { players: list };
  const ls = fakeLS(); ls.setItem('sl2.games', JSON.stringify([g, g2])); ls.setItem('sl2.v', '2');
  const S = fresh(ls); S.migrate(BB2); const L = J(ls, 'sl2.games'), a = L.find(x => x.gid === 'c9'), b = L.find(x => x.gid === 'c8');
  ok(b && b.teams[1].map(id => list[id].name).join() === names.join(), 'a game in progress keeps the same players when the list is reordered');
  ok(a && a.auc.lots[0].map(id => list[id].name).join() === [7, 8].map(id => BB.players[id].name).join() && list[a.auc.own[0][0]].name === BB.players[7].name && a.auc.sold[a.auc.own[0][0]] === 0 && a.auc.last[0].id === a.auc.own[0][0], 'an auction in progress keeps its players, buys and last round');
  ok(a.rs === S.sig(BB2) && a.rs !== g.rs, 'it is stamped with the new list');
  const gone = { players: list.filter(p => p.name !== names[0]).map((p, i) => Object.assign({}, p, { id: i })) };
  const ls2 = fakeLS(); ls2.setItem('sl2.games', JSON.stringify([g2])); fresh(ls2).migrate(gone);
  ok(J(ls2, 'sl2.games').length === 0, 'a game whose player left the list is dropped instead of showing someone else');
}

// ---------- storage switched off, or full ----------
{
  const off = { getItem() { throw new Error('off'); }, setItem() { throw new Error('off'); }, removeItem() { throw new Error('off'); }, key() { return null; }, length: 0 };
  const S = fresh(off); S.migrate(BB);
  ok(S.set('sl2.fast', true) === true && S.get('sl2.fast', false) === true, 'with storage off, settings still hold for the session');
  const full = fakeLS(40), S2 = fresh(full);
  ok(S2.set('sl2.fast', true) === true && S2.set('sl2.games', [game()]) === false && S2.get('sl2.fast') === true, 'a write that does not fit says so and harms nothing else');
}

// ---------- newer data than this version knows ----------
{
  const ls = fakeLS(); ls.setItem('sl2.v', '99'); ls.setItem('sl2.games', JSON.stringify([game()]));
  fresh(ls).migrate(BB);
  ok(J(ls, 'sl2.v') === 99 && J(ls, 'sl2.games').length === 1, 'data marked by a newer version is kept, not downgraded');
}

// ---------- the iPhone app: Capacitor Preferences ----------
(async () => {
  const store = new Map([['sl2.games', JSON.stringify([game()])], ['sl2.learn', '{"first":1}'], ['other.key', '1']]), calls = [];
  const Preferences = {
    keys: async () => ({ keys: [...store.keys()] }), get: async ({ key }) => ({ value: store.has(key) ? store.get(key) : null }),
    set: async ({ key, value }) => { calls.push('set ' + key); store.set(key, value); }, remove: async ({ key }) => { calls.push('remove ' + key); store.delete(key); }
  };
  const ls = fakeLS(); ls.setItem('sl2.learn', '{"first":1,"spots":1}'); // this one survived in the web view: it wins
  const S = fresh(ls, { isNativePlatform: () => true, Plugins: { Preferences } });
  ok(S.native(), 'the app build is detected');
  await S.ready; S.migrate(BB);
  ok(J(ls, 'sl2.games').length === 1, 'games iOS cleared from the web view are copied back at launch');
  ok(J(ls, 'sl2.learn').spots === 1 && ls.getItem('other.key') == null, 'what the web view still has is kept, and other apps\' keys are left alone');
  S.set('sl2.fast', true); S.remove('sl2.learn'); await new Promise(r => setTimeout(r, 0));
  ok(store.get('sl2.fast') === 'true' && !store.has('sl2.learn'), 'every write and delete is copied to the app\'s storage');
  const slow = fresh(fakeLS(), { isNativePlatform: () => true, Plugins: { Preferences: { keys: () => new Promise(() => {}) } } }), t0 = Date.now();
  await slow.ready; ok(Date.now() - t0 < 3000, 'a plugin that never answers holds the launch at most 1.5 s');
  const web = fresh(fakeLS()); ok(!web.native(), 'the website does not try to use the plugin');
  console.log(fails ? fails + ' FAILED' : 'all store checks pass'); process.exit(fails ? 1 : 0);
})();
