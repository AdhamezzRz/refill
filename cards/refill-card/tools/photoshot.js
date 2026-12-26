const { chromium } = require('playwright'); const path = require('path');
(async () => { const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1600, height: 1000 }, deviceScaleFactor: 2 });
  await p.goto('file://' + path.join(__dirname, 'photo.html')); await p.waitForTimeout(1200);
  await (await p.$('.scene')).screenshot({ path: path.join(__dirname, '../out/REFILL-card-photo-mockup.jpg'), quality: 92 }); await b.close(); })();
