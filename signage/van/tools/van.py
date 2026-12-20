"""REFILL van wrap, "The Refill Line": the van is a cup being filled with espresso.

The coffee sloshes back as the van pulls away, so it rises at the rear and splashes there.
A giant REFILL floats in it, half above the surface and half below. Our man sits on the coffee line
sipping, legs dangling in the espresso. A measuring-cup scale at the rear edge reads in drinks.

Everything is drawn in the photo's pixel space (source-van.jpg, 1206 x 832; 1 px ~ 2.93 mm on a
3.26 m Suzuki Carry/Bolan). Side B is the same design mirrored for the other side, with the text kept readable.
Writes build/: art-A.svg, art-B.svg, body masks, and the layout pages rendered by tools/render.js.
"""
import json, math, os
import cv2, numpy as np, potrace

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = f"{ROOT}/build"; os.makedirs(OUT, exist_ok=True)
FONTS = os.path.abspath(f"{ROOT}/../../qr-signs/source/fonts")
SCRIPT = f"{ROOT}/source/Sacramento-Regular.ttf"
LOGO_SVG = os.path.abspath(f"{ROOT}/../storefront/out/refill-sign-artwork-one-line.svg")
W, H = 1206, 832
MM_PER_PX = 3255 / (1158 - 48)          # body length in the photo vs a 3255 mm Carry/Bolan

ESP, ESP_DEEP, ESP_TOP = "#352317", "#22150d", "#4a3122"
PLASTER, OLIVE, TAUPE, CREMA, CREMA_HI = "#F3EFE6", "#5C6050", "#A39077", "#C89F72", "#E9D6B4"

# ------------------------------------------------------------------ body mask from the photo
def masks():
    im = cv2.imread(f"{ROOT}/source-van.jpg"); g = cv2.cvtColor(im, cv2.COLOR_BGR2GRAY)
    bg = (g >= 249).astype(np.uint8)
    n, lab = cv2.connectedComponents(bg)
    border = [b for b in set(np.unique(np.r_[lab[0], lab[-1], lab[:, 0], lab[:, -1]])) if b]
    sil = ~(np.isin(lab, border) & (bg == 1))
    dark = (g < 120).astype(np.uint8)
    n, lab, st, _ = cv2.connectedComponentsWithStats(dark)
    def comp(x, y, w):
        return next(i for i in range(1, n) if tuple(st[i, :3]) == (x, y, w))
    def filled(i):
        m = (lab == i).astype(np.uint8) * 255
        cs, _ = cv2.findContours(m, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)
        o = np.zeros_like(m); cv2.drawContours(o, cs, -1, 255, -1); return o > 0
    win = filled(comp(130, 212, 253)) | filled(comp(407, 213, 299)) | filled(comp(978, 212, 140))
    front = np.zeros((H, W), np.uint8)   # front door glass + windscreen edge + mirror (the photo sees through it)
    cv2.fillPoly(front, [np.array([(766, 203), (976, 205), (1124, 366), (1052, 372), (1040, 356), (770, 358)])], 1)
    win |= front > 0
    gear = np.zeros((H, W), bool)
    for x, y, w in [(44, 438, 578), (731, 542, 299), (1115, 544, 37), (1128, 398, 23)]:
        gear |= lab == comp(x, y, w)
    k = np.ones((5, 5), np.uint8)
    win = cv2.dilate(win.astype(np.uint8), k) > 0
    yy = np.arange(H)[:, None]
    body = sil & ~win & ~gear & (yy <= 628)
    body = cv2.morphologyEx(body.astype(np.uint8), cv2.MORPH_OPEN, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (7, 7))) > 0
    body = cv2.morphologyEx(body.astype(np.uint8), cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (9, 9))) > 0
    body &= sil & ~win & ~gear
    n3, l3, s3, _ = cv2.connectedComponentsWithStats(body.astype(np.uint8))
    body = l3 == 1 + np.argmax(s3[1:, 4])
    body = cv2.erode(body.astype(np.uint8), np.ones((3, 3), np.uint8)) > 0
    return body, win


