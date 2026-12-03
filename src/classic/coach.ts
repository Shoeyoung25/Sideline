import { root } from './root';
import { C } from '@sl/coach';
declare var module: any;
root.Coach = C;
if (typeof module !== 'undefined') module.exports = C;
