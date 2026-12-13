// Copyright (c) 2026 Shuyang Fei. All rights reserved. Not licensed for use, copying or distribution; see LICENSE.
// The parts of PixiJS the V2 court draws with, and nothing else. scripts/build.mjs points court.js's `pixi.js` imports
// here; the source still imports from 'pixi.js' (types, Vite dev server). The full package entry registers every feature
// PixiJS has (events, accessibility, filters, sprite sheets, compressed textures, DOM overlays, the WebGPU and Canvas
// renderers) and court.js carried all of it. The court only uses Container, Graphics and Text on the WebGL renderer,
// and src/app/court2.ts loads court.js only after it has found WebGL, so the rest never ran.
import '../../node_modules/pixi.js/lib/rendering/init.mjs';
import '../../node_modules/pixi.js/lib/app/init.mjs';
import '../../node_modules/pixi.js/lib/scene/graphics/init.mjs';
import '../../node_modules/pixi.js/lib/scene/text/init.mjs';
export { Application } from '../../node_modules/pixi.js/lib/app/Application.mjs';
export { Container } from '../../node_modules/pixi.js/lib/scene/container/Container.mjs';
export { Graphics } from '../../node_modules/pixi.js/lib/scene/graphics/shared/Graphics.mjs';
export { Text } from '../../node_modules/pixi.js/lib/scene/text/Text.mjs';
export { Ticker } from '../../node_modules/pixi.js/lib/ticker/Ticker.mjs';
export { EventsTicker } from '../../node_modules/pixi.js/lib/events/EventTicker.mjs';
