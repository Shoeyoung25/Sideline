// The V2 fingerprint: the V2 engine must play thousands of seeded trips exactly as the saved baseline does, step for step.
// It guards pure restructures of the engine (moving code, renaming, splitting files): any change in what happens, down to the
// last bit of a position or one extra random number, shows up here. A change meant to alter play re-saves it, and says why in its PR.
//   node tests/v2print.js [trips] [quarters]     compare with tests/v2print-baseline.json (default 2000 trips, 20 live 4th quarters)
//   node tests/v2print.js --save                 save a new baseline
//   node tests/v2print.js --dump <id>            print one case step by step (diff the output of two checkouts to find where they part)
// Each case is a coached trip (C.run: every look, three levels, late-game fouls, challenge levels) or a whole live 4th quarter
// (C.v2.q4Run: fast breaks from rebounds and steals, timeouts cut and resumed, late fouls, free throws). Every engine step is
// hashed at full precision (positions, targets, speeds, flags, ball, clock, score) along with how many random numbers both
// streams have drawn, then the frames, the play by play and the result.
const path = require('path'), fs = require('fs'), crypto = require('crypto'), root = path.join(__dirname, '..');
require(path.join(root, 'data.js')); const E = require(path.join(root, 'engine.js')), C = require(path.join(root, 'coach.js'));
const FILE = path.join(__dirname, 'v2print-baseline.json');
const args = process.argv.slice(2), save = args.includes('--save'), di = args.indexOf('--dump'), dump = di >= 0 ? args[di + 1] : null;
const nums = args.filter((a, i) => /^\d+$/.test(a) && !(di >= 0 && i === di + 1)).map(Number);
const NT = nums[0] != null ? nums[0] : 2000, NQ = nums[1] != null ? nums[1] : 20;
C.v2.engine(true);

const r6 = (v) => (typeof v === 'number' ? (Number.isFinite(v) ? +v.toPrecision(12) : String(v)) : v);
function state(sim) { // everything that decides what happens next, at full precision
  const a = [sim.t, sim.sc, sim.score[0], sim.score[1], sim.offTeam, sim.ball.h, sim.ball.x, sim.ball.y, sim.ball.z, sim.ball.fly ? sim.ball.fly.type + ':' + sim.ball.fly.to + ':' + r6(sim.ball.fly.dur) : '', sim.ball.reb ? 1 : 0, sim.done ? sim.done.type + sim.done.pts : '', sim.d && sim.d.assign ? sim.d.assign.join('') : '', sim.o ? sim.o.phase + ':' + sim.o.bi + ':' + (sim.o.beats ? sim.o.beats.length : -1) + ':' + r6(sim.o.think) : ''];
  for (const p of sim.P) a.push(p.x, p.y, p.tx, p.ty, p.sp, p.vx, p.vy, p.stun, (p.driving ? 1 : 0) + (p.post ? 2 : 0) + (p.dribbled ? 4 : 0) + (p.lay ? 8 : 0) + (p.scrPending ? 16 : 0), p.scrUntil, p.mode || '');
  a.push(sim._nr || 0, sim._nr2 || 0);
  return a.map(r6).join(',');
}
function counted(sim) { // count the draws from both random streams (wrapped once, before the first step runs)
  if (sim._cnt) return; sim._cnt = true; sim._nr = 0; sim._nr2 = 0;
  const r = sim.rand, r2 = sim.rand2; sim.rand = function () { sim._nr++; return r(); }; sim.rand2 = function () { sim._nr2++; return r2(); };
}
const buf = new Float64Array(16 + 10 * 13), sbuf = Buffer.from(buf.buffer), MODES = { drop: 1, hedge: 2, stay: 3, show: 4, trap: 5 };
function fast(sim) { // the same state as numbers, hashed as raw bytes (a string per step is several times slower)
  const b = sim.ball, f = b.fly, o = sim.o; let k = 0;
  buf[k++] = sim.t; buf[k++] = sim.sc; buf[k++] = sim.score[0]; buf[k++] = sim.score[1]; buf[k++] = sim.offTeam; buf[k++] = b.h; buf[k++] = b.x; buf[k++] = b.y; buf[k++] = b.z;
  buf[k++] = f ? (f.type === 'shot' ? 1 : f.type === 'pass' ? 2 : 3) * 100 + (f.to == null ? 99 : f.to) : -1; buf[k++] = f ? f.dur : -1; buf[k++] = b.reb ? 1 : 0;
  buf[k++] = sim.done ? 1 + sim.done.pts : 0; buf[k++] = sim.d && sim.d.assign ? sim.d.assign[0] * 10000 + sim.d.assign[1] * 1000 + sim.d.assign[2] * 100 + sim.d.assign[3] * 10 + sim.d.assign[4] : -1;
  buf[k++] = o ? (o.bi + 1) * 1000 + (o.beats ? o.beats.length : 0) + (o.phase === 'run' ? 0.1 : o.phase === 'adv' ? 0.2 : o.phase === 'reset' ? 0.3 : 0.4) : -1; buf[k++] = o ? o.think : -1;
  for (const p of sim.P) { buf[k++] = p.x; buf[k++] = p.y; buf[k++] = p.tx; buf[k++] = p.ty; buf[k++] = p.sp; buf[k++] = p.vx; buf[k++] = p.vy; buf[k++] = p.stun; buf[k++] = (p.driving ? 1 : 0) + (p.post ? 2 : 0) + (p.dribbled ? 4 : 0) + (p.lay ? 8 : 0) + (p.scrPending ? 16 : 0); buf[k++] = p.scrUntil; buf[k++] = p.mode ? (MODES[p.mode] || 9) : 0; buf[k++] = sim._nr; buf[k++] = sim._nr2; }
  return sbuf;
}
function observer(h, out) { return (sim) => { counted(sim); h.update(fast(sim)); if (out) out.push(state(sim)); }; }

