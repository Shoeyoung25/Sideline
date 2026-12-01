/* Sideline: the whiteboard. Everything drawn on a canvas lives here: the printed court, the magnets,
   coaching notation (solid = cut, dashed = pass, zigzag = dribble, T = screen), the play diagrams,
   the recording player and the play drawing tool. Half-court coordinates: x -25..25, y = feet from the baseline, hoop at (0, 5.25). */
(function (root) {
  'use strict';
  var B = {}, E = root.BBEngine;
  var CHALK = '#fffdf8', DARK = '#14151c', GO = '#ffd23f';
  var INK = CHALK, GREY = 'rgba(255,253,248,0.42)', PRINT = CHALK, BLUE = CHALK, RED = DARK, GREEN = GO, ORANGE = '#ff7a1a', BOARD = '#1e8f8a';
  B.COL = { ink: INK, blue: BLUE, red: RED, green: GREEN, go: GO };
  // every gym has its own paint. On defense the paint flips, so the floor itself says which end you are on.
  var GYMS = {
    home: { name: 'Sideline', out: '#0b1531', floor: '#13234c', arc: '#162956', key: '#1c3270' }, // the front door: night-game navy, the ball is the only color
    rec: { name: 'Rec Center', out: '#0d5a5e', floor: '#1e8f8a', arc: '#187d79', key: '#f2684a' },
    annex: { name: 'The Annex', out: '#232879', floor: '#3d49d6', arc: '#3440c2', key: '#ff8ab0' },
    top: { name: 'Blacktop', out: '#202229', floor: '#474b59', arc: '#3c404d', key: '#2fae7c' },
    gym: { name: 'Field House', out: '#152247', floor: '#c98a3f', arc: '#bc7d33', key: '#24418c' }
  };
  function shade(hex, f) { var n = parseInt(hex.slice(1), 16), r = n >> 16, g = (n >> 8) & 255, b = n & 255; r = Math.round(r * f); g = Math.round(g * f); b = Math.round(b * f); return '#' + ((1 << 24) + (Math.min(255, r) << 16) + (Math.min(255, g) << 8) + Math.min(255, b)).toString(16).slice(1); }
  var T = GYMS.rec;
  B.GYMS = GYMS;
  B.theme = function (id, flip) {
    var g = GYMS[id] || GYMS.rec; T = flip ? { name: g.name, floor: shade(g.key, 0.92), arc: shade(g.key, 0.8), key: g.floor, out: shade(g.key, 0.46) } : g; BOARD = T.floor;
    if (root.document) { var st = root.document.documentElement.style; st.setProperty('--out', T.out); st.setProperty('--floor', T.floor); st.setProperty('--key', T.key); st.setProperty('--arc', T.arc); var m = root.document.querySelector('meta[name=theme-color]'); if (m) m.setAttribute('content', T.out); }
    return T;
  };
  var HAND = '"Archivo", "Roboto", "Helvetica Neue", Arial, sans-serif';
  var PRINTF = HAND;
  // keep a name on the canvas: a player on the sideline gets his label nudged in rather than cut in half
  function inside(ctx, x, half) { if (!ctx.getTransform) return x; var m = ctx.getTransform(), a = m.a || 1, sx = a * x + m.e, lo = (half + 2) * a, hi = ctx.canvas.width - (half + 2) * a; if (hi <= lo) return x; return (Math.max(lo, Math.min(hi, sx)) - m.e) / a; }
  function label(ctx, txt, x, y, px, col) { txt = String(txt).toUpperCase(); px = px * 0.9; ctx.save(); ctx.font = '800 ' + Math.round(px) + 'px ' + HAND; x = inside(ctx, x, ctx.measureText(txt).width / 2 + px * 0.15); ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round'; ctx.lineWidth = Math.max(2.5, px * 0.3); ctx.strokeStyle = 'rgba(20,21,28,0.55)'; ctx.strokeText(txt, x, y); ctx.fillStyle = col === RED ? 'rgba(255,253,248,0.72)' : CHALK; ctx.fillText(txt, x, y); ctx.restore(); }
  B.DEPTH = 37; // feet of court shown, from the baseline out

  function fit(cv, wCss, hCss) {
    var dpr = Math.min(3, root.devicePixelRatio || 1);
    if (cv.width !== Math.round(wCss * dpr) || cv.height !== Math.round(hCss * dpr)) { cv.width = Math.round(wCss * dpr); cv.height = Math.round(hCss * dpr); cv.style.width = wCss + 'px'; cv.style.height = hCss + 'px'; }
    var ctx = cv.getContext('2d'); ctx.setTransform(dpr, 0, 0, dpr, 0, 0); return ctx;
  }
  // a view maps feet to pixels
  function view(w, h, depth) { var s = Math.min(w / 53, h / ((depth || B.DEPTH) + 2.5)); return { s: s, w: w, h: h, ox: w / 2, oy: s * 1.4, X: function (hx) { return w / 2 + hx * s; }, Y: function (hy) { return s * 1.4 + hy * s; }, hx: function (px) { return (px - w / 2) / s; }, hy: function (py) { return (py - s * 1.4) / s; } }; }
  B.size = function (wCss, depth) { return Math.round(wCss / 53 * ((depth || B.DEPTH) + 2.5)); };

  // ---------- the printed court ----------
  function court(ctx, V) {
    var X = V.X, Y = V.Y, s = V.s, lw = Math.max(1.5, s * 0.3), a = Math.acos(22 / 23.75), i;
    ctx.save(); ctx.fillStyle = T.out; ctx.fillRect(-V.w, -V.h, V.w * 3, V.h * 3);
    ctx.fillStyle = T.floor; ctx.fillRect(X(-25), Y(0), 50 * s, 94 * s);
    ctx.fillStyle = T.arc; ctx.beginPath(); ctx.moveTo(X(-22), Y(0)); ctx.lineTo(X(-22), Y(5.25 + 23.75 * Math.sin(a))); ctx.arc(X(0), Y(5.25), 23.75 * s, Math.PI - a, a, true); ctx.lineTo(X(22), Y(0)); ctx.closePath(); ctx.fill();
    ctx.fillStyle = T.key; ctx.fillRect(X(-8), Y(0), 16 * s, 19 * s);
    if (s > 4) { // center court belongs to the gym: its letter in the circle, its name painted tone on tone across the far half
      var nm = String(T.name || '').toUpperCase(), mono = nm.replace(/^THE /, '').charAt(0);
      ctx.fillStyle = T.key; ctx.beginPath(); ctx.arc(X(0), Y(47), 6 * s, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = T.floor; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = '900 ' + Math.round(s * 7.4) + 'px ' + HAND; ctx.fillText(mono, X(0), Y(47) + s * 0.5);
      if (!V.noName) { ctx.fillStyle = T.arc; ctx.font = '900 ' + Math.round(s * 5.6) + 'px ' + HAND; var tw = ctx.measureText(nm).width, mx = 44 * s; ctx.save(); ctx.translate(X(0), Y(61)); if (tw > mx) ctx.scale(mx / tw, 1); ctx.fillText(nm, 0, 0); ctx.restore(); }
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
    }
    ctx.lineWidth = Math.max(2, s * 0.42); ctx.beginPath(); ctx.moveTo(X(-3), Y(4)); ctx.lineTo(X(3), Y(4)); ctx.stroke();
    ctx.strokeStyle = ORANGE; ctx.lineWidth = Math.max(1.5, s * 0.3); ctx.beginPath(); ctx.arc(X(0), Y(5.25), 0.95 * s, 0, Math.PI * 2); ctx.stroke();
    ctx.restore();
  }
  B.court = court;
  // just the floor: banners, backdrops
  B.floor = function (cv, wCss, depth, gym, flip) { var keep = T, hCss = B.size(wCss, depth), ctx = fit(cv, wCss, hCss), V = view(wCss, hCss, depth); V.depth = depth; if (gym) { var g = GYMS[gym] || GYMS.rec; T = g; } court(ctx, V); T = keep; return V; };

  // ---------- marker strokes ----------
  function hash(n) { var x = Math.sin(n * 127.1) * 43758.5453; return x - Math.floor(x); }
  // smooth a list of points into a dense polyline
  function dense(pts) {
    if (pts.length < 3) { var a = pts[0], b = pts[pts.length - 1], out0 = [], n0 = Math.max(2, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / 6)); for (var i0 = 0; i0 <= n0; i0++) out0.push([a[0] + (b[0] - a[0]) * i0 / n0, a[1] + (b[1] - a[1]) * i0 / n0]); return out0; }
    var out = [], k, u;
    for (k = 0; k < pts.length - 1; k++) {
      var p0 = pts[Math.max(0, k - 1)], p1 = pts[k], p2 = pts[k + 1], p3 = pts[Math.min(pts.length - 1, k + 2)];
      for (u = 0; u < 1; u += 0.1) { var u2 = u * u, u3 = u2 * u; out.push([0.5 * (2 * p1[0] + (p2[0] - p0[0]) * u + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * u2 + (3 * p1[0] - p0[0] - 3 * p2[0] + p3[0]) * u3), 0.5 * (2 * p1[1] + (p2[1] - p0[1]) * u + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * u2 + (3 * p1[1] - p0[1] - 3 * p2[1] + p3[1]) * u3)]); }
    }
    out.push(pts[pts.length - 1]); return out;
  }
  function resample(poly, step) { // even spacing, so a zigzag is drawn the same on a long line as on a short one
    var out = [poly[0]], carry = 0, i; for (i = 1; i < poly.length; i++) { var a = poly[i - 1], b = poly[i], l = Math.hypot(b[0] - a[0], b[1] - a[1]), d = step - carry; while (d <= l) { out.push([a[0] + (b[0] - a[0]) * d / l, a[1] + (b[1] - a[1]) * d / l]); d += step; } carry = l - (d - step); }
    out.push(poly[poly.length - 1]); return out;
  }
  function trim(poly, a, b) { // cut a pixels off the start and b off the end
    var len = 0, i, seg = []; for (i = 1; i < poly.length; i++) { var l = Math.hypot(poly[i][0] - poly[i - 1][0], poly[i][1] - poly[i - 1][1]); seg.push(l); len += l; }
    if (len <= a + b + 2) return poly; var out = [], acc = 0;
    for (i = 1; i < poly.length; i++) { var s0 = acc, s1 = acc + seg[i - 1]; acc = s1; if (s1 < a || s0 > len - b) continue;
      var t0 = Math.max(0, (a - s0) / seg[i - 1]), t1 = Math.min(1, (len - b - s0) / seg[i - 1]);
      if (!out.length) out.push([poly[i - 1][0] + (poly[i][0] - poly[i - 1][0]) * t0, poly[i - 1][1] + (poly[i][1] - poly[i - 1][1]) * t0]);
      out.push([poly[i - 1][0] + (poly[i][0] - poly[i - 1][0]) * t1, poly[i - 1][1] + (poly[i][1] - poly[i - 1][1]) * t1]); }
    return out.length > 1 ? out : poly;
  }
  // kind: cut, pass, drv, scr
  function stroke(ctx, pts, kind, col, lw, seed, frac) {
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
  function magnet(ctx, x, y, r, col, label, o) {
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
  function ball(ctx, x, y, r) { ctx.save(); ctx.fillStyle = ORANGE; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill(); ctx.strokeStyle = DARK; ctx.lineWidth = Math.max(1, r * 0.24); ctx.stroke(); ctx.lineWidth = Math.max(0.8, r * 0.14); ctx.beginPath(); ctx.moveTo(x - r, y); ctx.lineTo(x + r, y); ctx.moveTo(x, y - r); ctx.lineTo(x, y + r); ctx.stroke(); ctx.restore(); }
  function write(ctx, txt, x, y, px, col, align, w) { txt = String(txt).toUpperCase(); ctx.save(); ctx.font = '900 ' + Math.round(px) + 'px ' + HAND; if (!align || align === 'center') x = inside(ctx, x, ctx.measureText(txt).width / 2 + px * 0.15); ctx.textAlign = align || 'center'; ctx.textBaseline = 'middle'; ctx.lineWidth = Math.max(3, px * 0.3); ctx.strokeStyle = DARK; ctx.lineJoin = 'round'; ctx.strokeText(txt, x, y); ctx.fillStyle = !col || col === RED ? CHALK : col; ctx.fillText(txt, x, y); ctx.restore(); }
  // a sticker: the one call-out that must be read at a glance (shot quality), on a dark plate with a lip like the buttons
  function plate(ctx, x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }
  function sticker(ctx, txt, x, y, px, dot) {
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
  function placeNotes(ctx, notes, avoid) {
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

  // ---------- play diagrams ----------
  // where everyone is and who has the ball after each step
  function states(play) {
    var pos = play.setup.map(function (p) { return [p[0], p[1]]; }), holder = play.ball || 0, out = [{ pos: pos.map(function (p) { return p.slice(); }), ball: holder }];
    (play.beats || []).forEach(function (bt) {
      var start = pos.map(function (p) { return p.slice(); });
      bt.forEach(function (a) { if (a.k === 'pass') holder = a.to; });
      bt.forEach(function (a) { if (a.k === 'ho') { pos[a.to] = start[a.s].slice(); holder = a.to; } });
      bt.forEach(function (a) { if ((a.k === 'mv' || a.k === 'scr' || a.k === 'drv' || a.k === 'lay') && a.x != null) pos[a.s] = [a.x, a.y]; });
      out.push({ pos: pos.map(function (p) { return p.slice(); }), ball: holder });
    });
    return out;
  }
  B.states = states;
  function actPts(a, from, st0, V) { // pixel points for one action
    var pts = [[V.X(from[0]), V.Y(from[1])]];
    if (a.k === 'pass') { pts.push([V.X(st0.end[a.to][0]), V.Y(st0.end[a.to][1])]); return pts; }
    if (a.k === 'ho') { return [[V.X(st0.start[a.to][0]), V.Y(st0.start[a.to][1])]].concat((a.w || []).map(function (q) { return [V.X(q[0]), V.Y(q[1])]; }), [[V.X(st0.start[a.s][0]), V.Y(st0.start[a.s][1])]]); }
    var w = a.w || (a.c ? [a.c] : []); w.forEach(function (q) { pts.push([V.X(q[0]), V.Y(q[1])]); }); pts.push([V.X(a.x), V.Y(a.y)]); return pts;
  }
  function drawBeat(ctx, V, play, st, bi, col, lw, R, frac) {
    var bt = play.beats[bi], S0 = { start: st[bi].pos, end: st[bi + 1].pos };
    bt.forEach(function (a, ai) {
      if (a.k === 'opt') return;
      if (a.k === 'sh') { if (frac != null && frac < 0.9) return; var p = S0.end[a.s], x = V.X(p[0]), y = V.Y(p[1]); ctx.save(); ctx.strokeStyle = col; ctx.lineWidth = lw; ctx.setLineDash([lw * 1.5, lw * 1.8]); ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(V.X(0), V.Y(5.25)); ctx.stroke(); ctx.restore(); write(ctx, 'shot', (x + V.X(0)) / 2 + R, (y + V.Y(5.25)) / 2, R * 1.15, col); return; }
      var from = a.k === 'ho' ? S0.start[a.to] : (a.k === 'pass' ? S0.end[a.s] : S0.start[a.s]);
      var hoT = bt.filter(function (b) { return b.k === 'ho' && b.to === a.s; })[0]; if (hoT && (a.k === 'drv' || a.k === 'lay')) from = S0.start[hoT.s]; // he dribbles on from where he took it
      if (a.k === 'pass') { var pre = bt.some(function (b) { return (b.k === 'drv' || b.k === 'lay') && b.s === a.s; }); from = pre ? S0.end[a.s] : S0.start[a.s]; }
      var pts = actPts(a, from, S0, V), kind = a.k === 'mv' ? 'cut' : a.k === 'lay' ? 'drv' : a.k === 'ho' ? 'cut' : a.k;
      stroke(ctx, trim(dense(pts), R * 1.1, a.k === 'pass' ? R * 1.2 : R * 0.2), kind, col, lw, bi * 31 + ai * 7 + 1, frac);
    });
  }
  // opt: { step: only draw up to this step (editor), nums: lineup numbers, names: [5] labels under magnets, defs: [[x,y]] red X marks, small: card size }
  B.diagram = function (cv, play, wCss, opt) {
    opt = opt || {}; var depth = opt.depth || 36, hCss = B.size(wCss, depth), ctx = fit(cv, wCss, hCss), V = view(wCss, hCss, depth); V.depth = depth; V.noName = opt.noName;
    ctx.clearRect(0, 0, wCss, hCss); court(ctx, V);
    var st = states(play), n = play.beats.length, upto = opt.step == null ? n : opt.step, R = V.s * (opt.small ? 1.9 : 1.62), lw = Math.max(1.8, V.s * (opt.small ? 0.5 : 0.42)), k;
    (opt.defs || []).forEach(function (d) { magnet(ctx, V.X(d[0]), V.Y(d[1]), R * 0.86, RED, null, { x: 1 }); });
    for (k = 0; k < Math.min(n, upto); k++) { var fr = opt.ink == null ? null : Math.max(0, Math.min(1, opt.ink - k)); if (fr === 0) break; drawBeat(ctx, V, play, st, k, opt.step != null && k < upto - 1 ? GREY : INK, lw, R, fr); }
    var at = opt.step != null ? st[Math.max(0, Math.min(n, upto - 1))] : st[0], endS = opt.step != null && upto >= 1 ? st[Math.min(n, upto)] : null;
    if (endS) for (k = 0; k < 5; k++) if (endS.pos[k][0] !== at.pos[k][0] || endS.pos[k][1] !== at.pos[k][1]) magnet(ctx, V.X(endS.pos[k][0]), V.Y(endS.pos[k][1]), R, BLUE, null, { ghost: 1 });
    for (k = 0; k < 5; k++) {
      var p = at.pos[k], x = V.X(p[0]), y = V.Y(p[1]);
      magnet(ctx, x, y, R, BLUE, (opt.nums ? opt.nums[k] : k + 1), { flat: opt.small, ring: opt.hi && opt.hi[k] ? opt.hi[k] : null });
      if (at.ball === k) ball(ctx, x + R * 0.85, y - R * 0.85, R * 0.5);
      if (opt.names) label(ctx, opt.names[k], x, y + R * 1.7, Math.max(9.5, V.s * 1.3), INK);
    }
    return V;
  };

  B.inkOn = function (cv, play, wCss, opt, ms, loopPlays) {
    var t0 = performance.now(), n = Math.max(1, play.beats.length), stop = false, idx = 0, cur = play, per = ms || 420;
    function fr(now) {
      if (stop || !cv.isConnected) return; var el = (now - t0) / per, o = {}; for (var k in opt) o[k] = opt[k]; o.ink = Math.min(n, el); B.diagram(cv, cur, wCss, o);
      if (el < n) requestAnimationFrame(fr); else if (loopPlays) setTimeout(function () { if (stop) return; idx = (idx + 1) % loopPlays.length; cur = loopPlays[idx]; n = Math.max(1, cur.beats.length); t0 = performance.now(); requestAnimationFrame(fr); }, 1700);
    }
    requestAnimationFrame(fr); return function () { stop = true; };
  };

  // the defensive coach's pointers, painted on the floor: watch for a screen (the playbook's screen bar), fight for a spot (a target),
  // jump the pass (two crossed lanes). A ring the size of the area it covers, a chip in the middle, the word under it. live: faint, no words
  var SPOT_R = { screen: 8, deny: 6, steal: 6.5 }, SPOT_W = { screen: 'screen', deny: 'spot', steal: 'steal' };
  function drawSpots(ctx, V, spots, live) {
    (spots || []).forEach(function (z) {
      var x = V.X(z.x), y = V.Y(z.y), rr = (SPOT_R[z.k] || 6) * V.s, c = Math.max(7, V.s * 1.25);
      ctx.save(); ctx.globalAlpha = live ? 0.55 : 1;
      ctx.fillStyle = 'rgba(255,253,248,' + (live ? 0.08 : 0.13) + ')'; ctx.beginPath(); ctx.arc(x, y, rr, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = CHALK; ctx.lineWidth = Math.max(1.4, V.s * 0.24); ctx.setLineDash(z.k === 'steal' ? [V.s * 0.5, V.s * 0.7] : z.k === 'screen' ? [V.s * 1.4, V.s * 0.7] : []); ctx.stroke(); ctx.setLineDash([]);
      if (!live) { ctx.fillStyle = 'rgba(0,0,0,0.26)'; ctx.beginPath(); ctx.arc(x + c * 0.1, y + c * 0.22, c, 0, Math.PI * 2); ctx.fill(); }
      ctx.fillStyle = DARK; ctx.beginPath(); ctx.arc(x, y, c, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = CHALK; ctx.fillStyle = CHALK; ctx.lineCap = 'round'; ctx.lineWidth = Math.max(1.4, c * 0.2);
      if (z.k === 'screen') { ctx.beginPath(); ctx.moveTo(x - c * 0.5, y - c * 0.22); ctx.lineTo(x + c * 0.5, y - c * 0.22); ctx.moveTo(x, y - c * 0.22); ctx.lineTo(x, y + c * 0.52); ctx.stroke(); }
      else if (z.k === 'deny') { ctx.beginPath(); ctx.arc(x, y, c * 0.52, 0, Math.PI * 2); ctx.stroke(); ctx.beginPath(); ctx.arc(x, y, c * 0.16, 0, Math.PI * 2); ctx.fill(); }
      else { ctx.beginPath(); ctx.moveTo(x - c * 0.48, y + c * 0.34); ctx.lineTo(x + c * 0.48, y - c * 0.34); ctx.moveTo(x - c * 0.48, y - c * 0.34); ctx.lineTo(x + c * 0.1, y + 0.08 * c); ctx.stroke(); }
      if (!live) label(ctx, SPOT_W[z.k] || '', x, y + c + Math.max(8, V.s * 1.05), Math.max(9, V.s * 1.1), CHALK);
      ctx.restore();
    });
  }
  B.SPOT_R = SPOT_R;
  // where each defender stands in a zone: spots[j] for defender j, chase = { j: label } for a man who follows one player.
  // opt: { theirs: their five's names (drawn where they set up, so the coach can shape the zone against them), chaseOs, pts, sel }.
  // Returns where everything was drawn (css pixels), so the screen can take taps and drags on it.
  B.zoneView = function (cv, spots, names, wCss, chase, dp, noName, opt) {
    opt = opt || {}; var depth = dp || 31, hCss = B.size(wCss, depth), ctx = fit(cv, wCss, hCss), V = view(wCss, hCss, depth), hit = { V: V, off: [], def: [] }; V.depth = depth; V.noName = noName; ctx.clearRect(0, 0, wCss, hCss); court(ctx, V);
    drawSpots(ctx, V, opt.pts);
    spots.forEach(function (p, j) { if (chase && chase[j] != null) return; ctx.fillStyle = 'rgba(255,253,248,0.14)'; ctx.beginPath(); ctx.arc(V.X(p[0]), V.Y(p[1]), V.s * 7, 0, Math.PI * 2); ctx.fill(); ctx.strokeStyle = 'rgba(255,253,248,0.8)'; ctx.setLineDash([V.s * 0.8, V.s * 0.8]); ctx.lineWidth = Math.max(1.2, V.s * 0.2); ctx.stroke(); ctx.setLineDash([]); });
    if (opt.theirs) MSP.forEach(function (p, os) { var x = V.X(p[0]), y = V.Y(p[1]); magnet(ctx, x, y, V.s * 1.3, RED, os + 1, { ring: opt.chaseOs === os ? GO : null }); label(ctx, opt.theirs[os] + (opt.chaseOs === os ? ' (chased)' : ''), x, y + V.s * 2.3, Math.max(9, V.s * 1.15), RED); hit.off.push({ x: x, y: y, os: os }); });
    spots.forEach(function (p, j) { var x = V.X(p[0]), y = V.Y(p[1]); magnet(ctx, x, y, V.s * 1.5, BLUE, j + 1, { ring: opt.sel === j ? GO : null }); label(ctx, names[j] + (chase && chase[j] != null ? ' chases ' + chase[j] : ''), x, y + V.s * 2.6, Math.max(9.5, V.s * 1.3), INK); hit.def.push({ x: x, y: y, dj: j }); });
    return hit;
  };

  // who guards who, on the floor: their five in red, your defenders in blue next to them. opt: { pts } the coach's pointers
  var MSP = [[0, 29], [-18, 21.5], [18, 21.5], [-21.5, 7], [9, 9]];
  B.matchView = function (cv, theirs, mine, match, wCss, hot, dp, noName, opt) {
    opt = opt || {}; var depth = dp || 34, hCss = B.size(wCss, depth), ctx = fit(cv, wCss, hCss), V = view(wCss, hCss, depth), SP = MSP, hit = { V: V, off: [], def: [] }; V.depth = depth; V.noName = noName; ctx.clearRect(0, 0, wCss, hCss); court(ctx, V);
    drawSpots(ctx, V, opt.pts);
    SP.forEach(function (p, os) { var dj = match.indexOf(os), x = V.X(p[0]), y = V.Y(p[1]), l = Math.hypot(p[0], p[1] - 5.25) || 1, dx = V.X(p[0] - p[0] / l * 4.6), dy = V.Y(p[1] - (p[1] - 5.25) / l * 4.6);
      ctx.strokeStyle = 'rgba(255,253,248,.55)'; ctx.lineWidth = Math.max(2, V.s * 0.3); ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(dx, dy); ctx.stroke();
      magnet(ctx, dx, dy, V.s * 1.45, BLUE, dj + 1, { ring: hot === dj ? GO : null }); label(ctx, mine[dj], dx, dy - V.s * 2.35, Math.max(9, V.s * 1.2), BLUE);
      magnet(ctx, x, y, V.s * 1.5, RED, os + 1); label(ctx, theirs[os], x, y + V.s * 2.6, Math.max(9.5, V.s * 1.3), RED); hit.off.push({ x: x, y: y, os: os }); hit.def.push({ x: dx, y: dy, dj: dj }); });
    return hit;
  };

  // ---------- the recording player ----------
  var TAG = { 1: 'screened', 2: 'switch', 3: 'beats him', 4: 'cut off', 5: 'double!', 6: 'open', 7: 'denied', 8: 'trap!', 14: 'hot', 15: 'over him', 16: 'open lane!', 9: 'not seen', 10: 'can\'t get it there', 11: 'lane closed', 12: 'leave him', 13: 'stayed on play', 17: 'found him', 21: 'too late', 22: 'tunnel vision', 23: 'can\'t see over', 18: 'saw it coming', 20: 'guessed wrong', 24: 'over the screen', 25: 'jumped it', 26: 'took the spot', 27: 'gambled' }; // 9 to 13: why an open man did not get the ball
  // rec: { frames: ['a,b,c', ...], log: [[frame, text, kind]], off }, meta: { names: [10], mine: 0|1, trait: function (i, code) }
  B.player = function (cv, rec, meta, cb) {
    var F = rec.frames.map(function (s) { return s.split(',').map(Number); }), n = F.length, FPS = 15, t = -0.6, last = 0, raf = 0, speed = meta.speed || 1, done = false, logAt = 0, trail = [], bt = [], stopped = false, off = rec.off, slowUntil = 0, shotSeen = -1, shotFrom = null, cam = { z: 1, x: 0, y: 0, on: 0 }, trauma = 0, fx = [], lastHolder = -2, sqAt = {}, ended = false, endAt = 0, btrail = [], calm = !!(root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches), tReal = 0;
    function emit(k, v) { if (cb.fx) cb.fx(k, v); }
    // the printed floor never changes during a possession, so it is painted once and copied each frame. While the camera
    // pushes in on a shot it is painted fresh, so the lines stay sharp.
    var floorCache = null;
    function floorOf(ctx, V, wCss, hCss) {
      var dpr = Math.min(3, root.devicePixelRatio || 1), key = wCss + 'x' + hCss + '@' + dpr + T.floor + T.key + T.name;
      if (cam.z > 1.02 || !root.document) { court(ctx, V); return; }
      if (!floorCache || floorCache.key !== key) { var oc = root.document.createElement('canvas'); oc.width = Math.round(wCss * dpr); oc.height = Math.round(hCss * dpr); var c2 = oc.getContext('2d'); c2.setTransform(dpr, 0, 0, dpr, 0, 0); court(c2, V); floorCache = { key: key, cv: oc }; }
      ctx.fillStyle = T.out; ctx.fillRect(-wCss, -hCss, wCss * 3, hCss * 3); ctx.drawImage(floorCache.cv, 0, 0, wCss, hCss);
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
        notes.push({ txt: q, x: V.X(sp[0]), y: V.Y(sp[1]) + R * 3.0, px: Math.max(11, V.s * 1.45), col: ow >= 0.55 ? '#3ddc84' : '#ff5a4e', sticker: true, pri: 0, ys: [0, 1, -3.4, 2] }); }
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
      skip: function () { t = (n + 9) / FPS; ended = true; endAt = tReal - 1; btrail = []; shotFrom = null; cam.on = 0; cam.z = 1; fx = []; while (logAt < rec.log.length) { if (cb.log) cb.log(rec.log[logAt][1], rec.log[logAt][2]); logAt++; } draw(); if (!done) { done = true; stopped = true; cancelAnimationFrame(raf); if (cb.done) cb.done(); } },
      still: function () { draw(); }
    };
    return api;
  };

  // ---------- the drawing tool ----------
  // What the engine runs. Two rules a coach would expect are applied here so nobody has to know them:
  // a screen is set before anyone else in that step moves, and the chosen finish (shoot, go to the rim, or read it) is added at the end.
  B.compile = function (play, forDisplay) {
    var p = JSON.parse(JSON.stringify(play)), beats = [];
    p.beats.forEach(function (bt) {
      var hoG = bt.filter(function (a) { return a.k === 'ho'; }).map(function (a) { return a.s; }), scr = bt.filter(function (a) { return a.k === 'scr' && hoG.indexOf(a.s) < 0; }), rest = bt.filter(function (a) { return !(a.k === 'scr' && hoG.indexOf(a.s) < 0); }); // the man handing off screens after the handoff, in the same step
      if (!forDisplay && scr.length && rest.length) { beats.push(scr); beats.push(rest); } else if (bt.length || forDisplay) beats.push(bt);
    });
    p.beats = beats;
    if (p.fin === 'shoot' || p.fin === 'rim') {
      var S = states(p), end = S[S.length - 1], hd = end.ball, li = beats.length - 1; while (li >= 0 && !beats[li].length) li--;
      if (p.fin === 'shoot') { if (li < 0) beats.push([{ k: 'sh', s: hd }]); else if (!beats[li].some(function (a) { return a.k === 'sh'; })) beats[li].push({ k: 'sh', s: hd }); }
      else beats.push([{ k: 'lay', s: hd, x: end.pos[hd][0] >= 0 ? 1.5 : -1.5, y: 6.5, fin: 1 }]);
    }
    return p;
  };
  // Edits play in place. Step 0 is the starting spots. From step 1 on, drag from a player to draw what he does:
  // off the ball a drag is a cut (onto the man with the ball: a handoff); with the ball, a drag onto a teammate is a pass, anywhere else a drive.
  B.editor = function (cv, play, opt) {
    opt = opt || {}; var step = opt.step || 0, V = null, drag = null, api = {}, wCss = 340, sel = -1, anim = null;
    function st() { return states(play); }
    function holderIn(k) { var S = st(), hd = S[k - 1].ball; play.beats[k - 1].forEach(function (a) { if (a.k === 'pass') hd = a.to; }); return hd; }
    function routeOf(k) { var bt = play.beats[step - 1] || [], L = bt.filter(function (a) { return (a.k === 'ho' ? a.to : a.s) === k && a.k !== 'sh'; }); return L.filter(function (a) { return a.k !== 'ho'; })[0] || L[0] || null; }
    function hoIn(k) { return (play.beats[k - 1] || []).filter(function (a) { return a.k === 'ho'; })[0] || null; } // the handoff in this step, if any
    function draw() {
      if (anim) return; wCss = cv.parentNode.clientWidth || 340;
      var cp = B.compile(play, true), upto = step === play.beats.length && cp.beats.length > play.beats.length ? step + 1 : step, hi = {}; if (sel >= 0 && step > 0) hi[sel] = GO;
      V = B.diagram(cv, cp, wCss, { step: upto, nums: opt.nums, names: opt.names, defs: opt.defs, depth: 36, hi: hi });
      if (drag && drag.pts.length > 1 && step > 0) stroke(cv.getContext('2d'), drag.pts, drag.kind, BLUE, Math.max(1.6, V.s * 0.34), 5);
    }
    function at(e) { var r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; }
    function near(px, pos, k, f) { return Math.hypot(V.X(pos[k][0]) - px[0], V.Y(pos[k][1]) - px[1]) < V.s * (f || 3); }
    function hit(px, S) { var best = -1, bd = V.s * 3.4; for (var k = 0; k < 5; k++) { var d = Math.hypot(V.X(S.pos[k][0]) - px[0], V.Y(S.pos[k][1]) - px[1]); if (d < bd) { bd = d; best = k; } } return best; }
    function bends(pts) { // the shape of a free-hand stroke as a few waypoints (Douglas-Peucker), so a run with several curves keeps them all
      var tol = V.s * 1.4, keep, i;
      function dp(a, b) { var A = pts[a], Bq = pts[b], dx = Bq[0] - A[0], dy = Bq[1] - A[1], L = Math.hypot(dx, dy) || 1, best = -1, bd = tol, j;
        for (j = a + 1; j < b; j++) { var d = Math.abs((pts[j][0] - A[0]) * dy - (pts[j][1] - A[1]) * dx) / L; if (d > bd) { bd = d; best = j; } }
        if (best < 0) return; dp(a, best); keep.push(best); dp(best, b); }
      for (var tries = 0; tries < 6; tries++) { keep = []; dp(0, pts.length - 1); if (keep.length <= 6) break; tol *= 1.5; }
      var out = []; for (i = 0; i < keep.length; i++) { var q = clampXY(V.hx(pts[keep[i]][0]), V.hy(pts[keep[i]][1])), l = out[out.length - 1]; if (!l || l[0] !== q[0] || l[1] !== q[1]) out.push(q); }
      return out.length ? out : null;
    }
    function clampXY(x, y) { return [Math.max(-24, Math.min(24, Math.round(x * 2) / 2)), Math.max(1.5, Math.min(34, Math.round(y * 2) / 2))]; }
    cv.style.touchAction = 'none';
    var tool = 'cut';
    function msg(t) { if (opt.onMsg) opt.onMsg(t); }
    function setTool(t) { if (t !== tool) { tool = t; if (opt.onTool) opt.onTool(t); } }
    cv.onpointerdown = function (e) {
      if (anim) return; var S = st()[Math.max(0, step === 0 ? 0 : step - 1)], px = at(e), k = hit(px, S); if (k < 0) { if (sel >= 0) { sel = -1; change(); } return; }
      try { cv.setPointerCapture(e.pointerId); } catch (x) { /* fine */ }
      var hoA = step > 0 ? hoIn(step) : null;
      if (hoA && k === hoA.s && (tool === 'drv' || tool === 'pass')) k = hoA.to; // at the handoff spot the Dribble tool grabs the man who took it; Screen or Cut grabs the man who gave it
      var has = step > 0 && holderIn(step) === k;
      if (hoA && k === hoA.to) has = true; else if (hoA && k === hoA.s) has = false; // after the handoff the taker has the ball and the giver is free to screen or cut
      if (hoA && k === hoA.s && (tool === 'drv' || tool === 'pass' || tool === 'cut')) setTool('scr');
      if (step > 0) { if (has && (tool === 'cut' || tool === 'scr')) setTool('drv'); else if (!has && (tool === 'drv' || tool === 'pass')) setTool('cut'); } // the tool follows who you grabbed
      var sp0 = hoA && k === hoA.to ? S.pos[hoA.s] : S.pos[k]; // out of a handoff he starts where he took it
      drag = { k: k, pts: [[V.X(sp0[0]), V.Y(sp0[1])]], moved: false, kind: tool === 'ho' ? 'cut' : tool, has: has, S: S, to: -1 }; e.preventDefault();
    };
    cv.onpointermove = function (e) {
      if (!drag) return; var px = at(e), l = drag.pts[drag.pts.length - 1], k;
      if (Math.hypot(px[0] - drag.pts[0][0], px[1] - drag.pts[0][1]) > V.s * 1.6) drag.moved = true;
      if (step === 0) { if (drag.moved) { play.setup[drag.k] = clampXY(V.hx(px[0]), V.hy(px[1])); draw(); } return; }
      if (Math.hypot(px[0] - l[0], px[1] - l[1]) > 5) drag.pts.push(px);
      drag.to = -1; var E2 = st()[step];
      if (tool === 'pass' || (tool === 'drv' && drag.has) || (tool === 'ho' && drag.has)) for (k = 0; k < 5; k++) if (k !== drag.k && (near(px, drag.S.pos, k) || near(px, E2.pos, k))) drag.to = k;
      if (tool === 'ho' && !drag.has) { var hd = holderIn(step); if (near(px, drag.S.pos, hd, 3)) drag.to = hd; }
      if (tool === 'drv') drag.kind = drag.to >= 0 ? 'pass' : 'drv'; // dribbling onto a teammate is read as a pass
      draw();
    };
    cv.onpointerup = cv.onpointercancel = function () {
      if (!drag) return; var d = drag, j; drag = null;
      if (step === 0) { if (!d.moved) play.ball = d.k; change(); return; }
      var bt = play.beats[step - 1];
      if (!d.moved) { sel = routeOf(d.k) ? d.k : -1; change(); return; } // a tap picks his move so it can be changed below the board
      var end = d.pts[d.pts.length - 1], xy = clampXY(V.hx(end[0]), V.hy(end[1]));
      function dropBall() { for (j = bt.length - 1; j >= 0; j--) if (bt[j].k === 'pass' || bt[j].k === 'ho') bt.splice(j, 1); }
      function dropRoutes(k) { for (j = bt.length - 1; j >= 0; j--) if ((bt[j].k === 'ho' ? bt[j].to : bt[j].s) === k && bt[j].k !== 'pass' && bt[j].k !== 'sh') bt.splice(j, 1); }
      var hoU = hoIn(step);
      if (hoU && d.k === hoU.to && d.to >= 0 && tool !== 'ho') { msg('Add a step to pass after the handoff.'); change(); return; }
      if (hoU && d.k === hoU.to && tool === 'drv') { // dribble on out of the handoff: keep the handoff, replace any earlier drive
        for (j = bt.length - 1; j >= 0; j--) if (bt[j].s === d.k && (bt[j].k === 'drv' || bt[j].k === 'lay' || bt[j].k === 'mv' || bt[j].k === 'scr')) bt.splice(j, 1);
        var ad = { k: 'drv', s: d.k, x: xy[0], y: xy[1] }, bw = bends(d.pts); if (bw) ad.w = bw;
        bt.push(ad); sel = d.k; change(); return;
      }
      if (tool === 'pass' || (tool === 'drv' && d.to >= 0)) { if (d.to < 0) { msg('Let go on a teammate to pass to him.'); change(); return; } dropBall(); bt.push({ k: 'pass', s: d.k, to: d.to }); sel = -1; change(); return; }
      if (tool === 'ho') {
        if (d.to < 0) { msg(d.has ? 'Let go on the teammate who takes the handoff.' : 'Drag him onto the man with the ball to take a handoff.'); change(); return; }
        var giver = d.has ? d.k : d.to, taker = d.has ? d.to : d.k; dropBall(); dropRoutes(taker); bt.push({ k: 'ho', s: giver, to: taker }); sel = taker; change(); return;
      }
      dropRoutes(d.k);
      var a = { k: tool === 'drv' ? 'drv' : tool === 'scr' ? 'scr' : 'mv', s: d.k, x: xy[0], y: xy[1] }, aw = bends(d.pts); if (aw) a.w = aw; // keep every bend of the stroke
      bt.push(a); sel = d.k; change();
    };
    api.tool = function (t) { if (t) { tool = t; } return tool; };
    function syncReads() { // the coach's reads belong to whoever has the ball when the step ends; keep them his as the step changes
      var S = st(); play.beats.forEach(function (bt, i) { bt.forEach(function (a) { if (a.k !== 'opt') return; a.s = S[i + 1].ball; a.list = (a.list || []).filter(function (q, j, L) { return !(q.k === 'pass' && q.to === a.s) && L.findIndex(function (z) { return z.k === q.k && z.to === q.to; }) === j; }); }); });
      play.beats.forEach(function (bt) { for (var j = bt.length - 1; j >= 0; j--) if (bt[j].k === 'opt' && !bt[j].list.length) bt.splice(j, 1); });
    }
    function change() { syncReads(); draw(); if (opt.onChange) opt.onChange(api); }
    api.draw = draw; api.step = function () { return step; };
    api.go = function (k) { step = Math.max(0, Math.min(play.beats.length, k)); sel = -1; change(); };
    api.add = function () { sel = -1; if (play.beats.length >= 5) return; if (play.beats.length && !play.beats[play.beats.length - 1].length) { step = play.beats.length; change(); return; } play.beats.push([]); step = play.beats.length; change(); };
    api.sel = function () { return sel >= 0 && step > 0 ? routeOf(sel) : null; };
    api.kind = function (k) { var a = api.sel(); if (a && (a.k === 'mv' || a.k === 'scr')) { a.k = k; change(); } };
    api.erase = function () { var a = api.sel(), bt = play.beats[step - 1]; if (a) { bt.splice(bt.indexOf(a), 1); sel = -1; change(); } };
    api.removeStep = function () { if (step === 0) return; play.beats.splice(step - 1, 1); step = Math.min(step, play.beats.length); sel = -1; change(); };
    // the whole play at once: two players trade places and jobs, or the play runs on the other side of the floor
    api.swap = function (i, j) {
      if (i === j || i < 0 || j < 0 || i > 4 || j > 4) return; function sw(v) { return v === i ? j : v === j ? i : v; }
      var t = play.setup[i]; play.setup[i] = play.setup[j]; play.setup[j] = t; play.ball = sw(play.ball || 0);
      play.beats.forEach(function (bt) { bt.forEach(function sa(a) { if (a.s != null) a.s = sw(a.s); if (a.to != null) a.to = sw(a.to); if (a.list) a.list.forEach(sa); }); });
      sel = -1; change();
    };
    api.flip = function () {
      function fx(q) { if (q && q[0] != null) q[0] = -q[0] || 0; }
      play.setup.forEach(fx);
      play.beats.forEach(function (bt) { bt.forEach(function fa(a) { if (a.x != null) a.x = -a.x || 0; (a.w || []).forEach(fx); if (a.c) fx(a.c); if (a.list) a.list.forEach(fa); }); });
      sel = -1; change();
    };
    // the coach's reads for this step: who the man with the ball looks at first, in order (pass to a man, shoot, go to the rim)
    api.reads = function () { var bt = play.beats[step - 1] || [], o = bt.filter(function (a) { return a.k === 'opt'; })[0]; return { holder: step > 0 ? st()[step].ball : -1, list: o ? o.list.slice() : [] }; };
    api.setReads = function (list) { var bt = play.beats[step - 1]; if (!bt) return; var o = bt.filter(function (a) { return a.k === 'opt'; })[0];
      if (!list.length) { if (o) bt.splice(bt.indexOf(o), 1); } else { if (!o) { o = { k: 'opt', s: st()[step].ball, list: [] }; bt.push(o); } o.list = list.map(function (q) { return q.k === 'pass' ? { k: 'pass', to: q.to } : { k: q.k }; }); }
      change(); };
    api.view = function () { return V; }; // for the browser test
    api.endHolder = function () { var S = st(); return S[S.length - 1].ball; };
    // play it back on an empty floor, so the coach can see the timing before it counts
    api.walk = function (done) {
      if (anim) return; var cp = B.compile(play), S = states(cp), n = cp.beats.length, t0 = performance.now(), DUR = 950; if (!n) return; anim = true;
      function path(a, from, to) { var pts = [from]; (a && (a.w || (a.c ? [a.c] : [])) || []).forEach(function (q) { pts.push(q); }); pts.push(to); return pts; }
      function along(pts, u) { var L = [], tot = 0, i; for (i = 1; i < pts.length; i++) { var l = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); L.push(l); tot += l; } var d = u * tot; for (i = 0; i < L.length; i++) { if (d <= L[i] || i === L.length - 1) { var f = L[i] ? Math.min(1, d / L[i]) : 1; return [pts[i][0] + (pts[i + 1][0] - pts[i][0]) * f, pts[i][1] + (pts[i + 1][1] - pts[i][1]) * f]; } d -= L[i]; } return pts[pts.length - 1]; }
      function frame(now) {
        var el = (now - t0) / DUR, bi = Math.min(n - 1, Math.floor(el)), u = Math.min(1, el - bi), bt = cp.beats[bi], A = S[bi], Z = S[bi + 1], ctx = fit(cv, wCss, B.size(wCss, 36)), k, P = [];
        ctx.clearRect(0, 0, wCss, B.size(wCss, 36)); court(ctx, V);
        for (k = 0; k <= bi; k++) drawBeat(ctx, V, cp, S, k, k < bi ? PRINT : GREY, Math.max(1.4, V.s * 0.3), V.s * 1.5);
        var ease = u < 0.5 ? 2 * u * u : 1 - 2 * (1 - u) * (1 - u);
        for (k = 0; k < 5; k++) {
          var hk = bt.filter(function (a) { return a.k === 'ho' && a.to === k; })[0], mk = bt.filter(function (a) { return a.s === k && a.k !== 'ho' && a.x != null; })[0], act = mk || hk;
          if (hk && mk) { var hp0 = [A.pos[k]].concat(hk.w || [], [A.pos[hk.s]]), rest = (mk.w || []).concat([Z.pos[k]]); P.push(along(hp0.concat(rest), ease)); continue; } // into the handoff, then on with the ball
          P.push(along(path(act, A.pos[k], Z.pos[k]), ease));
        }
        var pass = bt.filter(function (a) { return a.k === 'pass'; })[0], ho = bt.filter(function (a) { return a.k === 'ho'; })[0], sh = bt.some(function (a) { return a.k === 'sh' || a.fin; }), bp;
        if (pass) { var moving = bt.some(function (a) { return a.s === pass.to && a.x != null; }) || bt.some(function (a) { return a.s === pass.s && (a.k === 'drv' || a.k === 'lay'); }), w0 = moving ? 0.55 : 0.05, pu = Math.max(0, Math.min(1, (u - w0) / 0.4)); bp = [P[pass.s][0] + (P[pass.to][0] - P[pass.s][0]) * pu, P[pass.s][1] + (P[pass.to][1] - P[pass.s][1]) * pu]; }
        else if (ho) bp = u < 0.9 ? P[ho.s] : P[ho.to]; else bp = P[A.ball];
        if (sh && u > 0.8 && bi === n - 1) { var su = (u - 0.8) / 0.2, hp = P[Z.ball]; bp = [hp[0] + (0 - hp[0]) * su, hp[1] + (5.25 - hp[1]) * su]; }
        for (k = 0; k < 5; k++) { magnet(ctx, V.X(P[k][0]), V.Y(P[k][1]), V.s * 1.5, BLUE, opt.nums ? opt.nums[k] : k + 1); if (opt.names) label(ctx, opt.names[k], V.X(P[k][0]), V.Y(P[k][1]) + V.s * 2.55, Math.max(9.5, V.s * 1.3), INK); }
        ball(ctx, V.X(bp[0]) + (bp === P[A.ball] || bp === P[Z.ball] ? V.s * 1.2 : 0), V.Y(bp[1]) - (bp === P[A.ball] || bp === P[Z.ball] ? V.s * 1.2 : 0), V.s * 0.7);
        if (el < n + 0.5) requestAnimationFrame(frame); else { anim = null; draw(); if (done) done(); }
      }
      requestAnimationFrame(frame);
    };
    draw(); return api;
  };
  // plain words for one step, for the line under the board
  B.say = function (play, k, names) {
    var bt = play.beats[k], out = []; if (!bt) return '';
    bt.forEach(function (a) { var n = names[a.s]; if (a.k === 'pass') out.push(n + ' passes to ' + names[a.to]); else if (a.k === 'mv') out.push(n + ' cuts'); else if (a.k === 'scr') out.push(n + ' sets a screen'); else if (a.k === 'lay') out.push(n + ' goes to the rim'); else if (a.k === 'drv') out.push(n + ' drives'); else if (a.k === 'sh') out.push(n + ' shoots'); else if (a.k === 'ho') out.push(names[a.to] + ' takes a handoff from ' + n); });
    return out.join(', ');
  };
  // a play the engine can run: drop empty steps
  B.clean = function (play) { var p = JSON.parse(JSON.stringify(play)); p.beats = p.beats.filter(function (b) { return b.length; }); return p; };

  root.Board = B;
})(typeof window !== 'undefined' ? window : globalThis);
