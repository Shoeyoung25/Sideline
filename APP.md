# Sideline on iPhone (TestFlight), archived

> Archived Dec 4 2026: Sideline is web only, so the iPhone workflow (`.github/workflows/ios.yml`) runs only by hand and
> nothing builds on push. `native/` and these steps stay as the record. The database and account sections below still apply.

The iPhone app is the same game as the website, inside a native shell (Capacitor). It is built in the cloud by
GitHub Actions on a Mac, so no Mac is needed. Everything is set up except the Apple accounts and keys, which only
you can create.

## What you need to do, once

1. **Join the Apple Developer Program** ($99 a year): https://developer.apple.com/programs/enroll/ . Approval can take up to two days.
2. **Note your Team ID**: https://developer.apple.com/account , under Membership details. It is 10 letters and digits.
3. **Register the app's ID**: https://developer.apple.com/account/resources/identifiers/list , then **+**, **App IDs**, **App**.
   Description `Sideline`, Bundle ID **Explicit** `io.github.shoeyoung25.sideline`. No capabilities needed. Register.
   (Want a different ID? Use it here and add a repository *variable* `IOS_BUNDLE_ID` with the same text.)
4. **Create the app in App Store Connect**: https://appstoreconnect.apple.com/apps , then **+**, **New App**. Platform iOS,
   name `Sideline` (if the name is taken, try `Sideline Coach`; the name on the home screen stays Sideline), language
   English, the bundle ID from step 3, SKU `sideline`, Full Access.
5. **Make an API key** so GitHub can sign and upload: App Store Connect, **Users and Access**, **Integrations**,
   **App Store Connect API**, **Team Keys**, **+**. Name `GitHub`, Access **Admin** (needed so the build can make its own
   signing certificate). Download the `.p8` file (Apple lets you download it only once) and note the **Key ID** and the
   **Issuer ID** shown above the list.
6. **Add four secrets to GitHub**: https://github.com/Shoeyoung25/Sideline/settings/secrets/actions , **New repository secret**:

   | Name | Value |
   |---|---|
   | `APPLE_TEAM_ID` | the Team ID from step 2 |
   | `APP_STORE_CONNECT_KEY_ID` | the Key ID from step 5 |
   | `APP_STORE_CONNECT_ISSUER_ID` | the Issuer ID from step 5 |
   | `APP_STORE_CONNECT_KEY` | open the `.p8` file in a text editor and paste all of it, including the BEGIN and END lines |

## Sending a build to TestFlight

1. https://github.com/Shoeyoung25/Sideline/actions/workflows/ios.yml , **Run workflow**, keep "Upload" ticked, **Run**.
   It takes about 10 minutes. Build numbers count up on their own.
2. Apple then processes the build for 5 to 30 minutes. It appears in App Store Connect under **TestFlight**.
3. **You**: TestFlight tab, **Internal Testing**, **+**, make a group, add yourself. Install the **TestFlight** app on your
   iPhone and accept the invite.
4. **Your friend**, either way:
   - *Quickest*: add them in **Users and Access** (role Customer Support is enough), then to the internal group. Works at once.
   - *Without an account*: **External Testing**, **+**, add the build and turn on a **public link**. Apple reviews the
     first build (usually within a day), then anyone with the link can install it.

TestFlight builds stop working after 90 days. Run the workflow again for a fresh one.

## How the app and the website relate

- Every merge to main still updates the website within a minute. The app only changes when you send a new build, so
  run the workflow when you want your testers to get the latest version.
- Every merge to main also checks that the app still builds (no signing, nothing uploaded). A red check there means
  the app needs a fix before the next TestFlight build.
- The app works offline for lessons and games against the computer. Friend games need a connection, as on the web.
  Invite links sent from the app open the website, so a friend without the app can still play.
- Friend games made in the app and on the website are the same games: either one can join the other's code.

## Database upkeep (optional, recommended)

Friend games live in the Firebase Realtime Database (project `sideline-ba3b3`). The rules in `database.rules.json` only
let the app read and write one game at a time by its code, refuse anything that is not a Sideline game, and refuse
deletes. Once both coaches have taken their seats, only those two accounts can change the game (Dec 4 2026). Each game also keeps its last-active time, so games nobody has touched for 60 days can be cleared.

To have GitHub publish the rules on every change and clear old games once a week:

1. https://console.firebase.google.com/project/sideline-ba3b3/settings/serviceaccounts/adminsdk , **Generate new private key**.
2. Add it as a GitHub secret named `FIREBASE_SERVICE_ACCOUNT` (paste the whole JSON file).
3. Actions, **Friend-game database**, **Run workflow**, to publish the rules now.

