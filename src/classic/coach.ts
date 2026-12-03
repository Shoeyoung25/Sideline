import { C } from '@sl/coach';
declare var module: any;
(globalThis as any).Coach = C;
if (typeof module !== 'undefined') module.exports = C;
