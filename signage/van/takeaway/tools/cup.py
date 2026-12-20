"""REFILL van wrap v2, "The Takeaway": the van IS a REFILL takeaway cup.

The white van stays white (that's the cup). The high roof becomes the espresso lid. A kraft sleeve with
REFILL wraps the middle, and its top edge is the van's own black rub strip. Then the cup jokes:
the drink tick-boxes with REFILL ticked in marker, the barista's scribble "for you", and the cup-bottom
"careful, contents hot". On the front, COFFEE COMING THROUGH is written backwards so it reads in the
mirror of the car in front. Very little vinyl: a lid, a band and a few decals.

Drawn in the photo's pixel space (source-van.jpg, 1206 x 832, ~2.93 mm/px) like v1 (../tools/van.py).
Writes build/: art-A/B.svg, flat-rear/front.svg, the 1:10 layouts html, board.html.
"""
import math, os, sys
import numpy as np
HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.abspath(f"{HERE}/../tools"))
import van
from van import W, H, ESP, ESP_TOP, PLASTER, TAUPE, CREMA, CREMA_HI, FONTS, LOGO_D, LOGO_W, contour_path

OUT = f"{HERE}/build"; os.makedirs(OUT, exist_ok=True)
MARKER = os.path.abspath(f"{HERE}/../source/PermanentMarker-Regular.ttf")
KRAFT, KRAFT_DK, INK = "#C49A6C", "#A97F55", "#24170f"
FONTCSS = (f"@font-face{{font-family:RefillSans;src:url('file://{FONTS}/Montserrat-600.ttf');font-weight:600}}"
           f"@font-face{{font-family:RefillSans;src:url('file://{FONTS}/Montserrat-500.ttf');font-weight:500}}"
           f"@font-face{{font-family:RefillBody;src:url('file://{FONTS}/Inter-400.ttf')}}"
           f"@font-face{{font-family:Marker;src:url('file://{MARKER}')}}")

def T(x, y, s, size, fill=ESP, anchor="middle", weight=600, ls=0, family="RefillSans", extra=""):
    return (f'<text x="{x:.1f}" y="{y:.1f}" text-anchor="{anchor}" font-family="{family}" font-weight="{weight}" '
            f'font-size="{size}" letter-spacing="{ls}" fill="{fill}" {extra}>{s}</text>')

def heart(x, y, s, col=INK, sw=2.2):
    return (f'<path transform="translate({x:.1f} {y:.1f}) scale({s})" d="M0 4 C-2 -1 -9 -1 -9 4 C-9 9 -2 12 0 15 C2 12 9 9 9 4 C9 -1 2 -1 0 4Z" '
            f'fill="none" stroke="{col}" stroke-width="{sw / s:.2f}" stroke-linejoin="round" stroke-linecap="round"/>')

def scribble_ring(cx, cy, rx, ry, col=INK, sw=2.4, rot=-4):
    """A marker loop that doesn't quite close, the way a barista circles the order."""
    pts = []
    for i in range(0, 61):
        a = -2.6 + i / 60 * (2 * math.pi + 0.55)
        k = 1 + 0.05 * math.sin(3 * a + 1)
        pts.append((cx + rx * k * math.cos(a), cy + ry * k * math.sin(a) + (i / 60) * 3))
    d = "M" + " L".join(f"{x:.1f} {y:.1f}" for x, y in pts)
    return f'<path d="{d}" transform="rotate({rot} {cx} {cy})" fill="none" stroke="{col}" stroke-width="{sw}" stroke-linecap="round" stroke-linejoin="round"/>'

def tick_x(cx, cy, s, col=INK, sw=2.6):
    return (f'<path d="M{cx - s:.1f} {cy - s * 1.1:.1f} Q{cx} {cy - s * .1:.1f} {cx + s * 1.15:.1f} {cy + s:.1f} '
            f'M{cx + s * .95:.1f} {cy - s * 1.2:.1f} Q{cx + s * .1:.1f} {cy:.1f} {cx - s * 1.05:.1f} {cy + s * 1.05:.1f}" '
            f'fill="none" stroke="{col}" stroke-width="{sw}" stroke-linecap="round"/>')

