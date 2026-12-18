#!/usr/bin/env python3
"""REFILL construction hoarding: three window-wrap concepts for a new branch.

Writes one HTML page with an inline SVG per concept into out/. render.js turns
each into a vector PDF and a PNG; mockup.py places the PNGs on a photo.

The artwork is drawn for a shopfront of 4 glass bays. Each bay is 1000 units
wide. Every bay has an upper pane (y 0-1400), a transom bar (1400-1450) and a
lower pane (1450-3250). Small text never crosses a bay line (x = 1000, 2000,
3000); large type and drawings may. Once the real pane sizes are measured, set
BAYS and the pane heights below and run again.
"""
import os, re, html
import qrcode

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
OUT = os.path.join(HERE, 'out')
FONTS = os.path.join(ROOT, 'website/public/assets/fonts')
IMG = os.path.join(ROOT, 'website/public/assets/img')
LOGO = os.path.join(ROOT, 'signage/storefront/out/refill-sign-artwork-one-line.svg')

BAYS, BW = 4, 1000
W, H = BAYS * BW, 3250
UP_END, LO_TOP = 1400, 1450

PLASTER, GREIGE, TAUPE = '#F3EFE6', '#C2B1A2', '#A39077'
OLIVE, ESPRESSO, INK = '#5C6050', '#352317', '#0D0D0D'

# Logo outlines: 0-1 the cup, 2-7 the letters R E F I L L, 8-22 SPECIALTY COFFEE.
P = re.findall(r'<path d="([^"]+)"', open(LOGO).read())
CUP, LETTERS, TAG = P[0:2], P[2:8], P[8:23]
LOGO_W = 491.332


def paths(ds, fill, x, y, s, extra=''):
    body = ''.join(f'<path d="{d}"/>' for d in ds)
    return (f'<g transform="translate({x:.2f} {y:.2f}) scale({s:.4f})" fill="{fill}" '
            f'fill-rule="evenodd"{extra}>{body}</g>')


def stacked_logo(fill, cx, top, width):
    """The primary logo: cup over REFILL over SPECIALTY COFFEE."""
    s = width / LOGO_W
    return paths(CUP + LETTERS + TAG, fill, cx - width / 2, top, s)


def horizontal_logo(fill, cx, top, height):
    """Cup to the left of the wordmark and its line, both the same height."""
    s_word = height / (311.061 - 181.2)
    s_cup = height / 142.6
    cup_w, word_w, gap = 126.75 * s_cup, LOGO_W * s_word, height * 0.32
    x0 = cx - (cup_w + gap + word_w) / 2
    return (paths(CUP, fill, x0 - 182.291 * s_cup, top, s_cup) +
            paths(LETTERS + TAG, fill, x0 + cup_w + gap, top - 181.2 * s_word, s_word))


def text(x, y, t, size, fill, family='Montserrat', weight=500, anchor='middle',
         track=0.0, extra=''):
    ls = f' letter-spacing="{track * size:.1f}"' if track else ''
    return (f'<text x="{x}" y="{y}" font-family="{family}" font-size="{size}" '
            f'font-weight="{weight}" fill="{fill}" text-anchor="{anchor}"{ls}{extra}>'
            f'{html.escape(t)}</text>')


def arabic(x, y, t, size, fill, weight=500, anchor='middle'):
    return text(x, y, t, size, fill, 'Alexandria', weight, anchor)


def qr(url, x, y, size, dark, light):
    q = qrcode.QRCode(error_correction=qrcode.constants.ERROR_CORRECT_H, border=0)
    q.add_data(url)
    q.make(fit=True)
    m = q.get_matrix()
    n = len(m)
    pad = size * 0.08
    c = (size - 2 * pad) / n
    rects = ''.join(f'M{x + pad + j * c:.2f} {y + pad + i * c:.2f}h{c:.2f}v{c:.2f}h-{c:.2f}z'
                    for i, row in enumerate(m) for j, v in enumerate(row) if v)
    return (f'<rect x="{x}" y="{y}" width="{size}" height="{size}" fill="{light}"/>'
            f'<path d="{rects}" fill="{dark}" shape-rendering="crispEdges"/>')


