// @ts-nocheck
// Copyright (c) 2026 Shuyang Fei. All rights reserved. Not licensed for use, copying or distribution; see LICENSE.
/* app.js: playing a possession out (split from app.js). */
import { C } from '@sl/coach';
import { $, VIEWS, add, h, ls, lsSet, say, tag, ui } from './base';
import { ICON, btn, buzz, changed, confetti, dk, fitBoard, fitText, foot, go, haptic, hudGame, leave, render, svg, who } from './frame';
import { S } from './state';
import { log } from '@sl/telemetry';
import { logGame, route, saveCpu } from './games';
import { HOME_URL, dropTurn, markSeen, onDoc, shareOut } from './friend';
import { sfx } from './sound';
import { B } from '@sl/board';
import { E } from '@sl/engine';
import { attachRec, canCourt, courtWait, loadCourt, maybeRecorder, recFor, v2On } from './court2';
var watchGen = 0, slowAgo = 9; // trips since the last slow-mo replay (this phone, this session)
import { finalV2, gradeLine, keepRep, revealOf } from './quarter';

// ---------- playing a possession out ----------
export function playOut(g, pick, call, seed, opt) {
  opt = opt || {};
  if (g.rv == null) g.rv = !!E.REAL; // a game keeps the engine it started on (and both phones of a friend game play it)
  g.clutch = !!g.total && g.pos >= g.total - 2 && Math.abs(g.score[0] - g.score[1]) <= 5 && !C.v2.preQ4(g); // before a live 4th the coached part is not crunch time
  var rc = opt.keep ? null : maybeRecorder(seed), ropt = rc ? Object.assign({}, opt, { watch: rc.watch }) : opt; // Try V2: record the possession for the new court (read only: the play is the same)
  var res = C.run(g, C.offPlan(pick.play, g, opt.noRead, pick.fb), opt.pd || C.defPlan(call, g.teams[1 - g.off]), seed, ropt), dtxt = call ? C.callText(call, g.teams[g.off]) : '';
  var rep = { id: g.pos + ':' + seed, off: g.off, pos: g.pos, pre: g.score.slice(), res: res, pname: pick.name, dtxt: dtxt, dpts: call ? C.cleanSpots(call.pts) : [], pid: pick.pid, kind: pick.kind, call: call || null };
  if (rc) attachRec(rep, rc.finish()); // never saved: kept off the replay's saved fields
  var sg0 = pick.play ? C.sig(pick.play) : null;
  g.hist.push({ pos: g.pos, at: res.shot && res.shot.at ? res.shot.at : null, sig: sg0 ? C.sigText(sg0) : '', keys: sg0 ? sg0.keys : [], bx: res.bx || [], ff: res.ff || null, off: g.off, pid: pick.pid, kind: pick.kind, name: pick.name, dtxt: dtxt, pts: res.pts, xp: res.xp || 0, st: res.type === 'to' ? 'to' : res.shot ? (res.shot.foul ? 'ft' : res.shot.type) : '', whoSlot: res.who >= 0 ? res.who % 5 : -1, sch: call ? call.sch : '', look: call ? C.lookOf(call) : -1, lkn: call ? (call.late === 'no3' ? 'No threes' : call.sch === 'zone' && call.zone === 'box1' ? 'Box and 1' : '') : '' }); if (g.hist.length > 40) g.hist.shift();
  log('trip', { mode: g.mode, play: C.PLAYS.some(function (p) { return p.id === pick.pid; }) ? pick.pid : 'drawn', kind: pick.kind, look: call ? call.lk : null, pts: res.pts, type: res.type, n: g.pos }); // codes only: never a drawn play's name
  if (opt.keep) return rep;
  g.score = res.score; g.hot = res.hot; if (res.chain !== undefined) g.chain = res.chain; // V2 engine: the next trip starts from how this one ended
  if (call) { g.calls = g.calls || [[], []]; g.calls[1 - g.off].push(call); if (g.calls[1 - g.off].length > 4) g.calls[1 - g.off].shift(); }
  g.pos++; g.off = 1 - g.off;
  if (g.pos >= g.total) { if (C.v2.preQ4(g) && !g.q4) C.v2.q4Start(g); else if (g.score[0] === g.score[1]) g.total += 2; else g.phase = 'final'; } // Possessions + 4th: the coached part ends in the game plan, not the final
  return rep;
}
export function watch(rep, after) { keepRep(rep); ui.rep = rep; ui.after = after; ui.call = null; ui.shot = null; ui.dtool = null; go('watch'); }
export function afterWatch() { if (S.G.unseen) { delete S.G.unseen; saveCpu(); } if (S.G.mode === 'friend') { markSeen('rep', ui.rep.id); onDoc(S.net.doc, true); return; } route(); }
export function shotLine(rep) { // who took it and who was on him; the quality is on the meter above
  var r = rep.res, s = r.shot, ids = S.G.teams[0].concat(S.G.teams[1]), out = [];
  if (r.why) out.push('The play broke down: ' + r.why + '.');
  if (r.type === 'to') { var tl = r.log.filter(function (l) { return l[2] === 'to'; }).pop(); out.push(tl ? String(tl[1]) : r.label === 'Shot clock' ? 'The shot clock ran out.' : r.label === 'Steal' ? 'They took it away.' : (r.label || 'Turnover') + '.'); } // the story of the turnover, not the headline again
  else if (s && s.foul && s.tank) out.push(tag(ids[r.who]) + ' was fouled' + (s.by ? ' by ' + s.by : '') + (s.and1 ? ', scored through it' : '') + (s.fta > 1 ? ', made ' + s.ftm + ' of ' + (s.fta - 1) + ',' : '') + ' and missed the last free throw on purpose' + (r.pts > (s.and1 ? s.pts : 0) + s.ftm ? ', and his team scored again off the rebound.' : '. The rebound did not come back.'));
  else if (s && s.and1) out.push(tag(ids[r.who]) + ' scored through the foul' + (s.by ? ' by ' + s.by : '') + (s.ftm ? ' and made the free throw.' : ', missed the free throw.'));
  else if (s && s.foul) out.push(tag(ids[r.who]) + ' was fouled' + (s.by ? ' by ' + s.by : '') + (s.type === 'three' ? ' on a three' : '') + ': ' + s.ftm + ' of ' + s.fta + ' free throws.');
  else if (s) { var op = openOf(s); out.push(tag(ids[r.who]) + (s.type === 'three' ? ' from three' : s.type === 'rim' ? ' at the rim' : s.type === 'short' ? ' in the paint' : ' from mid-range') + (op >= 85 ? (s.nr && s.dr != null && s.dr < 5 ? ', wide open: ' + s.nr + ' was beaten and could not get there.' : ', wide open. Nobody near him.') : !s.by ? '.' : op >= 55 ? ', open: ' + s.by + ' closing out late.' : op >= 30 ? ', contested by ' + s.by + '.' : ', smothered: ' + s.by + ' right on him.')); }
  return out.join(' ');
}
// openness, what you can see: 0 smothered to 100 nobody can reach it (older replays only kept the contest distance)
export function openOf(s) { return s.op != null ? s.op : Math.round(Math.max(0, Math.min(1, (s.d1 - 1.5) / 4.5)) * 100); }
export function openWord(o) { return o >= 85 ? 'Wide open' : o >= 55 ? 'Open' : o >= 30 ? 'Contested' : 'Smothered'; }
VIEWS.watch = function (sc, hud) {
  var rep = ui.rep, r = rep.res, ids = S.G.teams[0].concat(S.G.teams[1]), names = ids.map(tag), fast = ls('sl2.fast', false), mineOff = rep.off === S.ME;
  hudGame(hud, mineOff ? 'Your ball' : 'Their ball'); sc.classList.add('scene');
  var hs = $('#hud .sb'); if (hs) { hs.querySelector('.me').textContent = rep.pre[S.ME]; hs.querySelector('.op').textContent = rep.pre[1 - S.ME]; } var sbw0 = $('#hud .sbw'); if (sbw0) sbw0.setAttribute('aria-label', 'Score before this trip: you ' + rep.pre[S.ME] + ', ' + who(1 - S.ME) + ' ' + rep.pre[1 - S.ME]);
  var cv = h('canvas', { role: 'img', 'aria-label': 'The possession playing out. The story is read below.' }), clock = h('span.pill', { text: '', 'aria-hidden': 'true' }), stage = h('.stage', cv, h('.tl', h('span.pill.dark', { text: String(rep.pname).replace(/\s*\(.*\)$/, '') })), h('.tr', clock));
  // the tray during play: the matchup (their call against yours), a timeline of the possession, and the story so far
  var nF = Math.max(1, r.frames.length - 1), fill = h('i.fill'), ticks = r.log.filter(function (l) { return l[2] !== 'i' && l[2] !== 'why'; }).map(function (l) { return h('b.k-' + l[2], { style: 'left:' + (Math.min(1, l[0] / nF) * 100).toFixed(1) + '%' }); }),
    tline = h('.tline', { 'aria-hidden': 'true' }, fill, ticks), feed = h('.feed', { 'aria-live': 'polite' }), lastP = -1,
    vs = rep.dtxt ? h('.vsline', h('i', { text: 'vs' }), h('b', { text: rep.dtxt }), h('small', { text: mineOff ? 'their defense' : 'your defense' })) : h('.vsline', h('i', { text: mineOff ? 'Your ball' : 'Their ball' }), h('b', { text: String(rep.pname).replace(/\s*\(.*\)$/, '') })),
    o5 = [0, 1, 2, 3, 4].map(function (k) { return h('.p5', h('span.mag.sm' + (mineOff ? '' : '.red'), { text: k + 1 }), h('b', { text: names[rep.off * 5 + k] })); }), five = h('.five', { 'aria-hidden': 'true' }, o5), // the five with the ball, the man holding it lit
    dock = h('.dock.live', vs, tline, five, feed);
  function logLine(t, k) { var lastLn = feed.lastChild; if (lastLn && lastLn.textContent === t) return; var old = feed.querySelector('.new'); if (old) old.classList.remove('new'); add(feed, h('div.ln.new.k-' + (k || 'i'), { text: t })); while (feed.firstChild && feed.scrollHeight > feed.clientHeight + 1) { feed.removeChild(feed.firstChild); feed.classList.add('cut'); } }
  function hold(i) { o5.forEach(function (el, k) { el.classList.toggle('ball', rep.off * 5 + k === i); }); }
  function prog(p) { if (Math.abs(p - lastP) < 0.004) return; lastP = p; fill.style.transform = 'scaleX(' + p.toFixed(3) + ')'; ticks.forEach(function (tk) { if (!tk.classList.contains('on') && parseFloat(tk.style.left) <= p * 100 + 0.5) tk.classList.add('on'); }); }
  function controls() { return h('.dkrow', dk('ff', fast ? 'Speed: fast' : 'Speed: normal', function () { fast = !fast; lsSet('sl2.fast', fast); if (S.player) S.player.speed(fast ? 2.2 : 1); dock.replaceChild(controls(), dock.lastChild); }), dk('skip', 'Skip to the result', function () { if (S.player) S.player.skip(); })); }
  function finish() {
    var good = (r.pts > 0) === mineOff, txt = r.pts > 0 ? (r.shot && r.shot.and1 && r.shot.ftm ? 'And one +' : '+') + r.pts : r.type === 'to' ? (r.label === 'Steal' ? 'Stolen' : r.label === 'Shot clock' ? 'No shot' : 'Turnover') : 'No good';
    var scr = h('.scrawl.pop' + (good ? '.good' : '.bad') + (r.pts > 0 ? '' : '.word'), { text: txt }); add(stage, scr); setTimeout(function () { scr.classList.add('gone'); }, 1800); /* the stamp lands, then clears off the players so the end of the play can be read */ var room = stage.clientWidth * 0.9, sw = scr.offsetWidth; if (sw > room) scr.style.fontSize = Math.floor(parseFloat(getComputedStyle(scr).fontSize) * room / sw) + 'px'; if (r.pts <= 0 && r.type === 'to') sfx('bad');
    if (hs) { hs.querySelector('.me').textContent = rep.pre[S.ME] + (mineOff ? r.pts : 0); hs.querySelector('.op').textContent = rep.pre[1 - S.ME] + (mineOff ? 0 : r.pts); if (r.pts > 0) { var bm = hs.querySelector(mineOff ? '.me' : '.op'); bm.classList.add('bump'); setTimeout(function () { bm.classList.remove('bump'); }, 700); } }
    var sh = r.shot, sl = shotLine(rep), three = sh && sh.type === 'three';
    var sA = rep.pre[S.ME] + (mineOff ? r.pts : 0), sB = rep.pre[1 - S.ME] + (mineOff ? 0 : r.pts); say(txt + '. ' + (sl || '') + ' Score: you ' + sA + ', ' + who(1 - S.ME) + ' ' + sB + '.'); var sbw = $('#hud .sbw'); if (sbw) sbw.setAttribute('aria-label', 'Score: you ' + sA + ', ' + who(1 - S.ME) + ' ' + sB);
    changed(); prog(1); dock.classList.remove('live'); dock.innerHTML = ''; add(dock, vs); feed.innerHTML = ''; feed.classList.remove('cut'); feed.classList.add('still');
    add(dock, h('.result', { style: 'margin:0' }, sh && !sh.foul && r.type !== 'to' ? [h('.q', h('b.ow', { text: openWord(openOf(sh)) }), h('span.muted', { style: 'font-weight:500', text: three ? 'three' : sh.type === 'rim' ? (r.label === 'dunk' ? 'dunk' : 'at the rim') : sh.type === 'short' ? 'in the paint' : 'mid-range' })),
      h('.track.open', { role: 'img', 'aria-label': 'Openness ' + openOf(sh) + ' out of 100' }, h('i', { style: 'left:calc(' + Math.max(2, Math.min(98, openOf(sh))) + '% - 3px)' })), h('.trkl', { 'aria-hidden': 'true' }, h('span', { text: 'Smothered' }), h('span', { text: 'How open' }), h('span', { text: 'Wide open' }))] : h('.q', h('b', { text: txt })), sl ? h('p', { text: sl }) : null),
      tline, feed, h('.dkrow', h('div', { style: 'flex:0 0 96px;display:flex' }, dk('again', 'Replay', function () { render(); })), h('div', { style: 'flex:1' }, btn(S.G.phase === 'final' && S.G.mode !== 'friend' ? 'Final score' : 'Next', function () { var a = ui.after; ui.after = null; if (a) a(); }, '.go'))));
    var gl = gradeLine(rep); if (gl) dock.insertBefore(gl, tline);
    if (dock.classList.contains('grow')) { r.log.forEach(function (l) { logLine(l[1], l[2]); }); } else feed.remove(); // the whole story under the verdict, when there is room for it
  }
  add(dock, controls()); add(sc, stage, dock);
  // frame the half court: the far half is never played on (in 108 sampled possessions nobody went past 46 feet), so a
  // tall phone stops the floor just past half court and gives the rest of the height to the tray
  var f = fitBoard(stage), cap = 50, side = getComputedStyle(sc).flexDirection === 'row';
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { fitText(dock); }); // the names were measured before the face arrived
  if (side) dock.classList.add('grow'); // held sideways the tray is a full-height column: room for the five and the whole story
  else if (f.depth > cap) { stage.style.flex = '0 1 ' + Math.round((parseFloat(getComputedStyle(stage).paddingTop) || 0) + B.size(f.w, cap)) + 'px'; f.depth = cap; f.noName = true; dock.classList.add('grow'); }
  var cbs = { log: logLine, prog: prog, hold: hold, clock: function (sx) { var n = Math.max(0, Math.ceil(sx)); if (clock.textContent !== String(n)) { clock.textContent = n; clock.classList.toggle('late', n > 0 && n <= 5); } }, done: function () { if (fin) return; fin = true; if (held) { held.remove(); held = null; } finish(); }, fx: function (k, v) { sfx(k, v); if (k === 'make' || k === 'block') haptic(k); } };
  var fin = false, held = null, cur = null; // fin: the trip is over (played out or skipped); held: the call reveal on screen
  function go2() { var c = held; if (!c) return; held = null; if (c.parentNode) c.remove(); if (!fin && cur && S.player === cur) cur.start(); }
  function begin(pl) { cur = pl; if (fin) return; if (held) { pl.still(); return; } var rv = revealOf(rep); if (rv && ui.revealed !== rep.id) { ui.revealed = rep.id; held = rv; add(stage, rv); pl.still(); rv.onclick = go2; setTimeout(function () { if (held === rv) go2(); }, 2300); } else pl.start(); } // a live 4th opens on its reveal card first; Skip during it ends the trip for good
  function playV1() { if (S.V !== 'watch' || ui.rep !== rep || gen !== watchGen) return; S.player = B.player(cv, { frames: r.frames, log: r.log, off: rep.off, pts: r.pts }, { names: names, mine: S.ME, spots: rep.dpts || [], speed: fast ? 2.2 : 1, w: f.w, depth: f.depth, noName: f.noName, trait: function (i, code) { var p = C.P(ids[i]); return (p.r.tn && p.r.tn[E.BADGE_IDS[code - 30]]) || ''; } }, cbs); begin(S.player); }
  if (S.player && S.player.destroy) { S.player.destroy(); S.player = null; } // a V2 court holds a WebGL canvas: free it before the next one
  else if (S.player) { S.player.stop(); S.player = null; } // an older board never plays on under a newer screen
  var gen = ++watchGen; // a newer render of this screen wins; an older one never starts a player
  if (!v2On()) { setTimeout(playV1, 0); return; } // the archived V1 board: ?v2=0 on a test machine only
  // the V2 court, every trip: its recording (made when it was played, or rebuilt from its frames), once court.js is here
  var rec = recFor(rep, r, ids);
  function noCourt(why) { // this phone cannot draw the court (no WebGL, the GPU said no): the story and the result, never the old board
    if (gen !== watchGen || S.V !== 'watch' || fin) return; stage.dataset.board = 'none';
    add(stage, h('.courtwait', { role: 'status', text: why || 'This phone could not draw the court. Here is how it went.' }));
    r.log.forEach(function (l) { logLine(l[1], l[2]); }); prog(1); cbs.done();
  }
  function playV2(SL) {
    if (gen !== watchGen || S.V !== 'watch' || ui.rep !== rep) return;
    if (!SL || !rec) { noCourt(SL ? '' : 'The court did not load. Here is how it went.'); return; }
    var host = h('div.court2', { style: 'width:' + f.w + 'px;height:' + B.size(f.w, f.depth) + 'px;margin:0 auto;position:relative' }); cv.replaceWith(host); stage.dataset.board = 'v2';
    var roster = ids.map(function (id, i) { var p = C.P(id); return { name: names[i], hgt: p.r.hgt || 78, wgt: p.r.wgt || 215, team: i < 5 ? 0 : 1, num: (i % 5) + 1, mine: (i < 5 ? 0 : 1) === S.ME }; });
    var cp = SL.courtPlayer(host, { rec: rec, frames: r.frames, log: r.log, pts: r.pts }, { roster: roster, mine: S.ME, speed: fast ? 2.2 : 1, depth: f.depth, name: f.noName ? '' : S.T && S.T.name, tags: B.TAG, label: 'The possession playing out. The story is read below.', calm: !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches), replay: SL.replayHook || null, replayCtx: { score: rep.pre.slice(), possLeft: Math.max(1, (S.G.total || 0) - rep.pos), sinceLast: slowAgo }, onReplay: function (played) { slowAgo = played ? 0 : slowAgo + 1; },
      trait: function (i, code) { var p = C.P(ids[i]); return (p.r.tn && p.r.tn[E.BADGE_IDS[code - 30]]) || ''; } }, cbs);
    S.player = cp; begin(cp);
    cp.ready.then(function (ok) { if (ok || gen !== watchGen || S.player !== cp) return; cp.destroy(); S.player = null; host.replaceWith(cv); noCourt(); }); // the GPU said no
  }
  if (!canCourt()) { setTimeout(function () { noCourt(); }, 0); return; }
  if (window.SLCourt) { playV2(window.SLCourt); return; }
  var unwait = courtWait(stage); loadCourt().then(function (SL) { unwait(); playV2(SL); }); // the first trip on a slow network waits for the court
};
VIEWS.final = function (sc, hud) {
  var a = S.G.score[S.ME], b = S.G.score[1 - S.ME], won = a > b && !S.G.ended; hudGame(hud, S.G.ended ? 'Ended early' : 'Final', null, S.G.ended ? (S.G.mode === 'friend' ? 'Game ' + S.net.code : 'vs CPU') : null);
  if (!ui.finalSfx) { ui.finalSfx = 1; sfx('buzzer'); if (!S.G.ended) { setTimeout(function () { sfx(won ? 'win' : a === b ? 'good' : 'bad'); }, 650); if (won) confetti(); } say((S.G.ended ? 'Game ended. ' : won ? 'You win. ' : a === b ? 'Tied. ' : 'You lose. ') + 'You ' + a + ', ' + who(1 - S.ME) + ' ' + b + '.'); }
  add(sc, h('.fin', h('h1.stamp' + (won ? '.win' : ''), { text: S.G.ended ? 'Ended early' : won ? 'You win' : a === b ? 'Tied' : 'You lose' }), h('.bigsb', h('div.me', h('small', { text: 'You' }), h('b', { text: a })), h('div', h('small', { text: who(1 - S.ME) }), h('b', { text: b }))),
    S.G.ended ? h('p', { text: (S.G.ended.by === S.ME ? 'You ended this game' : 'The other coach ended this game') + (S.G.hist.length ? ' after ' + S.G.hist.length + ' trip' + (S.G.hist.length === 1 ? '' : 's') + '.' : ' before tip-off.') }) : null, tripStrip(tripsOf(S.G, S.ME), who(1 - S.ME)),
    S.G.ended || S.G.mode === 'learn' ? null : h('div.shareres', (function () { var sb = btn('Share result', function () { buzz(); shareResult(a, b); }, '.plain.sm'); sb.insertBefore(svg(ICON.share), sb.firstChild); return sb; })(), ui.shareMsg ? h('p.sharemsg', { text: ui.shareMsg, role: 'status' }) : null)));
  // the box score
  if (S.G.teams && S.G.hist.length) [S.ME, 1 - S.ME].forEach(function (t) { add(sc, h('.sec', h('h3', { text: t === S.ME ? 'Your box score' : who(1 - S.ME) + ' box score' }), boxTable(boxRows(S.G, t)))); });
  add(sc, finalV2());
  add(sc, coachReport());
  if (S.G.mode === 'cpu') saveCpu(); else if (S.G.mode === 'friend') { logGame(S.G, S.ME); dropTurn(S.net.code); } // into the history
  foot(btn('Home', function () { ui.finalSfx = 0; if (S.G.mode === 'learn') { S.G = null; go('home'); } else leave(); }, '.side'), S.G.mode === 'cpu' ? btn('New game', function () { ui.finalSfx = 0; S.G = null; go('setup'); }, '.go') : S.G.mode === 'friend' ? btn('New game', function () { ui.finalSfx = 0; leave(); go('friend'); }, '.go') : btn('Lessons', function () { ui.finalSfx = 0; S.G = null; go('learn'); }, '.go'));
};

