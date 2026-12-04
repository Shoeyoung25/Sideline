// Headless balance sweep: thousands of possessions between computer coaches, measured like an NBA season.
// node tests/balance.js [possessions] [--json]   (run from the repo root or from tests/)
// Exits with code 1 when a league number falls outside its band, so it can guard every engine change.
const path = require('path'), root = path.join(__dirname, '..');
const BB = require(path.join(root, 'data.js')), E = require(path.join(root, 'engine.js')), C = require(path.join(root, 'coach.js'));

// Targets: NBA league averages (sources in docs/GAMEPLAY_DESIGN.md). Every shooting percentage must be at or a bit above the NBA
// average (a design rule: this game never makes shooting worse than real). Points and eFG run higher than the NBA because the
// shot mix still leans to the rim. Bands are wide because a game is 10 to 20 possessions of mostly star players.
const TARGETS = [
  ['ppp', 'Points per possession', 1.08, 1.30],
  ['efg', 'Effective FG%', 0.53, 0.63],
  ['tov', 'Turnovers per possession', 0.09, 0.16],
  ['orb', 'Offensive rebound % of misses', 0.21, 0.32],
  ['ftr', 'Free throws per FGA', 0.15, 0.32],
  ['par3', 'Three-point attempt share', 0.30, 0.50],
  ['p3', 'Three-point %', 0.352, 0.40],
  ['prim', 'At the rim FG%', 0.663, 0.73],
  ['fmid', 'Mid-range share (5.5 ft to the arc)', 0.10, 0.34],
  ['pmid', 'Mid-range FG%', 0.43, 0.52],
  ['ftp', 'Free throw %', 0.778, 0.85],
  ['ctgap', 'Wide open minus tight 3P% (expected)', 0.02, 0.12],
  ['scv', 'Shot clock violations per possession', 0, 0.02],
  ['dur', 'Seconds per possession (replay length)', 5.5, 14]
];

function run(N, seed0, opt) {
  const v2 = !!(opt && opt.v2), was = E.REAL; C.v2.engine(v2); // the V2 engine switch (tests/engine2.js); off for every V1 gate
  try { return run1(N, seed0, v2); } finally { C.v2.engine(was); }
}
// V2 sweeps deal their teams from their own stream (Dec 4 2026), so an engine change does not reshuffle who plays: before, any
// change in one trip moved every later deal and the fixed-seed V2 bands swung about .015 in 3P% on nothing. V1 keeps one stream (feel.js baseline).
function run1(N, seed0, v2) {
  const rand = C.rng(seed0 || 99), drand = v2 ? C.rng((seed0 || 99) * 7919 + 1) : rand, acc = { v2: { rel: [], arc: [], rb: [], fz: [], start: [] }, poss: 0, pts: 0, shots: [], fts: 0, ftm: 0, trips: 0, and1: 0, oreb: 0, dreb: 0, to: 0, scv: 0, dur: 0, hang: 0, byLook: {}, byKind: {}, reads: [] };
  let n = 0;
  while (n < N) {
    const teams = C.deal(Math.floor(drand() * 1e9) + 1), G = { teams, off: 0, score: [0, 0], hist: [], hot: {}, calls: [[], []], pos: 0, total: 14 };
    for (let k = 0; k < 14 && n < N; k++, n++) {
      const off = G.off, def = 1 - off, lvl = [1, 2][Math.floor(rand() * 2)];
      const call = C.aiDef(G, def, lvl, rand), ai = C.aiOff(G, off, lvl, rand, G.calls[off]);
      G.clutch = k >= 12 && Math.abs(G.score[0] - G.score[1]) <= 5;
      const sim = new E.Sim([G.teams[0].map(C.P), G.teams[1].map(C.P)], 1000 + n);
      sim.score = G.score.slice(); sim.hot = Object.assign({}, G.hot); sim.clutch = G.clutch; sim.begin(off); if (v2) { sim.chain = G.chain || null; sim.use = C.v2.usage(G, off); }
      const pre = sim.score[off]; sim.startPossession(off, C.offPlan(ai.play, G, false, ai.fb), C.defPlan(call, G.teams[def]));
      const t0 = sim.t; let g = 0; while (!sim.done && g++ < 4000) sim.step(1 / 30);
      if (!sim.done) { acc.hang++; sim.finish('to', 0, true); }
      const pts = sim.score[off] - pre, st = sim.st;
      acc.poss++; acc.pts += pts; acc.dur += sim.t - t0;
      st.shots.forEach(s => acc.shots.push(s)); (st.reads || []).forEach(r => acc.reads.push(r));
      ['fts', 'ftm', 'trips', 'and1', 'oreb', 'dreb', 'to'].forEach(key => { acc[key] += st[key] || 0; });
      if (sim.done.label === 'Shot clock') acc.scv++;
      if (v2) { const V = acc.v2, ls = sim.lastShot; (st.rel || []).forEach(x => V.rel.push(x)); (st.arc || []).forEach(x => V.arc.push(x)); (st.rb || []).forEach(x => V.rb.push(x)); if (ls && ls.foul) V.fz.push([ls.type, ls.and1 ? 1 : 0]); V.start.push([(sim.startKind || 'set') + (sim.o && sim.o.transHit ? '+' : ''), pts, sim.t - t0, C.KIND[ai.base.id]]); G.chain = sim.chainOut ? sim.chainOut() : null; }
      const lk = C.lookOf(call); (acc.byLook[lk] = acc.byLook[lk] || [0, 0]); acc.byLook[lk][0]++; acc.byLook[lk][1] += pts;
      const kd = C.KIND[ai.base.id]; (acc.byKind[kd] = acc.byKind[kd] || [0, 0]); acc.byKind[kd][0]++; acc.byKind[kd][1] += pts;
      G.hist.push({ off, pid: ai.base.id, kind: kd, name: ai.base.name, pts, whoSlot: sim.lastShot ? sim.lastShot.i % 5 : -1, sch: call.sch });
      G.calls[def].push(call); if (G.calls[def].length > 4) G.calls[def].shift();
      G.score = sim.score.slice(); G.hot = sim.hot || {}; G.off = def; G.pos++;
    }
  }
  return acc;
}