# ---------------------------------------------------------------- 1. THE CUP
def concept_cup(him=False):
    """The whole shopfront becomes the logo: a cup too big for the glass,
    filling with espresso up to how far the fit-out has got. With him=True the
    REFILL character is in it: sipping on the lid, walking in with his pencil."""
    s = 24.0                                    # cup scale
    tx, ty = 2000 - 245.666 * s, 1540 - 26.86 * s
    X = lambda u: tx + u * s
    Y = lambda v: ty + v * s
    level = 2410                                # the coffee line: "we are here"
    inner = (f'M{X(196.536):.1f} {Y(41.15):.1f}V{Y(79.23):.1f}'
             f'A{49.13 * s:.1f} {49.13 * s:.1f} 0 0 0 {X(294.796):.1f} {Y(79.23):.1f}'
             f'V{Y(41.15):.1f}Z')
    # crema: a soft wave across the top of the coffee
    xs = [X(196.536) + i * 40 for i in range(int((X(294.796) - X(196.536)) / 40) + 2)]
    import math
    wave = ' '.join(f'L{x:.1f} {level + 22 * math.sin((x - xs[0]) / 260):.1f}' for x in xs)
    crema = 'M' + wave[1:] + f' L{xs[-1]:.1f} {H} L{xs[0]:.1f} {H}Z'
    coffee = 'M' + ' '.join(f'L{x:.1f} {level + 70 + 18 * math.sin((x - xs[0]) / 260 + .6):.1f}'
                            for x in xs)[1:] + f' L{xs[-1]:.1f} {H} L{xs[0]:.1f} {H}Z'

    g = [f'<rect width="{W}" height="{H}" fill="{PLASTER}"/>']
    # headline on the upper panes
    if him:      # set left, so he has the right end of the lid to sit on
        g.append(text(480, 300, 'Something good', 232, ESPRESSO, weight=300, anchor='start', track=-0.01))
        g.append(text(480, 555, 'is brewing.', 232, ESPRESSO, weight=300, anchor='start', track=-0.01))
        g.append(arabic(480, 800, 'حاجة حلوة بتتحضّر هنا', 124, ESPRESSO, weight=400, anchor='start'))
    else:
        g.append(text(2000, 470, 'Something good is brewing.', 236, ESPRESSO, weight=300, track=-0.01))
        g.append(arabic(2000, 760, 'حاجة حلوة بتتحضّر هنا', 150, ESPRESSO, weight=400))
    # the coffee, clipped to the inside of the cup
    cx_, cy_ = X(245.666), Y(79.23)
    g.append(f'<clipPath id="in"><path d="{inner}" transform="translate({cx_} {cy_}) scale(1.01) '
             f'translate({-cx_} {-cy_})"/></clipPath>')
    g.append(f'<g clip-path="url(#in)"><path d="{crema}" fill="{TAUPE}"/>'
             f'<path d="{coffee}" fill="{ESPRESSO}"/></g>')
    # the cup itself: lid bar and bowl, straight from the logo outlines
    g.append(paths(CUP, ESPRESSO, tx, ty, s))
    # the logo, in plaster, floating in the coffee
    word_s = 4.3
    g.append(paths(LETTERS + TAG, PLASTER, 2000 - LOGO_W * word_s / 2, 2560 - 181.2 * word_s, word_s))
    # the measuring marks on the outside of the cup: how far the fit-out has got
    marks = [('FIRST CUP', 1950), ('BEANS', 2110), ('THE BAR', level), ('WALLS', 2570),
             ('PERMITS', 2730)]
    x0 = X(309.041)
    for label, y in marks:
        done = y > level
        g.append(f'<rect x="{x0 + 10}" y="{y - 4}" width="{90 if label != "THE BAR" else 120}" '
                 f'height="8" fill="{ESPRESSO}"/>')
        if label == 'THE BAR':
            continue
        g.append(text(x0 + 125, y + 14, label + ('  ✓' if done else ''), 38,
                      ESPRESSO, weight=600 if done else 500, anchor='start', track=0.2))
    # the only olive on the page: the "we are here" tag at the coffee line
    tag_x, tag_y = x0 + 125, level - 58
    g.append(f'<path d="M{tag_x - 22} {level}L{tag_x + 8} {tag_y}H{tag_x + 300}V{tag_y + 116}H{tag_x + 8}Z" fill="{OLIVE}"/>')
    g.append(text(tag_x + 30, level - 8, 'THE BAR', 38, PLASTER, weight=600, anchor='start', track=0.2))
    g.append(text(tag_x + 30, level + 40, "WE'RE HERE", 30, PLASTER, weight=500, anchor='start', track=0.2))
    if not him:
        # a quiet line up the left edge
        g.append(text(0, 0, 'SPECIALTY COFFEE  ·  OPENING SOON', 52, ESPRESSO, weight=500, track=0.2,
                      extra=f' transform="translate(250 2250) rotate(-90)"'))
        g.append(arabic(250, 3150, 'قريباً', 70, ESPRESSO))
        return ''.join(g)
    # him, sitting on the right end of the lid with his coffee: seat on the lid top
    lid_top = Y(0)
    sit = CHAR['sit']
    k = (1385 - lid_top) / (sit['h'] - sit['ledge'])
    sx = 3470 - sit['w'] * k
    g.append(person('sit', sx, lid_top - sit['ledge'] * k, k))
    head_y = lid_top - sit['ledge'] * k
    g.append(label_mark(3540, head_y + 150, ['QUALITY', 'CONTROL'], 3290))
    # him again, walking in from the left with the pencil that drew the cup
    pen = CHAR['pencil']
    k2 = 1560 / pen['h']
    g.append(person('pencil', 10, 3215 - pen['h'] * k2, k2))
    g.append(label_mark(30, 1610, ['THE ARCHITECT'], None))
    # opening line, bottom right, under the marks
    g.append(text(x0 + 125, 2930, 'OPENING', 46, ESPRESSO, weight=600, anchor='start', track=0.2))
    g.append(text(x0 + 125, 3000, 'SOON', 46, ESPRESSO, weight=600, anchor='start', track=0.2))
    g.append(arabic(x0 + 125, 3135, 'قريباً', 96, ESPRESSO, anchor='start'))
    return ''.join(g)


