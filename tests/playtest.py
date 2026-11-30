# Plays the game the way a person would, in a phone-sized browser: every challenge level, a drawn play, and a full game against the computer.
import asyncio, sys, json
from playwright.async_api import async_playwright
URL='file:///home/claude/game/index.html'
async def wait_phase(pg, bad, n=80):
    for i in range(n):
        await pg.wait_for_timeout(150)
        if await pg.evaluate("window.__sideline.state().phase")!=bad: return True
    return False
async def main():
    fails=[]
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox','--allow-file-access-from-files'])
        pg = await b.new_page(viewport={'width':390,'height':780}, device_scale_factor=1); errs=[]
        pg.on('pageerror', lambda e: errs.append('PAGEERR '+str(e)))
        await pg.goto(URL); await pg.wait_for_timeout(600)
        await pg.evaluate("localStorage.clear()"); await pg.reload(); await pg.wait_for_timeout(500)
        # 1. every level, through the test hooks, cycling playbook plays; checks the level always ends and the try count is right
        res=[]
        levels = await pg.evaluate("BB.LEVELS.map(L=>[L.id,L.tries,L.stages.length])")
        for (lid,tries,nst) in levels:
            await pg.evaluate("window.__sideline.level('%s')"%lid); await pg.wait_for_timeout(120)
            k=0
            while True:
                ph=await pg.evaluate("window.__sideline.state().phase")
                if ph=='final': break
                if ph!='coach': fails.append('%s stuck in %s'%(lid,ph)); break
                await pg.evaluate("(()=>{const P=window.__sideline.plays(); window.__sideline.plan({style:'motion',plays:[P[%d%%P.length],null]});})()"%(k*5+3)); k+=1
                await pg.wait_for_timeout(120)
                if await pg.evaluate("window.__sideline.state().phase")!='live': fails.append('%s did not go live'%lid); break
                await pg.evaluate("window.__sideline.skip()")
                if not await wait_phase(pg,'live'): fails.append('%s possession never ended'%lid); break
                if k>tries+1: fails.append('%s used more tries than allowed'%lid); break
            C=json.loads(await pg.evaluate("JSON.stringify(window.__sideline.state().chal)"))
            if not C.get('res'): fails.append('%s no result'%lid)
            else:
                if C['used']>tries: fails.append('%s used %d of %d'%(lid,C['used'],tries))
                if C['res']['won'] and C['stage']!=nst: fails.append('%s won without clearing every stage'%lid)
                res.append('%s:%s%d'%(lid,'W' if C['res']['won'] else 'L',C['res']['stars']))
        print('levels', ' '.join(res))
        prog=json.loads(await pg.evaluate("localStorage.getItem('sideline.prog')||'{}'")); print('progress saved for', len(prog), 'levels')
        # 2. a level by hand: home, level list, draw a play in the editor, run it
        await pg.goto(URL); await pg.wait_for_timeout(500)
        await pg.click('button.modecard.m1'); await pg.wait_for_timeout(200)
        await pg.locator('button.lv:not(.lock)').first.click(); await pg.wait_for_timeout(300)
        await pg.click('button:has-text("Draw a play")'); await pg.wait_for_timeout(300)
        box = await pg.locator('#edcanvas').bounding_box()
        def pt(hx,hy): return (box['x']+(hx+25)/50*box['width'], box['y']+hy/47*box['height'])
        await pg.click('button.chip:has-text("+ Step")')
        box = await pg.locator('#edcanvas').bounding_box()
        await pg.click('#overlay button.chip:text-is("Screen")')
        x,y=pt(22.5,6.5); await pg.mouse.move(x,y); await pg.mouse.down(); x2,y2=pt(4,28); await pg.mouse.move(x2,y2,steps=5); await pg.mouse.up()
        await pg.click('#overlay button.chip:text-is("Drive")')
        box = await pg.locator('#edcanvas').bounding_box()
        x,y=pt(0.5,30.5); await pg.mouse.move(x,y); await pg.mouse.down()
        for hx,hy in [(8,27),(10,20),(6,12)]:
            x2,y2=pt(hx,hy); await pg.mouse.move(x2,y2,steps=3)
        await pg.mouse.up(); await pg.wait_for_timeout(150)
        await pg.screenshot(path='/tmp/p_editor.png')
        await pg.click('text=Use play'); await pg.wait_for_timeout(300)
        drawn = await pg.evaluate("JSON.stringify((JSON.parse(localStorage.getItem('sideline.plays')||'[]')[0]||{}).beats||null)")
        print('drawn play', (drawn or '')[:160])
        if not drawn or drawn=='null': fails.append('drawn play was not saved')
        await pg.click('button.btn.primary:has-text("Run it")'); await pg.wait_for_timeout(1200)
        await pg.screenshot(path='/tmp/p_live.png')
        await pg.click('text=Skip to the result')
        if not await wait_phase(pg,'live'): fails.append('hand level never ended')
        await pg.wait_for_timeout(200); await pg.screenshot(path='/tmp/p_after.png')
        print('after one try', await pg.evaluate("JSON.stringify(window.__sideline.state().chal.last)"))
        # 3. a full game against the computer, by tapping
        await pg.goto(URL); await pg.wait_for_timeout(500)
        await pg.click('text=Start the draft'); await pg.wait_for_timeout(300)
        for i in range(40):
            if await pg.evaluate("window.__sideline.state().phase")!='draft': break
            loc=pg.locator('button:has-text("Draft"):not([disabled])')
            if await loc.count(): await loc.nth(i%3).click()
            await pg.wait_for_timeout(350)
        n=0
        for i in range(400):
            ph=await pg.evaluate("window.__sideline.state().phase")
            if ph=='final': break
            if ph=='coach':
                d=pg.locator('button.btn.primary:has-text("Done")')
                if await d.count():
                    await d.first.click(); n+=1
            elif ph=='live': await pg.evaluate("window.__sideline.skip()")
            await pg.wait_for_timeout(150)
        st=json.loads(await pg.evaluate("JSON.stringify([window.__sideline.state().phase,window.__sideline.state().score,window.__sideline.state().pos])"))
        print('full game', st, 'plans sent', n)
        if st[0]!='final': fails.append('full game did not finish')
        await pg.wait_for_timeout(300); await pg.screenshot(path='/tmp/p_final.png')
        if errs: fails.append('page errors: '+' | '.join(errs[:4]))
    print('FAILS', fails if fails else 'none')
    sys.exit(1 if fails else 0)
asyncio.run(main())
