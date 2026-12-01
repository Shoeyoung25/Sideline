// Who makes what: every shot in thousands of dealt-team possessions, split by player, shot type and the openness label the
// player sees (Wide open / Open / Contested / Smothered). Finds the shots that go in more than they should: a covered look
// that a star still makes better than the league makes an open one. Report only (exit 0).
// node tests/makers.js [possessions] [--par k]
const path = require('path'), root = path.join(__dirname, '..'), cp = require('child_process');
const BB = require(path.join(root, 'data.js')), E = require(path.join(root, 'engine.js')), C = require(path.join(root, 'coach.js'));
const LBL = o => o >= 0.85 ? 'wide' : o >= 0.55 ? 'open' : o >= 0.30 ? 'cont' : 'smot';
function play(N, seed0) {
  const rand = C.rng(seed0), out = {}, reb = {}; let n = 0;
  const bump = (k, s) => { const r = out[k] = out[k] || { a: 0, m: 0, pm: 0 }; r.a++; r.m += s.make; r.pm += s.pm; };
  while (n < N) {
    const teams = C.deal(Math.floor(rand() * 1e9) + 1), G = { teams, off: 0, score: [0, 0], hist: [], hot: {}, calls: [[], []], pos: 0, total: 14 };
    for (let k = 0; k < 14 && n < N; k++, n++) {
      const off = G.off, def = 1 - off, lvl = [1, 2][Math.floor(rand() * 2)];
      const call = C.aiDef(G, def, lvl, rand), ai = C.aiOff(G, off, lvl, rand, G.calls[off]);
      const sim = new E.Sim([G.teams[0].map(C.P), G.teams[1].map(C.P)], seed0 * 7919 + n);
      sim.score = G.score.slice(); sim.hot = Object.assign({}, G.hot); sim.begin(off);
      const pre = sim.score[off], po = C.offPlan(ai.play, G, false, ai.fb), pd = C.defPlan(call, G.teams[def]); C.memory(G, po, pd); sim.startPossession(off, po, pd);
      let g = 0; while (!sim.done && g++ < 4000) sim.step(1 / 30); if (!sim.done) sim.finish('to', 0, true);
      sim.st.shots.forEach(s => { if (!s.who || s.op == null) return; const t = s.type === 'short' || s.type === 'mid' ? 'mid' : s.type; bump(s.who + '|' + t + '|' + LBL(s.op), s); bump('LEAGUE|' + t + '|' + LBL(s.op), s); });
      sim.box.forEach((r, i) => { const id = G.teams[i < 5 ? 0 : 1][i % 5], nm = C.P(id).name, q = reb[nm] = reb[nm] || { g: 0, r: 0 }; q.r += r[1]; q.g++; });
      G.hist.push({ off, pid: ai.base.id, kind: C.KIND[ai.base.id], name: ai.base.name, pts: sim.score[off] - pre, xp: 0, look: C.lookOf(call) });
      G.calls[def].push(call); if (G.calls[def].length > 4) G.calls[def].shift();
      G.score = sim.score.slice(); G.hot = sim.hot || {}; G.off = def; G.pos++;
    }
  }
  return { out, reb };
}
if (process.argv[2] === '--child') { process.stdout.write(JSON.stringify(play(+process.argv[3], +process.argv[4]))); return; }
const N = +process.argv[2] || 20000, pi = process.argv.indexOf('--par'), par = pi > 0 ? +process.argv[pi + 1] : 1;
const merge = rs => { const out = {}, reb = {}; rs.forEach(r => { for (const k in r.out) { const a = out[k] = out[k] || { a: 0, m: 0, pm: 0 }; a.a += r.out[k].a; a.m += r.out[k].m; a.pm += r.out[k].pm; } for (const k in r.reb) { const a = reb[k] = reb[k] || { g: 0, r: 0 }; a.g += r.reb[k].g; a.r += r.reb[k].r; } }); return { out, reb }; };
if (par > 1) Promise.all([...Array(par)].map((_, k) => new Promise(res => { let s = ''; const c = cp.spawn(process.execPath, [__filename, '--child', String(Math.ceil(N / par)), String(5 + k * 37)], { stdio: ['ignore', 'pipe', 'inherit'] }); c.stdout.on('data', d => s += d); c.on('close', () => res(JSON.parse(s))); }))).then(rs => report(merge(rs)));
else report(play(N, 5));
function report({ out, reb }) {
  const pct = r => r ? (r.m / r.a * 100).toFixed(0).padStart(4) + '% (' + String(r.a).padStart(4) + ')' : '        -     ';
  console.log('League by openness (FG%, attempts):');
  ['three', 'mid', 'rim'].forEach(t => console.log('  ' + t.padEnd(6) + ['wide', 'open', 'cont', 'smot'].map(l => l + ' ' + pct(out['LEAGUE|' + t + '|' + l])).join('  ')));
  const lg = (t, l) => { const r = out['LEAGUE|' + t + '|' + l]; return r ? r.m / r.a : 0; };
  // a covered shot that this player makes better than the league makes the open version of it
  const rows = [];
  Object.keys(out).forEach(k => { const [who, t, l] = k.split('|'); if (who === 'LEAGUE' || (l !== 'cont' && l !== 'smot')) return; const r = out[k]; if (r.a < 40) return;
    const fg = r.m / r.a, pts = t === 'three' ? 3 : 2; rows.push({ who, t, l, a: r.a, fg, xpm: r.pm / r.a, pps: fg * pts, over: fg - lg(t, 'open') }); });
  rows.sort((a, b) => b.over - a.over);
  console.log('\nCovered shots that go in at or above the league\'s OPEN rate (player, shot, label, FG%, attempts, pts/shot):');
  rows.filter(x => x.over > -0.02).slice(0, 25).forEach(x => console.log('  ' + x.who.padEnd(24) + x.t.padEnd(6) + x.l + '  ' + (x.fg * 100).toFixed(0).padStart(3) + '%  n=' + String(x.a).padStart(4) + '  ' + x.pps.toFixed(2) + ' pts/shot  (league open ' + (lg(x.t, 'open') * 100).toFixed(0) + '%)'));
  console.log('\nRebounds per game (top 12) and the player\'s reb rating and strength:');
  Object.keys(reb).map(nm => ({ nm, rpg: reb[nm].r / reb[nm].g, p: BB.players.find(q => q.name === nm) })).sort((a, b) => b.rpg - a.rpg).slice(0, 12)
    .forEach(x => { const r = C.P(x.p.id).r; console.log('  ' + x.nm.padEnd(24) + x.rpg.toFixed(2) + '  reb ' + r.reb + '  str ' + r.str + '  hgt ' + r.hgt); });
}
