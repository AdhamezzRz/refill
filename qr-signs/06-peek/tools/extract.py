"""His head (crown to chin) from the front-facing pose: a filled silhouette and the drawing lines."""
import os, cv2, numpy as np
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
im = cv2.imread(f"{ROOT}/../../campaign/source/gen/charsheet.jpg")
X0, Y0, X1, Y1 = 140, 222, 340, 425          # head and beard of the 'pockets' pose
crop = im[Y0:Y1, X0:X1]
hsv = cv2.cvtColor(crop, cv2.COLOR_BGR2HSV); g = cv2.cvtColor(crop, cv2.COLOR_BGR2GRAY)
lines = ((g > 170) & (hsv[:, :, 1] < 70)).astype(np.uint8) * 255
closed = cv2.morphologyEx(lines, cv2.MORPH_CLOSE, np.ones((9, 9), np.uint8))
closed[-3:, :] = 255                          # close the bottom so the neck fills
closed[:-3, :3] = 0; closed[:3, :] = 0; closed[:-3, -3:] = 0   # keep a clear border to flood from
ff = closed.copy(); m = np.zeros((ff.shape[0] + 2, ff.shape[1] + 2), np.uint8)
cv2.floodFill(ff, m, (0, 0), 128); sil = (ff != 128).astype(np.uint8) * 255
sil[-3:, :] = 0; sil = cv2.morphologyEx(sil, cv2.MORPH_OPEN, np.ones((5, 5), np.uint8))
n, lab, st, _ = cv2.connectedComponentsWithStats((sil > 0).astype(np.uint8))
sil = ((lab == 1 + np.argmax(st[1:, cv2.CC_STAT_AREA])) * 255).astype(np.uint8)
lines[sil == 0] = 0
cv2.imwrite(f"{ROOT}/source/head-silhouette.png", sil)
cv2.imwrite(f"{ROOT}/source/head-lines.png", 255 - lines)
print("head", sil.shape, "filled px", int((sil > 0).sum()))
