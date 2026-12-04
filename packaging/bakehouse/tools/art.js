// REFILL · bakehouse packaging: the artwork itself (croissant box, butter paper, seal sticker), as SVG in millimetres.
// The idea: the REFILL cup is the window in the lid. A full box fills the cup; an empty one says "Time for a refill."
// Used by build.js, which turns this into print files, printer sheets and mockups.
const fs = require('fs'), path = require('path');
const REPO = path.resolve(__dirname, '../../..');
const BROWN = '#653d26', GREY = '#8e847e', CYAN = '#00a0c6', MAGENTA = '#e2007a';
const r2 = n => Math.round(n * 100) / 100;

/* ---------- logo ---------- */
// wordmark outlines, from the storefront sign artwork (the six letters of REFILL)
const P = [...fs.readFileSync(path.join(REPO, 'signage/storefront/out/refill-sign-artwork-one-line.svg'), 'utf8').matchAll(/<path d="([^"]+)"/g)].map(m => m[1]);
const WORD = P.slice(2, 8).map(d => `<path d="${d}"/>`).join(''), WORD_W = 491.332, WORD_Y = 181.213, WORD_H = 62.666;
const word = (cx, cy, w, fill) => `<g fill="${fill}" transform="translate(${r2(cx)} ${r2(cy)}) scale(${w / WORD_W}) translate(${-WORD_W / 2} ${-(WORD_Y + WORD_H / 2)})">${WORD}</g>`;
// the cup mark lives in a 100-unit square: a rim line and a cup, drawn with a 6.7 stroke
const CUP = 'M16.7 27h66.6v28.5a33.3 33.3 0 0 1-66.6 0Z', RIM = 'M16 4h68', STROKE = 6.7;
const HOLE = 'M13.35 23.65H86.65V55.5A36.65 36.65 0 0 1 13.35 55.5Z';       // the cup's outer edge: this is what the die cuts out of the lid
const MARK_H = 91.5, MARK_TOP = 0.65, HOLE_W = 73.3;                         // the whole mark is 91.5 units tall
const mark = (cx, top, h, ink) => { const s = h / MARK_H; return `<g transform="translate(${r2(cx - 50 * s)} ${r2(top - MARK_TOP * s)}) scale(${r2(s * 1000) / 1000})" fill="none" stroke="${ink}" stroke-width="${STROKE}"><path d="${RIM}"/><path d="${CUP}"/></g>`; };

/* ---------- type ---------- */
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
function tx(x, y, s, o = {}) {
  const { size = 2.4, w = 500, ls = 0, anchor = 'start', fill = BROWN, ar = false } = o;
  return `<text x="${r2(x)}" y="${r2(y)}" font-family="${ar ? 'A' : 'M'}" font-weight="${w}" font-size="${size}"${ls ? ` letter-spacing="${r2(ls * size)}"` : ''} text-anchor="${anchor}" fill="${fill}"${ar ? ' direction="rtl"' : ''}>${esc(s)}</text>`;
}
// a panel's artwork is drawn upright in its own frame, then turned to sit on the flat sheet
function panel(x, y, w, h, rot, inner) {
  const t = rot === 0 ? `translate(${x} ${y})` : rot === 180 ? `translate(${x + w} ${y + h}) rotate(180)` : rot === 90 ? `translate(${x + w} ${y}) rotate(90)` : `translate(${x} ${y + h}) rotate(-90)`;
  return `<g transform="${t}">${inner}</g>`;
}

/* ---------- QR code (the site's own generator) ---------- */
const qrcode = new Function(fs.readFileSync(path.join(REPO, 'website/public/vendor/qrcode.js'), 'utf8') + ';return qrcode;')();
function qr(x, y, size, url, ink) {
  const q = qrcode(0, 'M'); q.addData(url); q.make();
  const n = q.getModuleCount(), m = size / n; let d = '';
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (q.isDark(r, c)) d += `M${r2(x + c * m)} ${r2(y + r * m)}h${r2(m)}v${r2(m)}h${r2(-m)}z`;
  return `<path d="${d}" fill="${ink}"/>`;
}
const ORDER_URL = 'https://therefillcafe.com/menu';

