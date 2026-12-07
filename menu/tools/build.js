// REFILL · the menu as a printable PDF (A4, 2 pages) and as data for the Excel file.
//   node menu/tools/build.js && python3 menu/tools/build_xlsx.py
// → menu/out/REFILL-Menu.pdf, menu/out/menu.json (read by build_xlsx.py → menu/out/REFILL-Menu.xlsx)
// Everything comes from website/public/js/menu-data.js, the same file the website and the in-store screens use.
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path'), vm = require('vm');
const ROOT = path.resolve(__dirname, '..'), OUT = path.join(ROOT, 'out'), WEB = path.resolve(ROOT, '../website/public');
fs.mkdirSync(OUT, { recursive: true });
const box = { window: {} }; vm.runInNewContext(fs.readFileSync(path.join(WEB, 'js/menu-data.js'), 'utf8'), box);
const M = box.window.MENU, VAT = +M.vat || 0;
// items marked hidden stay in the file (and in /admin) but are not on the menu
M.sections.forEach(s => { s.groups.forEach(g => { g.items = g.items.filter(it => !it.hidden); }); s.groups = s.groups.filter(g => g.items.length); });
const BROWN = '#653d26', CARAMEL = '#c7ad91', GREY = '#8e847e', CREAM = '#f2e9db';

/* ---------- flat rows (also written to menu.json for the Excel file) ---------- */
const price = (it, t, o) => {
  if (it.options && it.options[o] && it.options[o][2] != null) return +it.options[o][2];
  const p = it.price; if (p == null) return null;
  return typeof p === 'object' ? (p[t] != null ? +p[t] : null) : +p;
};
const rows = [];
M.sections.forEach(s => s.groups.forEach(g => g.items.forEach(it => {
  if ((it.tags || []).includes('soon')) return;
  const drink = !!it.serve, hot = drink && it.serve.includes('hot'), iced = drink && it.serve.includes('iced');
  (it.options || [null]).forEach((o, oi) => rows.push({
    section: s.title, sectionAr: s.ar, category: g.title, categoryAr: g.ar || '', item: it.name, ar: it.ar, option: o ? o[0] : '',
    hot: hot ? price(it, 'hot', oi) : null, iced: iced ? price(it, 'iced', oi) : null, price: drink ? null : price(it, null, oi), desc: it.desc,
  }));
})));
fs.writeFileSync(path.join(OUT, 'menu.json'), JSON.stringify({ currency: M.currency, vat: VAT, rows }, null, 1));

/* ---------- PDF ---------- */
const b64 = (f, m) => `data:${m};base64,` + fs.readFileSync(f).toString('base64');
const F = n => b64(path.join(WEB, 'assets/fonts', n), 'font/woff2');
const logoSvg = fs.readFileSync(path.resolve(ROOT, '../signage/storefront/out/refill-sign-artwork-one-line.svg'), 'utf8')
  .replace(/<\?xml[^>]*>|<!--[^]*?-->/g, '').replace(/width="[^"]*" height="[^"]*"/, 'class="logo"');
const qrLib = fs.readFileSync(path.join(WEB, 'vendor/qrcode.js'), 'utf8');
const esc = s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
const range = it => { const ps = it.options.map((o, i) => price(it, (it.serve || [null])[0], i)).filter(v => v != null); const lo = Math.min(...ps), hi = Math.max(...ps); return lo === hi ? String(lo) : `${lo}–${hi}`; };

