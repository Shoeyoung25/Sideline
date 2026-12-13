// @ts-nocheck
// Copyright (c) 2026 Shuyang Fei. All rights reserved. Not licensed for use, copying or distribution; see LICENSE.
/* data.js: badges (split from data.js). */
import { BB, BPM, RAW, cl, k27, rate } from './players';

// ---------- badges ----------
// Tier 1 Bronze, 2 Silver, 3 Gold, 4 Hall of Fame. The 2K badges use NBA 2K27's own names and its published tier requirements
// (the MyPLAYER builder thresholds), applied to each player's 2K27 attributes. 2K does not publish badge lists for real players.
// The Sideline traits are this game's own: situations 2K has no badge for. Their rules are written out below.
// [id, name, group, what it does in this game, rule]. Rule: {a: [[attr, bronze, silver, gold, hof], ...] all must pass, o: [...] any may pass, min/max: height in inches}
export var BDEF = [
  ['ded', 'Deadeye', 'Shooting', 'A hand in his face takes less off his jump shot.', { o: [['mid', 65, 85, 92, 99], ['thr', 65, 85, 92, 99]] }],
  ['lim', 'Limitless Range', 'Shooting', 'Deep threes cost him far less.', { a: [['thr', 83, 89, 93, 99]] }],
  ['mini', 'Mini Marksman', 'Shooting', 'Shoots over taller defenders.', { o: [['mid', 60, 79, 94, 99], ['thr', 60, 79, 94, 99]], max: 76 }],
  ['saf', 'Set and Fire', 'Shooting', 'Better on catch and shoot threes.', { a: [['thr', 60, 78, 89, 97]] }],
  ['arc', 'Arc Cadence', 'Shooting', 'Better on threes off the dribble.', { a: [['thr', 70, 86, 91, 98]], max: 83 }],
  ['stm', 'Static Middy', 'Shooting', 'Better on standstill mid-range shots.', { a: [['mid', 55, 75, 85, 95]] }],
  ['smo', 'Smooth Operator', 'Shooting', 'Better on mid-range pull-ups.', { a: [['mid', 70, 87, 93, 99]] }],
  ['pfp', 'Post Fade Phenom', 'Shooting', 'Better on jumpers out of the post.', { a: [['mid', 60, 71, 84, 91], ['pc', 55, 74, 84, 93]] }],
  ['flo', 'Float Game', 'Finishing', 'Better on floaters and short shots in the paint.', { a: [['fin', 72, 84, 91, 96]] }],
  ['lmx', 'Layup Mixmaster', 'Finishing', 'Finishes around a rim protector.', { a: [['lay', 70, 83, 90, 99]], max: 84 }],
  ['pai', 'Paint Prodigy', 'Finishing', 'Quick scores on the catch in the paint.', { a: [['fin', 70, 85, 90, 96]], min: 75 }],
  ['phy', 'Physical Finisher', 'Finishing', 'Finishes through contact and draws more fouls.', { a: [['lay', 60, 80, 90, 96], ['str', 60, 70, 80, 90]] }],
  ['pph', 'Post Powerhouse', 'Finishing', 'Backs his man down more often.', { a: [['pc', 60, 75, 85, 95], ['str', 65, 79, 86, 95]], min: 77 }],
  ['hok', 'Hook Specialist', 'Finishing', 'Better on shots out of a post-up.', { a: [['cls', 60, 75, 87, 94], ['pc', 55, 65, 80, 90]] }],
  ['pos', 'Posterizer', 'Finishing', 'Finishes on top of a defender off the drive and is harder to block.', { a: [['ddk', 73, 87, 93, 99], ['vert', 65, 75, 80, 90]] }],
  ['ris', 'Rise Up', 'Finishing', 'Goes straight up at the rim on the catch.', { a: [['sdk', 60, 81, 90, 99], ['vert', 55, 62, 66, 70]], min: 77 }],
  ['aer', 'Aerial Wizard', 'Finishing', 'Better on putbacks and passes caught on the move at the rim.', { o: [['ddk', 60, 70, 80, 94], ['sdk', 60, 70, 80, 93]] }],
  ['ank', 'Ankle Assassin', 'Playmaking', 'Beats his man off the dribble more often.', { a: [['bh', 75, 86, 93, 96]], max: 82 }],
  ['dim', 'Dimer', 'Playmaking', 'An open teammate shoots better off his pass.', { a: [['pa', 50, 70, 86, 95]] }],
  ['vv', 'Versatile Visionary', 'Playmaking', 'Threads passes through tight lanes.', { a: [['pa', 65, 80, 90, 99]] }],
  ['bail', 'Bail Out', 'Playmaking', 'Passes out of a double team safely.', { a: [['pa', 85, 93, 96, 99]] }],
  ['unp', 'Unpluckable', 'Playmaking', 'Much harder to strip on the drive.', { o: [['pc', 65, 86, 96, 999], ['bh', 65, 80, 92, 97]] }],
  ['shd', 'Strong Handle', 'Playmaking', 'Keeps his dribble against pressure and traps.', { a: [['bh', 60, 67, 73, 78], ['str', 75, 82, 89, 95]], max: 83 }],
  ['lit', 'Lightning Launch', 'Playmaking', 'Explosive first step: a beaten defender stays beaten longer.', { a: [['swb', 68, 75, 86, 91]], max: 83 }],
  ['cha', 'Challenger', 'Defense', 'His contests take more off a jump shot.', { a: [['perd', 71, 82, 92, 98]], max: 83 }],
  ['sea', 'Seatbelt', 'Defense', 'Stays in front of the drive.', { a: [['perd', 75, 85, 91, 99], ['agi', 70, 77, 80, 86]], max: 81 }],
  ['abr', 'Ankle Braces', 'Defense', 'Cancels dribble move badges and recovers faster when beaten.', { a: [['perd', 60, 86, 93, 95], ['agi', 65, 82, 89, 92]], max: 81 }],
  ['glv', 'Glove', 'Defense', 'Strips drivers more often.', { a: [['stl', 70, 83, 93, 99]], max: 84 }],
  ['int', 'Interceptor', 'Defense', 'Picks off more passes in his lane.', { a: [['stl', 60, 77, 90, 97]] }],
  ['pkd', 'Pick Dodger', 'Defense', 'Gets through ball screens faster.', { a: [['perd', 73, 83, 90, 97], ['agi', 71, 81, 88, 91]], max: 82 }],
  ['obp', 'Off-Ball Pest', 'Defense', 'Fights through off-ball screens to stay with a shooter.', { o: [['intd', 60, 76, 85, 93], ['perd', 55, 68, 80, 89]] }],
  ['pat', 'Paint Patroller', 'Defense', 'Bigger contests and more blocks at the rim.', { a: [['intd', 60, 71, 77, 84], ['blk', 70, 84, 93, 99]], min: 77 }],
  ['wal', 'Wall Up', 'Defense', 'Goes straight up: absorbs contact without fouling.', { a: [['intd', 80, 85, 95, 99], ['str', 75, 80, 90, 92]], min: 77 }],
  ['pld', 'Post Lockdown', 'Defense', 'Holds his ground against post-ups.', { a: [['intd', 65, 82, 88, 93], ['str', 65, 74, 80, 88]], min: 77 }],
  ['imm', 'Immovable Enforcer', 'Defense', 'A stronger driver gets no edge on him.', { a: [['perd', 62, 72, 84, 91], ['str', 71, 82, 85, 92]] }],
  ['hfd', 'High-Flying Denier', 'Defense', 'Still gets to the shot when he is trailing the play.', { a: [['blk', 68, 78, 88, 92], ['vert', 60, 74, 80, 83]], min: 75 }],
  ['box', 'Boxout Boss', 'Rebounding', 'Wins more defensive rebounds.', { a: [['drb', 65, 75, 90, 98], ['str', 60, 76, 88, 94]], min: 75 }],
  ['clo', 'Possession Closer', 'Rebounding', 'Ends the possession: secures the defensive board.', { a: [['drb', 67, 87, 95, 99], ['vert', 60, 65, 67, 70]] }],
  ['cra', 'Crasher', 'Rebounding', 'Wins more offensive rebounds.', { a: [['orb', 60, 80, 93, 99], ['vert', 60, 65, 67, 70]] }],
  ['brk', 'Breaker', 'Rebounding', 'Fights through boxouts on the offensive glass.', { a: [['orb', 65, 82, 92, 98], ['str', 70, 79, 90, 96]], min: 75 }],
  ['bwl', 'Brick Wall', 'Physicals', 'His screens hold the defender longer.', { a: [['str', 75, 83, 95, 99]], min: 77 }],
  ['sli', 'Slippery Off-Ball', 'Physicals', 'Comes off off-ball screens with more room.', { a: [['spd', 57, 73, 85, 94], ['agi', 57, 65, 77, 90]], max: 81 }],
  // Sideline traits
  ['clu', 'Clutch', 'Traits', 'Shoots better late in a close game and when the shot clock is dying.', null],
  ['mic', 'Microwave', 'Traits', 'Heats up after a single make.', null],
  ['cor', 'Corner Specialist', 'Traits', 'Better on corner threes.', null],
  ['gia', 'Giant Slayer', 'Traits', 'A small guard who finishes at the rim over much taller defenders.', null],
  ['mis', 'Mismatch Hunter', 'Traits', 'Punishes a defender who is a different size: shoots over small ones, drives past big ones.', null],
  ['pnr', 'Pick and Roll Maestro', 'Traits', 'Better coming off a ball screen, as a scorer and a driver.', null],
  ['zon', 'Zone Buster', 'Traits', 'Shoots well against a zone.', null],
  ['flg', 'Floor General', 'Traits', 'Every teammate shoots a little better with him on the floor.', null],
  ['ace', 'Ace Stopper', 'Traits', 'Guards the other team\'s best player better than anyone else.', null]
];
BB.BADGES = BDEF.map(function (b) { return { id: b[0], name: b[1], group: b[2], desc: b[3], own: !b[4] }; });
BB.BADGE = {}; BB.BADGES.forEach(function (b, i) { b.i = i; BB.BADGE[b.id] = b; });
BB.TIERS = ['', 'Bronze', 'Silver', 'Gold', 'Hall of Fame'];
export function tier(v, t) { return v >= t[3] ? 4 : v >= t[2] ? 3 : v >= t[1] ? 2 : v >= t[0] ? 1 : 0; }
// Clutch: the last four Clutch Player of the Year results. Gilgeous-Alexander won in 2026, Murray was second, Brunson won in 2025, Curry in 2024.
export var CLUTCH = { 'Shai Gilgeous-Alexander': 4, 'Jalen Brunson': 3, 'Jamal Murray': 3, 'Stephen Curry': 3 };
export function badges(p) {
  var k = p.k, r = p.r, out = {}; if (!k) return out;
  k.fin = (k.cls + k.lay) / 2; // 2K rates close shot near 95 for most of the league, so the two paint badges use the average of close shot and layup
  BDEF.forEach(function (b) {
    var rule = b[4]; if (!rule) return;
    if ((rule.max && k.ht > rule.max) || (rule.min && k.ht < rule.min)) return;
    var t = 0;
    if (rule.a) { t = 4; rule.a.forEach(function (q) { t = Math.min(t, tier(k[q[0]], q.slice(1))); }); }
    if (rule.o) rule.o.forEach(function (q) { t = Math.max(t, tier(k[q[0]], q.slice(1))); });
    if (t) out[b[0]] = t;
  });
  function set(id, t) { if (t > 0) out[id] = t; }
  set('clu', Math.max(CLUTCH[p.name] || 0, tier(r.cmp, [84, 88, 92, 97])));          // composure rating, or the award results above
  set('mic', k.thr >= 80 ? tier(r.ppm, [0.62, 0.72, 0.82, 0.95]) : 0);                // points per minute this season, for a real shooter
  set('cor', k.bh < 82 ? tier(k.thr, [80, 85, 89, 93]) : 0);                          // off-ball shooters. An estimate: no corner split in the data
  set('gia', k.ht <= 76 ? tier(k.lay, [85, 90, 94, 97]) : 0);
  set('mis', k.oc >= 90 && Math.max(k.bh, k.pc) >= 84 ? tier(k.ovr, [85, 88, 92, 96]) : 0);
  set('pnr', tier((k.bh + k.piq + k.vis) / 3, [78, 84, 89, 94]));
  set('zon', tier((k.thr + k.vis) / 2, [78, 84, 89, 94]));
  set('flg', tier((k.piq + k.vis) / 2, [82, 88, 93, 97]));
  set('ace', Math.min(tier(k.perd, [84, 88, 91, 94]), tier(k.dc, [80, 85, 90, 95])));
  return out;
}
export var RARE = null; // how many players hold each badge at each tier or better: the rarer it is, the more it says about him
BB.badgeList = function (p) { // strongest first, and among equals the rarest first
  if (!RARE) { RARE = {}; BB.players.forEach(function (q) { var bq = q.r.b || {}; for (var id in bq) for (var t = 1; t <= bq[id]; t++) RARE[id + t] = (RARE[id + t] || 0) + 1; }); }
  var b = p.r.b || {}; return Object.keys(b).map(function (id) { return { id: id, t: b[id], d: BB.BADGE[id], n: RARE[id + b[id]] || 0 }; }).sort(function (x, y) { return y.t - x.t || x.n - y.n || x.d.i - y.d.i; });
};

