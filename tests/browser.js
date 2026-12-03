// Plays the real screens in headless Chromium: a practice game, two full games against the computer, and the
// late-game calls. Saves screenshots of the new screens. Serve the repo first: python3 -m http.server 8765
// node tests/browser.js [shots folder]
const { chromium } = require('playwright'), fs = require('fs');
const OUT = process.argv[2] || '/tmp/shots'; fs.mkdirSync(OUT, { recursive: true });
(async () => {
  const b = await chromium.launch(), ctx = await b.newContext({ viewport: { width: 390, height: 800 }, deviceScaleFactor: 2, reducedMotion: 'reduce' }), pg = await ctx.newPage(), errs = [];
  pg.on('pageerror', e => errs.push(String(e))); await pg.route('**/vendor/firebase-*', r => r.fulfill({ status: 200, contentType: 'application/javascript', body: '' }));
  await pg.goto('http://localhost:8765/index.html'); await pg.waitForFunction('window.__sl'); await pg.evaluate('localStorage.clear()');
  const V = () => pg.evaluate('__sl.state().V'), wait = ms => pg.waitForTimeout(ms), shot = n => pg.screenshot({ path: OUT + '/' + n + '.png' });
  const plays = ['hpnr', 'pin', 'dnk', 'gng', 'post', 'iso', 'flare', 'horns'];
  // a practice game (what the lessons run in): both ends, three trips each, and nothing saved into your games
  await pg.evaluate('__sl.practice("off")'); await wait(80); let pk = 0;
  while (await V() !== 'final' && pk < 60) { /* room for overtime: a tied practice game plays on */ const v = await V(); pk++;
    if (v === 'off') { await pg.evaluate(`__sl.pick("${plays[pk % plays.length]}")`); await pg.evaluate('__sl.run()'); } else if (v === 'def') await pg.getByText('Set it').click(); else if (v === 'watch') { await pg.evaluate('__sl.skip()'); await wait(40); await pg.evaluate('__sl.next()'); } await wait(50); }
  const pr = await pg.evaluate('(function(){var G=__sl.state().G;return {score:G.score,phase:G.phase,mode:G.mode,saved:JSON.parse(localStorage.getItem("sl2.games")||"[]").length+JSON.parse(localStorage.getItem("sl2.log")||"[]").length}})()');
  console.log('practice game: ' + JSON.stringify(pr)); if (pr.phase !== 'final' || pr.saved) errs.push('practice game did not finish cleanly or was saved: ' + JSON.stringify(pr));
  // two full games against the computer
  for (const [lvl, mode] of [[2, 'deal'], [1, 'auction']]) {
    await pg.evaluate('__sl.go("home")'); await pg.evaluate(`__sl.ui.setup={lvl:${lvl},n:5,teams:"${mode}"}; __sl.go("setup")`); await pg.locator('.foot .btn').click(); await wait(120);
    let g = 0;
    while (await V() !== 'final' && g < 90) {
      g++; const v = await V();
      if (v === 'auction') await pg.evaluate(`(function(){var s=__sl.state(),A=s.G.auc,o=A.block.filter(function(i){return A.sold[i]==null}),n=5-A.own[0].length,c=A.cash[0],b={};for(var i=0;i<n&&i<o.length;i++){var v=Math.max(1,Math.floor(c/(n-i)));b[o[i*2%o.length]]=v;c-=v;}__sl.ui.bids=b;__sl.lock();})()`);
      else if (v === 'reveal' || v === 'teams') await pg.locator('.foot .btn').first().click();
      else if (v === 'off') { await pg.evaluate(`__sl.pick("${plays[g % plays.length]}")`); await pg.evaluate('__sl.run()'); }
      else if (v === 'def') { await pg.locator('.dock .seg button').nth(g % 4).click(); await pg.getByText('Set it').click();      } else if (v === 'watch') { await pg.evaluate('__sl.skip()'); await wait(60); if (g === 6) await shot('result_' + lvl); await pg.evaluate('__sl.next()'); }
      await wait(60);
    }
    console.log('game lvl ' + lvl + ' ' + mode + ': ' + JSON.stringify(await pg.evaluate('(function(){var G=__sl.state().G;return [G.score,G.pos,G.total,G.phase]})()')));
    await pg.screenshot({ path: OUT + '/final_' + lvl + '.png', fullPage: true });
  }
  // the late-game spots, set up directly: down three with the last ball, then up three on their last ball
  await pg.evaluate('__sl.go("home")'); await pg.evaluate('__sl.ui.setup={lvl:2,n:5,teams:"deal"}; __sl.go("setup")'); await pg.locator('.foot .btn').click(); await wait(120); await pg.locator('.foot .btn').first().click(); await wait(120);
  await pg.evaluate('(function(){var G=__sl.state().G;G.pos=G.total-1;G.off=0;G.score=[20,23];__sl.go("off")})()'); await wait(300); await shot('late_offense');
  await pg.evaluate('__sl.run()'); await wait(300); await pg.evaluate('__sl.skip()'); await wait(400); await shot('late_offense_result');
  await pg.evaluate('(function(){var G=__sl.state().G;G.phase="play";G.pos=G.total-1;G.off=1;G.score=[23,20];__sl.go("def")})()'); await wait(300); await pg.getByText('No threes', { exact: true }).click(); await wait(200); await shot('late_defense');
  await pg.getByText('Set it').click(); await wait(2600); await shot('late_defense_watch'); await pg.evaluate('__sl.skip()'); await wait(400); await shot('late_defense_result');
  await pg.evaluate('__sl.next()'); await wait(300); await pg.screenshot({ path: OUT + '/late_final.png', fullPage: true });
  console.log(errs.length ? 'PAGE ERRORS:\n' + errs.slice(0, 8).join('\n') : 'No page errors.'); process.exitCode = errs.length ? 1 : 0; await b.close();
})();
