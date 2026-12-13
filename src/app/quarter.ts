// @ts-nocheck
// Copyright (c) 2026 Shuyang Fei. All rights reserved. Not licensed for use, copying or distribution; see LICENSE.
/* app.js: the live 4th quarter (V2 format "Possessions + 4th quarter"): the game plan screen, the quarter on a running clock with a
   Timeout button on your own possessions, and what the final screen adds for V2 (splits, shot charts, the film session, call grades,
   tap a trip to rewatch). The rules live in src/coach/quarter.ts; this file is only screens. */
import { VIEWS, add, h, tag, ui, say } from './base';
import { C } from '@sl/coach';
import { B } from '@sl/board';
import { E } from '@sl/engine';
import { S } from './state';
import { btn, buzz, dk, fitBoard, fitText, foot, go, haptic, hudGame, render, who } from './frame';
import { sfx } from './sound';
import { route, saveCpu } from './games';
import { allPlays, findPlay, ls2free, permFor, pickOf } from './offense';
import { defaultCall } from './defense';
import { watch } from './watch';
import { isV2 } from './v2';
import { liveFriend, planWait, submitQ4, toClock } from './q4friend';
import { attachRec, canCourt, courtWait, loadCourt, maybeRecorder, recFor, v2On, warmCourt } from './court2';

// ---------- clocks ----------
export function clk(s) { s = Math.max(0, s); if (s < 60) return s.toFixed(1); var m = Math.floor(s / 60), r = Math.floor(s - m * 60); return m + ':' + (r < 10 ? '0' : '') + r; }
export function q4trips(t) { return S.G.hist.filter(function (x) { return x.q4 && x.off === t; }).length; }
function lvlRand(seed) { return C.rng(seed); }
function newSeed() { return Math.floor(Math.random() * 1e9) + 1; }

// ---------- replays kept for this session, so a trip on the final screen can be watched again ----------
var REPS = {};
export function keepRep(rep) { if (!S.G || !rep || !rep.res || !rep.res.frames) return; var g = S.G.gid || 'x'; (REPS[g] = REPS[g] || {})[rep.pos] = rep; }
export function repOf(pos) { var g = S.G && (S.G.gid || 'x'); return g && REPS[g] ? REPS[g][pos] || null : null; }

// ---------- the hooks the offense and defense screens call when they are used for the 4th quarter ----------
S.q4hook = {
  off: function () { // "Run it" during your timeout: the play you just called runs this trip, from where play stopped
    var q = S.G && S.G.q4; if (!q || q.stage !== 'to' || !ui.toPlay) return false;
    var pk = pickOf(findPlay(ui.pid)); pk.pace = 'normal'; ui.toPlay = false;
    if (S.G.mode === 'friend') { ui.toOne = pk; go('plan'); return true; } // a friend game: it goes in with the plan changes, sealed
    q.oneOff = pk; q.stage = 'live'; q.seed = 0; sfx('whistle'); saveCpu(); go('live'); return true;
  },
  def: function () { // "Set it" while setting the 4th quarter plan's defense
    if (!ui.planDef || !S.G || !S.G.q4 || !/^(plan|to)$/.test(S.G.q4.stage)) { ui.planDef = false; return false; }
    var call = JSON.parse(JSON.stringify(ui.call)); if (call.sch === 'zone') call.focus = null; delete call.late;
    planDraft().call = call; ui.planDef = false; ui.call = null; go('plan'); return true;
  }
};

