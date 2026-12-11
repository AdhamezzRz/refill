"""The character's drawing lines as vector paths (potrace), in the figure's local millimetres."""
import cv2, numpy as np, potrace
from geom import ROOT, figure_raw

UP = 3  # trace at 3x for smooth curves

def lines_path():
    _, k, (x0, y0) = figure_raw()
    L = cv2.imread(f"{ROOT}/source/figure-lines.png", 0)
    L = cv2.resize(L, None, fx=UP, fy=UP, interpolation=cv2.INTER_CUBIC)
    L = cv2.GaussianBlur(L, (5, 5), 0)
    bm = potrace.Bitmap(~(L > 110))   # potracer traces the False pixels
    path = bm.trace(turdsize=12, turnpolicy=potrace.POTRACE_TURNPOLICY_MINORITY, alphamax=1.0, opticurve=True, opttolerance=0.3)
    f = lambda p: f"{(p.x / UP - x0) * k:.3f} {(p.y / UP - y0) * k:.3f}"
    out = []
    for curve in path:
        out.append("M" + f(curve.start_point))
        for s in curve.segments:
            if s.is_corner:
                out.append("L" + f(s.c) + " L" + f(s.end_point))
            else:
                out.append("C" + f(s.c1) + " " + f(s.c2) + " " + f(s.end_point))
        out.append("Z")
    return " ".join(out)

if __name__ == "__main__":
    p = lines_path(); print(len(p), "chars")
