// Accessibility on every main screen, at three sizes: axe-core finds no serious problem (contrast, names, labels, nested buttons),
// and every control takes a 44 px tap (Apple's minimum; an invisible pad counts, see index.html). Runs with Reduce Motion on.
// node -r ./tests/serve.js tests/a11y.js [shots dir]
const { chromium } = require('playwright');
const fs = require('fs');
const AXE = fs.readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');
const OUT = process.argv[2] || '/tmp/shots'; fs.mkdirSync(OUT, { recursive: true });
(async () => {
  const b = await chromium.launch(); let bad = 0;
  for (const SIZE of [[390, 844], [320, 568], [844, 390]]) {
  const ctx = await b.newContext({ viewport: { width: SIZE[0], height: SIZE[1] }, hasTouch: true, isMobile: true, reducedMotion: 'reduce' });
  const pg = await ctx.newPage(), errs = [];
  pg.on('pageerror', e => errs.push('pageerror ' + e));
  pg.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') errs.push(m.type() + ' ' + m.text().slice(0, 200)); });
  await pg.route('**/vendor/firebase-*', r => r.fulfill({ status: 200, contentType: 'application/javascript', body: '' }));
  await pg.goto('http://localhost:8765/index.html'); await pg.waitForFunction('window.__sl'); await pg.evaluate(() => localStorage.clear()); await pg.reload(); await pg.waitForFunction('window.__sl'); await pg.waitForTimeout(1200);
  const audit = async (name) => {
    await pg.waitForTimeout(700);
    await pg.screenshot({ path: OUT + '/' + name + '_' + SIZE.join('x') + '.png' });
    const r = await pg.evaluate(async (src) => {
      if (!window.axe) eval(src);
      const res = await axe.run(document, { resultTypes: ['violations'] }); res.violations = res.violations.filter(v => (v.impact === 'serious' || v.impact === 'critical'));
      const v = res.violations.map(v => v.id + ' (' + v.impact + ') x' + v.nodes.length + ': ' + v.nodes.slice(0, 4).map(n => n.target.join(' ') + (n.any[0] && n.any[0].message ? ' [' + n.any[0].message.slice(0, 90) + ']' : '')).join(' | '));
      const small = [...document.querySelectorAll('button, a[href], select, [role=button], .chip, .dk')].filter(e => !e.closest('.pl') || !e.classList.contains('nm')) /* an auction name: the whole row takes the tap */.filter(e => { const r = e.getBoundingClientRect(); const cs = getComputedStyle(e); return r.width && r.height && cs.visibility !== 'hidden' && (function(){const a=getComputedStyle(e,'::after');const pad=a.content!=='none'&&a.position==='absolute';const w=Math.max(r.width,pad?parseFloat(a.width)||0:0),hh=Math.max(r.height,pad?parseFloat(a.height)||0:0);return w<44||hh<44})(); })
        .map(e => { const r = e.getBoundingClientRect(); return (e.className || e.tagName) + '"' + (e.getAttribute('aria-label') || e.textContent).trim().slice(0, 18) + '" ' + Math.round(r.width) + 'x' + Math.round(r.height); });
      return { v, small };
    }, AXE);
    const where = SIZE.join('x') + ' ' + name; r.v.forEach(x => { bad++; console.log(where + ': ' + x); }); if (r.small.length) { bad++; console.log(where + ': under 44 px: ' + [...new Set(r.small)].join('; ')); }
  };
  const S = (f, a) => pg.evaluate(f, a);
  await audit('home');
  await S(() => __sl.go('learn')); await audit('learn');
  await S(() => { __sl.ui.setup = { lvl: 1, n: 5, teams: 'deal', fmt: 'q4' }; __sl.go('setup'); }); await audit('setup');
  await S(() => __sl.practice('off')); await audit('off');
  await S(() => document.querySelector('.dock > .btn.go').click()); await pg.waitForTimeout(1500); await audit('watch');
  await S(() => __sl.skip()); await pg.waitForTimeout(1500); await audit('result');
  await S(() => __sl.practice('def')); await audit('def');
  await S(() => __sl.practice('auc')); await audit('auction');
  await S(() => __sl.practice('off')); await S(() => document.querySelector('.hand .pc.new').click()); await audit('draw');
  await S(() => __sl.go('games')); await audit('games');
  await S(() => __sl.go('friend')); await audit('friend');
  // 4th quarter
  await S(() => { __sl.practice('off'); const G = __sl.state().G; G.fmt = 'q4'; G.pos = G.total; window.Coach.v2.q4Start(G); __sl.go('plan'); }); await audit('plan');
  await S(() => [...document.querySelectorAll('.foot .btn')].pop().click()); await pg.waitForTimeout(2500); await audit('live');
  const real = errs.filter(e => !/GL Driver|GPU stall|WebGL/.test(e)); if (real.length) { bad++; console.log(SIZE.join('x') + ' console errors:\n  ' + real.join('\n  ')); }
  await ctx.close();
  }
  console.log(bad ? bad + ' accessibility check(s) failed.' : 'All accessibility checks pass.'); process.exitCode = bad ? 1 : 0; await b.close();
})();
