// Copyright (c) 2026 Shuyang Fei. All rights reserved. Not licensed for use, copying or distribution; see LICENSE.
/* The slow-mo replay as a scene: time ramp (slow through the shot and at the rim, quicker in between), a camera that
   frames the shooter and his defender, follows the ball and settles on the rim, and one frame drawn at any moment. */
import { solve } from './body';
import { KITS, ballItem, bodyItems, floor, hoopItems, proj, type Cam, type Item } from './draw';
import { BALL_R, RIM_Z, clamp, lerp } from './math';
import { defenderAt, shooterAt } from './motion';
import { NET, ballAt, netNode, type Plan } from './plan';

export interface Timeline { len: number; tau: Float64Array; sOf: (tau: number) => number }
/** Display seconds for each sim second: about a fifth of real speed through the shot and at the rim. */
export function timeline(p: Plan, speed = 1): Timeline {
  const rel = p.blocked ? p.contacts[0].s : 0;
  const rate = (s: number) => {
    let r = 0.9;
    const slow = (a: number, b: number, v: number) => { const w = Math.min(clamp((s - a) / 0.12 + 1, 0, 1), clamp((b - s) / 0.12 + 1, 0, 1)); r = Math.exp(lerp(Math.log(r), Math.log(v), w * w * (3 - 2 * w))); };
    slow(p.kind === 'jumper' ? -0.62 : p.sp.T0 - 0.25, p.sLand + 0.02, 0.22);
    if (p.blocked) slow(rel - 0.25, rel + 0.35, 0.13);
    if (!p.blocked) slow(p.sRim - 0.22, p.sRim + 0.42, 0.2);
    return r * speed;
  };
  const N = Math.ceil((p.s1 - p.s0) * 240) + 1, tau = new Float64Array(N);
  for (let i = 1; i < N; i++) { const s = p.s0 + (i - 0.5) / 240; tau[i] = tau[i - 1] + (1 / 240) / rate(s); }
  const sOf = (t: number) => { if (t <= 0) return p.s0; let lo = 0, hi = N - 1; if (t >= tau[hi]) return p.s0 + hi / 240; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (tau[m] < t) lo = m; else hi = m; } const u = (t - tau[lo]) / (tau[hi] - tau[lo] || 1); return p.s0 + (lo + u) / 240; };
  return { len: tau[N - 1], tau, sOf };
}

/** Joints of everyone in the replay at time s. */
export function cast(p: Plan, s: number) {
  const rim: [number, number] = [p.D, RIM_Z], dip = p.rimDip(s), b = ballAt(p, s);
  const sh = solve(shooterAt(p.sp, s, rim, dip).d, p.sp.H, 1);
  const df = p.df ? solve(defenderAt(p.df, s, [b.u, b.z]), p.df.H, p.df.fd) : null;
  return { sh, df, b, dip };
}

interface Box { u0: number; u1: number; z0: number; z1: number }
const grow = (a: Box | null, u0: number, u1: number, z0: number, z1: number): Box => a ? { u0: Math.min(a.u0, u0), u1: Math.max(a.u1, u1), z0: Math.min(a.z0, z0), z1: Math.max(a.z1, z1) } : { u0, u1, z0, z1 };

/** How much the picture must shrink toward the bottom centre (1: not at all) so that nothing the caption must not cover
 *  (hudKeep) reaches into the top `band` px. Things off the left or right edge count when they would come into view. */
function bandScale(p: Plan, s: number, cu: number, cz: number, k: number, W: number, H: number, band: number) {
  const keep = hudKeep(p, s, { cu, cz, k, W, H, dpr: 1 }), lo = band + 2; let f = 1;
  for (let i = 0; i < keep.length; i += 4) {
    if (keep[i + 1] >= lo) continue;
    const x0 = W / 2 + (keep[i] - W / 2) * 0.7, x1 = W / 2 + (keep[i + 2] - W / 2) * 0.7, out = Math.max(0, x0 - W, -x1); // might come into view as the picture shrinks
    if (out > 0) continue;
    f = Math.min(f, (H - lo) / Math.max(1, H - keep[i + 1]));
  }
  return Math.max(0.5, f);
}

