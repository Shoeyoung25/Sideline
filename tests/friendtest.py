# two phones play a whole turn-based game through a stand-in for the game server (a shared dict), from auction to final
from playwright.sync_api import sync_playwright
FAKE = r'''
window.firebase = { apps: [], initializeApp: function () { this.apps.push(1); }, database: function () { return { ref: function (path) {
  var timer = null, last;
  return { on: function (ev, cb) { function tick() { window.__fbGet(path).then(function (v) { if (v !== last) { last = v; cb({ val: function () { return v; } }); } }); } tick(); timer = setInterval(tick, 120); },
    off: function () { clearInterval(timer); }, once: function () { return window.__fbGet(path).then(function (v) { return { val: function () { return v; } }; }); },
    transaction: function (fn, done) { window.__fbGet(path).then(function (cur) { var r = fn(cur); if (r === undefined) { if (done) done(null, false); return; } window.__fbSet(path, r).then(function () { if (done) done(null, true); }); }); } };
} }; } };
'''
store = {}
with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox']); pages = []; errs = []
    for i in range(2):
        ctx = b.new_context(viewport={'width': 390, 'height': 800}, reduced_motion='reduce'); pg = ctx.new_page()
        pg.expose_function('__fbGet', lambda p: store.get(p)); pg.expose_function('__fbSet', lambda p, v: store.__setitem__(p, v))
        pg.on('pageerror', lambda e, i=i: errs.append('P%d %s' % (i, e)))
        pg.route('**/*gstatic.com/firebasejs/**', lambda r: r.fulfill(status=200, content_type='application/javascript', body=FAKE if 'app-compat' in r.request.url else ''))
        pg.goto('http://localhost:8765/index.html'); pg.wait_for_function('window.__sl'); pages.append(pg)
    A, B = pages
    A.get_by_text('Game with a friend').click(); A.get_by_text('Start a game and get a code').click(); A.wait_for_timeout(700)
    code = A.evaluate('__sl.state().code'); print('code', code, 'A on', A.evaluate('__sl.state().V'))
    A.screenshot(path='/tmp/shots/fr1_lobby.png')
    B.evaluate('__sl.open("%s")' % code); B.wait_for_timeout(900); A.wait_for_timeout(500)
    print('after join', [p.evaluate('__sl.state().V') for p in pages])
    def V(p): return p.evaluate('__sl.state().V')
    shots = set(); steps = 0
    while steps < 220:
        steps += 1; moved = False
        for i, p in enumerate(pages):
            v = V(p)
            if v not in shots and i == 1: shots.add(v); p.screenshot(path='/tmp/shots/fr_%s.png' % v, full_page=True)
            st = p.evaluate('(function(){var s=__sl.state();return {busy:s.busy,pend:!!(s.pend&&s.pend[s.ME]),me:s.ME,phase:s.G&&s.G.phase}})()')
            if st['busy'] or st['pend']: continue
            if v == 'auction':
                p.evaluate('''(function(){var s=__sl.state(),A=s.G.auc,o=A.block.filter(function(i){return A.sold[i]==null}),n=5-A.own[s.ME].length,c=A.cash[s.ME],b={};for(var i=0;i<n&&i<o.length&&c>=1;i++){var k=(i*3+s.ME*2+A.round)%o.length;if(b[o[k]])continue;var v=Math.max(1,Math.min(c-(n-1-i),2+((k*7+s.ME*3)%5)));if(v<1)break;b[o[k]]=v;c-=v;}__sl.ui.bids=b;__sl.lock();})()'''); moved = True
            elif v == 'reveal': p.locator('.foot .btn').first.click(); moved = True
            elif v == 'teams': p.get_by_text('Tip off').click(); moved = True
            elif v == 'off': p.evaluate('__sl.run()'); moved = True
            elif v == 'def': p.get_by_text('Set it').click(); moved = True
            elif v == 'watch': p.evaluate('__sl.skip()'); p.wait_for_timeout(150); p.evaluate('__sl.next()'); moved = True
            p.wait_for_timeout(260)
        if all(V(p) == 'final' for p in pages): break
    for i, p in enumerate(pages):
        print('P%d' % i, V(p), p.evaluate('(function(){var s=__sl.state();return [s.ME,s.G.score,s.G.pos,s.G.total,s.G.phase]})()'))
    B.screenshot(path='/tmp/shots/fr_final.png', full_page=True)
    print('steps', steps, 'doc bytes', len(next(iter(store.values()))), 'errors', errs[:6]); b.close()