Without that secret, publish the rules by hand as described in SETUP.md. The app works either way.

## Accounts for friend records (Try V2)

With Try V2 on, friend games keep a win-loss record per coach (overall, against each friend, streaks). It uses Firebase
Authentication: a silent guest account, optional Sign in with Apple, and Delete account inside the app (Your record).
Until the steps below are done, everything else works and Your record just says records are not switched on yet.

1. **Turn on guest accounts**: https://console.firebase.google.com/project/sideline-ba3b3/authentication/providers ,
   **Get started** if asked, then **Add new provider**, **Anonymous**, **Enable**, **Save**.
2. **Publish the new database rules** (they add accounts, seats, results and records, and keep friend games working
   exactly as before): Actions, **Friend-game database**, **Run workflow** (needs the `FIREBASE_SERVICE_ACCOUNT` secret
   above), or paste `database.rules.json` into https://console.firebase.google.com/project/sideline-ba3b3/database/sideline-ba3b3-default-rtdb/rules and **Publish**.
3. **Sign in with Apple** (later: needs the Apple Developer Program, which this account is not enrolled in yet). It is
   switched off for now, so guest accounts and records work with steps 1 and 2 alone and the iPhone build needs no Apple
   capability: the button is hidden (`APPLE_SIGNIN = false` in `src/online/fb.ts`) and the app does not ask for the Sign
   in with Apple entitlement. To turn it on after enrolling: do the steps below, set `APPLE_SIGNIN` to true, and add
   `CODE_SIGN_ENTITLEMENTS = App/App.entitlements;` back to the Debug and Release build settings of the App target in
   `native/ios/App/App.xcodeproj/project.pbxproj` (the file is already there).
   - https://developer.apple.com/account/resources/identifiers/list : open the App ID `io.github.shoeyoung25.sideline`,
     tick **Sign in with Apple**, **Save**. (Do this before putting the entitlement back, or the TestFlight build fails
     to sign.)
   - For the website: **+**, **Services IDs**, Description `Sideline web`, Identifier `io.github.shoeyoung25.sideline.web`,
     Register; open it, tick **Sign in with Apple**, **Configure**, Primary App ID the one above, Domains
     `sideline-ba3b3.firebaseapp.com`, Return URL `https://sideline-ba3b3.firebaseapp.com/__/auth/handler`, Save.
   - **Keys**, **+**, name `Sideline Sign in with Apple`, tick **Sign in with Apple**, Configure with the App ID, Register,
     download the `.p8` and note its Key ID.
   - Back in Firebase, **Authentication**, **Sign-in method**, **Add new provider**, **Apple**, Enable. Services ID
     `io.github.shoeyoung25.sideline.web`, Apple team ID, Key ID and the `.p8` contents. Save.
   - Firebase, **Authentication**, **Settings**, **Authorized domains**: add `sideline-dys.pages.dev` (and
     `shoeyoung25.github.io` if the GitHub Pages copy is used), so the web sign-in popup is allowed there.

App Store Connect privacy answers once accounts are on: **User ID** (the random account id) and **Gameplay Content**
(friend games and records), both **linked to the user**, used for **App Functionality** only, no tracking.
`native/ios/App/App/PrivacyInfo.xcprivacy` says the same.

## For whoever works on the code

- `native/` is the app: `package.json`, `capacitor.config.json` and the Xcode project in `native/ios`. The website root has
  no build step and no package.json, on purpose.
- `cd native && npm ci && npm run build` copies the game into `native/www` (every file at the root except tests,
  research, docs and tooling) and fails if a file `index.html` loads is missing.
- On a Mac: `cd native && npm ci && npm run ios:sync && npx cap open ios`, then run it on a simulator or your phone.
  The Capacitor CLI needs Node 24 or newer.
- Plugins in the app: App, Haptics, Keyboard, Preferences, Share, SplashScreen, StatusBar, plus the app's own
  SignInWithApple (in `native/ios/App/App/CapacitorView.swift`, registered by `SidelineBridgeViewController`). The game
  reaches them as `window.Capacitor.Plugins.<Name>` (no bundler), always with a web fallback.
- `node native/scripts/app-art.js` redraws the app icon and the launch screen.
- `vendor/` holds the Firebase SDK (10.12.2: app, database, auth) so friend games and accounts load no code from other sites.
- `tests/dbrules.js` checks the database rules against the Firebase emulators, and `tests/online-e2e.js` plays a whole
  sealed friend game on two phones against them, then checks both records and Delete account (instructions at the top of each file).
