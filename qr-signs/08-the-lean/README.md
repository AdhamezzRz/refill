# 08 · The Lean

The simplest sign in the set, in the shape of the classic bent acrylic table stand:
**one sheet of 3 mm white acrylic, bent once into an L**. The face leans back 10°,
the foot runs behind it, so from the front you see only a clean card standing on the table.

![The Lean](../mockups/REFILL-QR-sign-The-Lean.jpg)

| | |
|---|---|
| ![front](renders/2-front.jpg) | ![side](renders/3-side.jpg) |
| ![hero](renders/1-hero.jpg) | ![back](renders/4-back.jpg) |

## What is on it

- **Front (order):** the REFILL logo (cup, wordmark, SPECIALTY COFFEE, the same artwork as the
  shopfront sign), the order QR (40 mm) in a soft rounded frame, SCAN TO ORDER with
  اطلب من مكانك، وإحنا نجيبهولك, an **OR TAP YOUR PHONE / أو قرّب موبايلك هنا** line for the NFC tag,
  and the table number.
- **Back (rate, optional):** the logo, HOW WAS IT? / قولنا رأيك, the rate QR (36 mm), and the table number.
  A dashed ring marks where the NFC sticker goes.

Both codes point at therefillcafe.com: `/order?table=NN` opens the menu in table mode, `/rate?table=NN`
the review page. Every code is machine-decoded at 100, 50, 33 and 25% (`tools/verify.py`): 24 of 24 pass.

## Size

| | mm |
|---|---|
| Face | 100 × 150, top corners R10 |
| Foot | 55 deep, runs **behind** the face, end corners R10 |
| Flat blank | **100 × 205** |
| Bend | 150 mm from the top, **100° inside** (the face leans back 10°) |
| Height on the table | about 148 |

The foot goes behind because the face leans back: that is what keeps it from tipping over.

## Make it (any acrylic shop)

1. **Cut** the blank from 3 mm white acrylic: `build/cut/LEAN-blank_3mm.dxf` (red layer `CUT`).
   `SHEET-3mm_12-signs.dxf` nests all 12 on **628 × 422 mm**. The blue layer `BEND_do_not_cut` is
   only the bend line: do not cut it.
2. **Print flat, before bending.** UV print on the blank with the `3-FLAT-front_print-side` file for
   each table (and `4-FLAT-back_optional` on the other side if you want the rate side). No ink comes
   within 10 mm of the bend, so the print does not crack.
3. **Bend** on a line heater (hot wire) at the bend line, print side out, to 100° inside, foot to the back.
   Use a jig so all 12 come out the same.
4. **NFC (optional):** stick a **20 mm round NTAG213** sticker on the back, inside the dashed ring.
   Write the table's order link to it (for example `https://therefillcafe.com/order?table=07`) with the free
   *NFC Tools* app: Write → Add a record → URL. Tap it with a phone to test. If you skip NFC,
   set `"nfc": false` in `config.json` and rebuild: the tap line and ring disappear.

## Files

- `build/tables/table-NN/pdf/`: vector PDFs at true size (3 mm margin around the part):
  `1-FRONT-order`, `2-BACK-rate_optional` (the face only), `3-FLAT-front_print-side`,
  `4-FLAT-back_optional` (the whole flat blank, for printing before the bend).
- `build/tables/table-NN/png/`: 600 dpi.
- `build/tables/table-07/proof/`: the sample with the cut line (magenta) and the bend line and no-ink zone (blue).
- `build/cut/`: DXF and SVG in mm.
- `renders/`: 3D mockups. `tools/3d/` renders them (three.js, headless Chromium).

## Rebuild

```bash
python3 tools/build.py && node tools/render.js && python3 tools/verify.py
```
