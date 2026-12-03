// @ts-nocheck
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

// ---------- a game with a friend: one shared record, each coach adds his call to it ----------
export var FB = OL.FB;
// Version 3: calls sit in the shared record in the clear. Version 4 (Try V2): calls are sealed (src/online/seal.ts), so the
// coach who calls second cannot peek at the first call. Both open on this build; new games are 4 with V2 on.
export var DOCV = 3, DOCV_SEALED = 4, HOME_URL = 'https://sideline-dys.pages.dev/';
// a friend game can only be played on the same player list: ids are positions in it (games from before the signature are let in)
export function docOk(d) { return !!d && (d.v === DOCV || d.v === DOCV_SEALED) && (!d.rs || d.rs === ST.sig(BB)); }
export function db() { return OL.fbDb(); }
// the friend-game library loads after the game is up: anything that needs the server waits for it once, then goes on
export function needDb(tried, retry) { if (tried || db() || !window.sidelineFb) return false; window.sidelineFb().then(function () { retry(); }); return true; }
export function refOf(code) { var d = db(); return d ? d.ref('rooms/t-' + code.toLowerCase() + '/g') : null; }
// last-active time next to the game record, at most once an hour per game: games nobody has touched for 60 days are cleared
// off the server (scripts/firebase-maint.mjs). Best effort: a refusal (older database rules) changes nothing for the game.
export var stamped = {};
export function stamp(ref, code) { if (!ref || Date.now() - (stamped[code] || 0) < 36e5) return; stamped[code] = Date.now(); try { ref.parent.child('t').set(window.firebase.database.ServerValue.TIMESTAMP, function () { /* best effort */ }); } catch (e) { /* best effort */ } }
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
  if (g.phase === 'auction') return { txt: d.pend[me] ? 'Auction: waiting on them' : 'Auction: your bids', go: !d.pend[me], sc: null };
  if (d.v === DOCV_SEALED && OL.needsOpening(d.pend, me)) return { txt: g.phase === 'auction' ? 'Auction: their bids are in' : 'Their call is in', go: true, sc: sc };
  if (d.pend[me]) return { txt: 'Waiting on them', go: false, sc: sc };
  return { txt: 'Your move', go: true, sc: sc };
}
export function peek() {
  if (needDb(ui.peekTried, function () { ui.peekTried = 1; ui.peekAt = 0; peek(); })) return;
  if (ui.peekAt && Date.now() - ui.peekAt < 15000) return; ui.peekAt = Date.now(); ui.peek = ui.peek || {};
  turns().forEach(function (t) { var r = refOf(t.code); if (!r) return; r.once('value').then(function (sn) { var d = null; try { d = JSON.parse(sn.val()); } catch (e) { d = null; } ui.peek[t.code] = d ? docStatus(d, t.me) : { txt: 'Not found on the server', go: false, dead: true }; var typed = $('#screen input'); if ((S.V === 'home' || S.V === 'games' || S.V === 'friend') && !(typed && typed.value) && !$('#overlay').classList.contains('show')) render(); }).catch(function () { /* offline */ }); });
}
VIEWS.friend = function (sc, hud) {
  add(hud, backBtn(function () { ui.err = ''; go('home'); }), h('.ttl', { text: 'Game with a friend' }));
  var st = ui.fsetup = ui.fsetup || { n: 7, teams: 'auction' }, inp = h('input.txt', { placeholder: 'CODE', maxlength: 6, autocapitalize: 'characters', autocomplete: 'off', 'aria-label': 'Game code' }), mine = turns();
  function seg(key, opts, label) { return h('.seg', { role: 'group', 'aria-label': label }, opts.map(function (o) { return h('button' + (st[key] === o[0] ? '.on' : ''), { text: o[1], onclick: function () { st[key] = o[0]; render(); } }); })); }
  if (mine.length) peek();
  add(sc, h('p', { text: 'Each coach makes a call when they have a minute. When both are in, the possession plays out and you each watch it when you next open the game.' }), recordStrip(),
    mine.length ? h('.sec', h('.row', h('h3.grow', { text: 'Your games', style: 'margin:0' }), btn('All games', function () { go('games'); }, '.plain.sm.lnk')), h('.glist', mine.map(friendRow))) : null,
    h('.sec', h('h3', { text: 'Start one' }), h('.lab', { text: 'Possessions each' }), seg('n', [[5, '5'], [7, '7'], [10, '10']], 'Possessions each'),
      h('.lab', { text: 'Teams', style: 'margin-top:12px' }), seg('teams', [['auction', 'Auction'], ['deal', 'Deal the teams']], 'Teams'),
      h('p.muted.small', { text: st.teams === 'auction' ? '$20 each, three rounds of secret bids. Ties go to whoever has more money left.' : 'Two matched teams, position by position. Tip-off as soon as they join.' }),
      h('div', { style: 'margin-top:10px' }, btn('Start a game and get a code', function () { netCreate(st.n, st.teams); }, '.go'))),
    h('.sec', h('h3', { text: 'Join one' }), h('.row', h('.grow', inp), btn('Join', function () { netOpen(inp.value, false); }, '.sm'))),
    ui.err ? h('.banner', { role: 'alert', text: ui.err }) : null);
};
export function netClose() { if (S.net.ref) { try { S.net.ref.off('value'); } catch (e) { /* fine */ } } S.net = { ref: null, code: '', busy: false, pend: [null, null], rep: null, hold: null, doc: null, seated: '' }; }
export function netCreate(n, teams, tries, tried) {
  if (needDb(tried, function () { netCreate(n, teams, tries, true); })) { ui.err = ''; S.net.busy = true; render(); return; } S.net.busy = false;
  var abc = 'ABCDEFGHJKLMNPQRSTUVWXYZ', code = '', i; for (i = 0; i < 4; i++) code += abc[Math.floor(Math.random() * abc.length)];
  var ref = refOf(code); if (!ref) { ui.err = 'Could not reach the game server. Check your connection.'; render(); return; }
  var seed = Math.floor(Math.random() * 1e9) + 1, g = newGame('friend', n, 0, seed); g.joined = false;
  if (teams === 'deal') { g.deal = true; g.teams = C.deal(seed); g.phase = 'play'; } else g.auc = C.aucNew(seed); // dealt teams skip the auction: The teams comes up as soon as the other coach joins
  var doc = JSON.stringify({ v: isV2() ? DOCV_SEALED : DOCV, rs: ST.sig(BB), rev: 1, G: g, pend: [null, null], rep: null });
  ref.transaction(function (cur) { if (cur == null) return doc; return; }, function (err, ok) {
    if (err) { ui.err = 'Could not reach the game server. Check your connection.'; render(); return; }
    if (!ok) { if ((tries || 0) < 4) netCreate(n, teams, (tries || 0) + 1, true); return; }
    keep(code, 0); stamp(ref, code); if (isV2()) OL.claimSeat(code, 0).catch(function () { /* records only */ }); netOpen(code, true);
  }, false);
}
var seatAsked = '';
export function netOpen(code, created, tried) {
  code = String(code || '').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 6); if (code.length < 4) { ui.err = 'Type the 4 letter game code.'; render(); return; }
  if (needDb(tried, function () { if (S.V === 'lobby' && S.net.code === code && !S.G) netOpen(code, created, true); })) { netClose(); S.net.code = code; S.G = null; ui.err = ''; S.V = 'lobby'; render(true); return; }
  netClose(); var ref = refOf(code); if (!ref) { ui.err = 'Could not reach the game server. Check your connection.'; render(); return; }
  var known = turns().filter(function (t) { return t.code === code; })[0];
  if (!known && isV2() && seatAsked !== code) { seatAsked = code; S.net.code = code; S.G = null; ui.err = ''; S.V = 'lobby'; render(true); mySeat(code).then(function (seat) { if (S.V !== 'lobby' || S.net.code !== code || S.G) return; if (seat != null) keep(code, seat); netOpen(code, created, true); }); return; } // a game this account sits in, opened on another phone: same seat
  seatAsked = '';
  S.net.ref = ref; S.net.code = code; S.ME = known ? known.me : 1; ui.err = ''; ui.perms = {}; ui.pid = null; ui.call = null; ui.bids = {}; ui.shot = null; S.G = null; S.V = 'lobby'; render(true);
  ref.on('value', function (sn) { var v = sn.val(), d = null; if (v == null) { if (!created) { ui.err = 'No game with code ' + code + '. Check the code.'; netClose(); go('friend'); } return; } try { d = JSON.parse(v); } catch (e) { return; } stamp(ref, code); onDoc(d); },
    function () { ui.err = 'The game server refused the connection.'; netClose(); go('friend'); });
}
export function netAct(fn) {
  if (S.net.busy || !S.net.ref) return; S.net.busy = true; render();
  S.net.ref.transaction(function (cur) { if (cur == null) return cur; var d; try { d = JSON.parse(cur); } catch (e) { return; } if (fn(d) === false) return; d.rev = (d.rev || 0) + 1; return JSON.stringify(d); },
    function (err) { S.net.busy = false; if (err) { ui.err = 'Could not save your move. Check your connection and try again.'; render(); return; } stamp(S.net.ref, S.net.code); }, false);
}
export function docBids(d, me, bids) {
  var g = d.G; if (g.phase !== 'auction') return false;
  if (d.v === DOCV_SEALED) return sealedMove(d, me, { b: bids }, 0);
  if (d.pend[me]) return false; d.pend[me] = { b: bids };
  if (d.pend[0] && d.pend[1]) bidsIn(d, [d.pend[0].b, d.pend[1].b]);
}
function bidsIn(d, bids) { var g = d.G; C.aucResolve(g.auc, bids); d.pend = [null, null]; if (g.auc.done) { g.teams = [C.lineup(g.auc.own[0]), C.lineup(g.auc.own[1])]; g.phase = 'play'; } }
export function docPlan(d, me, plan, seed) {
  var g = d.G; if (g.phase !== 'play') return false; if ((me === g.off) !== !!plan.pick) return false;
  if (d.v === DOCV_SEALED) return sealedMove(d, me, plan, seed);
  if (d.pend[me]) return false; d.pend[me] = plan;
  if (d.pend[0] && d.pend[1]) { var o = g.off; d.rep = playOut(g, d.pend[o].pick, d.pend[1 - o].call, seed); d.pend = [null, null]; }
}
function plansIn(d, moves, seed) { var g = d.G, o = g.off; d.rep = playOut(g, moves[o].pick, moves[1 - o].call, seed); d.pend = [null, null]; }