/* ---------- the box ----------
   One piece of board. On the flat sheet, outside face up, from top to bottom: front wall, base, back wall, lid, tuck flap.
   The side walls hang off the base; glue tabs on the front and back walls hold the corners; dust flaps on the lid tuck inside. */
const SIZES = {
  small: { key: 'small', name: 'Small', holds: 'one or two croissants', W: 190, D: 140, H: 70 },
  large: { key: 'large', name: 'Large', holds: 'four to six pastries', W: 260, D: 200, H: 75 },
};
for (const S of Object.values(SIZES)) Object.assign(S, { T: 30, F: 40, G: S.H - 12, FW: S.W + 2 * S.H, FH: 2 * S.H + 2 * S.D + 30 });
const lidMark = S => { const h = 0.62 * S.D, s = h / MARK_H; return { h, s, cx: S.W / 2, top: (S.D - h) / 2, x0: S.W / 2 - 50 * s, y0: (S.D - h) / 2 - MARK_TOP * s }; };
// the window, in lid coordinates (and as a path on the flat sheet)
const holeLocal = S => { const m = lidMark(S); return `<path transform="translate(${r2(m.x0)} ${r2(m.y0)}) scale(${r2(m.s * 1000) / 1000})" d="${HOLE}"/>`; };
const holeBox = S => { const m = lidMark(S); return { x: m.x0 + 13.35 * m.s, y: m.y0 + 23.65 * m.s, w: HOLE_W * m.s, h: (92.15 - 23.65) * m.s }; };

function die(S) {
  const { W, D, H, T, F, G } = S, x1 = H, x2 = H + W, yB = H, yK = H + D, yL = 2 * H + D, yT = 2 * H + 2 * D, R = 9, N = 9;
  const tabR = y => `L${x2} ${y + 1}L${x2 + G} ${y + 6}L${x2 + G} ${y + H - 6}L${x2} ${y + H - 1}L${x2} ${y + H}`, tabL = y => `L${x1} ${y + H - 1}L${x1 - G} ${y + H - 6}L${x1 - G} ${y + 6}L${x1} ${y + 1}L${x1} ${y}`;
  const cut = `M${x1} 0L${W / 2 + H - N} 0A${N} ${N} 0 0 0 ${W / 2 + H + N} 0L${x2} 0` + tabR(0) + `L${x2 + H} ${yB}L${x2 + H} ${yK}L${x2} ${yK}` + tabR(yK) +
    `L${x2} ${yL + 2}L${x2 + F} ${yL + 14}L${x2 + F} ${yT - 14}L${x2} ${yT - 2}L${x2} ${yT}L${x2 - 1} ${yT}L${x2 - 1} ${yT + T - R}A${R} ${R} 0 0 1 ${x2 - 1 - R} ${yT + T}L${x1 + 1 + R} ${yT + T}A${R} ${R} 0 0 1 ${x1 + 1} ${yT + T - R}L${x1 + 1} ${yT}L${x1} ${yT}` +
    `L${x1} ${yT - 2}L${x1 - F} ${yT - 14}L${x1 - F} ${yL + 14}L${x1} ${yL + 2}L${x1} ${yL}` + tabL(yK) + `L0 ${yK}L0 ${yB}L${x1} ${yB}` + tabL(0) + 'Z';
  const crease = `M${x1} ${yB}H${x2}M${x1} ${yK}H${x2}M${x1} ${yL}H${x2}M${x1} ${yT}H${x2}M${x1} 0V${yT}M${x2} 0V${yT}`;
  const m = lidMark(S), hole = `<path transform="translate(${r2(x1 + m.x0)} ${r2(yL + m.y0)}) scale(${r2(m.s * 1000) / 1000})" d="${HOLE}"/>`;
  return { cut, crease, hole };
}
const dieLines = (S, k = 1, closed = false) => { const d = die(S); return `<g fill="none" stroke-linejoin="round"><path d="${d.cut}" stroke="${MAGENTA}" stroke-width="${0.25 * k}"/><g stroke="${MAGENTA}" stroke-width="${0.25 * k}" vector-effect="non-scaling-stroke">${closed ? '' : d.hole.replace('<path', `<path stroke-width="${r2(0.25 * k / lidMark(S).s)}"`)}</g><path d="${d.crease}" stroke="${CYAN}" stroke-width="${0.25 * k}" stroke-dasharray="${2 * k} ${1.2 * k}"/></g>`; };

