/* REFILL · the till (/pos): in-store sales, payments, shifts and the cash drawer, tables and open bills, refunds.
   Zero dependencies. Kept in data/till.json (the setup, the shifts, the open bills). A sale is an order like any other,
   saved with the online orders (orders.js) with channel "till", so the reports, the Refill Card, the offers and the stock see one list.

   Who can do what (accounts.js): "till" sells, opens and closes a shift; "discount" types a free discount; "refund" refunds;
   "shifts" opens /admin → Till (every shift, gift cards, tables, payment methods, the receipt).

   Money
     - Prices come from the live menu and the offers (offers.js), exactly as on the website: the tablet shows a sum, the server does it again.
     - A bill = the items after discounts + charges (delivery fee, service). A tip is on top and is never a sale.
     - Payments must add up to the bill + tip. Cash keeps what was handed over and the change.
     - A gift card is a way to pay; selling one is cash in, not a sale (gifts.js).
     - A shift belongs to a till (a drawer). Expected cash = opening cash + cash payments + cash in − cash out − cash refunds.
   Every sale carries the tablet's own id (uid): sending it twice (a bad connection) never makes two orders. */
'use strict';
const crypto = require('crypto');
const store = require('./store');
const offers = require('./offers');
const gifts = require('./gifts');
const accounts = require('./accounts');

const FILE = 'till.json', fail = store.fail;
let orders = null, wallet = null, admin = null, customers = null;
const connect = x => { orders = x.orders; wallet = x.wallet; admin = x.admin; customers = x.customers || null; if (orders.setDelivery) orders.setDelivery(onlineDelivery); };

