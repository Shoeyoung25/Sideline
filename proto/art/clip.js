// node proto/art/clip.js <outdir> : one full loop (live + replay) of each style, portrait 390 and sideways
const { chromium } = require('playwright'), path = require('path'), fs = require('fs');
const root = path.join(__dirname, '..', '..'), out = process.argv[2];
const sizes = (process.env.SIZES || '390:390x844,side:844x390').split(',').map(s => { const [n, d] = s.split(':'); const [w, h] = d.split('x').map(Number); return [n, w, h]; });
(async () => {
  const b = await chromium.launch();
  for (const st of (process.env.STYLES || 'ink,broadcast,token').split(',')) for (const [n, w, h] of sizes) {
    const dir = path.join(out, st + '-' + n); fs.rmSync(dir, { recursive: true, force: true });
    const ctx = await b.newContext({ viewport: { width: w, height: h }, recordVideo: { dir, size: { width: w, height: h } } });
    await ctx.route('http://art.local/**', r => { const f = path.join(root, new URL(r.request().url()).pathname); fs.existsSync(f) ? r.fulfill({ path: f }) : r.fulfill({ status: 404 }); });
    const pg = await ctx.newPage(); await pg.goto(`http://art.local/proto/art/index.html?style=${st}`); await pg.waitForTimeout(16800); await ctx.close();
    const vid = fs.readdirSync(dir)[0]; fs.renameSync(path.join(dir, vid), path.join(out, `${st}-${n}.webm`)); fs.rmSync(dir, { recursive: true });
    console.log('done', st, n);
  }
  await b.close();
})();
