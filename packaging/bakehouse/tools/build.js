// REFILL · bakehouse packaging: croissant box (two sizes, two colourways), butter paper and seal sticker.
// Option A: the cup is a window cut out of the lid; paper of cups. Option B: a closed lid drawn in layers; paper of scallops.
//   node packaging/bakehouse/tools/build.js            everything
//   node packaging/bakehouse/tools/build.js sheets     only the PDFs
//   node packaging/bakehouse/tools/build.js mock [name …]   only the mockups (or just the named ones)
// → out/REFILL-bakehouse-packaging-production.pdf   4 sheets for the printer (A3, outlines only, no fonts)
//   out/print/…                                      every piece at 1:1, ready to print (outlines only)
//   out/REFILL-bakehouse-option-b-production.pdf     2 sheets for option B
//   out/REFILL-bakehouse-mockup-….jpg                mockups (b-… are option B)
// Sizes and copy live in art.js. Change them there and run this again.
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path'), { execFileSync } = require('child_process');
const A = require('./art'), M = require('./mock');
const { BROWN, GREY, CYAN, MAGENTA, r2, SIZES } = A;
const ROOT = path.resolve(__dirname, '..'), OUT = path.join(ROOT, 'out'), PRINT = path.join(OUT, 'print'), WORK = path.join(OUT, 'work');
fs.mkdirSync(WORK, { recursive: true }); fs.mkdirSync(PRINT, { recursive: true });
const b64 = M.b64, F = n => b64(path.join(A.REPO, 'website/public/assets/fonts', n), 'font/woff2');
const FONTS = `@font-face{font-family:M;src:url(${F('montserrat-latin.woff2')}) format('woff2');font-weight:200 700}
@font-face{font-family:A;src:url(${F('alexandria-arabic.woff2')}) format('woff2');font-weight:300 600}`;
const INK = '#4a3a31', PW = 420, PH = 297; let SHEETS = 4;

/* ---------- sheets for the printer (A3 landscape, one SVG each, in mm) ---------- */
const tx = (x, y, s, o = {}) => o.rot ? `<g transform="rotate(${o.rot} ${x} ${y})">${A.tx(x, y, s, o)}</g>` : A.tx(x, y, s, o);
const lines = (x, y, arr, o = {}) => arr.map((s, i) => tx(x, y + i * (o.lh || 4.6), s, o)).join('');
const dimH = (x1, x2, y, label, below) => `<path d="M${r2(x1)} ${y}H${r2(x2)}M${r2(x1)} ${y - 1.4}v2.8M${r2(x2)} ${y - 1.4}v2.8" stroke="${INK}" stroke-width=".18" fill="none"/>` + tx((x1 + x2) / 2, y + (below ? 3.4 : -1.3), label, { size: 2.3, fill: INK, anchor: 'middle', w: 600 });
const dimV = (x, y1, y2, label) => `<path d="M${x} ${r2(y1)}V${r2(y2)}M${x - 1.4} ${r2(y1)}h2.8M${x - 1.4} ${r2(y2)}h2.8" stroke="${INK}" stroke-width=".18" fill="none"/>` + tx(x - 1.4, (y1 + y2) / 2, label, { size: 2.3, fill: INK, anchor: 'middle', w: 600, rot: -90 });
const head = (title, sub, n) => `<rect width="${PW}" height="${PH}" fill="#fff"/>` + A.mark(21, 12.6, 9.6, BROWN) +
  tx(31, 18, title, { size: 5, w: 700, ls: .04 }) + tx(31, 23.4, sub, { size: 2.6, fill: GREY }) +
  tx(PW - 16, 18, `SHEET ${n} / ${SHEETS}`, { size: 2.3, fill: GREY, anchor: 'end', w: 600, ls: .2 }) + tx(PW - 16, 23.4, 'therefillcafe.com', { size: 2.3, fill: GREY, anchor: 'end' }) +
  `<path d="M16 28.5H${PW - 16}" stroke="${BROWN}" stroke-width=".3"/>`;
const foot = (l, r) => tx(16, PH - 9, l, { size: 2.2, fill: GREY, w: 600, ls: .16 }) + tx(PW - 16, PH - 9, r, { size: 2.2, fill: GREY, anchor: 'end' });
const sheet = inner => `<svg xmlns="http://www.w3.org/2000/svg" width="${PW}mm" height="${PH}mm" viewBox="0 0 ${PW} ${PH}">${inner}</svg>`;
const cap = (x, y, s) => tx(x, y, s, { size: 2.1, fill: GREY, w: 600, ls: .18, anchor: 'middle' });
const rows = (x, y, list, gap = 30, lh = 5.6) => { let o = '', yy = y; for (const [a, ...b] of list) { o += tx(x, yy, a, { size: 2.4, w: 700 }); b.forEach((s, i) => { o += tx(x + gap, yy + i * 4.2, s, { size: 2.4, fill: INK }); }); yy += lh + (b.length - 1) * 4.2; } return o; };
// the flat sheet of one box, placed at x, y and scaled
const flat = (S, x, y, s, art, die = true) => `<svg x="${x}" y="${y}" width="${r2((S.FW + 4) * s)}" height="${r2((S.FH + 4) * s)}" viewBox="-2 -2 ${S.FW + 4} ${S.FH + 4}">${art}${die ? A.dieLines(S, .8 / s) : ''}</svg>`;

