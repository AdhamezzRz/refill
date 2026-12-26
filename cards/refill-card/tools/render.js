// REFILL Card: print PDFs (true size, 3 mm bleed, one file per layer) and preview PNGs. Usage: node tools/render.js
const path = require('path'), fs = require('fs');
const { chromium } = require('playwright');
const OUT = path.join(__dirname, '..', 'out'), SRC = 'file://' + path.join(__dirname, 'card.html');
const MM = 96 / 25.4;
const PDFS = [
  ['REFILL-card-1-front-art', 'side=front&mode=art'], ['REFILL-card-2-front-thermochromic', 'side=front&mode=thermo'],
  ['REFILL-card-3-front-copper-foil', 'side=front&mode=foil'], ['REFILL-card-4-back-art', 'side=back&mode=art'], ['REFILL-card-5-back-numbering-guide', 'side=back&mode=number'],
];
const PNGS = [['preview-front', 'side=front&bleed=0'], ['preview-front-warm', 'side=front&bleed=0&state=warm'], ['preview-back', 'side=back&bleed=0']];
(async () => {
  fs.mkdirSync(path.join(OUT, 'print'), { recursive: true }); fs.mkdirSync(path.join(OUT, 'preview'), { recursive: true });
  const b = await chromium.launch();
  for (const [name, q] of PDFS) {
    const p = await b.newPage(); await p.goto(SRC + '?' + q); await p.waitForFunction(() => document.body.dataset.ready);
    await p.pdf({ path: path.join(OUT, 'print', name + '.pdf'), width: '91.6mm', height: '60mm', printBackground: true, pageRanges: '1' }); await p.close();
  }
  for (const [name, q] of PNGS) {
    const p = await b.newPage({ deviceScaleFactor: 3000 / (85.6 * MM) }); await p.setViewportSize({ width: Math.ceil(85.6 * MM), height: Math.ceil(54 * MM) });
    await p.goto(SRC + '?' + q); await p.waitForFunction(() => document.body.dataset.ready);
    await p.screenshot({ path: path.join(OUT, 'preview', name + '.png'), omitBackground: true, clip: { x: 0, y: 0, width: 85.6 * MM, height: 54 * MM } }); await p.close();
  }
  await b.close(); console.log('done');
})();
