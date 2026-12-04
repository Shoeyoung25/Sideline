// Your games: several computer games at once, ending and deleting, the finished-game history, the carry-over of the old
// single save, friend games with dealt teams, ending a friend game for both coaches, and the dialogs driven by keyboard only.
// Serve the repo first: python3 -m http.server 8765
// node tests/games.js [shots folder]
const { chromium } = require('playwright'), fs = require('fs');
const OUT = process.argv[2] || '/tmp/games'; fs.mkdirSync(OUT, { recursive: true });
// a stand-in for the game server: one shared store, polled like the real listener
const FAKE = `window.firebase = { apps: [], initializeApp: function () { this.apps.push(1); }, database: function () { return { ref: function (path) {
  var timer = null, last;
  return { on: function (ev, cb) { function tick() { window.__fbGet(path).then(function (v) { if (v !== last) { last = v; cb({ val: function () { return v; } }); } }); } tick(); timer = setInterval(tick, 120); },
    off: function () { clearInterval(timer); }, once: function () { return window.__fbGet(path).then(function (v) { return { val: function () { return v; } }; }); },
    transaction: function (fn, done) { window.__fbGet(path).then(function (cur) { var r = fn(cur); if (r === undefined) { if (done) done(null, false, { val: function () { return cur; } }); return; } window.__fbSet(path, r).then(function () { if (done) done(null, true, { val: function () { return r; } }); }); }); } };
} }; } };`;
let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
(async () => {
  const b = await chromium.launch(), store = {}, errs = [];
  async function page() {
    const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, reducedMotion: 'reduce' }), pg = await ctx.newPage();
    await pg.exposeFunction('__fbGet', p => store[p] == null ? null : store[p]); await pg.exposeFunction('__fbSet', (p, v) => { store[p] = v; });
    pg.on('pageerror', e => errs.push(String(e)));
    await pg.route('**/vendor/firebase-*', r => r.fulfill({ status: 200, contentType: 'application/javascript', body: r.request().url().indexOf('app-compat') >= 0 ? FAKE : '' }));
    await pg.goto('http://localhost:8765/index.html'); await pg.waitForFunction('window.__sl'); return pg;
  }
  const A = await page(), wait = (ms, pg) => (pg || A).waitForTimeout(ms), V = pg => (pg || A).evaluate('__sl.state().V'), J = (k, pg) => (pg || A).evaluate(k => JSON.parse(localStorage.getItem(k)), k);
  const shot = (n, pg) => (pg || A).screenshot({ path: OUT + '/' + n + '.png' });
  await A.evaluate('localStorage.clear()');
  // play the computer game on screen until it is on a call or over
  async function playTrips(pg, k) { for (let g = 0; g < 200 && k > 0; g++) { const v = await V(pg); if (v === 'final') return;
    if (v === 'teams' || v === 'reveal') await pg.locator('.foot .btn.go').click(); else if (v === 'off') { await pg.evaluate('__sl.run()'); k--; } else if (v === 'def') { await pg.getByText('Set it').click(); k--; } else if (v === 'watch') { await pg.evaluate('__sl.skip()'); await wait(40, pg); await pg.evaluate('__sl.next()'); } await wait(50, pg); } }
  async function newCpu(pg, lvl) { await pg.evaluate(`__sl.ui.setup={lvl:${lvl},n:5,teams:"deal"}; __sl.go("setup")`); await pg.locator('.foot .btn').click(); await wait(100, pg); }

  // 1. the V2 launch (Dec 3 2026) starts fresh: a phone that played V1 has its saved games cleared once, then saves as usual
  await newCpu(A, 1); await playTrips(A, 2); await A.evaluate('__sl.go("home")');
  const g1 = (await J('sl2.games'))[0]; await A.evaluate(g => { localStorage.removeItem('sl2.games'); localStorage.setItem('sl2.game', JSON.stringify(g)); localStorage.setItem('sl2.v', '1'); delete g.gid; }, g1);
  await A.reload(); await A.waitForFunction('window.__sl'); await wait(200);
  const after = [await J('sl2.games'), await J('sl2.game'), await J('sl2.v')]; ok(!(after[0] && after[0].length) && after[1] === null && after[2] === 2, 'a V1 save is cleared once at the V2 launch ' + JSON.stringify(after).slice(0, 80));
  ok(await A.locator('.dock.home .btn.go', { hasText: 'Continue' }).count() === 0, 'home has no Continue after the fresh start');
  await newCpu(A, 1); await playTrips(A, 2); await A.evaluate('__sl.go("home")'); await A.reload(); await A.waitForFunction('window.__sl'); await wait(200);
  ok((await J('sl2.games')).length === 1 && await A.locator('.dock.home .btn.go', { hasText: 'Continue' }).count() === 1, 'a game started after it is kept, and home offers Continue');

  // 2. a second game does not wipe the first
  await newCpu(A, 2); await playTrips(A, 1); await A.evaluate('__sl.go("home")'); await wait(100);
  ok((await J('sl2.games')).length === 2, 'two computer games kept side by side');
  ok(await A.getByRole('button', { name: /Games · 2/ }).count() === 1, 'home shows Games · 2');
  await A.getByRole('button', { name: /Games · 2/ }).click(); await wait(200); ok(await V() === 'games', 'Games screen opens'); await shot('games_going');

  // 3. end one, delete the other, through the row's More sheet
  await A.locator('.gr .more').first().click(); await wait(150); ok(await A.locator('#overlay [role=dialog]').count() === 1, 'More opens a dialog');
  await A.getByRole('button', { name: 'End the game' }).click(); await wait(100); await shot('games_end_confirm'); await A.getByRole('button', { name: 'End it' }).click(); await wait(150);
  ok((await J('sl2.games')).length === 1 && (await J('sl2.log')).length === 1 && (await J('sl2.log'))[0].res === 'ended', 'ended game moves to finished as Ended');
  await A.locator('.gr .more').first().click(); await wait(120); await A.locator('#overlay').getByRole('button', { name: 'Delete' }).click(); await wait(80); await A.getByRole('button', { name: 'Delete' }).last().click(); await wait(150);
  ok((await J('sl2.games')).length === 0 && (await J('sl2.log')).length === 1, 'deleted game is gone and not in history');

  // 4. a full game goes into the history with its box score
  await newCpu(A, 1); await playTrips(A, 40); ok(await V() === 'final', 'game played to the end');
  const L = await J('sl2.log'); ok(L.length === 2 && L[0].five && L[0].trips.length >= 10 && ['win', 'loss', 'tie'].indexOf(L[0].res) >= 0, 'finished game logged with trips and fives (' + L[0].res + ' ' + L[0].score + ')');
  ok((await J('sl2.games')).length === 0, 'a finished game is no longer going');
  await A.evaluate('__sl.go("games")'); await wait(150); await shot('games_finished');
  await A.locator('.gr .gmain').first().click(); await wait(150); await shot('games_card'); ok(await A.locator('#overlay .chips2 span').count() >= 10, 'finished card shows the trip strip');

  // 5. keyboard only: Escape closes the sheet and focus goes back to what opened it; a play card works with Enter
  await A.keyboard.press('Escape'); await wait(100); ok(!(await A.evaluate("document.getElementById('overlay').classList.contains('show')")), 'Escape closes the sheet');
  ok(await A.evaluate("document.activeElement && document.activeElement.classList.contains('gmain')"), 'focus returns to the row that opened it');
  await A.keyboard.press('Enter'); await wait(150); ok(await A.evaluate("document.activeElement && !!document.activeElement.closest('[role=dialog]')"), 'Enter on the row opens the card with focus inside');
  ok(await A.evaluate("document.getElementById('app').inert === true"), 'the screen behind the dialog is inert');
  await A.keyboard.press('Escape'); await wait(80);
  await newCpu(A, 0); await playTrips(A, 0); if (await V() === 'teams') await A.locator('.foot .btn.go').click(); await wait(100);
  if (await V() !== 'off') { await playTrips(A, 1); }
  if (await V() === 'off') { const card = A.locator('.hand .pc[role=button]').nth(3); await card.focus(); await A.keyboard.press('Enter'); await wait(150); ok(await A.locator('.hand .pc[aria-pressed=true]').count() === 1, 'play card is a button with a pressed state, picked by Enter'); }
  const roleless = await A.evaluate("[...document.querySelectorAll('#app .pc, #app .pl, #app .tile, #app .box.tap')].filter(e => e.onclick && e.tagName !== 'BUTTON' && e.getAttribute('role') !== 'button').length"); ok(roleless === 0, 'no tappable box left without a button role');
  await A.evaluate('__sl.go("home")');

  // 6. friend game, dealt teams: create, join, both see the teams, then one coach ends it for both
  const B = await page(); await B.evaluate('localStorage.clear()');
  await A.evaluate('__sl.go("friend")'); await wait(100); await A.getByRole('button', { name: 'Deal the teams' }).click(); await wait(60); await shot('friend_deal');
  await A.getByRole('button', { name: 'Start a game and get a code' }).click(); await wait(400); const code = await A.evaluate('__sl.state().code'); ok(code.length === 4 && await V() === 'lobby', 'friend game created: ' + code); await shot('friend_lobby');
  await B.evaluate(c => __sl.open(c, false), code); await wait(800);
  ok(await V(B) === 'teams' && await V() === 'teams', 'dealt friend game goes straight to The teams for both');
  const doc = JSON.parse(store['rooms/t-' + code.toLowerCase() + '/g']); ok(doc.G.deal && doc.G.teams && !doc.G.auc, 'shared record holds dealt teams, no auction');
  await A.locator('.foot .btn.go').click(); await B.locator('.foot .btn.go').click(); await wait(400);
  ok(['off', 'def'].indexOf(await V()) >= 0 && ['off', 'def'].indexOf(await V(B)) >= 0, 'both coaches at their first call');
  await A.evaluate('__sl.go("home")'); await A.evaluate("document.querySelector('#hud .back') && document.querySelector('#hud .back').click()"); await wait(100);
  await A.evaluate('__sl.go("games")'); await wait(600); await shot('games_friend');
  ok(await A.locator('.gr', { hasText: code }).count() === 1, 'friend game listed under Still going');
  await A.locator('.gr', { hasText: code }).locator('.more').click(); await wait(120); await A.getByRole('button', { name: 'End the game' }).click(); await wait(80); await A.getByRole('button', { name: 'End it' }).click(); await wait(700);
  const LA = await J('sl2.log'); ok(LA[0].mode === 'friend' && LA[0].res === 'ended' && LA[0].endedBy === 'you', 'ending coach has it in finished games');
  ok(!(await J('sl2.turns')).some(t => t.code === code), 'and off their friend list');
  ok(await V(B) === 'final' && (await B.locator('h1.stamp').textContent()) === 'Ended early', 'other coach lands on Ended early');
  await shot('friend_ended_other', B); const LB = await J('sl2.log', B); ok(LB.length && LB[0].endedBy === 'them', 'other coach has it as ended by them');

  // 7a. an auction friend game still opens the auction for both coaches
  await A.evaluate('__sl.go("friend")'); await wait(80); await A.getByRole('button', { name: 'Auction' }).click(); await A.getByRole('button', { name: 'Start a game and get a code' }).click(); await wait(400);
  const code3 = await A.evaluate('__sl.state().code'); await B.evaluate(c => __sl.open(c, false), code3); await wait(800);
  ok(await V() === 'auction' && await V(B) === 'auction', 'auction friend game opens the auction for both');
  await A.evaluate("document.querySelector('#hud .back').click()"); await wait(100);
  // 7. auction friend game cancelled from the lobby before anyone joins
  await A.evaluate('__sl.go("friend")'); await wait(80); await A.getByRole('button', { name: 'Auction' }).click(); await A.getByRole('button', { name: 'Start a game and get a code' }).click(); await wait(400);
  const code2 = await A.evaluate('__sl.state().code'); await A.locator('.foot .btn', { hasText: 'Cancel' }).click(); await wait(80); await A.getByRole('button', { name: 'Cancel it' }).click(); await wait(600);
  // (since PR #49 a game cancelled before anyone joined is not a finished game: nothing was played, so it is not filed and
  // both coaches land back on the friend screen; the one who opens it later is told it was cancelled)
  const rec2 = JSON.parse(store['rooms/t-' + code2.toLowerCase() + '/g'] || 'null');
  ok(rec2 && rec2.G.phase === 'final' && rec2.G.ended && rec2.G.ended.by === 0 && !rec2.G.joined, 'cancelled lobby game ends in the shared record');
  ok(await V() === 'friend' && !(await A.locator('.banner[role=alert]').count()), 'cancelling coach lands back on the friend screen, with no error');
  ok(!((await J('sl2.log')) || []).some(g => g.code === code2) && !((await J('sl2.turns')) || []).some(t => t.code === code2), 'a cancelled lobby game is not filed, and is off the list'); await shot('friend_cancelled');
  const logB = ((await J('sl2.log', B)) || []).length;
  await B.evaluate(c => __sl.open(c, false), code2); await wait(600);
  ok(await V(B) === 'friend' && /was cancelled before anyone joined/.test(await B.locator('.banner[role=alert]').textContent().catch(() => '')), 'opening a cancelled game says it was cancelled');
  ok(((await J('sl2.log', B)) || []).length === logB && !((await J('sl2.turns', B)) || []).some(t => t.code === code2), 'and files nothing for the coach who opened it');
  ok(!JSON.parse(store['rooms/t-' + code2.toLowerCase() + '/g']).G.joined, 'opening a cancelled game does not join it');

  ok(!errs.length, errs.length ? 'page errors: ' + errs.join(' | ') : 'no page errors');
  await b.close(); console.log(fails ? fails + ' FAILED' : 'all passed'); process.exit(fails ? 1 : 0);
})();
