// The friend-game and account database rules (database.rules.json), tried against the Firebase emulators.
// Start them first, from a folder with a firebase.json that points "database.rules" at this repo's file:
//   npx firebase-tools emulators:start --only database,auth --project sideline-ba3b3
// then: node tests/dbrules.js   (DB_EMU=host:port, AUTH_EMU=host:port if not on 127.0.0.1:9000 and :9099)
// Signed-in coaches are guest accounts made on the auth emulator, exactly as the app makes them.
const BASE = 'http://' + (process.env.DB_EMU || '127.0.0.1:9000'), AUTH = 'http://' + (process.env.AUTH_EMU || '127.0.0.1:9099'), NS = '?ns=sideline-ba3b3';
let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
// who: undefined = nobody signed in, 'admin' = the upkeep job, or a guest {uid, token}
async function req(method, path, body, who) {
  const headers = who === 'admin' || who === true ? { Authorization: 'Bearer owner' } : {}; // (a Bearer header counts as the owner on the emulator, so a coach signs in with auth=)
  const r = await fetch(BASE + path + '.json' + NS + (who && who.token ? '&auth=' + who.token : ''), { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  return r.status;
}
async function val(path) { const r = await fetch(BASE + path + '.json' + NS, { headers: { Authorization: 'Bearer owner' } }); return r.json(); }
async function guest() {
  const r = await (await fetch(AUTH + '/identitytoolkit.googleapis.com/v1/accounts:signUp?key=test', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"returnSecureToken":true}' })).json();
  return { uid: r.localId, token: r.idToken };
}
const doc = JSON.stringify({ v: 3, rev: 1, G: {}, pend: [null, null], rep: null }), TS = { '.sv': 'timestamp' };
(async () => {
  await req('PUT', '/rules', undefined).catch(() => {}); // wake it
  await fetch(BASE + '/.settings/rules.json' + NS, { method: 'PUT', headers: { Authorization: 'Bearer owner' }, body: require('fs').readFileSync(require('path').join(__dirname, '..', 'database.rules.json')) });
  await req('DELETE', '/rooms', undefined, true); await req('DELETE', '/users', undefined, true);

  // ---- friend games, as V1 plays them (no account needed) ----
  ok(await req('PUT', '/rooms/t-abcd/t', TS) !== 200, 'no last-active time on a game that does not exist');
  ok(await req('PUT', '/rooms/t-abcd/g', doc) === 200, 'a new game record can be written');
  ok(await req('GET', '/rooms/t-abcd/g') === 200, 'and read back by its code');
  ok(await req('GET', '/rooms') !== 200, 'nobody can list every game');
  ok(await req('PUT', '/rooms/t-abcd/t', TS) === 200, 'the app can stamp the last-active time');
  ok(await req('PUT', '/rooms/t-abcd/t', Date.now() + 864e5) !== 200, 'not a time in the future');
  ok(await req('PUT', '/rooms/t-abcd/t', 'soon') !== 200, 'not something that is not a time');
  ok(await req('PUT', '/rooms/t-abcd/g', 'hello') !== 200, 'a game record must be a Sideline record');
  ok(await req('PUT', '/rooms/t-abcd/g', 5) !== 200, 'and text');
  ok(await req('PUT', '/rooms/t-abcd/g', '{"v":' + 'x'.repeat(900000) + '}') !== 200, 'and under 900 KB');
  ok(await req('PUT', '/rooms/t-abcd/x', 1) !== 200, 'nothing else can be stored next to a game');
  ok(await req('DELETE', '/rooms/t-abcd/g') !== 200, 'a game record cannot be deleted from the app');
  ok(await req('DELETE', '/rooms/t-abcd/t') !== 200, 'nor its last-active time');
  ok(await req('DELETE', '/rooms/t-abcd') !== 200, 'nor the whole game');
  ok(await req('PUT', '/rooms/T-ABCD/g', doc) !== 200, 'codes are lower case on the server');
  ok(await req('PUT', '/rooms/t-abcdefghi/g', doc) !== 200, 'and at most 8 letters');
  ok(await req('PUT', '/elsewhere', 1) !== 200, 'nothing outside rooms');
  ok(await req('PUT', '/rooms/t-abcd/g', doc.replace('"rev":1', '"rev":2')) === 200, 'a move rewrites the record');
  const q = await fetch(BASE + '/rooms.json' + NS + '&orderBy="t"&endAt=' + Date.now(), { headers: { Authorization: 'Bearer owner' } });
  ok(q.status === 200, 'the upkeep job can find old games by last-active time (index on t)');

  // ---- accounts: seats, sealed calls, the final result, records ----
  const A = await guest(), B = await guest(), X = await guest();
  ok(!!(A.uid && B.uid && A.token), 'guest accounts can be made (anonymous sign-in)');
  ok(await req('PUT', '/rooms/t-abcd/p/0', A.uid) !== 200, 'nobody takes a seat without an account');
  ok(await req('PUT', '/rooms/t-abcd/p/0', B.uid, A) !== 200, 'a coach can only sit themselves down');
  ok(await req('PUT', '/rooms/t-zzzz/p/0', A.uid, A) !== 200, 'no seat in a game that does not exist');
  ok(await req('PUT', '/rooms/t-abcd/p/2', A.uid, A) !== 200, 'there are two seats');
  ok(await req('PATCH', '/rooms/t-abcd/p', { 0: A.uid, 1: A.uid }, A) !== 200, 'one account cannot take both seats at once');
  ok(await req('PUT', '/rooms/t-abcd/p/0', A.uid, A) === 200, 'the first coach takes seat 0');
  ok(await req('PUT', '/rooms/t-abcd/p/1', A.uid, A) !== 200, 'and cannot take the other seat too');
  ok(await req('PUT', '/rooms/t-abcd/p/0', B.uid, B) !== 200, 'a taken seat stays taken');
  ok(await req('DELETE', '/rooms/t-abcd/p/0', undefined, A) !== 200, 'and cannot be given up');
  ok(await req('PUT', '/rooms/t-abcd/p/1', B.uid, B) === 200, 'the friend takes seat 1');
  ok(await req('GET', '/rooms/t-abcd/p') === 200, 'anyone with the code sees who sits where (account ids only)');
  // once both seats are taken the game is locked to those two coaches (Shuyang, Dec 4 2026)
  const locked = doc.replace('"rev":1', '"rev":3');
  ok(await req('PUT', '/rooms/t-abcd/g', locked) !== 200, 'a started game cannot be changed without an account');
  ok(await req('PUT', '/rooms/t-abcd/g', locked, X) !== 200, 'nor by anyone but its two coaches');
  ok(await req('PUT', '/rooms/t-abcd/t', TS, X) !== 200, 'nor its last-active time');
  ok(await req('PUT', '/rooms/t-abcd/g', locked, A) === 200 && await req('PUT', '/rooms/t-abcd/g', locked, B) === 200, 'both coaches can');
  ok(await req('PUT', '/rooms/t-abcd/t', TS, B) === 200, 'and stamp it');
  // sealed calls
  const callA = { m: '{"pick":{"pid":"hpnr"}}', k: 'aa'.repeat(16) }, callB = { m: '{"call":{"sch":"drop"}}', k: 'bb'.repeat(16) };
  ok(await req('PUT', '/rooms/t-abcd/c/p0/0', callA, B) !== 200, 'nobody calls for the other seat');
  ok(await req('PUT', '/rooms/t-abcd/c/p0/0', callA) !== 200, 'nor without an account');
  ok(await req('PUT', '/rooms/t-abcd/c/zz/0', callA, A) !== 200, 'a call belongs to a real turn');
  ok(await req('PUT', '/rooms/t-abcd/c/p0/0', { ...callA, x: 1 }, A) !== 200, 'a call holds the call and a share, nothing else');
  ok(await req('PUT', '/rooms/t-abcd/c/p0/0', callA, A) === 200, 'a coach writes their call');
  ok(await req('PUT', '/rooms/t-abcd/c/p0/0', callB, A) !== 200, 'and cannot change it');
  ok(await req('DELETE', '/rooms/t-abcd/c/p0/0', undefined, A) !== 200, 'or take it back');
  ok(await req('GET', '/rooms/t-abcd/c/p0/0', undefined, A) === 200, 'the coach can read their own call');
  ok(await req('GET', '/rooms/t-abcd/c/p0/0', undefined, B) !== 200, 'the other coach cannot read it before calling (no peeking)');
  ok(await req('GET', '/rooms/t-abcd/c/p0') !== 200 && await req('GET', '/rooms/t-abcd/c/p0', undefined, X) !== 200, 'nor can anyone else');
  ok(await req('GET', '/rooms/t-abcd', undefined, B) !== 200, 'nor by reading the whole game');
  ok(await req('PUT', '/rooms/t-abcd/c/p0/1', callB, B) === 200, 'the other coach calls');
  ok(await req('GET', '/rooms/t-abcd/c/p0/0', undefined, B) === 200, 'and only now can read the first call');
  ok(await req('GET', '/rooms/t-abcd/c/p0/1', undefined, X) !== 200, 'someone not in the game never can');
  // the final result: each coach claims it, and records need both claims to agree
  const F = { s0: 10, s1: 8, lo: -1, at: TS };
  ok(await req('PUT', '/rooms/t-abcd/f/0', F, X) !== 200, 'someone not in the game cannot claim its result');
  ok(await req('PUT', '/rooms/t-abcd/f/1', F, A) !== 200, 'nor can a coach claim for the other seat');
  ok(await req('PUT', '/rooms/t-abcd/f/0', { ...F, lo: 2 }, A) !== 200, 'a forfeit names a real seat or nobody');
  ok(await req('PUT', '/rooms/t-abcd/f/0', { ...F, x: 1 }, A) !== 200, 'a claim holds nothing else');
  ok(await req('PUT', '/rooms/t-abcd/f/0', F, A) === 200, 'a coach claims the final score');
  ok(await req('PUT', '/rooms/t-abcd/f/0', { ...F, s0: 30 }, A) !== 200, 'once');
  ok(await req('PUT', '/users/' + A.uid + '/g/t-abcd_1', { r: 't-abcd', o: B.uid, a: 10, b: 8, e: 0, at: TS }, A) !== 200, 'no record entry on one claim alone');
  ok(await req('PUT', '/rooms/t-abcd/f/1', F, B) === 200, 'the other coach claims the same score');
  ok(await req('PUT', '/users/' + A.uid + '/g/t-abcd_1', { r: 't-abcd', o: B.uid, a: 30, b: 8, e: 0, at: TS }, A) !== 200, 'a record entry must carry the agreed score');
  ok(await req('PUT', '/users/' + A.uid + '/g/t-abcd_1', { r: 't-abcd', o: X.uid, a: 10, b: 8, e: 0, at: TS }, A) !== 200, 'and the real opponent');
  ok(await req('PUT', '/users/' + A.uid + '/g/t-abcd_1', { r: 't-abcd', o: B.uid, a: 10, b: 8, e: 2, at: TS }, A) !== 200, 'and cannot turn a played game into a forfeit win');
  ok(await req('PUT', '/users/' + A.uid + '/g/t-efgh_1', { r: 't-abcd', o: B.uid, a: 10, b: 8, e: 0, at: TS }, A) !== 200, 'an entry is filed under its own game');
  ok(await req('PUT', '/users/' + A.uid + '/g/t-abcd_1', { r: 't-abcd', o: B.uid, a: 10, b: 8, e: 0, at: TS }, B) !== 200, 'nobody writes into someone else\'s record');
  ok(await req('PUT', '/users/' + A.uid + '/g/t-abcd_1', { r: 't-abcd', o: B.uid, n: 'Bea', a: 10, b: 8, e: 0, at: TS }, A) === 200, 'the winner files the game');
  ok(await req('PUT', '/users/' + A.uid + '/g/t-abcd_1', { r: 't-abcd', o: B.uid, n: 'Bea', a: 10, b: 8, e: 0, at: TS }, A) !== 200, 'once');
  ok(await req('PUT', '/users/' + B.uid + '/g/t-abcd_1', { r: 't-abcd', o: A.uid, a: 10, b: 8, e: 0, at: TS }, B) !== 200, 'the loser cannot flip the score');
  ok(await req('PUT', '/users/' + B.uid + '/g/t-abcd_1', { r: 't-abcd', o: A.uid, a: 8, b: 10, e: 0, at: TS }, B) === 200, 'and files it from their side');
  ok(await req('PUT', '/users/' + B.uid + '/p', { n: 'Bea', t: TS }, B) === 200 && await req('DELETE', '/users/' + B.uid + '/p', undefined, B) !== 200, 'a coach has a name, which can be changed but not removed on its own');
  ok(await req('DELETE', '/users/' + B.uid + '/g/t-abcd_1', undefined, B) !== 200, 'a coach cannot delete a loss from their record');
  ok(await req('PUT', '/users/' + B.uid + '/g', null, B) !== 200 && await req('PATCH', '/users/' + B.uid, { g: null }, B) !== 200, 'nor clear the whole record');
  ok(await req('PUT', '/users/' + X.uid + '/g/t-abcd_1', { r: 't-abcd', o: A.uid, a: 8, b: 10, e: 0, at: TS }, X) !== 200, 'someone not in the game cannot file it');
  // claims that disagree count for nobody; a forfeit
  await req('PUT', '/rooms/t-efgh/g', doc); await req('PUT', '/rooms/t-efgh/p/0', A.uid, A); await req('PUT', '/rooms/t-efgh/p/1', B.uid, B);
  await req('PUT', '/rooms/t-efgh/f/0', { s0: 99, s1: 0, lo: -1, at: TS }, A); await req('PUT', '/rooms/t-efgh/f/1', { s0: 4, s1: 9, lo: 1, at: TS }, B);
  ok(await req('PUT', '/users/' + A.uid + '/g/t-efgh_2', { r: 't-efgh', o: B.uid, a: 99, b: 0, e: 0, at: TS }, A) !== 200, 'a made-up score the other coach does not agree with is filed nowhere');
  await req('PUT', '/rooms/t-ijkl/g', doc); await req('PUT', '/rooms/t-ijkl/p/0', A.uid, A); await req('PUT', '/rooms/t-ijkl/p/1', B.uid, B);
  await req('PUT', '/rooms/t-ijkl/f/0', { s0: 4, s1: 9, lo: 1, at: TS }, A); await req('PUT', '/rooms/t-ijkl/f/1', { s0: 4, s1: 9, lo: 1, at: TS }, B);
  ok(await req('PUT', '/users/' + B.uid + '/g/t-ijkl_3', { r: 't-ijkl', o: A.uid, a: 9, b: 4, e: 0, at: TS }, B) !== 200, 'the coach who forfeited cannot file it as played out');
  ok(await req('PUT', '/users/' + B.uid + '/g/t-ijkl_3', { r: 't-ijkl', o: A.uid, a: 9, b: 4, e: 1, at: TS }, B) === 200, 'they file it as their forfeit');
  ok(await req('PUT', '/users/' + A.uid + '/g/t-ijkl_3', { r: 't-ijkl', o: B.uid, a: 4, b: 9, e: 2, at: TS }, A) === 200, 'the other coach files it as a forfeit win');

  // ---- profiles ----
  ok(await req('PUT', '/users/' + A.uid + '/p', { n: 'Ann', t: TS }, A) === 200, 'a coach sets their name');
  ok(await req('PUT', '/users/' + A.uid + '/p', { n: '', t: TS }, A) !== 200, 'not an empty one');
  ok(await req('PUT', '/users/' + A.uid + '/p', { n: 'x'.repeat(21), t: TS }, A) !== 200, 'nor a long one');
  ok(await req('PUT', '/users/' + A.uid + '/p', { n: 'Ann', t: TS, email: 'a@b.c' }, A) !== 200, 'and nothing else goes in the profile');
  ok(await req('PUT', '/users/' + A.uid + '/p', { n: 'Ann', t: TS }, B) !== 200, 'nobody renames someone else');
  ok(await req('GET', '/users/' + A.uid + '/p', undefined, B) === 200, 'other signed-in coaches can read the name');
  ok(await req('GET', '/users/' + A.uid + '/p') !== 200, 'nobody signed out can');
  ok(await req('GET', '/users/' + A.uid + '/g', undefined, B) !== 200, 'nor can anyone else read a coach\'s games');
  ok(await req('GET', '/users/' + A.uid + '/g', undefined, A) === 200, 'the coach can read their own record');
  ok(await req('GET', '/users', undefined, A) !== 200, 'nobody can list every coach');
  ok(await req('PUT', '/users/' + A.uid + '/zz', 1, A) !== 200, 'nothing else under an account');
  ok(await req('DELETE', '/users/' + A.uid, undefined, B) !== 200, 'nobody else can delete an account\'s data');
  ok(await req('DELETE', '/users/' + A.uid, undefined, A) === 200, 'the coach can delete all of it (account deletion)');
  ok((await val('/users/' + A.uid)) === null, 'and it is gone');
  ok((await val('/users/' + B.uid + '/g/t-abcd_1')) !== null, 'the other coach keeps the game in their record');
  console.log(fails ? fails + ' failed' : 'all database rules checks passed'); process.exit(fails ? 1 : 0);
})().catch((e) => { console.error('Are the emulators running? ' + e.message); process.exit(1); });
