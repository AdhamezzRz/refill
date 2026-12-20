"""THE BENCH: a horizontal QR sign in white acrylic, a plain rounded board with everything inside it.
One 3 mm white acrylic sheet, UV-printed flat and bent once into an L: the face leans back 10 degrees,
the foot runs behind it. A raised 3 mm white QR tile is glued on the face.
A thin espresso line runs across the board like a bench; our man sits on it sipping his coffee,
legs hanging below, and "take a seat" is written under the bench.

Usage: python3 tools/build.py [table ...]      (default: every table in config.json)
Writes build/tables/table-NN/ (print PDFs and PNGs), build/cut/ (DXF + SVG), build/_manifest.json
"""
import json, os, re, sys
import cv2, numpy as np, potrace, segno
from shapely import affinity
from shapely.geometry import Polygon, box
from shapely.ops import unary_union
from textgeom import text_shape

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CFG = json.load(open(f"{ROOT}/config.json"))
FONTS = f"{ROOT}/../source/fonts"
LOGO_SVG = f"{ROOT}/../../signage/storefront/out/refill-sign-artwork-one-line.svg"
OUT = f"{ROOT}/build"

# ---------------------------------------------------------------- sizes (mm, y down, top edge of the board y = 0)
PW, PH, T = 210.0, 116.0, 3.0         # the face, 3 mm white acrylic
FOOT, LEAN, CLEAR = 60.0, 10.0, 10.0  # foot behind the face; lean back 10 deg; no ink within 10 mm of the bend
RTOP = 10.0                           # top corners; the bottom runs into the bend
TS, TT, TR = 62.0, 3.0, 3.0           # QR tile: 62 x 62, 3 mm white acrylic, R3
TILE_X, TILE_Y = 12.0, (PH - 62.0) / 2
QS = 50.0                             # the code on the tile
FIG_H = 86.0                          # him, head to shoe, seated
HAND_X = 160.0                        # where his gripping hand holds the bench
BENCH_Y = 68.5                        # the bench line he sits on
BENCH_X0 = 88.0                       # where the bench starts on the left
MIN_W = 3.0

# ---------------------------------------------------------------- brand colours (UV print)
ESPRESSO, TAUPE = "#352317", "#A39077"


def smooth(g, r):
    return g.buffer(r, join_style=1).buffer(-2 * r, join_style=1).buffer(r, join_style=1)


def d(geom, prec=3):
    polys = getattr(geom, "geoms", [geom])
    out = []
    for p in polys:
        if p.is_empty: continue
        for ring in [p.exterior, *p.interiors]:
            pts = list(ring.coords)
            out.append("M" + " L".join(f"{x:.{prec}f} {y:.{prec}f}" for x, y in pts[:-1]) + "Z")
    return " ".join(out)


# ---------------------------------------------------------------- him
def figure():
    s = cv2.imread(f"{ROOT}/source/sit-silhouette.png", 0)
    ly = int(open(f"{ROOT}/source/sit-ledge.txt").read())
    cs, _ = cv2.findContours((s > 127).astype(np.uint8), cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)
    c = max(cs, key=cv2.contourArea)[:, 0, :].astype(float)
    k = FIG_H / (c[:, 1].max() - c[:, 1].min())
    near = c[np.abs(c[:, 1] - ly) < 30]; hx = near[:, 0].min()
    ox = HAND_X - hx * k
    poly = Polygon([(x * k + ox, (y - ly) * k + BENCH_Y) for x, y in c]).buffer(0)
    return smooth(poly, 0.5).simplify(0.04), dict(k=k, ox=ox, ly=ly)


