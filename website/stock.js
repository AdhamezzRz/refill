/* REFILL · inventory (/admin → Inventory): what is on the shelf, what every drink uses, what it costs to make.
   Zero dependencies. Everything is in data/stock.json.

   The words used here
     item       something you buy and keep: a bag of beans, a carton of milk, a sleeve of cups.
     unit       how you buy and count it (bag, carton, piece). The stock on hand is kept in this unit.
     use        the unit a recipe measures in (g, ml, piece). factor = how many of those are in one unit (1 bag = 1000 g).
     cost       what one unit costs. "average": every purchase moves it to the weighted average of what is on the shelf
                and what just arrived. "fixed": it stays what you typed.
     recipe     what ONE menu item uses. A base list, plus changes for hot / iced and for a flavour: a change sets the
                quantity of one ingredient for that variant (0 takes it out), everything else comes from the base.
     ledger     every movement of stock, newest last: purchase, sale, waste, adjust, count, opening. Sales are one line
                for each item and day, so a busy month does not fill it.

   A paid order takes its recipes off the shelf once and keeps what it took and what it cost then (o.stock, o.cost,
   line.cost), so a refund puts back exactly that, and profit is counted with the cost on the day of the sale. */
'use strict';
const crypto = require('crypto');
const store = require('./store');

const FILE = 'stock.json', fail = store.fail, KEEP = 20000;
let orders = null;
let db = store.read(FILE, null);
if (!db || typeof db !== 'object') db = {};
for (const k of ['items', 'suppliers', 'moves', 'purchases', 'counts']) if (!Array.isArray(db[k])) db[k] = [];
if (!db.recipes || typeof db.recipes !== 'object') db.recipes = {};
if (!db.recipes.items || typeof db.recipes.items !== 'object') db.recipes.items = {};
if (!db.recipes.extras || typeof db.recipes.extras !== 'object') db.recipes.extras = {};
if (!db.settings || typeof db.settings !== 'object') db.settings = {};
db.settings = { autoSoldOut: !!db.settings.autoSoldOut };

let saveT = null;
function write() { clearTimeout(saveT); saveT = null; if (db.moves.length > KEEP) db.moves = db.moves.slice(-KEEP); db.purchases = db.purchases.slice(-2000); db.counts = db.counts.slice(-300); store.write(FILE, db); }
let quiet = false;   // true while imports.js checks a file on a copy: nobody is told about stock that did not move
const trial = fn => { const real = db; db = JSON.parse(JSON.stringify(db)); quiet = true; try { return fn(); } finally { db = real; quiet = false; } };
const save = soon => { if (!soon) return write(); if (!saveT) saveT = setTimeout(() => { try { write(); } catch (e) { console.error('[stock] save failed: ' + e.message); } }, 200); };

