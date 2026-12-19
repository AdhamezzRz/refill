const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const shots = (process.argv[3] || 'hero,can,cup').split(',');
  for (const s of shots) {
    const [w, h] = s === 'hero' ? [2000, 1400] : [1400, 1750];
    const p = await b.newPage({ viewport: { width: w, height: h } });
    const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('console', m => m.type() === 'error' && errs.push(m.text()));
    const t0 = Date.now();
    await p.goto(`http://127.0.0.1:8765/scene.html?shot=${s}&w=${w}&h=${h}`);
    await p.waitForFunction(() => document.title === 'ready', null, { timeout: 300000 });
    await p.screenshot({ path: `${process.argv[2]}/mock-${s}.png` });
    console.log(s, (Date.now() - t0) / 1000 + 's', errs.slice(0, 3));
    await p.close();
  }
  await b.close();
})();
