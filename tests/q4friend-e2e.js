// The live 4th quarter in a friend game, end to end on two phones against the local Firebase emulators (as tests/online-e2e.js):
// a dealt 5 + 2 game; the coached part; sealed game plans; tip-off with both coaches ready; trips watched live on both phones;
// a timeout by the coach with the ball (the cut is the same on both phones, both change plans, play resumes); then one
// coach drops out mid-quarter and the other phone covers for them; the final score and both records agree.
//   node -r ./tests/serve.js tests/q4friend-e2e.js [shots folder]
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const DB = process.env.DB_EMU || '127.0.0.1:9000', AUTH = process.env.AUTH_EMU || '127.0.0.1:9099', OUT = process.argv[2] || path.join(__dirname, '..', '.shots', 'q4friend');
fs.mkdirSync(OUT, { recursive: true });
let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
const NSS = ['sideline-ba3b3', 'sideline-ba3b3-default-rtdb'];
const admin = (p, ns) => fetch('http://' + DB + p + '.json?ns=' + (ns || NSS[1]), { headers: { Authorization: 'Bearer owner' } }).then((r) => r.json());

(async () => {
  for (const ns of NSS) {
    await fetch('http://' + DB + '/.settings/rules.json?ns=' + ns, { method: 'PUT', headers: { Authorization: 'Bearer owner' }, body: fs.readFileSync(path.join(__dirname, '..', 'database.rules.json')) });
    await fetch('http://' + DB + '/.json?ns=' + ns, { method: 'DELETE', headers: { Authorization: 'Bearer owner' } });
  }
  await fetch('http://' + AUTH + '/emulator/v1/projects/sideline-ba3b3/accounts', { method: 'DELETE' });
  const b = await chromium.launch({ args: ['--disable-features=LocalNetworkAccessChecks,PrivateNetworkAccessChecks,BlockInsecurePrivateNetworkRequests'] }), errs = [];
  async function phone(name, ctx0) {
    const ctx = ctx0 || await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, reducedMotion: 'reduce' }), pg = await ctx.newPage();
    if (!ctx0) await ctx.addInitScript(({ db, auth }) => {
      window.SL_EMU = { db, auth: 'http://' + auth }; try { localStorage.setItem('sl2.v2', 'true'); localStorage.setItem('sl2.learn', '{"all":1}'); } catch (e) { /* first load */ }
      window.__stages = 0; addEventListener('DOMContentLoaded', () => new MutationObserver((ms) => ms.forEach((m) => m.addedNodes.forEach((n) => { if (n.classList && n.classList.contains('stage') && window.__sl && __sl.state().V === 'live') window.__stages++; }))).observe(document.body, { childList: true, subtree: true })); // floors drawn on the live screen
    }, { db: DB, auth: AUTH });
    pg.on('pageerror', (e) => errs.push(name + ': ' + String(e) + ' ' + String(e.stack || '').split('\n').slice(1, 4).join(' <')));
    await pg.route(/fonts\.googleapis\.com|gstatic\.com/, (r) => r.abort());
    await pg.goto('http://localhost:8765/index.html?v2=1'); await pg.waitForFunction('window.__sl'); return pg;
  }
  let A = await phone('A'), B = await phone('B');
  const ctxB = B.context();
  const wait = (ms) => A.waitForTimeout(ms), V = (pg) => pg.evaluate('__sl.state().V');
  const until = async (fn, ms = 8000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await fn()) return true; await wait(100); } return false; };
  const doc = async () => JSON.parse(await admin('/rooms/' + room + '/g'));
  const click = (pg, name) => pg.evaluate((n) => { const x = Array.from(document.querySelectorAll('button')).find((e) => e.textContent.trim() === n && !e.disabled); if (x) x.click(); return !!x; }, name);

  // ---- the friend screen offers the same game options as a game against the computer ----
  await A.evaluate('__sl.go("friend")'); await wait(300);
  ok(await A.getByRole('button', { name: 'Possessions + 4th' }).count() === 1, 'the friend screen offers Possessions + 4th');
  await A.getByRole('button', { name: 'Possessions + 4th' }).click();
  ok(await A.getByRole('button', { name: '5 + 2 min' }).count() === 1 && await A.getByRole('button', { name: '7 + 3 min' }).count() === 1, 'with 5 + 2 and 7 + 3');
  await A.getByRole('button', { name: '5 + 2 min' }).click(); await A.getByRole('button', { name: 'Deal the teams' }).click();
  await A.screenshot({ path: OUT + '/friend_setup.png', fullPage: true });
  await A.getByRole('button', { name: 'Start a game and get a code' }).click();
  ok(await until(async () => (await V(A)) === 'lobby' && (await A.evaluate('__sl.state().code')).length === 4), 'game created');
  var code = await A.evaluate('__sl.state().code'), room = 't-' + code.toLowerCase();
  ok(/live 2 minute 4th/.test(await A.locator('#screen').textContent()), 'the lobby says it has a live 4th');
  const d0 = await doc(); ok(d0.G.fmt === 'q4' && d0.G.n === 5 && d0.v === 4, 'a sealed Possessions + 4th game');
  await B.evaluate((c) => __sl.open(c, false), code);
  ok(await until(async () => (await V(A)) === 'teams' && (await V(B)) === 'teams'), 'both coaches see the teams');
  await A.locator('.foot .btn.go').click(); await B.locator('.foot .btn.go').click(); await wait(300);

  // ---- the coached part ----
  async function step(pg) {
    const v = await V(pg);
    if (v === 'teams' || v === 'reveal') { await pg.locator('.foot .btn.go').click(); return 1; }
    if (v === 'watch') {
      if (boards && !boards.done) { await pg.waitForTimeout(500); boards.push(await pg.evaluate(() => document.querySelector('.court2') ? 'V2' : 'V1')); } // a friend's trip plays on the V2 court on both phones (friendrec.ts)
      await pg.evaluate('try { __sl.skip() } catch (e) { /* not drawn yet */ }'); await pg.waitForTimeout(40); await pg.evaluate('__sl.next()'); return 1;
    }
    const st = await pg.evaluate('__sl.state()');
    if ((v === 'off' || v === 'def') && !(st.pend && st.pend[st.ME]) && !st.busy) {
      if (v === 'off') await pg.evaluate('__sl.run()'); else await click(pg, 'Set it');
      return 2;
    }
    return 0;
  }
  let boards = [];
  for (let i = 0; i < 400; i++) { if ((await V(A)) === 'plan' && (await V(B)) === 'plan') break; await step(A); await step(B); await wait(60); }
  ok((await V(A)) === 'plan' && (await V(B)) === 'plan', 'after 5 coached trips each, both coaches get the game plan screen');
  ok(boards.length >= 16 && boards.every((x) => x === 'V2'), 'every coached trip plays on the V2 court on both phones (' + boards.join(' ') + ')'); boards.done = true;
  let d = await doc(); ok(d.G.hist.length === 10 && d.G.q4 && d.G.q4.stage === 'plan', 'ten coached trips, then the 4th quarter plan');
  await A.screenshot({ path: OUT + '/plan_A.png' });

  // ---- sealed game plans ----
  ok(await click(A, 'Lock in my plan'), 'A locks in a plan');
  const me = 0; ok(await until(async () => !!(await doc()).pend[me]), 'A\'s plan is in');
  d = await doc();
  ok(typeof d.pend[0].h === 'string' && !/pick|plan|call/.test(JSON.stringify(d.pend)), 'the shared record holds only a seal of the plan');
  ok(!!(await admin('/rooms/' + room + '/c/p900/0')), 'the plan itself is kept as a sealed call (p900)');
  const tokenOf = (pg) => pg.evaluate(() => window.firebase.auth().currentUser.getIdToken());
  ok((await fetch('http://' + DB + '/rooms/' + room + '/c/p900/0.json?ns=' + NSS[1] + '&auth=' + (await tokenOf(B)))).status === 401, 'and B cannot read it before locking in theirs');
  ok(await until(async () => /Your game plan is in/.test(await A.locator('#screen').textContent())), 'A waits for B');
  await click(B, 'Lock in my plan');
  ok(await until(async () => (await V(A)) === 'tip' && (await V(B)) === 'tip'), 'both plans open: tip-off screen for both');
  d = await doc(); ok(d.G.q4.stage === 'tip' && d.G.q4.plans[0] && d.G.q4.plans[1] && d.G.q4.base > 0, 'both plans in the game, with a seed from both shares');
  await A.screenshot({ path: OUT + '/tip_A.png' });

  // ---- tip-off together ----
  await click(A, 'Ready'); await wait(500);
  ok((await V(A)) === 'tip' && /Not here yet/.test(await A.locator('#screen').textContent()), 'A is ready, B not yet: A waits');
  await click(B, 'Ready');
  ok(await until(async () => (await V(A)) === 'live' && (await V(B)) === 'live'), 'both ready: the 4th quarter is live on both phones');

  // ---- live: watch trips; the coach with the ball calls one timeout ----
  let toDone = false, trips = 0, dropped = false, sameCut = false, liveSeen = {}, liveBoards = [];
  const stages = (pg) => pg.evaluate('window.__stages || 0'), st0 = [await stages(A), await stages(B)];
  for (let i = 0; i < 900; i++) {
    d = await doc(); const q = d.G.q4;
    if (d.G.phase === 'final' || (q && q.stage === 'done')) break;
    if (q.stage === 'live' && d.live && d.live.res && !toDone) {
      const off = d.live.t, pg = off === 0 ? A : B, other = off === 0 ? B : A;
      const can = await pg.evaluate(() => { const x = document.querySelector('.tobtn'); return !!x && !x.disabled; });
      if (can && q.to[off] > 0) {
        await pg.waitForTimeout(300); await pg.evaluate(() => document.querySelector('.tobtn').click());
        ok(await until(async () => (await doc()).G.q4.stage === 'to'), 'a timeout stops play');
        const d2 = await doc(); sameCut = d2.live && d2.live.cut > 0;
        ok(sameCut && d2.G.q4.to[off] === q.to[off] - 1 && d2.G.q4.toBy === off, 'the cut frame is in the record and the timeout is used');
        ok(await until(async () => (await V(pg)) === 'plan' && (await V(other)) === 'plan', 5000), 'both coaches get the timeout screen');
        await pg.screenshot({ path: OUT + '/timeout_offense.png' }); await other.screenshot({ path: OUT + '/timeout_defense.png' });
        ok(/Their timeout/.test(await other.locator('#screen').textContent()), 'the other coach is told it is their timeout');
        await click(pg, 'Call a play for this trip'); await until(async () => (await V(pg)) === 'off');
        await pg.evaluate('__sl.run()'); ok(await until(async () => (await V(pg)) === 'plan' && /This trip:/.test(await pg.locator('#screen').textContent())), 'the play for this trip is called');
        await click(pg, 'Back to the game'); await click(other, 'Back to the game');
        ok(await until(async () => (await V(A)) === 'live' && (await V(B)) === 'live', 8000), 'both locked in: back to the live quarter');
        d = await doc(); ok(d.G.q4.stage === 'live' && d.G.q4.oneOff, 'the called play runs the rest of the trip');
        toDone = true; continue;
      }
    }
    if (!dropped && q.stage === 'live' && d.live && d.live.res && !liveSeen[d.live.key] && liveBoards.length < 4) { // the phone without the ball watches on the V2 court too
      liveSeen[d.live.key] = 1; const w = d.live.t === 0 ? B : A; const sel = '.stage[data-trip="' + d.live.key + '"][data-board]'; await until(async () => !!(await w.$(sel)), 6000); liveBoards.push(await w.evaluate((s) => { const el = document.querySelector(s); return !el ? 'none' : el.dataset.board === 'v2' && el.querySelector('.court2') ? 'V2' : 'V1'; }, sel)); // the board this trip's floor chose, once it chose (a loaded phone can take past a second) await w.waitForTimeout(900); // past the second a finished trip's result stays up: nothing may start this one over
    }
    if (toDone && !dropped && d.G.q4.trip >= 4) {
      ok(liveBoards.length >= 2 && liveBoards.every((x) => x === 'V2'), 'the phone without the ball watches live trips on the V2 court (' + liveBoards.join(' ') + ')');
      const st1 = [await stages(A), await stages(B)], n = d.G.q4.trip + 2; // trips so far, the timeout's restart, and one on the floor
      ok(st1[0] - st0[0] <= n && st1[1] - st0[1] <= n, 'no trip starts over on either phone (' + (st1[0] - st0[0]) + ' and ' + (st1[1] - st0[1]) + ' floors for ' + d.G.q4.trip + ' trips)');
      // B drops out: A's phone has to cover for them
      await B.close(); dropped = true; ok(true, 'B closes the app mid-quarter (trip ' + d.G.q4.trip + ')');
    }
    // move the floor along on whichever phones are on it (the trip still plays to its end, just faster)
    for (const pg of dropped ? [A] : [A, B]) { if ((await V(pg)) === 'live') await pg.evaluate('try { __sl.skip() } catch (e) { /* between trips */ }'); }
    await wait(250); trips++;
  }
  d = await doc();
  ok(toDone, 'a timeout was called and resumed');
  ok(dropped && d.G.q4.away && d.G.q4.away[1] === 1, 'B was marked away and A\'s phone played B\'s trips from B\'s plan');
  ok(await until(async () => (await V(A)) === 'final' || (await doc()).G.phase === 'final' || ((await doc()).G.q4.stage === 'done'), 60000), 'the quarter runs out with only A there');
  d = await doc(); ok(d.G.q4.stage === 'done' && d.G.hist.filter((x) => x.q4).length >= 6, 'the 4th quarter is in the books: ' + d.G.hist.filter((x) => x.q4).length + ' trips, clock ' + d.G.q4.clock);
  // a tie goes to one coached trip each: play it out if so
  for (let i = 0; i < 200 && (await doc()).G.phase !== 'final'; i++) { await step(A); if (dropped) { B = await phone('B2', ctxB); await B.evaluate((c) => __sl.open(c, false), code); dropped = false; } await step(B); await wait(80); }
  if (dropped) { B = await phone('B2', ctxB); await B.evaluate((c) => __sl.open(c, false), code); }
  d = await doc(); ok(d.G.phase === 'final', 'the game is final: ' + d.G.score.join('-'));
  for (let i = 0; i < 60 && !((await V(A)) === 'final' && (await V(B)) === 'final'); i++) { await step(A); await step(B); await wait(100); }
  ok((await V(A)) === 'final' && (await V(B)) === 'final', 'both phones reach the final (B after coming back)');
  await A.screenshot({ path: OUT + '/final_A.png', fullPage: true });
  ok(/4th quarter/.test(await A.locator('#screen').textContent()), 'the final screen has the 4th quarter splits');
  ok(await until(async () => { const f = await admin('/rooms/' + room + '/f'); return f && f[0] && f[1] && f[0].s0 === d.G.score[0] && f[1].s1 === d.G.score[1]; }, 15000), 'both coaches claim the same final score');


  // ---- game 2: one coach is not there at tip-off. A starts without them, calls a timeout alone, and play resumes on its own ----
  await A.evaluate('__sl.go("friend")'); await wait(300);
  await A.evaluate('__sl.create(5, "deal", "q4")');
  ok(await until(async () => (await V(A)) === 'lobby' && (await A.evaluate('__sl.state().code')) !== code), 'game 2 created');
  code = await A.evaluate('__sl.state().code'); room = 't-' + code.toLowerCase();
  await B.evaluate((c) => __sl.open(c, false), code);
  ok(await until(async () => (await V(A)) === 'teams' && (await V(B)) === 'teams'), 'game 2: both see the teams');
  await A.locator('.foot .btn.go').click(); await B.locator('.foot .btn.go').click(); await wait(300);
  for (let i = 0; i < 400; i++) { if ((await V(A)) === 'plan' && (await V(B)) === 'plan') break; await step(A); await step(B); await wait(60); }
  await click(A, 'Lock in my plan'); await until(async () => !!(await doc()).pend[0]); await click(B, 'Lock in my plan');
  ok(await until(async () => (await V(A)) === 'tip' && (await V(B)) === 'tip'), 'game 2: tip-off');
  await B.close(); ok(true, 'B leaves before tip-off');
  await click(A, 'Ready'); await wait(400); await click(A, 'Start without them'); await wait(300); await A.screenshot({ path: OUT + '/without_sheet.png' });
  await A.getByRole('button', { name: 'Start', exact: true }).click();
  ok(await until(async () => (await V(A)) === 'live'), 'A starts the 4th without them');
  d = await doc(); ok(d.G.q4.stage === 'live' && d.G.q4.away[1] === 1, 'B is marked away from the start');
  let alone = false;
  for (let i = 0; i < 600; i++) {
    d = await doc(); const q = d.G.q4; if (d.G.phase === 'final' || q.stage === 'done') break;
    if (!alone && q.stage === 'live' && d.live && d.live.t === 0 && d.live.res && q.to[0] > 0) {
      if (await A.evaluate(() => { const x = document.querySelector('.tobtn'); return !!x && !x.disabled; })) {
        await A.evaluate(() => document.querySelector('.tobtn').click());
        ok(await until(async () => (await V(A)) === 'plan'), 'A calls a timeout with nobody on the other phone');
        await click(A, 'Back to the game'); ok(await until(async () => /Back on the floor in/.test(await A.locator('#screen').textContent()), 3000), 'A waits on the timeout clock');
        await A.screenshot({ path: OUT + '/timeout_wait.png' });
        ok(await until(async () => (await V(A)) === 'live', 60000), 'the timeout runs out and play resumes with only A\'s changes');
        alone = true; continue;
      }
    }
    if ((await V(A)) === 'live') await A.evaluate('try { __sl.skip() } catch (e) { /* between trips */ }');
    await wait(250);
  }
  ok(alone, 'a timeout ran out alone');
  ok(await until(async () => (await doc()).G.q4.stage === 'done', 60000), 'game 2: the 4th is played to the end by one phone');
  B = await phone('B3', ctxB); await B.evaluate((c) => __sl.open(c, false), code);
  for (let i = 0; i < 200 && !((await V(A)) === 'final' && (await V(B)) === 'final'); i++) { await step(A); await step(B); await wait(80); }
  ok((await V(A)) === 'final' && (await V(B)) === 'final', 'game 2: both reach the final');

  ok(!errs.length, errs.length ? 'page errors: ' + errs.join(' | ') : 'no page errors');
  await b.close();
  console.log(fails ? fails + ' failed' : 'all live 4th quarter friend checks passed'); process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
