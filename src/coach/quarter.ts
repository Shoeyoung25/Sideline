// Copyright (c) 2026 Shuyang Fei. All rights reserved. Not licensed for use, copying or distribution; see LICENSE.
/* coach.js: the live 4th quarter (V2 format "Possessions + 4th quarter"). No DOM.
   After the coached possessions, both coaches set a game plan and the engine plays a 2 or 3 minute 4th quarter on a running
   game clock: every trip comes from the two plans, the shot clock turns off when it is longer than the game clock, a team
   behind late fouls to stop the clock, and a coach can call a timeout only while his own team has the ball. A timeout stops
   play on the spot: the trip is played again from the same seed up to that frame (so it is exactly what was seen), and the
   possession resumes from there with a new call, the shot clock and game clock where they stopped. */
import { E } from '@sl/engine';
import { C } from './core';
import { outcome, simOf } from './run';

export interface Q4Spec { secs: number; tos: number; }
// 5+2: a 2 minute 4th and 2 timeouts each. 7+3: 3 minutes and 3 timeouts.
export function q4Spec(n: number): Q4Spec { return n === 7 ? { secs: 180, tos: 3 } : { secs: 120, tos: 2 }; }

// Everything V2 adds to the coach lives under C.v2, so the classic fingerprint (tests/lib/fingerprint.js) still sees V1's coach unchanged
C.v2 = C.v2 || {};
C.v2.q4Spec = q4Spec;
C.v2.ADVANCE = 4.5; // seconds of game clock to get the ball up the floor, on top of the engine's own walk-up (tests/quarter.js tunes it)
function behind0(G: any, off: number): number { return G.score[off] - G.score[1 - off]; } // how far the defense is behind
// the game formats a new game can have: Possessions (V1, unchanged) or Possessions + live 4th quarter
C.v2.FORMATS = [{ id: 'pos', name: 'Possessions', ns: [5, 7, 10] }, { id: 'q4', name: 'Possessions + 4th quarter', ns: [5, 7] }];
// is this game in its coached part, before the 4th quarter has started? (the last coached trip is not the last trip of the game)
C.v2.preQ4 = function (G: any): boolean { return !!G && G.fmt === 'q4' && !(G.q4 && G.q4.stage === 'done'); };

// the 4th quarter starts: both plans still to be set
C.v2.q4Start = function (G: any) {
  var sp = q4Spec(G.n);
  G.chain = null; G.q4 = { stage: 'plan', len: sp.secs, clock: sp.secs, to: [sp.tos, sp.tos], plans: [null, null], trip: 0, seed: 0, carry: null, start: G.score.slice(), pos0: G.pos, cpuTO: 0, tos: [] };
  return G.q4;
};

// The offense part of a plan: up to 3 picks to rotate (each already compiled and fitted to the five), the shot call, the pace,
// who to feed when it breaks down. The defense part is a call, exactly like a coached trip's.
// The pick for the k-th 4th quarter trip of this team: the plays go round in order.
C.v2.q4Pick = function (plan: any, k: number) {
  var L = plan && plan.off && plan.off.picks && plan.off.picks.length ? plan.off.picks : null; if (!L) return null;
  var p = L[k % L.length], fb: any = {}; for (var key in p.fb || {}) fb[key] = p.fb[key];
  fb.shot = plan.off.shot || fb.shot || 'best';
  return { play: p.play, pid: p.pid, kind: p.kind, name: p.name, fb: fb, pace: plan.off.pace || 'normal' };
};
// the computer's plan: its best three plays against the look it expects, and its best defense, both from what it has seen
C.v2.q4AiPlan = function (G: any, team: number, lvl: number, rand: () => number) {
  var picks: any[] = [], tries = 0, theirCalls = (G.calls && G.calls[1 - team]) || [];
  var g2 = { teams: G.teams, hist: (G.hist || []).slice(), calls: G.calls, score: G.score, total: 0, pos: 0, off: team };
  while (picks.length < 3 && tries++ < 12) {
    var a = C.aiOff(g2, team, lvl, rand, theirCalls); if (picks.some(function (p) { return p.pid === a.base.id; })) { g2.hist.push({ off: team, pid: a.base.id, kind: C.KIND[a.base.id] }); continue; }
    picks.push({ play: a.play, pid: a.base.id, kind: C.KIND[a.base.id] || C.kindOf(a.base), name: a.base.name, fb: a.fb });
    g2.hist.push({ off: team, pid: a.base.id, kind: C.KIND[a.base.id] }); // so the next pick is a different action
  }
  var dG = { teams: G.teams, hist: G.hist, calls: G.calls, score: G.score, total: 0, pos: 0, off: 1 - team };
  return { off: { picks: picks, shot: 'best', pace: 'normal' }, def: { call: C.aiDef(dG, team, lvl, rand) } };
};

