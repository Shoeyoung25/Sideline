// @ts-nocheck
// Copyright (c) 2026 Shuyang Fei. All rights reserved. Not licensed for use, copying or distribution; see LICENSE.
/* app.js: a game with a friend (split from app.js). */
import { S as ST } from '@sl/store';
import { BB } from '@sl/data';
import { $, VIEWS, add, h, ls, lsSet, ui } from './base';
import { MAXTURNS } from './games';
import { S } from './state';
import { backBtn, btn, closeSheet, foot, go, leave, render, sheet } from './frame';
import { endSheet, friendRow } from './gamelist';
import { newGame } from './cpu';
import { C } from '@sl/coach';
import { afterWatch, playOut, watch } from './watch';
import { isV2 } from './v2';
import { recordStrip } from './record';
import * as OL from '@sl/online';
import { lengthPick } from './cpu';
import { q4On, q4PlansIn, q4StageKey, q4Sync } from './q4friend';
import { coachedRec, replayKit } from './friendrec';

// ---------- a game with a friend: one shared record, each coach adds his call to it ----------
// Version 3: calls sit in the shared record in the clear. Version 4 (Try V2): calls are sealed (src/online/seal.ts), so the
// coach who calls second cannot peek at the first call. Both open on this build; new games are 4 with V2 on.
export var DOCV = 3, DOCV_SEALED = 4, HOME_URL = OL.SITE_URL;
// a friend game can only be played on the same player list: ids are positions in it (games from before the signature are let in)
export function docOk(d) { return !!d && (d.v === DOCV || d.v === DOCV_SEALED) && (!d.rs || d.rs === ST.sig(BB)); }
export function db() { return OL.fbDb(); }
// the friend-game library loads after the game is up: anything that needs the server waits for it once, then goes on
export function needDb(tried, retry) { if (tried || db() || !window.sidelineFb) return false; window.sidelineFb().then(function () { retry(); }); return true; }
export function refOf(code) { var d = db(); return d ? d.ref(OL.gamePath(code)) : null; }
// last-active time next to the game record, at most once an hour per game: games nobody has touched for OL.EXPIRE_DAYS are cleared
// off the server (scripts/firebase-maint.mjs). Best effort: a refusal (older database rules) changes nothing for the game.
export var stamped = {};
export function stamp(ref, code) { if (!ref || Date.now() - (stamped[code] || 0) < OL.STAMP_MS) return; stamped[code] = Date.now(); try { ref.parent.child('t').set(window.firebase.database.ServerValue.TIMESTAMP, function () { /* best effort */ }); } catch (e) { /* best effort */ } }
export function turns() { return ls('sl2.turns', []); }
export function keep(code, me) { var L = turns(), old = L.filter(function (t) { return t.code === code; })[0]; L = L.filter(function (t) { return t.code !== code; }); L.unshift({ code: code, me: me, at: (old && old.at) || Date.now() }); lsSet('sl2.turns', L.slice(0, MAXTURNS)); }
export function dropTurn(code) { lsSet('sl2.turns', turns().filter(function (t) { return t.code !== code; })); if (ui.peek) delete ui.peek[code]; }
export function seen() { return ls('sl2.seen.' + S.net.code, {}); }
export function markSeen(k, v) { var s = seen(); s[k] = v; lsSet('sl2.seen.' + S.net.code, s); }
export function docStatus(d, me) {
  if (!docOk(d)) return { txt: 'Made on an older version', go: false, dead: true }; var g = d.G, sc = g.teams ? [g.score[me], g.score[1 - me]] : null;
  if (g.ended) return { txt: g.ended.by === me ? 'You ended it' : 'They ended it', go: false, fin: true, sc: sc };
  if (!g.joined) return { txt: 'Waiting for them to join', go: false, lobby: true };
  if (g.phase === 'final') return { txt: 'Final: watch the end', go: false, fin: true, sc: sc };
  var qs = q4On(g);
  if (qs === 'tip') return { txt: '4th quarter: tip off together', go: true, sc: sc, live: true };
  if (qs === 'live' || qs === 'to') return { txt: '4th quarter is live: jump in', go: true, sc: sc, live: true };
  if (qs === 'plan' && !d.pend[me]) return { txt: 'Set your 4th quarter plan', go: true, sc: sc };
  if (d.v === DOCV_SEALED && OL.bothSealed(d.pend)) return { txt: 'Both calls are in: open it', go: true, sc: g.phase === 'auction' ? null : sc }; // either app plays it out
  if (g.phase === 'auction') return { txt: d.pend[me] ? 'Auction: waiting on them' : 'Auction: your bids', go: !d.pend[me], sc: null };
  if (d.pend[me]) return { txt: 'Waiting on them', go: false, sc: sc };
  return { txt: 'Your move', go: true, sc: sc };
}
// how each of this phone's friend games stands, for the games lists: one read per game at most every 15 s, and none
// again once a game is over or gone (it cannot change after that, and a game record can be large)
export function peek() {
  if (needDb(ui.peekTried, function () { ui.peekTried = 1; ui.peekAt = 0; peek(); })) return;
  if (ui.peekAt && Date.now() - ui.peekAt < 15000) return; ui.peekAt = Date.now(); ui.peek = ui.peek || {};
  turns().forEach(function (t) { var was = ui.peek[t.code]; if (was && (was.fin || was.dead)) return; var r = refOf(t.code); if (!r) return; r.once('value').then(function (sn) { var d = null; try { d = JSON.parse(sn.val()); } catch (e) { d = null; } ui.peek[t.code] = d ? docStatus(d, t.me) : { txt: 'Not found on the server', go: false, dead: true }; var typed = $('#screen input'); if ((S.V === 'home' || S.V === 'games' || S.V === 'friend') && !(typed && typed.value) && !$('#overlay').classList.contains('show')) render(); }).catch(function () { /* offline */ }); });
}
VIEWS.friend = function (sc, hud) {
  add(hud, backBtn(function () { ui.err = ''; go('home'); }), h('.ttl', { text: 'Game with a friend' }));
  var st = ui.fsetup = ui.fsetup || { n: 7, teams: 'auction', fmt: 'pos' }, inp = h('input.txt', { placeholder: 'CODE', maxlength: 6, autocapitalize: 'characters', autocomplete: 'off', 'aria-label': 'Game code' }), mine = turns();
  function seg(key, opts, label) { return h('.seg', { role: 'group', 'aria-label': label }, opts.map(function (o) { return h('button' + (st[key] === o[0] ? '.on' : ''), { text: o[1], onclick: function () { st[key] = o[0]; render(); } }); })); }
  if (mine.length) peek();
  add(sc, h('p', { text: 'Each coach makes a call when they have a minute. When both are in, the possession plays out and you each watch it when you next open the game.' }), recordStrip(),
    mine.length ? h('.sec', h('.row', h('h3.grow', { text: 'Your games', style: 'margin:0' }), btn('All games', function () { go('games'); }, '.plain.sm.lnk')), h('.glist', mine.map(friendRow))) : null,
    h('.sec', h('h3', { text: 'Start one' }), lengthPick(st, function (k, o) { return seg(k, o, k === 'fmt' ? 'Game' : 'Possessions each'); }, true),
      h('.lab', { text: 'Teams', style: 'margin-top:12px' }), seg('teams', [['auction', 'Auction'], ['deal', 'Deal the teams']], 'Teams'),
      h('p.muted.small', { text: st.teams === 'auction' ? '$20 each, three rounds of secret bids. Ties go to whoever has more money left.' : 'Two matched teams, position by position. Tip-off as soon as they join.' }),
      h('div', { style: 'margin-top:10px' }, btn('Start a game and get a code', function () { netCreate(st.n, st.teams, 0, false, false, st.fmt); }, '.go'))),
    h('.sec', h('h3', { text: 'Join one' }), h('.row', h('.grow', inp), btn('Join', function () { netOpen(inp.value, false); }, '.sm'))),
    ui.err ? h('.banner', { role: 'alert', text: ui.err }) : null);
};
export function netClose() { var nn = document.getElementById('netnote'); if (nn) nn.remove(); if (S.net.ref) { try { S.net.ref.off('value'); } catch (e) { /* fine */ } } S.net = { ref: null, code: '', busy: false, pend: [null, null], rep: null, hold: null, doc: null, seated: '' }; }
export function netCreate(n, teams, tries, tried, acct, fmt) {
  if (needDb(tried, function () { netCreate(n, teams, tries, true, acct, fmt); })) { ui.err = ''; S.net.busy = true; render(); return; } S.net.busy = false;
  if (isV2() && !acct) { S.net.busy = true; render(); OL.ensure().then(function () { netCreate(n, teams, tries, true, true, fmt); }); return; } // sealed calls need an account: a guest one is made now if needed
  var sealed = isV2() && !!OL.account().uid;
  var abc = 'ABCDEFGHJKLMNPQRSTUVWXYZ', code = '', i; for (i = 0; i < 4; i++) code += abc[Math.floor(Math.random() * abc.length)];
  var ref = refOf(code); if (!ref) { ui.err = 'Could not reach the game server. Check your connection.'; render(); return; }
  var seed = Math.floor(Math.random() * 1e9) + 1, g = newGame('friend', n, 0, seed); g.joined = false; if (isV2() && fmt === 'q4' && n !== 10) g.fmt = 'q4'; // Possessions + a live 4th quarter (q4friend.ts)
  if (teams === 'deal') { g.deal = true; g.teams = C.deal(seed); g.phase = 'play'; } else g.auc = C.aucNew(seed); // dealt teams skip the auction: The teams comes up as soon as the other coach joins
  var doc = JSON.stringify({ v: sealed ? DOCV_SEALED : DOCV, rs: ST.sig(BB), rev: 1, G: g, pend: [null, null], rep: null });
  ref.transaction(function (cur) { if (cur == null) return doc; return; }, function (err, ok) {
    if (err) { ui.err = 'Could not reach the game server. Check your connection.'; render(); return; }
    if (!ok) { if ((tries || 0) < 4) netCreate(n, teams, (tries || 0) + 1, true, acct, fmt); return; }
    keep(code, 0); stamp(ref, code); S.net.busy = false;
    if (!sealed) { netOpen(code, true); return; }
    // take seat 0 before anyone can join; if that fails the game falls back to calls in the clear (version 3)
    OL.claimSeat(code, 0).then(function (s) { return s[0] === OL.account().uid; }, function () { return false; }).then(function (seated) {
      if (seated) { netOpen(code, true); return; }
      ref.transaction(function (cur) { var d; try { d = JSON.parse(cur); } catch (e) { return; } if (!d || d.G.joined) return; d.v = DOCV; return JSON.stringify(d); }, function () { netOpen(code, true); }, false);
    });
  }, false);
}
var seatAsked = '';
export function netOpen(code, created, tried) {
  code = String(code || '').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 6); if (code.length < 4) { ui.err = 'Type the 4 letter game code.'; render(); return; }
  if (needDb(tried, function () { if (S.V === 'lobby' && S.net.code === code && !S.G) netOpen(code, created, true); })) { netClose(); S.net.code = code; S.G = null; ui.err = ''; S.V = 'lobby'; render(true); return; }
  netClose(); var ref = refOf(code); if (!ref) { ui.err = 'Could not reach the game server. Check your connection.'; render(); return; }
  var known = turns().filter(function (t) { return t.code === code; })[0];
  if (!known && isV2() && seatAsked !== code) { seatAsked = code; S.net.code = code; S.G = null; ui.err = ''; S.V = 'lobby'; render(true); mySeat(code).then(function (seat) {
    if (S.V !== 'lobby' || S.net.code !== code || S.G) return;
    if (seat === 'full') { seatAsked = ''; ui.err = FULL; S.net.code = ''; go('friend'); return; } // two other coaches sit in it: never open it as one of them
    if (seat != null) keep(code, seat); netOpen(code, created, true); }); return; } // a game this account sits in, opened on another phone: same seat
  seatAsked = '';
  S.net.ref = ref; S.net.code = code; S.ME = known ? known.me : 1; ui.err = ''; ui.perms = {}; ui.pid = null; ui.call = null; ui.bids = {}; ui.shot = null; S.G = null; S.V = 'lobby'; render(true);
  ref.on('value', function (sn) { var v = sn.val(), d = null; if (v == null) { if (!created) { ui.err = 'No game with code ' + code + '. Check the code.'; netClose(); go('friend'); } return; } try { d = JSON.parse(v); } catch (e) { return; } stamp(ref, code); onDoc(d); },
    function () { ui.err = 'The game server refused the connection.'; netClose(); go('friend'); });
}
// a move that has not gone through after a few seconds (no signal): say so, rather than spin with no word. It still goes in on its own.
export var SLOW = 'No connection right now. Your move goes in as soon as you are back online.';
var slowN = 0;
function watchSlow() { var n = ++slowN, code = S.net.code; setTimeout(function () { if (n !== slowN || !S.net.busy || S.net.code !== code || ui.err) return; ui.err = SLOW; render(); netNote(SLOW, true); }, 7000); }
function slowDone() { slowN++; netNote(''); if (ui.err !== SLOW) return false; ui.err = ''; return true; }
// The play and defense screens have no place for a message, so a friend game's network trouble shows in a note over them.
var noteT = 0;
export function netNote(txt, stay) {
  var el = document.getElementById('netnote'); clearTimeout(noteT);
  if (!txt || !S.G || S.G.mode !== 'friend' || (S.V !== 'off' && S.V !== 'def')) { if (el) el.remove(); return; }
  if (!el) { el = h('div#netnote', { role: 'alert', style: 'position:fixed;z-index:30;left:50%;transform:translateX(-50%);top:calc(64px + env(safe-area-inset-top));width:min(440px,calc(100% - 28px));box-sizing:border-box;padding:11px 14px;border-radius:14px;background:var(--white);color:var(--ink);font:700 13.5px/1.35 var(--f);box-shadow:0 4px 0 rgba(0,0,0,.25)' }); document.body.appendChild(el); }
  el.textContent = txt; if (!stay) noteT = setTimeout(function () { netNote(''); }, 6000);
}
export function netAct(fn) {
  if (S.net.busy || !S.net.ref) return; S.net.busy = true; render(); queued = null; watchSlow();
  S.net.ref.transaction(function (cur) { if (cur == null) return cur; var d; try { d = JSON.parse(cur); } catch (e) { return; } if (fn(d) === false) return; d.rev = (d.rev || 0) + 1; return JSON.stringify(d); },
    function (err) { S.net.busy = false; slowDone(); var q = queued; queued = null; if (q && !err) { sendSealed(q); return; } if (err) { ui.err = 'Could not save your move. Check your connection and try again.'; render(); netNote(ui.err); return; } stamp(S.net.ref, S.net.code); }, false);
}
export function docBids(d, me, bids) {
  var g = d.G; if (g.phase !== 'auction' || d.pend[me]) return false;
  if (d.v === DOCV_SEALED) { queued = { move: { b: bids }, stage: stageOf(g) }; return false; } // sent outside the transaction (sendSealed)
  d.pend[me] = { b: bids };
  if (d.pend[0] && d.pend[1]) bidsIn(d, [d.pend[0].b, d.pend[1].b]);
}
function bidsIn(d, bids) { var g = d.G; C.aucResolve(g.auc, bids); d.pend = [null, null]; if (g.auc.done) { g.teams = [C.lineup(g.auc.own[0]), C.lineup(g.auc.own[1])]; g.phase = 'play'; } }
export function docPlan(d, me, plan, seed) {
  var g = d.G; if (g.phase !== 'play' || d.pend[me]) return false; if ((me === g.off) !== !!plan.pick) return false;
  if (d.v === DOCV_SEALED) { queued = { move: plan, stage: stageOf(g) }; return false; }
  d.pend[me] = plan; d.wt = Date.now();
  if (d.pend[0] && d.pend[1]) plansIn(d, [d.pend[0], d.pend[1]], seed);
}
// a 4th quarter game plan, or the changes made in a timeout: { plan, one } (one: the play for the trip a timeout stopped)
export function docQ4(d, me, move, seed) {
  var g = d.G, qs = q4On(g); if ((qs !== 'plan' && qs !== 'to') || d.pend[me]) return false;
  if (d.v === DOCV_SEALED) { queued = { move: move, stage: stageOf(g) }; return false; }
  d.pend[me] = move; d.wt = Date.now();
  if (d.pend[0] && d.pend[1]) q4PlansIn(d, [d.pend[0], d.pend[1]], seed);
}
function plansIn(d, moves, seed) {
  var g = d.G, o = g.off, g0 = JSON.parse(JSON.stringify(g));
  d.rep = playOut(g, moves[o].pick, moves[1 - o].call, seed); d.pend = [null, null];
  d.rep.re = replayKit(g0, g, moves[o].pick); // so the phone that watches it can play it again for the V2 court (friendrec.ts)
}

