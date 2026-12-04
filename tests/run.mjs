// The test gates in one command.   npm test              quick gates (about 2 minutes)
//                                  npm test -- --all      also the slow engine sweeps and every browser test (about 15 minutes)
// Browser tests are served by tests/serve.js (no web server needed).
import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..'), all = process.argv.includes('--all');
const node = (f, ...a) => [process.execPath, [f, ...a]], web = (f) => [process.execPath, ['-r', './tests/serve.js', f, join(root, '.shots', f.replace(/\W/g, '_'))]];
const QUICK = [
  ['built files match src/', [process.execPath, ['scripts/build.mjs', '--check']]],
  ['types', [process.execPath, ['node_modules/typescript/bin/tsc', '--noEmit', '-p', '.']]],
  ['modules', node('tests/modorder.mjs')],
  ['determinism', node('tests/determinism.js')],
  ['classic V1 side by side', node('tests/classic.js')],
  ['event contract', node('tests/contract.js')],
  ['V2 court from frames', node('tests/fromframes.js')],
  ['feel', node('tests/feel.js')],
  ['store', node('tests/store.js')],
  ['handoff', node('tests/handoff.js')],
  ['online: sealed calls, records', node('tests/online.js')],
  ['sim worker', node('tests/worker.js')],
  ['slow-mo replay', node('tests/replay.js', '120')],
  ['V2 court motion', node('tests/courtmotion.js', '80')],
  ['live 4th quarter', node('tests/quarter.js', '60')],
  ['V2 fingerprint', node('tests/v2print.js')],
  ['browser: games', web('tests/browser.js')],
  ['browser: beta bugs', web('tests/beta.js')],
  ['browser: fuzz', web('tests/fuzz.js')],
  ['browser: one link, updates reach every phone', node('tests/onelink.js')]
];
const SLOW = [
  ['balance', node('tests/balance.js')], ['V2 equivalence', node('tests/equiv.js')], ['V2 engine', node('tests/engine2.js')], ['V2 open floor', node('tests/transition.js')], ['V2 cutters', node('tests/cutters.js')], ['V2 pull-ups', node('tests/pullups.js')], ['V2 value of waiting', node('tests/wait.js')], ['late game', node('tests/lategame.js')], ['realism', node('tests/realism.js')],
  ['memory', node('tests/memory.js')], ['pointers', node('tests/pointers.js')], ['shot call', node('tests/shotcall.js')],
  ['reads', node('tests/reads.js')], ['open man', node('tests/openman.js')], ['openness', node('tests/openness.js')],
  ['browser: saved games', web('tests/games.js')], ['browser: lessons', web('tests/learn.js')], ['browser: motion', web('tests/motion.js')],
  ['browser: native', web('tests/native.js')], ['browser: defense court', web('tests/defcourt.js')], ['browser: editor', web('tests/editor.js')],
  ['browser: visual', web('tests/visual.js')], ['browser: V2 court', web('tests/court.js')], ['browser: V2 court labels', web('tests/courtlabels.js')], ['browser: accessibility', web('tests/a11y.js')], ['browser: 4th quarter', web('tests/q4browser.js')], ['slow-mo replay, 400 possessions', node('tests/replay.js', '400')], ['V2 court motion, 320 possessions', node('tests/courtmotion.js', '320')], ['browser: V2 engine', web('tests/engine2web.js')],
  ['edge cases (gates: 11, 11b)', node('tests/scenarios.js')], ['engine properties (gate: 4)', node('tests/props.js')], ['oddity scan (report only)', node('tests/oddities.js')]
];
let failed = [];
for (const [name, [cmd, args]] of all ? QUICK.concat(SLOW) : QUICK) {
  const t0 = Date.now(), r = spawnSync(cmd, args, { cwd: root, encoding: 'utf8', maxBuffer: 64 << 20 });
  const ok = r.status === 0, last = ((r.stdout || '') + (r.stderr || '')).trim().split('\n').pop() || '';
  console.log((ok ? 'ok   ' : 'FAIL ') + name.padEnd(26) + String(Math.round((Date.now() - t0) / 1000)).padStart(4) + ' s  ' + last.slice(0, 110));
  if (!ok) { failed.push(name); console.log(((r.stdout || '') + (r.stderr || '')).trim().split('\n').slice(-25).map((l) => '     ' + l).join('\n')); }
}
console.log(failed.length ? '\n' + failed.length + ' failed: ' + failed.join(', ') : '\nAll ' + (all ? QUICK.length + SLOW.length : QUICK.length) + ' gates pass.');
process.exitCode = failed.length ? 1 : 0;
