import os, mimetypes, json
from playwright.sync_api import sync_playwright
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
WWW = os.path.join(ROOT, 'dist', 'www')
HOST = 'https://appassets.androidplatform.net/'
UA = 'Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36'
external = []

def attach(page, errors):
    def handler(route):
        url = route.request.url
        if url.startswith(HOST):
            rel = url[len(HOST):].split('?')[0] or 'index.html'
            fp = os.path.join(WWW, rel)
            if os.path.isfile(fp):
                ct = mimetypes.guess_type(fp)[0] or 'application/octet-stream'
                if fp.endswith('.woff2'): ct = 'font/woff2'
                route.fulfill(status=200, body=open(fp, 'rb').read(), headers={'content-type': ct})
            else:
                errors.append('404 ' + url); route.fulfill(status=404, body='')
        elif url.startswith('data:') or url.startswith('blob:'):
            route.continue_()
        else:
            external.append(url); route.abort()
    page.route('**/*', handler)
    page.on('pageerror', lambda e: errors.append('pageerror: ' + str(e)))
    page.on('console', lambda m: errors.append('console: ' + m.text) if m.type == 'error' else None)

def new_page(browser, w=851, h=393, dsf=1, touch=True):
    ctx = browser.new_context(viewport={'width': w, 'height': h}, device_scale_factor=dsf, user_agent=UA, has_touch=touch, is_mobile=touch)
    page = ctx.new_page(); errors = []; attach(page, errors)
    return ctx, page, errors

def open_app(page, lang='fa', fresh=True):
    page.goto(HOST + 'index.html')
    page.wait_for_function('window.__booted === true', timeout=15000)
    page.evaluate("(l)=>{const S=window.__wsc.Store;S.p.settings.lang=l;S.p.name='Tester';S.p.welcomed=1;S.save(true);}", lang)
    page.reload(); page.wait_for_function('window.__booted === true', timeout=15000)
