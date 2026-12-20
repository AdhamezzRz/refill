"""REFILL van wrap v4, "Always Refilled": all illustration, no photos.

Our man (the REFILL line drawing from the table signs) sits big on the van's own black trim line, which
carries on along the sliding door as an espresso bench. He's sipping. Up on the roof a line-art gooseneck
kettle tips over and pours a long stream of coffee into his cup, so it's never empty. REFILL rides on the roof.
Only brand colours (espresso, plaster, taupe, crema), the logo and Montserrat / Sacramento.

The van stays white. The man and the stream cross the sliding-door window on one-way vision film (you
still see out); the driver's glass stays clear.
Drawn in the photo's pixel space like v1 (../tools/van.py). Writes build/: art-A/B.svg, flat-rear/front.svg,
the 1:10 layouts html.
"""
import math, os, sys
import cv2, numpy as np
HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.abspath(f"{HERE}/../tools"))
import van
from van import W, H, ESP, ESP_TOP, PLASTER, TAUPE, CREMA, CREMA_HI, FONTS, SCRIPT, LOGO_D, LOGO_W, contour_path
from flat import qr, RW, RH, FW, FH

OUT = f"{HERE}/build"; os.makedirs(OUT, exist_ok=True)
FONTCSS = (f"@font-face{{font-family:RefillSans;src:url('file://{FONTS}/Montserrat-600.ttf');font-weight:600}}"
           f"@font-face{{font-family:RefillSans;src:url('file://{FONTS}/Montserrat-500.ttf');font-weight:500}}"
           f"@font-face{{font-family:RefillBody;src:url('file://{FONTS}/Inter-400.ttf')}}"
           f"@font-face{{font-family:RefillScript;src:url('file://{SCRIPT}')}}")
FIG = van.figure()
CUP = (330.0, 142.0)          # the open top of his cup, in the figure drawing's own pixels

def T(x, y, s, size, fill=ESP, anchor="middle", weight=600, ls=0, family="RefillSans", extra=""):
    return (f'<text x="{x:.1f}" y="{y:.1f}" text-anchor="{anchor}" font-family="{family}" font-weight="{weight}" '
            f'font-size="{size}" letter-spacing="{ls}" fill="{fill}" {extra}>{s}</text>')

def place(x_hand, y_seat, height, flip=False):
    """Where his hand meets the seat -> (transform, scale, map from drawing px to page)."""
    F = FIG; sc = height / (F["bottom"] - F["top"])
    if flip:
        tx, ty = x_hand + F["hand_x"] * sc, y_seat - F["ledge"] * sc
        return f"translate({tx:.2f} {ty:.2f}) scale({-sc:.5f} {sc:.5f})", sc, (lambda x, y: (tx - x * sc, ty + y * sc))
    tx, ty = x_hand - F["hand_x"] * sc, y_seat - F["ledge"] * sc
    return f"translate({tx:.2f} {ty:.2f}) scale({sc:.5f})", sc, (lambda x, y: (tx + x * sc, ty + y * sc))

def man(t, shadow=0.0):
    F = FIG
    sh = (f'<g transform="translate({shadow:.2f} {shadow * .6:.2f})"><g transform="{t}"><path d="{F["sil"]}" fill="{TAUPE}" fill-opacity=".38"/></g></g>'
          if shadow else "")
    return sh + f'<g transform="{t}"><path d="{F["sil"]}" fill="{PLASTER}"/><path d="{F["lines"]}" fill="{ESP}" fill-rule="evenodd"/></g>'

# ------------------------------------------------------------------ the kettle (local units, spout tip at SPOUT)
SPOUT = (-97.0, -47.0)
def kettle(x, y, s, rot, flip=False, sw=2.8):
    """A gooseneck pour-over kettle in the same line-art hand as the man. (x, y) = body centre."""
    fx = -1 if flip else 1
    body = "M-38 38 L38 38 Q47 2 31 -23 Q0 -35 -31 -23 Q-47 2 -38 38Z"
    lid = "M-24 -25 Q0 -41 24 -25"
    handle = "M30 -19 Q70 -18 63 12 Q58 33 35 31"
    spout = "M-36 27 Q-66 26 -70 -6 Q-73 -37 -97 -47"
    g = (f'<g transform="translate({x:.2f} {y:.2f}) scale({fx * s:.4f} {s:.4f}) rotate({rot})" stroke-linecap="round" stroke-linejoin="round">'
         f'<path d="{spout}" fill="none" stroke="{ESP}" stroke-width="{8.5}"/>'
         f'<path d="{spout}" fill="none" stroke="{PLASTER}" stroke-width="{8.5 - 2 * sw:.2f}"/>'
         f'<path d="{handle}" fill="none" stroke="{ESP}" stroke-width="{sw + 3.2:.2f}"/>'
         f'<path d="{body}" fill="{PLASTER}" stroke="{ESP}" stroke-width="{sw}"/>'
         f'<path d="M-35 22 L35 22" stroke="{ESP}" stroke-width="{sw * .8:.2f}"/>'
         f'<path d="M-32 12 Q-30 -10 -18 -19" fill="none" stroke="{TAUPE}" stroke-width="{sw * .8:.2f}"/>'   # a highlight
         f'<path d="{lid}" fill="{PLASTER}" stroke="{ESP}" stroke-width="{sw}"/>'
         f'<circle cx="0" cy="-40" r="5" fill="{ESP}"/></g>')
    a = math.radians(rot); px, py = SPOUT
    tip = (x + fx * s * (px * math.cos(a) - py * math.sin(a)), y + s * (px * math.sin(a) + py * math.cos(a)))
    return g, tip

