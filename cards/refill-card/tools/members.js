// REFILL membership cards 01–20 for the printer: one PDF, front then back for each card, each back with its own
// member number. True size with 3 mm bleed, letters as shapes, CMYK, gradients kept as vectors.
// Usage: node tools/members.js [from] [to]   (default 1 20)
const path = require('path'), fs = require('fs'), { execFileSync } = require('child_process');
const { chromium } = require('playwright');
const OUT = path.join(__dirname, '..', 'out'), SRC = 'file://' + path.join(__dirname, 'card.html');
const PAGE = '@page{size:91.6mm 60mm;margin:0}html,body{margin:0;padding:0;overflow:hidden}';
const FROM = +(process.argv[2] || 1), TO = +(process.argv[3] || 20), W = String(TO).length < 2 ? 2 : String(TO).length;
(async () => {
  const tmp = fs.mkdtempSync(path.join(OUT, '.members-')), b = await chromium.launch();
  const pdf = async (q, f) => {
    const p = await b.newPage(); await p.goto(SRC + '?' + q); await p.waitForFunction(() => document.body.dataset.ready);
    await p.addStyleTag({ content: PAGE });
    await p.pdf({ path: f, preferCSSPageSize: true, printBackground: true, pageRanges: '1' }); await p.close(); return f;
  };
  const front = await pdf('side=front&plain=1', path.join(tmp, 'front.pdf')), parts = [];
  for (let n = FROM; n <= TO; n++) {
    const no = String(n).padStart(W, '0');
    parts.push(front, await pdf('side=back&plain=1&no=' + no, path.join(tmp, 'back-' + no + '.pdf')));
  }
  await b.close();
  const joined = path.join(tmp, 'all.pdf'), outl = path.join(tmp, 'outlined.pdf');
  const name = `REFILL-membership-cards-${String(FROM).padStart(W, '0')}-${String(TO).padStart(W, '0')}-PRINT.pdf`, final = path.join(OUT, name);
  execFileSync('pdfunite', [...parts, joined]);
  execFileSync('gs', ['-q', '-dSAFER', '-dBATCH', '-dNOPAUSE', '-sDEVICE=pdfwrite', '-dNoOutputFonts', '-dPDFSETTINGS=/prepress', '-dCompatibilityLevel=1.6', '-o', outl, joined]);
  execFileSync('python3', [path.join(__dirname, 'cmyk.py'), outl, final], { stdio: 'inherit' });
  execFileSync('python3', ['-c', `
import pypdf,sys
r=pypdf.PdfReader(sys.argv[1]); w=pypdf.PdfWriter()
for pg in r.pages:
    box=pypdf.generic.RectangleObject([0,0,91.6/25.4*72,60/25.4*72]); pg.mediabox=box; pg.cropbox=box; pg.bleedbox=box
    pg.trimbox=pypdf.generic.RectangleObject([3/25.4*72,3/25.4*72,88.6/25.4*72,57/25.4*72]); w.add_page(pg)
w.add_metadata({'/Title':'REFILL membership cards ${FROM}-${TO}','/Author':'REFILL Specialty Coffee'})
w.write(sys.argv[1])`, final]);
  fs.rmSync(tmp, { recursive: true, force: true });
  console.log(name);
})();
