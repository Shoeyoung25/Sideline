---
name: tactical-ai
description: Sideline's computer coach in coach.js: offense play choice, defensive looks, scouting, matchups and late-game decisions. Use when changing how the computer coaches or when adding a new defense or play.
---

# Tactical AI (coach.js, `window.Coach`)

> Since Dec 3 2026 the code is TypeScript in `src/` (CODE.md): `engine.js` is built from `src/engine/*.ts`, `coach.js` from `src/coach/`, `app.js` from `src/app/`, `board.js` from `src/board/`, `data.js` from `src/data/`. Function names are unchanged. Edit `src/`, run `npm run build`, commit both; never edit the root `.js` files.


## Defense (`C.aiDef(G, team, lvl, rand)`)
1. **Scouting report** (`C.kindOdds`): a prior from the offense roster (handler, shooters, a post big, speed), plus what it has run. Hard weights recent runs more.
2. **Expected points per look**: the report times `KTAB[kind][look]`, plus roster reads (shooters punish zones, a tall front line costs a switching team, handlers beat pressure).
2b. **Scheme to personnel** (Dec 2): drop costs more against a handler who pulls up (max of mid and three) and a big who pops, less with a rim protector; show costs more with a slow big; a trap costs more against a handler who passes. Weighted by how many ball screens they run.
3. **Habit**: zones and Pressure carry +0.08, because man is home.
4. **Anti-repeat**: a look just used, and scored on, is worth less.
5. **Softmax pick**: tau 0.06 Normal, 0.03 Hard. Never take a pure argmin: humans read it.
6. **Matchups**: `C.bestMatch` (5! permutations). Hard weights the attackers who have been scoring.
7. **Late**: `C.lateSpot(G)`. Up 2 or 3 on the final possession: `late: 'no3'`. There is no foul-up-3 call.

## Offense (`C.aiOff`)
- Each play's row in `C.TABLE`, weighted by the looks it expects (Hard reads the defense's recent calls), plus `fitBonus` for who fills the key roles against who guards them.
- Penalties for repeating a play (-0.09) and a play kind (-0.05, -0.04, -0.03 for the last three trips).
- Habit (Dec 2): pick and roll +0.03, off-ball screens +0.01, cuts -0.05. Without it the re-measured table had the computer calling cuts on 46% of trips (NBA: about 6% of plays). Defense: full-court pressure carries +0.18 in all, so it stays a change-up (about 7% of looks).
- Down 3+ on the final possession, it sets `fb.need3`.

## The tables are measurements, not opinions
`C.TABLE`, `KTAB` and `BASE` come from `tests/matrix.js` (every play against every look). After any engine change, rerun `node tests/matrix.js 150`, then `python3 tests/settable.py` from the same folder. Lesson already learned: an AI that picks from a few trial simulations is worse than random. Use the table.

## Levels
0 Easy is almost random. 1 Normal scouts lightly. 2 Hard scouts, hunts and hides matchups, and fouls up 3.

---
Copyright (c) 2026 Shuyang Fei. All rights reserved. Not licensed for use, copying, distribution or resale; see LICENSE at the repository root.
