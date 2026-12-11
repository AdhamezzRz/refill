/* REFILL · Foodics (Foodics API v5)

   What it does, once the owner connects a Foodics account in /admin → Foodics:
   - Connect: OAuth 2.0 code grant. The owner presses Connect, signs in at Foodics and allows REFILL. Foodics sends the
     browser back to SITE_URL/api/foodics/callback with a code, which is swapped for an access token (kept in
     DATA_DIR/foodics.json, never shown again). Disconnect forgets it and asks Foodics to revoke it.
   - Menu: the Foodics products and modifier options are read (scope general.read). Each REFILL item, in each size and
     hot or iced, is matched to a Foodics product, and each extra to a modifier option. Same names match by
     themselves; the owner sets the rest by hand.
   - Orders: each paid website order is created in Foodics (POST /orders, scope orders.limited.create) in the chosen
     branch, paid in full with a "REFILL website" payment method (type 7, made here with scope orders.limited.pay).
     It then shows on the Foodics cashier and kitchen screens and counts in Foodics reports. An order is never sent
     twice by itself: when Foodics may have got it but did not answer, it waits for a person to check.
   - Webhooks: Foodics posts order and menu events to SITE_URL/api/foodics/webhook/<key>. Foodics does not sign them,
     so the body is only a hint: the order is read back from Foodics (with our token) before anything changes here.
     Done in the Foodics kitchen → ready on the bar screen and the customer's pickup page.

   Environment (Hostinger → Node.js → Environment variables):
     FOODICS_CLIENT_ID, FOODICS_CLIENT_SECRET   the developer app Foodics makes for you (support@foodics.com)
     FOODICS_ENV                                 sandbox (default) or live
     FOODICS_API_URL, FOODICS_CONSOLE_URL        only to point at another Foodics server (tests)
   Foodics asks for this redirect address when it makes the app: SITE_URL/api/foodics/callback */
'use strict';
const crypto = require('crypto'), https = require('https'), http = require('http');
const store = require('./store');
const accounts = require('./accounts');

const FILE = 'foodics.json', fail = store.fail;
const env = k => String(process.env[k] || '').trim();
const LIVE = env('FOODICS_ENV').toLowerCase() === 'live';
const API = (env('FOODICS_API_URL') || (LIVE ? 'https://api.foodics.com' : 'https://api-sandbox.foodics.com')).replace(/\/+$/, '');
const CONSOLE = (env('FOODICS_CONSOLE_URL') || (LIVE ? 'https://console.foodics.com' : 'https://console-sandbox.foodics.com')).replace(/\/+$/, '');
const CLIENT = env('FOODICS_CLIENT_ID'), SECRET = env('FOODICS_CLIENT_SECRET');
const SITE = env('SITE_URL').replace(/\/+$/, '');
const TIMEOUT = Number(process.env.FOODICS_TIMEOUT) >= 200 ? Number(process.env.FOODICS_TIMEOUT) : 20000, TRIES = 5;   // FOODICS_TIMEOUT: tests only
const BACKOFF = (() => { const l = String(process.env.FOODICS_BACKOFF || '').split(',').map(Number).filter(n => n >= 10); return l.length === TRIES - 1 ? l : [30000, 120000, 600000, 1800000]; })();
const HEAD = { 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer', 'X-Frame-Options': 'DENY', 'Content-Type': 'application/json; charset=utf-8' };

let orders = null;
const str = (s, max) => String(s == null ? '' : s).replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
const r2 = n => Math.round(n * 100) / 100;
const iso = () => new Date().toISOString();
const utc = d => new Date(d).toISOString().slice(0, 19).replace('T', ' ');   // Foodics times: "YYYY-MM-DD HH:MM:SS", UTC
const norm = s => String(s || '').normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9؀-ۿ]+/g, ' ').trim();

/* ---------- what is kept ---------- */
let db = store.read(FILE, null);
if (!db || typeof db !== 'object') db = {};
for (const k of ['jobs', 'branches', 'pays', 'charges', 'products', 'options']) if (!Array.isArray(db[k])) db[k] = [];
for (const k of ['map', 'extras', 'set', 'phones']) if (!db[k] || typeof db[k] !== 'object') db[k] = {};
if (!db.key) db.key = crypto.randomBytes(18).toString('hex');   // the secret part of the webhook address
db.set = { push: false, till: false, ...db.set };
let soon = null;
const save = () => { clearTimeout(soon); soon = null; try { store.write(FILE, db); } catch (e) { console.error('[foodics] could not save: ' + e.message); } };
const saveSoon = (ms = 1000) => { if (soon) return; soon = setTimeout(save, ms); if (soon.unref) soon.unref(); };
const configured = () => !!(CLIENT && SECRET);
const connected = () => !!db.token;
const can = s => (db.scopes || []).includes(s);