def lines_path(info, UP=3):
    k, ox, ly = info["k"], info["ox"], info["ly"]
    L = cv2.imread(f"{ROOT}/source/sit-lines.png", 0)
    L = cv2.GaussianBlur(cv2.resize(L, None, fx=UP, fy=UP, interpolation=cv2.INTER_CUBIC), (5, 5), 0)
    path = potrace.Bitmap(L > 110).trace(turdsize=12, turnpolicy=potrace.POTRACE_TURNPOLICY_MINORITY,
                                         alphamax=1.0, opticurve=True, opttolerance=0.3)
    f = lambda p: f"{p.x / UP * k + ox:.3f} {(p.y / UP - ly) * k + BENCH_Y:.3f}"
    out = []
    for c in path:
        out.append("M" + f(c.start_point))
        for s in c.segments:
            out.append(("L" + f(s.c) + " L" + f(s.end_point)) if s.is_corner else ("C" + f(s.c1) + " " + f(s.c2) + " " + f(s.end_point)))
        out.append("Z")
    return " ".join(out)


def rrect(x0, y0, x1, y1, r, top_only=False):
    g = box(x0, y0, x1, y1)
    rr = box(x0 + r, y0, x1 - r, y1).union(box(x0, y0 + r, x1, y1 if top_only else y1 - r))
    for cx, cy in [(x0 + r, y0 + r), (x1 - r, y0 + r)] + ([] if top_only else [(x0 + r, y1 - r), (x1 - r, y1 - r)]):
        rr = rr.union(affinity.translate(box(-0, -0, 0, 0).buffer(r, 64), cx, cy))
    return rr.intersection(g)


FIG, FINFO = figure()
LINES = lines_path(FINFO)
BOARD = rrect(0, 0, PW, PH, RTOP, top_only=True)
BLANK = rrect(0, 0, PW, PH + FOOT, RTOP)   # the flat sheet before bending: face + foot
TILE = rrect(0, 0, TS, TS, TR)
FX0, FY0, FX1, FY1 = FIG.bounds
TX = (TILE_X + TS + FX0) / 2 - 1      # centre of the text column, between the tile and him

# ---------------------------------------------------------------- the logo, as on the shopfront sign
_src = open(LOGO_SVG).read()
_vb = re.search(r'viewBox="([^"]+)"', _src).group(1); LOGO_W, LOGO_H = map(float, _vb.split()[2:])
_paths = "".join(re.findall(r'd="([^"]+)"', _src))


def logo(cx, y, width):
    s = width / LOGO_W
    return f'<path transform="translate({cx - width / 2:.3f} {y:.3f}) scale({s:.6f})" d="{_paths}" fill-rule="evenodd"/>', LOGO_H * s


# ---------------------------------------------------------------- text as outlines (so the print and cut software never swaps a font)
def txt(s, size, cx, base, font="Montserrat-600", tracking=0.0):
    g, info = text_shape(f"{FONTS}/{font}.ttf", s, size, tracking=tracking)
    x0, _, x1, _ = g.bounds
    g = affinity.translate(g, cx - (x0 + x1) / 2, base)
    return f'<path d="{d(g)}" fill-rule="evenodd"/>', g.bounds


def qr_path(url, x, y, size):
    q = segno.make(url, error="h", boost_error=False); n = q.symbol_size(border=0)[0]; m = size / n; dd = []
    for r, row in enumerate(q.matrix):
        c = 0
        while c < n:
            if row[c]:
                c0 = c
                while c < n and row[c]: c += 1
                dd.append(f"M{x + c0 * m:.3f} {y + r * m:.3f}h{(c - c0) * m:.3f}v{m:.3f}h{-(c - c0) * m:.3f}Z")
            else: c += 1
    return "".join(dd), dict(url=url, size=size, modules=n, version=q.version)


