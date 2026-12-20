"""REFILL van wrap v3, "FULL OF BEANS".

The van is see-through and packed to the roof with roasted coffee beans, like a giant bean hopper.
The beans run over the body and the cargo windows (one-way vision film, so you still see out). The
driver's door glass and the windscreen stay clear. On top, the white roof carries REFILL. On the sliding
door there's a REFILL coffee-bag label ("FULL OF BEANS.", origin El Shorouk, net weight: one van),
and our man sits on its corner. The front door has a stamp: 100% ARABICA · 0% EMPTY.

The bean photo (source/beans-texture-higgsfield.jpg, 5440 x 3060) was generated with Higgsfield.
Beans print ~8.5 cm each (~70 dpi at full size); each body panel takes its own crop, so the
texture never repeats and any seam sits in a door gap.
Drawn in the photo's pixel space like v1 (../tools/van.py). Writes build/.
"""
import math, os, sys
import cv2, numpy as np
HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.abspath(f"{HERE}/../tools"))
import van
from van import W, H, ESP, ESP_TOP, PLASTER, TAUPE, CREMA, CREMA_HI, FONTS, LOGO_D, LOGO_W, contour_path

OUT = f"{HERE}/build"; os.makedirs(OUT, exist_ok=True)
SRC = f"{HERE}/source"
TEX_FULL = f"{SRC}/beans-texture-higgsfield.jpg"
TEX = f"{OUT}/beans-1800.jpg"            # screen copy for the mockups/layouts; the print uses TEX_FULL
FONTCSS = (f"@font-face{{font-family:RefillSans;src:url('file://{FONTS}/Montserrat-600.ttf');font-weight:600}}"
           f"@font-face{{font-family:RefillSans;src:url('file://{FONTS}/Montserrat-500.ttf');font-weight:500}}"
           f"@font-face{{font-family:RefillBody;src:url('file://{FONTS}/Inter-400.ttf')}}")
TW, TH = 5440, 3060
BEAN_PX = 220                              # one bean in the texture
BEAN_MM = 85                               # one bean on the van
K = BEAN_MM / van.MM_PER_PX / BEAN_PX      # texture px -> photo px
TEXW, TEXH = TW * K, TH * K

def T(x, y, s, size, fill=ESP, anchor="middle", weight=600, ls=0, extra=""):
    return (f'<text x="{x:.1f}" y="{y:.1f}" text-anchor="{anchor}" font-family="RefillSans" font-weight="{weight}" '
            f'font-size="{size}" letter-spacing="{ls}" fill="{fill}" {extra}>{s}</text>')

def him_t(x_hand, y_seat, height, flip=False):
    F = FIG; sc = height / (F["bottom"] - F["top"])
    if flip: return f"translate({x_hand + F['hand_x'] * sc:.2f} {y_seat - F['ledge'] * sc:.2f}) scale({-sc:.5f} {sc:.5f})"
    return f"translate({x_hand - F['hand_x'] * sc:.2f} {y_seat - F['ledge'] * sc:.2f}) scale({sc:.5f})"

def man(t):
    return (f'<g transform="{t}"><path d="{FIG["sil"]}" fill="{PLASTER}"/>'
            f'<path d="{FIG["lines"]}" fill="{ESP}" fill-rule="evenodd"/></g>')

# ------------------------------------------------------------------ the pile's top edge: loose beans drawn one by one
def bean(cx, cy, r, rot, tone):
    c0 = ["#6b4329", "#5a3620", "#734a2e", "#4f2f1b"][tone % 4]
    return (f'<g transform="translate({cx:.1f} {cy:.1f}) rotate({rot:.0f})">'
            f'<ellipse rx="{r * .74:.2f}" ry="{r:.2f}" fill="{c0}"/>'
            f'<ellipse rx="{r * .74:.2f}" ry="{r:.2f}" fill="url(#bshade)"/>'
            f'<path d="M0 {-r * .86:.2f} C{-r * .32:.2f} {-r * .3:.2f} {r * .32:.2f} {r * .3:.2f} 0 {r * .86:.2f}" '
            f'fill="none" stroke="#2a170c" stroke-width="{r * .16:.2f}" stroke-linecap="round"/></g>')

def surface(u, seed=0):
    """Height of the pile at x (photo px): heaped a little in the middle, lumpy."""
    return 232 - 9 * math.exp(-((u - 560) / 260) ** 2) + 2.2 * math.sin(u / 13 + seed) + 1.6 * math.sin(u / 5.3 + 2 * seed)

