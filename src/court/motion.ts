// Copyright (c) 2026 Shuyang Fei. All rights reserved. Not licensed for use, copying or distribution; see LICENSE.
/* The V2 court's motion layer: a contract Recording (src/contract, 30 samples a second) turned into what the drawing needs
   60 times a second. Everything here is worked out once when a possession loads, so drawing a frame only interpolates,
   and any moment can be drawn directly (a skip, a scrub, a replay).

   Drawing coordinates ("half court"): x -25..25 across (positive to the right on screen), y 0 at the attacked baseline
   growing toward half court (47), z up, all in feet. The rim is at (0, 5.25, 10). Facing is in radians in these
   coordinates (0 faces +x). The recording's world coordinates are turned around so the attacked hoop is always at the top.

   What the recording leaves out (or V1 does not model) is filled in deterministically here, never with a random draw:
   - the shooter squares up to the rim through the gather, rise and release (the recorder turns him toward the ball);
   - the shooting motion is timed from the shot flight itself (gather 0.3 s, release, follow through), with a jump;
   - contests leave the floor when the closer is near the shooter;
   - a gait phase tied to distance covered, so feet never slide;
   - the ball in a dribble, in the hands before a shot, off the rim on a miss and through the net on a make. */
import { ACTIONS, BALL_FIELDS, PLAYER_FIELDS, SHOT_AFTER, SHOT_BEFORE, flightAt } from '@sl/contract';
import type { Action, Flight, Recording, SimEvent } from '@sl/contract';
import { BODY_SCALE } from './look';

export const HZ = 60;
export const RIM = { x: 0, y: 5.25, z: 10 };
const CL = 94, TURN = 11;
/** Seconds a pose takes to blend from one action into the next (a hand never jumps from the dribble to a pass). */
export const BLEND = 0.16;
/** How far apart the feet stand (fraction of height, either side of the centre line) in each action. */
const WIDE: Partial<Record<Action, number>> = { stance: 0.15, slide: 0.15, screen: 0.15, boxout: 0.15, post: 0.15, closeout: 0.1, shoot: 0.08, contest: 0.08 };
/** One full stride (two steps) in feet for a 6' 7" body, by action. */
const STRIDE: Partial<Record<Action, number>> = { sprint: 8.6, run: 7.2, drive: 7.2, cut: 7.2, slide: 3.0, closeout: 3.6, backpedal: 3.8 };
const GAITS = new Set<Action>(['jog', 'run', 'sprint', 'cut', 'drive']);

export interface Body {
  x: number; y: number; z: number;
  f: number;       // facing (radians, drawing coordinates)
  v: number;       // speed (ft/s), smoothed
  act: Action;     // what the body is doing
  ap: number;      // progress through that action, 0..1 (shots, contests, passes); 0 otherwise
  gp: number;      // gait phase (radians): advances with distance covered
  H: number;       // height (ft)
  build: number;   // shoulder and limb thickness, about 0.9..1.18 from weight
  cel: number;     // 0..1: celebrating a make (the scorer)
  hold: boolean;   // has the ball
  hw: number;      // 0..1: how far the hands are into holding the ball (blends over BLEND seconds as he gets it or lets it go)
  dw: number;      // 0..1: how far into dribbling it (the ball goes to the floor over a quarter second, not in one frame)
  hi?: number;     // 1 near a pass he throws over his head (a lob, an overhead or a skip): his hands go up, over a man
  hic?: number;    // 1 near a catch he makes over his head
  mix: { act: Action; ap: number; w: number }[]; // the poses to draw, weighted: the current action blends in over BLEND seconds out of
                   // whatever was showing when it began (itself maybe a blend), so a quick run of actions never snaps
  hd: number;      // the way the body is travelling (radians, drawing coordinates)
  ft: number[];    // both feet on the floor (x, y, z of the left foot then the right), worked out with the play so a planted foot stays put
}
export interface BallState { x: number; y: number; z: number; holder: number; flight: Flight | null; spin: number; kind: 'held' | 'dribble' | 'air' | 'loose' | 'net' | 'rim' }
export interface Roster { name: string; hgt: number; wgt: number; team: number; num: number; mine: boolean; hair?: number }

/** One shot, as the court needs it: who, when, where from, how it went. */
export interface ShotMark { flight: Flight; shooter: number; t0: number; t1: number; x: number; y: number; make: boolean; result: string; open: number; contestBy: number; blockedBy: number; type: string; pts: number }

/** The engine times a flight; its arc is drawn under at most GMAX of gravity (a short lob or a quick flip at the rim would
 *  otherwise drop at 80 ft/s): the apex comes down until the parabola fits the time. */
const GMAX = 70;
const LOOSE_EASE = 0.3; // s: a loose ball eases from the end of the flight that left it (see ball())
function gravity(f: Flight): Flight {
  if (f.kind === 'bounce' || f.kind === 'loose' || f.kind === 'ft') return f;
  const T = f.t1 - f.t0, lo = Math.max(f.z0, f.z1), C = T * Math.sqrt(GMAX / 2), fit = (a: number) => Math.sqrt(a - f.z0) + Math.sqrt(a - f.z1);
  if (T <= 0 || f.apex <= lo || fit(f.apex) <= C) return f;
  let a = lo, b = f.apex; for (let k = 0; k < 30; k++) { const m = (a + b) / 2; if (fit(m) > C) b = m; else a = m; }
  return Object.assign({}, f, { apex: a });
}
function wrap(a: number) { return Math.atan2(Math.sin(a), Math.cos(a)); }
function cr(a: number, b: number, c: number, d: number, u: number) { const u2 = u * u, u3 = u2 * u; return 0.5 * (2 * b + (-a + c) * u + (2 * a - 5 * b + 4 * c - d) * u2 + (-a + 3 * b - 3 * c + d) * u3); }
const clamp = (v: number, a: number, b: number) => v < a ? a : v > b ? b : v;

