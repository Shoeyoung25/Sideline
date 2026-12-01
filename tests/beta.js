// Regression gate for the bugs the Dec 1 2026 beta review found. Each check is one bug that must never come back.
// Real taps where a player would tap. Serve the repo first: python3 -m http.server 8765. node tests/beta.js
const { chromium } = require('playwright');
const URL = 'http://localhost:8765/index.html';
let fails = 0; function ok(c, msg) { console.log((c ? 'ok   ' : 'FAIL ') + msg); if (!c) fails++; }
(async () => {
  const b = await chromium.launch();
  async function page(opt) {
    opt = opt || {}; const ctx = await b.newContext(Object.assign({ viewport: { width: 390, height: 800 }, reducedMotion: 'reduce' }, opt.ctx || {})), pg = await ctx.newPage(), errs = [];
    pg.on('pageerror', e => errs.push(String(e)));
    if (!opt.keepFb) await pg.route('**/*gstatic.com/firebasejs/**', r => r.fulfill({ status: 200, contentType: 'application/javascript', body: '' }));
    await pg.goto(URL); await pg.waitForFunction('window.__sl'); if (!opt.keepLs) await pg.evaluate('localStorage.clear()');
    return { pg, errs, ctx };
  }
  const V = pg => pg.evaluate('__sl.state().V');

  // 1. A game picked up with Continue straight from the home screen, played to the end, then New game: used to crash
  {
    const { pg, errs, ctx } = await page();
    await pg.evaluate('__sl.ui.setup={lvl:1,n:5,teams:"deal"}; __sl.go("setup")'); await pg.locator('.foot .btn').click(); await pg.waitForTimeout(100);
    await pg.evaluate('(function(){var G=__sl.state().G;G.pos=G.total-1;G.score=[10,4];})()'); await pg.locator('#hud .back').click(); await pg.waitForTimeout(80);
    await pg.reload(); await pg.waitForFunction('window.__sl'); await pg.waitForTimeout(150);
    await pg.getByRole('button', { name: 'Continue' }).click(); await pg.waitForTimeout(100);
    for (let i = 0; i < 6 && await V(pg) !== 'final'; i++) { const v = await V(pg); if (v === 'teams') await pg.locator('.foot .btn').click(); else if (v === 'off') await pg.getByRole('button', { name: 'Run it' }).click(); else if (v === 'def') await pg.getByRole('button', { name: 'Set it' }).click(); else if (v === 'watch') { await pg.evaluate('__sl.skip()'); await pg.waitForTimeout(80); await pg.locator('.dock .btn.go').click(); } await pg.waitForTimeout(120); }
    ok(await V(pg) === 'final', 'resumed game reaches the final screen');
    await pg.getByRole('button', { name: 'New game' }).click(); await pg.waitForTimeout(100);
    ok(await V(pg) === 'setup' && !errs.length, 'New game after a resumed game opens the setup (no crash) ' + errs.join(' '));
    const kept = await pg.evaluate('JSON.parse(localStorage.getItem("sl2.setup")||"null")');
    ok(kept && kept.n === 5 && kept.teams === 'deal', 'the last game settings are kept for next time');
    await ctx.close();
  }
  // 2. Editing a copy of a playbook play that ends in a shot keeps the Shoots ending
  {
    const { pg, errs, ctx } = await page();
    await pg.evaluate('__sl.ui.setup={lvl:1,n:5,teams:"deal"}; __sl.go("setup")'); await pg.locator('.foot .btn').click(); await pg.waitForTimeout(80);
    const fin = await pg.evaluate('(function(){var p=Coach.PLAYS.filter(function(q){return q.beats.some(function(b){return b.some(function(a){return a.k==="sh"})})})[0]; if(!p) return "none"; __sl.openDraw(p); return __sl.ui.draw.fin;})()');
    ok(fin === 'shoot' || fin === 'none', 'a copied playbook play that shoots keeps Shoots as its ending (' + fin + ')');
    const fin2 = await pg.evaluate('(function(){var p=JSON.parse(JSON.stringify(Coach.PLAYS[0])); p.beats[p.beats.length-1].push({k:"sh",s:0}); __sl.openDraw(p); return __sl.ui.draw.fin;})()');
    ok(fin2 === 'shoot', 'a play whose last step is a shot opens with Shoots on (' + fin2 + ')');
    // 3. Back from the drawing board with unsaved moves asks first
    await pg.evaluate('__sl.openDraw(null)'); await pg.waitForTimeout(80);
    await pg.evaluate('(function(){var p=__sl.ui.draw; p.beats.push([{k:"mv",s:1,x:-8,y:9}]);})()');
    await pg.locator('#hud .back').click(); await pg.waitForTimeout(80);
    ok(await V(pg) === 'draw' && await pg.locator('#overlay.show').count() === 1, 'Back with an unsaved drawing asks before throwing it away');
    await pg.getByRole('button', { name: 'Leave' }).click(); await pg.waitForTimeout(120);
    ok(await V(pg) === 'off', 'Leave goes back to the offense');
    ok(!errs.length, 'no page errors ' + errs.join(' ')); await ctx.close();
  }
  // 4. While a trip plays, the scoreboard line describes that trip, not the next one
  {
    const { pg, ctx } = await page();
    await pg.evaluate('__sl.ui.setup={lvl:1,n:5,teams:"deal"}; __sl.go("setup")'); await pg.locator('.foot .btn').click(); await pg.waitForTimeout(80); await pg.locator('.foot .btn').click(); await pg.waitForTimeout(80);
    await pg.evaluate('(function(){var G=__sl.state().G;G.pos=0;G.off=0;__sl.go("off")})()'); await pg.waitForTimeout(80);
    await pg.getByRole('button', { name: 'Run it' }).click(); await pg.waitForTimeout(150);
    const sub = await pg.locator('#hud .ttl small').textContent();
    ok(/Possession 1 of 5/.test(sub), 'watching the first trip says Possession 1 of 5 (' + sub + ')');
    await ctx.close();
  }
  // 5. No signal: the game boots and plays with the friend-game library and the version check unreachable
  {
    const ctx = await b.newContext({ viewport: { width: 390, height: 800 } }), pg = await ctx.newPage(), errs = [];
    pg.on('pageerror', e => errs.push(String(e)));
    await pg.route('**/*gstatic.com/**', r => r.abort()); await pg.route('**/fonts.googleapis.com/**', r => r.abort());
    await pg.route('**/version.json*', () => { /* never answers */ });
    const t0 = Date.now(); await pg.goto(URL); await pg.waitForFunction('window.__sl', null, { timeout: 8000 }).catch(() => {});
    const up = await pg.evaluate('!!window.__sl'), ms = Date.now() - t0;
    ok(up && ms < 5000, 'boots with no server for the version check or friend games (' + ms + ' ms)');
    const font = await pg.evaluate('document.fonts.ready.then(function(){return document.fonts.check("900 20px Archivo")})');
    ok(font, 'Archivo comes with the app, not from a font server');
    ok(!errs.length, 'no page errors offline ' + errs.join(' ')); await ctx.close();
  }
  // 6. An invite link always points at the web address, even inside the native app
  {
    const { pg, ctx } = await page();
    const src = await pg.evaluate('fetch("app.js").then(function(r){return r.text()})');
    ok(/HOME_URL = 'https:\/\/sideline-dys\.pages\.dev\/'/.test(src) && /location\.protocol/.test(src), 'share links fall back to the web address off http(s)');
    await ctx.close();
  }
  console.log(fails ? fails + ' check(s) failed.' : 'All beta regression checks pass.'); process.exitCode = fails ? 1 : 0; await b.close();
})();