def pile_edge(x0, x1, ys, rng, r=14.5):
    out = []
    for row, dy in ((0, 4.0), (1, -3.5)):
        x = x0 + rng.uniform(0, 8)
        while x < x1:
            out.append(bean(x, ys(x) + dy + rng.uniform(-2, 2), r * rng.uniform(.85, 1.08), rng.uniform(-80, 80), int(rng.integers(0, 4))))
            x += r * rng.uniform(1.25, 1.6)
    return "".join(out)

# ------------------------------------------------------------------ sides
PANELS_A = [(0, 397, 0.06), (397, 724, 0.38), (724, W, 0.71)]   # rear quarter, sliding door, pillar + front door: own crop each

def side_svg(side):
    flip = side == "B"
    mx = (lambda x: W - x) if flip else (lambda x: x)
    rng = np.random.default_rng(11 if flip else 7)
    xs = np.arange(-4, W + 5, 3.0)
    top = [(mx(x), surface(x)) for x in xs]
    if flip: top = top[::-1]
    fill = "M" + " L".join(f"{x:.1f} {y:.2f}" for x, y in top) + f" L{W + 5} {H} L-5 {H}Z"
    ys = (lambda x: surface(W - x)) if flip else surface

    # texture, one crop per panel
    imgs = []
    for i, (a, b, ox) in enumerate(PANELS_A):
        xa, xb = sorted((mx(a), mx(b)))
        imgs.append(f'<clipPath id="p{side}{i}"><rect x="{xa:.1f}" y="0" width="{xb - xa:.1f}" height="{H}"/></clipPath>'
                    f'<image href="file://{TEX}" x="{xa - ox * (TEXW - (xb - xa)):.1f}" y="{214:.1f}" width="{TEXW:.1f}" height="{TEXH:.1f}" '
                    f'preserveAspectRatio="none" clip-path="url(#p{side}{i})"/>')
    shade = (f'<rect x="0" y="200" width="{W}" height="70" fill="url(#topshade)"/>')     # beans darker just under the edge
    edge = pile_edge(-10, W + 10, ys, rng)

    # roof: REFILL
    roof = (T(mx(560), 187, "REFILL", 52, ESP, ls=16)
            + T(mx(262), 180, "FRESHLY ROASTED", 9, ESP, ls=4.5) + T(mx(838), 180, "ALWAYS REFILLED", 9, ESP, ls=4.5))

    # the coffee-bag label on the sliding door
    lx0, lx1, ly0, ly1 = 414, 652, 384, 612
    if flip: lx0, lx1 = W - lx1, W - lx0
    cx = (lx0 + lx1) / 2
    rows = [("ORIGIN", "EL SHOROUK"), ("NOTES", "CHOCOLATE · CARAMEL · JOY"), ("NET WEIGHT", "ONE VAN")]
    tab = "".join(T(lx0 + 16, 549 + i * 14, k, 7.2, TAUPE, anchor="start", ls=1.4) + T(lx1 - 16, 549 + i * 14, v, 7.2, ESP, anchor="end", ls=1.1)
                  for i, (k, v) in enumerate(rows))
    lg_w = 74
    label = (f'<rect x="{lx0 + 3}" y="{ly0 + 5}" width="{lx1 - lx0}" height="{ly1 - ly0}" rx="9" fill="#000" opacity=".35" filter="url(#soft)"/>'
             f'<rect x="{lx0}" y="{ly0}" width="{lx1 - lx0}" height="{ly1 - ly0}" rx="9" fill="{PLASTER}"/>'
             f'<rect x="{lx0 + 6}" y="{ly0 + 6}" width="{lx1 - lx0 - 12}" height="{ly1 - ly0 - 12}" rx="6" fill="none" stroke="{ESP}" stroke-width="1.1"/>'
             f'<g transform="translate({cx - lg_w / 2:.1f} {ly0 + 16}) scale({lg_w / LOGO_W:.5f})" fill="{ESP}"><path d="{LOGO_D}" fill-rule="evenodd"/></g>'
             f'<line x1="{lx0 + 16}" y1="{ly0 + 75}" x2="{lx1 - 16}" y2="{ly0 + 75}" stroke="{ESP}" stroke-width=".8"/>'
             + T(cx, ly0 + 100, "FULL OF", 19, ESP, ls=9)
             + T(cx, ly0 + 140, "BEANS.", 40, ESP, ls=5)
             + f'<line x1="{lx0 + 16}" y1="{ly0 + 148}" x2="{lx1 - 16}" y2="{ly0 + 148}" stroke="{ESP}" stroke-width=".8"/>'
             + tab
             + f'<line x1="{lx0 + 16}" y1="{ly1 - 26}" x2="{lx1 - 16}" y2="{ly1 - 26}" stroke="{ESP}" stroke-width=".8"/>'
             + T(cx, ly1 - 12, "therefillcafe.com", 11, ESP, ls=1.4))
    # him, on the label's top corner (the corner nearer the rear), legs over the edge
    ht = him_t(lx0 + 18, ly0, 112) if not flip else him_t(lx1 - 18, ly0, 112, True)

    # the stamp on the front door
    sx, sy, sr = mx(944), 472, 47
    ring = f"M{sx - sr + 10:.1f} {sy} a{sr - 10} {sr - 10} 0 1 1 {2 * (sr - 10)} 0 a{sr - 10} {sr - 10} 0 1 1 {-2 * (sr - 10)} 0"
    stamp = (f'<circle cx="{sx}" cy="{sy + 3}" r="{sr}" fill="#000" opacity=".3" filter="url(#soft)"/>'
             f'<circle cx="{sx}" cy="{sy}" r="{sr}" fill="{PLASTER}"/><circle cx="{sx}" cy="{sy}" r="{sr - 4}" fill="none" stroke="{ESP}" stroke-width="1.2"/>'
             f'<circle cx="{sx}" cy="{sy}" r="{sr - 19}" fill="none" stroke="{ESP}" stroke-width=".8"/>'
             f'<path id="ring{side}" d="{ring}" fill="none"/>'
             f'<text font-family="RefillSans" font-weight="600" font-size="7.6" fill="{ESP}"><textPath href="#ring{side}" startOffset="0" textLength="{2 * math.pi * (sr - 10) - 6:.1f}" lengthAdjust="spacing">'
             f'100% ARABICA  ·  0% EMPTY  ·  FRESHLY ROASTED  ·</textPath></text>'
             + T(sx, sy + 3, "0%", 17, ESP) + T(sx, sy + 13, "EMPTY", 5.6, ESP, ls=1.6))

    defs = f"""<defs><style>{FONTCSS}</style>
<clipPath id="fill{side}"><path d="{BEAN_PATH[side]}" clip-rule="evenodd"/></clipPath>
<clipPath id="lev{side}"><path d="{fill}"/></clipPath>
<clipPath id="body{side}"><path d="{BODY_PATH[side]}" clip-rule="evenodd"/></clipPath>
<radialGradient id="bshade" cx=".38" cy=".3" r=".8"><stop offset="0" stop-color="#fff" stop-opacity=".22"/><stop offset=".55" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".35"/></radialGradient>
<linearGradient id="topshade" x1="0" y1="0" x2="0" y2="1"><stop offset=".35" stop-color="#000" stop-opacity=".45"/><stop offset="1" stop-color="#000" stop-opacity="0"/></linearGradient>
<filter id="soft" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="3"/></filter>
</defs>"""
    body = f"""<g clip-path="url(#body{side})"><rect width="{W}" height="{H}" fill="{PLASTER}"/>{roof}</g>
<g clip-path="url(#fill{side})">
  <g clip-path="url(#lev{side})">{''.join(imgs)}{shade}</g>
  {edge}
  {label}{stamp}{man(ht)}
</g>"""
    return f'<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="{W}" height="{H}" viewBox="0 0 {W} {H}">{defs}{body}</svg>'

