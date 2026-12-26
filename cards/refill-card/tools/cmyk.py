"""Turn an RGB vector PDF into a CMYK one without rasterising its gradients.

Ghostscript turns smooth gradients into pictures when it converts colours, so instead:
every RGB colour in the file (fills, strokes, and each stop of every gradient) is sent
through Ghostscript's own colour conversion as a plain swatch, and the CMYK values it gives
back are written straight into the file. Usage: python3 cmyk.py in.pdf out.pdf
"""
import subprocess, sys, tempfile, os
import pypdf
from pypdf.generic import (ArrayObject, ContentStream, FloatObject, NameObject, DecodedStreamObject)

src, dst = sys.argv[1], sys.argv[2]
r = pypdf.PdfReader(src)
w = pypdf.PdfWriter(clone_from=r)

key = lambda c: tuple(round(float(v), 5) for v in c)
colours = set()

def walk_fn(fn, visit):
    fn = fn.get_object()
    t = fn.get('/FunctionType')
    if t == 2:
        visit(fn)
    elif t == 3:
        for f in fn['/Functions']:
            walk_fn(f, visit)
    elif t is not None:
        raise SystemExit(f'unsupported function type {t}')

def shadings(page):
    res = page['/Resources']
    for k, v in (res.get('/Pattern') or {}).items():
        o = v.get_object()
        if '/Shading' in o: yield o['/Shading'].get_object()
    for k, v in (res.get('/Shading') or {}).items():
        yield v.get_object()

for page in w.pages:
    cs = ContentStream(page.get_contents(), w)
    for ops, op in cs.operations:
        if op in (b'rg', b'RG'): colours.add(key(ops))
    for sh in shadings(page):
        if sh.get('/ColorSpace') != '/DeviceRGB': raise SystemExit('shading not in DeviceRGB')
        walk_fn(sh['/Function'], lambda f: [colours.add(key(f.get('/C0', [0, 0, 0]))), colours.add(key(f.get('/C1', [1, 1, 1])))])

colours = sorted(colours)
# one page per colour, through Ghostscript's CMYK conversion
with tempfile.TemporaryDirectory() as d:
    ps = os.path.join(d, 's.ps'); out = os.path.join(d, 's.pdf')
    with open(ps, 'w') as f:
        f.write('<< /PageSize [20 20] >> setpagedevice\n')
        for c in colours: f.write(f'{c[0]} {c[1]} {c[2]} setrgbcolor 0 0 10 10 rectfill showpage\n')
    subprocess.run(['gs', '-q', '-dSAFER', '-dBATCH', '-dNOPAUSE', '-sDEVICE=pdfwrite', '-sColorConversionStrategy=CMYK',
                    '-sProcessColorModel=DeviceCMYK', '-dCompressPages=false', '-o', out, ps], check=True)
    sw = pypdf.PdfReader(out)
    table = {}
    for c, pg in zip(colours, sw.pages):
        val = None
        for ops, op in ContentStream(pg.get_contents(), sw).operations:
            if op == b'k': val = [float(v) for v in ops]
            elif op == b'g': val = [0, 0, 0, 1 - float(ops[0])]
            elif op in (b'sc', b'scn') and len(ops) == 4: val = [float(v) for v in ops]
            if val: break
        if val is None: raise SystemExit(f'no CMYK found for {c}')
        table[c] = val
    assert len(table) == len(colours)

num = lambda v: FloatObject(round(v, 4))
done = set()
for page in w.pages:
    cs = ContentStream(page.get_contents(), w)
    new = []
    for ops, op in cs.operations:
        if op in (b'rg', b'RG'):
            new.append(([num(v) for v in table[key(ops)]], b'k' if op == b'rg' else b'K'))
        else:
            new.append((ops, op))
    cs.operations = new
    page.replace_contents(cs)
    for sh in shadings(page):
        sh[NameObject('/ColorSpace')] = NameObject('/DeviceCMYK')
        def fix(f):
            if id(f) in done or len(f.get('/C0', [0, 0, 0])) == 4: return   # shared between gradients: already done
            done.add(id(f))
            f[NameObject('/C0')] = ArrayObject(num(v) for v in table[key(f.get('/C0', [0, 0, 0]))])
            f[NameObject('/C1')] = ArrayObject(num(v) for v in table[key(f.get('/C1', [1, 1, 1]))])
        walk_fn(sh['/Function'], fix)
    grp = page.get('/Group')
    if grp is not None and grp.get_object().get('/CS') == '/DeviceRGB':
        grp.get_object()[NameObject('/CS')] = NameObject('/DeviceCMYK')

w.compress_identical_objects()
for p in w.pages: p.compress_content_streams()
w.write(dst)
print(f'{len(colours)} colours converted to CMYK')
