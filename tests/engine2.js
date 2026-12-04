// The V2 engine (behind the switch, E.REAL): the same computer vs computer sweep as balance.js with the switch on, measured
// against the real NBA numbers the V2 plan aims for (research: /mnt/project-files/v2-research/basketball-research.html).
// node tests/engine2.js [possessions per seed] [--json]   default 10000 a seed (Dec 4 2026, was 3000): rare measures such as long twos
// that draw free throws saw about 180 shots at 3000, so a few fouls either way crossed a band on noise alone. Bands unchanged.
// Exits 1 when a V2 number is outside its band. The V1 gates (balance, feel, classic) run with the switch off and are unaffected.
const B = require('./balance.js');
// [key, label, low, high]: V2 targets (NBA 2026-27 unless noted; the pool is the league's best players, so a little hot is intended)
const TARGETS = [
  ['ppp', 'Points per possession', 1.10, 1.24],
  ['efg', 'Effective FG%', 0.53, 0.60],
  ['tov', 'Turnovers per possession', 0.10, 0.16],
  ['orb', 'Offensive rebound % of misses', 0.25, 0.30],
  ['ftr', 'Free throws per FGA', 0.20, 0.32],
  ['par3', 'Three-point attempt share', 0.36, 0.41], // under the NBA's .42 (Shuyang, Dec 4 2026: fewer threes than the league); players take a three when it feels open, not because it is worth 3
  ['p3', 'Three-point %', 0.352, 0.39],
  ['prim', 'At the rim FG%', 0.62, 0.73],
  ['fmid', 'Mid-range share', 0.20, 0.32],
  ['pmid', 'Mid-range FG%', 0.40, 0.50],
  ['open3', 'Wide open 3P% (6+ ft), expected', 0.36, 0.41],
  ['rel', 'Catch / stop to release, median (s)', 0.45, 0.7],
  ['apex3', 'Three: apex of the arc, median (ft)', 14, 17.5],
  ['orbRim', 'ORB% on misses inside 5 ft', 0.29, 0.42],
  ['orbMid', 'ORB% on misses 12 ft to the arc', 0.12, 0.24],
  ['orb3', 'ORB% on missed threes', 0.19, 0.30],
  ['ftRim', 'Shots at the rim that draw free throws', 0.14, 0.28],
  ['ftMid', 'Long twos that draw free throws', 0.02, 0.09],
  ['trans', 'Transition share of possessions', 0.10, 0.20],
  ['screenK', 'Off-screen plays called blind, points per play', 0.92, 1.25],
  ['transK', 'Transition plays, points per play', 1.15, 1.45],
  ['scv', 'Shot clock violations per possession', 0, 0.02],
  ['ghost', 'Jumpers with a man within 3 ft scored as 5+ ft open', 0, 0.03], // contests are judged where the defender really is (Dec 3: was .09)
  ['gap3', 'Three: contest cost, man 2-4 ft minus 6+ ft', 0.06, 0.11], // NBA tracking: tight threes go in about 7 points less than wide open ones (Dec 4: was .037, so a hand in the face barely mattered)
  ['fcorner', 'Corner share of threes', 0.2, 0.45] // NBA about .26; .57 before Dec 4 (above-the-break threes were priced too low). Known gap: spacing
];
const med = (L) => { if (!L.length) return 0; const a = L.slice().sort((x, y) => x - y); return a[Math.floor(a.length / 2)]; };
function measure(a) {
  const r = B.summarize(a), V = a.v2, S = a.shots, three = S.filter(s => s.type === 'three'), wo = three.filter(s => s.d1 >= 6); // wide open threes are few (about 400 in a sweep), so the band checks their expected rate, not the made ones
  const rb = (lo, hi, t) => { const L = V.rb.filter(x => x[0] >= lo && x[0] < hi && (!t || x[2] === t)); return L.length ? L.reduce((s, x) => s + x[1], 0) / L.length : 0; };
  const fzR = (t) => { const f = V.fz.filter(x => x[0] === t), n = S.filter(s => s.type === t).length + f.filter(x => !x[1]).length; return n ? f.length / n : 0; };
  const st = {}; V.start.forEach(([k, p, d]) => { st[k] = st[k] || [0, 0, 0]; st[k][0]++; st[k][1] += p; st[k][2] += d; });
  const trans = V.start.filter(x => x[0] === 'push+').length / Math.max(1, V.start.length);
  const kd = (k) => { const L = V.start.filter(x => x[3] === k && x[0].slice(-1) !== '+'); return L.length ? L.reduce((s, x) => s + x[1], 0) / L.length : 0; }, sk = st['push+'];
  return Object.assign(r, { kd, screenK: kd('screen'), transK: sk ? sk[1] / sk[0] : 0, open3: wo.length ? wo.reduce((x, q) => x + q.pm, 0) / wo.length : 0, open3real: r.extra.open3, gap3: (() => { const c = L => L.length ? L.reduce((x, q) => x + (q.cost || 0), 0) / L.length : 0, T3 = three.filter(q => q.dr != null); return c(T3.filter(q => q.dr >= 2 && q.dr < 4)) - c(T3.filter(q => q.dr >= 6)); })(), fcorner: three.length ? three.filter(q => q.corner).length / three.length : 0, ghost: (() => { const J = S.filter(s => s.type !== 'rim' && s.dr != null); return J.length ? J.filter(s => s.dr < 3 && s.d1 >= 5).length / J.length : 0; })(), rel: med(V.rel), apex3: med(V.arc.filter(x => x[0] === 'three').map(x => x[1])), dur3: med(V.arc.filter(x => x[0] === 'three').map(x => x[2])),
    orbRim: rb(0, 5), orbMid: rb(12, 40, 'mid'), orb3: rb(0, 99, 'three'), ftRim: fzR('rim'), ftShort: fzR('short'), ftMid: fzR('mid'), ft3: fzR('three'), trans,
    starts: Object.keys(st).map(k => [k, st[k][0], st[k][1] / st[k][0], st[k][2] / st[k][0]]), fshort: S.filter(s => s.type === 'short').length / Math.max(1, S.length), fmidL: S.filter(s => s.type === 'mid').length / Math.max(1, S.length) });
}
// what an off-ball screen play is worth called blind: pin down, flare and floppy against drop, switch and ice, the same play every
// trip. The game figure (screenG) is higher because the computer calls them for the right shooters, as NBA coaches do.
function screenPrice() {
  const T = require('./test.js'), C = require('../coach.js'), out = [];
  ['pin', 'flare', 'floppy'].forEach(id => { const p = C.PLAYS.find(q => q.id === id); [0, 3, 9].forEach(j => out.push(+T.run({ style: 'motion', plays: [p] }, C.defPlan(Object.assign({ match: [0, 1, 2, 3, 4] }, C.LOOKS[j])), 100).ppp)); });
  return out.reduce((x, y) => x + y, 0) / out.length;
}
function sweep(N) {
  const C = require("../coach.js"), runs = [99, 7, 123].map(s => B.run(N, s, { v2: true })), a = runs[0]; C.v2.engine(true); // keep the V2 looks listed while the numbers are summed
  runs.slice(1).forEach(b => { for (const k in b) { if (k === 'v2') { for (const j in b.v2) a.v2[j] = a.v2[j].concat(b.v2[j]); } else if (Array.isArray(b[k])) a[k] = a[k].concat(b[k]); else if (typeof b[k] === 'number') a[k] += b[k]; else for (const j in b[k]) { a[k][j] = a[k][j] || [0, 0]; a[k][j][0] += b[k][j][0]; a[k][j][1] += b[k][j][1]; } } });
  try { const r = measure(a); r.screenG = r.screenK; r.screenK = screenPrice(); return r; } finally { C.v2.engine(false); }
}
if (require.main === module) {
  const C = require('../coach.js'), snap = () => JSON.stringify([C.PLAYS.map(p => p.id), C.LOOKS, C.COVERS.map(c => c.id), C.TABLE, C.ROLES, C.KIND, require('../engine.js').REAL]), before = snap();
  const N = +process.argv[2] || 10000, t0 = Date.now(), r = sweep(N);
  if (snap() !== before) { console.log('FAIL turning the V2 engine on and off again left the V1 playbook, looks or table changed'); process.exitCode = 1; return; }
  if (process.argv.includes('--json')) { console.log(JSON.stringify(r)); return; }
  let bad = 0;
  console.log('Sideline V2 engine sweep: ' + N + ' possessions on each of three seeds, switch on (' + ((Date.now() - t0) / 1000).toFixed(1) + 's)\n');
  TARGETS.forEach(([k, name, lo, hi]) => { const v = r[k], ok = v >= lo && v <= hi; if (!ok) bad++; console.log((ok ? '  ok  ' : ' OUT  ') + name.padEnd(42) + v.toFixed(3).padStart(7) + '   band ' + lo + ' to ' + hi); });
  console.log('\n  extra: ' + Object.entries(r.extra).map(([k, v]) => k + ' ' + (+v).toFixed(3)).join(', '));
  console.log('  wide open threes made ' + r.open3real.toFixed(3) + ' (expected ' + r.open3.toFixed(3) + ')');
  console.log('  off-screen plays as the computer calls them ' + r.screenG.toFixed(3) + ' (NBA about 0.97 to 1.0, also chosen)');
  console.log('  short ' + r.fshort.toFixed(3) + ', long mid ' + r.fmidL.toFixed(3) + ', ft short ' + r.ftShort.toFixed(3) + ', ft three ' + r.ft3.toFixed(3) + ', three flight ' + r.dur3.toFixed(2) + ' s, dur ' + r.dur.toFixed(1) + ' s');
  console.log('  starts (n, ppp, s): ' + r.starts.map(x => x[0] + ' ' + x[1] + ' ' + x[2].toFixed(2) + ' ' + x[3].toFixed(1)).join(' | '));
  console.log('  by look (n, ppp): ' + r.byLook.map(x => x[0] + ' ' + x[1] + ' ' + x[2].toFixed(2)).join(' | '));
  console.log('  half-court trips by play kind (ppp): ' + ['pnr', 'screen', 'cut', 'post', 'drive'].map(k => k + ' ' + r.kd(k).toFixed(2)).join(' | '));
  console.log('  by play kind (n, ppp): ' + r.byKind.map(x => x[0] + ' ' + x[1] + ' ' + x[2].toFixed(2)).join(' | '));
  console.log(bad ? '\n' + bad + ' V2 measure(s) out of band.' : '\nAll V2 measures in band.');
  process.exitCode = bad ? 1 : 0;
}
module.exports = { sweep, TARGETS };