# ------------------------------------------------------------------ rear door and front (mm, flat)
sys.path.insert(0, os.path.abspath(f"{HERE}/../tools"))
from flat import qr, RW, RH, FW, FH

def tex_block(x0, y0, w, h, bean_mm=85, ox=.3, oy=.0):
    k = bean_mm / BEAN_PX; tw, th = TW * k, TH * k
    return f'<image href="file://{TEX}" x="{x0 - ox * max(tw - w, 0):.1f}" y="{y0 - oy * max(th - h, 0):.1f}" width="{tw:.1f}" height="{th:.1f}" preserveAspectRatio="none"/>'

def rear_svg(guides=False):
    outline = f"M60 {RH} L40 300 Q40 40 300 30 L{RW - 300} 30 Q{RW - 40} 40 {RW - 40} 300 L{RW - 60} {RH}Z"
    window = f"M200 175 Q200 135 250 135 L{RW - 250} 135 Q{RW - 200} 135 {RW - 200} 175 L{RW - 188} 560 Q{RW - 188} 592 {RW - 225} 592 L225 592 Q188 592 188 560Z"
    lamps = f"M55 860 h105 v420 h-105z M{RW - 160} 860 h105 v420 h-105z"
    plate = f"M{RW / 2 - 260} 1250 h520 v120 h-520z"
    rng = np.random.default_rng(3)
    lev = lambda x: 250 + 8 * math.sin(x / 45) - 22 * math.exp(-((x - RW / 2) / 380) ** 2)
    xs = np.arange(-10, RW + 11, 8.0)
    fill = "M" + " L".join(f"{x:.1f} {lev(x):.1f}" for x in xs) + f" L{RW + 10} {RH + 10} L-10 {RH + 10}Z"
    L0, L1, LT, LB = 250, RW - 250, 650, 1205
    cx = RW / 2
    label = (f'<rect x="{L0 + 8}" y="{LT + 14}" width="{L1 - L0}" height="{LB - LT}" rx="26" fill="#000" opacity=".35" filter="url(#softr)"/>'
             f'<rect x="{L0}" y="{LT}" width="{L1 - L0}" height="{LB - LT}" rx="26" fill="{PLASTER}"/>'
             f'<rect x="{L0 + 16}" y="{LT + 16}" width="{L1 - L0 - 32}" height="{LB - LT - 32}" rx="16" fill="none" stroke="{ESP}" stroke-width="3"/>'
             f'<g transform="translate({L0 + 60} {LT + 60}) scale({150 / LOGO_W:.5f})" fill="{ESP}"><path d="{LOGO_D}" fill-rule="evenodd"/></g>'
             + T(L0 + 60, LT + 200, "CAUTION:", 28, TAUPE, anchor="start", ls=8)
             + T(L0 + 56, LT + 272, "FULL OF BEANS.", 66, ESP, anchor="start", ls=4)
             + T(L0 + 60, LT + 345, "PLEASE DON'T TAILGATE.", 28, ESP, anchor="start", ls=5)
             + T(L0 + 60, LT + 385, "WE MIGHT SPILL.", 28, ESP, anchor="start", ls=5)
             + f'<line x1="{L0 + 60}" y1="{LT + 420}" x2="{L1 - 300}" y2="{LT + 420}" stroke="{ESP}" stroke-width="2"/>'
             + T(L0 + 60, LT + 470, "therefillcafe.com", 34, ESP, anchor="start", ls=2)
             + f'<g transform="translate({L1 - 262} {LT + 300})"><rect width="206" height="206" rx="12" fill="#fff" stroke="{ESP}" stroke-width="3"/>{qr("https://therefillcafe.com", 15, 15, 176, ESP)}</g>'
             + T(L1 - 159, LT + 534, "SCAN TO ORDER", 18, ESP, ls=5))
    body = f"""<clipPath id="rb"><path d="{outline} {lamps} {plate}" clip-rule="evenodd"/></clipPath><clipPath id="rf"><path d="{fill}"/></clipPath>
<g clip-path="url(#rb)"><rect x="-10" y="-10" width="{RW + 20}" height="{RH + 20}" fill="{PLASTER}"/>
{T(cx, 108, "REFILL", 64, ESP, ls=20)}
<g clip-path="url(#rf)">{tex_block(0, 160, RW, RH + 40, bean_mm=110, ox=.42)}<rect x="0" y="200" width="{RW}" height="160" fill="url(#topshade)"/></g>
{pile_edge(-10, RW + 10, lev, rng, r=36)}
{label}{man(him_t(L1 - 180, LT, 330))}
</g>"""
    shell = (f'<path d="{outline}" fill="none" stroke="#c9c2b4" stroke-width="3"/>'
             f'<path d="{lamps}" fill="#8e1d17"/><path d="{plate}" fill="#fff" stroke="#999" stroke-width="2"/>'
             f'<rect x="20" y="{RH}" width="{RW - 40}" height="140" rx="20" fill="#2a2a2a"/>')
    g = f'<g fill="none" stroke="#ff00ff" stroke-width="3"><path d="{outline}"/><path d="{lamps} {plate}"/></g><path d="{window}" fill="none" stroke="#00a0ff" stroke-width="3" stroke-dasharray="14 9"/>' if guides else ""
    return body, shell, g

