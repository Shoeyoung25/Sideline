// Player balance: who is too strong for their level, and is each specialist good at his own thing.
// Plays dealt-team games between computer coaches, then fits each player's offense and defense impact (points per 100
// possessions, a ridge regression on who was on the floor, like RAPM) and adds up a per-player box score.
// node tests/players.js [possessions] [--par k]   (run from the repo root; --par splits the run over k processes)
// Reports (WATCH, exit 0) any player whose net impact sits far above what his overall rating predicts (more than OUT points per 100).
// It is a measuring tool, not a gate: the fit moves 2 to 3 points between runs, so read it from 100,000 possessions or more.
const path = require('path'), root = path.join(__dirname, '..'), cp = require('child_process');
const BB = require(path.join(root, 'data.js')), E = require(path.join(root, 'engine.js')), C = require(path.join(root, 'coach.js'));
const OUT = 9; // points per 100 above the overall-rating line that count as overpowered

// random fives from the whole pool, so every player plays and nobody always faces the same man (the real deal pairs neighbours)
function randTeams(rand) { const ids = BB.players.map(p => p.id); for (let i = ids.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [ids[i], ids[j]] = [ids[j], ids[i]]; } return [C.lineup(ids.slice(0, 5)), C.lineup(ids.slice(5, 10))]; }
function play(N, seed0) {
  const rand = C.rng(seed0), P = BB.players.length, rows = [], box = {};
  BB.players.forEach(p => { box[p.id] = { g: 0, poss: 0, pts: 0, reb: 0, ast: 0, stl: 0, blk: 0, to: 0, fga: 0, fgm: 0, a3: 0, m3: 0, fta: 0, ftm: 0 }; });
  let n = 0;
  while (n < N) {
    const teams = randTeams(rand), G = { teams, off: 0, score: [0, 0], hist: [], hot: {}, calls: [[], []], pos: 0, total: 14 };
    teams.forEach(t => t.forEach(id => box[id].g++));
    for (let k = 0; k < 14 && n < N; k++, n++) {
      const off = G.off, def = 1 - off, lvl = [1, 2][Math.floor(rand() * 2)];
      const call = C.aiDef(G, def, lvl, rand), ai = C.aiOff(G, off, lvl, rand, G.calls[off]);
      const sim = new E.Sim([G.teams[0].map(C.P), G.teams[1].map(C.P)], seed0 * 7919 + n);
      sim.score = G.score.slice(); sim.hot = Object.assign({}, G.hot); sim.begin(off);
      const pre = sim.score[off]; sim.startPossession(off, C.offPlan(ai.play, G, false, ai.fb), C.defPlan(call, G.teams[def]));
      let g = 0; while (!sim.done && g++ < 4000) sim.step(1 / 30); if (!sim.done) sim.finish('to', 0, true);
      const pts = sim.score[off] - pre;
      rows.push([G.teams[off].slice(), G.teams[def].slice(), pts]);
      G.teams[off].forEach(id => box[id].poss++);
      sim.box.forEach((r, i) => { const id = G.teams[i < 5 ? 0 : 1][i % 5], b = box[id]; b.pts += r[0]; b.reb += r[1]; b.ast += r[2]; b.fgm += r[3]; b.fga += r[4]; b.stl += r[5]; b.to += r[6]; b.blk += r[7]; });
      sim.st.shots.forEach(s => { const id = G.teams[off].find(q => C.P(q).tag === s.who); if (id == null) return; const b = box[id], k = s.type === 'three' ? '3' : s.type === 'rim' ? 'r' : 'm'; b['a' + k] = (b['a' + k] || 0) + 1; b['m' + k] = (b['m' + k] || 0) + s.make; });
      G.hist.push({ off, pid: ai.base.id, kind: C.KIND[ai.base.id], name: ai.base.name, pts, xp: 0 });
      G.calls[def].push(call); if (G.calls[def].length > 4) G.calls[def].shift();
      G.score = sim.score.slice(); G.hot = sim.hot || {}; G.off = def; G.pos++;
    }
  }
  return { rows, box };
}

