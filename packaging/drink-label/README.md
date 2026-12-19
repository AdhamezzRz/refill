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

## Mockups

`out/refill-label-mockup-hero.jpg`, `-can.jpg` and `-cup.jpg` show the label on
a 330 ml aluminium can and a 16 oz clear iced cup. They are 3D renders made in
`mockup/` with three.js:

    cd mockup && npm install
    NODE_PATH=$(npm root -g) node labels.js .     # label-*.png from the print page
    # tex-*.png are those labels as thermal print on label stock
    python3 -m http.server 8765 --bind 127.0.0.1 &
    NODE_PATH=$(npm root -g) node shoot.js . hero,can,cup
