// Renders build/art-A.svg and art-B.svg to transparent PNGs at 2x (2412 x 1664), for tools/mockup.py.
const fs = require('fs'), path = require('path'); const { chromium } = require('playwright');
const B = path.resolve(__dirname, '../build'); const SCALE = +(process.env.SCALE || 2);
(async () => {
  const b = await chromium.launch();
  for (const s of ['A', 'B']) {
    const p = await b.newPage({ viewport: { width: 1206, height: 832 }, deviceScaleFactor: SCALE });
    await p.goto('file://' + path.join(B, `art-${s}.svg`)); await p.evaluate(() => document.fonts.ready); await p.waitForTimeout(300);
    await p.screenshot({ path: path.join(B, `art-${s}.png`), omitBackground: true }); await p.close();
  }
  await b.close(); console.log('rendered art A, B');
})();
