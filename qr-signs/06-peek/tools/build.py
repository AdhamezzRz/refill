"""PEEK: print faces for every table, and the cut files.

Faces: 1-FRONT-order (the one that matters) and 2-BACK-rate (optional: print it, or leave the back plain).
Usage: python3 tools/build.py [table ...]      (default: every table in config.json)
"""
import base64, json, os, sys
import cv2, potrace, segno
from shapely import affinity
from shapely.geometry import LineString, box
from shapely.ops import unary_union
from geom import *
from svgutil import d

CFG = json.load(open(f"{ROOT}/config.json"))
FONTS = f"{ROOT}/../source/fonts"
OUT = f"{ROOT}/build"
C = dict(taupe="#A39077", espresso="#352317", ink="#0D0D0D")
MARGIN = 4.0
P = parts()
A = P["A"]
SX = A.bounds[0] + A.bounds[2]
mir = lambda g: affinity.scale(g, -1, 1, origin=(SX / 2, 0))

def head_lines():
    k, ox, oy = (P["head_info"][q] for q in ("k", "ox", "oy"))
    L = cv2.imread(f"{ROOT}/source/head-lines.png", 0)
    L = cv2.GaussianBlur(cv2.resize(L, None, fx=3, fy=3, interpolation=cv2.INTER_CUBIC), (5, 5), 0)
    path = potrace.Bitmap(L > 110).trace(turdsize=12, turnpolicy=potrace.POTRACE_TURNPOLICY_MINORITY,
                                         alphamax=1.0, opticurve=True, opttolerance=0.3)   # dark lines on white
    f = lambda p: f"{p.x / 3 * k + ox:.3f} {p.y / 3 * k + oy:.3f}"
    out = []
    for c in path:
        out.append("M" + f(c.start_point))
        for s in c.segments:
            out.append(("L" + f(s.c) + " L" + f(s.end_point)) if s.is_corner else ("C" + f(s.c1) + " " + f(s.c2) + " " + f(s.end_point)))
        out.append("Z")
    return " ".join(out)
HEAD_LINES = head_lines()

def b64(p): return base64.b64encode(open(p, "rb").read()).decode()
FONT_CSS = "".join(
    f"@font-face{{font-family:'{fam}';font-weight:{w};src:url(data:font/ttf;base64,{b64(f'{FONTS}/{fn}')})}}"
    for fam, w, fn in [("Montserrat", 500, "Montserrat-500.ttf"), ("Montserrat", 600, "Montserrat-600.ttf"),
                       ("Inter", 400, "Inter-400.ttf"), ("Alexandria", 400, "Alexandria-400.ttf")])

def t(x, y, s, size, fam="Montserrat", w=600, fill=C["espresso"], ls=0):
    dx = size * ls / 2 if ls else 0
    return (f'<text x="{x+dx:.3f}" y="{y:.3f}" font-family="{fam}" font-weight="{w}" font-size="{size}" fill="{fill}" '
            f'text-anchor="middle" letter-spacing="{ls}em">{s}</text>')

