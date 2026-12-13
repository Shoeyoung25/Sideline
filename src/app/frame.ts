// @ts-nocheck
// Copyright (c) 2026 Shuyang Fei. All rights reserved. Not licensed for use, copying or distribution; see LICENSE.
/* app.js: the frame: rendering, sheets, the header (split from app.js). */
import { S } from './state';
import { warmCourt } from './court2';
import { log } from '@sl/telemetry';
import { $, VIEWS, add, h, ui } from './base';
import { B } from '@sl/board';
import { sfx } from './sound';
import { armBack, tut } from './start';
import { netClose, onDoc } from './friend';
import { situation } from './offense';
import { saveCpu } from './games';
import { helpFor, helpSheet } from './lessons';

// ---------- frame ----------
// A double tap must not reach the next screen: when a tap changes the screen, a second tap within 350 ms and 40 px of it is
// dropped (Next, Run it, Set it, Lock in and Skip all sit in the same spot). Keyboard presses (detail 0) always go through.
export var tapAt = null, changeAt = null;
document.addEventListener('pointerdown', function (e) { tapAt = { x: e.clientX, y: e.clientY, t: Date.now() }; }, true);
document.addEventListener('click', function (e) {
  if (e.detail === 0 || !changeAt) return;
  if (Date.now() - changeAt.t < 350 && Math.hypot(e.clientX - changeAt.x, e.clientY - changeAt.y) < 40) { e.stopPropagation(); e.preventDefault(); }
}, true);
export function changed() { if (tapAt && Date.now() - tapAt.t < 400 && (!changeAt || changeAt.t < tapAt.t)) changeAt = { x: tapAt.x, y: tapAt.y, t: Date.now() }; }
export function go(v) { S.V = v; log('screen', { v: v }); render(true); }
// a redraw in place keeps the keyboard where it was: the same control (by its kind and words) gets focus back
export function focusKey(el) { if (!el || el === document.body || !el.closest || !el.closest('#app, .foot')) return null; var box = el.closest('#hud') ? '#hud' : el.closest('.foot') ? '.foot' : '#screen'; return { box: box, tag: el.tagName, cls: el.className, txt: (el.getAttribute('aria-label') || el.textContent || '').trim() }; }
export function refocus(k) {
  if (!k) return; var root = document.querySelector(k.box); if (!root) return; var L = root.querySelectorAll(k.tag), best = null;
  for (var i = 0; i < L.length; i++) { var t = (L[i].getAttribute('aria-label') || L[i].textContent || '').trim(); if (t === k.txt && L[i].className === k.cls) { best = L[i]; break; } if (!best && t === k.txt) best = L[i]; }
  if (best) try { best.focus({ preventScroll: true }); } catch (e) { /* old browser */ }
}
export function render(enter) {
  var fk = enter ? null : focusKey(document.activeElement);
  if (S.player && S.V !== 'watch') { if (S.player.destroy) S.player.destroy(); else S.player.stop(); S.player = null; }
  var sc = $('#screen'), hud = $('#hud'), keepY = enter ? 0 : sc.scrollTop; sc.innerHTML = ''; sc.className = ''; hud.innerHTML = ''; closeSheet(true);
  var old = document.querySelector('.foot'); if (old) old.remove();
  var flip = !!S.G && (S.V === 'def' || (S.V === 'watch' && ui.rep && ui.rep.off !== S.ME) || (S.V === 'live' && S.G.off !== S.ME)), gymId = gymNow(); B.theme(gymId, flip);
  (VIEWS[S.V] || VIEWS.home)(sc, hud);
  if (S.G) warmCourt(); // Try V2: fetch the new court while the coach picks a play (does nothing with V2 off or once loaded)
  var ttl = hud.querySelector('.ttl'); if (ttl && !sc.querySelector('h1')) { ttl.setAttribute('role', 'heading'); ttl.setAttribute('aria-level', '1'); } // every screen has one title a screen reader can jump to
  var tip = enter && ui.tip && Date.now() - ui.tip < 2000 && (S.V === 'def' || S.V === 'off') && sc.querySelector('.stage'); if (enter) ui.tip = 0;
  if (tip) tip.classList.add('tipoff'); // the first possession: the floor lights up from the center circle
  else if (enter && S.G && ui.wasFlip != null && ui.wasFlip !== flip && (S.V === 'def' || S.V === 'off')) { var stg = sc.querySelector('.stage'); if (stg) { stg.classList.add('swing'); sfx('swing'); } }
  ui.wasFlip = S.G ? flip : null;
  fitText(document.getElementById('app'));
  if (!enter && keepY) sc.scrollTop = keepY; // redrawn in place (a toggle, a status that came in): stay where you were
  if (enter) { changed(); sc.scrollTop = 0; sc.classList.add('enter'); if (navBack && Date.now() - navBack < 600) sc.classList.add('back'); setTimeout(function () { sc.classList.remove('enter', 'back'); }, 240); }
  if (enter) navBack = 0;
  if (enter && booted) { var tt = document.querySelector('#hud .ttl') || document.querySelector('#screen h1'); if (tt) { tt.tabIndex = -1; try { tt.focus({ preventScroll: true }); } catch (e) { /* old browser */ } } } // a new screen: a screen reader starts at its title
  if (fk) refocus(fk); if (enter && typeof armBack === 'function') armBack();
  booted = true; if (tut) tut.poke();
}
export var booted = false;
// a name that does not fit its box gets a smaller size, never cut off: Sideline's long names (Gilgeous-Alexander, Antetokounmpo) on the smallest phones
export function fitText(root) {
  Array.prototype.forEach.call(root.querySelectorAll('.tile b, .tile small, .dk small, .pill.dark, .p5 b'), function (el) {
    el.style.fontSize = ''; el.style.overflowWrap = ''; var fs = parseFloat(getComputedStyle(el).fontSize), min = Math.max(8, fs * 0.66), over = function () { return el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1; };
    while (over() && fs > min) { fs -= 0.5; el.style.fontSize = fs + 'px'; }
    if (over()) el.style.overflowWrap = 'anywhere'; // one word longer than the box even when small: split it over two lines rather than cut it
  });
}
export function confetti() { // the one big celebration: paper in the gym's own colors
  if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  var app = $('#app'), cv = h('canvas', { style: 'position:absolute;inset:0;z-index:30;pointer-events:none' }), w = app.clientWidth, hh = app.clientHeight, dpr = Math.min(2, window.devicePixelRatio || 1), cs = getComputedStyle(document.documentElement), cols = ['#fffdf8', '#ffd23f', cs.getPropertyValue('--key').trim() || '#f2684a', '#ff7a1a'], P = [], t0 = performance.now(), i;
  cv.width = w * dpr; cv.height = hh * dpr; cv.style.width = w + 'px'; cv.style.height = hh + 'px'; app.appendChild(cv); var c = cv.getContext('2d'); c.scale(dpr, dpr);
  for (i = 0; i < 90; i++) P.push({ x: w / 2 + (Math.random() - 0.5) * 80, y: hh * 0.34, vx: (Math.random() - 0.5) * 620, vy: -260 - Math.random() * 520, r: Math.random() * 6.28, vr: (Math.random() - 0.5) * 12, s: 5 + Math.random() * 6, c: cols[i % cols.length] });
  (function fr(now) { var t = (now - t0) / 1000, dt = 1 / 60; if (t > 2.4 || !cv.isConnected) { cv.remove(); return; } c.clearRect(0, 0, w, hh);
    P.forEach(function (p) { p.vy += 1500 * dt; p.vx *= 0.985; p.x += p.vx * dt; p.y += p.vy * dt; p.r += p.vr * dt; c.save(); c.globalAlpha = Math.max(0, Math.min(1, 2.4 - t)); c.translate(p.x, p.y); c.rotate(p.r); c.fillStyle = p.c; c.fillRect(-p.s / 2, -p.s / 3, p.s, p.s * 0.66); c.restore(); }); requestAnimationFrame(fr); })(t0);
}
export function gymNow() { if (S.G) return 'gym'; if (S.V === 'setup' || S.V === 'friend' || S.V === 'lobby') return 'gym'; return 'home'; }
export function foot() { var f = h('.foot', h('div')); for (var i = 0; i < arguments.length; i++) add(f.firstChild, arguments[i]); document.body.appendChild(f); return f; }
export function btn(txt, fn, cls, at) { var b = h('button.btn' + (cls || ''), { text: txt, onclick: fn }); if (at) for (var k in at) b.setAttribute(k, at[k]); return b; }
// a bottom sheet is a modal dialog: focus moves into it, the screen behind goes inert, Escape closes it, and focus goes back to what opened it
export var opener = null;
export function sheet() {
  var o = $('#overlay'), wasOpen = o.classList.contains('show'); if (!wasOpen) opener = document.activeElement;
  o.innerHTML = ''; var s = h('.sheet', { role: 'dialog', 'aria-modal': 'true', tabindex: '-1' }); for (var i = 0; i < arguments.length; i++) add(s, arguments[i]);
  var hd = s.querySelector('h2'); if (hd) { hd.id = 'sheet-h'; s.setAttribute('aria-labelledby', 'sheet-h'); }
  o.appendChild(s); o.classList.add('show'); behind(true); if (!wasOpen) changed(); fitText(s); o.onclick = function (e) { if (e.target === o) closeSheet(); };
  try { s.focus({ preventScroll: true }); } catch (e) { s.focus(); } if (tut) tut.poke();
}
export function behind(off) { var app = $('#app'), f = document.querySelector('.foot'); if (app) app.inert = off; if (f) f.inert = off; }
document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && $('#overlay').classList.contains('show')) { e.preventDefault(); closeSheet(); }
  if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && !$('#overlay').classList.contains('show')) { var go1 = document.querySelector('.dock > .btn.go, .dock .dkrow .btn.go, .foot .btn.go'); if (go1) { e.preventDefault(); go1.click(); } } }); // Ctrl or Cmd + Enter: the orange button (Run it, Set it, Next)