/* Option B, the closed lid: no window. The cup sits in the middle and its outline repeats outwards,
   layer after layer, until it runs off the lid. The lines thin as they go. */
function lidLayers(S, ink) {
  const { W, D } = S, k = W / 190, h = 0.36 * D, s = h / MARK_H, top = (D - h) / 2, x0 = W / 2 - 50 * s, y0 = top - MARK_TOP * s;
  const far = Math.hypot(W / 2, D / 2) / s, gap = 5.2 * k / s, first = 6.4 * k / s, n = Math.ceil((far - first) / gap);
  // the mark's outer shape (rim to the bottom of the cup), pushed out by d
  const ring = d => { const a = r2(36.65 + d), t = r2(0.65 - d); d = r2(d); return `M13.35 ${t}H86.65A${d} ${d} 0 0 1 ${r2(50 + a)} .65V55.5A${a} ${a} 0 0 1 ${r2(50 - a)} 55.5V.65A${d} ${d} 0 0 1 13.35 ${t}Z`; };
  let rings = '';
  for (let i = 0; i <= n; i++) rings += `<path d="${ring(first + i * gap)}" stroke-width="${r2((0.62 - 0.36 * Math.min(1, i / 9)) * k / s)}"/>`;
  return `<svg x="0" y="0" width="${W}" height="${D}" viewBox="0 0 ${W} ${D}" overflow="hidden"><g transform="translate(${r2(x0)} ${r2(y0)}) scale(${r2(s * 1000) / 1000})" fill="none" stroke="${ink}">${rings}</g></svg>` + mark(W / 2, top, h, ink);
}

/* Each panel is drawn upright in its own frame (width × height in mm), then placed on the flat sheet.
   way = 'plaster' (brown ink on the bare board) or 'brown' (brown flood, artwork left as bare board) */
