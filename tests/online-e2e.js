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
    pg.on('pageerror', (e) => errs.push(name + ': ' + String(e) + ' ' + String(e.stack || '').split('\n').slice(1, 4).join(' <')));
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
  ok(await until(async () => { const users = await admin('/users'); return users && Object.keys(users).length === 1 && Object.values(users)[0].p && /^Coach \d{3}$/.test(Object.values(users)[0].p.n); }), 'one guest account on the server, with only a coach name (written just after sign-in)');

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

  let peekChecked = false, played = 0, awayChecked = false;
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
  const tokenOf = (pg) => pg.evaluate(() => window.firebase.auth().currentUser.getIdToken());
  const asCoach = async (pg, p) => (await fetch('http://' + DB + p + '.json?ns=' + NSS[1] + '&auth=' + (await tokenOf(pg)))).status;
  // A always calls first; we look at the shared record and try to peek before B calls
  for (let i = 0; i < 400; i++) {
    if ((await V(A)) === 'final' && (await V(B)) === 'final') break;
    const r = await step(A);
    if (r === 2) {
      const me = await A.evaluate('__sl.state().ME');
      await until(async () => { const d = JSON.parse(await admin('/rooms/' + room + '/g')); return !!d.pend[me]; }, 5000);
      const d = JSON.parse(await admin('/rooms/' + room + '/g')), raw = JSON.stringify(d.pend), stage = (d.G.phase === 'auction' ? 'a' + d.G.auc.round : 'p' + d.G.pos);
      if (!peekChecked) {
        ok(d.pend[me] && typeof d.pend[me].h === 'string' && Object.keys(d.pend[me]).length === 1, 'the first call is only a seal in the shared record');
        ok(!/pick|call|sch|play/.test(raw), 'nothing of the call can be read there: ' + raw.slice(0, 90));
        ok(!!(await admin('/rooms/' + room + '/c/' + stage + '/' + me)), 'the call itself is kept with the game');
        ok(await asCoach(B, '/rooms/' + room + '/c/' + stage + '/' + me) === 401, 'and the other coach\'s app cannot read it before calling');
        peekChecked = true;
      }
      // once: A leaves the game after calling, so only B's app is there to play it
      const away = !awayChecked; if (away) { await A.evaluate("document.querySelector('#hud .back') && document.querySelector('#hud .back').click()"); await wait(200); }
      for (let j = 0; j < 20 && (await step(B)) !== 2; j++) await wait(80);
      const did = await until(async () => { const x = JSON.parse(await admin('/rooms/' + room + '/g')); return !x.pend[0] && !x.pend[1] && (x.G.phase === 'auction' || !!x.rep); }, 6000);
      if (did) played++;
      if (away) { ok(did, 'the second call plays the possession at once, with the first coach away'); awayChecked = true; await A.evaluate((c) => __sl.open(c, false), code); await wait(600); }
    }
    await step(B); await wait(60);
  }
  ok((await V(A)) === 'final' && (await V(B)) === 'final', 'the game reached the final for both');
  const docF = JSON.parse(await admin('/rooms/' + room + '/g'));
  ok(docF.G.hist.length >= 10, 'all ' + docF.G.hist.length + ' trips played');
  await A.screenshot({ path: OUT + '/final_A.png' });

  // ---- the record ----
  const seats = await admin('/rooms/' + room + '/p'), key = room + '_' + docF.G.seed;
  ok(await until(async () => { const f = await admin('/rooms/' + room + '/f'); return f && f[0] && f[1] && f[0].s0 === docF.G.score[0] && f[1].s1 === docF.G.score[1] && f[0].lo === -1; }), 'both coaches claimed the same final score: ' + docF.G.score.join('-'));
  await A.evaluate('__sl.go("record")'); await B.evaluate('__sl.go("record")'); // the second claim may come after the first coach's filing: loading the record files it
  ok(await until(async () => !!(await admin('/users/' + seats[0] + '/g/' + key)) && !!(await admin('/users/' + seats[1] + '/g/' + key))), 'both coaches filed it into their record');
  const eA = await admin('/users/' + seats[0] + '/g/' + key);
  ok(eA.a === docF.G.score[0] && eA.b === docF.G.score[1] && eA.o === seats[1] && /^Coach/.test(eA.n || ''), 'from A\'s side: right score, right opponent, their coach name');
  await A.evaluate('__sl.go("friend")'); await wait(300); await A.evaluate('__sl.go("record")');
  const sA = docF.G.score[0], sB = docF.G.score[1], want = sA > sB ? 'Won' : sA < sB ? 'Lost' : 'Tied';
  ok(await until(async () => (await A.locator('.bigsb').count()) === 1), 'Your record shows the game');
  const txt = await A.locator('#screen').textContent();
  ok(txt.includes(want + ' the last one') && txt.includes('Against each friend') && /1-0|0-1|0-0-1/.test(txt), 'overall, streak and the head-to-head line: ' + want);
  await A.screenshot({ path: OUT + '/record_A.png' });

  // ---- a sealed auction round: both bids go in sealed and the round resolves ----
  await A.evaluate('__sl.go("friend")'); await wait(200); await A.getByRole('button', { name: 'Auction' }).click(); await A.getByRole('button', { name: 'Start a game and get a code' }).click();
  await until(async () => (await V(A)) === 'lobby' && (await A.evaluate('__sl.state().code')) !== code);
  const code3 = await A.evaluate('__sl.state().code'), room3 = 't-' + code3.toLowerCase();
  await B.evaluate((c) => __sl.open(c, false), code3);
  ok(await until(async () => (await V(A)) === 'auction' && (await V(B)) === 'auction'), 'a sealed auction game opens the auction for both');
  await A.evaluate('__sl.lock()'); await until(async () => !!JSON.parse(await admin('/rooms/' + room3 + '/g')).pend[0]);
  const ga = JSON.parse(await admin('/rooms/' + room3 + '/g'));
  ok(ga.v === 4 && ga.pend[0] && typeof ga.pend[0].h === 'string' && !ga.pend[0].b, 'the first bids are only a seal');
  await B.evaluate('__sl.lock()');
  ok(await until(async () => { const x = JSON.parse(await admin('/rooms/' + room3 + '/g')); return x.G.auc.round === 2 && !x.pend[0] && !x.pend[1]; }), 'the second bids resolve the round at once');
  ok(await until(async () => ['reveal', 'auction'].includes(await V(A)) && ['reveal', 'auction'].includes(await V(B))), 'both coaches move on to the bids reveal');

  // ---- coach name ----
  await A.evaluate('__sl.go("record")'); await until(async () => (await A.locator('input.txt.name').count()) === 1);
  await A.locator('input.txt.name').fill('Pat Riley Jr'); await A.getByRole('button', { name: 'Save' }).click();
  ok(await until(async () => ((await admin('/users/' + seats[0] + '/p')) || {}).n === 'Pat Riley Jr'), 'a coach can rename themselves');

  // ---- delete the account ----
  await A.getByRole('button', { name: 'Delete account' }).click(); await wait(150); await A.screenshot({ path: OUT + '/delete_confirm.png' });
  await A.getByRole('button', { name: 'Delete', exact: true }).click();
  ok(await until(async () => (await A.locator('h2', { hasText: 'Account deleted' }).count()) === 1), 'Delete account confirms it is done');
  ok(!(await admin('/users/' + seats[0])), 'everything the account kept on the server is gone');
  ok(!!(await admin('/users/' + seats[1] + '/g/' + key)), 'the friend keeps the game in their record');
  const left = await (await fetch('http://' + AUTH + '/identitytoolkit.googleapis.com/v1/projects/sideline-ba3b3/accounts:query', { method: 'POST', headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' }, body: '{}' })).json();
  ok((left.userInfo || []).every((u) => u.localId !== seats[0]), 'and the sign-in itself is deleted');

  ok(!errs.length, errs.length ? 'page errors: ' + errs.join(' | ') : 'no page errors');
  await b.close();
  console.log(fails ? fails + ' failed' : 'all online end-to-end checks passed'); process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