export class Motion {
  readonly rec: Recording;
  readonly off: number;          // the team with the ball
  readonly dur: number;          // seconds of play
  readonly n: number;            // 60 Hz rows
  readonly shots: ShotMark[] = [];
  readonly events: SimEvent[];
  readonly roster: Roster[];
  private B: Float32Array;       // per row, per player: x y z f v ap gp cel
  private A: Uint8Array;         // per row, per player: action index
  private K = 9;                 // x y z f v ap gp cel hd
  private CH: Int32Array;        // per row, per player: the row the current action began on
  private FT: Float32Array;      // per row, per player: both feet (x y z, x y z)
  private HW: Float32Array;      // per row, per player: the hands' hold of the ball (see Body.hw), then the dribble (Body.dw)
  private drawn: Flight[] = [];
  private tEnd: number;          // when the play ended (the 'end' event): after it the recorder parks the ball at the hoop
  private endHolder = -1;
  private handoffs: { from: number; to: number; t: number; d?: number }[] = [];        // who has the ball when the play ends (a foul on the catch: the catcher keeps it)

  constructor(rec: Recording, roster: Roster[]) {
    this.rec = rec; this.off = rec.off; this.roster = roster; this.events = rec.events;
    this.dur = rec.dur; this.n = Math.max(2, Math.floor(rec.dur * HZ) + 1);
    this.B = new Float32Array(this.n * 10 * this.K); this.A = new Uint8Array(this.n * 10); this.CH = new Int32Array(this.n * 10); this.FT = new Float32Array(this.n * 10 * 6);
    // a blocked shot is recorded as a flight to the rim that ends at the block: draw it stopping a few feet out of the hand
    this.drawn = rec.flights.map((f) => f.shot && f.shot.result === 'blocked' ? Object.assign({}, f, { tx: f.fx + (f.tx - f.fx) * Math.min(1, 4 / Math.max(4, Math.hypot(f.tx - f.fx, f.ty - f.fy))), ty: f.fy + (f.ty - f.fy) * Math.min(1, 4 / Math.max(4, Math.hypot(f.tx - f.fx, f.ty - f.fy))), z1: f.z0 + 1.6, apex: f.z0 + 2.2 }) : f).map(gravity)
      .map((f) => { if (f.kind !== 'loose' || f.to >= 0) return f; const st = rec.events.find((e) => e.k === 'steal' && Math.abs(e.t - f.t0) < 0.05 && e.i >= 0); return st ? Object.assign({}, f, { to: st.i }) : f; }); // a deflection a defender takes: drawn into his hands
    const endEv = rec.events.find((e) => e.k === 'end'); this.tEnd = endEv ? Math.min(endEv.t, rec.dur) : rec.dur;
    rec.flights.forEach((f) => { if (f.kind === 'shot' && f.shot) { const p = this.w(f.fx, f.fy); this.shots.push({ flight: f, shooter: f.from, t0: f.t0, t1: f.t1, x: p.x, y: p.y, make: f.shot.make, result: f.shot.result, open: f.shot.open, contestBy: f.shot.contestBy, blockedBy: f.shot.blockedBy, type: f.shot.type, pts: f.shot.pts }); } });
    { // a foul on the catch: the catcher; a steal: the man who stole it; else whoever the track says
      const f = this.drawn.find((q) => q.to >= 0 && Math.abs(q.t1 - this.tEnd) < 0.05), st = rec.events.filter((e) => e.k === 'steal' && e.t <= this.tEnd + 1e-3).pop(), r = this.ballRow(this.tEnd);
      this.endHolder = f ? f.to : st && st.i >= 0 && rec.events.some((e) => e.k === 'end' && e.note !== 'make' && Math.abs(e.t - this.tEnd) < 1e-3) && st.t > this.tEnd - 1.5 ? st.i : this.flightAt(this.tEnd - 1e-3) ? -1 : r.h; }
    this.build();
    this.HW = new Float32Array(this.n * 20); const hw = new Array(10).fill(-1), dw = new Array(10).fill(-1), rate = 1 / (BLEND * HZ), drate = 1 / (0.25 * HZ);
    const DRIB = new Set(['dribble', 'drive']), OWN = new Set(['shoot', 'pass', 'catch', 'contest']);
    let ph = -1;
    for (let s = 0; s < this.n; s++) {
      const h = this.holder(s / HZ);
      if (ph >= 0 && h >= 0 && h !== ph) this.handoffs.push({ from: ph, to: h, t: s / HZ }); // hand to hand, no flight (a handoff)
      else if (s > 0 && ph < 0 && h >= 0 && !this.prevFlight(s / HZ) && !this.flightAt((s - 1) / HZ)) this.handoffs.push({ from: -1, to: h, t: s / HZ }); // picked up off the floor
      else if (s > 0 && ph < 0 && h >= 0) { const pf = this.prevFlight(s / HZ) || this.flightAt((s - 1) / HZ); if (pf && pf.kind === 'ft') this.handoffs.push({ from: -1, to: h, t: s / HZ, d: 0.6 }); } // a free throw he shoots again: it comes back to him off a bounce
      ph = h;
      for (let i = 0; i < 10; i++) {
        const tg = h === i ? 1 : 0; hw[i] = hw[i] < 0 ? tg : hw[i] + clamp(tg - hw[i], -rate, rate); this.HW[s * 20 + i] = hw[i];
        const an = ACTIONS[this.A[s * 10 + i]], td = h === i && !OWN.has(an) && (DRIB.has(an) || this.B[(s * 10 + i) * this.K + 4] > 1.7) ? 1 : 0;
        dw[i] = dw[i] < 0 ? td : dw[i] + clamp(td - dw[i], -drate * 2, drate); this.HW[s * 20 + 10 + i] = dw[i]; // picks the ball up quicker than it puts it down
      }
    }
  }

