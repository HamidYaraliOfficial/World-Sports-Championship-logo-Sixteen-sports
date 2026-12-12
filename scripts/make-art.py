#!/usr/bin/env python3
"""Renders the logo and all launcher icons from assets/art/logo.html with Playwright/Chromium (PNG output)."""
import os, sys
from playwright.sync_api import sync_playwright
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
src = 'file://' + os.path.join(ROOT, 'assets/art/logo.html')
res = os.path.join(ROOT, 'android/app/src/main/res')
def shot(b, mode, size, out):
    pg = b.new_page(viewport={'width': 512, 'height': 512}, device_scale_factor=size / 512)
    pg.goto(src + '?mode=' + mode); pg.wait_for_timeout(500)
    pg.evaluate("document.fonts.ready"); pg.wait_for_timeout(200)
    os.makedirs(os.path.dirname(out), exist_ok=True)
    pg.screenshot(path=out, omit_background=True, clip={'x': 0, 'y': 0, 'width': 512, 'height': 512}); pg.close()
with sync_playwright() as p:
    b = p.chromium.launch()
    shot(b, 'full', 1024, os.path.join(ROOT, 'assets/art/logo-1024.png'))
    shot(b, 'full', 512, os.path.join(ROOT, 'assets/art/icon-512.png'))
    shot(b, 'square', 1024, os.path.join(ROOT, 'assets/art/logo-square-1024.png'))
    shot(b, 'square', 512, os.path.join(ROOT, 'assets/art/icon-square-512.png'))
    for d, s in (('mdpi', 48), ('hdpi', 72), ('xhdpi', 96), ('xxhdpi', 144), ('xxxhdpi', 192)):
        shot(b, 'full', s, os.path.join(res, f'mipmap-{d}/ic_launcher.png')); shot(b, 'round', s, os.path.join(res, f'mipmap-{d}/ic_launcher_round.png'))
    for d, s in (('mdpi', 108), ('hdpi', 162), ('xhdpi', 216), ('xxhdpi', 324), ('xxxhdpi', 432)):
        shot(b, 'fg', s, os.path.join(res, f'mipmap-{d}/ic_launcher_foreground.png'))
    b.close()
print('art OK')
