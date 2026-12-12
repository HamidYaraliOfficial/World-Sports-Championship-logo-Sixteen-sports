#!/usr/bin/env python3
"""Playwright test-suite (Chromium, phone user-agent, app served from the virtual https://appassets.androidplatform.net/ host).
NOTE: this is a desktop Chromium run, not a real phone."""
import sys, os, json, time
sys.path.insert(0, os.path.dirname(__file__))
from lib import *

SPORTS = ['basketball', 'tennis', 'boxing', 'golf', 'badminton', 'tabletennis', 'athletics', 'swimming', 'gymnastics', 'archery', 'fencing', 'cycling', 'weightlifting', 'rowing', 'diving', 'skateboarding']
SCREENS = [('home', {}), ('sports', {}), ('setup', {'sport': 'tennis'}), ('careers', {}), ('career', {'sport': 'golf'}), ('cups', {}), ('cup', {'sport': 'boxing'}), ('cup', {'sport': 'swimming'}), ('gamesStart', {}), ('daily', {}), ('profile', {}), ('stats', {}), ('settings', {}), ('about', {})]
fails = []
def check(name, ok, info=''):
    print(('PASS ' if ok else 'FAIL ') + name + (' - ' + str(info) if info else '')); 
    if not ok: fails.append(name)

def reset_state(page):
    page.evaluate("()=>{window.__wsc.Store.reset(); }")

def run_matches(b, lang, w, h, auto=True):
    ctx, page, errs = new_page(b, w, h)
    open_app(page, lang)
    for sp in SPORTS:
        t0 = time.time()
        page.evaluate("(s)=>{const W=window.__wsc; W.S.eng.ff=40; W.Store.p.settings.tutorial[s]=1; W.startMatch(s,{diff:1,auto:true,opts:{len:'quick'}},{kind:'quick'});}", sp)
        ok = False
        for i in range(240):
            page.wait_for_timeout(250)
            if page.evaluate("window.__wsc.S.stack[window.__wsc.S.stack.length-1].name==='result'"): ok = True; break
        info = page.evaluate("()=>{const r=window.__wsc.S.stack[window.__wsc.S.stack.length-1].p; return r&&r.res?{place:r.res.place,n:r.res.n,won:r.res.won,rows:(r.res.rows||[]).length}:null}") if ok else None
        check(f'match {sp} [{lang} {w}x{h}]', ok and info is not None, f'{info} {time.time()-t0:.1f}s')
        if ok:
            page.wait_for_timeout(150)
            ov = page.evaluate("document.documentElement.scrollWidth <= window.innerWidth + 1 && document.getElementById('screen').scrollWidth <= window.innerWidth + 1")
            check(f'result screen fits [{sp} {lang} {w}x{h}]', ov)
            page.evaluate("window.__wsc.S.stack.pop(); window.__wsc.render()")
        else:
            page.evaluate("()=>{const W=window.__wsc; if(W.S.play){W.S.eng.stop();W.S.play=null;} W.render();}")
    check(f'no JS errors in matches [{lang} {w}x{h}]', not errs, errs[:3])
    ctx.close()

def run_screens(b, lang, w, h):
    ctx, page, errs = new_page(b, w, h)
    open_app(page, lang)
    for name, p in SCREENS:
        page.evaluate("([n,p])=>{window.__wsc.go(n,p)}", [name, p]); page.wait_for_timeout(120)
        fit = page.evaluate("document.getElementById('screen').scrollWidth <= window.innerWidth + 1")
        check(f'screen {name} fits [{lang} {w}x{h}]', fit)
        page.evaluate("window.__wsc.S.stack.pop(); window.__wsc.render()")
    miss = page.evaluate("Object.keys(window.__missing||{})")
    check(f'no missing strings after screens [{lang}]', not miss, miss[:10])
    check(f'no JS errors in screens [{lang} {w}x{h}]', not errs, errs[:3])
    ctx.close()

