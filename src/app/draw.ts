// @ts-nocheck
// Copyright (c) 2026 Shuyang Fei. All rights reserved. Not licensed for use, copying or distribution; see LICENSE.
/* app.js: drawing a play (split from app.js). */
import { myPlays, permFor, savePlays } from './offense';
import { VIEWS, add, clone, h, tag, ui } from './base';
import { BB } from '@sl/data';
import { C } from '@sl/coach';
import { NOTE, backBtn, btn, foot, go, svg } from './frame';
import { S } from './state';
import { B } from '@sl/board';
import { confirmSheet } from './gamelist';

// ---------- drawing a play ----------
// Any play can be opened here. A playbook play opens as your own copy, so the original is never lost.
export function openDraw(play) {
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
  var p = ui.draw, ids = S.G.teams[S.ME], names = ids.map(tag), ed = null;
  add(hud, backBtn(function () { if (JSON.stringify(p) === ui.drawWas || !B.clean(p).beats.length) { go('off'); return; } confirmSheet('Leave without saving?', 'The moves you drew on this play are thrown away.', 'Leave', function () { ui.drawWas = JSON.stringify(p); setTimeout(function () { go('off'); }, 0); }, 'Keep drawing'); }), h('.ttl', { text: 'Draw a play' }));
  var nameIn = h('input.txt', { value: p.name, maxlength: 22, 'aria-label': 'Play name', style: 'font-size:17px;letter-spacing:0;text-transform:none', oninput: function () { p.name = this.value; } });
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
      c.mine = true; c.note = ''; c.name = (c.name || '').trim() || 'My play'; if (S.G.mode === 'learn') c.tmp = 1; else delete c.tmp; ui.saves = (ui.saves || 0) + 1; var L = myPlays().filter(function (q) { return q.id !== c.id; }); L.push(c); savePlays(L); ui.pid = c.id; ui.tab = 'mine'; delete ui.perms[c.id]; go('off');
    }, '.go'));
};