export function shareResult(a, b) { // the final score as a line of text for a message: no names, no game code
  var opp = S.G.mode === 'friend' ? 'a friend' : S.G.real ? 'the ' + C.TEAMNAME[S.G.real[1 - S.ME]] : 'the computer', mine = S.G.real ? ' with the ' + C.TEAMNAME[S.G.real[S.ME]] : '';
  var txt = (a > b ? 'I beat ' + opp + ' ' + a + '-' + b : a === b ? 'I tied ' + opp + ' ' + a + '-' + b : opp.charAt(0).toUpperCase() + opp.slice(1) + ' beat me ' + b + '-' + a) + mine + ' in Sideline. Draw the play, beat the defense.';
  shareOut(txt, HOME_URL, function (m) { ui.shareMsg = m; render(); setTimeout(function () { if (ui.shareMsg === m) { ui.shareMsg = ''; if (S.V === 'final') render(); } }, 4000); });
}
// the box score: points, rebounds, assists, steals and blocks for each player, added up from every trip's own box
export function boxRows(g, t) {
  var tot = [0, 1, 2, 3, 4].map(function () { return [0, 0, 0, 0, 0]; });
  g.hist.forEach(function (x) { (x.bx || []).forEach(function (e) { var tm = e[0] < 5 ? 0 : 1; if (tm === t) tot[e[0] % 5][e[1]] += e[2]; }); });
  return g.teams[t].map(function (pid, i) { return [C.P(pid).tag].concat(tot[i]); }).sort(function (a, b) { return b[1] - a[1] || b[2] + b[3] - a[2] - a[3]; });
}
export function boxTable(rows) {
  return h('.box.boxsc', h('.bxr.bxh', { 'aria-hidden': 'true' }, h('span.bn', { text: '' }), ['PTS', 'REB', 'AST', 'STL', 'BLK'].map(function (c) { return h('span', { text: c }); })),
    rows.map(function (r) { return h('.bxr', { 'aria-label': r[0] + ': ' + r[1] + ' points, ' + r[2] + ' rebounds, ' + r[3] + ' assists, ' + r[4] + ' steals, ' + r[5] + ' blocks' }, h('span.bn', { text: r[0] }), r.slice(1).map(function (v, k) { return h('span' + (k === 0 ? '.pts' : '') + (v ? '' : '.z'), { text: v }); })); }));
}
// how the game went, one chip per trip: orange when you scored, white when they did, hollow when nobody did
export function tripsOf(g, me) { return g.hist.filter(function (x) { return x.off === 0 || x.off === 1; }).map(function (x) { return [x.off === me ? 1 : 0, x.pts]; }); }
export function tripStrip(L, them) { // L: [mine 1 or 0, points] per trip
  if (!L || L.length < 2) return null; var mp = 0, tp = 0; L.forEach(function (x) { if (x[0]) mp += x[1]; else tp += x[1]; });
  return h('.trips', h('.lab', { text: 'Trip by trip' }), h('.chips2', { role: 'img', 'aria-label': L.length + ' trips. You scored on ' + L.filter(function (x) { return x[0] && x[1]; }).length + ' of ' + L.filter(function (x) { return x[0]; }).length + ', ' + them + ' on ' + L.filter(function (x) { return !x[0] && x[1]; }).length + ' of ' + L.filter(function (x) { return !x[0]; }).length + '.' }, L.map(function (x, i) { var mine = !!x[0]; return h('span' + (x[1] ? (mine ? '.me' : '.op') : '.none') + (mine ? '' : '.th'), { text: x[1] || '', style: 'animation-delay:' + (300 + i * 40) + 'ms', title: (mine ? 'You' : them) + ': ' + x[1] }); })),
    h('.legend2', { 'aria-hidden': 'true' }, h('span', h('i.me'), 'You scored'), h('span', h('i.op'), them + ' scored'), h('span', h('i.none'), 'Empty trip')));
}
// the coach's report: what your calls earned (shot quality) next to what went in (shot making), so a result has a reason
export function coachReport() {
  var LOOKN = ['Man (drop)', 'Man (hedge)', 'Man (trap)', 'Switch', '2-3 zone', '3-2 zone', '1-3-1 zone', 'Pressure', 'Man (stay)'];
  function side(t) { var L = S.G.hist.filter(function (x) { return x.off === t; }), n = L.length, pts = 0, xp = 0, to = 0, mix = { rim: 0, short: 0, mid: 0, three: 0, ft: 0 }; L.forEach(function (x) { pts += x.pts; xp += x.xp || 0; if (x.st === 'to') to++; if (mix[x.st] != null) mix[x.st]++; }); return { L: L, n: n, pts: pts, xp: xp, to: to, mix: mix }; }
  function f2(v) { return v.toFixed(2); }
  var me = side(S.ME), op = side(1 - S.ME); if (!me.n || !op.n) return null;
  var luck = me.pts - me.xp, dluck = op.pts - op.xp;
  function row(a, b, c) { return h('.pl', h('div', { style: 'flex:1;min-width:0' }, h('.nm', { text: a }), h('.meta', { text: b })), h('.ov', { text: c })); }
  function sm(v) { return (v >= 0 ? '+' : '') + v.toFixed(1); }
  var calls = {}; me.L.forEach(function (x) { var k = String(x.name).replace(/\s*\(.*\)$/, ''); calls[k] = calls[k] || [0, 0]; calls[k][0]++; calls[k][1] += x.pts; });
  var looks = {}; op.L.forEach(function (x) { if (x.look == null || x.look < 0) return; var k = x.lkn || LOOKN[x.look]; looks[k] = looks[k] || [0, 0]; looks[k][0]++; looks[k][1] += x.pts; });
  function rank(o) { return Object.keys(o).sort(function (a, b) { return o[b][1] / o[b][0] - o[a][1] / o[a][0] || o[b][0] - o[a][0]; }); }
  var cr = rank(calls).filter(function (k) { return calls[k][0] >= 2; }), lr = rank(looks).reverse().filter(function (k) { return looks[k][0] >= 2; }); // one run proves nothing: only a call used twice or more can be the best
  // the four factors (Dean Oliver): how every coach reads a box score. Shooting, turnovers, offensive boards, getting to the line
  function ff(t) { var L = S.G.hist.filter(function (x) { return x.off === t; }), s = [0, 0, 0, 0, 0, 0, 0]; if (!L.length || L.some(function (x) { return !x.ff; })) return null; L.forEach(function (x) { x.ff.forEach(function (v, i) { s[i] += v; }); }); return { n: L.length, fga: s[0], efg: s[0] ? (s[1] + 0.5 * s[2]) / s[0] : 0, tov: s[6] / L.length, orb: s[4], drb: s[5], ftr: s[0] ? s[3] / s[0] : 0 }; }
  var fA = ff(S.ME), fB = ff(1 - S.ME), pc = function (v) { return Math.round(v * 100) + '%'; };
  var fTab = fA && fB ? h('.box.boxsc.ff', h('.bxr.bxh', { 'aria-hidden': 'true' }, h('span.bn', { text: '' }), ['eFG', 'TOV', 'OREB', 'FT rate'].map(function (c) { return h('span', { text: c }); })),
    [[fA, 'You'], [fB, who(1 - S.ME)]].map(function (q) { var x = q[0], ob = x.orb + x.drb; return h('.bxr', { 'aria-label': q[1] + ': effective field goal ' + pc(x.efg) + ', turnovers ' + pc(x.tov) + ' of trips, offensive rebounds ' + (ob ? pc(x.orb / ob) : 'none') + ', free throw rate ' + x.ftr.toFixed(2) }, h('span.bn', { text: q[1] }), h('span', { text: x.fga ? pc(x.efg) : '-' }), h('span', { text: pc(x.tov) }), h('span', { text: ob ? pc(x.orb / ob) : '-' }), h('span', { text: x.fga ? x.ftr.toFixed(2) : '-' })); })) : null;
  var KN = { pnr: 'Pick and roll', screen: 'Off-ball screens', cut: 'Cuts', post: 'Post-ups', drive: 'Drives and isos' }, acts = {}; me.L.forEach(function (x) { var k = KN[x.kind]; if (!k) return; acts[k] = acts[k] || [0, 0]; acts[k][0]++; acts[k][1] += x.pts; });
  var actTxt = Object.keys(acts).sort(function (a, b) { return acts[b][0] - acts[a][0]; }).map(function (k) { return k + ' ' + (acts[k][1] / acts[k][0]).toFixed(2) + ' (' + acts[k][0] + ')'; }).join(' · ');
  return h('.sec', h('h3', { text: 'Coach\'s report' }),
    h('.box', row('Your offense', f2(me.pts / me.n) + ' a trip. Looks worth ' + me.xp.toFixed(1) + ', shot making ' + sm(luck), me.pts),
      row('Your defense', f2(op.pts / op.n) + ' a trip. Looks given up worth ' + op.xp.toFixed(1) + ', their shot making ' + sm(dluck), op.pts),
      cr.length ? row(cr[0], 'Best call · ' + calls[cr[0]][0] + ' run' + (calls[cr[0]][0] > 1 ? 's' : ''), calls[cr[0]][1]) : null,
      lr.length ? row(lr[0], 'Best defense · ' + looks[lr[0]][0] + ' trip' + (looks[lr[0]][0] > 1 ? 's' : ''), looks[lr[0]][1]) : null),
    h('p.small.muted', { style: 'margin:8px 2px 0', text: Math.abs(luck) < 2 && Math.abs(dluck) < 2 ? 'The shots went in about as often as they should have: this one was decided by the calls.' : (me.xp - op.xp > 0) === (me.pts > op.pts) ? 'You ' + (me.pts > op.pts ? 'won' : 'lost') + ' the shot quality battle too: the calls and the scoreboard agree.' : 'The scoreboard and the shot quality disagree: ' + (me.xp > op.xp ? 'your calls made better looks, the shots just did not fall.' : 'their calls made better looks, but the shots went your way.') }),
    fTab ? h('h3', { text: 'Four factors', style: 'margin-top:14px' }) : null, fTab,
    actTxt ? h('p.small.muted', { style: 'margin:8px 2px 0', text: 'Your points a trip by action: ' + actTxt + '.' }) : null);
}
