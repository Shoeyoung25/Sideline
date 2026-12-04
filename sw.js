/* Sideline offline support. Tries the network first so a new build shows up at once, but never waits on a bad
   signal: after 3.5 s with no answer it serves the last copy it saw, so lessons and games against the computer
   start fast on a slow network and work with no signal at all. */
var CACHE = 'sideline-v8'; // v8: build stamps are now a hash of the files (Dec 4 2026); older caches are deleted when this worker takes over
var SLOW = 3500;
self.addEventListener('install', function (e) { self.skipWaiting(); });
self.addEventListener('activate', function (e) { e.waitUntil(caches.keys().then(function (ks) { return Promise.all(ks.filter(function (k) { return k !== CACHE; }).map(function (k) { return caches.delete(k); })); }).catch(function () {}).then(function () { return self.clients.claim(); })); });
self.addEventListener('fetch', function (e) {
  var req = e.request; if (req.method !== 'GET') return;
  var url = new URL(req.url);
  if (/firebaseio\.com|firebasedatabase\.app|googleapis\.com\/identitytoolkit/.test(url.host + url.pathname)) return; // live game data is never cached
  if (url.origin === location.origin && /\/version\.json$/.test(url.pathname)) return; // "which build is newest" must come from the server or not at all (index.html gives up after 2.5 s)
  // A game file is asked for with its build (?v=...) and kept under it, so a slow network can never mix one build's files with another's.
  var v = url.searchParams.get('v'), key = url.origin === location.origin ? url.pathname + (v && !/\/(index\.html)?$/.test(url.pathname) ? '?v=' + v : '') : req;
  var net = fetch(req).then(function (res) {
    if (res && (res.ok || res.type === 'opaque')) { var copy = res.clone(); caches.open(CACHE).then(function (c) { return c.put(key, copy).then(function () { return typeof key === 'string' && v ? c.keys().then(function (ks) { return Promise.all(ks.filter(function (k) { var u = new URL(k.url); return u.pathname === url.pathname && u.searchParams.get('v') && u.searchParams.get('v') !== v; }).map(function (k) { return c.delete(k); })); }) : 0; }); }).catch(function () {}); } // (the last build's copy of this file goes)
    return res;
  });
  e.respondWith(caches.open(CACHE).then(function (c) { return c.match(key); }).catch(function () { return null; }).then(function (hit) {
    if (!hit) return net.catch(function () { return Response.error(); });
    if (req.mode === 'navigate' && v) return net.catch(function () { return hit; }); // the page reloading itself for a newer build waits for that build (index.html)
    return new Promise(function (ok) { // whichever comes first: the network, or the saved copy once the network is slow or down
      var done = false, t = setTimeout(function () { if (!done) { done = true; ok(hit); } }, SLOW);
      net.then(function (res) { if (!done) { done = true; clearTimeout(t); ok(res); } }, function () { if (!done) { done = true; clearTimeout(t); ok(hit); } });
    });
  }));
});