// One trip of the 4th quarter. opt: { stopAt: frame (a timeout), resume: { sc } (after a timeout), watch: observer }
// Returns the trip like C.run, plus gc (game clock in tenths at every frame) and ok (1 where the offense could call a timeout).
C.v2.q4Run = function (G: any, pick: any, call: any, seed: number, opt?: any) {
  opt = opt || {};
  var q = G.q4, off = G.off, po = C.offPlan(pick.play, G, false, pick.fb); po.pace = pick.pace || 'normal';
  var pd = call.pdn || C.defPlan(call, G.teams[1 - off]);
  if (q.clock <= E.CLOCK + C.v2.ADVANCE && G.score[1 - off] - G.score[off] === 3 && !opt.noNeed3) { po.need3 = true; po.sel = 'three'; } // down three on what is likely the last trip: only a three ties it
  C.memory(G, po, pd);
  var game = q.clock, close = Math.abs(G.score[0] - G.score[1]) <= 5;
  var sim = simOf(G, seed, opt); if (sim.rv) sim.chain = G.chain || null; // the live 4th quarter flows: a defensive rebound or a steal can start a fast break
  var pre = sim.score[off], frames: string[] = [], log: any[] = [], gc: number[] = [], ok: number[] = [], seen = sim.events.length, g = 0, k, buzzer = false, fouled = false, live = 0;
  sim.startPossession(off, po, pd);
  // the ball comes up the floor: the engine starts a trip in the half court with the shot clock already run down a little; a real
  // inbound and walk-up takes longer than that (NBA trips average about 14 seconds), so the game clock loses C.v2.ADVANCE more.
  // Behind late, the defense fouls as soon as the ball is in, and after a timeout the ball is inbounded in the frontcourt.
  var hackNow = !opt.resume && behind0(G, off) >= 1 && behind0(G, off) <= 6 && game <= E.CLOCK + C.v2.ADVANCE;
  if (opt.resume) sim.sc = opt.resume.sc; else game -= hackNow ? 1 : Math.max(0, E.CLOCK - sim.sc) + C.v2.ADVANCE;
  game = Math.max(0, game);
  sim.clutch = game <= 60 && close; sim.lastOwn = game <= E.CLOCK; // the late-game rules: composure late and close, and the intentional free-throw miss on what is likely the last trip
  function cap() { if (sim.sc > game) sim.sc = game; } // the shot clock is off when the game clock is shorter
  cap(); if (opt.watch) opt.watch(sim); // the recorder (V2 court) sees the start, as Coach.run shows it
  var dt = 1 / 60, behind = function () { return sim.score[off] - sim.score[sim.defTeam]; }; // how far the defense is behind
  function grab() {
    frames.push(sim.frame().join(',')); gc.push(Math.round(game * 10));
    var H = sim.holder(); ok.push(!sim.done && !sim.ftSeq && H && H.team === off && !sim.ball.fly && !sim.ball.reb ? 1 : 0);
    while (seen < sim.events.length) { log.push([frames.length - 1, sim.events[seen].txt, sim.events[seen].kind]); seen++; }
  }
  grab();
  while (!sim.done && g++ < 4800) {
    if (opt.stopAt != null && frames.length - 1 >= opt.stopAt) break;
    var wasFT = !!sim.ftSeq; sim.step(dt); if (!wasFT && !sim.ftSeq) { game = Math.max(0, game - dt); live += dt; }
    if (!sim.done) {
      cap();
      // behind late with the clock off: foul to stop the clock and get the ball back (not on a shooter, not a team up big)
      var b = behind(), H = sim.holder();
      if (!fouled && b >= 1 && b <= 6 && game <= E.CLOCK && game > 1 && live > 1.2 && H && !sim.ball.fly && !sim.ball.reb && !sim.ftSeq && !H.lay) { foulNow(sim, H); fouled = true; }
      else if (game <= 0 && !sim.ftSeq && !(sim.ball.fly && sim.ball.fly.type === 'shot')) { buzzer = true; sim.ev('The buzzer sounds.', 'i'); sim.finish('to', 0, true); }
    }
    if (opt.watch) opt.watch(sim);
    if (g % 4 === 0 || sim.done) grab();
  }
  if (opt.stopAt != null && !sim.done) { // a timeout: the trip so far, the ball still theirs
    sim.done = { type: 'tout', pts: 0, label: 'Timeout' };
    var part: any = outcome(sim, off, pre); part.sc = Math.max(0, sim.sc); part.clock = game; part.frames = frames; part.log = log; part.gc = gc; part.off = off;
    return part;
  }
  if (!sim.done) { sim.finish('to', 0, true); }
  if (sim.done.type === 'to' && game <= 0.05 && (sim.done.label === 'Shot clock' || buzzer)) { buzzer = true; }
  for (k = 0; k < 44; k++) { sim.step(dt); if (opt.watch) opt.watch(sim); if (k % 4 === 0) grab(); }
  var out: any = outcome(sim, off, pre); out.frames = frames; out.log = log; out.gc = gc; out.ok = ok; out.off = off; out.clock = game; out.buzzer = buzzer; out.fouled = fouled;
  if (buzzer) { out.type = 'end'; out.label = 'Buzzer'; if (out.ff) out.ff[6] = 0; out.log = out.log.filter(function (l: any) { return l[1] !== 'Shot clock violation.'; }); }
  return out;
};
// the foul to stop the clock: two free throws for the man with the ball, shot at once (nobody is in the bonus math here)
function foulNow(sim: any, H: any) {
  var D = sim.guardOf ? sim.guardOf(H) : null, made = 0, k; if (!D) { var bd = 1e9; sim.defs().forEach(function (q: any) { var d = Math.hypot(q.x - H.x, q.y - H.y); if (d < bd) { bd = d; D = q; } }); }
  for (k = 0; k < 2; k++) if (sim.rand() < H.r.ft) made++;
  sim.score[sim.offTeam] += made; sim.box[H.i][0] += made; sim.st.fts += 2; sim.st.ftm += made; sim.st.trips++;
  sim.lastShot = { at: null, i: H.i, who: H.name, type: 'ft', pm: H.r.ft, d1: 9, by: D ? D.name : '', dr: null, nr: '', open: null, beaten: false, foul: true, and1: false, pts: 0, ftm: made, fta: 2, xpf: 2 * H.r.ft, hack: true };
  sim.ev((D ? D.name : 'The defense') + ' fouls ' + H.name + ' on purpose to stop the clock. ' + made + ' of 2 at the line.', made ? 'score' : 'call');
  sim.finish('ft', made, true);
}

