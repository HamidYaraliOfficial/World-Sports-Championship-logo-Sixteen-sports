#!/usr/bin/env python3
"""Renders 1600x900 store banners (fa/en) from assets/art/banner.html using the screenshots in docs/screenshots. usage: make-banner.py <outdir>"""
import os, sys
from playwright.sync_api import sync_playwright
ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
out = os.path.abspath(sys.argv[1] if len(sys.argv) > 1 else os.path.join(ROOT, 'docs'))
with sync_playwright() as p:
    b = p.chromium.launch()
    for lang in ('fa', 'en'):
        pg = b.new_page(viewport={'width': 1600, 'height': 900}, device_scale_factor=1)
        pg.goto('file://' + os.path.join(ROOT, 'assets/art/banner.html') + '?lang=' + lang); pg.wait_for_timeout(800)
        pg.evaluate("document.fonts.ready"); pg.wait_for_function("[...document.images].every(i=>i.complete&&i.naturalWidth>0)", timeout=8000)
        os.makedirs(out, exist_ok=True); pg.screenshot(path=os.path.join(out, f'banner_{lang}.png')); pg.close()
    b.close()
print('banners OK')