// ridge regression: pts = mean + sum(off impact of the five) - sum(def impact of the five)
function rapm(rows, lam) {
  const P = BB.players.length, K = 2 * P, A = [], b = new Array(K).fill(0), mean = rows.reduce((s, r) => s + r[2], 0) / rows.length;
  for (let i = 0; i < K; i++) { A.push(new Array(K).fill(0)); A[i][i] = lam; }
  rows.forEach(([o, d, y]) => { const f = o.map(id => [id, 1]).concat(d.map(id => [P + id, -1])), r = y - mean;
    f.forEach(([i, a]) => { b[i] += a * r; f.forEach(([j, c]) => { A[i][j] += a * c; }); }); });
  for (let c = 0; c < K; c++) { let p = c; for (let r = c + 1; r < K; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r; [A[c], A[p]] = [A[p], A[c]]; [b[c], b[p]] = [b[p], b[c]];
    for (let r = c + 1; r < K; r++) { const f = A[r][c] / A[c][c]; if (!f) continue; for (let k = c; k < K; k++) A[r][k] -= f * A[c][k]; b[r] -= f * b[c]; } }
  const x = new Array(K).fill(0); for (let r = K - 1; r >= 0; r--) { let s = b[r]; for (let k = r + 1; k < K; k++) s -= A[r][k] * x[k]; x[r] = s / A[r][r]; }
  return { o: x.slice(0, P).map(v => v * 100), d: x.slice(P).map(v => v * 100), mean };
}
function corr(a, b) { const n = a.length, ma = a.reduce((s, x) => s + x, 0) / n, mb = b.reduce((s, x) => s + x, 0) / n; let sab = 0, sa = 0, sb = 0; for (let i = 0; i < n; i++) { sab += (a[i] - ma) * (b[i] - mb); sa += (a[i] - ma) ** 2; sb += (b[i] - mb) ** 2; } return sab / Math.sqrt(sa * sb); }

if (process.argv[2] === '--child') { process.stdout.write(JSON.stringify(play(+process.argv[3], +process.argv[4]))); return; }
const N = +process.argv[2] || 6000, pi = process.argv.indexOf('--par'), par = pi > 0 ? +process.argv[pi + 1] : 1, t0 = Date.now();
let rows = [], box = {};
if (par > 1) {
  const parts = []; for (let k = 0; k < par; k++) parts.push(new Promise(res => { let out = ''; const c = cp.spawn(process.execPath, [__filename, '--child', String(Math.ceil(N / par)), String(11 + k * 101)], { stdio: ['ignore', 'pipe', 'inherit'] }); c.stdout.on('data', d => out += d); c.on('close', () => res(JSON.parse(out))); }));
  Promise.all(parts).then(rs => { rs.forEach(r => { rows = rows.concat(r.rows); Object.keys(r.box).forEach(id => { const b = box[id] = box[id] || {}; Object.keys(r.box[id]).forEach(k => b[k] = (b[k] || 0) + r.box[id][k]); }); }); report(); });
} else { const r = play(N, 11); rows = r.rows; box = r.box; report(); }

function report() {
  const fit = rapm(rows, 900), Ps = BB.players.map(p => C.P(p.id));
  const L = Ps.map(p => { const b = box[p.id], g = Math.max(1, b.g), per = b.poss ? 100 / b.poss : 0;
    return { p, ovr: p.r.ovr, o: fit.o[p.id], d: fit.d[p.id], net: fit.o[p.id] + fit.d[p.id], g: b.g, ppg: b.pts / g, rpg: b.reb / g, apg: b.ast / g, spg: b.stl / g, bpg: b.blk / g, tpg: b.to / g,
      ts: b.pts / Math.max(1, 2 * b.fga), use: b.fga / Math.max(1, b.poss), p3: b.a3 ? b.m3 / b.a3 : 0, a3: b.a3 / g, pr: b.ar ? b.mr / b.ar : 0, ar: (b.ar || 0) / g, pmd: b.am ? b.mm / b.am : 0, am: (b.am || 0) / g, fga: b.fga }; });
  // the overall-rating line: what a player of this rating is worth on average
  const xs = L.map(x => x.ovr), ys = L.map(x => x.net), mx = xs.reduce((s, x) => s + x, 0) / xs.length, my = ys.reduce((s, x) => s + x, 0) / ys.length;
  const slope = xs.reduce((s, x, i) => s + (x - mx) * (ys[i] - my), 0) / xs.reduce((s, x) => s + (x - mx) ** 2, 0);
  L.forEach(x => { x.res = x.net - (my + slope * (x.ovr - mx)); });
  const sd = Math.sqrt(L.reduce((s, x) => s + x.res * x.res, 0) / L.length);
  console.log('Sideline player balance: ' + rows.length + ' possessions (' + ((Date.now() - t0) / 1000).toFixed(0) + 's). League ' + fit.mean.toFixed(3) + ' PPP.');
  console.log('Net impact per 100 vs overall: slope ' + slope.toFixed(2) + ' a point of overall, corr ' + corr(xs, ys).toFixed(2) + ', residual spread ' + sd.toFixed(1) + '\n');
  console.log('player'.padEnd(22) + 'ovr   off   def   net  vsOvr |  ppg  rpg  apg  spg  bpg   TS%  3P%  3PA');
  L.sort((a, b) => b.res - a.res).forEach(x => console.log(x.p.name.slice(0, 21).padEnd(22) + String(x.ovr).padStart(3) + x.o.toFixed(1).padStart(6) + x.d.toFixed(1).padStart(6) + x.net.toFixed(1).padStart(6) + x.res.toFixed(1).padStart(7) + ' |' +
    [x.ppg, x.rpg, x.apg, x.spg, x.bpg].map(v => v.toFixed(1).padStart(5)).join('') + (x.ts * 100).toFixed(0).padStart(6) + (x.p3 * 100).toFixed(0).padStart(5) + x.a3.toFixed(1).padStart(5) + (x.pr * 100).toFixed(0).padStart(6) + x.ar.toFixed(1).padStart(6) + (x.pmd * 100).toFixed(0).padStart(6) + x.am.toFixed(1).padStart(5)));
  // specialists: does each skill rating show up in its own stat
  const R = k => L.map(x => x.p.r[k]);
  console.log('\nSkill shows up in its stat (correlation across players):');
  [['three', 'p3', '3P% vs three rating', x => x.a3 > 0.5], ['reb', 'rpg', 'rebounds vs reb', () => 1], ['blk', 'bpg', 'blocks vs blk', () => 1], ['stl', 'spg', 'steals vs stl', () => 1], ['pas', 'apg', 'assists vs passing', () => 1]].forEach(([k, s, name, f]) => {
    const F = L.filter(f); console.log('  ' + name.padEnd(26) + corr(F.map(x => x.p.r[k]), F.map(x => x[s])).toFixed(2)); });
  const top = (k, s) => L.slice().sort((a, b) => b[s] - a[s]).slice(0, 5).map(x => x.p.tag + ' ' + x[s].toFixed(s === 'p3' ? 3 : 1)).join(', ');
  console.log('\nLeaders  pts: ' + top(0, 'ppg') + '\n         reb: ' + top(0, 'rpg') + '\n         ast: ' + top(0, 'apg') + '\n         stl: ' + top(0, 'spg') + '\n         blk: ' + top(0, 'bpg'));
  const op = L.filter(x => x.res > Math.max(OUT, 2.2 * sd));
  console.log('\n' + (op.length ? 'WATCH overpowered: ' + op.map(x => x.p.name + ' (+' + x.res.toFixed(1) + ')').join(', ') : 'ok   nobody sits far above his overall rating'));
  process.exitCode = 0;
}
