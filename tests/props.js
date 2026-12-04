// Edge-case bank, part 2: property tests. Each one covers a whole family of cases: it takes thousands of real moments from seeded
// V2 trips (the man with the ball in the half court), changes ONE thing about the floor, judges the look again, and checks that
// the answer moves the right way (or not at all). A rule that holds here holds in situations nobody thought to write a test for.
//   1. Moving the nearest defender closer never raises a shot's make chance (or its value).
//   2. A better shooter never lowers it.
//   3. Less clock never raises the value of waiting (pending: the value of waiting lands with the objective/W thread).
//   4. A defender standing in the pass line never lowers the pass risk.
//   5. Moving the catcher's nearest defender closer never raises what the catch is worth.
//   6. Judging a shot or a pass is pure: no random draws, nobody moves, the same answer twice.
//   7. The court is symmetric: mirror every player left to right and a shot is worth the same.
// Probes run with the random stream stubbed and every position put back, so the trips play on exactly as they would have
// (checked at the end: the same seeds with and without probes score the same).
// Report-only except checks marked gate (1, 1b and 2 since the contest rules; 4 since the passing vision PR); --strict makes every miss fail.
// node tests/props.js [trips per seed] [--strict]
const B = require('./lib/bank.js'), { E, dist, seg } = B;
const N = +process.argv.find((a, i) => i > 1 && /^\d+$/.test(a)) || 1000, SEEDS = [99, 7, 123], EPS = 1e-9, t0 = Date.now();
const K = {}; const tk = (k) => (K[k] = K[k] || { n: 0, hits: 0, ex: null });
const hit = (k, yes, ex) => { const c = tk(k); c.n++; if (yes) { c.hits++; if (!c.ex && ex) c.ex = ex; } };
const FIELDS = ['x', 'y', 'tx', 'ty', 'vx', 'vy', 'cvx', 'cvy'];
const snap = (sim) => sim.P.map((p) => FIELDS.map((f) => p[f])).concat([[sim.ball.x, sim.ball.y]]);
const restore = (sim, s) => { sim.P.forEach((p, i) => FIELDS.forEach((f, j) => { p[f] = s[i][j]; })); sim.ball.x = s[10][0]; sim.ball.y = s[10][1]; };
const same = (a, b) => a.every((r, i) => r.every((v, j) => v === b[i][j] || (v !== v && b[i][j] !== b[i][j])));
function moveToward(q, p, ft) { const d = dist(q, p), u = Math.min(ft, d - 0.5) / d; q.x += (p.x - q.x) * u; q.y += (p.y - q.y) * u; }
const r3 = (v) => Math.round(v * 1000) / 1000;

// one probe: stub the random stream (counting draws) and put every position back afterwards
function probe(sim, fn) {
  const R = sim.rand, R2 = sim.rand2, s0 = snap(sim); let draws = 0;
  sim.rand = () => { draws++; return 0.5; }; if (R2) sim.rand2 = () => { draws++; return 0.5; };
  try { return { v: fn(), draws }; } finally { sim.rand = R; if (R2) sim.rand2 = R2; restore(sim, s0); }
}
function mirror(sim) { sim.P.forEach((p) => { p.x = 50 - p.x; p.tx = 50 - p.tx; p.vx = -(p.vx || 0); p.cvx = -(p.cvx || 0); }); sim.ball.x = 50 - sim.ball.x; }

