// Shared harness for the edge-case bank (tests/scenarios.js, tests/props.js, tests/oddities.js).
// Plays seeded V2 computer trips one at a time (with the open-floor chain, as a real game does) and lets a test watch every
// step, every decision to shoot, every release and every pass, without changing what happens: watchers only read positions
// and the sim's public state, they never call engine functions that could draw a random number.
// The bank is REPORT-ONLY for now: each check prints its value against its target and the file exits 0. Pass --strict (or set
// BANK_STRICT=1) to make a check outside its target fail the run; checks marked gate: true fail without it (scenarios 11 and 11b, property 4 since the passing vision PR). The
// plan is to flip checks to gates one by one as the rules-based engine PRs land.
const path = require('path'), root = path.join(__dirname, '..', '..');
require(path.join(root, 'data.js'));
const E = require(path.join(root, 'engine.js')), C = require(path.join(root, 'coach.js'));
const S = E.Sim.prototype;
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const speed = (p) => Math.hypot(p.vx || 0, p.vy || 0);
// distance from point q to the segment a-b, and how far along it (0..1) the closest point is
function seg(q, a, b) {
  const dx = b.x - a.x, dy = b.y - a.y, L2 = dx * dx + dy * dy || 1e-9, u = Math.max(0, Math.min(1, ((q.x - a.x) * dx + (q.y - a.y) * dy) / L2));
  return { d: Math.hypot(a.x + dx * u - q.x, a.y + dy * u - q.y), u };
}
function isThreeSpot(sim, p) { const hp = E.hoop(sim.offTeam), h = E.w2h(sim.offTeam, p.x, p.y), d = dist(p, hp); return d >= 23.75 || (Math.abs(h.hx) >= 22 && h.hy < 14.2); }

// Wrap Sim.prototype methods for the length of a sweep. Each watcher may define before/after for: gather(sim, p, s),
// release(sim, p, shotRec) (the V2 shot leaving his hands, with the record the engine logged), pass(sim, H, T) before the
// throw, passed(sim, H, T) after it (ball.fly then holds the route), ev(sim, txt).
function install(watchers) {
  const keep = { gather: S.gather, shoot: S.shoot, pass: S.pass, ev: S.ev };
  const each = (k, ...a) => { for (const w of watchers) if (w[k]) w[k](...a); };
  S.gather = function (p, s) { each('gather', this, p, s); return keep.gather.apply(this, arguments); };
  S.shoot = function (p) {
    const rel = !!this.relNow, n0 = this.st.shots.length, r = keep.shoot.apply(this, arguments);
    if (rel) for (let k = n0; k < this.st.shots.length; k++) if (this.st.shots[k].who) each('release', this, p, this.st.shots[k]);
    return r;
  };
  S.pass = function (H, T) { each('pass', this, H, T); const r = keep.pass.apply(this, arguments); each('passed', this, H, T); return r; };
  S.ev = function (txt) { each('ev', this, txt); return keep.ev.apply(this, arguments); };
  return () => Object.assign(S, keep);
}

