// The iPhone app's native bits (native.js and its hooks in app.js), with a stand-in for Capacitor's plugins:
// the launch screen goes away after the first paint, the status bar is set, pinch-zoom is off in the app only,
// Share result uses the phone's share sheet, coming back to the app re-checks friend games and resets the sound,
// and a link into the app opens that game. Then the same on the website, with no Capacitor at all.
// Serve the repo first: python3 -m http.server 8765. node tests/native.js
const { chromium } = require('playwright');
const FAKE_CAP = `(function () {
  var calls = window.__capCalls = [], subs = window.__capSubs = {};
  function rec(pl, fn) { return function (a) { calls.push([pl, fn, a]); return Promise.resolve({}); }; }
  window.Capacitor = { isNativePlatform: function () { return true; }, getPlatform: function () { return 'ios'; }, Plugins: {
    Haptics: { impact: rec('Haptics', 'impact'), notification: rec('Haptics', 'notification') },
    StatusBar: { setStyle: rec('StatusBar', 'setStyle'), setOverlaysWebView: rec('StatusBar', 'setOverlaysWebView') },
    SplashScreen: { hide: rec('SplashScreen', 'hide') },
    Share: { share: rec('Share', 'share') },
    Keyboard: { addListener: function (ev, fn) { (subs[ev] = subs[ev] || []).push(fn); return Promise.resolve({ remove: function () {} }); } },
    App: { addListener: function (ev, fn) { (subs[ev] = subs[ev] || []).push(fn); return Promise.resolve({ remove: function () {} }); } } } };
})();`;
// a stand-in for the game server (as in tests/games.js), empty: an opened code is looked up and not found
const FAKE = `window.firebase = { apps: [], initializeApp: function () { this.apps.push(1); }, database: function () { return { ref: function (path) {
  var timer = null, last;
  return { on: function (ev, cb) { function tick() { window.__fbGet(path).then(function (v) { if (v !== last) { last = v; cb({ val: function () { return v; } }); } }); } tick(); timer = setInterval(tick, 120); },
    off: function () { clearInterval(timer); }, once: function () { return window.__fbGet(path).then(function (v) { return { val: function () { return v; } }; }); },
    transaction: function (fn, done) { window.__fbGet(path).then(function (cur) { var r = fn(cur); if (r === undefined) { if (done) done(null, false, { val: function () { return cur; } }); return; } window.__fbSet(path, r).then(function () { if (done) done(null, true, { val: function () { return r; } }); }); }); } };
} }; } };`;
let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
(async () => {
  const b = await chromium.launch(), errs = [];
  async function page(native) {
    const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, reducedMotion: 'reduce' }), pg = await ctx.newPage();
    pg.on('pageerror', e => errs.push(String(e)));
    if (native) await pg.addInitScript(FAKE_CAP); else await pg.addInitScript('window.__clip = []; try { Object.defineProperty(navigator, "share", { value: undefined, configurable: true }); Object.defineProperty(navigator, "clipboard", { value: { writeText: function (t) { window.__clip.push(t); return Promise.resolve(); } }, configurable: true }); } catch (e) {}');
    await pg.exposeFunction('__fbGet', () => null); await pg.exposeFunction('__fbSet', () => {});
    await pg.route('**/vendor/firebase-*', r => r.fulfill({ status: 200, contentType: 'application/javascript', body: r.request().url().indexOf('app-compat') >= 0 ? FAKE : '' }));
    await pg.goto('http://localhost:8765/index.html'); await pg.waitForFunction('window.__sl'); await pg.waitForTimeout(300); return pg;
  }
  const calls = (pg, pl, fn) => pg.evaluate(([pl, fn]) => window.__capCalls.filter(c => c[0] === pl && (!fn || c[1] === fn)), [pl, fn]);
  async function playToFinal(pg) {
    await pg.evaluate('localStorage.clear(); __sl.ui.setup = { lvl: 1, n: 5, teams: "deal" }; __sl.go("setup")'); await pg.locator('.foot .btn').click(); await pg.waitForTimeout(100);
    for (let g = 0; g < 200; g++) { const v = await pg.evaluate('__sl.state().V'); if (v === 'final') return true;
      if (v === 'teams' || v === 'reveal') await pg.locator('.foot .btn.go').click(); else if (v === 'off') await pg.evaluate('__sl.run()'); else if (v === 'def') await pg.getByText('Set it').click(); else if (v === 'watch') { await pg.evaluate('__sl.skip()'); await pg.waitForTimeout(40); await pg.evaluate('__sl.next()'); } await pg.waitForTimeout(50); }
    return false;
  }

  // ---- inside the app ----
  const A = await page(true);
  ok(await A.evaluate('!!(window.SLNative && SLNative.native)'), 'native.js sees the app');
  ok((await calls(A, 'SplashScreen', 'hide')).length === 1, 'launch screen hidden once, after the first screen painted');
  ok((await calls(A, 'StatusBar', 'setStyle'))[0][2].style === 'DARK', 'status bar set to light text');
  ok(/user-scalable=no/.test(await A.evaluate('document.querySelector("meta[name=viewport]").content')), 'pinch-zoom off in the app');
  ok(await A.evaluate('document.documentElement.classList.contains("native")'), 'html carries the native class');
  ok(await playToFinal(A), 'played a computer game to the final screen');
  const sb = A.getByRole('button', { name: 'Share result' }); ok(await sb.count() === 1, 'final screen offers Share result');
  const box = await sb.boundingBox(); ok(box && box.height >= 44, 'Share result is a full-size tap target');
  await A.waitForTimeout(400); await sb.click(); await A.waitForTimeout(150);
  const sh = await calls(A, 'Share', 'share'); ok(sh.length === 1, 'Share result opens the phone share sheet');
  const sc = await A.evaluate('__sl.state().G.score'); ok(sh[0] && new RegExp('\\b(' + sc[0] + '-' + sc[1] + '|' + sc[1] + '-' + sc[0] + ')\\b').test(sh[0][2].text) && /sideline-dys\.pages\.dev/.test(sh[0][2].url), 'shared text has the final score and the website link');
  ok(sh[0] && !/\?g=/.test(sh[0][2].url), 'a shared result carries no game code');
  ok((await calls(A, 'Haptics')).length > 0, 'taps reach the Haptics plugin');
  // background and back: nothing breaks, the sound context is rebuilt when the phone interrupted it
  await A.evaluate('__sl.go("home")'); await A.waitForTimeout(100);
  await A.evaluate(() => { window.__capSubs.appStateChange.forEach(f => f({ isActive: false })); });
  await A.evaluate(() => { const real = Date.now; Date.now = () => real() + 60000; window.__capSubs.appStateChange.forEach(f => f({ isActive: true })); Date.now = real; });
  await A.waitForTimeout(150); ok(await A.evaluate('__sl.state().V') === 'home', 'coming back to the app leaves the screen alone');
  // a link into the app opens that friend game
  await A.evaluate(() => window.__capSubs.appUrlOpen.forEach(f => f({ url: 'sideline://open?g=qwer' })));
  await A.waitForTimeout(500); const err = await A.evaluate('__sl.ui.err');
  ok(/QWER/.test(err || ''), 'a game link looks up that game (' + err + ')');
  await A.evaluate('__sl.ui.err = ""'); await A.evaluate(() => window.__capSubs.appUrlOpen.forEach(f => f({ url: 'https://example.com/?x=1' })));
  await A.waitForTimeout(200); ok(!(await A.evaluate('__sl.ui.err')), 'a link with no game code is ignored');

  // the privacy policy is one tap from How it works, and the page itself is there
  await A.evaluate('__sl.go("home")'); await A.waitForTimeout(450); await A.getByRole('button', { name: 'How it works' }).click(); await A.waitForTimeout(200);
  const pl = A.locator('#overlay a', { hasText: 'Privacy policy' }); ok(await pl.count() === 1 && /privacy\.html$/.test(await pl.getAttribute('href')), 'How it works links the privacy policy');
  const pr = await A.evaluate('fetch("/privacy.html").then(function(r){return r.ok?r.text():""})'); ok(/no tracking/i.test(pr), 'privacy.html is served'); // fetched by the page, so tests/serve.js can answer it

  // the keyboard: the web view does not shrink for it, so a low text box must still end up above it
  await A.keyboard.press('Escape'); await A.evaluate('__sl.ui.setup={lvl:1,n:5,teams:"deal"}; __sl.go("setup")'); await A.locator('.foot .btn').click(); await A.waitForTimeout(450);
  await A.evaluate('__sl.openDraw(null)'); await A.waitForTimeout(300);
  const name = A.locator('.dock input.txt').first(); ok(await name.count() === 1, 'draw screen has the play name box');
  const r0 = await name.boundingBox(); console.log('     name box bottom before keyboard: ' + Math.round(r0.y + r0.height));
  await name.focus(); await A.evaluate(() => window.__capSubs.keyboardWillShow.forEach(f => f({ keyboardHeight: 336 }))); await A.waitForTimeout(150);
  let r = await name.boundingBox(); ok(r && r.y + r.height <= 844 - 336, 'play name box sits above the keyboard (' + Math.round(r.y + r.height) + ' vs ' + (844 - 336) + ')');
  await A.evaluate(() => window.__capSubs.keyboardWillHide.forEach(f => f())); await A.waitForTimeout(100);
  ok(await A.evaluate(() => !document.documentElement.classList.contains('kb') && !document.querySelector('[data-kb-pad]')), 'keyboard gone: the extra room is taken back');
  await A.evaluate(() => window.__capSubs.keyboardWillShow.forEach(f => f({ keyboardHeight: 336 })));
  await A.waitForTimeout(80); const ov = await A.evaluate('getComputedStyle(document.getElementById("overlay")).paddingBottom'); ok(ov === '336px', 'a sheet rides above the keyboard (' + ov + ')');
  await A.evaluate(() => window.__capSubs.keyboardWillHide.forEach(f => f()));

  // ---- on the website ----
  const W = await page(false);
  ok(await W.evaluate('!!window.SLNative && !SLNative.native'), 'website: native.js loads and stays out of the way');
  ok(!/user-scalable/.test(await W.evaluate('document.querySelector("meta[name=viewport]").content')), 'website keeps pinch-zoom');
  ok(await playToFinal(W), 'website: played to the final screen');
  await W.waitForTimeout(400); await W.getByRole('button', { name: 'Share result' }).click(); await W.waitForTimeout(200);
  ok((await W.evaluate('window.__clip')).length === 1, 'website with no share sheet copies the result');
  ok(await W.getByText('Copied. Paste it into a message.').count() === 1, 'and says so');

  ok(errs.length === 0, 'no page errors' + (errs.length ? ': ' + errs.join(' | ') : ''));
  await b.close(); console.log(fails ? fails + ' FAILED' : 'all native checks passed'); process.exit(fails ? 1 : 0);
})();