/* ---------- talking to Foodics ---------- */
const NET_ERR = { ECONNREFUSED: 'Foodics refused the connection', ECONNRESET: 'The connection was cut', ENOTFOUND: 'Foodics could not be found (no internet?)', EAI_AGAIN: 'Foodics could not be found (no internet?)', EHOSTUNREACH: 'Foodics could not be reached', ENETUNREACH: 'Foodics could not be reached' };
/* one request. Always resolves: { status, data, error, sent } — sent: the request may have reached Foodics */
function call(method, path, body, token = db.token) {
  return new Promise(resolve => {
    let u; try { u = new URL(path.startsWith('http') ? path : API + path); } catch (e) { return resolve({ status: 0, error: 'Bad address', sent: false }); }
    if (u.origin !== new URL(API).origin) return resolve({ status: 0, error: 'Not a Foodics address', sent: false });
    const raw = body == null ? null : JSON.stringify(body), lib = u.protocol === 'http:' ? http : https;
    let done = false, wrote = false;
    const end = r => { if (done) return; done = true; clearTimeout(timer); resolve(r); };
    const req = lib.request(u, { method, agent: false, headers: { Accept: 'application/json', 'Content-Type': 'application/json', 'User-Agent': 'REFILL/1', ...(token ? { Authorization: 'Bearer ' + token } : {}), ...(raw ? { 'Content-Length': Buffer.byteLength(raw) } : {}) } }, res => {
      const chunks = []; let size = 0;
      res.on('data', c => { size += c.length; if (size < 8e6) chunks.push(c); });
      res.on('end', () => { let data = null; try { data = JSON.parse(Buffer.concat(chunks).toString('utf8') || 'null'); } catch (e) { /* not JSON */ }
        end({ status: res.statusCode, data, retryAfter: Number(res.headers['retry-after']) || 0, sent: true }); });
      res.on('error', () => end({ status: 0, error: 'The answer was cut off', sent: true }));
    });
    const timer = setTimeout(() => { end({ status: 0, error: `Foodics did not answer within ${TIMEOUT / 1000} seconds`, sent: wrote }); try { req.destroy(); } catch (e) { /* closed */ } }, TIMEOUT);
    req.on('error', e => end({ status: 0, error: NET_ERR[e.code] || str(e.message, 120) || 'The connection failed', sent: wrote && !['ECONNREFUSED', 'ENOTFOUND', 'EAI_AGAIN', 'EHOSTUNREACH', 'ENETUNREACH'].includes(e.code) }));
    req.on('socket', s => s.on('connect', () => { wrote = true; }));
    req.end(raw || undefined);
  });
}
/* Foodics' error answer in one line: "The given data was invalid. products.0.product_id: …" */
function why(r) {
  if (r.status === 0) return r.error || 'No answer';
  const d = r.data || {}, bits = [];
  if (d.message) bits.push(str(d.message, 160));
  if (d.errors && typeof d.errors === 'object') for (const [k, v] of Object.entries(d.errors).slice(0, 3)) bits.push(`${k}: ${str([].concat(v).join(' '), 120)}`);
  return bits.join(' · ') || `Foodics answered ${r.status}`;
}
/* 401: the token is no good any more (revoked, or the app was removed). Foodics asks integrations to stop at once. */
function lost(r) {
  if (r.status !== 401 || !db.token) return false;
  db.token = ''; db.lostAt = iso(); db.note = 'Foodics stopped accepting REFILL’s access (the app was disconnected or removed in Foodics). Connect again to carry on.';
  store.as(''); store.log('foodics', ['Foodics stopped accepting REFILL’s access; orders wait until it is connected again']); save(); return true;
}
async function get(path) {
  const r = await call('GET', path);
  if (r.status >= 200 && r.status < 300) return r.data || {};
  lost(r);
  throw Object.assign(fail(r.status === 403 ? `Foodics says the REFILL app may not read ${path.split('?')[0]}. Ask Foodics to add that permission to the app.` : 'Foodics: ' + why(r)), { status: 502 });
}
async function all(path, max = 40) {   // every page of a list
  const out = []; let page = 1;
  for (; page <= max; page++) {
    const d = await get(path + (path.includes('?') ? '&' : '?') + 'page=' + page);
    out.push(...(Array.isArray(d.data) ? d.data : []));
    if (!d.links || !d.links.next || !(d.meta && d.meta.last_page > page)) break;
  }
  return out;
}

