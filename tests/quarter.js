// The live 4th quarter (V2 format "Possessions + 4th quarter"), headless: whole games between two computer coaches.
// Checks the clock runs out, trips per team land near the plan (2 min about 4 to 5 each, 3 min about 6 to 7), the shot clock
// is off late, the team behind fouls late, a timeout cut matches what was seen, resuming is repeatable, and the scores stay sane.
// node tests/quarter.js [games]
const path = require('path'), root = path.join(__dirname, '..');
require(path.join(root, 'data.js')); require(path.join(root, 'engine.js')); const C = require(path.join(root, 'coach.js'));
const N = +process.argv[2] || 120;
let fail = 0; const bad = (m) => { fail++; console.log('FAIL ' + m); };

function coached(G, rand) { // the coached part, computer against computer
  while (G.pos < G.total) {
    const a = C.aiOff(G, G.off, 1, rand, G.calls[1 - G.off]), call = C.aiDef(G, 1 - G.off, 1, rand), seed = Math.floor(rand() * 1e9) + 1;
    const pick = { play: a.play, pid: a.base.id, kind: C.KIND[a.base.id], name: a.base.name, fb: a.fb };
    const res = C.run(G, C.offPlan(a.play, G, false, a.fb), C.defPlan(call, G.teams[1 - G.off]), seed);
    G.hist.push(C.v2.tripRec(G, pick, call, res)); G.score = res.score; G.hot = res.hot; G.calls[1 - G.off].push(call); G.pos++; G.off = 1 - G.off;
  }
}
function game(i, n, cuts) {
  const rand = C.rng(1000 + i), seed0 = 77 + i;
  const G = { mode: 'cpu', fmt: 'q4', n, lvl: 1, seed: seed0, teams: C.deal(seed0), off: seed0 % 2, pos: 0, total: n * 2, score: [0, 0], hist: [], hot: {}, calls: [[], []], phase: 'play' };
  coached(G, rand);
  if (C.lateSpot(G).final) bad('the last coached trip is not a final possession');
  const q = C.v2.q4Start(G); q.stage = 'live';
  q.plans = [C.v2.q4AiPlan(G, 0, 1, rand), C.v2.q4AiPlan(G, 1, 1, rand)];
  const st = { trips: [0, 0], hacks: 0, buzz: 0, tos: 0, sc: 0, cutOk: 0, pts: 0 };
  let guard = 0;
  while (q.stage === 'live' && guard++ < 80) {
    const t = G.off, plan = q.plans[t], pick = C.v2.q4Pick(plan, Math.floor(q.trip / 2)), call = q.plans[1 - t].def.call, seed = Math.floor(rand() * 1e9) + 1;
    const c0 = q.clock, res = C.v2.q4Run(G, pick, call, seed, { resume: q.resume });
    if (res.clock > c0 + 1e-6) bad('the game clock went up');
    const mx = Math.max(...res.frames.map((f) => +f.split(',')[0])) / 10, cs = res.gc[0] / 10; if (mx > Math.max(cs, 0) + 0.15 && cs < 24) st.sc++;
    // a timeout now and then: cut where the offense has the ball, check the cut is the same picture, then resume
    if (cuts && q.to[t] > 0 && rand() < 0.15) {
      const k = res.ok.findIndex((v, j) => v && j > 20); if (k > 0) {
        const part = C.v2.q4Run(G, pick, call, seed, { stopAt: k, resume: q.resume });
        if (part.frames.slice(0, k + 1).join('|') === res.frames.slice(0, k + 1).join('|') && Math.abs(part.gc[k] - res.gc[k]) <= 1) st.cutOk++; else bad('a timeout cut does not match what was seen (game ' + i + ')');
        C.v2.q4Timeout(G, part); st.tos++;
        const again = C.v2.q4Run(G, pick, call, seed + 1, { resume: q.resume }), twice = C.v2.q4Run(G, pick, call, seed + 1, { resume: q.resume });
        if (again.frames.join('|') !== twice.frames.join('|')) bad('resuming after a timeout is not repeatable');
        C.v2.q4Apply(G, pick, call, again); st.trips[t]++; continue;
      }
    }
    if (res.fouled) st.hacks++; if (res.buzzer) st.buzz++;
    C.v2.q4Apply(G, pick, call, res); st.trips[t]++;
  }
  if (guard >= 80) bad('the quarter never ended');
  if (G.score[0] < 0 || G.score[1] < 0) bad('negative score');
  G.hist.filter((h) => h.q4).forEach((h) => { st.pts += h.pts; });
  return { G, st };
}
const out = { 2: { trips: [], hacks: 0, buzz: 0, tos: 0, cutOk: 0, sc: 0, ppp: [0, 0], ties: 0 }, 3: { trips: [], hacks: 0, buzz: 0, tos: 0, cutOk: 0, sc: 0, ppp: [0, 0], ties: 0 } };
for (let i = 0; i < N; i++) {
  const n = i % 2 ? 7 : 5, m = n === 7 ? 3 : 2, r = game(i, n, i % 3 === 0), o = out[m];
  o.trips.push((r.st.trips[0] + r.st.trips[1]) / 2); o.hacks += r.st.hacks; o.buzz += r.st.buzz; o.tos += r.st.tos; o.cutOk += r.st.cutOk; o.sc += r.st.sc; o.ppp[0] += r.st.pts; o.ppp[1] += r.st.trips[0] + r.st.trips[1];
  if (r.G.q4.stage !== 'done') bad('quarter not done');
  if (r.G.score[0] === r.G.score[1]) { o.ties++; if (r.G.total !== r.G.pos + 2) bad('a tie after the 4th should add one coached trip each'); } else if (r.G.phase !== 'final') bad('a decided game should be final');
}
[2, 3].forEach((m) => { const o = out[m], avg = o.trips.reduce((a, b) => a + b, 0) / o.trips.length;
  console.log(m + ' min: ' + avg.toFixed(2) + ' trips each (min ' + Math.min(...o.trips) + ', max ' + Math.max(...o.trips) + '), ' + (o.ppp[0] / o.ppp[1]).toFixed(2) + ' a trip, late fouls ' + o.hacks + ', buzzer trips ' + o.buzz + ', timeouts ' + o.tos + ' (cuts matched ' + o.cutOk + '), shot clock over game clock ' + o.sc + ', ties ' + o.ties);
  const lo = m === 2 ? 3.5 : 5.5, hi = m === 2 ? 6 : 8; if (avg < lo || avg > hi) bad(m + ' minute quarter has ' + avg.toFixed(2) + ' trips each, want ' + lo + ' to ' + hi);
  if (o.sc) bad('the shot clock showed more than the game clock ' + o.sc + ' times');
});
if (!out[2].hacks && !out[3].hacks) bad('nobody fouled late when behind');
console.log(fail ? fail + ' quarter checks failed.' : 'The live 4th quarter holds.');
process.exitCode = fail ? 1 : 0;
