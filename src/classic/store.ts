import { root } from './root';
import { S } from '@sl/store';
declare var module: any;
root.SLStore = S;
if (typeof module !== 'undefined' && module.exports) module.exports = S;
