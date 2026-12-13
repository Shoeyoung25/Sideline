// @ts-nocheck
// Copyright (c) 2026 Shuyang Fei. All rights reserved. Not licensed for use, copying or distribution; see LICENSE.
/* app.js: home (split from app.js). */
import { cpuGames, history, resumeCpu } from './games';
import { VIEWS, add, h, ls, lsSet, ui } from './base';
import { tut } from './start';
import { BB } from '@sl/data';
import { HOME_URL, peek } from './friend';
import { ICON, btn, buzz, closeSheet, go, render, sheet, svg } from './frame';
import { quick } from './lessons';
import { C } from '@sl/coach';
import { B } from '@sl/board';
import { playerLine } from './cards';
import { isV2 } from './v2';
import { S } from './state';
import { clk } from './quarter';

// ---------- home ----------
VIEWS.home = function (sc) {
  var going = cpuGames(), saved = going[0] || null, turns = ls('sl2.turns', []), cv = h('canvas'), ld = tut.done(), nDone = BB.LESSONS.filter(function (L) { return ld[L.id]; }).length, total = BB.LESSONS.length;
  var fresh = !nDone && !history().length && !going.length && !turns.length;
  sc.classList.add('scene');
  var yourMove = turns.filter(function (t) { return (ui.peek || {})[t.code] && ui.peek[t.code].go; }).length; var liveNow = turns.some(function (t) { var pk = (ui.peek || {})[t.code]; return pk && pk.live; }); if (turns.length) peek(); // liveNow: a friend's live 4th is on, so the tile says so, not just 'Your move'
  var resume = !!saved, nGoing = going.length + turns.length, since = ui.intro ? Date.now() - ui.intro : 0, title = h('.title' + (since < 1300 ? '.intro' : ''), { style: '--el:' + (-since) + 'ms' }, h('.brand', h('h1.wm', { text: 'Sideline' }), h('.stripe'), h('p.tagline', { text: 'Draw the play. Beat the defense.' })), h('.court', cv));
  if (!ui.intro) ui.intro = Date.now(); // the wordmark is painted on once per launch; a redraw while it paints (the font arriving) carries on where it was
  function tile(ic, name, small, fn, extra) { return h('button.dk', { onclick: function () { buzz(); fn(); } }, svg(ICON[ic]), name, h('small', { text: small }), extra || null); }
  add(sc, title,
    h('.dock.home',
      resume ? h('.resume', h('span.lab', { text: going.length > 1 ? 'Latest of ' + going.length : 'Your game' }), saved.teams ? h('.mini', { role: 'img', 'aria-label': 'You ' + saved.score[0] + ', CPU ' + saved.score[1] }, h('i', { text: 'You' }), h('b.me', { text: saved.score[0] }), h('b', { text: saved.score[1] }), h('i', { text: 'CPU' })) : null, h('span.lab', { text: !saved.teams ? 'Auction' : saved.q4 && saved.q4.stage !== 'done' ? '4th · ' + clk(saved.q4.clock) : saved.pos >= saved.n * 2 && saved.fmt !== 'q4' || saved.q4 ? 'Overtime' : 'Possession ' + Math.min(saved.n, Math.floor(saved.pos / 2) + 1) + ' of ' + saved.n })) : null,
      resume ? btn('Continue', function () { resumeCpu(saved.gid); }, '.go') : fresh ? btn('Start here', function () { tut.start(BB.LESSONS[0].id); }, '.go') : btn('Play', quick, '.go'),
      resume ? null : h('.sub', { text: fresh ? 'Lesson 1: ' + BB.LESSONS[0].name : 'A game against the computer' }),
      h('.menu', tile('board', 'Learn', nDone >= total ? 'All ' + total + ' done' : nDone + ' of ' + total + ' lessons', function () { go('learn'); }, h('span.pbar', h('i', { style: 'width:' + Math.round(nDone / total * 100) + '%' }))),
        tile('hoop', 'Quick game', 'vs computer', quick),
        tile('people', 'Friend', liveNow ? '4th quarter live' : yourMove ? 'Your move' : turns.length ? turns.length + ' game' + (turns.length === 1 ? '' : 's') : 'Turn-based', function () { go('friend'); }, yourMove ? h('span.dot', { text: yourMove }) : null)),
      h('.icons', btn(nGoing ? 'Games · ' + nGoing : 'Games', function () { go('games'); }, '.plain.sm'), canInstall() ? btn('Install', install, '.plain.sm') : null, btn('How it works', howSheet, '.plain.sm'), btn('Players', poolSheet, '.plain.sm'), btn(ls('sideline.sound', true) ? 'Sound on' : 'Sound off', function () { lsSet('sideline.sound', !ls('sideline.sound', true)); render(); }, '.plain.sm'))));
  if (ls('sl2.news', '') === 'v2') { lsSet('sl2.news', ''); setTimeout(function () { if (S.V === 'home') newsSheet(); }, 500); } // once, for a phone that played the old version
  var wm = title.querySelector('.wm'), fitWm = function () { if (!wm.isConnected) return; wm.style.fontSize = ''; var fs = parseFloat(getComputedStyle(wm).fontSize), probe = h('span', { text: 'Sideline', style: 'font:inherit;font-stretch:inherit;text-transform:uppercase;white-space:nowrap;position:absolute;visibility:hidden' }); wm.appendChild(probe); var tw = probe.offsetWidth; probe.remove(); var room = wm.clientWidth - 28; if (tw > room) wm.style.fontSize = Math.floor(fs * room / tw) + 'px'; }; fitWm(); if (document.fonts && document.fonts.ready) document.fonts.ready.then(fitWm);
  setTimeout(function () { var box = title.querySelector('.court'), w = box.clientWidth || 360, depth = Math.max(30, Math.min(92, (box.clientHeight || 400) / (w / 53) - 2.5)); var L = ['hpnr', 'pin', 'back', 'dho'].map(function (id) { return C.PLAYS.filter(function (p) { return p.id === id; })[0]; });
    B.inkOn(cv, L[0], w, { depth: depth, noName: true }, 620, L); }, 30); // the wordmark is already up top, so the floor stays clean under the menu
};
export function howSheet() {
  function ln(kind, txt) { var cv = h('canvas'); setTimeout(function () { var c = cv.getContext('2d'); cv.width = 120; cv.height = 28; cv.style.width = '60px'; cv.style.height = '14px'; c.scale(2, 2); strokeOn(c, null, kind); }, 0); return h('.row', { style: 'margin:6px 0' }, cv, h('span', { text: txt })); }
  sheet(h('h2', { text: 'How it works' }),
    h('p', { text: 'Each possession you make one call. On offense: pick or draw a play and say who runs it. On defense: set the matchups, pick a scheme, and choose one man to take away if you want.' }),
    h('p', { text: 'Then both calls are shown side by side and the possession plays out on the court. Each call gets a grade from how good a look it made, not from whether the shot fell. You watch, you learn what they do, you adjust.' }),
    h('.sec', h('h3', { text: 'Games' }), h('p', { text: 'Quick game: you against the computer. Pick Possessions (5, 7 or 10 each), or Possessions + 4th quarter: the coached possessions, then a game plan and a live 4th on a running clock, where a timeout on your own ball stops play so you can draw one up.' }),
      h('p', { text: 'Friend: turn-based, each of you makes a call when you have a minute. Your record against friends is kept.' }),
      h('p', { text: 'Your team comes from a secret-bid auction, a fair deal, or a real NBA team.' })),
    h('.sec', h('h3', { text: 'Reading the board' }), ln('cut', 'Solid line: a player cuts.'), ln('pass', 'Dashed line: a pass.'), ln('drv', 'Zigzag: he dribbles.'), ln('scr', 'Flat end: he sets a screen.')),
    h('.sec', h('h3', { text: 'Defenses' }), C.SCHEMES.map(function (s) { return h('p', h('b', { text: s.name + '. ' }), s.note); })),
    h('.sec', h('h3', { text: 'Privacy' }), h('p', (isV2() ? 'No ads, no tracking. Your games stay on this phone; a game with a friend is kept on the game server under its code. Your record with friends sits under a guest account you can delete from Your record. ' : 'No accounts, no ads, no tracking. Your games stay on this phone; a game with a friend is kept on the game server under its code. '), h('a', { href: HOME_URL + 'privacy.html', target: '_blank', rel: 'noopener', text: 'Privacy policy' }))),
    h('.row', { style: 'margin-top:14px' }, btn('Lessons', function () { closeSheet(true); go('learn'); }), btn('Got it', function () { closeSheet(); })));
}
export function strokeOn(c, pts, kind) { // small sample of each notation mark
  c.strokeStyle = '#151b2b'; c.fillStyle = '#151b2b'; c.lineWidth = 1.8; c.lineCap = 'round'; c.beginPath();
  if (kind === 'pass') c.setLineDash([5, 4]);
  if (kind === 'drv') { c.moveTo(4, 7); for (var x = 4; x <= 46; x += 2) c.lineTo(x, 7 + Math.sin(x / 2.4) * 3); c.lineTo(52, 7); } else { c.moveTo(4, 7); c.lineTo(52, 7); }
  c.stroke(); c.setLineDash([]);
  if (kind === 'scr') { c.lineWidth = 2.4; c.beginPath(); c.moveTo(53, 1.5); c.lineTo(53, 12.5); c.stroke(); } else { c.beginPath(); c.moveTo(57, 7); c.lineTo(49, 3); c.lineTo(49, 11); c.closePath(); c.fill(); }
}
export function poolSheet() {
  var by = BB.players.slice().sort(function (a, b) { return b.r.ovr - a.r.ovr; });
  sheet(h('h2', { text: 'The player pool' }), h('p.muted.small', { text: BB.players.length + ' players. Nine ratings and up to two traits each. Tap one for his card.' }),
    h('div', by.map(function (p) { return playerLine(p); })), h('div', { style: 'margin-top:14px' }, btn('Close', function () { closeSheet(); })));
}