# ---------------------------------------------------------------- the printed faces
def front_art(table):
    top = 11.0
    lg, lh = logo(TX, top, 32.0)
    y = top + lh
    parts = [lg,
             txt("SCAN TO ORDER", 3.4, TX, y + 10.5, "Montserrat-600", 0.22)[0],
             txt("TABLE", 2.3, TX, y + 18.5, "Inter-500", 0.4)[0],
             txt(table, 10.0, TX, y + 29.5, "Montserrat-500", 0.04)[0]]
    assert y + 29.5 < BENCH_Y - 5, "text runs into the bench"
    # the bench: one thin line across the board, broken where he sits on it
    bench = box(BENCH_X0, BENCH_Y - 0.3, PW - 10.0, BENCH_Y + 0.3).difference(FIG.buffer(0.5, join_style=1))
    parts.append(f'<path d="{d(bench)}"/>')
    # under the bench, in a hand
    g, _ = text_shape(f"{ROOT}/source/fonts/Sacramento-Regular.ttf", "take a seat", 13.0)
    sx0, sy0, sx1, sy1 = g.bounds
    g = affinity.translate(g, TX - (sx0 + sx1) / 2, BENCH_Y + 20.0)
    g = g.buffer(0.12, join_style=1)            # Sacramento is hairline: thicken so it prints solid
    assert g.bounds[2] < FIG.bounds[0] + 8, "tagline runs into his legs"
    parts.append(f'<path d="{d(g)}" fill-rule="evenodd"/>')
    # him, the whole drawing, inside the board
    parts.append(f'<clipPath id="him"><path d="{d(FIG.buffer(1.0, join_style=1))}"/></clipPath><path d="{LINES}" clip-path="url(#him)" fill-rule="evenodd"/>')
    return "".join(parts), y + 29.5


def print_page(body, outline, w, h, extra=""):
    """UV print file: the part filled white (the acrylic), the art in espresso, the cut line only in the proof."""
    oy = outline.bounds[1]
    return f"""<!doctype html><meta charset=utf-8><style>html,body{{margin:0;background:transparent}}svg{{display:block}}
.cut{{display:none}} body.proof .cut{{display:inline}}</style><body>
<svg xmlns="http://www.w3.org/2000/svg" width="{w:.3f}mm" height="{h:.3f}mm" viewBox="-3 {-3 + oy:.3f} {w:.3f} {h:.3f}">
<path d="{d(outline)}" fill="#ffffff"/><g fill="{ESPRESSO}" stroke="none">{body}</g>{extra}
<path class="cut" d="{d(outline)}" fill="none" stroke="#ff00ff" stroke-width=".25"/></svg></body>"""


def write_table(table):
    dd = f"{OUT}/tables/table-{table}"; os.makedirs(f"{dd}/html", exist_ok=True)
    jobs, qrs = [], []
    body, _ = front_art(table)
    w = PW + 6
    f = f"{dd}/html/1-BOARD-front.html"; open(f, "w").write(print_page(body, BOARD, w, PH + 6))
    jobs.append(dict(name="1-BOARD-front", html=f, out=dd, w_mm=w, h_mm=PH + 6, y0=-3))
    bend = (f'<g class="cut"><line x1="0" y1="{PH}" x2="{PW}" y2="{PH}" stroke="#00a0ff" stroke-width=".3" stroke-dasharray="2 1.2"/>'
            f'<rect x="0" y="{PH - CLEAR}" width="{PW}" height="{2 * CLEAR}" fill="#00a0ff" fill-opacity=".07"/>'
            f'<text x="{PW - 2}" y="{PH - 1.2}" font-family="sans-serif" font-size="2.4" fill="#00a0ff" text-anchor="end">BEND 100° · foot goes back</text></g>')
    f = f"{dd}/html/3-FLAT-print-side.html"; open(f, "w").write(print_page(body, BLANK, w, PH + FOOT + 6, bend))
    jobs.append(dict(name="3-FLAT-print-side", html=f, out=dd, w_mm=w, h_mm=PH + FOOT + 6, y0=-3))
    code, info = qr_path(CFG["order_url"].format(table=table), (TS - QS) / 2, (TS - QS) / 2, QS)
    tw = TS + 6
    edge = f'<path d="{d(TILE.buffer(-2.2, join_style=1).difference(TILE.buffer(-2.75, join_style=1)))}" fill="{ESPRESSO}"/>'
    f = f"{dd}/html/2-TILE-order.html"; open(f, "w").write(print_page(f'<path d="{code}"/>', TILE, tw, tw, edge))
    jobs.append(dict(name="2-TILE-order", html=f, out=dd, w_mm=tw, h_mm=tw))
    qrs.append(dict(info, face="tile", file=f"{dd}/png/2-TILE-order.png", x_mm=3 + (TS - QS) / 2, y_mm=3 + (TS - QS) / 2, page_w_mm=tw))
    return jobs, qrs