function sheetIdea() {
  const S = SIZES.small, L = SIZES.large, s = .36, y = 58, x1 = 22, x2 = 156, X = 296, hb = A.holeBox(S);
  return sheet(head('CROISSANT BOX', 'Takeaway box for the bakehouse. One piece of board, one colour of ink, one cut-out.', 1) +
    cap(x1 + S.FW * s / 2, y - 9, 'PLASTER') + tx(x1 + S.FW * s / 2, y - 4.6, 'brown ink on the bare board', { size: 2.3, fill: GREY, anchor: 'middle' }) +
    cap(x2 + S.FW * s / 2, y - 9, 'BROWN') + tx(x2 + S.FW * s / 2, y - 4.6, 'brown flood, artwork left as bare board', { size: 2.3, fill: GREY, anchor: 'middle' }) +
    flat(S, x1, y, s, A.boxOutside(S, 'plaster')) + flat(S, x2, y, s, A.boxOutside(S, 'brown')) +
    tx(x1, 240, 'THE IDEA', { size: 2.6, w: 700, ls: .2 }) +
    lines(x1, 247.5, ['The window in the lid is the REFILL cup. Its rim is printed; its body is cut out of the board.', 'A full box fills the cup with croissant. The scale beside it reads FULL, HALF, REFILL.',
      'Lift the lid of an empty box and the base says: EMPTY? Time for a refill, with a code to order the next one.'], { size: 3, fill: INK, lh: 5.6 }) +
    tx(X, 46, 'SPECIFICATION', { size: 2.6, w: 700, ls: .2 }) +
    rows(X, 54, [['Style', 'One-piece tray with a hinged tuck-in lid,', 'four glued corners. Ships and stores flat.'],
      ['Small', `${S.W} × ${S.D} × ${S.H} mm inside (W × D × H)`, `${S.holds}. Flat sheet ${S.FW} × ${S.FH} mm.`],
      ['Large', `${L.W} × ${L.D} × ${L.H} mm inside`, `${L.holds}. Flat sheet ${L.FW} × ${L.FH} mm.`],
      ['Board', 'Food-grade folding boxboard, virgin fibre,', '300 to 350 gsm, uncoated, warm white.'],
      ['Print outside', '1 colour: REFILL brown, Pantone 469 C', '(HEX #653D26). No lamination, no gloss.'],
      ['Print inside', '1 colour, same brown. Optional, but it', 'carries the last line of the joke.'],
      ['Window', `Die-cut cup, ${r2(hb.w).toFixed(1)} × ${r2(hb.h).toFixed(1)} mm on the small box.`, 'Open, or closed with a clear food-safe film', 'patch glued on the inside.'],
      ['Inks', 'Low-migration, food-safe. No ink or', 'varnish on the four glue tabs.']], 27) +
    `<path d="M${X} 166H${PW - 16}" stroke="rgba(101,61,38,.3)" stroke-width=".2"/>` + tx(X, 174, 'BEFORE YOU PRINT', { size: 2.6, w: 700, ls: .2 }) +
    lines(X, 181.5, ['1. Sizes are our starting point. Put your own croissant in a', '    white sample first; send us new sizes and we re-issue the files.',
      '2. The die shows panel sizes and where the artwork and window', '    sit. Your box maker should adapt locks, tabs and allowances',
      '    to their board and machine, and keep the panels as drawn.',
      '3. Inside artwork is drawn as you see the sheet from the inside.',
      '4. All type is outlines; no fonts needed. Smallest type is 5.1 pt.', '    Check it holds where it is reversed out of the brown.',
      '5. Please have the Arabic lines proofread, and send a printed', '    proof for approval before the full run.'], { size: 2.4, fill: INK, lh: 4.7 }) +
    foot('REFILL · SPECIALTY COFFEE · EL SHOROUK, NEW CAIRO', 'Sheets 2 and 3: dies and artwork · Sheet 4: butter paper and seal'));
}
function sheetDie(S, n) {
  const s = 180 / S.FH, gy = 56, x1 = 34, x2 = x1 + S.FW * s + 26, ks = 86 / S.FH, x3 = PW - 18 - S.FW * ks, hb = A.holeBox(S), m = A.lidMark(S);
  const px = v => x1 + v * s, py = v => gy + v * s, yL = 2 * S.H + S.D;
  const nm = (x, y, t, size = 1.9) => tx(x3 + x * ks, gy + y * ks + .7, t, { size, fill: INK, w: 600, anchor: 'middle', ls: .08 });
  const key = flat(S, x3 - 2 * ks, gy - 2 * ks, ks, `<rect x="-2" y="-2" width="${S.FW + 4}" height="${S.FH + 4}" fill="#fff"/>`) +
    nm(S.FW / 2, S.H / 2, 'FRONT WALL') + nm(S.FW / 2, S.H + S.D / 2, 'BASE') + nm(S.FW / 2, S.H * 1.5 + S.D, 'BACK WALL') + nm(S.FW / 2, yL + S.D * .2, 'LID') + nm(S.FW / 2, yL + S.D * .62, 'WINDOW', 1.6) +
    nm(S.FW / 2, yL + S.D + S.T / 2, 'TUCK FLAP', 1.6) + nm(S.H / 2, S.H + S.D / 2, 'SIDE', 1.6) + nm(S.FW - S.H / 2, S.H + S.D / 2, 'SIDE', 1.6) +
    [[S.H / 2 + 3, S.H / 2], [S.FW - S.H / 2 - 3, S.H / 2], [S.H / 2 + 3, S.H * 1.5 + S.D], [S.FW - S.H / 2 - 3, S.H * 1.5 + S.D]].map(p => nm(p[0], p[1], 'GLUE', 1.4)).join('') +
    nm(S.H - S.F / 2, yL + S.D / 2, 'DUST', 1.4) + nm(S.FW - S.H + S.F / 2, yL + S.D / 2, 'DUST', 1.4);
  const X = x3 - 2, Y = gy + S.FH * ks + 14;
  return sheet(head(`CROISSANT BOX · ${S.name.toUpperCase()} · ${S.W} × ${S.D} × ${S.H} mm`, `Holds ${S.holds}. Flat sheet ${S.FW} × ${S.FH} mm, shown at ${Math.round(s * 100)}%. Magenta: cut. Cyan dashes: crease. The lines do not print.`, n) +
    cap(px(S.FW / 2), gy - 16.5, 'OUTSIDE · PRINT FACE UP') + cap(x2 + S.FW * s / 2, gy - 16.5, 'INSIDE · THE SHEET TURNED OVER') + cap(x3 + S.FW * ks / 2, gy - 16.5, 'PANELS') +
    flat(S, x1 - 2 * s, gy - 2 * s, s, A.boxOutside(S, 'plaster')) + flat(S, x2 - 2 * s, gy - 2 * s, s, A.boxInside(S)) + key +
    dimH(px(0), px(S.H), gy - 4, `${S.H}`) + dimH(px(S.H), px(S.H + S.W), gy - 4, `${S.W}`) + dimH(px(S.H + S.W), px(S.FW), gy - 4, `${S.H}`) + dimH(px(0), px(S.FW), gy - 10, `${S.FW} mm`) +
    dimV(x1 - 5, py(0), py(S.H), `${S.H}`) + dimV(x1 - 5, py(S.H), py(S.H + S.D), `${S.D}`) + dimV(x1 - 5, py(S.H + S.D), py(yL), `${S.H}`) + dimV(x1 - 5, py(yL), py(yL + S.D), `${S.D}`) + dimV(x1 - 5, py(yL + S.D), py(S.FH), `${S.T}`) +
    dimV(x1 - 12, py(0), py(S.FH), `${S.FH} mm`) +
    tx(X, Y, 'WINDOW', { size: 2.4, w: 700, ls: .2 }) +
    lines(X, Y + 6, [`The cup: ${r2(hb.w).toFixed(1)} mm wide, ${r2(hb.h).toFixed(1)} mm tall,`, `centred on the lid, top edge ${r2(hb.y).toFixed(1)} mm from the`, 'hinge crease. The printed rim sits above it.'], { size: 2.3, fill: INK, lh: 4.3 }) +
    tx(X, Y + 25, 'GLUE AND BLEED', { size: 2.4, w: 700, ls: .2 }) +
    lines(X, Y + 31, ['Glue the four corner tabs to the inside of the', 'side walls. Brown version: 3 mm bleed past', 'every cut. Keep type 5 mm from cuts and', 'creases.'], { size: 2.3, fill: INK, lh: 4.3 }) +
    tx(X, Y + 54, 'PRINT FILES (1:1)', { size: 2.4, w: 700, ls: .2 }) +
    lines(X, Y + 60, [`refill-box-${S.key}-outside-plaster.pdf`, `refill-box-${S.key}-outside-brown.pdf`, `refill-box-${S.key}-inside.pdf`, `refill-box-${S.key}-die.pdf / .svg`], { size: 2.3, fill: INK, lh: 4.3 }) +
    foot(`REFILL · croissant box · ${S.name.toLowerCase()} · ${S.W} × ${S.D} × ${S.H} mm`, 'Artwork and die share one page size and one origin, so they register'));
}
function sheetPaper() {
  const C = A.CELL, tw = C.w * C.cols, th = C.h * C.rows, s1 = .56, x1 = 30, y = 58, s2 = .44, x2 = 136, s3 = .3, x3 = 290, X = 290;
  const fr = (x, yy, w, h) => `<rect x="${x}" y="${yy}" width="${r2(w)}" height="${r2(h)}" fill="none" stroke="rgba(101,61,38,.5)" stroke-width=".15"/>`;
  const put = (x, yy, w, h, s, inner) => `<svg x="${x}" y="${yy}" width="${r2(w * s)}" height="${r2(h * s)}" viewBox="0 0 ${w} ${h}">${inner}</svg>` + fr(x, yy, w * s, h * s);
  return sheet(head('BUTTER PAPER AND SEAL', 'The greaseproof sheet that lines the box and wraps the bakes, and the sticker that closes it. One colour.', 4) +
    cap(x1 + tw * s1 / 2, y - 12, 'ONE REPEAT · SEAMLESS') + put(x1, y, tw, th, s1, A.butterPaper(tw, th)) + dimH(x1, x1 + tw * s1, y - 4, `${tw} mm`) + dimV(x1 - 5, y, y + th * s1, `${th} mm`) +
    cap(x2 + 150 * s2, y - 12, 'CUT SHEET 300 × 300 mm · WHITE GREASEPROOF') + put(x2, y, 300, 300, s2, A.butterPaper(300, 300)) + dimH(x2, x2 + 300 * s2, y - 4, '300 mm') +
    cap(x3 + 150 * s3, y - 12, 'ON NATURAL KRAFT') + put(x3, y, 300, 300, s3, A.butterPaper(300, 300, BROWN, '#c8a47a')) +
    cap(x3 + 22.5, y + 108, 'SEAL · 45 mm · 100%') + `<svg x="${x3}" y="${y + 113}" width="45" height="45" viewBox="0 0 45 45">${A.sticker(45)}</svg>` +
    `<svg x="${x3 + 58}" y="${y + 113}" width="45" height="45" viewBox="0 0 45 45"><circle cx="22.5" cy="22.5" r="22.3" fill="#fff" stroke="${BROWN}" stroke-width=".3"/>${A.mark(22.5, 14.1, 15.4, BROWN)}</svg>` + cap(x3 + 80.5, y + 108, 'OPTION · BROWN ON WHITE') +
    tx(x1, 222, 'THE PATTERN', { size: 2.6, w: 700, ls: .2 }) +
    lines(x1, 229, ['A field of REFILL cups. Each one is filled a little more', 'than the one before it, so the sheet runs in bands', 'from empty to full, like the phases of the moon.',
      'Four cells carry words instead of a cup.'], { size: 2.6, fill: INK, lh: 4.9 }) +
    tx(x2, 222, 'SPECIFICATION', { size: 2.6, w: 700, ls: .2 }) +
    rows(x2, 229, [['Paper', 'Greaseproof (butter) paper, food-grade, 35 to 40 gsm.', 'White, or unbleached natural kraft.'],
      ['Print', '1 colour, REFILL brown, Pantone 469 C. Food-contact safe ink.'],
      ['Repeat', `${tw} × ${th} mm, seamless in both directions. Bricks of ${C.w} × ${C.h} mm.`],
      ['Sheets', '300 × 300 mm lines the small box and wraps one croissant.', '400 × 300 mm lines the large box. Any size cuts from the repeat.'],
      ['Seal', '45 mm round, matte paper label on a roll, brown flood with', '2 mm bleed. Closes the box or holds a wrap shut.']], 22) +
    foot('REFILL · butter paper and seal sticker', 'Print files: refill-butter-paper-repeat-150x260.pdf / .svg · refill-butter-paper-sheet-300x300.pdf · refill-seal-sticker-45mm.pdf'));
}

