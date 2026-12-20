"""REFILL van wrap v5, "The Chalkboard": the van is the café's blackboard. All illustration, no photos.

The whole van goes espresso, like the menu board behind the bar. Our man is drawn huge in plaster lines, like
chalk, filling the back of the van: head and cup on the rear window (one-way vision film), shoulders over
the trim. The sliding door is the menu board (coffee, not coffee, food), hand-lettered, ending "and a refill, always." The logo is on the
front doors. Brand colours, the logo, Montserrat and Sacramento only.

Drawn in the photo's pixel space like v1 (../tools/van.py). Writes build/: art-A/B.svg, flat-rear/front.svg,
the 1:10 layouts html.
"""
import math, os, sys
import cv2, numpy as np
HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.abspath(f"{HERE}/../tools")); sys.path.insert(0, os.path.abspath(f"{HERE}/../refilled/tools"))
import van
from van import W, H, ESP, ESP_TOP, ESP_DEEP, PLASTER, TAUPE, CREMA, CREMA_HI, LOGO_D, LOGO_W, contour_path
from flat import qr, RW, RH, FW, FH
from refilled import FONTCSS, FIG, CUP, T, place, kettle, stream, splash, cargo_windows

VARIANT = sys.argv[1] if len(sys.argv) > 1 else "menu"          # "menu" = the full menu on the sliding door, "nomenu" = none
OUT = f"{HERE}/build" + ("" if VARIANT == "menu" else "-nomenu"); os.makedirs(OUT, exist_ok=True)
LAYOUTS = "REFILL-van-chalk-layouts" + ("" if VARIANT == "menu" else "-nomenu")
CHALK = PLASTER
BOARD_HI = "#3f2a1c"            # the board a shade lighter, inside him

def chalk_man(t):
    F = FIG
    return f'<g transform="{t}"><path d="{F["sil"]}" fill="{BOARD_HI}"/><path d="{F["lines"]}" fill="{CHALK}" fill-rule="evenodd"/></g>'

def logo(cx, y, w, col=CHALK):
    return f'<g transform="translate({cx - w / 2:.1f} {y:.1f}) scale({w / LOGO_W:.5f})" fill="{col}"><path d="{LOGO_D}" fill-rule="evenodd"/></g>'

def bean(cx, cy, s, rot, col=CHALK, sw=1.4, op=.8):
    return (f'<g transform="translate({cx:.1f} {cy:.1f}) rotate({rot}) scale({s})" fill="none" stroke="{col}" stroke-opacity="{op}" stroke-width="{sw / s:.2f}" stroke-linecap="round">'
            f'<ellipse rx="9" ry="12.5"/><path d="M0 -11 C-4.5 -4 4.5 4 0 11"/></g>')

def steam(x, y, s, flip=False, col=CHALK, sw=1.6):
    fx = -1 if flip else 1; out = []
    for dx, h in ((0, 1.0), (9, .8)):
        d = f"M0 0 C-6 -8 6 -14 0 -22 C-6 -30 6 -36 0 -44"
        out.append(f'<path transform="translate({x + fx * dx * s:.1f} {y:.1f}) scale({s:.3f} {s * h:.3f})" d="{d}" fill="none" stroke="{col}" '
                   f'stroke-width="{sw / s:.2f}" stroke-linecap="round" stroke-opacity=".85"/>')
    return "".join(out)

def underline(x0, x1, y, col=CHALK, sw=1.6, wob=1.6, seed=0):
    xs = np.linspace(x0, x1, 18); r = np.random.default_rng(seed)
    pts = " L".join(f"{x:.1f} {y + wob * math.sin(i * 1.3 + seed) + r.uniform(-.4, .4):.1f}" for i, x in enumerate(xs))
    return f'<path d="M{pts}" fill="none" stroke="{col}" stroke-width="{sw}" stroke-linecap="round"/>'

