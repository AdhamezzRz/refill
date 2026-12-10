/* REFILL · Apple Wallet passes and the Refill Card (stamps).

   Two passes, one Pass Type ID:
     • Order ticket (eventTicket)  added after paying. Its strip is the Refill cup filling up; when the bar taps
                                   "Ready", the pass updates and the iPhone shows "Order #012: Ready at the bar".
     • Refill Card (storeCard)     so many stamps and the next drink is on us. Online orders stamp it automatically;
                                   at the bar, staff scan its QR code on /bar.
   The Refill Card also works without Apple Wallet: /card shows it in the browser with the same QR code.
   Its rules (how many stamps, what earns one, the lowest price or the spend for a stamp) are set by the owner in
   /admin → Refill Card and kept with the settings (store.js); nothing about them is fixed in this file.

   Settings (environment variables, or website/.env locally):
     APPLE_TEAM_ID        Apple Developer Team ID (10 characters, Membership page)
     APPLE_PASS_TYPE_ID   e.g. pass.com.therefillcafe (Identifiers → Pass Type IDs)
     APPLE_PASS_CERT      optional: the Pass Type ID certificate (default: wallet/pass-cert.pem, valid until 23 Dec 2027)
     APPLE_PASS_KEY       its private key, PEM text or base64 of it (default: wallet/secret/pass.key)
     APPLE_PASS_KEY_PASSWORD   only if the key is encrypted
     SITE_URL             https address of the site (Apple calls back to SITE_URL/wallet) */
'use strict';
const fs = require('fs'), path = require('path'), crypto = require('crypto'), zlib = require('zlib'), http2 = require('http2');

const ROOT = __dirname, ART = path.join(ROOT, 'wallet', 'assets');
const env = k => String(process.env[k] || '').trim();
const pem = (v, file) => {
  if (!v && file) { try { return fs.readFileSync(file, 'utf8'); } catch (e) { return ''; } }
  if (!v) return '';
  if (v.includes('-----BEGIN')) return v.replace(/\\n/g, '\n');
  try { return Buffer.from(v, 'base64').toString('utf8'); } catch (e) { return ''; }
};
const W = {
  team: env('APPLE_TEAM_ID'), type: env('APPLE_PASS_TYPE_ID'), site: env('SITE_URL').replace(/\/+$/, ''),
  cert: pem(env('APPLE_PASS_CERT'), path.join(ROOT, 'wallet', 'pass-cert.pem')),   // the certificate is public; it ships with the code
  key: pem(env('APPLE_PASS_KEY'), path.join(ROOT, 'wallet', 'secret', 'pass.key')),
  keyPass: env('APPLE_PASS_KEY_PASSWORD'),
  wwdr: fs.readFileSync(path.join(ROOT, 'wallet', 'AppleWWDRCAG4.pem'), 'utf8'),
};
const store = require('./store');
const rules = () => store.settings().card;   // { on, stamps, earn, min, per, cap, rewardMax, note }
const N = () => rules().stamps;              // stamps for a free drink
const COLORS = { foregroundColor: 'rgb(242, 233, 219)', backgroundColor: 'rgb(101, 61, 38)', labelColor: 'rgb(199, 173, 145)' };

