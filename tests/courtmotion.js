// The V2 court's motion, frame by frame (src/court: motion, rig, camera; no drawing). N seeded engine possessions (V1 and V2
// engine, every play) are stepped at 60 fps exactly as the court draws them, and every frame is checked for glitches a
// person would see:
//   - a body or the ball pops (jumps in one frame further than its own motion explains)
//   - a body runs backwards (moving fast in a running gait while facing away from where it goes)
//   - a planted foot slides on the floor
//   - the ball passes through a body in flight (not the passer's or the catcher's)
//   - two bodies stand inside each other
//   - the held ball leaves the holder's hands
//   - the camera jerks (a jump in one frame) or wobbles (turns back and forth)
// node tests/courtmotion.js [possessions] [--list]
const S = require('./lib/src.js')('tests/lib/court-entry.ts');
const { runPossession, Recorder, C, Motion, RIM, rig, ballInHands, Camera } = S;
const N = +process.argv[2] || 160, LIST = process.argv.includes('--list');
const SIZES = [[320, 568], [360, 640], [375, 667], [360, 780], [390, 844], [412, 915], [430, 932], [768, 1024], [844, 390]];
// the test page's stages (tests/court/labels.html), plus the app's own sideways stages, where the watch and live 4th screens fit
// a short court under the HUD (src/app/frame.ts fitBoard: 844x390 gives 464x285 and about 30 ft of floor; 667x375, 360x270)
const STAGES = [[464, 285, 30], [360, 270, 37.2]];
const stage = ([w, h, d0]) => { if (d0) return [w, h, d0]; if (w > h && h < 560) return [Math.round(w * 0.58), h, 47]; const d = Math.min(50, Math.max(30, (h - 170) / (w / 53) - 3)); return [w, Math.round(w / 53 * (d + 4)), d]; };
const fails = {}, ex = {};
const bad = (k, msg) => { fails[k] = (fails[k] || 0) + 1; (ex[k] = ex[k] || []); if (ex[k].length < (LIST ? 100000 : 4)) ex[k].push(msg); };
const hyp = Math.hypot, wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

function gen(n) {
  const out = [];
  for (let i = 0; i < n; i++) {
    const v2 = i % 2 === 1; C.v2.engine(v2);
    try {
      const teams = C.deal(5200 + i), G = { teams, off: i % 2, score: [40 + (i % 7), 41], hist: [], hot: {}, calls: [[], []], pos: 4, total: 14, lvl: 1 + (i % 3) }, rand = C.rng(i + 31);
      const ai = C.aiOff(G, G.off, G.lvl, rand, []), call = C.aiDef(G, 1 - G.off, G.lvl, rand);
      const r = runPossession({ G, po: C.offPlan(ai.play, G, false, ai.fb), pd: C.defPlan(call, G.teams[1 - G.off]), seed: 7300 + i, record: true });
      const ids = teams[0].concat(teams[1]);
      out.push({ i, v2, play: ai.base.name, rec: r.rec, roster: ids.map((id, j) => { const p = C.P(id); return { name: p.last, hgt: p.r.hgt, wgt: p.r.wgt, team: j < 5 ? 0 : 1, num: j % 5 + 1, mine: j < 5 }; }) });
    } finally { C.v2.engine(false); }
  }
  // and live 4th quarters (V2 engine): the only trips with fast breaks, a running clock and late fouls
  C.v2.engine(true);
  try {
    for (let g = 0; g < Math.max(1, Math.round(n / 40)); g++) {
      const seed = 8800 + g, rand = C.rng(seed), G = { mode: 'cpu', fmt: 'q4', n: 5, lvl: 1, seed, teams: C.deal(seed), off: seed % 2, pos: 10, total: 10, score: [40 + g % 5, 42], hist: [], hot: {}, calls: [[], []], phase: 'play' };
      const q = C.v2.q4Start(G); q.stage = 'live'; q.plans = [C.v2.q4AiPlan(G, 0, 1, rand), C.v2.q4AiPlan(G, 1, 1, rand)];
      const ids = G.teams[0].concat(G.teams[1]), roster = ids.map((id, j) => { const p = C.P(id); return { name: p.last, hgt: p.r.hgt, wgt: p.r.wgt, team: j < 5 ? 0 : 1, num: j % 5 + 1, mine: j < 5 }; });
      for (let k = 0; q.stage === 'live' && k < 40; k++) {
        const t = G.off, pick = C.v2.q4Pick(q.plans[t], Math.floor(q.trip / 2)), call = q.plans[1 - t].def.call, sd = Math.floor(rand() * 1e9) + 1, rc = new Recorder(sd);
        const res = C.v2.q4Run(G, pick, call, sd, { resume: q.resume, watch: rc.watch }); out.push({ i: 'q' + g + '.' + k, v2: true, play: '4th: ' + pick.name, rec: rc.finish(), roster });
        C.v2.q4Apply(G, pick, call, res);
      }
    }
  } finally { C.v2.engine(false); }
  return out;
}