function outsidePanels(S, way, paper = '#fff', closed = false) {
  const { W, D, H } = S, flood = way === 'brown', ink = flood ? paper : BROWN, k = W / 190;
  // lid: the cup. Its rim is printed, its body is cut out. Beside it, a gauge.
  const m = lidMark(S), hb = holeBox(S), gx = hb.x + hb.w + 4.5 * k, tick = (y, label, bold) => `<path d="M${r2(gx)} ${r2(y)}h${r2(5 * k)}" stroke="${ink}" stroke-width="${r2(0.4 * k)}"/>` + tx(gx + 7 * k, y + 0.75 * k, label, { size: 2.1 * k, w: bold ? 700 : 500, ls: .22, fill: ink });
  const lid = closed ? lidLayers(S, ink) : `<rect x="${r2(m.x0 + 16 * m.s)}" y="${r2(m.y0 + 0.65 * m.s)}" width="${r2(68 * m.s)}" height="${r2(STROKE * m.s)}" fill="${ink}"/>` +
    tick(hb.y + 3 * k, 'FULL') + tick(hb.y + hb.h / 2, 'HALF') + tick(hb.y + hb.h - 3 * k, 'REFILL', true);
  // front wall: the name
  const front = word(W / 2, H * 0.48, W * 0.44, ink) + tx(W / 2, H * 0.48 + W * 0.44 * WORD_H / WORD_W / 2 + 8.5 * k, 'SPECIALTY COFFEE  ·  BAKEHOUSE', { size: 2.15 * k, w: 600, ls: .3, anchor: 'middle', fill: ink });
  const back = tx(W / 2, H * 0.47, 'BEST SHARED.', { size: 8.4 * k, w: 300, ls: .12, anchor: 'middle', fill: ink }) +
    tx(W / 2, H * 0.47 + 8 * k, 'NO ONE WILL KNOW IF YOU DON’T.', { size: 2.15 * k, w: 600, ls: .3, anchor: 'middle', fill: ink }) +
    tx(W / 2, H - 7.5 * k, 'THEREFILLCAFE.COM  ·  EL SHOROUK, NEW CAIRO', { size: 1.9 * k, w: 600, ls: .26, anchor: 'middle', fill: ink });
  const left = tx(D / 2, H * 0.4, 'CRUMBS ARE PART', { size: 6.6 * k, w: 300, ls: .12, anchor: 'middle', fill: ink }) + tx(D / 2, H * 0.4 + 9.4 * k, 'OF THE DEAL.', { size: 6.6 * k, w: 300, ls: .12, anchor: 'middle', fill: ink }) +
    tx(D / 2, H - 9 * k, 'بالهنا والشفا', { size: 3.6 * k, w: 400, anchor: 'middle', fill: ink, ar: true });
  // right wall: what is inside, to tick with a pen
  const opts = ['Cheese', 'Berry', 'Almond', 'Chocolate', 'Something else'], cx0 = D / 2 - 44 * k, cx1 = D / 2 + 10 * k, ry = i => H * 0.5 + i * 9.6 * k;
  const right = tx(cx0 - 2.2 * k, H * 0.29, 'FILLED WITH', { size: 2.15 * k, w: 700, ls: .3, fill: ink }) +
    opts.map((o, i) => { const x = i < 3 ? cx0 : cx1, y = ry(i < 3 ? i : i - 3); return `<circle cx="${r2(x)}" cy="${r2(y - 1.25 * k)}" r="${r2(2.2 * k)}" fill="none" stroke="${ink}" stroke-width="${r2(0.4 * k)}"/>` + tx(x + 5.4 * k, y, o, { size: 3.3 * k, w: 500, fill: ink }); }).join('');
  const base = mark(W / 2, D / 2 - 27 * k, 15 * k, ink) + tx(W / 2, D / 2 + 1 * k, 'THIS IS THE BOTTOM.', { size: 2.5 * k, w: 700, ls: .3, anchor: 'middle', fill: ink }) +
    tx(W / 2, D / 2 + 7.2 * k, 'The good part is on the other side.', { size: 3 * k, w: 400, anchor: 'middle', fill: ink }) +
    tx(W / 2, D - 10 * k, 'REFILL  ·  SPECIALTY COFFEE & BAKEHOUSE  ·  EL SHOROUK, NEW CAIRO', { size: 1.8 * k, w: 600, ls: .24, anchor: 'middle', fill: ink });
  return { lid, front, back, left, right, base, ground: flood ? BROWN : paper };
}
/* inside: one colour. Optional, but it carries the punchline. */
function insidePanels(S) {
  const { W, D } = S, k = W / 190, q = 21 * k, qx = W / 2 - 31.5 * k;
  const base = tx(W / 2 + 1.2 * k, D * 0.42, 'EMPTY?', { size: 30 * k, w: 200, ls: .08, anchor: 'middle' }) + tx(W / 2, D * 0.42 + 13 * k, 'Time for a refill.', { size: 6 * k, w: 500, anchor: 'middle' }) +
    qr(qx, D - 14 * k - q, q, ORDER_URL, BROWN) + tx(qx + q + 6 * k, D - 14 * k - q + 4.6 * k, 'ORDER THE NEXT ONE', { size: 2.15 * k, w: 700, ls: .3 }) +
    tx(qx + q + 6 * k, D - 14 * k - q + 11 * k, 'therefillcafe.com', { size: 3.4 * k, w: 500 }) + tx(qx + q + 6 * k, D - 14 * k - 1 * k, 'خلصت؟ اطلب تاني', { size: 3.8 * k, w: 400, ar: true, anchor: 'end' });
  // the lid, seen open: the cup hangs upside down above this line
  const lid = tx(W / 2, D - 15 * k, 'ENJOY EVERY LAYER', { size: 2.3 * k, w: 700, ls: .34, anchor: 'middle' }) + tx(W / 2, D - 7.6 * k, 'بالهنا والشفا', { size: 3.6 * k, w: 400, anchor: 'middle', ar: true });
  return { base, lid };
}
/* the flat sheet, outside face up */
function boxOutside(S, way, paper = '#fff', closed = false) {
  const { W, D, H, F } = S, yL = 2 * H + D, a = outsidePanels(S, way, paper, closed);
  let s = `<rect x="-6" y="-6" width="${S.FW + 12}" height="${S.FH + 12}" fill="${paper}"/>`;
  if (way === 'brown') s += `<g fill="${BROWN}"><rect x="${H - 2}" y="-3" width="${W + 4}" height="${S.FH + 6}"/><rect x="-3" y="${H - 1}" width="${S.FW + 6}" height="${D + 2}"/><rect x="${H - F - 3}" y="${yL}" width="${W + 2 * F + 6}" height="${D}"/></g>`;
  return s + panel(H, yL, W, D, 0, a.lid) + panel(H, 0, W, H, 0, a.front) + panel(H, H + D, W, H, 180, a.back) + panel(0, H, H, D, -90, a.left) + panel(H + W, H, H, D, 90, a.right) + panel(H, H, W, D, 0, a.base);
}
/* the flat sheet, inside face up (the sheet turned over left to right) */
function boxInside(S, paper = '#fff') {
  const { W, D, H } = S, a = insidePanels(S);
  return `<rect x="-6" y="-6" width="${S.FW + 12}" height="${S.FH + 12}" fill="${paper}"/>` + panel(H, H, W, D, 180, a.base) + panel(H, 2 * H + D, W, D, 180, a.lid);
}

