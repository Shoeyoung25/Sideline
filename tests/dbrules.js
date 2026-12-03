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

  // ---- accounts: seats, the final result, records ----
  const A = await guest(), B = await guest(), X = await guest();
  ok(!!(A.uid && B.uid && A.token), 'guest accounts can be made (anonymous sign-in)');
  ok(await req('PUT', '/rooms/t-abcd/p/0', A.uid) !== 200, 'nobody takes a seat without an account');
  ok(await req('PUT', '/rooms/t-abcd/p/0', B.uid, A) !== 200, 'a coach can only sit themselves down');
  ok(await req('PUT', '/rooms/t-zzzz/p/0', A.uid, A) !== 200, 'no seat in a game that does not exist');
  ok(await req('PUT', '/rooms/t-abcd/p/2', A.uid, A) !== 200, 'there are two seats');
  ok(await req('PUT', '/rooms/t-abcd/p/0', A.uid, A) === 200, 'the first coach takes seat 0');
  ok(await req('PUT', '/rooms/t-abcd/p/1', A.uid, A) !== 200, 'and cannot take the other seat too');
  ok(await req('PUT', '/rooms/t-abcd/p/0', B.uid, B) !== 200, 'a taken seat stays taken');
  ok(await req('DELETE', '/rooms/t-abcd/p/0', undefined, A) !== 200, 'and cannot be given up');
  ok(await req('PUT', '/rooms/t-abcd/p/1', B.uid, B) === 200, 'the friend takes seat 1');
  ok(await req('PUT', '/users/' + A.uid + '/g/t-abcd', { o: B.uid, a: 10, b: 8, e: 0, at: 1 }, A) !== 200, 'no record entry before the final result exists');
  ok(await req('PUT', '/rooms/t-abcd/f', { s0: 10, s1: 8, by: -1, at: TS }, X) !== 200, 'someone not in the game cannot write its result');
  ok(await req('PUT', '/rooms/t-abcd/f', { s0: 10, s1: 8, by: 2, at: TS }, A) !== 200, 'the result names a real seat or nobody');
  ok(await req('PUT', '/rooms/t-abcd/f', { s0: 10, s1: 8, by: -1, at: TS, x: 1 }, A) !== 200, 'and holds nothing else');
  ok(await req('PUT', '/rooms/t-abcd/f', { s0: 10, s1: 8, by: -1, at: TS }, A) === 200, 'a seated coach writes the final result');
  ok(await req('PUT', '/rooms/t-abcd/f', { s0: 0, s1: 30, by: -1, at: TS }, B) !== 200, 'once: the other coach cannot rewrite it');
  ok(await req('PUT', '/rooms/t-abcd/f/s1', 30, B) !== 200, 'not even one number of it');
  const f = await val('/rooms/t-abcd/f');
  ok(await req('PUT', '/users/' + A.uid + '/g/t-abcd', { o: B.uid, a: 30, b: 8, e: 0, at: f.at }, A) !== 200, 'a record entry must carry the real score');
  ok(await req('PUT', '/users/' + A.uid + '/g/t-abcd', { o: X.uid, a: 10, b: 8, e: 0, at: f.at }, A) !== 200, 'and the real opponent');
  ok(await req('PUT', '/users/' + A.uid + '/g/t-abcd', { o: B.uid, a: 10, b: 8, e: 2, at: f.at }, A) !== 200, 'and cannot turn a played game into a forfeit');
  ok(await req('PUT', '/users/' + A.uid + '/g/t-abcd', { o: B.uid, a: 10, b: 8, e: 0, at: f.at }, B) !== 200, 'nobody writes into someone else\'s record');
  ok(await req('PUT', '/users/' + A.uid + '/g/t-abcd', { o: B.uid, n: 'Bea', a: 10, b: 8, e: 0, at: f.at }, A) === 200, 'the winner files the game');
  ok(await req('PUT', '/users/' + A.uid + '/g/t-abcd', { o: B.uid, n: 'Bea', a: 10, b: 8, e: 0, at: f.at }, A) !== 200, 'once');
  ok(await req('PUT', '/users/' + B.uid + '/g/t-abcd', { o: A.uid, a: 10, b: 8, e: 0, at: f.at }, B) !== 200, 'the loser cannot flip the score');
  ok(await req('PUT', '/users/' + B.uid + '/g/t-abcd', { o: A.uid, a: 8, b: 10, e: 0, at: f.at }, B) === 200, 'and files it from their side');
  ok(await req('PUT', '/users/' + X.uid + '/g/t-abcd', { o: A.uid, a: 8, b: 10, e: 0, at: f.at }, X) !== 200, 'someone not in the game cannot file it');
  // a forfeit: game t-efgh, seat 1 ends it
  await req('PUT', '/rooms/t-efgh/g', doc); await req('PUT', '/rooms/t-efgh/p/0', A.uid, A); await req('PUT', '/rooms/t-efgh/p/1', B.uid, B);
  ok(await req('PUT', '/rooms/t-efgh/f', { s0: 4, s1: 9, by: 1, at: TS }, B) === 200, 'ending a game early writes who ended it');
  const f2 = await val('/rooms/t-efgh/f');
  ok(await req('PUT', '/users/' + B.uid + '/g/t-efgh', { o: A.uid, a: 9, b: 4, e: 0, at: f2.at }, B) !== 200, 'the coach who ended it cannot file it as played out');
  ok(await req('PUT', '/users/' + B.uid + '/g/t-efgh', { o: A.uid, a: 9, b: 4, e: 1, at: f2.at }, B) === 200, 'they file it as ended by them (a forfeit)');
  ok(await req('PUT', '/users/' + A.uid + '/g/t-efgh', { o: B.uid, a: 4, b: 9, e: 2, at: f2.at }, A) === 200, 'the other coach files it as ended by them');

  // ---- profiles and private things ----
  ok(await req('PUT', '/users/' + A.uid + '/p', { n: 'Ann', t: TS }, A) === 200, 'a coach sets their name');
  ok(await req('PUT', '/users/' + A.uid + '/p', { n: '', t: TS }, A) !== 200, 'not an empty one');
  ok(await req('PUT', '/users/' + A.uid + '/p', { n: 'x'.repeat(21), t: TS }, A) !== 200, 'nor a long one');
  ok(await req('PUT', '/users/' + A.uid + '/p', { n: 'Ann', t: TS, email: 'a@b.c' }, A) !== 200, 'and nothing else goes in the profile');
  ok(await req('GET', '/users/' + A.uid + '/p', undefined, B) === 200, 'other signed-in coaches can read the name');
  ok(await req('GET', '/users/' + A.uid + '/p') !== 200, 'nobody signed out can');
  ok(await req('GET', '/users/' + A.uid + '/g', undefined, B) !== 200, 'nor can anyone else read a coach\'s games');
  ok(await req('GET', '/users/' + A.uid + '/g', undefined, A) === 200, 'the coach can read their own record');
  ok(await req('GET', '/users', undefined, A) !== 200, 'nobody can list every coach');
  const sec = { st: 'p3', seat: 0, salt: 'ab'.repeat(16), ms: '{"pick":1}' };
  ok(await req('PUT', '/users/' + A.uid + '/k/t-abcd', sec, A) === 200, 'a coach keeps a sealed call\'s secret');
  ok(await req('GET', '/users/' + A.uid + '/k/t-abcd', undefined, B) !== 200, 'which the other coach cannot read');
  ok(await req('GET', '/users/' + A.uid + '/k/t-abcd', undefined, A) === 200, 'but the owner can, from any phone');
  ok(await req('PUT', '/users/' + A.uid + '/k/t-abcd', { ...sec, seat: 3 }, A) !== 200, 'a secret names a real seat');
  ok(await req('PUT', '/users/' + A.uid + '/zz', 1, A) !== 200, 'nothing else under an account');
  ok(await req('DELETE', '/users/' + A.uid, undefined, B) !== 200, 'nobody else can delete an account\'s data');
  ok(await req('DELETE', '/users/' + A.uid, undefined, A) === 200, 'the coach can delete all of it (account deletion)');
  ok((await val('/users/' + A.uid)) === null, 'and it is gone');
  ok((await val('/users/' + B.uid + '/g/t-abcd')) !== null, 'the other coach keeps the game in their record');
  console.log(fails ? fails + ' failed' : 'all database rules checks passed'); process.exit(fails ? 1 : 0);
})().catch((e) => { console.error('Are the emulators running? ' + e.message); process.exit(1); });
