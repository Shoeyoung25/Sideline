// The V2 engine in the real page: on for everyone by default (Dec 3 2026), and nothing saved turns it off; a full game against the computer plays through
// with the named actions in the playbook, the game remembers its engine, and ?engine=1 (a test baseline for one page load) puts V1 back exactly.
// node -r ./tests/serve.js tests/engine2web.js
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch(), pg = await (await b.newContext({ viewport: { width: 390, height: 800 }, reducedMotion: 'reduce' })).newPage(), errs = [];
  const fail = (m) => errs.push(m); pg.on('pageerror', e => fail(String(e)));
  await pg.route('**/vendor/firebase-*', r => r.fulfill({ status: 200, contentType: 'application/javascript', body: '' }));
  await pg.goto('http://localhost:8765/index.html'); await pg.waitForFunction('window.__sl'); await pg.evaluate('localStorage.clear()');
  await pg.evaluate('localStorage.setItem("sl2.engine","false")'); // an old per-phone switch left off: no longer read
  await pg.goto('http://localhost:8765/index.html'); await pg.waitForFunction('window.__sl');
  const on = await pg.evaluate('[BBEngine.REAL, Coach.PLAYS.some(function(p){return p.id==="spain"}), Coach.LOOKS.length]');
  if (!on[0] || !on[1] || on[2] !== 11) fail('the V2 engine is not on by default: ' + JSON.stringify(on));
  await pg.goto('http://localhost:8765/index.html?engine=1'); await pg.goto('http://localhost:8765/index.html'); await pg.waitForFunction('window.__sl');
  if (!(await pg.evaluate('BBEngine.REAL'))) fail('?engine=1 was kept after a reload (it must last one page load only)');
  const V = () => pg.evaluate('__sl.state().V'), wait = ms => pg.waitForTimeout(ms), plays = ['spain', 'ghost', 'chicago', 'floppy', 'hammer', 'hpnr', 'pin'];
  await pg.evaluate('__sl.go("home")'); await pg.evaluate('__sl.ui.setup={lvl:2,n:5,teams:"deal"}; __sl.go("setup")'); await pg.locator('.foot .btn').click(); await wait(120);
  let g = 0;
  while (await V() !== 'final' && g < 90) { g++; const v = await V();
    if (v === 'reveal' || v === 'teams') await pg.locator('.foot .btn').first().click();
    else if (v === 'off') { await pg.evaluate(`__sl.pick("${plays[g % plays.length]}")`); await pg.evaluate('__sl.run()'); }
    else if (v === 'def') { await pg.locator('.dock .seg button').nth(g % 4).click(); await pg.getByText('Set it').click(); }
    else if (v === 'watch') { await pg.evaluate('__sl.skip()'); await wait(60); await pg.evaluate('__sl.next()'); }
    await wait(60); }
  const G = await pg.evaluate('(function(){var G=__sl.state().G;return {score:G.score,phase:G.phase,rv:G.rv,starts:(G.hist||[]).length}})()');
  console.log('V2 game: ' + JSON.stringify(G));
  if (G.phase !== 'final' || G.rv !== true) fail('the V2 game did not finish, or did not remember its engine: ' + JSON.stringify(G));
  await pg.goto('http://localhost:8765/index.html?engine=1'); await pg.waitForFunction('window.__sl');
  const off = await pg.evaluate('[BBEngine.REAL, Coach.PLAYS.length, Coach.LOOKS.length, Coach.TABLE.hpnr.length]');
  if (off[0] || off[1] !== 12 || off[2] !== 9 || off[3] !== 9) fail('?engine=1 did not put V1 back: ' + JSON.stringify(off));
  console.log(errs.length ? 'FAIL\n' + errs.join('\n') : 'The V2 engine switch works in the page.'); process.exitCode = errs.length ? 1 : 0; await b.close();
})();
