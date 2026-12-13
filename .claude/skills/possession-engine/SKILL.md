---
name: possession-engine
description: How Sideline runs one possession in engine.js: shot clock, shot and foul model, free throws, late-game fouling, seeded RNG. Use before changing anything in engine.js that decides points.
---

# Possession engine (engine.js, `window.BBEngine`)

> Since Dec 3 2026 the code is TypeScript in `src/` (CODE.md): `engine.js` is built from `src/engine/*.ts`, `coach.js` from `src/coach/`, `app.js` from `src/app/`, `board.js` from `src/board/`, `data.js` from `src/data/`. Function names are unchanged. Edit `src/`, run `npm run build`, commit both; never edit the root `.js` files.


One `Sim` runs one possession at a time on a full court (world feet: x 0..50, y 0..94). Plays use half-court feet (`h2w`, `w2h`; hoop at (0, 5.25)).

## Flow of a possession
1. `startPossession(off, po, pd)`: sideline inbound, setup spots, defense assignments. The shot clock is 24 s; the half court starts with `E.CLOCK - E.WALK` on it (about 19, 20.5 on a quick pace, 18 patient) because the ball already came up the floor.
2. `step(dt)` each tick: `updBall`, then `updOffense` (plays as beats, then reads in `decide`), then `updDefense`, then `move`.
3. It ends in `finish(type)`: `make`, `ft`, `dreb`, `to`.

## Rules that are modeled
- **Shot clock.** 24 s, about 19 left when the half court starts. An offensive rebound resets it to 14 (NBA rule), or 2.4 s after an intentional free throw miss late. Patience windows: early above 12.5, then 8.5, 5.5; at 3.6 s the offense is forced to shoot.
- **Whistles on the offense** (`this.whistle`, `offFoul`, Dec 2): charges (a help defender who walls off a drive outside the restricted area, `E.CHARGE`), moving screens on ball screens (`E.MOVSCR`), travels on drives and post-ups (`E.TRAVEL`). A failed pass is sometimes only tipped and tracked down (`E.TIP`); strips on drives are `E.STRIP`. `tests/realism.js` checks the mix.
- **Family memory** (`d.fam`, `famQ`): `C.memory` passes how much of the night has been this kind of action (`seen.fk`, `seen.fam`). Smart defenders get over screens, rotate and tag sooner, jump cuts, wall drives and front posts a little earlier. A defense leaning for screens is a touch late on a cut.
- **Shooting fouls** (`shotInfo` gives `pf`). Common at the rim, rarer on floaters and jump shots. The result is two shots, three on a three, or an and-one (`E.AND1`).
- **Last-trip free throws** (`sim.lastOwn`, set by `C.run` for each team's last possession): a shooting foul while still 2+ behind goes to `startFT` then `updFT`, a state machine with the shot clock stopped. The shooter misses the last one on purpose when making it cannot tie. `ftShot` keeps the first trip for the result card. There is no defensive foul-up-3 call (removed on Shu's request).
- **Reads** (`iqQ`, `seeQ`, `pasQ`, `passOpt`, `sees`, `readBonus`, `readNoise`): three skills from data.js (`r.oiq`, `r.vis`, `r.pas`). Vision decides who he notices and how often he rescans. IQ sets judgment error (worse under pressure), the weight on matchups and when he leaves a drawn play (`drawnRead`, `scan`, `E.PLAYB`, `E.BREAK`, `E.CONT`, `E.STICK` scaled by 1 - IQ). Passing sets pass risk. Low IQ adds hero-ball bias and the odd forgotten play. Every `decide` logs regret to `st.reads` (`tests/reads.js`); `tests/openman.js` checks open men get found and missed ones get a reason (`watchOpen` tracks who is open, `commitWhy` explains at the shot, pass or drive via `whyNot`, event kind `why`).
- **Off the ball and freelance**: `offBall` (backdoor and ball-watch cuts by IQ), `hunt` (switch hunting via `huntScreener`, iso a weak defender), `postEV` (post feeds set `o.postFeed` so the big posts up on the catch). Defensive rotations live in `updDefense` (`rot`): the nearest affordable defender tags a roller or splits two shooters when a teammate doubles, helps or hedges, timed by defensive IQ.
- **Flow, calls, memory** (Dec 1): `live` (catch-and-shoot and lanes mid-step), shot calls (`o.sel`, `o.must`, `selB`, `need3Now`, `must2Now`), the leash (`o.fr`, `d.fr`, `leash`), memory (`C.memory` gives `pd.seen`, `po.mem`, `po.seenD`; `d.knows`, `d.sit`, `knowLanes`, `knowNote`), dunks (`r.dnk`, `qd`/`pmD`/`pmL` in `shotInfo`, rolled in `shoot`). Tests: `tests/memory.js`, `tests/shotcall.js`.
- **Tendencies** (`tend`, `E.TEND`, `E.HAB3`, data `r.t3/tr/tm`): lean each player toward where he really shoots. `kickOut` lets a driver in the paint find an open shooter.
- **Handoffs**: the giver's drawn mv or scr waits in `o.ho.then` until the ball changes hands. With nothing drawn, he holds the screen 1 s, then rolls, or pops if he shoots 76+.
- **Need a three** (`o.need3`): `shoot` refuses twos while trailing by 3+. `decide` relocates players behind the arc. The defense contests every three harder.
- There is no game clock, no team fouls and no bonus. Sideline counts possessions, not minutes (see docs/GAMEPLAY_DESIGN.md).

## Rules for changing it
- **Determinism.** Use `this.rand()` only, never `Math.random`. Friend games and replays rely on the seed. Run `node tests/determinism.js`.
- **Tuning constants** live on `E` at the bottom of engine.js (`RIM0, SHORT0, MID0, THREE0, CORNER, CONTEST, FOUL_RIM, AND1, PULLUP, RIMC, WALL, ZRIM, ZC, TO_K, FREE`). Tune those, not magic numbers inline.
- **Counters.** Record new outcomes in `this.st` so `tests/balance.js` can see them.
- **After any change:** run `node tests/balance.js 4000`, then re-measure the AI table (see the sim-balance skill).
- **Style:** compact ES5, `var`, long lines, one global per file. No em dashes in comments or text.

---
Copyright (c) 2026 Shuyang Fei. All rights reserved. Not licensed for use, copying, distribution or resale; see LICENSE at the repository root.