/* ---------- connect ---------- */
const redirectUri = () => (SITE || '') + '/api/foodics/callback';
function startConnect(me) {
  if (!configured()) throw fail('Foodics has not given REFILL its app keys yet. See “How to connect” below.');
  if (!SITE) throw fail('SITE_URL is not set on the server, so Foodics would not know where to send you back.');
  const state = crypto.randomBytes(20).toString('hex');
  db.pending = { state, by: me.id, until: Date.now() + 10 * 60000 }; save();
  return { go: `${CONSOLE}/authorize?client_id=${encodeURIComponent(CLIENT)}&state=${state}` };
}
async function finishConnect(code) {
  const r = await call('POST', '/oauth/token', { grant_type: 'authorization_code', code, client_id: CLIENT, client_secret: SECRET, redirect_uri: redirectUri() }, '');
  const t = r.data && r.data.access_token;
  if (!(r.status >= 200 && r.status < 300) || !t) throw fail('Foodics did not hand over access: ' + why(r));
  db.token = t; db.note = ''; db.connectedAt = iso();
  await refresh();
}
/* who we are connected to, the branches, payment methods, charges, tax setting and the menu */
async function refresh() {
  const who = (await get('/v5/whoami')).data || {};
  const b = who.business || {};
  if (db.business && db.business.reference && String(db.business.reference) !== String(b.reference)) {   // another business: the old matches mean nothing there
    db.map = {}; db.extras = {}; db.set.branch = ''; db.set.pay = ''; db.set.charge = ''; db.phones = {};
  }
  db.business = { name: str(b.name, 80), reference: b.reference == null ? '' : String(b.reference), country: str(b.country_iso_code, 4) };
  db.scopes = Array.isArray(who.scopes) ? who.scopes.map(s => str(s, 60)) : [];
  db.branches = (await all('/v5/branches?filter[is_deleted]=false', 10)).map(x => ({ id: x.id, name: str(x.name, 60), ref: str(x.reference, 20) }));
  if (!db.branches.some(x => x.id === db.set.branch)) db.set.branch = db.branches.length === 1 ? db.branches[0].id : '';
  db.pays = (await all('/v5/payment_methods?filter[is_active]=true', 5)).map(x => ({ id: x.id, name: str(x.name, 60), type: x.type }));
  if (!db.pays.some(x => x.id === db.set.pay)) db.set.pay = (db.pays.find(x => x.type === 7 && /refill/i.test(x.name)) || {}).id || '';
  try { db.charges = (await all('/v5/charges', 5)).map(x => ({ id: x.id, name: str(x.name, 60), open: !!x.is_open_charge })); } catch (e) { db.charges = []; }
  if (!db.charges.some(x => x.id === db.set.charge)) db.set.charge = '';
  const s = (await get('/v5/settings')).data || {};
  db.taxIncl = !!s.tax_inclusive_pricing;
  db.products = (await all('/v5/products?filter[is_deleted]=false')).map(x => ({ id: x.id, name: str(x.name, 80), ar: str(x.name_localized, 80), sku: str(x.sku, 60), price: Number(x.price) || 0, active: x.is_active !== false }));
  db.options = (await all('/v5/modifier_options?filter[is_deleted]=false&include=modifier')).map(x => ({ id: x.id, name: str(x.name, 80), ar: str(x.name_localized, 80), sku: str(x.sku, 60), price: Number(x.price) || 0, group: str(x.modifier && x.modifier.name, 60) }));
  for (const k of Object.keys(db.map)) if (!db.products.some(p => p.id === db.map[k])) delete db.map[k];
  for (const k of Object.keys(db.extras)) if (!db.options.some(p => p.id === db.extras[k])) delete db.extras[k];
  db.menuAt = iso(); autoMatch(); save(); retryBlocked();
  for (const j of db.jobs) if (j.state === 'waiting' && !timers.has(j.id)) sched(j, 300);   // what waited for the connection
}

