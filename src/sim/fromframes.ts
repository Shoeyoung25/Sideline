// Copyright (c) 2026 Shuyang Fei. All rights reserved. Not licensed for use, copying or distribution; see LICENSE.
/* A V2 court recording rebuilt from a possession's compact frames, for the trips that come without one: a friend's trip
   whose re-run on this phone came out different (another build, another browser), a game against the computer picked up
   again after the page reloaded, any saved trip. The V1 board is archived (Dec 4 2026, Shuyang: "V1 should be completely
   archived"), so every trip a player watches plays on the V2 court, and this is how one with no recording gets there.

   It drives the real Recorder (record.ts) with a stand-in sim played back from the frames: 15 frames a second, filled in to
   the sim's 60 steps a second. The frames hold where everyone and the ball are, who has the ball, screens, stuns, the
   coverage and the shot in the air; flights (passes, shots, free throws, loose balls) are read off who has the ball, and the
   result of each shot off how the trip ended. Nothing here draws a random number or touches the game: it only draws. */
import type { Recording } from '@sl/contract';
import { Recorder } from './record';

const FR = 4, STEP = 1 / 60; // the frames are taken every 4 sim steps
const RIMY = [88.75, 5.25];

interface Res { frames: string[]; log?: any[]; type?: string; label?: string; pts?: number; shot?: any; off?: number }