// ---------- the game plan ----------
export function planDraft() {
  if (ui.plan && ui.plan.gid === S.G.gid) return ui.plan;
  var mine = S.G.q4.plans[S.ME], pids = [];
  if (mine && mine.spec) { ui.plan = JSON.parse(JSON.stringify(mine.spec)); ui.plan.gid = S.G.gid; return ui.plan; }
  // a first plan starts from what you ran most, best first
  var runs = {}; S.G.hist.forEach(function (x) { if (x.off !== S.ME || !x.pid) return; runs[x.pid] = runs[x.pid] || [0, 0]; runs[x.pid][0]++; runs[x.pid][1] += x.xp || 0; });
  var known = allPlays().map(function (p) { return p.id; });
  pids = Object.keys(runs).filter(function (id) { return known.indexOf(id) >= 0; }).sort(function (a, b) { return runs[b][1] / runs[b][0] - runs[a][1] / runs[a][0]; }).slice(0, 3);
  if (!pids.length) pids = [C.PLAYS[0].id];
  ui.plan = { gid: S.G.gid, pids: pids, shot: 'best', pace: 'normal', feed: -1, call: defaultCall() };
  return ui.plan;
}
function styleFor(slot) { var p = C.P(S.G.teams[S.ME][slot]); return p.c.ins + p.c.pwr > p.c.hdl + p.c.spd && p.r.hgt >= 80 ? 'post' : p.c.hdl >= 80 ? 'pnr' : 'iso'; }
export function buildPlan(d) {
  var ids = S.G.teams[S.ME], picks = d.pids.map(function (pid) {
    var base = findPlay(pid), perm = d.feed >= 0 && C.ROLES[pid] ? C.fitPerm(pid, ids, [d.feed]) : permFor(base), play = C.remap(B.compile(base), perm);
    var roles = (C.ROLES[pid] || []).map(function (ro) { return tag(ids[perm[ro[0]]]); }).join(', ');
    return { play: play, pid: base.id, kind: C.kindOf(base), name: base.name + (roles ? ' (' + roles + ')' : ''), fb: d.feed >= 0 ? { style: styleFor(d.feed), focus: d.feed, free: ls2free('sl2.ofree') } : { style: 'motion', free: ls2free('sl2.ofree') } };
  });
  return { spec: { pids: d.pids.slice(), shot: d.shot, pace: d.pace, feed: d.feed, call: d.call }, off: { picks: picks, shot: d.shot, pace: d.pace }, def: { call: d.call } };
}
// the scouting card: what they ran, what scored, what your defense did to it (only the coached part: the 4th has its own plan)
function scouting() {
  var them = S.G.hist.filter(function (x) { return x.off !== S.ME && !x.q4; }), me = S.G.hist.filter(function (x) { return x.off === S.ME && !x.q4; });
  function top(L, key, name) { var o = {}; L.forEach(function (x) { var k = key(x); if (!k) return; o[k] = o[k] || { n: 0, pts: 0, name: name(x) }; o[k].n++; o[k].pts += x.pts; }); return Object.keys(o).map(function (k) { return o[k]; }).sort(function (a, b) { return b.n - a.n || b.pts - a.pts; }); }
  var KN = { pnr: 'Pick and roll', screen: 'Off-ball screens', cut: 'Cuts', post: 'Post-ups', drive: 'Drives and isos' };
  var kinds = top(them, function (x) { return x.kind; }, function (x) { return KN[x.kind] || x.kind; }).slice(0, 3);
  var plays = top(me, function (x) { return x.pid; }, function (x) { return String(x.name).replace(/\s*\(.*\)$/, ''); }).filter(function (r) { return r.n >= 1; }).sort(function (a, b) { return b.pts / b.n - a.pts / a.n; });
  var scorer = {}; them.forEach(function (x) { if (x.whoSlot >= 0 && x.pts > 0) scorer[x.whoSlot] = (scorer[x.whoSlot] || 0) + x.pts; }); var hot = Object.keys(scorer).sort(function (a, b) { return scorer[b] - scorer[a]; })[0];
  function line(a, b) { return h('.pl', h('div', { style: 'flex:1;min-width:0' }, h('.nm', { text: a }), h('.meta', { text: b }))); }
  return h('.sec', h('h3', { text: 'Scouting' }), h('.box',
    kinds.length ? line('They run: ' + kinds.map(function (k) { return k.name.toLowerCase(); }).join(', '), kinds.map(function (k) { return k.name + ' ' + k.pts + ' pts in ' + k.n; }).join(' · ')) : null,
    hot != null ? line('Their hot hand: ' + tag(S.G.teams[1 - S.ME][hot]), scorer[hot] + ' points so far') : null,
    plays.length ? line('Your best call: ' + plays[0].name, plays[0].pts + ' pts in ' + plays[0].n + ' run' + (plays[0].n > 1 ? 's' : '')) : null));
}
function miniCard(p, on, onPick) {
  var c2 = h('canvas'), el = h('.pc' + (on ? '.on' : ''), { onclick: function () { buzz(); onPick(p); } }, c2, h('b', { text: p.name }), on ? h('.seen', { text: on }) : null);
  setTimeout(function () { B.diagram(c2, B.compile(p, true), 88, { small: true, depth: 33 }); }, 0); return el;
}
VIEWS.plan = function (sc, hud) {
  var q = S.G.q4, friend = S.G.mode === 'friend';
  if (friend && S.net.pend && S.net.pend[S.ME]) { planWait(sc, hud); return; } // locked in: waiting for the other coach
  var d = planDraft(), timeout = q.stage === 'to', myBall = S.G.off === S.ME, ids = S.G.teams[S.ME]; sc.classList.add('planpg');
  hudGame(hud, timeout ? 'Timeout' : 'Game plan', null, timeout ? clk(q.clock) + ' left · timeouts ' + q.to[S.ME] + '–' + q.to[1 - S.ME] : '4th quarter · ' + Math.round(q.len / 60) + ' minutes'); // short enough for one line on the smallest phone, in the live screen's words
  function seg(list, val, fn) { return h('.seg', list.map(function (o) { return h('button' + (val === o[0] ? '.on' : ''), { text: o[1], onclick: function () { fn(o[0]); buzz(); render(); } }); })); }
  if (timeout && myBall) add(sc, h('.sec.tobox', h('h3', { text: (friend && q.toBy !== S.ME ? 'Their timeout. ' : '') + 'Your ball, ' + clk(q.clock) + ' left' }), h('p.small.muted', { text: 'Play stopped. The shot clock is at ' + Math.ceil(q.resume ? q.resume.sc : 24) + '. Draw up a play for this trip, or change the plan for the rest of the quarter.' }),
    friend && ui.toOne ? h('p', { text: 'This trip: ' + String(ui.toOne.name).replace(/\s*\(.*\)$/, '') }) : null,
    btn(friend && ui.toOne ? 'Call a different play' : 'Call a play for this trip', function () { ui.toPlay = true; ui.shot = 'best'; go('off'); }, '.go'), friend ? toClock(q) : null));
  else if (timeout) add(sc, h('.sec.tobox', h('h3', { text: 'Their timeout, ' + clk(q.clock) + ' left' }), h('p.small.muted', { text: 'They are drawing up a play. Change your plan for the rest of the quarter, or go straight back.' }), toClock(q)));
  else add(sc, h('.sec', h('h3', { text: 'The 4th quarter' }), h('p.small.muted', { text: 'Set your plan, then watch a live ' + Math.round(q.len / 60) + ' minute 4th quarter on a running clock. Both teams play their plans. Call a timeout while you have the ball (' + q.to[S.ME] + ' each) to stop play and draw one up.' + (friend ? ' Your plan stays hidden until they lock theirs in. You both watch the quarter live, at the same time.' : '') }),
    friend && S.net.pend && S.net.pend[1 - S.ME] ? h('p.small', { text: 'They have locked in their plan.' }) : null), scouting());
  var plays = allPlays();
  add(sc, h('.sec', h('h3', { text: 'Offense · plays to rotate' }), h('p.small.muted', { text: d.pids.length + ' of 3 picked. They are run in this order, round and round.' }),
      h('.grid2', plays.map(function (p) { var k = d.pids.indexOf(p.id); return miniCard(p, k >= 0 ? String(k + 1) : '', function (pp) { var j = d.pids.indexOf(pp.id); if (j >= 0) { if (d.pids.length > 1) d.pids.splice(j, 1); } else if (d.pids.length < 3) d.pids.push(pp.id); else { d.pids.shift(); d.pids.push(pp.id); } render(); }); }))),
    h('.sec', h('h3', { text: 'Shot call' }), seg([['best', 'Best'], ['try2', 'Try 2'], ['try3', 'Try 3']], d.shot, function (v) { d.shot = v; })),
    h('.sec', h('h3', { text: 'Pace' }), seg([['quick', 'Quick'], ['normal', 'Normal'], ['patient', 'Patient']], d.pace, function (v) { d.pace = v; }), h('p.small.muted', { text: d.pace === 'quick' ? 'Shoot early: more trips, fewer perfect looks.' : d.pace === 'patient' ? 'Work the clock for the best look. Fewer trips for them too.' : 'Take the good look when it comes.' })),
    h('.sec', h('h3', { text: 'Feed' }), h('.chips', [-1, 0, 1, 2, 3, 4].map(function (s) { return h('button.chip' + (d.feed === s ? '.on' : ''), { text: s < 0 ? 'Share it' : tag(ids[s]), onclick: function () { d.feed = s; buzz(); render(); } }); })),
      h('p.small.muted', { text: d.feed < 0 ? 'Everyone touches it; the open man shoots.' : tag(ids[d.feed]) + ' leads each play and gets it when a play breaks down.' })),
    h('.sec', h('h3', { text: 'Defense' }), h('.box.tap', { onclick: function () { ui.planDef = true; ui.call = JSON.parse(JSON.stringify(d.call)); go('def'); } }, h('h3', { text: C.callText(d.call, S.G.teams[1 - S.ME]) }), h('p.small.muted', { text: 'Tap to change the scheme, matchups and who to take away.', style: 'margin:3px 0 0' }))));
  if (friend) { foot(btn(timeout ? 'Back to the game' : 'Lock in my plan', function () { submitQ4({ plan: buildPlan(d), one: timeout && myBall && ui.toOne ? ui.toOne : null }); }, '.go')); return; }
  foot(btn(timeout ? 'Back to the game' : 'Start the 4th quarter', function () {
    q.plans[S.ME] = buildPlan(d);
    if (!q.plans[1 - S.ME]) q.plans[1 - S.ME] = C.v2.q4AiPlan(S.G, 1 - S.ME, S.G.lvl, lvlRand(S.G.seed + 404));
    q.stage = 'live'; q.oneOff = null; sfx('whistle'); saveCpu(); go('live');
  }, '.go'));
};