let signer = null;
function loadSigner() {
  if (signer !== null) return signer;
  signer = false;
  if (!(W.team && W.type && W.cert && W.key && /^https:\/\//.test(W.site))) return signer;
  try {
    const forge = require('./lib/node-forge/index.js');
    const cert = forge.pki.certificateFromPem(W.cert);
    const key = W.keyPass ? forge.pki.decryptRsaPrivateKey(W.key, W.keyPass) : forge.pki.privateKeyFromPem(W.key);
    if (!key) throw new Error('could not read the private key');
    signer = { forge, cert, key, wwdr: forge.pki.certificateFromPem(W.wwdr) };
    console.log('[wallet] Apple Wallet passes are on (' + W.type + ')');
  } catch (e) { console.error('[wallet] signing is off: ' + e.message); signer = false; }
  return signer;
}
const enabled = () => !!loadSigner();

/* ---------- storage: data/cards.json, data/wallet.json ---------- */
const DATA = store.DATA;
const readJson = (f, d) => { try { return JSON.parse(fs.readFileSync(path.join(DATA, f), 'utf8')); } catch (e) { return d; } };
const cards = new Map(Object.entries(readJson('cards.json', {})));
const reg = readJson('wallet.json', { devices: {}, updated: {} });   // devices[lib] = { pushToken, serials: { serial: true } }; updated[serial] = ms
const timers = {};
function persist(f, get) {
  clearTimeout(timers[f]);
  timers[f] = setTimeout(() => {
    try { fs.mkdirSync(DATA, { recursive: true }); fs.writeFileSync(path.join(DATA, f + '.tmp'), JSON.stringify(get())); fs.renameSync(path.join(DATA, f + '.tmp'), path.join(DATA, f)); }
    catch (e) { console.error('[wallet] save failed: ' + e.message); }
  }, 150);
}
const saveCards = () => persist('cards.json', () => Object.fromEntries(cards));
const saveReg = () => persist('wallet.json', () => reg);

/* ---------- tiny zip writer (deflate) ---------- */
const CRC = (() => { const t = new Int32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c; } return t; })();
const crc32 = b => { let c = -1; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ -1) >>> 0; };
function zip(files) {
  const parts = [], central = []; let off = 0;
  for (const [name, data] of files) {
    const n = Buffer.from(name), z = zlib.deflateRawSync(data), c = crc32(data);
    const h = Buffer.alloc(30); h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(0, 6); h.writeUInt16LE(8, 8);
    h.writeUInt32LE(0, 10); h.writeUInt32LE(c, 14); h.writeUInt32LE(z.length, 18); h.writeUInt32LE(data.length, 22); h.writeUInt16LE(n.length, 26); h.writeUInt16LE(0, 28);
    const ce = Buffer.alloc(46); ce.writeUInt32LE(0x02014b50, 0); ce.writeUInt16LE(20, 4); ce.writeUInt16LE(20, 6); ce.writeUInt16LE(0, 8); ce.writeUInt16LE(8, 10);
    ce.writeUInt32LE(0, 12); ce.writeUInt32LE(c, 16); ce.writeUInt32LE(z.length, 20); ce.writeUInt32LE(data.length, 24); ce.writeUInt16LE(n.length, 28); ce.writeUInt32LE(off, 42);
    parts.push(h, n, z); central.push(ce, n); off += 30 + n.length + z.length;
  }
  const cd = Buffer.concat(central), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10); end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(off, 16);
  return Buffer.concat([...parts, cd, end]);
}

/* ---------- building and signing a .pkpass ---------- */
const art = f => fs.readFileSync(path.join(ART, f));
function pkpass(passJson, images) {
  const s = loadSigner(); if (!s) throw new Error('wallet not configured');
  const files = [['pass.json', Buffer.from(JSON.stringify(passJson))]];
  for (const [name, src] of images) for (const suf of ['', '@2x', '@3x']) files.push([name + suf + '.png', art(src + suf + '.png')]);
  const manifest = Buffer.from(JSON.stringify(Object.fromEntries(files.map(([n, d]) => [n, crypto.createHash('sha1').update(d).digest('hex')]))));
  const f = s.forge, p7 = f.pkcs7.createSignedData();
  p7.content = f.util.createBuffer(manifest.toString('binary'));
  p7.addCertificate(s.cert); p7.addCertificate(s.wwdr);
  p7.addSigner({ key: s.key, certificate: s.cert, digestAlgorithm: f.pki.oids.sha256,
    authenticatedAttributes: [{ type: f.pki.oids.contentType, value: f.pki.oids.data }, { type: f.pki.oids.messageDigest }, { type: f.pki.oids.signingTime, value: new Date() }] });
  p7.sign({ detached: true });
  files.push(['manifest.json', manifest], ['signature', Buffer.from(f.asn1.toDer(p7.toAsn1()).getBytes(), 'binary')]);
  return zip(files);
}
const base = (serial, token, description) => ({
  formatVersion: 1, passTypeIdentifier: W.type, teamIdentifier: W.team, serialNumber: serial, authenticationToken: token,
  webServiceURL: W.site + '/wallet', organizationName: 'Refill', description, ...COLORS, sharingProhibited: true,
});
const cairoNextMorning = () => { const d = new Date(Date.now() + 24 * 3600e3); d.setUTCHours(1, 0, 0, 0); return d.toISOString(); };

