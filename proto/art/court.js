/* Sideline V2 art prototype: one real engine possession drawn three ways.
   Everything is drawn from a tiny 3D model (feet; x across the floor, y out from the baseline, z up) through a camera,
   so the same rig works top-down, from a broadcast angle and in a low replay angle.
   ?style=ink|broadcast|token  ?freeze=<seconds>  ?replay=<seconds into replay>  ?still=1 (no loop) */
(function () {
  'use strict';
  var Q = new URLSearchParams(location.search), STYLE = Q.get('style') || location.hash.slice(1) || 'ink', HD = STYLE === 'hd', BC = STYLE === 'broadcast' || HD, CALM = matchMedia('(prefers-reduced-motion: reduce)').matches;
  var D = window.POSS, FPS = 15, NF = D.half.length, HOOP = [0, 5.25, 10];
  var DUR = (NF - 1) / FPS, T0 = 0.75; // skip the inbound walk-up
  var NAV = 0x14151c, CHALK = 0xfffdf8, GO = 0xff7a1a, HI = 0xffd23f;
  var LOOK = {
    ink: { floor: 0xcf9354, floor2: 0xc4874a, key: 0x24418c, arc: 0xc08043, out: 0x101a3a, line: 0xfffdf8, mine: 0xfffdf8, mineTrim: 0xff7a1a, theirs: 0x1b2552, theirsTrim: 0x8fb3ff, limb: 0x9b7157, leg: 0x6e4e3b, outline: 0x14151c },
    broadcast: { floor: 0xd59a5c, floor2: 0xc98c50, key: 0x1d3a86, arc: 0xc68a4f, out: 0x0c1430, line: 0xfffdf8, mine: 0xf4f1ea, mineTrim: 0xff7a1a, theirs: 0x1a2350, theirsTrim: 0x6f8fe0, limb: 0x936a52, leg: 0x6a4b39, outline: 0x0b0d14 },
    token: { floor: 0x1e2f5e, floor2: 0x1a2a55, key: 0x253a78, arc: 0x213467, out: 0x0b1531, line: 0xdfe6ff, mine: 0xfffdf8, mineTrim: 0xff7a1a, theirs: 0x0b0f1c, theirsTrim: 0x9aa9d6, limb: 0x6d7aa3, leg: 0x4d5a85, outline: 0x060914 }
  }[HD ? 'broadcast' : STYLE];

  // ---------------- 1. the possession, resampled to 60 Hz with facing, gait and action state ----------------
  function fr(k) { return D.half[Math.max(0, Math.min(NF - 1, k))]; }
  function cr(a, b, c, d, u) { var u2 = u * u, u3 = u2 * u; return 0.5 * (2 * b + (-a + c) * u + (2 * a - 5 * b + 4 * c - d) * u2 + (-a + 3 * b - 3 * c + d) * u3); }
  function ppos(i, t) { var f = t * FPS, k = Math.floor(f), u = f - k, A = fr(k - 1).p[i], B = fr(k).p[i], C = fr(k + 1).p[i], E = fr(k + 2).p[i]; return [cr(A[0], B[0], C[0], E[0], u), cr(A[1], B[1], C[1], E[1], u)]; }
  var REL = -1, SHOOTER = -1, CONT = -1, LAND = -1, PM = 0;
  for (var k = 0; k < NF; k++) if (D.half[k].sh >= 0) { REL = k; SHOOTER = D.half[k].sh; CONT = D.half[k].ct; PM = D.half[k].pm; break; }
  for (k = REL; k < NF; k++) if (D.half[k].sh < 0) { LAND = k; break; }
  var tRel = REL / FPS, tLand = (LAND - 0.5) / FPS, MADE = D.pts > 0;
  // passes: ball leaves one holder and reaches another
  var PASSES = []; (function () { var last = -1, lastK = 0; for (var k = 0; k < NF; k++) { var h = D.half[k].h; if (h >= 0) { if (last >= 0 && h !== last && k - lastK > 1) PASSES.push({ a: last, b: h, t0: (lastK + 0.5) / FPS, t1: (k - 0.5) / FPS }); last = h; lastK = k; } } })();
  var CATCH = PASSES.map(function (p) { return p.t1; });
  var guards = {}; D.half[0].as.forEach(function (o, j) { guards[5 + j] = o; });
  var SAMPLES = [], HZ = 60, NS = Math.floor(DUR * HZ);
  (function build() {
    var face = [], phase = [], spd = [];
    for (var s = 0; s <= NS; s++) {
      var t = s / HZ, k = Math.min(NF - 1, Math.round(t * FPS)), F = fr(k), out = { t: t, p: [] };
      var holder = F.h, ball = ballAt(t);
      for (var i = 0; i < 10; i++) {
        var p = ppos(i, t), pa = ppos(i, Math.max(0, t - 0.07)), pb = ppos(i, Math.min(DUR, t + 0.07)), vx = (pb[0] - pa[0]) / 0.14, vy = (pb[1] - pa[1]) / 0.14, v = Math.hypot(vx, vy);
        spd[i] = spd[i] == null ? v : spd[i] + (v - spd[i]) * 0.25;
        var H = D.players[i].ht / 12, off = i < 5, st = 'idle', want, man = guards[i];
        if (off) {
          if (holder === i) want = Math.atan2(HOOP[1] - p[1], HOOP[0] - p[0]) * 0.5 + (v > 3 ? Math.atan2(vy, vx) * 0.5 : Math.atan2(HOOP[1] - p[1], HOOP[0] - p[0]) * 0.5);
          else want = v > 3 ? Math.atan2(vy, vx) : Math.atan2(ball[1] - p[1], ball[0] - p[0]);
        } else {
          var m = ppos(man, t), tx = m[0] * 0.65 + ball[0] * 0.35, ty = m[1] * 0.65 + ball[1] * 0.35;
          want = Math.atan2(ty - p[1], tx - p[0]);
        }
        if (face[i] == null) face[i] = want; var dA = Math.atan2(Math.sin(want - face[i]), Math.cos(want - face[i])); face[i] += dA * 0.16;
        // action state
        var flags = F.p[i][2];
        if (spd[i] < 1.2) st = off ? 'idle' : 'stance'; else if (spd[i] < 6) st = 'jog'; else if (spd[i] < 12.5) st = 'run'; else st = 'sprint';
        if (!off && spd[i] > 1.5 && spd[i] < 13) { var mv = Math.atan2(vy, vx), side = Math.abs(Math.sin(mv - face[i])); if (side > 0.62) st = 'slide'; else if (Math.cos(mv - face[i]) < -0.5) st = 'back'; }
        if (flags & 1) st = 'screen';
        if (flags & 2) st = 'stun';
        if (off && holder === i && st !== 'screen') st = spd[i] > 6 ? 'drive' : 'dribble';
        if (!off) { var mm = ppos(man, t), dm = Math.hypot(mm[0] - p[0], mm[1] - p[1]), toward = (vx * (mm[0] - p[0]) + vy * (mm[1] - p[1])) / (v * dm + 1e-6); var hot = holder === man || PASSES.some(function (q) { return q.b === man && t > q.t0 - 0.1 && t < q.t1 + 0.6; }); if (hot && dm > 2.5 && dm < 16 && v > 6 && toward > 0.6) st = 'closeout'; }
        var z = 0, act = 0;
        if (i === SHOOTER && t > tRel - 0.5 && t < tRel + 0.75) { st = 'shoot'; act = (t - (tRel - 0.5)) / 1.25; z = t > tRel - 0.22 && t < tRel + 0.5 ? 2.1 * Math.sin(Math.PI * (t - (tRel - 0.22)) / 0.72) : 0; }
        if (i === CONT && t > tRel - 0.3 && t < tRel + 0.7) { st = 'contest'; act = (t - (tRel - 0.3)) / 1.0; z = t > tRel - 0.12 && t < tRel + 0.45 ? 1.2 * Math.sin(Math.PI * (t - (tRel - 0.12)) / 0.57) : 0; var sp0 = ppos(SHOOTER, t); face[i] += Math.atan2(Math.sin(Math.atan2(sp0[1] - p[1], sp0[0] - p[0]) - face[i]), Math.cos(Math.atan2(sp0[1] - p[1], sp0[0] - p[0]) - face[i])) * 0.3; }
        if (i === SHOOTER && t > tRel - 1.2 && t <= tRel - 0.5) face[i] += Math.atan2(Math.sin(Math.atan2(HOOP[1] - p[1], HOOP[0] - p[0]) - face[i]), Math.cos(Math.atan2(HOOP[1] - p[1], HOOP[0] - p[0]) - face[i])) * 0.25;
        var stride = (st === 'sprint' ? 9 : st === 'run' || st === 'drive' || st === 'closeout' ? 7.5 : st === 'slide' ? 3.2 : 5) * H / 6.6;
        if (st === 'closeout') stride *= 0.55; // chop steps
        phase[i] = (phase[i] || i * 1.3) + (v / HZ) / stride * Math.PI * 2;
        out.p.push({ x: p[0], y: p[1], z: z, f: face[i], v: spd[i], st: st, ph: phase[i], act: act, H: H, scr: !!(flags & 1) });
      }
      out.b = ball; out.h = holder; SAMPLES.push(out);
    }
  })();
  function ballAt(t) {
    var f = t * FPS, k = Math.floor(f), u = f - k, A = fr(k), B = fr(k + 1);
    if (REL >= 0 && t >= tRel && t <= tLand + 0.6) { // the true arc: release to rim, then through the net
      var sp = ppos(SHOOTER, tRel), rel = [sp[0] - (sp[0] - HOOP[0]) * 0.04, sp[1] - (sp[1] - HOOP[1]) * 0.04, 9.6], dist = Math.hypot(rel[0] - HOOP[0], rel[1] - HOOP[1]), fly = 0.62 + dist / 42;
      if (t <= tRel + fly) { var w = (t - tRel) / fly, apex = 0.23 * dist + 1.6; return [rel[0] + (HOOP[0] - rel[0]) * w, rel[1] + (HOOP[1] - rel[1]) * w, rel[2] + (HOOP[2] - 0.1 - rel[2]) * w + 4 * apex * w * (1 - w), 1]; }
      var dt = t - tRel - fly; if (MADE) { var zz = HOOP[2] - 0.1 - 16 * dt * dt - 2 * dt; if (zz < 0.4) zz = 0.4 + Math.abs(Math.sin((dt - 0.62) * 7)) * 1.6 * Math.exp(-(dt - 0.62) * 3); return [HOOP[0] + dt * 0.6, HOOP[1] + 0.3 + dt * 1.2, zz, 2]; }
      return [HOOP[0], HOOP[1] + dt * 6, Math.max(0.4, 10.4 + 6 * dt - 16 * dt * dt), 2];
    }
    for (var q = 0; q < PASSES.length; q++) { var P = PASSES[q]; if (t >= P.t0 && t <= P.t1) { var a = ppos(P.a, P.t0), b = ppos(P.b, P.t1), w2 = (t - P.t0) / (P.t1 - P.t0), L = Math.hypot(b[0] - a[0], b[1] - a[1]); var bounce = L < 16 && q % 2 === 1; var zq = bounce ? (w2 < 0.6 ? 4 * (1 - w2 / 0.6) + 0.4 : 0.4 + (w2 - 0.6) / 0.4 * 3.4) : 4.2 + 4 * (L / 30) * w2 * (1 - w2); return [a[0] + (b[0] - a[0]) * w2, a[1] + (b[1] - a[1]) * w2, zq, 3]; } }
    var h = A.h; if (h >= 0) { var p = ppos(h, t); return [p[0], p[1], 3, 0, h]; }
    return [A.b[0] + (B.b[0] - A.b[0]) * u, A.b[1] + (B.b[1] - A.b[1]) * u, Math.max(0.4, A.b[2] + (B.b[2] - A.b[2]) * u), 4];
  }
  function sampleAt(t) { var s = Math.max(0, Math.min(NS, Math.round(t * HZ))); return SAMPLES[s]; }

  // ---------------- 2. camera ----------------
  function sub(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; } function dot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
  function cross(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; } function norm(a) { var l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }
  var CAM = { pos: [0, 20, 60], tgt: [0, 20, 0], f: 400, cx: 0, cy: 0 };
  function setBasis(c) { var fw = norm(sub(c.tgt, c.pos)), up = Math.abs(fw[2]) > 0.985 ? [0, -1, 0] : [0, 0, 1], r = norm(cross(fw, up)), u = cross(r, fw); c.fw = fw; c.r = [-r[0], -r[1], -r[2]]; c.u = u; } // x to the right, as on the V1 board
  function P3(p) { var d = sub(p, CAM.pos), zc = dot(d, CAM.fw); if (zc < 0.5) zc = 0.5; var s = CAM.f / zc; return [CAM.cx + dot(d, CAM.r) * s, CAM.cy - dot(d, CAM.u) * s, s, zc]; }

  // ---------------- 3. stage ----------------
  var host = document.getElementById('court'), app = new PIXI.Application(), W = 0, Hh = 0, sideways = false;
  var L = {}, mode = 'live', clock = 0, replayT = 0, last = performance.now(), crowdKey = '', courtKey = '', flash = 0, callout = null, shake = 0;
  var crowd = []; (function () { var seed = 7; function rnd() { seed = (seed * 16807) % 2147483647; return seed / 2147483647; } var tones = [0x2a2f45, 0x3a3f58, 0x1c2033, 0xff7a1a, 0xe8e2d6, 0x3e5bb5, 0x5a4a3c, 0x7b2d2d];
    for (var r = 0; r < 9; r++) for (var x = -34; x <= 34; x += 1.55) crowd.push({ x: x + (r % 2) * 0.7, y: -7 - r * 1.75, z: 1.2 + r * 1.05, c: tones[Math.floor(rnd() * tones.length)], ph: rnd() * 6, fan: rnd() < 0.08 });
    for (var side = -1; side <= 1; side += 2) for (r = 0; r < 7; r++) for (var y = -5; y <= 50; y += 1.55) crowd.push({ x: side * (31 + r * 1.75), y: y + (r % 2) * 0.7, z: 1.2 + r * 1.05, c: tones[Math.floor(rnd() * tones.length)], ph: rnd() * 6, fan: rnd() < 0.08 });
  })();

  function layoutCams(t, s, dt) {
    var want = {}, w = W, h = Hh;
    if (mode === 'replay') {
      // over the shooter's shoulder: his release, the man closing out and the rim in one frame, with a slow orbit
      var sh0 = ppos(SHOOTER, tRel), ux = sh0[0] - HOOP[0], uy = sh0[1] - HOOP[1], dl = Math.hypot(ux, uy) || 1, orb = (replayT - 3) * 0.06, ca = Math.cos(orb), sa = Math.sin(orb);
      ux /= dl; uy /= dl; var rx = ux * ca - uy * sa, ry = ux * sa + uy * ca, back = sideways ? 15 : 18;
      want.pos = [sh0[0] + rx * back, sh0[1] + ry * back, sideways ? 11 : 14.5];
      want.tgt = [sh0[0] * 0.42 + HOOP[0] * 0.58, sh0[1] * 0.42 + HOOP[1] * 0.58, 6.5];
      var dd = Math.hypot(want.tgt[0] - want.pos[0], want.tgt[1] - want.pos[1], want.tgt[2] - want.pos[2]); want.f = (sideways ? h * 1.15 : w * 1.25) * dd / 24;
      want.cx = w / 2; want.cy = h * 0.52;
    } else if (BC) {
      var b = s.b, foc = [b[0] * 0.35, Math.max(8, Math.min(24, b[1] * 0.55 + 6)), 0];
      if (sideways) { want.pos = [foc[0] - 2, 64, 36]; want.tgt = [foc[0] * 0.7, foc[1] - 1, 0]; want.f = h * 2.6; }
      else { want.pos = [foc[0] * 0.5, 66, 42]; want.tgt = [foc[0] * 0.6, foc[1] - 2, 0]; want.f = w * 2.35; }
      want.cx = w / 2; want.cy = h * (sideways ? 0.5 : 0.42); if (!sideways) want.f *= 1.12;
      if (t > tRel - 0.5 && t < tLand + 1.2 && !CALM) { var s0 = ppos(SHOOTER, tRel); want.tgt = [(s0[0] + HOOP[0]) / 2, (s0[1] + HOOP[1]) / 2 + 1, 3.5]; want.pos = [want.tgt[0] * 0.6, want.pos[1] - 4, want.pos[2] - 3]; want.f *= 0.8; } // the shot: shooter and rim in one frame
    } else { // straight down, high enough that a jump or a lob reads as a little closer
      var sc = Math.min(w / 52, h / 56), cz = 58, cyW = sideways ? 19.5 : -11 + h / sc / 2;
      want.pos = [0, cyW, cz]; want.tgt = [0, cyW, 0]; want.f = sc * cz; want.cx = w / 2; want.cy = h / 2;
      if (t > tRel - 0.6 && t < tLand + 1.0 && !CALM) { var sp = s.p[SHOOTER], m2 = [(sp.x + HOOP[0]) / 2, (sp.y + HOOP[1]) / 2]; want.f *= 1.22; want.pos = [m2[0] * 0.8, Math.max(m2[1], 14), cz]; want.tgt = [m2[0] * 0.8, Math.max(m2[1], 14), 0]; }
    }
    var k = dt > 1 ? 1 : 1 - Math.pow(0.06, dt);
    ['pos', 'tgt'].forEach(function (key) { if (!CAM[key + 'S'] || dt > 1) CAM[key + 'S'] = want[key].slice(); for (var j = 0; j < 3; j++) CAM[key + 'S'][j] += (want[key][j] - CAM[key + 'S'][j]) * k; });
    CAM.fS = CAM.fS == null || dt > 1 ? want.f : CAM.fS + (want.f - CAM.fS) * k;
    CAM.pos = CAM.posS.slice(); CAM.tgt = CAM.tgtS.slice(); CAM.f = CAM.fS; CAM.cx = want.cx; CAM.cy = want.cy;
    if (shake > 0 && !CALM) { CAM.cx += Math.sin(clock * 53) * shake * 5; CAM.cy += Math.sin(clock * 71) * shake * 5; }
    setBasis(CAM);
  }

  // ---------------- 4. the floor, the stands and the hoop ----------------
  function poly3(g, pts, fill, alpha) { var a = []; pts.forEach(function (p) { var q = P3(p); a.push(q[0], q[1]); }); g.poly(a).fill({ color: fill, alpha: alpha == null ? 1 : alpha }); }
  function line3(g, pts, width, color, alpha, close) { var q = P3(pts[0]); g.moveTo(q[0], q[1]); for (var i = 1; i < pts.length; i++) { q = P3(pts[i]); g.lineTo(q[0], q[1]); } if (close) g.closePath(); g.stroke({ width: width, color: color, alpha: alpha == null ? 1 : alpha, cap: 'round', join: 'round' }); }
  function arcPts(cx, cy, r, a0, a1, n, z) { var out = []; for (var i = 0; i <= n; i++) { var a = a0 + (a1 - a0) * i / n; out.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r, z || 0]); } return out; }
  function drawCourt(g) {
    g.clear();
    var s = P3([0, 20, 0])[2], lw = Math.max(1.2, s * 0.17);
    poly3(g, [[-60, -40, 0], [60, -40, 0], [60, 70, 0], [-60, 70, 0]], LOOK.out);
    poly3(g, [[-25, 0, 0], [25, 0, 0], [25, 60, 0], [-25, 60, 0]], LOOK.floor);
    if (STYLE !== 'token') for (var x = -25; x < 25; x += 2.5) poly3(g, [[x, 0, 0], [x + 1.25, 0, 0], [x + 1.25, 52, 0], [x, 52, 0]], LOOK.floor2, 0.35); // boards
    var a = Math.acos(22 / 23.75), arc3 = [[-22, 0, 0], [-22, 5.25 + 23.75 * Math.sin(a), 0]].concat(arcPts(0, 5.25, 23.75, Math.PI - a, a, 40)).concat([[22, 5.25 + 23.75 * Math.sin(a), 0], [22, 0, 0]]);
    poly3(g, arc3, LOOK.arc, 0.9);
    poly3(g, [[-8, 0, 0], [8, 0, 0], [8, 19, 0], [-8, 19, 0]], LOOK.key);
    poly3(g, arcPts(0, 47, 6, 0, Math.PI * 2, 30), LOOK.key, 0.9);
    var lc = LOOK.line, la = STYLE === 'token' ? 0.55 : 0.95;
    line3(g, [[-25, 0, 0], [25, 0, 0], [25, 52, 0]], lw, lc, la); line3(g, [[-25, 52, 0], [-25, 0, 0]], lw, lc, la);
    line3(g, [[-25, 47, 0], [25, 47, 0]], lw, lc, la); line3(g, arc3, lw, lc, la);
    line3(g, [[-8, 0, 0], [-8, 19, 0], [8, 19, 0], [8, 0, 0]], lw, lc, la); line3(g, [[-6, 0, 0], [-6, 19, 0]], lw * 0.7, lc, la * 0.6); line3(g, [[6, 0, 0], [6, 19, 0]], lw * 0.7, lc, la * 0.6);
    line3(g, arcPts(0, 19, 6, 0, Math.PI, 20), lw, lc, la); line3(g, arcPts(0, 5.25, 4, 0, Math.PI, 20), lw, lc, la);
    line3(g, arcPts(0, 47, 6, 0, Math.PI * 2, 40), lw, lc, la, true);
    [7, 8, 11, 14].forEach(function (d) { line3(g, [[-8, d, 0], [-8.8, d, 0]], lw, lc, la); line3(g, [[8, d, 0], [8.8, d, 0]], lw, lc, la); });
    if (STYLE === 'token') { // the coach's board: a faint grid of 5 ft squares
      for (var gx = -25; gx <= 25; gx += 5) line3(g, [[gx, 0, 0], [gx, 47, 0]], 0.6, lc, 0.07);
      for (var gy = 0; gy <= 47; gy += 5) line3(g, [[-25, gy, 0], [25, gy, 0]], 0.6, lc, 0.07);
    }
  }
  function drawStands(g, cheer) {
    g.clear();
    // risers: dark steps under the seats
    poly3(g, [[-36, -6, 0], [36, -6, 0], [36, -6, 1], [-36, -6, 1]], 0x070b18);
    var list = crowd.map(function (c) { var bob = cheer > 0 ? Math.max(0, Math.sin(clock * 9 + c.ph)) * 0.55 * cheer : Math.sin(clock * 1.3 + c.ph) * 0.04; var q = P3([c.x, c.y, c.z + bob]); return { q: q, c: c, bob: bob }; }).sort(function (a, b) { return b.q[3] - a.q[3]; });
    list.forEach(function (o) { var r = 0.42 * o.q[2]; if (r < 0.6 || o.q[0] < -20 || o.q[0] > W + 20 || o.q[1] < -20 || o.q[1] > Hh + 20) return; var sh = P3([o.c.x, o.c.y + 0.25, o.c.z + o.bob - 0.65]); g.ellipse(sh[0], sh[1], r * 1.45, r * 1.05).fill({ color: o.c.c, alpha: 0.85 }); g.circle(o.q[0], o.q[1], r * 0.78).fill({ color: 0x3b2c25, alpha: 0.95 }); if (cheer > 0.2 && o.c.fan) { var hq = P3([o.c.x + 0.3, o.c.y, o.c.z + o.bob + 0.9]); g.circle(hq[0], hq[1], r * 0.35).fill({ color: 0xfff4d8, alpha: 0.9 }); } });
  }
  function drawHoop(g, s) {
    g.clear();
    var bb = [[-3, 4, 9], [3, 4, 9], [3, 4, 12.5], [-3, 4, 12.5]];
    // stanchion arm from behind the baseline
    line3(g, [[0, -4, 0], [0, -4, 11], [0, 4, 11.2]], Math.max(2, P3([0, 4, 11])[2] * 0.35), 0x2a3047, 1);
    poly3(g, bb, 0xffffff, STYLE === 'token' ? 0.25 : 0.5); line3(g, bb, Math.max(1.4, P3([0, 4, 11])[2] * 0.12), 0xffffff, 0.95, true);
    line3(g, [[-1, 4, 10.1], [1, 4, 10.1], [1, 4, 11.6], [-1, 4, 11.6]], Math.max(1, P3([0, 4, 11])[2] * 0.08), 0xffffff, 0.9, true);
    // net: twelve strings, swung by a made shot
    var sw = s.netT > 0 ? Math.sin(s.netT * 18) * Math.exp(-s.netT * 4) * 0.25 : 0;
    for (var i = 0; i < 12; i++) { var a = i / 12 * Math.PI * 2; line3(g, [[HOOP[0] + Math.cos(a) * 0.75, HOOP[1] + Math.sin(a) * 0.75, 10], [HOOP[0] + Math.cos(a + 0.5) * 0.45 + sw, HOOP[1] + Math.sin(a + 0.5) * 0.45, 8.4 - Math.abs(sw) * 2]], 0.9, 0xffffff, 0.75); }
    line3(g, arcPts(HOOP[0], HOOP[1], 0.75, 0, Math.PI * 2, 24, 10), Math.max(1.6, P3(HOOP)[2] * 0.14), GO, 1, true);
  }

  // ---------------- 5. the rig: a dozen joints from facing, gait and state ----------------
  function rig(pl, team) {
    var H = pl.H, c = Math.cos(pl.f), sn = Math.sin(pl.f), F = [c, sn], S = [-sn, c], st = pl.st, ph = pl.ph, z0 = pl.z;
    function at(fw, sd, z) { return [pl.x + F[0] * fw + S[0] * sd, pl.y + F[1] * fw + S[1] * sd, z]; }
    var crouch = { stance: 0.55, slide: 0.65, closeout: 0.4, screen: 0.35, dribble: 0.25, drive: 0.3, contest: 0.1, back: 0.5, stun: 0.2 }[st] || 0, lean = { run: 0.12, sprint: 0.2, drive: 0.22, closeout: -0.05, back: -0.1 }[st] || 0;
    if (st === 'shoot') { crouch = pl.act < 0.22 ? 0.5 * Math.sin(pl.act / 0.22 * Math.PI / 2) : Math.max(0, 0.5 - (pl.act - 0.22) * 5); }
    var hipZ = z0 + H * (0.53 - crouch * 0.11), shZ = z0 + H * (0.81 - crouch * 0.1), headZ = z0 + H * (0.935 - crouch * 0.1), shW = H * 0.125, J = { feet: [], knees: [], hips: [], sh: [], el: [], hands: [] };
    var moving = st !== 'idle' && st !== 'stance' && st !== 'screen' && st !== 'shoot' && st !== 'contest', amp = Math.min(1, pl.v / 9);
    for (var sd = -1; sd <= 1; sd += 2) {
      var fx = 0, fy = sd * H * 0.07, lift = 0, sw = Math.sin(ph + (sd > 0 ? 0 : Math.PI));
      if (st === 'slide') { fy = sd * H * (0.15 + 0.06 * Math.sin(ph)); lift = Math.max(0, Math.sin(ph * 2 + (sd > 0 ? 0 : 1.5))) * 0.25; }
      else if (st === 'stance' || st === 'screen') fy = sd * H * 0.15;
      else if (st === 'shoot' || st === 'contest') { fy = sd * H * 0.08; fx = sd * 0.15; }
      else if (moving) { fx = sw * H * (0.16 + 0.1 * amp); lift = Math.max(0, Math.cos(ph + (sd > 0 ? 0 : Math.PI))) * (0.25 + 0.45 * amp); }
      var foot = at(fx + lean * H * 0.3, fy, Math.max(0, z0 > 0 ? z0 - 0.1 : 0) + lift), hip = at(lean * H * 0.15, sd * H * 0.07, hipZ);
      var knee = [(foot[0] + hip[0]) / 2 + F[0] * H * (0.06 + crouch * 0.08), (foot[1] + hip[1]) / 2 + F[1] * H * (0.06 + crouch * 0.08), (foot[2] + hip[2]) / 2 + 0.05];
      J.feet.push(foot); J.knees.push(knee); J.hips.push(hip);
      var sh = at(lean * H * 0.6, sd * shW, shZ), hand;
      if (st === 'shoot') { var up = pl.act > 0.15; hand = up ? at(H * 0.08, sd * 0.25, shZ + H * 0.34) : at(H * 0.12, sd * 0.3, shZ - H * 0.08); if (pl.act > 0.45) hand = at(H * 0.2, sd * 0.25, shZ + H * 0.3); }
      else if (st === 'contest') hand = sd > 0 ? at(H * 0.16, sd * 0.2, shZ + H * 0.37) : at(H * 0.05, sd * H * 0.2, shZ - H * 0.05);
      else if (st === 'closeout') hand = sd > 0 ? at(H * 0.14, sd * 0.25, shZ + H * 0.3) : at(H * 0.05, sd * H * 0.22, shZ - H * 0.1);
      else if (st === 'stance' || st === 'slide' || st === 'back') hand = at(H * 0.2, sd * H * 0.2, shZ - H * 0.14);
      else if (st === 'screen') hand = at(H * 0.12, -sd * H * 0.05, shZ - H * 0.14);
      else if (st === 'dribble' || st === 'drive') hand = sd > 0 ? at(H * 0.1, sd * H * 0.17, shZ - H * 0.36) : at(H * 0.16, sd * H * 0.2, shZ - H * 0.15);
      else if (moving) hand = at(-sw * H * 0.14 * (0.6 + amp), sd * H * 0.15, shZ - H * 0.3);
      else hand = at(0.05, sd * H * 0.15, shZ - H * 0.33);
      var el = [(sh[0] + hand[0]) / 2 + S[0] * sd * 0.18, (sh[1] + hand[1]) / 2 + S[1] * sd * 0.18, (sh[2] + hand[2]) / 2 - 0.1];
      J.sh.push(sh); J.el.push(el); J.hands.push(hand);
    }
    J.head = at(lean * H * 0.7, 0, headZ); J.chest = at(lean * H * 0.45, 0, (hipZ + shZ) / 2 + 0.2); J.F = F; J.S = S; J.shZ = shZ; J.hipZ = hipZ; J.shW = shW; J.root = [pl.x, pl.y, 0];
    return J;
  }
  function ell3(cx, F, S, a, b, n) { var out = []; for (var i = 0; i < n; i++) { var t = i / n * Math.PI * 2; out.push([cx[0] + F[0] * Math.cos(t) * a + S[0] * Math.sin(t) * b, cx[1] + F[1] * Math.cos(t) * a + S[1] * Math.sin(t) * b, cx[2]]); } return out; }

  // ---------------- 6. drawing a player in each style ----------------
  function drawPlayer(g, pl, i, J, info) {
    var mine = i < 5, jer = mine ? LOOK.mine : LOOK.theirs, trim = mine ? LOOK.mineTrim : LOOK.theirsTrim, sc = P3(J.chest)[2], H = pl.H, build = Math.max(0.9, Math.min(1.15, D.players[i].wt / 225));
    var parts = [], ol = LOOK.outline;
    function limb(a, b, wFt, col, kind) { parts.push({ d: (P3(a)[3] + P3(b)[3]) / 2, k: 'l', a: a, b: b, w: wFt, c: col, kind: kind }); }
    for (var s = 0; s < 2; s++) { limb(J.hips[s], J.knees[s], 0.5 * build, LOOK.leg); limb(J.knees[s], J.feet[s], 0.38 * build, LOOK.leg); parts.push({ d: P3(J.feet[s])[3] - 0.01, k: 'shoe', p: J.feet[s] }); limb(J.sh[s], J.el[s], 0.3 * build, jer === LOOK.mine ? LOOK.limb : LOOK.limb); limb(J.el[s], J.hands[s], 0.26 * build, LOOK.limb); }
    parts.push({ d: P3(J.chest)[3], k: 'torso' });
    parts.push({ d: P3(J.head)[3], k: 'head' });
    parts.sort(function (a, b) { return b.d - a.d; });
    var torsoPts = function () { var a = [J.hips[0], J.hips[1], J.sh[1], J.sh[0]]; return a; };
    var shoulders = ell3([ (J.sh[0][0] + J.sh[1][0]) / 2, (J.sh[0][1] + J.sh[1][1]) / 2, J.shZ ], J.F, J.S, 0.5 * build, J.shW + 0.3 * build, 18);
    var shorts = ell3([(J.hips[0][0] + J.hips[1][0]) / 2, (J.hips[0][1] + J.hips[1][1]) / 2, J.hipZ], J.F, J.S, 0.36 * build, H * 0.075 + 0.25, 14);
    var passes = STYLE === 'ink' ? [0, 1] : [1];
    passes.forEach(function (pass) {
      parts.forEach(function (o) {
        if (o.k === 'l') { var A = P3(o.a), B = P3(o.b), w = o.w * (A[2] + B[2]) / 2; g.moveTo(A[0], A[1]).lineTo(B[0], B[1]).stroke({ width: pass ? w : w + 1.8, color: pass ? o.c : ol, cap: 'round' }); }
        else if (o.k === 'shoe') { var q = P3(o.p); g.circle(q[0], q[1], (pass ? 0.24 : 0.24) * q[2] + (pass ? 0 : 1.2)).fill(pass ? (mine ? 0xffffff : 0x0d0f18) : ol); }
        else if (o.k === 'torso') {
          if (!pass) { poly3(g, torsoPts(), ol); poly3(g, shorts.map(function (p) { return p; }), ol); var sp = shoulders.map(P3), arr = []; sp.forEach(function (q) { arr.push(q[0], q[1]); }); g.poly(arr).stroke({ width: 1.8, color: ol, join: 'round' }); return; }
          poly3(g, shorts, mine ? 0xe9e4da : 0x141a3c); poly3(g, torsoPts(), jer); poly3(g, shoulders, jer);
          // trim: a stripe across the shoulders
          var s0 = P3(J.sh[0]), s1 = P3(J.sh[1]); g.moveTo(s0[0], s0[1]).lineTo(s1[0], s1[1]).stroke({ width: Math.max(1, 0.14 * s0[2]), color: trim, alpha: 0.9, cap: 'round' });
          if (STYLE === 'broadcast') { // key light from the far left: a lit edge
            g.moveTo(s0[0], s0[1]).lineTo(P3(J.hips[0])[0], P3(J.hips[0])[1]).stroke({ width: Math.max(1, 0.16 * s0[2]), color: 0xffffff, alpha: 0.28, cap: 'round' });
          }
        } else if (o.k === 'head') { var hq = P3(J.head), r = 0.4 * hq[2]; if (!pass) g.circle(hq[0], hq[1], r + 1.3).fill(ol); else { g.circle(hq[0], hq[1], r).fill(LOOK.limb); var hb = P3([J.head[0] - J.F[0] * 0.08, J.head[1] - J.F[1] * 0.08, J.head[2] + 0.12]); g.circle(hb[0], hb[1], r * 0.78).fill({ color: 0x1b1410, alpha: 0.92 }); } }
      });
    });
  }

  // ---------------- 6b. high-detail bodies: solid shapes from any angle ----------------
  // Each part is a set of 3D points; its silhouette is the convex hull of their projections, so a torso, a shoe or a
  // head looks solid from the TV camera, from above and in the replay alike. Limbs are tapered capsules with a shaded side.
  function hull(pts) { pts.sort(function (a, b) { return a[0] - b[0] || a[1] - b[1]; }); function cr2(o, a, b) { return (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]); } var lo = [], up = [], i; for (i = 0; i < pts.length; i++) { while (lo.length >= 2 && cr2(lo[lo.length - 2], lo[lo.length - 1], pts[i]) <= 0) lo.pop(); lo.push(pts[i]); } for (i = pts.length - 1; i >= 0; i--) { while (up.length >= 2 && cr2(up[up.length - 2], up[up.length - 1], pts[i]) <= 0) up.pop(); up.push(pts[i]); } up.pop(); lo.pop(); return lo.concat(up); }
  function flat(h) { var a = []; h.forEach(function (p) { a.push(p[0], p[1]); }); return a; }
  function ringPts(c, F, S, a, b, n, out) { for (var k = 0; k < n; k++) { var t = k / n * Math.PI * 2, q = P3([c[0] + F[0] * Math.cos(t) * a + S[0] * Math.sin(t) * b, c[1] + F[1] * Math.cos(t) * a + S[1] * Math.sin(t) * b, c[2]]); out.push([q[0], q[1]]); } return out; }
  function capPts(A, B, ra, rb) { var a = P3(A), b = P3(B), out = [], k, R1 = ra * a[2], R2 = rb * b[2]; for (k = 0; k < 10; k++) { var t = k / 10 * Math.PI * 2; out.push([a[0] + Math.cos(t) * R1, a[1] + Math.sin(t) * R1]); out.push([b[0] + Math.cos(t) * R2, b[1] + Math.sin(t) * R2]); } return { h: hull(out), a: a, b: b, R1: R1, R2: R2 }; }
  function lerp3(a, b, u) { return [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u]; }
  function shadeHex(c, f) { var r = (c >> 16) & 255, g2 = (c >> 8) & 255, b = c & 255; return (Math.min(255, Math.round(r * f)) << 16) | (Math.min(255, Math.round(g2 * f)) << 8) | Math.min(255, Math.round(b * f)); }
  var HAIR = [0, 1, 2, 3, 4, 1, 0, 3, 2, 4]; // placeholder variety: short, buzz, high top, headband, longer
  function drawPlayerHD(g, pl, i, J) {
    var mine = i < 5, H = pl.H, build = Math.max(0.9, Math.min(1.18, D.players[i].wt / 225)), F = J.F, S = J.S, parts = [];
    var jer = mine ? 0xf6f3ec : 0x1c2758, jerD = mine ? 0xcfc9bd : 0x111938, trim = mine ? GO : 0x7f9cf0, skin = LOOK.limb, skinD = shadeHex(LOOK.limb, 0.72), skinL = shadeHex(LOOK.limb, 1.22), sock = mine ? 0xffffff : 0x0d1020, shoe = mine ? 0xf2f2f2 : 0x14161f, sole = mine ? GO : 0x7f9cf0;
    function add(d, draw) { parts.push({ d: d, draw: draw }); }
    function limb(A, B, ra, rb, col, colD) { var c = capPts(A, B, ra, rb); add((c.a[3] + c.b[3]) / 2, function (pass) { if (!pass) { g.poly(flat(c.h)).stroke({ width: 2, color: LOOK.outline, join: 'round' }); return; } g.poly(flat(c.h)).fill(col); var dx = c.b[0] - c.a[0], dy = c.b[1] - c.a[1], l = Math.hypot(dx, dy) || 1, nx = -dy / l, ny = dx / l; if (nx < 0) { nx = -nx; ny = -ny; } var sh = capPts([0, 0, 0], [0, 0, 0], 0, 0); var o = []; for (var k = 0; k < 10; k++) { var t = k / 10 * Math.PI * 2; o.push([c.a[0] + nx * c.R1 * 0.38 + Math.cos(t) * c.R1 * 0.62, c.a[1] + ny * c.R1 * 0.38 + Math.sin(t) * c.R1 * 0.62]); o.push([c.b[0] + nx * c.R2 * 0.38 + Math.cos(t) * c.R2 * 0.62, c.b[1] + ny * c.R2 * 0.38 + Math.sin(t) * c.R2 * 0.62]); } g.poly(flat(hull(o))).fill({ color: colD, alpha: 0.85 }); g.moveTo(c.a[0] - nx * c.R1 * 0.5, c.a[1] - ny * c.R1 * 0.5).lineTo(c.b[0] - nx * c.R2 * 0.5, c.b[1] - ny * c.R2 * 0.5).stroke({ width: Math.max(0.8, Math.min(c.R1, c.R2) * 0.35), color: skinL, alpha: 0.45, cap: 'round' }); }); }
    var lean = [J.sh[0][0] + J.sh[1][0] - J.hips[0][0] - J.hips[1][0], J.sh[0][1] + J.sh[1][1] - J.hips[0][1] - J.hips[1][1]];
    var hipC = lerp3(J.hips[0], J.hips[1], 0.5), shC = lerp3(J.sh[0], J.sh[1], 0.5), shW = J.shW;
    for (var sd = 0; sd < 2; sd++) {
      var hip = J.hips[sd], knee = J.knees[sd], foot = J.feet[sd], ank = [foot[0] - F[0] * 0.05, foot[1] - F[1] * 0.05, foot[2] + 0.28], calf = lerp3(knee, ank, 0.35);
      limb(hip, knee, 0.3 * build, 0.22 * build, skin, skinD);
      limb(knee, calf, 0.21 * build, 0.235 * build, skin, skinD);
      limb(calf, ank, 0.22 * build, 0.13, skin, skinD);
      limb(lerp3(calf, ank, 0.55), ank, 0.16, 0.14, sock, shadeHex(sock, 0.8));
      (function (foot) { var pts = [], toe = [foot[0] + F[0] * 0.62, foot[1] + F[1] * 0.62], heel = [foot[0] - F[0] * 0.28, foot[1] - F[1] * 0.28]; [toe, heel].forEach(function (p) { [-1, 1].forEach(function (w) { [0, 0.24].forEach(function (z) { var q = P3([p[0] + S[0] * w * 0.17, p[1] + S[1] * w * 0.17, foot[2] + z]); pts.push([q[0], q[1]]); }); }); }); var hh = hull(pts), d = P3(foot)[3]; add(d - 0.02, function (pass) { if (!pass) { g.poly(flat(hh)).stroke({ width: 2, color: LOOK.outline, join: 'round' }); return; } g.poly(flat(hh)).fill(shoe); var a = P3([heel[0], heel[1], foot[2] + 0.04]), b = P3([toe[0], toe[1], foot[2] + 0.04]); g.moveTo(a[0], a[1]).lineTo(b[0], b[1]).stroke({ width: Math.max(1, 0.09 * a[2]), color: sole, alpha: 0.9, cap: 'round' }); }); })(foot);
      // arms: deltoid, upper arm, forearm, hand
      var sh = J.sh[sd], el = J.el[sd], hand = J.hands[sd];
      limb(sh, el, 0.21 * build, 0.16 * build, skin, skinD);
      limb(el, lerp3(el, hand, 0.88), 0.155 * build, 0.12, skin, skinD);
      (function (hand) { var q = P3(hand); add(q[3] - 0.01, function (pass) { if (!pass) { g.circle(q[0], q[1], 0.17 * q[2] + 1).fill(LOOK.outline); return; } g.circle(q[0], q[1], 0.17 * q[2]).fill(skin); }); })(hand);
    }
    // shorts: hip ring plus both legs above the knee
    (function () { var pts = []; ringPts([hipC[0], hipC[1], J.hipZ + 0.18], F, S, 0.38 * build, H * 0.07 + 0.3 * build, 14, pts); for (var k = 0; k < 2; k++) { var c = lerp3(J.hips[k], J.knees[k], 0.78); ringPts(c, F, S, 0.3 * build, 0.3 * build, 10, pts); } var hh = hull(pts), d = Math.min(P3(lerp3(J.hips[0], J.knees[0], 0.5))[3], P3(lerp3(J.hips[1], J.knees[1], 0.5))[3], P3([hipC[0], hipC[1], J.hipZ])[3]) - 0.08; add(d, function (pass) { if (!pass) { g.poly(flat(hh)).stroke({ width: 2, color: LOOK.outline, join: 'round' }); return; } g.poly(flat(hh)).fill(mine ? 0xe4ded2 : 0x161e46); var wb = []; ringPts([hipC[0], hipC[1], J.hipZ + 0.2], F, S, 0.38 * build, H * 0.07 + 0.3 * build, 14, wb); g.poly(flat(wb)).stroke({ width: Math.max(1.2, 0.13 * P3(hipC)[2]), color: trim, alpha: 0.95 }); for (var k = 0; k < 2; k++) { var side = k ? 1 : -1, a = P3([hipC[0] + S[0] * side * (H * 0.07 + 0.3), hipC[1] + S[1] * side * (H * 0.07 + 0.3), J.hipZ + 0.15]), b = P3(lerp3(J.hips[k], J.knees[k], 0.78)); g.moveTo(a[0], a[1]).lineTo(b[0] + (b[0] - P3(J.knees[k])[0]) * 0, b[1]).stroke({ width: Math.max(1, 0.12 * a[2]), color: trim, alpha: 0.9, cap: 'round' }); } }); })();
    // jersey: a solid trunk from the waist to the shoulders, tapered, with trim at the neck and arm holes and a number on the back
    (function () { var pts = [], waist = [hipC[0] + lean[0] * 0.1, hipC[1] + lean[1] * 0.1, J.hipZ + 0.3], chest = lerp3(waist, [shC[0], shC[1], J.shZ], 0.62), top = [shC[0], shC[1], J.shZ - 0.05];
      ringPts(waist, F, S, 0.36 * build, H * 0.085 + 0.22 * build, 14, pts); ringPts(chest, F, S, 0.45 * build, shW + 0.12 * build, 14, pts); ringPts(top, F, S, 0.38 * build, shW - 0.05, 14, pts);
      var hh = hull(pts), d = P3(chest)[3], neck = [shC[0] + F[0] * 0.08, shC[1] + F[1] * 0.08, J.shZ];
      add(d, function (pass) { if (!pass) { g.poly(flat(hh)).stroke({ width: 2, color: LOOK.outline, join: 'round' }); return; }
        g.poly(flat(hh)).fill(jer);
        // shaded side: the half of the trunk away from the key light
        var sp = []; ringPts(waist, F, S, 0.3 * build, H * 0.07 + 0.18, 10, sp); ringPts(chest, F, S, 0.38, shW + 0.05, 10, sp); var cx = 0; sp.forEach(function (p) { cx += p[0]; }); cx /= sp.length; var half = sp.filter(function (p) { return p[0] > cx - 2; }); if (half.length > 3) g.poly(flat(hull(half))).fill({ color: jerD, alpha: 0.55 });
        var nr = []; ringPts(neck, F, S, 0.2, 0.24, 12, nr); g.poly(flat(nr)).stroke({ width: Math.max(1, 0.1 * P3(neck)[2]), color: trim, alpha: 0.95 });
        for (var k = 0; k < 2; k++) { var ar = []; ringPts([J.sh[k][0] + S[0] * (k ? -0.06 : 0.06), J.sh[k][1] + S[1] * (k ? -0.06 : 0.06), J.shZ - 0.28], F, S, 0.28, 0.12, 10, ar); g.poly(flat(ar)).stroke({ width: Math.max(0.8, 0.07 * P3(chest)[2]), color: trim, alpha: 0.8 }); }
      });
      var back = [chest[0] - F[0] * 0.42, chest[1] - F[1] * 0.42, chest[2] + 0.1], bq = P3(back), facing = F[0] * CAM.fw[0] + F[1] * CAM.fw[1];
      L.back[i].visible = facing > 0.25 && bq[2] > 9; L.back[i].x = bq[0]; L.back[i].y = bq[1]; L.back[i].style.fontSize = Math.max(7, 0.85 * bq[2]); L.back[i].alpha = Math.min(1, (facing - 0.25) * 3); L.back[i].zIndex = 0; L.back[i].__d = d;
    })();
    // neck and head with hair
    (function () { var hq = P3(J.head), r = 0.39 * hq[2], hs = HAIR[i]; var nk = capPts([shC[0], shC[1], J.shZ - 0.1], [J.head[0], J.head[1], J.head[2] - 0.3], 0.16, 0.14);
      add(hq[3] + 0.05, function (pass) { if (!pass) { g.poly(flat(nk.h)).stroke({ width: 2, color: LOOK.outline }); return; } g.poly(flat(nk.h)).fill(skinD); });
      add(hq[3] - 0.05, function (pass) {
        if (!pass) { g.circle(hq[0], hq[1], r + 1.1).fill(LOOK.outline); return; }
        g.circle(hq[0], hq[1], r).fill(skin);
        for (var k = -1; k <= 1; k += 2) { var e = P3([J.head[0] + S[0] * k * 0.37, J.head[1] + S[1] * k * 0.37, J.head[2] - 0.02]); if (e[3] < hq[3] + 0.15) g.circle(e[0], e[1], r * 0.18).fill(skinD); }
        var back2 = P3([J.head[0] - F[0] * (hs === 4 ? 0.14 : 0.08), J.head[1] - F[1] * (hs === 4 ? 0.14 : 0.08), J.head[2] + (hs === 2 ? 0.2 : 0.1)]), hr = r * (hs === 1 ? 0.88 : hs === 2 ? 0.95 : hs === 4 ? 1.02 : 0.92);
        g.circle(back2[0], back2[1], hr).fill({ color: 0x17110d, alpha: hs === 1 ? 0.55 : 0.95 });
        if (hs === 2) { var top2 = P3([J.head[0] - F[0] * 0.04, J.head[1] - F[1] * 0.04, J.head[2] + 0.38]); g.circle(top2[0], top2[1], r * 0.72).fill(0x17110d); }
        // the face side catches the light: redraw the front of the head in skin so the hair reads as a cap
        var fr2 = P3([J.head[0] + F[0] * 0.2, J.head[1] + F[1] * 0.2, J.head[2] - 0.1]); if (fr2[3] < hq[3]) g.circle(fr2[0], fr2[1], r * 0.62).fill(skin);
        if (hs === 3) { var band = []; ringPts([J.head[0], J.head[1], J.head[2] + 0.1], F, S, 0.39, 0.39, 14, band); g.poly(flat(band)).stroke({ width: Math.max(1.2, 0.12 * hq[2]), color: mine ? 0xffffff : 0x7f9cf0 }); }
      });
    })();
    parts.sort(function (a, b) { return b.d - a.d; });
    parts.forEach(function (p) { p.draw(0); });
    parts.forEach(function (p) { p.draw(1); });
  }
  function drawToken(g, pl, i, J) {
    var mine = i < 5, base = P3([pl.x, pl.y, pl.z]), top = P3([pl.x, pl.y, 3.2 + pl.z]), R = (0.95 + (pl.H - 6) * 0.55) * top[2], col = mine ? 0xfffdf8 : 0x0b0f1c, rim = mine ? GO : 0x9aa9d6;
    // feet step under the disc: the gait, facing and stance read without a body
    for (var s = 0; s < 2; s++) { var f = P3(J.feet[s]); g.ellipse(f[0], f[1], 0.42 * f[2], 0.42 * f[2]).fill({ color: mine ? 0xfffdf8 : 0x9aa9d6, alpha: 0.9 }); }
    // hands show only when they matter: a contest, a shot, a closeout
    if (pl.st === 'shoot' || pl.st === 'contest' || pl.st === 'closeout' || pl.st === 'stance' || pl.st === 'slide') for (s = 0; s < 2; s++) { var hnd = P3(J.hands[s]); if (J.hands[s][2] > J.shZ - 0.4 || pl.st === 'stance' || pl.st === 'slide') g.circle(hnd[0], hnd[1], 0.3 * hnd[2]).fill({ color: rim, alpha: 0.95 }); }
    g.circle(top[0], top[1], R + 2).fill(rim);
    g.circle(top[0], top[1], R).fill(col);
    var nose = P3([pl.x + J.F[0] * 1.05, pl.y + J.F[1] * 1.05, 3.2 + pl.z]); g.moveTo(top[0] + (nose[0] - top[0]) * 0.55, top[1] + (nose[1] - top[1]) * 0.55).lineTo(nose[0] + (nose[0] - top[0]) * 0.25, nose[1] + (nose[1] - top[1]) * 0.25).stroke({ width: Math.max(2, R * 0.32), color: rim, cap: 'round' });
  }
  function shadow(g, pl, J) {
    var H = pl.H;
    if (BC) { // arena lights: four soft shadows fanning out
      [[1, 1], [-1, 1], [1, -1], [-1, -1]].forEach(function (d) { var tip = [pl.x + d[0] * H * 0.32, pl.y + d[1] * H * 0.32, 0.01]; var a = P3([pl.x, pl.y, 0.01]), b = P3(tip); g.moveTo(a[0], a[1]).lineTo(b[0], b[1]).stroke({ width: 0.9 * a[2], color: 0x000000, alpha: 0.11, cap: 'round' }); });
      var c0 = P3([pl.x, pl.y, 0]); g.ellipse(c0[0], c0[1], 1.25 * c0[2], 0.7 * c0[2]).fill({ color: 0x000000, alpha: 0.25 }); return;
    }
    // one key light high and to the left: a taller player throws a longer shadow, a jump lifts him off it
    var off = 0.16 * H + pl.z * 0.55, c = P3([pl.x + off * 0.6, pl.y + off, 0]), r = (STYLE === 'token' ? 1.4 + (H - 6) * 0.5 : 1.15) * c[2];
    g.ellipse(c[0], c[1], r * 1.05, r * (STYLE === 'token' ? 1 : 1.25)).fill({ color: 0x000000, alpha: STYLE === 'token' ? 0.35 : 0.24 - pl.z * 0.03 });
  }
  function drawBall(g, b, t) {
    var q = P3([b[0], b[1], b[2]]), sh = P3([b[0], b[1], 0]), r = 0.39 * q[2] * (STYLE === 'token' ? 1.25 : 1);
    g.ellipse(sh[0] + 1, sh[1] + 1, r * 1.1, r * 0.8).fill({ color: 0x000000, alpha: Math.max(0.08, 0.35 - b[2] * 0.02) });
    g.circle(q[0], q[1], r + 1.2).fill(0x2a1407); g.circle(q[0], q[1], r).fill(GO);
    var spin = t * (b[3] === 1 ? 16 : 6); g.moveTo(q[0] - r * Math.cos(spin), q[1] - r * Math.sin(spin)).lineTo(q[0] + r * Math.cos(spin), q[1] + r * Math.sin(spin)).stroke({ width: Math.max(0.8, r * 0.18), color: 0x2a1407, alpha: 0.8 });
    return q;
  }

  // ---------------- 7. call-outs: one at a time ----------------
  function setCallout(text, at, tone, until) { if (callout && callout.text === text) return; callout = { text: text, at: at, tone: tone, until: until }; L.call.text = text; L.callBox.visible = true; }
  function drawCallout(t) {
    if (!callout || t > callout.until) { L.callBox.visible = false; L.call.visible = false; callout = null; return; }
    var q = P3(callout.at()); L.call.visible = true; L.callBox.visible = true;
    var w = L.call.width + 14, h = L.call.height + 8, x = Math.max(4, Math.min(W - w - 4, q[0] - w / 2)), y = Math.max(sideways ? 52 : 4, q[1] - h - 10);
    var g = L.callBox; g.clear(); g.roundRect(x, y + 2, w, h, 6).fill(0x000000); g.roundRect(x, y, w, h, 6).fill(callout.tone === 'go' ? GO : NAV);
    if (callout.dot != null) g.circle(x + w - 8, y + h / 2, 3).fill(callout.dot);
    L.call.x = x + 7; L.call.y = y + 4;
  }

  // ---------------- 8. the loop ----------------
  var feed = document.getElementById('feed'), bug = document.getElementById('bug'), logAt = 0;
  function pushFeed(t) { while (logAt < D.log.length && D.log[logAt][0] / FPS <= t) { var li = document.createElement('div'); li.textContent = D.log[logAt][1]; li.className = 'k-' + D.log[logAt][2]; feed.prepend(li); while (feed.children.length > 3) feed.lastChild.remove(); logAt++; } }
  var PERF = window.PERF = { n: 0, ms: 0 };
  function frame(now) { var t0p = performance.now();
    var dt = Math.min(0.1, (now - last) / 1000); last = now;
    var fz = Q.get('freeze'), rp = Q.get('replay');
    if (fz != null) { mode = 'live'; clock = +fz; }
    else if (rp != null) { mode = 'replay'; replayT = +rp; }
    else if (mode === 'live') { clock += dt; if (clock > tLand + 1.7) { mode = 'replay'; replayT = 0; CAM.posS = null; } }
    else { replayT += dt; if (replayT > 7.2) { mode = 'live'; clock = T0; logAt = 0; feed.innerHTML = ''; CAM.posS = null; } }
    var t = mode === 'live' ? clock : (tRel - 2.6) + replayT * 0.58; t = Math.max(T0, Math.min(DUR, t));
    var s = sampleAt(t);
    s.netT = MADE && t > tRel + 0.62 + Math.hypot(s.p[SHOOTER].x, s.p[SHOOTER].y - HOOP[1]) / 42 ? t - (tRel + 0.62 + Math.hypot(ppos(SHOOTER, tRel)[0], ppos(SHOOTER, tRel)[1] - HOOP[1]) / 42) : 0;
    shake = s.netT > 0 && s.netT < 0.25 && mode === 'live' ? 1 - s.netT / 0.25 : 0;
    layoutCams(t, s, fz != null || rp != null ? 2 : dt);
    var cheer = s.netT > 0 ? Math.min(1, s.netT * 3) * Math.max(0, 1 - (s.netT - 2.2)) : 0;
    drawCourt(L.court); drawStands(L.stands, cheer);
    var g = L.bodies; g.clear(); L.shadows.clear(); L.marks.clear(); L.trail.clear();
    // coach marks on the floor: the screen and the closeout
    s.p.forEach(function (pl, i) { if (pl.scr) { var a = [pl.x + Math.cos(pl.f) * 1.3, pl.y + Math.sin(pl.f) * 1.3, 0.02], sd = [-Math.sin(pl.f) * 1.6, Math.cos(pl.f) * 1.6]; line3(L.marks, [[a[0] - sd[0], a[1] - sd[1], 0.02], [a[0] + sd[0], a[1] + sd[1], 0.02]], Math.max(2, P3(a)[2] * 0.4), STYLE === 'token' ? CHALK : HI, 0.95); line3(L.marks, [[pl.x, pl.y, 0.02], a], Math.max(2, P3(a)[2] * 0.3), STYLE === 'token' ? CHALK : HI, 0.95); } if (pl.st === 'closeout') { var bk = [pl.x - Math.cos(Math.atan2(0, 1)) * 0, pl.y]; var past = sampleAt(t - 0.35).p[i]; line3(L.marks, [[past.x, past.y, 0.02], [pl.x, pl.y, 0.02]], Math.max(2, P3([pl.x, pl.y, 0])[2] * 0.7), STYLE === 'token' ? 0x9aa9d6 : 0xffffff, 0.22); } });
    var order = s.p.map(function (pl, i) { return { pl: pl, i: i, d: P3([pl.x, pl.y, 3])[3] }; }).sort(function (a, b) { return b.d - a.d; });
    order.forEach(function (o) { shadow(L.shadows, o.pl, null); });
    var ballQ = null, b = s.b, ballDrawn = false;
    // the shot trail: an orange comet
    if (t >= tRel && t < tLand + 0.4) { for (var k2 = 1; k2 < 14; k2++) { var bt = ballAt(Math.max(tRel, t - k2 * 0.03)), q2 = P3(bt); L.trail.circle(q2[0], q2[1], 0.3 * q2[2] * (1 - k2 / 14)).fill({ color: GO, alpha: 0.5 * (1 - k2 / 14) }); } }
    var ballD = P3([b[0], b[1], b[2]])[3];
    order.forEach(function (o) {
      if (!ballDrawn && ballD > o.d + 0.5) { ballQ = drawBall(g, b, t); ballDrawn = true; }
      var J = rig(o.pl, o.i < 5 ? 0 : 1);
      if (STYLE === 'token' && mode !== 'replay') drawToken(g, o.pl, o.i, J); else if (HD) drawPlayerHD(g, o.pl, o.i, J); else drawPlayer(g, o.pl, o.i, J);
    });
    if (!ballDrawn) ballQ = drawBall(g, b, t);
    drawHoop(L.hoop, s);
    // labels: slot numbers on everyone, a name on the man with the ball
    s.p.forEach(function (pl, i) { var tx = L.num[i], top = P3([pl.x, pl.y, (STYLE === 'token' && mode !== 'replay' ? 3.2 : pl.H * 0.8) + pl.z]); tx.x = top[0]; tx.y = top[1]; tx.style.fontSize = Math.max(8, Math.min(15, (STYLE === 'token' ? 1.15 : 0.62) * top[2])); tx.visible = mode !== 'replay' && !BC; });
    var hold = s.h >= 0 ? s.h : (t >= tRel && t < tLand + 1 ? SHOOTER : -1);
    L.name.visible = hold >= 0 && mode !== 'replay';
    if (hold >= 0) { var hp = s.p[hold], nq = P3([hp.x, hp.y, 0]); L.name.text = D.players[hold].last.toUpperCase(); L.name.x = nq[0]; L.name.y = nq[1] + Math.max(10, 1.3 * nq[2]); }
    // ring on the ball handler (yellow, as in V1)
    if (s.h >= 0 && mode !== 'replay') { var hpl = s.p[s.h], rq = P3([hpl.x, hpl.y, 0.02]); L.marks.ellipse(rq[0], rq[1], 1.9 * rq[2], 1.9 * rq[2] * (BC ? 0.55 : 1)).stroke({ width: Math.max(1.5, 0.22 * rq[2]), color: HI, alpha: 0.95 }); }
    // call-outs from the play by play: one at a time
    if (mode === 'live') {
      var drop = D.log.find(function (l) { return /drops back/.test(l[1]); }), screener = s.p.findIndex(function (pl) { return pl.scr; });
      if (screener >= 0 && t < tRel - 1) setCallout('BALL SCREEN', function () { var p = sampleAt(t).p[screener]; return [p.x, p.y, 8]; }, 'navy', t + 0.9);
      else if (drop && t > drop[0] / FPS && t < drop[0] / FPS + 1.3) setCallout('DROP', function () { var p = sampleAt(t).p[9]; return [p.x, p.y, 8]; }, 'navy', drop[0] / FPS + 1.3);
      else if (t > tRel - 0.1 && t < tRel + 1.1) { setCallout(PM + '% LOOK · ' + (CONT >= 0 ? D.players[CONT].last.toUpperCase() + ' CLOSES' : 'OPEN'), function () { var p = sampleAt(tRel).p[SHOOTER]; return [p.x, p.y, 8]; }, 'navy', tRel + 1.1); callout.dot = PM >= 40 ? 0x2fd47c : 0xff5a4a; }
      else if (s.netT > 0.05 && s.netT < 1.6) setCallout(MADE ? '+3  ' + D.players[SHOOTER].last.toUpperCase() : 'NO GOOD', function () { return [HOOP[0], HOOP[1] + 3, 11]; }, 'go', t + 0.5);
      pushFeed(t);
    } else { callout = null; }
    drawCallout(t);
    // replay furniture
    L.bars.clear(); L.rep.visible = mode === 'replay';
    if (mode === 'replay') { var bh = Math.round(Hh * 0.07); L.bars.rect(0, 0, W, bh).fill(0x000000); L.bars.rect(0, Hh - bh, W, bh).fill(0x000000); L.rep.x = 12; L.rep.y = Hh - bh - 24; }
    L.flash.alpha = s.netT > 0 && s.netT < 0.18 && !CALM && mode === 'live' ? (0.18 - s.netT) * 1.4 : 0;
    bug.querySelector('.sc').textContent = (s.netT > 0 && MADE ? 101 : 98) + '';
    bug.querySelector('.shot').textContent = Math.max(0, Math.ceil(24 - Math.max(0, t - T0) * 1.0));
    PERF.n++; PERF.ms += performance.now() - t0p;
    if (fz == null && rp == null) requestAnimationFrame(frame); else document.body.dataset.ready = '1';
  }

  function size() { sideways = innerWidth > innerHeight && innerHeight < 560; if (!sideways) { var avail = innerHeight - document.getElementById('bug').offsetHeight - 14 - 96; host.style.flex = '0 0 ' + Math.round(Math.min(avail, innerWidth / 52 * 63)) + 'px'; } else host.style.flex = ''; var r = host.getBoundingClientRect(); W = Math.round(r.width); Hh = Math.round(r.height); }
  size();
  app.init({ resizeTo: host, antialias: true, resolution: Math.min(2, devicePixelRatio || 1), autoDensity: true, background: LOOK.out }).then(function () {
    host.appendChild(app.canvas); app.ticker.stop(); size();
    ['court', 'stands', 'marks', 'shadows', 'trail', 'bodies', 'hoop', 'callBox'].forEach(function (k) { L[k] = app.stage.addChild(new PIXI.Graphics()); });
    // light: a pool on the floor and darker corners
    var lc = document.createElement('canvas'); lc.width = lc.height = 256; var x = lc.getContext('2d'), gr = x.createRadialGradient(128, 118, 20, 128, 128, 180); gr.addColorStop(0, 'rgba(255,240,215,0.10)'); gr.addColorStop(0.55, 'rgba(0,0,0,0)'); gr.addColorStop(1, 'rgba(4,7,20,0.62)'); x.fillStyle = gr; x.fillRect(0, 0, 256, 256);
    L.light = app.stage.addChild(new PIXI.Sprite(PIXI.Texture.from(lc))); app.stage.setChildIndex(L.light, app.stage.getChildIndex(L.hoop) + 1);
    L.num = D.players.map(function (p, i) { var tx = new PIXI.Text({ text: String(i % 5 + 1), style: { fontFamily: 'Archivo', fontWeight: '900', fontSize: 11, fill: i < 5 ? (STYLE === 'token' ? NAV : NAV) : CHALK } }); tx.anchor.set(0.5); return app.stage.addChild(tx); });
    L.back = D.players.map(function (p, i) { var tx = new PIXI.Text({ text: String(i % 5 + 1), style: { fontFamily: 'Archivo', fontWeight: '900', fontSize: 11, fill: i < 5 ? 0x1c2758 : 0xf6f3ec, stroke: { color: i < 5 ? 0xff7a1a : 0x7f9cf0, width: 1.5 } } }); tx.anchor.set(0.5); tx.visible = false; return L.bodies.parent.addChildAt(tx, L.bodies.parent.getChildIndex(L.bodies) + 1); });
    L.name = app.stage.addChild(new PIXI.Text({ text: '', style: { fontFamily: 'Archivo', fontWeight: '900', fontSize: 11, fill: CHALK, stroke: { color: NAV, width: 3 }, letterSpacing: 0.5 } })); L.name.anchor.set(0.5, 0);
    L.call = app.stage.addChild(new PIXI.Text({ text: '', style: { fontFamily: 'Archivo', fontWeight: '900', fontSize: 11, fill: CHALK, letterSpacing: 0.6 } })); L.callBox = app.stage.getChildAt(app.stage.getChildIndex(L.callBox)); app.stage.setChildIndex(L.callBox, app.stage.children.length - 2);
    L.bars = app.stage.addChild(new PIXI.Graphics());
    L.rep = app.stage.addChild(new PIXI.Text({ text: '◀◀ REPLAY  0.6×', style: { fontFamily: 'Archivo', fontWeight: '900', fontSize: 12, fill: CHALK, letterSpacing: 1 } }));
    L.flash = app.stage.addChild(new PIXI.Graphics()); L.flash.rect(0, 0, 4000, 4000).fill(0xffffff); L.flash.alpha = 0;
    function fitLight() { size(); app.resize(); L.light.width = W; L.light.height = Hh; }
    fitLight(); addEventListener('resize', function () { fitLight(); CAM.posS = null; });
    clock = T0; last = performance.now();
    function loop(now) { frame(now); app.renderer.render(app.stage); }
    var fz = Q.get('freeze') != null || Q.get('replay') != null;
    if (fz) { frame(performance.now()); frame(performance.now()); app.renderer.render(app.stage); document.body.dataset.ready = '1'; }
    else { (function tick(now) { frame(now || performance.now()); app.renderer.render(app.stage); })(); app.ticker.add(function () { app.renderer.render(app.stage); }); app.ticker.start(); }
  });
})();