/** The camera path over display time: what to keep in frame, then smoothed both ways so it glides and never lags a cut. */
/** band: px at the top kept for the caption (see the end of this function). */
export function cameraPath(p: Plan, tl: Timeline, W: number, H: number, band = 0) {
  const step = 1 / 60, n = Math.ceil(tl.len / step) + 1, cu = new Float64Array(n), cz = new Float64Array(n), lk = new Float64Array(n);
  const portrait = H > W * 1.1, rel = p.blocked ? p.contacts[0].s : 0;
  for (let i = 0; i < n; i++) {
    const s = tl.sOf(i * step), { sh, df, b } = cast(p, s);
    let box: Box | null = null;
    const body = (j: typeof sh) => { box = grow(box, Math.min(j.pel[0], j.feet[0].u, j.feet[1].u, j.tips[0][0], j.tips[1][0]) - 0.9, Math.max(j.pel[0], j.feet[0].u, j.feet[1].u, j.tips[0][0], j.tips[1][0]) + 0.9, 0, Math.max(j.head[1], j.tips[0][1], j.tips[1][1]) + 0.9); };
    const keepShooter = s < Math.max(p.sLand + 0.1, rel + 0.45) || p.kind !== 'jumper';
    if (keepShooter) { body(sh); if (df && (p.kind !== 'jumper' || s < rel + 0.25 || Math.abs(df.pel[0] - sh.pel[0]) < 4)) body(df); }
    const nearRim = b.u > p.D - (portrait ? 6 : 10) || s > p.sRim - 0.45;
    const settle = (p.make ? s > p.sRim + 0.35 : s > p.sRim + 0.35 && Math.abs(b.u - p.D) > 6) || (p.blocked && s > rel + 0.6);
    if ((s >= rel + 0.15 || !keepShooter) && !settle) box = grow(box, b.u - 1.6, b.u + 1.6, b.z - 1.6, b.z + 1.4);
    if (settle && p.blocked) { body(sh); if (df) body(df); }
    if (nearRim) box = grow(box, p.D - 1.6, p.D + 1.9, RIM_Z - 2.6, RIM_Z + 1.6);
    const bx = box as unknown as Box, bw = bx.u1 - bx.u0, bh = Math.max(bx.z1 - bx.z0, 6.5);
    const k = Math.min(W / (bw * 1.1), H * 0.8 / bh), z = (bx.z0 + bx.z1) / 2 + (portrait ? 0.3 : 0);
    cu[i] = (bx.u0 + bx.u1) / 2; cz[i] = z; lk[i] = Math.log(k);
  }
  // smooth: forward then backward exponential (no lag, no overshoot), three times, so a new thing to frame (the ball leaving the
  // hands) eases the camera in and out instead of whipping it across in a few frames (three passes: close to a Gaussian)
  for (const arr of [cu, cz, lk]) for (let pass = 0; pass < 3; pass++) {
    const a = 1 - Math.exp(-step / 0.2);
    for (let i = 1; i < n; i++) arr[i] = arr[i - 1] + (arr[i] - arr[i - 1]) * a;
    for (let i = n - 2; i >= 0; i--) arr[i] = arr[i + 1] + (arr[i] - arr[i + 1]) * a;
  }
  // the caption band: where the framed shot would reach up into it, the whole picture shrinks a little toward the floor line
  // (scale f about the bottom centre), f eased in and out well ahead of time, so the camera glides exactly as before
  if (band > 0) {
    const need = new Float64Array(n), f = new Float64Array(n), win = 30, a = 1 - Math.exp(-step / 0.3);
    for (let i = 0; i < n; i++) need[i] = bandScale(p, tl.sOf(i * step), cu[i], cz[i], Math.exp(lk[i]), W, H, band);
    for (let i = 0; i < n; i++) { let m = 1; for (let j = Math.max(0, i - win); j <= Math.min(n - 1, i + win); j++) m = Math.min(m, need[j]); f[i] = m; }
    for (let i = 1; i < n; i++) f[i] = Math.min(f[i], f[i - 1] + (f[i] - f[i - 1]) * a); // never above what the frame needs
    for (let i = n - 2; i >= 0; i--) f[i] = Math.min(f[i], f[i + 1] + (f[i] - f[i + 1]) * a);
    for (let i = 0; i < n; i++) { const g = Math.min(f[i], need[i]), k = Math.exp(lk[i]); cz[i] += 0.44 * H * (1 - g) / (g * k); lk[i] = Math.log(g * k); }
  }
  return (tau: number): { cu: number; cz: number; k: number } => { const f = clamp(tau / step, 0, n - 1), i = Math.floor(f), u = f - i, j = Math.min(n - 1, i + 1); return { cu: lerp(cu[i], cu[j], u), cz: lerp(cz[i], cz[j], u), k: Math.exp(lerp(lk[i], lk[j], u)) }; };
}

