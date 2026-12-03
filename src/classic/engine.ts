import { root } from './root';
import { E } from '@sl/engine';
declare var module: any;
root.BBEngine = E;
if (typeof module !== 'undefined') module.exports = E;
