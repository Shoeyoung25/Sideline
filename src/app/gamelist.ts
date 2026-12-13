// @ts-nocheck
// Copyright (c) 2026 Shuyang Fei. All rights reserved. Not licensed for use, copying or distribution; see LICENSE.
/* app.js: the games screen (split from app.js). */
import { C } from '@sl/coach';
import { VIEWS, add, h, lsSet, ui } from './base';
import { ICON, backBtn, btn, buzz, closeSheet, go, render, sheet, svg } from './frame';
import { cpuGames, dropCpu, endIt, history, logGame, resumeCpu } from './games';
import { dropTurn, needDb, netOpen, onDoc, peek, refOf, turns } from './friend';
import { quick } from './lessons';
import { boxTable, tripStrip } from './watch';
import { S } from './state';
import { isV2 } from './v2';
import { clk } from './quarter';

// ---------- the games screen: what is still going, and what is finished ----------
export function when(t) { if (!t) return ''; var d = new Date(t), now = new Date(), day = 864e5, d0 = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime(), tm = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  return t >= d0 ? 'Today ' + tm : t >= d0 - day ? 'Yesterday' : d.toLocaleDateString([], { month: 'short', day: 'numeric' }); }
export var LVLN = ['Easy', 'Normal', 'Hard'];
export function cpuStatus(g) { return g.phase === 'auction' ? 'Auction, round ' + Math.min(g.auc.round, C.ROUNDS) : g.q4 && g.q4.stage !== 'done' ? '4th quarter · ' + clk(g.q4.clock) + ' left' : g.pos >= g.n * 2 ? 'Overtime' : 'Possession ' + Math.min(g.n, Math.floor(g.pos / 2) + 1) + ' of ' + g.n; }
// one row: the game itself is one big button (continue), the round button beside it opens what else you can do with it
export function gameRow(o) {
  return h('.gr' + (o.hot ? '.hot' : ''), h('button.gmain', { onclick: function () { buzz(); o.open(); }, 'aria-label': o.label }, o.lead || null,
      h('.gm', h('.gt', { text: o.title }), h('.gs', o.tag ? h('span.gtag' + (o.tagCls || ''), { text: o.tag }) : null, h('span', { text: o.sub }))),
      o.score ? h('.gsc', h('b.me', { text: o.score[0] }), h('b', { text: o.score[1] })) : null),
    o.more ? h('button.more', { onclick: function () { buzz(); o.more(); }, 'aria-label': 'More for ' + o.title }, svg(ICON.dots)) : null);
}
export function cpuRow(g) {
  var title = 'vs CPU · ' + (LVLN[g.lvl] || 'Normal');
  return gameRow({ title: title, sub: cpuStatus(g) + ' · ' + when(g.at), score: g.teams ? g.score : null, open: function () { resumeCpu(g.gid); },
    label: 'Continue ' + title + ', ' + (g.teams ? 'you ' + g.score[0] + ', CPU ' + g.score[1] + ', ' : '') + cpuStatus(g), more: function () { cpuSheet(g); } });
}
export function friendRow(t) {
  var pk = (ui.peek || {})[t.code], title = 'vs Friend · ' + t.code, sub = pk ? pk.txt : 'Checking…';
  return gameRow({ title: title, sub: (pk && pk.go ? '' : sub + ' · ') + when(t.at), tag: pk && pk.go ? sub : pk && pk.dead ? 'Gone' : null, tagCls: pk && pk.go ? '' : '.dim', hot: pk && pk.go, score: pk && pk.sc,
    open: function () { if (pk && pk.dead) { friendSheet(t, pk); return; } netOpen(t.code, false); }, label: (pk && pk.dead ? 'Options for ' : 'Open ') + title + ', ' + sub, more: function () { friendSheet(t, pk); } });
}
export var RESN = { win: 'Won', loss: 'Lost', tie: 'Tied', ended: 'Ended' };
export function logRow(r) {
  var title = RESN[r.res] + ' vs ' + (r.mode === 'friend' ? 'Friend' + (r.code ? ' · ' + r.code : '') : 'CPU · ' + (LVLN[r.lvl] || 'Normal'));
  return gameRow({ title: title, sub: (r.res === 'ended' ? (r.endedBy === 'them' ? 'They ended it' : 'You ended it') + ' · ' : (r.fmt === 'q4' ? r.n + ' possessions + 4th' : r.n + ' possessions each' + (r.trips.length > r.n * 2 ? ' + OT' : '')) + ' · ') + when(r.end), score: r.five ? r.score : null, tag: null,
    open: function () { logSheet(r); }, label: title + ', ' + r.score[0] + ' to ' + r.score[1] + '. Open the box score' });
}
VIEWS.games = function (sc, hud) {
  var cg = cpuGames(), fg = turns(), L = history(), going = cg.length + fg.length;
  if (fg.length) peek();
  add(hud, backBtn(function () { go('home'); }), h('.ttl', { text: 'Your games' }, h('small', { text: going + ' still going · ' + L.length + ' finished' })));
  var fRows = fg.slice().sort(function (a, b) { var pa = (ui.peek || {})[a.code], pb = (ui.peek || {})[b.code]; return (pb && pb.go ? 1 : 0) - (pa && pa.go ? 1 : 0); }); // your move first
  add(sc, h('.sec', { style: 'margin-top:8px' }, h('h3', { text: 'Still going' }), going ? h('.glist', fRows.map(friendRow), cg.map(cpuRow)) : h('p.small', { text: 'Nothing going. Start a quick game or play a friend.' }),
      h('.row', { style: 'margin-top:14px' }, btn('Quick game', quick, '.sm'), btn('Play a friend', function () { go('friend'); }, '.sm'))),
    h('.sec', h('h3', { text: 'Finished' }), L.length ? h('.glist', L.map(logRow)) : h('p.small', { text: 'Finished games show up here with their box score.' }),
      L.length ? h('div', { style: 'margin-top:14px' }, btn('Clear finished games', function () { confirmSheet('Clear all ' + L.length + ' finished games?', 'Their box scores are deleted from this phone. Games still going are kept.', 'Clear them', function () { lsSet('sl2.log', []); }); }, '.plain.sm.lnk')) : null));
};
// a finished game's card: the score, trip by trip, who scored, both fives
export function logSheet(r) {
  var them = r.mode === 'friend' ? 'Them' : 'CPU';
  function scorers(L) { return L && L.length ? L.map(function (x) { return h('.pl', h('.nm', { text: x[0], style: 'flex:1' }), h('.ov', { text: x[1] })); }) : h('p.muted.small', { text: 'Nobody scored.', style: 'margin:0' }); }
  sheet(h('.eyebrow', { text: (r.mode === 'friend' ? 'vs Friend' + (r.code ? ' · ' + r.code : '') : 'vs CPU · ' + (LVLN[r.lvl] || 'Normal')) + ' · ' + when(r.end) }),
    h('h2', { text: RESN[r.res] + (r.five ? ', ' + r.score[0] + ' to ' + r.score[1] : '') }),
    r.res === 'ended' ? h('p', { text: (r.endedBy === 'them' ? 'The other coach ended it' : 'You ended it') + (r.trips.length ? ' after ' + r.trips.length + ' trips.' : ' before tip-off.') }) : h('p', { text: (r.fmt === 'q4' ? r.n + ' possessions each and a live 4th quarter' : r.n + ' possessions each' + (r.trips.length > r.n * 2 ? ', with overtime' : '')) + (r.real ? ', ' + (C.TEAMNAME[r.real[0]] || 'NBA team') + ' against ' + (C.TEAMNAME[r.real[1]] || 'NBA team') + '.' : r.deal ? ', dealt teams.' : ', auction teams.') }),
    h('.logtrips', tripStrip(r.trips, them)),
    r.five ? [r.bx ? [h('.sec', h('h3', { text: 'Your box score' }), boxTable(r.bx[0])), h('.sec', h('h3', { text: them === 'CPU' ? 'CPU box score' : 'Their box score' }), boxTable(r.bx[1]))] : [h('.sec', h('h3', { text: 'Your scorers' }), h('.box', scorers(r.sc[0]))), h('.sec', h('h3', { text: them === 'CPU' ? 'CPU scorers' : 'Their scorers' }), h('.box', scorers(r.sc[1])))],
      h('.sec', h('h3', { text: 'The fives' }), h('.box', h('.lab', { text: 'Yours' }), h('div', r.five[0].map(function (t) { return h('span.tag.ink', { text: t }); })), h('.lab', { text: them === 'CPU' ? 'CPU' : 'Theirs', style: 'margin-top:8px' }), h('div', r.five[1].map(function (t) { return h('span.tag', { text: t }); }))))] : null,
    h('.row.acts', btn('Delete', function () { confirmSheet('Delete this game?', 'Its box score is removed from this phone.', 'Delete', function () { lsSet('sl2.log', history().filter(function (x) { return x.id !== r.id; })); }); }), btn('Close', function () { closeSheet(); }, '.go')));
}
export function confirmSheet(title, note, yes, fn, no) {
  sheet(h('h2', { text: title }), h('p', { text: note }), h('.row', { style: 'margin-top:16px' }, btn(no || 'Keep it', function () { closeSheet(true); render(); }), btn(yes, function () { fn(); closeSheet(true); render(); }, '.go.warn')));
}
export function cpuSheet(g) {
  var sc = g.teams ? 'You ' + g.score[0] + ', CPU ' + g.score[1] : 'Before tip-off';
  sheet(h('.eyebrow', { text: 'vs CPU · ' + (LVLN[g.lvl] || 'Normal') + ' · ' + g.n + ' each' }), h('h2', { text: sc }), h('p', { text: cpuStatus(g) + '. Started ' + when(g.at).toLowerCase() + '.' }),
    h('div', { style: 'margin-top:14px' }, btn('Continue', function () { closeSheet(true); resumeCpu(g.gid); }, '.go')),
    h('.row', { style: 'margin-top:12px' }, btn('End the game', function () { confirmSheet('End this game?', 'It goes into your finished games as ended, at ' + (g.teams ? g.score[0] + ' to ' + g.score[1] : 'tip-off') + '. You cannot pick it up again.', 'End it', function () { dropCpu(g.gid); logGame(endIt(g), 0); }); }),
      btn('Delete', function () { confirmSheet('Delete this game?', 'It is removed from this phone and not kept in your finished games.', 'Delete', function () { dropCpu(g.gid); }); })));
}
export function friendSheet(t, pk) {
  var dead = pk && pk.dead, fin = pk && pk.fin;
  sheet(h('.eyebrow', { text: 'vs Friend · code ' + t.code }), h('h2', { text: pk ? pk.txt : 'Game ' + t.code }), h('p', { text: dead ? 'This game cannot be opened any more. Remove it from your list.' : 'Started ' + when(t.at).toLowerCase() + '. Ending it ends it for both of you. Removing it only takes it off this phone.' }),
    dead ? null : h('div', { style: 'margin-top:14px' }, btn(fin ? 'Open' : 'Continue', function () { closeSheet(true); netOpen(t.code, false); }, '.go')),
    h('.row', { style: 'margin-top:12px' }, dead || fin ? null : btn(pk && pk.lobby ? 'Cancel the game' : 'End the game', function () { endSheet(t, pk && pk.lobby); }),
      btn('Remove', function () { confirmSheet('Remove game ' + t.code + '?', 'It comes off your list on this phone. ' + (dead || fin ? '' : 'The game itself carries on, and the other coach still has it.'), 'Remove', function () { dropTurn(t.code); }); }, dead ? '.go' : '')));
}
// ending a friend game writes it into the shared record, so the other coach sees it ended next time they open it
export function endSheet(t, lobby) {
  confirmSheet(lobby ? 'Cancel game ' + t.code + '?' : 'End game ' + t.code + ' for both of you?', lobby ? 'Nobody has joined yet. The code stops working.' : 'It stops at the current score and goes into your finished games. The other coach sees that you ended it.' + (isV2() ? ' In your records it counts as your loss, unless they have owed a move for two days.' : ''), lobby ? 'Cancel it' : 'End it', function () { netEnd(t.code, t.me); });
}
// Who forfeits a game ended early (it counts in friend records): the coach who ended it, unless the game had been waiting
// on the other coach alone for two days or more. So stalling never pays, and nor does quitting while behind.
export var STALL = 2 * 864e5;
export function endLoser(d, me) { var other = 1 - me, p = d.pend || []; return p[me] && !p[other] && d.wt && Date.now() - d.wt >= STALL ? other : me; }
export function netEnd(code, me, tried) {
  if (needDb(tried, function () { netEnd(code, me, true); })) return;
  var ref = refOf(code), open = S.net.code === code && S.net.ref; if (!ref) { ui.err = 'Could not reach the game server. Check your connection.'; render(); return; }
  ref.transaction(function (cur) { if (cur == null) return cur; var d; try { d = JSON.parse(cur); } catch (e) { return; } if (d.G.phase === 'final') return; d.G.phase = 'final'; d.G.ended = { by: me, lo: endLoser(d, me) }; d.pend = [null, null]; d.rev = (d.rev || 0) + 1; return JSON.stringify(d); },
    function (err, ok, snap) { if (err) { ui.err = 'Could not end the game. Check your connection and try again.'; render(); return; }
      var d = null; try { d = JSON.parse(snap && snap.val ? snap.val() : null); } catch (e) { d = null; }
      if (open && S.net.code === code) { ui.finalSfx = 0; var hd = S.net.hold || d; S.net.hold = null; if (hd) onDoc(hd, true); return; } // the open game moves to its final screen, which files it
      if (d && d.G && d.G.joined) { var g = d.G; g.mode = 'friend'; logGame(g, me, code); } dropTurn(code); render(); }, false); // a game cancelled before anyone joined is not a finished game
}
