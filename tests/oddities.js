// Edge-case bank, part 3: the oddity scan. Plays 10,000 seeded V2 trips and watches every frame for things that should never
// happen on a court, whatever the play: bodies stacked on each other, a holder frozen in place, teleports, a ball away from its
// holder, players off the floor, wrong-way runs at the start of a break, shots judged open with a man on the shooter, broken
// numbers (NaN), hung trips and impossible scores. Each oddity prints a rate per 100 trips and the first case found (seed, trip,
// time, who) so it can be replayed.
// REPORT-ONLY for now (tests/lib/bank.js): exits 0 unless --strict.
// node tests/oddities.js [trips, default 10000] [--strict]
const B = require('./lib/bank.js'), { E, dist, speed } = B;
const N = +process.argv.find((a, i) => i > 1 && /^\d+$/.test(a)) || 10000, SEEDS = [99, 7, 123], t0 = Date.now();
const O = {}; const add = (k, ex) => { const c = (O[k] = O[k] || { hits: 0, ex: null }); c.hits++; if (!c.ex && ex) c.ex = ex; };
const DT = 1 / 30;
let trips = 0;
const W = [{
  start(sim, c) {
    c.o = { prev: sim.P.map((p) => ({ x: p.x, y: p.y })), stack: {}, stackHit: {}, frozen: 0, frozenHit: false, away: 0, awayHit: false, d0: null, worst: sim.P.map(() => 0), pts0: sim.score[sim.offTeam], seen: {} };
    const hp = E.hoop(sim.offTeam); c.o.hp = hp; c.o.d0 = sim.P.map((p) => dist(p, hp));
  },
  step(sim, c) {
    if (sim.done) return;
    const o = c.o, at = (who) => ({ seed: c.seed, trip: c.trip, t: +(sim.t - c.t0).toFixed(2), who });
    const once = (k, ex) => { if (!o.seen[k]) { o.seen[k] = 1; add(k, ex); } };
    const P = sim.P, H = sim.holder();
    // broken numbers and players off the floor
    P.forEach((p) => {
      if (!isFinite(p.x) || !isFinite(p.y)) once('nan', at(p.name));
      else if (p.x < -3 || p.x > 53 || p.y < -3 || p.y > 97) once('offFloor', Object.assign(at(p.name), { x: +p.x.toFixed(1), y: +p.y.toFixed(1) }));
    });
    if (!isFinite(sim.ball.x) || !isFinite(sim.ball.y)) once('nan', at('ball'));
    // teleports: more than 1.2 ft in one frame (36 ft/s; the fastest sprint is about 21)
    // the ball: a pass is about 1.3 ft a frame and a shot under 2, so 4+ ft is a jump (e.g. a pass replaced in mid-air, Dec 4).
    // Only within one state (held both frames, or in the same kind of flight): a rebound or a steal snapping to the man who grabs it is the
    // court's job to smooth, not the engine's.
    const bs = sim.ball.fly ? sim.ball.fly.type : sim.ball.h >= 0 ? 'held' : 'loose'; // by type, so a pass replaced by another pass in mid-air counts
    if (o.pb && sim.t - c.t0 > 0.1 && bs === o.pbs && bs !== 'loose') { const jb = dist(sim.ball, o.pb); if (jb > 4) once('ballJump', Object.assign(at('ball'), { ft: +jb.toFixed(1), fly: sim.ball.fly ? sim.ball.fly.type + ':' + (sim.ball.fly.style || '') : 'held' })); }
    o.pb = { x: sim.ball.x, y: sim.ball.y }; o.pbs = bs;
    P.forEach((p, i) => { const j = dist(p, o.prev[i]); if (j > 1.2 && sim.t - c.t0 > 0.1) once('teleport', Object.assign(at(p.name), { ft: +j.toFixed(2) })); o.prev[i] = { x: p.x, y: p.y }; });
    // stacked bodies: two players' centers under 1 ft apart for half a second
    for (let a = 0; a < 10; a++) for (let b = a + 1; b < 10; b++) {
      const k = a * 10 + b; o.stack[k] = dist(P[a], P[b]) < 1 ? (o.stack[k] || 0) + DT : 0;
      if (o.stack[k] >= 0.5 && !o.stackHit[k]) { o.stackHit[k] = 1; add('stacked', at(P[a].name + ' + ' + P[b].name)); }
    }
    // the holder frozen: barely moving for 4 s in the half court with the clock running (not at the line, not rising)
    if (H && !sim.ftSeq && !sim.gath && sim.o && sim.o.phase === 'run' && sim.sc > 1 && speed(H) < 0.3) o.frozen += DT; else o.frozen = 0;
    if (o.frozen > 4 && !o.frozenHit) { o.frozenHit = true; add('frozen', at(H.name)); }
    // the ball away from the man who has it
    if (H && !sim.ball.fly && dist(sim.ball, H) > 3) o.away += DT; else o.away = 0;
    if (o.away > 0.2 && !o.awayHit) { o.awayHit = true; add('ballAway', Object.assign(at(H.name), { ft: +dist(sim.ball, H).toFixed(1) })); }
    // the defense holding a live ball without the trip ending
    if (sim.ball.h >= 0 && !sim.ball.fly && P[sim.ball.h].team !== sim.offTeam) { o.dh = (o.dh || 0) + DT; if (o.dh > 0.5) once('defHolds', at(P[sim.ball.h].name)); } else o.dh = 0;
    if (sim.sc < -0.5) once('clock', Object.assign(at(''), { sc: +sim.sc.toFixed(2) }));
    // wrong-way runs in the first 3 s of a push (tests/transition.js measures the same on fewer trips)
    if (c.kind === 'push' && sim.t - c.t0 < 3 && !sim.st.shots.length && !sim.gath) P.forEach((p, i) => { o.worst[i] = Math.max(o.worst[i], dist(p, o.hp) - o.d0[i]); });
  },
  release(sim, p, rec) {
    const c = sim._bankCtx, at = { seed: c.seed, trip: c.trip, t: +(sim.t - c.t0).toFixed(2), who: p.name, d1: +rec.d1.toFixed(2), dr: rec.dr != null ? +rec.dr.toFixed(2) : null };
    if (rec.dr == null) return;
    if (rec.type !== 'rim') { O.jumpers = O.jumpers || { hits: 0 }; O.jumpers.hits++; if (rec.dr < 3 && rec.d1 >= 5) add('ghostJump', at); }
    else { O.rims = O.rims || { hits: 0 }; O.rims.hits++; if (rec.dr < 2 && rec.d1 >= 5.5) add('ghostRim', at); }
  },
  end(sim, c) {
    trips++; const o = c.o;
    if (c.hung) add('hung', { seed: c.seed, trip: c.trip });
    const pts = sim.score[sim.offTeam] - o.pts0; if (!(pts >= 0 && pts <= 4)) add('score', { seed: c.seed, trip: c.trip, pts });
    if (c.kind === 'push') { O.pushes = O.pushes || { hits: 0 }; O.pushes.hits++; const i = o.worst.findIndex((w) => w >= 6); if (i >= 0) add('wrongWay', { seed: c.seed, trip: c.trip, who: sim.P[i].name, side: sim.P[i].team === sim.offTeam ? 'offense' : 'defense', ft: +o.worst[i].toFixed(1) }); }
  }
}];
W.unshift({ start(sim, c) { sim._bankCtx = c; } });
const per = Math.ceil(N / SEEDS.length);
for (const s of SEEDS) B.sweep({ n: per, seed: s }, W);

