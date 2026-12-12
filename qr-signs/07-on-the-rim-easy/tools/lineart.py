"""His drawing lines as vector paths (potrace), in the sign's millimetres."""
import cv2, potrace
from geom import ROOT

UP = 3

def lines_path(info):
    k, ox, ly = info["k"], info["ox"], info["ly"]
    L = cv2.imread(f"{ROOT}/source/sit-lines.png", 0)
    # source is dark lines on white; potracer traces the False pixels, i.e. the lines
    L = cv2.GaussianBlur(cv2.resize(L, None, fx=UP, fy=UP, interpolation=cv2.INTER_CUBIC), (5, 5), 0)
    path = potrace.Bitmap(L > 110).trace(turdsize=12, turnpolicy=potrace.POTRACE_TURNPOLICY_MINORITY,
                                            alphamax=1.0, opticurve=True, opttolerance=0.3)
    f = lambda p: f"{p.x / UP * k + ox:.3f} {(p.y / UP - ly) * k:.3f}"
    out = []
    for c in path:
        out.append("M" + f(c.start_point))
        for s in c.segments:
            out.append(("L" + f(s.c) + " L" + f(s.end_point)) if s.is_corner else ("C" + f(s.c1) + " " + f(s.c2) + " " + f(s.end_point)))
        out.append("Z")
    return " ".join(out)
