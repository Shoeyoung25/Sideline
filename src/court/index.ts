// Copyright (c) 2026 Shuyang Fei. All rights reserved. Not licensed for use, copying or distribution; see LICENSE.
/* The V2 court (Studio Ink, PixiJS): plays a recorded possession (src/contract) at 60 fps. Built on its own into
   /court.js, which the watch screen loads only when "Try V2" is on, so V1 never downloads it. See CODE.md. */
export { courtPlayer } from './player';
export type { CourtData, CourtMeta, CourtCallbacks, CourtPlayer, ReplayHook, ReplayCtx, ReplayOpts } from './player';
export { Motion, RIM, HZ } from './motion';
export type { Body, BallState, Roster, ShotMark } from './motion';
export { Camera } from './camera';
export { rig, ballInHands } from './rig';
export { drawBody } from './body';
export { LOOK, BODY_SCALE, shade } from './look';
export { replayHook } from './replay';
