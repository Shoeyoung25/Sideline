// Copyright (c) 2026 Shuyang Fei. All rights reserved. Not licensed for use, copying or distribution; see LICENSE.
// V2 is the game for everyone since Dec 3 2026 (Shuyang: "take V1 down, make V2 the website"). isV2() is kept so the V2
// pieces still read one switch, but it is always on for players: there is no toggle and nothing saved on the phone can turn
// it off. Classic V1 screens are kept only as a test baseline: ?v2=0 in the address shows them for that page load (not kept), on a
// test machine only.
export var V2_KEY = 'sl2.v2'; // the old per-phone switch; no longer read (store.ts drops it)
var cached: boolean | null = null;

// The test baselines (?v2=0 here, ?engine=1 in engine2.ts) only work on a test machine, never on the live site: players
// always get V2 (Dec 4 2026, Shuyang: "take the old platform down").
export function testHost(): boolean {
  if (typeof location === 'undefined') return false;
  return location.protocol === 'file:' || /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);
}

export function isV2(): boolean {
  if (cached == null) cached = !(testHost() && /[?&]v2=0(?:&|$)/.test(location.search));
  return cached;
}