def corrugation(x0, x1, y0, y1, step=3.2, op=.07):
    return "".join(f'<line x1="{x:.1f}" y1="{y0}" x2="{x:.1f}" y2="{y1}" stroke="#000" stroke-opacity="{op}" stroke-width=".9"/>'
                   for x in np.arange(x0, x1, step))

def figure_g(transform, cut_y, fill_above=PLASTER, fill_below=KRAFT, ink=ESP):
    F = FIG
    return (f'<clipPath id="fa{transform.__hash__() & 0xffff}"><rect x="-9999" y="-9999" width="99999" height="{cut_y + 9999}"/></clipPath>'
            f'<g transform="{transform}"><path d="{F["sil"]}" fill="{fill_below}"/></g>'
            f'<g clip-path="url(#fa{transform.__hash__() & 0xffff})"><g transform="{transform}"><path d="{F["sil"]}" fill="{fill_above}"/></g></g>'
            f'<g transform="{transform}"><path d="{F["lines"]}" fill="{ink}" fill-rule="evenodd"/></g>')

def him_t(x_hand, y_seat, height, flip=False):
    F = FIG; sc = height / (F["bottom"] - F["top"])
    if flip: return f"translate({x_hand + F['hand_x'] * sc:.2f} {y_seat - F['ledge'] * sc:.2f}) scale({-sc:.5f} {sc:.5f})"
    return f"translate({x_hand - F['hand_x'] * sc:.2f} {y_seat - F['ledge'] * sc:.2f}) scale({sc:.5f})"

# ------------------------------------------------------------------ the two sides
LID_Y = 199                                   # the roof seam: everything above it is the lid
strip_top = lambda x: 438.5 + 0.018 * (min(max(x, 100), 392) - 100)  # the van's black rub strip (rear quarter) = the sleeve's top edge; level forward of it
SLEEVE_H = 108

def roof_curve(body):
    """The lid's top edge: a smooth fit to the roof line (the photo's roof edge is noisy against the white sky)."""
    xs = np.arange(136, 958, 2); ys = np.array([np.where(body[:, x])[0].min() for x in xs], float)
    c = np.polyfit(xs, ys, 6); fit = np.polyval(c, xs)
    keep = np.abs(ys - fit) < 4; c = np.polyfit(xs[keep], ys[keep], 6)
    return c

def lid_path(flip):
    xs = np.arange(LID_X0, LID_X1 + 0.1, 2.0)
    ys = np.minimum(np.polyval(ROOF, xs) + 1.2, LID_Y)
    pts = [(W - x if flip else x, y) for x, y in zip(xs, ys)]
    return "M" + " L".join(f"{x:.1f} {y:.2f}" for x, y in pts) + f" L{pts[-1][0]:.1f} {LID_Y} L{pts[0][0]:.1f} {LID_Y}Z"