def arrow(x0, y0, x1, y1, col=CHALK, sw=1.8, bend=-14):
    mx_, my_ = (x0 + x1) / 2, (y0 + y1) / 2 + bend
    a = math.atan2(y1 - my_, x1 - mx_); L = 9
    h1 = (x1 - L * math.cos(a - .5), y1 - L * math.sin(a - .5)); h2 = (x1 - L * math.cos(a + .5), y1 - L * math.sin(a + .5))
    return (f'<path d="M{x0:.1f} {y0:.1f} Q{mx_:.1f} {my_:.1f} {x1:.1f} {y1:.1f} M{h1[0]:.1f} {h1[1]:.1f} L{x1:.1f} {y1:.1f} L{h2[0]:.1f} {h2[1]:.1f}" '
            f'fill="none" stroke="{col}" stroke-width="{sw}" stroke-linecap="round" stroke-linejoin="round"/>')

# ------------------------------------------------------------------ the full menu (menu/out/menu.json; flavours on a smaller line under the drink)
# (text, kind): "i" = item, "s" = its options, smaller and softer
COFFEE_A = [("Espresso", "i"), ("Cortado", "i"), ("Flat White", "i"), ("Cappuccino", "i"), ("Caffè Latte", "i"), ("Caffè Americano", "i"),
            ("Turkish Coffee", "i"), ("V60 Pour-Over", "i")]
COFFEE_B = [("Spanish Latte", "i"), ("Sweet Cream Latte", "i"), ("Salted Vanilla Cream Latte", "i"), ("Salted Caramel Latte", "i"),
            ("Caffè Mocha", "i"), ("White Chocolate Mocha", "i"), ("French Press", "i"), ("AeroPress", "i")]
NOT_COFFEE = [("Hot Chocolate", "i"), ("Black Tea · Green Tea", "i"), ("Honey Matcha Latte", "i"),
              ("Matcha Frappé", "i"), ("spanish · blueberry · strawberry", "s"),
              ("Mojito", "i"), ("blueberry · peach · mint", "s"), ("passion fruit", "s"),
              ("Fresh Juice", "i"), ("mango · strawberry · orange", "s"), ("lemon · lemon mint", "s"),
              ("Frappé", "i"), ("caramel · spanish · white mocha", "s"), ("salted caramel", "s"),
              ("Red Bull · Mineral Water", "i")]
FOOD = [("Croissant", "i"), ("cheese · berry · almond · chocolate", "s"), ("French Toast · Mini Pancakes", "i"), ("Cookies · Brownies", "i"),
        ("San Sebastián Cheesecake", "i"), ("Classic Cheesecake", "i"), ("Cloud Cake", "i"), ("Chocolate Fudge Cake", "i"),
        ("Coffee Mousse · Berry Mousse", "i"),
        ("Omelette", "i"), ("classic · triple cheese", "s"), ("turkey cheese · bacon cheese", "s"), ("avocado mushroom", "s"),
        ("Chicken Caesar Salad", "i"), ("Tuna Salad", "i"), ("Chicken Quesadilla", "i"), ("Cajun Chicken Sandwich", "i"),
        ("Crispy Chicken Roll", "i"), ("Roast Beef Sandwich", "i")]

