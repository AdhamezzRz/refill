// Renders the launcher icons and the TV banner from mark.svg. Run: node art/render.js
const { chromium } = require('playwright'); const fs = require('fs'); const path = require('path');
const here = __dirname, res = path.join(here, '..', 'res');
const mark = fs.readFileSync(path.join(here, 'mark.svg'), 'utf8');
const font = process.env.FONT ? 'data:font/woff2;base64,' + fs.readFileSync(process.env.FONT).toString('base64') : '';
const banner = `<html><head><style>@font-face{font-family:A;src:url(${font})}
html,body{margin:0;width:320px;height:180px;background:#1d1410;overflow:hidden}
.w{display:flex;align-items:center;gap:14px;height:100%;padding:0 24px;box-sizing:border-box;font-family:A,sans-serif}
.w svg{width:72px;height:72px;flex:none}.t{color:#fff7ec;font-size:30px;font-weight:700;line-height:1}
.s{color:#ff5a1f;font-size:21px;font-weight:600;margin-top:6px;letter-spacing:.5px}</style></head>
<body><div class="w">${mark}<div><div class="t">Brewzy</div><div class="s">Screens</div></div></div></body></html>`;
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 320, height: 180 }, deviceScaleFactor: 2 });
  await p.setContent(banner); await p.evaluate(() => document.fonts.ready);
  fs.mkdirSync(path.join(res, 'drawable-xxxhdpi'), { recursive: true });
  await p.screenshot({ path: path.join(res, 'drawable-xxxhdpi', 'banner.png') });
  // a 320x180 copy for drawable-xhdpi is made from it: python3 -c "from PIL import Image; Image.open('res/drawable-xxxhdpi/banner.png').resize((320,180), Image.LANCZOS).save('res/drawable-xhdpi/banner.png')"
  for (const [d, s] of [['mdpi', 48], ['hdpi', 72], ['xhdpi', 96], ['xxhdpi', 144], ['xxxhdpi', 192]]) {
    const q = await b.newPage({ viewport: { width: s, height: s } });
    await q.setContent('<html><body style="margin:0;background:transparent">' + mark.replace('<svg ', '<svg width="' + s + '" height="' + s + '" ') + '</body></html>');
    fs.mkdirSync(path.join(res, 'mipmap-' + d), { recursive: true });
    await q.screenshot({ path: path.join(res, 'mipmap-' + d, 'ic_launcher.png'), omitBackground: true });
  }
  await b.close();
})();
