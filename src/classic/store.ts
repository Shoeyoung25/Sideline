import { S } from '@sl/store';
declare var module: any;
(globalThis as any).SLStore = S;
if (typeof module !== 'undefined' && module.exports) module.exports = S;