# ------------------------------------------------------------------ the two sides (photo px)
def side_svg(side):
    flip = side == "B"
    mx = (lambda x: W - x) if flip else (lambda x: x)
    anc = lambda a: a if not flip else {"start": "end", "end": "start"}.get(a, a)

    # him, huge: head and cup on the rear-quarter window, shoulders over the trim, cropped by the van
    sc = 1.12
    F = FIG
    tx, ty = 66 - 100 * sc, 226 - F["top"] * sc
    if flip:
        t = f"translate({W - tx:.2f} {ty:.2f}) scale({-sc} {sc})"
    else:
        t = f"translate({tx:.2f} {ty:.2f}) scale({sc})"
    cupx, cupy = (tx + CUP[0] * sc, ty + CUP[1] * sc)
    cupx = mx(cupx)

    roof = (T(mx(560), 190, "REFILL", 50, CHALK, ls=16)
            + T(mx(250), 185, "SPECIALTY COFFEE", 8.5, CHALK, ls=3.4, extra='fill-opacity=".8"')
            + T(mx(842), 185, "ALWAYS REFILLED", 8.5, CHALK, ls=3.4, extra='fill-opacity=".8"'))

    # the menu board on the sliding door: coffee on the window (one-way film), not coffee and food on the panel below.
    # Columns read left to right on both sides and keep clear of his arm and the door handle (A: x 668-700, B: x 506-538; y 400-465).
    if not flip: wa, wb, p1, p2 = 424, 562, 452, 556
    else:        wa, wb, p1, p2 = 510, 648, 551, 652
    def head(x, y, title, w=60):
        return T(x - 1, y, title, 20, CHALK, anchor="start", family="RefillScript", weight=400) + underline(x, x + w, y + 3.5, sw=1.0, wob=.9, seed=int(x))
    def lines(x, y, rows, size, lh):
        out = ""
        for i, (txt, kind) in enumerate(rows):
            if kind == "i": out += T(x, y + i * lh, txt, size, CHALK, anchor="start", weight=500, ls=.35)
            else:           out += T(x + 3, y + i * lh - .5, txt, size * .87, CHALK, anchor="start", weight=500, ls=.3, extra='fill-opacity=".7"')
        return out
    if VARIANT == "menu":
        menu = (head(wa, 244, "coffee") + lines(wa, 260, COFFEE_A, 7.2, 10.6) + lines(wb, 260, COFFEE_B, 7.2, 10.6)
                + head(p1, 398, "not coffee", 70) + lines(p1, 412, NOT_COFFEE, 6.0, 8.6)
                + head(p2, 398, "food", 44) + lines(p2, 412, FOOD, 6.0, 8.6))
        menu += T(p1 + 50, 570, "and a refill, always.", 16, CHALK, family="RefillScript", weight=400)
    else:
        mid = mx(574)                      # below the handle, clear of his arm
        menu = (T(mid, 522, "never empty.", 58, CHALK, family="RefillScript", weight=400) + underline(mid - 105, mid + 105, 535, sw=2, wob=2, seed=5)
                + T(mid, 560, "SPECIALTY COFFEE  ·  ALWAYS REFILLED", 8, CHALK, ls=2.6, extra='fill-opacity=".8"')
                + bean(mx(690), 590, .8, 24) + bean(mx(472), 594, .6, -30))

    # front door: the logo and the address (handle at x 790-838, y 403-420)
    fd = logo(mx(950), 390, 150) + T(mx(950), 522, "therefillcafe.com", 16.5, CHALK, ls=1.6)
    note = ""

    # under his shoulder, on the rear quarter, next to the arch
    rq = steam(cupx + (14 if not flip else -14), cupy - 14, .9, flip)

    defs = f"""<defs><style>{FONTCSS}</style>
<clipPath id="body{side}"><path d="{BODY_PATH[side]}" clip-rule="evenodd"/></clipPath>
<clipPath id="film{side}"><path d="{FILM_PATH[side]}" clip-rule="evenodd"/></clipPath>
<linearGradient id="board{side}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="{ESP_TOP}"/><stop offset=".35" stop-color="{ESP}"/><stop offset="1" stop-color="{ESP_DEEP}"/></linearGradient></defs>"""
    body = f"""<g clip-path="url(#film{side})"><rect width="{W}" height="{H}" fill="url(#board{side})"/>
{chalk_man(t)}{rq}{menu}</g>
<g clip-path="url(#body{side})">{roof}{fd}{note}</g>"""
    return f'<svg xmlns="http://www.w3.org/2000/svg" width="{W}" height="{H}" viewBox="0 0 {W} {H}">{defs}{body}</svg>'

