// The friend-game database rules (database.rules.json), tried against the Firebase Realtime Database emulator.
// Start the emulator first, from a folder with a firebase.json that points "database.rules" at this repo's file:
//   npx firebase-tools emulators:start --only database --project sideline-ba3b3
// then: node tests/dbrules.js   (DB_EMU=host:port if it is not on 127.0.0.1:9000)
const BASE = 'http://' + (process.env.DB_EMU || '127.0.0.1:9000'), NS = '?ns=sideline-ba3b3';
let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
async function req(method, path, body, admin) {
  const r = await fetch(BASE + path + '.json' + NS, { method, headers: admin ? { Authorization: 'Bearer owner' } : {}, body: body === undefined ? undefined : JSON.stringify(body) });
  return r.status;
}
const doc = JSON.stringify({ v: 3, rev: 1, G: {}, pend: [null, null], rep: null }), TS = { '.sv': 'timestamp' };
(async () => {
  await req('PUT', '/rules', undefined).catch(() => {}); // wake it
  await fetch(BASE + '/.settings/rules.json' + NS, { method: 'PUT', headers: { Authorization: 'Bearer owner' }, body: require('fs').readFileSync(require('path').join(__dirname, '..', 'database.rules.json')) });
  await req('DELETE', '/rooms', undefined, true);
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
  ok(await req('DELETE', '/rooms/t-abcd') !== 200, 'nor the whole game');
  ok(await req('PUT', '/rooms/T-ABCD/g', doc) !== 200, 'codes are lower case on the server');
  ok(await req('PUT', '/rooms/t-abcdefghi/g', doc) !== 200, 'and at most 8 letters');
  ok(await req('PUT', '/elsewhere', 1) !== 200, 'nothing outside rooms');
  ok(await req('PUT', '/rooms/t-abcd/g', doc.replace('"rev":1', '"rev":2')) === 200, 'a move rewrites the record');
  const q = await fetch(BASE + '/rooms.json' + NS + '&orderBy="t"&endAt=' + Date.now(), { headers: { Authorization: 'Bearer owner' } });
  ok(q.status === 200, 'the upkeep job can find old games by last-active time (index on t)');
  console.log(fails ? fails + ' failed' : 'all database rules checks passed'); process.exit(fails ? 1 : 0);
})().catch((e) => { console.error('Is the emulator running? ' + e.message); process.exit(1); });
