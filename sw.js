/* Sideline offline support. Always tries the network first so a new build shows up at once;
   falls back to the last copy it saw, so Challenges and games against the computer work with no signal. */
var CACHE = 'sideline-v4';
self.addEventListener('install', function (e) { self.skipWaiting(); });
self.addEventListener('activate', function (e) { e.waitUntil(self.clients.claim()); });
self.addEventListener('fetch', function (e) {
  var req = e.request; if (req.method !== 'GET') return;
  var url = new URL(req.url);
  if (/firebaseio\.com|firebasedatabase\.app|googleapis\.com\/identitytoolkit/.test(url.host + url.pathname)) return; // live game data is never cached
  e.respondWith(fetch(req).then(function (res) {
    if (res && (res.ok || res.type === 'opaque')) { var copy = res.clone(); caches.open(CACHE).then(function (c) { c.put(url.origin === location.origin ? url.pathname : req, copy); }).catch(function () {}); }
    return res;
  }).catch(function () {
    return caches.open(CACHE).then(function (c) { return c.match(url.origin === location.origin ? url.pathname : req); }).then(function (hit) { return hit || Response.error(); });
  }));
});
