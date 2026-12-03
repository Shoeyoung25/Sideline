// The sim worker (sim-worker.js, built from src/sim/worker.ts) plays a possession exactly like the page does: same seed,
// same frames, play by play and result, for a spread of games, looks, levels and late-game fouls. Also checks the
// recording comes back from the worker, and that the client falls back to the page when there is no worker.
// node tests/worker.js   (serves the repo itself through tests/serve.js)
const { chromium } = require('playwright'), { serve } = require('./serve.js');
const S = require('./lib/src.js')('tests/lib/contract-entry.ts');
let bad = 0; const fail = (m) => { bad++; console.log('FAIL ' + m); };
(async () => {
  // 1. in the browser: the page's classic scripts against the worker
  const b = await chromium.launch(), ctx = await b.newContext(); await serve(ctx);
  const pg = await ctx.newPage(), errs = []; pg.on('pageerror', (e) => errs.push(String(e)));
  await pg.goto('http://localhost:8765/tests/lib/worker.html');
  const out = await pg.evaluate(async (N) => {
    const C = window.Coach, w = new Worker('/sim-worker.js'), wait = {}; let id = 0;
    w.onmessage = (e) => { wait[e.data.id](e.data); };
    const ask = (type, req) => new Promise((ok) => { const k = ++id; wait[k] = ok; w.postMessage({ id: k, type, req }); });
    const ping = await ask('ping'), res = { ping: ping.out, diff: [], n: 0, rec: 0, ms: [] };
    for (let i = 0; i < N; i++) {
      const teams = C.deal(300 + i), G = { teams, off: i % 2, score: [i % 8, i % 5], hist: [], hot: {}, calls: [[], []], pos: i % 14, total: 14, lvl: i % 3 }, rand = C.rng(i + 5);
      const ai = C.aiOff(G, G.off, i % 3, rand, []), call = C.aiDef(G, 1 - G.off, i % 3, rand); if (i % 7 === 0) call.late = 'foul';
      const po = C.offPlan(ai.play, G, false, ai.fb), pd = C.defPlan(call, G.teams[1 - G.off]), seed = 8000 + i;
      const req = JSON.parse(JSON.stringify({ G, po, pd, seed, record: i % 4 === 0 }));
      const t0 = performance.now(), here = C.run(JSON.parse(JSON.stringify(G)), JSON.parse(JSON.stringify(po)), JSON.parse(JSON.stringify(pd)), seed); res.ms.push(performance.now() - t0);
      const there = await ask('run', req);
      if (!there.ok) { res.diff.push(seed + ': ' + there.error); continue; }
      if (JSON.stringify(here) !== JSON.stringify(there.out.res)) res.diff.push(String(seed));
      if (req.record && there.out.rec && there.out.rec.tracks.t.length > 10) res.rec++;
      res.n++;
    }
    w.terminate(); return res;
  }, 80);
  if (!out.ping || out.ping.protocol !== 1) fail('worker did not answer the ping: ' + JSON.stringify(out.ping));
  if (out.diff.length) fail('worker and page differ for seeds ' + out.diff.slice(0, 8).join(', '));
  if (out.rec !== 20) fail('recordings from the worker: ' + out.rec + ' of 20');
  if (errs.length) fail('page errors: ' + errs.join(' | '));
  await b.close();
  // 2. the client: no worker available, a worker that cannot start -> the page runs it, with the same result
  const C = S.C, teams = C.deal(42), G = { teams, off: 0, score: [0, 0], hist: [], hot: {}, calls: [[], []], pos: 0, total: 10 }, rand = C.rng(9);
  const ai = C.aiOff(G, 0, 1, rand, []), call = C.aiDef(G, 1, 1, rand), req = { G, po: C.offPlan(ai.play, G, false, ai.fb), pd: C.defPlan(call, G.teams[1]), seed: 77 };
  const direct = S.runPossession(JSON.parse(JSON.stringify(req)));
  for (const W of [undefined, function () { throw new Error('blocked'); }]) {
    const cl = new S.SimClient({ Worker: W }), r = await cl.run(req);
    if (cl.last !== 'page' || JSON.stringify(r.res) !== JSON.stringify(direct.res)) fail('client fallback (' + (W ? 'worker throws' : 'no Worker') + ')');
    cl.close();
  }
  const avg = out.ms.reduce((a, b2) => a + b2, 0) / out.ms.length;
  console.log(out.n + ' possessions in the worker, identical to the page (' + avg.toFixed(1) + ' ms each on the page).');
  console.log(bad ? '\n' + bad + ' worker check(s) failed.' : 'The sim worker matches the page, and the client falls back cleanly.');
  process.exitCode = bad ? 1 : 0;
})().catch((e) => { console.error(e); process.exitCode = 1; });
