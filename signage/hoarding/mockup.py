#!/usr/bin/env python3
"""Mockups for the hoarding concepts.

  python3 mockup.py PHOTO OUTDIR

For each out/*.png this writes:
  <slug>-elevation.jpg  the 4 bays straight on, in a bronze frame, wet floor below
  <slug>-on-site.jpg    the art warped onto the empty unit in PHOTO (the mall
                        photo the corners below were measured on), plus a close-up

The corners are for one photo only: the empty unit right of the café with
the umbrellas. Bay 4 runs off the right edge of that photo.
"""
import os, sys, glob
from PIL import Image, ImageDraw, ImageFilter, ImageChops, ImageEnhance

HERE = os.path.dirname(os.path.abspath(__file__))
ART_W, ART_H, BAYS = 2000, 1625, 4         # out/*.png: 4000 x 3250 units at half size
UP_H, LO_Y = 700, 725                      # upper pane 0-1400, lower 1450-3250, halved

# measured on the photo: bay edges, and the frame lines as straight lines across them
XS = [1515, 1655, 1805, 1970, 2150]
def lerp(x, x0, y0, x1, y1):
    return y0 + (y1 - y0) * (x - x0) / (x1 - x0)
TOP = lambda x: lerp(x, 1515, 770, 1970, 737)
TR_A = lambda x: lerp(x, 1515, 949, 1970, 945)     # transom bar, upper edge
TR_B = lambda x: lerp(x, 1515, 957, 1970, 953)     # transom bar, lower edge
BOT = lambda x: lerp(x, 1515, 1215, 1970, 1237)


def coeffs(dst, src):
    """Perspective coefficients that map dst quad points onto src quad points."""
    import numpy as np
    A, B = [], []
    for (x, y), (u, v) in zip(dst, src):
        A.append([x, y, 1, 0, 0, 0, -u * x, -u * y]); B.append(u)
        A.append([0, 0, 0, x, y, 1, -v * x, -v * y]); B.append(v)
    return np.linalg.solve(np.array(A, float), np.array(B, float)).tolist()


def warp(canvas, art, src_box, quad):
    l, t, r, b = src_box
    src = [(l, t), (r, t), (r, b), (l, b)]
    big = art.transform(canvas.size, Image.PERSPECTIVE, coeffs(quad, src), Image.BICUBIC)
    mask = Image.new('L', canvas.size, 0)
    ImageDraw.Draw(mask).polygon(quad, fill=255)
    canvas.paste(big, (0, 0), mask)
    return mask


def on_site(art, photo):
    base = photo.convert('RGB')
    layer = base.copy()
    full = Image.new('L', base.size, 0)
    for i in range(BAYS):
        x0, x1 = XS[i], XS[i + 1]
        sx0, sx1 = i * ART_W / BAYS, (i + 1) * ART_W / BAYS
        up = [(x0, TOP(x0)), (x1, TOP(x1)), (x1, TR_A(x1)), (x0, TR_A(x0))]
        lo = [(x0, TR_B(x0)), (x1, TR_B(x1)), (x1, BOT(x1)), (x0, BOT(x0))]
        for box, quad in (((sx0, 0, sx1, UP_H), up), ((sx0, LO_Y, sx1, ART_H), lo)):
            m = warp(layer, art, box, quad)
            full = ImageChops.lighter(full, m)
    # glass: a faint wash of the real light on the panes, blurred so the old
    # print behind does not show through
    wash = base.filter(ImageFilter.GaussianBlur(40))
    tint = Image.blend(layer, wash, 0.08)
    out = Image.composite(tint, base, full)
    # the frame: mullions and the transom bar drawn back over the print
    d = ImageDraw.Draw(out)
    bronze = (52, 45, 38)
    for x in XS:
        d.line([(x, TOP(x) - 4), (x, BOT(x) + 4)], fill=bronze, width=7)
    d.polygon([(XS[0], TR_A(XS[0])), (XS[-1], TR_A(XS[-1])), (XS[-1], TR_B(XS[-1])),
               (XS[0], TR_B(XS[0]))], fill=bronze)
    # the wet floor: a soft upside-down copy of the lower panes
    fl = out.crop((XS[0], 1150, base.size[0], 1245)).transpose(Image.FLIP_TOP_BOTTOM)
    fade = Image.linear_gradient('L').resize(fl.size).point(lambda v: int((255 - v) * 0.30))
    fl = fl.filter(ImageFilter.GaussianBlur(2.5))
    out.paste(fl, (XS[0], 1247), fade)
    return out


