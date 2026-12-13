// @ts-nocheck
// Copyright (c) 2026 Shuyang Fei. All rights reserved. Not licensed for use, copying or distribution; see LICENSE.
/* app.js: the live 4th quarter in a friend game (V2 format "Possessions + 4th quarter").
   The coached possessions are played as in every friend game: each coach calls when they have a minute. Then:
   1. Game plan. Each coach sets a plan (plays to rotate, shot call, pace, feed, defense). Plans are sealed like calls
      (friend.ts, src/online/seal.ts), so neither coach sees the other's plan before locking their own. Can take days.
   2. Tip-off. The 4th is played live with both coaches watching at once. Each taps Ready; when both are ready at the same
      time, it starts. A coach who does not want to wait can start without the other: then the absent coach's plan plays
      their trips and they cannot call timeouts until they open the game (they join live from their next trip).
   3. Live. Trips are played one at a time. The engine is not trusted to give the same numbers on two phones (Safari and
      Chrome can differ in the last bits of Math), so each trip is played on ONE phone, the phone of the coach with the
      ball, and the result is put in the shared record for the other phone to watch. Its seed comes from both coaches'
      plan shares, the trip and the timeouts so far, so nobody picks it. The coach with the ball can call a timeout on
      the trip their phone played: it cuts the trip at that frame, exactly as seen (C.v2.q4Timeout), and both coaches get
      the plan screen. Both lock in changes (sealed again); play resumes when both are in, or after 45 seconds with the
      plan of whoever is not done unchanged.
   4. Away. If the coach with the ball has not put their trip up within 6 seconds (closed the app, lost signal), the
      other phone plays it for them from their plan and marks them away. If nobody finishes a trip it was showing (the
      phone that played it went away), the other phone puts it in the game once it should have ended. Nobody forfeits
      by dropping out: an away coach's plan keeps coaching. If both are away, the quarter waits for whoever comes back.
   The rules of the quarter itself are the same as against the computer (src/coach/quarter.ts). */
import { VIEWS, add, h, ui } from './base';
import { S } from './state';
import { btn, closeSheet, foot, hudGame, render, sheet } from './frame';
import { C } from '@sl/coach';
import * as OL from '@sl/online';
import { DOCV_SEALED, db, docQ4, netAct, onDoc, share, stageOf, waitBox } from './friend';
import { clk, keepRep, liveScene, q4trips } from './quarter';
import { maybeRecorder } from './court2';
import { liveRec } from './friendrec';

export var READY_MS = 35000, TO_MS = 45000, TAKEOVER_MS = 6000, GRACE_MS = 8000;

// ---------- the server's clock: ready times, trip times and timeout deadlines are compared across two phones ----------
var OFF = 0, offAsked = false;
export function srvNow() { return Date.now() + OFF; }
export function syncClock() { if (offAsked) return; var d = db(); if (!d) return; offAsked = true; try { d.ref('.info/serverTimeOffset').on('value', function (sn) { OFF = +sn.val() || 0; }); } catch (e) { offAsked = false; } }

// ---------- what the shared record says ----------
export function q4On(g) { return !!g && !!g.q4 && g.phase !== 'final' && g.q4.stage !== 'done' ? g.q4.stage : ''; }
// the turn key for a sealed 4th quarter plan: p900 the game plan, p901 the plan changes in the first timeout, and so on.
// It stays inside the database rules' call names (p and up to three digits) and never meets a possession number.
export function q4StageKey(q) { return 'p' + (900 + (q.tos ? q.tos.length : 0)); }
// one trip of the quarter, and one stretch of a trip after a timeout, each has its own key and seed
export function curKey(q) { return q.trip + '.' + (q.tos ? q.tos.length : 0); }
export function tripSeed(q) { return (((q.base || 1) + q.trip * 7919 + (q.tos ? q.tos.length : 0) * 104729) % 1e9) + 1; }
function durOf(L) { return (L.res && L.res.frames ? L.res.frames.length / 15 / 1.15 : 10) * 1000 + 2500; }

