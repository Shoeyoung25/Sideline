// Friend games at the edges, on three phones against the local Firebase emulators (as tests/online-e2e.js):
// a game cancelled in the lobby, a third person with the code, a call made with no signal.
//   node -r ./tests/serve.js tests/friend-edge-e2e.js
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const DB = process.env.DB_EMU || '127.0.0.1:9000', AUTH = process.env.AUTH_EMU || '127.0.0.1:9099';
let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
const NSS = ['sideline-ba3b3', 'sideline-ba3b3-default-rtdb'];
const admin = (p) => fetch('http://' + DB + p + '.json?ns=' + NSS[1], { headers: { Authorization: 'Bearer owner' } }).then((r) => r.json());

(async () => {
  for (const ns of NSS) {
    await fetch('http://' + DB + '/.settings/rules.json?ns=' + ns, { method: 'PUT', headers: { Authorization: 'Bearer owner' }, body: fs.readFileSync(path.join(__dirname, '..', 'database.rules.json')) });
    await fetch('http://' + DB + '/.json?ns=' + ns, { method: 'DELETE', headers: { Authorization: 'Bearer owner' } });
  }
  await fetch('http://' + AUTH + '/emulator/v1/projects/sideline-ba3b3/accounts', { method: 'DELETE' });
  const b = await chromium.launch({ args: ['--disable-features=LocalNetworkAccessChecks,PrivateNetworkAccessChecks,BlockInsecurePrivateNetworkRequests'] }), errs = [];
  async function phone(name) {
    const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, reducedMotion: 'reduce' }), pg = await ctx.newPage();
    await ctx.addInitScript(({ db, auth }) => { window.SL_EMU = { db, auth: 'http://' + auth }; try { localStorage.setItem('sl2.learn', '{"all":1}'); } catch (e) { /* first load */ } }, { db: DB, auth: AUTH });
    pg.on('pageerror', (e) => errs.push(name + ': ' + String(e)));
    await pg.route(/fonts\.googleapis\.com|gstatic\.com/, (r) => r.abort());
    await pg.goto('http://localhost:8765/index.html'); await pg.waitForFunction('window.__sl'); return pg;
  }
  const A = await phone('A'), B = await phone('B'), C = await phone('C');
  const wait = (ms) => A.waitForTimeout(ms), V = (pg) => pg.evaluate('__sl.state().V');
  const until = async (fn, ms = 8000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await fn()) return true; await wait(100); } return false; };
  const click = (pg, name) => pg.evaluate((n) => { const x = Array.from(document.querySelectorAll('button')).find((e) => e.textContent.trim() === n && !e.disabled); if (x) x.click(); return !!x; }, name);
  const banner = (pg) => pg.evaluate(() => (document.querySelector('#screen .banner') || {}).textContent || '');
  const make = async () => {
    const old = await A.evaluate('__sl.state().code'); await A.evaluate('__sl.go("friend")'); await wait(200); await A.evaluate('__sl.create(5, "deal", "pos")');
    await until(async () => (await V(A)) === 'lobby' && (await A.evaluate('__sl.state().code')).length === 4 && (await A.evaluate('__sl.state().code')) !== old);
    return A.evaluate('__sl.state().code');
  };

  // ---- cancelled in the lobby: nothing to show and nothing to file ----
  let code = await make();
  await click(A, 'Cancel'); await wait(200); await click(A, 'Cancel it');
  ok(await until(async () => (await V(A)) === 'friend'), 'the coach who cancels goes back to the friend screen, not a final score');
  ok(!(await A.evaluate(() => localStorage.getItem('sl2.log') || '')).includes('"res"'), 'and the cancelled game is not filed as a finished game');
  await B.evaluate((c) => __sl.open(c, false), code);
  ok(await until(async () => (await V(B)) === 'friend' && /was cancelled/.test(await banner(B))), 'a coach opening a cancelled game is told it was cancelled');
  ok(!(await B.evaluate(() => localStorage.getItem('sl2.log') || '')).includes('"res"') && !(await B.evaluate(() => localStorage.getItem('sl2.turns') || '')).includes(code), 'and it is neither filed nor kept in their games');

  // ---- a third person with the code ----
  code = await make();
  await B.evaluate((c) => __sl.open(c, false), code);
  ok(await until(async () => (await V(A)) === 'teams' && (await V(B)) === 'teams'), 'B joins');
  await C.evaluate((c) => __sl.open(c, false), code);
  ok(await until(async () => (await V(C)) === 'friend' && /already has two coaches/.test(await banner(C))), 'a third person with the code is told the game has two coaches');
  ok(!(await C.evaluate(() => localStorage.getItem('sl2.turns') || '')).includes(code), 'and the game is not added to their games');

  // ---- a call with no signal: a note says so, and the call goes in once back online ----
  await A.locator('.foot .btn.go').click(); await B.locator('.foot .btn.go').click();
  ok(await until(async () => ['off', 'def'].includes(await V(A)) && ['off', 'def'].includes(await V(B))), 'tip-off');
  const D = (await V(A)) === 'def' ? A : B, O = D === A ? B : A, me = await D.evaluate('__sl.state().ME'), room = 't-' + code.toLowerCase();
  await D.context().setOffline(true); await wait(300); await click(D, 'Set it');
  ok(await until(async () => /No connection/.test(await D.evaluate(() => (document.querySelector('#netnote') || {}).textContent || '')), 12000), 'with no signal, a note says the move goes in once back online');
  await D.context().setOffline(false);
  ok(await until(async () => { const d = JSON.parse(await admin('/rooms/' + room + '/g')); return !!d.pend[me]; }, 30000), 'back online: the call goes in');
  ok(await until(async () => !(await D.evaluate(() => !!document.querySelector('#netnote'))), 30000), 'and the note goes away');
  await O.evaluate('__sl.run()');
  ok(await until(async () => (await V(A)) === 'watch' && (await V(B)) === 'watch', 15000), 'the trip plays on both phones');

  ok(!errs.length, errs.length ? 'page errors: ' + errs.join(' | ') : 'no page errors');
  await b.close();
  console.log(fails ? fails + ' failed' : 'all friend edge checks passed'); process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