export function closeSheet(quiet) { var o = $('#overlay'), was = o.classList.contains('show'); if (was) ghostSheet(o); o.classList.remove('show'); o.innerHTML = ''; behind(false); if (tut) tut.poke();
  if (was && opener && opener.isConnected && opener.focus) { try { opener.focus({ preventScroll: true }); } catch (e) { /* gone */ } } if (was) opener = null; if (!quiet && was && !S.net.hold && (S.V === 'off' || S.V === 'def')) { render(); return; } if (!quiet && S.net.hold) { var d = S.net.hold; S.net.hold = null; onDoc(d); } }
// a closed sheet sinks away: the real one is gone at once (nothing waits on the motion), and a picture of it slides down over the screen
export function ghostSheet(o) {
  if (!o.firstChild || (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches)) return;
  var s = o.querySelector('.sheet'); if (!s) return; var c = s.cloneNode(true), cv0 = s.querySelectorAll('canvas'), cv1 = c.querySelectorAll('canvas'), i;
  for (i = 0; i < cv1.length; i++) try { cv1[i].getContext('2d').drawImage(cv0[i], 0, 0); } catch (e) { /* an empty canvas */ }
  Array.prototype.forEach.call(c.querySelectorAll('[id]'), function (e) { e.removeAttribute('id'); }); c.removeAttribute('role'); c.removeAttribute('aria-labelledby');
  var top = s.scrollTop, g = h('.sheetghost', { 'aria-hidden': 'true' }, c); g.inert = true; document.body.appendChild(g); c.scrollTop = top;
  setTimeout(function () { g.remove(); }, 260);
}
export function who(team) { return team === S.ME ? 'You' : S.G && S.G.mode === 'friend' ? 'Them' : 'CPU'; }
export var SV = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">';
export var ICON = { back: SV + '<path d="M15 5l-7 7 7 7"/></svg>', chev: SV + '<path d="M9 5l7 7-7 7"/></svg>', play: SV + '<path d="M7 5l12 7-12 7z" fill="currentColor"/></svg>',
  target: SV + '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="4.5"/><circle cx="12" cy="12" r="1" fill="currentColor"/></svg>',
  board: SV + '<rect x="3" y="4" width="18" height="14" rx="2.5"/><path d="M7 8l3 3M10 8l-3 3"/><circle cx="15.5" cy="12.5" r="2"/><path d="M9 21h6"/></svg>',
  people: SV + '<circle cx="8.5" cy="8" r="3"/><path d="M2.5 19c.6-3.4 3-5 6-5s5.400 1.600 6 5"/><circle cx="17" cy="9" r="2.4"/><path d="M16 14.200c3 .1 4.900 1.500 5.500 4.300"/></svg>',
  book: SV + '<rect x="3" y="5" width="7" height="10" rx="1.500"/><rect x="8.500" y="7" width="7" height="10" rx="1.500" fill="#151b2b"/><rect x="14" y="9" width="7" height="10" rx="1.500" fill="#151b2b"/></svg>', swap: SV + '<path d="M4 9h13l-3.500-3.500M20 15H7l3.500 3.500"/></svg>', shield: SV + '<path d="M12 3l8 3v6c0 4.500-3.200 7.800-8 9-4.800-1.200-8-4.500-8-9V6z"/></svg>', ff: SV + '<path d="M4 6l8 6-8 6zM13 6l8 6-8 6z" fill="currentColor"/></svg>', skip: SV + '<path d="M5 5l10 7-10 7z" fill="currentColor"/><path d="M19 5v14"/></svg>', again: SV + '<path d="M4 12a8 8 0 108-8H6"/><path d="M9 1L6 4l3 3"/></svg>',
  pencil: SV + '<path d="M4 20l1-4.500L16.500 4a2.100 2.100 0 013 3L8 18.500z"/><path d="M14.500 6l3 3"/></svg>', flag: SV + '<path d="M5 21V4"/><path d="M5 4h11l-2 4 2 4H5" fill="currentColor" fill-opacity=".25"/></svg>', hoop: SV + '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3v18M5.6 5.6c3 3 3 9.800 0 12.800M18.400 5.600c-3 3-3 9.800 0 12.800"/></svg>', plus: SV + '<path d="M12 5v14M5 12h14"/></svg>', dots: SV + '<circle cx="5" cy="12" r="1.6" fill="currentColor"/><circle cx="12" cy="12" r="1.6" fill="currentColor"/><circle cx="19" cy="12" r="1.6" fill="currentColor"/></svg>',
  share: SV + '<path d="M12 15V3"/><path d="M7.5 7.5L12 3l4.5 4.5"/><path d="M8 10H6a2 2 0 00-2 2v7a2 2 0 002 2h12a2 2 0 002-2v-7a2 2 0 00-2-2h-2"/></svg>',
  list: SV + '<path d="M9 6h11M9 12h11M9 18h11"/><circle cx="4.5" cy="6" r="1.2" fill="currentColor"/><circle cx="4.5" cy="12" r="1.2" fill="currentColor"/><circle cx="4.5" cy="18" r="1.2" fill="currentColor"/></svg>' };