def front_svg(guides=False):
    outline = f"M30 40 Q30 0 120 0 L{FW - 120} 0 Q{FW - 30} 0 {FW - 30} 40 L{FW - 10} {FH} L10 {FH}Z"
    lights = f"M50 130 h230 v170 h-230z M{FW - 280} 130 h230 v170 h-230z"
    grille = f"M{FW / 2 - 260} 330 h520 v90 h-520z"
    rng = np.random.default_rng(5)
    lev = lambda x: 80 + 6 * math.sin(x / 40)
    xs = np.arange(-10, FW + 11, 8.0)
    fill = "M" + " L".join(f"{x:.1f} {lev(x):.1f}" for x in xs) + f" L{FW + 10} {FH + 10} L-10 {FH + 10}Z"
    body = f"""<clipPath id="fb"><path d="{outline} {lights} {grille}" clip-rule="evenodd"/></clipPath><clipPath id="ff"><path d="{fill}"/></clipPath>
<g clip-path="url(#fb)"><rect x="-10" y="-10" width="{FW + 20}" height="{FH + 20}" fill="{PLASTER}"/>
<g clip-path="url(#ff)">{tex_block(0, 0, FW, FH, ox=.6, oy=.2)}<rect x="0" y="60" width="{FW}" height="110" fill="url(#topshade)"/></g>
{pile_edge(-10, FW + 10, lev, rng, r=34)}
<rect x="{FW / 2 - 200}" y="140" width="400" height="160" rx="18" fill="{PLASTER}"/>
<rect x="{FW / 2 - 190}" y="150" width="380" height="140" rx="12" fill="none" stroke="{ESP}" stroke-width="3"/>
<g transform="translate({FW / 2 - 70} 165) scale({140 / LOGO_W:.5f})" fill="{ESP}"><path d="{LOGO_D}" fill-rule="evenodd"/></g>
</g>"""
    shell = (f'<path d="{outline}" fill="none" stroke="#c9c2b4" stroke-width="3"/><path d="{lights}" fill="#d8d8d8" stroke="#888" stroke-width="3"/>'
             f'<path d="{grille}" fill="#2a2a2a"/>')
    g = f'<g fill="none" stroke="#ff00ff" stroke-width="3"><path d="{outline}"/><path d="{lights} {grille}"/></g>' if guides else ""
    return body, shell, g