/* order ticket */
const STATUS = { paid: ['Being made', 'making'], ready: ['Ready at the bar', 'ready'], collected: ['Collected · enjoy', 'done'], refunded: ['Refunded', 'done'] };
const STATUS_DELIVERY = { paid: ['Being made', 'making'], ready: ['On its way to you', 'ready'], collected: ['Delivered · enjoy', 'done'], refunded: ['Refunded', 'done'] };
function orderPass(o, label) {
  const away = o.type === 'delivery', [statusText, strip] = (away ? STATUS_DELIVERY : STATUS)[o.status] || STATUS.paid;
  const summary = o.items.map(l => (l.qty > 1 ? l.qty + '× ' : '') + label(l)).join(', ');
  const where = away ? ['DELIVERY', o.zone || 'To your door'] : o.table ? ['TABLE', String(o.table).padStart(2, '0')] : ['PICK-UP', o.pickup === 'asap' ? 'At the bar' : 'In ' + (o.pickup === '60' ? '1 hour' : o.pickup + ' min')];
  return pkpass({
    ...base('o-' + o.id, o.passToken, 'Refill order #' + o.no),
    relevantDate: o.paidAt || new Date().toISOString(), expirationDate: cairoNextMorning(),
    ...(o.status === 'collected' || o.status === 'refunded' ? { voided: true } : {}),
    barcodes: [{ format: 'PKBarcodeFormatQR', message: 'RFO:' + o.id, messageEncoding: 'iso-8859-1', altText: 'Order #' + o.no }],
    eventTicket: {
      headerFields: [{ key: 'no', label: 'ORDER', value: '#' + o.no }],
      secondaryFields: [
        { key: 'status', label: 'STATUS', value: statusText, changeMessage: 'Order #' + o.no + ': %@' },
        { key: 'where', label: where[0], value: where[1], textAlignment: 'PKTextAlignmentRight' }],
      auxiliaryFields: [
        { key: 'items', label: 'YOUR ORDER', value: summary.length > 60 ? summary.slice(0, 57) + '…' : summary },
        { key: 'total', label: 'TOTAL', value: o.total + ' ' + o.currency, textAlignment: 'PKTextAlignmentRight' }],
      backFields: [
        { key: 'b-items', label: 'Order', value: o.items.map(l => l.qty + ' × ' + label(l)).join('\n') },
        { key: 'b-name', label: 'Name', value: o.name },
        { key: 'b-how', label: 'How it works', value: away ? 'We start making it as soon as it is paid. This pass changes to "On its way to you" the moment it leaves the bar, and your iPhone lets you know.' : 'We start making it as soon as it is paid. This pass changes to "Ready at the bar" the moment it is ready, and your iPhone lets you know. Show the order number at the bar.' },
        ...(away && o.address ? [{ key: 'b-to', label: 'Delivered to', value: o.address + (o.zone ? ' · ' + o.zone : '') }] : []),
        { key: 'b-ar', label: 'بالعربي', value: away ? 'هنبعتلك إشعار أول ما طلبك يطلع في الطريق ليك.' : 'هنبعتلك إشعار أول ما طلبك يجهز. وريّ رقم الطلب للباريستا.' },
        { key: 'b-web', label: 'Live status', value: W.site + '/pickup?id=' + o.id, attributedValue: `<a href="${W.site}/pickup?id=${o.id}">Open your order</a>` },
        { key: 'b-ref', label: 'Reference', value: o.id }],
    },
  }, [['icon', 'icon'], ['logo', 'logo'], ['strip', 'order-' + strip]]);
}

/* Refill Card */
const free = c => Math.floor(c.stamps / N());
const left = c => c.stamps % N();
const nextText = (c, w) => free(c) ? 'Your next drink is on us. Show this card at the bar.'
  : (w.of - left(c)) + ' more ' + w.unit + (w.of - left(c) === 1 ? '' : 's') + (w.unit === 'drink' ? ' to a free one' : ' to a free drink');
function cardPass(c) {
  const w = store.card(), f = free(c), have = f ? w.of : left(c);
  return pkpass({
    ...base('c-' + c.id, c.passToken, 'Refill Card'),
    barcodes: [{ format: 'PKBarcodeFormatQR', message: 'RFC:' + c.code, messageEncoding: 'iso-8859-1', altText: c.code }],
    storeCard: {
      headerFields: [{ key: 'free', label: 'ON US', value: f ? f + (f > 1 ? ' drinks' : ' drink') : '—', ...(f ? { changeMessage: 'Your next drink is on us ☕' } : {}) }],
      secondaryFields: [
        { key: 'stamps', label: 'STAMPS', value: have + ' of ' + w.of, changeMessage: 'Refill Card: %@ stamps' },
        { key: 'member', label: 'MEMBER', value: c.name, textAlignment: 'PKTextAlignmentRight' }],
      auxiliaryFields: [{ key: 'next', label: 'NEXT', value: w.on || f ? nextText(c, w) : 'The card is taking a short break.' }],
      backFields: [
        { key: 'b-how', label: 'How it works', value: [w.how + '.', w.short + '.', w.reward, w.note, 'Order online and the stamps land here by themselves; at the bar, show this card before you pay.'].filter(Boolean).join(' ') },
        { key: 'b-ar', label: 'بالعربي', value: w.arHow + '. ' + w.ar + '.' },
        { key: 'b-code', label: 'Card code', value: c.code },
        { key: 'b-total', label: w.unit === 'drink' ? 'Drinks so far' : 'Stamps so far', value: String(c.total || 0) },
        { key: 'b-web', label: 'Your card online', value: W.site + '/card', attributedValue: `<a href="${W.site}/card">therefillcafe.com/card</a>` }],
    },
  }, [['icon', 'icon'], ['logo', 'logo'], ['strip', 'card-' + w.of + '-' + have]]);
}

