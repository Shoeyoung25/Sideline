// The engine event contract (src/contract): recording a possession must not change it, and the recording must be sound.
// 1. Recorded and unrecorded runs of the same seed give the same frames, play by play and result (recording is read-only).
// 2. The same seed gives the same recording (renderers and replays can rebuild it from the seed).
// 3. Every recording is well formed: samples at TRACK_HZ, known actions, facings in 0..360, flights in time order with
//    sane arcs, shots with results that agree with make or miss, catches that end passes, events in time order.
// Prints what the art side gets: actions, flight kinds, events. node tests/contract.js [possessions]
const S = require('./lib/src.js')('tests/lib/contract-entry.ts');
const { runPossession, C, K } = S;
const N = +process.argv[2] || 160;
let bad = 0; const fail = (m) => { bad++; if (bad <= 25) console.log('FAIL ' + m); };
const acts = {}, kinds = {}, evs = {}, results = {}; let samples = 0, dur = 0, flights = 0;

// rv 1: the same checks with the V2 engine (src/engine/physics/flight.ts), whose shots carry their own arc, rim result and gather
const res2 = {}; let v2shots = 0;
for (const rv of [0, 1]) for (let i = 0; i < (rv ? Math.ceil(N / 2) : N); i++) {
  const teams = C.deal(700 + i), G = { rv, teams, off: i % 2, score: [i % 9, i % 6], hist: [], hot: {}, calls: [[], []], pos: i % 14, total: 14, lvl: i % 3 }, rand = C.rng(i + 3);
  const ai = C.aiOff(G, G.off, i % 3, rand, []), call = C.aiDef(G, 1 - G.off, i % 3, rand); if (i % 11 === 0) call.late = 'foul';
  const mk = () => ({ G: JSON.parse(JSON.stringify(G)), po: C.offPlan(ai.play, G, false, ai.fb), pd: C.defPlan(call, G.teams[1 - G.off]), seed: 4000 + i });
  const a = runPossession(Object.assign(mk(), { record: false })), b = runPossession(Object.assign(mk(), { record: true })), c = runPossession(Object.assign(mk(), { record: true }));
  if (a.res.frames.join('|') !== b.res.frames.join('|') || JSON.stringify(a.res.log) !== JSON.stringify(b.res.log)) fail('seed ' + (4000 + i) + ': recording changed the possession');
  const strip = (r) => { const o = Object.assign({}, r); delete o.frames; delete o.log; return JSON.stringify(o); };
  if (strip(a.res) !== strip(b.res)) fail('seed ' + (4000 + i) + ': recording changed the result');
  if (JSON.stringify(b.rec) !== JSON.stringify(c.rec)) fail('seed ' + (4000 + i) + ': same seed, different recording');
  const r = b.rec, T = r.tracks.t, n = T.length;
  if (r.v !== K.CONTRACT_VERSION) fail('version');
  if (r.tracks.p.length !== n * 10 * K.PLAYER_FIELDS || r.tracks.b.length !== n * K.BALL_FIELDS) fail('seed ' + r.seed + ': track sizes');
  for (let k = 1; k < n; k++) if (Math.abs(T[k] - T[k - 1] - 1 / K.TRACK_HZ) > 1e-3) { fail('seed ' + r.seed + ': sample spacing ' + (T[k] - T[k - 1])); break; }
  if (!rv) { samples += n; dur += r.dur; }
  for (let k = 0; k < n; k++) for (let p = 0; p < 10; p++) {
    const s = K.playerAt(r, k, p);
    if (!s.action) { fail('seed ' + r.seed + ': unknown action'); break; }
    if (!(s.facing >= 0 && s.facing < 360)) { fail('seed ' + r.seed + ': facing ' + s.facing); break; }
    if (s.x < 0 || s.x > 50 || s.y < 0 || s.y > 94) { fail('seed ' + r.seed + ': off the court'); break; }
    if (!rv) acts[s.action] = (acts[s.action] || 0) + 1;
  }
  const MOV = new Set(['idle', 'stance', 'jog', 'run', 'sprint', 'slide', 'backpedal', 'cut', 'dribble', 'drive']);
  for (let p = 0; p < 10; p++) { let cur = null, since = 0, flick = 0; // no flicker: a moving state holds at least MIN_HOLD before another one
    for (let k = 0; k < n; k++) { const a = K.playerAt(r, k, p).action; if (a === cur) continue; if (cur && MOV.has(a) && MOV.has(cur) && T[k] - since < K.MIN_HOLD - 1e-6) flick++; cur = a; since = T[k]; }
    if (flick) fail('seed ' + r.seed + ': player ' + p + ' flickers between moving states ' + flick + ' times'); }
  let lastT = -1;
  r.events.forEach((e) => { if (e.t < lastT - 1e-9) fail('seed ' + r.seed + ': events out of order'); lastT = e.t; if (!rv) evs[e.k] = (evs[e.k] || 0) + 1; });
  r.flights.forEach((f) => {
    if (!rv) { flights++; kinds[f.kind] = (kinds[f.kind] || 0) + 1; }
    if (!(f.t1 >= f.t0)) fail('seed ' + r.seed + ': flight ends before it starts');
    if (f.kind === 'shot') {
      const R = rv ? res2 : results; R[f.shot.result] = (R[f.shot.result] || 0) + 1;
      if (rv) { v2shots++;
        if (f.derived !== false || !(f.shot.gather <= f.shot.release) || f.shot.release - f.shot.gather > 1.2) fail('seed ' + r.seed + ': V2 shot not engine-made (derived ' + f.derived + ', gather ' + f.shot.gather + ')');
        const k0 = Math.round((f.shot.gather + 0.05) * K.TRACK_HZ), k1 = Math.round(f.t0 * K.TRACK_HZ) - 1;
        if (f.shot.release - f.shot.gather > 0.2 && k1 > k0 && k1 < n && K.playerAt(r, k1, f.from).action !== 'shoot') fail('seed ' + r.seed + ': V2 shooter not in his shooting motion before release');
      }
      const inIt = f.shot.result === 'swish' || f.shot.result === 'rim-in';
      if (inIt !== f.shot.make) fail('seed ' + r.seed + ': shot result ' + f.shot.result + ' but make=' + f.shot.make);
      if (!(f.apex > 8)) fail('seed ' + r.seed + ': shot apex ' + f.apex);
      if (!(f.shot.quality > 0 && f.shot.quality < 1)) fail('seed ' + r.seed + ': shot quality ' + f.shot.quality);
      if (f.shot.release !== f.t0 || !(f.shot.entry >= (rv ? 34 : 40) && f.shot.entry <= 85) || !(f.z0 > 5 && f.z0 < 11) || f.z1 !== 10) fail('seed ' + r.seed + ': shot release, entry or heights');
      if (f.shot.type === 'three' && !(f.apex > 13 && f.apex < 18)) fail('seed ' + r.seed + ': three apex ' + f.apex + ' ft');
      const mid = K.flightAt(f, (f.t0 + f.t1) / 2); if (!(mid.z > 9)) fail('seed ' + r.seed + ': arc midpoint ' + mid.z);
    }
    if (['chest', 'bounce', 'lob', 'skip'].includes(f.kind)) {
      if (f.from < 0 || f.to < 0) fail('seed ' + r.seed + ': pass without passer or receiver');
      const caught = r.events.some((e) => e.k === 'catch' && e.flight === f.id);
      const stolen = r.events.some((e) => (e.k === 'steal' || e.k === 'turnover' || e.k === 'foul' || e.k === 'end') && e.t >= f.t0 && e.t <= f.t1 + 0.05), tipped = r.flights.some((g) => g.id > f.id && Math.abs(g.t0 - f.t1) < 0.02); // a tipped pass goes on as a new flight
      if (!caught && !stolen && !tipped && f.t1 < r.dur - 0.1) fail('seed ' + r.seed + ': pass ' + f.id + ' never caught');
    }
  });
  if (!r.events.some((e) => e.k === 'end')) fail('seed ' + r.seed + ': no end event');
}
const pct = (o) => { const s = Object.values(o).reduce((a, b) => a + b, 0); return Object.entries(o).sort((a, b) => b[1] - a[1]).map(([k, v]) => k + ' ' + (100 * v / s).toFixed(1) + '%').join(', '); };
console.log(N + ' possessions, ' + (dur / N).toFixed(1) + ' s each, ' + samples + ' samples, ' + flights + ' flights');
console.log('actions: ' + pct(acts));
console.log('flights: ' + pct(kinds));
console.log('shot results: ' + pct(results));
console.log('V2 engine (' + Math.ceil(N / 2) + ' possessions, ' + v2shots + ' shots, engine-made): ' + pct(res2));
console.log('events: ' + Object.entries(evs).map(([k, v]) => k + ' ' + v).join(', '));
console.log(bad ? '\n' + bad + ' contract check(s) failed.' : '\nThe event contract holds: recording is read-only, repeatable and well formed.');
process.exitCode = bad ? 1 : 0;