// ---------- once, for someone who played the old version: what changed, and that the old saves were cleared ----------
export function newsSheet() {
  sheet(h('h2', { text: 'Sideline V2 is here' }),
    h('p', { text: 'A new court, a smarter engine, and a new way to finish a game: Possessions + 4th quarter, with a game plan, a running clock and timeouts.' }),
    h('p', { text: 'It is a fresh start: games and plays from the old version were cleared. Your lessons done and settings are kept.' }),
    h('.row', { style: 'margin-top:14px' }, btn('Learn the 4th', function () { closeSheet(true); tut.start('q4'); }), btn('Got it', function () { closeSheet(); }, '.go')));
}
// ---------- Add to Home Screen: Chrome's own prompt when it offers one, the steps on an iPhone's Safari ----------
function standalone() { return (window.matchMedia && matchMedia('(display-mode: standalone)').matches) || (navigator as any).standalone === true; }
function iosSafari() { var ua = navigator.userAgent; return (/iPhone|iPad|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)) && /Safari/.test(ua) && !/CriOS|FxiOS|EdgiOS|GSA\//.test(ua); }
export function canInstall() { return !standalone() && !(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform()) && (!!window.sidelineInstall || iosSafari()); }
export function install() {
  var ev = window.sidelineInstall;
  if (ev) { window.sidelineInstall = null; try { ev.prompt(); (ev.userChoice || Promise.resolve()).then(function () { if (S.V === 'home') render(); }); } catch (e) { render(); } return; }
  sheet(h('h2', { text: 'Add Sideline to your Home Screen' }),
    h('p', { text: 'It opens full screen like an app, and lessons and games against the computer work with no signal.' }),
    h('p', { text: '1. Tap the Share button in Safari (the square with an arrow).' }), h('p', { text: '2. Scroll down and tap Add to Home Screen.' }), h('p', { text: '3. Tap Add.' }),
    h('div', { style: 'margin-top:14px' }, btn('Got it', function () { closeSheet(); })));
}
window.addEventListener('appinstalled', function () { window.sidelineInstall = null; if (S.V === 'home') render(); });
