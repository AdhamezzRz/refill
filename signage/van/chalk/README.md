# REFILL van wrap v5: "The Chalkboard"

All illustration: our man, the brand colours, the logo. No photos. A darker, bolder option next to v4 ([Always Refilled](../refilled/README.md)).

- **The van is the blackboard behind our bar.** It's wrapped in espresso, and everything on it is drawn in plaster, like chalk.
- **Our man, huge:** the REFILL line drawing, cropped big across the back of the van. His head, beard and cup fill the rear side window (one-way vision film), and his shoulders run over the trim.
- **Two versions of the sliding door:**
  - **Full menu** (`build/`): every item from REFILL's menu (`menu/out/menu.json`), hand-lettered. *coffee* on the window (one-way film); *not coffee* and *food* on the panel below, with flavours on a smaller line; then *and a refill, always.* The lists are at the top of `tools/chalk.py` (`COFFEE_A`, `COFFEE_B`, `NOT_COFFEE`, `FOOD`): change them there and rebuild when the menu changes.
  - **No menu** (`build-nomenu/`): just *never empty.* and SPECIALTY COFFEE · ALWAYS REFILLED.
- **REFILL** on the roof with SPECIALTY COFFEE and ALWAYS REFILLED; the **logo and therefillcafe.com** on the front doors.
- **Rear door:** he sits on a chalk line, still sipping. A chalk arrow points to the QR code (https://therefillcafe.com, checked) under *need a refill?*
- **Front:** ALWAYS REFILLED., the logo and the address.

## Files
| File | What it is |
|---|---|
| `build/board.jpg` | Presentation board |
| `build/mockup-A.jpg`, `build/mockup-B.jpg` | Both sides on the van photo (the photo is only the preview background) |
| `build/flat-rear.png`, `build/flat-front.png` | Rear door and front, drawn flat |
| `build-nomenu/mockup-A.jpg`, `mockup-B.jpg`, `REFILL-van-chalk-layouts-nomenu.pdf` | The no-menu version |
| `build/REFILL-van-chalk-layouts.pdf` | A3 layouts at 1:10 (1 mm = 1 cm on the van): side A, side B, rear, front. Magenta = panel edges, blue dashed = glass |
| `build/*.svg` | Vector artwork |

## For the wrap shop
- The layouts come from one photo (≈ 2.93 mm per photo pixel). **Measure the real van**, fit each panel and add 50 mm bleed.
- Full wrap in espresso #352317 (a slight gradient: #4a3122 at the roof to #22150d at the sills), drawings and lettering in plaster #F3EFE6.
- Both cargo windows (rear quarter and sliding door) get **one-way vision film** printed with the board and his drawing. The driver's glass and the rear window stay clear.
- Fonts: Montserrat SemiBold/Medium, Sacramento (OFL, `../source/OFL-Sacramento.txt`). Matte cast vinyl with laminate.

## Rebuild (from this folder)
```
python3 tools/chalk.py menu && node tools/shoot.js art && python3 tools/mockup.py build
python3 tools/chalk.py nomenu && BUILD=build-nomenu LAYOUTS=REFILL-van-chalk-layouts-nomenu node tools/shoot.js && python3 tools/mockup.py build-nomenu
python3 tools/board.py && node tools/shoot.js
```
It reuses the van masks and the figure from `../tools/van.py`, the QR helper from `../tools/flat.py` and the drawing helpers from `../refilled/tools/refilled.py`.
