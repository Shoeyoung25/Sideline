// Edge-case bank, part 1: scenario rules taken from engine bugs already fixed (docs/ENGINE_V2.md, Dec 3 and 4 2026), checked as
// rates over seeded V2 trips. Each rule names a situation (a precondition watched on the court) and what must (not) happen next.
// Reads are noisy, so each one is a rate over many trips, not a single replay.
// Report-only except checks marked gate (11 and 11b since the passing vision PR); --strict makes every miss fail.
// The rules-based engine restructure turns these into gates one by one as each Stage 2 PR lands.
// node tests/scenarios.js [trips per seed] [--strict]
const B = require('./lib/bank.js'), { E, C, dist, speed, seg, isThreeSpot } = B;
const N = +process.argv.find((a, i) => i > 1 && /^\d+$/.test(a)) || 2000, SEEDS = [99, 7, 123], t0 = Date.now();
const hoopOf = (sim) => E.hoop(sim.offTeam), nearestDef = (sim, p) => { let b = null, bd = 1e9; sim.defs().forEach((q) => { const d = dist(q, p); if (d < bd) { bd = d; b = q; } }); return { q: b, d: bd }; };
const trans = (sim) => sim.startKind === 'push' && sim.o && sim.o.phase === 'trans';
const tally = {}; const T = (k) => (tally[k] = tally[k] || { n: 0, hits: 0, ex: null });
const hit = (k, yes, ex) => { const c = T(k); c.n++; if (yes) { c.hits++; if (!c.ex && ex) c.ex = ex; } };

// --- watchers on ordinary computer trips ---
const W = [];

// 2-4. The open floor: defenders behind the ball never run back up past it; the outlet guard does not park in the backcourt;
// a break handler at the top with nothing there sets it up at once (Dec 3 fixes in updDefTrans, chainStart and updTrans).
W.push({
  start(sim, c) { c.tr = { behind: {}, back: 0, run: {}, top: 0, prev: null, wrong: 0, park: 0, stand: 0, any: false }; },
  step(sim, c) {
    const R = c.tr; if (!trans(sim)) { R.prev = null; return; }
    R.any = true; const hp = hoopOf(sim), dB = dist(sim.ball, hp), now = sim.P.map((p) => dist(p, hp));
    sim.defs().forEach((q) => {
      const i = q.i, dD = now[i]; if (dD < dB - 1) R.behind[i] = true;
      if (R.prev && R.behind[i] && dD > dB + 1 && dD > R.prev[i]) { R.run[i] = (R.run[i] || 0) + dD - R.prev[i]; if (R.run[i] >= 3 && !R.wrong) R.wrong = { trip: c.trip, seed: c.seed, who: q.name, t: +(sim.t - c.t0).toFixed(1) }; }
    });
    const H = sim.holder();
    sim.offs().forEach((p) => {
      const hy = E.w2h(sim.offTeam, p.x, p.y).hy, idle = p !== H && hy > 47 && speed(p) < 3;
      R.backT = R.backT || {}; R.backT[p.i] = idle ? (R.backT[p.i] || 0) + 1 / 30 : 0;
      if (R.backT[p.i] > 1.5 && !R.park) R.park = { trip: c.trip, seed: c.seed, who: p.name };
    });
    if (H) { const d = dist(H, hp), idle = d > 19 && d < 27 && speed(H) < 1; R.topT = idle ? (R.topT || 0) + 1 / 30 : 0; if (R.topT > 1.0 && !R.stand) R.stand = { trip: c.trip, seed: c.seed, who: H.name }; }
    R.prev = now;
  },
  end(sim, c) { const R = c.tr; if (!R.any) return; hit('wrongway', !!R.wrong, R.wrong); hit('outlet', !!R.park, R.park); hit('topstand', !!R.stand, R.stand); }
});

