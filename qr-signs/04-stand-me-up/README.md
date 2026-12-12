# 04 · Stand Me Up

A table sign shaped like the REFILL cup, with our man cut out of it.

> **Update: he is built in.** The character stays in the sign: glue the figure C into its pocket
> during assembly (a few drops of acrylic cement at the back, against B). The lift-out "call the waiter"
> idea below is dropped. The front print no longer says "Need me? Lift me out"; that spot now has the
> REFILL cup icon and **FRESH · TO YOUR TABLE · طازة لحد ترابيزتك**. Because nothing comes out, the
> reveal print on B (ON MY WAY) is hidden behind him and can be skipped. The pictures below still show
> the old lift-out idea; the current look is in `../mockups/REFILL-QR-signs-mockup.jpg`.

![At rest](renders/1-rest.jpg)

## The idea

The sign is the REFILL cup icon, built in 3D. The plate is the cup. The shelf on top is the lid line
from the logo. Our faceless founder is **cut out of the front plate** and sits flush in his own pocket.
A speech bubble next to his head says **"Refill?"**.

**To call staff, the guest lifts him out and stands him on the lid.** No buttons, batteries or app.

- He now stands about **32 cm** above the table, so staff can see it from anywhere in the café.
- His empty pocket shows the answer to the guest in espresso: **ON MY WAY · جايلك ↑**.
- When staff arrive, they put him back. The pocket is **refilled**, which is where the name comes from.

| At rest | Called |
|---|---|
| ![rest](renders/1-rest.jpg) | ![called](renders/2-called.jpg) |
| ![on the lid](renders/3-on-the-lid.jpg) | ![on my way](renders/4-on-my-way.jpg) |

The front orders (**SCAN TO ORDER** → `/order?table=NN`). The back rates (**HOW WAS IT?** →
`/rate?table=NN`).

![back](renders/5-back-rate.jpg)

## Parts (one sign)

![exploded](renders/6-exploded.jpg)

All parts are **white acrylic (PMMA)**, laser-cut. Files are in `build/cut/`, as DXF (mm) and SVG (mm).

| | Part | Sheet | Qty | Size (mm) | Notes |
|---|---|---|---|---|---|
| A | Front plate | 5 mm | 1 | 116 × 182 | Cup shape with the figure pocket and the bubble window. The piece that drops out of the pocket is the **spare figure**. |
| B | Backing plate | 3 mm | 1 | 116 × 182 | Same outline as A, no holes. Printed on **both** faces. |
| C | Figure, press-fit | 5 mm | 1 | 36.3 × 131 | Cut **separately**, grown 0.20 mm (about one kerf) so it press-fits the pocket and can't tip out. |
| D | Lid | 5 mm | 1 | 146 × 30 | Two slots for the plate tabs, and one slot for the figure to stand in. |
| E | Base, top layers | 5 mm | 2 | 150 × 62 | Ellipse with the foot slot (52.2 × 8.2). |
| F | Base, bottom layers | 5 mm | 2 | 150 × 62 | Plain ellipse. |

- `SHEET-5mm_one-sign.dxf`: every 5 mm part of one sign, nested on **308 × 268 mm**. Parts are at
  least 4 mm apart; the build checks this.
- All **12 signs** fit on a **1220 × 1220 mm** half sheet of 5 mm (4 × 3), plus 12 small 3 mm backings.
- The narrowest acrylic anywhere is **10.5 mm**, between the pocket and the plate edge.
- Every part is **at least 3 mm** wide at every point, figure included, so nothing snaps.

### Laser, not a CNC router

Ask for a **CO₂ laser** (it gives flame-polished, glossy edges on acrylic).

A router bit is usually 3 mm, so it can't cut the figure's fine outline (fingers, hair, the cup). Its
wide cut would also leave the figure loose in its pocket.

### Fit test (do this first)

`C-figure_fit-test.dxf` has three figures, grown **+0.10, +0.20 and +0.30 mm**, left to right. Cut them
from an offcut, together with a part A:

