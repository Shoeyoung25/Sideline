# Classic V1 engine (frozen)

A verbatim copy of `src/engine/` as of Dec 4 2026 (main at b081875), made so the V2 engine can be restructured into rules
without keeping the V1 path identical. A sim made with the V2 switch off (`new E.Sim(teams, seed, false)`, or `E.REAL` false)
is one of this engine's sims: Classic V1 games, games begun before V2, and the V1 test gates (`tests/classic.js`, `feel.js`,
`balance.js` and the rest) all play here, frame for frame as before.

Never edit these files. `tests/classic.js` checks their combined SHA-256 against the line below.

engine-v1 sha256: f91fbfafd46ef76609674307324ac2cc5f306be07e5c630ef089761a6c6ac341
