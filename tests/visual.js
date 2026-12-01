// Visual QA across phone sizes. Walks every screen at a matrix of viewports, saves a screenshot of each, and checks
// the layout: nothing wider than the screen, the main button on screen, no clipped labels, tap targets big enough.
// Serve the repo first: python3 -m http.server 8765
// node tests/visual.js [shots folder] [viewport filter, e.g. 320 or land]
const { chromium } = require('playwright'), fs = require('fs');
const OUT = process.argv[2] || '/tmp/visual', ONLY = process.argv[3] || '';
fs.mkdirSync(OUT, { recursive: true });
const VIEWPORTS = [
  ['320x568', 320, 568, 'iPhone SE 1st gen, small Android'],
  ['360x640', 360, 640, 'small Android'],
  ['375x667', 375, 667, 'iPhone SE 2nd and 3rd gen'],
  ['360x780', 360, 780, 'tall narrow Android'],
  ['390x844', 390, 844, 'iPhone 12 to 15'],
  ['412x915', 412, 915, 'Pixel, Galaxy S'],
  ['430x932', 430, 932, 'iPhone Pro Max'],
  ['768x1024', 768, 1024, 'iPad portrait'],
  ['land844x390', 844, 390, 'phone held sideways']
].filter(v => !ONLY || v[0].indexOf(ONLY) >= 0);

