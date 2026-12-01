# plays every challenge level and two full games against the computer through the real screens, and reports errors
from playwright.sync_api import sync_playwright
with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox']); ctx = b.new_context(viewport={'width': 390, 'height': 800}, reduced_motion='reduce'); pg = ctx.new_page(); errs = []
    pg.on('pageerror', lambda e: errs.append(str(e))); pg.route('**/*gstatic.com/firebasejs/**', lambda r: r.fulfill(status=200, content_type='application/javascript', body=''))
    pg.goto('http://localhost:8765/index.html'); pg.wait_for_function('window.__sl'); pg.evaluate('localStorage.clear()')
    V = lambda: pg.evaluate('__sl.state().V')
    ids = pg.evaluate('BB.LEVELS.map(function(L){return L.id})'); out = []; plays = ['hpnr', 'pin', 'dnk', 'gng', 'post', 'iso', 'flare', 'horns']
    for lid in ids:
        pg.evaluate('__sl.level("%s")' % lid); pg.wait_for_timeout(60); k = 0
        while V() != 'chalEnd' and k < 12:
            pg.evaluate('__sl.pick("%s")' % plays[k % len(plays)]); pg.evaluate('__sl.run()'); pg.wait_for_timeout(60); pg.evaluate('__sl.skip()'); pg.wait_for_timeout(40); pg.evaluate('__sl.next()'); pg.wait_for_timeout(40); k += 1
        r = pg.evaluate('__sl.state().G.chal'); out.append('%s %s%d' % (lid, 'W' if r['res'] and r['res']['won'] else 'L', r['used']))
    print('levels:', ' '.join(out)); print('stars saved:', pg.evaluate('localStorage.getItem("sideline.prog")'))
    for lvl, mode in [(2, 'deal'), (1, 'auction')]:
        pg.evaluate('__sl.go("home")'); pg.evaluate('__sl.ui.setup={lvl:%d,n:5,teams:"%s"}; __sl.go("setup")' % (lvl, mode)); pg.locator('.foot .btn').click(); pg.wait_for_timeout(150); g = 0; seen = []
        while V() != 'final' and g < 80:
            g += 1; v = V()
            if v not in seen: seen.append(v)
            if v == 'auction': pg.evaluate('''(function(){var s=__sl.state(),A=s.G.auc,o=A.block.filter(function(i){return A.sold[i]==null}),n=5-A.own[0].length,c=A.cash[0],b={};for(var i=0;i<n&&i<o.length;i++){var v=Math.max(1,Math.floor(c/(n-i)));b[o[i*2%o.length]]=v;c-=v;}__sl.ui.bids=b;__sl.lock();})()''')
            elif v in ('reveal', 'teams'): pg.locator('.foot .btn').first.click()
            elif v == 'off': pg.evaluate('__sl.pick("%s")' % plays[g % len(plays)]); pg.evaluate('__sl.run()')
            elif v == 'def': pg.locator('.seg button').nth(g % 4).click(); pg.get_by_text('Set it').click()
            elif v == 'watch': pg.evaluate('__sl.skip()'); pg.wait_for_timeout(40); pg.evaluate('__sl.next()')
            pg.wait_for_timeout(70)
        print('game lvl', lvl, mode, 'screens', seen, pg.evaluate('(function(){var G=__sl.state().G;return [G.score,G.pos,G.total,G.hist.filter(function(h){return h.off===1}).map(function(h){return h.pid+":"+h.pts}).join(" "),G.calls[1].map(function(c){return c.sch+(c.focus?"/"+c.focus.k:"")}).join(" ")]})()'))
        pg.screenshot(path='/tmp/shots/final_%d.png' % lvl, full_page=True)
    print('saved game after final:', pg.evaluate('localStorage.getItem("sl2.game")')); print('errors', errs[:6]); b.close()