// The computer's timeout, before one of its own trips: to stop a run, or to set up a last shot that can tie or win.
C.v2.q4AiTimeout = function (G: any, team: number): string {
  var q = G.q4; if (!q || q.to[team] <= 0 || G.off !== team) return '';
  var mine = (G.hist || []).slice(q.pos0), run = 0, i;
  for (i = mine.length - 1; i >= 0; i--) { var h = mine[i]; if (h.off === team) { if (h.pts > 0) break; } else run += h.pts; }
  var diff = G.score[1 - team] - G.score[team];
  if (q.clock <= 26 && diff >= 0 && diff <= 3 && !q.cpuLast) { q.cpuLast = 1; return 'last'; }
  if (run >= 6 && q.clock > 26 && q.to[team] > 1) return 'run';
  return '';
};

// a call's grade from expected points: what the look it got was worth on average, so a good look that missed still earns its grade
// both ends are graded around a league-average trip (about 1.12 points): a B on offense and a B on defense mean the same thing
C.v2.GRADES = [[1.4, 'A'], [1.2, 'B'], [1.0, 'C'], [0.8, 'D'], [-1, 'F']];
C.v2.gradeOf = function (xp: number): string { for (var i = 0; i < C.v2.GRADES.length; i++) if (xp >= C.v2.GRADES[i][0]) return C.v2.GRADES[i][1]; return 'F'; };
C.v2.dgradeOf = function (xp: number): string { return C.v2.gradeOf(2.25 - xp); }; // what the look you gave up was worth: 0.85 or less is an A
// the reveal's one line: how this play has done against this look, measured (C.TABLE), against what it does on average
C.v2.verdict = function (pick: any, call: any): any {
  if (!call || call.late) return null;
  var lk = C.lookOf(call), row = pick && pick.pid && C.TABLE[pick.pid] ? C.TABLE[pick.pid] : C.v2.KTAB[pick && pick.kind] || null; if (!row || lk < 0 || lk >= row.length) return null;
  var avg = 0; row.forEach(function (v: number) { avg += v / row.length; }); var d = row[lk] - avg;
  return { d: Math.round(d * 100) / 100, good: d >= 0.05, bad: d <= -0.05 };
};

