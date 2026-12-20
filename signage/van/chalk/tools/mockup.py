"""Lay the art on the van photo. Painted panels: the art is multiplied by the van's light and shade.
Cargo windows (one-way vision film): the print sits on the glass, so it keeps its own tone with a touch of glass."""
import os, sys, cv2, numpy as np
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); B = f"{ROOT}/" + (sys.argv[1] if len(sys.argv) > 1 else "build")
S = 2
src = cv2.imread(f"{ROOT}/../source-van.jpg")
lens = np.zeros(src.shape[:2], np.uint8); cv2.circle(lens, (101, 704), 56, 255, -1)
src = cv2.inpaint(src, lens, 9, cv2.INPAINT_TELEA)
big = cv2.resize(src, None, fx=S, fy=S, interpolation=cv2.INTER_LANCZOS4)
cw0 = np.load(f"{B}/cargo-win-A.npy").astype(np.uint8)
for side in "AB":
    photo = big[:, ::-1].copy() if side == "B" else big.copy()
    cw = cw0[:, ::-1] if side == "B" else cw0
    cw = cv2.GaussianBlur(cv2.resize(cw * 255, (photo.shape[1], photo.shape[0]), interpolation=cv2.INTER_NEAREST).astype(np.float32), (5, 5), 0)[:, :, None] / 255
    art = cv2.imread(f"{B}/art-{side}.png", cv2.IMREAD_UNCHANGED).astype(np.float32) / 255
    a = art[:, :, 3:4]; rgb = art[:, :, :3]
    g = cv2.GaussianBlur(cv2.cvtColor(photo, cv2.COLOR_BGR2GRAY).astype(np.float32), (3, 3), 0)
    shade = np.clip(g / 236.0, 0.45, 1.12)[:, :, None]
    spec = np.clip((g - 238) / 17.0, 0, 1)[:, :, None] * 0.18
    painted = np.clip(rgb * shade + spec, 0, 1)
    glass = np.clip(rgb * 0.9 + photo.astype(np.float32) / 255 * 0.12, 0, 1)
    wrapped = painted * (1 - cw) + glass * cw
    out = photo.astype(np.float32) / 255 * (1 - a) + wrapped * a
    cv2.imwrite(f"{B}/mockup-{side}.jpg", (out * 255).astype(np.uint8), [cv2.IMWRITE_JPEG_QUALITY, 93])
print("mockups A, B")
