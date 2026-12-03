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

export const HZ = 60;
export const RIM = { x: 0, y: 5.25, z: 10 };
const CL = 94, TAU = Math.PI * 2, TURN = 11;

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
}
export interface BallState { x: number; y: number; z: number; holder: number; flight: Flight | null; spin: number; kind: 'held' | 'dribble' | 'air' | 'loose' | 'net' | 'rim' }
export interface Roster { name: string; hgt: number; wgt: number; team: number; num: number; mine: boolean; hair?: number }

/** One shot, as the court needs it: who, when, where from, how it went. */
export interface ShotMark { flight: Flight; shooter: number; t0: number; t1: number; x: number; y: number; make: boolean; result: string; open: number; contestBy: number; blockedBy: number; type: string; pts: number }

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
  private K = 8;
  private drawn: Flight[] = [];

  constructor(rec: Recording, roster: Roster[]) {
    this.rec = rec; this.off = rec.off; this.roster = roster; this.events = rec.events;
    this.dur = rec.dur; this.n = Math.max(2, Math.floor(rec.dur * HZ) + 1);
    this.B = new Float32Array(this.n * 10 * this.K); this.A = new Uint8Array(this.n * 10);
    // a blocked shot is recorded as a flight to the rim that ends at the block: draw it stopping a few feet out of the hand
    this.drawn = rec.flights.map((f) => f.shot && f.shot.result === 'blocked' ? Object.assign({}, f, { tx: f.fx + (f.tx - f.fx) * Math.min(1, 4 / Math.max(4, Math.hypot(f.tx - f.fx, f.ty - f.fy))), ty: f.fy + (f.ty - f.fy) * Math.min(1, 4 / Math.max(4, Math.hypot(f.tx - f.fx, f.ty - f.fy))), z1: f.z0 + 1.6, apex: f.z0 + 2.2 }) : f);
    rec.flights.forEach((f) => { if (f.kind === 'shot' && f.shot) { const p = this.w(f.fx, f.fy); this.shots.push({ flight: f, shooter: f.from, t0: f.t0, t1: f.t1, x: p.x, y: p.y, make: f.shot.make, result: f.shot.result, open: f.shot.open, contestBy: f.shot.contestBy, blockedBy: f.shot.blockedBy, type: f.shot.type, pts: f.shot.pts }); } });
    this.build();
  }

  /** World (recording) coordinates to drawing coordinates. */
  w(x: number, y: number) { return this.off === 0 ? { x: 25 - x, y: CL - y } : { x: x - 25, y }; }
  /** A world facing (degrees) to a drawing facing (radians). */
  wf(deg: number) { const r = deg * Math.PI / 180; return this.off === 0 ? wrap(r + Math.PI) : wrap(r); }

  private track(k: number, i: number) {
    const T = this.rec.tracks, m = T.t.length, kk = clamp(k, 0, m - 1), o = (kk * 10 + i) * PLAYER_FIELDS, p = T.p;
    return { x: p[o], y: p[o + 1], vx: p[o + 2], vy: p[o + 3], f: p[o + 4], a: p[o + 5], ph: p[o + 6] };
  }

  private build() {
    const T = this.rec.tracks, hz = T.hz, m = T.t.length, K = this.K;
    const SHOOT = ACTIONS.indexOf('shoot'), CONTEST = ACTIONS.indexOf('contest');
    for (let i = 0; i < 10; i++) {
      const H = (this.roster[i] ? this.roster[i].hgt : 78) / 12;
      let face = NaN, lastF = NaN, v = 0, gp = i * 1.7, lx = NaN, ly = NaN;
      for (let s = 0; s < this.n; s++) {
        const t = s / HZ, ft = t * hz, k = Math.floor(ft), u = ft - k;
        const a = this.track(k - 1, i), b = this.track(k, i), c = this.track(k + 1, i), d = this.track(k + 2, i);
        let x = cr(a.x, b.x, c.x, d.x, u), y = cr(a.y, b.y, c.y, d.y, u);
        if (Math.hypot(c.x - b.x, c.y - b.y) > 8) { x = b.x; y = b.y; } // a jump in the track (a reset): no swoop
        const p = this.w(x, y);
        // speed: from the drawn path, smoothed
        const sp = isNaN(lx) ? 0 : Math.hypot(p.x - lx, p.y - ly) * HZ; lx = p.x; ly = p.y;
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
        // a contest: up toward the shooter, off the floor when close
        if (act === CONTEST) {
          const q = this.shots.find((q2) => q2.contestBy === i && Math.abs(q2.t0 - t) < 1);
          if (q) { const sp2 = this.bodyPos(q.shooter, t), dd = Math.hypot(sp2.x - p.x, sp2.y - p.y); f = wrap(face + wrap(Math.atan2(sp2.y - p.y, sp2.x - p.x) - face) * 0.6); face = f; if (dd < 6 || q.blockedBy === i) z = (q.blockedBy === i ? 2.4 : 1.5) * Math.max(0, Math.sin(Math.PI * clamp(ap * 1.25, 0, 1))); }
        }
        // gait: a stride grows with height and speed; the phase moves with the ground covered, so feet stay planted
        const an = ACTIONS[act], stride = (an === 'sprint' ? 8.6 : an === 'run' || an === 'drive' || an === 'cut' ? 7.2 : an === 'slide' ? 3.0 : an === 'closeout' ? 3.6 : an === 'backpedal' ? 3.8 : 4.8) * H / 6.6;
        if (z === 0) gp += sp / HZ / stride * TAU;
        // no whipping round: at most TURN radians a second (a contest or a shot squares up quickly, not in one frame)
        if (!isNaN(lastF)) { const d = wrap(f - lastF), mx = TURN / HZ; if (d > mx) f = wrap(lastF + mx); else if (d < -mx) f = wrap(lastF - mx); }
        lastF = f; face = f;
        const o = (s * 10 + i) * K;
        this.B[o] = p.x; this.B[o + 1] = p.y; this.B[o + 2] = z; this.B[o + 3] = f; this.B[o + 4] = v; this.B[o + 5] = ap; this.B[o + 6] = gp; this.B[o + 7] = 0;
        this.A[s * 10 + i] = act;
      }
    }
    // the scorer celebrates once the ball is through
    const mk = this.shots.filter((q) => q.make).pop();
    if (mk) for (let s = 0; s < this.n; s++) { const t = s / HZ, c = clamp((t - mk.t1 - 0.15) / 0.35, 0, 1); if (c > 0) this.B[(s * 10 + mk.shooter) * K + 7] = c; }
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
    o.hold = this.holder(t) === i;
    if (o.cel > 0) { o.act = 'idle'; o.v = 0; }
    return o;
  }

  private ballRow(t: number) { const T = this.rec.tracks, m = T.t.length, k = clamp(Math.floor(t * T.hz), 0, m - 1), o = k * BALL_FIELDS, b = T.b; return { x: b[o], y: b[o + 1], z: b[o + 2], h: b[o + 3], fl: b[o + 4], k }; }

  /** Who has the ball at time t (-1: nobody). */
  holder(t: number): number {
    if (this.flightAt(t)) return -1;
    const r = this.ballRow(clamp(t, 0, this.dur));
    if (r.h < 0) { const nf = this.nextFlight(t); if (nf && nf.from >= 0) return nf.from; } // still in his hands until it leaves them
    return r.h;
  }
  /** The flight in the air at time t, if any. */
  flightAt(t: number): Flight | null { const F = this.drawn; for (let k = 0; k < F.length; k++) if (t >= F[k].t0 && t < F[k].t1) return F[k]; return null; }
  /** A flight that starts within the next few hundredths of a second (the recording can leave the ball with nobody just before a release). */
  private nextFlight(t: number): Flight | null { const F = this.drawn; for (let k = 0; k < F.length; k++) if (F[k].t0 >= t && F[k].t0 - t < 0.06) return F[k]; return null; }

  /** The ball at time t. `hand` gives the holder's hand point (from the rig) when the drawing knows it. */
  ball(t: number, hand?: (i: number) => { x: number; y: number; z: number } | null): BallState {
    const fl = this.flightAt(t);
    if (fl) { const q = flightAt(fl, t), p = this.w(q.x, q.y); return { x: p.x, y: p.y, z: q.z, holder: -1, flight: fl, spin: (t - fl.t0) * (fl.kind === 'shot' ? 14 : 9), kind: 'air' }; }
    // just off a shot: through the net, or off the rim
    const sh = this.shots.find((q) => t >= q.t1 && t < q.t1 + 0.9 && q.result !== 'blocked' && q.result !== 'airball');
    if (sh) {
      const dt = t - sh.t1;
      if (sh.make) { // through the net, then down to the floor with a bounce
        if (dt < 0.25) return { x: RIM.x, y: RIM.y + dt * 0.8, z: 10 - dt * 14, holder: -1, flight: null, spin: dt * 6, kind: 'net' };
        const d2 = dt - 0.25, z = Math.max(0.4, 6.5 - 9 * d2 - 16 * d2 * d2), bz = z <= 0.41 ? 0.4 + Math.abs(Math.sin((d2 - 0.4) * 7)) * 1.4 * Math.exp(-(d2 - 0.4) * 3) : z;
        return { x: RIM.x, y: RIM.y + 0.2 + d2 * 1.2, z: bz, holder: -1, flight: null, spin: dt * 4, kind: 'net' };
      }
      if (dt < 0.5) { // off the iron toward where the track picks it up
        const tgt = this.ballRow(sh.t1 + 0.5), to = this.w(tgt.x, tgt.y), u = dt / 0.5, kick = sh.result === 'front-rim' ? [0, 1.2] : sh.result === 'back-rim' ? [0, -0.8] : [Math.sign(to.x - RIM.x || 1) * 1.1, 0.3];
        const sx = RIM.x + kick[0] * 0.6, sy = RIM.y + kick[1] * 0.6;
        const z = 10.2 + (Math.max(0.4, tgt.z || 0.4) - 10.2) * u + 5 * u * (1 - u) * 1.6;
        return { x: sx + (to.x - sx) * u, y: sy + (to.y - sy) * u, z, holder: -1, flight: null, spin: dt * 10, kind: 'rim' };
      }
    }
    const tt = clamp(t, 0, this.dur), r = this.ballRow(tt);
    if (r.h < 0) { const nf = this.nextFlight(tt); if (nf && nf.from >= 0) r.h = nf.from; }
    if (r.h >= 0) {
      const hp = hand ? hand(r.h) : null;
      if (hp) return { x: hp.x, y: hp.y, z: hp.z, holder: r.h, flight: null, spin: 0, kind: 'held' };
      const p = this.bodyPos(r.h, tt); return { x: p.x, y: p.y, z: 3, holder: r.h, flight: null, spin: 0, kind: 'held' };
    }
    const T = this.rec.tracks, ft = tt * T.hz, k = Math.floor(ft), u = ft - k, a = this.ballRow(tt), b = this.ballRow(Math.min(this.dur, (k + 1) / T.hz));
    const pa = this.w(a.x, a.y), pb = this.w(b.x, b.y);
    return { x: pa.x + (pb.x - pa.x) * u, y: pa.y + (pb.y - pa.y) * u, z: Math.max(0.4, a.z + (b.z - a.z) * u), holder: -1, flight: null, spin: t * 6, kind: 'loose' };
  }

  /** The events between two times (for sounds and call-outs), in order. */
  eventsBetween(t0: number, t1: number): SimEvent[] { return this.events.filter((e) => e.t > t0 && e.t <= t1); }
}
