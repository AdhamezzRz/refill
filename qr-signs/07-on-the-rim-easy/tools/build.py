"""ON THE RIM · EASY: print faces (front + back) for every table, and the cut files.

Usage: python3 tools/build.py [table ...]      (default: every table in config.json)
"""
import base64, json, os, sys
import segno
from shapely import affinity
from shapely.geometry import LineString, box
from shapely.ops import unary_union
from geom import *
from svgutil import d
from lineart import lines_path

CFG = json.load(open(f"{ROOT}/config.json"))
FONTS = f"{ROOT}/../source/fonts"
OUT = f"{ROOT}/build"
C = dict(plaster="#F3EFE6", taupe="#A39077", espresso="#352317", ink="#0D0D0D")
MARGIN = 4.0
P = parts()
PLATE = P["plate"]
SX = PLATE.bounds[0] + PLATE.bounds[2]               # mirror axis * 2 (back face is seen mirrored)
mir = lambda g: affinity.scale(g, -1, 1, origin=(SX / 2, 0))
LINES = lines_path(P["fig_info"])
CX, CY = R, P["cup_cy"]                              # cup body centre (x) and where the round bottom starts

def b64(p): return base64.b64encode(open(p, "rb").read()).decode()
FONT_CSS = "".join(
    f"@font-face{{font-family:'{fam}';font-weight:{w};src:url(data:font/ttf;base64,{b64(f'{FONTS}/{fn}')})}}"
    for fam, w, fn in [("Montserrat", 500, "Montserrat-500.ttf"), ("Montserrat", 600, "Montserrat-600.ttf"),
                       ("Inter", 400, "Inter-400.ttf"), ("Inter", 500, "Inter-500.ttf"),
                       ("Alexandria", 400, "Alexandria-400.ttf"), ("Alexandria", 600, "Alexandria-600.ttf")])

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
    return f'<path d="{"".join(dd)}" fill="{color}" shape-rendering="crispEdges"/>', dict(url=url, x=x, y=y, size=size, modules=n, version=q.version)

def corners(x, y, s, gap=3.0, arm=4.0, sw=0.45):
    a, b = x - gap, x + s + gap; c_, e = y - gap, y + s + gap
    p = (f"M{a} {c_+arm}V{c_}H{a+arm} M{b-arm} {c_}H{b}V{c_+arm} M{b} {e-arm}V{e}H{b-arm} M{a+arm} {e}H{a}V{e-arm}")
    return f'<path d="{p}" fill="none" stroke="{C["espresso"]}" stroke-width="{sw}"/>'

def lid_label(mask, text, size=3.6, ls=0.55):
    """Centre a word on the longest free stretch of the lid band (clear of steam and of him)."""
    lid_mid = LineString([(-LID_L, LID_T / 2), (P["lid_x1"], LID_T / 2)])
    free = lid_mid.difference(mask.buffer(2.0))
    seg = max(getattr(free, "geoms", [free]), key=lambda s: s.length)
    x0, _, x1, _ = seg.bounds
    return t((x0 + x1) / 2, LID_T / 2 + size * 0.36, text, size, ls=ls, fill=C["ink"]), (x0, x1)

def front_face(table, url):
    code, info = qr(url, CX - 20, 13.0, 40.0)
    word, span = lid_label(unary_union([P["steam"], P["fig"]]), "REFILL")
    inside = PLATE.buffer(-1.2, join_style=1)        # print never reaches the (rounded) cut edge
    inner = P["fig"].buffer(-1.45, join_style=1).intersection(PLATE.buffer(-1.45, join_style=1))
    ring = P["fig"].buffer(-1.2, join_style=1).intersection(inside)
    g = [word, code, corners(CX - 20, 13.0, 40.0),
         t(CX, 61.0, "SCAN TO ORDER", 2.5, ls=0.3),
         ar(CX, 66.6, "اطلب من مكانك، وإحنا نجيبهولك", 2.7),
         t(CX, 69.6, "TABLE", 1.5, fam="Inter", w=500, ls=0.35, fill=C["taupe"]),
         t(CX, 76.2, table, 6.4, w=500, fill=C["ink"]),
         f'<clipPath id="fg"><path d="{d(inner)}"/></clipPath>',
         f'<path d="{LINES}" fill="{C["espresso"]}" fill-rule="evenodd" clip-path="url(#fg)"/>',
         f'<path d="{d(ring)}" fill="none" stroke="{C["espresso"]}" stroke-width=".55" stroke-linejoin="round"/>']
    return "".join(g), [info]

