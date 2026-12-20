# REFILL van wrap: "The Refill Line"

> v5, all illustration, dark: **[The Chalkboard](chalk/README.md)**. v4, all illustration, light: **[Always Refilled](refilled/README.md)**. v3: **[Full of Beans](beans/README.md)**. v2, simpler: **[The Takeaway](takeaway/README.md)**. This page is v1.

For the white high-roof van (Suzuki Carry / Bolan type) in `source-van.jpg`.

**The idea.** The van is a cup, and it is never empty. Espresso fills the lower body and sloshes back as the van drives off, so the line climbs the rear like a measuring jug (shot, cortado, flat white, latte, *refill ↑*). A giant REFILL floats half in the coffee: espresso above the line, plaster below. The REFILL man sits on the van's own rub strip with his legs in the coffee. The rear door says *IF YOU CAN READ THIS, you need a refill.*, with a QR code to therefillcafe.com. The front says COFFEE COMING THROUGH.

## Files

| File | What it is |
|---|---|
| `build/board.jpg` | Presentation board: both sides, rear, front, palette |
| `build/mockup-A.jpg`, `build/mockup-B.jpg` | The design on the photo (side B is the mirrored photo; its text reads the right way) |
| `build/flat-rear.png`, `build/flat-front.png` | Rear door and front, drawn flat |
| `build/REFILL-van-wrap-layouts.pdf` | Print layouts on A3 at 1:10 (1 mm on paper = 1 cm on the van): side A, side B, rear door, front. Magenta = panel edges, blue dashed = glass |
| `build/art-*.svg`, `build/flat-*.svg` | Vector artwork |

## For the wrap shop

- These layouts come from one photo (scale ≈ 2.93 mm per photo pixel, 3255 mm body length). **Measure the real van**, fit each panel and add 50 mm bleed.
- Keep the coffee line continuous across the door gaps, and keep the glass clear.
- Leave the black rub strip, bumpers, lamps and the plate unwrapped.
- Material: matte cast vinyl, with laminate.
- Colours: Espresso #352317 · Plaster #F3EFE6 · Taupe #A39077 · Crema #C89F72 / #E9D6B4.
- Fonts: Montserrat SemiBold; Sacramento (OFL, `source/OFL-Sacramento.txt`).
- The rear QR code is checked: it opens https://therefillcafe.com.

## Rebuild

```
python3 tools/van.py && node tools/render.js && python3 tools/mockup.py && python3 tools/flat.py && python3 tools/board.py && node tools/shoot.js
```
