/* Sideline: the coaching layer. No DOM. Turns a coach's few calls into engine plans, runs possessions,
   holds the computer coach and the auction. Works in the browser and in node (for tests). */
(function (root) {
  'use strict';
  var BB = root.BB, E = root.BBEngine;
  var C = {};
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function mulberry(a) { return function () { a |= 0; a = a + 0x6D2B79F5 | 0; var t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
  C.rng = mulberry;
  C.P = function (id) { return BB.players[id]; };
  C.byName = function (n) { for (var i = 0; i < BB.players.length; i++) if (BB.players[i].name === n) return BB.players[i]; return null; };
  // slot 1 to 5 runs small to big, the way a coach numbers a lineup
  C.lineup = function (ids) { return ids.slice().sort(function (a, b) { var p = C.P(a), q = C.P(b); return p.r.hgt - q.r.hgt || q.r.ply - p.r.ply || a - b; }); };
  C.ftin = function (inches) { return Math.floor(inches / 12) + '\'' + (inches % 12) + '"'; };

  // ---------- the playbook ----------
  C.PLAYS = BB.PLAYS.slice();
  C.GROUPS = [['pnr', 'Pick and roll'], ['screen', 'Screens for shooters'], ['handoff', 'Handoffs'], ['cut', 'Cuts'], ['post', 'Post-ups'], ['drive', 'One on one']];
  // the one or two jobs that decide whether a play works, so the coach can say who does them
  C.ROLES = {
    hpnr: [[0, 'Ball handler', 'handler'], [4, 'Screener', 'roller']], ppop: [[0, 'Ball handler', 'handler'], [4, 'Screener', 'popper']],
    horns: [[0, 'Ball handler', 'handler'], [3, 'Rolls', 'roller'], [4, 'Pops', 'popper']], pin: [[1, 'Shooter', 'shooter'], [4, 'Screener', 'screener']],
    flare: [[2, 'Shooter', 'shooter'], [3, 'Screener', 'screener']], dho: [[1, 'Takes the handoff', 'driver'], [4, 'Hands it off', 'screener']],
    gng: [[0, 'Cutter', 'driver'], [1, 'Passer', 'passer']], back: [[1, 'Cutter', 'driver'], [4, 'Passer', 'passer']],
    post: [[4, 'Posts up', 'post']], iso: [[2, 'Goes one on one', 'scorer']], dnk: [[0, 'Driver', 'handler']], weave: [[1, 'Ends up with it', 'driver'], [0, 'Starts it', 'handler']]
  };
  C.GROUP = { hpnr: 'pnr', ppop: 'pnr', horns: 'pnr', pin: 'screen', flare: 'screen', dho: 'handoff', weave: 'handoff', gng: 'cut', back: 'cut', post: 'post', iso: 'drive', dnk: 'drive' };
  C.KIND = { hpnr: 'pnr', ppop: 'pnr', horns: 'pnr', pin: 'screen', flare: 'screen', dho: 'drive', weave: 'drive', gng: 'cut', back: 'cut', post: 'post', iso: 'drive', dnk: 'drive' };
  var FIT = {
    handler: function (c) { return c.hdl * 0.5 + c.vis * 0.3 + c.spd * 0.2; }, roller: function (c, r) { return c.ins * 0.5 + c.pwr * 0.3 + (r.hgt - 70) * 1.2; },
    popper: function (c, r) { return c.sht * 0.6 + c.pwr * 0.2 + (r.hgt - 70) * 0.8; }, shooter: function (c) { return c.sht; },
    screener: function (c, r) { return c.pwr * 0.6 + (r.hgt - 70) * 1.5 - c.sht * 0.2; }, driver: function (c) { return c.hdl * 0.3 + c.spd * 0.3 + c.ins * 0.4; },
    passer: function (c) { return c.vis; }, post: function (c, r) { return c.ins * 0.5 + c.pwr * 0.4 + (r.hgt - 70) * 1.5; }, scorer: function (c) { return c.ins * 0.35 + c.hdl * 0.35 + c.sht * 0.3; }
  };
  // perm[playSlot] = lineup slot that does that job. Returns a play the engine can run with this lineup.
  C.remap = function (play, perm) {
    var id = true, k; for (k = 0; k < 5; k++) if (perm[k] !== k) id = false;
    if (id) return play;
    function act(a) { var b = {}; for (var key in a) b[key] = a[key]; if (b.s != null) b.s = perm[b.s]; if (b.to != null) b.to = perm[b.to]; if (b.list) b.list = b.list.map(act); return b; }
    var setup = []; for (k = 0; k < 5; k++) setup[perm[k]] = play.setup[k];
    return { id: play.id, name: play.name, note: play.note, group: play.group, setup: setup, ball: perm[play.ball || 0], beats: play.beats.map(function (bt) { return bt.map(act); }), perm: perm.slice() };
  };
  C.swapPerm = function (perm, playSlot, lineupSlot) { var p = perm.slice(), j = p.indexOf(lineupSlot); p[j] = p[playSlot]; p[playSlot] = lineupSlot; return p; };
  // put the best fitting players in the named jobs, leave everyone else where the play had them if possible
  C.fitPerm = function (playId, ids, force) {
    var roles = C.ROLES[playId] || [], perm = [-1, -1, -1, -1, -1], used = {}, k;
    roles.forEach(function (ro, ri) {
      var best = -1, bs = -1e9;
      if (force && force[ri] != null && !used[force[ri]]) best = force[ri];
      else for (k = 0; k < 5; k++) { if (used[k]) continue; var p = C.P(ids[k]), s = FIT[ro[2]](p.c, p.r); if (s > bs) { bs = s; best = k; } }
      perm[ro[0]] = best; used[best] = 1;
    });
    for (k = 0; k < 5; k++) if (perm[k] < 0 && !used[k]) { perm[k] = k; used[k] = 1; }
    for (k = 0; k < 5; k++) if (perm[k] < 0) { for (var j = 0; j < 5; j++) if (!used[j]) { perm[k] = j; used[j] = 1; break; } }
    return perm;
  };

  // ---------- defense calls ----------
  C.SCHEMES = [
    { id: 'man', name: 'Man', note: 'Everyone guards his man. You choose how to handle ball screens.' },
    { id: 'switch', name: 'Switch', note: 'Swap men on every screen, on and off the ball. Kills screens for shooters. A screen can leave a small man on a big one.' },
    { id: 'zone', name: 'Zone', note: 'Guard areas, not men. You choose the shape.' },
    { id: 'press', name: 'Pressure', note: 'Up in their jerseys, trap every ball screen. More steals and rushed passes, but your defenders get beaten off the dribble more.' }
  ];
  C.COVERS = [
    { id: 'drop', name: 'Drop', note: 'The screener\'s man drops back toward the rim. Protects the roll and the rim, but a handler who can shoot gets pull-ups, and a big who pops gets room.' },
    { id: 'hedge', name: 'Hedge', note: 'The screener\'s man jumps out at the ball, then recovers. Takes away the pull-up, but the roller and the weak side are open for a beat.' },
    { id: 'trap', name: 'Trap', note: 'Both defenders go at the ball. Gets it out of a star\'s hands and forces mistakes, but a good passer finds the four on three behind it.' },
    { id: 'stay', name: 'Stay', note: 'Nobody leaves his man. The ball\'s defender fights over the screen alone and the screener\'s man sticks to the screener. No open shooters and no free roll, but the ball handler gets a step on a man chasing him.' }
  ];
  C.ZONES = [
    { id: 'z23', name: '2-3', note: 'Three along the baseline. The best rim protection and it smothers cuts. Softest against a pick and roll at the top and one on one drives.', spots: [[-9, 21], [9, 21], [-13, 9.5], [13, 9.5], [0, 8]] },
    { id: 'z32', name: '3-2', note: 'Three across the arc. Takes away shooters coming off screens. Soft inside: pick and pop, drive and kick and post-ups hurt it.', spots: [[0, 27], [-11, 19], [11, 19], [-8, 8], [8, 8]] },
    { id: 'z131', name: '1-3-1', note: 'One up top, three across the middle, one under the rim. Clogs passing lanes and cuts. Soft against ball screens and drives.', spots: [[0, 26], [-14, 17], [14, 17], [0, 15], [0, 6]] },
    { id: 'box1', name: 'Box and 1', note: 'Four in a box, and your best perimeter defender chases one man everywhere. For a team with one scorer you cannot guard.', spots: [[-8, 17], [8, 17], [-7, 7], [7, 7]] }
  ];
  C.FOCUS = [{ id: 'dbl', name: 'Double him', note: 'Send a second defender whenever he has the ball. Someone else is open.' },
    { id: 'deny', name: 'Deny him', note: 'Stay between him and the ball so he cannot catch it. A hard cut behind can beat it.' },
    { id: 'sag', name: 'Sag off him', note: 'Back off and dare him to shoot. His defender helps in the paint.' }];
  function byId(list, id) { for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i]; return list[0]; }
  C.byId = byId;
  // call: { sch, match: [offense slot each defender guards], focus: null | { k, s }, cover, zone, chase }. defIds lets Box and 1 pick the chaser.
  C.defPlan = function (call, defIds) {
    var pd = { match: (call.match || [0, 1, 2, 3, 4]).slice(), after: 'box', pp: {} }, f = call.focus;
    if (call.sch === 'switch') { pd.style = 'switch'; pd.cover = 'switch'; pd.press = 'normal'; pd.help = 'help'; }
    else if (call.sch === 'zone') {
      var Z = byId(C.ZONES, call.zone || 'z23'); pd.style = 'zone'; pd.press = 'normal'; pd.help = 'help';
      if (Z.id === 'box1') { // slots run small to big, so the box fills guards first; the chaser is the best perimeter defender
        var ch = 0, k, n = 0, spots = [], man = {}; if (defIds) for (k = 1; k < 5; k++) if (C.P(defIds[k]).c.per > C.P(defIds[ch]).c.per) ch = k;
        for (k = 0; k < 5; k++) spots[k] = k === ch ? [0, 24] : Z.spots[n++]; man[ch] = call.chase == null ? 0 : call.chase; pd.zone = { spots: spots, man: man };
      } else pd.zone = { spots: Z.spots };
      var zc = call.zsp && call.zsp[Z.id]; // the coach dragged his zone into his own shape
      if (Array.isArray(zc) && zc.length === pd.zone.spots.length) pd.zone.spots = pd.zone.spots.map(function (p, j) { var q = zc[j]; return q && isFinite(q[0]) && isFinite(q[1]) ? [clamp(+q[0], -23, 23), clamp(+q[1], 3, 32)] : p; });
    }
    else if (call.sch === 'press') { pd.style = 'man'; pd.cover = 'trap'; pd.press = 'tight'; pd.help = 'help'; }
    else { pd.style = 'man'; pd.cover = call.cover || 'drop'; pd.press = 'normal'; pd.help = 'help'; }
    if (f && f.s != null && call.sch !== 'zone') { if (f.k === 'dbl') pd.dbl = f.s; else if (f.k === 'deny') pd.pp[f.s] = 'deny'; else if (f.k === 'sag') pd.pp[f.s] = 'sag'; }
    if (call.late === 'no3') { pd.style = 'switch'; pd.cover = 'switch'; pd.zone = null; pd.dbl = null; for (var s0 = 0; s0 < 5; s0++) pd.pp[s0] = 'tight'; pd.noThree = true; } // switch everything and stay attached to shooters: a layup does not beat you
    pd.lk = C.lookOf(call); if (call.free) pd.free = call.free;
    pd.spots = C.cleanSpots(call.pts);
    return pd;
  };
  // the coach's pointers: up to three spots on the floor, each one of three kinds. Guidance his smart defenders act on, not orders
  C.SPOTS = [{ id: 'screen', name: 'Screen', long: 'Watch for a screen', note: 'Tell them a screen is coming here. The man it is set on looks for it and gets over the top.' },
    { id: 'deny', name: 'Spot', long: 'Fight for this spot', note: 'Tell them to take this spot away. Catches, cuts and shots here are harder, but the man up on it is easier to drive by.' },
    { id: 'steal', name: 'Steal', long: 'Jump the pass here', note: 'Tell them to sit on any pass thrown here. More steals, but if he jumps it and misses, his man is open.' }];
  C.cleanSpots = function (L) { return (Array.isArray(L) ? L : []).filter(function (z) { return z && (z.k === 'screen' || z.k === 'deny' || z.k === 'steal') && isFinite(z.x) && isFinite(z.y); }).slice(0, 3).map(function (z) { return { k: z.k, x: clamp(Math.round(+z.x * 2) / 2, -24, 24), y: clamp(Math.round(+z.y * 2) / 2, 1, 44) }; }); };
  C.callText = function (call, offIds) {
    var f = call.focus, t = byId(C.SCHEMES, call.sch).name;
    if (call.sch === 'zone') { var Z = byId(C.ZONES, call.zone || 'z23'); t = Z.name + (Z.id === 'box1' ? '' : ' zone') + (Z.id === 'box1' && offIds ? ' on ' + C.P(offIds[call.chase || 0]).tag : ''); }
    else if (call.sch === 'man' && call.cover && call.cover !== 'drop') t += ' (' + byId(C.COVERS, call.cover).name.toLowerCase() + ')';
    if (call.late === 'no3') return 'No threes: switch everything';
    if (f && f.s != null && call.sch !== 'zone' && offIds) t += ', ' + (f.k === 'dbl' ? 'doubled ' : f.k === 'deny' ? 'denied ' : 'sagged off ') + C.P(offIds[f.s]).tag;
    return t;
  };
  // the eight looks the computer chooses between, and the coach's table is measured against
  C.LOOKS = [{ sch: 'man', cover: 'drop' }, { sch: 'man', cover: 'hedge' }, { sch: 'man', cover: 'trap' }, { sch: 'switch' }, { sch: 'zone', zone: 'z23' }, { sch: 'zone', zone: 'z32' }, { sch: 'zone', zone: 'z131' }, { sch: 'press' }, { sch: 'man', cover: 'stay' }]; // stay came last, so the older eight keep their numbers in saved games
  C.lookOf = function (call) { for (var i = 0; i < C.LOOKS.length; i++) { var L = C.LOOKS[i]; if (L.sch === call.sch && (L.sch !== 'man' || L.cover === (call.cover || 'drop')) && (L.sch !== 'zone' || L.zone === (call.zone === 'box1' ? 'z23' : call.zone || 'z23'))) return i; } return 0; };
  // how well defender d can guard attacker o
  function cover(d, o) {
    var tp = (o.c.sht + o.c.hdl) / 2, ti = o.c.ins + (o.r.hgt - 78) * 1.5 + (o.c.pwr - 70) * 0.3, sp = clamp((tp - ti + 20) / 40, 0.15, 0.85);
    return sp * (d.c.per + 0.3 * (d.c.spd - o.c.spd)) + (1 - sp) * (d.c.rmd * 0.6 + d.c.pwr * 0.4 + 2 * (d.r.hgt - o.r.hgt)) - (o.r.hgt - d.r.hgt > 4 ? 8 : 0);
  }
  var PERMS = (function () { var out = []; (function rec(a, rest) { if (!rest.length) { out.push(a); return; } rest.forEach(function (x, i) { rec(a.concat([x]), rest.slice(0, i).concat(rest.slice(i + 1))); }); })([], [0, 1, 2, 3, 4]); return out; })();
  C.bestMatch = function (defIds, offIds, hot) { // hot: points each attacker has scored, so the best defender goes to the man who is hurting you
    var D = defIds.map(C.P), O = offIds.map(C.P), best = null, bs = -1e9;
    PERMS.forEach(function (pm) { var s = 0; for (var j = 0; j < 5; j++) s += cover(D[j], O[pm[j]]) * (O[pm[j]].r.ovr - 68 + (hot ? hot[pm[j]] * 1.5 : 0)); if (s > bs) { bs = s; best = pm; } });
    return best.slice();
  };
  // the edges a coach would point at. Positive = the attacker's advantage.
  C.edge = function (o, d) {
    var out = [], q = (o.c.hdl * 0.6 + o.c.spd * 0.4) - (d.c.per * 0.65 + d.c.spd * 0.35), hd = o.r.hgt - d.r.hgt, pw = o.c.pwr - d.c.pwr;
    if (q >= 14) out.push(['quicker', 1]); else if (q <= -6) out.push(['locked up', -1]);
    if (hd >= 4 || (hd >= 2 && pw >= 14)) out.push(['bigger', 1]); else if (hd <= -5) out.push(['smaller', -1]);
    return out;
  };

  // ---------- running a possession ----------
  // G: { teams: [[ids],[ids]], off, score, hist, hot, clutch }
  function simOf(G, seed, opt) {
    var sim = new E.Sim([G.teams[0].map(C.P), G.teams[1].map(C.P)], seed);
    sim.score = G.score.slice(); sim.hot = {}; if (G.hot) for (var k in G.hot) sim.hot[k] = G.hot[k];
    sim.clutch = !!G.clutch; sim.lastOwn = !!G.total && G.pos >= G.total - 2; if (opt && opt.sharp) sim.sharp = opt.sharp; sim.begin(G.off);
    return sim;
  }
  C.STYLES = [{ id: 'motion', name: 'Motion', note: 'Pass, cut, screen away. Everyone touches it and the open man shoots.' }, { id: 'pnr', name: 'Pick and roll', note: 'Your go-to man gets a ball screen and makes the read.' },
    { id: 'iso', name: 'Isolation', note: 'Clear out and let your go-to man beat his defender.' }, { id: 'post', name: 'Post up', note: 'Throw it to your go-to man on the block.' }];
  C.offPlan = function (play, G, noRead, fb) {
    var po = { style: fb && fb.style ? fb.style : 'motion', plays: play ? [play] : [], read: 0, fresh: false }; if (fb && fb.focus != null && po.style !== 'motion') po.focus = fb.focus;
    if (fb && fb.need3) { po.sel = 'three'; po.need3 = true; }
    var sh = fb && fb.shot; if (sh === 'try2') po.sel = 'two'; else if (sh === 'try3') po.sel = 'three'; else if (sh === 'must2') { po.sel = 'two'; po.must = 2; po.need3 = false; } else if (sh === 'must3') { po.sel = 'three'; po.must = 3; } // the coach's shot call
    if (fb && fb.free) po.free = fb.free; // stick to it, normal, or freedom
    if (play && G && G.hist && !noRead) {
      var mine = G.hist.filter(function (h) { return h.off === G.off; }), last = mine.slice(-3), n = 0, ever = false, sg = C.sig(play);
      last.forEach(function (h) { if (C.likeness(h, play, sg) >= 0.6) n++; }); mine.forEach(function (h) { if (C.likeness(h, play, sg) >= 0.5) ever = true; }); // the same play, or the same action with one cut changed
      po.read = Math.min(2, n); po.fresh = !ever;
    }
    return po;
  };
  function outcome(sim, off, pre) {
    var dn = sim.done, ls = sim.ftShot || sim.lastShot || null, pts = sim.score[off] - pre, tr = sim.trace && sim.trace[0];
    var xp = !ls ? 0 : ls.foul ? (ls.and1 ? ls.pts + ls.xpf : ls.xpf) : ls.pm * (ls.type === 'three' ? 3 : 2); // what the final look was worth on average: the part of the result that was the call, not the luck
    var bx = []; (sim.box || []).forEach(function (r, i) { [0, 1, 2, 5, 7].forEach(function (c, j) { if (r[c]) bx.push([i, j, r[c]]); }); }); // the box score of this trip: [player index, stat (pts reb ast stl blk), count]
    var S = (sim.st && sim.st.shots) || [], ff = [S.length, 0, 0, sim.st ? sim.st.fts : 0, sim.st ? sim.st.oreb : 0, sim.st ? sim.st.dreb : 0, dn.type === 'to' ? 1 : 0]; S.forEach(function (s) { if (s.make) { ff[1]++; if (s.type === 'three') ff[2]++; } }); // the four factors of this trip: FGA, FGM, 3PM, FTA, offensive and defensive boards, turnover
    return { ff: ff, bx: bx, pts: pts, type: dn.type, label: dn.label || '', who: ls ? ls.i : -1, xp: Math.round(xp * 100) / 100, shot: ls ? { at: ls.at || null, type: ls.type, pm: Math.round(ls.pm * 100), d1: Math.round(ls.d1 * 10) / 10, op: ls.open != null ? Math.round(ls.open * 100) : null, nr: ls.nr || '', dr: ls.dr != null ? Math.round(ls.dr * 10) / 10 : null, bt: !!ls.beaten, by: ls.by, foul: !!ls.foul, and1: !!ls.and1, tank: !!ls.tank, fta: ls.fta || 0, ftm: ls.ftm || 0 } : null,
      why: tr && tr.why ? tr.why : '', score: sim.score.slice(), hot: sim.hot || {} };
  }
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
  function jac(A, B) {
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
    function grab() { frames.push(sim.frame().join(',')); while (seen < sim.events.length) { log.push([frames.length - 1, sim.events[seen].txt, sim.events[seen].kind]); seen++; } }
    sim.startPossession(G.off, po, pd); grab();
    while (!sim.done && g++ < 3600) { sim.step(1 / 60); if (g % 4 === 0) grab(); }
    if (!sim.done) sim.finish('to', 0, true);
    for (k = 0; k < 44; k++) { sim.step(1 / 60); if (k % 4 === 0) grab(); }
    var out = outcome(sim, G.off, pre); out.frames = frames; out.log = log; out.off = G.off;
    return out;
  };

  // ---------- the computer coach ----------
  // lvl 0 easy, 1 normal, 2 hard. It never sees the call you are making now: only the rosters and what you have already done.
  // What each play is worth against each look, in points per possession. Measured with matrix.js (900 possessions a cell, random teams).
  C.TABLE = { hpnr: [1.26, 1.35, 1.13, 1.33, 1.39, 1.37, 1.41, 1.07, 1.30], ppop: [1.09, 1.09, 1.23, 1.14, 1.26, 1.16, 1.24, 1.06, 1.23], horns: [1.20, 1.28, 1.21, 1.23, 1.43, 1.44, 1.36, 0.94, 1.38], pin: [1.33, 1.33, 1.33, 1.09, 1.32, 1.15, 1.18, 1.08, 1.33], flare: [1.13, 1.13, 1.13, 1.11, 1.27, 1.25, 1.19, 1.09, 1.13], dho: [1.18, 1.07, 1.02, 1.17, 1.41, 1.27, 1.25, 0.99, 1.13], weave: [1.13, 1.08, 1.11, 1.09, 1.37, 1.31, 1.23, 0.98, 1.12], gng: [1.30, 1.30, 1.30, 1.30, 1.40, 1.33, 1.27, 1.36, 1.30], back: [1.37, 1.37, 1.37, 1.37, 1.30, 1.34, 1.29, 1.30, 1.37], post: [1.23, 1.23, 1.23, 1.23, 1.09, 1.18, 1.17, 1.15, 1.23], iso: [1.09, 1.09, 1.09, 1.09, 1.29, 1.17, 1.17, 1.00, 1.09], dnk: [1.19, 1.19, 1.19, 1.18, 1.41, 1.32, 1.21, 1.11, 1.19] };
  var KTAB = { pnr: [1.18, 1.24, 1.19, 1.23, 1.36, 1.32, 1.34, 1.02, 1.30], screen: [1.23, 1.23, 1.23, 1.10, 1.29, 1.20, 1.19, 1.08, 1.23], drive: [1.15, 1.11, 1.10, 1.13, 1.37, 1.27, 1.21, 1.02, 1.13], cut: [1.33, 1.33, 1.33, 1.33, 1.35, 1.33, 1.28, 1.33, 1.33], post: [1.23, 1.23, 1.23, 1.23, 1.09, 1.18, 1.17, 1.15, 1.23] };
  var BASE = [1.21, 1.21, 1.20, 1.19, 1.33, 1.27, 1.25, 1.09, 1.23];
  // what kind of play a drawn play is, so the computer can react to it the way it reacts to the playbook
  C.kindOf = function (play) {
    if (C.KIND[play.id]) return C.KIND[play.id];
    var scr = 0, drv = 0, post = 0, cut = 0, sh = 0; (play.beats || []).forEach(function (bt) { bt.forEach(function (a) { if (a.k === 'scr') scr++; else if (a.k === 'drv' || a.k === 'lay') { drv++; if (a.post) post++; } else if (a.k === 'mv' && a.y < 11) cut++; else if (a.k === 'sh') sh++; }); });
    return post ? 'post' : scr && drv ? 'pnr' : scr ? 'screen' : cut ? 'cut' : 'drive';
  };
  function quickEdge(o, d) { return (o.c.hdl * 0.6 + o.c.spd * 0.4) - (d.c.per * 0.65 + d.c.spd * 0.35); }
  function sizeEdge(o, d) { return (o.c.ins + o.c.pwr * 0.5 + o.r.hgt * 2) - (d.c.rmd + d.c.pwr * 0.5 + d.r.hgt * 2); }
  function guardFor(match, slot) { var j = match.indexOf(slot); return j < 0 ? slot : j; }
  // how much this group of players adds to (or takes off) a play's usual value, given who is likely guarding them
  function fitBonus(playId, perm, O, D, match) {
    var ro = C.ROLES[playId] || [], kind = C.KIND[playId], a = ro[0] ? O[perm[ro[0][0]]] : O[0], b = ro[1] ? O[perm[ro[1][0]]] : null, da = D[guardFor(match, ro[0] ? perm[ro[0][0]] : 0)];
    if (kind === 'pnr') return 0.004 * (quickEdge(a, da) - 8) + 0.003 * ((b ? (ro[1][2] === 'popper' ? b.c.sht : b.c.ins) : 80) - 80) + 0.002 * (a.c.vis - 82);
    if (kind === 'screen') return 0.012 * (a.c.sht - 83);
    if (kind === 'post') return 0.004 * (sizeEdge(a, da) - 6);
    if (kind === 'cut') return 0.004 * (a.c.spd - da.c.spd) + 0.003 * (a.c.ins - 78) + 0.002 * ((b ? b.c.vis : 80) - 80);
    return 0.005 * (quickEdge(a, da) - 8) + 0.003 * (a.c.ins - 80);
  }
  function lookOdds(calls) { // what look is coming, judged from the last few
    var n = C.LOOKS.length, w = [], k; for (k = 0; k < n; k++) w.push(calls && calls.length ? 0.05 : 1 / n);
    if (calls && calls.length) { var wt = 0.6; for (k = calls.length - 1; k >= 0 && k >= calls.length - 3; k--) { w[C.lookOf(calls[k])] += wt; wt /= 2; } }
    var t = 0; w.forEach(function (x) { t += x; }); return w.map(function (x) { return x / t; });
  }
  // the last possession of the game: who leads, and by how much (from the defense's side)
  C.lateSpot = function (G) { var fin = !!G && G.total > 0 && G.pos === G.total - 1; return { final: fin, lead: G ? G.score[1 - G.off] - G.score[G.off] : 0 }; };
  C.KINDS = ['pnr', 'screen', 'drive', 'cut', 'post'];
  // what the offense is likely to run next: a prior from its roster, then what it has actually run (a scouting report)
  C.kindOdds = function (G, team, lvl) {
    var O = G.teams[1 - team].map(C.P), w = {}, k, t = 0;
    var hdl = 0, sht = 0, big = 0, spd = 0; O.forEach(function (p) { hdl = Math.max(hdl, p.c.hdl); sht += p.c.sht / 5; big = Math.max(big, p.c.ins + (p.r.hgt - 80) * 2); spd += p.c.spd / 5; });
    w.pnr = 1 + clamp((hdl - 85) * 0.06, -0.4, 0.6); w.screen = 1 + clamp((sht - 78) * 0.06, -0.4, 0.6); w.drive = 1 + clamp((hdl - 85) * 0.04, -0.3, 0.4); w.cut = 0.8 + clamp((spd - 78) * 0.04, -0.3, 0.3); w.post = 0.5 + clamp((big - 88) * 0.05, -0.3, 0.6);
    var theirs = (G.hist || []).filter(function (h) { return h.off === 1 - team; }).slice(-6), r = lvl === 2 ? 1.5 : 1.15;
    theirs.forEach(function (h, i) { if (w[h.kind] != null) w[h.kind] += (lvl === 2 ? 1.4 : 1) * Math.pow(r, i - theirs.length + 1); });
    for (k in w) t += w[k]; for (k in w) w[k] /= t;
    return w;
  };
  // the computer coach's pointers: when one of their last three trips ran an action he has now seen at least twice, he points his
  // defense at its screen and at the spot it was drawn to get the ball to (sometimes telling them to jump that pass instead)
  C.aiSpots = function (theirs, lvl, rand) {
    if (!lvl || !theirs.length) return [];
    var best = null, bf = 0; theirs.slice(-3).forEach(function (h) { if (!h.sig || !h.keys || !h.keys.length) return; var f = 0, age = 0;
      for (var i = theirs.length - 1; i >= 0; i--) { f += Math.max(0, (C.likeSig(theirs[i].sig, h.sig) - 0.4) / 0.6) * Math.pow(0.8, age); age++; }
      if (f > bf) { bf = f; best = h; } });
    var out = [];
    if (best && bf >= 1.5 && rand() < (lvl === 2 ? 0.85 : 0.5)) out = best.keys.slice(0, lvl === 2 ? 2 : 1).map(function (k) { return { k: k[0] === 'deny' && Math.hypot(k[1], k[2] - 5.25) > 12 && rand() < 0.35 ? 'steal' : k[0], x: k[1], y: k[2] }; }); // never gamble on a pass at the rim
    // a shooter who keeps scoring from the same spot: tell them to fight him for it
    var made = theirs.slice(-4).filter(function (h) { return h.at && h.pts >= 2 && Math.hypot(h.at[0], h.at[1] - 5.25) > 9; }), hotAt = null;
    made.forEach(function (a, i) { made.forEach(function (b, j) { if (j > i && a.whoSlot === b.whoSlot && Math.hypot(a.at[0] - b.at[0], a.at[1] - b.at[1]) < 7) hotAt = [(a.at[0] + b.at[0]) / 2, (a.at[1] + b.at[1]) / 2]; }); });
    if (hotAt && out.length < 3 && !out.some(function (z) { return Math.hypot(z.x - hotAt[0], z.y - hotAt[1]) < 6; }) && rand() < (lvl === 2 ? 0.9 : 0.5)) out.push({ k: 'deny', x: hotAt[0], y: hotAt[1] });
    return C.cleanSpots(out);
  };
  C.aiDef = function (G, team, lvl, rand) {
    var defIds = G.teams[team], offIds = G.teams[1 - team], O = offIds.map(C.P), D = defIds.map(C.P), k;
    var call = { sch: 'man', cover: 'drop', match: [0, 1, 2, 3, 4], focus: null };
    if (lvl === 0) { if (rand() < 0.2) { call.sch = 'zone'; call.zone = 'z23'; } return call; }
    var theirs = (G.hist || []).filter(function (h) { return h.off === 1 - team; }), n = C.LOOKS.length;
    var pts = [0, 0, 0, 0, 0]; theirs.forEach(function (h) { if (h.whoSlot >= 0 && h.pts > 0) pts[h.whoSlot] += h.pts; });
    call.match = C.bestMatch(defIds, offIds, lvl === 2 ? pts : null); // a hard coach puts his best defender on whoever is hurting him
    // expected points against each look: the scouting report on what they run, times what each kind of play is worth against that look
    var odds = C.kindOdds(G, team, lvl), exp = [];
    for (k = 0; k < n; k++) { var v = 0; for (var kd in odds) v += odds[kd] * (KTAB[kd] || KTAB.drive)[k]; exp.push(v); }
    // roster read: shooters punish zones, a tall front line makes switching cost more, good ball handlers beat pressure
    var avgS = 0, avgH = 0, hmin = 99, hmax = 0; O.forEach(function (p) { avgS += p.c.sht / 5; avgH += (p.c.hdl + p.c.vis) / 10; }); D.forEach(function (p) { hmin = Math.min(hmin, p.r.hgt); hmax = Math.max(hmax, p.r.hgt); });
    var zs = clamp((avgS - 78) * 0.012, -0.08, 0.1);
    for (k = 4; k <= 7; k++) exp[k] += 0.08; exp[7] += 0.1; /* full-court pressure for a whole trip is rarer still: it costs legs and fouls */ // a coach's habit: man to man is home, a zone or full pressure is a change-up (NBA teams play zone on only a few percent of possessions)
    exp[4] += zs; exp[6] += zs; exp[5] -= zs * 0.5; exp[3] += clamp(((hmax - hmin) - 8) * 0.01, -0.05, 0.08); exp[7] += clamp((avgH - 80) * 0.012, -0.07, 0.08);
    // scheme to personnel, the way a real staff picks its ball-screen coverage: drop off a handler who cannot punish it from mid-range
    // or three, show against a downhill driver, trap the star who will not give it up, and stay home with everyone against a team of shooters
    var hh = O[0]; O.forEach(function (p) { if (p.c.hdl + p.c.vis > hh.c.hdl + hh.c.vis) hh = p; });
    var bg2 = O.slice().sort(function (a, b) { return b.r.hgt - a.r.hgt; }).slice(0, 2), pop = Math.max(bg2[0].r.three, bg2[1].r.three), dbig = D.slice().sort(function (a, b) { return b.r.hgt - a.r.hgt; })[0];
    var pull = Math.max(hh.r.mid, hh.r.three), pw = 0.5 + odds.pnr; // the more ball screens they run, the more the coverage matters
    exp[0] += pw * (clamp((pull - 82) * 0.007, -0.05, 0.08) + clamp((pop - 76) * 0.004, -0.02, 0.05) - clamp((dbig.r.rim - 75) * 0.003, -0.03, 0.05));
    exp[1] += pw * (clamp((70 - dbig.r.spd) * 0.004, -0.03, 0.06) - clamp((hh.r.ins - 82) * 0.003, -0.02, 0.04));
    exp[2] += pw * (clamp((hh.c.vis - 84) * 0.007, -0.06, 0.07) - clamp((hh.r.ovr - 88) * 0.006, -0.03, 0.05));
    exp[8] += pw * (clamp((Math.max(hh.c.hdl, hh.c.spd) - 84) * 0.005, -0.03, 0.05) - clamp((avgS - 79) * 0.005, -0.03, 0.04)); // stay home against a team of shooters; not against a handler who beats his man off the screen
    // do not become predictable: a look they have just seen, and scored on, is worth less the next time
    var own = (G.calls && G.calls[team]) || [], run = 0; if (own.length) { var li = C.lookOf(own[own.length - 1]); for (k = own.length - 1; k >= 0 && C.lookOf(own[k]) === li; k--) run++; var lastH = theirs[theirs.length - 1]; exp[li] += 0.035 * run + (lastH && lastH.pts ? 0.03 * lastH.pts : -0.02); }
    // pick by softmax: the best look most often, a close second sometimes, so a human cannot simply read the computer
    var tau = lvl === 2 ? 0.03 : 0.06, mn = Math.min.apply(null, exp), wts = exp.map(function (v) { return Math.exp(-(v - mn) / tau); }), tw = 0; wts.forEach(function (x) { tw += x; });
    var roll = rand() * tw, best = 0; for (k = 0; k < n; k++) { roll -= wts[k]; if (roll <= 0) { best = k; break; } }
    var L = C.LOOKS[best]; call.sch = L.sch; if (L.cover) call.cover = L.cover; if (L.zone) call.zone = L.zone;
    // one man to take away: whoever is hurting us, or a non shooter to help off
    var star = 0, worst = 0; for (k = 1; k < 5; k++) { if (O[k].r.ovr + pts[k] * 2 > O[star].r.ovr + pts[star] * 2) star = k; if (O[k].c.sht < O[worst].c.sht) worst = k; }
    if (call.sch === 'zone' && lvl === 2 && pts[star] >= 7 && rand() < 0.5) { call.zone = 'box1'; call.chase = star; }
    var foci = [];
    if (O[star].r.ovr >= 90 || pts[star] >= 5) foci.push({ k: pts[star] >= 6 && O[star].c.vis < 86 && O[star].r.ovr >= 93 ? 'dbl' : 'deny', s: star });
    if (O[worst].c.sht <= 66 && worst !== star) foci.push({ k: 'sag', s: worst });
    if (call.sch !== 'zone' && foci.length && rand() < (lvl === 2 ? 0.75 : 0.45)) call.focus = pts[star] >= 5 || rand() < 0.5 ? foci[0] : foci[foci.length - 1];
    // scouting the actions: a play (or the same action with a cut changed) they keep running gets pointed out to the defense
    var pts0 = C.aiSpots(theirs, lvl, rand); if (pts0.length) call.pts = pts0;
    // the last possession, ahead: take the three away. Up three, a hard coach fouls when they have a shooter who can tie it
    var ls = C.lateSpot(G);
    if (ls.final && ls.lead >= 2 && ls.lead <= 3) { call.late = 'no3'; call.focus = null; }
    return call;
  };
  // what the computer falls back on when its play is stopped
  C.aiFallback = function (ids) {
    var O = ids.map(C.P), h = 0, b = 0, k; for (k = 1; k < 5; k++) { if (O[k].c.hdl + O[k].c.vis > O[h].c.hdl + O[h].c.vis) h = k; if (FIT.post(O[k].c, O[k].r) > FIT.post(O[b].c, O[b].r)) b = k; }
    if (O[h].c.hdl >= 88) return { style: 'pnr', focus: h }; if (O[b].c.ins >= 86 && O[b].r.hgt >= 82) return { style: 'post', focus: b }; return { style: 'motion' };
  };
  // returns { base, play (ready for the engine), perm, fb }
  C.aiOff = function (G, team, lvl, rand, theirCalls) {
    var ids = G.teams[team], plays = C.PLAYS, cands = [], k, O = ids.map(C.P), D = G.teams[1 - team].map(C.P), n = C.LOOKS.length, fb = lvl ? C.aiFallback(ids) : { style: 'motion' };
    if (lvl === 0) { var p0 = plays[Math.floor(rand() * plays.length)], f0 = C.fitPerm(p0.id, ids); return { base: p0, play: C.remap(p0, f0), perm: f0, fb: fb }; }
    plays.forEach(function (p) {
      cands.push([p, C.fitPerm(p.id, ids)]);
      if (lvl === 2) { // also try the next two men in the lead job: this is how it finds a mismatch
        var ro = (C.ROLES[p.id] || [])[0]; if (!ro) return;
        var order = [0, 1, 2, 3, 4].sort(function (a, b) { return FIT[ro[2]](O[b].c, O[b].r) - FIT[ro[2]](O[a].c, O[a].r); });
        for (k = 1; k < 3; k++) cands.push([p, C.fitPerm(p.id, ids, [order[k]])]);
      }
    });
    var lastC = theirCalls && theirCalls.length ? theirCalls[theirCalls.length - 1] : null, match = lastC && lastC.match ? lastC.match : C.bestMatch(G.teams[1 - team], ids);
    var odds = lookOdds(null); if (lvl === 2) { var ho = lookOdds(theirCalls); odds = odds.map(function (u, i) { return u * 0.75 + ho[i] * 0.25; }); } // a good coach changes looks, so the last one is only a hint
    var mine = (G.hist || []).filter(function (h) { return h.off === team; }).slice(-3), best = null, bs = -1e9;
    cands.forEach(function (cd) {
      var row = C.TABLE[cd[0].id], v = 0; for (k = 0; k < n; k++) v += odds[k] * row[k];
      v += fitBonus(cd[0].id, cd[1], O, D, match) * (lvl === 2 ? 1 : 0.6);
      var fo = lastC && lastC.focus, ro0 = (C.ROLES[cd[0].id] || [])[0], lead = ro0 ? cd[1][ro0[0]] : -1; // do not run the play straight at the man they are taking away
      if (fo && fo.s === lead) v += fo.k === 'deny' ? (cd[0].id === 'back' ? 0.08 : -0.12) : fo.k === 'dbl' ? -0.06 : (ro0[2] === 'shooter' ? 0.03 : -0.03);
      mine.forEach(function (h, hi) { if (h.pid === cd[0].id) v -= 0.09; else if (C.KIND[h.pid] === C.KIND[cd[0].id]) v -= 0.05 * Math.pow(0.8, mine.length - 1 - hi); }); // a defense that has seen it is waiting for it: rotate the calls, and the kind of action too (the recent ones count most)
      v += ({ pnr: 0.03, screen: 0.01, drive: 0.04, cut: -0.05, post: -0.04 })[C.KIND[cd[0].id]] || 0; // a coach's habit, like man on defense: an NBA offense lives in the pick and roll, and a cut or a post-up is a counter, not the whole playbook (cuts are about 6% of NBA plays, post-ups about 5%, isolations and handoffs about 15%)
      v += (rand() - 0.5) * (lvl === 2 ? 0.1 : 0.3);
      if (v > bs) { bs = v; best = { base: cd[0], play: C.remap(cd[0], cd[1]), perm: cd[1], fb: fb }; }
    });
    var ls = C.lateSpot(G); if (ls.final && ls.lead >= 3) best.fb = Object.assign({}, best.fb, { need3: true }); // down three with the last ball: only a three will do
    return best;
  };

  // ---------- the auction ----------
  // $20 each, three rounds: four guards, four forwards, two big men. Each round has as many strong players as weaker ones.
  // Both coaches bid in secret on every player in the round. Each coach leaves a round with half of it: two guards, two forwards, one big.
  // High bid takes the player and pays. On a tie the coach with more money left takes him.
  C.CASH = 20; C.ROUNDS = 3; C.RNAME = ['Guards', 'Forwards', 'Big men'];
  function groupOf(p) { return p.pos === 'C' || (p.pos === 'PF' && p.r.hgt >= 82) ? 2 : p.pos === 'PG' || p.pos === 'SG' ? 0 : 1; }
  C.groupOf = groupOf;
  // Strength bands. The pool grew from 70 to 150 players on Dec 1 2026, but dealt teams and auction blocks keep the same strength as before:
  // each pick takes a rating drawn from the original pool's band (its top 30 percent, or its bottom half) and then a random player with
  // that rating (or the nearest one). So the matchups play the same, and the bigger pool shows up as variety. tests/feel.js guards it.
  var REF = [
    { hi: [97, 95, 93, 92, 92, 91, 90, 88, 88, 86], lo: [83, 82, 82, 82, 81, 81, 81, 81, 80, 80, 79, 79, 78, 78, 76, 76, 73] },
    { hi: [92, 91, 89, 89, 87, 87, 85], lo: [83, 83, 82, 82, 82, 81, 80, 78, 78, 78, 75, 73] },
    { hi: [98, 97, 95, 90], lo: [86, 85, 85, 83, 79, 75], all: [98, 97, 95, 90, 88, 87, 86, 85, 85, 83, 79, 75] }];
  function band(L, ref, rand, taken) {
    var t = ref[Math.floor(rand() * ref.length)], best = 1e9, c = [];
    L.forEach(function (p) { if (taken.indexOf(p) >= 0) return; var dd = Math.abs(p.r.ovr - t); if (dd < best) { best = dd; c = [p]; } else if (dd === best) c.push(p); });
    var p = c[Math.floor(rand() * c.length)]; taken.push(p); return p;
  }
  function group(g) { return BB.players.filter(function (p) { return groupOf(p) === g; }).sort(function (x, y) { return y.r.ovr - x.r.ovr || x.id - y.id; }); }
  function pools(rand) { // for each group: half strong, half weaker
    return [0, 1, 2].map(function (g) {
      var L = group(g), n = g === 2 ? 1 : 2, taken = [], out = [], k;
      for (k = 0; k < n; k++) out.push(band(L, REF[g].hi, rand, taken));
      for (k = 0; k < n; k++) out.push(band(L, REF[g].lo, rand, taken));
      return out.sort(function (x, y) { return y.r.ovr - x.r.ovr; });
    });
  }
  C.aucNew = function (seed) {
    var P = pools(mulberry(seed));
    return { lots: P.map(function (L) { return L.map(function (p) { return p.id; }); }), block: [].concat.apply([], P).map(function (p) { return p.id; }), sold: {}, round: 1, cash: [C.CASH, C.CASH], own: [[], []], last: null, done: false, seed: seed };
  };
  C.aucOpen = function (A) { return A.done ? [] : A.lots[A.round - 1].slice(); };
  C.aucQuota = function (A) { return A.lots[Math.min(A.round, C.ROUNDS) - 1].length / 2; };
  C.aucCheck = function (A, team, bids) {
    var sum = 0, open = C.aucOpen(A);
    for (var id in bids) { var v = bids[id]; if (!v) continue; if (v !== Math.floor(v) || v < 0 || open.indexOf(+id) < 0) return 'Bad bid.'; sum += v; }
    if (sum > A.cash[team]) return 'That is $' + sum + '. You have $' + A.cash[team] + '.';
    return '';
  };
  C.aucResolve = function (A, bids) {
    var rand = mulberry(A.seed + A.round * 7919), open = C.aucOpen(A), q = open.length / 2, got = [0, 0], res = [], cash = A.cash.slice();
    function b(t, id) { return (bids[t] && bids[t][id]) || 0; }
    // the most wanted player is settled first; once a coach has his share of the round, the rest go to the other coach at his own bid
    open.slice().sort(function (x, y) { return Math.max(b(0, y), b(1, y)) - Math.max(b(0, x), b(1, x)) || (b(0, y) + b(1, y)) - (b(0, x) + b(1, x)); }).forEach(function (id) {
      var b0 = b(0, id), b1 = b(1, id), tie = b0 === b1, to = b0 > b1 ? 0 : b1 > b0 ? 1 : cash[0] > cash[1] ? 0 : cash[1] > cash[0] ? 1 : (rand() < 0.5 ? 0 : 1), forced = false;
      if (got[to] >= q) { to = 1 - to; forced = true; }
      var price = Math.min(to ? b1 : b0, A.cash[to]); A.sold[id] = to; A.own[to].push(id); A.cash[to] -= price; got[to]++;
      res.push({ id: id, b: [b0, b1], to: to, tie: tie && !forced, forced: forced, price: price });
    });
    A.last = res; A.round++; if (A.round > C.ROUNDS) A.done = true;
    return res;
  };
  C.aiBids = function (A, team, lvl, rand) {
    var open = C.aucOpen(A).map(C.P), cash = A.cash[team], bids = {}, q = open.length / 2, last = A.round >= C.ROUNDS;
    // how much of what is left to spend now: about what this round's share of a team is worth, with a coach's own temperament
    var share = last ? 1 : A.round === 1 ? 0.42 + rand() * 0.16 : 0.62 + rand() * 0.2, budget = Math.round(cash * share), v = open.map(function (p) { return Math.pow(Math.max(1, p.r.ovr - 72), 1.6) * (0.85 + rand() * (lvl === 0 ? 0.7 : 0.3)); });
    var order = open.map(function (p, i) { return i; }).sort(function (x, y) { return v[y] - v[x]; }), tot = 0, k; for (k = 0; k < q; k++) tot += v[order[k]];
    var left = budget; for (k = 0; k < q; k++) { var bid = k === q - 1 ? left : Math.round(budget * v[order[k]] / tot); bid = Math.max(0, Math.min(left, bid)); bids[open[order[k]].id] = bid; left -= bid; }
    if (lvl > 0) for (k = q; k < open.length; k++) { var ex = Math.min(cash - budget, last ? 0 : 1 + Math.floor(rand() * 2)); if (ex > 0) bids[open[order[k]].id] = ex; } // never leave a player on the block for nothing
    return bids;
  };
  // skip the auction: two teams with two guards, two forwards and a big each, matched position by position
  C.deal = function (seed) {
    var rand = mulberry(seed), t = [[], []], sum = [0, 0];
    [0, 1, 2].forEach(function (g) { // a player and his nearest neighbour in the ranking are dealt as a pair, one to each team: a strong pair and a weaker pair of guards and forwards, one pair of bigs
      var L = group(g), taken = [];
      (g === 2 ? [REF[2].all] : [REF[g].hi, REF[g].lo]).forEach(function (ref) {
        var a = band(L, ref, rand, taken), i = L.indexOf(a), up = L[i - 1], dn = L[i + 1];
        if (up && taken.indexOf(up) >= 0) up = null; if (dn && taken.indexOf(dn) >= 0) dn = null;
        var b = !up ? dn : !dn ? up : (a.r.ovr - dn.r.ovr <= up.r.ovr - a.r.ovr ? dn : up); taken.push(b);
        var hi = sum[0] < sum[1] ? 0 : sum[1] < sum[0] ? 1 : (rand() < 0.5 ? 0 : 1), x = a.r.ovr >= b.r.ovr ? a : b, y = x === a ? b : a;
        t[hi].push(x.id); t[1 - hi].push(y.id); sum[hi] += x.r.ovr; sum[1 - hi] += y.r.ovr;
      });
    });
    return [C.lineup(t[0]), C.lineup(t[1])];
  };

  // ---------- real NBA teams ----------
  // A team's five: its two best guards, two best forwards and best big man by overall, from the players in the pool.
  // If it is short at a spot, its next best player fills in. A team with fewer than five players in the pool cannot be picked.
  C.TEAMNAME = { ATL: 'Atlanta Hawks', BOS: 'Boston Celtics', BRK: 'Brooklyn Nets', CHI: 'Chicago Bulls', CHO: 'Charlotte Hornets', CLE: 'Cleveland Cavaliers', DAL: 'Dallas Mavericks',
    DEN: 'Denver Nuggets', DET: 'Detroit Pistons', GSW: 'Golden State Warriors', HOU: 'Houston Rockets', IND: 'Indiana Pacers', LAC: 'LA Clippers', LAL: 'Los Angeles Lakers',
    MEM: 'Memphis Grizzlies', MIA: 'Miami Heat', MIL: 'Milwaukee Bucks', MIN: 'Minnesota Timberwolves', NOP: 'New Orleans Pelicans', NYK: 'New York Knicks', OKC: 'Oklahoma City Thunder',
    ORL: 'Orlando Magic', PHI: 'Philadelphia 76ers', PHO: 'Phoenix Suns', POR: 'Portland Trail Blazers', SAC: 'Sacramento Kings', SAS: 'San Antonio Spurs', TOR: 'Toronto Raptors',
    UTA: 'Utah Jazz', WAS: 'Washington Wizards' };
  C.starters = function (code) {
    var L = BB.players.filter(function (p) { return p.team === code; }).sort(function (x, y) { return y.r.ovr - x.r.ovr || x.id - y.id; }), pick = [], need = [2, 2, 1];
    if (L.length < 5) return null;
    [0, 1, 2].forEach(function (g) { L.filter(function (p) { return groupOf(p) === g; }).slice(0, need[g]).forEach(function (p) { pick.push(p); }); });
    L.forEach(function (p) { if (pick.length < 5 && pick.indexOf(p) < 0) pick.push(p); });
    return C.lineup(pick.map(function (p) { return p.id; }));
  };
  C.realTeams = function () { // every team that can field five, A to Z, with its five's average overall
    return Object.keys(C.TEAMNAME).map(function (code) { var ids = C.starters(code); return ids && { code: code, name: C.TEAMNAME[code], ids: ids, ovr: Math.round(ids.reduce(function (s, id) { return s + C.P(id).r.ovr; }, 0) / 5) }; })
      .filter(Boolean).sort(function (a, b) { return a.name < b.name ? -1 : 1; });
  };

  root.Coach = C;
  if (typeof module !== 'undefined') module.exports = C;
})(typeof window !== 'undefined' ? window : globalThis);
