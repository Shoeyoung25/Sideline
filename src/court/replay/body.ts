// Copyright (c) 2026 Shuyang Fei. All rights reserved. Not licensed for use, copying or distribution; see LICENSE.
/* The replay body: proportions, the pose a motion asks for (targets), and the joints solved from it.
   Side view. u runs along the shot (shooter to rim), z is up, v is depth (away from the camera). A body faces +u (fd = 1)
   or -u (fd = -1). "Near" limbs are on the camera side. Lengths are fractions of height H (ft), from adult anthropometry
   (Drillis & Contini segment ratios), rounded. */
import { clamp, ik } from './math';

export const SEG = {
  thigh: 0.245, shin: 0.25, ankle: 0.04, foot: 0.152, // hip to ankle 0.495, ankle off the floor 0.04
  pelvis: 0.535,                                      // standing hip height
  torso: 0.282,                                       // hip to shoulder line
  neck: 0.085, head: 0.064,                           // shoulder line to head centre, head radius
  upper: 0.188, fore: 0.152, hand: 0.105,
};
export const LEG = SEG.thigh + SEG.shin;
export const ARM = SEG.upper + SEG.fore;

export type Grip = 'ball' | 'open' | 'fist' | 'rim';
/** A wrist target: where the wrist goes, which way the fingers point (radians, world, measured from +u toward +z) and the hand shape. */
export interface HandT { u: number; z: number; a: number; grip: Grip }
/** An ankle target, with the foot's pitch (0 flat, negative = toes pointed down, in the body's own forward sense). */
export interface FootT { u: number; z: number; pitch: number }

/** What a motion asks of the body at one instant. Index 0 is the near (camera side) limb, 1 the far one. */
export interface Drive {
  pel: [number, number];       // hip centre (u, z)
  lean: number;                // trunk lean, radians forward of vertical (in the body's forward sense)
  look: [number, number];      // the point the eyes are on
  feet: [FootT, FootT];
  hands: [HandT, HandT];
  elbow: [[number, number], [number, number]]; // a point each elbow bends toward
  shorts?: number;             // shorts flare in the air, 0..1
}

export interface Limb { a: [number, number]; b: [number, number]; c: [number, number] } // root, middle, end
export interface Joints {
  fd: 1 | -1; H: number;
  pel: [number, number]; sh: [number, number]; neck: [number, number]; head: [number, number]; headAng: number; lean: number;
  legs: [Limb, Limb]; feet: [FootT, FootT]; toes: [[number, number], [number, number]];
  arms: [Limb, Limb]; hands: [HandT, HandT]; tips: [[number, number], [number, number]];
  shorts: number;
}

/** Solve the joints for a drive. Knees bend forward, elbows toward their hints; every limb is clamped to its real length. */
export function solve(d: Drive, H: number, fd: 1 | -1): Joints {
  const sl = Math.sin(d.lean) * fd, cl = Math.cos(d.lean);
  const pel = d.pel, sh: [number, number] = [pel[0] + sl * SEG.torso * H, pel[1] + cl * SEG.torso * H];
  const neck: [number, number] = [sh[0] + sl * 0.03 * H, sh[1] + cl * 0.03 * H];
  // the head looks at its target, within what a neck allows
  const lookAng = Math.atan2(d.look[1] - neck[1], (d.look[0] - neck[0]) * fd);
  const tilt = clamp(lookAng, -0.55, 0.75) * 0.75;
  const head: [number, number] = [neck[0] + sl * SEG.neck * H + fd * 0.012 * H, neck[1] + SEG.neck * H * cl];
  const legs: Limb[] = [], toes: [number, number][] = [], feet: FootT[] = [];
  for (let k = 0; k < 2; k++) {
    const f = d.feet[k], hip: [number, number] = [pel[0] + fd * (k ? -0.012 : 0.012) * H, pel[1]];
    // keep the ankle within reach of the hip (the leg straightens rather than stretches)
    const L1 = SEG.thigh * H, L2 = SEG.shin * H, dx = f.u - hip[0], dz = f.z - hip[1], dd = Math.hypot(dx, dz), mx = (L1 + L2) * 0.999;
    const an: [number, number] = dd > mx ? [hip[0] + dx * mx / dd, hip[1] + dz * mx / dd] : [f.u, f.z];
    const knee = ik(hip[0], hip[1], an[0], an[1], L1, L2, hip[0] + fd * H, (hip[1] + an[1]) / 2);
    legs.push({ a: hip, b: knee, c: an });
    const pa = f.pitch; feet.push({ u: an[0], z: an[1], pitch: pa });
    toes.push([an[0] + fd * Math.cos(pa) * SEG.foot * H * 0.78, an[1] + Math.sin(pa) * SEG.foot * H * 0.78 - SEG.ankle * H * 0.6 * Math.cos(pa)]);
  }
  const arms: Limb[] = [], tips: [number, number][] = [];
  for (let k = 0; k < 2; k++) {
    const h = d.hands[k], s0: [number, number] = [sh[0] + fd * (k ? -0.01 : 0.01) * H, sh[1]];
    const L1 = SEG.upper * H, L2 = SEG.fore * H, dx = h.u - s0[0], dz = h.z - s0[1], dd = Math.hypot(dx, dz), mx = (L1 + L2) * 0.999;
    const wr: [number, number] = dd > mx ? [s0[0] + dx * mx / dd, s0[1] + dz * mx / dd] : [h.u, h.z];
    const el = ik(s0[0], s0[1], wr[0], wr[1], L1, L2, d.elbow[k][0], d.elbow[k][1]);
    arms.push({ a: s0, b: el, c: wr });
    tips.push([wr[0] + Math.cos(h.a) * SEG.hand * H, wr[1] + Math.sin(h.a) * SEG.hand * H]);
  }
  return { fd, H, pel, sh, neck, head, headAng: tilt, lean: d.lean, legs: legs as [Limb, Limb], feet: feet as [FootT, FootT], toes: toes as [[number, number], [number, number]],
    arms: arms as [Limb, Limb], hands: [{ ...d.hands[0], u: arms[0].c[0], z: arms[0].c[1] }, { ...d.hands[1], u: arms[1].c[0], z: arms[1].c[1] }], tips: tips as [[number, number], [number, number]], shorts: d.shorts || 0 };
}

/** Where the ball sits for a hand holding it: on the palm, on the side the palm faces (fingers rotated a quarter turn toward
 *  the body's forward-up). Used in reverse to place the wrist under a ball. */
export function palmNormal(a: number, fd: 1 | -1): [number, number] {
  const b = a - fd * Math.PI / 2; return [Math.cos(b), Math.sin(b)];
}