// ---------- the live quarter ----------
// one trip at a time, back to back, from the two plans. The trip is only added to the game once it has played out, so closing the
// app mid-trip and coming back replays the same trip (its seed is kept).
var liveGen = 0, q4slow = 9; // a newer render of the live screen wins; trips since the last slow-mo
VIEWS.live = function (sc, hud) {
  var G = S.G, q = G.q4, t = G.off, mine = t === S.ME;
  if (G.mode === 'friend') { liveFriend(sc, hud); return; } // both coaches online: src/app/q4friend.ts
  if (q.stage !== 'live') { route(); return; }
  var banner = '';
  if (!q.seed) {
    q.seed = newSeed(); q.cpuTO = 0;
    if (!mine) { var why = C.v2.q4AiTimeout(G, t); if (why) { q.to[t]--; q.tos.push({ t: t, clock: Math.round(q.clock), trip: q.trip, why: why }); q.plans[t] = C.v2.q4AiPlan(G, t, G.lvl, lvlRand(q.seed)); q.cpuTO = why === 'last' ? 2 : 1; } }
    saveCpu();
  }
  if (q.cpuTO) banner = q.cpuTO === 2 ? who(t) + ' timeout: drawing up the last shot' : who(t) + ' timeout to stop your run';
  var pick = mine && q.oneOff ? q.oneOff : C.v2.q4Pick(q.plans[t], q4trips(t)), call = q.plans[1 - t].def.call;
  var rc = maybeRecorder(q.seed), res = C.v2.q4Run(G, pick, call, q.seed, { resume: q.resume, watch: rc ? rc.watch : null }), rec = rc ? rc.finish() : null;
  liveScene(sc, hud, { res: res, rec: rec, pick: pick, call: call, t: t, banner: banner, canTO: mine,
    timeout: function (fi) {
      var part = C.v2.q4Run(G, pick, call, q.seed, { stopAt: fi, resume: q.resume });
      C.v2.q4Timeout(G, part); q.stage = 'to'; q.seed = 0; q.oneOff = null; ui.plan = null; say('Timeout. ' + clk(q.clock) + ' left.'); saveCpu(); go('plan');
    },
    done: function (rep) {
      C.v2.q4Apply(G, pick, call, res); keepRep(rep); q.seed = 0; q.oneOff = null; q.cpuTO = 0; saveCpu();
      return { score: G.score, clock: q.clock, after: function () { if (S.V !== 'live') return; if (q.stage === 'live') render(); else { if (G.phase === 'final') sfx('buzzer'); route(); } } };
    } });
};
// One trip of the live 4th on the floor (the V2 court; a trip with no recording gets one rebuilt from its frames): the game clock and shot
// clock, the five with the ball lit, the story, and the Timeout button on your own ball. o: { res, rec, pick, call, t (the team
// with the ball), banner, canTO, note, key, timeout(frame), done(rep) -> { score, clock, after } }. Both the game against the
// computer and the friend game (q4friend.ts) play their trips here. Returns { freeze(text) } to stop it from outside.
export function liveScene(sc, hud, o) {
  var G = S.G, q = G.q4, t = o.t, mine = t === S.ME, res = o.res, rec = o.rec || null, pick = o.pick, call = o.call, banner = o.banner || '';
  var ids = G.teams[0].concat(G.teams[1]), names = ids.map(tag), fi = 0, over = false;
  var rep = { id: G.pos + ':' + (o.key || q.seed), off: t, pos: G.pos, pre: G.score.slice(), res: res, pname: pick.name, dtxt: C.callText(call, G.teams[t]), dpts: C.cleanSpots(call.pts), q4: 1 }; if (rec) attachRec(rep, rec); // rewatching this trip from the final screen plays on the V2 court too
  hudGame(hud, '4th quarter', null, (mine ? 'Your ball' : 'Their ball') + ' · timeouts ' + q.to[S.ME] + '–' + q.to[1 - S.ME]);
  sc.classList.add('scene');
  var cv = h('canvas', { role: 'img', 'aria-label': 'The 4th quarter playing live. The story is read below.' }), gclock = h('b.gc', { text: clk(q.clock) }), sclock = h('i.sc', { text: '' }),
    board = h('.q4clock', { 'aria-hidden': 'true' }, gclock, sclock), stage = h('.stage', cv, h('.tl', h('span.pill.dark', { text: String(pick.name).replace(/\s*\(.*\)$/, '') })), h('.tr', board));
  if (banner) add(stage, h('.q4banner', { text: banner }));
  var o5 = [0, 1, 2, 3, 4].map(function (k) { return h('.p5', h('span.mag.sm' + (mine ? '' : '.red'), { text: k + 1 }), h('b', { text: names[t * 5 + k] })); }), five = h('.five', { 'aria-hidden': 'true' }, o5);
  var feed = h('.feed', { 'aria-live': 'polite' }), toBtn = btn(q.to[S.ME] ? 'Timeout' : 'No timeouts left', callTimeout, '.go.tobtn'), dock = h('.dock.live', h('.vsline', h('i', { text: mine ? 'Your ball' : 'Their ball' }), h('b', { text: mine ? 'vs ' + rep.dtxt : String(pick.name).replace(/\s*\(.*\)$/, '') })), five, feed);
  toBtn.disabled = true; if (mine && o.canTO) add(dock, toBtn); else add(dock, h('p.small.muted', { style: 'margin:6px 2px 0', text: mine ? (o.note || 'Your game plan is running this trip.') : 'You can call a timeout when you have the ball.' }));
  function logLine(tx, k) { var old = feed.querySelector('.new'); if (old) old.classList.remove('new'); add(feed, h('div.ln.new.k-' + (k || 'i'), { text: tx })); while (feed.firstChild && feed.scrollHeight > feed.clientHeight + 1) feed.removeChild(feed.firstChild); }
  function at(p) { fi = Math.max(0, Math.min(res.frames.length - 1, Math.round(p * (res.frames.length - 1)))); gclock.textContent = clk(res.gc[fi] / 10); gclock.classList.toggle('late', res.gc[fi] <= 240); toBtn.disabled = over || !(mine && o.canTO && q.to[S.ME] > 0 && res.ok[fi]); }
  function callTimeout() {
    if (toBtn.disabled || !S.player || over) return; over = true; S.player.stop(); sfx('whistle'); haptic('make'); toBtn.disabled = true;
    o.timeout(Math.max(1, fi));
  }
  function finish() {
    if (over) return; over = true;
    var good = (res.pts > 0) === mine, txt = res.type === 'end' ? 'Buzzer' : res.pts > 0 ? '+' + res.pts : res.type === 'to' ? (res.label === 'Steal' ? 'Stolen' : 'Turnover') : 'No good';
    add(stage, h('.scrawl.pop' + (good ? '.good' : '.bad') + (res.pts > 0 ? '' : '.word'), { text: txt }));
    var r = o.done(rep) || {}, sc2 = r.score || res.score, ck = r.clock != null ? r.clock : res.clock;
    var hs = document.querySelector('#hud .sb'); if (hs) { hs.querySelector('.me').textContent = sc2[S.ME]; hs.querySelector('.op').textContent = sc2[1 - S.ME]; }
    say(txt + '. You ' + sc2[S.ME] + ', ' + who(1 - S.ME) + ' ' + sc2[1 - S.ME] + ', ' + clk(ck) + ' left.'); toBtn.disabled = true;
    setTimeout(function () { if (r.after) r.after(); }, res.type === 'end' ? 1600 : 1100);
  }
  // a stop from outside (the other coach called a timeout): the floor freezes where it is
  function freeze(txt) { if (over) return; over = true; if (S.player) S.player.stop(); toBtn.disabled = true; sfx('whistle'); add(stage, h('.q4banner', { text: txt })); }
  stage.dataset.trip = String(o.key || q.seed); // which trip this floor shows, and (data-board, once chosen) on which board: for tests/q4friend-e2e.js
  add(sc, stage, dock); clearClock(stage, sclock);
  var f = fitBoard(stage), side = getComputedStyle(sc).flexDirection === 'row';
  if (side) dock.classList.add('grow'); else if (f.depth > 50) { stage.style.flex = '0 1 ' + Math.round((parseFloat(getComputedStyle(stage).paddingTop) || 0) + B.size(f.w, 50)) + 'px'; f.depth = 50; f.noName = true; dock.classList.add('grow'); } // a tall phone stops the floor past half court, as the replay does
  var trait = function (i, code) { var p = C.P(ids[i]); return (p.r.tn && p.r.tn[E.BADGE_IDS[code - 30]]) || ''; }, ended = false;
  var cbs = { log: logLine, prog: at, hold: function (i) { o5.forEach(function (el, k) { el.classList.toggle('ball', t * 5 + k === i); }); }, clock: function (sx) { var n = Math.max(0, Math.ceil(sx)), off = res.gc[fi] / 10 < 24 && sx >= res.gc[fi] / 10 - 0.05; sclock.textContent = off ? '' : String(n); }, done: function () { if (ended) return; ended = true; finish(); }, fx: function (k, v) { sfx(k, v); if (k === 'make' || k === 'block') haptic(k); } };
  function playV1() { if (S.V !== 'live' || gen !== liveGen || over) return; stage.dataset.board = 'v1'; S.player = B.player(cv, { frames: res.frames, log: res.log, off: t, pts: res.pts }, { names: names, mine: S.ME, spots: rep.dpts || [], speed: 1.15, w: f.w, depth: f.depth, noName: f.noName, trait: trait }, cbs); S.player.start(); } // the archived V1 board: ?v2=0 on a test machine only
  function noCourt(why) { // this phone cannot draw the court: the story and the result, never the old board
    if (S.V !== 'live' || gen !== liveGen || over || ended) return; stage.dataset.board = 'none';
    add(stage, h('.courtwait', { role: 'status', text: why || 'This phone could not draw the court. Here is how it went.' }));
    res.log.forEach(function (l) { logLine(l[1], l[2]); }); at(1); cbs.done();
  }
  function playV2(SL) {
    if (S.V !== 'live' || gen !== liveGen || over) return;
    if (!SL || !rec) { noCourt(SL ? '' : 'The court did not load. Here is how it went.'); return; }
    var host = h('div.court2', { style: 'width:' + f.w + 'px;height:' + B.size(f.w, f.depth) + 'px;margin:0 auto;position:relative' }); cv.replaceWith(host); stage.dataset.board = 'v2';
    var roster = ids.map(function (id, i) { var p = C.P(id); return { name: names[i], hgt: p.r.hgt || 78, wgt: p.r.wgt || 215, team: i < 5 ? 0 : 1, num: (i % 5) + 1, mine: (i < 5 ? 0 : 1) === S.ME }; });
    var cp = SL.courtPlayer(host, { rec: rec, frames: res.frames, log: res.log, pts: res.pts }, { roster: roster, mine: S.ME, speed: 1.15, depth: f.depth, name: f.noName ? '' : S.T && S.T.name, tags: B.TAG, label: 'The 4th quarter playing live. The story is read below.', calm: !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches),
      replay: SL.replayHook || null, replayCtx: { score: rep.pre.slice(), possLeft: res.clock <= 1 ? 1 : Math.ceil(res.clock / 14) + 1, clockLeft: res.clock, sinceLast: q4slow }, onReplay: function (played) { q4slow = played ? 0 : q4slow + 1; }, trait: trait }, cbs);
    S.player = cp; cp.start();
    cp.ready.then(function (ok) { if (ok || gen !== liveGen || S.player !== cp) return; cp.destroy(); S.player = null; host.replaceWith(cv); noCourt(); }); // the GPU said no
  }
  if (S.player && S.player.destroy) { S.player.destroy(); S.player = null; } // a V2 court holds a WebGL canvas: free it before the next one
  var gen = ++liveGen; warmCourt();
  if (v2On()) rec = recFor(rep, res, ids); // no recording (a friend's trip from the server this phone could not re-run exactly): rebuilt from its frames
  setTimeout(function () {
    if (S.V !== 'live' || gen !== liveGen || over) return;
    fitText(dock);
    if (!v2On()) { playV1(); return; }
    if (!canCourt()) { noCourt(); return; }
    if (window.SLCourt) { playV2(window.SLCourt); return; }
    var unwait = courtWait(stage); loadCourt().then(function (SL) { unwait(); playV2(SL); }); // the court is still on its way: wait for it, never the old board
  }, banner ? 900 : 0);
  return { freeze: freeze, frame: function () { return fi; }, rep: rep };
}