def side_svg(side):
    flip = side == "B"
    mx = (lambda x: W - x) if flip else (lambda x: x)      # design in side-A x, mirror positions only
    xs = np.arange(0, W + 1, 4)
    top = [(mx(x), strip_top(x)) for x in xs]
    if flip: top = top[::-1]
    band_top = " L".join(f"{x:.1f} {y:.2f}" for x, y in top)
    band_mid = " L".join(f"{x:.1f} {y + 22:.2f}" for x, y in top[::-1])
    band_bot = " L".join(f"{x:.1f} {y + SLEEVE_H:.2f}" for x, y in top[::-1])
    sleeve = f"M{band_top} L{band_bot}Z"
    trim = f"M{band_top} L{band_mid}Z"
    lo = " L".join(f"{x:.1f} {y + SLEEVE_H:.2f}" for x, y in top)
    hem = f'<path d="M{lo}" fill="none" stroke="{ESP}" stroke-width="3"/>'

    # lid
    lp = lid_path(flip)
    lid = (f'<clipPath id="lidc{side}"><path d="{lp}"/></clipPath><g clip-path="url(#lidc{side})">'
           f'<rect x="0" y="0" width="{W}" height="{LID_Y}" fill="url(#lid)"/>'
           f'<rect x="0" y="{LID_Y - 13}" width="{W}" height="13" fill="{ESP_TOP}"/>'
           f'<line x1="0" y1="{LID_Y - 12.5}" x2="{W}" y2="{LID_Y - 12.5}" stroke="{CREMA_HI}" stroke-opacity=".35" stroke-width="1"/>'
           f'<line x1="0" y1="{LID_Y - 5}" x2="{W}" y2="{LID_Y - 5}" stroke="#000" stroke-opacity=".25" stroke-width="1"/></g>'
           + T(mx(520), 167, "FRESHLY BREWED  ·  NEVER EMPTY", 11.5, CREMA_HI, ls=8))

    # sleeve contents
    sx = 566                                   # REFILL centred on the sliding door
    word = T(mx(sx), strip_top(sx) + 88, "REFILL", 72, ESP, ls=13)
    web = (T(mx(940), strip_top(940) + 56, "ORDER AHEAD", 9, ESP, ls=4.2)
           + T(mx(940), strip_top(940) + 78, "therefillcafe.com", 17, ESP, ls=1.6))
    rear_txt = (T(mx(152), strip_top(152) + 58, "SPECIALTY", 10, ESP, ls=4)
                + T(mx(152), strip_top(152) + 74, "COFFEE", 10, ESP, ls=4)
                + T(mx(152), strip_top(152) + 92, "EL SHOROUK", 7.5, ESP, ls=3, weight=500))

    # the tick-boxes, on the sliding door between the glass and the sleeve
    bx0 = 418; BW = 232                               # block width: boxes + labels + the marker ring
    if flip: bx0 = W - bx0 - BW                       # same block, read left to right, on the other sliding door
    rows = (392, 421); cols = (bx0, bx0 + 118)
    items = [("ESPRESSO", 0, 0), ("CORTADO", 1, 0), ("FLAT WHITE", 0, 1), ("REFILL", 1, 1)]
    boxes = []
    for lab, c, r in items:
        x = cols[c]; y = rows[r]
        boxes.append(f'<rect x="{x:.1f}" y="{y - 11}" width="12" height="12" fill="none" stroke="{ESP}" stroke-width="1.5"/>')
        boxes.append(T(x + 18, y, lab, 10, ESP, anchor="start", ls=2.2))
    rx, ry = cols[1], rows[1]
    boxes.append(tick_x(rx + 6, ry - 5, 7.5))
    boxes.append(scribble_ring(rx + 18 + 26, ry - 4, 40, 13))

    # the barista's scribble on the front door
    nx = mx(985)
    note = (f'<g transform="rotate(-6 {nx:.1f} 410)">' + T(nx - 8, 420, "for you", 30, INK, family="Marker", weight=400)
            + heart(nx + 62, 398, 1.25) + '</g>')

    # cup-bottom warning under the sliding door
    warn = T(mx(598), 592, "CAREFUL  ·  CONTENTS HOT", 9.5, ESP, ls=3.4)

    # him, sitting on the sleeve's edge over the rear wheel, coffee in hand, facing the front
    ht = him_t(mx(300), strip_top(300), 128, flip)
    man = figure_g(ht, strip_top(300) + 1)

    defs = f"""<defs><style>{FONTCSS}</style>
<clipPath id="body{side}"><path d="{BODY_PATH[side]}" clip-rule="evenodd"/></clipPath>
<clipPath id="slv{side}"><path d="{sleeve}"/></clipPath>
<linearGradient id="lid" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="{ESP_TOP}"/><stop offset=".5" stop-color="{ESP}"/><stop offset="1" stop-color="#2b1c12"/></linearGradient>
</defs>"""
    body = f"""<g clip-path="url(#body{side})">
<rect width="{W}" height="{H}" fill="{PLASTER}"/>
<path d="{sleeve}" fill="{KRAFT}"/>
<g clip-path="url(#slv{side})">{corrugation(0, W, 400, 600)}</g>
<path d="{trim}" fill="{ESP}"/>{hem}
{word}{web}{rear_txt}{''.join(boxes)}{note}{warn}
</g>
{lid}
<clipPath id="rub{side}"><rect x="{min(mx(56), mx(394)):.1f}" y="0" width="338" height="{H}"/></clipPath>
<path d="{trim}" fill="{ESP}" clip-path="url(#rub{side})"/>
{man}"""
    return f'<svg xmlns="http://www.w3.org/2000/svg" width="{W}" height="{H}" viewBox="0 0 {W} {H}">{defs}{body}</svg>'

