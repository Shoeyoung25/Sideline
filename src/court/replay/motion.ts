// Copyright (c) 2026 Shuyang Fei. All rights reserved. Not licensed for use, copying or distribution; see LICENSE.
/* The motions: a jump shot, a one-foot layup, a dunk, and the defender's closeout and contest. Each is a function of
   s = seconds from the release (negative before it) returning a Drive for body.ts. Timings follow real shooting mechanics:
   dip, then legs and arm rise together, release just before the top of the jump, wrist snap, follow-through held into
   the landing. Air time comes from the jump height (t = 2 sqrt(2h/g)), so a body never floats. */
import { ARM, LEG, SEG, palmNormal, type Drive, type FootT, type HandT } from './body';
import { BALL_R, G, clamp, keys, keys2, lerp, ramp, smooth } from './math';

export type Kind = 'jumper' | 'layup' | 'dunk';

export interface ShooterSpec {
  kind: Kind; H: number; D: number;      // height ft, distance to the rim centre (u of the rim)
  J: number; T0: number; T1: number;     // jump height, takeoff, landing (s)
  drift: number;                         // forward drift through the air (ft)
  vg: number;                            // approach speed on the ground (ft/s), layups and dunks
  two: boolean;                          // two hands (big men's dunk)
  hangTo: number;                        // dunk: when he lets go of the rim (s); 0 = no hang
  blockAt: number;                       // when the ball is knocked away (s), or NaN
  pel0: number;                          // dunk/layup: pelvis u at the release
}
export interface ShooterOut { d: Drive; ball: [number, number] | null; ballAng: number }

const air = (J: number) => 2 * Math.sqrt(2 * J / G);
export function airTime(J: number) { return air(J); }

/** A jumper's spec. The release comes a hair before the top of the jump. */
export function jumperSpec(H: number, D: number, contested: boolean, three: boolean): ShooterSpec {
  const J = clamp((three ? 1.0 : 1.25) + (contested ? 0.25 : 0) + (6.6 - H) * 0.15, 0.85, 1.75), a = air(J), T0 = -a / 2 - 0.025;
  return { kind: 'jumper', H, D, J, T0, T1: T0 + a, drift: three ? 0.3 : 0.45, vg: 0, two: false, hangTo: 0, blockAt: NaN, pel0: 0 };
}
export function layupSpec(H: number, D: number, vg: number): ShooterSpec {
  const J = clamp(1.7 + (7 - H) * 0.45, 1.6, 2.5), a = air(J), T0 = -a * 0.52;
  return { kind: 'layup', H, D, J, T0, T1: T0 + a, drift: 0, vg: clamp(vg, 8, 14), two: false, hangTo: 0, blockAt: NaN, pel0: 0 };
}
/** A dunk: the jump is whatever it takes to get the ball over the front of the rim (capped at a 3.2 ft vertical). */
export function dunkSpec(H: number, D: number, vg: number): ShooterSpec {
  const two = H >= 6.9, J = clamp(10.65 - (SEG.pelvis + SEG.torso + (two ? 0.4 : 0.43)) * H, 1.8, 3.2), a = air(J), T0 = -a * 0.5;
  return { kind: 'dunk', H, D, J, T0, T1: T0 + a, drift: 0, vg: clamp(vg, 8, 14), two, hangTo: 0.3, blockAt: NaN, pel0: 0 };
}