// what a finished trip leaves in the game's history (the same record a coached trip leaves, plus q4 and the game clock)
C.v2.tripRec = function (G: any, pick: any, call: any, res: any) {
  var sg0 = pick.play ? C.sig(pick.play) : null;
  return { at: res.shot && res.shot.at ? res.shot.at : null, sig: sg0 ? C.sigText(sg0) : '', keys: sg0 ? sg0.keys : [], bx: res.bx || [], ff: res.ff || null, off: G.off, pid: pick.pid, kind: pick.kind, name: pick.name, dtxt: call ? C.callText(call, G.teams[G.off]) : '', pts: res.pts, xp: res.xp || 0,
    st: res.type === 'to' ? 'to' : res.shot ? (res.shot.foul ? 'ft' : res.shot.type) : '', whoSlot: res.who >= 0 ? res.who % 5 : -1, sch: call ? call.sch : '', look: call ? C.lookOf(call) : -1, lkn: call ? (call.late === 'no3' ? 'No threes' : call.sch === 'zone' && call.zone === 'box1' ? 'Box and 1' : '') : '' };
};
// a timeout: the trip so far counts (its free throws, its boards), the clocks stop where they are, and the same team keeps the ball
C.v2.q4Timeout = function (G: any, part: any) {
  var q = G.q4, t = G.off; q.to[t] = Math.max(0, q.to[t] - 1);
  G.score = part.score.slice(); G.hot = part.hot || G.hot; q.clock = part.clock;
  var c = q.carry || { pts: 0, bx: [], ff: [0, 0, 0, 0, 0, 0, 0] };
  c.pts += part.pts; c.bx = c.bx.concat(part.bx || []); (part.ff || []).forEach(function (v: number, i: number) { if (i < 6) c.ff[i] += v; }); // a timeout is not a turnover
  q.carry = c; q.resume = { sc: Math.max(1, Math.round(part.sc * 10) / 10) }; q.tos.push({ t: t, clock: Math.round(q.clock), trip: q.trip });
};
// a finished trip of the 4th: into the history, the score and the clock; the quarter ends when the clock does
C.v2.q4Apply = function (G: any, pick: any, call: any, res: any) {
  var q = G.q4, c = q.carry;
  if (c) { res.pts += c.pts; res.bx = c.bx.concat(res.bx || []); if (res.ff) res.ff = res.ff.map(function (v: number, i: number) { return v + (c.ff[i] || 0); }); }
  var rec = C.v2.tripRec(G, pick, call, res); rec.q4 = 1; rec.pos = G.pos; rec.gc = Math.round(res.clock); if (res.type === 'end') rec.st = res.shot ? rec.st : 'end'; if (res.fouled) rec.hack = 1;
  G.hist.push(rec); if (G.hist.length > 60) G.hist.shift();
  G.score = res.score.slice(); G.hot = res.hot; q.clock = res.clock; q.carry = null; q.resume = null; q.trip++;
  if (call) { G.calls = G.calls || [[], []]; G.calls[1 - G.off].push(call); if (G.calls[1 - G.off].length > 4) G.calls[1 - G.off].shift(); }
  G.pos++; G.off = 1 - G.off;
  if (q.clock <= 0.05) { q.clock = 0; q.stage = 'done'; q.posEnd = G.pos; if (G.score[0] === G.score[1]) G.total = G.pos + 2; else { G.total = G.pos; G.phase = 'final'; } } // tied: one more coached trip each, as in the Possessions format
  return rec;
};