/** Everything the court computes for one frame (src/court/player.ts draw()), without drawing it. */
function frame(M, tt, tmp) {
  const B = [], J = [], dribbleAt = (i, t) => { const c = (t * 2.3 + i * 0.37) % 1; return c < 0.5 ? c * 2 : 2 - c * 2; };
  for (let i = 0; i < 10; i++) { B[i] = M.body(i, tt, {}); J[i] = rig(B[i], dribbleAt(i, tt)); }
  const handAt = (i, at) => { const b = M.body(i, at, tmp), d = dribbleAt(i, at); return ballInHands(b, rig(b, d), d); };
  const hand = (h) => (h >= 0 && J[h] ? ((p) => ({ x: p[0], y: p[1], z: p[2] }))(ballInHands(B[h], J[h], dribbleAt(h, tt))) : null);
  const ball = M.ballDrawn ? M.ballDrawn(tt, hand, handAt) : M.ball(tt, hand);
  if (!M.ballDrawn && ball.flight) { // the court before Dec 4 2026 (to measure it): a 0.14 s ease out of the hands and 0.12 s into them
    const fl = ball.flight, ease = (u) => u * u * (3 - 2 * u), h0 = (i, at) => { const b = M.body(i, at, tmp); return ballInHands(b, rig(b, 0), 0); };
    if (fl.from >= 0 && tt - fl.t0 < 0.14) { const h = h0(fl.from, fl.t0), u = ease(Math.max(0, (tt - fl.t0) / 0.14)); ball.x = h[0] + (ball.x - h[0]) * u; ball.y = h[1] + (ball.y - h[1]) * u; ball.z = h[2] + (ball.z - h[2]) * u; }
    if (fl.to >= 0 && fl.t1 - tt < 0.12) { const h = h0(fl.to, fl.t1), u = ease(Math.max(0, 1 - (fl.t1 - tt) / 0.12)); ball.x += (h[0] - ball.x) * u; ball.y += (h[1] - ball.y) * u; ball.z += (h[2] - ball.z) * u; }
  }
  return { B, J, ball, dribble: dribbleAt };
}
const shotOf = (M, tt) => M.shots.find((s) => tt >= s.t0 - 0.35 && tt < s.t1 + 1.1) || null;

