/* REFILL website server. Zero dependencies: plain Node http, so there is nothing to install or build.
   Hostinger Web App settings: root directory "website", preset "Other", entry file "server.js". */
'use strict';
const http = require('http'), fs = require('fs'), path = require('path'), zlib = require('zlib'), crypto = require('crypto');

/* ---- secrets: website/.env (never committed). On Hostinger, set these as environment variables instead. ---- */
try {
  for (const line of fs.readFileSync(path.join(__dirname, '.env'), 'utf8').split(/\r?\n/)) {
    const m = /^\s*([A-Z][A-Z0-9_]*)\s*=\s*(.*?)\s*$/.exec(line);
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^(['"])(.*)\1$/, '$2');
  }
} catch (e) { /* no .env: use the host's environment variables */ }
const store = require('./store');
const tv = require('./tv');
const moveout = require('./moveout');   // the move to Brewzy (moveout.js): off unless site.config.json says moveTo
const orders = require('./orders');
const wallet = require('./wallet');
const admin = require('./admin');
const offers = require('./offers');
const gifts = require('./gifts');
const till = require('./till');
const customers = require('./customers');
orders.connect(wallet); wallet.attach(orders); admin.connect(orders, wallet); offers.connect(orders);
admin.extend('offers', offers.admin); admin.onMenu(offers.menuChanged);
customers.connect(orders, wallet); admin.extend('customers', customers.admin);
till.connect({ orders, wallet, admin, customers }); admin.extend('pos', till.pos); admin.extend('till', till.back);
const stock = require('./stock'); stock.connect(orders); admin.extend('stock', stock.admin);
const reports = require('./reports'); reports.connect({ orders, stock, till }); admin.extend('sales', reports.admin);
const api = require('./api'); api.connect({ orders, till, stock, customers }); admin.extend('api', api.admin);
const attendance = require('./attendance'); attendance.connect({ sales: reports.salesBetween }); admin.extend('clock', attendance.clock); admin.extend('attendance', { ...attendance.admin, backup: attendance.backup });
const salaries = require('./salaries'); salaries.connect(attendance.forPay); attendance.connect({ pay: { hour: salaries.hourOf, type: salaries.typeOf, set: salaries.setHour } });
admin.extend('salaries', { ...salaries.admin, backup: salaries.backup }); admin.extend('payslips', salaries.mine);
const foodics = require('./foodics'); foodics.connect({ orders }); admin.extend('foodics', foodics.admin);
const cameras = require('./cameras'); admin.extend('cameras', cameras.admin);
const imports = require('./imports'); imports.connect({ customers, stock, gifts, offers, salaries, published: admin.published }); admin.extend('import', imports.admin);

const PUB = path.join(__dirname, 'public');
const PORT = Number(process.env.PORT) || 3000;
const HOST = '0.0.0.0';

/* ---- config: site.config.json, overridable with environment variables ---- */
let file = {};
try { file = JSON.parse(fs.readFileSync(path.join(__dirname, 'site.config.json'), 'utf8')); } catch (e) { /* optional */ }
const pick = (env, key) => String(process.env[env] || file[key] || '').trim();
const isHttp = u => /^https?:\/\//i.test(u);
const CFG = {
  instagram: pick('INSTAGRAM_URL', 'instagram'), maps: pick('MAPS_URL', 'maps'),
  order: pick('ORDER_URL', 'orderUrl'), rate: pick('RATE_URL', 'rateUrl'),
  googleReview: pick('GOOGLE_REVIEW_URL', 'googleReviewUrl'), webhook: pick('RATE_WEBHOOK_URL', 'rateWebhookUrl'),
};
for (const k of Object.keys(CFG)) if (CFG[k] && !isHttp(CFG[k])) { console.warn(`[config] ignoring ${k}: not an http(s) URL`); CFG[k] = ''; }
/* isOpen: false until opening day. While false the site says "Opening soon"; when true it shows live open/closed.
   It starts from IS_OPEN (or site.config.json) and can be switched in /admin → Settings. */
const publicCfg = () => ({ instagram: CFG.instagram, maps: CFG.maps, googleReview: CFG.googleReview, isOpen: store.settings().launched });

/* ---- static files ---- */
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.png': 'image/png',
  '.woff2': 'font/woff2', '.ico': 'image/x-icon', '.txt': 'text/plain; charset=utf-8', '.xml': 'application/xml',
  '.mp4': 'video/mp4', '.mp3': 'audio/mpeg' };
const COMPRESS = new Set(['.html', '.css', '.js', '.json', '.svg', '.txt', '.xml']);
const LONG = new Set(['.woff2', '.webp', '.jpg', '.png', '.mp4', '.mp3']);
const MEDIA = new Set(['.mp4', '.mp3']);   // served with byte ranges: Safari will not play video without them
const cache = new Map();   // path -> { mtimeMs, raw, br, gz, etag }

const HEADERS = {
  'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'strict-origin-when-cross-origin', 'X-Frame-Options': 'SAMEORIGIN',
  'Content-Security-Policy': "default-src 'self'; img-src 'self' data: blob:; media-src 'self' blob:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'; font-src 'self'; frame-ancestors 'self'; base-uri 'self'; form-action 'self'",
};

/* Browsers and the CDN keep scripts and styles for days. So every page names them with a fingerprint of their contents
   (/js/admin.js?v=3fa9c1d2e0): when a file changes its address changes, and nobody is left running an old script on a new page. */
const sha = buf => crypto.createHash('sha1').update(buf).digest('hex');
function stamp(html) {
  return html.replace(/\b(src|href|data-dict)="(\/(?:js|css|vendor)\/[\w.-]+\.(?:js|css))"/g, (all, attr, url) => {
    try { return `${attr}="${url}?v=${sha(fs.readFileSync(path.join(PUB, url))).slice(0, 10)}"`; } catch (e) { return all; }
  });
}

function load(fp) {
  const st = fs.statSync(fp);
  if (!st.isFile()) throw Object.assign(new Error('not a file'), { code: 'ENOENT' });
  let e = cache.get(fp);
  if (e && e.mtimeMs === st.mtimeMs) return e;
  const ext = path.extname(fp), html = ext === '.html';
  const raw = html ? Buffer.from(stamp(fs.readFileSync(fp, 'utf8'))) : fs.readFileSync(fp);
  // a page's tag follows its contents, fingerprints included, so a new script is never hidden behind a "not modified"
  e = { mtimeMs: st.mtimeMs, raw, etag: html ? `"p-${sha(raw).slice(0, 16)}"` : `"${st.size.toString(16)}-${Math.round(st.mtimeMs).toString(16)}"` };
  if (COMPRESS.has(ext) && raw.length > 600) {
    e.br = zlib.brotliCompressSync(raw, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 9 } });
    e.gz = zlib.gzipSync(raw, { level: 8 });
  }
  cache.set(fp, e); return e;
}

