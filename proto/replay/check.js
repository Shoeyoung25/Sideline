// Plans every real shot and prints what the planner had to adjust, plus outcome checks.
const path = require('path'), fs = require('fs');
global.window = global; require('./shots.js'); const all = require('./all-shots.json');
require('./replay.js');
const R = global.Replay;
const conv = (s) => { const who = (i) => i < 0 ? null : { name: s.players[i].name, hgt: s.players[i].hgt, team: s.players[i].team, num: (i % 5) + 1 }; const c = s.contest >= 0 ? s.contest : s.blocker; return { flight: s.flight, seed: s.seed, shooter: who(s.shooter), contest: who(c), tracks: { shooter: s.track[s.shooter], contest: c >= 0 ? s.track[c] : null } }; };
const list = process.argv[2] === 'all' ? all.map(conv) : window.SHOTS;
let bad = 0, t0 = Date.now(); const notes = {};
for (const inp of list) {
  let p; try { p = R.plan(inp); } catch (e) { bad++; console.log('THROW', inp.seed, e.stack.split('\n').slice(0, 3).join(' | ')); continue; }
  p.notes.forEach((n) => { const k = n.replace(/[\d.]+/g, '#'); notes[k] = (notes[k] || 0) + 1; });
  const tl = R.timeline(p);
  if (process.argv[2] !== 'all') console.log(inp.seed, p.kind, p.result, 'D', p.D.toFixed(1), 'J', p.sp.J.toFixed(2), 'T0', p.sp.T0.toFixed(2), 'T1', p.sp.T1.toFixed(2), 'rim', p.sRim.toFixed(2), 'len', tl.len.toFixed(1) + 's', 'contacts', p.contacts.map((c) => c.kind + '@' + c.s.toFixed(2)).join(','), p.df ? 'def ' + p.df.mode + ' J' + p.df.J.toFixed(2) + ' dv' + p.dv.toFixed(1) : '', p.notes.join('; '));
}
console.log('planned', list.length, 'failed', bad, 'ms', Date.now() - t0, notes);