// a change to the shared record that should not hold the screen (no busy state, no redraw of its own)
export function quietAct(fn, done) {
  var r = S.net.ref; if (!r) { if (done) done(false); return; }
  r.transaction(function (cur) { if (cur == null) return cur; var d; try { d = JSON.parse(cur); } catch (e) { return; } if (fn(d) === false) return; d.rev = (d.rev || 0) + 1; return JSON.stringify(d); },
    function (err, ok) { if (done) done(!err && ok); }, false);
}

// both plans are open (or one, when a timeout ran out): into the game. moves[s] = { plan, one } or null (keeps the plan)
export function q4PlansIn(d, moves, seed) {
  var g = d.G, q = g.q4;
  if (q.stage === 'plan') { q.plans = [moves[0].plan, moves[1].plan]; q.base = seed || 1; q.stage = 'tip'; q.ready = [0, 0]; q.away = [0, 0]; }
  else {
    [0, 1].forEach(function (s) { var m = moves[s]; if (!m) return; if (m.plan) q.plans[s] = m.plan; if (m.one && s === g.off) q.oneOff = m.one; });
    q.stage = 'live'; q.toBy = null; q.toAt = 0;
  }
  d.pend = [null, null]; d.live = null;
}
function startLive(q, away) { q.stage = 'live'; q.away = away; q.ready = [0, 0]; }

// ---------- tip-off: both coaches ready at once ----------
var tipTimer = 0;
function readyOf(q, s) { return !!(q.ready && srvNow() - (q.ready[s] || 0) < READY_MS); }
function sayReady() {
  quietAct(function (x) { var q = x.G.q4; if (!q || q.stage !== 'tip') return false; q.ready = q.ready || [0, 0]; var n = srvNow(); q.ready[S.ME] = n; if (n - (q.ready[1 - S.ME] || 0) < READY_MS) { startLive(q, [0, 0]); x.live = null; } });
}
VIEWS.tip = function (sc, hud) {
  var G = S.G, q = G.q4, me = readyOf(q, S.ME), them = readyOf(q, 1 - S.ME), mins = Math.round(q.len / 60);
  syncClock();
  hudGame(hud, 'Tip-off', null, '4th quarter · ' + clk(q.clock) + ' to play');
  function row(a, b, on) { return h('.pl', h('.nm', { text: a, style: 'flex:1' }), h('span.tag' + (on ? '' : '.dim'), { text: b })); }
  add(sc, h('.hero', { style: 'text-align:center;padding-top:22px' }, h('h2', { text: 'Both game plans are in' }),
      h('p', { text: 'The 4th quarter is played live, with both of you watching at once: ' + mins + ' minutes on a running clock, ' + q.to[S.ME] + ' timeouts each, called while you have the ball.' })),
    h('.sec', h('.box', row('You', me ? 'Ready' : 'Not ready', me), row('The other coach', them ? 'Ready' : 'Not here yet', them))),
    me && !them ? h('p.small.muted', { style: 'text-align:center', text: 'It starts the moment they open the game and tap Ready. Keep this screen open.' }) : null,
    ui.err ? h('.banner', { role: 'alert', text: ui.err }) : null);
  if (!me) foot(btn('Ready', function () { sayReady(); }, '.go'));
  else foot(btn('Start without them', withoutSheet), btn('Tell them you are ready', function () { share('I am ready for the 4th quarter in Sideline, game ' + S.net.code + '.'); }, '.go'));
  if (!tipTimer) tipTimer = setInterval(function () { // keep this coach's Ready fresh while they wait, and show when the other coach turns up
    if (S.V !== 'tip' || !S.G || !S.G.q4 || S.G.q4.stage !== 'tip') { clearInterval(tipTimer); tipTimer = 0; return; }
    if (readyOf(S.G.q4, S.ME) && srvNow() - S.G.q4.ready[S.ME] > 12000) sayReady(); else if (!document.querySelector('#overlay.show')) render();
  }, 4000);
};
function withoutSheet() {
  sheet(h('h2', { text: 'Start without them?' }), h('p.muted', { text: 'Their game plan plays their trips and they cannot call timeouts. If they open the game while it is on, they join live from their next trip.' }),
    h('.row', { style: 'margin-top:14px' }, btn('Wait', function () { closeSheet(); }), btn('Start', function () { closeSheet(); quietAct(function (x) { var q = x.G.q4; if (!q || q.stage !== 'tip') return false; var aw = [0, 0]; aw[1 - S.ME] = 1; startLive(q, aw); x.live = null; }); }, '.go')));
}

