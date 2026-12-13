// @ts-nocheck
// Copyright (c) 2026 Shuyang Fei. All rights reserved. Not licensed for use, copying or distribution; see LICENSE.
/* coach.js: running a possession, memory and play fingerprints (split from coach.js). */
import { E } from '@sl/engine';
import { C } from './core';

// ---------- running a possession ----------
// G: { teams: [[ids],[ids]], off, score, hist, hot, clutch }
export function simOf(G, seed, opt) {
  var sim = new E.Sim([G.teams[0].map(C.P), G.teams[1].map(C.P)], seed, G.rv == null ? undefined : !!G.rv); // the game's engine: V2, or a game begun on V1 plays on the frozen V1 copy
  sim.score = G.score.slice(); sim.hot = {}; if (G.hot) for (var k in G.hot) sim.hot[k] = G.hot[k];
  sim.clutch = !!G.clutch; sim.lastOwn = !!G.total && G.pos >= G.total - 2 && !C.v2.preQ4(G); if (opt && opt.sharp) sim.sharp = opt.sharp; sim.begin(G.off);
  if (G.rv != null) sim.rv = !!G.rv; if (sim.rv) { sim.chain = null; sim.use = C.v2.usage(G, G.off); } // the V2 engine switch for this game. Every trip starts with a half-court inbound (it cannot be stolen); only the live 4th quarter hands how the last trip ended to the next one (C.v2.q4Run), so fast breaks happen there only (Shuyang, Dec 3 2026)
  return sim;
}
C.STYLES = [{ id: 'motion', name: 'Motion', note: 'Pass, cut, screen away. Everyone touches it and the open man shoots.' }, { id: 'pnr', name: 'Pick and roll', note: 'Your go-to man gets a ball screen and makes the read.' },
  { id: 'iso', name: 'Isolation', note: 'Clear out and let your go-to man beat his defender.' }, { id: 'post', name: 'Post up', note: 'Throw it to your go-to man on the block.' }];
