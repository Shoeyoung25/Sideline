// Copyright (c) 2026 Shuyang Fei. All rights reserved. Not licensed for use, copying or distribution; see LICENSE.
/* From one engine shot (event contract Flight + the two players' tracks) to a replay plan: who is in it, which motion,
   their timings, the ball's whole path (in the hands, the flight, the rim, the net, the floor) and the net's motion.
   Everything is worked out once, up front, so the replay can be scrubbed and always looks the same.

   The shot frame: u along the floor from the shooter's release spot to the rim, v sideways (away from the camera), z up.
   The camera sits on the side away from the defender, so the defender is always a little behind the shooter in depth
   and the shooter's right (shooting) side faces the camera. */
import type { Flight, ShotResult } from '../../contract';
import { solve, LEG, SEG } from './body';
import { BALL_R, BOARD_GAP, G, RIM_R, RIM_Z, clamp, hash01, hyp, lerp, ramp } from './math';
import { airTime, defenderAt, dunkSpec, jumperSpec, landTime, layupSpec, shooterAt, type DefSpec, type Kind, type ShooterSpec } from './motion';

/** One player as the replay needs him. hgt in inches (as the roster gives it). */
export interface Who { name: string; hgt: number; team: number; num?: number; mine?: boolean }
/** A player's samples around the shot: [t, x, y, facing, action, phase] (court feet, contract time). */
export type Track = [number, number, number, number, string, number, ...number[]][];
export interface ShotInput { flight: Flight; seed: number; shooter: Who; contest: Who | null; blocker?: Who | null; tracks: { shooter: Track; contest: Track | null } }

export interface BallSample { s: number; u: number; v: number; z: number; a: number; held: boolean }
export interface Contact { s: number; kind: 'front' | 'back' | 'board' | 'floor' | 'block' | 'body'; speed: number; u: number }
export interface Plan {
  input: ShotInput; kind: Kind; result: ShotResult; shown: ShotResult; make: boolean; blocked: boolean;
  D: number; sp: ShooterSpec; df: DefSpec | null; dv: number;   // defender depth (ft behind the shot line)
  s0: number; s1: number; sRim: number; sLand: number;          // replay window, ball at the rim, shooter lands
  ball: BallSample[]; contacts: Contact[];
  rimDip: (s: number) => number;                                // front-rim flex (dunk)
  net: Float32Array; netT0: number; netN: number;               // net node positions per step from netT0
  notes: string[];                                              // what the planner had to adjust (review aid)
}

const HZ = 480;
export const NET = { strings: 16, nodes: 7, len: 1.45, bottomR: 0.43, hz: 240 };