export interface Labels { title: string; result: string }
/** Draw one frame. tau = display seconds into the replay. */
export function drawFrame(g: CanvasRenderingContext2D, p: Plan, tl: Timeline, camAt: ReturnType<typeof cameraPath>, tau: number, W: number, H: number, dpr: number, labels?: Labels, mineTeam = 0) {
  const s = tl.sOf(tau), cm = camAt(tau), c: Cam = { cu: cm.cu, cz: cm.cz, k: cm.k, W, H, dpr };
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.fillStyle = '#000'; g.fillRect(0, 0, W, H);
  const { sh, df, b, dip } = cast(p, s);
  const inp = p.input, items: Item[] = [];
  const shadows = [{ u: sh.pel[0], v: 0, r: 0.32 * p.sp.H * 0.5, h: sh.pel[1] - 0.535 * p.sp.H }];
  if (df && p.df) shadows.push({ u: df.pel[0], v: p.dv, r: 0.32 * p.df.H * 0.5, h: df.pel[1] - 0.535 * p.df.H });
  shadows.push({ u: b.u, v: b.v, r: BALL_R * 1.1, h: b.z - BALL_R });
  floor(g, c, shadows);
  hoopItems(c, p.D, dip, (k, j) => netNode(p, s, k, j), NET.strings, NET.nodes, items);
  const kitOf = (team: number) => KITS[team === mineTeam ? 'mine' : 'theirs'];
  bodyItems(c, sh, 0, kitOf(inp.shooter.team), inp.shooter.name, inp.shooter.num, items);
  const dWho = inp.contest;
  if (df && dWho) bodyItems(c, df, p.dv, kitOf(dWho.team), dWho.name, dWho.num, items);
  // the ball sits between the guide hand (behind it) and the shooting hand (in front) while held
  if (!b.held) items.push({ v: b.v + 0.01, draw: (gg) => trail(gg, c, p, s) });
  ballItem(c, b.u, b.v, b.z, b.a, items, b.held ? 0.05 : b.v);
  items.sort((a, d) => d.v - a.v);
  for (const it of items) it.draw(g);
  if (labels) hud(g, W, H, labels, s, p);
}

