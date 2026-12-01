# draws a play by hand on the board with pointer drags, walks it through, saves it, runs it in a practice game
from playwright.sync_api import sync_playwright
js_box="(function(){var c=document.querySelector('#screen canvas').getBoundingClientRect();return [c.left,c.top,c.width,c.height]})()"
with sync_playwright() as pw:
    b=pw.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox']); ctx=b.new_context(viewport={'width':390,'height':800},device_scale_factor=2,reduced_motion='reduce'); pg=ctx.new_page(); errs=[]
    pg.on('pageerror',lambda e:errs.append(str(e))); pg.route('**/*gstatic.com/firebasejs/**',lambda r:r.fulfill(status=200,content_type='application/javascript',body=''))
    pg.goto('http://localhost:8765/index.html'); pg.wait_for_function('window.__sl'); pg.evaluate("localStorage.clear();__sl.practice('off')"); pg.wait_for_timeout(300)
    pg.locator('.pc.new').first.click(); pg.wait_for_timeout(400)
    def box():
        global L,T,W,H,s
        L,T,W,H=pg.evaluate(js_box); s=W/53
    def P(hx,hy): return (L+W/2+hx*s, T+s*1.4+hy*s)
    def drag(a,b2):
        box(); pg.mouse.move(*P(*a)); pg.mouse.down()
        for k in range(1,11): pg.mouse.move(*P(a[0]+(b2[0]-a[0])*k/10, a[1]+(b2[1]-a[1])*k/10))
        pg.mouse.up(); pg.wait_for_timeout(120)
    pg.get_by_text('+ First step').click(); pg.wait_for_timeout(200)
    pg.get_by_text('Screen',exact=True).click(); drag((22.5,6.5),(19,17))     # 5 comes up and screens
    pg.get_by_text('Cut',exact=True).first.click(); drag((18.5,22),(8,27)); drag((0,30),(8,27))   # same step: 3 comes off it, 1 passes to where he is going
    pg.get_by_text('Shoots').click(); pg.wait_for_timeout(150)
    pg.screenshot(path='/tmp/shots/dr3_step.png', full_page=True)
    print('drawn', pg.evaluate("JSON.stringify(__sl.ui.draw.beats)+' fin '+__sl.ui.draw.fin")); print('engine gets', pg.evaluate("JSON.stringify(Board.compile(__sl.ui.draw).beats)"))
    pg.get_by_text('Walk through').click(); pg.wait_for_timeout(3600)
    pg.get_by_text('+ Step').click(); pg.get_by_text('Handoff',exact=True).click(); drag((-18.5,22),(8,27)); print('handoff', pg.evaluate("JSON.stringify(__sl.ui.draw.beats[1])")); pg.get_by_text('Erase').click(); pg.get_by_text('Remove this step').click()
    pg.get_by_text('Save',exact=True).click(); pg.wait_for_timeout(400); pg.screenshot(path='/tmp/shots/dr5_saved.png', full_page=True)
    res=[]
    for i in range(6):
        pg.evaluate("__sl.practice('off')"); pg.wait_for_timeout(80); pg.evaluate("__sl.pick(JSON.parse(localStorage.getItem('sl2.plays'))[0].id);__sl.run()"); pg.wait_for_timeout(80)
        r=pg.evaluate("(function(){var r=__sl.ui.rep.res;return [r.pts,r.shot&&r.shot.type,r.shot&&r.shot.pm,r.why]})()"); res.append(r); pg.evaluate("__sl.skip()")
    print('ran 6 times', res); print('errors',errs); b.close()
