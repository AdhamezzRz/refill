// REFILL · bakehouse packaging: the pieces the mockups are made of.
// The box is a real folded model (CSS 3D, one face per panel, lit from the top left like the table photo),
// so the same artwork that goes to print is what you see, from above or from the side.
const fs = require('fs'), path = require('path');
const A = require('./art');
const { r2, BROWN } = A;
const BOARD = '#f3eddf', CORE = '#e9dfcb', DARK = '#2a1608', SHADE = '#5b3a1d';
const norm = v => { const l = Math.hypot(...v); return v.map(n => n / l); };
let LIGHT = norm([-0.5, -0.36, 0.79]);          // towards the light. x → right, y → bottom of the picture, z → up
let SH = [0.42, 0.25];                           // where a shadow lands on the table, per mm of height
const b64 = (f, m) => `data:${m};base64,` + fs.readFileSync(f).toString('base64');
const FOOD = {}; const food = n => FOOD[n] || (FOOD[n] = b64(path.join(A.REPO, 'website/public/assets/menu', n + '.webp'), 'image/webp'));
let uid = 0;

// shared filters and gradients, once per page
const DEFS = `<svg width="0" height="0" style="position:absolute"><defs>
<filter id="grain" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency="2.6" numOctaves="2" seed="3"/><feColorMatrix values="0 0 0 0 .32  0 0 0 0 .22  0 0 0 0 .14  0 0 0 .42 -.15"/></filter>
<filter id="crease" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency=".011 .016" numOctaves="3" seed="11" result="n"/><feDiffuseLighting in="n" surfaceScale="7" diffuseConstant="1.08" lighting-color="#fff"><feDistantLight azimuth="222" elevation="58"/></feDiffuseLighting><feComposite operator="in" in2="SourceGraphic"/></filter>
<filter id="soft2"><feGaussianBlur stdDeviation="2.2"/></filter><filter id="soft5"><feGaussianBlur stdDeviation="5"/></filter>
<linearGradient id="ao" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="${DARK}" stop-opacity="0"/><stop offset="1" stop-color="${DARK}" stop-opacity=".2"/></linearGradient>
</defs></svg>`;
const CSS = `.cam{position:absolute;inset:0;perspective-origin:50% 50%}.world,.b3,.lid3,.t3,.c3{position:absolute;transform-style:preserve-3d}.world{inset:0}
.f{position:absolute;backface-visibility:hidden;transform-origin:0 100%}.f svg,.sh svg{display:block}
.gs{position:absolute;pointer-events:none}.it{position:absolute}.sh{position:absolute}`;

function hull(p) {
  p = p.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const c = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]), lo = [], up = [];
  for (const q of p) { while (lo.length > 1 && c(lo[lo.length - 2], lo[lo.length - 1], q) <= 0) lo.pop(); lo.push(q); }
  for (const q of p.slice().reverse()) { while (up.length > 1 && c(up[up.length - 2], up[up.length - 1], q) <= 0) up.pop(); up.push(q); }
  return lo.slice(0, -1).concat(up.slice(0, -1));
}

