// Picks a spread of real engine shots for the review page and writes shots.js.
const fs = require('fs'), path = require('path');
const all = require('./all-shots.json');
const want = [
  ['three', 'swish', true], ['three', 'front-rim', true], ['dunk', 'rim-in', true], ['rim', 'blocked', true], ['rim', 'rim-in', true],
  ['three', 'rim-in', false], ['mid', 'swish', true], ['three', 'airball', true], ['three', 'back-rim', true], ['three', 'side-rim', true], ['rim', 'back-rim', true],
];
const out = [];
for (const [type, res, cont] of want) {
  const s = all.find((x) => !out.includes(x) && (type === 'dunk' ? x.flight.shot.label === 'dunk' : x.flight.shot.type === type && x.flight.shot.label !== 'dunk') && x.flight.shot.result === res && (x.contest >= 0) === cont);
  if (!s) { console.log('none for', type, res, cont); continue; }
  out.push(s);
}
const conv = (s) => {
  const who = (i) => i < 0 ? null : { name: s.players[i].name, hgt: s.players[i].hgt, team: s.players[i].team, num: (i % 5) + 1 };
  const c = s.contest >= 0 ? s.contest : s.blocker;
  return { flight: s.flight, seed: s.seed, shooter: who(s.shooter), contest: who(c), tracks: { shooter: s.track[s.shooter], contest: c >= 0 ? s.track[c] : null } };
};
fs.writeFileSync(path.join(__dirname, 'shots.js'), 'window.SHOTS = ' + JSON.stringify(out.map(conv)) + ';\n');
out.forEach((s) => console.log(s.seed, s.flight.shot.label, s.flight.shot.type, s.flight.shot.result, s.players[s.shooter].name, s.contest >= 0 ? s.players[s.contest].name : '-', s.flight.shot.openFt));
