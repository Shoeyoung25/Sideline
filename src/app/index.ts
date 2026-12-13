// Copyright (c) 2026 Shuyang Fei. All rights reserved. Not licensed for use, copying or distribution; see LICENSE.
// The screens and game flow, part by part in the order the original app.js ran them. start.ts boots the game.
import './base';
import './v2';
import './sound';
import './frame';
import './cards';
import './home';
import './lessons';
import './cpu';
import './games';
import './auction';
import './offense';
import './draw';
import './defense';
import './watch';
import './quarter';
import './friend';
import './gamelist';
import './record';
import { boot } from './start';
import { bootEngine } from './engine2';
import { bootNative } from './native';

bootEngine(); // the V2 engine switch (off unless ?engine=2 turned it on on this phone)
boot();
bootNative();