// ---------------------------------------------------------------- the jump shot
function jumper(sp: ShooterSpec, s: number, rim: [number, number]): ShooterOut {
  const H = sp.H, { J, T0, T1 } = sp, w = (s - T0) / (T1 - T0), up = s > T0 && s < T1 ? J * 4 * w * (1 - w) : 0;
  // knees: ready, dip, drive up onto the toes, air, absorb the landing
  const crouch = s <= T0 ? keys([[-2, 0.03], [-0.62, 0.035], [-0.42, 0.1], [T0 - 0.07, 0.085], [T0, -0.008]], s)
    : s < T1 ? -0.008 : keys([[T1, -0.008], [T1 + 0.12, 0.095], [T1 + 0.55, 0.035]], s);
  const drift = sp.drift * ramp(s, T0, T1);
  const pel: [number, number] = [-0.015 * H + drift, SEG.pelvis * H - crouch * H + up];
  const lean = keys([[-0.62, 0.1], [-0.42, 0.2], [T0, 0.05], [0.02, 0.0], [T1, 0.05], [T1 + 0.12, 0.2], [T1 + 0.7, 0.08]], s);
  const sh = shoulder(pel, lean, H, 1);
  // feet: shooting-side foot a little ahead; heels up as he leaves the floor, toes down in the air
  const heel = s < T0 - 0.09 ? 0 : s <= T1 ? ramp(s, T0 - 0.09, T0 + 0.04) : 1 - ramp(s, T1 - 0.02, T1 + 0.05);
  const feet = [0, 1].map((k) => {
    const g0 = (k ? -0.055 : 0.06) * H, gu = g0 + (s > T0 ? sp.drift * ramp(s, T0, T1) : 0);
    const groundZ = SEG.ankle * H + heel * 0.06 * H, airZ = pel[1] - LEG * H * 0.965;
    const swing = s > T0 && s < T1 ? Math.sin(Math.PI * w) * 0.05 * H : 0;
    return { u: gu + swing, z: Math.max(groundZ, airZ), pitch: -heel * (s > T0 && s < T1 ? 1.05 : 0.75) } as FootT;
  }) as [FootT, FootT];
  // the ball's path relative to the shoulder (in units of H): pocket, dip, up past the face, set point, release
  const rel = s < 0 ? keys2([[-1.2, 0.2, -0.2], [-0.62, 0.2, -0.21], [-0.42, 0.17, -0.3], [-0.22, 0.12, 0.02], [-0.1, 0.12, 0.22], [0, 0.2, 0.375]], s) : [0.2, 0.375];
  const ballW: [number, number] = [sh[0] + rel[0] * H, sh[1] + rel[1] * H];
  // shooting hand: under the ball with the wrist cocked, then the snap (fingers through to pointing down at the rim)
  const a0 = keys([[-1.2, 1.25], [-0.62, 1.25], [-0.22, 1.85], [-0.1, 2.05], [0, 1.5], [0.09, -0.8], [T1 + 0.35, -0.8], [T1 + 1.0, -1.45]], s);
  let hand0: HandT, hand1: HandT;
  const relHold = (k: number, du: number, dz: number): [number, number] => [sh[0] + (0.2 * H - BALL_R * 1.02 * Math.cos(1.5 - Math.PI / 2) - 0.45 * SEG.hand * H * Math.cos(1.5) + du), sh[1] + (0.375 * H - BALL_R * 1.02 * Math.sin(1.5 - Math.PI / 2) - 0.45 * SEG.hand * H * Math.sin(1.5) + dz)];
  if (s < 0) { const n = palmNormal(a0, 1); hand0 = { u: ballW[0] - n[0] * BALL_R * 1.02 - Math.cos(a0) * 0.45 * SEG.hand * H, z: ballW[1] - n[1] * BALL_R * 1.02 - Math.sin(a0) * 0.45 * SEG.hand * H, a: a0, grip: 'ball' }; }
  else { const lower = ramp(s, T1 + 0.35, T1 + 1.0), p = relHold(0, 0, 0); hand0 = { u: lerp(p[0], sh[0] + 0.1 * H, lower), z: lerp(p[1], sh[1] - 0.36 * H, lower), a: a0, grip: 'open' }; }
  // guide hand: on the side of the ball, comes off just before the release and stays up, then both come down
  if (s < -0.035) { const a1 = keys([[-0.62, 1.6], [-0.1, 1.75]], s); hand1 = { u: ballW[0] - 0.01 * H - Math.cos(a1) * 0.4 * SEG.hand * H, z: ballW[1] - 0.025 * H - Math.sin(a1) * 0.4 * SEG.hand * H, a: a1, grip: 'ball' }; }
  else {
    const off = ramp(s, -0.035, 0.1), lower = ramp(s, T1 + 0.3, T1 + 0.95), p0: [number, number] = [sh[0] + 0.2 * H, sh[1] + 0.1 * H];
    hand1 = { u: lerp(lerp(ballW[0] - 0.02 * H, p0[0] - 0.06 * H, off), sh[0] + 0.06 * H, lower), z: lerp(lerp(ballW[1] - 0.05 * H, p0[1] - 0.04 * H, off), sh[1] - 0.37 * H, lower), a: lerp(1.6, 1.55, off) - lower * 3.1, grip: 'open' };
  }
  // shooting elbow under the ball (forearm upright at the set point), guide elbow out to the side and down
  const elbow: [[number, number], [number, number]] = [[ballW[0] + 0.06 * H, sh[1] - 0.1 * H], [sh[0] + 0.22 * H, sh[1] - 0.3 * H]];
  return { d: { pel, lean, look: rim, feet, hands: [hand0, hand1], elbow, shorts: s > T0 && s < T1 ? Math.sin(Math.PI * w) : 0 }, ball: s < 0 ? ballW : null, ballAng: a0 };
}

