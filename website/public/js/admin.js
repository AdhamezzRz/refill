/* REFILL · admin panel: the shell, Today, Orders, Reports, Refill Card and Settings. The menu editor is admin-menu.js.
   Talks to /api/admin/* (see admin.js on the server). People sign in with an email and password (admin-account.js); the session is an HttpOnly cookie, so nothing secret lives in this page. */
(function () {
  'use strict';
  const $ = (s, r) => (r || document).querySelector(s), $$ = (s, r) => [...(r || document).querySelectorAll(s)];
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const view = $('.js-view');
  const RA = window.RA = { $, $$, esc, views: {}, today: null, dirty: () => false,
    ROLE: { owner: 'Owner', manager: 'Manager', staff: 'Staff', accountant: 'Accountant', custom: 'Custom' } };

  /* ---------- talking to the server ---------- */
  async function api(path, data) {
    let r;
    try {
      r = await fetch('/api/admin/' + path, data === undefined ? { cache: 'no-store' } :
        { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Refill-Admin': '1' }, body: JSON.stringify(data) });
    } catch (e) { throw new Error('No connection. Check the internet and try again.'); }
    let j = null; try { j = await r.json(); } catch (e) { /* not JSON */ }
    if (r.status === 401 && !['login', 'setup', 'recover'].includes(path)) { RA.gate('login', 'Please sign in again.'); throw new Error('Please sign in again.'); }
    if (r.status === 403 && j && j.mustChange) { RA.gate('change'); throw new Error(j.error); }
    if (!r.ok) throw new Error((j && j.error) || 'That did not work. Please try again.');
    return j;
  }
  RA.api = api;

  /* ---------- small helpers ---------- */
  const egp = n => { n = Number(n) || 0; return n.toLocaleString('en-US', { maximumFractionDigits: n % 1 ? 2 : 0 }); };
  const D = day => new Date(day + 'T12:00:00Z');
  const fmtDay = (day, o) => new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', ...o }).format(D(day));
  const dayShort = day => fmtDay(day, { weekday: 'short', day: 'numeric', month: 'short' });
  const addDays = (day, n) => { const d = D(day); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
  const cairoTime = iso => iso ? new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Cairo', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(iso)) : '';
  const cairoStamp = iso => iso ? new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Cairo', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(iso)) : '';
  const hm = m => String(Math.floor(m / 60) % 24).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
  const plural = (n, one, many) => n + ' ' + (n === 1 ? one : (many || one + 's'));
  function delta(now, before, label) {
    if (!before && !now) return `<span>No sales ${label} either</span>`;
    if (!before) return `<span><b class="delta up">New</b> · nothing ${label}</span>`;
    const p = Math.round((now - before) / before * 100);
    return `<span><b class="delta ${p > 0 ? 'up' : p < 0 ? 'down' : ''}">${p > 0 ? '▲' : p < 0 ? '▼' : ''} ${Math.abs(p)}%</b> vs ${label}</span>`;
  }
  Object.assign(RA, { egp, dayShort, addDays, cairoStamp, plural });

  let toastT;
  function toast(msg, bad) { const t = $('.js-toast'); t.textContent = msg; t.classList.toggle('is-bad', !!bad); t.classList.add('is-on'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('is-on'), bad ? 5200 : 3200); }
  const oops = e => toast(e.message, true);
  function modal(html) { const m = $('.js-modal'); $('.js-modal-box').onclick = null; $('.js-modal-box').innerHTML = html; m.hidden = false; const f = $('.js-modal-box input, .js-modal-box button'); if (f) f.focus(); return $('.js-modal-box'); }
  const closeModal = () => { $('.js-modal').hidden = true; };
  function drawer(html) { const d = $('.js-drawer'); $('.js-drawer-panel').onclick = null; $('.js-drawer-panel').innerHTML = html; d.hidden = false; return $('.js-drawer-panel'); }
  const closeDrawer = () => { $('.js-drawer').hidden = true; RA.onDrawerClose && RA.onDrawerClose(); RA.onDrawerClose = null; };
  function ask(title, text, ok, bad) {
    return new Promise(res => {
      const b = modal(`<h2>${esc(title)}</h2><p>${text}</p><div class="modal__f"><button class="btn btn--ghost" data-x="0" type="button">Cancel</button><button class="btn ${bad ? 'btn--bad' : ''}" data-x="1" type="button">${esc(ok)}</button></div>`);
      b.onclick = e => { const x = e.target.closest('[data-x]'); if (x) { b.onclick = null; closeModal(); res(x.dataset.x === '1'); } };
    });
  }
  Object.assign(RA, { toast, oops, modal, closeModal, drawer, closeDrawer, ask });
  $('.js-modal-close').onclick = closeModal; $('.js-drawer-close').onclick = closeDrawer;
  document.addEventListener('keydown', e => { if (e.key === 'Escape') { if (!$('.js-modal').hidden) closeModal(); else if (!$('.js-drawer').hidden) closeDrawer(); } });

  /* hover notes on charts */
  const tip = $('.js-tip');
  document.addEventListener('pointermove', e => {
    const t = e.target.closest && e.target.closest('[data-tip]');
    if (!t) { tip.hidden = true; return; }
    const [a, b] = t.dataset.tip.split('|'); tip.innerHTML = `<b>${esc(a)}</b>${esc(b || '')}`; tip.hidden = false;
    tip.style.left = Math.max(70, Math.min(innerWidth - 70, e.clientX)) + 'px'; tip.style.top = (e.clientY - 14) + 'px';
  });
  document.addEventListener('pointerleave', () => { tip.hidden = true; });

  /* bars: rows = [{ v, label, tip, soft }] */
  function bars(rows, h) {
    const max = Math.max(1, ...rows.map(r => r.v)), every = Math.ceil(rows.length / (innerWidth < 700 ? 7 : 16));
    return `<div class="bars" style="--n:${rows.length};height:${h || 170}px">` + rows.map((r, i) =>
      `<div class="bars__c" data-tip="${esc(r.tip)}"><i class="${r.soft ? 'soft' : ''}" style="height:${r.v > 0 ? Math.max(2, r.v / max * 100) : 0}%"></i><span>${i % every === 0 ? esc(r.label) : ''}</span></div>`).join('') + '</div>';
  }
  const meter = (v, max) => `<div class="meter"><i style="width:${max ? Math.max(1.5, v / max * 100) : 0}%"></i></div>`;
  const STATUS = { paid: ['To make', 'warn'], ready: ['Ready', 'good'], collected: ['Collected', 'mute'], refunded: ['Refunded', 'bad'], pending: ['Not paid', 'mute'], failed: ['Payment failed', 'bad'] };
  const pill = st => `<span class="pill pill--${(STATUS[st] || ['', 'mute'])[1]}">${(STATUS[st] || [st])[0]}</span>`;
  const loading = () => { view.innerHTML = '<div class="skel"></div><div class="skel" style="margin-top:16px;height:260px"></div>'; };

  /* ---------- sign out (the sign-in screens are in admin-account.js) ---------- */
  document.addEventListener('click', async e => {
    if (!e.target.closest('.js-logout')) return;
    if (RA.dirty() && !await ask('Sign out?', 'You have menu changes that are not published. They will be lost.', 'Sign out', true)) return;
    try { await api('logout', {}); } catch (x) { /* signed out anyway */ } location.reload();
  });
  RA.can = what => !!RA.me && RA.me.can.includes(what);

  /* ---------- router ---------- */
  let timer = null, current = '';
  const NAMES = ['today', 'orders', 'menu', 'offers', 'customers', 'stock', 'shifts', 'reports', 'cards', 'settings', 'team'], TITLE = { account: 'Your account' };
  async function route() {
    if (!RA.me) return;
    const open = NAMES.filter(n => RA.can(n)).concat('account'), want = location.hash.slice(1).split('/')[0];
    const name = open.includes(want) ? want : open[0];
    clearInterval(timer); timer = null; current = name;
    if (!$('.js-drawer').hidden) closeDrawer(); closeModal();
    $$('.js-nav a').forEach(a => a.classList.toggle('is-on', a.dataset.view === name));
    $$('.js-me').forEach(a => a.classList.toggle('is-on', name === 'account'));
    document.title = 'REFILL · ' + (TITLE[name] || $(`.js-nav a[data-view="${name}"] span`).textContent);
    window.scrollTo(0, 0);
    try { await RA.views[name](location.hash.slice(1).split('/')[1] || ''); } catch (e) { if (!$('.js-gate').hidden) return; view.innerHTML = `<div class="card empty"><b>This page did not load</b>${esc(e.message)}<p style="margin-top:14px"><button class="btn btn--ghost js-retry" type="button">Try again</button></p></div>`; $('.js-retry').onclick = route; }
  }
  const JOIN = /^#join=([A-Za-z0-9_-]{40,50})$/;   // an invitation or reset link opened in a tab that already shows the panel
  window.addEventListener('hashchange', () => { if (JOIN.test(location.hash)) location.reload(); else route(); });
  const every = (ms, fn) => { clearInterval(timer); timer = setInterval(() => { if (!document.hidden && $('.js-drawer').hidden && $('.js-modal').hidden) fn(); }, ms); };
  RA.is = name => current === name;

  /* ---------- Today ---------- */
  RA.views.today = async function () {
    if (!view.querySelector('.js-today')) loading();
    const paint = async () => {
      const d = await api('overview'); if (current !== 'today') return; RA.today = d.today;
      const s = d.status, hour = Number(cairoTime(new Date().toISOString()).slice(0, 2));
      const todo = [];
      if (!s.configured) todo.push(['Online payments are not connected', 'Add the Kashier keys in the Hostinger settings to take orders on the website.', '']);
      else if (s.mode !== 'live') todo.push(['Payments are in test mode', 'Orders placed now are practice orders: no money is taken.', '']);
      if (!s.launched) todo.push(['The website still says “Opening soon”', 'Switch the site to open so it shows your hours and takes orders.', '<a class="btn btn--sm btn--ghost" href="#settings">Open settings</a>']);
      if (s.paused) todo.push(['Online ordering is paused', s.pausedNote || 'Customers can browse the menu but cannot order.', '<a class="btn btn--sm btn--ghost" href="#settings">Resume</a>']);
      if (d.soldOut.length) todo.push([plural(d.soldOut.length, 'item') + ' marked sold out', d.soldOut.map(x => x.name).join(', '), '<a class="btn btn--sm btn--ghost" href="#menu">Open menu</a>']);
      if (d.noPrice.length) todo.push([plural(d.noPrice.length, 'item') + ' with no price', d.noPrice.slice(0, 8).join(', ') + (d.noPrice.length > 8 ? '…' : '') + '. They show on the menu but cannot be ordered online.', '<a class="btn btn--sm btn--ghost" href="#menu/prices">Set prices</a>']);
      if (s.defaultMenu) todo.push(['Prices are still the starting ones', 'Nothing has been published from this panel yet. Check every price before you rely on it.', '<a class="btn btn--sm btn--ghost" href="#menu/prices">Open price list</a>']);
      const k = (label, val, unit, sub) => `<div class="card kpi"><p>${label}</p><b class="num">${val}${unit ? `<small>${unit}</small>` : ''}</b>${sub}</div>`;
      view.innerHTML = `<div class="js-today">
        <header class="head"><div><p class="eyebrow">${esc(fmtDay(d.today, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }))}</p><h1>${hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening'}</h1></div>
          <div class="head__r"><span class="pill pill--${s.launched ? 'good' : 'warn'}">${s.launched ? 'Site open' : 'Opening soon'}</span><span class="pill pill--${s.ordering ? 'good' : 'bad'}">${s.ordering ? 'Online ordering on' : s.paused ? 'Ordering paused' : 'Ordering off'}</span>${s.configured ? `<span class="pill pill--${s.mode === 'live' ? 'mute' : 'warn'}">${s.mode === 'live' ? 'Live payments' : 'Test payments'}</span>` : ''}</div></header>
        <div class="grid g4">
          ${k('Sales today', egp(d.now.revenue), 'EGP', delta(d.now.revenue, d.before.revenue, 'yesterday'))}
          ${k('Orders', d.now.orders, '', delta(d.now.orders, d.before.orders, 'yesterday'))}
          ${k('Average order', egp(d.now.average), 'EGP', delta(d.now.average, d.before.average, 'yesterday'))}
          ${k('Items sold', d.now.items, '', delta(d.now.items, d.before.items, 'yesterday'))}
        </div>
        <div class="grid g12">
          <section class="card"><div class="card__h"><h2>At the bar now</h2><a href="/bar" target="_blank" rel="noopener">Bar screen ↗</a></div><div class="card__b"><div class="bar3">
            <div class="${d.live.paid ? 'hot' : ''}"><b class="num">${d.live.paid}</b><span>To make</span></div><div><b class="num">${d.live.ready}</b><span>Ready</span></div><div><b class="num">${d.live.collected}</b><span>Collected</span></div></div>
            <p class="hint" style="margin-top:12px">Updates every 30 seconds. Website and till orders together.</p></div></section>
          <section class="card"><div class="card__h"><h2>Sales, last 14 days</h2><a href="#reports">Full report</a></div><div class="card__b">
            ${bars(d.series.map(x => ({ v: x.revenue, label: fmtDay(x.day, { day: 'numeric', month: 'short' }), tip: `${dayShort(x.day)}|${egp(x.revenue)} EGP · ${plural(x.orders, 'order')}`, soft: x.day !== d.today })), 150)}</div></section>
        </div>
        <div class="grid g3">
          <section class="card"><div class="card__h"><h2>Best sellers today</h2></div><div class="card__b">${d.top.length ? `<ol class="rank">${d.top.map((t, i) => `<li><i>${i + 1}</i><span>${esc(t.name)}<small>${esc(t.category)}</small></span><b>${t.qty}<small>${egp(t.revenue)} EGP</small></b></li>`).join('')}</ol>` : '<p class="empty">Nothing sold online yet today.</p>'}</div></section>
          <section class="card"><div class="card__h"><h2>Latest orders</h2><a href="#orders">All orders</a></div><div class="card__b">${d.latest.length ? `<ol class="rank">${d.latest.map(o => `<li><i>#${esc(o.no || '')}</i><span>${esc(o.name)}<small>${esc(cairoTime(o.paidAt))} · ${esc(o.items.map(l => l.qty + ' × ' + l.label).join(', '))}</small></span><b>${egp(o.total)}<small>${STATUS[o.status][0]}</small></b></li>`).join('')}</ol>` : '<p class="empty">No orders yet today.</p>'}</div></section>
          <section class="card"><div class="card__h"><h2>Needs attention</h2></div><div class="card__b">${todo.length ? `<ul class="todo">${todo.map(t => `<li><div><b>${esc(t[0])}</b><small>${esc(t[1])}</small></div>${t[2]}</li>`).join('')}</ul>` : '<p class="empty"><b>All good</b>Nothing needs you right now.</p>'}</div></section>
        </div></div>`;
      const badge = $('.js-nav a[data-view="orders"]'); let i = $('i', badge); if (d.live.paid) { if (!i) { i = document.createElement('i'); badge.appendChild(i); } i.textContent = d.live.paid; } else if (i) i.remove();
    };
    await paint(); every(30000, () => paint().catch(() => {}));
  };

  /* ---------- date ranges (Orders and Reports) ---------- */
  const PRESETS = [['today', 'Today'], ['yesterday', 'Yesterday'], ['7', 'Last 7 days'], ['30', 'Last 30 days'], ['month', 'This month'], ['lastmonth', 'Last month'], ['custom', 'Custom']];
  function rangeOf(st) {
    const t = RA.today || new Date().toISOString().slice(0, 10);
    if (st.preset === 'today') return [t, t];
    if (st.preset === 'yesterday') return [addDays(t, -1), addDays(t, -1)];
    if (st.preset === '7') return [addDays(t, -6), t];
    if (st.preset === '30') return [addDays(t, -29), t];
    if (st.preset === 'month') return [t.slice(0, 8) + '01', t];
    if (st.preset === 'lastmonth') { const end = addDays(t.slice(0, 8) + '01', -1); return [end.slice(0, 8) + '01', end]; }
    return [st.from || t, st.to || t];
  }
  const rangeUi = st => `<select class="select js-preset" style="width:auto" aria-label="Period">${PRESETS.map(p => `<option value="${p[0]}"${st.preset === p[0] ? ' selected' : ''}>${p[1]}</option>`).join('')}</select>` +
    (st.preset === 'custom' ? `<input class="input js-from" type="date" style="width:auto" value="${esc(rangeOf(st)[0])}" aria-label="From"><input class="input js-to" type="date" style="width:auto" value="${esc(rangeOf(st)[1])}" aria-label="To">` : '');
  function bindRange(st, again) {
    $('.js-preset').onchange = e => { const r = rangeOf(st); st.preset = e.target.value; if (st.preset === 'custom') { st.from = r[0]; st.to = r[1]; } again(); };
    const f = $('.js-from'), t = $('.js-to'); if (f) f.onchange = () => { st.from = f.value; again(); }; if (t) t.onchange = () => { st.to = t.value; again(); };
  }
  const rangeText = (from, to) => from === to ? dayShort(from) : dayShort(from) + ' to ' + dayShort(to);

  /* ---------- Orders ---------- */
  const O = { preset: 'today', status: 'all', q: '' };
  RA.views.orders = async function () {
    loading(); if (!RA.today) RA.today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
    let list = [];
    const paint = async keep => {
      const [from, to] = rangeOf(O), d = await api(`orders?from=${from}&to=${to}&status=${O.status}&q=${encodeURIComponent(O.q)}`); if (current !== 'orders') return;
      list = d.orders;
      const chips = [['all', 'All'], ['paid', 'To make'], ['ready', 'Ready'], ['collected', 'Collected'], ['refunded', 'Refunded'], ['unpaid', 'Not paid']];
      const body = list.length ? `<div class="scroll"><table class="tbl"><thead><tr><th>Order</th><th>Customer</th><th class="hide-s">Items</th><th class="r">Total</th><th>Status</th></tr></thead><tbody>${list.map(o =>
        `<tr class="go" data-id="${esc(o.id)}" tabindex="0"><td><b class="num">${o.no ? '#' + esc(o.no) : '—'}</b><small>${esc(from === to ? cairoTime(o.paidAt || o.createdAt) : cairoStamp(o.paidAt || o.createdAt))}</small></td>
          <td><b>${esc(o.name || (o.channel === 'till' ? 'Walk-in' : ''))}</b><small class="num">${o.channel === 'till' ? 'Till · ' + esc(kindOf(o)) + (o.phone ? ' · ' : '') : o.type === 'delivery' ? 'Delivery · ' : ''}${esc(o.phone)}</small></td><td class="hide-s">${esc(o.items.map(l => l.qty + ' × ' + l.label).join(', '))}</td>
          <td class="r"><b class="num">${egp(o.total)}</b><small>EGP</small></td><td>${pill(o.status)}</td></tr>`).join('')}</tbody></table></div>${d.total > list.length ? `<p class="hint" style="padding:12px 20px">Showing the newest ${list.length} of ${d.total}. Narrow the dates or search to see the rest.</p>` : ''}`
        : `<p class="empty"><b>No orders here</b>${O.q ? 'Nothing matches that search.' : 'Nothing for ' + esc(rangeText(from, to)) + ' with this filter.'}</p>`;
      if (keep && $('.js-olist')) { $('.js-olist').innerHTML = body; $$('.js-ochips button').forEach(b => { $('b', b).textContent = d.counts[b.dataset.s]; }); return; }
      view.innerHTML = `<header class="head"><div><h1>Orders</h1><p>Every order, from the website and from the till. Tap one for the details.</p></div><div class="head__r">${rangeUi(O)}${RA.can('reports') ? `<a class="btn btn--ghost btn--sm" href="/api/admin/export?type=orders&from=${from}&to=${to}">Download CSV</a>` : ''}</div></header>
        <div class="mtools"><div class="seg js-ochips">${chips.map(c => `<button type="button" data-s="${c[0]}" class="${O.status === c[0] ? 'is-on' : ''}">${c[1]}<b>${d.counts[c[0]]}</b></button>`).join('')}</div><span class="gap"></span>
          <label class="search"><svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/></svg><input class="input js-oq" type="search" placeholder="Name, phone, order number, item" value="${esc(O.q)}" aria-label="Search orders"></label></div>
        <section class="card js-olist">${body}</section>`;
      bindRange(O, () => paint());
      $('.js-ochips').onclick = e => { const b = e.target.closest('button'); if (b) { O.status = b.dataset.s; paint(); } };
      let t; $('.js-oq').oninput = e => { clearTimeout(t); t = setTimeout(() => { O.q = e.target.value.trim(); paint(true).catch(oops); }, 280); };
      $('.js-olist').onclick = e => { const tr = e.target.closest('tr.go'); if (tr) openOrder(list.find(o => o.id === tr.dataset.id), () => paint(true)); };
      $('.js-olist').onkeydown = e => { if (e.key === 'Enter' && e.target.matches('tr.go')) e.target.click(); };
    };
    await paint(); every(30000, () => paint(true).catch(() => {}));
  };
  const kindOf = o => o.source ? 'Delivery · ' + o.source : o.type === 'dinein' ? (o.table ? 'Table ' + o.table : 'Dine in') : o.type === 'delivery' ? 'Delivery' : 'Takeaway';
  function openOrder(o, after) {
    if (!o) return;
    const till = o.channel === 'till', away = !till && o.type === 'delivery';
    const wa = '20' + String(o.phone).replace(/\D/g, '').replace(/^20/, '').replace(/^0/, '');
    const acts = (till && !['paid', 'ready'].includes(o.status) ? null : { paid: [['ready', away ? 'Out for delivery' : 'Mark ready']], ready: [['collected', away ? 'Mark delivered' : 'Mark collected'], ['paid', 'Back to “to make”', 1]], collected: [['ready', 'Back to ready', 1]], refunded: [['collected', 'Undo the refund', 1]] }[o.status]) || [];
    const p = drawer(`<div class="drawer__h"><div><h2>${o.no ? 'Order #' + esc(o.no) : 'Unpaid order'}</h2><p>${esc(cairoStamp(o.createdAt))} · ${esc(o.id)}</p></div><button class="icon js-x" type="button" aria-label="Close"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg></button></div>
      <div class="drawer__b"><div>${pill(o.status)}${o.mode !== 'live' ? ' <span class="pill pill--warn">Test order</span>' : ''}${o.card ? ' <span class="pill pill--plain">Refill Card</span>' : ''}${till ? ' <span class="pill pill--plain">Till</span>' : ''}</div>
        <dl class="dl"><dt>Customer</dt><dd><b>${esc(o.name || 'Walk-in')}</b></dd>${o.phone ? `<dt>Phone</dt><dd><a href="tel:${esc(o.phone)}">${esc(o.phone)}</a> · <a href="https://wa.me/${esc(wa)}" target="_blank" rel="noopener">WhatsApp</a></dd>` : ''}
          ${till ? `<dt>Kind</dt><dd>${esc(kindOf(o))}</dd>${o.address ? `<dt>Deliver to</dt><dd>${esc(o.address)}${o.zone ? ' · ' + esc(o.zone) : ''}</dd>` : ''}${o.by ? `<dt>Cashier</dt><dd>${esc(o.by)}</dd>` : ''}${o.payments.length ? `<dt>Paid with</dt><dd>${o.payments.map(x => esc(x.name) + ' ' + egp(x.amount)).join(' + ')}${o.change ? ` <span class="hint">· ${egp(o.change)} change</span>` : ''}</dd>` : ''}${o.tip ? `<dt>Tip</dt><dd>${egp(o.tip)} EGP, on top of the bill</dd>` : ''}`
          : away ? `<dt>Delivery</dt><dd>${esc(o.address)}${o.zone ? ' · ' + esc(o.zone) : ''}</dd>`
          : `<dt>Pick-up</dt><dd>${o.pickup === 'table' ? 'Table ' + esc(o.table) : o.pickup === 'asap' ? 'As soon as it is ready' : 'About ' + esc(o.pickup) + ' minutes after ordering'}</dd>`}
          ${o.paidAt ? `<dt>Paid</dt><dd>${esc(cairoStamp(o.paidAt))}</dd>` : ''}${o.readyAt ? `<dt>Ready</dt><dd>${esc(cairoStamp(o.readyAt))}</dd>` : ''}${o.refundedAt ? `<dt>Refund noted</dt><dd>${esc(cairoStamp(o.refundedAt))}</dd>` : ''}
          ${o.payment && o.payment.card ? `<dt>Paid with</dt><dd>${esc(o.payment.card)}</dd>` : ''}${o.payment && o.payment.transactionId ? `<dt>Kashier transaction</dt><dd>${esc(o.payment.transactionId)}</dd>` : ''}</dl>
        ${o.note ? `<div class="note"><b>${till ? 'Note on the order' : 'Note from the customer'}:</b> ${esc(o.note)}</div>` : ''}${till && o.refund ? `<div class="note note--bad"><b>Refunded at the till${o.refund.by ? ' by ' + esc(o.refund.by) : ''}:</b> ${esc(o.refund.reason || '')}${o.refund.wasted ? ' · already made, counted as waste' : ''}</div>` : ''}<hr>
        <ul class="lines">${o.items.map(l => `<li><span>${l.qty} × ${esc(l.label)}${l.event ? `<small>${esc(l.event)}: ${egp(l.unit)} in place of ${egp(l.was)}</small>` : ''}<small class="ar" lang="ar">${esc(l.ar || '')}</small></span><b class="num">${egp(l.unit * l.qty)}</b></li>`).join('')}${o.vat || o.discount ? `<li><span>VAT ${o.vatRate}%</span><b class="num">${egp(o.discount || till || away ? o.gross - o.items.reduce((s, l) => s + l.unit * l.qty, 0) : o.vat)}</b></li>` : ''}${o.discounts.map(x => `<li class="off"><span>${esc(x.name)}${x.kind === 'coupon' && o.coupon ? ` <small>Code ${esc(o.coupon)}</small>` : ''}</span><b class="num">− ${egp(x.amount)}</b></li>`).join('')}${(o.charges || []).map(x => `<li><span>${esc(x.name)}</span><b class="num">${egp(x.amount)}</b></li>`).join('')}<li><b>Total${o.vat ? ' with VAT' : ''}</b><b class="num">${egp(o.total)} EGP</b></li></ul>
        ${till ? (o.status === 'refunded' ? '' : '<hr><p class="hint">A till order is refunded at the till, on its Orders screen, so the money goes back the way it came and the shift stays right.</p>') : ['paid', 'ready', 'collected'].includes(o.status) && RA.can('refund') ? '<hr><div><button class="btn btn--bad btn--sm" data-to="refunded" type="button">Mark as refunded</button><p class="hint" style="margin-top:8px">This takes the order out of your sales figures. It does not send money back: do the refund itself in the Kashier dashboard.</p></div>' : ''}</div>
      ${acts.length ? `<div class="drawer__f">${acts.map(a => `<button class="btn ${a[2] ? 'btn--ghost' : ''}" data-to="${a[0]}" type="button">${a[1]}</button>`).join('')}</div>` : ''}`);
    p.onclick = async e => {
      if (e.target.closest('.js-x')) return closeDrawer();
      const b = e.target.closest('[data-to]'); if (!b) return;
      if (b.dataset.to === 'refunded' && !await ask('Mark this order as refunded?', `Order ${o.no ? '#' + esc(o.no) : ''} for ${egp(o.total)} EGP will no longer count as a sale. Remember to refund the customer in Kashier.`, 'Mark refunded', true)) return;
      try { const n = await api('orders', { id: o.id, status: b.dataset.to }); toast('Order updated.'); after && after().catch(() => {}); openOrder(n, after); } catch (x) { oops(x); }
    };
  }

  /* ---------- Reports ---------- */
  const R = { preset: '7', all: false };
  RA.views.reports = async function () {
    loading(); if (!RA.today) RA.today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
    const paint = async () => {
      const [from, to] = rangeOf(R), d = await api(`report?from=${from}&to=${to}`); if (current !== 'reports') return;
      const n = d.now, b = d.before, vs = d.days === 1 ? 'the day before' : 'the ' + d.days + ' days before';
      const k = (label, val, unit, a, c) => `<div class="card kpi"><p>${label}</p><b class="num">${val}${unit ? `<small>${unit}</small>` : ''}</b>${delta(a, c, vs)}</div>`;
      const WD = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'], open = d.byHour.findIndex(h => h.orders), last = 23 - [...d.byHour].reverse().findIndex(h => h.orders);
      const hours = open < 0 ? d.byHour.slice(7, 24) : d.byHour.slice(Math.min(open, 7), Math.max(last, 22) + 1);
      const items = R.all ? d.items : d.items.slice(0, 12), topQty = d.items.length ? d.items[0].qty : 0, catMax = d.categories.length ? d.categories[0].revenue : 0;
      const drinks = d.temps.hot + d.temps.iced, pk = d.pickup.asap + d.pickup.later + d.pickup.table, pct = (v, t) => t ? Math.round(v / t * 100) : 0;
      const split = parts => { const t = parts.reduce((s, p) => s + p[1], 0); return t ? `<div class="split">${parts.map(p => `<i style="width:${p[1] / t * 100}%;background:${p[2]}" data-tip="${esc(p[0])}|${p[1]} · ${pct(p[1], t)}%"></i>`).join('')}</div><div class="legend">${parts.map(p => `<span><i style="background:${p[2]}"></i>${esc(p[0])} <b>${p[1]}</b> (${pct(p[1], t)}%)</span>`).join('')}</div>` : '<p class="hint">No data for this period.</p>'; };
      view.innerHTML = `<header class="head"><div><h1>Sales reports</h1><p>${esc(rangeText(d.from, d.to))} · website and till orders together${d.mode !== 'live' ? ' · <b>test mode</b>' : ''}</p></div>
          <div class="head__r">${rangeUi(R)}</div></header>
        <div class="grid g4">${k('Sales', egp(n.revenue), 'EGP', n.revenue, b.revenue)}${k('Orders', n.orders, '', n.orders, b.orders)}${k('Average order', egp(n.average), 'EGP', n.average, b.average)}${k('Items sold', n.items, '', n.items, b.items)}</div>
        ${d.days > 1 ? `<section class="card"><div class="card__h"><h2>Sales by day</h2><span class="hint">Best day: ${(() => { const m = [...d.byDay].sort((x, y) => y.revenue - x.revenue)[0]; return m && m.revenue ? esc(dayShort(m.day)) + ', ' + egp(m.revenue) + ' EGP' : 'none yet'; })()}</span></div><div class="card__b">
          ${bars(d.byDay.map(x => ({ v: x.revenue, label: fmtDay(x.day, { day: 'numeric', month: 'short' }), tip: `${dayShort(x.day)}|${egp(x.revenue)} EGP · ${plural(x.orders, 'order')}` })), 200)}</div></section>` : ''}
        <div class="grid g2">
          <section class="card"><div class="card__h"><h2>Busiest hours</h2><span class="hint">Orders by the hour they were paid</span></div><div class="card__b">${bars(hours.map(h => ({ v: h.orders, label: String(h.hour).padStart(2, '0'), tip: `${String(h.hour).padStart(2, '0')}:00 to ${String(h.hour + 1).padStart(2, '0')}:00|${plural(h.orders, 'order')} · ${egp(h.revenue)} EGP` })), 150)}</div></section>
          <section class="card"><div class="card__h"><h2>Days of the week</h2><span class="hint">Sales in this period</span></div><div class="card__b">${bars([1, 2, 3, 4, 5, 6, 0].map(i => d.byWeekday[i]).map(w => ({ v: w.revenue, label: WD[w.weekday], tip: `${WD[w.weekday]}|${egp(w.revenue)} EGP · ${plural(w.orders, 'order')}` })), 150)}</div></section>
        </div>
        <section class="card"><div class="card__h"><h2>Best sellers</h2><a href="/api/admin/export?type=items&from=${d.from}&to=${d.to}">Download every item sold (CSV)</a></div>
          ${d.items.length ? `<div class="scroll"><table class="tbl"><thead><tr><th>#</th><th>Item</th><th class="hide-s">Category</th><th class="r">Sold</th><th class="r">Sales</th><th class="r hide-s">Share</th></tr></thead><tbody>${items.map((t, i) =>
            `<tr><td class="num">${i + 1}</td><td><b>${esc(t.name)}</b>${t.hot + t.iced ? `<small>${t.hot ? t.hot + ' hot' : ''}${t.hot && t.iced ? ' · ' : ''}${t.iced ? t.iced + ' iced' : ''}</small>` : ''}${meter(t.qty, topQty)}</td><td class="hide-s">${esc(t.category)}</td><td class="r num"><b>${t.qty}</b></td><td class="r num">${egp(t.revenue)} EGP</td><td class="r num hide-s">${pct(t.revenue, n.revenue)}%</td></tr>`).join('')}</tbody></table></div>
            ${d.items.length > 12 ? `<p style="padding:12px 20px"><button class="link js-all" type="button">${R.all ? 'Show the top 12 only' : 'Show all ' + d.items.length + ' items'}</button></p>` : ''}` : '<p class="empty"><b>No sales in this period</b>Pick other dates, or check back after the first online orders.</p>'}</section>
        <div class="grid g2">
          <section class="card"><div class="card__h"><h2>Sales by category</h2></div><div class="card__b">${d.categories.length ? `<ol class="rank">${d.categories.map((c, i) => `<li><i>${i + 1}</i><span>${esc(c.name)}<small>${esc(c.section)} · ${plural(c.qty, 'item')}</small>${meter(c.revenue, catMax)}</span><b>${egp(c.revenue)}<small>${pct(c.revenue, n.revenue)}%</small></b></li>`).join('')}</ol>` : '<p class="hint">No data for this period.</p>'}</div></section>
          <div class="grid" style="align-content:start">
            ${(d.extras || []).length ? `<section class="card"><div class="card__h"><h2>Extras</h2><span class="hint">Included in the sales above</span></div><div class="card__b"><ol class="rank">${d.extras.map((x, i) => `<li><i>${i + 1}</i><span>${esc(x.name)}<small>added ${plural(x.qty, 'time')}</small>${meter(x.qty, d.extras[0].qty)}</span><b>${egp(x.revenue)}<small>EGP</small></b></li>`).join('')}</ol></div></section>` : ''}
            <section class="card"><div class="card__h"><h2>By section</h2></div><div class="card__b">${split(d.sections.map((s, i) => [s.name, Math.round(s.revenue), ['#352317', '#653D26', '#A39077', '#C7AD91', '#5C6050'][i % 5]]))}</div></section>
            <section class="card"><div class="card__h"><h2>Hot or iced</h2><span class="hint">${drinks} drinks</span></div><div class="card__b">${split([['Hot', d.temps.hot, '#653D26'], ['Iced', d.temps.iced, '#C7AD91']])}</div></section>
            <section class="card"><div class="card__h"><h2>When people collect</h2><span class="hint">${plural(pk, 'order')}</span></div><div class="card__b">${split([['As soon as ready', d.pickup.asap, '#352317'], ['Scheduled for later', d.pickup.later, '#A39077'], ['At the table', d.pickup.table, '#5C6050']])}</div></section>
          </div>
        </div>
        <div class="grid g2">
          <section class="card"><div class="card__h"><h2>Customers</h2></div><div class="card__b"><dl class="dl"><dt>People who ordered</dt><dd><b>${d.customers.total}</b></dd><dt>First time ordering</dt><dd>${d.customers.fresh}</dd><dt>Came back</dt><dd>${d.customers.returning}</dd><dt>Orders with a Refill Card</dt><dd>${d.customers.withCard} of ${n.orders}</dd></dl>
            <hr style="margin:14px 0"><dl class="dl"><dt>Checkouts started</dt><dd>${n.attempts}</dd><dt>Paid</dt><dd>${n.orders + n.refunds} (${pct(n.orders + n.refunds, n.attempts)}%)</dd><dt>Left before paying</dt><dd>${n.unpaid}</dd><dt>Refunded</dt><dd>${n.refunds ? n.refunds + ' · ' + egp(n.refunded) + ' EGP' : 'None'}</dd></dl>
            <p class="hint" style="margin-top:10px">Customers are counted by phone number. Unpaid checkouts are kept for two weeks, so the “started” figures only cover recent dates.</p></div></section>
          <section class="card"><div class="card__h"><h2>Top customers</h2><a href="/api/admin/export?type=orders&from=${d.from}&to=${d.to}">Download orders (CSV)</a></div>${d.regulars.length ? `<div class="scroll"><table class="tbl"><thead><tr><th>Customer</th><th class="r">Orders</th><th class="r">Spent</th></tr></thead><tbody>${d.regulars.map(c => `<tr><td><b>${esc(c.name)}</b><small class="num">${esc(c.phone)}</small></td><td class="r num">${c.orders}</td><td class="r num">${egp(c.revenue)} EGP</td></tr>`).join('')}</tbody></table></div>` : '<p class="empty">No customers in this period.</p>'}</section>
        </div>
        <p class="note" style="margin-top:16px"><b>What these numbers cover.</b> Orders placed and paid on therefillcafe.com. Sales rung up at the till are not recorded here, and refunded orders are left out of sales.</p>`;
      bindRange(R, () => paint().catch(oops));
      const all = $('.js-all'); if (all) all.onclick = () => { R.all = !R.all; paint().catch(oops); };
    };
    await paint();
  };

  /* ---------- Refill Card ---------- */
  let cardQ = '';
  RA.views.cards = async function () {
    loading();
    let D = null, R = null, saved = null, words = null, pvT = 0, pvN = 0;   // the page's data; the rules being edited, as saved, and in words
    const clone = o => JSON.parse(JSON.stringify(o)), dirty = () => JSON.stringify(R) !== JSON.stringify(saved);
    const EARN = [['drink', 'Every drink'], ['item', 'Everything ordered'], ['spend', 'Money spent']];
    const EARN_P = { drink: 'One stamp for each coffee, tea or other drink. Food does not count.', item: 'One stamp for each thing on the bill: drinks, sandwiches, pastries.', spend: 'One stamp each time the bill reaches the amount you set, whatever is on it.' };
    const LIM = { min: [0, 100000], per: [1, 100000], cap: [0, 50], rewardMax: [0, 100000] };
    const gain = () => R.stamps < saved.stamps ? D.cards.filter(c => c.stamps % saved.stamps >= R.stamps).length : 0;   // cards a smaller count fills at once
    const num = (key, label, hint, unit, show) => `<label class="field"${show ? ` data-for="${show}"` : ''}><span>${label}</span><span class="unit"><input class="input num" type="number" inputmode="numeric" min="${LIM[key][0]}" max="${LIM[key][1]}" step="1" data-r="${key}" value="${R[key]}"><em>${unit}</em></span><small>${hint}</small></label>`;
    const form = () => `<section class="card js-rules"><div class="card__h"><h2>How the card works</h2><span class="hint js-rstate"></span></div><div class="card__b rules">
        <div class="rules__f">
          <div class="set"><div><b>The card is on</b><p>Off: no new cards and no new stamps, and the website and the café screens stop announcing it. Cards people already have stay, and a free drink already earned can still be given.</p></div><div><label class="sw"><input type="checkbox" data-r="on"${R.on ? ' checked' : ''}><i></i><span class="js-onl"></span></label></div></div>
          <div class="set"><div><b>Stamps for a free drink</b><p>How many stamps fill a card, from 3 to 10. The drink after that is on you.</p></div><div class="step"><button type="button" data-step="-1" aria-label="One stamp less">−</button><output class="num js-stamps" aria-live="polite"></output><button type="button" data-step="1" aria-label="One stamp more">+</button></div></div>
          <div class="set set--col"><div><b>A stamp is earned for</b><p class="js-earnp"></p></div><div class="seg js-earn" role="group" aria-label="A stamp is earned for">${EARN.map(e => `<button type="button" data-earn="${e[0]}">${e[1]}</button>`).join('')}</div></div>
          <div class="rules__n">
            ${num('min', 'Only from this price', 'The price on the menu, before VAT. 0 means every one earns a stamp.', 'EGP', 'drink item')}
            ${num('per', 'Spend for one stamp', 'Counted on what the customer pays, VAT included.', 'EGP', 'spend')}
            ${num('cap', 'Most stamps for one order', '0 means no limit.', 'stamps')}
            ${num('rewardMax', 'Free drink worth up to', 'The menu price of the free drink. 0 means any drink.', 'EGP')}
          </div>
          <label class="field"><span>One more line on the card</span><input class="input" maxlength="100" data-r="note" value="${esc(R.note)}" placeholder="For example: Not valid with other offers."><small>Optional. It goes under the rules on the card page and on the back of the Apple Wallet card.</small></label>
          <div class="rules__go"><button class="btn js-rsave" type="button">Save</button><button class="btn btn--ghost js-rundo" type="button">Undo changes</button></div>
        </div>
        <aside class="rules__pv js-pv" aria-label="What customers see"></aside></div></section>`;
    const pv = () => {
      const w = words, have = Math.min(2, R.stamps - 1), g = gain(), notes = [];
      if (R.earn === 'spend') { const n = R.cap ? Math.min(2, R.cap) : 2; notes.push(`A bill of ${Math.round(R.per * 2.5)} EGP earns ${plural(n, 'stamp')}${Math.round(R.per * 0.8) >= 1 ? `; a bill of ${Math.round(R.per * 0.8)} EGP earns none` : ''}.`); }
      else if (R.min) notes.push(`A ${R.earn === 'item' ? 'thing' : 'drink'} priced ${R.min} EGP or more on the menu earns a stamp; cheaper ones do not.`);
      if (R.stamps !== saved.stamps) notes.push(`Cards keep their stamps, and every free drink already earned stays earned.${g ? ` ${plural(g, 'card')} will have a free drink ready as soon as you save.` : ''}`);
      $('.js-pv').innerHTML = `<p class="lbl">What customers see</p>
        <div class="pvcard${R.on ? '' : ' is-off'}"><img src="/wallet/art/card-${R.stamps}-${have}@2x.png" alt="A card with ${have} of ${R.stamps} stamps" width="375" height="123">
          <h3>${esc(w.title[0])}<br>${esc(w.title[1])}</h3><p class="ar" lang="ar">${esc(w.ar)}</p><p>${esc(w.how)}.${w.reward ? ' ' + esc(w.reward) : ''}</p>${w.note ? `<p>${esc(w.note)}</p>` : ''}</div>
        ${R.on ? '' : '<p class="note note--warn"><b>The card is off.</b> The website and the screens will not show it.</p>'}
        ${notes.map(n => `<p class="note">${n}</p>`).join('')}
        <p class="hint">An example card with ${have} of ${R.stamps} stamps. The same words go on the card page, the Apple Wallet card, the menu and the screens in the café.</p>`;
    };
    const sync = () => {   // the form follows R; the sentences come from the server so they are exactly what customers will read
      const box = $('.js-rules'); if (!box) return;
      $('.js-stamps').textContent = R.stamps; $('.js-onl').textContent = R.on ? 'On' : 'Off'; $('.js-earnp').textContent = EARN_P[R.earn];
      $$('[data-earn]', box).forEach(b => { b.classList.toggle('is-on', b.dataset.earn === R.earn); b.setAttribute('aria-pressed', b.dataset.earn === R.earn); });
      $$('[data-for]', box).forEach(f => { f.hidden = !f.dataset.for.split(' ').includes(R.earn); });
      $$('[data-step]', box).forEach(b => { b.disabled = R.stamps + Number(b.dataset.step) < 3 || R.stamps + Number(b.dataset.step) > 10; });
      const d = dirty(); $('.js-rsave').disabled = !d; $('.js-rundo').disabled = !d; $('.js-rstate').textContent = d ? 'Not saved yet' : '';
      pv(); clearTimeout(pvT); const n = ++pvN;
      pvT = setTimeout(() => api('cards', { preview: R }).then(x => { if (n === pvN && $('.js-pv')) { words = x.words; pv(); } }).catch(() => {}), 220);
    };
    const wire = () => {
      const box = $('.js-rules'); if (!box) return;
      box.oninput = e => {
        const i = e.target.closest('[data-r]'); if (!i) return; const k = i.dataset.r;
        if (k === 'on') R.on = i.checked; else if (k === 'note') R.note = i.value.trim().slice(0, 100);
        else { const v = Math.trunc(Number(i.value)); R[k] = Math.max(LIM[k][0], Math.min(LIM[k][1], Number.isFinite(v) ? v : LIM[k][0])); }
        sync();
      };
      box.addEventListener('change', e => { const i = e.target.closest('input[type=number][data-r]'); if (i) i.value = R[i.dataset.r]; });   // 12.5 or an empty box settles on the number kept
      box.onclick = async e => {
        const s = e.target.closest('[data-step]'), a = e.target.closest('[data-earn]');
        if (s) { R.stamps = Math.max(3, Math.min(10, R.stamps + Number(s.dataset.step))); return sync(); }
        if (a) { R.earn = a.dataset.earn; return sync(); }
        if (e.target.closest('.js-rundo')) { R = clone(saved); words = D.words; return void paintRules(); }
        if (!e.target.closest('.js-rsave')) return;
        if (R.stamps !== saved.stamps) { const g = gain();
          if (!await ask(`Change the card to ${R.stamps} stamps?`, `Every card keeps its stamps, and free drinks already earned stay earned.${g ? ` ${plural(g, 'card')} will have a free drink ready straight away.` : ''} Cards in Apple Wallet update by themselves.`, 'Change it')) return; }
        else if (saved.on && !R.on && !await ask('Switch the Refill Card off?', 'Nobody can get a new card or new stamps until you switch it back on. Free drinks already earned can still be given.', 'Switch it off')) return;
        try { await api('cards', { rules: R }); R = null; toast('Saved. The card now works this way everywhere.'); await paint(); } catch (x) { oops(x); }
      };
    };
    const paintRules = () => { const old = $('.js-rules'); if (old) { old.outerHTML = form(); wire(); sync(); } };
    const HIST = h => h.redeem ? 'Free drink given' : h.by === 'bar' ? 'Stamped at the bar' : String(h.by).startsWith('order') ? 'Online order' : String(h.by).startsWith('refund') ? 'Order refunded' : h.by === 'rules' ? 'The card rules changed' : 'Corrected in this panel';
    const open = async id => {
      const x = await api('cards?id=' + encodeURIComponent(id)), c = x.card, towards = c.stamps % x.of, wa = '20' + c.phone.replace(/^0/, '');
      const p = drawer(`<div class="drawer__h"><div><h2>${esc(c.name)}</h2><p class="num">${esc(c.code)} · since ${esc(cairoStamp(c.createdAt))}</p></div><button class="icon js-x" type="button" aria-label="Close"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg></button></div>
        <div class="drawer__b"><img class="pvstrip" src="/wallet/art/card-${x.of}-${c.have}@2x.png" alt="" width="375" height="123">
          <dl class="dl"><dt>Mobile</dt><dd>${c.phone ? `<a href="tel:${esc(c.phone)}">${esc(c.phone)}</a> · <a href="https://wa.me/${esc(wa)}" target="_blank" rel="noopener">WhatsApp</a>` : '<span class="pill pill--warn">No number yet</span>'}</dd><dt>Now</dt><dd>${c.free ? `<b>${plural(c.free, 'free drink')} ready</b>, and ` : ''}${towards} of ${x.of} towards the next</dd><dt>All-time</dt><dd>${plural(c.total, 'stamp')}, ${plural(c.redeemed, 'free drink')} given</dd><dt>Last used</dt><dd>${esc(cairoStamp(c.updatedAt))}</dd><dt>Apple Wallet</dt><dd>${c.inWallet ? 'On their iPhone' : 'Not added'}</dd></dl>
          <label class="field"><span>Name</span><input class="input js-cn" maxlength="40" value="${esc(c.name)}"></label>
          <div class="row2"><label class="field"><span>Mobile number</span><input class="input num js-cp" type="tel" inputmode="tel" maxlength="20" placeholder="01xxxxxxxxx" value="${esc(c.phone)}"><small>One card for each number.</small></label><label class="field"><span>Stamps on the card</span><input class="input num js-cs" type="number" inputmode="numeric" min="0" max="999" step="1" value="${c.stamps}"><small>Every ${x.of} is a free drink.</small></label></div>
          <div><p class="lbl">History</p>${c.history.length ? `<ul class="hist">${c.history.map(h => `<li><time>${esc(cairoStamp(h.at))}</time><span>${HIST(h)}</span><b class="num">${h.d > 0 ? '+' : '−'}${Math.abs(h.d)}</b></li>`).join('')}</ul>` : '<p class="hint">Nothing yet.</p>'}</div>
          <div class="more"><div class="set"><div><b>Remove this card</b><p>The card and its stamps are deleted for good. The customer can start a new one.</p></div><div><button class="btn btn--bad btn--sm js-crm" type="button">Remove</button></div></div></div></div>
        <div class="drawer__f"><button class="btn btn--ghost js-x" type="button">Close</button><button class="btn js-csave" type="button">Save</button></div>`);
      p.onclick = async e => {
        if (e.target.closest('.js-x')) return closeDrawer();
        try {
          if (e.target.closest('.js-csave')) { await api('cards', { id, action: 'set', name: $('.js-cn', p).value.trim(), phone: $('.js-cp', p).value.trim(), stamps: Number($('.js-cs', p).value) }); closeDrawer(); toast('Card saved.'); await paint(); }
          else if (e.target.closest('.js-crm')) { if (!await ask('Remove ' + c.name + '’s card?', `Its ${plural(c.stamps, 'stamp')} will be gone for good. This cannot be undone.`, 'Remove', true)) return; await api('cards', { id, action: 'remove' }); closeDrawer(); toast('Card removed.'); await paint(); }
        } catch (x) { oops(x); }
      };
    };
    const paint = async () => {
      const d = await api('cards'); if (current !== 'cards') return;
      D = d; if (!R || !dirty()) { R = clone(d.rules); words = d.words; } saved = clone(d.rules);
      const q = cardQ.toLowerCase(), qd = q.replace(/\D/g, '').replace(/^(0020|20)(?=1)/, '0'), list = d.cards.filter(c => !q || (c.code + ' ' + c.name).toLowerCase().includes(q) || (qd.length > 2 && c.phone.includes(qd))), s = d.stats, w = d.words;
      const k = (label, val, sub) => `<div class="card kpi"><p>${label}</p><b class="num">${val}</b><span>${sub}</span></div>`;
      const dots = c => Array.from({ length: d.of }, (_, i) => `<i class="dot${i < c.have ? ' is-on' : ''}"></i>`).join('');
      view.innerHTML = `<header class="head"><div><h1>Refill Card</h1><p>${esc(w.how)}. ${esc(w.short)}.${d.rules.on ? '' : ' <span class="pill pill--warn">Switched off</span>'}${d.wallet ? '' : ' Apple Wallet is not connected yet, so cards work from the web page only.'}</p></div>
          <div class="head__r"><label class="search"><svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/></svg><input class="input js-cq" type="search" placeholder="Name, number or code" value="${esc(cardQ)}" aria-label="Search cards"></label></div></header>
        <div class="grid g4">${k('Cards', s.cards, s.active + ' used in the last 30 days')}${k('Stamps given', s.stamps, esc(w.how))}${k('Free drinks given', s.redeemed, 'Since the start')}${k('Free drinks waiting', s.waiting, 'Earned, not claimed yet')}</div>
        ${d.canRules ? form() : `<section class="card"><div class="card__h"><h2>How the card works</h2></div><div class="card__b"><p>${esc(w.how)}. ${esc(w.short)}. ${esc(w.reward)} ${esc(w.note)}</p><p class="hint" style="margin-top:8px">Changing this needs the Settings permission.</p></div></section>`}
        <section class="card js-clist"><div class="card__h"><h2>Cards</h2><span class="hint">Open a card to change its name, number or stamps, or to remove it</span></div>${list.length ? `<div class="scroll"><table class="tbl"><thead><tr><th>Card</th><th>Stamps</th><th class="r hide-s">All-time</th><th class="hide-s">Last used</th><th class="r">Correct</th></tr></thead><tbody>${list.slice(0, 300).map(c =>
          `<tr class="go" data-id="${esc(c.id)}"><td><b>${esc(c.name)}</b><small class="num">${c.phone ? esc(c.phone) + ' · ' : ''}${esc(c.code)}</small></td><td>${dots(c)}<small>${c.free ? plural(c.free, 'free drink') + ' ready' : c.have + ' of ' + d.of}</small></td><td class="r num hide-s">${c.total} stamps<small>${c.redeemed} free</small></td><td class="hide-s">${esc(cairoStamp(c.updatedAt))}</td>
            <td class="r" style="white-space:nowrap"><button class="btn btn--ghost btn--sm" data-a="unstamp" type="button" aria-label="Take one stamp off"${c.stamps ? '' : ' disabled'}>−1</button> <button class="btn btn--ghost btn--sm" data-a="stamp" type="button" aria-label="Add one stamp">+1</button>${c.free ? ' <button class="btn btn--sm" data-a="redeem" type="button">Redeem</button>' : ''} <button class="btn btn--ghost btn--sm" data-a="open" type="button">Edit</button></td></tr>`).join('')}</tbody></table></div>`
          : `<p class="empty"><b>${d.cards.length ? 'No card matches' : 'No cards yet'}</b>${d.cards.length ? 'Check the code or the name.' : 'Customers get a card at therefillcafe.com/card or when they order online, with their name and mobile number.'}</p>`}</section>`;
      wire(); sync();
      let t; $('.js-cq').oninput = e => { clearTimeout(t); t = setTimeout(() => { cardQ = e.target.value.trim(); paint().then(() => { const i = $('.js-cq'); i.focus(); i.setSelectionRange(i.value.length, i.value.length); }).catch(oops); }, 250); };
      $('.js-clist').onclick = async e => {
        const row = e.target.closest('tr[data-id]'); if (!row) return; const b = e.target.closest('[data-a]'), id = row.dataset.id, a = b ? b.dataset.a : 'open';
        if (b && b.disabled) return;
        try {
          if (a === 'open') return void await open(id);
          if (a === 'redeem' && !await ask('Redeem a free drink?', 'This takes ' + d.of + ' stamps off the card. Do it when you hand over the free drink.', 'Redeem')) return;
          await api('cards', { id, action: a }); toast(a === 'stamp' ? 'Stamp added.' : a === 'unstamp' ? 'Stamp removed.' : 'Free drink redeemed.'); await paint();
        } catch (x) { oops(x); }
      };
    };
    await paint();
  };

  /* ---------- Settings ---------- */
  RA.views.settings = async function () {
    loading();
    const paint = async () => {
      const d = await api('settings'); if (current !== 'settings') return;
      const s = d.settings, st = d.status, sw = (name, on, label) => `<label class="sw"><input type="checkbox" data-set="${name}"${on ? ' checked' : ''}><i></i><span>${label}</span></label>`;
      const ok = (v, yes, no) => `<span class="pill pill--${v ? 'good' : 'warn'}">${v ? yes : no}</span>`;
      const TYPE = { menu: 'Menu', settings: 'Settings', order: 'Order', card: 'Refill Card', 'sign-in': 'Sign-in', people: 'People' };
      view.innerHTML = `<header class="head"><div><h1>Settings</h1><p>Changes here are saved straight away.</p></div></header>
        <section class="card"><div class="card__h"><h2>The café</h2></div><div class="card__b">
          <div class="set"><div><b>The café is open</b><p>Off: the website says “Opening soon” and takes no orders. On: it shows your hours and, during them, takes orders.</p></div><div>${sw('launched', s.launched, s.launched ? 'Open' : 'Opening soon')}</div></div>
          <div class="set"><div><b>Opening hours</b><p>Shown on the website. Online orders stop 15 minutes before closing. Cairo time; use 00:00 as the closing time for midnight.</p></div>
            <div style="display:flex;gap:8px;align-items:center"><input class="input js-open" type="time" value="${hm(s.hours.open)}" style="width:auto" aria-label="Opens at"><span>to</span><input class="input js-close" type="time" value="${hm(s.hours.close)}" style="width:auto" aria-label="Closes at"><button class="btn btn--sm js-hours" type="button">Save</button></div></div>
          <div class="set"><div><b>Pause online ordering</b><p>For a rush or a problem at the bar. The menu stays visible; the order buttons go away until you resume.</p>
            <div style="display:flex;gap:8px;margin-top:10px;max-width:520px"><input class="input js-note" maxlength="140" placeholder="Message for customers who try to order (optional)" value="${esc(s.pausedNote)}" aria-label="Pause message"><button class="btn btn--ghost btn--sm js-note-save" type="button">Save</button></div></div><div>${sw('paused', s.paused, s.paused ? 'Paused' : 'Taking orders')}</div></div>
          <div class="set"><div><b>Take orders outside opening hours</b><p>Only for placing a test order when the café is closed. Leave it off in normal use.</p></div><div>${sw('anyHour', s.anyHour, s.anyHour ? 'On' : 'Off')}</div></div>
        </div></section>
        <section class="card"><div class="card__h"><h2>Connections</h2><span class="hint">Set on Hostinger, shown here to check</span></div><div class="card__b"><dl class="dl">
          <dt>Kashier payments</dt><dd>${ok(st.configured, 'Connected', 'Not connected')} ${st.configured ? `<span class="pill pill--${st.mode === 'live' ? 'good' : 'warn'}">${st.mode === 'live' ? 'Live' : 'Test mode'}</span>` : ''}</dd>
          <dt>Website address</dt><dd>${st.site ? esc(st.site) : '<span class="pill pill--warn">SITE_URL not set</span>'}</dd>
          <dt>Apple Wallet</dt><dd>${ok(st.wallet, 'Connected', 'Not connected')}</dd><dt>Bar screen key</dt><dd>${ok(st.staffKey, 'Set', 'Not set')}</dd></dl></div></section>
        <section class="card"><div class="card__h"><h2>Your data</h2></div><div class="card__b">
          <div class="set"><div><b>Backup</b><p>One file with the menu, settings, every order and every Refill Card. Download one now and then, and before big menu changes. It contains customer names and phone numbers, so keep it private.</p></div><div>${RA.can('backup') ? '<a class="btn btn--ghost btn--sm" href="/api/admin/backup">Download backup</a>' : '<span class="hint">Owners only</span>'}</div></div>
          <div class="set"><div><b>Stored on the server</b><p>${st.orders} orders and ${st.cards} Refill Cards, in <code>${esc(st.dataDir)}</code>. The server last restarted ${esc(cairoStamp(st.startedAt))}.</p>
            ${st.writable ? '' : '<p class="note note--warn" style="margin-top:10px"><b>The server cannot write to this folder.</b> Changes will not be saved. Check the folder permissions on Hostinger.</p>'}
            ${st.kept ? `<p class="hint" style="margin-top:8px">This folder is outside the website, so an update of the site does not touch it. In use since ${esc(cairoStamp(st.since))}.</p>` : '<p class="note note--warn" style="margin-top:10px"><b>This folder is inside the website and is erased by every update of the site.</b> Add a <code>DATA_DIR</code> setting on Hostinger pointing to a folder outside the website.</p>'}</div><div>${ok(st.writable, 'Saving works', 'Cannot save')}</div></div>
        </div></section>
        <section class="card"><div class="card__h"><h2>Activity</h2><span class="hint">The last ${d.log.length} changes made in this panel</span></div><div class="card__b">${d.log.length ? `<ul class="log">${d.log.map(l => `<li><time>${esc(cairoStamp(l.at))}</time><div><p><b>${TYPE[l.type] || esc(l.type)}</b>${l.by ? ` <span class="hint">· ${esc(l.by)}</span>` : ''}</p>${l.lines.slice(0, l.lines.length > 5 ? 4 : 5).map(x => `<p>${esc(x)}</p>`).join('')}${l.lines.length > 5 ? `<details><summary>and ${l.lines.length - 4} more</summary>${l.lines.slice(4).map(x => `<p>${esc(x)}</p>`).join('')}</details>` : ''}</div></li>`).join('')}</ul>` : '<p class="hint">Nothing yet.</p>'}</div></section>`;
      const save = async (data, msg) => { try { await api('settings', data); toast(msg); } catch (x) { oops(x); } await paint(); };
      view.onchange = e => { const i = e.target.closest('[data-set]'); if (!i) return; const n = i.dataset.set, on = i.checked;
        save({ [n]: on }, n === 'launched' ? (on ? 'The website now shows the café as open.' : 'The website now says “Opening soon”.') : n === 'paused' ? (on ? 'Online ordering is paused.' : 'Online ordering is back on.') : 'Saved.'); };
      const mins = v => { const [h, m] = v.split(':').map(Number); return h * 60 + m; };
      $('.js-hours').onclick = () => { const o = mins($('.js-open').value), c = mins($('.js-close').value); save({ hours: { open: o, close: c === 0 ? 1440 : c } }, 'Opening hours saved.'); };
      $('.js-note-save').onclick = () => save({ pausedNote: $('.js-note').value }, 'Message saved.');
    };
    await paint();
  };

  /* ---------- start ---------- */
  window.addEventListener('beforeunload', e => { if (RA.dirty()) { e.preventDefault(); e.returnValue = ''; } });
  /* who is signed in decides which sections exist */
  RA.enter = function (s) {
    if (s.setup) return RA.gate('setup', '', s);
    if (!s.signedIn || !s.user) return RA.gate('login');
    RA.me = s.user;
    if (s.user.mustChange) return RA.gate('change');
    $$('.js-nav a').forEach(a => { a.hidden = !RA.can(a.dataset.view); });
    $$('.js-me-name').forEach(e => { e.textContent = s.user.name; }); $$('.js-me-role').forEach(e => { e.textContent = RA.ROLE[s.user.role] || s.user.role; });
    $$('.js-me-initials').forEach(e => { e.textContent = s.user.name.split(/\s+/).map(w => w[0]).slice(0, 2).join('').toUpperCase(); });
    $('.js-gate').hidden = true; $('.js-app').hidden = false; route();
  };
  RA.start = async function () {
    /* an invitation or a reset link: keep the code out of the address bar and the history, then show its screen */
    const m = JOIN.exec(location.hash);
    if (m) { RA.joinToken = m[1]; history.replaceState(null, '', location.pathname); return RA.gate('join'); }
    let s; try { s = await api('session'); } catch (e) { return RA.gate('login', e.message); }
    RA.enter(s);
  };
})();