def back_face(table, url):
    """Seen from behind, so everything is laid out on the mirrored outline. He is a solid espresso shadow."""
    cx = SX - CX
    code, info = qr(url, cx - 20, 22.0, 40.0)
    # the lid band is not symmetric, so find the free stretch on the mirrored band
    lid_mid = LineString([(SX - P["lid_x1"], LID_T / 2), (SX + LID_L, LID_T / 2)])
    free = lid_mid.difference(mir(unary_union([P["steam"], P["fig"]])).buffer(2.0))
    seg = max(getattr(free, "geoms", [free]), key=lambda s: s.length); x0, _, x1, _ = seg.bounds
    g = [t((x0 + x1) / 2, LID_T / 2 + 3.6 * 0.36, "REFILL", 3.6, ls=0.55, fill=C["ink"]),
         t(cx, 14.2, "HOW WAS IT?", 3.1, ls=0.18),
         ar(cx, 19.4, "قولنا رأيك", 2.8),
         code,
         t(cx, 66.6, "SCAN TO RATE YOUR VISIT", 2.0, ls=0.22),
         t(cx, 70.6, "Ten seconds. We read every single one.", 1.75, fam="Inter", w=400),
         t(cx, 75.8, f"TABLE {table}", 2.4, w=500, ls=0.3, fill=C["ink"]),
         f'<path d="{d(mir(P["fig"].buffer(-1.2, join_style=1).intersection(PLATE.buffer(-1.2, join_style=1))))}" fill="{C["espresso"]}"/>']
    return "".join(g), [info]

def page(outline, body):
    x0, y0, x1, y1 = outline.bounds
    w, h = x1 - x0 + 2 * MARGIN, y1 - y0 + 2 * MARGIN
    cut = d(outline)
    html = f"""<!doctype html><meta charset=utf-8><style>{FONT_CSS}
html,body{{margin:0;background:transparent}} svg{{display:block}} .cut{{display:none}} body.proof .cut{{display:inline}}</style><body>
<svg xmlns="http://www.w3.org/2000/svg" width="{w:.3f}mm" height="{h:.3f}mm" viewBox="{x0-MARGIN:.3f} {y0-MARGIN:.3f} {w:.3f} {h:.3f}">
<path d="{cut}" fill="#ffffff" fill-rule="evenodd"/>{body}
<path class="cut" d="{cut}" fill="none" stroke="#ff00ff" stroke-width=".25" fill-rule="evenodd"/></svg></body>"""
    return html, dict(w_mm=w, h_mm=h, x0=x0 - MARGIN, y0=y0 - MARGIN)

def write_table(table):
    d_ = f"{OUT}/tables/table-{table}"; os.makedirs(f"{d_}/html", exist_ok=True)
    jobs, qrs = [], []
    for name, outline, (body, q) in [
        ("1-FRONT-order", PLATE, front_face(table, CFG["order_url"].format(table=table))),
        ("2-BACK-rate_optional", mir(PLATE), back_face(table, CFG["rate_url"].format(table=table))),
    ]:
        html, meta = page(outline, body)
        f = f"{d_}/html/{name}.html"; open(f, "w").write(html)
        jobs.append(dict(name=name, html=f, out=d_, **meta))
        for qq in q:
            qrs.append(dict(qq, face=name.split("-")[1].lower(), file=f"{d_}/png/{name}.png",
                            x_mm=qq["x"] - meta["x0"], y_mm=qq["y"] - meta["y0"], page_w_mm=meta["w_mm"]))
    return jobs, qrs

