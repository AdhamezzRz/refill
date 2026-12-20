// flat-*.svg -> PNG, the layouts -> PDF, the board -> JPG
const path = require('path'); const { chromium } = require('playwright'); const B = path.resolve(__dirname, '../build');
(async () => {
  const b = await chromium.launch();
  for (const n of ['flat-rear', 'flat-front']) {
    const p = await b.newPage({ deviceScaleFactor: 2 }); await p.goto('file://' + path.join(B, n + '.svg'));
    await p.evaluate(() => document.fonts.ready); await p.waitForTimeout(300);
    const el = await p.$('svg'); await el.screenshot({ path: path.join(B, n + '.png') }); await p.close();
  }
  let p = await b.newPage(); await p.goto('file://' + path.join(B, 'REFILL-van-wrap-layouts.html'));
  await p.evaluate(() => document.fonts.ready); await p.waitForTimeout(300);
  await p.pdf({ path: path.join(B, 'REFILL-van-wrap-layouts.pdf'), preferCSSPageSize: true, printBackground: true }); await p.close();
  const fs = require('fs');
  if (fs.existsSync(path.join(B, 'board.html'))) {
    p = await b.newPage({ viewport: { width: 2400, height: 1500 }, deviceScaleFactor: 1 });
    await p.goto('file://' + path.join(B, 'board.html')); await p.evaluate(() => document.fonts.ready); await p.waitForTimeout(500);
    await p.screenshot({ path: path.join(B, 'board.jpg'), type: 'jpeg', quality: 92, fullPage: true }); await p.close();
  }
  await b.close(); console.log('shot');
})();
