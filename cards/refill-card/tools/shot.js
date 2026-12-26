const { chromium } = require('playwright'); const path = require('path');
(async () => { const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1600, height: 1000 }, deviceScaleFactor: 2 });
  await p.goto('file://' + path.join(__dirname, 'mockup.html')); await p.waitForTimeout(800);
  const s = await p.$$('.scene'); await s[0].screenshot({ path: path.join(__dirname, '../out/REFILL-card-mockup.jpg'), quality: 90 }); await s[1].screenshot({ path: path.join(__dirname, '../out/REFILL-card-mockup-hold-it.jpg'), quality: 90 });
  await b.close(); })();
