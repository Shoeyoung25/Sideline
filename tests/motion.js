// The motion pass (Dec 2 2026): each effect shows up where it should, never blocks a tap, cleans up after itself,
// and is off when the phone asks for reduced motion. Serve the repo first: python3 -m http.server 8765
// node tests/motion.js
const { chromium } = require('playwright');
let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
async function page(b, reduce, vp) {
  const ctx = await b.newContext({ viewport: vp || { width: 390, height: 844 }, hasTouch: true, reducedMotion: reduce ? 'reduce' : 'no-preference' }), pg = await ctx.newPage(), errs = [];
  pg.on('pageerror', e => errs.push(String(e)));
  await pg.route('**/*gstatic.com/firebasejs/**', r => r.fulfill({ status: 200, contentType: 'application/javascript', body: '' }));
  await pg.goto('http://localhost:8765/index.html'); await pg.waitForFunction('window.__sl');
  await pg.evaluate('localStorage.clear(); localStorage.setItem("sideline.sound","false")'); await pg.reload(); await pg.waitForFunction('window.__sl');
  return { pg, errs, ctx };
}
const newGame = async (pg, teams) => { await pg.evaluate(`__sl.ui.setup={lvl:1,n:5,teams:"${teams}"}; __sl.go("setup")`); await pg.waitForTimeout(250); await pg.locator('.foot .btn').click(); await pg.waitForTimeout(420); }; // past the double-tap guard
(async () => {
  const b = await chromium.launch();
  { // motion on
    const { pg, errs, ctx } = await page(b, false), wait = ms => pg.waitForTimeout(ms);
    ok(await pg.evaluate('!!document.querySelector(".title.intro")'), 'the wordmark is painted on when the app opens');
    const wm = await pg.evaluate('(function(){var a=document.querySelector(".title .wm").getAnimations();return a.length?a[0].currentTime:-1})()'); await pg.evaluate('__sl.go("home")');
    const wm2 = await pg.evaluate('(function(){var a=document.querySelector(".title .wm").getAnimations();return a.length?a[0].currentTime:9999})()');
    ok(wm2 >= wm - 40, 'a redraw while the wordmark paints carries on instead of starting over (' + Math.round(wm) + ' then ' + Math.round(wm2) + ' ms)');
    await pg.evaluate('__sl.go("learn")'); await wait(1400); await pg.locator('#hud .back').click(); await wait(60);
    ok(await pg.evaluate('document.querySelector("#screen").classList.contains("back")'), 'Back brings the screen in from the left');
    ok(await pg.evaluate('!document.querySelector(".title.intro")'), 'the wordmark is painted on only once per launch');
    await newGame(pg, 'auction');
    await pg.evaluate('(function(){var A=__sl.state().G.auc,o=A.block.filter(function(i){return A.sold[i]==null}),b={};b[o[0]]=8;__sl.ui.bids=b;__sl.lock();})()'); await wait(80);
    const rows = await pg.evaluate('[document.querySelectorAll("#screen .pl").length, document.querySelectorAll("#screen .pl.flipin").length]');
    ok(rows[0] > 0 && rows[0] === rows[1], 'every sold player is turned over on the bids screen (' + rows[1] + ' of ' + rows[0] + ')');
    const nx = Date.now(); await pg.locator('.foot .btn').click(); ok(Date.now() - nx < 2000, 'Next works while the cards are still turning');
    await pg.evaluate('__sl.go("home")'); await wait(200);
    await newGame(pg, 'deal');
    ok(await pg.evaluate('document.querySelectorAll("#screen .pl.flipin").length === 10'), 'both dealt fives are dealt in card by card');
    await pg.locator('.foot .btn').first().click(); await wait(30);
    ok(await pg.evaluate('!!document.querySelector(".stage.tipoff")'), 'tip-off: the first possession floor lights up from center court');
    await pg.evaluate('(function(){var G=__sl.state().G;G.off=0;__sl.go("off")})()'); await wait(300);
    ok(await pg.evaluate('!document.querySelector(".stage.tipoff")'), 'only the first possession gets the tip-off reveal');
    const fan = await pg.evaluate('(function(){var h=document.querySelector(".hand.arc"),c=h?[].slice.call(h.querySelectorAll(".pc")):[];return c.map(function(e){return parseFloat(e.style.getPropertyValue("--ar"))||0})})()');
    ok(fan.length > 3 && fan[0] < 0 && fan[fan.length - 1] > 0, 'the plays fan out like a hand: left cards lean left, right cards lean right');
    await pg.locator('.hand').evaluate(e => { e.scrollLeft = 260; }); await wait(250);
    const fan2 = await pg.evaluate('parseFloat(document.querySelector(".hand .pc").style.getPropertyValue("--ar"))');
    ok(fan2 <= fan[0], 'the fan follows the scroll');
    // a sheet sinks away, never blocks a tap, and leaves nothing behind
    await pg.locator('.dkrow .dk').nth(3).click(); await wait(450);
    ok(await pg.evaluate('document.querySelector("#overlay").classList.contains("show")'), 'the Leash sheet opens');
    await pg.keyboard.press('Escape'); await wait(20);
    const g = await pg.evaluate('(function(){var g=document.querySelector(".sheetghost");return g?[getComputedStyle(g).pointerEvents,g.getAttribute("aria-hidden"),g.querySelectorAll("[id]").length]:null})()');
    ok(g && g[0] === 'none' && g[1] === 'true' && g[2] === 0, 'the closing sheet is a picture: no taps, hidden from screen readers, no repeated ids');
    const top = await pg.evaluate('(function(){var r=document.querySelector(".foot .btn.go, .dock .btn.go").getBoundingClientRect();var e=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);return e&&e.closest(".btn.go")?"button":e?e.className:"none"})()');
    ok(top === 'button', 'Run it takes a tap while the sheet is still sinking (' + top + ')');
    await wait(320); ok(await pg.evaluate('document.querySelectorAll(".sheetghost").length === 0'), 'the closing picture is gone after the motion');
    ok(!errs.length, 'no page errors' + (errs.length ? ': ' + errs.join(' | ') : '')); await ctx.close();
  }
  { // reduced motion: everything still works and nothing moves
    const { pg, errs, ctx } = await page(b, true), wait = ms => pg.waitForTimeout(ms);
    await newGame(pg, 'deal'); await pg.locator('.foot .btn').first().click(); await wait(100);
    await pg.evaluate('(function(){var G=__sl.state().G;G.off=0;__sl.go("off")})()'); await wait(300);
    ok(await pg.evaluate('getComputedStyle(document.querySelector(".hand .pc:not(.on)")).transform === "none"'), 'reduced motion: the hand of plays stays flat');
    await pg.locator('.dkrow .dk').nth(3).click(); await wait(100); await pg.keyboard.press('Escape'); await wait(20);
    ok(await pg.evaluate('document.querySelectorAll(".sheetghost").length === 0'), 'reduced motion: a sheet simply closes');
    ok(await pg.evaluate('getComputedStyle(document.querySelector(".btn.go")).transitionDuration.split(",").every(function(d){return parseFloat(d)===0})'), 'reduced motion: no press spring');
    ok(!errs.length, 'no page errors (reduced motion)'); await ctx.close();
  }
  { // sideways: the tray is too short for a fan
    const { pg, ctx } = await page(b, false, { width: 844, height: 390 });
    await newGame(pg, 'deal'); await pg.locator('.foot .btn').first().click(); await pg.waitForTimeout(100);
    await pg.evaluate('(function(){var G=__sl.state().G;G.off=0;__sl.go("off")})()'); await pg.waitForTimeout(300);
    ok(await pg.evaluate('getComputedStyle(document.querySelector(".hand .pc:not(.on)")).transform === "none"'), 'sideways: the hand of plays stays flat');
    await ctx.close();
  }
  await b.close(); console.log(fails ? fails + ' motion check(s) failed.' : 'All motion checks pass.'); process.exitCode = fails ? 1 : 0;
})();