// ---------------------------------------------------------------- the layup: two steps, off the left foot, right-hand finger roll
function layup(sp: ShooterSpec, s: number, rim: [number, number]): ShooterOut {
  const H = sp.H, { J, T0, T1 } = sp, a = T1 - T0, vh = 5.5, w = (s - T0) / a;
  // pelvis along u: on the ground he decelerates from vg to vh into the takeoff, then carries vh through the air
  const pu = (t: number): number => {
    if (t >= T0) return sp.pel0 + Math.min(t, T1) * vh + (t > T1 ? (t - T1) * vh * 0.25 * (1 - ramp(t, T1, T1 + 0.5)) : 0);
    const dt = T0 - t, v0 = vh, v1 = sp.vg, k = 0.45; // speed ramps from vg (k s before takeoff) down to vh
    const dist = dt >= k ? (v0 + v1) / 2 * k + (dt - k) * v1 : v0 * dt + (v1 - v0) * dt * dt / (2 * k);
    return sp.pel0 + T0 * vh - dist;
  };
  const up = s > T0 && s < T1 ? J * 4 * w * (1 - w) : 0;
  const bob = s < T0 - 0.32 ? 0.015 * H * Math.cos((s - T0) * 2 * Math.PI / 0.3) : 0;
  const crouch = s <= T0 ? keys([[-3, 0.05], [T0 - 0.32, 0.05], [T0 - 0.14, 0.095], [T0, -0.01]], s) : s < T1 ? -0.01 : keys([[T1, -0.01], [T1 + 0.13, 0.11], [T1 + 0.6, 0.04]], s);
  const pel: [number, number] = [pu(s), SEG.pelvis * H - crouch * H + up + bob];
  const lean = keys([[-3, 0.28], [T0 - 0.32, 0.26], [T0 - 0.1, 0.12], [T0 + 0.1, -0.06], [T1 - 0.05, 0.02], [T1 + 0.13, 0.16], [T1 + 0.7, 0.06]], s);
  const sh = shoulder(pel, lean, H, 1);
  // steps: right (near) plants at T0-0.30, left (far) is the takeoff foot, planted T0-0.15..T0
  const plantR = pu(T0 - 0.24), plantL0 = pu(T0 - 0.6) + 0.05 * H, plantL = pu(T0 - 0.06) + 0.04 * H;
  const swingZ = (u: number) => SEG.ankle * H + Math.sin(Math.PI * clamp(u, 0, 1)) * 0.2 * H;
  let fR: FootT, fL: FootT;
  const airAnk = (du: number, dz: number, p: number): FootT => ({ u: pel[0] + du * H, z: Math.max(SEG.ankle * H, pel[1] + dz * H), pitch: p });
  if (s < T0 - 0.3) { const u = ramp(s, T0 - 0.62, T0 - 0.3); fR = { u: lerp(pu(T0 - 0.62) - 0.12 * H, plantR, u), z: swingZ((s - (T0 - 0.62)) / 0.32), pitch: -0.3 * Math.sin(Math.PI * u) }; }
  else if (s < T0 - 0.1) fR = { u: plantR, z: SEG.ankle * H + ramp(s, T0 - 0.16, T0 - 0.1) * 0.05 * H, pitch: -0.6 * ramp(s, T0 - 0.16, T0 - 0.1) };
  else if (s < T1) { const k = ramp(s, T0 - 0.1, T0 + 0.12), lnd = ramp(s, T1 - 0.25, T1); const ka = airAnk(lerp(0.12, 0.06, lnd), lerp(-0.3, -LEG * 0.97, lnd), -0.9 + lnd * 0.6); fR = { u: lerp(plantR, ka.u, k), z: lerp(SEG.ankle * H + 0.05 * H, ka.z, k), pitch: lerp(-0.6, ka.pitch, k) }; } // the knee drives up
  else fR = { u: pu(T1) + 0.07 * H, z: SEG.ankle * H, pitch: 0 };
  if (s < T0 - 0.42) fL = { u: plantL0, z: SEG.ankle * H, pitch: 0 };
  else if (s < T0 - 0.16) { const u = ramp(s, T0 - 0.42, T0 - 0.16); fL = { u: lerp(plantL0, plantL, u), z: swingZ((s - (T0 - 0.42)) / 0.26), pitch: -0.2 }; }
  else if (s < T0) fL = { u: plantL, z: SEG.ankle * H + ramp(s, T0 - 0.06, T0) * 0.07 * H, pitch: -0.9 * ramp(s, T0 - 0.06, T0) };
  else if (s < T1) { const ka = airAnk(-0.06, -LEG * 0.96, -1.0), k = ramp(s, T0, T0 + 0.08), lnd = ramp(s, T1 - 0.2, T1); fL = { u: lerp(plantL, ka.u, k) - lnd * 0.03 * H, z: lerp(SEG.ankle * H + 0.07 * H, ka.z, k), pitch: lerp(-1.0, 0, lnd) }; }
  else fL = { u: pu(T1) - 0.06 * H, z: SEG.ankle * H, pitch: 0 };
  // the ball: both hands at the chest through the gather, then the right hand carries it up and rolls it off the fingers
  const rel = s < T0 - 0.04 ? [0.2 + 0.01 * Math.sin(s * 9), -0.14] : s < 0 ? keys2([[T0 - 0.04, 0.2, -0.14], [T0 * 0.45, 0.2, 0.15], [0, 0.22, 0.43]], s) : [0.22, 0.43];
  const ballW: [number, number] = [sh[0] + rel[0] * H, sh[1] + rel[1] * H];
  const a0 = keys([[T0 - 0.04, 1.3], [T0 * 0.4, 2.1], [0, 1.6], [0.12, 1.15], [T1 - 0.1, 1.15], [T1 + 0.4, -1.45]], s);
  let hand0: HandT, hand1: HandT;
  if (s < 0) { const n = palmNormal(a0, 1); hand0 = { u: ballW[0] - n[0] * BALL_R * 1.02 - Math.cos(a0) * 0.45 * SEG.hand * H, z: ballW[1] - n[1] * BALL_R * 1.02 - Math.sin(a0) * 0.45 * SEG.hand * H, a: a0, grip: 'ball' }; }
  else { const n = palmNormal(1.6, 1), lower = ramp(s, T1 - 0.1, T1 + 0.4), r0: [number, number] = [sh[0] + 0.22 * H - n[0] * BALL_R - Math.cos(1.6) * 0.45 * SEG.hand * H, sh[1] + 0.43 * H - n[1] * BALL_R - Math.sin(1.6) * 0.45 * SEG.hand * H]; hand0 = { u: lerp(r0[0], sh[0] + 0.08 * H, lower), z: lerp(r0[1], sh[1] - 0.37 * H, lower), a: a0, grip: 'open' }; }
  if (s < T0 - 0.04) hand1 = { u: ballW[0] - 0.02 * H, z: ballW[1] + 0.02 * H, a: 1.2, grip: 'ball' };
  else { const k = ramp(s, T0 - 0.04, T0 + 0.1), lower = ramp(s, T1 - 0.1, T1 + 0.4); hand1 = { u: lerp(lerp(ballW[0] - 0.02 * H, sh[0] + 0.17 * H, k), sh[0] + 0.05 * H, lower), z: lerp(lerp(ballW[1] + 0.02 * H, sh[1] - 0.04 * H, k), sh[1] - 0.36 * H, lower), a: lerp(1.2, 0.9, k) - lower * 2.3, grip: 'fist' }; } // off arm up to shield the ball
  const elbow: [[number, number], [number, number]] = [[sh[0] + 0.3 * H, sh[1] - 0.1 * H], [sh[0] + 0.3 * H, sh[1] - 0.1 * H]];
  return { d: { pel, lean, look: rim, feet: [fR, fL], hands: [hand0, hand1], elbow, shorts: s > T0 && s < T1 ? Math.sin(Math.PI * w) * 0.8 : 0 }, ball: s < 0 ? ballW : null, ballAng: a0 };
}

