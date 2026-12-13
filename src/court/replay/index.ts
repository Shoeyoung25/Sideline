// Copyright (c) 2026 Shuyang Fei. All rights reserved. Not licensed for use, copying or distribution; see LICENSE.
/* The slow-mo shot replay. Only the shooter, the man contesting him (if there is one), the ball and the rim, on black.

   For the V2 court (src/court/player.ts) this exports `replayHook`:
     pick(rec, ctx?)                       -> { flight } | null   (should this possession get a slow-mo? see pick.ts)
     play(host, rec, flight, roster, opts) -> { done, stop }      (mounts a canvas over host, plays, removes itself)
   Tap or click the replay to skip it. Under prefers-reduced-motion only game deciders are replayed (pick.ts). */
import type { Recording, Flight } from '../../contract';
import { playerAt, ACTIONS } from '../../contract';
import { plan, type ShotInput, type Track, type Who, type Plan } from './plan';
import { pickReplay, type PickContext, type Pick } from './pick';
import { cameraPath, drawFrame, hudBand, timeline, type Labels } from './scene';

export { plan, pickReplay, timeline, cameraPath, drawFrame };
export type { ShotInput, Plan, PickContext, Pick };

export interface Roster { name: string; hgt: number; wgt?: number; team: number; num?: number; mine?: boolean }

/** The replay's input, read out of an event-contract Recording. */
export function shotInput(rec: Recording, flightId: number, roster: Roster[]): ShotInput | null {
  const f = rec.flights.find((q) => q.id === flightId); if (!f || !f.shot) return null;
  const s = f.shot, cIdx = s.blockedBy >= 0 ? s.blockedBy : s.contestBy;
  const track = (i: number): Track => { const out: Track = []; const T = rec.tracks.t; for (let k = 0; k < T.length; k++) { if (T[k] < f.t0 - 1.6 || T[k] > f.t1 + 1.8) continue; const q = playerAt(rec, k, i); out.push([T[k], q.x, q.y, q.facing, q.action, q.phase]); } return out; };
  const who = (i: number): Who => ({ name: roster[i] ? roster[i].name : 'Player', hgt: roster[i] ? roster[i].hgt : 78, team: i < 5 ? 0 : 1, num: roster[i] && roster[i].num != null ? roster[i].num : (i % 5) + 1, mine: roster[i] ? !!roster[i].mine : i < 5 });
  void ACTIONS;
  return { flight: f, seed: rec.seed, shooter: who(f.from), contest: cIdx >= 0 ? who(cIdx) : null, tracks: { shooter: track(f.from), contest: cIdx >= 0 ? track(cIdx) : null } };
}

const RES: Record<string, string> = { swish: 'SWISH', 'rim-in': 'IN', 'front-rim': 'OFF THE FRONT', 'back-rim': 'OFF THE BACK', 'side-rim': 'OFF THE SIDE', airball: 'AIRBALL', blocked: 'BLOCKED' };
export function labelsFor(p: Plan, f: Flight): Labels {
  const s = f.shot!, inp = p.input, what = p.kind === 'dunk' ? 'dunk' : p.kind === 'layup' ? 'layup' : s.type === 'three' ? 'three' : 'jumper';
  const title = inp.shooter.name + ' ' + what + (inp.contest ? (p.blocked ? ' · ' + inp.contest.name + ' rises' : ' · contested by ' + inp.contest.name) : ' · open look');
  const result = p.blocked ? 'BLOCKED BY ' + inp.contest!.name.toUpperCase() : (p.kind === 'dunk' && s.make ? 'SLAM' : RES[p.shown] || '') + (s.make ? ' · +' + s.pts : '');
  return { title, result };
}

export interface PlayOpts { speed?: number; labels?: boolean }
/** Play one shot's slow-mo over a host element. Resolves `done` when it ends, is tapped, or stop() is called. */
export function playReplay(host: HTMLElement, rec: Recording, flightId: number, roster: Roster[], opts: PlayOpts = {}): { done: Promise<void>; stop(): void } {
  const inp = shotInput(rec, flightId, roster); if (!inp) return { done: Promise.resolve(), stop() {} };
  const p = plan(inp), tl = timeline(p, opts.speed || 1), f = inp.flight, mineTeam = inp.shooter.mine ? inp.shooter.team : 1 - inp.shooter.team;
  const cv = document.createElement('canvas'), g = cv.getContext('2d')!;
  cv.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;z-index:20;cursor:pointer;touch-action:manipulation;background:#000';
  cv.setAttribute('role', 'img'); const L = labelsFor(p, f); cv.setAttribute('aria-label', 'Slow-motion replay: ' + L.title + '. ' + L.result + '. Tap to skip.');
  host.appendChild(cv);
  let W = 0, H = 0, dpr = 1, cam: ReturnType<typeof cameraPath> | null = null, raf = 0, t0 = -1, ended = false, finish: () => void = () => {};
  const done = new Promise<void>((r) => { finish = r; });
  const size = () => { const w = host.clientWidth || 390, h = host.clientHeight || 600; if (w === W && h === H) return; W = w; H = h; dpr = Math.min(2, window.devicePixelRatio || 1); cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); const band = opts.labels === false ? 0 : hudBand(W, L, (font, text) => { g.font = font; return g.measureText(text).width; }); cam = cameraPath(p, tl, W, H, band); }; // the camera keeps the action below the caption, so the words never cover anyone
  const stop = () => { if (ended) return; ended = true; cancelAnimationFrame(raf); cv.remove(); finish(); };
  const frame = (now: number) => {
    if (ended) return; if (t0 < 0) t0 = now; size();
    const tau = (now - t0) / 1000;
    drawFrame(g, p, tl, cam!, Math.min(tau, tl.len), W, H, dpr, opts.labels === false ? undefined : L, mineTeam);
    if (tau > tl.len + 0.5) { stop(); return; }
    raf = requestAnimationFrame(frame);
  };
  cv.addEventListener('pointerup', stop);
  raf = requestAnimationFrame(frame);
  return { done, stop };
}

/** The hook the V2 court calls (re-export it from src/court/index.ts as `replayHook`). */
export const replayHook = {
  pick(rec: Recording, ctx?: Partial<PickContext>): { flight: number; why: string } | null {
    const c: PickContext = { score: ctx && ctx.score ? ctx.score : [0, 0], possLeft: ctx && ctx.possLeft != null ? ctx.possLeft : 9, clockLeft: ctx ? ctx.clockLeft : undefined, sinceLast: ctx && ctx.sinceLast != null ? ctx.sinceLast : 9,
      reducedMotion: ctx && ctx.reducedMotion != null ? ctx.reducedMotion : typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches };
    const p = pickReplay(rec, c); return p ? { flight: p.flight, why: p.why } : null;
  },
  play(host: HTMLElement, rec: Recording, flight: number, roster: Roster[], opts?: PlayOpts) { return playReplay(host, rec, flight, roster, opts); },
};