/* option B: closed lid, and the paper of scallops */
function sheetIdeaB() {
  const S = SIZES.small, L = SIZES.large, s = .36, y = 58, x1 = 22, x2 = 156, X = 296, k = L.W / S.W;
  return sheet(head('CROISSANT BOX · OPTION B · CLOSED LID', 'The same box with no window. One piece of board, one colour of ink, nothing cut out of the lid.', 1) +
    cap(x1 + S.FW * s / 2, y - 9, 'PLASTER') + tx(x1 + S.FW * s / 2, y - 4.6, 'brown ink on the bare board', { size: 2.3, fill: GREY, anchor: 'middle' }) +
    cap(x2 + S.FW * s / 2, y - 9, 'BROWN') + tx(x2 + S.FW * s / 2, y - 4.6, 'brown flood, artwork left as bare board', { size: 2.3, fill: GREY, anchor: 'middle' }) +
    flat(S, x1, y, s, A.boxOutside(S, 'plaster', '#fff', true), false) + flat(S, x2, y, s, A.boxOutside(S, 'brown', '#fff', true), false) +
    `<svg x="${x1}" y="${y}" width="${r2((S.FW + 4) * s)}" height="${r2((S.FH + 4) * s)}" viewBox="-2 -2 ${S.FW + 4} ${S.FH + 4}">${A.dieLines(S, .8 / s, true)}</svg>` +
    `<svg x="${x2}" y="${y}" width="${r2((S.FW + 4) * s)}" height="${r2((S.FH + 4) * s)}" viewBox="-2 -2 ${S.FW + 4} ${S.FH + 4}">${A.dieLines(S, .8 / s, true)}</svg>` +
    tx(x1, 240, 'THE IDEA', { size: 2.6, w: 700, ls: .2 }) +
    lines(x1, 247.5, ['The lid is closed. The REFILL cup sits in the middle of it, and its outline repeats outwards,', 'layer after layer, like the layers of a croissant, until it runs off the edges.',
      'Walls, underside and inside print are the same as option A: lift the lid and it still says EMPTY? Time for a refill.'], { size: 3, fill: INK, lh: 5.6 }) +
    tx(X, 46, 'SPECIFICATION', { size: 2.6, w: 700, ls: .2 }) +
    rows(X, 54, [['Box', 'Same one-piece tray and sizes as option A:', `${S.W} × ${S.D} × ${S.H} mm and ${L.W} × ${L.D} × ${L.H} mm.`],
      ['Lid', 'Printed only. No window, no film patch.', 'One less step for the box maker.'],
      ['Lines', 'Small box: 0.26 to 0.62 mm thick, 5.2 mm', `apart. Large box: the same, ${k.toFixed(2)} times larger.`],
      ['Print outside', '1 colour: REFILL brown, Pantone 469 C', '(HEX #653D26). No lamination, no gloss.'],
      ['Print inside', 'The inside file of option A, unchanged.'],
      ['Board, inks', 'As option A.']], 27) +
    `<path d="M${X} 140H${PW - 16}" stroke="rgba(101,61,38,.3)" stroke-width=".2"/>` + tx(X, 148, 'BEFORE YOU PRINT', { size: 2.6, w: 700, ls: .2 }) +
    lines(X, 155.5, ['1. The thinnest lines are 0.26 mm. On the brown version', '    they are reversed out of the flood: ask the printer to', '    confirm they hold, or we thicken them.',
      '2. The lines stop at the creases around the lid. Allow', '    for a little movement there when you check the proof.',
      '3. Sizes, die and Arabic proofreading: as option A.'], { size: 2.4, fill: INK, lh: 4.7 }) +
    tx(X, 196, 'PRINT FILES (1:1)', { size: 2.6, w: 700, ls: .2 }) +
    lines(X, 203.5, ['refill-box-small-closed-outside-plaster.pdf', 'refill-box-small-closed-outside-brown.pdf', 'refill-box-small-closed-die.pdf / .svg',
      'refill-box-large-closed-outside-plaster.pdf', 'refill-box-large-closed-outside-brown.pdf', 'refill-box-large-closed-die.pdf / .svg', 'Inside: refill-box-small-inside.pdf, refill-box-large-inside.pdf'], { size: 2.4, fill: INK, lh: 4.7 }) +
    foot('REFILL · croissant box · option B · closed lid', 'Sheet 2: butter paper, option B'));
}
function sheetPaperB() {
  const C = A.SCALE, tw = C.r * 2 * C.cols, th = C.r * C.rows, s1 = .9, x1 = 30, y = 58, s2 = .44, x2 = 190, s3 = .3, x3 = 336;
  const fr = (x, yy, w, h) => `<rect x="${x}" y="${yy}" width="${r2(w)}" height="${r2(h)}" fill="none" stroke="rgba(101,61,38,.5)" stroke-width=".15"/>`;
  const put = (x, yy, w, h, s, inner) => `<svg x="${x}" y="${yy}" width="${r2(w * s)}" height="${r2(h * s)}" viewBox="0 0 ${w} ${h}">${inner}</svg>` + fr(x, yy, w * s, h * s);
  return sheet(head('BUTTER PAPER · OPTION B · LAYERS', 'A second pattern for the greaseproof sheet that lines the box and wraps the bakes. One colour.', 2) +
    cap(x1 + tw * s1 / 2, y - 12, 'ONE REPEAT · SEAMLESS · 90%') + put(x1, y, tw, th, s1, A.butterPaperB(tw, th)) + dimH(x1, x1 + tw * s1, y - 4, `${tw} mm`) + dimV(x1 - 5, y, y + th * s1, `${th} mm`) +
    cap(x2 + 150 * s2, y - 12, 'CUT SHEET 300 × 300 mm · WHITE GREASEPROOF') + put(x2, y, 300, 300, s2, A.butterPaperB(300, 300)) + dimH(x2, x2 + 300 * s2, y - 4, '300 mm') +
    cap(x3 + 110 * s3, y - 12, 'ON NATURAL KRAFT') + put(x3, y, 220, 440, s3, A.butterPaperB(220, 440, BROWN, '#c8a47a')) +
    tx(x1, 218, 'THE PATTERN', { size: 2.6, w: 700, ls: .2 }) +
    lines(x1, 225, ['Scallops that overlap like roof tiles. Each one is the', 'round bottom of the REFILL cup, drawn in three layers.', 'One in ten is solid and carries the mark.'], { size: 2.6, fill: INK, lh: 4.9 }) +
    tx(x2, 218, 'SPECIFICATION', { size: 2.6, w: 700, ls: .2 }) +
    rows(x2, 225, [['Paper', 'Greaseproof (butter) paper, food-grade, 35 to 40 gsm.', 'White, or unbleached natural kraft.'],
      ['Print', '1 colour, REFILL brown, Pantone 469 C. Food-contact safe ink.'],
      ['Repeat', `${tw} × ${th} mm, seamless in both directions. Scallops of ${C.r} mm radius.`],
      ['Lines', '0.5 mm on the outer edge of each scallop, 0.36 mm inside.'],
      ['Sheets', '300 × 300 mm lines the small box and wraps one croissant.', '400 × 300 mm lines the large box. Any size cuts from the repeat.']], 22) +
    foot('REFILL · butter paper · option B · layers', `Print files: refill-butter-paper-layers-repeat-${tw}x${th}.pdf / .svg · refill-butter-paper-layers-sheet-300x300.pdf`));
}