  /** World (recording) coordinates to drawing coordinates. */
  w(x: number, y: number) { return this.off === 0 ? { x: 25 - x, y: CL - y } : { x: x - 25, y }; }
  /** A world facing (degrees) to a drawing facing (radians). */
  wf(deg: number) { const r = deg * Math.PI / 180; return this.off === 0 ? wrap(r + Math.PI) : wrap(r); }

  /** One track sample. The first sample is skipped: the recorder takes it before the sim sets the ball handler (he would hop 0.8 ft as the play starts). */
  private track(k: number, i: number) {
    const T = this.rec.tracks, m = T.t.length, kk = clamp(k, m > 2 ? 1 : 0, m - 1), o = (kk * 10 + i) * PLAYER_FIELDS, p = T.p;
    return { x: p[o], y: p[o + 1], vx: p[o + 2], vy: p[o + 3], f: p[o + 4], a: p[o + 5], ph: p[o + 6] };
  }

  private build() {
    const T = this.rec.tracks, hz = T.hz, m = T.t.length, K = this.K;
    const SHOOT = ACTIONS.indexOf('shoot'), CONTEST = ACTIONS.indexOf('contest'), CATCH = ACTIONS.indexOf('catch'), PASS = ACTIONS.indexOf('pass');
    for (let i = 0; i < 10; i++) {
      const H = (this.roster[i] ? this.roster[i].hgt : 78) / 12;
      let face = NaN, lastF = NaN, v = 0, gp = i * 1.7, lx = NaN, ly = NaN, hd = NaN, lastAct = -1, chRow = -1e6, back = false;
      for (let s = 0; s < this.n; s++) {
        const t = s / HZ, ft = t * hz, k = Math.floor(ft), u = ft - k;
        const a = this.track(k - 1, i), b = this.track(k, i), c = this.track(k + 1, i), d = this.track(k + 2, i);
        let x = cr(a.x, b.x, c.x, d.x, u), y = cr(a.y, b.y, c.y, d.y, u);
        if (Math.hypot(c.x - b.x, c.y - b.y) > 8) { x = b.x; y = b.y; } // a jump in the track (a reset): no swoop
        const p = this.w(x, y);
        // speed: from the drawn path, smoothed
        const sp = isNaN(lx) ? 0 : Math.hypot(p.x - lx, p.y - ly) * HZ;
        if (!isNaN(lx) && sp > 0.6) { const h2 = Math.atan2(p.y - ly, p.x - lx); hd = isNaN(hd) ? h2 : wrap(hd + wrap(h2 - hd) * 0.3); } lx = p.x; ly = p.y;
        v = s === 0 ? Math.hypot(b.vx, b.vy) : v + (sp - v) * 0.2;
        // facing: the recorder's, eased so a 30 Hz step never snaps
        const tf = this.wf(b.f + wrap((c.f - b.f) * Math.PI / 180) * 180 / Math.PI * u);
        face = isNaN(face) ? tf : wrap(face + wrap(tf - face) * 0.35);
        let act = u < 0.5 || k + 1 >= m ? b.a : c.a, ap = act === b.a ? b.ph : c.ph;
        let z = 0, f = face;
        // the shot: timed from the flight, squared up to the rim, a jump that peaks just after the release
        const sh = this.shots.find((q) => q.shooter === i && t >= q.t0 - SHOT_BEFORE - 0.45 && t <= q.t0 + SHOT_AFTER + 0.2);
        if (sh) {
          const toRim = Math.atan2(RIM.y - p.y, RIM.x - p.x), w = clamp((t - (sh.t0 - SHOT_BEFORE - 0.45)) / 0.45, 0, 1);
          f = wrap(face + wrap(toRim - face) * (t < sh.t0 - SHOT_BEFORE ? w : 1)); face = f;
          if (t >= sh.t0 - SHOT_BEFORE && t <= sh.t0 + SHOT_AFTER) {
            act = SHOOT; ap = clamp((t - (sh.t0 - SHOT_BEFORE)) / (SHOT_BEFORE + SHOT_AFTER), 0, 1);
            const rim = sh.type === 'rim', jump = rim ? (sh.result === 'blocked' ? 2.2 : 2.6) : sh.type === 'three' ? 1.5 : 1.8;
            const lift0 = sh.t0 - 0.16, land = sh.t0 + (rim ? 0.42 : 0.3);
            if (t > lift0 && t < land) z = jump * Math.sin(Math.PI * (t - lift0) / (land - lift0));
          } else if (act === SHOOT) act = ACTIONS.indexOf(v > 2 ? 'jog' : 'idle');
        } else if (act === SHOOT) act = ACTIONS.indexOf('idle');
        // the hands go up to take a pass a moment before it arrives
        if (act !== SHOOT && act !== PASS) { const fl = this.drawn.find((q) => q.to === i && q.kind !== 'shot' && t >= q.t1 - BLEND && t < q.t1); if (fl) { act = CATCH; ap = 0; } }
        // a contest: up toward the shooter, off the floor when close
        if (act === CONTEST) {
          const q = this.shots.find((q2) => q2.contestBy === i && Math.abs(q2.t0 - t) < 1);
          if (q) { const sp2 = this.bodyPos(q.shooter, t), dd = Math.hypot(sp2.x - p.x, sp2.y - p.y); f = wrap(face + wrap(Math.atan2(sp2.y - p.y, sp2.x - p.x) - face) * 0.6); face = f; if (dd < 6 || q.blockedBy === i) z = (q.blockedBy === i ? 2.4 : 1.5) * Math.max(0, Math.sin(Math.PI * clamp(ap * 1.25, 0, 1))); }
        }
        // never running backwards: a running gait while travelling more than 110 degrees off the facing is a backpedal when
        // it is slow enough, else the body turns to run where it goes (110 in, 90 out, so it does not flicker)
        if (z === 0 && !isNaN(hd) && GAITS.has(ACTIONS[act]) && !this.holds(i, t)) {
          const off = Math.abs(wrap(hd - f)); back = back ? v > 4.5 && off > 1.57 : v > 6 && off > 1.92;
          if (back) { if (v < 12.5) act = ACTIONS.indexOf('backpedal'); else { f = wrap(face + wrap(hd - face) * 0.25); } }
        } else back = false;
        // the arm swing's phase moves with the ground covered (the feet are placed after, in steps)
        const an = ACTIONS[act], stride = (STRIDE[an] || 4.8) * H / 6.6;
        if (z === 0) gp += sp / HZ / stride * Math.PI * 2;
        // a new action: the pose blends out of the last one
        if (act !== lastAct) { if (lastAct >= 0) chRow = s; lastAct = act; }
        // no whipping round: at most TURN radians a second (a contest or a shot squares up quickly, not in one frame)
        if (!isNaN(lastF)) { const d = wrap(f - lastF), mx = TURN / HZ; if (d > mx) f = wrap(lastF + mx); else if (d < -mx) f = wrap(lastF - mx); }
        lastF = f; face = f;
        const o = (s * 10 + i) * K;
        this.B[o] = p.x; this.B[o + 1] = p.y; this.B[o + 2] = z; this.B[o + 3] = f; this.B[o + 4] = v; this.B[o + 5] = ap; this.B[o + 6] = gp; this.B[o + 7] = 0; this.B[o + 8] = isNaN(hd) ? f : hd;
        this.A[s * 10 + i] = act; this.CH[s * 10 + i] = chRow;
      }
      this.steps(i, H);
    }
    // the scorer celebrates once the ball is through
    const mk = this.shots.filter((q) => q.make).pop();
    if (mk) for (let s = 0; s < this.n; s++) { const t = s / HZ, c = clamp((t - mk.t1 - 0.15) / 0.35, 0, 1); if (c > 0) this.B[(s * 10 + mk.shooter) * K + 7] = c; }
  }