// ---------- the live quarter ----------
var RECS = {}; // recordings of the trips this phone played, by game and trip
var LV = { playing: '', resting: '', scene: null, done: {}, posting: '', applying: '', waitKey: '', waitAt: 0, timer: 0 }; // resting: a trip that just ended, its result still up
function doneKey(key) { return S.net.code + '|' + key; }
function iPost(q) { var t = S.G.off; return t === S.ME || !!(q.away && q.away[t]); }
export function liveFriend(sc, hud) {
  var d = S.net.doc, G = S.G, q = G.q4;
  LV.playing = ''; LV.resting = ''; LV.scene = null; // a fresh screen: whatever was on the floor before is gone
  ui.toPlay = false; ui.toOne = null; // a timeout that ended without this coach: nothing of it carries over
  if (!d || !q || q.stage !== 'live') { onDoc(d, true); return; }
  syncClock();
  if (q.away && q.away[S.ME]) quietAct(function (x) { var xq = x.G.q4; if (!xq || !xq.away || !xq.away[S.ME]) return false; xq.away[S.ME] = 0; }); // back: this coach plays their own trips again
  if (!LV.timer) LV.timer = setInterval(tick, 1000);
  var key = curKey(q), L = d.live && d.live.key === key ? d.live : null;
  if (L && !LV.done[doneKey(key)]) { play(sc, hud, L); return; }
  var mine = G.off === S.ME;
  hudGame(hud, '4th quarter', null, clk(q.clock) + ' left · timeouts ' + q.to[S.ME] + '–' + q.to[1 - S.ME]);
  add(sc, h('.hero', { style: 'text-align:center;padding-top:40px' }, h('h2', { text: L ? 'Next trip coming up' : mine ? 'Your ball' : 'Their ball' }),
    h('p.muted', { text: L ? 'Waiting for the last trip to go in the books.' : mine ? 'Bringing it up the floor…' : q.away && q.away[G.off] ? 'Their plan is running for them.' : 'Waiting for their phone to bring it up…' })),
    ui.err ? h('.banner', { role: 'alert', text: ui.err }) : null);
  if (!L && iPost(q)) post();
}
// this phone plays the trip (the coach with the ball, or the coach covering for an away one) and puts it in the shared record
function post() {
  var G = S.G, q = G.q4, t = G.off, key = curKey(q); if (LV.posting === key) return; LV.posting = key;
  var pick = q.oneOff || C.v2.q4Pick(q.plans[t], q4trips(t)), call = q.plans[1 - t].def.call, seed = tripSeed(q);
  var rc = maybeRecorder(seed), res = C.v2.q4Run(G, pick, call, seed, { resume: q.resume, watch: rc ? rc.watch : null }); if (rc) RECS[S.net.code + '|' + key] = rc.finish(); // the V2 court's recording stays on this phone (the other phone makes its own: friendrec.ts)
  quietAct(function (x) {
    var xq = x.G.q4; if (!xq || xq.stage !== 'live' || x.G.off !== t || curKey(xq) !== key || (x.live && x.live.key === key)) return false;
    x.live = { key: key, by: S.ME, t: t, seed: seed, pick: pick, call: call, res: res, at: srvNow() };
    if (t !== S.ME) { xq.away = xq.away || [0, 0]; xq.away[t] = 1; }
  }, function () { if (LV.posting === key) LV.posting = ''; });
}
function applyTrip(key) {
  if (LV.applying === key) return; LV.applying = key;
  quietAct(function (x) {
    var xq = x.G.q4; if (!xq || xq.stage !== 'live' || !x.live || x.live.key !== key || curKey(xq) !== key || x.live.cut != null) return false;
    C.v2.q4Apply(x.G, x.live.pick, x.live.call, x.live.res); xq.oneOff = null; x.live = null;
  }, function () { if (LV.applying === key) LV.applying = ''; });
}
function play(sc, hud, L) { // rec: this phone's own recording of the trip, or the same trip played again here for one (friendrec.ts)
  var G0 = JSON.parse(JSON.stringify(S.G)), own = L.by === S.ME && L.t === S.ME, key = L.key; // own: this phone played its coach's own trip, so its timeouts are exact
  LV.playing = key;
  var away = L.t !== S.ME && S.G.q4.away && S.G.q4.away[L.t];
  LV.scene = liveScene(sc, hud, { key: key, res: L.res, rec: (L.by === S.ME && RECS[doneKey(key)]) || liveRec(G0, L), pick: L.pick, call: L.call, t: L.t, canTO: own, banner: away && !LV.toldAway ? (LV.toldAway = 1, 'The other coach is away: their plan is running') : '',
    note: L.t === S.ME && !own ? 'Your plan ran this trip while you were away.' : '',
    timeout: function (fi) {
      var part = C.v2.q4Run(G0, L.pick, L.call, L.seed, { stopAt: fi, resume: G0.q4.resume });
      LV.playing = ''; LV.done[doneKey(key)] = 1;
      quietAct(function (x) {
        var xq = x.G.q4; if (!xq || xq.stage !== 'live' || x.G.off !== S.ME || !x.live || x.live.key !== key || curKey(xq) !== key || x.live.cut != null || xq.to[S.ME] <= 0) return false;
        C.v2.q4Timeout(x.G, part); xq.stage = 'to'; xq.toBy = S.ME; xq.toAt = srvNow(); xq.oneOff = null; x.live.cut = fi; x.live.res = null; x.pend = [null, null];
      }, function (ok) { if (!ok) ui.err = 'Too late for that timeout: the trip was already over.'; ui.plan = null; ui.toOne = null; onDoc(S.net.doc, true); });
    },
    done: function (rep) {
      keepRep(rep); LV.done[doneKey(key)] = 1; LV.playing = ''; LV.resting = key; // the result stays up for its second; the next trip waits for it (q4Sync)
      if (L.by === S.ME) applyTrip(key);
      return { score: L.res.score, clock: L.res.clock, after: function () { if (LV.resting !== key) return; LV.resting = ''; if (S.V === 'live') onDoc(S.net.doc, true); } };
    } });
}
// the record changed while this coach is on the live screen
export function q4Sync(d) {
  S.net.doc = d; S.net.pend = d.pend || [null, null]; S.net.rep = d.rep; S.net.busy = false; S.G = d.G; S.G.mode = 'friend';
  if (LV.playing && LV.scene) {
    if (d.live && d.live.key === LV.playing && d.live.cut != null) { // the other coach called a timeout: stop where it is
      LV.scene.freeze(d.G.q4.toBy === S.ME ? 'Your timeout' : 'Their timeout'); LV.done[doneKey(LV.playing)] = 1; LV.playing = '';
      setTimeout(function () { if (S.V === 'live') onDoc(S.net.doc, true); }, 1300);
    }
    return; // the trip on the floor plays to its end first
  }
  if (LV.resting) return; // the last trip's result is still up: the screen moves on when it is done (and would restart a trip that had begun)
  onDoc(d, true);
}
// once a second on the live screen: cover for an away coach, and finish a trip whose phone went away
function tick() {
  if (S.V !== 'live' || !S.G || S.G.mode !== 'friend' || !S.net.doc) { clearInterval(LV.timer); LV.timer = 0; return; }
  var d = S.net.doc, q = d.G.q4; if (!q || q.stage !== 'live') return;
  var key = curKey(q), L = d.live && d.live.key === key ? d.live : null;
  if (!L) {
    if (LV.waitKey !== key) { LV.waitKey = key; LV.waitAt = Date.now(); }
    if (iPost(q) || Date.now() - LV.waitAt > TAKEOVER_MS) post();
    return;
  }
  if (L.cut == null && srvNow() > (L.at || 0) + durOf(L) + GRACE_MS) applyTrip(key);
}

