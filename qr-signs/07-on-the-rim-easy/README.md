# 07 · On the Rim, Easy

This is **05 On the Rim**, the same picture, made the easy way: **two flat parts from one 5 mm sheet**,
slotted together. No glue, no layered saucer.

![On the Rim, Easy](renders/1-hero.jpg)

## What stays and what changes

The picture is the same as 05: the giant REFILL cup, our man sitting on the rim sipping his coffee,
and the steam rising out of the cup that writes ***refill***.

| | 05 On the Rim | **07 On the Rim, Easy** |
|---|---|---|
| Parts per sign | 4 (sign + 3-layer saucer) | **2 (sign + foot)** |
| Glue | yes, the saucer layers | **no** |
| Saucer | 3 stacked ellipses | **part of the sign's own outline** |
| Stand | foot tab in a glued slot | **cross foot, slot into slot** |
| Print | both faces | **front only; back optional; or a vinyl sticker** |
| Assembly | glue, clamp, wait, fit | **slide the two parts together** |
| Machine | CO₂ laser | CO₂ laser |

It still needs a **laser**. A 3 mm router bit would fill the loops of the script word and lose his
fingers and hair. We tried it, and the word stopped reading as *refill*. Laser shops are the most common
kind anyway, and the cut is one outline plus the small letter holes.

| | |
|---|---|
| ![on the rim](renders/3-on-the-rim.jpg) | ![foot](renders/4-foot.jpg) |
| ![front](renders/2-front.jpg) | ![back](renders/5-back-rate.jpg) |

## Size

The sign is **135 × 155 mm**, so it stands **15.5 cm** tall. The foot is **90 × 14 mm** and crosses it
at 90°, so it is 90 mm deep at the base.

## Cut (CO₂ laser, 5 mm white acrylic)

Files are in `build/cut/`, as DXF and SVG in mm.

| | Part | Qty | Size (mm) | Notes |
|---|---|---|---|---|
| A | The sign | 1 | 135.2 × 154.6 | One outline, plus 6 small letter holes. A 5.3 mm slot runs **up from the bottom**. |
| B | The foot | 1 | 90.0 × 14.0 | A low arch. A 5.3 mm slot runs **down from the top**. |

- `SHEET-5mm_one-sign.dxf` nests one sign (A + B) on **243 × 167 mm**.
- All **12 signs** fit on a **1000 × 520 mm** piece of 5 mm white (4 × 3).
- The build checks that both parts are **one piece**, with nothing loose, and at least **3 mm wide
  everywhere**: the steam strokes are 3.4 mm.
- Cut the small letter holes first, then the outer line. This is the default order in laser software.
- **Slot width:** 5.3 mm suits a 5.0 mm sheet. Have the shop measure the sheet and set `SLOT_W` in
  `tools/geom.py` to **thickness + 0.3 mm**. Then rebuild.

## Print

There is one folder per table, `build/tables/table-NN/`, with `pdf/` (vector) and `png/` (600 dpi):

- `1-FRONT-order`: REFILL on the lid, the order QR (40 mm), SCAN TO ORDER with the Arabic line, the
  table number, and his drawing.
- `2-BACK-rate_optional`: laid out on the mirrored outline. It has HOW WAS IT? with قولنا رأيك, the
  rate QR (40 mm), the table number, and his silhouette in solid espresso.

Choose one of these two print options:

1. **UV flatbed print** in espresso #352317, straight onto the acrylic. This is the best finish.
2. **Vinyl sticker:** print `1-FRONT-order.pdf` on white vinyl and contour-cut it with
   `STICKER_front_contour-cut.dxf` (1 mm inside the edge). Stick it on.

The steam word stays unprinted: white acrylic, like steam. Print stays at least 1.2 mm inside the cut edge.

## Assembly (10 seconds)

1. Hold the foot B flat side down, with its slot facing up.
2. Slide the sign A down onto it, slot into slot, until both sit flat on the table.

## QR codes

- Error correction H, version 5, 40 mm, square eyes.
- `python3 tools/verify.py` decodes all **24** codes (12 tables × order + rate) with ZXing and OpenCV.
  All pass.

## Rebuild

```bash
cd qr-signs/07-on-the-rim-easy
pip install shapely segno ezdxf opencv-python-headless potracer uharfbuzz fonttools zxing-cpp
python3 tools/geom.py             # prints the one-piece / 3 mm checks for both parts
python3 tools/build.py            # faces for every table + cut files
DPI=600 node tools/render.js && DPI=600 python3 tools/verify.py
```

3D renders: `cd tools/3d && npm i three@0.160.0 && python3 prep.py 07 && node shoot.js '[["1-hero","rest","hero"]]'`.
The `cam` options are hero, front, back, him and foot.

Tuning lives at the top of `tools/geom.py`: `FIG_H` (his size), `HAND_X` (where he sits), `WORD_EM`
and `WORD_STROKE` (the steam word), `SAUCER_W`, `FOOT_L` and `FOOT_H`, and `SLOT_W`.

## Source and licences

The figure is the sitting pose from `campaign/source/gen/charsheet.jpg` (see `05-on-the-rim`). The
steam lettering is set in **Sacramento** (SIL Open Font License, `source/fonts/OFL-Sacramento.txt`).
