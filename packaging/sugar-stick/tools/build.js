// REFILL · sugar stick (the tall, one-spoon sachet): print artwork, a sheet for the packer, and mockups.
//   node packaging/sugar-stick/tools/build.js [stick width mm] [stick length mm] [grams]
// Defaults: 20 × 110 mm finished stick, 5 g. The film is printed flat and wrapped: fin | ½ back | front | ½ back | fin.
// → out/REFILL-sugar-stick-production.pdf      3 sheets for the packer (outlines only, no fonts)
//   out/refill-sugar-stick-{white,brown}-artwork.pdf|svg   one film repeat at 1:1, no guides
//   out/REFILL-sugar-stick-mockup-table.jpg, -mockup-studio.jpg
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path'), { execFileSync } = require('child_process');
const ROOT = path.resolve(__dirname, '..'), OUT = path.join(ROOT, 'out'), WORK = path.join(OUT, 'work'), REPO = path.resolve(ROOT, '../..');
fs.mkdirSync(WORK, { recursive: true });
const b64 = (f, m) => `data:${m};base64,` + fs.readFileSync(f).toString('base64');
const F = n => b64(path.join(REPO, 'website/public/assets/fonts', n), 'font/woff2');
const FONTS = `@font-face{font-family:M;src:url(${F('montserrat-latin.woff2')}) format('woff2');font-weight:200 700}
@font-face{font-family:A;src:url(${F('alexandria-arabic.woff2')}) format('woff2');font-weight:300 600}
@font-face{font-family:S;src:url(${F('great-vibes.woff2')}) format('woff2')}`;

const W = +process.argv[2] || 20, L = +process.argv[3] || 110, GRAMS = +process.argv[4] || 5;
const FIN = 5, SEAL = 8, FW = 2 * W + 2 * FIN, CX = FW / 2, X0 = FIN + W / 2, X1 = X0 + W;   // front panel = X0…X1
const BROWN = '#653d26', GREY = '#8e847e', CYAN = '#00a0c6';
const r2 = n => Math.round(n * 100) / 100;

/* ---------- logo outlines (from the storefront sign artwork: cup mark, then the six letters of REFILL) ---------- */
const P = [...fs.readFileSync(path.join(REPO, 'signage/storefront/out/refill-sign-artwork-one-line.svg'), 'utf8').matchAll(/<path d="([^"]+)"/g)].map(m => m[1]);
const MARK = P.slice(0, 2).map(d => `<path d="${d}"/>`).join(''), WORD = P.slice(2, 8).map(d => `<path d="${d}"/>`).join('');
const MARK_X = 182.291, MARK_W = 126.75, MARK_H = 142.605, WORD_W = 491.332, WORD_Y = 181.213, WORD_H = 62.666;

