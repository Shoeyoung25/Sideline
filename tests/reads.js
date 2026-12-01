// Reads: better readers (IQ, vision, playmaking badges) should choose better. For every decision the engine logs the best
// look on the floor minus the one the player took ("regret", in points). node tests/reads.js [possessions]
const path = require('path'), B = require(path.join(__dirname, 'balance.js'));
const N = +process.argv[2] || 4000, a = B.run(N, 31), R = a.reads;
function band(i, lo, hi) { const L = R.filter(r => r[i] >= lo && r[i] < hi); return { n: L.length, regret: L.reduce((s, r) => s + r[2], 0) / Math.max(1, L.length), right: L.filter(r => r[2] < 0.05).length / Math.max(1, L.length) }; }
const rows = [['poor reader', 0, 0.35], ['average', 0.35, 0.7], ['great reader', 0.7, 9]].map(([n, lo, hi]) => [n, band(0, lo, hi)]);
rows.forEach(([n, b]) => console.log(n.padEnd(14) + ' decisions ' + String(b.n).padStart(6) + '   regret ' + b.regret.toFixed(3) + ' pts   right read ' + (b.right * 100).toFixed(1) + '%'));
const bad = !(rows[0][1].regret > rows[1][1].regret && rows[1][1].regret > rows[2][1].regret);
console.log(bad ? 'OUT: better readers should make better decisions' : 'Better readers make better decisions.'); process.exitCode = bad ? 1 : 0;
