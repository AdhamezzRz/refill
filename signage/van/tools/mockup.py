"""Lay the wrap art on the photo: the art is multiplied by the van's own light and shade, so panel gaps,
handles and the rub strip still read through. Side B uses the mirrored photo. The Google Lens badge in the
corner of the source photo is painted out."""
import os, sys, cv2, numpy as np
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
B = os.path.abspath(sys.argv[1]) if len(sys.argv) > 1 else f"{ROOT}/build"   # v2 passes its own build folder
S = 2
src = cv2.imread(f"{ROOT}/source-van.jpg")
lens = np.zeros(src.shape[:2], np.uint8); cv2.circle(lens, (101, 704), 56, 255, -1)
src = cv2.inpaint(src, lens, 9, cv2.INPAINT_TELEA)
big = cv2.resize(src, None, fx=S, fy=S, interpolation=cv2.INTER_LANCZOS4)
for side in "AB":
    photo = big[:, ::-1].copy() if side == "B" else big.copy()
    art = cv2.imread(f"{B}/art-{side}.png", cv2.IMREAD_UNCHANGED).astype(np.float32) / 255
    a = art[:, :, 3:4]; rgb = art[:, :, :3]
    g = cv2.cvtColor(photo, cv2.COLOR_BGR2GRAY).astype(np.float32)
    g = cv2.GaussianBlur(g, (3, 3), 0)
    shade = np.clip(g / 236.0, 0.45, 1.12)[:, :, None]
    spec = np.clip((g - 238) / 17.0, 0, 1)[:, :, None] * 0.18          # keep the paint's highlights
    wrapped = np.clip(rgb * shade + spec, 0, 1)
    out = photo.astype(np.float32) / 255 * (1 - a) + wrapped * a
    cv2.imwrite(f"{B}/mockup-{side}.jpg", (out * 255).astype(np.uint8), [cv2.IMWRITE_JPEG_QUALITY, 93])
print("mockups A, B")