def flat_defs():
    return (f'<defs><style>{FONTCSS}</style>'
            f'<radialGradient id="bshade" cx=".38" cy=".3" r=".8"><stop offset="0" stop-color="#fff" stop-opacity=".22"/><stop offset=".55" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".35"/></radialGradient>'
            f'<linearGradient id="topshade" x1="0" y1="0" x2="0" y2="1"><stop offset=".2" stop-color="#000" stop-opacity=".45"/><stop offset="1" stop-color="#000" stop-opacity="0"/></linearGradient>'
            f'<filter id="softr" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="10"/></filter></defs>')

def standalone(name, w, h, inner, pad=60):
    svg = (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{-pad} {-pad} {w + 2 * pad} {h + 2 * pad}" width="{(w + 2 * pad) / 2}" height="{(h + 2 * pad) / 2}">'
           f'{flat_defs()}<rect x="{-pad}" y="{-pad}" width="{w + 2 * pad}" height="{h + 2 * pad}" fill="#fff"/>{inner}</svg>')
    open(f"{OUT}/{name}.svg", "w").write(svg)

def cargo_windows(win):
    """The side windows of the cargo area (rear quarter + sliding door); not the driver's door glass or the windscreen."""
    n, lab, st, _ = cv2.connectedComponentsWithStats(win.astype(np.uint8))
    out = np.zeros_like(win)
    for i in range(1, n):
        x, y, w, h, a = st[i]
        if x + w < 740 and a > 2000: out |= lab == i
    return out