/* ---------- the film artwork, one repeat, in mm ---------- */
const KIND = { white: { en: 'WHITE SUGAR', ar: 'سكر أبيض' }, brown: { en: 'BROWN SUGAR', ar: 'سكر بني' } };
function web(v, paper = '#ffffff') {
  const flood = v === 'brown', ink = flood ? paper : BROWN, k = KIND[v];
  const body = L - 2 * SEAL, u = body / 94;                    // the layout was drawn for a 94 mm body; scale along the length
  const y = n => r2(SEAL + n * u);
  const markW = W * 0.4, ms = markW / MARK_W, wordLen = 50 * u, ws = wordLen / WORD_W;
  const t = 'font-family="M" font-weight="600" font-size="1.9" letter-spacing=".34"';
  const vert = (x, yy, s, anchor = 'start') => `<text transform="translate(${x} ${r2(yy)}) rotate(90)" text-anchor="${anchor}" ${t}>${s}</text>`;
  return `<rect width="${FW}" height="${L}" fill="${paper}"/>` +
    (flood ? `<rect width="${FW}" height="${L}" fill="${BROWN}"/><rect x="0" y="${r2(L / 2 - 4)}" width="3" height="8" fill="${paper}"/>`
      : `<rect width="${FW}" height="${SEAL}" fill="${BROWN}"/><rect y="${L - SEAL}" width="${FW}" height="${SEAL}" fill="${BROWN}"/><rect x="0" y="${r2(L / 2 - 4)}" width="3" height="8" fill="${BROWN}"/>`) +
    `<g fill="${ink}">` +
    // front: cup mark, REFILL running down the stick, "one spoon", what is inside
    `<g transform="translate(${r2(CX - markW / 2)} ${y(4.5)}) scale(${ms}) translate(${-MARK_X} 0)">${MARK}</g>` +
    `<g transform="translate(${CX} ${y(18.5 + 25)}) rotate(90) scale(${ws}) translate(${-WORD_W / 2} ${-(WORD_Y + WORD_H / 2)})">${WORD}</g>` +
    `<text x="${CX}" y="${y(77.5)}" text-anchor="middle" font-family="S" font-size="${r2(W * 0.36)}">one</text>` +
    `<text x="${CX}" y="${y(83.4)}" text-anchor="middle" font-family="S" font-size="${r2(W * 0.36)}">spoon</text>` +
    `<text x="${CX + 0.1}" y="${y(88.2)}" text-anchor="middle" font-family="M" font-weight="700" font-size="${r2(W * 0.0825)}" letter-spacing=".2">${k.en}</text>` +
    `<text x="${CX}" y="${y(92)}" text-anchor="middle" font-family="A" font-weight="500" font-size="${r2(W * 0.105)}" direction="rtl">${k.ar}</text>` +
    // back, read after the seam is made: the strip next to each fold stays clear of the fin
    vert(X0 - 3.6, y(5), `${k.en}  ·  ${GRAMS} g`) + vert(X0 - 3.6, y(89), 'THEREFILLCAFE.COM', 'end') +
    vert(X1 + 2.3, y(5), 'TEAR  ·  POUR  ·  STIR  ·  REFILL') +
    `</g>`;
}
const webSvg = (v, mm = 1, extra = '', paper) => `<svg xmlns="http://www.w3.org/2000/svg" width="${FW * mm}mm" height="${L * mm}mm" viewBox="0 0 ${FW} ${L}">${web(v, paper)}${extra}</svg>`;

