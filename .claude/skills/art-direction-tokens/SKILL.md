---
name: art-direction-tokens
description: Sideline's visual identity in index.html and board.js (painted-courts palette, Archivo width axis, lips, radii, motion, fitting every phone). Use before changing any color, type size, spacing or layout rule.
---

# Art direction: painted courts

> Since Dec 3 2026 the code is TypeScript in `src/` (CODE.md): `engine.js` is built from `src/engine/*.ts`, `coach.js` from `src/coach/`, `app.js` from `src/app/`, `board.js` from `src/board/`, `data.js` from `src/data/`. Function names are unchanged. Edit `src/`, run `npm run build`, commit both; never edit the root `.js` files.


The rules in `playability-ux` still hold (court is the world, one white tray, every pressable thing has a lip, Archivo only, motion on transform and opacity only), with one change from Dec 1 2026: the palette is night navy and basketball orange. Orange is the ball, and the ball is what you play, so every next tap is orange (`--go`). Yellow (`--hi`, `GO` in board.js) survives only on the court canvas, as the spotlight ring on the man with the ball. This skill is the how.

## Tokens (`:root` in index.html)
- Paint per gym, set by `Board.theme()`: `--out` (apron), `--floor`, `--key`, `--arc`. On defense the paint flips. Never hard-code a gym color in CSS.
- Fixed: `--ink` #14151c (theirs, dark), `--white` #fffdf8 (yours, trays), `--card`/`--lip`/`--line` (tray surfaces), `--go` #ff7a1a + `--go-d` #c2500c lip (the action color), `--ball` #ff7a1a, `--navy` #0b1531 (Sideline itself).
- The front door and the lesson list use the `home` gym in board.js (navy floor, navy key, orange rim); the game modes, practice games included, use the Field House (navy apron, hardwood floor).
- The coach's note in a lesson (`.coach`, `.coachring`) is night navy with the orange stripe and orange buttons, so it reads as Sideline talking, not as part of the screen under it. It sits beside what it points at and never on it.
- Front page: wordmark, a painted orange sideline stripe, tagline, the inking court fading into the navy apron (`.court::after`), then the orange Play button and white mode tiles with orange icons.
- Radii 10 / 16 / 24. Grid 4px. Lips: `box-shadow: 0 Npx 0 <lip>` and the press is `translateY(Npx)` with the shadow to 0.

## Type: one family, three widths
Archivo is loaded with the width axis (62 to 125), so width is a tool:
- Wide and black (`font-stretch` 108 to 125%) for names, calls, buttons.
- Condensed (72 to 84%) for numbers and anything tight: scoreboard digits, lineup tiles, dock sublabels.
- Never truncate a player name. `fitText()` in app.js shrinks `.tile b`, `.tile small`, `.dk small` and `.pill.dark` until they fit, and splits a single over-long word only as a last resort. Add a selector there instead of adding an ellipsis.

## Fitting every phone
- Sizes that scale use `clamp()`/`min()` with `vw` (go buttons, stamps, gym banner names). The replay stamp (`.scrawl`) is fitted in JS to 90% of the stage.
- `@media (max-width: 380px)`: the scoreboard folds YOU/CPU into the boxes (`data-l` on `.sb b`).
- `@media (max-height: 680px) and (orientation: portrait)`: the tray gives up air, never the court.
- `@media (orientation: landscape) and (max-height: 560px)`: scene screens go side by side (court left, tray right), via `:has()`; older browsers fall back to the portrait layout.
- Every edge that touches the screen edge adds `env(safe-area-inset-*)`.
- `fitBoard()` caps the court width on short, wide stages and decides `noName`: the gym name painted on the far half is dropped when a stage chip, the tray or the stage edge would cut into it.

## Canvas
- Court labels go through `label()`/`write()`, which keep text inside the canvas.
- The replay floor is painted once into `floorCache` and copied each frame; it is painted fresh only while the camera is zoomed. Keep anything that changes per frame out of `court()`.

## Live play (the watch screen)
- Framing: on a tall phone the replay floor stops at 50 ft (half court plus the circle). Nobody plays past ~46 ft, so the far half's height goes to the tray (`.dock.grow`). If the verdict needs more room, the stage gives up height (`flex: 0 1`), never the Next button.
- The camera push-in is clamped to the floor, so a shot near the baseline never shows the apron.
- Call-outs (trait/tag notes, the contest, shot quality) go through `placeNotes()` in board.js: placed by importance, away from names, magnets and each other. A minor note with no free spot is skipped for that frame. Shot quality is a dark `sticker()` with a lip and a green or red dot.
- The ball leaves a short orange comet in the air. At the end, the shot spot gets a mark: an orange ball if it scored, a chalk X if it missed.
- The tray: `.vsline` (their call against yours), `.tline` (possession progress, with ticks for calls, scores, misses and turnovers), `.five` (the five with the ball, with the holder lit orange), `.feed` (the play-by-play, newest bold, trimmed to fit). The verdict keeps the matchup, timeline and whole story above Replay and Next.
- Scrawl color follows the coach: orange when the moment is good for you (your basket, their miss), chalk white when it isn't.

## Motion (Dec 2 2026 pass)
One effect per moment, on transform, opacity or clip-path only, and all of it off under reduced motion. `tests/motion.js` guards it.
- Press momentum: lipped controls go down in 45 ms and spring back with `--spring` (a hair past rest). New lipped controls join the selector list at the motion block in index.html.
- The hand of plays fans like held cards (`arcHand` in app.js sets `--ar`/`--as` per card on scroll). Flat under reduced motion and on short sideways trays.
- Card flips (`.flipin`): sold players on the bids screen, and each dealt five on The teams. Stagger with inline `animation-delay`.
- Tip-off: the first possession's stage is revealed with a clip-path circle from center court (`ui.tip`, `.stage.tipoff`). It replaces the possession swing for that one screen.
- The wordmark is wiped on once per launch (`.title.intro`, `--el` carries it on through a redraw).
- A closed sheet sinks away as a picture (`ghostSheet`, `.sheetghost`, z-index 19, no pointer events, no ids); the real sheet is gone at once, so no logic waits on motion.
- Back slides the screen in from the left (`navBack`, `#screen.enter.back`).
- Left out on purpose: cursor effects (no cursor on phones), 3D flythroughs and tunnels (motion sickness, App Store reduced-motion criteria, older phones), particle effects beyond the win confetti.

## Check
Run `visual-qa-audit` after any change here.

---
Copyright (c) 2026 Shuyang Fei. All rights reserved. Not licensed for use, copying, distribution or resale; see LICENSE at the repository root.