const W = [{
  start(sim, c) { c.next = sim.t + 0.6; },
  step(sim, c) {
    const H = sim.holder(), o = sim.o;
    if (!H || sim.ball.fly || sim.gath || !o || o.phase !== 'run' || sim.t < c.next || sim.done) return;
    c.next = sim.t + 0.5 + ((c.trip * 7 + Math.round(sim.t * 30)) % 10) / 20; // spread the moments out
    const at = { trip: c.trip, seed: c.seed, who: H.name, t: +(sim.t - c.t0).toFixed(1) };
    // 6. purity, and the baseline for the rest
    const s0 = snap(sim), a = probe(sim, () => sim.shotInfo(H)), b = probe(sim, () => sim.shotInfo(H));
    hit('pureShot', a.draws > 0 || !same(s0, snap(sim)) || a.v.pm !== b.v.pm || a.v.ev !== b.v.ev, Object.assign({ draws: a.draws }, at));
    const base = a.v;
    // 1. the nearest defender a step and a half closer
    const near = sim.defs().slice().sort((p, q) => dist(p, H) - dist(q, H))[0];
    if (dist(near, H) > 2.5) {
      const m = probe(sim, () => { moveToward(near, H, 1.5); return sim.shotInfo(H); }).v;
      hit('closerPm', m.pm > base.pm + EPS, Object.assign({ type: base.type + '>' + m.type, pm: r3(base.pm) + '>' + r3(m.pm), d1: r3(base.d1) + '>' + r3(m.d1) }, at));
      hit('closerEv', m.ev > base.ev + EPS, Object.assign({ type: base.type + '>' + m.type, ev: r3(base.ev) + '>' + r3(m.ev), pf: r3(base.pf) + '>' + r3(m.pf) }, at));
    }
    // 2. a better shooter (+5 on every shooting rating)
    const keys = ['three', 'mid', 'ins', 'ft'], keep = keys.map((k) => H.r[k]);
    const bs = probe(sim, () => { try { keys.forEach((k) => { if (H.r[k] != null) H.r[k] = Math.min(99, H.r[k] + 5); }); return sim.shotInfo(H); } finally { keys.forEach((k, j) => { H.r[k] = keep[j]; }); } }).v;
    hit('betterPm', bs.pm < base.pm - EPS, Object.assign({ type: base.type, pm: r3(base.pm) + '>' + r3(bs.pm) }, at));
    // 7. mirror the floor left to right
    const mr = probe(sim, () => { mirror(sim); return sim.shotInfo(H); }).v;
    hit('mirror', Math.abs(mr.pm - base.pm) > 1e-6 || mr.type !== base.type, Object.assign({ type: base.type + '/' + mr.type, pm: r3(base.pm) + '/' + r3(mr.pm) }, at));
    // passes: every teammate 12+ ft away
    sim.offs().forEach((T) => {
      if (T === H || dist(T, H) < 12) return;
      const pr = probe(sim, () => sim.passRisk(H, T)), pr2 = probe(sim, () => sim.passRisk(H, T)), ce = probe(sim, () => sim.catchEV(H, T));
      hit('purePass', pr.draws > 0 || ce.draws > 0 || pr.v !== pr2.v || !same(s0, snap(sim)), Object.assign({ draws: pr.draws + ce.draws }, at));
      // 4. a defender who is out of the play (farthest from both passer and catcher, 8+ ft from each, so not a man doubling the
      // ball or guarding the catcher) steps into the middle of the line
      const away = (q) => Math.min(dist(q, H), dist(q, T)), far = sim.defs().slice().sort((p, q) => away(q) - away(p))[0];
      if (away(far) >= 8) { const pin = probe(sim, () => { far.x = (H.x + T.x) / 2; far.y = (H.y + T.y) / 2; far.tx = far.x; far.ty = far.y; return sim.passRisk(H, T); }).v;
      hit('laneRisk', pin < pr.v - EPS, Object.assign({ to: T.name, ft: +dist(H, T).toFixed(1), risk: r3(pr.v) + '>' + r3(pin), stepper: far.name }, at)); }
      // 5. the catcher's nearest man a step and a half closer
      const g = sim.defs().slice().sort((p, q) => dist(p, T) - dist(q, T))[0];
      if (dist(g, T) > 2.5) { const cl = probe(sim, () => { moveToward(g, T, 1.5); return sim.catchEV(H, T); }).v; hit('catchCloser', cl > ce.v + EPS, Object.assign({ to: T.name, ev: r3(ce.v) + '>' + r3(cl) }, at)); }
    });
  }
}];

for (const s of SEEDS) B.sweep({ n: N, seed: s }, W);
// the probes must not change play: the same trips without them score the same
const pts = (w) => { let p = 0; B.sweep({ n: 150, seed: 5 }, w.concat([{ end(sim) { p += sim.score[0] + sim.score[1]; } }])); return p; };
const quiet = pts([]) === pts(W);

const r = (k, label, hi, gate) => { const c = tk(k); return B.rate(label, c.hits, c.n, 0, hi, { ex: c.ex, gate: !!gate }); };
// 3. waiting: the value of waiting does not exist as one function yet (the old clock bars are spread through decide and live)
const wFn = typeof E.Sim.prototype.waitValue === 'function' ? 'waitValue' : null;
const checks = [
  r('closerPm', '1. Nearest defender 1.5 ft closer: make chance goes UP', 0, true), // gates since the contest rules (ai/contest.ts, Dec 4 2026)
  r('closerEv', '1b. Nearest defender 1.5 ft closer: shot value (with fouls) goes UP', 0.01, true),
  r('betterPm', '2. Shooter +5 on every shooting rating: make chance goes DOWN', 0, true),
  B.value('3. Less clock raises the value of waiting' + (wFn ? '' : ' (pending: no value-of-waiting function yet)'), 0, wFn ? 1 : 0, 0, 0, { min: 1 }),
  r('laneRisk', '4. A defender steps into the middle of the pass line: risk goes DOWN', 0.0005, true), // gate since the passing vision PR (was .045): every body in the line counts (ai/vision.ts laneBodies)
  r('catchCloser', '5. Catcher\'s nearest man 1.5 ft closer: catch value goes UP', 0.01),
  r('pureShot', '6. Judging a shot draws a random number, moves someone, or changes', 0),
  r('purePass', '6b. Judging a pass or a catch draws a random number, moves someone, or changes', 0),
  r('mirror', '7. Mirrored left to right: the shot changes', 0),
  B.value('Probing changed play (same seeds with and without probes)', quiet ? 0 : 1, 1, 0, 0, { pct: false })
];
B.report('Engine properties (V2): ' + (tk('pureShot').n) + ' moments from ' + SEEDS.length * N + ' trips (' + ((Date.now() - t0) / 1000).toFixed(0) + ' s)', checks, 'Report-only. Each line is the share of moments where the rule breaks; e.g. shows the first one found.');