/* ---------- a finished stick, as the customer sees it (vector, for the sheet) and with paper and light (for mockups) ---------- */
const frontArt = (v, paper) => `<svg x="0" y="0" width="${W}" height="${L}" viewBox="${X0} 0 ${W} ${L}">${web(v, paper)}</svg>`;
const backArt = (v, paper) => `<svg x="0" y="0" width="${W / 2}" height="${L}" viewBox="${X1} 0 ${W / 2} ${L}">${web(v, paper)}</svg><svg x="${W / 2}" y="0" width="${W / 2}" height="${L}" viewBox="${FIN} 0 ${W / 2} ${L}">${web(v, paper)}</svg>`;
const finFlat = (v, paper) => `<rect x="${W / 2}" y="0" width="${FIN}" height="${L}" fill="${v === 'brown' ? BROWN : paper}"/>${v === 'white' ? `<rect x="${W / 2}" width="${FIN}" height="${SEAL}" fill="${BROWN}"/><rect x="${W / 2}" y="${L - SEAL}" width="${FIN}" height="${SEAL}" fill="${BROWN}"/>` : ''}<path d="M${W / 2} 0V${L}M${W / 2 + FIN} 0V${L}" stroke="rgba(40,22,10,.35)" stroke-width=".12" fill="none"/>`;
let uid = 0;
function stick(v, side = 'front', { lit = 'l' } = {}) {
  const id = 'k' + (++uid), paper = '#f7f1e6';
  const teeth = []; for (let x = 0; x <= W; x += 0.5) teeth.push(`${x},${(x * 2) % 2 ? 0 : 0.55}`);
  const zig = teeth.join(' ') + ' ' + teeth.reverse().map(p => { const [x, y] = p.split(','); return `${x},${r2(L - y)}`; }).join(' ');
  const g = lit === 'l' ? [0, 1] : [1, 0];
  return `<svg class="stick" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${L}" style="overflow:visible"><defs>
<clipPath id="${id}c"><polygon points="${zig}"/></clipPath>
<linearGradient id="${id}p" x1="${g[0]}" x2="${g[1]}" y1="0" y2="0"><stop offset="0" stop-color="#2a1608" stop-opacity=".2"/><stop offset=".1" stop-color="#2a1608" stop-opacity=".04"/><stop offset=".3" stop-color="#fff" stop-opacity=".26"/><stop offset=".52" stop-color="#fff" stop-opacity="0"/><stop offset=".8" stop-color="#2a1608" stop-opacity=".1"/><stop offset="1" stop-color="#2a1608" stop-opacity=".34"/></linearGradient>
<linearGradient id="${id}e" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#2a1608" stop-opacity=".3"/><stop offset="1" stop-color="#2a1608" stop-opacity="0"/></linearGradient>
<linearGradient id="${id}f" x1="0" x2="0" y1="1" y2="0"><stop offset="0" stop-color="#2a1608" stop-opacity=".3"/><stop offset="1" stop-color="#2a1608" stop-opacity="0"/></linearGradient>
<pattern id="${id}r" width="${W}" height=".9" patternUnits="userSpaceOnUse"><rect width="${W}" height=".3" fill="#2a1608" opacity=".2"/><rect y=".3" width="${W}" height=".25" fill="#fff" opacity=".22"/></pattern>
<filter id="${id}n" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency="7" numOctaves="2" seed="${uid * 7}"/><feColorMatrix values="0 0 0 0 .32  0 0 0 0 .22  0 0 0 0 .14  0 0 0 .5 -.14"/></filter>
</defs><g clip-path="url(#${id}c)">${side === 'front' ? frontArt(v, paper) : backArt(v, paper) + finFlat(v, paper)}
${side === 'back' ? `<rect x="${W / 2 + FIN}" y="0" width="1.4" height="${L}" fill="#2a1608" opacity=".14"/>` : ''}
<rect y="${SEAL}" width="${W}" height="${L - 2 * SEAL}" fill="url(#${id}p)"/>
<rect y="${SEAL}" width="${W}" height="5" fill="url(#${id}e)"/><rect y="${L - SEAL - 5}" width="${W}" height="5" fill="url(#${id}f)"/>
<rect width="${W}" height="${SEAL}" fill="url(#${id}r)"/><rect y="${L - SEAL}" width="${W}" height="${SEAL}" fill="url(#${id}r)"/>
<rect width="${W}" height="${L}" filter="url(#${id}n)" style="mix-blend-mode:multiply"/></g></svg>`;
}

/* ---------- sheets for the packer (each sheet is one SVG in mm, A4 landscape) ---------- */
const tx = (x, y, s, { size = 3, w = 500, fill = BROWN, anchor = 'start', ls = 0, fam = 'M', rot = 0 } = {}) => `<text x="${x}" y="${y}" font-family="${fam}" font-weight="${w}" font-size="${size}" fill="${fill}" text-anchor="${anchor}" letter-spacing="${ls}"${rot ? ` transform="rotate(${rot} ${x} ${y})"` : ''}>${s}</text>`;
const dimH = (x1, x2, y, label, up = true) => `<g stroke="${CYAN}" stroke-width=".18" fill="none"><path d="M${x1} ${y}H${x2}M${x1} ${y - 1.4}v2.8M${x2} ${y - 1.4}v2.8"/></g>` + tx((x1 + x2) / 2, y + (up ? -1.3 : 3.3), label, { size: 2.3, fill: CYAN, anchor: 'middle', w: 600 });
const dimV = (x, y1, y2, label, left = true, at = .5) => `<g stroke="${CYAN}" stroke-width=".18" fill="none"><path d="M${x} ${y1}V${y2}M${x - 1.4} ${y1}h2.8M${x - 1.4} ${y2}h2.8"/></g>` + tx(x + (left ? -1.4 : 3.2), y1 + (y2 - y1) * at, label, { size: 2.3, fill: CYAN, anchor: 'middle', w: 600, rot: -90 });
const head = (title, sub, n) => `<rect width="297" height="210" fill="#fff"/>` +
  `<g fill="${BROWN}" transform="translate(16 13.5) scale(${7 / MARK_W}) translate(${-MARK_X} 0)">${MARK}</g>` +
  tx(27, 18, title, { size: 5, w: 700, ls: .2 }) + tx(27, 23, sub, { size: 2.6, fill: GREY, w: 500 }) +
  tx(281, 18, `SHEET ${n} / 3`, { size: 2.3, fill: GREY, anchor: 'end', w: 600, ls: .5 }) + tx(281, 23, 'therefillcafe.com', { size: 2.3, fill: GREY, anchor: 'end' }) +
  `<path d="M16 28H281" stroke="${BROWN}" stroke-width=".3"/>`;