// 5. A man within 3 ft at release: the jumper is never scored as 5+ ft open (Dec 3 hand-lag fix; tests/engine2.js "ghost").
// 10. A player who forgets the play never shoots with a hand in his face (the Shamet case, Dec 4).
// 14. A wide-open dunk is never passed up for a contested three.
// Pull-ups into a hand mid-play (Dec 4, #55), end-of-play chucking (the drawn shot fired into a hand, Dec 4, #57) and deep threes
// left open (#56) ride on the same shot hooks.
W.push({
  ev(sim, txt) { if (/forgets the play/.test(txt)) { const H = sim.holder(); if (H) sim._bankFg = { i: H.i, t: sim.t }; } },
  gather(sim, p, s) {
    const fg = sim._bankFg; sim._bankFg = null;
    const tight = s.d1 < 3.975, jumper = s.type === 'three' || s.type === 'mid' || s.type === 'short', o = sim.o || {};
    if (fg && fg.i === p.i && sim.t - fg.t < 0.2) hit('forgot', tight, { who: p.name, d1: +s.d1.toFixed(2), type: s.type });
    sim._bankG = { i: p.i, d1: s.d1, type: s.type, sc: sim.sc, pu: !!p.dribbled, play: !!(o.beats && !o.gen), dist: dist(p, hoopOf(sim)) };
    if (p.dribbled && (s.type === 'three' || s.type === 'mid')) { T('pu').n++; if (tight) { T('pu').hits++; if (o.beats && !o.gen) T('puPlay').hits++; } }
    const es = sim._bankEs, mine = (b) => !!(b && b.some((a) => a.s === p.slot && a.k === 'sh')), drawn = (es && es.slot === p.slot && sim.t - es.t < 0.15) || !!(o.beats && !o.gen && (mine(o.beats[o.bi]) || mine(o.beats[o.bi + 1])));
    if (drawn && jumper && s.d1 < 3 && sim.sc > 6) { T('drawnTight').hits++; if (!T('drawnTight').ex) T('drawnTight').ex = { who: p.name, d1: +s.d1.toFixed(2), sc: +sim.sc.toFixed(1), type: s.type }; }
  },
  release(sim, p, rec) {
    if (rec.type !== 'rim' && rec.dr != null) hit('ghost', rec.dr < 3 && rec.d1 >= 5, { who: p.name, dr: +rec.dr.toFixed(2), d1: +rec.d1.toFixed(2) });
    if (rec.type === 'three' && rec.d1 < 4) {
      const hp = hoopOf(sim), free = sim.offs().find((q) => q !== p && dist(q, hp) < 6 && nearestDef(sim, q).d >= 6 && sim.defs().every((d) => { const z = seg(d, p, q); return z.u < 0.1 || z.u > 0.9 || z.d >= 3; }));
      hit('dunk', !!free, free && { shooter: p.name, d1: +rec.d1.toFixed(2), open: free.name });
    }
    if (rec.type === 'three' && rec.dist >= 28) hit('deep3', rec.d1 >= 6, { who: p.name, dist: +rec.dist.toFixed(1), d1: +rec.d1.toFixed(2), pu: rec.pu });
  },
  end(sim, c) { T('trips').n++; }
});
// the end-of-play markers (the shot at the end of a step, the drawn options) are gone by the time he gathers: copy them every step
W.push({ step(sim) {
  const o = sim.o, H = sim.holder(); if (!o) return;
  if (o.endSh >= 0) sim._bankEs = { slot: o.endSh, t: sim.t + 1 / 30 };
  else if (H && o.opt && o.opt.list && o.opt.list.some((q) => q.k === 'sh')) sim._bankEs = { slot: H.slot, t: sim.t + 1 / 30 }; // the drawn options at the end of a play
} });

