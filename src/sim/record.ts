// Copyright (c) 2026 Shuyang Fei. All rights reserved. Not licensed for use, copying or distribution; see LICENSE.
/* Records one possession in the shape of the event contract (src/contract) while the sim runs.
   It only reads the sim: no random draws, no writes, no calls that change anything. The sim plays out exactly as it would
   unrecorded (tests/contract.js checks frames, play by play and result against an unrecorded run).
   Use: const rec = new Recorder(seed); pass rec.watch as opt.watch to Coach.run; then rec.finish(). */
import { ACTIONS, BALL_FIELDS, CONTRACT_VERSION, GAIT, MIN_HOLD, PLAYER_FIELDS, SHOT_AFTER, SHOT_BEFORE, TRACK_HZ } from '@sl/contract';
import type { Action, Flight, FlightKind, Recording, ShotResult, SimEvent, ShotType } from '@sl/contract';

const STEP = 1 / 60, EVERY = Math.round(60 / TRACK_HZ); // the sim's step, and how many steps per sample
const RIM0 = { x: 25, y: 88.75 }, RIM1 = { x: 25, y: 5.25 };
const A = (a: Action) => ACTIONS.indexOf(a);
const deg = (dx: number, dy: number) => Math.atan2(dy, dx) * 180 / Math.PI;
const hyp = (dx: number, dy: number) => Math.sqrt(dx * dx + dy * dy);
function turn(from: number, to: number, max: number): number { // turn toward an angle, at most max degrees
  let d = ((to - from) % 360 + 540) % 360 - 180; if (d > max) d = max; if (d < -max) d = -max;
  return ((from + d) % 360 + 360) % 360;
}
// a small deterministic hash in [0, 1): for the details V1 does not model (how a miss hits the rim). Never the sim's RNG.
function hash01(a: number, b: number): number {
  let h = (a * 374761393 + b * 668265263) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

type Sim = any; // the V1 Sim (src/engine): typed loosely until the engine itself is typed

export class Recorder {
  private seed: number;
  private t0 = NaN;
  private n = 0;                       // observe() calls
  private face: number[] = [];
  private act: number[] = [];          // last action index per player (for hysteresis)
  private actAt: number[] = [];        // when he started it
  private flights: Flight[] = [];
  private events: SimEvent[] = [];
  private fly: any = null;             // the engine's current flight object
  private cur: Flight | null = null;   // our record of it
  private holder = -1;
  private scr: boolean[] = [];
  private closing: number[] = [];      // closeout started at (time) per defender, or -1
  private seenEv = 0;
  private reb: any = null;
  private whistle: any = null;
  private done: any = null;
  private T: number[] = []; private P: number[] = []; private B: number[] = [];
  private shotAt: { i: number; t: number; g?: number }[] = []; private passAt: { i: number; t: number }[] = []; private catchAt: { i: number; t: number }[] = [];
  private contestAt: { i: number; t: number }[] = [];
  off = 0;
  /** Pass this as opt.watch to Coach.run (it is bound). */
  watch: (sim: Sim) => void;

  constructor(seed: number) { this.seed = seed | 0; this.watch = (sim: Sim) => this.observe(sim); }

  private time(sim: Sim) { return Math.round((sim.t - this.t0) * 1e4) / 1e4; }
  private ev(e: SimEvent) { this.events.push(e); }
  private rim(sim: Sim) { return sim.offTeam === 0 ? RIM0 : RIM1; }

  observe(sim: Sim): void {
    if (this.n === 0) {
      this.t0 = sim.t; this.off = sim.offTeam; this.seenEv = sim.events.length;
      for (let i = 0; i < 10; i++) { const p = sim.P[i], r = this.rim(sim); this.face[i] = p.team === sim.offTeam ? deg(r.x - p.x, r.y - p.y) : deg(p.x - r.x, p.y - r.y) + 0; this.act[i] = A('idle'); this.actAt[i] = 0; this.scr[i] = false; this.closing[i] = -1; }
      this.ev({ t: 0, k: 'start', i: -1, j: -1 });
    }
    const t = this.time(sim);
    this.events$(sim, t);
    if (this.n % EVERY === 0) this.sample(sim, t);
    this.n++;
  }

  // ---------- events, every step, at the exact sim time ----------
  private events$(sim: Sim, t: number) {
    const b = sim.ball, P = sim.P;
    // the ball: a new flight, or the end of one
    if (b.fly !== this.fly) {
      const of = this.fly, caught = !!(of && of.type === 'pass' && b.fly && b.h < 0 && sim.t >= of.t0 + of.dur - 1e-9);
      if (caught) this.holder = of.to; // the pass was caught and thrown on in the same step: the catcher holds it, then throws (seed 345 drew the next pass from the old passer, an 18 ft jump)
      if (this.cur) this.land(sim, t, caught);
      this.fly = b.fly;
      if (b.fly) this.launch(sim, t, b.fly);
    }
    // the holder changed: a catch, a rebound or a steal
    if (b.h !== this.holder) {
      if (b.h >= 0 && this.holder === -1 && this.reb) {
        const side = P[b.h].team === sim.offTeam ? 'off' : 'def';
        this.ev({ t, k: 'rebound', i: b.h, j: -1, x: P[b.h].x, y: P[b.h].y, note: side });
      }
      this.holder = b.h;
    }
    this.reb = b.reb || (b.h >= 0 ? null : this.reb);
    // screens: the moment a screener plants (his screen starts to count)
    for (let i = 0; i < 10; i++) {
      const p = P[i], on = p.scrUntil > sim.t;
      if (on && !this.scr[i]) { let j = -1, best = 4.5; for (let k = 0; k < 10; k++) { const q = P[k]; if (q.team === p.team) continue; const d = hyp(q.x - p.x, q.y - p.y); if (d < best) { best = d; j = k; } } this.ev({ t, k: 'screen', i, j, x: p.x, y: p.y }); }
      this.scr[i] = on;
    }
    // closeouts: a defender running hard at the man who has (or just caught) the ball
    const d = sim.d, H = b.h >= 0 ? P[b.h] : null;
    if (d && d.assign && H && H.team === sim.offTeam) {
      for (let s = 0; s < 5; s++) {
        const D = P[sim.defTeam * 5 + s], man = d.style !== 'zone' ? P[sim.offTeam * 5 + d.assign[s]] : null, i = D.i;
        if (man !== H) { this.closing[i] = -1; continue; }
        const dx = H.x - D.x, dy = H.y - D.y, dist = hyp(dx, dy), toward = ((D.vx || 0) * dx + (D.vy || 0) * dy) / Math.max(0.01, dist);
        if (this.closing[i] < 0 && dist > 4 && dist < 18 && toward > 7) { this.closing[i] = t; this.ev({ t, k: 'closeout', i, j: H.i }); }
        else if (this.closing[i] >= 0 && (dist < 3.2 || toward < 1)) this.closing[i] = -1;
      }
    }
    // the engine's own play by play: fouls, whistles, steals, drives
    while (this.seenEv < sim.events.length) {
      const e = sim.events[this.seenEv++], txt = String(e.txt || '');
      if (/\bfoul/i.test(txt)) this.ev({ t, k: 'foul', i: -1, j: H ? H.i : -1, note: txt.slice(0, 80) });
      if (/steal/i.test(txt) && /gets it|takes it|picks/i.test(txt)) this.ev({ t, k: 'steal', i: -1, j: -1, note: txt.slice(0, 80) });
    }
    if (sim.whistle && !this.whistle) this.ev({ t, k: 'whistle', i: -1, j: -1 });
    this.whistle = sim.whistle || null;
    if (sim.done && !this.done) {
      this.done = sim.done;
      if (sim.done.type === 'to') this.ev({ t, k: 'turnover', i: -1, j: -1, note: String(sim.done.label || '') });
      this.ev({ t, k: 'end', i: -1, j: -1, note: String(sim.done.type || '') });
    }
  }

  private launch(sim: Sim, t: number, f: any) {
    const P = sim.P, id = this.flights.length;
    let kind: FlightKind, from = -1, to = -1, derived = false;
    if (f.type === 'shot') { kind = 'shot'; from = f.shooter; }
    else if (f.type === 'ft') { kind = 'ft'; from = sim.ftSeq ? sim.ftSeq.s : this.holder; }
    else if (f.type === 'pass') {
      from = this.holder >= 0 ? this.holder : this.flights.length ? this.flights[this.flights.length - 1].from : -1; to = f.to; derived = true; // a tipped pass goes on from the same passer
      const len = hyp(f.tx - f.fx, f.ty - f.fy), r = this.rim(sim), rimD = hyp(f.tx - r.x, f.ty - r.y);
      let lane = 99; for (let k = 0; k < 10; k++) { const q = P[k]; if (q.team === sim.offTeam) continue; lane = Math.min(lane, segDist(q.x, q.y, f.fx, f.fy, f.tx, f.ty)); }
      kind = f.style ? f.style : rimD < 9 && len > 14 && lane < 4 ? 'lob' : len > 30 && Math.abs(f.tx - f.fx) > 22 ? 'skip' : len > 30 || (lane < 2 && len > 18) ? 'overhead' : len < 16 && lane < 2.5 ? 'bounce' : 'chest'; // the V2 engine routes the pass itself (style)
    } else { kind = 'loose'; from = this.holder; if (f.pass != null && f.by >= 0) to = f.by; } // a picked-off pass ends in the hands of the man who picked it off
    let z0 = kind === 'bounce' ? 3.5 : kind === 'overhead' || kind === 'skip' ? 7.5 : kind === 'loose' ? 3 : 4.5, z1 = kind === 'loose' ? 1 : 4, apex = kind === 'lob' ? 12 : kind === 'skip' || kind === 'overhead' ? 9.5 : kind === 'chest' ? 5 : Math.max(z0, z1);
    if (f.style) derived = false; if (f.pap != null) { z0 = f.pz0; z1 = f.pz1; apex = f.pap; }
    else if (kind !== 'loose' && kind !== 'bounce' && f.dur > 0) apex = Math.min(apex, apexUnderG(z0, z1, f.dur)); // no higher than real gravity lets it rise in the time it is in the air // V2: a lob's heights and its airtime come from the engine, as one flight under gravity
    const fl: Flight = { id, kind, from, to, t0: t, t1: t + (f.dur || 0), fx: f.fx, fy: f.fy, tx: f.tx, ty: f.ty, z0, z1, apex, derived };
    if (kind === 'shot') {
      const ls = sim.lastShot || {}, op = ls.open != null ? Math.round(ls.open * 100) : Math.round(Math.max(0, Math.min(1, ((ls.d1 || 0) - 1.5) / 4.5)) * 100);
      const blockedBy = f.blocked && ls.byI != null ? ls.byI : -1;
      fl.derived = true;
      fl.shot = { type: (ls.type || 'mid') as ShotType, pts: f.pts, make: !!f.make, result: this.result(f, ls, id), quality: ls.pm != null ? Math.round(ls.pm * 1000) / 1000 : 0,
        openFt: ls.d1 != null ? Math.round(ls.d1 * 10) / 10 : 0, open: op, contestBy: ls.byI != null && ls.d1 < 6 ? ls.byI : -1, blockedBy, label: String(f.label || ''), release: t, entry: 45 };
      // the arc (derived): released a little above the head on a jumper, near the rim on a dunk; about 45 degrees into the rim
      const sh = P[from], hgt = sh && sh.r ? sh.r.hgt / 12 : 6.5, d = hyp(f.tx - f.fx, f.ty - f.fy), dunk = f.label === 'dunk';
      fl.z0 = dunk ? 10.3 : fl.shot.type === 'rim' ? hgt + 1.8 : hgt * 1.2 + 0.4; fl.z1 = 10;
      fl.shot.entry = dunk ? 80 : fl.shot.type === 'rim' ? 55 : 45;
      fl.apex = Math.round(arcApex(fl.z0, 10, Math.max(1, d), fl.shot.entry) * 100) / 100;
      if (f.apex != null) { // the V2 engine made the arc, the rim result and the gather itself: pass them on as they are
        fl.z0 = f.z0; fl.apex = f.apex; fl.shot.entry = f.entry; if (f.result) fl.shot.result = f.result as ShotResult;
        if (f.g0 != null) fl.shot.gather = Math.round(f.g0 * 1000) / 1000; fl.derived = false;
      }
      this.shotAt.push({ i: from, t, g: fl.shot.gather != null ? Math.max(0.1, t - fl.shot.gather) : 0 });
      const c = fl.shot.contestBy; if (c >= 0) { this.ev({ t, k: 'contest', i: c, j: from }); this.contestAt.push({ i: c, t }); }
    } else if (kind === 'ft') {
      fl.shot = { type: 'ft', pts: 1, make: !!f.make, result: f.make ? (hash01(this.seed, id) < 0.6 ? 'swish' : 'rim-in') : (hash01(this.seed, id + 7) < 0.5 ? 'front-rim' : 'back-rim'), quality: 0, openFt: 99, open: 100, contestBy: -1, blockedBy: -1, label: 'free throw', release: t, entry: 45 };
      const sh = P[from], hgt = sh && sh.r ? sh.r.hgt / 12 : 6.5; fl.z0 = hgt * 1.15; fl.z1 = 10; fl.apex = Math.round(arcApex(fl.z0, 10, 15, 45) * 100) / 100;
      fl.derived = true;
    }
    if ((kind !== 'loose' || f.pass != null) && kind !== 'shot' && kind !== 'ft') this.passAt.push({ i: from, t }); // a picked-off pass is still thrown
    this.flights.push(fl); this.cur = fl;
    this.ev({ t, k: 'release', i: from, j: to, flight: id });
    if (kind === 'loose' && f.by >= 0) this.ev({ t, k: 'steal', i: f.by, j: from, flight: id, note: String(f.label || '') });
  }

  private result(f: any, ls: any, id: number): ShotResult {
    if (f.blocked) return 'blocked';
    const u = hash01(this.seed, id * 31 + 1), q = ls.pm != null ? ls.pm : 0.5;
    if (f.make) return (ls.type === 'rim' || f.label === 'dunk') ? 'rim-in' : u < 0.35 + 0.3 * q ? 'swish' : 'rim-in';
    if (ls.type !== 'rim' && q < 0.3 && u < 0.12) return 'airball';
    return u < 0.42 ? 'front-rim' : u < 0.78 ? 'back-rim' : 'side-rim';
  }

  private land(sim: Sim, t: number, caught = false) {
    const fl = this.cur!, f = this.fly;
    fl.t1 = t; fl.tx = f.tx; fl.ty = f.ty;
    if (fl.kind === 'shot' || fl.kind === 'ft') this.ev({ t, k: fl.shot && fl.shot.result === 'blocked' ? 'block' : 'rim', i: fl.from, j: fl.shot ? fl.shot.blockedBy : -1, flight: fl.id, note: fl.shot ? fl.shot.result : '', derived: true });
    else if (fl.kind !== 'loose' && (caught || sim.ball.h === fl.to)) { this.ev({ t, k: 'catch', i: fl.to, j: fl.from, flight: fl.id }); this.catchAt.push({ i: fl.to, t }); }
    this.cur = null;
  }

  // ---------- samples, TRACK_HZ times a second ----------
  private sample(sim: Sim, t: number) {
    const P = sim.P, b = sim.ball, H = b.h >= 0 ? P[b.h] : null, r = this.rim(sim), d = sim.d, maxTurn = 720 / TRACK_HZ;
    this.T.push(t);
    for (let i = 0; i < 10; i++) {
      const p = P[i], vx = p.vx || 0, vy = p.vy || 0, sp = hyp(vx, vy), offense = p.team === sim.offTeam;
      // where he looks
      let want: number;
      if (b.fly && (b.fly.type === 'shot' || b.fly.type === 'ft') || b.reb) want = deg(b.x - p.x, b.y - p.y);
      else if (offense) want = p === H ? (sp > 9 ? deg(vx, vy) : deg(r.x - p.x, r.y - p.y)) : sp > 9 ? deg(vx, vy) : deg(b.x - p.x, b.y - p.y);
      else {
        const man = d && d.style !== 'zone' && d.assign ? P[sim.offTeam * 5 + d.assign[p.slot]] : null;
        if (man && man === H) want = deg(H.x - p.x, H.y - p.y); // squared up to the ball
        else if (sp > 15) want = deg(vx, vy); // sprinting back
        else { const tx = man ? (man.x + b.x) / 2 : b.x, ty = man ? (man.y + b.y) / 2 : b.y; want = deg(tx - p.x, ty - p.y); } // see man and ball
      }
      this.face[i] = turn(this.face[i], want, maxTurn);
      const a = this.action(sim, p, t, sp, vx, vy, offense, H);
      if (a[0] !== this.act[i]) { // hold a moving state at least MIN_HOLD before another moving state takes over
        if (MOVING.has(a[0]) && MOVING.has(this.act[i]) && t - this.actAt[i] < MIN_HOLD - 1e-6) a[0] = this.act[i];
        else { this.act[i] = a[0]; this.actAt[i] = t; }
      }
      this.P.push(r2(p.x), r2(p.y), r2(vx), r2(vy), Math.round(this.face[i] * 10) / 10 % 360, a[0], a[1]);
    }
    this.B.push(r2(b.x), r2(b.y), r2(b.z || 0), b.h, this.cur ? this.cur.id : -1);
  }

  private action(sim: Sim, p: any, t: number, sp: number, vx: number, vy: number, offense: boolean, H: any): [number, number] {
    const st = sim.t, b = sim.ball;
    if (p.stun > 0) return [A('stun'), 0];
    if (p.scrUntil > st) return [A('screen'), 0];
    const G = (sim as any).gath; if (G && G.i === p.i && G.at > G.g0) return [A('shoot'), Math.round(Math.max(0, Math.min(0.55, 0.55 * (st - G.g0) / (G.at - G.g0))) * 100) / 100]; // V2: in the gather and rise
    if (b.fly && b.fly.type === 'shot' && b.fly.shooter === p.i) { const u = (t - (this.cur ? this.cur.t0 : t)); return [A('shoot'), Math.min(1, 0.6 + u)]; } // release onward (gather and rise are filled in by finish())
    if (this.contestAt.some((c) => c.i === p.i && t - c.t < 0.6)) return [A('contest'), Math.min(1, (t - this.contestAt.filter((c) => c.i === p.i).pop()!.t) / 0.6)];
    if (this.catchAt.some((c) => c.i === p.i && t - c.t >= 0 && t - c.t < 0.2)) return [A('catch'), 0];
    if (b.reb && hyp(p.x - (b.reb.x != null ? b.reb.x : b.x), p.y - (b.reb.y != null ? b.reb.y : b.y)) < 12 && sp < 7) return [A('boxout'), 0];
    if (p === H) { if (p.driving && p.post) return [A('post'), 0]; if (p.driving && sp > GAIT.jog) return [A('drive'), 0]; return sp > GAIT.idle || p.dribbled ? [A('dribble'), 0] : [A('idle'), 0]; }
    if (!offense && this.closing[p.i] >= 0) return [A('closeout'), 0];
    if (!offense && sp < GAIT.idle && sim.d && !sim.done) { const man = sim.d.style !== 'zone' && sim.d.assign ? sim.P[sim.offTeam * 5 + sim.d.assign[p.slot]] : null; if (!man || hyp(man.x - p.x, man.y - p.y) < 12 || sim.d.style === 'zone') return [A('stance'), 0]; } // set, knees bent: guarding his man or his zone spot
    // a man moving against the way he faces backpedals; a defender moving across it slides
    const f = this.face[p.i] * Math.PI / 180, along = sp > 0.01 ? (vx * Math.cos(f) + vy * Math.sin(f)) / sp : 1;
    if (sp > 2 && along < -0.55) return [A('backpedal'), 0];
    if (!offense && sp > 2 && sp < GAIT.run && Math.abs(along) < 0.55) return [A('slide'), 0];
    if (offense && sp > 11) { const r = this.rim(sim), dr = ((r.x - p.x) * vx + (r.y - p.y) * vy) / Math.max(0.01, hyp(r.x - p.x, r.y - p.y)); if (dr > 8) return [A('cut'), 0]; }
    return [sp < GAIT.idle ? A('idle') : sp < GAIT.jog ? A('jog') : sp < GAIT.run ? A('run') : A('sprint'), 0];
  }

  /** The finished Recording. Fills in what only hindsight knows: the gather and rise before a release, the pass motion. */
  finish(): Recording {
    const T = this.T, N = T.length, F = PLAYER_FIELDS;
    const mark = (i: number, t: number, before: number, after: number, a: Action) => {
      for (let k = 0; k < N; k++) { const dt = T[k] - t; if (dt < -before || dt > after) continue; const o = (k * 10 + i) * F; this.P[o + 5] = A(a); this.P[o + 6] = Math.round(Math.max(0, Math.min(1, (dt + before) / (before + after))) * 100) / 100; }
    };
    this.passAt.forEach((p) => { if (p.i >= 0) mark(p.i, p.t, 0.15, 0.1, 'pass'); });
    // phase 0..1, release at 0.55: see shotPhase() in the contract. A V2 shot's motion starts at its real gather.
    this.shotAt.forEach((s) => { if (s.i >= 0) mark(s.i, s.t, s.g || SHOT_BEFORE, s.g ? s.g * SHOT_AFTER / SHOT_BEFORE : SHOT_AFTER, 'shoot'); });
    // hindsight marks can cut a moving state short: hold each moving state MIN_HOLD again, after them
    for (let i = 0; i < 10; i++) {
      let cur = -1, since = 0;
      for (let k = 0; k < N; k++) {
        const o = (k * 10 + i) * F, a = this.P[o + 5];
        if (a === cur) continue;
        if (cur >= 0 && MOVING.has(a) && MOVING.has(cur) && T[k] - since < MIN_HOLD - 1e-6) { this.P[o + 5] = cur; continue; }
        cur = a; since = T[k];
      }
    }
    const dur = N ? T[N - 1] : 0;
    return { v: CONTRACT_VERSION, seed: this.seed, off: this.off, dur, tracks: { hz: TRACK_HZ, t: T, p: this.P, b: this.B }, flights: this.flights, events: this.events };
  }
}

const MOVING = new Set(['idle', 'stance', 'jog', 'run', 'sprint', 'slide', 'backpedal', 'cut', 'dribble', 'drive'].map((a) => A(a as Action)));
// the peak of a shot: a parabola from height z0 to the rim (z1) d feet away that enters at `entry` degrees below level
function arcApex(z0: number, z1: number, d: number, entry: number): number {
  const T = Math.tan(entry * Math.PI / 180), H = z1 - z0, b = -(H + T * d) / (d * d), a = -T - 2 * b * d; // z = z0 + a x + b x^2
  if (b >= 0) return Math.max(z0, z1); const x = -a / (2 * b); return x <= 0 ? Math.max(z0, z1) : z0 + a * x + b * x * x;
}
/** The apex of a flight from z0 to z1 lasting T seconds under gravity (32.2 ft/s²); the higher end when it must be thrown down. */
function apexUnderG(z0: number, z1: number, T: number): number {
  const C = T * Math.sqrt(32.2 / 2), lo = Math.max(z0, z1); if (Math.sqrt(lo - Math.min(z0, z1)) >= C) return lo;
  let a = lo, b = lo + 40; for (let k = 0; k < 40; k++) { const m = (a + b) / 2; if (Math.sqrt(m - z0) + Math.sqrt(m - z1) > C) b = m; else a = m; } return a;
}
function r2(v: number) { return Math.round((v || 0) * 100) / 100; }
function segDist(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy || 1, u = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l2));
  return hyp(px - ax - u * dx, py - ay - u * dy);
}
export { STEP, BALL_FIELDS };