const sheet = inner => `<svg xmlns="http://www.w3.org/2000/svg" width="297mm" height="210mm" viewBox="0 0 297 210">${inner}</svg>`;
const place = (x, y, s, inner, w = FW, h = L) => `<svg x="${x}" y="${y}" width="${w * s}" height="${h * s}" viewBox="0 0 ${w} ${h}">${inner}</svg>`;
const lines = (x, y, arr, o = {}) => arr.map((s, i) => tx(x, y + i * (o.lh || 4.6), s, o)).join('');
const flatStick = (v, side) => `<rect width="${W}" height="${L}" fill="#fff"/>${side === 'front' ? frontArt(v) : backArt(v) + finFlat(v, '#fff')}<rect x=".1" y=".1" width="${W - .2}" height="${L - .2}" fill="none" stroke="rgba(101,61,38,.45)" stroke-width=".2"/>`;

function sheetOverview() {
  const xs = [22, 22 + W + 12, 22 + 2 * (W + 12) + 10, 22 + 3 * (W + 12) + 10], y = 46, cap = ['FRONT', 'BACK', 'FRONT', 'BACK'], kinds = ['white', 'white', 'brown', 'brown'];
  const X = xs[3] + W + 26;
  return sheet(head('SUGAR STICK', `One-spoon stick sachet, ${GRAMS} g. Finished stick shown at 100%. Print this sheet at actual size to check.`, 1) +
    tx((xs[0] + xs[1] + W) / 2, 39, 'WHITE SUGAR', { size: 2.6, w: 700, ls: .5, anchor: 'middle' }) + tx((xs[2] + xs[3] + W) / 2, 39, 'BROWN SUGAR', { size: 2.6, w: 700, ls: .5, anchor: 'middle' }) +
    xs.map((x, i) => place(x, y, 1, flatStick(kinds[i], i % 2 ? 'back' : 'front'), W, L) + tx(x + W / 2, y + L + 5.5, cap[i], { size: 2.1, fill: GREY, w: 600, ls: .4, anchor: 'middle' })).join('') +
    dimH(xs[0], xs[0] + W, y + L + 12, `${W} mm`, false) + dimV(xs[0] - 6, y, y + L, `${L} mm`) +
    tx(X, 39, 'SPECIFICATION', { size: 2.6, w: 700, ls: .5 }) +
    [['Pack', 'Stick pack: fin seal down the back, crimped top and bottom'], ['Finished size', `${W} × ${L} mm (width × length)`], ['Film', `${FW} mm wide, ${L} mm repeat`],
      ['Seals', `${SEAL} mm top and bottom, ${FIN} mm fin each side`], ['Fill', `${GRAMS} g sugar, about one teaspoon`],
      ['Print', '1 colour, surface print on the white paper face'], ['Colour', 'REFILL brown: HEX #653D26 · RGB 101 / 61 / 38'], ['', 'Nearest Pantone 469 C. Match to a swatch before the run.'],
      ['White sugar', 'Brown on white paper, brown seal ends'], ['Brown sugar', 'Brown flood, artwork left as unprinted paper'],
      ['Material', "The packer's food-grade paper / PE stick film, matte white"]]
      .map(([a, b], i) => tx(X, 47 + i * 6.2, a, { size: 2.4, w: 700 }) + tx(X + 27, 47 + i * 6.2, b, { size: 2.4, fill: '#4a3a31' })).join('') +
    `<path d="M${X} 117H281" stroke="rgba(101,61,38,.3)" stroke-width=".2"/>` + tx(X, 124, 'BEFORE YOU PRINT', { size: 2.6, w: 700, ls: .5 }) +
    lines(X, 131, ['1. Sizes are our default. If your machine runs another film width or repeat,', '    send us the numbers and we re-issue the artwork to fit.',
      '2. The eye mark is 3 × 8 mm on the left film edge, mid-repeat. Move or resize it', '    to suit your photocell.',
      '3. The dashed box on the back is left clear for the batch and date code and', '    for any producer details the law requires. We have not added these.',
      '4. All type is outlines, no fonts needed. Smallest type is 4.7 pt, and it is', '    reversed out on the brown stick: check it holds on the proof.',
      '5. Please send a printed proof for approval before the full run.'], { size: 2.4, fill: '#4a3a31', lh: 5 }) +
    tx(16, 200, 'REFILL · Specialty Coffee · El Shorouk, New Cairo', { size: 2.2, fill: GREY, w: 600, ls: .4 }) + tx(281, 200, 'Sheets 2 and 3: film artwork with dimensions', { size: 2.2, fill: GREY, anchor: 'end' }));
}
function sheetFilm(v, n) {
  const s = 1.35, gx = 46, gy = 37, X = v === 'brown' ? '#fff' : CYAN;      // guide colour that shows on each artwork
  const g = `<g fill="none" stroke="${X}" stroke-width=".14" stroke-dasharray=".9 .7"><path d="M${FIN} 0V${L}M${X0} 0V${L}M${X1} 0V${L}M${FW - FIN} 0V${L}"/><path d="M0 ${SEAL}H${FW}M0 ${L - SEAL}H${FW}" stroke="${CYAN}"/></g>` +
    `<rect x="${X1 + 0.6}" y="${L - SEAL - 36}" width="4.2" height="32" fill="none" stroke="${X}" stroke-width=".14" stroke-dasharray=".5 .5"/>`;
  const px = x => gx + x * s, py = y => gy + y * s, T = 136, R = 281 - FW * .45;
  const zone = (a, b, label) => tx(px((a + b) / 2), gy - 2.2, label, { size: 2, fill: CYAN, anchor: 'middle', w: 600 });
  return sheet(head(`FILM ARTWORK · ${KIND[v].en}`, 'Printed face up, as the customer sees it. Dashed lines are guides only and do not print.', n) +
    place(gx, gy, s, web(v) + g) + `<rect x="${gx}" y="${gy}" width="${FW * s}" height="${L * s}" fill="none" stroke="rgba(101,61,38,.5)" stroke-width=".15"/>` +
    zone(0, FIN, 'FIN') + zone(FIN, X0, '½ BACK') + zone(X0, X1, 'FRONT') + zone(X1, FW - FIN, '½ BACK') + zone(FW - FIN, FW, 'FIN') +
    tx(gx + FW * s / 2, gy - 6.6, 'SHOWN AT 135%', { size: 2, fill: GREY, anchor: 'middle', w: 600, ls: .4 }) +
    dimH(px(0), px(FIN), py(L) + 4, `${FIN}`, false) + dimH(px(FIN), px(X0), py(L) + 4, `${W / 2}`, false) + dimH(px(X0), px(X1), py(L) + 4, `${W}`, false) + dimH(px(X1), px(FW - FIN), py(L) + 4, `${W / 2}`, false) + dimH(px(FW - FIN), px(FW), py(L) + 4, `${FIN}`, false) +
    dimH(px(0), px(FW), py(L) + 11, `film width ${FW} mm`, false) +
    dimV(gx - 5, py(0), py(SEAL), `${SEAL}`) + dimV(gx - 5, py(SEAL), py(L - SEAL), `${L - 2 * SEAL}`, true, .75) + dimV(gx - 5, py(L - SEAL), py(L), `${SEAL}`) + dimV(gx - 12, py(0), py(L), `repeat ${L} mm`, true, .25) +
    `<path d="M${px(1.5)} ${py(L / 2)}H${gx - 17}" stroke="${CYAN}" stroke-width=".14" fill="none"/>` + tx(gx - 18, py(L / 2) - .3, 'eye mark', { size: 2, fill: CYAN, w: 600, anchor: 'end' }) + tx(gx - 18, py(L / 2) + 2.9, '3 × 8 mm', { size: 2, fill: CYAN, w: 600, anchor: 'end' }) +
    // 100% and a short run of the reel
    tx(T + FW / 2, gy - 2.2, 'ONE REPEAT AT 100%', { size: 2, fill: GREY, anchor: 'middle', w: 600, ls: .4 }) + place(T, gy, 1, web(v)) + `<rect x="${T}" y="${gy}" width="${FW}" height="${L}" fill="none" stroke="rgba(101,61,38,.5)" stroke-width=".15"/>` +
    tx(R + FW * .225, gy - 2.2, 'ON THE REEL', { size: 2, fill: GREY, anchor: 'middle', w: 600, ls: .4 }) +
    [0, 1, 2].map(i => place(R, gy + i * L * .45, .45, web(v))).join('') + `<rect x="${R}" y="${gy}" width="${FW * .45}" height="${L * 1.35}" fill="none" stroke="rgba(101,61,38,.5)" stroke-width=".15"/>` +
    lines(T, gy + L + 11, ['The front panel is centred on the film. The two half backs meet', 'at the fin seal, so the back text sits beside each fold, clear of the fin.',
      v === 'brown' ? 'Brown is a full flood, edge to edge. White areas are unprinted paper.' : 'The brown bands run across the whole film and through the cut.',
      'The dashed box on the back is the clear zone for the batch and date', 'code. Coding in the end seal works too.'], { size: 2.25, fill: '#4a3a31', lh: 4.4 }) +
    tx(16, 205, `REFILL · sugar stick · ${KIND[v].en.toLowerCase()} · ${W} × ${L} mm · ${GRAMS} g`, { size: 2.2, fill: GREY, w: 600, ls: .4 }) + tx(281, 205, `Print file: refill-sugar-stick-${v}-artwork.pdf`, { size: 2.2, fill: GREY, anchor: 'end' }));
}