const RUNNING = new Set(['jog', 'run', 'sprint', 'drive', 'cut', 'dribble']);
function check(P) {
  const M = new Motion(P.rec, P.roster), tmp = {}, tag = (tt) => `#${P.i}${P.v2 ? ' v2' : ''} ${P.play} t=${tt.toFixed(2)}`;
  const dt = 1 / 60, end = M.dur + Motion.TAIL;
  let lastH = -2, tGot = 0, prev = null, prev2 = null, backRun = new Array(10).fill(0), inside = {};
  for (let tt = 0; tt <= end + 1e-9; tt += dt) {
    const F = frame(M, Math.min(tt, M.dur + Math.min(Motion.TAIL, tt - M.dur)), tmp), { B, J, ball } = F;
    // pops: the second difference (a jump that the motion before and after does not explain), bodies and the ball
    if (prev && prev2) {
      for (let i = 0; i < 10; i++) {
        const ax = B[i].x - 2 * prev.B[i].x + prev2.B[i].x, ay = B[i].y - 2 * prev.B[i].y + prev2.B[i].y;
        if (hyp(ax, ay) > 0.35) bad('body pops', tag(tt) + ` p${i} ${hyp(ax, ay).toFixed(2)} ft`);
        const df = Math.abs(wrap(B[i].f - prev.B[i].f)); if (df > 0.4) bad('body spins in one frame', tag(tt) + ` p${i} ${(df * 57).toFixed(0)} deg`);
      }
      const bx = ball.x - 2 * prev.ball.x + prev2.ball.x, by = ball.y - 2 * prev.ball.y + prev2.ball.y, bz = ball.z - 2 * prev.ball.z + prev2.ball.z, a = hyp(bx, by, bz);
      // a bounce off the floor, a catch and a release legitimately turn the ball quickly: 0.9 ft in one frame is a pop at any of them
      const impact = M.rec.flights.some((f) => Math.abs(f.t0 - tt) < 0.05 || Math.abs(f.t1 - tt) < 0.05); // a catch stops a ball, a pass sends it
      if (a > (impact ? 1.25 : 1.1) && Math.min(ball.z, prev.ball.z, prev2.ball.z) > 0.7 && ball.kind !== 'net' && ball.kind !== 'rim' && !M.events.some((e) => e.k === 'block' && Math.abs(e.t - tt) < 0.05)) bad('ball pops', tag(tt) + ` ${a.toFixed(2)} ft (${prev.ball.kind}->${ball.kind}, holder ${prev.ball.holder}->${ball.holder})`);
    }
    for (let i = 0; i < 10; i++) {
      const b = B[i];
      // running backwards: moving at a run in a forward gait while facing more than 110 degrees off the way he goes
      if (prev && RUNNING.has(b.act) && b.z === 0) {
        const vx = (b.x - prev.B[i].x) / dt, vy = (b.y - prev.B[i].y) / dt, sp = hyp(vx, vy);
        if (sp > 7 && Math.abs(wrap(Math.atan2(vy, vx) - b.f)) > 1.92) backRun[i]++; else backRun[i] = 0;
        if (backRun[i] === 20) bad('runs backwards', tag(tt) + ` p${i} ${b.act} ${sp.toFixed(1)} ft/s`);
      } else backRun[i] = 0;
      // planted feet: a foot on the floor in two frames moves less than 2.5 ft/s
      // planted feet: a foot on the floor in two frames does not move (0.5 ft/s allowed)
      if (prev) for (let k = 0; k < 2; k++) { const f = J[i].feet[k], q = prev.J[i].feet[k]; if (f[2] < 0.01 && q[2] < 0.01) { const v = hyp(f[0] - q[0], f[1] - q[1]) / dt; if (v > 0.5) bad('foot slides', tag(tt) + ` p${i} ${b.act} ${v.toFixed(1)} ft/s (body ${b.v.toFixed(1)})`); } }
      // feet stay under the body (a leg never stretches past 1.5 of its length (bodies are drawn 1.28 times life across) from the hip)
      for (let k = 0; k < 2; k++) { const f = J[i].feet[k], h = J[i].hips[k], d = hyp(f[0] - h[0], f[1] - h[1], f[2] - h[2]) / (b.H * 0.53); if (d > 1.5) bad('leg stretched', tag(tt) + ` p${i} ${b.act} ${d.toFixed(2)} of its length (body ${b.v.toFixed(1)} ft/s)`); }
      // limbs and the ball never pop: hands move less than 1 ft between frames more than the body does
      if (prev) for (let k = 0; k < 2; k++) { const h = J[i].hands[k], q = prev.J[i].hands[k], d = hyp(h[0] - q[0] - (b.x - prev.B[i].x), h[1] - q[1] - (b.y - prev.B[i].y), h[2] - q[2] - (b.z - prev.B[i].z)); if (d > 0.85) bad('hand pops', tag(tt) + ` p${i} ${prev.B[i].act}->${b.act} ${d.toFixed(2)} ft`); }
    }
    // two bodies inside each other (torso centres closer than 1.1 ft for a quarter second)
    for (let i = 0; i < 10; i++) for (let j = i + 1; j < 10; j++) { const k = i * 10 + j, d = hyp(B[i].x - B[j].x, B[i].y - B[j].y); if (d < 1.1) { inside[k] = (inside[k] || 0) + 1; if (inside[k] === 15) bad('bodies inside each other', tag(tt) + ` p${i} p${j} ${d.toFixed(2)} ft`); } else inside[k] = 0; }
    // the ball in flight through a body that is not throwing or catching it (inside the torso: within 0.7 ft and between hips and shoulders)
    if (ball.flight) for (let i = 0; i < 10; i++) {
      if (i === ball.flight.from || i === ball.flight.to) continue;
      const b = B[i], J0 = J[i], cx = J0.chest[0], cy = J0.chest[1];
      if (hyp(ball.x - cx, ball.y - cy) < 0.75 && ball.z > J0.hipZ && ball.z < J0.shZ + 0.4) bad('ball through a body', tag(tt) + ` p${i} (${ball.flight.kind})`);
    }
    // a held ball stays in its holder's hands (within 1.6 ft of a hand)
    if (ball.holder !== lastH) { lastH = ball.holder; tGot = tt; }
    if (ball.holder >= 0 && ball.kind === 'held' && ball.z > 1.5 && tt - tGot > 0.15 && !(B[ball.holder].dw > 0.05 && B[ball.holder].dw < 0.95)) { /* not while it is taken or the dribble starts or stops */ const h = J[ball.holder].hands, d = Math.min(hyp(ball.x - h[0][0], ball.y - h[0][1], ball.z - h[0][2]), hyp(ball.x - h[1][0], ball.y - h[1][1], ball.z - h[1][2])); if (d > 1.6 && ball.z > 0.6) bad('held ball away from the hands', tag(tt) + ` p${ball.holder} ${d.toFixed(2)} ft`); }
    prev2 = prev; prev = F;
  }
  return M;
}

