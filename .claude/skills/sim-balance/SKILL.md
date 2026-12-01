---
name: sim-balance
description: Headless Monte Carlo balance tests for Sideline: NBA calibration bands, the play-versus-look table, late-game and determinism checks, and challenge level clearability. Use after any engine or AI change, and before shipping.
---

# Sim balance (tests/)

Run these from the repo root, in this order after an engine change:

1. `node tests/balance.js 4000`: computer against computer, dealt teams, measured like an NBA season.
   - Gated bands: PPP, eFG, TOV, ORB%, FT/FGA, 3P%, rim FG%, mid share and FG%, open vs tight gap, shot clock violations, possession length.
   - Watch items (printed as WATCH, not gating) are known gaps listed in docs/GAMEPLAY_DESIGN.md.
   - It exits 1 when a gated measure is out of band.
2. `node tests/determinism.js`: the same seed must give identical frames.
3. `node tests/lategame.js`: fouling up 3 and No threes stay within 4 points of win probability (real NBA: about even). Need a three produces threes.
4. Re-measure the AI table: `node tests/matrix.js 150`, then `python3 tests/settable.py` (about 4 minutes; run both from the same folder).
5. `node tests/lvltest.js 60`: each challenge level's chance to clear with the best and the median play. A best play below about 0.8 or a median of 0 means the level needs a look.
6. Browser: `python3 -m http.server 8765`, then `node tests/browser.js`.

## Tuning rules
- Change the constants on `E` in engine.js, one lever at a time, and rerun step 1 with at least 3000 possessions. The standard error is about 0.02 points per possession.
- Report measured and not measured separately. Never widen a band to make a test pass: mark it as a watch item and write down why.
- The real-world targets and their sources are in docs/GAMEPLAY_DESIGN.md.
