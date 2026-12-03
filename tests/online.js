// Sealed calls, the SHA-256 they rest on, and the record math (src/online). Plain Node, no server.
//   node tests/online.js
const path = require('path');
const { buildSync } = require('esbuild');
const out = buildSync({ entryPoints: [path.join(__dirname, '..', 'src', 'online', 'index.ts')], bundle: true, write: false, format: 'cjs', platform: 'neutral', target: 'es2017', alias: { '@sl/store': path.join(__dirname, '..', 'src', 'store', 'index.ts') } });
const mod = { exports: {} }; new Function('module', 'exports', out.outputFiles[0].text)(mod, mod.exports); const M = mod.exports;
const crypto = require('crypto');
let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };

// ---- SHA-256 against the standard vectors and Node's own ----
ok(M.sha256('') === 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855', 'sha256 of nothing');
ok(M.sha256('abc') === 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad', 'sha256 of abc');
ok(M.sha256('abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq') === '248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1', 'sha256 across two blocks');
let same = true;
for (let n = 0; n < 300; n++) { const s = 'é∑😀x'.repeat(n % 7) + 'a'.repeat(n); if (M.sha256(s) !== crypto.createHash('sha256').update(s, 'utf8').digest('hex')) same = false; }
ok(same, 'sha256 matches Node for 300 texts of every length, with accents and emoji');
ok(/^[0-9a-f]{32}$/.test(M.randomHex(16)) && M.randomHex() !== M.randomHex(), 'random secrets are 128 bits and differ');

// ---- sealed calls ----
const room = 't-abcd', play = { pick: { pid: 'hpnr', play: [1, 2] } }, def = { call: { sch: 'drop' } };
{
  const pend = [null, null], a = M.prepare(room, 'p3', 0, play), b = M.prepare(room, 'p3', 1, def);
  ok(M.place(pend, 0, a) && M.isSealed(pend[0]) && !JSON.stringify(pend).includes('hpnr'), 'the first call is sealed: nothing of the play shows');
  ok(!M.place(pend, 0, a), 'a coach cannot call twice');
  ok(!M.needsOpening(pend, 0), 'nothing to open until the other coach calls');
  ok(M.place(pend, 1, b) && M.isOpened(pend[1]), 'the second call goes in the clear (nothing left to hide)');
  ok(M.needsOpening(pend, 0) && !M.needsOpening(pend, 1), 'now the first coach opens the seal');
  const r = M.open(pend, 0, a.secret, room, 'p3');
  ok(r && JSON.stringify(r.moves) === JSON.stringify([play, def]), 'opening gives both calls in seat order');
  ok(r && r.seed >= 1 && r.seed <= 1e9 && Number.isInteger(r.seed), 'and a seed');
  ok(r && r.seed === M.open(pend, 0, a.secret, room, 'p3').seed, 'the same seed every time (every app agrees)');
  const forged = { ...a.secret, ms: JSON.stringify({ pick: { pid: 'iso' } }) };
  ok(M.open(pend, 0, forged, room, 'p3') === null, 'a changed call does not open the seal');
  ok(M.open(pend, 0, { ...a.secret, salt: M.randomHex() }, room, 'p3') === null, 'nor does a different salt');
  ok(M.open(pend, 0, a.secret, room, 'p5') === null, 'a seal from another turn does not open');
  ok(M.open(pend, 0, a.secret, 't-zzzz', 'p3') === null, 'nor one from another game');
  ok(M.open(pend, 1, b.secret, room, 'p3') === null, 'the coach who called in the clear has nothing to open');
}
{ // seat 1 first: moves still come back in seat order
  const pend = [null, null], b = M.prepare(room, 'a2', 1, { b: { 5: 3 } }), a = M.prepare(room, 'a2', 0, { b: { 7: 4 } });
  M.place(pend, 1, b); M.place(pend, 0, a);
  const r = M.open(pend, 1, b.secret, room, 'a2');
  ok(r && r.moves[0].b[7] === 4 && r.moves[1].b[5] === 3, 'sealed bids open in seat order too');
}
{ // neither coach alone decides the seed
  const seeds = new Set();
  for (let i = 0; i < 40; i++) { const pend = [null, null], a = M.prepare(room, 'p1', 0, play); M.place(pend, 0, a); const b = M.prepare(room, 'p1', 1, def); M.place(pend, 1, b); seeds.add(M.open(pend, 0, a.secret, room, 'p1').seed); }
  ok(seeds.size === 40, 'same calls, fresh secrets: a different seed each time (no seed fishing by replaying a call)');
}
{ // a lost secret: the coach calls again in the clear
  const pend = [null, null], a = M.prepare(room, 'p4', 0, play), b = M.prepare(room, 'p4', 1, def);
  M.place(pend, 0, a); ok(!M.recall(pend, 0, M.prepare(room, 'p4', 0, play)), 'no calling again before the other coach has called');
  M.place(pend, 1, b);
  ok(M.recall(pend, 0, M.prepare(room, 'p4', 0, play)) && M.bothOpen(pend) && M.bothOpen(pend).moves[1].call.sch === 'drop', 'after a lost secret both calls are in the clear and play');
}

// ---- records ----
const E = (o, a, b, e, at, n) => ({ o, n, a, b, e, at });
const games = { g1: E('bea', 10, 8, 0, 1, 'Bea'), g2: E('bea', 6, 9, 0, 2, 'Bea'), g3: E('cal', 12, 4, 0, 3, 'Cal'), g4: E('bea', 3, 7, 2, 4, 'Bea B'), g5: E('cal', 5, 5, 0, 5), g6: E('cal', 9, 2, 1, 6), bad: { o: 'x', a: 'lots', b: 1, e: 0, at: 7 } };
const R = M.summarize(games);
ok(R.games === 6 && R.w === 3 && R.l === 2 && R.t === 1, 'overall 3-2-1, the damaged entry skipped');
ok(M.wl(R) === '3-2-1', 'shown as 3-2-1');
ok(R.pf === 45 && R.pa === 35, 'points for and against');
ok(M.resultOf(games.g4) === 'W' && M.resultOf(games.g6) === 'L', 'ending a game early forfeits it, even when ahead');
ok(R.streak.kind === 'L' && R.streak.n === 1, 'latest: lost the last one (a forfeit)');
ok(R.bestWin === 2, 'best win run (a win, then a forfeit win)');
const bea = R.friends.find((f) => f.uid === 'bea'), cal = R.friends.find((f) => f.uid === 'cal');
ok(bea && M.wl(bea) === '2-1' && bea.name === 'Bea B', 'head-to-head with Bea 2-1, under her latest name');
ok(cal && M.wl(cal) === '1-1-1' && cal.name === 'Cal', 'head-to-head with Cal 1-1-1, keeping a name when a later game had none');
ok(R.friends[0].uid === 'cal', 'friends listed by who you played last');
ok(M.streakText({ kind: 'W', n: 3 }) === 'Won 3 in a row' && M.streakText({ kind: null, n: 0 }) === 'No games yet', 'streak words');
const run = M.summarize([E('a', 2, 1, 0, 1), E('a', 2, 1, 0, 2), E('a', 2, 1, 0, 3), E('a', 1, 2, 0, 4), E('a', 2, 1, 0, 5), E('a', 2, 1, 0, 6)]);
ok(run.bestWin === 3 && run.streak.kind === 'W' && run.streak.n === 2, 'best run of 3, current run of 2');
ok(M.summarize(null).games === 0 && M.summarize({}).streak.kind === null, 'no games, no record');

// ---- names ----
ok(M.cleanName('  Coach   <b>K</b>  ') === 'Coach bKb', 'names lose markup and extra spaces');
ok(M.cleanName('x'.repeat(40)).length === 20, 'names are at most 20 characters');
ok(M.cleanName('José Núñez') === 'José Núñez', 'accents are kept');

console.log(fails ? fails + ' failed' : 'all online checks passed'); process.exit(fails ? 1 : 0);
