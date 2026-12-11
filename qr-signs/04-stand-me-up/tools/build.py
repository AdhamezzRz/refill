"""STAND ME UP: print faces and cut files for every table.

Writes, per table, the four printed faces as HTML (true millimetres) for tools/render.js, and once, the cut
files for every part (SVG + DXF) plus a nested laser sheet.

Usage: python3 tools/build.py [table ...]      (default: every table in config.json)
"""
import base64, json, os, sys
import segno
from shapely import affinity
from shapely.geometry import box
from shapely.ops import unary_union
from geom import *
from svgutil import d
from lineart import lines_path

CFG = json.load(open(f"{ROOT}/config.json"))
FONTS = f"{ROOT}/../source/fonts"
OUT = f"{ROOT}/build"
C = dict(plaster="#F3EFE6", greige="#C2B1A2", taupe="#A39077", olive="#5C6050", espresso="#352317", ink="#0D0D0D")
MARGIN = 4.0          # paper around each part in the print files
P = parts()
LINES = lines_path()

def b64(p): return base64.b64encode(open(p, "rb").read()).decode()
FONT_CSS = "".join(
    f"@font-face{{font-family:'{fam}';font-weight:{w};src:url(data:font/ttf;base64,{b64(f'{FONTS}/{fn}')})}}"
    for fam, w, fn in [("Montserrat", 500, "Montserrat-500.ttf"), ("Montserrat", 600, "Montserrat-600.ttf"),
                       ("Inter", 400, "Inter-400.ttf"), ("Inter", 500, "Inter-500.ttf"),
                       ("Alexandria", 400, "Alexandria-400.ttf"), ("Alexandria", 600, "Alexandria-600.ttf")])

def t(x, y, s, size, fam="Montserrat", w=600, fill=C["espresso"], ls=0, anchor="middle"):
    dx = size * ls / 2 if (anchor == "middle" and ls) else 0
    return (f'<text x="{x+dx:.3f}" y="{y:.3f}" font-family="{fam}" font-weight="{w}" font-size="{size}" fill="{fill}" '
            f'text-anchor="{anchor}" letter-spacing="{ls}em">{s}</text>')

def ar(x, y, s, size, fill=C["espresso"], w=400):
    return (f'<text x="{x:.3f}" y="{y:.3f}" font-family="Alexandria" font-weight="{w}" font-size="{size}" fill="{fill}" '
            f'text-anchor="middle" direction="rtl" unicode-bidi="plaintext">{s}</text>')

def qr(url, x, y, size, color=C["espresso"]):
    q = segno.make(url, error="h", boost_error=False)
    n = q.symbol_size(border=0)[0]; m = size / n
    rows = list(q.matrix)
    dd = []
    for r, row in enumerate(rows):
        c = 0
        while c < n:
            if row[c]:
                c0 = c
                while c < n and row[c]: c += 1
                dd.append(f"M{x+c0*m:.3f} {y+r*m:.3f}h{(c-c0)*m:.3f}v{m:.3f}h{-(c-c0)*m:.3f}Z")
            else:
                c += 1
    return f'<path d="{"".join(dd)}" fill="{color}" shape-rendering="crispEdges"/>', dict(url=url, x=x, y=y, size=size, modules=n, version=q.version)

def cup_icon(cx, top, w, color, sw=None):
    """The REFILL cup icon (favicon geometry: lid 34, cup 25 wide, 22 tall, gap 10.5, in a 34-unit width)."""
    u = w / 34.0; sw = sw or 4.2 * u
    x0 = cx - 17 * u
    lid = f'<path d="M{x0:.3f} {top:.3f}H{x0+34*u:.3f}"/>'
    cx0, cy0, r = x0 + 4.5 * u, top + 10.5 * u, 12.5 * u
    body = f'<path d="M{cx0:.3f} {cy0:.3f}H{cx0+25*u:.3f}V{cy0+9.5*u:.3f}A{r:.3f} {r:.3f} 0 0 1 {cx0:.3f} {cy0+9.5*u:.3f}Z"/>'
    return f'<g fill="none" stroke="{color}" stroke-width="{sw:.3f}">{lid}{body}</g>'

# ------------------------------------------------------------------ the faces
COL = 83.0   # centre of the right-hand column on the plate

