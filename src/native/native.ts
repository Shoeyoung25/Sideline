// @ts-nocheck
// Copyright (c) 2026 Shuyang Fei. All rights reserved. Not licensed for use, copying or distribution; see LICENSE.
/* Sideline: the few things that make the iPhone app feel like an app and not a web page.
   Every call checks for the Capacitor plugin first and falls back to the web (or to nothing), so the website runs this
   same file unchanged. Nothing here touches the game: no rules, no timing, no screens. */

export var cap = window.Capacitor, native = !!(cap && cap.isNativePlatform && cap.isNativePlatform());
export function plugin(name) { return native && cap.Plugins ? cap.Plugins[name] || null : null; }
export function safe(p) { if (p && typeof p.catch === 'function') p.catch(function () { /* the plugin said no: carry on */ }); }

// Pinch-zoom on a fixed app layout only ever looks broken. The website keeps zoom (Safari ignores this anyway).
if (native) { var vp = document.querySelector('meta[name=viewport]'); if (vp && !/user-scalable/.test(vp.content)) vp.content += ', maximum-scale=1, user-scalable=no'; document.documentElement.classList.add('native'); }

// Game sounds mix with the player's own music and go quiet with the silent switch, like any iPhone game (Safari 17+).
try { if (navigator.audioSession) navigator.audioSession.type = 'ambient'; } catch (e) { /* older WebKit */ }

export var sb = plugin('StatusBar'); if (sb) { safe(sb.setStyle({ style: 'DARK' })); safe(sb.setOverlaysWebView({ overlay: true })); } // light text on the navy

// The launch screen stays up until the first real screen has painted, never longer than the config's own limit.
export var splashGone = false;
export function hideSplash() { if (splashGone) return; splashGone = true; var sp = plugin('SplashScreen'); if (sp) safe(sp.hide({ fadeOutDuration: 200 })); }

// Foreground and background. The App plugin reports it in the native app; the page's own visibility does on the web.
export var onRes = [], onPau = [], hidden = false, hiddenAt = 0;
export function fire(list, arg) { list.forEach(function (f) { try { f(arg); } catch (e) { /* one listener never stops the others */ } }); }
export function setHidden(h) { if (h === hidden) return; hidden = h; if (h) { hiddenAt = Date.now(); fire(onPau); } else fire(onRes, Date.now() - hiddenAt); }
export var app = plugin('App');
if (app && app.addListener) safe(app.addListener('appStateChange', function (s) { setHidden(!s.isActive); }));
document.addEventListener('visibilitychange', function () { setHidden(document.visibilityState === 'hidden'); });

// A link into the app (sideline://...?g=CODE or the website's ?g=CODE) opens that friend game.
export var urlFns = [], pendingUrl = null;
export function gotUrl(u) { var m = String(u || '').match(/[?&]g=([A-Za-z]{4,6})(?![A-Za-z0-9])/); if (!m) return; if (urlFns.length) fire(urlFns, m[1].toUpperCase()); else pendingUrl = m[1].toUpperCase(); }
if (app && app.addListener) safe(app.addListener('appUrlOpen', function (e) { gotUrl(e && e.url); }));
if (app && app.getLaunchUrl) safe(app.getLaunchUrl().then(function (r) { gotUrl(r && r.url); })); // a link that started the app arrives before anyone listens

// The keyboard. The app's web view neither shrinks nor scrolls for it (so the court never jumps), which means a text box
// low on the screen would sit behind it. While it is up, a sheet rides above it, and the tray or page holding the box
// gets room underneath and scrolls the box into view.
export var kbEl = null, root = document.documentElement;
export function kbShow(px) {
  root.style.setProperty('--kb', px + 'px'); root.classList.add('kb');
  setTimeout(function () {
    var el = document.activeElement; if (!el || !/^(INPUT|TEXTAREA)$/.test(el.tagName) || el.closest('#overlay')) return;
    for (var p = el.parentElement; p && p !== document.body; p = p.parentElement) { var oy = getComputedStyle(p).overflowY; if (oy === 'auto' || oy === 'scroll') break; }
    if (!p || p === document.body) return;
    if (kbEl !== p) { kbOff(); kbEl = p; p.dataset.kbPad = p.style.paddingBottom; p.style.paddingBottom = (parseFloat(getComputedStyle(p).paddingBottom) || 0) + px + 'px'; }
    var over = el.getBoundingClientRect().bottom - (window.innerHeight - px - 16); if (over > 0) p.scrollTop += over;
  }, 30);
}
export function kbOff() { if (kbEl) { kbEl.style.paddingBottom = kbEl.dataset.kbPad || ''; delete kbEl.dataset.kbPad; kbEl = null; } }
export function kbHide() { root.classList.remove('kb'); root.style.removeProperty('--kb'); kbOff(); }
export var kb = plugin('Keyboard');
if (kb && kb.addListener) { safe(kb.addListener('keyboardWillShow', function (i) { kbShow(Math.max(0, (i && i.keyboardHeight) || 0)); })); safe(kb.addListener('keyboardWillHide', kbHide)); }

export function share(o) { // o: { title, text, url }. Resolves true when the sheet opened, false when there was no way to share.
  var sh = plugin('Share');
  if (sh) return sh.share({ title: o.title, text: o.text, url: o.url, dialogTitle: o.title }).then(function () { return true; }, function () { return true; }); // closing the sheet is not an error
  if (navigator.share) return navigator.share(o).then(function () { return true; }, function (e) { return !(e && e.name !== 'AbortError'); });
  return Promise.resolve(false);
}

window.SLNative = {
  native: native,
  plugin: plugin,
  hideSplash: hideSplash,
  share: share,
  onResume: function (f) { onRes.push(f); }, // f(ms the app was away)
  onPause: function (f) { onPau.push(f); },
  onGameLink: function (f) { urlFns.push(f); if (pendingUrl) { var c = pendingUrl; pendingUrl = null; f(c); } }
};