export function plan(inp: ShotInput): Plan {
  const f = inp.flight, sh = f.shot!, notes: string[] = [];
  const ox = f.fx, oy = f.fy, D0 = hyp(f.tx - ox, f.ty - oy), ex = (f.tx - ox) / (D0 || 1), ey = (f.ty - oy) / (D0 || 1);
  const D = Math.max(D0, 1.2);
  const toU = (x: number, y: number) => (x - ox) * ex + (y - oy) * ey, toV = (x: number, y: number) => -(x - ox) * ey + (y - oy) * ex;
  const kind: Kind = sh.label === 'dunk' ? 'dunk' : sh.type === 'rim' ? 'layup' : 'jumper';
  const H = inp.shooter.hgt / 12, blocked = sh.result === 'blocked';
  // approach speed along the shot line in the half second before the release (layups and dunks)
  const T = inp.tracks.shooter, at = (tr: Track, t: number) => { let best = tr[0]; for (const r of tr) if (Math.abs(r[0] - t) < Math.abs(best[0] - t)) best = r; return best; };
  const a0 = at(T, f.t0 - 0.45), a1 = at(T, f.t0 - 0.15), vg = Math.abs(toU(a1[1], a1[2]) - toU(a0[1], a0[2])) / Math.max(0.1, a1[0] - a0[0]);
  let sp: ShooterSpec;
  if (kind === 'dunk') { sp = dunkSpec(H, D, Math.max(vg, 10)); sp.pel0 = D - 0.4 - 0.105 * H; if (sp.pel0 > D - 1.0) sp.pel0 = D - 1.0; }
  else if (kind === 'layup') { sp = layupSpec(H, D, Math.max(vg, 9)); const b = shooterAt(sp, -1e-4, [D, RIM_Z]).ball; if (b && b[0] > D - 1.8) { sp.pel0 = D - 1.8 - b[0]; notes.push('layup released ' + (-sp.pel0).toFixed(2) + ' ft further out to clear the front of the rim'); } }
  else sp = jumperSpec(H, D, sh.contestBy >= 0 && sh.openFt < 5, sh.type === 'three');
  if (blocked) sp.hangTo = 0;
  const rim: [number, number] = [D, RIM_Z];

  // ---- the defender (contester or blocker)
  const dWho = inp.contest, dTr = inp.tracks.contest;
  let df: DefSpec | null = null, dv = 0;
  if (dWho && dTr && dTr.length) {
    const r0 = at(dTr, f.t0), vRaw = toV(r0[1], r0[2]), mirror = vRaw < 0 ? -1 : 1;
    dv = Math.abs(vRaw);
    const Hd = dWho.hgt / 12;
    // ground path: his u along the shot line, smoothed; he stops moving shortly after he lands (no gliding)
    const pts = dTr.map((r) => [r[0] - f.t0, toU(r[1], r[2])] as [number, number]);
    const g0 = (s: number) => { const k = Math.max(0, Math.min(pts.length - 1, Math.round((s - pts[0][0]) * 30))); const i = Math.floor((s - pts[0][0]) * 30), u = (s - pts[0][0]) * 30 - i; const A = pts[clamp(i, 0, pts.length - 1)], B = pts[clamp(i + 1, 0, pts.length - 1)]; void k; return lerp(A[1], B[1], clamp(u, 0, 1)); };
    const uRel = g0(0), fd: 1 | -1 = uRel > 0.3 ? -1 : uRel < -0.3 ? 1 : -1; // he faces the shooter
    const close = Math.abs(hyp(uRel, dv));
    const mode: DefSpec['mode'] = kind !== 'jumper' ? 'vertical' : close < 5.2 || blocked ? 'jump' : 'hand';
    let J = mode === 'hand' ? 0 : mode === 'vertical' ? clamp(1.5 + (7.2 - Hd) * 0.3, 1.3, 2.3) : clamp(1.2 + (7 - Hd) * 0.3, 1.0, 1.8);
    let T0d = mode === 'vertical' ? sp.T0 + 0.06 : -0.12;
    // the body must not reach the shooter: keep at least a torso's width between them along the line when they are in line
    const minGap = (fd < 0 ? 2.8 : 1.9) + (dv < 1.4 ? 0.3 : 0); // about an arm's length: closer and their arms and heads would cross // face to face in profile, closer than this and the heads would touch
    // keep him a body's width off the shooter at every instant (the shooter's path wins), and out from under the net
    const shU = (s: number) => shooterAt(sp, s, rim).d.pel[0];
    // no room between the shooter and the rim for him: he contests from beside the shooter instead (further off the line)
    // is there room for him between the shooter and the rim for the whole play? if not he contests from beside the shooter,
    // further off the line in depth (an arm's length of floor between them cannot be kept under the basket)
    let maxSu = -1e9; for (let s = -1.2; s < sp.T1 + 0.8; s += 0.05) maxSu = Math.max(maxSu, shU(s));
    const side = fd < 0 && D - 0.3 - maxSu < minGap;
    if (side) { dv = Math.max(dv, 2.4); notes.push('defender contests from the side (no room under the rim)'); }
    const keep = (s: number, u: number) => {
      const su = shU(s);
      // beside him and a step ahead, still facing him; once he is down he steps on under the rim, out of the shooter's face
      if (side) { const off = df && df.J > 0 ? ramp(s, df.T1 + 0.05, df.T1 + 0.55) : 0; return Math.max(Math.min(u, D - 0.5 + 2 * off), su + 0.3 + 2.3 * off); }
      if (fd < 0) { u = Math.max(u, su + minGap); if (u > D - 1.3 && su + minGap < D - 1.3) u = D - 1.3; }
      else u = Math.min(u, su - minGap);
      return u;
    };
    const ground = (s: number) => keep(s, g0(Math.min(s, 0.9)));
    if (dv < 0.9) { notes.push('defender moved ' + (0.9 - dv).toFixed(2) + ' ft off the shot line for depth'); dv = 0.9; }
    void mirror;
    df = { H: Hd, fd, mode, T0: T0d, T1: T0d + (J > 0 ? airTime(J) : 0), J, ground, keep, rimU: D, aim: () => [0, 0], armUp: mode === 'vertical' ? sp.T0 : -0.32 };
  }

  // ---- the ball in the hands up to the release (or the block)
  const ball: BallSample[] = [], contacts: Contact[] = [];
  const sStart = kind === 'jumper' ? -0.85 : sp.T0 - 0.5;
  const held = (s: number) => shooterAt(sp, s, rim).ball;
  let rel = held(-1e-4) || [D - 0.4, 10.65];
  const relS = 0;
  // velocity of the ball at release, from the hand path (used for the block deflection and to sanity check the flight)
  const relPrev = held(-1 / 60) || rel;
  const vHand: [number, number] = [(rel[0] - relPrev[0]) * 60, (rel[1] - relPrev[1]) * 60];
  void vHand;

  // ---- the flight and what happens at the rim: aim so a real bounce gives the engine's result
  const spin0 = 2.4 * 2 * Math.PI; // backspin, rev/s (positive = top of the ball turning back toward the shooter)
  let sim = null as unknown as Sim, chosenAim = 0, start: State | null = null; // always set by the flight search below
  let blockAt = NaN, blockPt: [number, number] = [0, 0];
  if (blocked) {
    blockAt = kind === 'dunk' ? -0.06 : -0.03; // stuffed at the top of the release, away from the net
    sp.blockAt = blockAt;
    const p = kind === 'dunk' ? (held(blockAt) || rel) : flightPoint(rel, D, aimApex(kind, rel[1], D, sh.type), 0, blockAt);
    blockPt = [p[0], p[1]];
    const dir = df ? -df.fd : 1, hsh = hash01(inp.seed, f.id);
    start = { s: blockAt, u: p[0], z: p[1], vu: -dir * (9 + 4 * hsh), vz: 2.5 + 3 * hsh, vv: (hsh - 0.5) * 6, w: -dir * 30 };
    sim = simulate(start, D, () => 0, false, 'block', sp.blockAt + 3.5);
    contacts.push({ s: blockAt, kind: 'block', speed: 12, u: p[0] });
  } else {
    const desired = sh.result, cands: { aim: number; sim: Sim; st: State }[] = [];
    const list: number[] = []; if (desired === 'airball') for (let a = -1.5; a >= -3.6; a -= 0.05) list.push(a); else for (let a = 0; a <= 1.35; a += 0.02) { list.push(a); if (a) list.push(-a); }
    const startS = kind === 'dunk' ? 0 : relS;
    for (const aim of list) {
      const s0 = kind === 'dunk' ? dunkStart(rel, D) : launch(rel, D + aim, aimApex(kind, rel[1], D, sh.type), startS, spin0);
      const r = simulate(s0, D, () => 0, kind === 'dunk', desired, s0.s + 4.5);
      if (kind === 'dunk' ? r.inn === sh.make && r.clean : fits(r, desired)) { cands.push({ aim, sim: r, st: s0 }); if (desired === 'swish' || kind === 'dunk' || cands.length >= 6) break; }
      if (kind === 'dunk') break;
    }
    if (!cands.length) { // nothing gave exactly that: take the closest kind of outcome and say so
      notes.push('no aim gave ' + desired + '; used nearest outcome');
      for (const strict of [true, false]) { for (const aim of list) { const s0 = kind === 'dunk' ? dunkStart(rel, D) : launch(rel, D + aim, aimApex(kind, rel[1], D, sh.type), startS, spin0); const r = simulate(s0, D, () => 0, kind === 'dunk', desired, s0.s + 4.5); if (r.inn === sh.make && (!strict || (r.clean && r.contacts.filter((c) => c.kind !== 'floor').length <= 4))) { cands.push({ aim, sim: r, st: s0 }); break; } } if (cands.length) break; }
    }
    if (desired === 'rim-in') cands.sort((a, b) => (a.sim.first === 'board' ? 1 : 0) - (b.sim.first === 'board' ? 1 : 0));
    const pick = cands.length ? cands[Math.floor(hash01(inp.seed, f.id * 7 + 3) * Math.min(cands.length, desired === 'swish' ? 1 : 4))] : null;
    if (pick) { sim = pick.sim; chosenAim = pick.aim; start = pick.st; }
    if (!sim) { for (const a of sh.make ? [0] : [-0.62, -0.7, 0.62, -0.8, 0.7]) { start = launch(rel, D + a, aimApex(kind, rel[1], D, sh.type), startS, spin0); sim = simulate(start, D, () => 0, false, desired, 4.5); if (sim.inn === sh.make) break; } notes.push('fallback flight'); }
  }
  void chosenAim;
  const sRelease = blocked ? blockAt : 0;
  // the defender's aim: the ball near its highest point in his reach, kept clear of it unless he blocks it
  if (df) {
    const D_ = df, ballAt = (s: number): [number, number] => s < sRelease ? (held(s) || rel) : sampleAt(sim!, s);
    if (blocked) {
      // time his jump so the top of his reach is the block point
      const H2 = D_.H, standReach = (SEG.pelvis + SEG.torso) * H2 + 0.35 * H2 + 0.03 * H2;
      D_.J = clamp(blockPt[1] - standReach + 0.25, 0.9, 3.2);
      const a = airTime(D_.J); D_.T0 = blockAt - a * 0.45; D_.T1 = D_.T0 + a; D_.armUp = D_.T0 - 0.2; D_.mode = 'jump';
      const off = -D_.fd * 0.0; D_.aim = () => [blockPt[0] + off - D_.fd * BALL_R * 0.6, blockPt[1] + 0.05];
      // he has to be close enough to reach it
      const reachU = blockPt[0] - D_.fd * 0.25 * H2, g1 = D_.ground; D_.ground = (s) => D_.keep!(s, s < D_.T0 - 0.5 ? g1(s) : lerp(g1(s), reachU, ramp(s, D_.T0 - 0.5, D_.T0)));
    } else {
      let off: [number, number] = [0, 0];
      const base = (s: number): [number, number] => { const b = ballAt(clamp(s, -0.15, 0.3)); return [b[0] - D_.fd * 0.0 + off[0], b[1] + off[1]]; };
      D_.aim = (s) => { const b = base(Math.min(s + 0.25, 0.25)); return [b[0] - (-D_.fd) * 1.0, b[1] + 0.2]; }; // where the ball is going, a hand's width off it
      // clearance: the hand (palm to fingertips) never comes within a ball radius plus a hand's thickness of the ball
      for (let it = 0; it < 24; it++) {
        let worst = 1e9, ws = 0, wv: [number, number] = [0, 0];
        for (let s = Math.max(sStart, D_.armUp); s < Math.min(sim.s1, D_.T1 + 0.6); s += 1 / 120) {
          const b = ballAt(s), j = solve(defenderAt(D_, s, b), D_.H, D_.fd), hd = j.arms[0].c, tp = j.tips[0];
          for (const q of [hd, tp, [(hd[0] + tp[0]) / 2, (hd[1] + tp[1]) / 2] as [number, number]]) {
            const d = hyp(q[0] - b[0], q[1] - b[1]); if (d < worst) { worst = d; ws = s; wv = [q[0] - b[0], q[1] - b[1]]; }
            if (dv < 1.4) { const sj = solve(shooterAt(sp, s, rim).d, H, 1), hh: [number, number] = [sj.head[0], sj.head[1]], dh = hyp(q[0] - hh[0], q[1] - hh[1]) - (0.065 * H + 0.45) + BALL_R + 0.32; if (dh < worst) { worst = dh; ws = s; wv = [q[0] - hh[0], Math.abs(q[1] - hh[1]) + 0.3]; } } // and off the shooter's head
          }
        }
        const need = BALL_R + 0.32;
        if (worst >= need) break;
        const l = hyp(wv[0], wv[1]) || 1, push = need - worst + 0.05; void ws;
        off = [off[0] + wv[0] / l * push, off[1] + wv[1] / l * push];
        if (it === 23) notes.push('contest hand clearance ' + worst.toFixed(2) + ' ft');
      }
    }
  }
  // ---- once the ball is past the rim (or off the blocker's hand) it bounces off bodies instead of passing through them
  {
    const from = blocked ? blockAt + 0.12 : kind === 'dunk' ? 0.12 : Math.max(sim.rimAt, 0) + 0.04;
    const bodies = (s: number): Circle[] => {
      const out: Circle[] = [], b = sampleAt(sim0, s);
      const add = (j: ReturnType<typeof solve>, v: number) => { const H2 = j.H, mid: [number, number] = [(j.pel[0] + j.sh[0]) / 2, (j.pel[1] + j.sh[1]) / 2];
        out.push({ u: j.head[0], z: j.head[1], r: 0.08 * H2, v }, { u: mid[0], z: mid[1], r: 0.12 * H2, v }, { u: j.sh[0], z: j.sh[1], r: 0.08 * H2, v }, { u: j.pel[0], z: j.pel[1], r: 0.1 * H2, v });
        for (const a of j.arms) out.push({ u: a.c[0], z: a.c[1], r: 0.045 * H2, v }, { u: (a.b[0] + a.c[0]) / 2, z: (a.b[1] + a.c[1]) / 2, r: 0.04 * H2, v });
        for (const l of j.legs) out.push({ u: l.b[0], z: l.b[1], r: 0.06 * H2, v }); };
      add(solve(shooterAt(sp, s, rim).d, H, 1), 0);
      if (df) add(solve(defenderAt(df, s, b), df.H, df.fd), dv);
      return out;
    };
    const sim0 = sim, again = simulate(start!, D, () => 0, kind === 'dunk', blocked ? 'block' : sh.result, sim.s1, { from, at: bodies });
    if (again.inn === sim.inn) sim = again; else notes.push('a body bounce would have changed the result; kept the clean path');
  }
  contacts.push(...sim.contacts);
  // ---- the full ball track
  for (let s = sStart; s <= sim.s1 + 1e-9; s += 1 / HZ) {
    if (s < sRelease) { const o = shooterAt(sp, s, rim); const b = o.ball || rel; ball.push({ s, u: b[0], v: 0, z: b[1], a: o.ballAng, held: true }); }
    else { const p = sampleFull(sim, s); ball.push({ s, u: p[0], v: p[1], z: p[2], a: p[3], held: false }); }
  }
  const sRim = sim.rimAt > -1e8 ? sim.rimAt : (blocked ? blockAt + 0.4 : sim.s1 - 1);
  const sLand = landTime(sp);
  const rimDip = (s: number) => kind === 'dunk' && !blocked ? (s < 0.06 ? 0 : s < sp.hangTo ? 0.14 * ramp(s, 0.06, 0.12) : 0.14 * Math.exp(-(s - sp.hangTo) * 9) * Math.cos((s - sp.hangTo) * 38)) : 0;
  const s1 = blocked ? Math.max(blockAt + 0.9, sLand + 0.35) : Math.max(sRim + 1.3, sLand + 0.6); // a block ends soon after both land
  // ---- the net
  const netT0 = Math.min(sRim, sRelease + 0.3) - 0.35, net = simulateNet(ball, contacts, D, rimDip, netT0, s1);
  // sanity: the defender's body never overlaps the shooter's in the depth plane they share
  if (df && dv < 1.4) { const j1 = solve(shooterAt(sp, 0, rim).d, H, 1), j2 = solve(defenderAt(df, 0, rim), df.H, df.fd); if (Math.abs(j1.pel[0] - j2.pel[0]) < 1.3) notes.push('bodies close in line: ' + Math.abs(j1.pel[0] - j2.pel[0]).toFixed(2) + ' ft'); }
  void LEG;
  const rimC = sim.contacts.filter((c) => c.kind === 'front' || c.kind === 'back' || c.kind === 'board'), firstC = rimC[0];
  const shown: ShotResult = blocked ? 'blocked' : sim.inn ? (rimC.length ? 'rim-in' : 'swish') : !firstC ? 'airball' : sh.result === 'side-rim' ? 'side-rim' : firstC.kind === 'front' ? 'front-rim' : 'back-rim';
  if (shown !== sh.result && kind !== 'dunk') notes.push('shows ' + shown + ' for the engine\'s ' + sh.result);
  return { input: inp, kind, result: sh.result, shown, make: sh.make, blocked, D, sp, df, dv, s0: sStart, s1, sRim, sLand, ball, contacts, rimDip, net: net.data, netT0, netN: net.n, notes };
}