def front_face(table, url):
    """Front face of the front plate (what guests see). The pocket and bubble are holes."""
    code, info = qr(url, COL - 20, 40.0, 40.0)
    g = [
        t(COL, 12.2, "REFILL", 5.2, ls=0.6, fill=C["ink"]),
        t(COL, 17.4, "SPECIALTY COFFEE", 1.75, fam="Inter", w=500, ls=0.32, fill=C["espresso"]),
        # scan corners around the code
        *[f'<path d="{p}" fill="none" stroke="{C["ink"]}" stroke-width=".55" stroke-linecap="square"/>' for p in (
            f"M{COL-23.5} 41.5V36.5H{COL-18.5}", f"M{COL+18.5} 36.5H{COL+23.5}V41.5",
            f"M{COL-23.5} 78.5V83.5H{COL-18.5}", f"M{COL+18.5} 83.5H{COL+23.5}V78.5")],
        code,
        t(COL, 91.2, "SCAN TO ORDER", 3.05, ls=0.2, fill=C["ink"]),
        ar(COL, 98.0, "اطلب من مكانك، وإحنا نجيبهولك", 2.75),
        f'<line x1="{COL-9}" y1="103" x2="{COL+9}" y2="103" stroke="{C["taupe"]}" stroke-width=".35"/>',
        t(COL, 110.4, "NEED ME?", 2.9, ls=0.2, fill=C["ink"]),
        t(COL, 115.6, "Lift me out and", 2.55, fam="Inter", w=400, fill=C["espresso"]),
        t(COL, 119.4, "stand me on the lid.", 2.55, fam="Inter", w=400, fill=C["espresso"]),
        ar(COL, 125.4, "محتاجني؟ وقّفني فوق الغطا", 2.6),
        t(COL, 136.2, "TABLE", 2.1, fam="Inter", w=500, ls=0.42, fill=C["taupe"]),
        t(COL, 155.0, table, 17.5, w=500, ls=0.02, fill=C["ink"]),
    ]
    return "".join(g), [dict(info, face="front")]

def reveal_face():
    """Front face of the backing plate. Only the pocket and the bubble show; the rest is under the front plate."""
    pocket = P["figure_on_plate"].buffer(1.4, join_style=1)
    bub = P["bubble"].buffer(1.4, join_style=1)
    fx0, fy0, fx1, fy1 = P["figure_on_plate"].bounds
    cx = P["sil_on_plate"].intersection(box(0, fy0 + 28, W, fy0 + 60)).centroid.x
    bx0, by0, bx1, by1 = P["bubble"].bounds
    clip = f'<clipPath id="pk"><path d="{d(pocket)}"/></clipPath>'
    words = (f'<g clip-path="url(#pk)">'
             f'{t(cx, fy0 + 42.5, "ON", 7.6, fill=C["plaster"], ls=0.04)}'
             f'{t(cx, fy0 + 51.5, "MY", 7.6, fill=C["plaster"], ls=0.04)}'
             f'{t(cx, fy0 + 60.5, "WAY", 7.6, fill=C["plaster"], ls=0.04)}'
             f'{ar(cx, fy0 + 70.5, "جايلك", 5.2, fill=C["plaster"], w=600)}'
             f'<path d="M{cx-1.6:.2f} {fy0+82:.2f}L{cx:.2f} {fy0+79.6:.2f}L{cx+1.6:.2f} {fy0+82:.2f}" fill="none" stroke="{C["plaster"]}" stroke-width=".7" stroke-linecap="round" stroke-linejoin="round"/>'
             f'</g>')
    bubble_word = t((bx0 + bx1) / 2 + 1.6, (by0 + by1) / 2 + 1.6, "Refill?", 4.3, fill=C["plaster"])
    return (f'{clip}<path d="{d(pocket.union(bub))}" fill="{C["espresso"]}"/>{words}{bubble_word}'), []

