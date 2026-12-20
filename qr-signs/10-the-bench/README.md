# 10 · The Bench

**Take a Seat**, with everything kept inside the sign. A plain rounded board in white acrylic, with
nothing sticking up above it. A thin espresso line runs across it like a bench, and our man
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
- **The back:** plain white.

The code opens `therefillcafe.com/order?table=NN`. All 12 codes decode at 100, 50, 33 and 25%.

## Size

| Part | Material | Size (mm) | Qty |
|---|---|---|---|
| A · board | 5 mm white acrylic | 210 × 112, R10 top corners; two 34 × 5 tabs underneath | 1 |
| B · QR tile | 3 mm white acrylic | 62 × 62, R3 | 1 |
| C · base top | 5 mm white acrylic | 222 × 48, R4, two slots | 1 |
| D · base bottom | 5 mm white acrylic | 222 × 48, R4 | 1 |

Standing on the table it is about **12 cm** tall and 22 cm wide.

## Make it

1. **UV print** each table's `1-BOARD-front.pdf` (on 5 mm) and `2-TILE-order.pdf` (on 3 mm) in espresso,
   before cutting. The PDFs are vector, at true size, with a 3 mm margin around the part.
2. **Cut** with `build/cut/*.dxf` (layer `CUT`). Every outline is simple, so a laser or a CNC router both work.
3. **Glue** the tile 12 mm from the left edge, centred top to bottom. Glue D under C, then push the board's
   tabs into C's slots and glue them.
4. **Slots** are 5.3 mm, for a 5.0 mm sheet. Have the shop measure the sheet and set `T` in `tools/build.py`
   (the slots are T + 0.3 mm), then rebuild.

## Rebuild

```bash
python3 tools/build.py && node tools/render.js && python3 tools/verify.py
```
