// The V2 court (Try V2, src/court): plays in the real watch screen and on its own, on every phone size, with and without
// Reduce Motion, and stays out of V1's way.
// 1. Classic V1 (?v2=0, a test baseline only): a game against the computer never downloads court.js, and the watch screen draws the V1 board.
// 2. V2 (the default): a full game against the computer plays every possession on the V2 court (a WebGL canvas in the stage),
//    skipping and Next work, nothing errors, saved games never carry the recording, and leaving frees the court.
// 3. Real engine possessions (a made three, a miss off the rim, a layup, a block, a turnover, a foul, a jumper) drawn on all
//    9 screen sizes: no errors, the court fills its stage, every body is on screen at the shot.
// 4. Frame budget: the script time to build a frame (ten bodies, ball, hoop, crowd) on this machine.
// 5. Reduce Motion: the camera holds still through a shot. Shots are saved to the shots folder.
// node -r ./tests/serve.js tests/court.js [shots folder]
const { chromium } = require('playwright'), fs = require('fs'), path = require('path'), { execFileSync } = require('child_process');
const OUT = process.argv[2] || '/tmp/court'; fs.mkdirSync(OUT, { recursive: true });
execFileSync(process.execPath, [path.join(__dirname, 'court', 'gen.js')], { stdio: 'ignore' }); // tests/court/samples.js
const SIZES = [[320, 568], [360, 640], [375, 667], [360, 780], [390, 844], [412, 915], [430, 932], [768, 1024], [844, 390]];
const bad = []; const fail = (m) => { bad.push(m); console.log('FAIL ' + m); };
const plays = ['hpnr', 'pin', 'dnk', 'gng', 'post', 'iso', 'flare', 'horns'];

async function game(b, v2) {
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, reducedMotion: 'reduce' }), pg = await ctx.newPage(), errs = [], courtLoads = [];
  pg.on('pageerror', (e) => errs.push(String(e))); pg.on('request', (r) => { if (/\/court\.js/.test(r.url())) courtLoads.push(r.url()); });
  await pg.route('**/vendor/firebase-*', (r) => r.fulfill({ status: 200, contentType: 'application/javascript', body: '' }));
  await pg.goto('http://localhost:8765/index.html'); await pg.waitForFunction('window.__sl'); await pg.evaluate('localStorage.clear()');
  await pg.goto('http://localhost:8765/index.html?v2=' + (v2 ? 1 : 0)); await pg.waitForFunction('window.__sl');
  const V = () => pg.evaluate('__sl.state().V'), wait = (ms) => pg.waitForTimeout(ms);
  await pg.evaluate('__sl.ui.setup={lvl:1,n:5,teams:"deal"}; __sl.go("setup")'); await pg.locator('.foot .btn').click(); await wait(150);
  let g = 0, watched = 0, onCourt = 0, played = 0;
  while ((await V()) !== 'final' && g < 90) {
    g++; const v = await V();
    if (v === 'reveal' || v === 'teams') await pg.locator('.foot .btn').first().click();
    else if (v === 'off') { await pg.evaluate(`__sl.pick("${plays[g % plays.length]}")`); await pg.evaluate('__sl.run()'); }
    else if (v === 'def') { await pg.locator('.dock .seg button').nth(g % 4).click(); await pg.getByText('Set it').click(); }
    else if (v === 'watch') {
      watched++;
      if (v2) {
        const ok = await pg.waitForSelector('.stage .court2 canvas', { timeout: 10000 }).then(() => true, () => false); if (ok) onCourt++;
        if (watched === 2) { const rv = await pg.$('.stage .reveal'); if (rv) await rv.click(); await wait(1500); const st = await pg.evaluate('__sl.player && __sl.player().stats ? __sl.player().stats() : null'); if (st && st.frames > 10) played++; await pg.screenshot({ path: OUT + '/app-v2-playing.png' }); }
      } else if (await pg.$('.stage .court2')) fail('V1 watch screen drew the V2 court');
      await pg.evaluate('__sl.skip()'); await wait(80); if (watched === 2) await pg.screenshot({ path: OUT + '/app-' + (v2 ? 'v2' : 'v1') + '-result.png' }); await pg.evaluate('__sl.next()');
    }
    await wait(70);
  }
  const saved = await pg.evaluate('JSON.stringify(localStorage)');
  if ((await V()) !== 'final') fail((v2 ? 'V2' : 'V1') + ' game did not finish');
  if (/"rec"|\\"tracks\\"/.test(saved)) fail('a recording was saved to the phone');
  if (!v2 && courtLoads.length) fail('V1 downloaded court.js');
  if (v2 && onCourt !== watched) fail('V2: ' + onCourt + ' of ' + watched + ' possessions on the new court');
  if (v2 && !played) fail('V2: the court did not animate (no frames drawn while playing)');
  if (v2 && courtLoads.length !== 1) fail('V2: court.js loaded ' + courtLoads.length + ' times');
  if (v2 && (await pg.$('.court2'))) fail('V2: the court stayed after leaving the watch screen');
  errs.forEach((e) => fail((v2 ? 'V2' : 'V1') + ' page error: ' + e));
  console.log((v2 ? 'V2' : 'V1') + ' game: ' + watched + ' possessions watched' + (v2 ? ', ' + onCourt + ' on the V2 court' : '') + ', court.js requests ' + courtLoads.length);
  await ctx.close();
}

