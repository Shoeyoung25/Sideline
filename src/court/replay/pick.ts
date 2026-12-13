// Copyright (c) 2026 Shuyang Fei. All rights reserved. Not licensed for use, copying or distribution; see LICENSE.
/* When is a slow-mo worth it? Not every shot (Shuyang, Dec 3 2026): only the moments a player wants to see again.
   pickReplay looks at the possession's last shot and the game situation and returns it with a reason, or null.

   Always:      a game decider (the last possession, or the last 24 s of a live 4th quarter, and the shot ties, wins or loses it),
                a block, a dunk.
   Usually:     a contested three that drops; a late shot (last 3 possessions) that takes or ties the lead; a tough contested
                make at the rim or from mid-range.
   Never twice in a row unless it decides the game, and at most about one possession in three otherwise. */
import type { Flight, Recording } from '../../contract';

export interface PickContext {
  score: [number, number];   // score BEFORE this possession (team 0, team 1)
  possLeft: number;          // possessions left in the game including this one (0 or 1 = this is the last)
  clockLeft?: number;        // live 4th quarter: game seconds left when the shot went up
  sinceLast: number;         // possessions since the last slow-mo (large if never)
  reducedMotion?: boolean;   // the player asked for less motion: only game deciders
}
export interface Pick { flight: number; why: 'decider' | 'block' | 'dunk' | 'tough three' | 'lead' | 'tough make'; score: number }

export function scoreShot(rec: Recording, f: Flight, ctx: PickContext): Pick | null {
  const s = f.shot; if (!s || f.kind !== 'shot') return null;
  const off = rec.off, mine = ctx.score[off], theirs = ctx.score[1 - off], after = mine + (s.make ? s.pts : 0);
  const last = ctx.possLeft <= 1 || (ctx.clockLeft != null && ctx.clockLeft <= 24);
  const swing = (mine < theirs && after >= theirs) || (mine === theirs && after > theirs); // it ties or takes the lead
  if (last && (s.make ? swing : mine <= theirs && mine + s.pts >= theirs)) return { flight: f.id, why: 'decider', score: 5 }; // made it, or missed the one that would have
  if (s.result === 'blocked') return { flight: f.id, why: 'block', score: 3.2 };
  if (s.make && s.label === 'dunk') return { flight: f.id, why: 'dunk', score: 3 };
  if (s.make && ctx.possLeft <= 3 && swing) return { flight: f.id, why: 'lead', score: 2.8 };
  if (s.make && s.type === 'three' && s.contestBy >= 0 && s.open < 45) return { flight: f.id, why: 'tough three', score: 2.6 };
  if (s.make && s.contestBy >= 0 && s.open < 25) return { flight: f.id, why: 'tough make', score: 1.8 };
  return null;
}

export function pickReplay(rec: Recording, ctx: PickContext): Pick | null {
  const shots = rec.flights.filter((f) => f.kind === 'shot' && f.shot);
  if (!shots.length) return null;
  const p = scoreShot(rec, shots[shots.length - 1], ctx); // the shot that ended the possession
  if (!p) return null;
  if (ctx.reducedMotion && p.why !== 'decider') return null;
  if (p.score >= 4) return p;                          // deciders always
  if (ctx.sinceLast < 1) return null;                  // never two in a row
  if (p.score >= 3) return p;                          // blocks and dunks
  if (p.score >= 2.5) return ctx.sinceLast >= 2 ? p : null;
  return ctx.sinceLast >= 4 ? p : null;
}