# ------------------------------------------------------------------ rear door and front (mm, drawn flat)
sys.path.insert(0, os.path.abspath(f"{HERE}/../tools"))
from flat import qr, RW, RH, FW, FH

def rear_svg(guides=False):
    outline = f"M60 {RH} L40 300 Q40 40 300 30 L{RW - 300} 30 Q{RW - 40} 40 {RW - 40} 300 L{RW - 60} {RH}Z"
    window = f"M200 175 Q200 135 250 135 L{RW - 250} 135 Q{RW - 200} 135 {RW - 200} 175 L{RW - 188} 560 Q{RW - 188} 592 {RW - 225} 592 L225 592 Q188 592 188 560Z"
    lamps = f"M55 860 h105 v420 h-105z M{RW - 160} 860 h105 v420 h-105z"
    plate = f"M{RW / 2 - 260} 1250 h520 v120 h-520z"
    S0, S1 = 880, 1190
    ht = him_t(RW - 175, S0, 380, flip=True)   # on the sleeve's right end, facing in
    body = f"""<clipPath id="rb"><path d="{outline} {window} {lamps} {plate}" clip-rule="evenodd"/></clipPath>
<clipPath id="rs"><rect x="0" y="{S0}" width="{RW}" height="{S1 - S0}"/></clipPath>
<g clip-path="url(#rb)"><rect x="-10" y="-10" width="{RW + 20}" height="{RH + 20}" fill="{PLASTER}"/>
<rect x="0" y="0" width="{RW}" height="118" fill="url(#lid)"/><rect x="0" y="92" width="{RW}" height="26" fill="{ESP_TOP}"/>
<line x1="0" y1="93" x2="{RW}" y2="93" stroke="{CREMA_HI}" stroke-opacity=".35" stroke-width="2"/>
{T(RW / 2, 74, "FRESHLY BREWED  ·  NEVER EMPTY", 24, CREMA_HI, ls=10)}
<g transform="rotate(-4 {RW / 2 - 90} 740)">{T(RW / 2 - 90, 765, "too close? you'll spill it.", 60, INK, family="Marker", weight=400)}</g>
{T(RW / 2 - 90, 838, "CAREFUL  ·  CONTENTS HOT", 26, ESP, ls=9)}
<rect x="0" y="{S0}" width="{RW}" height="{S1 - S0}" fill="{KRAFT}"/>
<g clip-path="url(#rs)">{corrugation(0, RW, S0, S1, 9, .07)}</g>
<rect x="0" y="{S0}" width="{RW}" height="34" fill="{ESP}"/><line x1="0" y1="{S1}" x2="{RW}" y2="{S1}" stroke="{ESP}" stroke-width="7"/>
{T(735, 1092, "REFILL", 116, ESP, ls=18)}
{T(735, 1152, "therefillcafe.com", 30, ESP, ls=3)}
<g transform="translate(185 928)"><rect width="226" height="226" rx="16" fill="{PLASTER}"/>{qr('https://therefillcafe.com', 18, 18, 190, ESP)}</g>
{T(298, 1225, "SCAN TO ORDER", 22, ESP, ls=6)}
{figure_g(ht, S0 + 1)}
</g>"""
    shell = (f'<path d="{outline}" fill="none" stroke="#c9c2b4" stroke-width="3"/>'
             f'<path d="{window}" fill="#2b2b2e"/><path d="{lamps}" fill="#8e1d17"/><path d="{plate}" fill="#fff" stroke="#999" stroke-width="2"/>'
             f'<rect x="20" y="{RH}" width="{RW - 40}" height="140" rx="20" fill="#2a2a2a"/>')
    g = f'<g fill="none" stroke="#ff00ff" stroke-width="3"><path d="{outline}"/><path d="{window} {lamps} {plate}"/></g>' if guides else ""
    return body, shell, g

