---
name: playability-ux
description: Rules for any player-facing change in Sideline (app.js, board.js, index.html): the one-call loop, late-game calls, result and report telemetry, pacing and the painted-courts design system. Use before adding a control or changing a screen.
---

# Playability and UX (app.js, board.js, index.html)

> Since Dec 3 2026 the code is TypeScript in `src/` (CODE.md): `engine.js` is built from `src/engine/*.ts`, `coach.js` from `src/coach/`, `app.js` from `src/app/`, `board.js` from `src/board/`, `data.js` from `src/data/`. Function names are unchanged. Edit `src/`, run `npm run build`, commit both; never edit the root `.js` files.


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

## Your games, history and accessibility (Dec 1 2026)
- Storage on the phone: `sl2.games` (computer games still going, up to 10, each with `gid`, `at`, `up`), `sl2.log` (finished games, up to 60, written by `logGame`), `sl2.turns` (friend codes, up to 20). The old single save `sl2.game` is carried over once by `cpuGames()`.
- `VIEWS.games` lists Still going (friend games with your move first) and Finished. A row is `gameRow`: the row is the continue button, the round More button opens the end or delete sheet. Every end and delete goes through `confirmSheet`.
- Ending a friend game (`netEnd`) writes `G.phase = 'final'` and `G.ended = { by }` into the shared record; the other coach lands on Ended early. Friend games can start with dealt teams (`G.deal`). The record stays at version 3.
- Accessibility: `h()` makes any non-button with `onclick` a button (role, tab stop, Enter and Space). `ariaState` keeps `aria-pressed` in step with `.on`. Sheets are modal dialogs (focus in, Escape, focus back, `#app` inert). `say()` speaks results through the `#say` live region. Give every new court canvas an `aria-label`; unlabeled canvases are hidden from screen readers. Double-tap zoom is off on every element (`touch-action: manipulation`).
- `tests/games.js` covers all of this, including keyboard-only use.

## Beta review rules (Dec 1 2026, tests/beta.js)
- **Double taps never reach the next screen.** `changed()` marks the spot of a tap that changed the screen (render(true), a sheet opening, the result appearing); a click within 350 ms and 40 px of it is dropped. Keyboard presses always go through. Tests that click the same spot twice on purpose wait 400 ms.
- **Back stays in the app.** `armBack()` keeps one history entry under every screen but Home; `popstate` closes a sheet or presses the in-app Back. Use `window.history`: `history()` in app.js is the finished-games list.
- **A trip is never lost.** `G.unseen` holds the replay until Next; Continue after a reload or Home plays it first.
- **Redraws keep keyboard focus** (`focusKey`/`refocus`); Ctrl or Cmd + Enter presses the screen's orange button.
- **No network at boot.** Firebase loads after the game is up (`window.sidelineFb`, `needDb`); the version check times out at 2.5 s; Archivo ships in `fonts/`. Invite links use `HOME_URL` off http(s) (inside the native app). Haptics go through `haptic()` (Capacitor Haptics when present).
- New first games default to dealt teams; the last settings are kept in `sl2.setup`.
- Every bug fixed gets a check in `tests/beta.js`; `tests/fuzz.js` fuzzes the game loop (400 games in ~30 s).

## Lessons (Dec 1 2026, replaced the Tour)
- `learn.js` holds `BB.LESSONS` (eight walk-throughs: first play, spots, draw, edit, shot call and leash, defense, auction, your games and friends) and `BB.Learn`, the runner. Each lesson runs in a practice game (`G.mode = 'learn'`, dealt teams, 3 trips each, never saved) or opens a screen, and a navy note points at the real control with an orange ring.
- A step is data: `t` (selector or finder), `say`, `doit` + `wait` (waits for the player), `next`, `enter`, `v`. A new control gets a new step in the lesson it belongs to; new defense controls go in `defense`.
- Leaving for home or the lesson list ends a lesson quietly. Finished lessons are kept in `sl2.learn`. A new player's home button is Start here (lesson 1); after that it is Play.
- `tests/learn.js` runs every lesson with real taps at 390x800, 320x568 and 844x390. It fails when a step's control is missing, when a try-it step does not move on, or when the note goes off screen. Run it after changing any screen a lesson visits.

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

Run `node tests/motion.js` after touching any animation or a screen it covers (home, bids, teams, offense, sheets). Stamp the build before shipping: `BUILD` in index.html and version.json, Chicago time, "Nov 30 21:55" style. Both must match, or every launch reloads once.

---
Copyright (c) 2026 Shuyang Fei. All rights reserved. Not licensed for use, copying, distribution or resale; see LICENSE at the repository root.
