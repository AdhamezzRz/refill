# The REFILL Card

A loyalty card the size of a bank card (85.6 × 54 mm). It has no percentages: five drinks, and the sixth is free.

**The idea:** the copper cup on the front is empty when the card is cold. Hold it in your hand and the cup fills with coffee. That's the line on the card: *Hold it. Watch it fill.* / امسكه… وشوفه بيتملي.

- `out/REFILL-card-mockup.jpg`: front and back together.
- `out/REFILL-card-mockup-hold-it.jpg`: the card on the table (22 °C) next to the same card in a warm hand (31 °C).

## Print files (`out/print/`, true size plus 3 mm bleed on every side, 91.6 × 60 mm)

| File | What it is |
|---|---|
| `REFILL-card-1-front-art.pdf` | Front, CMYK. Espresso background; under the cup, a coffee brown (#4A2A17). |
| `REFILL-card-2-front-thermochromic.pdf` | Front, the shape of the inside of the cup. **Black = thermochromic ink**, espresso colour (match #352317), turns clear at **31 °C**. When it clears, the coffee printed underneath shows. |
| `REFILL-card-3-front-copper-foil.pdf` | Front. **Black = copper hot foil**: the lid, the cup, the 5 fill lines and the numbers 1–5, and the small rule under SPECIALTY COFFEE. "THE SIXTH IS ON US" stays knocked out of the lid (white = no foil). |
| `REFILL-card-4-back-art.pdf` | Back, CMYK on plaster (#F3EFE6). Six cups: five to stamp, the sixth already full ("ON US"). Name line, the rules, and a QR to therefillcafe.com/card (the phone card in Apple Wallet). |

**Order of print on the front:** art, then thermochromic ink, then copper foil on top.

## Spec for the print shop

- 800 gsm (or 2 × 400 gsm laminated) uncoated cotton card, or 0.76 mm PVC if you want it to last forever.
- Soft-touch matt laminate on both sides. Rounded corners, 3.18 mm radius (the bank card standard).
- **The extra mile, optional:** copper edge painting all round, and spot UV on the fill lines.
- The back is writable: use a stamp or a punch on the five empty cups. If you laminate, test that the stamp ink dries.
- Ask for a proof of the thermochromic ink on the real card. It has to match the espresso when cold so the cup reads as empty.
- The text in the PDFs is live text with embedded fonts. Ask the printer to convert to outlines if their workflow needs it.

## Change it

Edit `tools/card.html` (it draws both sides; open it in a browser with `?side=back`, `?state=warm`). Then run:

```
node tools/render.js     # print PDFs and the previews
node tools/shot.js       # the two mockups
```