def load_char():
    import json
    out = {}
    for n in ('sit', 'pencil'):
        f = os.path.join(HERE, 'source', f'{n}.json')
        if os.path.exists(f):
            out[n] = json.load(open(f))
    return out


CHAR = load_char()


def person(name, x, y, k, line=ESPRESSO, fill=PLASTER):
    """The REFILL character: a plaster silhouette (so he stands in front of the
    cup) with his drawing lines on top."""
    c = CHAR[name]
    return (f'<g transform="translate({x:.1f} {y:.1f}) scale({k:.5f})">'
            f'<path d="{c["fill"]}" fill="{fill}" fill-rule="evenodd"/>'
            f'<path d="{c["lines"]}" fill="{line}" fill-rule="evenodd"/></g>')


def label_mark(x, y, lines, to_x):
    """A small caption in the style of the cup's measuring marks."""
    g = []
    if to_x is not None:
        g.append(f'<rect x="{to_x}" y="{y - 4}" width="{x - to_x - 20}" height="8" fill="{ESPRESSO}"/>')
    for i, t in enumerate(lines):
        g.append(text(x, y + 14 + i * 56, t, 38, ESPRESSO, weight=600, anchor='start', track=0.2))
    return ''.join(g)


# ------------------------------------------------------------- 2. THE ARCHES
def concept_arches():
    """Four arched windows (the arch from the REFILL interior) look into the
    café that is being built, under a wide logo."""
    g = [f'<rect width="{W}" height="{H}" fill="{PLASTER}"/>',
         '<filter id="lime" x="0" y="0" width="100%" height="100%">'
         '<feTurbulence type="fractalNoise" baseFrequency="0.0035 0.006" numOctaves="4" seed="7"/>'
         '<feColorMatrix values="0 0 0 0 0.64  0 0 0 0 0.565  0 0 0 0 0.467  0 0 0 0.20 0"/>'
         '</filter>',
         f'<rect width="{W}" height="{H}" filter="url(#lime)"/>']
    g.append(horizontal_logo(ESPRESSO, 2000, 360, 620))
    # the mullion at x 2000 splits the line in two
    g.append(text(1920, 1250, 'OPENING SOON', 92, ESPRESSO, weight=500, anchor='end', track=0.2))
    g.append(arabic(2080, 1250, 'قريباً', 110, ESPRESSO, anchor='start'))
    shots = [('space-bar.webp', 'THE BAR', 'xMidYMid slice'),
             ('space-window-bench.webp', 'THE WINDOW SEAT', 'xMidYMid slice'),
             ('space-interior-wide.webp', 'THE ROOM', 'xMidYMid slice'),
             ('space-planter-lounge.webp', 'THE LOUNGE', 'xMidYMid slice')]
    aw, top, bot = 700, 1600, 2980
    for i, (f, cap, par) in enumerate(shots):
        cx = i * BW + BW / 2
        r = aw / 2
        arch = f'M{cx - r} {bot}V{top + r}A{r} {r} 0 0 1 {cx + r} {top + r}V{bot}Z'
        ring = f'M{cx - r - 28} {bot + 28}V{top + r}A{r + 28} {r + 28} 0 0 1 {cx + r + 28} {top + r}V{bot + 28}Z'
        g.append(f'<clipPath id="a{i}"><path d="{arch}"/></clipPath>')
        g.append(f'<path d="{ring}" fill="none" stroke="{ESPRESSO}" stroke-width="6"/>')
        g.append(f'<image href="file://{IMG}/{f}" x="{cx - r}" y="{top}" width="{aw}" '
                 f'height="{bot - top}" preserveAspectRatio="{par}" clip-path="url(#a{i})"/>')
        g.append(text(cx, 3130, cap, 50, ESPRESSO, weight=500, track=0.2))
    # one olive mark: a round "peek" seal on the second arch, like the porthole in the door
    cx, cy = 1500 + 260, 1690
    g.append(f'<circle cx="{cx}" cy="{cy}" r="150" fill="{OLIVE}"/>')
    g.append(text(cx, cy - 8, 'TAKE A', 38, PLASTER, weight=500, track=0.2))
    g.append(text(cx, cy + 46, 'PEEK', 54, PLASTER, weight=600, track=0.2))
    return ''.join(g)


