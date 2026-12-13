// @ts-nocheck
// Copyright (c) 2026 Shuyang Fei. All rights reserved. Not licensed for use, copying or distribution; see LICENSE.
/* board.js: the recording player (split from board.js). */
import { B, BLUE, CHALK, DARK, GO, GREEN, HAND, INK, OPEN, ORANGE, RED, TIGHT, fit, label, view } from './core';
var root: any = typeof window !== 'undefined' ? window : globalThis; // window on old Safari, which has no globalThis
import { S } from './state';
import { court } from './court';
import { E } from '@sl/engine';
import { drawSpots } from './diagrams';
import { ball, magnet, placeNotes } from './strokes';

// ---------- the recording player ----------
export var TAG = { 1: 'screened', 2: 'switch', 3: 'beats him', 4: 'cut off', 5: 'double!', 6: 'open', 7: 'denied', 8: 'trap!', 14: 'hot', 15: 'over him', 16: 'open lane!', 9: 'not seen', 10: 'can\'t get it there', 11: 'lane closed', 12: 'leave him', 13: 'stayed on play', 17: 'found him', 21: 'too late', 22: 'tunnel vision', 23: 'can\'t see over', 18: 'saw it coming', 20: 'guessed wrong', 24: 'over the screen', 25: 'jumped it', 26: 'took the spot', 27: 'gambled' }; // 9 to 13: why an open man did not get the ball
B.TAG = TAG; // the note words, shared with the V2 court
// rec: { frames: ['a,b,c', ...], log: [[frame, text, kind]], off }, meta: { names: [10], mine: 0|1, trait: function (i, code) }
B.player = function (cv, rec, meta, cb) {
  var F = rec.frames.map(function (s) { return s.split(',').map(Number); }), n = F.length, FPS = 15, t = -0.6, last = 0, raf = 0, speed = meta.speed || 1, done = false, logAt = 0, trail = [], bt = [], stopped = false, off = rec.off, slowUntil = 0, shotSeen = -1, shotFrom = null, cam = { z: 1, x: 0, y: 0, on: 0 }, trauma = 0, fx = [], lastHolder = -2, sqAt = {}, ended = false, endAt = 0, btrail = [], calm = !!(root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches), tReal = 0;
  function emit(k, v) { if (cb.fx) cb.fx(k, v); }
  // the printed floor never changes during a possession, so it is painted once and copied each frame. While the camera
  // pushes in on a shot it is painted fresh, so the lines stay sharp.
  var floorCache = null;
  function floorOf(ctx, V, wCss, hCss) {
    var dpr = Math.min(3, root.devicePixelRatio || 1), key = wCss + 'x' + hCss + '@' + dpr + S.T.floor + S.T.key + S.T.name;
    if (cam.z > 1.02 || !root.document) { court(ctx, V); return; }
    if (!floorCache || floorCache.key !== key) { var oc = root.document.createElement('canvas'); oc.width = Math.round(wCss * dpr); oc.height = Math.round(hCss * dpr); var c2 = oc.getContext('2d'); c2.setTransform(dpr, 0, 0, dpr, 0, 0); court(c2, V); floorCache = { key: key, cv: oc }; }
    ctx.fillStyle = S.T.out; ctx.fillRect(-wCss, -hCss, wCss * 3, hCss * 3); ctx.drawImage(floorCache.cv, 0, 0, wCss, hCss);
  }
  function pos(f, i) { var h = E.w2h(off, f[5 + i * 3] / 10, f[6 + i * 3] / 10); return [h.hx, h.hy]; }
  // where the last shot went up, so the final picture can mark it (made or missed) even after a skip
  var lastShot = null, relIdx = -1; (function () { for (var k = n - 1; k >= 0; k--) if (F[k][54] >= 0 && F[k][55] > 0) { lastShot = pos(F[k], F[k][54]); while (k > 0 && F[k - 1][54] === F[k][54]) k--; relIdx = k; return; } })(); // relIdx: the moment it left his hand
  function draw() {
    var wCss = meta.w || cv.parentNode.clientWidth || 340, dep = meta.depth || B.DEPTH, hCss = B.size(wCss, dep), ctx = fit(cv, wCss, hCss), V = view(wCss, hCss, dep); V.depth = dep; V.noName = meta.noName;
    // the camera: it pushes in on a shot and shakes on contact. It only moves the picture, never the play.
    var shooting = shotFrom && F[Math.max(0, Math.min(n - 1, Math.floor(t * FPS)))][54] >= 0 && !calm, tz = shooting ? 1.26 : 1, tx = shooting ? (V.X(shotFrom[0]) + V.X(0)) / 2 : wCss / 2, ty = shooting ? (V.Y(shotFrom[1]) + V.Y(5.25)) / 2 : hCss / 2;
    if (!cam.on) { cam.on = 1; cam.x = wCss / 2; cam.y = hCss / 2; }
    cam.z += (tz - cam.z) * 0.1; cam.x += (tx - cam.x) * 0.1; cam.y += (ty - cam.y) * 0.1;
    var shk = calm ? 0 : trauma * trauma * 7, sxo = shk * Math.sin(tReal * 51), syo = shk * Math.sin(tReal * 69);
    var hw = wCss / 2 / cam.z, hh0 = hCss / 2 / cam.z, cx = Math.max(hw, Math.min(wCss - hw, cam.x)), cy = Math.max(hh0, Math.min(hCss - hh0, cam.y)); // the push-in stays on the floor
    ctx.save(); ctx.translate(wCss / 2 + sxo, hCss / 2 + syo); ctx.scale(cam.z, cam.z); ctx.translate(-cx, -cy);
    floorOf(ctx, V, wCss, hCss);
    if (meta.spots && meta.spots.length) drawSpots(ctx, V, meta.spots, true);
    var fp = ended && relIdx >= 0 ? relIdx : Math.max(0, Math.min(n - 1, t * FPS)), i0 = Math.floor(fp), i1 = Math.min(n - 1, i0 + 1), u = fp - i0, a = F[i0], b = F[i1], R = V.s * 1.45, i, P = [];
    for (i = 0; i < 10; i++) { var pa = pos(a, i), pb = pos(b, i), jump = Math.hypot(pb[0] - pa[0], pb[1] - pa[1]) > 12; P.push(jump ? pa : [pa[0] + (pb[0] - pa[0]) * u, pa[1] + (pb[1] - pa[1]) * u]); }
    var ba = E.w2h(off, a[1] / 10, a[2] / 10), bb = E.w2h(off, b[1] / 10, b[2] / 10), bx = ba.hx + (bb.hx - ba.hx) * u, by = ba.hy + (bb.hy - ba.hy) * u, bz = (a[3] + (b[3] - a[3]) * u) / 10, holder = a[4];
    // marker ghosts: where the offense has just been
    if (!trail.length || i0 !== trail[trail.length - 1].f) { trail.push({ f: i0, p: P.slice(off * 5, off * 5 + 5).map(function (q) { return q.slice(); }), b: [bx, by] }); if (trail.length > 26) trail.shift(); }
    ctx.save(); ctx.lineCap = 'round'; ctx.lineWidth = Math.max(1.2, V.s * 0.26);
    for (i = 0; i < 5; i++) { ctx.strokeStyle = 'rgba(255,253,248,0.34)'; ctx.beginPath(); trail.forEach(function (tr, k) { var q = tr.p[i]; if (k) ctx.lineTo(V.X(q[0]), V.Y(q[1])); else ctx.moveTo(V.X(q[0]), V.Y(q[1])); }); ctx.stroke(); }
    ctx.restore();
    // defenders under, offense over
    var mineOff = meta.mine === off;
    for (i = 0; i < 10; i++) { var tm = i < 5 ? 0 : 1; if (tm === off) continue; if (mineOff) magnet(ctx, V.X(P[i][0]), V.Y(P[i][1]), R * 0.94, RED, null, { x: 1 }); else magnet(ctx, V.X(P[i][0]), V.Y(P[i][1]), R, BLUE, (i % 5) + 1); }
    for (i = 0; i < 10; i++) { var tm2 = i < 5 ? 0 : 1; if (tm2 !== off) continue; var sqa = sqAt[i] ? tReal - sqAt[i] : 9; magnet(ctx, V.X(P[i][0]), V.Y(P[i][1]), R, mineOff ? BLUE : RED, (i % 5) + 1, { ring: holder === i ? GO : null, sq: sqa < 0.2 ? 0.2 * Math.sin(sqa / 0.2 * Math.PI) : 0 }); }
    if (holder >= 0 && holder !== lastHolder) { if (lastHolder !== -2) { sqAt[holder] = tReal; emit('catch'); } lastHolder = holder; if (cb.hold) cb.hold(holder); }
    var order = [], taken = [], lpx = Math.max(9.5, V.s * 1.25); for (i = 0; i < 10; i++) order.push(i);
    order.sort(function (p, q) { var sp = (p === holder || p === a[54] ? 0 : (p < 5 ? 0 : 1) === off ? 1 : 2), sq2 = (q === holder || q === a[54] ? 0 : (q < 5 ? 0 : 1) === off ? 1 : 2); return sp - sq2; });
    ctx.save(); ctx.font = '800 ' + Math.round(lpx * 0.9) + 'px ' + HAND;
    order.forEach(function (i) { var nm = String(meta.names[i]).toUpperCase(), lx = V.X(P[i][0]), ly = V.Y(P[i][1]) + R * 1.72, hw = ctx.measureText(nm).width / 2 + 3, hh = lpx * 0.62, k, bad = false;
      for (k = 0; k < 10 && !bad; k++) if (k !== i && Math.abs(V.X(P[k][0]) - lx) < hw + R * 0.8 && Math.abs(V.Y(P[k][1]) - ly) < hh + R * 0.8) bad = true;
      for (k = 0; k < taken.length && !bad; k++) if (Math.abs(taken[k][0] - lx) < taken[k][2] + hw && Math.abs(taken[k][1] - ly) < taken[k][3] + hh) bad = true;
      if (bad) return; taken.push([lx, ly, hw, hh]); label(ctx, meta.names[i], lx, ly, lpx, (i < 5 ? 0 : 1) === meta.mine ? BLUE : RED); });
    ctx.restore();
    // ball: in the air it leaves a short comet, so a pass reads as a pass
    var bnow = [V.X(bx) + (holder >= 0 ? R * 0.8 : 0), V.Y(by) - (holder >= 0 ? R * 0.8 : 0) - Math.min(bz, 12) * V.s * 0.22];
    if (holder < 0 && !ended) { var lb = btrail[btrail.length - 1]; if (!lb || Math.hypot(lb[0] - bnow[0], lb[1] - bnow[1]) > V.s * 0.5) btrail.push([bnow[0], bnow[1], tReal]); }
    btrail = btrail.filter(function (q) { return tReal - q[2] < 0.45; });
    btrail.forEach(function (q, k) { var ag = (tReal - q[2]) / 0.45; ctx.fillStyle = 'rgba(255,122,26,' + (0.55 * (1 - ag)).toFixed(3) + ')'; ctx.beginPath(); ctx.arc(q[0], q[1], V.s * 0.5 * (1 - ag * 0.6), 0, Math.PI * 2); ctx.fill(); });
    var lift = Math.min(bz, 12) * V.s * 0.22, br = V.s * (0.62 + Math.min(bz, 12) * 0.03), bpx = V.X(bx) + (holder >= 0 ? R * 0.8 : 0), bpy = V.Y(by) - (holder >= 0 ? R * 0.8 : 0);
    if (holder < 0) { ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.beginPath(); ctx.ellipse(bpx, bpy + V.s * 0.3, br, br * 0.5, 0, 0, Math.PI * 2); ctx.fill(); }
    ball(ctx, bpx, bpy - lift, br);
    // handwritten notes over heads, the shot's contest and its quality: gathered first, then laid out so none sits on another
    var notes = [], avoid = taken.map(function (q) { return [q[0], q[1], q[2] * 2, q[3] * 2]; }), npx = Math.max(12, V.s * 1.75);
    for (i = 0; i < 10; i++) avoid.push([V.X(P[i][0]), V.Y(P[i][1]), R * 2, R * 2]);
    // once it is over only the verdict talks, so the trait and tag notes stop
    for (i = 0; i < 3 && !ended; i++) { var c = a[44 + i * 3], who = a[45 + i * 3], age = a[46 + i * 3] / 10; if (!c) continue; var txt = TAG[c] || (c >= 30 && meta.trait ? meta.trait(who, c) : ''); if (!txt) continue;
      notes.push({ txt: txt, x: V.X(P[who][0]), y: V.Y(P[who][1]) - R * 1.9 - age * V.s * 1.2, px: npx, col: c >= 30 ? GREEN : INK, alpha: Math.max(0, 1 - age / 1.4), pri: 2, ys: [0, -1, -2, 1.9] }); }
    if (a[54] >= 0 && a[55] > 0) { // a shot is in the air: show who was on him and how close, so the result is no mystery
      if (shotSeen !== a[54] * 1000 + Math.floor(i0 / 30)) { shotSeen = a[54] * 1000 + Math.floor(i0 / 30); shotFrom = P[a[54]].slice(); if (!ended) { slowUntil = performance.now() + 620; emit('shot'); if (a[58]) { trauma = Math.min(1, trauma + 0.7); emit('block'); } } }
      var sx = V.X(shotFrom[0]), sy = V.Y(shotFrom[1]), cdi = a[56], cd = a[57] / 10;
      ctx.save(); ctx.strokeStyle = 'rgba(255,122,26,0.95)'; ctx.setLineDash([V.s * 0.7, V.s * 0.7]); ctx.lineWidth = Math.max(1.2, V.s * 0.22); ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(V.X(0), V.Y(5.25)); ctx.stroke(); ctx.restore();
      if (cdi >= 0) { var dq = P[cdi], dx = V.X(dq[0]), dy = V.Y(dq[1]), ux = sx - dx, uy = sy - dy, ul = Math.hypot(ux, uy) || 1; ux /= ul; uy /= ul; var hx0 = dx + ux * Math.min(ul - R * 0.9, R * 2.1), hy0 = dy + uy * Math.min(ul - R * 0.9, R * 2.1), opn = Math.max(0, Math.min(1, (cd - 1.5) / 4.5)), tight = opn < 0.3;
        ctx.save(); ctx.strokeStyle = DARK; ctx.lineCap = 'round'; ctx.lineWidth = Math.max(2.5, V.s * 0.5); ctx.globalAlpha = tight ? 1 : 0.6; ctx.beginPath(); ctx.moveTo(dx + ux * R, dy + uy * R); ctx.lineTo(hx0, hy0); ctx.moveTo(hx0 - uy * R * 0.75, hy0 + ux * R * 0.75); ctx.lineTo(hx0 + uy * R * 0.75, hy0 - ux * R * 0.75); ctx.stroke(); ctx.restore();
        notes.push({ txt: a[58] ? 'BLOCKED!' : tight ? 'hand in his face' : opn < 0.55 ? 'contest' : 'late closeout', x: dx, y: dy - R * 2.0, px: Math.max(12, V.s * (a[58] ? 2.4 : 1.75)), col: RED, pri: 1, ys: [0, -1, 1.9, -2] }); }
      var sp = shotFrom, ow = Math.max(0, Math.min(1, (a[57] / 10 - 1.5) / 4.5)), q = ow >= 0.85 ? 'wide open' : ow >= 0.55 ? 'open' : ow >= 0.3 ? 'contested' : 'smothered'; // you see how open he is, not his odds
      notes.push({ txt: q, x: V.X(sp[0]), y: V.Y(sp[1]) + R * 3.0, px: Math.max(11, V.s * 1.45), col: ow >= 0.55 ? OPEN : TIGHT, sticker: true, pri: 0, ys: [0, 1, -3.4, 2] }); }
    placeNotes(ctx, notes, avoid);
    if (i0 >= n - 1 && !ended) { ended = true; endAt = tReal; if (rec.pts > 0) { fx.push({ k: 'score', t0: tReal, three: rec.pts >= 3 }); trauma = Math.min(1, trauma + (rec.pts >= 3 ? 0.55 : 0.4)); emit('make', rec.pts); } else emit('miss'); }
    fx = fx.filter(function (f) { var age = (tReal - f.t0) / 0.7; if (age >= 1) return false; // a made basket: rings roll out from the rim
      for (var q = 0; q < 3; q++) { var ag = age - q * 0.14; if (ag <= 0) continue; ctx.save(); ctx.globalAlpha = Math.max(0, 0.9 * (1 - ag)); ctx.strokeStyle = GO; ctx.lineWidth = Math.max(2, V.s * 0.5 * (1 - ag)); ctx.beginPath(); ctx.arc(V.X(0), V.Y(5.25), V.s * (1.4 + ag * (f.three ? 16 : 11)), 0, Math.PI * 2); ctx.stroke(); ctx.restore(); } return true; });
    if (ended && lastShot) { // the shot chart mark: a filled ball where it went in from, a chalk X where it did not
      var ea = calm ? 1 : Math.min(1, (tReal - endAt) / 0.35), mx = V.X(lastShot[0]), my = V.Y(lastShot[1]), mr = V.s * 1.15 * (calm ? 1 : 0.6 + 0.4 * ea);
      ctx.save(); ctx.globalAlpha = ea; ctx.lineCap = 'round';
      if (rec.pts > 0) { ctx.fillStyle = ORANGE; ctx.strokeStyle = DARK; ctx.lineWidth = Math.max(1.5, V.s * 0.3); ctx.beginPath(); ctx.arc(mx, my, mr, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); }
      else { ctx.strokeStyle = DARK; ctx.lineWidth = Math.max(3, V.s * 0.62); ctx.beginPath(); ctx.moveTo(mx - mr, my - mr); ctx.lineTo(mx + mr, my + mr); ctx.moveTo(mx + mr, my - mr); ctx.lineTo(mx - mr, my + mr); ctx.stroke(); ctx.strokeStyle = CHALK; ctx.lineWidth = Math.max(1.6, V.s * 0.32); ctx.stroke(); }
      ctx.restore(); }
    ctx.restore();
    if (cb.clock) cb.clock(a[0] / 10); if (cb.prog) cb.prog(Math.min(1, fp / Math.max(1, n - 1)));
    while (logAt < rec.log.length && rec.log[logAt][0] <= i0) { if (cb.log) cb.log(rec.log[logAt][1], rec.log[logAt][2]); logAt++; }
  }
  function loop(now) {
    if (stopped) return; var dt = Math.min(0.1, (now - last) / 1000); last = now; tReal += dt; trauma = Math.max(0, trauma - dt * 1.7); t += dt * speed * (now < slowUntil ? 0.3 : 1); draw();
    if (t * FPS >= n + 9 && !done) { done = true; if (cb.done) cb.done(); return; }
    raf = requestAnimationFrame(loop);
  }
  var api = {
    start: function () { stopped = false; done = false; ended = false; fx = []; btrail = []; lastHolder = -2; cam.on = 0; cam.z = 1; t = -0.6; logAt = 0; trail = []; last = performance.now(); cancelAnimationFrame(raf); raf = requestAnimationFrame(loop); },
    stop: function () { stopped = true; cancelAnimationFrame(raf); }, speed: function (v) { speed = v; },
    skip: function () { t = (n + 9) / FPS; ended = true; endAt = tReal - 1; btrail = []; shotFrom = null; shotSeen = -1; cam.on = 0; cam.z = 1; fx = []; while (logAt < rec.log.length) { if (cb.log) cb.log(rec.log[logAt][1], rec.log[logAt][2]); logAt++; } draw(); if (!done) { done = true; stopped = true; cancelAnimationFrame(raf); if (cb.done) cb.done(); } },
    still: function () { draw(); }
  };
  return api;
};
