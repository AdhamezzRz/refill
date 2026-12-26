// REFILL Card: print PDFs (true size, 3 mm bleed, one file per layer) and preview PNGs. Usage: node tools/render.js
const path = require('path'), fs = require('fs');
const { chromium } = require('playwright');
const OUT = path.join(__dirname, '..', 'out'), SRC = 'file://' + path.join(__dirname, 'card.html');
const MM = 96 / 25.4;
const PAGE = '@page{size:91.6mm 60mm;margin:0}html,body{margin:0;padding:0;overflow:hidden}';
const PDFS = [
  ['REFILL-card-1-front-art', 'side=front&mode=art'], ['REFILL-card-2-front-thermochromic', 'side=front&mode=thermo'],
  ['REFILL-card-3-front-copper-foil', 'side=front&mode=foil'], ['REFILL-card-4-back-art', 'side=back&mode=art'], ['REFILL-card-5-back-numbering-guide', 'side=back&mode=number'],
];
const PNGS = [['preview-front', 'side=front&bleed=0'], ['preview-front-warm', 'side=front&bleed=0&state=warm'], ['preview-back', 'side=back&bleed=0']];
(async () => {
  fs.mkdirSync(path.join(OUT, 'print'), { recursive: true }); fs.mkdirSync(path.join(OUT, 'preview'), { recursive: true });
  const b = await chromium.launch();
  for (const [name, q] of PDFS) {
    const p = await b.newPage(); await p.goto(SRC + '?' + q); await p.waitForFunction(() => document.body.dataset.ready);
    await p.addStyleTag({ content: PAGE });
    await p.pdf({ path: path.join(OUT, 'print', name + '.pdf'), preferCSSPageSize: true, printBackground: true, pageRanges: '1' }); await p.close();
  }
  for (const [name, q] of PNGS) {
    const p = await b.newPage({ deviceScaleFactor: 3000 / (85.6 * MM) }); await p.setViewportSize({ width: Math.ceil(85.6 * MM), height: Math.ceil(54 * MM) });
    await p.goto(SRC + '?' + q); await p.waitForFunction(() => document.body.dataset.ready);
    await p.screenshot({ path: path.join(OUT, 'preview', name + '.png'), omitBackground: true, clip: { x: 0, y: 0, width: 85.6 * MM, height: 54 * MM } }); await p.close();
  }
  // the plain print file: page 1 front, page 2 back, full colour, copper printed as colour, no sample number
  const parts = [];
  for (const side of ['front', 'back']) {
    const p = await b.newPage(); await p.goto(SRC + '?side=' + side + '&plain=1'); await p.waitForFunction(() => document.body.dataset.ready);
    await p.addStyleTag({ content: PAGE });
    const f = path.join(OUT, 'print', '_plain-' + side + '.pdf'); parts.push(f);
    await p.pdf({ path: f, preferCSSPageSize: true, printBackground: true, pageRanges: '1' }); await p.close();
  }
  const joined = path.join(OUT, 'print', '_plain.pdf');
  require('child_process').execFileSync('pdfunite', [...parts, joined]);
  // for the printer: every letter turned into shapes (no fonts needed at the print shop)
  require('child_process').execFileSync('gs', ['-q', '-dSAFER', '-dBATCH', '-dNOPAUSE', '-sDEVICE=pdfwrite', '-dNoOutputFonts',
    '-dPDFSETTINGS=/prepress', '-dCompatibilityLevel=1.6',
    '-o', joined + '.outlined.pdf', joined]);
  // CMYK, keeping every gradient as a smooth vector gradient
  require('child_process').execFileSync('python3', [path.join(__dirname, 'cmyk.py'), joined + '.outlined.pdf', path.join(OUT, 'REFILL-card-PRINT.pdf')], { stdio: 'inherit' });
  [...parts, joined, joined + '.outlined.pdf'].forEach(f => fs.unlinkSync(f));
  // exact trim + bleed: 91.6 × 60 mm
  require('child_process').execFileSync('python3', ['-c', `
import pypdf,sys
r=pypdf.PdfReader(sys.argv[1]); w=pypdf.PdfWriter()
for pg in r.pages:
    box=pypdf.generic.RectangleObject([0,0,91.6/25.4*72,60/25.4*72]); pg.mediabox=box; pg.cropbox=box; pg.trimbox=pypdf.generic.RectangleObject([3/25.4*72,3/25.4*72,88.6/25.4*72,57/25.4*72]); pg.bleedbox=box; w.add_page(pg)
w.write(sys.argv[1])`, path.join(OUT, 'REFILL-card-PRINT.pdf')]);
  await b.close(); console.log('done');
})();
