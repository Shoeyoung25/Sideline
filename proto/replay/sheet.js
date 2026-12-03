// Contact sheets of the replay: node proto/replay/sheet.js <shot index> <frames> [w h] -> /tmp/rp/sheet-<i>.png
const { chromium } = require('playwright'), path = require('path'), fs = require('fs'), { execSync } = require('child_process');
(async () => {
  const i = +process.argv[2] || 0, n = +process.argv[3] || 12, w = +process.argv[4] || 390, h = +process.argv[5] || 844;
  const b = await chromium.launch(), pg = await b.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
  const errs = []; pg.on('pageerror', (e) => errs.push(e.message)); pg.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  await pg.goto('file://' + path.join(__dirname, 'index.html') + '?shot=' + i + '&t=0');
  await pg.waitForTimeout(400);
  const len = await pg.evaluate(() => window.__len());
  const ts = process.argv[6] ? process.argv[6].split(',').map(Number) : Array.from({ length: n }, (_, k) => k / (n - 1) * len);
  fs.mkdirSync('/tmp/rp', { recursive: true }); const files = [];
  for (let k = 0; k < ts.length; k++) { await pg.evaluate(([i, t]) => window.__seek(i, t), [i, ts[k]]); await pg.waitForTimeout(60); const f = `/tmp/rp/f${i}-${k}.png`; await pg.screenshot({ path: f, clip: { x: 0, y: 0, width: w, height: h - 56 } }); files.push(f); }
  console.log('len', len.toFixed(1), 'errors', errs.slice(0, 3), JSON.stringify(await pg.evaluate(() => window.__plan())));
  await b.close();
  execSync(`montage ${files.join(' ')} -tile ${Math.min(6, ts.length)}x -geometry +2+2 -background '#333' /tmp/rp/sheet-${i}.png`);
})();
