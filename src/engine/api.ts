// @ts-nocheck
/* engine.js: the engine object (split from engine.js). */
import { BADGE_IDS, Sim } from './sim';
import { CL, CW, RIMY, h2w, hoop, w2h } from './core';

import { E } from './core';

// the engine object (declared in core.ts so every part can reach it while the engine loads)
Object.assign(E, { Sim: Sim, h2w: h2w, w2h: w2h, hoop: hoop, CW: CW, CL: CL, RIMY: RIMY, BADGE_IDS: BADGE_IDS, BADGE_BASE: 0.025, TO_K: 1.6, ZC: 0.008, ZRIM: 0.014, FREE: 0.05,
  RIM0: 0.70, RIMC: 0.16, RIMK: 0.30, WALL: 0.3, TAG: 0.35, SHORT0: 0.47, MID0: 0.42, THREE0: 0.344, SKFADE: 0.9, SMOT: 0.04, CORNER: 0.085, CONTEST: 0.155, PULLUP: 0.3, FOUL_RIM: 0.28, DEEP3: 0.016, CLOSE0: 0.18, XPASS: 0.15, SWING: 1.08, SWD: 22, AND1: 0.4, TEND: 0.9, HAB3: 0.15, HABM: 0.07, KICK: 0, PLAYB: 0.1, BREAK: 1.18, CONT: 1.1, STICK: 0.25, OGATE: 0.85, OSLOPE: 0.004, OFLOOR: 0.78,
  CLOCK: 24, WALK: 3.5, LOWMAN: 1, CHARGE: 0.14, TRAVEL: 0.028, MOVSCR: 0.014, TIP: 0.4, AWAY: 0.25, STRIP: 7, FAM: 0.4, SPOTS: 3, SPOTCOST: 0.005, JUMP: 0.15, DENY: 0.08, DENYD1: 1.5, DENYRIM: 1.0, GAMBLE: 0.75, SCRSEE: 0.35, OVERPLAY: 0.09 }); // shot and foul constants, calibrated by tests/balance.js