const h = (k) => (O[k] ? O[k].hits : 0), ex = (k) => (O[k] ? O[k].ex : null);
const p100 = (k, label, hi) => B.value(label + ', per 100 trips', 100 * h(k) / trips, trips, 0, hi, { pct: false, ex: ex(k) });
const share = (k, of, label, hi) => B.rate(label, h(k), h(of), 0, hi, { ex: ex(k) });
const checks = [
  p100('nan', 'A position that is not a number', 0),
  p100('offFloor', 'A player more than 3 ft off the floor', 0),
  p100('teleport', 'A player jumps more than 1.2 ft in one frame', 0),
  p100('ballJump', 'The ball jumps 4+ ft in one frame (held, or the same kind of flight)', 0),
  p100('stacked', 'Two bodies stacked (centers under 1 ft apart for 0.5 s)', 0.5),
  p100('frozen', 'The man with the ball frozen 4+ s in the half court', 0.5),
  p100('ballAway', 'The ball 3+ ft from the man holding it', 0),
  p100('defHolds', 'The defense holds a live ball and the trip goes on', 0),
  p100('clock', 'The shot clock runs past zero', 0),
  p100('hung', 'A trip that never ends (4,000 frames)', 0),
  p100('score', 'A trip worth less than 0 or more than 4 points', 0),
  share('wrongWay', 'pushes', 'Push: someone runs 6+ ft the wrong way in the first 3 s (share of pushes)', 0.02),
  share('ghostJump', 'jumpers', 'Jumper with a man within 3 ft scored 5+ ft open (share of jumpers)', 0.02),
  share('ghostRim', 'rims', 'Rim shot with a man within 2 ft scored wide open (share of rim shots)', 0.01)
];
B.report('Oddity scan (V2): ' + trips + ' trips on seeds ' + SEEDS.join('/') + ' (' + ((Date.now() - t0) / 1000).toFixed(0) + ' s)', checks, 'Report-only. e.g. gives seed, trip and time of the first case, to replay it.');