# ------------------------------------------------------- 3. UNDER BREWSTRUCTION
def concept_blueprint():
    """A construction drawing for a cup of coffee: caution tape, a dimensioned
    cup, an architect's title block and a QR code to the website."""
    g = [f'<rect width="{W}" height="{H}" fill="{ESPRESSO}"/>']
    grid = ''.join(f'<path d="M{x} 0V{H}"/>' for x in range(0, W + 1, 100)) + \
           ''.join(f'<path d="M0 {y}H{W}"/>' for y in range(0, H + 1, 100))
    g.append(f'<g stroke="{GREIGE}" stroke-opacity=".10" stroke-width="2">{grid}</g>')
    major = ''.join(f'<path d="M{x} 0V{H}"/>' for x in range(0, W + 1, 500)) + \
            ''.join(f'<path d="M0 {y}H{W}"/>' for y in range(0, H + 1, 500))
    g.append(f'<g stroke="{GREIGE}" stroke-opacity=".20" stroke-width="3">{major}</g>')

    def tape(y, h, rot=0, cx=2000, length=W + 400, label='UNDER BREWSTRUCTION'):
        stripes = ''.join(f'<path d="M{x} {y}l{h} 0l-{h} {h}l-{h} 0z"/>'
                          for x in range(-400, W + 800, int(h * 2)))
        words = f'   ◆   '.join([label, 'قريباً', 'OPENING SOON', 'قريباً'] * 6)
        t = (f'<text x="{cx}" y="{y + h * 0.66}" font-family="Montserrat, Alexandria" '
             f'font-size="{h * 0.44:.0f}" font-weight="600" fill="{ESPRESSO}" '
             f'text-anchor="middle" letter-spacing="{h * 0.07:.1f}">{html.escape(words)}</text>')
        body = (f'<rect x="-400" y="{y}" width="{W + 800}" height="{h}" fill="{PLASTER}"/>'
                f'<g fill="{GREIGE}" clip-path="url(#tp{y})">{stripes}</g>'
                f'<rect x="-400" y="{y + h * .16}" width="{W + 800}" height="{h * .68}" fill="{PLASTER}"/>' + t)
        clip = f'<clipPath id="tp{y}"><rect x="-400" y="{y}" width="{W + 800}" height="{h}"/></clipPath>'
        return clip + f'<g transform="rotate({rot} {cx} {y + h / 2})">{body}</g>'

    g.append(tape(40, 150, rot=0.8))
    # the headline
    g.append(text(160, 620, 'UNDER', 330, PLASTER, weight=700, anchor='start', track=0.04))
    g.append(text(160, 1000, 'BREWSTRUCTION.', 330, PLASTER, weight=700, anchor='start', track=0.0))
    g.append(text(170, 1220, 'Fitting out your next favourite cup.', 96, GREIGE,
                  family='Inter', weight=400, anchor='start'))
    g.append(arabic(3840, 1220, 'قهوتك الجاية بتتبني هنا', 96, GREIGE, weight=400, anchor='end'))

    # the drawing: the logo cup as a line drawing with dimensions, in bay 2
    s = 7.0
    tx, ty = 1500 - 245.666 * s, 1700
    X = lambda u: tx + u * s
    Y = lambda v: ty + v * s
    g.append(paths(CUP, 'none', tx, ty, s,
                   extra=f' stroke="{PLASTER}" stroke-width="{4 / s:.3f}"'))
    # section hatching: the coffee inside
    lvl = Y(62)
    inner = (f'M{X(196.536):.1f} {Y(41.15):.1f}V{Y(79.23):.1f}'
             f'A{49.13 * s:.1f} {49.13 * s:.1f} 0 0 0 {X(294.796):.1f} {Y(79.23):.1f}'
             f'V{Y(41.15):.1f}Z')
    hatch = ''.join(f'<path d="M{x} {lvl}l-700 700"/>' for x in range(int(X(196)), int(X(296)) + 700, 34))
    g.append(f'<clipPath id="cf"><path d="{inner}"/></clipPath>'
             f'<clipPath id="lv"><rect x="0" y="{lvl}" width="{W}" height="{H}"/></clipPath>'
             f'<g clip-path="url(#cf)"><g clip-path="url(#lv)" stroke="{GREIGE}" stroke-width="4">{hatch}</g></g>')
    g.append(f'<path d="M{X(196.536)} {lvl}H{X(294.796)}" stroke="{PLASTER}" stroke-width="4" stroke-dasharray="20 12"/>')

    def dim_h(x1, x2, y, label):
        a = 18
        return (f'<g stroke="{GREIGE}" stroke-width="3" fill="none">'
                f'<path d="M{x1} {y}H{x2}M{x1} {y - 40}V{y + 40}M{x2} {y - 40}V{y + 40}"/>'
                f'<path d="M{x1 + a * 2} {y - a}L{x1} {y}L{x1 + a * 2} {y + a}M{x2 - a * 2} {y - a}L{x2} {y}L{x2 - a * 2} {y + a}"/></g>'
                + f'<rect x="{(x1 + x2) / 2 - 250}" y="{y - 34}" width="500" height="68" fill="{ESPRESSO}"/>'
                + text((x1 + x2) / 2, y + 16, label, 44, GREIGE, weight=500, track=0.2))
    g.append(dim_h(X(182.291), X(309.041), Y(142.6) + 110, 'ONE GOOD DAY'))
    # callouts in bay 1, with leaders across to the drawing
    calls = [('CREMA', 'thin and honest', Y(62) - 20),
             ('DOUBLE SHOT', '18 g in · 36 g out', Y(80)),
             ('EXTRACTION', '28 seconds', Y(98)),
             ('WATER', '93 °C', Y(116)),
             ('PATIENCE', 'almost out', Y(134) - 10)]
    for i, (k, v, y) in enumerate(calls):
        ly = 1720 + i * 250
        tx2 = X(205) + i * 8 if i < 4 else X(230)
        g.append(f'<path d="M820 {ly - 20}H900L{tx2:.0f} {y:.0f}" stroke="{PLASTER}" stroke-width="3" fill="none"/>'
                 f'<circle cx="{tx2:.0f}" cy="{y:.0f}" r="10" fill="{PLASTER}"/>')
        g.append(text(800, ly - 34, k, 46, PLASTER, weight=600, anchor='end', track=0.2))
        g.append(text(800, ly + 40, v, 62, GREIGE, family='Inter', weight=400, anchor='end'))

    # the title block, in bay 3
    bx, by, bw = 2080, 1590, 840
    rows = [('PROJECT', 'REFILL Specialty Coffee'), ('SHEET', 'A-01  Front of house'),
            ('STATUS', 'Fitting out'), ('OPENING', 'Soon'), ('SCALE', '1 cup : 1 good day'),
            ('REVISION', 'Final roast')]
    rh = 215
    g.append(f'<rect x="{bx}" y="{by}" width="{bw}" height="{rh * len(rows)}" fill="none" stroke="{PLASTER}" stroke-width="5"/>')
    for i, (k, v) in enumerate(rows):
        y = by + i * rh
        if i:
            g.append(f'<path d="M{bx} {y}H{bx + bw}" stroke="{PLASTER}" stroke-width="3"/>')
        g.append(text(bx + 40, y + 70, k, 38, GREIGE, weight=500, anchor='start', track=0.2))
        g.append(text(bx + 40, y + 160, v, 60, PLASTER, family='Inter', weight=500, anchor='start'))
    g.append(arabic(bx + bw - 40, by + 3 * rh + 160, 'قريباً', 60, PLASTER, anchor='end'))
    # the one olive mark: a big approval stamp in the top-right corner
    sx, sy, r = 3470, 480, 250
    g.append(f'<g transform="rotate(-14 {sx} {sy})">'
             f'<circle cx="{sx}" cy="{sy}" r="{r}" fill="{OLIVE}"/>'
             f'<circle cx="{sx}" cy="{sy}" r="{r - 30}" fill="none" stroke="{PLASTER}" stroke-width="6"/>'
             + text(sx, sy - 95, 'APPROVED', 44, PLASTER, weight=600, track=0.2)
             + f'<path d="M{sx - 60} {sy - 5}l42 42l84 -84" stroke="{PLASTER}" stroke-width="22" fill="none" stroke-linecap="round" stroke-linejoin="round"/>'
             + text(sx, sy + 98, 'FOR', 34, PLASTER, weight=500, track=0.2)
             + text(sx, sy + 150, 'CAFFEINE', 44, PLASTER, weight=700, track=0.14)
             + '</g>')

    # bay 4: the logo, the QR code and the address
    g.append(stacked_logo(PLASTER, 3500, 1610, 640))
    g.append(qr('https://therefillcafe.com', 3270, 2160, 460, ESPRESSO, PLASTER))
    g.append(text(3500, 2730, 'SCAN FOR OPENING DAY', 40, GREIGE, weight=500, track=0.2))
    g.append(text(3500, 2820, 'therefillcafe.com', 64, PLASTER, family='Inter', weight=500))
    # a second strip of tape, slanting across the bottom corner
    g.append(tape(3060, 150, rot=-1.1, label='MIND THE CREMA'))
    return ''.join(g)


