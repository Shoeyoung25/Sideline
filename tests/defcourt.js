// The defense court takes taps and drags: pointers (place, remove, the limit of three), matchups (tap two of yours to swap, or yours
// then theirs), zone shapes (drag a defender), Box and 1 (tap the man to chase). Real pointer events in headless Chromium, at a
// small phone and a big one. Serve the repo first: python3 -m http.server 8765
// node tests/defcourt.js
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch(); let bad = 0, errs = [];
  const check = (ok, msg) => { console.log((ok ? 'ok   ' : 'FAIL ') + msg); if (!ok) bad++; };
  for (const [W, H] of [[390, 800], [320, 568], [844, 390]]) {
    const ctx = await b.newContext({ viewport: { width: W, height: H }, reducedMotion: 'reduce' }), pg = await ctx.newPage();
    pg.on('pageerror', e => errs.push(W + 'x' + H + ': ' + e)); await pg.route('**/*gstatic.com/firebasejs/**', r => r.fulfill({ status: 200, contentType: 'application/javascript', body: '' }));
    await pg.goto('http://localhost:8765/index.html'); await pg.waitForFunction('window.__sl'); await pg.evaluate('localStorage.clear()');
    await pg.evaluate('__sl.ui.setup={lvl:2,n:5,teams:"deal"}; __sl.go("setup")'); await pg.locator('.foot .btn').click(); await pg.waitForTimeout(150); await pg.locator('.foot .btn').first().click(); await pg.waitForTimeout(150);
    await pg.evaluate('(function(){var G=__sl.state().G;G.off=1;__sl.ui.call=null;__sl.go("def")})()'); await pg.waitForTimeout(300);
    const tag = W + 'x' + H + ' ';
    // where a half-court spot (feet) is on the screen
    const px = async (hx, hy) => pg.evaluate(([hx, hy]) => { const cv = document.querySelector('.stage canvas'), r = cv.getBoundingClientRect(), w = r.width, s = Math.min(w / 53, r.height / 1e9 + w / 53); return [r.left + w / 2 + hx * s, r.top + s * 1.4 + hy * s]; }, [hx, hy]);
    const tap = async (x, y) => { await pg.mouse.move(x, y); await pg.mouse.down(); await pg.mouse.up(); await pg.waitForTimeout(120); };
    const call = () => pg.evaluate('JSON.parse(JSON.stringify(__sl.ui.call))');
    // pointers
    await pg.locator('.tool').nth(1).click(); await pg.waitForTimeout(250); let p = await px(-8, 22); await tap(p[0], p[1]);
    let c = await call(); check(c.pts.length === 1 && c.pts[0].k === 'screen' && Math.abs(c.pts[0].x + 8) < 1.5 && Math.abs(c.pts[0].y - 22) < 1.5, tag + 'a tap places a screen pointer where you tapped');
    await pg.locator('.tool').nth(2).click(); await pg.waitForTimeout(250); p = await px(12, 18); await tap(p[0], p[1]); await pg.locator('.tool').nth(3).click(); await pg.waitForTimeout(250); p = await px(-15, 10); await tap(p[0], p[1]);
    p = await px(4, 12); await tap(p[0], p[1]); c = await call(); check(c.pts.length === 3, tag + 'three pointers at most');
    check(/at most/.test(await pg.locator('.dock .hint').innerText()), tag + 'the fourth tap says why');
    p = await px(-8, 22); await tap(p[0], p[1]); c = await call(); check(c.pts.length === 2 && !c.pts.some(z => z.k === 'screen'), tag + 'tapping a pointer takes it off');
    // matchups: tap two of yours
    await pg.locator('.tool').first().click(); await pg.waitForTimeout(250); const m0 = (await call()).match;
    const def = await pg.evaluate(() => { const S = [[0, 29], [-18, 21.5], [18, 21.5], [-21.5, 7], [9, 9]]; return S.map(p => { const l = Math.hypot(p[0], p[1] - 5.25) || 1; return [p[0] - p[0] / l * 4.6, p[1] - (p[1] - 5.25) / l * 4.6]; }); });
    let a = await px(def[1][0], def[1][1]), bb = await px(def[2][0], def[2][1]); await tap(a[0], a[1]); await tap(bb[0], bb[1]);
    const m1 = (await call()).match; check(m1[m0.indexOf(1)] === 2 && m1[m0.indexOf(2)] === 1, tag + 'tapping two of your players swaps who they guard');
    // zone: drag a defender
    await pg.locator('.dock .seg button', { hasText: /^zone$/i }).click(); await pg.waitForTimeout(150);
    const z0 = await pg.evaluate('__sl.ui.zdraw[4].slice()'); a = await px(z0[0], z0[1]); const to = await px(z0[0] + 6, z0[1] + 5);
    await pg.mouse.move(a[0], a[1]); await pg.mouse.down(); await pg.mouse.move((a[0] + to[0]) / 2, (a[1] + to[1]) / 2, { steps: 4 }); await pg.mouse.move(to[0], to[1], { steps: 4 }); await pg.mouse.up(); await pg.waitForTimeout(150);
    c = await call(); const zz = c.zsp && c.zsp[c.zone] && c.zsp[c.zone][4]; check(zz && Math.abs(zz[0] - z0[0] - 6) < 1.5 && Math.abs(zz[1] - z0[1] - 5) < 1.5, tag + 'dragging a zone defender moves his spot');
    // box and 1: tap the man to chase
    await pg.locator('.dock .seg button', { hasText: /box and 1/i }).click(); await pg.waitForTimeout(150);
    const S2 = [-18, 21.5]; a = await px(S2[0], S2[1]); await tap(a[0], a[1]); c = await call(); check(c.chase === 1, tag + 'in Box and 1, tapping one of theirs makes him the man chased');
    // set it: the pointers go into the defense
    await pg.locator('.dock .seg button', { hasText: /^man$/i }).click(); await pg.waitForTimeout(100);
    await pg.getByText('Set it').click(); await pg.waitForTimeout(500); check(await pg.evaluate('__sl.state().V') === 'watch', tag + 'the call is set and the trip plays');
    const rep = await pg.evaluate('(function(){var r=__sl.state().G.hist;return r[r.length-1]})()'); check(rep && rep.sig !== undefined, tag + 'the trip is remembered with its fingerprint');
    await ctx.close();
  }
  console.log(errs.length ? 'PAGE ERRORS:\n' + errs.join('\n') : 'No page errors.'); await b.close(); process.exit(bad || errs.length ? 1 : 0);
})();