// the play's name stops short of the clock board (a sideways phone or a long name used to run it under the clock): it gets
// the room left of the board, with the shot clock counted in even before it shows, and steps its size down to fit
function clearClock(stage, sclock) {
  var tl = stage.querySelector('.tl'), tr = stage.querySelector('.tr'), pill = tl && tl.firstChild; if (!pill || !tr) return;
  var sr = stage.getBoundingClientRect(), r = tr.getBoundingClientRect(); if (!sr.width || !r.width) return;
  tl.style.right = Math.max(0, Math.round(sr.right - r.left + 10 + (sclock.textContent ? 0 : 36))) + 'px';
  var fs = parseFloat(getComputedStyle(pill).fontSize) || 19; while (pill.scrollWidth > pill.clientWidth + 1 && fs > 13) { fs -= 1; pill.style.fontSize = fs + 'px'; }
}
// ---------- the reveal: both calls side by side, and a one-line verdict (coached trips, V2) ----------
export function revealOf(rep) {
  if (!isV2() || !rep || !rep.dtxt || rep.q4 || !rep.call) return null;
  var mineOff = rep.off === S.ME, v = C.v2.verdict({ pid: rep.pid, kind: rep.kind }, rep.call), play = String(rep.pname).replace(/\s*\(.*\)$/, '');
  var line = !v ? '' : v.good ? (mineOff ? 'Good call: ' + play + ' beats that look.' : 'They had the right play for your look.') : v.bad ? (mineOff ? 'Tough draw: their look takes ' + play + ' away.' : 'Good call: your look takes ' + play + ' away.') : 'Even: neither call has the edge.';
  var good = v && ((v.good && mineOff) || (v.bad && !mineOff)), bad = v && ((v.bad && mineOff) || (v.good && !mineOff));
  return h('.reveal', { role: 'status' }, h('.rv', h('.rc.me', h('small', { text: mineOff ? 'Your play' : 'Your defense' }), h('b', { text: mineOff ? play : rep.dtxt })), h('i.vs', { text: 'vs' }), h('.rc', h('small', { text: mineOff ? 'Their defense' : 'Their play' }), h('b', { text: mineOff ? rep.dtxt : play }))),
    line ? h('p.verdict' + (good ? '.good' : bad ? '.bad' : ''), { text: line }) : null);
}
// a call's grade, from what its look was worth (the expected points), not from whether it went in
export function gradeLine(rep) {
  if (!isV2() || !rep || !rep.res) return null; var r = rep.res, mineOff = rep.off === S.ME, xp = r.xp || 0, g = mineOff ? C.v2.gradeOf(xp) : C.v2.dgradeOf(xp);
  return h('.grade', h('b.g-' + g, { text: g }), h('span', { text: (mineOff ? 'Your call' : 'Your defense') + ': ' + (r.type === 'to' ? 'no shot, worth 0' : 'the look was worth ' + xp.toFixed(2)) + (mineOff ? (r.pts > 0 && xp < 0.95 ? '. It went in anyway.' : r.pts === 0 && xp >= 1.15 ? '. Good look, it just missed.' : '.') : (r.pts > 0 && xp < 0.95 ? '. A tough shot went in.' : r.pts === 0 && xp >= 1.15 ? '. They got a good look and missed.' : '.')) }));
}

