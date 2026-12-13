// @ts-nocheck
// Copyright (c) 2026 Shuyang Fei. All rights reserved. Not licensed for use, copying or distribution; see LICENSE.
/* data.js: the player card, the playbook and the defensive looks (split from data.js). */
import { BB, cl } from './players';
import { CLUTCH } from './badges';

// ---------- the player card ----------
// The game runs on nine ratings and a height. Everything above (season stats, 2K attributes) is only how those nine are worked out.
// After this block the engine's finer ratings are plain functions of the nine, so what the card shows is all there is.
BB.CARD = [['ins', 'Inside', 'Scores at the rim and in the paint.'], ['sht', 'Shooting', 'Jump shots, threes above all.'], ['hdl', 'Handle', 'Beats his man off the dribble.'],
  ['vis', 'Vision', 'Passing and reading the floor.'], ['per', 'Perimeter D', 'Guards the ball and contests jumpers.'], ['rmd', 'Rim D', 'Protects the basket.'],
  ['rbd', 'Rebound', 'Wins the ball off the glass.'], ['spd', 'Speed', 'Gets there first.'], ['pwr', 'Strength', 'Holds his ground, sets hard screens.']];
// A trait is one loud thing a player does. At most two each. n is how many hold it per 70 players, so traits stay as rare as the pool grows. The last entry is the set of engine effects it switches on.
BB.TRAITS = [
  { id: 'sniper', name: 'Sniper', note: 'Deadly on catch and shoot threes, even with a hand in his face.', fx: { saf: 4, ded: 4, cor: 3, lim: 3, sli: 3 }, n: 9 },
  { id: 'creator', name: 'Shot Creator', note: 'Makes jumpers off the dribble that other players miss.', fx: { arc: 4, smo: 4, ded: 3, mini: 3 }, n: 8 },
  { id: 'slasher', name: 'Slasher', note: 'Explosive first step: beats his man to the paint.', fx: { ank: 4, lit: 4, unp: 3 }, n: 8 },
  { id: 'finisher', name: 'Finisher', note: 'Scores at the rim through contact and over shot blockers.', fx: { lmx: 4, phy: 4, pos: 3, ris: 3, aer: 3 }, n: 8 },
  { id: 'post', name: 'Post Scorer', note: 'Backs his man down and scores on the block.', fx: { pph: 4, hok: 4, pfp: 4 }, n: 6 },
  { id: 'general', name: 'Floor General', note: 'Threads passes through traffic. Teammates shoot better off his pass.', fx: { dim: 4, vv: 4, bail: 4, flg: 4, pnr: 3 }, n: 8 },
  { id: 'lockdown', name: 'Lockdown', note: 'Stays in front of his man and smothers jump shots.', fx: { cha: 4, sea: 4, abr: 4, glv: 3, int: 3, pkd: 3, obp: 3 }, n: 9 },
  { id: 'rim', name: 'Rim Protector', note: 'Erases shots at the basket.', fx: { pat: 4, wal: 4, hfd: 4, pld: 3 }, n: 7 },
  { id: 'glass', name: 'Glass Cleaner', note: 'Owns the boards at both ends.', fx: { box: 4, cra: 4, clo: 3, brk: 3 }, n: 7 },
  { id: 'clutch', name: 'Clutch', note: 'Better when the shot clock is dying and on the last possessions of a close game.', fx: { clu: 4 }, n: 6 }
];
BB.TRAIT = {}; BB.TRAITS.forEach(function (t) { BB.TRAIT[t.id] = t; });
(function simplify(list) {
  var score = {
    sniper: function (r) { return r.three; }, creator: function (r) { return Math.min(r.three * 0.5 + r.mid * 0.5, r.hnd + 2); },
    slasher: function (r) { return r.hnd * 0.5 + r.spd * 0.5 + (r.ins - 75) * 0.2; }, finisher: function (r) { return r.ins + (r.vert - 75) * 0.1; },
    post: function (r) { return r.hgt >= 80 ? r.ins * 0.5 + r.str * 0.5 : 0; }, general: function (r) { return r.pas * 0.6 + r.oiq * 0.4; },
    lockdown: function (r) { return r.pd; }, rim: function (r) { return r.rim * 0.65 + r.blk * 0.35; }, glass: function (r) { return r.reb; },
    clutch: function (r, p) { return (CLUTCH[p.name] || 0) * 10 + r.cmp; }
  };
  var got = {}; // player id -> [[rank, trait id]]
  BB.TRAITS.forEach(function (t) {
    list.slice().sort(function (a, b) { return score[t.id](b.r, b) - score[t.id](a.r, a) || a.id - b.id; }).slice(0, Math.round(t.n * list.length / 70)).forEach(function (p, k) { (got[p.id] = got[p.id] || []).push([k / t.n, t.id]); });
  });
  function mean(k) { return list.reduce(function (s, p) { return s + p.r[k]; }, 0) / list.length; }
  var m = {}; ['mid', 'three', 'pas', 'oiq', 'pd', 'stl', 'rim', 'blk', 'diq', 'str', 'wgt'].forEach(function (k) { m[k] = mean(k); });
  var pub = list.map(function (p) { var r = p.r; return { ins: r.ins, sht: cl(r.three * 0.7 + r.mid * 0.3), hdl: r.hnd, vis: cl(r.pas * 0.6 + r.oiq * 0.4), per: cl(r.pd * 0.8 + r.stl * 0.2), rmd: cl(r.rim * 0.65 + r.blk * 0.35), rbd: r.reb, spd: r.spd, pwr: r.str }; });
  function pm(k) { return pub.reduce(function (s, c) { return s + c[k]; }, 0) / pub.length; }
  var M = { sht: pm('sht'), vis: pm('vis'), per: pm('per'), rmd: pm('rmd'), pwr: pm('pwr') };
  // Vision on the card is one number, but reading the floor is three skills: judging the options (IQ), noticing the open man (vision)
  // and getting the ball to him (passing). Each player's profile comes from his 2K27 passing and IQ attributes, as an offset of up to
  // 10 points around his card Vision, so the card's level is unchanged and the shape is real.
  var RD = { iq: function (k) { return k.siq * 0.6 + k.piq * 0.4; }, see: function (k) { return k.vis * 0.7 + k.piq * 0.3; }, pas: function (k) { return k.pa * 0.7 + k.piq * 0.3; } }, RS = {};
  Object.keys(RD).forEach(function (x) { var a = list.filter(function (p) { return p.k; }).map(function (p) { return RD[x](p.k); }), mn = a.reduce(function (s, v) { return s + v; }, 0) / (a.length || 1); RS[x] = [mn, Math.sqrt(a.reduce(function (s, v) { return s + (v - mn) * (v - mn); }, 0) / (a.length || 1)) || 1]; });
  function rdShape(p) { if (!p.k) return { iq: 0, see: 0, pas: 0 }; var z = {}, mz = 0; Object.keys(RD).forEach(function (x) { z[x] = (RD[x](p.k) - RS[x][0]) / RS[x][1]; mz += z[x] / 3; }); var o = {}; Object.keys(RD).forEach(function (x) { o[x] = Math.round(Math.max(-10, Math.min(10, 6 * (z[x] - mz)))); }); return o; }
  list.forEach(function (p, i) {
    var r = p.r, c = pub[i]; p.c = c;
    r.ins = c.ins; r.three = cl(c.sht + m.three - M.sht); r.mid = cl(c.sht + m.mid - M.sht); r.hnd = c.hdl;
    var sh = rdShape(p); c.rd = { iq: cl(c.vis + sh.iq), see: cl(c.vis + sh.see), pas: cl(c.vis + sh.pas) }; // shown on the player sheet under Vision
    r.pas = cl(c.vis + sh.pas + m.pas - M.vis); r.vis = cl(c.vis + sh.see + m.pas - M.vis); r.oiq = cl(c.vis + sh.iq + m.oiq - M.vis); r.pd = cl(c.per + m.pd - M.per); r.stl = cl(c.per + m.stl - M.per);
    r.rim = cl(c.rmd + m.rim - M.rmd); r.blk = cl(c.rmd + m.blk - M.rmd); r.diq = cl(Math.max(c.per + m.pd - M.per, c.rmd + m.rim - M.rmd) + m.diq - (m.pd + m.rim) / 2 - 6);
    r.reb = c.rbd; r.spd = c.spd; r.str = c.pwr; r.cmp = 78; r.vert = 75; r.wgt = Math.round(m.wgt + (c.pwr - M.pwr) * 2.2);
    r.ft = Math.max(0.5, Math.min(0.93, (0.6 + (c.sht - 60) * 0.008) * 0.4 + (p.s.ft || 0.75) * 0.6 + 0.05)); r.ftr = Math.round(r.ft * 100); r.fta = Math.max(0, Math.min(10, (c.ins - 68) / 3)); // free throws: this season's real FT% (small samples, so blended with his shooting)
    r.ply = Math.round(r.hnd * 0.5 + r.pas * 0.5);
    p.traits = (got[p.id] || []).sort(function (a, b) { return a[0] - b[0]; }).slice(0, 2).map(function (x) { return x[1]; });
    r.b = {}; r.tn = {};
    p.traits.forEach(function (id) { var t = BB.TRAIT[id]; for (var fx in t.fx) { if (!(r.b[fx] >= t.fx[fx])) r.b[fx] = t.fx[fx]; r.tn[fx] = t.name; } });
    p.val = Math.max(1, Math.round(Math.pow(Math.max(0, r.ovr - 74) / 23, 1.7) * 13 + p.traits.length * 0.4)); // what he is roughly worth at auction, in dollars
  });
})(BB.players);
// disambiguate shared last names for court labels
(function () {
  var seen = {};
  BB.players.forEach(function (p) { seen[p.last] = (seen[p.last] || 0) + 1; });
  BB.players.forEach(function (p) { p.tag = seen[p.last] > 1 ? p.name.charAt(0) + '. ' + p.last : p.last; });
})();

