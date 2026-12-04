// One link (Dec 4 2026): Sideline lives at one address; the other address it was once published at forwards there and
// carries the phone's saved games and friend account along, and an open Sideline picks up a new build without anyone
// reloading by hand. Both addresses are served from this repo inside Playwright (no network).   node tests/onelink.js
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..'), INDEX = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const m = INDEX.match(/home: '([^']+)', old: \[\['([^']+)', '([^']+)'\]\]/);
if (!m) { console.log('FAIL index.html has no one-link addresses'); process.exit(1); }
const HOME = m[1], OLD = 'https://' + m[2] + m[3] + '/', HOME_PATH = new URL(HOME).pathname, OLD_PATH = m[3];
let fails = 0; function ok(c, msg) { console.log((c ? 'ok   ' : 'FAIL ') + msg); if (!c) fails++; }
// Only the game can be opened on either address: every top-level folder that is not part of the game is sent back to the
// game on Cloudflare (_redirects) and left out of GitHub Pages (_config.yml). Old copies (V1 in classic/) stay in the repo.
{ const GAME = new Set(['fonts', 'vendor', 'node_modules']), redir = fs.readFileSync(path.join(ROOT, '_redirects'), 'utf8'), jek = fs.readFileSync(path.join(ROOT, '_config.yml'), 'utf8');
  const dirs = fs.readdirSync(ROOT, { withFileTypes: true }).filter((d) => d.isDirectory() && !d.name.startsWith('.') && !GAME.has(d.name)).map((d) => d.name);
  ok(dirs.includes('classic'), 'the repo still keeps V1 in classic/');
  for (const d of dirs) ok(new RegExp('^/' + d + '/\\*\\s+/\\s+30[12]$', 'm').test(redir) && new RegExp('exclude:.*\\b' + d + '\\b').test(jek), d + '/ cannot be opened on either address'); }
const TYPES = { '.html': 'text/html', '.js': 'application/javascript', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.woff2': 'font/woff2' };
const SEED = `<!doctype html><script>
  window.seed = function (ls, fb) { localStorage.clear(); for (var k in ls) localStorage.setItem(k, ls[k]);
    return new Promise(function (ok) { var r = indexedDB.open('firebaseLocalStorageDb', 1);
      r.onupgradeneeded = function () { r.result.createObjectStore('firebaseLocalStorage', { keyPath: 'fbase_key' }); };
      r.onsuccess = function () { var tx = r.result.transaction('firebaseLocalStorage', 'readwrite'), st = tx.objectStore('firebaseLocalStorage'); st.clear(); fb.forEach(function (x) { st.put(x); }); tx.oncomplete = function () { r.result.close(); ok(true); }; }; }); };
  window.dump = function () { var ls = {}; for (var i = 0; i < localStorage.length; i++) { var k = localStorage.key(i); ls[k] = localStorage.getItem(k); }
    return new Promise(function (ok) { var r = indexedDB.open('firebaseLocalStorageDb', 1);
      r.onupgradeneeded = function () { r.result.createObjectStore('firebaseLocalStorage', { keyPath: 'fbase_key' }); };
      r.onsuccess = function () { var q = r.result.transaction('firebaseLocalStorage', 'readonly').objectStore('firebaseLocalStorage').getAll(); q.onsuccess = function () { r.result.close(); ok({ ls: ls, fb: q.result }); }; }; }); };
</script>`;
const AUTH = { fbase_key: 'firebase:authUser:KEY:[DEFAULT]', value: { uid: 'coach-on-the-old-link', stsTokenManager: { refreshToken: 'r1' } } };

(async () => {
  const b = await chromium.launch();
  let version = null; // what version.json answers (null: the committed file)
  async function context() {
    const ctx = await b.newContext({ serviceWorkers: 'block', viewport: { width: 390, height: 800 }, reducedMotion: 'reduce' });
    const serve = (prefix) => (r) => {
      const u = new URL(r.request().url()); let p = u.pathname.slice(prefix.length - 1); if (p.endsWith('/')) p += 'index.html';
      if (p === '/seed.html') return r.fulfill({ status: 200, contentType: 'text/html', body: SEED });
      if (p === '/version.json' && version) return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ v: version }) });
      const f = path.join(ROOT, path.normalize(p));
      if (!f.startsWith(ROOT + path.sep) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) return r.fulfill({ status: 404, body: 'not found' });
      return r.fulfill({ status: 200, contentType: TYPES[path.extname(f)] || 'application/octet-stream', body: fs.readFileSync(f) });
    };
    await ctx.route(new URL(HOME).origin + HOME_PATH + '**', serve(HOME_PATH));
    await ctx.route(new URL(OLD).origin + OLD_PATH + '/**', serve(OLD_PATH + '/'));
    await ctx.route('**/vendor/firebase-*', (r) => r.fulfill({ status: 200, contentType: 'application/javascript', body: '' }));
    await ctx.route(/firebaseio\.com|googleapis\.com/, (r) => r.abort());
    return ctx;
  }
  async function seedAt(ctx, base, ls, fb) { const pg = await ctx.newPage(); await pg.goto(base + 'seed.html'); await pg.evaluate(([l, f]) => window.seed(l, f), [ls, fb]); await pg.close(); }
  async function dumpAt(ctx, base) { const pg = await ctx.newPage(); await pg.goto(base + 'seed.html'); const d = await pg.evaluate(() => window.dump()); await pg.close(); return d; }

  // 1. The old link forwards to the one link with the saved games and the friend account, and keeps a friend invite
  {
    const ctx = await context();
    await seedAt(ctx, OLD, { 'sl2.v': '2', 'sl2.coachName': '"Old Link Coach"', 'sl2.learn': JSON.stringify({ l1: 1, l2: 1 }), 'sideline.sound': 'false' }, [AUTH]);
    const pg = await ctx.newPage(), errs = []; pg.on('pageerror', (e) => errs.push(String(e)));
    await pg.goto(OLD + '?g=AB12&v=old');
    await pg.waitForURL((u) => u.href.startsWith(HOME), { timeout: 10000 });
    await pg.waitForFunction('window.__sl', null, { timeout: 20000 });
    const u = new URL(pg.url());
    ok(u.searchParams.get('g') === 'AB12', 'the friend invite code rides along to the one link: ' + u.search);
    ok(!u.hash, 'the saved data is taken out of the address at once');
    const d = await dumpAt(ctx, HOME);
    ok(d.ls['sl2.coachName'] === '"Old Link Coach"' && d.ls['sl2.learn'] === JSON.stringify({ l1: 1, l2: 1 }) && d.ls['sideline.sound'] === 'false', 'saved games, lessons and settings arrive at the one link');
    ok(d.fb.length === 1 && d.fb[0].value.uid === 'coach-on-the-old-link', 'the friend account arrives at the one link');
    ok(!errs.length, 'no page errors ' + errs.join(' '));
    const old = await dumpAt(ctx, OLD);
    ok(old.ls['sl2.coachName'] === '"Old Link Coach"', 'the old link keeps its own copy (nothing is lost if the move is cut off)');
    await ctx.close();
  }

  // 2. A phone that already plays more at the one link keeps what it has there
  {
    const ctx = await context();
    await seedAt(ctx, HOME, { 'sl2.v': '2', 'sl2.coachName': '"Home Coach"', 'sl2.learn': JSON.stringify({ l1: 1, l2: 1, l3: 1, l4: 1, l5: 1, l6: 1 }) }, [{ fbase_key: AUTH.fbase_key, value: { uid: 'coach-at-home' } }]);
    await seedAt(ctx, OLD, { 'sl2.v': '2', 'sl2.coachName': '"Old"' }, [AUTH]);
    const pg = await ctx.newPage(); await pg.goto(OLD); await pg.waitForURL((u) => u.href.startsWith(HOME), { timeout: 10000 }); await pg.waitForFunction('window.__sl', null, { timeout: 20000 });
    const d = await dumpAt(ctx, HOME);
    ok(d.ls['sl2.coachName'] === '"Home Coach"' && d.fb[0].value.uid === 'coach-at-home', 'the bigger saved data wins: the one link keeps its own games and account');
    await ctx.close();
  }

  // 3. Nothing saved on the old link: a plain forward
  {
    const ctx = await context();
    const pg = await ctx.newPage(); await pg.goto(OLD); await pg.waitForURL((u) => u.href.startsWith(HOME), { timeout: 10000 }); await pg.waitForFunction('window.__sl', null, { timeout: 20000 });
    ok(!new URL(pg.url()).hash, 'an empty phone is forwarded with nothing in the address');
    await ctx.close();
  }

  // 4. An open Sideline picks up a new build when it comes back to the screen, on the home screen only
  {
    const ctx = await context(); version = null;
    const pg = await ctx.newPage(); await pg.goto(HOME); await pg.waitForFunction('window.__sl', null, { timeout: 20000 });
    const first = await pg.evaluate('window.SIDELINE_BUILD');
    await pg.evaluate('__sl.go("games")'); version = 'newer-build';
    await pg.evaluate('window.sidelineUpdateCheck()'); await pg.waitForTimeout(800);
    ok(await pg.evaluate('window.SIDELINE_BUILD') === first && await pg.evaluate('__sl.state().V') === 'games', 'away from the home screen, the new build waits (never mid-game)');
    await pg.evaluate('__sl.go("home")');
    await pg.waitForURL(/[?&]v=newer-build/, { timeout: 30000 });
    await pg.waitForFunction('window.__sl', null, { timeout: 20000 });
    ok(true, 'back on the home screen, it reloads into the new build');
    version = null; await ctx.close();
  }

  // 5. The V1 test baselines are closed on the live site
  {
    ok(/testHost\(\) && \/\[\?&\]v2=0/.test(fs.readFileSync(path.join(ROOT, 'src/app/v2.ts'), 'utf8')) && /testHost\(\) && \/\[\?&\]engine=1/.test(fs.readFileSync(path.join(ROOT, 'src/app/engine2.ts'), 'utf8')), '?v2=0 and ?engine=1 only work on a test machine');
  }

  await b.close();
  console.log(fails ? fails + ' failed' : 'all one-link checks pass');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
