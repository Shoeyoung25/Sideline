// @ts-nocheck
// Copyright (c) 2026 Shuyang Fei. All rights reserved. Not licensed for use, copying or distribution; see LICENSE.
/* board.js: the drawing tool (split from board.js). */
import { B, BLUE, GO, GREY, INK, PRINT, fit, label } from './core';
import { drawBeat, states } from './diagrams';
import { ball, magnet, stroke } from './strokes';
import { court } from './court';
var root: any = typeof window !== 'undefined' ? window : globalThis; // window on old Safari, which has no globalThis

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
