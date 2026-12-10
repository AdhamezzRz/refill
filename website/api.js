/* REFILL · the API: for the accountant's spreadsheet, a delivery partner, a dashboard, anything that is not this website.
   Zero dependencies. Kept in data/api.json.

   Keys
     - Made in /admin → API by someone with the "api" permission. A key looks like rk_live_… and is shown once:
       only its SHA-256 hash is kept, with the first characters so the owner can tell keys apart.
     - A key carries scopes (orders, menu, customers, stock, sales). Nobody can give a key a scope for something
       they cannot open in the panel themselves.
     - Everything under /api/v1/ is read-only and answers JSON. Errors are always { error: { code, message } }.
     - 120 requests a minute for each key. Wrong keys are counted for each address and slowed down.
     - Never in an answer: order tokens, card tokens, gift card codes, password hashes, the payment provider's payload
       (only its transaction id, the card brand and the method).

   Webhooks
     - The owner gives an https address and chooses events. Each delivery is a POST of { id, event, created, data },
       signed with the webhook's own secret: X-Refill-Signature: t=<unix seconds>,v1=<hex HMAC-SHA256 of "t.body">.
     - Up to 4 tries (at once, then after 5 seconds, 30 seconds, 2 minutes), 8 seconds each. Redirects are not followed.
     - The address is looked up first and refused when it points inside: loopback, private, link-local, metadata.
       The connection is then made to that same looked-up address, so a second lookup cannot swap it.
     - After 10 deliveries in a row that failed, the webhook is switched off and the activity log says so.
     - A delivery never holds an order up: everything is queued, and nothing here can throw into a sale. */
'use strict';
const crypto = require('crypto'), https = require('https'), http = require('http'), dns = require('dns'), net = require('net');
const store = require('./store');
const accounts = require('./accounts');

const FILE = 'api.json', fail = store.fail;
let orders = null, till = null, stock = null, customers = null;

const RATE = 120;                       // requests a minute, for each key
const TRIES = 4, TIMEOUT = 8000, MAX_FAILS = 10, MAX_KEYS = 20, MAX_HOOKS = 10;
/* test-only switches, off unless set: a local receiver (http, any port, loopback) and shorter waits between tries */
const ALLOW_LOCAL = process.env.API_HOOKS_ALLOW_LOCAL === '1';
const BACKOFF = (() => { const l = String(process.env.API_HOOKS_BACKOFF || '').split(',').map(Number).filter(n => n >= 10 && n <= 600000); return l.length === TRIES - 1 ? l : [5000, 30000, 120000]; })();
const CORS = String(process.env.API_CORS_ORIGINS || '').split(',').map(s => s.trim()).filter(s => /^https?:\/\/[^\s/]+$/.test(s));

/* [id, name, what it opens, the panel permission its maker needs] */
const SCOPES = [
  ['orders', 'Orders', 'Every order with its items, totals, payments and status. Phone numbers and addresses only together with Customers.', 'orders'],
  ['menu', 'Menu', 'The published menu: items, prices with and without VAT, what is sold out.', null],
  ['customers', 'Customers', 'The customer list with mobile numbers, order counts and spending.', 'customers'],
  ['stock', 'Stock', 'Stock items with quantities, costs and what is running low.', 'stock'],
  ['sales', 'Shifts and sales', 'Till shifts with their Z summary, and sales totals for any dates.', 'reports'],
];
const EVENTS = [
  ['order.paid', 'An order is paid', 'Website and till. For the website, this is the moment the payment is confirmed.', 'orders'],
  ['order.ready', 'An order is ready', 'Marked ready on the bar screen or in the panel.', 'orders'],
  ['order.collected', 'An order is collected', 'Marked collected or delivered on the bar screen or in the panel. A till order handed over at once only sends order.paid, with the status collected.', 'orders'],
  ['order.refunded', 'An order is refunded', 'At the till, in the panel, or by the payment provider.', 'orders'],
  ['shift.closed', 'A shift is closed', 'With the Z summary and the cash count.', 'reports'],
  ['stock.low', 'A stock item runs low', 'When an item goes from above its low level to at or under it.', 'stock'],
  ['giftcard.sold', 'A gift card is sold', 'At the till. The amount and how it was paid, never the code.', 'shifts'],
];
const SCOPE_IDS = SCOPES.map(s => s[0]), EVENT_IDS = EVENTS.map(e => e[0]);

