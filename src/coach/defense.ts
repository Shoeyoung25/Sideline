// @ts-nocheck
// Copyright (c) 2026 Shuyang Fei. All rights reserved. Not licensed for use, copying or distribution; see LICENSE.
/* coach.js: defense calls (split from coach.js). */
import { C, clamp } from './core';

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
export function byId(list, id) { for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i]; return list[0]; }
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
export function cover(d, o) {
  var tp = (o.c.sht + o.c.hdl) / 2, ti = o.c.ins + (o.r.hgt - 78) * 1.5 + (o.c.pwr - 70) * 0.3, sp = clamp((tp - ti + 20) / 40, 0.15, 0.85);
  return sp * (d.c.per + 0.3 * (d.c.spd - o.c.spd)) + (1 - sp) * (d.c.rmd * 0.6 + d.c.pwr * 0.4 + 2 * (d.r.hgt - o.r.hgt)) - (o.r.hgt - d.r.hgt > 4 ? 8 : 0);
}
export var PERMS = (function () { var out = []; (function rec(a, rest) { if (!rest.length) { out.push(a); return; } rest.forEach(function (x, i) { rec(a.concat([x]), rest.slice(0, i).concat(rest.slice(i + 1))); }); })([], [0, 1, 2, 3, 4]); return out; })();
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