// Half-court coordinates: x from -25 (left) to 25 (right), y = feet from the baseline. Hoop at (0, 5.25).
BB.FORM = {
  '5 out': [[0, 30], [-18.5, 22], [18.5, 22], [-22.5, 6.5], [22.5, 6.5]],
  '4 out 1 in': [[0, 30], [-18.5, 22], [18.5, 22], [22.5, 6.5], [-7.5, 9.5]],
  'Horns': [[0, 31], [-22.5, 6.5], [22.5, 6.5], [-8, 20], [8, 20]],
  'High screen': [[0, 31], [-19, 21], [22.5, 6.5], [-22.5, 6.5], [7, 19]]
};

export function A(k, s, x, y) { return k === 'pass' ? { k: k, s: s, to: x } : k === 'sh' ? { k: k, s: s } : { k: k, s: s, x: x, y: y }; }

// Preloaded plays. Slots 0-4 are lineup spots 1-5. A play that ends without a shot hands over to a read.
BB.PLAYS = [
  { id: 'hpnr', name: 'High pick and roll', group: 'Pick and roll', note: '5 screens for 1 at the top, then rolls to the rim.',
    setup: BB.FORM['High screen'], ball: 0,
    beats: [[A('scr', 4, 3.5, 29)], [A('drv', 0, 9, 17), A('mv', 4, -1.5, 8), { k: 'opt', s: 0, list: [{ k: 'lay' }, { k: 'pass', to: 4 }, { k: 'sh' }] }]] },
  { id: 'ppop', name: 'Pick and pop', group: 'Pick and roll', note: '5 screens for 1, then steps out for a jumper.',
    setup: BB.FORM['High screen'], ball: 0,
    beats: [[A('scr', 4, 3.5, 29)], [A('drv', 0, 10, 18), A('mv', 4, -9, 27)]] },
  { id: 'horns', name: 'Horns', group: 'Pick and roll', note: 'Bigs at both elbows. 4 screens and rolls, 5 pops.',
    setup: BB.FORM['Horns'], ball: 0,
    beats: [[A('scr', 3, -3.5, 29)], [A('drv', 0, -9, 17), A('mv', 3, 1.5, 8), A('mv', 4, 7, 27), { k: 'opt', s: 0, list: [{ k: 'pass', to: 3 }, { k: 'pass', to: 4 }, { k: 'lay' }, { k: 'sh' }] }]] },
  { id: 'pin', name: 'Pin down', group: 'Off-ball screens', note: '5 screens down for 2, who comes up to the wing for a shot.',
    setup: [[0, 30], [-22.5, 6.5], [18.5, 22], [22.5, 6.5], [-12, 14]], ball: 0,
    beats: [[A('scr', 4, -18, 11)], [A('mv', 1, -17, 23.5)], [A('pass', 0, 1)], [A('sh', 1)]] },
  { id: 'flare', name: 'Flare screen', group: 'Off-ball screens', note: '4 screens away from the ball and 3 fades to the corner side for a three.',
    setup: [[-8, 30], [-20, 20], [10, 28], [16, 20], [-7.5, 9.5]], ball: 0,
    beats: [[A('scr', 3, 13, 25)], [A('mv', 2, 21, 17)], [A('pass', 0, 2)], [A('sh', 2)]] },
  { id: 'dho', name: 'Handoff', group: 'Handoffs', note: '1 passes to 5 at the elbow. 2 takes the handoff and goes straight to the rim in one step.',
    setup: [[0, 31], [19, 21], [-22.5, 6.5], [22.5, 6.5], [7, 21]], ball: 0,
    beats: [[A('pass', 0, 4), A('mv', 0, -14, 26)], [{ k: 'ho', s: 4, to: 1, w: [[14, 26]] }, { k: 'lay', s: 1, x: 1.5, y: 6.5, w: [[3, 15]] }], [A('mv', 4, 3, 7.5), { k: 'opt', s: 1, list: [{ k: 'pass', to: 4 }, { k: 'pass', to: 3 }, { k: 'pass', to: 0 }, { k: 'sh' }] }]] },
  { id: 'weave', name: 'Handoff weave', group: 'Handoffs', note: 'Two handoffs across the top to get a guard going downhill.',
    setup: [[-10, 29], [10, 29], [-22.5, 6.5], [22.5, 6.5], [0, 18]], ball: 0,
    beats: [[{ k: 'drv', s: 0, x: 0, y: 28 }], [{ k: 'ho', s: 0, to: 1, w: [[6, 32]] }, { k: 'drv', s: 1, x: -5, y: 11, w: [[-8, 26]] }, A('mv', 4, 6, 8), { k: 'opt', s: 1, list: [{ k: 'lay' }, { k: 'pass', to: 4 }, { k: 'pass', to: 2 }, { k: 'sh' }] }]] },
  { id: 'gng', name: 'Give and go', group: 'Cuts', note: '1 passes to the wing and cuts hard to the rim for the return pass.',
    setup: BB.FORM['5 out'], ball: 0,
    beats: [[A('pass', 0, 1), A('mv', 0, -2, 7)], [A('pass', 1, 0), A('sh', 0)]] },
  { id: 'back', name: 'Backdoor', group: 'Cuts', note: '2 steps out toward the ball, then cuts behind his defender.',
    setup: [[4, 31], [-19, 22], [18.5, 22], [22.5, 6.5], [-7, 19]], ball: 0,
    beats: [[A('pass', 0, 4), A('mv', 1, -21, 26)], [A('mv', 1, -3, 6.5)], [A('pass', 4, 1)], [A('sh', 1)]] },
  { id: 'post', name: 'Post entry', group: 'Post', note: 'Ball goes to 5 on the block. He works on his man, the rest space out.',
    setup: BB.FORM['4 out 1 in'], ball: 0,
    beats: [[A('pass', 0, 1)], [A('pass', 1, 4), A('mv', 0, 12, 27)], [{ k: 'drv', s: 4, x: -3, y: 6.5, post: 1 }]] },
  { id: 'iso', name: 'Clear out', group: 'Isolation', note: 'Everyone clears to one side and 3 goes one on one.',
    setup: [[8, 31], [22.5, 6.5], [-17, 23], [22, 17], [9, 6.5]], ball: 0,
    beats: [[A('pass', 0, 2), A('mv', 0, 16, 27)], [A('drv', 2, -4, 10), { k: 'opt', s: 2, list: [{ k: 'lay' }, { k: 'pass', to: 0 }, { k: 'pass', to: 3 }, { k: 'sh' }] }]] },
  { id: 'dnk', name: 'Drive and kick', group: 'Isolation', note: '1 attacks the paint from the top with four shooters spaced.',
    setup: BB.FORM['5 out'], ball: 0,
    beats: [[A('drv', 0, 2, 11), { k: 'opt', s: 0, list: [{ k: 'lay' }, { k: 'pass', to: 1 }, { k: 'pass', to: 2 }, { k: 'pass', to: 3 }] }]] }
];
BB.GROUPS = ['Pick and roll', 'Off-ball screens', 'Handoffs', 'Cuts', 'Post', 'Isolation'];