/* the box. o: U px per mm · x, y px of its back-left corner on the table · rot deg · lid deg open (0 shut) · contents html (U) · dark 0..1 inside */
function box(S, way, o = {}) {
  const { U, x = 0, y = 0, rot = 0, lid = 0, contents = '', film = false } = o, tuck = o.tuck != null ? o.tuck : (lid ? 62 : 89), flap = o.flap != null ? o.flap : (lid ? 84 : 89), z = o.z || 0, liner = o.liner || '', closed = !!o.closed, layers = !!o.layers;
  const { W, D, H, T, F } = S, px = n => r2(n * U) + 'px', id = 'b' + (++uid);
  const out = A.outsidePanels(S, way, BOARD, closed), ins = A.insidePanels(S), ground = out.ground, flood = way === 'brown';
  const rad = rot * Math.PI / 180, cs = Math.cos(rad), sn = Math.sin(rad);
  const lit = n => Math.max(0, (n[0] * cs - n[1] * sn) * LIGHT[0] + (n[0] * sn + n[1] * cs) * LIGHT[1] + n[2] * LIGHT[2] + .3) / (LIGHT[2] + .3);   // wrapped a little, so no face goes flat black
  const shade = (n, extra = 0) => { const b = lit(n), a = Math.min(.8, Math.max(0, (1 - b) * .4) + extra); return a > .004 ? `<rect width="100%" height="100%" fill="${extra > .3 ? DARK : SHADE}" opacity="${r2(a)}"/>` : b > 1 ? `<rect width="100%" height="100%" fill="#fff" opacity="${r2(Math.min(.2, (b - 1) * .5))}"/>` : ''; };
  const grain = `<rect width="100%" height="100%" filter="url(#grain)" style="mix-blend-mode:multiply"/>`;
  const svg = (w, h, inner) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${px(w)}" height="${px(h)}">${inner}</svg>`;
  const face = (w, h, fill, art, over) => svg(w, h, `<rect width="${w}" height="${h}" fill="${fill}"/>${art || ''}${over || ''}${grain}`);
  const shut = lid < 4, inDark = shut ? .5 : .07;

  // walls: outside face, and the same panel seen from inside
  const lp = liner === 'kraft' ? '#c8a47a' : '#fbf8f1', lh = [.86, .74, .9, .8]; let wi = 0;
  const lining = (w, i) => { const h = r2(H * lh[i]); return `<svg x="0" y="${r2(H - h)}" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${A.butterPaper(w, h, BROWN, lp, 40 * i + 7, 13 * i, layers)}</svg><rect y="${r2(H - h - .5)}" width="${w}" height=".5" fill="${DARK}" opacity=".12"/>`; };
  const wall = (ox, oy, w, rz, art, n) => {
    const t = `left:${px(ox)};top:${px(oy - H)};width:${px(w)};height:${px(H)};transform:rotateZ(${rz}deg) rotateX(-90deg)`;
    return `<div class="f" style="${t}">${face(w, H, ground, art, shade(n))}</div>` +
      `<div class="f" style="${t} rotateY(180deg) translateX(${px(-w)})">${face(w, H, BOARD, liner ? lining(w, wi++) : '', shade([-n[0], -n[1], 0], inDark) + `<rect width="${w}" height="${H}" fill="url(#ao)"/>`)}</div>`;
  };
  const walls = wall(0, D, W, 0, out.front, [0, 1, 0]) + wall(W, D, D, -90, out.right, [1, 0, 0]) + wall(W, 0, W, 180, out.back, [0, -1, 0]) + wall(0, 0, D, 90, out.left, [-1, 0, 0]);

  // floor: the inside print, and the shadow the walls (or the shut lid) throw on it
  const sl = [SH[0] * cs + SH[1] * sn, -SH[0] * sn + SH[1] * cs], dx = r2(H * sl[0]), dy = r2(H * sl[1]);
  const hole = closed ? '' : A.holeLocal(S), m = A.lidMark(S);
  const litArea = shut ? `<g transform="translate(${dx} ${dy})">${hole.replace('<path', '<path fill="#000"')}</g>` : `<rect x="${dx}" y="${dy}" width="${W}" height="${D}" fill="#000"/>`;
  const floor = `<div class="f" style="left:0;top:0;transform:translateZ(.4px)">${face(W, D, BOARD, liner ? A.butterPaper(W, D, BROWN, lp, 11, 5, layers) : ins.base,
    `<defs><mask id="${id}f"><rect width="${W}" height="${D}" fill="#fff"/><g filter="url(#soft2)">${litArea}</g></mask></defs><rect width="${W}" height="${D}" fill="${DARK}" opacity="${shut ? .42 : .34}" mask="url(#${id}f)"/>` + shade([0, 0, 1], inDark * .6))}</div>`;

  // lid, hinged on the back wall. The cup is a real hole.
  const la = lid * Math.PI / 180, nl = [0, -Math.sin(la), Math.cos(la)], edge = hole.replace('<path', `<path fill="none" stroke="${flood ? CORE : '#cfc2aa'}" stroke-width="${r2(.5 / m.s)}"`);
  const holed = (fill, art, over) => svg(W, D, `<defs><mask id="${id}m${++uid}"><rect width="${W}" height="${D}" fill="#fff"/>${hole.replace('<path', '<path fill="#000"')}</mask></defs><g mask="url(#${id}m${uid})"><rect width="${W}" height="${D}" fill="${fill}"/>${art}${over}${grain}<rect x=".2" y=".2" width="${W - .4}" height="${D - .4}" fill="none" stroke="#fff" stroke-width=".4" opacity=".14"/></g>${edge}`);
  const filmFx = film ? svg(W, D, `<defs><clipPath id="${id}c">${hole}</clipPath><linearGradient id="${id}g" x1="0" y1="0" x2="1" y2="1"><stop offset=".2" stop-color="#fff" stop-opacity="0"/><stop offset=".36" stop-color="#fff" stop-opacity=".3"/><stop offset=".44" stop-color="#fff" stop-opacity=".05"/><stop offset=".6" stop-color="#fff" stop-opacity=".2"/><stop offset=".7" stop-color="#fff" stop-opacity="0"/></linearGradient></defs><rect width="${W}" height="${D}" fill="url(#${id}g)" clip-path="url(#${id}c)"/>`) : '';
  // what you see of the inside through the shut window: the lid's own shadow falling on the food
  const under = shut ? `<div class="f" style="left:0;top:0;transform:translateZ(${px(-1.5)})">${svg(W, D, `<defs><mask id="${id}u"><rect width="${W}" height="${D}" fill="#fff"/><g filter="url(#soft5)" transform="translate(${r2(sl[0] * 13)} ${r2(sl[1] * 13)})">${hole.replace('<path', '<path fill="#000"')}</g></mask></defs><rect width="${W}" height="${D}" fill="${DARK}" opacity=".5" mask="url(#${id}u)"/><rect width="${W}" height="${D}" fill="${DARK}" opacity=".06"/>`)}</div>` : '';
  const tk = `<div class="t3" style="left:${px(2.5)};top:${px(D - 2)};width:${px(W - 5)};height:${px(T)};transform-origin:50% 0;transform:rotateX(${-tuck}deg)">` +
    `<div class="f" style="left:0;top:0;border-radius:0 0 ${px(9)} ${px(9)};overflow:hidden">${face(W - 5, T, ground, '', shade([0, Math.cos(la), Math.sin(la)]))}</div>` +
    `<div class="f" style="left:0;top:0;transform-origin:50% 50%;transform:rotateY(180deg);border-radius:0 0 ${px(9)} ${px(9)};overflow:hidden">${face(W - 5, T, BOARD, '', shade([0, -Math.cos(la), -Math.sin(la)], .05))}</div></div>`;
  const pl = `polygon(100% ${r2(200 / D)}%,0 ${r2(1400 / D)}%,0 ${r2(100 - 1400 / D)}%,100% ${r2(100 - 200 / D)}%)`, pr = `polygon(0 ${r2(200 / D)}%,100% ${r2(1400 / D)}%,100% ${r2(100 - 1400 / D)}%,0 ${r2(100 - 200 / D)}%)`;
  const dust = `<div class="f" style="left:${px(-F + 2)};top:0;transform-origin:100% 50%;transform:rotateY(${-flap}deg);clip-path:${pl}">${face(F, D, ground, '', shade([-1, 0, 0]))}</div>` +
    `<div class="f" style="left:${px(-F + 2)};top:0;transform-origin:100% 50%;transform:rotateY(${-flap}deg) rotateY(180deg) translateX(${px(F)});clip-path:${pr}">${face(F, D, BOARD, '', shade([1, 0, 0], .06))}</div>` +
    `<div class="f" style="left:${px(W - 2)};top:0;transform-origin:0 50%;transform:rotateY(${flap}deg);clip-path:${pr}">${face(F, D, ground, '', shade([1, 0, 0]))}</div>` +
    `<div class="f" style="left:${px(W - 2)};top:0;transform-origin:0 50%;transform:rotateY(${flap}deg) rotateY(180deg) translateX(${px(-F)});clip-path:${pl}">${face(F, D, BOARD, '', shade([-1, 0, 0], .06))}</div>`;
  const lidEl = `<div class="lid3" style="left:0;top:0;width:${px(W)};height:${px(D)};transform-origin:50% 0;transform:translateZ(${px(H)}) rotateX(${lid}deg)">` +
    `<div class="f" style="left:0;top:0">${holed(ground, out.lid, shade(nl))}</div>` + (filmFx ? `<div class="f" style="left:0;top:0;transform:translateZ(.5px)">${filmFx}</div>` : '') +
    `<div class="f" style="left:0;top:0;transform-origin:50% 50%;transform:rotateY(180deg)">${holed(BOARD, `<g transform="rotate(180 ${W / 2} ${D / 2})">${ins.lid}</g>`, shade(nl.map(n => -n), .04))}</div>` + under + tk + dust + `</div>`;

  // the shadow on the table: everything that stands up, thrown along the light
  const pts = [[0, 0, 0], [W, 0, 0], [W, D, 0], [0, D, 0], [0, 0, H], [W, 0, H], [W, D, H], [0, D, H]];
  if (!shut) pts.push([0, D * Math.cos(la), H + D * Math.sin(la)], [W, D * Math.cos(la), H + D * Math.sin(la)]);
  const hp = hull(pts.map(([a, b, c]) => [(a + c * sl[0]) * U, (b + c * sl[1]) * U])), pad = 90 * U / 6.5;
  const bx = Math.min(...hp.map(p => p[0])) - pad, by = Math.min(...hp.map(p => p[1])) - pad, bw = Math.max(...hp.map(p => p[0])) + pad - bx, bh = Math.max(...hp.map(p => p[1])) + pad - by;
  const poly = `<polygon points="${hp.map(p => r2(p[0] - bx) + ',' + r2(p[1] - by)).join(' ')}" fill="#3a2010"/>`;
  const gs = (blur, op) => `<svg class="gs" style="left:${r2(bx)}px;top:${r2(by)}px;filter:blur(${r2(blur * U / 6.5)}px);opacity:${op}" width="${r2(bw)}" height="${r2(bh)}">${poly}</svg>`;
  const contact = `<div class="gs" style="left:${px(-3)};top:${px(-3)};width:${px(W + 6)};height:${px(D + 6)};background:#2a1608;filter:blur(${r2(9 * U / 6.5)}px);opacity:.55"></div>`;

  return `<div class="b3" style="left:${r2(x)}px;top:${r2(y)}px;width:${px(W)};height:${px(D)};transform-origin:50% 50%;transform:translateZ(${r2(z * U)}px) rotateZ(${rot}deg)">` +
    gs(30, .34) + gs(10, .34) + contact + floor + walls + `<div class="c3" style="left:0;top:0;width:${px(W)};height:${px(D)}">${contents}</div>` + lidEl + `</div>`;
}