// ---------------------------------------------------------------- flight
/** The arc's top: a jumper peaks 4-6 ft over the rim (real NBA threes reach about 15-16 ft); layups are soft and short. */
function aimApex(kind: Kind, z0: number, D: number, type: string): number {
  if (kind === 'layup') return Math.max(z0 + 0.6, RIM_Z + 1.15 + D * 0.05);
  const want = RIM_Z + 1.6 + D * 0.18 + (type === 'three' ? 0.3 : 0); // 23.75 ft three: ~16.2 ft apex, 45 deg entry
  return Math.max(want, z0 + 0.5);
}
interface State { s: number; u: number; z: number; vu: number; vz: number; vv: number; w: number }
function launch(rel: [number, number], tu: number, apex: number, s: number, spin: number): State {
  const vz = Math.sqrt(2 * G * Math.max(0.05, apex - rel[1])), tUp = vz / G, tDn = Math.sqrt(2 * Math.max(0.01, apex - RIM_Z - 0.0) / G), Tt = tUp + tDn;
  return { s, u: rel[0], z: rel[1], vu: (tu - rel[0]) / Tt, vz, vv: 0, w: spin };
}
function dunkStart(rel: [number, number], D: number): State { void rel; return { s: 0, u: D - 0.4, z: 10.65, vu: 3.2, vz: -11, vv: 0, w: -8 }; }
function flightPoint(rel: [number, number], D: number, apex: number, s0: number, s: number): [number, number] {
  const st = launch(rel, D, apex, s0, 0), t = s - s0; return [st.u + st.vu * t, st.z + st.vz * t - 0.5 * G * t * t];
}

