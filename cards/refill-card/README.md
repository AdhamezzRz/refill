# The REFILL Card

A members' card the size of a bank card (85.6 × 54 mm). Guests show it at the till and pay less. There are no percentages on it: what each member gets is set at the till, so you can change it any time without reprinting.

**The idea:** the front says *Pay less.* Next to it is a copper cup that looks empty. When a guest holds the card, the warmth of the hand fills the cup with coffee and shows the rest of the line: *SIP MORE.*. The card says: *Hold it warm. See what's inside.*.

**The back** says "Refill Membership Card" and "Show it. Pay less. Every visit.", with one benefit, member prices on every visit, and the member number.


- `out/REFILL-card-photoreal-1.jpg`, `out/REFILL-card-photoreal-2.jpg`: photo-realistic mockups made with Higgsfield from the flat card art. Good for showing people, but they are AI pictures: for exact wording and sizes, use the print PDFs.
- `out/REFILL-card-photo-mockup.jpg`: front and back on a stone table with a cup, like a product photo.
- `out/REFILL-card-mockup.jpg`: front and back together, flat light.
- `out/REFILL-card-mockup-hold-it.jpg`: the card on the table (22 °C) next to the same card in a warm hand (31 °C).
- `out/REFILL-card-front-flat.jpg`, `out/REFILL-card-back-flat.jpg`: each side, flat.

## Send this to the printer: `out/REFILL-membership-cards-01-20-PRINT.pdf`

40 pages: card 01 front, card 01 back, card 02 front, card 02 back, and so on to card 20. Each back has its member number already printed (01 to 20), so the printer doesn't number them. Every page is 91.6 × 60 mm (85.6 × 54 mm card plus 3 mm bleed), CMYK, with the text turned into shapes and the copper kept as a smooth vector gradient. For more cards, run `node tools/members.js 21 40`.

## Unnumbered version: `out/REFILL-card-PRINT.pdf`

- Two pages: page 1 is the front, page 2 is the back.
- Each page is 91.6 × 60 mm: the card (85.6 × 54 mm, bank-card size) plus 3 mm bleed on every side. The trim box is set in the file.
- CMYK, made with Ghostscript's standard colour conversion. Every letter is turned into shapes, so the printer needs no fonts. Everything is sharp vector, with no images in the file. Ask for a printed proof: copper and dark brown vary between presses.
- The copper is printed as a brushed-copper gradient: one light across the whole cup, two bright bands like polished metal, a fine bright edge on the inside of the cup and on the marks. The gradients stay smooth vector in CMYK (no pixels), so they print clean at any size. If the printer offers real copper hot foil, give them the layer files in `out/print/` instead (see below).
- The MEMBER No. box is left empty. The printer numbers the cards in it (0001, 0002…) in Montserrat, as shown in `REFILL-card-5-back-numbering-guide.pdf`.
- Rounded corners, 3.18 mm radius.

## The NFC chip

The card has a contactless chip inside. A guest taps their phone on it and a link opens, with no app needed.

- **Front:** a copper-foil contactless mark sits right after the REFILL name, like a seventh letter. It is set at the same height and spacing as the letters. It is the only NFC mark on the card; the back has none.
- **Where the chip goes:** behind the top left of the front, near the mark: a round inlay of 20 mm or less, centred 22 mm from the left and 12.5 mm from the top, as you look at the front. There is almost no foil in that corner. This matters because metal foil over the antenna weakens the signal, so the big copper cup is kept at least 9 mm away.
- **Chip:** NTAG216 (or NTAG215).
- **What to write on it:** one link, locked after writing. For now use https://therefillcafe.com. Later, each card can open its own member page, for example `/m/0427`, matching the number printed on the card. The printer can write and lock the chips in the same run that numbers the cards.

## Print files (`out/print/`, true size plus 3 mm bleed on every side, 91.6 × 60 mm)

| File | What it is |
|---|---|
| `REFILL-card-1-front-art.pdf` | Front, CMYK. Espresso background. Inside the cup: coffee brown (#4A2A17) with "SIP MORE.", which the heat ink covers. |
| `REFILL-card-2-front-thermochromic.pdf` | Front, the shape of the inside of the cup. **Black = thermochromic ink**, espresso colour (match #352317), turns clear at **31 °C**. When it clears, the coffee and the message printed underneath show. |
| `REFILL-card-3-front-copper-foil.pdf` | Front. **Black = copper hot foil**: the lid, the cup, the measuring marks inside it, the contactless mark after REFILL, and the small rule under SPECIALTY COFFEE. "MEMBERS ONLY" stays knocked out of the lid (white = no foil). |
| `REFILL-card-4-back-art.pdf` | Back, CMYK on plaster (#F3EFE6). Headline, member prices, the rules and an empty MEMBER No. box. |
| `REFILL-card-5-back-numbering-guide.pdf` | Where the member number goes (sample 0427, Montserrat, 3.4 mm, espresso). Ask the printer to number the cards one after another (0001, 0002…). |

**Order of print on the front:** art, then thermochromic ink, then copper foil on top.

## Spec for the print shop

- 0.76 mm PVC with the NFC inlay sealed inside, the normal way NFC cards are made. A paper card can't hold the chip neatly.
- Soft-touch matt laminate on both sides. Rounded corners, 3.18 mm radius (the bank card standard).
- **The extra mile, optional:** copper edge painting all round, and spot UV on the measuring marks.
- Ask for a proof of the thermochromic ink on the real card. It has to match the espresso when cold so the cup reads as empty.
- The text in the PDFs is live text with embedded fonts. Ask the printer to convert to outlines if their workflow needs it.

## Change it

Edit `tools/card.html` (it draws both sides; open it in a browser with `?side=back`, `?state=warm`). Then run:

```
node tools/render.js     # print PDFs and the previews
node tools/shot.js       # the two flat-light mockups
node tools/photoshot.js  # the product-photo mockup
```