// 6-7. Cutters (Dec 4, tests/cutters.js): a catch on the run 9 to 17 ft out with his man beaten and an open lane finishes at the rim;
// with help walling the lane he pulls up, floats or moves it.
// 8. A kick-out catch with the closeout already there and more than 12 s left: no catch-and-shoot three (the o.soc re-read).
// 9. A driver 14 ft out with help at the rim early in the clock: no long two, he keeps going (Dec 3 floater-fallback fix).
// 13. A deep shooter is picked up past 28 ft: no 0.7 s with the ball out there and nobody within 8 ft (Dec 4 pickup cap).
W.push({
  start(sim, c) { c.q = null; c.k = null; c.dr = {}; c.deep = {}; c.prevFly = null; },
  step(sim, c) {
    const H = sim.holder(), hp = hoopOf(sim), wasPass = c.prevFly === 'pass'; c.prevFly = sim.ball.fly ? sim.ball.fly.type : null;
    if (c.q && sim.t - c.q.t > 3) { c.q.out = 'none'; c.q = null; }
    if (c.k && sim.t - c.k.t > 1.2) { hit('kick', false); c.k = null; }
    if (!H || sim.ball.fly) return;
    if (wasPass && H.catchT === sim.t) {
      const d = dist(H, hp), v = speed(H);
      if (d >= 9 && d < 17 && v > 4 && ((hp.x - H.x) * H.vx + (hp.y - H.y) * H.vy) / (d * v) > 0.4) {
        const lane = typeof sim.laneOpen === 'function' ? sim.laneOpen(H) : null, beat = typeof sim.beaten === 'function' ? sim.beaten(H) : null;
        c.q = { i: H.i, t: sim.t, lane, beat };
      }
      if (isThreeSpot(sim, H) && nearestDef(sim, H).d <= 3.5 && sim.sc > 12 && !trans(sim)) c.k = { i: H.i, t: sim.t, who: H.name };
    }
    if (H.driving && H.dribbled && sim.sc > 12 && !trans(sim)) {
      const d = dist(H, hp), on = nearestDef(sim, H).q, help = sim.defs().some((q) => q !== on && dist(q, hp) < 6);
      if (d >= 13 && d <= 16 && help && !c.dr[H.i]) c.dr[H.i] = { t: sim.t, who: H.name };
    }
    const d3 = dist(H, hp);
    if (!trans(sim) && H.r.three >= 85 && d3 >= 28 && d3 <= 36 && sim.sc > 2) {
      const e = c.deep[H.i] = c.deep[H.i] || { n: 0, open: 0, bad: false, who: H.name };
      if (!e.n) e.n = 1; e.open = nearestDef(sim, H).d > 8 ? e.open + 1 / 30 : 0; if (e.open > 0.7 && !e.bad) e.bad = { who: H.name, trip: c.trip, seed: c.seed, ft: +d3.toFixed(1) };
    }
  },
  gather(sim, p, s) {
    const c = sim._bankCtx; if (!c) return;
    if (c.q && c.q.i === p.i) { c.q.out = 'shot'; c.q.type = s.type; cut(c.q); c.q = null; }
    if (c.k && c.k.i === p.i) { hit('kick', s.type === 'three' && !p.dribbled, { who: p.name, d1: +s.d1.toFixed(2), sc: +sim.sc.toFixed(1) }); c.k = null; }
    const dv = c.dr[p.i]; if (dv && !dv.done && sim.t - dv.t < 2) { dv.done = true; hit('long2', s.type === 'mid', { who: p.name, type: s.type, ft: +dist(p, hoopOf(sim)).toFixed(1) }); }
  },
  pass(sim, H) {
    const c = sim._bankCtx; if (!c) return;
    if (c.q && c.q.i === H.i) { c.q.out = 'pass'; cut(c.q); c.q = null; }
    if (c.k && c.k.i === H.i) { hit('kick', false); c.k = null; }
    const dv = c.dr[H.i]; if (dv && !dv.done && sim.t - dv.t < 2) { dv.done = true; hit('long2', false); }
  },
  end(sim, c) { if (c.q) cut(Object.assign(c.q, { out: 'none' })); if (c.k) hit('kick', false); Object.values(c.dr).forEach((dv) => { if (!dv.done) hit('long2', false); }); Object.values(c.deep).forEach((e) => hit('deepOpen', !!e.bad, e.bad)); }
});
function cut(q) { if (q.lane == null) return; const rim = q.out === 'shot' && q.type === 'rim', jump = q.out === 'shot' && !rim; if (q.lane && q.beat) { hit('cutRim', rim); hit('cutJump', jump); } else if (!q.lane) hit('cutShut', !rim); }
W.unshift({ start(sim, c) { sim._bankCtx = c; } });