function tripCase(i, out) {
  const h = crypto.createHash('sha256');
  const teams = C.deal(300 + i), lvl = i % 3, G = { teams, off: i % 2, score: [i % 9, (i * 7) % 11], hist: [], hot: {}, calls: [[], []], pos: i % 14, total: 14, lvl, rv: true, clutch: i % 13 === 0 };
  const rand = C.rng(i + 31), ai = C.aiOff(G, G.off, lvl, rand, []), call = C.aiDef(G, 1 - G.off, lvl, rand); if (i % 9 === 0) call.late = 'foul';
  h.update(JSON.stringify([ai.play && ai.play.name, ai.fb, call]));
  const r = C.run(G, C.offPlan(ai.play, G, false, ai.fb), C.defPlan(call, G.teams[1 - G.off]), 7000 + i, { watch: observer(h, out) });
  h.update(JSON.stringify(r));
  return h.digest('hex').slice(0, 16);
}
function quarterCase(i, out) { // a whole live 4th between two computer coaches, as tests/quarter.js plays it, timeouts included
  const h = crypto.createHash('sha256'), obs = observer(h, out);
  const rand = C.rng(5000 + i), seed0 = 211 + i, n = i % 2 ? 7 : 5;
  const G = { mode: 'cpu', fmt: 'q4', n, lvl: i % 3, seed: seed0, teams: C.deal(seed0), off: seed0 % 2, pos: n * 2, total: n * 2, score: [70 + (i % 6), 72], hist: [], hot: {}, calls: [[], []], phase: 'play', rv: true };
  const q = C.v2.q4Start(G); q.stage = 'live';
  q.plans = [C.v2.q4AiPlan(G, 0, 1, rand), C.v2.q4AiPlan(G, 1, 1, rand)];
  let guard = 0;
  while (q.stage === 'live' && guard++ < 80) {
    const t = G.off, plan = q.plans[t], pick = C.v2.q4Pick(plan, Math.floor(q.trip / 2)), call = q.plans[1 - t].def.call, seed = Math.floor(rand() * 1e9) + 1;
    const res = C.v2.q4Run(G, pick, call, seed, { resume: q.resume, watch: obs }); h.update(JSON.stringify(res));
    if (q.to[t] > 0 && rand() < 0.2) {
      const k = res.ok.findIndex((v, j) => v && j > 20);
      if (k > 0) { const part = C.v2.q4Run(G, pick, call, seed, { stopAt: k, resume: q.resume }); h.update(JSON.stringify(part)); C.v2.q4Timeout(G, part);
        const again = C.v2.q4Run(G, pick, call, seed + 1, { resume: q.resume, watch: obs }); h.update(JSON.stringify(again)); C.v2.q4Apply(G, pick, call, again); continue; }
    }
    C.v2.q4Apply(G, pick, call, res);
  }
  h.update(JSON.stringify([G.score, G.phase, guard]));
  return h.digest('hex').slice(0, 16);
}

if (dump) { // one case, step by step
  const out = [], m = /^q(\d+)$/.exec(dump); (m ? quarterCase(+m[1], out) : tripCase(+dump, out));
  out.forEach((s, k) => console.log(k + ' ' + s)); process.exit(0);
}
const t0 = Date.now(), got = {};
for (let i = 0; i < NT; i++) got[i] = tripCase(i);
for (let i = 0; i < NQ; i++) got['q' + i] = quarterCase(i);
const all = crypto.createHash('sha256').update(JSON.stringify(got)).digest('hex').slice(0, 16), secs = ((Date.now() - t0) / 1000).toFixed(1);
if (save) { fs.writeFileSync(FILE, JSON.stringify({ all, trips: NT, quarters: NQ, cases: got }) + '\n'); console.log('Saved the V2 fingerprint: ' + NT + ' trips and ' + NQ + ' live 4th quarters (' + all + ', ' + secs + ' s).'); process.exit(0); }
if (!fs.existsSync(FILE)) { console.log('FAIL no baseline yet: run node tests/v2print.js --save'); process.exit(1); }
const base = JSON.parse(fs.readFileSync(FILE, 'utf8')), diff = Object.keys(got).filter((k) => k in base.cases && base.cases[k] !== got[k]);
const missing = Object.keys(got).filter((k) => !(k in base.cases)).length;
if (diff.length) {
  console.log('FAIL ' + diff.length + ' of ' + Object.keys(got).length + ' cases play differently from the baseline. First: ' + diff.slice(0, 8).join(', ') + '.');
  console.log('     To see where: node tests/v2print.js --dump ' + diff[0] + ' > now.txt on this checkout and on the baseline commit, then diff the two.');
  process.exitCode = 1;
} else console.log('V2 engine matches its fingerprint on ' + NT + ' trips and ' + NQ + ' live 4th quarters' + (missing ? ' (' + missing + ' cases not in the baseline)' : '') + ' (' + all + ', ' + secs + ' s).');
