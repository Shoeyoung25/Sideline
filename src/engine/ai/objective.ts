// @ts-nocheck
// Copyright (c) 2026 Shuyang Fei. All rights reserved. Not licensed for use, copying or distribution; see LICENSE.
/* THE OBJECTIVE: what a trip is playing for, and what waiting is worth (engine restructure, Dec 4 2026).
   Two rules every decision moment shares instead of its own bars and vetoes:
   1. The value of waiting (W). When the man with the ball passes up what he sees, the trip goes on and is worth something: W is the
      average points such trips went on to score, by shot clock, MEASURED from seeded V2 play (tests/wait.js), not tuned by hand. He
      takes an option when what he believes it is worth beats W plus one offset, E.WAIT.K (0.2). The offset is the single knob: his
      believed values carry his habits, the coach's shot call and a read error, and he acts on the best of several noisy looks, so a
      believed number runs above what the same look really yields. (Classic V1, frozen in src/engine-v1, keeps its hand-set clock bars.)
   2. The late-game objective. On the last trip of a game (the coach marks it, o.need3 today) points are worth what they do to the
      result: win 1, tie 0.5, lose 0. A kind of shot that cannot change the result is no option, and when nothing reaches a tie the
      trip plays for as many points as it can get. That one rule gives "down three: only a three" (a two still loses), "down four:
      still a three", and leaves down one or two free. The coach's own shot orders (must3 / must2) stay orders. */
import { E } from '../core';
import { Sim } from '../sim';

// W by shot clock: [shot clock, points the trip went on to score after a pass-up]. Measured on the 9 band seeds (99/7/123, 11/22/33,
// 41/52/63), 4,000 trips each, over two rounds (the bar changes who passes up what, so W was measured again under the new bar and
// averaged in), made monotone: less clock is never worth more. Re-measure with node tests/wait.js; it fails when this table drifts
// from what play really gives. Linear between points; flat outside them.
E.WAIT = {
  K: 0.2,
  TABLE: [[19.5, 1.05], [14.5, 1.05], [13.25, 0.95], [11.75, 0.7], [10, 0.56], [8.5, 0.46], [6, 0.42], [4, 0.4]]
};
export function waitW(sc) {
  var T = E.WAIT.TABLE; if (sc >= T[0][0]) return T[0][1];
  for (var i = 1; i < T.length; i++) if (sc >= T[i][0]) { var a = T[i - 1], b = T[i]; return b[1] + (a[1] - b[1]) * (sc - b[0]) / (a[0] - b[0]); }
  return T[T.length - 1][1];
}
// the bar the best option must clear in decide: what waiting is worth, plus the offset
export function waitBar(sim) { return waitW(sim.sc) + E.WAIT.K; }

// the last trip of a game: what a score of k points is worth for the result (win 1, tie 0.5, lose 0)
export function worth(lead, k) { var m = lead + k; return m > 0 ? 1 : m === 0 ? 0.5 : 0; }
// is a shot worth k points an option on this trip? Only on the last trip does the score decide it.
export function helps(sim, k) {
  var o = sim.o; if (!o || !o.need3) return true;
  var lead = sim.score[sim.offTeam] - sim.score[sim.defTeam], now = worth(lead, 0);
  if (worth(lead, k) > now) return true;
  if (now >= 1) return true; // already winning: any score will do
  return !(worth(lead, 2) > now || worth(lead, 3) > now) && k >= 3; // nothing reaches a tie: as many points as he can
}
// the old vetoes, now read off the objective: a three is the only shot that helps / the coach said take a two
Sim.prototype.need3Now = function () { var o = this.o; return !!((o.must === 3 || !helps(this, 2)) && this.sc > 0.8); };
Sim.prototype.must2Now = function () { return this.o.must === 2 && this.sc > 0.8; };
