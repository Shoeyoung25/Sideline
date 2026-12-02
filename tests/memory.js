// Memory and the coach's leash. A defense that has seen a play reads it (smart defenders more often, and not always right), and
// "freedom" helps a smart defense and hurts a poor one. On offense, "stick to it" runs the play and "freedom" reads off it.
// node tests/memory.js [possessions per case]
const path = require('path'), root = path.join(__dirname, '..');
const BB = require(path.join(root, 'data.js')), E = require(path.join(root, 'engine.js')), C = require(path.join(root, 'coach.js')); require(path.join(root, 'board.js'));
const B = global.Board || (global.window && window.Board), N = +process.argv[2] || 1500;
const byIQ = BB.players.slice().sort((a, b) => C.P(b.id).r.diq - C.P(a.id).r.diq).map(p => p.id);
const smartD = byIQ.slice(0, 5), poorD = byIQ.slice(-5);
function run(o) { // o: { def: ids, seen: n, dfree, ofree }
  let pts = 0, ev = { right: 0, wrong: 0 }, aud = 0;
  for (let i = 0; i < N; i++) {
    const teams = C.deal(900 + i), off = teams[0], def = o.def || teams[1];
    const sim = new E.Sim([off.map(C.P), def.map(C.P)], 3000 + i); sim.begin(0);
    const play = C.remap(B.compile(C.PLAYS[i % C.PLAYS.length]), [0, 1, 2, 3, 4]);
    const po = C.offPlan(play, null, true, { style: 'motion', free: o.ofree }), pd = C.defPlan({ sch: 'man', cover: 'drop', free: o.dfree }, def);
    pd.seen = { n: o.seen || 0, k: 0 };
    sim.startPossession(0, po, pd); let g = 0; while (!sim.done && g++ < 5000) sim.step(1 / 30);
    pts += sim.score[0]; sim.events.forEach(e => { if (/has seen this one/.test(e.txt)) ev.right++; else if (/guesses wrong/.test(e.txt)) ev.wrong++; else if (/ reads it: | spots | finds | gets out of the double| swings it to | passes up a good look/.test(e.txt)) aud++; /* swings and extra passes (Dec 2) are reads off the play too */ });
  }
  return { ppp: pts / N, right: ev.right / N, wrong: ev.wrong / N, aud: aud / N };
}
const f = x => x.toFixed(3); let bad = 0; const out = (k, r) => console.log(k.padEnd(34) + ' ppp ' + f(r.ppp) + '  reads it ' + f(r.right) + '  guesses wrong ' + f(r.wrong) + '  off-play reads ' + f(r.aud));
const s0 = run({ def: smartD, seen: 0 }), s2 = run({ def: smartD, seen: 2 }), p2 = run({ def: poorD, seen: 2 });
out('smart D, fresh play', s0); out('smart D, seen it twice', s2); out('poor D, seen it twice', p2);
const sSt = run({ def: smartD, dfree: 'stick' }), sFr = run({ def: smartD, dfree: 'free' }), pSt = run({ def: poorD, dfree: 'stick' }), pFr = run({ def: poorD, dfree: 'free' });
out('smart D, stick to scheme', sSt); out('smart D, freedom', sFr); out('poor D, stick to scheme', pSt); out('poor D, freedom', pFr);
const oSt = run({ ofree: 'stick' }), oFr = run({ ofree: 'free' }); out('offense stick to it', oSt); out('offense freedom', oFr);
const rr = r => r.right / Math.max(1e-9, r.right + r.wrong);
if (s2.right <= s0.right + 0.1) { bad++; console.log('OUT: a smart defense should read a play it has seen'); }
if (rr(s2) <= rr(p2) + 0.2) { bad++; console.log('OUT: smart defenders should read it right far more often than poor ones'); }
if (sSt.right + sSt.wrong + pSt.right + pSt.wrong > 0) { bad++; console.log('OUT: sticking to the scheme means no guessing'); }
if (rr(sFr) < 0.6 || rr(pFr) > 0.4) { bad++; console.log('OUT: with freedom a smart defense should mostly read it right and a poor one mostly guess wrong'); }
if (oFr.aud <= oSt.aud * 1.3) { bad++; console.log('OUT: freedom on offense should mean clearly more reads off the play'); }
console.log('(points per possession are shown for reference: a single read moves them by a few hundredths, under the noise of this sample)');
console.log(bad ? bad + ' check(s) failed.' : 'All memory checks pass.'); process.exit(bad ? 1 : 0);