export var NOTE = { cut: '<svg viewBox="0 0 44 20" fill="none" stroke="#151b2b" stroke-width="2.4" stroke-linecap="round"><path d="M3 10h30"/><path d="M41 10l-9-5v10z" fill="#151b2b" stroke="none"/></svg>',
  scr: '<svg viewBox="0 0 44 20" fill="none" stroke="#151b2b" stroke-width="2.4" stroke-linecap="round"><path d="M3 10h34"/><path d="M38 3v14" stroke-width="3"/></svg>',
  drv: '<svg viewBox="0 0 44 20" fill="none" stroke="#151b2b" stroke-width="2.400" stroke-linecap="round" stroke-linejoin="round"><path d="M3 10l4-5 5 10 5-10 5 10 5-10 4 5h3"/><path d="M41 10l-9-5v10z" fill="#151b2b" stroke="none"/></svg>',
  pass: '<svg viewBox="0 0 44 20" fill="none" stroke="#151b2b" stroke-width="2.4" stroke-linecap="round"><path d="M3 10h30" stroke-dasharray="5 5"/><path d="M41 10l-9-5v10z" fill="#151b2b" stroke="none"/></svg>',
  ho: '<svg viewBox="0 0 44 20" fill="none" stroke="#151b2b" stroke-width="2.4" stroke-linecap="round"><path d="M3 10h14"/><path d="M20 4v12M25 4v12"/><circle cx="35" cy="10" r="4.5" fill="#f4581c" stroke="none"/></svg>' };
