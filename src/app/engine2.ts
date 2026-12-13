// Copyright (c) 2026 Shuyang Fei. All rights reserved. Not licensed for use, copying or distribution; see LICENSE.
// The V2 engine (the realism upgrades in src/engine/ai/ and src/engine/physics/) is on for every new game since Dec 3 2026. Each game keeps the
// engine it started with (G.rv), so a game saved before the switch finishes on the engine it began on. ?engine=1 in the
// address starts games on the V1 engine for that page load only: a test baseline on a test machine only (testHost), not something players see or keep.
import { C } from '@sl/coach';
import { testHost } from './v2';

export var ENGINE_KEY = 'sl2.engine'; // the old per-phone switch; no longer read (store.ts drops it)
export function engine2(): boolean {
  return !(testHost() && /[?&]engine=1(?:&|$)/.test(location.search));
}
export function bootEngine(): void { C.v2.engine(engine2()); }