/* ---------- mockups (2160 × 2700) ---------- */
const SCENE = b64(path.join(A.REPO, 'packaging/sugar-stick/src/scene.jpg'), 'image/jpeg');
const S = SIZES.small, L = SIZES.large;
const table = (k = 1.25, x = -40, y = -50) => `<div class="bg" style="background:url(${SCENE}) ${x}px ${y}px/${1792 * k}px ${2240 * k}px"></div>`;
const VIG = `<div class="vig"></div>`;
// the same stone with nothing on it: the clear lower part of the photo, and its mirror image below
const stone = (k = 1.25) => [0, 1].map(i => `<div style="position:absolute;left:0;top:${i ? 1090 * k * 2 - 2 : 0}px;width:${1792 * k}px;height:${1090 * k}px;background:url(${SCENE}) 0 ${-1150 * k}px/${1792 * k}px ${2240 * k}px;${i ? 'transform-origin:0 0;transform:scaleY(-1)' : ''}"></div>`).join('');
// what is in the small box: one croissant under the window, and a pain au chocolat beside it when the lid is up
const one = U => M.bite('croissant', { U, cx: 112, cy: 73, w: 152, rot: -36, z: 26 });
const pair = U => M.bite('painchoc', { U, cx: 147, cy: 49, w: 86, rot: 24, z: 14 }) + M.bite('croissant', { U, cx: 80, cy: 80, w: 136, rot: -10, z: 24 });
const SCENES = {
  // the family, from the side
  hero(B = false) {
    const U = 6, rz = -27, cx = 1080, cy = 1350, k = 2, tw = 1792 * k, th = 1090 * k;
    M.light([-0.55, -0.22, 0.8], [0.52, 0.24]);
    // the stone, as one flat plane: the clear part of the photo laid out mirror to mirror so the seams do not show
    const tiles = `<div style="position:absolute;left:${cx - tw * 1.5}px;top:${cy + 1100 - 2 * th}px;width:${3 * tw}px;height:${3 * th}px;transform:translateZ(-14px)">` + [0, 1, 2].map(i => [0, 1, 2].map(j => `<div style="position:absolute;left:${i * tw}px;top:${j * th}px;width:${tw}px;height:${th}px;background:url(${SCENE}) 0 ${-1150 * k}px/${tw}px ${2240 * k}px;transform:scale(${i % 2 ? 1 : -1},${j % 2 ? -1 : 1})"></div>`).join('')).join('') + `</div>`;
    const loose = (n, x, y, w) => M.blob({ U, cx: x + 14, cy: y + 4, w: w * .85, h: w * .42, rot: -25, op: .5 }) + M.stand(n, { U, cx: x, cy: y, w, tilt: 50, face: -rz });
    const inside = (rot, items) => items.map(([n, x, y, w]) => M.stand(n, { U, cx: x, cy: y, w, tilt: 26, face: -rz - rot, base: 4 })).join('');
    const out = `<div class="bg" style="background:linear-gradient(#e6d8c4,#d9c8b0)"></div>` + M.cam(tiles +
      M.sheet({ U, x: 420, y: 1010, w: 300, h: 300, rot: 9, ox: 20, oy: 8, z: -7, layers: B }) +
      M.box(L, 'plaster', { U, x: 400, y: -470, rot: -17, liner: 'white', closed: B, layers: B, contents: B ? '' : inside(-17, [['painchoc', 200, 76, 96], ['croissant', 118, 96, 140]]) }) +
      M.box(S, 'brown', { U, x: 930, y: 1290, rot: -5, liner: 'white', closed: B, layers: B, contents: B ? '' : inside(-5, [['croissant', 100, 70, 134]]) }) +
      loose('croissant', 62, 318, 130) + M.seal({ U, cx: 62, cy: 406, rot: 20, z: .2 }) + M.crumbs({ U, cx: 110, cy: 372, spread: 26, n: 22, seed: 8, z: .2 }),
      5200, `translateY(200px) rotateX(57deg) rotateZ(${rz}deg)`) + `<div class="lay" style="background:linear-gradient(#e2d3bd 0%,rgba(226,211,189,.85) 10%,rgba(226,211,189,0) 30%)"></div>` + VIG;
    M.light([-0.5, -0.36, 0.79], [0.42, 0.25]);
    return out;
  },
  // shut, from above: the cup is full
  full() {
    const U = 6.5;
    return table() + M.sheet({ U, x: 780, y: 1140, w: 300, h: 300, rot: 8, ox: 20, oy: 8 }) +
      M.cam(M.box(S, 'brown', { U, x: 560, y: 1420, rot: -7, liner: 'white', contents: one(U) }), 800 * U) +
      `<div class="lay">${M.seal({ U, cx: 292, cy: 372, rot: -18 })}${M.crumbs({ U, cx: 60, cy: 330, spread: 26, n: 26, seed: 5 })}</div>` + VIG;
  },
  // open, from above: what you carry home
  open() {
    const U = 6.5;
    return table() + M.cam(M.box(S, 'plaster', { U, x: 640, y: 1500, rot: -7, lid: 118, liner: 'white', contents: pair(U) }), 800 * U) +
      `<div class="lay">${M.crumbs({ U, cx: 62, cy: 300, spread: 22, n: 18, seed: 9 })}</div>` + VIG;
  },
  // open and empty: the punchline
  empty() {
    const U = 6.5;
    return table() + M.cam(M.box(S, 'brown', { U, x: 640, y: 1500, rot: -7, lid: 118, contents: M.crumbs({ U, cx: 150, cy: 30, spread: 34, n: 34, seed: 3, z: .6 }) + M.crumbs({ U, cx: 40, cy: 112, spread: 20, n: 14, seed: 12, z: .6 }) }), 800 * U) +
      `<div class="lay">${M.crumbs({ U, cx: 70, cy: 250, spread: 20, n: 14, seed: 21 })}</div>` + VIG;
  },
  // option B: closed lid, paper of scallops
  'b-hero'() { return SCENES.hero(true); },
  'b-top'() {
    const U = 6.5;
    return table() + M.sheet({ U, x: 780, y: 1140, w: 300, h: 300, rot: 8, ox: 20, oy: 8, layers: true }) +
      M.cam(M.box(S, 'brown', { U, x: 560, y: 1420, rot: -7, closed: true }), 800 * U) +
      `<div class="lay">${M.seal({ U, cx: 292, cy: 372, rot: -18 })}${M.crumbs({ U, cx: 60, cy: 330, spread: 26, n: 26, seed: 5 })}</div>` + VIG;
  },
  'b-open'() {
    const U = 6.5;
    return table() + M.cam(M.box(S, 'plaster', { U, x: 640, y: 1500, rot: -7, lid: 118, liner: 'white', closed: true, layers: true, contents: pair(U) }), 800 * U) +
      `<div class="lay">${M.crumbs({ U, cx: 62, cy: 300, spread: 22, n: 18, seed: 9 })}</div>` + VIG;
  },
  'b-paper'() {
    const U = 6.5;
    return stone() + `<div class="lay">` + M.sheet({ U, x: 930, y: -420, w: 300, h: 300, rot: 15, kraft: true, ox: 60, oy: 26, layers: true }) + M.sheet({ U, x: 150, y: 700, w: 300, h: 300, rot: -6, layers: true }) +
      M.bite('croissant', { U, cx: 150, cy: 242, w: 162, rot: -12 }) + M.bite('painchoc', { U, cx: 250, cy: 62, w: 124, rot: 24 }) +
      M.crumbs({ U, cx: 226, cy: 286, spread: 34, n: 46, seed: 4 }) + M.seal({ U, cx: 62, cy: 356, rot: -14 }) + M.seal({ U, cx: 76, cy: 52, rot: 8 }) + `</div>` + VIG;
  },
  // the butter paper on its own
  paper() {
    const U = 6.5;
    return stone() + `<div class="lay">` + M.sheet({ U, x: 930, y: -420, w: 300, h: 300, rot: 15, kraft: true, ox: 60, oy: 26 }) + M.sheet({ U, x: 150, y: 700, w: 300, h: 300, rot: -6 }) +
      M.bite('croissant', { U, cx: 150, cy: 242, w: 162, rot: -12 }) + M.bite('painchoc', { U, cx: 250, cy: 62, w: 124, rot: 24 }) +
      M.crumbs({ U, cx: 226, cy: 286, spread: 34, n: 46, seed: 4 }) + M.seal({ U, cx: 62, cy: 356, rot: -14 }) + M.seal({ U, cx: 284, cy: 172, rot: 12 }) + M.seal({ U, cx: 76, cy: 52, rot: 8 }) + `</div>` + VIG;
  },
};
// the page is drawn larger than the picture and cropped: Chromium drops part of a 3D face that starts outside the viewport
const MARGIN = 700;
const mockHtml = inner => `<!doctype html><html><head><meta charset="utf-8"><style>${FONTS}
*{margin:0;padding:0;box-sizing:border-box}html{width:${2160 + 2 * MARGIN}px;height:${2700 + 2 * MARGIN}px;overflow:hidden;background:#e9dccb}body{position:absolute;left:${MARGIN}px;top:${MARGIN}px;width:2160px;height:2700px;background:#e9dccb}
.bg,.vig,.lay{position:absolute;inset:0}.vig{background:radial-gradient(90% 80% at 50% 45%,transparent 55%,rgba(60,35,15,.2) 100%);pointer-events:none}
${M.CSS}</style></head><body>${M.DEFS}${inner}</body></html>`;

