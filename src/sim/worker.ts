// Copyright (c) 2026 Shuyang Fei. All rights reserved. Not licensed for use, copying or distribution; see LICENSE.
/* The sim worker (built to /sim-worker.js): runs possessions off the main thread so the screen never stutters while the
   engine thinks. It carries its own copy of the player data, the engine and the coach, built from the same source as the
   page's, so a seed gives the same possession here as on the page (tests/worker.js checks it).
   Messages in:  { id, type: 'run', req: RunRequest } | { id, type: 'ping' }
   Messages out: { id, ok: true, out } | { id, ok: false, error } */
import { runPossession } from './run';
import { SIM_PROTOCOL } from './protocol';

const self_ = globalThis as any;
self_.onmessage = (e: MessageEvent) => {
  const m = e.data || {};
  try {
    if (m.type === 'ping') { self_.postMessage({ id: m.id, ok: true, out: { protocol: SIM_PROTOCOL } }); return; }
    if (m.type === 'run') { self_.postMessage({ id: m.id, ok: true, out: runPossession(m.req) }); return; }
    self_.postMessage({ id: m.id, ok: false, error: 'unknown message ' + m.type });
  } catch (err: any) {
    self_.postMessage({ id: m.id, ok: false, error: String(err && err.stack || err) });
  }
};