# ------------------------------------------------------------------ rear door and front (mm, drawn flat)
def rear_svg(guides=False):
    outline = f"M60 {RH} L40 300 Q40 40 300 30 L{RW - 300} 30 Q{RW - 40} 40 {RW - 40} 300 L{RW - 60} {RH}Z"
    window = f"M200 175 Q200 135 250 135 L{RW - 250} 135 Q{RW - 200} 135 {RW - 200} 175 L{RW - 188} 560 Q{RW - 188} 592 {RW - 225} 592 L225 592 Q188 592 188 560Z"
    lamps = f"M55 860 h105 v420 h-105z M{RW - 160} 860 h105 v420 h-105z"
    plate = f"M{RW / 2 - 260} 1250 h520 v120 h-520z"
    BY = 1040
    t, sc, P = place(230, BY, 540)
    cup = P(*CUP)
    qx, qy, qs = 960, 742, 250
    body = f"""<clipPath id="rb"><path d="{outline} {window} {lamps} {plate}" clip-rule="evenodd"/></clipPath>
<g clip-path="url(#rb)"><rect x="-10" y="-10" width="{RW + 20}" height="{RH + 20}" fill="url(#boardR)"/>
{T(RW / 2, 96, "REFILL", 70, CHALK, ls=24)}
{T(1085, 700, "need a refill?", 80, CHALK, family="RefillScript", weight=400)}
<g transform="translate({qx} {qy})"><rect width="{qs}" height="{qs}" rx="18" fill="{PLASTER}"/>{qr('https://therefillcafe.com', 22, 22, qs - 44, ESP)}</g>
{underline(150, RW - 150, BY + 6, sw=6, wob=3, seed=3)}
{chalk_man(t)}{steam(cup[0] + 30, cup[1] - 30, 2.4, sw=4)}
{arrow(560, 820, 900, 860, sw=5, bend=-40)}
{T(RW / 2 + 140, 1120, "SCAN  ·  ORDER AHEAD", 26, CHALK, ls=8)}
{T(RW / 2 + 140, 1170, "therefillcafe.com", 40, CHALK, ls=3)}
{T(RW / 2 + 140, 1212, "SPECIALTY COFFEE", 19, CHALK, ls=6, extra='fill-opacity=".75"')}
{bean(720, 1446, 2.2, 25, sw=3.4)}{bean(1110, 1440, 2.2, -30, sw=3.4)}{bean(330, 1440, 2.0, 60, sw=3.4)}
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
    body = f"""<clipPath id="fb"><path d="{outline} {lights} {grille}" clip-rule="evenodd"/></clipPath>
