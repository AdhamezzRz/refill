# 06 · Peek

This is the easy one: **two flat parts from one 5 mm sheet**, slotted together with no glue and no
layers. Any laser shop can cut it, and so can a CNC router.

![Peek](renders/1-hero.jpg)

## The idea

The sign is a giant REFILL cup on a saucer, and he is hiding behind it. Only his head and his two hands
show over the lid, gripping it, and his speech bubble asks **"Refill?"**.

- **Front (order):** REFILL, the order QR, **SCAN TO ORDER** with اطلب من مكانك، وإحنا نجيبهولك, and the
  table number. His face, hair and beard are printed line art. His fingers curl over the lid.
- **Back (rate, optional):** **HOW WAS IT?** with قولنا رأيك and the rate QR. From behind you see the
  back of his head and his hands in solid espresso. The back print is optional: skip it and the sign
  still works.

| | |
|---|---|
| ![peek](renders/3-peek.jpg) | ![foot](renders/4-foot.jpg) |
| ![front](renders/2-front.jpg) | ![back](renders/5-back-rate.jpg) |

## Why it's easy

| | 04 Stand Me Up | 05 On the Rim | **06 Peek** |
|---|---|---|---|
| Parts per sign | 6 | 4 (3 glued) | **2** |
| Glue | yes | yes | **no** |
| Machine | laser | laser only | **laser or CNC router (3 mm bit)** |
| Thinnest part | not checked | 3 mm | **6 mm** |
| Inside corners | not checked | not checked | **2 mm radius or more** |
| Print | both faces | both faces | **front only, back optional** |

The build checks that every part is one piece, at least **6 mm wide everywhere**, and that every inside
corner has at least a **2 mm** radius, so a 3 mm router bit can follow the whole outline.

## Size

The sign is **132 × 143 mm**, so it stands **14.3 cm** tall. The foot is **90 × 18 mm** and crosses it
at 90°, so it is 90 mm deep at the base.

## Cut (5 mm white acrylic, cast or extruded)

Files are in `build/cut/`, as DXF and SVG in mm.

| | Part | Qty | Size (mm) | Notes |
|---|---|---|---|---|
| A | The sign | 1 | 132.0 × 142.9 | One outline. Its slot runs **up from the bottom**, 5.3 mm wide. |
| B | The foot | 1 | 90.0 × 18.0 | A low arch. Its slot runs **down from the top**, 5.3 mm wide. |

- `SHEET-5mm_one-sign.dxf` nests one sign (A + B) on **240 × 155 mm**.
- All **12 signs** fit on a **1000 × 650 mm** sheet (4 × 4 grid, with spares).
- **Slot width:** 5.3 mm suits a 5.0 mm sheet. Acrylic varies, so have the shop measure the sheet with a
  caliper and set `SLOT_W` in `tools/geom.py` to **thickness + 0.3 mm**. Then rebuild.

## Print

There is one folder per table, `build/tables/table-NN/`, with `pdf/` (vector) and `png/` (600 dpi):

- `1-FRONT-order`: REFILL, the order QR (40 mm), SCAN TO ORDER with the Arabic line, the table number,
  him and the bubble.
- `2-BACK-rate_optional`: laid out on the mirrored outline. It has HOW WAS IT? with the rate QR (40 mm)
  and his silhouette from behind.

Choose one of these two print options:

1. **UV flatbed print** in espresso #352317, straight onto the acrylic. This is the best finish.
2. **Vinyl sticker:** print `1-FRONT-order.pdf` on white or clear vinyl and contour-cut it with
   `STICKER_front_contour-cut.dxf` (1 mm inside the edge). Stick it on. Any print shop can do this, and
   you can replace a worn sticker without recutting the acrylic.

Print stays at least 1.2 mm inside the cut edge everywhere.

## Assembly (10 seconds)

1. Hold the foot B flat side down, with its slot facing up.
2. Slide the sign A down onto it, slot into slot, until both sit flat on the table. Done. It comes
   apart again for cleaning.

## QR codes

- Error correction H, version 5, 40 mm, square eyes.
- `python3 tools/verify.py` decodes all **24** codes (12 tables × order + rate) with ZXing and OpenCV.
  All pass.

## Rebuild

```bash
cd qr-signs/06-peek
pip install shapely segno ezdxf opencv-python-headless potracer zxing-cpp
python3 tools/extract.py          # head from the character sheet (only if the source changes)
python3 tools/geom.py             # prints the one-piece / 6 mm checks
python3 tools/build.py            # faces for every table + cut files
DPI=600 node tools/render.js && DPI=600 python3 tools/verify.py
```

3D renders: `cd tools/3d && npm i three@0.160.0 && python3 prep.py 07 && node shoot.js '[["1-hero","rest","hero"]]'`.
The `cam` options are hero, front, back, peek and foot.

Tuning lives at the top of `tools/geom.py`: `HEAD_H` (his size), `HAND_DX` (hand spacing), `FOOT_L`
and `FOOT_H` (the foot), `SLOT_W` (the slot fit), `ROUTER_R` and `MIN_W` (the machining limits).

## Source

His head is from `campaign/source/gen/charsheet.jpg` (the "pockets" pose), traced to vector lines. The
lettering is set in Montserrat, Inter and Alexandria (`qr-signs/source/fonts`).
