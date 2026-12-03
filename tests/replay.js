// The slow-mo replay (src/court/replay): every shot in N recorded engine possessions is planned and checked frame by frame:
// limbs keep their length, feet stay on the floor and don't slide, the defender faces the shooter, heads and torsos never meet,
// no hand in the shooter's face, the ball never passes through a head, a torso, a contest hand or the iron, hands stay out of
// the ring and off the glass, and the replay shows a make exactly when the engine scored one. Also: how often it would play.
// node tests/replay.js [possessions]
const R = require('./lib/src.js')('tests/lib/replay-entry.ts');
const N = +process.argv[2] || 400, inputs = [], recs = [];
for (let i = 0; i < N; i++) {
  const C = R.C, teams = C.deal(700 + i), G = { teams, off: i % 2, score: [i % 9, i % 6], hist: [], hot: {}, calls: [[], []], pos: i % 14, total: 14, lvl: i % 3 }, rand = C.rng(i + 3);
  const ai = C.aiOff(G, G.off, i % 3, rand, []), call = C.aiDef(G, 1 - G.off, i % 3, rand);
  const out = R.runPossession({ G: JSON.parse(JSON.stringify(G)), po: C.offPlan(ai.play, G, false, ai.fb), pd: C.defPlan(call, G.teams[1 - G.off]), seed: 4000 + i, record: true });
  const roster = G.teams[0].concat(G.teams[1]).map((id, k) => { const pl = C.P(id); return { name: pl.name, hgt: pl.r.hgt, team: k < 5 ? 0 : 1, num: (k % 5) + 1, mine: k < 5 }; });
  recs.push({ rec: out.rec, i });
  out.rec.flights.filter((f) => f.kind === 'shot').forEach((f) => { const inp = R.shotInput(out.rec, f.id, roster); if (inp) inputs.push(inp); });
}
const BALL_R = 0.39, hyp = Math.hypot, fails = {}, ex = {};
const bad = (k, seed, msg) => { fails[k] = (fails[k] || 0) + 1; if (!ex[k]) ex[k] = []; if (ex[k].length < 3) ex[k].push(seed + ': ' + msg); };
const segD = (p, a, b) => { const dx = b[0] - a[0], dz = b[1] - a[1], l2 = dx * dx + dz * dz || 1, u = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / l2)); return hyp(p[0] - a[0] - u * dx, p[1] - a[1] - u * dz); };
let n = 0;
for (const inp of inputs) {
  const p = R.plan(inp); n++;
  const rel = p.blocked ? p.contacts[0].s : 0, seed = inp.seed;
  let prevFeet = null;
  for (let t = p.s0; t <= p.s1; t += 1 / 60) {
    const c = R.cast(p, t), sh = c.sh, df = c.df, b = c.b;
    // limbs keep their length (no stretching)
    for (const j of [sh, df].filter(Boolean)) {
      const H = j.H;
      for (const l of j.legs) { const a = hyp(l.b[0] - l.a[0], l.b[1] - l.a[1]) / H, d = hyp(l.c[0] - l.b[0], l.c[1] - l.b[1]) / H; if (Math.abs(a - 0.245) > 0.01 || Math.abs(d - 0.25) > 0.01) { bad('limb stretch', seed, t.toFixed(2)); break; } }
      if (Math.min(j.feet[0].z, j.feet[1].z) < 0.035 * H - 0.02) bad('foot through floor', seed, t.toFixed(2));
    }
    // facing: the shooter faces the rim (by construction, fd = 1); the defender faces the shooter
    if (df && Math.abs(sh.pel[0] - df.pel[0]) > 0.5 && Math.sign(sh.pel[0] - df.pel[0]) !== df.fd) bad('defender faces away from the shooter', seed, t.toFixed(2));
    // bodies: heads and torsos never meet; a defender's hand never in the shooter's face
    if (df) {
      const near = p.dv < 1.4;
      if (near && hyp(sh.head[0] - df.head[0], sh.head[1] - df.head[1]) < 1.0) bad('heads touch', seed, t.toFixed(2) + ' d=' + hyp(sh.head[0] - df.head[0], sh.head[1] - df.head[1]).toFixed(2));
      if (near && Math.abs(sh.pel[0] - df.pel[0]) < 1.4) bad('torsos overlap in line', seed, t.toFixed(2));
      for (const k of [0, 1]) if (segD(df.tips[k], sh.neck, [sh.head[0], sh.head[1] + 0.1 * sh.H]) < 0.25 && near) bad('hand in the face', seed, t.toFixed(2));
    }
    // ball: once released it never passes through a body (same depth band), the rim or a defender's hand
    if (!b.held && t > rel + 0.02) {
      const bodies = [[sh, 0]].concat(df ? [[df, p.dv]] : []);
      for (const [j, v] of bodies) {
        if (Math.abs(b.v - v) > 0.75) continue;
        const mid = [(j.pel[0] + j.sh[0]) / 2, (j.pel[1] + j.sh[1]) / 2];
        if (hyp(b.u - j.head[0], b.z - j.head[1]) < BALL_R + 0.065 * j.H - 0.1) bad('ball through a head', seed, t.toFixed(2));
        if (segD([b.u, b.z], j.pel, j.sh) < BALL_R + 0.07 * j.H - 0.1) bad('ball through a torso', seed, t.toFixed(2));
      }
      if (df && !p.blocked && t < p.sRim && p.dv < 1.4) for (const k of [0, 1]) { const a = df.arms[k]; if (segD([b.u, b.z], a.c, df.tips[k]) < BALL_R + 0.03) bad('ball through a contest hand', seed, t.toFixed(2)); }
      for (const iu of [p.D - 0.75, p.D + 0.75]) if (Math.abs(b.v) < 0.5 && hyp(b.u - iu, b.z - 10) < BALL_R + 0.03 - 0.03) bad('ball through the iron', seed, t.toFixed(2));
    }
    // nobody's hand goes through the glass or into the ring (a dunker's grip on the front iron is the one allowed touch)
    for (const j of [sh, df].filter(Boolean)) for (const k of [0, 1]) { const tp = j.tips[k]; if (tp[0] > p.D + 1.25 && tp[1] > 9 && tp[1] < 12.5) bad('hand through the glass', seed, t.toFixed(2) + (j === sh ? ' shooter ' : ' defender ') + p.kind); if (Math.abs(tp[0] - p.D) < 0.6 && tp[1] > 9.3 && tp[1] < 10.2 && !(p.kind === 'dunk' && j === sh)) bad('hand inside the ring', seed, t.toFixed(2) + (j === sh ? ' shooter ' : ' defender ') + p.kind); }
    // planted feet don't slide: a foot flat on the floor (ankle at its standing height in both frames) moves less than 1.5 ft/s
    const feet = [sh, df].filter(Boolean).flatMap((j) => j.feet.map((f) => [f.u, f.z, j.H, j === sh ? 'shooter' : 'defender']));
    if (prevFeet) feet.forEach((f, i) => { const q = prevFeet[i]; if (q && f[1] < 0.0405 * f[2] && q[1] < 0.0405 * f[2] && Math.abs(f[0] - q[0]) * 60 > 1.5) bad('foot slides', seed, t.toFixed(2) + ' ' + f[3] + ' ' + p.kind + ' ' + (Math.abs(f[0] - q[0]) * 60).toFixed(1) + ' ft/s z=' + (f[1] / f[2]).toFixed(3) + '/' + (q[1] / f[2]).toFixed(3)); });
    prevFeet = feet;
  }
  if (p.make !== (p.shown === 'swish' || p.shown === 'rim-in')) bad('make/miss shown wrong', seed, p.shown);
}
// the caption (SLOW-MO, who and how, the result) never covers the shooter, the defender, the ball or the rim, on every phone
// size's stage: the camera keeps the action below it (text widths estimated a bit wider than real)
{
  const STAGES = [[320, 568], [360, 640], [375, 667], [360, 780], [390, 844], [412, 915], [430, 932], [768, 1024], [844, 390]].map(([w, h]) => { if (w > h && h < 560) return [Math.round(w * 0.58), h]; const d = Math.min(50, Math.max(30, (h - 170) / (w / 53) - 3)); return [w, Math.round(w / 53 * (d + 4))]; });
  const measure = (font, text) => text.length * parseFloat(font.split(' ')[1]) * 0.64;
  let frames = 0, covered = 0, before = 0; const eg = [], glide = [0, 0], sizeSum = [0, 0];
  const hits = (r, keep) => { for (let k = 0; k < keep.length; k += 4) if (Math.min(r[2], keep[k + 2]) > Math.max(r[0], keep[k]) && Math.min(r[3], keep[k + 3]) > Math.max(r[1], keep[k + 1])) return true; return false; };
  for (const inp of inputs.filter((_, k) => k % 3 === 0)) {
    const p = R.plan(inp), tl = R.timeline(p), L = R.labelsFor(p, inp.flight);
    for (const [W, H] of STAGES) {
      const z = R.hudSize(W, L, measure), band = R.hudBand(W, L, measure), cam = R.cameraPath(p, tl, W, H, band), old = R.cameraPath(p, tl, W, H), r = [z.pad, z.pad, z.pad + z.w, z.pad + z.h];
      let pc = null, po = null;
      for (let tau = 0; tau <= tl.len; tau += 1 / 30) {
        const s = tl.sOf(tau), cm = cam(tau), om = old(tau); frames++;
        if (pc) { glide[1] = Math.max(glide[1], Math.abs(cm.cz - pc.cz) * cm.k + Math.abs(Math.log(cm.k / pc.k)) * H); glide[0] = Math.max(glide[0], Math.abs(om.cz - po.cz) * om.k + Math.abs(Math.log(om.k / po.k)) * H); }
        pc = cm; po = om; sizeSum[0] += om.k; sizeSum[1] += cm.k;
        if (hits(r, R.hudKeep(p, s, { cu: om.cu, cz: om.cz, k: om.k, W, H, dpr: 1 }))) before++;
        if (hits(r, R.hudKeep(p, s, { cu: cm.cu, cz: cm.cz, k: cm.k, W, H, dpr: 1 }))) { covered++; if (eg.length < 3) eg.push(inp.seed + ' ' + W + 'x' + H + ' at ' + tau.toFixed(2) + 's'); }
      }
    }
  }
  console.log('replay caption: ' + frames + ' frames on 9 stage sizes; it covered a player, the ball or the rim on ' + before + ' with the old framing, ' + covered + ' now');
  console.log('  camera: biggest move in one frame ' + glide[1].toFixed(0) + ' px (' + glide[0].toFixed(0) + ' without the caption band), players drawn at ' + Math.round(sizeSum[1] / sizeSum[0] * 100) + '% of the size on average');
  if (glide[1] > glide[0] + 6) { fails['camera jumps to clear the caption'] = 1; ex['camera jumps to clear the caption'] = [glide.map((v) => v.toFixed(0)).join(' vs ')]; }
  if (sizeSum[1] / sizeSum[0] < 0.9) { fails['players drawn too small to clear the caption'] = 1; ex['players drawn too small to clear the caption'] = [(sizeSum[1] / sizeSum[0]).toFixed(2)]; }
  if (covered) { fails['caption covers a player, the ball or the rim'] = covered; ex['caption covers a player, the ball or the rim'] = eg; }
}
let picks = 0; for (const r of recs) if (R.pickReplay(r.rec, { score: [r.i % 9, r.i % 6], possLeft: 9, sinceLast: 9 })) picks++;
console.log('replay: ' + n + ' real shots from ' + recs.length + ' possessions checked frame by frame; slow-mo picked on ' + picks + ' of ' + recs.length + ' possessions (' + Math.round(picks / recs.length * 100) + '%)');
let total = 0; for (const k in fails) { total += fails[k]; console.log('FAIL', String(fails[k]).padStart(5), k, '  e.g.', ex[k].join(' | ')); }
if (picks / recs.length > 0.4) { console.log('FAIL slow-mo would play on too many possessions'); total++; }
process.exit(total ? 1 : 0);
