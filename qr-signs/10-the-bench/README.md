# 10 · The Bench

**Take a Seat**, with everything kept inside the sign. One sheet of white acrylic, bent once into an L:
the face leans back a little and the foot runs behind it, like the bent acrylic stands on café counters.
Nothing sticks up above the board. A thin espresso line runs across it like a bench, and our man
sits on that line sipping his coffee, with his legs hanging below. *take a seat* is written under the bench.
English only.

![The Bench](../mockups/REFILL-QR-sign-The-Bench.jpg)

| | |
|---|---|
| ![front](renders/2-front.jpg) | ![close](renders/3-close.jpg) |
| ![hero](renders/1-hero.jpg) | ![back](renders/4-back.jpg) |

## What is on it

- **The tile (left):** the order QR, 50 mm, on a raised 62 × 62 mm white tile with a thin espresso frame.
- **The middle:** the REFILL logo, SCAN TO ORDER and the table number. Below them is the bench line,
  and under the bench *take a seat*.
- **The right:** he sits on the end of the bench. The whole drawing is printed on the board.
- **The back:** plain white, with the 60 mm foot running back from the bottom edge.

The code opens `therefillcafe.com/order?table=NN`. All 12 codes decode at 100, 50, 33 and 25%.

## Size

| Part | Material | Size (mm) | Qty |
|---|---|---|---|
| A · blank | 3 mm white acrylic | 210 × 176 flat, R10 top corners; bent at 116 mm from the top | 1 |
| B · QR tile | 3 mm white acrylic | 62 × 62, R3 | 1 |

After bending, the face is **210 × 116 mm**, leaning back 10°, and the foot is **60 mm** deep behind it.
Standing on the table it is about **11.7 cm** tall, 21 cm wide and 6 cm deep.

## Make it

1. **UV print flat, before bending.** Print each table's `3-FLAT-print-side.pdf` on the blank and
   `2-TILE-order.pdf` on the tile, in espresso. The PDFs are vector, at true size, with a 3 mm margin.
   No ink comes within 10 mm of the bend line (the nearest ink is 12 mm away), so the heat won't crack the print.
2. **Cut** with `build/cut/A-blank_3mm-white.dxf` (layer `CUT`) and `B-tile_3mm-white.dxf`.
   Layer `BEND_do_not_cut` marks the bend line; it is **not** a cut.
3. **Bend** on a line-heater along the bend line to **100°** inside (face leans back 10°),
   with the printed side facing the front and the **foot going to the back**. Hold it in a jig until it cools.
4. **Glue** the tile on the face, 12 mm from the left edge and centred top to bottom
   (the empty space on the left of the print). Use clear acrylic cement or VHB tape.

`1-BOARD-front.pdf` shows the face as it reads after bending, for checking only.

## Rebuild

```bash
python3 tools/build.py && node tools/render.js && python3 tools/verify.py
```
