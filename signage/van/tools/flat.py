"""Rear door and front panel (drawn flat in mm: no photo of those sides), the print layouts (1:10) and the board HTML.
Run after van.py. render.js prints the layouts to PDF and the board to JPG."""
import json, math, os, sys
import numpy as np, segno
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import van
from van import ESP, ESP_DEEP, ESP_TOP, PLASTER, TAUPE, CREMA, CREMA_HI, FONTS, SCRIPT, LOGO_D, LOGO_W, OUT, ROOT

FIG = van.figure()
FONTCSS = (f"@font-face{{font-family:RefillSans;src:url('file://{FONTS}/Montserrat-600.ttf');font-weight:600}}"
           f"@font-face{{font-family:RefillSans;src:url('file://{FONTS}/Montserrat-500.ttf');font-weight:500}}"
           f"@font-face{{font-family:RefillBody;src:url('file://{FONTS}/Inter-400.ttf')}}"
           f"@font-face{{font-family:RefillScript;src:url('file://{SCRIPT}')}}")

def defs(extra=""):
    return (f'<defs><style>{FONTCSS}</style>'
            f'<linearGradient id="deep" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="{ESP_TOP}"/><stop offset=".3" stop-color="{ESP}"/><stop offset="1" stop-color="{ESP_DEEP}"/></linearGradient>'
            f'<linearGradient id="crema" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="{CREMA_HI}"/><stop offset=".45" stop-color="{CREMA}"/><stop offset="1" stop-color="{TAUPE}" stop-opacity="0"/></linearGradient>{extra}</defs>')

def wave_paths(x0, x1, yf, amp, wl, phase=0, crema=34):
    xs = np.linspace(x0, x1, 240); ys = [yf(x) + amp * math.sin(x / wl + phase) for x in xs]
    surf = " L".join(f"{x:.1f} {y:.1f}" for x, y in zip(xs, ys))
    liquid = f"M{xs[0]:.1f} {ys[0]:.1f} L{surf} L{x1} 99999 L{x0} 99999Z"
    above = f"M{x0} -99999 L{x1} -99999 L{x1} {ys[-1]:.1f} L" + " L".join(f"{x:.1f} {y:.1f}" for x, y in zip(xs[::-1], ys[::-1])) + "Z"
    cb = " L".join(f"{x:.1f} {y + crema + 6 * math.sin(x / 41):.1f}" for x, y in zip(xs[::-1], ys[::-1]))
    cr = f"M{xs[0]:.1f} {ys[0]:.1f} L{surf} L{cb}Z"
    return liquid, above, cr, surf

def him(x_hand, y_seat, height, flip=False):
    F = FIG; sc = height / (F["bottom"] - F["top"])
    if flip: return f"translate({x_hand + F['hand_x'] * sc:.1f} {y_seat - F['ledge'] * sc:.1f}) scale({-sc:.5f} {sc:.5f})"
    return f"translate({x_hand - F['hand_x'] * sc:.1f} {y_seat - F['ledge'] * sc:.1f}) scale({sc:.5f})"

def qr(url, x, y, size, color):
    q = segno.make(url, error="h"); n = q.symbol_size(border=0)[0]; m = size / n; d = []
    for r, row in enumerate(q.matrix):
        for c, v in enumerate(row):
            if v: d.append(f"M{x + c * m:.2f} {y + r * m:.2f}h{m:.2f}v{m:.2f}h{-m:.2f}z")
    return f'<path d="{"".join(d)}" fill="{color}"/>'

