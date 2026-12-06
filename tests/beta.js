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
    if (!opt.keepFb) await pg.route('**/vendor/firebase-*', r => r.fulfill({ status: 200, contentType: 'application/javascript', body: '' }));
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
    ok(await V(pg) === 'final', 'resumed game reaches the final screen'); await pg.waitForTimeout(400); // a real second tap, not a double tap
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
    await pg.route(/firebaseio\.com|gstatic\.com/, r => r.abort()); await pg.route('**/fonts.googleapis.com/**', r => r.abort());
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
    ok(/SITE_URL\s*=\s*['"]https:\/\/sideline-dys\.pages\.dev\/['"]/.test(src) && /HOME_URL\s*=\s*[\w.]*SITE_URL\b/.test(src) && /location\.protocol/.test(src), 'share links fall back to the web address off http(s)');
    await ctx.close();
  }
  // helpers for a dealt game at 390x800
  async function dealt(pg, n) { await pg.evaluate(`__sl.ui.setup={lvl:1,n:${n || 5},teams:"deal"}; __sl.go("setup")`); await pg.locator('.foot .btn').click(); await pg.waitForTimeout(450); await pg.locator('.foot .btn').click(); await pg.waitForTimeout(450); }
  async function toOff(pg) { await pg.evaluate('(function(){var G=__sl.state().G;G.off=0;__sl.go("off")})()'); await pg.waitForTimeout(150); }
  async function center(pg, sel) { const r = await pg.locator(sel).first().boundingBox(); return [r.x + r.width / 2, r.y + r.height / 2]; }
  // 7. Double taps: on Next they must not run the next trip, on Skip they must not skip the result, on Lock in they must not bid a round away
  {
    const { pg, errs, ctx } = await page();
    await dealt(pg); await toOff(pg);
    await pg.getByRole('button', { name: 'Run it' }).click(); await pg.waitForTimeout(300);
    let [x, y] = await center(pg, '.dock .dkrow .dk:last-child'); await pg.mouse.click(x, y); await pg.waitForTimeout(90); await pg.mouse.click(x, y); await pg.waitForTimeout(300);
    ok(await V(pg) === 'watch' && await pg.locator('.result').count() === 1, 'a double tap on Skip leaves the result on screen');
    const h0 = await pg.evaluate('__sl.state().G.hist.length');
    [x, y] = await center(pg, '.dock .btn.go'); await pg.mouse.click(x, y); await pg.waitForTimeout(90); await pg.mouse.click(x, y); await pg.waitForTimeout(300);
    const after = await pg.evaluate('({v:__sl.state().V,h:__sl.state().G.hist.length,sheet:document.querySelector("#overlay.show")!=null})');
    ok(after.v !== 'watch' && after.h === h0 && !after.sheet, 'a double tap on Next lands on the next call and does nothing else ' + JSON.stringify(after));
    await pg.waitForTimeout(400);
    // the second tap on a fresh screen is a real tap
    if (after.v === 'def') { await pg.getByRole('button', { name: 'Set it' }).click(); await pg.waitForTimeout(200); ok(await V(pg) === 'watch', 'a deliberate tap after the guard goes through'); }
    else { await pg.getByRole('button', { name: 'Run it' }).click(); await pg.waitForTimeout(200); ok(await V(pg) === 'watch', 'a deliberate tap after the guard goes through'); }
    ok(!errs.length, 'no page errors ' + errs.join(' ')); await ctx.close();
  }
  {
    const { pg, ctx } = await page();
    await pg.evaluate('__sl.ui.setup={lvl:1,n:5,teams:"auction"}; __sl.go("setup")'); await pg.locator('.foot .btn').click(); await pg.waitForTimeout(450);
    await pg.locator('.foot .btn').click(); await pg.waitForTimeout(200);
    ok(await V(pg) === 'auction' && await pg.locator('#overlay.show').count() === 1, 'Bid nothing this round asks first');
    await pg.getByRole('button', { name: 'Go back' }).click(); await pg.waitForTimeout(150);
    await pg.getByRole('button', { name: /^Raise bid on/ }).first().click(); await pg.waitForTimeout(400);
    const [x, y] = await center(pg, '.foot .btn'); await pg.mouse.click(x, y); await pg.waitForTimeout(90); await pg.mouse.click(x, y); await pg.waitForTimeout(90); await pg.mouse.click(x, y); await pg.waitForTimeout(300);
    const a = await pg.evaluate('({v:__sl.state().V,r:__sl.state().G.auc.round})');
    ok(a.v === 'reveal' && a.r === 2, 'a triple tap on Lock in opens the bids once and stays there ' + JSON.stringify(a));
    await ctx.close();
  }
  // 8. The result card: a turnover is not graded by an earlier shot; AND ONE only when the free throw went in
  // (the made-shot cases name a shooter: when the real trip was a turnover it had none, which crashed the fixture, not the game)
  {
    const { pg, ctx } = await page();
    await dealt(pg); await toOff(pg); await pg.getByRole('button', { name: 'Run it' }).click(); await pg.waitForTimeout(200);
    await pg.evaluate('(function(){var r=__sl.ui.rep.res; r.type="to"; r.label="Steal"; r.pts=0; r.shot=r.shot||{type:"three",op:95,d1:7,by:""}; __sl.go("watch")})()'); await pg.waitForTimeout(150); await pg.evaluate('__sl.skip()'); await pg.waitForTimeout(150);
    ok(await pg.locator('.result .track').count() === 0, 'a turnover shows no openness meter');
    await pg.evaluate('(function(){var r=__sl.ui.rep.res; if(!(r.who>=0))r.who=0; r.type="make"; r.label=""; r.pts=2; r.shot={type:"rim",op:20,d1:2,by:"X",and1:true,ftm:0,foul:true,pts:2}; __sl.go("watch")})()'); await pg.waitForTimeout(150); await pg.evaluate('__sl.skip()'); await pg.waitForTimeout(150);
    ok(!/And one/i.test(await pg.locator('.scrawl').textContent()), 'a missed and-one free throw is not called AND ONE');
    await pg.evaluate('(function(){var r=__sl.ui.rep.res; if(!(r.who>=0))r.who=0; r.type="make"; r.pts=3; r.shot={type:"three",op:70,d1:5,by:"X"}; __sl.go("watch")})()'); await pg.waitForTimeout(150); await pg.evaluate('__sl.skip()'); await pg.waitForTimeout(150);
    ok(await pg.locator('.result .trkl').count() === 1, 'the openness meter says what it measures');
    await ctx.close();
  }
  // 9. Keyboard: focus stays on the control after a toggle, and Ctrl+Enter makes the call
  {
    const { pg, ctx } = await page();
    await dealt(pg); await pg.evaluate('(function(){var G=__sl.state().G;G.off=1;__sl.go("def")})()'); await pg.waitForTimeout(200);
    await pg.locator('.dock .seg button', { hasText: 'Zone' }).first().focus(); await pg.keyboard.press('Enter'); await pg.waitForTimeout(150);
    const fo = await pg.evaluate('document.activeElement && document.activeElement.textContent');
    ok(fo === 'Zone', 'focus stays on Zone after pressing it (' + fo + ')');
    await pg.keyboard.press('Control+Enter'); await pg.waitForTimeout(200);
    ok(await V(pg) === 'watch', 'Ctrl+Enter sets the defense');
    const vp = await pg.evaluate('document.querySelector("meta[name=viewport]").content');
    ok(!/user-scalable=no|maximum-scale=1/.test(vp), 'pinch zoom is allowed');
    await ctx.close();
  }
  // 10. Back leaves a sheet or a screen, not the app; a trip cut off by a reload is shown on Continue
  {
    const { pg, ctx } = await page();
    await dealt(pg); await toOff(pg);
    await pg.locator('.dkrow .dk', { hasText: 'Plays' }).click(); await pg.waitForTimeout(150);
    await pg.goBack(); await pg.waitForTimeout(200);
    ok(await V(pg) === 'off' && await pg.locator('#overlay.show').count() === 0 && /index\.html/.test(pg.url()), 'Back closes a sheet and stays in the game');
    await pg.goBack(); await pg.waitForTimeout(200);
    ok(await V(pg) === 'home' && /index\.html/.test(pg.url()), 'Back from a game screen goes Home, inside the app');
    await pg.getByRole('button', { name: 'Continue' }).click(); await pg.waitForTimeout(300); await toOff(pg);
    await pg.getByRole('button', { name: 'Run it' }).click(); await pg.waitForTimeout(100);
    const pos = await pg.evaluate('__sl.state().G.pos');
    await pg.reload(); await pg.waitForFunction('window.__sl'); await pg.waitForTimeout(200);
    await pg.getByRole('button', { name: 'Continue' }).click(); await pg.waitForTimeout(250);
    ok(await V(pg) === 'watch' && await pg.evaluate('__sl.state().G.pos') === pos, 'a trip cut off by a reload plays on Continue, and is not played twice');
    await pg.evaluate('__sl.skip()'); await pg.waitForTimeout(450); await pg.locator('.dock .btn.go').click(); await pg.waitForTimeout(200);
    ok(await pg.evaluate('!__sl.state().G.unseen && !(JSON.parse(localStorage.getItem("sl2.games"))[0].unseen)'), 'once watched, the replay is not kept');
    await ctx.close();
  }
  // 11. A first game: dealt teams by default, Take away has its own picker, and the history names NBA teams
  {
    const { pg, ctx } = await page();
    await pg.evaluate('__sl.ui.setup=null'); await pg.getByRole('button', { name: /Quick game/ }).click(); await pg.waitForTimeout(150);
    ok(await pg.evaluate('__sl.ui.setup.teams') === 'deal', 'a new player starts with dealt teams');
    await pg.locator('.foot .btn').click(); await pg.waitForTimeout(450); await pg.locator('.foot .btn').click(); await pg.waitForTimeout(300);
    await pg.evaluate('(function(){var G=__sl.state().G;G.off=1;__sl.go("def")})()'); await pg.waitForTimeout(200);
    await pg.locator('.dkrow .dk', { hasText: 'Take away' }).click(); await pg.waitForTimeout(150);
    ok(await pg.locator('#overlay h2').textContent() === 'Take one away', 'Take away opens its own picker');
    await pg.locator('#overlay .pl').first().click(); await pg.waitForTimeout(100); await pg.locator('#overlay .box.tap', { hasText: 'Double him' }).click(); await pg.waitForTimeout(100);
    ok(await pg.locator('#overlay h2').textContent() === 'Take one away' && await pg.evaluate('__sl.ui.call.focus.k') === 'dbl', 'choosing Double comes back to the picker with him doubled');
    await pg.keyboard.press('Escape'); await pg.waitForTimeout(400);
    await pg.evaluate('__sl.ui.setup={lvl:1,n:5,teams:"real",mine:"BOS",theirs:"LAL"}; __sl.go("setup")'); await pg.waitForTimeout(150);
    const fiveH = await pg.locator('.rfive').evaluate(e => e.getBoundingClientRect().height);
    ok(fiveH < 60, 'the NBA team five reads as one line, not one word per line (' + fiveH + 'px)');
    await pg.locator('.foot .btn').click(); await pg.waitForTimeout(450);
    await pg.evaluate('(function(){var G=__sl.state().G;G.phase="final";G.score=[9,7];__sl.go("final")})()'); await pg.waitForTimeout(200);
    const rec = await pg.evaluate('JSON.parse(localStorage.getItem("sl2.log"))[0]');
    ok(rec && rec.real && rec.real[0] === 'BOS', 'the history knows it was an NBA-team game');
    await ctx.close();
  }
  console.log(fails ? fails + ' check(s) failed.' : 'All beta regression checks pass.'); process.exitCode = fails ? 1 : 0; await b.close();
})();
