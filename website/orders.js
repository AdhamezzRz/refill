/* REFILL online ordering: pay with Kashier, pick up at the bar.
   Zero dependencies. The menu and prices come from the live menu (store.js, edited at /admin); the browser never sets a price.

   Flow
     1. POST /api/checkout          the cart is checked against the menu, an order is saved as "pending",
                                    and the customer is sent to Kashier's hosted payment page.
     2. GET  /pay/return            Kashier sends the customer back. The signature is checked with the
                                    Payment API Key; a valid SUCCESS marks the order "paid".
     3. POST /api/kashier/webhook   Kashier's server-to-server confirmation (same result, in case the
                                    customer closes the tab before step 2). Signature checked too.
     4. /pickup?id=…                the customer's live order status. /bar is the staff screen.

   Settings (environment variables, or website/.env locally):
     KASHIER_MID       Merchant ID, e.g. MID-12345-678 (Kashier dashboard, under your name at the top)
     KASHIER_API_KEY   Payment API Key for this business (Kashier dashboard → Integrations / API keys)
     KASHIER_MODE      test or live. Test and live have different API keys.
     SITE_URL          public address, e.g. https://refillcoffee.com (used for the return link)
     STAFF_KEY         passphrase for the /bar screen
     ORDERS_BEFORE_OPENING  true to accept live orders outside opening hours (for a real test order); also a switch in /admin
   Whether the café has opened, the opening hours and "pause ordering" are settings in /admin (store.js). */
'use strict';
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const store = require('./store');
const offers = require('./offers');

const ROOT = __dirname;
const env = k => String(process.env[k] || '').trim();
const K = {
  mid: env('KASHIER_MID'), key: env('KASHIER_API_KEY'),
  mode: /^live$/i.test(env('KASHIER_MODE')) ? 'live' : 'test',
  site: env('SITE_URL').replace(/\/+$/, ''), staff: env('STAFF_KEY'),
  base: 'https://checkout.kashier.io/',
};
const CURRENCY = 'EGP';
const listeners = {};
const on = (ev, fn) => (listeners[ev] = listeners[ev] || []).push(fn);
const emit = (ev, o) => (listeners[ev] || []).forEach(fn => { try { fn(o); } catch (e) { console.error('[orders] ' + ev + ' hook: ' + e.message); } });
let wallet = null;   // connected by server.js

/* ---------- the menu: the live copy the owner edits at /admin ---------- */
const unitPrice = store.unitPrice;
const hasPrices = () => store.items().some(({ it }) => unitPrice(it, (it.serve || ['hot'])[0], 0) != null);
const configured = () => !!(K.mid && K.key);
const enabled = () => configured() && hasPrices();

/* ---------- orders, kept in data/orders.json ---------- */
const DATA = store.DATA, FILE = path.join(DATA, 'orders.json');
let orders = new Map();
try { for (const o of JSON.parse(fs.readFileSync(FILE, 'utf8'))) orders.set(o.id, o); } catch (e) { /* first run */ }
let saveT = null;
function save() {
  clearTimeout(saveT);
  saveT = setTimeout(() => {
    try {
      fs.mkdirSync(DATA, { recursive: true });
      // keep every real order (up to 20,000); unpaid and failed attempts are dropped after two weeks
      const cut = new Date(Date.now() - 14 * 864e5).toISOString();
      const list = [...orders.values()].filter(o => (o.status !== 'pending' && o.status !== 'failed') || o.createdAt > cut)
        .sort((a, b) => a.createdAt.localeCompare(b.createdAt)).slice(-20000);
      orders = new Map(list.map(o => [o.id, o]));
      fs.writeFileSync(FILE + '.tmp', JSON.stringify(list)); fs.renameSync(FILE + '.tmp', FILE);
    } catch (e) { console.error('[orders] save failed: ' + e.message); }
  }, 150);
}

