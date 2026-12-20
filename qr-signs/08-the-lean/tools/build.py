"""THE LEAN: one sheet of 3 mm white acrylic, bent once into an L. The face leans back 10 degrees,
the foot runs behind it. Print faces for every table, the flat print layouts and the cut file.

Usage: python3 tools/build.py [table ...]      (default: every table in config.json)
"""
import base64, json, os, re, sys
import segno

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CFG = json.load(open(f"{ROOT}/config.json"))
FONTS = f"{ROOT}/../source/fonts"
LOGO_SVG = f"{ROOT}/../../signage/storefront/out/refill-sign-artwork-one-line.svg"
OUT = f"{ROOT}/build"
C = dict(plaster="#F3EFE6", taupe="#A39077", espresso="#352317", ink="#0D0D0D")

# ---------------------------------------------------------------- the part (mm)
W, FACE, FOOT = 100.0, 150.0, 55.0     # face 100 x 150, foot 55 deep: the flat blank is 100 x 205
R = 10.0                               # corner radius, top of the face and end of the foot
LEAN = 10.0                            # the face leans back 10 degrees: 100 degrees inside the bend
THICK = 3.0
CLEAR = 10.0                           # no ink within 10 mm of the bend line, so it never cracks
MARGIN = 3.0
CX = W / 2

def rrect(x0, y0, x1, y1, top=R, bottom=R):
    return (f"M{x0+top} {y0}H{x1-top}A{top} {top} 0 0 1 {x1} {y0+top}V{y1-bottom}"
            + (f"A{bottom} {bottom} 0 0 1 {x1-bottom} {y1}" if bottom else "") + f"H{x0+bottom}"
            + (f"A{bottom} {bottom} 0 0 1 {x0} {y1-bottom}" if bottom else "") + f"V{y0+top}A{top} {top} 0 0 1 {x0+top} {y0}Z")
FACE_D = rrect(0, 0, W, FACE, bottom=0)
FLAT_D = rrect(0, 0, W, FACE + FOOT)

def b64(p): return base64.b64encode(open(p, "rb").read()).decode()
FONT_CSS = "".join(
    f"@font-face{{font-family:'{fam}';font-weight:{w};src:url(data:font/ttf;base64,{b64(f'{FONTS}/{fn}')})}}"
    for fam, w, fn in [("Montserrat", 500, "Montserrat-500.ttf"), ("Montserrat", 600, "Montserrat-600.ttf"),
                       ("Inter", 400, "Inter-400.ttf"), ("Inter", 500, "Inter-500.ttf"),
                       ("Alexandria", 400, "Alexandria-400.ttf"), ("Alexandria", 600, "Alexandria-600.ttf")])

# the REFILL logo (cup, wordmark, SPECIALTY COFFEE), straight from the storefront sign artwork
_src = open(LOGO_SVG).read()
_vb = re.search(r'viewBox="([^"]+)"', _src).group(1); LOGO_W, LOGO_H = map(float, _vb.split()[2:])
_paths = "".join(re.findall(r"<path [^>]*/>", _src))
def logo(cx, y, width, color=C["espresso"]):
    h = width * LOGO_H / LOGO_W
    return (f'<svg x="{cx-width/2:.3f}" y="{y:.3f}" width="{width:.3f}" height="{h:.3f}" viewBox="{_vb}">'
            f'<g fill="{color}" fill-rule="evenodd">{_paths}</g></svg>'), h

def t(x, y, s, size, fam="Montserrat", w=600, fill=C["espresso"], ls=0):
    dx = size * ls / 2 if ls else 0
    return (f'<text x="{x+dx:.3f}" y="{y:.3f}" font-family="{fam}" font-weight="{w}" font-size="{size}" fill="{fill}" '
            f'text-anchor="middle" letter-spacing="{ls}em">{s}</text>')

