"""ON THE RIM: every outline in millimetres (y down). Lid top is y = 0.

One 5 mm white acrylic piece, contour-cut all round: the REFILL cup, its lid, our man sitting on the
rim with his legs over the side, and the steam rising out of the cup that writes "refill".
It stands in a three-layer stepped saucer.
"""
import math, os
import cv2, numpy as np
from shapely import affinity
from shapely.geometry import LineString, Point, Polygon, box
from shapely.ops import unary_union
from textgeom import text_shape

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

T = 5.0                    # acrylic
SLOT_PLAY = 0.2
MIN_W = 3.0                # nothing narrower than this anywhere
# the cup: REFILL icon proportions (body 25 wide, 9.5 straight, 12.5 radius; lid line 34 wide)
BODY_W = 86.0
R = BODY_W / 2
SIDE = BODY_W * 9.5 / 25   # straight part of the wall
LID_T = 8.0                # lid band, round ends
LID_L = 12.0               # lid overhang on the left
FIG_H = 84.0               # him, head to shoe, seated
HAND_X = 72.0              # where his gripping hand lands on the lid
WORD = "refill"
WORD_EM = 52.0
WORD_STROKE = 3.4          # finished width of the steam line
FOOT_W, FOOT_H = 30.0, 9.0
BASE = [(140, 56), (120, 48), (100, 40)]   # bottom to top; the top two carry the foot slot


def smooth(g, r):
    return g.buffer(r, join_style=1).buffer(-2 * r, join_style=1).buffer(r, join_style=1)


def figure():
    """Silhouette in mm, seated so the drawing's ledge is at y = 0, gripping hand at HAND_X."""
    s = cv2.imread(f"{ROOT}/source/sit-silhouette.png", 0)
    ly = int(open(f"{ROOT}/source/sit-ledge.txt").read())
    cs, _ = cv2.findContours((s > 127).astype(np.uint8), cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)
    c = max(cs, key=cv2.contourArea)[:, 0, :].astype(float)
    k = FIG_H / (c[:, 1].max() - c[:, 1].min())
    # gripping hand = leftmost silhouette pixel within 30 px of the ledge
    near = c[np.abs(c[:, 1] - ly) < 30]; hx = near[:, 0].min()
    ox = HAND_X - hx * k
    poly = Polygon([(x * k + ox, (y - ly) * k) for x, y in c]).buffer(0)
    return smooth(poly, 0.5).simplify(0.04), dict(k=k, ox=ox, ly=ly)


def cup():
    body = box(0, LID_T - 1, BODY_W, LID_T + SIDE).union(Point(R, LID_T + SIDE).buffer(R, 256))
    return body


def lid(x1):
    return LineString([(-LID_L + LID_T / 2, LID_T / 2), (x1 - LID_T / 2, LID_T / 2)]).buffer(LID_T / 2, 64)


def wisp(p0, p1, amp=4.0, w=WORD_STROKE, n=60):
    """A steam line: an S-curve from p0 to p1."""
    (x0, y0), (x1, y1) = p0, p1
    pts = []
    for i in range(n + 1):
        t = i / n
        x = x0 + (x1 - x0) * t + amp * math.sin(t * 2 * math.pi) * (1 - t * 0.3)
        y = y0 + (y1 - y0) * t
        pts.append((x, y))
    return LineString(pts).buffer(w / 2, 32)


def word(x_left, baseline):
    g, _ = text_shape(f"{ROOT}/source/fonts/Sacramento-Regular.ttf", WORD, WORD_EM)
    # drop the dot of the i: it would be a loose piece. The steam is the dot (see wisps).
    parts = sorted(g.geoms, key=lambda p: -p.area) if g.geom_type == "MultiPolygon" else [g]
    main = parts[0]
    # Sacramento is monoline; grow it to WORD_STROKE
    stroke0 = 2 * main.area / main.length
    main = main.buffer((WORD_STROKE - stroke0) / 2, 32)
    bx0 = main.bounds[0]
    return affinity.translate(main, x_left - bx0, baseline), dict(stroke0=stroke0)


def parts():
    fig, fi = figure()
    fx0, fy0, fx1, fy1 = fig.bounds
    lid_x1 = max(BODY_W + 14, fx1 + 4)          # lid runs just past his legs
    L = lid(lid_x1)
    body = cup()
    # steam word: f's long loop is the steam leaving the cup; baseline sits above the lid
    w0, _ = word(0, 0)
    desc = w0.bounds[3]                          # how far the f loop drops below the baseline
    base_y = -desc + 1.2                         # loop dips 1.2 mm into the lid
    W, winfo = word(2.0, base_y)
    # wisps tie the word down at both ends (and stand in for the i's dot)
    wx0, wy0, wx1, wy1 = W.bounds
    lead = wisp((wx0 + 9, 1.0), (wx0 + 2.5, base_y - 3.5), amp=3.0)
    tail = wisp((wx1 - 4, 1.0), (wx1 - 2.0, base_y - 2.0), amp=-2.5)
    steam = unary_union([W, lead, tail])
    # foot tab under the cup
    cy = LID_T + SIDE
    yb = cy + R
    foot = box(R - FOOT_W / 2, cy + math.sqrt(R * R - (FOOT_W / 2) ** 2) - 1, R + FOOT_W / 2, yb + FOOT_H)
    plate = unary_union([body, L, fig, steam, foot]).buffer(0.01).buffer(-0.01)
    plate = smooth(plate, 0.6)
    # base: stepped saucer, centred under the foot
    layers = []
    for i, (bw, bd) in enumerate(BASE):
        e = affinity.scale(Point(0, 0).buffer(1, 256), bw / 2, bd / 2)
        if i >= 1:
            e = e.difference(box(-FOOT_W / 2 - SLOT_PLAY / 2, -T / 2 - SLOT_PLAY / 2, FOOT_W / 2 + SLOT_PLAY / 2, T / 2 + SLOT_PLAY / 2))
        layers.append(e)
    return dict(plate=plate, fig=fig, fig_info=fi, body=body, lid=L, steam=steam, word=W, foot=foot,
                base=layers, base_top_y=yb, cup_cy=cy, lid_x1=lid_x1, word_info=winfo)


def checks(P):
    p = P["plate"]
    one = p.geom_type == "Polygon"
    eroded = p.buffer(-MIN_W / 2 + 0.05)
    holds = eroded.geom_type == "Polygon"
    # where it breaks, report the pieces that would go loose
    loose = [] if holds else sorted(round(g.area, 1) for g in eroded.geoms)[:-1]
    return dict(single_piece=one, holes=len(p.interiors) if one else None, min_width_ok=holds, loose_bits=loose,
                bounds=[round(v, 1) for v in p.bounds])


if __name__ == "__main__":
    P = parts(); print(checks(P)); print("figure", [round(v, 1) for v in P["fig"].bounds], "word", [round(v, 1) for v in P["word"].bounds], P["word_info"])
