# REFILL drink label: 50 × 30 mm, XPrinter XP-235B

The cup from the logo is on every label, filled to the size ordered: a third
for S, two thirds for M, nearly full for L. Hot drinks get steam above the lid
and iced drinks get ice cubes in the cup, so the bar can read the drink from
across the counter. Next to the cup: the order number and time, the drink, the
changes, the customer's name in a black bar, the REFILL wordmark and a short
line at the bottom.

It prints in black only, because the XP-235B is direct thermal (no ink, no
ribbon). Use 50 × 30 mm direct-thermal labels with gaps.

## Printing

Open `out/refill-drink-label.html` in Chrome on the bar PC. It works offline
because the fonts and logo are inside the file. Fill in the drink and press
**Print label**. In the print dialog choose the XP-235B, paper 50 × 30 mm,
margins none, scale 100%.

A till can open a label ready to print with
`refill-drink-label.html?drink=Flat%20White&size=S&temp=hot&mods=Oat%20milk&name=Sara&order=A25`.

## Files

- `template.html`: the label design and the print page
- `build.py`: puts the font and logo into `out/refill-drink-label.html`
- `render.js`: sample PDFs (50 × 30 mm) and 203-dpi PNGs in `out/`
- `sheet.py`: `out/preview-thermal.png`, the samples as pure black dots

Rebuild:

    python3 build.py && NODE_PATH=$(npm root -g) node render.js && python3 sheet.py
