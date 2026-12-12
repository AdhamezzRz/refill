/* REFILL · the admin panel (/admin): menu and prices, orders, sales reports, Refill Cards, settings, people.
   Zero dependencies.

   Sign-in: an email address and a password (accounts.js). The first visit creates the owner account; that one step
   asks for the bar screen key so a stranger cannot claim the panel. A sign-in sets a signed, HttpOnly,
   SameSite=Strict cookie. Every request that changes something must also carry the X-Refill-Admin header
   (a cross-site form cannot send it), and each route checks what the person's role allows. */
'use strict';
const store = require('./store');
const accounts = require('./accounts');

let orders = null, wallet = null;
/* More parts of the panel live in their own files (offers.js, …). Each gives { perm, get(ctx), post(ctx, body), limit }:
   what it returns is sent as JSON; ctx has the signed-in person, the URL and a few helpers. */
const ext = {}, afterMenu = [];
const extend = (name, part) => { ext[name] = part; };
const HEAD = { 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'no-store', 'Referrer-Policy': 'same-origin', 'X-Frame-Options': 'DENY' };
const json = (res, status, obj, extra = {}) => { res.writeHead(status, { ...HEAD, 'Content-Type': 'application/json; charset=utf-8', ...extra }); res.end(JSON.stringify(obj)); };
const ipOf = req => String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',')[0].trim();
const tries = new Map();
/* wrong passwords and codes: at most `max` per key every 15 minutes */
function limited(key, max) { const now = Date.now(), list = (tries.get(key) || []).filter(t => now - t < 15 * 60 * 1000); tries.set(key, list); return list.length >= max; }
function strike(...keys) { if (tries.size > 8000) tries.clear(); for (const k of keys) { const l = tries.get(k) || []; l.push(Date.now()); tries.set(k, l); } }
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
  const items = new Map(), secs = new Map(), grps = new Map(), extras = new Map(), temps = { hot: 0, iced: 0 }, pickup = { asap: 0, later: 0, table: 0 };
  const firstSeen = new Map(); all.filter(o => PAID.has(o.status)).forEach(o => { const k = phoneKey(o.phone); if (k && (!firstSeen.has(k) || o.day < firstSeen.get(k))) firstSeen.set(k, o.day); });
  const people = new Map(); let withCard = 0;
  for (const o of paid) {
    const d = days.get(o.day); if (d) { d.revenue += o.total; d.orders++; }
    const h = Math.floor(orders.cairo(new Date(o.paidAt || o.createdAt)).minutes / 60); hours[h].revenue += o.total; hours[h].orders++;
    const w = week[new Date(o.day + 'T12:00:00Z').getUTCDay()]; w.revenue += o.total; w.orders++;
    if (o.channel !== 'till') pickup[o.pickup === 'table' ? 'table' : o.pickup === 'asap' ? 'asap' : 'later']++;
    if (o.cardId) withCard++;
    const k = phoneKey(o.phone); if (k) { const p = people.get(k) || { name: o.name, phone: o.phone, orders: 0, revenue: 0 }; p.orders++; p.revenue += o.total; people.set(k, p); }
    for (const l of o.items) {
      const live = store.item(l.id), sec = l.sec || (live && live.section.title) || 'No longer on the menu', grp = l.grp || (live && live.group.title) || 'No longer on the menu';
      const it = items.get(l.id) || { id: l.id, name: l.name, category: grp, qty: 0, revenue: 0, hot: 0, iced: 0 };
      it.qty += l.qty; it.revenue += l.unit * l.qty; if (l.temp) { it[l.temp] += l.qty; temps[l.temp] += l.qty; } items.set(l.id, it);
      const s = secs.get(sec) || { name: sec, qty: 0, revenue: 0 }; s.qty += l.qty; s.revenue += l.unit * l.qty; secs.set(sec, s);
      const g = grps.get(grp) || { name: grp, section: sec, qty: 0, revenue: 0 }; g.qty += l.qty; g.revenue += l.unit * l.qty; grps.set(grp, g);
      for (const x of l.extras || []) { const e = extras.get(x.id) || { name: x.name, qty: 0, revenue: 0 }; e.qty += l.qty; e.revenue += x.price * l.qty; extras.set(x.id, e); }   // already counted in the item's sales above
    }
  }
  const round = a => a.map(x => ({ ...x, revenue: r2(x.revenue) })), byRev = (a, b) => b.revenue - a.revenue;
  const fresh = [...people.keys()].filter(k => firstSeen.get(k) >= from).length;
  return { from, to, days: n, mode: orders.mode(), now: totals(cur), before: totals(prev), beforeFrom: addDays(from, -n), beforeTo: addDays(from, -1),
    byDay: round([...days.values()]), byHour: round(hours), byWeekday: round(week),
    items: round([...items.values()].sort((a, b) => b.qty - a.qty || b.revenue - a.revenue)), sections: round([...secs.values()].sort(byRev)), categories: round([...grps.values()].sort(byRev)),
    extras: round([...extras.values()].sort((a, b) => b.qty - a.qty || b.revenue - a.revenue)),
    temps, pickup, customers: { total: people.size, fresh, returning: people.size - fresh, withCard },
    regulars: round([...people.values()].sort(byRev).slice(0, 10)) };
}
const adminOrder = o => ({ id: o.id, no: o.no, day: o.day, status: o.status, createdAt: o.createdAt, paidAt: o.paidAt || null, readyAt: o.readyAt || null, refundedAt: o.refundedAt || null,
  name: o.name, phone: o.phone, note: o.note, table: o.table, pickup: o.pickup, total: o.total, vat: o.vat || 0, vatRate: o.vatRate || 0, mode: o.mode, card: !!o.cardId,
  channel: o.channel || 'online', gross: o.gross != null ? o.gross : r2(o.total - (o.charges || []).reduce((s, c) => s + c.amount, 0)), discount: o.discount || 0, discounts: o.discounts || [], coupon: o.coupon || '',
  ...(o.channel === 'till' ? { type: o.type || 'takeaway', by: (o.by && o.by.name) || '', source: o.source || '', address: o.address || '', zone: o.zone || '', charges: o.charges || [], tip: o.tip || 0, change: o.change || 0, bar: !!o.bar,
    payments: (o.payments || []).map(p => ({ name: p.name, amount: p.amount, tendered: p.tendered || 0 })), refund: o.refund ? { at: o.refund.at, by: o.refund.by, reason: o.refund.reason, wasted: !!o.refund.wasted } : null }
    : o.type === 'delivery' ? { type: 'delivery', address: o.address || '', zone: o.zone || '', charges: o.charges || [] } : {}),
  items: o.items.map(l => ({ label: orders.label(l), ar: l.ar, qty: l.qty, unit: l.unit, was: l.was != null ? r2(l.was + (l.unit - (l.base != null ? l.base : l.unit))) : null, event: l.event || '', free: l.free || 0 })),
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
    for (const x of store.extras()) {
      const names = store.items().filter(({ it, group }) => store.extraFits(x, it, group)).map(({ it }) => it.name);
      rows.push(['Extras', '', x.name, x.ar, '', '', '', x.price, x.off ? 'Switched off' : 'Offered', names.length ? 'Offered with: ' + names.join(', ') : 'Not offered with anything']);
    }
    return sendCsv(res, 'refill-menu.csv', rows);
  }
  const list = mine().filter(o => o.day >= from && o.day <= to && (PAID.has(o.status) || o.status === 'refunded')).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  if (type === 'items') {
    const rows = [['Date', 'Time', 'Order', 'Item', 'Section', 'Category', 'Hot / iced', 'Flavour', 'Extras', 'Quantity', 'Unit price with extras (EGP)', 'Line total (EGP)', 'Order status']];
    for (const o of list) for (const l of o.items) rows.push([o.day, cairoTime(o.paidAt || o.createdAt), o.no ? '#' + o.no : o.id, l.name, l.sec || '', l.grp || '', l.temp || '', l.option || '', (l.extras || []).map(x => `${x.name} (+${x.price})`).join('; '), l.qty, l.unit, r2(l.unit * l.qty), o.status]);
    return sendCsv(res, `refill-items-sold-${from}-to-${to}.csv`, rows);
  }
  const rows = [['Date', 'Time', 'Order', 'Reference', 'Status', 'Customer', 'Phone', 'Pick-up', 'Table', 'Items', 'Before discounts (EGP)', 'Discounts (EGP)', 'Offers', 'Code', 'Total (EGP)', 'Refill Card', 'Transaction', 'Note', 'Delivery area', 'Address', 'Delivery fee (EGP)']];
  for (const o of list) rows.push([o.day, cairoTime(o.paidAt || o.createdAt), o.no ? '#' + o.no : '', o.id, o.status, o.name, o.phone, o.type === 'delivery' ? 'Delivery' : o.pickup === 'asap' ? 'As soon as ready' : o.pickup === 'table' ? 'Table' : `In ${o.pickup} min`, o.table,
    o.items.map(l => `${l.qty} × ${orders.label(l)}`).join('; '), o.gross != null ? o.gross : o.total, o.discount || 0, (o.discounts || []).map(d => d.name).join('; '), o.coupon || '', o.total, o.cardId ? 'Yes' : '', (o.kashier && o.kashier.transactionId) || '', o.note, o.zone || '', o.address || '', (o.charges || []).filter(c => c.kind === 'delivery').reduce((s, c) => s + c.amount, 0) || '']);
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
  if (req.method !== 'GET' && !post) return json(res, 405, { error: 'Method not allowed' }), true;
  if (post) {   // same-site only: the custom header cannot be sent by a plain cross-site form, and the Origin must be ours
    const origin = String(req.headers.origin || '');
    if (req.headers['x-refill-admin'] !== '1' || (origin && origin.replace(/^https?:\/\//, '') !== String(req.headers.host || ''))) return json(res, 403, { error: 'Forbidden' }), true;
  }

  const sess = accounts.fromRequest(req), me = sess && sess.user;
  const guard = fn => { try { store.as(me ? me.name : ''); fn(); } catch (e) { oops(e); } };
  const oops = e => { if (!e.user) console.error('[admin] ' + act + ': ' + e.stack); if (!res.headersSent) json(res, e.user ? (e.status || 400) : 500, { error: e.user ? e.message : 'That did not work. Please try again.' }); };
  const run = promise => { promise.catch(oops); return true; };   // for the steps that hash a password
  const str = (v, n) => String(v == null ? '' : v).slice(0, n);
  const ip = ipOf(req);
  const slow = () => json(res, 429, { error: 'Too many tries. Wait 15 minutes and try again.' });
  const signIn = (u, keep, extra) => json(res, 200, { ok: true, user: accounts.session(u), ...extra }, { 'Set-Cookie': accounts.cookieFor(req, u, keep) });

  if (act === 'session') return json(res, 200, { setup: accounts.count() === 0, canSetup: accounts.canSetup(), signedIn: !!me, user: me ? accounts.session(me) : null, store: { kept: store.KEPT, since: store.SINCE } }), true;

  /* the first account */
  if (act === 'setup' && post) {
    if (limited('ip:' + ip, 10)) return slow(), true;
    body(req, 4096, b => run((async () => {
      b = b || {};
      try { const out = await accounts.setup({ name: str(b.name, 80), email: str(b.email, 200), password: str(b.password, 300), code: str(b.code, 200) });
        store.as(out.user.name); store.log('people', [`${out.user.name} created the owner account (${out.user.email})`]);
        signIn(out.user, true, { recovery: out.recovery });
      } catch (e) { if (e.user && /setup code/.test(e.message)) { strike('ip:' + ip); console.warn('[admin] wrong setup code from ' + ip); } throw e; }
    })()));
    return true;
  }
  if (act === 'login' && post) {
    body(req, 4096, b => run((async () => {
      b = b || {}; const email = str(b.email, 200).trim().toLowerCase();
      if (!accounts.count()) return json(res, 409, { error: 'No account exists yet. Reload the page to create the owner account.' });
      if (limited('ip:' + ip, 12) || limited('em:' + email, 8)) return slow();
      const u = await accounts.verify(email, str(b.password, 300));
      if (!u) { strike('ip:' + ip, 'em:' + email); console.warn('[admin] failed sign-in from ' + ip); return json(res, 401, { error: 'That email and password do not match.' }); }
      if (u.off) return json(res, 403, { error: 'This account is switched off. Ask an owner to switch it back on.' });
      store.as(u.name); store.log('sign-in', [`${u.name} signed in`]);
      signIn(u, b.keep !== false);
    })()));
    return true;
  }
  /* forgotten password: email + recovery code + a new password */
  if (act === 'recover' && post) {
    body(req, 4096, b => run((async () => {
      b = b || {}; const email = str(b.email, 200).trim().toLowerCase();
      if (limited('ip:' + ip, 12) || limited('rc:' + email, 6)) return slow();
      const out = await accounts.recover(email, str(b.code, 200), str(b.password, 300));
      if (!out) { strike('ip:' + ip, 'rc:' + email); console.warn('[admin] failed recovery from ' + ip); return json(res, 401, { error: 'That email and recovery code do not match.' }); }
      store.as(out.user.name); store.log('people', [`${out.user.name} reset their password with the recovery code`]);
      signIn(out.user, true, { recovery: out.recovery });
    })()));
    return true;
  }
  /* an invitation or a reset link: the person holding the link chooses a password */
  if (act === 'link' && post) {
    body(req, 4096, b => run((async () => {
      b = b || {}; const token = str(b.token, 80);
      if (limited('ip:' + ip, 12) || limited('lk:' + ip, 20)) return slow();
      const gone = () => { strike('lk:' + ip); return json(res, 404, { error: 'This link is no longer valid. It was used already, it was cancelled or it is too old. Ask for a new one.' }); };
      if (b.action === 'open') { const i = accounts.peek(token); return i ? json(res, 200, { link: { kind: i.kind, name: i.name, email: i.email, role: i.role, by: i.by, expiresAt: i.expiresAt } }) : gone(); }
      if (b.action !== 'accept') return json(res, 400, { error: 'That did not work. Please try again.' });
      const out = await accounts.accept(token, { name: str(b.name, 80), password: str(b.password, 300) });
      if (!out) return gone();
      store.as(out.user.name);
      store.log('people', [out.kind === 'reset' ? `${out.user.name} set a new password with a reset link` : `${out.user.name} (${out.user.email}) accepted the invitation from ${out.by} and joined as ${out.user.role}`]);
      signIn(out.user, true);
    })()));
    return true;
  }
  if (act === 'logout' && post) return json(res, 200, { ok: true }, { 'Set-Cookie': accounts.clearCookie(req) }), true;
  if (!me) return json(res, 401, { error: 'Please sign in again.' }), true;

  /* your own account */
  if (act === 'account' && !post) return json(res, 200, { user: accounts.view(me, me), hasRecovery: accounts.hasRecovery(me), roles: accounts.ROLES, perms: accounts.PERMS }), true;
  if (act === 'account' && post) {
    body(req, 4096, b => run((async () => {
      b = b || {}; const action = str(b.action, 20);
      /* anything that could lock the real owner out asks for the current password again */
      const confirm = async () => {
        if (limited('pw:' + me.id, 8)) throw Object.assign(store.fail('Too many tries. Wait 15 minutes and try again.'), { status: 429 });
        if (!await accounts.opens(me, str(b.current, 300))) { strike('pw:' + me.id); throw store.fail('Your current password is not right.'); }
      };
      store.as(me.name);
      if (action === 'profile') {
        if (b.email != null && str(b.email, 200).trim().toLowerCase() !== me.email) await confirm();
        const lines = accounts.update(me, { name: b.name, email: b.email });
        if (lines.length) store.log('people', lines);
        return signIn(me, sess.keep);
      }
      if (action === 'password') {
        if (!me.mustChange) await confirm();
        await accounts.setPassword(me, str(b.password, 300));
        store.log('people', [`${me.name} changed their password`]);
        return signIn(me, sess.keep);   // every other device is signed out; this one gets a fresh session
      }
      if (action === 'recovery') {
        if (me.role !== 'owner') throw store.fail('Only an owner has a recovery code.');
        await confirm(); const code = await accounts.newRecovery(me);
        store.log('people', [`${me.name} made a new recovery code`]);
        return json(res, 200, { recovery: code });
      }
      if (action === 'signout-all') { accounts.signOutEverywhere(me); store.log('people', [`${me.name} signed out of every device`]); return signIn(me, sess.keep); }
      throw store.fail('That did not work. Please try again.');
    })()));
    return true;
  }
  if (me.mustChange) return json(res, 403, { error: 'Choose your own password first.', mustChange: true }), true;

  /* what this person may open */
  const NEED = { overview: 'today', report: 'reports', export: 'reports', orders: 'orders', menu: 'menu', image: 'menu', cards: 'cards', settings: 'settings', backup: 'backup', team: 'team' };
  const X = ext[act];
  if (!NEED[act] && !X) return json(res, 404, { error: 'Not found' }), true;
  if (!(X && X.perm === '*') && !accounts.can(me, X ? X.perm : NEED[act])) return json(res, 403, { error: 'Your account cannot open this part of the panel.' }), true;

  /* people (owners only) */
  const team = extra => ({ users: accounts.list(me), invites: accounts.invites(), roles: accounts.ROLES, perms: accounts.PERMS, presets: accounts.PRESETS, ownerOnly: accounts.OWNER_ONLY,
    inviteDays: accounts.INVITE_DAYS, resetHours: accounts.RESET_HOURS, ...extra });
  if (act === 'team' && !post) return json(res, 200, team()), true;
  if (act === 'team' && post) {
    body(req, 4096, b => run((async () => {
      b = b || {}; const action = str(b.action, 20); store.as(me.name);
      const perms = Array.isArray(b.perms) ? b.perms.slice(0, 20).map(x => str(x, 20)) : [];
      /* invitations: the link is shown to the owner once, only its hash is kept */
      if (action === 'invite') {
        const out = accounts.invite({ name: str(b.name, 80), email: str(b.email, 200), role: str(b.role, 20), perms }, me);
        store.log('people', [`Invited ${out.invite.name || out.invite.email} (${out.invite.email}) as ${out.invite.role}`]);
        return json(res, 200, team({ token: out.token, invite: out.invite.id }));
      }
      if (action === 'invite-renew' || action === 'invite-cancel') {
        const i = accounts.inviteById(b.id); if (!i) throw store.fail('That invitation no longer exists.');
        if (action === 'invite-cancel') { accounts.revoke(i); store.log('people', [i.kind === 'reset' ? `Cancelled the reset link for ${i.name}` : `Cancelled the invitation for ${i.email}`]); return json(res, 200, team()); }
        const token = accounts.renew(i); store.log('people', [i.kind === 'reset' ? `Made a new reset link for ${i.name}` : `Made a new invitation link for ${i.email}`]);
        return json(res, 200, team({ token, invite: i.id }));
      }
      const u = accounts.byId(b.id); if (!u) throw store.fail('That account no longer exists.');
      const notMe = what => { if (u.id === me.id) throw store.fail(what); };
      if (action === 'update') { const lines = accounts.update(u, { name: b.name, email: b.email, role: b.role == null ? null : str(b.role, 20), perms }); if (lines.length) store.log('people', lines); }
      else if (action === 'reset-link') {
        notMe('Change your own password under “Your account”.');
        const out = accounts.resetLink(u, me); store.log('people', [`Made a password reset link for ${u.name}`]);
        return json(res, 200, team({ token: out.token, invite: out.invite.id }));
      }
      else if (action === 'signout') { notMe('Use “Sign out other devices” under “Your account”.'); accounts.signOutEverywhere(u); store.log('people', [`Signed ${u.name} out of every device`]); }
      else if (action === 'off' || action === 'on') { notMe('You cannot switch off your own account.'); accounts.setOff(u, action === 'off'); store.log('people', [`${u.name} (${u.email}) was switched ${action}`]); }
      else if (action === 'remove') { notMe('You cannot remove your own account.'); accounts.remove(u); store.log('people', [`Removed ${u.name} (${u.email})`]); }
      else throw store.fail('That did not work. Please try again.');
      if (u.id === me.id && accounts.byId(me.id)) return signIn(me, sess.keep, team());
      json(res, 200, team());
    })()));
    return true;
  }

  if (X) {
    const ctx = { me, url, req, res, can: what => accounts.can(me, what), csv: (name, rows) => sendCsv(res, name, rows), log: (type, lines) => store.log(type, lines) };
    const done = out => { if (out !== undefined && !res.headersSent) json(res, 200, out); };
    if (!post) return guard(() => done(X.get(ctx))), true;
    body(req, X.limit || 64 * 1024, b => guard(() => done(X.post(ctx, b || {})))); return true;
  }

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
    if (b && b.status === 'refunded' && !accounts.can(me, 'refund')) throw store.fail('Your account cannot mark an order refunded. Ask an owner.');
    const cur = b && orders.get(b.id);
    if (cur && cur.channel === 'till' && (b.status === 'refunded' || cur.status === 'refunded')) throw store.fail('A till order is refunded at the till (Orders → Refund), so the cash drawer and the stock stay right.');
    const o = b && orders.adminSet(b.id, String(b.status || ''));
    if (!o) throw store.fail('That order cannot be changed that way.');
    if (b.status === 'refunded') store.log('order', [`Order ${o.no ? '#' + o.no : o.id} (${o.total} EGP) marked refunded`]);
    json(res, 200, adminOrder(o));
  })); return true; }

  if (act === 'menu' && !post) return json(res, 200, { rev: store.rev(), savedAt: store.savedAt(), isDefault: store.isDefault(), menu: store.menu(), versions: store.versions() }), true;
  if (act === 'menu' && post) { body(req, 600 * 1024, b => guard(() => {
    if (!b) throw store.fail('The menu did not arrive in one piece. Please try again.');
    const out = b.restore != null ? store.restoreMenu(b.restore) : store.saveMenu(b.menu, b.rev);
    afterMenu.forEach(fn => fn());
    json(res, 200, { ...out, savedAt: store.savedAt(), menu: store.menu(), versions: store.versions() });
  })); return true; }
  if (act === 'image' && post) { body(req, 9 * 1024 * 1024, b => guard(() => { if (!b) throw store.fail('That photo is too large.'); json(res, 200, { img: store.saveImage(b.large, b.small) }); })); return true; }

  if (act === 'cards' && !post) return guard(() => {
    const one = url.searchParams.get('id');
    if (one) { const c = wallet.adminCardDetail(one); if (!c) throw store.fail('Card not found.'); return json(res, 200, { card: c, of: store.card().of }); }
    const list = wallet.adminCards().sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt))), month = new Date(Date.now() - 30 * 864e5).toISOString();
    json(res, 200, { of: store.card().of, rules: store.settings().card, words: store.card(), canRules: accounts.can(me, 'settings'), wallet: wallet.enabled(), cards: list.slice(0, 1000), stats: { cards: list.length, active: list.filter(c => c.updatedAt > month).length,
      stamps: list.reduce((s, c) => s + c.total, 0), redeemed: list.reduce((s, c) => s + c.redeemed, 0), waiting: list.reduce((s, c) => s + c.free, 0) } });
  }), true;
  if (act === 'cards' && post) { body(req, 2048, b => guard(() => {
    b = b || {};
    if (b.preview) return json(res, 200, { words: store.cardPreview(b.preview) });   // the sentences for rules that are not saved yet
    if (b.rules) {   // the owner changes how the card works
      if (!accounts.can(me, 'settings')) throw Object.assign(store.fail('Changing how the card works needs the Settings permission.'), { status: 403 });
      const was = store.settings().card.stamps, s = store.saveSettings({ card: b.rules });
      wallet.rulesChanged(was);
      return json(res, 200, { ok: true, rules: s.card, words: store.card() });
    }
    const action = String(b.action || ''), out = wallet.adminCard(b.id, action, b);
    if (out === false) throw store.fail(action === 'redeem' ? 'Not enough stamps for a free drink yet.' : 'This card has no stamps to take off.');
    if (!out) throw store.fail('Card not found.');
    if (action === 'set') { if (out.lines.length) store.log('card', [`Refill Card ${out.card.code}: ${out.lines.join(', ')}`]); }
    else if (action === 'remove') store.log('card', [`Refill Card ${out.code} (${out.name}) removed; it had ${out.stamps} ${out.stamps === 1 ? 'stamp' : 'stamps'}`]);
    else store.log('card', [`Refill Card ${out.code}: ${action === 'stamp' ? 'stamp added' : action === 'unstamp' ? 'stamp removed' : 'free drink redeemed'}`]);
    json(res, 200, { ok: true });
  })); return true; }

  if (act === 'settings' && !post) return json(res, 200, { settings: store.settings(), status: { ...orders.status(), wallet: wallet.enabled(), writable: store.writable(), dataDir: store.DATA, customDataDir: !!process.env.DATA_DIR, kept: store.KEPT, since: store.SINCE,
    startedAt: new Date(Date.now() - process.uptime() * 1000).toISOString(), orders: orders.all().length, cards: wallet.adminCards().length }, log: store.audit().slice(0, 120) }), true;
  if (act === 'settings' && post) { body(req, 4096, b => guard(() => json(res, 200, { settings: store.saveSettings(b || {}) }))); return true; }
  if (act === 'backup') return guard(() => {
    res.writeHead(200, { ...HEAD, 'Content-Type': 'application/json; charset=utf-8', 'Content-Disposition': `attachment; filename="refill-backup-${orders.cairo().day}.json"` });
    res.end(JSON.stringify({ refillBackup: 1, exportedAt: new Date().toISOString(), menu: store.menu(), settings: store.settings(), offers: store.read('offers.json', { rules: [] }).rules, customers: store.read('customers.json', { people: {} }).people, stock: store.read('stock.json', {}), till: store.read('till.json', {}), gifts: store.read('gifts.json', { cards: [] }).cards, api: ext.api && ext.api.backup ? ext.api.backup() : undefined, attendance: ext.attendance && ext.attendance.backup ? ext.attendance.backup() : undefined, salaries: ext.salaries && ext.salaries.backup ? ext.salaries.backup() : undefined, foodics: ext.foodics && ext.foodics.backup ? ext.foodics.backup() : undefined, cameras: ext.cameras && ext.cameras.backup ? ext.cameras.backup() : undefined, orders: orders.all().map(({ token, passToken, ...o }) => o), cards: wallet.adminCards(), log: store.audit() }, null, 1));
  }), true;
  return json(res, 404, { error: 'Not found' }), true;
}
const connect = (o, w) => { orders = o; wallet = w; };
module.exports = { handle, connect, extend, onMenu: fn => afterMenu.push(fn), published: () => afterMenu.forEach(fn => fn()), enabled: () => true, _test: { report, totals } };
