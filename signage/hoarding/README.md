# REFILL construction hoarding (new branch)

These are three window-wrap concepts that cover the glass during fit-out. The artwork is drawn for 4 glass bays. Each bay has an upper pane, a transom bar and a lower pane. Small text keeps clear of the bay lines.

| File | Concept |
|---|---|
| `out/1-the-cup.pdf` | The shopfront becomes the logo. A cup too big for the glass fills with espresso up to how far the fit-out has got ("The bar · we're here"). |
| `out/2-the-arches.pdf` | Four arched windows show the REFILL interior, under a wide horizontal logo. |
| `out/3-brewstruction.pdf` | "Under brewstruction." A coffee construction drawing with caution tape, a title block, an "Approved for caffeine" stamp and a QR code to therefillcafe.com. |

The PDFs are vector at 400 × 325 mm. Scale them to the real glass.

Before printing:
- Measure each pane (width × height) and count the bays.
- Set `BAYS` and the pane heights in `build.py`, then rebuild:

```
python3 build.py && NODE_PATH=$(npm root -g) node render.js
python3 mockup.py <photo> <outdir>
```

Concept 2 uses the 1600 px interior renders, which is too soft for a full-size print. Get the full-resolution renders from the designer first.

Print on one-way vision or opaque white-backed vinyl, applied inside the glass so it can't be scratched.