# ------------------------------------------------------------------ REAR (mm): Carry/Bolan rear door ~1300 wide, body ~1500 above the bumper
RW, RH = 1395, 1520
def rear_svg(guides=False):
    outline = f"M60 {RH} L40 300 Q40 40 300 30 L{RW - 300} 30 Q{RW - 40} 40 {RW - 40} 300 L{RW - 60} {RH}Z"
    window = f"M200 175 Q200 135 250 135 L{RW - 250} 135 Q{RW - 200} 135 {RW - 200} 175 L{RW - 188} 560 Q{RW - 188} 592 {RW - 225} 592 L225 592 Q188 592 188 560Z"
    lamps = f"M55 860 h105 v420 h-105z M{RW - 160} 860 h105 v420 h-105z"
    plate = f"M{RW / 2 - 260} 1250 h520 v120 h-520z"
    liquid, above, cr, surf = wave_paths(0, RW, lambda x: 835 - 34 * (x / RW), 8, 70)
    t = him(232, 830, 372)
    body = f"""<clipPath id="rb"><path d="{outline} {window} {lamps} {plate}" clip-rule="evenodd"/></clipPath>
<clipPath id="ra"><path d="{above}"/></clipPath><clipPath id="rl"><path d="{liquid}"/></clipPath>
<g clip-path="url(#rb)"><rect x="-10" y="-10" width="{RW + 20}" height="{RH + 20}" fill="{PLASTER}"/>
<g transform="translate({RW / 2 - 52} 48) scale({104 / LOGO_W:.5f})" fill="{ESP}"><path d="{LOGO_D}" fill-rule="evenodd"/></g>
<text x="{RW - 230}" y="770" text-anchor="end" font-family="RefillSans" font-weight="600" font-size="24" letter-spacing="7" fill="{ESP}">FRESHLY BREWED · NEVER EMPTY</text>
<path d="{liquid}" fill="url(#deep)"/>
<g clip-path="url(#rl)">
 <text x="{RW / 2 + 125}" y="960" text-anchor="middle" font-family="RefillSans" font-weight="600" font-size="48" letter-spacing="8" fill="{PLASTER}">IF YOU CAN READ THIS,</text>
 <text x="{RW / 2 + 60}" y="1095" text-anchor="middle" font-family="RefillScript" font-size="138" fill="{CREMA_HI}">you need a refill.</text>
 <g transform="{t}"><path d="{FIG['lines']}" fill="{CREMA_HI}" fill-rule="evenodd"/></g>
 <text x="{RW / 2}" y="1222" text-anchor="middle" font-family="RefillSans" font-weight="500" font-size="36" letter-spacing="2" fill="{CREMA_HI}">therefillcafe.com</text>
 <g transform="translate({RW - 400} 1160)"><rect width="200" height="200" rx="14" fill="{PLASTER}"/>{qr('https://therefillcafe.com', 16, 16, 168, ESP)}</g>
 <text x="{RW - 300}" y="1405" text-anchor="middle" font-family="RefillSans" font-weight="600" font-size="22" letter-spacing="5" fill="{PLASTER}">SCAN TO ORDER</text>
</g>
<g clip-path="url(#ra)"><g transform="{t}"><path d="{FIG['sil']}" fill="{PLASTER}"/><path d="{FIG['lines']}" fill="{ESP}" fill-rule="evenodd"/></g></g>
<path d="{cr}" fill="url(#crema)"/><path d="M{surf}" fill="none" stroke="{CREMA_HI}" stroke-width="3"/>
</g>"""
    shell = (f'<path d="{outline}" fill="none" stroke="#c9c2b4" stroke-width="3"/>'
             f'<path d="{window}" fill="#2b2b2e"/><path d="{lamps}" fill="#8e1d17"/><path d="{plate}" fill="#fff" stroke="#999" stroke-width="2"/>'
             f'<rect x="20" y="{RH}" width="{RW - 40}" height="140" rx="20" fill="#2a2a2a"/>')
    g = (f'<g fill="none" stroke="#ff00ff" stroke-width="3"><path d="{outline}"/><path d="{window} {lamps} {plate}"/></g>') if guides else ""
    return body, shell, g

# ------------------------------------------------------------------ FRONT (mm): the flat nose under the windscreen
FW, FH = 1395, 560
def front_svg(guides=False):
    outline = f"M30 40 Q30 0 120 0 L{FW - 120} 0 Q{FW - 30} 0 {FW - 30} 40 L{FW - 10} {FH} L10 {FH}Z"
    lights = f"M50 130 h230 v170 h-230z M{FW - 280} 130 h230 v170 h-230z"
    grille = f"M{FW / 2 - 260} 330 h520 v90 h-520z"
    liquid, above, cr, surf = wave_paths(0, FW, lambda x: 450, 7, 55, 1.3, crema=18)
    body = f"""<clipPath id="fb"><path d="{outline} {lights} {grille}" clip-rule="evenodd"/></clipPath>
<g clip-path="url(#fb)"><rect x="-10" y="-10" width="{FW + 20}" height="{FH + 20}" fill="{PLASTER}"/>
<path d="{liquid}" fill="url(#deep)"/><path d="{cr}" fill="url(#crema)"/><path d="M{surf}" fill="none" stroke="{CREMA_HI}" stroke-width="2.5"/>
<g transform="translate({FW / 2 - 110} 60) scale({220 / LOGO_W:.5f})" fill="{ESP}"><path d="{LOGO_D}" fill-rule="evenodd"/></g>
<text x="{FW / 2}" y="525" text-anchor="middle" font-family="RefillSans" font-weight="600" font-size="34" letter-spacing="12" fill="{PLASTER}">COFFEE COMING THROUGH</text>
</g>"""
    shell = (f'<path d="{outline}" fill="none" stroke="#c9c2b4" stroke-width="3"/><path d="{lights}" fill="#d8d8d8" stroke="#888" stroke-width="3"/>'
             f'<path d="{grille}" fill="#2a2a2a"/>')
    g = f'<g fill="none" stroke="#ff00ff" stroke-width="3"><path d="{outline}"/><path d="{lights} {grille}"/></g>' if guides else ""
    return body, shell, g

