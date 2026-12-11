/* REFILL · customers (/admin → Customers). Zero dependencies.

   A customer is a mobile number, always written 01xxxxxxxxx. Nothing is copied: a profile is put together, when it
   is asked for, from three places:
     1. the paid orders of every channel (orders.json): how often, how much, what, when
     2. the Refill Cards (wallet.js): stamps and free drinks waiting
     3. the details saved by hand in data/customers.json: a name, an email, a birthday, tags, a note, "blocked"
   So an order that is refunded later, or a card that is edited, shows right the next time the page opens.

   "Blocked" is a warning for the staff (the name shows in red). It never stops an order.
   Everything here is behind the "Customers" permission; there is no public address. The till asks find(), search()
   and remember() from inside the server. */
'use strict';
const store = require('./store');

const FILE = 'customers.json', fail = store.fail;
let orders = null, wallet = null;
let db = store.read(FILE, null);
if (!db || !db.people || typeof db.people !== 'object' || Array.isArray(db.people)) db = { people: {} };
const save = () => store.write(FILE, db);
/* imports.js checks a whole file with the same code as the panel, on a copy: nothing is kept */
const trial = fn => { const real = db; db = JSON.parse(JSON.stringify(db)); try { return fn(); } finally { db = real; } };

const PAID = new Set(['paid', 'ready', 'collected']);
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const str = (s, max) => String(s == null ? '' : s).replace(/[\u0000-\u001f\u007f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
const r2 = n => Math.round(n * 100) / 100;
/* a mobile number as we keep it: 01xxxxxxxxx. Accepts +20, 0020, spaces, dashes and Arabic digits (the same rule as the Refill Card). */
const phoneOf = v => { const m = /^(?:\+?20|0020|0)?(1[0125]\d{8})$/.exec(String(v == null ? '' : v).replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/[^\d+]/g, '').slice(0, 16)); return m ? '0' + m[1] : ''; };
const dayNum = day => Math.round(new Date(day + 'T12:00:00Z').getTime() / 864e5);
const today = () => orders.cairo().day;

/* ---------- what the orders say, by number ---------- */
let cache = null, cacheAt = 0;
const stale = () => { cache = null; };
const PART = [[720, 'morning'], [1020, 'afternoon'], [1260, 'evening'], [1440, 'night']];   // minutes after midnight, Cairo time
function fromOrders() {
  if (cache && Date.now() - cacheAt < 5000) return cache;
  const m = new Map(), mode = orders.mode();
  for (const o of orders.all()) {
    if (o.mode !== mode || !(PAID.has(o.status) || o.status === 'refunded')) continue;
    const phone = phoneOf(o.phone); if (!phone) continue;
    let c = m.get(phone);
    if (!c) { c = { orders: 0, spent: 0, saved: 0, refunds: 0, firstDay: '', lastDay: '', nameAt: '', name: '', days: [], items: new Map(), parts: {}, channels: {}, coupons: new Set(), history: [] }; m.set(phone, c); }
    const at = o.paidAt || o.createdAt || '';
    c.history.push(o);
    if (o.name && at >= c.nameAt) { c.nameAt = at; c.name = o.name; }   // the name on their latest order
    if (o.status === 'refunded') { c.refunds++; continue; }
    c.orders++; c.spent += o.total; c.days.push(o.day);
    c.saved += (o.discount || 0) + o.items.reduce((s, l) => s + (l.wasEach != null && l.each != null ? (l.wasEach - l.each) * l.qty : 0), 0);
    if (!c.firstDay || o.day < c.firstDay) c.firstDay = o.day;
    if (o.day > c.lastDay) c.lastDay = o.day;
    if (o.coupon) c.coupons.add(o.coupon);
    const ch = o.channel || 'online'; c.channels[ch] = (c.channels[ch] || 0) + 1;
    const min = orders.cairo(new Date(at || Date.now())).minutes, part = PART.find(p => min < p[0])[1]; c.parts[part] = (c.parts[part] || 0) + 1;
    for (const l of o.items) c.items.set(l.name, (c.items.get(l.name) || 0) + l.qty);
  }
  cache = m; cacheAt = Date.now();
  return m;
}
const cardsByPhone = () => { const m = new Map(); for (const c of wallet ? wallet.adminCards() : []) { const p = phoneOf(c.phone); if (p && (!m.has(p) || String(c.updatedAt) > String(m.get(p).updatedAt))) m.set(p, c); } return m; };
const top = (map, n) => [...map.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, n);

/* ---------- one customer, as the list shows them ---------- */
function row(phone, o, card, p, day) {
  const t = dayNum(day), lastAgo = o && o.lastDay ? t - dayNum(o.lastDay) : null, firstAgo = o && o.firstDay ? t - dayNum(o.firstDay) : null;
  const n = o ? o.orders : 0, spent = o ? r2(o.spent) : 0, recent = o ? o.days.filter(d => t - dayNum(d) <= 60).length : 0, b = p && p.birthday;
  const segs = [];
  if (n && firstAgo <= 30) segs.push('new');
  if (recent >= 3) segs.push('regular');
  if (n >= 2 && lastAgo > 45) segs.push('lapsed');
  if (card) segs.push('card');
  if (b && b.m === Number(day.slice(5, 7))) segs.push('birthday');
  if (p && p.blocked) segs.push('blocked');
  return { phone, name: (p && p.name) || (o && o.name) || (card && card.name) || 'No name yet', orders: n, spent, average: n ? r2(spent / n) : 0,
    firstDay: o ? o.firstDay : '', lastDay: o ? o.lastDay : '', lastAgo, tags: p && p.tags ? p.tags : [], note: (p && p.note) || '', blocked: !!(p && p.blocked),
    birthday: b || null, email: (p && p.email) || '', card: card ? { id: card.id, code: card.code, stamps: card.stamps, free: card.free } : null,
    favourites: o ? top(o.items, 3).map(x => x[0]) : [], segs, since: (p && p.createdAt) || '', saved: !!p };
}
function everyone() {
  const O = fromOrders(), C = cardsByPhone(), day = today(), list = [];
  for (const phone of new Set([...O.keys(), ...C.keys(), ...Object.keys(db.people)])) list.push(row(phone, O.get(phone), C.get(phone), db.people[phone], day));
  /* top spenders: the top tenth by money spent, at least one person */
  const paying = list.filter(c => c.spent > 0).sort((a, b) => b.spent - a.spent);
  paying.slice(0, Math.max(1, Math.ceil(paying.length / 10))).forEach(c => c.segs.push('top'));
  return list;
}
/* one customer without working out everyone (saving, importing a long file) */
function one(phone) { const o = fromOrders().get(phone), c = cardsByPhone().get(phone), p = db.people[phone]; return o || c || p ? row(phone, o, c, p, today()) : null; }
const SEGS = [['all', 'All'], ['new', 'New'], ['regular', 'Regulars'], ['lapsed', 'Lapsed'], ['top', 'Top spenders'], ['card', 'Refill Card'], ['birthday', 'Birthday this month'], ['blocked', 'Blocked']];
const SORT = {
  last: (a, b) => (b.lastDay || '').localeCompare(a.lastDay || '') || b.spent - a.spent || a.name.localeCompare(b.name),
  spent: (a, b) => b.spent - a.spent || a.name.localeCompare(b.name),
  orders: (a, b) => b.orders - a.orders || b.spent - a.spent || a.name.localeCompare(b.name),
  name: (a, b) => a.name.localeCompare(b.name, 'en', { sensitivity: 'base' }),
};
function filter(list, { seg = 'all', q = '', tag = '', sort = 'last' } = {}) {
  q = String(q || '').trim().toLowerCase(); const digits = q.replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/\D/g, '').replace(/^(?:0020|20)(?=1[0125]\d)/, ''), tg = String(tag || '').toLowerCase();
  if (seg !== 'all' && SEGS.some(s => s[0] === seg)) list = list.filter(c => c.segs.includes(seg));
  if (tg) list = list.filter(c => c.tags.some(t => t.toLowerCase() === tg));
  if (q) list = list.filter(c => c.name.toLowerCase().includes(q) || (digits.length >= 3 && c.phone.includes(digits)) || c.tags.some(t => t.toLowerCase().includes(q)) || (c.card && c.card.code.toLowerCase().includes(q)));
  return list.slice().sort(SORT[sort] || SORT.last);
}

