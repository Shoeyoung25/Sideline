// Pulls real shots out of the V2 engine via the event contract (src/sim Recorder) and writes shots.js for the slow-mo replay.
// node proto/replay/gen.js
const path = require('path'), fs = require('fs');
const S = require('../../tests/lib/src.js')('tests/lib/contract-entry.ts');
const { Recorder, C, K } = S;
const out = [];
for (let i = 0; i < 400; i++) {
  const teams = C.deal(700 + i), G = { teams, off: i % 2, score: [i % 9, i % 6], hist: [], hot: {}, calls: [[], []], pos: i % 14, total: 14, lvl: i % 3 }, rand = C.rng(i + 3);
  const ai = C.aiOff(G, G.off, i % 3, rand, []), call = C.aiDef(G, 1 - G.off, i % 3, rand);
  const seed = 4000 + i, rec = new Recorder(seed); let roster = null;
  const watch = (sim) => { if (!roster) roster = sim.P.map((p) => ({ name: p.name, team: p.team, hgt: p.r.hgt, wt: p.wt || p.r.wt || 0, pos: p.pos || '', num: p.num })); rec.watch(sim); };
  C.run(JSON.parse(JSON.stringify(G)), C.offPlan(ai.play, G, false, ai.fb), C.defPlan(call, G.teams[1 - G.off]), seed, { watch });
  const r = rec.finish();
  r.flights.filter((f) => f.kind === 'shot').forEach((f) => {
    const s = f.shot, a = f.t0 - 1.4, b = f.t1 + 1.6, T = r.tracks.t, ks = [];
    for (let k = 0; k < T.length; k++) if (T[k] >= a && T[k] <= b) ks.push(k);
    const who = [f.from]; if (s.contestBy >= 0) who.push(s.contestBy); if (s.blockedBy >= 0 && !who.includes(s.blockedBy)) who.push(s.blockedBy);
    const track = {}; who.forEach((p) => { track[p] = ks.map((k) => { const q = K.playerAt(r, k, p); return [T[k], q.x, q.y, q.facing, q.action, q.phase, q.vx, q.vy]; }); });
    out.push({ seed, off: r.off, flight: f, shooter: f.from, contest: s.contestBy, blocker: s.blockedBy, players: Object.fromEntries(who.map((p) => [p, roster[p]])), track,
      events: r.events.filter((e) => e.t >= a && e.t <= b && (e.flight === f.id || e.k === 'rebound' || e.k === 'contest' || e.k === 'block')) });
  });
}
const tally = {}; out.forEach((o) => { const k = o.flight.shot.type + ' ' + o.flight.shot.result + (o.contest >= 0 ? ' contested' : ' open'); tally[k] = (tally[k] || 0) + 1; });
console.log(out.length, 'shots'); console.log(tally);
console.log(JSON.stringify(out[0]).slice(0, 1500));
fs.writeFileSync(path.join(__dirname, 'all-shots.json'), JSON.stringify(out));