def stream(p0, p1, w0, w1, bend=(0.15, 0.08)):
    """Coffee leaving the spout: a falling arc, thick at the spout, thinner into the cup; a crema glint along it."""
    (x0, y0), (x1, y1) = p0, p1
    cx, cy = x0 + (x1 - x0) * (0.5 - bend[0]), y0 + (y1 - y0) * bend[1]   # leaves sideways, then falls
    pts = []
    for i in range(41):
        t = i / 40
        bx = (1 - t) ** 2 * x0 + 2 * (1 - t) * t * cx + t * t * x1
        by = (1 - t) ** 2 * y0 + 2 * (1 - t) * t * cy + t * t * y1
        dx = 2 * (1 - t) * (cx - x0) + 2 * t * (x1 - cx); dy = 2 * (1 - t) * (cy - y0) + 2 * t * (y1 - cy)
        n = math.hypot(dx, dy) or 1; nx, ny = -dy / n, dx / n
        w = (w0 + (w1 - w0) * t) / 2
        pts.append((bx, by, nx, ny, w))
    left = " L".join(f"{x + nx * w:.2f} {y + ny * w:.2f}" for x, y, nx, ny, w in pts)
    right = " L".join(f"{x - nx * w:.2f} {y - ny * w:.2f}" for x, y, nx, ny, w in pts[::-1])
    glint = " L".join(f"{x + nx * w * .45:.2f} {y + ny * w * .45:.2f}" for x, y, nx, ny, w in pts[4:30])
    return (f'<path d="M{left} L{right}Z" fill="{ESP}"/>'
            f'<path d="M{glint}" fill="none" stroke="{CREMA}" stroke-width="{max(w1 * .28, .6):.2f}" stroke-linecap="round" stroke-opacity=".9"/>')

def splash(x, y, s, flip=False):
    """Three little drops jumping out of the cup."""
    fx = -1 if flip else 1; out = []
    for dx, dy, r, a in ((-9, -9, 1.7, -30), (8, -12, 1.4, 25), (14, -4, 1.1, 50)):
        out.append(f'<ellipse cx="{x + fx * dx * s:.2f}" cy="{y + dy * s:.2f}" rx="{r * s:.2f}" ry="{r * 1.5 * s:.2f}" '
                   f'transform="rotate({fx * a} {x + fx * dx * s:.2f} {y + dy * s:.2f})" fill="{ESP}"/>')
    return "".join(out)

def bean(cx, cy, s, rot, col=TAUPE, sw=1.4):
    return (f'<g transform="translate({cx:.1f} {cy:.1f}) rotate({rot}) scale({s})" fill="none" stroke="{col}" stroke-width="{sw / s:.2f}" stroke-linecap="round">'
            f'<ellipse rx="9" ry="12.5"/><path d="M0 -11 C-4.5 -4 4.5 4 0 11"/></g>')

def logo(cx, y, w, col=ESP):
    return f'<g transform="translate({cx - w / 2:.1f} {y:.1f}) scale({w / LOGO_W:.5f})" fill="{col}"><path d="{LOGO_D}" fill-rule="evenodd"/></g>'

