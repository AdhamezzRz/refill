"""THE BENCH, BACK: free Wi-Fi on the back of the face, for the guest on the other side of the table.

The front stays exactly as it is (Kliktick's QR, the NFC ring, the bench). The back of the face gets its own UV print:
a QR to REFILL's Wi-Fi page (therefillcafe.com/wifi?t=NN, so the back office sees the table), "FREE WI-FI", the same
bench line, and "stay a while" in the same hand as "take a seat".

The blank is symmetrical, so the shop flips the sheet left to right and prints this file on the other side, the right
way round (not mirrored). The NFC sticker goes on this side too, behind the front's tap ring: on the back that is at
the bottom right, so nothing is printed there.

Usage: python3 tools/back.py [table ...]   then   node tools/render.js build/back/_manifest.json
Writes build/back/: per-table pages, REFILL-25-signs-BACK-PRINT.pdf, -BACK-PREVIEW.pdf, -BACK-PROOF.pdf
"""
import json, os, sys
import numpy as np, segno
from shapely import affinity
from shapely.geometry import LineString, Point, box
from shapely.ops import unary_union
from textgeom import text_shape
import build as B

OUT = f"{B.OUT}/back"
WIFI_URL = "https://therefillcafe.com/wifi?t={table}"
STK_C = (B.PW - B.NFC_C[0], B.NFC_C[1])          # the sticker, seen from the back
STK = Point(*STK_C).buffer(B.STICKER_D / 2 + 3, 96)  # keep 3 mm of air around it
TXB = (B.TILE_X + B.TS + B.PW - 10) / 2            # the text column, between the QR and the right edge


def qr_matrix(url):
    q = segno.make(url, error="q", micro=False, boost_error=False)
    return [[bool(v) for v in row] for row in q.matrix], q.version


def qr_box(table):
    url = WIFI_URL.format(table=table)
    M, ver = qr_matrix(url); n = len(M)
    ox, oy = B.TILE_X + (B.TS - B.QS) / 2, B.TILE_Y + (B.TS - B.QS) / 2; m = B.QS / n; dd = []
    for r, row in enumerate(M):
        c = 0
        while c < n:
            if row[c]:
                c0 = c
                while c < n and row[c]: c += 1
                dd.append(f"M{ox + c0 * m:.3f} {oy + r * m:.3f}h{(c - c0) * m:.3f}v{m:.3f}h{-(c - c0) * m:.3f}Z")
            else: c += 1
    frame = affinity.translate(B.TILE.buffer(-2.2, join_style=1).difference(B.TILE.buffer(-2.75, join_style=1)), B.TILE_X, B.TILE_Y)
    return f'<path d="{"".join(dd)}"/><path d="{B.d(frame)}"/>', dict(url=url, size=B.QS, modules=n, version=ver)


def wifi_mark(cx, cy, r=B.NFC_R):
    """A ring like the front's tap ring, with the Wi-Fi fan in it."""
    ring = Point(cx, cy).buffer(r, 96).difference(Point(cx, cy).buffer(r - 0.45, 96))
    oy = cy + 3.0
    parts = [Point(cx, oy).buffer(0.8, 48)]
    for rr in (2.1, 3.6, 5.1):
        a = np.radians(np.linspace(-135, -45, 40))
        parts.append(LineString(list(zip(cx + rr * np.cos(a), oy + rr * np.sin(a)))).buffer(0.36, cap_style=1))
    return unary_union([ring] + parts)


def back_art(table):
    code, info = qr_box(table)
    parts = [code]
    lg, lh = B.logo(TXB, 11.0, 32.0)
    y = 11.0 + lh
    parts += [lg,
              B.txt("FREE WI-FI", 5.0, TXB, y + 13.0, "Montserrat-600", 0.22)[0],
              B.txt("واي فاي مجاني", 4.2, TXB, y + 21.0, "Alexandria-400")[0],
              B.txt("SAY HELLO, GET THE PASSWORD", 2.3, TXB, y + 28.5, "Inter-500", 0.35)[0]]
    assert y + 28.5 < B.BENCH_Y - 5, "text runs into the bench"
    bench = box(B.TILE_X + B.TS + 10, B.BENCH_Y - 0.3, B.PW - 10.0, B.BENCH_Y + 0.3)
    parts.append(f'<path d="{B.d(bench)}"/>')
    g, _ = text_shape(f"{B.ROOT}/source/fonts/Sacramento-Regular.ttf", "stay a while", 13.0)
    sx0, _, sx1, _ = g.bounds
    g = affinity.translate(g, TXB - 12 - (sx0 + sx1) / 2, B.BENCH_Y + 20.0).buffer(0.12, join_style=1)
    assert not g.intersects(STK), "tagline runs over the NFC sticker"
    assert g.bounds[3] <= B.PH - B.CLEAR, "tagline too close to the bend"
    parts.append(f'<path d="{B.d(g)}" fill-rule="evenodd"/>')
    # under the QR, like the tap ring on the front
    cx, cy = B.NFC_C
    parts.append(f'<path d="{B.d(wifi_mark(cx, cy))}" fill-rule="evenodd"/>')
    tx0 = cx + B.NFC_R + 3.0
    p1, b1 = B.txt_left("SCAN FOR WI-FI", 2.9, tx0, cy - 0.4, "Montserrat-600", 0.2)
    p2, b2 = B.txt_left("CAMERA · NO APP NEEDED", 1.9, tx0, cy + 4.0, "Inter-500", 0.25)
    assert max(b1[2], b2[2]) <= B.TILE_X + B.TS, "text under the QR runs past the QR column"
    parts += [p1, p2]
    return "".join(parts), info


