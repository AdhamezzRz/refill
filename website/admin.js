/* REFILL · the owner's admin panel (/admin): menu and prices, orders, sales reports, Refill Cards, settings.
   Zero dependencies.

   Sign-in: the ADMIN_KEY environment variable (at least 10 characters). It is separate from STAFF_KEY on purpose:
   the bar tablet can see and move orders, only the owner can change prices. A correct key sets a signed, HttpOnly,
   SameSite=Strict cookie for 14 days; nothing is kept on the server, so a restart does not sign anyone out.
   Every request that changes something must also carry the X-Refill-Admin header (a cross-site form cannot send it). */
'use strict';
const crypto = require('crypto');
const store = require('./store');

let orders = null, wallet = null;
const KEY = String(process.env.ADMIN_KEY || '').trim(), ON = KEY.length >= 10;
const SECRET = crypto.createHash('sha256').update('refill-admin-session|' + KEY).digest();
const COOKIE = 'refill_admin', DAYS = 14;
const HEAD = { 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'no-store', 'Referrer-Policy': 'same-origin', 'X-Frame-Options': 'DENY' };
const json = (res, status, obj, extra = {}) => { res.writeHead(status, { ...HEAD, 'Content-Type': 'application/json; charset=utf-8', ...extra }); res.end(JSON.stringify(obj)); };
const same = (a, b) => { a = Buffer.from(String(a || '')); b = Buffer.from(String(b || '')); return a.length === b.length && a.length > 0 && crypto.timingSafeEqual(a, b); };
const sign = exp => crypto.createHmac('sha256', SECRET).update(String(exp)).digest('hex');
const ipOf = req => String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',')[0].trim();
const https = req => String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim() === 'https';
function authed(req) {
  if (!ON) return false;
  const m = new RegExp('(?:^|;\\s*)' + COOKIE + '=([a-z0-9]+)\\.([a-f0-9]{64})').exec(String(req.headers.cookie || ''));
  return !!m && parseInt(m[1], 36) > Date.now() && same(sign(m[1]), m[2]);
}
const cookie = (req, value, maxAge) => `${COOKIE}=${value}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${https(req) ? '; Secure' : ''}`;
const tries = new Map();
function body(req, limit, cb) {
  let size = 0; const chunks = []; let dead = false;
  req.on('data', c => { size += c.length; if (size > limit) { dead = true; req.destroy(); } else chunks.push(c); });
  req.on('end', () => { if (dead) return; let b; try { b = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch (e) { b = null; } cb(b); });
}

/* ---------- numbers ---------- */
const PAID = new Set(['paid', 'ready', 'collected']);
const isDay = s => /^\d{4}-\d{2}-\d{2}$/.test(String(s || ''));
const addDays = (day, n) => { const d = new Date(day + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const span = (from, to) => Math.round((new Date(to + 'T12:00:00Z') - new Date(from + 'T12:00:00Z')) / 864e5) + 1;
const r2 = n => Math.round(n * 100) / 100;
const phoneKey = p => String(p || '').replace(/\D/g, '').slice(-10);
const mine = () => orders.all().filter(o => o.mode === orders.mode());   // test-mode orders never count as sales on a live site
function totals(list) {
  const paid = list.filter(o => PAID.has(o.status));
  const revenue = paid.reduce((s, o) => s + o.total, 0), items = paid.reduce((s, o) => s + o.items.reduce((n, l) => n + l.qty, 0), 0);
  return { revenue: r2(revenue), orders: paid.length, items, average: paid.length ? r2(revenue / paid.length) : 0,
    refunded: r2(list.filter(o => o.status === 'refunded').reduce((s, o) => s + o.total, 0)), refunds: list.filter(o => o.status === 'refunded').length,
    attempts: list.length, unpaid: list.filter(o => o.status === 'pending' || o.status === 'failed').length };
}
function report(from, to) {
  const all = mine(), cur = all.filter(o => o.day >= from && o.day <= to), n = span(from, to);
  const prev = all.filter(o => o.day >= addDays(from, -n) && o.day < from), paid = cur.filter(o => PAID.has(o.status));
  const days = new Map(); for (let i = 0; i < n; i++) days.set(addDays(from, i), { day: addDays(from, i), revenue: 0, orders: 0 });
  const hours = Array.from({ length: 24 }, (_, h) => ({ hour: h, revenue: 0, orders: 0 })), week = Array.from({ length: 7 }, (_, d) => ({ weekday: d, revenue: 0, orders: 0 }));
  const items = new Map(), secs = new Map(), grps = new Map(), temps = { hot: 0, iced: 0 }, pickup = { asap: 0, later: 0, table: 0 };
  const firstSeen = new Map(); all.filter(o => PAID.has(o.status)).forEach(o => { const k = phoneKey(o.phone); if (k && (!firstSeen.has(k) || o.day < firstSeen.get(k))) firstSeen.set(k, o.day); });
  const people = new Map(); let withCard = 0;
  for (const o of paid) {
    const d = days.get(o.day); if (d) { d.revenue += o.total; d.orders++; }
    const h = Math.floor(orders.cairo(new Date(o.paidAt || o.createdAt)).minutes / 60); hours[h].revenue += o.total; hours[h].orders++;
    const w = week[new Date(o.day + 'T12:00:00Z').getUTCDay()]; w.revenue += o.total; w.orders++;
    pickup[o.pickup === 'table' ? 'table' : o.pickup === 'asap' ? 'asap' : 'later']++;
    if (o.cardId) withCard++;
    const k = phoneKey(o.phone); if (k) { const p = people.get(k) || { name: o.name, phone: o.phone, orders: 0, revenue: 0 }; p.orders++; p.revenue += o.total; people.set(k, p); }
    for (const l of o.items) {
      const live = store.item(l.id), sec = l.sec || (live && live.section.title) || 'No longer on the menu', grp = l.grp || (live && live.group.title) || 'No longer on the menu';
      const it = items.get(l.id) || { id: l.id, name: l.name, category: grp, qty: 0, revenue: 0, hot: 0, iced: 0 };
      it.qty += l.qty; it.revenue += l.unit * l.qty; if (l.temp) { it[l.temp] += l.qty; temps[l.temp] += l.qty; } items.set(l.id, it);
      const s = secs.get(sec) || { name: sec, qty: 0, revenue: 0 }; s.qty += l.qty; s.revenue += l.unit * l.qty; secs.set(sec, s);
      const g = grps.get(grp) || { name: grp, section: sec, qty: 0, revenue: 0 }; g.qty += l.qty; g.revenue += l.unit * l.qty; grps.set(grp, g);
    }
  }
  const round = a => a.map(x => ({ ...x, revenue: r2(x.revenue) })), byRev = (a, b) => b.revenue - a.revenue;
  const fresh = [...people.keys()].filter(k => firstSeen.get(k) >= from).length;
  return { from, to, days: n, mode: orders.mode(), now: totals(cur), before: totals(prev), beforeFrom: addDays(from, -n), beforeTo: addDays(from, -1),
    byDay: round([...days.values()]), byHour: round(hours), byWeekday: round(week),
    items: round([...items.values()].sort((a, b) => b.qty - a.qty || b.revenue - a.revenue)), sections: round([...secs.values()].sort(byRev)), categories: round([...grps.values()].sort(byRev)),
    temps, pickup, customers: { total: people.size, fresh, returning: people.size - fresh, withCard },
    regulars: round([...people.values()].sort(byRev).slice(0, 10)) };
}
const adminOrder = o => ({ id: o.id, no: o.no, day: o.day, status: o.status, createdAt: o.createdAt, paidAt: o.paidAt || null, readyAt: o.readyAt || null, refundedAt: o.refundedAt || null,
  name: o.name, phone: o.phone, note: o.note, table: o.table, pickup: o.pickup, total: o.total, mode: o.mode, card: !!o.cardId,
  items: o.items.map(l => ({ label: orders.label(l), ar: l.ar, qty: l.qty, unit: l.unit })),
  payment: o.kashier ? { transactionId: o.kashier.transactionId || '', card: [o.kashier.cardBrand, o.kashier.maskedCard].filter(Boolean).join(' '), method: o.kashier.method || '' } : null });

function overview() {
  const today = orders.cairo().day, rep = report(today, today), todays = mine().filter(o => o.day === today);
  const two = report(addDays(today, -13), today);
  const sold = store.items().filter(x => x.it.soldOut).map(x => ({ id: x.it.id, name: x.it.name })), st = orders.status(), set = store.settings();
  const noPrice = store.items().filter(x => !x.it.hidden && !(x.it.tags || []).includes('soon') && store.priceText(x.it) === 'no price').map(x => x.it.name);
  return { today, now: rep.now, before: rep.before, top: rep.items.slice(0, 6), byHour: rep.byHour, series: two.byDay,
    live: { paid: todays.filter(o => o.status === 'paid').length, ready: todays.filter(o => o.status === 'ready').length, collected: todays.filter(o => o.status === 'collected').length },
    latest: todays.filter(o => PAID.has(o.status)).sort((a, b) => (b.paidAt || '').localeCompare(a.paidAt || '')).slice(0, 6).map(adminOrder),
    soldOut: sold, noPrice, status: { ...st, wallet: !!(wallet && wallet.enabled()), ...set, ordering: st.configured && st.prices && !set.paused, defaultMenu: store.isDefault() } };
}

/* ---------- CSV ---------- */
const cell = v => { v = v == null ? '' : String(v); if (/^[=+\-@\t\r]/.test(v)) v = "'" + v; return /[",\n\r]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
const csv = rows => '﻿' + rows.map(r => r.map(cell).join(',')).join('\r\n') + '\r\n';
function sendCsv(res, name, rows) { res.writeHead(200, { ...HEAD, 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="${name}"` }); res.end(csv(rows)); }
const cairoTime = iso => iso ? new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Cairo', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(iso)) : '';
function exportCsv(res, type, from, to) {
  if (type === 'menu') {
    const rows = [['Section', 'Category', 'Item', 'Arabic', 'Flavour', 'Hot (EGP)', 'Iced (EGP)', 'Price (EGP)', 'Status', 'Description']];
    for (const { it, section, group } of store.items()) (it.options || [null]).forEach((o, i) => {
      const drink = !!it.serve, p = t => store.unitPrice(it, t, i);
      rows.push([section.title, group.title, it.name, it.ar, o ? o[0] : '', drink && it.serve.includes('hot') ? p('hot') : '', drink && it.serve.includes('iced') ? p('iced') : '', drink ? '' : p(null),
        it.hidden ? 'Hidden' : it.soldOut ? 'Sold out' : (it.tags || []).includes('soon') ? 'Coming soon' : 'On the menu', it.desc]);
    });
    return sendCsv(res, 'refill-menu.csv', rows);
  }
  const list = mine().filter(o => o.day >= from && o.day <= to && (PAID.has(o.status) || o.status === 'refunded')).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  if (type === 'items') {
    const rows = [['Date', 'Time', 'Order', 'Item', 'Section', 'Category', 'Hot / iced', 'Flavour', 'Quantity', 'Unit price (EGP)', 'Line total (EGP)', 'Order status']];
    for (const o of list) for (const l of o.items) rows.push([o.day, cairoTime(o.paidAt || o.createdAt), o.no ? '#' + o.no : o.id, l.name, l.sec || '', l.grp || '', l.temp || '', l.option || '', l.qty, l.unit, r2(l.unit * l.qty), o.status]);
    return sendCsv(res, `refill-items-sold-${from}-to-${to}.csv`, rows);
  }
  const rows = [['Date', 'Time', 'Order', 'Reference', 'Status', 'Customer', 'Phone', 'Pick-up', 'Table', 'Items', 'Total (EGP)', 'Refill Card', 'Transaction', 'Note']];
  for (const o of list) rows.push([o.day, cairoTime(o.paidAt || o.createdAt), o.no ? '#' + o.no : '', o.id, o.status, o.name, o.phone, o.pickup === 'asap' ? 'As soon as ready' : o.pickup === 'table' ? 'Table' : `In ${o.pickup} min`, o.table,
    o.items.map(l => `${l.qty} × ${orders.label(l)}`).join('; '), o.total, o.cardId ? 'Yes' : '', (o.kashier && o.kashier.transactionId) || '', o.note]);
  sendCsv(res, `refill-orders-${from}-to-${to}.csv`, rows);
}

/* ---------- router ---------- */
function range(url) {
  const today = orders.cairo().day; let from = url.searchParams.get('from'), to = url.searchParams.get('to');
  if (!isDay(from)) from = today; if (!isDay(to)) to = today; if (to < from) [from, to] = [to, from];
  if (span(from, to) > 366) from = addDays(to, -365);
  return [from, to];
}
function handle(req, res, p, url) {
  if (!p.startsWith('/api/admin/')) return false;
  const act = p.slice('/api/admin/'.length), post = req.method === 'POST';
  const guard = fn => { try { fn(); } catch (e) { if (!e.user) console.error('[admin] ' + act + ': ' + e.stack); json(res, e.user ? 400 : 500, { error: e.user ? e.message : 'That did not work. Please try again.' }); } };
  if (req.method !== 'GET' && !post) return json(res, 405, { error: 'Method not allowed' }), true;
  if (post) {   // same-site only: the custom header cannot be sent by a plain cross-site form, and the Origin must be ours
    const origin = String(req.headers.origin || '');
    if (req.headers['x-refill-admin'] !== '1' || (origin && origin.replace(/^https?:\/\//, '') !== String(req.headers.host || ''))) return json(res, 403, { error: 'Forbidden' }), true;
  }

  if (act === 'session') return json(res, 200, { configured: ON, signedIn: authed(req) }), true;
  if (act === 'login' && post) {
    const ip = ipOf(req), now = Date.now(), list = (tries.get(ip) || []).filter(t => now - t < 15 * 60 * 1000);
    if (tries.size > 5000) tries.clear();
    if (list.length >= 8) return json(res, 429, { error: 'Too many tries. Wait 15 minutes and try again.' }), true;
    body(req, 2048, b => {
      if (!ON) return json(res, 503, { error: 'The admin panel is not set up yet: add ADMIN_KEY to the site settings on Hostinger.' });
      const ok = same(crypto.createHash('sha256').update(String((b && b.key) || '')).digest('hex'), crypto.createHash('sha256').update(KEY).digest('hex'));
      if (!ok) { list.push(now); tries.set(ip, list); console.warn('[admin] wrong key from ' + ip); return json(res, 401, { error: 'That key is not right.' }); }
      const exp = (now + DAYS * 864e5).toString(36);
      store.log('sign-in', ['Signed in to the admin panel']);
      json(res, 200, { ok: true }, { 'Set-Cookie': cookie(req, exp + '.' + sign(exp), DAYS * 86400) });
    });
    return true;
  }
  if (act === 'logout' && post) return json(res, 200, { ok: true }, { 'Set-Cookie': cookie(req, 'x', 0) }), true;
  if (!authed(req)) return json(res, 401, { error: 'Please sign in again.' }), true;

  if (act === 'overview') return guard(() => json(res, 200, overview())), true;
  if (act === 'report') return guard(() => { const [from, to] = range(url); json(res, 200, report(from, to)); }), true;
  if (act === 'export') return guard(() => { const [from, to] = range(url); exportCsv(res, url.searchParams.get('type'), from, to); }), true;
  if (act === 'orders' && !post) return guard(() => {
    const [from, to] = range(url), st = url.searchParams.get('status') || 'all', q = String(url.searchParams.get('q') || '').toLowerCase().trim();
    let list = mine().filter(o => o.day >= from && o.day <= to);
    const counts = { all: 0, paid: 0, ready: 0, collected: 0, refunded: 0, unpaid: 0 };
    list.forEach(o => { const k = o.status === 'pending' || o.status === 'failed' ? 'unpaid' : o.status; counts[k]++; if (k !== 'unpaid') counts.all++; });
    list = list.filter(o => st === 'unpaid' ? (o.status === 'pending' || o.status === 'failed') : st === 'all' ? (o.status !== 'pending' && o.status !== 'failed') : o.status === st);
    if (q) list = list.filter(o => [o.name, o.phone, o.id, o.no ? '#' + o.no : '', ...o.items.map(l => l.name)].join(' ').toLowerCase().includes(q));
    list.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    json(res, 200, { from, to, counts, total: list.length, orders: list.slice(0, 400).map(adminOrder) });
  }), true;
  if (act === 'orders' && post) { body(req, 2048, b => guard(() => {
    const o = b && orders.adminSet(b.id, String(b.status || ''));
    if (!o) throw store.fail('That order cannot be changed that way.');
    if (b.status === 'refunded') store.log('order', [`Order ${o.no ? '#' + o.no : o.id} (${o.total} EGP) marked refunded`]);
    json(res, 200, adminOrder(o));
  })); return true; }

  if (act === 'menu' && !post) return json(res, 200, { rev: store.rev(), savedAt: store.savedAt(), isDefault: store.isDefault(), menu: store.menu(), versions: store.versions() }), true;
  if (act === 'menu' && post) { body(req, 600 * 1024, b => guard(() => {
    if (!b) throw store.fail('The menu did not arrive in one piece. Please try again.');
    const out = b.restore != null ? store.restoreMenu(b.restore) : store.saveMenu(b.menu, b.rev);
    json(res, 200, { ...out, savedAt: store.savedAt(), menu: store.menu(), versions: store.versions() });
  })); return true; }
  if (act === 'image' && post) { body(req, 9 * 1024 * 1024, b => guard(() => { if (!b) throw store.fail('That photo is too large.'); json(res, 200, { img: store.saveImage(b.large, b.small) }); })); return true; }

  if (act === 'cards' && !post) return guard(() => {
    const list = wallet.adminCards().sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt))), month = new Date(Date.now() - 30 * 864e5).toISOString();
    json(res, 200, { of: wallet.STAMPS, wallet: wallet.enabled(), cards: list.slice(0, 1000), stats: { cards: list.length, active: list.filter(c => c.updatedAt > month).length,
      stamps: list.reduce((s, c) => s + c.total, 0), redeemed: list.reduce((s, c) => s + c.redeemed, 0), waiting: list.reduce((s, c) => s + c.free, 0) } });
  }), true;
  if (act === 'cards' && post) { body(req, 1024, b => guard(() => {
    const c = b && wallet.adminCard(b.id, String(b.action || ''));
    if (c === false) throw store.fail(b.action === 'redeem' ? 'Not enough stamps for a free drink yet.' : 'This card has no stamps to take off.');
    if (!c) throw store.fail('Card not found.');
    store.log('card', [`Refill Card ${c.code}: ${b.action === 'stamp' ? 'stamp added' : b.action === 'unstamp' ? 'stamp removed' : 'free drink redeemed'}`]);
    json(res, 200, { ok: true });
  })); return true; }

  if (act === 'settings' && !post) return json(res, 200, { settings: store.settings(), status: { ...orders.status(), wallet: wallet.enabled(), writable: store.writable(), dataDir: store.DATA, customDataDir: !!process.env.DATA_DIR,
    startedAt: new Date(Date.now() - process.uptime() * 1000).toISOString(), orders: orders.all().length, cards: wallet.adminCards().length }, log: store.audit().slice(0, 120) }), true;
  if (act === 'settings' && post) { body(req, 4096, b => guard(() => json(res, 200, { settings: store.saveSettings(b || {}) }))); return true; }
  if (act === 'backup') return guard(() => {
    res.writeHead(200, { ...HEAD, 'Content-Type': 'application/json; charset=utf-8', 'Content-Disposition': `attachment; filename="refill-backup-${orders.cairo().day}.json"` });
    res.end(JSON.stringify({ refillBackup: 1, exportedAt: new Date().toISOString(), menu: store.menu(), settings: store.settings(), orders: orders.all().map(({ token, passToken, ...o }) => o), cards: wallet.adminCards(), log: store.audit() }, null, 1));
  }), true;
  return json(res, 404, { error: 'Not found' }), true;
}
const connect = (o, w) => { orders = o; wallet = w; };
module.exports = { handle, connect, enabled: () => ON, _test: { report, totals } };