def run_manual(b):
    """non-auto play: buttons are drawn, keyboard + touch input exercised for every sport"""
    ctx, page, errs = new_page(b, 851, 393)
    open_app(page, 'en')
    keys = ['KeyZ', 'KeyX', 'KeyC', 'KeyV', 'KeyJ', 'KeyK', 'KeyL', 'KeyU', 'KeyB', 'KeyN', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space']
    for sp in SPORTS:
        page.evaluate("(s)=>{const W=window.__wsc; W.Store.p.settings.tutorial[s]=1; W.startMatch(s,{diff:2,opts:{len:'quick'}},{kind:'quick'});}", sp)
        for i in range(40):
            page.keyboard.down(keys[i % len(keys)]); page.wait_for_timeout(40); page.keyboard.up(keys[i % len(keys)])
            if i % 7 == 0: page.touchscreen.tap(120 + (i * 37) % 600, 300)
        page.wait_for_timeout(200)
        # a false start (key mashing before the gun) legitimately ends sprint-type events with a DQ result screen
        alive = page.evaluate("!!window.__wsc.S.play || window.__wsc.S.stack[window.__wsc.S.stack.length-1].name==='result'")
        check(f'manual play {sp}', alive)
        page.evaluate("()=>{const W=window.__wsc; if(W.S.play){W.S.eng.stop();W.S.play=null;} while(W.S.stack.length>1) W.S.stack.pop(); W.render();}")
    check('no JS errors in manual play', not errs, errs[:3])
    ctx.close()

def run_misc(b):
    ctx, page, errs = new_page(b)
    open_app(page, 'fa')
    r = page.evaluate("window.__ic.back()"); check('back at home -> exit', r == 'exit', r)
    page.evaluate("window.__wsc.go('sports')"); r = page.evaluate("window.__ic.back()"); check('back from sports -> menu', r == 'menu', r)
    page.evaluate("()=>{const W=window.__wsc; W.Store.p.settings.tutorial.golf=1; W.startMatch('golf',{diff:1,opts:{len:'quick'}},{kind:'quick'});}")
    page.wait_for_timeout(400); r = page.evaluate("window.__ic.back()"); check('back in game -> game(pause)', r == 'game' and page.evaluate("window.__wsc.S.eng.paused"), r)
    r = page.evaluate("window.__ic.back()"); check('back again -> game(resume)', r == 'game' and not page.evaluate("window.__wsc.S.eng.paused"), r)
    page.evaluate("()=>{const W=window.__wsc; W.S.eng.stop(); W.S.play=null; W.render();}")
    # persistence + backup code
    page.evaluate("()=>{const S=window.__wsc.Store; S.p.coins=777; S.save(true);}"); page.reload(); page.wait_for_function('window.__booted===true')
    check('save persists after reload', page.evaluate("window.__wsc.Store.p.coins") == 777)
    code = page.evaluate("window.__wsc.Store.exportCode()"); page.evaluate("()=>{window.__wsc.Store.reset();}")
    ok = page.evaluate("(c)=>window.__wsc.Store.importCode(c)", code) and page.evaluate("window.__wsc.Store.p.coins") == 777
    check('backup code round-trip', ok)
    check('corrupted import rejected', page.evaluate("window.__wsc.Store.importCode('WSC1:AAAA')") is False)
    check('no external requests', not external, external[:3]); check('no JS errors in misc', not errs, errs[:3]); ctx.close()

def run_old_engine(b):
    ctx = b.new_context(viewport={'width': 851, 'height': 393}, user_agent=UA, has_touch=True, is_mobile=True)
    page = ctx.new_page(); errs = []; attach(page, errs)
    page.add_init_script("""(()=>{try{delete Array.prototype.flat;delete Array.prototype.flatMap;delete Array.prototype.at;delete Object.fromEntries;delete String.prototype.replaceAll;delete Promise.allSettled;delete Element.prototype.replaceChildren;delete window.WeakRef;delete window.FinalizationRegistry;}catch(e){}})()""")
    page.goto(HOST + 'index.html'); 
    try: page.wait_for_function('window.__booted===true', timeout=15000); ok = True
    except Exception as e: ok = False
    check('boots with new APIs removed (old WebView simulation)', ok and not errs, errs[:2])
    ctx.close()

def run_boot_error(b):
    ctx = b.new_context(viewport={'width': 851, 'height': 393}, user_agent=UA, has_touch=True, is_mobile=True)
    page = ctx.new_page(); errs = []; attach(page, [])
    def broken(route): route.fulfill(status=200, body="throw new Error('deliberate test failure');", headers={'content-type': 'application/javascript'})
    page.route(HOST + 'js/game.js', broken)
    page.goto(HOST + 'index.html'); page.wait_for_timeout(13500)
    txt = page.evaluate("(document.getElementById('bootErr')||{}).innerText||''")
    check('boot error page shows diagnostics after a broken game.js', 'deliberate test failure' in txt and 'WebView' in txt, txt[:90].replace('\n', ' | ')); ctx.close()

if __name__ == '__main__':
    which = sys.argv[1] if len(sys.argv) > 1 else 'all'
    with sync_playwright() as p:
        b = p.chromium.launch(args=['--autoplay-policy=no-user-gesture-required'])
        if which in ('all', 'screens'):
            for lang in ('fa', 'en'):
                for w, h in ((851, 393), (640, 360)): run_screens(b, lang, w, h)
        if which in ('all', 'misc'): run_misc(b); run_old_engine(b); run_boot_error(b)
        if which in ('all', 'manual'): run_manual(b)
        if which in ('all', 'matches'):
            run_matches(b, 'fa', 851, 393); run_matches(b, 'en', 640, 360)
            ctx, page, errs = new_page(b); open_app(page, 'fa'); 
        b.close()
    print('\nFAILED: ' + ', '.join(fails) if fails else '\nALL TESTS PASSED'); sys.exit(1 if fails else 0)
