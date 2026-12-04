/* The V2 court player: plays one recorded possession on the Studio Ink court, at 60 frames a second.
   It answers to the watch screen exactly like the V1 recording player (Board.player): the same callbacks for the story
   feed, the timeline, the man with the ball, the shot clock, sounds and the end, and the same start / speed / skip / stop.
   It never changes the play: it only reads the Recording (and the V1 frames for the shot clock and the coach's notes). */
import { Application, Container, EventsTicker, Graphics, Text, Ticker } from 'pixi.js';
import type { Recording } from '@sl/contract';
import { Camera } from './camera';
import { Motion, RIM } from './motion';
import type { Body, Roster, ShotMark } from './motion';
import { rig, ballInHands } from './rig';
import type { Joints } from './rig';
import { drawBody } from './body';
import { buildFloor, drawCheer, drawHoop } from './floor';
import { LOOK } from './look';
import { Keepout, place, touches } from './place';

export interface CourtData { rec: Recording; frames?: string[]; log: [number, string, string][]; pts: number }
export interface CourtMeta {
  roster: Roster[];          // per player index (0..9)
  mine: number;              // which team is the person watching (0 or 1)
  speed?: number;
  depth?: number;            // feet of floor to show from the baseline (the watch screen's fit)
  name?: string;             // the gym's name, painted on the floor
  tags?: Record<number, string>;     // V1 note codes -> words (Board's TAG table)
  trait?: (i: number, code: number) => string;
  calm?: boolean;            // Reduce Motion
  label?: string;            // the canvas's accessible name
  replay?: ReplayHook | null;
  replayCtx?: Omit<ReplayCtx, 'reducedMotion'>;
  onReplay?: (played: boolean) => void; // told once per run whether a slow-mo played
}
export interface CourtCallbacks {
  log?: (text: string, kind: string) => void; prog?: (p: number) => void; hold?: (i: number) => void;
  clock?: (s: number) => void; done?: () => void; fx?: (kind: string, v?: any) => void;
}
/** The slow-mo replay (its own thread builds it): asked once the play ends; when it wants the moment, it plays over the court
 *  (host is the court's stage, position: relative). stop() must end it at once; the court then goes on without waiting for done. */
export interface ReplayOpts { calm: boolean; speed: number; mine: number }
/** What the replay needs to judge a moment: the score before this trip, trips left (this one included), trips since the last slow-mo. */
export interface ReplayCtx { score: number[]; possLeft: number; sinceLast: number; clockLeft?: number; reducedMotion: boolean }
export interface ReplayHook { pick: (rec: Recording, ctx?: ReplayCtx) => { flight: number } | null; play: (host: HTMLElement, rec: Recording, flight: number, roster: Roster[], opts: ReplayOpts) => { done: Promise<any>; stop: () => void } }

const FPS = 15, LEAD = 0.45;

export interface CourtPlayer { tick(dt: number): void; seek(t: number): void; start(manual?: boolean): void; stop(): void; speed(v: number): void; skip(): void; still(): void; destroy(): void; ready: Promise<boolean>; stats(): { frames: number; ms: number; worst: number; zoom: number; render: number } }

