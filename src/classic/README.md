# Classic entries

Each file here is the entry for one of the plain script files the site serves from the repo root
(`data.js`, `engine.js`, `coach.js`, `board.js`, `learn.js`, `store.js`, `native.js`, `app.js`).
`npm run build` bundles each one into an IIFE that sets the same global the original file set
(`BB`, `BBEngine`, `Coach`, `Board`, `SLStore`, `SLNative`) and, in Node, `module.exports`, so
`index.html`, the iPhone app and every test keep loading them exactly as before.

Inside a classic bundle, an import of another package (`@sl/engine` and so on) reads that package's
global instead of bundling a second copy: see `scripts/build.mjs`. That keeps one engine object per page,
the same as before, so tests that tune `BBEngine` constants still reach the coach's engine.
