// Copyright (c) 2026 Shuyang Fei. All rights reserved. Not licensed for use, copying or distribution; see LICENSE.
/* The page side of the sim worker. run() resolves with the same result Coach.run would give on the page.
   If workers are not available (an old browser, a file:// page, the worker failing to load or answering too slowly),
   it runs the possession on the page instead, so a game never waits on the worker. */
import { SIM_PROTOCOL } from './protocol';
import { runPossession } from './run';
import type { RunRequest, RunResult } from './run';

export interface SimClientOptions { url?: string; timeoutMs?: number; Worker?: any }

export class SimClient {
  private w: any = null;
  private ready: Promise<boolean> | null = null;
  private seq = 0;
  private waiting = new Map<number, { ok: (v: any) => void; no: (e: any) => void; timer: any }>();
  readonly url: string; readonly timeoutMs: number;
  /** where the last run happened: 'worker' or 'page' */
  last: 'worker' | 'page' | '' = '';

  constructor(o: SimClientOptions = {}) {
    this.url = o.url || 'sim-worker.js'; this.timeoutMs = o.timeoutMs || 4000;
    const W = o.Worker || (typeof Worker !== 'undefined' ? Worker : null);
    if (!W) return;
    try {
      this.w = new W(this.url);
      this.w.onmessage = (e: MessageEvent) => { const m = e.data || {}, p = this.waiting.get(m.id); if (!p) return; this.waiting.delete(m.id); clearTimeout(p.timer); m.ok ? p.ok(m.out) : p.no(new Error(m.error)); };
      this.w.onerror = () => this.fail();
      this.ready = this.ask('ping', null, 3000).then((o: any) => !!o && o.protocol === SIM_PROTOCOL).catch(() => false).then((ok) => { if (!ok) this.fail(); return ok; });
    } catch (e) { this.w = null; }
  }

  private fail() { if (this.w) { try { this.w.terminate(); } catch (e) { /* gone */ } } this.w = null; this.waiting.forEach((p) => { clearTimeout(p.timer); p.no(new Error('worker stopped')); }); this.waiting.clear(); }

  private ask(type: string, req: any, ms: number): Promise<any> {
    return new Promise((ok, no) => {
      if (!this.w) { no(new Error('no worker')); return; }
      const id = ++this.seq, timer = setTimeout(() => { this.waiting.delete(id); no(new Error('worker timed out')); }, ms);
      this.waiting.set(id, { ok, no, timer });
      this.w.postMessage({ id, type, req });
    });
  }

  /** Is the worker up? (false: runs happen on the page) */
  async alive(): Promise<boolean> { return this.ready ? this.ready : false; }

  /** One possession. The request must be plain data (it is copied to the worker). */
  async run(req: RunRequest): Promise<RunResult> {
    if (await this.alive()) {
      try { const out = await this.ask('run', req, this.timeoutMs); this.last = 'worker'; return out; } catch (e) { /* fall through to the page */ }
    }
    this.last = 'page';
    return runPossession(JSON.parse(JSON.stringify(req)));
  }

  close() { this.fail(); }
}
