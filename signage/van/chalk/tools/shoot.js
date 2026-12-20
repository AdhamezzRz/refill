// Chalkboard: art-A/B -> PNG (2x, for the mockups), flats -> PNG, layouts -> PDF, board -> JPG.
// Order: see README (two variants: build/ with the menu, build-nomenu/ without; BUILD and LAYOUTS pick the folder)
const fs = require('fs'), path = require('path'); const { chromium } = require('playwright');
const B = path.resolve(__dirname, '..', process.env.BUILD || 'build'); const LAY = process.env.LAYOUTS || 'REFILL-van-chalk-layouts'; const only = process.argv[2];
const ready = async p => { await p.evaluate(() => document.fonts.ready); await p.waitForTimeout(300); };
(async () => {
  const b = await chromium.launch();
  for (const s of ['A', 'B']) {
    const p = await b.newPage({ viewport: { width: 1206, height: 832 }, deviceScaleFactor: 2 });
    await p.goto('file://' + path.join(B, `art-${s}.svg`)); await ready(p);
    await p.screenshot({ path: path.join(B, `art-${s}.png`), omitBackground: true }); await p.close();
  }
  if (only !== 'art') {
    for (const n of ['flat-rear', 'flat-front']) {
      const p = await b.newPage({ deviceScaleFactor: 2 }); await p.goto('file://' + path.join(B, n + '.svg')); await ready(p);
      await (await p.$('svg')).screenshot({ path: path.join(B, n + '.png') }); await p.close();
    }
    let p = await b.newPage(); await p.goto('file://' + path.join(B, LAY + '.html')); await ready(p);
    await p.pdf({ path: path.join(B, LAY + '.pdf'), preferCSSPageSize: true, printBackground: true }); await p.close();
    if (fs.existsSync(path.join(B, 'board.html'))) {
      p = await b.newPage({ viewport: { width: 2400, height: 1500 } }); await p.goto('file://' + path.join(B, 'board.html')); await ready(p);
      await p.screenshot({ path: path.join(B, 'board.jpg'), type: 'jpeg', quality: 92, fullPage: true }); await p.close();
    }
  }
  await b.close(); console.log('shot', only || 'all');
})();
