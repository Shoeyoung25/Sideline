// @ts-nocheck
// Copyright (c) 2026 Shuyang Fei. All rights reserved. Not licensed for use, copying or distribution; see LICENSE.
/* board.js: marker strokes (split from board.js). */
import { B, CHALK, DARK, HAND, ORANGE, RED, inside } from './core';

// ---------- marker strokes ----------
export function hash(n) { var x = Math.sin(n * 127.1) * 43758.5453; return x - Math.floor(x); }
// smooth a list of points into a dense polyline
export function dense(pts) {
  if (pts.length < 3) { var a = pts[0], b = pts[pts.length - 1], out0 = [], n0 = Math.max(2, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / 6)); for (var i0 = 0; i0 <= n0; i0++) out0.push([a[0] + (b[0] - a[0]) * i0 / n0, a[1] + (b[1] - a[1]) * i0 / n0]); return out0; }
  var out = [], k, u;
  for (k = 0; k < pts.length - 1; k++) {
    var p0 = pts[Math.max(0, k - 1)], p1 = pts[k], p2 = pts[k + 1], p3 = pts[Math.min(pts.length - 1, k + 2)];
    for (u = 0; u < 1; u += 0.1) { var u2 = u * u, u3 = u2 * u; out.push([0.5 * (2 * p1[0] + (p2[0] - p0[0]) * u + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * u2 + (3 * p1[0] - p0[0] - 3 * p2[0] + p3[0]) * u3), 0.5 * (2 * p1[1] + (p2[1] - p0[1]) * u + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * u2 + (3 * p1[1] - p0[1] - 3 * p2[1] + p3[1]) * u3)]); }
  }
  out.push(pts[pts.length - 1]); return out;
}
export function resample(poly, step) { // even spacing, so a zigzag is drawn the same on a long line as on a short one
  var out = [poly[0]], carry = 0, i; for (i = 1; i < poly.length; i++) { var a = poly[i - 1], b = poly[i], l = Math.hypot(b[0] - a[0], b[1] - a[1]), d = step - carry; while (d <= l) { out.push([a[0] + (b[0] - a[0]) * d / l, a[1] + (b[1] - a[1]) * d / l]); d += step; } carry = l - (d - step); }
  out.push(poly[poly.length - 1]); return out;
}
export function trim(poly, a, b) { // cut a pixels off the start and b off the end
  var len = 0, i, seg = []; for (i = 1; i < poly.length; i++) { var l = Math.hypot(poly[i][0] - poly[i - 1][0], poly[i][1] - poly[i - 1][1]); seg.push(l); len += l; }
  if (len <= a + b + 2) return poly; var out = [], acc = 0;
  for (i = 1; i < poly.length; i++) { var s0 = acc, s1 = acc + seg[i - 1]; acc = s1; if (s1 < a || s0 > len - b) continue;
    var t0 = Math.max(0, (a - s0) / seg[i - 1]), t1 = Math.min(1, (len - b - s0) / seg[i - 1]);
    if (!out.length) out.push([poly[i - 1][0] + (poly[i][0] - poly[i - 1][0]) * t0, poly[i - 1][1] + (poly[i][1] - poly[i - 1][1]) * t0]);
    out.push([poly[i - 1][0] + (poly[i][0] - poly[i - 1][0]) * t1, poly[i - 1][1] + (poly[i][1] - poly[i - 1][1]) * t1]); }
  return out.length > 1 ? out : poly;
}
// kind: cut, pass, drv, scr
export function stroke(ctx, pts, kind, col, lw, seed, frac) {
  var poly = resample(dense(pts), 2.2), n = poly.length, i; if (n < 2) return;
  if (frac != null && frac < 1) { poly = poly.slice(0, Math.max(2, Math.round(n * Math.max(0, frac)))); n = poly.length; if (frac <= 0.02) return; }
  ctx.save(); ctx.strokeStyle = col; ctx.fillStyle = col; ctx.lineWidth = lw; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.shadowColor = 'rgba(0,0,0,0.3)'; ctx.shadowOffsetY = Math.max(1, lw * 0.45); ctx.shadowBlur = 0;
  if (kind === 'pass') ctx.setLineDash([lw * 3.2, lw * 2.6]);
  ctx.beginPath();
  var acc = 0, wig = kind === 'drv', total = (n - 1) * 2.2;
  for (i = 0; i < n; i++) {
    var p = poly[i], q = poly[Math.min(n - 1, i + 1)], o = poly[Math.max(0, i - 1)], dx = q[0] - o[0], dy = q[1] - o[1], l = Math.hypot(dx, dy) || 1, nx = -dy / l, ny = dx / l;
    if (i) acc += Math.hypot(p[0] - poly[i - 1][0], p[1] - poly[i - 1][1]);
    var off = Math.sin(acc / (lw * 13) + seed * 1.7) * lw * 0.26; // a hand is never perfectly straight
    if (wig && acc < total - lw * 4) off += Math.sin(acc / (lw * 1.15)) * lw * 1.25 * Math.min(1, acc / (lw * 3));
    var x = p[0] + nx * off, y = p[1] + ny * off; if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y);
  }
  ctx.stroke(); ctx.setLineDash([]);
  if (frac != null && frac < 0.97) { ctx.restore(); return; } // the arrowhead lands when the line is finished
  var e = poly[n - 1], f = poly[Math.max(0, n - 6)], ax = e[0] - f[0], ay = e[1] - f[1], al = Math.hypot(ax, ay) || 1; ax /= al; ay /= al;
  if (kind === 'scr') { ctx.lineWidth = lw * 1.25; ctx.beginPath(); ctx.moveTo(e[0] - ay * lw * 3.4, e[1] + ax * lw * 3.4); ctx.lineTo(e[0] + ay * lw * 3.4, e[1] - ax * lw * 3.4); ctx.stroke(); }
  else { var hs = lw * 3.6; ctx.beginPath(); ctx.moveTo(e[0] + ax * lw, e[1] + ay * lw); ctx.lineTo(e[0] - ax * hs - ay * hs * 0.55, e[1] - ay * hs + ax * hs * 0.55); ctx.lineTo(e[0] - ax * hs + ay * hs * 0.55, e[1] - ay * hs - ax * hs * 0.55); ctx.closePath(); ctx.fill(); }
  ctx.restore();
}
export function magnet(ctx, x, y, r, col, label, o) {
  o = o || {}; ctx.save();
  if (o.ghost) { ctx.strokeStyle = CHALK; ctx.globalAlpha = 0.75; ctx.lineWidth = Math.max(1.2, r * 0.14); ctx.setLineDash([r * 0.34, r * 0.3]); ctx.beginPath(); ctx.arc(x, y, r * 0.9, 0, Math.PI * 2); ctx.stroke(); ctx.restore(); return; }
  var them = col === RED, sq = o.sq || 0, rx = r * (1 + sq), ry = r * (1 - sq);
  if (o.ring) { ctx.strokeStyle = o.ring; ctx.lineWidth = Math.max(2, r * 0.26); ctx.beginPath(); ctx.arc(x, y, r * 1.55, 0, Math.PI * 2); ctx.stroke(); }
  ctx.fillStyle = 'rgba(0,0,0,0.26)'; ctx.beginPath(); ctx.ellipse(x + r * 0.12, y + r * 0.3, rx, ry, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = them ? DARK : CHALK; ctx.beginPath(); ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); ctx.fill();
  if (!them) { ctx.strokeStyle = DARK; ctx.lineWidth = Math.max(1, r * 0.16); ctx.stroke(); }
  if (o.x || (them && label == null)) { ctx.strokeStyle = CHALK; ctx.lineCap = 'round'; ctx.lineWidth = Math.max(1.4, r * 0.24); ctx.beginPath(); ctx.moveTo(x - r * 0.36, y - r * 0.36); ctx.lineTo(x + r * 0.36, y + r * 0.36); ctx.moveTo(x + r * 0.36, y - r * 0.36); ctx.lineTo(x - r * 0.36, y + r * 0.36); ctx.stroke(); }
  else if (label != null) { ctx.fillStyle = them ? CHALK : DARK; ctx.font = '900 ' + Math.round(r * 1.3) + 'px ' + HAND; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(String(label), x, y + r * 0.08); }
  ctx.restore();
}
export function ball(ctx, x, y, r) { ctx.save(); ctx.fillStyle = ORANGE; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill(); ctx.strokeStyle = DARK; ctx.lineWidth = Math.max(1, r * 0.24); ctx.stroke(); ctx.lineWidth = Math.max(0.8, r * 0.14); ctx.beginPath(); ctx.moveTo(x - r, y); ctx.lineTo(x + r, y); ctx.moveTo(x, y - r); ctx.lineTo(x, y + r); ctx.stroke(); ctx.restore(); }
export function write(ctx, txt, x, y, px, col, align, w) { txt = String(txt).toUpperCase(); ctx.save(); ctx.font = '900 ' + Math.round(px) + 'px ' + HAND; if (!align || align === 'center') x = inside(ctx, x, ctx.measureText(txt).width / 2 + px * 0.15); ctx.textAlign = align || 'center'; ctx.textBaseline = 'middle'; ctx.lineWidth = Math.max(3, px * 0.3); ctx.strokeStyle = DARK; ctx.lineJoin = 'round'; ctx.strokeText(txt, x, y); ctx.fillStyle = !col || col === RED ? CHALK : col; ctx.fillText(txt, x, y); ctx.restore(); }
// a sticker: the one call-out that must be read at a glance (shot quality), on a dark plate with a lip like the buttons
export function plate(ctx, x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }
export function sticker(ctx, txt, x, y, px, dot) {
  txt = String(txt).toUpperCase(); ctx.save(); ctx.font = '900 ' + Math.round(px) + 'px ' + HAND;
  var tw = ctx.measureText(txt).width, d = dot ? px * 0.62 : 0, w = tw + px * 1.1 + d, h = px * 1.55, lip = Math.max(2, px * 0.22);
  x = inside(ctx, x, w / 2); var x0 = x - w / 2, y0 = y - h / 2;
  ctx.fillStyle = 'rgba(0,0,0,0.3)'; plate(ctx, x0, y0 + lip, w, h, h * 0.32); ctx.fill();
  ctx.fillStyle = DARK; plate(ctx, x0, y0, w, h, h * 0.32); ctx.fill();
  if (dot) { ctx.fillStyle = dot; ctx.beginPath(); ctx.arc(x0 + px * 0.55 + d * 0.3, y, px * 0.3, 0, Math.PI * 2); ctx.fill(); }
  ctx.fillStyle = CHALK; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillText(txt, x0 + px * 0.55 + d, y + px * 0.04); ctx.restore();
}
// call-outs on the floor never pile up: each takes the first free spot near its man, in order of importance;
// a minor note with nowhere to go waits for the next frame rather than landing on top of another one
export function placeNotes(ctx, notes, avoid) {
  var put = [];
  notes.sort(function (p, q) { return p.pri - q.pri; }).forEach(function (n) {
    ctx.save(); ctx.font = '900 ' + Math.round(n.px) + 'px ' + HAND; var w = ctx.measureText(String(n.txt).toUpperCase()).width + n.px * (n.sticker ? 1.8 : 0.6), h = n.px * (n.sticker ? 1.6 : 1.1); ctx.restore();
    var tries = n.ys.length ? n.ys : [0], spot = null, k, j, pass;
    for (pass = 0; pass < 2 && !spot; pass++) for (k = 0; k < tries.length && !spot; k++) for (j = 0; j < 3 && !spot; j++) {
      var x = n.x + [0, -w * 0.55, w * 0.55][j], y = n.y + tries[k] * h, ok = true, list = pass ? put : put.concat(avoid);
      for (var q = 0; q < list.length && ok; q++) { var o = list[q]; if (Math.abs(o[0] - x) < (o[2] + w) / 2 && Math.abs(o[1] - y) < (o[3] + h) / 2) ok = false; }
      if (ok) spot = [x, y, w, h];
    }
    if (!spot) { if (n.pri > 1) return; spot = [n.x, n.y, w, h]; }
    put.push(spot); ctx.save(); ctx.globalAlpha = n.alpha == null ? 1 : n.alpha;
    if (n.sticker) sticker(ctx, n.txt, spot[0], spot[1], n.px, n.col); else write(ctx, n.txt, spot[0], spot[1], n.px, n.col);
    ctx.restore();
  });
}
B.magnet = magnet; B.write = write;
