// @ts-nocheck
// Copyright (c) 2026 Shuyang Fei. All rights reserved. Not licensed for use, copying or distribution; see LICENSE.
/* board.js: play diagrams (split from board.js). */
import { B, BLUE, CHALK, DARK, GO, GREY, INK, RED, fit, label, view } from './core';
import { ball, dense, magnet, stroke, trim, write } from './strokes';
import { court } from './court';

// ---------- play diagrams ----------
// where everyone is and who has the ball after each step
export function states(play) {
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
export function actPts(a, from, st0, V) { // pixel points for one action
  var pts = [[V.X(from[0]), V.Y(from[1])]];
  if (a.k === 'pass') { pts.push([V.X(st0.end[a.to][0]), V.Y(st0.end[a.to][1])]); return pts; }
  if (a.k === 'ho') { return [[V.X(st0.start[a.to][0]), V.Y(st0.start[a.to][1])]].concat((a.w || []).map(function (q) { return [V.X(q[0]), V.Y(q[1])]; }), [[V.X(st0.start[a.s][0]), V.Y(st0.start[a.s][1])]]); }
  var w = a.w || (a.c ? [a.c] : []); w.forEach(function (q) { pts.push([V.X(q[0]), V.Y(q[1])]); }); pts.push([V.X(a.x), V.Y(a.y)]); return pts;
}
export function drawBeat(ctx, V, play, st, bi, col, lw, R, frac) {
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
export var SPOT_R = { screen: 8, deny: 6, steal: 6.5 }, SPOT_W = { screen: 'screen', deny: 'spot', steal: 'steal' };
export function drawSpots(ctx, V, spots, live) {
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
export var MSP = [[0, 29], [-18, 21.5], [18, 21.5], [-21.5, 7], [9, 9]];
B.matchView = function (cv, theirs, mine, match, wCss, hot, dp, noName, opt) {
  opt = opt || {}; var depth = dp || 34, hCss = B.size(wCss, depth), ctx = fit(cv, wCss, hCss), V = view(wCss, hCss, depth), SP = MSP, hit = { V: V, off: [], def: [] }; V.depth = depth; V.noName = noName; ctx.clearRect(0, 0, wCss, hCss); court(ctx, V);
  drawSpots(ctx, V, opt.pts);
  SP.forEach(function (p, os) { var dj = match.indexOf(os), x = V.X(p[0]), y = V.Y(p[1]), l = Math.hypot(p[0], p[1] - 5.25) || 1, dx = V.X(p[0] - p[0] / l * 4.6), dy = V.Y(p[1] - (p[1] - 5.25) / l * 4.6);
    ctx.strokeStyle = 'rgba(255,253,248,.55)'; ctx.lineWidth = Math.max(2, V.s * 0.3); ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(dx, dy); ctx.stroke();
    magnet(ctx, dx, dy, V.s * 1.45, BLUE, dj + 1, { ring: hot === dj ? GO : null }); label(ctx, mine[dj], dx, dy - V.s * 2.35, Math.max(9, V.s * 1.2), BLUE);
    magnet(ctx, x, y, V.s * 1.5, RED, os + 1); label(ctx, theirs[os], x, y + V.s * 2.6, Math.max(9.5, V.s * 1.3), RED); hit.off.push({ x: x, y: y, os: os }); hit.def.push({ x: dx, y: dy, dj: dj }); });
  return hit;
};
