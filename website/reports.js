/* REFILL · /admin → Reports: every sale, from the website and the till, worked out the same way.

   The sums, so they can be checked against a Z report or a bank statement:
   - Sales = what customers paid for orders that were paid and not refunded (VAT, delivery fees and the
     service charge included; tips left out). An order counts on the day it was placed.
   - Without VAT = sales minus the VAT inside them (14% of the price before VAT).
   - An item's sales = its price on the order, after happy-hour prices, minus the part of each discount the
     price engine put on that line (offers-core keeps it as `off`). When a line has no such record (an old
     order), the order's discounts are shared over its items in proportion to their price. Either way the
     items of an order add up to the order.
   - Cost = the ingredients a line used, at the price they had when it was sold (stock.js keeps it on the
     line). A line sold before its recipe existed is costed at today's recipe, and is marked as an estimate.
   - Gross profit = item sales without VAT minus the cost, only for items that have a recipe. Rent, wages
     and bills are not in it. */
'use strict';
const store = require('./store');

let orders = null, stock = null, till = null;
const connect = ({ orders: o, stock: s, till: t }) => { orders = o; stock = s; till = t; };

const PAID = new Set(['paid', 'ready', 'collected']);
const r2 = n => Math.round((Number(n) || 0) * 100) / 100;
const sum = (list, f) => r2(list.reduce((s, x) => s + (Number(f(x)) || 0), 0));
const isDay = s => /^\d{4}-\d{2}-\d{2}$/.test(String(s || '')) && !isNaN(new Date(s + 'T12:00:00Z'));
const addDays = (day, n) => { const d = new Date(day + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const span = (from, to) => Math.round((new Date(to + 'T12:00:00Z') - new Date(from + 'T12:00:00Z')) / 864e5) + 1;
const phoneKey = p => String(p || '').replace(/\D/g, '').slice(-10);
const fail = (msg, status) => Object.assign(new Error(msg), { user: true, status: status || 400 });
const mine = () => orders.all().filter(o => o.mode === orders.mode());   // test-mode orders never count on a live site

/* ---------- one order, seen the same way everywhere ---------- */
const CHANNEL = { website: 'Website', till: 'At the till', apps: 'Delivery apps' };
const channelOf = o => o.channel === 'till' ? (o.source ? 'apps' : 'till') : 'website';
const kindOf = o => {
  if (o.channel === 'till') return o.source ? 'Delivery app' : o.type === 'dinein' ? 'Dine in' : o.type === 'delivery' ? 'Delivery' : 'Takeaway';
  return o.type === 'delivery' ? 'Delivery' : o.pickup === 'table' ? 'Dine in' : 'Takeaway';
};
const chargesOf = o => sum(o.charges || [], c => c.amount);
const eachOf = l => l.each != null ? l.each : orders.charged(l);
const paymentsOf = o => o.channel === 'till' ? (o.payments || []) : o.total > 0 ? [{ method: 'online', name: 'Paid online (Kashier)', kind: 'online', amount: o.total }] : [];
const hourOf = o => Math.floor(orders.cairo(new Date(o.paidAt || o.createdAt)).minutes / 60);
const weekdayOf = o => new Date(o.day + 'T12:00:00Z').getUTCDay();

/* the items of one order: their share of what was paid, without VAT, and what they cost */
function linesOf(o) {
  const gross = o.items.reduce((s, l) => s + eachOf(l) * l.qty, 0), items = Math.max(0, o.total - chargesOf(o));
  const exact = o.items.reduce((s, l) => s + eachOf(l) * l.qty - (l.off || 0), 0), own = Math.abs(exact - items) < 0.05;
  const share = gross > 0 ? items / gross : 0, exVat = o.total > 0 ? (o.total - (o.vat || 0)) / o.total : 1;
  return o.items.map(l => {
    const sales = own ? Math.max(0, eachOf(l) * l.qty - (l.off || 0)) : eachOf(l) * l.qty * share;
    let unitCost = l.cost != null ? l.cost : null, estimated = false;
    if (unitCost == null && stock) { const c = stock.costOf(l); if (c != null) { unitCost = c; estimated = true; } }
    return { l, sales, net: sales * exVat, cost: unitCost == null ? null : unitCost * l.qty, estimated,
      happy: l.event && l.wasEach != null ? Math.max(0, (l.wasEach - eachOf(l)) * l.qty) : 0 };
  });
}

/* ---------- the headline numbers of a list of orders ---------- */
function kpis(list) {
  const paid = list.filter(o => PAID.has(o.status)), back = list.filter(o => o.status === 'refunded');
  let net = 0, costed = 0, cost = 0, happy = 0;
  for (const o of paid) for (const x of linesOf(o)) { net += x.net; happy += x.happy; if (x.cost != null) { costed += x.net; cost += x.cost; } }
  const sales = sum(paid, o => o.total), n = paid.length;
  return {
    sales, orders: n, average: n ? r2(sales / n) : 0, items: paid.reduce((s, o) => s + o.items.reduce((k, l) => k + l.qty, 0), 0),
    net: r2(sales - sum(paid, o => o.vat || 0)), vat: sum(paid, o => o.vat || 0), itemsNet: r2(net), charges: sum(paid, chargesOf),
    discounts: r2(sum(paid, o => o.discount || 0) + happy), tips: sum(paid, o => o.tip || 0), appFees: sum(paid, o => o.fee || 0),
    cost: r2(cost), costed: r2(costed), profit: r2(costed - cost), margin: costed > 0 ? r2((costed - cost) / costed * 100) : null, coverage: net > 0 ? r2(costed / net * 100) : 0,
    refunds: back.length, refunded: sum(back, o => o.total),
    attempts: list.filter(o => o.channel !== 'till').length, unpaid: list.filter(o => o.status === 'pending' || o.status === 'failed').length,
  };
}

/* ---------- the whole report for a period ---------- */
function build(from, to) {
  const all = mine(), cur = all.filter(o => o.day >= from && o.day <= to), n = span(from, to);
  const prev = all.filter(o => o.day >= addDays(from, -n) && o.day < from), paid = cur.filter(o => PAID.has(o.status));
  const days = new Map(); for (let i = 0; i < n; i++) days.set(addDays(from, i), { day: addDays(from, i), sales: 0, orders: 0, website: 0, till: 0, apps: 0 });
  const heat = Array.from({ length: 7 }, () => Array.from({ length: 24 }, () => ({ orders: 0, sales: 0 })));
  const group = () => new Map(), bump = (map, key, make, f) => { if (!map.has(key)) map.set(key, make()); f(map.get(key)); };
  const channels = group(), kinds = group(), pays = group(), people = group(), discounts = group(), apps = group();
  const items = group(), sections = group(), extras = group(), temps = { hot: 0, iced: 0 };
  const firstSeen = new Map(); all.filter(o => PAID.has(o.status)).forEach(o => { const k = phoneKey(o.phone); if (k && (!firstSeen.has(k) || o.day < firstSeen.get(k))) firstSeen.set(k, o.day); });
  const buyers = group(); let withCard = 0, estimated = 0;

  for (const o of paid) {
    const ch = channelOf(o), d = days.get(o.day); if (d) { d.sales += o.total; d.orders++; d[ch] += o.total; }
    const h = heat[weekdayOf(o)][hourOf(o)]; h.orders++; h.sales += o.total;
    bump(channels, ch, () => ({ id: ch, name: CHANNEL[ch], orders: 0, sales: 0 }), x => { x.orders++; x.sales += o.total; });
    bump(kinds, kindOf(o), () => ({ name: kindOf(o), orders: 0, sales: 0 }), x => { x.orders++; x.sales += o.total; });
    for (const p of paymentsOf(o)) bump(pays, (p.method || p.name) + '|' + p.kind, () => ({ name: p.name, kind: p.kind, count: 0, amount: 0 }), x => { x.count++; x.amount += p.amount; });
    const who = o.channel === 'till' ? (o.by && o.by.name) || 'Someone at the till' : 'Website (no cashier)';
    bump(people, who, () => ({ name: who, till: o.channel === 'till', orders: 0, sales: 0, items: 0, discounts: 0, discounted: 0, tips: 0, refunds: 0, refunded: 0 }), x => {
      x.orders++; x.sales += o.total; x.items += o.items.reduce((k, l) => k + l.qty, 0); x.tips += o.tip || 0;
      if (o.discount) { x.discounts += o.discount; x.discounted++; }
    });
    for (const g of o.discounts || []) bump(discounts, (g.kind || '') + '|' + g.name, () => ({ name: g.name, kind: g.kind || 'discount', uses: 0, amount: 0 }), x => { x.uses++; x.amount += g.amount; });
    if (o.source) bump(apps, o.source, () => ({ name: o.source, orders: 0, sales: 0, fee: 0 }), x => { x.orders++; x.sales += o.total; x.fee += o.fee || 0; });
    if (o.cardId) withCard++;
    const k = phoneKey(o.phone); if (k) bump(buyers, k, () => ({ name: o.name, phone: o.phone, orders: 0, sales: 0 }), x => { x.orders++; x.sales += o.total; if (o.name) x.name = o.name; });
    let happy = new Map();
    for (const x of linesOf(o)) {
      const l = x.l, live = store.item(l.id), sec = l.sec || (live && live.section.title) || 'No longer on the menu', grp = l.grp || (live && live.group.title) || 'No longer on the menu';
      bump(items, l.id, () => ({ id: l.id, name: l.name || (live && live.name) || l.id, section: sec, category: grp, qty: 0, free: 0, orders: 0, sales: 0, net: 0, cost: 0, costedQty: 0, costedNet: 0, estimated: 0, hot: 0, iced: 0, onMenu: !!live }), it => {
        it.qty += l.qty; it.free += l.free || 0; it.orders++; it.sales += x.sales; it.net += x.net;
        if (x.cost != null) { it.cost += x.cost; it.costedQty += l.qty; it.costedNet += x.net; if (x.estimated) { it.estimated += l.qty; estimated++; } }
        if (l.temp === 'hot' || l.temp === 'iced') { it[l.temp] += l.qty; temps[l.temp] += l.qty; }
      });
      bump(sections, sec, () => ({ name: sec, qty: 0, sales: 0 }), s => { s.qty += l.qty; s.sales += x.sales; });
      for (const e of l.extras || []) bump(extras, e.id || e.name, () => ({ name: e.name, qty: 0 }), z => { z.qty += l.qty; });
      if (x.happy) happy.set(l.event, (happy.get(l.event) || 0) + x.happy);
    }
    for (const [name, amount] of happy) bump(discounts, 'event|' + name, () => ({ name, kind: 'event', uses: 0, amount: 0 }), x => { x.uses++; x.amount += amount; });
  }
  /* refunds: who gave them back and why */
  const refunded = cur.filter(o => o.status === 'refunded'), reasons = group();
  for (const o of refunded) {
    const who = o.channel === 'till' ? (o.refund && o.refund.by) || 'Someone at the till' : 'Website (no cashier)';
    bump(people, who, () => ({ name: who, till: o.channel === 'till', orders: 0, sales: 0, items: 0, discounts: 0, discounted: 0, tips: 0, refunds: 0, refunded: 0 }), x => { x.refunds++; x.refunded += o.total; });
    const why = (o.refund && o.refund.reason) || (o.channel === 'till' ? 'No reason given' : 'Refunded in Kashier');
    bump(reasons, why.toLowerCase(), () => ({ name: why, count: 0, amount: 0 }), x => { x.count++; x.amount += o.total; });
  }
  /* shifts closed in the period: the cash counts */
  const shifts = (till ? till.shifts() : []).filter(s => s.closedAt && s.counted != null && orders.cairo(new Date(s.closedAt)).day >= from && orders.cairo(new Date(s.closedAt)).day <= to);
  const counts = group();
  for (const s of shifts) {
    const diff = r2(s.counted - (s.expected || 0)), who = s.closedBy || (s.by && s.by.name) || 'Someone';
    bump(counts, who, () => ({ name: who, shifts: 0, exact: 0, over: 0, short: 0, diff: 0 }), x => { x.shifts++; x.diff += diff; if (Math.abs(diff) < 0.005) x.exact++; else if (diff > 0) x.over += diff; else x.short -= diff; });
  }

  const money = x => ({ ...x, ...('sales' in x ? { sales: r2(x.sales) } : {}), ...('amount' in x ? { amount: r2(x.amount) } : {}) });
  const bySales = (a, b) => b.sales - a.sales;
  const fresh = [...buyers.keys()].filter(k => firstSeen.get(k) >= from).length;
  return {
    from, to, days: n, mode: orders.mode(), vat: store.vat(), beforeFrom: addDays(from, -n), beforeTo: addDays(from, -1),
    now: kpis(cur), before: kpis(prev),
    byDay: [...days.values()].map(d => ({ ...d, sales: r2(d.sales), website: r2(d.website), till: r2(d.till), apps: r2(d.apps) })),
    heat: heat.map(row => row.map(c => ({ orders: c.orders, sales: r2(c.sales) }))),
    channels: [...channels.values()].map(money).sort(bySales), kinds: [...kinds.values()].map(money).sort(bySales),
    payments: [...pays.values()].map(money).sort((a, b) => b.amount - a.amount),
    apps: [...apps.values()].map(a => ({ ...money(a), fee: r2(a.fee), net: r2(a.sales - a.fee) })).sort(bySales),
    people: [...people.values()].map(p => ({ ...money(p), discounts: r2(p.discounts), tips: r2(p.tips), refunded: r2(p.refunded), average: p.orders ? r2(p.sales / p.orders) : 0 })).sort((a, b) => b.sales - a.sales || b.refunds - a.refunds),
    discounts: [...discounts.values()].map(money).sort((a, b) => b.amount - a.amount),
    refunds: [...reasons.values()].map(money).sort((a, b) => b.amount - a.amount),
    shifts: { closed: shifts.length, people: [...counts.values()].map(x => ({ ...x, over: r2(x.over), short: r2(x.short), diff: r2(x.diff) })).sort((a, b) => a.diff - b.diff) },
    items: [...items.values()].map(it => ({ ...it, sales: r2(it.sales), net: r2(it.net), cost: r2(it.cost), costedNet: r2(it.costedNet) })).sort((a, b) => b.qty - a.qty || b.sales - a.sales),
    sections: [...sections.values()].map(money).sort(bySales), extras: [...extras.values()].sort((a, b) => b.qty - a.qty).slice(0, 12), temps, estimated,
    customers: { total: buyers.size, fresh, returning: buyers.size - fresh, withCard },
    regulars: [...buyers.values()].map(money).sort(bySales).slice(0, 10),
  };
}

/* ---------- /api/admin/sales ---------- */
function rangeOf(q) {
  const today = orders.cairo().day;
  let from = q.get('from'), to = q.get('to');
  if (!isDay(from) || !isDay(to)) { from = addDays(today, -6); to = today; }
  if (from > to) [from, to] = [to, from];
  if (span(from, to) > 366) throw fail('Pick a period of one year or less.');
  return [from, to];
}
const PAY_KIND = { cash: 'Cash', card: 'Card machine', transfer: 'Transfer', gift: 'Gift card', app: 'Delivery app', online: 'Online', other: 'Other' };
const DISC_KIND = { card: 'Refill Card', promo: 'Promotion', coupon: 'Code', manual: 'At the till', event: 'Happy hour' };
const admin = {
  perm: 'reports',
  get(ctx) {
    const [from, to] = rangeOf(ctx.url.searchParams), d = build(from, to), csv = ctx.url.searchParams.get('csv');
    if (!csv) return d;
    const file = n => `refill-${n}-${from}${from === to ? '' : '-to-' + to}.csv`;
    if (csv === 'items') return ctx.csv(file('items'), [['Item', 'Section', 'Category', 'Sold', 'Free', 'Sales with VAT (EGP)', 'Sales without VAT (EGP)', 'Ingredient cost (EGP)', 'Gross profit (EGP)', 'Margin %', 'Cost known for', 'Hot', 'Iced'],
      ...d.items.map(i => [i.name, i.section, i.category, i.qty, i.free, i.sales, i.net, i.costedQty ? i.cost : '', i.costedQty ? r2(i.costedNet - i.cost) : '', i.costedNet > 0 ? r2((i.costedNet - i.cost) / i.costedNet * 100) : '', i.costedQty === i.qty ? 'all' : i.costedQty ? i.costedQty + ' of ' + i.qty : 'none (no recipe)', i.hot, i.iced])]);
    if (csv === 'days') return ctx.csv(file('days'), [['Day', 'Orders', 'Sales (EGP)', 'Website (EGP)', 'Till (EGP)', 'Delivery apps (EGP)'], ...d.byDay.map(x => [x.day, x.orders, x.sales, x.website, x.till, x.apps])]);
    if (csv === 'payments') return ctx.csv(file('payments'), [['Way of paying', 'Kind', 'Payments', 'Amount (EGP)'], ...d.payments.map(p => [p.name, PAY_KIND[p.kind] || p.kind, p.count, p.amount])]);
    if (csv === 'staff') return ctx.csv(file('team'), [['Person', 'Orders', 'Sales (EGP)', 'Average (EGP)', 'Items', 'Orders with a discount', 'Discounts (EGP)', 'Tips (EGP)', 'Refunds', 'Refunded (EGP)'], ...d.people.map(p => [p.name, p.orders, p.sales, p.average, p.items, p.discounted, p.discounts, p.tips, p.refunds, p.refunded])]);
    if (csv === 'discounts') return ctx.csv(file('discounts'), [['Discount or offer', 'Kind', 'Orders', 'Given (EGP)'], ...d.discounts.map(x => [x.name, DISC_KIND[x.kind] || x.kind, x.uses, x.amount])]);
    if (csv === 'hours') { const WD = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']; const rows = [['Day of the week', ...Array.from({ length: 24 }, (_, h) => String(h).padStart(2, '0') + ':00')]]; d.heat.forEach((r, w) => rows.push([WD[w], ...r.map(c => c.orders)])); return ctx.csv(file('orders-by-hour'), rows); }
    throw fail('There is no such download.');
  },
};

/* net sales (before VAT) and paid orders for a period: Attendance uses it for labour as a share of sales */
const salesBetween = (from, to) => { const k = kpis(mine().filter(o => o.day >= from && o.day <= to)); return { net: k.net, sales: k.sales, orders: k.orders }; };
module.exports = { connect, admin, build, kpis, salesBetween, _test: { linesOf, kindOf, channelOf } };
