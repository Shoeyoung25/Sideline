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
    var sc = $('#screen'), hud = $('#hud'); sc.innerHTML = ''; hud.innerHTML = ''; closeSheet(true);
    var old = document.querySelector('.foot'); if (old) old.remove();
    (VIEWS[V] || VIEWS.home)(sc, hud);
    if (enter) { window.scrollTo(0, 0); sc.classList.add('enter'); setTimeout(function () { sc.classList.remove('enter'); }, 240); }
  }
  function foot() { var f = h('.foot', h('div')); for (var i = 0; i < arguments.length; i++) add(f.firstChild, arguments[i]); document.body.appendChild(f); return f; }
  function btn(txt, fn, cls) { return h('button.btn' + (cls || ''), { text: txt, onclick: fn }); }
  function sheet() { var o = $('#overlay'); o.innerHTML = ''; var s = h('.sheet'); for (var i = 0; i < arguments.length; i++) add(s, arguments[i]); o.appendChild(s); o.classList.add('show'); o.onclick = function (e) { if (e.target === o) closeSheet(); }; }
  function closeSheet(quiet) { var o = $('#overlay'); o.classList.remove('show'); o.innerHTML = ''; if (!quiet && net.hold) { var d = net.hold; net.hold = null; onDoc(d); } }
  function who(team) { return team === ME ? 'You' : G && G.mode === 'friend' ? 'Them' : 'CPU'; }
  function hudGame(hud, title, backFn) {
    add(hud, h('button.back', { text: '‹ ' + (G && G.mode === 'chal' ? 'Levels' : 'Home'), onclick: backFn || function () { leave(); } }));
    add(hud, h('.ttl', { text: title || '' }));
    if (G && G.mode !== 'chal' && G.teams) add(hud, h('.sc', h('small', { text: 'You' }), h('b.me', { text: G.score[ME] }), h('b.op', { text: G.score[1 - ME] }), h('small', { text: who(1 - ME) })));
  }
  function leave() { var chal = G && G.mode === 'chal'; if (G && G.mode === 'cpu') saveCpu(); if (net.ref) netClose(); G = null; go(chal ? 'levels' : 'home'); }

  // ---------- player bits ----------
  function ratingCls(v) { return v >= 88 ? '.hi' : v <= 62 ? '.lo' : ''; }
  function miniGrid(p) { return h('.mini', BB.CARD.map(function (c) { return h('i' + ratingCls(p.c[c[0]]), SHORT[c[0]], h('b', { text: p.c[c[0]] })); })); }
  var SHORT = { ins: 'Inside', sht: 'Shoot', hdl: 'Handle', vis: 'Vision', per: 'Perim', rmd: 'Rim D', rbd: 'Reb', spd: 'Speed', pwr: 'Str' };
  function traitTags(p) { return p.traits.map(function (t) { return h('span.tag', { text: BB.TRAIT[t].name }); }); }
  function playerLine(p, o) {
    o = o || {};
    return h('.pl', { onclick: o.onclick || function () { playerSheet(p); } }, o.lead || null,
      h('.grow', { style: 'flex:1;min-width:0' }, h('.nm', { text: p.name }), h('.meta', { text: p.pos + ' · ' + C.ftin(p.r.hgt) + (o.meta ? ' · ' + o.meta : '') }), p.traits.length ? h('div', traitTags(p)) : null, o.mini ? miniGrid(p) : null),
      o.tail || h('.ov', { text: p.r.ovr }));
  }
  function playerSheet(p) {
    sheet(h('.row', h('.grow', h('h2', { text: p.name }), h('.muted.small', { text: p.pos + ' · ' + C.ftin(p.r.hgt) + ' · ' + p.team })), h('.big', { text: p.r.ovr, style: 'font-size:44px' })),
      h('.bars', BB.CARD.map(function (c) { var v = p.c[c[0]]; return [h('.lab', { text: c[1] }), h('.t', h('i' + ratingCls(v), { style: 'width:' + Math.max(4, (v - 40) / 59 * 100) + '%' })), h('.v', { text: v })]; })),
      p.traits.length ? h('.sec', p.traits.map(function (t) { return h('p', h('span.tag', { text: BB.TRAIT[t].name }), h('span.small', { text: BB.TRAIT[t].note })); })) : h('p.muted.small', { text: 'No traits. A solid player without a signature skill.', style: 'margin-top:12px' }),
      h('div', { style: 'margin-top:14px' }, btn('Close', function () { closeSheet(); })));
  }

  // ---------- home ----------
  function prog() { var o = ls('sideline.prog', {}); return o && typeof o === 'object' ? o : {}; }
  function unlocked(L) { var i = BB.LEVELS.indexOf(L); return i <= 0 || !!prog()[BB.LEVELS[i - 1].id]; }
  function starRow(n) { return h('.stars', [1, 2, 3].map(function (i) { return i <= n ? h('b', { text: '★' }) : '☆'; })); }
  var VIEWS = {};
  VIEWS.home = function (sc) {
    var pr = prog(), cleared = Object.keys(pr).length, stars = 0, k; for (k in pr) stars += pr[k];
    var saved = ls('sl2.game', null), turns = ls('sl2.turns', []);
    add(sc, h('.hero', h('h1', h('span.under', { text: 'Sideline' })), h('p', { text: 'Draw it up. Watch it run.' })));
    if (saved && saved.teams) add(sc, h('.box.tap.on', { onclick: function () { resumeCpu(); } }, h('h3', { text: 'Pick up your game' }), h('p.small.muted', { text: saved.phase === 'auction' ? 'The auction is still open.' : 'You ' + saved.score[0] + ', CPU ' + saved.score[1] + ' · possession ' + Math.min(saved.pos + 1, saved.total) + ' of ' + saved.total })));
    if (turns.length) { add(sc, h('.sec', h('h3', { text: 'Games with friends' }), h('.box', turns.map(function (t) { var st = (ui.peek || {})[t.code]; return h('.pl', { onclick: function () { netOpen(t.code, false); } }, h('.grow', { style: 'flex:1' }, h('.nm', { text: t.code }), h('.meta', { text: st ? st.txt : 'Checking…' })), st && st.go ? h('span.tag', { text: 'your move' }) : null); })))); peek(); }
    function mode(n, title, note, fn) { return h('.box.tap', { onclick: fn }, h('.mode', h('.n', { text: n }), h('.grow', h('h3', { text: title }), h('p', { text: note })))); }
    add(sc, h('.sec', mode('1', 'Challenges', cleared ? cleared + ' of ' + BB.LEVELS.length + ' cleared · ' + stars + ' stars' : 'One defense, one goal, a few tries. Start here.', function () { go('levels'); }),
      mode('2', 'Game against the computer', 'Build a team with $20, then trade possessions.', function () { ui.setup = ui.setup || { lvl: 1, n: 7, teams: 'auction' }; go('setup'); }),
      mode('3', 'Game with a friend', 'Turn-based. Make your call when you have a minute.', function () { go('friend'); })));
    add(sc, h('.row', { style: 'margin-top:18px;justify-content:center' }, btn('How it works', howSheet, '.plain.sm'), btn('Players', poolSheet, '.plain.sm'), btn(ls('sideline.sound', true) ? 'Sound: on' : 'Sound: off', function () { lsSet('sideline.sound', !ls('sideline.sound', true)); render(); }, '.plain.sm')));
    add(sc, h('p.muted.small', { text: 'Build ' + (window.SIDELINE_BUILD || 'dev'), style: 'text-align:center;margin-top:8px;opacity:.6' }));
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
    add(hud, h('button.back', { text: '‹ Home', onclick: function () { go('home'); } }), h('.ttl', { text: 'Challenges' }));
    var pr = prog(), nextId = null; BB.LEVELS.forEach(function (L) { if (!nextId && !pr[L.id]) nextId = L.id; });
    BB.CHAPTERS.forEach(function (ch) {
      add(sc, h('.sec', h('h2', h('span.under', { text: ch.name })), h('p.muted.small', { text: ch.note }),
        BB.LEVELS.filter(function (L) { return L.ch === ch.n; }).map(function (L) {
          return h('.lv' + (unlocked(L) ? '' : '.lock') + (L.id === nextId ? '.next' : ''), { onclick: function () { startLevel(L.id); } }, h('.num', { text: L.id }),
            h('.nm', L.name, h('small', { text: goalLine(L) + ' · ' + L.tries + ' tries' })), starRow(pr[L.id] || 0));
        })));
    });
  };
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
    add(hud, h('button.back', { text: '‹ Home', onclick: function () { go('home'); } }), h('.ttl', { text: 'New game' }));
    function seg(key, opts) { return h('.seg', opts.map(function (o) { return h('button' + (st[key] === o[0] ? '.on' : ''), { text: o[1], onclick: function () { st[key] = o[0]; render(); } }); })); }
    add(sc, h('.sec', h('h3', { text: 'The other coach' }), seg('lvl', [[0, 'Easy'], [1, 'Normal'], [2, 'Hard']]),
      h('p.muted.small', { text: st.lvl === 0 ? 'Calls plays at random and always plays you straight up.' : st.lvl === 1 ? 'Sets real matchups and changes its defense to fit your team.' : 'Hunts its best mismatch, remembers what you run, and takes your hot hand away.' })),
      h('.sec', h('h3', { text: 'Possessions each' }), seg('n', [[5, '5'], [7, '7'], [10, '10']]), h('p.muted.small', { text: st.n === 5 ? 'About 5 minutes.' : st.n === 7 ? 'About 8 minutes.' : 'About 12 minutes.' })),
      h('.sec', h('h3', { text: 'Your team' }), seg('teams', [['auction', 'Auction'], ['deal', 'Deal me a team']]),
        h('p.muted.small', { text: st.teams === 'auction' ? 'You and the computer each get $20 and five spots. A block of players goes up and you bid in secret.' : 'Two fair random teams. Straight to the game.' })));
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
    hudGame(hud, 'Auction · round ' + Math.min(A.round, C.ROUNDS) + ' of ' + C.ROUNDS, function () { leave(); });
    if (G.mode === 'friend' && net.pend[ME]) { add(sc, waitBox('Your bids are in.', 'When the other coach locks in, the bids are opened.')); return; }
    add(sc, h('.row', { style: 'margin-top:4px' }, h('.grow', h('.cash', { text: '$' + (A.cash[ME] - sum) }), h('.lab', { text: 'left to bid' })), h('div', { style: 'text-align:right' }, h('div', { text: open + ' open spot' + (open === 1 ? '' : 's'), style: 'font-weight:700;font-size:16px' }), h('.lab', { text: who(1 - ME) + ' has $' + A.cash[1 - ME] + ', ' + (5 - A.own[1 - ME].length) + ' open' }))));
    if (A.round === 1) add(sc, h('.note', h('b', { text: 'Secret bids. ' }), 'High bid gets the player and pays. Lose and you keep your money. After round ' + C.ROUNDS + ', empty spots get walk-ons and leftover cash is worth nothing.'));
    if (A.own[ME].length) add(sc, h('.sec', h('h3', { text: 'Yours so far' }), h('div', A.own[ME].map(function (pid) { return h('span.tag.ink', { text: tag(pid) }); }))));
    add(sc, h('.sec', h('h3', { text: 'On the block' }), h('.box', C.aucOpen(A).map(function (pid) {
      var p = C.P(pid), b = bids[pid] || 0;
      function set(v) { v = Math.max(0, v); var t = {}; for (var q in bids) t[q] = bids[q]; t[pid] = v; if (!v) delete t[pid]; var err = C.aucCheck(A, ME, t); if (err && v > b) { ui.err = err; render(); return; } ui.err = ''; ui.bids = t; render(); }
      return h('.lot', playerLine(p, { meta: p.r.ovr + ' overall', tail: h('.bid', h('button', { text: '−', onclick: function (e) { e.stopPropagation(); set(b - 1); } }), h('b' + (b ? '' : '.zero'), { text: '$' + b }), h('button', { text: '+', onclick: function (e) { e.stopPropagation(); set(b + 1); } })) }), miniGrid(p));
    }))));
    if (ui.err) add(sc, h('.banner', { text: ui.err }));
    foot(btn(n ? 'Lock in ' + n + ' bid' + (n === 1 ? '' : 's') + ' ($' + sum + ')' : 'Bid on nobody this round', function () { lockBids(); }, '.go'));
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
    add(sc, h('h2', { text: res.length ? 'Round ' + (A.round - 1) + ': sold' : 'Round ' + (A.round - 1) + ': nobody bid', style: 'margin-top:6px' }));
    add(sc, h('.box', res.length ? res.map(function (r, i) {
      var p = C.P(r.id), mine = r.to === ME;
      return h('.pl.pop', { style: 'animation-delay:' + (i * 0.12) + 's;animation-fill-mode:backwards', onclick: function () { playerSheet(p); } }, h('.grow', { style: 'flex:1' }, h('.nm', { text: p.name }),
        h('.meta', { text: 'You $' + r.b[ME] + ' · ' + who(1 - ME) + ' $' + r.b[1 - ME] + (r.tie ? ' · tie, coin flip' : '') })), h('span.tag' + (mine ? '' : '.bad'), { text: mine ? 'yours' : 'theirs' }));
    }) : h('p.muted', { text: 'No bids from either coach.' })));
    if (A.done && A.fill && (A.fill[0].length || A.fill[1].length)) add(sc, h('.note', h('b', { text: 'Walk-ons. ' }), [0, 1].filter(function (t) { return A.fill[t].length; }).map(function (t) { return (t === ME ? 'You get ' : who(t) + ' gets ') + A.fill[t].map(tag).join(', ') + '. '; })));
    if (G.mode === 'friend') markSeen('auc', A.round);
    foot(btn(A.done ? 'See the teams' : 'Round ' + A.round, function () { go(A.done ? 'teams' : 'auction'); }, '.go'));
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

  // ---------- offense: the play and who runs it ----------
  function myPlays() { return ls('sl2.plays', []); }
  function allPlays() { return C.PLAYS.concat(myPlays()); }
  function findPlay(pid) { return allPlays().filter(function (p) { return p.id === pid; })[0] || C.PLAYS[0]; }
  function permFor(p) { if (!ui.perms[p.id]) ui.perms[p.id] = C.ROLES[p.id] ? C.fitPerm(p.id, G.teams[ME]) : [0, 1, 2, 3, 4]; return ui.perms[p.id]; }
  function situation() {
    if (G.mode === 'chal') { var L = chalL(); return 'Try ' + (G.chal.used + 1) + ' of ' + L.tries + (L.stages.length > 1 ? ' · step ' + (G.chal.stage + 1) + ' of ' + L.stages.length : ''); }
    var mine = Math.floor(G.pos / 2) + 1, ot = G.total > G.n * 2;
    return (ot ? 'Overtime' : 'Possession ' + Math.min(mine, G.n) + ' of ' + G.n) + (G.total - G.pos <= 2 && !ot ? ' · last one' : '');
  }
  function lastLine() { // what just happened, in one handwritten line
    var hst = G.hist[G.hist.length - 1]; if (!hst || G.mode === 'chal') return null;
    return h('p.small.muted', { style: 'margin-top:4px', text: 'Last: ' + who(hst.off) + (hst.pts ? ' scored ' + hst.pts : ' came up empty') + (hst.off !== ME ? ' with ' + (hst.name || 'a play') + '.' : ' against ' + (hst.dtxt || 'their defense') + '.') });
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
  VIEWS.off = function (sc, hud) {
    var plays = allPlays(), chal = G.mode === 'chal'; if (!ui.pid || !plays.some(function (p) { return p.id === ui.pid; })) ui.pid = plays[0].id;
    var base = findPlay(ui.pid), perm = permFor(base), ids = G.teams[ME], names = perm.map(function (s) { return tag(ids[s]); }), roles = C.ROLES[base.id] || [], mineHist = G.hist.filter(function (x) { return x.off === ME; });
    hudGame(hud, chal ? chalL().id + ' ' + chalL().name : 'Your ball');
    if (G.mode === 'friend' && net.pend[ME]) { add(sc, waitBox('Your play is in.', 'When the other coach sets a defense, it plays out. Come back any time to watch.')); return; }
    add(sc, h('.row', h('.grow', h('h2', { text: chal ? BB.goalText(chalL().stages[G.chal.stage].goal, ids.map(tag)) : 'Call a play' }), h('.lab', { text: situation() }), lastLine())));
    if (chal) {
      var st = chalL().stages[G.chal.stage], shown = Math.min(st.clues.length, 1 + G.chal.miss);
      if (G.chal.last) add(sc, h('.banner', { style: 'color:' + (G.chal.last.ok ? 'var(--green)' : 'var(--red)'), text: G.chal.last.ok ? 'That worked. Next step: the defense changes.' : 'Not what you needed. A new clue is up.' }));
      st.clues.slice(0, shown).forEach(function (c, i) { add(sc, h('.note' + (i % 2 ? '.blue' : ''), h('b', { text: 'Scout: ' }), c)); });
      if (shown < st.clues.length) add(sc, h('p.muted.small', { text: (st.clues.length - shown) + ' more clue' + (st.clues.length - shown === 1 ? '' : 's') + ' if this try misses.', style: 'margin:8px 4px 0' }));
    }
    // the playbook
    var strip = h('.plays', plays.map(function (p) {
      var n = 0; mineHist.slice(-3).forEach(function (x) { if (x.pid === p.id) n++; });
      var c2 = h('canvas'), card = h('.pc' + (p.id === ui.pid ? '.on' : ''), { onclick: function () { ui.pid = p.id; ui.swapA = null; ui.keepScroll = strip.scrollLeft; render(); } }, c2, h('b', { text: p.name }), n && !chal ? h('.seen', { text: n > 1 ? 'they know it' : 'seen it' }) : null);
      setTimeout(function () { B.diagram(c2, B.compile(p, true), 114, { small: true, depth: 33 }); }, 0); return card;
    }), h('.pc.new', { onclick: function () { openDraw(null); } }, h('i', { text: '+' }), h('b', { text: 'Draw a play' })));
    add(sc, h('.sec', { style: 'margin-top:12px' }, strip)); if (ui.keepScroll) { var ks = ui.keepScroll; ui.keepScroll = 0; setTimeout(function () { strip.scrollLeft = ks; }, 0); }
    var cv = h('canvas'), wrap = h('.cvwrap', cv); add(sc, wrap);
    var shown = B.compile(base, true), hi = {}; if (ui.swapA != null) hi[ui.swapA] = '#e8731a';
    setTimeout(function () {
      var Vw = B.diagram(cv, shown, wrap.clientWidth || 340, { nums: perm.map(function (s) { return s + 1; }), names: names, defs: chal ? chalDefs(base, perm) : null, hi: hi });
      cv.onclick = function (e) { // tap two players to swap who stands where
        var r = cv.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top, best = -1, bd = Vw.s * 3.2;
        base.setup.forEach(function (q, k) { var d = Math.hypot(Vw.X(q[0]) - x, Vw.Y(q[1]) - y); if (d < bd) { bd = d; best = k; } });
        if (best < 0) { ui.swapA = null; render(); return; }
        if (ui.swapA == null) ui.swapA = best; else { if (ui.swapA !== best) { var np = perm.slice(), t = np[ui.swapA]; np[ui.swapA] = np[best]; np[best] = t; ui.perms[base.id] = np; } ui.swapA = null; }
        ui.keepScroll = strip.scrollLeft; render();
      };
    }, 0);
    add(sc, h('.row', { style: 'margin-top:12px' }, h('.grow', h('h3', { text: base.name }), h('p.small.muted', { text: (base.note || 'Your own play.') + ' Tap two players on the board to swap them.', style: 'margin:0' })), base.mine ? h('div', btn('Edit', function () { openDraw(base); }, '.sm')) : null));
    // who runs it
    var theirLast = G.calls && G.calls[1 - ME] && G.calls[1 - ME].length ? G.calls[1 - ME][G.calls[1 - ME].length - 1] : null;
    if (roles.length) add(sc, h('.box', roles.map(function (ro) {
      var slot = perm[ro[0]], p = C.P(ids[slot]), edges = [];
      var dj = theirLast && theirLast.match ? theirLast.match.indexOf(slot) : slot, d = C.P(G.teams[1 - ME][dj < 0 ? slot : dj]);
      edges = C.edge(p, d).map(function (e) { return h('span.tag' + (e[1] > 0 ? '' : '.bad'), { text: e[1] > 0 ? e[0] + ' than ' + d.tag : e[0] === 'smaller' ? 'smaller than ' + d.tag : d.tag + ' has him' }); });
      if (!edges.length) edges = [h('span.small.muted', { text: 'on him: ' + d.tag })];
      return h('.pl', { onclick: function () { pickRole(base, ro); } }, h('span.mag', { text: slot + 1 }), h('.grow', { style: 'flex:1;min-width:0' }, h('.lab', { text: ro[1] }), h('.nm', { text: p.name }), h('div', edges)), h('span.btn.sm', { text: 'Change' }));
    })));
    if (theirLast && !chal) add(sc, h('p.small.muted', { text: 'Their last defense: ' + C.callText(theirLast, ids) + '.' }));
    foot(btn('Run it', function () { submitOff(); }, '.go'));
  };
  function pickRole(base, ro) {
    var ids = G.teams[ME], perm = permFor(base);
    sheet(h('h2', { text: ro[1] }), h('p.muted.small', { text: 'Who does this job in ' + base.name + '?' }),
      h('div', ids.map(function (pid, slot) { var p = C.P(pid); return playerLine(p, { mini: true, lead: h('span.mag' + (perm[ro[0]] === slot ? '' : '.ghost'), { text: slot + 1 }), onclick: function () { ui.perms[base.id] = C.swapPerm(perm, ro[0], slot); closeSheet(true); render(); } }); })));
  }
  function pickOf(base) { // the play as the engine and the record need it
    var perm = permFor(base), ids = G.teams[ME], play = C.remap(B.compile(base), perm), roles = (C.ROLES[base.id] || []).map(function (ro) { return tag(ids[perm[ro[0]]]); }).join(', ');
    return { play: play, pid: base.id, kind: C.kindOf(base), name: base.name + (roles ? ' (' + roles + ')' : '') };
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
  function openDraw(play) {
    var mine = myPlays();
    ui.draw = play ? clone(play) : { id: 'u' + Date.now().toString(36), name: 'My play ' + (mine.length + 1), mine: true, setup: clone(BB.FORM['5 out']), ball: 0, beats: [] };
    ui.drawStep = 0; go('draw');
  }
  VIEWS.draw = function (sc, hud) {
    var p = ui.draw, ids = G.teams[ME], names = ids.map(tag), ed = null;
    add(hud, h('button.back', { text: '‹ Cancel', onclick: function () { go('off'); } }), h('.ttl', { text: 'Draw a play' }));
    var nameIn = h('input.txt', { value: p.name, maxlength: 22, style: 'font-size:16px;letter-spacing:0;text-transform:none;font-weight:600', oninput: function () { p.name = this.value; } });
    var stepsEl = h('.steps'), cv = h('canvas'), wrap = h('.cvwrap', cv), say = h('p', { style: 'min-height:42px;margin:10px 0 0;font-weight:500' }), ctxEl = h('div', { style: 'min-height:46px' }), finEl = h('div'), formEl = h('div'), hint = h('p.small.muted', { style: 'margin-top:10px' });
    function chip(txt, on, fn) { return h('button' + (on ? '.on' : ''), { text: txt, onclick: fn }); }
    function refresh(api) {
      var k = api.step(), a = api.sel(); ui.drawStep = k; stepsEl.innerHTML = ''; ctxEl.innerHTML = ''; finEl.innerHTML = ''; formEl.innerHTML = '';
      add(stepsEl, chip('Start', k === 0, function () { ed.go(0); }));
      p.beats.forEach(function (b, i) { add(stepsEl, chip('Step ' + (i + 1), k === i + 1, function () { ed.go(i + 1); })); });
      if (p.beats.length < 5) add(stepsEl, h('button.add', { text: p.beats.length ? '+ Step' : '+ First step', onclick: function () { ed.add(); } }));
      if (k === 0) {
        say.textContent = names[p.ball || 0] + ' starts with the ball.';
        hint.textContent = 'Drag players to their starting spots. Tap one to give him the ball. Then add the first step.';
        add(formEl, h('.lab', { text: 'Start from a formation', style: 'margin-top:10px' }), h('.steps', { style: 'margin-top:6px' }, Object.keys(BB.FORM).map(function (f) { return chip(f, false, function () { p.setup = clone(BB.FORM[f]); ed.go(0); }); })));
      } else {
        say.textContent = B.say(p, k - 1, names) || 'Nothing in this step yet.';
        hint.textContent = 'Drag from a player to draw his move. Off the ball: a cut, or drag onto the man with the ball for a handoff. With the ball: drag onto a teammate to pass, anywhere else to drive. Everything in one step happens together, and screens are set first.';
        if (a) add(ctxEl, h('.steps', h('span.lab', { text: names[a.k === 'ho' ? a.to : a.s] + ':' }), a.k === 'mv' || a.k === 'scr' ? [chip('Cut', a.k === 'mv', function () { ed.kind('mv'); }), chip('Screen', a.k === 'scr', function () { ed.kind('scr'); })] : null, chip('Erase', false, function () { ed.erase(); })));
        else add(ctxEl, h('.steps', !p.beats[k - 1].length ? chip('Remove this step', false, function () { ed.removeStep(); }) : h('span.lab', { text: 'Tap a player to change or erase his move.' })));
      }
      if (p.beats.length) { var fin = p.fin || 'read';
        add(finEl, h('.lab', { text: 'When the play ends, ' + names[ed.endHolder()], style: 'margin-top:12px' }), h('.seg', { style: 'margin-top:6px' }, [['read', 'Reads it'], ['shoot', 'Shoots'], ['rim', 'Goes to the rim']].map(function (o) { return h('button' + (fin === o[0] ? '.on' : ''), { text: o[1], onclick: function () { p.fin = o[0]; ed.draw(); refresh(ed); } }); })),
          h('p.small.muted', { text: fin === 'read' ? 'He takes what the defense gives: shot, drive or the open man.' : fin === 'shoot' ? 'A shot the play was drawn for is taken in rhythm and goes in more often. If he is smothered, the play breaks down.' : 'He attacks the basket and finishes if it is there.' })); }
    }
    add(sc, nameIn, wrap, stepsEl, say, ctxEl, formEl, finEl, hint,
      h('.legend', ['cut', 'pass', 'drv', 'scr'].map(function (kd) { var c = h('canvas'); setTimeout(function () { c.width = 120; c.height = 28; c.style.width = '60px'; c.style.height = '14px'; var x = c.getContext('2d'); x.scale(2, 2); strokeOn(x, null, kd); }, 0); return h('span', c, kd === 'cut' ? 'cut' : kd === 'pass' ? 'pass' : kd === 'drv' ? 'dribble' : 'screen'); })));
    setTimeout(function () { ed = B.editor(cv, p, { step: ui.drawStep, nums: [1, 2, 3, 4, 5], names: names, defs: G.mode === 'chal' ? chalDefs(p, [0, 1, 2, 3, 4]) : null, onChange: refresh }); refresh(ed); ui.ed = ed; }, 0);
    var isOld = myPlays().some(function (q) { return q.id === p.id; });
    foot(isOld ? btn('Delete', function () { lsSet('sl2.plays', myPlays().filter(function (q) { return q.id !== p.id; })); ui.pid = null; go('off'); }, '.side') : null,
      btn('Walk through', function () { if (ed) ed.walk(); }, '.side'),
      btn('Save', function () {
        var c = B.clean(p); if (!c.beats.length) { hint.textContent = 'Nothing to save yet. Add the first step and draw a move.'; hint.style.color = 'var(--red)'; return; }
        c.mine = true; c.note = ''; c.name = (c.name || '').trim() || 'My play'; var L = myPlays().filter(function (q) { return q.id !== c.id; }); L.push(c); lsSet('sl2.plays', L.slice(-8)); ui.pid = c.id; delete ui.perms[c.id]; go('off');
      }, '.go'));
  };

  // ---------- defense: matchups, a scheme, one man to take away ----------
  function defaultCall() { var mine = G.calls && G.calls[ME] && G.calls[ME].length ? G.calls[ME][G.calls[ME].length - 1] : null; return mine ? clone(mine) : { sch: 'man', match: C.bestMatch(G.teams[ME], G.teams[1 - ME]), focus: null }; }
  VIEWS.def = function (sc, hud) {
    if (!ui.call) ui.call = defaultCall();
    var call = ui.call, mine = G.teams[ME], theirs = G.teams[1 - ME];
    hudGame(hud, 'Their ball');
    if (G.mode === 'friend' && net.pend[ME]) { add(sc, waitBox('Your defense is set.', 'When the other coach calls a play, it plays out. Come back any time to watch.')); return; }
    add(sc, h('h2', { text: 'Set your defense' }), h('.lab', { text: situation() }), lastLine());
    // scheme
    var cur = C.SCHEMES.filter(function (x) { return x.id === call.sch; })[0];
    add(sc, h('.sec', h('h3', { text: 'Scheme' }), h('.seg', C.SCHEMES.map(function (s) { return h('button' + (call.sch === s.id ? '.on' : ''), { text: s.name, onclick: function () { call.sch = s.id; render(); } }); })),
      h('p.small', { text: cur.note, style: 'margin:8px 2px 0;min-height:40px' })));
    // matchups and focus
    var zone = call.sch === 'zone';
    add(sc, h('.sec', h('.row', h('h3.grow', { text: zone ? 'Their five' : 'Who guards who' }), zone ? null : btn('Best fit', function () { call.match = C.bestMatch(mine, theirs); ui.swap = null; render(); }, '.sm')),
      h('p.small.muted', { text: zone ? 'In a zone your players guard areas, small up top, big by the rim.' : 'Tap two of your players to swap them. Tap one of theirs to take him away.' }),
      h('.box', theirs.map(function (opid, os) {
        var o = C.P(opid), dj = call.match.indexOf(os), d = C.P(mine[dj]), f = call.focus && call.focus.s === os && !zone ? call.focus : null, best = BB.CARD.slice(0, 4).map(function (c) { return [c[1], o.c[c[0]]]; }).sort(function (a, b) { return b[1] - a[1]; }).slice(0, 2);
        return h('.pl', { style: 'align-items:flex-start' },
          h('div', { style: 'flex:1.15;min-width:0', onclick: function () { if (zone) playerSheet(o); else focusSheet(os); } }, h('.row', { style: 'gap:6px' }, h('span.mag.red.sm', { text: os + 1 }), h('.nm', { text: o.tag })),
            h('.meta', { text: C.ftin(o.r.hgt) + ' · ' + best.map(function (b) { return b[0] + ' ' + b[1]; }).join(' · ') }), h('div', traitTags(o), f ? h('span.tag.bad', { text: f.k === 'dbl' ? 'double' : f.k === 'deny' ? 'deny' : 'sag off' }) : null)),
          zone ? null : h('div', { style: 'flex:1;min-width:0;text-align:right', onclick: function () { if (ui.swap == null) ui.swap = dj; else { if (ui.swap !== dj) { var t = call.match[ui.swap]; call.match[ui.swap] = call.match[dj]; call.match[dj] = t; } ui.swap = null; } render(); } },
            h('.row', { style: 'gap:6px;justify-content:flex-end' }, h('.nm', { text: d.tag, style: ui.swap === dj ? 'color:var(--blue);text-decoration:underline' : '' }), h('span.mag.sm', { text: dj + 1 })),
            h('.meta', { text: C.ftin(d.r.hgt) + ' · Perim ' + d.c.per + ' · Rim ' + d.c.rmd }), h('div', C.edge(o, d).map(function (e) { return h('span.tag' + (e[1] > 0 ? '.bad' : ''), { text: e[1] > 0 ? 'he is ' + e[0] : e[0] === 'locked up' ? 'has him' : 'bigger than him', style: 'margin:0 0 0 8px' }); }))));
      }))));
    foot(btn('Set it', function () { submitDef(); }, '.go'));
  };
  function focusSheet(os) {
    var o = C.P(G.teams[1 - ME][os]), call = ui.call, cur = call.focus && call.focus.s === os ? call.focus.k : '';
    sheet(h('h2', { text: o.name }), h('.small.muted', { text: 'You can take away one of their players. Everything you send at him comes from somewhere else.' }), miniGrid(o), h('div', { style: 'margin-top:6px' }, traitTags(o)),
      C.FOCUS.map(function (f) { return h('.box.tap' + (cur === f.id ? '.on' : ''), { onclick: function () { call.focus = { k: f.id, s: os }; closeSheet(true); render(); } }, h('h3', { text: f.name }), h('p.small.muted', { text: f.note, style: 'margin:2px 0 0' })); }),
      h('.box.tap' + (cur ? '' : '.on'), { onclick: function () { if (cur) call.focus = null; closeSheet(true); render(); } }, h('h3', { text: 'Play him straight' })),
      h('div', { style: 'margin-top:12px' }, btn('His full card', function () { playerSheet(o); }, '.plain')));
  }
  function submitDef() {
    var call = clone(ui.call), seed = Math.floor(Math.random() * 1e9) + 1; ui.swap = null; if (call.sch === 'zone') call.focus = null;
    if (G.mode === 'friend') { netAct(function (d) { return docPlan(d, ME, { call: call }, seed); }); return; }
    var ai = C.aiOff(G, 1, G.lvl, C.rng(seed), G.calls[0]), ids = G.teams[1], roles = (C.ROLES[ai.base.id] || []).map(function (ro) { return tag(ids[ai.perm[ro[0]]]); }).join(', ');
    var rep = playOut(G, { play: ai.play, pid: ai.base.id, kind: C.KIND[ai.base.id], name: ai.base.name + (roles ? ' (' + roles + ')' : '') }, call, seed); saveCpu(); watch(rep, afterWatch);
  }

  // ---------- playing a possession out ----------
  function playOut(g, pick, call, seed, opt) {
    opt = opt || {};
    g.clutch = !!g.total && g.pos >= g.total - 2 && Math.abs(g.score[0] - g.score[1]) <= 5;
    var res = C.run(g, C.offPlan(pick.play, g, opt.noRead), opt.pd || C.defPlan(call), seed, opt), dtxt = call ? C.callText(call, g.teams[g.off]) : '';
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
  function shotLine(rep) {
    var r = rep.res, s = r.shot, ids = G.teams[0].concat(G.teams[1]), out = [];
    if (r.why) out.push('The play broke down: ' + r.why + '.');
    if (r.type === 'to') out.push((r.label || 'Turnover') + '.');
    else if (s) { var three = s.type === 'three', q = three ? (s.pm >= 42 ? 'a great look' : s.pm >= 35 ? 'a good look' : s.pm >= 29 ? 'a tough shot' : 'a bad shot') : (s.pm >= 62 ? 'a great look' : s.pm >= 50 ? 'a good look' : s.pm >= 40 ? 'a tough shot' : 'a bad shot');
      out.push(tag(ids[r.who]) + (s.foul ? ' was fouled ' : ' took ') + (s.foul ? (s.type === 'three' ? 'on a three' : s.type === 'rim' ? 'at the rim' : 'on the shot') : q + (s.type === 'three' ? ' from three' : s.type === 'rim' ? ' at the rim' : s.type === 'short' ? ' in the paint' : ' from mid-range')) + (s.foul ? '' : ', ' + s.pm + '%') + (s.d1 >= 6 ? ', wide open.' : s.by ? ', ' + s.by + ' on him.' : '.')); }
    return out.join(' ');
  }
  VIEWS.watch = function (sc, hud) {
    var rep = ui.rep, r = rep.res, ids = G.teams[0].concat(G.teams[1]), names = ids.map(tag), fast = ls('sl2.fast', false), mineOff = rep.off === ME;
    hudGame(hud, mineOff ? 'Your ball' : 'Their ball');
    var hs = $('#hud .sc'); if (hs && G.mode !== 'chal') { hs.querySelector('.me').textContent = rep.pre[ME]; hs.querySelector('.op').textContent = rep.pre[1 - ME]; }
    var cv = h('canvas'), clock = h('.clock'), wrap = h('.cvwrap', cv, clock), pbp = h('.pbp'), lines = [];
    add(sc, h('p', { style: 'font-weight:600;margin:0', text: (mineOff ? 'You: ' : who(rep.off) + ': ') + rep.pname + (rep.dtxt && G.mode !== 'chal' ? '  vs  ' + rep.dtxt : '') }), wrap, pbp);
    function showLog() { pbp.innerHTML = ''; lines.slice(-2).forEach(function (l, i, a) { add(pbp, h('div' + (i < a.length - 1 ? '.old' : ''), { text: l })); }); }
    function finish() {
      var good = (r.pts > 0) === mineOff, txt = r.pts > 0 ? '+' + r.pts : r.type === 'to' ? (r.label === 'Steal' ? 'Stolen' : r.label === 'Shot clock' ? 'No shot' : 'Turnover') : 'No good';
      add(wrap, h('.scrawl.pop' + (good ? '.good' : '.bad'), { text: txt })); sfx(good ? 'good' : 'bad');
      if (hs && G.mode !== 'chal') { hs.querySelector('.me').textContent = rep.pre[ME] + (mineOff ? r.pts : 0); hs.querySelector('.op').textContent = rep.pre[1 - ME] + (mineOff ? 0 : r.pts); }
      var sl = shotLine(rep); if (sl) add(sc, h('.note' + (good ? '.blue' : '.pink'), sl));
      var f = document.querySelector('.foot'); if (f) f.remove();
      foot(btn('Again', function () { render(); }, '.side'), btn(G.mode === 'chal' ? 'Continue' : G.phase === 'final' && G.mode !== 'friend' ? 'Final score' : 'Next', function () { var a = ui.after; ui.after = null; if (a) a(); }, '.go'));
    }
    foot(btn(fast ? 'Speed: fast' : 'Speed: normal', function () { fast = !fast; lsSet('sl2.fast', fast); this.textContent = fast ? 'Speed: fast' : 'Speed: normal'; if (player) player.speed(fast ? 2.2 : 1); }, '.side'), btn('Skip to the result', function () { if (player) player.skip(); }));
    setTimeout(function () {
      player = B.player(cv, { frames: r.frames, log: r.log, off: rep.off }, { names: names, mine: ME, speed: fast ? 2.2 : 1, trait: function (i, code) { var p = C.P(ids[i]); return (p.r.tn && p.r.tn[E.BADGE_IDS[code - 30]]) || ''; } },
        { log: function (t) { lines.push(t); showLog(); }, clock: function (s) { clock.textContent = Math.max(0, Math.ceil(s)); }, done: finish });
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
    add(hud, h('button.back', { text: '‹ Home', onclick: function () { go('home'); } }), h('.ttl', { text: 'Game with a friend' }));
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
    add(hud, h('button.back', { text: '‹ Home', onclick: function () { leave(); } }), h('.ttl', { text: 'Game with a friend' }));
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
