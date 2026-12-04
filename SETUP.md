# Sideline: hosting and game server

## Where it lives

| Part | Where | Notes |
|---|---|---|
| The game (static files) | Cloudflare Pages, project `sideline` | https://sideline-dys.pages.dev/ |
| Source | GitHub, `Shoeyoung25/Sideline`, branch `main` | Every push redeploys the site in under a minute |
| Friend games | Firebase Realtime Database, project `sideline-ba3b3` | One record per game at `rooms/t-<code>/g`, its last-active time at `rooms/t-<code>/t`, seats `p`, final result `f` |
| Friend records | Firebase Authentication (anonymous; Sign in with Apple is off) + the same database | `users/<uid>/p` coach name, `/g/<room>` finished games, `/k/<room>` a sealed call (owner only). See APP.md, "Accounts for friend records" |
| iPhone app (archived) | `native/`, kept as the record; its workflow runs only by hand | Sideline is web only (Dec 3 2026). See APP.md |

**One link: https://sideline-dys.pages.dev/** (Shuyang, Dec 4 2026). GitHub Pages still publishes the repo at
`shoeyoung25.github.io/Sideline/`, but that copy only forwards to the one link and carries the phone's saved games and
friend account along (the script at the top of `index.html`; gate `tests/onelink.js`). Keep GitHub Pages switched on so
old links and home-screen icons keep forwarding; switching it off would strand anything still saved on that address.

How updates reach phones: `npm run build` stamps a hash of every served file into `index.html` (`var BUILD`) and
`version.json`, and `npm run build -- --check` (a test gate) fails when the stamp is stale, so every change ships a new
stamp. Each open, and each time Sideline comes back to the screen, the page asks `version.json` for the newest stamp and
reloads into it (on the home screen only, never mid-game). Game files load as `file.js?v=<stamp>`.

No build step on Cloudflare. Build command empty, output directory `/`. The code is TypeScript in `src/`; `npm run build`
writes the root script files and they are committed (CODE.md), so Cloudflare serves them as they are.

Only the game can be opened on either address. Cloudflare Pages uploads the whole repo (it has no ignore file), so
`_redirects` sends visits to the folders that are not the game (`classic/` with V1, `native/`, `proto/`, `src/`, `tests/`,
`research/`, `docs/`, `scripts/`) back to the game; on GitHub Pages `_config.yml` leaves them out. They stay in the repo
as the record. Cloudflare preview sites for branches should be off (Cloudflare dashboard, `sideline`, Settings, Builds,
Branch control, Preview branch: None), so the only Cloudflare copy of the game is `main`.

Workflows: `test.yml` (gates, every PR and push to main), `database.yml` (rules and weekly upkeep; does nothing until the
`FIREBASE_SERVICE_ACCOUNT` secret is set), `ios.yml` (archived, manual only).

## Database rules

`database.rules.json` is the source of truth. If the `FIREBASE_SERVICE_ACCOUNT` secret is set (APP.md, "Database upkeep"),
GitHub publishes it on every change. Otherwise publish it by hand whenever it changes:

1. Open https://console.firebase.google.com and pick the project `sideline-ba3b3`.
2. Left menu: **Build**, then **Realtime Database**.
3. Tab: **Rules**.
4. Replace everything in the editor with the contents of `database.rules.json` from this repo.
5. Click **Publish**.

With these rules, only `rooms/t-<code>/g` (a Sideline game, as text) and `rooms/t-<code>/t` (its last-active time) can be
written, nobody can list the games or delete one, and nothing else can be stored.

## Files

| File | What it is |
|---|---|
| `data.js` | Players: season stats and 2K27 attributes, reduced to nine ratings and up to two traits each. Playbook. |
| `learn.js` | The lessons: each step of each walk-through, and the coach's note that points at the real screen. |
| `store.js` | Everything kept on the phone: one place reads and writes saved games, plays and settings. It upgrades saves from older versions at launch, drops damaged ones, matches saved games to a changed player list by name, and in the iPhone app copies every write to the app's own storage. `tests/store.js` guards it. |
| `engine.js` | Plays one possession on a court. No screen code. Built from `src/engine/` (all of these `.js` files are built from `src/`: CODE.md). |
| `coach.js` | Turns calls into engine plans, the computer coach, the auction. No screen code. |
| `board.js` | Everything drawn on a canvas: court, magnets, notation, playback, the drawing tool. |
| `app.js` | Screens and game flow, and the friend-game sync. |
| `sim-worker.js` | The sim worker: runs possessions off the main thread, same result as the page. Built from `src/sim/`. |
| `classic/v1/` | The V1 engine, frozen, for side-by-side checks and Classic mode. |
| `vendor/` | The Firebase SDK for friend games, bundled so no code loads from other sites. |
| `native/` | The iPhone app (Capacitor). See APP.md. |
| `scripts/firebase-maint.mjs` | Database upkeep: publishes the rules, clears games untouched for 60 days. |
| `fonts/` | Archivo (SIL Open Font License), Latin and Latin Extended, so the type is right offline and in the native app. |
| `native.js` | The iPhone app's native touches through Capacitor plugins: launch screen, status bar, haptics, share sheet, coming back to the app, the keyboard, `sideline://` links. Every call falls back to the web, so the website runs it unchanged. `tests/native.js` checks it. |
| `privacy.html` | The privacy policy, for App Store Connect and linked from How it works: https://sideline-dys.pages.dev/privacy.html |
| `tests/` | Balance and play tests. See the top line of each file. `beta.js` guards every bug from the Dec 1 beta review; `fuzz.js` fuzzes the game loop. `dbrules.js` checks the database rules on the Firebase emulator. |