CONCEPTS = [('1-the-cup', 'The cup', concept_cup),
            ('4-the-cup-and-him', 'The cup, with him', lambda: concept_cup(him=True)),
            ('2-the-arches', 'The arches', concept_arches),
            ('3-brewstruction', 'Under brewstruction', concept_blueprint)]


def page(svg, title):
    faces = ''.join(
        f"@font-face{{font-family:'{fam}';font-weight:{wt};src:url(file://{FONTS}/{f}) format('woff2');{rng}}}"
        for fam, wt, f, rng in [
            ('Montserrat', '200 700', 'montserrat-latin.woff2', ''),
            ('Inter', '400 600', 'inter-latin.woff2', ''),
            ('Alexandria', '300 600', 'alexandria-arabic.woff2', 'unicode-range:U+0600-06FF,U+0750-077F,U+FB50-FDFF,U+FE70-FEFC;'),
            ('Alexandria', '300 600', 'alexandria-latin.woff2', '')])
    return (f'<!doctype html><html><head><meta charset="utf-8"><title>REFILL hoarding: {title}</title>'
            f'<style>{faces}html,body{{margin:0;background:{PLASTER}}}svg{{display:block;width:100vw;height:auto}}'
            f'@page{{size:400mm 325mm;margin:0}}</style></head><body>'
            f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}" width="{W}" height="{H}">{svg}</svg>'
            f'</body></html>')


if __name__ == '__main__':
    os.makedirs(OUT, exist_ok=True)
    for slug, title, fn in CONCEPTS:
        with open(os.path.join(OUT, f'{slug}.html'), 'w') as f:
            f.write(page(fn(), title))
        print('wrote', slug)