/* ---------- matching the menu ---------- */
const TEMP = { hot: 'Hot', iced: 'Iced' };
/* every way an item is sold: size × hot/iced. key "id|temp|size" (temp only when it is served both ways) */
function rows() {
  const out = [];
  for (const { it } of store.items()) {
    if (it.hidden) continue;
    const temps = it.serve && it.serve.length > 1 ? it.serve : [''], sizes = it.options && it.options.length ? it.options.map(o => o[0]) : [''];
    for (const t of temps) for (const s of sizes) out.push({ key: `${it.id}|${t}|${s}`, id: it.id, name: it.name, ar: it.ar || '', temp: t, size: s, label: [t === 'iced' ? 'Iced ' + it.name : it.name, s].filter(Boolean).join(' · '), product: db.map[`${it.id}|${t}|${s}`] || '' });
  }
  return out;
}
const lineKey = l => `${l.id}|${l.both ? l.temp || '' : ''}|${l.option || ''}`;
function autoMatch() {
  const by = new Map(); const put = (k, p) => { k = norm(k); if (k && !by.has(k)) by.set(k, p.id); };
  for (const p of db.products.filter(p => p.active)) { put(p.sku, p); put(p.name, p); put(p.ar, p); }
  let n = 0;
  for (const r of rows()) {
    if (db.map[r.key]) continue;
    const T = TEMP[r.temp] || '', tries = [r.key, `${T} ${r.name} ${r.size}`, `${r.name} ${r.size}`, `${r.size} ${r.name}`, `${T} ${r.name}`, `${r.name} ${T}`, r.id, r.name, r.ar].filter(x => norm(x));
    const hit = tries.map(x => by.get(norm(x))).find(Boolean);
    if (hit) { db.map[r.key] = hit; n++; }
  }
  const ob = new Map(); for (const o of db.options) for (const k of [o.sku, o.name, o.ar]) { const x = norm(k); if (x && !ob.has(x)) ob.set(x, o.id); }
  for (const x of store.extras()) { if (db.extras[x.id]) continue; const hit = [x.id, x.name, x.ar].map(k => ob.get(norm(k))).find(Boolean); if (hit) { db.extras[x.id] = hit; n++; } }
  return n;
}

/* ---------- sending an order ---------- */
const jobOf = id => db.jobs.find(j => j.id === id);
function wanted(o) {
  if (!connected() || !db.set.push) return false;
  if (o.channel === 'till' && !db.set.till) return false;
  return LIVE ? o.mode === 'live' : true;   // a sandbox account takes test orders too
}
function queue(o) {
  try {
    if (!wanted(o) || jobOf(o.id)) return;
    const j = { id: o.id, no: o.no || '', at: iso(), state: 'waiting', tries: 0, next: Date.now() };
    db.jobs.unshift(j); trim(); saveSoon(); sched(j, 0);
  } catch (e) { console.error('[foodics] not queued: ' + (e && e.stack || e)); }
}
const trim = () => { if (db.jobs.length > 300) db.jobs = db.jobs.filter((j, i) => i < 300 || j.state === 'waiting'); };
const timers = new Map();
function sched(j, ms) { clearTimeout(timers.get(j.id)); const t = setTimeout(() => { timers.delete(j.id); run(j).catch(e => console.error('[foodics] ' + (e && e.stack || e))); }, Math.max(0, ms)); if (t.unref) t.unref(); timers.set(j.id, t); }
let busy = Promise.resolve();   // one order at a time: Foodics allows 90 requests a minute
const run = j => (busy = busy.then(() => send(j)).catch(e => console.error('[foodics] ' + (e && e.stack || e))));