  /** Has player i got the ball at time t (from the track alone: used while building, before the drawing asks). */
  private holds(i: number, t: number) { const r = this.ballRow(t); return r.h === i; }

  /** The feet, step by step: a planted foot stays where it landed until the body has moved (or turned) far enough from it, then
   *  it swings to where the body will be when it lands (looking ahead in the play), one foot at a time. A jump takes both feet
   *  off the floor and lands them under the body. Built once per possession, so a foot never slides or pops. */
  private steps(i: number, H: number) {
    const K = this.K, B = this.B, n = this.n, FT = this.FT, BS = BODY_SCALE;
    const row = (s: number) => (clamp(s, 0, n - 1) * 10 + i) * K;
    const neutral = (s: number, sd: number) => { const o = row(s), an = ACTIONS[this.A[clamp(s, 0, n - 1) * 10 + i]], w = (WIDE[an] || 0.07) * H * BS, f = B[o + 3]; return [B[o] - Math.sin(f) * sd * w, B[o + 1] + Math.cos(f) * sd * w]; };
    const vel = (s: number) => { const a = row(s - 2), b = row(s + 2), d = (Math.min(n - 1, s + 2) - Math.max(0, s - 2)) / HZ || 1; return [(B[b] - B[a]) / d, (B[b + 1] - B[a + 1]) / d]; };
    type Swing = { s0: number; s1: number; ax: number; ay: number; bx: number; by: number; h: number; jump: boolean };
    const foot = [0, 1].map((k) => { const p = neutral(0, k ? 1 : -1); return { x: p[0], y: p[1], sw: null as Swing | null }; });
    for (let s = 0; s < n; s++) {
      const o = row(s), zb = B[o + 2], an = ACTIONS[this.A[s * 10 + i]], vv = vel(s), sp = Math.hypot(vv[0], vv[1]), stride = (STRIDE[an] || 4.8) * H / 6.6;
      for (let k = 0; k < 2; k++) {
        const F = foot[k], other = foot[1 - k], sd = k ? 1 : -1;
        if (F.sw && s >= F.sw.s1) { F.x = F.sw.bx; F.y = F.sw.by; F.sw = null; }
        if (!F.sw) {
          if (zb > 0.02) { // a jump: both feet leave the floor, to land under the body
            let s1 = s; while (s1 < n - 1 && B[row(s1 + 1) + 2] > 0.02) s1++; s1++;
            const nb = neutral(s1, sd); F.sw = { s0: s, s1: Math.max(s + 1, s1), ax: F.x, ay: F.y, bx: nb[0], by: nb[1], h: 0, jump: true };
          } else {
            const ts = sp > 1.5 ? clamp(stride / sp / 2, 0.13, 0.32) : 0.2, ahead = sp > 1.5 ? ts / 2 : 0, nb = neutral(s, sd);
            const err = Math.hypot(F.x - nb[0] - vv[0] * ahead, F.y - nb[1] - vv[1] * ahead), need = sp > 1.5 ? Math.min(stride / 2, 0.45 + sp * ts) : 0.75;
            if (s + 3 < n - 1 && err > need && (!other.sw || other.sw.jump === false && (err > need * 1.15 || s - other.sw.s0 > (other.sw.s1 - other.sw.s0) * 0.6))) { // one foot at a time, unless the body is getting away (a run has a moment with both off the floor)
              const s1 = Math.min(n - 1, s + Math.max(2, Math.round(ts * HZ))), nl = neutral(s1, sd), vl = vel(s1); // (the play's last steps are quicker)
              F.sw = { s0: s, s1, ax: F.x, ay: F.y, bx: nl[0] + vl[0] * ahead, by: nl[1] + vl[1] * ahead, h: an === 'slide' || an === 'stance' ? 0.15 : 0.12 + 0.4 * Math.min(1, sp / 14), jump: false };
              if (s1 === s) { F.x = F.sw.bx; F.y = F.sw.by; F.sw = null; }
            }
          }
        }
        const q = (s * 10 + i) * 6 + k * 3;
        if (F.sw) { const u = clamp((s - F.sw.s0) / (F.sw.s1 - F.sw.s0), 0, 1), uj = F.sw.jump ? Math.min(1, u * 2.2) : u, e = uj * uj * (3 - 2 * uj); /* a jump tucks the feet under the body on the way up */ FT[q] = F.sw.ax + (F.sw.bx - F.sw.ax) * e; FT[q + 1] = F.sw.ay + (F.sw.by - F.sw.ay) * e; FT[q + 2] = F.sw.jump ? zb * 0.95 : F.sw.h * Math.sin(Math.PI * u); }
        else { FT[q] = F.x; FT[q + 1] = F.y; FT[q + 2] = 0; }
      }
    }
  }