function group(g) {
  const drinks = g.items.some(it => it.serve), two = drinks && g.items.some(it => it.serve && it.serve.includes('hot')) && g.items.some(it => it.serve && it.serve.includes('iced'));
  const cell = v => `<span class="p${v == null ? ' na' : ''}">${v == null ? '–' : v}</span>`;
  return `<div class="grp"><div class="grp__h"><b>${esc(g.title)}</b><span class="ar">${esc(g.ar || '')}</span>${two ? '<span class="cols"><i>Hot</i><i>Iced</i></span>' : ''}</div>` +
    g.items.filter(it => !(it.tags || []).includes('soon')).map(it => {
      let cells, extra = '';
      if (it.options) {
        const each = it.options.some(o => o[2] != null);
        cells = (two ? cell(null) : '') + `<span class="p p--r">${range(it)}</span>`;
        extra = `<p class="opts">${it.options.map((o, i) => esc(o[0]) + (each ? ` <b>${price(it, null, i)}</b>` : '')).join(' &nbsp;·&nbsp; ')}</p>`;
      } else if (two) cells = ['hot', 'iced'].map(k => cell(it.serve.includes(k) ? price(it, k) : null)).join('');
      else cells = cell(price(it, (it.serve || [null])[0]));
      return `<div class="row"><div class="row__t"><span class="n">${esc(it.name)}</span><span class="ar">${/[\u0600-\u06ff]/.test(it.ar) ? esc(it.ar) : ''}</span><span class="dots"></span>${cells}</div>${extra}<p class="d">${esc(it.desc)}</p></div>`;
    }).join('') + '</div>';
}
// a column is a list of parts; a part is a section, or some of its groups (so a long section can run over two columns)
const part = ([s, from = 0, to = 99, cont = false], i) => `<header class="sec${i ? ' sec--next' : ''}"><p class="sec__k">${cont ? 'Continued' : esc(s.when)}</p><h2><span>${esc(s.title)}</span><span class="ar">${esc(s.ar)}</span></h2></header>${s.groups.slice(from, to).map(group).join('')}`;
const column = parts => `<section class="col">${parts.map(part).join('')}</section>`;
const pageOf = (a, b, label, n) => `<div class="page"><header class="hd">${logoSvg}<div class="hd__r"><p class="hd__menu">menu</p><p class="hd__k">${label}</p></div></header>
  <main class="cols2">${column(a)}${column(b)}</main>
  <footer class="ft"><div class="ft__qr"><div class="js-qr"></div><p><b>Order ahead, skip the line</b><span>therefillcafe.com</span></p></div><p class="ft__m">Prices in Egyptian pounds${VAT ? ` · <b>+ ${VAT}% VAT</b>` : ''}</p><p class="ft__n">${n} / 2</p></footer></div>`;