C.offPlan = function (play, G, noRead, fb) {
  var po = { style: fb && fb.style ? fb.style : 'motion', plays: play ? [play] : [], read: 0, fresh: false }; if (fb && fb.focus != null && po.style !== 'motion') po.focus = fb.focus;
  if (fb && fb.need3) { po.sel = 'three'; po.need3 = true; }
  var sh = fb && fb.shot; if (sh === 'try2') po.sel = 'two'; else if (sh === 'try3') po.sel = 'three'; else if (sh === 'must2') { po.sel = 'two'; po.must = 2; po.need3 = false; } else if (sh === 'must3') { po.sel = 'three'; po.must = 3; } // the coach's shot call
  if (fb && fb.free) po.free = fb.free; // stick to it, normal, or freedom
  if (fb && fb.pace) po.pace = fb.pace; // V2: push it ('quick') or set it up ('patient') after a rebound or a steal
  if (fb && fb.crash && G && G.teams) { var cl = C.v2.crashList(G.teams[G.off], fb.crash); if (cl) po.crash = cl; } // V2: crash the glass or get back
  if (play && G && G.hist && !noRead) {
    var mine = G.hist.filter(function (h) { return h.off === G.off; }), last = mine.slice(-3), n = 0, ever = false, sg = C.sig(play);
    last.forEach(function (h) { if (C.likeness(h, play, sg) >= 0.6) n++; }); mine.forEach(function (h) { if (C.likeness(h, play, sg) >= 0.5) ever = true; }); // the same play, or the same action with one cut changed
    po.read = Math.min(2, n); po.fresh = !ever;
  }
  return po;
};
export function outcome(sim, off, pre) {
  var dn = sim.done, ls = sim.ftShot || sim.lastShot || null, pts = sim.score[off] - pre, tr = sim.trace && sim.trace[0];
  var xp = !ls ? 0 : ls.foul ? (ls.and1 ? ls.pts + ls.xpf : ls.xpf) : ls.pm * (ls.type === 'three' ? 3 : 2); // what the final look was worth on average: the part of the result that was the call, not the luck
  var bx = []; (sim.box || []).forEach(function (r, i) { [0, 1, 2, 5, 7].forEach(function (c, j) { if (r[c]) bx.push([i, j, r[c]]); }); }); // the box score of this trip: [player index, stat (pts reb ast stl blk), count]
  var S = (sim.st && sim.st.shots) || [], ff = [S.length, 0, 0, sim.st ? sim.st.fts : 0, sim.st ? sim.st.oreb : 0, sim.st ? sim.st.dreb : 0, dn.type === 'to' ? 1 : 0]; S.forEach(function (s) { if (s.make) { ff[1]++; if (s.type === 'three') ff[2]++; } }); // the four factors of this trip: FGA, FGM, 3PM, FTA, offensive and defensive boards, turnover
  return { ff: ff, bx: bx, pts: pts, type: dn.type, label: dn.label || '', who: ls ? ls.i : -1, xp: Math.round(xp * 100) / 100, shot: ls ? { at: ls.at || null, type: ls.type, pm: Math.round(ls.pm * 100), d1: Math.round(ls.d1 * 10) / 10, op: ls.open != null ? Math.round(ls.open * 100) : null, nr: ls.nr || '', dr: ls.dr != null ? Math.round(ls.dr * 10) / 10 : null, bt: !!ls.beaten, by: ls.by, foul: !!ls.foul, and1: !!ls.and1, tank: !!ls.tank, fta: ls.fta || 0, ftm: ls.ftm || 0 } : null,
    why: tr && tr.why ? tr.why : '', score: sim.score.slice(), hot: sim.hot || {} };
}
function chainOf(sim, out) { if (sim.rv) { out.chain = sim.chainOut(); out.start = sim.startKind || 'set'; } return out; } // V2: hand the end of this trip to the next one
// quick version for the computer coach's thinking: no recording
C.quick = function (G, po, pd, seed, opt) {
  var sim = simOf(G, seed, opt), pre = sim.score[G.off], g = 0; C.memory(G, po, pd);
  sim.startPossession(G.off, po, pd);
  while (!sim.done && g++ < 1500) sim.step(1 / 30);
  if (!sim.done) sim.finish('to', 0, true);
  return sim.score[G.off] - pre;
};
// the real thing: plays it out and keeps a recording (15 frames a second) with the play by play
// memory: what the defense has seen of this play (or ones like it), and how this kind of play has done against this look
C.memory = function (G, po, pd) {
  var P0 = po && po.plays && po.plays[0]; if (!G || !G.hist || !pd) return;
  var pid = P0 && P0.id, kind = P0 ? C.kindOf(P0) : null, n = 0, k = 0, s = 0, w = 0, sd = 0;
  G.hist.forEach(function (h) { if (h.off !== G.off) return; if (pd.lk != null && h.look === pd.lk) sd++; if (!P0) return;
    if (pid && h.pid === pid) n++; else if (h.kind === kind) k++;
    if (pd.lk != null && h.look === pd.lk && ((pid && h.pid === pid) || h.kind === kind)) { s += (h.xp || 0) - 1.1; w++; } });
  pd.seen = { n: n, k: k }; po.seenD = sd; if (w) po.mem = Math.max(-1, Math.min(1, s / w / 0.6));
  var fw = {}, ag = 0, fk = '', fbest = 0; for (var fi = G.hist.length - 1; fi >= 0; fi--) { var hf = G.hist[fi]; if (hf.off !== G.off) continue; if (hf.kind) fw[hf.kind] = (fw[hf.kind] || 0) + Math.pow(0.85, ag); ag++; } for (var fkk in fw) if (fw[fkk] > fbest) { fbest = fw[fkk]; fk = fkk; } if (fk) { pd.seen.fk = fk; pd.seen.fam = Math.round(fbest * 100) / 100; } // the family they lean on: the kind of action most of their night has been (any play, any players). The defense leans for it every trip, so a counter catches it leaning
  if (P0 && G.hist.some(function (h) { return h.sig; })) { // what the defense remembers: every earlier trip that ran this action, the recent ones most
    var sg = C.sig(P0), f = 0, age = 0; for (var i = G.hist.length - 1; i >= 0; i--) { var h = G.hist[i]; if (h.off !== G.off) continue; f += Math.max(0, (C.likeness(h, P0, sg) - 0.4) / 0.6) * Math.pow(0.8, age); age++; } // only a real likeness counts: a different play from the same spots is not a read
    pd.seen.f = Math.round(f * 100) / 100; if (f >= 0.5) pd.seen.keys = sg.keys; // the readers remember where this action's screen comes and where the ball goes
  }
};
// A play's fingerprint: what it does and where (screens, cuts, drives, passes, the shot), on an 8 ft grid, with no names attached,
// so the same action run with other players, or with one cut changed, still looks like itself. keys: where a coach would point.
C.sig = function (play) {
  if (!play || !play.setup) return { a: [], f: [], keys: [] };
  if (play._sig) return play._sig;
  var pos = play.setup.map(function (p) { return [p[0], p[1]]; }), ball = play.ball || 0, a = [], f = [], keys = [], firstScr = null, last = null;
  function cell(x, y) { return Math.round(x / 8) + ',' + Math.round(y / 8); }
  pos.forEach(function (p) { f.push(cell(p[0], p[1])); });
  (play.beats || []).forEach(function (bt) {
    bt.forEach(function (x) {
      if (x.k === 'scr' && x.x != null) { a.push('s' + cell(x.x, x.y)); if (!firstScr) firstScr = [x.x, x.y]; }
      else if (x.k === 'mv' && x.x != null) a.push('m' + cell(x.x, x.y));
      else if ((x.k === 'drv' || x.k === 'lay') && x.x != null) a.push('d' + cell(x.x, x.y));
      else if (x.k === 'ho' && pos[x.s]) { a.push('h' + cell(pos[x.s][0], pos[x.s][1])); if (!firstScr) firstScr = pos[x.s].slice(); } // a handoff is a screen too
    });
    bt.forEach(function (x) { if ((x.k === 'mv' || x.k === 'scr' || x.k === 'drv' || x.k === 'lay') && x.x != null && pos[x.s]) pos[x.s] = [x.x, x.y]; });
    bt.forEach(function (x) { if (x.k === 'lay' && x.x != null) last = [x.x, x.y]; if (x.k === 'opt' && Array.isArray(x.list)) { var rl = null; x.list.forEach(function (o) { if (o.k === 'pass' && pos[o.to] && Math.hypot(pos[o.to][0], pos[o.to][1] - 5.25) < 10) rl = pos[o.to].slice(); }); var fp = x.list.filter(function (o) { return o.k === 'pass' && pos[o.to]; })[0], own = x.list.some(function (o) { return o.k === 'sh' || o.k === 'lay'; }); last = rl || (pos[x.s] && (own || !fp) ? pos[x.s].slice() : fp ? pos[fp.to].slice() : last); } }); // where the drawn read ends: the roll man diving to the rim, else the man with the ball
    bt.forEach(function (x) { if (x.k === 'pass' && pos[x.to]) { a.push('p' + cell(pos[x.to][0], pos[x.to][1])); ball = x.to; last = pos[x.to].slice(); } if (x.k === 'ho' && pos[x.to]) { ball = x.to; } if (x.k === 'sh' && pos[x.s]) { a.push('x' + cell(pos[x.s][0], pos[x.s][1])); last = pos[x.s].slice(); } });
  });
  if (firstScr) keys.push(['screen', firstScr[0], firstScr[1]]);
  if (last) keys.push(['deny', last[0], last[1]]);
  var out = { a: a, f: f, keys: keys }; try { Object.defineProperty(play, '_sig', { value: out, enumerable: false, configurable: true }); } catch (e) { /* frozen */ } return out;
};
// overlap of two fingerprints: the same thing in the same spot counts in full, the same thing one grid square over counts 0.6
export function jac(A, B) {
  if (!A.length && !B.length) return 1; if (!A.length || !B.length) return 0;
  function pr(t) { var i = t.search(/-?\d/), c = t.slice(i).split(','); return [t.slice(0, i), +c[0], +c[1]]; }
  var a = A.map(pr), b = B.map(pr), used = [], inter = 0, i, j;
  for (i = 0; i < a.length; i++) { var bj = -1, bv = 0; for (j = 0; j < b.length; j++) { if (used[j] || b[j][0] !== a[i][0]) continue; var dd = Math.max(Math.abs(b[j][1] - a[i][1]), Math.abs(b[j][2] - a[i][2])), v = dd === 0 ? 1 : dd === 1 ? 0.6 : 0; if (v > bv) { bv = v; bj = j; if (v === 1) break; } } if (bj >= 0) { used[bj] = 1; inter += bv; } }
  return inter / (a.length + b.length - inter);
}
C.likeSig = function (sa, sb) { if (!sa || !sb) return 0; var A = sa.split('|'), Bq = sb.split('|'), sp = function (x) { return x ? x.split(' ') : []; }; return Math.round((0.75 * jac(sp(A[1]), sp(Bq[1])) + 0.25 * jac(sp(A[0]), sp(Bq[0]))) * 100) / 100; };
C.sigText = function (sg) { return sg.f.join(' ') + '|' + sg.a.join(' '); }; // stored with each trip
// how much an earlier trip h looks like this play (0 to 1): its fingerprint when it has one, else the same play id or kind
C.likeness = function (h, play, sg) {
  if (h.sig) { var parts = h.sig.split('|'), f = parts[0] ? parts[0].split(' ') : [], a = parts[1] ? parts[1].split(' ') : []; sg = sg || C.sig(play); return Math.round((0.75 * jac(a, sg.a) + 0.25 * jac(f, sg.f)) * 100) / 100; }
  return play && h.pid === play.id ? 1 : play && h.kind && h.kind === C.kindOf(play) ? 0.35 : 0;
};
C.run = function (G, po, pd, seed, opt) {
  C.memory(G, po, pd);
  var sim = simOf(G, seed, opt), pre = sim.score[G.off], frames = [], log = [], seen = sim.events.length, g = 0, k;
  var watch = opt && typeof opt.watch === 'function' ? opt.watch : null; // a read-only observer after every step (src/sim/record.ts records the event contract with it)
  function grab() { frames.push(sim.frame().join(',')); while (seen < sim.events.length) { log.push([frames.length - 1, sim.events[seen].txt, sim.events[seen].kind]); seen++; } }
  sim.startPossession(G.off, po, pd); if (watch) watch(sim); grab();
  while (!sim.done && g++ < 3600) { sim.step(1 / 60); if (watch) watch(sim); if (g % 4 === 0) grab(); }
  if (!sim.done) sim.finish('to', 0, true); // a trip that runs a full minute (offensive rebound after offensive rebound) is called off; the next step's watch records it, so the samples stay on the 30 Hz grid
  for (k = 0; k < 44; k++) { sim.step(1 / 60); if (watch) watch(sim); if (k % 4 === 0) grab(); }
  var out = chainOf(sim, outcome(sim, G.off, pre)); out.frames = frames; out.log = log; out.off = G.off;
  return out;
};