def marks():
    bend = (f'<line x1="0" y1="{B.PH}" x2="{B.PW}" y2="{B.PH}" stroke="#00a0ff" stroke-width=".3" stroke-dasharray="2 1.2"/>'
            f'<rect x="0" y="{B.PH - B.CLEAR}" width="{B.PW}" height="{2 * B.CLEAR}" fill="#00a0ff" fill-opacity=".07"/>'
            f'<text x="{B.PW - 2}" y="{B.PH - 1.2}" font-family="sans-serif" font-size="2.4" fill="#00a0ff" text-anchor="end">BEND · this side is the INSIDE of the bend</text>')
    cx, cy = STK_C
    sticker = (f'<circle cx="{cx}" cy="{cy}" r="{B.STICKER_D / 2}" fill="none" stroke="#00b050" stroke-width=".3" stroke-dasharray="1.2 .8"/>'
               f'<text x="{cx}" y="{cy - B.STICKER_D / 2 - 1.5}" font-family="sans-serif" font-size="2.2" fill="#00b050" text-anchor="middle">NFC sticker here</text>')
    return bend + sticker


def main(tables):
    os.makedirs(OUT, exist_ok=True)
    jobs, qrs, arts = [], [], []
    for t in tables:
        body, info = back_art(t); arts.append((t, body))
        dd = f"{OUT}/tables/table-{t}"; os.makedirs(f"{dd}/html", exist_ok=True)
        w, h = B.PW + 6, B.PH + B.FOOT + 6
        f = f"{dd}/html/4-FLAT-back-side.html"; open(f, "w").write(B.print_page(B.part(body, B.BLANK, proof=marks()), w, h))
        jobs.append(dict(name="4-FLAT-back-side", html=f, out=dd, w_mm=w, h_mm=h, y0=-3))
        qrs.append(dict(info, face="back", file=f"{dd}/png/4-FLAT-back-side.png", x_mm=3 + B.TILE_X + (B.TS - B.QS) / 2, y_mm=3 + B.TILE_Y + (B.TS - B.QS) / 2, page_w_mm=w))
    # books, next to the front ones
    VW, VH = B.PW + 40, B.PH + 34
    pv, pp = [], []
    for t, body in arts:
        cap = B.txt(f"TABLE {t}  ·  BACK  ·  therefillcafe.com/wifi?t={t}", 2.6, B.PW / 2, B.PH + 12, "Inter-500", 0.2)[0]
        inner = (f'<path transform="translate(.4 .8)" d="{B.d(B.BOARD)}" fill="#000" fill-opacity=".06"/>'
                 f'<path d="{B.d(B.BOARD)}" fill="#fff" stroke="#e2dccf" stroke-width=".2"/><g fill="{B.ESPRESSO}">{body}</g><g fill="{B.TAUPE}">{cap}</g>')
        pv.append(B.page_svg(inner, VW, VH, f"-20 -14 {VW} {VH}", B.PLASTER))
        PWp, PHp = B.PW + 6, B.PH + B.FOOT + 6
        lab = (f'<g class="cut"><text x="{B.PW / 2}" y="{B.PH + B.FOOT / 2 + 2}" font-family="sans-serif" font-size="6" fill="#00a0ff" text-anchor="middle">TABLE {t} · BACK</text>'
               f'<text x="{B.PW / 2}" y="{B.PH + B.FOOT / 2 + 9}" font-family="sans-serif" font-size="2.6" fill="#00a0ff" text-anchor="middle">print on the OTHER side of the same blank · QR opens therefillcafe.com/wifi?t={t}</text></g>')
        pp.append(B.page_svg(B.part(body, B.BLANK, proof=marks()) + lab, PWp, PHp, f"-3 -3 {PWp} {PHp}"))
    n = len(arts)
    old = B.OUT; B.OUT = OUT
    books = [B.book(f"REFILL-{n}-signs-BACK-PREVIEW", pv, VW, VH),
             B.book(f"REFILL-{n}-signs-BACK-PRINT", pp, B.PW + 6, B.PH + B.FOOT + 6),
             B.book(f"REFILL-{n}-signs-BACK-PROOF-cut-bend-nfc", pp, B.PW + 6, B.PH + B.FOOT + 6, proof=True)]
    B.OUT = old
    json.dump(dict(jobs=jobs, qrs=qrs, books=books), open(f"{OUT}/_manifest.json", "w"))
    print(len(jobs), "back pages,", sum(b["pages"] for b in books), "book pages")


if __name__ == "__main__":
    main(sys.argv[1:] or B.CFG["tables"])
