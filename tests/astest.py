
import asyncio, subprocess, time
from playwright.async_api import async_playwright
MOCK = r"""
window.firebase = (() => {
  const bc = new BroadcastChannel('fb'); const store = {}; const subs = [];
  function get(path){ let o=store; for(const k of path.split('/')){ if(o==null) return null; o=o[k]; } return o==null?null:o; }
  function setp(path,key,val){ let o=store; for(const k of path.split('/')){ o[k]=o[k]||{}; o=o[k]; } if(val===null) delete o[key]; else o[key]=val; }
  function notify(){ subs.forEach(s=>{ const v=get(s.path); s.fn({val:()=>v==null?null:JSON.parse(JSON.stringify(v))}); }); }
  bc.onmessage = e => { const m=e.data; if(m.hello){ bc.postMessage({full:JSON.parse(JSON.stringify(store))}); return; } if(m.full){ (function merge(a,b){ for(const k in b){ if(b[k]&&typeof b[k]==='object'){ a[k]=a[k]||{}; merge(a[k],b[k]); } else if(!(k in a)) a[k]=b[k]; } })(store,m.full); notify(); return; } setp(m.path,m.key,m.val); notify(); };
  bc.postMessage({hello:1});
  function ref(path){ return { child:(c)=>ref(path+'/'+c), update:async(o)=>{ for(const k in o){ if(typeof o[k]!=='string'&&o[k]!==null) throw new Error('non-string'); setp(path,k,o[k]); bc.postMessage({path,key:k,val:o[k]}); } notify(); }, on:(ev,fn)=>{ if(path==='.info/connected'){ setTimeout(()=>fn({val:()=>true}),0); return; } subs.push({path,fn}); setTimeout(notify,0); }, off(){}, once:async()=>{ const v=get(path); return {val:()=>v==null?null:v}; }, set:async(v)=>{ const i=path.lastIndexOf('/'); setp(path.slice(0,i),path.slice(i+1),v); bc.postMessage({path:path.slice(0,i),key:path.slice(i+1),val:v}); notify(); }, transaction(fn,cb){ const cur=get(path); const nv=fn(cur); if(nv===undefined){ cb&&cb(null,false); return; } const i=path.lastIndexOf('/'); setp(path.slice(0,i),path.slice(i+1),nv); bc.postMessage({path:path.slice(0,i),key:path.slice(i+1),val:nv}); notify(); setTimeout(()=>cb&&cb(null,true),30); }, onDisconnect:()=>({remove(){}}) }; }
  return { apps: [], initializeApp(){ this.apps.push(1); }, database: () => ({ ref }), _keys:(p)=>Object.keys(get(p)||{}), _wipe:(p,k)=>{ setp(p,k,null); bc.postMessage({path:p,key:k,val:null}); notify(); } };
})();
"""
async def main():
    srv = subprocess.Popen(['python3','-m','http.server','8766','--bind','127.0.0.1'], cwd='/home/claude/game', stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    time.sleep(0.8)
    try:
      async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        ctx = await b.new_context(viewport={'width':390,'height':780}, device_scale_factor=2, reduced_motion='reduce')  # a background tab pauses CSS animations, which would hide the screen from the test
        await ctx.add_init_script(MOCK + "\nObject.defineProperty(window,'localStorage',{get(){return window.sessionStorage;}});")
        A = await ctx.new_page(); B = await ctx.new_page(); errs=[]
        for nm,pg in (('A',A),('B',B)):
            pg.on('pageerror', lambda e,nm=nm: errs.append(nm+' PAGEERR '+str(e)))
            await pg.goto('http://127.0.0.1:8766/index.html')
        await A.wait_for_timeout(500)
        await A.click('text=Start a game and invite'); await A.wait_for_timeout(400)
        code = await A.evaluate('window.__sideline.state().code')
        await A.click('text=Back to the home screen'); await A.wait_for_timeout(600)
        print('A lobby   :', await A.locator('.gline').all_inner_texts())
        await B.fill('#joincode', code); await B.click('button:has-text("Join")'); await B.wait_for_timeout(800)
        print('B banner', await B.locator('.banner').all_inner_texts(), await B.evaluate('JSON.stringify([1, localStorage.getItem("sideline.err")])')); print('B phase', await B.evaluate('window.__sideline.state().phase'), 'turn', await B.evaluate('window.__sideline.state().turn'))
        await A.reload(); await A.wait_for_timeout(900)
        print('A draft   :', await A.locator('.gline').all_inner_texts(), await A.locator('.gline.go').count())
        await A.locator('.gline').first.click(); await A.wait_for_timeout(600)
        for i in range(40):
            if await A.evaluate('window.__sideline.state().phase')!='draft': break
            pg = None
            for cand in (A,B):
                if await cand.locator('button:has-text("Draft"):not([disabled])').count(): pg=cand
            if not pg: await A.wait_for_timeout(400); continue
            await pg.locator('button:has-text("Draft"):not([disabled])').nth(i%4).click(); await A.wait_for_timeout(500)
        print('dbg', await A.evaluate('JSON.stringify([window.__sideline.state().turn, window.__sideline.state().picks])'), await B.evaluate('JSON.stringify([window.__sideline.state().turn, window.__sideline.state().picks, document.querySelectorAll("button").length, [...document.querySelectorAll("button")].filter(b=>/Draft|Pick/i.test(b.textContent)).slice(0,4).map(b=>b.textContent+(b.disabled?"(x)":""))])'))
        print('B2', await B.locator('.banner').all_inner_texts(), await B.evaluate('JSON.stringify(window.__sideline.as ? window.__sideline.as() : 0).slice(0,200)')); print('phases', await A.evaluate('window.__sideline.state().phase'), await B.evaluate('window.__sideline.state().phase'))
        await A.reload(); await A.wait_for_timeout(900)
        print('A coach   :', await A.locator('.gline').all_inner_texts(), await A.locator('.gline.go').count())
        await A.screenshot(path='/tmp/home.png')
        await A.locator('.gline').first.click(); await A.wait_for_timeout(600)
        t0=time.time(); last=None
        while time.time()-t0 < 420:
            for pg in (A,B):
                for sel in ('button:has-text("Continue")','button.btn.primary:has-text("Done")'):
                    loc=pg.locator(sel)
                    if await loc.count():
                        try: await loc.first.click(timeout=1500)
                        except Exception: pass
                        break
            await A.wait_for_timeout(500)
            st=[await pg.evaluate('JSON.stringify([window.__sideline.state().phase, window.__sideline.state().pos, window.__sideline.state().score])') for pg in (A,B)]
            if st!=last: last=st
            if all('"final"' in x for x in st):
                await A.wait_for_timeout(1500)
                if not await A.locator('button:has-text("Continue")').count() and not await B.locator('button:has-text("Continue")').count(): break
        print('END', last, 'secs', int(time.time()-t0))
        print('LOG', await A.evaluate('JSON.stringify((window.__sideline.state().hist||[]).slice(-14))')); print('banners', await A.locator('.banner').all_inner_texts(), await B.locator('.banner').all_inner_texts())
        await A.click('text=Back to the home screen') if await A.locator('text=Back to the home screen').count() else None

        print('ERRS', errs)
    finally:
        srv.kill()
asyncio.run(main())
