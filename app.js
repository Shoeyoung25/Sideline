/* Sideline: screens and game flow. Lessons on the real screens, a game against the computer, a turn-based game with a friend.
   One call per possession. Offense: the play and who runs it. Defense: matchups, a scheme, and one man to take away. */
(function () {
  'use strict';
  var BB = window.BB, E = window.BBEngine, C = window.Coach, B = window.Board;
  var $ = function (s) { return document.querySelector(s); };
  function h(sel, a) {
    var m = sel.match(/^([a-z0-9]*)(.*)$/i), el = document.createElement(m[1] || 'div'), i = 1, k;
    (m[2].match(/[.#][^.#]+/g) || []).forEach(function (t) { if (t[0] === '.') el.classList.add(t.slice(1)); else el.id = t.slice(1); });
    if (a && typeof a === 'object' && !a.nodeType && !Array.isArray(a)) { i = 2; for (k in a) { if (a[k] == null || a[k] === false) continue; if (k === 'text') el.textContent = a[k]; else if (k === 'html') el.innerHTML = a[k]; else if (k.slice(0, 2) === 'on') el[k] = a[k]; else if (k === 'style') el.style.cssText = a[k]; else el.setAttribute(k, a[k]); } }
    for (; i < arguments.length; i++) add(el, arguments[i]);
    if (a && a.onclick && !a.nodeType && !Array.isArray(a) && !/^(BUTTON|A|INPUT|CANVAS)$/.test(el.tagName)) pressable(el); // only when the attributes said onclick, not a child that has one
    return el;
  }
  // a tappable box that is not a <button> still has to be one for a keyboard and a screen reader: a role, a tab stop, Enter and Space
  function pressable(el) { el.setAttribute('role', 'button'); el.tabIndex = 0; el.addEventListener('keydown', function (e) { if ((e.key === 'Enter' || e.key === ' ') && e.target === el) { e.preventDefault(); el.click(); } }); return el; }
  // a toggle says whether it is on, not just with its colour; runs after every change to the page
  function ariaState(root) {
    Array.prototype.forEach.call(root.querySelectorAll('.seg button, .pc, .box.tap, .chip'), function (el) { var on = el.classList.contains('on'); if (el.classList.contains('chip')) { if (on) el.setAttribute('aria-current', 'true'); else el.removeAttribute('aria-current'); } else el.setAttribute('aria-pressed', on ? 'true' : 'false'); });
    Array.prototype.forEach.call(root.querySelectorAll('canvas:not([aria-label]):not([aria-hidden])'), function (cv) { cv.setAttribute('aria-hidden', 'true'); }); // decoration unless it was given words
  }
  var ariaQ = 0; if (window.MutationObserver) new MutationObserver(function () { if (ariaQ) return; ariaQ = 1; requestAnimationFrame(function () { ariaQ = 0; ariaState(document.body); }); }).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });
  // one polite voice for screen readers: results and scores that would otherwise only be seen
  function say(t) { var el = document.getElementById('say'); if (!el) return; el.textContent = ''; setTimeout(function () { el.textContent = t; }, 60); }
  function add1(el, c) { if (c == null || c === false) return; if (Array.isArray(c)) { c.forEach(function (x) { add1(el, x); }); return; } el.appendChild(c.nodeType ? c : document.createTextNode(String(c))); }
  function add(el) { for (var i = 1; i < arguments.length; i++) add1(el, arguments[i]); }
  // everything kept on this phone goes through store.js: it upgrades old saves and drops damaged ones before the first screen
  var ST = window.SLStore; ST.migrate(BB);
  function ls(k, d) { return ST.get(k, d); }
  function lsSet(k, v) { return ST.set(k, v); } // false when storage is full or off: the game still runs
  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function tag(id) { return C.P(id).tag; }

  var V = 'home', G = null, ME = 0, ui = { perms: {}, bids: {} }, player = null, net = { ref: null, code: '', busy: false, pend: [null, null], rep: null, hold: null };

  // ---------- sound: a small synthesized kit, no files. Every event has a tier; bigger events get more layers. ----------
  var actx = null;
  function sfx(kind, v) {
    if (!ls('sideline.sound', true)) return;
    try {
      actx = actx || new (window.AudioContext || window.webkitAudioContext)(); if (actx.state !== 'running') actx.resume(); // iPhones leave it 'interrupted', not 'suspended', after a call or the app going to the background
      var t = actx.currentTime, out = actx.destination;
      var tone = function (f, at, dur, type, vol, f2) { var o = actx.createOscillator(), g = actx.createGain(); o.type = type || 'triangle'; o.frequency.setValueAtTime(f, t + at); if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + at + dur); g.gain.setValueAtTime(0.0001, t + at); g.gain.exponentialRampToValueAtTime(vol || 0.1, t + at + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t + at + dur); o.connect(g); g.connect(out); o.start(t + at); o.stop(t + at + dur + 0.03); };
      var hiss = function (at, dur, type, freq, vol, q) { var n = Math.floor(actx.sampleRate * dur), buf = actx.createBuffer(1, n, actx.sampleRate), d = buf.getChannelData(0); for (var i = 0; i < n; i++) d[i] = Math.random() * 2 - 1; var src = actx.createBufferSource(), fl = actx.createBiquadFilter(), g = actx.createGain(); src.buffer = buf; fl.type = type; fl.frequency.value = freq; fl.Q.value = q || 0.8; g.gain.setValueAtTime(0.0001, t + at); g.gain.exponentialRampToValueAtTime(vol, t + at + dur * 0.25); g.gain.exponentialRampToValueAtTime(0.0001, t + at + dur); src.connect(fl); fl.connect(g); g.connect(out); src.start(t + at); };
      if (kind === 'tap') tone(660, 0, 0.045, 'triangle', 0.05, 880);
      else if (kind === 'pick') { tone(520, 0, 0.06, 'triangle', 0.07, 780); }
      else if (kind === 'catch') tone(150, 0, 0.07, 'sine', 0.16, 90);
      else if (kind === 'shot') hiss(0, 0.16, 'bandpass', 900, 0.05, 1.2);
      else if (kind === 'block') { tone(110, 0, 0.16, 'sine', 0.3, 50); hiss(0, 0.1, 'lowpass', 500, 0.18); }
      else if (kind === 'make') { hiss(0, 0.3, 'highpass', 2600, 0.12); tone(523, 0.08, 0.16, 'triangle', 0.1); tone(v >= 3 ? 1047 : 784, 0.2, 0.3, 'triangle', 0.11); hiss(0.1, 0.9, 'bandpass', 1300, v >= 3 ? 0.06 : 0.035, 0.4); }
      else if (kind === 'miss') { tone(410, 0, 0.11, 'square', 0.05, 380); tone(633, 0.005, 0.09, 'square', 0.035); tone(150, 0.02, 0.12, 'sine', 0.12, 100); }
      else if (kind === 'whistle') { tone(2300, 0, 0.2, 'sine', 0.06, 2150); tone(2420, 0, 0.2, 'sine', 0.04, 2300); }
      else if (kind === 'swing') hiss(0, 0.32, 'bandpass', 500, 0.05, 0.6);
      else if (kind === 'good') { tone(523, 0, 0.14, 'triangle', 0.1); tone(784, 0.11, 0.24, 'triangle', 0.1); }
      else if (kind === 'bad') { tone(233, 0, 0.16, 'triangle', 0.09); tone(175, 0.12, 0.3, 'triangle', 0.09); }
      else if (kind === 'win') { [523, 659, 784, 1047].forEach(function (f, i) { tone(f, i * 0.11, 0.26, 'triangle', 0.11); }); hiss(0.2, 1.4, 'bandpass', 1300, 0.07, 0.4); }
      else if (kind === 'buzzer') { tone(196, 0, 0.7, 'sawtooth', 0.07); tone(199, 0, 0.7, 'square', 0.04); }
    } catch (e) { /* no audio */ }
  }

  // ---------- frame ----------
  // A double tap must not reach the next screen: when a tap changes the screen, a second tap within 350 ms and 40 px of it is
  // dropped (Next, Run it, Set it, Lock in and Skip all sit in the same spot). Keyboard presses (detail 0) always go through.
  var tapAt = null, changeAt = null;
  document.addEventListener('pointerdown', function (e) { tapAt = { x: e.clientX, y: e.clientY, t: Date.now() }; }, true);
  document.addEventListener('click', function (e) {
    if (e.detail === 0 || !changeAt) return;
    if (Date.now() - changeAt.t < 350 && Math.hypot(e.clientX - changeAt.x, e.clientY - changeAt.y) < 40) { e.stopPropagation(); e.preventDefault(); }
  }, true);
  function changed() { if (tapAt && Date.now() - tapAt.t < 400 && (!changeAt || changeAt.t < tapAt.t)) changeAt = { x: tapAt.x, y: tapAt.y, t: Date.now() }; }
  function go(v) { V = v; render(true); }
  // a redraw in place keeps the keyboard where it was: the same control (by its kind and words) gets focus back
  function focusKey(el) { if (!el || el === document.body || !el.closest || !el.closest('#app, .foot')) return null; var box = el.closest('#hud') ? '#hud' : el.closest('.foot') ? '.foot' : '#screen'; return { box: box, tag: el.tagName, cls: el.className, txt: (el.getAttribute('aria-label') || el.textContent || '').trim() }; }
  function refocus(k) {
    if (!k) return; var root = document.querySelector(k.box); if (!root) return; var L = root.querySelectorAll(k.tag), best = null;
    for (var i = 0; i < L.length; i++) { var t = (L[i].getAttribute('aria-label') || L[i].textContent || '').trim(); if (t === k.txt && L[i].className === k.cls) { best = L[i]; break; } if (!best && t === k.txt) best = L[i]; }
    if (best) try { best.focus({ preventScroll: true }); } catch (e) { /* old browser */ }
  }
  function render(enter) {
    var fk = enter ? null : focusKey(document.activeElement);
    if (player && V !== 'watch') { player.stop(); player = null; }
    var sc = $('#screen'), hud = $('#hud'), keepY = enter ? 0 : sc.scrollTop; sc.innerHTML = ''; sc.className = ''; hud.innerHTML = ''; closeSheet(true);
    var old = document.querySelector('.foot'); if (old) old.remove();
    var flip = !!G && (V === 'def' || (V === 'watch' && ui.rep && ui.rep.off !== ME)), gymId = gymNow(); B.theme(gymId, flip);
    (VIEWS[V] || VIEWS.home)(sc, hud);
    var ttl = hud.querySelector('.ttl'); if (ttl && !sc.querySelector('h1')) { ttl.setAttribute('role', 'heading'); ttl.setAttribute('aria-level', '1'); } // every screen has one title a screen reader can jump to
    var tip = enter && ui.tip && Date.now() - ui.tip < 2000 && (V === 'def' || V === 'off') && sc.querySelector('.stage'); if (enter) ui.tip = 0;
    if (tip) tip.classList.add('tipoff'); // the first possession: the floor lights up from the center circle
    else if (enter && G && ui.wasFlip != null && ui.wasFlip !== flip && (V === 'def' || V === 'off')) { var stg = sc.querySelector('.stage'); if (stg) { stg.classList.add('swing'); sfx('swing'); } }
    ui.wasFlip = G ? flip : null;
    fitText(document.getElementById('app'));
    if (!enter && keepY) sc.scrollTop = keepY; // redrawn in place (a toggle, a status that came in): stay where you were
    if (enter) { changed(); sc.scrollTop = 0; sc.classList.add('enter'); if (navBack && Date.now() - navBack < 600) sc.classList.add('back'); setTimeout(function () { sc.classList.remove('enter', 'back'); }, 240); }
    if (enter) navBack = 0;
    if (enter && booted) { var tt = document.querySelector('#hud .ttl') || document.querySelector('#screen h1'); if (tt) { tt.tabIndex = -1; try { tt.focus({ preventScroll: true }); } catch (e) { /* old browser */ } } } // a new screen: a screen reader starts at its title
    if (fk) refocus(fk); if (enter && typeof armBack === 'function') armBack();
    booted = true; if (tut) tut.poke();
  }
  var booted = false;
  // a name that does not fit its box gets a smaller size, never cut off: Sideline's long names (Gilgeous-Alexander, Antetokounmpo) on the smallest phones
  function fitText(root) {
    Array.prototype.forEach.call(root.querySelectorAll('.tile b, .tile small, .dk small, .pill.dark, .p5 b'), function (el) {
      el.style.fontSize = ''; el.style.overflowWrap = ''; var fs = parseFloat(getComputedStyle(el).fontSize), min = Math.max(8, fs * 0.66), over = function () { return el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1; };
      while (over() && fs > min) { fs -= 0.5; el.style.fontSize = fs + 'px'; }
      if (over()) el.style.overflowWrap = 'anywhere'; // one word longer than the box even when small: split it over two lines rather than cut it
    });
  }
  function confetti() { // the one big celebration: paper in the gym's own colors
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    var app = $('#app'), cv = h('canvas', { style: 'position:absolute;inset:0;z-index:30;pointer-events:none' }), w = app.clientWidth, hh = app.clientHeight, dpr = Math.min(2, window.devicePixelRatio || 1), cs = getComputedStyle(document.documentElement), cols = ['#fffdf8', '#ffd23f', cs.getPropertyValue('--key').trim() || '#f2684a', '#ff7a1a'], P = [], t0 = performance.now(), i;
    cv.width = w * dpr; cv.height = hh * dpr; cv.style.width = w + 'px'; cv.style.height = hh + 'px'; app.appendChild(cv); var c = cv.getContext('2d'); c.scale(dpr, dpr);
    for (i = 0; i < 90; i++) P.push({ x: w / 2 + (Math.random() - 0.5) * 80, y: hh * 0.34, vx: (Math.random() - 0.5) * 620, vy: -260 - Math.random() * 520, r: Math.random() * 6.28, vr: (Math.random() - 0.5) * 12, s: 5 + Math.random() * 6, c: cols[i % cols.length] });
    (function fr(now) { var t = (now - t0) / 1000, dt = 1 / 60; if (t > 2.4 || !cv.isConnected) { cv.remove(); return; } c.clearRect(0, 0, w, hh);
      P.forEach(function (p) { p.vy += 1500 * dt; p.vx *= 0.985; p.x += p.vx * dt; p.y += p.vy * dt; p.r += p.vr * dt; c.save(); c.globalAlpha = Math.max(0, Math.min(1, 2.4 - t)); c.translate(p.x, p.y); c.rotate(p.r); c.fillStyle = p.c; c.fillRect(-p.s / 2, -p.s / 3, p.s, p.s * 0.66); c.restore(); }); requestAnimationFrame(fr); })(t0);
  }
  function gymNow() { if (G) return 'gym'; if (V === 'setup' || V === 'friend' || V === 'lobby') return 'gym'; return 'home'; }
  function foot() { var f = h('.foot', h('div')); for (var i = 0; i < arguments.length; i++) add(f.firstChild, arguments[i]); document.body.appendChild(f); return f; }
  function btn(txt, fn, cls, at) { var b = h('button.btn' + (cls || ''), { text: txt, onclick: fn }); if (at) for (var k in at) b.setAttribute(k, at[k]); return b; }
  // a bottom sheet is a modal dialog: focus moves into it, the screen behind goes inert, Escape closes it, and focus goes back to what opened it
  var opener = null;
  function sheet() {
    var o = $('#overlay'), wasOpen = o.classList.contains('show'); if (!wasOpen) opener = document.activeElement;
    o.innerHTML = ''; var s = h('.sheet', { role: 'dialog', 'aria-modal': 'true', tabindex: '-1' }); for (var i = 0; i < arguments.length; i++) add(s, arguments[i]);
    var hd = s.querySelector('h2'); if (hd) { hd.id = 'sheet-h'; s.setAttribute('aria-labelledby', 'sheet-h'); }
    o.appendChild(s); o.classList.add('show'); behind(true); if (!wasOpen) changed(); fitText(s); o.onclick = function (e) { if (e.target === o) closeSheet(); };
    try { s.focus({ preventScroll: true }); } catch (e) { s.focus(); } if (tut) tut.poke();
  }
  function behind(off) { var app = $('#app'), f = document.querySelector('.foot'); if (app) app.inert = off; if (f) f.inert = off; }
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && $('#overlay').classList.contains('show')) { e.preventDefault(); closeSheet(); }
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && !$('#overlay').classList.contains('show')) { var go1 = document.querySelector('.dock > .btn.go, .dock .dkrow .btn.go, .foot .btn.go'); if (go1) { e.preventDefault(); go1.click(); } } }); // Ctrl or Cmd + Enter: the orange button (Run it, Set it, Next)
  function closeSheet(quiet) { var o = $('#overlay'), was = o.classList.contains('show'); if (was) ghostSheet(o); o.classList.remove('show'); o.innerHTML = ''; behind(false); if (tut) tut.poke();
    if (was && opener && opener.isConnected && opener.focus) { try { opener.focus({ preventScroll: true }); } catch (e) { /* gone */ } } if (was) opener = null; if (!quiet && was && !net.hold && (V === 'off' || V === 'def')) { render(); return; } if (!quiet && net.hold) { var d = net.hold; net.hold = null; onDoc(d); } }
  // a closed sheet sinks away: the real one is gone at once (nothing waits on the motion), and a picture of it slides down over the screen
  function ghostSheet(o) {
    if (!o.firstChild || (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches)) return;
    var s = o.querySelector('.sheet'); if (!s) return; var c = s.cloneNode(true), cv0 = s.querySelectorAll('canvas'), cv1 = c.querySelectorAll('canvas'), i;
    for (i = 0; i < cv1.length; i++) try { cv1[i].getContext('2d').drawImage(cv0[i], 0, 0); } catch (e) { /* an empty canvas */ }
    Array.prototype.forEach.call(c.querySelectorAll('[id]'), function (e) { e.removeAttribute('id'); }); c.removeAttribute('role'); c.removeAttribute('aria-labelledby');
    var top = s.scrollTop, g = h('.sheetghost', { 'aria-hidden': 'true' }, c); g.inert = true; document.body.appendChild(g); c.scrollTop = top;
    setTimeout(function () { g.remove(); }, 260);
  }
  function who(team) { return team === ME ? 'You' : G && G.mode === 'friend' ? 'Them' : 'CPU'; }
  var SV = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">';
  var ICON = { back: SV + '<path d="M15 5l-7 7 7 7"/></svg>', chev: SV + '<path d="M9 5l7 7-7 7"/></svg>', play: SV + '<path d="M7 5l12 7-12 7z" fill="currentColor"/></svg>',
    target: SV + '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="4.5"/><circle cx="12" cy="12" r="1" fill="currentColor"/></svg>',
    board: SV + '<rect x="3" y="4" width="18" height="14" rx="2.5"/><path d="M7 8l3 3M10 8l-3 3"/><circle cx="15.5" cy="12.5" r="2"/><path d="M9 21h6"/></svg>',
    people: SV + '<circle cx="8.5" cy="8" r="3"/><path d="M2.5 19c.6-3.4 3-5 6-5s5.400 1.600 6 5"/><circle cx="17" cy="9" r="2.4"/><path d="M16 14.200c3 .1 4.900 1.500 5.500 4.300"/></svg>',
    book: SV + '<rect x="3" y="5" width="7" height="10" rx="1.500"/><rect x="8.500" y="7" width="7" height="10" rx="1.500" fill="#151b2b"/><rect x="14" y="9" width="7" height="10" rx="1.500" fill="#151b2b"/></svg>', swap: SV + '<path d="M4 9h13l-3.500-3.500M20 15H7l3.500 3.500"/></svg>', shield: SV + '<path d="M12 3l8 3v6c0 4.500-3.200 7.800-8 9-4.800-1.200-8-4.500-8-9V6z"/></svg>', ff: SV + '<path d="M4 6l8 6-8 6zM13 6l8 6-8 6z" fill="currentColor"/></svg>', skip: SV + '<path d="M5 5l10 7-10 7z" fill="currentColor"/><path d="M19 5v14"/></svg>', again: SV + '<path d="M4 12a8 8 0 108-8H6"/><path d="M9 1L6 4l3 3"/></svg>',
    pencil: SV + '<path d="M4 20l1-4.500L16.500 4a2.100 2.100 0 013 3L8 18.500z"/><path d="M14.500 6l3 3"/></svg>', flag: SV + '<path d="M5 21V4"/><path d="M5 4h11l-2 4 2 4H5" fill="currentColor" fill-opacity=".25"/></svg>', hoop: SV + '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3v18M5.6 5.6c3 3 3 9.800 0 12.800M18.400 5.600c-3 3-3 9.800 0 12.800"/></svg>', plus: SV + '<path d="M12 5v14M5 12h14"/></svg>', dots: SV + '<circle cx="5" cy="12" r="1.6" fill="currentColor"/><circle cx="12" cy="12" r="1.6" fill="currentColor"/><circle cx="19" cy="12" r="1.6" fill="currentColor"/></svg>',
    share: SV + '<path d="M12 15V3"/><path d="M7.5 7.5L12 3l4.5 4.5"/><path d="M8 10H6a2 2 0 00-2 2v7a2 2 0 002 2h12a2 2 0 002-2v-7a2 2 0 00-2-2h-2"/></svg>',
    list: SV + '<path d="M9 6h11M9 12h11M9 18h11"/><circle cx="4.5" cy="6" r="1.2" fill="currentColor"/><circle cx="4.5" cy="12" r="1.2" fill="currentColor"/><circle cx="4.5" cy="18" r="1.2" fill="currentColor"/></svg>' };
  var NOTE = { cut: '<svg viewBox="0 0 44 20" fill="none" stroke="#151b2b" stroke-width="2.4" stroke-linecap="round"><path d="M3 10h30"/><path d="M41 10l-9-5v10z" fill="#151b2b" stroke="none"/></svg>',
    scr: '<svg viewBox="0 0 44 20" fill="none" stroke="#151b2b" stroke-width="2.4" stroke-linecap="round"><path d="M3 10h34"/><path d="M38 3v14" stroke-width="3"/></svg>',
    drv: '<svg viewBox="0 0 44 20" fill="none" stroke="#151b2b" stroke-width="2.400" stroke-linecap="round" stroke-linejoin="round"><path d="M3 10l4-5 5 10 5-10 5 10 5-10 4 5h3"/><path d="M41 10l-9-5v10z" fill="#151b2b" stroke="none"/></svg>',
    pass: '<svg viewBox="0 0 44 20" fill="none" stroke="#151b2b" stroke-width="2.4" stroke-linecap="round"><path d="M3 10h30" stroke-dasharray="5 5"/><path d="M41 10l-9-5v10z" fill="#151b2b" stroke="none"/></svg>',
    ho: '<svg viewBox="0 0 44 20" fill="none" stroke="#151b2b" stroke-width="2.4" stroke-linecap="round"><path d="M3 10h14"/><path d="M20 4v12M25 4v12"/><circle cx="35" cy="10" r="4.5" fill="#f4581c" stroke="none"/></svg>' };
  function svg(str) { var d = document.createElement('span'); d.innerHTML = str; return d.firstChild; }
  function backBtn(fn) { return h('button.back', { onclick: function () { navBack = Date.now(); fn(); }, 'aria-label': 'Back' }, svg(ICON.back)); }
  var navBack = 0; // the screen that Back leads to slides in from the left
  function hudGame(hud, title, backFn, sub) {
    var inGame = G && G.teams && G.phase !== 'auction', at = V === 'watch' && ui.rep ? ui.rep.pos : G ? G.pos : 0; // while a trip plays, the scoreboard is about that trip, not the next one
    add(hud, backBtn(backFn || function () { leave(); }), h('.ttl', title || '', sub ? h('small', { text: sub }) : inGame ? h('small', { text: situation(at) }) : null));
    if (inGame) { var dots = []; if (G.total <= 24) for (var di = 0; di < G.total; di++) dots.push(h('i' + (di < at ? '.d' : di === at ? '.n' : '')));
      add(hud, h('.sbw', { role: 'img', 'aria-label': 'Score: you ' + G.score[ME] + ', ' + who(1 - ME) + ' ' + G.score[1 - ME] + '. ' + situation() }, h('.sb', h('span.t', 'You'), h('b.me', { text: G.score[ME], 'data-l': 'You' }), h('b.op', { text: G.score[1 - ME], 'data-l': who(1 - ME) }), h('span.t.op', who(1 - ME))), dots.length ? h('.dots', dots) : null)); }
  }
  function leave() { var lrn = G && G.mode === 'learn' && ui.learnBack !== 'home'; /* a lesson started from Home goes back Home */ if (G && G.mode === 'cpu' && G.phase !== 'final') saveCpu(); if (net.ref) netClose(); G = null; go(lrn ? 'learn' : 'home'); }
  function dk(ic, label, fn, small, dot) { return h('button.dk', { onclick: function () { buzz(); fn(); } }, svg(ICON[ic]), label, small ? h('small', { text: small }) : null, dot ? h('span.dot', { text: dot }) : null); }
  function fitBoard(stage) { // the biggest court that fits the stage
    var w = stage.clientWidth || 360, hg = (stage.clientHeight || 320) - (parseFloat(getComputedStyle(stage).paddingTop) || 0) - (parseFloat(getComputedStyle(stage).paddingBottom) || 0), depth = Math.max(27, Math.min(92, hg / (w / 53) - 2.5));
    if (hg > 60 && hg / (w / 53) - 2.5 < 27) w = Math.floor(hg / 29.5 * 53); // a short, wide stage (a phone held sideways): narrow the court so all of it shows
    // the gym's name painted across the far half is left off when a chip on the stage, the tray or the stage's edge would cut into it
    var s = w / 53, sr = stage.getBoundingClientRect(), top = sr.top + (parseFloat(getComputedStyle(stage).paddingTop) || 0), y0 = top + s * 1.4 + 57.6 * s, y1 = top + s * 1.4 + 64.4 * s, dock = stage.parentNode && stage.parentNode.querySelector('.dock'), dr = dock && dock.getBoundingClientRect(), noName = y1 > sr.bottom || (dr && dr.left < sr.right - 1 && y1 > dr.top);
    Array.prototype.forEach.call(stage.querySelectorAll('.bl > *'), function (el) { var r = el.getBoundingClientRect(); if (r.height && r.top < y1 && r.bottom > y0) noName = true; });
    return { w: w, depth: depth, noName: noName };
  }
  function haptic(kind) { // iPhones ignore navigator.vibrate; inside the native app the Capacitor Haptics plugin does it
    try { var hp = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.Haptics; if (hp) { if (kind === 'tap') hp.impact({ style: 'LIGHT' }); else if (kind === 'make') hp.notification({ type: 'SUCCESS' }); else hp.impact({ style: 'HEAVY' }); return; }
      if (navigator.vibrate) navigator.vibrate(kind === 'tap' ? 8 : kind === 'make' ? [12, 40, 22] : 30); } catch (e) { /* no haptics */ } }
  function buzz() { sfx('tap'); haptic('tap'); }

  // ---------- player bits ----------
  function ratingCls(v) { return v >= 88 ? '.hi' : v <= 62 ? '.lo' : ''; }
  var SHORT = { ins: 'INS', sht: 'SHT', hdl: 'HDL', vis: 'VIS', per: 'PER', rmd: 'RIM', rbd: 'REB', spd: 'SPD', pwr: 'STR' };
  function miniGrid(p) { // the shape of a player at a glance: nine bars, best in green, weak spots in red
    return h('div', h('.spark', BB.CARD.map(function (c) { var v = p.c[c[0]]; return h('i' + ratingCls(v), { style: 'height:' + Math.round(16 + Math.max(0, v - 45) / 54 * 84) + '%' }); })), h('.sparkl', BB.CARD.map(function (c) { return h('span', { text: SHORT[c[0]] }); })));
  }
  function strengths(p, n) { return BB.CARD.map(function (c) { return [c[1], p.c[c[0]]]; }).sort(function (a, b) { return b[1] - a[1]; }).slice(0, n || 2).map(function (x) { return x[0] + ' ' + x[1]; }).join(' · '); }
  function traitTags(p) { return p.traits.map(function (t) { return h('span.tag', { text: BB.TRAIT[t].name }); }); }
  function playerLine(p, o) {
    o = o || {};
    return h('.pl', { onclick: o.onclick || function () { playerSheet(p); } }, o.lead || null,
      h('.grow', { style: 'flex:1;min-width:0' }, h('.nm', { text: p.name }), h('.meta', { text: p.pos + ' · ' + C.ftin(p.r.hgt) + ' · ' + (o.meta || strengths(p)) }), p.traits.length ? h('div', traitTags(p)) : null, o.mini ? miniGrid(p) : null),
      o.tail || h('.ov' + (p.r.ovr >= 90 ? '.top' : ''), { text: p.r.ovr }));
  }
  function playerSheet(p) {
    sheet(h('.row', h('.grow', h('h2', { text: p.name }), h('.muted.small', { text: p.pos + ' · ' + C.ftin(p.r.hgt) + ' · ' + p.team, style: 'margin-top:3px' })), h('.big', { text: p.r.ovr, style: 'font-size:46px' })),
      p.traits.length ? h('div', { style: 'margin-top:12px' }, p.traits.map(function (t) { return h('.box', { style: 'padding:10px 12px' }, h('span.tag', { text: BB.TRAIT[t].name, style: 'margin:0 0 4px' }), h('.small', { text: BB.TRAIT[t].note })); })) : null,
      h('.bars', BB.CARD.map(function (c) { var v = p.c[c[0]]; return [h('.lab', { text: c[1] }), h('.t', h('i' + ratingCls(v), { style: 'width:' + Math.max(4, (v - 40) / 59 * 100) + '%' })), h('.v', { text: v })]; })),
      p.c.rd ? h('p.muted.small', { style: 'margin:8px 0 0', text: 'Vision splits into IQ ' + p.c.rd.iq + ' (judging the look), seeing the floor ' + p.c.rd.see + ' and passing ' + p.c.rd.pas + '.' }) : null,
      h('div', { style: 'margin-top:18px' }, btn('Close', function () { closeSheet(); })));
  }

  // ---------- home ----------
  var VIEWS = {};
  VIEWS.home = function (sc) {
    var going = cpuGames(), saved = going[0] || null, turns = ls('sl2.turns', []), cv = h('canvas'), ld = tut.done(), nDone = BB.LESSONS.filter(function (L) { return ld[L.id]; }).length, total = BB.LESSONS.length;
    var fresh = !nDone && !history().length && !going.length && !turns.length;
    sc.classList.add('scene');
    var yourMove = turns.filter(function (t) { return (ui.peek || {})[t.code] && ui.peek[t.code].go; }).length; if (turns.length) peek();
    var resume = !!saved, nGoing = going.length + turns.length, since = ui.intro ? Date.now() - ui.intro : 0, title = h('.title' + (since < 1300 ? '.intro' : ''), { style: '--el:' + (-since) + 'ms' }, h('.brand', h('h1.wm', { text: 'Sideline' }), h('.stripe'), h('p.tagline', { text: 'Draw the play. Beat the defense.' })), h('.court', cv));
    if (!ui.intro) ui.intro = Date.now(); // the wordmark is painted on once per launch; a redraw while it paints (the font arriving) carries on where it was
    function tile(ic, name, small, fn, extra) { return h('button.dk', { onclick: function () { buzz(); fn(); } }, svg(ICON[ic]), name, h('small', { text: small }), extra || null); }
    add(sc, title,
      h('.dock.home',
        resume ? h('.resume', h('span.lab', { text: going.length > 1 ? 'Latest of ' + going.length : 'Your game' }), saved.teams ? h('.mini', { role: 'img', 'aria-label': 'You ' + saved.score[0] + ', CPU ' + saved.score[1] }, h('i', { text: 'You' }), h('b.me', { text: saved.score[0] }), h('b', { text: saved.score[1] }), h('i', { text: 'CPU' })) : null, h('span.lab', { text: saved.teams ? 'Possession ' + Math.min(saved.n, Math.floor(saved.pos / 2) + 1) + ' of ' + saved.n : 'Auction' })) : null,
        resume ? btn('Continue', function () { resumeCpu(saved.gid); }, '.go') : fresh ? btn('Start here', function () { tut.start(BB.LESSONS[0].id); }, '.go') : btn('Play', quick, '.go'),
        resume ? null : h('.sub', { text: fresh ? 'Lesson 1: ' + BB.LESSONS[0].name : 'A game against the computer' }),
        h('.menu', tile('board', 'Learn', nDone >= total ? 'All ' + total + ' done' : nDone + ' of ' + total + ' lessons', function () { go('learn'); }, h('span.pbar', h('i', { style: 'width:' + Math.round(nDone / total * 100) + '%' }))),
          tile('hoop', 'Quick game', 'vs computer', quick),
          tile('people', 'Friend', yourMove ? 'Your move' : turns.length ? turns.length + ' game' + (turns.length === 1 ? '' : 's') : 'Turn-based', function () { go('friend'); }, yourMove ? h('span.dot', { text: yourMove }) : null)),
        h('.icons', btn(nGoing ? 'Games · ' + nGoing : 'Games', function () { go('games'); }, '.plain.sm'), btn('How it works', howSheet, '.plain.sm'), btn('Players', poolSheet, '.plain.sm'), btn(ls('sideline.sound', true) ? 'Sound on' : 'Sound off', function () { lsSet('sideline.sound', !ls('sideline.sound', true)); render(); }, '.plain.sm'))));
    var wm = title.querySelector('.wm'), fitWm = function () { if (!wm.isConnected) return; wm.style.fontSize = ''; var fs = parseFloat(getComputedStyle(wm).fontSize), probe = h('span', { text: 'Sideline', style: 'font:inherit;font-stretch:inherit;text-transform:uppercase;white-space:nowrap;position:absolute;visibility:hidden' }); wm.appendChild(probe); var tw = probe.offsetWidth; probe.remove(); var room = wm.clientWidth - 28; if (tw > room) wm.style.fontSize = Math.floor(fs * room / tw) + 'px'; }; fitWm(); if (document.fonts && document.fonts.ready) document.fonts.ready.then(fitWm);
    setTimeout(function () { var box = title.querySelector('.court'), w = box.clientWidth || 360, depth = Math.max(30, Math.min(92, (box.clientHeight || 400) / (w / 53) - 2.5)); var L = ['hpnr', 'pin', 'back', 'dho'].map(function (id) { return C.PLAYS.filter(function (p) { return p.id === id; })[0]; });
      B.inkOn(cv, L[0], w, { depth: depth, noName: true }, 620, L); }, 30); // the wordmark is already up top, so the floor stays clean under the menu
  };
  function howSheet() {
    function ln(kind, txt) { var cv = h('canvas'); setTimeout(function () { var c = cv.getContext('2d'); cv.width = 120; cv.height = 28; cv.style.width = '60px'; cv.style.height = '14px'; c.scale(2, 2); strokeOn(c, null, kind); }, 0); return h('.row', { style: 'margin:6px 0' }, cv, h('span', { text: txt })); }
    sheet(h('h2', { text: 'How it works' }),
      h('p', { text: 'Each possession you make one call. On offense: pick or draw a play and say who runs it. On defense: set the matchups, pick a scheme, and choose one man to take away if you want.' }),
      h('p', { text: 'Then both calls play out on the board. You watch, you learn what they do, you adjust.' }),
      h('.sec', h('h3', { text: 'Reading the board' }), ln('cut', 'Solid line: a player cuts.'), ln('pass', 'Dashed line: a pass.'), ln('drv', 'Zigzag: he dribbles.'), ln('scr', 'Flat end: he sets a screen.')),
      h('.sec', h('h3', { text: 'Defenses' }), C.SCHEMES.map(function (s) { return h('p', h('b', { text: s.name + '. ' }), s.note); })),
      h('.sec', h('h3', { text: 'Privacy' }), h('p', 'No accounts, no ads, no tracking. Your games stay on this phone; a game with a friend is kept on the game server under its code. ', h('a', { href: HOME_URL + 'privacy.html', target: '_blank', rel: 'noopener', text: 'Privacy policy' }))),
      h('.row', { style: 'margin-top:14px' }, btn('Lessons', function () { closeSheet(true); go('learn'); }), btn('Got it', function () { closeSheet(); })));
  }
  function strokeOn(c, pts, kind) { // small sample of each notation mark
    c.strokeStyle = '#151b2b'; c.fillStyle = '#151b2b'; c.lineWidth = 1.8; c.lineCap = 'round'; c.beginPath();
    if (kind === 'pass') c.setLineDash([5, 4]);
    if (kind === 'drv') { c.moveTo(4, 7); for (var x = 4; x <= 46; x += 2) c.lineTo(x, 7 + Math.sin(x / 2.4) * 3); c.lineTo(52, 7); } else { c.moveTo(4, 7); c.lineTo(52, 7); }
    c.stroke(); c.setLineDash([]);
    if (kind === 'scr') { c.lineWidth = 2.4; c.beginPath(); c.moveTo(53, 1.5); c.lineTo(53, 12.5); c.stroke(); } else { c.beginPath(); c.moveTo(57, 7); c.lineTo(49, 3); c.lineTo(49, 11); c.closePath(); c.fill(); }
  }
  function poolSheet() {
    var by = BB.players.slice().sort(function (a, b) { return b.r.ovr - a.r.ovr; });
    sheet(h('h2', { text: 'The player pool' }), h('p.muted.small', { text: BB.players.length + ' players. Nine ratings and up to two traits each. Tap one for his card.' }),
      h('div', by.map(function (p) { return playerLine(p); })), h('div', { style: 'margin-top:14px' }, btn('Close', function () { closeSheet(); })));
  }

  // ---------- lessons: a list, and a practice game for the coach's notes to point at ----------
  function setupPrefs() { if (!ui.setup) { var sv = ls('sl2.setup', null); ui.setup = sv && [0, 1, 2].indexOf(sv.lvl) >= 0 && [5, 7, 10].indexOf(sv.n) >= 0 && /^(auction|deal|real)$/.test(sv.teams) ? sv : { lvl: 1, n: 7, teams: 'deal' }; } return ui.setup; } // a first game starts with dealt teams: the auction is one tap away // the last game's settings, kept on this phone
  function quick() { setupPrefs(); go('setup'); }
  function nextLesson() { var d = tut.done(); return BB.LESSONS.filter(function (L) { return !d[L.id]; })[0] || null; }
  VIEWS.learn = function (sc, hud) {
    var d = tut.done(), nx = nextLesson(), n = BB.LESSONS.filter(function (L) { return d[L.id]; }).length, groups = [];
    BB.LESSONS.forEach(function (L) { if (groups.indexOf(L.group) < 0) groups.push(L.group); });
    add(hud, backBtn(function () { go('home'); }), h('.ttl', { text: 'Learn' }, h('small', { text: n >= BB.LESSONS.length ? 'Every lesson done. Run any of them again.' : n + ' of ' + BB.LESSONS.length + ' done · a minute or two each' })));
    add(sc, h('p', { text: 'Each lesson walks you through the real screens in a practice game. Nothing you do in one counts.', style: 'margin-top:4px' }));
    groups.forEach(function (gname) {
      add(sc, h('.sec', h('h3', { text: gname }), h('.glist', BB.LESSONS.filter(function (L) { return L.group === gname; }).map(function (L) {
        var k = BB.LESSONS.indexOf(L) + 1, ok = !!d[L.id], up = nx === L;
        return gameRow({ lead: h('span.mag' + (ok ? '.ok' : ''), { text: ok ? '✓' : k, 'aria-hidden': 'true' }), title: L.name, sub: L.note, tag: up ? 'Next up' : null, hot: up,
          open: function () { tut.start(L.id); }, label: 'Lesson ' + k + ': ' + L.name + '. ' + L.note + (ok ? ' Done.' : '') });
      }))));
    });
    foot(btn(nx ? 'Start lesson ' + (BB.LESSONS.indexOf(nx) + 1) : 'Play a game', function () { if (nx) tut.start(nx.id); else quick(); }, '.go'));
  };
  // a practice game: dealt teams, three trips each, never saved or counted. kind: off, def, auc, or a screen to open
  function practice(kind) {
    if (net.ref) netClose(); ui.learnBack = V === 'home' ? 'home' : 'learn'; ME = 0; ui.perms = {}; ui.pid = null; ui.call = null; ui.bids = {}; ui.shot = null; ui.swapA = null; ui.err = '';
    if (kind === 'games' || kind === 'friend') { G = null; go(kind); return; }
    var seed = 20261201; G = newGame('learn', 3, 1, seed);
    if (kind === 'auc') { G.auc = C.aucNew(seed); go('auction'); return; }
    G.teams = C.deal(seed); G.phase = 'play'; G.off = kind === 'def' ? 1 : 0; ui.pid = C.PLAYS[0].id; route(); // a playbook play, so a lesson's edit makes a copy and never changes yours
  }

  // ---------- game against the computer ----------
  VIEWS.setup = function (sc, hud) {
    var st = setupPrefs();
    add(hud, backBtn(function () { go('home'); }), h('.ttl', { text: 'New game' }));
    function seg(key, opts) { return h('.seg', opts.map(function (o) { return h('button' + (st[key] === o[0] ? '.on' : ''), { text: o[1], onclick: function () { st[key] = o[0]; render(); } }); })); }
    add(sc, h('.sec', h('h3', { text: 'The other coach' }), seg('lvl', [[0, 'Easy'], [1, 'Normal'], [2, 'Hard']]),
      h('p.muted.small', { text: st.lvl === 0 ? 'Calls plays at random and always plays you straight up.' : st.lvl === 1 ? 'Sets real matchups and changes its defense to fit your team.' : 'Hunts its best mismatch, remembers what you run, and takes your hot hand away.' })),
      h('.sec', h('h3', { text: 'Possessions each' }), seg('n', [[5, '5'], [7, '7'], [10, '10']]), h('p.muted.small', { text: st.n === 5 ? 'About 5 minutes.' : st.n === 7 ? 'About 8 minutes.' : 'About 12 minutes.' })),
      h('.sec', h('h3', { text: 'Your team' }), seg('teams', [['auction', 'Auction'], ['deal', 'Deal'], ['real', 'NBA teams']]),
        h('p.muted.small', { text: st.teams === 'auction' ? '$20 each, three rounds of secret bids: four guards, four forwards, two big men. You leave each round with half of them.' : st.teams === 'deal' ? 'Two matched teams, position by position: two guards, two forwards and a big man each.' : 'Pick a real team. Each plays its two best guards, two best forwards and best big man.' }),
        st.teams === 'real' ? realPick(st) : null));
    if (cpuGames().length >= MAXCPU) add(sc, h('p.banner', { text: 'You have ' + MAXCPU + ' games going. Starting this one ends your oldest and moves it to your finished games.' }));
    foot(btn(st.teams === 'auction' ? 'Open the auction' : st.teams === 'deal' ? 'Deal the teams' : 'Tip off', function () { startCpu(); }, '.go'));
  };
  function realPick(st) { // two team lists: yours, and the computer's (or a random one)
    var T = C.realTeams(); if (!T.some(function (t) { return t.code === st.mine; })) st.mine = T[0].code;
    if (st.theirs !== 'rand' && (!T.some(function (t) { return t.code === st.theirs; }) || st.theirs === st.mine)) st.theirs = 'rand';
    function pick(key, label, extra) {
      var sel = h('select.pick', { 'aria-label': label, onchange: function () { st[key] = sel.value; render(); } }, (extra ? [h('option', { value: 'rand', text: 'Any team, at random' })] : []).concat(T.filter(function (t) { return key === 'mine' || t.code !== st.mine; }).map(function (t) { return h('option', { value: t.code, text: t.name + ' · ' + t.ovr }); })));
      sel.value = st[key]; return h('.pickrow', h('.lab', { text: label }), sel);
    }
    var mine = T.filter(function (t) { return t.code === st.mine; })[0];
    return h('div', pick('mine', 'You coach'), h('p.small.rfive', { text: mine.ids.map(function (id) { return C.P(id).tag; }).join(' · ') }), pick('theirs', 'The computer coaches', true));
  }
  function newGame(mode, n, lvl, seed) { var now = Date.now(); return { mode: mode, gid: (mode === 'cpu' ? 'c' : mode === 'learn' ? 'l' : 'f') + now.toString(36) + (seed % 1296).toString(36), at: now, n: n, lvl: lvl, seed: seed, phase: 'auction', auc: null, teams: null, off: seed % 2, pos: 0, total: n * 2, score: [0, 0], hist: [], hot: {}, calls: [[], []] }; }
  function startCpu() {
    var st = setupPrefs(), seed = Math.floor(Math.random() * 1e9) + 1; lsSet('sl2.setup', st); ME = 0; G = newGame('cpu', st.n, st.lvl, seed); G.deal = st.teams === 'deal'; ui.perms = {}; ui.pid = null; ui.call = null; ui.bids = {}; ui.shot = null;
    if (st.teams === 'deal') { G.teams = C.deal(seed); G.phase = 'play'; saveCpu(); go('teams'); }
    else if (st.teams === 'real') { var T = C.realTeams().filter(function (t) { return t.code !== st.mine; }), th = st.theirs !== 'rand' ? st.theirs : T[seed % T.length].code; G.real = [st.mine, th]; G.teams = [C.starters(st.mine), C.starters(th)]; G.phase = 'play'; saveCpu(); go('teams'); }
    else { G.auc = C.aucNew(seed); saveCpu(); go('auction'); }
  }

  // ---------- your games: computer games still going (several at once) and the history of finished ones, all on this phone ----------
  var MAXCPU = 10, MAXLOG = 60, MAXTURNS = 20;
  function cpuGames() {
    var L = ls('sl2.games', []); if (!Array.isArray(L)) L = []; // (saves from older versions were upgraded by store.js at launch)
    return L.filter(function (g) { return g && g.gid && g.phase; }).sort(function (a, b) { return (b.up || b.at || 0) - (a.up || a.at || 0); });
  }
  function saveCpu() {
    if (!G || G.mode !== 'cpu') return; G.up = Date.now(); if (!G.gid) { G.gid = 'c' + G.up.toString(36); G.at = G.up; }
    var L = cpuGames().filter(function (g) { return g.gid !== G.gid; });
    if (G.phase === 'final') logGame(G, 0); else L.unshift(G); // (logGame keeps only the summary, never the replay)
    while (L.length > MAXCPU) logGame(endIt(L.pop()), 0); // too many going at once: the oldest is ended and kept in the history, never lost
    ST.stamp(G, BB); // the names behind the player ids, so a later version with a different player list can still open it
    if (lsSet('sl2.games', L)) return;
    // storage full: unwatched replays of the other games go first (they open at the call instead), then old box scores
    L.forEach(function (g) { if (g !== G) delete g.unseen; }); if (lsSet('sl2.games', L)) return;
    lsSet('sl2.log', history().slice(0, 20)); lsSet('sl2.games', L);
  }
  function endIt(g) { g.phase = 'final'; g.ended = g.ended || { by: 0 }; return g; }
  function dropCpu(gid) { lsSet('sl2.games', cpuGames().filter(function (g) { return g.gid !== gid; })); }
  function resumeCpu(gid) { var L = cpuGames(), s = L.filter(function (g) { return !gid || g.gid === gid; })[0]; if (!s) return; G = s; G.mode = 'cpu'; ME = 0; ui.perms = {}; ui.pid = null; ui.call = null; ui.bids = {}; ui.shot = null; if (G.unseen && G.unseen.res && G.unseen.res.frames) { watch(G.unseen, afterWatch); return; } delete G.unseen; route(); }
  function history() { var L = ls('sl2.log', []); return Array.isArray(L) ? L : []; }
  // a finished game, kept small: the score, each trip, the scorers and both fives
  function logGame(g, me, code) {
    code = code || net.code; var id = g.gid || ('f-' + code + '-' + g.seed), a = g.score[me], b = g.score[1 - me], opp = g.mode === 'friend' ? 'Friend' : 'CPU';
    function scorers(t) { var pts = [0, 0, 0, 0, 0]; g.hist.forEach(function (x) { if (x.off === t && x.whoSlot >= 0) pts[x.whoSlot] += x.pts; }); return g.teams ? g.teams[t].map(function (pid, i) { return [tag(pid), pts[i]]; }).filter(function (x) { return x[1] > 0; }).sort(function (x, y) { return y[1] - x[1]; }) : []; }
    var rec = { id: id, mode: g.mode, opp: opp, code: g.mode === 'friend' ? code : null, lvl: g.lvl, n: g.n, deal: !!g.deal, real: g.real ? g.real.slice() : null, at: g.at || null, end: Date.now(), score: [a, b],
      res: g.ended ? 'ended' : a > b ? 'win' : a < b ? 'loss' : 'tie', endedBy: g.ended ? (g.ended.by === me ? 'you' : 'them') : null, trips: g.hist.map(function (x) { return [x.off === me ? 1 : 0, x.pts]; }),
      sc: [scorers(me), scorers(1 - me)], bx: g.teams && g.hist.some(function (x) { return x.bx; }) ? [boxRows(g, me), boxRows(g, 1 - me)] : null, five: g.teams ? [g.teams[me].map(tag), g.teams[1 - me].map(tag)] : null };
    var L = history().filter(function (r) { return r.id !== id; }); L.unshift(rec); lsSet('sl2.log', L.slice(0, MAXLOG));
  }
  function route() { // where a game in this state belongs
    if (!G) { go('home'); return; }
    if (G.phase === 'auction') go('auction'); else if (G.phase === 'final') go('final'); else go(G.off === ME ? 'off' : 'def');
  }

  // ---------- the auction ----------
  VIEWS.auction = function (sc, hud) {
    var A = G.auc, open = 5 - A.own[ME].length, bids = ui.bids, sum = 0, n = 0, id; for (id in bids) if (bids[id]) { sum += bids[id]; n++; }
    var rn = Math.min(A.round, C.ROUNDS), quota = C.aucQuota(A); hudGame(hud, 'Round ' + rn + ' of ' + C.ROUNDS + ': ' + C.RNAME[rn - 1], function () { leave(); });
    if (G.mode === 'friend' && net.pend[ME]) { add(sc, waitBox('Your bids are in.', 'When the other coach locks in, the bids are opened.')); return; }
    add(sc, h('.row', { style: 'margin-top:4px' }, h('.grow', h('.cash', { text: '$' + (A.cash[ME] - sum) }), h('.lab', { text: 'left to bid' })), h('div', { style: 'text-align:right' }, h('div', { text: 'You take ' + quota + ' of these ' + quota * 2, style: 'font-weight:700;font-size:16px' }), h('.lab', { text: who(1 - ME) + ' has $' + A.cash[1 - ME] }))));
    add(sc, h('.note', h('b', { text: 'Secret bids' }), 'High bid takes him and pays. Ties go to whoever has more money left. ' + (rn < C.ROUNDS ? 'Still to come: ' + C.RNAME.slice(rn).join(', ').toLowerCase() + '.' : 'Last round: spend it all.')));
    if (A.own[ME].length) add(sc, h('.sec', h('h3', { text: 'Yours so far' }), h('div', A.own[ME].map(function (pid) { return h('span.tag.ink', { text: tag(pid) }); }))));
    add(sc, h('.sec', h('h3', { text: 'On the block' }), h('div', C.aucOpen(A).map(function (pid) {
      var p = C.P(pid), b = bids[pid] || 0;
      function set(v) { v = Math.max(0, v); var t = {}; for (var q in bids) t[q] = bids[q]; t[pid] = v; if (!v) delete t[pid]; var err = C.aucCheck(A, ME, t); if (err && v > b) { ui.err = err; render(); return; } ui.err = ''; ui.bids = t; render(); }
      return h('.box.lot', playerLine(p, { tail: h('.bid', h('button', { text: '−', 'aria-label': 'Lower bid on ' + p.name, onclick: function (e) { e.stopPropagation(); set(b - 1); } }), h('b' + (b ? '' : '.zero'), { text: '$' + b, 'aria-label': 'Bid $' + b }), h('button', { text: '+', 'aria-label': 'Raise bid on ' + p.name, onclick: function (e) { e.stopPropagation(); set(b + 1); } })) }), miniGrid(p));
    }))));
    if (ui.err) add(sc, h('.banner', { text: ui.err }));
    foot(btn(n ? 'Lock in $' + sum : 'Bid nothing this round', function () { if (n) lockBids(); else confirmSheet('Bid nothing this round?', 'You keep all $' + A.cash[ME] + ' for the rounds still to come. The other coach can take these players cheap.', 'Bid nothing', function () { lockBids(); }, 'Go back'); }, '.go'));
  };
  function lockBids() {
    var b = ui.bids; ui.bids = {}; ui.err = '';
    if (G.mode === 'friend') { netAct(function (d) { return docBids(d, ME, b); }); return; }
    var rand = C.rng(G.seed + G.auc.round * 31), cpu = C.aiBids(G.auc, 1, G.lvl, rand);
    C.aucResolve(G.auc, [b, cpu]); if (G.auc.done) { G.teams = [C.lineup(G.auc.own[0]), C.lineup(G.auc.own[1])]; G.phase = 'play'; }
    saveCpu(); go('reveal');
  }
  VIEWS.reveal = function (sc, hud) {
    var A = G.auc, res = A.last || [];
    hudGame(hud, 'Bids opened');
    add(sc, h('h2', { text: C.RNAME[A.round - 2] + ': sold', style: 'margin-top:6px' }), h('p.muted.small', { text: 'You have $' + A.cash[ME] + ' left. ' + who(1 - ME) + ' has $' + A.cash[1 - ME] + '.' }));
    add(sc, h('.box', res.length ? res.map(function (r, i) {
      var p = C.P(r.id), mine = r.to === ME;
      return h('.pl.flipin', { style: 'animation-delay:' + (0.1 + i * 0.16) + 's', onclick: function () { playerSheet(p); } }, h('.grow', { style: 'flex:1' }, h('.nm', { text: p.name }),
        h('.meta', { text: 'You $' + r.b[ME] + ' · ' + who(1 - ME) + ' $' + r.b[1 - ME] + ' · paid $' + r.price + (r.tie ? ' · tie: more money left' : r.forced ? ' · other coach was full' : '') })), h('span.tag' + (mine ? '' : '.bad'), { text: mine ? 'yours' : 'theirs' }));
    }) : h('p.muted', { text: 'No bids from either coach.' })));

    if (G.mode === 'friend') markSeen('auc', A.round);
    foot(btn(A.done ? 'See the teams' : 'Next: ' + C.RNAME[A.round - 1], function () { go(A.done ? 'teams' : 'auction'); }, '.go'));
  };
  VIEWS.teams = function (sc, hud) {
    hudGame(hud, 'The teams');
    [ME, 1 - ME].forEach(function (t) {
      add(sc, h('.sec', h('h2', h('span.under' + (t === ME ? '' : '.red'), { text: G.real ? C.TEAMNAME[G.real[t]] : t === ME ? 'Your five' : (G.mode === 'friend' ? 'Their five' : 'The computer\'s five') })),
        h('.box', G.teams[t].map(function (pid, i) { var el = playerLine(C.P(pid), { mini: true, lead: h('span.mag' + (t === ME ? '' : '.red'), { text: i + 1 }) }); el.classList.add('flipin'); el.style.animationDelay = (120 + (t === ME ? 0 : 420) + i * 70) + 'ms'; return el; }))));
    });
    add(sc, h('p.muted.small', { text: 'Numbers 1 to 5 run from your smallest player to your biggest. ' + who(G.off) + (G.off === ME ? ' have' : ' has') + ' the ball first.', style: 'margin-top:12px' }));
    if (G.mode === 'friend') markSeen('teams', 1);
    foot(btn('Tip off', function () { ui.tip = Date.now(); route2(); }, '.go'));
  };
  function route2() { if (G.mode === 'friend') onDoc(net.doc, true); else route(); }

  // ---------- offense: the play, who is where, and what to fall back on ----------
  function myPlays() { return ls('sl2.plays', []); }
  function savePlays(L) { var tmp = L.filter(function (p) { return p.tmp; }); lsSet('sl2.plays', L.filter(function (p) { return !p.tmp; }).slice(-12).concat(tmp)); } // a lesson's practice plays never push out one of yours
  function dropTmpPlays() { var L = myPlays(); if (L.some(function (p) { return p.tmp; })) lsSet('sl2.plays', L.filter(function (p) { return !p.tmp; })); }
  function allPlays() { return myPlays().concat(C.PLAYS); }
  function findPlay(pid) { return allPlays().filter(function (p) { return p.id === pid; })[0] || C.PLAYS[0]; }
  function permFor(p) { if (!ui.perms[p.id]) ui.perms[p.id] = C.ROLES[p.id] ? C.fitPerm(p.id, G.teams[ME]) : [0, 1, 2, 3, 4]; return ui.perms[p.id]; }
  function fbGet() { var f = ls('sl2.fb', { style: 'motion' }); if (!f || !f.style) f = { style: 'motion' }; return f; }
  function fbFocus(f) { // the go-to man: the coach's pick, or the best fit for that style
    if (f.style === 'motion') return null; if (f.focus != null && f.focus >= 0 && f.focus < 5) return f.focus;
    var a = C.aiFallback(G.teams[ME]), ids = G.teams[ME], best = 0, k; if (a.style === f.style && a.focus != null) return a.focus;
    for (k = 1; k < 5; k++) { var p = C.P(ids[k]).c, q = C.P(ids[best]).c; if ((f.style === 'post' ? p.ins + p.pwr : p.hdl + p.ins) > (f.style === 'post' ? q.ins + q.pwr : q.hdl + q.ins)) best = k; } return best;
  }
  function situation(pos) {
    if (pos == null) pos = G.pos; var mine = Math.floor(pos / 2) + 1, ot = pos >= G.n * 2;
    return (G.mode === 'learn' ? 'Practice · ' : '') + (ot ? 'Overtime' : 'Possession ' + Math.min(mine, G.n) + ' of ' + G.n + (G.n * 2 - pos <= 2 ? ' · last one' : ''));
  }
  function lastLine() {
    var hst = G.hist[G.hist.length - 1]; if (!hst) return null;
    return h('p.small.muted', { style: 'margin-top:6px', text: 'Last: ' + who(hst.off) + (hst.pts ? ' scored ' + hst.pts : ' came up empty') + (hst.off !== ME ? ' with ' + (hst.name || 'a play') + '.' : ' against ' + (hst.dtxt || 'their defense') + '.') });
  }
  function playCard(p, onPick, w) {
    var n = 0; G.hist.filter(function (x) { return x.off === ME; }).slice(-3).forEach(function (x) { if (x.pid === p.id) n++; });
    var c2 = h('canvas'), el = h('.pc' + (p.id === ui.pid ? '.on' : ''), { onclick: function () { buzz(); onPick(p); } }, c2, h('b', { text: p.name }), n ? h('.seen', { text: n > 1 ? 'Known' : 'Seen' }) : null);
    setTimeout(function () { B.diagram(c2, B.compile(p, true), w || 88, { small: true, depth: 33 }); }, 0); return el;
  }
  VIEWS.off = function (sc, hud) {
    var mine = myPlays(), plays = allPlays(); if (!ui.pid || !plays.some(function (p) { return p.id === ui.pid; })) ui.pid = plays[0].id;
    var base = findPlay(ui.pid), perm = permFor(base), ids = G.teams[ME], names = perm.map(function (s) { return tag(ids[s]); }), roles = C.ROLES[base.id] || [];
    hudGame(hud, 'Your ball');
    if (G.mode === 'friend' && net.pend[ME]) { add(sc, waitBox('Your play is in.', 'When the other coach sets a defense, it plays out. Come back any time to watch.')); return; }
    sc.classList.add('scene');
    var theirLast = G.calls && G.calls[1 - ME] && G.calls[1 - ME].length ? G.calls[1 - ME][G.calls[1 - ME].length - 1] : null;
    var cv = h('canvas', { role: 'img', 'aria-label': 'The court: ' + base.name + '. ' + names.map(function (n, k) { return n + ' at spot ' + (k + 1); }).join(', ') + '. Tap two players to swap them.' }), stage = h('.stage', cv, h('.tl', h('span.pill.dark', { text: base.name })),
      h('.bl', { style: 'pointer-events:auto' }, theirLast ? h('span.pill.soft', { text: 'Their last defense: ' + C.callText(theirLast, ids) }) : null));
    var shown2 = B.compile(base, true), hi = {}; if (ui.swapA != null) hi[ui.swapA] = '#ffd23f';
    var hand = h('.hand', h('.pc.new', { onclick: function () { openDraw(null); } }, svg(ICON.pencil), h('b', { text: 'Draw' })), mine.slice().reverse().concat(C.PLAYS).map(function (p) { return playCard(p, function (q) { ui.pid = q.id; ui.swapA = null; ui.keepScroll = hand.scrollLeft; render(); }); }));
    var fb = fbGet(), lead = roles[0] ? tag(ids[perm[roles[0][0]]]) : tag(ids[perm[base.ball || 0]]), ls = C.lateSpot(G), late3 = ls && ls.final && ls.lead >= 3;
    if (ui.shot == null) ui.shot = late3 ? 'must3' : 'best';
    add(sc, stage, h('.dock', hand, h('.seg.shot' + (late3 ? '.late' : ''), { role: 'group', 'aria-label': 'Shot call' }, SHOTS.map(function (o) { return h('button' + (ui.shot === o[0] ? '.on' : ''), { text: o[1], 'aria-pressed': ui.shot === o[0] ? 'true' : 'false', onclick: function () { ui.shot = o[0]; buzz(); ui.keepScroll = hand.scrollLeft; render(); } }); })),
      ui.shot === 'best' ? null : h('p.hint', { text: late3 && ui.shot === 'must3' ? 'Down ' + ls.lead + ', last ball: threes only. They know it is coming, so expect a hand up.' : SHOT_NOTE[ui.shot] }), h('.dkrow', dk('book', 'Plays', playsSheet, plays.length + ' plays'), dk('people', 'Lineup', lineupSheet, lead), dk('swap', 'If it breaks', backupSheet, C.byId(C.STYLES, fb.style).name), dk('flag', 'Leash', function () { leashSheet('sl2.ofree', false); }, LEASH_NAME[ls2free('sl2.ofree')]), dk('pencil', 'Edit', function () { openDraw(base); }, base.mine ? 'Yours' : 'Make a copy')),
      btn('Run it', function () { sfx('whistle'); submitOff(); }, '.go')));
    var fan = arcHand(hand);
    if (ui.keepScroll) { var ks = ui.keepScroll; ui.keepScroll = 0; hand.scrollLeft = ks; fan(); setTimeout(function () { hand.scrollLeft = ks; fan(); }, 0); } else setTimeout(function () { var on = hand.querySelector('.pc.on'); if (on) hand.scrollLeft = Math.max(0, on.offsetLeft - 120); fan(); }, 0);
    setTimeout(function () {
      var f = fitBoard(stage), o = { nums: perm.map(function (s) { return s + 1; }), names: names, hi: hi, depth: f.depth, noName: f.noName }, Vw = B.diagram(cv, shown2, f.w, o); fitText(sc); // the court has its width now, and a sideways phone narrows the tray beside it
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
  function arcHand(hand) {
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
  function GW() { return Math.floor((Math.min(480, window.innerWidth) - 32 - 16) / 3) - 8; }
  function playsSheet() {
    var mine = myPlays(), base = findPlay(ui.pid);
    function pick(p) { ui.pid = p.id; ui.swapA = null; closeSheet(true); render(); }
    sheet(h('h2', { text: 'Plays' }),
      base.mine ? h('.chips', { style: 'margin-top:10px' }, h('span.lab', { text: base.name + ':' }), h('button.chip', { text: 'Rename', onclick: function () { renameSheet(base); } }), h('button.chip', { text: 'Copy', onclick: function () { var c = clone(base); c.id = 'u' + Date.now().toString(36); c.name = base.name + ' 2'; savePlays(myPlays().concat([c])); ui.pid = c.id; playsSheet(); } }), h('button.chip', { text: 'Delete', onclick: function () { deleteSheet(base); } })) : null,
      h('.sec', { style: 'margin-top:14px' }, h('h3', { text: 'My plays' }), h('.grid2', h('.pc.new', { onclick: function () { closeSheet(true); openDraw(null); } }, svg(ICON.pencil), h('b', { text: 'Draw a play' })), mine.slice().reverse().map(function (p) { return playCard(p, pick, GW()); }))),
      C.GROUPS.map(function (g) { return h('.sec', h('h3', { text: g[1] }), h('.grid2', C.PLAYS.filter(function (p) { return C.GROUP[p.id] === g[0]; }).map(function (p) { return playCard(p, pick, GW()); }))); }));
  }
  function lineupSheet() {
    var base = findPlay(ui.pid), perm = permFor(base), ids = G.teams[ME], roles = C.ROLES[base.id] || [], theirLast = G.calls && G.calls[1 - ME] && G.calls[1 - ME].length ? G.calls[1 - ME][G.calls[1 - ME].length - 1] : null;
    sheet(h('h2', { text: 'Who is where' }), h('p.muted.small', { text: base.name + '. Tap a spot to change who plays it. On the board you can also tap two players to swap them.' }),
      h('.tiles', [0, 1, 2, 3, 4].map(function (k) {
        var slot = perm[k], p = C.P(ids[slot]), ro = roles.filter(function (r) { return r[0] === k; })[0], sub = ro ? ro[1] : 'Spot ' + (k + 1), cls = '';
        if (ro) { var dj = theirLast && theirLast.match ? theirLast.match.indexOf(slot) : slot, d = C.P(G.teams[1 - ME][dj < 0 ? slot : dj]), e = C.edge(p, d)[0]; if (e) { sub = e[1] > 0 ? e[0] + ' than ' + d.tag : e[0] === 'smaller' ? 'smaller than ' + d.tag : d.tag + ' has him'; cls = e[1] > 0 ? '.good' : '.bad'; } }
        return h('.tile' + (ro ? '.key' : ''), { onclick: function () { pickSpot(base, k, ro ? ro[1] : 'Spot ' + (k + 1)); } }, h('span.mag.sm', { text: slot + 1 }), h('b', { text: p.tag }), h('small' + cls, { text: sub }));
      })),
      h('.box', ids.map(function (pid, i) { return playerLine(C.P(pid), { lead: h('span.mag', { text: i + 1 }) }); })));
  }
  // the coach's shot call for this trip, and the leash (how tightly the players stick to the call) on both ends
  var SHOTS = [['best', 'Best'], ['try2', 'Try 2'], ['try3', 'Try 3'], ['must2', 'Must 2'], ['must3', 'Must 3']];
  var SHOT_NOTE = { best: 'Best look: they work the clock for the best shot, two or three.', try2: 'Lean toward twos: drives, cuts and the post. An open three still goes up.', try3: 'Lean toward threes. A layup that is there still goes up.', must2: 'Twos only: nobody takes a three.', must3: 'Threes only: nobody takes a two.' };
  var LEASH_NAME = { stick: 'Stick to it', normal: 'Balanced', free: 'Freedom' };
  function ls2free(key) { var v = ls(key, 'normal'); return LEASH_NAME[v] ? v : 'normal'; }
  function leashSheet(key, def) {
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
  function backupSheet() {
    var fb = fbGet(), fo = fbFocus(fb), ids = G.teams[ME];
    sheet(h('h2', { text: 'If the play breaks down' }), h('p.muted.small', { text: 'What your team runs when the play is stopped or ends without a shot. A shot from a drawn play is always a better shot than an improvised one.' }),
      C.STYLES.map(function (s2) { return h('.box.tap' + (fb.style === s2.id ? '.on' : ''), { onclick: function () { lsSet('sl2.fb', { style: s2.id }); backupSheet(); render0(); } }, h('h3', { text: s2.name }), h('p.small.muted', { text: s2.note, style: 'margin:3px 0 0' })); }),
      fo != null ? h('.sec', h('h3', { text: 'Go-to man' }), h('.box', ids.map(function (pid, slot) { return playerLine(C.P(pid), { lead: h('span.mag' + (fo === slot ? '' : '.ghost'), { text: slot + 1 }), onclick: function () { lsSet('sl2.fb', { style: fb.style, focus: slot }); backupSheet(); render0(); } }); }))) : null,
      h('div', { style: 'margin-top:14px' }, btn('Done', function () { closeSheet(true); render(); })));
  }
  function render0() { /* the screen behind a sheet is redrawn when the sheet closes */ }
  function pickSpot(base, k, label) {
    var ids = G.teams[ME], perm = permFor(base);
    sheet(h('h2', { text: label }), h('p.muted.small', { text: 'Who plays this spot in ' + base.name + '?' }),
      h('.box', ids.map(function (pid, slot) { var p = C.P(pid); return playerLine(p, { lead: h('span.mag' + (perm[k] === slot ? '' : '.ghost'), { text: slot + 1 }), onclick: function () { ui.perms[base.id] = C.swapPerm(perm, k, slot); lineupSheet(); } }); })));
  }
  function renameSheet(p) {
    var inp = h('input.txt', { value: p.name, maxlength: 22, style: 'font-size:17px;letter-spacing:0;text-transform:none' });
    sheet(h('h2', { text: 'Rename play' }), h('div', { style: 'margin-top:12px' }, inp), h('div', { style: 'margin-top:12px' }, btn('Save', function () { var L = myPlays(); L.forEach(function (q) { if (q.id === p.id) q.name = inp.value.trim() || q.name; }); savePlays(L); closeSheet(true); render(); }, '.go')));
    setTimeout(function () { inp.focus(); }, 80);
  }
  function deleteSheet(p) {
    sheet(h('h2', { text: 'Delete "' + p.name + '"?' }), h('p.muted', { text: 'This removes it from your saved plays.' }),
      h('.row', { style: 'margin-top:14px' }, btn('Keep it', function () { closeSheet(); }), btn('Delete', function () { savePlays(myPlays().filter(function (q) { return q.id !== p.id; })); ui.pid = null; closeSheet(true); render(); }, '.go')));
  }
  function pickOf(base) { // the play as the engine and the record need it
    var perm = permFor(base), ids = G.teams[ME], play = C.remap(B.compile(base), perm), roles = (C.ROLES[base.id] || []).map(function (ro) { return tag(ids[perm[ro[0]]]); }).join(', '), fb = fbGet(), fo = fbFocus(fb);
    var ls = C.lateSpot(G);
    return { play: play, pid: base.id, kind: C.kindOf(base), name: base.name + (roles ? ' (' + roles + ')' : ''), fb: { style: fb.style, focus: fo, need3: !!(ls && ls.final && ls.lead >= 3 && ui.shot === 'must3'), shot: ui.shot || 'best', free: ls2free('sl2.ofree') } };
  }
  function submitOff() {
    var pick = pickOf(findPlay(ui.pid)), seed = Math.floor(Math.random() * 1e9) + 1;
    if (G.mode === 'friend') { netAct(function (d) { return docPlan(d, ME, { pick: pick }, seed); }); return; }
    var call = C.aiDef(G, 1, G.lvl, C.rng(seed)), rep2 = playOut(G, pick, call, seed); G.unseen = rep2; saveCpu(); watch(rep2, afterWatch);
  }

  // ---------- drawing a play ----------
  // Any play can be opened here. A playbook play opens as your own copy, so the original is never lost.
  function openDraw(play) {
    var mine = myPlays(), p;
    if (!play) p = { id: 'u' + Date.now().toString(36), name: 'My play ' + (mine.length + 1), mine: true, setup: clone(BB.FORM['5 out']), ball: 0, beats: [], fin: 'read' };
    else if (play.mine) p = clone(play);
    else { // make the playbook play editable: its built-in reads become the finish choice
      p = clone(play); p.id = 'u' + Date.now().toString(36); p.mine = true; p.name = play.name + ' (mine)'; p.note = ''; var sh = false;
      p.beats = p.beats.map(function (bt) { return bt.filter(function (a) { if (a.k === 'sh') sh = true; return a.k !== 'sh'; }); }).filter(function (bt) { return bt.some(function (a) { return a.k !== 'opt'; }); }); // its reads stay: you can change them step by step
      p.fin = sh ? 'shoot' : 'read';
      var perm = permFor(play); if (perm.some(function (v, i) { return v !== i; })) { var q = C.remap(p, perm); p.setup = q.setup; p.ball = q.ball; p.beats = q.beats; } // keep the players where the coach had put them
    }
    ui.draw = p; ui.drawWas = JSON.stringify(p); ui.drawStep = 0; ui.swapOn = false; ui.swapA = null; go('draw');
  }
  VIEWS.draw = function (sc, hud) {
    var p = ui.draw, ids = G.teams[ME], names = ids.map(tag), ed = null;
    add(hud, backBtn(function () { if (JSON.stringify(p) === ui.drawWas || !B.clean(p).beats.length) { go('off'); return; } confirmSheet('Leave without saving?', 'The moves you drew on this play are thrown away.', 'Leave', function () { ui.drawWas = JSON.stringify(p); setTimeout(function () { go('off'); }, 0); }, 'Keep drawing'); }), h('.ttl', { text: 'Draw a play' }));
    var nameIn = h('input.txt', { value: p.name, maxlength: 22, style: 'font-size:17px;letter-spacing:0;text-transform:none', oninput: function () { p.name = this.value; } });
    var stepsEl = h('.chips'), wholeEl = h('div'), readsEl = h('div'), toolsEl = h('div'), cv = h('canvas', { role: 'img', 'aria-label': 'Drawing board. Drag from a player to draw his move.' }), wrap = h('.stage.fit', cv), say = h('p', { style: 'min-height:42px;margin:12px 2px 0;font-weight:600' }), ctxEl = h('div', { style: 'min-height:40px' }), finEl = h('div'), msgEl = h('.banner', { style: 'min-height:18px;margin:6px 2px 0' });
    var TOOLS = [['cut', 'Cut'], ['scr', 'Screen'], ['drv', 'Dribble'], ['pass', 'Pass'], ['ho', 'Handoff']];
    var HELP = { cut: 'Drag from a player without the ball to where he runs.', scr: 'Drag from a player to where he sets the screen. Screens are set before anyone else in the step moves.', drv: 'Drag from the man with the ball to where he dribbles.', pass: 'Drag from the man with the ball onto a teammate, or onto the spot the teammate is cutting to.', ho: 'Drag a teammate onto the man with the ball. He takes it as he runs past. Then drag him again to dribble on, and drag the man who handed it off to screen or cut. Left alone, he screens for him and then rolls or pops.' };
    function chip(txt, on, fn, ic) { return h('button.chip' + (on ? '.on' : ''), { onclick: fn }, ic ? svg(NOTE[ic]) : null, txt); }
    function refresh(api) {
      var k = api.step(), a = api.sel(), tool = api.tool(); ui.drawStep = k; stepsEl.innerHTML = ''; wholeEl.innerHTML = ''; readsEl.innerHTML = '';
      // the whole play at once: two players trade places (and every move and pass that was theirs), or the play flips to the other side
      if (ui.swapOn) add(wholeEl, h('.chips', { style: 'margin-top:8px' }, h('span.lab', { text: ui.swapA == null ? 'Swap: tap the first player' : 'Swap ' + names[ui.swapA] + ' with' }),
        names.map(function (n, i) { return chip(n, ui.swapA === i, function () { if (ui.swapA == null) { ui.swapA = i; refresh(ed); return; } var a0 = ui.swapA; ui.swapA = null; ui.swapOn = false; if (a0 === i) { refresh(ed); return; } ed.swap(a0, i); msgEl.textContent = names[a0] + ' and ' + names[i] + ' traded places. Every move and pass that was one\u2019s is now the other\u2019s.'; }); }),
        chip('Cancel', false, function () { ui.swapOn = false; ui.swapA = null; refresh(ed); })));
      else add(wholeEl, h('.chips', { style: 'margin-top:8px' }, chip('Swap two players', false, function () { ui.swapOn = true; ui.swapA = null; refresh(ed); }),
        chip('Flip the play', false, function () { ed.flip(); msgEl.textContent = 'Flipped: the same play, run on the other side of the floor.'; }))); ctxEl.innerHTML = ''; finEl.innerHTML = ''; toolsEl.innerHTML = '';
      add(stepsEl, chip('Start', k === 0, function () { ed.go(0); }));
      p.beats.forEach(function (b, i) { add(stepsEl, chip('Step ' + (i + 1), k === i + 1, function () { ed.go(i + 1); })); });
      if (p.beats.length < 5) add(stepsEl, h('button.chip.dash', { onclick: function () { ed.add(); } }, p.beats.length ? '+ Step' : '+ First step'));
      if (k === 0) {
        say.textContent = names[p.ball || 0] + ' starts with the ball.';
        add(toolsEl, h('p.small.muted', { text: 'Drag players to their starting spots. Tap one to give him the ball.', style: 'margin:10px 2px 0' }), h('.lab', { text: 'Or start from a formation', style: 'margin-top:12px' }), h('.chips', { style: 'margin-top:6px' }, Object.keys(BB.FORM).map(function (f) { return chip(f, false, function () { p.setup = clone(BB.FORM[f]); ed.go(0); }); })));
      } else {
        say.textContent = B.say(p, k - 1, names) || 'Nothing in this step yet.';
        add(toolsEl, h('.chips.scroll', { style: 'margin-top:12px' }, TOOLS.map(function (t) { return chip(t[1], tool === t[0], function () { ed.tool(t[0]); msgEl.textContent = ''; refresh(ed); }, t[0]); })), h('p.small.muted', { text: HELP[tool], style: 'margin:8px 2px 0;min-height:36px' }));
        // the coach's reads: at the end of this step, the man with the ball looks here first, in this order. It is where he looks, not a better look
        var rd = api.reads(), RN = function (q) { return q.k === 'pass' ? 'Pass to ' + names[q.to] : q.k === 'sh' ? 'Shoot' : 'Go to the rim'; }, same = function (x, y) { return x.k === y.k && x.to === y.to; };
        if (rd.holder >= 0 && p.beats[k - 1].some(function (z) { return z.k !== 'opt'; })) {
          var all = [0, 1, 2, 3, 4].filter(function (i) { return i !== rd.holder; }).map(function (i) { return { k: 'pass', to: i }; }).concat([{ k: 'sh' }, { k: 'lay' }]), left = all.filter(function (q) { return !rd.list.some(function (z) { return same(z, q); }); });
          add(readsEl, h('.sec', h('h3', { text: 'Reads for ' + names[rd.holder] + ' after this step' }),
            rd.list.length ? h('.chips', { style: 'margin-top:6px' }, rd.list.map(function (q, i) { return h('button.chip.on', { 'aria-label': 'Look ' + (i + 1) + ': ' + RN(q) + '. Tap to remove.', onclick: function () { ed.setReads(rd.list.filter(function (z) { return !same(z, q); })); } }, (i + 1) + '. ' + RN(q) + ' \u00d7'); })) : null,
            h('.chips', { style: 'margin-top:6px' }, h('span.lab', { text: rd.list.length ? 'Then:' : 'First look:' }), left.map(function (q) { return chip(RN(q), false, function () { ed.setReads(rd.list.concat([q])); }); })),
            h('p.small.muted', { style: 'margin:6px 2px 0', text: rd.list.length ? 'He checks these in order and takes the first one that is there. It tells him where to look; it does not make the look any better.' : 'Tell him where to look first. With none set, he reads the floor on his own.' })));
        }
        if (a) add(ctxEl, h('.chips', { style: 'margin-top:8px' }, h('span.lab', { text: names[a.k === 'ho' ? a.to : a.s] + '’s move:' }), a.k === 'mv' || a.k === 'scr' ? [chip('Cut', a.k === 'mv', function () { ed.kind('mv'); }), chip('Screen', a.k === 'scr', function () { ed.kind('scr'); })] : null, chip('Erase', false, function () { ed.erase(); })));
        else add(ctxEl, h('.chips', { style: 'margin-top:8px' }, !p.beats[k - 1].some(function (z) { return z.k !== 'opt'; }) ? chip('Remove this step', false, function () { ed.removeStep(); }) : h('span.lab', { text: 'Tap a player to change or erase his move.' })));
      }
      if (p.beats.length) { var fin = p.fin || 'read';
        add(finEl, h('.sec', h('h3', { text: 'When the play ends, ' + names[ed.endHolder()] }), h('.seg', [['read', 'Reads it'], ['shoot', 'Shoots'], ['rim', 'Goes to the rim']].map(function (o) { return h('button' + (fin === o[0] ? '.on' : ''), { text: o[1], onclick: function () { p.fin = o[0]; ed.draw(); refresh(ed); } }); })),
          h('p.small.muted', { style: 'margin:8px 2px 0', text: fin === 'read' ? 'He takes what the defense gives: the shot, the drive or the open man.' : fin === 'shoot' ? 'A shot the play was drawn for is taken in rhythm and goes in more often. If he is smothered, the play breaks down.' : 'He attacks the basket and finishes if it is there.' }))); }
    }
    sc.classList.add('scene');
    add(sc, wrap, h('.dock.scroll', stepsEl, wholeEl, say, toolsEl, msgEl, ctxEl, readsEl, finEl, h('div', h('.lab', { text: 'Name' }), h('div', { style: 'margin-top:6px' }, nameIn)), h('div', { style: 'height:calc(96px + env(safe-area-inset-bottom));flex:0 0 auto' })));
    setTimeout(function () { ed = B.editor(cv, p, { step: ui.drawStep, nums: [1, 2, 3, 4, 5], names: names, onChange: function (api) { msgEl.textContent = ''; refresh(api); }, onTool: function () { refresh(ed); }, onMsg: function (t) { msgEl.textContent = t; } }); refresh(ed); ui.ed = ed; }, 0);
    foot(btn('Walk through', function () { if (ed) ed.walk(); }, '.side'),
      btn('Save', function () {
        var c = B.clean(p); if (!c.beats.length) { msgEl.textContent = 'Nothing to save yet. Add the first step and draw a move.'; return; }
        c.mine = true; c.note = ''; c.name = (c.name || '').trim() || 'My play'; if (G.mode === 'learn') c.tmp = 1; else delete c.tmp; ui.saves = (ui.saves || 0) + 1; var L = myPlays().filter(function (q) { return q.id !== c.id; }); L.push(c); savePlays(L); ui.pid = c.id; ui.tab = 'mine'; delete ui.perms[c.id]; go('off');
      }, '.go'));
  };

  // ---------- defense: a scheme and its one option, matchups, one man to take away ----------
  function defaultCall() { var mine = G.calls && G.calls[ME] && G.calls[ME].length ? G.calls[ME][G.calls[ME].length - 1] : null; if (mine) { mine = clone(mine); delete mine.late; } return mine ? mine : { sch: 'man', cover: 'drop', zone: 'z23', match: C.bestMatch(G.teams[ME], G.teams[1 - ME]), focus: null }; }
  VIEWS.def = function (sc, hud) {
    if (!ui.call) ui.call = defaultCall();
    var call = ui.call, mine = G.teams[ME], theirs = G.teams[1 - ME]; call.cover = call.cover || 'drop'; call.zone = call.zone || 'z23';
    hudGame(hud, 'Their ball');
    if (G.mode === 'friend' && net.pend[ME]) { add(sc, waitBox('Your defense is set.', 'When the other coach calls a play, it plays out. Come back any time to watch.')); return; }
    sc.classList.add('scene');
    var zone = call.sch === 'zone', box1 = zone && call.zone === 'box1', f = !zone && call.focus ? call.focus : null, hst = G.hist[G.hist.length - 1];
    if (box1 && call.chase == null) { var st = 0; theirs.forEach(function (pid, i) { if (C.P(pid).r.ovr > C.P(theirs[st]).r.ovr) st = i; }); call.chase = st; }
    call.pts = C.cleanSpots(call.pts); var tool = ui.dtool || 'move';
    var cv = h('canvas', { role: 'img', 'aria-label': 'The court: ' + C.callText(call, theirs) + (zone ? '' : '. ' + call.match.map(function (os, dj) { return tag(mine[dj]) + ' guards ' + tag(theirs[os]); }).join(', ')) + (call.pts.length ? '. Pointers: ' + call.pts.map(function (z) { return C.byId(C.SPOTS, z.k).long; }).join(', ') : '') }), stage = h('.stage', cv, h('.tl', h('span.pill.dark', { text: C.callText(call, theirs) }), hst ? h('span.pill.soft', { text: 'Last: ' + who(hst.off) + (hst.pts ? ' scored ' + hst.pts : ' came up empty') + (hst.off !== ME ? ' with ' + hst.name : '') }) : null),
      h('.bl.tools', { role: 'group', 'aria-label': 'What a tap on the court does' }, [{ id: 'move', name: zone && !box1 ? 'Zone' : 'Players', long: zone && !box1 ? 'Shape the zone' : box1 ? 'Choose who is chased' : 'Matchups' }].concat(C.SPOTS).map(function (t) { return h('button.tool' + (tool === t.id ? '.on' : ''), { 'aria-label': t.name + ': ' + t.long, title: t.long, onclick: function () { ui.dtool = t.id; ui.swap = null; buzz(); render(); } }, h('i.tg.' + t.id), h('span', { text: t.name })); })));
    stage.classList.add('tooled');
    function seg(list, val, fn) { return h('.seg', list.map(function (s) { return h('button' + (val === s.id ? '.on' : ''), { text: s.name, onclick: function () { fn(s.id); buzz(); render(); } }); })); }
    var note = call.sch === 'man' ? C.byId(C.COVERS, call.cover).note : zone ? C.byId(C.ZONES, call.zone).note : C.byId(C.SCHEMES, call.sch).note;
    if (tool !== 'move') note = ui.dmsg || (C.byId(C.SPOTS, tool).note + ' Tap the court to place it (up to 3), tap one to take it off. Smart defenders act on it.');
    else if (ui.dmsg) note = ui.dmsg;
    else if (box1) note = 'Tap one of their players to choose who is chased. ' + note;
    else if (zone) note = 'Drag your players to shape the zone. ' + note;
    var ls = C.lateSpot(G), late = ls.final && ls.lead >= 2 && ls.lead <= 3, lopts = [{ id: '', name: 'Straight' }, { id: 'no3', name: 'No threes' }];
    if (!late) delete call.late;
    if (call.late) note = 'Switch everything, stay glued to shooters. A two ' + (ls.lead === 3 ? 'only cuts it to one.' : 'only ties it.');
    add(sc, stage, h('.dock', late ? h('.seg.late', lopts.map(function (o) { return h('button' + ((call.late || '') === o.id ? '.on' : ''), { text: o.name, onclick: function () { call.late = o.id || null; buzz(); render(); } }); })) : null,
      late && call.late ? null : seg(C.SCHEMES, call.sch, function (v) { call.sch = v; }),
      late && call.late ? null : call.sch === 'man' ? seg(C.COVERS, call.cover, function (v) { call.cover = v; }) : zone ? seg(C.ZONES, call.zone, function (v) { call.zone = v; }) : null,
      h('p.hint', { text: note }),
      h('.dkrow', zone ? null : dk('people', 'Matchups', matchSheet, 'Who guards who'), box1 ? dk('target', 'Chase', matchSheet, tag(theirs[call.chase])) : zone ? dk('people', 'Their five', matchSheet, 'Scouting') : dk('target', 'Take away', takeSheet, f ? (f.k === 'dbl' ? 'Double ' : f.k === 'deny' ? 'Deny ' : 'Sag off ') + tag(theirs[f.s]) : 'Nobody'), dk('flag', 'Leash', function () { leashSheet(null, true); }, LEASH_NAME[call.free || 'normal'])),
      btn('Set it', function () { sfx('whistle'); submitDef(); }, '.go')));
    ui.dmsg = '';
    setTimeout(function () { var ft = fitBoard(stage), zv = zone && !(late && call.late), hit = null, drag = null;
      function draw() {
        if (zv) { var pz = C.defPlan(call, mine), cz = {}; if (pz.zone.man) for (var jz in pz.zone.man) cz[jz] = tag(theirs[pz.zone.man[jz]]); ui.zdraw = pz.zone.spots; hit = B.zoneView(cv, pz.zone.spots, mine.map(tag), ft.w, cz, ft.depth, ft.noName, { theirs: theirs.map(tag), chaseOs: box1 ? call.chase : null, pts: call.pts, sel: drag ? drag.j : null }); }
        else hit = B.matchView(cv, theirs.map(tag), mine.map(tag), call.match, ft.w, ui.swap, ft.depth, ft.noName, { pts: call.pts });
      }
      draw(); courtInput(cv, function () { return hit; }, draw, function (d) { drag = d; }, zv, box1);
    }, 0);
  };
  // taps and drags on the defense court. Players: tap two of yours to swap who they guard, or one of yours and then one of theirs; tap
  // one of theirs to take him away. Zone: drag your players into your own shape; Box and 1: tap the man to chase. Pointers: tap to place,
  // tap one to take it off.
  function courtInput(cv, getHit, draw, setDrag, zv, box1) {
    var call = ui.call, down = null, moved = false;
    function at(e) { var r = cv.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; }
    function nearest(list, p, rad) { var b = null, bd = rad; (list || []).forEach(function (q) { var d = Math.hypot(q.x - p.x, q.y - p.y); if (d < bd) { bd = d; b = q; } }); return b; }
    cv.style.touchAction = 'none';
    cv.onpointerdown = function (e) {
      if (!e.isPrimary || down) return; var hit = getHit(); if (!hit) return; var p = at(e), V = hit.V, tool = ui.dtool || 'move'; down = p; down.id = e.pointerId; moved = false;
      if (tool === 'move' && zv && !box1) { var dq = nearest(hit.def, p, V.s * 3.4); if (dq) { var spots = (ui.zdraw || []).map(function (q) { return q.slice(); }); down.zone = { j: dq.dj, spots: spots }; setDrag({ j: dq.dj }); try { cv.setPointerCapture(e.pointerId); } catch (er) { /* fine */ } draw(); } }
    };
    cv.onpointermove = function (e) {
      if (!down || !down.zone || e.pointerId !== down.id) return; var hit = getHit(), V = hit.V, p = at(e); if (Math.hypot(p.x - down.x, p.y - down.y) > 4) moved = true; if (!moved) return;
      var z = down.zone; z.spots[z.j] = [Math.max(-23, Math.min(23, Math.round(V.hx(p.x) * 2) / 2)), Math.max(3, Math.min(32, Math.round(V.hy(p.y) * 2) / 2))];
      call.zsp = call.zsp || {}; call.zsp[call.zone] = z.spots; draw();
    };
    cv.onpointerup = function (e) {
      if (down && e.pointerId !== down.id) return; var hit = getHit(); if (!down || !hit) { down = null; return; } var p = at(e), V = hit.V, tool = ui.dtool || 'move', wasZone = down.zone, slid = Math.hypot(p.x - down.x, p.y - down.y) > 12; down = null; setDrag(null);
      if (wasZone) { buzz(); render(); return; }
      if (slid) return; // a slide is not a tap
      if (tool !== 'move') { // a pointer
        var hx = V.hx(p.x), hy = V.hy(p.y), pts = call.pts || [], k, best = -1, bd = 3.5;
        for (k = 0; k < pts.length; k++) { var dd = Math.hypot(pts[k].x - hx, pts[k].y - hy); if (dd < bd) { bd = dd; best = k; } }
        if (best >= 0) pts.splice(best, 1);
        else if (hy > 44 || hy < 0.5 || Math.abs(hx) > 25) return;
        else if (pts.length >= 3) { ui.dmsg = 'You can place 3 pointers at most: tap one to take it off first. Every pointer pulls a man toward it.'; }
        else pts.push({ k: tool, x: Math.round(hx * 2) / 2, y: Math.round(hy * 2) / 2 });
        call.pts = pts; buzz(); render(); return;
      }
      var off = nearest(hit.off, p, V.s * 3), def = nearest(hit.def, p, V.s * 3);
      if (box1) { if (off) { call.chase = off.os; buzz(); render(); } return; }
      if (zv) return;
      if (def && (!off || Math.hypot(def.x - p.x, def.y - p.y) <= Math.hypot(off.x - p.x, off.y - p.y))) { // one of yours
        if (ui.swap == null) ui.swap = def.dj; else { if (ui.swap !== def.dj) { var t = call.match[ui.swap]; call.match[ui.swap] = call.match[def.dj]; call.match[def.dj] = t; } ui.swap = null; }
        buzz(); render(); return;
      }
      if (off) { if (ui.swap != null) { var dj2 = call.match.indexOf(off.os), t2 = call.match[ui.swap]; call.match[ui.swap] = off.os; call.match[dj2] = t2; ui.swap = null; buzz(); render(); } else focusSheet(off.os); return; }
      if (ui.swap != null) { ui.swap = null; render(); }
    };
    cv.onpointercancel = function () { if (down && down.zone) { down = null; setDrag(null); render(); } down = null; };
  }
  function matchSheet() {
    ui.takeMode = false;
    var call = ui.call, mine = G.teams[ME], theirs = G.teams[1 - ME], zone = call.sch === 'zone', box1 = zone && call.zone === 'box1';
    sheet(h('.row', h('h2.grow', { text: zone ? 'Their five' : 'Who guards who' }), zone ? null : btn('Best fit', function () { call.match = C.bestMatch(mine, theirs); ui.swap = null; matchSheet(); }, '.sm')),
      h('p.small.muted', { text: box1 ? 'Tap the man you want chased.' : zone ? 'In a zone your players guard areas. Tap a player for his card.' : 'Tap two of your players to swap them. Tap one of theirs to take him away.', style: 'margin:6px 2px 0' }),
      h('.box', theirs.map(function (opid, os) {
        var o = C.P(opid), dj = call.match.indexOf(os), d = C.P(mine[dj]), f = call.focus && call.focus.s === os && !zone ? call.focus : null;
        return h('.pl', { style: 'align-items:flex-start' },
          h('div', { style: 'flex:1.15;min-width:0', onclick: function () { if (box1) { call.chase = os; matchSheet(); } else if (zone) playerSheet(o); else focusSheet(os); } }, h('.row', { style: 'gap:8px' }, h('span.mag.red.sm', { text: os + 1 }), h('.nm', { text: o.tag })),
            h('.meta', { text: C.ftin(o.r.hgt) + ' · ' + strengths(o) }), h('div', traitTags(o), f ? h('span.tag.bad', { text: f.k === 'dbl' ? 'Double' : f.k === 'deny' ? 'Deny' : 'Sag off' }) : null, box1 && call.chase === os ? h('span.tag.bad', { text: 'Chased' }) : null)),
          zone ? null : h('div', { style: 'flex:1;min-width:0;text-align:right', onclick: function () { if (ui.swap == null) ui.swap = dj; else { if (ui.swap !== dj) { var t = call.match[ui.swap]; call.match[ui.swap] = call.match[dj]; call.match[dj] = t; } ui.swap = null; } buzz(); matchSheet(); } },
            h('.row', { style: 'gap:8px;justify-content:flex-end' }, h('.nm', { text: d.tag, style: ui.swap === dj ? 'color:var(--blue)' : '' }), h('span.mag.sm', { text: dj + 1, style: ui.swap === dj ? 'box-shadow:0 0 0 2px #fff,0 0 0 4px var(--orange)' : '' })),
            h('.meta', { text: C.ftin(d.r.hgt) + ' · Perim ' + d.c.per + ' · Rim ' + d.c.rmd }), h('div', C.edge(o, d).map(function (e) { return h('span.tag' + (e[1] > 0 ? '.bad' : ''), { text: e[1] > 0 ? 'He is ' + e[0] : e[0] === 'locked up' ? 'Has him' : 'Bigger than him', style: 'margin:4px 0 0 5px' }); }))));
      })), h('div', { style: 'margin-top:14px' }, btn('Done', function () { ui.swap = null; closeSheet(true); render(); })));
  }
  function takeSheet() { // pick the one man to take away; the choices for him come next
    ui.takeMode = true; var call = ui.call, theirs = G.teams[1 - ME];
    sheet(h('h2', { text: 'Take one away' }), h('p.small.muted', { text: 'Pick the player you want to stop. Then choose how: double him, deny him the ball, or sag off and dare him to shoot.', style: 'margin:6px 2px 0' }),
      h('.box', theirs.map(function (opid, os) { var o = C.P(opid), f = call.focus && call.focus.s === os ? call.focus : null;
        return playerLine(o, { lead: h('span.mag.red.sm', { text: os + 1 }), onclick: function () { focusSheet(os); }, tail: f ? h('span.tag.bad', { text: f.k === 'dbl' ? 'Double' : f.k === 'deny' ? 'Deny' : 'Sag off' }) : null }); })),
      call.focus ? h('div', { style: 'margin-top:12px' }, btn('Play everyone straight', function () { call.focus = null; closeSheet(true); render(); })) : null,
      h('div', { style: 'margin-top:12px' }, btn('Done', function () { closeSheet(true); render(); }, '.go')));
  }
  function focusSheet(os) {
    var o = C.P(G.teams[1 - ME][os]), call = ui.call, cur = call.focus && call.focus.s === os ? call.focus.k : '';
    sheet(h('h2', { text: o.name }), h('.small.muted', { text: 'You can take away one of their players. Everything you send at him comes from somewhere else.', style: 'margin-top:4px' }), h('div', traitTags(o)), miniGrid(o),
      C.FOCUS.map(function (f) { return h('.box.tap' + (cur === f.id ? '.on' : ''), { onclick: function () { call.focus = { k: f.id, s: os }; if (ui.takeMode) takeSheet(); else matchSheet(); } }, h('h3', { text: f.name }), h('p.small.muted', { text: f.note, style: 'margin:3px 0 0' })); }),
      h('.box.tap' + (cur ? '' : '.on'), { onclick: function () { if (cur) call.focus = null; if (ui.takeMode) takeSheet(); else matchSheet(); } }, h('h3', { text: 'Play him straight' })),
      h('div', { style: 'margin-top:10px' }, btn('His full card', function () { playerSheet(o); }, '.plain')));
  }
  function submitDef() {
    var call = clone(ui.call), seed = Math.floor(Math.random() * 1e9) + 1; ui.swap = null; if (call.sch === 'zone') call.focus = null;
    if (G.mode === 'friend') { netAct(function (d) { return docPlan(d, ME, { call: call }, seed); }); return; }
    var ai = C.aiOff(G, 1, G.lvl, C.rng(seed), G.calls[0]), ids = G.teams[1], roles = (C.ROLES[ai.base.id] || []).map(function (ro) { return tag(ids[ai.perm[ro[0]]]); }).join(', ');
    var rep = playOut(G, { play: ai.play, pid: ai.base.id, kind: C.KIND[ai.base.id], name: ai.base.name + (roles ? ' (' + roles + ')' : ''), fb: ai.fb }, call, seed); G.unseen = rep; saveCpu(); watch(rep, afterWatch);
  }

  // ---------- playing a possession out ----------
  function playOut(g, pick, call, seed, opt) {
    opt = opt || {};
    g.clutch = !!g.total && g.pos >= g.total - 2 && Math.abs(g.score[0] - g.score[1]) <= 5;
    var res = C.run(g, C.offPlan(pick.play, g, opt.noRead, pick.fb), opt.pd || C.defPlan(call, g.teams[1 - g.off]), seed, opt), dtxt = call ? C.callText(call, g.teams[g.off]) : '';
    var rep = { id: g.pos + ':' + seed, off: g.off, pos: g.pos, pre: g.score.slice(), res: res, pname: pick.name, dtxt: dtxt, dpts: call ? C.cleanSpots(call.pts) : [] };
    var sg0 = pick.play ? C.sig(pick.play) : null;
    g.hist.push({ at: res.shot && res.shot.at ? res.shot.at : null, sig: sg0 ? C.sigText(sg0) : '', keys: sg0 ? sg0.keys : [], bx: res.bx || [], ff: res.ff || null, off: g.off, pid: pick.pid, kind: pick.kind, name: pick.name, dtxt: dtxt, pts: res.pts, xp: res.xp || 0, st: res.type === 'to' ? 'to' : res.shot ? (res.shot.foul ? 'ft' : res.shot.type) : '', whoSlot: res.who >= 0 ? res.who % 5 : -1, sch: call ? call.sch : '', look: call ? C.lookOf(call) : -1, lkn: call ? (call.late === 'no3' ? 'No threes' : call.sch === 'zone' && call.zone === 'box1' ? 'Box and 1' : '') : '' }); if (g.hist.length > 40) g.hist.shift();
    if (opt.keep) return rep;
    g.score = res.score; g.hot = res.hot;
    if (call) { g.calls = g.calls || [[], []]; g.calls[1 - g.off].push(call); if (g.calls[1 - g.off].length > 4) g.calls[1 - g.off].shift(); }
    g.pos++; g.off = 1 - g.off;
    if (g.pos >= g.total) { if (g.score[0] === g.score[1]) g.total += 2; else g.phase = 'final'; }
    return rep;
  }
  function watch(rep, after) { ui.rep = rep; ui.after = after; ui.call = null; ui.shot = null; ui.dtool = null; go('watch'); }
  function afterWatch() { if (G.unseen) { delete G.unseen; saveCpu(); } if (G.mode === 'friend') { markSeen('rep', ui.rep.id); onDoc(net.doc, true); return; } route(); }
  function shotLine(rep) { // who took it and who was on him; the quality is on the meter above
    var r = rep.res, s = r.shot, ids = G.teams[0].concat(G.teams[1]), out = [];
    if (r.why) out.push('The play broke down: ' + r.why + '.');
    if (r.type === 'to') { var tl = r.log.filter(function (l) { return l[2] === 'to'; }).pop(); out.push(tl ? String(tl[1]) : r.label === 'Shot clock' ? 'The shot clock ran out.' : r.label === 'Steal' ? 'They took it away.' : (r.label || 'Turnover') + '.'); } // the story of the turnover, not the headline again
    else if (s && s.foul && s.tank) out.push(tag(ids[r.who]) + ' was fouled' + (s.by ? ' by ' + s.by : '') + (s.and1 ? ', scored through it' : '') + (s.fta > 1 ? ', made ' + s.ftm + ' of ' + (s.fta - 1) + ',' : '') + ' and missed the last free throw on purpose' + (r.pts > (s.and1 ? s.pts : 0) + s.ftm ? ', and his team scored again off the rebound.' : '. The rebound did not come back.'));
    else if (s && s.and1) out.push(tag(ids[r.who]) + ' scored through the foul' + (s.by ? ' by ' + s.by : '') + (s.ftm ? ' and made the free throw.' : ', missed the free throw.'));
    else if (s && s.foul) out.push(tag(ids[r.who]) + ' was fouled' + (s.by ? ' by ' + s.by : '') + (s.type === 'three' ? ' on a three' : '') + ': ' + s.ftm + ' of ' + s.fta + ' free throws.');
    else if (s) { var op = openOf(s); out.push(tag(ids[r.who]) + (s.type === 'three' ? ' from three' : s.type === 'rim' ? ' at the rim' : s.type === 'short' ? ' in the paint' : ' from mid-range') + (op >= 85 ? (s.nr && s.dr != null && s.dr < 5 ? ', wide open: ' + s.nr + ' was beaten and could not get there.' : ', wide open. Nobody near him.') : !s.by ? '.' : op >= 55 ? ', open: ' + s.by + ' closing out late.' : op >= 30 ? ', contested by ' + s.by + '.' : ', smothered: ' + s.by + ' right on him.')); }
    return out.join(' ');
  }
  // openness, what you can see: 0 smothered to 100 nobody can reach it (older replays only kept the contest distance)
  function openOf(s) { return s.op != null ? s.op : Math.round(Math.max(0, Math.min(1, (s.d1 - 1.5) / 4.5)) * 100); }
  function openWord(o) { return o >= 85 ? 'Wide open' : o >= 55 ? 'Open' : o >= 30 ? 'Contested' : 'Smothered'; }
  VIEWS.watch = function (sc, hud) {
    var rep = ui.rep, r = rep.res, ids = G.teams[0].concat(G.teams[1]), names = ids.map(tag), fast = ls('sl2.fast', false), mineOff = rep.off === ME;
    hudGame(hud, mineOff ? 'Your ball' : 'Their ball'); sc.classList.add('scene');
    var hs = $('#hud .sb'); if (hs) { hs.querySelector('.me').textContent = rep.pre[ME]; hs.querySelector('.op').textContent = rep.pre[1 - ME]; } var sbw0 = $('#hud .sbw'); if (sbw0) sbw0.setAttribute('aria-label', 'Score before this trip: you ' + rep.pre[ME] + ', ' + who(1 - ME) + ' ' + rep.pre[1 - ME]);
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
    function controls() { return h('.dkrow', dk('ff', fast ? 'Speed: fast' : 'Speed: normal', function () { fast = !fast; lsSet('sl2.fast', fast); if (player) player.speed(fast ? 2.2 : 1); dock.replaceChild(controls(), dock.lastChild); }), dk('skip', 'Skip to the result', function () { if (player) player.skip(); })); }
    function finish() {
      var good = (r.pts > 0) === mineOff, txt = r.pts > 0 ? (r.shot && r.shot.and1 && r.shot.ftm ? 'And one +' : '+') + r.pts : r.type === 'to' ? (r.label === 'Steal' ? 'Stolen' : r.label === 'Shot clock' ? 'No shot' : 'Turnover') : 'No good';
      var scr = h('.scrawl.pop' + (good ? '.good' : '.bad') + (r.pts > 0 ? '' : '.word'), { text: txt }); add(stage, scr); var room = stage.clientWidth * 0.9, sw = scr.offsetWidth; if (sw > room) scr.style.fontSize = Math.floor(parseFloat(getComputedStyle(scr).fontSize) * room / sw) + 'px'; if (r.pts <= 0 && r.type === 'to') sfx('bad');
      if (hs) { hs.querySelector('.me').textContent = rep.pre[ME] + (mineOff ? r.pts : 0); hs.querySelector('.op').textContent = rep.pre[1 - ME] + (mineOff ? 0 : r.pts); if (r.pts > 0) { var bm = hs.querySelector(mineOff ? '.me' : '.op'); bm.classList.add('bump'); setTimeout(function () { bm.classList.remove('bump'); }, 700); } }
      var sh = r.shot, sl = shotLine(rep), three = sh && sh.type === 'three';
      var sA = rep.pre[ME] + (mineOff ? r.pts : 0), sB = rep.pre[1 - ME] + (mineOff ? 0 : r.pts); say(txt + '. ' + (sl || '') + ' Score: you ' + sA + ', ' + who(1 - ME) + ' ' + sB + '.'); var sbw = $('#hud .sbw'); if (sbw) sbw.setAttribute('aria-label', 'Score: you ' + sA + ', ' + who(1 - ME) + ' ' + sB);
      changed(); prog(1); dock.classList.remove('live'); dock.innerHTML = ''; add(dock, vs); feed.innerHTML = ''; feed.classList.remove('cut'); feed.classList.add('still');
      add(dock, h('.result', { style: 'margin:0' }, sh && !sh.foul && r.type !== 'to' ? [h('.q', h('b.ow', { text: openWord(openOf(sh)) }), h('span.muted', { style: 'font-weight:500', text: three ? 'three' : sh.type === 'rim' ? (r.label === 'dunk' ? 'dunk' : 'at the rim') : sh.type === 'short' ? 'in the paint' : 'mid-range' })),
        h('.track.open', { role: 'img', 'aria-label': 'Openness ' + openOf(sh) + ' out of 100' }, h('i', { style: 'left:calc(' + Math.max(2, Math.min(98, openOf(sh))) + '% - 3px)' })), h('.trkl', { 'aria-hidden': 'true' }, h('span', { text: 'Smothered' }), h('span', { text: 'How open' }), h('span', { text: 'Wide open' }))] : h('.q', h('b', { text: txt })), sl ? h('p', { text: sl }) : null),
        tline, feed, h('.dkrow', h('div', { style: 'flex:0 0 96px;display:flex' }, dk('again', 'Replay', function () { render(); })), h('div', { style: 'flex:1' }, btn(G.phase === 'final' && G.mode !== 'friend' ? 'Final score' : 'Next', function () { var a = ui.after; ui.after = null; if (a) a(); }, '.go'))));
      if (dock.classList.contains('grow')) { r.log.forEach(function (l) { logLine(l[1], l[2]); }); } else feed.remove(); // the whole story under the verdict, when there is room for it
    }
    add(dock, controls()); add(sc, stage, dock);
    // frame the half court: the far half is never played on (in 108 sampled possessions nobody went past 46 feet), so a
    // tall phone stops the floor just past half court and gives the rest of the height to the tray
    var f = fitBoard(stage), cap = 50, side = getComputedStyle(sc).flexDirection === 'row';
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { fitText(dock); }); // the names were measured before the face arrived
    if (side) dock.classList.add('grow'); // held sideways the tray is a full-height column: room for the five and the whole story
    else if (f.depth > cap) { stage.style.flex = '0 1 ' + Math.round((parseFloat(getComputedStyle(stage).paddingTop) || 0) + B.size(f.w, cap)) + 'px'; f.depth = cap; f.noName = true; dock.classList.add('grow'); }
    setTimeout(function () {
      player = B.player(cv, { frames: r.frames, log: r.log, off: rep.off, pts: r.pts }, { names: names, mine: ME, spots: rep.dpts || [], speed: fast ? 2.2 : 1, w: f.w, depth: f.depth, noName: f.noName, trait: function (i, code) { var p = C.P(ids[i]); return (p.r.tn && p.r.tn[E.BADGE_IDS[code - 30]]) || ''; } },
        { log: logLine, prog: prog, hold: hold, clock: function (sx) { var n = Math.max(0, Math.ceil(sx)); if (clock.textContent !== String(n)) { clock.textContent = n; clock.classList.toggle('late', n > 0 && n <= 5); } }, done: finish, fx: function (k, v) { sfx(k, v); if (k === 'make' || k === 'block') haptic(k); } });
      player.start();
    }, 0);
  };
  VIEWS.final = function (sc, hud) {
    var a = G.score[ME], b = G.score[1 - ME], won = a > b && !G.ended; hudGame(hud, G.ended ? 'Ended early' : 'Final', null, G.ended ? (G.mode === 'friend' ? 'Game ' + net.code : 'vs CPU') : null);
    if (!ui.finalSfx) { ui.finalSfx = 1; sfx('buzzer'); if (!G.ended) { setTimeout(function () { sfx(won ? 'win' : a === b ? 'good' : 'bad'); }, 650); if (won) confetti(); } say((G.ended ? 'Game ended. ' : won ? 'You win. ' : a === b ? 'Tied. ' : 'You lose. ') + 'You ' + a + ', ' + who(1 - ME) + ' ' + b + '.'); }
    add(sc, h('.fin', h('h1.stamp' + (won ? '.win' : ''), { text: G.ended ? 'Ended early' : won ? 'You win' : a === b ? 'Tied' : 'You lose' }), h('.bigsb', h('div.me', h('small', { text: 'You' }), h('b', { text: a })), h('div', h('small', { text: who(1 - ME) }), h('b', { text: b }))),
      G.ended ? h('p', { text: (G.ended.by === ME ? 'You ended this game' : 'The other coach ended this game') + (G.hist.length ? ' after ' + G.hist.length + ' trip' + (G.hist.length === 1 ? '' : 's') + '.' : ' before tip-off.') }) : null, tripStrip(tripsOf(G, ME), who(1 - ME)),
      G.ended || G.mode === 'learn' ? null : h('div.shareres', (function () { var sb = btn('Share result', function () { buzz(); shareResult(a, b); }, '.plain.sm'); sb.insertBefore(svg(ICON.share), sb.firstChild); return sb; })(), ui.shareMsg ? h('p.sharemsg', { text: ui.shareMsg, role: 'status' }) : null)));
    // the box score
    if (G.teams && G.hist.length) [ME, 1 - ME].forEach(function (t) { add(sc, h('.sec', h('h3', { text: t === ME ? 'Your box score' : who(1 - ME) + ' box score' }), boxTable(boxRows(G, t)))); });
    add(sc, coachReport());
    if (G.mode === 'cpu') saveCpu(); else if (G.mode === 'friend') { logGame(G, ME); dropTurn(net.code); } // into the history
    foot(btn('Home', function () { ui.finalSfx = 0; if (G.mode === 'learn') { G = null; go('home'); } else leave(); }, '.side'), G.mode === 'cpu' ? btn('New game', function () { ui.finalSfx = 0; G = null; go('setup'); }, '.go') : G.mode === 'friend' ? btn('New game', function () { ui.finalSfx = 0; leave(); go('friend'); }, '.go') : btn('Lessons', function () { ui.finalSfx = 0; G = null; go('learn'); }, '.go'));
  };

  function shareResult(a, b) { // the final score as a line of text for a message: no names, no game code
    var opp = G.mode === 'friend' ? 'a friend' : G.real ? 'the ' + C.TEAMNAME[G.real[1 - ME]] : 'the computer', mine = G.real ? ' with the ' + C.TEAMNAME[G.real[ME]] : '';
    var txt = (a > b ? 'I beat ' + opp + ' ' + a + '-' + b : a === b ? 'I tied ' + opp + ' ' + a + '-' + b : opp.charAt(0).toUpperCase() + opp.slice(1) + ' beat me ' + b + '-' + a) + mine + ' in Sideline. Draw the play, beat the defense.';
    shareOut(txt, HOME_URL, function (m) { ui.shareMsg = m; render(); setTimeout(function () { if (ui.shareMsg === m) { ui.shareMsg = ''; if (V === 'final') render(); } }, 4000); });
  }
  // the box score: points, rebounds, assists, steals and blocks for each player, added up from every trip's own box
  function boxRows(g, t) {
    var tot = [0, 1, 2, 3, 4].map(function () { return [0, 0, 0, 0, 0]; });
    g.hist.forEach(function (x) { (x.bx || []).forEach(function (e) { var tm = e[0] < 5 ? 0 : 1; if (tm === t) tot[e[0] % 5][e[1]] += e[2]; }); });
    return g.teams[t].map(function (pid, i) { return [C.P(pid).tag].concat(tot[i]); }).sort(function (a, b) { return b[1] - a[1] || b[2] + b[3] - a[2] - a[3]; });
  }
  function boxTable(rows) {
    return h('.box.boxsc', h('.bxr.bxh', { 'aria-hidden': 'true' }, h('span.bn', { text: '' }), ['PTS', 'REB', 'AST', 'STL', 'BLK'].map(function (c) { return h('span', { text: c }); })),
      rows.map(function (r) { return h('.bxr', { 'aria-label': r[0] + ': ' + r[1] + ' points, ' + r[2] + ' rebounds, ' + r[3] + ' assists, ' + r[4] + ' steals, ' + r[5] + ' blocks' }, h('span.bn', { text: r[0] }), r.slice(1).map(function (v, k) { return h('span' + (k === 0 ? '.pts' : '') + (v ? '' : '.z'), { text: v }); })); }));
  }
  // how the game went, one chip per trip: orange when you scored, white when they did, hollow when nobody did
  function tripsOf(g, me) { return g.hist.filter(function (x) { return x.off === 0 || x.off === 1; }).map(function (x) { return [x.off === me ? 1 : 0, x.pts]; }); }
  function tripStrip(L, them) { // L: [mine 1 or 0, points] per trip
    if (!L || L.length < 2) return null; var mp = 0, tp = 0; L.forEach(function (x) { if (x[0]) mp += x[1]; else tp += x[1]; });
    return h('.trips', h('.lab', { text: 'Trip by trip' }), h('.chips2', { role: 'img', 'aria-label': L.length + ' trips. You scored on ' + L.filter(function (x) { return x[0] && x[1]; }).length + ' of ' + L.filter(function (x) { return x[0]; }).length + ', ' + them + ' on ' + L.filter(function (x) { return !x[0] && x[1]; }).length + ' of ' + L.filter(function (x) { return !x[0]; }).length + '.' }, L.map(function (x, i) { var mine = !!x[0]; return h('span' + (x[1] ? (mine ? '.me' : '.op') : '.none') + (mine ? '' : '.th'), { text: x[1] || '', style: 'animation-delay:' + (300 + i * 40) + 'ms', title: (mine ? 'You' : them) + ': ' + x[1] }); })),
      h('.legend2', { 'aria-hidden': 'true' }, h('span', h('i.me'), 'You scored'), h('span', h('i.op'), them + ' scored'), h('span', h('i.none'), 'Empty trip')));
  }
  // the coach's report: what your calls earned (shot quality) next to what went in (shot making), so a result has a reason
  function coachReport() {
    var LOOKN = ['Man (drop)', 'Man (hedge)', 'Man (trap)', 'Switch', '2-3 zone', '3-2 zone', '1-3-1 zone', 'Pressure', 'Man (stay)'];
    function side(t) { var L = G.hist.filter(function (x) { return x.off === t; }), n = L.length, pts = 0, xp = 0, to = 0, mix = { rim: 0, short: 0, mid: 0, three: 0, ft: 0 }; L.forEach(function (x) { pts += x.pts; xp += x.xp || 0; if (x.st === 'to') to++; if (mix[x.st] != null) mix[x.st]++; }); return { L: L, n: n, pts: pts, xp: xp, to: to, mix: mix }; }
    function f2(v) { return v.toFixed(2); }
    var me = side(ME), op = side(1 - ME); if (!me.n || !op.n) return null;
    var luck = me.pts - me.xp, dluck = op.pts - op.xp;
    function row(a, b, c) { return h('.pl', h('div', { style: 'flex:1;min-width:0' }, h('.nm', { text: a }), h('.meta', { text: b })), h('.ov', { text: c })); }
    function sm(v) { return (v >= 0 ? '+' : '') + v.toFixed(1); }
    var calls = {}; me.L.forEach(function (x) { var k = String(x.name).replace(/\s*\(.*\)$/, ''); calls[k] = calls[k] || [0, 0]; calls[k][0]++; calls[k][1] += x.pts; });
    var looks = {}; op.L.forEach(function (x) { if (x.look == null || x.look < 0) return; var k = x.lkn || LOOKN[x.look]; looks[k] = looks[k] || [0, 0]; looks[k][0]++; looks[k][1] += x.pts; });
    function rank(o) { return Object.keys(o).sort(function (a, b) { return o[b][1] / o[b][0] - o[a][1] / o[a][0] || o[b][0] - o[a][0]; }); }
    var cr = rank(calls).filter(function (k) { return calls[k][0] >= 2; }), lr = rank(looks).reverse().filter(function (k) { return looks[k][0] >= 2; }); // one run proves nothing: only a call used twice or more can be the best
    // the four factors (Dean Oliver): how every coach reads a box score. Shooting, turnovers, offensive boards, getting to the line
    function ff(t) { var L = G.hist.filter(function (x) { return x.off === t; }), s = [0, 0, 0, 0, 0, 0, 0]; if (!L.length || L.some(function (x) { return !x.ff; })) return null; L.forEach(function (x) { x.ff.forEach(function (v, i) { s[i] += v; }); }); return { n: L.length, fga: s[0], efg: s[0] ? (s[1] + 0.5 * s[2]) / s[0] : 0, tov: s[6] / L.length, orb: s[4], drb: s[5], ftr: s[0] ? s[3] / s[0] : 0 }; }
    var fA = ff(ME), fB = ff(1 - ME), pc = function (v) { return Math.round(v * 100) + '%'; };
    var fTab = fA && fB ? h('.box.boxsc.ff', h('.bxr.bxh', { 'aria-hidden': 'true' }, h('span.bn', { text: '' }), ['eFG', 'TOV', 'OREB', 'FT rate'].map(function (c) { return h('span', { text: c }); })),
      [[fA, 'You'], [fB, who(1 - ME)]].map(function (q) { var x = q[0], ob = x.orb + x.drb; return h('.bxr', { 'aria-label': q[1] + ': effective field goal ' + pc(x.efg) + ', turnovers ' + pc(x.tov) + ' of trips, offensive rebounds ' + (ob ? pc(x.orb / ob) : 'none') + ', free throw rate ' + x.ftr.toFixed(2) }, h('span.bn', { text: q[1] }), h('span', { text: x.fga ? pc(x.efg) : '-' }), h('span', { text: pc(x.tov) }), h('span', { text: ob ? pc(x.orb / ob) : '-' }), h('span', { text: x.fga ? x.ftr.toFixed(2) : '-' })); })) : null;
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

  // ---------- a game with a friend: one shared record, each coach adds his call to it ----------
  var FB = { apiKey: 'AIzaSyASIwaxJLMKH_OrkbPwFTeAykEgccJzNZ8', authDomain: 'sideline-ba3b3.firebaseapp.com', databaseURL: 'https://sideline-ba3b3-default-rtdb.firebaseio.com', projectId: 'sideline-ba3b3', storageBucket: 'sideline-ba3b3.firebasestorage.app', messagingSenderId: '124150828119', appId: '1:124150828119:web:7baa6af5b83980fe492712' };
  var DOCV = 3, HOME_URL = 'https://sideline-dys.pages.dev/';
  // a friend game can only be played on the same player list: ids are positions in it (games from before the signature are let in)
  function docOk(d) { return !!d && d.v === DOCV && (!d.rs || d.rs === ST.sig(BB)); }
  function db() { var fb = window.firebase; if (!fb || typeof fb.database !== 'function') return null; try { if (!(fb.apps && fb.apps.length)) fb.initializeApp(FB); return fb.database(); } catch (e) { return null; } }
  // the friend-game library loads after the game is up: anything that needs the server waits for it once, then goes on
  function needDb(tried, retry) { if (tried || db() || !window.sidelineFb) return false; window.sidelineFb().then(function () { retry(); }); return true; }
  function refOf(code) { var d = db(); return d ? d.ref('rooms/t-' + code.toLowerCase() + '/g') : null; }
  // last-active time next to the game record, at most once an hour per game: games nobody has touched for 60 days are cleared
  // off the server (scripts/firebase-maint.mjs). Best effort: a refusal (older database rules) changes nothing for the game.
  var stamped = {};
  function stamp(ref, code) { if (!ref || Date.now() - (stamped[code] || 0) < 36e5) return; stamped[code] = Date.now(); try { ref.parent.child('t').set(window.firebase.database.ServerValue.TIMESTAMP, function () { /* best effort */ }); } catch (e) { /* best effort */ } }
  function turns() { return ls('sl2.turns', []); }
  function keep(code, me) { var L = turns(), old = L.filter(function (t) { return t.code === code; })[0]; L = L.filter(function (t) { return t.code !== code; }); L.unshift({ code: code, me: me, at: (old && old.at) || Date.now() }); lsSet('sl2.turns', L.slice(0, MAXTURNS)); }
  function dropTurn(code) { lsSet('sl2.turns', turns().filter(function (t) { return t.code !== code; })); if (ui.peek) delete ui.peek[code]; }
  function seen() { return ls('sl2.seen.' + net.code, {}); }
  function markSeen(k, v) { var s = seen(); s[k] = v; lsSet('sl2.seen.' + net.code, s); }
  function docStatus(d, me) {
    if (!docOk(d)) return { txt: 'Made on an older version', go: false, dead: true }; var g = d.G, sc = g.teams ? [g.score[me], g.score[1 - me]] : null;
    if (g.ended) return { txt: g.ended.by === me ? 'You ended it' : 'They ended it', go: false, fin: true, sc: sc };
    if (!g.joined) return { txt: 'Waiting for them to join', go: false, lobby: true };
    if (g.phase === 'final') return { txt: 'Final: watch the end', go: false, fin: true, sc: sc };
    if (g.phase === 'auction') return { txt: d.pend[me] ? 'Auction: waiting on them' : 'Auction: your bids', go: !d.pend[me], sc: null };
    if (d.pend[me]) return { txt: 'Waiting on them', go: false, sc: sc };
    return { txt: 'Your move', go: true, sc: sc };
  }
  function peek() {
    if (needDb(ui.peekTried, function () { ui.peekTried = 1; ui.peekAt = 0; peek(); })) return;
    if (ui.peekAt && Date.now() - ui.peekAt < 15000) return; ui.peekAt = Date.now(); ui.peek = ui.peek || {};
    turns().forEach(function (t) { var r = refOf(t.code); if (!r) return; r.once('value').then(function (sn) { var d = null; try { d = JSON.parse(sn.val()); } catch (e) { d = null; } ui.peek[t.code] = d ? docStatus(d, t.me) : { txt: 'Not found on the server', go: false, dead: true }; var typed = $('#screen input'); if ((V === 'home' || V === 'games' || V === 'friend') && !(typed && typed.value) && !$('#overlay').classList.contains('show')) render(); }).catch(function () { /* offline */ }); });
  }
  VIEWS.friend = function (sc, hud) {
    add(hud, backBtn(function () { ui.err = ''; go('home'); }), h('.ttl', { text: 'Game with a friend' }));
    var st = ui.fsetup = ui.fsetup || { n: 7, teams: 'auction' }, inp = h('input.txt', { placeholder: 'CODE', maxlength: 6, autocapitalize: 'characters', autocomplete: 'off', 'aria-label': 'Game code' }), mine = turns();
    function seg(key, opts, label) { return h('.seg', { role: 'group', 'aria-label': label }, opts.map(function (o) { return h('button' + (st[key] === o[0] ? '.on' : ''), { text: o[1], onclick: function () { st[key] = o[0]; render(); } }); })); }
    if (mine.length) peek();
    add(sc, h('p', { text: 'Each coach makes a call when they have a minute. When both are in, the possession plays out and you each watch it when you next open the game.' }),
      mine.length ? h('.sec', h('.row', h('h3.grow', { text: 'Your games', style: 'margin:0' }), btn('All games', function () { go('games'); }, '.plain.sm.lnk')), h('.glist', mine.map(friendRow))) : null,
      h('.sec', h('h3', { text: 'Start one' }), h('.lab', { text: 'Possessions each' }), seg('n', [[5, '5'], [7, '7'], [10, '10']], 'Possessions each'),
        h('.lab', { text: 'Teams', style: 'margin-top:12px' }), seg('teams', [['auction', 'Auction'], ['deal', 'Deal the teams']], 'Teams'),
        h('p.muted.small', { text: st.teams === 'auction' ? '$20 each, three rounds of secret bids. Ties go to whoever has more money left.' : 'Two matched teams, position by position. Tip-off as soon as they join.' }),
        h('div', { style: 'margin-top:10px' }, btn('Start a game and get a code', function () { netCreate(st.n, st.teams); }, '.go'))),
      h('.sec', h('h3', { text: 'Join one' }), h('.row', h('.grow', inp), btn('Join', function () { netOpen(inp.value, false); }, '.sm'))),
      ui.err ? h('.banner', { role: 'alert', text: ui.err }) : null);
  };
  function netClose() { if (net.ref) { try { net.ref.off('value'); } catch (e) { /* fine */ } } net = { ref: null, code: '', busy: false, pend: [null, null], rep: null, hold: null, doc: null }; }
  function netCreate(n, teams, tries, tried) {
    if (needDb(tried, function () { netCreate(n, teams, tries, true); })) { ui.err = ''; net.busy = true; render(); return; } net.busy = false;
    var abc = 'ABCDEFGHJKLMNPQRSTUVWXYZ', code = '', i; for (i = 0; i < 4; i++) code += abc[Math.floor(Math.random() * abc.length)];
    var ref = refOf(code); if (!ref) { ui.err = 'Could not reach the game server. Check your connection.'; render(); return; }
    var seed = Math.floor(Math.random() * 1e9) + 1, g = newGame('friend', n, 0, seed); g.joined = false;
    if (teams === 'deal') { g.deal = true; g.teams = C.deal(seed); g.phase = 'play'; } else g.auc = C.aucNew(seed); // dealt teams skip the auction: The teams comes up as soon as the other coach joins
    var doc = JSON.stringify({ v: DOCV, rs: ST.sig(BB), rev: 1, G: g, pend: [null, null], rep: null });
    ref.transaction(function (cur) { if (cur == null) return doc; return; }, function (err, ok) {
      if (err) { ui.err = 'Could not reach the game server. Check your connection.'; render(); return; }
      if (!ok) { if ((tries || 0) < 4) netCreate(n, teams, (tries || 0) + 1, true); return; }
      keep(code, 0); stamp(ref, code); netOpen(code, true);
    }, false);
  }
  function netOpen(code, created, tried) {
    code = String(code || '').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 6); if (code.length < 4) { ui.err = 'Type the 4 letter game code.'; render(); return; }
    if (needDb(tried, function () { if (V === 'lobby' && net.code === code && !G) netOpen(code, created, true); })) { netClose(); net.code = code; G = null; ui.err = ''; V = 'lobby'; render(true); return; }
    netClose(); var ref = refOf(code); if (!ref) { ui.err = 'Could not reach the game server. Check your connection.'; render(); return; }
    var known = turns().filter(function (t) { return t.code === code; })[0];
    net.ref = ref; net.code = code; ME = known ? known.me : 1; ui.err = ''; ui.perms = {}; ui.pid = null; ui.call = null; ui.bids = {}; ui.shot = null; G = null; V = 'lobby'; render(true);
    ref.on('value', function (sn) { var v = sn.val(), d = null; if (v == null) { if (!created) { ui.err = 'No game with code ' + code + '. Check the code.'; netClose(); go('friend'); } return; } try { d = JSON.parse(v); } catch (e) { return; } stamp(ref, code); onDoc(d); },
      function () { ui.err = 'The game server refused the connection.'; netClose(); go('friend'); });
  }
  function netAct(fn) {
    if (net.busy || !net.ref) return; net.busy = true; render();
    net.ref.transaction(function (cur) { if (cur == null) return cur; var d; try { d = JSON.parse(cur); } catch (e) { return; } if (fn(d) === false) return; d.rev = (d.rev || 0) + 1; return JSON.stringify(d); },
      function (err) { net.busy = false; if (err) { ui.err = 'Could not save your move. Check your connection and try again.'; render(); return; } stamp(net.ref, net.code); }, false);
  }
  function docBids(d, me, bids) {
    var g = d.G; if (g.phase !== 'auction' || d.pend[me]) return false; d.pend[me] = { b: bids };
    if (d.pend[0] && d.pend[1]) { C.aucResolve(g.auc, [d.pend[0].b, d.pend[1].b]); d.pend = [null, null]; if (g.auc.done) { g.teams = [C.lineup(g.auc.own[0]), C.lineup(g.auc.own[1])]; g.phase = 'play'; } }
  }
  function docPlan(d, me, plan, seed) {
    var g = d.G; if (g.phase !== 'play' || d.pend[me]) return false; if ((me === g.off) !== !!plan.pick) return false; d.pend[me] = plan;
    if (d.pend[0] && d.pend[1]) { var o = g.off; d.rep = playOut(g, d.pend[o].pick, d.pend[1 - o].call, seed); d.pend = [null, null]; }
  }
  // the shared record changed (or we finished watching something): work out which screen this coach belongs on
  function onDoc(d, force) {
    if (!d) return;
    if (!docOk(d)) { ui.err = 'This game was started on a different version of Sideline.'; netClose(); go('friend'); return; }
    if (!force && (V === 'watch' || V === 'draw' || V === 'reveal' || V === 'teams' || $('#overlay').classList.contains('show'))) { net.hold = d; net.doc = d; return; }
    net.doc = d; net.pend = d.pend || [null, null]; net.rep = d.rep; net.busy = false; net.hold = null;
    var g = d.G, s = seen(), was = G; G = g; G.mode = 'friend';
    if (!turns().some(function (t) { return t.code === net.code; })) keep(net.code, ME);
    if (g.ended) { if (d.rep && d.rep.id !== s.rep) { watch(d.rep, afterWatch); return; } go('final'); return; }
    if (!g.joined) { if (ME === 1) { netAct(function (x) { if (x.G.joined) return false; x.G.joined = true; }); return; } go('lobby'); return; }
    var target;
    if (g.auc && g.auc.last && (s.auc || 1) < g.auc.round) target = 'reveal';
    else if (g.phase === 'auction') target = 'auction';
    else if (!s.teams) target = 'teams';
    else if (d.rep && d.rep.id !== s.rep) { watch(d.rep, afterWatch); return; }
    else if (g.phase === 'final') target = 'final';
    else target = g.off === ME ? 'off' : 'def';
    if (target === V && was && was.pos === g.pos && (target === 'off' || target === 'def' || target === 'auction') && !net.pend[ME]) return; // still composing the same call: leave the screen alone
    go(target);
  }
  function share(txt) {
    var url = (/^https?:$/.test(location.protocol) && !/^(localhost|127\.)/.test(location.hostname) ? location.origin + location.pathname : HOME_URL) + '?g=' + net.code; // inside the native app the page lives at capacitor://localhost, which a friend cannot open
    shareOut(txt, url, function (m) { ui.err = m; render(); });
  }
  // the phone's own share sheet (the app's, or the browser's); with neither, the link is copied
  function shareOut(txt, url, tell) {
    var nt = window.SLNative, p = nt ? nt.share({ title: 'Sideline', text: txt, url: url }) : navigator.share ? navigator.share({ title: 'Sideline', text: txt, url: url }).then(function () { return true; }, function (e) { return !(e && e.name !== 'AbortError'); }) : Promise.resolve(false);
    p.then(function (ok) { if (ok) return; var all = txt + ' ' + url; try { navigator.clipboard.writeText(all).then(function () { tell('Copied. Paste it into a message.'); }, function () { tell('Send this: ' + all); }); } catch (e) { tell('Send this: ' + all); } });
  }
  VIEWS.lobby = function (sc, hud) {
    add(hud, backBtn(function () { leave(); }), h('.ttl', { text: 'Game with a friend' }));
    add(sc, h('.hero', { style: 'text-align:center' }, h('.lab', { text: 'Game code' }), h('.code', { text: net.code }), h('p', { text: G ? 'Send this to the other coach. ' + (G.deal ? 'The teams are dealt as soon as they join.' : 'The auction opens when they join.') + ' You can close the app and come back.' : 'Opening the game…' }),
      G ? h('p.small', { text: G.n + ' possessions each · ' + (G.deal ? 'dealt teams' : 'auction'), style: 'opacity:.75' }) : null), ui.err ? h('.banner', { text: ui.err }) : null);
    if (G) foot(btn('Cancel', function () { endSheet({ code: net.code, me: ME }, true); }, '.side'), btn('Send the invite', function () { share('Play me in Sideline. Game code ' + net.code + '.'); }, '.go'));
  };
  function waitBox(title, note) {
    return h('div', h('.hero', { style: 'text-align:center;padding-top:30px' }, h('h2', { text: title }), h('p', { text: note })), ui.err ? h('.banner', { text: ui.err }) : null,
      h('div', { style: 'margin-top:16px' }, btn('Tell them it is their move', function () { share('Your move in Sideline, game ' + net.code + '.'); }, '.go')), h('div', { style: 'margin-top:10px' }, btn('Home', function () { leave(); })));
  }

  // ---------- the games screen: what is still going, and what is finished ----------
  function when(t) { if (!t) return ''; var d = new Date(t), now = new Date(), day = 864e5, d0 = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime(), tm = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    return t >= d0 ? 'Today ' + tm : t >= d0 - day ? 'Yesterday' : d.toLocaleDateString([], { month: 'short', day: 'numeric' }); }
  var LVLN = ['Easy', 'Normal', 'Hard'];
  function cpuStatus(g) { return g.phase === 'auction' ? 'Auction, round ' + Math.min(g.auc.round, C.ROUNDS) : g.pos >= g.n * 2 ? 'Overtime' : 'Possession ' + Math.min(g.n, Math.floor(g.pos / 2) + 1) + ' of ' + g.n; }
  // one row: the game itself is one big button (continue), the round button beside it opens what else you can do with it
  function gameRow(o) {
    return h('.gr' + (o.hot ? '.hot' : ''), h('button.gmain', { onclick: function () { buzz(); o.open(); }, 'aria-label': o.label }, o.lead || null,
        h('.gm', h('.gt', { text: o.title }), h('.gs', o.tag ? h('span.gtag' + (o.tagCls || ''), { text: o.tag }) : null, h('span', { text: o.sub }))),
        o.score ? h('.gsc', h('b.me', { text: o.score[0] }), h('b', { text: o.score[1] })) : null),
      o.more ? h('button.more', { onclick: function () { buzz(); o.more(); }, 'aria-label': 'More for ' + o.title }, svg(ICON.dots)) : null);
  }
  function cpuRow(g) {
    var title = 'vs CPU · ' + (LVLN[g.lvl] || 'Normal');
    return gameRow({ title: title, sub: cpuStatus(g) + ' · ' + when(g.at), score: g.teams ? g.score : null, open: function () { resumeCpu(g.gid); },
      label: 'Continue ' + title + ', ' + (g.teams ? 'you ' + g.score[0] + ', CPU ' + g.score[1] + ', ' : '') + cpuStatus(g), more: function () { cpuSheet(g); } });
  }
  function friendRow(t) {
    var pk = (ui.peek || {})[t.code], title = 'vs Friend · ' + t.code, sub = pk ? pk.txt : 'Checking…';
    return gameRow({ title: title, sub: (pk && pk.go ? '' : sub + ' · ') + when(t.at), tag: pk && pk.go ? sub : pk && pk.dead ? 'Gone' : null, tagCls: pk && pk.go ? '' : '.dim', hot: pk && pk.go, score: pk && pk.sc,
      open: function () { if (pk && pk.dead) { friendSheet(t, pk); return; } netOpen(t.code, false); }, label: (pk && pk.dead ? 'Options for ' : 'Open ') + title + ', ' + sub, more: function () { friendSheet(t, pk); } });
  }
  var RESN = { win: 'Won', loss: 'Lost', tie: 'Tied', ended: 'Ended' };
  function logRow(r) {
    var title = RESN[r.res] + ' vs ' + (r.mode === 'friend' ? 'Friend' + (r.code ? ' · ' + r.code : '') : 'CPU · ' + (LVLN[r.lvl] || 'Normal'));
    return gameRow({ title: title, sub: (r.res === 'ended' ? (r.endedBy === 'them' ? 'They ended it' : 'You ended it') + ' · ' : r.n + ' possessions each' + (r.trips.length > r.n * 2 ? ' + OT' : '') + ' · ') + when(r.end), score: r.five ? r.score : null, tag: null,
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
  function logSheet(r) {
    var them = r.mode === 'friend' ? 'Them' : 'CPU';
    function scorers(L) { return L && L.length ? L.map(function (x) { return h('.pl', h('.nm', { text: x[0], style: 'flex:1' }), h('.ov', { text: x[1] })); }) : h('p.muted.small', { text: 'Nobody scored.', style: 'margin:0' }); }
    sheet(h('.eyebrow', { text: (r.mode === 'friend' ? 'vs Friend' + (r.code ? ' · ' + r.code : '') : 'vs CPU · ' + (LVLN[r.lvl] || 'Normal')) + ' · ' + when(r.end) }),
      h('h2', { text: RESN[r.res] + (r.five ? ', ' + r.score[0] + ' to ' + r.score[1] : '') }),
      r.res === 'ended' ? h('p', { text: (r.endedBy === 'them' ? 'The other coach ended it' : 'You ended it') + (r.trips.length ? ' after ' + r.trips.length + ' trips.' : ' before tip-off.') }) : h('p', { text: r.n + ' possessions each' + (r.trips.length > r.n * 2 ? ', with overtime' : '') + (r.real ? ', ' + (C.TEAMNAME[r.real[0]] || 'NBA team') + ' against ' + (C.TEAMNAME[r.real[1]] || 'NBA team') + '.' : r.deal ? ', dealt teams.' : ', auction teams.') }),
      h('.logtrips', tripStrip(r.trips, them)),
      r.five ? [r.bx ? [h('.sec', h('h3', { text: 'Your box score' }), boxTable(r.bx[0])), h('.sec', h('h3', { text: them === 'CPU' ? 'CPU box score' : 'Their box score' }), boxTable(r.bx[1]))] : [h('.sec', h('h3', { text: 'Your scorers' }), h('.box', scorers(r.sc[0]))), h('.sec', h('h3', { text: them === 'CPU' ? 'CPU scorers' : 'Their scorers' }), h('.box', scorers(r.sc[1])))],
        h('.sec', h('h3', { text: 'The fives' }), h('.box', h('.lab', { text: 'Yours' }), h('div', r.five[0].map(function (t) { return h('span.tag.ink', { text: t }); })), h('.lab', { text: them === 'CPU' ? 'CPU' : 'Theirs', style: 'margin-top:8px' }), h('div', r.five[1].map(function (t) { return h('span.tag', { text: t }); }))))] : null,
      h('.row.acts', btn('Delete', function () { confirmSheet('Delete this game?', 'Its box score is removed from this phone.', 'Delete', function () { lsSet('sl2.log', history().filter(function (x) { return x.id !== r.id; })); }); }), btn('Close', function () { closeSheet(); }, '.go')));
  }
  function confirmSheet(title, note, yes, fn, no) {
    sheet(h('h2', { text: title }), h('p', { text: note }), h('.row', { style: 'margin-top:16px' }, btn(no || 'Keep it', function () { closeSheet(true); render(); }), btn(yes, function () { fn(); closeSheet(true); render(); }, '.go.warn')));
  }
  function cpuSheet(g) {
    var sc = g.teams ? 'You ' + g.score[0] + ', CPU ' + g.score[1] : 'Before tip-off';
    sheet(h('.eyebrow', { text: 'vs CPU · ' + (LVLN[g.lvl] || 'Normal') + ' · ' + g.n + ' each' }), h('h2', { text: sc }), h('p', { text: cpuStatus(g) + '. Started ' + when(g.at).toLowerCase() + '.' }),
      h('div', { style: 'margin-top:14px' }, btn('Continue', function () { closeSheet(true); resumeCpu(g.gid); }, '.go')),
      h('.row', { style: 'margin-top:12px' }, btn('End the game', function () { confirmSheet('End this game?', 'It goes into your finished games as ended, at ' + (g.teams ? g.score[0] + ' to ' + g.score[1] : 'tip-off') + '. You cannot pick it up again.', 'End it', function () { dropCpu(g.gid); logGame(endIt(g), 0); }); }),
        btn('Delete', function () { confirmSheet('Delete this game?', 'It is removed from this phone and not kept in your finished games.', 'Delete', function () { dropCpu(g.gid); }); })));
  }
  function friendSheet(t, pk) {
    var dead = pk && pk.dead, fin = pk && pk.fin;
    sheet(h('.eyebrow', { text: 'vs Friend · code ' + t.code }), h('h2', { text: pk ? pk.txt : 'Game ' + t.code }), h('p', { text: dead ? 'This game cannot be opened any more. Remove it from your list.' : 'Started ' + when(t.at).toLowerCase() + '. Ending it ends it for both of you. Removing it only takes it off this phone.' }),
      dead ? null : h('div', { style: 'margin-top:14px' }, btn(fin ? 'Open' : 'Continue', function () { closeSheet(true); netOpen(t.code, false); }, '.go')),
      h('.row', { style: 'margin-top:12px' }, dead || fin ? null : btn(pk && pk.lobby ? 'Cancel the game' : 'End the game', function () { endSheet(t, pk && pk.lobby); }),
        btn('Remove', function () { confirmSheet('Remove game ' + t.code + '?', 'It comes off your list on this phone. ' + (dead || fin ? '' : 'The game itself carries on, and the other coach still has it.'), 'Remove', function () { dropTurn(t.code); }); }, dead ? '.go' : '')));
  }
  // ending a friend game writes it into the shared record, so the other coach sees it ended next time they open it
  function endSheet(t, lobby) {
    confirmSheet(lobby ? 'Cancel game ' + t.code + '?' : 'End game ' + t.code + ' for both of you?', lobby ? 'Nobody has joined yet. The code stops working.' : 'It stops at the current score and goes into your finished games. The other coach sees that you ended it.', lobby ? 'Cancel it' : 'End it', function () { netEnd(t.code, t.me); });
  }
  function netEnd(code, me, tried) {
    if (needDb(tried, function () { netEnd(code, me, true); })) return;
    var ref = refOf(code), open = net.code === code && net.ref; if (!ref) { ui.err = 'Could not reach the game server. Check your connection.'; render(); return; }
    ref.transaction(function (cur) { if (cur == null) return cur; var d; try { d = JSON.parse(cur); } catch (e) { return; } if (d.G.phase === 'final') return; d.G.phase = 'final'; d.G.ended = { by: me }; d.pend = [null, null]; d.rev = (d.rev || 0) + 1; return JSON.stringify(d); },
      function (err, ok, snap) { if (err) { ui.err = 'Could not end the game. Check your connection and try again.'; render(); return; }
        var d = null; try { d = JSON.parse(snap && snap.val ? snap.val() : null); } catch (e) { d = null; }
        if (open && net.code === code) { ui.finalSfx = 0; var hd = net.hold || d; net.hold = null; if (hd) onDoc(hd, true); return; } // the open game moves to its final screen, which files it
        if (d && d.G) { var g = d.G; g.mode = 'friend'; logGame(g, me, code); } dropTurn(code); render(); }, false);
  }

  // ---------- start ----------
  window.__sl = { openDraw: function (p) { openDraw(p); }, state: function () { return { V: V, G: G, ME: ME, pend: net.pend, code: net.code, busy: net.busy }; }, ui: ui, go: go, skip: function () { if (player) player.skip(); }, lesson: function (id) { tut.start(id); }, learn: function () { return tut; }, practice: practice,
    lock: function () { lockBids(); }, pick: function (pid) { ui.pid = pid; render(); }, run: function () { submitOff(); }, setDef: function (c) { ui.call = c; submitDef(); }, next: function () { var a = ui.after; ui.after = null; if (a) a(); }, open: netOpen, create: netCreate };
  var tut = BB.Learn({ V: function () { return V; }, G: function () { return G; }, ui: ui, go: go, render: function () { render(); }, $: $, setup: practice, begin: function (id) { tut.start(id); },
    sheetOpen: function () { return $('#overlay').classList.contains('show'); }, cleanup: function () { dropTmpPlays(); if (ui.pid && !myPlays().concat(C.PLAYS).some(function (p) { return p.id === ui.pid; })) ui.pid = null; } });
  dropTmpPlays(); // a lesson cut short by closing the app
  // Back (the browser's, or Android's inside the native app) works like the in-app Back: it closes a sheet, or goes up one screen.
  // One extra history entry is kept under every screen but Home, so Back never drops out of the game by surprise.
  var trap = false;
  function armBack() { var hs = window.history; if (!hs || !hs.pushState) return; if (V !== 'home' && !trap) { try { hs.pushState({ sl: 1 }, ''); /* window.history: history() here is the list of finished games */ trap = true; } catch (e) { /* sandboxed */ } } }
  window.addEventListener('popstate', function () {
    trap = false;
    if ($('#overlay').classList.contains('show')) closeSheet();
    else { var bk = document.querySelector('#hud .back'); if (bk) bk.click(); else if (V !== 'home') go('home'); }
    armBack();
  });
  var gq = (location.search.match(/[?&]g=([A-Za-z]{4,6})/) || [])[1];
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { if (V !== 'watch' && V !== 'draw') render(); });
  if (gq) netOpen(gq, false); else { render(true); if (window.sidelineFb) setTimeout(function () { window.sidelineFb(); }, 1200); }

  // ---------- the native app: launch screen, coming back to the app, links into a game (native.js; all no-ops on the website) ----------
  var NT = window.SLNative;
  if (NT) {
    requestAnimationFrame(function () { requestAnimationFrame(NT.hideSplash); }); // after the first screen has painted
    NT.onResume(function (away) {
      if (actx && actx.state !== 'running') { try { actx.close(); } catch (e) { /* gone */ } actx = null; } // a context the phone interrupted can stay silent for good: start a fresh one on the next sound
      if (away < 4000) return;
      if (net.ref) { var d0 = db(); if (d0) { try { d0.goOffline(); d0.goOnline(); } catch (e) { /* it reconnects on its own */ } } } // the phone dropped the socket while away: reconnect now, not after the library's back-off
      if (V === 'home' || V === 'games' || V === 'friend') { ui.peekAt = 0; peek(); } // whose move it is may have changed while away
    });
    NT.onGameLink(function (code) { if (net.code === code && net.ref) return; if (G && G.mode === 'cpu' && G.phase !== 'final') saveCpu(); if (net.ref) netClose(); G = null; ui.err = ''; netOpen(code, false); });
  }
})();