def ar(x, y, s, size, fill=C["espresso"], w=400):
    return (f'<text x="{x:.3f}" y="{y:.3f}" font-family="Alexandria" font-weight="{w}" font-size="{size}" fill="{fill}" '
            f'text-anchor="middle" direction="rtl" unicode-bidi="plaintext">{s}</text>')

def qr(url, x, y, size, color=C["espresso"]):
    q = segno.make(url, error="h", boost_error=False); n = q.symbol_size(border=0)[0]; m = size / n; dd = []
    for r, row in enumerate(q.matrix):
        c = 0
        while c < n:
            if row[c]:
                c0 = c
                while c < n and row[c]: c += 1
                dd.append(f"M{x+c0*m:.3f} {y+r*m:.3f}h{(c-c0)*m:.3f}v{m:.3f}h{-(c-c0)*m:.3f}Z")
            else: c += 1
    return (f'<path d="{"".join(dd)}" fill="{color}" shape-rendering="crispEdges"/>',
            dict(url=url, x=x, y=y, size=size, modules=n, version=q.version))

def frame(x, y, s, pad=4.5, r=5.0, sw=0.5, color=C["espresso"]):
    """The soft rounded square around the code, as on the photo the café liked."""
    a = s + 2 * pad
    return f'<rect x="{x-pad:.3f}" y="{y-pad:.3f}" width="{a:.3f}" height="{a:.3f}" rx="{r}" fill="none" stroke="{color}" stroke-width="{sw}"/>'

def tap_icon(cx, cy, s=5.0, color=C["espresso"], sw=0.42):
    """Contactless mark: a dot and three widening arcs, drawn, not a font glyph."""
    g = [f'<circle cx="{cx - s*0.42:.3f}" cy="{cy:.3f}" r="{s*0.07:.3f}" fill="{color}"/>']
    for k, rr in enumerate((0.22, 0.42, 0.62)):
        r_ = s * rr; x0 = cx - s * 0.42
        a = 0.95  # half-angle (rad)
        import math
        sx, sy = x0 + r_ * math.cos(-a), cy + r_ * math.sin(-a)
        ex, ey = x0 + r_ * math.cos(a), cy + r_ * math.sin(a)
        g.append(f'<path d="M{sx:.3f} {sy:.3f}A{r_:.3f} {r_:.3f} 0 0 1 {ex:.3f} {ey:.3f}" fill="none" stroke="{color}" stroke-width="{sw}" stroke-linecap="round"/>')
    return "".join(g)

# ---------------------------------------------------------------- the faces (face coords: 0..100 x 0..150)
NFC_SPOT = (CX, 117.0)   # where the phone taps: a 20 mm round NTAG213 sticker sits right behind it, in a 23 mm ring

def front_face(table, url):
    lg, lh = logo(CX, 12.0, 44.0)
    QS, QY = 40.0, 49.0
    code, info = qr(url, CX - QS / 2, QY, QS)
    y = QY + QS + 4.5            # bottom of the frame
    g = [lg, frame(CX - QS / 2, QY, QS), code,
         t(CX, y + 8.0, "SCAN TO ORDER", 3.0, ls=0.22, fill=C["ink"]),
         ar(CX, y + 13.8, "اطلب من مكانك، وإحنا نجيبهولك", 2.75)]
    if CFG.get("nfc"):
        nx, ny = NFC_SPOT
        g += [tap_icon(nx - 13.2, ny + 1.6, 5.2),
              t(nx + 3.2, ny + 0.2, "OR TAP YOUR PHONE", 1.75, fam="Inter", w=500, ls=0.24),
              ar(nx + 3.2, ny + 3.9, "أو قرّب موبايلك هنا", 2.1)]
    g += [f'<line x1="{CX-8}" y1="126.5" x2="{CX+8}" y2="126.5" stroke="{C["taupe"]}" stroke-width=".35"/>',
          t(CX, 133.0, "TABLE", 1.9, fam="Inter", w=500, ls=0.42, fill=C["taupe"]),
          t(CX, 139.2 - 0.0, table, 6.4, w=500, ls=0.04, fill=C["ink"])]
    assert 139.2 <= FACE - CLEAR, "ink too close to the bend"
    return "".join(g), [info]