def front_svg(guides=False):
    outline = f"M30 40 Q30 0 120 0 L{FW - 120} 0 Q{FW - 30} 0 {FW - 30} 40 L{FW - 10} {FH} L10 {FH}Z"
    lights = f"M50 130 h230 v170 h-230z M{FW - 280} 130 h230 v170 h-230z"
    grille = f"M{FW / 2 - 260} 330 h520 v90 h-520z"
    S0 = 432
    body = f"""<clipPath id="fb"><path d="{outline} {lights} {grille}" clip-rule="evenodd"/></clipPath>
<clipPath id="fs"><rect x="0" y="{S0}" width="{FW}" height="{FH - S0}"/></clipPath>
<g clip-path="url(#fb)"><rect x="-10" y="-10" width="{FW + 20}" height="{FH + 20}" fill="{PLASTER}"/>
<g transform="translate({FW} 0) scale(-1 1)">{T(FW / 2, 92, "COFFEE COMING THROUGH", 46, ESP, ls=12)}</g>
{T(FW / 2, 140, "(IT READS RIGHT IN YOUR MIRROR)", 15, TAUPE, ls=6)}
<g transform="translate({FW / 2 - 70} 175) scale({140 / LOGO_W:.5f})" fill="{ESP}"><path d="{LOGO_D}" fill-rule="evenodd"/></g>
<rect x="0" y="{S0}" width="{FW}" height="{FH - S0}" fill="{KRAFT}"/><g clip-path="url(#fs)">{corrugation(0, FW, S0, FH, 9, .07)}</g>
<rect x="0" y="{S0}" width="{FW}" height="24" fill="{ESP}"/>
{T(FW / 2, 528, "REFILL", 72, ESP, ls=16)}
</g>"""
    shell = (f'<path d="{outline}" fill="none" stroke="#c9c2b4" stroke-width="3"/><path d="{lights}" fill="#d8d8d8" stroke="#888" stroke-width="3"/>'
             f'<path d="{grille}" fill="#2a2a2a"/>')
    g = f'<g fill="none" stroke="#ff00ff" stroke-width="3"><path d="{outline}"/><path d="{lights} {grille}"/></g>' if guides else ""
    return body, shell, g

def flat_defs():
    return (f'<defs><style>{FONTCSS}</style><linearGradient id="lid" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="{ESP_TOP}"/>'
            f'<stop offset=".5" stop-color="{ESP}"/><stop offset="1" stop-color="#2b1c12"/></linearGradient></defs>')

def standalone(name, w, h, inner, pad=60):
    svg = (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{-pad} {-pad} {w + 2 * pad} {h + 2 * pad}" width="{(w + 2 * pad) / 2}" height="{(h + 2 * pad) / 2}">'
           f'{flat_defs()}<rect x="{-pad}" y="{-pad}" width="{w + 2 * pad}" height="{h + 2 * pad}" fill="#fff"/>{inner}</svg>')
    open(f"{OUT}/{name}.svg", "w").write(svg)