interface Sim { s0: number; s1: number; S: number[]; U: number[]; V: number[]; Z: number[]; A: number[]; contacts: Contact[]; first: string; inn: boolean; touchedNetOut: boolean; rimAt: number; clean: boolean }
/** A ball off the hands under gravity, bouncing off a two-iron rim (the side view's front and back of the ring), the glass and
 *  the floor; a make drops through a net that slows it. Fixed step, so the same start always gives the same path. */
interface Circle { u: number; z: number; r: number; v: number }
function simulate(st: State, D: number, dip: (s: number) => number, dunk: boolean, desired: ShotResult | 'block', sEnd: number, bod?: { from: number; at: (s: number) => Circle[] }): Sim {
  const dt = 1 / HZ, S: number[] = [], U: number[] = [], V: number[] = [], Z: number[] = [], A: number[] = [], contacts: Contact[] = [];
  let { s, u, z, vu, vz, vv, w } = st, v = 0, ang = 0, first = '', inn = false, rimAt = -1e9, clean = true, inNet = false, sideKick = desired === 'side-rim';
  const irons: [number, number, 'front' | 'back'][] = [[D - RIM_R, RIM_Z, 'front'], [D + RIM_R, RIM_Z, 'back']], TUBE = 0.03;
  let lastHit = -1;
  while (s <= sEnd) {
    S.push(s); U.push(u); V.push(v); Z.push(z); A.push(ang);
    vz -= G * dt; u += vu * dt; z += vz * dt; v += vv * dt; ang += w * dt;
    if (rimAt < -1e8 && vz < 0 && z <= RIM_Z + BALL_R + 0.05 && Math.abs(u - D) < RIM_R + BALL_R + 0.3) rimAt = s;
    // irons (only near the ring's plane in depth)
    if (Math.abs(v) < RIM_R) for (const [iu, iz, nm] of irons) {
      const izz = iz - (nm === 'front' ? dip(s) : 0), dx = u - iu, dz = z - izz, d = hyp(dx, dz), r = BALL_R + TUBE;
      if (d < r) {
        const nx = dx / d, nz = dz / d, vn = vu * nx + vz * nz;
        if (vn < 0) {
          const e = 0.55, tu = -nz, tz = nx, vt = vu * tu + vz * tz;
          vu = -e * vn * nx + vt * 0.82 * tu; vz = -e * vn * nz + vt * 0.82 * tz; w = w * -0.35 + vt / BALL_R * 0.3;
          if (s - lastHit > 0.03) { contacts.push({ s, kind: nm, speed: -vn, u }); if (!first) first = nm; lastHit = s; if (sideKick) { vv = 3.2; sideKick = false; } }
        }
        u = iu + nx * r; z = izz + nz * r;
        if (Math.abs(vu) < 1.2 && nz > 0.6) vu += (u >= iu ? 1 : -1) * 6 * dt * 60 * 0.05; // a ball sitting on the iron rolls off it
      }
    }
    // bodies (second pass only): the ball bounces off a head, a shoulder, an arm
    if (bod && s >= bod.from && Math.round(s * HZ) % 2 === 0) for (const c of bod.at(s)) {
      if (Math.abs(v - c.v) > 0.75) continue;
      const dx = u - c.u, dz = z - c.z, d = hyp(dx, dz), r = BALL_R + c.r;
      if (d < r && d > 1e-6) { const nx = dx / d, nz = dz / d, vn = vu * nx + vz * nz; if (vn < 0) { vu -= 1.5 * vn * nx; vz -= 1.5 * vn * nz; vv += (v >= c.v ? 0.6 : -0.6); contacts.push({ s, kind: 'body', speed: -vn, u }); } u = c.u + nx * r; z = c.z + nz * r; }
    }
    // the glass
    if (u + BALL_R > D + BOARD_GAP && z > 9 && z < 12.5 && vu > 0 && Math.abs(v) < 3) { vu = -0.6 * vu; u = D + BOARD_GAP - BALL_R; contacts.push({ s, kind: 'board', speed: Math.abs(vu), u }); if (!first) first = 'board'; w *= -0.5; }
    // through the ring: the net takes it
    if (!inNet && vz < 0 && z < RIM_Z && z > RIM_Z - 0.6 && Math.abs(u - D) < RIM_R - BALL_R * 0.55 && Math.abs(v) < 0.5) { inNet = true; inn = true; }
    if (inNet) {
      if (z > RIM_Z - NET.len - BALL_R * 0.2) { const k = Math.exp(-16 * dt); vu = vu * k + (D - u) * 30 * dt; vv *= k; if (vz < -9) vz += (-9 - vz) * (1 - Math.exp(-10 * dt)); u = clamp(u, D - 0.45, D + 0.45); w *= 0.97; }
      else inNet = false;
    } else if (!inn && z < RIM_Z - 0.2 && z > RIM_Z - NET.len - 0.15 && Math.abs(u - D) < RIM_R + BALL_R * 0.4 && Math.abs(v) < 1) clean = false; // a miss must not pass through the net
    // the floor
    if (z < BALL_R) { z = BALL_R; if (vz < 0) { if (-vz > 1.5) contacts.push({ s, kind: 'floor', speed: -vz, u }); vz = -vz > 1.5 ? -0.72 * vz : 0; vu *= 0.82; vv *= 0.8; w = -vu / BALL_R; } }
    s += dt;
  }
  void dunk;
  return { s0: st.s, s1: s - dt, S, U, V, Z, A, contacts, first: first || 'none', inn, touchedNetOut: !clean, rimAt, clean };
}
function fits(r: Sim, want: ShotResult): boolean {
  if (!r.clean || r.contacts.filter((c) => c.kind !== 'floor').length > 4) return false; // no ball rattling on the iron for ever
  const rimHits = r.contacts.filter((c) => c.kind === 'front' || c.kind === 'back' || c.kind === 'board');
  switch (want) {
    case 'swish': return r.inn && rimHits.length === 0;
    case 'rim-in': return r.inn && rimHits.length >= 1 && rimHits.length <= 3;
    case 'front-rim': return !r.inn && r.first === 'front';
    case 'back-rim': return !r.inn && (r.first === 'back' || r.first === 'board');
    case 'side-rim': return !r.inn && rimHits.length >= 1;
    case 'airball': return !r.inn && rimHits.length === 0;
    default: return r.inn;
  }
}
function sampleAt(r: Sim, s: number): [number, number] { const k = clamp(Math.round((s - r.s0) * HZ), 0, r.S.length - 1); return [r.U[k], r.Z[k]]; }
function sampleFull(r: Sim, s: number): [number, number, number, number] { const k = clamp(Math.round((s - r.s0) * HZ), 0, r.S.length - 1); return [r.U[k], r.V[k], r.Z[k], r.A[k]]; }

