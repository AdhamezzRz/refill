# 05 · On the Rim

There is no plate here and no rectangle. The laser cuts around the picture itself.

![On the rim](renders/1-hero.jpg)

## The idea

The sign is one piece of 5 mm white acrylic, cut along a single outline:

- **The giant REFILL cup.** The body and lid follow the cup icon (the U-shaped body is 25:9.5:12.5, the
  lid wider than the cup). The lid has round ends.
- **Our man on the rim.** It's the sitting pose from the character sheet, mirrored. One hand grips the
  lid, the other holds his cup to his mouth, and his legs hang over the side of the giant cup.
- **The steam writes the word.** Steam rises out of the cup and turns into *refill*, in a monoline
  script, cut through. The long loop of the **f** is the steam column leaving the cup. A wisp holds
  the **r** down at the left. The tail of the last **l** runs into his back, so he leans on the word.

The front orders: **REFILL** printed on the lid, and **SCAN TO ORDER** with the QR on the cup.
The back rates: **HOW WAS IT?** with the QR. From behind he is a solid espresso shadow on the rim, and
the steam reads mirrored, as cut lettering does.

| | |
|---|---|
| ![on the rim](renders/3-on-the-rim.jpg) | ![steam](renders/4-steam.jpg) |
| ![front](renders/2-front.jpg) | ![back](renders/5-back-rate.jpg) |

## Size

- The sign is **124 × 155 mm**, standing about **16 cm** tall in its saucer.
- The saucer is three stepped ellipses, **140 × 56**, **120 × 48** and **100 × 40 mm**, 15 mm tall.

## Cut (CO₂ laser, 5 mm white acrylic)

Files are in `build/cut/`, as DXF and SVG in mm.

| | Part | Qty | Size (mm) | Notes |
|---|---|---|---|---|
| A | The sign | 1 | 124.2 × 154.6 | One closed outline, plus the counters inside the letters |
| B | Saucer, bottom | 1 | 140 × 56 | Plain ellipse |
| C | Saucer, middle | 1 | 120 × 48 | Foot slot 30.2 × 5.2 |
| D | Saucer, top | 1 | 100 × 40 | Foot slot 30.2 × 5.2 |

- `SHEET-5mm_one-sign.dxf` nests one complete sign on **276 × 163 mm**.
- All **12 signs** fit on a **1220 × 610 mm** quarter sheet (4 × 3).
- The build checks that the outline is **one piece** with **nothing loose**, and that it is **at least
  3 mm wide everywhere**: the steam strokes are 3.4 mm, and so are his ankles and the letter joins.
- Ask for a laser, not a router. A 3 mm router bit cannot follow the letter loops, his fingers or his hair.
- The letter counters (the insides of the **e** and the loops) are small closed holes. Cut them before
  the outer line, which is the normal inside-first order in any laser software.

## Print (UV flatbed, espresso #352317, both faces)

There is one folder per table, `build/tables/table-NN/`, with `pdf/` (vector) and `png/` (600 dpi):

- `1-FRONT-order`: REFILL on the lid, the order QR (40 mm), SCAN TO ORDER with the Arabic line, the
  table number, and his drawing.
- `2-BACK-rate`: laid out on the mirrored outline, ready to print on the back. It has HOW WAS IT? with
  قولنا رأيك, the rate QR (40 mm), the table number, and his silhouette in solid espresso.

The steam word is left unprinted: white acrylic, like steam. Print stays at least 1.2 mm inside the
cut edge everywhere.

## Assembly

1. Glue the saucer: B at the bottom, C, then D on top, with the slots aligned and the ellipses centred.
2. Push the foot of A into the slot (9 mm deep, 10 mm available). Dry fit, or a drop of glue for good.

## QR codes

- Error correction H, version 5, 40 mm, square eyes.
- `python3 tools/verify.py` decodes all **24** codes (12 tables × order + rate) with ZXing and OpenCV.
  All pass.

## Rebuild

```bash
cd qr-signs/05-on-the-rim
pip install shapely segno ezdxf opencv-python-headless potracer uharfbuzz fonttools zxing-cpp
python3 tools/extract.py          # sitting pose -> silhouette + lines (only if the source changes)
python3 tools/geom.py             # prints the single-piece / 3 mm checks
python3 tools/build.py            # faces for every table + cut files
DPI=600 node tools/render.js && DPI=600 python3 tools/verify.py
```

3D renders: `cd tools/3d && npm i three@0.160.0 && python3 prep.py 07 && OUT=out node shoot.js '[["hero","rest","hero"]]'`.
The `cam` options are hero, front, back, him, steam and side.

Tuning lives at the top of `tools/geom.py`: `FIG_H` (his size), `HAND_X` (where he sits),
`WORD_EM` (the word's size), `WORD_STROKE` (steam thickness) and `WORD` (try `"Refill?"`).

## Source and licences

- The figure is from `campaign/source/gen/charsheet.jpg`, the sitting pose.
- The steam lettering is set in **Sacramento** (SIL Open Font License, `source/fonts/OFL-Sacramento.txt`).
  It is shaped with HarfBuzz and thickened to an even 3.4 mm stroke. The dot of the i is left off, because
  it would be a loose piece.