// 11. Passes: a defender glued in the line is not thrown through (a lob, an overhead or a bounce goes past him, or the pass is
// not chosen); a fronted catcher at the rim gets a lob. 12. Nobody stands in the line of the half-court inbound.
// Passes through bodies: frames a chest pass in the air goes right through a defender (courtmotion measured 0.24 a trip, Dec 4).
W.push({
  start(sim, c) { c.thru = 0; },
  pass(sim, H, T2) {
    const o = sim.o || {}, glued = sim.defs().find((q) => { const z = seg(q, H, T2); return z.u > 0.12 && z.u < 0.88 && z.d < 1.2; });
    sim._bankP = { glued: !!glued, safe: !!o.safe, front: dist(T2, hoopOf(sim)) < 8 && sim.defs().some((q) => { const z = seg(q, H, T2); return z.u > 0.6 && z.u < 0.97 && z.d < 2 && dist(q, T2) < 4; }) };
    if (o.safe) { const inb = sim.defs().find((q) => { const z = seg(q, H, T2); return z.u > 0.1 && z.u < 0.9 && z.d < 1.5; });
      hit('inbLine', !!inb, inb && { who: inb.name, guards: dist(inb, H) < dist(inb, T2) ? 'the inbounder' : 'the catcher', ft: +dist(H, T2).toFixed(1) }); }
  },
  passed(sim, H, T2) {
    const P = sim._bankP; sim._bankP = null; if (!P || P.safe) return;
    const f = sim.ball.fly, style = f && f.type === 'pass' ? f.style || 'chest' : null; if (!style) return; // picked off or thrown away: the pass risk did its job
    if (P.glued) hit('glued', style === 'chest', { from: H.name, to: T2.name, style });
    if (P.front) hit('frontLob', style !== 'lob', { from: H.name, to: T2.name, style });
  },
  step(sim, c) {
    const f = sim.ball.fly; if (!f || f.type !== 'pass' || f.style === 'lob' || f.style === 'overhead') return;
    const u = (sim.t - f.t0) / f.dur; if (u < 0.15 || u > 0.85) return;
    if (sim.defs().some((q) => dist(q, sim.ball) < 1.0)) c.thru++;
  },
  end(sim, c) { T('thru').n++; T('thru').hits += c.thru; }
});

for (const s of SEEDS) B.sweep({ n: N, seed: s }, W);

// --- 1. Down 3 with the clock running out: never a two (need3Now and the shoot() veto, every late-game path) ---
const L = [{
  start(sim, c) { sim._bankCtx = c; },
  release(sim, p, rec) { hit('down3', rec.type !== 'three', { who: p.name, type: rec.type, sc: +sim.sc.toFixed(2) }); }
}];
for (const s of SEEDS) B.sweep({ n: Math.round(N / 4), seed: s + 1, chain: false, po: (po) => Object.assign({}, po, { need3: true }), setup: (sim, G, c) => { sim.score[sim.defTeam] = sim.score[sim.offTeam] + 3; sim.clutch = true; sim.sc = 2.4 + (c.trip % 6) * 0.6; } }, L);

// --- Zone start frenzy (Dec 4): with a zone called, defenders are placed in shape, not sent across each other at the start.
// Judged against man looks on the same seeds: feet run in the first 4 s over the net feet moved (a zone shifts with each pass, so
// it may run a little more than man, not a lot more; before the fix it was about 175 ft run for 94 net).
const zoneW = (key) => [{
  start(sim, c) { c.z = { run: 0, prev: sim.defs().map((q) => ({ x: q.x, y: q.y })), first: sim.defs().map((q) => ({ x: q.x, y: q.y })) }; },
  step(sim, c) { const z = c.z; if (sim.t - c.t0 > 4 || z.done) { if (!z.done) { z.done = true; z.net = sim.defs().reduce((a, q, k) => a + dist(q, z.first[k]), 0); } return; } sim.defs().forEach((q, k) => { z.run += dist(q, z.prev[k]); z.prev[k] = { x: q.x, y: q.y }; }); },
  end(sim, c) { const z = c.z; if (!z.done || c.kind === 'push') return; const r = T(key + 'Run'); r.n++; r.hits += z.run; const n = T(key + 'Net'); n.n++; n.hits += z.net; }
}];
for (const s of SEEDS) {
  B.sweep({ n: Math.round(N / 4), seed: s + 2, chain: false, def: (call, G) => Object.assign({}, call, C.LOOKS[4 + (G.pos % 3)]) }, zoneW('zone'));
  B.sweep({ n: Math.round(N / 4), seed: s + 2, chain: false, def: (call, G) => Object.assign({}, call, C.LOOKS[G.pos % 2]) }, zoneW('man'));
}