def back_face(table, url):
    """What the other side of the table sees. The NFC sticker hides behind a printed ring."""
    lg, lh = logo(CX, 10.0, 30.0)
    QS, QY = 36.0, 49.0
    code, info = qr(url, CX - QS / 2, QY, QS)
    y = QY + QS + 4.5
    g = [lg, t(CX, 36.0, "HOW WAS IT?", 3.4, ls=0.18, fill=C["ink"]), ar(CX, 41.5, "قولنا رأيك", 2.9),
         frame(CX - QS / 2, QY, QS), code,
         t(CX, y + 7.0, "SCAN TO RATE YOUR VISIT", 2.2, ls=0.22, fill=C["ink"]),
         t(CX, y + 11.2, "Ten seconds. We read every single one.", 1.8, fam="Inter", w=400)]
    if CFG.get("nfc"): g.append(nfc_ring())   # the round NFC sticker goes inside this ring
    g += [t(CX, 133.0, "TABLE", 1.9, fam="Inter", w=500, ls=0.42, fill=C["taupe"]),
          t(CX, 139.2, table, 6.4, w=500, ls=0.04, fill=C["ink"])]
    return "".join(g), [info]

def page(outline_d, size, body, proof_extra=""):
    w, h = size[0] + 2 * MARGIN, size[1] + 2 * MARGIN
    html = f"""<!doctype html><meta charset=utf-8><style>{FONT_CSS}
html,body{{margin:0;background:transparent}} svg{{display:block}} .cut{{display:none}} body.proof .cut{{display:inline}}</style><body>
<svg xmlns="http://www.w3.org/2000/svg" width="{w:.3f}mm" height="{h:.3f}mm" viewBox="{-MARGIN} {-MARGIN} {w:.3f} {h:.3f}">
<path d="{outline_d}" fill="#ffffff"/>{body}
<g class="cut"><path d="{outline_d}" fill="none" stroke="#ff00ff" stroke-width=".25"/>{proof_extra}</g></svg></body>"""
    return html, dict(w_mm=w, h_mm=h, x0=-MARGIN, y0=-MARGIN)

BEND_PROOF = (f'<line x1="0" y1="{FACE}" x2="{W}" y2="{FACE}" stroke="#00a0ff" stroke-width=".3" stroke-dasharray="2 1.2"/>'
              f'<rect x="0" y="{FACE-CLEAR}" width="{W}" height="{2*CLEAR}" fill="#00a0ff" fill-opacity=".07"/>'
              f'<text x="{W-2}" y="{FACE-1.2}" font-family="Inter" font-size="2" fill="#00a0ff" text-anchor="end">BEND 100° · foot goes back</text>')

def nfc_ring():
    nx, ny = NFC_SPOT  # on the back the sticker is centred under the front's tap line
    return f'<circle cx="{nx:.3f}" cy="{ny:.3f}" r="11.5" fill="none" stroke="{C["taupe"]}" stroke-width=".3" stroke-dasharray="1 1"/>'

def write_table(table):
    d_ = f"{OUT}/tables/table-{table}"; os.makedirs(f"{d_}/html", exist_ok=True)
    jobs, qrs = [], []
    fb, fq = front_face(table, CFG["order_url"].format(table=table))
    bb, bq = back_face(table, CFG["rate_url"].format(table=table))
    for name, outline, size, body, q, extra in [
        ("1-FRONT-order", FACE_D, (W, FACE), fb, fq, ""),
        ("2-BACK-rate_optional", FACE_D, (W, FACE), bb, bq, ""),
        ("3-FLAT-front_print-side", FLAT_D, (W, FACE + FOOT), fb, [], BEND_PROOF),
        ("4-FLAT-back_optional", FLAT_D, (W, FACE + FOOT), bb, [], BEND_PROOF),
    ]:
        html, meta = page(outline, size, body, extra)
        f = f"{d_}/html/{name}.html"; open(f, "w").write(html)
        jobs.append(dict(name=name, html=f, out=d_, **meta))
        for qq in q:
            qrs.append(dict(qq, face=name.split("-")[1].lower(), file=f"{d_}/png/{name}.png",
                            x_mm=qq["x"] + MARGIN, y_mm=qq["y"] + MARGIN, page_w_mm=meta["w_mm"]))
    return jobs, qrs