// ---------- sealed calls (game record version 4, src/online/seal.ts) ----------
// The turn a call belongs to: an auction round or a possession. A seal from another turn never opens.
export function stageOf(g) { return g.phase === 'auction' ? 'a' + g.auc.round : 'p' + g.pos; }
// One set of secrets per call, made the first time a transaction tries it and reused on its retries.
var preps = {};
function prepFor(code, stage, me, move) { var k = code + '|' + stage + '|' + me + '|' + JSON.stringify(move); return preps[k] = preps[k] || OL.prepare(OL.roomKey(code), stage, me, move); }
var SECK = function (code) { return 'sl2.sec.' + code; };
function sealedMove(d, me, move, seed) {
  var g = d.G, code = S.net.code, st = stageOf(g), p = prepFor(code, st, me, move), recall = ui.recall === code + '|' + st;
  if (recall ? !OL.recall(d.pend, me, p) : !OL.place(d.pend, me, p)) return false;
  if (OL.isSealed(d.pend[me])) { lsSet(SECK(code), p.secret); OL.keepSecret(code, p.secret).catch(function () { /* the phone's copy is enough */ }); } // kept before the seal is sent
  var both = OL.bothOpen(d.pend); if (both) { if (g.phase === 'auction') bidsIn(d, [both.moves[0].b, both.moves[1].b]); else plansIn(d, both.moves, both.seed); }
  if (recall) d.recalls = (d.recalls || 0) + 1; // the other coach can see a call was made again
}
// This coach sealed a call and the other one has called since: open the seal so the turn plays.
var opening = '';
export function openSeal(d) {
  var code = S.net.code, st = stageOf(d.G), key = code + '|' + st; if (opening === key || ui.recall === key) return; opening = key;
  var local = ls(SECK(code), null), got = local && local.stage === st && local.seat === S.ME ? Promise.resolve(local) : OL.findSecret(code);
  got.then(function (sec) {
    if (S.net.code !== code) { opening = ''; return; }
    var acct = OL.account();
    if (!sec && acct.state === 'unavailable' && acct.why === 'offline') { opening = ''; return; } // the private copy may be on the server: try again when back online
    var cur = S.net.doc && S.net.doc.pend && OL.needsOpening(S.net.doc.pend, S.ME) ? S.net.doc.pend : d.pend;
    if (!sec || sec.stage !== st || sec.seat !== S.ME || !OL.open(cur, S.ME, sec, OL.roomKey(code), st)) { opening = ''; ui.recall = key; S.net.pend = S.net.pend.map(function (x, i) { return i === S.ME ? null : x; }); render();
      sheet(h('h2', { text: 'Make your call again' }), h('p', { text: 'Your last call was not saved on this phone, so it cannot be opened. Make it again. The other coach will see that you did.' }), h('div', { style: 'margin-top:14px' }, btn('OK', function () { closeSheet(); }, '.go'))); return; }
    netAct(function (x) {
      if (x.v !== DOCV_SEALED || stageOf(x.G) !== st || !OL.needsOpening(x.pend, S.ME)) return false;
      var r = OL.open(x.pend, S.ME, sec, OL.roomKey(code), st); if (!r) return false;
      if (x.G.phase === 'auction') bidsIn(x, [r.moves[0].b, r.moves[1].b]); else plansIn(x, r.moves, r.seed);
    });
    setTimeout(function () { if (opening !== key) return; opening = ''; var nd = S.net.doc; if (S.net.code === code && nd && nd.v === DOCV_SEALED && stageOf(nd.G) === st && OL.needsOpening(nd.pend, S.ME)) openSeal(nd); }, 4000); // the write did not go through (busy, offline): try again
  }).catch(function () { opening = ''; });
}
// Which seat the signed-in account holds in a game, or null (no account, not seated, or slow: then it opens as before).
export function mySeat(code) {
  return Promise.race([OL.ensure().then(function (m) { return m.uid ? OL.seatsOf(code).then(function (s) { return s[0] === m.uid ? 0 : s[1] === m.uid ? 1 : null; }) : null; }), new Promise(function (ok) { setTimeout(function () { ok(null); }, 4000); })]).catch(function () { return null; });
}
// the shared record changed (or we finished watching something): work out which screen this coach belongs on
export function onDoc(d, force) {
  if (!d) return;
  if (!docOk(d)) { ui.err = 'This game was started on a different version of Sideline.'; netClose(); go('friend'); return; }
  if (!force && (S.V === 'watch' || S.V === 'draw' || S.V === 'reveal' || S.V === 'teams' || $('#overlay').classList.contains('show'))) { S.net.hold = d; S.net.doc = d; return; }
  S.net.doc = d; S.net.pend = d.pend || [null, null]; S.net.rep = d.rep; S.net.busy = false; S.net.hold = null;
  var g = d.G, s = seen(), was = S.G; S.G = g; S.G.mode = 'friend';
  if (!turns().some(function (t) { return t.code === S.net.code; })) keep(S.net.code, S.ME);
  if (g.ended) { if (d.rep && d.rep.id !== s.rep) { watch(d.rep, afterWatch); return; } go('final'); return; }
  if (!g.joined) { if (S.ME === 1) { if (isV2()) OL.claimSeat(S.net.code, 1).catch(function () { /* records only */ }); netAct(function (x) { if (x.G.joined) return false; x.G.joined = true; }); return; } go('lobby'); return; }
  if (isV2() && !S.net.seated) { S.net.seated = S.net.code; OL.claimSeat(S.net.code, S.ME).catch(function () { /* records only */ }); } // a game joined before V2 was on, or on a phone that had no account yet
  if (d.v === DOCV_SEALED && OL.needsOpening(d.pend, S.ME) && !g.ended && g.phase !== 'final') openSeal(d);
  if (ui.recall && ui.recall.indexOf(S.net.code + '|') === 0) { if (ui.recall === S.net.code + '|' + stageOf(g) && OL.needsOpening(d.pend, S.ME)) { S.net.pend = d.pend.map(function (x, i) { return i === S.ME ? null : x; }); } else { ui.recall = null; } }
  var target;
  if (g.auc && g.auc.last && (s.auc || 1) < g.auc.round) target = 'reveal';
  else if (g.phase === 'auction') target = 'auction';
  else if (!s.teams) target = 'teams';
  else if (d.rep && d.rep.id !== s.rep) { watch(d.rep, afterWatch); return; }
  else if (g.phase === 'final') target = 'final';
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
    S.G ? h('p.small', { text: S.G.n + ' possessions each · ' + (S.G.deal ? 'dealt teams' : 'auction'), style: 'opacity:.75' }) : null), ui.err ? h('.banner', { text: ui.err }) : null);
  if (S.G) foot(btn('Cancel', function () { endSheet({ code: S.net.code, me: S.ME }, true); }, '.side'), btn('Send the invite', function () { share('Play me in Sideline. Game code ' + S.net.code + '.'); }, '.go'));
};
export function waitBox(title, note) {
  return h('div', h('.hero', { style: 'text-align:center;padding-top:30px' }, h('h2', { text: title }), h('p', { text: note })), ui.err ? h('.banner', { text: ui.err }) : null,
    h('div', { style: 'margin-top:16px' }, btn('Tell them it is their move', function () { share('Your move in Sideline, game ' + S.net.code + '.'); }, '.go')), h('div', { style: 'margin-top:10px' }, btn('Home', function () { leave(); })));
}