/* the Foodics order for a REFILL order. Throws a user error when something is not matched yet. */
function build(o) {
  if (!db.set.branch) throw fail('Choose the Foodics branch that is REFILL (Foodics → Connection).');
  if (!db.set.pay) throw fail('Choose or make the payment method website orders are paid with (Foodics → Connection).');
  const vat = r2(o.vatRate || 0) / 100, tax = n => db.taxIncl ? r2(n * (1 + vat)) : r2(n);
  const missing = [], products = [];
  for (const l of o.items) {
    const pid = db.map[lineKey(l)];
    if (!pid) { missing.push(orders.label({ ...l, extras: [], note: '' })); continue; }
    const options = [];
    for (const x of l.extras || []) {
      const oid = db.extras[x.id];
      if (!oid) { missing.push('extra “' + x.name + '”'); continue; }
      options.push({ modifier_option_id: oid, quantity: 1, unit_price: tax(x.price), total_price: r2(tax(x.price) * l.qty) });
    }
    const extrasNet = (l.extras || []).reduce((s, x) => s + x.price, 0);
    const unit = db.taxIncl && l.each != null ? r2(l.each - options.reduce((s, x) => s + x.unit_price, 0)) : r2(l.unit - extrasNet);
    products.push({ product_id: pid, quantity: l.qty, unit_price: unit, total_price: r2(unit * l.qty), options, ...(l.note ? { kitchen_notes: str(l.note, 120) } : {}) });
  }
  if (missing.length) throw fail('Not matched to Foodics yet: ' + [...new Set(missing)].slice(0, 6).join(', ') + '. Match them in Foodics → Menu, and the order goes by itself.');
  const charges = (o.charges || []).filter(c => c.amount > 0), fee = charges.reduce((s, c) => s + c.amount, 0);
  const notes = [`REFILL #${o.no || o.id}`, o.name, o.phone, o.channel === 'till' ? 'till' : 'website', o.type === 'delivery' && o.address ? 'Deliver to: ' + o.address : '', fee && !db.set.charge ? `Delivery fee ${fee} EGP` : '', o.tip ? `Tip ${o.tip} EGP` : ''].filter(Boolean);
  const out = {
    type: o.type === 'delivery' ? 3 : o.table ? 1 : 2, branch_id: db.set.branch, guests: 1,
    customer_notes: str(notes.join(' · '), 250), ...(o.note ? { kitchen_notes: str(o.note, 250) } : {}),
    meta: { '3rd_party_order_number': String(o.no || o.id), refill_order_id: o.id },
    products,
    ...(o.discount > 0 ? { discount_type: 1, discount_amount: r2(o.discount) } : {}),
    ...(fee && db.set.charge ? { charges: [{ charge_id: db.set.charge, amount: r2(fee) }] } : {}),
    payments: [{ payment_method_id: db.set.pay, amount: r2(o.total), tendered: r2(o.total), tips: r2(o.tip || 0), meta: { refill_order_id: o.id } }],
    total_price: r2(o.total),
  };
  if (o.channel !== 'till' && o.pickup && /^\d{1,3}$/.test(String(o.pickup))) out.due_at = utc(Date.parse(o.paidAt || o.createdAt) + Number(o.pickup) * 60000);
  return out;
}
/* a Foodics customer for the mobile number, when the app may make one (customers.write). Never stops the order. */
async function customerFor(o) {
  const phone = String(o.phone || '').replace(/\D/g, '').replace(/^20/, '').replace(/^0/, '');
  if (!phone || !can('customers.write')) return null;
  if (db.phones[phone]) return db.phones[phone];
  let r = await call('POST', '/v5/customers', { name: str(o.name, 60) || 'REFILL customer', dial_code: 20, phone });
  let id = r.status >= 200 && r.status < 300 && r.data && r.data.data && r.data.data.id;
  if (!id && r.status === 422 && can('customers.list')) {   // there already
    r = await call('GET', '/v5/customers?filter[phone]=' + encodeURIComponent(phone));
    const hit = r.data && Array.isArray(r.data.data) && r.data.data[0]; id = hit && hit.id;
  }
  if (id) { db.phones[phone] = id; if (Object.keys(db.phones).length > 5000) db.phones = {}; }
  return id || null;
}
async function send(j, force) {
  if (!force && j.state !== 'waiting') return;
  const o = orders.get(j.id);
  if (!o) { j.state = 'failed'; j.error = 'The order is no longer here'; return saveSoon(); }
  if (!connected()) { j.error = 'Waiting for Foodics to be connected'; return saveSoon(); }
  let body;
  try { body = build(o); } catch (e) { if (!e.user) throw e; j.state = 'blocked'; j.error = e.message; j.at = iso(); return saveSoon(); }
  try {
    const cid = await customerFor(o);
    if (cid) {
      body.customer_id = cid;
      if (body.type === 3 && o.address && can('customers.write')) {
        const a = await call('POST', '/v5/addresses', { name: 'REFILL', description: str(o.address, 250), customer_id: cid });
        const aid = a.status >= 200 && a.status < 300 && a.data && a.data.data && a.data.data.id;
        if (aid) body.customer_address_id = aid;
      }
    }
  } catch (e) { /* the order goes without a customer */ }
  if (body.type === 3 && !body.customer_address_id) body.type = 2;   // Foodics needs a saved address for delivery; the address is in the notes
  j.tries++; j.at = iso(); j.state = 'sending'; saveSoon();
  const r = await call('POST', '/v5/orders', body);
  if (r.status >= 200 && r.status < 300 && r.data && r.data.data && r.data.data.id) {
    const d = r.data.data;
    Object.assign(j, { state: 'sent', foodics: d.id, ref: str(d.reference || d.number, 30), error: '', sentAt: iso() });
    delete j.next; return saveSoon();
  }
  if (lost(r)) { j.state = 'waiting'; j.tries--; j.error = 'Waiting for Foodics to be connected again'; return saveSoon(); }
  if (r.status === 0 && r.sent) {   // it may be in Foodics already: a person checks before it is sent again
    Object.assign(j, { state: 'unsure', error: r.error + '. It may have reached Foodics: look for REFILL #' + (o.no || o.id) + ' there before you press Send again.' }); return saveSoon();
  }
  const again = r.status === 0 || r.status === 429 || r.status >= 500;
  if (again && j.tries < TRIES) {
    const wait = r.status === 429 && r.retryAfter ? r.retryAfter * 1000 + 500 : BACKOFF[j.tries - 1];
    Object.assign(j, { state: 'waiting', error: why(r) + ' · tried ' + j.tries + ' of ' + TRIES, next: Date.now() + wait }); sched(j, wait); return saveSoon();
  }
  Object.assign(j, { state: 'failed', error: r.status === 403 ? 'Foodics refused: the REFILL app may not create orders. Ask Foodics to add the orders permission.' : why(r) });
  store.as(''); store.log('foodics', [`Order #${o.no || o.id} could not be sent to Foodics: ${j.error}`]); saveSoon();
}
/* after a match is made: the orders that were waiting for it go */
function retryBlocked() { for (const j of db.jobs) if (j.state === 'blocked') { j.state = 'waiting'; j.error = ''; sched(j, 500); } }

