// The V2 format "Possessions + 4th quarter" on the real screens: setup picker, the coached part with the reveal and call grades,
// the game plan, the live 4th with a timeout on your own ball (a play called in it), and the final screen's V2 sections.
// node -r ./tests/serve.js tests/q4browser.js [shots folder]
const { chromium } = require('playwright'), fs = require('fs');
const OUT = process.argv[2] || '/tmp/shots'; fs.mkdirSync(OUT, { recursive: true });
(async () => {
  const b = await chromium.launch(), errs = [];
  for (const [w, hgt, tag] of [[390, 800, ''], [320, 568, '_320'], [844, 390, '_side']]) {
    const ctx = await b.newContext({ viewport: { width: w, height: hgt }, deviceScaleFactor: 1, reducedMotion: 'reduce' }), pg = await ctx.newPage();
    pg.on('pageerror', e => errs.push(tag + ' ' + String(e))); await pg.route('**/vendor/firebase-*', r => r.fulfill({ status: 200, contentType: 'application/javascript', body: '' }));
    await pg.goto('http://localhost:8765/index.html?v2=1'); await pg.waitForFunction('window.__sl'); await pg.evaluate('localStorage.clear(); localStorage.setItem("sl2.v2","true")');
    await pg.reload(); await pg.waitForFunction('window.__sl');
    const V = () => pg.evaluate('__sl.state().V'), wait = ms => pg.waitForTimeout(ms), shot = (n, full) => pg.screenshot({ path: OUT + '/' + n + tag + '.png', fullPage: !!full });
    await pg.evaluate('__sl.ui.setup={lvl:1,n:5,teams:"deal",fmt:"q4"}; __sl.go("setup")'); await wait(150); await shot('q4_setup', true);
    if (!(await pg.getByText('5 + 2 min').count())) errs.push(tag + ' no 5 + 2 length on the setup screen');
    await pg.locator('.foot .btn').click(); await wait(150); await pg.locator('.foot .btn').first().click(); await wait(150);
    const plays = ['hpnr', 'pin', 'dnk', 'horns', 'flare'];
    let g = 0, sawReveal = false, sawGrade = false, sawPlan = false, tos = 0, calledPlay = false, liveTrips = 0;
    while (await V() !== 'final' && g < 120) {
      g++; const v = await V();
      if (v === 'off') { if (calledPlay === 'wait') { await shot('q4_timeout_play'); calledPlay = true; } await pg.evaluate(`__sl.pick("${plays[g % plays.length]}")`); await pg.evaluate('__sl.run()'); await wait(120); }
      else if (v === 'def') { await pg.getByText('Set it').click(); await wait(120); }
      else if (v === 'watch') { if (await pg.locator('.reveal').count()) { sawReveal = true; if (g < 4) await shot('q4_reveal'); } await wait(150); await pg.evaluate('__sl.skip()'); await wait(80); if (await pg.locator('.grade').count()) { sawGrade = true; if (g < 6) await shot('q4_grade'); } await pg.evaluate('__sl.next()'); await wait(100); }
      else if (v === 'plan') {
        const st = await pg.evaluate('__sl.state().G.q4.stage');
        if (st === 'plan') { sawPlan = true; await shot('q4_plan', true); await pg.locator('.foot .btn').click(); await wait(200); }
        else { await shot('q4_timeout', true); calledPlay = 'wait'; await pg.getByText('Call a play for this trip').click(); await wait(150); }
      }
      else if (v === 'live') {
        liveTrips++; const mine = await pg.evaluate('(function(){var s=__sl.state();return s.G.off===s.ME && s.G.q4.to[s.ME]>0})()');
        if (mine && tos < 1) { // let it play until the ball is ours to stop, then call time
          let ok = false; for (let i = 0; i < 60 && !ok; i++) { await wait(100); ok = await pg.evaluate('!!document.querySelector(".tobtn") && !document.querySelector(".tobtn").disabled'); }
          if (ok) { if (!tos) await shot('q4_live'); await pg.locator('.tobtn').click(); tos++; await wait(200); continue; }
        }
        await wait(100); await pg.evaluate('__sl.skip()'); await wait(1900);
      }
      else if (v === 'teams' || v === 'reveal') { await pg.locator('.foot .btn').first().click(); await wait(150); }
      else await wait(100);
    }
    const end = await pg.evaluate('(function(){var G=__sl.state().G;return {trips:G.hist.map(function(x){return (x.q4?"Q":"")+x.off+":"+x.pts+x.st}).join(" "),score:G.score,phase:G.phase,stage:G.q4&&G.q4.stage,clock:G.q4&&G.q4.clock,tos:G.q4&&G.q4.tos.length,hist:G.hist.length,q4:G.hist.filter(function(x){return x.q4}).length}})()');
    console.log(tag + ' ' + JSON.stringify(end) + ' reveal ' + sawReveal + ' grade ' + sawGrade + ' plan ' + sawPlan + ' timeouts ' + tos + ' play in timeout ' + calledPlay);
    if (end.phase !== 'final' && !(end.stage === 'done')) errs.push(tag + ' the game did not finish: ' + JSON.stringify(end));
    if (!sawPlan) errs.push(tag + ' no game plan screen'); if (!sawReveal) errs.push(tag + ' no reveal'); if (!sawGrade) errs.push(tag + ' no call grade');
    if (end.q4 < 6) errs.push(tag + ' too few 4th quarter trips: ' + end.q4);
    if (tag === '' && (!tos || calledPlay !== true)) errs.push('no timeout called, or no play called in it');
    if (await V() === 'final') { await wait(300); await shot('q4_final'); for (let k = 1; k <= 3; k++) { await pg.evaluate('document.getElementById("screen").scrollTop += innerHeight * 0.8'); await wait(150); await shot('q4_final' + k); } for (const s of ['Splits', 'Shot charts', 'Film session', 'Every trip']) if (!(await pg.getByText(s, { exact: true }).count())) errs.push(tag + ' final screen has no ' + s);
      const over = await pg.evaluate('document.documentElement.scrollWidth > innerWidth + 1'); if (over) errs.push(tag + ' final screen scrolls sideways');
      const rw = pg.locator('.tg2:not(.nor)').first(); if (await rw.count()) { await rw.click(); await wait(200); if (await V() !== 'watch') errs.push(tag + ' tapping a trip did not rewatch it'); else { await pg.evaluate('__sl.skip()'); await wait(100); await pg.evaluate('__sl.next()'); await wait(150); if (await V() !== 'final') errs.push(tag + ' rewatch did not come back to the final'); } }
    }
    await ctx.close();
  }
  console.log(errs.length ? 'PROBLEMS:\n' + errs.slice(0, 12).join('\n') : 'The 4th quarter format plays through on the real screens.'); process.exitCode = errs.length ? 1 : 0; await b.close();
})();