def elevation(art):
    """4 bays straight on: cladding above, bronze frame, wet floor below."""
    s = 0.5
    bw, up, lo, bar, mull = int(500 * s * 2), int(700 * s * 2), int(900 * s * 2), 14, 16
    W = BAYS * bw + (BAYS + 1) * mull + 240
    clad, floor = 170, 240
    H = clad + mull + up + bar + lo + mull + floor
    im = Image.new('RGB', (W, H), (233, 229, 222))
    d = ImageDraw.Draw(im)
    for y in range(0, clad, 85):                         # cladding panels
        d.line([(0, y), (W, y)], fill=(214, 209, 200), width=3)
    for x in range(0, W, 230):
        d.line([(x, 0), (x, clad)], fill=(214, 209, 200), width=3)
    fx0, fy0 = 120, clad
    fw = BAYS * bw + (BAYS + 1) * mull
    d.rectangle([fx0, fy0, fx0 + fw, fy0 + mull + up + bar + lo + mull], fill=(52, 45, 38))
    up_art = art.crop((0, 0, ART_W, UP_H))
    lo_art = art.crop((0, LO_Y, ART_W, ART_H))
    for i in range(BAYS):
        x = fx0 + mull + i * (bw + mull)
        u = up_art.crop((i * 500, 0, (i + 1) * 500, UP_H)).resize((bw, up), Image.LANCZOS)
        l = lo_art.crop((i * 500, 0, (i + 1) * 500, ART_H - LO_Y)).resize((bw, lo), Image.LANCZOS)
        im.paste(u, (x, fy0 + mull))
        im.paste(l, (x, fy0 + mull + up + bar))
    # glass sheen
    sheen = Image.new('L', im.size, 0)
    sd = ImageDraw.Draw(sheen)
    for k in range(0, fw, 900):
        sd.polygon([(fx0 + k + 300, fy0), (fx0 + k + 520, fy0), (fx0 + k + 120, fy0 + up + lo),
                    (fx0 + k - 100, fy0 + up + lo)], fill=12)
    sheen = sheen.filter(ImageFilter.GaussianBlur(30))
    im = Image.composite(Image.new('RGB', im.size, (255, 255, 255)), im, sheen)
    # floor
    fy = fy0 + mull + up + bar + lo + mull
    d = ImageDraw.Draw(im)
    d.rectangle([0, fy, W, H], fill=(196, 199, 203))
    refl = im.crop((0, fy - floor, W, fy)).transpose(Image.FLIP_TOP_BOTTOM).filter(ImageFilter.GaussianBlur(3))
    fade = Image.linear_gradient('L').resize(refl.size).point(lambda v: int((255 - v) * 0.38))
    im.paste(refl, (0, fy), fade)
    return im


if __name__ == '__main__':
    photo = Image.open(sys.argv[1])
    outdir = sys.argv[2]
    os.makedirs(outdir, exist_ok=True)
    for f in sorted(glob.glob(os.path.join(HERE, 'out', '*.png'))):
        slug = os.path.basename(f)[:-4]
        art = Image.open(f).convert('RGB')
        elevation(art).save(os.path.join(outdir, f'{slug}-elevation.jpg'), quality=90)
        site = on_site(art, photo)
        site.save(os.path.join(outdir, f'{slug}-on-site.jpg'), quality=90)
        site.crop((1330, 640, 2000, 1336)).resize((1340, 1392), Image.LANCZOS).save(
            os.path.join(outdir, f'{slug}-on-site-close.jpg'), quality=90)
        print('mockups for', slug)
