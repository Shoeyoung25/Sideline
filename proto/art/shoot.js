// node proto/art/shoot.js <outdir> [style,...] : stills of each style at three sizes, live and replay
const { chromium } = require('playwright'), path = require('path'), fs = require('fs');
const root = path.join(__dirname, '..', '..'), out = process.argv[2] || '/tmp/art', styles = (process.argv[3] || 'ink,broadcast,token').split(',');
const sizes = { '320': [320, 568], '390': [390, 844], 'side': [844, 390] }, shots = (process.argv[4] || 'freeze=3.2,freeze=6.3,freeze=6.9,replay=3.4').split(',');
fs.mkdirSync(out, { recursive: true });
(async () => {
  const b = await chromium.launch(), errs = [];
  for (const st of styles) for (const [sz, [w, h]] of Object.entries(sizes)) {
    const ctx = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: +(process.env.DPR || 1) });
    await ctx.route('http://art.local/**', r => { const f = path.join(root, new URL(r.request().url()).pathname); fs.existsSync(f) ? r.fulfill({ path: f }) : r.fulfill({ status: 404 }); });
    const pg = await ctx.newPage(); pg.on('pageerror', e => errs.push(st + ' ' + e.message)); pg.on('console', m => { if (m.type() === 'error') errs.push(st + ' ' + m.text()); });
    for (const s of shots) { await pg.goto(`http://art.local/proto/art/index.html?style=${st}&${s}`); await pg.waitForSelector('body[data-ready]', { timeout: 8000 }).catch(() => errs.push('timeout ' + st + s)); await pg.waitForTimeout(150); await pg.screenshot({ path: `${out}/${st}-${sz}-${s.replace('=', '')}.png` }); }
    await ctx.close();
  }
  await b.close(); console.log(errs.length ? errs.join('\n') : 'no errors');
})();