// ---------- timeouts in a friend game ----------
// how long a timeout has left (ms), on the server's clock
export function toLeft(q) { return Math.max(0, (q.toAt || 0) + TO_MS - srvNow()); }
// a timeout ran out and only this coach locked in: play resumes with this coach's changes; the other plan stays as it was
var alone = '';
export function resumeAlone() {
  var d = S.net.doc, me = S.ME, st = stageOf(d.G), code = S.net.code; if (alone === code + st) return; alone = code + st;
  function go2(move) {
    quietAct(function (x) {
      var q = x.G.q4; if (!q || q.stage !== 'to' || stageOf(x.G) !== st || !x.pend[me] || (x.pend[1 - me] && x.v !== DOCV_SEALED)) return false;
      if (x.v === DOCV_SEALED && OL.bothSealed(x.pend)) return false; // both are in after all: they open as usual
      var mv = [null, null]; mv[me] = move || x.pend[me]; q4PlansIn(x, mv, 0);
    }, function () { alone = ''; });
  }
  if (d.v !== DOCV_SEALED) { go2(null); return; }
  OL.getCalls(code, st).then(function (calls) {
    var c = calls[me], p = S.net.doc && S.net.doc.pend && S.net.doc.pend[me]; if (!c || !p || OL.sealOf(st, me, c) !== p.h) { alone = ''; return; }
    var mv; try { mv = JSON.parse(c.m); } catch (e) { alone = ''; return; } go2(mv);
  }).catch(function () { alone = ''; });
}

