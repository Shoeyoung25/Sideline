// Copyright (c) 2026 Shuyang Fei. All rights reserved. Not licensed for use, copying or distribution; see LICENSE.
/* A body's joints from its facing, feet and action: two feet, knees, hips, shoulders, elbows and hands, a chest and a head,
   about fifteen points in feet. Built fresh each frame from the motion layer's Body, so it can be drawn from any camera.
   Horizontal reach is scaled by BODY_SCALE (bodies drawn a little bigger than life); heights stay true.
   The feet come from the motion layer, placed step by step (a planted foot never slides). Everything above them is posed from
   the action, and when the action changes the pose blends out of the last one over BLEND seconds, so a hand never jumps from
   the dribble to a pass and a crouch never snaps. Every pose is continuous through its own phase too (the shot's gather,
   rise and follow-through). */
import type { Action } from '@sl/contract';
import type { Body } from './motion';
import { BODY_SCALE } from './look';

export type V3 = [number, number, number];
export interface Joints {
  feet: V3[]; knees: V3[]; hips: V3[]; sh: V3[]; el: V3[]; hands: V3[];
  head: V3; chest: V3; F: [number, number]; S: [number, number]; shZ: number; hipZ: number; shW: number;
  ball: V3;        // where the ball sits if this body holds it
}

const CROUCH: Record<string, number> = { stance: 0.55, slide: 0.65, closeout: 0.4, screen: 0.35, dribble: 0.25, drive: 0.32, contest: 0.1, backpedal: 0.45, stun: 0.25, boxout: 0.55, post: 0.5, catch: 0.2, pass: 0.15 };
const LEAN: Record<string, number> = { run: 0.12, sprint: 0.2, drive: 0.22, cut: 0.16, closeout: -0.05, backpedal: -0.1, stun: -0.15 };
const OWN = new Set(['shoot', 'pass', 'catch', 'contest']); // actions with their own hands, ball or not
const SWING = new Set(['jog', 'run', 'sprint', 'cut', 'backpedal', 'idle', 'dribble', 'drive', 'stun']); // arms swing with the stride (an idle body that drifts walks)
const ss = (a: number, b: number, v: number) => { const u = Math.max(0, Math.min(1, (v - a) / (b - a))); return u * u * (3 - 2 * u); };
const L3 = (a: V3, b: V3, u: number): V3 => [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u];

/** The shooting hands through the motion (ap 0..1; release at 0.55): keyframes [ap, forward, side, height above the shoulders
 *  as a fraction of height], eased between, so the ball rises in one sweep from the gather to the release and the follow-through. */
const SHOT_KEYS: [number, number, number, number][] = [[0, 0.14, 0.3, -0.1], [0.3, 0.1, 0.27, 0.12], [0.55, 0.08, 0.25, 0.34], [0.68, 0.22, 0.22, 0.3], [1, 0.2, 0.22, 0.26]];
function shotHand(ap: number) {
  let k = 0; while (k < SHOT_KEYS.length - 2 && ap > SHOT_KEYS[k + 1][0]) k++;
  const a = SHOT_KEYS[k], b = SHOT_KEYS[k + 1], u = ss(a[0], b[0], ap);
  return [a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u, a[3] + (b[3] - a[3]) * u];
}

