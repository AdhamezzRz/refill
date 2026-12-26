# The REFILL Card

A members' card the size of a bank card (85.6 × 54 mm). Guests show it at the till and pay less. There are no percentages on it: what each member gets is set at the till, so you can change it any time without reprinting.

**The idea:** the front says *Pay less.* Next to it is a copper cup that looks empty. When a guest holds the card, the warmth of the hand fills the cup with coffee and shows the rest of the line: *SIP MORE.*. The card says: *Hold it warm. See what's inside.*.

**The back** has "Show it. Pay less. Every visit.", four perks, the name, a valid-until date and the member number.

**Check the perks before printing:** member prices on every visit, a drink on us on your birthday, first sip of every new drink, invites to cuppings and late-night events. Change any you don't want to promise in `tools/card.html`.

- `out/REFILL-card-photo-mockup.jpg`: front and back on a stone table with a cup, like a product photo.
- `out/REFILL-card-mockup.jpg`: front and back together, flat light.
- `out/REFILL-card-mockup-hold-it.jpg`: the card on the table (22 °C) next to the same card in a warm hand (31 °C).
- `out/REFILL-card-front-flat.jpg`, `out/REFILL-card-back-flat.jpg`: each side, flat.

## The NFC chip

The card has a contactless chip inside. A guest taps their phone on it and a link opens, with no app needed.

- **Front:** a copper-foil contactless mark sits right after the REFILL name, like a seventh letter. It is set at the same height and spacing as the letters.
- **Back:** a "TAP HERE" circle, drawn as a coffee-ring stain, sits in the top-right corner. **The chip goes directly under this circle.** On the front, that same spot is the top-left corner behind the REFILL name, where there is almost no foil. This matters because metal foil over the antenna weakens the signal, so the big copper cup is kept on the far side of the card.
- **Chip:** NTAG216 (or NTAG215), a round inlay of 25 mm or less, centred under the circle (72.4 mm from the left and 13.4 mm from the top, as you look at the back).
- **What to write on it:** one link, locked after writing. For now use https://therefillcafe.com. Later, each card can open its own member page, for example `/m/0427`, matching the number printed on the card. The printer can write and lock the chips in the same run that numbers the cards.

## Print files (`out/print/`, true size plus 3 mm bleed on every side, 91.6 × 60 mm)

| File | What it is |
|---|---|
| `REFILL-card-1-front-art.pdf` | Front, CMYK. Espresso background. Inside the cup: coffee brown (#4A2A17) with "SIP MORE.", which the heat ink covers. |
| `REFILL-card-2-front-thermochromic.pdf` | Front, the shape of the inside of the cup. **Black = thermochromic ink**, espresso colour (match #352317), turns clear at **31 °C**. When it clears, the coffee and the message printed underneath show. |
| `REFILL-card-3-front-copper-foil.pdf` | Front. **Black = copper hot foil**: the lid, the cup, the measuring marks inside it, the contactless mark after REFILL, and the small rule under SPECIALTY COFFEE. "MEMBERS ONLY" stays knocked out of the lid (white = no foil). |
| `REFILL-card-4-back-art.pdf` | Back, CMYK on plaster (#F3EFE6). Headline, four perks, name and valid-until lines, the rules, the TAP HERE circle (the chip goes under it), and an empty MEMBER No. box. |
| `REFILL-card-5-back-numbering-guide.pdf` | Where the member number goes (sample 0427, Montserrat, 3.4 mm, espresso). Ask the printer to number the cards one after another (0001, 0002…). |

**Order of print on the front:** art, then thermochromic ink, then copper foil on top.

## Spec for the print shop

- 0.76 mm PVC with the NFC inlay sealed inside, the normal way NFC cards are made. A paper card can't hold the chip neatly.
- Soft-touch matt laminate on both sides. Rounded corners, 3.18 mm radius (the bank card standard).
- **The extra mile, optional:** copper edge painting all round, and spot UV on the measuring marks.
- The back has lines for the name and the valid-until date, written by hand at the till. On soft-touch laminate, use a permanent marker and test it first.
- Ask for a proof of the thermochromic ink on the real card. It has to match the espresso when cold so the cup reads as empty.
- The text in the PDFs is live text with embedded fonts. Ask the printer to convert to outlines if their workflow needs it.

## Change it

Edit `tools/card.html` (it draws both sides; open it in a browser with `?side=back`, `?state=warm`). Then run:

```
node tools/render.js     # print PDFs and the previews
node tools/shot.js       # the two flat-light mockups
node tools/photoshot.js  # the product-photo mockup
```
