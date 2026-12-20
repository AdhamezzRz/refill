# 09 · Take a Seat

A horizontal table sign in **white acrylic**: a long, low board standing in a two-layer base,
with a raised QR tile on the left. Our man **sits on the top edge** sipping his coffee. His upper body
is part of the cut outline; his legs hang down the front, printed in espresso. Under his shoes, in a
handwritten line: *take a seat*. English only.

![Take a Seat](../mockups/REFILL-QR-sign-Take-a-Seat.jpg)

| | |
|---|---|
| ![front](renders/2-front.jpg) | ![close](renders/3-close.jpg) |
| ![hero](renders/1-hero.jpg) | ![back](renders/4-back.jpg) |

## What is on it

- **The tile (left):** the order QR, 50 mm, on a 62 × 62 mm white tile with a thin espresso frame.
  It is glued on the board, so it stands out 3 mm and catches a shadow.
- **The middle:** the REFILL logo (cup, wordmark, SPECIALTY COFFEE, the shopfront artwork),
  SCAN TO ORDER, and the table number.
- **The right:** him, sitting on the edge, and *take a seat* under his shoes.
- **The back:** plain white. From behind you see his silhouette on the edge.

The code opens `therefillcafe.com/order?table=NN`, the menu in table mode. All 12 codes are
machine-decoded at 100, 50, 33 and 25% (`tools/verify.py`): 12 of 12 pass.

## Size

| Part | Material | Size (mm) | Qty |
|---|---|---|---|
| A · board | 5 mm white acrylic | 200 × 95 below the edge, **148** tall with him; two 34 × 5 tabs underneath | 1 |
| B · QR tile | 3 mm white acrylic | 62 × 62, R3 corners | 1 |
| C · base top | 5 mm white acrylic | 212 × 48, R4, two slots for the tabs | 1 |
| D · base bottom | 5 mm white acrylic | 212 × 48, R4 | 1 |

Standing on the table it is about **15.8 cm** tall and 21 cm wide.

## Make it (any acrylic / laser shop)

1. **UV print** each table's files in espresso on white acrylic, before cutting:
   `build/tables/table-NN/pdf/1-BOARD-front.pdf` on 5 mm, `2-TILE-order.pdf` on 3 mm.
   The PDFs are vector, at true size, with a 3 mm margin around the part. The white shape in the file is
   the part itself; the shop lines the print up with the cut using the DXF.
2. **Laser-cut** with `build/cut/*.dxf` (layer `CUT`): A and B per table, C and D for the base.
   His hair and fingers are fine detail, so it has to be a laser, not a router.
   Nothing is narrower than 3 mm.
3. **Glue** the tile on the board (clear acrylic cement), 12 mm from the left edge and centred top to bottom.
   Glue D under C. Push the board's tabs into C's slots and glue.
4. **Slot width** is 5.3 mm, for a 5.0 mm sheet. Have the shop measure the sheet and set `T` in
   `tools/build.py` (the slots are T + 0.3 mm), then rebuild.

## Files

- `build/tables/table-NN/pdf/`: print PDFs for each table. `png/`: 600 dpi previews.
- `build/cut/`: DXF and SVG in mm.
- `renders/`: 3D mockups. `tools/3d/` renders them (three.js, headless Chromium).

## Rebuild

```bash
python3 tools/build.py && node tools/render.js && python3 tools/verify.py
```
