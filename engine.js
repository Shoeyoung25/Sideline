/* Sideline: possession engine. No DOM. Runs one possession at a time on a full court.
   World: x 0..50 ft, y 0..94 ft. Team 0 attacks the hoop at y = 88.75, team 1 the hoop at y = 5.25.
   Plays use half-court coordinates (hx -25..25, hy = feet from the baseline of the hoop being attacked). */
(function (root) {
  'use strict';
  var CW = 50, CL = 94, RIMY = 5.25;
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function dist(ax, ay, bx, by) { var dx = ax - bx, dy = ay - by; return Math.sqrt(dx * dx + dy * dy); }
  function pd(a, b) { return dist(a.x, a.y, b.x, b.y); }
  function mulberry(a) { return function () { a |= 0; a = a + 0x6D2B79F5 | 0; var t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
  function h2w(team, hx, hy) { return team === 0 ? { x: 25 - hx, y: CL - hy } : { x: 25 + hx, y: hy }; }
  function w2h(team, x, y) { return team === 0 ? { hx: 25 - x, hy: CL - y } : { hx: x - 25, hy: y }; }
  function hoop(team) { return { x: 25, y: team === 0 ? CL - RIMY : RIMY }; }
  function unit(ax, ay, bx, by) { var dx = bx - ax, dy = by - ay, l = Math.sqrt(dx * dx + dy * dy) || 1; return { x: dx / l, y: dy / l, l: l }; }
  function segDist(px, py, ax, ay, bx, by, lo) {
    var dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy || 1;
    var u = clamp(((px - ax) * dx + (py - ay) * dy) / l2, lo || 0, 1);
    return dist(px, py, ax + dx * u, ay + dy * u);
  }
  var F5 = [[0, 30], [-18.5, 22], [18.5, 22], [-22.5, 6.5], [22.5, 6.5]];
  var F41 = [[0, 30], [-18.5, 22], [18.5, 22], [22.5, 6.5], [-7.5, 9.5]];
  var FHS = [[0, 31], [-19, 21], [22.5, 6.5], [-22.5, 6.5], [7, 19]];
  var SPOTS = [[0, 30], [-18.5, 22], [18.5, 22], [-22.5, 6.5], [22.5, 6.5], [-11, 28], [11, 28]];
  var ZONE = [[-9, 21], [9, 21], [-13, 9.5], [13, 9.5], [0, 8]];

  // ---------- badges ----------
  // The order here is the order of BB.BADGES in data.js: a badge's place in the list is its on-court tag code minus 30.
  var BADGE_IDS = 'ded lim mini saf arc stm smo pfp flo lmx pai phy pph hok pos ris aer ank dim vv bail unp shd lit cha sea abr glv int pkd obp pat wal pld imm hfd box clo cra brk bwl sli clu mic cor gia mis pnr zon flg ace'.split(' ');
  var BIX = {}; BADGE_IDS.forEach(function (id, i) { BIX[id] = i; });
  var BF = [0, 0.4, 0.7, 1, 1.6]; // how much of a badge's full effect each tier gives: none, Bronze, Silver, Gold, Hall of Fame
  function stackCut(v) { // how much of a pile of bonuses to take back
    if (!v.length) return 0; v.sort(function (a, b) { return b - a; });
    var sum = 0, kept = 0, w = 1, i; for (i = 0; i < v.length; i++) { sum += v[i]; kept += v[i] * w; w *= 0.5; }
    return sum - Math.min(kept, 0.075);
  }
  function bg(p, id) { var b = p && p.r.b; return b && !E.noBadges ? BF[b[id] || 0] : 0; }
  function Sim(teams, seed) {
    this.rand = mulberry(seed || 1); this.rand2 = mulberry(((seed || 1) ^ 0x5bd1e995) + 17); // rand2: the coach's pointers draw from their own stream, so marking a spot does not reshuffle the rest of the trip
    this.t = 0; this.P = []; this.score = [0, 0]; this.events = []; this.done = null;
    this.inbound = false; this.offTeam = 0; this.defTeam = 1; this.sc = 24;
    for (var tm = 0; tm < 2; tm++) for (var s = 0; s < 5; s++) {
      var src = teams[tm][s];
      this.P.push({ team: tm, slot: s, i: tm * 5 + s, name: src.tag || src.last || src.name, r: src.r,
        x: 25, y: 47, tx: 25, ty: 47, sp: 0.6, stun: 0, scrUntil: 0, scrPending: false, imm: {},
        driving: false, post: false, dribbled: false, mode: null, modeUntil: 0, vx: 0, vy: 0, drvEnd: 0 });
    }
    this.ball = { h: -1, x: 25, y: 47, z: 0, fly: null, reb: null };
    this.o = null; this.d = null;
    this.box = []; for (var bi = 0; bi < 10; bi++) this.box.push([0, 0, 0, 0, 0, 0, 0, 0]); // pts, reb, ast, fgm, fga, stl, to, blk
    this.st = { reads: [], shots: [], fts: 0, ftm: 0, trips: 0, and1: 0, oreb: 0, dreb: 0, to: 0, poss: 0, xp: 0, sw: 0 }; // league-style counters for the balance tests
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
      pendingRead: false, liveQ: null, reset: null, lastStyle: -1, fails: 0, ho: null, opt: null, soc: -1, defer: null, endSh: -1, movers: [] };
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
      deny: {}, sit: {}, ppRule: {}, ruleSwitch: false, zs: zs, rules: (Array.isArray(pdn.rules) ? pdn.rules : pdn.rule ? [pdn.rule] : []).slice(0, 4), roles: pdn.roles || {}, dblOn: pdn.dbl == null ? -1 : pdn.dbl, leak: {}, nLeak: 0 };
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
    if (this.d.spots.length) { var SPW = { screen: 'watch for a screen', deny: 'fight for', steal: 'jump any pass to' }; this.ev('The defense has its pointers: ' + this.d.spots.map(function (z) { var h0 = w2h(offTeam, z.x, z.y), dd = Math.hypot(h0.hx, h0.hy - 5.25), side = Math.abs(h0.hx) < 4 ? '' : h0.hx < 0 ? 'left ' : 'right ', where = dd < 6.5 ? 'the rim' : Math.abs(h0.hx) >= 20 && h0.hy < 14.5 ? 'the ' + side + 'corner' : dd >= 22 ? (Math.abs(h0.hx) > 12 ? 'the ' + side + 'wing' : 'the top') : dd < 12 ? 'the ' + side + 'block' : 'the ' + side + 'elbow'; return SPW[z.k] + (z.k === 'screen' ? ' at ' : ' ') + where; }).join(', ') + '.', 'i'); }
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
  };

  Sim.prototype.guardOf = function (p) {
    var d = this.d, j, best = null, bd = 1e9;
    if (d.style !== 'zone') { for (j = 0; j < 5; j++) if (d.assign[j] === p.slot) return this.dp(j); }
    for (j = 0; j < 5; j++) { var q = this.dp(j), dd = pd(q, p); if (dd < bd) { bd = dd; best = q; } }
    return best;
  };

  // the coach's pointers: the nearest spot of kind k within r feet of (x, y), and whether defender q took the pointer in
  Sim.prototype.spotNear = function (x, y, k, r, sp) { sp = sp || (this.d ? this.d.spots : null); var b = null, bd = r; if (sp) for (var i = 0; i < sp.length; i++) { if (sp[i].k !== k) continue; var dd = dist(x, y, sp[i].x, sp[i].y); if (dd < bd) { bd = dd; b = sp[i]; } } return b; };
  Sim.prototype.heeds = function (q) { return !!(q && this.d && this.d.heed && this.d.heed[q.slot]); };
  // the spot of kind k near (x, y) that defender D acts on: one his coach pointed to (if he took the pointer in), or, if he has seen
  // this action before and read it, the same spot found on his own (where the screen comes, where the ball is going)
  Sim.prototype.spotFor = function (D, x, y, k, r) {
    var d = this.d; if (!D || !d || !d.anySp) return null;
    var z = this.heeds(D) ? this.spotNear(x, y, k, r) : null;
    if (!z && d.mspots && d.knows && d.knows[D.slot] === 1 && this.o && !this.o.gen) z = this.spotNear(x, y, k, r, d.mspots);
    return z;
  };
  Sim.prototype.spotNote = function (z, G, c, txt, M) { if (!z || z.told > 1) return; if (z.mem) { if (M) this.knowNote(G, M, 1); return; } z.told++; this.tag(c, G); this.ev(txt, 'i'); };
  // the steal pointer: the defender of the man the pass goes to is sitting on it (he took the pointer in, he is near, and he is not beaten)
  Sim.prototype.jumper = function (T) { if (!this.d || !this.d.anySp) return null; var G = this.guardOf(T); if (!G || G.stun > 0.1 || pd(G, T) >= 10) return null; var z = this.spotFor(G, T.tx, T.ty, 'steal', 6.5) || this.spotFor(G, T.x, T.y, 'steal', 6.5); return z ? { G: G, z: z } : null; };
  Sim.prototype.denier = function (T) { if (!this.d || !this.d.anySp) return null; var G = this.guardOf(T); if (!G || G.stun > 0.1 || pd(G, T) >= 8) return null; var z = this.spotFor(G, T.tx, T.ty, 'deny', 6) || this.spotFor(G, T.x, T.y, 'deny', 6); return z ? { G: G, z: z } : null; };

  // ---------- shooting ----------
  Sim.prototype.shotInfo = function (p, closeBy) {
    var hp = hoop(this.offTeam), h = w2h(this.offTeam, p.x, p.y), d = pd(p, hp), r = p.r, defs = this.defs();
    var isThree = d >= 23.75 || (Math.abs(h.hx) >= 22 && h.hy < 14.2);
    var near0 = 99, nr = null; for (var k0 = 0; k0 < 5; k0++) { var dk0 = pd(defs[k0], p) - (closeBy ? (defs[k0] === this.cbG ? this.cbC : closeBy) : 0); if (dk0 < near0) { near0 = dk0; nr = defs[k0]; } } // the closest body on the court, as you see it
    var type = d < 5.5 || (d < 9 && near0 >= 5) ? 'rim' : isThree ? 'three' : d < 11 ? 'short' : 'mid'; // nobody near him eight feet out: he takes a step and lays it in
    // OPENNESS, the first of two separate things: how much the defense bothers this shot. Each defender's pressure comes from how close
    // he is (what you see on the court), how long he is next to the shooter (height and leap), and how good he is at this contest
    // (perimeter defense on a jumper; rim protection, shot blocking and strength at the rim). Beaten men (stunned, trailing, behind
    // him) count a little farther away. Pressure P runs 0 (nobody can reach it) to 1 (smothered); openness is 1 - P. d1 restates
    // openness as feet (an average defender of the same height standing d1 feet away), so every label and threshold reads one number.
    var rim0 = type === 'rim', n1 = null, n2 = null, P1 = 0, P2 = 0, k, dd, sk, pr, q, beaten = false;
    for (k = 0; k < 5; k++) {
      q = defs[k]; dd = pd(q, p); if (closeBy) dd = Math.max(rim0 ? 0.9 : 1.3, dd - (q === this.cbG ? this.cbC : closeBy));
      var st0 = q.stun > 0.15 ? (rim0 ? 0.6 : 0.3) : q.trailUntil > this.t ? (rim0 ? 0.5 * (1 - 0.5 * bg(q, 'hfd')) : 0.25) : 0;
      if (d > 2.5 && (q.x - p.x) * (hp.x - p.x) + (q.y - p.y) * (hp.y - p.y) < 0) st0 += rim0 ? 1.0 : 0.3; // on the wrong side of the shooter: he can still reach, just not square up
      if (!rim0) st0 = Math.min(st0, 0.45); // a jumper is contested from behind too: the man chasing over the screen gets a hand up from the side or the back, it just bothers it a little less
      var reach = clamp((q.r.hgt - r.hgt) * 0.04 + ((q.r.vert || 75) - 75) * 0.02, -0.6, 0.9); // feet of extra reach: a taller, bouncier man gets there from farther
      if (rim0) { sk = clamp(1 + ((q.r.rim * 0.65 + q.r.blk * 0.35) - 65) / 40 * 0.25 + (q.r.str - r.str) * 0.002, 0.6, 1.25); pr = clamp((5 + reach - dd - st0) / 3.2, 0, 1) * sk; }
      else { sk = clamp(1 + (q.r.pd - 65) / 40 * 0.3, 0.75, 1.2); pr = clamp((6 + reach - dd - st0) / 4.5, 0, 1) * sk; }
      pr = Math.min(1, pr);
      if (pr > P1 || (!n1 && k === 4)) { P2 = P1; n2 = n1; P1 = pr; n1 = q; if (st0 > 0 && dd < 3.5) beaten = true; else beaten = false; } else if (pr > P2 || !n2) { P2 = pr; n2 = q; }
    }
    if (!P1 && nr) n1 = nr; // nobody can bother it: the closest man is the one in the story
    var hlp = rim0 ? (this.d && this.d.style === 'zone' ? 0.55 : this.d && this.d.help === 'help' ? 0.6 : 0.3) + clamp((r.ins - 84) / 10, 0, 1) * 0.25 : 0, P = rim0 ? 1 - (1 - P1) * (1 - hlp * P2) : P1; // at the rim a second man (help) adds to it // the help leans toward a finisher every scouting report warns about: the wall
    var d1 = 1.5 + 4.5 * (1 - P), dnS = null, knS = null;
    if (this.d && this.d.anySp) { dnS = this.denier(p); if (dnS && pd(dnS.G, p) < 7) d1 = Math.max(1.5, d1 - (rim0 ? E.DENYRIM : E.DENYD1)); else dnS = null; } // he was told to fight for this spot: he is already there when the shot goes up
    if (this.d && this.d.knows && this.o && !this.o.gen && type !== 'rim') { var kG = this.guardOf(p); if (kG && this.d.knows[kG.slot] === 1 && kG.stun <= 0.1 && pd(kG, p) < 8) { d1 = Math.max(1.5, d1 - 0.7); knS = kG; } } // he has seen this action: he knows where the shot comes from and gets there early
    if (type !== 'rim' && this.d && this.d.swOn && this.d.swOn[p.slot] > this.t) d1 = Math.min(d1, 3);
    if (type === 'three' && this.o && this.o.need3 && this.sc > 0.8) { d1 = Math.min(d1, this.d.noThree ? 2.4 : 3.2); } // everyone in the building knows a three is coming: the defense runs at every shooter
    P = clamp((6 - d1) / 4.5, 0, 1); var open = clamp((1 - P - 0.75) / 0.25, 0, 1); // open: how far past "nobody can reach it" this look is, 0 to 1
    // MAKING IT, the second thing: the shooter's own chance from this spot (type, distance, his rating there, traits, rhythm), then
    // the pressure above taken off it. What a contest costs depends on the shot: a layup is hurt most, a floater least.
    var cost = 0, pm, pts = isThree ? 3 : 2, pf = 0, o = this.o, cr = [], self = this, x, qd = 0, pmL = 0, pmD = 0;
    function add(who, id, v) { if (v > 0.0001) cr.push([who.i, id, v]); return v; } // remembers which badge mattered, so the game can show it
    if (type === 'rim') {
      pm = E.RIM0 + (r.ins - 75) * 0.006;
      var rc1 = E.RIMK * P1, rc2 = Math.max(0, E.RIMK * P - rc1); // the first man's share of the contest and the help's
      if (rc1 > 0 && n1) { x = rc1 * 0.22 * bg(n1, 'pat'); rc1 += x; add(n1, 'pat', x); }
      if (rc2 > 0 && n2) rc2 *= 1 + 0.22 * bg(n2, 'pat');
      if (d1 < 3.6 && n1) {
        x = rc1 * 0.1 * bg(p, 'lmx'); rc1 -= x; add(p, 'lmx', x);
        x = rc1 * 0.09 * bg(p, 'phy'); rc1 -= x; add(p, 'phy', x + 0.004 * bg(p, 'phy'));
        x = 0.02 * bg(n1, 'wal'); rc1 += x; add(n1, 'wal', x);
      }
      var craft = clamp((r.ins * 0.4 + r.hnd * 0.6 - 82) / 40, 0, 0.3) * (0.5 + 0.5 * clamp((E.SKFADE - P) / 0.35, 0, 1)); // a body takes half of it away: the reverse and the euro step still get around some of it // finishing craft: the guard's reverse, euro step and floater-touch layup get it around a hand that a straight-up finish does not
      cost = (rc1 + rc2) * (1 - craft); pm -= cost + (this.d && this.d.style === 'zone' ? E.ZRIM * (this.d.zlow || 1) : 0);
      if (p.dribbled && d1 < 4) pm += add(p, 'pos', 0.012 * bg(p, 'pos'));
      if (!p.dribbled) pm += add(p, 'ris', 0.016 * bg(p, 'ris'));
      if (o && (o.caught || this.t - (this.orebT || -9) < 3)) pm += add(p, 'aer', 0.02 * bg(p, 'aer'));
      if (p.post) pm += add(p, 'hok', 0.012 * bg(p, 'hok'));
      if (n1 && d1 < 4 && n1.r.hgt - r.hgt >= 4) pm += add(p, 'gia', 0.018 * bg(p, 'gia'));
      pm += ((r.vert || 75) - 75) * 0.0012; // leapers finish
      if (d1 < 3.2 && n1) pm += clamp((r.str - n1.r.str) * 0.0013, -0.04, 0.045); // a stronger finisher goes through the contact
      pm += 0.14 * open; // all alone: an uncontested layup
      // the dunk: how often he gets all the way up depends on his dunking and on who is waiting (size and rim protection); a dunk goes in
      // far more often and a hand barely touches it. The look is valued as the blend; shoot() decides which one it was.
      var dn = r.dnk || 60, cq = n1 && d1 < 4 ? clamp((n1.r.size - r.size) * 0.12 + ((n1.r.rim * 0.65 + n1.r.blk * 0.35) - dn) / 60 + (n1.r.str - r.str) / 150, -0.3, 0.8) : -0.3; // size, rim protection and strength decide if he can get up through him
      qd = d < 4.5 && !p.post ? clamp((dn - 74) / 22, 0, 1) * clamp(0.4 - cq, 0, 0.55) : 0; pmL = pm; pmD = clamp(0.93 - (rc1 + rc2) * 0.6 + 0.03 * open, 0.5, 0.96);
      if (qd > 0) pm = pmL + qd * (pmD - pmL);
      if (d1 < 4) pf = (E.FOUL_RIM + Math.min(0.1, r.fta * 0.011) + clamp((r.str - 75) * 0.0015, -0.03, 0.03) + 0.015 * bg(p, 'phy') - 0.012 * bg(n1, 'wal')) * (d1 < 2.5 ? 1 : 0.6); // contact at the rim: the closer the contest, the likelier the whistle
    } else {
      var base;
      if (type === 'three') base = E.THREE0 + (r.three - 80) * 0.006 + (Math.abs(h.hx) >= 20 && h.hy < 14.5 ? E.CORNER : 0) - Math.max(0, d - 24.5) * E.DEEP3 + clamp(d - 24.5, 0, 4) * E.DEEP3 * 0.6 * Math.min(1, bg(p, 'lim')) /* every foot past 24.5 costs about a point and a half (NBA: about 37% at 24 to 25 ft, 33% at 28, under 30% from 30 and out); range shooters keep most of it */ - (this.d && this.d.style === 'zone' ? this.zoneCover(p) * (1 - 0.3 * bg(p, 'zon')) - 0.016 * Math.max(0, (this.d.zn || 1) - 1) : 0); // every man a zone keeps low is one fewer on the shooters // zone closeouts arrive late but arrive: the model's rotations are slower than a real zone's
      else if (type === 'short') base = E.SHORT0 + (r.ins * 0.5 + r.mid * 0.5 - 75) * 0.004; // floaters and short pull-ups: touch from both sides of the card
      else base = E.MID0 + (r.mid - 76) * 0.006; // elite pull-up shooters make about half their mid-range shots
      var c = 0, pm0 = 0;
      if (P <= 0) c = -0.03;
      else { // a hand up costs a few points, a body in his chest costs a lot (NBA tracking: wide open threes go in about eight points more often than very tight ones)
        c = (Math.pow(P, 1.2) * E.CONTEST + E.SMOT * clamp((P - 0.7) / 0.3, 0, 1)) * (type === 'short' ? 0.6 : 1) - 0.03 * open; // a body in his chest (smothered) costs extra on top of the hand
        var skr = type === 'three' ? r.three : type === 'mid' ? r.mid : (r.mid + r.ins) / 2; // shooting over a hand is a shooting skill: a quick, high release, and for a creator off the bounce, the handle to rise into it
        var fade = clamp((E.SKFADE - P) / 0.35, 0, 1); // skill beats a hand, not a body: a quick release still gets over a contest, but the closer he is the less it helps, and smothered takes it away
        c *= 1 - fade * (p.dribbled ? clamp((skr * 0.6 + r.hnd * 0.4 - 78) / 50, 0, 0.35) : clamp((skr - 80) / 80, 0, 0.15));
        x = c * 0.14 * fade * bg(p, 'ded'); c -= x; add(p, 'ded', x);
        x = c * 0.25 * bg(n1, 'cha'); c += x; add(n1, 'cha', x);
        if (d1 < 5 && n1.r.hgt - r.hgt >= 3) pm0 += add(p, 'mini', 0.014 * bg(p, 'mini'));
      }
      pm = base - c + pm0; cost = c;
      if (type === 'three') {
        if (d > 25) add(p, 'lim', clamp(d - 24.5, 0, 4) * E.DEEP3 * 0.6 * Math.min(1, bg(p, 'lim')));
        pm += p.dribbled ? add(p, 'arc', 0.016 * bg(p, 'arc')) : add(p, 'saf', 0.014 * bg(p, 'saf'));
        if (Math.abs(h.hx) >= 20 && h.hy < 14.5) pm += add(p, 'cor', 0.016 * bg(p, 'cor'));
      } else if (type === 'mid') pm += p.dribbled ? add(p, 'smo', 0.018 * bg(p, 'smo')) : add(p, 'stm', 0.014 * bg(p, 'stm'));
      else { pm += add(p, 'flo', 0.02 * bg(p, 'flo')); if (!p.dribbled) pm += add(p, 'pai', 0.012 * bg(p, 'pai')); if (p.post) pm += add(p, 'hok', 0.016 * bg(p, 'hok')); }
      if (p.post && type !== 'three') pm += add(p, 'pfp', 0.018 * bg(p, 'pfp'));
      if (this.d && this.d.style === 'zone') pm += add(p, 'zon', 0.006 * bg(p, 'zon') + (type === 'three' ? this.zoneCover(p) * 0.3 * bg(p, 'zon') : 0)) - (type === 'three' ? this.zoneCover(p) * 0.3 * bg(p, 'zon') : 0);
      if (p.dribbled) pm -= type === 'three' ? 0.035 : 0.015; // off the bounce: pull-up threes run about four points under catch and shoot ones, pull-up twos about two
      if (type === 'short' && d1 < 3) pf = 0.07 + Math.min(0.06, r.fta * 0.006);
      else if (d1 < 2.2) pf = type === 'three' ? 0.012 : 0.03; // a closeout that lands on the shooter
    }
    if (this.sc < 4.5) pm -= (99 - r.cmp) / 99 * 0.06 * (1 - 0.6 * Math.min(1, bg(p, 'clu'))); // rushed shots punish shaky players
    pm -= E.BADGE_BASE; // the average player's badges are already in the base numbers: this keeps league scoring where it was
    if (this.clutch || this.sc < 4.5) pm += add(p, 'clu', 0.02 * bg(p, 'clu'));
    if (((this.hot || {})[p.i] || 0) >= 1) pm += add(p, 'mic', 0.012 * bg(p, 'mic'));
    if (o) {
      var lp0 = o.lastPass; if (lp0 && lp0.to === p.slot && this.t - lp0.t < 3 && d1 >= 4) { var psr = this.op(lp0.from); x = 0.014 * bg(psr, 'dim'); pm += x; add(psr, 'dim', x); }
      if (p.dribbled && this.t - (o.lastBallScreen || -9) < 3) pm += add(p, 'pnr', 0.014 * bg(p, 'pnr'));
      var fg = 0, fgp = null; for (var fi = 0; fi < 5; fi++) { var mt = this.op(fi); if (mt !== p && bg(mt, 'flg') > fg) { fg = bg(mt, 'flg'); fgp = mt; } }
      if (fgp) pm += 0.005 * fg;
    }
    if (n1 && d1 < 5) {
      if (Math.abs(n1.r.size - r.size) >= 0.8) pm += add(p, 'mis', 0.014 * bg(p, 'mis'));
      if (this.aceOf === p.i) { x = 0.024 * bg(n1, 'ace'); pm -= x; add(n1, 'ace', x); }
    }
    pm += 0.025 * Math.min(2, Math.max(0, ((this.hot || {})[p.i] || 0) - 1)); // a shooter who has made two straight is feeling it
    var sp0 = this.d ? this.d.spots : null;
    if (sp0 && sp0.length) { var nearS = false; for (var wi = 0; wi < sp0.length; wi++) if (dist(p.x, p.y, sp0[wi].x, sp0[wi].y) < 9) nearS = true; if (!nearS) pm += E.SPOTCOST * sp0.length; } // every pointer pulls a man toward it: away from all of them, the cover is a little thinner
    if (this.o && this.o.read) pm -= 0.03 * this.o.read;
    if (this.o && this.o.fooled) pm += 0.075; // the defense guessed the wrong play and is leaning the wrong way // a call the defense has seen coming: every look is a little tougher
    if (this.clutch) pm += (r.cmp - 75) * 0.003; // late and close: composure shows
    if (type === 'three' && o && o.need3) pm -= 0.04; // a three everyone knows is coming, rushed against a set defense (NBA teams down late hit about 19% of their threes)
    if (cr.length > 1) { // badges on one shot do not simply add up: the best counts in full, the next for half, the next a quarter. Each side tops out near five points
      var so = [], sdv = [], ci; for (ci = 0; ci < cr.length; ci++) (this.P[cr[ci][0]].team === this.offTeam ? so : sdv).push(cr[ci][2]);
      var co = stackCut(so), cd = stackCut(sdv); pm -= co; pm += cd; cr.cut = [co, cd];
    }
    pm = clamp(pm, 0.08, 0.92);
    var ev = (1 - pf) * pm * pts + pf * 2 * r.ft;
    return { at: [Math.round(h.hx * 2) / 2, Math.round(h.hy * 2) / 2], dnS: dnS, knS: knS, cost: cost, open: 1 - P, beaten: beaten, qd: qd || 0, pmL: pmL, pmD: pmD, ev: ev, pm: pm, pts: pts, pf: pf, type: type, d1: d1, dr: near0, nr: nr, n1: n1, dist: d, cr: cr, corner: isThree && Math.abs(h.hx) >= 20 && h.hy < 14.5 };
  };

  Sim.prototype.shoot = function (p) {
    var s = this.shotInfo(p), o = this.o, hp = hoop(this.offTeam), self = this;
    if ((this.need3Now() && s.type !== 'three') || (this.must2Now() && s.type === 'three')) { o.beats = null; o.opt = null; o.late = null; o.defer = null; o.think = 0.05; p.driving = false; p.lay = false; return; } // a two does not help: get it back out to the line
    if (this.ball.h === p.i) this.commitWhy(p, 'sh');
    if (s.dnS) this.spotNote(s.dnS.z, s.dnS.G, 26, s.dnS.G.name + ' was told to fight for that spot, and he is there when ' + p.name + ' rises.', p);
    if (s.knS) this.knowNote(s.knS, p, 1);
    if (o.tr && !o.tr.why && ((o.beats && !o.gen) || this.t - (o.trT || -9) < 2.6)) { o.tr.shot = true; o.tr.done = true; s.pm = Math.min(0.92, s.pm + (o.jumped === 'shooter' ? -0.06 : o.jumped ? 0 : s.pts === 3 ? 0.02 : 0.07) + (o.fresh ? (s.pts === 3 ? 0.02 : 0.03) : 0)); } // the shot the play was drawn to get: taken in rhythm
    else if (!(o.audT && this.t - o.audT < 1.6 && o.audTo === p.slot && !p.dribbled)) s.pm = Math.max(0.05, s.pm - E.FREE * (s.d1 >= 6 ? 0.3 : 1)); // the man found off the play shooting on the catch is in rhythm; any other improvised shot, after the play is over or broken, is a harder shot
    if (this.sharp) { var q0 = s.pts === 3 ? 0.31 : 0.42; s.pm = clamp(s.pm + this.sharp * (s.pm - q0), 0.05, 0.95); } // challenge levels: a good look counts for more than in a real game, a bad one for less
    var dunk = false; if (s.qd > 0) { dunk = this.rand() < s.qd; var bl = s.pmL + s.qd * (s.pmD - s.pmL); s.pm = clamp(s.pm + (dunk ? s.pmD : s.pmL) - bl, 0.05, 0.98); } // he went up for the dunk, or laid it in
    o.beats = null; p.driving = false;
    var label = s.type === 'three' ? 'three' : dunk ? 'dunk' : s.type === 'rim' ? 'at the rim' : s.type === 'short' ? 'in the paint' : 'jumper';
    if (this.rand() < s.pf) { // shooting foul: two shots, three on a three, or the basket counts and one more
      var and1 = this.rand() < s.pm * E.AND1 * (s.type === 'rim' || s.type === 'short' ? clamp(1 + (p.r.str - 75) / 80, 0.7, 1.35) : 1), nft = and1 ? 1 : s.pts, made = 0, k;
      if (this.lastOwn && this.score[this.defTeam] - this.score[this.offTeam] - (and1 ? s.pts : 0) >= 2) { // his team's last trip and still behind: the free throws play out, and he may miss the last on purpose
        if (and1) { this.score[this.offTeam] += s.pts; this.box[p.i][0] += s.pts; this.box[p.i][3]++; this.box[p.i][4]++; this.st.and1++; this.st.shots.push({ type: s.type, make: 1, d1: s.d1, pu: p.dribbled ? 1 : 0, dist: s.dist, pm: s.pm, corner: s.corner ? 1 : 0 }); }
        this.st.trips++;
        this.lastShot = { at: s.at, i: p.i, who: p.name, type: s.type, pm: s.pm, d1: s.d1, by: s.n1 ? s.n1.name : '', dr: s.dr, nr: s.nr ? s.nr.name : '', open: s.open, beaten: s.beaten, foul: true, and1: and1, pts: s.pts, ftm: 0, fta: nft, xpf: nft * p.r.ft };
        this.ev(and1 ? p.name + ' scores through the foul by ' + s.n1.name + '! One free throw to come.' : p.name + ' is fouled by ' + s.n1.name + (s.pts === 3 ? ' on the three. Three free throws.' : '. Two free throws.'), and1 ? 'score' : 'call');
        this.startFT(p, nft, and1 ? s.pts : 0); return;
      }
      for (k = 0; k < nft; k++) if (this.rand() < p.r.ft) made++;
      var got = made + (and1 ? s.pts : 0);
      this.score[this.offTeam] += got; this.box[p.i][0] += got; if (and1) { this.box[p.i][3]++; this.box[p.i][4]++; this.st.and1++; this.st.shots.push({ type: s.type, make: 1, d1: s.d1, pu: p.dribbled ? 1 : 0, dist: s.dist, pm: s.pm, corner: s.corner ? 1 : 0 }); }
      this.st.trips++; this.st.fts += nft; this.st.ftm += made;
      this.lastShot = { at: s.at, i: p.i, who: p.name, type: s.type, pm: s.pm, d1: s.d1, by: s.n1 ? s.n1.name : '', dr: s.dr, nr: s.nr ? s.nr.name : '', open: s.open, beaten: s.beaten, foul: true, and1: and1, pts: s.pts, ftm: made, fta: nft, xpf: nft * p.r.ft };
      this.ev(and1 ? p.name + ' scores through the foul by ' + s.n1.name + '! ' + (made ? 'And one: he makes the free throw.' : 'He misses the free throw.') : p.name + ' is fouled by ' + s.n1.name + (s.pts === 3 ? ' on the three' : '') + '. ' + made + ' of ' + nft + ' free throws.', got ? 'score' : 'miss');
      this.finish('ft', got, true); return;
    }
    this.lastShot = { at: s.at, i: p.i, who: p.name, type: s.type, dunk: dunk, pm: s.pm, d1: s.d1, by: s.n1 ? s.n1.name : '', byI: s.n1 ? s.n1.i : -1, dr: s.dr, nr: s.nr ? s.nr.name : '', open: s.open, beaten: s.beaten, nrI: s.nr ? s.nr.i : -1 };
    var make = this.rand() < s.pm; this.box[p.i][4]++;
    this.st.shots.push({ type: s.type, make: make ? 1 : 0, who: p.name, d1: s.d1, dr: s.dr, op: s.open, cost: s.cost, pu: p.dribbled ? 1 : 0, dist: s.dist, pm: s.pm, corner: s.corner ? 1 : 0 });
    var lp = o.lastPass; this.astBy = make && lp && lp.to === p.slot && this.t - lp.t < 4.5 ? lp.from : -1;
    (this.shots = this.shots || []).push([s.type, make ? 1 : 0, Math.round(s.d1)]);
    var blocked = !make && s.type === 'rim' && s.d1 < 3 && this.rand() < (dunk ? 0.4 : 1) * 0.14 + s.n1.r.blk / 400 + 0.04 * bg(s.n1, 'pat') + 0.02 * bg(s.n1, 'hfd') - 0.04 * bg(p, 'pos');
    var bdg = null, bv = 0.0075; // the badge that mattered most on this shot: the offense's on a make, the defense's on a miss
    s.cr.forEach(function (c) { var mine = self.P[c[0]].team === self.offTeam; if (mine === make && c[2] > bv) { bv = c[2]; bdg = c; } });
    if (blocked) this.box[s.n1.i][7]++;
    this.ball.h = -1;
    this.ball.fly = { type: 'shot', fx: p.x, fy: p.y, tx: hp.x, ty: hp.y, t0: this.t, dur: 0.5 + s.dist / 42, make: make, pts: s.pts, shooter: p.i, label: label, blocked: blocked ? s.n1.name : null, bdg: bdg, open: s.dr >= 6, over: s.n1 && s.d1 < 4.5 && p.r.hgt - s.n1.r.hgt >= 4 ? s.n1.name : s.n1 && s.d1 < 3.2 && s.type === 'rim' && p.r.str - s.n1.r.str >= 14 ? '>' + s.n1.name : '' };
    if (this.ball.fly.over) this.tag(15, p);
    this.crashAndBox(p);
  };

  Sim.prototype.crashAndBox = function (shooter) {
    var o = this.o, d = this.d, off = this.offTeam, hp = hoop(off), self = this, k;
    var mates = this.offs().filter(function (q) { return q !== shooter; }).sort(function (a, b) { return pd(a, hp) - pd(b, hp); });
    var ci = 0;
    mates.forEach(function (q, idx0) {
      q.scrUntil = 0; q.scrPending = false; var isC = o.crash[q.slot], idx = isC ? ci++ : idx0;
      if (isC) { var ang = (idx - 1) * 1.1, u = unit(hp.x, hp.y, q.x, q.y); q.tx = hp.x + (u.x * Math.cos(ang) - u.y * Math.sin(ang)) * 5.5; q.ty = hp.y + (u.y * Math.cos(ang) + u.x * Math.sin(ang)) * 5.5; q.sp = 0.95; }
      else { var hh = w2h(off, q.x, q.y), w = h2w(off, hh.hx * 0.7, 36 + idx * 3); q.tx = w.x; q.ty = w.y; q.sp = 0.85; }
    });
    if (!o.crash[shooter.slot]) { var sh = w2h(off, shooter.x, shooter.y), sw = h2w(off, sh.hx * 0.6, Math.max(sh.hy, 32)); shooter.tx = sw.x; shooter.ty = sw.y; shooter.sp = 0.7; }
    var defs = this.defs(), leaker = null;
    defs.forEach(function (q) {
      q.mode = null;
      if (d.leak[q.slot]) { var hh = w2h(off, q.x, q.y), w = h2w(off, hh.hx * 0.5, 44); q.tx = w.x; q.ty = w.y; q.sp = 1; return; }
      var m = null, bd = 1e9; self.offs().forEach(function (x) { var dd = pd(x, q); if (dd < bd) { bd = dd; m = x; } });
      var u = unit(hp.x, hp.y, m.x, m.y), rr = clamp(u.l - 2.5, 2.5, 6.5);
      q.tx = hp.x + u.x * rr; q.ty = hp.y + u.y * rr; q.sp = 0.95;
    });
    this.leaker = leaker;
  };

  Sim.prototype.resolveRebound = function () {
    var self = this, o = this.o, d = this.d, hp = hoop(this.offTeam);
    var ang = this.rand() * Math.PI * 2, rr = 2 + this.rand() * 5;
    var bx = clamp(hp.x + Math.cos(ang) * rr, 2, 48), by = hp.y + Math.abs(Math.sin(ang)) * rr * (this.offTeam === 0 ? -1 : 1);
    if (this.ball.reb && this.ball.reb.x != null) { bx = this.ball.reb.x; by = this.ball.reb.y; }
    var tot = 0, w = [];
    this.P.forEach(function (p) {
      var dd = dist(p.x, p.y, bx, by), prox = 1 / (1 + Math.pow(dd / 5.5, 2));
      var tf = p.team === self.offTeam ? (o.crash[p.slot] ? 0.6 + 0.03 * (o.nCrash - 3) : 0.2) : (1.3 - 0.1 * d.nLeak) * (d.style === 'zone' ? 0.8 : 1);
      if (p.team !== self.offTeam && d.leak[p.slot]) tf = 0.02;
      var v = Math.pow((p.r.reb * 0.85 + p.r.str * 0.15) / 70, 2.4) * (1 + ((p.r.hgt || 79) - 79) * 0.015 + ((p.r.vert || 75) - 75) * 0.004) * prox * tf * (p.stun > 0 ? 0.6 : 1) * (p.team === self.offTeam ? (1 + 0.14 * bg(p, 'cra')) * (1 + 0.1 * bg(p, 'brk')) : (1 + 0.1 * bg(p, 'box')) * (1 + 0.08 * bg(p, 'clo'))) + 0.0005;
      w.push(v); tot += v;
    });
    var roll = this.rand() * tot, pick = 0;
    for (var k = 0; k < 10; k++) { roll -= w[k]; if (roll <= 0) { pick = k; break; } }
    var p = this.P[pick];
    this.ball.reb = null; this.ball.h = p.i; this.ball.x = p.x; this.ball.y = p.y; this.ball.z = 0; p.dribbled = false; p.catchT = this.t; this.box[p.i][1]++;
    if (p.team === this.offTeam) {
      this.orebT = this.t;
      this.st.oreb++; this.ev(p.name + ' grabs the offensive rebound.' + (this.note(p, 'cra') || this.note(p, 'brk')), 'i');
      this.sc = this.lateOreb ? 2.4 : 14; this.lateOreb = false; o.beats = null; o.ho = null; o.opt = null; o.free = true; o.forced = false; o.gen = false; o.think = 0.4; o.phase = 'run'; o.drives = 0; o.pendingRead = false; o.liveQ = null;
      this.offs().forEach(function (q) { q.driving = false; q.post = false; });
    } else {
      this.st.dreb++; this.ev(p.name + ' rebounds.', 'i');
      var edge = d.nLeak + Math.max(0, o.nCrash - 3) - (o.nCrash <= 1 ? 1 : 0); // leaking out and beating a heavy crash both mean a head start next time down
      if (edge >= 1) this.runout = { team: 1 - this.offTeam, lvl: Math.min(3, edge) };
      this.finish('dreb', 0, false);
    }
  };

  Sim.prototype.finish = function (type, pts, inbound) {
    this.done = { type: type, pts: pts || 0, label: type === 'to' ? (this.doneLabel || 'Turnover') : '' }; this.doneLabel = ''; this.inbound = !!inbound;
    this.ball.fly = null; this.ball.reb = null;
    if (inbound) { this.ball.h = -1; var hp = hoop(this.offTeam); this.ball.x = hp.x; this.ball.y = hp.y; this.ball.z = 0; }
    this.P.forEach(function (p) { p.driving = false; p.post = false; p.scrUntil = 0; p.scrPending = false; p.mode = null; p.cutUntil = 0; p.cutNext = 0; p.cheat = null; if (inbound || p.sp < 0.9) { p.tx = p.x; p.ty = p.y; } });
  };

  // the ball visibly leaves the offense first: poked loose, picked off, or thrown out of bounds
  Sim.prototype.loseBall = function (txt, by, label, tx, ty, dur) {
    var b = this.ball, H = this.holder(), fx = H ? H.x : b.x, fy = H ? H.y : b.y;
    if (H) { H.driving = false; this.box[H.i][6]++; }
    if (by) this.box[by.i][5]++;
    b.h = -1; b.fly = { type: 'lost', fx: fx, fy: fy, tx: by ? by.x : tx, ty: by ? by.y : ty, t0: this.t, dur: dur || 0.25, by: by ? by.i : -1, txt: txt, label: label };
    this.o.beats = null; this.o.ho = null; this.o.opt = null;
  };
  // an offensive foul or a violation: the whistle goes, the ball goes the other way (a dead ball, so no fast break)
  // how much this defender leans toward the family of actions the offense keeps running (0 to 1): the coach's scouting, read with IQ
  Sim.prototype.famQ = function (D, k) { var f = this.d && this.d.fam; if (!f || !f.q || !D || (k && f.k !== k && !(k === 'scr' && (f.k === 'pnr' || f.k === 'screen')))) return 0; return f.q * clamp((D.r.diq - 60) / 35, 0.15, 1); };
  Sim.prototype.offFoul = function (w) {
    var p = this.P[w.p], by = w.by >= 0 ? this.P[w.by] : null; if (!p || p.team !== this.offTeam || this.ball.fly || this.ball.reb) return false;
    if (w.k === 'charge' && !(p.driving && by && pd(by, p) < 4.5 && by.stun <= 0.1)) return false; if (w.k === 'travel' && this.holder() !== p) return false; // a charge needs him still going into a set man; a travel needs the ball still in his hands
    this.box[p.i][6]++; this.st[w.k] = (this.st[w.k] || 0) + 1; this.offs().forEach(function (q) { q.driving = false; });
    this.turnover(w.txt, by, w.label); return true;
  };
  Sim.prototype.turnover = function (txt, by, label) {
    var self = this; this.doneLabel = label || 'Turnover';
    if (!by) { var bd = 1e9; this.defs().forEach(function (q) { var dd = dist(q.x, q.y, self.ball.x, self.ball.y); if (dd < bd) { bd = dd; by = q; } }); }
    this.ev(txt, 'to'); this.st.to++;
    this.ball.fly = null; this.ball.h = by.i; this.ball.x = by.x; this.ball.y = by.y; this.ball.z = 0;
    this.finish('to', 0, false);
  };

  // ---------- passing ----------
  Sim.prototype.doubled = function (p) {
    var n = 0; this.defs().forEach(function (q) { if (q.stun <= 0 && pd(q, p) < 4) n++; }); return n >= 2;
  };
  Sim.prototype.passRisk = function (H, T) {
    var d = this.d, l = pd(H, T), pq = Math.min(1, pasQ(H)), risk = 0.003 + l / 2600 + Math.max(0, l - 24) / 330 * (1.3 - 0.6 * pq) + (99 - H.r.pas) / 99 * 0.016, self = this, thr = 1.3 - 0.6 * pq; // a good passer threads a lane a poor one cannot
    this.defs().forEach(function (q) {
      if (q.stun > 0.1) return;
      var near = pd(q, H) < 4;
      var sd = segDist(q.x, q.y, H.x, H.y, T.x, T.y, 0.22);
      if (sd < 2.6 && !near) { var m = (1 - sd / 2.6) * (0.07 + ((q.r.stl * 0.6 + q.r.diq * 0.4) - 62) / 40 * 0.05) * (1 + 0.22 * bg(q, 'int')) * (1 - 0.2 * Math.min(1.2, bg(H, 'vv'))); if (d.deny[T.slot] || d.gamble[q.slot] > self.t || d.sit[q.slot] > self.t) m *= 1.7; risk += m * thr; }
      if (near) risk += 0.005;
    });
    var GT = this.guardOf(T); if (GT && d.sit && d.sit[GT.slot] > this.t) risk += 0.05; // he read the pass coming and is waiting to jump it
    if (this.doubled(H)) risk += 0.04 * (1.5 - pq) * (1 - 0.5 * Math.min(1.2, bg(H, 'bail'))); // out of a double: the passer's skill decides if it gets out
    risk *= E.TO_K * (d.press === 'tight' ? 1.3 : 1) * (d.dblBy >= 0 && d.dbl && d.dbl.o === H.slot ? 1.4 : 1); // a pass out of a double team is a hard pass
    if (d.anySp) { if (this.jumper(T)) risk += E.JUMP; else if (this.denier(T)) risk += E.DENY; } // the coach's pointers: a man sitting on the pass, or fighting his man for the spot
    return clamp(risk, 0.005, 0.9);
  };
  Sim.prototype.pass = function (H, T) {
    this.commitWhy(H, 'pass', T);
    var o = this.o, self = this, risk = o.safe ? 0 : this.passRisk(H, T), jp = o.safe ? null : this.jumper(T), dn = o.safe || jp ? null : this.denier(T);
    H.driving = false; H.post = false; o.passes++;
    var l = pd(H, T);
    if (this.rand() < risk) {
      var by = null, bd = 1e9; this.defs().forEach(function (q) { var sd = segDist(q.x, q.y, H.x, H.y, T.x, T.y, 0.18); if (sd < bd) { bd = sd; by = q; } });
      if (jp && this.rand2() < 0.75) { by = jp.G; bd = 0; this.tag(25, by); this.ev(by.name + (jp.z.mem ? ' has seen this action and was sitting on that pass.' : ' was sitting on that pass, just as his coach pointed out.'), 'i'); jp.z.told = 2; } // the man the coach told to sit on it is the one who gets it
      var tip = !jp && !this.doubled(H) && this.rand() < E.TIP; // he only gets a hand on it: the ball pops loose and the offense chases it down
      if (tip && by && bd < 4.5) { this.ev(by.name + ' gets a hand on the pass, but ' + T.name + ' tracks it down.', 'i'); this.tag(7, by); o.lastPass = { from: H.slot, to: T.slot, t: this.t }; this.ball.h = -1; this.ball.fly = { type: 'pass', fx: H.x, fy: H.y, tx: T.x, ty: T.y, t0: this.t, dur: Math.max(0.5, l / 26 + 0.3), to: T.i }; o.think = 0.5; return true; }
      if (bd < 4.5 && (jp || this.rand() >= E.AWAY)) this.loseBall(by.name + ' picks off the pass from ' + H.name + '.' + this.note(by, 'int'), by, 'Steal', 0, 0, Math.max(0.18, pd(H, by) / 38)); // most bad passes are picked off; some sail past everyone
      else { var u = unit(H.x, H.y, T.x, T.y), ox = clamp(T.x + u.x * 12, -1, 51), oy = clamp(T.y + u.y * 12, -1, 95); this.loseBall(H.name + ' throws it out of bounds.', null, 'Out of bounds', ox, oy, (l + 12) / 38); }
      return false;
    }
    o.lastPass = { from: H.slot, to: T.slot, t: this.t };
    if (jp) { jp.G.stun = Math.max(jp.G.stun, E.GAMBLE); jp.G.reactUntil = this.t + 0.4; this.spotNote(jp.z, jp.G, 27, jp.G.name + ' jumps the pass to ' + T.name + ' and misses it. ' + T.name + ' has room.', T); } // he gambled on the pointer and lost: a step behind
    else if (dn) this.spotNote(dn.z, dn.G, 26, dn.G.name + ' fights ' + T.name + ' for the spot his coach pointed to. The catch is a tough one.', T);
    this.ball.h = -1; this.ball.fly = { type: 'pass', fx: H.x, fy: H.y, tx: T.x, ty: T.y, t0: this.t, dur: Math.max(0.16, l / 38 + Math.max(0, l - 24) / 70), to: T.i };
    return true;
  };
  Sim.prototype.catch3 = function (H, T) { var e = this.catchEV(H, T), hp = hoop(this.offTeam), h = w2h(this.offTeam, T.x, T.y), three = pd(T, hp) >= 23.75 || (Math.abs(h.hx) >= 22 && h.hy < 14.2); return three ? e : -5; }; // only a catch beyond the arc counts
  // shot tendencies (data.js: where each player really shoots from): a small pull toward his own habits, in points per shot
  function tend(p, type) {
    var r = p.r; if (r.t3 == null) return type === 'three' ? E.HAB3 : 0;
    return (type === 'three' ? E.HAB3 : type === 'mid' ? E.HABM : 0) + E.TEND * (type === 'three' ? r.t3 - 0.417 : type === 'rim' ? r.tr - 0.227 : type === 'mid' ? r.tm - 0.153 : (r.tr + r.tm) / 2 - 0.190); // centred on the pool's average player (151 players, Dec 1 2026), so only a lean away from the average shows
  }
  Sim.prototype.catchEV = function (H, T) {
    var l0 = pd(H, T), fl = l0 / 38 + Math.max(0, l0 - 24) / 70 + 0.42, close = Math.max(0, fl - 0.22) * 11.5, sw0 = clamp((30 - l0) / 10, 0, 1); /* the man guarding the passer needs a beat to leave him on a quick swing (E.CLOSE0 s, less on a long pass he sees coming): see cbG below */
    // a cutter is judged where the ball will meet him, not where he is now (the lead pass): his man comes along only if he is with him
    var mx = 0, my = 0, G = null, sp = Math.min(26, Math.sqrt(T.vx * T.vx + T.vy * T.vy)), left = dist(T.x, T.y, T.tx, T.ty), zone = this.d && this.d.style === 'zone';
    if (sp > 7 && left > 2 && !T.scrPending) { var u = unit(T.x, T.y, T.tx, T.ty); G = this.guardOf(T); if (G && !zone && (pd(G, T) > 5 || G.reactUntil > this.t || G.stun > 0.2)) G = null; var go = G ? Math.min(left, sp * fl) : left; mx = u.x * go; my = u.y * go; } // a man who has lost his defender is led all the way to his spot (in a zone the next defender is always waiting)
    if (mx || my) { var l1 = dist(H.x, H.y, T.x + mx, T.y + my); fl = l1 / 38 + Math.max(0, l1 - 24) / 70 + 0.42; close = Math.max(0, fl - 0.22) * 11.5; sw0 = clamp((30 - l1) / 10, 0, 1); } // the ball travels to where he will be
    T.x += mx; T.y += my; if (G) { G.x += mx * 0.85; G.y += my * 0.85; }
    var HG = this.d && this.d.style !== 'zone' ? this.guardOf(H) : null; if (HG && pd(HG, H) < 6) { this.cbG = HG; this.cbC = Math.max(0, close - E.CLOSE0 * 11.5 * sw0); }
    var was = T.dribbled; T.dribbled = false; var s = this.shotInfo(T, close), s0 = this.shotInfo(T); T.dribbled = was; this.cbG = null;
    T.x -= mx; T.y -= my; if (G) { G.x -= mx * 0.85; G.y -= my * 0.85; }
    this.cOpen = s0.open; this.cType = s0.type; // how open he is where the ball will meet him, as the passer sees it now (before the closeout): the read that leaves a drawn play
    if (s.type === 'rim' && this.d && this.d.help !== 'none') { var hpT = hoop(this.offTeam), G0 = this.guardOf(T), tag = 0; var tN = this.t; this.defs().forEach(function (q) { if (q !== G0 && q.stun <= 0.1 && pd(q, hpT) < 9) tag = E.TAG; else if (q === G0 && q.mode === 'drop' && q.modeUntil > tN && pd(q, hpT) < pd(T, hpT) + 1) tag = Math.max(tag, E.TAG * 0.8); }); /* the big in a drop is already waiting in front of his roller */ if (G0 && this.d.fam && (this.d.fam.k === 'pnr' || this.d.fam.k === 'cut')) tag = Math.max(tag, E.TAG * 0.9 * this.famQ(G0)); /* they have been beaten at the rim by this kind of action all night: the help is already loaded toward it */ return s.ev - tag + 0.5 * tend(T, 'rim'); } // a help defender sitting at the rim tags the roller or cutter: the read goes on to the next man
    return s.ev + 0.5 * tend(T, s.type);
  };
  // the kick-out: a driver in the paint who drew the help finds the open shooter if that look beats his own finish
  Sim.prototype.kickOut = function (H, ev) {
    if (this.sc < 2.2 || (H.kickAt != null && this.t >= H.kickAt && this.t - H.kickAt < 0.5)) return false; H.kickAt = this.t; // one look per moment, not a fresh one every frame
    var self = this, best = null, bv = ev + E.KICK;
    this.offs().forEach(function (T) { if (T === H) return; var w = w2h(self.offTeam, T.x, T.y); if (Math.sqrt(w.hx * w.hx + (w.hy - 5.25) * (w.hy - 5.25)) < 21) return; var L = self.passOpt(H, T, 0, false, 0.6); self.noteLook(H, L, bv); if (L.per > 0.15 || !L.seen) return; if (L.v > bv) { bv = L.v; best = T; } }); // only the men he sees, judged as well as he reads
    if (!best) return false;
    var o = this.o; o.opt = null; o.late = null; o.beats = null; o.gen = false; o.soc = best.slot; H.driving = false; H.lay = false; this.tag(6, best);
    this.ev(H.name + ' draws the help and kicks it out to ' + best.name + '.', 'play'); this.pass(H, best); o.think = 0.3; return true;
  };

  // ---------- driving ----------
  Sim.prototype.pBeat = function (H, G, post) {
    if (!G) return 0.95;
    if (G.stun > 0.2 || G.trailUntil > this.t || pd(G, H) > 7.5) return 0.92;
    var d = this.d, p, ovr = (!post && this.spotFor(G, H.x, H.y, 'deny', 6) ? E.OVERPLAY : 0) - (G.overT > this.t ? 0.1 : 0); // he is up on his man to take the spot away: easier to go by him
    if (post) p = 0.42 + ((H.r.ins + H.r.str * 0.5 + H.r.size * 4) - (G.r.rim + G.r.str * 0.5 + G.r.size * 4)) / 140 - (d.style === 'zone' ? 0.16 : 0) + 0.04 * bg(H, 'pph') - 0.04 * bg(G, 'pld') - E.FAM * 0.35 * this.famQ(G, 'post');
    else {
      p = 0.36 + clamp(((H.r.hnd * 0.6 + H.r.spd * 0.4) - (G.r.pd * 0.65 + G.r.spd * 0.35)) / 110, -0.17, 0.17) + clamp((H.r.str - G.r.str) / 500, -0.035, 0.04) * (H.r.str > G.r.str ? 1 - 0.7 * Math.min(1, bg(G, 'imm')) : 1);
      var bo = [0.035 * Math.max(0, bg(H, 'ank') - 0.7 * bg(G, 'abr')), 0.02 * bg(H, 'lit'), Math.abs(G.r.size - H.r.size) >= 0.8 ? 0.03 * bg(H, 'mis') : 0, this.t - (this.o.lastBallScreen || -9) < 3 ? 0.03 * bg(H, 'pnr') : 0];
      var bd = [0.04 * bg(G, 'sea'), this.aceOf === H.i ? 0.025 * bg(G, 'ace') : 0];
      p += bo[0] + bo[1] + bo[2] + bo[3] - stackCut(bo) - (bd[0] + bd[1] - stackCut(bd)); // the same rule as on shots: the best badge in full, the rest fading
      var pr = d.ppRule[H.slot] || d.pp[H.slot] || d.press;
      if (d.contest[G.slot] > this.t) p += 0.16; else if (d.deny[H.slot]) p += 0.26; else if (pr === 'tight') p += 0.18; else if (pr === 'sag') p -= 0.2;
      var hp = hoop(this.offTeam), u = unit(G.x, G.y, H.x, H.y);
      if (G.vx * u.x + G.vy * u.y > 8) p += 0.18; // closing out hard
      if (d.style === 'zone') p -= 0.08;
    }
    return clamp(p + ovr, 0.08, 0.9);
  };
  Sim.prototype.beaten = function (H) { // is the man guarding the ball out of the play
    var G = this.guardOf(H), hp = hoop(this.offTeam); if (!G) return true;
    return G.trailUntil > this.t || G.stun > 0.2 || ((G.x - H.x) * (hp.x - H.x) + (G.y - H.y) * (hp.y - H.y) < 0 && pd(G, H) > 2.2); // trailing, hung up on a screen, or on the wrong side of the ball
  };
  Sim.prototype.laneOpen = function (H) { // nobody standing between the ball and the basket (a shot blocker waiting at the rim does not close a lane, he contests)
    var hp = hoop(this.offTeam), dH = pd(H, hp), open = true;
    this.defs().forEach(function (q) { if (q.stun > 0.15) return; var dq = pd(q, hp); if (dq < dH - 1 && dq > 4.5 && segDist(q.x, q.y, H.x, H.y, hp.x, hp.y) < 3.6) open = false; });
    return open;
  };
  Sim.prototype.driveEV = function (H) {
    var o = this.o, d = this.d, hp = hoop(this.offTeam), dr = pd(H, hp);
    if (dr < 7.5) return -9;
    var G = this.guardOf(H), pb = this.pBeat(H, G, false), p0 = 0.575 + (H.r.ins - 75) * 0.006, hc = 0;
    this.defs().forEach(function (q) { if (q === G) return; if (pd(q, hp) < 8.5) hc = Math.max(hc, 0.55 * clamp(0.10 + (q.r.rim - 50) / 49 * 0.17, 0.03, 0.3)); });
    if (d.help === 'help' && d.style !== 'zone') hc = Math.max(hc, 0.11);
    var evb = clamp(p0 - hc - 0.04, 0.2, 0.9) * 2 * 0.88 + 0.12 * 2 * H.r.ft;
    var ev = pb * evb + (1 - pb) * 0.7 - 0.06 - 0.14 * o.drives;
    if (H.r.hnd < 66 && H.r.size >= 4) ev -= 0.15;
    return ev;
  };
  Sim.prototype.startDrive = function (p, tx, ty, post) {
    var o = this.o, G = this.guardOf(p), hp = hoop(this.offTeam);
    o.drives++;
    if (this.ball.h === p.i) this.commitWhy(p, post ? 'post' : 'drv');
    if (!post) for (var si = 0; si < 5; si++) { var S = this.op(si); if (S !== p && S.scrUntil > this.t && pd(S, p) < 6 && G) { this.applyScreen(G, S, p, p, this.d.style === 'zone'); G = this.guardOf(p); } }
    var ps = 0.006 + Math.max(0, (G ? G.r.stl - p.r.hnd : 0)) / 1400 + (this.doubled(p) ? 0.03 * (1 - 0.5 * Math.min(1, bg(p, 'shd'))) : 0);
    ps *= E.STRIP * E.TO_K * (this.d.press === 'tight' ? 1.6 : 1) * (1 - 0.3 * Math.min(1.2, bg(p, 'unp'))) * (1 + 0.4 * bg(G, 'glv')); if (G && (this.d.pp[p.slot] === 'tight' || this.d.press === 'tight')) ps *= 1 - 0.3 * Math.min(1, bg(p, 'shd'));
    p.stripAt = G && this.rand() < ps ? this.t + 0.35 + this.rand() * 0.45 : 0; p.stripBy = G ? G.i : -1;
    var beaten = this.rand() < this.pBeat(p, G, post), wall = null;
    if (beaten && !post && (this.d.help === 'help' || this.d.style === 'zone')) { // he beat his man, but the help is there: a second defender walls off the lane and he has to kick it out (the reason most drives end in a pass, not a layup)
      var self = this, hpW = hoop(this.offTeam), wc = 0;
      this.defs().forEach(function (q) { if (q === G || q.stun > 0.1 || self.d.leak[q.slot]) return; var sd = segDist(q.x, q.y, p.x, p.y, hpW.x, hpW.y), c = sd < 7 && pd(q, hpW) < pd(p, hpW) ? clamp(E.WALL + (q.r.diq - 70) * 0.006 + (q.r.size - p.r.size) * 0.03 + (q.r.str - p.r.str) * 0.002 + (self.d.style === 'zone' ? 0.08 : 0) + E.FAM * 0.4 * self.famQ(q, 'drive'), 0.08, 0.6) * (1 - sd / 9) : 0; if (c > wc) { wc = c; wall = q; } });
      if (wall && this.rand() < wc * (1 - 0.3 * bg(p, 'ank'))) { beaten = false; if (G) G.trailUntil = this.t + 0.5; this.tag(4, wall); if (!this.whistle && pd(wall, hpW) > 4.5 && this.rand() < E.CHARGE * clamp(1 + (p.r.spd - 75) / 40 + (wall.r.diq - 75) / 40 - (p.r.oiq - 75) / 60 + (p.r.str - 75) / 120, 0.3, 2.2)) this.whistle = { at: this.t + 0.4, k: 'charge', p: p.i, by: wall.i, label: 'Charge', txt: wall.name + ' slides over, plants his feet outside the circle and takes the charge from ' + p.name + '. Offensive foul.' }; } else wall = null; // a help defender who is set outside the restricted area draws the charge from a driver going too fast to stop
    }
    if (!this.whistle && this.rand() < E.TRAVEL * clamp(1 + (72 - p.r.hnd) / 22 + (this.doubled(p) || this.d.press === 'tight' ? 0.6 : 0) - (p.r.oiq - 75) / 80, 0.25, 3)) this.whistle = { at: this.t + 0.3 + this.rand() * 0.3, k: 'travel', p: p.i, by: -1, label: 'Travel', txt: post ? p.name + ' shuffles his pivot foot backing down. Traveling.' : p.name + ' gets his feet tangled starting the drive. Traveling.' };
    p.driving = true; p.floatTried = false; p.post = !!post; p.dribbled = true; p.drvEnd = this.t + 2.6; p.scrUntil = 0;
    if (beaten) { if (G && pd(G, p) < 7.5) { G.trailUntil = this.t + (post ? 0.3 : 0.7) + this.rand() * 0.25 + (post ? 0 : clamp((p.r.spd - G.r.spd) / 40, 0, 0.5) + 0.1 * bg(p, 'ank') + 0.08 * bg(p, 'lit') - 0.1 * bg(G, 'abr')); G.stun = Math.max(G.stun, 0.12); this.tag(3, p); if (post) this.badge(p, 'pph'); else if (!this.badge(p, 'ank')) this.badge(p, 'lit'); } p.tx = tx; p.ty = ty; p.sp = 0.92; }
    else {
      // the defender stays in front: the driver gets as deep as the defender lets him, then has to stop
      var minR = (post ? 6.5 : 9) + this.rand() * 2.5, dT = dist(tx, ty, hp.x, hp.y), dP = pd(p, hp), nx = tx, ny = ty;
      if (dT < minR) { if (dP <= minR + 0.5) { nx = p.x; ny = p.y; } else { var f = clamp((dP - minR) / ((dP - dT) || 1), 0, 1); nx = p.x + (tx - p.x) * f; ny = p.y + (ty - p.y) * f; } }
      p.tx = nx; p.ty = ny; p.sp = 0.62; if (G) { this.tag(4, G); if (!post) this.badge(G, 'sea'); else this.badge(G, 'pld'); }
    }
    return true;
  };

  // ---------- offense brain ----------
  Sim.prototype.spaceOthers = function (busy) {
    var off = this.offTeam, self = this, taken = [], H = this.holder();
    var act = busy.map(function (s) { var q = self.op(s); return w2h(off, q.tx, q.ty); });
    this.offs().forEach(function (q) {
      if (busy.indexOf(q.slot) >= 0 || q === H) return;
      var h = w2h(off, q.x, q.y), best = -1, bd = 1e9;
      SPOTS.forEach(function (sp, k) {
        if (taken.indexOf(k) >= 0) return;
        for (var a = 0; a < act.length; a++) if (dist(sp[0], sp[1], act[a].hx, act[a].hy) < 9) return;
        if (H) { var hh = w2h(off, H.x, H.y); if (dist(sp[0], sp[1], hh.hx, hh.hy) < 9) return; }
        var dd = dist(sp[0], sp[1], h.hx, h.hy); if (dd < bd) { bd = dd; best = k; }
      });
      if (best >= 0) { taken.push(best); var w = h2w(off, SPOTS[best][0], SPOTS[best][1]); q.tx = w.x; q.ty = w.y; q.sp = 0.7; q.scrUntil = 0; q.scrPending = false; }
    });
  };

  Sim.prototype.genPnr = function (a, b) {
    var off = this.offTeam, H = this.holder(), A = this.op(a), B = this.op(b), beats = [];
    if (H !== A) beats.push([{ k: 'pass', s: H.slot, to: a }]);
    var h = w2h(off, A.x, A.y); if (h.hy < 20) h = { hx: h.hx * 0.6, hy: 27 };
    var side = h.hx >= 0 ? -1 : 1; if (Math.abs(h.hx) < 5) side = this.rand() < 0.5 ? -1 : 1;
    var pre = [{ k: 'scr', s: b, x: h.hx + side * 3.5, y: h.hy - 1.5 }];
    if (dist(h.hx, h.hy, w2h(off, A.x, A.y).hx, w2h(off, A.x, A.y).hy) > 3) pre.push({ k: H === A ? 'drv' : 'mv', s: a, x: h.hx, y: h.hy, soft: 1 });
    beats.push(pre);
    var pop = B.r.three >= 74 && B.r.three > B.r.ins - 12;
    beats.push([{ k: 'drv', s: a, x: h.hx * 0.3 + side * 8, y: Math.max(13, h.hy - 13) },
      pop ? { k: 'mv', s: b, x: h.hx - side * 10, y: 27 } : { k: 'mv', s: b, x: -side * 1.5, y: 8 }]);
    return { beats: beats, busy: [a, b] };
  };

  // freelance mismatch hunting: feed the post when a big has a small man on him, call a screen to get a weak defender switched onto the
  // ball, or attack a weak defender one on one. Only what a coach would see from the bench, and only as often as the handler is smart.
  // a switching defense: the screener to call is the man whose defender is the weakest on the ball (null if nobody is worth it)
  Sim.prototype.huntScreener = function (H) {
    var d = this.d, gH = this.guardOf(H), self = this; if (!gH || !(d.style === 'switch' || d.cover === 'switch')) return null;
    var S = null, sv = gH.r.pd - 6; this.offs().forEach(function (q) { if (q === H) return; var G = self.guardOf(q); if (G && G.r.pd < sv) { sv = G.r.pd; S = q; } }); return S;
  };
  // freelance, a smart handler goes at the mismatch: calls the screen that switches the weak defender onto him, or takes the man in front of him.
  // (Feeding a big man with a small man on him is a passing option in decide, valued by postEV.)
  Sim.prototype.hunt = function (H) {
    var o = this.o, d = this.d, off = this.offTeam, hp = hoop(off), gH = this.guardOf(H), hh = w2h(off, H.x, H.y), side = hh.hx >= 0 ? 1 : -1;
    if (d.style === 'zone' || this.sc < 5 || !gH) return false;
    var S = H.r.ply >= 70 && pd(H, hp) > 18 ? this.huntScreener(H) : null;
    if (S) { var GS = this.guardOf(S), g = this.genPnr(H.slot, S.slot); o.beats = g.beats; o.gen = true; o.bi = 0; this.ev(H.name + ' calls ' + S.name + ' up to screen: he wants ' + GS.name + ' switched onto him.', 'play'); this.spaceOthers(g.busy); if (!this.startBeat(0)) { o.beats = null; o.think = 0.3; } return true; }
    if (H.r.hnd >= 74 && pd(H, hp) > 14 && this.pBeat(H, gH, false) >= 0.5) { // he has his man: take him
      o.beats = [[{ k: 'drv', s: H.slot, x: side * 3, y: 9 }]]; o.gen = true; o.bi = 0; this.ev(H.name + ' likes his matchup with ' + gH.name + ' and goes at him.', 'play'); this.spaceOthers([H.slot]); if (!this.startBeat(0)) { o.beats = null; o.think = 0.3; } return true;
    }
    return false;
  };
  // off the ball: a smart cutter reads his man. Denied or overplayed, he goes backdoor; his man turns his head to help, he cuts behind
  // him (non-shooters cut, shooters stay spaced for the kick-out). One cutter at a time, into an empty paint, then back out to a spot.
  Sim.prototype.offBall = function (H) {
    var o = this.o, d = this.d; if (o.phase !== 'run' || this.ball.fly || this.t < (o.obAt || 0)) return; o.obAt = this.t + 0.3;
    var self = this, hp = hoop(this.offTeam), off = this.offTeam, t = this.t, drawn = o.beats && !o.gen, busy = false, cands = [];
    if (this.findGap(H)) return;
    this.offs().forEach(function (q) { // cutters who are done head back out
      if (q === H) return;
      if (q.cutUntil && t > q.cutUntil) { q.cutUntil = 0; if (pd(q, hp) < 12 && (!o.movers || o.movers.indexOf(q) < 0)) { var bk = null, bd = 1e9; SPOTS.forEach(function (sp) { var w = h2w(off, sp[0], sp[1]), ok = true; self.offs().forEach(function (z) { if (z !== q && dist(z.tx, z.ty, w.x, w.y) < 9) ok = false; }); var dd = dist(q.x, q.y, w.x, w.y); if (ok && dd < bd) { bd = dd; bk = w; } }); if (bk) { q.tx = bk.x; q.ty = bk.y; q.sp = 0.8; q.path = null; } } }
      if (q.cutUntil > t || pd(q, hp) < 9 || q.driving) busy = true;
    });
    if (busy || this.sc < 3 || d.style === 'zone' || (H && H.post)) return;
    this.offs().forEach(function (q) {
      if (q === H || q.scrPending || q.scrUntil > t || (q.cutNext || 0) > t || dist(q.x, q.y, q.tx, q.ty) > 1.5 || pd(q, hp) < 15 || (o.movers && o.movers.indexOf(q) >= 0 && (o.beats || o.late))) return;
      var G = self.guardOf(q); if (!G || G.stun > 0.2 || G.reactUntil > t) return;
      var pr = d.ppRule[q.slot] || d.pp[q.slot] || d.press, bx = self.ball.x, by = self.ball.y, front = (G.x - q.x) * (bx - q.x) + (G.y - q.y) * (by - q.y) > 0;
      var deny = (d.deny[q.slot] || d.gamble[G.slot] > t || (!drawn && pr === 'tight' && q.r.three < 78)) && pd(G, q) < 4.5 && front; // a shooter pressed up stays a threat out there; in a drawn play only a real deny sends him
      var watch = !drawn && pd(G, q) > 8 && pd(G, hp) < pd(q, hp) - 6 && q.r.three < 76;
      if (deny || watch) cands.push([q, G, deny]);
    });
    if (!cands.length) return;
    var c = cands[Math.floor(this.rand() * cands.length)], Q = c[0], GQ = c[1];
    if (this.rand() > (0.12 + 0.45 * Math.min(1, iqQ(Q)) + (o.seenD ? 0.08 * Math.min(1, iqQ(Q)) : 0)) * (o.fr === 0 ? 0.5 : o.fr > 1 ? 1.25 : 1)) return; // seeing it and going takes IQ (and a defense he has seen before); the coach's leash holds him back or lets him go
    var qh = w2h(off, Q.x, Q.y), tw = h2w(off, qh.hx >= 0 ? 3 : -3, 6); Q.tx = tw.x; Q.ty = tw.y; Q.sp = 0.95; Q.path = null; Q.cutUntil = t + 1.8; Q.cutNext = t + 4;
    GQ.reactUntil = t + clamp((0.1 + (Q.r.oiq - GQ.r.diq) / 250 + (c[2] ? 0.15 : 0.05)) * (1 - E.FAM * 1.4 * this.famQ(GQ, 'cut')), 0.03, 0.45);
    if (H) H.scanAt = Math.min(H.scanAt || 0, t + 0.3);
    this.ev(Q.name + (c[2] ? ' goes backdoor on ' + GQ.name + '.' : ' cuts behind ' + GQ.name + ', who is watching the ball.'), 'play');
  };
  // IMPROVISING OFF THE BALL: a smart player reads where the defense is not and goes there. Against a zone he flashes into its
  // seams (the middle, an elbow, a short corner); against a man defense he relocates to the spot the help just left. Where he
  // goes is his kind of player: shooters find open threes, bigs and slashers the short corner and the dunker spot, passers and
  // mid-range scorers the elbows and the middle. How often he sees it is his IQ, the coach's leash and the Zone Buster trait.
  var GAPS = [['the middle', 0, 15, 'mid'], ['the left elbow', -7, 19, 'mid'], ['the right elbow', 7, 19, 'mid'], ['the left short corner', -13, 5, 'in'], ['the right short corner', 13, 5, 'in'], ['the dunker spot', -6, 3.5, 'in'], ['the dunker spot', 6, 3.5, 'in'],
    ['the left corner', -22.5, 6.5, '3'], ['the right corner', 22.5, 6.5, '3'], ['the left wing', -18.5, 22, '3'], ['the right wing', 18.5, 22, '3'], ['the top', 0, 27, '3']];
  Sim.prototype.findGap = function (H) {
    var o = this.o, d = this.d, t = this.t, off = this.offTeam, self = this, zone = d.style === 'zone'; if (!H || this.sc < 3.5 || H.post || o.forced) return false;
    var nb = o.beats && !o.gen ? o.beats[o.bi + 1] : null, best = null;
    var openMan = this.offs().some(function (q) { if (q === H) return false; var n = 99; self.defs().forEach(function (z) { n = Math.min(n, pd(z, q)); }); return n >= 7 && self.passRisk(H, q) <= 0.15 && self.catchEV(H, q) >= 1.25; }); if (openMan) return false; // the pass is already there: hold your spot, don't walk through the lane
    this.offs().forEach(function (q) {
      if (q === H || q.scrPending || q.scrUntil > t || (q.cutNext || 0) > t || (q.gapNext || 0) > t || q.driving || dist(q.x, q.y, q.tx, q.ty) > 1.5) return;
      if (o.beats && o.movers && o.movers.indexOf(q) >= 0) return; // he has a job in this step
      if (nb && nb.some(function (a) { return a.s === q.slot || a.to === q.slot; })) return; // and the next step needs him where the play put him
      var iq = Math.min(1, iqQ(q)), see = (0.03 + 0.16 * iq * iq + (zone ? 0.05 * bg(q, 'zon') : 0) + (o.seenD ? 0.03 * iq : 0)) * (o.fr === 0 ? 0.35 : o.fr > 1 ? 1.4 : 1) * (o.beats && !o.gen ? 0.6 : 1);
      q.gapNext = t + 0.9; if (self.rand() > see) return;
      var here = 99; self.defs().forEach(function (z) { here = Math.min(here, pd(z, q)); });
      if (here >= 6) return; // already open where he is: stay in the passer's sight line
      var r = q.r, fit = { '3': clamp((r.three - 70) / 22, 0, 1.2) + (r.t3 || 0.35), mid: clamp((r.mid - 70) / 22, 0, 1.1) * 0.7 + clamp((r.pas - 70) / 25, 0, 1) * (zone ? 0.6 : 0.3), 'in': clamp((r.ins - 70) / 22, 0, 1.1) * 0.6 + (r.size >= 3.5 ? 0.4 : 0) + (r.tr || 0.25) };
      GAPS.forEach(function (g) {
        if (!zone && g[3] === 'mid' && g[1] === 0) return; // the middle is a zone seam; against a man it is just traffic
        var w = h2w(off, g[1], g[2]), go = dist(q.x, q.y, w.x, w.y); if (go < 5 || go > 24) return;
        var nd = 99, crowd = false; self.defs().forEach(function (z) { nd = Math.min(nd, dist(z.x, z.y, w.x, w.y)); });
        self.offs().forEach(function (z) { if (z !== q && (dist(z.x, z.y, w.x, w.y) < 9 || dist(z.tx, z.ty, w.x, w.y) < 9)) crowd = true; });
        if (crowd || nd < 7 || nd < here + 3) return;
        var v = fit[g[3]] * clamp((nd - 5) / 7, 0, 1.2) - go * 0.012;
        if (v > 0.45 && (!best || v > best.v)) best = { q: q, g: g, w: w, v: v };
      });
    });
    if (!best) return false;
    var Q = best.q; Q.tx = best.w.x; Q.ty = best.w.y; Q.sp = 0.95; Q.path = null; Q.cutNext = t + 3.5; Q.gapNext = t + 3.5; if (best.g[3] === 'in') Q.cutUntil = t + 2;
    if (H) H.scanAt = Math.min(H.scanAt || 0, t + 0.3);
    this.ev(Q.name + (zone ? ' reads the zone and flashes to ' : best.g[3] === '3' ? ' sees the help leave and relocates to ' : ' finds the open spot at ') + best.g[0] + '.', 'play');
    return true;
  };
  Sim.prototype.styleAction = function () {
    var o = this.o, off = this.offTeam, H = this.holder(), self = this, offs = this.offs(), beats = [], busy = [H.slot];
    var hh = w2h(off, H.x, H.y), style = o.style, others = offs.filter(function (q) { return q !== H; });
    function bestBy(arr, f) { var b = arr[0]; arr.forEach(function (q) { if (f(q) > f(b)) b = q; }); return b; }
    if (o.drives >= 2 && style !== 'motion') { // nothing there: swing it out and start again
      var outs = others.filter(function (q) { return pd(q, hoop(off)) > 15 && self.passRisk(H, q) < 0.25; });
      if (outs.length) { var out = bestBy(outs, function (q) { return -self.passRisk(H, q) * 100 + q.r.ply * 0.05; }); o.drives = 0; o.beats = [[{ k: 'pass', s: H.slot, to: out.slot }]]; o.gen = true; o.bi = 0; this.spaceOthers([H.slot, out.slot]); if (!this.startBeat(0)) { o.beats = null; o.think = 0.3; o.fails++; } return; }
    }
    if (style === 'pnr') {
      var hd = o.focus != null ? this.op(o.focus) : (H.r.ply >= 68 ? H : bestBy(offs, function (q) { return q.r.ply; }));
      if (hd !== H && this.passRisk(H, hd) > 0.3) hd = H;
      var scr = bestBy(offs.filter(function (q) { return q !== hd; }), function (q) { return q.r.size * 20 + q.r.ins * 0.3 - pd(q, hd) * 0.4; });
      var hs = hd === H && this.rand() < 0.2 + 0.6 * Math.min(1, iqQ(H)) ? this.huntScreener(H) : null; if (hs) { scr = hs; this.ev(H.name + ' calls ' + hs.name + ' up to screen: he wants ' + this.guardOf(hs).name + ' switched onto him.', 'play'); } // against a switch, a smart handler picks the screener whose man he wants
      var g = this.genPnr(hd.slot, scr.slot); beats = g.beats; busy = g.busy.concat([H.slot]);
    } else if (style === 'iso') {
      var star = o.focus != null ? this.op(o.focus) : bestBy(offs, function (q) { return q.r.ins * 0.5 + q.r.ply * 0.5; });
      if (star !== H) { if (this.passRisk(H, star) < 0.3) beats.push([{ k: 'pass', s: H.slot, to: star.slot }]); else star = H; }
      var sh = w2h(off, star.x, star.y), side = sh.hx >= 0 ? 1 : -1;
      beats.push([{ k: 'drv', s: star.slot, x: side * 2.5, y: 8 }]); busy = [star.slot, H.slot];
    } else if (style === 'post') {
      var big = o.focus != null ? this.op(o.focus) : bestBy(offs, function (q) { return q.r.ins + q.r.size * 9; });
      var bside = hh.hx >= 0 ? 1 : -1;
      if (big === H) { if (pd(H, hoop(off)) > 13) beats.push([{ k: 'drv', s: H.slot, x: bside * 7.5, y: 9.5, soft: 1 }]); }
      else { beats.push([{ k: 'mv', s: big.slot, x: bside * 7.5, y: 9.5 }]); beats.push([{ k: 'pass', s: H.slot, to: big.slot }]); }
      beats.push([{ k: 'drv', s: big.slot, x: bside * 2.5, y: 6.5, post: 1 }]); busy = [big.slot, H.slot];
    } else if (style === 'dnk') {
      var drv = H;
      if (H.r.ply < 66 || o.drives > 1) { var alt = bestBy(others, function (q) { return q.r.ply - pd(q, hoop(off)) * 0.2; }); if (this.passRisk(H, alt) < 0.3) { beats.push([{ k: 'pass', s: H.slot, to: alt.slot }]); drv = alt; } }
      var dh = w2h(off, drv.x, drv.y);
      beats.push([{ k: 'drv', s: drv.slot, x: (dh.hx >= 0 ? 1 : -1) * 2.5, y: 9 }]); busy = [drv.slot, H.slot];
    } else { // motion
      if (this.rand() < (0.2 + 0.6 * Math.min(1, iqQ(H))) * (o.fr === 0 ? 0.5 : o.fr > 1 ? 1.25 : 1) && this.hunt(H)) return; // a smart handler runs at the mismatch first
      var pick = Math.floor(this.rand() * 4); if (pick === o.lastStyle) pick = (pick + 1) % 4; o.lastStyle = pick;
      if (pick === 3 && (H.r.hnd < 70 || o.drives > 1)) pick = 2;
      var near = others.slice().sort(function (a, b) { return pd(a, H) - pd(b, H); });
      var rec = null; for (var k = 0; k < near.length; k++) if (this.passRisk(H, near[k]) < 0.22 && pd(near[k], hoop(off)) > 14) { rec = near[k]; break; }
      if (pick === 0 && rec) { // pass and cut
        beats.push([{ k: 'pass', s: H.slot, to: rec.slot }, { k: 'mv', s: H.slot, x: hh.hx > 0 ? 2 : -2, y: 7 }]); busy = [H.slot, rec.slot];
      } else if (pick === 1) { // screen away for the best shooter
        var shooter = bestBy(others, function (q) { return q.r.three + pd(q, H) * 0.5; });
        var scr2 = bestBy(others.filter(function (q) { return q !== shooter; }), function (q) { return q.r.size * 10 - pd(q, shooter); });
        var s2 = w2h(off, shooter.x, shooter.y), wing = { x: (s2.hx >= 0 ? 1 : -1) * 17, y: 23.5 };
        if (dist(s2.hx, s2.hy, wing.x, wing.y) < 6) wing = { x: (s2.hx >= 0 ? 1 : -1) * 22.5, y: 7 };
        beats.push([{ k: 'scr', s: scr2.slot, x: (s2.hx + wing.x) / 2 + (s2.hx >= 0 ? -1.5 : 1.5), y: (s2.hy + wing.y) / 2 }]);
        beats.push([{ k: 'mv', s: shooter.slot, x: wing.x, y: wing.y }]); busy = [H.slot, shooter.slot, scr2.slot];
      } else if (pick === 3) { // attack off the dribble, then read
        beats.push([{ k: 'drv', s: H.slot, x: (hh.hx >= 0 ? 1 : -1) * 3, y: 10 }]); busy = [H.slot];
      } else if (rec) { // swing
        beats.push([{ k: 'pass', s: H.slot, to: rec.slot }]); busy = [H.slot, rec.slot];
      } else { beats.push([{ k: 'drv', s: H.slot, x: hh.hx * 0.3, y: 12 }]); }
    }
    if (!beats.length) beats.push([{ k: 'drv', s: H.slot, x: hh.hx * 0.3, y: 12 }]);
    o.beats = beats; o.gen = true; o.bi = 0;
    this.spaceOthers(busy);
    if (!this.startBeat(0)) { o.beats = null; o.think = 0.3; o.fails++; }
  };

  // ---------- reading the floor ----------
  // Reading the floor is three skills (data.js builds them from 2K27 Shot IQ, Pass IQ, Pass Vision and Pass Accuracy):
  //   IQ: how well he judges a look (matchups, the hot hand, the clock) and when he trusts the play or leaves it.
  //   Vision: who he notices and how often he looks again. A man to his side or behind him, or a skip away, takes vision to find.
  //   Passing: which passes he can complete, out of a double and through traffic, and knowing which ones he cannot.
  // Every option is valued in expected points (as in EPV models of the NBA): the look the receiver gets, less the risk of losing
  // the ball, plus the edge a smart passer sees (the mismatch, the hot hand), plus a judgment error that grows with low IQ and pressure.
  function sk(v) { return clamp((v - 60) / 36, 0, 1); }
  function iqQ(p) { return sk(p.r.oiq) + 0.06 * Math.min(1.2, bg(p, 'flg')); }
  function seeQ(p) { return sk(p.r.vis != null ? p.r.vis : p.r.pas) + 0.04 * Math.min(1.2, bg(p, 'vv')); }
  function pasQ(p) { return sk(p.r.pas) + 0.04 * Math.min(1.2, bg(p, 'vv')); }
  function readQ(p) { return iqQ(p) * 0.5 + seeQ(p) * 0.3 + pasQ(p) * 0.2; }
  function shotQ(p) { return sk(p.r.oiq); }
  Sim.prototype.pressure = function (H) { return this.doubled(H) ? 1 : this.sc < 4.5 ? 0.6 : 0; }; // a second defender on him or the clock running out
  Sim.prototype.sees = function (H, T) { // is T in his picture? Facing the rim or his drive, a man behind him or a skip away takes vision to find
    var hp = hoop(this.offTeam), fx = H.driving ? H.tx - H.x : hp.x - H.x, fy = H.driving ? H.ty - H.y : hp.y - H.y, tx = T.x - H.x, ty = T.y - H.y;
    var c = (fx * tx + fy * ty) / (Math.sqrt(fx * fx + fy * fy) * Math.sqrt(tx * tx + ty * ty) + 1e-6), q = Math.min(1, seeQ(H)), l = Math.sqrt(tx * tx + ty * ty);
    var pSee = c > 0.35 ? 1 : c > -0.35 ? 0.55 + 0.45 * q : 0.15 + 0.8 * q * q; // in front: always; to the side: most; behind him: the great passers
    if (l > 30) pSee *= 0.5 + 0.5 * q; // the skip pass
    if (this.doubled(H)) pSee *= 0.7 + 0.3 * q; // two men in his face: his eyes come down
    var G = this.guardOf(T); if (G && pd(G, T) > 8) pSee = Math.max(pSee, 0.3 + 0.6 * Math.min(1, iqQ(H))); // the help came from somewhere: a smart player knows where to look
    return pSee >= 1 || this.rand() < pSee;
  };
  Sim.prototype.readBonus = function (H, T) { // what a smart passer adds beyond "is he open": the matchup, the hot hand, the moment (seen in full by the best readers)
    var G = this.guardOf(T), v = 0;
    if (G) v += clamp(this.pBeat(T, G) - 0.36, -0.1, 0.17) * 0.35 + (T.r.size - G.r.size >= 1.5 ? 0.03 : 0); // his man cannot guard him
    v += Math.min(2, (this.hot && this.hot[T.i]) || 0) * 0.025; // feed the hot hand
    if (this.clutch) v += 0.04 * Math.min(1.2, bg(T, 'clu')) + (T.r.cmp - 75) * 0.001; // late and close: get it to the closer
    return v;
  };
  Sim.prototype.readNoise = function (q, press) { return (this.rand() - 0.5) * 2 * (0.03 + (1 - Math.min(1, q)) * 0.28) * (1 + 0.5 * (press || 0) * (1 - Math.min(1, q))); }; // how far off his judgment of a look can be; pressure hurts poor readers most
  // a post feed: a big with a smaller or weaker man on him near the block is worth more than his catch-and-shoot look
  Sim.prototype.postEV = function (T) {
    var hp = hoop(this.offTeam), dT = pd(T, hp); if (dT > 13 || dT < 3.5 || T.r.size < 3) return -9;
    var G = this.guardOf(T); if (!G || pd(G, T) > 6 || (this.d && this.d.style === 'zone')) return -9;
    return 0.74 + this.pBeat(T, G, true) * 0.55 + clamp(T.r.size - G.r.size, -1, 3) * 0.05 + (T.r.ins - 75) * 0.006 + 0.03 * bg(T, 'pph');
  };
  // the coach's shot call: lean toward the kind of shot asked for (try for 2 / try for 3), in points
  function selB(sel, type) { return sel === 'three' ? (type === 'three' ? 0.1 : -0.07) : sel === 'two' ? (type === 'three' ? -0.09 : type === 'rim' ? 0.08 : 0.04) : sel === 'paint' ? (type === 'rim' ? 0.08 : type === 'three' ? -0.09 : -0.03) : 0; }
  Sim.prototype.must2Now = function () { return this.o.must === 2 && this.sc > 0.8; };
  // one passing option, judged the way this passer judges it. tv is the truth (for the regret test), v is what he believes.
  Sim.prototype.passOpt = function (H, T, base, need3, nz) {
    var iq = Math.min(1, iqQ(H)), jq = Math.min(1, iq * 0.7 + seeQ(H) * 0.3), kq = Math.min(1, iq * 0.5 + pasQ(H) * 0.5), press = this.pressure(H);
    var risk = this.passRisk(H, T), per = risk * (0.55 + 0.45 * kq); // a poor reader or a poor passer thinks a covered lane is open
    var cv = need3 ? this.catch3(H, T) : this.catchEV(H, T), pv = need3 ? -9 : this.postEV(T), post = pv > cv; if (post) cv = pv;
    var sel = this.o && this.o.sel; if (!post && sel && sel !== 'bal') { var hT = w2h(this.offTeam, T.x, T.y), dT = pd(T, hoop(this.offTeam)), t3 = dT >= 23.75 || (Math.abs(hT.hx) >= 22 && hT.hy < 14.2); base += selB(sel, t3 ? 'three' : dT < 8 ? 'rim' : 'mid'); if (t3 && this.must2Now()) base -= 0.5; } // the shot the coach asked for, as in decide
    var rb = this.readBonus(H, T), tv = (1 - risk) * cv - risk + base + rb;
    return { T: T, risk: risk, per: per, cv: cv, post: post, open: post ? 1 : this.cOpen, typ: this.cType, tv: tv, v: (1 - per) * cv - per + base + rb * iq + this.readNoise(jq, press) * (nz == null ? 1 : nz), seen: this.sees(H, T) };
  };
  Sim.prototype.postLine = function (H, T) { var G = this.guardOf(T); return G && T.r.size - G.r.size >= 1 ? H.name + ' sees ' + G.name + ' on ' + T.name + ' and throws it into the post.' : null; };
  Sim.prototype.postNote = function (H, T) { var tx = this.postLine(H, T); this.o.postFeed = T.slot; if (tx) { this.tag(15, T); this.ev(tx, 'play'); } };
  Sim.prototype.postUp = function (H) { var o = this.o, ph = w2h(this.offTeam, H.x, H.y); o.beats = [[{ k: 'drv', s: H.slot, x: (ph.hx >= 0 ? 1 : -1) * 2.5, y: 6.5, post: 1 }]]; o.gen = true; o.bi = 0; if (!this.startBeat(0)) { o.beats = null; o.think = 0.3; } };
  Sim.prototype.noteLook = function (H, L, bar) { var o = this.o; if (!o) return; o.look = o.look || {}; o.look[L.T.slot] = { h: H.i, t: this.t, seen: L.seen, risk: L.risk, per: L.per, cv: L.cv, v: L.v, bar: bar }; };
  Sim.prototype.decide = function (onlyGood) {
    var o = this.o, H = this.holder(), self = this, force = this.sc <= 3.6;
    var thr = force ? -9 : (this.sc > 12.5 ? 1.24 : this.sc > 8.5 ? 1.07 : this.sc > 5.5 ? 0.99 : 0.88) + (this.sc > 5 ? (o.pace === 'quick' ? -0.13 : o.pace === 'patient' ? 0.08 : 0) : 0) - Math.min(0.3, 0.09 * o.drives + 0.06 * o.fails + 0.02 * Math.min(4, o.passes));
    var rq = readQ(H), sq = shotQ(H), hero = clamp((72 - H.r.oiq) * 0.004, 0, 0.08); // low IQ overrates his own shot
    var si0 = this.shotInfo(H), sel = o.sel, sb = selB(sel, si0.type), must2 = this.must2Now() && si0.type === 'three';
    if ((si0.type === 'mid' || si0.type === 'short') && H.dribbled && si0.d1 >= (this.sc > 6 ? 3.2 : 2.6)) sb += E.PULLUP + Math.max(0, (si0.type === 'mid' ? H.r.mid : (H.r.mid + H.r.ins) / 2) - 75) * 0.006; // shot makers take the pull-up the defense gives them: the habit of real scorers, not a pure points sum
    else if (si0.type === 'three' && H.dribbled && si0.d1 >= (this.sc > 6 ? 3.4 : 2.8)) sb += Math.max(0, H.r.three - 80) * 0.008 + 0.04 * bg(H, 'arc'); // and the great shooters pull up from three
    var need3 = this.need3Now();
    if (!need3) sb += tend(H, si0.type);
    var no = (need3 && si0.type !== 'three') || must2, best = { k: 'sh', ev: no ? -5 : si0.ev + sb + hero + this.readNoise(sq) }, truth = [{ k: 'sh', v: no ? -5 : si0.ev + sb }]; // the truth keeps his habits: tendencies are a style, not a misread
    this.offs().forEach(function (T) {
      if (T === H) return;
      var L = self.passOpt(H, T, -0.03 - 0.015 * o.passes - (force ? 0.12 : 0), need3); self.noteLook(H, L, thr);
      if (L.risk <= 0.2) truth.push({ k: 'pass', v: L.tv });
      if (L.per > 0.2 || !L.seen || L.cv < -1) return; // a catch that cannot be the shot we need (a two when only a three will do) is no option
      if (L.v > best.ev) best = { k: 'pass', T: T, ev: L.v, tv: L.tv, post: L.post };
    });
    var pv0 = need3 || this.sc < 3.5 ? -9 : this.postEV(H) - 0.14 * o.drives; // each try he has already had costs time and the defense is ready // he has a smaller man on him on the block: back him down
    if (pv0 > -9) { truth.push({ k: 'post', v: pv0 }); var pv = pv0 + hero * 0.5 + this.readNoise(sq); if (pv > best.ev) best = { k: 'post', ev: pv, tv: pv0 }; }
    if (need3 && best.k === 'sh' && si0.type !== 'three') { var hh3 = w2h(this.offTeam, H.x, H.y), a3 = Math.atan2(hh3.hy - 5.25, hh3.hx || 0.01); o.beats = [[{ k: 'drv', soft: 1, s: H.slot, x: clamp(Math.cos(a3) * 25, -23, 23), y: Math.max(4, 5.25 + Math.sin(a3) * 25) }]]; o.gen = true; o.bi = 0; if (!this.startBeat(0)) { o.beats = null; o.think = 0.2; } return true; } // nothing there: get out beyond the arc
    if ((this.sc > 2.6 || must2) && !need3) { var dv0 = this.driveEV(H), dv = dv0 + tend(H, 'rim') + (sel === 'paint' ? 0.09 : sel === 'two' ? 0.07 : sel === 'three' ? -0.05 : 0) + hero * 0.5 + this.readNoise(sq); var dvt = dv0 + tend(H, 'rim') + (sel === 'paint' ? 0.09 : sel === 'two' ? 0.07 : sel === 'three' ? -0.05 : 0); truth.push({ k: 'drv', v: dvt }); if (dv > best.ev) best = { k: 'drv', ev: dv, tv: dvt }; }
    if (best.ev >= thr) {
      if (this.st.reads) { var cvv = best.k === 'sh' ? truth[0].v : best.tv, tb = cvv; truth.forEach(function (x) { tb = Math.max(tb, x.v); }); this.st.reads.push([rq, sq, tb - cvv]); } // regret: the best look on the floor minus the one he chose
      if (best.k === 'sh') { if (!this.extraPass(H, si0)) this.shoot(H); }
      else if (best.k === 'pass') { if (best.post) this.postNote(H, best.T); this.pass(H, best.T); o.think = 0.3; }
      else if (best.k === 'post') this.postUp(H);
      else {
        var h = w2h(this.offTeam, H.x, H.y), w = h2w(this.offTeam, clamp(h.hx * 0.15, -3, 3), 7);
        o.beats = [[{ k: 'drv', s: H.slot, x: clamp(h.hx * 0.15, -3, 3), y: 7 }]]; o.gen = true; o.bi = 0;
        if (!this.startBeat(0)) { o.beats = null; o.think = 0.3; }
      }
      return true;
    }
    if (onlyGood) return false;
    this.styleAction();
    return true;
  };

  // ---------- reads during a play ----------
  // A drawn play is the plan, not a blind script. At each drawn pass the passer weighs the man you drew against everyone he sees, and
  // between passes he looks again on his vision's timer. A clearly better look (by how well he judges) makes him leave the play.
  // Low IQ cuts both ways: he trusts the play too much, misjudges looks, and now and then forgets it and shoots.
  Sim.prototype.spotName = function (T) {
    var hp = hoop(this.offTeam), d = pd(T, hp), w = w2h(this.offTeam, T.x, T.y);
    return d < 6.5 ? 'under the rim' : Math.abs(w.hx) >= 20 && w.hy < 14.5 ? 'in the corner' : d >= 23.5 ? (Math.abs(w.hx) > 12 ? 'on the wing' : 'up top') : d < 13 ? 'in the paint' : 'at the elbow';
  };
  /* the extra pass: he has a shot, but a teammate a quick swing away is clearly more open. Where that man stands, how open he is
     and whether the pass is clean decide it (not who the passer is): only a man he can see counts, and the lane must be safe.
     The catch counts the quick-swing closeout (catchEV): the man guarding the passer needs a beat to leave him. One extra pass
     at a time (xpT), so the ball does not ping-pong. A man a swing away (16 ft) is always in his picture; farther needs vision. */
  Sim.prototype.extraPass = function (H, si) {
    if (this.sc <= 3 || si.d1 >= 4.5 || si.type === 'rim' || this.need3Now() || this.must2Now() || this.o.fr === 0 || this.t - (this.o.xpT || -9) < 1.5) return false;
    var self = this, best = null, bv = si.ev + E.XPASS;
    this.offs().forEach(function (T) {
      if (T === H || (pd(H, T) > 16 && !self.sees(H, T))) return; var r = self.passRisk(H, T); if (r > 0.1) return;
      var cv = self.catchEV(H, T), op = self.cOpen, ty = self.cType; if (op < (ty === 'three' ? openNeed(T, ty) : 0.8)) return;
      var v = (1 - r) * cv - r; if (v > bv) { bv = v; best = T; }
    });
    if (!best) return false;
    this.o.xpT = this.t; if (this.st.xp != null) this.st.xp++;
    return this.audible(H, best, H.name + ' passes up a good look for a better one: ' + best.name + ' ' + this.spotName(best) + '.');
  };
  Sim.prototype.audible = function (H, T, txt, post) { // he leaves the play for the better look (into the post: one line, and the big man goes to work)
    var o = this.o, pl = post && this.postLine(H, T); if (pl) txt = pl; if (o.tr && !o.gen && !o.tr.done) o.tr.done = true; o.trT = -9; // off script: the shot he finds is not the one the play was drawn to get
    o.opt = null; o.late = null; o.beats = null; o.gen = false; o.defer = null; o.endSh = -1; o.ho = null; o.caught = -1; o.soc = T.slot; o.free = true; o.audT = this.t; o.audTo = T.slot;
    this.offs().forEach(function (q) { q.driving = false; }); H.lay = false; this.tag(pl ? 15 : 17, T); this.ev(txt, 'play'); this.pass(H, T); if (post) o.postFeed = T.slot; o.think = 0.3; return true;
  };
  // how tightly he holds to the drawn play: the coach's leash, and what he remembers about this play against this defense
  // (it got stopped before: a smart player is quicker to leave it; it worked: he trusts it)
  Sim.prototype.leash = function (iq) { var o = this.o; return (o.fr === 0 ? 0.2 : o.fr > 1 ? -0.08 : 0) + 0.12 * iq * (o.mem || 0); };
  Sim.prototype.need3Now = function () { var o = this.o; return !!((o.must === 3 || (o.need3 && this.score[this.defTeam] - this.score[this.offTeam] >= 3)) && this.sc > 0.8); }; // the coach said a three, or down three late
  Sim.prototype.drawnRead = function (H, T) { // the drawn pass: is the man you drew still the right man?
    var o = this.o; if (o.gen || this.sc < 2) return null;
    var self = this, base = -0.03 - 0.015 * o.passes, iq = Math.min(1, iqQ(H)), n3 = this.need3Now(), D = this.passOpt(H, T, base + E.PLAYB, n3, 0.6); this.noteLook(H, D, 0);
    var rest = (o.beats || []).slice(o.bi + 1), fin = !rest.length || (rest.length === 1 && rest[0].every(function (a) { return a.s === T.slot && (a.k === 'lay' || a.k === 'sh'); }));
    var dv = fin ? D.v : Math.max(D.v, E.CONT); // a pass that starts the next action is worth what the play is worth, not just his catch
    var covered = D.per > 0.28, bv = covered ? 0.9 : dv + 0.15 - 0.08 * iq + this.leash(iq), best = null; // he trusts the call unless something is clearly better; a smart player needs less
    this.offs().forEach(function (U) { if (U === H || U === T) return; var L = self.passOpt(H, U, base, n3, 0.6); self.noteLook(H, L, bv); if (!L.seen || L.per > 0.2 || L.v < 0.8 || L.open < openNeed(U, L.typ)) return; if (L.v > bv) { bv = L.v; best = L; } });
    if (!best) return null;
    return this.audible(H, best.T, covered ? H.name + ' sees ' + T.name + ' is covered and finds ' + best.T.name + ' ' + this.spotName(best.T) + ' instead.' : H.name + ' reads it: ' + best.T.name + ' is the better look ' + this.spotName(best.T) + '.', best.post);
  };
  // leaving a drawn play for a man takes a good look, not just a good shooter: how open he must be falls with how well he makes that shot
  // (a great shooter needs a step, a poor one needs to be all alone; on the openness scale, judged where the ball meets him: Curry from three 0.78, an average shooter 0.89, Adebayo from deep 0.99)
  function openNeed(T, typ) { var r = T.r, k = typ === 'rim' ? r.ins : r.three; if (typ !== 'three') return -1; return E.OGATE ? clamp(E.OGATE - (k - 75) * E.OSLOPE, E.OFLOOR, 0.99) : -1; } // jumpers judged by his shooting (mid-range ratings run lower on the same shooter)
  /* the swing: in the middle of a play or between its steps, a teammate a pass away is wide open and his catch is a good shot
     (E.SWING) better than what the holder has himself. Where he is, how open and how clean the lane is decide it, not the passer's
     ratings: a man within 16 ft is always seen, one farther away (up to E.SWD) takes vision. The coach's leash still counts:
     "stick to it" turns it off, "freedom" lowers the bar a little. */
  Sim.prototype.swing = function (H) {
    var o = this.o; if (this.sc <= 3 || o.fr === 0 || o.ho || this.t - (o.xpT || -9) < 1.5) return null;
    var self = this, own = H.driving ? -9 : this.shotInfo(H).ev, best = null, bv = Math.max(E.SWING - (o.fr > 1 ? 0.08 : 0), own + E.XPASS), n3 = this.need3Now(), m2 = this.must2Now();
    this.offs().forEach(function (T) {
      var l = pd(H, T); if (T === H || l > E.SWD || (o.late && T.slot === o.late.to) || (l > 16 && !self.sees(H, T))) return; var r = self.passRisk(H, T); if (r > 0.08) return;
      var cv = self.catchEV(H, T), op = self.cOpen, ty = self.cType; if ((n3 && ty !== 'three') || (m2 && ty === 'three') || op < Math.max(0.8, ty === 'three' ? openNeed(T, ty) : 0)) return;
      var v = (1 - r) * cv - r; if (v > bv) { bv = v; best = T; }
    });
    return best;
  };
  Sim.prototype.scan = function (H) { // a look around in the middle of a play
    var o = this.o, self = this, iq = Math.min(1, iqQ(H)), dbl = this.doubled(H), base = -0.03 - 0.015 * o.passes, n3 = this.need3Now();
    var bar = E.BREAK - 0.18 * iq + (o.gen ? -0.05 : E.STICK * 2 * (1 - iq) + this.leash(iq)) - (dbl ? 0.12 : 0), best = null, bv = bar; // your drawn play gets the benefit of the doubt (the less he reads, the more he sticks to it): only a clearly better look pulls him off it
    var sw = this.swing(H); if (sw) { o.xpT = this.t; if (this.st.sw != null) this.st.sw++; return this.audible(H, sw, H.name + ' swings it to ' + sw.name + ', wide open ' + this.spotName(sw) + '.'); }
    this.offs().forEach(function (T) { if (T === H) return; var L = self.passOpt(H, T, base, n3, 0.6); self.noteLook(H, L, bar); if (!L.seen || L.per > 0.2) return; if (!o.gen && L.open < openNeed(T, L.typ)) return; if (L.v > bv) { bv = L.v; best = L; } });
    if (best && o.late && best.T.slot === o.late.to) best = null; // that pass is already the play
    if (best) return this.audible(H, best.T, (dbl ? H.name + ' gets out of the double to ' : H.name + ' spots ') + best.T.name + ' ' + this.spotName(best.T) + '.', best.post);
    if (!o.gen && !H.driving && !n3 && H.r.oiq < 72 && !o.late) { // a poor reader forgets the play and shoots
      var si = this.shotInfo(H); if (si.d1 >= 2.5 && si.ev + (72 - H.r.oiq) * 0.012 + this.readNoise(shotQ(H)) >= 1.1 && this.rand() < 0.3 * (o.fr === 0 ? 0.3 : o.fr > 1 ? 1.6 : 1)) {
        if (o.tr && !o.tr.why && !o.tr.done) { o.tr.why = H.name + ' forgot the play and shot'; o.tr.at = o.bi + 1; }
        o.beats = null; o.opt = null; o.endSh = -1; o.free = true; this.offs().forEach(function (q) { q.driving = false; }); this.ev(H.name + ' forgets the play and lets it fly.', 'i'); this.shoot(H); return true;
      }
    }
    return false;
  };
  // an open man nobody hits: say why, from the same numbers the passer used (at most two a possession)
  Sim.prototype.watchOpen = function (H) { // keep track of who has been open, and since when
    var o = this.o; if (o.phase === 'adv' || this.t < (o.watchAt || 0)) return; o.watchAt = this.t + 0.15;
    if (o.wH !== H.i) { o.wH = H.i; o.openT = {}; }
    var self = this, hp = hoop(this.offTeam);
    this.offs().forEach(function (T) {
      if (T === H) return;
      var nd = 99; self.defs().forEach(function (q) { nd = Math.min(nd, pd(q, T)); });
      var dT = pd(T, hp), w = w2h(self.offTeam, T.x, T.y), three = dT >= 23.75 || (Math.abs(w.hx) >= 22 && w.hy < 14.2);
      if (nd < 5 || !(three || dT < 6 || (dT < 19 && T.r.mid >= 80)) || T.driving) o.openT[T.slot] = null; else if (!o.openT[T.slot]) o.openT[T.slot] = { t: self.t, three: three }; // open: nobody within 5 feet, at a spot he scores from
    });
  };
  // he commits (a shot, a pass, a drive) with a man open for a while: say why he passed him up, from the numbers he used (at most two a possession)
  Sim.prototype.commitWhy = function (H, kind, T2) {
    var o = this.o; if (!o || !H || !o.openT || o.wH !== H.i || (o.whyN || 0) >= 3 || this.sc < 1.5 || o.phase === 'adv') return;
    var self = this, pick = null; o.told = o.told || {};
    this.offs().forEach(function (T) { var s0 = o.openT[T.slot]; if (T === H || T === T2 || o.told[T.slot] || !s0 || self.t - s0.t < 0.45) return; if (!pick || s0.t < o.openT[pick.slot].t) pick = T; });
    if (!pick) return;
    o.told[pick.slot] = 1; var why = this.whyNot(H, pick, o.openT[pick.slot].three, kind, T2, this.t - o.openT[pick.slot].t); if (!why) return;
    o.whyN = (o.whyN || 0) + 1; if (why[0]) this.tag(why[0], pick); this.ev(why[1], 'why'); this.st.why = this.st.why || {}; this.st.why[why[2]] = (this.st.why[why[2]] || 0) + 1;
  };
  Sim.prototype.whyNot = function (H, T, three, kind, T2, openFor) {
    var o = this.o, L = o.look && o.look[T.slot]; if (L && (L.h !== H.i || this.t - L.t > 1.2)) L = null;
    var cv = L ? L.cv : this.catchEV(H, T), sp = this.spotName(T), hn = H.name, tn = T.name;
    if (three && T.r.three < 72 && cv < 1.05) return this.doubled(H) || H.driving ? [12, 'They leave ' + tn + ' alone ' + sp + ': he is not a shooter.', 'poor shooter'] : null; // worth saying only when the help came and he was the man left
    if (cv < 1.0) return null; // not a look worth a pass: nothing to explain
    var G0 = this.guardOf(H), hp0 = hoop(this.offTeam), fx = H.driving ? H.tx - H.x : hp0.x - H.x, fy = H.driving ? H.ty - H.y : hp0.y - H.y, tx = T.x - H.x, ty = T.y - H.y;
    var facing = (fx * tx + fy * ty) / (Math.sqrt(fx * fx + fy * fy) * Math.sqrt(tx * tx + ty * ty) + 1e-6), far = Math.sqrt(tx * tx + ty * ty);
    if (openFor != null && openFor < 0.9 && (kind === 'sh' || kind === 'drv')) return [21, tn + ' comes open ' + sp + ' just as ' + hn + ' commits. A beat too late.', 'too late']; // the window opened after he had already decided
    if (!L || !L.seen) { // why he never saw him: the reason a coach would name
      if (G0 && pd(G0, H) < 4 && G0.r.hgt - H.r.hgt >= 5) return [23, hn + ' cannot see over ' + G0.name + ' to find ' + tn + ' ' + sp + '.', 'not seen'];
      if (this.doubled(H)) return [9, hn + '\u2019s eyes are on the trap. He never finds ' + tn + ' ' + sp + '.', 'not seen'];
      if (H.r.oiq < 72 && (kind === 'sh' || kind === 'drv')) return [22, hn + ' has tunnel vision: he is going to score and never looks at ' + tn + ' ' + sp + '.', 'not seen'];
      if (facing < -0.35) return [9, tn + ' is open behind ' + hn + ' ' + sp + ', and he never turns to look.', 'not seen'];
      if (far > 30) return [9, tn + ' is a skip pass away ' + sp + ', and ' + hn + ' never looks that far.', 'not seen'];
      return [9, hn + ' never sees ' + tn + ' open ' + sp + '.', 'not seen'];
    }
    if (L.per > 0.2 || L.risk > 0.2) {
      var lane = null, bd = 2.6; this.defs().forEach(function (q) { if (q.stun > 0.1 || pd(q, H) < 4) return; var sd = segDist(q.x, q.y, H.x, H.y, T.x, T.y, 0.22); if (sd < bd) { bd = sd; lane = q; } });
      if (this.doubled(H)) return [10, hn + ' is trapped and cannot get it out to ' + tn + ' ' + sp + (pasQ(H) < 0.5 ? ': not enough of a passer.' : '.'), 'cannot pass'];
      if (lane && pasQ(H) >= 0.5) return [11, tn + ' is open ' + sp + ', but ' + lane.name + ' is sitting in the passing lane.', 'lane closed'];
      return [10, hn + ' cannot make that pass to ' + tn + ' ' + sp + (pasQ(H) < 0.5 ? ': not enough of a passer.' : '.'), 'cannot pass'];
    }
    if (!o.gen && o.beats && L.v < L.bar) return [13, hn + ' sees ' + tn + ' ' + sp + ' but stays with the play.', 'stayed on play'];
    return [0, hn + ' sees ' + tn + ' ' + sp + (kind === 'sh' ? ' but takes his own shot.' : kind === 'drv' ? ' but goes to the rim himself.' : kind === 'post' ? ' but posts up himself.' : T2 ? ' but goes to ' + T2.name + ' instead.' : ' but likes another look better.'), 'better look'];
  };

  // c: a list of waypoints in half-court coords ([[x,y],...]) or one curve control point ([x,y]); nothing means straight
  Sim.prototype.setPath = function (p, c) {
    p.path = null; if (!c || !c.length) return;
    var off = this.offTeam, pts = [], x0 = p.x, y0 = p.y, k;
    if (typeof c[0] === 'number') {
      var cw = h2w(off, c[0], c[1]);
      [0.2, 0.4, 0.6, 0.8].forEach(function (u) { var a = (1 - u) * (1 - u), b = 2 * u * (1 - u), d2 = u * u; pts.push([a * x0 + b * cw.x + d2 * p.tx, a * y0 + b * cw.y + d2 * p.ty]); });
    } else {
      var raw = [[x0, y0]]; c.forEach(function (q) { var w = h2w(off, q[0], q[1]); raw.push([w.x, w.y]); }); raw.push([p.tx, p.ty]);
      for (k = 0; k < raw.length - 1; k++) { // Catmull-Rom through the drawn points so the run is as smooth as the line
        var p0 = raw[Math.max(0, k - 1)], p1 = raw[k], p2 = raw[k + 1], p3 = raw[Math.min(raw.length - 1, k + 2)];
        [0.34, 0.67, 1].forEach(function (u) { if (k === raw.length - 2 && u === 1) return; var u2 = u * u, u3 = u2 * u;
          pts.push([0.5 * (2 * p1[0] + (p2[0] - p0[0]) * u + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * u2 + (3 * p1[0] - p0[0] - 3 * p2[0] + p3[0]) * u3),
                    0.5 * (2 * p1[1] + (p2[1] - p0[1]) * u + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * u2 + (3 * p1[1] - p0[1] - 3 * p2[1] + p3[1]) * u3)]); });
      }
    }
    var len = 0, lx = x0, ly = y0; pts.forEach(function (q) { q[0] = clamp(q[0], 1.5, 48.5); q[1] = clamp(q[1], 1.5, 92.5); len += dist(lx, ly, q[0], q[1]); lx = q[0]; ly = q[1]; });
    p.path = { pts: pts, ex: p.tx, ey: p.ty, len: len + dist(lx, ly, p.tx, p.ty) };
  };
  // ordered reads attached to a step: take the first one that is really open. Returns true when one was taken.
  Sim.prototype.tryOptions = function () {
    var o = this.o, H = this.holder(), op = o.opt, hp = hoop(this.offTeam), k;
    if (!H) return false;
    for (k = 0; k < op.list.length; k++) {
      var q = op.list[k];
      if (q.k === 'pass') { var T = this.op(q.to), L0 = T && T !== H ? this.passOpt(H, T, 0, false, 0.6) : null; if (L0) this.noteLook(H, L0, 0.9); if (L0 && L0.per < 0.2 && L0.v >= 0.9) { /* a drawn option: the coach told him to look there */ o.opt = null; o.beats = null; o.gen = false; o.soc = T.slot; this.tag(6, T); this.ev(H.name + ' finds ' + T.name + ', who is open.', 'play'); this.pass(H, T); o.think = 0.3; return true; } }
      else if (q.k === 'sh') { if (this.shotInfo(H).ev + this.readNoise(shotQ(H)) * 0.6 >= 0.88) { o.opt = null; this.shoot(H); return true; } }
      else if (q.k === 'lay' || q.k === 'drv') {
        if (pd(H, hp) < 6.8) { var e0 = this.shotInfo(H).ev; if (this.kickOut(H, e0)) return true; if (e0 >= 0.8) { o.opt = null; this.shoot(H); return true; } }
        else if (this.driveEV(H) >= (this.beaten(H) && this.laneOpen(H) ? 0.6 : 0.92)) { o.opt = null; var hh = w2h(this.offTeam, H.x, H.y); o.beats = [[{ k: 'lay', s: H.slot, x: clamp(hh.hx * 0.15, -3, 3), y: 6.5 }]]; o.gen = true; o.bi = 0; if (!this.startBeat(0)) { o.beats = null; o.think = 0.3; } return true; }
      }
    }
    return false;
  };
  Sim.prototype.doDrive = function (a, p) { // a drive or layup action, started now
    var o = this.o, w = h2w(this.offTeam, a.x, a.y);
    if (a.soft) { p.tx = w.x; p.ty = w.y; p.sp = 0.7; p.dribbled = true; }
    else { if (!this.startDrive(p, w.x, w.y, a.post)) return false; if ((a.w || a.c) && p.tx === w.x && p.ty === w.y) this.setPath(p, a.w || a.c); }
    p.lay = a.k === 'lay'; if (o.movers.indexOf(p) < 0) o.movers.push(p);
    return true;
  };
  Sim.prototype.startBeat = function (i) {
    var o = this.o, off = this.offTeam, movers = [], k, a, p, w, H;
    var ord = { pass: 0, ho: 0.5, drv: 1, lay: 1, sh: 2, opt: 2.5, scr: 3, mv: 4 }, b = o.beats[i].slice().sort(function (x, y) { return ord[x.k] - ord[y.k]; });
    var recv = -1, chain = false, mvK = {}, expl = {}; o.movers = movers; o.defer = null; o.endSh = -1; o.opt = null; o.late = null; o.caught = -1;
    for (k = 0; k < b.length; k++) { if (b[k].k === 'mv' || b[k].k === 'scr' || b[k].k === 'drv' || b[k].k === 'lay') mvK[b[k].s] = b[k].k; if (b[k].k === 'drv' || b[k].k === 'lay' || b[k].k === 'sh') expl[b[k].s] = 1; }
    for (k = 0; k < b.length; k++) { if (b[k].k === 'pass' || b[k].k === 'ho') recv = b[k].to; if (b[k].k === 'pass' || b[k].k === 'ho' || b[k].k === 'drv' || b[k].k === 'lay') chain = true; }
    for (k = 0; k < b.length; k++) {
      a = b[k]; p = this.op(a.s); H = this.holder();
      if (a.k === 'pass') {
        if (H !== p) { o.why = p.name + ' does not have the ball'; return false; }
        var T = this.op(a.to); if (!T || T === p) return false;
        if (!expl[a.to] && !o.gen) o.caught = a.to; // nothing drawn for him after the catch: he reads it himself
        // a pass to a cutter is led to his spot, and a driver passes at the end of his drive
        if (mvK[a.to] === 'mv' || mvK[a.to] === 'scr' || mvK[a.s] === 'drv' || mvK[a.s] === 'lay') { o.late = { s: a.s, to: a.to, t: 0, then: [] }; continue; }
        if (this.drawnRead(H, T)) return true; // a better man than the one drawn
        if (this.passRisk(H, T) > (o.gen ? 0.22 : 0.3 - 0.035 * o.read + (o.fresh ? 0.05 : 0) - (o.jumped === 'pass' ? 0.1 : 0) + (o.fooled ? 0.04 : 0))) { o.why = 'the pass to ' + T.name + ' is covered'; this.tag(7, this.guardOf(T)); return false; }
        if (!this.pass(H, T)) return true; // turnover ends it
      } else if (a.k === 'ho') {
        if (H !== p) { o.why = p.name + ' does not have the ball'; return false; }
        var R = this.op(a.to); if (!R || R === p) return false; if (!expl[a.to] && !o.gen) o.caught = a.to;
        R.tx = p.x; R.ty = p.y; R.sp = 0.9; R.scrUntil = 0; R.scrPending = false; this.setPath(R, a.w || a.c);
        p.tx = p.x; p.ty = p.y; o.ho = { g: p, r: R, then: [] };
      } else if (a.k === 'drv' || a.k === 'lay') {
        if (a.s === recv && !(o.late && o.late.s === a.s)) o.defer = a; // he gets the ball in this same step, then goes
        else if (H !== p) { o.why = p.name + ' does not have the ball'; return false; }
        else if (!this.doDrive(a, p)) return true;
      } else if (a.k === 'sh') {
        if (chain) o.endSh = a.s; // shot comes at the end of the step's action
        else { if (H !== p) { o.why = p.name + ' does not have the ball'; return false; } if (!o.gen && this.sc > 4.5 && this.shotInfo(p).ev < 0.45) { o.why = p.name + ' has no shot'; return false; } this.shoot(p); return true; }
      } else if (a.k === 'opt') {
        o.opt = { list: a.list || [], t: 0 };
      } else if (a.k === 'mv' || a.k === 'scr') {
        if (o.late && o.late.s === a.s) { o.late.then.push(a); continue; } // the passer moves once the ball is gone
        if (o.ho && o.ho.g === p) { o.ho.then.push(a); continue; } // the man handing off moves once the ball is gone
        w = h2w(off, a.x, a.y); p.tx = clamp(w.x, 1.5, 48.5); p.ty = clamp(w.y, 1.5, 92.5); p.sp = a.k === 'mv' ? 0.92 : 0.85; p.scrUntil = 0; p.scrPending = a.k === 'scr'; this.setPath(p, a.w || a.c);
        if (a.k === 'mv' && p !== H && dist(p.x, p.y, p.tx, p.ty) > 8) {
          var cg = this.guardOf(p), toRim = pd(p, hoop(off)) - dist(p.tx, p.ty, hoop(off).x, hoop(off).y) > 5;
          if (cg && pd(cg, p) < 8) { var pr0 = this.d.ppRule[p.slot] || this.d.pp[p.slot] || this.d.press, dz = this.spotFor(cg, p.tx, p.ty, 'deny', 6), late = dz ? -0.2 : 0.1 + (this.o.fooled ? 0.1 : 0) - (this.o.jumped === 'screen' && !this.o.gen ? 0.14 : 0) + (this.o.fresh && !this.o.gen ? 0.12 : 0) - 0.05 * (this.o.gen ? 0 : this.o.read) + (p.r.oiq - cg.r.diq) / 250 + (toRim && (this.d.deny[p.slot] || pr0 === 'tight') ? 0.22 : 0) - (pr0 === 'sag' && toRim ? 0.1 : 0); var kw = this.d.knows && !this.o.gen ? this.d.knows[cg.slot] : 0; if (kw === 1) { late = -0.2; this.knowNote(cg, p, 1); } else if (kw === -1 && toRim) { late += 0.4; cg.stun = Math.max(cg.stun, 0.8); this.knowNote(cg, p, -1); } late = late * (1 - E.FAM * 1.4 * this.famQ(cg, 'cut')) + E.FAM * 0.4 * this.famQ(cg, 'scr'); cg.reactUntil = this.t + clamp(late, 0.03, 0.5); if (dz && kw !== 1) this.spotNote(dz, cg, 26, cg.name + ' beats ' + p.name + ' to the spot his coach pointed to.', p); }
        }
        movers.push(p);
      }
    }
    this.knowLanes(i);
    o.bt = this.t; o.movers = movers; o.minT = 0.3; if (!o.gen && o.tr) { o.tr.ran = Math.max(o.tr.ran, i + 1); o.trT = this.t; }
    return true;
  };

  // the play does not stop the game: while a step is still running, the man with the ball shoots the moment he catches it open (or
  // when the play's shot is there) and takes a lane the moment it opens. Hitting a man who comes open mid-step is scan()'s job.
  Sim.prototype.live = function (H) {
    var o = this.o, t = this.t, hp = hoop(this.offTeam), el = t - o.bt;
    if (this.ball.fly || o.ho || H.lay || H.post || this.sc < 1 || o.forced || (o.late && o.late.s === H.slot) || (o.defer && o.defer.s === H.slot) || t < (o.liveAt || 0)) return false;
    o.liveAt = t + 0.12;
    if (H.dribbled && this.sc > 2.5 && t - (H.catchT || 0) > 0.5 && !(o.endSh >= 0) && !(o.tr && o.tr.shot)) { // the pull-up: a shot maker on the move rises up when the defense gives him room
      var pu = this.shotInfo(H), pbad = (this.need3Now() && pu.type !== 'three') || (this.must2Now() && pu.type === 'three');
      if (!pbad && pu.type !== 'rim' && pu.d1 >= (this.sc > 6 ? 3.4 : 2.8)) { /* early in the clock a pull-up needs real room: a hand in his face is a bad shot with 15 seconds left */
        var hab = pu.type === 'three' ? Math.max(0, H.r.three - 80) * 0.008 + 0.04 * bg(H, 'arc') : Math.max(0, (pu.type === 'mid' ? H.r.mid : (H.r.mid + H.r.ins) / 2) - 78) * 0.006 + 0.03 * bg(H, 'smo');
        var iqP = Math.min(1, iqQ(H)), early = pu.type !== 'three' ? 0 : this.sc > 12.5 ? 1 : this.sc > 8 ? 0.5 : 0, pbar = 1.0 + 0.08 * (1 - iqP) + (pu.type === 'three' ? early * (0.08 + 0.14 * iqP) : this.sc > 12.5 ? 0.1 : this.sc > 8 ? 0.03 : 0) - selB(o.sel, pu.type) + (H.driving ? 0.04 : 0); /* early in the clock a smart player hunts a better look than a pull-up three: it has to be worth a good possession, not just a shot he likes (the mid pull-up a drop gives is left alone) */
        if (pu.ev + hab * (1 - 0.5 * early) + 0.5 * tend(H, pu.type) * (1 - 0.5 * early) + this.readNoise(shotQ(H)) * 0.4 >= pbar) { if (this.extraPass(H, pu)) return true; o.opt = null; H.driving = false; this.ev(H.name + (pu.type === 'three' ? ' pulls up from three.' : ' stops and pulls up.'), 'play'); this.shoot(H); return true; }
      }
    }
    if (H.driving) return false;
    var iq = Math.min(1, iqQ(H)), nb = o.beats && o.beats[o.bi + 1], mine = H.catchT > o.bt - 0.6 && t - H.catchT >= 0.12; // he caught it in this step and has it in his hands
    var drawnSh = o.endSh === H.slot || !!(nb && nb.some(function (a) { return a.s === H.slot && a.k === 'sh'; }) && nb.every(function (a) { return a.k === 'sh' || a.k === 'mv' || a.k === 'scr'; }));
    if ((mine || (drawnSh && o.movers.indexOf(H) < 0))) { // his own shot, in rhythm on the catch
      var si = this.shotInfo(H), rim = pd(H, hp) < 7, bad = (this.need3Now() && si.type !== 'three') || (this.must2Now() && si.type === 'three');
      var bar = drawnSh ? 0.45 : rim ? 1.02 : 1.12 + 0.08 * (1 - iq) + (this.sc > 12.5 ? 0.12 : this.sc > 8 ? 0.04 : 0) - selB(o.sel, si.type); // early in the clock he can wait for a better one
      if (!bad && (drawnSh ? el > 0.25 : si.d1 >= 3.5 || rim) && si.ev + 0.5 * tend(H, si.type) + (drawnSh ? 0 : this.readNoise(shotQ(H)) * 0.4) >= bar) {
        if (rim && !drawnSh && this.kickOut(H, si.ev)) return true;
        if (!rim && this.extraPass(H, si)) return true;
        o.endSh = -1; o.opt = null; o.caught = -1; if (!drawnSh) { this.tag(6, H); this.ev(H.name + (rim ? ' catches it in close and goes straight up.' : ' catches it open and lets it fly.'), 'play'); }
        this.shoot(H); return true;
      }
    }
    if (H.dribbled && el > 0.4 && o.movers.indexOf(H) >= 0 && this.sc > 2.5 && pd(H, hp) > 6.8 && pd(H, hp) < 26 && !(o.endSh >= 0) && !this.need3Now() && this.beaten(H) && this.laneOpen(H)) { // he has his man beaten and nobody in front of him: he goes now
      var hl = w2h(this.offTeam, H.x, H.y); o.opt = null; this.tag(16, H); this.ev(H.name + ' has a lane and takes it.', 'play');
      o.beats = [[{ k: 'lay', s: H.slot, x: clamp(hl.hx * 0.15, -3, 3), y: 6.5 }]]; o.bi = 0; o.gen = true; if (!this.startBeat(0)) { o.beats = null; o.think = 0.2; } return true;
    }
    return false;
  };
  Sim.prototype.knowNote = function (G, M, ok) { var d = this.d; if (d.toldK[G.slot]) return; d.toldK[G.slot] = 1; this.tag(ok > 0 ? 18 : 20, G); this.ev(ok > 0 ? G.name + ' has seen this one and is a step ahead of ' + M.name + '.' : G.name + ' thinks he knows what is coming and guesses wrong on ' + M.name + '.', 'i'); };
  Sim.prototype.knowLanes = function (i) { // a defender who reads the play sits in the lane of the pass it is building to
    var o = this.o, d = this.d, self = this; if (o.gen || !d.knows) return;
    [o.beats[i], o.beats[i + 1]].forEach(function (bt) { (bt || []).forEach(function (a) { if (a.k !== 'pass') return; var T = self.op(a.to), G = T && self.guardOf(T); if (!G || !d.knows[G.slot]) return;
      if (d.knows[G.slot] === 1) { d.sit[G.slot] = Math.max(d.sit[G.slot] || 0, self.t + 2.2); self.knowNote(G, T, 1); } else if (!d.toldK[G.slot]) { G.stun = Math.max(G.stun, 1.0); self.knowNote(G, T, -1); } }); });
  };
  Sim.prototype.runBeats = function () {
    var o = this.o, el = this.t - o.bt, all = true, k, H = this.holder(), hp = hoop(this.offTeam);
    if (H && !o.ho && !this.ball.fly && this.sc > 2.2 && this.t >= (H.scanAt || 0)) { H.scanAt = this.t + 0.9 - 0.6 * Math.min(1, seeQ(H)) - (this.doubled(H) ? 0.2 : 0); if (this.scan(H)) return; }
    if (H && o.beats && this.live(H)) return;
    if (o.ho) { // handoff: the ball changes hands when the receiver brushes past, and the giver acts as a screen
      var hg = o.ho.g, hr = o.ho.r;
      if (pd(hg, hr) < 2.8) {
        var hThen = o.ho.then || [], self = this; o.ho = null; this.ball.h = hr.i; hr.dribbled = true; hg.scrUntil = this.t + 1.0;
        var hgd = this.guardOf(hr); if (hgd && hgd.stun < 0.3 && !this.o.jumped) { var hs0 = hgd.stun; hgd.stun = clamp(0.3 + (hg.r.str - hgd.r.str) / 200, 0.2, 0.45); this.tag(1, hgd); this.readScreen(hgd, hg, hr, hs0); } // the man handing it off is a screen: the receiver's defender has to get around him
        var gd = this.guardOf(hr); if (gd) this.applyScreen(gd, hg, hr, hr, this.d.style === 'zone');
        this.ev(hg.name + ' hands off to ' + hr.name + '.', 'play'); o.bt = this.t - 0.2; H = hr;
        // then the giver: what was drawn for him, or by default he holds the screen for the man he handed it to, then rolls or pops
        if (hThen.length) hThen.forEach(function (la) { var lw = h2w(self.offTeam, la.x, la.y); hg.tx = clamp(lw.x, 1.5, 48.5); hg.ty = clamp(lw.y, 1.5, 92.5); hg.sp = la.k === 'mv' ? 0.95 : 0.85; hg.scrPending = la.k === 'scr'; hg.scrUntil = la.k === 'mv' ? self.t + 0.35 : 0; self.setPath(hg, la.w || la.c); if (o.movers.indexOf(hg) < 0) o.movers.push(hg); });
        else { var gh = w2h(this.offTeam, hg.x, hg.y), pop = hg.r.three >= 76 && hg.r.three >= hg.r.ins - 8, ang = Math.atan2(gh.hy - 5.25, gh.hx || 0.01), tw = pop ? h2w(this.offTeam, clamp(Math.cos(ang) * 24, -22, 22), Math.max(8, 5.25 + Math.sin(ang) * 24)) : h2w(this.offTeam, clamp(gh.hx * 0.25, -4, 4), 8); hg.tx = tw.x; hg.ty = tw.y; hg.sp = 0.8; hg.path = null; }
        if (!(o.defer && o.defer.s === hr.slot)) { hr.tx = hr.x; hr.ty = hr.y; hr.path = null; return; }
      } else { if (el > 3.4) { o.ho = null; o.why = 'the handoff never got there'; this.breakPlay(); } return; }
    }
    if (o.late) { // lead pass: released so the ball and the cutter get to the spot together
      var L = o.late, Pp = this.op(L.s), Tt = this.op(L.to), pgo = Pp.driving || Pp.lay, pleft = pgo ? dist(Pp.x, Pp.y, Pp.tx, Pp.ty) : 0, tleft = dist(Tt.x, Tt.y, Tt.tx, Tt.ty);
      var lead = Math.max(1.5, dist(Pp.x, Pp.y, Tt.tx, Tt.ty) * 0.3), ready = (pleft < 1.5 && tleft <= lead && !Tt.scrPending) || el > 5;
      if (!ready) return;
      if (Pp.lay) { Pp.lay = false; if (Pp === H && pd(Pp, hp) < 6.8) { var e1 = this.shotInfo(Pp).ev; if (this.kickOut(Pp, e1)) return; if (e1 >= 0.78) { o.late = null; o.opt = null; this.shoot(Pp); return; } } }
      if (H !== Pp) { o.late = null; o.why = Pp.name + ' does not have the ball'; this.breakPlay(); return; }
      if (!L.read) { L.read = true; if (this.drawnRead(H, Tt)) return; }
      if (this.passRisk(H, Tt) > 0.3 - 0.035 * o.read + (o.fresh ? 0.05 : 0) - (o.jumped === 'pass' ? 0.1 : 0) + (o.fooled ? 0.04 : 0)) { if (!L.t) L.t = this.t; if (this.t - L.t < 0.7 && this.sc > 3) return; o.late = null; o.why = 'the pass to ' + Tt.name + ' is covered'; this.tag(7, this.guardOf(Tt)); this.breakPlay(); return; }
      o.late = null; Pp.driving = false;
      if (!this.pass(H, Tt)) return;
      for (k = 0; k < L.then.length; k++) { var la = L.then[k], lw = h2w(this.offTeam, la.x, la.y); Pp.tx = clamp(lw.x, 1.5, 48.5); Pp.ty = clamp(lw.y, 1.5, 92.5); Pp.sp = 0.92; Pp.scrPending = la.k === 'scr'; this.setPath(Pp, la.w || la.c); if (o.movers.indexOf(Pp) < 0) o.movers.push(Pp); }
      o.bt = this.t - 0.1; return;
    }
    if (o.defer) { // the new ball handler goes straight into his drive, no pause
      if (H && H.slot === o.defer.s) { var da = o.defer; o.defer = null; if (!this.doDrive(da, H)) return; o.bt = this.t; return; }
      if (el > 3.4) { o.defer = null; this.breakPlay(); } return;
    }
    for (k = 0; k < o.movers.length; k++) { var p = o.movers[k], away = dist(p.x, p.y, p.tx, p.ty) > 1.3;
      if (away && Math.sqrt(p.vx * p.vx + p.vy * p.vy) < 1.2) { if (!p.stkT) p.stkT = this.t; } else p.stkT = 0; // held up: a body or a screen in his way
      var stuck = p.stkT && this.t - p.stkT > 0.45 + 0.8 * (1 - Math.min(1, iqQ(p))); // a smart player settles where he is and plays on; a poor one waits to get there
      if ((away || p.scrPending) && !stuck) all = false; }
    var cap = 3.2; for (k = 0; k < o.movers.length; k++) if (o.movers[k].path) cap = Math.max(cap, o.movers[k].path.len / 9 + 1.2);
    if (this.ball.fly && el < 6) return; // let the catch happen before the step is judged
    if ((all && el >= o.minT) || el > Math.min(cap, 6)) {
      o.movers.forEach(function (q) { q.driving = false; });
      // end of the step, in order: finish the layup, take the drawn shot, then look at the options
      for (k = 0; k < o.movers.length; k++) { var m = o.movers[k]; if (m.lay) { m.lay = false; if (m === H && pd(m, hp) < 6.8) { var e2 = this.shotInfo(m).ev; if (this.kickOut(m, e2)) return; if (this.sc <= 4.5 || e2 >= 0.78) { o.opt = null; this.shoot(m); return; } } } } // a layup goes up only if it is there
      if (H && H.dribbled && o.movers.indexOf(H) >= 0 && this.sc > 2.5 && pd(H, hp) > 6.8 && pd(H, hp) < 26 && !(o.endSh >= 0) && this.beaten(H) && this.laneOpen(H)) { // he has his man beaten and nobody in front of him: he does not stop to think
        var hl = w2h(this.offTeam, H.x, H.y); o.opt = null; this.tag(16, H); this.ev(H.name + ' has a lane and takes it.', 'play');
        o.beats = [[{ k: 'lay', s: H.slot, x: clamp(hl.hx * 0.15, -3, 3), y: 6.5 }]]; o.bi = 0; if (!this.startBeat(0)) { o.beats = null; o.think = 0.2; } return;
      }
      if (o.endSh >= 0 && H && H.slot === o.endSh) { o.endSh = -1; if (o.gen || this.sc <= 4.5 || this.shotInfo(H).ev >= 0.45) { o.opt = null; this.shoot(H); return; } }
      o.endSh = -1;
      if (o.caught >= 0 && H && H.slot === o.caught && !o.opt) { // caught it with nothing drawn next: finish if it is clearly there
        var ci = this.shotInfo(H), atRim = pd(H, hp) < 7;
        if (atRim && this.kickOut(H, ci.ev)) return;
        if (atRim ? ci.ev >= 1.02 : (ci.ev >= 1.1 && o.beats && o.bi >= o.beats.length - 1)) { o.caught = -1; this.tag(6, H); this.ev(H.name + ' is open and ' + (atRim ? 'goes straight up.' : 'lets it fly.'), 'play'); this.shoot(H); return; }
      }
      o.caught = -1;
      if (o.opt) { if (!o.opt.t) o.opt.t = this.t; if (this.tryOptions()) return; if (this.t - o.opt.t < 0.45) return; o.opt = null; }
      o.bi++;
      if (!o.beats || o.bi >= o.beats.length) { if (!o.gen && o.tr) { o.tr.done = true; o.trT = this.t; } o.beats = null; o.think = 0.22; if (!o.gen) o.pendingRead = true; o.gen = false; return; }
      if (!this.startBeat(o.bi)) this.breakPlay();
    }
  };
  Sim.prototype.breakPlay = function () {
    var o = this.o;
    if (!o.gen && o.tr && !o.tr.why && !o.tr.done) { o.tr.why = o.why || 'the defense took it away'; o.tr.at = o.bi + 1; }
    if (!o.gen) this.ev('The play breaks down' + (o.why ? ': ' + o.why + '.' : '.'), 'i'); o.why = '';
    o.beats = null; o.gen = false; o.think = 0.3; o.pendingRead = false; o.ho = null; o.opt = null; o.defer = null; o.endSh = -1;
    this.offs().forEach(function (q) { q.driving = false; q.scrPending = false; });
  };

  Sim.prototype.loadPlay = function (i) {
    var o = this.o, play = o.plays[i], off = this.offTeam, self = this;
    o.pi = i; o.phase = 'reset'; o.reset = { t: this.t, passed: false };
    this.offs().forEach(function (q) { var w = h2w(off, play.setup[q.slot][0], play.setup[q.slot][1]); q.tx = w.x; q.ty = w.y; q.sp = 0.8; q.scrUntil = 0; q.scrPending = false; q.driving = false; });
    o.tr = { name: play.name, n: play.beats.length, ran: 0, why: '', at: 0, shot: false, done: false }; this.trace.push(o.tr);
    this.ev('Running ' + play.name + '.', 'play');
    if (o.jumped) this.ev('The defense was sitting on this exact play' + (o.jumped === 'pass' ? ' and is in the passing lanes.' : o.jumped === 'screen' ? ' and is already around the screens.' : ' and is glued to the shooter.'), 'i');
    else if (o.read) this.ev(o.read > 1 ? 'The defense is sitting on it: they have seen this call too often.' : 'The defense has seen this call before.', 'i');
  };
  Sim.prototype.resetStep = function () {
    var o = this.o, play = o.plays[o.pi], H = this.holder(), all = true, self = this;
    this.offs().forEach(function (q) { if (dist(q.x, q.y, q.tx, q.ty) > 2.2) all = false; });
    if (!all && this.t - o.reset.t < 2.4) return;
    if (H.slot !== (play.ball || 0)) {
      var T = this.op(play.ball || 0);
      if (!o.reset.passed && this.passRisk(H, T) < 0.34) { o.reset.passed = true; this.pass(H, T); return; }
      o.phase = 'run'; this.breakPlay(); return;
    }
    o.phase = 'run'; o.beats = play.beats; o.gen = false; o.bi = 0;
    if (!this.startBeat(0)) this.breakPlay();
  };

  Sim.prototype.fastBreak = function (H) {
    var o = this.o;
    o.phase = 'run'; o.free = true; o.fb = -1; o.gen = true; o.bi = 0;
    o.beats = [[{ k: 'drv', s: H.slot, x: 0, y: 6.8 }]];
    this.ev('Fast break! ' + H.name + ' is out in front.', 'play');
    if (!this.startBeat(0)) { o.beats = null; }
  };
  Sim.prototype.transition = function () {
    var H = this.holder(), hp = hoop(this.offTeam), self = this, dH = pd(H, hp);
    if (dH < 24) return false;
    var dd = this.defs().map(function (q) { return pd(q, hp); });
    function back(T) { var dT = pd(T, hp), n = 0; dd.forEach(function (v) { if (v < dT + 1.5) n++; }); return n; }
    if (back(H) === 0 && H.r.ply >= 45) { this.fastBreak(H); return true; }
    var best = null;
    this.offs().forEach(function (T) { if (T === H) return; var dT = pd(T, hp); if (dT < dH - 12 && back(T) === 0 && (!best || dT < pd(best, hp))) best = T; });
    if (best && this.passRisk(H, best) + (pd(H, best) > 40 ? 0.08 : 0) < 0.38) { this.o.fb = best.slot; this.pass(H, best); return true; }
    return false;
  };

  Sim.prototype.advance = function (dt) { // the inbound: in to the ball handler, then everyone is set
    var o = this.o, off = this.offTeam, H = this.holder(), I = this.op(o.inb), hd = this.op(o.handler);
    if (!o.inbPassed) {
      if (this.t - o.t0 < 0.65) return;
      o.inbPassed = true; o.safe = true; this.pass(I, hd); o.safe = false; o.passes = 0;
      var w = h2w(off, o.setup[I.slot][0], o.setup[I.slot][1]); I.tx = w.x; I.ty = w.y; I.sp = 0.9;
      this.ev(I.name + ' inbounds to ' + hd.name + '.', 'i'); return;
    }
    if (H && H !== hd) o.handler = H.slot;
    o.lastPass = null;
    if (dist(I.x, I.y, I.tx, I.ty) < 7 || this.t - o.t0 > 2.2) { o.phase = 'run'; o.think = 0.15; if (o.plays.length) this.loadPlay(0); }
  };

  Sim.prototype.updOffense = function (dt) {
    var o = this.o, H = this.holder();
    if (this.ball.fly || this.ball.reb || !H) return;
    if (!H.dribbled && this.t - (H.catchT || 0) > 1.1) H.dribbled = true; // he has held it long enough to be putting it on the floor: any shot now is off the bounce
    if (H.stripAt && this.t >= H.stripAt) { var sb = this.P[H.stripBy]; H.stripAt = 0; if (H.driving && sb && pd(sb, H) < 3.6) { this.loseBall(sb.name + ' pokes it away from ' + H.name + '.' + this.note(sb, 'glv'), sb, 'Steal', 0, 0, 0.24); return; } }
    if (o.phase === 'adv') { this.advance(dt); return; }
    this.offBall(H);
    if (this.sc <= 3.6 && !o.forced) { o.forced = true; o.beats = null; o.ho = null; o.opt = null; o.defer = null; this.offs().forEach(function (q) { q.driving = false; }); o.phase = 'run'; o.think = Math.min(o.think, 0.05); o.free = true; }
    if (o.phase === 'reset') { this.resetStep(); return; }
    if (o.liveQ && !o.forced) {
      var c = o.liveQ; o.liveQ = null;
      var g = this.genPnr(c.a, c.b); o.beats = g.beats; o.gen = true; o.bi = 0; o.free = true; o.pendingRead = false;
      this.spaceOthers(g.busy.concat([H.slot]));
      if (!this.startBeat(0)) { o.beats = null; o.think = 0.3; }
      return;
    }
    if (H.driving && !H.post && H.r.three >= 78 && this.sc > 2.6 && this.t - (o.lastBallScreen || -9) > 0.25 && this.t - (o.lastBallScreen || -9) < 1.3 && o.puAt !== o.lastBallScreen) { // coming off a ball screen: if his man went under it or got caught on it, a shooter pulls up from three
      var pu = this.shotInfo(H); o.puAt = o.lastBallScreen;
      if (pu.type === 'three' && pu.d1 >= 3 && pu.ev + Math.max(0, H.r.three - 80) * 0.008 + 0.04 * bg(H, 'arc') >= (this.sc > 7 ? 1.06 + 0.06 * Math.min(1, iqQ(H)) : 0.98)) { if (this.extraPass(H, pu)) return; var G0 = this.guardOf(H); H.driving = false; this.tag(6, H); this.ev((G0 && G0.stun > 0 ? G0.name + ' is caught on the screen' : G0 ? G0.name + ' goes under the screen' : 'Nobody steps up') + ' and ' + H.name + ' pulls up from three.', 'play'); this.shoot(H); return; }
    }
    if (H.driving && !H.post && !H.floatTried && this.sc > 1) { // the help is waiting at the rim: pull up for the floater, or kick it out
      var hpF = hoop(this.offTeam), drF = pd(H, hpF);
      if (drF > 7 && drF < 13) {
        var GF = this.guardOf(H), wallF = this.defs().some(function (q) { return q !== GF && q.stun <= 0.1 && pd(q, hpF) < 5.5 && pd(q, hpF) < drF - 2; });
        if (wallF) { H.floatTried = true; var fs = this.shotInfo(H); if (this.kickOut(H, fs.ev + 0.05)) return; if (fs.type !== 'rim' && fs.ev + this.readNoise(shotQ(H)) * 0.5 >= 0.66) { H.driving = false; this.ev(H.name + ' stops short of the help and floats one.', 'play'); o.beats = null; this.shoot(H); return; } }
      }
    }
    if (o.beats) { this.runBeats(); return; }
    o.think -= dt; if (o.think > 0) return;
    if (o.postFeed === H.slot) { o.postFeed = -1; o.soc = -1; o.free = true; if (this.postEV(H) > -9) { this.postUp(H); return; } } // fed in the post: he goes to work
    if (o.soc === H.slot) { o.soc = -1; o.free = true; var sc0 = this.shotInfo(H); if (sc0.type === 'rim' && this.kickOut(H, sc0.ev)) return; if (sc0.ev >= 0.8) { this.shoot(H); return; } } // a roller or cutter who draws the help finds the open man
    if (o.pendingRead) { o.pendingRead = false; if (this.decide(true)) return; }
    if (!o.free && !o.forced && o.pi + 1 < o.plays.length) { this.loadPlay(o.pi + 1); return; }
    o.free = true; this.decide(false);
  };

  // ---------- defense ----------
  // A scheme is man, switch, or a zone. A zone gives each defender a spot and a reach, and any defender can be pulled out to play one man instead.
  Sim.prototype.zoneCover = function (p) { // how well the zone's shape covers the spot a shooter is standing on
    var d = this.d, best = 99, j;
    for (j = 0; j < 5; j++) { if (d.zman[j] != null || !d.zspots[j]) continue; var w = h2w(this.offTeam, d.zspots[j][0], d.zspots[j][1]), dd = dist(p.x, p.y, w.x, w.y) - (d.zr[j] - 14) * 0.25; if (dd < best) best = dd; }
    return best <= 7 ? E.ZC : best >= 13 ? 0 : E.ZC * (13 - best) / 6; // inside 7 feet of a zone defender's spot a shooter is covered, past 13 he is in a gap
  };
  Sim.prototype.setScheme = function (sc, quiet) {
    var d = this.d, self = this, z = sc.zone || {}, hpw = { x: 0, y: 5.25 }, j;
    d.style = sc.style === 'zone' ? 'zone' : sc.style === 'switch' ? 'switch' : 'man';
    d.assign = d.assign0.slice(); d.zspots = {}; d.zr = {}; d.zman = {}; d.zmanOf = {}; d.anchor = -1;
    if (d.style !== 'zone') return;
    for (j = 0; j < 5; j++) {
      var sp = z.spots && z.spots[j] ? z.spots[j] : ZONE[d.zdef.indexOf(j)]; d.zspots[j] = [clamp(+sp[0] || 0, -24, 24), clamp(+sp[1] || 8, 2, 40)];
      d.zr[j] = clamp(z.r && +z.r[j] ? +z.r[j] : 20, 6, 26);
      var m = z.man ? z.man[j] : null; if (m != null && m >= 0 && m < 5 && !d.zmanOf[m]) { d.zman[j] = m; d.zmanOf[m] = 1; var k = d.assign.indexOf(m); if (k >= 0) { d.assign[k] = d.assign[j]; d.assign[j] = m; } }
    }
    var best = 1e9, low = 0; for (j = 0; j < 5; j++) if (d.zman[j] == null) { var dh = dist(d.zspots[j][0], d.zspots[j][1], hpw.x, hpw.y); if (d.zspots[j][1] < 12) low++; if (dh < best) { best = dh; d.anchor = j; } }
    d.zlow = [0.3, 0.45, 0.7, 0.72, 0.8, 0.8][low]; d.zn = low;
  };
  Sim.prototype.applyRule = function (H) {
    var d = this.d;
    d.deny = {}; d.ppRule = {}; d.ruleSwitch = false; d.ruleDbl = -1;
    for (var dk in d.pp) if (d.pp[dk] === 'deny') d.deny[dk] = true;
    if (H && d.dblOn === H.slot) d.ruleDbl = H.slot;
    if (H && d.spots) for (var ti = 0; ti < d.spots.length; ti++) if (d.spots[ti].k === 'trap' && dist(H.x, H.y, d.spots[ti].x, d.spots[ti].y) < 6.5) d.ruleDbl = H.slot; // the ball walked into a marked trap zone
    for (var ri = 0; ri < d.rules.length; ri++) this.applyOne(H, d.rules[ri]);
  };
  Sim.prototype.applyOne = function (H, r) {
    var d = this.d, hp = hoop(this.offTeam);
    if (!r) return;
    var cond = false, who = r.wo == null ? null : r.wo;
    if (r.w === 'always') cond = true;
    else if (!H) cond = false;
    else if (who != null && H.slot !== who) cond = false;
    else if (r.w === 'ball') cond = true;
    else if (r.w === 'drive') cond = H.driving && !H.post;
    else if (r.w === 'post') cond = H.post || (pd(H, hp) < 11.5 && !H.driving && H.r.size >= 3);
    else if (r.w === 'screen') cond = this.t - this.o.lastBallScreen < 2.5;
    if (!cond) return;
    var tgt = r.ao != null ? r.ao : (who != null ? who : (H ? H.slot : null));
    if (r.a === 'switch') d.ruleSwitch = true;
    if (tgt == null) return;
    if (r.a === 'double') d.ruleDbl = tgt;
    else if (r.a === 'deny') d.deny[tgt] = true;
    else if (r.a === 'sag' || r.a === 'tight') d.ppRule[tgt] = r.a;
  };

  Sim.prototype.updDefense = function (dt) {
    if ((this.ball.fly && this.ball.fly.type === 'shot') || this.ball.reb) return;
    var d = this.d, o = this.o, off = this.offTeam, hp = hoop(off), H = this.holder(), self = this, t = this.t, j;
    var bx = this.ball.x, by = this.ball.y;
    this.applyRule(H);
    var zone = d.style === 'zone', pressing = d.style === 'press' && !o.crossed;
    // double team target
    var dt2 = -1;
    if (H) { if (d.dbl && d.dbl.until > t && d.dbl.o === H.slot) dt2 = H.slot; else if (d.ruleDbl === H.slot) dt2 = H.slot; }
    if (dt2 < 0) d.dblBy = -1;
    else if (d.dblBy < 0 || this.dp(d.dblBy) === this.guardOf(H)) {
      var g0 = this.guardOf(H), bd = 1e9; d.dblBy = -1;
      for (j = 0; j < 5; j++) { var q0 = this.dp(j); if (q0 === g0 || q0.stun > 0) continue; var m0 = zone ? null : this.op(d.assign[j]), dd0 = pd(q0, H) * (m0 ? clamp(m0.r.three / 78, 0.7, 1.35) : 1); if (dd0 < bd) { bd = dd0; d.dblBy = j; } }
      if (d.dblBy >= 0) this.tag(5, this.dp(d.dblBy));
    }
    // help on a drive
    var helper = null;
    var gH0 = H ? this.guardOf(H) : null, loose = H && !H.post && pd(H, hp) < 9.5 && gH0 && (gH0.trailUntil > t || gH0.stun > 0.15 || pd(gH0, hp) > pd(H, hp) + 1); // the ball in the paint with his man behind him: help comes whether or not he is still moving
    if (H && (H.driving || loose) && (d.help === 'help' || zone)) {
      var gH = gH0, hb = 20, u0 = unit(hp.x, hp.y, H.x, H.y), sx = hp.x + u0.x * 4.5, sy = hp.y + u0.y * 4.5;
      var hH = w2h(off, H.x, H.y), dH = pd(H, hp), walled = false;
      for (j = 0; j < 5 && !zone; j++) { var qw = this.dp(j); if (qw === gH || qw.stun > 0.1 || qw.trailUntil > t || !(qw.mode === 'drop' && qw.modeUntil > t)) continue; var dw = pd(qw, hp); if (dw < 10 && dw < dH - 2 && segDist(qw.x, qw.y, H.x, H.y, hp.x, hp.y) < 3.5) walled = true; } /* the big in the drop, already in the lane between the ball and the rim, is the first line: only the weak side low man steps in behind him, never a strong side shooter's man */
      for (j = 0; j < 5; j++) { var q1 = this.dp(j); if (q1 === gH || j === d.dblBy || q1.stun > 0 || (q1.mode && q1.modeUntil > t) || d.roles[j] === 'home' || (!zone && d.deny[d.assign[j]])) continue; if (!zone && d.stayT > t && dH > 12 && this.op(d.assign[j]).r.three >= 72) continue; /* staying home: nobody leaves a shooter to help, until the ball is about to be a layup */ var m1 = zone ? null : this.op(d.assign[j]), d1 = dist(q1.x, q1.y, sx, sy) * (d.roles[j] === 'help' ? 0.55 : 1) * (m1 ? clamp(m1.r.three / 78, 0.75, 1.3) : 1);
        if (m1 && m1.r.three >= 70 && pd(m1, hp) > 20) { var hm = w2h(off, m1.x, m1.y); if (hm.hx * hH.hx > 0 && Math.abs(hm.hx) > 8) { if (walled) continue; d1 *= 2.4; } } if (walled) d1 *= 1.5; /* never help off the strong side shooter, the corner above all: the help comes from the weak side, the low man */
        if (d1 < hb) { hb = d1; helper = q1; } }
    }
    // rotations: when a defender leaves his man (to double, to help on a drive, or to hedge a ball screen), the nearest teammate who
    // can afford to rotates over: to the rim to tag a roller or cutter, or halfway to an open shooter. Defensive IQ decides how soon.
    if (helper) d.lastHelp = { s: helper.slot, t: t };
    var rot = {}, abd = [], Hr = H || (this.ball.fly && this.ball.fly.type === 'pass' ? this.P[this.ball.fly.to] : null); // while a pass is in the air the rotations hold: the tag stays on the roller the ball is thrown to
    if (Hr && !zone && !pressing && d.help === 'help') {
      if (dt2 >= 0 && d.dblBy >= 0) abd.push([this.op(d.assign[d.dblBy]), d.dblBy]);
      if (helper) abd.push([this.op(d.assign[helper.slot]), helper.slot]);
      for (j = 0; j < 5; j++) { var Dh = this.dp(j); if (Dh.mode === 'hedge' && Dh.modeUntil > t) abd.push([this.op(d.assign[j]), j]); }
      if (abd.length < 2 && E.LOWMAN) for (j = 0; j < 5; j++) { var Mc = this.op(j), Gc = this.guardOf(Mc); if ((Mc === Hr && pd(Mc, hp) > 9) || !Gc || pd(Mc, hp) > 12 || abd.some(function (x) { return x[0] === Mc; })) continue; var vin = (Mc.vx * (hp.x - Mc.x) + Mc.vy * (hp.y - Mc.y)) / (pd(Mc, hp) || 1); if ((Gc.reactUntil > t || Gc.stun > 0.15 || Gc.trailUntil > t || pd(Gc, Mc) > 5 || pd(Gc, hp) > pd(Mc, hp) + 1.5) && (vin > 4 || pd(Mc, hp) < 7)) abd.push([Mc, Gc.slot]); } // a cutter or roller who lost his man on the way to the rim: the low man steps in to tag him (and leaves his own man in the corner)
      d.abT = d.abT || {}; d.abL = d.abL || {}; var nowAb = {}, used = {}, gB = this.guardOf(Hr); if (gB) used[gB.slot] = 1; abd.forEach(function (x) { used[x[1]] = 1; });
      abd.slice(0, 2).forEach(function (x) {
        var A = x[0], Gx = self.dp(x[1]); if (!A || (A === Hr && pd(A, hp) > 9) || (pd(Gx, A) < 6 && pd(Gx, hp) < pd(A, hp) + 1)) return; /* his own man is back: between him and the rim, not trailing him in */ nowAb[A.slot] = 1; if (d.abT[A.slot] == null) d.abT[A.slot] = t; d.abL[A.slot] = t;
        var nearRim = pd(A, hp) < 11, R = null, rb = 1e9;
        for (var jr = 0; jr < 5; jr++) { if (used[jr] || d.deny[d.assign[jr]] || d.roles[jr] === 'home') continue; var Dr = self.dp(jr), Mr = self.op(d.assign[jr]); if (Mr === Hr || Dr.stun > 0.2 || Dr.trailUntil > t || (Dr.mode && Dr.modeUntil > t)) continue; /* busy defenders (beaten, trailing, in a show) cannot rotate */ var sc = pd(Dr, A) * clamp(Mr.r.three / 78, 0.7, 1.3) * (pd(Mr, Hr) < 12 ? 1.6 : 1); if (nearRim && Mr.r.three >= 70 && pd(Mr, hp) > 20) { var hr0 = w2h(off, Mr.x, Mr.y), hb0 = w2h(off, Hr.x, Hr.y); if (hr0.hx * hb0.hx > 0 && Math.abs(hr0.hx) > 8) sc *= 2.4; } /* the tag on the roller comes from the weak side: the strong side corner stays home */ if (sc < rb) { rb = sc; R = Dr; } }
        var lh = d.lastHelp && t - d.lastHelp.t < 1 && !used[d.lastHelp.s] && nearRim ? self.dp(d.lastHelp.s) : null; if (lh && (lh.stun > 0.2 || pd(lh, A) > 7 || self.op(d.assign[lh.slot]) === Hr)) lh = null; if (lh) R = lh; /* the man who just helped on the drive is already in the paint: he stays on the roller the ball goes to */
        if (!R) return; used[R.slot] = 1;
        var go = R === lh ? 1 : clamp((t - d.abT[A.slot] - (0.12 + (99 - R.r.diq) / 99 * 0.55) * (1 - 0.6 * self.famQ(R))) / 0.35, 0, 1); if (!go) return; // a defense that knows what is coming rotates sooner
        var Mr2 = self.op(d.assign[R.slot]), rx, ry, w;
        if (nearRim) { var ua = unit(A.x, A.y, hp.x, hp.y); rx = A.x + ua.x * 2; ry = A.y + ua.y * 2; w = clamp(0.75 + (R.r.diq - 70) * 0.008, 0.6, 0.9); } // tag the roller or cutter: all the way in, a body on him, then back out
        else { var sw = clamp(0.5 + (A.r.three - Mr2.r.three) / 60, 0.3, 0.7); rx = Mr2.x + (A.x - Mr2.x) * sw; ry = Mr2.y + (A.y - Mr2.y) * sw; w = clamp(0.25 + (R.r.diq - 70) * 0.01, 0.1, 0.5); } // the X-out: split the two men, leaning to the better shooter
        rot[R.slot] = { x: rx, y: ry, w: w * go };
      });
      for (var ka in d.abT) if (!nowAb[ka] && !(t - (d.abL[ka] || -9) < 0.6)) delete d.abT[ka]; /* a man who is loose for a beat, then loose again (the show ends as he rolls), is the same rotation: the tag does not start over */
    } else if (d.abT) d.abT = {};
    // matchup zone: attackers nearest the ball get the nearest free perimeter defender, the biggest man stays home
    var zBall = -1, zMan = {};
    if (zone) {
      var zw = {}; [0, 1, 2, 3, 4].forEach(function (jj) { zw[jj] = h2w(off, d.zspots[jj][0], d.zspots[jj][1]); });
      var free = [0, 1, 2, 3, 4].filter(function (jj) { return jj !== d.anchor && d.zman[jj] == null && self.dp(jj).stun <= 0; });
      var atk = this.offs().filter(function (q) { return pd(q, hp) > 9 && pd(q, hp) < 34 && !d.zmanOf[q.slot]; }).sort(function (a, b) { return (a === H ? -1 : dist(a.x, a.y, bx, by)) - (b === H ? -1 : dist(b.x, b.y, bx, by)); });
      atk.forEach(function (q) {
        if (!free.length) return;
        var bi2 = 0, bd2 = 1e9; free.forEach(function (jj, k2) { var dd2 = pd(self.dp(jj), q) + (dist(zw[jj].x, zw[jj].y, q.x, q.y) > d.zr[jj] ? 1000 : 0); if (dd2 < bd2) { bd2 = dd2; bi2 = k2; } });
        if (bd2 >= 1000) return; // nobody's zone reaches him: he is left alone
        var jj2 = free.splice(bi2, 1)[0];
        if (q === H) zBall = jj2; else zMan[jj2] = q;
      });
    }
    // a pointed spot nobody's man is in yet: the nearest off-ball defender who took the pointer in shades toward it (help camped in the
    // dunker spot, a man sitting in the lane a pass must cross). His own man gets a little more room: that is the price of a pointer
    var shade = {}; if (d.spots && d.spots.length && !zone && H) d.spots.forEach(function (z) {
      if (z.k === 'screen') return; var bj = -1, bd2 = 17; for (var jj = 0; jj < 5; jj++) { var Dq = self.dp(jj), Mq = self.op(d.assign[jj]); if (!Mq || Mq === H || Dq.stun > 0.2 || !self.heeds(Dq) || dist(Mq.x, Mq.y, z.x, z.y) < 7 || shade[jj]) continue; var dq = dist(Dq.x, Dq.y, z.x, z.y); if (dq < bd2) { bd2 = dq; bj = jj; } }
      if (bj >= 0) shade[bj] = z; });
    for (j = 0; j < 5; j++) {
      var D = this.dp(j), tx, ty, u, r;
      if (D.reactUntil > t) continue; // caught flat-footed by a cut: he has not moved yet
      if (d.mv[j] && d.mv[j].until > t) { tx = d.mv[j].x; ty = d.mv[j].y; }
      else if (D.trailUntil > t && H && !zone && this.op(d.assign[j]) === H) { u = unit(H.x, H.y, hp.x, hp.y); tx = H.x - u.x * 2.4 - u.y * 1.2; ty = H.y - u.y * 2.4 + u.x * 1.2; }
      else if (D.mode && D.modeUntil > t && H) {
        if (D.mode === 'drop') { u = unit(hp.x, hp.y, bx, by); var dl = clamp(u.l * 0.36, 6.5, 9.5); tx = hp.x + u.x * dl; ty = hp.y + u.y * dl; var Rm = this.op(d.assign[j]); if (Rm && Rm !== H && pd(Rm, hp) < dl + 3) { var ur = unit(hp.x, hp.y, Rm.x, Rm.y), rr = Math.max(3, ur.l - 2.2); tx = (tx + hp.x + ur.x * rr) / 2; ty = (ty + hp.y + ur.y * rr) / 2; } } // in the drop: back toward the rim, between the ball and the roller, about at the level of the free throw line
        else if (D.mode === 'stay') { var Ms = this.op(d.assign[j]); u = unit(Ms.x, Ms.y, hp.x, hp.y); tx = Ms.x + u.x * 1.6; ty = Ms.y + u.y * 1.6; } // staying home: attached to the screener, between him and the rim, wherever he rolls or pops
        else { u = unit(H.x, H.y, hp.x, hp.y); tx = H.x + u.x * 2.2; ty = H.y + u.y * 2.2; }
      }
      else if (dt2 >= 0 && d.dblBy === j) { var X = this.op(dt2); u = unit(X.x, X.y, hp.x, hp.y); tx = X.x + u.x * 1.8 - u.y * 1.6; ty = X.y + u.y * 1.8 + u.x * 1.6; }
      else if (helper === D) { u = unit(hp.x, hp.y, H.x, H.y); tx = hp.x + u.x * 4.5; ty = hp.y + u.y * 4.5; }
      else if (zone && d.zman[j] == null) {
        if (zBall === j) { u = unit(H.x, H.y, hp.x, hp.y); tx = H.x + u.x * 3.2; ty = H.y + u.y * 3.2; }
        else {
          var zp = h2w(off, d.zspots[j][0], d.zspots[j][1]); if (d.anySp) { var zq = this.spotFor(D, zp.x, zp.y, 'deny', 11) || this.spotFor(D, zp.x, zp.y, 'steal', 11); if (zq) zp = { x: zp.x + (zq.x - zp.x) * 0.45, y: zp.y + (zq.y - zp.y) * 0.45 }; } // a zone man leans toward the spot his coach pointed to
          tx = zp.x + (bx - zp.x) * 0.3; ty = zp.y + (by - zp.y) * 0.3;
          var zn = zMan[j];
          if (j === d.anchor && !zn) { var zin = null, zid2 = 10.5; self.offs().forEach(function (q) { var dq = pd(q, hp) - (q === H ? 4 : 0); if (pd(q, hp) < 10.5 && dq < zid2 && !d.zmanOf[q.slot]) { zid2 = dq; zin = q; } }); if (zin) { var ua = unit(zin.x, zin.y, hp.x, hp.y); tx = zin.x + ua.x * 2.2; ty = zin.y + ua.y * 2.2; } }
          if (zn) { var uz = unit(zn.x, zn.y, hp.x, hp.y), sh2 = j === d.anchor ? 0.2 : 0.92; tx += (zn.x + uz.x * 2.9 - tx) * sh2; ty += (zn.y + uz.y * 2.9 - ty) * sh2; }
        }
      } else {
        var M = this.op(d.assign[j]), pr = d.ppRule[M.slot] || d.pp[M.slot] || d.press;
        if (d.contest[j] > t) pr = 'contest';
        u = unit(hp.x, hp.y, M.x, M.y); var dm = u.l;
        var spP = d.lock && d.lock[j] > t && !pressing ? 'lock' : d.anySp && !pressing ? (this.spotFor(D, M.tx, M.ty, 'deny', 7) || this.spotFor(D, M.x, M.y, 'deny', 7) ? 'deny' : this.spotFor(D, M.tx, M.ty, 'steal', 7) ? 'steal' : null) : null; // a pointer he took in: his man is in (or headed for) that spot
        if (H === M) {
          var dOn = pr === 'sag' ? 4.3 : pr === 'tight' || spP === 'deny' || spP === 'lock' ? 1.9 : pr === 'contest' ? 1.4 : 3.2 + clamp((76 - M.r.three) / 16, -0.5, 1.1);
          r = dm - dOn; if (!pressing) r = Math.min(r, 26.5); r = Math.max(r, 1.5);
          tx = hp.x + u.x * r; ty = hp.y + u.y * r;
        } else {
          var dOff = pr === 'sag' ? 3.6 : pr === 'tight' ? 2.2 : pr === 'contest' ? 1.6 : 3.4 + clamp((78 - M.r.three) / 14, -0.8, 1.4);
          r = Math.max(1.5, Math.min(dm - dOff, pressing ? 999 : 25));
          var bxp = hp.x + u.x * r, byp = hp.y + u.y * r;
          var mb = dist(M.x, M.y, bx, by), hf = (d.roles[j] === 'home' ? 0.04 : d.roles[j] === 'help' ? 0.55 : d.help === 'help' ? 0.62 : 0.1) * clamp(mb / 22, 0.2, 1.3) * (pr === 'tight' || pr === 'contest' ? 0.5 : 1) * clamp(1.75 - M.r.three / 66, 0.3, 1.1);
          if (pressing || d.deny[M.slot] || spP) hf = 0;
          var ub = unit(hp.x, hp.y, bx, by), hx = hp.x + ub.x * 6, hy = hp.y + ub.y * 6;
          tx = bxp + (hx - bxp) * hf; ty = byp + (hy - byp) * hf;
          if ((d.deny[M.slot] || d.gamble[j] > t || spP) && !pressing) { var um = unit(M.x, M.y, bx, by), lean = spP === 'steal' ? 3.6 : spP === 'lock' ? 2.0 : 2.6; tx = M.x + um.x * lean + (-u.x) * 0.8; ty = M.y + um.y * lean + (-u.y) * 0.8; } // denying: between him and the ball (sitting on a pointed pass: a step farther into the lane)
          if (shade[j] && !spP) { var wz = shade[j].k === 'steal' ? 0.4 : 0.5; tx += (shade[j].x - tx) * wz; ty += (shade[j].y - ty) * wz; }
          if (d.watch[j] && d.watch[j].until > t) { var W = this.op(d.watch[j].o), uw = unit(W.x, W.y, hp.x, hp.y); tx = (tx + W.x + uw.x * 3) / 2; ty = (ty + W.y + uw.y * 3) / 2; }
          if (rot[j]) { tx += (rot[j].x - tx) * rot[j].w; ty += (rot[j].y - ty) * rot[j].w; }
        }
      }
      var tau = 0.12 + (99 - D.r.diq) / 99 * 0.3, k = 1 - Math.exp(-dt / tau);
      D.tx += (clamp(tx, 1, 49) - D.tx) * k; D.ty += (clamp(ty, 1, 93) - D.ty) * k; D.sp = 0.97;
    }
    this.screens(H, zone);
  };

  Sim.prototype.applyScreen = function (D, S, U, H, zone) {
    var d = this.d, o = this.o, t = this.t;
    if ((D.imm[S.slot] || 0) > t || D === this.guardOf(S) && !zone) return;
    D.imm[S.slot] = t + 2.8;
    if (zone) { D.stun = Math.max(D.stun, 0.3); return; }
    var D2 = this.guardOf(S), onBall = H === U;
    if (onBall) { o.lastBallScreen = t; U.dribbled = true; } // he comes off a ball screen on the bounce: a shot now is a pull-up
    var rs = !!d.rule && d.rule.a === 'switch' && (d.rule.wo == null || d.rule.wo === U.slot) && (d.rule.w !== 'drive' && d.rule.w !== 'post');
    var cov = onBall ? (rs ? 'switch' : d.cover) : (d.style === 'switch' || rs ? 'switch' : 'fight');
    if (cov === 'switch' && D2 && D2 !== D) { var a = d.assign[D.slot]; d.assign[D.slot] = d.assign[D2.slot]; d.assign[D2.slot] = a; D.tx = S.x; D.ty = S.y; D2.tx = U.x; D2.ty = U.y; if (!onBall) { d.swOn = d.swOn || {}; d.swOn[U.slot] = t + 3; } this.tag(2, D2); D2.imm[S.slot] = t + 2.8; this.nScr = (this.nScr || 0) + 1; return; }
    this.nScr = (this.nScr || 0) + 1; this.tag(cov === 'trap' ? 8 : 1, D);
    if (onBall && !this.whistle && this.rand() < E.MOVSCR * clamp(1 + (72 - S.r.oiq) / 30 + (S.r.str - 78) / 60 + (D.r.diq - 75) / 60, 0.3, 2.5)) this.whistle = { at: t + 0.2, k: 'mscr', p: S.i, by: D.i, label: 'Moving screen', txt: S.name + ' is still moving when ' + D.name + ' runs into the screen. Offensive foul, moving screen.' }; // a screener who leans or slides into the man: the whistle a sharp defender sells
    if (!onBall) D.stun = Math.max(D.stun, clamp(0.15 + (S.r.str - D.r.str) / 150, 0.08, 0.42));
    else if (cov === 'drop') { D.stun = Math.max(D.stun, 0.3); if (D2) { D2.mode = 'drop'; D2.modeUntil = t + 2.4; } }
    else if (cov === 'hedge') { D.stun = Math.max(D.stun, 0.25); if (D2) { D2.mode = 'hedge'; D2.modeUntil = t + 0.9; } }
    else if (cov === 'trap') { D.stun = Math.max(D.stun, 0.2); d.dbl = { o: U.slot, until: t + 2.6 }; d.dblBy = D2 ? D2.slot : -1; }
    else if (cov === 'stay') { D.stun = Math.max(D.stun, 0.15); D.trailUntil = Math.max(D.trailUntil, t + 0.35); if (D2) { D2.mode = 'stay'; D2.modeUntil = t + 2.2; } d.stayT = t + 2.5; } // stay: nobody leaves his man. The ball's man fights over the top alone and chases, the screener's man stays attached to the screener
    else D.stun = Math.max(D.stun, 0.28);
    if (onBall && D2 && !d.covSaid && (cov === 'drop' || cov === 'hedge' || cov === 'trap' || cov === 'stay')) { d.covSaid = true; this.ev(cov === 'drop' ? D2.name + ' drops back to protect the rim. ' + U.name + ' has room to pull up.' : cov === 'hedge' ? D2.name + ' hedges out on ' + U.name + ' to slow him down, then has to get back to ' + S.name + '.' : cov === 'stay' ? D2.name + ' stays home with ' + S.name + '. ' + D.name + ' has to fight over the screen on his own.' : D2.name + ' and ' + D.name + ' trap ' + U.name + '. Someone behind them is open for a moment.', 'i'); } // say the coverage once a trip, the way a broadcaster would
    var fq = this.famQ(D, 'scr'); if (fq && this.rand2() < E.FAM * 2.4 * fq) { D.stun *= 0.5; if (onBall) D.overT = t + 1.6; else (d.lock = d.lock || {})[D.slot] = t + 2.2; if (!d.famSaid) { d.famSaid = true; this.ev(D.name + ' has seen screen after screen tonight and gets over the top of this one.', 'i'); } } // a family of actions they keep running: a smart defender sees the screen coming, as if his coach had pointed to it
  };
  // a defender who saw the screen coming (his coach pointed to it, or he has seen this action) gets over it: he loses far less
  Sim.prototype.readScreen = function (G, S, U, s0) {
    var z = this.spotFor(G, S.x, S.y, 'screen', 8), kw = !z && this.d.knows && this.o && !this.o.gen && this.d.knows[G.slot] === 1;
    if ((z || kw) && U !== this.holder()) (this.d.lock = this.d.lock || {})[G.slot] = this.t + 2.2; // off the ball: over the top and attached to his man, he top-locks him for the next couple of seconds
    else if (z || kw) G.overT = this.t + 1.6; // on the ball: he beat the screen, so the handler has no edge coming off it
    if (z) { G.stun = s0 + (G.stun - s0) * E.SCRSEE; this.spotNote(z, G, 24, G.name + ' was told to watch for that screen. He sees it coming and gets over the top' + (U ? ' to stay with ' + U.name : '') + '.', U || S); }
    else if (kw) { G.stun = s0 + (G.stun - s0) * 0.5; this.knowNote(G, S, 1); }
  };
  Sim.prototype.screens = function (H, zone) {
    var t = this.t, s, u;
    for (s = 0; s < 5; s++) {
      var S = this.op(s); if (!(S.scrUntil > t)) continue;
      for (u = 0; u < 5; u++) {
        if (u === s) continue;
        var U = this.op(u); if (pd(U, S) > 4.2 || (U.vx * U.vx + U.vy * U.vy) < 16) continue;
        var G = this.guardOf(U); if (!G || pd(G, U) > 12) continue;
        var blk = segDist(S.x, S.y, G.x, G.y, U.x, U.y), near = pd(G, S);
        if (blk > 2.7 && near > 3.2) continue; // he has a clear line to his man: the screen missed him
        var s0 = G.stun, mS = (S.r.wgt || 215) * (1 + S.r.str / 200), mG = (G.r.wgt || 215) * (1 + G.r.str / 200);
        this.applyScreen(G, S, U, H, zone);
        if (G.stun > s0) { var sq = clamp(1.15 - Math.min(blk, near) / 2.7 * 0.6, 0.5, 1.15), mf = clamp(1 + (mS - mG) / 520, 0.8, 1.3), bq = (1 + 0.14 * bg(S, 'bwl')) * (U === H ? 1 - 0.2 * bg(G, 'pkd') : (1 - 0.2 * bg(G, 'obp')) * (1 + 0.12 * bg(U, 'sli'))); G.stun = s0 + (G.stun - s0) * sq * mf * bq;
          this.readScreen(G, S, U, s0); }
      }
    }
  };

  // ---------- movement and ball ----------
  Sim.prototype.move = function (dt) {
    var t = this.t, H = this.holder(), hedged = false, self = this;
    if (H && this.d) this.defs().forEach(function (q) { if (q.mode === 'hedge' && q.modeUntil > t && pd(q, H) < 3.6) hedged = true; });
    for (var i = 0; i < 10; i++) {
      var p = this.P[i], v = (10 + p.r.spd / 99 * 6) * p.sp;
      if (p.stun > 0) { p.stun -= dt; v *= 0.2; }
      if (p === H && hedged) v *= 0.45;
      if (p.scrUntil > t) v = 0;
      var gx = p.tx, gy = p.ty;
      if (p.path) { // follow a drawn curve: waypoints first, then the end point
        if (p.path.ex !== p.tx || p.path.ey !== p.ty) p.path = null;
        else { while (p.path.pts.length && dist(p.x, p.y, p.path.pts[0][0], p.path.pts[0][1]) < 1.2) p.path.pts.shift(); if (p.path.pts.length) { gx = p.path.pts[0][0]; gy = p.path.pts[0][1]; } else p.path = null; }
      }
      if (this.d && p.team === this.defTeam && p.stun <= 0) { // a set screen is a body: go around it, and lose a step doing it
        for (var si = 0; si < 5; si++) {
          var S = this.op(si); if (!(S.scrUntil > t)) continue;
          var sx = S.x - p.x, sy = S.y - p.y, sl = Math.sqrt(sx * sx + sy * sy); if (sl > 6.5 || sl < 0.01) continue;
          var px = gx - p.x, py = gy - p.y, pl = Math.sqrt(px * px + py * py); if (pl < 2.5 || sx * px + sy * py <= 0) continue;
          if (segDist(S.x, S.y, p.x, p.y, gx, gy) > 2.5) continue;
          var cr = px * sy - py * sx, nx2 = (cr > 0 ? py : -py) / pl, ny2 = (cr > 0 ? -px : px) / pl;
          var man = this.op(this.d.assign[p.slot]), prs = man ? (this.d.ppRule[man.slot] || this.d.pp[man.slot] || this.d.press) : 'normal', hpS = hoop(this.offTeam);
          var told = !!this.spotFor(p, S.x, S.y, 'screen', 8), over = told || prs === 'tight' || prs === 'deny' || (prs !== 'sag' && man && man.r.three >= 82), c1x = S.x + nx2 * 3.2, c1y = S.y + ny2 * 3.2, c2x = S.x - nx2 * 3.2, c2y = S.y - ny2 * 3.2;
          var c1Under = dist(c1x, c1y, hpS.x, hpS.y) < dist(c2x, c2y, hpS.x, hpS.y), useC1 = over ? !c1Under : c1Under;
          gx = useC1 ? c1x : c2x; gy = useC1 ? c1y : c2y; v *= told ? 0.9 : over ? 0.74 : 0.86; break;
        }
      }
      var dx = gx - p.x, dy = gy - p.y, l0 = Math.sqrt(dx * dx + dy * dy), ox = p.x, oy = p.y;
      var lf = dist(p.x, p.y, p.tx, p.ty), want = l0 > 0.05 ? Math.min(v, Math.max(2.5, lf * 7)) : 0, ka = 1 - Math.exp(-dt / ((p.team === this.offTeam ? 0.11 : 0.09) * clamp(1.25 - p.r.spd / 250 + ((p.r.wgt || 215) - 215) / 1200, 0.75, 1.35)));
      var cs0 = Math.sqrt((p.cvx || 0) * (p.cvx || 0) + (p.cvy || 0) * (p.cvy || 0));
      if (cs0 > 6 && l0 > 0.05 && ((p.cvx * dx + p.cvy * dy) / (cs0 * l0)) < -0.2) want *= 0.5; // reversing at speed: he has to plant and stop before he can go the other way
      var wx = l0 > 0.05 ? dx / l0 * want : 0, wy = l0 > 0.05 ? dy / l0 * want : 0;
      p.cvx = (p.cvx || 0) + (wx - (p.cvx || 0)) * ka; p.cvy = (p.cvy || 0) + (wy - (p.cvy || 0)) * ka;
      var stp = Math.sqrt(p.cvx * p.cvx + p.cvy * p.cvy) * dt;
      if (l0 <= 0.05 || v === 0) { p.cvx *= 0.6; p.cvy *= 0.6; }
      else if (stp >= l0) { p.x = gx; p.y = gy; }
      else { p.x += p.cvx * dt; p.y += p.cvy * dt; }
      var l = dist(p.x, p.y, p.tx, p.ty);
      p.x = clamp(p.x, 0.8, 49.2); p.y = clamp(p.y, 0.8, 93.2);
      p.ox = ox; p.oy = oy;
      if (p.scrPending && l < 1) { p.scrPending = false; p.scrUntil = t + 2.6; }
    }
    for (var a2 = 0; a2 < 10; a2++) for (var b2 = a2 + 1; b2 < 10; b2++) { // push overlapping bodies apart; a set screener holds his ground
      var A = this.P[a2], B = this.P[b2], ddx = B.x - A.x, ddy = B.y - A.y, dd = Math.sqrt(ddx * ddx + ddy * ddy);
      if (dd >= 2.1 || dd < 0.001) continue;
      var push = (2.1 - dd) * 0.5, wa = A.scrUntil > t ? 0 : 1, wb = B.scrUntil > t ? 0 : 1; if (wa + wb === 0) continue;
      var mA = (A.r.wgt || 215) * (1 + A.r.str / 200), mB = (B.r.wgt || 215) * (1 + B.r.str / 200), fa = wa * mB, fb = wb * mA, sA = fa / (fa + fb), sB = fb / (fa + fb);
      var ux2 = ddx / dd, uy2 = ddy / dd; A.x -= ux2 * push * 2 * sA; A.y -= uy2 * push * 2 * sA; B.x += ux2 * push * 2 * sB; B.y += uy2 * push * 2 * sB;
    }
    for (i = 0; i < 10; i++) { p = this.P[i]; p.x = clamp(p.x, 0.8, 49.2); p.y = clamp(p.y, 0.8, 93.2); p.vx = (p.x - p.ox) / dt; p.vy = (p.y - p.oy) / dt; }
  };

  Sim.prototype.updBall = function () {
    var b = this.ball, f = b.fly, t = this.t;
    if (f) {
      var u = clamp((t - f.t0) / f.dur, 0, 1);
      if (f.type === 'pass') { var T = this.P[f.to]; f.tx = T.x; f.ty = T.y; }
      if (f.type === 'lost' && f.by >= 0) { f.tx = this.P[f.by].x; f.ty = this.P[f.by].y; }
      b.x = f.fx + (f.tx - f.fx) * u; b.y = f.fy + (f.ty - f.fy) * u; b.z = f.type === 'shot' ? Math.sin(u * Math.PI) * 9 + u * 3 : f.type === 'pass' ? 3 + Math.sin(u * Math.PI) * Math.min(6, dist(f.fx, f.fy, f.tx, f.ty) / 7) : 1;
      if (u >= 1) {
        if (f.type === 'lost') { this.turnover(f.txt, f.by >= 0 ? this.P[f.by] : null, f.label); }
        else if (f.type === 'pass') { b.fly = null; b.h = f.to; b.z = 0; this.P[f.to].dribbled = false; this.P[f.to].catchT = t; this.P[f.to].scanAt = t + 0.3; this.o.think = Math.max(this.o.think, 0.28); }
        else {
          var sh = this.P[f.shooter];
          this.hot = this.hot || {};
          if (f.make) {
            this.hot[sh.i] = (this.hot[sh.i] || 0) + 1; if (this.hot[sh.i] >= 2) this.tag(14, sh);
            this.score[this.offTeam] += f.pts; this.box[sh.i][0] += f.pts; this.box[sh.i][3]++; if (this.astBy >= 0) this.box[this.offTeam * 5 + this.astBy][2]++;
            var bn = f.bdg ? this.badgeNote(f.bdg, sh) : '';
            this.ev(sh.name + (f.pts === 3 ? ' hits the three' : f.label === 'dunk' ? ' throws it down' : f.label === 'at the rim' ? ' scores at the rim' : f.label === 'in the paint' ? ' scores in the paint' : ' hits the jumper') + (f.open ? ', wide open.' : f.over ? (f.over.charAt(0) === '>' ? ', right through ' + f.over.slice(1) + '.' : ' over the smaller ' + f.over + '.') : '.') + bn, 'score');
            this.finish('make', f.pts, true);
          } else {
            this.hot[sh.i] = 0;
            this.ev((f.blocked ? f.blocked + ' blocks ' + sh.name + '!' : sh.name + ' misses the ' + (f.pts === 3 ? 'three.' : f.label === 'dunk' ? 'dunk.' : f.label === 'jumper' ? 'jumper.' : 'shot ' + f.label + '.')) + (f.bdg ? this.badgeNote(f.bdg, sh) : ''), 'miss');
            // where a miss comes off (SportVU, Goldsberry 2014): longer shots carom longer, but most rebounds land within 8 feet;
            // a miss from the side kicks to the weak side a little more often than not; about one in five is a long rebound, and those stay strong side
            var hpR = hoop(this.offTeam), ox0 = f.blocked ? f.fx + (hpR.x - f.fx) * 0.25 : hpR.x, oy0 = f.blocked ? f.fy + (hpR.y - f.fy) * 0.25 : hpR.y, selfR = this;
            var sDist = dist(f.fx, f.fy, hpR.x, hpR.y), side = (f.fx - hpR.x) / Math.max(1, sDist), long = !f.blocked && this.rand() < (f.pts === 3 ? 0.26 : 0.14);
            var rrR = long ? 9 + this.rand() * 6 : f.blocked ? 3 + this.rand() * 5 : 2.5 + sDist * 0.13 + (this.rand() - 0.5) * 3.5;
            var weak = Math.abs(side) > 0.35 && !long ? (this.rand() < 0.56 ? -1 : 1) : 1, bias = side * weak * (long ? 0.8 : 0.55);
            var angR = Math.PI / 2 + (Math.asin(clamp(bias, -0.95, 0.95)) * -1) + (this.rand() - 0.5) * 1.6; // 90 degrees is straight out from the rim, toward the court
            var rbx = clamp(ox0 + Math.cos(angR) * rrR, 2, 48), rby = clamp(oy0 + Math.max(0.6, Math.sin(angR)) * rrR * (this.offTeam === 0 ? -1 : 1) * (f.blocked && this.rand() < 0.3 ? -1 : 1), 1.5, 92.5);
            b.fly = null; b.reb = { at: t + 0.72, t0: t, fx: ox0, fy: oy0, x: rbx, y: rby, z0: f.blocked ? 7 : 10 }; b.z = b.reb.z0;
            this.P.forEach(function (q) { var isOff = q.team === selfR.offTeam, inIt = isOff ? selfR.o.crash[q.slot] : !selfR.d.leak[q.slot]; if (inIt) { q.tx = q.tx + (rbx - q.tx) * 0.7; q.ty = q.ty + (rby - q.ty) * 0.7; q.sp = 1; } });
          }
        }
      }
      return;
    }
    if (b.reb) { if (b.reb.x != null) { var ur = clamp((t - b.reb.t0) / (b.reb.at - b.reb.t0), 0, 1); b.x = b.reb.fx + (b.reb.x - b.reb.fx) * ur; b.y = b.reb.fy + (b.reb.y - b.reb.fy) * ur; b.z = b.reb.z0 * (1 - ur) * (1 - ur) + Math.sin(ur * Math.PI) * 3.5 + 1; } if (t >= b.reb.at) this.resolveRebound(); return; }
    var H = this.holder();
    if (H) { b.x = H.x; b.y = H.y; b.z = 0; }
  };

  Sim.prototype.step = function (dt) {
    this.t += dt;
    if (this.ftSeq) { this.updFT(dt); return; }
    if (this.done) { this.move(dt); var H0 = this.holder(); if (H0) { this.ball.x = H0.x; this.ball.y = H0.y; } return; }
    if (!this.ball.reb && !(this.ball.fly && this.ball.fly.type === 'shot')) this.sc -= dt;
    this.updBall();
    if (this.done) return;
    if (this.whistle && this.t >= this.whistle.at) { var wh = this.whistle; this.whistle = null; if (this.offFoul(wh)) return; }
    this.updOffense(dt);
    if (this.done) return;
    var Hw = this.holder(); if (Hw && !this.ball.fly && !this.ball.reb && this.o) this.watchOpen(Hw); // after he has had his look: say why an open man was passed up
    if (!(this.ball.fly && this.ball.fly.type === 'lost')) this.updDefense(dt);
    this.move(dt);
    if (this.sc <= 0 && !this.done && !this.ball.reb && !(this.ball.fly && this.ball.fly.type === 'shot')) this.turnover('Shot clock violation.', null, 'Shot clock');
  };

  // ---------- late game: free throws on your last possession ----------
  // Fouled on your team's last possession while still behind, the free throws play out one by one. If making the last one cannot
  // tie, the shooter misses it on purpose and his team crashes for the rebound: the make, miss, putback that saves real games.
  var LANE = { d: [[-8, 7], [8, 7], [-8, 13.5], [0, 30], [8, 13.5]], o: [[-8, 10.2], [8, 10.2], [-17, 24], [17, 24]] };
  Sim.prototype.startFT = function (H, n, base) {
    var o = this.o, off = this.offTeam, k = 0, j = 0;
    H.tx = h2w(off, 0, 19).x; H.ty = h2w(off, 0, 19).y; H.sp = 0.6;
    this.offs().forEach(function (q) { if (q === H) return; var w = h2w(off, LANE.o[k][0], LANE.o[k][1]); k++; q.tx = w.x; q.ty = w.y; q.sp = 0.6; q.driving = false; q.scrUntil = 0; q.scrPending = false; q.path = null; });
    this.defs().slice().sort(function (a, b) { return b.r.reb - a.r.reb; }).forEach(function (q) { var w = h2w(off, LANE.d[j][0], LANE.d[j][1]); j++; q.tx = w.x; q.ty = w.y; q.sp = 0.6; q.stun = 0; q.mode = null; });
    o.beats = null; o.ho = null; o.opt = null; o.late = null; o.defer = null; H.driving = false; H.lay = false;
    this.ball.fly = null; this.ball.reb = null; this.ball.h = H.i;
    this.ftSeq = { s: H.i, n: n, i: 0, made: 0, base: base || 0, at: this.t + 1.8, lead: this.score[this.defTeam] - this.score[off] };
    if (!this.ftShot) this.ftShot = this.lastShot; // the first trip is the story: kept for the result even if a putback follows
  };
  Sim.prototype.updFT = function (dt) {
    var F = this.ftSeq, b = this.ball, S = this.P[F.s], off = this.offTeam, hp = hoop(off);
    this.move(dt);
    if (b.fly) { // a free throw in the air
      var u = clamp((this.t - b.fly.t0) / b.fly.dur, 0, 1); b.x = b.fly.fx + (b.fly.tx - b.fly.fx) * u; b.y = b.fly.fy + (b.fly.ty - b.fly.fy) * u; b.z = Math.sin(u * Math.PI) * 8 + u * 3;
      if (u < 1) return;
      var fl = b.fly; b.fly = null;
      if (fl.make) { this.score[off]++; this.box[S.i][0]++; F.made++; this.st.ftm++; this.ev(S.name + ' makes free throw ' + F.i + ' of ' + F.n + '.', 'score'); }
      else if (fl.on) { // missed on purpose: a live ball
        this.ev(S.name + ' misses the last one on purpose. Live ball!', 'miss');
        this.ftSeq = null; this.lastShot.ftm = F.made; this.lastShot.tank = true;
        var ang = Math.PI / 2 + (this.rand() - 0.5) * 2.2, rr = 3 + this.rand() * 4;
        b.h = -1; b.reb = { at: this.t + 0.6, t0: this.t, fx: hp.x, fy: hp.y, x: clamp(hp.x + Math.cos(ang) * rr, 2, 48), y: hp.y + Math.sin(ang) * rr * (off === 0 ? -1 : 1), z0: 10 };
        this.lateOreb = true; this.o.sel = F.lead - F.made >= 3 ? 'three' : 'bal'; this.o.nCrash = 4; for (var c = 0; c < 5; c++) this.o.crash[c] = this.op(c) !== S;
        var R = b.reb; this.P.forEach(function (q) { if (q !== S) { q.tx = q.tx + (R.x - q.tx) * 0.6; q.ty = q.ty + (R.y - q.ty) * 0.6; q.sp = 1; } });
        return;
      } else this.ev(S.name + ' misses free throw ' + F.i + ' of ' + F.n + '.', 'miss');
      F.at = this.t + 0.7;
      if (F.i >= F.n) { this.ftSeq = null; this.lastShot.ftm = F.made; this.finish('ft', F.base + F.made, true); }
      return;
    }
    b.h = S.i; b.x = S.x; b.y = S.y; b.z = 0;
    if (this.t < F.at) return;
    F.i++; this.st.fts++;
    var behind = F.lead - F.made, last = F.i === F.n, tank = last && behind - 1 >= 1 && behind <= 3; // making it cannot tie: miss it and hope for the rebound
    b.fly = { type: 'ft', fx: S.x, fy: S.y, tx: hp.x, ty: hp.y, t0: this.t, dur: 0.75, make: !tank && this.rand() < S.r.ft, on: tank };
  };

  // ---------- live calls ----------
  Sim.prototype.call = function (team, c) {
    if (this.done || !this.o) return false;
    var o = this.o, d = this.d, t = this.t, H = this.holder(), off = this.offTeam;
    if (team === off) {
      if (c.k === 'off') { o.plays = []; o.free = true; o.pendingRead = false; if (o.phase === 'reset') o.phase = 'run'; if (o.beats && !o.gen) { o.beats = null; o.think = 0.2; } o.ho = null; o.opt = null; this.ev('Play called off. Freelance.', 'call'); return true; }
      if (c.k === 'pnr') { if (c.a === c.b || c.a == null || c.b == null) return false; if (o.phase === 'adv') { o.plays = []; } if (o.phase === 'reset') o.phase = 'run'; o.liveQ = { a: c.a, b: c.b }; if (o.beats && !this.ball.fly) { o.beats = null; o.ho = null; o.opt = null; } this.tag(13, this.op(c.b)); this.ev('Coach calls a pick and roll: ' + this.op(c.a).name + ' and ' + this.op(c.b).name + '.', 'call'); return true; }
      if (c.k === 'cut') { var p = this.op(c.s); if (!p || p === H) return false; var hh = w2h(off, p.x, p.y), w = h2w(off, hh.hx > 0 ? 2.5 : -2.5, 7); p.tx = w.x; p.ty = w.y; p.sp = 1; p.scrUntil = 0; p.scrPending = false; if (!o.beats) o.think = Math.max(o.think, 0.55); this.tag(9, p); this.ev(p.name + ' cuts to the rim.', 'call'); return true; }
      return false;
    }
    if (c.k === 'match') { var k = d.assign.indexOf(c.o); if (k < 0 || c.d == null) return false; d.assign[k] = d.assign[c.d]; d.assign[c.d] = c.o; this.tag(2, this.dp(c.d)); this.ev(this.dp(c.d).name + ' switches onto ' + this.op(c.o).name + '.', 'call'); return true; }
    if (c.k === 'scheme') { var al = d.alts[c.i]; if (!al) return false; this.setScheme(al); d.shown = d.style; this.ev('Coach changes the defense: ' + (al.name || d.style) + '.', 'call'); return true; }
    if (c.k === 'double') { d.dbl = { o: c.o, until: t + 6 }; d.dblBy = -1; this.ev('Defense sends a double at ' + this.op(c.o).name + '.', 'call'); return true; }
    if (c.k === 'contest') { d.contest[c.d] = t + 3.5; this.tag(10, this.dp(c.d)); this.ev(this.dp(c.d).name + ' crowds his man.', 'call'); return true; }
    if (c.k === 'move') { d.mv[c.d] = { x: clamp(c.x, 1, 49), y: clamp(c.y, 1, 93), until: t + 3.5 }; return true; }
    if (c.k === 'watch') { d.watch[c.d] = { o: c.o, until: t + 5 }; this.tag(11, this.dp(c.d)); this.ev(this.dp(c.d).name + ' shades toward ' + this.op(c.o).name + '.', 'call'); return true; }
    if (c.k === 'steal') {
      var D = this.dp(c.d); if (!D) return false;
      if (H && !this.ball.fly && pd(D, H) < 6) {
        var ps = clamp(0.11 + (D.r.stl - H.r.hnd) / 200 + (H.driving ? 0.03 : 0), 0.03, 0.32);
        if (this.rand() < ps) { this.loseBall(D.name + ' goes for the steal and gets it!', D, 'Steal', 0, 0, 0.24); }
        else if (this.rand() < 0.15) { var made = 0; for (var q = 0; q < 2; q++) if (this.rand() < H.r.ft) made++; this.score[off] += made; this.st.fts += 2; this.st.ftm += made; this.ev(D.name + ' reaches in. Foul. ' + H.name + ' makes ' + made + ' of 2.', made ? 'score' : 'miss'); this.finish('ft', made, true); }
        else { D.stun = 1.0; this.ev(D.name + ' gambles for the steal and misses.', 'call'); }
      } else { d.gamble[c.d] = t + 2.5; this.tag(12, D); this.ev(D.name + ' jumps the passing lane.', 'call'); }
      return true;
    }
    return false;
  };

  // compact state for drawing and for sending to the other phone
  Sim.prototype.frame = function () {
    var a = [Math.round(this.sc * 10), Math.round(this.ball.x * 10), Math.round(this.ball.y * 10), Math.round(this.ball.z * 10), this.ball.h], t = this.t;
    for (var i = 0; i < 10; i++) { var p = this.P[i]; a.push(Math.round(p.x * 10), Math.round(p.y * 10), (p.scrUntil > t ? 1 : 0) + (p.stun > 0 ? 2 : 0)); }
    for (var j = 0; j < 5; j++) a.push(this.d && this.d.style !== 'zone' ? this.d.assign[j] : -1);
    a.push(this.offTeam);
    var o = this.o, ph = !o ? 0 : o.phase === 'adv' ? 0 : o.phase === 'reset' ? 1 : (o.beats && !o.gen) ? 2 : 3;
    a.push(o && (ph === 1 || ph === 2) ? o.pi : -1, o && ph === 2 ? o.bi : 0, ph);
    var tg = (this.tags || []).filter(function (q) { return t - q.t < 1.4; });
    for (var k = 0; k < 3; k++) { var q = tg[k]; a.push(q ? q.c : 0, q ? q.i : 0, q ? Math.round((t - q.t) * 10) : 0); }
    a.push(Math.round(t * 100)); // slot 53: replaced by the host's own clock before sending
    var sf = this.ball.fly && this.ball.fly.type === 'shot' && this.lastShot ? this.lastShot : null; a.push(sf ? sf.i : -1, sf ? Math.round(sf.pm * 100) : 0, sf && sf.d1 < 6 ? sf.byI : -1, sf ? Math.round(Math.min(9.9, sf.d1) * 10) : 0, sf && this.ball.fly.blocked ? 1 : 0); // a shot in the air: who took it and how good the look was
    return a;
  };

  var E = { Sim: Sim, h2w: h2w, w2h: w2h, hoop: hoop, CW: CW, CL: CL, RIMY: RIMY, BADGE_IDS: BADGE_IDS, BADGE_BASE: 0.025, TO_K: 1.6, ZC: 0.008, ZRIM: 0.014, FREE: 0.05,
    RIM0: 0.70, RIMC: 0.16, RIMK: 0.30, WALL: 0.3, TAG: 0.35, SHORT0: 0.47, MID0: 0.42, THREE0: 0.344, SKFADE: 0.9, SMOT: 0.04, CORNER: 0.085, CONTEST: 0.155, PULLUP: 0.3, FOUL_RIM: 0.28, DEEP3: 0.016, CLOSE0: 0.18, XPASS: 0.15, SWING: 1.08, SWD: 22, AND1: 0.4, TEND: 0.9, HAB3: 0.15, HABM: 0.07, KICK: 0, PLAYB: 0.1, BREAK: 1.18, CONT: 1.1, STICK: 0.25, OGATE: 0.85, OSLOPE: 0.004, OFLOOR: 0.78,
    CLOCK: 24, WALK: 3.5, LOWMAN: 1, CHARGE: 0.14, TRAVEL: 0.028, MOVSCR: 0.014, TIP: 0.4, AWAY: 0.25, STRIP: 7, FAM: 0.4, SPOTS: 3, SPOTCOST: 0.005, JUMP: 0.15, DENY: 0.08, DENYD1: 1.5, DENYRIM: 1.0, GAMBLE: 0.75, SCRSEE: 0.35, OVERPLAY: 0.09 }; // shot and foul constants, calibrated by tests/balance.js
  root.BBEngine = E;
  if (typeof module !== 'undefined') module.exports = E;
})(typeof window !== 'undefined' ? window : globalThis);