const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>REFILL · Menu</title><style>
@font-face{font-family:M;src:url(${F('montserrat-latin.woff2')}) format('woff2');font-weight:200 700}
@font-face{font-family:I;src:url(${F('inter-latin.woff2')}) format('woff2');font-weight:400 600}
@font-face{font-family:A;src:url(${F('alexandria-arabic.woff2')}) format('woff2');font-weight:300 600}
@font-face{font-family:S;src:url(${F('great-vibes.woff2')}) format('woff2')}
@page{size:210mm 297mm;margin:0}*{box-sizing:border-box;margin:0;padding:0}
body{font-family:I,Arial,sans-serif;color:${BROWN};-webkit-print-color-adjust:exact;print-color-adjust:exact}
.page{position:relative;width:210mm;height:297mm;padding:13mm 14mm 0;background:${CREAM};overflow:hidden;page-break-after:always;display:flex;flex-direction:column}
.ar{font-family:A,M,sans-serif;direction:rtl;unicode-bidi:isolate}
.hd{display:flex;justify-content:space-between;align-items:flex-end;padding-bottom:5mm;border-bottom:.4mm solid ${BROWN}}
.logo{display:block;width:36mm;height:auto}
.hd__r{text-align:right}.hd__menu{font:400 13mm/.8 S;color:${BROWN}}.hd__k{margin-top:2.6mm;font:700 2.5mm/1 M;letter-spacing:.3em;text-transform:uppercase;color:${GREY}}
.cols2{flex:1;min-height:0;display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:10mm;padding-top:4.8mm}
.col{min-width:0}
.sec h2{display:flex;justify-content:space-between;align-items:baseline;font:700 7.4mm/1 M;letter-spacing:.02em;text-transform:uppercase}
.sec h2 .ar{font:500 5.4mm/1 A;color:${BROWN}}
.sec__k{font:700 2.1mm/1 M;letter-spacing:.26em;text-transform:uppercase;color:${GREY};margin-bottom:2mm}
.grp{margin-top:4.2mm}.sec--next{margin-top:6mm}
.grp__h{display:flex;align-items:baseline;gap:3mm;padding-bottom:1.6mm;border-bottom:.25mm solid ${CARAMEL}}
.grp__h b{font:700 2.55mm/1 M;letter-spacing:.24em;text-transform:uppercase;color:#8a6a4f}
.grp__h .ar{font:500 3mm/1 A;color:${GREY}}
.cols{margin-left:auto;display:flex}.cols i{width:11mm;text-align:right;font:700 1.9mm/1 M;letter-spacing:.2em;text-transform:uppercase;font-style:normal;color:${GREY}}
.row{padding-top:1.7mm;break-inside:avoid}
.row__t{display:flex;align-items:baseline;gap:2mm}
.n{font:600 3.45mm/1.15 M;letter-spacing:-.005em;white-space:nowrap}
.row .ar{font:400 2.9mm/1 A;color:${GREY};white-space:nowrap}
.dots{flex:1;min-width:1.6mm;height:0;align-self:center;margin-top:1.1mm;border-bottom:.3mm dotted rgba(101,61,38,.4)}
.p{width:11mm;text-align:right;font:600 3.55mm/1 M;font-variant-numeric:tabular-nums;white-space:nowrap}.p.na{color:rgba(101,61,38,.3);font-weight:400}.p--r{width:auto;min-width:11mm}
.d{margin-top:.8mm;font:400 2.38mm/1.36 I;color:#7a675b}
.opts{margin-top:1mm;font:500 2.5mm/1.3 M;letter-spacing:.04em;color:${BROWN}}.opts b{font-weight:700}
.ft{display:grid;grid-template-columns:1fr auto auto;gap:8mm;align-items:center;height:19mm;margin-top:auto;border-top:.25mm solid ${CARAMEL}}
.ft__qr{display:flex;align-items:center;gap:3.4mm}.ft__qr svg{display:block;width:13mm;height:13mm}.ft__qr svg rect:first-child{fill:transparent}.ft__qr svg path,.ft__qr svg rect:not(:first-child){fill:${BROWN}}
.ft__qr p{display:grid;gap:1.2mm}.ft__qr b{font:700 2.6mm/1 M;letter-spacing:.14em;text-transform:uppercase}.ft__qr span{font:500 2.7mm/1 I;color:${GREY}}
.ft__m,.ft__n{font:600 2.1mm/1 M;letter-spacing:.2em;text-transform:uppercase;color:${GREY}}.ft__m b{font-weight:700;font-size:2.7mm;color:${BROWN}}
</style></head><body>${pageOf([[M.sections[0]]], [[M.sections[1]]], 'Drinks', 1)}${pageOf([[M.sections[2]]], [[M.sections[3]]], 'Bakehouse &amp; kitchen', 2)}
<script>${qrLib}</script><script>document.querySelectorAll('.js-qr').forEach(function(e){var q=qrcode(0,'M');q.addData('https://therefillcafe.com/menu');q.make();e.innerHTML=q.createSvgTag({cellSize:4,margin:0,scalable:true});});</script></body></html>`;

(async () => {
  const b = await chromium.launch(), p = await b.newPage();
  await p.setContent(html, { waitUntil: 'load' }); await p.evaluate(() => document.fonts.ready);
  // a long name + its Arabic name can be wider than the column: step the Arabic down until the row fits
  const tight = await p.evaluate(() => { let n = 0; document.querySelectorAll('.row__t').forEach(r => { const a = r.querySelector('.ar'); let f = 2.9; while (r.scrollWidth > r.clientWidth + 0.5 && f > 2.1) { f -= 0.1; a.style.fontSize = f + 'mm'; } if (f < 2.9) n++; if (r.scrollWidth > r.clientWidth + 0.5) throw new Error('row too wide: ' + r.textContent); }); return n; });
  console.log('rows with a smaller Arabic name:', tight);
  // report any column that does not fit its page
  const over = await p.evaluate(() => [...document.querySelectorAll('.page')].map((pg, i) => { const f = pg.querySelector('.ft').getBoundingClientRect(), cols = [...pg.querySelectorAll('.col')].map(c => { const l = c.lastElementChild.getBoundingClientRect(); return Math.round((f.top - l.bottom) / 3.7795); }); return `page ${i + 1}: free space under the columns ${cols.join(' / ')} mm (negative = does not fit)`; }));
  console.log(over.join('\n'));
  await p.pdf({ path: path.join(OUT, 'REFILL-Menu.pdf'), width: '210mm', height: '297mm', printBackground: true, preferCSSPageSize: true });
  await b.close();
  console.log('rows for Excel:', rows.length);
})();
