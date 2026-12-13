// Copyright (c) 2026 Shuyang Fei. All rights reserved. Not licensed for use, copying or distribution; see LICENSE.
import { root } from './root';
import { C } from '@sl/coach';
declare var module: any;
root.Coach = C;
if (typeof module !== 'undefined') module.exports = C;