def ar(x, y, s, size, fill=C["espresso"]):
    return (f'<text x="{x:.3f}" y="{y:.3f}" font-family="Alexandria" font-weight="400" font-size="{size}" fill="{fill}" '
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

def ld(g):
    """SVG path for lines (LineString / MultiLineString / mixed collections)."""
    parts = []
    for ln in getattr(g, "geoms", [g]):
        if ln.geom_type in ("LineString", "LinearRing") and len(ln.coords) > 1:
            parts.append("M" + " L".join(f"{x:.3f} {y:.3f}" for x, y in ln.coords))
        elif ln.geom_type.startswith("Multi") or ln.geom_type == "GeometryCollection":
            parts.append(ld(ln))
    return " ".join(parts)

def sline(g, w=0.45): return f'<path d="{ld(g)}" fill="none" stroke="{C["espresso"]}" stroke-width="{w}" stroke-linecap="round"/>'

def stroke(g, w=0.55): return f'<path d="{d(g)}" fill="none" stroke="{C["espresso"]}" stroke-width="{w}" stroke-linejoin="round"/>'

def hands_art():
    """Each hand: its outline inset from the cut, and four fingers curling over the front of the lid."""
    out = []
    for h in P["hands"]:
        x0, _, x1, _ = h.bounds; fw = (x1 - x0) / 4
        fingers = unary_union([LineString([(x0 + fw * (i + .5), -2.2), (x0 + fw * (i + .5), LID_T - 2.6)]).buffer(fw / 2 - 0.25, 32) for i in range(4)])
        out.append(stroke(unary_union([h.buffer(-1.2, join_style=1), fingers]).buffer(0)).replace('fill="none"', 'fill="#ffffff"'))
        out.append(sline(fingers.boundary.intersection(box(x0 - 1, 0.6, x1 + 1, LID_T))))
    return "".join(out)

def front_face(table, url):
    cx = R
    code, info = qr(url, cx - 20, 21.0, 40.0)
    hx0, hy0, hx1, hy1 = P["bubble_box"]
    inner = P["head"].buffer(-1.4, join_style=1)
    ring = P["head"].buffer(-1.2, join_style=1).boundary.intersection(box(-99, -99, 999, -0.2))
    lid = P["lid"].buffer(-1.2, join_style=1)
    g = [t(cx, 16.2, "REFILL", 4.4, ls=0.6, fill=C["ink"]), code,
         t(cx, 67.0, "SCAN TO ORDER", 2.6, ls=0.3),
         ar(cx, 72.6, "اطلب من مكانك، وإحنا نجيبهولك", 2.7),
         t(cx, 78.8, f"TABLE {table}", 2.6, w=500, ls=0.3, fill=C["ink"]),
         # him: head drawing clipped inside the cut, a clean outline down to the lid, then his hands
         f'<clipPath id="hd"><path d="{d(inner.intersection(box(-99, -99, 999, -0.4)))}"/></clipPath>',
         f'<path d="{HEAD_LINES}" fill="{C["espresso"]}" fill-rule="evenodd" clip-path="url(#hd)"/>',
         sline(ring, 0.55), stroke(lid), hands_art(),
         # bubble
         stroke(P["bubble"].buffer(-1.2, join_style=1)),
         t((hx0 + hx1) / 2 - 1.5, (hy0 + hy1) / 2 + 2.3, "Refill?", 6.2, w=600)]
    return "".join(g), [info]

def back_face(table, url):
    """Optional. From behind: the back of his head and hands in solid espresso, the rate QR on the cup."""
    cx = SX - R
    code, info = qr(url, cx - 20, 25.0, 40.0)
    sil = unary_union([P["head"], *P["hands"]]).intersection(box(-99, -99, 999, -0.4)).buffer(-1.2, join_style=1)
    g = [f'<path d="{d(mir(sil))}" fill="{C["espresso"]}"/>',
         t(cx, 17.0, "HOW WAS IT?", 3.2, ls=0.18), ar(cx, 22.4 - 0.2, "قولنا رأيك", 2.8),
         code, t(cx, 69.8, "SCAN TO RATE YOUR VISIT", 2.1, ls=0.22),
         t(cx, 74.0, "Ten seconds. We read every one.", 1.8, fam="Inter", w=400),
         t(cx, 78.8, f"TABLE {table}", 2.4, w=500, ls=0.3, fill=C["ink"])]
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
    for name, outline, (body, q) in [("1-FRONT-order", A, front_face(table, CFG["order_url"].format(table=table))),
                                     ("2-BACK-rate_optional", mir(A), back_face(table, CFG["rate_url"].format(table=table)))]:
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
    def write(name, geoms, note, color="#ff0000"):
        u = unary_union(geoms); x0, y0, x1, y1 = u.bounds
        open(f"{cd}/{name}.svg", "w").write(
            f'<svg xmlns="http://www.w3.org/2000/svg" width="{x1-x0+2:.3f}mm" height="{y1-y0+2:.3f}mm" viewBox="{x0-1:.3f} {y0-1:.3f} {x1-x0+2:.3f} {y1-y0+2:.3f}">'
            f'<title>{name}: {note}</title>' + "".join(f'<path d="{d(g)}" fill="none" stroke="{color}" stroke-width="0.1" fill-rule="evenodd"/>' for g in geoms) + "</svg>")
        doc = ezdxf.new("R2010", setup=False); doc.units = ezdxf.units.MM; doc.layers.add("CUT", color=1); msp = doc.modelspace()
        for g in geoms:
            for p in getattr(g, "geoms", [g]):
                for ring in [p.exterior, *p.interiors]:
                    msp.add_lwpolyline([(x, -y) for x, y in ring.coords], close=True, dxfattribs={"layer": "CUT"})
        doc.saveas(f"{cd}/{name}.dxf")
    write("A-sign_5mm", [A], "5 mm white acrylic, qty 1. Slot from the bottom; the foot crosses here.")
    write("B-foot_5mm", [P["B"]], "5 mm white acrylic, qty 1. Slot from the top; push it onto A's slot.")
    gap = 6.0
    a = affinity.translate(A, gap - A.bounds[0], gap - A.bounds[1])
    b = affinity.translate(P["B"], a.bounds[2] + gap - P["B"].bounds[0], a.bounds[3] - (P["B"].bounds[3] - P["B"].bounds[1]) - P["B"].bounds[1])
    assert a.distance(b) >= gap - 0.01
    write("SHEET-5mm_one-sign", [a, b], "one sign on 5 mm white acrylic. Red: cut.")
    # sticker option: print the front PDF on white vinyl and contour-cut 1 mm inside the acrylic edge
    write("STICKER_front_contour-cut", [A.buffer(-1.0, join_style=1)], "vinyl sticker contour, 1 mm inside the acrylic edge.", "#00aaff")
    u = unary_union([a, b])
    return dict(sheet_5mm=[round(u.bounds[2] + gap), round(u.bounds[3] + gap)],
                A=[round(A.bounds[2] - A.bounds[0], 1), round(A.bounds[3] - A.bounds[1], 1)],
                B=[round(P["B"].bounds[2] - P["B"].bounds[0], 1), round(P["B"].bounds[3] - P["B"].bounds[1], 1)])

if __name__ == "__main__":
    print(checks(P))
    tables = sys.argv[1:] or CFG["tables"]
    jobs, qrs = [], []
    for tb in tables:
        j, q = write_table(tb); jobs += j; qrs += q
    info = cut_files()
    json.dump(dict(jobs=jobs, qrs=qrs), open(f"{OUT}/_manifest.json", "w"), indent=1)
    print(json.dumps(info)); print(len(jobs), "faces")
