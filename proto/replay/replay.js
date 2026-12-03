"use strict";
(() => {
  // src/court/replay/math.ts
  var G = 32.17;
  var BALL_R = 0.39;
  var RIM_R = 0.75;
  var RIM_Z = 10;
  var BOARD_GAP = 1.25;
  var clamp = (x, a, b) => x < a ? a : x > b ? b : x;
  var lerp = (a, b, u) => a + (b - a) * u;
  var smooth = (u) => {
    u = clamp(u, 0, 1);
    return u * u * (3 - 2 * u);
  };
  var ramp = (s, a, b) => smooth((s - a) / (b - a || 1e-6));
  var hyp = Math.hypot;
  function hash01(a, b) {
    let h = a * 374761393 + b * 668265263 | 0;
    h = Math.imul(h ^ h >>> 13, 1274126177);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  }
  function keys(k, s) {
    const n = k.length;
    if (s <= k[0][0]) return k[0][1];
    if (s >= k[n - 1][0]) return k[n - 1][1];
    let i = 0;
    while (i < n - 2 && s > k[i + 1][0]) i++;
    const [t0, p0] = k[i], [t1, p1] = k[i + 1], h = t1 - t0, u = (s - t0) / h;
    const m0 = i > 0 ? (p1 - k[i - 1][1]) / (t1 - k[i - 1][0]) * h : 0, m1 = i < n - 2 ? (k[i + 2][1] - p0) / (k[i + 2][0] - t0) * h : 0;
    const u2 = u * u, u3 = u2 * u;
    return (2 * u3 - 3 * u2 + 1) * p0 + (u3 - 2 * u2 + u) * m0 + (-2 * u3 + 3 * u2) * p1 + (u3 - u2) * m1;
  }
  function keys2(k, s) {
    return [keys(k.map((q) => [q[0], q[1]]), s), keys(k.map((q) => [q[0], q[2]]), s)];
  }
  function ik(rx, rz, tx, tz, l1, l2, hx, hz) {
    const dx = tx - rx, dz = tz - rz, d = clamp(hyp(dx, dz), Math.abs(l1 - l2) + 1e-4, l1 + l2 - 1e-4);
    const a = Math.acos(clamp((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), -1, 1)), base = Math.atan2(dz, dx);
    const j1 = [rx + l1 * Math.cos(base + a), rz + l1 * Math.sin(base + a)], j2 = [rx + l1 * Math.cos(base - a), rz + l1 * Math.sin(base - a)];
    return hyp(j1[0] - hx, j1[1] - hz) < hyp(j2[0] - hx, j2[1] - hz) ? j1 : j2;
  }

  // src/court/replay/body.ts
  var SEG = {
    thigh: 0.245,
    shin: 0.25,
    ankle: 0.04,
    foot: 0.152,
    // hip to ankle 0.495, ankle off the floor 0.04
    pelvis: 0.535,
    // standing hip height
    torso: 0.282,
    // hip to shoulder line
    neck: 0.085,
    head: 0.064,
    // shoulder line to head centre, head radius
    upper: 0.188,
    fore: 0.152,
    hand: 0.105
  };
  var LEG = SEG.thigh + SEG.shin;
  var ARM = SEG.upper + SEG.fore;
  function solve(d, H, fd) {
    const sl = Math.sin(d.lean) * fd, cl = Math.cos(d.lean);
    const pel = d.pel, sh = [pel[0] + sl * SEG.torso * H, pel[1] + cl * SEG.torso * H];
    const neck = [sh[0] + sl * 0.03 * H, sh[1] + cl * 0.03 * H];
    const lookAng = Math.atan2(d.look[1] - neck[1], (d.look[0] - neck[0]) * fd);
    const tilt = clamp(lookAng, -0.55, 0.75) * 0.75;
    const head2 = [neck[0] + sl * SEG.neck * H + fd * 0.012 * H, neck[1] + SEG.neck * H * cl];
    const legs = [], toes = [], feet = [];
    for (let k = 0; k < 2; k++) {
      const f = d.feet[k], hip = [pel[0] + fd * (k ? -0.012 : 0.012) * H, pel[1]];
      const L1 = SEG.thigh * H, L2 = SEG.shin * H, dx = f.u - hip[0], dz = f.z - hip[1], dd = Math.hypot(dx, dz), mx = (L1 + L2) * 0.999;
      const an = dd > mx ? [hip[0] + dx * mx / dd, hip[1] + dz * mx / dd] : [f.u, f.z];
      const knee = ik(hip[0], hip[1], an[0], an[1], L1, L2, hip[0] + fd * H, (hip[1] + an[1]) / 2);
      legs.push({ a: hip, b: knee, c: an });
      const pa = f.pitch;
      feet.push({ u: an[0], z: an[1], pitch: pa });
      toes.push([an[0] + fd * Math.cos(pa) * SEG.foot * H * 0.78, an[1] + Math.sin(pa) * SEG.foot * H * 0.78 - SEG.ankle * H * 0.6 * Math.cos(pa)]);
    }
    const arms = [], tips = [];
    for (let k = 0; k < 2; k++) {
      const h = d.hands[k], s0 = [sh[0] + fd * (k ? -0.01 : 0.01) * H, sh[1]];
      const L1 = SEG.upper * H, L2 = SEG.fore * H, dx = h.u - s0[0], dz = h.z - s0[1], dd = Math.hypot(dx, dz), mx = (L1 + L2) * 0.999;
      const wr = dd > mx ? [s0[0] + dx * mx / dd, s0[1] + dz * mx / dd] : [h.u, h.z];
      const el = ik(s0[0], s0[1], wr[0], wr[1], L1, L2, d.elbow[k][0], d.elbow[k][1]);
      arms.push({ a: s0, b: el, c: wr });
      tips.push([wr[0] + Math.cos(h.a) * SEG.hand * H, wr[1] + Math.sin(h.a) * SEG.hand * H]);
    }
    return {
      fd,
      H,
      pel,
      sh,
      neck,
      head: head2,
      headAng: tilt,
      lean: d.lean,
      legs,
      feet,
      toes,
      arms,
      hands: [{ ...d.hands[0], u: arms[0].c[0], z: arms[0].c[1] }, { ...d.hands[1], u: arms[1].c[0], z: arms[1].c[1] }],
      tips,
      shorts: d.shorts || 0
    };
  }
  function palmNormal(a, fd) {
    const b = a - fd * Math.PI / 2;
    return [Math.cos(b), Math.sin(b)];
  }

  // src/court/replay/motion.ts
  var air = (J) => 2 * Math.sqrt(2 * J / G);
  function airTime(J) {
    return air(J);
  }
  function jumperSpec(H, D, contested, three) {
    const J = clamp((three ? 1 : 1.25) + (contested ? 0.25 : 0) + (6.6 - H) * 0.15, 0.85, 1.75), a = air(J), T0 = -a / 2 - 0.025;
    return { kind: "jumper", H, D, J, T0, T1: T0 + a, drift: three ? 0.3 : 0.45, vg: 0, two: false, hangTo: 0, blockAt: NaN, pel0: 0 };
  }
  function layupSpec(H, D, vg) {
    const J = clamp(1.7 + (7 - H) * 0.45, 1.6, 2.5), a = air(J), T0 = -a * 0.52;
    return { kind: "layup", H, D, J, T0, T1: T0 + a, drift: 0, vg: clamp(vg, 8, 14), two: false, hangTo: 0, blockAt: NaN, pel0: 0 };
  }
  function dunkSpec(H, D, vg) {
    const two = H >= 6.9, J = clamp(10.65 - (SEG.pelvis + SEG.torso + (two ? 0.4 : 0.43)) * H, 1.8, 3.2), a = air(J), T0 = -a * 0.5;
    return { kind: "dunk", H, D, J, T0, T1: T0 + a, drift: 0, vg: clamp(vg, 8, 14), two, hangTo: 0.3, blockAt: NaN, pel0: 0 };
  }
  function jumper(sp, s, rim) {
    const H = sp.H, { J, T0, T1 } = sp, w = (s - T0) / (T1 - T0), up = s > T0 && s < T1 ? J * 4 * w * (1 - w) : 0;
    const crouch = s <= T0 ? keys([[-2, 0.03], [-0.62, 0.035], [-0.42, 0.1], [T0 - 0.07, 0.085], [T0, -8e-3]], s) : s < T1 ? -8e-3 : keys([[T1, -8e-3], [T1 + 0.12, 0.095], [T1 + 0.55, 0.035]], s);
    const drift = sp.drift * ramp(s, T0, T1);
    const pel = [-0.015 * H + drift, SEG.pelvis * H - crouch * H + up];
    const lean = keys([[-0.62, 0.1], [-0.42, 0.2], [T0, 0.05], [0.02, 0], [T1, 0.05], [T1 + 0.12, 0.2], [T1 + 0.7, 0.08]], s);
    const sh = shoulder(pel, lean, H, 1);
    const heel = s < T0 - 0.09 ? 0 : s <= T1 ? ramp(s, T0 - 0.09, T0 + 0.04) : 1 - ramp(s, T1 - 0.02, T1 + 0.05);
    const feet = [0, 1].map((k) => {
      const g0 = (k ? -0.055 : 0.06) * H, gu = g0 + (s > T0 ? sp.drift * ramp(s, T0, T1) : 0);
      const groundZ = SEG.ankle * H + heel * 0.06 * H, airZ = pel[1] - LEG * H * 0.965;
      const swing = s > T0 && s < T1 ? Math.sin(Math.PI * w) * 0.05 * H : 0;
      return { u: gu + swing, z: Math.max(groundZ, airZ), pitch: -heel * (s > T0 && s < T1 ? 1.05 : 0.75) };
    });
    const rel = s < 0 ? keys2([[-1.2, 0.2, -0.2], [-0.62, 0.2, -0.21], [-0.42, 0.17, -0.3], [-0.22, 0.12, 0.02], [-0.1, 0.12, 0.22], [0, 0.2, 0.375]], s) : [0.2, 0.375];
    const ballW = [sh[0] + rel[0] * H, sh[1] + rel[1] * H];
    const a0 = keys([[-1.2, 1.25], [-0.62, 1.25], [-0.22, 1.85], [-0.1, 2.05], [0, 1.5], [0.09, -0.8], [T1 + 0.35, -0.8], [T1 + 1, -1.45]], s);
    let hand0, hand1;
    const relHold = (k, du, dz) => [sh[0] + (0.2 * H - BALL_R * 1.02 * Math.cos(1.5 - Math.PI / 2) - 0.45 * SEG.hand * H * Math.cos(1.5) + du), sh[1] + (0.375 * H - BALL_R * 1.02 * Math.sin(1.5 - Math.PI / 2) - 0.45 * SEG.hand * H * Math.sin(1.5) + dz)];
    if (s < 0) {
      const n = palmNormal(a0, 1);
      hand0 = { u: ballW[0] - n[0] * BALL_R * 1.02 - Math.cos(a0) * 0.45 * SEG.hand * H, z: ballW[1] - n[1] * BALL_R * 1.02 - Math.sin(a0) * 0.45 * SEG.hand * H, a: a0, grip: "ball" };
    } else {
      const lower = ramp(s, T1 + 0.35, T1 + 1), p = relHold(0, 0, 0);
      hand0 = { u: lerp(p[0], sh[0] + 0.1 * H, lower), z: lerp(p[1], sh[1] - 0.36 * H, lower), a: a0, grip: "open" };
    }
    if (s < -0.035) {
      const a1 = keys([[-0.62, 1.6], [-0.1, 1.75]], s);
      hand1 = { u: ballW[0] - 0.01 * H - Math.cos(a1) * 0.4 * SEG.hand * H, z: ballW[1] - 0.025 * H - Math.sin(a1) * 0.4 * SEG.hand * H, a: a1, grip: "ball" };
    } else {
      const off = ramp(s, -0.035, 0.1), lower = ramp(s, T1 + 0.3, T1 + 0.95), p0 = [sh[0] + 0.2 * H, sh[1] + 0.1 * H];
      hand1 = { u: lerp(lerp(ballW[0] - 0.02 * H, p0[0] - 0.06 * H, off), sh[0] + 0.06 * H, lower), z: lerp(lerp(ballW[1] - 0.05 * H, p0[1] - 0.04 * H, off), sh[1] - 0.37 * H, lower), a: lerp(1.6, 1.55, off) - lower * 3.1, grip: "open" };
    }
    const elbow = [[ballW[0] + 0.06 * H, sh[1] - 0.1 * H], [sh[0] + 0.22 * H, sh[1] - 0.3 * H]];
    return { d: { pel, lean, look: rim, feet, hands: [hand0, hand1], elbow, shorts: s > T0 && s < T1 ? Math.sin(Math.PI * w) : 0 }, ball: s < 0 ? ballW : null, ballAng: a0 };
  }
  function layup(sp, s, rim) {
    const H = sp.H, { J, T0, T1 } = sp, a = T1 - T0, vh = 5.5, w = (s - T0) / a;
    const pu = (t) => {
      if (t >= T0) return sp.pel0 + Math.min(t, T1) * vh + (t > T1 ? (t - T1) * vh * 0.25 * (1 - ramp(t, T1, T1 + 0.5)) : 0);
      const dt = T0 - t, v0 = vh, v1 = sp.vg, k = 0.45;
      const dist = dt >= k ? (v0 + v1) / 2 * k + (dt - k) * v1 : v0 * dt + (v1 - v0) * dt * dt / (2 * k);
      return sp.pel0 + T0 * vh - dist;
    };
    const up = s > T0 && s < T1 ? J * 4 * w * (1 - w) : 0;
    const bob = s < T0 - 0.32 ? 0.015 * H * Math.cos((s - T0) * 2 * Math.PI / 0.3) : 0;
    const crouch = s <= T0 ? keys([[-3, 0.05], [T0 - 0.32, 0.05], [T0 - 0.14, 0.095], [T0, -0.01]], s) : s < T1 ? -0.01 : keys([[T1, -0.01], [T1 + 0.13, 0.11], [T1 + 0.6, 0.04]], s);
    const pel = [pu(s), SEG.pelvis * H - crouch * H + up + bob];
    const lean = keys([[-3, 0.28], [T0 - 0.32, 0.26], [T0 - 0.1, 0.12], [T0 + 0.1, -0.06], [T1 - 0.05, 0.02], [T1 + 0.13, 0.16], [T1 + 0.7, 0.06]], s);
    const sh = shoulder(pel, lean, H, 1);
    const plantR = pu(T0 - 0.24), plantL0 = pu(T0 - 0.6) + 0.05 * H, plantL = pu(T0 - 0.06) + 0.04 * H;
    const swingZ = (u) => SEG.ankle * H + Math.sin(Math.PI * clamp(u, 0, 1)) * 0.2 * H;
    let fR, fL;
    const airAnk = (du, dz, p) => ({ u: pel[0] + du * H, z: Math.max(SEG.ankle * H, pel[1] + dz * H), pitch: p });
    if (s < T0 - 0.3) {
      const u = ramp(s, T0 - 0.62, T0 - 0.3);
      fR = { u: lerp(pu(T0 - 0.62) - 0.12 * H, plantR, u), z: swingZ((s - (T0 - 0.62)) / 0.32), pitch: -0.3 * Math.sin(Math.PI * u) };
    } else if (s < T0 - 0.1) fR = { u: plantR, z: SEG.ankle * H + ramp(s, T0 - 0.16, T0 - 0.1) * 0.05 * H, pitch: -0.6 * ramp(s, T0 - 0.16, T0 - 0.1) };
    else if (s < T1) {
      const k = ramp(s, T0 - 0.1, T0 + 0.12), lnd = ramp(s, T1 - 0.25, T1);
      const ka = airAnk(lerp(0.12, 0.06, lnd), lerp(-0.3, -LEG * 0.97, lnd), -0.9 + lnd * 0.6);
      fR = { u: lerp(plantR, ka.u, k), z: lerp(SEG.ankle * H + 0.05 * H, ka.z, k), pitch: lerp(-0.6, ka.pitch, k) };
    } else fR = { u: pu(T1) + 0.07 * H, z: SEG.ankle * H, pitch: 0 };
    if (s < T0 - 0.42) fL = { u: plantL0, z: SEG.ankle * H, pitch: 0 };
    else if (s < T0 - 0.16) {
      const u = ramp(s, T0 - 0.42, T0 - 0.16);
      fL = { u: lerp(plantL0, plantL, u), z: swingZ((s - (T0 - 0.42)) / 0.26), pitch: -0.2 };
    } else if (s < T0) fL = { u: plantL, z: SEG.ankle * H + ramp(s, T0 - 0.06, T0) * 0.07 * H, pitch: -0.9 * ramp(s, T0 - 0.06, T0) };
    else if (s < T1) {
      const ka = airAnk(-0.06, -LEG * 0.96, -1), k = ramp(s, T0, T0 + 0.08), lnd = ramp(s, T1 - 0.2, T1);
      fL = { u: lerp(plantL, ka.u, k) - lnd * 0.03 * H, z: lerp(SEG.ankle * H + 0.07 * H, ka.z, k), pitch: lerp(-1, 0, lnd) };
    } else fL = { u: pu(T1) - 0.06 * H, z: SEG.ankle * H, pitch: 0 };
    const rel = s < T0 - 0.04 ? [0.2 + 0.01 * Math.sin(s * 9), -0.14] : s < 0 ? keys2([[T0 - 0.04, 0.2, -0.14], [T0 * 0.45, 0.2, 0.15], [0, 0.22, 0.43]], s) : [0.22, 0.43];
    const ballW = [sh[0] + rel[0] * H, sh[1] + rel[1] * H];
    const a0 = keys([[T0 - 0.04, 1.3], [T0 * 0.4, 2.1], [0, 1.6], [0.12, 1.15], [T1 - 0.1, 1.15], [T1 + 0.4, -1.45]], s);
    let hand0, hand1;
    if (s < 0) {
      const n = palmNormal(a0, 1);
      hand0 = { u: ballW[0] - n[0] * BALL_R * 1.02 - Math.cos(a0) * 0.45 * SEG.hand * H, z: ballW[1] - n[1] * BALL_R * 1.02 - Math.sin(a0) * 0.45 * SEG.hand * H, a: a0, grip: "ball" };
    } else {
      const n = palmNormal(1.6, 1), lower = ramp(s, T1 - 0.1, T1 + 0.4), r0 = [sh[0] + 0.22 * H - n[0] * BALL_R - Math.cos(1.6) * 0.45 * SEG.hand * H, sh[1] + 0.43 * H - n[1] * BALL_R - Math.sin(1.6) * 0.45 * SEG.hand * H];
      hand0 = { u: lerp(r0[0], sh[0] + 0.08 * H, lower), z: lerp(r0[1], sh[1] - 0.37 * H, lower), a: a0, grip: "open" };
    }
    if (s < T0 - 0.04) hand1 = { u: ballW[0] - 0.02 * H, z: ballW[1] + 0.02 * H, a: 1.2, grip: "ball" };
    else {
      const k = ramp(s, T0 - 0.04, T0 + 0.1), lower = ramp(s, T1 - 0.1, T1 + 0.4);
      hand1 = { u: lerp(lerp(ballW[0] - 0.02 * H, sh[0] + 0.17 * H, k), sh[0] + 0.05 * H, lower), z: lerp(lerp(ballW[1] + 0.02 * H, sh[1] - 0.04 * H, k), sh[1] - 0.36 * H, lower), a: lerp(1.2, 0.9, k) - lower * 2.3, grip: "fist" };
    }
    const elbow = [[sh[0] + 0.3 * H, sh[1] - 0.1 * H], [sh[0] + 0.3 * H, sh[1] - 0.1 * H]];
    return { d: { pel, lean, look: rim, feet: [fR, fL], hands: [hand0, hand1], elbow, shorts: s > T0 && s < T1 ? Math.sin(Math.PI * w) * 0.8 : 0 }, ball: s < 0 ? ballW : null, ballAng: a0 };
  }
  function dunkPel(sp, s) {
    const H = sp.H, { J, T0 } = sp, apexZ = SEG.pelvis * H + J, vh = 4.5;
    let u;
    if (s >= T0) u = sp.pel0 + Math.min(s, 0.06) * vh + (s > 0.06 ? 0 : 0);
    else {
      const dt = T0 - s, k = 0.45, v0 = vh, v1 = sp.vg, dist = dt >= k ? (v0 + v1) / 2 * k + (dt - k) * v1 : v0 * dt + (v1 - v0) * dt * dt / (2 * k);
      u = sp.pel0 + T0 * vh - dist;
    }
    let z;
    const free = (t) => SEG.pelvis * H + J - 0.5 * G * (t - (T0 + air(J) / 2)) ** 2;
    if (s <= T0) z = SEG.pelvis * H - keys([[-3, 0.05], [T0 - 0.36, 0.05], [T0 - 0.12, 0.13], [T0, -0.01]], s) * H;
    else if (!(sp.hangTo > 0) || s < 0.06) z = Math.max(free(s), sp.hangTo > 0 && s > 0 ? apexZ - 0.25 : -1);
    else if (s < sp.hangTo) z = lerp(Math.max(free(0.06), apexZ - 0.25), apexZ - 0.55, smooth((s - 0.06) / (sp.hangTo - 0.06)));
    else z = apexZ - 0.55 - 0.5 * G * (s - sp.hangTo) ** 2;
    const land = landTime(sp);
    if (s >= land) z = SEG.pelvis * H - keys([[land, 0], [land + 0.13, 0.12], [land + 0.6, 0.04]], s) * H;
    return [u, Math.max(z, SEG.pelvis * H * 0.8)];
  }
  function landTime(sp) {
    if (sp.kind !== "dunk") return sp.T1;
    if (!(sp.hangTo > 0)) return sp.T1;
    const h = SEG.pelvis * sp.H + sp.J - 0.55 - SEG.pelvis * sp.H;
    return sp.hangTo + Math.sqrt(2 * Math.max(0.05, h) / G);
  }
  function dunk(sp, s, rim, rimDip) {
    const H = sp.H, { T0 } = sp, T1 = landTime(sp), D = sp.D, pel = dunkPel(sp, s), hang = sp.hangTo > 0 && s > 0.06 && s < sp.hangTo;
    const lean = keys([[-3, 0.28], [T0 - 0.3, 0.24], [T0 - 0.08, 0.14], [T0 + 0.15, -0.12], [-0.06, -0.16], [0.04, 0.12], [0.3, 0.05], [T1, 0.05], [T1 + 0.13, 0.26], [T1 + 0.7, 0.1]], s);
    const sh = shoulder(pel, lean, H, 1);
    const plant = sp.pel0 + T0 * 4.5 - 0.03 * H;
    const feet = [0, 1].map((k) => {
      const cyc = (t) => {
        const ph = (t - (T0 - 0.36)) / 0.3 + (k ? 0.5 : 0);
        const fr = ph - Math.floor(ph);
        const half = sp.vg * 0.15 / 2;
        return { u: dunkPel(sp, t)[0] + (fr < 0.5 ? lerp(half, -half, fr * 2) : lerp(-half, half, (fr - 0.5) * 2)), z: SEG.ankle * H + (fr >= 0.5 ? Math.sin(Math.PI * (fr - 0.5) * 2) * 0.16 * H : 0), pitch: 0 };
      };
      if (s < T0 - 0.36) return cyc(s);
      if (s < T0 - 0.14) {
        const u = ramp(s, T0 - 0.36, T0 - 0.14);
        return { u: lerp(cyc(T0 - 0.36 - 1e-4).u, plant + (k ? -0.04 : 0.05) * H, u), z: SEG.ankle * H + Math.sin(Math.PI * u) * 0.12 * H, pitch: 0 };
      }
      if (s < T0) return { u: plant + (k ? -0.04 : 0.05) * H, z: SEG.ankle * H + ramp(s, T0 - 0.06, T0) * 0.07 * H, pitch: -0.9 * ramp(s, T0 - 0.06, T0) };
      if (s < T1) {
        const k2 = ramp(s, T0, T0 + 0.12), lnd = ramp(s, T1 - 0.22, T1), tuck = 1 - lnd;
        const du = (k ? -0.1 : -0.04) * H * tuck + (k ? -0.04 : 0.05) * H * lnd, dz = lerp(-LEG * 0.97, -0.37, tuck * (hang ? 0.6 : 1)) * H;
        return { u: lerp(plant + (k ? -0.04 : 0.05) * H, pel[0] + du, k2), z: Math.max(SEG.ankle * H, lerp(SEG.ankle * H + 0.07 * H, pel[1] + dz, k2)), pitch: -0.9 + lnd * 0.9 };
      }
      return { u: pel[0] + (k ? -0.06 : 0.07) * H, z: SEG.ankle * H, pitch: 0 };
    });
    const tgt = [D - 0.4, 10.65];
    let ball = null, a0, hand0, hand1;
    const relKeys = [[T0 - 0.04, 0.2, -0.14], [T0 + 0.18, 0.06, 0.38], [-0.08, -0.02, 0.44]];
    if (s < -0.08) {
      const r = keys2(relKeys, s);
      ball = [sh[0] + r[0] * H, sh[1] + r[1] * H];
    } else if (s < 0) {
      const r = keys2(relKeys, -0.08), b0 = [sh[0] + r[0] * H, sh[1] + r[1] * H], u = smooth((s + 0.08) / 0.08);
      ball = [lerp(b0[0], tgt[0], u), lerp(b0[1], tgt[1], u)];
    }
    a0 = keys([[T0 - 0.04, 1.3], [T0 + 0.18, 2.2], [-0.08, 2.6], [0, 1.2], [0.06, -0.3], [0.08, 0.3]], s);
    if (ball) {
      const n = palmNormal(a0, 1);
      hand0 = { u: ball[0] - n[0] * BALL_R * 1.02 - Math.cos(a0) * 0.45 * SEG.hand * H, z: ball[1] - n[1] * BALL_R * 1.02 - Math.sin(a0) * 0.45 * SEG.hand * H, a: a0, grip: "ball" };
    } else if (hang) hand0 = { u: D - 0.75 - 0.03, z: rim[1] - rimDip + 0.06, a: -0.2, grip: "rim" };
    else {
      const lower = ramp(s, sp.hangTo > 0 ? sp.hangTo : 0.05, T1 + 0.2);
      const p = s < 0.06 ? [lerp(tgt[0] - 0.25, D - 0.78, ramp(s, 0, 0.06)), lerp(tgt[1] - 0.2, rim[1] + 0.06, ramp(s, 0, 0.06))] : [D - 0.78, rim[1] + 0.06];
      hand0 = { u: lerp(p[0], sh[0] + 0.1 * H, lower), z: lerp(p[1], sh[1] - 0.36 * H, lower), a: lerp(0, -1.4, lower), grip: "open" };
    }
    if (sp.two && ball) {
      const n = palmNormal(a0, 1);
      hand1 = { u: ball[0] - n[0] * BALL_R * 0.9 - Math.cos(a0) * 0.45 * SEG.hand * H - 0.01 * H, z: ball[1] - n[1] * BALL_R * 0.9 - Math.sin(a0) * 0.45 * SEG.hand * H + 0.03 * H, a: a0, grip: "ball" };
    } else if (s < T0 - 0.04) hand1 = { u: (ball ? ball[0] : sh[0]) - 0.02 * H, z: (ball ? ball[1] : sh[1]) + 0.02 * H, a: 1.2, grip: "ball" };
    else {
      const up = ramp(s, T0 - 0.04, T0 + 0.12), lower = ramp(s, 0, T1 + 0.25);
      hand1 = { u: lerp(sh[0] + 0.18 * H, sh[0] + 0.04 * H, lower), z: lerp(sh[1] + lerp(0, 0.12, up) * H, sh[1] - 0.36 * H, lower), a: lerp(1, -1.4, lower), grip: "open" };
    }
    const elbow = [[sh[0] + 0.2 * H, sh[1] + 0.1 * H], [sh[0] + 0.3 * H, sh[1] - 0.1 * H]];
    if (sp.blockAt === sp.blockAt && s >= sp.blockAt) ball = null;
    return { d: { pel, lean, look: rim, feet, hands: [hand0, hand1], elbow, shorts: s > T0 && s < T1 ? 0.8 : 0 }, ball, ballAng: a0 };
  }
  function shooterAt(sp, s, rim, rimDip = 0) {
    const o = sp.kind === "jumper" ? jumper(sp, s, rim) : sp.kind === "layup" ? layup(sp, s, rim) : dunk(sp, s, rim, rimDip);
    if (sp.kind !== "dunk" && sp.blockAt === sp.blockAt && s >= sp.blockAt) o.ball = null;
    if (sp.kind === "layup" && s > 0) for (const h of o.d.hands) {
      const lim = sp.D - 0.9 - Math.max(0, Math.cos(h.a)) * SEG.hand * sp.H;
      if (h.z > 8.3 && h.u > lim) h.u = lim;
    }
    return o;
  }
  function shoulder(pel, lean, H, fd) {
    return [pel[0] + Math.sin(lean) * fd * SEG.torso * H, pel[1] + Math.cos(lean) * SEG.torso * H];
  }
  function defenderAt(df, s, look) {
    const H = df.H, fd = df.fd, { T0, T1, J } = df, a = T1 - T0, w = (s - T0) / (a || 1), inAir = J > 0 && s > T0 && s < T1;
    const vTake = (df.ground(T0) - df.ground(T0 - 0.08)) / 0.08 * 0.7;
    let u = s <= T0 || !(J > 0) ? df.ground(s) : s < T1 ? df.ground(T0) + vTake * (s - T0) : df.ground(T0) + vTake * a;
    if (df.keep) u = df.keep(s, u);
    const up = inAir ? J * 4 * w * (1 - w) : 0;
    const crouch = !(J > 0) ? 0.09 : s <= T0 ? keys([[-3, 0.09], [T0 - 0.2, 0.09], [T0 - 0.07, 0.13], [T0, -5e-3]], s) : s < T1 ? -5e-3 : keys([[T1, -5e-3], [T1 + 0.12, 0.12], [T1 + 0.6, 0.07]], s);
    const pel = [u, SEG.pelvis * H - crouch * H + up];
    const lean = J > 0 ? keys([[-3, 0.12], [T0 - 0.1, 0.14], [T0 + 0.05, -0.04], [T1, -0.02], [T1 + 0.12, 0.1], [T1 + 0.6, 0.04]], s) : 0.04;
    const sh = shoulder(pel, lean, H, fd);
    const feet = [0, 1].map((k) => {
      if (inAir) {
        const lnd = ramp(s, T1 - 0.18, T1);
        return { u: pel[0] + fd * (k ? -0.06 : 0.07) * H * (0.6 + 0.4 * lnd), z: Math.max(SEG.ankle * H, pel[1] - LEG * H * lerp(0.94, 0.97, lnd)), pitch: lerp(-1, 0, lnd) };
      }
      if (J > 0 && s >= T1) {
        const raw = df.ground(T0) + vTake * a, at = (t) => df.keep ? df.keep(t, raw) : raw, off = fd * (k ? -0.07 : 0.08) * H;
        const u0 = at(T1) + off, u1 = at(T1 + 0.7) + off;
        if (Math.abs(u1 - u0) < 0.02) return { u: u0, z: SEG.ankle * H, pitch: 0 };
        const lead = (u1 - u0) * fd > 0 ? k === 0 ? 0 : 1 : k === 0 ? 1 : 0, t0 = T1 + 0.08 + lead * 0.22, w2 = ramp(s, t0, t0 + 0.26);
        return { u: lerp(u0, u1, smooth(w2)), z: SEG.ankle * H + Math.sin(Math.PI * w2) * 0.09 * H, pitch: -0.3 * Math.sin(Math.PI * w2) };
      }
      return stepFoot(df, s, k, pel, H);
    });
    const raise = ramp(s, df.armUp, df.armUp + 0.22), lower = J > 0 ? ramp(s, T1 + 0.15, T1 + 0.6) : ramp(s, df.armUp + 0.6, df.armUp + 1);
    const after = J > 0 ? ramp(s, T1, T1 + 0.3) : 0, aim = df.aim(s), rest = [sh[0] + fd * lerp(0.1, 0.04, after) * H, sh[1] - lerp(0.24, 0.33, after) * H];
    const toA = [aim[0] - sh[0], aim[1] - sh[1]], dl = Math.hypot(toA[0], toA[1]) || 1, rch = Math.min(dl, ARM * H * 0.995 + 0);
    const reachW = [sh[0] + toA[0] / dl * rch, sh[1] + toA[1] / dl * rch];
    const k0 = raise * (1 - lower), ang = Math.atan2(toA[1], toA[0]);
    const via = [sh[0] + fd * 0.08 * H, sh[1] + 0.2 * H], k1 = Math.min(1, k0 * 2), k2 = Math.max(0, k0 * 2 - 1);
    const hp0 = k0 < 0.5 ? [lerp(rest[0], via[0], smooth(k1)), lerp(rest[1], via[1], smooth(k1))] : [lerp(via[0], reachW[0], smooth(k2)), lerp(via[1], reachW[1], smooth(k2))];
    const hand0 = { u: hp0[0], z: hp0[1], a: lerp(fd > 0 ? 0.5 : Math.PI - 0.5, ang, k0), grip: "open" };
    let hand1;
    if (df.mode === "vertical") {
      const v = ramp(s, df.armUp + 0.04, df.armUp + 0.26) * (1 - lower);
      hand1 = { u: lerp(sh[0] + fd * 0.15 * H, sh[0] + fd * 0.05 * H, v), z: lerp(sh[1] - 0.22 * H, sh[1] + 0.33 * H, v), a: lerp(fd > 0 ? 0.6 : Math.PI - 0.6, Math.PI / 2 - fd * 0.1, v), grip: "open" };
    } else {
      const b = inAir ? 1 : J > 0 && s >= T1 ? 0.8 : 0.3;
      hand1 = { u: sh[0] + fd * lerp(0.1, -0.04, b) * H, z: sh[1] - lerp(0.22, 0.26, b) * H, a: fd > 0 ? lerp(0.4, -1.2, b) : Math.PI - lerp(0.4, -1.2, b), grip: "open" };
    }
    const elbow = [[sh[0] + fd * 0.25 * H, sh[1] - 0.2 * H], [sh[0] + fd * 0.05 * H, sh[1] - 0.4 * H]];
    if (df.rimU != null) for (const h of [hand0, hand1]) {
      const lim = df.rimU - 0.9 - Math.max(0, Math.cos(h.a)) * SEG.hand * H;
      if (h.z > 8.3 && h.u > lim) h.u = lim;
    }
    return { pel, lean, look, feet, hands: [hand0, hand1], elbow, shorts: inAir ? Math.sin(Math.PI * w) * 0.7 : 0 };
  }
  function stepFoot(df, s, k, pel, H) {
    void pel;
    const t = stepTable(df, H), i = clamp(Math.round((s + 4) * 120), 0, t.n - 1);
    return { u: t.u[k][i], z: t.z[k][i], pitch: t.p[k][i] };
  }
  var STEPS = /* @__PURE__ */ new WeakMap();
  function stepTable(df, H) {
    let T = STEPS.get(df);
    if (T) return T;
    const fd = df.fd, dt = 1 / 120, n = Math.round(10 / dt) + 1, base = [fd * 0.1 * H, fd * -0.09 * H], gather = df.J > 0 ? df.T0 - 0.22 : 1e9;
    const U = [new Array(n), new Array(n)], Z = [new Array(n), new Array(n)], Pp = [new Array(n), new Array(n)];
    const plant = [df.ground(-4) + base[0], df.ground(-4) + base[1]];
    let step = null;
    for (let i = 0; i < n; i++) {
      const s = -4 + i * dt, pu = df.ground(s), v = (df.ground(s + 0.05) - df.ground(s - 0.05)) / 0.1;
      const want = (k, ahead) => s + ahead > gather ? df.ground(Math.min(df.T0, s + ahead)) + base[k] * 0.55 : df.ground(s + ahead) + base[k] + v * ahead * 0.5;
      if (step && s >= step.t0 + step.dur) {
        plant[step.k] = step.to;
        step = null;
      }
      if (!step) {
        const err = [0, 1].map((k2) => Math.abs(plant[k2] - want(k2, 0)));
        const k = err[0] >= err[1] ? 0 : 1;
        if (err[k] > (s > gather ? 0.05 : 0.17) * H) {
          const dur = clamp(0.3 - Math.abs(v) * 0.012, 0.15, 0.3);
          step = { k, from: plant[k], to: want(k, dur), t0: s, dur };
        }
      }
      for (let k = 0; k < 2; k++) {
        if (step && step.k === k) {
          const w = (s - step.t0) / step.dur, lift = clamp(0.05 + Math.abs(step.to - step.from) / H * 0.25, 0.05, 0.14) * H;
          U[k][i] = lerp(step.from, step.to, smooth(w));
          Z[k][i] = SEG.ankle * H + Math.sin(Math.PI * w) * lift;
          Pp[k][i] = -0.3 * Math.sin(Math.PI * w);
        } else {
          U[k][i] = plant[k];
          Z[k][i] = SEG.ankle * H;
          Pp[k][i] = 0;
        }
      }
      void pu;
    }
    T = { n, u: U, z: Z, p: Pp };
    STEPS.set(df, T);
    return T;
  }

  // src/court/replay/plan.ts
  var HZ = 480;
  var NET = { strings: 16, nodes: 7, len: 1.45, bottomR: 0.43, hz: 240 };
  function plan(inp) {
    const f = inp.flight, sh = f.shot, notes = [];
    const ox = f.fx, oy = f.fy, D0 = hyp(f.tx - ox, f.ty - oy), ex = (f.tx - ox) / (D0 || 1), ey = (f.ty - oy) / (D0 || 1);
    const D = Math.max(D0, 1.2);
    const toU = (x, y) => (x - ox) * ex + (y - oy) * ey, toV = (x, y) => -(x - ox) * ey + (y - oy) * ex;
    const kind = sh.label === "dunk" ? "dunk" : sh.type === "rim" ? "layup" : "jumper";
    const H = inp.shooter.hgt / 12, blocked = sh.result === "blocked";
    const T = inp.tracks.shooter, at = (tr, t) => {
      let best = tr[0];
      for (const r of tr) if (Math.abs(r[0] - t) < Math.abs(best[0] - t)) best = r;
      return best;
    };
    const a0 = at(T, f.t0 - 0.45), a1 = at(T, f.t0 - 0.15), vg = Math.abs(toU(a1[1], a1[2]) - toU(a0[1], a0[2])) / Math.max(0.1, a1[0] - a0[0]);
    let sp;
    if (kind === "dunk") {
      sp = dunkSpec(H, D, Math.max(vg, 10));
      sp.pel0 = D - 0.4 - 0.105 * H;
      if (sp.pel0 > D - 1) sp.pel0 = D - 1;
    } else if (kind === "layup") {
      sp = layupSpec(H, D, Math.max(vg, 9));
      const b = shooterAt(sp, -1e-4, [D, RIM_Z]).ball;
      if (b && b[0] > D - 1.8) {
        sp.pel0 = D - 1.8 - b[0];
        notes.push("layup released " + (-sp.pel0).toFixed(2) + " ft further out to clear the front of the rim");
      }
    } else sp = jumperSpec(H, D, sh.contestBy >= 0 && sh.openFt < 5, sh.type === "three");
    if (blocked) sp.hangTo = 0;
    const rim = [D, RIM_Z];
    const dWho = inp.contest, dTr = inp.tracks.contest;
    let df = null, dv = 0;
    if (dWho && dTr && dTr.length) {
      const r0 = at(dTr, f.t0), vRaw = toV(r0[1], r0[2]), mirror = vRaw < 0 ? -1 : 1;
      dv = Math.abs(vRaw);
      const Hd = dWho.hgt / 12;
      const pts = dTr.map((r) => [r[0] - f.t0, toU(r[1], r[2])]);
      const g0 = (s) => {
        const k = Math.max(0, Math.min(pts.length - 1, Math.round((s - pts[0][0]) * 30)));
        const i = Math.floor((s - pts[0][0]) * 30), u = (s - pts[0][0]) * 30 - i;
        const A = pts[clamp(i, 0, pts.length - 1)], B = pts[clamp(i + 1, 0, pts.length - 1)];
        void k;
        return lerp(A[1], B[1], clamp(u, 0, 1));
      };
      const uRel = g0(0), fd = uRel > 0.3 ? -1 : uRel < -0.3 ? 1 : -1;
      const close = Math.abs(hyp(uRel, dv));
      const mode = kind !== "jumper" ? "vertical" : close < 5.2 || blocked ? "jump" : "hand";
      let J = mode === "hand" ? 0 : mode === "vertical" ? clamp(1.5 + (7.2 - Hd) * 0.3, 1.3, 2.3) : clamp(1.2 + (7 - Hd) * 0.3, 1, 1.8);
      let T0d = mode === "vertical" ? sp.T0 + 0.06 : -0.12;
      const minGap = (fd < 0 ? 2.8 : 1.9) + (dv < 1.4 ? 0.3 : 0);
      const shU = (s) => shooterAt(sp, s, rim).d.pel[0];
      let maxSu = -1e9;
      for (let s = -1.2; s < sp.T1 + 0.8; s += 0.05) maxSu = Math.max(maxSu, shU(s));
      const side = fd < 0 && D - 0.3 - maxSu < minGap;
      if (side) {
        dv = Math.max(dv, 2.4);
        notes.push("defender contests from the side (no room under the rim)");
      }
      const keep = (s, u) => {
        const su = shU(s);
        if (side) {
          const off = df && df.J > 0 ? ramp(s, df.T1 + 0.05, df.T1 + 0.55) : 0;
          return Math.max(Math.min(u, D - 0.5 + 2 * off), su + 0.3 + 2.3 * off);
        }
        if (fd < 0) {
          u = Math.max(u, su + minGap);
          if (u > D - 1.3 && su + minGap < D - 1.3) u = D - 1.3;
        } else u = Math.min(u, su - minGap);
        return u;
      };
      const ground = (s) => keep(s, g0(Math.min(s, 0.9)));
      if (dv < 0.9) {
        notes.push("defender moved " + (0.9 - dv).toFixed(2) + " ft off the shot line for depth");
        dv = 0.9;
      }
      void mirror;
      df = { H: Hd, fd, mode, T0: T0d, T1: T0d + (J > 0 ? airTime(J) : 0), J, ground, keep, rimU: D, aim: () => [0, 0], armUp: mode === "vertical" ? sp.T0 : -0.32 };
    }
    const ball = [], contacts = [];
    const sStart = kind === "jumper" ? -0.85 : sp.T0 - 0.5;
    const held = (s) => shooterAt(sp, s, rim).ball;
    let rel = held(-1e-4) || [D - 0.4, 10.65];
    const relS = 0;
    const relPrev = held(-1 / 60) || rel;
    const vHand = [(rel[0] - relPrev[0]) * 60, (rel[1] - relPrev[1]) * 60];
    void vHand;
    const spin0 = 2.4 * 2 * Math.PI;
    let sim = null, chosenAim = 0, start = null;
    let blockAt = NaN, blockPt = [0, 0];
    if (blocked) {
      blockAt = kind === "dunk" ? -0.06 : -0.03;
      sp.blockAt = blockAt;
      const p = kind === "dunk" ? held(blockAt) || rel : flightPoint(rel, D, aimApex(kind, rel[1], D, sh.type), 0, blockAt);
      blockPt = [p[0], p[1]];
      const dir = df ? -df.fd : 1, hsh = hash01(inp.seed, f.id);
      start = { s: blockAt, u: p[0], z: p[1], vu: -dir * (9 + 4 * hsh), vz: 2.5 + 3 * hsh, vv: (hsh - 0.5) * 6, w: -dir * 30 };
      sim = simulate(start, D, () => 0, false, "block", sp.blockAt + 3.5);
      contacts.push({ s: blockAt, kind: "block", speed: 12, u: p[0] });
    } else {
      const desired = sh.result, cands = [];
      const list = [];
      if (desired === "airball") for (let a = -1.5; a >= -3.6; a -= 0.05) list.push(a);
      else for (let a = 0; a <= 1.35; a += 0.02) {
        list.push(a);
        if (a) list.push(-a);
      }
      const startS = kind === "dunk" ? 0 : relS;
      for (const aim of list) {
        const s0 = kind === "dunk" ? dunkStart(rel, D) : launch(rel, D + aim, aimApex(kind, rel[1], D, sh.type), startS, spin0);
        const r = simulate(s0, D, () => 0, kind === "dunk", desired, s0.s + 4.5);
        if (kind === "dunk" ? r.inn === sh.make && r.clean : fits(r, desired)) {
          cands.push({ aim, sim: r, st: s0 });
          if (desired === "swish" || kind === "dunk" || cands.length >= 6) break;
        }
        if (kind === "dunk") break;
      }
      if (!cands.length) {
        notes.push("no aim gave " + desired + "; used nearest outcome");
        for (const strict of [true, false]) {
          for (const aim of list) {
            const s0 = kind === "dunk" ? dunkStart(rel, D) : launch(rel, D + aim, aimApex(kind, rel[1], D, sh.type), startS, spin0);
            const r = simulate(s0, D, () => 0, kind === "dunk", desired, s0.s + 4.5);
            if (r.inn === sh.make && (!strict || r.clean && r.contacts.filter((c) => c.kind !== "floor").length <= 4)) {
              cands.push({ aim, sim: r, st: s0 });
              break;
            }
          }
          if (cands.length) break;
        }
      }
      if (desired === "rim-in") cands.sort((a, b) => (a.sim.first === "board" ? 1 : 0) - (b.sim.first === "board" ? 1 : 0));
      const pick = cands.length ? cands[Math.floor(hash01(inp.seed, f.id * 7 + 3) * Math.min(cands.length, desired === "swish" ? 1 : 4))] : null;
      if (pick) {
        sim = pick.sim;
        chosenAim = pick.aim;
        start = pick.st;
      }
      if (!sim) {
        for (const a of sh.make ? [0] : [-0.62, -0.7, 0.62, -0.8, 0.7]) {
          start = launch(rel, D + a, aimApex(kind, rel[1], D, sh.type), startS, spin0);
          sim = simulate(start, D, () => 0, false, desired, 4.5);
          if (sim.inn === sh.make) break;
        }
        notes.push("fallback flight");
      }
    }
    void chosenAim;
    const sRelease = blocked ? blockAt : 0;
    if (df) {
      const D_ = df, ballAt2 = (s) => s < sRelease ? held(s) || rel : sampleAt(sim, s);
      if (blocked) {
        const H2 = D_.H, standReach = (SEG.pelvis + SEG.torso) * H2 + 0.35 * H2 + 0.03 * H2;
        D_.J = clamp(blockPt[1] - standReach + 0.25, 0.9, 3.2);
        const a = airTime(D_.J);
        D_.T0 = blockAt - a * 0.45;
        D_.T1 = D_.T0 + a;
        D_.armUp = D_.T0 - 0.2;
        D_.mode = "jump";
        const off = -D_.fd * 0;
        D_.aim = () => [blockPt[0] + off - D_.fd * BALL_R * 0.6, blockPt[1] + 0.05];
        const reachU = blockPt[0] - D_.fd * 0.25 * H2, g1 = D_.ground;
        D_.ground = (s) => D_.keep(s, s < D_.T0 - 0.5 ? g1(s) : lerp(g1(s), reachU, ramp(s, D_.T0 - 0.5, D_.T0)));
      } else {
        let off = [0, 0];
        const base = (s) => {
          const b = ballAt2(clamp(s, -0.15, 0.3));
          return [b[0] - D_.fd * 0 + off[0], b[1] + off[1]];
        };
        D_.aim = (s) => {
          const b = base(Math.min(s + 0.25, 0.25));
          return [b[0] - -D_.fd * 1, b[1] + 0.2];
        };
        for (let it = 0; it < 24; it++) {
          let worst = 1e9, ws = 0, wv = [0, 0];
          for (let s = Math.max(sStart, D_.armUp); s < Math.min(sim.s1, D_.T1 + 0.6); s += 1 / 120) {
            const b = ballAt2(s), j = solve(defenderAt(D_, s, b), D_.H, D_.fd), hd = j.arms[0].c, tp = j.tips[0];
            for (const q of [hd, tp, [(hd[0] + tp[0]) / 2, (hd[1] + tp[1]) / 2]]) {
              const d = hyp(q[0] - b[0], q[1] - b[1]);
              if (d < worst) {
                worst = d;
                ws = s;
                wv = [q[0] - b[0], q[1] - b[1]];
              }
              if (dv < 1.4) {
                const sj = solve(shooterAt(sp, s, rim).d, H, 1), hh = [sj.head[0], sj.head[1]], dh = hyp(q[0] - hh[0], q[1] - hh[1]) - (0.065 * H + 0.45) + BALL_R + 0.32;
                if (dh < worst) {
                  worst = dh;
                  ws = s;
                  wv = [q[0] - hh[0], Math.abs(q[1] - hh[1]) + 0.3];
                }
              }
            }
          }
          const need = BALL_R + 0.32;
          if (worst >= need) break;
          const l = hyp(wv[0], wv[1]) || 1, push = need - worst + 0.05;
          void ws;
          off = [off[0] + wv[0] / l * push, off[1] + wv[1] / l * push];
          if (it === 23) notes.push("contest hand clearance " + worst.toFixed(2) + " ft");
        }
      }
    }
    {
      const from = blocked ? blockAt + 0.12 : kind === "dunk" ? 0.12 : Math.max(sim.rimAt, 0) + 0.04;
      const bodies = (s) => {
        const out = [], b = sampleAt(sim0, s);
        const add = (j, v) => {
          const H2 = j.H, mid = [(j.pel[0] + j.sh[0]) / 2, (j.pel[1] + j.sh[1]) / 2];
          out.push({ u: j.head[0], z: j.head[1], r: 0.08 * H2, v }, { u: mid[0], z: mid[1], r: 0.12 * H2, v }, { u: j.sh[0], z: j.sh[1], r: 0.08 * H2, v }, { u: j.pel[0], z: j.pel[1], r: 0.1 * H2, v });
          for (const a of j.arms) out.push({ u: a.c[0], z: a.c[1], r: 0.045 * H2, v }, { u: (a.b[0] + a.c[0]) / 2, z: (a.b[1] + a.c[1]) / 2, r: 0.04 * H2, v });
          for (const l of j.legs) out.push({ u: l.b[0], z: l.b[1], r: 0.06 * H2, v });
        };
        add(solve(shooterAt(sp, s, rim).d, H, 1), 0);
        if (df) add(solve(defenderAt(df, s, b), df.H, df.fd), dv);
        return out;
      };
      const sim0 = sim, again = simulate(start, D, () => 0, kind === "dunk", blocked ? "block" : sh.result, sim.s1, { from, at: bodies });
      if (again.inn === sim.inn) sim = again;
      else notes.push("a body bounce would have changed the result; kept the clean path");
    }
    contacts.push(...sim.contacts);
    for (let s = sStart; s <= sim.s1 + 1e-9; s += 1 / HZ) {
      if (s < sRelease) {
        const o = shooterAt(sp, s, rim);
        const b = o.ball || rel;
        ball.push({ s, u: b[0], v: 0, z: b[1], a: o.ballAng, held: true });
      } else {
        const p = sampleFull(sim, s);
        ball.push({ s, u: p[0], v: p[1], z: p[2], a: p[3], held: false });
      }
    }
    const sRim = sim.rimAt > -1e8 ? sim.rimAt : blocked ? blockAt + 0.4 : sim.s1 - 1;
    const sLand = landTime(sp);
    const rimDip = (s) => kind === "dunk" && !blocked ? s < 0.06 ? 0 : s < sp.hangTo ? 0.14 * ramp(s, 0.06, 0.12) : 0.14 * Math.exp(-(s - sp.hangTo) * 9) * Math.cos((s - sp.hangTo) * 38) : 0;
    const s1 = blocked ? Math.max(blockAt + 0.9, sLand + 0.35) : Math.max(sRim + 1.3, sLand + 0.6);
    const netT0 = Math.min(sRim, sRelease + 0.3) - 0.35, net = simulateNet(ball, contacts, D, rimDip, netT0, s1);
    if (df && dv < 1.4) {
      const j1 = solve(shooterAt(sp, 0, rim).d, H, 1), j2 = solve(defenderAt(df, 0, rim), df.H, df.fd);
      if (Math.abs(j1.pel[0] - j2.pel[0]) < 1.3) notes.push("bodies close in line: " + Math.abs(j1.pel[0] - j2.pel[0]).toFixed(2) + " ft");
    }
    void LEG;
    const rimC = sim.contacts.filter((c) => c.kind === "front" || c.kind === "back" || c.kind === "board"), firstC = rimC[0];
    const shown = blocked ? "blocked" : sim.inn ? rimC.length ? "rim-in" : "swish" : !firstC ? "airball" : sh.result === "side-rim" ? "side-rim" : firstC.kind === "front" ? "front-rim" : "back-rim";
    if (shown !== sh.result && kind !== "dunk") notes.push("shows " + shown + " for the engine's " + sh.result);
    return { input: inp, kind, result: sh.result, shown, make: sh.make, blocked, D, sp, df, dv, s0: sStart, s1, sRim, sLand, ball, contacts, rimDip, net: net.data, netT0, netN: net.n, notes };
  }
  function aimApex(kind, z0, D, type) {
    if (kind === "layup") return Math.max(z0 + 0.6, RIM_Z + 1.15 + D * 0.05);
    const want = RIM_Z + 1.6 + D * 0.18 + (type === "three" ? 0.3 : 0);
    return Math.max(want, z0 + 0.5);
  }
  function launch(rel, tu, apex, s, spin) {
    const vz = Math.sqrt(2 * G * Math.max(0.05, apex - rel[1])), tUp = vz / G, tDn = Math.sqrt(2 * Math.max(0.01, apex - RIM_Z - 0) / G), Tt = tUp + tDn;
    return { s, u: rel[0], z: rel[1], vu: (tu - rel[0]) / Tt, vz, vv: 0, w: spin };
  }
  function dunkStart(rel, D) {
    void rel;
    return { s: 0, u: D - 0.4, z: 10.65, vu: 3.2, vz: -11, vv: 0, w: -8 };
  }
  function flightPoint(rel, D, apex, s0, s) {
    const st = launch(rel, D, apex, s0, 0), t = s - s0;
    return [st.u + st.vu * t, st.z + st.vz * t - 0.5 * G * t * t];
  }
  function simulate(st, D, dip, dunk2, desired, sEnd, bod) {
    const dt = 1 / HZ, S = [], U = [], V = [], Z = [], A = [], contacts = [];
    let { s, u, z, vu, vz, vv, w } = st, v = 0, ang = 0, first = "", inn = false, rimAt = -1e9, clean = true, inNet = false, sideKick = desired === "side-rim";
    const irons = [[D - RIM_R, RIM_Z, "front"], [D + RIM_R, RIM_Z, "back"]], TUBE = 0.03;
    let lastHit = -1;
    while (s <= sEnd) {
      S.push(s);
      U.push(u);
      V.push(v);
      Z.push(z);
      A.push(ang);
      vz -= G * dt;
      u += vu * dt;
      z += vz * dt;
      v += vv * dt;
      ang += w * dt;
      if (rimAt < -1e8 && vz < 0 && z <= RIM_Z + BALL_R + 0.05 && Math.abs(u - D) < RIM_R + BALL_R + 0.3) rimAt = s;
      if (Math.abs(v) < RIM_R) for (const [iu, iz, nm] of irons) {
        const izz = iz - (nm === "front" ? dip(s) : 0), dx = u - iu, dz = z - izz, d = hyp(dx, dz), r = BALL_R + TUBE;
        if (d < r) {
          const nx = dx / d, nz = dz / d, vn = vu * nx + vz * nz;
          if (vn < 0) {
            const e = 0.55, tu = -nz, tz = nx, vt = vu * tu + vz * tz;
            vu = -e * vn * nx + vt * 0.82 * tu;
            vz = -e * vn * nz + vt * 0.82 * tz;
            w = w * -0.35 + vt / BALL_R * 0.3;
            if (s - lastHit > 0.03) {
              contacts.push({ s, kind: nm, speed: -vn, u });
              if (!first) first = nm;
              lastHit = s;
              if (sideKick) {
                vv = 3.2;
                sideKick = false;
              }
            }
          }
          u = iu + nx * r;
          z = izz + nz * r;
          if (Math.abs(vu) < 1.2 && nz > 0.6) vu += (u >= iu ? 1 : -1) * 6 * dt * 60 * 0.05;
        }
      }
      if (bod && s >= bod.from && Math.round(s * HZ) % 2 === 0) for (const c of bod.at(s)) {
        if (Math.abs(v - c.v) > 0.75) continue;
        const dx = u - c.u, dz = z - c.z, d = hyp(dx, dz), r = BALL_R + c.r;
        if (d < r && d > 1e-6) {
          const nx = dx / d, nz = dz / d, vn = vu * nx + vz * nz;
          if (vn < 0) {
            vu -= 1.5 * vn * nx;
            vz -= 1.5 * vn * nz;
            vv += v >= c.v ? 0.6 : -0.6;
            contacts.push({ s, kind: "body", speed: -vn, u });
          }
          u = c.u + nx * r;
          z = c.z + nz * r;
        }
      }
      if (u + BALL_R > D + BOARD_GAP && z > 9 && z < 12.5 && vu > 0 && Math.abs(v) < 3) {
        vu = -0.6 * vu;
        u = D + BOARD_GAP - BALL_R;
        contacts.push({ s, kind: "board", speed: Math.abs(vu), u });
        if (!first) first = "board";
        w *= -0.5;
      }
      if (!inNet && vz < 0 && z < RIM_Z && z > RIM_Z - 0.6 && Math.abs(u - D) < RIM_R - BALL_R * 0.55 && Math.abs(v) < 0.5) {
        inNet = true;
        inn = true;
      }
      if (inNet) {
        if (z > RIM_Z - NET.len - BALL_R * 0.2) {
          const k = Math.exp(-16 * dt);
          vu = vu * k + (D - u) * 30 * dt;
          vv *= k;
          if (vz < -9) vz += (-9 - vz) * (1 - Math.exp(-10 * dt));
          u = clamp(u, D - 0.45, D + 0.45);
          w *= 0.97;
        } else inNet = false;
      } else if (!inn && z < RIM_Z - 0.2 && z > RIM_Z - NET.len - 0.15 && Math.abs(u - D) < RIM_R + BALL_R * 0.4 && Math.abs(v) < 1) clean = false;
      if (z < BALL_R) {
        z = BALL_R;
        if (vz < 0) {
          if (-vz > 1.5) contacts.push({ s, kind: "floor", speed: -vz, u });
          vz = -vz > 1.5 ? -0.72 * vz : 0;
          vu *= 0.82;
          vv *= 0.8;
          w = -vu / BALL_R;
        }
      }
      s += dt;
    }
    void dunk2;
    return { s0: st.s, s1: s - dt, S, U, V, Z, A, contacts, first: first || "none", inn, touchedNetOut: !clean, rimAt, clean };
  }
  function fits(r, want) {
    if (!r.clean || r.contacts.filter((c) => c.kind !== "floor").length > 4) return false;
    const rimHits = r.contacts.filter((c) => c.kind === "front" || c.kind === "back" || c.kind === "board");
    switch (want) {
      case "swish":
        return r.inn && rimHits.length === 0;
      case "rim-in":
        return r.inn && rimHits.length >= 1 && rimHits.length <= 3;
      case "front-rim":
        return !r.inn && r.first === "front";
      case "back-rim":
        return !r.inn && (r.first === "back" || r.first === "board");
      case "side-rim":
        return !r.inn && rimHits.length >= 1;
      case "airball":
        return !r.inn && rimHits.length === 0;
      default:
        return r.inn;
    }
  }
  function sampleAt(r, s) {
    const k = clamp(Math.round((s - r.s0) * HZ), 0, r.S.length - 1);
    return [r.U[k], r.Z[k]];
  }
  function sampleFull(r, s) {
    const k = clamp(Math.round((s - r.s0) * HZ), 0, r.S.length - 1);
    return [r.U[k], r.V[k], r.Z[k], r.A[k]];
  }
  function simulateNet(ball, contacts, D, dip, t0, t1) {
    const S = NET.strings, N = NET.nodes, n = S * N, P = new Float32Array(n * 3), Q = new Float32Array(n * 3), rest = [];
    for (let k = 0; k < S; k++) for (let j = 0; j < N; j++) {
      const th = k / S * Math.PI * 2 + j % 2 * Math.PI / S, r = lerp(RIM_R, NET.bottomR, j / (N - 1)), z = RIM_Z - NET.len * j / (N - 1);
      const p = [D + Math.cos(th) * r, Math.sin(th) * r, z];
      rest.push(p);
      const o = (k * N + j) * 3;
      P[o] = Q[o] = p[0];
      P[o + 1] = Q[o + 1] = p[1];
      P[o + 2] = Q[o + 2] = p[2];
    }
    const links = [];
    const id = (k, j) => (k % S + S) % S * N + j, dist = (a, b) => hyp(rest[a][0] - rest[b][0], rest[a][1] - rest[b][1], rest[a][2] - rest[b][2]);
    for (let k = 0; k < S; k++) for (let j = 0; j < N - 1; j++) {
      const a = id(k, j);
      for (const b of [id(k, j + 1), id(k + (j % 2 ? 1 : -1), j + 1)]) links.push([a, b, dist(a, b)]);
    }
    const dt = 1 / NET.hz, steps = Math.ceil((t1 - t0) * NET.hz) + 1, out = new Float32Array(steps * n * 3);
    const bAt = (s) => {
      const k = clamp(Math.round((s - ball[0].s) * HZ), 0, ball.length - 1);
      return ball[k];
    };
    let ci = 0;
    for (let st = 0; st < steps; st++) {
      const s = t0 + st * dt;
      for (let k = 0; k < S; k++) {
        const o = id(k, 0) * 3, th = k / S * Math.PI * 2;
        P[o] = D + Math.cos(th) * RIM_R;
        P[o + 1] = Math.sin(th) * RIM_R;
        P[o + 2] = RIM_Z - dip(s) * Math.max(0, -Math.cos(th));
      }
      while (ci < contacts.length && contacts[ci].s <= s) {
        const c = contacts[ci++];
        if (c.kind === "front" || c.kind === "back") {
          const side = c.kind === "front" ? Math.PI : 0;
          for (let k = 0; k < S; k++) {
            const near = Math.max(0, Math.cos(k / S * Math.PI * 2 - side));
            for (let j = 1; j < N; j++) {
              const o = id(k, j) * 3;
              Q[o + 2] += near * c.speed * 6e-3 * (j / N);
              Q[o] -= near * c.speed * 4e-3 * Math.cos(side);
            }
          }
        }
      }
      for (let k = 0; k < S; k++) for (let j = 1; j < N; j++) {
        const o = id(k, j) * 3;
        for (let c = 0; c < 3; c++) {
          const x = P[o + c], vx = (x - Q[o + c]) * 0.985;
          Q[o + c] = x;
          P[o + c] = x + vx + (c === 2 ? -G * dt * dt : 0) + (rest[k * N + j][c] - x) * 0.025;
        }
      }
      const b = bAt(s);
      for (let it = 0; it < 8; it++) {
        for (const [a, c, L] of links) {
          const oa = a * 3, oc = c * 3, dx = P[oc] - P[oa], dy = P[oc + 1] - P[oa + 1], dz = P[oc + 2] - P[oa + 2], d = Math.hypot(dx, dy, dz) || 1e-6;
          if (d <= L) continue;
          const fa = a % N === 0 ? 0 : 0.5, fc = c % N === 0 ? 0 : 0.5, m = (d - L) / d, ww = fa + fc || 1;
          P[oa] += dx * m * fa / ww * 2 * 0.5;
          P[oa + 1] += dy * m * fa / ww;
          P[oa + 2] += dz * m * fa / ww;
          P[oc] -= dx * m * fc / ww;
          P[oc + 1] -= dy * m * fc / ww;
          P[oc + 2] -= dz * m * fc / ww;
        }
        for (let k = 0; k < S; k++) for (let j = 1; j < N; j++) {
          const o = id(k, j) * 3, dx = P[o] - b.u, dy = P[o + 1] - b.v, dz = P[o + 2] - b.z, d = Math.hypot(dx, dy, dz), r = BALL_R + 0.03;
          if (d < r && d > 1e-6) {
            P[o] = b.u + dx / d * r;
            P[o + 1] = b.v + dy / d * r;
            P[o + 2] = b.z + dz / d * r;
          }
        }
      }
      out.set(P, st * n * 3);
    }
    return { data: out, n: steps };
  }
  function netNode(p, s, k, j) {
    const st = clamp(Math.round((s - p.netT0) * NET.hz), 0, p.netN - 1), o = (st * NET.strings * NET.nodes + k * NET.nodes + j) * 3;
    return [p.net[o], p.net[o + 1], p.net[o + 2]];
  }
  function ballAt(p, s) {
    const k = clamp(Math.round((s - p.s0) * HZ), 0, p.ball.length - 1);
    return p.ball[k];
  }

  // src/court/replay/draw.ts
  var PITCH = 0.2;
  var DEPTH = 26;
  function proj(c, u, v, z) {
    const f = DEPTH / (DEPTH + v), k = c.k * f;
    return [c.W / 2 + (u - c.cu) * k, c.H * 0.56 - (z + v * PITCH - c.cz) * k, k];
  }
  var KITS = {
    mine: { jersey: "#f3eee3", jerseyD: "#c4baa6", trim: "#ff7a1a", shorts: "#ece6d9", shortsD: "#b9b09e", num: "#ff7a1a", sock: "#f7f5f0", shoe: "#f2f2f2", sole: "#ff7a1a", skin: "#9b7157", skinD: "#6b4b39", skinL: "#bd9073", hair: "#17110d" },
    theirs: { jersey: "#2e48b0", jerseyD: "#1b2c72", trim: "#a9c2ff", shorts: "#27409f", shortsD: "#172665", num: "#ffffff", sock: "#16204f", shoe: "#1a1f33", sole: "#a9c2ff", skin: "#9b7157", skinD: "#6b4b39", skinL: "#bd9073", hair: "#17110d" }
  };
  var INK = "#06070b";
  function dim(hex, f) {
    const n = parseInt(hex.slice(1), 16), r = Math.min(255, Math.round((n >> 16 & 255) * f)), g = Math.min(255, Math.round((n >> 8 & 255) * f)), b = Math.min(255, Math.round((n & 255) * f));
    return "#" + (1 << 24 | r << 16 | g << 8 | b).toString(16).slice(1);
  }
  function capsule(g, A, B, ra, rb, base, dark, light, ink) {
    const dx = B[0] - A[0], dy = B[1] - A[1], th = Math.atan2(dy, dx);
    g.beginPath();
    g.arc(B[0], B[1], rb, th - Math.PI / 2, th + Math.PI / 2);
    g.arc(A[0], A[1], ra, th + Math.PI / 2, th + Math.PI * 1.5);
    g.closePath();
    if (ink > 0) {
      g.lineWidth = ink;
      g.strokeStyle = INK;
      g.lineJoin = "round";
      g.stroke();
    }
    let nx = -Math.sin(th), ny = Math.cos(th);
    if (ny > 0) {
      nx = -nx;
      ny = -ny;
    }
    const r = Math.max(ra, rb), mx = (A[0] + B[0]) / 2, my = (A[1] + B[1]) / 2;
    const gr = g.createLinearGradient(mx + nx * r, my + ny * r, mx - nx * r, my - ny * r);
    gr.addColorStop(0, light);
    gr.addColorStop(0.35, base);
    gr.addColorStop(1, dark);
    g.fillStyle = gr;
    g.fill();
  }
  function poly(g, pts, fill, ink) {
    g.beginPath();
    pts.forEach((p, i) => i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]));
    g.closePath();
    if (ink > 0) {
      g.lineWidth = ink;
      g.strokeStyle = INK;
      g.lineJoin = "round";
      g.stroke();
    }
    g.fillStyle = fill;
    g.fill();
  }
  function blob(g, pts, fill, ink) {
    const n = pts.length;
    g.beginPath();
    const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    let m = mid(pts[n - 1], pts[0]);
    g.moveTo(m[0], m[1]);
    for (let i = 0; i < n; i++) {
      const p = pts[i], q = pts[(i + 1) % n];
      m = mid(p, q);
      g.quadraticCurveTo(p[0], p[1], m[0], m[1]);
    }
    g.closePath();
    if (ink > 0) {
      g.lineWidth = ink;
      g.strokeStyle = INK;
      g.lineJoin = "round";
      g.stroke();
    }
    g.fillStyle = fill;
    g.fill();
  }
  function bodyItems(c, j, v, kit, name, num, items) {
    const H = j.H, fd = j.fd, P = (p, dv = 0) => proj(c, p[0], v + dv, p[1]);
    const k = proj(c, j.pel[0], v, j.pel[1])[2], ink = Math.max(1, 0.018 * k), px = (ft) => ft * k;
    const hairStyle = Math.floor(hash01(name.length * 131 + name.charCodeAt(0), name.charCodeAt(name.length - 1)) * 5);
    const lean = j.lean * fd, rot = (x, y) => [j.pel[0] + fd * (x * Math.cos(j.lean)) + y * Math.sin(lean), j.pel[1] + y * Math.cos(j.lean) - x * Math.sin(j.lean) * 0];
    void rot;
    for (let side = 1; side >= 0; side--) {
      const dv = side ? 0.22 : -0.22, f = side ? 0.74 : 1, L = j.legs[side], A = j.arms[side], foot = j.feet[side];
      const skin = dim(kit.skin, f), skinD = dim(kit.skinD, f), skinL = dim(kit.skinL, f);
      items.push({ v: v + dv + 0.01, draw: (g) => {
        const hp = P(L.a, dv), kn = P(L.b, dv), an = P(L.c, dv);
        capsule(g, [kn[0], kn[1]], [an[0], an[1]], px(0.041 * H), px(0.025 * H), skin, skinD, skinL, ink);
        const cx = kn[0] + (an[0] - kn[0]) * 0.32 - fd * px(0.012 * H), cy = kn[1] + (an[1] - kn[1]) * 0.32;
        capsule(g, [kn[0] - fd * px(6e-3 * H), kn[1]], [cx, cy + px(0.05 * H) * 0.6], px(0.044 * H), px(0.036 * H), skin, skinD, skinL, 0);
        capsule(g, [hp[0] + (kn[0] - hp[0]) * 0.3, hp[1] + (kn[1] - hp[1]) * 0.3], [kn[0], kn[1]], px(0.056 * H), px(0.043 * H), skin, skinD, skinL, ink);
        const s0 = [an[0] + (kn[0] - an[0]) * 0.3, an[1] + (kn[1] - an[1]) * 0.3];
        capsule(g, s0, [an[0], an[1]], px(0.03 * H), px(0.027 * H), dim(kit.sock, f), dim(kit.sock, f * 0.75), dim(kit.sock, f * 1.1), ink * 0.8);
        shoe(g, c, foot.u, v + dv, foot.z, foot.pitch, fd, H, kit, f, ink);
        const hem = [hp[0] + (kn[0] - hp[0]) * 0.56, hp[1] + (kn[1] - hp[1]) * 0.56];
        {
          const dx = hem[0] - hp[0], dy = hem[1] - hp[1], l = Math.hypot(dx, dy) || 1, nx = -dy / l, ny = dx / l, r0 = px(0.085 * H), r1 = px((0.064 + 0.016 * j.shorts) * H), up = px(0.075 * H);
          const pts = [[hp[0] + nx * r0 - dx / l * up, hp[1] + ny * r0 - dy / l * up], [hem[0] + nx * r1, hem[1] + ny * r1], [hem[0] - nx * r1, hem[1] - ny * r1], [hp[0] - nx * r0 - dx / l * up, hp[1] - ny * r0 - dy / l * up]];
          let lx = -ny, ly = nx;
          void lx;
          void ly;
          const gr = g.createLinearGradient(hp[0] + nx * r0, hp[1] + ny * r0, hp[0] - nx * r0, hp[1] - ny * r0);
          const lit = ny < 0;
          gr.addColorStop(0, lit ? dim(kit.shorts, f * 1.08) : dim(kit.shortsD, f));
          gr.addColorStop(0.5, dim(kit.shorts, f));
          gr.addColorStop(1, lit ? dim(kit.shortsD, f) : dim(kit.shorts, f * 1.08));
          const mid = (a, b, o) => [(a[0] + b[0]) / 2 + nx * o, (a[1] + b[1]) / 2 + ny * o];
          const sm = [pts[0], mid(pts[0], pts[1], r0 * 0.12), pts[1], mid(pts[1], pts[2], 0), pts[2], mid(pts[2], pts[3], -r0 * 0.12), pts[3], mid(pts[3], pts[0], 0)];
          blob(g, sm, gr, ink);
        }
        g.strokeStyle = dim(kit.trim, f);
        g.lineWidth = px(0.012 * H);
        g.beginPath();
        g.moveTo(hp[0], hp[1] - px(0.02 * H));
        g.lineTo(hem[0], hem[1]);
        g.stroke();
        if (!side && num != null) {
          const mx = hp[0] + (hem[0] - hp[0]) * 0.55, my = hp[1] + (hem[1] - hp[1]) * 0.55, ang = Math.atan2(hem[1] - hp[1], hem[0] - hp[0]) - Math.PI / 2;
          g.save();
          g.translate(mx, my);
          g.rotate(ang * 0.6);
          g.fillStyle = kit.num;
          g.font = `800 ${Math.max(7, px(0.05 * H))}px system-ui, sans-serif`;
          g.textAlign = "center";
          g.textBaseline = "middle";
          g.fillText(String(num), fd * px(0.012 * H), 0);
          g.restore();
        }
      } });
      const armV = side ? 0.26 : -0.26;
      items.push({ v: v + armV, draw: (g) => {
        const s0 = P(A.a, armV), el = P(A.b, armV), wr = P(A.c, armV), tp = P(j.tips[side], armV);
        capsule(g, [el[0], el[1]], [wr[0], wr[1]], px(0.034 * H), px(0.024 * H), skin, skinD, skinL, ink);
        capsule(g, [s0[0], s0[1]], [el[0], el[1]], px(0.045 * H), px(0.034 * H), skin, skinD, skinL, ink);
        hand(g, [wr[0], wr[1]], [tp[0], tp[1]], j.hands[side].grip, px(0.026 * H), skin, skinD, skinL, ink, fd);
        g.beginPath();
        g.arc(s0[0], s0[1], px(0.047 * H), 0, Math.PI * 2);
        g.fillStyle = skin;
        g.fill();
        if (!side) {
          g.beginPath();
          g.arc(s0[0] - fd * px(4e-3 * H), s0[1] + px(4e-3 * H), px(0.052 * H), Math.PI * 0.15, Math.PI * 0.85, false);
          g.strokeStyle = kit.trim;
          g.lineWidth = px(0.012 * H);
          g.stroke();
        }
      } });
    }
    items.push({ v, draw: (g) => {
      const T = (x, y) => {
        const u = j.pel[0] + fd * (x * Math.cos(j.lean) * H) + Math.sin(j.lean) * fd * y * H, z = j.pel[1] + Math.cos(j.lean) * y * H - Math.sin(j.lean) * x * H;
        const q = proj(c, u, v, z);
        return [q[0], q[1]];
      };
      blob(g, [T(-0.085, -0.05), T(-0.09, 0.03), T(-0.03, 0.05), T(0.07, 0.045), T(0.08, -0.02), T(0.04, -0.07), T(-0.04, -0.075)], kit.shorts, ink);
      const nk = proj(c, j.neck[0], v, j.neck[1]), hd = proj(c, j.head[0], v, j.head[1]);
      capsule(g, [nk[0], nk[1]], [hd[0] - fd * px(0.01 * H), hd[1] + px(0.03 * H)], px(0.033 * H), px(0.03 * H), kit.skin, kit.skinD, kit.skinL, ink);
      const jp = [T(-0.088, 0), T(-0.08, 0.1), T(-0.096, 0.19), T(-0.086, 0.255), T(-0.05, 0.29), T(-0.015, 0.296), T(0.035, 0.28), T(0.082, 0.248), T(0.104, 0.19), T(0.09, 0.12), T(0.078, 0.05), T(0.08, -5e-3)];
      const top = T(0, 0.3), bot = T(0, 0), gr = g.createLinearGradient(top[0] - px(0.1 * H), top[1], bot[0] + px(0.1 * H), bot[1]);
      gr.addColorStop(0, dim(kit.jersey, 1.06));
      gr.addColorStop(0.55, kit.jersey);
      gr.addColorStop(1, kit.jerseyD);
      blob(g, jp, gr, ink);
      g.strokeStyle = kit.trim;
      g.lineWidth = px(0.012 * H);
      g.lineCap = "round";
      g.beginPath();
      const n0 = T(-0.03, 0.287), n1 = T(5e-3, 0.255), n2 = T(0.035, 0.272);
      g.moveTo(n0[0], n0[1]);
      g.quadraticCurveTo(n1[0], n1[1], n2[0], n2[1]);
      g.stroke();
      g.beginPath();
      const p0 = T(-5e-3, 0.225), p1 = T(-0.012, 0.1), p2 = T(-4e-3, 0.025);
      g.moveTo(p0[0], p0[1]);
      g.quadraticCurveTo(p1[0], p1[1], p2[0], p2[1]);
      g.stroke();
      head(g, c, j, v, kit, hairStyle, ink);
    } });
  }
  function shoe(g, c, u, v, z, pitch, fd, H, kit, f, ink) {
    const ca = Math.cos(pitch), sa = Math.sin(pitch);
    const pt = (x, y) => {
      const q = proj(c, u + fd * (x * ca - y * sa) * H, v, z + (x * sa + y * ca) * H);
      return [q[0], q[1]];
    };
    const up = [pt(-0.048, -2e-3), pt(-0.044, 0.05), pt(-0.012, 0.058), pt(0.02, 0.04), pt(0.07, 0.022), pt(0.118, 0.012), pt(0.142, -0.012), pt(0.134, -0.036), pt(-0.044, -0.036)];
    blob(g, up, dim(kit.shoe, f), ink);
    const so = [pt(-0.05, -0.022), pt(0.14, -0.022), pt(0.142, -0.04), pt(-0.048, -0.042)];
    poly(g, so, dim(kit.sole, f), 0);
    g.strokeStyle = dim(kit.sole, f * 0.9);
    g.lineWidth = Math.max(1, ink * 0.9);
    g.beginPath();
    const a = pt(-0.03, 0.02), b = pt(0.06, 4e-3);
    g.moveTo(a[0], a[1]);
    g.lineTo(b[0], b[1]);
    g.stroke();
  }
  function hand(g, wr, tip, grip, r, skin, skinD, skinL, ink, fd) {
    const dx = tip[0] - wr[0], dy = tip[1] - wr[1], L = Math.hypot(dx, dy) || 1, ux = dx / L, uy = dy / L;
    const palm = [wr[0] + ux * L * 0.45, wr[1] + uy * L * 0.45];
    if (grip === "open") {
      capsule(g, wr, palm, r * 0.95, r * 1.05, skin, skinD, skinL, ink);
      for (let i = -1; i <= 1; i++) {
        const a = Math.atan2(uy, ux) + i * 0.16, fl = L * (i === 0 ? 0.58 : 0.5);
        capsule(g, palm, [palm[0] + Math.cos(a) * fl, palm[1] + Math.sin(a) * fl], r * 0.45, r * 0.32, skin, skinD, skinL, ink * 0.7);
      }
      const ta = Math.atan2(uy, ux) - fd * 0.9;
      capsule(g, [wr[0] + ux * L * 0.2, wr[1] + uy * L * 0.2], [wr[0] + ux * L * 0.2 + Math.cos(ta) * L * 0.35, wr[1] + uy * L * 0.2 + Math.sin(ta) * L * 0.35], r * 0.42, r * 0.32, skin, skinD, skinL, ink * 0.7);
    } else if (grip === "rim") {
      capsule(g, wr, [wr[0] + ux * L * 0.75, wr[1] + uy * L * 0.75], r, r * 0.8, skin, skinD, skinL, ink);
    } else {
      capsule(g, wr, [wr[0] + ux * L * (grip === "fist" ? 0.55 : 0.85), wr[1] + uy * L * (grip === "fist" ? 0.55 : 0.85)], r, r * (grip === "fist" ? 1.15 : 0.75), skin, skinD, skinL, ink);
    }
  }
  function head(g, c, j, v, kit, style, ink) {
    const H = j.H, R = SEG.head * H, fd = j.fd, t = j.headAng + j.lean * 0, ct = Math.cos(t), st = Math.sin(t);
    const P = (x, y) => {
      const xx = x * ct - y * st, yy = x * st + y * ct, q = proj(c, j.head[0] + fd * xx * R, v, j.head[1] + yy * R);
      return [q[0], q[1]];
    };
    const hk = proj(c, j.head[0], v, j.head[1])[2], ir = R * hk;
    if (style === 4) blob(g, [P(-0.2, 0.9), P(-1.02, 0.4), P(-1.1, -0.35), P(-0.85, -0.85), P(-0.45, -0.5), P(-0.4, 0.4)], kit.hair, ink);
    const face = [P(-0.95, 0.35), P(-0.6, 0.92), P(0.1, 1.02), P(0.72, 0.62), P(0.95, 0.2), P(1.18, -0.08), P(1, -0.26), P(1.04, -0.42), P(0.92, -0.72), P(0.45, -0.95), P(0, -0.82), P(-0.55, -0.7), P(-0.98, -0.25)];
    const hc = P(0, 0), gr = g.createRadialGradient(hc[0] + fd * ir * 0.3, hc[1] - ir * 0.4, ir * 0.1, hc[0], hc[1], ir * 1.25);
    gr.addColorStop(0, kit.skinL);
    gr.addColorStop(0.55, kit.skin);
    gr.addColorStop(1, kit.skinD);
    blob(g, face, gr, ink);
    const ear = P(-0.15, -0.08);
    g.beginPath();
    g.ellipse(ear[0], ear[1], ir * 0.15, ir * 0.24, 0, 0, Math.PI * 2);
    g.fillStyle = kit.skinD;
    g.fill();
    const eye = P(0.7, 0.05);
    g.beginPath();
    g.ellipse(eye[0], eye[1], ir * 0.07, ir * 0.1, 0, 0, Math.PI * 2);
    g.fillStyle = "#120c09";
    g.fill();
    const b0 = P(0.5, 0.26), b1 = P(0.9, 0.22);
    g.strokeStyle = "#1a120d";
    g.lineWidth = Math.max(1, ir * 0.08);
    g.beginPath();
    g.moveTo(b0[0], b0[1]);
    g.lineTo(b1[0], b1[1]);
    g.stroke();
    const capT = style === 1 ? 0.1 : 0.2;
    const cap = [P(0.62, 0.62 + capT * 0.4), P(0.12, 1 + capT), P(-0.62, 0.92 + capT * 0.6), P(-1 - capT * 0.4, 0.3), P(-0.92, -0.05), P(-0.55, 0.42), P(0.05, 0.72), P(0.55, 0.55)];
    if (style === 2) cap.splice(1, 2, P(0.45, 1.25), P(0.2, 1.5), P(-0.7, 1.45), P(-0.9, 0.95));
    blob(g, cap, kit.hair, ink * 0.8);
    if (style === 3) {
      const a = P(0.72, 0.5), m = P(0, 0.88), b = P(-0.95, 0.3);
      g.strokeStyle = kit.trim;
      g.lineWidth = ir * 0.2;
      g.beginPath();
      g.moveTo(a[0], a[1]);
      g.quadraticCurveTo(m[0], m[1], b[0], b[1]);
      g.stroke();
    }
  }
  function ballItem(c, u, v, z, ang, items, key = v) {
    items.push({ v: key, draw: (g) => {
      const q = proj(c, u, v, z), r = BALL_R * q[2];
      const gr = g.createRadialGradient(q[0] - r * 0.35, q[1] - r * 0.4, r * 0.1, q[0], q[1], r);
      gr.addColorStop(0, "#f39a55");
      gr.addColorStop(0.55, "#d8641f");
      gr.addColorStop(1, "#7c3410");
      g.beginPath();
      g.arc(q[0], q[1], r, 0, Math.PI * 2);
      g.fillStyle = gr;
      g.fill();
      g.lineWidth = Math.max(1, r * 0.1);
      g.strokeStyle = INK;
      g.stroke();
      g.save();
      g.beginPath();
      g.arc(q[0], q[1], r * 0.97, 0, Math.PI * 2);
      g.clip();
      g.translate(q[0], q[1]);
      g.rotate(-ang);
      g.strokeStyle = "rgba(20,10,6,0.9)";
      g.lineWidth = Math.max(0.8, r * 0.075);
      g.beginPath();
      g.moveTo(-r, 0);
      g.lineTo(r, 0);
      g.stroke();
      g.beginPath();
      g.ellipse(0, 0, r * 0.32, r, 0, 0, Math.PI * 2);
      g.stroke();
      g.beginPath();
      g.arc(-r * 1.35, 0, r * 0.95, -0.9, 0.9);
      g.stroke();
      g.beginPath();
      g.arc(r * 1.35, 0, r * 0.95, Math.PI - 0.9, Math.PI + 0.9);
      g.stroke();
      g.restore();
    } });
  }
  function hoopItems(c, D, dip, net, strings, nodes, items) {
    items.push({ v: 4, draw: (g) => {
      const a = proj(c, D + BOARD_GAP, -3, 9), b = proj(c, D + BOARD_GAP, -3, 12.5), d = proj(c, D + BOARD_GAP, 3, 12.5), e = proj(c, D + BOARD_GAP, 3, 9), w = Math.max(2, 0.1 * a[2]);
      g.fillStyle = "rgba(210,225,255,0.07)";
      g.beginPath();
      g.moveTo(a[0], a[1]);
      g.lineTo(b[0], b[1]);
      g.lineTo(d[0] + w, d[1]);
      g.lineTo(e[0] + w, e[1]);
      g.closePath();
      g.fill();
      g.strokeStyle = "rgba(230,238,255,0.45)";
      g.lineWidth = Math.max(1, 0.05 * a[2]);
      g.beginPath();
      g.moveTo(a[0], a[1]);
      g.lineTo(b[0], b[1]);
      g.stroke();
      const s0 = proj(c, D + RIM_R, 0, RIM_Z - 0.05), s1 = proj(c, D + BOARD_GAP, 0, RIM_Z - 0.05), s2 = proj(c, D + BOARD_GAP, 0, RIM_Z - 0.55);
      g.fillStyle = "#2b2f3d";
      g.beginPath();
      g.moveTo(s0[0], s0[1] - s0[2] * 0.04);
      g.lineTo(s1[0], s1[1] - s1[2] * 0.04);
      g.lineTo(s2[0], s2[1]);
      g.lineTo(s0[0], s0[1] + s0[2] * 0.12);
      g.closePath();
      g.fill();
    } });
    const n = 24;
    for (let i = 0; i < n; i++) {
      const a0 = i / n * Math.PI * 2, a1 = (i + 1) / n * Math.PI * 2, vm = Math.sin((a0 + a1) / 2) * RIM_R;
      items.push({ v: vm + 0.05, draw: (g) => {
        const z0 = RIM_Z - dip * Math.max(0, -Math.cos(a0)), z1 = RIM_Z - dip * Math.max(0, -Math.cos(a1));
        const p = proj(c, D + Math.cos(a0) * RIM_R, Math.sin(a0) * RIM_R, z0), q = proj(c, D + Math.cos(a1) * RIM_R, Math.sin(a1) * RIM_R, z1);
        g.strokeStyle = vm > 0 ? "#b8441a" : "#ff6a24";
        g.lineWidth = Math.max(2, 0.075 * p[2]);
        g.lineCap = "round";
        g.beginPath();
        g.moveTo(p[0], p[1]);
        g.lineTo(q[0], q[1]);
        g.stroke();
      } });
    }
    for (let k = 0; k < strings; k++) for (let j = 0; j < nodes - 1; j++) {
      const a = net(k, j), b1 = net(k, j + 1), b2 = net((k + (j % 2 ? 1 : strings - 1)) % strings, j + 1);
      for (const b of [b1, b2]) {
        const vm = (a[1] + b[1]) / 2;
        items.push({ v: vm, draw: (g) => {
          const p = proj(c, a[0], a[1], a[2]), q = proj(c, b[0], b[1], b[2]);
          g.strokeStyle = vm > 0 ? "rgba(200,205,215,0.55)" : "rgba(250,250,252,0.92)";
          g.lineWidth = Math.max(1, 0.03 * p[2]);
          g.beginPath();
          g.moveTo(p[0], p[1]);
          g.lineTo(q[0], q[1]);
          g.stroke();
        } });
      }
    }
  }
  function floor(g, c, shadows) {
    const a = proj(c, c.cu, 0, 0), w = c.W * 0.75;
    const gr = g.createRadialGradient(a[0], a[1], 0, a[0], a[1], w);
    gr.addColorStop(0, "rgba(120,135,170,0.10)");
    gr.addColorStop(1, "rgba(120,135,170,0)");
    g.save();
    g.translate(a[0], a[1]);
    g.scale(1, 0.16);
    g.translate(-a[0], -a[1]);
    g.fillStyle = gr;
    g.beginPath();
    g.arc(a[0], a[1], w, 0, Math.PI * 2);
    g.fill();
    g.restore();
    for (const s of shadows) {
      const q = proj(c, s.u, s.v, 0), fade = Math.max(0, 1 - s.h / 6), rr = s.r * q[2] * (1 - s.h * 0.05);
      if (fade <= 0 || rr <= 0) continue;
      g.save();
      g.translate(q[0], q[1]);
      g.scale(1, 0.22);
      g.beginPath();
      g.arc(0, 0, rr, 0, Math.PI * 2);
      g.fillStyle = `rgba(0,0,0,${0.55 * fade})`;
      g.fill();
      g.restore();
    }
  }

  // src/court/replay/scene.ts
  function timeline(p, speed = 1) {
    const rel = p.blocked ? p.contacts[0].s : 0;
    const rate = (s) => {
      let r = 0.9;
      const slow = (a, b, v) => {
        const w = Math.min(clamp((s - a) / 0.12 + 1, 0, 1), clamp((b - s) / 0.12 + 1, 0, 1));
        r = Math.exp(lerp(Math.log(r), Math.log(v), w * w * (3 - 2 * w)));
      };
      slow(p.kind === "jumper" ? -0.62 : p.sp.T0 - 0.25, p.sLand + 0.02, 0.22);
      if (p.blocked) slow(rel - 0.25, rel + 0.35, 0.13);
      if (!p.blocked) slow(p.sRim - 0.22, p.sRim + 0.42, 0.2);
      return r * speed;
    };
    const N = Math.ceil((p.s1 - p.s0) * 240) + 1, tau = new Float64Array(N);
    for (let i = 1; i < N; i++) {
      const s = p.s0 + (i - 0.5) / 240;
      tau[i] = tau[i - 1] + 1 / 240 / rate(s);
    }
    const sOf = (t) => {
      if (t <= 0) return p.s0;
      let lo = 0, hi = N - 1;
      if (t >= tau[hi]) return p.s0 + hi / 240;
      while (hi - lo > 1) {
        const m = lo + hi >> 1;
        if (tau[m] < t) lo = m;
        else hi = m;
      }
      const u = (t - tau[lo]) / (tau[hi] - tau[lo] || 1);
      return p.s0 + (lo + u) / 240;
    };
    return { len: tau[N - 1], tau, sOf };
  }
  function cast(p, s) {
    const rim = [p.D, RIM_Z], dip = p.rimDip(s), b = ballAt(p, s);
    const sh = solve(shooterAt(p.sp, s, rim, dip).d, p.sp.H, 1);
    const df = p.df ? solve(defenderAt(p.df, s, [b.u, b.z]), p.df.H, p.df.fd) : null;
    return { sh, df, b, dip };
  }
  var grow = (a, u0, u1, z0, z1) => a ? { u0: Math.min(a.u0, u0), u1: Math.max(a.u1, u1), z0: Math.min(a.z0, z0), z1: Math.max(a.z1, z1) } : { u0, u1, z0, z1 };
  function cameraPath(p, tl, W, H) {
    const step = 1 / 60, n = Math.ceil(tl.len / step) + 1, cu = new Float64Array(n), cz = new Float64Array(n), lk = new Float64Array(n);
    const portrait = H > W * 1.1, rel = p.blocked ? p.contacts[0].s : 0;
    for (let i = 0; i < n; i++) {
      const s = tl.sOf(i * step), { sh, df, b } = cast(p, s);
      let box = null;
      const body = (j) => {
        box = grow(box, Math.min(j.pel[0], j.feet[0].u, j.feet[1].u, j.tips[0][0], j.tips[1][0]) - 0.9, Math.max(j.pel[0], j.feet[0].u, j.feet[1].u, j.tips[0][0], j.tips[1][0]) + 0.9, 0, Math.max(j.head[1], j.tips[0][1], j.tips[1][1]) + 0.9);
      };
      const keepShooter = s < Math.max(p.sLand + 0.1, rel + 0.45) || p.kind !== "jumper";
      if (keepShooter) {
        body(sh);
        if (df && (p.kind !== "jumper" || s < rel + 0.25 || Math.abs(df.pel[0] - sh.pel[0]) < 4)) body(df);
      }
      const nearRim = b.u > p.D - (portrait ? 6 : 10) || s > p.sRim - 0.45;
      const settle = (p.make ? s > p.sRim + 0.35 : s > p.sRim + 0.35 && Math.abs(b.u - p.D) > 6) || p.blocked && s > rel + 0.6;
      if ((s >= rel + 0.15 || !keepShooter) && !settle) box = grow(box, b.u - 1.6, b.u + 1.6, b.z - 1.6, b.z + 1.4);
      if (settle && p.blocked) {
        body(sh);
        if (df) body(df);
      }
      if (nearRim) box = grow(box, p.D - 1.6, p.D + 1.9, RIM_Z - 2.6, RIM_Z + 1.6);
      const bx = box, bw = bx.u1 - bx.u0, bh = Math.max(bx.z1 - bx.z0, 6.5);
      const k = Math.min(W / (bw * 1.1), H * 0.8 / bh);
      cu[i] = (bx.u0 + bx.u1) / 2;
      cz[i] = (bx.z0 + bx.z1) / 2 + (portrait ? 0.3 : 0);
      lk[i] = Math.log(k);
    }
    for (const arr of [cu, cz, lk]) {
      const a = 1 - Math.exp(-step / 0.22);
      for (let i = 1; i < n; i++) arr[i] = arr[i - 1] + (arr[i] - arr[i - 1]) * a;
      for (let i = n - 2; i >= 0; i--) arr[i] = arr[i + 1] + (arr[i] - arr[i + 1]) * a;
    }
    return (tau) => {
      const f = clamp(tau / step, 0, n - 1), i = Math.floor(f), u = f - i, j = Math.min(n - 1, i + 1);
      return { cu: lerp(cu[i], cu[j], u), cz: lerp(cz[i], cz[j], u), k: Math.exp(lerp(lk[i], lk[j], u)) };
    };
  }
  function drawFrame(g, p, tl, camAt, tau, W, H, dpr, labels, mineTeam = 0) {
    const s = tl.sOf(tau), cm = camAt(tau), c = { cu: cm.cu, cz: cm.cz, k: cm.k, W, H, dpr };
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.fillStyle = "#000";
    g.fillRect(0, 0, W, H);
    const { sh, df, b, dip } = cast(p, s);
    const inp = p.input, items = [];
    const shadows = [{ u: sh.pel[0], v: 0, r: 0.32 * p.sp.H * 0.5, h: sh.pel[1] - 0.535 * p.sp.H }];
    if (df && p.df) shadows.push({ u: df.pel[0], v: p.dv, r: 0.32 * p.df.H * 0.5, h: df.pel[1] - 0.535 * p.df.H });
    shadows.push({ u: b.u, v: b.v, r: BALL_R * 1.1, h: b.z - BALL_R });
    floor(g, c, shadows);
    hoopItems(c, p.D, dip, (k, j) => netNode(p, s, k, j), NET.strings, NET.nodes, items);
    const kitOf = (team) => KITS[team === mineTeam ? "mine" : "theirs"];
    bodyItems(c, sh, 0, kitOf(inp.shooter.team), inp.shooter.name, inp.shooter.num, items);
    const dWho = inp.contest;
    if (df && dWho) bodyItems(c, df, p.dv, kitOf(dWho.team), dWho.name, dWho.num, items);
    if (!b.held) items.push({ v: b.v + 0.01, draw: (gg) => trail(gg, c, p, s) });
    ballItem(c, b.u, b.v, b.z, b.a, items, b.held ? 0.05 : b.v);
    items.sort((a, d) => d.v - a.v);
    for (const it of items) it.draw(g);
    if (labels) hud(g, W, H, labels, s, p);
  }
  function hud(g, W, H, L, s, p) {
    const pad = Math.max(14, W * 0.04), fs = Math.max(12, Math.min(16, W * 0.035));
    g.font = `700 ${fs * 0.78}px system-ui, sans-serif`;
    g.fillStyle = "#ff7a1a";
    g.textBaseline = "top";
    g.textAlign = "left";
    g.fillText("SLOW-MO", pad, pad);
    g.font = `600 ${fs}px system-ui, sans-serif`;
    g.fillStyle = "rgba(255,255,255,0.86)";
    g.fillText(L.title, pad, pad + fs * 1.15);
    const show = p.blocked ? p.contacts[0].s + 0.05 : p.sRim + (p.make ? 0.12 : 0.1);
    if (s > show) {
      const a = clamp((s - show) / 0.15, 0, 1);
      g.globalAlpha = a;
      g.font = `900 ${fs * 1.7}px system-ui, sans-serif`;
      g.textAlign = "left";
      g.textBaseline = "top";
      g.fillStyle = p.make ? "#ffffff" : "rgba(255,255,255,0.78)";
      g.fillText(L.result, pad, pad + fs * 2.6);
      g.globalAlpha = 1;
    }
    void proj;
  }
  function trail(g, c, p, s) {
    const rel = p.blocked ? p.contacts[0].s : 0, hit = p.contacts.find((q) => q.s > rel + 0.01), end = Math.min(s, hit ? hit.s : s), from = Math.max(rel, end - 0.28);
    const fade = Math.max(0, 1 - (s - end) / 0.25);
    if (fade <= 0) return;
    s = end;
    if (s - from < 0.02) return;
    const n = 18;
    for (let i = 0; i < n; i++) {
      const a = from + (s - from) * i / n, b = from + (s - from) * (i + 1) / n, A = ballAt(p, a), B = ballAt(p, b);
      const q0 = proj(c, A.u, A.v, A.z), q1 = proj(c, B.u, B.v, B.z), w = (i + 1) / n;
      g.strokeStyle = `rgba(255,160,90,${0.22 * w * w * fade})`;
      g.lineWidth = BALL_R * q1[2] * 0.9 * w;
      g.lineCap = "round";
      g.beginPath();
      g.moveTo(q0[0], q0[1]);
      g.lineTo(q1[0], q1[1]);
      g.stroke();
    }
  }

  // proto/replay/entry.ts
  globalThis.Replay = { plan, timeline, cameraPath, drawFrame, cast };
})();