const r = (k, label, lo, hi, min, gate) => { const c = T(k); return B.rate(label, c.hits, c.n, lo, hi, { ex: c.ex, min: min == null ? 40 : min, gate: !!gate }); };
const per100 = (k, label, lo, hi) => B.value(label + ', per 100 trips', 100 * T(k).hits / Math.max(1, T('trips').n), T('trips').n, lo, hi, { pct: false });
const ratio = (k) => T(k + 'Net').hits ? T(k + 'Run').hits / T(k + 'Net').hits : 0, zoneRatio = ratio('zone'), manRatio = ratio('man');
const checks = [
  r('down3', ' 1. Down 3, 2 to 6 s left: shots that are not threes', 0, 0.02),
  r('wrongway', ' 2. Push: a defender behind the ball runs 3+ ft back up past it (per push)', 0, 0.02),
  r('outlet', ' 3. Push: a man without the ball idles in the backcourt 1.5+ s (per push)', 0, 0.02),
  r('topstand', ' 4. Push: the handler stands at the top 1+ s before setting up (per push)', 0, 0.02),
  r('ghost', ' 5. Jumpers with a man within 3 ft scored 5+ ft open', 0, 0.02),
  r('cutRim', ' 6. Cutter, open lane and man beaten: finishes at the rim', 0.75, 1),
  r('cutJump', ' 6b. Cutter, open lane and man beaten: stops for a jumper or floater', 0, 0.10),
  r('cutShut', ' 7. Cutter, lane walled: pulls up, floats or moves it', 0.6, 1),
  r('kick', ' 8. Catch at the arc, closeout there, 12+ s: catch-and-shoot three', 0, 0.05),
  r('long2', ' 9. Driver 13-16 ft, help at the rim, 12+ s: settles for a long two', 0, 0.05),
  r('forgot', '10. Forgets the play: the shot goes up into a hand (d1 under 4)', 0, 0.02, 10),
  r('glued', '11. A defender glued in the line and the pass is a chest pass through him', 0, 0.02, 40, true), // gate since the passing vision PR
  r('frontLob', '11b. Fronted catcher within 8 ft of the rim: not a lob', 0, 0.10, 20, true), // gate since the passing vision PR (was .26)
  r('inbLine', '12. Half-court inbound with a defender in the line', 0, 0.01),
  Object.assign(r('deepOpen', '13. Shooter 85+ with the ball 28-36 ft out, nobody within 8 ft for 0.7 s', 0, 0.05, 20), { gate: true }), // a gate since the range leash (Dec 4 2026)
  r('deep3', '13b. Threes from 28+ ft scored 6+ ft open', 0, 0.25, 20),
  r('dunk', '14. Contested three with a teammate wide open at the rim and a clear line', 0, 0.02),
  per100('puPlay', 'Pull-up jumpers into a hand in the middle of the play', 0, 2.8),
  per100('drawnTight', 'End of the play: the drawn jumper goes up with a hand in his face (d1 under 3), 6+ s left', 0, 1.0),
  B.value('Passes through a defender: frames a chest or bounce pass overlaps a body, per trip', T('thru').hits / Math.max(1, T('thru').n), T('thru').n, 0, 0.3, { pct: false }),
  B.value('Zone start (first 4 s): feet run over net moved, zone over man (man ' + manRatio.toFixed(2) + ', zone ' + zoneRatio.toFixed(2) + ')', manRatio ? zoneRatio / manRatio : 0, T('zoneNet').n, 0, 1.15, { pct: false, gate: true }) // a gate since the zone matching step (Dec 4 2026, defense thread)
];
const tr = T('trips').n;
B.report('Edge-case scenarios (V2): ' + tr + ' trips on seeds ' + SEEDS.join('/') + ', plus down-3 and zone sweeps (' + ((Date.now() - t0) / 1000).toFixed(0) + ' s)', checks, 'Report-only: "off" marks a rule the engine does not keep yet. Targets come from the restructure plan; see each test comment for the bug behind it.');
