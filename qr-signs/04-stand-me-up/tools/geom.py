"""STAND ME UP: the geometry of every part, in millimetres (x right, y down).

The sign is the REFILL cup icon in acrylic: a cup-shaped plate (flat top, rounded bottom corners) with a
lid on top, a shelf at right angles to it that reads as the icon's lid line from the front. The character is
cut out of the front plate, so he fits back into his own pocket. To call the staff, a guest lifts him out and
stands him on the lid.

Parts (all laser-cut from white acrylic):
  front   5 mm  cup plate with the character pocket and a speech-bubble window (finger lift)
  backing 3 mm  solid cup plate, glued behind the front; its front face shows through the pocket
  figure  5 mm  the piece that drops out of the pocket: the character on a small plinth
  lid     5 mm  shelf glued on the plate's top tabs; a slot takes the figure's plinth
  base    4 x 5 mm  stacked 'saucer'; the top two layers have the slot for the plate's foot
"""
import math
import cv2, numpy as np
from shapely.geometry import Polygon, MultiPolygon, box, Point
from shapely.ops import unary_union
from shapely import affinity

import os
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

T_FRONT, T_BACK, T_FIG, T_LID, T_BASE = 5.0, 3.0, 5.0, 5.0, 5.0
SLOT_PLAY = 0.2            # added to every slot width (acrylic sheet tolerance)
FIG_FIT = 0.20             # the working figure is cut on its own, grown by about one laser kerf, so it press-fits its pocket
FIG_FIT_TEST = (0.10, 0.20, 0.30)

# ---- the plate (front view) ----
W, H = 116.0, 168.0        # plate body: flat top at y=0, flat bottom at y=H
R_BOTTOM = 30.0            # the cup's rounded bottom corners
FOOT_W, FOOT_H = 52.0, 9.0 # tab under the plate that goes into the base
TAB_W, TAB_H = 16.0, T_LID # two tabs on top that go into the lid
TAB_X = (10.0, W - 10.0 - TAB_W)

# ---- the figure ----
FIG_H = 124.0              # head to sole
PLINTH_H = T_LID + 3.0     # through the lid, 3 mm showing above it
PLINTH_PAD = 2.5           # plinth is this much wider than the shoes on each side
FIG_X, FIG_Y = 12.0, 21.0  # top-left of the figure's bounding box on the plate

# ---- lid, base ----
LID_W, LID_D = 146.0, 30.0
BASE_W, BASE_D, BASE_LAYERS, BASE_SLOT_LAYERS = 150.0, 62.0, 4, 2


def smooth(p, r=0.35):
    return p.buffer(r, join_style=1).buffer(-2 * r, join_style=1).buffer(r, join_style=1)


def figure_raw():
    """Character silhouette from the charsheet line art, scaled to FIG_H, top-left at (0,0)."""
    s = cv2.imread(f"{ROOT}/source/figure-silhouette.png", 0)
    cs, _ = cv2.findContours((s > 127).astype(np.uint8), cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)
    c = max(cs, key=cv2.contourArea)[:, 0, :].astype(float)
    y0, y1 = c[:, 1].min(), c[:, 1].max(); x0 = c[:, 0].min()
    k = FIG_H / (y1 - y0)
    poly = Polygon([((x - x0) * k, (y - y0) * k) for x, y in c]).buffer(0)
    return poly, k, (x0, y0)


def figure():
    """Silhouette + plinth, local coords (top-left of silhouette bbox at 0,0). Returns polygon and info."""
    sil, k, off = figure_raw()
    sil = smooth(sil, 0.45).simplify(0.04)
    # shoes: the bottom 6 mm of the silhouette
    shoes = sil.intersection(box(-5, FIG_H - 6, 200, FIG_H + 1))
    sx0, _, sx1, _ = shoes.bounds
    plinth = box(sx0 - PLINTH_PAD, FIG_H - 1.2, sx1 + PLINTH_PAD, FIG_H - 1.2 + PLINTH_H)
    plinth = plinth.buffer(1.2, join_style=1).buffer(-1.2, join_style=1)  # soft corners
    shape = unary_union([sil, plinth]).buffer(0)
    return shape, dict(k=k, off=off, plinth=plinth.bounds, sil=sil)


def cup(w=W, h=H, r=R_BOTTOM):
    body = box(0, 0, w, h - r).union(box(r, 0, w - r, h))
    body = body.union(Point(r, h - r).buffer(r, 128)).union(Point(w - r, h - r).buffer(r, 128))
    return body


def plate_outline():
    p = cup()
    p = p.union(box((W - FOOT_W) / 2, H - 1, (W + FOOT_W) / 2, H + FOOT_H))
    for tx in TAB_X:
        p = p.union(box(tx, -TAB_H, tx + TAB_W, 0.5))
    # soften the outer corners of the plate's top (r 1.5) and keep tabs square
    return p.buffer(0)


