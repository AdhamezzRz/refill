/* REFILL · the till (/pos). For a tablet at the bar; works on a phone and a laptop too.
   The menu, the prices and the offers are the website's own (menu-data.js, offers-core.js): the sum on this screen is the
   sum the server does again when the sale is sent. Nothing is trusted from here but what was ordered and how it was paid.
   Every sale carries its own id, so a second tap or a bad connection never makes two orders. */
(() => {
  'use strict';
  const $ = (s, el = document) => el.querySelector(s), $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const O = window.RefillOffers;
  const LS = { get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* private mode */ } } };
  const r2 = n => Math.round(n * 100) / 100;
  const egp = n => { n = r2(+n || 0); return Number.isInteger(n) ? n.toLocaleString('en-US') : n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); };
  const sum = (list, f) => r2(list.reduce((s, x) => s + (+f(x) || 0), 0));
  const newId = () => (window.crypto && crypto.randomUUID ? crypto.randomUUID() : 'u' + Date.now().toString(36) + Math.random().toString(36).slice(2, 12) + Math.random().toString(36).slice(2, 8));
  const time = t => t ? new Intl.DateTimeFormat(window.RL || 'en-GB', { timeZone: 'Africa/Cairo', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(t)) : '';
  const dayTime = t => t ? new Intl.DateTimeFormat(window.RL || 'en-GB', { timeZone: 'Africa/Cairo', day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(t)) : '';
  const phoneOf = v => { const m = /^(?:\+?20|0020|0)?(1[0125]\d{8})$/.exec(String(v == null ? '' : v).replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/[^\d+]/g, '')); return m ? '0' + m[1] : ''; };
  const TYPES = [['takeaway', 'Takeaway'], ['dinein', 'Dine in'], ['delivery', 'Delivery']];
  const ICON = {
    user: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8" r="3.6"/><path d="M4.5 20a7.5 7.5 0 0 1 15 0"/></svg>',
    tag: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3.5 4.5h7.6l9.4 9.4-7.6 7.6-9.4-9.4z"/><circle cx="8.2" cy="9.2" r="1.4"/></svg>',
    note: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 4h14v12l-4 4H5zM15 20v-4h4M8.5 9h7M8.5 12.5h4"/></svg>',
    bin: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4.5 7h15M9.5 7V4.5h5V7M6.5 7l1 12.5h9l1-12.5"/></svg>',
    split: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v5M12 8c0 5-6 4-6 12M12 8c0 5 6 4 6 12"/></svg>',
    print: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 8V4h10v4M7 17H4.5V8.5h15V17H17M7 14h10v6H7z"/></svg>',
    table: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 9h18M6 9v10M18 9v10M9 9v5h6V9"/></svg>',
    gift: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 11h16v9H4zM3 7.5h18V11H3zM12 7.5V20M12 7.5c-1-3.5-6-3.5-5 0M12 7.5c1-3.5 6-3.5 5 0"/></svg>',
    check: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>',
    cup: '<svg viewBox="0 0 100 100" aria-hidden="true"><path d="M16 4h68" /><path d="M16.7 27h66.6v28.5a33.3 33.3 0 0 1-66.6 0Z" /></svg>',
    pin: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.400-6.500 11-6.500 11z"/><circle cx="12" cy="10" r="2.3"/></svg>',
  };

  /* ---------- talking to the server ---------- */
  const TILL = () => LS.get('refill-till', '');
  async function api(path, body) {
    let r;
    try {
      r = await fetch('/api/admin/' + path, body ? { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Refill-Admin': '1' }, body: JSON.stringify(body), credentials: 'same-origin' } : { credentials: 'same-origin' });
    } catch (e) { throw Object.assign(new Error('No connection. Check the Wi-Fi and try again.'), { offline: true }); }
    let j = {}; try { j = await r.json(); } catch (e) { /* not JSON */ }
    if (r.status === 401) { gate('You were signed out. Sign in again.'); throw Object.assign(new Error('Please sign in again.'), { status: 401 }); }
    if (!r.ok) throw Object.assign(new Error(j.error || 'That did not work. Please try again.'), { status: r.status, data: j });
    return j;
  }
  const pos = (q, body) => body ? api('pos', { till: TILL(), ...body }) : api('pos?till=' + encodeURIComponent(TILL()) + (q ? '&' + q : ''));

  /* ---------- the menu ---------- */
  let M = window.MENU, D = null, byId = {}, skew = 0, VAT = +M.vat || 0;
  function index() { byId = {}; VAT = +M.vat || 0; M.sections.forEach(s => s.groups.forEach(g => g.items.forEach(it => { byId[it.id] = { it, sec: s, grp: g }; }))); }
  index();
  const unitPrice = (it, temp, opt) => { if (it.options && it.options[opt] && it.options[opt][2] != null) return +it.options[opt][2]; const p = it.price; if (p == null) return null; if (typeof p === 'object') return p[temp] != null ? +p[temp] : null; return +p; };
  const withVat = u => VAT ? Math.round(Math.round(u * 100) * (100 + VAT) / 10000) : u;
  const temps = it => (it.serve || [null]).filter(t => unitPrice(it, t, 0) != null || (it.options || []).some((o, i) => unitPrice(it, t, i) != null));
  const extrasFor = it => (M.extras || []).filter(x => (x.groups || []).includes(byId[it.id].grp.id) || (x.items || []).includes(it.id));
  const pickExtras = (it, ids) => extrasFor(it).filter(x => (ids || []).includes(x.id));
  const isOut = it => (it.tags || []).includes('out');
  const sellable = it => !(it.tags || []).includes('soon') && temps(it).length > 0;
  const cairoNow = () => {
    const p = {}; new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(new Date(Date.now() + skew)).forEach(x => { p[x.type] = x.value; });
    const day = p.year + '-' + p.month + '-' + p.day; return { day, minutes: (+p.hour % 24) * 60 + +p.minute, weekday: new Date(day + 'T12:00:00Z').getUTCDay() };
  };
  const ref = id => ({ id, sec: byId[id].sec.id, grp: byId[id].grp.id });
  const happy = (it, base) => O.eventPrice(D.rules, ref(it.id), +base, cairoNow(), 'till');
  const later = it => O.blockedBy(D.rules, ref(it.id), cairoNow(), 'till');
  const imgOf = (it, temp, opt) => (it.options && it.options[opt || 0] && it.options[opt || 0][1]) || (temp === 'iced' && it.iced) || it.img || it.iced || '';
  const labelOf = l => { const it = byId[l.id].it; return (l.temp === 'iced' && it.serve && it.serve.length > 1 ? 'Iced ' : '') + it.name; };
  const subOf = l => { const it = byId[l.id].it; return [it.options ? it.options[l.opt || 0][0] : '', ...pickExtras(it, l.extras).map(x => '+ ' + x.name), l.note ? '“' + l.note + '”' : ''].filter(Boolean).join(' · '); };

  /* ---------- the order on the screen ---------- */
  const blank = () => ({ uid: newId(), type: 'takeaway', table: '', tab: null, rev: 0, name: '', customer: null, address: '', zone: '', source: '', ref: '', note: '', coupon: null, discount: null, lines: [] });
  let T = LS.get('refill-till-order', null) || blank();
  const keep = () => LS.set('refill-till-order', T);
  const keyOf = l => [l.id, l.opt || 0, l.temp || '', (l.extras || []).join(','), l.note || ''].join('|');
  function tidy() {   // after the menu changed: what is no longer sold leaves the order
    T.lines = (T.lines || []).filter(l => byId[l.id] && sellable(byId[l.id].it));
    T.lines.forEach(l => { const it = byId[l.id].it; if (it.serve && !temps(it).includes(l.temp)) l.temp = temps(it)[0]; if (!it.serve) l.temp = null; if (it.options && !(l.opt < it.options.length)) l.opt = 0; l.extras = pickExtras(it, l.extras).map(x => x.id); });
  }
  function quote() {
    const lines = T.lines.map(l => { const it = byId[l.id].it; return { ...ref(l.id), qty: l.qty, base: unitPrice(it, l.temp, l.opt || 0) || 0, extras: pickExtras(it, l.extras).map(x => x.price), free: l.free || 0 }; });
    const q = O.price({ lines, rules: D.rules, now: cairoNow(), channel: 'till', vat: VAT, coupon: T.coupon, manual: T.discount });
    const charges = [], S = D.setup;
    if (T.type === 'delivery' && !T.source) { const z = S.zones.find(x => x.on && x.id === T.zone); if (z && z.fee) charges.push({ name: 'Delivery · ' + z.name, amount: z.fee }); }
    if (T.type === 'dinein' && S.service && q.total > 0) charges.push({ name: 'Service ' + S.service + '%', amount: Math.round(q.total * S.service / 100) });
    return { q, charges, total: r2(q.total + sum(charges, c => c.amount)), count: T.lines.reduce((n, l) => n + l.qty, 0) };
  }
  const freeUsed = () => T.lines.reduce((n, l) => n + (l.free || 0), 0);
  const canBeFree = l => { const it = byId[l.id].it, c = T.customer && T.customer.card; return !!(c && it.serve && (!D.card.rewardMax || unitPrice(it, l.temp, l.opt || 0) <= D.card.rewardMax)); };

  /* ---------- small things: toasts, sheets, the number pad ---------- */
  function toast(msg, kind) {
    const el = document.createElement('p'); el.className = 'toast' + (kind ? ' toast--' + kind : ''); el.textContent = msg; $('.js-toasts').appendChild(el);
    setTimeout(() => { el.classList.add('is-out'); setTimeout(() => el.remove(), 260); }, kind === 'bad' ? 4200 : 2400);
  }
  const fail = e => { if (e && e.status !== 401) toast(e.message || 'That did not work. Please try again.', 'bad'); };
  let sheetEl = null, sheetClose = null;
  function sheet(html, opt = {}) {
    const v = $('.js-veil'); v.hidden = false;
    v.innerHTML = '<div class="sheet ' + (opt.cls || '') + '" role="dialog" aria-modal="true">' + (opt.locked ? '' : '<button class="sheet__x" type="button" data-close aria-label="Close">' + '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg></button>') + html + '</div>';
    sheetEl = v.firstElementChild; sheetEl.locked = !!opt.locked; sheetClose = opt.onClose || null; document.body.classList.add('has-sheet');
    const f = $('[data-focus]', sheetEl); if (f && !matchMedia('(pointer: coarse)').matches) setTimeout(() => f.focus(), 30);
    return sheetEl;
  }
  function closeSheet() { const v = $('.js-veil'); if (v.hidden) return; v.hidden = true; v.innerHTML = ''; sheetEl = null; document.body.classList.remove('has-sheet'); const f = sheetClose; sheetClose = null; if (f) f(); }
  $('.js-veil').addEventListener('click', e => { if ((e.target === e.currentTarget && !(sheetEl && sheetEl.locked)) || e.target.closest('[data-close]')) closeSheet(); });
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && sheetEl && !sheetEl.locked) closeSheet();
    else if (e.key === '/' && !sheetEl && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) { e.preventDefault(); $('.js-search').focus(); }
  });
  const PAD = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '.', '0', '⌫'];
  const padHtml = () => '<div class="pad">' + PAD.map(k => '<button type="button" data-pad="' + k + '"' + (k === '⌫' ? ' aria-label="Delete"' : '') + '>' + k + '</button>').join('') + '</div>';
  const padPress = (s, k) => { if (k === '⌫') return s.slice(0, -1); if (k === '.') return s.includes('.') ? s : (s || '0') + '.'; if (/\.\d\d$/.test(s)) return s; if (s === '0') return k; return (s + k).slice(0, 9); };
  /* a sheet that asks for one amount (opening cash, cash out, …) */
  function askAmount({ title, lede, label, value = '', reason, reasons, button, quick, onOk }) {
    let v = String(value || '');
    const el = sheet('<h2>' + esc(title) + '</h2>' + (lede ? '<p class="lede">' + esc(lede) + '</p>' : '') +
      '<div class="amount"><span>' + esc(label || 'Amount') + '</span><b class="js-v">0</b><i>EGP</i></div>' +
      (quick ? '<div class="quick">' + quick.map(n => '<button type="button" data-q="' + n + '">' + egp(n) + '</button>').join('') + '</div>' : '') + padHtml() +
      (reason ? '<label class="field"><span>' + esc(reason) + '</span><input class="input js-why" maxlength="80" autocomplete="off"></label>' + (reasons ? '<div class="chipset">' + reasons.map(x => '<button type="button" class="chip" data-why="' + esc(x) + '">' + esc(x) + '</button>').join('') + '</div>' : '') : '') +
      '<button class="btn btn--primary btn--big js-ok" type="button">' + esc(button) + '</button>', { cls: 'sheet--narrow' });
    const show = () => { $('.js-v', el).textContent = v || '0'; };
    show();
    el.addEventListener('click', async e => {
      const p = e.target.closest('[data-pad]'), q = e.target.closest('[data-q]'), w = e.target.closest('[data-why]');
      if (p) { v = padPress(v, p.dataset.pad); show(); } else if (q) { v = q.dataset.q; show(); } else if (w) $('.js-why', el).value = w.dataset.why;
      else if (e.target.closest('.js-ok')) { const b = e.target.closest('.js-ok'); b.disabled = true; try { await onOk(v === '' ? NaN : +v, reason ? $('.js-why', el).value.trim() : ''); } catch (err) { fail(err); b.disabled = false; } }
    });
    return el;
  }

  /* ---------- sign in ---------- */
  function gate(msg) {
    $('.js-pos').hidden = true; $('.js-gate').hidden = false; closeSheet();
    if (msg) $('.js-gate-lede').textContent = msg;
  }
  $('.js-login').addEventListener('submit', async e => {
    e.preventDefault(); const f = e.currentTarget, err = $('.js-gate-err'), b = $('button[type=submit]', f); err.hidden = true; b.disabled = true;
    try {
      const r = await fetch('/api/admin/login', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Refill-Admin': '1' }, body: JSON.stringify({ email: f.email.value, password: f.password.value, keep: true }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || 'That did not work. Please try again.');
      if (j.user && j.user.mustChange) { location.href = '/admin'; return; }
      f.password.value = ''; await start();
    } catch (x) { err.textContent = x.message === 'Failed to fetch' ? 'No connection. Check the Wi-Fi and try again.' : x.message; err.hidden = false; }
    b.disabled = false;
  });

  /* ---------- the shelf: sections, categories, items ---------- */
  const V = { sec: 'top', grp: '', q: '', edit: false };
  function secs() {
    const top = (D.top || []).filter(id => byId[id] && sellable(byId[id].it));
    const list = (top.length >= 4 ? [['top', 'Popular']] : []).concat(M.sections.filter(s => s.groups.some(g => g.items.some(sellable))).map(s => [s.id, s.title]));
    if (!list.some(x => x[0] === V.sec)) V.sec = list.length ? list[0][0] : '';
    return list;
  }
  function drawSecs() {
    $('.js-secs').innerHTML = secs().map(([id, name]) => '<button type="button" role="tab" class="cat' + (id === V.sec && !V.q ? ' is-on' : '') + '" data-sec="' + esc(id) + '">' + esc(name) + '</button>').join('');
    const s = M.sections.find(x => x.id === V.sec), groups = s && !V.q ? s.groups.filter(g => g.items.some(sellable)) : [];
    $('.js-groups').hidden = groups.length < 2;
    $('.js-groups').innerHTML = groups.length < 2 ? '' : '<button type="button" class="chip' + (!V.grp ? ' is-on' : '') + '" data-grp="">All</button>' + groups.map(g => '<button type="button" class="chip' + (g.id === V.grp ? ' is-on' : '') + '" data-grp="' + esc(g.id) + '">' + esc(g.title) + '</button>').join('');
  }
  function priceOf(it) {   // the lowest price on the till now, the menu's price when a happy hour changed it, and whether prices differ
    let now = null, was = null, many = false, deal = null;
    temps(it).forEach(t => (it.options || [0]).forEach((o, i) => {
      const u = unitPrice(it, t, i); if (u == null) return; const h = happy(it, u), a = withVat(h.base), b = withVat(u);
      if (now != null && a !== now) many = true; if (now == null || a < now) { now = a; was = h.rule ? b : null; deal = h.rule; }
    }));
    return { now, was, many, deal };
  }
  function card(it) {
    const p = priceOf(it), out = isOut(it), wait = !out && later(it), img = imgOf(it), n = T.lines.filter(l => l.id === it.id).reduce((s, l) => s + l.qty, 0);
    return '<button type="button" class="it' + (out ? ' is-out' : '') + (wait ? ' is-later' : '') + (p.deal ? ' is-deal' : '') + '" data-id="' + esc(it.id) + '">' +
      (img ? '<span class="it__pic"><img src="/assets/menu/' + esc(img) + '-s.webp" alt="" loading="lazy" decoding="async"></span>' : '<span class="it__pic it__pic--none">' + esc(it.name.slice(0, 1)) + '</span>') +
      '<span class="it__txt"><b>' + esc(it.name) + '</b><small>' + (out ? 'Sold out' : wait ? esc('Served ' + O.whenText(wait).replace(/^Every day/, 'every day')) :
        (p.many ? 'from ' : '') + (p.was != null && p.was !== p.now ? '<s>' + egp(p.was) + '</s> ' : '') + '<i>' + egp(p.now) + '</i>' + (p.deal ? ' <em>' + esc(p.deal.name) + '</em>' : '')) + '</small></span>' +
      (n ? '<span class="it__n">' + n + '</span>' : '') + '</button>';
  }
  function drawGrid() {
    const g = $('.js-grid'), q = V.q.trim().toLowerCase(); let html = '';
    if (q) {
      const hits = Object.values(byId).filter(x => sellable(x.it) && (x.it.name.toLowerCase().includes(q) || (x.it.ar || '').includes(q) || x.grp.title.toLowerCase().includes(q)));
      html = hits.length ? '<div class="tiles">' + hits.map(x => card(x.it)).join('') + '</div>' : '<p class="empty">Nothing on the menu matches “' + esc(V.q.trim()) + '”.</p>';
    } else if (V.sec === 'top') html = '<div class="tiles">' + D.top.filter(id => byId[id] && sellable(byId[id].it)).map(id => card(byId[id].it)).join('') + '</div>';
    else {
      const s = M.sections.find(x => x.id === V.sec);
      html = (s ? s.groups : []).filter(x => (!V.grp || x.id === V.grp) && x.items.some(sellable)).map(x => '<h3 class="grp">' + esc(x.title) + '</h3><div class="tiles">' + x.items.filter(sellable).map(card).join('') + '</div>').join('');
    }
    g.innerHTML = html || '<p class="empty">Nothing to sell here yet. Add prices in the admin panel.</p>';
    g.classList.toggle('is-edit', V.edit); $('.js-edit-bar').hidden = !V.edit;
  }
  $('.js-secs').addEventListener('click', e => { const b = e.target.closest('[data-sec]'); if (!b) return; V.sec = b.dataset.sec; V.grp = ''; V.q = ''; $('.js-search').value = ''; drawSecs(); drawGrid(); $('.js-grid').scrollTop = 0; });
  $('.js-groups').addEventListener('click', e => { const b = e.target.closest('[data-grp]'); if (!b) return; V.grp = b.dataset.grp; drawSecs(); drawGrid(); $('.js-grid').scrollTop = 0; });
  $('.js-search').addEventListener('input', e => { V.q = e.target.value; drawSecs(); drawGrid(); });
  $('.js-edit-done').addEventListener('click', () => { V.edit = false; drawGrid(); });
  $('.js-grid').addEventListener('click', async e => {
    const b = e.target.closest('.it'); if (!b) return; const it = byId[b.dataset.id].it;
    if (V.edit) {
      try { await pos('', { soldout: { id: it.id, on: !isOut(it) } }); await reloadMenu(); toast(isOut(byId[it.id].it) ? it.name + ' is sold out' : it.name + ' is back', 'good'); } catch (x) { fail(x); }
      return;
    }
    if (isOut(it)) return toast(it.name + ' is sold out. Open More → Sold out to bring it back.');
    const w = later(it); if (w) return toast(it.name + ' is ' + ('served ' + O.whenText(w).replace(/^Every day/, 'every day')).toLowerCase() + '.');
    if (temps(it).length > 1 || it.options) return choose({ id: it.id, temp: temps(it)[0], opt: 0, extras: [], qty: 1, note: '' }, -1);
    add({ id: it.id, temp: temps(it)[0], opt: 0, extras: [], qty: 1, note: '' });
  });
  function add(l) {
    const k = keyOf(l), same = T.lines.find(x => keyOf(x) === k && !x.free);
    if (same) same.qty = Math.min(20, same.qty + l.qty); else T.lines.push(l);
    changed(k);
  }
  /* the choices of one item: hot or iced, the flavour, extras, a note. Used to add an item and to change a line. */
  const NOTES = ['No sugar', 'Less sugar', 'Extra hot', 'Less ice', 'No ice', 'To go'];
  function choose(l, at) {
    const it = byId[l.id].it, d = { ...l, extras: [...(l.extras || [])] }, ex = extrasFor(it), edit = at > -1;
    const draw = () => {
      const u = unitPrice(it, d.temp, d.opt || 0) || 0, each = withVat(happy(it, u).base) + sum(pickExtras(it, d.extras), x => withVat(x.price));
      const img = imgOf(it, d.temp, d.opt);
      el.innerHTML = '<button class="sheet__x" type="button" data-close aria-label="Close"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg></button>' +
        '<div class="opt__head">' + (img ? '<img src="/assets/menu/' + esc(img) + '-s.webp" alt="">' : '') + '<div><h2>' + esc(it.name) + '</h2><p class="ar">' + esc(it.ar || '') + '</p></div></div>' +
        (temps(it).length > 1 ? '<div class="seg seg--big">' + temps(it).map(t => '<button type="button" class="' + (t === d.temp ? 'is-on' : '') + '" data-temp="' + t + '">' + (t === 'iced' ? 'Iced' : 'Hot') + ' <small>' + egp(withVat(happy(it, unitPrice(it, t, d.opt || 0) || 0).base)) + '</small></button>').join('') + '</div>' : '') +
        (it.options ? '<p class="cap">Choose one</p><div class="chipset">' + it.options.map((o, i) => '<button type="button" class="chip chip--big' + (i === (d.opt || 0) ? ' is-on' : '') + '" data-opt="' + i + '">' + esc(o[0]) + '</button>').join('') + '</div>' : '') +
        (ex.length ? '<p class="cap">Extras</p><div class="chipset">' + ex.map(x => '<button type="button" class="chip chip--big' + (d.extras.includes(x.id) ? ' is-on' : '') + '" data-ex="' + esc(x.id) + '">' + esc(x.name) + (x.price ? ' <small>+' + egp(withVat(x.price)) + '</small>' : '') + '</button>').join('') + '</div>' : '') +
        '<p class="cap">Note for the bar</p><input class="input js-note" maxlength="80" value="' + esc(d.note || '') + '" placeholder="e.g. extra hot" autocomplete="off">' +
        '<div class="chipset chipset--sm">' + NOTES.map(n => '<button type="button" class="chip" data-note="' + esc(n) + '">' + esc(n) + '</button>').join('') + '</div>' +
        (edit && canBeFree(d) && (d.free || T.customer.card.free > freeUsed()) ? '<label class="switch"><input type="checkbox" class="js-free"' + (d.free ? ' checked' : '') + '><i></i><span>Free drink from the Refill Card</span></label>' : '') +
        '<div class="opt__foot"><div class="step"><button type="button" data-q="-1" aria-label="Less">−</button><b>' + d.qty + '</b><button type="button" data-q="1" aria-label="More">+</button></div>' +
        (edit ? '<button type="button" class="btn btn--ghost btn--bad js-del">Remove</button>' : '') +
        '<button type="button" class="btn btn--primary btn--big js-ok">' + (edit ? 'Save' : 'Add') + ' · ' + egp(each * d.qty) + '</button></div>';
    };
    sheet('', { cls: 'sheet--opt' }); const el = sheetEl; draw();
    el.addEventListener('input', e => { if (e.target.matches('.js-note')) d.note = e.target.value.slice(0, 80); });
    el.addEventListener('change', e => { if (e.target.matches('.js-free')) d.free = e.target.checked ? 1 : 0; });
    el.addEventListener('click', e => {
      const t = e.target.closest('button'); if (!t || t.dataset.close != null) return;
      if (t.dataset.temp) d.temp = t.dataset.temp; else if (t.dataset.opt) d.opt = +t.dataset.opt;
      else if (t.dataset.ex) d.extras = d.extras.includes(t.dataset.ex) ? d.extras.filter(x => x !== t.dataset.ex) : [...d.extras, t.dataset.ex];
      else if (t.dataset.note) d.note = d.note === t.dataset.note ? '' : t.dataset.note;
      else if (t.dataset.q) d.qty = Math.min(20, Math.max(1, d.qty + +t.dataset.q));
      else if (t.matches('.js-del')) { T.lines.splice(at, 1); closeSheet(); return changed(); }
      else if (t.matches('.js-ok')) {
        d.note = (d.note || '').trim(); d.extras = ex.filter(x => d.extras.includes(x.id)).map(x => x.id); if (d.free) d.free = Math.min(d.free, d.qty);
        if (edit) { T.lines[at] = d; closeSheet(); return changed(keyOf(d)); }
        closeSheet(); return add(d);
      } else return;
      draw();
    });
  }

  /* ---------- the ticket ---------- */
  function drawTicket(flash) {
    const S = D.setup, s = quote(), q = s.q;
    $('.js-type').innerHTML = TYPES.map(([id, name]) => '<button type="button" role="tab" class="' + (T.type === id ? 'is-on' : '') + '" data-type="' + id + '">' + name + '</button>').join('');
    /* who and where */
    const c = T.customer, card = c && c.card, bits = [];
    bits.push('<button type="button" class="pill' + (c ? ' is-set' : '') + '" data-act="customer">' + ICON.user + '<span>' + (c ? esc(c.name || c.phone) + (c.name && c.phone ? ' <small>' + esc(c.phone) + '</small>' : '') : 'Customer') + '</span></button>');
    if (T.type === 'dinein' && S.areas.some(a => a.tables.length)) { const t = tableOf(T.table); bits.push('<button type="button" class="pill' + (t ? ' is-set' : '') + '" data-act="table">' + ICON.table + '<span>' + (t ? 'Table ' + esc(t.name) : 'Table') + '</span></button>'); }
    if (T.type === 'delivery') {
      if (S.sources.length) bits.push('<label class="pill pill--sel' + (T.source ? ' is-set' : '') + '"><select class="js-source" aria-label="Who delivers"><option value="">Our delivery</option>' + S.sources.map(x => '<option value="' + esc(x.id) + '"' + (x.id === T.source ? ' selected' : '') + '>' + esc(x.name) + '</option>').join('') + '</select></label>');
      if (!T.source) bits.push('<button type="button" class="pill' + (T.address ? ' is-set' : '') + '" data-act="address">' + ICON.pin + '<span>' + (T.address ? esc((zoneOf(T.zone) ? zoneOf(T.zone).name + ' · ' : '') + T.address) : 'Address') + '</span></button>');
    }
    if (T.tab) bits.push('<span class="pill pill--tab">' + esc(T.name || 'Open bill') + '</span>');
    let who = '<div class="who__row">' + bits.join('') + '</div>';
    if (card) {
      const dots = Array.from({ length: card.of }, (_, i) => '<i class="' + (i < card.have ? 'is-on' : '') + '"></i>').join(''), left = card.free - freeUsed();
      who += '<div class="stamps"><span class="stamps__dots">' + dots + '</span><span>' + (card.free ? (card.free > 1 ? card.free + ' free drinks' : 'A free drink') + ' on this card' : card.have + ' of ' + card.of + ' stamps') + '</span>' +
        (card.free ? '<button type="button" class="btn btn--sm' + (freeUsed() ? ' is-on' : '') + '" data-act="free">' + (freeUsed() ? 'Free drink used ✓' : 'Use it') + '</button>' : '') + '</div>'; void left;
    } else if (c && c.phone && D.card.on) who += '<div class="stamps stamps--none"><span>No Refill Card on this number.</span><button type="button" class="btn btn--sm" data-act="newcard">Start a card</button></div>';
    $('.js-who').innerHTML = who;
    /* the lines */
    $('.js-lines').innerHTML = T.lines.length ? T.lines.map((l, i) => {
      const x = q.lines[i], sub = subOf(l), amount = x.each * l.qty, was = x.wasEach != null && x.wasEach !== x.each ? x.wasEach * l.qty : null;
      return '<li class="ln' + (flash && keyOf(l) === flash ? ' is-new' : '') + '" data-i="' + i + '"><button type="button" class="ln__main" data-edit><b>' + esc(labelOf(l)) + '</b>' + (sub ? '<small>' + esc(sub) + '</small>' : '') +
        (x.event ? '<em>' + esc(x.event) + '</em>' : '') + (x.free ? '<em class="is-free">' + (x.free > 1 ? x.free + ' free · Refill Card' : 'Free · Refill Card') + '</em>' : '') + '</button>' +
        '<div class="step step--sm"><button type="button" data-d="-1" aria-label="One less">' + (l.qty === 1 ? ICON.bin : '−') + '</button><b>' + l.qty + '</b><button type="button" data-d="1" aria-label="One more">+</button></div>' +
        '<span class="ln__sum">' + (was != null ? '<s>' + egp(was) + '</s>' : '') + egp(amount) + '</span></li>';
    }).join('') : '<li class="lines__empty">' + ICON.cup + '<b>New order</b><span>Tap an item to add it.</span></li>';
    /* what can be done to it */
    const d = T.discount;
    $('.js-acts').innerHTML =
      '<button type="button" class="act' + (d || T.coupon ? ' is-set' : '') + '" data-act="discount">' + ICON.tag + '<span>' + (d ? esc(d.name) : T.coupon ? esc(T.coupon.code) : 'Discount') + '</span></button>' +
      '<button type="button" class="act' + (T.note ? ' is-set' : '') + '" data-act="note">' + ICON.note + '<span>' + (T.note ? esc(T.note) : 'Note') + '</span></button>' +
      (T.tab && T.lines.reduce((n, l) => n + l.qty, 0) > 1 ? '<button type="button" class="act" data-act="split">' + ICON.split + '<span>Split</span></button>' : '') +
      (T.lines.length ? '<button type="button" class="act" data-act="bill">' + ICON.print + '<span>Bill</span></button>' : '') +
      (T.lines.length || T.tab || c ? '<button type="button" class="act act--bad" data-act="clear" aria-label="' + (T.tab ? 'Cancel this bill' : 'Clear the order') + '">' + ICON.bin + '</button>' : '');
    /* the sum */
    let rows = '';
    if (q.discounts.length || s.charges.length) rows += '<div><dt>Items</dt><dd>' + egp(q.gross) + '</dd></div>';
    q.discounts.forEach(x => { rows += '<div class="is-off"><dt>' + esc(x.name) + '</dt><dd>−' + egp(x.amount) + '</dd></div>'; });
    s.charges.forEach(x => { rows += '<div><dt>' + esc(x.name) + '</dt><dd>' + egp(x.amount) + '</dd></div>'; });
    if (T.coupon && q.couponNote) rows += '<div class="is-note"><dt>' + esc(q.couponNote) + '</dt><dd></dd></div>';
    rows += '<div class="sums__total"><dt>Total <small>' + (VAT ? 'with ' + VAT + '% VAT' : '') + '</small></dt><dd>' + egp(s.total) + ' <small>EGP</small></dd></div>';
    $('.js-sums').innerHTML = rows;
    $('.js-charge-total').textContent = egp(s.total) + ' EGP';
    $('.js-charge').disabled = !T.lines.length; $('.js-keep').disabled = !T.lines.length;
    $('.js-keep').textContent = T.tab ? 'Save' : 'Keep';
    const peek = $('.js-peek'); peek.hidden = !T.lines.length; $('.js-peek-n').textContent = s.count + (s.count === 1 ? ' item' : ' items'); $('.js-peek-total').textContent = egp(s.total) + ' EGP';
  }
  const tableOf = id => { for (const a of D.setup.areas) for (const t of a.tables) if (t.id === id) return t; return null; };
  const zoneOf = id => D.setup.zones.find(z => z.id === id) || null;
  function changed(flash) {
    T.lines.forEach(l => { if (l.free && !canBeFree(l)) l.free = 0; });
    keep(); drawTicket(flash); drawGrid();
    if (flash) { const el = $('.ln.is-new'); if (el) el.scrollIntoView({ block: 'nearest' }); }
  }
  function reset() { T = blank(); keep(); drawTicket(); drawGrid(); document.body.classList.remove('show-ticket'); }
  $('.js-type').addEventListener('click', e => { const b = e.target.closest('[data-type]'); if (!b) return; T.type = b.dataset.type; if (T.type !== 'dinein') T.table = ''; if (T.type !== 'delivery') { T.source = ''; } changed(); if (T.type === 'dinein' && !T.table && D.setup.areas.some(a => a.tables.length)) openTables(); });
  $('.js-lines').addEventListener('click', e => {
    const li = e.target.closest('.ln'); if (!li) return; const i = +li.dataset.i, l = T.lines[i], d = e.target.closest('[data-d]');
    if (d) { l.qty += +d.dataset.d; if (l.qty < 1) T.lines.splice(i, 1); else { l.qty = Math.min(20, l.qty); if (l.free > l.qty) l.free = l.qty; } return changed(); }
    if (e.target.closest('[data-edit]')) choose(l, i);
  });
  $('.js-who').addEventListener('change', e => { if (e.target.matches('.js-source')) { T.source = e.target.value; changed(); } });
  const ACT = {
    customer: () => openCustomer(), table: () => openTables(), address: () => openAddress(), discount: () => openDiscount(), note: () => openNote(), split: () => openSplit(), bill: () => printBill(),
    clear: () => clearOrder(), newcard: () => startCard(), free: () => useFree(),
  };
  $('.js-ticket').addEventListener('click', e => { const b = e.target.closest('[data-act]'); if (b && ACT[b.dataset.act]) ACT[b.dataset.act](); });
  $('.js-peek').addEventListener('click', () => document.body.classList.add('show-ticket'));
  $('.js-ticket-close').addEventListener('click', () => document.body.classList.remove('show-ticket'));
  function useFree() {
    if (freeUsed()) { T.lines.forEach(l => { l.free = 0; }); return changed(); }
    const ok = T.lines.map((l, i) => [l, i]).filter(([l]) => canBeFree(l)).sort((a, b) => unitPrice(byId[b[0].id].it, b[0].temp, b[0].opt || 0) - unitPrice(byId[a[0].id].it, a[0].temp, a[0].opt || 0));
    if (!ok.length) return toast(D.card.rewardMax ? 'Add a drink up to ' + D.card.rewardMax + ' EGP first: that is the free one.' : 'Add the drink first, then use the free drink.');
    ok[0][0].free = 1; changed(keyOf(ok[0][0]));
  }
  function clearOrder() {
    if (!T.tab) { if (T.lines.length > 2 && !confirm('Clear this order?')) return; return reset(); }
    const el = sheet('<h2>Cancel this bill?</h2><p class="lede">“' + esc(T.name || 'Open bill') + '” is taken off the open bills. Nothing was paid.</p><label class="field"><span>Why (optional)</span><input class="input js-why" maxlength="80" data-focus></label>' +
      '<div class="row"><button class="btn btn--ghost" type="button" data-close>Keep it</button><button class="btn btn--bad js-ok" type="button">Cancel the bill</button></div>', { cls: 'sheet--narrow' });
    $('.js-ok', el).addEventListener('click', async () => { try { const r = await pos('', { tabClose: { id: T.tab, reason: $('.js-why', el).value } }); D.tabs = r.tabs; closeSheet(); reset(); drawTop(); toast('Bill cancelled'); } catch (x) { fail(x); } });
  }
  function openNote() {
    const el = sheet('<h2>Note on the order</h2><textarea class="input js-t" rows="3" maxlength="240" data-focus placeholder="Anything the bar should know">' + esc(T.note) + '</textarea><button class="btn btn--primary btn--big js-ok" type="button">Save</button>', { cls: 'sheet--narrow' });
    $('.js-ok', el).addEventListener('click', () => { T.note = $('.js-t', el).value.trim().slice(0, 240); closeSheet(); changed(); });
  }
  function openAddress() {
    const zones = D.setup.zones.filter(z => z.on);
    const el = sheet('<h2>Delivery</h2>' + (zones.length ? '<p class="cap">Zone</p><div class="chipset">' + zones.map(z => '<button type="button" class="chip chip--big' + (z.id === T.zone ? ' is-on' : '') + '" data-z="' + esc(z.id) + '">' + esc(z.name) + ' <small>' + (z.fee ? '+' + egp(z.fee) : 'free') + '</small></button>').join('') + '</div>' : '') +
      '<label class="field"><span>Address</span><textarea class="input js-t" rows="3" maxlength="160" data-focus placeholder="Building, street, a landmark">' + esc(T.address) + '</textarea></label><button class="btn btn--primary btn--big js-ok" type="button">Save</button>', { cls: 'sheet--narrow' });
    let z = T.zone;
    el.addEventListener('click', e => { const b = e.target.closest('[data-z]'); if (b) { z = b.dataset.z; $$('[data-z]', el).forEach(x => x.classList.toggle('is-on', x === b)); } else if (e.target.closest('.js-ok')) { T.zone = z; T.address = $('.js-t', el).value.trim().slice(0, 160); closeSheet(); changed(); } });
  }

  /* ---------- the customer and their Refill Card ---------- */
  function openCustomer() {
    const c = T.customer || {};
    const el = sheet('<h2>Customer</h2><div class="two"><label class="field"><span>Mobile number</span><input class="input js-ph" inputmode="tel" autocomplete="off" maxlength="16" value="' + esc(c.phone || '') + '" placeholder="01xxxxxxxxx" data-focus></label>' +
      '<label class="field"><span>Name</span><input class="input js-nm" autocomplete="off" maxlength="60" value="' + esc(c.name || '') + '"></label></div><div class="found js-found"></div>' +
      '<div class="row">' + (T.customer ? '<button class="btn btn--ghost js-none" type="button">Take off the order</button>' : '') + '<button class="btn btn--primary js-ok" type="button">Use for this order</button></div>', { cls: 'sheet--mid' });
    let t = null, list = [];
    const find = () => { clearTimeout(t); t = setTimeout(async () => {
      const q = ($('.js-ph', el).value.replace(/\D/g, '').length >= 4 ? $('.js-ph', el).value : $('.js-nm', el).value).trim(); if (q.length < 3) { $('.js-found', el).innerHTML = ''; return; }
      try { list = (await pos('view=people&q=' + encodeURIComponent(q))).people; } catch (x) { return; }
      if (!sheetEl || sheetEl !== el) return;
      $('.js-found', el).innerHTML = list.map((p, i) => '<button type="button" class="person" data-p="' + i + '"><b>' + esc(p.name || 'No name') + '</b><span>' + esc(p.phone) + '</span><small>' + (p.orders ? p.orders + (p.orders === 1 ? ' order' : ' orders') + ' · ' + egp(p.spent) + ' EGP' : 'No orders yet') +
        (p.usual && p.usual.length ? ' · usually ' + esc(p.usual.join(', ')) : '') + '</small>' + (p.card ? '<em>' + (p.card.free ? 'Free drink ready' : p.card.have + '/' + p.card.of + ' stamps') + '</em>' : '') + (p.blocked ? '<em class="is-bad">Flagged</em>' : '') + (p.note ? '<small class="person__note">' + esc(p.note) + '</small>' : '') + '</button>').join('');
    }, 220); };
    el.addEventListener('input', find); if (c.phone) find();
    el.addEventListener('click', async e => {
      const p = e.target.closest('[data-p]');
      if (p) { const x = list[+p.dataset.p]; T.customer = { name: x.name, phone: x.phone, card: x.card }; closeSheet(); return changed(); }
      if (e.target.closest('.js-none')) { T.customer = null; closeSheet(); return changed(); }
      if (e.target.closest('.js-ok')) {
        const raw = $('.js-ph', el).value.trim(), ph = phoneOf(raw), nm = $('.js-nm', el).value.trim().slice(0, 60);
        if (raw && !ph) return toast('That mobile number does not look right. It should be like 01xxxxxxxxx.', 'bad');
        if (!ph && !nm) return toast('Type a mobile number or a name.', 'bad');
        const known = list.find(x => x.phone === ph); T.customer = { name: nm || (known ? known.name : ''), phone: ph, card: known ? known.card : null };
        if (ph && !known) { try { const r = (await pos('view=people&q=' + ph)).people.find(x => x.phone === ph); if (r) { T.customer.card = r.card; if (!nm) T.customer.name = r.name; } } catch (x) { /* the card shows after the sale */ } }
        closeSheet(); changed();
      }
    });
  }
  async function startCard() {
    const c = T.customer; if (!c || !c.phone) return;
    if (!c.name || c.name.length < 2) return toast('Add the customer’s first name first.', 'bad');
    try { const r = await pos('', { card: { name: c.name, phone: c.phone } }); c.card = r.card; changed(); toast('Refill Card started for ' + c.name, 'good'); } catch (x) { fail(x); }
  }

  /* ---------- discounts and codes ---------- */
  function openDiscount() {
    const d = T.discount, list = D.discounts || [];
    let mode = d && d.id === 'open' ? d.mode : 'percent', v = d && d.id === 'open' ? String(d.value) : '';
    const el = sheet('<h2>Discount</h2>' +
      (list.length ? '<p class="cap">From the list</p><div class="chipset">' + list.map(x => '<button type="button" class="chip chip--big' + (d && d.id === x.id ? ' is-on' : '') + '" data-pre="' + esc(x.id) + '">' + esc(x.name) + ' <small>' + (x.mode === 'percent' ? x.value + '%' : egp(x.value) + ' EGP') + '</small></button>').join('') + '</div>' : '') +
      (D.can.discount ? '<p class="cap">Another discount</p><div class="open"><div class="seg"><button type="button" data-m="percent" class="' + (mode === 'percent' ? 'is-on' : '') + '">%</button><button type="button" data-m="amount" class="' + (mode === 'amount' ? 'is-on' : '') + '">EGP</button></div>' +
        '<input class="input js-v" inputmode="decimal" placeholder="0" value="' + esc(v) + '" aria-label="How much"><input class="input js-why" maxlength="40" placeholder="Why? e.g. friend of the house" value="' + esc(d && d.id === 'open' ? d.name : '') + '" aria-label="Why"><button type="button" class="btn js-open">Apply</button></div>'
        : (list.length ? '' : '<p class="lede">There are no discounts in the list yet. A manager adds them in the admin panel, under Offers → Till discounts.</p>')) +
      '<p class="cap">A code</p><div class="open open--code"><input class="input js-code" maxlength="20" autocapitalize="characters" autocomplete="off" placeholder="e.g. WELCOME10" value="' + esc(T.coupon ? T.coupon.code : '') + '"><button type="button" class="btn js-apply">Check</button></div>' +
      (d || T.coupon ? '<button type="button" class="btn btn--ghost btn--bad js-none">Take the discount off</button>' : ''), { cls: 'sheet--mid' });
    el.addEventListener('click', async e => {
      const pre = e.target.closest('[data-pre]'), m = e.target.closest('[data-m]');
      if (pre) { const x = list.find(k => k.id === pre.dataset.pre); T.discount = d && d.id === x.id ? null : { id: x.id, name: x.name, mode: x.mode, value: x.value }; closeSheet(); return changed(); }
      if (m) { mode = m.dataset.m; $$('[data-m]', el).forEach(b => b.classList.toggle('is-on', b === m)); return; }
      if (e.target.closest('.js-open')) {
        const val = +$('.js-v', el).value, why = $('.js-why', el).value.trim();
        if (!(val > 0) || (mode === 'percent' && val > 100)) return toast('Type the discount: a percentage up to 100, or an amount in pounds.', 'bad');
        if (why.length < 2) return toast('Say why the discount is given.', 'bad');
        T.discount = { id: 'open', name: why, mode, value: val }; closeSheet(); return changed();
      }
      if (e.target.closest('.js-apply')) {
        const code = $('.js-code', el).value.trim(); if (!code) { T.coupon = null; closeSheet(); return changed(); }
        try { const r = await pos('view=coupon&code=' + encodeURIComponent(code) + '&phone=' + encodeURIComponent((T.customer && T.customer.phone) || '')); T.coupon = r.coupon; closeSheet(); changed(); const n = quote().q.couponNote; toast(n || 'Code ' + r.coupon.code + ' is on the order', n ? '' : 'good'); } catch (x) { fail(x); }
        return;
      }
      if (e.target.closest('.js-none')) { T.discount = null; T.coupon = null; closeSheet(); changed(); }
    });
  }

  /* ---------- tables and open bills ---------- */
  const tabFor = () => ({ id: T.tab || undefined, rev: T.rev, name: T.name, type: T.type, table: T.type === 'dinein' ? T.table : '', customer: T.customer ? { name: T.customer.name, phone: T.customer.phone } : null, address: T.address, zone: T.zone, source: T.source, note: T.note,
    coupon: T.coupon ? T.coupon.code : '', discount: T.discount, lines: T.lines, total: quote().total });
  async function keepBill(quiet) {
    if (!T.lines.length) return false;
    try { const r = await pos('', { tab: tabFor() }); D.tabs = r.tabs; if (!quiet) toast((T.tab ? 'Saved: ' : 'Kept: ') + r.tab.name, 'good'); reset(); drawTop(); return true; }
    catch (x) { if (x.status === 409) { await sync(); if (T.tab && !D.tabs.some(t => t.id === T.tab)) { T.tab = null; T.rev = 0; keep(); } } fail(x); return false; }
  }
  $('.js-keep').addEventListener('click', () => keepBill());
  async function loadTab(t) {
    if (T.lines.length && T.tab !== t.id && !(await keepBill(true))) return;
    const c = t.customer && (t.customer.name || t.customer.phone) ? { name: t.customer.name, phone: t.customer.phone, card: null } : null;
    T = { ...blank(), tab: t.id, rev: t.rev, name: t.name, type: t.type, table: t.table, customer: c, address: t.address, zone: t.zone, source: t.source, note: t.note, discount: t.discount && t.discount.value ? t.discount : null, lines: JSON.parse(JSON.stringify(t.lines)) };
    tidy(); closeSheet(); changed(); document.body.classList.add('show-ticket');
    if (c && c.phone) pos('view=people&q=' + c.phone).then(r => { const p = r.people.find(x => x.phone === c.phone); if (p && T.customer === c) { c.card = p.card; changed(); } }).catch(() => {});
    if (t.coupon) pos('view=coupon&code=' + encodeURIComponent(t.coupon) + '&phone=' + encodeURIComponent((c && c.phone) || '')).then(r => { if (T.tab === t.id) { T.coupon = r.coupon; changed(); } }).catch(() => {});
  }
  const ago = t => { const m = Math.max(0, Math.round((Date.now() + skew - new Date(t)) / 60000)); return m < 60 ? m + ' min' : Math.floor(m / 60) + ' h ' + (m % 60) + ' min'; };
  function openTables() {
    const S = D.setup; let area = LS.get('refill-till-area', '') || (S.areas[0] && S.areas[0].id);
    if (!S.areas.some(a => a.id === area)) area = S.areas[0] && S.areas[0].id;
    const draw = () => {
      const a = S.areas.find(x => x.id === area);
      el.querySelector('.js-body').innerHTML = (S.areas.length > 1 ? '<div class="seg">' + S.areas.map(x => '<button type="button" data-area="' + esc(x.id) + '" class="' + (x.id === area ? 'is-on' : '') + '">' + esc(x.name) + '</button>').join('') + '</div>' : '') +
        '<div class="floor">' + a.tables.map(t => { const tabs = D.tabs.filter(x => x.table === t.id), mine = T.table === t.id && !T.tab;
          return '<button type="button" class="tbl' + (tabs.length ? ' is-busy' : '') + (mine || (T.tab && tabs.some(x => x.id === T.tab)) ? ' is-mine' : '') + '" data-t="' + esc(t.id) + '"><b>' + esc(t.name) + '</b>' +
            (tabs.length ? '<span>' + egp(sum(tabs, x => x.total)) + ' EGP</span><small>' + ago(tabs[0].createdAt) + (tabs.length > 1 ? ' · ' + tabs.length + ' bills' : '') + '</small>' : '<small>' + t.seats + ' seats</small>') + '</button>'; }).join('') + '</div>';
    };
    const el = sheet('<h2>Tables</h2><p class="lede">Tap a free table to seat this order there. Tap a busy table to open its bill.</p><div class="js-body"></div>', { cls: 'sheet--wide' }); draw();
    el.addEventListener('click', e => {
      const a = e.target.closest('[data-area]'), b = e.target.closest('[data-t]');
      if (a) { area = a.dataset.area; LS.set('refill-till-area', area); return draw(); }
      if (!b) return; const tabs = D.tabs.filter(x => x.table === b.dataset.t);
      if (tabs.length === 1 && tabs[0].id !== T.tab) return loadTab(tabs[0]);
      if (tabs.length > 1) { closeSheet(); return openBills(b.dataset.t); }
      if (tabs.length === 1) return closeSheet();
      T.type = 'dinein'; T.table = b.dataset.t; if (T.tab) T.name = ''; closeSheet(); changed(); toast('Table ' + tableOf(T.table).name);
    });
  }
  function openBills(table) {
    const list = D.tabs.filter(t => !table || t.table === table).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    const el = sheet('<h2>' + (table ? 'Table ' + esc(tableOf(table).name) : 'Open bills') + '</h2>' + (list.length ? '<div class="bills">' + list.map(t => '<button type="button" class="bill' + (t.id === T.tab ? ' is-mine' : '') + '" data-b="' + esc(t.id) + '"><b>' + esc(t.name) + '</b><span>' + egp(t.total) + ' EGP</span><small>' +
      t.lines.reduce((n, l) => n + l.qty, 0) + ' items · ' + ago(t.createdAt) + ' · ' + esc(t.lastBy || t.by) + '</small></button>').join('') + '</div>'
      : '<p class="empty">No open bills. “Keep” parks an order here until it is paid: for a table, or a customer who is still choosing.</p>'), { cls: 'sheet--mid' });
    el.addEventListener('click', e => { const b = e.target.closest('[data-b]'); if (b) loadTab(D.tabs.find(t => t.id === b.dataset.b)); });
  }
  /* split a bill: some items move to a bill of their own, on the same table */
  function openSplit() {
    const move = T.lines.map(() => 0);
    const draw = () => { $('.js-rows', el).innerHTML = T.lines.map((l, i) => '<li><span><b>' + esc(labelOf(l)) + '</b><small>' + esc(subOf(l)) + '</small></span><div class="step step--sm"><button type="button" data-m="-1" data-i="' + i + '">−</button><b>' + move[i] + ' <small>of ' + l.qty + '</small></b><button type="button" data-m="1" data-i="' + i + '">+</button></div></li>').join('');
      $('.js-ok', el).disabled = !move.some(n => n) || move.every((n, i) => n === T.lines[i].qty); };
    const el = sheet('<h2>Split the bill</h2><p class="lede">Choose what moves to a new bill. The rest stays on “' + esc(T.name || 'this bill') + '”.</p><ul class="split js-rows"></ul><button class="btn btn--primary btn--big js-ok" type="button">Move to a new bill</button>', { cls: 'sheet--mid' }); draw();
    el.addEventListener('click', async e => {
      const b = e.target.closest('[data-m]');
      if (b) { const i = +b.dataset.i; move[i] = Math.min(T.lines[i].qty, Math.max(0, move[i] + +b.dataset.m)); return draw(); }
      if (!e.target.closest('.js-ok')) return;
      const out = [], stay = []; T.lines.forEach((l, i) => { if (move[i]) out.push({ ...l, qty: move[i], free: 0 }); if (l.qty - move[i] > 0) stay.push({ ...l, qty: l.qty - move[i], free: Math.min(l.free || 0, l.qty - move[i]) }); });
      const all = T.lines; T.lines = stay;
      try {
        let r = await pos('', { tab: tabFor() }); const base = r.tab;
        T = { ...blank(), type: base.type, table: base.table, lines: out, name: base.name + ' · 2' }; r = await pos('', { tab: { ...tabFor(), name: T.name } });
        D.tabs = r.tabs; T.tab = r.tab.id; T.rev = r.tab.rev; T.name = r.tab.name; closeSheet(); changed(); drawTop(); toast('New bill: ' + r.tab.name, 'good');
      } catch (x) { T.lines = all; fail(x); await sync(); }
    });
  }

  /* ---------- paying ---------- */
  let P = null;
  function openCharge() {
    if (!T.lines.length) return;
    const S = D.setup;
    if (S.shift && !D.shift) return openShift('A sale needs an open shift. Count the cash in the drawer to start.');
    if (T.type === 'delivery' && !T.source) {
      if (!T.customer || !T.customer.phone || (T.customer.name || '').length < 2) { toast('A delivery needs the customer’s name and mobile number.', 'bad'); return openCustomer(); }
      if (T.address.length < 5 || (S.zones.some(z => z.on) && !zoneOf(T.zone))) { toast('Add the delivery zone and the address.', 'bad'); return openAddress(); }
      const z = zoneOf(T.zone), s = quote(); if (z && z.min && s.q.total < z.min) return toast('Delivery to ' + z.name + ' starts at ' + egp(z.min) + ' EGP.', 'bad');
    }
    P = { tip: 0, pays: [], entry: '', busy: false, app: T.type === 'delivery' && T.source ? S.sources.find(x => x.id === T.source) : null };
    if (P.app && !P.app.paid) P.app = null;
    sheet('', { cls: 'sheet--pay', onClose: () => { P = null; } }); drawCharge();
  }
  $('.js-charge').addEventListener('click', openCharge);
  function drawCharge() {
    const S = D.setup, s = quote(), due = r2(s.total + P.tip), paid = sum(P.pays, p => p.amount), left = r2(due - paid), change = sum(P.pays, p => p.change || 0), el = sheetEl;
    const near = n => [10, 50, 100, 200, 500].map(k => Math.ceil(n / k) * k).concat(S.quick).filter(v => v > n);
    const quick = left > 0 ? [...new Set(near(left))].sort((a, b) => a - b).slice(0, 4) : [];
    const tips = S.tips && !P.app ? '<div class="tips"><span>Tip</span>' + [0, 5, 10, 20].map(n => '<button type="button" class="chip' + (P.tip === n ? ' is-on' : '') + '" data-tip="' + n + '">' + (n ? n : 'None') + '</button>').join('') + '<button type="button" class="chip' + (![0, 5, 10, 20].includes(P.tip) ? ' is-on' : '') + '" data-tip="x">' + (![0, 5, 10, 20].includes(P.tip) ? egp(P.tip) : 'Other') + '</button></div>' : '';
    el.innerHTML = '<button class="sheet__x" type="button" data-close aria-label="Close"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg></button>' +
      '<div class="pay"><div class="pay__left"><p class="cap">' + (T.tab ? esc(T.name) : TYPES.find(x => x[0] === T.type)[1]) + (T.customer && T.customer.name ? ' · ' + esc(T.customer.name) : '') + '</p>' +
      '<p class="pay__due"><small>To pay</small><b>' + egp(due) + '</b><i>EGP</i></p>' +
      '<dl class="sums sums--pay">' + (s.q.discounts.length || s.charges.length ? '<div><dt>Items</dt><dd>' + egp(s.q.gross) + '</dd></div>' : '') + s.q.discounts.map(x => '<div class="is-off"><dt>' + esc(x.name) + '</dt><dd>−' + egp(x.amount) + '</dd></div>').join('') +
      s.charges.map(x => '<div><dt>' + esc(x.name) + '</dt><dd>' + egp(x.amount) + '</dd></div>').join('') + (P.tip ? '<div><dt>Tip</dt><dd>' + egp(P.tip) + '</dd></div>' : '') + '</dl>' + tips +
      (P.pays.length ? '<ul class="paid">' + P.pays.map((p, i) => '<li><span>' + esc(p.name) + (p.code ? ' <small>' + esc(p.code) + '</small>' : '') + (p.tendered != null && p.tendered !== p.amount ? ' <small>given ' + egp(p.tendered) + '</small>' : '') + '</span><b>' + egp(p.amount) + '</b><button type="button" data-rm="' + i + '" aria-label="Take off">×</button></li>').join('') + '</ul>' : '') +
      (P.app ? '<p class="pay__state is-done">' + ICON.check + '<span>Paid to ' + esc(P.app.name) + '</span></p><label class="field"><span>' + esc(P.app.name) + ' order number (optional)</span><input class="input js-ref" maxlength="40" value="' + esc(T.ref) + '"></label>'
        : due === 0 ? '<p class="pay__state is-done">' + ICON.check + '<span>Nothing to pay</span></p>'
        : left > 0 ? '<p class="pay__state"><span>' + (paid ? 'Still to pay' : 'Choose how it is paid') + '</span>' + (paid ? '<b>' + egp(left) + '</b>' : '') + '</p>'
        : '<p class="pay__state is-done">' + ICON.check + '<span>' + (change ? 'Change due' : 'Paid in full') + '</span>' + (change ? '<b>' + egp(change) + '</b>' : '') + '</p>') +
      '<button type="button" class="btn btn--primary btn--big js-done"' + ((left > 0 && !P.app) || P.busy ? ' disabled' : '') + '>' + (P.busy ? 'Sending…' : 'Complete the sale') + '</button></div>' +
      (!P.app && left > 0 ? '<div class="pay__right"><div class="amount amount--entry"><span>' + (P.entry ? 'Amount' : 'Amount · all of it') + '</span><b>' + (P.entry || egp(left)) + '</b><i>EGP</i></div>' +
        '<div class="quick"><button type="button" data-q="">Exact</button>' + quick.map(n => '<button type="button" data-q="' + n + '">' + egp(n) + '</button>').join('') + '</div>' + padHtml() +
        '<div class="methods">' + S.methods.map(m => '<button type="button" class="method method--' + m.kind + '" data-m="' + esc(m.id) + '">' + esc(m.name) + '</button>').join('') + '</div></div>' : '') + '</div>';
  }
  $('.js-veil').addEventListener('click', async e => {
    if (!P || !sheetEl || !sheetEl.classList.contains('sheet--pay')) return;
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.pad) { P.entry = padPress(P.entry, b.dataset.pad); return drawCharge(); }
    if (b.dataset.q != null) { P.entry = b.dataset.q; return drawCharge(); }
    if (b.dataset.rm) { P.pays.splice(+b.dataset.rm, 1); return drawCharge(); }
    if (b.dataset.tip) {
      if (b.dataset.tip !== 'x') { P.tip = +b.dataset.tip; P.pays = []; return drawCharge(); }
      const back = P; return askAmount({ title: 'Tip', label: 'Tip', value: back.tip || '', button: 'Add the tip', onOk: v => { if (!(v >= 0 && v <= 5000)) throw new Error('That tip does not look right.'); P = back; P.tip = r2(v); P.pays = []; sheet('', { cls: 'sheet--pay', onClose: () => { P = null; } }); drawCharge(); } });
    }
    if (b.dataset.m) return addPay(D.setup.methods.find(m => m.id === b.dataset.m));
    if (b.matches('.js-done')) return finish();
  });
  async function addPay(m) {
    const s = quote(), left = r2(s.total + P.tip - sum(P.pays, p => p.amount)), a = P.entry ? r2(+P.entry) : left;
    if (!(a > 0)) return toast('Type the amount first.', 'bad');
    if (m.kind === 'cash') { const amount = Math.min(a, left); P.pays.push({ method: m.id, name: m.name, amount, tendered: a, change: r2(a - amount) }); }
    else if (m.kind === 'gift') {
      const code = prompt('Gift card code (RG-XXXX-XXXX)'); if (!code) return;
      try { const g = (await pos('view=gift&code=' + encodeURIComponent(code))).gift; if (g.problem) throw new Error(g.problem); const used = sum(P.pays.filter(p => p.code === g.code), p => p.amount), can = r2(g.balance - used); if (!(can > 0)) throw new Error('This gift card is empty.');
        const amount = Math.min(a, left, can); P.pays.push({ method: 'gift', name: 'Gift card', amount, code: g.code }); if (can < Math.min(a, left)) toast('The card had ' + egp(can) + ' EGP. ' + egp(r2(left - amount)) + ' EGP is still to pay.'); }
      catch (x) { return fail(x); }
    } else { if (a > left + 0.005) return toast('That is more than what is left to pay (' + egp(left) + ' EGP).', 'bad'); P.pays.push({ method: m.id, name: m.name, amount: a }); }
    P.entry = ''; if (P) drawCharge();
  }
  async function finish() {
    if (P.busy) return; const s = quote(), ref = $('.js-ref', sheetEl); if (ref) T.ref = ref.value.trim();
    P.busy = true; drawCharge();
    const body = { uid: T.uid, type: T.type, table: T.type === 'dinein' ? T.table : '', tab: T.tab || '', customer: T.customer ? { name: T.customer.name, phone: T.customer.phone } : null, address: T.address, zone: T.zone, source: T.type === 'delivery' ? T.source : '', ref: T.ref, note: T.note,
      lines: T.lines.map(l => ({ id: l.id, temp: l.temp, opt: l.opt || 0, qty: l.qty, extras: l.extras || [], note: l.note || '', free: l.free || 0 })), coupon: T.coupon ? T.coupon.code : '',
      discount: T.discount ? (T.discount.id !== 'open' ? { id: T.discount.id } : { mode: T.discount.mode, value: T.discount.value, name: T.discount.name }) : null,
      tip: P.tip, expect: s.total, payments: P.pays.map(p => ({ method: p.method, amount: p.amount, tendered: p.tendered, code: p.code })) };
    try {
      const r = await pos('', { sale: body });
      if (r.stale) { live(r); P.busy = false; P.pays = []; changed(); drawCharge(); return toast(r.error, 'bad'); }
      const o = r.order; D.tabs = D.tabs.filter(t => t.id !== T.tab); P = null; reset(); drawTop(); done(o); sync();
    } catch (x) {
      if (P) { P.busy = false; drawCharge(); }
      fail(x.offline ? Object.assign(x, { message: 'No connection. The sale is not lost: tap “Complete the sale” again when the Wi-Fi is back.' }) : x);
      if (x.data && x.data.shift) { closeSheet(); openShift(x.message); }
    }
  }
  function done(o) {
    const st = o.stamps, wa = o.phone ? '<button type="button" class="btn js-wa">WhatsApp</button>' : '';
    const el = sheet('<div class="done"><span class="done__tick">' + ICON.check + '</span><h2>Order #' + esc(o.no) + '</h2><p class="lede">' + egp(o.total) + ' EGP · ' + esc(o.payments.map(p => p.name).join(' + ') || 'nothing to pay') + '</p>' +
      (o.change ? '<p class="done__change"><small>Change due</small><b>' + egp(o.change) + '</b><i>EGP</i></p>' : '') +
      (st ? '<p class="done__card">' + esc(st.name) + ' · ' + (st.added ? '+' + st.added + (st.added === 1 ? ' stamp' : ' stamps') + ' · ' : '') + (st.free ? (st.free > 1 ? st.free + ' free drinks ready' : 'a free drink is ready') : st.have + ' of ' + st.of + ' stamps') + '</p>' : '') +
      '<div class="row"><button type="button" class="btn js-print-r">' + ICON.print + 'Receipt</button>' + wa + '<button type="button" class="btn btn--primary js-new" data-focus>New order</button></div></div>', { cls: 'sheet--narrow' });
    $('.js-print-r', el).addEventListener('click', () => print(receiptHtml(o)));
    if (o.phone) $('.js-wa', el).addEventListener('click', () => whatsapp(o));
    $('.js-new', el).addEventListener('click', closeSheet);
    if (LS.get('refill-till-autoprint', false)) setTimeout(() => print(receiptHtml(o)), 250);
  }

  /* ---------- receipts ---------- */
  function receiptHtml(o, bill) {
    const R = D.setup.receipt, where = o.type === 'dinein' ? 'Dine in' + (o.table ? ' · Table ' + o.table : '') : o.type === 'delivery' ? 'Delivery' + (o.source ? ' · ' + o.source : '') : 'Takeaway';
    return '<div class="rc"><h1>' + esc(R.title) + '</h1>' + R.lines.map(l => '<p>' + esc(l) + '</p>').join('') + (R.phone ? '<p>' + esc(R.phone) + '</p>' : '') + (R.tax ? '<p>Tax registration ' + esc(R.tax) + '</p>' : '') +
      '<hr>' + (bill ? '<h2>BILL · NOT PAID</h2>' : '<h2>#' + esc(o.no) + '</h2>') + '<p>' + esc(dayTime(o.at || Date.now() + skew)) + (o.by ? ' · ' + esc(o.by) : '') + '</p><p>' + esc(where) + '</p>' +
      (o.name ? '<p>' + esc(o.name) + (o.phone ? ' · ' + esc(o.phone) : '') + '</p>' : '') + (o.address ? '<p>' + esc((o.zone ? o.zone + ' · ' : '') + o.address) + '</p>' : '') + (o.ref ? '<p>Ref ' + esc(o.ref) + '</p>' : '') +
      (o.refund ? '<h2>REFUNDED</h2>' + (o.refund.reason ? '<p>' + esc(o.refund.reason) + '</p>' : '') : '') + '<hr><table>' +
      o.items.map(l => '<tr><td>' + l.qty + ' ×</td><td>' + esc(l.label) + (l.free ? '<br><small>' + (l.free > 1 ? l.free + ' free' : 'free') + ' · Refill Card</small>' : '') + (l.event ? '<br><small>' + esc(l.event) + '</small>' : '') + '</td><td>' + egp(l.each * l.qty) + '</td></tr>').join('') + '</table><hr><table class="rc__sum">' +
      (o.discounts.length || o.charges.length ? '<tr><td>Items</td><td>' + egp(o.gross) + '</td></tr>' : '') + o.discounts.map(d => '<tr><td>' + esc(d.name) + '</td><td>−' + egp(d.amount) + '</td></tr>').join('') + o.charges.map(c => '<tr><td>' + esc(c.name) + '</td><td>' + egp(c.amount) + '</td></tr>').join('') +
      '<tr class="rc__total"><td>TOTAL</td><td>' + egp(o.total) + ' EGP</td></tr>' + (o.vatRate ? '<tr><td>Includes ' + o.vatRate + '% VAT</td><td>' + egp(o.vat) + '</td></tr>' : '') + (o.tip ? '<tr><td>Tip</td><td>' + egp(o.tip) + '</td></tr>' : '') +
      (o.payments || []).map(p => '<tr><td>' + esc(p.name) + (p.code ? ' ' + esc(p.code) : '') + (p.tendered != null && p.tendered !== p.amount ? ' (given ' + egp(p.tendered) + ')' : '') + '</td><td>' + egp(p.amount) + '</td></tr>').join('') + (o.change ? '<tr><td>Change due</td><td>' + egp(o.change) + '</td></tr>' : '') + '</table>' +
      (o.stamps && !bill ? '<hr><p>Refill Card · ' + (o.stamps.free ? (o.stamps.free > 1 ? o.stamps.free + ' free drinks ready' : 'your next drink is on us') : o.stamps.have + ' of ' + o.stamps.of + ' stamps') + '</p>' : '') +
      (o.note ? '<hr><p>' + esc(o.note) + '</p>' : '') + (R.foot ? '<hr><p>' + esc(R.foot) + '</p>' : '') + '</div>';
  }
  function print(html) { $('.js-print').innerHTML = html; setTimeout(() => window.print(), 60); }
  function printBill() {
    const s = quote(), t = tableOf(T.table);
    print(receiptHtml({ type: T.type, table: t ? t.name : '', source: '', name: T.customer ? T.customer.name : '', phone: T.customer ? T.customer.phone : '', address: T.type === 'delivery' ? T.address : '', zone: zoneOf(T.zone) ? zoneOf(T.zone).name : '', by: D.me.name, note: T.note,
      items: T.lines.map((l, i) => ({ qty: l.qty, label: [labelOf(l), subOf(l)].filter(Boolean).join(' · '), each: s.q.lines[i].each, free: s.q.lines[i].free, event: s.q.lines[i].event })), gross: s.q.gross, discounts: s.q.discounts, charges: s.charges, total: s.total, vatRate: VAT, vat: r2(s.total * VAT / (100 + VAT)), payments: [] }, true));
  }
  function whatsapp(o) {
    const R = D.setup.receipt, lines = [R.title + ' · order #' + o.no, dayTime(o.at), ''].concat(o.items.map(l => l.qty + ' × ' + l.label + ' · ' + egp(l.each * l.qty))).concat(['']).concat(o.discounts.map(d => d.name + ': −' + egp(d.amount))).concat(o.charges.map(c => c.name + ': ' + egp(c.amount)))
      .concat(['Total: ' + egp(o.total) + ' EGP' + (o.vatRate ? ' (with ' + o.vatRate + '% VAT)' : ''), 'Paid: ' + (o.payments.map(p => p.name).join(' + ') || 'nothing to pay')]);
    if (o.stamps) lines.push('', 'Refill Card: ' + (o.stamps.free ? 'your next drink is on us' : o.stamps.have + ' of ' + o.stamps.of + ' stamps'));
    if (R.foot) lines.push('', R.foot);
    window.open('https://wa.me/2' + o.phone + '?text=' + encodeURIComponent(lines.join('\n')), '_blank', 'noopener');
  }

  /* ---------- today's orders, reprint, refund ---------- */
  async function openOrders() {
    const el = sheet('<h2>Today’s orders</h2><div class="olist__top"><input class="input js-q" type="search" placeholder="Number, name or phone" autocomplete="off"><div class="seg js-f"><button type="button" data-f="all" class="is-on">All</button><button type="button" data-f="till">Till</button><button type="button" data-f="online">Online</button><button type="button" data-f="refunded">Refunded</button></div></div><div class="olist js-list"><p class="empty">Loading…</p></div>', { cls: 'sheet--wide' });
    let list = [], f = 'all', q = '';
    const draw = () => {
      const rows = list.filter(o => (f === 'all' || (f === 'refunded' ? o.status === 'refunded' : o.channel === f && o.status !== 'refunded')) && (!q || ('#' + o.no + ' ' + o.name + ' ' + o.phone + ' ' + o.table).toLowerCase().includes(q)));
      $('.js-list', el).innerHTML = rows.length ? rows.map(o => '<button type="button" class="orow' + (o.status === 'refunded' ? ' is-ref' : '') + '" data-o="' + esc(o.id) + '"><b>#' + esc(o.no) + '</b><span>' + esc(time(o.at)) + '</span><span class="orow__who">' + esc(o.channel === 'till' ? (o.source || (o.type === 'dinein' ? 'Dine in' + (o.table ? ' · ' + o.table : '') : o.type === 'delivery' ? 'Delivery' : 'Takeaway')) : o.type === 'delivery' ? 'Online · delivery' : 'Online') + (o.name ? ' · ' + esc(o.name) : '') + '</span>' +
        '<span class="orow__pay">' + esc(o.payments.map(p => p.name).join(' + ')) + '</span><i>' + (o.status === 'refunded' ? 'Refunded' : o.status === 'paid' ? 'Being made' : o.status === 'ready' ? 'Ready' : 'Done') + '</i><em>' + egp(o.total) + '</em></button>').join('') : '<p class="empty">No orders here yet today.</p>';
    };
    el.addEventListener('input', e => { if (e.target.matches('.js-q')) { q = e.target.value.trim().toLowerCase(); draw(); } });
    el.addEventListener('click', e => { const b = e.target.closest('[data-f]'), o = e.target.closest('[data-o]'); if (b) { f = b.dataset.f; $$('[data-f]', el).forEach(x => x.classList.toggle('is-on', x === b)); draw(); } else if (o) openOrder(list.find(x => x.id === o.dataset.o)); });
    try { list = (await pos('view=orders')).orders; if (sheetEl === el) draw(); } catch (x) { fail(x); }
  }
  function openOrder(o) {
    const el = sheet('<div class="oview"><div class="oview__rc">' + receiptHtml(o) + '</div><div class="oview__acts"><h2>Order #' + esc(o.no) + '</h2><p class="lede">' + esc(dayTime(o.at)) + '</p>' +
      '<button type="button" class="btn js-p">' + ICON.print + 'Print the receipt</button>' + (o.phone ? '<button type="button" class="btn js-wa">Send on WhatsApp</button>' : '') +
      (o.status !== 'refunded' && o.channel === 'till' && D.can.refund ? '<button type="button" class="btn btn--bad js-ref">Refund</button>' : '') +
      (o.channel !== 'till' && o.status !== 'refunded' ? '<p class="hint">An online order is refunded in Kashier, then marked in the admin panel.</p>' : '') + (o.refund && o.refund.by ? '<p class="hint">Refunded by ' + esc(o.refund.by) + ' at ' + esc(time(o.refund.at)) + '.</p>' : '') +
      '<button type="button" class="btn btn--ghost js-back">Back to the list</button></div></div>', { cls: 'sheet--wide' });
    $('.js-p', el).addEventListener('click', () => print(receiptHtml(o)));
    $('.js-back', el).addEventListener('click', openOrders);
    if ($('.js-wa', el)) $('.js-wa', el).addEventListener('click', () => whatsapp(o));
    if ($('.js-ref', el)) $('.js-ref', el).addEventListener('click', () => openRefund(o));
  }
  function openRefund(o) {
    const WHY = ['Wrong order', 'Changed their mind', 'Not happy with it', 'Charged twice'];
    const el = sheet('<h2>Refund order #' + esc(o.no) + '</h2><p class="lede">The whole bill goes back the way it was paid:</p><ul class="paid paid--plain">' + (o.payments.length ? o.payments.map(p => '<li><span>' + esc(p.name) + (p.kind === 'cash' ? ' <small>from the drawer</small>' : p.kind === 'gift' ? ' <small>back on the card</small>' : p.kind === 'card' ? ' <small>on the card machine</small>' : '') + '</span><b>' + egp(p.amount) + '</b></li>').join('') : '<li><span>Nothing was paid</span><b>0</b></li>') + '</ul>' +
      '<label class="field"><span>Why</span><input class="input js-why" maxlength="120" data-focus></label><div class="chipset chipset--sm">' + WHY.map(w => '<button type="button" class="chip" data-why="' + esc(w) + '">' + esc(w) + '</button>').join('') + '</div>' +
      '<label class="switch"><input type="checkbox" class="js-waste"><i></i><span>It was already made <small>counted as waste, not put back in stock</small></span></label><div class="row"><button class="btn btn--ghost" type="button" data-close>Cancel</button><button class="btn btn--bad js-ok" type="button">Refund ' + egp(sum(o.payments, p => p.amount)) + ' EGP</button></div>', { cls: 'sheet--mid' });
    el.addEventListener('click', async e => {
      const w = e.target.closest('[data-why]'); if (w) { $('.js-why', el).value = w.dataset.why; return; }
      const b = e.target.closest('.js-ok'); if (!b) return; b.disabled = true;
      try { const r = await pos('', { refund: { id: o.id, reason: $('.js-why', el).value, wasted: $('.js-waste', el).checked } }); toast('Order #' + o.no + ' refunded', 'good'); sync(); openOrder(r.order); } catch (x) { b.disabled = false; fail(x); }
    });
  }
  $('.js-open-orders').addEventListener('click', openOrders);
  $('.js-open-bills').addEventListener('click', () => openBills());
  $('.js-open-tables').addEventListener('click', openTables);

  /* ---------- the shift and the cash drawer ---------- */
  function zHtml(sh, title) {
    const z = sh.z, c = z.cash, row = (a, b, cls) => '<tr' + (cls ? ' class="' + cls + '"' : '') + '><td>' + a + '</td><td>' + b + '</td></tr>';
    return '<div class="rc rc--z"><h1>' + esc(D.setup.receipt.title) + '</h1><h2>' + esc(title) + ' · shift #' + sh.no + '</h2><p>' + esc(sh.tillName) + '</p><p>Opened ' + esc(dayTime(sh.openedAt)) + ' · ' + esc(sh.by) + '</p>' + (sh.closedAt ? '<p>Closed ' + esc(dayTime(sh.closedAt)) + ' · ' + esc(sh.closedBy) + '</p>' : '<p>Printed ' + esc(dayTime(Date.now() + skew)) + '</p>') +
      '<hr><table class="rc__sum">' + row('Orders', z.orders) + row('Items sold', z.items) + row('Before discounts', egp(z.gross)) + row('Discounts', '−' + egp(z.discounts)) + (z.charges ? row('Delivery and service', egp(z.charges)) : '') + row('Sales', egp(z.sales)) + row('Refunds (' + z.refundCount + ')', '−' + egp(z.refunds)) + row('NET SALES', egp(z.net) + ' EGP', 'rc__total') + row('VAT in it', egp(z.vat)) + (z.tips ? row('Tips', egp(z.tips)) : '') + '</table>' +
      '<hr><table class="rc__sum">' + z.methods.map(m => row(esc(m.name) + (m.refunds ? ' (−' + egp(m.refunds) + ' refunds)' : ''), egp(m.total))).join('') + (z.gifts.count ? row('of which gift cards sold (' + z.gifts.count + ')', egp(z.gifts.amount)) : '') + '</table>' +
      '<hr><table class="rc__sum">' + row('Opening cash', egp(c.float)) + row('Cash sales', egp(r2(c.sales + c.gift))) + (c.in ? row('Cash in', egp(c.in)) : '') + (c.out ? row('Cash out', '−' + egp(c.out)) : '') + (c.drop ? row('To the safe', '−' + egp(c.drop)) : '') + (c.refunds ? row('Cash refunds', '−' + egp(c.refunds)) : '') +
      (c.expected != null ? row('EXPECTED IN DRAWER', egp(c.expected) + ' EGP', 'rc__total') : '') + (sh.counted != null ? row('Counted', egp(sh.counted)) + row(sh.diff === 0 ? 'Exact' : sh.diff > 0 ? 'Over' : 'Short', egp(Math.abs(sh.diff))) : '') + '</table>' +
      (z.types.length > 1 ? '<hr><table class="rc__sum">' + z.types.map(t => row(esc(t.name) + ' (' + t.orders + ')', egp(t.total))).join('') + '</table>' : '') + (z.sources.length > 1 ? '<hr><table class="rc__sum">' + z.sources.map(t => row(esc(t.name) + ' (' + t.orders + ')', egp(t.total))).join('') + '</table>' : '') +
      (z.people.length > 1 ? '<hr><table class="rc__sum">' + z.people.map(t => row(esc(t.name) + ' (' + t.orders + ')', egp(t.total))).join('') + '</table>' : '') +
      ((sh.moves || []).length ? '<hr><table class="rc__sum">' + sh.moves.map(m => row(esc(time(m.at) + ' ' + (m.kind === 'in' ? 'Cash in' : m.kind === 'out' ? 'Cash out' : m.kind === 'drop' ? 'Safe' : 'Gift card') + ' · ' + (m.reason || '')), (m.kind === 'in' || m.kind === 'gift' ? '' : '−') + egp(m.amount))).join('') + '</table>' : '') + (sh.note ? '<hr><p>' + esc(sh.note) + '</p>' : '') + '</div>';
  }
  async function openShift(msg) {
    if (!D.shift) return askAmount({ title: 'Start a shift', lede: msg || 'Count the cash in the drawer. That is what the shift starts with.', label: 'Cash in the drawer', button: 'Start the shift', quick: [0, 200, 500, 1000],
      onOk: async v => { if (!(v >= 0)) throw new Error('Type the cash in the drawer now (0 if it is empty).'); const r = await pos('', { shift: 'open', float: v }); D.shift = r.shift; drawTop(); closeSheet(); toast('Shift #' + r.shift.no + ' is open', 'good'); } });
    let sh; try { sh = (await pos('view=shift')).shift; } catch (x) { return fail(x); }
    if (!sh) { D.shift = null; drawTop(); return openShift(); }
    D.shift = sh; drawTop();
    const z = sh.z, c = z.cash, k = (a, b) => '<div><small>' + a + '</small><b>' + b + '</b></div>';
    const el = sheet('<h2>Shift #' + sh.no + ' <small>' + esc(sh.tillName) + '</small></h2><p class="lede">Opened at ' + esc(time(sh.openedAt)) + ' by ' + esc(sh.by) + '.</p>' +
      '<div class="kpis">' + k('Sales', egp(z.net) + ' <i>EGP</i>') + k('Orders', z.orders) + k('Average', egp(z.average)) + (D.setup.tips ? k('Tips', egp(z.tips)) : k('Discounts', egp(z.discounts))) + '</div>' +
      '<div class="two two--top"><div><p class="cap">How it was paid</p><table class="tbl2">' + (z.methods.length ? z.methods.map(m => '<tr><td>' + esc(m.name) + '</td><td>' + egp(m.total) + '</td></tr>').join('') : '<tr><td>No sales yet</td><td></td></tr>') + (z.refunds ? '<tr class="is-dim"><td>Refunds in this shift</td><td>−' + egp(z.refunds) + '</td></tr>' : '') + '</table></div>' +
      '<div><p class="cap">The drawer</p><table class="tbl2"><tr><td>Opening cash</td><td>' + egp(c.float) + '</td></tr><tr><td>Cash sales</td><td>' + egp(r2(c.sales + c.gift)) + '</td></tr>' + (c.in ? '<tr><td>Cash in</td><td>' + egp(c.in) + '</td></tr>' : '') + (c.out ? '<tr><td>Cash out</td><td>−' + egp(c.out) + '</td></tr>' : '') + (c.drop ? '<tr><td>To the safe</td><td>−' + egp(c.drop) + '</td></tr>' : '') + (c.refunds ? '<tr><td>Cash refunds</td><td>−' + egp(c.refunds) + '</td></tr>' : '') +
      (c.expected != null ? '<tr class="is-total"><td>Should be in the drawer</td><td>' + egp(c.expected) + '</td></tr>' : '') + '</table></div></div>' +
      '<div class="row row--wrap"><button type="button" class="btn" data-mv="in">Cash in</button><button type="button" class="btn" data-mv="out">Cash out</button><button type="button" class="btn" data-mv="drop">To the safe</button><button type="button" class="btn js-x">' + ICON.print + 'Print so far</button><button type="button" class="btn btn--primary js-close">Close the shift</button></div>', { cls: 'sheet--wide' });
    const MV = { in: ['Cash in', 'Cash put in the drawer during the shift.', 'Where it came from', ['Change from the safe', 'Float top-up']], out: ['Cash out', 'Cash taken from the drawer to pay for something.', 'What it was for', ['Supplies', 'Delivery driver', 'Tips paid out']], drop: ['To the safe', 'Cash moved from the drawer to the safe.', 'Note (optional)', null] };
    el.addEventListener('click', e => {
      const mv = e.target.closest('[data-mv]');
      if (mv) { const [title, lede, reason, reasons] = MV[mv.dataset.mv]; return askAmount({ title, lede, reason, reasons, button: title, onOk: async (v, why) => { if (!(v > 0)) throw new Error('Type the amount.'); await pos('', { shift: mv.dataset.mv, amount: v, reason: why }); toast(title + ': ' + egp(v) + ' EGP', 'good'); openShift(); } }); }
      if (e.target.closest('.js-x')) return print(zHtml(sh, 'So far'));
      if (e.target.closest('.js-close')) closeShift(sh);
    });
  }
  function closeShift(sh) {
    const NOTES = [200, 100, 50, 20, 10, 5, 1], n = NOTES.map(() => 0); let v = '', byNotes = false;
    const open = D.tabs.length, c = sh.z.cash;
    const el = sheet('<h2>Close shift #' + sh.no + '</h2><p class="lede">Count the cash in the drawer' + (open ? '. ' + open + (open === 1 ? ' bill is' : ' bills are') + ' still open and will stay open.' : '.') + '</p>' +
      '<div class="amount"><span>Cash counted</span><b class="js-v">0</b><i>EGP</i></div><p class="diff js-diff"></p>' +
      '<div class="seg js-how"><button type="button" data-how="pad" class="is-on">Type the total</button><button type="button" data-how="notes">Count the notes</button></div><div class="js-pad">' + padHtml() + '</div>' +
      '<div class="notes js-notes" hidden>' + NOTES.map((x, i) => '<label><span>' + x + '</span><input class="input" inputmode="numeric" data-n="' + i + '" placeholder="0"><b data-s="' + i + '">0</b></label>').join('') + '</div>' +
      '<label class="field"><span>Note (optional)</span><input class="input js-why" maxlength="200" placeholder="Anything the owner should know"></label><button class="btn btn--primary btn--big js-ok" type="button">Close the shift</button>', { cls: 'sheet--narrow' });
    const show = () => { const t = byNotes ? NOTES.reduce((s, x, i) => s + x * n[i], 0) : +v || 0; $('.js-v', el).textContent = byNotes ? egp(t) : (v || '0');
      const d = $('.js-diff', el); if (c.expected == null || (!byNotes && v === '')) d.textContent = ''; else { const x = r2(t - c.expected); d.textContent = x === 0 ? 'Exact: the drawer should hold ' + egp(c.expected) + ' EGP.' : (x > 0 ? egp(x) + ' EGP over' : egp(-x) + ' EGP short') + ' (the drawer should hold ' + egp(c.expected) + ' EGP).'; d.className = 'diff js-diff ' + (x === 0 ? 'is-ok' : 'is-off'); }
      return t; };
    el.addEventListener('input', e => { const i = e.target.dataset.n; if (i == null) return; n[+i] = Math.max(0, Math.trunc(+e.target.value) || 0); $('[data-s="' + i + '"]', el).textContent = egp(NOTES[+i] * n[+i]); show(); });
    el.addEventListener('click', async e => {
      const p = e.target.closest('[data-pad]'), h = e.target.closest('[data-how]');
      if (p) { v = padPress(v, p.dataset.pad); return show(); }
      if (h) { byNotes = h.dataset.how === 'notes'; $$('[data-how]', el).forEach(b => b.classList.toggle('is-on', b === h)); $('.js-pad', el).hidden = byNotes; $('.js-notes', el).hidden = !byNotes; return show(); }
      const b = e.target.closest('.js-ok'); if (!b) return;
      if (!byNotes && v === '') return toast('Count the cash in the drawer and type it.', 'bad');
      b.disabled = true;
      try { const r = await pos('', { shift: 'close', counted: show(), note: $('.js-why', el).value }); D.shift = null; drawTop(); const z = r.closed;
        const done = sheet('<div class="done"><span class="done__tick">' + ICON.check + '</span><h2>Shift #' + z.no + ' is closed</h2><p class="lede">Net sales ' + egp(z.z.net) + ' EGP · ' + z.z.orders + ' orders</p><p class="done__change"><small>' + (z.diff === 0 ? 'The drawer is exact' : z.diff > 0 ? 'Over' : 'Short') + '</small>' + (z.diff === 0 ? '' : '<b>' + egp(Math.abs(z.diff)) + '</b><i>EGP</i>') + '</p><div class="row"><button type="button" class="btn js-z">' + ICON.print + 'Print the report</button><button type="button" class="btn btn--primary" data-close>Done</button></div></div>', { cls: 'sheet--narrow' });
        $('.js-z', done).addEventListener('click', () => print(zHtml(z, 'End of shift')));
      } catch (x) { b.disabled = false; fail(x); }
    });
  }
  $('.js-open-shift').addEventListener('click', () => openShift());

  /* ---------- gift cards ---------- */
  function openGift() {
    let amount = 200;
    const S = D.setup, ms = S.methods.filter(m => m.kind !== 'gift');
    const el = sheet('<h2>Gift card</h2><div class="seg js-tab"><button type="button" data-g="sell" class="is-on">Sell one</button><button type="button" data-g="check">Check a balance</button></div>' +
      '<div class="js-sell"><p class="cap">Amount</p><div class="chipset js-amts">' + [100, 200, 300, 500, 1000].map(n => '<button type="button" class="chip chip--big' + (n === amount ? ' is-on' : '') + '" data-a="' + n + '">' + egp(n) + '</button>').join('') + '<input class="input input--sm js-a" inputmode="numeric" placeholder="Other" aria-label="Another amount"></div>' +
      '<div class="two"><label class="field"><span>For (optional)</span><input class="input js-to" maxlength="60"></label><label class="field"><span>Their mobile (optional)</span><input class="input js-ph" inputmode="tel" maxlength="16"></label></div>' +
      '<p class="cap">Paid by</p><div class="chipset js-ms">' + ms.map((m, i) => '<button type="button" class="chip chip--big' + (i === 0 ? ' is-on' : '') + '" data-m="' + esc(m.id) + '">' + esc(m.name) + '</button>').join('') + '</div><button class="btn btn--primary btn--big js-ok" type="button">Sell the gift card</button></div>' +
      '<div class="js-check" hidden><label class="field"><span>Code</span><input class="input js-code" maxlength="14" autocapitalize="characters" placeholder="RG-XXXX-XXXX"></label><button class="btn btn--big js-look" type="button">Check</button><div class="js-res"></div></div>', { cls: 'sheet--mid' });
    let method = ms[0] && ms[0].id;
    el.addEventListener('input', e => { if (e.target.matches('.js-a')) { amount = Math.trunc(+e.target.value) || 0; $$('[data-a]', el).forEach(b => b.classList.remove('is-on')); } });
    el.addEventListener('click', async e => {
      const g = e.target.closest('[data-g]'), a = e.target.closest('[data-a]'), m = e.target.closest('[data-m]');
      if (g) { $$('[data-g]', el).forEach(b => b.classList.toggle('is-on', b === g)); $('.js-sell', el).hidden = g.dataset.g !== 'sell'; $('.js-check', el).hidden = g.dataset.g !== 'check'; return; }
      if (a) { amount = +a.dataset.a; $('.js-a', el).value = ''; $$('[data-a]', el).forEach(b => b.classList.toggle('is-on', b === a)); return; }
      if (m) { method = m.dataset.m; $$('[data-m]', el).forEach(b => b.classList.toggle('is-on', b === m)); return; }
      if (e.target.closest('.js-look')) { try { const r = (await pos('view=gift&code=' + encodeURIComponent($('.js-code', el).value))).gift; $('.js-res', el).innerHTML = '<p class="done__change"><small>' + esc(r.code) + (r.to ? ' · ' + esc(r.to) : '') + '</small><b>' + egp(r.balance) + '</b><i>EGP</i></p>' + (r.problem ? '<p class="hint is-bad">' + esc(r.problem) + '</p>' : r.expires ? '<p class="hint">Good until ' + esc(r.expires) + '.</p>' : ''); } catch (x) { fail(x); } return; }
      const b = e.target.closest('.js-ok'); if (!b) return;
      if (D.setup.shift && !D.shift) { closeSheet(); return openShift('Selling a gift card needs an open shift.'); }
      b.disabled = true;
      try { const r = (await pos('', { gift: { amount, to: $('.js-to', el).value, phone: $('.js-ph', el).value, method } })).gift; sync(); giftDone(r); } catch (x) { b.disabled = false; fail(x); }
    });
  }
  function giftSlip(g) {
    const url = location.origin + '/gift?code=' + encodeURIComponent(g.code); let qr = '';
    try { const q = window.qrcode(0, 'M'); q.addData(url); q.make(); qr = q.createSvgTag({ cellSize: 4, margin: 0, scalable: true }); } catch (e) { /* the code alone is enough */ }
    return '<div class="rc rc--gift"><h1>' + esc(D.setup.receipt.title) + '</h1><h2>GIFT CARD</h2>' + (g.to ? '<p>For ' + esc(g.to) + '</p>' : '') + '<p class="rc__big">' + egp(g.balance) + ' EGP</p><div class="rc__qr">' + qr + '</div><p class="rc__code">' + esc(g.code) + '</p><p>Give this code at the bar to pay with it.</p><p>Scan to see what is left.</p>' + (g.expires ? '<p>Good until ' + esc(g.expires) + '</p>' : '') + '</div>';
  }
  function giftDone(g) {
    const el = sheet('<div class="done"><span class="done__tick">' + ICON.gift + '</span><h2>Gift card sold</h2><div class="giftcard">' + giftSlip(g) + '</div><div class="row"><button type="button" class="btn js-p">' + ICON.print + 'Print</button>' + (g.phone ? '<button type="button" class="btn js-wa">WhatsApp</button>' : '') + '<button type="button" class="btn btn--primary" data-close>Done</button></div></div>', { cls: 'sheet--narrow' });
    $('.js-p', el).addEventListener('click', () => print(giftSlip(g)));
    const ph = phoneOf(g.phone); if ($('.js-wa', el)) $('.js-wa', el).addEventListener('click', () => { if (!ph) return toast('That mobile number does not look right.', 'bad'); window.open('https://wa.me/2' + ph + '?text=' + encodeURIComponent('A gift for you' + (g.to ? ', ' + g.to : '') + ': a ' + D.setup.receipt.title + ' gift card worth ' + egp(g.balance) + ' EGP.\nCode: ' + g.code + '\nGive the code at the bar to pay with it. See what is left: ' + location.origin + '/gift?code=' + encodeURIComponent(g.code)), '_blank', 'noopener'); });
  }

  /* ---------- the "more" menu ---------- */
  function openMore() {
    const S = D.setup, auto = LS.get('refill-till-autoprint', false);
    const el = sheet('<h2>' + esc(D.me.name) + ' <small>' + esc(D.till.name) + '</small></h2><div class="menu">' +
      (S.gift ? '<button type="button" data-do="gift">' + ICON.gift + '<span>Gift cards<small>Sell one, or check what is left on a card</small></span></button>' : '') +
      '<button type="button" data-do="out">' + ICON.cup + '<span>Sold out<small>Mark what ran out, or bring it back. The website follows.</small></span></button>' +
      (S.tills.length > 1 ? '<label class="menu__row"><span>This screen is<small>Each till has its own drawer and shift</small></span><select class="input js-till">' + S.tills.map(t => '<option value="' + esc(t.id) + '"' + (t.id === D.till.id ? ' selected' : '') + '>' + esc(t.name) + '</option>').join('') + '</select></label>' : '') +
      '<label class="switch menu__row"><input type="checkbox" class="js-auto"' + (auto ? ' checked' : '') + '><i></i><span>Print a receipt after every sale</span></label>' +
      '<button type="button" data-do="fresh"><span>Load the menu and prices again</span></button>' + (D.can.admin || D.can.shifts ? '<a href="/admin"><span>Open the admin panel</span></a>' : '') + '<button type="button" data-do="out-me"><span>Sign out</span></button></div>' +
      (D.mode !== 'live' ? '<p class="hint">Test mode: these sales are not counted with the live ones.</p>' : ''), { cls: 'sheet--narrow' });
    el.addEventListener('change', async e => {
      if (e.target.matches('.js-auto')) LS.set('refill-till-autoprint', e.target.checked);
      if (e.target.matches('.js-till')) { LS.set('refill-till', e.target.value); closeSheet(); await start(); toast('This screen is now ' + D.till.name); }
    });
    el.addEventListener('click', async e => {
      const b = e.target.closest('[data-do]'); if (!b) return; const k = b.dataset.do;
      if (k === 'gift') return openGift();
      if (k === 'out') { closeSheet(); V.edit = true; V.q = ''; $('.js-search').value = ''; drawSecs(); return drawGrid(); }
      if (k === 'fresh') { closeSheet(); await reloadMenu(); await sync(); return toast('The menu is up to date', 'good'); }
      if (k === 'out-me') { try { await api('logout', {}); } catch (x) { /* signed out anyway */ } gate('Signed out. Sign in to use the till.'); }
    });
  }
  $('.js-open-more').addEventListener('click', openMore);

  /* ---------- the top bar, and keeping in step with the server ---------- */
  function drawTop() {
    $('.js-till-name').textContent = D.till.name; $('.js-me').textContent = D.me.name.split(' ')[0];
    const b = $('.js-open-shift'); b.classList.toggle('is-open', !!D.shift); $('.js-shift-label').textContent = D.shift ? 'Shift #' + D.shift.no : D.setup.shift ? 'Start a shift' : 'Shift';
    $('.js-open-tables').hidden = !D.setup.areas.some(a => a.tables.length);
    const n = $('.js-bills-n'); n.hidden = !D.tabs.length; n.textContent = D.tabs.length;
  }
  function live(r) { ['rules', 'discounts', 'card', 'vat'].forEach(k => { if (r[k] != null) D[k] = r[k]; }); if (r.now) skew = r.now - Date.now(); if (r.tabs) D.tabs = r.tabs; if ('shift' in r) D.shift = r.shift; }
  let menuV = M.v, stampNow = '';
  const stampOf = () => { const t = cairoNow(); return D.rules.map(r => r.id + (O.active(r, t, 'till') ? 1 : 0)).join(''); };
  async function sync() {
    try { const r = await pos('view=live'); const before = JSON.stringify([D.rules, D.discounts, D.tabs.length, D.shift && D.shift.id]); live(r); drawTop();
      if (T.tab && !D.tabs.some(t => t.id === T.tab) && !P) { toast('This bill was paid or cancelled on another screen.'); reset(); }
      if (before !== JSON.stringify([D.rules, D.discounts, D.tabs.length, D.shift && D.shift.id])) { drawGrid(); drawTicket(); }
    } catch (e) { /* the next round tries again */ }
  }
  function reloadMenu() {
    return new Promise(done => { const s = document.createElement('script'); s.src = '/menu-data.js?t=' + Date.now();
      s.onload = () => { M = window.MENU; menuV = M.v; index(); tidy(); drawSecs(); changed(); s.remove(); done(); }; s.onerror = () => { s.remove(); done(); }; document.head.appendChild(s); });
  }
  setInterval(async () => {
    if (!D || document.hidden) return;
    await sync();
    try { const t = await (await fetch('/api/time')).json(); if (t.v && t.v !== menuV && !sheetEl) await reloadMenu(); } catch (e) { /* offline for a moment */ }
  }, 25000);
  setInterval(() => { if (!D || sheetEl) return; const s = stampOf(); if (s !== stampNow) { stampNow = s; drawGrid(); drawTicket(); } }, 15000);   // a happy hour starts or ends
  document.addEventListener('visibilitychange', () => { if (D && !document.hidden) sync(); });

  async function start() {
    let s; try { s = await (await fetch('/api/admin/session', { credentials: 'same-origin' })).json(); } catch (e) { return gate('No connection. Check the Wi-Fi, then sign in.'); }
    if (!s.signedIn) return gate(s.setup ? 'Create the owner account in the admin panel first.' : '');
    if (s.user.mustChange) { location.href = '/admin'; return; }
    try { D = await pos(''); } catch (e) { if (e.status === 403) gate('Your account cannot use the till. Ask an owner to allow “The till” for you.'); else if (e.status !== 401) gate(e.message); return; }
    if (D.till.id !== TILL()) LS.set('refill-till', D.till.id);
    skew = D.now - Date.now(); stampNow = stampOf(); tidy();
    if (T.tab && !D.tabs.some(t => t.id === T.tab)) T = blank();
    if (T.coupon && !T.coupon.id) T.coupon = null;
    $('.js-gate').hidden = true; $('.js-pos').hidden = false;
    drawTop(); drawSecs(); drawGrid(); drawTicket();
  }
  start();
})();
