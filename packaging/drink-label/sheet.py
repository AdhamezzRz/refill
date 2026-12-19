#!/usr/bin/env python3
"""out/preview-thermal.png: the four samples as the printer will print them,
pure black dots at 203 dpi, enlarged 4x on white label stock."""
import os
from PIL import Image, ImageDraw
HERE = os.path.dirname(os.path.abspath(__file__))
ids = ['hot-m', 'iced-l', 'hot-s', 'iced-m']
Z, G = 4, 60
W, H = 400 * Z, 240 * Z
sheet = Image.new('RGB', (2 * W + 3 * G, 2 * H + 3 * G), '#C2B1A2')
for i, n in enumerate(ids):
    im = Image.open(os.path.join(HERE, f'out/sample-{n}-203dpi.png')).convert('L')
    bw = im.point(lambda v: 0 if v < 128 else 255, '1').convert('RGB')
    bw = bw.resize((W, H), Image.NEAREST)
    # label stock: rounded corners, slightly warm white
    px = bw.load()
    lab = Image.new('RGB', (W, H), '#FBFAF6')
    mask = Image.new('L', (W, H), 0)
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, W - 1, H - 1), radius=8 * Z, fill=255)
    ink = bw.convert('L').point(lambda v: 255 if v < 128 else 0)
    lab.paste((20, 18, 16), (0, 0), ink)
    x, y = G + (i % 2) * (W + G), G + (i // 2) * (H + G)
    sheet.paste(lab, (x, y), mask)
sheet.save(os.path.join(HERE, 'out/preview-thermal.png'))
print('out/preview-thermal.png', sheet.size)