// ---------- the final screen, V2 additions ----------
export function finalV2() {
  if (!isV2() || !S.G || !S.G.teams || !S.G.hist.length) return null;
  var G = S.G, me = S.ME, out = [];
  // splits: the coached part, the 4th quarter, overtime
  var parts = [['Coached', function (x) { return !x.q4 && (!G.q4 || G.hist.indexOf(x) < firstQ4()); }], ['4th quarter', function (x) { return !!x.q4; }], ['Overtime', function (x) { return !x.q4 && G.q4 && G.hist.indexOf(x) > lastQ4(); }]];
  function firstQ4() { for (var i = 0; i < G.hist.length; i++) if (G.hist[i].q4) return i; return G.hist.length; }
  function lastQ4() { for (var i = G.hist.length - 1; i >= 0; i--) if (G.hist[i].q4) return i; return G.hist.length; }
  var rows = parts.map(function (p) { var L = G.hist.filter(p[1]), a = 0, b = 0; L.forEach(function (x) { if (x.off === me) a += x.pts; else b += x.pts; }); return L.length ? [p[0], a, b, L.length] : null; }).filter(Boolean);
  if (G.fmt === 'q4' && rows.length > 1) out.push(h('.sec', h('h3', { text: 'Splits' }), h('.box.boxsc.splits', h('.bxr.bxh', { 'aria-hidden': 'true' }, h('span.bn', { text: '' }), h('span', { text: 'You' }), h('span', { text: who(1 - me) }), h('span', { text: '+/-' })),
    rows.map(function (r) { var d = r[1] - r[2]; return h('.bxr', { 'aria-label': r[0] + ': you ' + r[1] + ', ' + who(1 - me) + ' ' + r[2] }, h('span.bn', { text: r[0] }), h('span.pts', { text: r[1] }), h('span', { text: r[2] }), h('span' + (d > 0 ? '.up' : d < 0 ? '.dn' : ''), { text: (d > 0 ? '+' : '') + d })); }))));
  out.push(h('.sec', h('h3', { text: 'Shot charts' }), h('.charts', chart(me, 'You'), chart(1 - me, who(1 - me)))));
  var tk = takeaways(); if (tk.length) out.push(h('.sec', h('h3', { text: 'Film session' }), h('.box', tk.map(function (t, i) { return h('.pl', h('span.mag.sm', { text: i + 1 }), h('div', { style: 'flex:1;min-width:0' }, h('.nm', { text: t[0] }), h('.meta', { text: t[1] }))); }))));
  // every trip with its grade; tap one to watch it again (while the app is open)
  var mineL = G.hist.map(function (x, i) { return [x, i]; }); var canRe = G.hist.filter(function (x) { return x.pos != null && repOf(x.pos); }).length; // replays live only while the app stays open
  out.push(h('.sec', h('h3', { text: 'Every trip' }), h('p.small.muted', { text: 'Light: your trips. Dark: theirs, graded for your defense. Grades come from how good the look was, not whether it went in.' + (canRe === G.hist.length ? ' Tap a trip to watch it again.' : canRe ? ' Tap a trip to watch it again (trips from before the app was closed have no replay).' : '') }), h('.tripgrid', mineL.map(function (xi) {
    var x = xi[0], m = x.off === me, g = m ? C.v2.gradeOf(x.xp || 0) : C.v2.dgradeOf(x.xp || 0), rp = x.pos != null ? repOf(x.pos) : null;
    return h('button.tg2' + (m ? '.me' : '.op') + (rp ? '' : '.nor'), { 'aria-label': (m ? 'Your trip' : 'Their trip') + (x.q4 ? ' in the 4th' : '') + ': ' + String(x.name).replace(/\s*\(.*\)$/, '') + ', ' + x.pts + ' points, grade ' + g + (rp ? '. Tap to rewatch.' : ''), onclick: function () { if (!rp) return; buzz(); watch(rp, function () { go('final'); }); } },
      h('b.g-' + g, { text: g }), h('span', { text: x.pts ? '+' + x.pts : '0' }), x.q4 ? h('i', { text: '4Q' }) : null);
  }))));
  return out;
}
function chart(t, label) {
  var cv = h('canvas.chart', { role: 'img' }), shots = S.G.hist.filter(function (x) { return x.off === t && x.at && x.st !== 'ft' && x.st !== 'to'; });
  var made = shots.filter(function (x) { return x.pts >= 2; }).length; cv.setAttribute('aria-label', label + ': ' + made + ' of ' + shots.length + ' shots made.');
  setTimeout(function () {
    var w = Math.max(120, Math.min(220, cv.parentNode ? cv.parentNode.clientWidth / 2 - 8 : 160)), s = w / 52, hgt = Math.round(32 * s), dpr = Math.min(3, window.devicePixelRatio || 1), c = cv.getContext('2d');
    cv.width = Math.round(w * dpr); cv.height = Math.round(hgt * dpr); cv.style.width = w + 'px'; cv.style.height = hgt + 'px'; c.setTransform(dpr, 0, 0, dpr, 0, 0);
    function X(x) { return w / 2 + x * s; } function Y(y) { return y * s; }
    c.fillStyle = B.GYMS.home.floor; c.fillRect(0, 0, w, hgt); c.strokeStyle = 'rgba(255,253,248,.45)'; c.lineWidth = 1.2;
    c.strokeRect(X(-8), Y(0), 16 * s, 19 * s); c.beginPath(); c.moveTo(X(-22), 0); c.lineTo(X(-22), Y(14)); c.arc(X(0), Y(5.25), 23.75 * s, Math.PI - Math.acos(22 / 23.75), Math.acos(22 / 23.75), true); c.lineTo(X(22), 0); c.stroke();
    c.beginPath(); c.arc(X(0), Y(5.25), 0.75 * s, 0, Math.PI * 2); c.stroke();
    shots.forEach(function (x) { var mk = x.pts >= 2; c.beginPath(); c.arc(X(x.at[0]), Y(Math.min(31, x.at[1])), 2.6 + s * 0.2, 0, Math.PI * 2); if (mk) { c.fillStyle = B.COL.orange; c.fill(); } else { c.strokeStyle = B.COL.chalk; c.lineWidth = 1.6; c.stroke(); } });
  }, 0);
  return h('.chartw', cv, h('small', { text: label + ' · ' + made + ' of ' + shots.length }));
}
// three things the engine measured, in a coach's words
export function takeaways() {
  var G = S.G, me = S.ME, them = 1 - me, H = G.hist, out = [], LOOKN = ['man (drop)', 'man (hedge)', 'the trap', 'the switch', 'the 2-3 zone', 'the 3-2 zone', 'the 1-3-1 zone', 'pressure', 'man (stay)'];
  var SHOT = { rim: 'at the rim', short: 'in the paint', mid: 'from mid-range', three: 'from three', ft: 'at the line' };
  // 1. a man of theirs who kept scoring against one of your looks
  var by = {}; H.forEach(function (x) { if (x.off !== them || x.whoSlot < 0 || x.pts < 2 || x.look == null || x.look < 0) return; var k = x.whoSlot + ':' + x.look; by[k] = by[k] || { n: 0, pts: 0, st: {} }; by[k].n++; by[k].pts += x.pts; by[k].st[x.st] = (by[k].st[x.st] || 0) + 1; });
  var bk = Object.keys(by).sort(function (a, b) { return by[b].pts - by[a].pts; })[0];
  if (bk && by[bk].n >= 2) { var sl = +bk.split(':')[0], lk = +bk.split(':')[1], st = Object.keys(by[bk].st).sort(function (a, b) { return by[bk].st[b] - by[bk].st[a]; })[0];
    out.push(['Against your ' + LOOKN[lk] + ', ' + tag(G.teams[them][sl]) + ' scored ' + (SHOT[st] || '') + ' ' + (by[bk].n === 2 ? 'twice' : by[bk].n + ' times'), by[bk].pts + ' points. Next time take him away, or change the look.', 3]); }
  // 2. your best and worst calls by the looks they made (expected points), at least twice each
  var calls = {}; H.forEach(function (x) { if (x.off !== me || !x.pid) return; var k = String(x.name).replace(/\s*\(.*\)$/, ''); calls[k] = calls[k] || { n: 0, xp: 0, pts: 0 }; calls[k].n++; calls[k].xp += x.xp || 0; calls[k].pts += x.pts; });
  var ck = Object.keys(calls).filter(function (k) { return calls[k].n >= 2; }).sort(function (a, b) { return calls[b].xp / calls[b].n - calls[a].xp / calls[a].n; });
  if (ck.length) { var c0 = calls[ck[0]]; out.push([ck[0] + ' made your best looks', 'Worth ' + (c0.xp / c0.n).toFixed(2) + ' a trip over ' + c0.n + ' runs (' + c0.pts + ' points). ' + (c0.pts < c0.xp - 1 ? 'The shots just did not fall.' : 'Keep it in the plan.'), 2]); }
  if (ck.length > 1) { var cw = calls[ck[ck.length - 1]]; if (cw.xp / cw.n < 1.0) out.push([ck[ck.length - 1] + ' did not work against them', 'Worth only ' + (cw.xp / cw.n).toFixed(2) + ' a trip over ' + cw.n + ' runs.', 1.5]); }
  // 3. shot making against shot quality
  var mx = 0, mp = 0, ox = 0, op = 0; H.forEach(function (x) { if (x.off === me) { mx += x.xp || 0; mp += x.pts; } else { ox += x.xp || 0; op += x.pts; } });
  if ((mx - ox) * (mp - op) < 0 && Math.abs(mx - ox) >= 2) out.push([mx > ox ? 'Your calls won the shot quality battle' : 'Their calls made the better looks', 'Looks worth ' + mx.toFixed(1) + ' for you and ' + ox.toFixed(1) + ' for them, but the scoreboard went the other way.', 2.5]);
  // 4. turnovers
  var to = H.filter(function (x) { return x.off === me && x.st === 'to'; }).length; if (to >= 2) out.push([to + ' turnovers', 'About ' + (to * 1.1).toFixed(0) + ' points you never got a shot at.', to >= 3 ? 2.6 : 1.2]);
  // 5. the 4th quarter: timeouts and late fouls
  if (G.q4) { var tos = (G.q4.tos || []).filter(function (x) { return x.t === me; }).length, q4m = 0, q4t = 0; H.forEach(function (x) { if (x.q4) { if (x.off === me) q4m += x.pts; else q4t += x.pts; } });
    out.push([q4m > q4t ? 'You won the 4th, ' + q4m + '–' + q4t : q4m < q4t ? 'They won the 4th, ' + q4t + '–' + q4m : 'The 4th was even, ' + q4m + '–' + q4t, tos ? 'You used ' + tos + ' timeout' + (tos > 1 ? 's' : '') + '.' : 'You never called a timeout.', 1.8]); }
  return out.sort(function (a, b) { return b[2] - a[2]; }).slice(0, 3);
}
