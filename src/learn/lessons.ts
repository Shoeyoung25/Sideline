// @ts-nocheck
// Copyright (c) 2026 Shuyang Fei. All rights reserved. Not licensed for use, copying or distribution; see LICENSE.
/* Sideline lessons: short walk-throughs on the real screens, with a coach's note pointing at the thing to tap.
   Each lesson starts a practice game (nothing is saved or counted) or opens a screen, then steps through it.

   A step is { t, say, doit, wait, next, enter, v }:
     t      where to point: a CSS selector, or function (q) returning an element. q.css(sel), q.dk(label), q.sec(heading), q.chip(text).
            Missing targets are fine: the note shows without a ring (tests/learn.js still flags them, so a renamed control gets noticed).
     say    what the coach says (or function (api) returning it, when it depends on what the player picked).
     doit   the one thing to try now, shown in orange. With doit the step waits for wait(api, s) to come true.
     wait   function (api, s): true when the player has done it. s is the step's own scratch space, filled by enter.
     next   true: show Next as well, so nobody is stuck on an optional try.
     enter  function (api, s) run once when the step starts (open a screen, take a snapshot to compare against).
     v      the screens this step lives on. Leaving for home or the lesson list ends the lesson.
   To teach a new control, add a step to the lesson it belongs to (defense steps are in 'defense'). Keep each say short enough
   for a 320px phone (about 200 characters) and write it in the same plain voice as the rest of the app. No em dashes. */
var root: any = typeof window !== 'undefined' ? window : globalThis; // window on old Safari, which has no globalThis
import { BB } from '@sl/data';

export function drawn(api) { var p = api.ui.draw; return p && p.beats.some(function (b) { return b.some(function (a) { return a.k !== 'opt'; }); }); }
export var OFF = ['off'], DRAW = ['draw'];

