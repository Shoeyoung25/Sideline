// Accounts, sealed calls and friend records end to end (Try V2): two phones play a whole friend game on the real
// Firebase libraries against the local Firebase emulators, then their records are checked. Needs the emulators:
//   npx firebase-tools emulators:start --only database,auth --project sideline-ba3b3   (see tests/dbrules.js)
//   node -r ./tests/serve.js tests/online-e2e.js [shots folder]
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const DB = process.env.DB_EMU || '127.0.0.1:9000', AUTH = process.env.AUTH_EMU || '127.0.0.1:9099', OUT = process.argv[2] || path.join(__dirname, '..', '.shots', 'online');
fs.mkdirSync(OUT, { recursive: true });
let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
const NSS = ['sideline-ba3b3', 'sideline-ba3b3-default-rtdb']; // the rules' project, and the namespace the app's database address maps to
const admin = (p, ns) => fetch('http://' + DB + p + '.json?ns=' + (ns || NSS[1]), { headers: { Authorization: 'Bearer owner' } }).then((r) => r.json());

(async () => {
  for (const ns of NSS) {
    await fetch('http://' + DB + '/.settings/rules.json?ns=' + ns, { method: 'PUT', headers: { Authorization: 'Bearer owner' }, body: fs.readFileSync(path.join(__dirname, '..', 'database.rules.json')) });
    await fetch('http://' + DB + '/.json?ns=' + ns, { method: 'DELETE', headers: { Authorization: 'Bearer owner' } });
  }
  await fetch('http://' + AUTH + '/emulator/v1/projects/sideline-ba3b3/accounts', { method: 'DELETE' });
  const b = await chromium.launch({ args: ['--disable-features=LocalNetworkAccessChecks,PrivateNetworkAccessChecks,BlockInsecurePrivateNetworkRequests'] }), errs = []; // the page is served as localhost:8765 and the emulators sit on 127.0.0.1
  async function phone(name) {
    const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, reducedMotion: 'reduce' }), pg = await ctx.newPage();
    await ctx.addInitScript(({ db, auth }) => { window.SL_EMU = { db, auth: 'http://' + auth }; try { localStorage.setItem('sl2.v2', 'true'); localStorage.setItem('sl2.learn', '{"all":1}'); } catch (e) { /* first load */ } }, { db: DB, auth: AUTH });
    pg.on('pageerror', (e) => errs.push(name + ': ' + String(e)));
    await pg.route(/fonts\.googleapis\.com|gstatic\.com/, (r) => r.abort());
    await pg.goto('http://localhost:8765/index.html?v2=1'); await pg.waitForFunction('window.__sl'); return pg;
  }
  const A = await phone('A'), B = await phone('B');
  const wait = (ms) => A.waitForTimeout(ms), V = (pg) => pg.evaluate('__sl.state().V');
  const until = async (fn, ms = 8000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await fn()) return true; await wait(100); } return false; };

  // ---- the guest account appears on its own ----
  await A.evaluate('__sl.go("friend")');
  ok(await until(async () => (await A.locator('.recstrip').count()) === 1 && /No friend games yet/.test(await A.locator('.recstrip').textContent()) && await A.evaluate(() => !!(window.firebase.auth && window.firebase.auth().currentUser))), 'the friend screen shows Your record (a guest account was made silently)');
  await A.screenshot({ path: OUT + '/friend_record_strip.png' });
  const users = await admin('/users');
  ok(users && Object.keys(users).length === 1 && Object.values(users)[0].p && /^Coach \d{3}$/.test(Object.values(users)[0].p.n), 'one guest account on the server, with only a coach name');

  // ---- a dealt 5-possession game, sealed ----
  await A.getByRole('button', { name: '5', exact: true }).click(); await A.getByRole('button', { name: 'Deal the teams' }).click();
  await A.getByRole('button', { name: 'Start a game and get a code' }).click();
  ok(await until(async () => (await V(A)) === 'lobby' && (await A.evaluate('__sl.state().code')).length === 4), 'game created');
  const code = await A.evaluate('__sl.state().code'), room = 't-' + code.toLowerCase();
  await B.evaluate((c) => __sl.open(c, false), code);
  ok(await until(async () => (await V(A)) === 'teams' && (await V(B)) === 'teams'), 'both coaches see the teams');
  const doc0 = JSON.parse(await admin('/rooms/' + room + '/g'));
  ok(doc0.v === 4, 'a V2 game is a sealed game (record version 4)');
  ok(await until(async () => { const p = await admin('/rooms/' + room + '/p'); return p && p[0] && p[1] && p[0] !== p[1]; }), 'each coach took their own seat');
  await A.locator('.foot .btn.go').click(); await B.locator('.foot .btn.go').click(); await wait(300);

  let peekChecked = false, sawOpening = false;
  async function step(pg) {
    const v = await V(pg);
    if (v === 'teams' || v === 'reveal') { await pg.locator('.foot .btn.go').click(); return 1; }
    if (v === 'watch') { await pg.evaluate('try { __sl.skip() } catch (e) { /* replay not drawn yet */ }'); await pg.waitForTimeout(40); await pg.evaluate('__sl.next()'); return 1; }
    const st = await pg.evaluate('__sl.state()');
    if ((v === 'off' || v === 'def') && !(st.pend && st.pend[st.ME]) && !st.busy) {
      if (v === 'off') await pg.evaluate('__sl.run()'); else await pg.evaluate(() => { const b = Array.from(document.querySelectorAll('button')).find((x) => x.textContent === 'Set it'); if (b) b.click(); });
      await until(async () => { const x = await pg.evaluate('__sl.state()'); return x.V !== v || !!(x.pend && x.pend[x.ME]); }, 4000); return 2;
    }
    return 0;
  }
  // A always calls first, then we look at the shared record before B calls
  for (let i = 0; i < 400; i++) {
    if ((await V(A)) === 'final' && (await V(B)) === 'final') break;
    const r = await step(A);
    if (r === 2) {
      await until(async () => { const d = JSON.parse(await admin('/rooms/' + room + '/g')); return !!d.pend[await A.evaluate('__sl.state().ME')]; }, 4000);
      const d = JSON.parse(await admin('/rooms/' + room + '/g')), me = await A.evaluate('__sl.state().ME'), raw = JSON.stringify(d.pend);
      if (!peekChecked) { ok(d.pend[me] && typeof d.pend[me].c === 'string' && Object.keys(d.pend[me]).length === 1, 'the first call is only a seal in the shared record'); ok(!/pick|call|sch|play/.test(raw), 'nothing of the call can be read there: ' + raw.slice(0, 90)); peekChecked = true; }
      const k = await A.evaluate((c) => localStorage.getItem('sl2.sec.' + c), code);
      if (!sawOpening) ok(!!k, 'the secret stays on the calling phone');
      // B now calls; A's app should open the seal by itself and the possession plays
      for (let j = 0; j < 20 && (await step(B)) !== 2; j++) await wait(80);
      sawOpening = sawOpening || await until(async () => { const x = JSON.parse(await admin('/rooms/' + room + '/g')); return !x.pend[0] && !x.pend[1] && !!x.rep; }, 6000);
    }
    await step(B); await wait(60);
  }
  ok(sawOpening, 'the first coach\'s app opened its seal on its own and the possessions played');
  ok((await V(A)) === 'final' && (await V(B)) === 'final', 'the game reached the final for both');
  const docF = JSON.parse(await admin('/rooms/' + room + '/g'));
  ok(docF.G.hist.length >= 10 && !docF.recalls, 'all ' + docF.G.hist.length + ' trips played, with no call made twice');
  await A.screenshot({ path: OUT + '/final_A.png' });

  // ---- the record ----
  ok(await until(async () => { const f = await admin('/rooms/' + room + '/f'); return f && f.s0 === docF.G.score[0] && f.s1 === docF.G.score[1] && f.by === -1; }), 'one final result on the server, matching the game: ' + docF.G.score.join('-'));
  const seats = await admin('/rooms/' + room + '/p');
  ok(await until(async () => !!(await admin('/users/' + seats[0] + '/g/' + room)) && !!(await admin('/users/' + seats[1] + '/g/' + room))), 'both coaches filed it into their record');
  const eA = await admin('/users/' + seats[0] + '/g/' + room);
  ok(eA.a === docF.G.score[0] && eA.b === docF.G.score[1] && eA.o === seats[1] && /^Coach/.test(eA.n || ''), 'from A\'s side: right score, right opponent, their coach name');
  ok(!(await admin('/users/' + seats[0] + '/k/' + room)), 'the private saved call is cleared at the end');
  await A.evaluate('__sl.go("record")');
  const sA = docF.G.score[0], sB = docF.G.score[1], want = sA > sB ? 'Won' : sA < sB ? 'Lost' : 'Tied';
  ok(await until(async () => (await A.locator('.bigsb').count()) === 1), 'Your record shows the game');
  const txt = await A.locator('#screen').textContent();
  ok(txt.includes(want + ' the last one') && txt.includes('Against each friend') && /1-0|0-1|0-0-1/.test(txt), 'overall, streak and the head-to-head line: ' + want);
  await A.screenshot({ path: OUT + '/record_A.png' });

  // ---- a sealed call whose secret is lost: the coach makes it again, in the open, and the record says so ----
  await A.evaluate('__sl.go("friend")'); await A.getByRole('button', { name: 'Deal the teams' }).click(); await A.getByRole('button', { name: 'Start a game and get a code' }).click();
  await until(async () => (await V(A)) === 'lobby' && (await A.evaluate('__sl.state().code')).length === 4 && (await A.evaluate('__sl.state().code')) !== code);
  const code2 = await A.evaluate('__sl.state().code'), room2 = 't-' + code2.toLowerCase();
  await B.evaluate((c) => __sl.open(c, false), code2);
  await until(async () => (await V(A)) === 'teams' && (await V(B)) === 'teams'); await A.locator('.foot .btn.go').click(); await B.locator('.foot .btn.go').click(); await wait(300);
  for (let j = 0; j < 20 && (await step(A)) !== 2; j++) await wait(80);
  const meA = await A.evaluate('__sl.state().ME'), uidA = (await admin('/rooms/' + room2 + '/p'))[meA];
  ok(await until(async () => !!(await admin('/users/' + uidA + '/k/' + room2))), 'the sealed call has its private copy on the server');
  await A.evaluate((c) => localStorage.removeItem('sl2.sec.' + c), code2);
  await fetch('http://' + DB + '/users/' + uidA + '/k/' + room2 + '.json?ns=' + NSS[1], { method: 'DELETE', headers: { Authorization: 'Bearer owner' } });
  for (let j = 0; j < 20 && (await step(B)) !== 2; j++) await wait(80);
  ok(await until(async () => /not saved on this phone/.test(await A.locator('#overlay').textContent())), 'a lost call: the coach is told and asked to make it again');
  await A.screenshot({ path: OUT + '/recall.png' }); await A.getByRole('button', { name: 'OK' }).click(); await wait(200);
  for (let j = 0; j < 20 && (await step(A)) !== 2; j++) await wait(80);
  ok(await until(async () => { const x = JSON.parse(await admin('/rooms/' + room2 + '/g')); return x.recalls === 1 && !!x.rep && !x.pend[0] && !x.pend[1]; }), 'the possession plays, and the shared record notes the call was made again');

  // ---- coach name ----
  await A.evaluate('__sl.go("record")'); await until(async () => (await A.locator('input.txt.name').count()) === 1);
  await A.locator('input.txt.name').fill('Pat Riley Jr'); await A.getByRole('button', { name: 'Save' }).click();
  ok(await until(async () => ((await admin('/users/' + seats[0] + '/p')) || {}).n === 'Pat Riley Jr'), 'a coach can rename themselves');

  // ---- delete the account ----
  await A.getByRole('button', { name: 'Delete account' }).click(); await wait(150); await A.screenshot({ path: OUT + '/delete_confirm.png' });
  await A.getByRole('button', { name: 'Delete', exact: true }).click();
  ok(await until(async () => (await A.locator('h2', { hasText: 'Account deleted' }).count()) === 1), 'Delete account confirms it is done');
  ok(!(await admin('/users/' + seats[0])), 'everything the account kept on the server is gone');
  ok(!!(await admin('/users/' + seats[1] + '/g/' + room)), 'the friend keeps the game in their record');
  const left = await (await fetch('http://' + AUTH + '/identitytoolkit.googleapis.com/v1/projects/sideline-ba3b3/accounts:query', { method: 'POST', headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' }, body: '{}' })).json();
  ok((left.userInfo || []).every((u) => u.localId !== seats[0]), 'and the sign-in itself is deleted');

  ok(!errs.length, errs.length ? 'page errors: ' + errs.join(' | ') : 'no page errors');
  await b.close();
  console.log(fails ? fails + ' failed' : 'all online end-to-end checks passed'); process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
