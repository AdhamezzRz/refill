const http = require('http'), fs = require('fs'), path = require('path'), { chromium } = require('playwright');
const ROOT = __dirname, OUT = process.env.OUT || path.join(ROOT, 'out');
const shots = JSON.parse(process.argv[2] || '[["hero-rest","rest","hero"]]');
const T = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png' };
const srv = http.createServer((q, r) => { const f = path.join(ROOT, decodeURIComponent(q.url.split('?')[0]));
  fs.readFile(f, (e, b) => { if (e) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': T[path.extname(f)] || 'application/octet-stream' }); r.end(b); }); });
srv.listen(0, async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const W = +(process.env.W || 1600), H = +(process.env.H || 1200);
  for (const [name, state, cam] of shots) {
    const p = await b.newPage({ viewport: { width: W, height: H } });
    p.on('console', m => m.type() === 'error' && console.log('console:', m.text())); p.on('pageerror', e => console.log('pageerror:', e.message));
    const t0 = Date.now();
    await p.goto(`http://127.0.0.1:${srv.address().port}/scene.html?state=${state}&cam=${cam}&w=${W}&h=${H}`);
    await p.waitForFunction('window.__done === true', null, { timeout: 300000 });
    await p.screenshot({ path: path.join(OUT, name + '.png') }); console.log(name, (Date.now() - t0) / 1000 + 's'); await p.close();
  }
  await b.close(); srv.close();
});