/* ---------- one customer, in full ---------- */
const CHANNEL = { online: 'Website', till: 'Till' };
function detail(phone) {
  phone = phoneOf(phone); if (!phone) return null;
  const c = everyone().find(x => x.phone === phone); if (!c) return null;
  const o = fromOrders().get(phone), usual = o && top(new Map(Object.entries(o.parts)), 1)[0];
  return { ...c, saved: !!db.people[phone], savedWithOffers: o ? r2(o.saved) : 0, refunds: o ? o.refunds : 0, coupons: o ? [...o.coupons] : [],
    usual: usual && o.orders >= 2 ? usual[0] : '', channels: o ? Object.entries(o.channels).map(([k, n]) => ({ name: CHANNEL[k] || k, orders: n })).sort((a, b) => b.orders - a.orders) : [],
    top: o ? top(o.items, 3).map(([name, qty]) => ({ name, qty })) : [],
    history: o ? o.history.slice().sort((a, b) => (b.paidAt || b.createdAt || '').localeCompare(a.paidAt || a.createdAt || '')).slice(0, 30).map(x => ({ id: x.id, no: x.no || '', day: x.day, at: x.paidAt || x.createdAt, status: x.status,
      channel: CHANNEL[x.channel || 'online'] || x.channel, total: x.total, items: x.items.map(l => `${l.qty} × ${l.name}`).join(', ') })) : [],
    more: o ? Math.max(0, o.history.length - 30) : 0 };
}

