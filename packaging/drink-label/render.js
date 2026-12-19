// Renders sample labels from out/refill-drink-label.html: a vector PDF of each
// at 50 x 30 mm, and a PNG at the printer's 203 dpi (8 dots per mm), turned to
// pure black and white so it shows what the thermal head will really print.
// NODE_PATH=$(npm root -g) node render.js
const { chromium } = require('playwright');
const path = require('path');
const page_ = 'file://' + path.join(__dirname, 'out/refill-drink-label.html');
const SAMPLES = [
  { id: 'hot-m', drink: 'Spanish Latte', size: 'M', temp: 'hot', mods: 'Oat milk · Extra shot · Less sweet', name: 'Sara', order: 'A23', line: 'Refill soon.' },
  { id: 'iced-l', drink: 'Iced Pistachio Latte', size: 'L', temp: 'iced', mods: 'Almond milk · Light ice', name: 'Omar', order: 'A24', line: 'Swirl, then sip.' },
  { id: 'hot-s', drink: 'Flat White', size: 'S', temp: 'hot', mods: '', name: '', order: 'A25', line: 'Worth the wait.' },
  { id: 'iced-m', drink: 'Caramel Macchiato', size: 'M', temp: 'iced', mods: 'Skim milk · Half sweet · Extra caramel drizzle · No foam', name: 'Mohamed Abdelrahman', order: 'A26', line: 'Stay cool.' },
];
(async () => {
  const b = await chromium.launch();
  for (const s of SAMPLES) {
    const p = await b.newPage({ viewport: { width: 400, height: 240 }, deviceScaleFactor: 1 });
    const q = new URLSearchParams(s).toString();
    await p.goto(page_ + '?' + q);
    await p.evaluate(() => document.fonts.ready);
    await p.waitForSelector('#live svg .drink text');
    // put the label alone on the page at exactly 400 x 240 px = 50 x 30 mm at 203 dpi
    await p.evaluate(() => {
      const svg = document.querySelector('#live svg').cloneNode(true);
      document.body.innerHTML = ''; document.body.style.cssText = 'margin:0;background:#fff';
      svg.setAttribute('width', 400); svg.setAttribute('height', 240); document.body.appendChild(svg);
      document.head.insertAdjacentHTML('beforeend', '<style>@media print{html,body{width:50mm;height:30mm}svg{width:50mm;height:30mm}}</style>');
    });
    await p.screenshot({ path: path.join(__dirname, `out/sample-${s.id}-203dpi.png`), clip: { x: 0, y: 0, width: 400, height: 240 } });
    await p.pdf({ path: path.join(__dirname, `out/sample-${s.id}.pdf`), width: '50mm', height: '30mm', printBackground: true, pageRanges: '1' });
    await p.close();
  }
  await b.close();
})();