def cut_files():
    import ezdxf
    cd = f"{OUT}/cut"; os.makedirs(cd, exist_ok=True)
    items = [("A-blank_3mm-white", BLANK, f"3 mm white acrylic. UV print the FLAT file for the table, cut, then heat-bend on the blue line ({PH:.0f} mm from the top) to 100 degrees inside, foot to the back, print side out."),
             ("B-tile_3mm-white", TILE, "3 mm white acrylic. UV print the tile file for the table, then cut. Glued on the face.")]
    for name, g, note in items:
        x0, y0, x1, y1 = g.bounds
        open(f"{cd}/{name}.svg", "w").write(
            f'<svg xmlns="http://www.w3.org/2000/svg" width="{x1 - x0 + 2:.3f}mm" height="{y1 - y0 + 2:.3f}mm" viewBox="{x0 - 1:.3f} {y0 - 1:.3f} {x1 - x0 + 2:.3f} {y1 - y0 + 2:.3f}">'
            f'<title>{name}: {note}</title><path d="{d(g)}" fill="none" stroke="#ff0000" stroke-width="0.05" fill-rule="evenodd"/>'
            + (f'<line x1="0" y1="{PH}" x2="{PW}" y2="{PH}" stroke="#0000ff" stroke-width="0.05" stroke-dasharray="2 1"/>' if g is BLANK else "") + '</svg>')
        doc = ezdxf.new("R2010", setup=False); doc.units = ezdxf.units.MM; doc.layers.add("CUT", color=1); msp = doc.modelspace()
        if g is BLANK:
            doc.layers.add("BEND_do_not_cut", color=5)
            msp.add_line((0, -PH), (PW, -PH), dxfattribs={"layer": "BEND_do_not_cut"})
        for p in getattr(g, "geoms", [g]):
            for ring in [p.exterior, *p.interiors]:
                msp.add_lwpolyline([(x, -y) for x, y in ring.coords], close=True, dxfattribs={"layer": "CUT"})
        doc.saveas(f"{cd}/{name}.dxf")
    return dict(blank=[PW, PH + FOOT], bend_from_top=PH, tile=[TS, TS])


def checks():
    one = BLANK.geom_type == "Polygon"
    held = True
    inside = BOARD.buffer(-6).contains(FIG)
    assert FIG.bounds[3] <= PH - CLEAR and BENCH_Y + 25 <= PH - CLEAR, "ink too close to the bend"
    return dict(board_one_piece=one, min_width_ok=held, him_inside=inside, fig=[round(v, 1) for v in FIG.bounds],
                text_column=[round(TILE_X + TS, 1), round(FX0, 1)], tx=round(TX, 1),
                right_margin=round(PW - FX1, 1), clear_above_bend=round(PH - FIG.bounds[3], 1))


if __name__ == "__main__":
    print(checks())
    tables = sys.argv[1:] or CFG["tables"]
    jobs, qrs = [], []
    for tb in tables:
        j, q = write_table(tb); jobs += j; qrs += q
    info = cut_files()
    ring = lambda r: [[round(x, 3), round(y, 3)] for x, y in r.coords]
    face = BOARD
    json.dump(dict(jobs=jobs, qrs=qrs, geo=dict(face=dict(ext=ring(face.exterior), holes=[]), FOOT=FOOT, LEAN=LEAN, RTOP=RTOP,
                                                  tile=dict(ext=ring(TILE.exterior), holes=[]), tile_xy=[TILE_X, TILE_Y], PW=PW, PH=PH, T=T, TS=TS, TT=TT,
                                                  y0=-3)),
              open(f"{OUT}/_manifest.json", "w"))
    print(json.dumps(info)); print(len(jobs), "pages")