1. Pick the one that pushes into the pocket by thumb and lifts out easily with a finger in the bubble window.
2. If it isn't +0.20, set `FIG_FIT` in `tools/geom.py` to that value and rebuild.

Every laser's kerf is slightly different, so this takes one minute and saves twelve signs.

## Printing (UV flatbed, directly on the acrylic)

There is one folder per table: `build/tables/table-NN/`, with `pdf/` (vector, for the printer) and
`png/` (600 dpi, transparent, as a fallback).

| File | Printed on | What it is |
|---|---|---|
| `1-front-plate_FRONT` | A, front face | Wordmark, **order QR (40 mm)**, "Need me?" instructions EN/AR, table number |
| `2-backing_FRONT-reveal` | B, front face | Espresso silhouette with **ON MY WAY / جايلك**, and **Refill?** in the bubble |
| `3-backing_BACK-rate` | B, back face | Cup icon, **rate QR (42 mm)**, "How was it? / قولنا رأيك", table number |
| `4-figure_FRONT` | C, front face | The line-art figure |

- **Ink:** a single colour, **espresso `#352317`**. No white underbase is needed on white acrylic.
- **Artwork size:** each page is the part's outline plus a 4 mm margin, at **1:1**. Line the outline up
  with the cut part in the printer jig.
- `table-07/proof/*-cutline.png` shows the artwork with the cut line in magenta, for approval.
- Print B's two faces the right way round: the reveal faces the front (behind A), and the rate face is the back.

## Assembly

1. **Base:** stack F, F, E, E from the bottom up, with the slots aligned. Bond with acrylic cement or a
   clear UV glue, and clamp flat.
2. **Plate:** glue B behind A, with the edges and tabs flush. Glue only at the outer edge, so no glue
   runs into the pocket.
3. **Lid:** press D down over the two top tabs. A drop of glue on each tab.
4. **Stand:** push the foot (A+B together are 8 mm) into the base slot. It is a dry fit, or glue it for a permanent sign.
5. **Figure:** press C into the pocket. Keep the spare (the drop-out from A) behind the bar.

## Staff routine

- A figure standing on a lid means **that table is calling**.
- When you go over, put him back in his pocket on the way out.
- If a figure goes missing, the spare is behind the bar, and `C-figure_5mm_press-fit.dxf` cuts a new one.

## QR codes

- Error correction H, version 5, square eyes, 4-module quiet zone.
- Sizes: 40 mm (order) and 42 mm (rate). Both are comfortable from 30 to 60 cm.
- `python3 tools/verify.py` decodes every code from the rendered faces with **ZXing** (what most
  Android scanners use) and **OpenCV**. It checks a framed crop at 100/50/33/25 % and the whole face
  at 50/25 %. All **24 codes pass** (12 tables × order + rate).
- The links come from `config.json`. The site maps `/order` to the menu in table mode.

## Rebuild

```bash
cd qr-signs/04-stand-me-up
pip install shapely segno ezdxf opencv-python-headless scikit-image potracer zxing-cpp
python3 tools/build.py            # all tables in config.json (or: python3 tools/build.py 03 07)
DPI=600 node tools/render.js      # PDFs, PNGs and cut-line proofs, using the pre-installed Playwright
DPI=600 python3 tools/verify.py   # decode every QR
```

3D renders (optional):

```bash
cd tools/3d && npm i three@0.160.0 && python3 prep.py 07
OUT=out W=2000 H=1500 node shoot.js '[["rest","rest","hero"],["called","called","heroUp"]]'
```

`scene.html` takes `state` = rest | called | exploded and `cam` = hero | heroUp | front | back | lid | pocket | exploded.

## Source

- The figure is the "holding a cup" pose from `campaign/source/gen/charsheet.jpg`. It is traced to a
  silhouette for the cut, and to vector line art for the print (`tools/lineart.py`).
- Geometry is in millimetres, in `tools/geom.py`. Faces are in `tools/build.py`.
- Fonts: Montserrat, Inter and Alexandria (`../source/fonts`), embedded in every PDF.