const str = (s, max) => String(s == null ? '' : s).replace(/[\u0000-\u001f\u007f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
const r2 = n => Math.round(n * 100) / 100;
const iso = () => new Date().toISOString();
const sha = s => crypto.createHash('sha256').update(String(s), 'utf8').digest('hex');
const rid = (p, n = 8) => p + crypto.randomBytes(n).toString('hex');
const B62 = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
function token(len) { let out = ''; while (out.length < len) for (const b of crypto.randomBytes(len * 2)) { if (b < 248 && out.length < len) out += B62[b % 62]; } return out; }
const isDay = s => /^\d{4}-\d{2}-\d{2}$/.test(String(s || '')) && !isNaN(Date.parse(s + 'T12:00:00Z'));

let db = store.read(FILE, null);
if (!db || typeof db !== 'object') db = {};
for (const k of ['keys', 'hooks', 'log', 'queue']) if (!Array.isArray(db[k])) db[k] = [];
const save = () => { clearTimeout(soon); soon = null; try { store.write(FILE, db); } catch (e) { console.error('[api] could not save: ' + e.message); } };
let soon = null;
const saveSoon = (ms = 1500) => { if (soon) return; soon = setTimeout(save, ms); if (soon.unref) soon.unref(); };
const byHash = new Map(); const reindex = () => { byHash.clear(); for (const k of db.keys) byHash.set(k.hash, k); }; reindex();

/* ================= keys ================= */
const keyView = k => ({ id: k.id, name: k.name, hint: k.prefix + '…' + k.last, scopes: k.scopes, createdAt: k.createdAt, by: k.by || '', off: !!k.off, lastUsedAt: k.lastUsedAt || null, uses: k.uses || 0 });
function cleanScopes(list, me) {
  const out = SCOPE_IDS.filter(s => Array.isArray(list) && list.includes(s));
  if (!out.length) throw fail('Tick at least one thing the key may read.');
  for (const s of SCOPES) if (out.includes(s[0]) && s[3] && !accounts.can(me, s[3])) throw Object.assign(fail(`Your account cannot open ${s[1]} in the panel, so it cannot give a key that reads it.`), { status: 403 });
  return out;
}
function keyAct(b, me) {
  if (b.create) {
    const name = str(b.create.name, 40); if (name.length < 2) throw fail('Give the key a name that says who uses it, like “Accountant’s sheet”.');
    if (db.keys.length >= MAX_KEYS) throw fail(`There are already ${MAX_KEYS} keys. Delete one that is no longer used.`);
    const scopes = cleanScopes(b.create.scopes, me), secret = 'rk_live_' + token(40);
    const k = { id: rid('key_', 6), name, prefix: secret.slice(0, 12), last: secret.slice(-4), hash: sha(secret), scopes, createdAt: iso(), by: me.name, uses: 0 };
    db.keys.unshift(k); reindex(); save();
    store.log('api', [`API key “${name}” made. It can read: ${scopes.map(s => SCOPES.find(x => x[0] === s)[1]).join(', ')}`]);
    return { secret, made: k.id };
  }
  const k = db.keys.find(x => x.id === String(b.id || '')); if (!k) throw fail('That key no longer exists.');
  const a = String(b.action || '');
  if (a === 'off' || a === 'on') { k.off = a === 'off'; store.log('api', [`API key “${k.name}” switched ${a}`]); }
  else if (a === 'delete') { db.keys.splice(db.keys.indexOf(k), 1); buckets.delete(k.id); store.log('api', [`API key “${k.name}” deleted`]); }
  else if (a === 'save') {
    const name = str(b.name, 40); if (name.length < 2) throw fail('Give the key a name.');
    const scopes = cleanScopes(b.scopes, me), was = k.scopes.join(', ');
    k.name = name; k.scopes = scopes;
    if (was !== scopes.join(', ')) store.log('api', [`API key “${name}” can now read: ${scopes.map(s => SCOPES.find(x => x[0] === s)[1]).join(', ')}`]);
  } else throw fail('That did not work. Please try again.');
  reindex(); save(); return {};
}

/* ================= the endpoints ================= */
const HEAD = { 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer', 'X-Frame-Options': 'DENY', 'Content-Type': 'application/json; charset=utf-8' };
function send(req, res, status, obj, extra = {}) {
  const h = { ...HEAD, ...extra }, origin = String(req.headers.origin || '');
  if (origin && CORS.includes(origin)) { h['Access-Control-Allow-Origin'] = origin; h.Vary = 'Origin'; h['Access-Control-Expose-Headers'] = 'Retry-After, X-RateLimit-Limit, X-RateLimit-Remaining, X-RateLimit-Reset'; }
  res.writeHead(status, h); res.end(req.method === 'HEAD' || obj == null ? undefined : JSON.stringify(obj));
}
class ApiError extends Error { constructor(status, code, message, extra) { super(message); this.status = status; this.code = code; this.extra = extra || {}; } }
const bad = msg => new ApiError(400, 'bad_request', msg);
const ipOf = req => String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',')[0].trim();
const wrong = new Map();     // address -> times of wrong keys
function wrongKey(ip) { const now = Date.now(), list = (wrong.get(ip) || []).filter(t => now - t < 600000); list.push(now); wrong.set(ip, list); if (wrong.size > 5000) wrong.clear(); }
const tooManyWrong = ip => (wrong.get(ip) || []).filter(t => Date.now() - t < 600000).length >= 30;
const buckets = new Map();   // key id -> { start, n }: one window a minute
function take(k) {
  const now = Date.now(); let b = buckets.get(k.id);
  if (!b || now - b.start >= 60000) { b = { start: now, n: 0 }; buckets.set(k.id, b); }
  b.n++;
  const reset = Math.max(1, Math.ceil((b.start + 60000 - now) / 1000));
  return { ok: b.n <= RATE, head: { 'X-RateLimit-Limit': String(RATE), 'X-RateLimit-Remaining': String(Math.max(0, RATE - b.n)), 'X-RateLimit-Reset': String(reset) }, reset };
}

function handle(req, res, p, url) {
  if (p !== '/api/v1' && !p.startsWith('/api/v1/')) return false;
  let head = {};
  try {
    if (req.method === 'OPTIONS') {   // a browser asking first: allowed only for the origins in API_CORS_ORIGINS
      const origin = String(req.headers.origin || ''), ok = origin && CORS.includes(origin);
      res.writeHead(204, { ...HEAD, Allow: 'GET, HEAD, OPTIONS', ...(ok ? { 'Access-Control-Allow-Origin': origin, Vary: 'Origin', 'Access-Control-Allow-Methods': 'GET', 'Access-Control-Allow-Headers': 'Authorization', 'Access-Control-Max-Age': '600' } : {}) });
      return res.end(), true;
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') throw new ApiError(405, 'method_not_allowed', 'This API only reads. Use GET.', { Allow: 'GET, HEAD, OPTIONS' });
    const ip = ipOf(req);
    if (tooManyWrong(ip)) throw new ApiError(429, 'rate_limited', 'Too many wrong keys from this address. Wait ten minutes.', { 'Retry-After': '600' });
    const m = /^Bearer\s+(\S+)$/i.exec(String(req.headers.authorization || ''));
    if (!m) throw new ApiError(401, 'unauthorized', 'Send your key in the Authorization header: "Authorization: Bearer rk_live_…".', { 'WWW-Authenticate': 'Bearer realm="REFILL API"' });
    const k = /^rk_live_[0-9A-Za-z]{40}$/.test(m[1]) ? byHash.get(sha(m[1])) : null;
    if (!k) { wrongKey(ip); throw new ApiError(401, 'unauthorized', 'This key is not known. It may have been deleted.', { 'WWW-Authenticate': 'Bearer realm="REFILL API", error="invalid_token"' }); }
    if (k.off) throw new ApiError(401, 'key_off', 'This key is switched off.', { 'WWW-Authenticate': 'Bearer realm="REFILL API", error="invalid_token"' });
    const t = take(k); head = t.head;
    if (!t.ok) throw new ApiError(429, 'rate_limited', `This key may make ${RATE} requests a minute. Try again in ${t.reset} seconds.`, { 'Retry-After': String(t.reset) });
    k.uses = (k.uses || 0) + 1; k.lastUsedAt = iso(); saveSoon(30000);
    const out = route(p.slice('/api/v1'.length).replace(/\/+$/, '') || '/', url.searchParams, k);
    send(req, res, 200, out, head);
  } catch (e) {
    if (e instanceof ApiError) return send(req, res, e.status, { error: { code: e.code, message: e.message } }, { ...head, ...e.extra }), true;
    console.error('[api] ' + (e && e.stack || e));
    send(req, res, 500, { error: { code: 'server_error', message: 'Something went wrong on our side. Try again.' } }, head);
  }
  return true;
}
const need = (k, scope) => { if (!k.scopes.includes(scope)) throw new ApiError(403, 'forbidden', `This key cannot read ${SCOPES.find(s => s[0] === scope)[1].toLowerCase()}. It needs the “${scope}” scope.`); };
function route(p, q, k) {
  let m;
  if (p === '/' || p === '/ping') return { ok: true, name: 'REFILL', version: 1, time: iso(), mode: orders.mode(), key: { name: k.name, scopes: k.scopes } };
  if (p === '/orders') { need(k, 'orders'); return listOrders(q, k); }
  if ((m = /^\/orders\/([A-Za-z0-9_-]{1,40})$/.exec(p))) {
    need(k, 'orders'); const o = orders.get(m[1]);
    if (!o || o.mode !== orders.mode()) throw new ApiError(404, 'not_found', 'There is no order with that id.');
    return { data: orderOut(o, k.scopes.includes('customers')) };
  }
  if (p === '/menu') { need(k, 'menu'); return menuOut(); }
  if (p === '/customers') { need(k, 'customers'); return listCustomers(q); }
  if (p === '/stock') { need(k, 'stock'); return stockOut(q); }
  if (p === '/shifts') { need(k, 'sales'); return listShifts(q); }
  if (p === '/summary') { need(k, 'sales'); return summary(q); }
  throw new ApiError(404, 'not_found', 'There is nothing at this address. See /admin → API for the list.');
}

/* paging: ?limit= (1 to 200, 50 when left out) and ?cursor= (the next_cursor of the page before) */
const limitOf = (q, dflt = 50, max = 200) => { const v = q.get('limit'); if (v == null || v === '') return dflt; const n = Number(v); if (!Number.isInteger(n) || n < 1 || n > max) throw bad(`limit must be a whole number from 1 to ${max}.`); return n; };
const enc = v => Buffer.from(JSON.stringify(v)).toString('base64url');
function cursorOf(q) {
  const c = q.get('cursor'); if (!c) return null;
  try { const v = JSON.parse(Buffer.from(c, 'base64url').toString('utf8')); if (Array.isArray(v) && v.length === 2 && typeof v[0] === 'string' && typeof v[1] === 'string') return v; } catch (e) { /* not ours */ }
  throw bad('That cursor is not valid. Use the next_cursor of the page before, unchanged.');
}
/* rows are [sortKey, id, item], already sorted; dir 1 = rising, -1 = falling */
function page(rows, q, dir, make) {
  const limit = limitOf(q), c = cursorOf(q);
  if (c) rows = rows.filter(r => dir > 0 ? (r[0] > c[0] || (r[0] === c[0] && r[1] > c[1])) : (r[0] < c[0] || (r[0] === c[0] && r[1] < c[1])));
  const cut = rows.slice(0, limit), more = rows.length > limit, last = cut[cut.length - 1];
  return { data: cut.map(r => make(r[2])), has_more: more, next_cursor: more ? enc([last[0], last[1]]) : null };
}
const dayOf = (q, name) => { const v = q.get(name); if (v == null || v === '') return null; if (!isDay(v)) throw bad(`${name} must be a day like 2026-01-31.`); return v; };

/* ---------- orders ---------- */
const STATUSES = ['pending', 'failed', 'paid', 'ready', 'collected', 'refunded'], SOLD = ['paid', 'ready', 'collected'];
const updatedOf = o => o.updatedAt || [o.createdAt, o.paidAt, o.readyAt, o.refundedAt, o.refund && o.refund.at].filter(Boolean).sort().pop() || '';
const typeOf = o => o.type || (o.table ? 'dinein' : 'takeaway');
function orderOut(o, pii) {
  const charges = o.charges || [], sumCharges = charges.reduce((s, c) => s + c.amount, 0);
  const out = {
    id: o.id, number: o.no || null, day: o.day, status: o.status, channel: o.channel || 'online', type: typeOf(o), test: o.mode !== 'live',
    created_at: o.createdAt, paid_at: o.paidAt || null, ready_at: o.readyAt || null, refunded_at: o.refundedAt || (o.refund && o.refund.at) || null, updated_at: updatedOf(o),
    table: o.table || null, pickup: o.channel === 'till' ? null : (o.pickup || null), source: o.source || null, zone: o.zone || null,
    customer: { name: o.name || '', ...(pii ? { phone: o.phone || '', address: o.address || '' } : {}) }, refill_card: !!o.cardId, note: o.note || '',
    items: o.items.map(l => ({ id: l.id, name: orders.label(l), name_ar: l.ar || '', qty: l.qty, unit_price: l.unit, unit_price_with_vat: l.each != null ? l.each : orders.charged(l),
      ...(l.event ? { offer: l.event } : {}), ...(l.free ? { free: l.free } : {}), ...(l.note ? { note: l.note } : {}) })),
    currency: o.currency || 'EGP', subtotal: o.subtotal != null ? o.subtotal : null, vat: o.vat || 0, vat_rate: o.vatRate || 0,
    gross: o.gross != null ? o.gross : r2(o.total - sumCharges), discount: o.discount || 0, discounts: (o.discounts || []).map(d => ({ name: d.name, amount: d.amount, ...(d.kind ? { kind: d.kind } : {}) })),
    coupon: o.coupon || null, charges: charges.map(c => ({ kind: c.kind, name: c.name, amount: c.amount })), total: o.total, tip: o.tip || 0,
    payments: o.payments ? o.payments.map(p => ({ method: p.name, kind: p.kind, amount: p.amount })) : (o.kashier && SOLD.concat('refunded').includes(o.status) ? [{ method: 'Paid online', kind: 'online', amount: o.total }] : []),
    online_payment: o.kashier ? { transaction_id: o.kashier.transactionId || null, card_brand: o.kashier.cardBrand || null, method: o.kashier.method || null } : null,
    cashier: (o.by && o.by.name) || null, shift_id: o.shift || null,
    refund: o.refund ? { at: o.refund.at, by: o.refund.by || '', reason: o.refund.reason || '' } : null,
  };
  return out;
}
function listOrders(q, k) {
  const from = dayOf(q, 'from'), to = dayOf(q, 'to'), ch = q.get('channel'), st = q.get('status'), since = q.get('updated_since');
  if (from && to && from > to) throw bad('from must not be after to.');
  if (ch && !['online', 'till'].includes(ch)) throw bad('channel is "online" or "till".');
  let want = null;
  if (st && st !== 'all') { want = st.split(',').map(s => s.trim()).filter(Boolean); const no = want.find(s => !STATUSES.includes(s)); if (no) throw bad(`status "${no}" is not known. Use ${STATUSES.join(', ')} or all.`); }
  if (since && isNaN(Date.parse(since))) throw bad('updated_since must be a time like 2026-01-31T10:00:00Z.');
  const sinceIso = since ? new Date(since).toISOString() : null, mode = orders.mode(), pii = k.scopes.includes('customers');
  const rows = [];
  for (const o of orders.all()) {
    if (o.mode !== mode) continue;
    if (want ? !want.includes(o.status) : (st !== 'all' && (o.status === 'pending' || o.status === 'failed'))) continue;
    if ((from && o.day < from) || (to && o.day > to) || (ch && (o.channel || 'online') !== ch)) continue;
    const up = updatedOf(o); if (sinceIso && !(up > sinceIso)) continue;
    rows.push([sinceIso ? up : o.createdAt, o.id, o]);
  }
  const dir = sinceIso ? 1 : -1;   // catching up reads forward in time; otherwise the newest come first
  rows.sort((a, b) => dir * (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : a[1] < b[1] ? -1 : a[1] > b[1] ? 1 : 0));
  return page(rows, q, dir, o => orderOut(o, pii));
}

/* ---------- the menu ---------- */
function menuOut() {
  const M = store.menu(), money = v => v == null ? null : { price: v, price_with_vat: store.withVat(v) };
  const item = it => {
    const hasOpt = !!(it.options && it.options.some(o => o[2] != null)), byTemp = it.price != null && typeof it.price === 'object';
    const one = !hasOpt && !byTemp && it.price != null ? Number(it.price) : null;
    return { id: it.id, name: it.name, name_ar: it.ar || '', description: it.desc || '', tags: it.tags || [], serve: it.serve || [], sold_out: !!it.soldOut,
      price: one, price_with_vat: one == null ? null : store.withVat(one),
      by_temperature: byTemp ? Object.fromEntries(Object.keys(it.price).map(t => [t, money(Number(it.price[t]))])) : null,
      options: (it.options || []).map((o, i) => ({ name: o[0], ...(money(store.unitPrice(it, (it.serve || [null])[0], i)) || { price: null, price_with_vat: null }) })),
      image: it.img ? `/assets/menu/${it.img}.webp` : null };
  };
  return { currency: M.currency || 'EGP', vat_rate: store.vat(), version: store.rev(), updated_at: store.savedAt() || null,
    sections: M.sections.map(s => ({ id: s.id, title: s.title, title_ar: s.ar || '', groups: s.groups.map(g => ({ id: g.id, title: g.title, title_ar: g.ar || '', items: g.items.filter(it => !it.hidden).map(item) })).filter(g => g.items.length) })),
    extras: (M.extras || []).filter(x => !x.off).map(x => ({ id: x.id, name: x.name, name_ar: x.ar || '', price: x.price, price_with_vat: store.withVat(x.price) })) };
}

/* ---------- customers ---------- */
const SEGS = ['new', 'regular', 'lapsed', 'top', 'card', 'birthday', 'blocked'];
function listCustomers(q) {
  const seg = q.get('segment'); if (seg && !SEGS.includes(seg)) throw bad(`segment is one of ${SEGS.join(', ')}.`);
  const rows = customers.list().filter(c => !seg || c.segs.includes(seg)).map(c => [c.phone, c.phone, c]).sort((a, b) => a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0);
  return page(rows, q, 1, c => ({ phone: c.phone, name: c.name, orders: c.orders, spent: c.spent, average: c.average, first_day: c.firstDay || null, last_day: c.lastDay || null,
    segments: c.segs, tags: c.tags, blocked: c.blocked, birthday: c.birthday ? { day: c.birthday.d, month: c.birthday.m } : null, email: c.email || '',
    refill_card: c.card ? { stamps: c.card.stamps, free_drinks: c.card.free } : null, favourites: c.favourites }));
}

/* ---------- stock ---------- */
function stockOut(q) {
  const only = q.get('low'); if (only && !['1', 'true'].includes(only)) throw bad('low is 1 to see only what is running low.');
  const list = stock.items().map(i => ({ id: i.id, name: i.name, category: i.category || '', unit: i.unit, qty: i.qty, low_level: i.low || 0, par_level: i.par || 0, low: i.low > 0 && i.qty <= i.low, cost: i.cost, value: r2(Math.max(0, i.qty) * i.cost), supplier: i.supplierName || '' }));
  return { data: only ? list.filter(i => i.low) : list, currency: 'EGP', value_total: r2(list.reduce((s, i) => s + i.value, 0)), low_count: list.filter(i => i.low).length };
}

/* ---------- shifts ---------- */
function zOut(z) {
  return { orders: z.orders, items: z.items, gross: z.gross, discounts: z.discounts, charges: z.charges, sales: z.sales, refunds: z.refunds, refund_count: z.refundCount, net: z.net, vat: z.vat, tips: z.tips, average: z.average,
    payments: z.methods.map(m => ({ method: m.name, kind: m.kind, sales: m.sales, gift_cards: m.gift, refunds: m.refunds, total: m.total })),
    by_type: z.types, by_source: z.sources, by_cashier: z.people, discounts_given: z.discountList.map(d => ({ name: d.name, uses: d.uses, amount: d.amount })),
    gift_cards_sold: { count: z.gifts.count, amount: z.gifts.amount },
    cash: { opening: z.cash.float, sales: z.cash.sales, gift_cards: z.cash.gift, refunds: z.cash.refunds, paid_in: z.cash.in, paid_out: z.cash.out, to_safe: z.cash.drop, expected: z.cash.expected } };
}
function shiftOut(sh, list) {
  const z = till.zOf(sh, list), tills = till.settings().tills, t = tills.find(x => x.id === sh.till);
  const expected = sh.expected != null ? sh.expected : z.cash.expected;
  return { id: sh.id, number: sh.no, till: t ? t.name : (sh.tillName || 'Till'), opened_at: sh.openedAt, opened_by: (sh.by && sh.by.name) || '', closed_at: sh.closedAt || null, closed_by: sh.closedBy || null,
    opening_cash: sh.float, counted_cash: sh.counted != null ? sh.counted : null, difference: sh.counted != null ? r2(sh.counted - expected) : null, note: sh.note || '', summary: zOut(z) };
}
const tillOrders = () => orders.all().filter(o => o.channel === 'till' && o.mode === orders.mode());
function listShifts(q) {
  const from = dayOf(q, 'from'), to = dayOf(q, 'to'), open = q.get('open');
  if (open && !['0', '1'].includes(open)) throw bad('open is 1 for the shifts still open, 0 for the closed ones.');
  const dayIn = t => orders.cairo(new Date(t)).day, list = tillOrders();
  const rows = till.shifts().filter(s => (!open || (open === '1') === !s.closedAt) && (!from || dayIn(s.openedAt) >= from) && (!to || dayIn(s.openedAt) <= to))
    .map(s => [s.openedAt, s.id, s]).sort((a, b) => a[0] < b[0] ? 1 : a[0] > b[0] ? -1 : 0);
  const cap = new URLSearchParams(q); if (!cap.get('limit')) cap.set('limit', '25'); else if (Number(cap.get('limit')) > 100) throw bad('limit must be a whole number from 1 to 100.');
  return page(rows, cap, -1, s => shiftOut(s, list));
}

/* ---------- sales for any dates ---------- */
function summary(q) {
  const today = orders.cairo().day, from = dayOf(q, 'from') || dayOf(q, 'to') || today, to = dayOf(q, 'to') || (dayOf(q, 'from') ? today : from);
  if (from > to) throw bad('from must not be after to.');
  if ((Date.parse(to + 'T12:00:00Z') - Date.parse(from + 'T12:00:00Z')) / 86400000 > 366) throw bad('Ask for at most 366 days at a time.');
  const mode = orders.mode(), add = (map, key, o, amount) => { const x = map.get(key) || { orders: 0, sales: 0 }; x.orders++; x.sales = r2(x.sales + amount); map.set(key, x); };
  const T = { sales: 0, orders: 0, items: 0, vat: 0, tips: 0, discounts: 0, charges: 0 }, R = { count: 0, amount: 0 };
  const ch = new Map(), ty = new Map(), days = new Map(), pay = new Map();
  for (const o of orders.all()) {
    if (o.mode !== mode || o.day < from || o.day > to) continue;
    if (o.status === 'refunded') { R.count++; R.amount = r2(R.amount + o.total); continue; }
    if (!SOLD.includes(o.status)) continue;
    T.orders++; T.sales += o.total; T.items += o.items.reduce((n, l) => n + l.qty, 0); T.vat += o.vat || 0; T.tips += o.tip || 0; T.discounts += o.discount || 0; T.charges += (o.charges || []).reduce((s, c) => s + c.amount, 0);
    add(ch, o.channel || 'online', o, o.total); add(ty, typeOf(o), o, o.total); add(days, o.day, o, o.total);
    for (const p of (o.payments || [{ kind: 'online', name: 'Paid online', amount: o.total }])) { const x = pay.get(p.kind) || { kind: p.kind, amount: 0, count: 0 }; x.amount = r2(x.amount + p.amount); x.count++; pay.set(p.kind, x); }
  }
  const rows = (m, name) => [...m.entries()].map(([k, v]) => ({ [name]: k, orders: v.orders, sales: v.sales })).sort((a, b) => b.sales - a.sales);
  return { from, to, currency: 'EGP', sales: r2(T.sales), orders: T.orders, average: T.orders ? r2(T.sales / T.orders) : 0, items: T.items, vat: r2(T.vat), tips: r2(T.tips), discounts: r2(T.discounts), charges: r2(T.charges),
    refunds: R, by_channel: rows(ch, 'channel'), by_type: rows(ty, 'type'), by_payment: [...pay.values()].sort((a, b) => b.amount - a.amount),
    by_day: [...days.entries()].map(([day, v]) => ({ day, orders: v.orders, sales: v.sales })).sort((a, b) => a.day < b.day ? -1 : 1) };
}

/* ================= webhooks ================= */
/* is this address one of ours or nobody's: loopback, private, link-local (the cloud metadata address is there), reserved */
function v4private(a) {
  const p = a.split('.').map(Number); if (p.length !== 4 || p.some(n => !Number.isInteger(n) || n < 0 || n > 255)) return true;
  const [x, y] = p;
  return x === 0 || x === 10 || x === 127 || (x === 100 && y >= 64 && y <= 127) || (x === 169 && y === 254) || (x === 172 && y >= 16 && y <= 31) || (x === 192 && y === 168) ||
    (x === 192 && y === 0) || (x === 198 && (y === 18 || y === 19)) || (x === 198 && y === 51 && p[2] === 100) || (x === 203 && y === 0 && p[2] === 113) || x >= 224;
}
function v6words(a) {
  if (a.includes('%')) return null;
  let tail = [];
  const m = /^(.*:)(\d+\.\d+\.\d+\.\d+)$/.exec(a);
  if (m) { const q = m[2].split('.').map(Number); if (q.some(n => n > 255)) return null; tail = [(q[0] << 8) | q[1], (q[2] << 8) | q[3]]; a = m[1].endsWith('::') ? m[1] : m[1].slice(0, -1); }
  const halves = a.split('::'); if (halves.length > 2) return null;
  const part = s => s ? s.split(':').map(h => /^[0-9a-f]{1,4}$/i.test(h) ? parseInt(h, 16) : NaN) : [];
  const head = part(halves[0]), rest = halves.length === 2 ? part(halves[1]).concat(tail) : tail;
  if (head.concat(rest).some(isNaN)) return null;
  if (halves.length === 1) return head.concat(rest).length === 8 ? head.concat(rest) : null;
  const gap = 8 - head.length - rest.length; if (gap < 1) return null;
  return head.concat(new Array(gap).fill(0), rest);
}
function v6private(a) {
  const w = v6words(a); if (!w) return true;
  const v4 = (hi, lo) => v4private([hi >> 8, hi & 255, lo >> 8, lo & 255].join('.'));
  if (w.slice(0, 7).every(n => n === 0)) return true;                                    // :: and ::1
  if (w.slice(0, 5).every(n => n === 0) && (w[5] === 0xffff || w[5] === 0)) return v4(w[6], w[7]);   // an IPv4 address written as IPv6
  if (w[0] === 0x64 && w[1] === 0xff9b) return v4(w[6], w[7]);                           // NAT64
  if (w[0] === 0x2002) return v4(w[1], w[2]);                                            // 6to4
  if ((w[0] & 0xfe00) === 0xfc00 || (w[0] & 0xffc0) === 0xfe80 || (w[0] & 0xffc0) === 0xfec0 || (w[0] & 0xff00) === 0xff00) return true;   // unique local, link-local, site-local, multicast
  if (w[0] === 0x2001 && (w[1] === 0xdb8 || w[1] === 0)) return true;                    // documentation, Teredo
  return false;
}
const isPrivate = (addr, family) => (family === 6 || net.isIPv6(addr)) ? v6private(addr) : v4private(addr);
const bare = host => host.replace(/^\[|\]$/g, '');
/* the address as typed: https, no password in it, the normal port, not a name that means "this machine" */
function cleanUrl(raw) {
  let u; try { u = new URL(String(raw || '').trim()); } catch (e) { throw fail('That does not look like a web address. It should start with https://'); }
  if (u.protocol !== 'https:' && !(ALLOW_LOCAL && u.protocol === 'http:')) throw fail('The address must start with https://');
  if (u.username || u.password) throw fail('Do not put a name or password in the address. The signature proves it is us.');
  if (u.port && u.port !== '443' && !ALLOW_LOCAL) throw fail('Use the normal https port (leave the port out of the address).');
  const host = bare(u.hostname).toLowerCase();
  if (!ALLOW_LOCAL) {
    if (!host.includes('.') && !net.isIP(host)) throw fail('Use the full name of the server, like hooks.example.com.');
    if (host === 'localhost' || /\.(localhost|local|internal|lan|home|corp|intranet)$/.test(host) || /(^|\.)metadata\.google\.internal$/.test(host)) throw fail('That address points inside a private network. Use a public https address.');
    if (net.isIP(host) && isPrivate(host, net.isIPv6(host) ? 6 : 4)) throw fail('That address points inside a private network. Use a public https address.');
  }
  u.hash = ''; if (u.href.length > 300) throw fail('That address is too long.');
  return u.href;
}
/* look the name up, refuse an inside address, and hand back the one address the connection will be made to */
function safeAddress(hostname) {
  const host = bare(hostname);
  return new Promise((resolve, reject) => {
    const check = list => {
      if (!list.length) return reject(new Error('The name of the server could not be found'));
      if (!ALLOW_LOCAL && list.some(a => isPrivate(a.address, a.family))) return reject(new Error('The address points inside a private network, so nothing was sent'));
      resolve(list[0]);
    };
    if (net.isIP(host)) return check([{ address: host, family: net.isIPv6(host) ? 6 : 4 }]);
    dns.lookup(host, { all: true, verbatim: true }, (e, list) => e ? reject(new Error('The name of the server could not be found')) : check(list || []));
  });
}
const NET_ERR = { ECONNREFUSED: 'The server refused the connection', ECONNRESET: 'The connection was cut', ETIMEDOUT: 'The server did not answer', EHOSTUNREACH: 'The server could not be reached', ENETUNREACH: 'The server could not be reached',
  CERT_HAS_EXPIRED: 'Its security certificate has expired', DEPTH_ZERO_SELF_SIGNED_CERT: 'Its security certificate is self-signed', SELF_SIGNED_CERT_IN_CHAIN: 'Its security certificate is not trusted',
  UNABLE_TO_VERIFY_LEAF_SIGNATURE: 'Its security certificate is not trusted', ERR_TLS_CERT_ALTNAME_INVALID: 'Its security certificate is for another name', EPROTO: 'It does not speak https' };
const sign = (secret, t, body) => crypto.createHmac('sha256', secret).update(t + '.' + body, 'utf8').digest('hex');
/* one try. Always resolves: { ok, status, ms, error } */
function post(h, job, attempt) {
  return new Promise(resolve => {
    const t0 = Date.now(); let done = false, req = null;
    const end = r => { if (done) return; done = true; clearTimeout(timer); resolve({ ms: Date.now() - t0, error: '', ...r }); if (req) { try { req.destroy(); } catch (e) { /* closed already */ } } };
    const timer = setTimeout(() => end({ ok: false, status: 0, error: `No answer within ${TIMEOUT / 1000} seconds` }), TIMEOUT);
    let u; try { u = new URL(cleanUrl(h.url)); } catch (e) { return end({ ok: false, status: 0, error: e.message }); }
    safeAddress(u.hostname).then(addr => {
      if (done) return;
      const ts = Math.floor(Date.now() / 1000), host = bare(u.hostname), plain = u.protocol === 'http:';
      req = (plain ? http : https).request({ host, port: u.port || (plain ? 80 : 443), path: u.pathname + u.search, method: 'POST', agent: false,
        lookup: (name, o, cb) => (o && o.all) ? cb(null, [{ address: addr.address, family: addr.family }]) : cb(null, addr.address, addr.family),   // the address that was checked, not a second lookup
        headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(job.body), 'User-Agent': 'REFILL-Webhooks/1', 'X-Refill-Event': job.event, 'X-Refill-Delivery': job.id,
          'X-Refill-Attempt': String(attempt), 'X-Refill-Signature': `t=${ts},v1=${sign(h.secret, ts, job.body)}` } }, res => {
        const s = res.statusCode; res.resume();   // the answer's body is not read
        end(s >= 200 && s < 300 ? { ok: true, status: s } : { ok: false, status: s, error: s >= 300 && s < 400 ? 'It answered with a redirect, which is not followed' : 'It answered ' + s });
      });
      req.on('error', e => end({ ok: false, status: 0, error: NET_ERR[e.code] || str(e.message, 120) || 'The connection failed' }));
      req.end(job.body);
    }, e => end({ ok: false, status: 0, error: e.message }));
  });
}

const hookView = h => ({ id: h.id, name: h.name, url: h.url, events: h.events, createdAt: h.createdAt, by: h.by || '', off: !!h.off, offNote: h.offNote || '', fails: h.fails || 0, lastAt: h.lastAt || null, lastOk: h.lastOk == null ? null : !!h.lastOk, pii: !!h.pii });
function logIt(h, job, r, final, test) {
  let e = db.log.find(x => x.id === job.id);
  if (!e) { e = { id: job.id, hook: h.id, name: h.name, event: job.event, at: iso() }; db.log.unshift(e); db.log = db.log.slice(0, 100); }
  Object.assign(e, { ok: !!r.ok, status: r.status || 0, ms: r.ms, tries: job.tries, error: r.ok ? '' : str(r.error, 140), done: !!final, ...(test ? { test: true } : {}) });
}
const sched = (job, ms) => { const t = setTimeout(() => run(job), Math.max(0, ms)); if (t.unref) t.unref(); };
const drop = job => { const i = db.queue.indexOf(job); if (i >= 0) db.queue.splice(i, 1); };
async function run(job) {
  try {
    const h = db.hooks.find(x => x.id === job.hook);
    if (!h || h.off || !db.queue.includes(job)) { drop(job); return saveSoon(); }
    job.tries++;
    const r = await post(h, job, job.tries), final = r.ok || job.tries >= TRIES;
    if (!db.hooks.includes(h)) { drop(job); return saveSoon(); }   // deleted while we waited
    logIt(h, job, r, final);
    if (!final) { const wait = BACKOFF[job.tries - 1]; job.next = Date.now() + wait; sched(job, wait); return saveSoon(); }
    drop(job); h.lastAt = iso(); h.lastOk = r.ok;
    if (r.ok) h.fails = 0;
    else if (++h.fails >= MAX_FAILS && !h.off) {
      h.off = true; h.offNote = `Switched off by itself on ${orders.cairo().day}: ${MAX_FAILS} deliveries in a row failed. The last answer: ${str(r.error, 100) || 'none'}.`;
      db.queue = db.queue.filter(j => j.hook !== h.id);
      store.as(''); store.log('api', [`Webhook “${h.name}” was switched off by itself after ${MAX_FAILS} deliveries in a row failed (${str(r.error, 100) || 'no answer'})`]);
    }
    saveSoon();
  } catch (e) { console.error('[api] webhook delivery: ' + (e && e.stack || e)); drop(job); }
}
/* queue an event for every webhook that asked for it. `data` may be a function of the webhook (what it may see). Never throws. */
function fire(event, data) {
  try {
    const list = db.hooks.filter(h => !h.off && h.events.includes(event)); if (!list.length) return;
    const created = iso();
    for (const h of list) {
      const id = rid('evt_', 9), job = { id, hook: h.id, event, body: JSON.stringify({ id, event, created, data: typeof data === 'function' ? data(h) : data }), tries: 0, next: Date.now() };
      db.queue.push(job); if (db.queue.length > 500) db.queue.shift();
      sched(job, 0);
    }
    saveSoon();
  } catch (e) { console.error('[api] webhook not queued: ' + (e && e.stack || e)); }
}
function cleanEvents(list, me) {
  const out = EVENT_IDS.filter(e => Array.isArray(list) && list.includes(e));
  if (!out.length) throw fail('Tick at least one event.');
  for (const e of EVENTS) if (out.includes(e[0]) && !accounts.can(me, e[3])) throw Object.assign(fail(`Your account cannot open that part of the panel, so it cannot send “${e[1]}” anywhere.`), { status: 403 });
  return out;
}
function hookAct(b, me, ctx) {
  if (b.create) {
    const name = str(b.create.name, 40); if (name.length < 2) throw fail('Give the webhook a name that says where it goes.');
    if (db.hooks.length >= MAX_HOOKS) throw fail(`There are already ${MAX_HOOKS} webhooks. Delete one that is no longer used.`);
    const url = cleanUrl(b.create.url), events = cleanEvents(b.create.events, me), secret = 'whsec_' + token(40);
    const h = { id: rid('wh_', 6), name, url, events, secret, createdAt: iso(), by: me.name, fails: 0, pii: accounts.can(me, 'customers') };
    db.hooks.unshift(h); save();
    store.log('api', [`Webhook “${name}” added: ${new URL(url).host} · ${events.join(', ')}`]);
    return { signing: secret, made: h.id };
  }
  const h = db.hooks.find(x => x.id === String(b.id || '')); if (!h) throw fail('That webhook no longer exists.');
  const a = String(b.action || '');
  if (a === 'off' || a === 'on') { h.off = a === 'off'; if (!h.off) { h.fails = 0; h.offNote = ''; } else db.queue = db.queue.filter(j => j.hook !== h.id); store.log('api', [`Webhook “${h.name}” switched ${a}`]); }
  else if (a === 'delete') { db.hooks.splice(db.hooks.indexOf(h), 1); db.queue = db.queue.filter(j => j.hook !== h.id); store.log('api', [`Webhook “${h.name}” deleted`]); }
  else if (a === 'save') {
    const name = str(b.name, 40); if (name.length < 2) throw fail('Give the webhook a name.');
    const url = cleanUrl(b.url), events = cleanEvents(b.events, me);
    if (url !== h.url) store.log('api', [`Webhook “${name}” now goes to ${new URL(url).host}`]);
    Object.assign(h, { name, url, events, pii: h.pii && accounts.can(me, 'customers') });
  } else if (a === 'roll') { h.secret = 'whsec_' + token(40); save(); store.log('api', [`Webhook “${h.name}”: new signing secret`]); return { signing: h.secret, made: h.id }; }
  else if (a === 'test') {   // one try, now, answered when it is back
    const id = rid('evt_', 9), job = { id, hook: h.id, event: 'ping', tries: 1, body: JSON.stringify({ id, event: 'ping', created: iso(), data: { message: 'A test from REFILL. If you can read this and the signature is right, the webhook works.' } }) };
    const res = ctx.res;
    post(h, job, 1).then(r => {
      if (db.hooks.includes(h)) { logIt(h, job, r, true, true); saveSoon(); }
      if (!res.headersSent) { res.writeHead(200, { ...HEAD }); res.end(JSON.stringify({ ...state(me), test: { ok: r.ok, status: r.status, ms: r.ms, error: r.error } })); }
    }).catch(e => { console.error('[api] test: ' + e.message); if (!res.headersSent) { res.writeHead(500, { ...HEAD }); res.end(JSON.stringify({ error: 'That did not work. Please try again.' })); } });
    return undefined;
  } else throw fail('That did not work. Please try again.');
  save(); return {};
}

/* ---------- what is sent ---------- */
const lastStatus = new Map();   // order id -> the status the last event was about
const stamp = o => { o.updatedAt = iso(); };
function onPaid(o) { try { stamp(o); lastStatus.set(o.id, o.status); if (o.mode === orders.mode()) fire('order.paid', h => ({ order: orderOut(o, h.pii) })); later(); } catch (e) { console.error('[api] ' + e.message); } }
function onChange(o) {
  try {
    if (lastStatus.get(o.id) === o.status) return;   // "paid" has just said it
    const known = lastStatus.has(o.id); lastStatus.set(o.id, o.status); if (lastStatus.size > 20000) lastStatus.clear();
    stamp(o); later();
    const ev = { ready: 'order.ready', collected: 'order.collected', refunded: 'order.refunded' }[o.status];
    if (ev && o.mode === orders.mode() && (known || o.status !== 'paid')) fire(ev, h => ({ order: orderOut(o, h.pii) }));
  } catch (e) { console.error('[api] ' + e.message); }
}
/* updated_at is written on the order itself; the orders file is saved a moment later, once for a burst of changes */
let keep = null;
const later = () => { if (keep) return; keep = setTimeout(() => { keep = null; try { orders.save(); } catch (e) { console.error('[api] ' + e.message); } }, 2000); if (keep.unref) keep.unref(); };
/* stock: an item that went from above its low level to at or under it, looked at once the whole operation is done */
const lowBefore = new Map();
function onStock(it, was) {
  try {
    if (!(it.low > 0)) return;
    if (!lowBefore.size) setImmediate(() => { try { for (const [item, wasLow] of lowBefore) if (!wasLow && item.low > 0 && item.qty <= item.low && !item.archived) fire('stock.low', { item: { id: item.id, name: item.name, unit: item.unit, qty: item.qty, low_level: item.low, par_level: item.par || 0 } }); } catch (e) { console.error('[api] ' + e.message); } lowBefore.clear(); });
    if (!lowBefore.has(it)) lowBefore.set(it, was <= it.low);
  } catch (e) { console.error('[api] ' + e.message); }
}

/* ================= the panel (/api/admin/api) ================= */
const state = me => ({ keys: db.keys.map(keyView), hooks: db.hooks.map(hookView), log: db.log, waiting: db.queue.length,
  scopes: SCOPES.map(s => ({ id: s[0], name: s[1], text: s[2], can: !s[3] || accounts.can(me, s[3]) })), events: EVENTS.map(e => ({ id: e[0], name: e[1], text: e[2], can: accounts.can(me, e[3]) })),
  rate: RATE, tries: TRIES, timeout: TIMEOUT / 1000, backoff: BACKOFF.map(n => Math.round(n / 1000)), maxFails: MAX_FAILS, mode: orders.mode(), local: ALLOW_LOCAL });
const admin = {
  perm: 'api',
  get(ctx) { return state(ctx.me); },
  post(ctx, b) {
    store.as(ctx.me.name); let out;
    if (b.key && typeof b.key === 'object') out = keyAct(b.key, ctx.me);
    else if (b.hook && typeof b.hook === 'object') out = hookAct(b.hook, ctx.me, ctx);
    else throw fail('That did not work. Please try again.');
    return out === undefined ? undefined : { ...state(ctx.me), ...out };
  },
  /* for the backup: which keys and webhooks exist. A key cannot be read back from its hash; signing secrets are left out. */
  backup: () => ({ keys: db.keys.map(k => ({ ...keyView(k), hash: k.hash })), hooks: db.hooks.map(hookView) }),
};
const backup = admin.backup;

function connect(x) {
  orders = x.orders; till = x.till; stock = x.stock; customers = x.customers;
  orders.on('paid', onPaid); orders.on('change', onChange);
  if (till && till.on) {
    till.on('shift.closed', sh => { try { fire('shift.closed', { shift: shiftOut(sh) }); } catch (e) { console.error('[api] ' + e.message); } });
    till.on('gift.sold', g => { try { fire('giftcard.sold', { amount: g.amount, method: g.method, kind: g.kind, shift_id: g.shift || null, sold_by: g.by || '', for: g.to || '' }); } catch (e) { console.error('[api] ' + e.message); } });
  }
  if (stock && stock.watch) stock.watch(onStock);
  for (const job of db.queue.slice()) sched(job, Math.max(0, (job.next || 0) - Date.now()) + 1000);   // what was still waiting when the server stopped
}

module.exports = { handle, connect, admin, backup, fire, SCOPES, EVENTS, _test: { v4private, v6private, v6words, cleanUrl, safeAddress, sign, orderOut, db: () => db } };