def back_face(table, url):
    """Back face of the backing plate, as seen from behind. The plate is symmetric, so no mirroring is needed."""
    code, info = qr(url, W / 2 - 21, 52.0, 42.0)
    g = [
        cup_icon(W / 2, 14.0, 13.0, C["espresso"]),
        t(W / 2, 40.5, "HOW WAS IT?", 4.6, ls=0.16, fill=C["ink"]),
        ar(W / 2, 47.5, "قولنا رأيك", 3.6),
        code,
        t(W / 2, 103.0, "SCAN TO RATE YOUR VISIT", 2.6, ls=0.18, fill=C["ink"]),
        t(W / 2, 108.4, "Ten seconds. We read every single one.", 2.15, fam="Inter", fill=C["espresso"], w=400),
        f'<line x1="{W/2-9}" y1="114" x2="{W/2+9}" y2="114" stroke="{C["taupe"]}" stroke-width=".35"/>',
        t(W / 2, 123.0, "REFILL", 4.0, ls=0.6, fill=C["ink"]),
        t(W / 2, 128.0, "EL SHOROUK · NEW CAIRO", 1.7, fam="Inter", w=500, ls=0.3, fill=C["espresso"]),
        t(W / 2, 140.0, "TABLE", 2.0, fam="Inter", w=500, ls=0.42, fill=C["taupe"]),
        t(W / 2, 156.5, table, 14.0, w=500, fill=C["ink"]),
    ]
    return "".join(g), [dict(info, face="back")]

def figure_face():
    """Front face of the figure: his drawing plus a clean outline 1.25 mm inside the cut edge.
    The drawing's own outer line is dropped (it sat on the cut), so print never has to meet the edge."""
    sil = P["info"]["sil"]
    inner = sil.buffer(-1.45, join_style=1)
    ring = sil.buffer(-1.25, join_style=1)
    return (f'<clipPath id="fg"><path d="{d(inner)}"/></clipPath>'
            f'<path d="{LINES}" fill="{C["espresso"]}" fill-rule="evenodd" clip-path="url(#fg)"/>'
            f'<path d="{d(ring)}" fill="none" stroke="{C["espresso"]}" stroke-width=".62" stroke-linejoin="round"/>'), []

# ------------------------------------------------------------------ files
def page(name, geom_outline, body, mirror=False):
    """HTML at true size: part bbox + MARGIN. The cut line (magenta hairline) only shows in proofs."""
    x0, y0, x1, y1 = geom_outline.bounds
    w, h = x1 - x0 + 2 * MARGIN, y1 - y0 + 2 * MARGIN
    vb = f"{x0-MARGIN:.3f} {y0-MARGIN:.3f} {w:.3f} {h:.3f}"
    inner = body if not mirror else f'<g transform="translate({x0+x1:.3f} 0) scale(-1 1)">{body}</g>'
    cut = d(geom_outline if not mirror else affinity.scale(geom_outline, -1, 1, origin=((x0+x1)/2, 0)))
    html = f"""<!doctype html><meta charset=utf-8><style>{FONT_CSS}
html,body{{margin:0;background:transparent}} svg{{display:block}} .cut{{display:none}} body.proof .cut{{display:inline}}
body.paper svg{{background:#fff}}</style><body>
<svg xmlns="http://www.w3.org/2000/svg" width="{w:.3f}mm" height="{h:.3f}mm" viewBox="{vb}">
<path d="{cut}" fill="#ffffff" fill-rule="evenodd" class="sheet"/>{inner}
<path class="cut" d="{cut}" fill="none" stroke="#ff00ff" stroke-width=".25" fill-rule="evenodd"/></svg></body>"""
    return html, dict(w_mm=w, h_mm=h, x0=x0 - MARGIN, y0=y0 - MARGIN)

def write_table(table):
    d_ = f"{OUT}/tables/table-{table}"; os.makedirs(f"{d_}/html", exist_ok=True)
    jobs, qrs = [], []
    order, rate = CFG["order_url"].format(table=table), CFG["rate_url"].format(table=table)
    for name, outline, (body, q), mirror in [
        ("1-front-plate_FRONT", P["front"], front_face(table, order), False),
        ("2-backing_FRONT-reveal", P["backing"], reveal_face(), False),
        ("3-backing_BACK-rate", P["backing"], back_face(table, rate), False),
        ("4-figure_FRONT", P["figure"], figure_face(), False),
    ]:
        html, meta = page(name, outline, body, mirror)
        f = f"{d_}/html/{name}.html"; open(f, "w").write(html)
        jobs.append(dict(name=name, html=f, out=d_, **meta))
        for qq in q:
            # QR position in the face's own pixel frame (mirror for the back)
            x = qq["x"] if not mirror else (P["backing"].bounds[0] + P["backing"].bounds[2]) - qq["x"] - qq["size"]
            qrs.append(dict(qq, file=f"{d_}/png/{name}.png", x_mm=x - meta["x0"], y_mm=qq["y"] - meta["y0"], page_w_mm=meta["w_mm"]))
    return jobs, qrs

