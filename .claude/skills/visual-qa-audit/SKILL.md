---
name: visual-qa-audit
description: Screenshot and layout checks for Sideline across nine phone, tablet and sideways sizes with headless Chromium (tests/visual.js). Use after any change to index.html, app.js screens or board.js drawing, and before shipping.
---

# Visual QA audit

> Since Dec 3 2026 the code is TypeScript in `src/` (CODE.md): `engine.js` is built from `src/engine/*.ts`, `coach.js` from `src/coach/`, `app.js` from `src/app/`, `board.js` from `src/board/`, `data.js` from `src/data/`. Function names are unchanged. Edit `src/`, run `npm run build`, commit both; never edit the root `.js` files.


1. Serve the repo: `python3 -m http.server 8765` (from the repo root).
2. Run `node tests/visual.js /tmp/visual` (add a filter such as `320` or `land` to run one size).
3. Read `/tmp/visual/report.txt`. Every line should end in `ok`. The checks:
   - page scrolls sideways, or an element sits off screen sideways
   - clipped text (an ellipsis or line clamp that is actually cutting text)
   - small tap target (under 32px)
   - covered by the bottom bar (a control under the fixed footer that cannot be scrolled clear)
   - main button below the screen
   - overlapping stage chips, or a stage chip under the tray
   - court size against stage size, so a squeezed court shows up as numbers
4. Look at the screenshots, do not only read the report. Montage them to see a size at once:
   `montage /tmp/visual/320x568_*.png -tile 9x -geometry +4+4 /tmp/sheet.png`
   Criticize: text on top of text, the gym name under a chip, awkward wraps in go buttons, uneven tray rows, anything cut at a canvas edge.
5. Long names are the worst case. Random teams may not include them, so check a lineup with Gilgeous-Alexander, Alexander-Walker, McDaniels, Karl-Anthony Towns and Antetokounmpo at 320px (set `G.teams[0]` from `BB.players` and open the Lineup sheet).
6. Also run `node tests/browser.js /tmp/shots` for a full play-through with no page errors.

Sizes covered: 320x568, 360x640, 375x667, 360x780, 390x844, 412x915, 430x932, 768x1024 and 844x390 sideways.

---
Copyright (c) 2026 Shuyang Fei. All rights reserved. Not licensed for use, copying, distribution or resale; see LICENSE at the repository root.