const PAID = new Set(['paid', 'ready', 'collected']);
const TYPES = { purchase: 'Purchase', sale: 'Sales', waste: 'Waste', adjust: 'Adjustment', count: 'Count', opening: 'Opening stock' };
const WASTE = ['Expired', 'Spilled or dropped', 'Made wrong', 'Damaged', 'Staff drink', 'Tasting', 'Other'];
const CATS = ['Coffee', 'Milk', 'Syrups and sauces', 'Tea and matcha', 'Bakery', 'Kitchen', 'Fruit and juice', 'Packaging', 'Cleaning'];
const r2 = n => Math.round(n * 100) / 100, r3 = n => Math.round(n * 1000) / 1000;
const str = (s, max) => String(s == null ? '' : s).replace(/[\u0000-\u001f\u007f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
const id = p => p + crypto.randomBytes(5).toString('hex');
const isDay = s => /^\d{4}-\d{2}-\d{2}$/.test(String(s || '')) && !isNaN(new Date(s + 'T12:00:00Z'));
const cairoDay = (d = new Date()) => {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(d).map(x => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}`;
};
/* a number the owner typed: between lo and hi, or a message they can read */
function num(v, lo, hi, msg, dp = 3) { const n = Number(v); if (v === '' || v == null || !Number.isFinite(n) || n < lo || n > hi) throw fail(msg); const f = 10 ** dp; return Math.round(n * f) / f; }

const itemById = x => db.items.find(i => i.id === String(x || '')) || null;
const supplierById = x => db.suppliers.find(s => s.id === String(x || '')) || null;
const perUse = it => it.cost / it.factor;   // what one recipe unit (1 g, 1 ml) costs
const qtyText = (n, it) => `${r3(n)} ${it.unit}`;

/* ---------- the ledger: every change to the stock goes through here ---------- */
const watchers = [];   // api.js: told after every change to an item's quantity, with the quantity before
function move(type, it, qty, o = {}) {
  qty = r3(qty); if (!qty) return null;
  const was = it.qty || 0;
  it.qty = r3(was + qty);
  if (!quiet) for (const f of watchers) { try { f(it, was); } catch (e) { console.error('[stock] watcher: ' + e.message); } }
  const cost = r2(o.cost != null ? o.cost : it.cost), at = new Date();
  if (type === 'sale') {   // one line for each item and day
    const day = cairoDay(at);
    for (let i = db.moves.length - 1; i >= 0 && db.moves[i].day >= day; i--) {
      const m = db.moves[i];
      if (m.type === 'sale' && m.item === it.id && m.day === day) { m.qty = r3(m.qty + qty); m.value = r2(m.value + qty * cost); m.cost = cost; m.at = at.toISOString(); return m; }
    }
  }
  const m = { id: id('mv'), at: at.toISOString(), day: cairoDay(at), type, item: it.id, qty, cost, value: r2(o.value != null ? o.value : qty * cost), by: str(o.by, 60) };
  if (o.reason) m.reason = str(o.reason, 80);
  if (o.note) m.note = str(o.note, 200);
  if (o.ref) m.ref = str(o.ref, 40);
  db.moves.push(m); return m;
}

/* ---------- recipes ---------- */
function rows(list, what) {   // [{ item, qty }] as the panel sends them: known items, sensible quantities, one row for each item
  const out = new Map();
  for (const r of (Array.isArray(list) ? list : []).slice(0, 60)) {
    const it = itemById(r && r.item); if (!it) continue;
    out.set(it.id, num(r.qty, 0, 100000, `${what}: type how much ${it.name} it uses, in ${it.use}.`));
  }
  return [...out].map(([item, qty]) => ({ item, qty }));
}
/* what one unit uses, in recipe units: Map(item id → quantity). null when nothing is written down for it. */
function recipeOf(kind, key, temp, option) {
  const map = new Map(), add = list => (list || []).forEach(r => map.set(r.item, r.qty));
  if (kind === 'extra') { const R = db.recipes.extras[key]; if (!R || !R.length) return null; add(R); }
  else {
    const R = db.recipes.items[key]; if (!R) return null;
    add(R.base); if (temp && R.temp) add(R.temp[temp]); if (option && R.opt) add(R.opt[option]);
  }
  for (const [k, q] of map) if (!(q > 0) || !itemById(k)) map.delete(k);
  return map.size ? map : null;
}
function lineUse(l) {   // one unit of an order line: the item's recipe and its extras' recipes together
  const total = new Map(); let any = false;
  const add = m => { if (!m) return; any = true; for (const [k, q] of m) total.set(k, (total.get(k) || 0) + q); };
  add(recipeOf('item', l.id, l.temp, l.option));
  for (const x of l.extras || []) add(recipeOf('extra', x.id));
  return any ? total : null;
}
const costOfMap = map => { let c = 0; if (map) for (const [k, q] of map) c += q * perUse(itemById(k)); return c; };
/* what one unit of an order line costs to make today (without VAT); null when it has no recipe */
const costOf = l => { const m = lineUse(l); return m ? r2(costOfMap(m)) : null; };

/* ---------- orders: a paid order uses stock, a refund puts it back ---------- */
function apply(o, sign, by) {   // sign -1 takes o.stock off the shelf, +1 puts it back
  const touched = [];
  for (const [k, n] of o.stock || []) { const it = itemById(k); if (it) { move('sale', it, sign * n, { by }); touched.push(it.id); } }
  return touched;
}
function onPaid(o) {
  if (o.stockTaken) return;
  o.stockTaken = true;
  const total = new Map(); let cost = 0, any = false;
  for (const l of o.items || []) {
    const use = lineUse(l); if (!use) continue;
    any = true; const c = costOfMap(use); l.cost = r2(c); cost += c * l.qty;
    for (const [k, q] of use) total.set(k, (total.get(k) || 0) + q * l.qty);
  }
  if (any) {
    o.cost = r2(cost); o.stock = [];
    for (const [k, q] of total) { const n = r3(q / itemById(k).factor); if (n) o.stock.push([k, n]); }
    const touched = apply(o, -1, '');
    save(true); ranOut(touched);
  }
  orders.save();
}
function onChange(o) {
  if (!o.stock || !o.stock.length) return;
  if (o.status === 'refunded' && o.refund && o.refund.wasted) {   // refunded at the till after it was made: nothing goes back on the shelf, and it counts as waste, not as a sale
    if (!o.stockWasted && !o.stockBack) {
      o.stockWasted = true;
      for (const [k, n] of o.stock) { const it = itemById(k); if (it) { move('sale', it, n, { by: '' }); move('waste', it, -n, { by: o.refund.by, reason: 'Refunded order', note: `Order ${o.no ? '#' + o.no : o.id}${o.refund.reason ? ' · ' + o.refund.reason : ''}`, ref: o.id }); } }
      save(true); orders.save();
    }
    return;
  }
  if (o.status === 'refunded' && !o.stockBack) { o.stockBack = true; apply(o, 1, ''); save(true); orders.save(); }
  else if (PAID.has(o.status) && o.stockBack) { o.stockBack = false; const t = apply(o, -1, ''); save(true); orders.save(); ranOut(t); }   // "not refunded after all"
}
/* the optional switch: when an ingredient is finished, the menu items made with it are marked sold out. Never un-marked here. */
function ranOut(ids) {
  if (!db.settings.autoSoldOut) return [];
  const gone = new Set([...new Set(ids)].filter(k => { const it = itemById(k); return it && !it.archived && it.qty <= 0; }));
  if (!gone.size) return [];
  const uses = R => [R.base, ...Object.values(R.temp || {}), ...Object.values(R.opt || {})].some(list => (list || []).some(r => r.qty > 0 && gone.has(r.item)));
  const menu = JSON.parse(JSON.stringify(store.menu())), marked = [];
  menu.sections.forEach(s => s.groups.forEach(g => g.items.forEach(it => { const R = db.recipes.items[it.id]; if (R && !it.soldOut && !it.hidden && uses(R)) { it.soldOut = true; marked.push(it.name); } })));
  if (!marked.length) return [];
  try {
    store.as('Inventory'); store.saveMenu(menu, null);
    store.log('stock', [`Out of ${[...gone].map(k => itemById(k).name).join(', ')}: marked sold out on the menu: ${marked.join(', ')}`]);
  } catch (e) { console.error('[stock] could not mark items sold out: ' + e.message); return []; }
  return marked;
}

/* ---------- numbers for the panel and the reports ---------- */
const active = () => db.items.filter(i => !i.archived);
const value = () => r2(active().reduce((s, i) => s + Math.max(0, i.qty) * i.cost, 0));
/* items at or under their low level, with how many to order to be back at the par level */
function low() {
  return active().filter(i => i.low > 0 && i.qty <= i.low).map(i => {
    const sup = supplierById(i.supplier), target = i.par > i.low ? i.par : i.low * 2;
    return { id: i.id, name: i.name, unit: i.unit, qty: i.qty, low: i.low, par: i.par, order: Math.max(1, Math.ceil(r3(target - i.qty))), cost: i.cost, supplier: sup ? sup.id : '', supplierName: sup ? sup.name : '' };
  }).sort((a, b) => a.supplierName.localeCompare(b.supplierName) || a.name.localeCompare(b.name));
}
const between = (from, to) => db.moves.filter(m => m.day >= from && m.day <= to);
/* what was used, by item: { id, name, unit, sale, waste, adjust, count, purchase } each { qty, cost } (quantities in the buying unit; used = positive) */
function usage(from, to) {
  const out = new Map();
  for (const m of between(from, to)) {
    const it = itemById(m.item); if (!it || m.type === 'opening') continue;
    if (!out.has(it.id)) out.set(it.id, { id: it.id, name: it.name, unit: it.unit, category: it.category, sale: { qty: 0, cost: 0 }, waste: { qty: 0, cost: 0 }, adjust: { qty: 0, cost: 0 }, count: { qty: 0, cost: 0 }, purchase: { qty: 0, cost: 0 } });
    const x = out.get(it.id)[m.type], sign = m.type === 'purchase' ? 1 : -1;   // a purchase counts what came in; the others count what went out
    x.qty = r3(x.qty + sign * m.qty); x.cost = r2(x.cost + sign * m.value);
  }
  return [...out.values()].sort((a, b) => (b.sale.cost + b.waste.cost) - (a.sale.cost + a.waste.cost));
}
/* money, in EGP: purchases bought, waste thrown away, consumption (what sales used), variance (counts: minus = missing), adjustments */
function summary(from, to) {
  const s = { purchases: 0, waste: 0, consumption: 0, variance: 0, adjustments: 0 };
  for (const m of between(from, to)) {
    if (m.type === 'purchase') s.purchases += m.value; else if (m.type === 'waste') s.waste -= m.value; else if (m.type === 'sale') s.consumption -= m.value;
    else if (m.type === 'count') s.variance += m.value; else if (m.type === 'adjust') s.adjustments += m.value;
  }
  for (const k in s) s[k] = r2(s[k]);
  return s;
}
/* the menu with what each item costs to make: one row for each item, a line for each way it is sold */
function costing() {
  const out = [];
  for (const { it, section, group } of store.items()) {
    const R = db.recipes.items[it.id], temps = it.serve || [null], opts = it.options ? it.options.map((o, i) => [o[0], i]) : [['', 0]], variants = [];
    for (const t of temps) for (const [label, i] of opts) {
      const m = recipeOf('item', it.id, t, label), price = store.unitPrice(it, t, i);
      variants.push({ temp: t, option: label, cost: m ? r2(costOfMap(m)) : null, price: price == null ? null : price });
    }
    out.push({ id: it.id, name: it.name, section: section.title, group: group.title, hidden: !!it.hidden, serve: it.serve || null, options: it.options ? it.options.map(o => o[0]) : null, has: !!(R && recipeOf('item', it.id, temps[0], opts[0][0])), variants });
  }
  return out;
}
const extrasCosting = () => store.extras().map(x => { const m = recipeOf('extra', x.id); return { id: x.id, name: x.name, price: x.price, cost: m ? r2(costOfMap(m)) : null, has: !!m }; });

function state(extra) {
  const today = cairoDay(), month = today.slice(0, 8) + '01', rows = costing(), last = db.counts[db.counts.length - 1] || null;
  return { today, items: db.items, suppliers: db.suppliers, recipes: db.recipes, settings: db.settings, reasons: WASTE, cats: CATS, types: TYPES, vat: store.vat(),
    purchases: db.purchases.slice(-200).reverse(), counts: db.counts.slice(-60).reverse(), costing: rows, extras: extrasCosting(), recent: db.moves.slice(-12).reverse(),
    overview: { value: value(), low: low(), month: summary(month, today), monthFrom: month, noRecipe: rows.filter(r => !r.has && !r.hidden).length, menuItems: rows.filter(r => !r.hidden).length,
      lastCount: last ? { at: last.at, by: last.by, value: last.value, lines: last.lines.filter(l => l.diff).sort((a, b) => Math.abs(b.value) - Math.abs(a.value)).slice(0, 6) } : null }, ...extra };
}

/* ---------- what the panel can do ---------- */
function saveItem(x, by) {
  const old = x.id ? itemById(x.id) : null; if (x.id && !old) throw fail('That item no longer exists.');
  const name = str(x.name, 60); if (!name) throw fail('Give the item a name, like “Espresso beans” or “Whole milk”.');
  if (db.items.some(i => i !== old && !i.archived && i.name.toLowerCase() === name.toLowerCase())) throw fail(`There is already an item called ${name}.`);
  const unit = str(x.unit, 16).toLowerCase() || 'piece', use = str(x.use, 16).toLowerCase() || unit;
  const factor = use === unit ? 1 : num(x.factor, 0.001, 1000000, `How many ${use} are in one ${unit}? Type a number, like 1000 for a 1 kg bag measured in g.`);
  const it = old || { id: id('si'), qty: 0, createdAt: new Date().toISOString() };
  const was = old ? { ...old } : null;
  Object.assign(it, { name, category: str(x.category, 30), unit, use, factor,
    cost: num(x.cost === '' || x.cost == null ? 0 : x.cost, 0, 1000000, `Type what one ${unit} costs, in pounds.`, 2), costing: x.costing === 'fixed' ? 'fixed' : 'average',
    low: num(x.low === '' || x.low == null ? 0 : x.low, 0, 1000000, 'The low level must be a number (0 for no alert).'), par: num(x.par === '' || x.par == null ? 0 : x.par, 0, 1000000, 'The “order up to” level must be a number (0 if you do not use it).'),
    supplier: supplierById(x.supplier) ? String(x.supplier) : '' });
  if (it.par && it.par < it.low) throw fail('The “order up to” level should be higher than the low level.');
  if (!old) {
    db.items.push(it);
    const open = x.qty === '' || x.qty == null ? 0 : num(x.qty, 0, 1000000, `Type how many ${unit} you have now (0 if none).`);
    if (open) move('opening', it, open, { by, note: 'Stock when the item was added' });
    store.log('stock', [`Added ${name}${open ? ` with ${qtyText(open, it)} on hand` : ''}, ${it.cost} EGP for one ${unit}`]);
  } else {
    const lines = [];
    if (was.name !== it.name) lines.push(`${was.name} renamed ${it.name}`);
    if (was.cost !== it.cost) lines.push(`${it.name}: cost ${was.cost} → ${it.cost} EGP for one ${it.unit}`);
    if (was.unit !== it.unit || was.use !== it.use || was.factor !== it.factor) lines.push(`${it.name}: 1 ${it.unit} = ${it.factor} ${it.use} (was 1 ${was.unit} = ${was.factor} ${was.use})`);
    if (was.low !== it.low || was.par !== it.par) lines.push(`${it.name}: low level ${it.low || 'none'}, order up to ${it.par || 'none'}`);
    if (lines.length) store.log('stock', lines);
  }
  return it;
}
function usedIn(itemId) {
  const names = [], has = list => (list || []).some(r => r.item === itemId && r.qty > 0);
  for (const { it } of store.items()) { const R = db.recipes.items[it.id]; if (R && [R.base, ...Object.values(R.temp || {}), ...Object.values(R.opt || {})].some(has)) names.push(it.name); }
  for (const x of store.extras()) if (has(db.recipes.extras[x.id])) names.push(x.name);
  return names;
}
function itemAction(b) {
  const it = itemById(b.id); if (!it) throw fail('That item no longer exists.');
  if (b.itemAction === 'restore') { if (db.items.some(i => i !== it && !i.archived && i.name.toLowerCase() === it.name.toLowerCase())) throw fail(`There is already an item called ${it.name}. Rename one of them first.`); it.archived = false; store.log('stock', [`${it.name} brought back`]); return; }
  const used = usedIn(it.id);
  if (used.length) throw fail(`${it.name} is in the recipe of ${used.slice(0, 4).join(', ')}${used.length > 4 ? ` and ${used.length - 4} more` : ''}. Take it out of those recipes first.`);
  if (db.moves.some(m => m.item === it.id)) { it.archived = true; store.log('stock', [`${it.name} archived (its history is kept)`]); }
  else { db.items = db.items.filter(i => i !== it); store.log('stock', [`${it.name} removed`]); }
}
function saveSupplier(x) {
  const old = x.id ? supplierById(x.id) : null; if (x.id && !old) throw fail('That supplier no longer exists.');
  const name = str(x.name, 60); if (!name) throw fail('Give the supplier a name.');
  if (db.suppliers.some(s => s !== old && s.name.toLowerCase() === name.toLowerCase())) throw fail(`There is already a supplier called ${name}.`);
  const s = old || { id: id('su'), createdAt: new Date().toISOString() };
  Object.assign(s, { name, contact: str(x.contact, 60), phone: String(x.phone || '').replace(/[^\d+]/g, '').slice(0, 16), note: str(x.note, 200) });
  if (!old) { db.suppliers.push(s); store.log('stock', [`Supplier ${name} added`]); }
  return s;
}
function saveRecipe(x) {
  const kind = x.kind === 'extra' ? 'extra' : 'item', key = String(x.id || '');
  if (kind === 'extra') {
    const ex = store.extra(key); if (!ex) throw fail('That extra is no longer on the menu.');
    const list = rows(x.base, ex.name).filter(r => r.qty > 0);
    if (list.length) db.recipes.extras[key] = list; else delete db.recipes.extras[key];
    store.log('stock', [`Recipe of the extra ${ex.name} ${list.length ? 'saved: ' + plural(list.length, 'ingredient') : 'cleared'}`]);
    return;
  }
  const found = store.item(key); if (!found) throw fail('That item is no longer on the menu.');
  const it = found.it, R = { base: rows(x.base, it.name).filter(r => r.qty > 0) }, baseIds = new Set(R.base.map(r => r.item));
  /* a change for a variant: kept only when it differs from the base (0 = this variant does not use it) */
  const diff = list => rows(list, it.name).filter(r => { const b = R.base.find(q => q.item === r.item); return b ? b.qty !== r.qty : r.qty > 0; });
  const temps = (it.serve || []).filter(t => x.temp && x.temp[t]), opts = (it.options || []).map(o => o[0]).filter(l => x.opt && x.opt[l]);
  for (const t of temps) { const d = diff(x.temp[t]); if (d.length) (R.temp = R.temp || {})[t] = d; }
  for (const l of opts) { const d = diff(x.opt[l]); if (d.length) (R.opt = R.opt || {})[l] = d; }
  if (!baseIds.size && !R.temp && !R.opt) delete db.recipes.items[key]; else db.recipes.items[key] = R;
  store.log('stock', [`Recipe of ${it.name} ${db.recipes.items[key] ? 'saved: ' + plural(R.base.length, 'ingredient') + (R.temp || R.opt ? ', with changes for ' + [...Object.keys(R.temp || {}), ...Object.keys(R.opt || {})].join(', ') : '') : 'cleared'}`]);
}
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
function copyRecipe(b) {
  const from = db.recipes.items[String(b.from || '')], to = store.item(b.id), src = store.item(b.from);
  if (!to || !src) throw fail('That item is no longer on the menu.');
  if (!from) throw fail(`${src.it.name} has no recipe to copy.`);
  const R = { base: from.base.map(r => ({ ...r })) }, serve = to.it.serve || [], labels = (to.it.options || []).map(o => o[0]);
  for (const t of Object.keys(from.temp || {})) if (serve.includes(t)) (R.temp = R.temp || {})[t] = from.temp[t].map(r => ({ ...r }));
  for (const l of Object.keys(from.opt || {})) if (labels.includes(l)) (R.opt = R.opt || {})[l] = from.opt[l].map(r => ({ ...r }));
  db.recipes.items[to.it.id] = R;
  store.log('stock', [`Recipe of ${to.it.name} copied from ${src.it.name}`]);
}
function purchase(x, by) {
  const today = cairoDay(), day = isDay(x.date) ? x.date : today; if (day > today) throw fail('The invoice date is in the future.');
  const sup = x.supplier ? supplierById(x.supplier) : null; if (x.supplier && !sup) throw fail('That supplier no longer exists.');
  const invoice = str(x.invoice, 40);
  if (invoice && db.purchases.some(p => !p.cancelled && p.invoice.toLowerCase() === invoice.toLowerCase() && p.supplier === (sup ? sup.id : ''))) throw fail(`Invoice ${invoice}${sup ? ' from ' + sup.name : ''} is already entered.`);
  const seen = new Set(), lines = (Array.isArray(x.lines) ? x.lines : []).slice(0, 80).filter(l => l && l.item).map(l => {
    const it = itemById(l.item); if (!it || it.archived) throw fail('One of the items on this purchase no longer exists.');
    if (seen.has(it.id)) throw fail(`${it.name} is on this purchase twice. Put it on one line.`); seen.add(it.id);
    return { it, qty: num(l.qty, 0.001, 1000000, `${it.name}: type how many ${it.unit} arrived.`), cost: num(l.cost, 0, 1000000, `${it.name}: type what one ${it.unit} cost, in pounds.`, 2) };
  });
  if (!lines.length) throw fail('Add at least one item to the purchase.');
  const extra = x.extra === '' || x.extra == null ? 0 : num(x.extra, 0, 1000000, 'The extra costs must be a number of pounds (delivery, for example).', 2);
  const goods = lines.reduce((s, l) => s + l.qty * l.cost, 0), units = lines.reduce((s, l) => s + l.qty, 0);
  const doc = { id: id('pu'), day, at: new Date().toISOString(), by, supplier: sup ? sup.id : '', supplierName: sup ? sup.name : '', invoice, note: str(x.note, 200), extra, total: r2(goods + extra), lines: [] };
  for (const l of lines) {
    const share = extra ? extra * (goods > 0 ? l.qty * l.cost / goods : l.qty / units) : 0, landed = r2(l.cost + share / l.qty), it = l.it, before = it.cost;
    if (it.costing === 'average') { const have = Math.max(0, it.qty); it.cost = r2((have * it.cost + l.qty * landed) / (have + l.qty)); }
    move('purchase', it, l.qty, { by, cost: landed, value: l.qty * l.cost + share, ref: doc.id, note: [doc.supplierName, invoice && 'invoice ' + invoice].filter(Boolean).join(', ') });
    if (!it.supplier && sup) it.supplier = sup.id;
    doc.lines.push({ item: it.id, name: it.name, unit: it.unit, qty: l.qty, cost: l.cost, landed, value: r2(l.qty * l.cost + share), before, after: it.cost });
  }
  db.purchases.push(doc);
  store.log('stock', [`Purchase${sup ? ' from ' + sup.name : ''}${invoice ? ' (invoice ' + invoice + ')' : ''}: ${doc.lines.map(l => `${r3(l.qty)} ${l.unit} ${l.name}`).join(', ')}. Total ${doc.total} EGP`]);
  return doc;
}
function cancelPurchase(b, by) {
  const doc = db.purchases.find(p => p.id === String(b.id || '')); if (!doc || doc.cancelled) throw fail('That purchase cannot be cancelled.');
  const touched = [];
  for (const l of doc.lines) {
    const it = itemById(l.item); if (!it) continue;
    if (it.costing === 'average' && it.qty - l.qty > 0) { const c = (it.qty * it.cost - l.value) / (it.qty - l.qty); if (c > 0) it.cost = r2(c); }
    move('purchase', it, -l.qty, { by, cost: l.landed, value: -l.value, ref: doc.id, note: 'Purchase cancelled' }); touched.push(it.id);
  }
  doc.cancelled = { at: new Date().toISOString(), by };
  store.log('stock', [`Purchase${doc.supplierName ? ' from ' + doc.supplierName : ''}${doc.invoice ? ' (invoice ' + doc.invoice + ')' : ''} of ${doc.total} EGP cancelled: the stock was taken back out`]);
  return touched;
}
function waste(x, by) {
  const reason = WASTE.includes(x.reason) ? x.reason : 'Other', note = str(x.note, 200), touched = [];
  if (x.menu) {   // something that was made: its recipe is what was wasted
    const found = store.item(x.menu); if (!found) throw fail('That item is no longer on the menu.');
    const n = num(x.qty, 1, 500, 'Type how many were wasted.', 0), temp = (found.it.serve || []).includes(x.temp) ? x.temp : (found.it.serve || [null])[0];
    const option = found.it.options ? (found.it.options.find(o => o[0] === x.option) || found.it.options[0])[0] : '';
    const use = recipeOf('item', found.it.id, temp, option); if (!use) throw fail(`${found.it.name} has no recipe yet, so there is nothing to take off the shelf.`);
    for (const [k, q] of use) { const it = itemById(k); move('waste', it, -q * n / it.factor, { by, reason, note: [`${n} × ${found.it.name}`, note].filter(Boolean).join(' · ') }); touched.push(k); }
    store.log('stock', [`Waste: ${n} × ${found.it.name} (${reason.toLowerCase()})`]);
    return touched;
  }
  const it = itemById(x.item); if (!it || it.archived) throw fail('Choose the item that was wasted.');
  const inUse = x.unit === 'use' && it.use !== it.unit, q = num(x.qty, 0.001, 1000000, `Type how much ${it.name} was wasted.`), n = inUse ? q / it.factor : q;
  const m = move('waste', it, -n, { by, reason, note }); if (!m) throw fail('That is too little to count.');
  store.log('stock', [`Waste: ${r3(q)} ${inUse ? it.use : it.unit} ${it.name} (${reason.toLowerCase()}), worth ${Math.abs(m.value)} EGP`]);
  return [it.id];
}
function adjust(x, by) {
  const it = itemById(x.item); if (!it || it.archived) throw fail('Choose the item to adjust.');
  const reason = str(x.reason, 80); if (!reason) throw fail('Say why, in a few words. It is shown in the history.');
  const mode = ['set', 'add', 'remove'].includes(x.mode) ? x.mode : 'set', q = num(x.qty, 0, 1000000, `Type a number of ${it.unit}.`);
  const delta = mode === 'set' ? q - it.qty : mode === 'add' ? q : -q, m = move('adjust', it, delta, { by, reason });
  if (!m) throw fail(mode === 'set' ? `${it.name} is already at ${qtyText(q, it)}.` : 'Type a number above zero.');
  store.log('stock', [`${it.name} adjusted ${m.qty > 0 ? '+' : ''}${qtyText(m.qty, it)}, now ${qtyText(it.qty, it)} (${reason})`]);
  return [it.id];
}
function count(x, by) {
  const seen = new Set(), lines = (Array.isArray(x.lines) ? x.lines : []).slice(0, 600).filter(l => l && l.counted !== '' && l.counted != null).map(l => {
    const it = itemById(l.item); if (!it || it.archived || seen.has(it.id)) return null; seen.add(it.id);
    return { it, counted: num(l.counted, 0, 1000000, `${it.name}: type how many ${it.unit} are on the shelf.`) };
  }).filter(Boolean);
  if (!lines.length) throw fail('Type what is on the shelf for at least one item.');
  const doc = { id: id('ct'), at: new Date().toISOString(), day: cairoDay(), by, note: str(x.note, 200), lines: [], value: 0 }, touched = [];
  for (const l of lines) {
    const it = l.it, expected = it.qty, diff = r3(l.counted - expected);
    if (diff) { move('count', it, diff, { by, ref: doc.id, note: doc.note }); touched.push(it.id); }
    doc.lines.push({ item: it.id, name: it.name, unit: it.unit, expected, counted: l.counted, diff, cost: it.cost, value: r2(diff * it.cost) });
  }
  doc.value = r2(doc.lines.reduce((s, l) => s + l.value, 0));
  db.counts.push(doc);
  const off = doc.lines.filter(l => l.diff).length;
  store.log('stock', [`Stock count of ${plural(doc.lines.length, 'item')}: ${off ? plural(off, 'difference') + ', worth ' + doc.value + ' EGP' : 'everything matched'}`]);
  return touched;
}

/* ---------- CSV ---------- */
function exportCsv(ctx, type, from, to) {
  const supName = i => { const s = supplierById(i.supplier); return s ? s.name : ''; }, today = cairoDay();
  if (type === 'ledger') {
    const rows = [['Date', 'Time', 'Type', 'Item', 'Quantity', 'Unit', 'Cost of one unit (EGP)', 'Value (EGP)', 'Reason', 'Note', 'By', 'Reference']];
    const time = iso => new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Cairo', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(iso));
    for (const m of between(from, to)) { const it = itemById(m.item); rows.push([m.day, time(m.at), TYPES[m.type] || m.type, it ? it.name : '(removed)', m.qty, it ? it.unit : '', m.cost, m.value, m.reason || '', m.note || '', m.by || '', m.ref || '']); }
    return ctx.csv(`refill-stock-history-${from}-to-${to}.csv`, rows);
  }
  if (type === 'costing') {
    const rows = [['Section', 'Category', 'Item', 'Served', 'Cost to make (EGP)', 'Menu price without VAT (EGP)', 'Margin (EGP)', 'Food cost %', 'Recipe']];
    for (const r of costing()) for (const v of r.variants) rows.push([r.section, r.group, r.name, [v.temp, v.option].filter(Boolean).join(' · '), v.cost == null ? '' : v.cost, v.price == null ? '' : v.price,
      v.cost != null && v.price != null ? r2(v.price - v.cost) : '', v.cost != null && v.price ? r2(v.cost / v.price * 100) : '', v.cost == null ? 'No recipe' : 'Yes']);
    for (const x of extrasCosting()) rows.push(['Extras', '', x.name, '', x.cost == null ? '' : x.cost, x.price, x.cost != null ? r2(x.price - x.cost) : '', x.cost != null && x.price ? r2(x.cost / x.price * 100) : '', x.has ? 'Yes' : 'No recipe']);
    return ctx.csv(`refill-menu-costing-${today}.csv`, rows);
  }
  const rows = [['Item', 'Category', 'On hand', 'Unit', 'Cost of one unit (EGP)', 'Value on the shelf (EGP)', 'Low level', 'Order up to', 'Supplier', 'Recipes measure in', 'One unit is', 'Cost follows', 'Status']];
  for (const i of db.items) rows.push([i.name, i.category, i.qty, i.unit, i.cost, r2(Math.max(0, i.qty) * i.cost), i.low || '', i.par || '', supName(i), i.use, `${i.factor} ${i.use}`, i.costing === 'fixed' ? 'The cost you typed' : 'Average of purchases', i.archived ? 'Archived' : i.low && i.qty <= i.low ? 'Low' : 'OK']);
  ctx.csv(`refill-stock-${today}.csv`, rows);
}

const admin = {
  perm: 'stock', limit: 256 * 1024,
  get(ctx) {
    const q = ctx.url.searchParams, today = cairoDay();
    let from = q.get('from'), to = q.get('to'); if (!isDay(from)) from = today.slice(0, 8) + '01'; if (!isDay(to)) to = today; if (to < from) [from, to] = [to, from];
    if (q.get('export')) return exportCsv(ctx, q.get('export'), from, to);
    if (q.get('history')) {
      const item = q.get('item') || '', type = q.get('type') || '', list = between(from, to).filter(m => (!item || m.item === item) && (!type || m.type === type));
      return { from, to, total: list.length, moves: list.slice(-500).reverse(), usage: usage(from, to), summary: summary(from, to) };
    }
    return state();
  },
  post(ctx, b) {
    const by = ctx.me.name; let touched = [], extra = {};
    if (b.item) extra.saved = saveItem(b.item, by).id;
    else if (b.itemAction) itemAction(b);
    else if (b.supplier) extra.saved = saveSupplier(b.supplier).id;
    else if (b.supplierRemove) { const s = supplierById(b.supplierRemove); if (!s) throw fail('That supplier no longer exists.'); db.suppliers = db.suppliers.filter(x => x !== s); db.items.forEach(i => { if (i.supplier === s.id) i.supplier = ''; }); store.log('stock', [`Supplier ${s.name} removed`]); }
    else if (b.recipe) saveRecipe(b.recipe);
    else if (b.copyRecipe) copyRecipe(b.copyRecipe);
    else if (b.purchase) extra.saved = purchase(b.purchase, by).id;
    else if (b.purchaseCancel) touched = cancelPurchase({ id: b.purchaseCancel }, by);
    else if (b.waste) touched = waste(b.waste, by);
    else if (b.adjust) touched = adjust(b.adjust, by);
    else if (b.count) touched = count(b.count, by);
    else if (b.settings) { const on = !!b.settings.autoSoldOut; if (on !== db.settings.autoSoldOut) { db.settings.autoSoldOut = on; store.log('stock', [on ? 'Inventory: menu items are marked sold out when an ingredient runs out' : 'Inventory: running out no longer marks menu items sold out']); } }
    else throw fail('That did not work. Please try again.');
    save();
    const marked = ranOut(touched); store.as(by);
    if (marked.length) extra.soldOut = marked;
    return state(extra);
  },
};
function connect(o) { orders = o; o.on('paid', onPaid); o.on('change', onChange); }
const items = () => active().map(i => { const s = supplierById(i.supplier); return { ...i, supplierName: s ? s.name : '' }; });
module.exports = { connect, admin, usage, value, low, costOf, summary, costing, items, trial, saveItem, saveSupplier, saveRecipe, adjust, ranOut, save: () => save(),
  find: name => { const n = str(name, 60).toLowerCase(); return db.items.find(i => !i.archived && i.name.toLowerCase() === n) || null; }, itemById, suppliers: () => db.suppliers, recipes: () => db.recipes, watch: fn => { watchers.push(fn); }, _test: { db: () => db, recipeOf, lineUse, move, itemById, onPaid, onChange, saveItem, saveRecipe, purchase, count, waste, adjust, ranOut, write } };