/* something to eat, as a cut-out photo. w mm wide, centred on cx, cy (mm); z lifts it inside a box */
const BB = { croissant: [31, 84, 869, 815], painchoc: [30, 104, 869, 796] };       // where the food sits in its 900 px square
function bite(name, { U = 1, cx, cy, w, rot = 0, z = 0, shadow = true }) {
  const sh = shadow ? `filter:drop-shadow(${r2(.7 * U)}px ${r2(1 * U)}px ${r2(.8 * U)}px rgba(50,25,8,.5)) drop-shadow(${r2(3.4 * U)}px ${r2(2.4 * U)}px ${r2(3.4 * U)}px rgba(50,25,8,.32));` : '';
  return `<img class="it" src="${food(name)}" style="left:${r2((cx - w / 2) * U)}px;top:${r2((cy - w / 2) * U)}px;width:${r2(w * U)}px;height:${r2(w * U)}px;transform:translateZ(${r2(z * U)}px) rotateZ(${rot}deg);${sh}">`;
}
/* the same photo standing up to face a camera that looks from the side: a card cropped to the food, leaning back by tilt, its lower edge base mm above the floor.
   The card must never cut through another surface, or the browser's depth sorting drops pieces of the scene. */
function stand(name, { U, cx, cy, w, tilt = 50, face = 0, base = .5 }) {
  const b = BB[name], k = w / (b[2] - b[0]), cw = w, ch = (b[3] - b[1]) * k, z = ch / 2 * Math.sin(tilt * Math.PI / 180) + base;
  return `<div class="it" style="left:${r2((cx - cw / 2) * U)}px;top:${r2((cy - ch / 2) * U)}px;width:${r2(cw * U)}px;height:${r2(ch * U)}px;overflow:hidden;transform:translateZ(${r2(z * U)}px) rotateZ(${face}deg) rotateX(${-tilt}deg)">` +
    `<img src="${food(name)}" style="position:absolute;left:${r2(-b[0] * k * U)}px;top:${r2(-b[1] * k * U)}px;width:${r2(900 * k * U)}px;height:${r2(900 * k * U)}px"></div>`;
}