function pose(b: Body, st: Action | string, ap: number, dribble: number): Joints {
  const H = b.H, c = Math.cos(b.f), s = Math.sin(b.f), F: [number, number] = [c, s], S: [number, number] = [-s, c], z0 = b.z, K = BODY_SCALE;
  const at = (fw: number, sd: number, z: number): V3 => [b.x + (F[0] * fw + S[0] * sd) * K, b.y + (F[1] * fw + S[1] * sd) * K, z];
  let crouch = CROUCH[st] || 0; const lean = LEAN[st] || 0;
  if (st === 'shoot') crouch = ap < 0.3 ? 0.5 * Math.sin(ap / 0.3 * Math.PI / 2) : Math.max(0, 0.5 - (ap - 0.3) * 4);
  const hipZ = z0 + H * (0.53 - crouch * 0.11), shZ = z0 + H * (0.81 - crouch * 0.1), headZ = z0 + H * (0.935 - crouch * 0.1), shW = H * 0.125;
  const J: Joints = { feet: [], knees: [], hips: [], sh: [], el: [], hands: [], head: [0, 0, 0], chest: [0, 0, 0], F, S, shZ, hipZ, shW, ball: [0, 0, 0] };
  const mv = SWING.has(st as string) ? ss(0.8, 2.6, b.v) : 0, amp = Math.min(1, b.v / 9);
  const hw = b.hw == null ? (b.hold ? 1 : 0) : b.hw, dw = b.dw != null ? b.dw : st === 'dribble' || st === 'drive' ? 1 : ss(0.8, 2.6, b.v); // holding the ball; dribbling it
  for (let k = 0; k < 2; k++) {
    const sd = k ? 1 : -1;
    // the foot from the motion layer's steps (world feet), else under the hip
    const foot: V3 = b.ft ? [b.ft[k * 3], b.ft[k * 3 + 1], b.ft[k * 3 + 2]] : at(0, sd * H * 0.07, Math.max(0, z0 > 0 ? z0 - 0.1 : 0));
    const hip = at(lean * H * 0.15, sd * H * 0.07, hipZ);
    const knee: V3 = [(foot[0] + hip[0]) / 2 + F[0] * H * (0.06 + crouch * 0.08) * K, (foot[1] + hip[1]) / 2 + F[1] * H * (0.06 + crouch * 0.08) * K, (foot[2] + hip[2]) / 2 + 0.05];
    J.feet.push(foot); J.knees.push(knee); J.hips.push(hip);
    // the arm on this side swings against the leg on this side: forward when that foot is behind the body
    const fwd = Math.max(-1, Math.min(1, ((foot[0] - b.x) * F[0] + (foot[1] - b.y) * F[1]) / (H * 0.3 * K))), sw = -fwd;
    const sh = at(lean * H * 0.6, sd * shW, shZ); let hand: V3;
    if (st === 'shoot') { const q = shotHand(ap); hand = at(H * q[0], sd * q[1], shZ + H * q[2]); }
    else if (st === 'contest') hand = sd > 0 ? at(H * 0.16, sd * 0.2, shZ + H * 0.37) : at(H * 0.05, sd * H * 0.2, shZ - H * 0.05);
    else if (st === 'closeout') hand = sd > 0 ? at(H * 0.14, sd * 0.25, shZ + H * 0.3) : at(H * 0.05, sd * H * 0.22, shZ - H * 0.1);
    else if (st === 'stance' || st === 'slide' || st === 'backpedal') hand = at(H * 0.17, sd * H * 0.17, shZ - H * 0.14);
    else if (st === 'screen') hand = at(H * 0.12, -sd * H * 0.05, shZ - H * 0.14);
    else if (st === 'boxout') hand = at(-H * 0.02, sd * H * 0.26, shZ - H * 0.1);
    else if (st === 'post') hand = sd > 0 ? at(H * 0.12, sd * H * 0.15, shZ - H * 0.3) : at(-H * 0.12, sd * H * 0.22, shZ - H * 0.12);
    else if (st === 'pass') hand = at(H * (0.14 + 0.1 * Math.sin(Math.min(1, ap) * Math.PI)), sd * H * 0.09, shZ - H * 0.06);
    else if (st === 'catch') hand = at(H * 0.2, sd * H * 0.08, shZ - H * 0.08);
    else { const rest = at(0.05, sd * H * 0.15, shZ - H * 0.33), swing = at(sw * H * 0.12 * (0.6 + 0.75 * amp), sd * H * 0.105, shZ - H * 0.32); hand = L3(rest, swing, mv); } // arms swing close to the body, not out like a starfish (Dec 4 2026: at a full sprint the swing follows a stepping foot fast enough to jump 0.85 ft in a frame; 0.75 keeps it under)
    const up = st === 'pass' ? b.hi : st === 'catch' ? b.hic : 0; if (up) hand = L3(hand, at(H * 0.1, sd * H * 0.1, shZ + H * 0.28), up); // a lob, an overhead or a skip: thrown (or caught) over the head
    // the man with the ball: both hands on it standing, dribbling on the move (blending in as he gets it, out as he lets it go)
    if (hw > 0 && !OWN.has(st as string)) { const both = at(H * 0.2, sd * H * 0.08, shZ - H * 0.08), drib = sd > 0 ? at(H * 0.1, sd * H * 0.17, shZ - H * (0.3 + 0.08 * dribble)) : at(H * 0.16, sd * H * 0.2, shZ - H * 0.15); hand = L3(hand, L3(both, drib, dw), hw); }
    if (b.cel > 0) { const up = b.cel, ce = sd > 0 ? at(H * 0.05, sd * H * 0.22, shZ + H * 0.36) : at(H * 0.08, sd * H * 0.16, shZ + H * 0.2); hand = L3(hand, ce, up * up * (3 - 2 * up)); } // the scorer's arms go up
    const el: V3 = [(sh[0] + hand[0]) / 2 + S[0] * sd * 0.18 * K, (sh[1] + hand[1]) / 2 + S[1] * sd * 0.18 * K, (sh[2] + hand[2]) / 2 - 0.1];
    J.sh.push(sh); J.el.push(el); J.hands.push(hand);
  }
  J.head = at(lean * H * 0.7, 0, headZ); J.chest = at(lean * H * 0.45, 0, (hipZ + shZ) / 2 + 0.2);
  // the ball: over the head in a shot, bouncing off the floor in a dribble, at the chest otherwise
  if (st === 'shoot') { const h = J.hands[1], g = J.hands[0]; J.ball = [(h[0] + g[0]) / 2 + F[0] * 0.15 * K, (h[1] + g[1]) / 2 + F[1] * 0.15 * K, Math.max(h[2], g[2]) + 0.3]; }
  else {
    // in both hands (catching, passing, standing with it), else at the chest; a dribble bounces off the floor from the right hand
    const hm = L3(J.hands[0], J.hands[1], 0.5), two: V3 = [hm[0] + F[0] * 0.15 * K, hm[1] + F[1] * 0.15 * K, hm[2]], chest: V3 = [J.chest[0] + F[0] * 0.75 * K, J.chest[1] + F[1] * 0.75 * K, J.chest[2]];
    const h = J.hands[1], bounce: V3 = [h[0] + F[0] * 0.25 * K, h[1] + F[1] * 0.25 * K, 0.45 + (h[2] - 0.45) * (1 - dribble)];
    const d = OWN.has(st as string) ? 0 : dw * hw; // a ball just caught is in both hands before it goes to the floor
    J.ball = st === 'catch' || st === 'pass' ? two : L3(L3(chest, two, hw), bounce, d);
  }
  return J;
}

