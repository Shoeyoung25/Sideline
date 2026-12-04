// Every lesson, start to finish, with real taps and drags on the real screens, at three phone sizes.
// Checks that each step finds what it points at, that each "try it" step moves on when the player does it,
// that the coach's note stays on screen and off the thing it points at, and that finishing marks the lesson done.
// Serve the repo first: python3 -m http.server 8765. node tests/learn.js [shots dir]
const { chromium } = require('playwright');
const OUT = process.argv[2] || '/tmp/shots';
const SIZES = [[390, 800, 'phone'], [320, 568, 'small'], [844, 390, 'sideways']];
(async () => {
  const fs = require('fs'); fs.mkdirSync(OUT, { recursive: true });
  const b = await chromium.launch(); let bad = 0; const warn = [];
  for (const [w, hgt, tag] of SIZES) {
    const pg = await (await b.newContext({ viewport: { width: w, height: hgt }, hasTouch: false })).newPage(), errs = [];
    pg.on('pageerror', e => errs.push(String(e))); await pg.route('**/vendor/firebase-*', r => r.fulfill({ status: 200, contentType: 'application/javascript', body: '' }));
    await pg.goto('http://localhost:8765/index.html'); await pg.waitForFunction('window.__sl && window.BB && BB.LESSONS'); await pg.waitForTimeout(500);
    await pg.evaluate(() => localStorage.clear()); await pg.reload(); await pg.waitForFunction('window.__sl'); await pg.waitForTimeout(500);
    const fresh = await pg.evaluate(() => { const g = document.querySelector('.dock.home .btn.go'); return g && g.textContent; });
    if (fresh !== 'Start here') { bad++; console.log(tag + ': a new player\'s home button says "' + fresh + '", not Start here'); }
    const ids = await pg.evaluate(() => BB.LESSONS.map(L => L.id));
    const st = () => pg.evaluate(() => __sl.learn().active());
    const click = async (sel, text) => { const ok = await pg.evaluate(([s, t]) => { const L = [...document.querySelectorAll(s)].filter(e => !t || e.textContent.trim().indexOf(t) === 0); const e = L[0]; if (!e) return false; e.click(); return true; }, [sel, text || '']); if (!ok) throw new Error('nothing to tap: ' + sel + ' ' + (text || '')); await pg.waitForTimeout(120); };
    const drag = async (from, to) => { // a real pointer drag on the drawing board, in court feet
      const pts = await pg.evaluate(([f, t]) => { const E = __sl.ui.ed, V = E.view(), r = document.querySelector('.stage canvas').getBoundingClientRect(); return [[r.left + V.X(f[0]), r.top + V.Y(f[1])], [r.left + V.X(t[0]), r.top + V.Y(t[1])]]; }, [from, to]);
      await pg.mouse.move(pts[0][0], pts[0][1]); await pg.mouse.down(); for (let i = 1; i <= 8; i++) await pg.mouse.move(pts[0][0] + (pts[1][0] - pts[0][0]) * i / 8, pts[0][1] + (pts[1][1] - pts[0][1]) * i / 8); await pg.mouse.up(); await pg.waitForTimeout(150);
    };
    // what a player does on each "try it" step, by lesson and step number
    const DO = {
      first: { 2: () => click('.hand .pc:not(.new):not(.on)'), 3: () => click('.dock > .btn.go'), 4: () => click('.dk', 'Skip to the result') },
      spots: { 0: async () => { await pg.evaluate(() => { const u = __sl.ui, p = u.perms[u.pid] || [0, 1, 2, 3, 4]; u.perms[u.pid] = [p[1], p[0], p[2], p[3], p[4]]; __sl.go('off'); }); }, 1: () => click('.dk', 'Lineup'), 3: () => pg.keyboard.press('Escape') },
      draw: { 0: () => click('.hand .pc.new'), 2: () => click('.dock .chip.dash'), 4: async () => { await click('.chips.scroll .chip', 'Pass'); const p = await pg.evaluate(() => __sl.ui.draw.setup); await drag(p[0], p[1]); }, 8: () => click('.foot .btn.go') },
      edit: { 0: () => click('.dk', 'Edit'), 1: async () => { await click('.chip', 'Swap two players'); const n = await pg.evaluate(() => [...document.querySelectorAll('.dock .chip')].map(e => e.textContent)); await click('.dock .chip', n[n.indexOf('Cancel') - 5] || n[0]); const n2 = await pg.evaluate(() => [...document.querySelectorAll('.dock .chip')].map(e => e.textContent)); await click('.dock .chip', n2[n2.indexOf('Cancel') - 4]); },
        2: () => click('.chip', 'Flip the play'), 3: () => click('.chip', 'Step 1'), 6: () => click('.foot .btn.go') },
      calls: { 0: () => click('.seg.shot button', 'Try 3'), 1: () => click('.dk', 'Leash'), 2: async () => { await click('.sheet .box.tap', 'Freedom'); await click('.sheet .btn', 'Done'); }, 3: () => click('.dk', 'If it breaks'), 4: () => click('.sheet .btn', 'Done') },
      defense: { 3: () => click('.dk', 'Matchups'), 4: () => click('.sheet .btn', 'Done'), 5: async () => { await click('.stage .bl.tools button[aria-label^="Steal"]'); const r = await pg.evaluate(() => { const b = document.querySelector('.stage canvas').getBoundingClientRect(); return [b.left + b.width * 0.3, b.top + b.height * 0.35]; }); await pg.mouse.click(r[0], r[1]); }, 6: () => click('.dock > .seg button', 'Zone'), 7: () => click('.dock .seg button', 'Box and 1'), 9: () => click('.dock > .btn.go') },
      q4: { 4: () => click('.foot .btn.go'), 6: async () => { await pg.waitForFunction(() => { const b = document.querySelector('.tobtn'); return b && !b.disabled; }, null, { timeout: 15000 }).catch(() => 0); await click('.tobtn'); } },
      auction: { 2: () => click('.bid button[aria-label^="Raise"]'), 3: () => click('.foot .btn.go') }
    };
    for (const id of ids) {
      await pg.evaluate(i => __sl.lesson(i), id); await pg.waitForTimeout(350);
      let a = await st(), guard = 0;
      while (a && a.id === id && guard++ < 30) {
        await pg.waitForTimeout(450); // let the screen and the note settle
        const i = a.i, info = await pg.evaluate(() => { const L = __sl.learn(), a = L.active(), S = BB.lesson(a.id).steps[a.i], el = L.target(), bx = document.querySelector('.coach'), br = bx && bx.getBoundingClientRect(), r = el && el.getBoundingClientRect();
          const ov = r && br ? Math.max(0, Math.min(r.right, br.right) - Math.max(r.left, br.left)) * Math.max(0, Math.min(r.bottom, br.bottom) - Math.max(r.top, br.top)) : 0;
          return { wantT: !!S.t, found: !!el, doit: !!S.doit, box: br ? [br.left, br.top, br.right, br.bottom] : null, over: ov, tArea: r ? r.width * r.height : 0, vw: innerWidth, vh: innerHeight, say: L.say() }; });
        const where = tag + ' ' + id + ' step ' + (i + 1);
        if (info.wantT && !info.found) { bad++; console.log(where + ': nothing found to point at'); }
        if (!info.box || info.box[0] < -1 || info.box[1] < -1 || info.box[2] > info.vw + 1 || info.box[3] > info.vh + 1) { bad++; console.log(where + ': the note is off screen ' + JSON.stringify(info.box)); }
        if (info.found && info.over > 0 && info.tArea < info.vw * info.vh * 0.3) warn.push(where + ': the note covers part of what it points at (' + Math.round(info.over / info.tArea * 100) + '%)');
        if (/—/.test(info.say)) { bad++; console.log(where + ': em dash in the text'); }
        if (tag !== 'small') await pg.screenshot({ path: OUT + '/learn_' + (tag === 'phone' ? '' : tag + '_') + id + '_' + (i + 1) + '.png' });
        const act = DO[id] && DO[id][i];
        if (info.doit && act) { await act(); for (let k = 0; k < 30; k++) { await pg.waitForTimeout(100); a = await st(); if (!a || a.i !== i) break; } if (a && a.i === i) { bad++; console.log(where + ': did it, but the lesson did not move on'); await click('.coach .ch-btn'); } }
        else if (info.doit && !act) { bad++; console.log(where + ': a try-it step the test does not know how to do'); break; }
        else await click('.coach .ch-btn', a.i === a.n - 1 ? (await pg.evaluate(() => document.querySelector('.coach .ch-btn').textContent)) : 'Next');
        await pg.waitForTimeout(150); a = await st();
      }
      const done = await pg.evaluate(i => !!__sl.learn().done()[i], id);
      if (!done) { bad++; console.log(tag + ' ' + id + ': finished but not marked done'); }
      await pg.evaluate(() => { if (__sl.learn().active()) __sl.learn().stop(false); __sl.go('home'); }); await pg.waitForTimeout(150);
    }
    if (tag === 'phone') { // off the path: the things a real player does that the lesson did not ask for
      const st2 = () => pg.evaluate(() => __sl.learn().active());
      await pg.evaluate(() => { localStorage.setItem('sl2.ofree', JSON.stringify('stick')); localStorage.setItem('sl2.plays', JSON.stringify(Array.from({ length: 12 }, (_, i) => ({ id: 'real' + i, name: 'Real ' + i, mine: true, setup: [[0, 30], [-18, 22], [18, 22], [-20, 6], [8, 19]], ball: 0, beats: [[{ k: 'pass', s: 0, to: 1 }]], fin: 'read' })))); });
      // Back from the drawing screen at Save: paused, not passed
      await pg.evaluate(() => __sl.lesson('draw')); await pg.waitForTimeout(300); await click('.hand .pc.new'); await pg.waitForTimeout(300);
      await pg.evaluate(() => __sl.learn().step(8)); await pg.waitForTimeout(200); await click('#hud .back'); await pg.waitForTimeout(800);
      let a2 = await st2(); if (!a2 || a2.i !== 8 || !a2.away) { bad++; console.log('off path: Back at Save did not pause the lesson ' + JSON.stringify(a2)); }
      await click('.coach .ch-btn', 'Start it again'); await pg.waitForTimeout(400); a2 = await st2(); if (!a2 || a2.i !== 0 || a2.away) { bad++; console.log('off path: Start it again did not restart ' + JSON.stringify(a2)); }
      // a play saved in a lesson is practice: it never pushes out one of yours, and it is gone when the lesson ends
      await click('.hand .pc.new'); await pg.waitForTimeout(300); await click('.dock .chip.dash'); await click('.chips.scroll .chip', 'Pass'); const sp = await pg.evaluate(() => __sl.ui.draw.setup); await drag(sp[0], sp[1]); await click('.foot .btn.go'); await pg.waitForTimeout(300);
      const mid = await pg.evaluate(() => JSON.parse(localStorage.getItem('sl2.plays')).map(p => p.id)); if (mid.length !== 13 || mid[0] !== 'real0') { bad++; console.log('off path: a lesson play pushed out a real one ' + mid.join(',')); }
      // the shot call, leash and backup picked in a lesson do not follow you into a real game
      await pg.evaluate(() => __sl.lesson('calls')); await pg.waitForTimeout(300); await click('.seg.shot button', 'Try 3'); await pg.waitForTimeout(300); await click('.dk', 'Leash'); await click('.sheet .box.tap', 'Freedom'); await click('.sheet .btn', 'Done'); await click('#hud .back'); await pg.waitForTimeout(500);
      const kept = await pg.evaluate(() => ({ plays: JSON.parse(localStorage.getItem('sl2.plays')).map(p => p.id).join(','), ofree: JSON.parse(localStorage.getItem('sl2.ofree')) }));
      if (kept.plays !== Array.from({ length: 12 }, (_, i) => 'real' + i).join(',')) { bad++; console.log('off path: plays after the lessons ' + kept.plays); }
      if (kept.ofree !== 'stick') { bad++; console.log('off path: the lesson changed your real leash to ' + kept.ofree); }
      await pg.evaluate(() => { __sl.ui.setup = { lvl: 1, n: 5, teams: 'deal' }; __sl.go('setup'); }); await click('.foot .btn'); await click('.foot .btn'); await pg.waitForTimeout(300);
      const shot = await pg.evaluate(() => __sl.ui.shot); if (shot !== null && shot !== 'best' && shot !== 'must3') { bad++; console.log('off path: the lesson shot call carried into a real game: ' + shot); }
      // opening a real game ends a lesson
      await pg.evaluate(() => __sl.lesson('games')); await pg.waitForTimeout(300); await pg.evaluate(() => { __sl.ui.setup = { lvl: 1, n: 5, teams: 'deal' }; __sl.go('setup'); }); await click('.foot .btn'); await pg.waitForTimeout(600);
      a2 = await st2(); if (a2 || await pg.evaluate(() => !!document.querySelector('.coach'))) { bad++; console.log('off path: the lesson kept running over a real game'); }
      await pg.evaluate(() => { localStorage.removeItem('sl2.games'); localStorage.removeItem('sl2.log'); localStorage.removeItem('sl2.ofree'); localStorage.removeItem('sl2.plays'); __sl.go('home'); });
      // the defense lesson puts Man back for the steps about Man, whatever was picked before
      await pg.evaluate(() => __sl.lesson('defense')); await pg.waitForTimeout(300); await pg.evaluate(() => __sl.learn().step(1)); await click('.dock > .seg button', 'Zone'); await click('.coach .ch-btn', 'Next'); await pg.waitForTimeout(300);
      if (await pg.evaluate(() => __sl.ui.call.sch) !== 'man') { bad++; console.log('off path: the Man steps run on a zone'); }
      await pg.evaluate(() => { __sl.learn().stop(false); __sl.go('home'); }); await pg.waitForTimeout(200);
    }
    // a lesson ends quietly when the player leaves it, and nothing from a practice game is saved
    await pg.evaluate(() => __sl.lesson('first')); await pg.waitForTimeout(300); await click('#hud .back'); await pg.waitForTimeout(400);
    const after = await pg.evaluate(() => ({ a: __sl.learn().active(), v: __sl.state().V, games: JSON.parse(localStorage.getItem('sl2.games') || '[]').length, log: JSON.parse(localStorage.getItem('sl2.log') || '[]').length, note: !!document.querySelector('.coach') }));
    if (after.a || after.note || after.v !== 'home') { /* started from Home, so Back goes Home */ bad++; console.log(tag + ': leaving a lesson did not end it cleanly ' + JSON.stringify(after)); }
    if (after.games || after.log) { bad++; console.log(tag + ': a practice game was saved into your games'); }
    await pg.evaluate(() => __sl.go('home')); await pg.waitForTimeout(300);
    const home = await pg.evaluate(() => ({ go: document.querySelector('.dock.home .btn.go').textContent, tile: [...document.querySelectorAll('.menu .dk')].map(e => e.textContent).join(' | ') }));
    if (home.go !== 'Play' || home.tile.indexOf('All ' + ids.length + ' done') < 0) { bad++; console.log(tag + ': home after every lesson: ' + JSON.stringify(home)); }
    if (tag === 'phone' || tag === 'small') { await pg.evaluate(() => __sl.go('learn')); await pg.waitForTimeout(300); await pg.screenshot({ path: OUT + '/learn_list_' + tag + '.png' }); }
    if (errs.length) { bad++; console.log(tag + ' PAGE ERRORS:\n' + errs.join('\n')); }
    console.log(tag + ': ' + ids.length + ' lessons run');
  }
  if (warn.length) console.log('Notes (not failures):\n  ' + warn.join('\n  '));
  console.log(bad ? bad + ' check(s) failed.' : 'All lesson checks pass.'); process.exitCode = bad ? 1 : 0; await b.close();
})();
