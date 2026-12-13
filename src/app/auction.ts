// @ts-nocheck
// Copyright (c) 2026 Shuyang Fei. All rights reserved. Not licensed for use, copying or distribution; see LICENSE.
/* app.js: the auction (split from app.js). */
import { S } from './state';
import { VIEWS, add, h, tag, ui } from './base';
import { C } from '@sl/coach';
import { btn, foot, go, hudGame, leave, render, who } from './frame';
import { docBids, markSeen, netAct, onDoc, waitBox } from './friend';
import { miniGrid, playerLine, playerSheet } from './cards';
import { confirmSheet } from './gamelist';
import { route, saveCpu } from './games';

// ---------- the auction ----------
VIEWS.auction = function (sc, hud) {
  var A = S.G.auc, open = 5 - A.own[S.ME].length, bids = ui.bids, sum = 0, n = 0, id; for (id in bids) if (bids[id]) { sum += bids[id]; n++; }
  var rn = Math.min(A.round, C.ROUNDS), quota = C.aucQuota(A); hudGame(hud, 'Round ' + rn + ' of ' + C.ROUNDS + ': ' + C.RNAME[rn - 1], function () { leave(); });
  if (S.G.mode === 'friend' && S.net.pend[S.ME]) { add(sc, waitBox('Your bids are in.', 'When the other coach locks in, the bids are opened.')); return; }
  add(sc, h('.row', { style: 'margin-top:4px' }, h('.grow', h('.cash', { text: '$' + (A.cash[S.ME] - sum) }), h('.lab', { text: 'left to bid' })), h('div', { style: 'text-align:right' }, h('div', { text: 'You take ' + quota + ' of these ' + quota * 2, style: 'font-weight:700;font-size:16px' }), h('.lab', { text: who(1 - S.ME) + ' has $' + A.cash[1 - S.ME] }))));
  add(sc, h('.note', h('b', { text: 'Secret bids' }), 'High bid takes him and pays. Ties go to whoever has more money left. ' + (rn < C.ROUNDS ? 'Still to come: ' + C.RNAME.slice(rn).join(', ').toLowerCase() + '.' : 'Last round: spend it all.')));
  if (A.own[S.ME].length) add(sc, h('.sec', h('h3', { text: 'Yours so far' }), h('div', A.own[S.ME].map(function (pid) { return h('span.tag.ink', { text: tag(pid) }); }))));
  add(sc, h('.sec', h('h3', { text: 'On the block' }), h('div', C.aucOpen(A).map(function (pid) {
    var p = C.P(pid), b = bids[pid] || 0;
    function set(v) { v = Math.max(0, v); var t = {}; for (var q in bids) t[q] = bids[q]; t[pid] = v; if (!v) delete t[pid]; var err = C.aucCheck(A, S.ME, t); if (err && v > b) { ui.err = err; render(); return; } ui.err = ''; ui.bids = t; render(); }
    return h('.box.lot', playerLine(p, { nested: true, tail: h('.bid', h('button', { text: '−', 'aria-label': 'Lower bid on ' + p.name, onclick: function (e) { e.stopPropagation(); set(b - 1); } }), h('b' + (b ? '' : '.zero'), { text: '$' + b, 'aria-label': 'Bid $' + b }), h('button', { text: '+', 'aria-label': 'Raise bid on ' + p.name, onclick: function (e) { e.stopPropagation(); set(b + 1); } })) }), miniGrid(p));
  }))));
  if (ui.err) add(sc, h('.banner', { text: ui.err }));
  foot(btn(n ? 'Lock in $' + sum : 'Bid nothing this round', function () { if (n) lockBids(); else confirmSheet('Bid nothing this round?', 'You keep all $' + A.cash[S.ME] + ' for the rounds still to come. The other coach can take these players cheap.', 'Bid nothing', function () { lockBids(); }, 'Go back'); }, '.go'));
};
export function lockBids() {
  var b = ui.bids; ui.bids = {}; ui.err = '';
  if (S.G.mode === 'friend') { netAct(function (d) { return docBids(d, S.ME, b); }); return; }
  var rand = C.rng(S.G.seed + S.G.auc.round * 31), cpu = C.aiBids(S.G.auc, 1, S.G.lvl, rand);
  C.aucResolve(S.G.auc, [b, cpu]); if (S.G.auc.done) { S.G.teams = [C.lineup(S.G.auc.own[0]), C.lineup(S.G.auc.own[1])]; S.G.phase = 'play'; }
  saveCpu(); go('reveal');
}
VIEWS.reveal = function (sc, hud) {
  var A = S.G.auc, res = A.last || [];
  hudGame(hud, 'Bids opened');
  add(sc, h('h2', { text: C.RNAME[A.round - 2] + ': sold', style: 'margin-top:6px' }), h('p.muted.small', { text: 'You have $' + A.cash[S.ME] + ' left. ' + who(1 - S.ME) + ' has $' + A.cash[1 - S.ME] + '.' }));
  add(sc, h('.box', res.length ? res.map(function (r, i) {
    var p = C.P(r.id), mine = r.to === S.ME;
    return h('.pl.flipin', { style: 'animation-delay:' + (0.1 + i * 0.16) + 's', onclick: function () { playerSheet(p); } }, h('.grow', { style: 'flex:1' }, h('.nm', { text: p.name }),
      h('.meta', { text: 'You $' + r.b[S.ME] + ' · ' + who(1 - S.ME) + ' $' + r.b[1 - S.ME] + ' · paid $' + r.price + (r.tie ? ' · tie: more money left' : r.forced ? ' · other coach was full' : '') })), h('span.tag' + (mine ? '' : '.bad'), { text: mine ? 'yours' : 'theirs' }));
  }) : h('p.muted', { text: 'No bids from either coach.' })));

  if (S.G.mode === 'friend') markSeen('auc', A.round);
  foot(btn(A.done ? 'See the teams' : 'Next: ' + C.RNAME[A.round - 1], function () { go(A.done ? 'teams' : 'auction'); }, '.go'));
};
VIEWS.teams = function (sc, hud) {
  hudGame(hud, 'The teams');
  [S.ME, 1 - S.ME].forEach(function (t) {
    add(sc, h('.sec', h('h2', h('span.under' + (t === S.ME ? '' : '.red'), { text: S.G.real ? C.TEAMNAME[S.G.real[t]] : t === S.ME ? 'Your five' : (S.G.mode === 'friend' ? 'Their five' : 'The computer\'s five') })),
      h('.box', S.G.teams[t].map(function (pid, i) { var el = playerLine(C.P(pid), { mini: true, lead: h('span.mag' + (t === S.ME ? '' : '.red'), { text: i + 1 }) }); el.classList.add('flipin'); el.style.animationDelay = (120 + (t === S.ME ? 0 : 420) + i * 70) + 'ms'; return el; }))));
  });
  add(sc, h('p.muted.small', { text: 'Numbers 1 to 5 run from your smallest player to your biggest. ' + who(S.G.off) + (S.G.off === S.ME ? ' have' : ' has') + ' the ball first.', style: 'margin-top:12px' }));
  if (S.G.mode === 'friend') markSeen('teams', 1);
  foot(btn('Tip off', function () { ui.tip = Date.now(); route2(); }, '.go'));
};
export function route2() { if (S.G.mode === 'friend') onDoc(S.net.doc, true); else route(); }
