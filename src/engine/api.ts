// @ts-nocheck
// Copyright (c) 2026 Shuyang Fei. All rights reserved. Not licensed for use, copying or distribution; see LICENSE.
/* engine.js: the engine object (split from engine.js). */
import { BADGE_IDS, Sim } from './sim';
import { CL, CW, RIMY, h2w, hoop, w2h } from './core';

import { E } from './core';
import { BALL_SECURITY, CLOCK, CONTEST, HABITS, MAKE, POINTERS, V1_ONLY, V2_CONTEST, V2_DEFENSE, V2_MAKE, V2_PASSING, V2_PULLUPS, V2_READ, V2_RELEASE, V2_TRANSITION, V2_ZONES } from './tuning';
import { E as V1 } from '../engine-v1/index';

// the engine object (declared in core.ts so every part can reach it while the engine loads)
Object.assign(E, { Sim: Sim, h2w: h2w, w2h: w2h, hoop: hoop, CW: CW, CL: CL, RIMY: RIMY, BADGE_IDS: BADGE_IDS }, MAKE, CONTEST, HABITS, BALL_SECURITY, POINTERS, CLOCK, V1_ONLY); // the tuning, by topic: tuning.ts
// The V2 engine switch (off: the game plays exactly like Classic V1) and its constants. See ai/ and physics/ and tests/engine2.js.
E.REAL = false;
E.V2 = Object.assign({}, V2_MAKE, V2_CONTEST, V2_RELEASE, V2_ZONES, V2_PULLUPS, V2_READ, V2_TRANSITION, V2_PASSING, V2_DEFENSE); // its tuning, by topic: tuning.ts
// what the V2 upgrades add to the public objects (tests/lib/fingerprint.js leaves them out when it compares with Classic V1)
E.V1 = V1; // the frozen Classic V1 engine: a sim made with the switch off is one of its sims
E.V2_API = { E: ['REAL', 'V2', 'V1', 'WAIT'], Sim: ['releaseTime', 'gather', 'updGather', 'flight2', 'rimResult', 'missLanding', 'orbK', 'foulZone', 'puRoom', 'floater', 'chainOut', 'chainStart', 'updTrans', 'endTrans', 'updDefTrans', 'transRead', 'ghost', 'handLag', 'projDist', 'pumpFake', 'cutThrough', 'laneBody', 'passRoute', 'laneBodies', 'forceDrawn', 'waitNow', 'rhythm', 'catchShot', 'rdErr', 'shotRead', 'shotBar', 'wantsShot', 'mateRead'] };
