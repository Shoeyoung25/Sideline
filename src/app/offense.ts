// @ts-nocheck
// Copyright (c) 2026 Shuyang Fei. All rights reserved. Not licensed for use, copying or distribution; see LICENSE.
/* app.js: offense: the play, who is where, the fallback (split from app.js). */
import { VIEWS, add, clone, h, ls, lsSet, tag, ui } from './base';
import { C } from '@sl/coach';
import { S } from './state';
import { ICON, btn, buzz, closeSheet, dk, fitBoard, fitText, hudGame, render, sheet, svg, who } from './frame';
import { B } from '@sl/board';
import { docPlan, netAct, waitBox } from './friend';
import { openDraw } from './draw';
import { sfx } from './sound';
import { playerLine } from './cards';
import { afterWatch, playOut, watch } from './watch';
import { saveCpu } from './games';

// ---------- offense: the play, who is where, and what to fall back on ----------
export function myPlays() { return ls('sl2.plays', []); }
export function savePlays(L) { var tmp = L.filter(function (p) { return p.tmp; }); lsSet('sl2.plays', L.filter(function (p) { return !p.tmp; }).slice(-12).concat(tmp)); } // a lesson's practice plays never push out one of yours
export function dropTmpPlays() { var L = myPlays(); if (L.some(function (p) { return p.tmp; })) lsSet('sl2.plays', L.filter(function (p) { return !p.tmp; })); }
export function allPlays() { return myPlays().concat(C.PLAYS); }
export function findPlay(pid) { return allPlays().filter(function (p) { return p.id === pid; })[0] || C.PLAYS[0]; }
export function permFor(p) { if (!ui.perms[p.id]) ui.perms[p.id] = C.ROLES[p.id] ? C.fitPerm(p.id, S.G.teams[S.ME]) : [0, 1, 2, 3, 4]; return ui.perms[p.id]; }
export function fbGet() { var f = ls('sl2.fb', { style: 'motion' }); if (!f || !f.style) f = { style: 'motion' }; return f; }
export function fbFocus(f) { // the go-to man: the coach's pick, or the best fit for that style
  if (f.style === 'motion') return null; if (f.focus != null && f.focus >= 0 && f.focus < 5) return f.focus;
  var a = C.aiFallback(S.G.teams[S.ME]), ids = S.G.teams[S.ME], best = 0, k; if (a.style === f.style && a.focus != null) return a.focus;
  for (k = 1; k < 5; k++) { var p = C.P(ids[k]).c, q = C.P(ids[best]).c; if ((f.style === 'post' ? p.ins + p.pwr : p.hdl + p.ins) > (f.style === 'post' ? q.ins + q.pwr : q.hdl + q.ins)) best = k; } return best;
}
export function situation(pos) {
  if (pos == null) pos = S.G.pos; var mine = Math.floor(pos / 2) + 1, ot = pos >= S.G.n * 2;
  var q = S.G.q4; if (q && S.G.phase === 'final') return 'Possessions + 4th quarter'; if (S.G.phase === 'final' && S.V === 'final') return S.G.mode === 'learn' ? 'Practice' : S.G.n + ' possessions each' + (S.G.hist.length > S.G.n * 2 ? ' · overtime' : ''); /* the final screen: what kind of game it was */ if (q && pos >= q.pos0) { if (q.stage !== 'done' || pos < q.posEnd) return '4th quarter'; ot = true; } // after a live 4th, a tie goes to one more coached trip each
  if (S.G.fmt === 'q4' && !q && S.G.n * 2 - pos <= 2) return 'Possession ' + Math.min(mine, S.G.n) + ' of ' + S.G.n + ' · then the 4th';
  return (S.G.mode === 'learn' ? 'Practice · ' : '') + (ot ? 'Overtime' : 'Possession ' + Math.min(mine, S.G.n) + ' of ' + S.G.n + (S.G.n * 2 - pos <= 2 ? ' · last one' : ''));
}
export function lastLine() {
  var hst = S.G.hist[S.G.hist.length - 1]; if (!hst) return null;
  return h('p.small.muted', { style: 'margin-top:6px', text: 'Last: ' + who(hst.off) + (hst.pts ? ' scored ' + hst.pts : ' came up empty') + (hst.off !== S.ME ? ' with ' + (hst.name || 'a play') + '.' : ' against ' + (hst.dtxt || 'their defense') + '.') });
}
// the "Their last defense" note never sits on a player: when it would cover a spot or a name (a phone held sideways puts the
// top of the key right under it), it comes off the court, as it does on the smallest phones
function offCourt(stage, cv, base, Vw) {
  var pill = stage.querySelector('.bl .pill.soft'); if (!pill || !Vw || !Vw.X) return;
  var pr = pill.getBoundingClientRect(), cr = cv.getBoundingClientRect(), s = Vw.s || 7; if (!pr.width) return;
  if (base.setup.some(function (q) { var x = cr.left + Vw.X(q[0]), y = cr.top + Vw.Y(q[1]); return x + 3.2 * s > pr.left && x - 3.2 * s < pr.right && y + 3.4 * s > pr.top && y - 1.8 * s < pr.bottom; })) pill.style.display = 'none';
}
export function playCard(p, onPick, w) {
  var n = 0; S.G.hist.filter(function (x) { return x.off === S.ME; }).slice(-3).forEach(function (x) { if (x.pid === p.id) n++; });
  var c2 = h('canvas'), el = h('.pc' + (p.id === ui.pid ? '.on' : ''), { onclick: function () { buzz(); onPick(p); } }, c2, h('b', { text: p.name }), n ? h('.seen', { text: n > 1 ? 'Known' : 'Seen' }) : null);
  setTimeout(function () { B.diagram(c2, B.compile(p, true), w || 88, { small: true, depth: 33 }); }, 0); return el;
}
VIEWS.off = function (sc, hud) {
  var mine = myPlays(), plays = allPlays(); if (!ui.pid || !plays.some(function (p) { return p.id === ui.pid; })) ui.pid = plays[0].id;
  var base = findPlay(ui.pid), perm = permFor(base), ids = S.G.teams[S.ME], names = perm.map(function (s) { return tag(ids[s]); }), roles = C.ROLES[base.id] || [];
  hudGame(hud, 'Your ball');
  if (S.G.mode === 'friend' && S.net.pend[S.ME]) { add(sc, waitBox('Your play is in.', 'When the other coach sets a defense, it plays out. Come back any time to watch.')); return; }
  sc.classList.add('scene');
  var theirLast = S.G.calls && S.G.calls[1 - S.ME] && S.G.calls[1 - S.ME].length ? S.G.calls[1 - S.ME][S.G.calls[1 - S.ME].length - 1] : null;
  var cv = h('canvas', { role: 'img', 'aria-label': 'The court: ' + base.name + '. ' + names.map(function (n, k) { return n + ' at spot ' + (k + 1); }).join(', ') + '. Tap two players to swap them.' }), stage = h('.stage', cv, h('.tl', h('span.pill.dark', { text: base.name })),
    h('.bl', { style: 'pointer-events:auto' }, theirLast ? h('span.pill.soft', { text: 'Their last defense: ' + C.callText(theirLast, ids) }) : null));
  var shown2 = B.compile(base, true), hi = {}; if (ui.swapA != null) hi[ui.swapA] = B.COL.go;
  var hand = h('.hand', h('.pc.new', { onclick: function () { openDraw(null); } }, svg(ICON.pencil), h('b', { text: 'Draw' })), mine.slice().reverse().concat(C.PLAYS).map(function (p) { return playCard(p, function (q) { ui.pid = q.id; ui.swapA = null; ui.keepScroll = hand.scrollLeft; render(); }); }));
  var fb = fbGet(), lead = roles[0] ? tag(ids[perm[roles[0][0]]]) : tag(ids[perm[base.ball || 0]]), ls = C.lateSpot(S.G), late3 = ls && ls.final && ls.lead >= 3;
  if (ui.shot == null) ui.shot = late3 ? 'must3' : 'best';
  add(sc, stage, h('.dock', hand, h('.seg.shot' + (late3 ? '.late' : ''), { role: 'group', 'aria-label': 'Shot call' }, SHOTS.map(function (o) { return h('button' + (ui.shot === o[0] ? '.on' : ''), { text: o[1], 'aria-pressed': ui.shot === o[0] ? 'true' : 'false', onclick: function () { ui.shot = o[0]; buzz(); ui.keepScroll = hand.scrollLeft; render(); } }); })),
    ui.shot === 'best' ? null : h('p.hint', { text: late3 && ui.shot === 'must3' ? 'Down ' + ls.lead + ', last ball: threes only. They know it is coming, so expect a hand up.' : SHOT_NOTE[ui.shot] }), h('.dkrow', dk('book', 'Plays', playsSheet, plays.length + ' plays'), dk('people', 'Lineup', lineupSheet, lead), dk('swap', 'If it breaks', backupSheet, C.byId(C.STYLES, fb.style).name), dk('flag', 'Leash', function () { leashSheet('sl2.ofree', false); }, LEASH_NAME[ls2free('sl2.ofree')]), dk('pencil', 'Edit', function () { openDraw(base); }, base.mine ? 'Yours' : 'Make a copy')),
    btn('Run it', function () { sfx('whistle'); submitOff(); }, '.go')));
  var fan = arcHand(hand);
  if (ui.keepScroll) { var ks = ui.keepScroll; ui.keepScroll = 0; hand.scrollLeft = ks; fan(); setTimeout(function () { hand.scrollLeft = ks; fan(); }, 0); } else setTimeout(function () { var on = hand.querySelector('.pc.on'); if (on) hand.scrollLeft = Math.max(0, on.offsetLeft - 120); fan(); }, 0);
  setTimeout(function () {
    var f = fitBoard(stage), o = { nums: perm.map(function (s) { return s + 1; }), names: names, hi: hi, depth: f.depth, noName: f.noName }, Vw = B.diagram(cv, shown2, f.w, o); fitText(sc); offCourt(stage, cv, base, Vw); // the court has its width now, and a sideways phone narrows the tray beside it
    if (ui.inkPid !== base.id + perm.join('')) { ui.inkPid = base.id + perm.join(''); B.inkOn(cv, shown2, f.w, o, 360); }
    cv.onclick = function (e) { // tap two players to swap who stands where
      var r = cv.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top, best = -1, bd = Vw.s * 3.2;
      base.setup.forEach(function (q, k) { var d = Math.hypot(Vw.X(q[0]) - x, Vw.Y(q[1]) - y); if (d < bd) { bd = d; best = k; } });
      if (best < 0) { if (ui.swapA != null) { ui.swapA = null; render(); } return; }
      if (ui.swapA == null) ui.swapA = best; else { if (ui.swapA !== best) { var np = perm.slice(), t = np[ui.swapA]; np[ui.swapA] = np[best]; np[best] = t; ui.perms[base.id] = np; } ui.swapA = null; }
      buzz(); ui.keepScroll = hand.scrollLeft; render();
    };
  }, 0);
};
// the plays fan out like a hand of cards: each card leans and shrinks a little by how far it sits from the middle of the strip
export function arcHand(hand) {
  var raf = 0, still = 0;
  function lay() {
    raf = 0; if (!hand.isConnected) return; var w = hand.clientWidth, half = Math.max(140, w / 2), base = hand.offsetLeft;
    Array.prototype.forEach.call(hand.children, function (c) {
      var x = (c.offsetParent === hand ? 0 : -base) + c.offsetLeft - hand.scrollLeft + c.offsetWidth / 2, d = Math.max(-1, Math.min(1, (x - w / 2) / half));
      c.style.setProperty('--ar', (d * 5).toFixed(2) + 'deg'); c.style.setProperty('--as', (1 - Math.abs(d) * 0.07).toFixed(3));
    });
  }
  hand.classList.add('arc');
  hand.addEventListener('scroll', function () { hand.classList.add('moving'); clearTimeout(still); still = setTimeout(function () { hand.classList.remove('moving'); }, 140); if (!raf) raf = requestAnimationFrame(lay); }, { passive: true });
  return lay;
}
export function GW() { return Math.floor((Math.min(480, window.innerWidth) - 32 - 16) / 3) - 8; }
export function playsSheet() {
  var mine = myPlays(), base = findPlay(ui.pid);
  function pick(p) { ui.pid = p.id; ui.swapA = null; closeSheet(true); render(); }
  sheet(h('h2', { text: 'Plays' }),
    base.mine ? h('.chips', { style: 'margin-top:10px' }, h('span.lab', { text: base.name + ':' }), h('button.chip', { text: 'Rename', onclick: function () { renameSheet(base); } }), h('button.chip', { text: 'Copy', onclick: function () { var c = clone(base); c.id = 'u' + Date.now().toString(36); c.name = base.name + ' 2'; savePlays(myPlays().concat([c])); ui.pid = c.id; playsSheet(); } }), h('button.chip', { text: 'Delete', onclick: function () { deleteSheet(base); } })) : null,
    h('.sec', { style: 'margin-top:14px' }, h('h3', { text: 'My plays' }), h('.grid2', h('.pc.new', { onclick: function () { closeSheet(true); openDraw(null); } }, svg(ICON.pencil), h('b', { text: 'Draw a play' })), mine.slice().reverse().map(function (p) { return playCard(p, pick, GW()); }))),
    C.GROUPS.map(function (g) { return h('.sec', h('h3', { text: g[1] }), h('.grid2', C.PLAYS.filter(function (p) { return C.GROUP[p.id] === g[0]; }).map(function (p) { return playCard(p, pick, GW()); }))); }));
}
export function lineupSheet() {
  var base = findPlay(ui.pid), perm = permFor(base), ids = S.G.teams[S.ME], roles = C.ROLES[base.id] || [], theirLast = S.G.calls && S.G.calls[1 - S.ME] && S.G.calls[1 - S.ME].length ? S.G.calls[1 - S.ME][S.G.calls[1 - S.ME].length - 1] : null;
  sheet(h('h2', { text: 'Who is where' }), h('p.muted.small', { text: base.name + '. Tap a spot to change who plays it. On the board you can also tap two players to swap them.' }),
    h('.tiles', [0, 1, 2, 3, 4].map(function (k) {
      var slot = perm[k], p = C.P(ids[slot]), ro = roles.filter(function (r) { return r[0] === k; })[0], sub = ro ? ro[1] : 'Spot ' + (k + 1), cls = '';
      if (ro) { var dj = theirLast && theirLast.match ? theirLast.match.indexOf(slot) : slot, d = C.P(S.G.teams[1 - S.ME][dj < 0 ? slot : dj]), e = C.edge(p, d)[0]; if (e) { sub = e[1] > 0 ? e[0] + ' than ' + d.tag : e[0] === 'smaller' ? 'smaller than ' + d.tag : d.tag + ' has him'; cls = e[1] > 0 ? '.good' : '.bad'; } }
      return h('.tile' + (ro ? '.key' : ''), { onclick: function () { pickSpot(base, k, ro ? ro[1] : 'Spot ' + (k + 1)); } }, h('span.mag.sm', { text: slot + 1 }), h('b', { text: p.tag }), h('small' + cls, { text: sub }));
    })),
    h('.box', ids.map(function (pid, i) { return playerLine(C.P(pid), { lead: h('span.mag', { text: i + 1 }) }); })));
}
// the coach's shot call for this trip, and the leash (how tightly the players stick to the call) on both ends
export var SHOTS = [['best', 'Best'], ['try2', 'Try 2'], ['try3', 'Try 3'], ['must2', 'Must 2'], ['must3', 'Must 3']];
export var SHOT_NOTE = { best: 'Best look: they work the clock for the best shot, two or three.', try2: 'Lean toward twos: drives, cuts and the post. An open three still goes up.', try3: 'Lean toward threes. A layup that is there still goes up.', must2: 'Twos only: nobody takes a three.', must3: 'Threes only: nobody takes a two.' };
export var LEASH_NAME = { stick: 'Stick to it', normal: 'Balanced', free: 'Freedom' };
export function ls2free(key) { var v = ls(key, 'normal'); return LEASH_NAME[v] ? v : 'normal'; }
export function leashSheet(key, def) {
  var cur = def ? ((ui.call && ui.call.free) || 'normal') : ls2free(key), opts = def ? [
    ['stick', 'Play the scheme exactly as called. Nobody guesses, so nobody gets burned, and nobody jumps a play he has seen.'],
    ['normal', 'Smart defenders who have seen a play may jump it. Usually right, sometimes not.'],
    ['free', 'Everyone plays on instinct. Smart defenders read plays and sit in the lanes; poor ones guess and give up open men.']] : [
    ['stick', 'Run the play as drawn. Fewer reads off it and fewer mistakes, even when something better opens up.'],
    ['normal', 'Smart players leave the play for a clearly better look and remember what worked against this defense.'],
    ['free', 'Everyone reads and improvises. Great with smart players; with poor ones you get forced shots and forgotten plays.']];
  sheet(h('h2', { text: def ? 'Defensive leash' : 'Offensive leash' }), h('p.muted.small', { text: 'How tightly your players stick to the call. Freedom helps smart players and hurts poor ones.' }),
    opts.map(function (o) { return h('.box.tap' + (cur === o[0] ? '.on' : ''), { onclick: function () { if (def) { ui.call.free = o[0]; } else lsSet(key, o[0]); leashSheet(key, def); } }, h('h3', { text: LEASH_NAME[o[0]] }), h('p.small.muted', { text: o[1], style: 'margin:3px 0 0' })); }),
    h('div', { style: 'margin-top:14px' }, btn('Done', function () { closeSheet(true); render(); })));
}
export function backupSheet() {
  var fb = fbGet(), fo = fbFocus(fb), ids = S.G.teams[S.ME];
  sheet(h('h2', { text: 'If the play breaks down' }), h('p.muted.small', { text: 'What your team runs when the play is stopped or ends without a shot. A shot from a drawn play is always a better shot than an improvised one.' }),
    C.STYLES.map(function (s2) { return h('.box.tap' + (fb.style === s2.id ? '.on' : ''), { onclick: function () { lsSet('sl2.fb', { style: s2.id }); backupSheet(); render0(); } }, h('h3', { text: s2.name }), h('p.small.muted', { text: s2.note, style: 'margin:3px 0 0' })); }),
    fo != null ? h('.sec', h('h3', { text: 'Go-to man' }), h('.box', ids.map(function (pid, slot) { return playerLine(C.P(pid), { lead: h('span.mag' + (fo === slot ? '' : '.ghost'), { text: slot + 1 }), onclick: function () { lsSet('sl2.fb', { style: fb.style, focus: slot }); backupSheet(); render0(); } }); }))) : null,
    h('div', { style: 'margin-top:14px' }, btn('Done', function () { closeSheet(true); render(); })));
}
export function render0() { /* the screen behind a sheet is redrawn when the sheet closes */ }
export function pickSpot(base, k, label) {
  var ids = S.G.teams[S.ME], perm = permFor(base);
  sheet(h('h2', { text: label }), h('p.muted.small', { text: 'Who plays this spot in ' + base.name + '?' }),
    h('.box', ids.map(function (pid, slot) { var p = C.P(pid); return playerLine(p, { lead: h('span.mag' + (perm[k] === slot ? '' : '.ghost'), { text: slot + 1 }), onclick: function () { ui.perms[base.id] = C.swapPerm(perm, k, slot); lineupSheet(); } }); })));
}
export function renameSheet(p) {
  var inp = h('input.txt', { value: p.name, maxlength: 22, 'aria-label': 'Play name', style: 'font-size:17px;letter-spacing:0;text-transform:none' });
  sheet(h('h2', { text: 'Rename play' }), h('div', { style: 'margin-top:12px' }, inp), h('div', { style: 'margin-top:12px' }, btn('Save', function () { var L = myPlays(); L.forEach(function (q) { if (q.id === p.id) q.name = inp.value.trim() || q.name; }); savePlays(L); closeSheet(true); render(); }, '.go')));
  setTimeout(function () { inp.focus(); }, 80);
}
export function deleteSheet(p) {
  sheet(h('h2', { text: 'Delete "' + p.name + '"?' }), h('p.muted', { text: 'This removes it from your saved plays.' }),
    h('.row', { style: 'margin-top:14px' }, btn('Keep it', function () { closeSheet(); }), btn('Delete', function () { savePlays(myPlays().filter(function (q) { return q.id !== p.id; })); ui.pid = null; closeSheet(true); render(); }, '.go')));
}
export function pickOf(base) { // the play as the engine and the record need it
  var perm = permFor(base), ids = S.G.teams[S.ME], play = C.remap(B.compile(base), perm), roles = (C.ROLES[base.id] || []).map(function (ro) { return tag(ids[perm[ro[0]]]); }).join(', '), fb = fbGet(), fo = fbFocus(fb);
  var ls = C.lateSpot(S.G);
  return { play: play, pid: base.id, kind: C.kindOf(base), name: base.name + (roles ? ' (' + roles + ')' : ''), fb: { style: fb.style, focus: fo, need3: !!(ls && ls.final && ls.lead >= 3 && ui.shot === 'must3'), shot: ui.shot || 'best', free: ls2free('sl2.ofree') } };
}
export function submitOff() {
  if (S.q4hook && S.q4hook.off()) return; // a play called in a 4th quarter timeout
  var pick = pickOf(findPlay(ui.pid)), seed = Math.floor(Math.random() * 1e9) + 1;
  if (S.G.mode === 'friend') { netAct(function (d) { return docPlan(d, S.ME, { pick: pick }, seed); }); return; }
  var call = C.aiDef(S.G, 1, S.G.lvl, C.rng(seed)), rep2 = playOut(S.G, pick, call, seed); S.G.unseen = rep2; saveCpu(); watch(rep2, afterWatch);
}