# ------------------------------------------------------------------ the two sides (photo px)
BENCH_Y0, BENCH_Y1 = 441, 459          # the van's own black rub strip (rear quarter), carried on along the sliding door
BENCH_X0, BENCH_X1 = 386, 652          # stops short of the sliding-door handle (x 668)
def side_svg(side):
    flip = side == "B"
    mx = (lambda x: W - x) if flip else (lambda x: x)

    bx0, bx1 = sorted((mx(BENCH_X0), mx(BENCH_X1)))
    bench = (f'<path d="M{bx0:.1f} {BENCH_Y0} L{bx1 - 9 if not flip else bx1:.1f} {BENCH_Y0} '
             + (f'Q{bx1:.1f} {BENCH_Y0} {bx1:.1f} {(BENCH_Y0 + BENCH_Y1) / 2} Q{bx1:.1f} {BENCH_Y1} {bx1 - 9:.1f} {BENCH_Y1} L{bx0:.1f} {BENCH_Y1}Z"'
                if not flip else
                f'L{bx1:.1f} {BENCH_Y1} L{bx0 + 9:.1f} {BENCH_Y1} Q{bx0:.1f} {BENCH_Y1} {bx0:.1f} {(BENCH_Y0 + BENCH_Y1) / 2} Q{bx0:.1f} {BENCH_Y0} {bx0 + 9:.1f} {BENCH_Y0}Z"')
             + f' fill="{ESP}"/>'
             f'<line x1="{bx0:.1f}" y1="{BENCH_Y0 + 2.2}" x2="{bx1 - 6:.1f}" y2="{BENCH_Y0 + 2.2}" stroke="{ESP_TOP}" stroke-width="1.2"/>')

    # him: big, hand on the bench, facing the front, sipping
    t, sc, P = place(mx(452), BENCH_Y0, 342, flip)
    cup = P(*CUP)

    # the kettle on the roof, tipping its spout towards him
    k, tip = kettle(mx(716), 168, 0.74, -40, flip)
    pour = stream(tip, (cup[0], cup[1] - 1), 6.4, 3.4, bend=(0.22, 0.05))
    drops = splash(cup[0], cup[1] - 2, 1.0, flip)

    roof = T(mx(432), 191, "REFILL", 54, ESP, ls=17)

    # rear quarter: a line of script above the trim, the name of the place under it
    rq = (T(mx(236), 422, "never empty.", 46, ESP, family="RefillScript", weight=400)
          + T(mx(226), 498, "ALWAYS REFILLED.", 21, ESP, ls=3.2)
          + T(mx(226), 520, "SPECIALTY COFFEE  ·  EL SHOROUK", 8.6, TAUPE, ls=2.6))

    # front door: the logo and the address, clear of the handle (x 790-838)
    fd = (logo(mx(952), 388, 150)
          + T(mx(952), 520, "therefillcafe.com", 17, ESP, ls=1.6))

    # a few line-art beans under his feet on the sliding door
    beans = (bean(mx(640), 528, 1.0, 22) + bean(mx(682), 566, .8, -35) + bean(mx(618), 588, .7, 64))

    defs = f"""<defs><style>{FONTCSS}</style>
<clipPath id="body{side}"><path d="{BODY_PATH[side]}" clip-rule="evenodd"/></clipPath>
<clipPath id="film{side}"><path d="{FILM_PATH[side]}" clip-rule="evenodd"/></clipPath></defs>"""
    body = f"""<g clip-path="url(#body{side})"><rect width="{W}" height="{H}" fill="{PLASTER}"/>{roof}{rq}{fd}{beans}</g>
<g clip-path="url(#film{side})">{bench}{pour}{man(t, 2.2)}{drops}{k}</g>"""
    return f'<svg xmlns="http://www.w3.org/2000/svg" width="{W}" height="{H}" viewBox="0 0 {W} {H}">{defs}{body}</svg>'