/* ---------- APNs: tell iPhones that a pass changed ---------- */
let apns = null;
function push(serial) {
  reg.updated[serial] = Date.now(); saveReg();
  const s = loadSigner(); if (!s) return;
  const tokens = Object.entries(reg.devices).filter(([, d]) => d.serials[serial]).map(([lib, d]) => [lib, d.pushToken]);
  if (!tokens.length) return;
  try {
    if (!apns || apns.closed || apns.destroyed) {
      apns = http2.connect('https://api.push.apple.com', { cert: W.cert, key: W.key, passphrase: W.keyPass || undefined });
      apns.on('error', e => { console.warn('[wallet] APNs: ' + e.message); apns = null; });
      apns.setTimeout(60000, () => { if (apns) apns.close(); apns = null; });
    }
    for (const [lib, tok] of tokens) {
      const r = apns.request({ ':method': 'POST', ':path': '/3/device/' + tok, 'apns-topic': W.type });
      r.on('response', h => {
        const st = h[':status'];
        if (st === 410) { delete reg.devices[lib]; saveReg(); }
        else if (st !== 200) console.warn('[wallet] APNs ' + st + ' for ' + serial);
      });
      r.on('error', e => console.warn('[wallet] APNs request: ' + e.message));
      r.end('{}');
    }
  } catch (e) { console.warn('[wallet] push failed: ' + e.message); }
}

/* ---------- Refill Card data ---------- */
const ALPH = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const newCode = () => { let c; do { c = 'RF-' + Array.from(crypto.randomBytes(5), b => ALPH[b % 32]).join(''); } while ([...cards.values()].some(x => x.code === c)); return c; };
/* A card is taken out with a first name and a mobile number; one card for each number. Numbers are kept in one
   shape, 01xxxxxxxxx, whatever was typed (+20…, spaces, Arabic digits). */
const phoneOf = v => { const m = /^(?:\+?20|0020|0)?(1[0125]\d{8})$/.exec(String(v == null ? '' : v).replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/[^\d+]/g, '').slice(0, 16)); return m ? '0' + m[1] : ''; };
const byPhone = p => p ? [...cards.values()].find(c => c.phone === p) : undefined;
const TAKEN = 'This number already has a Refill Card. Open it on the phone you started it on, or give your number at the bar.';
function createCard(name, phone) {
  const id = crypto.randomBytes(9).toString('base64url');
  const c = { id, code: newCode(), token: crypto.randomBytes(16).toString('hex'), passToken: crypto.randomBytes(16).toString('hex'),
    name: name || 'Friend', phone: phone || '', stamps: 0, total: 0, redeemed: 0, createdAt: new Date().toISOString(), history: [] };
  cards.set(id, c); saveCards(); return c;
}
function stamp(c, n, by) {
  c.stamps += n; c.total = (c.total || 0) + n; c.updatedAt = new Date().toISOString();
  c.history.push({ at: c.updatedAt, d: n, by }); c.history = c.history.slice(-100);
  saveCards(); push('c-' + c.id);
}
function redeem(c, by) {
  const n = N(); if (c.stamps < n) return false;
  c.stamps -= n; c.redeemed = (c.redeemed || 0) + 1; c.updatedAt = new Date().toISOString();
  c.history.push({ at: c.updatedAt, d: -n, by, redeem: true }); c.history = c.history.slice(-100); saveCards(); push('c-' + c.id); return true;
}
const same = (a, b) => { a = Buffer.from(String(a || '')); b = Buffer.from(String(b || '')); return a.length === b.length && a.length > 0 && crypto.timingSafeEqual(a, b); };
const cardFor = (id, token) => { const c = cards.get(String(id || '')); return c && same(c.token, token) ? c : null; };
const publicCard = c => {
  const w = store.card(), f = free(c), have = f ? w.of : left(c);
  return { id: c.id, code: c.code, name: c.name, hasPhone: !!c.phone, stamps: c.stamps, have, free: f, of: w.of, total: c.total || 0, wallet: enabled(),
    on: w.on, art: '/wallet/art/card-' + w.of + '-' + have + '@2x.png', next: nextText(c, w).replace(/[^.]$/, '$&.'), unit: w.unit, earn: w.earn, per: w.per, how: w.how, reward: w.reward, note: w.note };
};
/* How many stamps something earns under the owner's rules. A drink is a line with a hot/iced choice; prices are the
   menu's own (before VAT), the spend is what was paid. */
const capped = n => { const r = rules(); return r.cap ? Math.min(n, r.cap) : n; };
function earned(o) {
  const r = rules(); if (!r.on) return 0;
  if (r.earn === 'spend') return capped(Math.floor((Number(o.total) || 0) / r.per));
  return capped(o.items.reduce((s, l) => s + ((r.earn === 'item' || l.temp) && (l.base != null ? l.base : l.unit) >= r.min ? l.qty - (l.free || 0) : 0), 0));   // a free drink earns no stamp
}
const given = o => o.stampsGiven != null ? o.stampsGiven : earned(o);   // what a stamped order really got, whatever the rules are today