BB.LESSONS = [
  { id: 'first', group: 'Offense', name: 'Run your first play', note: 'Pick a play, run it, read the result.', start: 'off', steps: [
    { v: OFF, say: 'This is a practice game against the computer. Nothing here counts. You have the ball.' },
    { v: OFF, t: '.stage', say: 'The court shows your play. Your five are numbered 1 to 5, smallest to biggest. A solid line is a cut, dashed is a pass, a zigzag is a dribble, a flat end is a screen.' },
    { v: OFF, t: '.hand', say: 'These are your plays.', doit: 'Swipe through them and tap one to pick it.', next: true,
      enter: function (api, s) { s.pid = api.ui.pid; }, wait: function (api, s) { return api.ui.pid !== s.pid; } },
    { v: OFF, t: '.dock > .btn.go', say: 'The computer picks its defense at the same moment, so neither side sees the other’s call.', doit: 'Tap Run it.',
      wait: function (api) { return api.V() === 'watch'; } },
    { v: ['watch'], t: '.dock .dkrow', say: 'Both calls play out. The bar fills as the possession runs, and the tray tells the story.', doit: 'Watch it, or tap Skip to the result.', next: true,
      wait: function (api) { return !!api.$('.result'); } },
    { v: ['watch'], t: '.result', say: 'The verdict. When a shot goes up, the bar shows how open it was, from Smothered to Wide open. Good calls make open shots, and open shots go in more often, not every time.' },
    { v: ['watch', 'def'], t: function (q) { return q.V() === 'watch' ? q.css('.dock .btn.go') : null; }, say: 'Next takes you to the other end, where you call the defense. A game is a run of these: one call each trip, both ends.' }] },

  { id: 'spots', group: 'Offense', name: 'Put each man in his spot', note: 'Swap players on the court and use Lineup.', start: 'off', steps: [
    { v: OFF, t: '.stage canvas', say: 'Every play has five spots. Who stands where decides who gets the shot.', doit: 'Tap a player on the court, then another, to swap them.', next: true,
      enter: function (api, s) { s.p = JSON.stringify(api.ui.perms[api.ui.pid]); }, wait: function (api, s) { return JSON.stringify(api.ui.perms[api.ui.pid]) !== s.p; } },
    { v: OFF, t: function (q) { return q.dk('Lineup'); }, say: 'Lineup shows the same thing as a list, with the play’s key spots named.', doit: 'Tap Lineup.',
      wait: function (api) { return api.sheetOpen(); } },
    { v: OFF, t: '.sheet .tiles', say: 'Green means your man has the edge on the man guarding him. Red means the defender does. Tap a spot to choose who plays it.' },
    { v: OFF, say: 'Below the spots is your five. Tap any player for his card: nine ratings and his traits.', doit: 'Close the card: tap above it, or press Escape.', next: true,
      wait: function (api) { return !api.sheetOpen(); } },
    { v: OFF, t: '.stage canvas', say: 'The spots stay set for that play until you change them. Put shooters where the play shoots and your best finisher where it ends.' }] },

  { id: 'draw', group: 'Offense', name: 'Draw your own play', note: 'Steps, moves, reads and saving it.', start: 'off', steps: [
    { v: OFF, t: '.hand .pc.new', say: 'You can draw any play you like, and run it in any game.', doit: 'Tap Draw.',
      wait: function (api) { return api.V() === 'draw'; } },
    { v: DRAW, t: '.stage canvas', say: 'This is where the play starts. Drag a player to move his starting spot. Tap one to give him the ball.' },
    { v: DRAW, t: '.dock .chip.dash', say: 'A play is a few steps. In each step, everyone moves at the same time.', doit: 'Tap + First step.',
      wait: function (api) { return api.ui.draw && api.ui.draw.beats.length > 0; } },
    { v: DRAW, t: '.chips.scroll', say: 'Pick a move: Cut, Screen, Dribble, Pass or Handoff. The line under them says how to draw the one you picked.' },
    { v: DRAW, t: '.stage canvas', say: 'Drag from a player to where he goes. For a pass, drag from the man with the ball onto a teammate.', doit: 'Draw one move.',
      wait: function (api) { return drawn(api); } },
    { v: DRAW, t: function (q) { return q.sec('Reads for'); }, say: 'Reads: after this step, where the man with the ball looks first, then next. He takes the first one that is there. With none set, he reads the floor himself.' },
    { v: DRAW, t: function (q) { return q.sec('When the play ends'); }, say: 'When the play ends, the man with the ball reads it, shoots, or goes to the rim. A shot the play was drawn for goes in more often.' },
    { v: DRAW, t: '.foot .btn.side', say: 'The Walk through button runs it slowly, step by step, so you can check it before a game.' },
    { v: DRAW, t: '.foot .btn.go', say: 'Name it at the bottom of the tray, then save it.', doit: 'Tap Save.',
      enter: function (api, s) { s.n = api.ui.saves || 0; }, wait: function (api, s) { return (api.ui.saves || 0) > s.n; } },
    { v: OFF, t: '.hand', say: 'Your play is first in your hand. Plays saved in a lesson are practice and go when it ends; the ones you draw in a game are kept for every game.' }] },

  { id: 'edit', group: 'Offense', name: 'Edit a play', note: 'Swap two players, flip it, set coach reads.', start: 'off', steps: [
    { v: OFF, t: function (q) { return q.dk('Edit'); }, say: 'Any play can be changed. A playbook play opens as your own copy, so the original is always there.', doit: 'Tap Edit.',
      wait: function (api) { return api.V() === 'draw'; } },
    { v: DRAW, t: function (q) { return q.chip('Swap two players') || q.css('.dock .chips .lab'); }, say: 'Swap two players trades everything between them: spots, moves, passes and reads.', doit: 'Tap Swap two players, then two names.', next: true,
      enter: function (api, s) { s.p = JSON.stringify(api.ui.draw && api.ui.draw.setup); }, wait: function (api, s) { return JSON.stringify(api.ui.draw && api.ui.draw.setup) !== s.p; } },
    { v: DRAW, t: function (q) { return q.chip('Flip the play'); }, say: 'Flip runs the same play on the other side of the floor.', doit: 'Tap Flip the play.', next: true,
      enter: function (api, s) { s.p = JSON.stringify(api.ui.draw && api.ui.draw.setup); }, wait: function (api, s) { return JSON.stringify(api.ui.draw && api.ui.draw.setup) !== s.p; } },
    { v: DRAW, t: function (q) { return q.chip('Step 1'); }, say: 'Each step is one beat of the play. Open one to change it.', doit: 'Tap Step 1.', next: true,
      wait: function (api) { return api.ui.drawStep >= 1; } },
    { v: DRAW, t: function (q) { return q.sec('Reads for'); }, say: 'Coach reads: tap a look to add it, tap a numbered one to drop it. He checks them in order and takes the first one that is there. It tells him where to look; it does not make the look better.' },
    { v: DRAW, t: '.stage canvas', say: 'Tap a player on the court to change his move to a cut or a screen, or to erase it. Drag to draw a new one.' },
    { v: DRAW, t: '.foot .btn.go', say: 'Save keeps your version in My plays.', doit: 'Tap Save.',
      enter: function (api, s) { s.n = api.ui.saves || 0; }, wait: function (api, s) { return (api.ui.saves || 0) > s.n; } },
    { v: OFF, t: function (q) { return q.dk('Plays'); }, say: 'Plays opens the whole book: your plays first, then the playbook by type. Your own plays can be renamed, copied or deleted there.' }] },

  { id: 'calls', group: 'Offense', name: 'Shot call, leash and backup', note: 'Tell them what to shoot and how free to play.', start: 'off', steps: [
    { v: OFF, t: '.seg.shot', say: 'The shot call for this trip. Best works the clock for the best look. Try 2 and Try 3 lean one way. Must 2 and Must 3 rule the other out.', doit: 'Tap Try 3.', next: true,
      wait: function (api) { return api.ui.shot === 'try3'; } },
    { v: OFF, t: function (q) { return q.dk('Leash'); }, say: 'The leash is how tightly your players stick to the play.', doit: 'Tap Leash.',
      wait: function (api) { return api.sheetOpen(); } },
    { v: OFF, t: '.sheet', say: 'Stick to it runs the play as drawn. Freedom lets everyone read and improvise: great with smart players, costly with poor ones. Balanced is in between.', doit: 'Pick one, then tap Done.', next: true,
      wait: function (api) { return !api.sheetOpen(); } },
    { v: OFF, t: function (q) { return q.dk('If it breaks'); }, say: 'If the defense stops the play, your team falls back on a style.', doit: 'Tap If it breaks.',
      wait: function (api) { return api.sheetOpen(); } },
    { v: OFF, t: '.sheet', say: 'Motion moves the ball until someone is open. The other styles go through a go-to man you can pick. A shot from the play itself is always better than a made-up one.', doit: 'Pick one, then tap Done.', next: true,
      wait: function (api) { return !api.sheetOpen(); } },
    { v: OFF, t: '.dock .dkrow', say: 'In a real game, Leash and If it breaks stay set until you change them. What you picked here was practice and is undone. The shot call goes back to Best every trip.' }] },

  { id: 'defense', group: 'Defense', name: 'Set your defense', note: 'Schemes, matchups, zones and Box and 1.', start: 'def', steps: [
    { v: ['def'], t: '.stage', say: 'Their ball, so you call the defense. The court shows their five and who on your team guards each one.' },
    { v: ['def'], t: '.dock > .seg:not(.late)', say: 'Pick a scheme. Man: everyone guards his man. Switch: swap men on every screen. Zone: guard areas. Pressure: up in their jerseys.' },
    { v: ['def'], enter: function (api) { var c = api.ui.call; if (c && c.sch !== 'man') { c.sch = 'man'; api.render(); } }, t: '.dock > .seg:not(.late) + .seg', say: 'Back in Man, choose how your big plays a ball screen. Drop protects the rim, Hedge slows the ball, Trap sends two at it, Stay keeps everyone on his own man. The line below says what each one gives up.' },
    { v: ['def'], enter: function (api) { var c = api.ui.call; if (c && c.sch !== 'man') { c.sch = 'man'; api.render(); } }, t: function (q) { return q.dk('Matchups'); }, say: 'Matchups: who guards who.', doit: 'Tap Matchups.',
      wait: function (api) { return api.sheetOpen(); } },
    { v: ['def'], t: function (q) { return q.btn('.sheet .btn', 'Best fit') || q.css('.sheet'); }, say: 'Tap two of your players to swap who they guard, or tap Best fit. Tap one of theirs to take him away: double him, deny him the ball, or sag off him.', doit: 'Tap Done when you are set.', next: true,
      wait: function (api) { return !api.sheetOpen(); } },
    { v: ['def'], t: '.stage', say: 'You can coach on the court too. With Players on, tap two of yours to swap who they guard. Screen, Spot and Steal are pointers: pick one, then tap the court where they should watch. Up to 3, and smart defenders heed them most.', doit: 'Pick Steal, then tap a passing lane on the court.', next: true,
      wait: function (api) { return !!(api.ui.call && api.ui.call.pts && api.ui.call.pts.length); } },
    { v: ['def'], t: '.dock > .seg:not(.late)', say: 'Now try a zone.', doit: 'Tap Zone.', next: true,
      wait: function (api) { return api.ui.call && api.ui.call.sch === 'zone'; } },
    { v: ['def'], t: '.dock > .seg:not(.late) + .seg', say: 'Each zone has a shape and a soft spot, and the line below says where. Drag your players on the court to bend the shape. Box and 1 puts four in a zone and sends one man to chase their best player.', doit: 'Tap Box and 1.', next: true,
      wait: function (api) { return api.ui.call && api.ui.call.zone === 'box1'; } },
    { v: ['def'], t: function (q) { return q.dk('Chase') || q.dk('Leash'); }, say: function (api) { return (api.ui.call && api.ui.call.zone === 'box1' && api.ui.call.sch === 'zone' ? 'Chase picks the man your fifth defender follows everywhere. ' : '') + 'Leash works like on offense: Stick to it plays the scheme exactly, Freedom lets everyone play on instinct. Smart defenders sit in the lanes; poor ones guess.'; } },
    { v: ['def'], t: '.dock > .btn.go', say: 'Set it locks in your call. Their play and your defense play out together.', doit: 'Tap Set it.',
      wait: function (api) { return api.V() === 'watch'; } },
    { v: ['watch', 'off'], t: '.dock', say: 'Watch what they ran and what it got. Change one thing at a time and see what it does.' }] },

  { id: 'q4', group: 'Late game', name: 'Play the live 4th quarter', note: 'Game plan, running clock, timeouts.', start: 'q4', steps: [
    { v: ['plan'], t: function (q) { return q.sec('The 4th quarter'); }, say: 'A Possessions + 4th quarter game ends with a live 2 or 3 minute 4th on a running clock. Before it starts, you set a game plan.' },
    { v: ['plan'], t: function (q) { return q.sec('Offense'); }, say: 'Pick up to three plays. Your team runs them in order, round and round, all quarter.' },
    { v: ['plan'], t: function (q) { return q.sec('Pace'); }, say: 'Pace: Quick shoots early for more trips, Patient works the clock for the best look. Feed below picks who gets it when a play breaks down.' },
    { v: ['plan'], t: function (q) { return q.sec('Defense'); }, say: 'Your defense for the whole quarter. Tap it to change the scheme and matchups, just like a coached trip.' },
    { v: ['plan'], t: '.foot .btn.go', say: 'Both plans play out live, trip after trip.', doit: 'Tap Start the 4th quarter.',
      wait: function (api) { return api.V() === 'live'; } },
    { v: ['live'], t: '.stage', say: 'The game clock runs and the shot clock sits beside it. Only in the live 4th can a miss or a steal turn into a fast break the other way.' },
    { v: ['live', 'plan'], t: function (q) { return q.css('.tobtn') || q.css('.dock.live'); }, say: 'A timeout stops play on the spot so you can draw one up. You can only call one while you have the ball.', doit: 'Tap Timeout while it is your ball.', next: true,
      wait: function (api) { var g = api.G(); return !!(g && g.q4 && g.q4.stage === 'to'); } },
    { v: ['plan', 'live', 'off', 'final'], t: function (q) { return q.css('.tobox') || q.css('.dock'); }, say: 'In a timeout, Call a play for this trip picks the play that runs from where play stopped. You can also change the plan for the rest of the quarter.' }] },

  { id: 'auction', group: 'Your team', name: 'Build a team at the auction', note: 'Secret bids for guards, forwards and big men.', start: 'auc', steps: [
    { v: ['auction'], t: '.cash', say: 'You have $20 for the whole auction: guards, then forwards, then big men. You leave each round with half of the players in it.' },
    { v: ['auction'], t: '#screen .note', say: 'Bids are secret. The high bid takes him and pays. A tie goes to whoever has more money left.' },
    { v: ['auction'], t: '.box.lot', say: 'Each player shows his height, best ratings and traits. The bars are his nine ratings: green is a strength, red a weak spot. Tap his name for his card.', doit: 'Tap + to bid on someone.', next: true,
      wait: function (api) { var b = api.ui.bids || {}; return Object.keys(b).some(function (k) { return b[k] > 0; }); } },
    { v: ['auction'], t: '.foot .btn.go', say: 'Spread your money or go big on one player. Money you keep counts in later rounds and breaks ties.', doit: 'Tap Lock in.',
      wait: function (api) { return api.V() === 'reveal'; } },
    { v: ['reveal'], t: '#screen .box', say: 'The bids are opened: what each coach bid, and who got each player.' },
    { v: ['reveal', 'auction'], t: '.foot .btn.go', say: 'Two more rounds to go. Finish the auction to play this practice game with your team.' }] },

  { id: 'games', group: 'Your team', name: 'Your games and friends', note: 'Pick a game up, finish it, play a friend.', start: 'games', steps: [
    { v: ['games'], t: '#screen .sec', say: 'Every game still going is here: against the computer and with friends. Tap one to pick it up. The round button beside it ends or deletes it.' },
    { v: ['games'], t: '#screen .sec + .sec', say: 'Finished games keep the score, trip by trip, and both box scores.' },
    { v: ['friend'], enter: function (api) { if (api.V() !== 'friend') api.go('friend'); }, t: function (q) { return q.sec('Start one'); }, say: 'To play a friend, start a game here. Pick Possessions or Possessions + 4th, the length and how to get teams, and you get a 4 letter code to send them.' },
    { v: ['friend'], t: function (q) { return q.sec('Join one'); }, say: 'They type the code under Join. Each of you makes a call when you have a minute. When both calls are in, the trip plays out, and you each watch it next time you open the game.' },
    { v: ['friend'], say: 'When it is your move, the Friend button on the home screen says so.' }] }
];
BB.lesson = function (id) { return BB.LESSONS.filter(function (L) { return L.id === id; })[0] || null; };

