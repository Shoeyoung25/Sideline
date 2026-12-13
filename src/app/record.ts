// @ts-nocheck
// Copyright (c) 2026 Shuyang Fei. All rights reserved. Not licensed for use, copying or distribution; see LICENSE.
/* app.js: your record from friend games, and your account (Try V2). The account is a guest account made the first time
   this opens; Sign in with Apple keeps it across phones; Delete account removes it and its record from the server. */
import { VIEWS, add, h, ui } from './base';
import { backBtn, btn, closeSheet, go, render, sheet } from './frame';
import { confirmSheet, when } from './gamelist';
import { isV2 } from './v2';
import * as OL from '@sl/online';
import { S } from './state';

ui.rec = null; // the record as last loaded
var loading = false;
export function refreshRecord() {
  if (loading) return; loading = true;
  OL.loadRecord().then(function (r) { loading = false; if (r) ui.rec = r; if (S.V === 'record' || S.V === 'friend') render(); }, function () { loading = false; });
}
OL.onAccount(function (m) { if (m.state === 'idle') ui.rec = null; });

// one line for the friend screen: your record at a glance, a tap opens the whole of it
export function recordStrip() {
  if (!isV2()) return null;
  var m = OL.account(); if (m.state === 'idle') { OL.ensure().then(function () { refreshRecord(); }); }
  var r = ui.rec || OL.cachedRecord(), txt = r && r.games ? OL.wl(r) + ' · ' + OL.streakText(r.streak) : m.state === 'unavailable' ? 'Records need the game server' : 'No friend games yet';
  return h('.sec', h('.gr', h('button.gmain.recstrip', { onclick: function () { go('record'); }, 'aria-label': 'Your record: ' + txt + '. Open it' }, h('.gm', h('.gt', { text: 'Your record' }), h('.gs', h('span', { text: txt }))))));
}

VIEWS.record = function (sc, hud) {
  add(hud, backBtn(function () { go('friend'); }), h('.ttl', { text: 'Your record' }));
  var m = OL.account();
  if (m.state === 'idle' || m.state === 'loading') { OL.ensure().then(function () { refreshRecord(); render(); }); add(sc, h('p', { text: 'Opening your account…' })); return; }
  if (!ui.recAsked) { ui.recAsked = 1; refreshRecord(); }
  var r = ui.rec || OL.cachedRecord();
  if (m.state === 'unavailable') add(sc, h('.banner', { role: 'alert', text: m.why === 'off' ? 'Friend records are not switched on yet.' : 'Could not reach the game server. Your record shows when you are back online.' }));
  if (r && r.games) {
    add(sc, h('.hero', { style: 'text-align:center' },
      h('.bigsb', { role: 'img', 'aria-label': r.w + ' wins, ' + r.l + ' losses' + (r.t ? ', ' + r.t + ' ties' : '') }, h('div.me', h('small', { text: 'Won' }), h('b', { text: r.w })), h('div', h('small', { text: 'Lost' }), h('b', { text: r.l })), r.t ? h('div', h('small', { text: 'Tied' }), h('b', { text: r.t })) : null),
      h('p', { text: OL.streakText(r.streak) + (r.bestWin > 1 ? '. Best run: ' + r.bestWin + ' wins.' : '.') }),
      h('p.small', { text: 'Points per game: ' + (r.pf / r.games).toFixed(1) + ' for, ' + (r.pa / r.games).toFixed(1) + ' against.', style: 'opacity:.8' })),
      h('.sec', h('h3', { text: 'Against each friend' }), h('.glist', r.friends.map(function (f) {
        return h('.gr', h('.gmain', h('.gm', h('.gt', { text: f.name }), h('.gs', h('span', { text: OL.wl(f) + ' · ' + OL.streakText(f.streak) + ' · ' + when(f.last) })))));
      }))));
  } else if (m.state !== 'unavailable') add(sc, h('.hero', h('p', { text: 'Your record starts with your first finished game against a friend.' })));
  add(sc, accountBox(m), ui.err ? h('.banner', { role: 'alert', text: ui.err }) : null);
};