/* ---------- HTTP ---------- */
const HEAD = { 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'no-store' };
const json = (res, st, o) => { res.writeHead(st, { ...HEAD, 'Content-Type': 'application/json; charset=utf-8' }); res.end(JSON.stringify(o)); };
const empty = (res, st) => { res.writeHead(st, HEAD); res.end(); };
function body(req, limit, cb) { let n = 0; const ch = []; req.on('data', c => { n += c.length; if (n > limit) req.destroy(); else ch.push(c); }); req.on('end', () => { let b = {}; try { b = JSON.parse(Buffer.concat(ch).toString('utf8') || '{}'); } catch (e) { b = null; } cb(b); }); }
const sendPass = (res, buf, name) => { res.writeHead(200, { ...HEAD, 'Content-Type': 'application/vnd.apple.pkpass', 'Content-Disposition': `attachment; filename="${name}.pkpass"`, 'Last-Modified': new Date().toUTCString() }); res.end(buf); };
const hits = new Map();
function limited(req, max) {
  const ip = String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',')[0].trim();
  const now = Date.now(), l = (hits.get(ip) || []).filter(t => now - t < 600000); l.push(now); hits.set(ip, l); if (hits.size > 5000) hits.clear(); return l.length > max;
}
const applePass = req => String(req.headers.authorization || '').replace(/^ApplePass\s+/i, '');

let O = null;   // the orders module, connected by attach()
function passFor(serial) {
  if (serial.startsWith('o-')) { const o = O.get(serial.slice(2)); return o && o.passToken ? { token: o.passToken, build: () => orderPass(o, O.label) } : null; }
  if (serial.startsWith('c-')) { const c = cards.get(serial.slice(2)); return c ? { token: c.passToken, build: () => cardPass(c) } : null; }
  return null;
}

