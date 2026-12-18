#!/usr/bin/env python3
"""Trace two poses of the REFILL character from the campaign character sheet
into vector outlines: the drawing lines and a filled silhouette for each.

Writes source/<pose>.json  {"w", "h", "ledge", "lines": d, "fill": d}
in the pose's pixel units (after a 2x upscale), ready for build.py.
"""
import os, json, cv2, numpy as np, potrace

HERE = os.path.dirname(os.path.abspath(__file__))
SHEET = os.path.join(HERE, '../../campaign/source/gen/charsheet.jpg')
POSES = {                     # x, y, w, h on the 2688 x 1520 sheet
    'sit': (1803, 314, 485, 854),     # sitting on a ledge, sipping a cup
    'pencil': (830, 262, 548, 1036),  # walking with the big pencil
}
PAD, UP = 24, 2


def trace(mask):
    bm = potrace.Bitmap(mask == 0)          # potracer traces the False pixels
    path = bm.trace(turdsize=6, turnpolicy=potrace.POTRACE_TURNPOLICY_MINORITY,
                    alphamax=1.0, opticurve=True, opttolerance=0.2)
    out = []
    for curve in path:
        s = curve.start_point
        out.append(f'M{s.x:.1f} {s.y:.1f}')
        for seg in curve.segments:
            e = seg.end_point
            if seg.is_corner:
                out.append(f'L{seg.c.x:.1f} {seg.c.y:.1f}L{e.x:.1f} {e.y:.1f}')
            else:
                out.append(f'C{seg.c1.x:.1f} {seg.c1.y:.1f} {seg.c2.x:.1f} {seg.c2.y:.1f} {e.x:.1f} {e.y:.1f}')
        out.append('Z')
    return ''.join(out)


def pose(name, x, y, w, h):
    im = cv2.imread(SHEET)[y - PAD:y + h + PAD, x - PAD:x + w + PAD]
    im = cv2.resize(im, None, fx=UP, fy=UP, interpolation=cv2.INTER_CUBIC)
    hsv = cv2.cvtColor(im, cv2.COLOR_BGR2HSV)
    g = cv2.GaussianBlur(cv2.cvtColor(im, cv2.COLOR_BGR2GRAY), (3, 3), 0)
    lines = ((g > 165) & (hsv[:, :, 1] < 75)).astype(np.uint8) * 255
    n, lab, st, _ = cv2.connectedComponentsWithStats(lines)
    for i in range(1, n):                          # specks
        if st[i, cv2.CC_STAT_AREA] < 40 * UP * UP:
            lines[lab == i] = 0
    ledge = None
    if name == 'sit':                              # the ledge he sits on: the longest row
        rows = (lines > 0).sum(1)
        ledge = int(np.argmax(rows[400 * UP:650 * UP]) + 400 * UP)
    body = cv2.morphologyEx(lines, cv2.MORPH_CLOSE, np.ones((11 * UP, 11 * UP), np.uint8))
    filled = body.copy()
    ff = np.zeros((filled.shape[0] + 2, filled.shape[1] + 2), np.uint8)
    cv2.floodFill(filled, ff, (0, 0), 128)
    sil = (filled != 128).astype(np.uint8) * 255
    sil = cv2.morphologyEx(sil, cv2.MORPH_OPEN, np.ones((5 * UP, 5 * UP), np.uint8))
    n, lab, st, _ = cv2.connectedComponentsWithStats((sil > 0).astype(np.uint8))
    keep = 1 + np.argsort(st[1:, cv2.CC_STAT_AREA])[::-1]
    big = st[keep[0], cv2.CC_STAT_AREA]
    sil = np.isin(lab, [k for k in keep if st[k, cv2.CC_STAT_AREA] > big * 0.02]).astype(np.uint8) * 255
    if name == 'sit':                              # drop the drawn ledge outside his body
        band = slice(ledge - 14 * UP, ledge + 14 * UP)
        core = cv2.erode(sil, np.ones((25 * UP, 25 * UP), np.uint8))
        for xx in range(sil.shape[1]):
            if not core[:, xx].any():
                lines[band, xx] = 0
                sil[band, xx] = 0
        sil = cv2.morphologyEx(sil, cv2.MORPH_OPEN, np.ones((9 * UP, 9 * UP), np.uint8))
    lines[sil == 0] = 0
    data = {'w': sil.shape[1], 'h': sil.shape[0], 'ledge': ledge,
            'lines': trace(lines), 'fill': trace(sil)}
    os.makedirs(os.path.join(HERE, 'source'), exist_ok=True)
    json.dump(data, open(os.path.join(HERE, 'source', f'{name}.json'), 'w'))
    cv2.imwrite(os.path.join(HERE, 'source', f'{name}-check.png'),
                np.where(lines > 0, 0, np.where(sil > 0, 200, 255)).astype(np.uint8))
    print(name, sil.shape, 'ledge', ledge, 'path chars', len(data['lines']))


if __name__ == '__main__':
    for k, v in POSES.items():
        pose(k, *v)
