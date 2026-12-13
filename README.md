# Sideline

A two-coach basketball game. Draft five current NBA players each, set your offense and defense in secret before every possession, then watch it play out live and make quick calls. 10 possessions, 5 each.

- `index.html`: page and styles
- `src/`: the code, in TypeScript (see CODE.md). `npm run build` writes the files the site serves:
  `data.js` (player pool, 2026-27 stats through Nov 26, 2026, and the playbook), `engine.js` (possession simulation),
  `coach.js`, `board.js`, `app.js` (interface and game flow) and the rest. They are committed, so the hosts need no build step.

Open `index.html`, or serve the folder.

Sideline is played on the web at https://sideline-dys.pages.dev/ (the one link). The iPhone app in `native/` is archived
(Sideline is web only); APP.md keeps the steps in case it comes back.

## License

Copyright (c) 2026 Shuyang Fei. All rights reserved.

Sideline is **not open source**. The code is public so it can be read, but you may not copy, modify, host, redistribute
or use any of it (including the skills in `.claude/skills`) for any purpose, commercial or otherwise, without written
permission. You are welcome to play the game at https://sideline-dys.pages.dev/. See [LICENSE](LICENSE) for the full
terms.

Third-party parts (PixiJS inside `court.js`, the Firebase SDK in `vendor/`, the Archivo font in `fonts/`) keep their own
open-source licenses; see [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md). Sideline is not affiliated with or endorsed by
the NBA, its teams or its players; their names are trademarks of their owners.
