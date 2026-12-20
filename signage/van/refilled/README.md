# REFILL van wrap v4: "Always Refilled"

All illustration: our man, the brand colours, the logo. No photos.

- **Our man** (the REFILL line drawing from the table signs) sits big on the van's own black trim. The trim carries on along the sliding door as an espresso **bench**, and his legs swing over the door.
- **The kettle:** up on the roof a line-art gooseneck kettle tips over and pours a long stream of coffee into his cup. **Never empty.**
- **REFILL** on the roof; *never empty.* and **ALWAYS REFILLED.** on the rear quarter; the **logo and therefillcafe.com** on the front doors.
- **Rear door:** he sits on a bench across the door, still being topped up. *need a refill?* with a QR code to https://therefillcafe.com (checked), SCAN · ORDER AHEAD.
- **Front:** ALWAYS REFILLED., the logo, and a small version of him and the kettle.

## Files
| File | What it is |
|---|---|
| `build/board.jpg` | Presentation board |
| `build/mockup-A.jpg`, `build/mockup-B.jpg` | Both sides on the van photo (the photo is only the preview background) |
| `build/flat-rear.png`, `build/flat-front.png` | Rear door and front, drawn flat |
| `build/REFILL-van-refilled-layouts.pdf` | A3 layouts at 1:10 (1 mm = 1 cm on the van): side A, side B, rear, front. Magenta = panel edges, blue dashed = glass |
| `build/*.svg` | Vector artwork |

## For the wrap shop
- The layouts come from one photo (≈ 2.93 mm per photo pixel). **Measure the real van**, fit each panel and add 50 mm bleed.
- Partial wrap: line art and lettering on the van's white. The man's head and the coffee stream cross the sliding-door window: print that window on **one-way vision film**. The driver's glass and the rear window stay clear.
- The bench (espresso band) lines up with the black rub strip on the rear quarter and stops before the sliding-door handle.
- Colours: Espresso #352317 · Plaster #F3EFE6 · Taupe #A39077 · Crema #C89F72. Fonts: Montserrat SemiBold, Sacramento (OFL, `../source/OFL-Sacramento.txt`).
- Matte cast vinyl with laminate.

## Rebuild (from this folder)
```
python3 tools/refilled.py && node tools/shoot.js art && python3 tools/mockup.py && python3 tools/board.py && node tools/shoot.js
```
It reuses the van masks, the figure and the logo from `../tools/van.py` and the QR helper from `../tools/flat.py`.