function accountBox(m) {
  if (m.state !== 'guest' && m.state !== 'apple') return null;
  var inp = h('input.txt.name', { value: m.name, maxlength: OL.MAXNAME, autocomplete: 'off', 'aria-label': 'Coach name' });
  return h('.sec', h('h3', { text: 'Your account' }),
    h('.lab', { text: 'Coach name (your friends see it next to their record with you)' }),
    h('.row', h('.grow', inp), btn('Save', function () { OL.setName(inp.value).then(function (ok) { ui.err = ok ? '' : 'Could not save the name. Check your connection.'; render(); }); }, '.sm')),
    h('p.small', { text: m.state === 'apple' ? 'Signed in with Apple. Your record follows you to any phone you sign in on.' : OL.APPLE_SIGNIN ? 'A guest account on this phone, with no name, email or phone number. Sign in with Apple to keep your record if you change phones. Sideline asks Apple for nothing else.' : 'A guest account on this phone, with no name, email or phone number. Your record lives with this account, so it stays on this phone.', style: 'margin-top:12px' }),
    m.state === 'guest' && !OL.APPLE_SIGNIN ? null : h('.row', { style: 'margin-top:10px' },
      m.state === 'guest' ? appleBtn() : btn('Sign out', function () { confirmSheet('Sign out on this phone?', 'Your record stays with your Apple ID. This phone starts a new guest account.', 'Sign out', function () { OL.signOut().then(function () { OL.forgetRecord(); ui.rec = null; refreshRecord(); }); }); })),
    h('.row', { style: 'margin-top:10px' }, btn('Delete account', deleteSheet, '.plain.sm.lnk')));
}

// Apple's own look for the button (black, the Apple mark, "Sign in with Apple"), as its design guidelines ask
var APPLE_MARK = 'M16.4 12.6c0-2.5 2-3.7 2.1-3.8-1.2-1.7-3-1.9-3.6-2-1.5-.2-3 .9-3.8.9-.8 0-2-.9-3.3-.9-1.7 0-3.3 1-4.2 2.5-1.8 3.1-.5 7.7 1.3 10.2.9 1.2 1.9 2.6 3.2 2.6 1.3-.1 1.8-.8 3.3-.8s2 .8 3.3.8c1.4 0 2.3-1.3 3.1-2.5 1-1.4 1.4-2.8 1.4-2.9 0 0-2.8-1-2.8-4.1zM13.9 5.2c.7-.8 1.2-2 1-3.2-1 0-2.2.7-2.9 1.5-.6.7-1.2 1.9-1 3.1 1.1.1 2.2-.6 2.9-1.4z';
function appleBtn() {
  var b = h('button.btn.apple', { onclick: appleIn, 'aria-label': 'Sign in with Apple' });
  b.innerHTML = '<svg viewBox="0 0 22 24" width="17" height="19" aria-hidden="true"><path fill="currentColor" d="' + APPLE_MARK + '"/></svg><span>Sign in with Apple</span>';
  return b;
}
function appleIn() {
  ui.err = ''; OL.signInApple().then(function (o) {
    if (o.ok) { ui.err = ''; render(); return; }
    if (o.why === 'cancel') return;
    if (o.why === 'taken' && o.switchTo) {
      sheet(h('h2', { text: 'That Apple ID already has a record' }), h('p', { text: 'It was signed in on another phone. Switch to it? The games on this guest account stay with the guest account.' }),
        h('.row', { style: 'margin-top:16px' }, btn('Stay a guest', function () { closeSheet(); }), btn('Switch', function () { closeSheet(true); o.switchTo().then(function (ok) { OL.forgetRecord(); ui.rec = null; ui.err = ok ? '' : 'Could not switch accounts. Try again.'; refreshRecord(); render(); }); }, '.go')));
      return;
    }
    ui.err = o.why === 'off' ? 'Sign in with Apple is not set up yet.' : 'Could not sign in with Apple. Try again.'; render();
  });
}

function deleteSheet() {
  confirmSheet('Delete your account?', 'Your record and coach name are deleted from the server' + (OL.account().state === 'apple' ? ', and Sideline lets go of your Apple sign-in' : '') + '. Games you already played stay in your friends\' records under the name you had. Games going on now are tied to this account, so they can no longer be played from here; the other coach can end them. This cannot be undone.', 'Delete', function () {
    OL.deleteAccount().then(function (r) {
      if (r === 'deleted') { OL.forgetRecord(); ui.rec = null; ui.recAsked = 0; ui.err = ''; sheet(h('h2', { text: 'Account deleted' }), h('p', { text: 'Everything it kept on the server is gone. A new guest account is made the next time you play a friend.' }), h('div', { style: 'margin-top:14px' }, btn('Done', function () { closeSheet(); go('friend'); }, '.go'))); return; }
      ui.err = r === 'cancel' ? '' : 'Could not delete the account. Check your connection and try again.'; render();
    });
  });
}
