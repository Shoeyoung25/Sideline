# Motion-capture body test (V2 art)

Real CMU Graphics Lab motion capture (cgspeed BVH conversion, subjects 06, 102, 124) drives stylized 3D athletes in three.js 0.160.
`index.html` loops the moment live; `?t=SECONDS` renders one still; `?step` exposes `window.SIDELINE.renderAt(t, dt)` for frame-by-frame capture.

- Jump shot 124_05, dribble and pass 06_15, closeout 102_23, slides 102_27/28, pivot 102_29.
- Bodies are lathe/capsule parts attached to the captured bones (`build`), scaled to each player's height.
- `aim()` layers procedural arm corrections (the contest), `straighten()` stands up the shooter's back.
- CMU license: free to use in commercial products, the raw data itself may not be resold.
Prototype only. Not wired to the engine; the real game would map engine action states to clips and blend them.
