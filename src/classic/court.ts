// Copyright (c) 2026 Shuyang Fei. All rights reserved. Not licensed for use, copying or distribution; see LICENSE.
/* Builds /court.js: the V2 court with PixiJS inside, as the global SLCourt. Loaded on demand (src/app/court2.ts). */
import * as SLCourt from '@sl/court';
(typeof window !== 'undefined' ? window : (globalThis as any)).SLCourt = Object.assign({}, SLCourt); // a plain object (a module namespace is frozen), so a hook can be set on it
