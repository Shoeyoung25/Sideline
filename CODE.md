# Code: where things live (V2 foundation, Dec 3 2026)

The source is TypeScript in `src/`, split into small modules so several pieces of work can go on at once without
colliding. `npm run build` turns it into the plain script files the site serves from the repo root (`data.js`,
`engine.js`, `coach.js`, `board.js`, `learn.js`, `store.js`, `native.js`, `app.js`, plus `sim-worker.js`).
Cloudflare Pages (the one link) and GitHub Pages (which only forwards there) serve the repo as it is, with no build step of their own, so **the built files are
committed**: edit `src/`, run `npm run build`, commit both. Never edit the root `.js` files by hand (each one says so on its
first line); CI fails when they do not match `src/`.

```
npm ci              # once: TypeScript and Vite
npm run build       # src/ -> the root .js files
npm run check       # type check
npm test            # the quick gates (see tests/run.mjs); npm test -- --all adds the slow engine tests
npm run dev         # Vite dev server (for V2 screens as they arrive)
```

## Packages (`src/<name>/index.ts`, imported as `@sl/<name>`)

| Package | Was | What |
|---|---|---|
| `data` | `data.js` | `players.ts` the player pool and ratings, `badges.ts`, `card.ts` the player card, playbook and looks |
| `engine` | `engine.js` | One possession on a court. `core.ts` geometry, formations and the `E` object; `sim.ts` the `Sim`, badges, the start of a possession; then `shooting`, `passing`, `driving`, `offense`, `reading`, `reads`, `defense`, `movement`, `freethrows`, `calls`, `frame`; `tuning.ts` every calibrated number by topic (what it means, its units); `api.ts` fills in `E` from it |
| `coach` | `coach.js` | `playbook`, `defense` (calls into plans), `run` (running a possession, memory, play fingerprints), `computer` (the computer coach), `auction`, `teams` |
| `board` | `board.js` | `court`, `strokes`, `diagrams`, `player` (the recording player), `editor` (the drawing tool) |
| `learn` | `learn.js` | The lessons |
| `store` | `store.js` | Everything kept on the phone |
| `native` | `native.js` | The iPhone app's native touches |
| `app` | `app.js` | Screens and flow: `base`, `sound`, `frame`, `cards`, `home`, `lessons`, `cpu`, `games`, `auction`, `offense`, `draw`, `defense`, `watch`, `friend`, `gamelist`, `start`, `native`. `state.ts` holds what several screens change (`S.G`, `S.V`, `S.net`...). `index.ts` loads them all, then boots |
| `contract` | new | The engine event contract for the V2 court and replays: per-tick bodies (position, speed, facing, action), ball flights with true arcs, timed events. Agreed with the court art work |
| `sim` | new | Runs a possession on the page or in the sim worker (`worker.ts` -> `sim-worker.js`), and records it in the contract (`record.ts`). `SimClient` falls back to the page when there is no worker |
| `telemetry` | new | The private event log and crash catcher. Nothing leaves the phone (see the file's top note) |
| `court` | V2 | The V2 court (Studio Ink, PixiJS v8), behind Try V2. `motion` turns a contract Recording into 60 Hz bodies and the ball (shot timing, squaring up, jumps, gait phase, rim and net), `camera` frames the half court (closer on a shot, never losing a player; still under Reduce Motion), `rig` builds about fifteen joints, `body` draws the illustrated body, `floor` the floor, stands and hoop, `player` plays a possession with the same callbacks as `Board.player`, `look` the palette. Built alone to `court.js` (global `SLCourt`, with only the parts of Pixi it draws with, `src/court/pixi-parts.mjs`; about 150 KB gzipped), fetched only when V2 is on (`src/app/court2.ts`). The slow-mo replay plugs in as `replayHook` |
| `classic` | new | The entries that build each root script with the same global as before (`BB`, `BBEngine`, `Coach`, `Board`, `SLStore`, `SLCourt`) |

The ported V1 modules start with `// @ts-nocheck` and get types as they are touched; new code is strictly typed.
`tests/modorder.mjs` checks what `@ts-nocheck` would hide: every name is defined or imported, and no module reads a value
or calls into another part of its package while loading before that part has loaded (only `index.ts` boots).

## V2 is the game (Dec 3 2026)

V2 (its screens, formats, the Studio Ink court and the V2 engine) is the game for everyone; the "Try V2" and V2 engine
toggles are gone. `isV2()` in `src/app/v2.ts` is always true for players; `?v2=0` shows the Classic V1 screens for one page load
(a test baseline only, never kept). `src/engine/real.ts` (engine) and `src/coach/v2.ts` (coach) hold the engine upgrades:
shooting motion and true arcs, transition, shot diet, rebounds by distance, fouls by zone, Ice and At the level, named actions.
The app turns them on at boot (`src/app/engine2.ts`); `?engine=1` starts games on the V1 engine for one page load (tests only).
A game keeps its engine in `G.rv`. Node tests that load `coach.js` directly still start with the engine off, so `tests/classic.js`
keeps checking V1 against `classic/v1/`. Details: `docs/ENGINE_V2.md`.

The first launch of this version clears saved games, finished games, drawn plays and friend games on the phone once
(store.ts, step `v1to2`); lessons done, sound, Fast and the coach name stay.

## V2 format: Possessions + live 4th quarter

Behind the switch, a new game against the computer can be Possessions (5, 7, 10, as V1) or Possessions + 4th quarter (5+2, 7+3).
- Rules, no DOM: `src/coach/quarter.ts` (on `C.v2`: `q4Start`, `q4Run`, `q4Timeout`, `q4Apply`, `q4AiPlan`, `q4AiTimeout`, grades,
  the reveal's verdict). A 4th quarter trip is an ordinary engine possession run with a game clock: the shot clock is capped by
  it, a team behind by 1 to 6 with the shot clock off fouls at once, the buzzer ends a trip unless a shot is in the air.
  `C.v2.ADVANCE` (game seconds to bring the ball up, on top of the engine's walk-up) is tuned so 2 minutes is about 4 to 5
  trips each and 3 minutes about 6 to 7 (`tests/quarter.js`).
- A timeout replays the same trip from its seed up to the frame where it was called, so the cut is exactly what was seen;
  the possession then restarts from that spot with a new call and the clocks where they stopped.
- Screens: `src/app/quarter.ts` (game plan, live quarter, reveal, call grade, the final screen's splits, shot charts, film
  session and rewatch). Hooks `S.q4hook` let the normal offense and defense screens serve the timeout play and the plan's defense.
- Everything V2 adds to the coach lives under `C.v2`, so the classic fingerprint still sees V1's coach unchanged.
- Friend games offer the same formats (`lengthPick` in `src/app/cpu.ts` is shared). The live 4th with a friend is in
  `src/app/q4friend.ts` (its top note has the whole design): game plans are sealed like calls (turn keys `p900`, `p901`...
  for the plan and each timeout's changes), both coaches tap Ready to tip off together (or one starts without the other),
  and each trip is played on the phone of the coach with the ball and put in the shared record (`d.live`) for the other
  phone to watch, because two browsers may not give the engine the same last bits. That coach can call a timeout on it;
  both get the plan screen, sealed again, 45 seconds. A coach who drops out is covered by the other phone (their plan
  plays on, no timeouts) and joins again live when they come back. Test: `tests/q4friend-e2e.js` (two phones, emulators).

## Rules that keep play identical

- `classic/v1/` is the V1 engine exactly as it was. `tests/classic.js` plays 400 seeded possessions through it and through the
  current build and fails on any difference. V2 engine upgrades go behind a switch that is off by default; with it off the
  game must still match Classic.
- `tests/feel.js` and `tests/determinism.js` as before. Recording the contract never draws a random number or changes
  the sim (`tests/contract.js`), and the worker plays exactly like the page (`tests/worker.js`).

## Tests

Node tests run as before (`node tests/feel.js`). Browser tests no longer need a web server: run them with the shared helper,
`node -r ./tests/serve.js tests/browser.js`, which serves the repo inside Playwright.

## The V2 court

With Try V2 on, `playOut` records each possession in the contract and keeps the Recording on the replay object without ever saving it
(it is not enumerable). The watch screen then plays it on the V2 court; with no Recording (an older saved game) or no WebGL it plays the V1 board.
A friend game's trips reach the other phone without a Recording, so that phone plays the same trip again with a recorder
(`src/app/friendrec.ts`: coached trips keep the game before the trip in `rep.re`; live 4th trips use the record's game) and uses
the Recording only when its frames match the record exactly. `node -r ./tests/serve.js tests/court.js` checks it: V1 untouched, a full V2 game, real
possessions on all 9 sizes, Reduce Motion and the frame budget. `tests/court/index.html?s=three&t=5.8` previews one moment (run
`node tests/court/gen.js` first for the samples).

How the bodies move (src/court/motion.ts, rig.ts): the feet are placed step by step when a possession loads (a planted foot
stays put until the body has moved or turned far enough, then swings to where the body will be when it lands, one foot at a
time), and every pose blends out of whatever was showing over 0.16 s (a chain, so a quick run of actions never snaps). The
ball is drawn by `Motion.ballDrawn`: a flight's arc bends toward the passer's and catcher's hands over the whole flight, a
handoff or a pick-up slides from hand to hand, after the play ends the ball stays with whoever had it (the recorder parks it
at the hoop), and arcs are drawn under at most 70 ft/s² so a quick lob or flip never drops at 80 ft/s. The camera is a
critically damped spring that also follows the aim's own speed (so a framing that slides steadily is not trailed), and it
frames the ball, the rim near the play and all ten with room for the ring and name under each; a short screen (a phone held
sideways) pulls back to 88% before it lets a far runner go, never the ball or the rim. `node tests/courtmotion.js [possessions]` steps real possessions at 60 fps through all of it and
fails on pops, sliding feet, running backwards, the ball out of the hands, camera jerks or wobbles, and players or the ball
off screen. It also reports passes that go through a defender's torso (V2 routes passes past bodies, docs/ENGINE_V2.md): that is where the engine puts the defender, not the
drawing.

## Known follow-ups

- `research/pool2/build.py` still writes a whole `data.js`. The player table now lives in `src/data/players.ts` (the `RAW`
  lines); point the script there before the next roster refresh.
- The V1 screens still run each possession on the page (it takes about 7 ms). V2 screens use `SimClient`, which runs it in
  the worker.
