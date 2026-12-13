// @ts-nocheck
// Copyright (c) 2026 Shuyang Fei. All rights reserved. Not licensed for use, copying or distribution; see LICENSE.
/* app.js: player bits (split from app.js). */
import { h } from './base';
import { BB } from '@sl/data';
import { C } from '@sl/coach';
import { btn, closeSheet, sheet } from './frame';

// ---------- player bits ----------
export function ratingCls(v) { return v >= 88 ? '.hi' : v <= 62 ? '.lo' : ''; }
export var SHORT = { ins: 'INS', sht: 'SHT', hdl: 'HDL', vis: 'VIS', per: 'PER', rmd: 'RIM', rbd: 'REB', spd: 'SPD', pwr: 'STR' };
export function miniGrid(p) { // the shape of a player at a glance: nine bars, best in green, weak spots in red
  return h('div', h('.spark', BB.CARD.map(function (c) { var v = p.c[c[0]]; return h('i' + ratingCls(v), { style: 'height:' + Math.round(16 + Math.max(0, v - 45) / 54 * 84) + '%' }); })), h('.sparkl', BB.CARD.map(function (c) { return h('span', { text: SHORT[c[0]] }); })));
}
export function strengths(p, n) { return BB.CARD.map(function (c) { return [c[1], p.c[c[0]]]; }).sort(function (a, b) { return b[1] - a[1]; }).slice(0, n || 2).map(function (x) { return x[0] + ' ' + x[1]; }).join(' · '); }
export function traitTags(p) { return p.traits.map(function (t) { return h('span.tag', { text: BB.TRAIT[t].name }); }); }
export function playerLine(p, o) {
  o = o || {};
  var open = o.onclick || function () { playerSheet(p); };
  // a tail with its own buttons (the auction's bid buttons): the row is not one big button around them; a tap on it still opens the card,
  // and for a keyboard or VoiceOver the name is the button
  var el = h('.pl', o.nested ? {} : { onclick: open }, o.lead || null,
    h('.grow', { style: 'flex:1;min-width:0' }, o.nested ? h('.nm', { text: p.name, onclick: open, 'aria-label': p.name + ', his card' }) : h('.nm', { text: p.name }), h('.meta', { text: p.pos + ' · ' + C.ftin(p.r.hgt) + ' · ' + (o.meta || strengths(p)) }), p.traits.length ? h('div', traitTags(p)) : null, o.mini ? miniGrid(p) : null),
    o.tail || h('.ov' + (p.r.ovr >= 90 ? '.top' : ''), { text: p.r.ovr }));
  if (o.nested) el.addEventListener('click', function (e) { if (!(e.target as any).closest('button, [role=button]')) open(); });
  return el;
}
export function playerSheet(p) {
  var nm = h('h2', { text: p.name }); setTimeout(function () { var fs = 26; while (nm.isConnected && nm.scrollWidth > nm.clientWidth + 1 && fs > 18) { fs -= 1; nm.style.fontSize = fs + 'px'; } }, 0); // a long name (Wembanyama on the smallest phone) steps down rather than run under the rating
  sheet(h('.row', { style: 'gap:10px' }, h('.grow', { style: 'min-width:0' }, nm, h('.muted.small', { text: p.pos + ' · ' + C.ftin(p.r.hgt) + ' · ' + p.team, style: 'margin-top:3px' })), h('.big', { text: p.r.ovr, style: 'font-size:46px' })),
    p.traits.length ? h('div', { style: 'margin-top:12px' }, p.traits.map(function (t) { return h('.box', { style: 'padding:10px 12px' }, h('span.tag', { text: BB.TRAIT[t].name, style: 'margin:0 0 4px' }), h('.small', { text: BB.TRAIT[t].note })); })) : null,
    h('.bars', BB.CARD.map(function (c) { var v = p.c[c[0]]; return [h('.lab', { text: c[1] }), h('.t', h('i' + ratingCls(v), { style: 'width:' + Math.max(4, (v - 40) / 59 * 100) + '%' })), h('.v', { text: v })]; })),
    p.c.rd ? h('p.muted.small', { style: 'margin:8px 0 0', text: 'Vision splits into IQ ' + p.c.rd.iq + ' (judging the look), seeing the floor ' + p.c.rd.see + ' and passing ' + p.c.rd.pas + '.' }) : null,
    h('div', { style: 'margin-top:18px' }, btn('Close', function () { closeSheet(); })));
}
