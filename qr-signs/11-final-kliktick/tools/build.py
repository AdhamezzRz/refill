"""THE BENCH, FINAL (25 tables, Kliktick): The Bench with the codes Kliktick supplied, an NFC tap mark and "powered by kliktick".
One 3 mm white acrylic sheet, UV-printed flat and bent once into an L: the face leans back 10 degrees,
the foot runs behind it. A raised 3 mm white QR tile is glued on the face.
A thin espresso line runs across the board like a bench; our man sits on it sipping his coffee,
legs hanging below, and "take a seat" is written under the bench.
The QR on each tile is Kliktick's own code, read module by module from source/kliktick-qr/Refill-Table-NN.svg
(it opens kliktick.com/refill?s=tNN). Under the tile is an NFC tap mark: the NFC sticker goes on the back of the face, behind it.
Writes build/book/: one PDF with all 25 signs to look at, one to print, one proof with cut, bend and sticker lines.

Usage: python3 tools/build.py [table ...]      (default: every table in config.json)
Writes build/tables/table-NN/ (print PDFs and PNGs), build/cut/ (DXF + SVG), build/_manifest.json
"""
import json, os, re, sys
import cv2, numpy as np, potrace
from shapely import affinity
from shapely.geometry import LineString, Point, Polygon, box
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
TILE_X, TILE_Y = 12.0, 12.0                # top-left; the NFC tap mark sits under it
QS = 50.0                             # the code on the tile
FIG_H = 86.0                          # him, head to shoe, seated
HAND_X = 160.0                        # where his gripping hand holds the bench
BENCH_Y = 68.5                        # the bench line he sits on
BENCH_X0 = 88.0                       # where the bench starts on the left
MIN_W = 3.0
NFC_C, NFC_R = (TILE_X + 9.7, 88.0), 7.5     # the tap ring under the tile; the NFC sticker goes behind it
STICKER_D = 25.0                             # NTAG sticker on the back (up to 30 mm fits)
KLIK_SVG = f"{ROOT}/source/kliktick-logo.svg"

# ---------------------------------------------------------------- brand colours (UV print)
ESPRESSO, TAUPE, PLASTER = "#352317", "#A39077", "#F3EFE6"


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


def kliktick_matrix(table):
    """Read the module grid from Kliktick's SVG: square modules inside a translate(q, q) group, even-odd fill."""
    src = open(f"{ROOT}/{CFG['qr_dir']}/Refill-Table-{table}.svg").read()
    W = float(re.search(r'viewBox="0 0 ([\d.]+)', src).group(1))
    q = float(re.search(r'translate\(([\d.]+)', src).group(1))
    shapes = []
    for dd in re.findall(r'<path[^>]* d="([^"]+)"', src):
        for sub in re.findall(r'M[^M]+', dd):
            t = re.findall(r'[MhvHVz]|-?[\d.]+', sub.replace(",", " "))
            x, y = float(t[1]), float(t[2]); pts = [(x, y)]; i = 3
            while i < len(t):
                c = t[i]
                if c == "h": x += float(t[i + 1]); i += 2; pts.append((x, y))
                elif c == "v": y += float(t[i + 1]); i += 2; pts.append((x, y))
                else: i += 1
            shapes.append(Polygon(pts).buffer(0))
    for a in re.findall(r'<rect([^>]+)/>', src):
        v = {k: float(n) for k, n in re.findall(r'(x|y|width|height)="([\d.]+)"', a)}
        if "x" in v: shapes.append(box(v["x"], v["y"], v["x"] + v["width"], v["y"] + v["height"]))
    ink = Polygon()
    for g in shapes: ink = ink.symmetric_difference(g)       # even-odd, like the SVG
    m = min(g.bounds[2] - g.bounds[0] for g in shapes)       # one module
    n = round((W - 2 * q) / m)
    return [[ink.contains(Polygon.from_bounds(c * m + m * .4, r * m + m * .4, c * m + m * .6, r * m + m * .6)) for c in range(n)] for r in range(n)]