function handle(req, res, p, url, staffOk) {
  /* Apple's pass web service: /wallet/v1/… */
  let m;
  if ((m = /^\/wallet\/v1\/devices\/([^/]+)\/registrations\/([^/]+)\/([^/]+)$/.exec(p))) {
    const [, lib, type, serial] = m, pass = type === W.type && passFor(serial);
    if (!pass || !same(pass.token, applePass(req))) return empty(res, 401), true;
    if (req.method === 'DELETE') { if (reg.devices[lib]) { delete reg.devices[lib].serials[serial]; if (!Object.keys(reg.devices[lib].serials).length) delete reg.devices[lib]; saveReg(); } return empty(res, 200), true; }
    if (req.method !== 'POST') return empty(res, 405), true;
    body(req, 4096, b => {
      if (!b || !b.pushToken) return empty(res, 400);
      const d = reg.devices[lib] || (reg.devices[lib] = { pushToken: b.pushToken, serials: {} });
      const had = !!d.serials[serial]; d.pushToken = b.pushToken; d.serials[serial] = true; saveReg();
      empty(res, had ? 200 : 201);
    });
    return true;
  }
  if ((m = /^\/wallet\/v1\/devices\/([^/]+)\/registrations\/([^/]+)$/.exec(p))) {
    const d = reg.devices[m[1]]; if (!d || m[2] !== W.type) return empty(res, 204), true;
    const since = Number(url.searchParams.get('passesUpdatedSince') || 0);
    const serials = Object.keys(d.serials).filter(s => (reg.updated[s] || 0) > since);
    if (!serials.length) return empty(res, 204), true;
    return json(res, 200, { serialNumbers: serials, lastUpdated: String(Date.now()) }), true;
  }
  if ((m = /^\/wallet\/v1\/passes\/([^/]+)\/([^/]+)$/.exec(p))) {
    const pass = m[1] === W.type && passFor(m[2]);
    if (!pass || !same(pass.token, applePass(req))) return empty(res, 401), true;
    const ims = Date.parse(req.headers['if-modified-since'] || '');
    if (ims && (reg.updated[m[2]] || 0) <= ims + 999) return empty(res, 304), true;
    try { sendPass(res, pass.build(), 'refill'); } catch (e) { console.error('[wallet] ' + e.message); empty(res, 500); }
    return true;
  }
  if (p === '/wallet/v1/log') { body(req, 32768, b => { if (b && Array.isArray(b.logs)) b.logs.slice(0, 20).forEach(l => console.log('[wallet] device log: ' + String(l).slice(0, 300))); empty(res, 200); }); return true; }

  /* downloads for customers */
  if (p === '/wallet/order.pkpass') {
    if (!enabled()) return json(res, 503, { error: 'Apple Wallet is not switched on yet.' }), true;
    const o = O.get(url.searchParams.get('id') || '');
    if (!o || !same(o.token, url.searchParams.get('t')) || !['paid', 'ready', 'collected'].includes(o.status)) return json(res, 404, { error: 'Order not found.' }), true;
    if (!o.passToken) { o.passToken = crypto.randomBytes(16).toString('hex'); O.save(); }
    try { sendPass(res, orderPass(o, O.label), 'refill-order-' + o.no); } catch (e) { console.error('[wallet] ' + e.message); json(res, 500, { error: 'Could not make the pass.' }); }
    return true;
  }
  if (p === '/wallet/card.pkpass') {
    if (!enabled()) return json(res, 503, { error: 'Apple Wallet is not switched on yet.' }), true;
    const c = cardFor(url.searchParams.get('id'), url.searchParams.get('t'));
    if (!c) return json(res, 404, { error: 'Card not found.' }), true;
    try { sendPass(res, cardPass(c), 'refill-card'); } catch (e) { console.error('[wallet] ' + e.message); json(res, 500, { error: 'Could not make the pass.' }); }
    return true;
  }
  if ((m = /^\/wallet\/art\/(card-(?:[3-9]|10)-(?:\d|10)|card-[0-5]|order-(?:making|ready|done))@2x\.png$/.exec(p))) {
    let png; try { png = art(m[1].replace(/^card-(\d)$/, 'card-5-$1') + '@2x.png'); } catch (e) { return empty(res, 404), true; }   // card-3 is the old name of card-5-3
    res.writeHead(200, { 'Content-Type': 'image/png', 'Cache-Control': 'public, max-age=604800', 'X-Content-Type-Options': 'nosniff' }); res.end(png); return true;
  }

  /* the Refill Card for customers */
  if (p === '/api/card') {
    if (req.method === 'GET') { const c = cardFor(url.searchParams.get('id'), url.searchParams.get('t')); return json(res, c ? 200 : 404, c ? publicCard(c) : { error: 'Card not found.' }), true; }
    if (req.method !== 'POST') return json(res, 405, { error: 'Method not allowed' }), true;
    if (limited(req, 15)) return json(res, 429, { error: 'Too many tries. Try again later.' }), true;
    body(req, 2048, b => {
      if (!b) return json(res, 400, { error: 'Bad request' });
      const name = String(b.name || '').replace(/[\u0000-\u001f<>]/g, ' ').trim().slice(0, 40);
      let c = b.id ? cardFor(b.id, b.token) : null, o = null, other = false;
      const typed = phoneOf(b.phone);
      if (b.order) { const x = O.get(String(b.order)); if (x && same(x.token, b.orderToken) && ['paid', 'ready', 'collected'].includes(x.status)) o = x; }
      if (!c) {   // a new card: a first name and a mobile number, both needed
        if (!rules().on) return json(res, 403, { error: 'The Refill Card is taking a short break, so no new cards for now.' });
        if (name.length < 2) return json(res, 400, { error: 'Add your first name.' });
        const phone = typed || (o ? phoneOf(o.phone) : '');   // an online order already carries the number
        if (!phone) return json(res, 400, { error: 'Add your mobile number, like 010 1234 5678.' });
        const has = byPhone(phone);
        if (!has) c = createCard(name, phone);
        else if (o && !o.stamped && phoneOf(o.phone) === phone) { c = has; other = true; }   // the order was placed with that card's own number: its stamps go there, and the card stays on its own phone
        else return json(res, 409, { error: TAKEN });
      } else if (typed && !c.phone) {   // a card from before numbers were asked for adds its number
        if (byPhone(typed)) return json(res, 409, { error: TAKEN });
        c.phone = typed; c.updatedAt = new Date().toISOString(); saveCards();
      }
      let added = 0;
      if (o && rules().on && !o.stamped) {   // claim the stamps of a paid online order (once)
        added = earned(o); o.stamped = true; o.stampsGiven = added; o.cardId = c.id; if (other) o.cardByPhone = true; O.save(); if (added) stamp(c, added, 'order ' + o.id);
      }
      if (other) return json(res, 200, { other: true, added });
      json(res, 200, { ...publicCard(c), token: c.token, added });
    });
    return true;
  }

  /* staff check: can this server talk to Apple's push service with the pass certificate?
     Expected answer: 400 BadDeviceToken (Apple accepted the certificate; the test device is made up). */
  if (p === '/api/bar/wallet-check') {
    if (!staffOk(req)) return json(res, 401, { error: 'Wrong staff key.' }), true;
    if (!enabled()) return json(res, 200, { wallet: false, reason: 'Apple Wallet settings are missing or the key does not load.' }), true;
    const c = http2.connect('https://api.push.apple.com', { cert: W.cert, key: W.key, passphrase: W.keyPass || undefined });
    let done = false; const finish = o => { if (done) return; done = true; try { c.close(); } catch (e) { /* */ } json(res, 200, o); };
    c.on('error', e => finish({ wallet: true, apns: 'error', reason: e.message }));
    const r = c.request({ ':method': 'POST', ':path': '/3/device/' + '0'.repeat(64), 'apns-topic': W.type });
    let st = 0, b = ''; r.on('response', h => { st = h[':status']; }); r.on('data', d => { b += d; });
    r.on('end', () => { let reason = ''; try { reason = JSON.parse(b).reason; } catch (e) { /* */ }
      finish({ wallet: true, passType: W.type, apns: st, reason, ok: st === 400 && reason === 'BadDeviceToken' }); });
    r.setTimeout(10000, () => finish({ wallet: true, apns: 'timeout' }));
    r.end('{}');
    return true;
  }

  /* the bar: look up a card, stamp it, redeem */
  if (p === '/api/bar/card') {
    if (!staffOk(req)) return json(res, 401, { error: 'Wrong staff key.' }), true;
    const find = code => {   // by the code under the QR, or by the customer's mobile number
      const p = phoneOf(code); if (p) return byPhone(p);
      code = String(code || '').toUpperCase().replace(/^RFC:/, '').replace(/\s/g, ''); if (/^[A-Z0-9]{5}$/.test(code)) code = 'RF-' + code; return [...cards.values()].find(c => c.code === code);
    };
    if (req.method === 'GET') { const c = find(url.searchParams.get('code')); return json(res, c ? 200 : 404, c ? publicCard(c) : { error: 'No card with that code or number.' }), true; }
    body(req, 1024, b => {
      const c = b && find(b.code); if (!c) return json(res, 404, { error: 'No card with that code or number.' });
      if (b.action === 'stamp') {
        const r = rules(); let n;
        if (!r.on) return json(res, 409, { error: 'The Refill Card is paused in the admin panel. A free drink already earned can still be given.' });
        if (r.earn === 'spend' && b.amount != null) {   // the bar types the bill, the rules turn it into stamps
          const amount = Number(b.amount); if (!(amount > 0 && amount < 1e6)) return json(res, 400, { error: 'Type the bill amount in EGP.' });
          n = capped(Math.floor(amount / r.per)); if (!n) return json(res, 409, { error: `No stamp yet: one stamp for every ${r.per} EGP.` });
        } else n = capped(Math.max(1, Math.min(10, Math.trunc(Number(b.n) || 1))));
        stamp(c, n, 'bar'); return json(res, 200, { ...publicCard(c), added: n });
      }
      if (b.action === 'redeem') { if (!redeem(c, 'bar')) return json(res, 409, { error: 'Not enough stamps yet.' }); return json(res, 200, { ...publicCard(c), redeemed: true }); }
      json(res, 400, { error: 'Unknown action' });
    });
    return true;
  }
  return false;
}

