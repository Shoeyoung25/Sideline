// The play drawing tool, driven with real pointer drags in headless Chromium: draw a handoff, dribble the taker on out of it,
// and give the man who handed it off a screen. Serve the repo first: python3 -m http.server 8765. node tests/editor.js
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch(), pg = await (await b.newContext({ viewport: { width: 390, height: 800 } })).newPage(), errs = [];
  pg.on('pageerror', e => errs.push(String(e))); await pg.route('**/*gstatic.com/firebasejs/**', r => r.fulfill({ status: 200, contentType: 'application/javascript', body: '' }));
  await pg.goto('http://localhost:8765/index.html'); await pg.waitForFunction('window.Board && window.__sl'); await pg.waitForTimeout(600); // let the app finish its first render before the page is cleared for the test board
  await pg.evaluate(() => {
    document.body.innerHTML = '<div id="w" style="width:360px;position:fixed;left:10px;top:10px;background:#123"><canvas id="cv"></canvas></div>';
    window.P = { setup: [[0, 30], [-18, 22], [18, 22], [-20, 6], [8, 19]], ball: 0, beats: [[{ k: 'pass', s: 0, to: 4 }, { k: 'mv', s: 0, x: -6, y: 24 }], []] };
    window.ED = Board.editor(document.getElementById('cv'), window.P, { step: 2 });
  });
  async function drag(from, to, tool) {
    await pg.evaluate(t => ED.tool(t), tool);
    const pts = await pg.evaluate(([f, t]) => { const V = ED.view(), r = document.getElementById('cv').getBoundingClientRect(); return [[r.left + V.X(f[0]), r.top + V.Y(f[1])], [r.left + V.X(t[0]), r.top + V.Y(t[1])]]; }, [from, to]);
    await pg.mouse.move(pts[0][0], pts[0][1]); await pg.mouse.down();
    for (let i = 1; i <= 8; i++) await pg.mouse.move(pts[0][0] + (pts[1][0] - pts[0][0]) * i / 8, pts[0][1] + (pts[1][1] - pts[0][1]) * i / 8);
    await pg.mouse.up();
    return pg.evaluate(() => JSON.stringify(P.beats[1]));
  }
  let bad = 0; const out = [];
  out.push('handoff: ' + await drag([-6, 24], [8, 19], 'ho'));          // 1 runs onto 5, who has the ball: a handoff
  out.push('taker dribbles: ' + await drag([8, 19], [-3, 9], 'drv'));   // at the handoff spot, Dribble grabs the man who took it
  out.push('giver screens: ' + await drag([8, 19], [-12, 14], 'scr'));  // and Screen grabs the man who gave it
  console.log(out.join('\n'));
  const bt = await pg.evaluate(() => P.beats[1]);
  if (!bt.some(a => a.k === 'ho' && a.s === 4 && a.to === 0)) { bad++; console.log('OUT: no handoff from 5 to 1'); }
  if (!bt.some(a => a.k === 'drv' && a.s === 0)) { bad++; console.log('OUT: the taker cannot dribble on'); }
  if (!bt.some(a => (a.k === 'scr' || a.k === 'mv') && a.s === 4)) { bad++; console.log('OUT: the giver cannot screen or cut after the handoff'); }
  // swap two players: places, moves and passes all trade over; swapping back gives the same play
  const before = await pg.evaluate(() => JSON.stringify(P));
  const sw = await pg.evaluate(() => { ED.swap(0, 4); return JSON.parse(JSON.stringify(P)); }), b0 = JSON.parse(before);
  if (JSON.stringify(sw.setup[0]) !== JSON.stringify(b0.setup[4]) || JSON.stringify(sw.setup[4]) !== JSON.stringify(b0.setup[0])) { bad++; console.log('OUT: swap did not trade the starting spots'); }
  if (sw.ball !== 4) { bad++; console.log('OUT: swap did not move the ball to the new 5'); }
  if (!sw.beats[0].some(a => a.k === 'pass' && a.s === 4 && a.to === 0)) { bad++; console.log('OUT: swap did not trade the pass'); }
  if (await pg.evaluate(() => { ED.swap(4, 0); return JSON.stringify(P); }) !== before) { bad++; console.log('OUT: swapping back does not give the same play'); }
  // flip: every spot, route and bend mirrors across the middle; flipping twice gives the same play
  const fl = await pg.evaluate(() => { ED.flip(); return JSON.parse(JSON.stringify(P)); });
  if (fl.setup.some((q, i) => q[0] !== (-b0.setup[i][0] || 0) || q[1] !== b0.setup[i][1])) { bad++; console.log('OUT: flip did not mirror the starting spots'); }
  if (fl.beats[0].some((a, i) => a.x != null && a.x !== (-b0.beats[0][i].x || 0))) { bad++; console.log('OUT: flip did not mirror a route'); }
  if (await pg.evaluate(() => { ED.flip(); return JSON.stringify(P); }) !== before) { bad++; console.log('OUT: flipping twice does not give the same play'); }
  // the coach's reads: set on a step, owned by whoever has the ball when it ends, and carried along by a swap
  const rd = await pg.evaluate(() => { ED.go(1); ED.setReads([{ k: 'pass', to: 1 }, { k: 'pass', to: 4 }, { k: 'sh' }]); return JSON.parse(JSON.stringify(P.beats[0].filter(a => a.k === 'opt')[0] || null)); });
  if (!rd || rd.s !== 4 || rd.list.length !== 2 || rd.list[0].to !== 1 || rd.list[1].k !== 'sh') { bad++; console.log('OUT: reads not set for the man with the ball (' + JSON.stringify(rd) + ')'); }
  const rd2 = await pg.evaluate(() => { ED.swap(1, 2); const o = JSON.parse(JSON.stringify(P.beats[0].filter(a => a.k === 'opt')[0])); ED.swap(1, 2); return o; });
  if (rd2.list[0].to !== 2) { bad++; console.log('OUT: a swap did not carry the reads'); }
  if (await pg.evaluate(() => { ED.setReads([]); return P.beats[0].some(a => a.k === 'opt'); })) { bad++; console.log('OUT: clearing the reads left them in'); }
  // a free-form cut with two curves keeps both bends, and the engine runs the man along them
  const sPts = [[-18, 22], [-12, 28], [-6, 22], [-2, 14], [-8, 9]];
  const scut = await pg.evaluate(([pts]) => { ED.go(2); ED.tool('cut'); const V = ED.view(), r = document.getElementById('cv').getBoundingClientRect(), out = [];
    for (let i = 0; i < pts.length - 1; i++) for (let j = 0; j < 10; j++) { const u = j / 10; out.push([r.left + V.X(pts[i][0] + (pts[i + 1][0] - pts[i][0]) * u), r.top + V.Y(pts[i][1] + (pts[i + 1][1] - pts[i][1]) * u)]); }
    const L = pts[pts.length - 1]; out.push([r.left + V.X(L[0]), r.top + V.Y(L[1])]); return out; }, [sPts]);
  await pg.mouse.move(scut[0][0], scut[0][1]); await pg.mouse.down(); for (const q of scut.slice(1)) await pg.mouse.move(q[0], q[1]); await pg.mouse.up();
  const cut = await pg.evaluate(() => JSON.parse(JSON.stringify(P.beats[1].filter(a => a.s === 1 && a.k === 'mv')[0] || null)));
  out.push('free-form cut: ' + JSON.stringify(cut));
  const near = (w, q) => w.some(z => Math.hypot(z[0] - q[0], z[1] - q[1]) <= 2.5);
  if (!cut || !cut.w || cut.w.length < 2 || !near(cut.w, sPts[1]) || !near(cut.w, sPts[3])) { bad++; console.log('OUT: a cut with two curves did not keep both bends (' + JSON.stringify(cut) + ')'); }
  else {
    global.window = global; require('../data.js'); const E = require('../engine.js'), C = require('../coach.js'), teams = C.deal(77);
    const pl = { name: 'S cut', setup: [[0, 30], [-18, 22], [18, 22], [-20, 6], [8, 19]], ball: 0, beats: [[{ k: 'mv', s: 1, x: cut.x, y: cut.y, w: cut.w }]] };
    const sim = new E.Sim([teams[0].map(C.P), teams[1].map(C.P)], 5); sim.begin(0);
    sim.startPossession(0, C.offPlan(pl, null, true), C.defPlan({ match: C.bestMatch(teams[1], teams[0]), sch: 'man', cover: 'drop' }, teams[1]));
    const mv = sim.P.filter(q => q.team === 0)[1], hit = cut.w.map(() => 99); let k = 0;
    while (!sim.done && k++ < 300) { sim.step(1 / 30); const h = E.w2h(0, mv.x, mv.y); cut.w.forEach((q, i) => { hit[i] = Math.min(hit[i], Math.hypot(h.hx - q[0], h.hy - q[1])); }); }
    out.push('engine: closest pass to each bend ' + hit.map(d => d.toFixed(1)).join(', ') + ' ft');
    if (hit.some(d => d > 3)) { bad++; console.log('OUT: the engine did not run him along the drawn curves'); }
  }
  console.log(out.slice(3).join('\n'));
  await pg.screenshot({ path: (process.argv[2] || '/tmp/shots') + '/editor_handoff.png', clip: { x: 0, y: 0, width: 390, height: 420 } });
  if (errs.length) { bad++; console.log('PAGE ERRORS:\n' + errs.join('\n')); }
  console.log(bad ? bad + ' check(s) failed.' : 'All editor checks pass.'); process.exitCode = bad ? 1 : 0; await b.close();
})();