  private bodyPos(i: number, t: number) { const ft = t * this.rec.tracks.hz, k = Math.floor(ft), u = ft - k, a = this.track(k, i), b = this.track(k + 1, i); return this.w(a.x + (b.x - a.x) * u, a.y + (b.y - a.y) * u); }

  /** Seconds the court keeps going after the play ends (the celebration, the shot mark). */
  static TAIL = 1.1;

  /** Player i at time t (seconds; clamped to the play, past the end the last pose holds and a celebration goes on). */
  body(i: number, t: number, out?: Body): Body {
    const K = this.K, ft = clamp(t, 0, this.dur) * HZ, s0 = Math.min(this.n - 1, Math.floor(ft)), s1 = Math.min(this.n - 1, s0 + 1), u = ft - s0;
    const a = (s0 * 10 + i) * K, b = (s1 * 10 + i) * K, B = this.B, act = this.A[(u < 0.5 ? s0 : s1) * 10 + i];
    const r = this.roster[i] || { hgt: 78, wgt: 215 } as Roster, o = out || ({} as Body);
    o.x = B[a] + (B[b] - B[a]) * u; o.y = B[a + 1] + (B[b + 1] - B[a + 1]) * u; o.z = B[a + 2] + (B[b + 2] - B[a + 2]) * u;
    o.f = B[a + 3] + wrap(B[b + 3] - B[a + 3]) * u; o.v = B[a + 4] + (B[b + 4] - B[a + 4]) * u;
    o.act = ACTIONS[act]; o.ap = act === this.A[s0 * 10 + i] && act === this.A[s1 * 10 + i] ? B[a + 5] + (B[b + 5] - B[a + 5]) * u : (u < 0.5 ? B[a + 5] : B[b + 5]);
    o.gp = B[a + 6] + (B[b + 6] - B[a + 6]) * u; o.H = r.hgt / 12; o.build = clamp(r.wgt / 225, 0.9, 1.18);
    o.cel = t > this.dur ? (B[(this.n - 1) * 10 * K + i * K + 7] > 0 ? 1 : 0) : B[a + 7] + (B[b + 7] - B[a + 7]) * u;
    o.hold = this.holder(t) === i; o.hw = this.HW[s0 * 20 + i] + (this.HW[s1 * 20 + i] - this.HW[s0 * 20 + i]) * u; o.dw = this.HW[s0 * 20 + 10 + i] + (this.HW[s1 * 20 + 10 + i] - this.HW[s0 * 20 + 10 + i]) * u;
    { // the blend chain: this action's weight, then what was showing the row before it began, up to six deep
      const mx = o.mix || (o.mix = []); mx.length = 0; let r = u < 0.5 ? s0 : s1, at = ft, left = 1;
      for (let depth = 0; depth < 6 && left > 1e-3; depth++) {
        const ch = this.CH[r * 10 + i], w0 = clamp((at - ch) / (BLEND * HZ), 0, 1), w = depth === 5 ? 1 : w0 * w0 * (3 - 2 * w0), ac = ACTIONS[this.A[r * 10 + i]];
        mx.push({ act: ac, ap: depth === 0 ? o.ap : B[(r * 10 + i) * K + 5], w: left * w }); left *= 1 - w;
        if (ch <= 0) break; r = ch - 1; at = r;
      }
      if (left > 1e-3) mx[mx.length - 1].w += left;
    }
    o.hd = B[a + 8] + wrap(B[b + 8] - B[a + 8]) * u; o.hi = this.hiAt(i, t, 0); o.hic = this.hiAt(i, t, 1);
    const fa = (s0 * 10 + i) * 6, fb = (s1 * 10 + i) * 6, FT = this.FT, fe = o.ft || (o.ft = [0, 0, 0, 0, 0, 0]);
    for (let k = 0; k < 6; k++) fe[k] = FT[fa + k] + (FT[fb + k] - FT[fa + k]) * u;

    return o;
  }