export function recFromFrames(res: Res, hgt?: number[], seed?: number): Recording | null {
  if (!res || !res.frames || res.frames.length < 2) return null;
  const F = res.frames.map((s) => s.split(',').map(Number)), N = F.length;
  const off = F[0][40] === 1 ? 1 : 0, rim = { x: 25, y: RIMY[off] };
  const H = (k: number) => F[Math.min(N - 1, k)][4], SH = (k: number) => F[Math.min(N - 1, k)][54];
  const bx = (k: number) => F[k][1] / 10, by = (k: number) => F[k][2] / 10;
  const px = (k: number, i: number) => F[k][5 + i * 3] / 10, py = (k: number, i: number) => F[k][6 + i * 3] / 10;
  const team = (i: number) => (i < 5 ? 0 : 1);
  const log = (res.log || []) as any[];
  const near = (k0: number, k1: number, re: RegExp) => log.find((l) => l[0] >= k0 && l[0] <= k1 + 1 && re.test(String(l[1] || '')));
  const kEnd = Math.max(1, N - 12); // the last frame before the trip was over: 11 more are taken after it ends

  // ---- the flights, read off who has the ball: fly[k] is the flight in the air at frame k (one object per flight) ----
  const caught: number[] = new Array(N).fill(-1), fly: any[] = new Array(N).fill(null), reb: any[] = new Array(N).fill(null), ft: any[] = new Array(N).fill(null);
  const shots: { k0: number; k1: number; f: any; after: number }[] = [];
  let k = 0;
  while (k < N) {
    if (H(k) >= 0) { k++; continue; }
    let k1 = k; while (k1 < N && H(k1) < 0) k1++; // k..k1-1: nobody has it; k1: the frame someone does (N: nobody again)
    const from = k > 0 ? H(k - 1) : -1, to = k1 < N ? H(k1) : -1;
    let s = k; while (s < k1 && SH(s) < 0) s++;
    if (s > k) air(k, s, from, s < k1 ? SH(s) : to); // passes (a catch and shoot: up to the shot)
    if (s < k1) { // a shot (from the frame it is in the air until it reaches the rim or is blocked)
      let e = s; while (e < k1 && SH(e) >= 0) e++;
      const i = SH(s), x0 = px(s, i), y0 = py(s, i), d = Math.hypot(x0 - rim.x, y0 - rim.y);
      const type = d > 23.6 || (Math.abs(x0 - rim.x) > 21.9 && Math.abs(y0 - rim.y) < 14) ? 'three' : d < 5 ? 'rim' : d < 13 ? 'short' : 'mid';
      const f: any = { type: 'shot', shooter: i, fx: x0, fy: y0, tx: rim.x, ty: rim.y, dur: Math.max(0.2, (e - s) * FR * STEP), make: false, pts: type === 'three' ? 3 : 2, blocked: F[s][58] ? 1 : null,
        label: type === 'rim' && near(s - 2, e + 2, /dunk/i) ? 'dunk' : type === 'rim' ? 'at the rim' : 'jumper', ls: { type, pm: F[s][55] / 100, d1: F[s][57] / 10, byI: F[s][56] } };
      for (let q = s; q < e; q++) fly[q] = f;
      shots.push({ k0: s, k1: e, f, after: k1 }); // after a miss the ball is off the rim (no flight: the engine bounces it) until someone has it
    }
    k = k1;
  }
  // the ball in the air from frame kA to kB (nobody has it), thrown by `from`, ending with `to` (-1: nobody). A pass caught
  // and thrown on in one step never shows its catcher holding it: the ball turns near a teammate, and the run splits there.
  function air(kA: number, kB: number, from: number, to: number) {
    const pts: number[] = [kA - 1], who: number[] = [from], ofs = from >= 0 ? team(from) : to >= 0 ? team(to) : off;
    for (let q = kA + 1; q < kB - 1; q++) {
      const ax = bx(q) - bx(q - 1), ay = by(q) - by(q - 1), cx = bx(q + 1) - bx(q), cy = by(q + 1) - by(q), la = Math.hypot(ax, ay), lc = Math.hypot(cx, cy);
      const dv = Math.hypot(cx - ax, cy - ay); if (dv < 0.4 || dv < 0.35 * Math.max(la, lc)) continue; // still on the same flight (a flight flies straight at one speed over the floor)
      let best = -1, bd = 3.5; for (let i = ofs * 5; i < ofs * 5 + 5; i++) { const dd = Math.hypot(px(q, i) - bx(q), py(q, i) - by(q)); if (dd < bd && i !== who[who.length - 1] && i !== to) { bd = dd; best = i; } }
      if (best >= 0) { pts.push(q); who.push(best); }
    }
    pts.push(kB); who.push(to);
    for (let n = 0; n + 1 < pts.length; n++) {
      const q0 = Math.max(kA, pts[n] + 1 - (n ? 1 : 0)), q1 = pts[n + 1], a = who[n], b = who[n + 1], qa = Math.max(0, pts[n]), qb = Math.min(q1, N - 1);
      if (q1 - q0 <= 0) continue;
      let f: any = null;
      if (b >= 0 && (a < 0 ? kA === 0 && n === 0 : team(a) === team(b) && b !== a)) f = { type: 'pass', to: b, fx: bx(qa), fy: by(qa), tx: bx(qb), ty: by(qb), dur: (q1 - q0) * FR * STEP }; // a pass (the first one: the inbound)
      else if (!(q1 >= N && q0 >= kEnd - 1)) f = { type: 'lost', fx: bx(qa), fy: by(qa), tx: bx(qb), ty: by(qb), dur: (qb - q0 + 1) * FR * STEP, by: b >= 0 && a >= 0 && team(b) !== team(a) ? b : -1 }; if (f && f.by >= 0) f.pass = 1; // picked off: it ends in his hands // a loose ball: knocked away, picked off, or nobody gets it before the end
      if (f) for (let q = q0; q < q1; q++) fly[q] = f;
      if (n + 1 < pts.length - 1) caught[q1] = b; // he has it for a moment before he throws it on
    }
  }
  // free throws: the shooter keeps the ball in the frames while it is in the air, so they are read off the play by play
  log.forEach((l) => { if (!/(makes|misses) free throw|on purpose/i.test(String(l[1]))) return; const q1 = Math.min(N, l[0]), q0 = Math.max(0, q1 - 11), sh = H(q0); if (sh < 0) return;
    const f = { type: 'ft', fx: px(q0, sh), fy: py(q0, sh), tx: rim.x, ty: rim.y, dur: (q1 - q0) * FR * STEP, make: /makes free throw/i.test(l[1]) };
    for (let q = q0; q < q1; q++) { fly[q] = f; ft[q] = { s: sh }; } });
  // a shot goes in when nobody has the ball again before the end, or the shooter is at the line next (an and-one)
  const and1 = !!(res.shot && res.shot.and1), fg = !!(res.pts && res.pts >= 2) && (res.type !== 'to');
  shots.forEach((s, n) => { if (n !== shots.length - 1 || s.f.blocked || !fg) return; let q = s.k1; while (q < N && H(q) < 0) q++; s.f.make = q >= N || q >= kEnd ? true : and1 && H(q) === s.f.shooter; });
  shots.forEach((s) => { if (s.f.make) return; const ke = Math.min(s.after, N - 1), r = { x: bx(ke), y: by(ke) }; for (let q = s.k1; q < s.after; q++) reb[q] = r; });

  // ---- the stand-in sim, played back step by step ----
  const P = Array.from({ length: 10 }, (_, i) => ({ i, team: team(i), slot: i % 5, x: 0, y: 0, vx: 0, vy: 0, scrUntil: -1, stun: 0, driving: false, post: false, dribbled: false, r: { hgt: (hgt && hgt[i]) || 78 } }));
  const sim: any = { t: 0, P, ball: { x: 0, y: 0, z: 0, h: -1, fly: null, reb: null }, offTeam: off, defTeam: 1 - off, d: { style: 'man', assign: [0, 1, 2, 3, 4] }, events: [] as any[], whistle: null, done: null, lastShot: null, ftSeq: null };
  const rc = new Recorder(seed || 0);
  let li = 0;
  const steps = (N - 1) * FR, dt = FR * STEP;
  for (let s = 0; s <= steps; s++) {
    const k0 = Math.min(N - 1, Math.floor(s / FR)), k1 = Math.min(N - 1, k0 + 1), u = (s - k0 * FR) / FR, a = F[k0], b = F[k1];
    sim.t = s * STEP;
    for (let i = 0; i < 10; i++) {
      const p = P[i], o = 5 + i * 3;
      p.x = (a[o] + (b[o] - a[o]) * u) / 10; p.y = (a[o + 1] + (b[o + 1] - a[o + 1]) * u) / 10;
      p.vx = k1 > k0 ? (b[o] - a[o]) / 10 / dt : 0; p.vy = k1 > k0 ? (b[o + 1] - a[o + 1]) / 10 / dt : 0;
      p.scrUntil = a[o + 2] & 1 ? sim.t + 1 : -1; p.stun = a[o + 2] & 2 ? 0.2 : 0;
      p.dribbled = a[4] === i;
    }
    const ball = sim.ball; ball.x = (a[1] + (b[1] - a[1]) * u) / 10; ball.y = (a[2] + (b[2] - a[2]) * u) / 10; ball.z = (a[3] + (b[3] - a[3]) * u) / 10; ball.h = a[4];
    ball.fly = fly[k0]; ball.reb = reb[k0]; sim.ftSeq = ft[k0];
    if (u === 0 && caught[k0] >= 0) { ball.h = caught[k0]; ball.fly = null; }
    if (ball.fly && ball.fly.type === 'shot') sim.lastShot = ball.fly.ls;
    const asg = a.slice(35, 40); sim.d = asg.every((v) => v < 0) ? { style: 'zone', assign: asg } : { style: 'man', assign: asg };
    while (li < log.length && log[li][0] * FR <= s) { sim.events.push({ t: sim.t, txt: log[li][1], kind: log[li][2] }); li++; }
    if (!sim.done && k0 >= kEnd) sim.done = { type: res.type || 'end', label: res.label || '' };
    rc.observe(sim);
  }
  return rc.finish();
}