// the checks, run inside the page
const AUDIT = () => {
  const W = innerWidth, H = innerHeight, out = [], seen = new Set();
  const vis = el => { const s = getComputedStyle(el); if (s.display === 'none' || s.visibility === 'hidden' || +s.opacity === 0) return false; const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
  const scrollsTo = el => { for (let p = el.parentElement; p; p = p.parentElement) { const o = getComputedStyle(p).overflowY; if ((o === 'auto' || o === 'scroll') && p.scrollHeight > p.clientHeight + 1) return true; } return false; };
  const name = el => (el.className && typeof el.className === 'string' ? el.tagName.toLowerCase() + '.' + el.className.trim().split(/\s+/).join('.') : el.tagName.toLowerCase()) + (el.textContent ? ' "' + el.textContent.trim().slice(0, 24) + '"' : '');
  const push = (k, el, extra) => { const key = k + name(el); if (seen.has(key)) return; seen.add(key); out.push(k + ': ' + name(el) + (extra ? ' ' + extra : '')); };
  if (document.documentElement.scrollWidth > W + 1) out.push('page scrolls sideways: ' + document.documentElement.scrollWidth + ' > ' + W);
  const scopes = [document.querySelector('#app'), document.querySelector('.foot'), document.querySelector('#overlay.show'), document.querySelector('.coach')].filter(Boolean);
  scopes.forEach(sc => sc.querySelectorAll('*').forEach(el => {
    if (!vis(el) || el.closest('.hand,.chips.scroll')) return; const r = el.getBoundingClientRect();
    if (r.right > W + 1 || r.left < -1) push('off screen sideways', el, Math.round(r.left) + '..' + Math.round(r.right));
    const s = getComputedStyle(el);
    if ((s.textOverflow === 'ellipsis' || s.webkitLineClamp !== 'none' && s.webkitLineClamp) && (el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 2) && el.textContent.trim()) push('clipped text', el);
    if (el.matches('button, .pc, .tile, .pl[onclick], .box.tap') && !el.closest('.bid') && (r.height < 32 || r.width < 32)) push('small tap target', el, Math.round(r.width) + 'x' + Math.round(r.height));
    if (el.matches('button, input, .pc, .chip') && sc.id === 'app') { const cx = r.left + r.width / 2, cy = r.top + r.height / 2; if (cy > 0 && cy < H && cx > 0 && cx < W) { const hit = document.elementFromPoint(cx, cy); if (hit && hit.closest('.foot') && !scrollsTo(el)) push('covered by the bottom bar', el); } }
  }));
  const go = [...document.querySelectorAll('.btn.go')].filter(vis);
  go.forEach(b => { const r = b.getBoundingClientRect(); if (r.bottom > H + 1 && !b.closest('#screen:not(.scene)')) push('main button below the screen', b, Math.round(r.bottom) + ' > ' + H); });
  // text that sits on top of other text (stage pills over each other, tray over the court labels is fine)
  const pills = [...document.querySelectorAll('.stage .tl, .stage .tr, .stage .bl > *')].filter(vis).map(e => [e, e.getBoundingClientRect()]);
  for (let i = 0; i < pills.length; i++) for (let j = i + 1; j < pills.length; j++) { const a = pills[i][1], b = pills[j][1]; if (a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom) push('overlap', pills[i][0], 'with ' + name(pills[j][0])); }
  const dock = document.querySelector('.dock'); if (dock && !dock.classList.contains('scroll')) { const bl = document.querySelector('.stage .bl'); if (bl && vis(bl)) { const a = bl.getBoundingClientRect(), d = dock.getBoundingClientRect(); if (a.bottom > d.top + 1 && a.right > d.left + 1) push('stage pill under the tray', bl); } }
  const cv = document.querySelector('.stage canvas'); if (cv) { const st = cv.parentNode.getBoundingClientRect(), r = cv.getBoundingClientRect(); out.push('court ' + Math.round(r.width) + 'x' + Math.round(r.height) + ' in stage ' + Math.round(st.width) + 'x' + Math.round(st.height)); }
  return out;
};

(async () => {
  const b = await chromium.launch(), report = [];
  for (const [vid, w, hgt, label] of VIEWPORTS) {
    const ctx = await b.newContext({ viewport: { width: w, height: hgt }, deviceScaleFactor: 1, isMobile: w < 700 && hgt > w, hasTouch: true, reducedMotion: 'reduce' }), pg = await ctx.newPage(), errs = [];
    pg.on('pageerror', e => errs.push(String(e)));
    await pg.route('**/*gstatic.com/firebasejs/**', r => r.fulfill({ status: 200, contentType: 'application/javascript', body: '' }));
    await pg.goto('http://localhost:8765/index.html'); await pg.waitForFunction('window.__sl'); await pg.evaluate('localStorage.clear(); localStorage.setItem("sideline.sound","false")');
    const wait = ms => pg.waitForTimeout(ms);
    const shot = async (n) => { await wait(140); const a = await pg.evaluate(AUDIT); report.push([vid, n, a]); await pg.screenshot({ path: `${OUT}/${vid}_${n}.png` }); };
    const tap = async sel => { await pg.locator(sel).first().evaluate(e => e.click()); await wait(160); };
    const ev = s => pg.evaluate(s);
    await ev('__sl.go("home")'); await wait(400); await shot('01_home');
    await ev('localStorage.setItem("sl2.learn", JSON.stringify({first:1,spots:1}))'); await ev('__sl.go("learn")'); await wait(200); await shot('02_learn');
    await ev('__sl.lesson("draw")'); await wait(500); await shot('03_lesson_note');
    await tap('.hand .pc.new'); await wait(500); await shot('04_lesson_draw');
    await ev('__sl.learn().stop(false); __sl.practice("def")'); await wait(300); await ev('__sl.lesson("defense")'); await wait(300); await ev('__sl.learn().step(4)'); await tap('.dk >> nth=0'); await wait(300); await shot('05_lesson_sheet'); await ev('__sl.learn().stop(false)'); await ev('document.querySelector("#overlay").click()');
    await ev('__sl.go("home")'); await ev('__sl.ui.setup={lvl:1,n:5,teams:"deal"}; __sl.go("setup")'); await wait(150); await shot('06_setup');
    await tap('.foot .btn'); await wait(150); await shot('07_teams');
    await tap('.foot .btn'); await wait(500);
    let v = await ev('__sl.state().V');
    if (v !== 'off') { await tap('.dock .btn.go'); await ev('__sl.skip()'); await wait(200); await ev('__sl.next()'); await wait(400); }
    await shot('08_offense');
    await tap('.dkrow .dk >> nth=0'); await shot('09_plays_sheet'); await ev('document.querySelector("#overlay").click()'); await wait(150);
    await tap('.dkrow .dk >> nth=1'); await shot('10_lineup_sheet'); await ev('document.querySelector("#overlay").click()'); await wait(150);
    await tap('.dkrow .dk >> nth=2'); await shot('11_fallback_sheet'); await ev('document.querySelector("#overlay").click()'); await wait(150);
    await tap('.pc.new'); await wait(200); await shot('12_draw_start');
    await tap('.chip.dash'); await shot('13_draw_step');
    await tap('#hud .back'); await wait(300);
    await ev('__sl.run()'); await wait(1900); await shot('14_watch_live');
    await ev('__sl.skip()'); await wait(400); await shot('15_watch_result');
    await ev('__sl.next()'); await wait(500); v = await ev('__sl.state().V');
    if (v === 'def') { await shot('16_defense'); await tap('.dkrow .dk >> nth=0'); await shot('17_matchups_sheet'); await ev('document.querySelector("#overlay").click()'); await wait(150);
      await tap('.dock .seg button >> nth=1'); await shot('18_defense_zone'); }
    // late game spots
    await ev('(function(){var G=__sl.state().G;G.pos=G.total-1;G.off=0;G.score=[20,23];__sl.go("off")})()'); await wait(400); await shot('19_late_offense');
    await ev('(function(){var G=__sl.state().G;G.phase="play";G.pos=G.total-1;G.off=1;G.score=[23,21];__sl.go("def")})()'); await wait(400); await shot('20_late_defense');
    // final, with a filled history
    await ev('(function(){var s=__sl.state(),G=s.G;G.phase="final";G.score=[24,19];__sl.go("final")})()'); await wait(400); await shot('21_final');
    await pg.screenshot({ path: `${OUT}/${vid}_21_final_full.png`, fullPage: true });
    // auction
    await ev('__sl.ui.setup={lvl:1,n:5,teams:"auction"}; __sl.go("setup")'); await wait(100); await tap('.foot .btn'); await wait(300); await shot('22_auction');
    await ev('__sl.lock()'); await wait(400); await shot('23_reveal');
    // a lesson in the auction
    await ev('__sl.lesson("auction")'); await wait(300); await ev('__sl.learn().step(2)'); await wait(300); await shot('24_lesson_auction'); await ev('__sl.learn().stop(false)');
    await ev('localStorage.setItem("sl2.turns", JSON.stringify([{code:"ABCD",me:0,at:Date.now()-864e5}]))');
    await ev('__sl.go("friend")'); await wait(200); await shot('25_friend');
    await ev('__sl.go("home")'); await wait(200); await tap('.icons .btn >> text=How it works'); await shot('26_how_sheet');
    await ev('__sl.go("home")'); await wait(300); await shot('27_home_games');
    await ev('__sl.go("games")'); await wait(300); await shot('28_games');
    await tap('.glist >> nth=1 >> .gmain >> nth=0'); await wait(300); await shot('29_game_card');
    await ev('__sl.go("games")'); await wait(200); await tap('.gr .more >> nth=0'); await wait(300); await shot('30_game_more');
    if (errs.length) report.push([vid, 'errors', errs]);
    await ctx.close();
  }
  await b.close();
  const lines = []; report.forEach(([vid, n, a]) => { const bad = a.filter(x => !/^court /.test(x)); lines.push(vid + ' ' + n + (bad.length ? '\n   ' + bad.join('\n   ') : ' ok') + (a.find(x => /^court /.test(x)) ? '   [' + a.find(x => /^court /.test(x)) + ']' : '')); });
  fs.writeFileSync(OUT + '/report.txt', lines.join('\n')); console.log(lines.join('\n'));
})();
