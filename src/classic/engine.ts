import { E } from '@sl/engine';
declare var module: any;
(globalThis as any).BBEngine = E;
if (typeof module !== 'undefined') module.exports = E;