const r2 = n => Math.round(n * 100) / 100;
const str = (s, max) => String(s == null ? '' : s).replace(/[\u0000-\u001f\u007f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
const slug = s => String(s || '').toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 24);
const money = (v, max = 100000) => { const n = r2(Number(v)); return Number.isFinite(n) && n >= 0 && n <= max ? n : NaN; };
const deny = msg => Object.assign(fail(msg), { status: 403 });
const iso = () => new Date().toISOString();
const sum = (list, f) => r2(list.reduce((s, x) => s + (f(x) || 0), 0));
const PAID = new Set(['paid', 'ready', 'collected']);
const TYPES = ['takeaway', 'dinein', 'delivery'], TYPE_NAME = { takeaway: 'Takeaway', dinein: 'Dine in', delivery: 'Delivery' };
const KINDS = ['cash', 'card', 'transfer', 'other'];
const GIFT = { id: 'gift', name: 'Gift card', kind: 'gift' };

/* ---------- the setup: what /admin → Till saves ---------- */
const DEFAULTS = () => ({
  tills: [{ id: 't1', name: 'Till 1' }],
  methods: [{ id: 'cash', name: 'Cash', kind: 'cash', on: true }, { id: 'card', name: 'Card machine', kind: 'card', on: true },
    { id: 'instapay', name: 'InstaPay', kind: 'transfer', on: true }, { id: 'wallet', name: 'Mobile wallet', kind: 'transfer', on: false }],
  sources: [],     // delivery apps: { id, name, paid (the customer paid the app), fee (% the app keeps) }
  areas: [],       // { id, name, tables: [{ id, name, seats }] }
  zones: [],       // delivery zones: { id, name, fee, min, on }
  online: false,   // the website offers delivery to these zones too (orders.js checkout)
  onlineNote: '',  // a short line the website shows with it, e.g. "About 45 minutes"
  service: 0,      // % added to a dine-in bill; 0 = none
  tips: true,      // the till asks for a tip
  bar: false,      // till orders also show on the bar screen (/bar) as "being made"
  shift: true,     // a sale needs an open shift
  blind: false,    // closing a shift: the cashier counts the drawer without being told what it should hold
  gift: true,      // gift cards are sold and taken
  quick: [50, 100, 200],
  receipt: { title: 'REFILL', lines: ['Specialty coffee & bakehouse', 'El Shorouk, New Cairo'], tax: '', phone: '', foot: 'Thank you. See you for a refill.' },
});
let db = store.read(FILE, null);
if (!db || typeof db !== 'object') db = {};
if (!Array.isArray(db.shifts)) db.shifts = [];
if (!Array.isArray(db.tabs)) db.tabs = [];
if (!Number.isInteger(db.seq)) db.seq = 0;
const save = () => store.write(FILE, db);

function ids(list, name, max, make) {
  const seen = new Set(), out = [];
  for (const x of (Array.isArray(list) ? list : []).slice(0, max)) {
    const n = str(x && x.name, 30); if (!n) throw fail(`${name} needs a name.`);
    let id = slug(x.id) || slug(n) || 'x'; for (let k = 2; seen.has(id); k++) id = `${slug(x.id) || slug(n) || 'x'}-${k}`;
    seen.add(id); out.push(make(x, id, n));
  }
  return out;
}
function normalize(x, strict) {
  const d = DEFAULTS(); x = x && typeof x === 'object' ? x : {};
  const whole = (v, lo, hi, dflt, msg) => { const n = Number(v); if (Number.isInteger(n) && n >= lo && n <= hi) return n; if (strict && v != null && v !== '') throw fail(msg); return dflt; };
  const s = {};
  s.tills = ids(x.tills, 'A till', 8, (t, id, name) => ({ id, name })); if (!s.tills.length) s.tills = d.tills;
  s.methods = ids(x.methods || d.methods, 'A way to pay', 12, (m, id, name) => ({ id, name, kind: KINDS.includes(m.kind) ? m.kind : 'other', on: m.on !== false })).filter(m => m.id !== 'gift');
  const cash = s.methods.find(m => m.kind === 'cash');
  if (!cash) s.methods.unshift({ id: 'cash', name: 'Cash', kind: 'cash', on: true }); else cash.on = true;   // there is always a drawer
  s.sources = ids(x.sources, 'A delivery app', 10, (o, id, name) => ({ id, name, paid: o.paid !== false, fee: Math.min(60, Math.max(0, r2(Number(o.fee) || 0))) }));
  s.areas = ids(x.areas, 'An area', 12, (a, id, name) => ({ id, name, tables: [] }));
  const tids = new Set();
  s.areas.forEach((a, i) => {
    const src = (x.areas[i] && x.areas[i].tables) || [];
    a.tables = (Array.isArray(src) ? src : []).slice(0, 60).map(t => {
      const name = str(t && t.name, 12); if (!name) throw fail(`A table in ${a.name} needs a name or a number.`);
      let id = slug(t.id) || a.id + '-' + slug(name); for (let k = 2; tids.has(id); k++) id = a.id + '-' + slug(name) + '-' + k;
      tids.add(id); return { id, name, seats: whole(t.seats, 1, 40, 2, 'Seats at a table go from 1 to 40.') };
    });
  });
  s.zones = ids(x.zones, 'A delivery zone', 40, (z, id, name) => {
    const fee = money(z.fee, 2000), min = money(z.min || 0, 20000);
    if (isNaN(fee) || fee !== Math.round(fee)) throw fail(`The delivery fee for ${name} must be a whole number of pounds (0 for free delivery).`);
    if (isNaN(min)) throw fail(`The smallest order for ${name} must be a number of pounds.`);
    return { id, name, fee, min, on: z.on !== false };
  });
  s.online = !!x.online; s.onlineNote = str(x.onlineNote, 60);
  s.service = whole(x.service, 0, 30, 0, 'The service charge goes from 0 to 30 percent.');
  s.tips = x.tips == null ? d.tips : !!x.tips; s.bar = !!x.bar; s.shift = x.shift == null ? d.shift : !!x.shift; s.blind = !!x.blind; s.gift = x.gift == null ? d.gift : !!x.gift;
  s.quick = [...new Set((Array.isArray(x.quick) ? x.quick : d.quick).map(Number).filter(n => Number.isInteger(n) && n > 0 && n <= 5000))].sort((a, b) => a - b).slice(0, 6);
  const r = x.receipt && typeof x.receipt === 'object' ? x.receipt : d.receipt;
  s.receipt = { title: str(r.title, 30) || d.receipt.title, lines: (Array.isArray(r.lines) ? r.lines : String(r.lines || '').split('\n')).map(l => str(l, 44)).filter(Boolean).slice(0, 4),
    tax: str(r.tax, 30), phone: str(r.phone, 20), foot: str(r.foot, 80) };
  return s;
}
let cfg = null;
const settings = () => cfg || (cfg = normalize(db.settings, false));
/* what the website may offer: the zones that are switched on, when the owner offers delivery online. null = no delivery on the website */
const onlineDelivery = () => { const S = settings(), zones = S.zones.filter(z => z.on); return S.online && zones.length ? { note: S.onlineNote, zones: zones.map(z => ({ id: z.id, name: z.name, fee: z.fee, min: z.min })) } : null; };
const methodsOn = S => [...S.methods.filter(m => m.on), ...(S.gift ? [GIFT] : [])];
const tableOf = (S, id) => { for (const a of S.areas) for (const t of a.tables) if (t.id === id) return { ...t, area: a.name }; return null; };
function saveSetup(x) {
  const was = settings(), next = normalize(x, true), lines = [];
  const names = l => l.map(m => m.name + (m.on === false ? ' (off)' : '')).join(', ') || 'none';
  if (names(was.methods) !== names(next.methods)) lines.push('Ways to pay: ' + names(next.methods));
  if (names(was.tills) !== names(next.tills)) lines.push('Tills: ' + names(next.tills));
  if (JSON.stringify(was.areas) !== JSON.stringify(next.areas)) lines.push(`Tables: ${next.areas.reduce((n, a) => n + a.tables.length, 0)} in ${next.areas.length} ${next.areas.length === 1 ? 'area' : 'areas'}`);
  if (JSON.stringify(was.zones) !== JSON.stringify(next.zones)) lines.push('Delivery zones: ' + (next.zones.map(z => `${z.name} ${z.fee} EGP`).join(', ') || 'none'));
  if (was.online !== next.online) lines.push(next.online ? 'Delivery offered on the website' : 'Delivery no longer offered on the website');
  if (JSON.stringify(was.sources) !== JSON.stringify(next.sources)) lines.push('Delivery apps: ' + names(next.sources));
  if (was.service !== next.service) lines.push(`Service charge on dine-in: ${was.service}% → ${next.service}%`);
  if (was.bar !== next.bar) lines.push(next.bar ? 'Till orders show on the bar screen' : 'Till orders no longer show on the bar screen');
  if (was.shift !== next.shift) lines.push(next.shift ? 'A sale needs an open shift' : 'Sales are allowed without a shift');
  if (was.blind !== next.blind) lines.push(next.blind ? 'Cashiers close a shift without seeing the expected cash' : 'Cashiers see the expected cash when they close a shift');
  if (was.tips !== next.tips) lines.push(next.tips ? 'The till asks for a tip' : 'The till no longer asks for a tip');
  if (was.gift !== next.gift) lines.push(next.gift ? 'Gift cards switched on' : 'Gift cards switched off');
  if (JSON.stringify(was.receipt) !== JSON.stringify(next.receipt)) lines.push('Receipt text changed');
  if (JSON.stringify(was.quick) !== JSON.stringify(next.quick)) lines.push('Quick cash buttons: ' + next.quick.join(', '));
  db.settings = next; cfg = next; save();
  if (lines.length) store.log('till', lines);
  return next;
}

/* ---------- shifts ---------- */
const openShift = till => db.shifts.find(s => !s.closedAt && s.till === till) || null;
const tillOf = (S, id) => S.tills.find(t => t.id === id) || S.tills[0];
const mineOrders = () => orders.all().filter(o => o.channel === 'till' && o.mode === orders.mode());
/* everything a shift did, counted from the orders made and refunded in it */
function zOf(sh, list) {
  list = list || mineOrders();
  const sold = list.filter(o => o.shift === sh.id), back = list.filter(o => o.refund && o.refund.shift === sh.id);
  const methods = new Map(), at = p => { if (!methods.has(p.method)) methods.set(p.method, { id: p.method, name: p.name, kind: p.kind, sales: 0, refunds: 0, gift: 0, count: 0 }); return methods.get(p.method); };
  for (const o of sold) for (const p of o.payments || []) { const m = at(p); m.sales += p.amount; m.count++; }
  for (const o of back) for (const p of o.refund.back || []) at(p).refunds += p.amount;
  const moves = sh.moves || [], of = k => moves.filter(m => m.kind === k);
  for (const g of of('gift')) at({ method: g.method, name: g.name, kind: g.mkind }).gift += g.amount;
  const rows = [...methods.values()].map(m => ({ ...m, sales: r2(m.sales), refunds: r2(m.refunds), gift: r2(m.gift), total: r2(m.sales + m.gift - m.refunds) }));
  const cashRows = rows.filter(m => m.kind === 'cash'), cs = sum(cashRows, m => m.sales), cr = sum(cashRows, m => m.refunds), cg = sum(cashRows, m => m.gift);
  const cin = sum(of('in'), m => m.amount), cout = sum(of('out'), m => m.amount), drop = sum(of('drop'), m => m.amount);
  const group = (key, name) => { const g = new Map(); for (const o of sold) { const k = key(o); if (!g.has(k)) g.set(k, { name: name(o), orders: 0, total: 0 }); const x = g.get(k); x.orders++; x.total = r2(x.total + o.total); } return [...g.values()].sort((a, b) => b.total - a.total); };
  const disc = new Map(); for (const o of sold) for (const d of o.discounts || []) { const x = disc.get(d.name) || { name: d.name, uses: 0, amount: 0 }; x.uses++; x.amount = r2(x.amount + d.amount); disc.set(d.name, x); }
  const sales = sum(sold, o => o.total), refunds = sum(back, o => o.total);
  return {
    orders: sold.length, items: sold.reduce((n, o) => n + o.items.reduce((k, l) => k + l.qty, 0), 0), gross: sum(sold, o => (o.gross != null ? o.gross : o.total - sum(o.charges || [], c => c.amount))),
    discounts: sum(sold, o => o.discount), charges: sum(sold, o => sum(o.charges || [], c => c.amount)), sales, refunds, refundCount: back.length, net: r2(sales - refunds),
    vat: r2(sum(sold, o => o.vat) - sum(back, o => o.vat)), tips: r2(sum(sold, o => o.tip) - sum(back, o => o.tip)), average: sold.length ? r2(sales / sold.length) : 0,
    methods: rows.sort((a, b) => b.total - a.total), types: group(o => o.type, o => TYPE_NAME[o.type] || 'Takeaway'), sources: group(o => o.source || 'till', o => o.source || 'At the till'),
    people: group(o => (o.by && o.by.id) || '', o => (o.by && o.by.name) || ''), discountList: [...disc.values()].sort((a, b) => b.amount - a.amount),
    gifts: { count: of('gift').length, amount: sum(of('gift'), m => m.amount) },
    cash: { float: sh.float, sales: cs, gift: cg, refunds: cr, in: cin, out: cout, drop, expected: r2(sh.float + cs + cg + cin - cout - drop - cr) },
  };
}
const shiftView = (sh, list, full) => {
  const S = settings(), z = zOf(sh, list);
  return { id: sh.id, no: sh.no, till: sh.till, tillName: (S.tills.find(t => t.id === sh.till) || { name: sh.tillName || 'Till' }).name, by: sh.by.name, openedAt: sh.openedAt, closedAt: sh.closedAt || null, closedBy: sh.closedBy || '',
    float: sh.float, counted: sh.counted != null ? sh.counted : null, diff: sh.counted != null ? r2(sh.counted - (sh.expected != null ? sh.expected : z.cash.expected)) : null, note: sh.note || '',
    z, moves: full ? (sh.moves || []) : undefined };
};
function shiftAct(b, me, tillId) {
  const S = settings(), till = tillOf(S, tillId), sh = openShift(till.id), a = String(b.shift);
  if (a === 'open') {
    if (sh) throw fail(`${till.name} already has an open shift, started by ${sh.by.name}.`);
    const float = money(b.float); if (isNaN(float)) throw fail('Type the cash in the drawer now (0 if it is empty).');
    const n = { id: 'sh' + crypto.randomBytes(6).toString('hex'), no: ++db.seq, till: till.id, tillName: till.name, by: { id: me.id, name: me.name }, openedAt: iso(), float, moves: [] };
    db.shifts.push(n); db.shifts = db.shifts.slice(-3000); save();
    store.log('till', [`Shift #${n.no} opened on ${till.name} with ${float} EGP in the drawer`]);
    return n;
  }
  if (!sh) throw fail('There is no open shift on this till.');
  if (a === 'in' || a === 'out' || a === 'drop') {
    const amount = money(b.amount), reason = str(b.reason, 80);
    if (!(amount > 0)) throw fail('Type the amount.');
    if (a !== 'drop' && reason.length < 2) throw fail(a === 'in' ? 'Say where the cash came from.' : 'Say what the cash was for.');
    if (a !== 'in' && amount > zOf(sh).cash.expected + 0.005) throw fail(`The drawer should only hold ${zOf(sh).cash.expected} EGP.`);
    sh.moves.push({ at: iso(), kind: a, amount, reason: reason || 'Moved to the safe', by: me.name }); save();
    store.log('till', [`Shift #${sh.no}: ${a === 'in' ? 'cash in' : a === 'out' ? 'cash out' : 'cash to the safe'} ${amount} EGP${reason ? ' · ' + reason : ''}`]);
    return sh;
  }
  if (a === 'close') {
    const counted = money(b.counted, 1000000); if (isNaN(counted)) throw fail('Count the cash in the drawer and type it.');
    const z = zOf(sh); sh.closedAt = iso(); sh.closedBy = me.name; sh.counted = counted; sh.expected = z.cash.expected; sh.note = str(b.note, 200); save();
    const diff = r2(counted - z.cash.expected);
    store.log('till', [`Shift #${sh.no} closed on ${till.name}: sales ${z.sales} EGP, cash counted ${counted} EGP (${diff === 0 ? 'exact' : diff > 0 ? diff + ' over' : -diff + ' short'})`]);
    emit('shift.closed', sh);
    return sh;
  }
  throw fail('That did not work. Please try again.');
}

/* ---------- open bills: tables and parked tickets ---------- */
const rawLines = list => (Array.isArray(list) ? list : []).slice(0, 60).map(l => ({ id: str(l && l.id, 60), temp: l.temp === 'iced' ? 'iced' : l.temp === 'hot' ? 'hot' : null, opt: Math.max(0, Math.trunc(Number(l.opt) || 0)),
  qty: Math.min(20, Math.max(1, Math.trunc(Number(l.qty) || 1))), extras: (Array.isArray(l.extras) ? l.extras : []).slice(0, 20).map(x => str(x, 60)), note: str(l.note, 80), free: Math.max(0, Math.trunc(Number(l.free) || 0)) })).filter(l => l.id);
const tabView = t => ({ ...t });
function tabSave(b, me, tillId) {
  const S = settings(), x = b.tab && typeof b.tab === 'object' ? b.tab : {};
  const old = x.id ? db.tabs.find(t => t.id === String(x.id)) : null;
  if (x.id && !old) throw Object.assign(fail('This bill was paid or closed on another screen.'), { status: 409 });
  if (old && Number(x.rev) !== old.rev) throw Object.assign(fail('This bill was changed on another screen. It has been loaded again.'), { status: 409 });
  const lines = rawLines(x.lines); if (!lines.length) throw fail('Add something before you keep the bill.');
  const table = x.table ? tableOf(S, String(x.table)) : null;
  if (x.table && !table) throw fail('That table no longer exists.');
  if (!old && db.tabs.length >= 300) throw fail('There are too many open bills. Close the old ones first.');
  const c = x.customer && typeof x.customer === 'object' ? x.customer : {};
  const seq = old ? old.seq : (db.tabSeq = (db.tabSeq || 0) % 999 + 1);
  const t = { id: old ? old.id : 'tb' + crypto.randomBytes(6).toString('hex'), rev: old ? old.rev + 1 : 1, seq,
    name: str(x.name, 30) || (table ? 'Table ' + table.name : str(c.name, 30) || 'Bill ' + seq),
    type: TYPES.includes(x.type) ? x.type : table ? 'dinein' : 'takeaway', table: table ? table.id : '', tableName: table ? table.name : '', guests: Math.min(60, Math.max(0, Math.trunc(Number(x.guests) || 0))),
    customer: { name: str(c.name, 60), phone: str(c.phone, 20) }, address: str(x.address, 160), zone: str(x.zone, 30), source: str(x.source, 30), note: str(x.note, 240),
    coupon: str(x.coupon, 24), discount: x.discount && typeof x.discount === 'object' ? { id: str(x.discount.id, 30), name: str(x.discount.name, 40), mode: x.discount.mode === 'amount' ? 'amount' : 'percent', value: money(x.discount.value) || 0 } : null,
    lines, total: money(x.total) || 0, by: old ? old.by : me.name, lastBy: me.name, till: tillId, createdAt: old ? old.createdAt : iso(), updatedAt: iso() };
  if (old) db.tabs[db.tabs.indexOf(old)] = t; else db.tabs.push(t);
  save(); return t;
}
function tabClose(b, me) {
  const t = db.tabs.find(x => x.id === String(b.id || '')); if (!t) return null;
  db.tabs = db.tabs.filter(x => x !== t); save();
  store.log('till', [`Open bill “${t.name}” cancelled: ${t.lines.reduce((n, l) => n + l.qty, 0)} items, ${t.total} EGP${str(b.reason, 80) ? ' · ' + str(b.reason, 80) : ''}`]);
  return t;
}

/* ---------- a sale ---------- */
const byUid = new Map();
const findUid = uid => { if (!byUid.size) for (const o of orders.all()) if (o.uid) byUid.set(o.uid, o.id); return byUid.get(uid); };
function sale(b, me, tillId) {
  const S = settings(), till = tillOf(S, tillId), uid = str(b.uid, 60);
  if (uid.length < 8) throw fail('That did not work. Please try again.');
  const dup = findUid(uid) && orders.get(findUid(uid));
  if (dup) return { order: receipt(dup), again: true };
  const sh = openShift(till.id);
  if (S.shift && !sh) throw Object.assign(fail('Open a shift first: count the cash in the drawer and start.'), { shift: true });
  const type = TYPES.includes(b.type) ? b.type : 'takeaway';
  const src = b.source ? S.sources.find(x => x.id === String(b.source)) : null;
  if (b.source && !src) throw fail('That delivery app is no longer in the list.');
  const table = type === 'dinein' && b.table ? tableOf(S, String(b.table)) : null;

  /* the lines, from the live menu */
  const raw = rawLines(b.lines), items = orders.buildLines(raw, 60);
  items.forEach((l, i) => { if (raw[i].note) l.note = raw[i].note; });

  /* the customer and their Refill Card */
  const c = b.customer && typeof b.customer === 'object' ? b.customer : {}, name = str(c.name, 60), typed = str(c.phone, 20), phone = wallet.till.phoneOf(typed);
  if (typed && !phone) throw fail('That mobile number does not look right. It should be like 01xxxxxxxxx.');
  const address = str(b.address, 160);
  if (type === 'delivery' && !src && (!phone || name.length < 2 || address.length < 5)) throw fail('A delivery needs the customer’s name, mobile number and address.');
  const card = phone ? wallet.till.find(phone) : null, rules = store.settings().card;
  let free = 0;
  items.forEach((l, i) => {
    const n = Math.min(l.qty, raw[i].free); if (!n) return;
    if (!card) throw fail('A free drink needs the customer’s Refill Card. Add their mobile number first.');
    if (!l.temp) throw fail(`${l.name} is not a drink, so it cannot be the free drink.`);
    if (rules.rewardMax && l.menuBase > rules.rewardMax) throw fail(`The free drink can be any drink up to ${rules.rewardMax} EGP. ${l.name} is more than that.`);
    l.free = n; free += n;
  });
  if (free > (card ? wallet.till.free(card) : 0)) throw fail(free > 1 ? 'This card does not have that many free drinks.' : 'This card does not have a free drink yet.');

  /* the discounts: a code, then one the cashier gives */
  const coupon = b.coupon ? offers.coupon(b.coupon, phone, 'till') : null;
  let manual = null;
  if (b.discount && typeof b.discount === 'object') {
    const preset = b.discount.id ? offers.discounts().find(d => d.id === String(b.discount.id)) : null;
    if (b.discount.id && !preset) throw fail('That discount is no longer in the list.');
    if (preset) manual = { id: preset.id, name: preset.name, mode: preset.mode, value: preset.value };
    else {
      if (!accounts.can(me, 'discount')) throw deny('Your account can only give the discounts in the list. Ask a manager for another one.');
      const mode = b.discount.mode === 'amount' ? 'amount' : 'percent', value = money(b.discount.value);
      if (!(value > 0) || (mode === 'percent' && value > 100)) throw fail('Type the discount: a percentage up to 100, or an amount in pounds.');
      const why = str(b.discount.name, 40); if (why.length < 2) throw fail('Say why the discount is given.');
      manual = { id: 'open', name: why, mode, value };
    }
  }
  const sums = orders.priceLines(items, { channel: 'till', coupon, manual });

  /* charges on top: the delivery fee, the service charge */
  const charges = [];
  let zone = null;
  if (type === 'delivery' && !src) {
    const live = S.zones.filter(z => z.on); zone = b.zone ? live.find(z => z.id === String(b.zone)) : null;
    if (live.length && !zone) throw fail('Choose the delivery zone.');
    if (zone && zone.min && sums.total < zone.min) throw fail(`Delivery to ${zone.name} starts at ${zone.min} EGP.`);
    if (zone && zone.fee) charges.push({ kind: 'delivery', name: 'Delivery · ' + zone.name, amount: zone.fee });
  }
  if (type === 'dinein' && S.service && sums.total > 0) charges.push({ kind: 'service', name: `Service ${S.service}%`, amount: Math.round(sums.total * S.service / 100) });
  const total = r2(sums.total + sum(charges, x => x.amount));
  if (b.expect != null && Math.abs(Number(b.expect) - total) > 0.005) return { stale: true, error: 'A price or an offer changed just now. Check the new total.', total, ...live() };
  if (total > 100000) throw fail('That bill is too big for one sale.');

  /* the payments */
  const tip = S.tips && !(src && src.paid) && b.tip ? money(b.tip, 5000) : 0;
  if (isNaN(tip)) throw fail('That tip does not look right.');
  const due = r2(total + tip), on = methodsOn(S);
  let pays;
  if (src && src.paid) pays = due > 0 ? [{ method: 'app-' + src.id, name: src.name, kind: 'app', amount: due }] : [];
  else {
    pays = (Array.isArray(b.payments) ? b.payments : []).slice(0, 6).map(p => {
      const m = on.find(x => x.id === String(p && p.method)); if (!m) throw fail('Choose how the customer pays.');
      const amount = money(p.amount); if (!(amount > 0)) throw fail('A payment has no amount.');
      const out = { method: m.id, name: m.name, kind: m.kind, amount };
      if (m.kind === 'cash') { const t = p.tendered != null && p.tendered !== '' ? money(p.tendered, 1000000) : amount; if (!(t >= amount)) throw fail('The cash handed over is less than the cash part of the bill.'); out.tendered = t; out.change = r2(t - amount); }
      if (m.kind === 'gift') { const g = gifts.find(p.code); if (!g) throw fail('That gift card code is not right.'); out.code = gifts.pretty(g); }
      if (str(p.ref, 40)) out.ref = str(p.ref, 40);
      return out;
    });
    const paid = sum(pays, p => p.amount);
    if (Math.abs(paid - due) > 0.005) throw fail(paid < due ? `${r2(due - paid)} EGP is still to pay.` : `The payments add up to ${paid} EGP, more than the bill (${due} EGP).`);
    const perCard = new Map(); for (const p of pays) if (p.code) perCard.set(p.code, r2((perCard.get(p.code) || 0) + p.amount));
    for (const [code, amount] of perCard) { const why = gifts.problem(gifts.find(code), amount); if (why) throw fail(why); }
  }

  /* everything checks out: from here nothing may fail */
  const now = orders.cairo(), at = iso(), id = 'RT' + Date.now().toString(36).toUpperCase() + crypto.randomBytes(2).toString('hex').toUpperCase();
  const vatRate = store.vat(), pre = sums.discount || charges.length;
  const o = { id, uid, token: crypto.randomBytes(16).toString('hex'), day: now.day, no: null, createdAt: at, paidAt: at, status: S.bar ? 'paid' : 'collected', channel: 'till', type,
    name, phone, note: str(b.note, 240), table: table ? table.name : '', pickup: type === 'dinein' ? 'table' : 'asap',
    items, subtotal: sums.subtotal, vat: pre ? r2(total * vatRate / (100 + vatRate)) : sums.vat, vatRate, total, currency: 'EGP', mode: orders.mode(),
    cardId: card ? card.id : null, by: { id: me.id, name: me.name }, till: till.id, shift: sh ? sh.id : null, payments: pays };
  if (card) o.cardByPhone = true;
  if (S.bar) o.bar = true;
  if (sums.discount) { o.gross = sums.gross; o.discount = sums.discount; o.discounts = sums.discounts; if (coupon && sums.discounts.some(d => d.kind === 'coupon')) o.coupon = coupon.code; }
  else if (charges.length) o.gross = sums.total;
  if (charges.length) o.charges = charges;
  if (tip) o.tip = tip;
  if (src) { o.source = src.name; o.sourceId = src.id; if (src.fee) o.fee = r2(total * src.fee / 100); if (str(b.ref, 40)) o.ref = str(b.ref, 40); }
  if (type === 'delivery') { o.address = address; if (zone) o.zone = zone.name; }
  if (table) o.tableId = table.id;
  const change = sum(pays, p => p.change); if (change) o.change = change;
  if (free) { wallet.till.redeem(card, free, 'till ' + id); o.redeemed = free; }
  for (const p of pays) if (p.code) gifts.spend(p.code, p.amount, id, me.name);
  byUid.set(uid, id);
  if (customers && customers.remember && phone && name.length > 1) { try { customers.remember({ name, phone }); } catch (e) { console.error('[till] customers: ' + e.message); } }
  orders.add(o);
  if (b.tab) { const n = db.tabs.length; db.tabs = db.tabs.filter(t => t.id !== String(b.tab)); if (db.tabs.length !== n) save(); }
  console.log(`[till] ${id} #${o.no} · ${items.length} lines · ${total} EGP · ${pays.map(p => p.name).join(' + ') || 'free'} · ${me.name}`);
  return { order: receipt(o) };
}

/* ---------- a refund: the whole bill goes back the way it was paid ---------- */
function refund(b, me, tillId) {
  if (!accounts.can(me, 'refund')) throw deny('Your account cannot refund an order. Ask a manager.');
  const S = settings(), o = orders.get(b.id);
  if (!o || o.channel !== 'till') throw fail('Only an order made at the till is refunded here. An online payment is refunded in Kashier, then marked in /admin → Orders.');
  if (o.status === 'refunded') throw fail('This order is already refunded.');
  const reason = str(b.reason, 120); if (reason.length < 3) throw fail('Say why the order is refunded.');
  const back = (o.payments || []).map(p => ({ method: p.method, name: p.name, kind: p.kind, amount: p.amount, ...(p.code ? { code: p.code } : {}) }));
  const cash = sum(back.filter(p => p.kind === 'cash'), p => p.amount), sh = openShift(tillOf(S, tillId).id);
  if (cash > 0 && S.shift && !sh) throw fail('Open a shift first: the cash comes out of the drawer.');
  if (cash > 0 && sh && cash > zOf(sh).cash.expected + 0.005) throw fail(`The drawer should only hold ${zOf(sh).cash.expected} EGP, less than the ${cash} EGP to give back.`);
  o.refund = { at: iso(), by: me.name, reason, wasted: !!b.wasted, shift: sh ? sh.id : null, back };
  if (!orders.adminSet(o.id, 'refunded')) { delete o.refund; throw fail('That order cannot be refunded.'); }
  for (const p of back) if (p.code) gifts.putBack(p.code, p.amount, o.id, me.name);
  if (o.redeemed && o.cardId) { wallet.till.unredeem(o.cardId, o.redeemed, 'refund ' + o.id); }
  store.log('order', [`Till order #${o.no} (${o.total} EGP) refunded by ${me.name}: ${reason}${b.wasted ? ' · already made, counted as waste' : ''}`]);
  return { order: receipt(o) };
}

/* ---------- selling a gift card at the till ---------- */
function giftSale(b, me, tillId) {
  const S = settings(); if (!S.gift) throw fail('Gift cards are switched off.');
  const sh = openShift(tillOf(S, tillId).id); if (S.shift && !sh) throw fail('Open a shift first.');
  const m = S.methods.find(x => x.on && x.id === String(b.method)); if (!m) throw fail('Choose how the gift card is paid for.');
  const card = gifts.issue({ amount: b.amount, to: b.to, phone: b.phone, note: b.note, expires: b.expires, by: me.name, ref: sh ? 'shift ' + sh.no : '', paid: m.name });
  if (sh) { sh.moves.push({ at: iso(), kind: 'gift', amount: card.amount, method: m.id, name: m.name, mkind: m.kind, reason: 'Gift card ' + gifts.pretty(card), by: me.name }); save(); }
  store.log('gift', [`Gift card ${gifts.pretty(card)} sold at the till: ${card.amount} EGP, paid by ${m.name}`]);
  emit('gift.sold', { amount: card.amount, method: m.name, kind: m.kind, shift: sh ? sh.id : null, by: me.name, to: card.to || '' });
  return { gift: gifts.view(card) };
}

/* ---------- what the tablet shows ---------- */
const receipt = o => {
  const info = o.cardId && wallet.till.byId(o.cardId);
  return { id: o.id, no: o.no, day: o.day, at: o.paidAt || o.createdAt, status: o.status, channel: o.channel || 'online', source: o.source || '', type: o.type || (o.table ? 'dinein' : 'takeaway'), table: o.table || '',
    name: o.name || '', phone: o.phone || '', address: o.address || '', zone: o.zone || '', note: o.note || '', by: (o.by && o.by.name) || '', ref: o.ref || '',
    items: o.items.map(l => ({ label: orders.label(l), ar: l.ar, qty: l.qty, each: l.each != null ? l.each : orders.charged(l), was: l.wasEach || null, event: l.event || '', free: l.free || 0, note: l.note || '' })),
    gross: o.gross != null ? o.gross : r2(o.total - sum(o.charges || [], c => c.amount)), discounts: (o.discounts || []).map(d => ({ name: d.name, amount: d.amount })), charges: o.charges || [],
    total: o.total, vat: o.vat || 0, vatRate: o.vatRate || 0, tip: o.tip || 0, change: o.change || 0,
    payments: (o.payments || (o.kashier ? [{ name: 'Paid online', kind: 'online', amount: o.total }] : [])).map(p => ({ name: p.name, kind: p.kind, amount: p.amount, tendered: p.tendered, code: p.code ? '…' + p.code.slice(-4) : undefined, ref: p.ref })),
    refund: o.refund ? { at: o.refund.at, by: o.refund.by, reason: o.refund.reason } : o.status === 'refunded' ? { at: o.refundedAt || '', by: '', reason: '' } : null,
    stamps: info ? { ...wallet.till.brief(info), added: o.stampsGiven || 0, redeemed: o.redeemed || 0 } : null };
};
/* what changes while the till is open: the offers, the discounts, the card rules */
const live = () => ({ rules: offers.publicRules('till'), discounts: offers.discounts().map(d => ({ id: d.id, name: d.name, mode: d.mode, value: d.value })), card: store.card(), vat: store.vat(), now: Date.now() });
function boot(me, tillId) {
  const S = settings(), till = tillOf(S, tillId), sh = openShift(till.id);
  return { me: { id: me.id, name: me.name, role: me.role }, can: { discount: accounts.can(me, 'discount'), refund: accounts.can(me, 'refund'), shifts: accounts.can(me, 'shifts'), admin: accounts.can(me, 'today') || accounts.can(me, 'orders') },
    setup: { ...S, methods: methodsOn(S) }, till, top: top(), shift: sh ? veil(shiftView(sh), me) : null, tabs: db.tabs.map(tabView), mode: orders.mode(), ...live() };
}
/* what sells most (the last 30 days), for the till's first tab */
let topAt = 0, topIds = [];
function top() {
  if (Date.now() - topAt < 10 * 60 * 1000) return topIds;
  const cut = new Date(Date.now() - 30 * 864e5).toISOString(), n = new Map();
  for (const o of orders.all()) if (PAID.has(o.status) && o.createdAt > cut && o.mode === orders.mode()) for (const l of o.items) n.set(l.id, (n.get(l.id) || 0) + l.qty);
  topAt = Date.now(); topIds = [...n.entries()].sort((a, b) => b[1] - a[1]).slice(0, 16).map(e => e[0]); return topIds;
}
/* a customer by number or name: who they are, their card, what they usually have */
function people(q) {
  q = str(q, 40).toLowerCase(); if (q.length < 3) return [];
  const digits = q.replace(/\D/g, ''), byPhone = digits.length >= 4, found = new Map();
  const add = (phone, name) => { const p = wallet.till.phoneOf(phone); if (!p) return null; if (!found.has(p)) found.set(p, { name: '', phone: p, orders: 0, spent: 0, last: '', items: new Map() }); const x = found.get(p); if (name && !x.name) x.name = name; return x; };
  const hit = (phone, name) => byPhone ? String(phone || '').replace(/\D/g, '').includes(digits.replace(/^20(?=1)/, '')) : String(name || '').toLowerCase().includes(q);
  for (const c of wallet.adminCards()) if (c.phone && hit(c.phone, c.name)) add(c.phone, c.name);
  const all = orders.all().filter(o => PAID.has(o.status) && o.mode === orders.mode() && o.phone);
  for (const o of all) if (hit(o.phone, o.name)) add(o.phone, o.name);
  if (customers && customers.search) { try { for (const c of customers.search(q, 8) || []) if (c && c.phone) { const x = add(c.phone, c.name); if (x) { if (c.name) x.name = c.name; x.note = str(c.note, 120); x.tags = Array.isArray(c.tags) ? c.tags.slice(0, 6) : []; if (c.blocked) x.blocked = true; } } } catch (e) { console.error('[till] customers: ' + e.message); } }
  for (const o of all) { const x = found.get(wallet.till.phoneOf(o.phone)); if (!x) continue; x.orders++; x.spent = r2(x.spent + o.total); if ((o.paidAt || '') > x.last) x.last = o.paidAt || ''; for (const l of o.items) x.items.set(l.name, (x.items.get(l.name) || 0) + l.qty); }
  return [...found.values()].sort((a, b) => b.orders - a.orders).slice(0, 6).map(x => { const c = wallet.till.find(x.phone); return { ...x, items: undefined, usual: [...x.items.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3).map(e => e[0]), card: c ? wallet.till.brief(c) : null }; });
}

/* a blind close: while the shift is open, a cashier is not told what the drawer should hold */
const veil = (v, me) => { if (!settings().blind || accounts.can(me, 'shifts')) return v; const z = { ...v.z, cash: { ...v.z.cash, expected: null }, blind: true }; return { ...v, z }; };

/* ---------- /api/admin/pos: the tablet ---------- */
const tillId = ctx => str(ctx.url.searchParams.get('till') || '', 30);
const pos = {
  perm: 'till',
  get(ctx) {
    const v = ctx.url.searchParams.get('view'), id = tillId(ctx);
    if (v === 'orders') {   // today's orders on every channel, newest first (or one day)
      const day = /^\d{4}-\d{2}-\d{2}$/.test(ctx.url.searchParams.get('day') || '') ? ctx.url.searchParams.get('day') : orders.cairo().day;
      const list = orders.all().filter(o => o.day === day && o.mode === orders.mode() && (PAID.has(o.status) || o.status === 'refunded')).sort((a, b) => (b.paidAt || b.createdAt).localeCompare(a.paidAt || a.createdAt));
      return { day, orders: list.slice(0, 400).map(receipt) };
    }
    if (v === 'people') return { people: people(ctx.url.searchParams.get('q')) };
    if (v === 'coupon') { const { createdAt, ...c } = offers.coupon(ctx.url.searchParams.get('code'), ctx.url.searchParams.get('phone'), 'till'); return { coupon: c }; }
    if (v === 'gift') { const g = gifts.find(ctx.url.searchParams.get('code')); if (!g) throw fail('That gift card code is not right.'); return { gift: gifts.brief(g) }; }
    if (v === 'shift') { const sh = openShift(tillOf(settings(), id).id); return { shift: sh ? veil(shiftView(sh, null, true), ctx.me) : null }; }
    if (v === 'live') return { ...live(), tabs: db.tabs.map(tabView), shift: (sh => sh ? veil(shiftView(sh), ctx.me) : null)(openShift(tillOf(settings(), id).id)) };
    return boot(ctx.me, id);
  },
  post(ctx, b) {
    const me = ctx.me, id = str(b.till, 30);
    if (b.sale) return sale(b.sale, me, id);
    if (b.shift) { const sh = shiftAct(b, me, id); return { shift: sh.closedAt ? null : veil(shiftView(sh, null, true), me), closed: sh.closedAt ? shiftView(sh, null, true) : undefined }; }
    if (b.tab) return { tab: tabView(tabSave(b, me, tillOf(settings(), id).id)), tabs: db.tabs.map(tabView) };
    if (b.tabClose) { tabClose(b.tabClose, me); return { tabs: db.tabs.map(tabView) }; }
    if (b.refund) return refund(b.refund, me, id);
    if (b.gift) return giftSale(b.gift, me, id);
    if (b.card) {   // a new Refill Card for the customer at the bar
      const c = wallet.till.start(str(b.card.name, 60), b.card.phone);
      store.log('card', [`Refill Card ${c.code} started at the till for ${c.name}`]);
      return { card: wallet.till.brief(c) };
    }
    if (b.soldout) {   // the bar ran out: off the till and the website at once
      const menu = JSON.parse(JSON.stringify(store.menu())); let it = null;
      menu.sections.forEach(s => s.groups.forEach(g => g.items.forEach(x => { if (x.id === String(b.soldout.id)) it = x; })));
      if (!it) throw fail('That item is no longer on the menu.');
      if (b.soldout.on) it.soldOut = true; else delete it.soldOut;
      store.saveMenu(menu, null); if (admin && admin.published) admin.published();
      return { ok: true, soldOut: !!b.soldout.on };
    }
    throw fail('That did not work. Please try again.');
  },
};

/* ---------- /api/admin/till: the owner's side (every shift, gift cards, the setup) ---------- */
const cairoTime = t => t ? new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Cairo', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(t)) : '';
const back = {
  perm: 'shifts',
  get(ctx) {
    const q = ctx.url.searchParams, v = q.get('view'), list = mineOrders();
    if (v === 'shift') {
      const sh = db.shifts.find(s => s.id === q.get('id')); if (!sh) throw fail('That shift is no longer kept.');
      return { shift: shiftView(sh, list, true), orders: list.filter(o => o.shift === sh.id || (o.refund && o.refund.shift === sh.id)).sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 500).map(receipt) };
    }
    if (v === 'gifts') return { gifts: gifts.all().slice(0, 2000).map(gifts.view), stats: gifts.stats() };
    const shifts = db.shifts.slice().reverse().slice(0, 400).map(s => shiftView(s, list));
    if (q.get('csv')) {
      const rows = [['Shift', 'Till', 'Opened', 'Opened by', 'Closed', 'Closed by', 'Orders', 'Sales (EGP)', 'Discounts (EGP)', 'Refunds (EGP)', 'Net (EGP)', 'Tips (EGP)', 'Opening cash', 'Cash sales', 'Cash in', 'Cash out', 'To the safe', 'Cash refunds', 'Expected cash', 'Counted cash', 'Difference', 'Note']];
      for (const s of shifts) rows.push(['#' + s.no, s.tillName, cairoTime(s.openedAt), s.by, cairoTime(s.closedAt), s.closedBy, s.z.orders, s.z.sales, s.z.discounts, s.z.refunds, s.z.net, s.z.tips, s.float, r2(s.z.cash.sales + s.z.cash.gift), s.z.cash.in, s.z.cash.out, s.z.cash.drop, s.z.cash.refunds, s.z.cash.expected, s.counted == null ? '' : s.counted, s.diff == null ? '' : s.diff, s.note]);
      return ctx.csv('refill-shifts.csv', rows);
    }
    return { setup: settings(), shifts, tabs: db.tabs.map(tabView), gifts: gifts.stats(), kinds: KINDS };
  },
  post(ctx, b) {
    if (b.setup) return { setup: saveSetup(b.setup) };
    if (b.gift) return { gift: gifts.view(gifts.admin(b.gift, ctx.me)), stats: gifts.stats() };
    throw fail('That did not work. Please try again.');
  },
};
/* for api.js: 'shift.closed' (the shift) and 'gift.sold'. A listener can never break a sale. */
const ears = {};
const on = (ev, fn) => { (ears[ev] = ears[ev] || []).push(fn); };
function emit(ev, x) { for (const fn of ears[ev] || []) { try { fn(x); } catch (e) { console.error('[till] ' + ev + ': ' + e.message); } } }
module.exports = { connect, pos, back, settings, zOf, shifts: () => db.shifts, receipt, TYPE_NAME, on, _test: { normalize, sale, refund } };