// The 2K27 attribute each game rating leans on. Each is rescaled to the spread the game engine was tuned for, then blended 65 percent 2K, 35 percent this season's numbers.
export var FROM2K = {
  ins: function (k) { return k.lay * 0.32 + k.cls * 0.2 + Math.max(k.ddk, k.sdk) * 0.18 + k.df * 0.15 + Math.max(k.pc, k.ph) * 0.15; },
  mid: function (k) { return k.mid; }, three: function (k) { return k.thr; },
  hnd: function (k) { return k.bh * 0.7 + k.swb * 0.3; }, pas: function (k) { return k.pa * 0.5 + k.piq * 0.25 + k.vis * 0.25; },
  pd: function (k) { return k.perd * 0.85 + k.dc * 0.15; }, rim: function (k) { return k.intd * 0.6 + k.blk * 0.25 + k.hiq * 0.15; },
  stl: function (k) { return k.stl * 0.75 + k.pp * 0.25; }, blk: function (k) { return k.blk; }, reb: function (k) { return k.orb * 0.35 + k.drb * 0.65; },
  spd: function (k) { return k.spd * 0.6 + k.agi * 0.4; }, str: function (k) { return k.str; },
  oiq: function (k) { return k.siq * 0.6 + k.piq * 0.4; }, diq: function (k) { return k.hiq * 0.45 + k.pp * 0.3 + k.dc * 0.25; }
};
export function finalize(list) {
  var have = list.filter(function (p) { return p.k; });
  Object.keys(FROM2K).forEach(function (key) {
    var a = have.map(function (p) { return FROM2K[key](p.k); }), b = have.map(function (p) { return p.r[key]; });
    function ms(v) { var m = v.reduce(function (x, y) { return x + y; }, 0) / v.length, sd = Math.sqrt(v.reduce(function (x, y) { return x + (y - m) * (y - m); }, 0) / v.length) || 1; return [m, sd]; }
    var A = ms(a), Bq = ms(b);
    have.forEach(function (p, i) { p.r[key] = cl(0.65 * (Bq[0] + (a[i] - A[0]) / A[1] * Bq[1]) + 0.35 * b[i]); });
  });
  list.forEach(function (p) {
    var r = p.r, k = p.k;
    if (k) { r.ftr = cl(k.ft * 0.5 + r.ftr * 0.5); r.cmp = cl(r.cmp * 0.7 + (k.oc * 0.5 + k.siq * 0.5) * 0.3); }
    r.ply = Math.round(r.hnd * 0.5 + r.pas * 0.5);
    r.dnk = k && k.ddk ? cl(Math.max(k.ddk, k.sdk * 0.95)) : cl(35 + ((r.vert || 75) - 75) * 1.2 + r.size * 7 + (r.ins - 75) * 0.3); // 2K27 driving and standing dunk
    var raw = r.ins * 0.14 + r.mid * 0.08 + r.three * 0.13 + r.hnd * 0.10 + r.pas * 0.08 + r.oiq * 0.08 + r.pd * 0.09 + r.rim * 0.07 + r.stl * 0.03 + r.blk * 0.03 + r.diq * 0.06 + r.reb * 0.06 + r.spd * 0.03 + r.str * 0.02;
    r.own = cl(0.5 * (55 + 1.85 * (raw - 60)) + 0.5 * (77 + BPM[p.name] * 2.1)); // what this season's play alone says
    // Overall: 70 percent NBA 2K27's number, 30 percent this season. Skill ratings move part of the way with it so the game matches the number.
    var tgt = k ? Math.round(k.ovr * 0.7 + r.own * 0.3) : Math.max(74, Math.min(r.own, 80)), dlt = tgt - r.own;
    if (dlt) { ['ins', 'mid', 'three', 'hnd', 'pas', 'pd', 'rim', 'oiq', 'diq'].forEach(function (key) { r[key] = cl(r[key] + dlt * 0.4); }); r.ply = Math.round(r.hnd * 0.5 + r.pas * 0.5); }
    r.ovr = tgt; r.k2 = k ? k.ovr : 0;
    r.b = badges(p);
  });
}