/* ---------- Foodics → REFILL ---------- */
let menuSoon = null;
async function onEvent(b) {
  if (!connected() || !b || typeof b !== 'object') return;
  if (!db.business || String((b.business || {}).reference) !== String(db.business.reference)) { db.strays = (db.strays || 0) + 1; return saveSoon(); }   // not our business: ignored
  db.hookAt = iso(); db.hookEvent = str(b.event, 40); saveSoon();
  const ev = String(b.event || '');
  if (ev === 'menu.updated') { clearTimeout(menuSoon); menuSoon = setTimeout(() => refresh().catch(e => console.error('[foodics] menu: ' + e.message)), 60000); if (menuSoon.unref) menuSoon.unref(); return; }
  const fid = b.order && b.order.id, j = fid && db.jobs.find(x => x.foodics === fid);
  if (!j) return;
  const r = await call('GET', '/v5/orders/' + encodeURIComponent(fid));   // the body is not trusted: read it back
  if (!(r.status >= 200 && r.status < 300) || !r.data || !r.data.data) { lost(r); return; }
  const f = r.data.data, o = orders.get(j.id);
  j.fstatus = f.status;
  if (o && o.status === 'paid' && (f.kitchen_done_at || f.delivery_status >= 2 || f.status === 4)) { orders.adminSet(o.id, 'ready'); j.readyFrom = 'foodics'; }
  if ([3, 5, 7].includes(f.status) && !j.warned) {
    j.warned = true; const word = { 3: 'declined', 5: 'returned', 7: 'voided' }[f.status];
    store.as(''); store.log('foodics', [`Order #${j.no || j.id} was ${word} in Foodics. It is still paid here: refund it in Orders if it will not be made.`]);
  }
  saveSoon();
}

