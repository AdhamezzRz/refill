"""PEEK: every outline in millimetres (y down). The lid's top edge is y = 0.

The easy one. Two flat parts from one 5 mm sheet, slotted together at 90 degrees (no glue):
  A  the sign: a giant REFILL cup on its saucer, with him hiding behind it. Only his head
     and his two hands show over the lid, and a speech bubble says "Refill?".
  B  the foot: a low arch that crosses A at the bottom and keeps it upright.
Shapes are bold and rounded, so a laser or a CNC router (3 mm bit) can cut it:
every inside corner has at least ROUTER_R radius, and nothing is narrower than MIN_W.
"""
import math, os
import cv2, numpy as np
from shapely import affinity
from shapely.geometry import LineString, Point, Polygon, box
from shapely.ops import unary_union

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

T = 5.0                 # sheet
SLOT_W = T + 0.3        # slot width (sheet tolerance + cut)
ROUTER_R = 2.0          # smallest inside-corner radius (a 3 mm router bit needs 1.5)
MIN_W = 6.0             # narrowest part anywhere
# cup (REFILL icon proportions) on a saucer
BODY_W = 92.0; R = BODY_W / 2; SIDE = BODY_W * 9.5 / 25
LID_T = 9.0; LID_W = BODY_W * 34 / 25
SAUCER_W, SAUCER_H = 132.0, 11.0
# him
HEAD_H = 54.0           # crown to the bottom of the crop
HEAD_X = 8.0            # head centre, right of the cup centre
CHIN_SINK = 10.0        # how much of the head (from the bottom) hides behind the lid
HAND_DX = 29.0          # hands, either side of the head
HAND_W, HAND_H = 17.0, 8.0
# foot
FOOT_L, FOOT_H = 90.0, 18.0


def round_corners(g, r):
    """Close (rounds inside corners) then open (removes necks thinner than 2r)."""
    return g.buffer(r, join_style=1).buffer(-r, join_style=1).buffer(-r, join_style=1).buffer(r, join_style=1)


def head():
    s = cv2.imread(f"{ROOT}/source/head-silhouette.png", 0)
    cs, _ = cv2.findContours((s > 127).astype(np.uint8), cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)
    c = max(cs, key=cv2.contourArea)[:, 0, :].astype(float)
    k = HEAD_H / (c[:, 1].max() - c[:, 1].min())
    cx = (c[:, 0].min() + c[:, 0].max()) / 2; y1 = c[:, 1].max()
    ox, oy = R + HEAD_X - cx * k, CHIN_SINK - y1 * k
    poly = Polygon([(x * k + ox, y * k + oy) for x, y in c]).buffer(0)
    return poly, dict(k=k, ox=ox, oy=oy)


def hand(cx):
    """Back of a hand over the lid: four knuckles in a soft row."""
    knuckles = [Point(cx - HAND_W / 2 + 2.75 + i * (HAND_W - 5.5) / 3, -HAND_H + 2.9).buffer(2.9, 64) for i in range(4)]
    palm = box(cx - HAND_W / 2, -HAND_H + 2.9, cx + HAND_W / 2, 1.0)
    return unary_union(knuckles + [palm])


def bubble(head_poly):
    hx0, hy0, hx1, hy1 = head_poly.bounds
    bw, bh = 40.0, 17.0
    bx1 = hx0 + 3.0; by0 = hy0 + 2.0                     # sits up and to the left of his head
    body = box(bx1 - bw, by0, bx1, by0 + bh).buffer(0)
    body = body.buffer(-bh / 2 + 0.01, join_style=1).buffer(bh / 2 - 0.01, join_style=1)   # capsule
    tail = Polygon([(bx1 - 12, by0 + bh - 3), (bx1 - 2, by0 + bh - 3), (hx0 + 6, by0 + bh + 8)])
    return unary_union([body, tail]), (bx1 - bw, by0, bx1, by0 + bh)


def cup():
    body = box(0, LID_T - 1, BODY_W, LID_T + SIDE).union(Point(R, LID_T + SIDE).buffer(R, 256))
    lid = LineString([(R - LID_W / 2 + LID_T / 2, LID_T / 2), (R + LID_W / 2 - LID_T / 2, LID_T / 2)]).buffer(LID_T / 2, 64)
    return body, lid


def parts():
    h, hi = head()
    body, lid = cup()
    hands = [hand(R + HEAD_X - HAND_DX), hand(R + HEAD_X + HAND_DX)]
    bub, bub_box = bubble(h)
    # the cup sits on a saucer with a flat bottom (it stands on this edge)
    cup_bottom = LID_T + SIDE + R
    saucer = LineString([(R - SAUCER_W / 2 + SAUCER_H / 2, 0), (R + SAUCER_W / 2 - SAUCER_H / 2, 0)]).buffer(SAUCER_H / 2, 64)
    saucer = affinity.translate(saucer, 0, cup_bottom - 2.0 + SAUCER_H / 2)
    sign = unary_union([body, lid, h, *hands, bub, saucer])
    sign = round_corners(sign, ROUTER_R)
    y_floor = sign.bounds[3]
    # cross-halving: A gets a slot from the bottom, B a slot from the top; each goes half the foot height,
    # plus the slot's round end (a router leaves a round end; the extra depth lets the parts seat fully)
    depth = FOOT_H / 2 + 1.0                                              # each slot, round end included
    slotA = box(R - SLOT_W / 2, y_floor - depth + SLOT_W / 2, R + SLOT_W / 2, y_floor + 1).union(
        Point(R, y_floor - depth + SLOT_W / 2).buffer(SLOT_W / 2, 64))
    A = sign.difference(slotA)
    # foot: a low arch, flat bottom, slot from the top in the middle
    foot = affinity.scale(Point(0, 0).buffer(1, 256), FOOT_L / 2, FOOT_H).intersection(box(-FOOT_L, -FOOT_H, FOOT_L, 0))
    foot = affinity.translate(foot, FOOT_L / 2, FOOT_H)                    # y from 0 (top) to FOOT_H (floor)
    # a 6.5 mm sole with round ends, so the arch's tips never get thinner than MIN_W
    sole = LineString([(3.25, FOOT_H - 3.25), (FOOT_L - 3.25, FOOT_H - 3.25)]).buffer(3.25, 64).union(
        box(3.25, FOOT_H - 3.25, FOOT_L - 3.25, FOOT_H))
    foot = round_corners(foot.union(sole), ROUTER_R)
    slotB = box(FOOT_L / 2 - SLOT_W / 2, -1, FOOT_L / 2 + SLOT_W / 2, depth - SLOT_W / 2).union(
        Point(FOOT_L / 2, depth - SLOT_W / 2).buffer(SLOT_W / 2, 64))
    B = foot.difference(slotB)
    return dict(A=A, B=B, head=h, head_info=hi, hands=hands, bubble=bub, bubble_box=bub_box, body=body, lid=lid,
                saucer=saucer, y_floor=y_floor, cup_bottom=cup_bottom)


def checks(P):
    out = {}
    for k in ("A", "B"):
        g = P[k]
        out[k] = dict(one_piece=g.geom_type == "Polygon",
                      min_width_ok=g.buffer(-MIN_W / 2 + 0.05).geom_type == "Polygon",
                      size=[round(g.bounds[2] - g.bounds[0], 1), round(g.bounds[3] - g.bounds[1], 1)])
    return out


if __name__ == "__main__":
    P = parts(); print(checks(P)); print("head", [round(v, 1) for v in P["head"].bounds], "bubble", [round(v, 1) for v in P["bubble_box"]])