// ---------------------------------------------------------------- the net: a cord mesh (verlet), pushed by the ball, shaken by the rim
function simulateNet(ball: BallSample[], contacts: Contact[], D: number, dip: (s: number) => number, t0: number, t1: number) {
  const S = NET.strings, N = NET.nodes, n = S * N, P = new Float32Array(n * 3), Q = new Float32Array(n * 3), rest: [number, number, number][] = [];
  for (let k = 0; k < S; k++) for (let j = 0; j < N; j++) {
    const th = k / S * Math.PI * 2 + (j % 2) * Math.PI / S, r = lerp(RIM_R, NET.bottomR, j / (N - 1)), z = RIM_Z - NET.len * j / (N - 1);
    const p: [number, number, number] = [D + Math.cos(th) * r, Math.sin(th) * r, z]; rest.push(p); const o = (k * N + j) * 3; P[o] = Q[o] = p[0]; P[o + 1] = Q[o + 1] = p[1]; P[o + 2] = Q[o + 2] = p[2];
  }
  const links: [number, number, number][] = [];
  const id = (k: number, j: number) => (((k % S) + S) % S) * N + j, dist = (a: number, b: number) => hyp(rest[a][0] - rest[b][0], rest[a][1] - rest[b][1], rest[a][2] - rest[b][2]);
  for (let k = 0; k < S; k++) for (let j = 0; j < N - 1; j++) { const a = id(k, j); for (const b of [id(k, j + 1), id(k + (j % 2 ? 1 : -1), j + 1)]) links.push([a, b, dist(a, b)]); }
  const dt = 1 / NET.hz, steps = Math.ceil((t1 - t0) * NET.hz) + 1, out = new Float32Array(steps * n * 3);
  const bAt = (s: number) => { const k = clamp(Math.round((s - ball[0].s) * HZ), 0, ball.length - 1); return ball[k]; };
  let ci = 0;
  for (let st = 0; st < steps; st++) {
    const s = t0 + st * dt;
    // anchors ride the ring (the front of it dips on a dunk)
    for (let k = 0; k < S; k++) { const o = id(k, 0) * 3, th = k / S * Math.PI * 2; P[o] = D + Math.cos(th) * RIM_R; P[o + 1] = Math.sin(th) * RIM_R; P[o + 2] = RIM_Z - dip(s) * Math.max(0, -Math.cos(th)); }
    // a rim hit shakes the cords near it
    while (ci < contacts.length && contacts[ci].s <= s) { const c = contacts[ci++]; if (c.kind === 'front' || c.kind === 'back') { const side = c.kind === 'front' ? Math.PI : 0; for (let k = 0; k < S; k++) { const near = Math.max(0, Math.cos(k / S * Math.PI * 2 - side)); for (let j = 1; j < N; j++) { const o = id(k, j) * 3; Q[o + 2] += near * c.speed * 0.006 * (j / N); Q[o] -= near * c.speed * 0.004 * Math.cos(side); } } } }
    // verlet: gravity and damping
    for (let k = 0; k < S; k++) for (let j = 1; j < N; j++) { const o = id(k, j) * 3; for (let c = 0; c < 3; c++) { const x = P[o + c], vx = (x - Q[o + c]) * 0.985; Q[o + c] = x; P[o + c] = x + vx + (c === 2 ? -G * dt * dt : 0) + (rest[k * N + j][c] - x) * 0.025; } }
    const b = bAt(s);
    for (let it = 0; it < 8; it++) {
      for (const [a, c, L] of links) { const oa = a * 3, oc = c * 3, dx = P[oc] - P[oa], dy = P[oc + 1] - P[oa + 1], dz = P[oc + 2] - P[oa + 2], d = Math.hypot(dx, dy, dz) || 1e-6; if (d <= L) continue; const fa = a % N === 0 ? 0 : 0.5, fc = c % N === 0 ? 0 : 0.5, m = (d - L) / d, ww = fa + fc || 1; P[oa] += dx * m * fa / ww * 2 * 0.5; P[oa + 1] += dy * m * fa / ww; P[oa + 2] += dz * m * fa / ww; P[oc] -= dx * m * fc / ww; P[oc + 1] -= dy * m * fc / ww; P[oc + 2] -= dz * m * fc / ww; }
      // the ball pushes the cords out of its way
      for (let k = 0; k < S; k++) for (let j = 1; j < N; j++) { const o = id(k, j) * 3, dx = P[o] - b.u, dy = P[o + 1] - b.v, dz = P[o + 2] - b.z, d = Math.hypot(dx, dy, dz), r = BALL_R + 0.03; if (d < r && d > 1e-6) { P[o] = b.u + dx / d * r; P[o + 1] = b.v + dy / d * r; P[o + 2] = b.z + dz / d * r; } }
    }
    out.set(P, st * n * 3);
  }
  return { data: out, n: steps };
}

/** Net node k (string), j (knot) at time s. */
export function netNode(p: Plan, s: number, k: number, j: number): [number, number, number] {
  const st = clamp(Math.round((s - p.netT0) * NET.hz), 0, p.netN - 1), o = (st * NET.strings * NET.nodes + k * NET.nodes + j) * 3;
  return [p.net[o], p.net[o + 1], p.net[o + 2]];
}
/** The ball at time s. */
export function ballAt(p: Plan, s: number): BallSample { const k = clamp(Math.round((s - p.s0) * HZ), 0, p.ball.length - 1); return p.ball[k]; }