# ---- cut files: SVG (mm) and DXF, one per part, plus a nested sheet per thickness
def cut_files():
    import ezdxf
    cd = f"{OUT}/cut"; os.makedirs(cd, exist_ok=True)
    base_solid = P["base"]
    items = [
        ("A-front-plate_5mm", P["front"], 1, "5 mm white. The figure is the piece that drops out of this plate: keep it."),
        ("B-backing-plate_3mm", P["backing"], 1, "3 mm white. Glue behind A, edges flush."),
        ("C-figure_5mm_press-fit", P["figure"].buffer(FIG_FIT, join_style=1), 1,
         f"5 mm white, cut on its own (offcut is fine). Grown {FIG_FIT} mm (about one kerf) so it press-fits A's pocket and cannot tip out. The piece that drops out of A is the spare."),
        ("D-lid_5mm", P["lid"], 1, "5 mm white. Slides over the two tabs on top of A+B; glue."),
        ("E-base-top_5mm", P["base_top"], 2, "5 mm white, cut 2. Layers 1-2 of the base (with the foot slot)."),
        ("F-base-bottom_5mm", base_solid, 2, "5 mm white, cut 2. Layers 3-4 of the base."),
    ]
    for name, g, n, note in items:
        x0, y0, x1, y1 = g.bounds
        svg = (f'<svg xmlns="http://www.w3.org/2000/svg" width="{x1-x0+2:.3f}mm" height="{y1-y0+2:.3f}mm" '
               f'viewBox="{x0-1:.3f} {y0-1:.3f} {x1-x0+2:.3f} {y1-y0+2:.3f}"><title>{name}: {note} Qty {n}.</title>'
               f'<path d="{d(g)}" fill="none" stroke="#ff0000" stroke-width="0.05" fill-rule="evenodd"/></svg>')
        open(f"{cd}/{name}.svg", "w").write(svg)
        doc = ezdxf.new("R2010", setup=False); doc.units = ezdxf.units.MM
        doc.layers.add("CUT", color=1); msp = doc.modelspace()
        polys = g.geoms if hasattr(g, "geoms") else [g]
        for p in polys:
            for ring in [p.exterior, *p.interiors]:
                msp.add_lwpolyline([(x, -y) for x, y in ring.coords], close=True, dxfattribs={"layer": "CUT"})
        doc.saveas(f"{cd}/{name}.dxf")
    # fit test: three figures grown by different amounts, left to right; keep the one that pushes in by thumb
    ft, x = [], 0.0
    doc = ezdxf.new("R2010", setup=False); doc.units = ezdxf.units.MM
    doc.layers.add("CUT", color=1); doc.layers.add("NOTE_DO_NOT_CUT", color=5); msp = doc.modelspace()
    for off in FIG_FIT_TEST:
        fg = affinity.translate(P["figure"].buffer(off, join_style=1), x - P["figure"].bounds[0], 0); ft.append((off, fg))
        for ring in [fg.exterior, *fg.interiors]:
            msp.add_lwpolyline([(px, -py) for px, py in ring.coords], close=True, dxfattribs={"layer": "CUT"})
        msp.add_text(f"+{off:.2f}", height=3, dxfattribs={"layer": "NOTE_DO_NOT_CUT"}).set_placement((fg.bounds[0], -fg.bounds[3] - 6))
        x = fg.bounds[2] + 6
    doc.saveas(f"{cd}/C-figure_fit-test.dxf")
    fx0, fy0, fx1, fy1 = unary_union([f for _, f in ft]).bounds
    open(f"{cd}/C-figure_fit-test.svg", "w").write(
        f'<svg xmlns="http://www.w3.org/2000/svg" width="{fx1-fx0+2:.2f}mm" height="{fy1-fy0+12:.2f}mm" viewBox="{fx0-1:.2f} {fy0-1:.2f} {fx1-fx0+2:.2f} {fy1-fy0+12:.2f}">'
        f'<title>Fit test, 5 mm: figures grown {", ".join(f"+{o:.2f}" for o, _ in ft)} mm, left to right. Red: cut. Blue text: do not cut.</title>'
        + "".join(f'<path d="{d(f)}" fill="none" stroke="#ff0000" stroke-width="0.05"/><text x="{f.bounds[0]:.2f}" y="{fy1+8:.2f}" font-size="4" fill="#0000ff" font-family="sans-serif">+{o:.2f}</text>' for o, f in ft)
        + '</svg>')
    # nested 5 mm sheet for one complete sign (A with the spare figure inside, C press-fit, D, E x2, F x2)
    gap = 4.0
    sheet = []
    def place(g, x, y):
        gx0, gy0, _, _ = g.bounds; return affinity.translate(g, x - gx0, y - gy0)
    a = place(P["front"], gap, gap); c = place(P["figure"], gap + P["figure_on_plate"].bounds[0] - P["front"].bounds[0], gap + P["figure_on_plate"].bounds[1] - P["front"].bounds[1])
    dlid = place(P["lid"], gap, a.bounds[3] + gap)
    ax1 = max(a.bounds[2], dlid.bounds[2]) + gap   # base column clears both the plate and the (wider) lid
    e1 = place(P["base_top"], ax1, gap); e2 = place(P["base_top"], ax1, e1.bounds[3] + gap)
    f1 = place(base_solid, ax1, e2.bounds[3] + gap); f2 = place(base_solid, ax1, f1.bounds[3] + gap)
    cfit = affinity.rotate(P["figure"].buffer(FIG_FIT, join_style=1), 90, origin=(0, 0))
    cfit = place(cfit, gap, dlid.bounds[3] + gap)
    parts5 = [a, dlid, cfit, e1, e2, f1, f2]
    for i in range(len(parts5)):
        for j in range(i + 1, len(parts5)):
            assert parts5[i].distance(parts5[j]) >= gap - 0.01, f"sheet parts {i} and {j} overlap"
    allp = unary_union(parts5)
    sw, sh = allp.bounds[2] + gap, allp.bounds[3] + gap
    body = "".join(f'<path d="{d(g)}" fill="none" stroke="#ff0000" stroke-width="0.1" fill-rule="evenodd"/>' for g in parts5)
    body += f'<path d="{d(c)}" fill="none" stroke="#0000ff" stroke-width="0.1" stroke-dasharray="1 1"/>'
    open(f"{cd}/SHEET-5mm_one-sign.svg", "w").write(
        f'<svg xmlns="http://www.w3.org/2000/svg" width="{sw:.1f}mm" height="{sh:.1f}mm" viewBox="0 0 {sw:.2f} {sh:.2f}">'
        f'<title>One sign on 5 mm white acrylic, {sw:.0f} x {sh:.0f} mm. Red: cut. Blue dashed: the pocket cut of A (cut once); the piece it frees is the spare figure.</title>{body}</svg>')
    doc = ezdxf.new("R2010", setup=False); doc.units = ezdxf.units.MM; doc.layers.add("CUT", color=1); msp = doc.modelspace()
    for g in parts5:
        for p in (g.geoms if hasattr(g, "geoms") else [g]):
            for ring in [p.exterior, *p.interiors]:
                msp.add_lwpolyline([(x, -y) for x, y in ring.coords], close=True, dxfattribs={"layer": "CUT"})
    doc.saveas(f"{cd}/SHEET-5mm_one-sign.dxf")
    return dict(sheet_5mm=[round(sw), round(sh)], parts=[(n, round(g.bounds[2]-g.bounds[0], 1), round(g.bounds[3]-g.bounds[1], 1), q) for n, g, q, _ in items])

if __name__ == "__main__":
    tables = sys.argv[1:] or CFG["tables"]
    jobs, qrs = [], []
    for tb in tables:
        j, q = write_table(tb); jobs += j; qrs += q
    info = cut_files()
    json.dump(dict(jobs=jobs, qrs=qrs), open(f"{OUT}/_manifest.json", "w"), indent=1)
    print(json.dumps(info, indent=1)); print(len(jobs), "faces")
