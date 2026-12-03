// Bundle for the review page: the replay modules on window.Replay.
import { plan } from '../../src/court/replay/plan';
import { timeline, cameraPath, drawFrame, cast } from '../../src/court/replay/scene';
(globalThis as any).Replay = { plan, timeline, cameraPath, drawFrame, cast };