/* a sheet of the butter paper lying on the table */
function sheet({ U, x, y, w, h, rot = 0, kraft = false, ox = 0, oy = 0, fold = 0, crease = true, z = 0, layers = false }) {
  const paper = kraft ? '#c8a47a' : '#fbf8f1', id = 's' + (++uid);
  const fo = fold ? `<path d="M${w - fold} ${h}L${w} ${h - fold}L${w} ${h}Z" fill="rgba(60,35,15,.0)"/>` : '';
  const shape = fold ? `M0 0H${w}V${h - fold}L${w - fold} ${h}H0Z` : `M0 0H${w}V${h}H0Z`;
  return `<div class="sh" style="left:${r2(x)}px;top:${r2(y)}px;width:${r2(w * U)}px;height:${r2(h * U)}px;transform:${z ? `translateZ(${z}px) ` : ''}rotate(${rot}deg);filter:drop-shadow(${r2(.25 * U)}px ${r2(.4 * U)}px ${r2(.35 * U)}px rgba(60,35,15,.4)) drop-shadow(${r2(1.2 * U)}px ${r2(1.5 * U)}px ${r2(2.6 * U)}px rgba(60,35,15,.2))">` +
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${r2(w * U)}" height="${r2(h * U)}"><defs><clipPath id="${id}"><path d="${shape}"/></clipPath>
<linearGradient id="${id}h" x1="0" x2="1"><stop offset="0" stop-color="#000" stop-opacity=".0"/><stop offset=".497" stop-color="#000" stop-opacity=".06"/><stop offset=".5" stop-color="#fff" stop-opacity=".5"/><stop offset=".52" stop-color="#fff" stop-opacity="0"/></linearGradient>
<linearGradient id="${id}v" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#000" stop-opacity="0"/><stop offset=".497" stop-color="#000" stop-opacity=".05"/><stop offset=".5" stop-color="#fff" stop-opacity=".45"/><stop offset=".52" stop-color="#fff" stop-opacity="0"/></linearGradient>
<linearGradient id="${id}k" x1="1" y1="1" x2="0" y2="0"><stop offset="0" stop-color="${kraft ? '#d9bb95' : '#fff'}"/><stop offset="1" stop-color="${kraft ? '#b8936a' : '#e9e2d3'}"/></linearGradient></defs>
<g clip-path="url(#${id})" opacity="${kraft ? 1 : .975}">${A.butterPaper(w, h, BROWN, paper, ox, oy, layers)}${crease ? `<rect width="${w}" height="${h}" filter="url(#crease)" opacity=".5" style="mix-blend-mode:multiply"/><rect width="${w}" height="${h}" fill="url(#${id}h)"/><rect width="${w}" height="${h}" fill="url(#${id}v)"/>` : ''}<rect width="${w}" height="${h}" filter="url(#grain)" opacity=".5" style="mix-blend-mode:multiply"/></g>
${fold ? `<path d="M${w - fold} ${h}L${w} ${h - fold}L${r2(w - fold * .92)} ${r2(h - fold * .92)}Z" fill="url(#${id}k)"/><path d="M${w - fold} ${h}L${w} ${h - fold}" stroke="rgba(60,35,15,.25)" stroke-width=".25"/>` : ''}${fo}</svg></div>`;
}

/* crumbs, scattered the same way every time */
function crumbs({ U, cx, cy, spread, n = 40, seed = 7, z = 0 }) {
  let s = seed; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const col = ['#b87a34', '#a5662a', '#c8924a', '#8a4f1e', '#d2a460', '#96592a'];
  let out = '';
  for (let i = 0; i < n; i++) {
    const a = rnd() * 6.283, d = Math.pow(rnd(), 1.6) * spread, w = (.6 + rnd() * rnd() * 3.2) * U, h = w * (.5 + rnd() * .5);
    out += `<i class="it" style="left:${r2((cx + Math.cos(a) * d) * U)}px;top:${r2((cy + Math.sin(a) * d * .8) * U)}px;width:${r2(w)}px;height:${r2(h)}px;background:${col[Math.floor(rnd() * col.length)]};border-radius:${30 + Math.floor(rnd() * 30)}% ${40 + Math.floor(rnd() * 40)}% ${30 + Math.floor(rnd() * 40)}% ${50 + Math.floor(rnd() * 30)}%;transform:${z ? `translateZ(${r2(z * U)}px) ` : ''}rotate(${Math.floor(rnd() * 180)}deg);box-shadow:${r2(.25 * U)}px ${r2(.3 * U)}px ${r2(.35 * U)}px rgba(50,25,8,.45)"></i>`;
  }
  return out;
}

/* the seal sticker */
function seal({ U, cx, cy, d = 45, rot = 0, z = 0, flat = true }) {
  return `<div class="it" style="left:${r2((cx - d / 2) * U)}px;top:${r2((cy - d / 2) * U)}px;width:${r2(d * U)}px;height:${r2(d * U)}px;transform:${z ? `translateZ(${r2(z * U)}px) ` : ''}rotate(${rot}deg);border-radius:50%;overflow:hidden;${flat ? `filter:drop-shadow(${r2(.2 * U)}px ${r2(.3 * U)}px ${r2(.3 * U)}px rgba(50,25,8,.5))` : ''}">` +
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${d} ${d}" width="${r2(d * U)}" height="${r2(d * U)}" style="display:block">${A.sticker(d, 0, '#f6f0e4')}<circle cx="${d / 2}" cy="${d / 2}" r="${d / 2}" filter="url(#grain)" opacity=".6" style="mix-blend-mode:multiply"/></svg></div>`;
}

const cam = (inner, P, world = 'none', origin = '50% 50%') => `<div class="cam" style="perspective:${P}px;perspective-origin:${origin}"><div class="world" style="transform:${world}">${inner}</div></div>`;

const light = (to, sh) => { LIGHT = norm(to); SH = sh; };
// a soft shadow lying on the table, for things that stand up in a side view
const blob = ({ U, cx, cy, w, h, rot = 0, op = .4 }) => `<div class="gs" style="left:${r2((cx - w / 2) * U)}px;top:${r2((cy - h / 2) * U)}px;width:${r2(w * U)}px;height:${r2(h * U)}px;border-radius:50%;background:#2a1608;opacity:${op};transform:rotate(${rot}deg);filter:blur(${r2(5 * U)}px)"></div>`;

module.exports = { light, blob, DEFS, CSS, BOARD, box, bite, stand, sheet, crumbs, seal, cam, b64, food };