// lock in a game plan, or the changes made in a timeout
export function submitQ4(move) {
  var seed = Math.floor(Math.random() * 1e9) + 1; ui.err = '';
  netAct(function (d) { return docQ4(d, S.ME, move, seed); }); ui.toOne = null;
}
// the timeout clock on the plan screen; on the waiting screen it also resumes play when it runs out
var toTimer = 0;
export function toClock(q, auto) {
  var el = h('p.small.toclk', { role: 'timer', text: '' });
  function upd() { var s = Math.ceil(toLeft(q) / 1000); el.textContent = s > 0 ? 'Back on the floor in ' + s + ' s' + (auto ? ', or as soon as they are done.' : '.') : auto ? 'Back on the floor…' : 'Time is up: lock it in to go back.'; return s; }
  upd(); if (toTimer) clearInterval(toTimer);
  toTimer = setInterval(function () { if (!el.isConnected || !S.G || !S.G.q4 || S.G.q4.stage !== 'to') { clearInterval(toTimer); toTimer = 0; return; } if (upd() <= 0 && auto) resumeAlone(); }, 500);
  return el;
}
export function planWait(sc, hud) {
  var q = S.G.q4, to = q.stage === 'to'; syncClock();
  hudGame(hud, to ? 'Timeout' : 'Game plan', null, '4th quarter · ' + clk(q.clock) + ' left');
  if (!to) { add(sc, waitBox('Your game plan is in', 'When they lock in theirs, you tip off the 4th together. You can close the app.')); return; }
  add(sc, h('.hero', { style: 'text-align:center;padding-top:30px' }, h('h2', { text: 'You are set' }), toClock(q, true)), ui.err ? h('.banner', { text: ui.err }) : null);
}