function summarize(a) {
  const xp = L => L.length ? L.reduce((s, x) => s + x.pm, 0) / L.length : 0;
  const S = a.shots, fga = S.length, by = t => S.filter(s => s.type === t), pct = L => L.length ? L.reduce((s, x) => s + x.make, 0) / L.length : 0;
  const threes = by('three'), rim = by('rim'), mid = S.filter(s => s.type === 'short' || s.type === 'mid');
  const fgm = S.reduce((s, x) => s + x.make, 0), m3 = threes.reduce((s, x) => s + x.make, 0);
  const open3 = threes.filter(s => s.d1 >= 6), tight3 = threes.filter(s => s.d1 < 4);
  const misses = fga - fgm;
  return {
    ppp: a.pts / a.poss, efg: fga ? (fgm + 0.5 * m3) / fga : 0, tov: a.to / a.poss, orb: (a.oreb) / Math.max(1, a.oreb + a.dreb), ftr: a.fts / Math.max(1, fga),
    par3: threes.length / Math.max(1, fga), p3: pct(threes), prim: pct(rim), fmid: mid.length / Math.max(1, fga), pmid: pct(mid),
    ftp: a.ftm / Math.max(1, a.fts), ctgap: xp(open3) - xp(tight3), scv: a.scv / a.poss, dur: a.dur / a.poss,
    extra: { fga: fga / a.poss, frim: rim.length / Math.max(1, fga), pcorner: pct(threes.filter(s => s.corner)), fcorner: threes.filter(s => s.corner).length / Math.max(1, threes.length),
      pullup3: pct(threes.filter(s => s.pu)), fpull3: threes.filter(s => s.pu).length / Math.max(1, threes.length), cs3: pct(threes.filter(s => !s.pu)), open3: pct(open3), tight3: pct(tight3), and1: a.and1 / a.poss, trips: a.trips / a.poss, ftp: a.ftm / Math.max(1, a.fts), misses: misses / a.poss, hang: a.hang },
    byLook: Object.keys(a.byLook).map(k => [(C.LOOKS[k] ? C.LOOKS[k].zone || C.LOOKS[k].cover || C.LOOKS[k].sch : ['ice', 'level'][k - 9] || k), a.byLook[k][0], a.byLook[k][1] / a.byLook[k][0]]),
    byKind: Object.keys(a.byKind).map(k => [k, a.byKind[k][0], a.byKind[k][1] / a.byKind[k][0]])
  };
}

if (require.main === module) {
  const N = +process.argv[2] || 3000, json = process.argv.indexOf('--json') >= 0, t0 = Date.now();
  // three seeds, merged: one seed of 3000 possessions swings mid-range FG% by 0.04 and 3P% by 0.03 on the teams it happens to deal
  const merge = (A, B) => { for (const k in B) { if (k === 'v2') { for (const j in B.v2) A.v2[j] = A.v2[j].concat(B.v2[j]); continue; } if (Array.isArray(B[k])) A[k] = A[k].concat(B[k]); else if (typeof B[k] === 'number') A[k] += B[k]; else for (const j in B[k]) { A[k][j] = A[k][j] || [0, 0]; A[k][j][0] += B[k][j][0]; A[k][j][1] += B[k][j][1]; } } return A; };
  const r = summarize([7, 123].reduce((a, s) => merge(a, run(N, s)), run(N, 99)));
  if (json) { console.log(JSON.stringify(r)); return; }
  let bad = 0;
  console.log('Sideline balance sweep: ' + N + ' possessions on each of three seeds, computer vs computer, dealt teams (' + ((Date.now() - t0) / 1000).toFixed(1) + 's)\n');
  TARGETS.forEach(([k, name, lo, hi, watch]) => { const v = r[k], ok = v >= lo && v <= hi; if (!ok && !watch) bad++; console.log((ok ? '  ok  ' : watch ? ' WATCH' : ' OUT  ') + name.padEnd(40) + v.toFixed(3).padStart(7) + '   band ' + lo + ' to ' + hi); });
  console.log('\n  extra: ' + Object.entries(r.extra).map(([k, v]) => k + ' ' + (+v).toFixed(3)).join(', '));
  console.log('  by look (n, ppp): ' + r.byLook.map(x => x[0] + ' ' + x[1] + ' ' + x[2].toFixed(2)).join(' | '));
  console.log('  by play kind (n, ppp): ' + r.byKind.map(x => x[0] + ' ' + x[1] + ' ' + x[2].toFixed(2)).join(' | '));
  console.log(bad ? '\n' + bad + ' measure(s) out of band.' : '\nAll measures in band.');
  process.exitCode = bad ? 1 : 0;
}
module.exports = { run, summarize, TARGETS };
