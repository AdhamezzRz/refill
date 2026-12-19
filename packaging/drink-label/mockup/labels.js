const { chromium } = require('playwright');
const L = [
  { id: 'can', drink: 'Cold Brew', size: 'M', temp: 'iced', mods: 'Original · No sugar', name: 'Nour', order: 'A31', line: 'Stay cool.' },
  { id: 'cup', drink: 'Iced Spanish Latte', size: 'L', temp: 'iced', mods: 'Oat milk · Extra shot', name: 'Omar', order: 'A24', line: 'Swirl, then sip.' },
];
(async () => {
  const b = await chromium.launch();
  for (const s of L) {
    const p = await b.newPage({ viewport: { width: 400, height: 240 } });
    await p.goto('file:///home/user/refill/packaging/drink-label/out/refill-drink-label.html?' + new URLSearchParams(s));
    await p.evaluate(() => document.fonts.ready);
    await p.waitForSelector('#live svg .drink text');
    await p.evaluate(() => {
      const svg = document.querySelector('#live svg').cloneNode(true);
      document.body.innerHTML = ''; document.body.style.cssText = 'margin:0;background:#fff';
      svg.setAttribute('width', 400); svg.setAttribute('height', 240); document.body.appendChild(svg);
    });
    await p.screenshot({ path: `${process.argv[2]}/label-${s.id}.png`, clip: { x: 0, y: 0, width: 400, height: 240 } });
  }
  await b.close();
})();
