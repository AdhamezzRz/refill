# REFILL van wrap v2: "The Takeaway"

The simpler, more playful version. **The van is a REFILL takeaway cup.**

- **The cup** is the van's own white paint: nothing printed.
- **The lid** is the high roof, in espresso, with a lid rim and FRESHLY BREWED · NEVER EMPTY.
- **The sleeve** is a kraft band around the middle with REFILL. Its dark top edge lines up with the van's black rub strip, so the trim becomes part of the sleeve.
- **Our man** sits on the sleeve's edge with his coffee (on the sides and the rear).

The jokes, for people who look twice:
- **Tick-boxes**, like on a real cup: ☐ espresso ☐ cortado ☐ flat white ☒ REFILL, ticked and circled in marker.
- **"for you ♡"** in barista marker on the front doors.
- **"CAREFUL · CONTENTS HOT"**, the cup's warning, under the sliding door and on the rear.
- **Rear:** *"too close? you'll spill it."*, with a QR code to https://therefillcafe.com (checked).
- **Front:** COFFEE COMING THROUGH is written backwards, like an ambulance, so it reads right in the mirror of the car ahead.

## Why it's easier
It's a partial wrap: only the lid, one sleeve band and a few small decals are printed. That means less vinyl, a faster fit and a lower price, and it reads from far away as one word: REFILL.

## Files
| File | What it is |
|---|---|
| `build/board.jpg` | Presentation board |
| `build/mockup-A.jpg`, `build/mockup-B.jpg` | Both sides on the van photo |
| `build/flat-rear.png`, `build/flat-front.png` | Rear door and front, drawn flat |
| `build/REFILL-van-takeaway-layouts.pdf` | A3 layouts at 1:10 (1 mm = 1 cm on the van): side A, side B, rear, front. Magenta = panel edges, blue dashed = glass |
| `build/*.svg` | Vector artwork |

## For the wrap shop
- The layouts come from one photo (≈ 2.93 mm per photo pixel). **Measure the real van**, fit each panel and add 50 mm bleed.
- The sleeve's dark top band runs over the black rub strip on the rear quarters (wrap the strip or match it), then continues level along the doors.
- Colours: Espresso #352317 (lid, band, text) · Kraft #C49A6C (sleeve) · Ink #24170F (marker). The cup is the van's white.
- Fonts: Montserrat SemiBold; Permanent Marker (Apache 2.0, `../source/LICENSE-PermanentMarker.txt`).
- Matte cast vinyl with laminate.

## Rebuild (from this folder)
```
python3 tools/cup.py && node tools/shoot.js art && python3 ../tools/mockup.py build && python3 tools/board.py && node tools/shoot.js
```
It reuses the van masks and the figure from `../tools/van.py` (v1, "The Refill Line").