/* hooks from the orders module */
function attach(orders) {
  O = orders;
  orders.on('change', o => {
    if (o.passToken) push('o-' + o.id);
    if (o.status === 'refunded' && o.stampsGiven > 0 && o.cardId) {   // a refunded order gives its stamps back
      const c = cards.get(o.cardId), n = c ? Math.min(c.stamps, o.stampsGiven) : 0; o.stampsGiven = 0; O.save();
      if (n) { c.stamps -= n; c.total = Math.max(0, (c.total || 0) - n); c.updatedAt = new Date().toISOString(); c.history.push({ at: c.updatedAt, d: -n, by: 'refund ' + o.id }); c.history = c.history.slice(-100); saveCards(); push('c-' + c.id); }
    }
  });
  orders.on('paid', o => {   // online orders stamp the card they were placed with
    if (o.cardId && !o.stamped && rules().on) { const c = cards.get(o.cardId); if (c) { const n = earned(o); o.stamped = true; o.stampsGiven = n; O.save(); if (n) stamp(c, n, 'order ' + o.id); } }
  });
}
const verifyCard = (id, token) => !!cardFor(id, token);
const orderCardInfo = o => {   // a card reached through the order's number is not shown on the order page: it lives on another phone
  const c = o.cardId && cards.get(o.cardId), added = o.stamped ? given(o) : earned(o);
  return c && !o.cardByPhone ? { stamped: !!o.stamped, added, card: publicCard(c) } : { stamped: !!(c && o.stamped), added, byPhone: !!(c && o.cardByPhone) };
};

/* for /admin: every card, and a correction made by the owner */
const adminRow = c => ({ id: c.id, code: c.code, name: c.name, phone: c.phone || '', stamps: c.stamps, have: free(c) ? N() : left(c), free: free(c), total: c.total || 0, redeemed: c.redeemed || 0,
  createdAt: c.createdAt, updatedAt: c.updatedAt || c.createdAt });
const adminCards = () => [...cards.values()].map(adminRow);
const adminCardDetail = id => { const c = cards.get(String(id || '')); return c ? { ...adminRow(c), inWallet: Object.values(reg.devices).some(d => d.serials['c-' + c.id]), history: (c.history || []).slice(-40).reverse() } : null; };
/* The owner changed the rules. With a new stamp count, every free drink already earned stays earned and the stamps
   towards the next one are kept as they are; then every card in an iPhone's Wallet is told to fetch its new face. */