/** The caption's size: pad from the edge, base font size, and the block's width and height (all three lines). */
export function hudSize(W: number, L: Labels, measure: (font: string, text: string) => number) {
  const pad = Math.max(14, W * 0.04), room = W - pad * 2;
  let fs = Math.max(12, Math.min(16, W * 0.035));
  // a long name shrinks the caption until it fits the width (down to 9 px for the title line)
  const tw = (f: number) => Math.max(measure(`600 ${f}px system-ui, sans-serif`, L.title), measure(`900 ${f * 1.7}px system-ui, sans-serif`, L.result));
  const w0 = tw(fs); if (w0 > room) fs = Math.max(9, fs * room / w0);
  const w = Math.max(measure(`700 ${fs * 0.78}px system-ui, sans-serif`, 'SLOW-MO'), tw(fs));
  return { pad, fs, w, h: fs * 2.6 + fs * 1.7 * 1.15 };
}
/** Screen boxes (x0, y0, x1, y1) the caption must not cover at sim time s: both bodies, the ball, the rim, net and glass. */
export function hudKeep(p: Plan, s: number, c: Cam): number[] {
  const { sh, df, b } = cast(p, s), out: number[] = [];
  const body = (j: typeof sh, v: number) => {
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; const k = proj(c, j.pel[0], v, j.pel[1])[2], r = 0.13 * j.H * k + 3;
    const pts: [number, number][] = [j.pel, j.sh, j.neck, j.head, j.tips[0], j.tips[1], j.toes[0], j.toes[1], [j.feet[0].u, j.feet[0].z], [j.feet[1].u, j.feet[1].z]];
    for (const l of [j.legs[0], j.legs[1], j.arms[0], j.arms[1]]) pts.push(l.a, l.b, l.c);
    for (const q of pts) { for (const dv of [-0.3, 0.3]) { const o = proj(c, q[0], v + dv, q[1]); x0 = Math.min(x0, o[0]); x1 = Math.max(x1, o[0]); y0 = Math.min(y0, o[1]); y1 = Math.max(y1, o[1]); } }
    out.push(x0 - r, y0 - r * 1.6, x1 + r, y1 + r); // the head and hair stand above the head joint
  };
  body(sh, 0); if (df && p.df) body(df, p.dv);
  const q = proj(c, b.u, b.v, b.z), br = BALL_R * q[2] * 1.3 + 3; out.push(q[0] - br, q[1] - br, q[0] + br, q[1] + br);
  const r0 = proj(c, p.D - 1.0, 0, RIM_Z + 0.4), r1 = proj(c, p.D + 1.0, 0, RIM_Z - 2.0); // the ring and the net (the faint glass may sit behind words) out.push(Math.min(r0[0], r1[0]) - 3, Math.min(r0[1], r1[1]) - 3, Math.max(r0[0], r1[0]) + 3, Math.max(r0[1], r1[1]) + 3);
  return out;
}
/** The caption band: the top strip the camera keeps clear of the players, the ball and the rim, so the words never cover them. */
export function hudBand(W: number, L: Labels, measure: (font: string, text: string) => number) { const z = hudSize(W, L, measure); return Math.ceil(z.pad + z.h + z.pad * 0.5); }

function hud(g: CanvasRenderingContext2D, W: number, H: number, L: Labels, s: number, p: Plan) {
  const z = hudSize(W, L, (font, text) => { g.font = font; return g.measureText(text).width; }), fs = z.fs, x = z.pad, y = z.pad;
  g.font = `700 ${fs * 0.78}px system-ui, sans-serif`; g.fillStyle = '#ff7a1a'; g.textBaseline = 'top'; g.textAlign = 'left';
  g.fillText('SLOW-MO', x, y);
  g.font = `600 ${fs}px system-ui, sans-serif`; g.fillStyle = 'rgba(255,255,255,0.86)'; g.fillText(L.title, x, y + fs * 1.15);
  const show = p.blocked ? p.contacts[0].s + 0.05 : p.sRim + (p.make ? 0.12 : 0.1);
  if (s > show) {
    const a = clamp((s - show) / 0.15, 0, 1); g.globalAlpha = a;
    g.font = `900 ${fs * 1.7}px system-ui, sans-serif`; g.textBaseline = 'top';
    g.fillStyle = p.make ? '#ffffff' : 'rgba(255,255,255,0.78)'; g.fillText(L.result, x, y + fs * 2.6);
    g.globalAlpha = 1;
  }
}

/** A fading trail behind the ball in flight: the arc it has drawn over the last 0.35 s. */
function trail(g: CanvasRenderingContext2D, c: Cam, p: Plan, s: number) {
  const rel = p.blocked ? p.contacts[0].s : 0, hit = p.contacts.find((q) => q.s > rel + 0.01), end = Math.min(s, hit ? hit.s : s), from = Math.max(rel, end - 0.28);
  const fade = Math.max(0, 1 - (s - end) / 0.25); if (fade <= 0) return; s = end;
  if (s - from < 0.02) return;
  const n = 18;
  for (let i = 0; i < n; i++) {
    const a = from + (s - from) * i / n, b = from + (s - from) * (i + 1) / n, A = ballAt(p, a), B = ballAt(p, b);
    const q0 = proj(c, A.u, A.v, A.z), q1 = proj(c, B.u, B.v, B.z), w = (i + 1) / n;
    g.strokeStyle = `rgba(255,160,90,${0.22 * w * w * fade})`; g.lineWidth = BALL_R * q1[2] * 0.9 * w; g.lineCap = 'round';
    g.beginPath(); g.moveTo(q0[0], q0[1]); g.lineTo(q1[0], q1[1]); g.stroke();
  }
}
