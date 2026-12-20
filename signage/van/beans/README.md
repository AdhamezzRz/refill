# REFILL van wrap v3: "FULL OF BEANS."

**The van looks see-through and packed to the roof with roasted coffee beans**, like a giant bean hopper on wheels.

- **Beans** cover the body and the cargo side windows. The windows use **one-way vision film**, so the driver still sees out; the driver's door glass and the windscreen stay clear.
- **The white roof** carries REFILL, with FRESHLY ROASTED and ALWAYS REFILLED either side.
- **A REFILL coffee-bag label** on the sliding door reads FULL OF BEANS., with origin El Shorouk · notes chocolate · caramel · joy · net weight one van · therefillcafe.com. Our man sits on its corner.
- **A stamp** on the front door: 100% ARABICA · 0% EMPTY · FRESHLY ROASTED.
- **Rear:** *"CAUTION: FULL OF BEANS. Please don't tailgate. We might spill."*, with a QR code to https://therefillcafe.com (checked).
- **Front:** beans, with a small REFILL label.

## Made with Higgsfield
- `source/beans-texture-higgsfield.jpg` (5440 × 3060): the bean photo used for print. It prints at about 85 mm per bean (≈70 dpi at full size, normal for a wrap). Each body panel takes its own crop, so nothing repeats and any join sits in a door gap.
- `build/hf-street.jpg`, `build/hf-driving.jpg`: photoreal previews of the van in New Cairo, made from `mockup-A.jpg`. They are for showing the idea only; small text in them can be off.

## Files
| File | What it is |
|---|---|
| `build/board.jpg` | Presentation board |
| `build/mockup-A.jpg`, `build/mockup-B.jpg` | The exact design on the van photo |
| `build/flat-rear.png`, `build/flat-front.png` | Rear door and front, drawn flat |
| `build/REFILL-van-full-of-beans-layouts.pdf` | A3 layouts at 1:10: sides A and B, rear, front. Magenta = panel edges, blue dashed = one-way vision glass |
| `build/*.svg` | Artwork; the beans are linked to the texture |

## For the wrap shop
- **Measure the real van**, fit each panel and add 50 mm bleed; the layouts come from one photo.
- Use the full-size texture from `source/`, at about 85 mm per bean (110 mm on the rear door).
- One-way vision perforated film only on the cargo side windows and the rear window; check local rules for the rear window.
- Colours: Espresso #352317 · Plaster #F3EFE6 · Taupe #A39077. Font: Montserrat SemiBold.
- Matte or gloss cast vinyl with laminate (gloss makes the beans pop).

## Rebuild (from this folder)
```
python3 tools/beans.py && node tools/shoot.js art && python3 tools/mockup.py && python3 tools/board.py && node tools/shoot.js
```