// ---------- the coach's note: one bubble and one ring, outside the app so a sheet never hides or blocks them ----------
BB.Learn = function (api) {
  var cur = null, box = null, ring = null, voice = null, timer = 0, queued = 0, KEEP = ['sl2.ofree', 'sl2.fb'];
  var ST = window.SLStore; // store.js: storage off or full never stops a lesson
  function ls(k, d) { return ST.get(k, d); }
  function lsSet(k, v) { ST.set(k, v); }
  function raw(k) { return ST.raw(k); }
  function rawSet(k, v) { ST.rawSet(k, v); }
  function doneMap() { var o = ls('sl2.learn', {}); return o && typeof o === 'object' ? o : {}; }
  var q = {
    V: function () { return api.V(); },
    css: function (s) { return document.querySelector(s); },
    dk: function (label) { var L = document.querySelectorAll('.dk'); for (var i = 0; i < L.length; i++) { var t = (L[i].childNodes[1] && L[i].childNodes[1].nodeType === 3 ? L[i].childNodes[1].textContent : L[i].textContent).trim(); if (t.indexOf(label) === 0) return L[i]; } return null; },
    sec: function (head) { var L = document.querySelectorAll('.sec > h3, .sec h3'); for (var i = 0; i < L.length; i++) if (L[i].textContent.indexOf(head) === 0) return L[i].closest('.sec'); return null; },
    chip: function (txt) { var L = document.querySelectorAll('.chip'); for (var i = 0; i < L.length; i++) if (L[i].textContent.trim().indexOf(txt) === 0) return L[i]; return null; },
    btn: function (sel, txt) { var L = document.querySelectorAll(sel); for (var i = 0; i < L.length; i++) if (L[i].textContent.trim().indexOf(txt) === 0) return L[i]; return null; }
  };
  function sayOf(st) { return typeof st.say === 'function' ? st.say(api) : st.say; }
  function target(st) { if (!st.t) return null; try { var el = typeof st.t === 'function' ? st.t(q) : q.css(st.t); return el && el.isConnected && el.getClientRects().length ? el : null; } catch (e) { return null; } }
  function mk(tag, cls, txt) { var el = document.createElement(tag); if (cls) el.className = cls; if (txt != null) el.textContent = txt; return el; }
  function build() {
    if (box) return;
    ring = mk('div', 'coachring'); ring.setAttribute('aria-hidden', 'true');
    box = mk('div', 'coach'); box.setAttribute('role', 'region'); box.setAttribute('aria-label', 'Lesson');
    voice = mk('div', 'sr'); voice.setAttribute('aria-live', 'polite'); voice.setAttribute('aria-atomic', 'true'); // its own voice, so it never talks over a result the app is reading out
    document.body.appendChild(ring); document.body.appendChild(box); document.body.appendChild(voice);
  }
  function teardown() { [box, ring, voice].forEach(function (e) { if (e) e.remove(); }); box = ring = voice = null; if (timer) clearInterval(timer); timer = 0; }
  function button(txt, cls, fn) { var b = mk('button', 'ch-btn' + (cls ? ' ' + cls : ''), txt); b.onclick = fn; return b; }
  function frame(eyebrow, text, doit, buttons) {
    var had = box.contains(document.activeElement); box.innerHTML = '';
    var top = mk('div', 'ch-top'); top.appendChild(mk('span', 'ch-ey', eyebrow));
    var x = mk('button', 'ch-x'); x.setAttribute('aria-label', 'Leave the lesson'); x.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>'; x.onclick = function () { stop(false); };
    top.appendChild(x); box.appendChild(top); box.appendChild(mk('p', 'ch-say', text));
    var row = mk('div', 'ch-row'); if (doit) row.appendChild(mk('span', 'ch-do', doit)); buttons.forEach(function (b) { row.appendChild(b); }); box.appendChild(row);
    voice.textContent = ''; setTimeout(function () { if (voice) voice.textContent = 'Lesson. ' + text + (doit ? ' ' + doit : ''); }, 80);
    if (had) { var f = box.querySelector('.ch-btn:last-child') || x; try { f.focus({ preventScroll: true }); } catch (e) { f.focus(); } } // a keyboard player stays in the note
  }
  function show() {
    build(); cur.away = 0; var L = cur.L, st = L.steps[cur.i], last = cur.i === L.steps.length - 1, k = BB.LESSONS.indexOf(L), nx = BB.LESSONS[k + 1], bs = [];
    if (last) { bs.push(button(nx ? 'Keep playing' : 'Done', 'ch-ghost', function () { stop(true); })); if (nx) bs.push(button('Next lesson', '', function () { stop(true); api.begin(nx.id); })); }
    else if (!st.doit || st.next) bs.push(button(st.doit ? 'Skip step' : 'Next', st.doit ? 'ch-ghost' : '', function () { step(cur.i + 1); }));
    frame('Lesson ' + (k + 1) + ' · ' + (cur.i + 1) + ' of ' + L.steps.length, sayOf(st), st.doit, bs);
    // bring it into view: below the HUD and above the bottom buttons, which sit over the screen as it scrolls
    var el = target(st); if (el && el.scrollIntoView) { var r = el.getBoundingClientRect(), hd = document.querySelector('#hud'), ft = document.querySelector('#screen .foot, .foot'), top = hd ? hd.getBoundingClientRect().bottom : 0, bot = ft && ft.getClientRects().length ? ft.getBoundingClientRect().top : window.innerHeight;
      if (!el.closest('.foot, #hud') && r.height < bot - top && (r.top < top || r.bottom > bot)) try { el.scrollIntoView({ block: 'center' }); } catch (e) { /* old browser */ } }
    place();
  }
  // off the lesson's path (a stray tap, Back): say so, and offer the step again or the way out
  function showAway() {
    cur.away = 2; var k = BB.LESSONS.indexOf(cur.L);
    frame('Lesson ' + (k + 1) + ' · paused', 'You left the screen this lesson was on.', null, [button('Leave lesson', 'ch-ghost', function () { stop(false); }), button('Start it again', '', function () { start(cur.L.id); })]);
    place();
  }
  var probe = null; // the notch and the home bar, read from a hidden box padded by them
  function inset(side) { if (!probe) { probe = mk('div'); probe.style.cssText = 'position:fixed;visibility:hidden;pointer-events:none;padding:env(safe-area-inset-top,0px) env(safe-area-inset-right,0px) env(safe-area-inset-bottom,0px) env(safe-area-inset-left,0px)'; document.body.appendChild(probe); } var v = parseFloat(getComputedStyle(probe)['padding' + side[0].toUpperCase() + side.slice(1)]); return isNaN(v) ? 0 : v; }
  // the note goes beside what it points at (below, above, then left or right); when nothing fits, to the screen edge away from it. Never under a notch.
  function place() {
    if (!cur || !box) return; var st = cur.L.steps[cur.i], el = cur.away ? null : target(st), vw = window.innerWidth, vh = window.innerHeight, m = 10;
    var T = m + inset('top'), Bm = m + inset('bottom'), Lm = 12 + inset('left'), Rm = 12 + inset('right');
    var bw = Math.min(vw - Lm - Rm, 380); box.style.width = bw + 'px'; var bh = box.offsetHeight, x, y;
    if (!el) { ring.style.visibility = 'hidden'; x = Lm + (vw - Lm - Rm - bw) / 2; y = Math.max(T, vh * 0.14); box.style.left = Math.round(x) + 'px'; box.style.top = Math.round(y) + 'px'; return; }
    var r = el.getBoundingClientRect(), t = Math.max(0, r.top), b = Math.min(vh, r.bottom), l = Math.max(0, r.left), rr = Math.min(vw, r.right);
    ring.style.visibility = 'visible'; ring.style.transform = 'translate(' + (l - 4) + 'px,' + (t - 4) + 'px)'; ring.style.width = (rr - l + 8) + 'px'; ring.style.height = (b - t + 8) + 'px';
    var cx = Math.min(vw - bw - Rm, Math.max(Lm, (l + rr) / 2 - bw / 2));
    if (vh - b - Bm >= bh + 6) { x = cx; y = b + m + 4; }
    else if (t - T >= bh + 6) { x = cx; y = t - m - 4 - bh; }
    else if (Math.max(vw - rr - Rm, l - Lm) - m >= 240) { // beside it, a little narrower if it has to be (a phone held sideways)
      var right = vw - rr - Rm >= l - Lm, sw = Math.min(380, (right ? vw - rr - Rm : l - Lm) - m); box.style.width = sw + 'px'; bh = box.offsetHeight;
      x = right ? rr + m : l - m - sw; y = Math.min(vh - bh - Bm, Math.max(T, (t + b) / 2 - bh / 2));
    }
    else { x = cx; y = b - t > vh * 0.6 || (t + b) / 2 > vh / 2 ? T : vh - bh - Bm; } // too big to sit beside: the far edge (over a whole sheet: the top, so its Done button stays free)
    box.style.left = Math.round(x) + 'px'; box.style.top = Math.round(Math.max(T, y)) + 'px';
  }
  function step(i) {
    if (!cur) return; if (i >= cur.L.steps.length) { stop(true); return; }
    cur.i = i; cur.s = {}; var st = cur.L.steps[i]; if (st.enter) st.enter(api, cur.s); show();
  }
  function tick() {
    if (!cur) return; var st = cur.L.steps[cur.i], v = api.V(), g = api.G();
    if (g && g.mode !== 'learn') { stop(false); return; } // they opened a real game: it is theirs, the lesson steps aside
    if ((v === 'home' || v === 'learn') && (st.v || []).indexOf(v) < 0) { stop(false); return; } // they left: the lesson ends quietly
    if (st.doit && st.wait && st.wait(api, cur.s)) { step(cur.i + 1); return; }
    var off = st.v && st.v.indexOf(v) < 0;
    if (off) { if (cur.away === 0) cur.away = 1; else if (cur.away === 1) showAway(); } // one tick of grace for a screen change in flight
    else if (cur.away) show();
    place();
  }
  function poke() { if (!cur || queued) return; queued = 1; setTimeout(function () { queued = 0; tick(); }, 30); }
  function stop(complete) {
    if (!cur) return; var id = cur.L.id, kept = cur.kept; cur = null; teardown();
    KEEP.forEach(function (k) { rawSet(k, kept[k]); }); // the leash and backup you set in a lesson were for practice: yours come back
    api.cleanup();
    if (complete) { var d = doneMap(); d[id] = 1; lsSet('sl2.learn', d); }
    if (api.V() === 'learn' || api.V() === 'home') api.render();
  }
  function start(id) {
    var L = BB.lesson(id); if (!L) return; if (cur) stop(false);
    var kept = {}; KEEP.forEach(function (k) { kept[k] = raw(k); });
    cur = { L: L, i: 0, s: {}, away: 0, kept: kept }; build(); timer = setInterval(tick, 250);
    api.setup(L.start); step(0);
  }
  window.addEventListener('resize', function () { if (cur) place(); });
  return { start: start, stop: stop, poke: poke, active: function () { return cur ? { id: cur.L.id, i: cur.i, n: cur.L.steps.length, away: cur.away === 2 } : null; }, done: doneMap,
    target: function () { return cur && !cur.away ? target(cur.L.steps[cur.i]) : null; }, step: function (i) { step(i); }, say: function () { return cur ? sayOf(cur.L.steps[cur.i]) : ''; } };
};
