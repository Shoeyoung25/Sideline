// @ts-nocheck
// Copyright (c) 2026 Shuyang Fei. All rights reserved. Not licensed for use, copying or distribution; see LICENSE.
/* Sideline: screens and game flow. Lessons on the real screens, a game against the computer, a turn-based game with a friend.
   One call per possession. Offense: the play and who runs it. Defense: matchups, a scheme, and one man to take away. */
import { S as ST } from '@sl/store';
import { BB } from '@sl/data';
import { C } from '@sl/coach';
import { S } from './state';
import { catchCrashes } from '@sl/telemetry';
catchCrashes(); // the private crash log (src/telemetry): nothing leaves the phone

export var $ = function (s) { return document.querySelector(s); };
export function h(sel, a) {
  var m = sel.match(/^([a-z0-9]*)(.*)$/i), el = document.createElement(m[1] || 'div'), i = 1, k;
  (m[2].match(/[.#][^.#]+/g) || []).forEach(function (t) { if (t[0] === '.') el.classList.add(t.slice(1)); else el.id = t.slice(1); });
  if (a && typeof a === 'object' && !a.nodeType && !Array.isArray(a)) { i = 2; for (k in a) { if (a[k] == null || a[k] === false) continue; if (k === 'text') el.textContent = a[k]; else if (k === 'html') el.innerHTML = a[k]; else if (k.slice(0, 2) === 'on') el[k] = a[k]; else if (k === 'style') el.style.cssText = a[k]; else el.setAttribute(k, a[k]); } }
  for (; i < arguments.length; i++) add(el, arguments[i]);
  if (a && a.onclick && !a.nodeType && !Array.isArray(a) && !/^(BUTTON|A|INPUT|CANVAS)$/.test(el.tagName)) pressable(el); // only when the attributes said onclick, not a child that has one
  return el;
}
// a tappable box that is not a <button> still has to be one for a keyboard and a screen reader: a role, a tab stop, Enter and Space
export function pressable(el) { el.setAttribute('role', 'button'); el.tabIndex = 0; el.addEventListener('keydown', function (e) { if ((e.key === 'Enter' || e.key === ' ') && e.target === el) { e.preventDefault(); el.click(); } }); return el; }
// a toggle says whether it is on, not just with its colour; runs after every change to the page
export function ariaState(root) {
  Array.prototype.forEach.call(root.querySelectorAll('.seg button, .pc, .box.tap, .chip'), function (el) { var on = el.classList.contains('on'); if (el.classList.contains('chip')) { if (on) el.setAttribute('aria-current', 'true'); else el.removeAttribute('aria-current'); } else el.setAttribute('aria-pressed', on ? 'true' : 'false'); });
  Array.prototype.forEach.call(root.querySelectorAll('canvas:not([aria-label]):not([aria-hidden])'), function (cv) { cv.setAttribute('aria-hidden', 'true'); }); // decoration unless it was given words
}
export var ariaQ = 0; if (window.MutationObserver) new MutationObserver(function () { if (ariaQ) return; ariaQ = 1; requestAnimationFrame(function () { ariaQ = 0; ariaState(document.body); }); }).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });
// one polite voice for screen readers: results and scores that would otherwise only be seen
export function say(t) { var el = document.getElementById('say'); if (!el) return; el.textContent = ''; setTimeout(function () { el.textContent = t; }, 60); }
export function add1(el, c) { if (c == null || c === false) return; if (Array.isArray(c)) { c.forEach(function (x) { add1(el, x); }); return; } el.appendChild(c.nodeType ? c : document.createTextNode(String(c))); }
export function add(el) { for (var i = 1; i < arguments.length; i++) add1(el, arguments[i]); }
// everything kept on this phone goes through store.js: it upgrades old saves and drops damaged ones before the first screen
ST.migrate(BB);
export function ls(k, d) { return ST.get(k, d); }
export function lsSet(k, v) { return ST.set(k, v); } // false when storage is full or off: the game still runs
export function clone(o) { return JSON.parse(JSON.stringify(o)); }
export function tag(id) { return C.P(id).tag; }

S.V = 'home'; S.G = null; S.ME = 0; export var ui = { perms: {}, bids: {} }; S.player = null; S.net = { ref: null, code: '', busy: false, pend: [null, null], rep: null, hold: null };

// every screen registers its renderer here as its module loads (VIEWS.home, VIEWS.off, ...)
export var VIEWS = {};
