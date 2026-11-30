# Sideline: hosting and backend setup

The game is plain files (no build step). Game data for turn-based games lives in the Firebase Realtime Database of project `sideline-ba3b3`.

## 1. Move the site to Cloudflare Pages (about 5 minutes, once)

1. Go to https://dash.cloudflare.com and sign up or log in (free plan, no card).
2. In the left menu choose **Workers & Pages**.
3. Select **Create application**, then the **Pages** tab, then **Connect to Git** (it may read **Import an existing Git repository**).
4. Sign in to GitHub when asked and allow the **Cloudflare Workers and Pages** app to see the `Sideline` repository.
5. Pick `Shoeyoung25/Sideline`, then **Begin setup**.
6. Settings:
   - Production branch: `main`
   - Framework preset: `None`
   - Build command: `exit 0`
   - Build output directory: `/`
7. Select **Save and Deploy**.

The site appears at `https://<project-name>.pages.dev`. Every push to `main` redeploys it in under a minute. GitHub Pages keeps working until you turn it off (repo Settings, Pages, Source: None).

After this, send the new address to anyone who had the old one. Turn-based games in progress keep working at either address, because the game data is in Firebase, not on the site. Challenge progress and drawn plays are stored on each phone per address, so they start fresh at the new one.

## 2. Lock down the database (about 2 minutes, once)

The database currently accepts any read or write. `database.rules.json` in this repo restricts it to turn-based game rooms and blocks listing them.

1. Go to https://console.firebase.google.com and open project **sideline-ba3b3**.
2. Left menu: **Build**, then **Realtime Database**, then the **Rules** tab.
3. Replace everything in the editor with the contents of `database.rules.json`.
4. Select **Publish**.

## 3. Install on a phone

Open the site in Safari on iPhone, tap **Share**, then **Add to Home Screen**. It then opens full screen and Challenges and games against the computer work without a signal.

## Not built yet

- "Your turn" push notifications. On iPhone these only work after the game is added to the home screen, and they need a small server function (planned as a Cloudflare Pages Function).
- Sign-in. Games are still protected only by their 4-letter code.
