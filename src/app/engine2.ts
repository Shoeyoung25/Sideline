// The V2 engine switch (separate from "Try V2", which shows the new screens): the realism upgrades in src/engine/real.ts.
// Off by default, and it stays off for everyone until Shuyang has played both engines and says yes. Open the site with
// ?engine=2 to turn it on on this phone, ?engine=1 to go back. Each game keeps the engine it started with (G.rv).
import { S as ST } from '@sl/store';
import { C } from '@sl/coach';

export var ENGINE_KEY = 'sl2.engine';
export function engine2(): boolean {
  var q = typeof location !== 'undefined' ? /[?&]engine=([12])/.exec(location.search) : null;
  if (q) ST.set(ENGINE_KEY, q[1] === '2');
  return ST.get(ENGINE_KEY, false) === true;
}
export function bootEngine(): void { C.v2.engine(engine2()); }