/* ---------- mockups ---------- */
const SCENE = b64(path.join(ROOT, 'src/scene.jpg'), 'image/jpeg');
const lay = (v, side, x, y, deg, pxmm, lit) => `<div class="s" style="left:${x}px;top:${y}px;width:${W * pxmm}px;height:${L * pxmm}px;transform:translate(-50%,-50%) rotate(${deg}deg)">${stick(v, side, { lit })}</div>`;
function mockTable() {
  const k = 1.5, pm = 7.4;
  return `<div class="bg" style="background:url(${SCENE}) -70px -50px/${1792 * k}px ${2240 * k}px"></div>` +
    lay('white', 'back', 1560, 1010, -62, pm, 'l') + lay('brown', 'front', 1660, 1520, 22, pm, 'l') + lay('white', 'front', 1120, 1700, 8, pm, 'l') + lay('brown', 'back', 600, 2080, 78, pm, 'r') +
    `<div class="vig"></div>`;
}
function mockStudio() {
  const pm = 17.5, y = 1300, xs = [372, 800, 1360, 1788];
  return `<div class="bg" style="background:radial-gradient(120% 90% at 30% 20%,#f6efe3 0%,#eadfcd 60%,#dccdb6 100%)"></div>` +
    lay('white', 'front', xs[0], y, 0, pm, 'l') + lay('white', 'back', xs[1], y, 0, pm, 'l') + lay('brown', 'front', xs[2], y, 0, pm, 'l') + lay('brown', 'back', xs[3], y, 0, pm, 'l') +
    ['Front', 'Back', 'Front', 'Back'].map((s, i) => `<p class="cap" style="left:${xs[i]}px">${s}</p>`).join('') + `<p class="cap cap--k" style="left:${(xs[0] + xs[1]) / 2}px">White sugar</p><p class="cap cap--k" style="left:${(xs[2] + xs[3]) / 2}px">Brown sugar</p>` +
    `<p class="ttl">REFILL · sugar stick · ${W} × ${L} mm · ${GRAMS} g</p>`;
}
const mockHtml = inner => `<!doctype html><html><head><meta charset="utf-8"><style>${FONTS}
*{margin:0;padding:0;box-sizing:border-box}html,body{width:2160px;height:2700px;overflow:hidden}body{position:relative}
.bg,.vig{position:absolute;inset:0}.vig{background:radial-gradient(90% 80% at 50% 45%,transparent 55%,rgba(60,35,15,.2) 100%);pointer-events:none}
.s{position:absolute;filter:drop-shadow(2px 3px 2px rgba(58,34,16,.42)) drop-shadow(14px 16px 14px rgba(58,34,16,.3)) drop-shadow(34px 38px 40px rgba(58,34,16,.16))}
.stick{display:block;width:100%;height:100%}
.cap--k{top:2430px !important;font-weight:700 !important;color:#653d26 !important}.cap{position:absolute;top:2340px;transform:translateX(-50%);font:600 30px/1 M;letter-spacing:.22em;text-transform:uppercase;color:#8a6a4f;white-space:nowrap}
.ttl{position:absolute;left:0;right:0;top:150px;text-align:center;font:700 34px/1 M;letter-spacing:.3em;text-transform:uppercase;color:${BROWN}}
</style></head><body>${inner}</body></html>`;