def standalone(name, w, h, inner, pad=60, bg="#ffffff"):
    svg = (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{-pad} {-pad} {w + 2 * pad} {h + 2 * pad}" width="{(w + 2 * pad) / 2}" height="{(h + 2 * pad) / 2}">'
           f'{defs()}<rect x="{-pad}" y="{-pad}" width="{w + 2 * pad}" height="{h + 2 * pad}" fill="{bg}"/>{inner}</svg>')
    open(f"{OUT}/{name}.svg", "w").write(svg); return svg

if __name__ == "__main__":
    b, s, _ = rear_svg(); standalone("flat-rear", RW, RH + 160, s + b)
    b, s, _ = front_svg(); standalone("flat-front", FW, FH, s + b)
    # print layouts, 1:10: four pages, artwork + magenta guides of the panels (measure the real van before printing)
    mm = van.MM_PER_PX
    pages = []
    for side in "AB":
        art = open(f"{OUT}/art-{side}.svg").read()
        inner = art[art.index(">") + 1: art.rindex("</svg>")]
        for i in ("above", "below", "body", "crema", "deep"):  # both sides sit in one HTML: keep their ids apart
            inner = inner.replace(f'id="{i}"', f'id="{side}{i}"').replace(f'url(#{i})', f'url(#{side}{i})').replace(f'href="#{i}"', f'href="#{side}{i}"')
        body = np.load(f"{OUT}/body-A.npy"); win = np.load(f"{OUT}/win-A.npy")
        if side == "B": body, win = body[:, ::-1], win[:, ::-1]
        guide = f'<path d="{van.contour_path(body, 1.5)}" fill="none" stroke="#ff00ff" stroke-width=".8"/><path d="{van.contour_path(win, 1.5)}" fill="none" stroke="#00a0ff" stroke-width=".8" stroke-dasharray="4 3"/>'
        wmm, hmm = van.W * mm / 10, van.H * mm / 10
        pages.append((f"SIDE {side} · {'as in the photo, rear on the left' if side == 'A' else 'the other side, rear on the right'}",
                      f'<svg xmlns="http://www.w3.org/2000/svg" width="{wmm:.1f}mm" height="{hmm:.1f}mm" viewBox="0 0 {van.W} {van.H}">{inner}{guide}</svg>', wmm, hmm))
    for name, fn, w, h in (("REAR DOOR", rear_svg, RW, RH + 160), ("FRONT", front_svg, FW, FH)):
        b, s, g = fn(True)
        pages.append((name, f'<svg xmlns="http://www.w3.org/2000/svg" width="{w / 10:.1f}mm" height="{h / 10:.1f}mm" viewBox="0 0 {w} {h}">{defs()}{b}{g}</svg>', w / 10, h / 10))
    PW, PH = 420, 297
    html = [f"<!doctype html><meta charset=utf-8><style>{FONTCSS}@page{{size:{PW}mm {PH}mm;margin:0}}body{{margin:0;font-family:RefillBody;color:{ESP}}}"
            f".pg{{width:{PW}mm;height:{PH}mm;position:relative;break-after:page;overflow:hidden}}.pg:last-child{{break-after:auto}}"
            f"h1{{font:600 6mm RefillSans;letter-spacing:.6mm;margin:0;position:absolute;left:14mm;top:10mm}}"
            f".n{{position:absolute;left:14mm;bottom:9mm;font-size:3mm;line-height:1.5;max-width:390mm}}.art{{position:absolute;left:14mm;top:24mm}}</style><body>"]
    notes = ("Scale 1:10 (1 mm here = 1 cm on the van). Magenta = panel edges taken from the photo, blue dashed = glass (leave clear). "
             "This is a design layout: the wrap shop measures the real van, fits each panel and adds 50 mm bleed. "
             "Colours: Espresso #352317 · Plaster #F3EFE6 · Taupe #A39077 · Crema #C89F72 / #E9D6B4. Fonts: Montserrat SemiBold, Sacramento. Keep the coffee line continuous across door gaps.")
    for title, svg, w, h in pages:
        html.append(f'<div class="pg"><h1>REFILL VAN · THE REFILL LINE · {title}</h1><div class="art">{svg}</div><div class="n">{notes}</div></div>')
    open(f"{OUT}/REFILL-van-wrap-layouts.html", "w").write("".join(html) + "</body>")
    print("flat + layouts")
