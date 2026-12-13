// Copyright (c) 2026 Shuyang Fei. All rights reserved. Not licensed for use, copying or distribution; see LICENSE.
import { root } from './root';
import { S } from '@sl/store';
declare var module: any;
root.SLStore = S;
if (typeof module !== 'undefined' && module.exports) module.exports = S;