// ---------------------------------------------------------------- the dunk: one-two gather, two-foot jump, hammer it through, hang on the rim
export function dunkPel(sp: ShooterSpec, s: number): [number, number] {
  const H = sp.H, { J, T0 } = sp, apexZ = SEG.pelvis * H + J, vh = 4.5;
  // u: decelerate into the jump, drift in, stop under the rim while hanging
  let u: number;
  if (s >= T0) u = sp.pel0 + Math.min(s, 0.06) * vh + (s > 0.06 ? 0 : 0);
  else { const dt = T0 - s, k = 0.45, v0 = vh, v1 = sp.vg, dist = dt >= k ? (v0 + v1) / 2 * k + (dt - k) * v1 : v0 * dt + (v1 - v0) * dt * dt / (2 * k); u = sp.pel0 + T0 * vh - dist; }
  // z: up, hang, drop
  let z: number;
  const free = (t: number) => SEG.pelvis * H + J - 0.5 * G * (t - (T0 + air(J) / 2)) ** 2;
  if (s <= T0) z = SEG.pelvis * H - keys([[-3, 0.05], [T0 - 0.36, 0.05], [T0 - 0.12, 0.13], [T0, -0.01]], s) * H;
  else if (!(sp.hangTo > 0) || s < 0.06) z = Math.max(free(s), sp.hangTo > 0 && s > 0 ? apexZ - 0.25 : -1);
  else if (s < sp.hangTo) z = lerp(Math.max(free(0.06), apexZ - 0.25), apexZ - 0.55, smooth((s - 0.06) / (sp.hangTo - 0.06)));
  else z = (apexZ - 0.55) - 0.5 * G * (s - sp.hangTo) ** 2;
  const land = landTime(sp);
  if (s >= land) z = SEG.pelvis * H - keys([[land, 0], [land + 0.13, 0.12], [land + 0.6, 0.04]], s) * H;
  return [u, Math.max(z, SEG.pelvis * H * 0.8)];
}
export function landTime(sp: ShooterSpec): number {
  if (sp.kind !== 'dunk') return sp.T1;
  if (!(sp.hangTo > 0)) return sp.T1;
  const h = (SEG.pelvis * sp.H + sp.J - 0.55) - SEG.pelvis * sp.H; return sp.hangTo + Math.sqrt(2 * Math.max(0.05, h) / G);
}
function dunk(sp: ShooterSpec, s: number, rim: [number, number], rimDip: number): ShooterOut {
  const H = sp.H, { T0 } = sp, T1 = landTime(sp), D = sp.D, pel = dunkPel(sp, s), hang = sp.hangTo > 0 && s > 0.06 && s < sp.hangTo;
  const lean = keys([[-3, 0.28], [T0 - 0.3, 0.24], [T0 - 0.08, 0.14], [T0 + 0.15, -0.12], [-0.06, -0.16], [0.04, 0.12], [0.3, 0.05], [T1, 0.05], [T1 + 0.13, 0.26], [T1 + 0.7, 0.1]], s);
  const sh = shoulder(pel, lean, H, 1);
  // feet: one-two into a two-foot takeoff, knees tuck and the feet swing back in the air
  const plant = sp.pel0 + T0 * 4.5 - 0.03 * H;
  const feet = [0, 1].map((k) => {
    const cyc = (t: number): FootT => { const ph = (t - (T0 - 0.36)) / 0.3 + (k ? 0.5 : 0); const fr = ph - Math.floor(ph); const half = sp.vg * 0.15 / 2; return { u: dunkPel(sp, t)[0] + (fr < 0.5 ? lerp(half, -half, fr * 2) : lerp(-half, half, (fr - 0.5) * 2)), z: SEG.ankle * H + (fr >= 0.5 ? Math.sin(Math.PI * (fr - 0.5) * 2) * 0.16 * H : 0), pitch: 0 }; };
    if (s < T0 - 0.36) return cyc(s);
    if (s < T0 - 0.14) { const u = ramp(s, T0 - 0.36, T0 - 0.14); return { u: lerp(cyc(T0 - 0.36 - 1e-4).u, plant + (k ? -0.04 : 0.05) * H, u), z: SEG.ankle * H + Math.sin(Math.PI * u) * 0.12 * H, pitch: 0 } as FootT; }
    if (s < T0) return { u: plant + (k ? -0.04 : 0.05) * H, z: SEG.ankle * H + ramp(s, T0 - 0.06, T0) * 0.07 * H, pitch: -0.9 * ramp(s, T0 - 0.06, T0) } as FootT;
    if (s < T1) { const k2 = ramp(s, T0, T0 + 0.12), lnd = ramp(s, T1 - 0.22, T1), tuck = 1 - lnd; const du = (k ? -0.1 : -0.04) * H * tuck + (k ? -0.04 : 0.05) * H * lnd, dz = lerp(-LEG * 0.97, -0.37, tuck * (hang ? 0.6 : 1)) * H; return { u: lerp(plant + (k ? -0.04 : 0.05) * H, pel[0] + du, k2), z: Math.max(SEG.ankle * H, lerp(SEG.ankle * H + 0.07 * H, pel[1] + dz, k2)), pitch: -0.9 + lnd * 0.9 } as FootT; }
    return { u: pel[0] + (k ? -0.06 : 0.07) * H, z: SEG.ankle * H, pitch: 0 } as FootT;
  }) as [FootT, FootT];
  // the ball: chest through the gather, up and cocked behind the head, then hammered through the rim
  const tgt: [number, number] = [D - 0.4, 10.65];
  let ball: [number, number] | null = null, a0: number, hand0: HandT, hand1: HandT;
  const relKeys: [number, number, number][] = [[T0 - 0.04, 0.2, -0.14], [T0 + 0.18, 0.06, 0.38], [-0.08, -0.02, 0.44]];
  if (s < -0.08) { const r = keys2(relKeys, s); ball = [sh[0] + r[0] * H, sh[1] + r[1] * H]; }
  else if (s < 0) { const r = keys2(relKeys, -0.08), b0: [number, number] = [sh[0] + r[0] * H, sh[1] + r[1] * H], u = smooth((s + 0.08) / 0.08); ball = [lerp(b0[0], tgt[0], u), lerp(b0[1], tgt[1], u)]; }
  a0 = keys([[T0 - 0.04, 1.3], [T0 + 0.18, 2.2], [-0.08, 2.6], [0, 1.2], [0.06, -0.3], [0.08, 0.3]], s);
  if (ball) { const n = palmNormal(a0, 1); hand0 = { u: ball[0] - n[0] * BALL_R * 1.02 - Math.cos(a0) * 0.45 * SEG.hand * H, z: ball[1] - n[1] * BALL_R * 1.02 - Math.sin(a0) * 0.45 * SEG.hand * H, a: a0, grip: 'ball' }; }
  else if (hang) hand0 = { u: D - 0.75 - 0.03, z: rim[1] - rimDip + 0.06, a: -0.2, grip: 'rim' };
  else { const lower = ramp(s, sp.hangTo > 0 ? sp.hangTo : 0.05, T1 + 0.2); const p: [number, number] = s < 0.06 ? [lerp(tgt[0] - 0.25, D - 0.78, ramp(s, 0, 0.06)), lerp(tgt[1] - 0.2, rim[1] + 0.06, ramp(s, 0, 0.06))] : [D - 0.78, rim[1] + 0.06]; hand0 = { u: lerp(p[0], sh[0] + 0.1 * H, lower), z: lerp(p[1], sh[1] - 0.36 * H, lower), a: lerp(0.0, -1.4, lower), grip: 'open' }; }
  if (sp.two && ball) { const n = palmNormal(a0, 1); hand1 = { u: ball[0] - n[0] * BALL_R * 0.9 - Math.cos(a0) * 0.45 * SEG.hand * H - 0.01 * H, z: ball[1] - n[1] * BALL_R * 0.9 - Math.sin(a0) * 0.45 * SEG.hand * H + 0.03 * H, a: a0, grip: 'ball' }; }
  else if (s < T0 - 0.04) hand1 = { u: (ball ? ball[0] : sh[0]) - 0.02 * H, z: (ball ? ball[1] : sh[1]) + 0.02 * H, a: 1.2, grip: 'ball' };
  else { const up = ramp(s, T0 - 0.04, T0 + 0.12), lower = ramp(s, 0.0, T1 + 0.25); hand1 = { u: lerp(sh[0] + 0.18 * H, sh[0] + 0.04 * H, lower), z: lerp(sh[1] + lerp(0, 0.12, up) * H, sh[1] - 0.36 * H, lower), a: lerp(1.0, -1.4, lower), grip: 'open' }; }
  const elbow: [[number, number], [number, number]] = [[sh[0] + 0.2 * H, sh[1] + 0.1 * H], [sh[0] + 0.3 * H, sh[1] - 0.1 * H]];
  if (sp.blockAt === sp.blockAt && s >= sp.blockAt) ball = null;
  return { d: { pel, lean, look: rim, feet, hands: [hand0, hand1], elbow, shorts: s > T0 && s < T1 ? 0.8 : 0 }, ball, ballAng: a0 };
}