/* ---------- butter paper ----------
   A field of cups, each filled a little more than the one before it, so the sheet reads as bands running from empty to full.
   Bricks of 30 × 26 mm; the pattern repeats every 150 × 260 mm, and can be laid over a sheet of any size. */
const CELL = { w: 30, h: 26, cols: 5, rows: 10 };
const WORDS = { '1,2': ['BUTTER', 'SIDE UP'], '3,7': ['طازة', 'من الفرن'], '4,4': ['CRUMBS', 'WELCOME'], '0,9': ['REFILL', 'BAKEHOUSE'] };
function paperCup(cx, cy, level, ink) {
  const w = 11.5, s = w / HOLE_W, x = cx - 50 * s, y = cy - (MARK_H / 2 + MARK_TOP) * s, top = 27, bottom = 88.8, ft = r2(bottom - (bottom - top) * level / 4);
  const dx = ft > 55.5 ? r2(Math.sqrt(33.3 * 33.3 - (ft - 55.5) * (ft - 55.5))) : 0;
  const fill = level <= 0 ? '' : ft > 55.5 ? `<path d="M${r2(50 - dx)} ${ft}H${r2(50 + dx)}A33.3 33.3 0 0 1 ${r2(50 - dx)} ${ft}Z" fill="${ink}"/>` : `<path d="M16.7 ${ft}H83.3V55.5A33.3 33.3 0 0 1 16.7 55.5Z" fill="${ink}"/>`;
  return `<g transform="translate(${r2(x)} ${r2(y)}) scale(${r2(s * 1000) / 1000})">${fill}<g fill="none" stroke="${ink}" stroke-width="${STROKE}"><path d="${RIM}"/><path d="${CUP}"/></g></g>`;
}
function butterPaper(w, h, ink = BROWN, paper = '#fff', ox = 0, oy = 0, layers = false) {
  if (layers) return butterPaperB(w, h, ink, paper, ox, oy);
  let s = `<rect width="${w}" height="${h}" fill="${paper}"/>`;
  for (let r = Math.floor(oy / CELL.h) - 1; (r - 1) * CELL.h - oy < h; r++) for (let c = Math.floor(ox / CELL.w) - 1; (c - 1) * CELL.w - ox < w; c++) {
    const odd = ((r % 2) + 2) % 2, cx = (c + 0.5 + odd * 0.5) * CELL.w - ox, cy = (r + 0.5) * CELL.h - oy;
    const key = `${((c % CELL.cols) + CELL.cols) % CELL.cols},${((r % CELL.rows) + CELL.rows) % CELL.rows}`, wd = WORDS[key];
    if (wd) { const ar = /[؀-ۿ]/.test(wd[0]); s += tx(cx, cy - (ar ? 0.4 : 0.6), wd[0], { size: ar ? 3 : 2.1, w: ar ? 500 : 700, ls: ar ? 0 : .24, anchor: 'middle', fill: ink, ar }) + tx(cx, cy + (ar ? 4.4 : 3.2), wd[1], { size: ar ? 3 : 2.1, w: ar ? 500 : 700, ls: ar ? 0 : .24, anchor: 'middle', fill: ink, ar }); }
    else s += paperCup(cx, cy, ((((c + r) % 5) + 5) % 5), ink);
  }
  return s;
}

