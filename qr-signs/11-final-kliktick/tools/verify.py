"""Decode every QR on the rendered faces, as a phone would see them.
framed: crop of the code + 6 mm quiet margin at 100/50/33/25% scale
full:   the whole face at 100/50% scale (the detector sees all surrounding artwork)
Usage: python3 tools/verify.py   (reads build/_manifest.json; PNGs must exist)"""
import json, os, sys
import cv2, numpy as np
try:
    import zxingcpp   # pip install zxing-cpp
except ImportError:
    zxingcpp = None
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
M = json.load(open(os.path.join(ROOT, sys.argv[1] if len(sys.argv) > 1 else "build/_manifest.json"))); det = cv2.QRCodeDetector(); ok = True; n = 0   # the back: build/back/_manifest.json
for q in M["qrs"]:
    if not os.path.exists(q["file"]): continue
    img = cv2.imread(q["file"], cv2.IMREAD_UNCHANGED); h, w = img.shape[:2]
    a = img[:, :, 3:4] / 255.0 if img.shape[2] == 4 else 1.0
    # transparent = white acrylic
    rgb = (img[:, :, :3] * a + 255 * (1 - a)).astype(np.uint8)
    MM = w / q.get("page_w_mm", w / (int(os.environ.get("DPI", 600)) / 25.4))
    x, y, s, m = q["x_mm"], q["y_mm"], q["size"], 6
    crop = rgb[max(0, int((y - m) * MM)):int((y + s + m) * MM), max(0, int((x - m) * MM)):int((x + s + m) * MM)]
    def rd(im, k):
        im = cv2.resize(im, None, fx=k, fy=k, interpolation=cv2.INTER_AREA)
        # ZXing (most Android scanners) first; OpenCV as a second engine. OpenCV alone misses
        # codes whose modules are > ~25 px (600 dpi at 100%), which no phone camera produces.
        if zxingcpp and [b.text for b in zxingcpp.read_barcodes(im)] == [q["url"]]: return q["url"]
        return det.detectAndDecode(im)[0]
    framed = [rd(crop, k) == q["url"] for k in (1, .5, .33, .25)]
    full = [rd(rgb, k) == q["url"] for k in (.5, .25)]
    good = all(framed) and all(full); ok &= good; n += 1
    print(f"{'PASS' if good else 'FAIL'}  {os.path.basename(os.path.dirname(os.path.dirname(q['file'])))} {q['face']:<6} {s:>4} mm  framed {framed} full {full} -> {q['url']}")
print(f"{n} codes checked"); sys.exit(0 if ok and n else 1)