  /** 1 near a pass of player i released over the head (k 0), or a catch made over it (k 1): the flight starts (ends) above 6 ft, a
   *  lob, an overhead, a skip. Else 0. */
  private hiT: { t: number; k: number }[][] | null = null;
  private hiAt(i: number, t: number, k: number): number {
    if (!this.hiT) {
      const L: { t: number; k: number }[][] = []; for (let j = 0; j < 10; j++) L.push([]);
      for (const f of this.rec.flights) { if (f.kind === 'shot' || f.kind === 'ft' || f.kind === 'loose') continue; if (f.from >= 0 && f.z0 >= 6) L[f.from].push({ t: f.t0, k: 0 }); if (f.to >= 0 && f.z1 >= 6) L[f.to].push({ t: f.t1, k: 1 }); }
      this.hiT = L;
    }
    // the hands are up from 0.3 s before to 0.3 s after, easing down over the next 0.3 s, so they never jump in a frame
    let hi = 0; for (const e of this.hiT[i]) { if (e.k !== k) continue; const d = Math.abs(e.t - t); if (d < 0.6) { const w = clamp((0.6 - d) / 0.3, 0, 1); hi = Math.max(hi, w * w * (3 - 2 * w)); } }
    return hi;
  }

  private ballRow(t: number) { const T = this.rec.tracks; return this.ballRowAt(Math.floor(Math.min(t, this.tEnd - 1.5 / T.hz) * T.hz + 1e-6)); }
  private ballRowAt(k0: number) { const T = this.rec.tracks, m = T.t.length, lim = Math.floor((this.tEnd - 1.5 / T.hz) * T.hz + 1e-6), k = clamp(Math.min(k0, lim), 0, m - 1), o = k * BALL_FIELDS, b = T.b; return { x: b[o], y: b[o + 1], z: b[o + 2], h: b[o + 3], fl: b[o + 4], k }; }

  /** Who has the ball at time t (-1: nobody). */
  holder(t: number): number {
    if (t >= this.tEnd && this.endHolder >= 0) return this.endHolder;
    if (this.flightAt(t)) return -1;
    const r = this.ballRow(clamp(t, 0, this.dur));
    if (r.h < 0) { const nf = this.nextFlight(t); if (nf && nf.from >= 0) return nf.from; } // still in his hands until it leaves them
    if (r.h < 0) { const pf = this.prevFlight(t); if (pf && pf.to >= 0) return pf.to; } // and in the catcher's from the moment it arrives
    return r.h;
  }
  /** The flight in the air at time t, if any. */
  flightAt(t: number): Flight | null { const F = this.drawn; for (let k = 0; k < F.length; k++) if (t >= F[k].t0 && t < F[k].t1) return F[k]; return null; }
  /** A flight that starts within the next few hundredths of a second (the recording can leave the ball with nobody just before a release). */
  private nextFlight(t: number): Flight | null { const F = this.drawn; for (let k = 0; k < F.length; k++) if (F[k].t0 >= t && F[k].t0 - t < 0.06) return F[k]; return null; }

  /** A pass that arrived within the last track sample (the recording can show the ball with nobody for a sample after a catch). */
  private prevFlight(t: number): Flight | null { const F = this.drawn, dt = 1.5 / this.rec.tracks.hz; for (let k = 0; k < F.length; k++) if (F[k].t1 <= t && t - F[k].t1 < dt) return F[k]; return null; }