def bubble(cx, cy, w, h, tail_to):
    """Speech bubble: a rounded rectangle with a short tail ending at tail_to."""
    r = h / 2
    b = box(cx - w / 2 + r, cy - h / 2, cx + w / 2 - r, cy + h / 2)
    b = b.union(Point(cx - w / 2 + r, cy).buffer(r, 64)).union(Point(cx + w / 2 - r, cy).buffer(r, 64))
    tx, ty = tail_to
    base_x = cx - w / 2 + r * 0.9
    tail = Polygon([(base_x, cy + h * 0.10), (base_x + 7.0, cy + h * 0.42), (tx, ty)])
    return smooth(b.union(tail), 0.6)


def parts():
    fig, info = figure()
    fig_on_plate = affinity.translate(fig, FIG_X, FIG_Y)
    sil_on_plate = affinity.translate(info["sil"], FIG_X, FIG_Y)
    # bubble beside the head; its tail just reaches the face so it joins the pocket (finger lift)
    hb = sil_on_plate.intersection(box(0, FIG_Y, W, FIG_Y + 16)).bounds   # head bounds
    head_right, head_mid = hb[2], (hb[1] + hb[3]) / 2
    bub = bubble(head_right + 17.5, FIG_Y + 5.0, 25.0, 11.5, (head_right - 1.2, head_mid + 4.5))
    front = plate_outline().difference(fig_on_plate).difference(bub)
    backing = plate_outline()
    # lid: a slot for each plate tab, and one for the plinth (over the plate's top edge, centred)
    px0, py0, px1, py1 = info["plinth"]; pw = px1 - px0
    lid_x0 = (W - LID_W) / 2   # in plate coordinates
    T_PLATE = T_FRONT + T_BACK
    lid = box(0, 0, LID_W, LID_D).buffer(0)
    lid = Polygon(box(0, 0, LID_W, LID_D).buffer(-3).buffer(3, join_style=1).exterior)
    plate_y0 = (LID_D - T_PLATE) / 2  # plate centred under the lid depth
    slots = [box(tx - lid_x0 - SLOT_PLAY / 2, plate_y0 - SLOT_PLAY / 2, tx - lid_x0 + TAB_W + SLOT_PLAY / 2, plate_y0 + T_PLATE + SLOT_PLAY / 2) for tx in TAB_X]
    stand_x = W / 2 - pw / 2 - lid_x0
    stand = box(stand_x - SLOT_PLAY / 2, plate_y0 + T_FRONT / 2 + T_BACK / 2 - T_FIG / 2 - SLOT_PLAY / 2,
                stand_x + pw + SLOT_PLAY / 2, plate_y0 + T_FRONT / 2 + T_BACK / 2 + T_FIG / 2 + SLOT_PLAY / 2)
    lid = lid.difference(unary_union(slots + [stand]))
    # base: rounded 'saucer' outline; top layers have the foot slot
    base = Point(0, 0).buffer(1, 128)
    base = affinity.scale(base, BASE_W / 2, BASE_D / 2)
    base = affinity.translate(base, BASE_W / 2, BASE_D / 2)
    slot_y = BASE_D / 2 - T_PLATE / 2
    foot = box((BASE_W - FOOT_W) / 2 - SLOT_PLAY / 2, slot_y - SLOT_PLAY / 2, (BASE_W + FOOT_W) / 2 + SLOT_PLAY / 2, slot_y + T_PLATE + SLOT_PLAY / 2)
    base_top = base.difference(foot)
    return dict(front=front, backing=backing, figure=fig, figure_on_plate=fig_on_plate, sil_on_plate=sil_on_plate,
                bubble=bub, lid=lid, base_top=base_top, base=base, info=info,
                lid_x0=lid_x0, plate_y0=plate_y0, stand_x=stand_x, plinth_w=pw)


def min_wall(P):
    """Narrowest bridge of acrylic between the pocket/bubble and the plate edge."""
    holes = unary_union([P["figure_on_plate"], P["bubble"]])
    edge = plate_outline().exterior
    return holes.distance(edge)


if __name__ == "__main__":
    P = parts()
    print("figure bounds", [round(v, 1) for v in P["figure"].bounds], "plinth w", round(P["plinth_w"], 1))
    print("pocket on plate", [round(v, 1) for v in P["figure_on_plate"].bounds])
    print("bubble", [round(v, 1) for v in P["bubble"].bounds])
    print("min wall pocket->edge", round(min_wall(P), 2), "mm")
    print("figure area", round(P["figure"].area), "mm2; narrowest part check")
    # thinnest feature of the figure: erode until it splits
    f = P["figure"]
    for e in [0.4, 0.6, 0.8, 1.0, 1.2, 1.5]:
        g = f.buffer(-e)
        n = len(g.geoms) if isinstance(g, MultiPolygon) else 1
        print(f"  eroded {e} mm -> {n} piece(s)")