/* ---------- build ---------- */
const page = (w, h, body) => `<!doctype html><html><head><meta charset="utf-8"><style>${FONTS}@page{size:${w}mm ${h}mm;margin:0}*{margin:0;padding:0}svg,img{display:block;width:${w}mm;height:${h}mm;page-break-after:always}</style></head><body>${body}</body></html>`;
(async () => {
  const b = await chromium.launch();
  // PDFs: render with live fonts, turn every page into outlines (pdftocairo -svg), and print those
  async function pdf(name, w, h, svgs) {
    const p = await b.newPage(), tmp = path.join(WORK, name + '-live.pdf');
    await p.setContent(page(w, h, svgs.join('')), { waitUntil: 'load' }); await p.evaluate(() => document.fonts.ready);
    await p.pdf({ path: tmp, width: w + 'mm', height: h + 'mm', printBackground: true, preferCSSPageSize: true });
    const out = svgs.map((_, i) => { const f = path.join(WORK, `${name}-${i + 1}.svg`); execFileSync('pdftocairo', ['-svg', '-f', String(i + 1), '-l', String(i + 1), tmp, f]); return f; });
    await p.setContent(page(w, h, out.map(f => `<img src="${b64(f, 'image/svg+xml')}">`).join('')), { waitUntil: 'load' });
    await p.pdf({ path: path.join(OUT, name + '.pdf'), width: w + 'mm', height: h + 'mm', printBackground: true, preferCSSPageSize: true });
    await p.close(); return out;
  }
  await pdf('REFILL-sugar-stick-production', 297, 210, [sheetOverview(), sheetFilm('white', 2), sheetFilm('brown', 3)]);
  for (const v of ['white', 'brown']) {
    const [svg] = await pdf(`refill-sugar-stick-${v}-artwork`, FW, L, [webSvg(v)]);
    fs.copyFileSync(svg, path.join(OUT, `refill-sugar-stick-${v}-artwork.svg`));
  }
  for (const [name, inner] of [['table', mockTable()], ['studio', mockStudio()]]) {
    const p = await b.newPage({ viewport: { width: 2160, height: 2700 } });
    await p.setContent(mockHtml(inner), { waitUntil: 'load' }); await p.evaluate(() => document.fonts.ready);
    await p.screenshot({ path: path.join(OUT, `REFILL-sugar-stick-mockup-${name}.jpg`), type: 'jpeg', quality: 93 });
    await p.close();
  }
  await b.close();
  console.log(`stick ${W} × ${L} mm, film ${FW} × ${L} mm, ${GRAMS} g → ${path.relative(REPO, OUT)}`);
})();
