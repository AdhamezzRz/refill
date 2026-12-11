"""Cut the sitting pose out of the character sheet: a filled silhouette and the drawing lines,
mirrored so he grips the lid with his left (our left) hand and his legs hang to the right.
The ledge he sits on in the drawing is removed outside his body; the lid replaces it."""
import os, cv2, numpy as np
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SHEET = f"{ROOT}/../../campaign/source/gen/charsheet.jpg"
X, Y, W, H, PAD = 1803, 314, 485, 854, 30
im = cv2.imread(SHEET)[Y - PAD:Y + H + PAD, X - PAD:X + W + PAD]
hsv = cv2.cvtColor(im, cv2.COLOR_BGR2HSV); g = cv2.cvtColor(im, cv2.COLOR_BGR2GRAY)
lines = ((g > 170) & (hsv[:, :, 1] < 70)).astype(np.uint8) * 255
# the ledge: a long horizontal run of line pixels; find its row
rows = (lines > 0).sum(1); ly = int(np.argmax(rows[400:650]) + 400)
band = slice(ly - 9, ly + 10)
# remove ledge pixels left of the thigh and right of the gripping hand
cols = np.where(lines[band].max(0) > 0)[0]
body = cv2.morphologyEx(lines, cv2.MORPH_CLOSE, np.ones((9, 9), np.uint8))
filled = body.copy(); ff = np.zeros((filled.shape[0] + 2, filled.shape[1] + 2), np.uint8)
cv2.floodFill(filled, ff, (0, 0), 128); sil = (filled != 128).astype(np.uint8) * 255
# ledge stubs: columns in the band where the silhouette is thinner than 24 px vertically
for x in range(sil.shape[1]):
    col = sil[:, x] > 0; seg = col[ly - 40:ly + 40]
    if seg.any() and seg.sum() < 24 and col[:ly - 40].sum() == 0 and col[ly + 40:].sum() == 0:
        sil[:, x] = 0; lines[:, x] = 0
sil = cv2.morphologyEx(sil, cv2.MORPH_OPEN, np.ones((7, 7), np.uint8))
n, lab, st, _ = cv2.connectedComponentsWithStats((sil > 0).astype(np.uint8))
sil = ((lab == 1 + np.argmax(st[1:, cv2.CC_STAT_AREA])) * 255).astype(np.uint8)
lines[sil == 0] = 0
cv2.imwrite(f"{ROOT}/source/sit-silhouette.png", cv2.flip(sil, 1))
cv2.imwrite(f"{ROOT}/source/sit-lines.png", cv2.flip(255 - lines, 1))   # dark lines on white
open(f"{ROOT}/source/sit-ledge.txt", "w").write(str(ly))
print("ledge row", ly, "size", sil.shape)
