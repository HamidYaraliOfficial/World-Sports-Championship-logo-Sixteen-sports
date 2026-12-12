#!/usr/bin/env python3
"""Store screenshots, 1600x900 (800x450 CSS px at device scale factor 2), taken from the REAL app in desktop Chromium
(phone user-agent, virtual https host). Gameplay frames come from automatic (AI-played) matches - they are simulations, not photos of a phone.
usage: make-screenshots.py <outdir> [fa,en] [candidates|final]"""
import sys, os, json
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'tests'))
from lib import *

OUT = os.path.abspath(sys.argv[1]); LANGS = (sys.argv[2] if len(sys.argv) > 2 else 'fa,en').split(','); MODE = sys.argv[3] if len(sys.argv) > 3 else 'final'; ONLY = sys.argv[4].split(',') if len(sys.argv) > 4 else None
SPORTS = ['basketball', 'tennis', 'boxing', 'golf', 'badminton', 'tabletennis', 'athletics', 'swimming', 'gymnastics', 'archery', 'fencing', 'cycling', 'weightlifting', 'rowing', 'diving', 'skateboarding']
# (file name, kind, argument, seconds to wait before the frame)
FINAL = [
    ('01_home', 'screen', ['home', {}], 0.8),
    ('02_sports', 'screen', ['sports', {}], 0.8),
    ('03_setup', 'screen', ['setup', {'sport': 'tennis'}], 0.8),
    ('04_tennis', 'match', {'sport': 'tennis', 'seed': 4242}, 7),
    ('05_athletics', 'match', {'sport': 'athletics', 'seed': 4242}, 7),
    ('06_boxing', 'match', {'sport': 'boxing', 'seed': 4242}, 7),
    ('07_swimming', 'match', {'sport': 'swimming', 'seed': 4242}, 7),
    ('08_diving', 'match', {'sport': 'diving', 'seed': 4242}, 12),
    ('09_golf', 'match', {'sport': 'golf', 'seed': 4242}, 7),
    ('10_skateboarding', 'match', {'sport': 'skateboarding', 'seed': 4242}, 12),
    ('11_stats', 'screen', ['stats', {}], 0.8),
    ('12_profile', 'screen', ['profile', {}], 0.8),
]

def warm_profile(page):
    """play a few quick automatic matches at high speed so stats, coins and achievements are real"""
    page.evaluate("()=>{const S=window.__wsc.Store; S.p.name='Hamid'; S.p.welcomed=1; S.save(true);}")
    for sp in ('basketball', 'tennis', 'boxing', 'golf', 'swimming', 'archery', 'fencing', 'athletics'):
        page.evaluate("(s)=>{const W=window.__wsc; W.Store.p.settings.tutorial[s]=1; W.startMatch(s,{diff:1,auto:true,opts:{len:'quick'}},{kind:'quick'}); W.S.eng.ff=40;}", sp)
        for i in range(240):
            page.wait_for_timeout(200)
            if page.evaluate("window.__wsc.S.stack[window.__wsc.S.stack.length-1].name==='result'"): break
        page.evaluate("()=>{const W=window.__wsc; while(W.S.stack.length>1) W.S.stack.pop(); W.render();}")

def shot(page, path):
    page.wait_for_timeout(250); page.screenshot(path=path)

def run(lang, items):
    d = os.path.join(OUT, lang); os.makedirs(d, exist_ok=True)
    with sync_playwright() as p:
        b = p.chromium.launch(args=['--autoplay-policy=no-user-gesture-required'])
        ctx, page, errs = new_page(b, 800, 450, 2)
        open_app(page, lang); warm_profile(page)
        for name, kind, arg, wait in items:
            if kind == 'screen':
                page.evaluate("([n,p])=>{const W=window.__wsc; while(W.S.stack.length>1) W.S.stack.pop(); W.go(n,p)}", [arg[0], arg[1]]); page.wait_for_timeout(int(wait * 1000)); shot(page, os.path.join(d, name + '.png'))
            elif kind == 'match':
                page.evaluate("([s,o,a,d,sd])=>{const W=window.__wsc; while(W.S.stack.length>1) W.S.stack.pop(); W.Store.p.settings.tutorial[s]=1; W.startMatch(s,{diff:d,auto:a,opts:o,seed:sd},{kind:'quick'}); W.S.eng.ff=1;}", [arg['sport'], arg.get('opts', {'len': 'quick'}), arg.get('auto', True), arg.get('diff', 2), arg.get('seed', 0)])
                times = wait if isinstance(wait, list) else [wait]; last = 0
                for t in times:
                    page.wait_for_timeout(int((t - last) * 1000)); last = t
                    shot(page, os.path.join(d, name + ('_%02d' % int(t) if isinstance(wait, list) else '') + '.png'))
                page.evaluate("()=>{const W=window.__wsc; if(W.S.play){W.S.eng.stop();W.S.play=null;} while(W.S.stack.length>1) W.S.stack.pop(); W.render();}")
        print(lang, 'JS errors:', errs[:3]); ctx.close(); b.close()

if MODE == 'candidates':
    items = []
    for i, s in enumerate(SPORTS): items.append(('10_' + s, 'match', {'sport': s}, [3, 7, 12]))
else:
    items = [tuple(x) for x in FINAL if not ONLY or any(x[0].startswith(o) for o in ONLY)]
for lang in LANGS: run(lang, items)
