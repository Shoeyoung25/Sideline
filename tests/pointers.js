// The defensive coach's pointers and the defense's memory of an action.
// Pointers (watch for a screen / fight for a spot / jump a pass) are guidance: smart defenders act on them, poor ones often do not.
// Pointing at the right spots must take real points off a play; pointing at the wrong ones must cost a little.
// Memory: a smart defense that has seen an action (the same play, or the same play with one cut changed) reads it and it scores less.
// node tests/pointers.js [possessions per case]   (expected points per trip, so the make-or-miss luck is out of it)
const path = require('path'), root = path.join(__dirname, '..');
const BB = require(path.join(root, 'data.js')), E = require(path.join(root, 'engine.js')), C = require(path.join(root, 'coach.js')); require(path.join(root, 'board.js'));
const B = global.Board || (global.window && window.Board), N = +process.argv[2] || 1200;
const byIQ = BB.players.slice().sort((a, b) => C.P(b.id).r.diq - C.P(a.id).r.diq).map(p => p.id), smartD = byIQ.slice(0, 5), poorD = byIQ.slice(-5);
const PL = C.PLAYS.map(p => B.compile(p));
function keysOf(play, kinds) { return C.sig(play).keys.map((k, i) => ({ k: kinds ? kinds[i] || k[0] : k[0], x: k[1], y: k[2] })); }
// o: { def, spots(play) -> [], seen(play) -> { n, k, f } }
function xpOf(sim) { const ls = sim.ftShot || sim.lastShot; if (!ls) return 0; return ls.foul ? (ls.and1 ? ls.pts + ls.xpf : ls.xpf) : ls.pm * (ls.type === 'three' ? 3 : 2); } // what the final look was worth: the call, not the luck
function run(o) {
  let pts = 0, stl = 0, notes = 0, knows = 0; const L = o.plays || PL;
  for (let i = 0; i < N; i++) {
    const teams = C.deal(700 + i), off = teams[0], def = o.def || teams[1], play = L[i % L.length];
    const sim = new E.Sim([off.map(C.P), def.map(C.P)], 5000 + i); sim.begin(0);
    const po = C.offPlan(play, null, true, { style: 'motion' }), pd = C.defPlan({ sch: 'man', cover: 'drop', pts: o.spots ? o.spots(play, i) : [] }, def);
    if (o.seen) pd.seen = o.seen(play);
    sim.startPossession(0, po, pd); let g = 0; while (!sim.done && g++ < 5000) sim.step(1 / 30);
    pts += xpOf(sim); if (sim.done && sim.done.label === 'Steal') stl++;
    sim.events.forEach(e => { if (/coach pointed|was told to|was sitting on that pass|jumps the pass/.test(e.txt)) notes++; if (/has seen this one/.test(e.txt)) knows++; });
  }
  return { ppp: pts / N, stl: stl / N, notes: notes / N, knows: knows / N };
}
const f = x => x.toFixed(3), out = (k, r) => console.log(k.padEnd(40) + ' xpts ' + f(r.ppp) + '  steals ' + f(r.stl) + '  pointer notes ' + f(r.notes) + '  reads ' + f(r.knows));
let bad = 0; const check = (ok, msg) => { if (!ok) { bad++; console.log('OUT: ' + msg); } };
const right = p => keysOf(p), wrong = p => keysOf(p).map(z => ({ k: z.k, x: -z.x, y: Math.min(40, z.y + 10) })); // the same pointers in the wrong places
const steal = p => keysOf(p, ['screen', 'steal']), SET = ['pin', 'flare', 'post', 'dho'].map(id => PL.find(p => p.id === id)); // plays whose shot comes from a spot a coach can point to
const sN = run({ def: smartD, plays: SET }), sR = run({ def: smartD, plays: SET, spots: right }), sW = run({ def: smartD, plays: SET, spots: wrong }), sS = run({ def: smartD, plays: SET, spots: steal });
const pN = run({ def: poorD, plays: SET }), pR = run({ def: poorD, plays: SET, spots: right });
out('smart D, no pointers', sN); out('smart D, pointers on the play', sR); out('smart D, steal pointer on the play', sS); out('smart D, pointers in the wrong spots', sW);
out('poor D, no pointers', pN); out('poor D, pointers on the play', pR);
check(sN.ppp - sR.ppp >= 0.05, 'pointing at the right spots should take at least 0.05 expected points a trip off the play');
check(sW.ppp >= sN.ppp, 'pointing at the wrong spots should cost something (every pointer pulls a man toward it)');
check(sS.ppp < sN.ppp - 0.01 && sS.stl >= sN.stl, 'a steal pointer on the catch should take points off (passes thrown there get picked, or are not thrown)');
check((sN.ppp - sR.ppp) > (pN.ppp - pR.ppp) + 0.02, 'smart defenders should get more out of pointers than poor ones');
check(sR.notes > 0.3, 'pointers that work should be visible in the play by play');
// memory: the same action seen twice. Smart readers act as if pointed at its screen and catch spot
const seen2 = p => ({ n: 2, k: 0, f: 1.8, keys: C.sig(p).keys }), fresh = () => ({ n: 0, k: 0, f: 0 });
const sF = run({ def: smartD, seen: fresh }), s2 = run({ def: smartD, seen: seen2 }), p2 = run({ def: poorD, seen: seen2 }), pF = run({ def: poorD, seen: fresh });
out('smart D, fresh action', sF); out('smart D, seen it twice', s2); out('poor D, fresh action', pF); out('poor D, seen it twice', p2);
check(sF.ppp - s2.ppp >= 0.015, 'a smart defense that has seen the action twice should take expected points off it');
check((sF.ppp - s2.ppp) > (pF.ppp - p2.ppp), 'a smart defense should get more out of having seen it than a poor one');
check(s2.knows > 0.35, 'a smart defense should visibly read an action it has seen twice');
// fingerprints: one cut changed still looks like the play; different plays do not
const one = JSON.parse(JSON.stringify(C.PLAYS[0])); one.id = 'copy'; const bt = one.beats.find(b => b.some(a => a.k === 'mv')), mv = bt.find(a => a.k === 'mv'); mv.x += 6; mv.y += 4;
const L1 = C.likeness({ sig: C.sigText(C.sig(PL[0])) }, B.compile(one)), L0 = C.likeness({ sig: C.sigText(C.sig(PL[0])) }, PL[4]);
console.log('likeness: one cut changed ' + L1 + ', a different play ' + L0);
check(L1 >= 0.6, 'the same play with one cut changed should read as the same action'); check(L0 < 0.4, 'a different play should not');
console.log(bad ? bad + ' check(s) failed.' : 'All pointer and memory checks pass.'); process.exit(bad ? 1 : 0);
