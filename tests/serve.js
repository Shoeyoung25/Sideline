// Shared test server for the browser tests: serves this repo at http://localhost:8765/ inside Playwright itself, so no
// separate web server has to be started (and nothing listens on a port).
//   node -r ./tests/serve.js tests/browser.js      every browser and page that test opens is served from disk
//   require('./serve.js').serve(contextOrPage)      or hook one context or page by hand
// Requests to localhost:8765 are answered from the files in the repo root; everything else goes out as normal (the tests
// stub the friend-game library themselves). A route a test adds on its page still wins over this one.
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..'), ORIGIN = 'http://localhost:8765';
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.mjs': 'application/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.woff': 'font/woff', '.txt': 'text/plain; charset=utf-8' };

function answer(route) {
  const url = new URL(route.request().url());
  let rel = decodeURIComponent(url.pathname); if (rel.endsWith('/')) rel += 'index.html';
  const file = path.join(ROOT, path.normalize(rel));
  if (!file.startsWith(ROOT + path.sep) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) return route.fulfill({ status: 404, body: 'not found' });
  return route.fulfill({ status: 200, contentType: TYPES[path.extname(file)] || 'application/octet-stream', headers: { 'cache-control': 'no-store' }, body: fs.readFileSync(file) });
}

const hooked = new WeakSet();
function serve(target) { // a BrowserContext or a Page
  if (!target || hooked.has(target)) return target;
  hooked.add(target);
  return target.route(ORIGIN + '/**', answer).then(() => target);
}

// With node -r: hook every context any test opens.
function patch(browserType) {
  if (!browserType || browserType.__slServe) return; browserType.__slServe = true;
  const launch = browserType.launch.bind(browserType);
  browserType.launch = async function (opts) {
    const b = await launch(opts), newContext = b.newContext.bind(b), newPage = b.newPage.bind(b);
    b.newContext = async function (o) { const c = await newContext(o); await serve(c); return c; };
    b.newPage = async function (o) { const p = await newPage(o); await serve(p.context()); return p; };
    return b;
  };
}
try { const pw = require('playwright'); patch(pw.chromium); patch(pw.webkit); patch(pw.firefox); } catch (e) { /* playwright not installed: serve() still works for callers that pass their own */ }

module.exports = { serve, ORIGIN, ROOT };
