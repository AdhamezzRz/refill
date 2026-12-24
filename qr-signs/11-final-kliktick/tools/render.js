// Renders build/_manifest.json faces: vector PDF at true size, a 600 dpi PNG (transparent outside the part),
// and a proof PNG with the cut line in magenta. Then the books (all tables in one PDF each).
const fs = require('fs'), path = require('path');
const { chromium } = require('playwright');
const root = path.resolve(__dirname, '..');
const { jobs, books = [] } = JSON.parse(fs.readFileSync(path.resolve(root, process.argv[2] || 'build/_manifest.json'), 'utf8'));   // the back: build/back/_manifest.json
const PX = 96 / 25.4, DPI = +(process.env.DPI || 600);
(async () => {
  const browser = await chromium.launch();
  for (const j of jobs) {
    for (const dir of ['pdf', 'png', 'proof']) fs.mkdirSync(path.join(j.out, dir), { recursive: true });
    const page = await browser.newPage({ deviceScaleFactor: DPI / 96 });
    await page.setViewportSize({ width: Math.ceil(j.w_mm * PX), height: Math.ceil(j.h_mm * PX) });
    await page.goto('file://' + j.html, { waitUntil: 'load' });
    await page.evaluate(() => document.fonts.ready);
    await page.pdf({ path: path.join(j.out, 'pdf', j.name + '.pdf'), width: (j.w_mm / 25.4).toFixed(5) + 'in', height: (j.h_mm / 25.4).toFixed(5) + 'in', printBackground: true, pageRanges: '1' });
    const clip = { x: 0, y: 0, width: j.w_mm * PX, height: j.h_mm * PX };
    await page.screenshot({ path: path.join(j.out, 'png', j.name + '.png'), omitBackground: true, clip });
    await page.evaluate(() => document.body.classList.add('proof'));
    await page.screenshot({ path: path.join(j.out, 'proof', j.name + '-cutline.png'), omitBackground: true, clip });
    await page.close();
  }
  // the books: every table in one PDF, one page each, at true size
  for (const b of books) {
    const page = await browser.newPage();
    await page.goto('file://' + b.html, { waitUntil: 'load' });
    await page.pdf({ path: path.join(b.out, b.name + '.pdf'), preferCSSPageSize: true, printBackground: true });
    await page.close();
  }
  await browser.close();
  console.log('rendered', jobs.length, 'faces and', books.length, 'books');
})();
