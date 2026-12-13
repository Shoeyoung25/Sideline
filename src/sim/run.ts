// Copyright (c) 2026 Shuyang Fei. All rights reserved. Not licensed for use, copying or distribution; see LICENSE.
/* One possession, the same way the screens run it (Coach.run), optionally recorded in the event contract.
   Runs on the main thread or inside the sim worker: same code, same seed, same result. */
import { C } from '@sl/coach';
import type { Recording } from '@sl/contract';
import { Recorder } from './record';

export interface RunRequest {
  G: any;          // the game: teams, off, score, hist, hot, pos, total, clutch...
  po: any;         // the offense plan (Coach.offPlan)
  pd: any;         // the defense plan (Coach.defPlan)
  seed: number;
  opt?: any;       // Coach.run options (sharp, ...): plain data only
  record?: boolean; // also return the event contract Recording
}
export interface RunResult { res: any; rec: Recording | null; ms: number }

const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

export function runPossession(q: RunRequest): RunResult {
  const t0 = now(), rec = q.record ? new Recorder(q.seed) : null;
  const opt = Object.assign({}, q.opt || {}); if (rec) opt.watch = rec.watch;
  const res = C.run(q.G, q.po, q.pd, q.seed, opt);
  return { res, rec: rec ? rec.finish() : null, ms: Math.round(now() - t0) };
}
