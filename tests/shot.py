# opens the game in a phone-sized browser, runs a list of steps, saves screenshots to /tmp/shots
import sys, json, asyncio, os
from playwright.sync_api import sync_playwright
os.makedirs('/tmp/shots', exist_ok=True)
def run(steps, name='s', fake=None):
    with sync_playwright() as pw:
        b = pw.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        ctx = b.new_context(viewport={'width': 390, 'height': 800}, device_scale_factor=2, reduced_motion='reduce')
        pg = ctx.new_page(); errs = []
        pg.on('pageerror', lambda e: errs.append(str(e))); pg.on('console', lambda m: errs.append('console: ' + m.text) if m.type == 'error' and 'firebase' not in m.text.lower() and 'ERR_' not in m.text else None)
        pg.route('**/*gstatic.com/firebasejs/**', lambda r: r.fulfill(status=200, content_type='application/javascript', body=fake or ''))
        pg.goto('http://localhost:8765/index.html'); pg.wait_for_function('window.__sl', timeout=8000); pg.wait_for_timeout(300)
        n = 0
        for st in steps:
            if st[0] == 'js': pg.evaluate(st[1])
            elif st[0] == 'click': pg.get_by_text(st[1], exact=len(st) > 2).first.click()
            elif st[0] == 'wait': pg.wait_for_timeout(st[1])
            elif st[0] == 'shot': n += 1; pg.wait_for_timeout(250); pg.screenshot(path='/tmp/shots/%s%d_%s.png' % (name, n, st[1]), full_page=len(st) > 2)
            elif st[0] == 'eval': print(st[1], '=>', json.dumps(pg.evaluate(st[1]))[:600])
        print('errors:', errs[:8]); b.close()
if __name__ == '__main__':
    run(json.loads(sys.argv[1]), sys.argv[2] if len(sys.argv) > 2 else 's')