export function courtPlayer(host: HTMLElement, data: CourtData, meta: CourtMeta, cb: CourtCallbacks): CourtPlayer {
  const rec = data.rec, M = new Motion(rec, meta.roster), calm = !!meta.calm, mineTeam = meta.mine;
  const frames = (data.frames || []).map((s) => s.split(',').map(Number)), dur = M.dur;
  const app = new Application(), cam = new Camera();
  let fired = false, run = 0, W = 0, Hh = 0, t = -LEAD, tReal = 0, last = 0, raf = 0, speed = meta.speed || 1, stopped = true, done = false, ended = false, endAt = 0, logAt = 0, lastHolder = -2, slowUntil = 0, inited = false, destroyed = false;
  let frameDt = 1 / 60, pendingStart = false, cheerT = -1, rimT = -1, shotsSeen = new Set<number>(), replaying: { done: Promise<any>; stop: () => void } | null = null;
  const L: any = {}, perf = { frames: 0, ms: 0, worst: 0, zoom: 1, render: 0 };
  const bodies: Body[] = Array.from({ length: 10 }, () => ({} as Body)), tmpBody = {} as Body;
  // words never cover a player, the ball or the rim: every inked body part's screen box, the ball and the hoop, each frame
  const parts: number[][] = Array.from({ length: 10 }, () => []), keep = new Keepout(), was: Record<string, { who: number; off: number[] } | null> = {};
  const debug = !!(window as any).__courtDebug;
  /** Put label `key` (about player `who`, w x h px) at the nearest clear spot to (ax, ay) + prefs; null when there is none. */
  function spot(key: string, who: number, w: number, h: number, ax: number, ay: number, prefs: number[][]) {
    const pv = was[key] && was[key]!.who === who ? was[key]!.off : null, p = place(keep, w, h, ax, ay, prefs, W, Hh, pv);
    if (!p.clear) { was[key] = null; return null; }
    was[key] = { who, off: [p.x - ax, p.y - ay] }; return p;
  }
  // the end, said once per run: after the play (and its replay), or at once on Skip
  function finishOnce() { if (fired || destroyed) return; fired = true; if (cb.done) cb.done(); }
  let rimShot: ShotMark | null = null;

  // ---- one call-out at a time: the newest, most important thing, said once, near who did it ----
  type Note = { txt: string; i: number; t0: number; pri: number; tone: 'navy' | 'go' | 'red' };
  let note: Note | null = null;
  function say(n: Note) { if (note && note.txt === n.txt && note.i === n.i) return; if (note && tReal - note.t0 < 0.7 && note.pri > n.pri) return; note = n; }

  const ready = app.init({ antialias: true, resolution: Math.min(2, window.devicePixelRatio || 1), autoDensity: true, backgroundAlpha: 0, width: 10, height: 10, autoStart: false, sharedTicker: false, preference: 'webgl' }).then(() => {
    if (destroyed) { app.destroy(true); return false; }
    app.ticker.stop();
    try { EventsTicker.removeTickerListener(); Ticker.system.stop(); const ev = (app.renderer as any).events; if (ev && ev.destroy) ev.destroy(); } catch (e) { /* no event system */ } // nothing on the court is touched: no input loop, no listeners
    (app.canvas as HTMLCanvasElement).style.touchAction = '';
    const cv = app.canvas as HTMLCanvasElement; cv.setAttribute('role', 'img'); cv.setAttribute('aria-label', meta.label || 'The possession playing out.'); cv.style.display = 'block'; cv.style.width = '100%'; cv.style.height = '100%';
    host.appendChild(cv);
    L.world = app.stage.addChild(new Container());       // floor, stands and floor marks: in feet, moved by the camera
    L.floor = L.world.addChild(buildFloor(meta.depth || 47, { name: meta.name }));
    L.cheer = L.world.addChild(new Graphics());
    L.shadows = L.world.addChild(new Graphics());
    L.marks = L.world.addChild(new Graphics());          // screens, the handler's ring, the shot chart mark, the make rings
    L.hoopBack = app.stage.addChild(new Graphics());
    L.trail = app.stage.addChild(new Graphics());
    L.bodies = app.stage.addChild(new Graphics());
    L.nums = app.stage.addChild(new Container());
    L.num = meta.roster.map((r, i) => { const tx = new Text({ text: String(r.num || (i % 5) + 1), style: { fontFamily: 'Archivo, system-ui, sans-serif', fontWeight: '900', fontSize: 12, fill: (i < 5 ? 0 : 1) === mineTeam ? LOOK.mine.num : LOOK.theirs.num, stroke: { color: (i < 5 ? 0 : 1) === mineTeam ? LOOK.mine.jersey : LOOK.theirs.jersey, width: 3, join: 'round' } } }); tx.anchor.set(0.5); tx.resolution = 3; return L.nums.addChild(tx); });
    L.hoop = app.stage.addChild(new Graphics());
    L.ballHi = app.stage.addChild(new Graphics());       // the ball when it is above the rim
    L.name = app.stage.addChild(new Text({ text: '', style: { fontFamily: 'Archivo, system-ui, sans-serif', fontWeight: '900', fontSize: 11, fill: LOOK.chalk, stroke: { color: LOOK.navy, width: 3 }, letterSpacing: 0.5 } })); L.name.anchor.set(0.5, 0); L.name.resolution = 2;
    L.callBox = app.stage.addChild(new Graphics());
    L.call = app.stage.addChild(new Text({ text: '', style: { fontFamily: 'Archivo, system-ui, sans-serif', fontWeight: '900', fontSize: 11, fill: LOOK.chalk, letterSpacing: 0.6 } })); L.call.resolution = 2;
    L.stick = app.stage.addChild(new Graphics());
    L.stickT = app.stage.addChild(new Text({ text: '', style: { fontFamily: 'Archivo, system-ui, sans-serif', fontWeight: '900', fontSize: 12, fill: LOOK.navy, letterSpacing: 0.4 } })); L.stickT.resolution = 2; L.stickT.anchor.set(0.5);
    inited = true; fit(); if ((window as any).__courtDebug) (window as any).__courtL = L;
    if (typeof ResizeObserver !== 'undefined') { L.ro = new ResizeObserver(() => { fit(); if (stopped) draw(); }); L.ro.observe(host); }
    if (pendingStart) api.start(); else draw();
    return true;
  }).catch(() => { try { app.destroy(true); } catch (e) { /* never made */ } return false; }); // half-built: free the GL context now

  function fit() {
    const w = Math.max(10, Math.round(host.clientWidth || 340)), h = Math.max(10, Math.round(host.clientHeight || 300));
    if (w === W && h === Hh) return; W = w; Hh = h; app.renderer.resize(w, h); cam.reset();
  }

  // ---- what happens when, from the recording ----
  const shotOf = (tt: number): ShotMark | null => M.shots.find((s) => tt >= s.t0 - 0.35 && tt < s.t1 + 1.1) || null;
  const lastShot = M.shots.length ? M.shots[M.shots.length - 1] : null;
  function frameAt(tt: number) { return frames.length ? frames[Math.max(0, Math.min(frames.length - 1, Math.floor(tt * FPS)))] : null; }
  function dribbleAt(i: number, tt: number) { const c = (tt * 2.3 + i * 0.37) % 1; return c < 0.5 ? c * 2 : 2 - c * 2; } // 0 in the hand .. 1 on the floor and back, about two bounces a second

  function draw() {
    if (!inited) return;
    const t0p = performance.now();
    const tt = ended ? dur + Math.min(Motion.TAIL, tReal - endAt) : Math.max(0, t);
    // bodies, rigs and the ball
    const J: Joints[] = [];
    for (let i = 0; i < 10; i++) { M.body(i, tt, bodies[i]); J[i] = rig(bodies[i], dribbleAt(i, tt)); }
    const ball = M.ball(tt, (h) => (h >= 0 && J[h] ? ((p) => ({ x: p[0], y: p[1], z: p[2] }))(ballInHands(bodies[h], J[h], dribbleAt(h, tt))) : null));
    // a flight leaves from the passer's or shooter's hands and ends in the catcher's: ease the true arc into the hands
    if (ball.flight) {
      const fl = ball.flight, ease = (u: number) => u * u * (3 - 2 * u);
      const handAt = (i: number, at: number) => { const b = M.body(i, at, tmpBody); return ballInHands(b, rig(b, 0), 0); };
      if (fl.from >= 0 && tt - fl.t0 < 0.14) { const h = handAt(fl.from, fl.t0), u = ease(Math.max(0, (tt - fl.t0) / 0.14)); ball.x = h[0] + (ball.x - h[0]) * u; ball.y = h[1] + (ball.y - h[1]) * u; ball.z = h[2] + (ball.z - h[2]) * u; }
      if (fl.to >= 0 && fl.t1 - tt < 0.12) { const h = handAt(fl.to, fl.t1), u = ease(Math.max(0, 1 - (fl.t1 - tt) / 0.12)); ball.x += (h[0] - ball.x) * u; ball.y += (h[1] - ball.y) * u; ball.z += (h[2] - ball.z) * u; }
    }
    // the camera: the half court, the ball in view, closer on a shot
    const sh = shotOf(tt);
    let box: { x0: number; y0: number; x1: number; y1: number } | null = null;
    if (sh && !ended) { const s = bodies[sh.shooter], xs = [s.x, RIM.x], ys = [s.y, RIM.y]; if (sh.contestBy >= 0) { xs.push(bodies[sh.contestBy].x); ys.push(bodies[sh.contestBy].y); } box = { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) }; }
    cam.aim(W, Hh, { ball, box, all: bodies, depth: meta.depth || 47, calm }); cam.step(frameDt);
    const fs = cam.floorScale; L.world.scale.set(fs); L.world.x = cam.sx - cam.cx * fs; L.world.y = cam.sy - cam.cy * fs;
    // floor marks
    const mk: Graphics = L.marks; mk.clear();
    for (let i = 0; i < 10; i++) { const b = bodies[i]; if (b.act === 'screen') { const a = [b.x + Math.cos(b.f) * 1.4, b.y + Math.sin(b.f) * 1.4], sd = [-Math.sin(b.f) * 1.6, Math.cos(b.f) * 1.6]; mk.moveTo(a[0] - sd[0], a[1] - sd[1]).lineTo(a[0] + sd[0], a[1] + sd[1]).stroke({ width: 0.35, color: LOOK.handler, alpha: 0.85, cap: 'round' }); } }
    if (ball.holder >= 0 && !ended) { const hb = bodies[ball.holder]; mk.circle(hb.x, hb.y, 2.3).stroke({ width: 0.34, color: LOOK.handler, alpha: 0.95 }); }
    if (rimT >= 0 && rimShot && rimShot.make && !calm) { const age = (tReal - rimT) / 0.8, big = rimShot.pts >= 3; for (let q = 0; q < 3; q++) { const ag = age - q * 0.15; if (ag > 0 && ag < 1) mk.circle(RIM.x, RIM.y, 1.6 + ag * (big ? 15 : 10)).stroke({ width: 0.5 * (1 - ag), color: LOOK.go, alpha: 0.9 * (1 - ag) }); } }
    if (ended && lastShot) { // the shot chart mark: a ball where it went in from, an X where it did not
      const ea = calm ? 1 : Math.min(1, (tReal - endAt) / 0.35), r = 1.0 * (calm ? 1 : 0.6 + 0.4 * ea);
      if (lastShot.make) mk.circle(lastShot.x, lastShot.y, r).fill({ color: LOOK.go, alpha: ea }).stroke({ width: 0.25, color: LOOK.navy, alpha: ea });
      else { mk.moveTo(lastShot.x - r, lastShot.y - r).lineTo(lastShot.x + r, lastShot.y + r).moveTo(lastShot.x + r, lastShot.y - r).lineTo(lastShot.x - r, lastShot.y + r).stroke({ width: 0.55, color: LOOK.navy, alpha: ea, cap: 'round' }); mk.moveTo(lastShot.x - r, lastShot.y - r).lineTo(lastShot.x + r, lastShot.y + r).moveTo(lastShot.x + r, lastShot.y - r).lineTo(lastShot.x - r, lastShot.y + r).stroke({ width: 0.28, color: LOOK.chalk, alpha: ea, cap: 'round' }); }
    }
    // shadows: one key light high to the upper left; a jump lifts a player off his shadow
    const shd: Graphics = L.shadows; shd.clear();
    for (let i = 0; i < 10; i++) { const b = bodies[i], o = 0.16 * b.H + b.z * 0.5; shd.ellipse(b.x + o * 0.35, b.y + o * 0.5, 1.25, 1.45).fill({ color: 0x000000, alpha: Math.max(0.06, 0.17 - b.z * 0.025) }); }
    shd.ellipse(ball.x + 0.2 + ball.z * 0.12, ball.y + 0.3 + ball.z * 0.18, 0.45, 0.32).fill({ color: 0x000000, alpha: Math.max(0.06, 0.3 - ball.z * 0.02) });
    drawCheer(L.cheer, cheerT >= 0 && !calm ? Math.max(0, Math.min(1, (tReal - cheerT) * 3) * (1 - Math.max(0, tReal - cheerT - 1.6))) : 0, tReal);
    // the hoop behind, then bodies sorted far to near (lower to higher), the ball among them, then the board and rim
    const hit = M.shots.filter((q) => tt >= q.t1 && q.result !== 'airball' && q.result !== 'blocked').pop(), net = hit && hit.make && !calm ? tt - hit.t1 : 0, rattle = hit && !hit.make && !calm ? tt - hit.t1 : 0; // Reduce Motion: the net and rim hold still
    drawHoop(L.hoopBack, cam, 0, 0, false);
    const g: Graphics = L.bodies; g.clear(); const gh: Graphics = L.ballHi; gh.clear(); const tr: Graphics = L.trail; tr.clear();
    // a short comet behind a ball in the air, so a pass reads as a pass
    if (ball.flight && !calm) for (let k = 1; k < 10; k++) { const bt = M.ball(Math.max(ball.flight.t0, tt - k * 0.03)), q = cam.project(bt.x, bt.y, bt.z); tr.circle(q.x, q.y, 0.32 * q.s * (1 - k / 10)).fill({ color: LOOK.go, alpha: 0.45 * (1 - k / 10) }); }
    const order = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].sort((a, b) => (bodies[a].z - bodies[b].z) || (a - b));
    let ballDone = false; const high = ball.z > RIM.z + 0.2;
    const labels: { i: number; x: number; y: number; size: number }[] = [];
    for (const p of parts) p.length = 0;
    for (const i of order) {
      if (!ballDone && !high && ball.z < bodies[i].z + bodies[i].H * 0.5 && ball.holder < 0) { drawBall(g, ball, tt); ballDone = true; }
      const kit = (i < 5 ? 0 : 1) === mineTeam ? LOOK.mine : LOOK.theirs;
      const lab = drawBody(g, cam, bodies[i], J[i], kit, meta.roster[i] && meta.roster[i].hair != null ? meta.roster[i].hair! : (i * 7 + 3) % 5, parts[i]);
      labels.push({ i, x: lab.x, y: lab.y, size: lab.size });
      if (ball.holder === i && !high) { drawBall(g, ball, tt); ballDone = true; }
    }
    if (!ballDone) drawBall(high ? gh : g, ball, tt);
    drawHoop(L.hoop, cam, net, rattle, true);
    // what no word may cover: the bodies, the ball (and where it goes next), the hoop
    keep.clear(); for (const p of parts) keep.addAll(p);
    { const q = cam.project(ball.x, ball.y, ball.z); keep.addCircle(q.x, q.y, 0.39 * q.s * 1.15 + 1.6); }
    if (!ended) for (let k = 1; k <= 3; k++) { const bt = M.ball(Math.min(dur, tt + k * 0.12)); if (bt.holder < 0) { const q = cam.project(bt.x, bt.y, bt.z); keep.addCircle(q.x, q.y, 0.39 * q.s * 1.15 + 1.6); } }
    { const c = cam.project(RIM.x, RIM.y, RIM.z), l = cam.project(-3, 3.75, 12.2), r = cam.project(3, 4.25, 12.2); keep.addCircle(c.x, c.y, 0.95 * c.s); keep.add(l.x - 1, l.y - 1, r.x + 1, r.y + 1); const n = cam.project(RIM.x, RIM.y, 8.4); keep.addCircle(n.x, n.y, 0.7 * n.s); }
    // jersey numbers ride on each back (one text texture each, scaled: no text re-render per frame), hidden where a nearer body covers that back
    for (let o = 0; o < labels.length; o++) {
      const lb = labels[o], tx: Text = L.num[lb.i]; tx.x = lb.x; tx.y = lb.y; tx.scale.set(lb.size / 12); let vis = lb.size >= 7;
      if (vis) { const nw = tx.width, nh = tx.height; for (let o2 = o + 1; o2 < labels.length && vis; o2++) { const pb = parts[labels[o2].i]; for (let k = 0; k < pb.length; k += 4) if (touches(lb.x, lb.y, nw, nh, pb, k)) { vis = false; break; } } }
      tx.visible = vis;
    }
    // the name of the man with the ball (or the shooter while it is in the air), under him
    notes(tt);
    const who = ball.holder >= 0 ? ball.holder : sh && tt < sh.t1 + 0.6 ? sh.shooter : -1;
    const stickerOn = !!(sh && tt >= sh.t0 - 0.05 && tt < sh.t1 + 0.2 && !ended);
    const calling = !!(note && tReal - note.t0 < 1.0 && note.i >= 0);
    L.name.visible = who >= 0 && !ended && !stickerOn && !calling; // one label at a time: the sticker at the shot, else a call-out, else the name
    if (who >= 0 && L.name.visible) { // under him, else above, else the nearest clear floor
      const b = bodies[who], q = cam.project(b.x, b.y, 0), nm = (meta.roster[who] ? meta.roster[who].name : '').toUpperCase(); if (L.name.text !== nm) L.name.text = nm; const ns = Math.round(Math.max(10, Math.min(13, q.s * 1.3))); if (L.name.style.fontSize !== ns) L.name.style.fontSize = ns;
      const nw = L.name.width, nh = L.name.height, d = 2.4 * q.s, p = spot('name', who, nw, nh, q.x, q.y, [[0, d + nh / 2], [0, -d - nh / 2], [-(d + nw / 2), 0], [d + nw / 2, 0]]);
      if (p) { L.name.x = p.x; L.name.y = p.y - nh / 2; } else L.name.visible = false;
    }
    // the openness sticker: the only label at the shot
    const sk: Graphics = L.stick; sk.clear(); L.stickT.visible = false;
    if (sh && tt >= sh.t0 - 0.05 && tt < sh.t1 + 0.2 && !ended) {
      const o = sh.open, word = sh.result === 'blocked' ? 'BLOCKED' : o >= 85 ? 'WIDE OPEN' : o >= 55 ? 'OPEN' : o >= 30 ? 'CONTESTED' : 'SMOTHERED', col = sh.result === 'blocked' || o < 55 ? LOOK.tight : LOOK.open;
      const q = cam.project(sh.x, sh.y, 0); if (L.stickT.text !== word) L.stickT.text = word; const fz = Math.round(Math.max(11, Math.min(14, q.s * 1.4))); if (L.stickT.style.fontSize !== fz) L.stickT.style.fontSize = fz;
      const w = L.stickT.width + 14, h = L.stickT.height + 6, W8 = w * 1.08, H8 = h * 1.08 + 2, age = Math.min(1, (tt - sh.t0 + 0.05) / 0.18), sc = calm ? 1 : 0.7 + 0.3 * Math.min(1, age * 1.4) + (age < 1 ? 0.08 * Math.sin(age * Math.PI) : 0);
      // beside the shooter (below, then above, then a side), on floor where it covers no one, not the ball, not the rim
      const p = spot('stick', sh.shooter, W8, H8, q.x, q.y, [[0, 3.4 * q.s], [0, -3.6 * q.s], [-(W8 / 2 + 2.2 * q.s), 0], [W8 / 2 + 2.2 * q.s, 0], [0, 5.2 * q.s]]);
      const x = p ? p.x : 0, y = p ? p.y - 1 : 0;
      if (p) {
      sk.roundRect(x - w / 2 * sc, y - h / 2 * sc + 2, w * sc, h * sc, 6).fill(LOOK.navy); sk.roundRect(x - w / 2 * sc, y - h / 2 * sc, w * sc, h * sc, 6).fill(col).stroke({ width: 1.5, color: LOOK.navy });
      L.stickT.visible = true; L.stickT.x = x; L.stickT.y = y; L.stickT.scale.set(sc);
      }
    }
    // one call-out at a time, over the player it is about
    const cb2: Graphics = L.callBox; cb2.clear(); L.call.visible = false;
    if (calling && !stickerOn) { // never two labels at once: the sticker wins at the shot
      const n = note!, b = bodies[n.i], q = cam.project(b.x, b.y, b.H + b.z + 1), txt = n.txt.toUpperCase(); if (L.call.text !== txt) L.call.text = txt;
      const w = L.call.width + 14, h = L.call.height + 7, g0 = cam.project(b.x, b.y, 0), rise = calm ? 0 : 4 * (1 - Math.min(1, (tReal - n.t0) / 0.15));
      // over the player it is about (it rises 4 px as it lands: room is kept for that and its shadow), else the nearest clear floor
      const p = spot('call', n.i, w, h + 6, g0.x, g0.y, [[0, q.y - h / 2 - 1 - g0.y], [0, g0.y + 2.6 * q.s + h / 2 - g0.y], [-(w / 2 + 2.6 * q.s), 0], [w / 2 + 2.6 * q.s, 0]]);
      if (p) {
      const x = p.x - w / 2, y = p.y - (h + 6) / 2 + 4 - rise;
      cb2.roundRect(x, y + 2, w, h, 6).fill({ color: 0x000000, alpha: 0.6 }); cb2.roundRect(x, y, w, h, 6).fill(n.tone === 'go' ? LOOK.go : n.tone === 'red' ? LOOK.tight : LOOK.navy);
      L.call.visible = true; L.call.x = x + 7; L.call.y = y + 3.5; const cf = n.tone === 'navy' ? LOOK.chalk : LOOK.navy; if (L.callFill !== cf) { L.callFill = cf; L.call.style.fill = cf; }
      }
    }
    if (debug) (window as any).__courtDbg = { parts: parts.map((p) => p.slice()), order: labels.map((l) => l.i), keep: keep.b.slice(), W, H: Hh, off: { name: L.name.visible && was.name ? was.name.off.concat(was.name.who, 0) : null, call: L.call.visible && was.call ? was.call.off.concat(was.call.who, note ? note.t0 : 0) : null, sticker: L.stickT.visible && was.stick ? was.stick.off.concat(was.stick.who, 0) : null } };
    const tr0 = performance.now(); if (!(window as any).__courtNoRender) app.renderer.render(app.stage); perf.render += performance.now() - tr0;
    // tell the screen
    if (ball.holder >= 0 && ball.holder !== lastHolder) { if (lastHolder !== -2 && !ended) emit('catch'); lastHolder = ball.holder; if (cb.hold) cb.hold(ball.holder); }
    const fr = frameAt(Math.min(tt, dur)); if (cb.clock) cb.clock(fr ? fr[0] / 10 : Math.max(0, 24 - tt));
    if (cb.prog) cb.prog(Math.min(1, Math.max(0, tt) / Math.max(0.01, dur)));
    while (logAt < data.log.length && data.log[logAt][0] / FPS <= tt + 1e-6) { if (cb.log) cb.log(data.log[logAt][1], data.log[logAt][2]); logAt++; }
    const ms = performance.now() - t0p; perf.frames++; perf.ms += ms; if (ms > perf.worst) perf.worst = ms; if (cam.zoom > perf.zoom) perf.zoom = cam.zoom;
  }

  function drawBall(g: Graphics, b: ReturnType<Motion['ball']>, tt: number) {
    const q = cam.project(b.x, b.y, b.z), r = 0.39 * q.s * 1.15;
    g.circle(q.x, q.y, r + 1.1).fill(LOOK.ballLine); g.circle(q.x, q.y, r).fill(LOOK.ball);
    const sp = b.spin + (b.kind === 'held' ? 0 : tt * 2);
    g.moveTo(q.x - r * Math.cos(sp), q.y - r * Math.sin(sp)).lineTo(q.x + r * Math.cos(sp), q.y + r * Math.sin(sp)).stroke({ width: Math.max(0.7, r * 0.16), color: LOOK.ballLine, alpha: 0.8 });
    g.arc(q.x + r * 0.9 * Math.cos(sp + 1.57), q.y + r * 0.9 * Math.sin(sp + 1.57), r * 0.75, sp + 2.2, sp + 4.1).stroke({ width: Math.max(0.6, r * 0.13), color: LOOK.ballLine, alpha: 0.7 });
    g.circle(q.x - r * 0.35, q.y - r * 0.35, r * 0.28).fill({ color: 0xffffff, alpha: 0.28 });
  }

  // call-outs from the recording's events and the coach's notes the engine writes into each V1 frame
  let seenTo = -1;
  function notes(tt: number) {
    if (ended && seenTo >= dur) return; // the last events (a foul, a turnover) land on the final instant: still say them
    for (const e of M.eventsBetween(seenTo, tt)) {
      if (e.k === 'screen' && e.i >= 0) say({ txt: 'Screen', i: e.i, t0: tReal, pri: 1, tone: 'navy' });
      else if (e.k === 'steal' && e.i >= 0) say({ txt: 'Stolen!', i: e.i, t0: tReal, pri: 3, tone: 'red' });
      else if (e.k === 'block' && (e.j >= 0 || e.i >= 0)) say({ txt: 'Blocked!', i: e.j >= 0 ? e.j : e.i, t0: tReal, pri: 3, tone: 'red' });
      else if (e.k === 'foul') say({ txt: 'Foul', i: e.j >= 0 ? e.j : e.i >= 0 ? e.i : fouled(e.t), t0: tReal, pri: 3, tone: 'go' });
      else if (e.k === 'turnover') say({ txt: e.note && e.note.length < 18 ? e.note : 'Turnover', i: e.i >= 0 ? e.i : M.holder(e.t - 0.05), t0: tReal, pri: 3, tone: 'red' });
      if (e.k === 'release') { const s = M.shots.find((q) => Math.abs(q.t0 - e.t) < 1e-3); if (s && !shotsSeen.has(s.flight.id)) { shotsSeen.add(s.flight.id); if (!ended) { slowUntil = tReal + (calm ? 0 : 0.56); emit('shot'); if (s.result === 'blocked') emit('block'); } } }
      if (e.k === 'rim') { const s = M.shots.find((q) => q.flight.id === e.flight); if (s) { rimT = tReal; rimShot = s; if (s.make) cheerT = tReal; } }
    }
    seenTo = tt;
    const fr = frameAt(tt); if (!fr || !meta.tags || ended) return;
    for (let k = 0; k < 3; k++) { const c = fr[44 + k * 3], who = fr[45 + k * 3], age = fr[46 + k * 3] / 10; if (!c || age > 0.3 || who < 0 || who > 9) continue; const txt = meta.tags[c] || (c >= 30 && meta.trait ? meta.trait(who, c) : ''); if (txt) say({ txt, i: who, t0: tReal, pri: c >= 30 ? 1 : 2, tone: c >= 30 ? 'go' : 'navy' }); }
  }

  function fouled(t: number) { const h = M.holder(t - 0.05); if (h >= 0) return h; const r = rec.events.filter((e) => e.k === 'release' && e.t <= t).pop(); return r ? (r.j >= 0 ? r.j : r.i) : -1; } // the recorder names nobody: the man with the ball, else where the last ball was going (a pass: its catcher; a shot: the shooter)

  function emit(k: string, v?: any) { if (cb.fx) cb.fx(k, v); }

  /** One step of play (dt seconds of real time): the clock, the end, the hand-off to the replay. false once finished. */
  function advance(dt: number): boolean {
    frameDt = dt; tReal += dt;
    if (!ended) { t += dt * speed * (tReal < slowUntil ? 0.35 : 1); if (t >= dur) { ended = true; endAt = tReal; if (data.pts > 0) emit('make', data.pts); else emit('miss'); } }
    draw();
    if (ended && tReal - endAt >= Motion.TAIL && !done) {
      done = true; stopped = true; // drawing stops on a still screen
      const hook = meta.replay; let pick: { flight: number } | null = null; try { pick = hook ? hook.pick(rec, meta.replayCtx ? Object.assign({ reducedMotion: calm }, meta.replayCtx) : undefined) : null; } catch (e) { pick = null; }
      if (hook && meta.onReplay) { try { meta.onReplay(!!pick); } catch (e) { /* the screen's business */ } }
      if (hook && pick) {
        try { const my = run, rp = hook.play(host, rec, pick.flight, meta.roster, { calm, speed, mine: mineTeam }); replaying = rp; rp.done.catch(() => 0).then(() => { if (replaying === rp) replaying = null; if (my === run) finishOnce(); }); return false; } catch (e) { replaying = null; }
      }
      finishOnce(); return false;
    }
    return true;
  }
  function loop(now: number) {
    if (stopped || destroyed) return;
    const dt = Math.min(0.1, (now - last) / 1000); last = now;
    if (advance(dt)) raf = requestAnimationFrame(loop);
  }

  const api: CourtPlayer = {
    ready,
    start(manual?: boolean) { // manual: no screen clock, the caller steps it with tick()
      if (!inited) { pendingStart = true; return; }
      if (replaying) { replaying.stop(); replaying = null; } run++; fired = false;
      pendingStart = false; stopped = false; done = false; ended = false; t = -LEAD; tReal = 0; slowUntil = 0; logAt = 0; lastHolder = -2; seenTo = -1; note = null; cheerT = -1; rimT = -1; rimShot = null; shotsSeen = new Set(); cam.reset();
      last = performance.now(); cancelAnimationFrame(raf); if (!manual) raf = requestAnimationFrame(loop); else stopped = true;
    },
    stop() { stopped = true; pendingStart = false; run++; cancelAnimationFrame(raf); if (replaying) { replaying.stop(); replaying = null; } },
    speed(v: number) { speed = v; },
    skip() {
      if (replaying) { replaying.stop(); replaying = null; }
      t = dur; ended = true; endAt = tReal - Motion.TAIL; note = null; cheerT = -1; rimT = -1; cam.reset();
      if (!inited) { pendingStart = false; } else { while (logAt < data.log.length) { if (cb.log) cb.log(data.log[logAt][1], data.log[logAt][2]); logAt++; } draw(); }
      while (logAt < data.log.length) { if (cb.log) cb.log(data.log[logAt][1], data.log[logAt][2]); logAt++; }
      done = true; stopped = true; cancelAnimationFrame(raf); finishOnce(); // Skip ends it now, replay or not
    },
    /** Play on by exactly dt seconds without the screen's clock (clips and tests). */
    tick(dt: number) { if (!inited || done) return; advance(dt); },
    /** Draw one moment (seconds into the play) and hold it: for previews and tests. */
    seek(tt: number) { stopped = true; cancelAnimationFrame(raf); t = tt; ended = false; tReal = 10; frameDt = 1; cam.reset(); seenTo = Math.max(-1, tt - 0.6); note = null; if (inited) { notes(tt); draw(); draw(); } },
    still() { draw(); },
    destroy() { destroyed = true; api.stop(); if (L.ro) L.ro.disconnect(); if (inited) { try { app.destroy(true, { children: true }); } catch (e) { /* gone */ } } },
    stats() { return { frames: perf.frames, ms: perf.frames ? perf.ms / perf.frames : 0, worst: perf.worst, zoom: perf.zoom, render: perf.frames ? perf.render / perf.frames : 0 }; }
  };
  return api;
}