# ------------------------------------------------------------------ rear door and front (mm, drawn flat)
def rear_svg(guides=False):
    outline = f"M60 {RH} L40 300 Q40 40 300 30 L{RW - 300} 30 Q{RW - 40} 40 {RW - 40} 300 L{RW - 60} {RH}Z"
    window = f"M200 175 Q200 135 250 135 L{RW - 250} 135 Q{RW - 200} 135 {RW - 200} 175 L{RW - 188} 560 Q{RW - 188} 592 {RW - 225} 592 L225 592 Q188 592 188 560Z"
    lamps = f"M55 860 h105 v420 h-105z M{RW - 160} 860 h105 v420 h-105z"
    plate = f"M{RW / 2 - 260} 1250 h520 v120 h-520z"
    BY = 1040                                    # the bench across the door
    t, sc, P = place(230, BY, 540)
    cup = P(*CUP)
    k, tip = kettle(700, 676, 1.9, -40, sw=2.6)
    qx, qy, qs = 960, 742, 250
    body = f"""<clipPath id="rb"><path d="{outline} {window} {lamps} {plate}" clip-rule="evenodd"/></clipPath>
<g clip-path="url(#rb)"><rect x="-10" y="-10" width="{RW + 20}" height="{RH + 20}" fill="{PLASTER}"/>
<rect x="0" y="0" width="{RW}" height="120" fill="{ESP}"/>
{T(RW / 2, 92, "REFILL", 64, PLASTER, ls=22)}
{T(1085, 690, "need a refill?", 74, ESP, family="RefillScript", weight=400)}
<g transform="translate({qx} {qy})"><rect width="{qs}" height="{qs}" rx="18" fill="{PLASTER}" stroke="{ESP}" stroke-width="5"/>{qr('https://therefillcafe.com', 22, 22, qs - 44, ESP)}</g>
<path d="M150 {BY} L{RW - 172} {BY} Q{RW - 150} {BY} {RW - 150} {BY + 16} Q{RW - 150} {BY + 32} {RW - 172} {BY + 32} L150 {BY + 32}Z" fill="{ESP}"/>
{stream(tip, (cup[0], cup[1] - 2), 16, 8, bend=(0.2, 0.05))}
{man(t, 7)}{splash(cup[0], cup[1] - 4, 3.2)}{k}
{T(RW / 2 + 140, 1120, "SCAN  ·  ORDER AHEAD", 26, ESP, ls=8)}
{T(RW / 2 + 140, 1170, "therefillcafe.com", 40, ESP, ls=3)}
{T(RW / 2 + 140, 1212, "SPECIALTY COFFEE  ·  EL SHOROUK", 19, TAUPE, ls=6)}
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
    BY = 452
    t, sc, P = place(1010, BY, 230)
    cup = P(*CUP)
    k, tip = kettle(1240, 372, .7, -40, sw=3)
    body = f"""<clipPath id="fb"><path d="{outline} {lights} {grille}" clip-rule="evenodd"/></clipPath>
<g clip-path="url(#fb)"><rect x="-10" y="-10" width="{FW + 20}" height="{FH + 20}" fill="{PLASTER}"/>
{T(FW / 2, 86, "ALWAYS REFILLED.", 50, ESP, ls=10)}
{logo(FW / 2, 128, 270)}
<rect x="40" y="{BY}" width="{FW - 80}" height="24" rx="12" fill="{ESP}"/>
{T(FW / 2 - 120, 530, "therefillcafe.com", 32, ESP, ls=3)}
{stream(tip, (cup[0], cup[1] - 1), 7, 4, bend=(0.2, 0.05))}{man(t, 4)}{splash(cup[0], cup[1] - 2, 1.6)}{k}
</g>"""
    shell = (f'<path d="{outline}" fill="none" stroke="#c9c2b4" stroke-width="3"/><path d="{lights}" fill="#d8d8d8" stroke="#888" stroke-width="3"/>'
             f'<path d="{grille}" fill="#2a2a2a"/>')
    g = f'<g fill="none" stroke="#ff00ff" stroke-width="3"><path d="{outline}"/><path d="{lights} {grille}"/></g>' if guides else ""
    return body, shell, g

def flat_defs():
    return f'<defs><style>{FONTCSS}</style></defs>'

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
    body, win = van.masks()
    cw = cargo_windows(win)
    strip = np.zeros_like(body); cv2.rectangle(strip.view(np.uint8), (52, 436), (394, 462), 1, -1); strip = strip.astype(bool)
    film = body | cw | strip                     # where the man and the stream may go (painted body + one-way film on the cargo glass)
    film = cv2.morphologyEx(film.astype(np.uint8), cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (13, 13))) > 0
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
             "The man and the coffee stream cross the sliding-door window on one-way vision film (see-through from inside); the driver's glass and the rear window stay clear. "
             "Design layout only: the wrap shop measures the real van, fits each panel and adds 50 mm bleed. All artwork is vector illustration (no photos). "
             f"Colours: Espresso {ESP} · Plaster {PLASTER} · Taupe {TAUPE} · Crema {CREMA}. Fonts: Montserrat SemiBold, Sacramento.")
    html = [f"<!doctype html><meta charset=utf-8><style>{FONTCSS}@page{{size:420mm 297mm;margin:0}}body{{margin:0;font-family:RefillBody;color:{ESP}}}"
            ".pg{width:420mm;height:297mm;position:relative;break-after:page;overflow:hidden}.pg:last-child{break-after:auto}"
            "h1{font:600 6mm RefillSans;letter-spacing:.6mm;margin:0;position:absolute;left:14mm;top:10mm}"
            ".n{position:absolute;left:14mm;bottom:9mm;font-size:3mm;line-height:1.5;max-width:390mm}.art{position:absolute;left:14mm;top:24mm}</style><body>"]
    for title, svg in pages:
        html.append(f'<div class="pg"><h1>REFILL VAN · ALWAYS REFILLED · {title}</h1><div class="art">{svg}</div><div class="n">{notes}</div></div>')
    open(f"{OUT}/REFILL-van-refilled-layouts.html", "w").write("".join(html) + "</body>")
    print("refilled: sides, rear, front, layouts")