// Concepts that can be dropped into a custom play. a and b are slots, st is the state at the insert point.
BB.CONCEPTS = [
  { id: 'pnr', name: 'Pick and roll', pick: ['Ball handler', 'Screener'], make: function (a, b, st) {
      var p = st.pos[a], side = p[0] >= 0 ? -1 : 1;
      return [[A('scr', b, p[0] + side * 3.5, p[1] - 1.5)], [A('drv', a, p[0] * 0.3 + side * 8, Math.max(12, p[1] - 13)), A('mv', b, -side * 1.5, 8)]]; } },
  { id: 'pop', name: 'Pick and pop', pick: ['Ball handler', 'Screener'], make: function (a, b, st) {
      var p = st.pos[a], side = p[0] >= 0 ? -1 : 1;
      return [[A('scr', b, p[0] + side * 3.5, p[1] - 1.5)], [A('drv', a, p[0] * 0.3 + side * 9, Math.max(13, p[1] - 12)), A('mv', b, p[0] - side * 9, 27)]]; } },
  { id: 'pin', name: 'Pin down', pick: ['Shooter', 'Screener'], make: function (a, b, st) {
      var p = st.pos[a], out = [[A('scr', b, p[0] * 0.85, p[1] + 5)], [A('mv', a, p[0] * 0.8, Math.min(26, p[1] + 16))]];
      if (st.ball !== a && st.ball !== b) out.push([A('pass', st.ball, a)]);
      return out; } },
  { id: 'dho', name: 'Handoff', pick: ['Receiver', 'Passer with the ball'], make: function (a, b) {
      return [[{ k: 'ho', s: b, to: a }]]; } },
  { id: 'gng', name: 'Give and go', pick: ['Passer with the ball', 'Receiver'], make: function (a, b) {
      return [[A('pass', a, b), A('mv', a, 2, 7)], [A('pass', b, a)]]; } },
  { id: 'back', name: 'Backdoor cut', pick: ['Cutter', 'Passer with the ball'], make: function (a, b, st) {
      var p = st.pos[a];
      return [[A('mv', a, p[0] * 1.05, p[1] + 4)], [A('mv', a, p[0] > 0 ? 3 : -3, 6.5)], [A('pass', b, a)]]; } }
];

BB.OFF_STYLES = [
  { id: 'motion', name: 'Motion', note: 'Pass, cut, screen away, take the open shot.' },
  { id: 'pnr', name: 'Pick and roll', note: 'A handler and a screener attack, three space out.' },
  { id: 'iso', name: 'Isolation', note: 'Clear out and let one scorer work.' },
  { id: 'post', name: 'Post up', note: 'Feed the big down low, play inside out.' },
  { id: 'dnk', name: 'Drive and kick', note: 'Attack the paint, kick out to shooters.' }
];
BB.DEF_STYLES = [
  { id: 'man', name: 'Man', note: 'Everyone guards his matchup.' },
  { id: 'switch', name: 'Switch all', note: 'Swap matchups on every screen. No open shots, but mismatches.' },
  { id: 'zone', name: '2-3 zone', note: 'Pack the paint. Stops drives and post ups, gives up threes.' },
  { id: 'mix', name: 'Mix it up', note: 'A different look each possession, picked at random.' }
];
