// @ts-nocheck
// Copyright (c) 2026 Shuyang Fei. All rights reserved. Not licensed for use, copying or distribution; see LICENSE.
/* engine.js: badges, the Sim and the opening of a possession (split from engine.js). */
import { E, F41, F5, FHS, clamp, h2w, hoop, inCorner, mulberry, pd, unit, w2h } from './core';

// ---------- badges ----------
// The order here is the order of BB.BADGES in data.js: a badge's place in the list is its on-court tag code minus 30.
export var BADGE_IDS = 'ded lim mini saf arc stm smo pfp flo lmx pai phy pph hok pos ris aer ank dim vv bail unp shd lit cha sea abr glv int pkd obp pat wal pld imm hfd box clo cra brk bwl sli clu mic cor gia mis pnr zon flg ace'.split(' ');
export var BIX = {}; BADGE_IDS.forEach(function (id, i) { BIX[id] = i; });
export var BF = [0, 0.4, 0.7, 1, 1.6]; // how much of a badge's full effect each tier gives: none, Bronze, Silver, Gold, Hall of Fame
export function stackCut(v) { // how much of a pile of bonuses to take back
  if (!v.length) return 0; v.sort(function (a, b) { return b - a; });
  var sum = 0, kept = 0, w = 1, i; for (i = 0; i < v.length; i++) { sum += v[i]; kept += v[i] * w; w *= 0.5; }
  return sum - Math.min(kept, 0.075);
}
export function bg(p, id) { var b = p && p.r.b; return b && !E.noBadges ? BF[b[id] || 0] : 0; }
export function Sim(teams, seed, rv) {
  if (!(rv == null ? E.REAL : rv) && E.V1) return new E.V1.Sim(teams, seed); // Classic V1 plays on its own frozen copy (src/engine-v1), so this engine is free to change
  this.rv = rv == null ? !!E.REAL : !!rv; // the V2 engine switch for this sim (coach's simOf picks it per game)
  this.rand = mulberry(seed || 1); this.rand2 = mulberry(((seed || 1) ^ 0x5bd1e995) + 17); // rand2: the coach's pointers draw from their own stream, so marking a spot does not reshuffle the rest of the trip
  this.t = 0; this.P = []; this.score = [0, 0]; this.events = []; this.done = null;
  this.inbound = false; this.offTeam = 0; this.defTeam = 1; this.sc = 24;
  for (var tm = 0; tm < 2; tm++) for (var s = 0; s < 5; s++) {
    var src = teams[tm][s];
    this.P.push({ team: tm, slot: s, i: tm * 5 + s, name: src.tag || src.last || src.name, r: src.r,
      x: 25, y: 47, tx: 25, ty: 47, sp: 0.6, stun: 0, scrUntil: 0, scrPending: false, imm: {},
      driving: false, post: false, dribbled: false, mode: null, modeUntil: 0, vx: 0, vy: 0, drvEnd: 0,
      lay: undefined, trailUntil: undefined, reactUntil: undefined, stripAt: undefined, path: undefined, cvx: undefined, cvy: undefined, ox: undefined, oy: undefined, spr: undefined, cgo: undefined, catchT: undefined, catchV: undefined, over: undefined, overT: undefined, scanAt: undefined, stripBy: undefined, floatTried: undefined, gapNext: undefined, stkT: undefined, rdT: undefined, rdC: undefined, rdE: undefined, cutUntil: undefined, cutNext: undefined, cheat: undefined, cutAt: undefined, csAt: undefined, kickAt: undefined, cutGo: undefined, offScrT: undefined, iceT: undefined }); // every field play gives him later, declared here (see SHAPES below)
  }
  this.ball = { h: -1, x: 25, y: 47, z: 0, fly: null, reb: null };
  this.o = null; this.d = null;
  this.box = []; for (var bi = 0; bi < 10; bi++) this.box.push([0, 0, 0, 0, 0, 0, 0, 0]); // pts, reb, ast, fgm, fga, stl, to, blk
  this.st = { reads: [], shots: [], fts: 0, ftm: 0, trips: 0, and1: 0, oreb: 0, dreb: 0, to: 0, poss: 0, xp: 0, sw: 0 }; // league-style counters for the balance tests
  // SHAPES: every field the engine ever sets on a sim, a player, or the trip's offense and defense state is declared when the object
  // is made (undefined reads exactly like missing; nothing asks `in` or lists their keys). Objects built alike share one V8 hidden
  // class, so a field read is one load; fields added later in whatever order a trip reached them left dozens of shapes and every
  // read went through a slow lookup, about 40% of a trip's time (Dec 6 2026). A field missing here still works, only slower.
  this.hot = undefined; this.clutch = undefined; this.lastOwn = undefined; this.chain = undefined; this.use = undefined; this.whistle = undefined; this.orebT = undefined; this.aceOf = undefined; this.wasInbound = undefined; this.runout = undefined; this.trace = undefined; this.ftSeq = undefined; this.ftShot = undefined; this.lateOreb = undefined; this.startKind = undefined; this.tags = undefined; this.cbG = undefined; this.cbC = undefined; this.cOpen = undefined; this.cType = undefined; this.cSi = undefined; this.cTag = undefined; this.gath = undefined; this.relNow = undefined; this.relG0 = undefined; this.relDL = undefined; this.lastShot = undefined; this.astBy = undefined; this.shots = undefined; this.leaker = undefined; this.endPos = undefined; this.doneLabel = undefined; this.nScr = undefined;
}
Sim.prototype.op = function (s) { return this.P[this.offTeam * 5 + s]; };
Sim.prototype.dp = function (s) { return this.P[this.defTeam * 5 + s]; };
Sim.prototype.holder = function () { return this.ball.h >= 0 ? this.P[this.ball.h] : null; };
// codes: 1 screened, 2 switch, 3 beat his man, 4 cut off, 5 double, 6 open, 7 denied, 8 trap
Sim.prototype.tag = function (c, p) { if (!p) return; this.tags = (this.tags || []).filter(function (q) { return q.i !== p.i; }); this.tags.push({ c: c, i: p.i, t: this.t }); if (this.tags.length > 3) this.tags.shift(); };
Sim.prototype.badge = function (p, id) { if (!p || !(p.r.b && p.r.b[id] >= 2)) return ''; this.tag(30 + BIX[id], p); return id; }; // show it over his head (Silver and up)
Sim.prototype.note = function (q, id, other) { if (!this.badge(q, id)) return ''; var nm = q.r.tn && q.r.tn[id]; return nm ? ' ' + nm + (other ? ' (' + q.name + ').' : '.') : ''; }; // text for the play by play
Sim.prototype.badgeNote = function (c, sh) { var q = this.P[c[0]]; return this.note(q, c[1], q !== sh); };
Sim.prototype.ev = function (txt, kind) { this.events.push({ t: this.t, txt: txt, kind: kind || 'i' }); };
Sim.prototype.offs = function () { var a = []; for (var s = 0; s < 5; s++) a.push(this.op(s)); return a; };
Sim.prototype.defs = function () { var a = []; for (var s = 0; s < 5; s++) a.push(this.dp(s)); return a; };

