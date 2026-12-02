// Fuzz the game loop the way a stubborn player would: random teams, random and odd calls (every look, every cover, zones
// dragged into strange shapes, pointers in corners, doubles, denies, every shot call and leash), random drawn plays (including
// junk: passes to himself, empty steps, screens on the spot he stands on), late-game spots and overtime. Every possession must
// end on its own, score 0 to 4 points, keep the score and the box score in agreement, and never put NaN on a frame.
// The same seed must replay frame for frame. Whole games must finish with a winner. node tests/fuzz.js [games] [seed]
const path = require('path'), root = path.join(__dirname, '..');
const BB = require(path.join(root, 'data.js')), E = require(path.join(root, 'engine.js')), C = require(path.join(root, 'coach.js')); require(path.join(root, 'board.js'));
const B = globalThis.Board;
const GAMES = +process.argv[2] || 60, SEED0 = +process.argv[3] || 4242;
let fails = [], trips = 0, maxFrames = 0, longTrips = 0;
function fail(msg, ctx) { if (fails.length < 25) fails.push(msg + (ctx ? '  ' + JSON.stringify(ctx).slice(0, 300) : '')); }
function rint(r, n) { return Math.floor(r() * n); }
function pickOne(r, L) { return L[rint(r, L.length)]; }
function randSpot(r) { return [Math.round((r() * 50 - 25) * 2) / 2, Math.round((r() * 46 - 1) * 2) / 2]; }
// a play drawn by someone poking at the editor: legal and illegal moves alike
function randPlay(r, id) {
  const setup = r() < 0.5 ? JSON.parse(JSON.stringify(pickOne(r, Object.values(BB.FORM)))) : [0, 1, 2, 3, 4].map(() => randSpot(r));
  let ball = rint(r, 5); const beats = [], nb = rint(r, 6);
  for (let b = 0; b < nb; b++) {
    const bt = [], na = rint(r, 4);
    for (let a = 0; a < na; a++) {
      const s = rint(r, 5), k = pickOne(r, ['mv', 'scr', 'drv', 'pass', 'ho', 'mv']), xy = randSpot(r);
      if (k === 'mv' || k === 'scr') bt.push({ k, s, x: xy[0], y: xy[1] });
      else if (k === 'drv') bt.push({ k, s: ball, x: xy[0], y: xy[1] });
      else if (k === 'pass') { const to = r() < 0.1 ? ball : rint(r, 5); bt.push({ k, s: ball, to }); ball = to; }
      else { const to = rint(r, 5); bt.push({ k: 'ho', s: ball, to }); ball = to; }
    }
    if (r() < 0.3) bt.push({ k: 'opt', s: ball, list: [{ k: 'pass', to: rint(r, 5) }, { k: 'sh' }, { k: 'lay' }].slice(0, 1 + rint(r, 3)) });
    beats.push(bt);
  }
  return { id, name: 'Fuzz ' + id, mine: true, setup, ball: rint(r, 5), beats, fin: pickOne(r, ['read', 'shoot', 'rim']) };
}
function randCall(r, G, team) {
  const sch = pickOne(r, ['man', 'man', 'switch', 'zone', 'press']), call = { sch, cover: pickOne(r, ['drop', 'hedge', 'trap', 'stay']), zone: pickOne(r, ['z23', 'z32', 'z131', 'box1']), match: [0, 1, 2, 3, 4].sort(() => r() - 0.5), focus: null };
  if (r() < 0.4) call.focus = { k: pickOne(r, ['dbl', 'deny', 'sag']), s: rint(r, 5) };
  if (call.zone === 'box1') call.chase = rint(r, 5);
  if (r() < 0.3) { call.zsp = {}; call.zsp[call.zone] = (call.zone === 'box1' ? [0, 1, 2, 3, 4] : [0, 1, 2, 3, 4]).map(() => r() < 0.1 ? [NaN, 'x'] : randSpot(r)); }
  if (r() < 0.5) call.pts = [0, 1, 2, 3, 4].slice(0, rint(r, 5)).map(() => { const xy = randSpot(r); return { k: pickOne(r, ['screen', 'deny', 'steal', 'bogus']), x: r() < 0.05 ? 'NaN' : xy[0], y: xy[1] }; });
  if (r() < 0.3) call.free = pickOne(r, ['stick', 'normal', 'free']);
  const ls = C.lateSpot(G); if (ls.final && ls.lead >= 2 && ls.lead <= 3 && r() < 0.5) call.late = 'no3';
  return call;
}
function checkTrip(G, res, pre, off, ctx) {
  trips++;
  if (!Number.isInteger(res.pts) || res.pts < 0 || res.pts > 4) fail('points out of range: ' + res.pts, ctx);
  if (res.score[off] !== pre[off] + res.pts) fail('score does not add up', ctx);
  if (res.score[1 - off] !== pre[1 - off]) fail('the defense scored', ctx);
  if (!res.frames.length) fail('no frames', ctx);
  maxFrames = Math.max(maxFrames, res.frames.length); if (res.frames.length > 700) longTrips++;
  for (const f of res.frames) if (/NaN|undefined|Infinity/.test(f)) { fail('bad number on a frame', Object.assign({ f: f.slice(0, 120) }, ctx)); break; }
  for (const l of res.log) { if (!(l[0] >= 0 && l[0] < res.frames.length)) fail('log line points past the frames', ctx); if (typeof l[1] !== 'string' || /undefined|NaN|null/.test(l[1])) fail('bad play-by-play text: ' + l[1], ctx); }
  if (!isFinite(res.xp) || res.xp < 0 || res.xp > 4) fail('shot value out of range: ' + res.xp, ctx);
  let bp = 0; (res.bx || []).forEach(e => { if (e[1] === 0) { if ((e[0] < 5 ? 0 : 1) !== off) fail('defense credited with points', ctx); bp += e[2]; } if (!(e[2] > 0)) fail('box entry not positive', ctx); });
  if (bp !== res.pts) fail('box score points ' + bp + ' vs ' + res.pts, ctx);
  if (res.shot) { if (res.who < 0 || res.who > 9) fail('shooter index ' + res.who, ctx); if (Math.floor(res.who / 5) !== off) fail('shot by the defense', ctx); if (res.shot.op != null && (res.shot.op < 0 || res.shot.op > 100)) fail('openness ' + res.shot.op, ctx); }
  if (!['make', 'ft', 'dreb', 'to'].includes(res.type)) fail('unknown end: ' + res.type, ctx);
}
const SHOTS = ['best', 'try2', 'try3', 'must2', 'must3'];
let games = 0, ot = 0, det = 0, detBad = 0;
for (let g = 0; g < GAMES; g++) {
  const r = C.rng(SEED0 + g * 7919), seed = 1 + rint(r, 1e9), mode = pickOne(r, ['deal', 'real', 'auction']);
  const G = { mode: 'cpu', n: pickOne(r, [5, 7, 10]), lvl: rint(r, 3), seed, phase: 'play', off: seed % 2, pos: 0, score: [0, 0], hist: [], hot: {}, calls: [[], []] }; G.total = G.n * 2;
  if (mode === 'deal') G.teams = C.deal(seed);
  else if (mode === 'real') { const T = C.realTeams(), a = pickOne(r, T), T2 = T.filter(t => t.code !== a.code); G.teams = [C.starters(a.code), C.starters(pickOne(r, T2).code)]; }
  else { const A = C.aucNew(seed); let guard = 0; while (!A.done && guard++ < 10) { const rr = C.rng(seed + guard); C.aucResolve(A, [C.aiBids(A, 0, rint(r, 3), rr), C.aiBids(A, 1, rint(r, 3), rr)]); } if (!A.done) { fail('auction never finished', { seed }); continue; } G.teams = [C.lineup(A.own[0]), C.lineup(A.own[1])]; }
  if (G.teams.some(t => t.length !== 5 || new Set(t).size !== 5) || new Set(G.teams[0].concat(G.teams[1])).size !== 10) { fail('bad teams', { seed, mode, teams: G.teams }); continue; }
  if (r() < 0.3) { G.score = [rint(r, 30), rint(r, 30)]; G.pos = G.total - 1 - rint(r, 3); }
  let guard = 0;
  while (G.phase !== 'final' && guard++ < 80) {
    const off = G.off, ai = r() < 0.5, ts = seed + guard * 31;
    let pick;
    if (ai) { const a = C.aiOff(G, off, G.lvl, C.rng(ts), G.calls[1 - off]); pick = { play: a.play, pid: a.base.id, kind: C.KIND[a.base.id], fb: a.fb }; }
    else { const base = r() < 0.5 ? pickOne(r, C.PLAYS) : randPlay(r, 'u' + g + '_' + guard), perm = [0, 1, 2, 3, 4].sort(() => r() - 0.5);
      let play; try { play = C.remap(B.compile(base), perm); } catch (e) { fail('compile threw: ' + e.message, { base }); break; }
      pick = { play, pid: base.id, kind: C.kindOf(base), fb: { style: pickOne(r, C.STYLES).id, focus: r() < 0.5 ? rint(r, 5) : null, shot: pickOne(r, SHOTS), free: pickOne(r, ['stick', 'normal', 'free']), need3: r() < 0.2 } }; }
    const call = r() < 0.4 ? C.aiDef(G, 1 - off, G.lvl, C.rng(ts + 1)) : randCall(r, G, 1 - off);
    const pre = G.score.slice(), ctx = { g, seed, pos: G.pos, pid: pick.pid, call: call.sch + '/' + (call.cover || '') + '/' + (call.zone || '') };
    let res;
    try { res = C.run(G, C.offPlan(pick.play, G, false, pick.fb), C.defPlan(call, G.teams[1 - off]), ts); }
    catch (e) { fail('possession threw: ' + e.stack.split('\n').slice(0, 3).join(' | '), ctx); break; }
    checkTrip(G, res, pre, off, ctx);
    if (det < 40 && r() < 0.2) { det++; const G2 = JSON.parse(JSON.stringify(G)); G2.score = pre; const again = C.run(G2, C.offPlan(pick.play, G2, false, pick.fb), C.defPlan(call, G.teams[1 - off]), ts); if (again.frames.join('|') !== res.frames.join('|')) { detBad++; fail('same seed, different possession', ctx); } }
    G.hist.push({ off, pid: pick.pid, kind: pick.kind, pts: res.pts, xp: res.xp, whoSlot: res.who >= 0 ? res.who % 5 : -1, sch: call.sch, look: C.lookOf(call), sig: C.sigText(C.sig(pick.play)), bx: res.bx }); if (G.hist.length > 40) G.hist.shift();
    G.score = res.score; G.hot = res.hot; G.calls[1 - off].push(call); if (G.calls[1 - off].length > 4) G.calls[1 - off].shift();
    G.pos++; G.off = 1 - G.off;
    if (G.pos >= G.total) { if (G.score[0] === G.score[1]) { G.total += 2; ot++; } else G.phase = 'final'; }
  }
  if (G.phase !== 'final') fail('game never finished', { g, seed, pos: G.pos, total: G.total }); else games++;
}
console.log(`${GAMES} games (${games} finished, ${ot} overtime periods), ${trips} possessions, longest ${maxFrames} frames, ${longTrips} over 700 frames. Replays checked: ${det}, mismatched: ${detBad}.`);
if (fails.length) { console.log('FAIL\n' + fails.join('\n')); process.exitCode = 1; } else console.log('All fuzz checks pass.');