if __name__ == "__main__":
    body, win = van.masks()
    FIG = van.figure()
    BODY_PATH = {"A": contour_path(body), "B": contour_path(body[:, ::-1])}
    ROOF = roof_curve(body)
    xs_ = np.arange(100, 1000, .5); yy_ = np.polyval(ROOF, xs_)
    inside = xs_[(yy_ < LID_Y) & (xs_ > 120) & (xs_ < 980)]; LID_X0, LID_X1 = inside.min(), inside.max()
    for s in "AB":
        open(f"{OUT}/art-{s}.svg", "w").write(side_svg(s))
    b, s, _ = rear_svg(); standalone("flat-rear", RW, RH + 160, s + b)
    b, s, _ = front_svg(); standalone("flat-front", FW, FH, s + b)

    # 1:10 layouts on A3
    mm = van.MM_PER_PX; pages = []
    for side in "AB":
        art = open(f"{OUT}/art-{side}.svg").read(); inner = art[art.index(">") + 1: art.rindex("</svg>")]
        bm, wm = (body, win) if side == "A" else (body[:, ::-1], win[:, ::-1])
        guide = (f'<path d="{contour_path(bm, 1.5)}" fill="none" stroke="#ff00ff" stroke-width=".8"/>'
                 f'<path d="{contour_path(wm, 1.5)}" fill="none" stroke="#00a0ff" stroke-width=".8" stroke-dasharray="4 3"/>')
        wmm, hmm = W * mm / 10, H * mm / 10
        pages.append((f"SIDE {side} · {'as in the photo, rear on the left' if side == 'A' else 'the other side, rear on the right'}",
                      f'<svg xmlns="http://www.w3.org/2000/svg" width="{wmm:.1f}mm" height="{hmm:.1f}mm" viewBox="0 0 {W} {H}">{inner}{guide}</svg>'))
    for name, fn, w, h in (("REAR DOOR", rear_svg, RW, RH + 160), ("FRONT", front_svg, FW, FH)):
        b, s, g = fn(True)
        pages.append((name, f'<svg xmlns="http://www.w3.org/2000/svg" width="{w / 10:.1f}mm" height="{h / 10:.1f}mm" viewBox="0 0 {w} {h}">{flat_defs()}{b}{g}</svg>'))
    notes = ("Scale 1:10 (1 mm here = 1 cm on the van). Magenta = panel edges taken from the photo, blue dashed = glass (leave clear). "
             "Design layout only: the wrap shop measures the real van, fits each panel and adds 50 mm bleed. The van's own white paint is the cup: "
             "only the lid (roof cap), the kraft sleeve band and the small decals are printed. "
             f"Colours: Espresso {ESP} · Plaster {PLASTER} · Kraft {KRAFT} · Ink {INK}. Fonts: Montserrat SemiBold, Permanent Marker.")
    html = [f"<!doctype html><meta charset=utf-8><style>{FONTCSS}@page{{size:420mm 297mm;margin:0}}body{{margin:0;font-family:RefillBody;color:{ESP}}}"
            ".pg{width:420mm;height:297mm;position:relative;break-after:page;overflow:hidden}.pg:last-child{break-after:auto}"
            "h1{font:600 6mm RefillSans;letter-spacing:.6mm;margin:0;position:absolute;left:14mm;top:10mm}"
            ".n{position:absolute;left:14mm;bottom:9mm;font-size:3mm;line-height:1.5;max-width:390mm}.art{position:absolute;left:14mm;top:24mm}</style><body>"]
    for i, (title, svg) in enumerate(pages):   # ids differ per page already (bodyA/bodyB, slvA/slvB); flat pages use rb/fb
        html.append(f'<div class="pg"><h1>REFILL VAN · THE TAKEAWAY · {title}</h1><div class="art">{svg}</div><div class="n">{notes}</div></div>')
    open(f"{OUT}/REFILL-van-takeaway-layouts.html", "w").write("".join(html) + "</body>")
    print("takeaway: sides, rear, front, layouts")
