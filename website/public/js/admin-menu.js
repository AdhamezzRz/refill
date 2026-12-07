/* REFILL · admin panel: the menu and price editor.
   Everything you change here is a draft on this device until you press Publish; then the website, the ordering
   and the in-store screen links all read the new menu. Each publish keeps the version it replaced (History).
   Extras (an extra shot, a sauce, nuts) are part of the menu: their own list here, published the same way. */
(function () {
  'use strict';
  const RA = window.RA, { $, $$, esc, api, toast, oops, modal, closeModal, drawer, closeDrawer, ask, egp, plural, cairoStamp } = RA;
  const view = $('.js-view');
  const M = { loaded: false, rev: 0, menu: null, orig: null, origStr: '', versions: [], savedAt: null, isDefault: true, sec: 'coffee', q: '', mode: 'items' };
  const clone = o => JSON.parse(JSON.stringify(o));
  const slug = s => String(s || '').toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
  const CUP = '<svg viewBox="0 0 100 100" aria-hidden="true"><path d="M16 4h68"/><path d="M16.7 27h66.6v28.5a33.3 33.3 0 0 1-66.6 0Z"/></svg>';
  const IC = { up: '<path d="M6 15l6-6 6 6"/>', down: '<path d="M6 9l6 6 6-6"/>', edit: '<path d="M4 20h4L19 9l-4-4L4 16zM13 7l4 4"/>', eye: '<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>', off: '<path d="M3 3l18 18M10.6 5.2A9.7 9.7 0 0 1 12 5c6 0 10 7 10 7a17 17 0 0 1-3.2 3.9M6.5 6.6A17 17 0 0 0 2 12s4 7 10 7a9.6 9.6 0 0 0 4.2-1"/>', bin: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>', x: '<path d="M6 6l12 12M18 6L6 18"/>' };
  const icon = (name, act, label, extra) => `<button class="icon ${extra || ''}" type="button" data-act="${act}" aria-label="${esc(label)}" title="${esc(label)}"><svg viewBox="0 0 24 24">${IC[name]}</svg></button>`;

  /* ---------- the model ---------- */
  const each = (m, fn) => m.sections.forEach(s => s.groups.forEach(g => g.items.forEach((it, i) => fn(it, g, s, i))));
  const find = id => { let r = null; each(M.menu, (it, g, s, i) => { if (it.id === id) r = { it, g, s, i }; }); return r; };
  const findG = id => { for (const s of M.menu.sections) { const i = s.groups.findIndex(g => g.id === id); if (i > -1) return { g: s.groups[i], s, i }; } return null; };
  const origOf = id => { let r = null; each(M.orig, it => { if (it.id === id) r = it; }); return r; };
  const count = m => { let n = 0; each(m, () => n++); return n; };
  RA.dirty = () => M.loaded && JSON.stringify(M.menu) !== M.origStr;
  const parse = v => { const n = Math.round(parseFloat(String(v).replace(',', '.')) * 100) / 100; return Number.isFinite(n) && n > 0 && n <= 100000 ? n : null; };
  /* which price boxes an item has: one per flavour when flavours are priced, Hot and Iced for a drink served both ways, otherwise one */
  function priceKeys(it) {
    if (it.options && it.options.some(o => o[2] != null)) return it.options.map((o, i) => ['opt:' + i, o[0]]);
    if (it.serve && it.serve.length === 2) return [['hot', 'Hot'], ['iced', 'Iced']];
    return [['', it.serve ? (it.serve[0] === 'hot' ? 'Hot' : 'Iced') : 'Price']];
  }
  function getPrice(it, key) {
    if (key.startsWith('opt:')) { const o = it.options && it.options[+key.slice(4)]; return o && o[2] != null ? o[2] : null; }
    const p = it.price; if (p == null) return null;
    if (typeof p === 'object') return key ? (p[key] != null ? p[key] : null) : (p[(it.serve || ['hot'])[0]] != null ? p[(it.serve || ['hot'])[0]] : (p.hot != null ? p.hot : p.iced));
    return p;
  }
  function setPrice(it, key, v) {
    if (key.startsWith('opt:')) { const o = it.options[+key.slice(4)]; if (v == null) o.length = 2; else o[2] = v; return; }
    if (!key) { if (v == null) delete it.price; else it.price = v; return; }
    const cur = { hot: getPrice(it, 'hot'), iced: getPrice(it, 'iced') }; cur[key] = v;
    if (cur.hot == null && cur.iced == null) delete it.price;
    else if (cur.hot === cur.iced) it.price = cur.hot;
    else { it.price = {}; if (cur.hot != null) it.price.hot = cur.hot; if (cur.iced != null) it.price.iced = cur.iced; }
  }
  const priceText = it => priceKeys(it).map(([k, l]) => { const v = getPrice(it, k); return v == null ? null : (priceKeys(it).length > 1 ? l + ' ' : '') + egp(v); }).filter(Boolean).join(' / ') || 'no price';
  /* ---------- extras: add-ons a customer ticks when ordering ---------- */
  const xp = x => x.price == null ? 'no price' : x.price ? '+' + egp(x.price) : 'free';
  const parseX = v => { const s = String(v).trim().replace(',', '.'); if (s === '') return null; const n = Math.round(parseFloat(s) * 100) / 100; return Number.isFinite(n) && n >= 0 && n <= 100000 ? n : null; };
  const origX = id => (M.orig.extras || []).find(x => x.id === id) || null;
  const fitsX = (x, it, g) => x.groups.includes(g.id) || x.items.includes(it.id);
  function whereX(x) {   // "Espresso bar, The sweet side, Frappé" and how many items that is
    const names = [], ids = new Set();
    M.menu.sections.forEach(s => s.groups.forEach(g => {
      if (x.groups.includes(g.id)) { names.push(g.title); g.items.forEach(it => ids.add(it.id)); }
      else g.items.forEach(it => { if (x.items.includes(it.id)) { names.push(it.name); ids.add(it.id); } });
    }));
    return { n: ids.size, text: names.slice(0, 4).join(', ') + (names.length > 4 ? ` and ${names.length - 4} more` : '') };
  }
  function origPrice(it, key, label) {
    const o = origOf(it.id); if (!o) return undefined;
    if (key.startsWith('opt:')) { const p = (o.options || []).find(x => x[0] === label); return p ? (p[2] != null ? p[2] : null) : undefined; }
    return getPrice(o, key || '');
  }
  function diff(a, b) {
    const flat = m => { const o = new Map(); each(m, (it, g) => o.set(it.id, { it, g: g.title })); return o; };
    const A = flat(a), B = flat(b), out = [];
    for (const [id, { it, g }] of B) {
      const was = A.get(id);
      if (!was) { out.push(`Added ${it.name} (${priceText(it)}) to ${g}`); continue; }
      const o = was.it;
      if (priceText(o) !== priceText(it)) out.push(`${it.name}: price ${priceText(o)} → ${priceText(it)}`);
      if (!!o.soldOut !== !!it.soldOut) out.push(`${it.name}: ${it.soldOut ? 'marked sold out' : 'back in stock'}`);
      if (!!o.hidden !== !!it.hidden) out.push(`${it.name}: ${it.hidden ? 'hidden from the menu' : 'shown on the menu again'}`);
      if (was.g !== g) out.push(`${it.name}: moved to ${g}`);
      const text = x => JSON.stringify([x.name, x.ar, x.desc, x.serve || null, x.tags || [], x.img || null, x.iced || null, x.pairs || null, (x.options || []).map(p => [p[0], p[1]])]);
      if (text(o) !== text(it)) out.push(`${it.name}: details edited`);
    }
    for (const [id, { it }] of A) if (!B.has(id)) out.push(`Removed ${it.name}`);
    const XA = new Map((a.extras || []).map(x => [x.id, x])), XB = new Map((b.extras || []).map(x => [x.id, x]));
    for (const [id, x] of XB) {
      const o = XA.get(id);
      if (!o) { out.push(`Added the extra ${x.name} (${xp(x)})`); continue; }
      if (o.price !== x.price) out.push(`${x.name} (extra): price ${xp(o)} → ${xp(x)}`);
      if (!!o.off !== !!x.off) out.push(`${x.name} (extra): ${x.off ? 'switched off' : 'offered again'}`);
      if (o.name !== x.name || o.ar !== x.ar) out.push(`${o.name} (extra): renamed`);
      const where = e => JSON.stringify([[...e.groups].sort(), [...e.items].sort()]);
      if (where(o) !== where(x)) out.push(`${x.name} (extra): offered with different items`);
    }
    for (const [id, x] of XA) if (!XB.has(id)) out.push(`Removed the extra ${x.name}`);
    if (!out.length && JSON.stringify((a.extras || []).map(x => x.id)) !== JSON.stringify((b.extras || []).map(x => x.id))) out.push('Order of extras changed');
    const cats = m => m.sections.map(s => s.groups.map(g => [g.id, g.title, g.ar, g.desc || ''].join('|')).join(',')).join(';');
    if (cats(a) !== cats(b)) out.push('Categories changed');
    const order = m => m.sections.map(s => s.groups.map(g => g.items.map(i => i.id).join(',')).join('|')).join(';');
    if (!out.length && order(a) !== order(b)) out.push('Order of items changed');
    const sec = m => JSON.stringify(m.sections.map(s => [s.title, s.ar, s.when, s.intro]));
    if (sec(a) !== sec(b)) out.push('Section text edited');
    return out;
  }
  function adopt(d) { if (!Array.isArray(d.menu.extras)) d.menu.extras = []; M.rev = d.rev; M.menu = clone(d.menu); M.orig = clone(d.menu); M.origStr = JSON.stringify(M.menu); M.versions = d.versions || M.versions; M.savedAt = d.savedAt; M.isDefault = d.rev === 0; M.loaded = true; }

  /* ---------- publish bar ---------- */
  function pub() {
    const bar = $('.js-pub'), lines = M.loaded && RA.dirty() ? diff(M.orig, M.menu) : [];
    bar.hidden = !lines.length || $('.js-app').hidden;
    if (lines.length) $('.js-pub-n').textContent = plural(lines.length, 'change') + ' not published yet';
    return lines;
  }
  async function publish() {
    const btn = $('.js-pub-go'); btn.disabled = true;
    try { const d = await api('menu', { menu: M.menu, rev: M.rev }); adopt(d); closeModal(); pub(); toast(`Published. ${plural(d.changes.length, 'change')} live on the website now.`); if (RA.is('menu')) paint(); }
    catch (e) { oops(e); } finally { btn.disabled = false; }
  }
  $('.js-pub-go').onclick = publish;
  $('.js-pub-discard').onclick = async () => { if (await ask('Discard your changes?', 'The menu goes back to what is live on the website now.', 'Discard', true)) { M.menu = clone(M.orig); pub(); if (RA.is('menu')) paint(); } };
  $('.js-pub-review').onclick = () => {
    const lines = diff(M.orig, M.menu);
    const b = modal(`<h2>Review before publishing</h2><p>${plural(lines.length, 'change')}. Publishing updates the website, online ordering and the screen links straight away.</p>
      <div class="modal__body"><ul class="changes">${lines.map(l => `<li>${esc(l)}</li>`).join('')}</ul></div>
      <div class="modal__f"><button class="btn btn--ghost js-c" type="button">Keep editing</button><button class="btn js-p" type="button">Publish</button></div>`);
    $('.js-c', b).onclick = closeModal; $('.js-p', b).onclick = publish;
  };

  /* ---------- drawing the list ---------- */
  const thumb = it => { const f = it.img || it.iced || (it.options && it.options[0] && it.options[0][1]); return f ? `<img class="it__img" src="/assets/menu/${esc(f)}-s.webp" alt="" loading="lazy" width="52" height="52">` : `<div class="it__img">${CUP}</div>`; };
  function priceBox(it, key, label) {
    const v = getPrice(it, key), was = origPrice(it, key, label), changed = was !== undefined && was !== v;
    return `<label class="pr${changed ? ' is-changed' : ''}"><span>${esc(label)}</span><div><input class="input" inputmode="decimal" data-price="${esc(key)}" data-label="${esc(label)}" value="${v == null ? '' : v}" placeholder="—" aria-label="${esc(it.name + ' ' + label + ' price in EGP')}"></div><em>${changed ? `was <s>${was == null ? 'none' : egp(was)}</s>` : ''}</em></label>`;
  }
  function row(it, g, n, i) {
    const o = origOf(it.id), changed = !o || JSON.stringify(o) !== JSON.stringify(it), flags = [];
    if (!o) flags.push('<span class="pill pill--good pill--plain">New, not published</span>');
    if (it.hidden) flags.push('<span class="pill pill--mute pill--plain">Hidden</span>');
    if (it.soldOut) flags.push('<span class="pill pill--bad pill--plain">Sold out</span>');
    if ((it.tags || []).includes('soon')) flags.push('<span class="pill pill--warn pill--plain">Coming soon</span>');
    if ((it.tags || []).includes('new')) flags.push('<span class="pill pill--plain">New</span>');
    return `<div class="it${changed ? ' is-changed' : ''}${it.hidden || it.soldOut ? ' is-off' : ''}" data-id="${esc(it.id)}">${thumb(it)}
      <div class="it__name"><b>${esc(it.name)}</b><span class="ar" lang="ar">${esc(it.ar)}</span><div class="it__flags">${flags.join('')}</div></div>
      <div class="it__prices">${priceKeys(it).map(([k, l]) => priceBox(it, k, l)).join('')}</div>
      <label class="sw it__sw" title="Switch off when you run out. The item stays on the menu, marked Sold out."><input type="checkbox" data-stock${it.soldOut ? '' : ' checked'}><i></i><span>${it.soldOut ? 'Sold out' : 'In stock'}</span></label>
      <div class="it__acts">${icon(it.hidden ? 'off' : 'eye', 'hide', it.hidden ? 'Show on the menu' : 'Hide from the menu', it.hidden ? 'is-on' : '')}${M.q ? '' : icon('up', 'up', 'Move up', 'mv' + (i === 0 ? '" disabled="' : '')) + icon('down', 'down', 'Move down', 'mv' + (i === n - 1 ? '" disabled="' : ''))}<button class="btn btn--ghost btn--sm" type="button" data-act="edit">Edit</button></div></div>`;
  }
  function list() {
    const q = M.q.toLowerCase(), hit = it => !q || (it.name + ' ' + it.ar + ' ' + it.desc).toLowerCase().includes(q);
    const secs = M.menu.sections.filter(s => q || M.sec === 'all' || s.id === M.sec), many = secs.length > 1;
    let html = '', shown = 0;
    secs.forEach(s => {
      const groups = s.groups.map((g, gi) => ({ g, gi, items: g.items.filter(hit) })).filter(x => !q || x.items.length);
      if (q && !groups.length) return;
      if (many) html += `<h2 class="sech">${esc(s.title)}<span class="ar" lang="ar">${esc(s.ar)}</span></h2>`;
      groups.forEach(({ g, gi, items }) => {
        shown += items.length;
        html += `<section class="card grp" data-g="${esc(g.id)}"><header class="grp__h"><h3>${esc(g.title)}<span class="ar" lang="ar">${esc(g.ar)}</span></h3><small>${plural(g.items.length, 'item')}</small><span class="gap"></span>
          ${q ? '' : icon('up', 'gup', 'Move category up', gi === 0 ? '" disabled="' : '') + icon('down', 'gdown', 'Move category down', gi === s.groups.length - 1 ? '" disabled="' : '')}
          <button class="btn btn--ghost btn--sm" type="button" data-act="gedit">Rename</button><button class="btn btn--ghost btn--sm" type="button" data-act="gadd">Add item</button></header>
          ${items.length ? items.map(it => row(it, g, g.items.length, g.items.indexOf(it))).join('') : '<p class="empty">No items in this category yet.</p>'}</section>`;
      });
      if (!q) html += `<p style="margin-top:14px;display:flex;gap:8px;flex-wrap:wrap"><button class="btn btn--ghost btn--sm" type="button" data-act="cadd" data-s="${esc(s.id)}">Add a category to ${esc(s.title)}</button><button class="btn btn--ghost btn--sm" type="button" data-act="sedit" data-s="${esc(s.id)}">Edit the ${esc(s.title)} heading</button></p>`;
    });
    return html || `<div class="card empty"><b>Nothing matches “${esc(M.q)}”</b>Try the English or the Arabic name.</div>`;
  }
  function xrow(x, i, n) {
    const o = origX(x.id), changed = !o || JSON.stringify(o) !== JSON.stringify(x), w = whereX(x), pc = o && o.price !== x.price;
    return `<div class="it ex${changed ? ' is-changed' : ''}${x.off ? ' is-off' : ''}" data-x="${esc(x.id)}">
      <div class="it__name"><b>${esc(x.name)}</b><span class="ar" lang="ar">${esc(x.ar)}</span>
        <div class="it__flags">${o ? '' : '<span class="pill pill--good pill--plain">New, not published</span>'}${w.n ? '' : '<span class="pill pill--warn pill--plain">Not offered with anything yet</span>'}</div>
        ${w.n ? `<small class="ex__w">With ${esc(w.text)} · ${plural(w.n, 'item')}</small>` : ''}</div>
      <div class="it__prices"><label class="pr${pc || x.price == null ? ' is-changed' : ''}"><span>Adds</span><div><input class="input" inputmode="decimal" data-xprice value="${x.price == null ? '' : x.price}" placeholder="—" aria-label="${esc(x.name)}: price added in EGP"></div><em>${pc ? `was <s>${o.price ? egp(o.price) : 'free'}</s>` : x.price === 0 ? 'free' : ''}</em></label></div>
      <label class="sw it__sw" title="Switch off when you run out. Customers stop seeing it; it stays here."><input type="checkbox" data-xon${x.off ? '' : ' checked'}><i></i><span>${x.off ? 'Off' : 'Offered'}</span></label>
      <div class="it__acts">${icon('up', 'xup', 'Move up', 'mv' + (i === 0 ? '" disabled="' : '')) + icon('down', 'xdown', 'Move down', 'mv' + (i === n - 1 ? '" disabled="' : ''))}<button class="btn btn--ghost btn--sm" type="button" data-act="xedit">Edit</button></div></div>`;
  }
  function extrasView() {
    const xs = M.menu.extras;
    return `<section class="card"><div class="card__h"><h2>Extras</h2><button class="btn btn--sm" type="button" data-act="xnew">Add an extra</button></div>
      <p class="hint" style="padding:8px 20px 14px;max-width:70ch">Things a customer can add to an item when they order online: an extra shot, a sauce, nuts. The price is added to the item${M.menu.vat ? `, without VAT like the rest of the menu (${+M.menu.vat}% is added at checkout)` : ''}. Customers see extras in the order you put them in here. Nothing goes live until you publish.</p>
      ${xs.length ? xs.map((x, i) => xrow(x, i, xs.length)).join('') : '<p class="empty"><b>No extras yet</b>Add the first one, for example an extra shot.</p>'}</section>`;
  }
  const scopes = () => `<option value="all">Every price on the menu</option>` + M.menu.sections.map(s => `<optgroup label="${esc(s.title)}"><option value="s:${esc(s.id)}">All of ${esc(s.title)}</option>${s.groups.map(g => `<option value="g:${esc(g.id)}">${esc(g.title)}</option>`).join('')}</optgroup>`).join('');
  function paint() {
    const total = count(M.menu);
    view.innerHTML = `<header class="head"><div><h1>Menu and prices</h1><p>${total} items · ${M.isDefault ? 'not published from this panel yet' : 'last published ' + esc(cairoStamp(M.savedAt))}${M.menu && M.menu.vat ? ` · prices are without VAT, ${+M.menu.vat}% is added at checkout` : ''}</p></div>
        <div class="head__r"><button class="btn btn--ghost btn--sm" type="button" data-act="history">History</button><a class="btn btn--ghost btn--sm" href="/api/admin/export?type=menu">Download CSV</a><button class="btn btn--sm" type="button" data-act="new">Add item</button></div></header>
      <div class="mtools">${M.mode === 'extras' ? '' : `<div class="seg js-secs"><button type="button" data-sec="all" class="${M.sec === 'all' ? 'is-on' : ''}">All<b>${total}</b></button>${M.menu.sections.map(s => `<button type="button" data-sec="${esc(s.id)}" class="${M.sec === s.id ? 'is-on' : ''}">${esc(s.title)}<b>${s.groups.reduce((n, g) => n + g.items.length, 0)}</b></button>`).join('')}</div>`}
        <span class="gap"></span>${M.mode === 'extras' ? '' : `<label class="search"><svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/></svg><input class="input js-mq" type="search" placeholder="Find an item" value="${esc(M.q)}" aria-label="Find an item"></label>`}
        <div class="seg js-mode"><button type="button" data-mode="items" class="${M.mode === 'items' ? 'is-on' : ''}">Items</button><button type="button" data-mode="prices" class="${M.mode === 'prices' ? 'is-on' : ''}">Price list</button><button type="button" data-mode="extras" class="${M.mode === 'extras' ? 'is-on' : ''}">Extras<b>${M.menu.extras.length}</b></button></div></div>
      ${M.mode === 'prices' ? `<section class="card"><div class="card__h"><h2>Change many prices at once</h2></div><form class="adjust js-adjust">
        <label class="field" style="flex:2 1 220px"><span>Which prices</span><select class="select" name="scope">${scopes()}</select></label>
        <label class="field"><span>Change</span><select class="select" name="dir"><option value="1">Raise by</option><option value="-1">Lower by</option></select></label>
        <label class="field"><span>Amount</span><input class="input" name="amt" inputmode="decimal" placeholder="10" required></label>
        <label class="field"><span>In</span><select class="select" name="unit"><option value="pct">Percent (%)</option><option value="egp">EGP</option></select></label>
        <label class="field"><span>Round to</span><select class="select" name="round"><option value="5">Nearest 5</option><option value="1">Nearest 1</option><option value="10">Nearest 10</option><option value="0">Do not round</option></select></label>
        <button class="btn" type="submit">Apply</button></form><p class="hint" style="padding:0 20px 16px">Nothing goes live until you publish. Changed prices are highlighted with the old price beside them.</p></section>` : ''}
      <div class="js-mlist${M.mode === 'prices' ? ' dense' : ''}">${M.mode === 'extras' ? extrasView() : list()}</div>`;
    pub();
  }
  const repaintList = () => { $('.js-mlist').innerHTML = M.mode === 'extras' ? extrasView() : list(); pub(); };
  function repaintRow(id) { const el = view.querySelector(`.it[data-id="${CSS.escape(id)}"]`), f = find(id); if (el && f) el.outerHTML = row(f.it, f.g, f.g.items.length, f.i); pub(); }

  /* ---------- events on the list ---------- */
  view.addEventListener('input', e => {
    if (!RA.is('menu')) return;
    const xpi = e.target.closest('[data-xprice]');
    if (xpi) {
      const el = xpi.closest('.ex'), x = M.menu.extras.find(k => k.id === el.dataset.x); if (!x) return;
      x.price = parseX(xpi.value);
      const o = origX(x.id), pc = o && o.price !== x.price, box = xpi.closest('.pr');
      box.classList.toggle('is-changed', !!pc || x.price == null); $('em', box).innerHTML = pc ? `was <s>${o.price ? egp(o.price) : 'free'}</s>` : x.price === 0 ? 'free' : '';
      el.classList.toggle('is-changed', !o || JSON.stringify(o) !== JSON.stringify(x)); return void pub();
    }
    const p = e.target.closest('[data-price]');
    if (p) {
      const el = p.closest('.it'), f = find(el.dataset.id); if (!f) return;
      setPrice(f.it, p.dataset.price, parse(p.value));
      const was = origPrice(f.it, p.dataset.price, p.dataset.label), v = getPrice(f.it, p.dataset.price), box = p.closest('.pr'), changed = was !== undefined && was !== v;
      box.classList.toggle('is-changed', changed); $('em', box).innerHTML = changed ? `was <s>${was == null ? 'none' : egp(was)}</s>` : '';
      const o = origOf(f.it.id); el.classList.toggle('is-changed', !o || JSON.stringify(o) !== JSON.stringify(f.it)); pub();
    }
    if (e.target.matches('.js-mq')) { M.q = e.target.value.trim(); repaintList(); }
  });
  view.addEventListener('change', e => {
    if (!RA.is('menu')) return;
    const xo = e.target.closest('[data-xon]'); if (xo) { const x = M.menu.extras.find(k => k.id === xo.closest('.ex').dataset.x); if (e.target.checked) delete x.off; else x.off = true; return repaintList(); }
    const s = e.target.closest('[data-stock]'); if (s) { const f = find(s.closest('.it').dataset.id); if (e.target.checked) delete f.it.soldOut; else f.it.soldOut = true; repaintRow(f.it.id); }
    const p = e.target.closest('[data-price]'); if (p) { const f = find(p.closest('.it').dataset.id); if (f && priceKeys(f.it).length !== p.closest('.it__prices').children.length) repaintRow(f.it.id); }
  });
  view.addEventListener('submit', e => {
    if (!e.target.matches('.js-adjust')) return; e.preventDefault();
    const f = e.target, amt = parse(f.amt.value), dir = +f.dir.value, pct = f.unit.value === 'pct', rnd = +f.round.value, scope = f.scope.value;
    if (amt == null) return toast('Type the amount to change prices by.', true);
    const next = v => { let n = pct ? v * (1 + dir * amt / 100) : v + dir * amt; n = rnd ? Math.round(n / rnd) * rnd : Math.round(n * 100) / 100; return Math.max(rnd || 1, n); };
    let n = 0;
    each(M.menu, (it, g, s) => {
      if (scope !== 'all' && scope !== 's:' + s.id && scope !== 'g:' + g.id) return;
      const bump = v => { const x = next(v); if (x !== v) n++; return x; };
      if (it.price != null && typeof it.price === 'object') { const o = {}; Object.keys(it.price).forEach(k => { o[k] = bump(it.price[k]); }); it.price = o.hot === o.iced && o.hot != null ? o.hot : o; }
      else if (it.price != null) it.price = bump(it.price);
      (it.options || []).forEach(o => { if (o[2] != null) o[2] = bump(o[2]); });
    });
    repaintList(); toast(n ? `${plural(n, 'price')} changed. Check them below, then publish.` : 'No price changed with those settings.');
  });
  view.addEventListener('click', e => {
    if (!RA.is('menu')) return;
    const sec = e.target.closest('[data-sec]'); if (sec) { M.sec = sec.dataset.sec; M.q = ''; return paint(); }
    const mode = e.target.closest('[data-mode]'); if (mode) { M.mode = mode.dataset.mode; if (M.mode === 'prices') M.sec = 'all'; else if (M.sec === 'all') M.sec = M.menu.sections[0].id; M.q = M.mode === 'extras' ? '' : M.q; return paint(); }
    const b = e.target.closest('[data-act]'); if (!b || b.disabled) return;
    if (b.dataset.act === 'xnew') return editExtra(null);
    const xEl = b.closest('.ex');
    if (xEl) {
      const xs = M.menu.extras, xi = xs.findIndex(k => k.id === xEl.dataset.x); if (xi < 0) return;
      if (b.dataset.act === 'xedit') return editExtra(xs[xi]);
      const j = xi + (b.dataset.act === 'xup' ? -1 : 1); if (j < 0 || j >= xs.length) return;
      [xs[xi], xs[j]] = [xs[j], xs[xi]]; return repaintList();
    }
    const act = b.dataset.act, itEl = b.closest('.it'), gEl = b.closest('.grp'), f = itEl && find(itEl.dataset.id), G = gEl && findG(gEl.dataset.g);
    if (act === 'hide') { if (f.it.hidden) delete f.it.hidden; else f.it.hidden = true; return repaintRow(f.it.id); }
    if (act === 'up' || act === 'down') { const a = f.g.items, j = f.i + (act === 'up' ? -1 : 1); if (j < 0 || j >= a.length) return; [a[f.i], a[j]] = [a[j], a[f.i]]; return repaintList(); }
    if (act === 'edit') return editItem(f.it, f.g.id);
    if (act === 'new') return editItem(null, (M.menu.sections.find(s => s.id === M.sec) || M.menu.sections[0]).groups[0] ? (M.menu.sections.find(s => s.id === M.sec) || M.menu.sections[0]).groups[0].id : '');
    if (act === 'gadd') return editItem(null, G.g.id);
    if (act === 'gup' || act === 'gdown') { const a = G.s.groups, j = G.i + (act === 'gup' ? -1 : 1); if (j < 0 || j >= a.length) return; [a[G.i], a[j]] = [a[j], a[G.i]]; return repaintList(); }
    if (act === 'gedit') return editGroup(G.g, G.s);
    if (act === 'cadd') return editGroup(null, M.menu.sections.find(s => s.id === b.dataset.s));
    if (act === 'sedit') return editSection(M.menu.sections.find(s => s.id === b.dataset.s));
    if (act === 'history') return history();
  });

  /* ---------- one extra: its name, its price and what it is offered with ---------- */
  function editExtra(src) {
    const x = src ? clone(src) : { id: '', name: '', ar: '', price: null, groups: [], items: [] };
    // per category: the items that are ticked. A category with every item ticked is saved as the whole category, so new items in it get the extra too.
    const pick = new Map(), open = new Set();
    M.menu.sections.forEach(s => s.groups.forEach(g => {
      const all = x.groups.includes(g.id), ids = new Set(g.items.filter(it => all || x.items.includes(it.id)).map(it => it.id));
      pick.set(g.id, { all, ids }); if (ids.size && !all) open.add(g.id);
    }));
    const state = g => { const p = pick.get(g.id), n = g.items.length; return p.all || (n && p.ids.size === n) ? 'all' : p.ids.size ? 'some' : 'none'; };
    const tree = () => M.menu.sections.map(s => `<div class="xsec"><div class="xsec__h"><b>${esc(s.title)}</b><button class="link" type="button" data-sall="${esc(s.id)}">All</button><button class="link" type="button" data-snone="${esc(s.id)}">None</button></div>
      ${s.groups.map(g => { const st = state(g), p = pick.get(g.id); return `<div class="xgrp${st !== 'none' ? ' is-on' : ''}" data-g="${esc(g.id)}"><div class="xgrp__h"><label><input type="checkbox" data-xg${st === 'all' ? ' checked' : ''}${st === 'some' ? ' data-some' : ''}><b>${esc(g.title)}</b><small>${st === 'all' ? `all ${plural(g.items.length, 'item')}` : st === 'some' ? `${p.ids.size} of ${g.items.length}` : ''}</small></label>${g.items.length ? `<button class="link" type="button" data-xopen aria-expanded="${open.has(g.id)}">${open.has(g.id) ? 'Hide items' : 'Choose items'}</button>` : ''}</div>
        ${open.has(g.id) ? `<div class="xitems">${g.items.map(it => `<label><input type="checkbox" data-xi="${esc(it.id)}"${p.all || p.ids.has(it.id) ? ' checked' : ''}>${esc(it.name)}${it.hidden ? ' <em>hidden</em>' : ''}</label>`).join('')}</div>` : ''}</div>`; }).join('')}</div>`).join('');
    const b = modal(`<h2>${src ? esc(src.name) : 'New extra'}</h2><p>${src ? 'Changes go live when you publish.' : 'Something a customer can add to an item, for a price.'}</p><form class="modal__body js-f" novalidate>
      <div class="row2"><label class="field"><span>Name</span><input class="input" name="name" maxlength="40" required value="${esc(x.name)}" placeholder="Extra shot"></label><label class="field"><span>Name in Arabic</span><input class="input ar" name="ar" lang="ar" dir="rtl" maxlength="40" value="${esc(x.ar)}" placeholder="شوت إضافي"></label></div>
      <label class="field" style="max-width:190px"><span>Price it adds</span><span class="pr" style="width:auto"><div><input class="input" name="price" inputmode="decimal" value="${x.price == null ? '' : x.price}" placeholder="15"></div></span><small>Without VAT. Type 0 if it is free.</small></label>
      <div class="field"><span>Offered with</span><small>Tick a whole category, or open it and tick single items. A whole category includes items you add to it later.</small><div class="xtree js-tree">${tree()}</div></div>
      <div class="modal__f">${src ? '<button class="btn btn--bad js-del" type="button" style="margin-right:auto">Delete</button>' : ''}<button class="btn btn--ghost js-c" type="button">Cancel</button><button class="btn" type="submit">${src ? 'Done' : 'Add extra'}</button></div></form>`);
    const T = $('.js-tree', b), redraw = () => { T.innerHTML = tree(); $$('[data-some]', T).forEach(i => { i.indeterminate = true; }); };
    redraw(); if (!src) b.querySelector('[name="name"]').focus();
    const G = id => { for (const s of M.menu.sections) { const g = s.groups.find(k => k.id === id); if (g) return g; } };
    const setAll = (g, on) => { pick.set(g.id, { all: on, ids: new Set(on ? g.items.map(it => it.id) : []) }); };
    T.onchange = e => {
      const g = G(e.target.closest('.xgrp').dataset.g), p = pick.get(g.id), top = b.scrollTop;
      if (e.target.matches('[data-xg]')) setAll(g, e.target.checked);
      else { if (e.target.checked) p.ids.add(e.target.dataset.xi); else p.ids.delete(e.target.dataset.xi); p.all = p.ids.size === g.items.length; }
      const key = e.target.matches('[data-xg]') ? `[data-g="${CSS.escape(g.id)}"] [data-xg]` : `[data-xi="${CSS.escape(e.target.dataset.xi)}"]`;
      redraw(); b.scrollTop = top; const el = T.querySelector(key); if (el) el.focus({ preventScroll: true });
    };
    T.onclick = e => {
      const o = e.target.closest('[data-xopen]'), all = e.target.closest('[data-sall]'), none = e.target.closest('[data-snone]'), top = b.scrollTop;
      if (o) { const id = o.closest('.xgrp').dataset.g; if (open.has(id)) open.delete(id); else open.add(id); redraw(); b.scrollTop = top; const el = T.querySelector(`[data-g="${CSS.escape(id)}"] [data-xopen]`); if (el) el.focus({ preventScroll: true }); }
      if (all || none) { M.menu.sections.find(s => s.id === (all || none).dataset[all ? 'sall' : 'snone']).groups.forEach(g => setAll(g, !!all)); redraw(); b.scrollTop = top; }
    };
    $('.js-c', b).onclick = closeModal;
    if (src) $('.js-del', b).onclick = async () => {
      if (!await ask('Delete ' + src.name + '?', 'Customers stop seeing it when you publish. Past orders keep it. If you only ran out, switch it off instead.', 'Delete', true)) return;
      M.menu.extras.splice(M.menu.extras.indexOf(src), 1); closeModal(); repaintList();
    };
    $('.js-f', b).onsubmit = e => {
      e.preventDefault(); const f = e.target, name = f.name.value.trim(), price = parseX(f.price.value);
      if (!name) { toast('Give the extra a name.', true); return f.name.focus(); }
      if (price == null) { toast('Type the price it adds. 0 if it is free.', true); return f.price.focus(); }
      x.name = name; x.ar = f.ar.value.trim(); x.price = price; x.groups = []; x.items = [];
      M.menu.sections.forEach(s => s.groups.forEach(g => { const st = state(g), p = pick.get(g.id); if (st === 'all') x.groups.push(g.id); else if (st === 'some') g.items.forEach(it => { if (p.ids.has(it.id)) x.items.push(it.id); }); }));
      if (src) M.menu.extras[M.menu.extras.indexOf(src)] = x;
      else { const used = new Set(M.menu.extras.map(k => k.id)), base = slug(name) || 'extra'; let id = base, n = 2; while (used.has(id)) id = base + '-' + n++; x.id = id; M.menu.extras.push(x); }
      closeModal(); if (M.mode === 'extras') repaintList(); else paint();
    };
  }

  /* ---------- category and section text ---------- */
  function editGroup(g, s) {
    const b = modal(`<h2>${g ? 'Rename category' : 'New category in ' + esc(s.title)}</h2><form class="modal__body js-f">
      <label class="field"><span>Name</span><input class="input" name="title" maxlength="50" required value="${esc(g ? g.title : '')}"></label>
      <label class="field"><span>Name in Arabic</span><input class="input ar" name="ar" lang="ar" dir="rtl" maxlength="50" value="${esc(g ? g.ar : '')}"></label>
      <label class="field"><span>Short line under the name (optional)</span><input class="input" name="desc" maxlength="200" value="${esc(g ? g.desc || '' : '')}"></label>
      <div class="modal__f">${g ? `<button class="btn btn--bad js-del" type="button" style="margin-right:auto">Delete category</button>` : ''}<button class="btn btn--ghost js-c" type="button">Cancel</button><button class="btn" type="submit">${g ? 'Done' : 'Add category'}</button></div></form>`);
    $('.js-c', b).onclick = closeModal;
    if (g) $('.js-del', b).onclick = () => { if (g.items.length) return toast(`Move or delete the ${plural(g.items.length, 'item')} in “${g.title}” first.`, true); s.groups.splice(s.groups.indexOf(g), 1); closeModal(); repaintList(); };
    $('.js-f', b).onsubmit = e => {
      e.preventDefault(); const f = e.target, title = f.title.value.trim(); if (!title) return;
      if (g) { g.title = title; g.ar = f.ar.value.trim(); if (f.desc.value.trim()) g.desc = f.desc.value.trim(); else delete g.desc; }
      else { let id = slug(title) || 'category', n = 2; const used = new Set(M.menu.sections.flatMap(x => x.groups.map(y => y.id))); const base = id; while (used.has(id)) id = base + '-' + n++; const ng = { id, title, ar: f.ar.value.trim(), items: [] }; if (f.desc.value.trim()) ng.desc = f.desc.value.trim(); s.groups.push(ng); }
      closeModal(); repaintList();
    };
  }
  function editSection(s) {
    const b = modal(`<h2>${esc(s.title)} heading</h2><p>The text at the top of this part of the menu page.</p><form class="modal__body js-f">
      <div class="row2"><label class="field"><span>Title</span><input class="input" name="title" maxlength="40" required value="${esc(s.title)}"></label><label class="field"><span>Title in Arabic</span><input class="input ar" name="ar" lang="ar" dir="rtl" maxlength="40" value="${esc(s.ar)}"></label></div>
      <label class="field"><span>When it is served</span><input class="input" name="when" maxlength="60" value="${esc(s.when || '')}"></label>
      <label class="field"><span>Introduction</span><textarea class="area" name="intro" maxlength="300">${esc(s.intro || '')}</textarea></label>
      <div class="modal__f"><button class="btn btn--ghost js-c" type="button">Cancel</button><button class="btn" type="submit">Done</button></div></form>`);
    $('.js-c', b).onclick = closeModal;
    $('.js-f', b).onsubmit = e => { e.preventDefault(); const f = e.target; s.title = f.title.value.trim() || s.title; s.ar = f.ar.value.trim(); s.when = f.when.value.trim(); s.intro = f.intro.value.trim(); closeModal(); paint(); };
  }

  /* ---------- one item ---------- */
  const TAGS = [['v', 'Vegetarian'], ['n', 'Contains nuts'], ['new', 'New'], ['soon', 'Coming soon (cannot be ordered)']];
  function loadImage(file) { return new Promise((res, rej) => { const fr = new FileReader(); fr.onerror = () => rej(new Error('Could not read that file.')); fr.onload = () => { const im = new Image(); im.onload = () => res(im); im.onerror = () => rej(new Error('That file is not a photo we can use. Try a PNG or JPG.')); im.src = fr.result; }; fr.readAsDataURL(file); }); }
  async function upload(file) {
    if (!/^image\/(png|jpeg|webp)$/.test(file.type)) throw new Error('Use a PNG, JPG or WebP photo.');
    const im = await loadImage(file), photo = file.type === 'image/jpeg';
    const make = size => {   // cut-outs (PNG, WebP) keep their shape and transparency; a JPG photo is cropped to a square
      const c = document.createElement('canvas'); c.width = c.height = size; const x = c.getContext('2d'), k = (photo ? Math.max : Math.min)(size / im.width, size / im.height), w = im.width * k, h = im.height * k;
      x.imageSmoothingQuality = 'high'; x.drawImage(im, (size - w) / 2, (size - h) / 2, w, h);
      let url = c.toDataURL('image/webp', 0.9); if (!url.startsWith('data:image/webp')) url = photo ? c.toDataURL('image/jpeg', 0.88) : c.toDataURL('image/png'); return url;
    };
    return (await api('image', { large: make(900), small: make(240) })).img;
  }
  function editItem(src, groupId) {
    const isNew = !src, d = src ? clone(src) : { id: '', name: '', ar: '', desc: '' };
    let group = groupId, busy = false;
    const others = []; each(M.menu, (it, g) => { if (!src || it.id !== src.id) others.push([it.id, it.name, g.title]); });
    const photo = (key, name, label, note) => `<div class="photo"><div class="photo__img" style="${name ? `background-image:url(/assets/menu/${esc(name)}-s.webp)` : ''}">${name ? '' : 'No photo'}</div><div class="photo__b"><b class="lbl">${label}</b><div style="display:flex;gap:8px"><button class="btn btn--ghost btn--sm" type="button" data-ph="${key}">${name ? 'Replace' : 'Upload'}</button>${name ? `<button class="btn btn--ghost btn--sm" type="button" data-phx="${key}">Remove</button>` : ''}</div><span class="hint">${note}</span></div></div>`;
    const body = () => {
      const both = d.serve && d.serve.length === 2, keys = both ? [['hot', 'Hot'], ['iced', 'Iced']] : [['', 'Price']];
      return `<div class="row2"><label class="field"><span>Name</span><input class="input" data-f="name" maxlength="60" value="${esc(d.name)}" placeholder="Flat White"></label><label class="field"><span>Name in Arabic</span><input class="input ar" data-f="ar" lang="ar" dir="rtl" maxlength="60" value="${esc(d.ar)}" placeholder="فلات وايت"></label></div>
        <label class="field"><span>Description</span><textarea class="area" data-f="desc" maxlength="240" placeholder="One or two short sentences.">${esc(d.desc)}</textarea></label>
        <label class="field"><span>Category</span><select class="select" data-f="group">${M.menu.sections.map(s => `<optgroup label="${esc(s.title)}">${s.groups.map(g => `<option value="${esc(g.id)}"${g.id === group ? ' selected' : ''}>${esc(g.title)}</option>`).join('')}</optgroup>`).join('')}</select></label>
        <div class="field"><span>Served</span><div class="chk"><label><input type="checkbox" data-serve="hot"${d.serve && d.serve.includes('hot') ? ' checked' : ''}>Hot</label><label><input type="checkbox" data-serve="iced"${d.serve && d.serve.includes('iced') ? ' checked' : ''}>Iced</label></div><small>For drinks. Leave both off for food.</small></div>
        <hr><div class="field"><span>${both ? 'Prices' : 'Price'}</span><div style="display:flex;gap:10px;flex-wrap:wrap">${keys.map(([k, l]) => `<label class="pr" style="width:130px"><span>${l}</span><div><input class="input" inputmode="decimal" data-p="${k}" value="${getPrice(d, k) == null ? '' : getPrice(d, k)}" placeholder="—"></div></label>`).join('')}</div></div>
        <div class="field"><span>Flavours or fillings</span>${(d.options || []).map((o, i) => `<div class="optrow" data-oi="${i}"><input class="input" data-ol maxlength="30" value="${esc(o[0])}" placeholder="Name" aria-label="Flavour name"><div class="pr" style="width:auto"><div><input class="input" inputmode="decimal" data-op value="${o[2] == null ? '' : o[2]}" placeholder="same" aria-label="Flavour price"></div></div><button class="photo__img" type="button" data-ph="opt:${i}" title="Photo for this flavour" style="${o[1] ? `background-image:url(/assets/menu/${esc(o[1])}-s.webp)` : ''}">${o[1] ? '' : '+'}</button>${icon('x', 'orm', 'Remove this flavour')}</div>`).join('')}
          <div><button class="btn btn--ghost btn--sm" type="button" data-oadd>Add a flavour</button></div><small>Customers pick one. Leave a flavour's price empty to use the price above. Tap the square to give a flavour its own photo.</small></div>
        <div class="field"><span>Extras</span><small>${(() => { const g = findG(group), xs = g && d.id ? M.menu.extras.filter(x => fitsX(x, d, g.g)) : g ? M.menu.extras.filter(x => x.groups.includes(g.g.id)) : []; return xs.length ? 'Customers can add: ' + xs.map(x => esc(x.name) + ' (' + xp(x) + ')' + (x.off ? ', switched off' : '')).join(' · ') + '.' : 'No extras are offered with this item.'; })()} You change this under Menu and prices, Extras.</small></div>
        <hr>${photo('img', d.img, d.serve && d.serve.length === 2 ? 'Photo (hot)' : 'Photo', 'Square. A cut-out on a transparent background (PNG) matches the rest of the menu.')}
        ${d.serve && d.serve.includes('iced') ? photo('iced', d.iced, 'Photo (iced)', 'Shown when the menu is switched to Iced.') : ''}
        <hr><div class="field"><span>Labels</span><div class="chk">${TAGS.map(([k, l]) => `<label><input type="checkbox" data-tag="${k}"${(d.tags || []).includes(k) ? ' checked' : ''}>${l}</label>`).join('')}</div></div>
        <label class="field"><span>Goes well with</span><select class="select" data-f="pairs"><option value="">Nothing suggested</option>${others.map(o => `<option value="${esc(o[0])}"${d.pairs === o[0] ? ' selected' : ''}>${esc(o[1])} · ${esc(o[2])}</option>`).join('')}</select><small>Suggested next to this item on the menu page.</small></label>
        <div class="set" style="border:0;padding:0"><div><b>Hide from the menu</b><p>Keeps the item here but takes it off the website.</p></div><label class="sw"><input type="checkbox" data-hidden${d.hidden ? ' checked' : ''}><i></i></label></div>
        ${isNew ? '' : '<hr><div><button class="btn btn--bad btn--sm" type="button" data-del>Delete this item</button></div>'}<input type="file" accept="image/png,image/jpeg,image/webp" hidden data-file>`;
    };
    const p = drawer(`<div class="drawer__h"><div><h2>${isNew ? 'New item' : esc(src.name)}</h2><p>${isNew ? 'It appears on the website after you publish.' : 'Changes go live when you publish.'}</p></div>${icon('x', 'close', 'Close')}</div><div class="drawer__b js-b"></div><div class="drawer__f"><button class="btn btn--ghost" type="button" data-cancel>Cancel</button><button class="btn" type="button" data-done>${isNew ? 'Add to the menu' : 'Done'}</button></div>`);
    const B = $('.js-b', p), draw = () => { B.innerHTML = body(); };
    function sync() {   // read every field back into the draft before the form is redrawn or saved
      $$('[data-f]', B).forEach(i => { if (i.dataset.f === 'group') group = i.value; else if (i.dataset.f === 'pairs') { if (i.value) d.pairs = i.value; else delete d.pairs; } else d[i.dataset.f] = i.value; });
      const serve = $$('[data-serve]', B).filter(i => i.checked).map(i => i.dataset.serve);
      const old = { hot: getPrice(d, d.serve && d.serve.length === 2 ? 'hot' : ''), iced: getPrice(d, d.serve && d.serve.length === 2 ? 'iced' : '') };
      $$('[data-p]', B).forEach(i => { const v = parse(i.value); if (i.dataset.p) old[i.dataset.p] = v; else old.hot = old.iced = v; });
      if (serve.length) d.serve = serve; else delete d.serve;
      delete d.price;
      if (serve.length === 2) { setPrice(d, 'hot', old.hot); setPrice(d, 'iced', old.iced); } else { const v = serve[0] === 'iced' ? (old.iced != null ? old.iced : old.hot) : (old.hot != null ? old.hot : old.iced); if (v != null) d.price = v; }
      $$('.optrow', B).forEach(r => { const o = d.options[+r.dataset.oi]; o[0] = $('[data-ol]', r).value; const v = parse($('[data-op]', r).value); if (v == null) o.length = 2; else o[2] = v; });
      const tags = $$('[data-tag]', B).filter(i => i.checked).map(i => i.dataset.tag); if (tags.length) d.tags = tags; else delete d.tags;
      if ($('[data-hidden]', B).checked) d.hidden = true; else delete d.hidden;
      if (!serve.includes('iced')) delete d.iced;
    }
    draw(); if (isNew) setTimeout(() => $('[data-f="name"]', B).focus(), 80);
    let target = '';
    B.addEventListener('change', async e => {
      if (e.target.matches('[data-serve]')) { sync(); draw(); }
      if (e.target.matches('[data-file]') && e.target.files[0]) {
        if (busy) return; busy = true; sync(); toast('Uploading the photo…');
        try { const name = await upload(e.target.files[0]); if (target.startsWith('opt:')) d.options[+target.slice(4)][1] = name; else d[target] = name; toast('Photo added.'); } catch (x) { oops(x); }
        busy = false; draw();
      }
    });
    p.onclick = async e => {
      const t = e.target;
      if (t.closest('[data-act="close"]') || t.closest('[data-cancel]')) return closeDrawer();
      const ph = t.closest('[data-ph]'); if (ph) { target = ph.dataset.ph; const f = $('[data-file]', B); f.value = ''; return f.click(); }
      const phx = t.closest('[data-phx]'); if (phx) { sync(); delete d[phx.dataset.phx]; return draw(); }
      if (t.closest('[data-oadd]')) { sync(); (d.options = d.options || []).push(['', null]); draw(); const rows = $$('.optrow [data-ol]', B); return rows[rows.length - 1].focus(); }
      const rm = t.closest('[data-act="orm"]'); if (rm) { sync(); d.options.splice(+rm.closest('.optrow').dataset.oi, 1); if (!d.options.length) delete d.options; return draw(); }
      if (t.closest('[data-del]')) {
        if (!await ask('Delete ' + src.name + '?', 'It comes off the menu when you publish. Past orders and reports keep it. If you might bring it back, hide it instead.', 'Delete', true)) return;
        const f = find(src.id); f.g.items.splice(f.i, 1); closeDrawer(); return repaintList();
      }
      if (t.closest('[data-done]')) {
        sync(); d.name = d.name.trim(); d.ar = d.ar.trim(); d.desc = d.desc.trim();
        if (!d.name) { toast('Give the item a name.', true); return $('[data-f="name"]', B).focus(); }
        if ((d.options || []).some(o => !o[0].trim())) return toast('Every flavour needs a name, or remove the empty one.', true);
        (d.options || []).forEach(o => { o[0] = o[0].trim(); });
        const G = findG(group); if (!G) return toast('Pick a category.', true);
        if (isNew) { const used = new Set(); each(M.menu, it => used.add(it.id)); let id = slug(d.name) || 'item', n = 2; const base = id; while (used.has(id)) id = base + '-' + n++; d.id = id; G.g.items.push(d); M.sec = M.sec === 'all' ? 'all' : G.s.id; }
        else { const f = find(src.id); if (f.g.id === group) f.g.items[f.i] = d; else { f.g.items.splice(f.i, 1); G.g.items.push(d); } }
        closeDrawer(); M.q = ''; paint();
        const el = view.querySelector(`.it[data-id="${CSS.escape(d.id)}"]`); if (el) el.scrollIntoView({ block: 'center', behavior: 'smooth' });
      }
    };
  }

  /* ---------- history ---------- */
  function history() {
    const b = modal(`<h2>Menu history</h2><p>Every time you publish, the version it replaced is kept here (the last 25). Restoring one publishes it straight away.</p>
      <div class="modal__body"><ul class="changes">${M.versions.map(v => `<li style="display:flex;justify-content:space-between;gap:12px;align-items:center"><span>${v.rev === 0 ? 'The starting menu' : 'Published ' + esc(cairoStamp(v.at))}<br><small class="hint">${v.items} items · replaced ${esc(cairoStamp(v.replacedAt))}</small></span><button class="btn btn--ghost btn--sm" type="button" data-r="${v.rev}">Restore</button></li>`).join('') || '<li>No earlier versions yet. They appear after your first publish.</li>'}
        <li style="display:flex;justify-content:space-between;gap:12px;align-items:center"><span>The original menu<br><small class="hint">As it was built into the website, with the starting prices</small></span><button class="btn btn--ghost btn--sm" type="button" data-r="default">Restore</button></li></ul></div>
      <div class="modal__f"><button class="btn btn--ghost js-c" type="button">Close</button></div>`);
    $('.js-c', b).onclick = closeModal;
    b.onclick = async e => {
      const r = e.target.closest('[data-r]'); if (!r) return;
      if (RA.dirty()) return toast('Publish or discard your current changes first.', true);
      b.onclick = null;
      if (!await ask('Restore this version?', 'It replaces the menu that is live now. The live one is kept in History, so you can go back.', 'Restore and publish')) return;
      try { const d = await api('menu', { restore: r.dataset.r === 'default' ? 'default' : +r.dataset.r }); adopt(d); paint(); toast(d.changes.length ? 'Restored and published.' : 'That version is the same as the live menu.'); } catch (x) { oops(x); }
    };
  }

  /* ---------- the view ---------- */
  RA.views.menu = async function (arg) {
    if (!M.loaded) { view.innerHTML = '<div class="skel"></div><div class="skel" style="margin-top:16px;height:320px"></div>'; adopt(await api('menu')); }
    if (arg === 'prices') { M.mode = 'prices'; M.sec = 'all'; }
    if (arg === 'extras') M.mode = 'extras';
    paint();
  };
  window.addEventListener('hashchange', () => setTimeout(pub, 0));
  RA.start();
})();