/* Butter paper, option B: layers. Scallops that overlap like roof tiles, each one the round bottom of the cup drawn
   in three layers. A few are solid and carry the mark. Tiles of 30 × 15 mm; the pattern repeats every 150 × 150 mm. */
const SCALE = { r: 15, cols: 5, rows: 10 };
const SOLID = new Set(['0,0', '2,2', '4,4', '1,6', '3,8']);   // spread evenly: no two solid scallops touch
function butterPaperB(w, h, ink = BROWN, paper = '#fff', ox = 0, oy = 0) {
  const R = SCALE.r; let s = `<rect width="${w}" height="${h}" fill="${paper}"/>`;
  // lower rows first: each row hangs over the one below it
  for (let r = Math.ceil((h + oy) / R) + 1; r * R - oy > -2 * R; r--) for (let c = Math.floor(ox / (2 * R)) - 1; (c - 1) * 2 * R - ox < w; c++) {
    const odd = ((r % 2) + 2) % 2, cx = r2((c + odd * 0.5) * 2 * R - ox), cy = r2(r * R - oy);
    const key = `${((c % SCALE.cols) + SCALE.cols) % SCALE.cols},${((r % SCALE.rows) + SCALE.rows) % SCALE.rows}`;
    if (SOLID.has(key)) s += `<circle cx="${cx}" cy="${cy}" r="${R}" fill="${ink}" stroke="${ink}" stroke-width=".5"/>` + mark(cx, cy - 3.2, 9.4, paper);
    else s += `<g fill="none" stroke="${ink}"><circle cx="${cx}" cy="${cy}" r="${R}" fill="${paper}" stroke-width=".5"/><circle cx="${cx}" cy="${cy}" r="${r2(R * .7)}" stroke-width=".36"/><circle cx="${cx}" cy="${cy}" r="${r2(R * .4)}" stroke-width=".36"/></g><circle cx="${cx}" cy="${cy}" r="${r2(R * .1)}" fill="${ink}"/>`;
  }
  return s;
}

/* ---------- seal sticker, 45 mm ---------- */
function sticker(d = 45, bleed = 0, paper = '#fff') {
  const c = d / 2, rt = d / 2 - 6.2, rb = rt + 1.55, t = 'font-family="M" font-weight="700" font-size="2.15" text-anchor="middle" fill="' + paper + '"';
  return `<circle cx="${c}" cy="${c}" r="${c + bleed}" fill="${BROWN}"/>` + mark(c, c - 8.4, 15.4, paper) +
    `<defs><path id="stk-t" d="M${c - rt} ${c}A${rt} ${rt} 0 0 1 ${c + rt} ${c}"/><path id="stk-b" d="M${c - rb} ${c}A${rb} ${rb} 0 0 0 ${c + rb} ${c}"/></defs>` +
    `<text ${t} letter-spacing=".9"><textPath href="#stk-t" startOffset="50%">REFILL BAKEHOUSE</textPath></text>` +
    `<text ${t} letter-spacing=".34"><textPath href="#stk-b" startOffset="50%">CRUMBS ARE PART OF THE DEAL</textPath></text>` +
    `<circle cx="${r2(c - rt - 0.7)}" cy="${c}" r=".5" fill="${paper}"/><circle cx="${r2(c + rt + 0.7)}" cy="${c}" r=".5" fill="${paper}"/>`;
}

module.exports = { BROWN, GREY, CYAN, MAGENTA, r2, tx, esc, word, mark, panel, qr, SIZES, lidMark, holeLocal, holeBox, die, dieLines, outsidePanels, insidePanels, boxOutside, boxInside, WORD_W, WORD_H, butterPaper, butterPaperB, paperCup, CELL, SCALE, lidLayers, sticker, HOLE, CUP, RIM, STROKE, MARK_H, REPO, ORDER_URL };
