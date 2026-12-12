"""ON THE RIM · EASY: every outline in millimetres (y down). Lid top is y = 0.

The same picture as 05 (the REFILL cup, our man sitting on the rim, the steam writing "refill"),
made the easy way: two flat parts from one 5 mm sheet, slotted together at 90 degrees, no glue.
  A  the sign, standing on a saucer that is part of the same outline
  B  a low arched foot that crosses A at the bottom
The outline keeps 05's fine detail (the script word, his fingers, his hair), so it is cut on a laser.
The foot is bold and simple.
"""
import math, os
import cv2, numpy as np
from shapely import affinity
from shapely.geometry import LineString, Point, Polygon, box
from shapely.ops import unary_union
from textgeom import text_shape

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

T = 5.0                    # acrylic
SLOT_W = T + 0.3           # slot width (sheet tolerance + cut); set to measured thickness + 0.3
ROUTER_R = 2.0             # rounding for the simple foot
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
WORD_STROKE = 3.4          # finished width of the steam line, as in 05
SAUCER_W, SAUCER_H = 132.0, 11.0           # capsule saucer, part of the sign
FOOT_L, FOOT_H = 90.0, 14.0                # the cross foot (B)


def smooth(g, r):
    return g.buffer(r, join_style=1).buffer(-2 * r, join_style=1).buffer(r, join_style=1)


def round_corners(g, r):
    """Close (rounds inside corners, fills gaps under 2r) then open (removes necks thinner than 2r)."""
    return g.buffer(r, join_style=1).buffer(-r, join_style=1).buffer(-r, join_style=1).buffer(r, join_style=1)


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
    # saucer under the cup, part of the same outline
    cy = LID_T + SIDE
    cup_bottom = cy + R
    saucer = LineString([(R - SAUCER_W / 2 + SAUCER_H / 2, 0), (R + SAUCER_W / 2 - SAUCER_H / 2, 0)]).buffer(SAUCER_H / 2, 64)
    saucer = affinity.translate(saucer, 0, cup_bottom - 2.0 + SAUCER_H / 2)
    sign = unary_union([body, L, fig, steam, saucer]).buffer(0.01).buffer(-0.01)
    sign = smooth(sign, 0.6)
    y_floor = sign.bounds[3]
    # cross-halving: A gets a slot up from the bottom, B a slot down from the top, each half the foot
    # height + 1 mm, round end included (a router leaves a round end anyway)
    depth = FOOT_H / 2 + 1.0
    slotA = box(R - SLOT_W / 2, y_floor - depth + SLOT_W / 2, R + SLOT_W / 2, y_floor + 1).union(
        Point(R, y_floor - depth + SLOT_W / 2).buffer(SLOT_W / 2, 64))
    plate = sign.difference(slotA)
    # foot: a low arch on a 6.5 mm sole with round ends
    foot = affinity.scale(Point(0, 0).buffer(1, 256), FOOT_L / 2, FOOT_H).intersection(box(-FOOT_L, -FOOT_H, FOOT_L, 0))
    foot = affinity.translate(foot, FOOT_L / 2, FOOT_H)
    sole = LineString([(3.25, FOOT_H - 3.25), (FOOT_L - 3.25, FOOT_H - 3.25)]).buffer(3.25, 64).union(
        box(3.25, FOOT_H - 3.25, FOOT_L - 3.25, FOOT_H))
    foot = round_corners(foot.union(sole), ROUTER_R)
    slotB = box(FOOT_L / 2 - SLOT_W / 2, -1, FOOT_L / 2 + SLOT_W / 2, depth - SLOT_W / 2).union(
        Point(FOOT_L / 2, depth - SLOT_W / 2).buffer(SLOT_W / 2, 64))
    B = foot.difference(slotB)
    return dict(plate=plate, B=B, fig=fig, fig_info=fi, body=body, lid=L, steam=steam, word=W, saucer=saucer,
                y_floor=y_floor, cup_cy=cy, lid_x1=lid_x1, word_info=winfo)


def checks(P):
    out = {}
    for k in ("plate", "B"):
        g = P[k]
        one = g.geom_type == "Polygon"
        eroded = g.buffer(-MIN_W / 2 + 0.05)
        holds = eroded.geom_type == "Polygon"
        out[k] = dict(single_piece=one, holes=len(g.interiors) if one else None, min_width_ok=holds,
                      loose_bits=[] if holds else sorted(round(x.area, 1) for x in eroded.geoms)[:-1],
                      size=[round(g.bounds[2] - g.bounds[0], 1), round(g.bounds[3] - g.bounds[1], 1)])
    return out


if __name__ == "__main__":
    P = parts(); print(checks(P)); print("figure", [round(v, 1) for v in P["fig"].bounds], "word", [round(v, 1) for v in P["word"].bounds], P["word_info"])