  /** The ball at time t. `hand` gives the holder's hand point (from the rig) when the drawing knows it. */
  ball(t: number, hand?: (i: number) => { x: number; y: number; z: number } | null): BallState {
    const fl = this.flightAt(t);
    if (fl) { const q = flightAt(fl, t), p = this.w(q.x, q.y); return { x: p.x, y: p.y, z: q.z, holder: -1, flight: fl, spin: (t - fl.t0) * (fl.kind === 'shot' ? 14 : 9), kind: 'air' }; }
    // just off a shot: through the net, or off the rim
    const sh = this.shots.find((q) => t >= q.t1 && (q.make || t < q.t1 + 0.9) && q.result !== 'blocked' && q.result !== 'airball');
    if (sh) {
      const dt = t - sh.t1;
      if (sh.make) { // through the net, then down to the floor with a bounce
        if (dt < 0.25) return { x: RIM.x, y: RIM.y + dt * 0.8, z: 10 - dt * 14, holder: -1, flight: null, spin: dt * 6, kind: 'net' };
        const d2 = dt - 0.25, z = Math.max(0.4, 6.5 - 9 * d2 - 16 * d2 * d2), bz = z <= 0.41 ? 0.4 + Math.abs(Math.sin((d2 - 0.4) * 7)) * 1.4 * Math.exp(-(d2 - 0.4) * 3) : z;
        return { x: RIM.x, y: RIM.y + 0.2 + 1.8 * (1 - Math.exp(-d2 / 1.5)), z: bz, holder: -1, flight: null, spin: dt * 4, kind: 'net' };
      }
      if (dt < 0.5) { // off the iron toward where the track picks it up
        const tgt = this.ballRow(sh.t1 + 0.5), to = this.w(tgt.x, tgt.y), u = dt / 0.5, kick = sh.result === 'front-rim' ? [0, 1.2] : sh.result === 'back-rim' ? [0, -0.8] : [Math.sign(to.x - RIM.x || 1) * 1.1, 0.3];
        const sx = RIM.x + kick[0] * 0.6, sy = RIM.y + kick[1] * 0.6;
        const z = 10.2 + (Math.max(0.4, tgt.z || 0.4) - 10.2) * u + 5 * u * (1 - u) * 1.6;
        return { x: sx + (to.x - sx) * u, y: sy + (to.y - sy) * u, z, holder: -1, flight: null, spin: dt * 10, kind: 'rim' };
      }
    }
    // the play ended with the ball in the air and nobody to take it (out of bounds): it comes to rest where it landed
    if (t >= this.tEnd && this.endHolder < 0) { const ef = this.drawn.find((q) => q.kind !== 'shot' && Math.abs(q.t1 - this.tEnd) < 0.05); if (ef) { const p = this.w(ef.tx, ef.ty), d = t - ef.t1; return { x: p.x, y: p.y, z: 0.4 + Math.max(0, ef.z1 - 0.4) * Math.exp(-d * 6) * Math.abs(Math.cos(d * 11)), holder: -1, flight: null, spin: t * 3, kind: 'loose' }; } }
    const tt = clamp(t, 0, this.dur), r = this.ballRow(tt);
    if (tt >= this.tEnd && this.endHolder >= 0) r.h = this.endHolder;
    if (r.h < 0) { const nf = this.nextFlight(tt); if (nf && nf.from >= 0) r.h = nf.from; }
    if (r.h < 0) { const pf = this.prevFlight(tt); if (pf && pf.to >= 0) r.h = pf.to; }
    if (r.h >= 0) {
      const hp = hand ? hand(r.h) : null;
      if (hp) return { x: hp.x, y: hp.y, z: hp.z, holder: r.h, flight: null, spin: 0, kind: 'held' };
      const p = this.bodyPos(r.h, tt); return { x: p.x, y: p.y, z: 3, holder: r.h, flight: null, spin: 0, kind: 'held' };
    }
    const L = this.looseAt(tt);
    // a blocked shot (or a pass nobody catches) is drawn ending where the block met it: the loose ball the engine tracks from
    // there starts from its own spot, so it eases over from where the flight left off to where the track has it a moment later, instead of dropping feet
    // in a frame (or leaping off at the speed of the engine's first sample)
    const ef = this.drawn.find((q) => q.to < 0 && tt >= q.t1 && tt < q.t1 + LOOSE_EASE && (q.kind !== 'shot' || (q.shot && q.shot.result === 'blocked')));
    if (ef) { const q = flightAt(ef, ef.t1), e = this.w(q.x, q.y), l1 = this.looseAt(ef.t1 + LOOSE_EASE), u0 = (tt - ef.t1) / LOOSE_EASE, k = u0 * u0 * (3 - 2 * u0); L.x = e.x + (l1.x - e.x) * k; L.y = e.y + (l1.y - e.y) * k; L.z = Math.max(0.4, q.z + (l1.z - q.z) * k); }
    return { x: L.x, y: L.y, z: L.z, holder: -1, flight: null, spin: t * 6, kind: 'loose' };
  }
  /** The loose ball the engine tracks, between its samples (court feet). */
  private looseAt(tt: number) {
    // (the row after this one by its index: rebuilding it from a time, (k + 1) / hz * hz can floor back to k, and the ball
    // stood still for a frame and then made up for it in the next, every other sample)
    // (a loose ball the next sample puts in a man's hands, the engine picks up wherever he is: it carries on its way here, and
    // the pick-up slides it into his hands from there, rather than jumping half the gap in one frame)
    const T = this.rec.tracks, a = this.ballRow(tt), k = a.k, u = clamp(tt * T.hz - k, 0, 1), n1 = this.ballRowAt(k + 1), p0 = this.ballRowAt(k - 1);
    const b = n1.h >= 0 && n1.k > k ? (p0.h < 0 && p0.k < k ? { x: 2 * a.x - p0.x, y: 2 * a.y - p0.y, z: Math.max(0, 2 * a.z - p0.z) } : a) : n1;
    const pa = this.w(a.x, a.y), pb = this.w(b.x, b.y);
    return { x: pa.x + (pb.x - pa.x) * u, y: pa.y + (pb.y - pa.y) * u, z: Math.max(0.4, a.z + (b.z - a.z) * u) };
  }