/* ---------- public addresses: /api/foodics/callback and /api/foodics/webhook/<key> ---------- */
function handle(req, res, p, url) {
  if (p === '/api/foodics/callback') {
    const back = (msg, ok) => { res.writeHead(303, { ...HEAD, Location: '/admin#foodics' }); res.end(); if (msg) { db.note = ok ? '' : msg; db.flash = msg; save(); } };
    const sess = accounts.fromRequest(req), pend = db.pending, state = String(url.searchParams.get('state') || ''), code = String(url.searchParams.get('code') || '');
    db.pending = null;
    if (!pend || pend.until < Date.now() || !state || state.length !== pend.state.length || !crypto.timingSafeEqual(Buffer.from(state), Buffer.from(pend.state))) return back('That link was old or not from this panel. Press Connect again.'), true;
    if (!sess || sess.user.id !== pend.by || !accounts.can(sess.user, 'api')) return back('Sign in to the panel as the person who pressed Connect, then press Connect again.'), true;
    if (!code) return back(url.searchParams.get('error') ? 'Foodics access was not allowed.' : 'Foodics sent no code back. Press Connect again.'), true;
    finishConnect(code).then(() => {
      store.as(sess.user.name); store.log('foodics', [`Connected to Foodics: ${db.business.name} (${LIVE ? 'live' : 'sandbox'})`]);
      back('Connected to ' + (db.business.name || 'Foodics'), true);
    }, e => { console.error('[foodics] connect: ' + e.message); back(e.user ? e.message : 'Connecting to Foodics did not work. Try again.'); });
    return true;
  }
  if (p.startsWith('/api/foodics/webhook/')) {
    const key = p.slice('/api/foodics/webhook/'.length);
    if (req.method !== 'POST') { res.writeHead(405, { ...HEAD, Allow: 'POST' }); res.end('{}'); return true; }
    const ok = key.length === db.key.length && crypto.timingSafeEqual(Buffer.from(key), Buffer.from(db.key));
    const chunks = []; let size = 0, big = false;
    req.on('data', c => { size += c.length; if (size > 512 * 1024) big = true; else chunks.push(c); });
    req.on('end', () => {
      res.writeHead(ok ? 200 : 404, HEAD); res.end(ok ? '{"ok":true}' : '{}');   // Foodics wants an answer within 5 seconds; the work comes after
      if (!ok || big) return;
      let b = null; try { b = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch (e) { return; }
      onEvent(b).catch(e => console.error('[foodics] webhook: ' + e.message));
    });
    return true;
  }
  return false;
}

/* ---------- the panel: /api/admin/foodics (owner: the "api" permission) ---------- */
const jobView = j => { const o = orders.get(j.id); return { id: j.id, no: j.no || (o && o.no) || '', name: o ? o.name || '' : '', total: o ? o.total : 0, state: j.state, error: j.error || '', tries: j.tries, at: j.at, sentAt: j.sentAt || null, foodics: j.foodics || '', ref: j.ref || '', ready: j.readyFrom === 'foodics' }; };
function state() {
  const flash = db.flash || ''; if (flash) { db.flash = ''; saveSoon(); }
  return {
    configured: configured(), live: LIVE, site: !!SITE, redirect: redirectUri(), webhook: SITE ? `${SITE}/api/foodics/webhook/${db.key}` : '',
    connected: connected(), connectedAt: db.connectedAt || null, note: db.note || '', flash, business: db.business || null, scopes: db.scopes || [],
    branches: db.branches, pays: db.pays, charges: db.charges, taxIncl: !!db.taxIncl, menuAt: db.menuAt || null, set: db.set,
    rows: rows(), extras: store.extras().filter(x => !x.off).map(x => ({ id: x.id, name: x.name, price: x.price, option: db.extras[x.id] || '' })),
    products: db.products, options: db.options, jobs: db.jobs.slice(0, 80).map(jobView),
    counts: { sent: db.jobs.filter(j => j.state === 'sent').length, waiting: db.jobs.filter(j => ['waiting', 'sending'].includes(j.state)).length, problem: db.jobs.filter(j => ['failed', 'blocked', 'unsure'].includes(j.state)).length },
    hookAt: db.hookAt || null, hookEvent: db.hookEvent || '', mode: orders.mode(),
  };
}
function later(ctx, promise) {
  const res = ctx.res;
  promise.then(out => { if (!res.headersSent) { res.writeHead(200, HEAD); res.end(JSON.stringify({ ...state(), ...(out || {}) })); } },
    e => { if (!e.user) console.error('[foodics] ' + (e && e.stack || e)); if (!res.headersSent) { res.writeHead(e.user ? (e.status || 400) : 500, HEAD); res.end(JSON.stringify({ error: e.user ? e.message : 'That did not work. Please try again.' })); } });
}
const admin = {
  perm: 'api',
  get() { return state(); },
  post(ctx, b) {
    store.as(ctx.me.name);
    if (b.connect) return { ...state(), ...startConnect(ctx.me) };
    if (b.disconnect) {
      const t = db.token; db.token = ''; db.note = ''; db.business = db.business || null; save();
      if (t) call('POST', '/oauth/revoke', {}, t).catch(() => {});
      store.log('foodics', ['Disconnected from Foodics']); return state();
    }
    if (!connected()) throw fail('Connect Foodics first.');
    if (b.sync) return later(ctx, refresh().then(() => ({ synced: true })));
    if (b.makePay) {
      if (!can('orders.limited.pay') && !can('admin.write')) throw fail('The REFILL app may not make payment methods in Foodics. Make one called “REFILL website” in the Foodics console (type: other), then press Refresh.');
      return later(ctx, call('POST', '/v5/payment_methods', { name: 'REFILL website', code: 'refill_web', type: 7, is_active: true, auto_open_drawer: false }).then(async r => {
        if (!(r.status >= 200 && r.status < 300) || !r.data || !r.data.data) { lost(r); throw fail('Foodics: ' + why(r)); }
        db.set.pay = r.data.data.id; store.log('foodics', ['Made the “REFILL website” payment method in Foodics']); await refresh(); return { made: true };
      }));
    }
    if (b.set && typeof b.set === 'object') {
      const s = b.set;
      if (s.branch !== undefined) { if (s.branch && !db.branches.some(x => x.id === s.branch)) throw fail('That branch is not in Foodics.'); db.set.branch = String(s.branch || ''); }
      if (s.pay !== undefined) { if (s.pay && !db.pays.some(x => x.id === s.pay)) throw fail('That payment method is not in Foodics.'); db.set.pay = String(s.pay || ''); }
      if (s.charge !== undefined) { if (s.charge && !db.charges.some(x => x.id === s.charge)) throw fail('That charge is not in Foodics.'); db.set.charge = String(s.charge || ''); }
      if (s.push !== undefined) {
        if (s.push && (!db.set.branch || !db.set.pay)) throw fail('Choose the branch and the payment method first.');
        if (!!s.push !== db.set.push) store.log('foodics', [s.push ? 'Website orders now go to Foodics' : 'Website orders no longer go to Foodics']);
        db.set.push = !!s.push;
      }
      if (s.till !== undefined) db.set.till = !!s.till;
      save(); retryBlocked(); return state();
    }
    if (b.map && typeof b.map === 'object') {
      const key = String(b.map.key || ''), pid = String(b.map.product || '');
      if (!rows().some(r => r.key === key)) throw fail('That item is not on the menu any more.');
      if (pid && !db.products.some(p => p.id === pid)) throw fail('That product is not in Foodics. Press Refresh.');
      if (pid) db.map[key] = pid; else delete db.map[key];
      save(); retryBlocked(); return state();
    }
    if (b.extra && typeof b.extra === 'object') {
      const id = String(b.extra.id || ''), oid = String(b.extra.option || '');
      if (!store.extra(id)) throw fail('That extra is not on the menu any more.');
      if (oid && !db.options.some(p => p.id === oid)) throw fail('That modifier option is not in Foodics. Press Refresh.');
      if (oid) db.extras[id] = oid; else delete db.extras[id];
      save(); retryBlocked(); return state();
    }
    if (b.auto) { const n = autoMatch(); save(); retryBlocked(); return { ...state(), matched: n }; }
    if (b.send) {
      const o = orders.get(String(b.send)); if (!o) throw fail('That order is not here.');
      let j = jobOf(o.id);
      if (j && j.state === 'sent') throw fail(`Order #${o.no} is in Foodics already (${j.ref || j.foodics}).`);
      if (j && j.state === 'sending') throw fail('It is being sent right now.');
      if (!j) { j = { id: o.id, no: o.no || '', at: iso(), state: 'waiting', tries: 0 }; db.jobs.unshift(j); trim(); }
      j.state = 'waiting'; j.tries = 0; j.error = '';
      store.log('foodics', [`Order #${o.no || o.id} sent to Foodics by hand`]);
      return later(ctx, (busy = busy.then(() => send(j, true))).then(() => ({ sent: j.state === 'sent', job: jobView(j) })));
    }
    throw fail('That did not work. Please try again.');
  },
  backup: () => ({ connected: connected(), live: LIVE, business: db.business || null, set: db.set, map: db.map, extras: db.extras, jobs: db.jobs.map(jobView) }),
};

function connect(x) {
  orders = x.orders;
  orders.on('paid', queue);
  for (const j of db.jobs) if (j.state === 'sending') { j.state = 'unsure'; j.error = 'The server restarted while this was being sent. Look for it in Foodics before you press Send again.'; }
  for (const j of db.jobs) if (j.state === 'waiting') sched(j, Math.max(0, (j.next || 0) - Date.now()) + 2000);   // what was still waiting when the server stopped
  saveSoon();
}

module.exports = { handle, connect, admin, _test: { build, rows, lineKey, autoMatch, db: () => db, onEvent, norm } };