let letGo = 0, camFrames = 0;
function camera(P, M, size) { // the camera on one stage: jumps and wobbles
  const [W, H, depth] = stage(size), cam = new Camera(), tmp = {}, dt = 1 / 60, end = M.dur + Motion.TAIL, tag = (tt) => `#${P.i} ${size.join('x')} t=${tt.toFixed(2)}`;
  let p = null, v = null, turns = [], worst = 0, offscreen = 0, ballOut = 0; const out = new Array(10).fill(0); // frames each body has been cut off (a body the framing let go, so the ball and the rim stay, is counted apart)
  for (let tt = 0; tt <= end; tt += dt) {
    const ended = tt > M.dur, at = Math.min(tt, M.dur), F = frame(M, at, tmp), sh = shotOf(M, at);
    let box = null; if (sh && !ended) { const s = F.B[sh.shooter], xs = [s.x, RIM.x], ys = [s.y, RIM.y]; if (sh.contestBy >= 0) { xs.push(F.B[sh.contestBy].x); ys.push(F.B[sh.contestBy].y); } box = { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) }; }
    cam.aim(W, H, { ball: F.ball, box, all: F.B, depth, calm: false }); cam.step(dt);
    const q = [cam.cx * cam.floorScale, cam.cy * cam.floorScale, Math.log(cam.floorScale) * H];
    if (p) {
      const d = [q[0] - p[0], q[1] - p[1], q[2] - p[2]], mv = hyp(...d); worst = Math.max(worst, mv);
      if (mv > 14) bad('camera jumps', tag(tt) + ` ${mv.toFixed(1)} px in a frame`);
      if (v) for (let k = 0; k < 3; k++) if (Math.abs(d[k]) > 0.35 && Math.abs(v[k]) > 0.35 && Math.sign(d[k]) !== Math.sign(v[k])) turns.push(tt);
      v = d;
    }
    p = q; camFrames += 10;
    // every body on screen (feet and head)
    // (with room for the handler's ring and the name under him at the bottom: 2.3 ft)
    for (let i = 0; i < 10; i++) { const b = F.B[i], s = cam.project(b.x, b.y, 0), rg = 2.3 * cam.floorScale; if (cam.held && !cam.held.includes(b)) { out[i] = 0; letGo++; continue; } if (s.x < -6 || s.x > W + 6 || s.y < -6 || s.y > H - rg + 2) out[i]++; else out[i] = 0; if (out[i] === 15) { offscreen++; if (offscreen === 1) bad('a player off the screen', tag(tt) + ` p${i} at ${s.x.toFixed(0)},${s.y.toFixed(0)} of ${W}x${H}`); } }
    const bq = cam.project(F.ball.x, F.ball.y, F.ball.z); ballOut = bq.x < -4 || bq.x > W + 4 || bq.y < -4 || bq.y > H + 4 ? ballOut + 1 : 0; if (ballOut === 30) bad('the ball off the screen for half a second', tag(tt) + ` ${F.ball.kind} at ${bq.x.toFixed(0)},${bq.y.toFixed(0)} of ${W}x${H}`);
  }
  // a wobble: the camera turning back on itself more than twice within a second
  for (let k = 2; k < turns.length; k++) if (turns[k] - turns[k - 2] < 1) { bad('camera wobbles', tag(turns[k])); break; }
  return worst;
}