/* ---------- saving what the staff type ---------- */
function birthdayOf(b) {
  if (!b || (b.m == null && b.d == null) || (b.m === '' && b.d === '')) return null;
  const m = Number(b.m), d = Number(b.d), y = b.y === '' || b.y == null ? null : Number(b.y);
  if (!Number.isInteger(m) || !Number.isInteger(d) || m < 1 || m > 12 || d < 1 || d > [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m - 1]) throw fail('That birthday is not a real date. Pick a day and a month.');
  if (y != null && (!Number.isInteger(y) || y < 1900 || y > Number(today().slice(0, 4)))) throw fail('The birth year does not look right. Leave it empty if you do not know it.');
  return y != null ? { m, d, y } : { m, d };
}
const birthdayText = b => b ? `${b.d} ${MONTHS[b.m - 1]}${b.y ? ' ' + b.y : ''}` : '';
function tagsOf(v) {
  const out = [];
  for (const t of Array.isArray(v) ? v : []) { const s = str(t, 24).replace(/,/g, ' ').trim(); if (s && !out.some(x => x.toLowerCase() === s.toLowerCase())) out.push(s); }
  if (out.length > 8) throw fail('A customer can have up to 8 tags.');
  return out;
}
function saveOne(input) {
  input = input && typeof input === 'object' ? input : {};
  const phone = phoneOf(input.phone);
  if (!phone) throw fail('Type a mobile number like 010 1234 5678.');
  const known = one(phone), old = db.people[phone] || null;
  if (input.isNew && known) throw fail(`This number is already a customer: ${known.name}.`);
  if (!input.isNew && !known) throw fail('That customer is no longer here.');
  const name = str(input.name, 60), email = str(input.email, 120).toLowerCase();
  if (input.isNew && name.length < 2) throw fail('Type the customer’s name.');
  if (email && !/^[^\s@<>]+@[^\s@<>]+\.[a-z]{2,}$/.test(email)) throw fail('That email address does not look right.');
  const fallback = known ? row(phone, fromOrders().get(phone), cardsByPhone().get(phone), null, today()).name : '';
  const next = { createdAt: old ? old.createdAt : new Date().toISOString(), updatedAt: new Date().toISOString() };
  if ((old && old.byHand) || input.isNew) next.byHand = true;
  if (name && (next.byHand || name !== fallback)) next.name = name;   // the name from the orders is not copied: it follows the next order
  if (email) next.email = email;
  const b = birthdayOf(input.birthday); if (b) next.birthday = b;
  const tags = tagsOf(input.tags); if (tags.length) next.tags = tags;
  if (str(input.note, 500)) next.note = str(input.note, 500);
  if (input.blocked) next.blocked = true;
  /* what changed, in words */
  const was = old || {}, who = `${next.name || fallback || name || 'Customer'} (${phone})`, lines = [];
  if (input.isNew) lines.push(`Customer ${who} added by hand`);
  else {
    const ch = [];
    if ((was.name || '') !== (next.name || '')) ch.push(next.name ? `name set to ${next.name}` : 'name follows their orders again');
    if ((was.email || '') !== (next.email || '')) ch.push(next.email ? 'email saved' : 'email removed');
    if (birthdayText(was.birthday) !== birthdayText(next.birthday)) ch.push(next.birthday ? `birthday ${birthdayText(next.birthday)}` : 'birthday removed');
    if ((was.tags || []).join('|') !== (next.tags || []).join('|')) ch.push(next.tags ? `tags: ${next.tags.join(', ')}` : 'tags removed');
    if ((was.note || '') !== (next.note || '')) ch.push(next.note ? 'note saved' : 'note removed');
    if (!!was.blocked !== !!next.blocked) ch.push(next.blocked ? 'marked blocked' : 'no longer blocked');
    if (ch.length) lines.push(`Customer ${who}: ${ch.join(', ')}`);
  }
  const empty = !next.name && !next.email && !next.birthday && !next.tags && !next.note && !next.blocked && !next.byHand;
  if (empty) delete db.people[phone]; else db.people[phone] = next;
  if (lines.length) { save(); store.log('customers', lines); }
  return input.quick ? null : detail(phone);   // quick: imports.js, which does not need the whole profile back
}
function removeOne(v) {
  const phone = phoneOf(v), old = phone && db.people[phone];
  if (!old) throw fail('There are no saved details for that customer.');
  const c = everyone().find(x => x.phone === phone);
  delete db.people[phone]; save();
  store.log('customers', [`Customer ${c ? c.name : 'Customer'} (${phone}): saved details removed`]);
  return { removed: phone, gone: !detail(phone) };
}