def contour_path(mask, eps=1.2):
    cs, _ = cv2.findContours(mask.astype(np.uint8), cv2.RETR_CCOMP, cv2.CHAIN_APPROX_NONE)
    out = []
    for c in cs:
        if cv2.contourArea(c) < 40: continue
        c = cv2.approxPolyDP(c, eps, True)[:, 0, :]
        out.append("M" + " L".join(f"{x} {y}" for x, y in c) + "Z")
    return " ".join(out)


# ------------------------------------------------------------------ him (same drawing as the table signs)
def figure():
    s = cv2.imread(f"{ROOT}/source/figure/sit-silhouette.png", 0)
    ly = int(open(f"{ROOT}/source/figure/sit-ledge.txt").read())
    cs, _ = cv2.findContours((s > 127).astype(np.uint8), cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)
    c = max(cs, key=cv2.contourArea)[:, 0, :]
    near = c[np.abs(c[:, 1] - ly) < 30]; hand_x = near[:, 0].min()
    sil = "M" + " L".join(f"{x} {y}" for x, y in cv2.approxPolyDP(c.reshape(-1, 1, 2), 1.0, True)[:, 0, :]) + "Z"
    L = cv2.imread(f"{ROOT}/source/figure/sit-lines.png", 0); UP = 2
    L = cv2.GaussianBlur(cv2.resize(L, None, fx=UP, fy=UP, interpolation=cv2.INTER_CUBIC), (5, 5), 0)
    path = potrace.Bitmap(L > 110).trace(turdsize=12, turnpolicy=potrace.POTRACE_TURNPOLICY_MINORITY, alphamax=1.0, opticurve=True, opttolerance=0.3)
    f = lambda p: f"{p.x / UP:.1f} {p.y / UP:.1f}"
    out = []
    for cc in path:
        out.append("M" + f(cc.start_point))
        for sg in cc.segments:
            out.append(("L" + f(sg.c) + " L" + f(sg.end_point)) if sg.is_corner else ("C" + f(sg.c1) + " " + f(sg.c2) + " " + f(sg.end_point)))
        out.append("Z")
    ys = c[:, 1]
    return dict(lines=" ".join(out), sil=sil, ledge=ly, hand_x=int(hand_x), top=int(ys.min()), bottom=int(ys.max()),
                x0=int(c[:, 0].min()), x1=int(c[:, 0].max()))


# ------------------------------------------------------------------ the coffee line
REAR_X, FRONT_X = 48, 1160
def level(u):
    """Coffee surface height at distance u px from the rear: higher at the rear (it sloshes back), a slow wave on top."""
    u = min(max(u, 0.0), FRONT_X - REAR_X); t = u / (FRONT_X - REAR_X)
    return 468 + 48 * t ** 1.15 + 4.5 * math.sin(u / 47.0) * (1 - 0.6 * t) - 30 * math.exp(-u / 16.0)   # last term: it climbs the back wall


