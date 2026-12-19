#!/usr/bin/env python3
"""Builds out/refill-drink-label.html: one self-contained page (fonts and logo
inside) that designs and prints REFILL's 50 x 30 mm drink label on the
XPrinter XP-235B. Run it again after editing template.html."""
import os, re, json, base64

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
LOGO = os.path.join(ROOT, 'signage/storefront/out/refill-sign-artwork-one-line.svg')
FONT = os.path.join(ROOT, 'website/public/assets/fonts/montserrat-latin.woff2')

P = re.findall(r'<path d="([^"]+)"', open(LOGO).read())
page = open(os.path.join(HERE, 'template.html')).read()
page = page.replace('/*MONTSERRAT*/', base64.b64encode(open(FONT, 'rb').read()).decode())
page = page.replace('/*CUP*/', json.dumps(P[0:2])).replace('/*WORD*/', json.dumps(P[2:8]))
os.makedirs(os.path.join(HERE, 'out'), exist_ok=True)
open(os.path.join(HERE, 'out/refill-drink-label.html'), 'w').write(page)
print('out/refill-drink-label.html', len(page) // 1024, 'KB')