// Seeded trips between computer coaches, V2 engine on. opt: { n, seed, def(G, def, lvl, rand) -> call override,
// po(po, sim, G) -> offense plan override, setup(sim, G) after startPossession, chain (default true) }.
// watchers: objects with optional start(sim, ctx), step(sim, ctx), end(sim, ctx) plus the install() hooks above.
function sweep(opt, watchers) {
  const was = E.REAL, undo = install(watchers);
  C.v2.engine(true);
  let hung = 0, trips = 0;
  try {
    const rand = C.rng(opt.seed || 99), N = opt.n || 1000; let n = 0;
    while (n < N) {
      const teams = C.deal(Math.floor(rand() * 1e9) + 1), G = { teams, off: 0, score: [0, 0], hist: [], hot: {}, calls: [[], []], pos: 0, total: 14 };
      for (let k = 0; k < 14 && n < N; k++, n++) {
        const off = G.off, def = 1 - off, lvl = 1 + Math.floor(rand() * 2);
        let call = C.aiDef(G, def, lvl, rand); const ai = C.aiOff(G, off, lvl, rand, G.calls[off]);
        if (opt.def) call = opt.def(call, G, def) || call;
        G.clutch = k >= 12 && Math.abs(G.score[0] - G.score[1]) <= 5;
        const sim = new E.Sim([G.teams[0].map(C.P), G.teams[1].map(C.P)], (opt.seed || 99) * 100000 + n);
        sim.score = G.score.slice(); sim.hot = Object.assign({}, G.hot); sim.clutch = G.clutch; sim.begin(off);
        sim.chain = opt.chain === false ? null : G.chain || null; sim.use = C.v2.usage(G, off);
        let po = C.offPlan(ai.play, G, false, ai.fb); if (opt.po) po = opt.po(po, sim, G) || po;
        sim.startPossession(off, po, C.defPlan(call, G.teams[def]));
        const ctx = { trip: n, seed: opt.seed || 99, look: C.lookOf ? C.lookOf(call) : '', call, kind: sim.startKind || 'set', t0: sim.t };
        if (opt.setup) opt.setup(sim, G, ctx);
        watchers.forEach((w) => w.start && w.start(sim, ctx));
        let g = 0;
        while (!sim.done && g++ < 4000) { sim.step(1 / 30); for (const w of watchers) if (w.step) w.step(sim, ctx); }
        if (!sim.done) { hung++; ctx.hung = true; sim.finish('to', 0, true); }
        watchers.forEach((w) => w.end && w.end(sim, ctx));
        trips++;
        G.chain = sim.chainOut ? sim.chainOut() : null;
        G.hist.push({ off, pid: ai.base.id, kind: C.KIND[ai.base.id], pts: sim.score[off] - G.score[off], whoSlot: sim.lastShot ? sim.lastShot.i % 5 : -1, sch: call.sch });
        G.calls[def].push(call); if (G.calls[def].length > 4) G.calls[def].shift();
        G.score = sim.score.slice(); G.hot = sim.hot || {}; G.off = def; G.pos++;
      }
    }
  } finally { undo(); C.v2.engine(was); }
  return { trips, hung };
}

// A rate check: hits out of n, judged against [lo, hi]. min: fewer samples than this reports "thin" instead of a verdict.
function rate(label, hits, n, lo, hi, extra) { return Object.assign({ label, v: n ? hits / n : 0, n, hits, lo, hi, min: 40 }, extra || {}); }
function value(label, v, n, lo, hi, extra) { return Object.assign({ label, v, n, lo, hi, min: 1 }, extra || {}); }

const strict = process.argv.includes('--strict') || process.env.BANK_STRICT === '1';
// Prints the checks and returns how many would fail. Sets the exit code only for gate checks, or every check with --strict.
function report(title, checks, note) {
  console.log(title + (note ? '\n' + note : '') + '\n');
  let off = 0, thin = 0, fail = 0;
  checks.forEach((c) => {
    const isThin = c.n < (c.min || 0), ok = isThin || (c.v >= c.lo && c.v <= c.hi);
    if (isThin) thin++; else if (!ok) { off++; if (c.gate || strict) fail++; }
    const tag = isThin ? ' thin ' : ok ? '  ok  ' : c.gate || strict ? ' FAIL ' : ' off  ';
    const num = c.pct === false ? c.v.toFixed(2) : c.v.toFixed(3);
    console.log(tag + ' ' + c.label.padEnd(74) + num.padStart(7) + '   target ' + c.lo + ' to ' + c.hi + '   (n ' + c.n + ')' + (c.ex && !ok ? '\n        e.g. ' + JSON.stringify(c.ex) : ''));
  });
  const last = (off ? off + ' outside target' : 'all inside target') + (thin ? ', ' + thin + ' with too few samples' : '') + (fail ? '' : off ? ' (report-only: not failing the build)' : '');
  console.log('\n' + title.split(':')[0] + ': ' + last + '.');
  if (fail) process.exitCode = 1;
  return off;
}

module.exports = { E, C, S, dist, speed, seg, isThreeSpot, install, sweep, rate, value, report, strict };