def qr_path(url, x, y, size, table):
    matrix = kliktick_matrix(table); n = len(matrix); m = size / n; dd = []
    for r, row in enumerate(matrix):
        c = 0
        while c < n:
            if row[c]:
                c0 = c
                while c < n and row[c]: c += 1
                dd.append(f"M{x + c0 * m:.3f} {y + r * m:.3f}h{(c - c0) * m:.3f}v{m:.3f}h{-(c - c0) * m:.3f}Z")
            else: c += 1
    return "".join(dd), dict(url=url, size=size, modules=n, version=(n - 17) // 4)


# ---------------------------------------------------------------- the printed faces
def txt_left(s, size, x, base, font="Montserrat-600", tracking=0.0):
    g, _ = text_shape(f"{FONTS}/{font}.ttf", s, size, tracking=tracking)
    g = affinity.translate(g, x - g.bounds[0], base)
    return f'<path d="{d(g)}" fill-rule="evenodd"/>', g.bounds


def nfc_mark(cx, cy):
    """A tap ring with contactless waves in it. The NFC sticker goes on the back, right behind it."""
    ring = Point(cx, cy).buffer(NFC_R, 96).difference(Point(cx, cy).buffer(NFC_R - 0.45, 96))
    ox = cx - 1.9
    waves = [Point(ox, cy).buffer(0.75, 48)]
    for r in (1.9, 3.3, 4.7):
        a = np.radians(np.linspace(-48, 48, 40))
        waves.append(LineString(list(zip(ox + r * np.cos(a), cy + r * np.sin(a)))).buffer(0.33, cap_style=1))
    return unary_union([ring] + waves)


_k = open(KLIK_SVG).read()
KW, KH = map(float, re.search(r'viewBox="0 0 ([\d.]+) ([\d.]+)"', _k).group(1, 2))
_kp = re.search(r' d="([^"]+)"', _k).group(1)


def powered_by(cx, base, h=2.9):
    """'powered by' in taupe and the kliktick wordmark in espresso, on one baseline, centred on cx."""
    g, _ = text_shape(f"{FONTS}/Inter-400.ttf", "powered by", 1.9, tracking=0.05)
    k = h / KH; kw = KW * k; gap = 1.3
    tw = g.bounds[2] - g.bounds[0]; x0 = cx - (tw + gap + kw) / 2
    g = affinity.translate(g, x0 - g.bounds[0], base)
    return (f'<path d="{d(g)}" fill="{TAUPE}" fill-rule="evenodd"/>'
            f'<path transform="translate({x0 + tw + gap:.3f} {base - h:.3f}) scale({k:.6f})" d="{_kp}" fill="{ESPRESSO}" fill-rule="evenodd"/>',
            (x0, base - h, x0 + tw + gap + kw, base))


def front_art(table):
    top = 11.0
    lg, lh = logo(TX, top, 32.0)
    y = top + lh
    parts = [lg,
             txt("SCAN OR TAP TO ORDER", 3.1, TX, y + 10.5, "Montserrat-600", 0.2)[0],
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
    seat_bottom = g.bounds[3]
    parts.append(f'<path d="{d(g)}" fill-rule="evenodd"/>')
    # him, the whole drawing, inside the board
    parts.append(f'<clipPath id="him-{table}"><path d="{d(FIG.buffer(1.0, join_style=1))}"/></clipPath><path d="{LINES}" clip-path="url(#him-{table})" fill-rule="evenodd"/>')
    # NFC: tap ring under the tile, two lines beside it
    cx, cy = NFC_C
    parts.append(f'<path d="{d(nfc_mark(cx, cy))}" fill-rule="evenodd"/>')
    tx0 = cx + NFC_R + 3.0
    p1, b1 = txt_left("TAP YOUR PHONE", 2.9, tx0, cy - 0.4, "Montserrat-600", 0.2)
    p2, b2 = txt_left("NFC · NO APP NEEDED", 1.9, tx0, cy + 4.0, "Inter-500", 0.25)
    assert max(b1[2], b2[2]) <= TILE_X + TS, f"NFC text runs past the tile column ({max(b1[2], b2[2]):.1f})"
    parts += [p1, p2]
    # powered by kliktick, small, at the foot of the text column
    pb, pbb = powered_by(TX, 101.5)
    assert pbb[1] > seat_bottom + 4 and pbb[3] <= PH - CLEAR - 2, "powered-by line does not fit"
    parts.append(pb)
    return "".join(parts), dict(nfc_text_right=round(max(b1[2], b2[2]), 1), powered=[round(v, 1) for v in pbb])


def page_svg(inner, w, h, vb, bg=None):
    return (f'<svg xmlns="http://www.w3.org/2000/svg" width="{w:.3f}mm" height="{h:.3f}mm" viewBox="{vb}">'
            + (f'<rect x="-1000" y="-1000" width="3000" height="3000" fill="{bg}"/>' if bg else "") + inner + '</svg>')


def part(body, outline, extra="", proof=""):
    """One printed part in its own mm coordinates: white acrylic, the art, then proof-only marks."""
    return (f'<path d="{d(outline)}" fill="#ffffff"/><g fill="{ESPRESSO}" stroke="none">{body}</g>{extra}'
            + (f'<g class="cut">{proof}<path d="{d(outline)}" fill="none" stroke="#ff00ff" stroke-width=".25"/></g>'))


def print_page(inner, w, h, y0=-3):
    """UV print file: the part filled white (the acrylic), the art in espresso, the cut line only in the proof."""
    return f"""<!doctype html><meta charset=utf-8><style>html,body{{margin:0;background:transparent}}svg{{display:block}}
.cut{{display:none}} body.proof .cut{{display:inline}}</style><body>{page_svg(inner, w, h, f"-3 {y0} {w:.3f} {h:.3f}")}</body>"""


def marks():
    bend = (f'<line x1="0" y1="{PH}" x2="{PW}" y2="{PH}" stroke="#00a0ff" stroke-width=".3" stroke-dasharray="2 1.2"/>'
            f'<rect x="0" y="{PH - CLEAR}" width="{PW}" height="{2 * CLEAR}" fill="#00a0ff" fill-opacity=".07"/>'
            f'<text x="{PW - 2}" y="{PH - 1.2}" font-family="sans-serif" font-size="2.4" fill="#00a0ff" text-anchor="end">BEND 100° · foot goes back</text>')
    cx, cy = NFC_C
    sticker = (f'<circle cx="{cx}" cy="{cy}" r="{STICKER_D / 2}" fill="none" stroke="#00b050" stroke-width=".3" stroke-dasharray="1.2 .8"/>'
               f'<text x="{cx}" y="{cy + STICKER_D / 2 + 3}" font-family="sans-serif" font-size="2.2" fill="#00b050" text-anchor="middle">NFC sticker on the BACK, behind the ring</text>')
    tile = (f'<rect x="{TILE_X}" y="{TILE_Y}" width="{TS}" height="{TS}" rx="{TR}" fill="none" stroke="#00b050" stroke-width=".3" stroke-dasharray="1.2 .8"/>'
            f'<text x="{TILE_X + TS / 2}" y="{TILE_Y + TS / 2}" font-family="sans-serif" font-size="2.6" fill="#00b050" text-anchor="middle">glue the QR tile here</text>')
    return bend + sticker + tile


def tile_art(table):
    code, info = qr_path(CFG["order_url"].format(table=table), (TS - QS) / 2, (TS - QS) / 2, QS, table)
    edge = f'<path d="{d(TILE.buffer(-2.2, join_style=1).difference(TILE.buffer(-2.75, join_style=1)))}"/>'
    return f'<path d="{code}"/>' + edge, info


def write_table(table):
    dd = f"{OUT}/tables/table-{table}"; os.makedirs(f"{dd}/html", exist_ok=True)
    jobs, qrs = [], []
    body, _ = front_art(table)
    w = PW + 6
    f = f"{dd}/html/1-BOARD-front.html"; open(f, "w").write(print_page(part(body, BOARD), w, PH + 6))
    jobs.append(dict(name="1-BOARD-front", html=f, out=dd, w_mm=w, h_mm=PH + 6, y0=-3))
    f = f"{dd}/html/3-FLAT-print-side.html"; open(f, "w").write(print_page(part(body, BLANK, proof=marks()), w, PH + FOOT + 6))
    jobs.append(dict(name="3-FLAT-print-side", html=f, out=dd, w_mm=w, h_mm=PH + FOOT + 6, y0=-3))
    tb, info = tile_art(table)
    tw = TS + 6
    f = f"{dd}/html/2-TILE-order.html"; open(f, "w").write(print_page(part(tb, TILE), tw, tw))
    jobs.append(dict(name="2-TILE-order", html=f, out=dd, w_mm=tw, h_mm=tw))
    qrs.append(dict(info, face="tile", file=f"{dd}/png/2-TILE-order.png", x_mm=3 + (TS - QS) / 2, y_mm=3 + (TS - QS) / 2, page_w_mm=tw))
    return jobs, qrs, body, tb


def book(name, pages, w, h, proof=False):
    """Many pages of the same size in one PDF (rendered by render.js)."""
    os.makedirs(f"{OUT}/book", exist_ok=True)
    css = (f"@page{{size:{w}mm {h}mm;margin:0}}html,body{{margin:0}}svg{{display:block}}"
           f".pg{{width:{w}mm;height:{h}mm;overflow:hidden;break-after:page}}.pg:last-child{{break-after:auto}}"
           + ("" if proof else ".cut{display:none}"))
    html = f"<!doctype html><meta charset=utf-8><style>{css}</style><body>" + "".join(f'<div class="pg">{p}</div>' for p in pages) + "</body>"
    f = f"{OUT}/book/{name}.html"; open(f, "w").write(html)
    return dict(name=name, html=f, out=f"{OUT}/book", w_mm=w, h_mm=h, pages=len(pages))


def books(arts):
    pages_v, pages_p = [], []
    # 1 · PREVIEW: each sign as a guest sees it, tile in place
    VW, VH = PW + 40, PH + 34
    for table, body, tb in arts:
        tile = (f'<g transform="translate({TILE_X} {TILE_Y})"><rect x=".5" y=".9" width="{TS}" height="{TS}" rx="{TR}" fill="#000" fill-opacity=".10"/>'
                f'<path d="{d(TILE)}" fill="#fff" stroke="#e2dccf" stroke-width=".2"/><g fill="{ESPRESSO}">{tb}</g></g>')
        cap = txt(f"TABLE {table}  ·  kliktick.com/refill?s=t{table}", 2.6, PW / 2, PH + 12, "Inter-500", 0.2)[0]
        inner = (f'<path transform="translate(.4 .8)" d="{d(BOARD)}" fill="#000" fill-opacity=".06"/>'
                 f'<path d="{d(BOARD)}" fill="#fff" stroke="#e2dccf" stroke-width=".2"/><g fill="{ESPRESSO}">{body}</g>{tile}<g fill="{TAUPE}">{cap}</g>')
        pages_v.append(page_svg(inner, VW, VH, f"-20 -14 {VW} {VH}", PLASTER))
    # 2 · PRINT and 3 · PROOF: per table, the flat sheet and its tile side by side at true size
    PWp, PHp = 3 + PW + 10 + TS + 3, 3 + PH + FOOT + 3
    for table, body, tb in arts:
        lab = (f'<g class="cut"><text x="{PW + 10 + TS / 2}" y="{TS + 14}" font-family="sans-serif" font-size="5" fill="#00a0ff" text-anchor="middle">TABLE {table}</text>'
               f'<text x="{PW + 10 + TS / 2}" y="{TS + 21}" font-family="sans-serif" font-size="2.4" fill="#00a0ff" text-anchor="middle">A · flat sheet 3 mm  |  B · tile 3 mm</text>'
               f'<text x="{PW + 10 + TS / 2}" y="{TS + 26}" font-family="sans-serif" font-size="2.4" fill="#00a0ff" text-anchor="middle">QR opens kliktick.com/refill?s=t{table}</text></g>')
        inner = part(body, BLANK, proof=marks()) + f'<g transform="translate({PW + 10} 0)">{part(tb, TILE)}</g>' + lab
        pages_p.append(page_svg(inner, PWp, PHp, f"-3 -3 {PWp} {PHp}"))
    n = len(arts)
    return [book(f"REFILL-{n}-signs-PREVIEW", pages_v, VW, VH),
            book(f"REFILL-{n}-signs-PRINT", pages_p, PWp, PHp),
            book(f"REFILL-{n}-signs-PROOF-cut-bend-nfc", pages_p, PWp, PHp, proof=True)]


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
    inside = BOARD.buffer(-6).contains(FIG)
    assert FIG.bounds[3] <= PH - CLEAR and BENCH_Y + 25 <= PH - CLEAR, "ink too close to the bend"
    nfc = nfc_mark(*NFC_C)
    assert nfc.bounds[1] > TILE_Y + TS + 2, "NFC ring touches the tile"
    assert nfc.bounds[3] <= PH - CLEAR, "NFC ring too close to the bend"
    assert NFC_C[1] + STICKER_D / 2 < PH - 3, "sticker would run into the bend"
    return dict(him_inside=inside, fig=[round(v, 1) for v in FIG.bounds], tx=round(TX, 1),
                tile=[TILE_X, TILE_Y, TILE_X + TS, TILE_Y + TS], nfc=[round(v, 1) for v in nfc.bounds],
                clear_above_bend=round(PH - max(FIG.bounds[3], nfc.bounds[3]), 1))


if __name__ == "__main__":
    print(checks())
    tables = sys.argv[1:] or CFG["tables"]
    jobs, qrs, arts = [], [], []
    for tb in tables:
        j, q, body, tile = write_table(tb); jobs += j; qrs += q; arts.append((tb, body, tile))
    bk = books(arts)
    info = cut_files()
    ring = lambda r: [[round(x, 3), round(y, 3)] for x, y in r.coords]
    json.dump(dict(jobs=jobs, qrs=qrs, books=bk, geo=dict(face=dict(ext=ring(BOARD.exterior), holes=[]), FOOT=FOOT, LEAN=LEAN, RTOP=RTOP,
                                                  tile=dict(ext=ring(TILE.exterior), holes=[]), tile_xy=[TILE_X, TILE_Y], PW=PW, PH=PH, T=T, TS=TS, TT=TT,
                                                  y0=-3)),
              open(f"{OUT}/_manifest.json", "w"))
    print(json.dumps(info)); print(len(jobs), "pages,", sum(b["pages"] for b in bk), "book pages")