export function shooterAt(sp: ShooterSpec, s: number, rim: [number, number], rimDip = 0): ShooterOut {
  const o = sp.kind === 'jumper' ? jumper(sp, s, rim) : sp.kind === 'layup' ? layup(sp, s, rim) : dunk(sp, s, rim, rimDip);
  if (sp.kind !== 'dunk' && sp.blockAt === sp.blockAt && s >= sp.blockAt) o.ball = null;
  if (sp.kind === 'layup' && s > 0) for (const h of o.d.hands) { const lim = sp.D - 0.9 - Math.max(0, Math.cos(h.a)) * SEG.hand * sp.H; if (h.z > 8.3 && h.u > lim) h.u = lim; } // fingers stay out of the ring after the release
  return o;
}

export function shoulder(pel: [number, number], lean: number, H: number, fd: 1 | -1): [number, number] {
  return [pel[0] + Math.sin(lean) * fd * SEG.torso * H, pel[1] + Math.cos(lean) * SEG.torso * H];
}

// ---------------------------------------------------------------- the defender
export interface DefSpec {
  H: number; fd: 1 | -1;
  mode: 'jump' | 'hand' | 'vertical';
  T0: number; T1: number; J: number;    // takeoff, landing, jump height (J 0: no jump)
  ground: (s: number) => number;        // his pelvis u on the floor (from the engine's track)
  keep?: (s: number, u: number) => number; // keeps him clear of the shooter at every instant
  aim: (s: number) => [number, number]; // where his contest hand reaches (world u, z)
  armUp: number;                        // when the contest arm starts up (s)
  rimU?: number;                        // the rim's u: hands never reach into the ring or the glass
}
export function defenderAt(df: DefSpec, s: number, look: [number, number]): Drive {
  const H = df.H, fd = df.fd, { T0, T1, J } = df, a = T1 - T0, w = (s - T0) / (a || 1), inAir = J > 0 && s > T0 && s < T1;
  const vTake = (df.ground(T0) - df.ground(T0 - 0.08)) / 0.08 * 0.7;
  let u = s <= T0 || !(J > 0) ? df.ground(s) : s < T1 ? df.ground(T0) + vTake * (s - T0) : df.ground(T0) + vTake * a; // after landing he stays where he came down
  if (df.keep) u = df.keep(s, u);
  const up = inAir ? J * 4 * w * (1 - w) : 0;
  const crouch = !(J > 0) ? 0.09 : s <= T0 ? keys([[-3, 0.09], [T0 - 0.2, 0.09], [T0 - 0.07, 0.13], [T0, -0.005]], s) : s < T1 ? -0.005 : keys([[T1, -0.005], [T1 + 0.12, 0.12], [T1 + 0.6, 0.07]], s);
  const pel: [number, number] = [u, SEG.pelvis * H - crouch * H + up];
  const lean = J > 0 ? keys([[-3, 0.12], [T0 - 0.1, 0.14], [T0 + 0.05, -0.04], [T1, -0.02], [T1 + 0.12, 0.1], [T1 + 0.6, 0.04]], s) : 0.04;
  const sh = shoulder(pel, lean, H, fd);
  // feet: steps tied to the distance covered (no sliding), together for the jump, toes down in the air
  const feet = [0, 1].map((k) => {
    if (inAir) { const lnd = ramp(s, T1 - 0.18, T1); return { u: pel[0] + fd * (k ? -0.06 : 0.07) * H * (0.6 + 0.4 * lnd), z: Math.max(SEG.ankle * H, pel[1] - LEG * H * lerp(0.94, 0.97, lnd)), pitch: lerp(-1.0, 0, lnd) } as FootT; }
    if (J > 0 && s >= T1) { // landed: feet where they came down; if he then moves off (keep), he steps there, one foot then the other
      const raw = df.ground(T0) + vTake * a, at = (t: number) => (df.keep ? df.keep(t, raw) : raw), off = fd * (k ? -0.07 : 0.08) * H;
      const u0 = at(T1) + off, u1 = at(T1 + 0.7) + off; if (Math.abs(u1 - u0) < 0.02) return { u: u0, z: SEG.ankle * H, pitch: 0 } as FootT;
      const lead = (u1 - u0) * fd > 0 ? (k === 0 ? 0 : 1) : (k === 0 ? 1 : 0), t0 = T1 + 0.08 + lead * 0.22, w = ramp(s, t0, t0 + 0.26);
      return { u: lerp(u0, u1, smooth(w)), z: SEG.ankle * H + Math.sin(Math.PI * w) * 0.09 * H, pitch: -0.3 * Math.sin(Math.PI * w) } as FootT;
    }
    return stepFoot(df, s, k, pel, H);
  }) as [FootT, FootT];
  // contest arm (near): up from armUp, reaching to the aim point, held through the air, down after the landing
  const raise = ramp(s, df.armUp, df.armUp + 0.22), lower = J > 0 ? ramp(s, T1 + 0.15, T1 + 0.6) : ramp(s, df.armUp + 0.6, df.armUp + 1.0);
  const after = J > 0 ? ramp(s, T1, T1 + 0.3) : 0, aim = df.aim(s), rest: [number, number] = [sh[0] + fd * lerp(0.1, 0.04, after) * H, sh[1] - lerp(0.24, 0.33, after) * H]; // arms come down to his sides after the landing
  const toA: [number, number] = [aim[0] - sh[0], aim[1] - sh[1]], dl = Math.hypot(toA[0], toA[1]) || 1, rch = Math.min(dl, ARM * H * 0.995 + 0.0);
  const reachW: [number, number] = [sh[0] + toA[0] / dl * rch, sh[1] + toA[1] / dl * rch];
  const k0 = raise * (1 - lower), ang = Math.atan2(toA[1], toA[0]);
  const via: [number, number] = [sh[0] + fd * 0.08 * H, sh[1] + 0.2 * H], k1 = Math.min(1, k0 * 2), k2 = Math.max(0, k0 * 2 - 1);
  const hp0: [number, number] = k0 < 0.5 ? [lerp(rest[0], via[0], smooth(k1)), lerp(rest[1], via[1], smooth(k1))] : [lerp(via[0], reachW[0], smooth(k2)), lerp(via[1], reachW[1], smooth(k2))];
  const hand0: HandT = { u: hp0[0], z: hp0[1], a: lerp(fd > 0 ? 0.5 : Math.PI - 0.5, ang, k0), grip: 'open' };
  // off arm: out for balance on a jump, straight up too for a vertical contest at the rim, low in a stance
  let hand1: HandT;
  if (df.mode === 'vertical') { const v = ramp(s, df.armUp + 0.04, df.armUp + 0.26) * (1 - lower); hand1 = { u: lerp(sh[0] + fd * 0.15 * H, sh[0] + fd * 0.05 * H, v), z: lerp(sh[1] - 0.22 * H, sh[1] + 0.33 * H, v), a: lerp(fd > 0 ? 0.6 : Math.PI - 0.6, Math.PI / 2 - fd * 0.1, v), grip: 'open' }; }
  else { const b = inAir ? 1 : J > 0 && s >= T1 ? 0.8 : 0.3; hand1 = { u: sh[0] + fd * lerp(0.1, -0.04, b) * H, z: sh[1] - lerp(0.22, 0.26, b) * H, a: fd > 0 ? lerp(0.4, -1.2, b) : Math.PI - lerp(0.4, -1.2, b), grip: 'open' }; }
  const elbow: [[number, number], [number, number]] = [[sh[0] + fd * 0.25 * H, sh[1] - 0.2 * H], [sh[0] + fd * 0.05 * H, sh[1] - 0.4 * H]];
  if (df.rimU != null) for (const h of [hand0, hand1]) { const lim = df.rimU - 0.9 - Math.max(0, Math.cos(h.a)) * SEG.hand * H; if (h.z > 8.3 && h.u > lim) h.u = lim; } // hands stay out of the ring and off the glass
  return { pel, lean, look, feet, hands: [hand0, hand1], elbow, shorts: inAir ? Math.sin(Math.PI * w) * 0.7 : 0 };
}

