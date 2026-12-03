// Replay review gate: runs every real engine shot through the replay and checks facing, contact and clipping frame by frame.
// node proto/replay/gate.js [all]
global.window = global; require('./replay.js'); const R = global.Replay;
const all = require('./all-shots.json');
const conv = (s) => { const who = (i) => i < 0 ? null : { name: s.players[i].name, hgt: s.players[i].hgt, team: s.players[i].team, num: (i % 5) + 1 }; const c = s.contest >= 0 ? s.contest : s.blocker; return { flight: s.flight, seed: s.seed, shooter: who(s.shooter), contest: who(c), tracks: { shooter: s.track[s.shooter], contest: c >= 0 ? s.track[c] : null } }; };
const BALL_R = 0.39, hyp = Math.hypot, fails = {}, ex = {};
const bad = (k, seed, msg) => { fails[k] = (fails[k] || 0) + 1; if (!ex[k]) ex[k] = []; if (ex[k].length < 3) ex[k].push(seed + ': ' + msg); };
const segD = (p, a, b) => { const dx = b[0] - a[0], dz = b[1] - a[1], l2 = dx * dx + dz * dz || 1, u = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / l2)); return hyp(p[0] - a[0] - u * dx, p[1] - a[1] - u * dz); };
let n = 0;
for (const s of all) {
  const inp = conv(s), p = R.plan(inp); n++;
  const rel = p.blocked ? p.contacts[0].s : 0, seed = inp.seed;
  if (p.blocked ? false : (p.ball[p.ball.length - 1] && false)) {}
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
    // planted feet don't slide (a foot on the floor moves less than 1.5 ft/s)
    const feet = [sh, df].filter(Boolean).flatMap((j) => j.feet.map((f) => [f.u, f.z, j.H, j === sh ? 'shooter' : 'defender']));
    if (prevFeet) feet.forEach((f, i) => { const q = prevFeet[i]; if (q && f[1] < 0.045 * f[2] && q[1] < 0.045 * f[2] && Math.abs(f[0] - q[0]) * 60 > 1.5) bad('foot slides', seed, t.toFixed(2) + ' ' + f[3] + ' ' + p.kind + ' ' + (Math.abs(f[0] - q[0]) * 60).toFixed(1) + ' ft/s'); });
    prevFeet = feet;
  }
  if (p.make !== (p.shown === 'swish' || p.shown === 'rim-in')) bad('make/miss shown wrong', seed, p.shown);
}
console.log('shots', n); for (const k in fails) console.log(String(fails[k]).padStart(6), k, '  e.g.', ex[k].join(' | '));
