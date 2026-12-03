# Court art style frames (V2, wave 1)

Three live directions for the V2 court, all drawing one real seeded engine possession (high pick and roll, drop, kick to the corner, closeout, made three) and an over-the-shoulder replay. Nothing here is loaded by the game.

- `gen.js` runs the V1 engine (`node proto/art/gen.js`) and writes `possession.js` (half-court coordinates per 15 fps frame, players, log).
- `court.js` resamples it to 60 Hz, derives facing, gait phase and an action state per player (idle, stance, jog, run, sprint, slide, back, screen, closeout, contest, dribble, drive, shoot, stun), builds a ~15-joint body, and draws everything through a 3D camera in PixiJS v8. Styles: `#ink`, `#broadcast`, `#hd` (broadcast with high-detail bodies), `#token` (or `?style=`). `?freeze=<s>` and `?replay=<s>` render one still.
- `shoot.js` stills at 320, 390 and sideways; `clip.js` records loops.
- Comparison page: https://claude.ai/artifact/Vk9JsU9R9kGNVLvpBgtL7p

Steps are tied to distance covered (no foot sliding). Heads and limbs share one neutral tone on purpose until a reviewed appearance table exists.
