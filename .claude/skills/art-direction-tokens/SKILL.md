---
name: art-direction-tokens
description: Sideline's visual identity in index.html and board.js (painted-courts palette, Archivo width axis, lips, radii, motion, fitting every phone). Use before changing any color, type size, spacing or layout rule.
---

# Art direction: painted courts

The rules in `playability-ux` still hold (court is the world, one white tray, every pressable thing has a lip, Archivo only, motion on transform and opacity only), with one change from Dec 1 2026: the palette is night navy and basketball orange. Orange is the ball, and the ball is what you play, so every next tap is orange (`--go`). Yellow (`--hi`, `GO` in board.js) survives only on the court canvas, as the spotlight ring on the man with the ball. This skill is the how.

## Tokens (`:root` in index.html)
- Paint per gym, set by `Board.theme()`: `--out` (apron), `--floor`, `--key`, `--arc`. On defense the paint flips. Never hard-code a gym color in CSS.
- Fixed: `--ink` #14151c (theirs, dark), `--white` #fffdf8 (yours, trays), `--card`/`--lip`/`--line` (tray surfaces), `--go` #ff7a1a + `--go-d` #c2500c lip (the action color), `--ball` #ff7a1a, `--navy` #0b1531 (Sideline itself).
- The front door and the tour use the `home` gym in board.js (navy floor, navy key, orange rim); the game modes use the Field House (navy apron, hardwood floor). Chapter gyms keep their own paint.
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

## Check
Run `visual-qa-audit` after any change here.