def side_svg(side):
    """side 'A' = the photo as it is (rear on the left); 'B' = the other side (photo mirrored, rear on the right)."""
    flip = side == "B"
    X = (lambda u: W - (REAR_X + u)) if flip else (lambda u: REAR_X + u)
    U = lambda x: (W - x - REAR_X) if flip else (x - REAR_X)
    xs = np.arange(0, W + 1, 3)
    wave = [(x, level(U(x))) for x in xs]
    surf = " L".join(f"{x:.1f} {y:.2f}" for x, y in wave)
    liquid = f"M{wave[0][0]} {wave[0][1]:.2f} L{surf} L{W} 720 L0 720Z"
    above = f"M0 0 L{W} 0 L{W} {wave[-1][1]:.2f} L" + " L".join(f"{x:.1f} {y:.2f}" for x, y in wave[::-1]) + "Z"
    crema_b = [(x, y + 11 + 2.5 * math.sin(x / 19.0)) for x, y in wave]
    crema = f"M{wave[0][0]} {wave[0][1]:.2f} L{surf} L" + " L".join(f"{x:.1f} {y:.2f}" for x, y in crema_b[::-1]) + "Z"

    F = FIG
    # him: hand on the line, sitting on the rear quarter, sipping; facing the front
    STRIP_Y = 447.0                       # top of the black rub strip on the rear quarter (x 58..388)
    sc = 128.0 / (F["bottom"] - F["top"])
    u_him = 205.0
    hx = X(u_him); ly = STRIP_Y
    if flip:
        him_t = f"translate({hx + F['hand_x'] * sc:.2f} {ly - F['ledge'] * sc:.2f}) scale({-sc:.5f} {sc:.5f})"
    else:
        him_t = f"translate({hx - F['hand_x'] * sc:.2f} {ly - F['ledge'] * sc:.2f}) scale({sc:.5f})"

    # the floating word
    u_word = 702.0; cx = X(u_word)
    word = (f'<text x="{cx:.1f}" y="538" text-anchor="middle" font-family="RefillSans" font-weight="600" font-size="142" '
            f'letter-spacing="11">REFILL</text>')

    # measuring-cup scale at the rear edge
    marks = [("SHOT", 600), ("CORTADO", 553), ("FLAT WHITE", 500), ("LATTE", 426), ("REFILL ↑", 388)]   # skips the rub strip (445-460)
    scale = []
    ux = 16
    for i, (lab, y) in enumerate(marks):
        x0 = X(ux); x1 = X(ux + 18); xt = X(ux + 24)
        col = PLASTER if y > level(ux) + 6 else ESP
        scale.append(f'<line x1="{x0:.1f}" y1="{y}" x2="{x1:.1f}" y2="{y}" stroke="{col}" stroke-width="2.2"/>'
                     f'<text x="{xt:.1f}" y="{y + 3.6}" font-family="RefillSans" font-weight="600" font-size="10.5" letter-spacing="1.6" fill="{col}" '
                     f'text-anchor="{"end" if flip else "start"}">{lab}</text>')
        for k in range(1, 4):
            if i + 1 < len(marks):
                yy = y - (y - marks[i + 1][1]) * k / 4
                c2 = PLASTER if yy > level(ux) + 6 else ESP
                scale.append(f'<line x1="{x0:.1f}" y1="{yy:.1f}" x2="{X(ux + 9):.1f}" y2="{yy:.1f}" stroke="{c2}" stroke-width="1.4"/>')

    # splash off the rear crest (thrown backwards, up)
    rng = np.random.default_rng(7)
    drops = []
    for u, dy, r in ():
        y = level(0) + dy; ang = -35 if not flip else 35
        drops.append(f'<ellipse cx="{X(u):.1f}" cy="{y:.1f}" rx="{r:.2f}" ry="{r * 1.45:.2f}" transform="rotate({ang} {X(u):.1f} {y:.1f})" fill="{ESP}"/>')
    crest = ""

    # bubbles and a few beans going down
    bub = []
    for i in range(26):
        u = rng.uniform(250, 1080); depth = rng.uniform(14, 120); y = level(u) + 14 + depth
        if y > 615: continue
        r = rng.uniform(1.2, 3.6) * (1 - depth / 200)
        bub.append(f'<circle cx="{X(u):.1f}" cy="{y:.1f}" r="{r:.2f}" fill="none" stroke="{CREMA_HI}" stroke-opacity="{0.25 + 0.35 * (1 - depth / 130):.2f}" stroke-width=".9"/>')
    def bean(cx, cy, s, rot):
        return (f'<g transform="translate({cx:.1f} {cy:.1f}) rotate({rot}) scale({s})" fill="none" stroke="{TAUPE}" stroke-width="1.4" stroke-opacity=".55">'
                f'<ellipse rx="9" ry="12.5"/><path d="M0 -11.5 C-4.5 -4 4.5 4 0 11.5"/></g>')
    beans = bean(X(300), 598, 0.9, 25) + bean(X(352), 612, 0.7, -40) + bean(X(1092), 606, 0.8, 70)

    # words in the coffee
    ux_tag = 507.0
    tag = (f'<text x="{X(ux_tag):.1f}" y="573" text-anchor="middle" font-family="RefillScript" font-size="33" fill="{CREMA_HI}">always refilled</text>'
           f'<text x="{X(ux_tag):.1f}" y="598" text-anchor="middle" font-family="RefillSans" font-weight="600" font-size="9.5" letter-spacing="3.6" fill="{PLASTER}">'
           f'SPECIALTY COFFEE  ·  EL SHOROUK</text>'
           f'<text x="{X(ux_tag):.1f}" y="617" text-anchor="middle" font-family="RefillSans" font-weight="600" font-size="13" letter-spacing="2.2" fill="{CREMA_HI}">'
           f'therefillcafe.com</text>')
    # roof band
    roof = (f'<text x="{X(345):.1f}" y="186" text-anchor="middle" font-family="RefillSans" font-weight="600" font-size="11.5" letter-spacing="9" fill="{ESP}">'
            f'FRESHLY BREWED  ·  NEVER EMPTY</text>'
            "")
    lg_w = 70; lgx = X(745)
    logo = (f'<g transform="translate({lgx - lg_w / 2:.1f} 146) scale({lg_w / LOGO_W:.5f})" fill="{ESP}"><path d="{LOGO_D}" fill-rule="evenodd"/></g>')

    defs = f"""<defs>
<clipPath id="body"><path d="{BODY_PATH[side]}" clip-rule="evenodd"/></clipPath>
<clipPath id="above"><path d="{above}"/></clipPath>
<clipPath id="below"><path d="{liquid}"/></clipPath>
<linearGradient id="deep" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="{ESP_TOP}"/><stop offset=".28" stop-color="{ESP}"/><stop offset="1" stop-color="{ESP_DEEP}"/></linearGradient>
<linearGradient id="crema" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="{CREMA_HI}"/><stop offset=".45" stop-color="{CREMA}"/><stop offset="1" stop-color="{TAUPE}" stop-opacity=".0"/></linearGradient>
<style>@font-face{{font-family:RefillSans;src:url('file://{FONTS}/Montserrat-600.ttf');font-weight:600}}
@font-face{{font-family:RefillScript;src:url('file://{SCRIPT}')}}</style></defs>"""
    body = f"""<g clip-path="url(#body)">
<rect width="{W}" height="{H}" fill="{PLASTER}"/>
{roof}{logo}
<path d="{liquid}" fill="url(#deep)"/>
<g clip-path="url(#below)">{''.join(bub)}{beans}{tag}
  <g transform="translate(2.5 1.5)" fill="{PLASTER}" fill-opacity=".93">{word}</g>
  <g transform="{him_t}"><path d="{F['lines']}" fill="{CREMA_HI}" fill-rule="evenodd" transform="translate(1.5 0)"/></g>
</g>
<g clip-path="url(#above)"><g fill="{ESP}">{word}</g>
  <g transform="{him_t}"><path d="{F['sil']}" fill="{PLASTER}"/><path d="{F['lines']}" fill="{ESP}" fill-rule="evenodd"/></g>
</g>
<path d="{crema}" fill="url(#crema)"/>
<path d="M{surf}" fill="none" stroke="{CREMA_HI}" stroke-width="1.2" stroke-opacity=".9"/>
{crest}{''.join(drops)}{''.join(scale)}
</g>"""
    return f'<svg xmlns="http://www.w3.org/2000/svg" width="{W}" height="{H}" viewBox="0 0 {W} {H}">{defs}{body}</svg>'


import re
_src = open(LOGO_SVG).read()
LOGO_W = float(re.search(r'viewBox="([^"]+)"', _src).group(1).split()[2])
LOGO_D = "".join(re.findall(r'd="([^"]+)"', _src))

if __name__ == "__main__":
    body, win = masks()
    FIG = figure()
    BODY_PATH = {"A": contour_path(body), "B": contour_path(body[:, ::-1])}
    np.save(f"{OUT}/body-A.npy", body); np.save(f"{OUT}/win-A.npy", win)
    for s in "AB":
        open(f"{OUT}/art-{s}.svg", "w").write(side_svg(s))
    json.dump(dict(W=W, H=H, mm_per_px=MM_PER_PX), open(f"{OUT}/van.json", "w"))
    print("ok", round(MM_PER_PX, 3), "mm/px")