if __name__ == "__main__":
    im = cv2.imread(TEX_FULL); cv2.imwrite(TEX, cv2.resize(im, (1800, round(1800 * TH / TW)), interpolation=cv2.INTER_AREA), [cv2.IMWRITE_JPEG_QUALITY, 92])
    body, win = van.masks()
    FIG = van.figure()
    cw = cargo_windows(win)
    strip = np.zeros_like(body); cv2.rectangle(strip.view(np.uint8), (52, 436), (394, 462), 1, -1); strip = strip.astype(bool)
    beans_mask = body | cw | strip
    k = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (13, 13))   # close the window gaskets, smooth the arches
    beans_mask = cv2.morphologyEx(beans_mask.astype(np.uint8), cv2.MORPH_CLOSE, k) > 0
    beans_mask = cv2.morphologyEx(beans_mask.astype(np.uint8), cv2.MORPH_OPEN, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (7, 7))) > 0
    front_glass = win & ~cw
    beans_mask &= ~cv2.dilate(front_glass.astype(np.uint8), np.ones((3, 3), np.uint8)).astype(bool)
    np.save(f"{OUT}/cargo-win-A.npy", cw); np.save(f"{OUT}/beans-mask-A.npy", beans_mask)
    BODY_PATH = {"A": contour_path(body), "B": contour_path(body[:, ::-1])}
    BEAN_PATH = {"A": contour_path(beans_mask), "B": contour_path(beans_mask[:, ::-1])}
    for s in "AB":
        open(f"{OUT}/art-{s}.svg", "w").write(side_svg(s))
    b, s, _ = rear_svg(); standalone("flat-rear", RW, RH + 160, s + b)
    b, s, _ = front_svg(); standalone("flat-front", FW, FH, s + b)

    mm = van.MM_PER_PX; pages = []
    for side in "AB":
        art = open(f"{OUT}/art-{side}.svg").read(); inner = art[art.index(">") + 1: art.rindex("</svg>")]
        bm, wm = (body, cw) if side == "A" else (body[:, ::-1], cw[:, ::-1])
        guide = (f'<path d="{contour_path(bm, 1.5)}" fill="none" stroke="#ff00ff" stroke-width=".8"/>'
                 f'<path d="{contour_path(wm, 1.5)}" fill="none" stroke="#00a0ff" stroke-width=".8" stroke-dasharray="4 3"/>')
        pages.append((f"SIDE {side} · {'as in the photo, rear on the left' if side == 'A' else 'the other side, rear on the right'}",
                      f'<svg xmlns="http://www.w3.org/2000/svg" width="{W * mm / 10:.1f}mm" height="{H * mm / 10:.1f}mm" viewBox="0 0 {W} {H}">{inner}{guide}</svg>'))
    for name, fn, w, h in (("REAR DOOR", rear_svg, RW, RH + 160), ("FRONT", front_svg, FW, FH)):
        b, s, g = fn(True)
        pages.append((name, f'<svg xmlns="http://www.w3.org/2000/svg" width="{w / 10:.1f}mm" height="{h / 10:.1f}mm" viewBox="0 0 {w} {h}">{flat_defs()}{b}{g}</svg>'))
    notes = ("Scale 1:10 (1 mm here = 1 cm on the van). Magenta = panel edges from the photo; blue dashed = glass printed on ONE-WAY VISION film "
             "(cargo windows and rear window only; the driver's door glass and the windscreen stay clear). Design layout only: the wrap shop measures the van, "
             "fits each panel and adds 50 mm bleed. Beans print from source/beans-texture-higgsfield.jpg (5440 x 3060) at ~85 mm per bean, one crop per panel. "
             f"Colours: Espresso {ESP} · Plaster {PLASTER} · Taupe {TAUPE}. Font: Montserrat SemiBold.")
    html = [f"<!doctype html><meta charset=utf-8><style>{FONTCSS}@page{{size:420mm 297mm;margin:0}}body{{margin:0;font-family:RefillBody;color:{ESP}}}"
            ".pg{width:420mm;height:297mm;position:relative;break-after:page;overflow:hidden}.pg:last-child{break-after:auto}"
            "h1{font:600 6mm RefillSans;letter-spacing:.6mm;margin:0;position:absolute;left:14mm;top:10mm}"
            ".n{position:absolute;left:14mm;bottom:9mm;font-size:3mm;line-height:1.5;max-width:390mm}.art{position:absolute;left:14mm;top:24mm}</style><body>"]
    for title, svg in pages:
        html.append(f'<div class="pg"><h1>REFILL VAN · FULL OF BEANS · {title}</h1><div class="art">{svg}</div><div class="n">{notes}</div></div>')
    open(f"{OUT}/REFILL-van-full-of-beans-layouts.html", "w").write("".join(html) + "</body>")
    print("beans: sides, rear, front, layouts; bean scale", round(K, 4), "tex px on photo", round(TEXW), round(TEXH))
