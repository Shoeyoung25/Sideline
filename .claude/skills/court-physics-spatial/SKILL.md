---
name: court-physics-spatial
description: Movement, screens, closeouts, contests, passing lanes and ball flight in Sideline's engine.js. Use when changing how players move or where the ball goes.
---

# Court physics and spacing (engine.js)

> Since Dec 3 2026 the code is TypeScript in `src/` (CODE.md): `engine.js` is built from `src/engine/*.ts`, `coach.js` from `src/coach/`, `app.js` from `src/app/`, `board.js` from `src/board/`, `data.js` from `src/data/`. Function names are unchanged. Edit `src/`, run `npm run build`, commit both; never edit the root `.js` files.


## Movement (`move`)
- Players steer toward a target with acceleration. The time constant depends on speed and weight.
- Reversing at speed halves the wanted speed: he must plant first.
- Bodies push apart below 2.1 ft, weighted by mass times strength. A set screener holds his ground.
- **Screens are bodies.** Defenders route around them: over against shooters rated 82+ and against tight pressure, under otherwise. They lose 14% to 26% of their speed doing it.
- **Stun** is the main "beaten" currency. `trailUntil` means trailing the driver. `reactUntil` means flat-footed on a cut.

## Contest geometry (`shotInfo`)
- `d1` is the closest defender's effective distance. Add 1.0 ft if he is stunned, 1.1 ft if he is trailing, and 1.0 to 2.4 ft if he is behind the shooter.
- The jump-shot contest is `A * (1 - (d1 - 1.5) / 4.5)^1.2`, zero at 6 ft and beyond. `A` comes from his perimeter rating and the height gap. Floaters take 60% of it.
- At the rim, the primary and secondary defenders contest via `rimC`. Help counts in full in man with help on, and 0.9 in a zone.

## Drives and help (`startDrive`, `pBeat`)
- `pBeat` is handle and speed against perimeter defense and speed, plus badges and pressure.
- If he beats his man, a help defender in the lane can wall him off (`E.WALL` plus defensive IQ and size). He stops and must kick it out.

## Passes and steals (`passRisk`, `pass`)
- Risk grows with length, with defenders near the lane (scaled by steal and IQ ratings), with doubles and with denial.
- A lead pass is timed so the ball and the cutter arrive together (`o.late`).

## Ball flight and rebounds (`updBall`)
- Shots arc over 0.5 s plus distance / 42 s.
- Misses land by SportVU findings: about 3.5 ft on layups and about 6 ft on threes, 56% weak side from the sides, 14% to 26% long rebounds that stay strong side.
- `resolveRebound` weights players by distance, rebounding, strength, height and their crash or box-out role.

Check movement changes with screenshots (`tests/browser.js`) and the numbers with `tests/balance.js`.

## Coverages and the low man (Dec 2)

- Drop: the screener's man sits 6.5 to 9.5 ft from the rim toward the ball for 2.4 s, sliding in front of his roller. The handler gets pull-ups; a roller catch in front of him counts as tagged.
- Hedge: 0.9 s up at the ball, then back. Trap: a double for 2.6 s. Switch: swap. Stay: the ball's man fights over alone (stun 0.15, trails 0.35 s), the screener's man rides the screener goal side for 2.2 s (mode 'stay'), and no shooter's man helps until the ball is 12 ft from the rim. Each says itself once a trip in the play by play.
- Help on a drive never comes from the strong side shooter (x2.4 cost), never from a man busy in a coverage, and not at all while a drop big already walls the lane. A tag on a roller holds through the pass (rotations run on the pass target while the ball is in the air) and lets go only when his own man is back goal side.
- Jumpers: a stunned, trailing or behind defender loses at most 0.45 ft of effective distance (rear contests count). At the rim the old bonuses stand.
- `tests/realism.js` checks the signatures: drop gives the handler mid-range, a trap takes the ball out of his hands, show and trap open the weak side, a switch seals the screener at the rim.
- Low man (`E.LOWMAN`): a cutter or roller who lost his man on the way to the rim is an abandoned man, so the rotation logic sends the nearest free defender to tag him. `E.TAG` (0.35) is how much a waiting help defender takes off the read of a rim catch.

## Help and kick-outs (Nov 30)

- Off-ball man defenders sag toward a help spot 6 ft from the rim. The help factor is 0.62 times distance from the ball (capped at 1.3). Good shooters reduce it. This is the main lever on the rim-versus-three shot mix.
- `kickOut(H, ev)`: one look per half second. Called at layup points, at rim catches (`o.soc`, `o.caught`), and when a driver meets a help defender between him and the rim at 7 to 13 ft. In that last case he floats one if the floater is good enough.

- Decisions (Dec 2): `BREAK` 1.18 (mid-play looks find a wide open man about 70%); early-clock pull-ups need d1 >= 3.4 (threes) / 3.2 (mids) when the shot clock is over 6; deep threes cost `E.DEEP3` 0.016 a foot past 24.5 ft.
- Hunting looks (Dec 2, design section 26): early pull-up threes clear a bar that rises with IQ; `extraPass(H, si)` runs before any non-wide-open jumper and swings to a clearly better, clean, open teammate (`E.XPASS` 0.15, quick-swing closeout `E.CLOSE0` only under `this.qk`). Since section 27 `CLOSE0` applies inside catchEV only to the passer's own defender (`cbG`/`cbC` read by shotInfo); applying it to every defender overpriced catches and pushed threes to 52%. `swing(H)` runs first in scan (`E.SWING` 1.08, `E.SWD` 22).

---
Copyright (c) 2026 Shuyang Fei. All rights reserved. Not licensed for use, copying, distribution or resale; see LICENSE at the repository root.