export function svg(str) { var d = document.createElement('span'); d.innerHTML = str; return d.firstChild; }
export function backBtn(fn) { return h('button.back', { onclick: function () { navBack = Date.now(); fn(); }, 'aria-label': 'Back' }, svg(ICON.back)); }
export var navBack = 0; // the screen that Back leads to slides in from the left
export function hudGame(hud, title, backFn, sub) {
  var inGame = S.G && S.G.teams && S.G.phase !== 'auction', at = S.V === 'watch' && ui.rep ? ui.rep.pos : S.G ? S.G.pos : 0; // while a trip plays, the scoreboard is about that trip, not the next one
  add(hud, backBtn(backFn || function () { leave(); }), h('.ttl' + (inGame && String(title || '').length > 10 ? '.long' : ''), title || '', sub ? h('small', { text: sub }) : inGame ? h('small', { text: situation(at) }) : null));
  if (S.G && S.G.mode !== 'learn' && helpFor(S.V) && !(S.G.q4 && S.G.q4.stage === 'to')) add(hud, h('button.help', { 'aria-label': 'Help and lessons for this screen', onclick: function () { buzz(); helpSheet(); } }, '?')); // Learn, any time: not during a lesson, and not mid-timeout
  if (inGame) { var dots = []; if (S.G.total <= 24) for (var di = 0; di < S.G.total; di++) dots.push(h('i' + (di < at ? '.d' : di === at ? '.n' : '')));
    add(hud, h('.sbw', { role: 'img', 'aria-label': 'Score: you ' + S.G.score[S.ME] + ', ' + who(1 - S.ME) + ' ' + S.G.score[1 - S.ME] + '. ' + situation() }, h('.sb', h('span.t', 'You'), h('b.me', { text: S.G.score[S.ME], 'data-l': 'You' }), h('b.op', { text: S.G.score[1 - S.ME], 'data-l': who(1 - S.ME) }), h('span.t.op', who(1 - S.ME))), dots.length ? h('.dots', { style: '--n:' + Math.min(dots.length, Math.ceil(dots.length / Math.ceil(dots.length / 12))) }, dots) : null)); }
}
export function leave() { var lrn = S.G && S.G.mode === 'learn' && ui.learnBack !== 'home'; /* a lesson started from Home goes back Home */ if (S.G && S.G.mode === 'cpu' && S.G.phase !== 'final') saveCpu(); if (S.net.ref) netClose(); S.G = null; go(lrn ? 'learn' : 'home'); }
export function dk(ic, label, fn, small, dot) { return h('button.dk', { onclick: function () { buzz(); fn(); } }, svg(ICON[ic]), label, small ? h('small', { text: small }) : null, dot ? h('span.dot', { text: dot }) : null); }
export function fitBoard(stage) { // the biggest court that fits the stage
  var w = stage.clientWidth || 360, hg = (stage.clientHeight || 320) - (parseFloat(getComputedStyle(stage).paddingTop) || 0) - (parseFloat(getComputedStyle(stage).paddingBottom) || 0), depth = Math.max(27, Math.min(92, hg / (w / 53) - 2.5));
  if (hg > 60 && hg / (w / 53) - 2.5 < 27) w = Math.floor(hg / 29.5 * 53); // a short, wide stage (a phone held sideways): narrow the court so all of it shows
  // the gym's name painted across the far half is left off when a chip on the stage, the tray or the stage's edge would cut into it
  var s = w / 53, sr = stage.getBoundingClientRect(), top = sr.top + (parseFloat(getComputedStyle(stage).paddingTop) || 0), y0 = top + s * 1.4 + 57.6 * s, y1 = top + s * 1.4 + 64.4 * s, dock = stage.parentNode && stage.parentNode.querySelector('.dock'), dr = dock && dock.getBoundingClientRect(), noName = y1 > sr.bottom || (dr && dr.left < sr.right - 1 && y1 > dr.top);
  Array.prototype.forEach.call(stage.querySelectorAll('.bl > *'), function (el) { var r = el.getBoundingClientRect(); if (r.height && r.top < y1 && r.bottom > y0) noName = true; });
  return { w: w, depth: depth, noName: noName };
}
export function haptic(kind) { // iPhones ignore navigator.vibrate; inside the native app the Capacitor Haptics plugin does it
  try { var hp = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.Haptics; if (hp) { if (kind === 'tap') hp.impact({ style: 'LIGHT' }); else if (kind === 'make') hp.notification({ type: 'SUCCESS' }); else hp.impact({ style: 'HEAVY' }); return; }
    if (navigator.vibrate) navigator.vibrate(kind === 'tap' ? 8 : kind === 'make' ? [12, 40, 22] : 30); } catch (e) { /* no haptics */ } }
export function buzz() { sfx('tap'); haptic('tap'); }