/* ---------- helpers ---------- */
const cairo = (d = new Date()) => {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false })
    .formatToParts(d).map(p => [p.type, p.value]));
  return { day: `${parts.year}-${parts.month}-${parts.day}`, minutes: (+parts.hour % 24) * 60 + +parts.minute };
};
const hmac = s => crypto.createHmac('sha256', K.key).update(s, 'utf8').digest('hex');
const same = (a, b) => { a = Buffer.from(String(a || '').toLowerCase()); b = Buffer.from(String(b || '').toLowerCase()); return a.length === b.length && a.length > 0 && crypto.timingSafeEqual(a, b); };
const money = n => (Math.round(n * 100) / 100).toFixed(2);
const clean = (s, max) => String(s == null ? '' : s).replace(/[\u0000-\u001f\u007f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
const HEAD = { 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'no-store', 'Referrer-Policy': 'strict-origin-when-cross-origin' };
const json = (res, status, obj) => { res.writeHead(status, { ...HEAD, 'Content-Type': 'application/json; charset=utf-8' }); res.end(JSON.stringify(obj)); };
const redirect = (res, to) => { res.writeHead(302, { ...HEAD, Location: to }); res.end(); };
function body(req, limit, cb) {
  let size = 0; const chunks = [];
  req.on('data', c => { size += c.length; if (size > limit) req.destroy(); else chunks.push(c); });
  req.on('end', () => cb(Buffer.concat(chunks).toString('utf8')));
}
function siteOf(req) {
  if (K.site) return K.site;
  const proto = String(req.headers['x-forwarded-proto'] || 'http').split(',')[0].trim();
  return `${proto === 'https' ? 'https' : 'http'}://${String(req.headers.host || 'localhost')}`;
}
const hits = new Map();
function limited(req, max) {
  const ip = String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',')[0].trim();
  const now = Date.now(), list = (hits.get(ip) || []).filter(t => now - t < 10 * 60 * 1000);
  list.push(now); hits.set(ip, list); if (hits.size > 5000) hits.clear();
  return list.length > max;
}
const label = l => [l.temp === 'iced' && l.both ? 'Iced ' + l.name : l.name, l.option, ...(l.extras || []).map(x => '+ ' + x.name), l.note ? '“' + l.note + '”' : ''].filter(Boolean).join(' · ');
/* what one unit is charged: the item with VAT, plus each extra with VAT, every part rounded to a whole pound */
const charged = l => store.withVat(l.base != null ? l.base : l.unit) + (l.extras || []).reduce((s, x) => s + store.withVat(x.price), 0);
function publicOrder(o) {
  return { id: o.id, no: o.no, status: o.status, createdAt: o.createdAt, paidAt: o.paidAt || null, readyAt: o.readyAt || null,
    name: o.name.split(' ')[0], pickup: o.pickup, table: o.table, total: o.total, subtotal: o.subtotal != null ? o.subtotal : o.total, vatRate: o.vatRate || 0, currency: o.currency, mode: o.mode,
    vat: o.discount || (o.charges && o.charges.length && o.gross != null) ? r2(o.gross - o.subtotal) : o.vat || 0, discounts: (o.discounts || []).map(d => ({ name: d.name, amount: d.amount })),   // with a discount or a delivery fee, the VAT line is the one on the items, so the lines add up
    charges: (o.charges || []).map(c => ({ name: c.name, amount: c.amount })), ...(o.type === 'delivery' ? { type: 'delivery', zone: o.zone || '', address: o.address || '' } : {}),
    items: o.items.map(l => ({ label: label(l), qty: l.qty, unit: l.unit })),
    wallet: !!(wallet && wallet.enabled()), stamps: wallet ? wallet.orderCardInfo(o) : null };
}

/* ---------- the cart, checked against the live menu: order lines, or a message for the customer ---------- */
const r2 = n => Math.round(n * 100) / 100;
function buildLines(raw, max = 30) {
  const fail = store.fail, items = [];
  for (const l of Array.isArray(raw) ? raw.slice(0, max) : []) {
    const found = store.item(l && l.id), it = found && found.it;
    if (!it || it.hidden) throw fail('Something in your order is no longer on the menu.');
    if ((it.tags || []).includes('soon')) throw fail(`${it.name} is not served yet.`);
    if (it.soldOut) throw fail(`${it.name} just sold out. Please take it out of your order.`);
    const qty = Math.trunc(Number(l.qty));
    if (!(qty >= 1 && qty <= 20)) throw fail('Quantities go from 1 to 20.');
    const opt = it.options ? Math.trunc(Number(l.opt) || 0) : 0;
    if (it.options && !(opt >= 0 && opt < it.options.length)) throw fail('Please pick a flavour again.');
    const temp = it.serve ? (it.serve.includes(l.temp) ? l.temp : it.serve[0]) : null;
    const base = unitPrice(it, temp, opt);
    if (base == null || !(base > 0)) throw fail(`${it.name} has no price yet, so it cannot be ordered.`);
    // extras: only the ones offered with this item right now, at the menu's price, in the menu's order
    const asked = new Set((Array.isArray(l.extras) ? l.extras : []).slice(0, 20).map(String)), offered = store.extrasFor(it, found.group);
    const extras = offered.filter(x => asked.has(x.id)).map(x => ({ id: x.id, name: x.name, ar: x.ar, price: x.price }));
    if (extras.length !== asked.size) throw fail(`An extra on ${it.name} is no longer offered. Take it out of your order and add it again.`);
    const line = { id: it.id, name: it.name, ar: it.ar, temp, both: !!(it.serve && it.serve.length > 1), option: it.options ? it.options[opt][0] : '', opt, qty,
      unit: r2(base + extras.reduce((s, x) => s + x.price, 0)), sec: found.section.title, grp: found.group.title, sid: found.section.id, gid: found.group.id, menuBase: base };
    if (extras.length) { line.base = base; line.extras = extras; }
    items.push(line);
  }
  if (!items.length) throw fail('Your order is empty.');
  return items;
}
/* The prices: happy hours, the best promotion, a coupon, the cashier's discount (offers.js). Fills in the lines, returns the totals.
   A line keeps: unit (menu price with extras, without VAT, as charged), each (one unit with VAT), was / wasEach / event when a happy hour changed it,
   off (its share of the discounts) and free (units given as a Refill Card's free drink). */
function priceLines(items, opt) {
  const q = offers.quote(items, opt), stop = q.lines.findIndex(x => x.blocked);
  if (stop > -1) throw store.fail(`${items[stop].name} is only served at certain times (${q.lines[stop].blocked.when}). Please take it out of your order.`);
  items.forEach((l, i) => {
    const x = q.lines[i], extras = l.extras || [];
    if (x.event) { l.was = l.menuBase; l.wasEach = x.wasEach; l.event = x.event; l.eventId = x.eventId; }
    if (x.event || extras.length) l.base = x.base;
    l.unit = r2(x.base + extras.reduce((s, e) => s + e.price, 0)); l.each = x.each;
    if (x.off) l.off = x.off;
    if (x.free) l.free = x.free;
    delete l.menuBase;
  });
  return { subtotal: q.subtotal, gross: q.gross, discounts: q.discounts, discount: q.discount, total: q.total, vat: q.vat, couponNote: q.couponNote };
}

/* ---------- 1. checkout ---------- */
function checkout(req, res) {
  if (limited(req, 20)) return json(res, 429, { error: 'Too many tries. Give it a few minutes.' });
  if (!enabled()) return json(res, 503, { error: 'Online ordering is not switched on yet.' });
  body(req, 16384, raw => {
    let b; try { b = JSON.parse(raw); } catch (e) { return json(res, 400, { error: 'Bad request' }); }
    const now = cairo(), set = store.settings(), h = set.hours, early = set.anyHour;
    const hm = m => String(Math.floor(m / 60) % 24).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
    if (set.paused) return json(res, 409, { error: set.pausedNote || 'Online ordering is paused for a moment. Please order at the bar.' });
    if (K.mode === 'live' && !set.launched && !early) return json(res, 409, { error: 'We are not open yet. Ordering starts on opening day.' });
    if (K.mode === 'live' && !early && (now.minutes < h.open || now.minutes >= h.close - 15)) return json(res, 409, { error: `The bar is closed right now. See you from ${hm(h.open)}.` });

    let items; try { items = buildLines(b.items); } catch (e) { if (!e.user) console.error('[order] ' + e.stack); return json(res, e.user ? 400 : 500, { error: e.user ? e.message : 'Something went wrong. Try again.' }); }

    const name = clean(b.name, 60), phone = String(b.phone || '').replace(/[^\d+]/g, '').slice(0, 16), note = clean(b.note, 240);
    const table = /^\d{1,3}$/.test(String(b.table || '')) ? String(b.table) : '';
    /* delivery (only when the owner offers it: /admin → Till → Setup). The zone and its fee are the server's, never the page's. */
    const deliver = !table && String(b.type || '') === 'delivery', offer = deliver ? delivery() : null;
    let zone = null, address = '';
    if (deliver) {
      if (!offer) return json(res, 409, { error: 'We are not delivering right now. Choose pick-up instead.', delivery: null });
      zone = offer.zones.find(z => z.id === String(b.zone || ''));
      if (!zone) return json(res, 409, { error: 'Choose your area for the delivery.', delivery: offer });
      address = clean(b.address, 160);
      if (address.length < 8) return json(res, 400, { error: 'Add the address: street, building number, floor and flat.' });
    }
    const pickup = table ? 'table' : deliver ? 'asap' : (['asap', '15', '30', '45', '60'].includes(String(b.pickup)) ? String(b.pickup) : 'asap');
    if (name.length < 2) return json(res, 400, { error: 'Add your name so we can call it out.' });
    if (!/^(\+?20|0)?1[0125]\d{8}$/.test(phone)) return json(res, 400, { error: 'Add a mobile number like 01xxxxxxxxx.' });

    // menu prices are without VAT: each unit is charged with VAT, rounded to a whole pound. Then the offers: the sum the bag showed, done again here.
    let sums, code = '';
    try {
      const c = b.coupon ? offers.coupon(b.coupon, phone, 'online') : null;
      sums = priceLines(items, { channel: 'online', coupon: c });
      if (c && sums.discounts.some(d => d.kind === 'coupon')) code = c.code;
    } catch (e) { if (!e.user) console.error('[order] ' + e.stack); return json(res, e.user ? 400 : 500, { error: e.user ? e.message : 'Something went wrong. Try again.', coupon: !!(e.user && b.coupon) }); }
    // offers and coupons are on the items only; the delivery fee is added after them, and the smallest order is what the items come to
    if (zone && zone.min && sums.total < zone.min) return json(res, 400, { error: `Delivery to ${zone.name} starts at ${zone.min} EGP. Add ${r2(zone.min - sums.total)} EGP more, or choose pick-up.`, delivery: offer });
    const charges = zone && zone.fee ? [{ kind: 'delivery', name: 'Delivery · ' + zone.name, amount: zone.fee }] : [];
    const vatRate = store.vat(), subtotal = sums.subtotal, total = r2(sums.total + charges.reduce((s, c) => s + c.amount, 0));
    const vat = charges.length ? r2(total * vatRate / (100 + vatRate)) : sums.vat;   // the fee is charged with VAT in it, as at the till
    // the bag says what it expects to pay; when a price or an offer changed since the page loaded, it gets the new rules instead of a surprise
    if (b.expect != null && Math.abs(Number(b.expect) - total) > 0.005) return json(res, 409, { error: 'A price or an offer changed just now. Check the new total, then pay.', total, offers: offers.publicRules('online'), now: Date.now(), delivery: delivery() });
    if (total > 20000) return json(res, 400, { error: 'For orders this big, please call us.' });
    const today = [...orders.values()].filter(o => o.day === now.day && o.status !== 'pending' && o.status !== 'failed').length;
    const id = 'RF' + Date.now().toString(36).toUpperCase() + crypto.randomBytes(2).toString('hex').toUpperCase();
    const card = b.card && wallet && wallet.verifyCard(b.card.id, b.card.token) ? String(b.card.id) : null;
    const o = { id, token: crypto.randomBytes(16).toString('hex'), day: now.day, cardId: card, no: null, provisional: String(today + 1).padStart(3, '0'),
      createdAt: new Date().toISOString(), status: 'pending', channel: 'online', name, phone, note, table, pickup, items, subtotal, vat, vatRate, total, currency: CURRENCY, mode: K.mode };
    if (sums.discount) { o.gross = sums.gross; o.discount = sums.discount; o.discounts = sums.discounts; if (code) o.coupon = code; }
    if (deliver) { o.type = 'delivery'; o.zone = zone.name; o.address = address; o.gross = sums.gross; if (charges.length) o.charges = charges; }
    orders.set(id, o); save();
    if (!(total > 0)) {   // an offer made it free: nothing to pay, so it goes straight to the bar
      settle(id, true, { via: 'free' }, 'free');
      return json(res, 200, { id, token: o.token, url: '/pickup?id=' + encodeURIComponent(id) });
    }

    const amount = money(total), site = siteOf(req);
    const q = new URLSearchParams({
      merchantId: K.mid, orderId: id, amount, currency: CURRENCY,
      hash: hmac(`/?payment=${K.mid}.${id}.${amount}.${CURRENCY}`),
      mode: K.mode, merchantRedirect: site + '/pay/return', serverWebhook: site + '/api/kashier/webhook',
      failureRedirect: 'true', redirectMethod: 'get', allowedMethods: 'card,wallet', display: 'en',
      brandColor: 'rgba(53, 35, 23, 1)', metaData: JSON.stringify({ source: 'refill-website', order: id }),
    });
    console.log(`[order] ${id} created · ${items.length} lines · ${amount} ${CURRENCY} · ${K.mode}`);
    json(res, 200, { id, token: o.token, url: K.base + '?' + q.toString() });
  });
}

/* ---------- marking an order paid (from the redirect or the webhook) ---------- */
function settle(merchantOrderId, ok, info, via) {
  const o = orders.get(String(merchantOrderId || ''));
  if (!o) { console.warn(`[order] ${via}: unknown order ${merchantOrderId}`); return null; }
  if (ok && info.amount != null && Math.abs(Number(info.amount) - o.total) > 0.005) {
    console.error(`[order] ${o.id} ${via}: amount mismatch (${info.amount} vs ${o.total}). Not marked paid.`); return o;
  }
  if (ok && (o.status === 'pending' || o.status === 'failed')) {
    o.status = 'paid'; o.paidAt = new Date().toISOString();
    o.no = String([...orders.values()].filter(x => x.day === o.day && x.no).length + 1).padStart(3, '0');
    console.log(`[order] ${o.id} PAID via ${via} · #${o.no}`);
    save(); emit('paid', o); emit('change', o);
  } else if (!ok && o.status === 'pending') { o.status = 'failed'; console.log(`[order] ${o.id} payment failed via ${via}`); }
  o.kashier = { ...(o.kashier || {}), ...Object.fromEntries(Object.entries(info).filter(([, v]) => v != null && v !== '')) };
  save(); return o;
}

/* ---------- 2. Kashier sends the customer back ---------- */
const REDIRECT_KEYS = ['paymentStatus', 'cardDataToken', 'maskedCard', 'merchantOrderId', 'orderId', 'cardBrand', 'orderReference', 'transactionId', 'amount', 'currency'];
function redirectSignatureOk(q) {
  const s = REDIRECT_KEYS.map(k => `${k}=${q.has(k) ? q.get(k) : 'null'}`).join('&');
  return same(hmac(s), q.get('signature'));
}
function payReturn(req, res, url) {
  const q = url.searchParams, id = q.get('merchantOrderId') || '';
  if (!configured()) return redirect(res, '/menu');
  if (!redirectSignatureOk(q)) {
    console.warn(`[order] ${id}: redirect signature did not match; waiting for the webhook`);
    return redirect(res, '/pickup?id=' + encodeURIComponent(id));
  }
  if (q.get('mode') && q.get('mode') !== K.mode) console.warn(`[order] ${id}: redirect mode ${q.get('mode')} but site is in ${K.mode}`);
  settle(id, q.get('paymentStatus') === 'SUCCESS', { transactionId: q.get('transactionId'), kashierOrderId: q.get('orderId'),
    maskedCard: q.get('maskedCard'), cardBrand: q.get('cardBrand'), amount: q.get('amount'), via: 'redirect' }, 'redirect');
  redirect(res, '/pickup?id=' + encodeURIComponent(id));
}

/* ---------- 3. Kashier's server-to-server webhook ---------- */
function webhookSignatureOk(data, sig) {
  if (!data || !Array.isArray(data.signatureKeys)) return false;
  const s = [...data.signatureKeys].sort().map(k => `${k}=${encodeURIComponent(data[k] == null ? '' : String(data[k]))}`).join('&');
  return same(hmac(s), sig);
}
function webhook(req, res) {
  body(req, 65536, raw => {
    let b; try { b = JSON.parse(raw); } catch (e) { res.writeHead(400, HEAD); return res.end(); }
    const d = b && b.data;
    if (!configured() || !webhookSignatureOk(d, req.headers['x-kashier-signature'])) {
      console.warn('[order] webhook rejected: bad signature'); res.writeHead(401, HEAD); return res.end();
    }
    if (b.event === 'pay' || b.event === 'authorize' || b.event === 'capture') {
      if (d.status === 'SUCCESS' || d.status === 'FAILURE') settle(d.merchantOrderId, d.status === 'SUCCESS',
        { transactionId: d.transactionId, kashierOrderId: d.kashierOrderId, method: d.method, amount: d.amount }, 'webhook');
    } else if (b.event === 'refund' || b.event === 'void' || b.event === 'reversal') {
      const o = orders.get(String(d.merchantOrderId || ''));
      if (o && d.status === 'SUCCESS') { o.status = 'refunded'; save(); emit('change', o); console.log(`[order] ${o.id} ${b.event}`); }
    }
    res.writeHead(200, HEAD); res.end();
  });
}

/* ---------- 4. order status (customer) and the bar screen (staff) ---------- */
function status(req, res, url) {
  const o = orders.get(url.searchParams.get('id') || '');
  if (!o || !same(o.token, url.searchParams.get('t'))) return json(res, 404, { error: 'Order not found on this phone.' });
  json(res, 200, publicOrder(o));
}
const staffOk = req => K.staff.length >= 6 && same(crypto.createHash('sha256').update(K.staff).digest('hex'), crypto.createHash('sha256').update(String(req.headers['x-staff-key'] || '')).digest('hex'));
function bar(req, res) {
  if (!staffOk(req)) return json(res, 401, { error: 'Wrong staff key.' });
  const day = cairo().day;
  const list = [...orders.values()].filter(o => o.day === day && ['paid', 'ready', 'collected'].includes(o.status) && (o.channel !== 'till' || o.bar))   // a till order shows here only when the till sends its orders to the bar
    .sort((a, b) => (a.paidAt || '').localeCompare(b.paidAt || ''))
    .map(o => ({ ...publicOrder(o), name: o.name || (o.channel === 'till' ? 'Till order' : ''), phone: o.phone, note: o.note, items: o.items.map(l => ({ label: label(l), qty: l.qty })),
      ...(o.type === 'delivery' ? { type: 'delivery', zone: o.zone || '', address: o.address || '' } : {}) }));
  json(res, 200, { mode: K.mode, orders: list });
}
function barUpdate(req, res) {
  if (!staffOk(req)) return json(res, 401, { error: 'Wrong staff key.' });
  body(req, 2048, raw => {
    let b; try { b = JSON.parse(raw); } catch (e) { return json(res, 400, { error: 'Bad request' }); }
    const o = orders.get(String(b.id || '')), to = String(b.status || '');
    const allowed = { paid: ['ready'], ready: ['collected', 'paid'], collected: ['ready'] };
    if (!o || !(allowed[o.status] || []).includes(to)) return json(res, 400, { error: 'Cannot change that order.' });
    o.status = to; if (to === 'ready') o.readyAt = new Date().toISOString(); save(); emit('change', o);
    json(res, 200, { ok: true });
  });
}

/* ---------- router: returns true when it handled the request ---------- */
function handle(req, res, p, url) {
  if (p === '/api/checkout') { if (req.method !== 'POST') return json(res, 405, { error: 'POST only' }), true; checkout(req, res); return true; }
  if (p === '/api/kashier/webhook') { if (req.method !== 'POST') { res.writeHead(405, HEAD); res.end(); return true; } webhook(req, res); return true; }
  if (p === '/pay/return') { payReturn(req, res, url); return true; }
  if (p === '/api/order') { status(req, res, url); return true; }
  if (p === '/api/bar/orders') { if (req.method === 'POST') barUpdate(req, res); else bar(req, res); return true; }
  return false;
}
/* delivery on the website: till.js owns the zones and the switch, and hands them over through setDelivery. null = not offered */
let deliveryOffer = () => null;
const setDelivery = fn => { deliveryOffer = fn; };
function delivery() { try { return deliveryOffer() || null; } catch (e) { console.error('[order] delivery zones: ' + e.message); return null; } }
const publicConfig = () => { const set = store.settings(); return { ordering: enabled() && !set.paused, payMode: K.mode, paused: set.paused, pausedNote: set.paused ? set.pausedNote : '', delivery: delivery() }; };
/* for /admin: every order, and a status change made by the owner */
const ADMIN_MOVES = { paid: ['ready', 'collected', 'refunded'], ready: ['paid', 'collected', 'refunded'], collected: ['ready', 'refunded'], refunded: ['collected'] };
function adminSet(id, to) {
  const o = orders.get(String(id || ''));
  if (!o || !(ADMIN_MOVES[o.status] || []).includes(to)) return null;
  if (to === 'refunded') o.refundedAt = new Date().toISOString(); else delete o.refundedAt;
  o.status = to; if (to === 'ready' && !o.readyAt) o.readyAt = new Date().toISOString();
  save(); emit('change', o); return o;
}
const connect = w => { wallet = w; };
/* an order taken and paid at the till (till.js): it gets the day's next number and everything that listens hears about it */
function add(o) {
  o.no = String([...orders.values()].filter(x => x.day === o.day && x.no).length + 1).padStart(3, '0');
  orders.set(o.id, o); save(); emit('paid', o); emit('change', o); return o;
}

module.exports = { handle, publicConfig, on, connect, setDelivery, staffOk, label, save, add, buildLines, priceLines, charged, get: id => orders.get(String(id || '')),
  all: () => [...orders.values()], adminSet, cairo, mode: () => K.mode, status: () => ({ configured: configured(), prices: hasPrices(), mode: K.mode, site: K.site, staffKey: K.staff.length >= 6 }),
  _test: { hmac, redirectSignatureOk, webhookSignatureOk, unitPrice, K } };
