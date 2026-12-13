// @ts-nocheck
// Copyright (c) 2026 Shuyang Fei. All rights reserved. Not licensed for use, copying or distribution; see LICENSE.
/* app.js: defense: scheme, matchups, pointers (split from app.js). */
import { S } from './state';
import { VIEWS, add, clone, h, tag, ui } from './base';
import { C } from '@sl/coach';
import { btn, buzz, closeSheet, dk, fitBoard, hudGame, render, sheet, who } from './frame';
import { docPlan, netAct, waitBox } from './friend';
import { LEASH_NAME, leashSheet } from './offense';
import { sfx } from './sound';
import { B } from '@sl/board';
import { miniGrid, playerLine, playerSheet, strengths, traitTags } from './cards';
import { afterWatch, playOut, watch } from './watch';
import { saveCpu } from './games';

// ---------- defense: a scheme and its one option, matchups, one man to take away ----------
export function defaultCall() { var mine = S.G.calls && S.G.calls[S.ME] && S.G.calls[S.ME].length ? S.G.calls[S.ME][S.G.calls[S.ME].length - 1] : null; if (mine) { mine = clone(mine); delete mine.late; } return mine ? mine : { sch: 'man', cover: 'drop', zone: 'z23', match: C.bestMatch(S.G.teams[S.ME], S.G.teams[1 - S.ME]), focus: null }; }
VIEWS.def = function (sc, hud) {
  if (!ui.call) ui.call = defaultCall();
  var call = ui.call, mine = S.G.teams[S.ME], theirs = S.G.teams[1 - S.ME]; call.cover = call.cover || 'drop'; call.zone = call.zone || 'z23';
  hudGame(hud, 'Their ball');
  if (S.G.mode === 'friend' && S.net.pend[S.ME]) { add(sc, waitBox('Your defense is set.', 'When the other coach calls a play, it plays out. Come back any time to watch.')); return; }
  sc.classList.add('scene');
  var zone = call.sch === 'zone', box1 = zone && call.zone === 'box1', f = !zone && call.focus ? call.focus : null, hst = S.G.hist[S.G.hist.length - 1];
  if (box1 && call.chase == null) { var st = 0; theirs.forEach(function (pid, i) { if (C.P(pid).r.ovr > C.P(theirs[st]).r.ovr) st = i; }); call.chase = st; }
  call.pts = C.cleanSpots(call.pts); var tool = ui.dtool || 'move';
  var cv = h('canvas', { role: 'img', 'aria-label': 'The court: ' + C.callText(call, theirs) + (zone ? '' : '. ' + call.match.map(function (os, dj) { return tag(mine[dj]) + ' guards ' + tag(theirs[os]); }).join(', ')) + (call.pts.length ? '. Pointers: ' + call.pts.map(function (z) { return C.byId(C.SPOTS, z.k).long; }).join(', ') : '') }), stage = h('.stage', cv, h('.tl', h('span.pill.dark', { text: C.callText(call, theirs) }), hst ? h('span.pill.soft', { text: 'Last: ' + who(hst.off) + (hst.pts ? ' scored ' + hst.pts : ' came up empty') + (hst.off !== S.ME ? ' with ' + hst.name : '') }) : null),
    h('.bl.tools', { role: 'group', 'aria-label': 'What a tap on the court does' }, [{ id: 'move', name: zone && !box1 ? 'Zone' : 'Players', long: zone && !box1 ? 'Shape the zone' : box1 ? 'Choose who is chased' : 'Matchups' }].concat(C.SPOTS).map(function (t) { return h('button.tool' + (tool === t.id ? '.on' : ''), { 'aria-label': t.name + ': ' + t.long, title: t.long, onclick: function () { ui.dtool = t.id; ui.swap = null; buzz(); render(); } }, h('i.tg.' + t.id), h('span', { text: t.name })); })));
  stage.classList.add('tooled');
  function seg(list, val, fn) { return h('.seg' + (list.length > 5 ? '.many' : ''), list.map(function (s) { return h('button' + (val === s.id ? '.on' : ''), { text: s.name, onclick: function () { fn(s.id); buzz(); render(); } }); })); }
  var note = call.sch === 'man' ? C.byId(C.COVERS, call.cover).note : zone ? C.byId(C.ZONES, call.zone).note : C.byId(C.SCHEMES, call.sch).note;
  if (tool !== 'move') note = ui.dmsg || (C.byId(C.SPOTS, tool).note + ' Tap the court to place it (up to 3), tap one to take it off. Smart defenders act on it.');
  else if (ui.dmsg) note = ui.dmsg;
  else if (box1) note = 'Tap one of their players to choose who is chased. ' + note;
  else if (zone) note = 'Drag your players to shape the zone. ' + note;
  var ls = C.lateSpot(S.G), late = ls.final && ls.lead >= 2 && ls.lead <= 3, lopts = [{ id: '', name: 'Straight' }, { id: 'no3', name: 'No threes' }];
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
export function courtInput(cv, getHit, draw, setDrag, zv, box1) {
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
export function matchSheet() {
  ui.takeMode = false;
  var call = ui.call, mine = S.G.teams[S.ME], theirs = S.G.teams[1 - S.ME], zone = call.sch === 'zone', box1 = zone && call.zone === 'box1';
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
export function takeSheet() { // pick the one man to take away; the choices for him come next
  ui.takeMode = true; var call = ui.call, theirs = S.G.teams[1 - S.ME];
  sheet(h('h2', { text: 'Take one away' }), h('p.small.muted', { text: 'Pick the player you want to stop. Then choose how: double him, deny him the ball, or sag off and dare him to shoot.', style: 'margin:6px 2px 0' }),
    h('.box', theirs.map(function (opid, os) { var o = C.P(opid), f = call.focus && call.focus.s === os ? call.focus : null;
      return playerLine(o, { lead: h('span.mag.red.sm', { text: os + 1 }), onclick: function () { focusSheet(os); }, tail: f ? h('span.tag.bad', { text: f.k === 'dbl' ? 'Double' : f.k === 'deny' ? 'Deny' : 'Sag off' }) : null }); })),
    call.focus ? h('div', { style: 'margin-top:12px' }, btn('Play everyone straight', function () { call.focus = null; closeSheet(true); render(); })) : null,
    h('div', { style: 'margin-top:12px' }, btn('Done', function () { closeSheet(true); render(); }, '.go')));
}
export function focusSheet(os) {
  var o = C.P(S.G.teams[1 - S.ME][os]), call = ui.call, cur = call.focus && call.focus.s === os ? call.focus.k : '';
  sheet(h('h2', { text: o.name }), h('.small.muted', { text: 'You can take away one of their players. Everything you send at him comes from somewhere else.', style: 'margin-top:4px' }), h('div', traitTags(o)), miniGrid(o),
    C.FOCUS.map(function (f) { return h('.box.tap' + (cur === f.id ? '.on' : ''), { onclick: function () { call.focus = { k: f.id, s: os }; if (ui.takeMode) takeSheet(); else matchSheet(); } }, h('h3', { text: f.name }), h('p.small.muted', { text: f.note, style: 'margin:3px 0 0' })); }),
    h('.box.tap' + (cur ? '' : '.on'), { onclick: function () { if (cur) call.focus = null; if (ui.takeMode) takeSheet(); else matchSheet(); } }, h('h3', { text: 'Play him straight' })),
    h('div', { style: 'margin-top:10px' }, btn('His full card', function () { playerSheet(o); }, '.plain')));
}
export function submitDef() {
  if (S.q4hook && S.q4hook.def()) return; // the defense of a 4th quarter game plan
  var call = clone(ui.call), seed = Math.floor(Math.random() * 1e9) + 1; ui.swap = null; if (call.sch === 'zone') call.focus = null;
  if (S.G.mode === 'friend') { netAct(function (d) { return docPlan(d, S.ME, { call: call }, seed); }); return; }
  var ai = C.aiOff(S.G, 1, S.G.lvl, C.rng(seed), S.G.calls[0]), ids = S.G.teams[1], roles = (C.ROLES[ai.base.id] || []).map(function (ro) { return tag(ids[ai.perm[ro[0]]]); }).join(', ');
  var rep = playOut(S.G, { play: ai.play, pid: ai.base.id, kind: C.KIND[ai.base.id], name: ai.base.name + (roles ? ' (' + roles + ')' : ''), fb: ai.fb }, call, seed); S.G.unseen = rep; saveCpu(); watch(rep, afterWatch);
}