async function samples(b) {
  const S = (() => { const w = {}; new Function('window', fs.readFileSync(path.join(__dirname, 'court', 'samples.js'), 'utf8'))(w); return w.SAMPLES; })();
  for (const [w, h] of SIZES) {
    const ctx = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: w <= 430 ? 2 : 1 }), pg = await ctx.newPage(), errs = [];
    pg.on('pageerror', (e) => errs.push(String(e))); pg.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
    for (const s of S) {
      const sh = s.rec.flights.filter((f) => f.kind === 'shot').pop(), t = sh ? sh.t0 + 0.05 : s.rec.dur - 0.3;
      await pg.goto(`http://localhost:8765/tests/court/index.html?s=${s.k}&t=${t.toFixed(2)}`); await pg.waitForSelector('body[data-ready]', { timeout: 15000 });
      const r = await pg.evaluate(() => { const st = document.getElementById('stage').getBoundingClientRect(), cv = document.querySelector('#stage canvas').getBoundingClientRect(); return { st: [st.width, st.height], cv: [cv.width, cv.height], sw: document.documentElement.scrollWidth }; });
      if (Math.abs(r.cv[0] - r.st[0]) > 1 || Math.abs(r.cv[1] - r.st[1]) > 1) fail(`${w}x${h} ${s.k}: canvas ${r.cv} does not fill the stage ${r.st}`);
      if (r.sw > w + 1) fail(`${w}x${h} ${s.k}: page scrolls sideways`);
      const off = await pg.evaluate(() => (window.__courtL ? window.__courtL.num.filter((t) => t.x < -4 || t.x > innerWidth + 4).length : 0));
      if (off) fail(`${w}x${h} ${s.k}: ${off} players off screen at the shot`);
      if (s.k === 'three' || w === 320 || w === 844) await (await pg.$('#stage')).screenshot({ path: `${OUT}/${s.k}-${w}x${h}.png` });
    }
    errs.forEach((e) => fail(`${w}x${h} page error: ${e}`));
    await ctx.close();
  }
  console.log('samples: ' + S.length + ' possessions on ' + SIZES.length + ' sizes');
}

async function budget(b, calm, retry) {
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, reducedMotion: calm ? 'reduce' : 'no-preference' }), pg = await ctx.newPage();
  await pg.goto(`http://localhost:8765/tests/court/index.html?s=three${calm ? '&calm=1' : ''}`); await pg.waitForSelector('body[data-ready]');
  await pg.waitForSelector('body[data-done]', { timeout: 30000 }).catch(() => fail('the possession never finished playing'));
  const st = await pg.evaluate('P.stats()'), fx = await pg.evaluate('FX');
  console.log((calm ? 'Reduce Motion' : 'full motion') + `: ${st.frames} frames, building ${(st.ms - st.render).toFixed(2)} ms + software render ${st.render.toFixed(2)} ms a frame on average, worst ${st.worst.toFixed(1)} ms, zoom ${st.zoom.toFixed(2)}, sounds ${fx.join(' ')}`);
  if (st.frames < 60) fail('too few frames drawn: ' + st.frames);
  const own = st.ms - st.render; // building the frame (bodies, ball, hoop, labels); the GPU's share is not measurable in this software renderer
  if (own > 5 && !retry) { console.log('  over budget once: measuring again (a shared machine is noisy)'); await ctx.close(); return budget(b, calm, true); }
  if (own > 5) fail(`building a frame took ${own.toFixed(2)} ms on average (budget 5 ms here, a third of a 60 fps frame)`);
  if (calm && st.zoom > 1.001) fail('Reduce Motion: the camera zoomed to ' + st.zoom.toFixed(2));
  if (!fx.includes('shot') || !fx.includes('make')) fail('sounds missing: ' + fx.join(' '));
  await ctx.close();
}

async function hooks(b) { // the slow-mo replay hook: asked at the end, Skip during it ends the trip once even if the replay never says done
  const pg = await b.newPage({ viewport: { width: 390, height: 844 } }); await pg.goto('http://localhost:8765/tests/court/index.html?s=three&clip=1&hook=1'); await pg.waitForSelector('body[data-ready]');
  for (let k = 0; k < 400; k++) { const r = await pg.evaluate('P.tick(1/30), window.REPLAYS || 0'); if (r) break; }
  const mid = await pg.evaluate('[window.REPLAYS || 0, window.DONES || 0, !!document.getElementById("mockrep")]');
  if (mid[0] !== 1 || mid[1] !== 0 || !mid[2]) fail('replay hook: expected one replay on screen and no end yet, got ' + JSON.stringify(mid));
  await pg.evaluate('P.skip(); P.skip();'); const end = await pg.evaluate('[window.DONES || 0, !!document.getElementById("mockrep")]');
  if (end[0] !== 1 || end[1]) fail('replay hook: Skip should end the trip exactly once and take the replay down, got ' + JSON.stringify(end));
  // a foul with no shot: the call-out names the fouled player
  await pg.goto('http://localhost:8765/tests/court/index.html?s=ft&clip=1'); await pg.waitForSelector('body[data-ready]'); let saw = '';
  for (let k = 0; k < 400 && !saw; k++) saw = await pg.evaluate('P.tick(1/30), window.__courtL && __courtL.call.visible && /FOUL/.test(__courtL.call.text) ? __courtL.call.text : (document.body.dataset.done ? "end" : "")');
  if (!/FOUL/.test(saw)) fail('a shooting foul never showed its call-out');
  await pg.close(); console.log('replay hook and foul call-out checked');
}

(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  await game(b, false); await game(b, true); await hooks(b); await samples(b); await budget(b, false); await budget(b, true);
  await b.close();
  console.log(bad.length ? bad.length + ' problems' : 'V2 court: all checks pass');
  process.exitCode = bad.length ? 1 : 0;
})();
