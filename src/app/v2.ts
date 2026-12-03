// The "Try V2" switch: one place every V2 piece asks whether to show itself (formats, the new court, engine upgrades,
// friend records). Off by default, so the live game stays V1 until Shuyang turns V2 on for everyone.
// Turn it on from Home ("Try V2"), or open the site with ?v2=1 (and ?v2=0 to turn it off). It is kept on this phone.
import { S as ST } from '@sl/store';

export var V2_KEY = 'sl2.v2';
var cached: boolean | null = null;

export function isV2(): boolean {
  if (cached == null) {
    var q = typeof location !== 'undefined' ? /[?&]v2=([01])/.exec(location.search) : null;
    if (q) ST.set(V2_KEY, q[1] === '1');
    cached = ST.get(V2_KEY, false) === true;
  }
  return cached;
}
export function setV2(on: boolean): void { cached = !!on; ST.set(V2_KEY, cached); }
