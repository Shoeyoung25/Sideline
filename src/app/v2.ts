// V2 is the game for everyone since Dec 3 2026 (Shuyang: "take V1 down, make V2 the website"). isV2() is kept so the V2
// pieces still read one switch, but it is always on for players: there is no toggle and nothing saved on the phone can turn
// it off. Classic V1 screens are kept only as a test baseline: ?v2=0 in the address shows them for that page load (not kept).
export var V2_KEY = 'sl2.v2'; // the old per-phone switch; no longer read (store.ts drops it)
var cached: boolean | null = null;

export function isV2(): boolean {
  if (cached == null) cached = !(typeof location !== 'undefined' && /[?&]v2=0(?:&|$)/.test(location.search));
  return cached;
}
