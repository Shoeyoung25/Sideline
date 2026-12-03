# Classic (V1)

The V1 game engine exactly as it was on Dec 3 2026 (main at e8b4399), before the code moved to TypeScript in `src/`:
`v1/data.js` (players and playbook), `v1/engine.js` (one possession on the court) and `v1/coach.js` (plans, the computer
coach, the auction). Hand-written, plain script files, never edited again.

Why it is kept:
- Side-by-side checks. `tests/classic.js` plays the same 400 seeded possessions through these files and through the current
  build, and fails unless every frame, every line of play by play and every result is identical. When V2 engine upgrades
  arrive behind a switch, the same test runs with the switch off, so V1 play stays exactly as Shu signed off on it.
- Classic mode. When V2 becomes the default, V1 stays available as Classic.

`tests/classic.js` also checks these files' SHA-256 against the list below, so an edit here fails the tests.

| File | SHA-256 |
|---|---|
| v1/data.js | b49a249036ba0dc511504a7bdc2f753bcfb541f137ddda591a681709fa2b0a8a |
| v1/engine.js | 5ffbc799e7d3ac70d2e00089db6f441490bc2f533b2d848dd0cbee06ab7ff050 |
| v1/coach.js | f565a4a4a8162e8b80fc9d31be1daabc4e0bb81bd5f35a1837dce8a5a55dc418 |