def cut_files():
    import ezdxf
    cd = f"{OUT}/cut"; os.makedirs(cd, exist_ok=True)
    B = P["B"]
    items = [("A-sign_5mm", PLATE, 1, "5 mm white. The sign: cup, saucer, lid, him and the steam word. Slot up from the bottom."),
             ("B-foot_5mm", B, 1, "5 mm white. The foot: low arch, slot down from the top. Slides onto A at 90 degrees."),
             ("STICKER_front_contour-cut", PLATE.buffer(-1.0, join_style=1), 1, "Contour for a printed vinyl sticker of the front face, 1 mm inside the acrylic edge.")]
    def dxf(geoms, path):
        doc = ezdxf.new("R2010", setup=False); doc.units = ezdxf.units.MM; doc.layers.add("CUT", color=1); msp = doc.modelspace()
        for g in geoms:
            for p in getattr(g, "geoms", [g]):
                for ring in [p.exterior, *p.interiors]:
                    msp.add_lwpolyline([(x, -y) for x, y in ring.coords], close=True, dxfattribs={"layer": "CUT"})
        doc.saveas(path)
    for name, g, n, note in items:
        x0, y0, x1, y1 = g.bounds
        col = "#0000ff" if name.startswith("STICKER") else "#ff0000"
        open(f"{cd}/{name}.svg", "w").write(
            f'<svg xmlns="http://www.w3.org/2000/svg" width="{x1-x0+2:.3f}mm" height="{y1-y0+2:.3f}mm" viewBox="{x0-1:.3f} {y0-1:.3f} {x1-x0+2:.3f} {y1-y0+2:.3f}">'
            f'<title>{name}: {note} Qty {n}.</title><path d="{d(g)}" fill="none" stroke="{col}" stroke-width="0.05" fill-rule="evenodd"/></svg>')
        dxf([g], f"{cd}/{name}.dxf")
    # one sign on a sheet: A, and B tucked to its right, bottom-aligned
    gap = 6.0
    place = lambda g, x, y: affinity.translate(g, x - g.bounds[0], y - g.bounds[1])
    a = place(PLATE, gap, gap)
    b = place(B, a.bounds[2] + gap, a.bounds[3] - (B.bounds[3] - B.bounds[1]))
    assert a.distance(b) >= gap - 0.01, "sheet parts overlap"
    allp = [a, b]
    u = unary_union(allp); sw, sh = u.bounds[2] + gap, u.bounds[3] + gap
    open(f"{cd}/SHEET-5mm_one-sign.svg", "w").write(
        f'<svg xmlns="http://www.w3.org/2000/svg" width="{sw:.1f}mm" height="{sh:.1f}mm" viewBox="0 0 {sw:.2f} {sh:.2f}">'
        f'<title>One sign on 5 mm white acrylic, {sw:.0f} x {sh:.0f} mm. Red: cut.</title>'
        + "".join(f'<path d="{d(g)}" fill="none" stroke="#ff0000" stroke-width="0.1" fill-rule="evenodd"/>' for g in allp) + "</svg>")
    dxf(allp, f"{cd}/SHEET-5mm_one-sign.dxf")
    return dict(sheet_5mm=[round(sw), round(sh)], parts=[(n, round(g.bounds[2] - g.bounds[0], 1), round(g.bounds[3] - g.bounds[1], 1), q) for n, g, q, _ in items])

if __name__ == "__main__":
    print(checks(P))
    tables = sys.argv[1:] or CFG["tables"]
    jobs, qrs = [], []
    for tb in tables:
        j, q = write_table(tb); jobs += j; qrs += q
    info = cut_files()
    json.dump(dict(jobs=jobs, qrs=qrs), open(f"{OUT}/_manifest.json", "w"), indent=1)
    print(json.dumps(info)); print(len(jobs), "faces")