// place everyone for the opening possession
Sim.prototype.begin = function (offTeam) {
  this.offTeam = offTeam; this.defTeam = 1 - offTeam;
  var o = [[0, 64], [-17, 56], [17, 56], [-21, 49], [21, 49]], d = [[0, 44], [-16, 40], [16, 40], [-19, 34], [19, 34]];
  for (var s = 0; s < 5; s++) {
    var a = h2w(offTeam, o[s][0], o[s][1]), p = this.op(s); p.x = p.tx = a.x; p.y = p.ty = a.y;
    var b = h2w(offTeam, d[s][0], d[s][1]), q = this.dp(s); q.x = q.tx = b.x; q.y = q.ty = b.y;
  }
  this.ball.h = this.op(0).i; this.ball.x = this.op(0).x; this.ball.y = this.op(0).y;
};

// startPossession clears lastShot below
Sim.prototype.startPossession = function (offTeam, po, pdn) {
  var self = this, i, p;
  this.offTeam = offTeam; this.defTeam = 1 - offTeam; this.done = null; this.sc = E.CLOCK; this.st.poss++; this.whistle = null;
  for (i = 0; i < 10; i++) { p = this.P[i]; p.lay = false; p.stun = 0; p.trailUntil = 0; p.reactUntil = 0; p.stripAt = 0; p.path = null; p.scrUntil = 0; p.scrPending = false; p.imm = {}; p.driving = false; p.post = false; p.dribbled = false; p.mode = null; p.tx = p.x; p.ty = p.y; }
  this.ball.fly = null; this.ball.reb = null; this.orebT = -9;
  var offs = this.offs();
  var top = offs[0]; offs.forEach(function (q) { if (q.r.ovr > top.r.ovr) top = q; }); this.aceOf = top.i; // the man an Ace Stopper wants
  if (this.inbound || this.ball.h < 0 || this.P[this.ball.h].team !== offTeam) {
    // inbound under the hoop this team defends
    var own = hoop(1 - offTeam), best = offs[0];
    offs.forEach(function (q) { if (pd(q, own) < pd(best, own)) best = q; });
    best.x = best.tx = own.x + 7; best.y = best.ty = own.y + (offTeam === 0 ? -4.5 : 4.5);
    this.ball.h = best.i; this.inbound = false; this.wasInbound = true;
  } else this.wasInbound = false;
  var plays = (po.plays || []).filter(function (q) { return q && q.beats && q.beats.length; });
  var hd = 0;
  if (plays.length) hd = plays[0].ball || 0;
  else { var bp = -1; offs.forEach(function (q) { if (q.r.ply > bp) { bp = q.r.ply; hd = q.slot; } }); if (po.style === 'iso' && po.focus != null) hd = po.focus; }
  var setup = plays.length ? plays[0].setup : (po.style === 'pnr' ? FHS : po.style === 'post' ? F41 : F5);
  setup = setup.map(function (q) { return [q[0], q[1]]; });
  if (!plays.length && hd !== 0) { var tmp = setup[0]; setup[0] = setup[hd]; setup[hd] = tmp; }
  // every possession starts with a sideline inbound in the half court
  var side = this.rand() < 0.5 ? -1 : 1, inb = -1, ib = 1e9, hpI = hoop(offTeam);
  for (i = 0; i < 5; i++) { if (i === hd) continue; var sc0 = Math.abs(setup[i][0] - side * 25) + Math.abs(setup[i][1] - 28) * 0.6; if (sc0 < ib) { ib = sc0; inb = i; } }
  offs.forEach(function (q) { var sp = q.slot === inb ? [side * 25, 28] : setup[q.slot], w = h2w(offTeam, sp[0], sp[1]); q.x = q.tx = w.x; q.y = q.ty = w.y; q.cvx = q.cvy = 0; });
  var amap = (pdn.match && pdn.match.length === 5 ? pdn.match : [0, 1, 2, 3, 4]);
  this.defs().forEach(function (q) { var O = self.op(amap[q.slot] != null ? amap[q.slot] : q.slot) || self.op(q.slot), u = unit(O.x, O.y, hpI.x, hpI.y), gap = O.slot === inb ? 4.5 : 3.5; q.x = q.tx = clamp(O.x + u.x * gap, 2, 48); q.y = q.ty = O.y + u.y * gap; q.cvx = q.cvy = 0; });
  var ro = this.runout && this.runout.team === offTeam ? this.runout.lvl : 0; this.runout = null;
  if (ro) { this.defs().forEach(function (q) { q.stun = 0.35 + 0.3 * ro; }); this.ev('They get out and run off the rebound: the defense is ' + (ro > 1 ? 'scrambling' : 'a step slow') + ' to get set.', 'play'); }
  this.ball.h = this.op(inb).i; this.ball.x = this.op(inb).x; this.ball.y = this.op(inb).y; this.ball.z = 0; this.inbound = false; this.wasInbound = false;
  var crash = {}, nCrash = 0, cl = Array.isArray(po.crash) ? po.crash : null;
  if (cl) cl.forEach(function (sl) { if (sl >= 0 && sl < 5 && !crash[sl]) { crash[sl] = true; nCrash++; } });
  else { offs.slice().sort(function (a, b) { return b.r.size - a.r.size || b.r.reb - a.r.reb; }).slice(0, 3).forEach(function (q) { crash[q.slot] = true; nCrash++; }); }
  this.trace = [];
  this.o = { jumped: po.jumped || '', fooled: !!po.fooled, tr: null, fresh: !!po.fresh && !po.jumped, sel: po.sel || 'bal', pace: po.pace || 'normal', need3: !!po.need3, must: po.must === 2 || po.must === 3 ? po.must : 0, read: Math.max(0, Math.min(2, po.read | 0)), crash: crash, nCrash: nCrash, inb: inb, inbPassed: false, safe: false, style: po.style || 'motion', tempo: 'set', focus: po.focus == null ? null : po.focus, after: po.after || 'crash',
    plays: plays, pi: -1, beats: null, bi: 0, bt: 0, minT: 0.3, phase: 'adv', think: 0, handler: hd, setup: setup, t0: this.t, arrT: null,
    free: false, gen: false, forced: false, crossed: true, nextTC: this.t + 0.15, fb: -1, drives: 0, passes: 0, lastBallScreen: -9,
    pendingRead: false, liveQ: null, reset: null, lastStyle: -1, fails: 0, ho: null, opt: null, soc: -1, defer: null, endSh: -1, movers: [],
    fr: undefined, mem: undefined, seenD: undefined, inbT1: undefined, watchAt: undefined, wH: undefined, openT: undefined, late: undefined, caught: undefined, told: undefined, trT: undefined, obAt: undefined, liveAt: undefined, look: undefined, puAt: undefined, whyN: undefined, audT: undefined, audTo: undefined, postFeed: undefined, fdK: undefined, xpT: undefined, why: undefined, lastPass: undefined }; // (SHAPES, in the constructor)
  this.sc = E.CLOCK - E.WALK + (this.o.pace === 'quick' ? 1.5 : this.o.pace === 'patient' ? -1 : 0); // a 24 second clock: the ball came up the floor first, so the half court starts with about 19 on it once the inbound and the walk into the set (about 1.5 s) have run (sooner when they push it)
  if (this.wasInbound) this.o.nextTC = this.t + 2.5;
  var style = pdn.style || 'man';
  if (style === 'mix') style = ['man', 'switch', 'zone'][Math.floor(this.rand() * 3)];
  var assign = (pdn.match || [0, 1, 2, 3, 4]).slice();
  // repair to a permutation
  var seen = {}, ok = assign.length === 5; assign.forEach(function (a) { if (seen[a] || a < 0 || a > 4) ok = false; seen[a] = 1; });
  if (!ok) assign = [0, 1, 2, 3, 4];
  var defs = this.defs().slice().sort(function (a, b) { return a.r.size - b.r.size || b.r.spd - a.r.spd; });
  var zs = {}; defs.forEach(function (q, k) { zs[q.slot] = k; });
  this.d = { style: style, shown: style, assign: assign, cover: style === 'switch' ? 'switch' : (pdn.cover || 'drop'), press: pdn.press || 'normal', pp: pdn.pp || {},
    help: pdn.help || 'help', after: pdn.after || 'box', rule: pdn.rule || null, dbl: null, dblBy: -1, watch: {}, mv: {}, contest: {}, gamble: {},
    deny: {}, sit: {}, ppRule: {}, ruleSwitch: false, zs: zs, rules: (Array.isArray(pdn.rules) ? pdn.rules : pdn.rule ? [pdn.rule] : []).slice(0, 4), roles: pdn.roles || {}, dblOn: pdn.dbl == null ? -1 : pdn.dbl, leak: {}, nLeak: 0,
    noThree: undefined, assign0: undefined, alts: undefined, zdef: undefined, zspots: undefined, zr: undefined, zman: undefined, zmanOf: undefined, anchor: undefined, zPrev: undefined, spots: undefined, heed: undefined, fr: undefined, knows: undefined, toldK: undefined, fam: undefined, mspots: undefined, anySp: undefined, ruleDbl: undefined, abT: undefined, abL: undefined, lastHelp: undefined, rbHome: undefined, covSaid: undefined, stayT: undefined, swOn: undefined, zlow: undefined, zn: undefined }; // (SHAPES, in the constructor)
  this.d.noThree = !!pdn.noThree; this.ftSeq = null; this.ftShot = null; this.lateOreb = false;
  var dd0 = this.d; (Array.isArray(pdn.leak) ? pdn.leak : pdn.after === 'leak' ? [defs[0].slot] : []).slice(0, 2).forEach(function (sl) { if (sl >= 0 && sl < 5 && !dd0.leak[sl]) { dd0.leak[sl] = true; dd0.nLeak++; } });
  if (style !== pdn.style) this.d.shown = style;
  this.d.assign0 = assign.slice(); this.d.alts = Array.isArray(pdn.alts) ? pdn.alts.slice(0, 2) : []; this.d.zdef = defs.map(function (q) { return q.slot; });
  this.setScheme({ style: style, zone: pdn.zone }, true);
  // the coach's pointers: spots on the floor he told his players about (watch for a screen there, fight for that spot, jump a pass
  // thrown there). They are guidance, not orders: each defender takes it in or not, by his defensive IQ, once per trip.
  var SPK = { screen: 'screen', deny: 'deny', wall: 'deny', steal: 'steal' };
  this.d.spots = (Array.isArray(pdn.spots) ? pdn.spots : []).filter(function (z) { return z && SPK[z.k] && isFinite(z.x) && isFinite(z.y); }).slice(0, E.SPOTS).map(function (z) { var w = h2w(offTeam, clamp(+z.x, -24, 24), clamp(+z.y, 1, 44)); return { k: SPK[z.k], x: w.x, y: w.y, told: 0 }; });
  this.d.heed = {}; if (this.d.spots.length) this.defs().forEach(function (q) { self.d.heed[q.slot] = self.rand2() < clamp(0.15 + 0.8 * (q.r.diq - 60) / 35, 0.15, 0.95); });
  if (this.d.spots.length) { var SPW = { screen: 'watch for a screen', deny: 'fight for', steal: 'jump any pass to' }; this.ev('The defense has its pointers: ' + this.d.spots.map(function (z) { var h0 = w2h(offTeam, z.x, z.y), dd = Math.hypot(h0.hx, h0.hy - 5.25), side = Math.abs(h0.hx) < 4 ? '' : h0.hx < 0 ? 'left ' : 'right ', where = dd < 6.5 ? 'the rim' : inCorner(h0) ? 'the ' + side + 'corner' : dd >= 22 ? (Math.abs(h0.hx) > 12 ? 'the ' + side + 'wing' : 'the top') : dd < 12 ? 'the ' + side + 'block' : 'the ' + side + 'elbow'; return SPW[z.k] + (z.k === 'screen' ? ' at ' : ' ') + where; }).join(', ') + '.', 'i'); }
  // the coach's leash (stick to it / normal / freedom) and what each side remembers from earlier trips
  var FR = { stick: 0, normal: 1, free: 1.8 }, self0 = this; this.o.fr = FR[po.free] == null ? 1 : FR[po.free]; this.o.mem = clamp(+po.mem || 0, -1, 1); this.o.seenD = po.seenD | 0;
  this.d.fr = FR[pdn.free] == null ? 1 : FR[pdn.free]; this.d.knows = {}; this.d.toldK = {};
  var sn = pdn.seen || {}, kn = sn.f != null ? Math.min(0.8, 0.34 * sn.f) : Math.min(0.7, 0.25 * (sn.n || 0) + 0.1 * (sn.k || 0)); // f: how familiar this action is (the same play, or one that runs the same screens and cuts)
  if (this.d.fr > 0 && style !== 'zone' && plays.length) this.defs().forEach(function (q) { // a defender who has seen this play (or one like it) reads it as it starts; free to roam, a smart one also reads it on instinct and a poor one guesses
    var dq = clamp((q.r.diq - 60) / 35, 0, 1), pk = kn * (0.3 + 0.7 * dq) * Math.min(1.3, self0.d.fr) + (self0.d.fr > 1 ? (self0.d.fr - 1) * (0.2 * dq + 0.4 * (1 - dq)) : 0);
    if (self0.rand() < pk) self0.d.knows[q.slot] = self0.rand() < 0.15 + 0.8 * dq ? 1 : -1; // 1: he has it right; -1: he thinks he has, and jumps the wrong way
  });
  this.d.fam = { k: sn.fk || '', q: style === 'zone' || this.d.fr === 0 ? 0 : clamp(((+sn.fam || 0) - 1.5) / 3, 0, 1) }; // a family of actions they keep going to (ball screens, cuts, drives, post-ups): the defense leans for it
  this.d.mspots = (Array.isArray(sn.keys) ? sn.keys : []).slice(0, 3).filter(function (k) { return k && (k[0] === 'screen' || k[0] === 'deny') && isFinite(k[1]) && isFinite(k[2]); }).map(function (k) { var w = h2w(offTeam, k[1], k[2]); return { k: k[0], x: w.x, y: w.y, told: 0, mem: 1 }; }); // what the readers remember of this action: where its screen comes and where the ball goes
  this.d.anySp = this.d.spots.length > 0 || this.d.mspots.length > 0;
  if (po.hunt != null && po.hunt >= 0 && po.hunt < 5 && style !== 'zone') this.o.focus = assign[po.hunt]; // go at one defender: the ball goes to whoever he is guarding
  if (this.d.style === 'zone') { var dz = this.d, bz = this.ball; this.defs().forEach(function (q) { var j = q.slot; if (dz.zman[j] != null || !dz.zspots[j]) return; var w = h2w(offTeam, dz.zspots[j][0], dz.zspots[j][1]); q.x = q.tx = clamp(w.x + (bz.x - w.x) * 0.3, 2, 48); q.y = q.ty = w.y + (bz.y - w.y) * 0.3; }); } // a zone is already set in its shape when the ball is inbounded, not running from man spots across each other to find it
  this.chainStart(po); // after a defensive rebound or a steal, the trip may start in the open floor
};

Sim.prototype.guardOf = function (p) {
  var d = this.d, j, best = null, bd = 1e9;
  if (d.style !== 'zone') { for (j = 0; j < 5; j++) if (d.assign[j] === p.slot) return this.dp(j); }
  for (j = 0; j < 5; j++) { var q = this.dp(j), dd = pd(q, p); if (dd < bd) { bd = dd; best = q; } }
  return best;
};