/* ---------- /admin → Customers ---------- */
function list(url) {
  const all = everyone(), P = k => url.searchParams.get(k) || '';
  const opt = { seg: P('seg') || 'all', q: P('q'), tag: P('tag'), sort: P('sort') || 'last' }, found = filter(all, opt);
  const buyers = all.filter(c => c.orders > 0), counts = {}, tags = new Map();
  SEGS.forEach(s => { counts[s[0]] = s[0] === 'all' ? all.length : all.filter(c => c.segs.includes(s[0])).length; });
  all.forEach(c => c.tags.forEach(t => { const k = [...tags.keys()].find(x => x.toLowerCase() === t.toLowerCase()) || t; tags.set(k, (tags.get(k) || 0) + 1); }));
  return { all, found, body: { today: today(), segs: SEGS, counts, tags: top(tags, 60).map(([name, n]) => ({ name, n })), total: found.length, customers: found.slice(0, 2000),
    kpi: { customers: all.length, fresh: counts.new, returning: buyers.length ? Math.round(buyers.filter(c => c.orders >= 2).length / buyers.length * 100) : 0, buyers: buyers.length,
      average: buyers.length ? r2(buyers.reduce((s, c) => s + c.spent, 0) / buyers.length) : 0 } } };
}
const SEG_WORD = { new: 'New', regular: 'Regular', lapsed: 'Lapsed', top: 'Top spender', card: 'Refill Card', birthday: 'Birthday this month', blocked: 'Blocked' };
const admin = {
  perm: 'customers',
  get(ctx) {
    const one = ctx.url.searchParams.get('id');
    if (one != null) { const c = detail(one); if (!c) throw fail('That customer is no longer here.'); return { customer: c, months: MONTHS }; }
    const out = list(ctx.url);
    if (ctx.url.searchParams.get('export')) {
      const rows = [['Name', 'Mobile', 'Orders', 'Spent (EGP)', 'Average order (EGP)', 'First order', 'Last order', 'Favourites', 'Groups', 'Tags', 'Refill Card', 'Stamps', 'Free drinks waiting', 'Birthday', 'Email', 'Blocked', 'Note']];
      /* the number goes out as 010 1234 5678: written plain, a spreadsheet reads it as a sum and drops the first 0 */
      for (const c of out.found) rows.push([c.name, c.phone.replace(/^(\d{3})(\d{4})(\d{4})$/, '$1 $2 $3'), c.orders, c.spent, c.average, c.firstDay, c.lastDay, c.favourites.join('; '), c.segs.map(s => SEG_WORD[s]).join('; '), c.tags.join('; '),
        c.card ? c.card.code : '', c.card ? c.card.stamps : '', c.card ? c.card.free : '', birthdayText(c.birthday), c.email, c.blocked ? 'Yes' : '', c.note]);
      return ctx.csv(`refill-customers-${today()}.csv`, rows);
    }
    return out.body;
  },
  post(ctx, b) {
    b = b || {};
    if (b.save) return { customer: saveOne(b.save), months: MONTHS };
    if (b.remove != null) return removeOne(b.remove);
    throw fail('That did not work. Please try again.');
  },
};

/* ---------- for the till ---------- */
const brief = c => ({ name: c.name, phone: c.phone, orders: c.orders, spent: c.spent, lastDay: c.lastDay, tags: c.tags, note: c.note, blocked: c.blocked, birthday: c.birthday,
  card: c.card ? { code: c.card.code, stamps: c.card.stamps, free: c.card.free } : null, favourites: c.favourites });
function find(v) { const phone = phoneOf(v), c = phone && everyone().find(x => x.phone === phone); return c ? brief(c) : null; }
function search(q, limit = 8) { return str(q, 60).length < 2 ? [] : filter(everyone(), { q, sort: 'last' }).slice(0, Math.max(1, Math.min(50, limit | 0 || 8))).map(brief); }
/* a name typed at the till for a number that has never ordered: kept, so it is there next time. Does nothing when the number is known. */
function remember({ name, phone } = {}) {
  const p = phoneOf(phone), n = str(name, 60);
  if (!p || n.length < 2 || db.people[p] || everyone().some(c => c.phone === p)) return find(p);
  db.people[p] = { name: n, byHand: true, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() }; save();
  return find(p);
}
const connect = (o, w) => { orders = o; wallet = w; o.on('paid', stale); o.on('change', stale); };
module.exports = { connect, admin, find, search, remember, list: () => everyone(), count: () => everyone().length, phoneOf, saveOne, trial, saved: phone => db.people[phone] || null, backup: () => db.people, _test: { everyone, filter, detail, saveOne, stale, birthdayOf, tagsOf } };
