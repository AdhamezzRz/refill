# 11 · Final: The Bench × 25 tables (Kliktick QR + NFC)

The production run. It is **10 · The Bench** on its bent L base, for **25 tables**, with:

- **Kliktick's own QR codes, printed in place** at the top left of the face, in a thin rounded frame. Each is the exact code Kliktick supplied (`source/kliktick-qr/Refill-Table-NN.svg`),
  read module by module, not re-made. Table NN opens `https://kliktick.com/refill?s=tNN`.
- **An NFC tap mark** under the QR: a ring with contactless waves, *TAP YOUR PHONE · NFC · NO APP NEEDED*.
  The front line reads *SCAN OR TAP TO ORDER*.
- **powered by kliktick**, small, at the foot of the middle column: "powered by" in taupe and the Kliktick wordmark
  (traced to vector from their logo) in espresso. Everything else is REFILL espresso on white acrylic.

![Final](../mockups/REFILL-QR-sign-FINAL-25-Kliktick.jpg)

| | |
|---|---|
| ![front](renders/2-front.jpg) | ![close](renders/3-close.jpg) |
| ![hero](renders/1-hero.jpg) | ![back](renders/4-back.jpg) |

## The files to send

| File | What it is |
|---|---|
| `build/book/REFILL-25-signs-PREVIEW.pdf` | 25 pages: each sign as a guest sees it. For checking. |
| `build/book/REFILL-25-signs-PRINT.pdf` | 25 pages, **true size** (216 × 182 mm): the whole flat sheet for that table, QR in place, ink only. The empty bottom 60 mm is the foot that bends back. **This is the print file.** |
| `build/book/REFILL-25-signs-PROOF-cut-bend-nfc.pdf` | The same 25 pages with the cut line (magenta), the bend (blue) and where the NFC sticker goes (green). |
| `build/cut/A-blank_3mm-white.dxf` | Cut path (layer `CUT`) and `BEND_do_not_cut`. The same shape for every table. |
| `build/tables/table-NN/pdf/` | The same art one table per file (`3-FLAT-print-side.pdf`), if the shop prefers that. |

Every QR was checked twice: on each table's face and flat file at 100, 50, 33 and 25% scale, and on every page of the PRINT and PREVIEW PDFs.
All 25 decode to their own table, with no mismatches.

## Size

| Part | Material | Size (mm) | Qty |
|---|---|---|---|
| A · blank | 3 mm white acrylic | 210 × 176 flat, R10 top corners; bent 116 mm from the top | 25 |
| NFC sticker | NTAG213/215, round, 25 mm (up to 30 mm fits) | encoded by Kliktick | 25 |

After bending, the face is **210 × 116 mm** and leans back 10°, with a **60 mm** foot behind it. About 11.7 cm tall.

## Make it

1. **UV print flat** each page of `REFILL-25-signs-PRINT.pdf` on its blank, before bending.
   No ink comes within 10 mm of the bend (the nearest is 12 mm away).
2. **Cut** with the DXF. Don't cut the bend line.
3. **Bend** on a line-heater to 100° inside, print side to the front, foot to the back.
4. **NFC:** stick the table's NFC sticker on the **back of the face, directly behind the tap ring** (centre 21.7 mm from the left
   and 88 mm from the top on the print side; on the back that is 21.7 mm from the *right* edge). 3 mm acrylic reads fine.
   **Each sticker must open the same link as that table's QR** (`kliktick.com/refill?s=tNN`), so keep the stickers in table order.

## Rebuild

```bash
python3 tools/build.py && node tools/render.js && python3 tools/verify.py
```