// attribute groups for display, 2K style
BB.ATTRS = [
  ['Scoring', [['ins', 'Close shot'], ['mid', 'Mid-range'], ['three', 'Three-point'], ['ftr', 'Free throw']]],
  ['Playmaking', [['hnd', 'Ball handle'], ['pas', 'Pass accuracy']]],
  ['Defense', [['pd', 'Perimeter D'], ['rim', 'Interior D'], ['stl', 'Steal'], ['blk', 'Block'], ['reb', 'Rebounding']]],
  ['Athleticism', [['spd', 'Speed'], ['str', 'Strength'], ['vert', 'Vertical']]],
  ['Mental', [['oiq', 'Offensive IQ'], ['diq', 'Defensive IQ'], ['cmp', 'Composure']]]
];

BB.players = RAW.map(function (line, i) {
  var f = line.split('|');
  var s = {
    pos: f[2], g: +f[3], mp: +f[4], pts: +f[5], trb: +f[6], ast: +f[7], stl: +f[8], blk: +f[9], tov: +f[10],
    fg: +f[11], m3: +f[12], a3: +f[13], p3: +f[14], ft: +f[15], fta: +f[16]
  };
  var parts = f[0].split(' ');
  var last = parts.slice(1).join(' ').replace(/ (Jr\.|Sr\.|II|III)$/, '');
  return { id: i, name: f[0], last: last, team: f[1], pos: f[2], s: s, r: rate(s, f[0]), k: k27(f[0]) };
});
finalize(BB.players);
