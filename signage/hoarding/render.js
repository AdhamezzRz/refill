// Renders out/*.html to a vector PDF (400 x 325 mm, scale to the real glass)
// and a PNG preview. Usage: NODE_PATH=$(npm root -g) node render.js
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const out = path.join(__dirname, 'out');

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 2000, height: 1625 }, deviceScaleFactor: 1 });
  for (const f of fs.readdirSync(out).filter(f => f.endsWith('.html')).sort()) {
    const base = path.join(out, f.replace(/\.html$/, ''));
    await page.goto('file://' + path.join(out, f));
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(300);
    await page.screenshot({ path: base + '.png', clip: { x: 0, y: 0, width: 2000, height: 1625 } });
    await page.pdf({ path: base + '.pdf', width: '400mm', height: '325mm', printBackground: true, pageRanges: '1' });
    console.log('rendered', f);
  }
  await browser.close();
})();
