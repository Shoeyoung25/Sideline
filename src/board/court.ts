// @ts-nocheck
// Copyright (c) 2026 Shuyang Fei. All rights reserved. Not licensed for use, copying or distribution; see LICENSE.
/* board.js: the printed court (split from board.js). */
import { S } from './state';
import { B, GYMS, HAND, ORANGE, PRINT, fit, view } from './core';

// ---------- the printed court ----------
export function court(ctx, V) {
  var X = V.X, Y = V.Y, s = V.s, lw = Math.max(1.5, s * 0.3), a = Math.acos(22 / 23.75), i;
  ctx.save(); ctx.fillStyle = S.T.out; ctx.fillRect(-V.w, -V.h, V.w * 3, V.h * 3);
  ctx.fillStyle = S.T.floor; ctx.fillRect(X(-25), Y(0), 50 * s, 94 * s);
  if (S.T.wood) { ctx.save(); ctx.globalAlpha = 0.35; ctx.fillStyle = S.T.wood; for (var bx = -25; bx < 25; bx += 2.5) ctx.fillRect(X(bx + 1.25), Y(0), 1.25 * s, 94 * s); ctx.restore(); } // maple boards, as on the V2 court
  ctx.fillStyle = S.T.arc; ctx.beginPath(); ctx.moveTo(X(-22), Y(0)); ctx.lineTo(X(-22), Y(5.25 + 23.75 * Math.sin(a))); ctx.arc(X(0), Y(5.25), 23.75 * s, Math.PI - a, a, true); ctx.lineTo(X(22), Y(0)); ctx.closePath(); ctx.fill();
  ctx.fillStyle = S.T.key; ctx.fillRect(X(-8), Y(0), 16 * s, 19 * s);
  if (S.T.wood) { // the V2 court's center circle (navy, an orange dot) and the gym's name in chalk across the far half
    ctx.fillStyle = S.T.key; ctx.globalAlpha = 0.92; ctx.beginPath(); ctx.arc(X(0), Y(47), 6 * s, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = ORANGE; ctx.globalAlpha = 0.9; ctx.beginPath(); ctx.arc(X(0), Y(47), 2 * s, 0, Math.PI * 2); ctx.fill(); ctx.globalAlpha = 1;
    if (s > 4 && !V.noName) { var nm2 = String(S.T.name || '').toUpperCase(); ctx.save(); ctx.globalAlpha = 0.18; ctx.fillStyle = PRINT; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = '900 ' + Math.round(s * 2.4) + 'px ' + HAND; ctx.translate(X(0), Y(Math.min(38, (V.depth || 47) - 4))); ctx.fillText(nm2.split('').join(String.fromCharCode(8202)), 0, 0); ctx.restore(); }
  } else if (s > 4) { // center court belongs to the gym: its letter in the circle, its name painted tone on tone across the far half
    var nm = String(S.T.name || '').toUpperCase(), mono = nm.replace(/^THE /, '').charAt(0);
    ctx.fillStyle = S.T.key; ctx.beginPath(); ctx.arc(X(0), Y(47), 6 * s, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = S.T.floor; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = '900 ' + Math.round(s * 7.4) + 'px ' + HAND; ctx.fillText(mono, X(0), Y(47) + s * 0.5);
    if (!V.noName) { ctx.fillStyle = S.T.arc; ctx.font = '900 ' + Math.round(s * 5.6) + 'px ' + HAND; var tw = ctx.measureText(nm).width, mx = 44 * s; ctx.save(); ctx.translate(X(0), Y(61)); if (tw > mx) ctx.scale(mx / tw, 1); ctx.fillText(nm, 0, 0); ctx.restore(); }
  }
  ctx.strokeStyle = PRINT; ctx.lineWidth = lw; ctx.lineJoin = 'round'; ctx.lineCap = 'butt';
  ctx.strokeRect(X(-25), Y(0), 50 * s, 94 * s); ctx.beginPath(); ctx.moveTo(X(-25), Y(47)); ctx.lineTo(X(25), Y(47)); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(X(-22), Y(0)); ctx.lineTo(X(-22), Y(5.25 + 23.75 * Math.sin(a))); ctx.arc(X(0), Y(5.25), 23.75 * s, Math.PI - a, a, true); ctx.lineTo(X(22), Y(0)); ctx.stroke();
  ctx.strokeRect(X(-8), Y(0), 16 * s, 19 * s);
  ctx.beginPath(); ctx.arc(X(0), Y(19), 6 * s, 0, Math.PI); ctx.stroke();
  ctx.save(); ctx.setLineDash([s * 0.95, s * 0.95]); ctx.beginPath(); ctx.arc(X(0), Y(19), 6 * s, Math.PI, Math.PI * 2); ctx.stroke(); ctx.restore();
  ctx.beginPath(); ctx.arc(X(0), Y(47), 6 * s, 0, Math.PI * 2); ctx.stroke();
  if (s > 4) { // lane hash marks and the restricted arc: only where there is room to read them
    ctx.beginPath(); [7, 8, 11, 14].forEach(function (d) { ctx.moveTo(X(-8), Y(d)); ctx.lineTo(X(-8) - s * 0.9, Y(d)); ctx.moveTo(X(8), Y(d)); ctx.lineTo(X(8) + s * 0.9, Y(d)); }); ctx.stroke();
    ctx.beginPath(); ctx.arc(X(0), Y(5.25), 4 * s, 0, Math.PI); ctx.stroke();
    if (S.T.wood) { ctx.beginPath(); ctx.arc(X(0), Y(47), 2 * s, 0, Math.PI * 2); ctx.moveTo(X(-25), Y(28)); ctx.lineTo(X(-22), Y(28)); ctx.moveTo(X(25), Y(28)); ctx.lineTo(X(22), Y(28)); ctx.stroke(); // the small circle and the 28 foot hash marks
      ctx.save(); ctx.globalAlpha = 0.5; ctx.lineWidth = lw * 0.7; ctx.beginPath(); ctx.moveTo(X(-6), Y(0)); ctx.lineTo(X(-6), Y(19)); ctx.moveTo(X(6), Y(0)); ctx.lineTo(X(6), Y(19)); ctx.stroke(); ctx.restore(); }
  }
  ctx.lineWidth = Math.max(2, s * 0.42); ctx.beginPath(); ctx.moveTo(X(-3), Y(4)); ctx.lineTo(X(3), Y(4)); ctx.stroke();
  ctx.strokeStyle = ORANGE; ctx.lineWidth = Math.max(1.5, s * 0.3); ctx.beginPath(); ctx.arc(X(0), Y(5.25), 0.95 * s, 0, Math.PI * 2); ctx.stroke();
  ctx.restore();
}
B.court = court;
// just the floor: banners, backdrops
B.floor = function (cv, wCss, depth, gym, flip) { var keep = S.T, hCss = B.size(wCss, depth), ctx = fit(cv, wCss, hCss), V = view(wCss, hCss, depth); V.depth = depth; if (gym) { var g = GYMS[gym] || GYMS.rec; S.T = g; } court(ctx, V); S.T = keep; return V; };
