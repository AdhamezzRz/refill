/* REFILL · offers: happy hours, promotions, coupons and the till's named discounts (/admin → Offers).
   Zero dependencies. The rules live in data/offers.json; the sum itself is public/js/offers-core.js, the same file the
   website's bag and the till run, so the customer sees the number the server will charge.

   How often a coupon or a promotion was used is counted from the paid orders themselves (orders.json), so a refunded
   order gives its use back and nothing can drift out of step. */
'use strict';
const crypto = require('crypto');
const store = require('./store');
const core = require('./public/js/offers-core.js');

const FILE = 'offers.json', fail = store.fail;
let orders = null;
let db = store.read(FILE, null);
if (!db || !Array.isArray(db.rules)) db = { rules: [] };
const save = () => store.write(FILE, db);
/* imports.js checks a whole file with the same code as the panel, on a copy: nothing is kept */
const trial = fn => { const real = db; db = JSON.parse(JSON.stringify(db)); try { return fn(); } finally { db = real; } };

const TILL = true;   // the till's own discounts and the "website or till" choice show in the panel once the till is there
const KINDS = ['event', 'promo', 'coupon', 'discount'], CHANNELS = ['online', 'till'];
const KIND = { event: 'Happy hour', promo: 'Promotion', coupon: 'Coupon', discount: 'Till discount' };
const PAID = new Set(['paid', 'ready', 'collected']);
const str = (s, max) => String(s == null ? '' : s).replace(/[\u0000-\u001f\u007f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
const isDay = s => /^\d{4}-\d{2}-\d{2}$/.test(String(s || '')) && !isNaN(new Date(s + 'T12:00:00Z'));
const phoneKey = p => String(p || '').replace(/\D/g, '').slice(-10);
const codeOf = s => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 20);
const now = (d = new Date()) => { const c = orders.cairo(d); return { day: c.day, minutes: c.minutes, weekday: new Date(c.day + 'T12:00:00Z').getUTCDay() }; };

/* ---------- checking a rule the panel sends ---------- */
function scopeOf(s, what) {
  if (!s || s.all) return { all: true };
  const menu = store.menu(), secs = new Set(menu.sections.map(x => x.id)), groups = new Set(), items = new Set();
  menu.sections.forEach(x => x.groups.forEach(g => { groups.add(g.id); g.items.forEach(it => items.add(it.id)); }));
  const list = (v, known) => [...new Set((Array.isArray(v) ? v : []).map(String).filter(k => known.has(k)))].slice(0, 400);
  const out = { secs: list(s.secs, secs), groups: list(s.groups, groups), items: list(s.items, items) };
  if (!out.secs.length && !out.groups.length && !out.items.length) throw fail(`Choose ${what}, or pick “Everything on the menu”.`);
  return out;
}
function normalize(x, old) {
  x = x && typeof x === 'object' ? x : {};
  const kind = old ? old.kind : String(x.kind || '');
  if (!KINDS.includes(kind)) throw fail('Choose what kind of offer this is.');
  const name = str(x.name, 50); if (!name) throw fail('Give it a name. Customers see it on their order.');
  const num = (v, lo, hi, msg) => { const n = Math.round(Number(v) * 100) / 100; if (!(n >= lo && n <= hi)) throw fail(msg); return n; };
  const int = (v, lo, hi, msg) => { const n = Number(v || 0); if (!Number.isInteger(n) || n < lo || n > hi) throw fail(msg); return n; };
  const r = { id: old ? old.id : 'of' + crypto.randomBytes(5).toString('hex'), kind, name, on: x.on !== false, createdAt: old ? old.createdAt : new Date().toISOString() };
  if (str(x.note, 120)) r.note = str(x.note, 120);
  /* when */
  r.from = isDay(x.from) ? x.from : ''; r.to = isDay(x.to) ? x.to : '';
  if (r.from && r.to && r.to < r.from) throw fail('The last day is before the first day.');
  r.days = [...new Set((Array.isArray(x.days) ? x.days : []).map(Number).filter(d => Number.isInteger(d) && d >= 0 && d <= 6))].sort();
  if (r.days.length === 7) r.days = [];
  const s = x.start === '' || x.start == null ? null : Number(x.start), e = x.end === '' || x.end == null ? null : Number(x.end);
  if ((s == null) !== (e == null)) throw fail('Set both the start time and the end time, or neither.');
  if (s === 0 && e === 1440) { r.start = null; r.end = null; }   // midnight to midnight is all day
  else if (s != null) { if (!Number.isInteger(s) || !Number.isInteger(e) || s < 0 || s > 1439 || e < 0 || e > 1440 || s === e) throw fail('The start and end times do not make a time window.'); r.start = s; r.end = e; }
  else { r.start = null; r.end = null; }
  r.channels = kind === 'discount' ? ['till'] : CHANNELS.filter(c => Array.isArray(x.channels) && x.channels.includes(c));
  if (r.channels.length === CHANNELS.length) r.channels = [];
  const money = () => {
    r.mode = x.mode === 'amount' ? 'amount' : 'percent';
    r.value = r.mode === 'amount' ? num(x.value, 1, 100000, 'Type how many pounds come off.') : num(x.value, 1, 100, 'Type a percentage from 1 to 100.');
    r.max = r.mode === 'percent' && x.max ? num(x.max, 1, 100000, 'The most it can take off must be a number of pounds.') : 0;
    r.min = x.min ? num(x.min, 1, 100000, 'The smallest order it works on must be a number of pounds.') : 0;
  };
  if (kind === 'event') {
    r.mode = ['percent', 'amount', 'fixed', 'only'].includes(x.mode) ? x.mode : 'percent';
    r.scope = scopeOf(x.scope, 'the items it changes');
    if (r.mode === 'only') { if (r.start == null && !r.days.length) throw fail('“Served only at these times” needs days or hours.'); if (r.scope.all) throw fail('Choose the items that are served only at these times.'); }
    else r.value = r.mode === 'percent' ? num(x.value, 1, 95, 'Type a percentage from 1 to 95.') : num(x.value, 1, 100000, r.mode === 'fixed' ? 'Type the happy-hour price.' : 'Type how many pounds come off the price.');
    r.show = x.show !== false;
  } else if (kind === 'promo') {
    r.type = ['off', 'bxgy', 'bundle'].includes(x.type) ? x.type : 'off';
    r.scope = scopeOf(x.scope, r.type === 'off' ? 'what it takes money off' : 'what the customer buys');
    if (r.type === 'off') { money(); r.minQty = x.minQty ? int(x.minQty, 1, 50, 'The number of items must be between 1 and 50.') : 0; }
    else {
      r.buy = int(x.buy, 1, 20, 'How many does the customer buy? Type a number from 1 to 20.');
      r.get = int(x.get, r.type === 'bundle' ? 0 : 1, 20, 'How many does the customer get? Type a number from 1 to 20.');
      r.getScope = r.get && x.getScope && !x.getScope.same ? scopeOf(x.getScope, 'what the customer gets') : null;
      r.value = r.type === 'bundle' ? num(x.value, 1, 100000, 'Type the price of the set.') : num(x.value, 1, 100, 'Type a percentage from 1 to 100 (100 = free).');
      r.limit = x.limit ? int(x.limit, 1, 20, 'How many times on one order? Type a number from 1 to 20, or leave it empty.') : 0;
      r.min = x.min ? num(x.min, 1, 100000, 'The smallest order it works on must be a number of pounds.') : 0;
      if (r.type === 'bundle' && r.buy + r.get < 2) throw fail('A set needs at least two items.');
    }
    r.show = x.show !== false;
  } else if (kind === 'coupon') {
    r.code = codeOf(x.code);
    if (r.code.length < 3) throw fail('The code needs at least 3 letters or digits, like WELCOME10.');
    if (db.rules.some(o => o.kind === 'coupon' && o.code === r.code && o.id !== r.id)) throw fail(`Another coupon already uses the code ${r.code}.`);
    r.scope = scopeOf(x.scope, 'what it takes money off'); money();
    r.combine = !!x.combine; r.firstOrder = !!x.firstOrder;
    r.uses = x.uses ? int(x.uses, 1, 1000000, 'How many times it can be used must be a whole number.') : 0;
    r.perPerson = x.perPerson ? int(x.perPerson, 1, 1000, 'How many times one customer can use it must be a whole number.') : 0;
  } else { r.scope = { all: true }; money(); r.min = 0; r.max = 0; }
  return r;
}

/* ---------- counting from the orders ---------- */
const mine = () => orders.all().filter(o => o.mode === orders.mode() && PAID.has(o.status));
function stats() {
  const m = new Map(), at = id => { if (!m.has(id)) m.set(id, { uses: 0, amount: 0, last: '' }); return m.get(id); };
  for (const o of mine()) {
    for (const d of o.discounts || []) if (d.id) { const s = at(d.id); s.uses++; s.amount += d.amount; if ((o.paidAt || '') > s.last) s.last = o.paidAt; }
    const seen = new Set();
    for (const l of o.items) if (l.eventId) { const s = at(l.eventId); s.amount += ((l.wasEach || 0) - (l.each || 0)) * l.qty; if (!seen.has(l.eventId)) { seen.add(l.eventId); s.uses++; if ((o.paidAt || '') > s.last) s.last = o.paidAt; } }
  }
  return m;
}
const usesOf = (id, phone) => { const k = phoneKey(phone); return mine().filter(o => (o.discounts || []).some(d => d.id === id) && (!phone || phoneKey(o.phone) === k)).length; };

/* ---------- coupons ---------- */
function coupon(code, phone, channel) {
  const c = codeOf(code), r = c && db.rules.find(x => x.kind === 'coupon' && x.code === c), t = now();
  if (!r || r.on === false) throw fail('That code is not valid.');
  if (r.from && t.day < r.from) throw fail('That code does not work yet.');
  if (r.to && t.day > r.to) throw fail('That code has ended.');
  if (r.channels.length && !r.channels.includes(channel)) throw fail(channel === 'online' ? 'That code works at the bar only.' : 'That code works for online orders only.');
  if (!core.active(r, t, channel)) throw fail(`That code works ${core.whenText(r).toLowerCase()}.`);
  if (r.uses && usesOf(r.id) >= r.uses) throw fail('That code has been used up.');
  const k = phoneKey(phone);
  if (k.length === 10) {
    if (r.perPerson && usesOf(r.id, phone) >= r.perPerson) throw fail(r.perPerson === 1 ? 'You have already used that code.' : `That code works ${r.perPerson} times for each customer, and you have used them.`);
    if (r.firstOrder && mine().some(o => phoneKey(o.phone) === k)) throw fail('That code is for a first order.');
  }
  return r;
}

/* ---------- the sum for a set of order lines (made by orders.js) ---------- */
const auto = channel => db.rules.filter(r => (r.kind === 'event' || r.kind === 'promo') && r.on !== false && (!r.channels.length || r.channels.includes(channel)));
function quote(lines, { channel = 'online', coupon: c = null, manual = null, at = null } = {}) {
  return core.price({ lines: lines.map(l => ({ id: l.id, sec: l.sid, grp: l.gid, qty: l.qty, base: l.menuBase, extras: (l.extras || []).map(x => x.price), free: l.free || 0 })),
    rules: auto(channel), now: at || now(), channel, vat: store.vat(), coupon: c, manual });
}
/* what the website and the till need to run the same sum: the rules that apply by themselves */
const strip = r => { const { createdAt, ...o } = r; return o; };
const publicRules = channel => { const t = now(); return auto(channel).filter(r => !(r.to && t.day > r.to)).map(strip); };
const discounts = () => db.rules.filter(r => r.kind === 'discount' && r.on !== false).map(strip);

/* ---------- /api/coupon: the bag checks a code before paying ---------- */
const hits = new Map();
function limited(req, max) {
  const ip = String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',')[0].trim();
  const t = Date.now(), list = (hits.get(ip) || []).filter(x => t - x < 10 * 60 * 1000);
  list.push(t); hits.set(ip, list); if (hits.size > 5000) hits.clear();
  return list.length > max;
}
function handle(req, res, p) {
  if (p !== '/api/coupon') return false;
  const json = (status, obj) => { res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' }); res.end(JSON.stringify(obj)); };
  if (req.method !== 'POST') return json(405, { error: 'POST only' }), true;
  if (limited(req, 30)) return json(429, { error: 'Too many tries. Give it a few minutes.' }), true;
  let size = 0; const chunks = [];
  req.on('data', c => { size += c.length; if (size > 1024) req.destroy(); else chunks.push(c); });
  req.on('end', () => {
    let b; try { b = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch (e) { return json(400, { error: 'Bad request' }); }
    try { const r = coupon(b && b.code, b && b.phone, 'online'); json(200, { coupon: strip(r) }); }
    catch (e) { if (!e.user) console.error('[offers] ' + e.stack); json(e.user ? 400 : 500, { error: e.user ? e.message : 'That did not work. Please try again.' }); }
  });
  return true;
}

/* ---------- /admin → Offers ---------- */
function tree() {
  return store.menu().sections.map(s => ({ id: s.id, title: s.title, groups: s.groups.map(g => ({ id: g.id, title: g.title, items: g.items.map(it => ({ id: it.id, name: it.name, hidden: !!it.hidden })) })) }));
}
function view() {
  const st = stats(), t = now();
  return { till: TILL, rules: db.rules.map(r => ({ ...r, state: core.state(r, t), when: core.whenText(r), gives: core.gives(r), used: st.get(r.id) || { uses: 0, amount: 0, last: '' } })), tree: tree(), vat: store.vat(), today: t.day };
}
const tell = r => `${KIND[r.kind]} “${r.name}”${r.kind === 'coupon' ? ' (' + r.code + ')' : ''}`;
const admin = {
  perm: 'offers',
  get: () => view(),
  post(ctx, b) {
    b = b || {};
    if (b.save) {
      const old = b.save.id ? db.rules.find(r => r.id === String(b.save.id)) : null;
      if (b.save.id && !old) throw fail('That offer no longer exists.');
      if (!old && db.rules.length >= 200) throw fail('There are 200 offers already. Remove the old ones first.');
      const r = normalize(b.save, old);
      if (old) db.rules[db.rules.indexOf(old)] = r; else db.rules.unshift(r);
      save(); store.log('offers', [`${tell(r)} ${old ? 'edited' : 'added'}: ${core.gives(r)}${core.whenText(r) ? ', ' + core.whenText(r).toLowerCase() : ''}`]);
      return { ...view(), saved: r.id };
    }
    const r = db.rules.find(x => x.id === String(b.id || ''));
    if (!r) throw fail('That offer no longer exists.');
    if (b.action === 'on' || b.action === 'off') { r.on = b.action === 'on'; save(); store.log('offers', [`${tell(r)} switched ${b.action}`]); }
    else if (b.action === 'remove') { db.rules = db.rules.filter(x => x !== r); save(); store.log('offers', [`${tell(r)} removed`]); }
    else if (b.action === 'copy') {
      const c = { ...JSON.parse(JSON.stringify(r)), id: 'of' + crypto.randomBytes(5).toString('hex'), name: str(r.name + ' (copy)', 50), on: false, createdAt: new Date().toISOString() };
      if (c.kind === 'coupon') { let n = 2; while (db.rules.some(x => x.code === codeOf(r.code.slice(0, 18) + n))) n++; c.code = codeOf(r.code.slice(0, 18) + n); }
      db.rules.splice(db.rules.indexOf(r), 0, c); save(); store.log('offers', [`${tell(r)} copied`]);
      return { ...view(), saved: c.id };
    }
    else throw fail('That did not work. Please try again.');
    return view();
  },
};
/* a menu item that was removed leaves the offers that named it */
function menuChanged() {
  let changed = false;
  for (const r of db.rules) for (const k of ['scope', 'getScope']) {
    const s = r[k]; if (!s || s.all) continue;
    const before = JSON.stringify(s);
    try { r[k] = scopeOf(s, 'x'); } catch (e) { r[k] = { secs: [], groups: [], items: [] }; if (r.on !== false) { r.on = false; store.log('offers', [`${tell(r)} switched off: what it applied to is no longer on the menu`]); } }
    if (JSON.stringify(r[k]) !== before) changed = true;
  }
  if (changed) save();
}
const connect = o => { orders = o; };
/* one row of an imported file (imports.js): a coupon, found by its code. What the row leaves empty stays as it is. */
function importCoupon(x) {
  const code = codeOf(x.code); if (code.length < 3) throw fail('The code needs at least 3 letters or digits, like WELCOME10.');
  const old = db.rules.find(r => r.kind === 'coupon' && r.code === code);
  if (!old && db.rules.length >= 200) throw fail('There are 200 offers already. Remove the old ones first.');
  const next = old ? JSON.parse(JSON.stringify(old)) : { kind: 'coupon', name: code, scope: { all: true }, mode: 'percent', on: true, channels: [] };
  for (const [k, v] of Object.entries(x)) if (v != null) next[k] = v;
  next.code = code;
  const r = normalize(next, old);
  if (old && JSON.stringify(r) === JSON.stringify(old)) return { isNew: false };
  if (old) db.rules[db.rules.indexOf(old)] = r; else db.rules.unshift(r);
  save(); store.log('offers', [`${tell(r)} ${old ? 'edited' : 'added'}: ${core.gives(r)}${core.whenText(r) ? ', ' + core.whenText(r).toLowerCase() : ''}`]);
  return { isNew: !old };
}
module.exports = { handle, connect, admin, trial, importCoupon, quote, coupon, publicRules, discounts, stats, now, menuChanged, all: () => db.rules, core, KIND, _test: { normalize } };
