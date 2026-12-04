// @ts-nocheck
/* engine.js: the engine object (split from engine.js). */
import { BADGE_IDS, Sim } from './sim';
import { CL, CW, RIMY, h2w, hoop, w2h } from './core';

import { E } from './core';
import { E as V1 } from '../engine-v1/index';

// the engine object (declared in core.ts so every part can reach it while the engine loads)
Object.assign(E, { Sim: Sim, h2w: h2w, w2h: w2h, hoop: hoop, CW: CW, CL: CL, RIMY: RIMY, BADGE_IDS: BADGE_IDS, BADGE_BASE: 0.025, TO_K: 1.6, ZC: 0.008, ZRIM: 0.014, FREE: 0.05,
  RIM0: 0.70, RIMC: 0.16, RIMK: 0.30, WALL: 0.3, TAG: 0.35, SHORT0: 0.47, MID0: 0.42, THREE0: 0.344, SKFADE: 0.9, SMOT: 0.04, CORNER: 0.085, CONTEST: 0.155, PULLUP: 0.3, FOUL_RIM: 0.28, DEEP3: 0.016, CLOSE0: 0.18, XPASS: 0.15, SWING: 1.08, SWD: 22, AND1: 0.4, TEND: 0.9, HAB3: 0.15, HABM: 0.07, KICK: 0, PLAYB: 0.1, BREAK: 1.18, CONT: 1.1, STICK: 0.25, OGATE: 0.85, OSLOPE: 0.004, OFLOOR: 0.78,
  CLOCK: 24, WALK: 3.5, LOWMAN: 1, CHARGE: 0.14, TRAVEL: 0.028, MOVSCR: 0.014, TIP: 0.4, AWAY: 0.25, STRIP: 7, FAM: 0.4, SPOTS: 3, SPOTCOST: 0.005, JUMP: 0.15, DENY: 0.08, DENYD1: 1.5, DENYRIM: 1.0, GAMBLE: 0.75, SCRSEE: 0.35, OVERPLAY: 0.09 });
// The V2 engine switch (off: the game plays exactly like Classic V1) and its constants. See ai/ and physics/ and tests/engine2.js.
E.REAL = false;
E.V2 = { OVER_T: 0.6, FT_P: 0.78, CTR: { mini: 0.15, mis: 0.15, ace: 0.25, phy: 0.11, gia: 0.09, pos: 0.06, str: 0.0065, wal: 0.1, acer: 0.12 }, REL_CS: 0.66, REL_SK: 0.007, REL_MIN: 0.4, REL_MAX: 0.75, REL_LEFT: 0.15, REL_PU: 0.36, REL_RIM: 0.1, REL_DUNK: 0.2, REL_POST: 0.3, ENTRY: 45, HAND: 0.2, HAND_RIM: 0.1, PROJ: 1, CLGAP: 0.7, SB: 0.08, PU3: 0.01, PU3D: 3.0, PU_TIGHT: 0.08, PU_OPEN: 0.55, PU_STICK: 0.35, PU_PLAN: 0.03, FORGET_D1: 3.5, PU_STICK_D1: 4.0, PU_PLAN_D1: 3.4, FORCE0: 0.15, FORCE_IQ: 0.5, PFV: 6, DRIBV: 0.9, PU_MID: 0.15, PU_D1S: 2.2, PULLUP: 0.1, FLOAT: 0.4, KICKS: 0.2, PUSH_BACK: 2, OPEN0: -0.04, MIDCUT: 0.1, TRANS_MAX: 5, TRANS_BAR: 1.36, TRANS3: 0.2, B3: 0.125, CK: 1.74, RHY: 0.1, RHY_T: 1.1, READ: { N: { rim: 0.5, short: 0.46, mid: 0.45, three: 0.27 }, A: 3.5, L: 0.3, FOUL: 1, SEE0: 0.5, EARLY: 0.04, LATE: -0.08, PACE: 0.04, STALE: 0.06, T: 0.8, ERR: 0.25, FLT: 0.5, M: 0.06, XP: 0.06, K: 0.4, POST: 0.4 }, HABD: 2.5, COR: 0.05, OFFSCR: 0.4, MOVE: 0.12, RHY3: -0.09, ICE_STUN: 0.12, ICE_BEAT: 0.05, USE0: 0.33, USE: 0.08, FLOATX: 0, TRANS_DRV: 0.12, SPR0: 15, SPRK: 8,
  ORB_RIM: 1.9, ORB_SHORT: 1, ORB_MID: 0.75, ORB_THREE: 1.25, FOUL_RIM: 0.2, FOUL_SHORT: 0.1, FOUL_MID: 0.085, FOUL_THREE: 0.03,
  BODY: 0.12, BODYW: 1.3, REACH: 4.5, GLUE: 2.6,
  CLTAU: 0.75, CLV0: 12, CLVK: 5, CLMAN: 1, RANGE_P: 0.412, HOME_R: 0.6, DREB: 1.17, ZSW: 6, CORNER_H: 0.1 }; // a body in the line of a pass (ai/vision.ts laneBody) // shot and foul constants, calibrated by tests/balance.js
// what the V2 upgrades add to the public objects (tests/lib/fingerprint.js leaves them out when it compares with Classic V1)
E.V1 = V1; // the frozen Classic V1 engine: a sim made with the switch off is one of its sims
E.V2_API = { E: ['REAL', 'V2', 'V1', 'WAIT'], Sim: ['releaseTime', 'gather', 'updGather', 'flight2', 'rimResult', 'missLanding', 'orbK', 'foulZone', 'puRoom', 'floater', 'chainOut', 'chainStart', 'updTrans', 'endTrans', 'updDefTrans', 'transRead', 'ghost', 'handLag', 'projDist', 'pumpFake', 'cutThrough', 'laneBody', 'passRoute', 'laneBodies', 'forceDrawn', 'waitNow', 'rhythm', 'catchShot', 'rdErr', 'shotRead', 'shotBar', 'wantsShot', 'mateRead'] };