const t0 = Date.now(), PS = gen(N); let worst = 0;
if (process.env.DBG) { // DBG=id:t0:t1 prints the ball frame by frame
  const [id, a, b] = process.env.DBG.split(':'), P = PS.find((q) => String(q.i) === id), M = new Motion(P.rec, P.roster);
  P.rec.flights.forEach((f) => { if (f.t1 > +a - 1 && f.t0 < +b + 1) console.log(f.kind, f.from, f.to, f.t0.toFixed(3), f.t1.toFixed(3), f.fx.toFixed(1), f.fy.toFixed(1), f.tx.toFixed(1), f.ty.toFixed(1), f.z0, f.z1, f.apex); });
  for (let tt = +a; tt <= +b; tt += 1 / 60) { const F = frame(M, tt, {}), h = F.ball.holder >= 0 ? F.ball.holder : -1; console.log(tt.toFixed(3), F.ball.kind, h, [F.ball.x, F.ball.y, F.ball.z].map((x) => x.toFixed(2)).join(','), h >= 0 ? F.B[h].act + ' hw' + F.B[h].hw.toFixed(2) + ' dw' + F.B[h].dw.toFixed(2) : ''); }
  process.exit(0);
}
for (const P of PS) { const M = check(P); for (const sz of SIZES.concat(STAGES)) worst = Math.max(worst, camera(P, M, sz)); }
console.log(`${PS.length} possessions (${PS.filter((p) => p.v2).length} on the V2 engine, ${PS.filter((p) => /^q/.test(p.i)).length} of them live 4th quarter trips) at 60 fps; camera on ${SIZES.length + STAGES.length} stages, players let go so the ball and the rim stay in ${(100 * letGo / Math.max(1, camFrames)).toFixed(2)}% of body-frames; biggest move in a frame ${worst.toFixed(1)} px (${((Date.now() - t0) / 1000).toFixed(0)} s)`);
// Hard rules (none allowed) and a small allowance for the few that are judgement calls at the edges of a motion. The ball
// passing through a body is the engine's passing lane, not the drawing: it is reported, not failed (see CODE.md).
const per = PS.length / 160 / 1.05, ALLOW = { 'leg stretched': Math.max(110, 120 * per), 'hand pops': 20 * per, 'held ball away from the hands': 20 * per, 'ball pops': Math.max(5, 6 * per), 'runs backwards': 6 * per, 'a player off the screen': Math.max(4, 5 * per), 'camera wobbles': Math.max(4, 5 * per), /* (the rare sideways trip where the ring of a man sprinting back, or the turn of a pull-back, beats the camera by a few pixels) */ 'ball through a body': Infinity };
let total = 0;
for (const k in fails) { const over = fails[k] > (ALLOW[k] || 0); if (over) total += fails[k]; console.log(over ? 'FAIL' : 'note', String(fails[k]).padStart(5), k + (ALLOW[k] ? ` (allowed ${ALLOW[k] === Infinity ? 'any: the engine\'s' : Math.floor(ALLOW[k])})` : ''), '\n       ' + ex[k].join('\n       ')); }
console.log(total ? total + ' glitch frames over the limits' : 'V2 court motion: no glitches over the limits');
process.exitCode = total ? 1 : 0;