def cut_files():
    import ezdxf, math
    cd = f"{OUT}/cut"; os.makedirs(cd, exist_ok=True)
    note = ("3 mm white acrylic. Cut the outline (red). Do NOT cut the blue line: it is the bend, "
            f"{FACE:.0f} mm from the top. Heat-bend to 100 degrees inside, foot to the back, print side out.")
    open(f"{cd}/LEAN-blank_3mm.svg", "w").write(
        f'<svg xmlns="http://www.w3.org/2000/svg" width="{W+2}mm" height="{FACE+FOOT+2}mm" viewBox="-1 -1 {W+2} {FACE+FOOT+2}">'
        f'<title>{note}</title><path d="{FLAT_D}" fill="none" stroke="#ff0000" stroke-width="0.05"/>'
        f'<line x1="0" y1="{FACE}" x2="{W}" y2="{FACE}" stroke="#0000ff" stroke-width="0.05" stroke-dasharray="2 1"/></svg>')
    doc = ezdxf.new("R2010", setup=False); doc.units = ezdxf.units.MM
    doc.layers.add("CUT", color=1); doc.layers.add("BEND_do_not_cut", color=5); msp = doc.modelspace()
    H = FACE + FOOT
    # outline, y up in DXF; arcs as polyline bulges (bulge = tan(90deg/4))
    b = math.tan(math.radians(90) / 4)
    pts = [(R, H, 0), (W - R, H, b), (W, H - R, 0), (W, R, b), (W - R, 0, 0), (R, 0, b), (0, R, 0), (0, H - R, b)]
    msp.add_lwpolyline([(x, y, 0, 0, bb) for x, y, bb in pts], format="xyseb", close=True, dxfattribs={"layer": "CUT"})
    msp.add_line((0, FOOT), (W, FOOT), dxfattribs={"layer": "BEND_do_not_cut"})
    doc.saveas(f"{cd}/LEAN-blank_3mm.dxf")
    # a sheet: 12 blanks, 6 x 2, 4 mm apart
    gap, cols, rows = 4.0, 6, 2
    doc = ezdxf.new("R2010", setup=False); doc.units = ezdxf.units.MM
    doc.layers.add("CUT", color=1); doc.layers.add("BEND_do_not_cut", color=5); msp = doc.modelspace()
    for i in range(cols):
        for j in range(rows):
            ox, oy = gap + i * (W + gap), gap + j * (H + gap)
            msp.add_lwpolyline([(x + ox, y + oy, 0, 0, bb) for x, y, bb in pts], format="xyseb", close=True, dxfattribs={"layer": "CUT"})
            msp.add_line((ox, oy + FOOT), (ox + W, oy + FOOT), dxfattribs={"layer": "BEND_do_not_cut"})
    sw, sh = gap + cols * (W + gap), gap + rows * (H + gap)
    doc.saveas(f"{cd}/SHEET-3mm_12-signs.dxf")
    return dict(blank=[W, H], sheet_12=[round(sw), round(sh)])

if __name__ == "__main__":
    tables = sys.argv[1:] or CFG["tables"]
    jobs, qrs = [], []
    for tb in tables:
        j, q = write_table(tb); jobs += j; qrs += q
    info = cut_files()
    json.dump(dict(jobs=jobs, qrs=qrs), open(f"{OUT}/_manifest.json", "w"), indent=1)
    print(json.dumps(info)); print(len(jobs), "pages")
