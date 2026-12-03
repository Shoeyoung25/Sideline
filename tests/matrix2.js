// The V2 engine's table for the computer coach: every play (V1's and the named actions) against every look (V1's nine, ice and
// at the level), points per possession with the switch on. Prints the rows that go in src/coach/v2.ts (TABLE2) and the V1 plays'
// two new columns.   node tests/matrix2.js [games of 6 trips per cell] [play ids]
const T = require('./test.js'), C = require('../coach.js'), E = T.E;
C.v2.engine(true);
const N = +process.argv[2] || 150, L = C.LOOKS, out = {};
const nm = L.map((l) => l.sch === 'zone' ? l.zone : l.sch === 'man' ? l.cover : l.sch);
console.log('play'.padEnd(9) + nm.map((k) => k.padStart(7)).join(''));
const only = process.argv[3] ? process.argv[3].split(',') : null;
for (const p of C.PLAYS) {
  if (only && only.indexOf(p.id) < 0) continue;
  out[p.id] = L.map((k) => +(+T.run({ style: 'motion', plays: [p] }, C.defPlan(Object.assign({ match: [0, 1, 2, 3, 4] }, k)), N).ppp).toFixed(2));
  console.log(p.id.padEnd(9) + out[p.id].map((v) => v.toFixed(2).padStart(7)).join(''));
}
console.log(JSON.stringify(out));
C.v2.engine(false);