function rulesChanged(was) {
  const n = N();
  if (was && was !== n) {
    const at = new Date().toISOString();
    for (const c of cards.values()) {
      const to = Math.floor(c.stamps / was) * n + c.stamps % was;
      if (to !== c.stamps) { c.history.push({ at, d: to - c.stamps, by: 'rules' }); c.history = c.history.slice(-100); c.stamps = to; }
    }
    saveCards();
  }
  new Set(Object.values(reg.devices).flatMap(d => Object.keys(d.serials)).filter(s => s.startsWith('c-') && cards.has(s.slice(2)))).forEach(push);
}
function adminCard(id, action, b) {
  const c = cards.get(String(id || '')); if (!c) return null;
  if (action === 'set') {   // the owner corrects a card: its name, its stamps
    const name = b.name == null ? c.name : String(b.name).replace(/[\u0000-\u001f<>]/g, ' ').trim().slice(0, 40), to = b.stamps == null ? c.stamps : Number(b.stamps);
    if (name.length < 2) throw store.fail('A card needs a name of at least two letters.');
    if (!Number.isInteger(to) || to < 0 || to > 999) throw store.fail('Stamps must be a whole number from 0 to 999.');
    const phone = b.phone == null ? c.phone || '' : String(b.phone).trim() ? phoneOf(b.phone) : '', had = c.phone || '';
    if (b.phone != null && String(b.phone).trim() && !phone) throw store.fail('That is not a mobile number. Write it like 010 1234 5678.');
    if (phone && phone !== had && byPhone(phone)) throw store.fail('Another card already has this number: ' + byPhone(phone).name + ', ' + byPhone(phone).code + '.');
    const d = to - c.stamps, was = c.name; if (!d && name === was && phone === had) return { card: c, lines: [] };
    c.name = name; c.phone = phone; c.stamps = to; c.total = Math.max(0, (c.total || 0) + d); c.updatedAt = new Date().toISOString();
    if (d) { c.history.push({ at: c.updatedAt, d, by: 'admin' }); c.history = c.history.slice(-100); }
    saveCards(); push('c-' + c.id);
    return { card: c, lines: [name !== was && `renamed ${was} → ${name}`, phone !== had && (phone ? 'mobile number changed' : 'mobile number removed'), d && `stamps set to ${to} (${d > 0 ? '+' : ''}${d})`].filter(Boolean) };
  }
  if (action === 'remove') {
    cards.delete(c.id); saveCards();
    for (const [lib, d] of Object.entries(reg.devices)) if (d.serials['c-' + c.id]) { delete d.serials['c-' + c.id]; if (!Object.keys(d.serials).length) delete reg.devices[lib]; }
    delete reg.updated['c-' + c.id]; saveReg(); return c;
  }
  if (action === 'stamp') stamp(c, 1, 'admin');
  else if (action === 'unstamp') { if (c.stamps < 1) return false; c.stamps -= 1; c.total = Math.max(0, (c.total || 0) - 1); c.updatedAt = new Date().toISOString(); c.history.push({ at: c.updatedAt, d: -1, by: 'admin' }); saveCards(); push('c-' + c.id); }
  else if (action === 'redeem') { if (!redeem(c, 'admin')) return false; }
  else return null;
  return c;
}
/* for the till (till.js): the card behind a mobile number, a free drink taken or given back, a new card at the bar */
const till = {
  phoneOf, free, find: p => byPhone(phoneOf(p)) || null, byId: id => cards.get(String(id || '')) || null,
  brief: c => ({ id: c.id, code: c.code, name: c.name, phone: c.phone || '', stamps: c.stamps, have: free(c) ? N() : left(c), free: free(c), of: N(), on: rules().on }),
  redeem(c, n, by) { let k = 0; while (k < n && redeem(c, by)) k++; return k; },
  unredeem(id, n, by) {
    const c = cards.get(String(id || '')); if (!c || !(n > 0)) return;
    const d = n * N(); c.stamps += d; c.redeemed = Math.max(0, (c.redeemed || 0) - n); c.updatedAt = new Date().toISOString();
    c.history.push({ at: c.updatedAt, d, by }); c.history = c.history.slice(-100); saveCards(); push('c-' + c.id);
  },
  start(name, phone) {
    if (!rules().on) throw store.fail('The Refill Card is paused, so no new cards for now.');
    const p = phoneOf(phone), n = String(name || '').replace(/[\u0000-\u001f\u007f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 40);
    if (n.length < 2) throw store.fail('Add the customer’s first name.');
    if (!p) throw store.fail('Add a mobile number like 01xxxxxxxxx.');
    if (byPhone(p)) throw store.fail('This number already has a Refill Card.');
    return createCard(n, p);
  },
};
module.exports = { handle, attach, enabled, verifyCard, orderCardInfo, adminCards, adminCard, adminCardDetail, rulesChanged, earned, till, _test: { zip, crc32, orderPass, cardPass, createCard, phoneOf, W } };
