// Copyright (c) 2026 Shuyang Fei. All rights reserved. Not licensed for use, copying or distribution; see LICENSE.
import { root } from './root';
import { E } from '@sl/engine';
declare var module: any;
root.BBEngine = E;
if (typeof module !== 'undefined') module.exports = E;