/** One foot of a defender on the floor, from a step planner run once over the whole play: a foot stays planted until the hips
 *  have moved too far from it, then takes a quick step to where the hips are going. Planted feet never slide, and a body that
 *  stops simply stops stepping. Before a jump both feet are brought under him. */
function stepFoot(df: DefSpec, s: number, k: number, pel: [number, number], H: number): FootT {
  void pel; const t = stepTable(df, H), i = clamp(Math.round((s + 4) * 120), 0, t.n - 1);
  return { u: t.u[k][i], z: t.z[k][i], pitch: t.p[k][i] };
}
const STEPS = new WeakMap<DefSpec, { n: number; u: number[][]; z: number[][]; p: number[][] }>();
function stepTable(df: DefSpec, H: number) {
  let T = STEPS.get(df); if (T) return T;
  const fd = df.fd, dt = 1 / 120, n = Math.round(10 / dt) + 1, base = [fd * 0.1 * H, fd * -0.09 * H], gather = df.J > 0 ? df.T0 - 0.22 : 1e9;
  const U = [new Array(n), new Array(n)], Z = [new Array(n), new Array(n)], Pp = [new Array(n), new Array(n)];
  const plant = [df.ground(-4) + base[0], df.ground(-4) + base[1]];
  let step: { k: number; from: number; to: number; t0: number; dur: number } | null = null;
  for (let i = 0; i < n; i++) {
    const s = -4 + i * dt, pu = df.ground(s), v = (df.ground(s + 0.05) - df.ground(s - 0.05)) / 0.1;
    const want = (k: number, ahead: number) => (s + ahead > gather ? df.ground(Math.min(df.T0, s + ahead)) + base[k] * 0.55 : df.ground(s + ahead) + base[k] + v * ahead * 0.5);
    if (step && s >= step.t0 + step.dur) { plant[step.k] = step.to; step = null; }
    if (!step) {
      const err = [0, 1].map((k) => Math.abs(plant[k] - want(k, 0)));
      const k = err[0] >= err[1] ? 0 : 1;
      if (err[k] > (s > gather ? 0.05 : 0.17) * H) { const dur = clamp(0.3 - Math.abs(v) * 0.012, 0.15, 0.3); step = { k, from: plant[k], to: want(k, dur), t0: s, dur }; }
    }
    for (let k = 0; k < 2; k++) {
      if (step && step.k === k) { const w = (s - step.t0) / step.dur, lift = clamp(0.05 + Math.abs(step.to - step.from) / H * 0.25, 0.05, 0.14) * H; U[k][i] = lerp(step.from, step.to, smooth(w)); Z[k][i] = SEG.ankle * H + Math.sin(Math.PI * w) * lift; Pp[k][i] = -0.3 * Math.sin(Math.PI * w); }
      else { U[k][i] = plant[k]; Z[k][i] = SEG.ankle * H; Pp[k][i] = 0; }
    }
    void pu;
  }
  T = { n, u: U, z: Z, p: Pp }; STEPS.set(df, T); return T;
}
