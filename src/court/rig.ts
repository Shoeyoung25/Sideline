/* A body's joints from its facing, gait and action: two feet, knees, hips, shoulders, elbows and hands, a chest and a head,
   about fifteen points in feet. Built fresh each frame from the motion layer's Body, so it can be drawn from any camera.
   Horizontal reach is scaled by BODY_SCALE (bodies drawn a little bigger than life); heights stay true. */
import type { Body } from './motion';
import { BODY_SCALE } from './look';

export type V3 = [number, number, number];
export interface Joints {
  feet: V3[]; knees: V3[]; hips: V3[]; sh: V3[]; el: V3[]; hands: V3[];
  head: V3; chest: V3; F: [number, number]; S: [number, number]; shZ: number; hipZ: number; shW: number;
}

const CROUCH: Record<string, number> = { stance: 0.55, slide: 0.65, closeout: 0.4, screen: 0.35, dribble: 0.25, drive: 0.32, contest: 0.1, backpedal: 0.45, stun: 0.25, boxout: 0.55, post: 0.5, catch: 0.2, pass: 0.15 };
const LEAN: Record<string, number> = { run: 0.12, sprint: 0.2, drive: 0.22, cut: 0.16, closeout: -0.05, backpedal: -0.1, stun: -0.15 };

export function rig(b: Body, dribble: number): Joints {
  const H = b.H, c = Math.cos(b.f), s = Math.sin(b.f), F: [number, number] = [c, s], S: [number, number] = [-s, c], st = b.act, ph = b.gp, z0 = b.z, K = BODY_SCALE;
  const at = (fw: number, sd: number, z: number): V3 => [b.x + (F[0] * fw + S[0] * sd) * K, b.y + (F[1] * fw + S[1] * sd) * K, z];
  let crouch = CROUCH[st] || 0; const lean = LEAN[st] || 0;
  if (st === 'shoot') crouch = b.ap < 0.3 ? 0.5 * Math.sin(b.ap / 0.3 * Math.PI / 2) : Math.max(0, 0.5 - (b.ap - 0.3) * 4);
  const hipZ = z0 + H * (0.53 - crouch * 0.11), shZ = z0 + H * (0.81 - crouch * 0.1), headZ = z0 + H * (0.935 - crouch * 0.1), shW = H * 0.125;
  const J: Joints = { feet: [], knees: [], hips: [], sh: [], el: [], hands: [], head: [0, 0, 0], chest: [0, 0, 0], F, S, shZ, hipZ, shW };
  const moving = !(st === 'idle' || st === 'stance' || st === 'screen' || st === 'shoot' || st === 'contest' || st === 'boxout' || st === 'post' || st === 'catch' || st === 'pass'), amp = Math.min(1, b.v / 9);
  const still = b.v < 1.2;
  for (let sd = -1; sd <= 1; sd += 2) {
    let fx = 0, fy = sd * H * 0.07, lift = 0; const sw = Math.sin(ph + (sd > 0 ? 0 : Math.PI));
    if (st === 'slide') { fy = sd * H * (0.15 + 0.06 * Math.sin(ph)); lift = Math.max(0, Math.sin(ph * 2 + (sd > 0 ? 0 : 1.5))) * 0.25; }
    else if (st === 'stance' || st === 'screen' || st === 'boxout' || st === 'post') fy = sd * H * 0.15;
    else if (st === 'shoot' || st === 'contest') { fy = sd * H * 0.08; fx = sd * 0.15; }
    else if (moving && !still) { fx = sw * H * (0.16 + 0.1 * amp); lift = Math.max(0, Math.cos(ph + (sd > 0 ? 0 : Math.PI))) * (0.25 + 0.45 * amp); }
    const foot = at(fx + lean * H * 0.3, fy, Math.max(0, z0 > 0 ? z0 - 0.1 : 0) + lift), hip = at(lean * H * 0.15, sd * H * 0.07, hipZ);
    const knee: V3 = [(foot[0] + hip[0]) / 2 + F[0] * H * (0.06 + crouch * 0.08) * K, (foot[1] + hip[1]) / 2 + F[1] * H * (0.06 + crouch * 0.08) * K, (foot[2] + hip[2]) / 2 + 0.05];
    J.feet.push(foot); J.knees.push(knee); J.hips.push(hip);
    const sh = at(lean * H * 0.6, sd * shW, shZ); let hand: V3;
    if (b.cel > 0) { const up = b.cel; hand = sd > 0 ? at(H * 0.05, sd * H * (0.18 + 0.04 * up), shZ + H * (0.36 * up - 0.3 * (1 - up))) : at(H * 0.08, sd * H * 0.16, shZ + H * (0.2 * up - 0.3 * (1 - up))); }
    else if (st === 'shoot') { const a = b.ap; hand = a < 0.3 ? at(H * 0.12, sd * 0.3, shZ - H * 0.08 + a * H * 0.3) : a < 0.55 ? at(H * 0.08, sd * 0.25, shZ + H * 0.34) : at(H * 0.22, sd * 0.22, shZ + H * 0.3); }
    else if (st === 'contest') hand = sd > 0 ? at(H * 0.16, sd * 0.2, shZ + H * 0.37) : at(H * 0.05, sd * H * 0.2, shZ - H * 0.05);
    else if (st === 'closeout') hand = sd > 0 ? at(H * 0.14, sd * 0.25, shZ + H * 0.3) : at(H * 0.05, sd * H * 0.22, shZ - H * 0.1);
    else if (st === 'stance' || st === 'slide' || st === 'backpedal') hand = at(H * 0.17, sd * H * 0.17, shZ - H * 0.14);
    else if (st === 'screen') hand = at(H * 0.12, -sd * H * 0.05, shZ - H * 0.14);
    else if (st === 'boxout') hand = at(-H * 0.02, sd * H * 0.26, shZ - H * 0.1);
    else if (st === 'post') hand = sd > 0 ? at(H * 0.12, sd * H * 0.15, shZ - H * 0.3) : at(-H * 0.12, sd * H * 0.22, shZ - H * 0.12);
    else if (st === 'pass') hand = at(H * (0.14 + 0.16 * Math.sin(Math.min(1, b.ap) * Math.PI)), sd * H * 0.09, shZ - H * 0.06);
    else if (st === 'catch') hand = at(H * 0.2, sd * H * 0.08, shZ - H * 0.08);
    else if (b.hold && (st === 'dribble' || st === 'drive' || st === 'idle')) hand = sd > 0 ? at(H * 0.1, sd * H * 0.17, shZ - H * (0.3 + 0.08 * dribble)) : at(H * 0.16, sd * H * 0.2, shZ - H * 0.15);
    else if (moving && !still) hand = at(-sw * H * 0.12 * (0.6 + amp), sd * H * 0.105, shZ - H * 0.32); // arms swing close to the body, not out like a starfish
    else hand = at(0.05, sd * H * 0.15, shZ - H * 0.33);
    const el: V3 = [(sh[0] + hand[0]) / 2 + S[0] * sd * 0.18 * K, (sh[1] + hand[1]) / 2 + S[1] * sd * 0.18 * K, (sh[2] + hand[2]) / 2 - 0.1];
    J.sh.push(sh); J.el.push(el); J.hands.push(hand);
  }
  J.head = at(lean * H * 0.7, 0, headZ); J.chest = at(lean * H * 0.45, 0, (hipZ + shZ) / 2 + 0.2);
  return J;
}

/** Where the ball sits for a holder this frame: bouncing off the floor in a dribble, at the chest otherwise, over the head
 *  in a shot. dribble: 0..1 position in the bounce (0 in the hand, 1 on the floor). */
export function ballInHands(b: Body, J: Joints, dribble: number): V3 {
  const st = b.act, K = BODY_SCALE;
  if (st === 'shoot') { const h = J.hands[1], g = J.hands[0]; return [(h[0] + g[0]) / 2 + J.F[0] * 0.15 * K, (h[1] + g[1]) / 2 + J.F[1] * 0.15 * K, Math.max(h[2], g[2]) + 0.3]; }
  if (st === 'dribble' || st === 'drive' || (st === 'idle' && b.v > 1.2)) { const h = J.hands[1]; return [h[0] + J.F[0] * 0.25 * K, h[1] + J.F[1] * 0.25 * K, 0.45 + (h[2] - 0.45) * (1 - dribble)]; }
  return [J.chest[0] + J.F[0] * 0.75 * K, J.chest[1] + J.F[1] * 0.75 * K, J.chest[2]];
}
