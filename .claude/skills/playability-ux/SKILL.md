---
name: playability-ux
description: Rules for any player-facing change in Sideline (app.js, board.js, index.html): the one-call loop, late-game calls, result and report telemetry, pacing and the painted-courts design system. Use before adding a control or changing a screen.
---

# Playability and UX (app.js, board.js, index.html)

## Non-negotiables (from the project brief)
- **One call per possession.** Anything new must fit inside the offense call or the defense call, or appear only when it matters, like the late-game calls.
- **No guessing.** If the player cannot see why something happened, show it (result card, coach's report) or cut it.
- **Not 2K.** No new ratings or sliders without a strong reason.
- **No em dashes anywhere** in text the player sees.

## Where things are
- Late-game calls:
  - Offense: `VIEWS.off` shows a `.seg.late` "Best shot / Need a three" when `C.lateSpot(G)` says it is the final possession and you trail by 3+.
  - Defense: `VIEWS.def` shows "Straight / No threes" when you lead by 2 or 3 on the final possession. There is no Foul call (removed on Shu's request).
  - Play editor: after a handoff, Dribble at the handoff spot grabs the receiver and Screen or Cut grabs the giver. `tests/editor.js` drives it with real pointer drags.
  - The orange fill means the one decision that matters now.
- Result card (`VIEWS.watch`, `shotLine`): the quality meter, then "worth N pts" (`res.xp`), with and-ones, three-shot fouls and intentional fouls in words.
- Coach's report (`coachReport`): points per trip, shot quality vs shot making for both sides, best call, best defense. It reads `G.hist[].xp`, `.st` and `.look`.

## Design system rules
Painted courts:
- The court is the world.
- One white tray holds the decision.
- Night navy is Sideline itself; basketball orange is the ball and every next tap.
- Yellow only on the court canvas, as the spotlight on the ball handler.
- Every pressable thing has a lip.
- Archivo only.
- Motion animates transform and opacity only.

## Checking a change
Serve the repo with `python3 -m http.server 8765`, then run `node tests/browser.js /tmp/shots`. Look at every screen you touched at 390 by 800, criticize it, fix it, shoot again. Then run the `visual-qa-audit` skill (`node tests/visual.js`): every screen at nine sizes from 320px phones to a sideways phone. Colors, type and fitting rules are in `art-direction-tokens`.

Stamp the build before shipping: `BUILD` in index.html and version.json, Chicago time, "Nov 30 21:55" style.