function send(req, res, fp, status = 200, extra = {}) {
  let e;
  try { e = load(fp); } catch (err) { return fp.endsWith('404.html') ? text(res, 404, 'Not found') : send(req, res, path.join(PUB, '404.html'), 404); }
  const ext = path.extname(fp);
  const h = { ...HEADERS, 'Content-Type': TYPES[ext] || 'application/octet-stream', ETag: e.etag, Vary: 'Accept-Encoding',
    'Cache-Control': ext === '.html' ? 'no-cache' : LONG.has(ext) ? 'public, max-age=604800' : 'public, max-age=3600', ...extra };
  if (status === 200 && req.headers['if-none-match'] === e.etag) { res.writeHead(304, h); return res.end(); }
  if (MEDIA.has(ext)) {
    h['Accept-Ranges'] = 'bytes';
    const m = /^bytes=(\d*)-(\d*)$/.exec(String(req.headers.range || '')), size = e.raw.length;
    if (m && (m[1] || m[2])) {
      let start = m[1] ? parseInt(m[1], 10) : Math.max(0, size - parseInt(m[2], 10));
      let end = m[1] && m[2] ? Math.min(parseInt(m[2], 10), size - 1) : size - 1;
      if (start >= size || start > end) { res.writeHead(416, { ...h, 'Content-Range': `bytes */${size}` }); return res.end(); }
      h['Content-Range'] = `bytes ${start}-${end}/${size}`; h['Content-Length'] = end - start + 1;
      res.writeHead(206, h);
      return res.end(req.method === 'HEAD' ? undefined : e.raw.subarray(start, end + 1));
    }
  }
  const ae = String(req.headers['accept-encoding'] || '');
  let bodyOut = e.raw;
  if (e.br && /\bbr\b/.test(ae)) { bodyOut = e.br; h['Content-Encoding'] = 'br'; }
  else if (e.gz && /\bgzip\b/.test(ae)) { bodyOut = e.gz; h['Content-Encoding'] = 'gzip'; }
  h['Content-Length'] = bodyOut.length;
  res.writeHead(status, h);
  res.end(req.method === 'HEAD' ? undefined : bodyOut);
}
const text = (res, status, msg, extra = {}) => { res.writeHead(status, { ...HEADERS, 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', ...extra }); res.end(msg); };

/* ---- /order and /rate: where the table QR signs point ---- */
function tableLink(target, table) {
  if (target.includes('{table}')) return target.replace('{table}', encodeURIComponent(table));
  if (!table) return target;
  const u = new URL(target); u.searchParams.set('table', table); return u.toString();
}
const cleanTable = q => { const t = String(q.get('table') || ''); return /^\d{1,3}$/.test(t) ? t : ''; };

/* ---- ratings: logged to stdout (Hostinger "Runtime logs") and optionally forwarded to a webhook ---- */
const hits = new Map();
function limited(ip) {
  const now = Date.now(), win = 10 * 60 * 1000, list = (hits.get(ip) || []).filter(t => now - t < win);
  list.push(now); hits.set(ip, list);
  if (hits.size > 5000) hits.clear();
  return list.length > 12;
}
function rate(req, res) {
  const ip = String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',')[0].trim();
  if (limited(ip)) return text(res, 429, 'Too many ratings. Try again later.');
  let size = 0; const chunks = [];
  req.on('data', c => { size += c.length; if (size > 4096) { req.destroy(); } else chunks.push(c); });
  req.on('end', () => {
    let b; try { b = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch (e) { return text(res, 400, 'Bad request'); }
    const score = Number(b && b.score), table = String((b && b.table) || ''), note = String((b && b.note) || '').replace(/[\u0000-\u001f\u007f]/g, ' ').slice(0, 500);
    if (!Number.isInteger(score) || score < 1 || score > 5 || !/^\d{0,3}$/.test(table)) return text(res, 400, 'Bad request');
    const entry = { at: new Date().toISOString(), score, table, note };
    console.log('[rating] ' + JSON.stringify(entry));
    if (CFG.webhook) fetch(CFG.webhook, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(entry), signal: AbortSignal.timeout(8000) })
      .catch(err => console.warn('[rating] webhook failed: ' + err.message));
    res.writeHead(204, HEADERS); res.end();
  });
}

const server = http.createServer((req, res) => {
  let url;
  try { url = new URL(req.url, 'http://x'); } catch (e) { return text(res, 400, 'Bad request'); }
  let p; try { p = decodeURIComponent(url.pathname); } catch (e) { return text(res, 400, 'Bad request'); }
  if (moveout.handle(req, res, p)) return;

  if (p === '/api/rate') return req.method === 'POST' ? rate(req, res) : text(res, 405, 'Method not allowed', { Allow: 'POST' });
  if (api.handle(req, res, p, url)) return;
  if (p.startsWith('/api/foodics/') && foodics.handle(req, res, p, url)) return;
  if (orders.handle(req, res, p, url)) return;
  if (offers.handle(req, res, p)) return;
  if (gifts.handle(req, res, p, url)) return;
  if (admin.handle(req, res, p, url)) return;
  if ((p.startsWith('/wallet/') || p.startsWith('/api/card') || p === '/api/bar/card' || p === '/api/bar/wallet-check') && wallet.handle(req, res, p, url, orders.staffOk)) return;
  if (req.method !== 'GET' && req.method !== 'HEAD') return text(res, 405, 'Method not allowed', { Allow: 'GET, HEAD' });

  if (p === '/healthz') return text(res, 200, 'ok');
  if (p === '/api/time') { res.writeHead(200, { ...HEADERS, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }); return res.end(JSON.stringify({ now: Date.now(), ...store.version() })); }
  if (p === '/screen/1' || p === '/screen/2' || p === '/screen') return send(req, res, path.join(PUB, 'screen.html'));
  if (tv.handle(req, res, p, { headers: HEADERS, send, pub: PUB, version: store.version })) return;   // /tv/1, /tv/2: the screens as video
  if (p === '/config.js') { res.writeHead(200, { ...HEADERS, 'Content-Type': TYPES['.js'], 'Cache-Control': 'no-cache' }); return res.end('window.REFILL=' + JSON.stringify({ ...publicCfg(), ...orders.publicConfig(), wallet: wallet.enabled(), card: store.card(), offers: offers.publicRules('online'), now: Date.now() }) + ';'); }
  if (p === '/menu-data.js' || p === '/js/menu-data.js') {   // the live menu (edited at /admin). The second address is the old one.
    const m = store.publicJs(), h = { ...HEADERS, 'Content-Type': TYPES['.js'], 'Cache-Control': 'no-cache', ETag: m.etag };
    if (req.headers['if-none-match'] === m.etag) { res.writeHead(304, h); return res.end(); }
    res.writeHead(200, h); return res.end(req.method === 'HEAD' ? undefined : m.body);
  }
  const up = /^\/assets\/menu\/(u-[a-f0-9]{12}(?:-s)?)\.webp$/.exec(p);   // photos uploaded in /admin
  if (up) {
    const f = store.image(up[1]); if (!f) return send(req, res, path.join(PUB, '404.html'), 404);
    res.writeHead(200, { ...HEADERS, 'Content-Type': f.type, 'Cache-Control': 'public, max-age=31536000, immutable' });
    return req.method === 'HEAD' ? res.end() : fs.createReadStream(f.fp).pipe(res);
  }
  if (p === '/admin' || p === '/admin/') return send(req, res, path.join(PUB, 'admin.html'));
  if (p === '/order' || p === '/rate') {
    const target = p === '/order' ? CFG.order : CFG.rate;
    if (target) { res.writeHead(302, { ...HEADERS, Location: tableLink(target, cleanTable(url.searchParams)), 'Cache-Control': 'no-store' }); return res.end(); }
    // no external ordering yet: /order?table=4 opens the menu in table mode
    return send(req, res, path.join(PUB, p === '/order' ? 'menu.html' : 'rate.html'));
  }
  if (p === '/menu' || p === '/menu/') return send(req, res, path.join(PUB, 'menu.html'));
  if (p === '/pickup') return send(req, res, path.join(PUB, 'pickup.html'));
  if (p === '/bar') return send(req, res, path.join(PUB, 'bar.html'));
  if (p === '/pos' || p === '/pos/') return send(req, res, path.join(PUB, 'pos.html'));
  if (p === '/gift') return send(req, res, path.join(PUB, 'gift.html'));
  if (p === '/clock' || p === '/clock/') return send(req, res, path.join(PUB, 'clock.html'));
  if (p === '/card') return send(req, res, path.join(PUB, 'card.html'));
  if (p.endsWith('/')) p += 'index.html';
  const fp = path.normalize(path.join(PUB, p));
  if (fp !== PUB && !fp.startsWith(PUB + path.sep)) return text(res, 403, 'Forbidden');
  send(req, res, fp);
});
server.listen(PORT, HOST, () => console.log(`REFILL is pouring on http://${HOST}:${PORT}`));
