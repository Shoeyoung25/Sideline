# Sideline: hosting and game server

## Where it lives

| Part | Where | Notes |
|---|---|---|
| The game (static files) | Cloudflare Pages, project `sideline` | https://sideline-dys.pages.dev/ |
| Source | GitHub, `Shoeyoung25/Sideline`, branch `main` | Every push redeploys the site in under a minute |
| Friend games | Firebase Realtime Database, project `sideline-ba3b3` | One record per game at `rooms/t-<code>/g` |

No build step. Build command empty, output directory `/`.

## One thing still to do: lock the database

Until this is done anyone can read or write anything in the database.

1. Open https://console.firebase.google.com and pick the project `sideline-ba3b3`.
2. Left menu: **Build**, then **Realtime Database**.
3. Tab: **Rules**.
4. Replace everything in the editor with the contents of `database.rules.json` from this repo.
5. Click **Publish**.

After that, only `rooms/t-<code>/g` can be read or written, and only as text.

## Files

| File | What it is |
|---|---|
| `data.js` | Players: season stats and 2K27 attributes, reduced to nine ratings and up to two traits each. Playbook. |
| `learn.js` | The lessons: each step of each walk-through, and the coach's note that points at the real screen. |
| `store.js` | Everything kept on the phone: one place reads and writes saved games, plays and settings. It upgrades saves from older versions at launch, drops damaged ones, matches saved games to a changed player list by name, and in the iPhone app copies every write to the app's own storage. `tests/store.js` guards it. |
| `engine.js` | Plays one possession on a court. No screen code. |
| `coach.js` | Turns calls into engine plans, the computer coach, the auction. No screen code. |
| `board.js` | Everything drawn on a canvas: court, magnets, notation, playback, the drawing tool. |
| `app.js` | Screens and game flow, and the friend-game sync. |
| `fonts/` | Archivo (SIL Open Font License), Latin and Latin Extended, so the type is right offline and in the native app. |
| `tests/` | Balance and play tests. See the top line of each file. `beta.js` guards every bug from the Dec 1 beta review; `fuzz.js` fuzzes the game loop. |
