// Draws the iPhone app's icon (1024 x 1024, no transparency, as App Store Connect requires) and its launch screen
// (2732 x 2732) with headless Chromium, so both stay sharp and match the web app: the icon is the same court mark as
// icon-512.png, drawn as vectors; the launch screen is the same night navy, wordmark and orange bar as the boot screen
// in index.html, so the launch screen hands over to the game without a jump.
// node native/scripts/app-art.js
const { chromium } = require('playwright'), fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..', '..'), assets = path.join(__dirname, '..', 'ios/App/App/Assets.xcassets');
const font = fs.readFileSync(path.join(root, 'fonts/archivo-latin.woff2')).toString('base64');

// the court mark, in the coordinates of the 512 px web icon
const ICON = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="1024" height="1024">
  <defs><radialGradient id="bg" cx="50%" cy="50%" r="71%"><stop offset="0" stop-color="#162956"/><stop offset="1" stop-color="#13234c"/></radialGradient></defs>
  <rect width="512" height="512" fill="url(#bg)"/>
  <g fill="none" stroke="#fffdf8" stroke-width="10">
    <path d="M43.5 -10 V150 A212.5 135 0 0 0 468.5 150 V-10"/>
    <rect x="175.5" y="-10" width="160" height="199.5" fill="#1c3270"/>
    <path d="M196 189.5 A60 60 0 0 0 316 189.5"/>
  </g>
  <rect x="216" y="34" width="80" height="9" fill="#fffdf8"/>
  <circle cx="256" cy="61.5" r="18.75" fill="none" stroke="#ff7a1a" stroke-width="11.5"/>
  <circle cx="259" cy="366" r="86" fill="#0b1531" opacity=".55"/>
  <circle cx="252" cy="358" r="86" fill="#0b1531"/>
  <circle cx="252" cy="358" r="73" fill="#fffdf8"/>
  <circle cx="338" cy="272" r="48" fill="#0b1531"/>
  <circle cx="338" cy="272" r="39" fill="#ff7a1a"/>
  <path d="M338 233 V311 M299 272 H377" stroke="#0b1531" stroke-width="8"/>
</svg>`;

const SPLASH = `<!doctype html><html><head><style>
  @font-face { font-family: Archivo; src: url(data:font/woff2;base64,${font}) format('woff2'); font-weight: 100 900; font-stretch: 62% 125%; }
  html, body { margin: 0; width: 2732px; height: 2732px; background: #0b1531; }
  body { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 46px; }
  b { font: 900 176px/.9 Archivo; font-stretch: 125%; text-transform: uppercase; color: #fffdf8; }
  i { width: 182px; height: 20px; border-radius: 10px; background: #ff7a1a; transform: scaleX(.6); }
</style></head><body><b>Sideline</b><i></i></body></html>`;

(async () => {
  const b = await chromium.launch();
  const pg = await b.newPage({ viewport: { width: 1024, height: 1024 } });
  await pg.setContent(`<html><body style="margin:0">${ICON}</body></html>`);
  const icon = path.join(assets, 'AppIcon.appiconset/AppIcon-512@2x.png');
  await pg.screenshot({ path: icon, omitBackground: false });
  await pg.setViewportSize({ width: 2732, height: 2732 });
  await pg.setContent(SPLASH); await pg.evaluate('document.fonts.ready');
  const splash = path.join(assets, 'Splash.imageset/splash-2732x2732.png');
  await pg.screenshot({ path: splash });
  for (const n of ['-1', '-2']) fs.copyFileSync(splash, splash.replace('.png', n + '.png'));
  await b.close();
  console.log('wrote', path.relative(root, icon), 'and the launch screen');
})();