// ---------- sealed calls (game record version 4, src/online/seal.ts) ----------
// The turn a call belongs to: an auction round or a possession. Calls are kept per turn and never reused.
export function stageOf(g) { var qs = q4On(g); return qs === 'plan' || qs === 'to' ? q4StageKey(g.q4) : g.phase === 'auction' ? 'a' + g.auc.round : 'p' + g.pos; }
// A call made on a sealed game: docBids/docPlan leave it here, and netAct sends it once its transaction has stood down.
var queued = null;
export function sendSealed(q) {
  var code = S.net.code, me = S.ME; S.net.busy = true; render(); watchSlow();
  function fail(msg) { S.net.busy = false; slowDone(); ui.err = msg; render(); netNote(msg); }
  OL.ensure().then(function (acct) {
    if (!acct.uid) { fail('Could not sign in to the game server. Check your connection and try again.'); return null; }
    return OL.seatsOf(code).then(function (seats) {
      if (seats[me] !== acct.uid) { fail('This game is tied to another account, so your call cannot be sent from here.'); return null; }
      return OL.putCall(code, q.stage, me, OL.makeCall(q.move)); // written once: a call already there (sent before) stands
    });
  }).then(function (call) {
    if (call === undefined || S.net.code !== code) return;
    if (!call) { fail('Could not send your call. Check your connection and try again.'); return; }
    var h = OL.sealOf(q.stage, me, call);
    S.net.ref.transaction(function (cur) {
      if (cur == null) return cur; var d; try { d = JSON.parse(cur); } catch (e) { return; }
      if (d.v !== DOCV_SEALED || d.G.ended || d.G.phase === 'final' || stageOf(d.G) !== q.stage || d.pend[me]) return;
      d.pend[me] = { h: h }; d.wt = Date.now(); d.rev = (d.rev || 0) + 1; return JSON.stringify(d);
    }, function (err) { S.net.busy = false; var was = slowDone(); if (err) { ui.err = 'Could not save your move. Check your connection and try again.'; render(); netNote(ui.err); return; } stamp(S.net.ref, code); if (was && (S.V === 'off' || S.V === 'def' || S.V === 'auction' || S.V === 'plan')) render(); }, false);
  }).catch(function () { fail('Could not send your call. Check your connection and try again.'); });
}
// Both seals are in: read both calls (the rules allow it now), check them and play. Either coach's app can do it, and the
// transaction makes sure it happens once.
var opening = '';
export function openCalls(d) {
  var code = S.net.code, st = stageOf(d.G), key = code + '|' + st; if (opening === key) return; opening = key;
  OL.getCalls(code, st).then(function (calls) {
    if (S.net.code !== code || !S.net.ref) { opening = ''; return; }
    if (calls[0] && calls[1]) netAct(function (x) {
      if (x.v !== DOCV_SEALED || stageOf(x.G) !== st || !OL.bothSealed(x.pend) || x.G.ended) return false;
      var r = OL.openBoth(x.pend, st, calls); if (!r) return false;
      if (x.G.phase === 'auction') bidsIn(x, [r.moves[0].b, r.moves[1].b]); else if (q4On(x.G) === 'plan' || q4On(x.G) === 'to') q4PlansIn(x, r.moves, r.seed); else plansIn(x, r.moves, r.seed);
    });
    setTimeout(function () { if (opening !== key) return; opening = ''; var nd = S.net.doc; if (S.net.code === code && nd && nd.v === DOCV_SEALED && stageOf(nd.G) === st && OL.bothSealed(nd.pend) && !nd.G.ended) openCalls(nd); }, 4000); // not played yet (busy, offline, the other app first): look again
  }).catch(function () { opening = ''; });
}
// Joining: on a sealed game the joining coach needs seat 1 under their account first (the rules keep calls to the seats).
var joining = '';
function joinAs1(d) {
  var code = S.net.code;
  if (d.v !== DOCV_SEALED) { if (isV2()) OL.claimSeat(code, 1).catch(function () { /* records only */ }); netAct(function (x) { if (x.G.joined) return false; x.G.joined = true; }); return; }
  if (joining === code) return; joining = code;
  OL.claimSeat(code, 1).then(function (s) {
    joining = ''; if (S.net.code !== code) return;
    var me = OL.account().uid;
    if (me && s[1] === me) { netAct(function (x) { if (x.G.joined) return false; x.G.joined = true; }); return; }
    ui.err = !me ? 'This game needs a connection to the game server to join. Check your connection and try again.' : FULL; netClose(); go('friend');
  }, function () { joining = ''; });
}
// Which seat the signed-in account holds in a game: 0, 1, 'full' (both seats are other accounts'), or null (no account, a free
// seat, or slow: then it opens as before).
export var FULL = 'This game already has two coaches. If it is yours, open it on the phone you started or joined it on.';
export function mySeat(code) {
  return Promise.race([OL.ensure().then(function (m) { return m.uid ? OL.seatsOf(code).then(function (s) { return s[0] === m.uid ? 0 : s[1] === m.uid ? 1 : s[0] && s[1] ? 'full' : null; }) : null; }), new Promise(function (ok) { setTimeout(function () { ok(null); }, 4000); })]).catch(function () { return null; });
}
// the shared record changed (or we finished watching something): work out which screen this coach belongs on
export function onDoc(d, force) {
  if (!d) return;
  if (!docOk(d)) { ui.err = 'This game was started on a different version of Sideline.'; netClose(); go('friend'); return; }
  if (!force && S.V === 'live' && S.G && S.G.mode === 'friend') { q4Sync(d); return; } // the live 4th: the trip on the floor finishes first
  if (!force && (S.V === 'watch' || S.V === 'draw' || S.V === 'reveal' || S.V === 'teams' || $('#overlay').classList.contains('show'))) { S.net.hold = d; S.net.doc = d; return; }
  S.net.doc = d; S.net.pend = d.pend || [null, null]; S.net.rep = d.rep; S.net.busy = false; S.net.hold = null;
  var g = d.G, s = seen(), was = S.G; S.G = g; S.G.mode = 'friend';
  if (!turns().some(function (t) { return t.code === S.net.code; })) keep(S.net.code, S.ME);
  if (g.ended && !g.joined) { // cancelled in the lobby: nothing was played, so nothing to show or file
    var mine = g.ended.by === S.ME; dropTurn(S.net.code); ui.err = mine ? '' : 'Game ' + S.net.code + ' was cancelled before anyone joined.'; netClose(); go('friend'); return;
  }
  if (g.ended) { if (d.rep && d.rep.id !== s.rep) { watch(coachedRec(d.rep), afterWatch); return; } go('final'); return; }
  if (!g.joined) { if (S.ME === 1) { joinAs1(d); return; } go('lobby'); return; }
  if (isV2() && !S.net.seated) { S.net.seated = S.net.code; OL.claimSeat(S.net.code, S.ME).catch(function () { /* records only */ }); } // a game joined before V2 was on, or on a phone that had no account yet
  if (d.v === DOCV_SEALED && OL.bothSealed(d.pend) && !g.ended && g.phase !== 'final') openCalls(d);
  var target;
  if (g.auc && g.auc.last && (s.auc || 1) < g.auc.round) target = 'reveal';
  else if (g.phase === 'auction') target = 'auction';
  else if (!s.teams) target = 'teams';
  else if (d.rep && d.rep.id !== s.rep) { watch(coachedRec(d.rep), afterWatch); return; }
  else if (g.phase === 'final') target = 'final';
  else if (q4On(g)) { // the 4th quarter: the plan (and timeouts), the tip-off, the live quarter
    var qs = q4On(g); target = qs === 'tip' ? 'tip' : qs === 'live' ? 'live' : 'plan';
    if (target === 'plan' && !S.net.pend[S.ME] && ((S.V === 'def' && ui.planDef) || (S.V === 'off' && ui.toPlay) || S.V === 'draw')) return; // still drawing up the plan
    if (target === 'plan' && S.V === 'plan' && was && was.q4 && was.q4.stage === qs && !S.net.pend[S.ME] && !force) return; // still setting it: leave the screen alone
  }
  else target = g.off === S.ME ? 'off' : 'def';
  if (target === S.V && was && was.pos === g.pos && (target === 'off' || target === 'def' || target === 'auction') && !S.net.pend[S.ME]) return; // still composing the same call: leave the screen alone
  go(target);
}
export function share(txt) {
  var url = (/^https?:$/.test(location.protocol) && !/^(localhost|127\.)/.test(location.hostname) ? location.origin + location.pathname : HOME_URL) + '?g=' + S.net.code; // inside the native app the page lives at capacitor://localhost, which a friend cannot open
  shareOut(txt, url, function (m) { ui.err = m; render(); });
}
// the phone's own share sheet (the app's, or the browser's); with neither, the link is copied
export function shareOut(txt, url, tell) {
  var nt = window.SLNative, p = nt ? nt.share({ title: 'Sideline', text: txt, url: url }) : navigator.share ? navigator.share({ title: 'Sideline', text: txt, url: url }).then(function () { return true; }, function (e) { return !(e && e.name !== 'AbortError'); }) : Promise.resolve(false);
  p.then(function (ok) { if (ok) return; var all = txt + ' ' + url; try { navigator.clipboard.writeText(all).then(function () { tell('Copied. Paste it into a message.'); }, function () { tell('Send this: ' + all); }); } catch (e) { tell('Send this: ' + all); } });
}
VIEWS.lobby = function (sc, hud) {
  add(hud, backBtn(function () { leave(); }), h('.ttl', { text: 'Game with a friend' }));
  add(sc, h('.hero', { style: 'text-align:center' }, h('.lab', { text: 'Game code' }), h('.code', { text: S.net.code }), h('p', { text: S.G ? 'Send this to the other coach. ' + (S.G.deal ? 'The teams are dealt as soon as they join.' : 'The auction opens when they join.') + ' You can close the app and come back.' : 'Opening the game…' }),
    S.G ? h('p.small', { text: S.G.n + ' possessions each' + (S.G.fmt === 'q4' ? ' + a live ' + (S.G.n === 7 ? 3 : 2) + ' minute 4th' : '') + ' · ' + (S.G.deal ? 'dealt teams' : 'auction'), style: 'opacity:.75' }) : null), ui.err ? h('.banner', { text: ui.err }) : null);
  if (S.G) foot(btn('Cancel', function () { endSheet({ code: S.net.code, me: S.ME }, true); }, '.side'), btn('Send the invite', function () { share('Play me in Sideline. Game code ' + S.net.code + '.'); }, '.go'));
};
export function waitBox(title, note) {
  return h('div', h('.hero', { style: 'text-align:center;padding-top:30px' }, h('h2', { text: title }), h('p', { text: note })), ui.err ? h('.banner', { text: ui.err }) : null,
    h('div', { style: 'margin-top:16px' }, btn('Tell them it is their move', function () { share('Your move in Sideline, game ' + S.net.code + '.'); }, '.go')), h('div', { style: 'margin-top:10px' }, btn('Home', function () { leave(); })));
}