  /** The ball as the court draws it: like ball(), and a flight leaves the passer's (or shooter's) hands and ends in the
   *  catcher's (the arc is bent toward them over the whole flight, so it never kinks), a handoff slides from hand to hand.
   *  hand(i): the holder's ball point this frame; handAt(i, t): his ball point at another time. */
  ballDrawn(t: number, hand: (i: number) => { x: number; y: number; z: number } | null, handAt: (i: number, at: number) => number[]): BallState {
    const b = this.ball(t, hand), fl = b.flight, ease = (u: number) => u * u * (3 - 2 * u);
    if (fl) {
      const e = ease(clamp((t - fl.t0) / Math.max(1e-3, fl.t1 - fl.t0), 0, 1));
      // a bounce pass still meets the floor: its height is bent only before the bounce (toward the passer) and after (the catcher)
      // a high pass (a lob, an overhead or a skip) goes up out of the hands at once and comes down into them late: its height is bent
      // toward the hands only over the first and last fifth, so it clears the man it was thrown over (a body in its line)
      const u = clamp((t - fl.t0) / Math.max(1e-3, fl.t1 - fl.t0), 0, 1), bz = fl.kind === 'bounce', hi = fl.kind === 'lob' || fl.kind === 'overhead' || fl.kind === 'skip';
      const e0 = bz ? Math.max(0, 1 - u / 0.55) : hi ? 1 - ease(clamp(u / 0.2, 0, 1)) : 1 - e, e1 = bz ? Math.max(0, (u - 0.55) / 0.45) : hi ? ease(clamp((u - 0.8) / 0.2, 0, 1)) : e;
      if (fl.from >= 0) { const h = this.handoffAt(fl.from, fl.t0, handAt) || handAt(fl.from, fl.t0), p = this.w(fl.fx, fl.fy); b.x += (h[0] - p.x) * (1 - e); b.y += (h[1] - p.y) * (1 - e); b.z += (h[2] - fl.z0) * e0; }
      if (fl.to >= 0) { const h = handAt(fl.to, fl.t1), p = this.w(fl.tx, fl.ty); b.x += (h[0] - p.x) * e; b.y += (h[1] - p.y) * e; b.z += (h[2] - fl.z1) * e1; }
      // off the bounce it rises into the hands and slows as it gets there (it does not fly up at full speed and stop dead in them)
      if (bz && u > 0.55) { const top = fl.to >= 0 ? handAt(fl.to, fl.t1)[2] : fl.z1; b.z = top * Math.sin(Math.PI / 2 * (u - 0.55) / 0.45); }
    } else if (b.holder >= 0) { const p = this.handoffAt(b.holder, t, handAt, [b.x, b.y, b.z]); if (p) { b.x = p[0]; b.y = p[1]; b.z = p[2]; if (this.handoffs.some((q) => q.d && q.to === b.holder && t >= q.t - 1e-6 && t < q.t + q.d)) { b.kind = 'air'; b.holder = -1; } } } // a free throw coming back to the shooter is in the air until he has it
    return b;
  }
  /** Where the ball is while it slides into player i's hands from a handoff or off the floor (null when it is not). */
  private handoffAt(i: number, t: number, handAt: (i: number, at: number) => number[], at?: number[]): number[] | null {
    const ho = this.handoffs.find((q) => q.to === i && t >= q.t - 1e-6 && t < q.t + (q.d || 0.15)); if (!ho) return null;
    const d = ho.d || 0.15, q = ho.from >= 0 ? null : this.ball(ho.t - 1 / HZ), h = q ? [q.x, q.y, q.z] : handAt(ho.from, ho.t), e = at || handAt(i, t), u0 = clamp((t - ho.t) / d, 0, 1), u = u0 * u0 * (3 - 2 * u0);
    const dip = ho.d ? Math.sin(Math.PI * u) * Math.max(0, (h[2] + e[2]) / 2 - 0.5) : 0; // the long one bounces off the floor on its way
    return [h[0] + (e[0] - h[0]) * u, h[1] + (e[1] - h[1]) * u, h[2] + (e[2] - h[2]) * u - dip];
  }

  /** The events between two times (for sounds and call-outs), in order. */
  eventsBetween(t0: number, t1: number): SimEvent[] { return this.events.filter((e) => e.t > t0 && e.t <= t1); }
}