/** a moved toward b by u (in place on a). */
function mix(a: Joints, b: Joints, u: number): Joints {
  const m = (x: V3[], y: V3[]) => x.map((p, k) => L3(p, y[k], u));
  return { feet: a.feet, knees: m(a.knees, b.knees), hips: m(a.hips, b.hips), sh: m(a.sh, b.sh), el: m(a.el, b.el), hands: m(a.hands, b.hands), head: L3(a.head, b.head, u), chest: L3(a.chest, b.chest, u),
    F: a.F, S: a.S, shZ: a.shZ + (b.shZ - a.shZ) * u, hipZ: a.hipZ + (b.hipZ - a.hipZ) * u, shW: a.shW, ball: L3(a.ball, b.ball, u) };
}

export function rig(b: Body, dribble: number): Joints {
  let J = pose(b, b.act, b.ap, dribble);
  // the blend chain (oldest last): fold the older poses in by their weights
  if (b.mix && b.mix.length > 1) { let acc = b.mix[0].w; for (let k = 1; k < b.mix.length; k++) { const m = b.mix[k]; if (m.w <= 0) continue; acc += m.w; J = mix(J, pose(b, m.act, m.ap, dribble), m.w / acc); } }
  // the scorer celebrating stands up out of whatever he was doing
  if (b.cel > 0 && b.act !== 'idle') J = mix(J, pose(b, 'idle', 0, dribble), Math.min(1, b.cel));
  return J;
}

/** Where the ball sits for a holder this frame (worked out with the pose: see Joints.ball). */
export function ballInHands(_b: Body, J: Joints, _dribble: number): V3 { return J.ball; }
