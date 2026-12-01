/* Sideline: screens and game flow. Three modes: challenges, a game against the computer, a turn-based game with a friend.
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
    return el;
  }
  function add1(el, c) { if (c == null || c === false) return; if (Array.isArray(c)) { c.forEach(function (x) { add1(el, x); }); return; } el.appendChild(c.nodeType ? c : document.createTextNode(String(c))); }
  function add(el) { for (var i = 1; i < arguments.length; i++) add1(el, arguments[i]); }
  function ls(k, d) { try { var v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } }
  function lsSet(k, v) { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* storage full or off: the game still runs */ } }
  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function tag(id) { return C.P(id).tag; }

  var V = 'home', G = null, ME = 0, ui = { perms: {}, bids: {} }, player = null, net = { ref: null, code: '', busy: false, pend: [null, null], rep: null, hold: null };

  // ---------- sound: two short marker-squeak notes, nothing more ----------
  var actx = null;
  function sfx(kind) {
    if (!ls('sideline.sound', true)) return;
    try { actx = actx || new (window.AudioContext || window.webkitAudioContext)(); var t = actx.currentTime, seq = kind === 'good' ? [523, 784] : kind === 'bad' ? [220, 165] : kind === 'win' ? [523, 659, 784, 1047] : [392];
      seq.forEach(function (f, i) { var o = actx.createOscillator(), g = actx.createGain(); o.type = 'triangle'; o.frequency.value = f; g.gain.setValueAtTime(0.0001, t + i * 0.11); g.gain.exponentialRampToValueAtTime(0.12, t + i * 0.11 + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + i * 0.11 + 0.22); o.connect(g); g.connect(actx.destination); o.start(t + i * 0.11); o.stop(t + i * 0.11 + 0.25); });
    } catch (e) { /* no audio */ }
  }

  // ---------- frame ----------
  function go(v) { V = v; render(true); }
  function render(enter) {
    if (player && V !== 'watch') { player.stop(); player = null; }
    var sc = $('#screen'), hud = $('#hud'); sc.innerHTML = ''; sc.className = ''; hud.innerHTML = ''; closeSheet(true);
    var old = document.querySelector('.foot'); if (old) old.remove();
    (VIEWS[V] || VIEWS.home)(sc, hud);
    if (enter) { sc.scrollTop = 0; sc.classList.add('enter'); setTimeout(function () { sc.classList.remove('enter'); }, 240); }
  }
  function foot() { var f = h('.foot', h('div')); for (var i = 0; i < arguments.length; i++) add(f.firstChild, arguments[i]); document.body.appendChild(f); return f; }
  function btn(txt, fn, cls) { return h('button.btn' + (cls || ''), { text: txt, onclick: fn }); }
  function sheet() { var o = $('#overlay'); o.innerHTML = ''; var s = h('.sheet'); for (var i = 0; i < arguments.length; i++) add(s, arguments[i]); o.appendChild(s); o.classList.add('show'); o.onclick = function (e) { if (e.target === o) closeSheet(); }; }
  function closeSheet(quiet) { var o = $('#overlay'), was = o.classList.contains('show'); o.classList.remove('show'); o.innerHTML = ''; if (!quiet && was && !net.hold && (V === 'off' || V === 'def')) { render(); return; } if (!quiet && net.hold) { var d = net.hold; net.hold = null; onDoc(d); } }
  function who(team) { return team === ME ? 'You' : G && G.mode === 'friend' ? 'Them' : 'CPU'; }
  var SV = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">';
  var ICON = { back: SV + '<path d="M15 5l-7 7 7 7"/></svg>', chev: SV + '<path d="M9 5l7 7-7 7"/></svg>', play: SV + '<path d="M7 5l12 7-12 7z" fill="currentColor"/></svg>',
    target: SV + '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="4.5"/><circle cx="12" cy="12" r="1" fill="currentColor"/></svg>',
    board: SV + '<rect x="3" y="4" width="18" height="14" rx="2.5"/><path d="M7 8l3 3M10 8l-3 3"/><circle cx="15.5" cy="12.5" r="2"/><path d="M9 21h6"/></svg>',
    people: SV + '<circle cx="8.5" cy="8" r="3"/><path d="M2.5 19c.6-3.4 3-5 6-5s5.400 1.600 6 5"/><circle cx="17" cy="9" r="2.4"/><path d="M16 14.200c3 .1 4.900 1.500 5.500 4.300"/></svg>',
    book: SV + '<rect x="3" y="5" width="7" height="10" rx="1.500"/><rect x="8.500" y="7" width="7" height="10" rx="1.500" fill="#141d31"/><rect x="14" y="9" width="7" height="10" rx="1.500" fill="#141d31"/></svg>', swap: SV + '<path d="M4 9h13l-3.500-3.500M20 15H7l3.500 3.500"/></svg>', shield: SV + '<path d="M12 3l8 3v6c0 4.500-3.200 7.800-8 9-4.800-1.200-8-4.500-8-9V6z"/></svg>', ff: SV + '<path d="M4 6l8 6-8 6zM13 6l8 6-8 6z" fill="currentColor"/></svg>', skip: SV + '<path d="M5 5l10 7-10 7z" fill="currentColor"/><path d="M19 5v14"/></svg>', again: SV + '<path d="M4 12a8 8 0 108-8H6"/><path d="M9 1L6 4l3 3"/></svg>',
    pencil: SV + '<path d="M4 20l1-4.500L16.500 4a2.100 2.100 0 013 3L8 18.500z"/><path d="M14.500 6l3 3"/></svg>', plus: SV + '<path d="M12 5v14M5 12h14"/></svg>' };
  var NOTE = { cut: '<svg viewBox="0 0 44 20" fill="none" stroke="#101826" stroke-width="2.4" stroke-linecap="round"><path d="M3 10h30"/><path d="M41 10l-9-5v10z" fill="#101826" stroke="none"/></svg>',
    scr: '<svg viewBox="0 0 44 20" fill="none" stroke="#101826" stroke-width="2.4" stroke-linecap="round"><path d="M3 10h34"/><path d="M38 3v14" stroke-width="3"/></svg>',
    drv: '<svg viewBox="0 0 44 20" fill="none" stroke="#101826" stroke-width="2.400" stroke-linecap="round" stroke-linejoin="round"><path d="M3 10l4-5 5 10 5-10 5 10 5-10 4 5h3"/><path d="M41 10l-9-5v10z" fill="#101826" stroke="none"/></svg>',
    pass: '<svg viewBox="0 0 44 20" fill="none" stroke="#101826" stroke-width="2.4" stroke-linecap="round"><path d="M3 10h30" stroke-dasharray="5 5"/><path d="M41 10l-9-5v10z" fill="#101826" stroke="none"/></svg>',
    ho: '<svg viewBox="0 0 44 20" fill="none" stroke="#101826" stroke-width="2.4" stroke-linecap="round"><path d="M3 10h14"/><path d="M20 4v12M25 4v12"/><circle cx="35" cy="10" r="4.5" fill="#f0832a" stroke="none"/></svg>' };
  function svg(str) { var d = document.createElement('span'); d.innerHTML = str; return d.firstChild; }
  function backBtn(fn) { return h('button.back', { onclick: fn, 'aria-label': 'Back' }, svg(ICON.back)); }
  function hudGame(hud, title, backFn) {
    var inGame = G && G.mode !== 'chal' && G.teams && G.phase !== 'auction';
    add(hud, backBtn(backFn || function () { leave(); }), h('.ttl', title || '', inGame ? h('small', { text: situation() }) : null));
    if (inGame) add(hud, h('.sb', h('span.t', h('i'), 'You'), h('b.me', { text: G.score[ME] }), h('span.dash'), h('b.op', { text: G.score[1 - ME] }), h('span.t.op', who(1 - ME), h('i'))), h('.prog', h('i', { style: 'width:' + Math.round(Math.min(1, G.pos / G.total) * 100) + '%' })));
  }
  function leave() { var chal = G && G.mode === 'chal'; if (G && G.mode === 'cpu') saveCpu(); if (net.ref) netClose(); G = null; go(chal ? 'levels' : 'home'); }
  function dk(ic, label, fn, small, dot) { return h('button.dk', { onclick: function () { buzz(); fn(); } }, svg(ICON[ic]), label, small ? h('small', { text: small }) : null, dot ? h('span.dot', { text: dot }) : null); }
  function fitBoard(stage) { // the biggest court that fits the stage
    var w = stage.clientWidth || 360, hg = stage.clientHeight || 320, depth = Math.max(27, Math.min(40, hg / (w / 53) - 2.5)); if (B.size(w, depth) > hg) w = Math.floor(hg / (depth + 2.5) * 53); return { w: w, depth: depth };
  }
  function buzz() { try { if (navigator.vibrate) navigator.vibrate(8); } catch (e) { /* no haptics */ } }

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
      h('div', { style: 'margin-top:18px' }, btn('Close', function () { closeSheet(); })));
  }

  // ---------- home ----------
  function prog() { var o = ls('sideline.prog', {}); return o && typeof o === 'object' ? o : {}; }
  function unlocked(L) { var i = BB.LEVELS.indexOf(L); return i <= 0 || !!prog()[BB.LEVELS[i - 1].id]; }
  function starRow(n) { return h('.stars', [1, 2, 3].map(function (i) { return i <= n ? h('b', { text: '★' }) : '☆'; })); }
  var VIEWS = {};
  VIEWS.home = function (sc) {
    var pr = prog(), cleared = Object.keys(pr).length, saved = ls('sl2.game', null), turns = ls('sl2.turns', []), nextL = null, cv = h('canvas'), card = h('.card', cv), floor = h('.floor', card);
    BB.LEVELS.forEach(function (L) { if (!nextL && !pr[L.id]) nextL = L; });
    sc.classList.add('scene');
    var yourMove = turns.filter(function (t) { return (ui.peek || {})[t.code] && ui.peek[t.code].go; }).length; if (turns.length) peek();
    add(sc, h('.title', h('.logo', h('h1', h('span.under', { text: 'Sideline' })), h('p', { text: 'Draw it up. Watch it run.' })), floor),
      h('.dock', saved && saved.teams ? btn('Continue: You ' + saved.score[0] + ', CPU ' + saved.score[1], function () { resumeCpu(); }, '.go') : btn(nextL ? 'Play level ' + nextL.id : 'Play', function () { if (nextL) startLevel(nextL.id); else go('levels'); }, '.go'),
        h('.menu', h('button.dk.c1', { onclick: function () { go('levels'); } }, svg(ICON.target), 'Challenges', h('small', { text: cleared + ' of ' + BB.LEVELS.length })),
          h('button.dk.c2', { onclick: function () { ui.setup = ui.setup || { lvl: 1, n: 7, teams: 'auction' }; go('setup'); } }, svg(ICON.board), 'vs Computer', h('small', { text: saved && saved.teams ? 'Game in progress' : 'New game' })),
          h('button.dk.c3', { onclick: function () { go('friend'); } }, svg(ICON.people), 'vs Friend', h('small', { text: turns.length ? turns.length + ' game' + (turns.length === 1 ? '' : 's') : 'Turn-based' }), yourMove ? h('span.dot', { text: yourMove }) : null)),
        h('.icons', btn('How it works', howSheet, '.plain.sm'), btn('Players', poolSheet, '.plain.sm'), btn(ls('sideline.sound', true) ? 'Sound on' : 'Sound off', function () { lsSet('sideline.sound', !ls('sideline.sound', true)); render(); }, '.plain.sm'), h('span.small', { text: window.SIDELINE_BUILD || '', style: 'align-self:center;color:#3d4a61;font-size:10px;margin-left:6px' }))));
    setTimeout(function () { var w = Math.min(floor.clientWidth - 16, Math.floor((floor.clientHeight - 20) / 32.5 * 53)); if (w < 120) w = 300; var L = ['hpnr', 'pin', 'back', 'dho'].map(function (id) { return C.PLAYS.filter(function (p) { return p.id === id; })[0]; }); B.inkOn(cv, L[0], w, { depth: 30 }, 620, L); }, 60);
  };
  function howSheet() {
    function ln(kind, txt) { var cv = h('canvas'); setTimeout(function () { var c = cv.getContext('2d'); cv.width = 120; cv.height = 28; cv.style.width = '60px'; cv.style.height = '14px'; c.scale(2, 2); strokeOn(c, null, kind); }, 0); return h('.row', { style: 'margin:6px 0' }, cv, h('span', { text: txt })); }
    sheet(h('h2', { text: 'How it works' }),
      h('p', { text: 'Each possession you make one call. On offense: pick or draw a play and say who runs it. On defense: set the matchups, pick a scheme, and choose one man to take away if you want.' }),
      h('p', { text: 'Then both calls play out on the board. You watch, you learn what they do, you adjust.' }),
      h('.sec', h('h3', { text: 'Reading the board' }), ln('cut', 'Solid line: a player cuts.'), ln('pass', 'Dashed line: a pass.'), ln('drv', 'Zigzag: he dribbles.'), ln('scr', 'Flat end: he sets a screen.')),
      h('.sec', h('h3', { text: 'Defenses' }), C.SCHEMES.map(function (s) { return h('p', h('b', { text: s.name + '. ' }), s.note); })),
      h('div', { style: 'margin-top:14px' }, btn('Got it', function () { closeSheet(); })));
  }
  function strokeOn(c, pts, kind) { // small sample of each notation mark
    c.strokeStyle = '#16181d'; c.fillStyle = '#16181d'; c.lineWidth = 1.8; c.lineCap = 'round'; c.beginPath();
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

  // ---------- challenges ----------
  VIEWS.levels = function (sc, hud) {
    add(hud, backBtn(function () { go('home'); }), h('.ttl', { text: 'Challenges' }));
    var pr = prog(), nextId = null, stars = 0, k; BB.LEVELS.forEach(function (L) { if (!nextId && !pr[L.id]) nextId = L.id; }); for (k in pr) stars += pr[k];
    add(hud, h('.sb', h('b', { text: '★ ' + stars, style: 'color:#ffc56b;font-size:16px' }), h('span.t', '/ ' + BB.LEVELS.length * 3)));
    BB.CHAPTERS.forEach(function (ch) {
      add(sc, h('div', h('.chap', h('h2', { text: ch.name }), h('span', { text: ch.note })), h('.lvgrid', BB.LEVELS.filter(function (L) { return L.ch === ch.n; }).map(function (L) {
        return h('button.lvt' + (unlocked(L) ? '' : '.lock') + (L.id === nextId ? '.next' : ''), { onclick: function () { levelSheet(L); } }, h('b', { text: L.id }), h('span', { text: L.name }), starRow(pr[L.id] || 0));
      }))));
    });
  };
  function levelSheet(L) {
    sheet(h('.eyebrow', { text: 'Level ' + L.id + (L.boss ? ' · boss' : '') }), h('h2', { text: L.name }), h('p', { text: goalLine(L) + '.', style: 'font-weight:600;margin-top:10px' }), h('p.muted.small', { text: L.tries + ' tries' + (L.stages.length > 1 ? ', ' + L.stages.length + ' steps. The defense changes after each one.' : '.') }),
      h('.box', { style: 'padding:10px 12px' }, h('.lab', { text: 'Your five' }), h('div', L.you.map(function (n) { return h('span.tag.blue', { text: C.byName(n).tag }); })), h('.lab', { text: 'Their five', style: 'margin-top:8px' }), h('div', L.them.map(function (n) { return h('span.tag.bad', { text: C.byName(n).tag }); }))),
      h('div', { style: 'margin-top:16px' }, btn('Play', function () { closeSheet(true); startLevel(L.id); }, '.go')));
  }
  function goalLine(L) { var tags = L.you.map(function (n) { return C.byName(n).tag; }); return L.stages.map(function (s) { return BB.goalText(s.goal, tags).replace(/\.$/, ''); }).join(', then '); }
  function minTries(L) { return L.stages.reduce(function (a, st) { return a + (st.goal.k === 'pts' ? Math.ceil(st.goal.n / 3) : 1); }, 0); }
  function startLevel(id) {
    var L = BB.level(id); if (!L) return; ME = 0;
    G = { mode: 'chal', teams: [L.you.map(function (n) { return C.byName(n).id; }), L.them.map(function (n) { return C.byName(n).id; })], off: 0, score: [0, 0], hist: [], hot: {}, pos: 0,
      chal: { id: id, stage: 0, used: 0, cum: 0, miss: 0, last: null, res: null } };
    ui.perms = {}; ui.pid = null; go('off');
  }
  function chalL() { return BB.level(G.chal.id); }
  function chalAfter(res) {
    var L = chalL(), Cc = G.chal, st = L.stages[Cc.stage];
    Cc.used++; Cc.cum += res.pts;
    var ok = BB.goalMet(st.goal, { pts: res.pts, type: res.shot ? res.shot.type : '', who: res.who, cum: Cc.cum });
    Cc.last = { ok: ok, pts: res.pts };
    if (ok) { Cc.stage++; Cc.cum = 0; Cc.miss = 0; } else Cc.miss++;
    var won = Cc.stage >= L.stages.length, need = L.stages.length - Cc.stage;
    if (won || L.tries - Cc.used < need || (!won && st.goal.k === 'pts' && !ok && Cc.cum + 3 * (L.tries - Cc.used) < st.goal.n)) {
      var stars = won ? (Cc.used <= minTries(L) ? 3 : Cc.used < L.tries ? 2 : 1) : 0, pr = prog();
      if (won && (pr[L.id] || 0) < stars) { pr[L.id] = stars; lsSet('sideline.prog', pr); }
      Cc.res = { won: won, stars: stars }; sfx(won ? 'win' : 'bad'); go('chalEnd'); return;
    }
    go('off');
  }
  VIEWS.chalEnd = function (sc, hud) {
    var L = chalL(), R = G.chal.res, i = BB.LEVELS.indexOf(L), nx = BB.LEVELS[i + 1];
    hudGame(hud, L.id + ' ' + L.name);
    add(sc, h('.hero', { style: 'text-align:center;padding-top:40px' }, h('h1.pop', { text: R.won ? 'Cleared!' : 'Not this time', style: 'color:' + (R.won ? 'var(--green)' : 'var(--red)') }),
      R.won ? h('div', { style: 'font-size:54px;margin-top:6px' }, starRow(R.stars)) : null,
      h('p', { text: R.won ? (R.stars === 3 ? 'First try at every step. Nothing wasted.' : R.stars === 2 ? 'Done with a try to spare. Three stars means no misses.' : 'Done on the last try.') : 'Out of tries. Read the clues again: every defense here has a weak spot.' })));
    foot(btn('Again', function () { startLevel(L.id); }, R.won ? '.side' : '.go'), R.won && nx ? btn('Next level', function () { startLevel(nx.id); }, '.go') : btn('All levels', function () { G = null; go('levels'); }, R.won ? '.go' : '.side'));
  };

  // ---------- game against the computer ----------
  VIEWS.setup = function (sc, hud) {
    var st = ui.setup;
    add(hud, backBtn(function () { go('home'); }), h('.ttl', { text: 'New game' }));
    function seg(key, opts) { return h('.seg', opts.map(function (o) { return h('button' + (st[key] === o[0] ? '.on' : ''), { text: o[1], onclick: function () { st[key] = o[0]; render(); } }); })); }
    add(sc, h('.sec', h('h3', { text: 'The other coach' }), seg('lvl', [[0, 'Easy'], [1, 'Normal'], [2, 'Hard']]),
      h('p.muted.small', { text: st.lvl === 0 ? 'Calls plays at random and always plays you straight up.' : st.lvl === 1 ? 'Sets real matchups and changes its defense to fit your team.' : 'Hunts its best mismatch, remembers what you run, and takes your hot hand away.' })),
      h('.sec', h('h3', { text: 'Possessions each' }), seg('n', [[5, '5'], [7, '7'], [10, '10']]), h('p.muted.small', { text: st.n === 5 ? 'About 5 minutes.' : st.n === 7 ? 'About 8 minutes.' : 'About 12 minutes.' })),
      h('.sec', h('h3', { text: 'Your team' }), seg('teams', [['auction', 'Auction'], ['deal', 'Deal me a team']]),
        h('p.muted.small', { text: st.teams === 'auction' ? '$20 each, three rounds of secret bids: four guards, four forwards, two big men. You leave each round with half of them.' : 'Two matched teams, position by position: two guards, two forwards and a big man each.' })));
    foot(btn(st.teams === 'auction' ? 'Open the auction' : 'Deal the teams', function () { startCpu(); }, '.go'));
  };
  function newGame(mode, n, lvl, seed) { return { mode: mode, n: n, lvl: lvl, seed: seed, phase: 'auction', auc: null, teams: null, off: seed % 2, pos: 0, total: n * 2, score: [0, 0], hist: [], hot: {}, calls: [[], []] }; }
  function startCpu() {
    var st = ui.setup, seed = Math.floor(Math.random() * 1e9) + 1; ME = 0; G = newGame('cpu', st.n, st.lvl, seed); ui.perms = {}; ui.pid = null; ui.call = null; ui.bids = {};
    if (st.teams === 'deal') { G.teams = C.deal(seed); G.phase = 'play'; saveCpu(); go('teams'); }
    else { G.auc = C.aucNew(seed); saveCpu(); go('auction'); }
  }
  function saveCpu() { if (G && G.mode === 'cpu') lsSet('sl2.game', G.phase === 'final' ? null : G); }
  function resumeCpu() { var s = ls('sl2.game', null); if (!s) return; G = s; ME = 0; ui.perms = {}; ui.pid = null; ui.call = null; ui.bids = {}; route(); }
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
    add(sc, h('.note', h('b', { text: 'Secret bids. ' }), 'Bid on anyone here. High bid takes the player and pays. On a tie, whoever has more money left takes him. Once you have your ' + quota + ', the rest go to the other coach. ' + (rn < C.ROUNDS ? 'Save something: ' + C.RNAME.slice(rn).join(' and ').toLowerCase() + ' are still to come.' : 'Last round: money you keep is worth nothing.')));
    if (A.own[ME].length) add(sc, h('.sec', h('h3', { text: 'Yours so far' }), h('div', A.own[ME].map(function (pid) { return h('span.tag.ink', { text: tag(pid) }); }))));
    add(sc, h('.sec', h('h3', { text: 'On the block' }), h('.box', C.aucOpen(A).map(function (pid) {
      var p = C.P(pid), b = bids[pid] || 0;
      function set(v) { v = Math.max(0, v); var t = {}; for (var q in bids) t[q] = bids[q]; t[pid] = v; if (!v) delete t[pid]; var err = C.aucCheck(A, ME, t); if (err && v > b) { ui.err = err; render(); return; } ui.err = ''; ui.bids = t; render(); }
      return h('.lot', playerLine(p, { tail: h('.bid', h('button', { text: '−', onclick: function (e) { e.stopPropagation(); set(b - 1); } }), h('b' + (b ? '' : '.zero'), { text: '$' + b }), h('button', { text: '+', onclick: function (e) { e.stopPropagation(); set(b + 1); } })) }), miniGrid(p));
    }))));
    if (ui.err) add(sc, h('.banner', { text: ui.err }));
    foot(btn(n ? 'Lock in $' + sum : 'Bid nothing this round', function () { lockBids(); }, '.go'));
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
      return h('.pl.pop', { style: 'animation-delay:' + (i * 0.12) + 's;animation-fill-mode:backwards', onclick: function () { playerSheet(p); } }, h('.grow', { style: 'flex:1' }, h('.nm', { text: p.name }),
        h('.meta', { text: 'You $' + r.b[ME] + ' · ' + who(1 - ME) + ' $' + r.b[1 - ME] + ' · paid $' + r.price + (r.tie ? ' · tie: more money left' : r.forced ? ' · other coach was full' : '') })), h('span.tag' + (mine ? '' : '.bad'), { text: mine ? 'yours' : 'theirs' }));
    }) : h('p.muted', { text: 'No bids from either coach.' })));

    if (G.mode === 'friend') markSeen('auc', A.round);
    foot(btn(A.done ? 'See the teams' : 'Next: ' + C.RNAME[A.round - 1], function () { go(A.done ? 'teams' : 'auction'); }, '.go'));
  };
  VIEWS.teams = function (sc, hud) {
    hudGame(hud, 'The teams');
    [ME, 1 - ME].forEach(function (t) {
      add(sc, h('.sec', h('h2', h('span.under' + (t === ME ? '' : '.red'), { text: t === ME ? 'Your five' : (G.mode === 'friend' ? 'Their five' : 'The computer\'s five') })),
        h('.box', G.teams[t].map(function (pid, i) { return playerLine(C.P(pid), { mini: true, lead: h('span.mag' + (t === ME ? '' : '.red'), { text: i + 1 }) }); }))));
    });
    add(sc, h('p.muted.small', { text: 'Numbers 1 to 5 run from your smallest player to your biggest. ' + who(G.off) + (G.off === ME ? ' have' : ' has') + ' the ball first.', style: 'margin-top:12px' }));
    if (G.mode === 'friend') markSeen('teams', 1);
    foot(btn('Tip off', function () { route2(); }, '.go'));
  };
  function route2() { if (G.mode === 'friend') onDoc(net.doc, true); else route(); }

  // ---------- offense: the play, who is where, and what to fall back on ----------
  function myPlays() { return ls('sl2.plays', []); }
  function savePlays(L) { lsSet('sl2.plays', L.slice(-12)); }
  function allPlays() { return myPlays().concat(C.PLAYS); }
  function findPlay(pid) { return allPlays().filter(function (p) { return p.id === pid; })[0] || C.PLAYS[0]; }
  function permFor(p) { if (!ui.perms[p.id]) ui.perms[p.id] = C.ROLES[p.id] ? C.fitPerm(p.id, G.teams[ME]) : [0, 1, 2, 3, 4]; return ui.perms[p.id]; }
  function fbGet() { var f = ls('sl2.fb', { style: 'motion' }); if (!f || !f.style) f = { style: 'motion' }; return f; }
  function fbFocus(f) { // the go-to man: the coach's pick, or the best fit for that style
    if (f.style === 'motion') return null; if (f.focus != null && f.focus >= 0 && f.focus < 5) return f.focus;
    var a = C.aiFallback(G.teams[ME]), ids = G.teams[ME], best = 0, k; if (a.style === f.style && a.focus != null) return a.focus;
    for (k = 1; k < 5; k++) { var p = C.P(ids[k]).c, q = C.P(ids[best]).c; if ((f.style === 'post' ? p.ins + p.pwr : p.hdl + p.ins) > (f.style === 'post' ? q.ins + q.pwr : q.hdl + q.ins)) best = k; } return best;
  }
  function situation() {
    if (G.mode === 'chal') { var L = chalL(); return 'Try ' + (G.chal.used + 1) + ' of ' + L.tries + (L.stages.length > 1 ? ' · step ' + (G.chal.stage + 1) + ' of ' + L.stages.length : ''); }
    var mine = Math.floor(G.pos / 2) + 1, ot = G.total > G.n * 2;
    return ot ? 'Overtime' : 'Possession ' + Math.min(mine, G.n) + ' of ' + G.n + (G.total - G.pos <= 2 ? ' · last one' : '');
  }
  function lastLine() {
    var hst = G.hist[G.hist.length - 1]; if (!hst || G.mode === 'chal') return null;
    return h('p.small.muted', { style: 'margin-top:6px', text: 'Last: ' + who(hst.off) + (hst.pts ? ' scored ' + hst.pts : ' came up empty') + (hst.off !== ME ? ' with ' + (hst.name || 'a play') + '.' : ' against ' + (hst.dtxt || 'their defense') + '.') });
  }
  function chalDefs(play, perm) { // where the scout says their defenders stand
    var L = chalL(), st = L.stages[G.chal.stage], them = G.teams[1].map(C.P), you = G.teams[0].map(C.P), pd = BB.levelDef(st, them, you), out = [];
    function near(lineupSlot, gap) { var k = perm.indexOf(lineupSlot), p = play.setup[k < 0 ? lineupSlot : k], dx = -p[0], dy = 5.25 - p[1], l = Math.hypot(dx, dy) || 1; return [p[0] + dx / l * gap, p[1] + dy / l * gap]; }
    for (var j = 0; j < 5; j++) {
      if (pd.style === 'zone' && pd.zone && !(pd.zone.man && pd.zone.man[j] != null)) out.push(pd.zone.spots[j]);
      else { var m = pd.style === 'zone' ? pd.zone.man[j] : pd.match[j], pr = pd.pp[m] || pd.press; out.push(near(m, pr === 'sag' ? 6 : pr === 'tight' || pr === 'deny' ? 2.6 : 4)); }
    }
    return out;
  }
  function playCard(p, onPick, chal, w) {
    var n = 0; G.hist.filter(function (x) { return x.off === ME; }).slice(-3).forEach(function (x) { if (x.pid === p.id) n++; });
    var c2 = h('canvas'), el = h('.pc' + (p.id === ui.pid ? '.on' : ''), { onclick: function () { buzz(); onPick(p); } }, c2, h('b', { text: p.name }), n && !chal ? h('.seen', { text: n > 1 ? 'Known' : 'Seen' }) : null);
    setTimeout(function () { B.diagram(c2, B.compile(p, true), w || 88, { small: true, depth: 33 }); }, 0); return el;
  }
  VIEWS.off = function (sc, hud) {
    var mine = myPlays(), plays = allPlays(), chal = G.mode === 'chal'; if (!ui.pid || !plays.some(function (p) { return p.id === ui.pid; })) ui.pid = plays[0].id;
    var base = findPlay(ui.pid), perm = permFor(base), ids = G.teams[ME], names = perm.map(function (s) { return tag(ids[s]); }), roles = C.ROLES[base.id] || [];
    hudGame(hud, chal ? chalL().id + ' ' + chalL().name : 'Your ball');
    if (G.mode === 'friend' && net.pend[ME]) { add(sc, waitBox('Your play is in.', 'When the other coach sets a defense, it plays out. Come back any time to watch.')); return; }
    sc.classList.add('scene');
    var theirLast = G.calls && G.calls[1 - ME] && G.calls[1 - ME].length ? G.calls[1 - ME][G.calls[1 - ME].length - 1] : null, st = chal ? chalL().stages[G.chal.stage] : null, shown = st ? Math.min(st.clues.length, 1 + G.chal.miss) : 0;
    var cv = h('canvas'), stage = h('.stage', cv, h('.tl', h('span.pill.dark', { text: base.name }), chal ? h('span.pill.goal', { text: BB.goalText(st.goal, ids.map(tag)).replace(/\.$/, '') }) : null),
      h('.bl', { style: 'pointer-events:auto' }, chal ? h('button.pill.note', { onclick: scoutSheet }, 'Scout: ' + shown + (shown < st.clues.length ? ' of ' + st.clues.length : '') + ' clue' + (shown === 1 ? '' : 's')) : null, chal && G.chal.last ? h('span.pill', { style: 'color:' + (G.chal.last.ok ? 'var(--green)' : 'var(--red)'), text: G.chal.last.ok ? 'That worked. The defense changes.' : 'Missed. A new clue is up.' }) : !chal && theirLast ? h('span.pill.soft', { text: 'Their last defense: ' + C.callText(theirLast, ids) }) : null));
    var shown2 = B.compile(base, true), hi = {}; if (ui.swapA != null) hi[ui.swapA] = '#f0832a';
    var hand = h('.hand', h('.pc.new', { onclick: function () { openDraw(null); } }, svg(ICON.pencil), h('b', { text: 'Draw' })), mine.slice().reverse().concat(C.PLAYS).map(function (p) { return playCard(p, function (q) { ui.pid = q.id; ui.swapA = null; ui.keepScroll = hand.scrollLeft; render(); }, chal); }));
    var fb = fbGet(), lead = roles[0] ? tag(ids[perm[roles[0][0]]]) : tag(ids[perm[base.ball || 0]]);
    add(sc, stage, h('.dock', hand, h('.dkrow', dk('book', 'Plays', playsSheet, plays.length + ' plays'), dk('people', 'Lineup', lineupSheet, lead), dk('swap', 'If it breaks', backupSheet, C.byId(C.STYLES, fb.style).name), dk('pencil', 'Edit', function () { openDraw(base); }, base.mine ? 'Yours' : 'Make a copy')),
      btn('Run it', function () { buzz(); submitOff(); }, '.go')));
    if (ui.keepScroll) { var ks = ui.keepScroll; ui.keepScroll = 0; setTimeout(function () { hand.scrollLeft = ks; }, 0); } else setTimeout(function () { var on = hand.querySelector('.pc.on'); if (on) hand.scrollLeft = Math.max(0, on.offsetLeft - 120); }, 0);
    setTimeout(function () {
      var f = fitBoard(stage), o = { nums: perm.map(function (s) { return s + 1; }), names: names, defs: chal ? chalDefs(base, perm) : null, hi: hi, depth: f.depth }, Vw = B.diagram(cv, shown2, f.w, o);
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
  function scoutSheet() {
    var st = chalL().stages[G.chal.stage], shown = Math.min(st.clues.length, 1 + G.chal.miss);
    sheet(h('.eyebrow', { text: situation() }), h('h2', { text: BB.goalText(st.goal, G.teams[0].map(tag)) }), st.clues.slice(0, shown).map(function (c, i) { return h('.note' + (i % 2 ? '.blue' : ''), h('b', { text: 'Scout: ' }), c); }),
      shown < st.clues.length ? h('p.muted.small', { text: (st.clues.length - shown) + ' more clue' + (st.clues.length - shown === 1 ? '' : 's') + ' if this try misses.', style: 'margin-top:10px' }) : null, h('p.muted.small', { text: 'The red marks on the board are where the scout says their defenders stand.' }), h('div', { style: 'margin-top:14px' }, btn('Got it', function () { closeSheet(); })));
  }
  function GW() { return Math.floor((Math.min(480, window.innerWidth) - 32 - 16) / 3) - 8; }
  function playsSheet() {
    var mine = myPlays(), base = findPlay(ui.pid), chal = G.mode === 'chal';
    function pick(p) { ui.pid = p.id; ui.swapA = null; closeSheet(true); render(); }
    sheet(h('h2', { text: 'Plays' }),
      base.mine ? h('.chips', { style: 'margin-top:10px' }, h('span.lab', { text: base.name + ':' }), h('button.chip', { text: 'Rename', onclick: function () { renameSheet(base); } }), h('button.chip', { text: 'Copy', onclick: function () { var c = clone(base); c.id = 'u' + Date.now().toString(36); c.name = base.name + ' 2'; savePlays(myPlays().concat([c])); ui.pid = c.id; playsSheet(); } }), h('button.chip', { text: 'Delete', onclick: function () { deleteSheet(base); } })) : null,
      h('.sec', { style: 'margin-top:14px' }, h('h3', { text: 'My plays' }), h('.grid2', h('.pc.new', { onclick: function () { closeSheet(true); openDraw(null); } }, svg(ICON.pencil), h('b', { text: 'Draw a play' })), mine.slice().reverse().map(function (p) { return playCard(p, pick, chal, GW()); }))),
      C.GROUPS.map(function (g) { return h('.sec', h('h3', { text: g[1] }), h('.grid2', C.PLAYS.filter(function (p) { return C.GROUP[p.id] === g[0]; }).map(function (p) { return playCard(p, pick, chal, GW()); }))); }));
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
  function goToSheet(fb) {
    var ids = G.teams[ME], cur = fbFocus(fb);
    sheet(h('h2', { text: 'Go-to man' }), h('p.muted.small', { text: 'Who gets the ball when the play is stopped?' }),
      h('.box', ids.map(function (pid, slot) { return playerLine(C.P(pid), { lead: h('span.mag' + (cur === slot ? '' : '.ghost'), { text: slot + 1 }), onclick: function () { lsSet('sl2.fb', { style: fb.style, focus: slot }); closeSheet(true); render(); } }); })));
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
    return { play: play, pid: base.id, kind: C.kindOf(base), name: base.name + (roles ? ' (' + roles + ')' : ''), fb: { style: fb.style, focus: fo } };
  }
  function submitOff() {
    var pick = pickOf(findPlay(ui.pid)), seed = Math.floor(Math.random() * 1e9) + 1;
    if (G.mode === 'chal') {
      var L = chalL(), st = L.stages[G.chal.stage], pd = BB.levelDef(st, G.teams[1].map(C.P), G.teams[0].map(C.P));
      var rep = playOut(G, pick, null, seed, { pd: pd, sharp: 1.1, noRead: true, keep: true }); watch(rep, function () { chalAfter(rep.res); }); return;
    }
    if (G.mode === 'friend') { netAct(function (d) { return docPlan(d, ME, { pick: pick }, seed); }); return; }
    var call = C.aiDef(G, 1, G.lvl, C.rng(seed)), rep2 = playOut(G, pick, call, seed); saveCpu(); watch(rep2, afterWatch);
  }

  // ---------- drawing a play ----------
  // Any play can be opened here. A playbook play opens as your own copy, so the original is never lost.
  function openDraw(play) {
    var mine = myPlays(), p;
    if (!play) p = { id: 'u' + Date.now().toString(36), name: 'My play ' + (mine.length + 1), mine: true, setup: clone(BB.FORM['5 out']), ball: 0, beats: [], fin: 'read' };
    else if (play.mine) p = clone(play);
    else { // make the playbook play editable: its built-in reads become the finish choice
      p = clone(play); p.id = 'u' + Date.now().toString(36); p.mine = true; p.name = play.name + ' (mine)'; p.note = ''; var sh = false;
      p.beats = p.beats.map(function (bt) { return bt.filter(function (a) { if (a.k === 'sh') sh = true; return a.k !== 'opt' && a.k !== 'sh'; }); }).filter(function (bt) { return bt.length; }); p.fin = sh ? 'shoot' : 'read';
      var perm = permFor(play); if (perm.some(function (v, i) { return v !== i; })) { var q = C.remap(p, perm); p.setup = q.setup; p.ball = q.ball; p.beats = q.beats; } // keep the players where the coach had put them
    }
    ui.draw = p; ui.drawStep = 0; go('draw');
  }
  VIEWS.draw = function (sc, hud) {
    var p = ui.draw, ids = G.teams[ME], names = ids.map(tag), ed = null;
    add(hud, backBtn(function () { go('off'); }), h('.ttl', { text: 'Draw a play' }));
    var nameIn = h('input.txt', { value: p.name, maxlength: 22, style: 'font-size:17px;letter-spacing:0;text-transform:none', oninput: function () { p.name = this.value; } });
    var stepsEl = h('.chips'), toolsEl = h('div'), cv = h('canvas'), wrap = h('.stage.fit', cv), say = h('p', { style: 'min-height:42px;margin:12px 2px 0;font-weight:600' }), ctxEl = h('div', { style: 'min-height:40px' }), finEl = h('div'), msgEl = h('.banner', { style: 'min-height:18px;margin:6px 2px 0' });
    var TOOLS = [['cut', 'Cut'], ['scr', 'Screen'], ['drv', 'Dribble'], ['pass', 'Pass'], ['ho', 'Handoff']];
    var HELP = { cut: 'Drag from a player without the ball to where he runs.', scr: 'Drag from a player to where he sets the screen. Screens are set before anyone else in the step moves.', drv: 'Drag from the man with the ball to where he dribbles.', pass: 'Drag from the man with the ball onto a teammate, or onto the spot the teammate is cutting to.', ho: 'Drag a teammate onto the man with the ball. He takes it as he runs past.' };
    function chip(txt, on, fn, ic) { return h('button.chip' + (on ? '.on' : ''), { onclick: fn }, ic ? svg(NOTE[ic]) : null, txt); }
    function refresh(api) {
      var k = api.step(), a = api.sel(), tool = api.tool(); ui.drawStep = k; stepsEl.innerHTML = ''; ctxEl.innerHTML = ''; finEl.innerHTML = ''; toolsEl.innerHTML = '';
      add(stepsEl, chip('Start', k === 0, function () { ed.go(0); }));
      p.beats.forEach(function (b, i) { add(stepsEl, chip('Step ' + (i + 1), k === i + 1, function () { ed.go(i + 1); })); });
      if (p.beats.length < 5) add(stepsEl, h('button.chip.dash', { onclick: function () { ed.add(); } }, p.beats.length ? '+ Step' : '+ First step'));
      if (k === 0) {
        say.textContent = names[p.ball || 0] + ' starts with the ball.';
        add(toolsEl, h('p.small.muted', { text: 'Drag players to their starting spots. Tap one to give him the ball.', style: 'margin:10px 2px 0' }), h('.lab', { text: 'Or start from a formation', style: 'margin-top:12px' }), h('.chips', { style: 'margin-top:6px' }, Object.keys(BB.FORM).map(function (f) { return chip(f, false, function () { p.setup = clone(BB.FORM[f]); ed.go(0); }); })));
      } else {
        say.textContent = B.say(p, k - 1, names) || 'Nothing in this step yet.';
        add(toolsEl, h('.chips.scroll', { style: 'margin-top:12px' }, TOOLS.map(function (t) { return chip(t[1], tool === t[0], function () { ed.tool(t[0]); msgEl.textContent = ''; refresh(ed); }, t[0]); })), h('p.small.muted', { text: HELP[tool], style: 'margin:8px 2px 0;min-height:36px' }));
        if (a) add(ctxEl, h('.chips', { style: 'margin-top:8px' }, h('span.lab', { text: names[a.k === 'ho' ? a.to : a.s] + '’s move:' }), a.k === 'mv' || a.k === 'scr' ? [chip('Cut', a.k === 'mv', function () { ed.kind('mv'); }), chip('Screen', a.k === 'scr', function () { ed.kind('scr'); })] : null, chip('Erase', false, function () { ed.erase(); })));
        else add(ctxEl, h('.chips', { style: 'margin-top:8px' }, !p.beats[k - 1].length ? chip('Remove this step', false, function () { ed.removeStep(); }) : h('span.lab', { text: 'Tap a player to change or erase his move.' })));
      }
      if (p.beats.length) { var fin = p.fin || 'read';
        add(finEl, h('.sec', h('h3', { text: 'When the play ends, ' + names[ed.endHolder()] }), h('.seg', [['read', 'Reads it'], ['shoot', 'Shoots'], ['rim', 'Goes to the rim']].map(function (o) { return h('button' + (fin === o[0] ? '.on' : ''), { text: o[1], onclick: function () { p.fin = o[0]; ed.draw(); refresh(ed); } }); })),
          h('p.small.muted', { style: 'margin:8px 2px 0', text: fin === 'read' ? 'He takes what the defense gives: the shot, the drive or the open man.' : fin === 'shoot' ? 'A shot the play was drawn for is taken in rhythm and goes in more often. If he is smothered, the play breaks down.' : 'He attacks the basket and finishes if it is there.' }))); }
    }
    sc.classList.add('scene');
    add(sc, wrap, h('.dock.scroll', stepsEl, say, toolsEl, msgEl, ctxEl, finEl, h('div', h('.lab', { text: 'Name' }), h('div', { style: 'margin-top:6px' }, nameIn)), h('div', { style: 'height:84px;flex:0 0 auto' })));
    setTimeout(function () { ed = B.editor(cv, p, { step: ui.drawStep, nums: [1, 2, 3, 4, 5], names: names, defs: G.mode === 'chal' ? chalDefs(p, [0, 1, 2, 3, 4]) : null, onChange: function (api) { msgEl.textContent = ''; refresh(api); }, onTool: function () { refresh(ed); }, onMsg: function (t) { msgEl.textContent = t; } }); refresh(ed); ui.ed = ed; }, 0);
    foot(btn('Walk through', function () { if (ed) ed.walk(); }, '.side'),
      btn('Save', function () {
        var c = B.clean(p); if (!c.beats.length) { msgEl.textContent = 'Nothing to save yet. Add the first step and draw a move.'; return; }
        c.mine = true; c.note = ''; c.name = (c.name || '').trim() || 'My play'; var L = myPlays().filter(function (q) { return q.id !== c.id; }); L.push(c); savePlays(L); ui.pid = c.id; ui.tab = 'mine'; delete ui.perms[c.id]; go('off');
      }, '.go'));
  };

  // ---------- defense: a scheme and its one option, matchups, one man to take away ----------
  function defaultCall() { var mine = G.calls && G.calls[ME] && G.calls[ME].length ? G.calls[ME][G.calls[ME].length - 1] : null; return mine ? clone(mine) : { sch: 'man', cover: 'drop', zone: 'z23', match: C.bestMatch(G.teams[ME], G.teams[1 - ME]), focus: null }; }
  VIEWS.def = function (sc, hud) {
    if (!ui.call) ui.call = defaultCall();
    var call = ui.call, mine = G.teams[ME], theirs = G.teams[1 - ME]; call.cover = call.cover || 'drop'; call.zone = call.zone || 'z23';
    hudGame(hud, 'Their ball');
    if (G.mode === 'friend' && net.pend[ME]) { add(sc, waitBox('Your defense is set.', 'When the other coach calls a play, it plays out. Come back any time to watch.')); return; }
    sc.classList.add('scene');
    var zone = call.sch === 'zone', box1 = zone && call.zone === 'box1', f = !zone && call.focus ? call.focus : null, hst = G.hist[G.hist.length - 1];
    if (box1 && call.chase == null) { var st = 0; theirs.forEach(function (pid, i) { if (C.P(pid).r.ovr > C.P(theirs[st]).r.ovr) st = i; }); call.chase = st; }
    var cv = h('canvas'), stage = h('.stage', cv, h('.tl', h('span.pill.dark', { text: C.callText(call, theirs) })), h('.bl', hst ? h('span.pill.soft', { text: 'Last: ' + who(hst.off) + (hst.pts ? ' scored ' + hst.pts : ' came up empty') + (hst.off !== ME ? ' with ' + hst.name : '') }) : null));
    function seg(list, val, fn) { return h('.seg', list.map(function (s) { return h('button' + (val === s.id ? '.on' : ''), { text: s.name, onclick: function () { fn(s.id); buzz(); render(); } }); })); }
    var note = call.sch === 'man' ? C.byId(C.COVERS, call.cover).note : zone ? C.byId(C.ZONES, call.zone).note : C.byId(C.SCHEMES, call.sch).note;
    add(sc, stage, h('.dock', seg(C.SCHEMES, call.sch, function (v) { call.sch = v; }),
      call.sch === 'man' ? seg(C.COVERS, call.cover, function (v) { call.cover = v; }) : zone ? seg(C.ZONES, call.zone, function (v) { call.zone = v; }) : null,
      h('p.hint', { text: note }),
      h('.dkrow', zone ? null : dk('people', 'Matchups', matchSheet, 'Who guards who'), box1 ? dk('target', 'Chase', matchSheet, tag(theirs[call.chase])) : zone ? dk('people', 'Their five', matchSheet, 'Scouting') : dk('target', 'Take away', matchSheet, f ? (f.k === 'dbl' ? 'Double ' : f.k === 'deny' ? 'Deny ' : 'Sag off ') + tag(theirs[f.s]) : 'Nobody')),
      btn('Set it', function () { buzz(); submitDef(); }, '.go')));
    setTimeout(function () { var ft = fitBoard(stage); if (zone) { var pz = C.defPlan(call, mine), cz = {}; if (pz.zone.man) for (var jz in pz.zone.man) cz[jz] = tag(theirs[pz.zone.man[jz]]); B.zoneView(cv, pz.zone.spots, mine.map(tag), ft.w, cz, Math.min(ft.depth, 34)); } else B.matchView(cv, theirs.map(tag), mine.map(tag), call.match, ft.w, ui.swap, Math.min(ft.depth, 36)); }, 0);
  };
  function matchSheet() {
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
  function focusSheet(os) {
    var o = C.P(G.teams[1 - ME][os]), call = ui.call, cur = call.focus && call.focus.s === os ? call.focus.k : '';
    sheet(h('h2', { text: o.name }), h('.small.muted', { text: 'You can take away one of their players. Everything you send at him comes from somewhere else.', style: 'margin-top:4px' }), h('div', traitTags(o)), miniGrid(o),
      C.FOCUS.map(function (f) { return h('.box.tap' + (cur === f.id ? '.on' : ''), { onclick: function () { call.focus = { k: f.id, s: os }; matchSheet(); } }, h('h3', { text: f.name }), h('p.small.muted', { text: f.note, style: 'margin:3px 0 0' })); }),
      h('.box.tap' + (cur ? '' : '.on'), { onclick: function () { if (cur) call.focus = null; matchSheet(); } }, h('h3', { text: 'Play him straight' })),
      h('div', { style: 'margin-top:10px' }, btn('His full card', function () { playerSheet(o); }, '.plain')));
  }
  function submitDef() {
    var call = clone(ui.call), seed = Math.floor(Math.random() * 1e9) + 1; ui.swap = null; if (call.sch === 'zone') call.focus = null;
    if (G.mode === 'friend') { netAct(function (d) { return docPlan(d, ME, { call: call }, seed); }); return; }
    var ai = C.aiOff(G, 1, G.lvl, C.rng(seed), G.calls[0]), ids = G.teams[1], roles = (C.ROLES[ai.base.id] || []).map(function (ro) { return tag(ids[ai.perm[ro[0]]]); }).join(', ');
    var rep = playOut(G, { play: ai.play, pid: ai.base.id, kind: C.KIND[ai.base.id], name: ai.base.name + (roles ? ' (' + roles + ')' : ''), fb: ai.fb }, call, seed); saveCpu(); watch(rep, afterWatch);
  }

  // ---------- playing a possession out ----------
  function playOut(g, pick, call, seed, opt) {
    opt = opt || {};
    g.clutch = !!g.total && g.pos >= g.total - 2 && Math.abs(g.score[0] - g.score[1]) <= 5;
    var res = C.run(g, C.offPlan(pick.play, g, opt.noRead, pick.fb), opt.pd || C.defPlan(call, g.teams[1 - g.off]), seed, opt), dtxt = call ? C.callText(call, g.teams[g.off]) : '';
    var rep = { id: g.pos + ':' + seed, off: g.off, pos: g.pos, pre: g.score.slice(), res: res, pname: pick.name, dtxt: dtxt };
    g.hist.push({ off: g.off, pid: pick.pid, kind: pick.kind, name: pick.name, dtxt: dtxt, pts: res.pts, whoSlot: res.who >= 0 ? res.who % 5 : -1, sch: call ? call.sch : '' }); if (g.hist.length > 40) g.hist.shift();
    if (opt.keep) return rep;
    g.score = res.score; g.hot = res.hot;
    if (call) { g.calls = g.calls || [[], []]; g.calls[1 - g.off].push(call); if (g.calls[1 - g.off].length > 4) g.calls[1 - g.off].shift(); }
    g.pos++; g.off = 1 - g.off;
    if (g.pos >= g.total) { if (g.score[0] === g.score[1]) g.total += 2; else g.phase = 'final'; }
    return rep;
  }
  function watch(rep, after) { ui.rep = rep; ui.after = after; ui.call = null; go('watch'); }
  function afterWatch() { if (G.mode === 'friend') { markSeen('rep', ui.rep.id); onDoc(net.doc, true); return; } route(); }
  function shotLine(rep) { // who took it and who was on him; the quality is on the meter above
    var r = rep.res, s = r.shot, ids = G.teams[0].concat(G.teams[1]), out = [];
    if (r.why) out.push('The play broke down: ' + r.why + '.');
    if (r.type === 'to') out.push((r.label === 'Steal' ? 'Stolen' : r.label === 'Shot clock' ? 'The shot clock ran out' : r.label || 'Turnover') + '.');
    else if (s) out.push(tag(ids[r.who]) + (s.foul ? ' was fouled' : s.type === 'three' ? ' from three' : s.type === 'rim' ? ' at the rim' : s.type === 'short' ? ' in the paint' : ' from mid-range') + (s.foul ? (s.by ? ' by ' + s.by : '') + '.' : s.d1 >= 6 ? ', nobody near him.' : s.by ? (s.d1 < 3.2 ? ', ' + s.by + ' right on him.' : ', ' + s.by + ' closing late.') : '.'));
    return out.join(' ');
  }
  VIEWS.watch = function (sc, hud) {
    var rep = ui.rep, r = rep.res, ids = G.teams[0].concat(G.teams[1]), names = ids.map(tag), fast = ls('sl2.fast', false), mineOff = rep.off === ME;
    hudGame(hud, mineOff ? 'Your ball' : 'Their ball'); sc.classList.add('scene');
    var hs = $('#hud .sb'); if (hs && G.mode !== 'chal') { hs.querySelector('.me').textContent = rep.pre[ME]; hs.querySelector('.op').textContent = rep.pre[1 - ME]; }
    var cv = h('canvas'), clock = h('span.pill', { text: '' }), stage = h('.stage', cv, h('.tl', h('span.pill.dark', { text: rep.pname }), rep.dtxt && G.mode !== 'chal' ? h('span.pill.soft', { text: 'vs ' + rep.dtxt }) : null), h('.tr', clock)), pbp = h('.pbp', { style: 'margin:0 2px;min-height:46px' }), lines = [], dock = h('.dock', pbp);
    function showLog() { pbp.innerHTML = ''; lines.slice(-2).forEach(function (l, i, a) { add(pbp, h('div' + (i < a.length - 1 ? '.old' : ''), { text: l })); }); }
    function controls() { return h('.dkrow', dk('ff', fast ? 'Fast' : 'Normal speed', function () { fast = !fast; lsSet('sl2.fast', fast); if (player) player.speed(fast ? 2.2 : 1); dock.replaceChild(controls(), dock.lastChild); }), dk('skip', 'Skip to the result', function () { if (player) player.skip(); })); }
    function finish() {
      var good = (r.pts > 0) === mineOff, txt = r.pts > 0 ? '+' + r.pts : r.type === 'to' ? (r.label === 'Steal' ? 'Stolen' : r.label === 'Shot clock' ? 'No shot' : 'Turnover') : 'No good';
      add(stage, h('.scrawl.pop' + (good ? '.good' : '.bad'), { text: txt })); sfx(good ? 'good' : 'bad'); buzz();
      if (hs && G.mode !== 'chal') { hs.querySelector('.me').textContent = rep.pre[ME] + (mineOff ? r.pts : 0); hs.querySelector('.op').textContent = rep.pre[1 - ME] + (mineOff ? 0 : r.pts); }
      var sh = r.shot, sl = shotLine(rep), three = sh && sh.type === 'three';
      dock.innerHTML = '';
      add(dock, h('.result', { style: 'margin:0' }, sh && !sh.foul ? [h('.q', h('b', { text: sh.pm + '%' }), h('span', { style: 'color:' + (sh.pm >= (three ? 35 : 50) ? 'var(--green)' : 'var(--red)'), text: three ? (sh.pm >= 42 ? 'Great look' : sh.pm >= 35 ? 'Good look' : sh.pm >= 29 ? 'Tough shot' : 'Bad shot') : (sh.pm >= 62 ? 'Great look' : sh.pm >= 50 ? 'Good look' : sh.pm >= 40 ? 'Tough shot' : 'Bad shot') }), h('span.muted', { style: 'font-weight:500', text: three ? 'three' : sh.type === 'rim' ? 'at the rim' : sh.type === 'short' ? 'in the paint' : 'mid-range' })),
        h('.track', h('i', { style: 'left:calc(' + Math.max(2, Math.min(98, Math.round(30 + (three ? (sh.pm - 29) / 6 : (sh.pm - 40) / 10) * 20))) + '% - 2px)' }))] : h('.q', h('b', { text: txt })), sl ? h('p', { text: sl }) : null),
        h('.dkrow', h('div', { style: 'flex:0 0 96px;display:flex' }, dk('again', 'Replay', function () { render(); })), h('div', { style: 'flex:1' }, btn(G.mode === 'chal' ? 'Continue' : G.phase === 'final' && G.mode !== 'friend' ? 'Final score' : 'Next', function () { var a = ui.after; ui.after = null; if (a) a(); }, '.go'))));
    }
    add(dock, controls()); add(sc, stage, dock);
    setTimeout(function () {
      var f = fitBoard(stage);
      player = B.player(cv, { frames: r.frames, log: r.log, off: rep.off }, { names: names, mine: ME, speed: fast ? 2.2 : 1, w: f.w, depth: Math.min(f.depth, 38), trait: function (i, code) { var p = C.P(ids[i]); return (p.r.tn && p.r.tn[E.BADGE_IDS[code - 30]]) || ''; } },
        { log: function (t) { lines.push(t); showLog(); }, clock: function (sx) { clock.textContent = Math.max(0, Math.ceil(sx)); }, done: finish });
      player.start();
    }, 0);
  };
  VIEWS.final = function (sc, hud) {
    var a = G.score[ME], b = G.score[1 - ME], won = a > b; hudGame(hud, 'Final');
    if (!ui.finalSfx) { ui.finalSfx = 1; sfx(won ? 'win' : 'bad'); }
    add(sc, h('.hero', { style: 'text-align:center;padding-top:34px' }, h('h1.pop', { text: won ? 'You win' : 'You lose', style: 'color:' + (won ? 'var(--green)' : 'var(--red)') }), h('.big', { text: a + ' – ' + b, style: 'margin-top:8px' })));
    // who scored
    [ME, 1 - ME].forEach(function (t) { var pts = [0, 0, 0, 0, 0]; G.hist.forEach(function (x) { if (x.off === t && x.whoSlot >= 0) pts[x.whoSlot] += x.pts; });
      add(sc, h('.sec', h('h3', { text: t === ME ? 'Your scorers' : 'Theirs' }), h('.box', G.teams[t].map(function (pid, i) { return [pid, pts[i]]; }).sort(function (x, y) { return y[1] - x[1]; }).filter(function (x) { return x[1] > 0; }).map(function (x) { return h('.pl', h('.nm', { text: C.P(x[0]).name, style: 'flex:1' }), h('.ov', { text: x[1] })); })))); });
    var mine = G.hist.filter(function (x) { return x.off === ME; }), bestP = {}; mine.forEach(function (x) { bestP[x.name] = (bestP[x.name] || 0) + x.pts; });
    var top = Object.keys(bestP).sort(function (x, y) { return bestP[y] - bestP[x]; })[0]; if (top && bestP[top] > 0) add(sc, h('.note', h('b', { text: 'Best call: ' }), top + ', ' + bestP[top] + ' points.'));
    if (G.mode === 'cpu') lsSet('sl2.game', null);
    foot(btn('Home', function () { ui.finalSfx = 0; leave(); }, '.side'), G.mode === 'cpu' ? btn('New game', function () { ui.finalSfx = 0; G = null; go('setup'); }, '.go') : null);
  };

  // ---------- a game with a friend: one shared record, each coach adds his call to it ----------
  var FB = { apiKey: 'AIzaSyASIwaxJLMKH_OrkbPwFTeAykEgccJzNZ8', authDomain: 'sideline-ba3b3.firebaseapp.com', databaseURL: 'https://sideline-ba3b3-default-rtdb.firebaseio.com', projectId: 'sideline-ba3b3', storageBucket: 'sideline-ba3b3.firebasestorage.app', messagingSenderId: '124150828119', appId: '1:124150828119:web:7baa6af5b83980fe492712' };
  var DOCV = 3;
  function db() { var fb = window.firebase; if (!fb || typeof fb.database !== 'function') return null; try { if (!(fb.apps && fb.apps.length)) fb.initializeApp(FB); return fb.database(); } catch (e) { return null; } }
  function refOf(code) { var d = db(); return d ? d.ref('rooms/t-' + code.toLowerCase() + '/g') : null; }
  function turns() { return ls('sl2.turns', []); }
  function keep(code, me) { var L = turns().filter(function (t) { return t.code !== code; }); L.unshift({ code: code, me: me }); lsSet('sl2.turns', L.slice(0, 6)); }
  function seen() { return ls('sl2.seen.' + net.code, {}); }
  function markSeen(k, v) { var s = seen(); s[k] = v; lsSet('sl2.seen.' + net.code, s); }
  function docStatus(d, me) {
    if (!d || d.v !== DOCV) return { txt: 'Old version', go: false }; var g = d.G;
    if (!g.joined) return { txt: 'Waiting for them to join', go: false };
    if (g.phase === 'final') return { txt: 'Final: ' + g.score[me] + ' to ' + g.score[1 - me], go: false };
    if (d.pend[me]) return { txt: 'Waiting on them', go: false };
    return { txt: g.phase === 'auction' ? 'Auction: your bids' : 'You ' + g.score[me] + ', them ' + g.score[1 - me] + ': your call', go: true };
  }
  function peek() {
    if (ui.peekAt && Date.now() - ui.peekAt < 15000) return; ui.peekAt = Date.now(); ui.peek = ui.peek || {};
    turns().forEach(function (t) { var r = refOf(t.code); if (!r) return; r.once('value').then(function (sn) { var d = null; try { d = JSON.parse(sn.val()); } catch (e) { d = null; } ui.peek[t.code] = d ? docStatus(d, t.me) : { txt: 'Not found', go: false }; if (V === 'home') render(); }).catch(function () { /* offline */ }); });
  }
  VIEWS.friend = function (sc, hud) {
    add(hud, backBtn(function () { go('home'); }), h('.ttl', { text: 'Game with a friend' }));
    var st = ui.fsetup = ui.fsetup || { n: 7 }, inp = h('input.txt', { placeholder: 'CODE', maxlength: 6, autocapitalize: 'characters', autocomplete: 'off' });
    add(sc, h('p', { text: 'Each coach makes his call when he has a minute. When both are in, the possession plays out and you each watch it when you next open the game.' }),
      h('.sec', h('h3', { text: 'Start one' }), h('.lab', { text: 'Possessions each' }), h('.seg', [5, 7, 10].map(function (n) { return h('button' + (st.n === n ? '.on' : ''), { text: String(n), onclick: function () { st.n = n; render(); } }); })),
        h('div', { style: 'margin-top:10px' }, btn('Start a game and get a code', function () { netCreate(st.n); }, '.go'))),
      h('.sec', h('h3', { text: 'Join one' }), h('.row', h('.grow', inp), btn('Join', function () { netOpen(inp.value, false); }, '.sm'))),
      ui.err ? h('.banner', { text: ui.err }) : null);
  };
  function netClose() { if (net.ref) { try { net.ref.off('value'); } catch (e) { /* fine */ } } net = { ref: null, code: '', busy: false, pend: [null, null], rep: null, hold: null, doc: null }; }
  function netCreate(n, tries) {
    var abc = 'ABCDEFGHJKLMNPQRSTUVWXYZ', code = '', i; for (i = 0; i < 4; i++) code += abc[Math.floor(Math.random() * abc.length)];
    var ref = refOf(code); if (!ref) { ui.err = 'Could not reach the game server. Check your connection.'; render(); return; }
    var seed = Math.floor(Math.random() * 1e9) + 1, g = newGame('friend', n, 0, seed); g.joined = false; g.auc = C.aucNew(seed);
    var doc = JSON.stringify({ v: DOCV, rev: 1, G: g, pend: [null, null], rep: null });
    ref.transaction(function (cur) { if (cur == null) return doc; return; }, function (err, ok) {
      if (err) { ui.err = 'Could not reach the game server. Check your connection.'; render(); return; }
      if (!ok) { if ((tries || 0) < 4) netCreate(n, (tries || 0) + 1); return; }
      keep(code, 0); netOpen(code, true);
    }, false);
  }
  function netOpen(code, created) {
    code = String(code || '').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 6); if (code.length < 4) { ui.err = 'Type the 4 letter game code.'; render(); return; }
    netClose(); var ref = refOf(code); if (!ref) { ui.err = 'Could not reach the game server. Check your connection.'; render(); return; }
    var known = turns().filter(function (t) { return t.code === code; })[0];
    net.ref = ref; net.code = code; ME = known ? known.me : 1; ui.err = ''; ui.perms = {}; ui.pid = null; ui.call = null; ui.bids = {}; G = null; V = 'lobby'; render(true);
    ref.on('value', function (sn) { var v = sn.val(), d = null; if (v == null) { if (!created) { ui.err = 'No game with code ' + code + '. Check the code.'; netClose(); go('friend'); } return; } try { d = JSON.parse(v); } catch (e) { return; } onDoc(d); },
      function () { ui.err = 'The game server refused the connection.'; netClose(); go('friend'); });
  }
  function netAct(fn) {
    if (net.busy || !net.ref) return; net.busy = true; render();
    net.ref.transaction(function (cur) { if (cur == null) return cur; var d; try { d = JSON.parse(cur); } catch (e) { return; } if (fn(d) === false) return; d.rev = (d.rev || 0) + 1; return JSON.stringify(d); },
      function (err) { net.busy = false; if (err) { ui.err = 'Could not save your move. Check your connection and try again.'; render(); } }, false);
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
    if (d.v !== DOCV) { ui.err = 'This game was started on a different version of Sideline.'; netClose(); go('friend'); return; }
    if (!force && (V === 'watch' || V === 'draw' || V === 'reveal' || V === 'teams' || $('#overlay').classList.contains('show'))) { net.hold = d; net.doc = d; return; }
    net.doc = d; net.pend = d.pend || [null, null]; net.rep = d.rep; net.busy = false; net.hold = null;
    var g = d.G, s = seen(), was = G; G = g; G.mode = 'friend';
    if (!turns().some(function (t) { return t.code === net.code; })) keep(net.code, ME);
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
    var url = location.origin + location.pathname + '?g=' + net.code;
    if (navigator.share) { navigator.share({ title: 'Sideline', text: txt, url: url }).catch(function () { /* closed */ }); return; }
    try { navigator.clipboard.writeText(txt + ' ' + url); ui.err = 'Link copied. Paste it into a message.'; } catch (e) { ui.err = 'Send them this link: ' + url; } render();
  }
  VIEWS.lobby = function (sc, hud) {
    add(hud, backBtn(function () { leave(); }), h('.ttl', { text: 'Game with a friend' }));
    add(sc, h('.hero', { style: 'text-align:center' }, h('.lab', { text: 'Game code' }), h('.code', { text: net.code }), h('p', { text: G ? 'Send this to the other coach. The auction opens when they join. You can close the app and come back.' : 'Opening the game…' })), ui.err ? h('.banner', { text: ui.err }) : null);
    if (G) foot(btn('Send the invite', function () { share('Play me in Sideline. Game code ' + net.code + '.'); }, '.go'));
  };
  function waitBox(title, note) {
    return h('div', h('.hero', { style: 'text-align:center;padding-top:30px' }, h('h2', { text: title }), h('p', { text: note })), ui.err ? h('.banner', { text: ui.err }) : null,
      h('div', { style: 'margin-top:16px' }, btn('Tell them it is their move', function () { share('Your move in Sideline, game ' + net.code + '.'); }, '.go')), h('div', { style: 'margin-top:10px' }, btn('Home', function () { leave(); })));
  }

  // ---------- start ----------
  window.__sl = { state: function () { return { V: V, G: G, ME: ME, pend: net.pend, code: net.code, busy: net.busy }; }, ui: ui, go: go, skip: function () { if (player) player.skip(); }, level: startLevel,
    lock: function () { lockBids(); }, pick: function (pid) { ui.pid = pid; render(); }, run: function () { submitOff(); }, setDef: function (c) { ui.call = c; submitDef(); }, next: function () { var a = ui.after; ui.after = null; if (a) a(); }, open: netOpen, create: netCreate };
  var gq = (location.search.match(/[?&]g=([A-Za-z]{4,6})/) || [])[1];
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { if (V !== 'watch' && V !== 'draw') render(); });
  if (gq) netOpen(gq, false); else render(true);
})();