/* ---------- build ---------- */
const page = (w, h, body) => `<!doctype html><html><head><meta charset="utf-8"><style>${FONTS}@page{size:${w}mm ${h}mm;margin:0}*{margin:0;padding:0}svg,img{display:block;width:${w}mm;height:${h}mm;page-break-after:always}</style></head><body>${body}</body></html>`;
const svgPage = (w, h, vb, inner) => `<svg xmlns="http://www.w3.org/2000/svg" width="${w}mm" height="${h}mm" viewBox="${vb}">${inner}</svg>`;
(async () => {
  const [what, ...names] = process.argv.slice(2), b = await chromium.launch();
  // PDFs: render with live fonts, turn every page into outlines (pdftocairo -svg), and print those
  async function pdf(dir, name, w, h, svgs) {
    const p = await b.newPage(), tmp = path.join(WORK, name + '-live.pdf');
    await p.setContent(page(w, h, svgs.join('')), { waitUntil: 'load' }); await p.evaluate(() => document.fonts.ready);
    await p.pdf({ path: tmp, width: w + 'mm', height: h + 'mm', printBackground: true, preferCSSPageSize: true });
    const out = svgs.map((_, i) => { const f = path.join(WORK, `${name}-${i + 1}.svg`); execFileSync('pdftocairo', ['-svg', '-f', String(i + 1), '-l', String(i + 1), tmp, f]); return f; });
    await p.setContent(page(w, h, out.map(f => `<img src="${b64(f, 'image/svg+xml')}">`).join('')), { waitUntil: 'load' });
    await p.pdf({ path: path.join(dir, name + '.pdf'), width: w + 'mm', height: h + 'mm', printBackground: true, preferCSSPageSize: true });
    await p.close(); return out;
  }
  if (!what || what === 'sheets') {
    await pdf(OUT, 'REFILL-bakehouse-packaging-production', PW, PH, [sheetIdea(), sheetDie(S, 2), sheetDie(L, 3), sheetPaper()]);
    SHEETS = 2; await pdf(OUT, 'REFILL-bakehouse-option-b-production', PW, PH, [sheetIdeaB(), sheetPaperB()]); SHEETS = 4;
    for (const B of [S, L]) {
      const w = B.FW + 12, h = B.FH + 12, vb = `-6 -6 ${w} ${h}`;
      await pdf(PRINT, `refill-box-${B.key}-outside-plaster`, w, h, [svgPage(w, h, vb, A.boxOutside(B, 'plaster'))]);
      await pdf(PRINT, `refill-box-${B.key}-outside-brown`, w, h, [svgPage(w, h, vb, A.boxOutside(B, 'brown'))]);
      await pdf(PRINT, `refill-box-${B.key}-inside`, w, h, [svgPage(w, h, vb, A.boxInside(B))]);
      const [die] = await pdf(PRINT, `refill-box-${B.key}-die`, w, h, [svgPage(w, h, vb, A.dieLines(B))]);
      fs.copyFileSync(die, path.join(PRINT, `refill-box-${B.key}-die.svg`));
      await pdf(PRINT, `refill-box-${B.key}-closed-outside-plaster`, w, h, [svgPage(w, h, vb, A.boxOutside(B, 'plaster', '#fff', true))]);
      await pdf(PRINT, `refill-box-${B.key}-closed-outside-brown`, w, h, [svgPage(w, h, vb, A.boxOutside(B, 'brown', '#fff', true))]);
      const [dieB] = await pdf(PRINT, `refill-box-${B.key}-closed-die`, w, h, [svgPage(w, h, vb, A.dieLines(B, 1, true))]);
      fs.copyFileSync(dieB, path.join(PRINT, `refill-box-${B.key}-closed-die.svg`));
    }
    const C = A.CELL, tw = C.w * C.cols, th = C.h * C.rows;
    const [tile] = await pdf(PRINT, `refill-butter-paper-repeat-${tw}x${th}`, tw, th, [svgPage(tw, th, `0 0 ${tw} ${th}`, A.butterPaper(tw, th))]);
    fs.copyFileSync(tile, path.join(PRINT, `refill-butter-paper-repeat-${tw}x${th}.svg`));
    await pdf(PRINT, 'refill-butter-paper-sheet-300x300', 300, 300, [svgPage(300, 300, '0 0 300 300', A.butterPaper(300, 300))]);
    await pdf(PRINT, 'refill-seal-sticker-45mm', 49, 49, [svgPage(49, 49, '-2 -2 49 49', A.sticker(45, 2))]);
    const Q = A.SCALE, qw = Q.r * 2 * Q.cols, qh = Q.r * Q.rows;
    const [tileB] = await pdf(PRINT, `refill-butter-paper-layers-repeat-${qw}x${qh}`, qw, qh, [svgPage(qw, qh, `0 0 ${qw} ${qh}`, A.butterPaperB(qw, qh))]);
    fs.copyFileSync(tileB, path.join(PRINT, `refill-butter-paper-layers-repeat-${qw}x${qh}.svg`));
    await pdf(PRINT, 'refill-butter-paper-layers-sheet-300x300', 300, 300, [svgPage(300, 300, '0 0 300 300', A.butterPaperB(300, 300))]);
    console.log('sheets and print files done');
  }
  if (!what || what === 'mock') {
    for (const name of Object.keys(SCENES).filter(n => !names.length || names.includes(n))) {
      const p = await b.newPage({ viewport: { width: 2160 + 2 * MARGIN, height: 2700 + 2 * MARGIN } });
      p.on('pageerror', e => console.log('page error:', e.message));
      await p.setContent(mockHtml(SCENES[name]()), { waitUntil: 'load' }); await p.evaluate(() => document.fonts.ready);
      await p.screenshot({ path: path.join(OUT, `REFILL-bakehouse-mockup-${name}.jpg`), type: 'jpeg', quality: 92, clip: { x: MARGIN, y: MARGIN, width: 2160, height: 2700 } });
      await p.close(); console.log('mockup', name);
    }
  }
  await b.close();
})();
