// The V2 court for a trip with no recording (Dec 4 2026, V1 archived): src/sim/fromframes.ts rebuilds a recording from the
// trip's compact frames, so a reloaded game, a friend's trip this phone cannot re-run exactly, or any saved trip still
// plays on the V2 court and never on the archived V1 board. Checked against the real recorder on the same possessions:
// the same flights (kind, thrower, receiver, timing; a trip in 100 may read one flight more or less, a flight in 100 another thrower), the same shots made and missed, the same length, players within a
// fraction of a foot, and the court's motion layer loads every one. node tests/fromframes.js [possessions]
const S = require('./lib/src.js')('tests/lib/fromframes-entry.ts');
const { runPossession, recFromFrames, Recorder, Motion, C, K } = S;
const N = +process.argv[2] || 400;
let odd = 0, who = 0, bad = 0, n = 0, err = 0, errN = 0, worst = 0, flights = 0; const fail = (m) => { bad++; if (bad <= 25) console.log('FAIL ' + m); };
const kindOf = (f) => (f.kind === 'shot' || f.kind === 'ft' || f.kind === 'loose' ? f.kind : 'pass');
for (const rv of [1, 0]) for (let i = 0; i < (rv ? N : Math.ceil(N / 4)); i++) {
  const teams = C.deal(900 + i), G = { rv, teams, off: i % 2, score: [i % 9, i % 6], hist: [], hot: {}, calls: [[], []], pos: i % 14, total: 14, lvl: i % 3 }, rand = C.rng(i + 3);
  const ai = C.aiOff(G, G.off, i % 3, rand, []), call = C.aiDef(G, 1 - G.off, i % 3, rand); if (i % 11 === 0) call.late = 'foul';
  const seed = 5000 + i, r = runPossession({ G: JSON.parse(JSON.stringify(G)), po: C.offPlan(ai.play, G, false, ai.fb), pd: C.defPlan(call, G.teams[1 - G.off]), seed, record: true });
  const real = r.rec, ids = teams[0].concat(teams[1]), hg = ids.map((id) => C.P(id).r.hgt), tag = 'rv' + rv + ' seed ' + seed;
  let fake; try { fake = recFromFrames(r.res, hg, seed); new Motion(fake, ids.map((id, j) => ({ name: 'x', hgt: hg[j], wgt: 210, team: j < 5 ? 0 : 1, num: 1, mine: j < 5 }))); } catch (e) { fail(tag + ': ' + e.message); continue; }
  n++;
  if (fake.off !== real.off) fail(tag + ': team with the ball');
  if (Math.abs(real.dur - fake.dur) > 0.2) fail(tag + ': length ' + real.dur + ' vs ' + fake.dur);
  const A = real.flights, B = fake.flights; flights += A.length;
  if (A.map(kindOf).join() !== B.map(kindOf).join()) { odd++; if (odd > 1 + n / 100) fail(tag + ': flights ' + A.map(kindOf).join(' ') + ' | ' + B.map(kindOf).join(' ')); continue; }
  A.forEach((a, j) => { const b = B[j];
    if (a.from !== b.from || (a.kind !== 'shot' && a.kind !== 'ft' && a.kind !== 'loose' && a.to !== b.to)) { who++; if (who > 1 + flights / 100) fail(tag + ': flight ' + j + ' ' + a.from + '>' + a.to + ' vs ' + b.from + '>' + b.to); } // a handoff and a pass in one step: the frames never show the man in between (allowed in 1 flight in 100)
    if (Math.abs(a.t0 - b.t0) > 0.2 || Math.abs(a.t1 - b.t1) > 0.3) fail(tag + ': flight ' + j + ' times ' + a.t0 + '-' + a.t1 + ' vs ' + b.t0 + '-' + b.t1);
    if (a.shot && (a.shot.make !== b.shot.make || (a.shot.result === 'blocked') !== (b.shot.result === 'blocked'))) fail(tag + ': shot ' + j + ' make/block differs'); });
  const m = Math.min(real.tracks.t.length, fake.tracks.t.length);
  for (let k = 0; k < m; k++) for (let p = 0; p < 10; p++) { const a = K.playerAt(real, k, p), b = K.playerAt(fake, k, p), d = Math.hypot(a.x - b.x, a.y - b.y); err += d; errN++; if (d > worst) worst = d; }
}
// live 4th quarter trips (their frames come from C.v2.q4Run, with a frame at the end too): rebuilt, they load and match
let q4 = 0;
for (let i = 0; i < 6; i++) {
  const rand = C.rng(1000 + i), seed0 = 77 + i, G = { mode: 'cpu', fmt: 'q4', n: 5, lvl: 1, seed: seed0, teams: C.deal(seed0), off: seed0 % 2, pos: 10, total: 10, score: [40, 41], hist: [], hot: {}, calls: [[], []], phase: 'play', rv: true };
  const q = C.v2.q4Start(G); q.stage = 'live'; q.plans = [C.v2.q4AiPlan(G, 0, 1, rand), C.v2.q4AiPlan(G, 1, 1, rand)];
  for (let g = 0; g < 30 && q.stage === 'live'; g++) {
    const t = G.off, pick = C.v2.q4Pick(q.plans[t], Math.floor(q.trip / 2)), call = q.plans[1 - t].def.call, seed = Math.floor(rand() * 1e9) + 1, rc = new Recorder(seed);
    const res = C.v2.q4Run(G, pick, call, seed, { resume: q.resume, watch: rc.watch }), real = rc.finish(), ids = G.teams[0].concat(G.teams[1]), hg = ids.map((id) => C.P(id).r.hgt);
    let fake; try { fake = recFromFrames(res, hg, seed); new Motion(fake, ids.map((id, j) => ({ name: 'x', hgt: hg[j], wgt: 210, team: j < 5 ? 0 : 1, num: 1, mine: j < 5 }))); } catch (e) { fail('live 4th seed ' + seed + ': ' + e.message); break; }
    q4++;
    if (real.flights.filter((f) => f.kind === 'shot').map((f) => f.shot.make).join() !== fake.flights.filter((f) => f.kind === 'shot').map((f) => f.shot.make).join()) fail('live 4th seed ' + seed + ': shots differ');
    if (Math.abs(real.dur - fake.dur) > 0.3) fail('live 4th seed ' + seed + ': length ' + real.dur + ' vs ' + fake.dur);
    C.v2.q4Apply(G, pick, call, res);
  }
}
const mean = err / errN;
if (mean > 0.1) fail('players are ' + mean.toFixed(3) + ' ft off on average (want under 0.1)');
if (worst > 1.5) fail('a player is ' + worst.toFixed(2) + ' ft off at worst (want under 1.5)');
console.log(n + ' possessions and ' + q4 + ' live 4th trips rebuilt from frames, ' + flights + ' flights (' + odd + ' trips read with a flight more or less, ' + who + ' with another thrower or receiver); players off by ' + mean.toFixed(3) + ' ft on average, ' + worst.toFixed(2) + ' at worst');
if (bad) { console.log(bad + ' failures'); process.exit(1); }
console.log('PASS');