<g clip-path="url(#fb)"><rect x="-10" y="-10" width="{FW + 20}" height="{FH + 20}" fill="url(#boardR)"/>
{T(FW / 2, 86, "ALWAYS REFILLED.", 50, CHALK, ls=10)}
{logo(FW / 2, 128, 270)}
{T(FW / 2, 500, "therefillcafe.com", 34, CHALK, ls=3)}
{underline(FW / 2 - 200, FW / 2 + 200, 518, sw=4, wob=2.5, seed=4)}
{bean(150, 420, 2.4, 20, sw=3.4)}{bean(FW - 150, 440, 2.2, -35, sw=3.4)}
</g>"""
    shell = (f'<path d="{outline}" fill="none" stroke="#c9c2b4" stroke-width="3"/><path d="{lights}" fill="#d8d8d8" stroke="#888" stroke-width="3"/>'
             f'<path d="{grille}" fill="#2a2a2a"/>')
    g = f'<g fill="none" stroke="#ff00ff" stroke-width="3"><path d="{outline}"/><path d="{lights} {grille}"/></g>' if guides else ""
    return body, shell, g

def flat_defs():
    return (f'<defs><style>{FONTCSS}</style><linearGradient id="boardR" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="{ESP_TOP}"/>'
            f'<stop offset=".35" stop-color="{ESP}"/><stop offset="1" stop-color="{ESP_DEEP}"/></linearGradient></defs>')

def standalone(name, w, h, inner, pad=60):
    svg = (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{-pad} {-pad} {w + 2 * pad} {h + 2 * pad}" width="{(w + 2 * pad) / 2}" height="{(h + 2 * pad) / 2}">'
           f'{flat_defs()}<rect x="{-pad}" y="{-pad}" width="{w + 2 * pad}" height="{h + 2 * pad}" fill="#fff"/>{inner}</svg>')
    open(f"{OUT}/{name}.svg", "w").write(svg)

if __name__ == "__main__":
    body, win = van.masks()
    cw = cargo_windows(win)
    strip = np.zeros_like(body); cv2.rectangle(strip.view(np.uint8), (52, 436), (394, 462), 1, -1); strip = strip.astype(bool)
    film = body | cw | strip                     # the painted body + one-way film on the cargo glass
    film = cv2.morphologyEx(film.astype(np.uint8), cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (13, 13))) > 0
    # smooth the outline: the roof edge in the photo is noisy against the white sky (fit it, like v2), the rest gets a light blur
    xs = np.arange(136, 958, 2); ys = np.array([np.where(film[:, x])[0].min() for x in xs], float)
    c = np.polyfit(xs, ys, 6); keep = np.abs(ys - np.polyval(c, xs)) < 4; c = np.polyfit(xs[keep], ys[keep], 6)
    yy = np.arange(H)[:, None]
    for x in range(120, 975):
        top = np.polyval(c, x) + 1.0
        if top < 199: film[:int(top), x] = False; film[int(np.ceil(top)):199, x] = True
    film = cv2.GaussianBlur(film.astype(np.float32), (7, 7), 0) > .5
    film &= ~cv2.dilate((win & ~cw).astype(np.uint8), np.ones((3, 3), np.uint8)).astype(bool)
    np.save(f"{OUT}/cargo-win-A.npy", cw)
    BODY_PATH = {"A": contour_path(body), "B": contour_path(body[:, ::-1])}
    FILM_PATH = {"A": contour_path(film), "B": contour_path(film[:, ::-1])}
    for s in "AB":
        open(f"{OUT}/art-{s}.svg", "w").write(side_svg(s))
    b, s, _ = rear_svg(); standalone("flat-rear", RW, RH + 160, s + b)
    b, s, _ = front_svg(); standalone("flat-front", FW, FH, s + b)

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
    notes = ("Scale 1:10 (1 mm here = 1 cm on the van). Magenta = panel edges taken from the photo, blue dashed = glass. "
             "Full wrap in espresso. Both cargo windows (rear quarter and sliding door) get one-way vision film printed with the board and his drawing; "
             "the driver's glass and the rear window stay clear. Design layout only: the wrap shop measures the real van, fits each panel and adds 50 mm bleed. "
             f"All artwork is vector illustration (no photos). Colours: Espresso {ESP} · Plaster {PLASTER} (the chalk). Fonts: Montserrat, Sacramento.")
    html = [f"<!doctype html><meta charset=utf-8><style>{FONTCSS}@page{{size:420mm 297mm;margin:0}}body{{margin:0;font-family:RefillBody;color:{ESP}}}"
            ".pg{width:420mm;height:297mm;position:relative;break-after:page;overflow:hidden}.pg:last-child{break-after:auto}"
            "h1{font:600 6mm RefillSans;letter-spacing:.6mm;margin:0;position:absolute;left:14mm;top:10mm}"
            ".n{position:absolute;left:14mm;bottom:9mm;font-size:3mm;line-height:1.5;max-width:390mm}.art{position:absolute;left:14mm;top:24mm}</style><body>"]
    for title, svg in pages:
        html.append(f'<div class="pg"><h1>REFILL VAN · THE CHALKBOARD{" (NO MENU)" if VARIANT != "menu" else ""} · {title}</h1><div class="art">{svg}</div><div class="n">{notes}</div></div>')
    open(f"{OUT}/{LAYOUTS}.html", "w").write("".join(html) + "</body>")
    print("chalk: sides, rear, front, layouts")
