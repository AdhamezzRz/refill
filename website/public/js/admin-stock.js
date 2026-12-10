/* REFILL · admin panel: Inventory. What is on the shelf, what every drink uses, what it costs to make.
   The server side is stock.js. Quantities are kept in the unit you buy in (a bag); recipes measure in a smaller one (grams). */
(function () {
  'use strict';
  const RA = window.RA, { $, $$, esc, api, toast, oops, modal, closeModal, drawer, closeDrawer, ask, plural, cairoStamp, dayShort } = RA;
  const view = $('.js-view');
  const UNITS = ['bag', 'bottle', 'carton', 'box', 'pack', 'sleeve', 'tin', 'jar', 'kg', 'litre', 'piece'], USES = ['g', 'ml', 'piece'];
  const TABS = [['overview', 'Overview'], ['items', 'Items'], ['recipes', 'Recipes and costs'], ['purchases', 'Purchases'], ['counts', 'Counts'], ['history', 'History'], ['suppliers', 'Suppliers']];
  const TYPE_PILL = { purchase: 'good', sale: 'plain', waste: 'bad', adjust: 'warn', count: 'warn', opening: 'mute' };
  let D = null, tab = 'overview';
  const F = { q: '', cat: '', arch: false }, RF = { q: '', only: false }, H = { from: '', to: '', item: '', type: '' };

  /* ---------- small helpers ---------- */
  const n3 = n => Math.round((Number(n) || 0) * 1000) / 1000, n2 = n => Math.round((Number(n) || 0) * 100) / 100;
  const q3 = n => n3(n).toLocaleString('en-US', { maximumFractionDigits: 3 });
  const money = n => { n = n2(n); return n.toLocaleString('en-US', n % 1 ? { minimumFractionDigits: 2, maximumFractionDigits: 2 } : { maximumFractionDigits: 0 }); };
  const fine = n => n > 0 && n < 1 ? String(Number(n.toFixed(4))) : money(n);   // the cost of one gram needs more than two decimals
  const signed = n => (n > 0 ? '+' : n < 0 ? '−' : '') + q3(Math.abs(n));
  const signedMoney = n => (n > 0 ? '+' : n < 0 ? '−' : '') + money(Math.abs(n));
  const item = id => D.items.find(i => i.id === id) || null;
  const live = () => D.items.filter(i => !i.archived).sort((a, b) => a.name.localeCompare(b.name));
  const sup = id => D.suppliers.find(s => s.id === id) || null;
  const byName = s => { s = String(s || '').trim().toLowerCase(); return s ? live().find(i => i.name.toLowerCase() === s) || null : null; };
  const perUse = it => it.cost / it.factor;
  const num = v => { const s = String(v == null ? '' : v).replace(',', '.').trim(), n = Number(s); return s === '' || !isFinite(n) ? null : n; };
  const pct = (cost, price) => price > 0 ? Math.round(cost / price * 1000) / 10 : null;
  const dlist = () => `<datalist id="stk-items">${live().map(i => `<option value="${esc(i.name)}"></option>`).join('')}</datalist>`;
  const wa = p => { let d = String(p || '').replace(/\D/g, ''); if (d.startsWith('00')) d = d.slice(2); else if (d.startsWith('0')) d = '2' + d; return d; };
  const qty = (it, n) => `<span class="${n < 0 ? 'stk-neg' : ''}">${q3(n)}</span> ${esc(it.unit)}`;
  const flag = it => it.qty < 0 ? '<span class="pill pill--bad">Below zero</span>' : it.low > 0 && it.qty <= it.low ? '<span class="pill pill--warn">Low</span>' : '';
  const units = (n, u) => n === 1 || /^(kg|g|ml|l|oz|lb)$/i.test(u) || /s$/i.test(u) ? u : u + (/(x|ch|sh)$/i.test(u) ? 'es' : 's');   // 4 bottles, 2 boxes, 3 kg
  const whole = n => Math.round(Number(n) || 0).toLocaleString('en-US');
  const closer = '<button class="btn btn--ghost btn--sm" data-close type="button">Close</button>';
  const range = (list, f) => { list = list.filter(x => x != null); if (!list.length) return '—'; const a = Math.min(...list), b = Math.max(...list); return a === b ? f(a) : `${f(a)} to ${f(b)}`; };
  async function post(body, msg) {
    D = await api('stock', body);
    if (D.soldOut) toast(`${msg ? msg + '. ' : ''}Out of stock: ${D.soldOut.join(', ')} now ${D.soldOut.length === 1 ? 'shows' : 'show'} “Sold out” on the menu`); else if (msg) toast(msg);
    return D;
  }
  const busy = async (btn, fn) => { if (btn.disabled) return; btn.disabled = true; try { await fn(); } catch (e) { oops(e); } finally { btn.disabled = false; } };
  async function copy(text) {
    try { await navigator.clipboard.writeText(text); } catch (e) { const t = document.createElement('textarea'); t.value = text; document.body.appendChild(t); t.select(); try { document.execCommand('copy'); } catch (x) { /* nothing more to try */ } t.remove(); }
    toast('Copied. Paste it in WhatsApp or a message.');
  }
  /* lines you type one after another (recipes, purchases): Enter walks through the boxes and starts the next line */
  function rowsUi(box, html, changed) {
    const add = (data, focus) => { box.insertAdjacentHTML('beforeend', html(data || {})); const r = box.lastElementChild; if (focus) r.querySelector('[data-n]').focus(); return r; };
    const ensure = () => { const last = box.lastElementChild; if (!last || last.querySelector('[data-n]').value.trim()) add(); };
    box.addEventListener('input', e => { const r = e.target.closest('[data-row]'); if (r) { r.classList.remove('is-bad'); changed(r, e.target); ensure(); } });
    box.addEventListener('change', e => { const r = e.target.closest('[data-row]'); if (r) changed(r, e.target, true); });
    box.addEventListener('keydown', e => {
      if (e.key !== 'Enter' || !e.target.matches('input')) return; e.preventDefault();
      const r = e.target.closest('[data-row]'), ins = $$('input', r), i = ins.indexOf(e.target);
      if (i < ins.length - 1) { ins[i + 1].focus(); ins[i + 1].select(); return; }
      ensure(); (r.nextElementSibling || add()).querySelector('[data-n]').focus();
    });
    box.addEventListener('click', e => { const x = e.target.closest('[data-del]'); if (!x) return; x.closest('[data-row]').remove(); ensure(); changed(null); });
    return { add, ensure, fill(list) { box.innerHTML = ''; list.forEach(d => add(d)); ensure(); } };
  }

  /* ---------- the page ---------- */
  RA.views.stock = async function () {
    if (!view.querySelector('.js-stock')) view.innerHTML = '<div class="skel"></div><div class="skel" style="margin-top:16px;height:260px"></div>';
    D = await api('stock'); if (!RA.is('stock')) return;
    paint();
  };
  function paint() {
    view.innerHTML = `<div class="js-stock stk">
      <header class="head"><div><h1>Inventory</h1><p>What is on the shelf, what every drink uses and what it costs to make. Paid orders take their ingredients off by themselves.</p></div>
        <div class="head__r"><button class="btn btn--ghost js-waste" type="button">Record waste</button><button class="btn js-buy" type="button">Receive a purchase</button></div></header>
      <div class="mtools"><div class="seg js-tabs">${TABS.map(t => `<button type="button" data-tab="${t[0]}" class="${tab === t[0] ? 'is-on' : ''}">${t[1]}${t[0] === 'overview' && D.overview.low.length ? `<b>${D.overview.low.length}</b>` : ''}</button>`).join('')}</div></div>
      <div class="js-body"></div></div>`;
    $('.js-tabs').onclick = e => { const b = e.target.closest('[data-tab]'); if (b) { tab = b.dataset.tab; paint(); } };
    $('.js-waste').onclick = () => needItems() && wasteModal();
    $('.js-buy').onclick = () => needItems() && buyDrawer();
    const on = $('.js-tabs .is-on'); if (on && on.scrollIntoView) on.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    show();
  }
  const needItems = () => { if (live().length) return true; toast('Add the things you buy first, under Items.', true); return false; };
  const show = () => ({ overview, items, recipes, purchases, counts, history, suppliers })[tab]();
  const go = t => { tab = t; paint(); };

  /* ---------- overview ---------- */
  function overview() {
    const o = D.overview, box = $('.js-body'), m = o.month;
    if (!D.items.length) {
      box.innerHTML = `<section class="card"><div class="card__b"><div class="empty stk-start"><b>Set up your stock room</b>Three steps, and after that every sale counts itself.
        <ol><li><b>Add what you buy.</b> Beans, milk, syrups, cups. Say how you buy it (a bag) and how a recipe measures it (grams).</li>
        <li><b>Write the recipes.</b> What one latte uses. You will see what each item costs to make and what it earns.</li>
        <li><b>Receive and count.</b> Enter a purchase when it arrives, and count the shelf now and then. Paid orders take their ingredients off by themselves.</li></ol>
        <p><button class="btn js-first" type="button">Add the first item</button></p></div></div></section>`;
      $('.js-first').onclick = () => itemDrawer(null); return;
    }
    const k = (label, val, unit, sub) => `<div class="card kpi"><p>${label}</p><b class="num">${val}${unit ? `<small>${unit}</small>` : ''}</b><span>${sub}</span></div>`;
    const groups = new Map(); o.low.forEach(l => { if (!groups.has(l.supplier)) groups.set(l.supplier, []); groups.get(l.supplier).push(l); });
    const lowHtml = [...groups].map(([sid, list]) => { const s = sup(sid); return `<div class="stk-grp"><div class="stk-grp__h"><b>${s ? esc(s.name) : 'No supplier set'}</b><span class="gap"></span>
        ${s && s.phone ? `<a class="btn btn--ghost btn--sm" target="_blank" rel="noopener" href="https://wa.me/${esc(wa(s.phone))}?text=${encodeURIComponent(orderText(s, list))}">WhatsApp</a>` : ''}<button class="btn btn--ghost btn--sm" type="button" data-copy="${esc(sid)}">Copy the order</button></div>
        <ul class="rank">${list.map(l => `<li><i>${l.qty <= 0 ? '!' : '↓'}</i><span>${esc(l.name)}<small><span class="${l.qty < 0 ? 'stk-neg' : ''}">${q3(l.qty)}</span> ${esc(l.unit)} left · alert at ${q3(l.low)}</small></span><b>Order ${l.order}<small>${esc(units(l.order, l.unit))}</small></b></li>`).join('')}</ul></div>`; }).join('');
    const lc = o.lastCount;
    box.innerHTML = `<div class="grid g4">
        ${k('On the shelf', whole(o.value), 'EGP', `${plural(live().length, 'item')}, at what you paid`)}
        ${k('Running low', o.low.length, '', o.low.length ? 'At or under their low level' : 'Everything is above its low level')}
        ${k('Waste this month', whole(m.waste), 'EGP', m.consumption > 0 && m.waste <= m.consumption ? `${Math.round(m.waste / m.consumption * 100)}% of what sales used` : 'Spills, expired and made wrong')}
        ${k('Bought this month', whole(m.purchases), 'EGP', `Sales used ${whole(m.consumption)} EGP of stock`)}
      </div>
      ${o.noRecipe ? `<p class="note" style="margin-top:16px"><b>${o.noRecipe} of ${plural(o.menuItems, 'menu item')}</b> ${o.noRecipe === 1 ? 'has' : 'have'} no recipe yet, so selling ${o.noRecipe === 1 ? 'it' : 'them'} does not move the stock. <button class="link js-to-recipes" type="button">Write the recipes</button></p>` : ''}
      <div class="grid g21" style="margin-top:16px;align-items:start">
        <section class="card"><div class="card__h"><h2>Running low</h2>${o.low.length ? '<button class="link js-buy2" type="button">Receive a purchase</button>' : ''}</div>
          <div class="card__b">${lowHtml || '<div class="empty"><b>Nothing to order</b>Give an item a low level and it shows up here when it is time to order, with how many to buy.</div>'}</div></section>
        <div class="grid">
          <section class="card"><div class="card__h"><h2>Last count</h2><button class="link js-to-counts" type="button">Count now</button></div>
            <div class="card__b">${lc ? `<p class="hint">${esc(cairoStamp(lc.at))}${lc.by ? ' by ' + esc(lc.by) : ''} · differences worth <b class="${lc.value < 0 ? 'stk-neg' : ''}">${signedMoney(lc.value)} EGP</b></p>
              ${lc.lines.length ? `<ul class="rank" style="margin-top:8px">${lc.lines.map((l, i) => `<li><i>${i + 1}</i><span>${esc(l.name)}<small>expected ${q3(l.expected)}, counted ${q3(l.counted)} ${esc(l.unit)}</small></span><b class="${l.value < 0 ? 'stk-neg' : ''}">${signedMoney(l.value)}<small>EGP</small></b></li>`).join('')}</ul>` : '<p style="margin-top:8px">Everything matched.</p>'}`
              : '<div class="empty" style="padding:14px 0"><b>No count yet</b>Count the shelf once a week to catch what goes missing.</div>'}</div></section>
          <section class="card"><div class="card__h"><h2>Latest movements</h2><button class="link js-to-history" type="button">All history</button></div>
            <div class="card__b">${D.recent.length ? `<ul class="rank stk-recent">${D.recent.slice(0, 7).map(mv => { const it = item(mv.item); return `<li><i></i><span>${it ? esc(it.name) : 'Removed item'}<small>${esc(D.types[mv.type] || mv.type)} · ${esc(cairoStamp(mv.at))}</small></span><b class="${mv.qty < 0 ? '' : 'stk-pos'}">${signed(mv.qty)}<small>${it ? esc(it.unit) : ''}</small></b></li>`; }).join('')}</ul>` : '<p class="hint">Nothing has moved yet.</p>'}</div></section>
        </div>
      </div>
      <section class="card"><div class="card__b"><div class="set"><div><b>Mark menu items sold out when an ingredient runs out</b><p>When the last of an ingredient is used, every menu item made with it shows “Sold out today” on the website. You switch them back on yourself, in Menu, when the delivery arrives.</p></div>
        <div><label class="sw"><input type="checkbox" class="js-auto"${D.settings.autoSoldOut ? ' checked' : ''} aria-label="Mark menu items sold out when an ingredient runs out"><i></i></label></div></div></div></section>`;
    box.onclick = e => { const c = e.target.closest('[data-copy]'); if (c) copy(orderText(sup(c.dataset.copy), groups.get(c.dataset.copy))); };
    const to = (cls, t) => { const b = $(cls); if (b) b.onclick = () => go(t); };
    to('.js-to-recipes', 'recipes'); to('.js-to-counts', 'counts'); to('.js-to-history', 'history');
    if ($('.js-buy2')) $('.js-buy2').onclick = () => buyDrawer();
    $('.js-auto').onchange = async e => { try { await post({ settings: { autoSoldOut: e.target.checked } }, e.target.checked ? 'Switched on' : 'Switched off'); } catch (x) { oops(x); e.target.checked = !e.target.checked; } };
  }
  const orderText = (s, list) => `Hello${s && s.contact ? ' ' + s.contact : ''}, this is Refill. We would like to order:\n${list.map(l => `• ${l.order} ${units(l.order, l.unit)} ${l.name}`).join('\n')}\nThank you.`;

  /* ---------- items ---------- */
  function items() {
    const box = $('.js-body'), cats = [...new Set(D.items.map(i => i.category).filter(Boolean))].sort(), archived = D.items.filter(i => i.archived).length;
    box.innerHTML = `<div class="mtools"><label class="search"><svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/></svg><input class="input js-q" type="search" placeholder="Find an item" value="${esc(F.q)}" aria-label="Find an item"></label>
        <select class="select js-cat" style="width:auto" aria-label="Category"><option value="">Every category</option>${cats.map(c => `<option${F.cat === c ? ' selected' : ''}>${esc(c)}</option>`).join('')}</select>
        ${archived ? `<label class="ck"><input type="checkbox" class="js-arch"${F.arch ? ' checked' : ''}> Show archived (${archived})</label>` : ''}
        <span class="gap"></span><a class="btn btn--ghost btn--sm" href="/api/admin/stock?export=items">Excel file</a><button class="btn js-new" type="button">New item</button></div>
      <section class="card"><div class="stk-scroll js-list"></div></section>
      <p class="hint" style="margin-top:14px">The stock is kept in the unit you buy in. “Low” is when to order; “order up to” is how much you like to have after the delivery.</p>`;
    const list = () => {
      const q = F.q.trim().toLowerCase(), rows = D.items.filter(i => (F.arch ? true : !i.archived) && (!F.cat || i.category === F.cat) && (!q || (i.name + ' ' + i.category).toLowerCase().includes(q))).sort((a, b) => a.name.localeCompare(b.name));
      $('.js-list').innerHTML = rows.length ? `<table class="tbl"><thead><tr><th>Item</th><th class="r">On the shelf</th><th class="r hide-s">Cost of one</th><th class="r">Worth</th><th class="r hide-s">Low · order up to</th></tr></thead><tbody>
        ${rows.map(i => { const s = sup(i.supplier); return `<tr class="go${i.archived ? ' is-off' : ''}" data-id="${i.id}"><td><b>${esc(i.name)}</b> ${i.archived ? '<span class="pill pill--mute">Archived</span>' : flag(i)}<small>${esc([i.category, s && s.name].filter(Boolean).join(' · ') || 'No category')}</small></td>
          <td class="r num">${qty(i, i.qty)}</td><td class="r num hide-s">${money(i.cost)}<small>for one ${esc(i.unit)}</small></td><td class="r num">${money(Math.max(0, i.qty) * i.cost)}</td><td class="r num hide-s">${i.low ? q3(i.low) : '—'} · ${i.par ? q3(i.par) : '—'}</td></tr>`; }).join('')}
        </tbody></table>` : `<div class="empty"><b>${D.items.length ? 'Nothing matches' : 'No items yet'}</b>${D.items.length ? 'Try another word or category.' : 'Add the things you buy and keep: beans, milk, syrups, cups.'}</div>`;
    };
    list();
    $('.js-q').oninput = e => { F.q = e.target.value; list(); };
    $('.js-cat').onchange = e => { F.cat = e.target.value; list(); };
    if ($('.js-arch')) $('.js-arch').onchange = e => { F.arch = e.target.checked; list(); };
    $('.js-new').onclick = () => itemDrawer(null);
    $('.js-list').onclick = e => { const r = e.target.closest('tr[data-id]'); if (r) itemDrawer(item(r.dataset.id)); };
  }
  function itemDrawer(it) {
    const isNew = !it, x = it || { name: '', category: '', unit: 'bag', use: 'g', factor: 1000, cost: '', costing: 'average', low: '', par: '', supplier: '' };
    const p = drawer(`<div class="drawer__h"><div><h2>${isNew ? 'New item' : esc(x.name)}</h2><p>${isNew ? 'Something you buy and keep on the shelf.' : `On the shelf: <b>${qty(x, x.qty)}</b>, worth ${money(Math.max(0, x.qty) * x.cost)} EGP`}</p></div>${closer}</div>
      <div class="drawer__b">
        ${isNew || x.archived ? '' : '<div class="stk-quick"><button class="btn btn--ghost btn--sm" data-do="adjust" type="button">Adjust the stock</button><button class="btn btn--ghost btn--sm" data-do="waste" type="button">Record waste</button><button class="btn btn--ghost btn--sm" data-do="history" type="button">Its history</button></div>'}
        <label class="field"><span>Name</span><input class="input" data-f="name" maxlength="60" value="${esc(x.name)}" placeholder="Espresso beans"></label>
        <label class="field"><span>Category</span><input class="input" data-f="category" maxlength="30" list="stk-cats" value="${esc(x.category)}" placeholder="Coffee"><datalist id="stk-cats">${[...new Set(D.cats.concat(D.items.map(i => i.category).filter(Boolean)))].map(c => `<option value="${esc(c)}"></option>`).join('')}</datalist></label>
        <div class="row2"><label class="field"><span>You buy and count it in</span><input class="input" data-f="unit" maxlength="16" list="stk-units" value="${esc(x.unit)}"><datalist id="stk-units">${UNITS.map(u => `<option value="${u}"></option>`).join('')}</datalist><small>A bag, a carton, a bottle, a piece.</small></label>
          <label class="field"><span>Recipes measure it in</span><input class="input" data-f="use" maxlength="16" list="stk-uses" value="${esc(x.use)}"><datalist id="stk-uses">${USES.map(u => `<option value="${u}"></option>`).join('')}</datalist><small>Grams, millilitres or pieces.</small></label></div>
        <label class="field js-fac"><span class="js-facl"></span><span class="unit"><input class="input" data-f="factor" inputmode="decimal" value="${esc(x.factor)}"><em class="js-face"></em></span><small>A 1 kg bag of beans measured in grams is 1000. A sleeve of 50 cups measured in pieces is 50.</small></label>
        <div class="row2"><label class="field"><span class="js-costl"></span><span class="unit"><input class="input" data-f="cost" inputmode="decimal" value="${esc(x.cost)}" placeholder="0"><em>EGP</em></span></label>
          <label class="field"><span>The cost follows</span><select class="select" data-f="costing"><option value="average"${x.costing !== 'fixed' ? ' selected' : ''}>My purchases (average)</option><option value="fixed"${x.costing === 'fixed' ? ' selected' : ''}>Only what I type here</option></select></label></div>
        <p class="note js-ex"></p>
        <div class="row2"><label class="field"><span>Low level</span><span class="unit"><input class="input" data-f="low" inputmode="decimal" value="${esc(x.low || '')}" placeholder="No alert"><em class="js-u"></em></span><small>Tell me to order when this many are left.</small></label>
          <label class="field"><span>Order up to</span><span class="unit"><input class="input" data-f="par" inputmode="decimal" value="${esc(x.par || '')}" placeholder="Optional"><em class="js-u"></em></span><small>How many you like to have after a delivery.</small></label></div>
        <label class="field"><span>Supplier</span><select class="select" data-f="supplier"><option value="">No supplier</option>${D.suppliers.map(s => `<option value="${s.id}"${x.supplier === s.id ? ' selected' : ''}>${esc(s.name)}</option>`).join('')}</select></label>
        ${isNew ? '<label class="field"><span>On the shelf now</span><span class="unit"><input class="input" data-f="qty" inputmode="decimal" placeholder="0"><em class="js-u"></em></span><small>What you have today. You can leave it and count later.</small></label>' : ''}
        ${isNew ? '' : `<div class="more"><button class="btn btn--bad btn--sm js-arch" type="button">${x.archived ? 'Bring it back' : 'Remove this item'}</button><p class="hint" style="margin-top:8px">${x.archived ? 'It will show in the lists again.' : 'An item with history is archived, so old reports stay right.'}</p></div>`}
      </div>
      <div class="drawer__f"><button class="btn btn--ghost" data-close type="button">Cancel</button><button class="btn js-save" type="button">${isNew ? 'Add the item' : 'Save'}</button></div>`);
    const f = k => p.querySelector(`[data-f="${k}"]`);
    const sync = () => {
      const unit = f('unit').value.trim().toLowerCase() || 'piece', use = f('use').value.trim().toLowerCase() || unit, same = unit === use, fac = same ? 1 : num(f('factor').value), cost = num(f('cost').value);
      $('.js-fac', p).hidden = same; $('.js-facl', p).textContent = `One ${unit} holds`; $('.js-face', p).textContent = use; $('.js-costl', p).textContent = `One ${unit} costs`;
      $$('.js-u', p).forEach(e => { e.textContent = unit; });
      $('.js-ex', p).innerHTML = same ? `Recipes use it by the <b>${esc(unit)}</b>${cost ? `, at <b>${money(cost)} EGP</b> each` : ''}.` : fac > 0 ? `<b>1 ${esc(unit)} = ${q3(fac)} ${esc(use)}</b>.${cost ? ` At ${money(cost)} EGP for one ${esc(unit)}, 1 ${esc(use)} costs <b>${fine(cost / fac)} EGP</b>.` : ''} A recipe that uses 18 ${esc(use)} takes ${q3(18 / fac)} ${esc(unit)} off the shelf.` : `Type how many ${esc(use)} are in one ${esc(unit)}.`;
    };
    sync(); $('.drawer__b', p).oninput = sync;
    if (isNew) f('name').focus();
    p.onclick = async e => {
      if (e.target.closest('[data-close]')) return closeDrawer();
      const d = e.target.closest('[data-do]');
      if (d) { closeDrawer(); if (d.dataset.do === 'adjust') adjustModal(it); else if (d.dataset.do === 'waste') wasteModal(it); else { H.item = it.id; H.type = ''; go('history'); } return; }
      if (e.target.closest('.js-arch')) {
        if (!x.archived && !await ask(`Remove ${x.name}?`, 'If it has history it is archived: it leaves the lists, and old reports keep it.', 'Remove', true)) return;
        try { await post({ itemAction: x.archived ? 'restore' : 'archive', id: x.id }, x.archived ? 'Brought back' : 'Removed'); closeDrawer(); show(); } catch (er) { oops(er); }
        return;
      }
      const b = e.target.closest('.js-save'); if (!b) return;
      busy(b, async () => {
        const body = { id: x.id }; $$('[data-f]', p).forEach(el => { body[el.dataset.f] = el.value; });
        await post({ item: body }, isNew ? 'Item added' : 'Saved'); closeDrawer(); if (tab === 'overview' || tab === 'items') paint(); else show();
      });
    };
  }
  function adjustModal(it) {
    let mode = 'set';
    const b = modal(`<h2>Adjust ${esc(it.name)}</h2><p>On the shelf now: <b>${q3(it.qty)} ${esc(it.unit)}</b>. This is for fixing a mistake. A delivery goes under Receive a purchase, a spill under Record waste.</p>
      <div class="modal__body"><div class="seg js-mode"><button type="button" class="is-on" data-m="set">Set it to</button><button type="button" data-m="add">Add</button><button type="button" data-m="remove">Take out</button></div>
        <label class="field"><span class="js-ql">The right number</span><span class="unit"><input class="input js-q" inputmode="decimal"><em>${esc(it.unit)}</em></span></label>
        <label class="field"><span>Why</span><input class="input js-why" maxlength="80" placeholder="Found a box in the back"></label></div>
      <div class="modal__f"><button class="btn btn--ghost" data-x type="button">Cancel</button><button class="btn js-ok" type="button">Save</button></div>`);
    $('.js-q', b).focus();
    b.onclick = e => {
      const m = e.target.closest('[data-m]');
      if (m) { mode = m.dataset.m; $$('[data-m]', b).forEach(x => x.classList.toggle('is-on', x === m)); $('.js-ql', b).textContent = mode === 'set' ? 'The right number' : mode === 'add' ? 'How many to add' : 'How many to take out'; $('.js-q', b).focus(); return; }
      if (e.target.closest('[data-x]')) return closeModal();
      const ok = e.target.closest('.js-ok'); if (ok) busy(ok, async () => { await post({ adjust: { item: it.id, mode, qty: $('.js-q', b).value, reason: $('.js-why', b).value } }, 'Stock adjusted'); closeModal(); paint(); });
    };
    $('.modal__body', b).onkeydown = e => { if (e.key === 'Enter' && e.target.matches('input')) $('.js-ok', b).click(); };
  }
  function wasteModal(pre) {
    let kind = 'item', temp = null;
    const made = D.costing.filter(c => c.has);
    const b = modal(`<h2>Record waste</h2><p>Something spilled, expired or was made wrong. It comes off the shelf and shows in the waste report.</p>
      <div class="modal__body">${dlist()}${made.length ? '<div class="seg js-kind"><button type="button" class="is-on" data-k="item">An ingredient</button><button type="button" data-k="menu">Something we made</button></div>' : ''}
        <div class="js-form" style="display:grid;gap:14px"></div>
        <div class="row2"><label class="field"><span>Reason</span><select class="select js-reason">${D.reasons.map(r => `<option>${esc(r)}</option>`).join('')}</select></label><label class="field"><span>Note</span><input class="input js-note" maxlength="200" placeholder="Optional"></label></div></div>
      <div class="modal__f"><button class="btn btn--ghost" data-x type="button">Cancel</button><button class="btn js-ok" type="button">Take it off the shelf</button></div>`);
    const form = $('.js-form', b);
    const draw = () => {
      if (kind === 'item') {
        form.innerHTML = `<label class="field"><span>What was wasted</span><input class="input js-n" list="stk-items" placeholder="Type the first letters" value="${pre ? esc(pre.name) : ''}"></label>
          <div class="row2"><label class="field"><span>How much</span><input class="input js-q" inputmode="decimal"></label><label class="field"><span>Measured in</span><select class="select js-unit"></select></label></div><p class="note js-prev" hidden></p>`;
        const setUnits = () => { const it = byName($('.js-n', b).value), s = $('.js-unit', b), was = s.value; s.innerHTML = it ? `<option value="unit">${esc(it.unit)}</option>${it.use !== it.unit ? `<option value="use">${esc(it.use)}</option>` : ''}` : '<option value="">Pick the item first</option>'; if (was && [...s.options].some(o => o.value === was)) s.value = was; else if (it && it.use !== it.unit) s.value = 'use'; };
        const prev = () => { const it = byName($('.js-n', b).value), q = num($('.js-q', b).value), n = it && q > 0 ? ($('.js-unit', b).value === 'use' ? q / it.factor : q) : 0, el = $('.js-prev', b), over = n > 0 && n3(n) > Math.max(0, it.qty);
          el.hidden = !n; el.classList.toggle('note--warn', over); if (n) el.innerHTML = `This takes <b>${q3(n)} ${esc(it.unit)}</b> off the shelf, worth <b>${money(n * it.cost)} EGP</b>.${over ? ` That is more than the ${q3(it.qty)} ${esc(it.unit)} the system has. Check the number and the unit.` : ''}`; };
        setUnits(); form.oninput = e => { if (e.target.matches('.js-n')) setUnits(); prev(); }; form.onchange = prev; (pre ? $('.js-q', b) : $('.js-n', b)).focus();
      } else {
        form.innerHTML = `<label class="field"><span>What was made</span><select class="select js-menu">${made.map(c => `<option value="${esc(c.id)}">${esc(c.name)}</option>`).join('')}</select></label><div class="js-var" style="display:grid;gap:14px"></div>
          <label class="field"><span>How many</span><input class="input js-q" inputmode="numeric" value="1"></label>`;
        const vars = () => { const c = made.find(m => m.id === $('.js-menu', b).value); temp = c.serve ? c.serve[0] : null;
          $('.js-var', b).innerHTML = (c.serve && c.serve.length > 1 ? `<div class="seg js-temp">${c.serve.map((t, i) => `<button type="button" data-t="${t}" class="${i ? '' : 'is-on'}">${t === 'hot' ? 'Hot' : 'Iced'}</button>`).join('')}</div>` : '') + (c.options ? `<label class="field"><span>Which one</span><select class="select js-opt">${c.options.map(o => `<option>${esc(o)}</option>`).join('')}</select></label>` : ''); };
        vars(); form.oninput = null; form.onchange = e => { if (e.target.matches('.js-menu')) vars(); };
      }
    };
    draw();
    b.onclick = e => {
      const k = e.target.closest('[data-k]'); if (k) { kind = k.dataset.k; $$('[data-k]', b).forEach(x => x.classList.toggle('is-on', x === k)); return draw(); }
      const t = e.target.closest('[data-t]'); if (t) { temp = t.dataset.t; $$('[data-t]', b).forEach(x => x.classList.toggle('is-on', x === t)); return; }
      if (e.target.closest('[data-x]')) return closeModal();
      const ok = e.target.closest('.js-ok'); if (!ok) return;
      busy(ok, async () => {
        const w = { reason: $('.js-reason', b).value, note: $('.js-note', b).value, qty: $('.js-q', b).value };
        if (kind === 'item') { const it = byName($('.js-n', b).value); if (!it) throw new Error('Pick the item from the list.'); w.item = it.id; w.unit = $('.js-unit', b).value; }
        else { w.menu = $('.js-menu', b).value; w.temp = temp; w.option = $('.js-opt', b) ? $('.js-opt', b).value : ''; }
        await post({ waste: w }, 'Waste recorded'); closeModal(); paint();
      });
    };
  }

  /* ---------- recipes and costs ---------- */
  function recipes() {
    const box = $('.js-body'), none = D.costing.filter(c => !c.has && !c.hidden).length;
    box.innerHTML = `<div class="mtools"><label class="search"><svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/></svg><input class="input js-q" type="search" placeholder="Find a menu item" value="${esc(RF.q)}" aria-label="Find a menu item"></label>
        <div class="seg js-only"><button type="button" class="${RF.only ? '' : 'is-on'}" data-o="">Everything</button><button type="button" class="${RF.only ? 'is-on' : ''}" data-o="1">No recipe yet<b>${none}</b></button></div>
        <span class="gap"></span><a class="btn btn--ghost btn--sm" href="/api/admin/stock?export=costing">Excel file</a></div>
      ${live().length ? '' : '<p class="note note--warn" style="margin-bottom:16px">Add the things you buy first, under <b>Items</b>. A recipe is built from them.</p>'}
      <section class="card"><div class="stk-scroll js-list"></div></section>
      <p class="hint" style="margin-top:14px">The cost is what the ingredients of one serving cost today. The price is the menu price before the ${D.vat}% VAT. Food cost is the cost as a share of that price: most cafés aim for 25 to 35% on drinks.</p>`;
    const line = (c, kind) => {
      const vs = kind === 'extra' ? [{ cost: c.cost, price: c.price }] : c.variants, costs = vs.map(v => v.cost), has = c.has;
      const info = kind === 'extra' ? 'Extra' : [c.group, c.serve && c.serve.length > 1 ? 'hot and iced' : '', c.options ? plural(c.options.length, 'choice') : ''].filter(Boolean).join(' · ');
      const pcts = vs.map(v => v.cost != null && v.price ? pct(v.cost, v.price) : null), worst = Math.max(...pcts.filter(x => x != null), 0);
      return `<tr class="go${c.hidden ? ' is-off' : ''}" data-kind="${kind}" data-id="${esc(c.id)}"><td><b>${esc(c.name)}</b>${has ? '' : ' <span class="pill pill--warn">No recipe</span>'}<small>${esc(info)}${c.hidden ? ' · hidden' : ''}</small></td>
        <td class="r num">${has ? range(costs, money) : '—'}</td><td class="r num hide-s">${range(vs.map(v => v.price), money)}</td>
        <td class="r num hide-s">${has ? range(vs.map(v => v.cost != null && v.price != null ? n2(v.price - v.cost) : null), money) : '—'}</td>
        <td class="r num">${has && worst ? `<span class="pill pill--plain ${worst > 45 ? 'pill--bad' : worst > 35 ? 'pill--warn' : 'pill--good'}">${range(pcts, x => x + '%')}</span>` : '—'}</td></tr>`;
    };
    const list = () => {
      const q = RF.q.trim().toLowerCase(), ok = c => (!RF.only || !c.has) && (!q || c.name.toLowerCase().includes(q));
      let html = '', sec = null;
      for (const c of D.costing.filter(ok)) { if (c.section !== sec) { sec = c.section; html += `<tr class="stk-sec"><td colspan="5">${esc(sec)}</td></tr>`; } html += line(c, 'item'); }
      const ex = D.extras.filter(ok); if (ex.length) html += '<tr class="stk-sec"><td colspan="5">Extras</td></tr>' + ex.map(c => line(c, 'extra')).join('');
      $('.js-list').innerHTML = html ? `<table class="tbl"><thead><tr><th>Menu item</th><th class="r">Costs to make</th><th class="r hide-s">Price</th><th class="r hide-s">You keep</th><th class="r">Food cost</th></tr></thead><tbody>${html}</tbody></table>` : `<div class="empty"><b>${RF.only && !q ? 'Every item has a recipe' : 'Nothing matches'}</b>${RF.only && !q ? 'Well done. Sales now move the stock for the whole menu.' : 'Try another word.'}</div>`;
    };
    list();
    $('.js-q').oninput = e => { RF.q = e.target.value; list(); };
    $('.js-only').onclick = e => { const b = e.target.closest('[data-o]'); if (b) { RF.only = !!b.dataset.o; $$('.js-only button').forEach(x => x.classList.toggle('is-on', x === b)); list(); } };
    $('.js-list').onclick = e => { const r = e.target.closest('tr[data-id]'); if (r) recipeDrawer(r.dataset.kind, r.dataset.id); };
  }
  function recipeDrawer(kind, id) {
    const c = kind === 'extra' ? D.extras.find(x => x.id === id) : D.costing.find(x => x.id === id); if (!c) return;
    const R = (kind === 'extra' ? { base: D.recipes.extras[id] || [] } : D.recipes.items[id]) || { base: [] };
    const temps = kind === 'item' && c.serve && c.serve.length > 1 ? c.serve : [], opts = kind === 'item' && c.options && c.options.length > 1 ? c.options : [];
    /* E.base is the main recipe. E.ov holds, for each variant, only what differs: item id → quantity (0 = not used in this one). */
    const E = { base: (R.base || []).map(r => ({ ...r })), ov: {} };
    temps.forEach(t => { E.ov['t:' + t] = new Map(((R.temp || {})[t] || []).map(r => [r.item, r.qty])); });
    opts.forEach(l => { E.ov['o:' + l] = new Map(((R.opt || {})[l] || []).map(r => [r.item, r.qty])); });
    let cur = 'base';
    const label = k => k === 'base' ? (temps.length || opts.length ? 'Main recipe' : 'Recipe') : k === 't:hot' ? 'Hot' : k === 't:iced' ? 'Iced' : k.slice(2);
    const others = D.costing.filter(x => x.has && !(kind === 'item' && x.id === id));
    const p = drawer(`<div class="drawer__h"><div><h2>${esc(c.name)}</h2><p>What one serving uses. ${kind === 'extra' ? 'Added to the drink it goes on.' : 'Sales take this off the shelf.'}</p></div>${closer}</div>
      <div class="drawer__b">${dlist()}
        ${Object.keys(E.ov).length ? `<div><div class="seg js-var">${['base', ...Object.keys(E.ov)].map(k => `<button type="button" data-v="${esc(k)}" class="${k === 'base' ? 'is-on' : ''}">${esc(label(k))}<b class="js-dot" data-dot="${esc(k)}"></b></button>`).join('')}</div><p class="hint js-vh" style="margin-top:8px"></p></div>` : ''}
        <div><div class="stk-rows__h"><span>Ingredient</span><span>One serving</span><span>Costs</span><span></span></div><div class="stk-rows js-rows"></div>
          <p class="hint js-out" style="margin-top:10px"></p>
          <p class="hint" style="margin-top:8px">Type the first letters and pick the item. Enter jumps to the quantity, and again to a new line. Not in the list? Add it under Items first.</p></div>
        <div><table class="tbl stk-cost"><thead><tr><th>${temps.length || opts.length ? 'Served' : ''}</th><th class="r">Costs</th><th class="r">Price</th><th class="r">You keep</th><th class="r">Food cost</th></tr></thead><tbody class="js-cost"></tbody></table></div>
        ${others.length ? `<label class="field"><span>Copy the recipe from another item</span><select class="select js-copy"><option value="">Choose an item</option>${others.map(x => `<option value="${esc(x.id)}">${esc(x.name)}</option>`).join('')}</select><small>It replaces what is typed here. Nothing is saved until you press Save.</small></label>` : ''}
      </div>
      <div class="drawer__f"><button class="btn btn--ghost" data-close type="button">Cancel</button><button class="btn js-save" type="button">Save the recipe</button></div>`);
    const box = $('.js-rows', p);
    const rowHtml = r => { const it = r.item ? item(r.item) : null; return `<div class="stk-row" data-row><input class="input" data-n list="stk-items" placeholder="Add an ingredient" value="${it ? esc(it.name) : ''}" aria-label="Ingredient">
      <label class="unit"><input class="input" data-q inputmode="decimal" value="${r.qty != null ? esc(r.qty) : ''}" aria-label="Quantity"><em>${it ? esc(it.use) : ''}</em></label><span class="stk-row__c num">${it && r.qty ? fine(r.qty * perUse(it)) : ''}</span><button class="stk-x" data-del type="button" aria-label="Remove this line">×</button></div>`; };
    const baseQty = i => { const b = E.base.find(x => x.item === i); return b ? b.qty : null; };
    function read(strict) {
      const out = []; let bad = '';
      $$('[data-row]', box).forEach(r => {
        const name = r.querySelector('[data-n]').value.trim(), qv = r.querySelector('[data-q]').value; if (!name && !qv.trim()) return;
        const it = byName(name), q = num(qv), wrong = !it || q == null || q < 0;
        if (wrong) { if (strict) r.classList.add('is-bad'); bad = bad || (!it ? (name ? `“${name}” is not in your items. Pick it from the list, or add it under Items first.` : 'Pick the ingredient for every line.') : `Type how much ${it.name} one serving uses.`); return; }
        if (!out.some(x => x.item === it.id)) out.push({ item: it.id, qty: q });
      });
      return { out, bad };
    }
    function commit(strict) {
      const { out, bad } = read(strict); if (strict && bad) { toast(bad, true); return false; }
      if (cur === 'base') E.base = out.filter(r => r.qty > 0);
      else { const ov = new Map(); for (const r of out) { const b = baseQty(r.item); if (b != null ? b !== r.qty : r.qty > 0) ov.set(r.item, r.qty); } for (const b of E.base) if (!out.some(r => r.item === b.item)) ov.set(b.item, 0); E.ov[cur] = ov; }
      return true;
    }
    const merged = keys => { const m = new Map(E.base.map(r => [r.item, r.qty])); keys.forEach(k => { if (E.ov[k]) for (const [i, q] of E.ov[k]) m.set(i, q); }); return m; };
    const costOf = m => { let s = 0, any = false; for (const [i, q] of m) { const it = item(i); if (it && q > 0) { s += q * perUse(it); any = true; } } return any ? n2(s) : null; };
    function costs() {
      const vs = kind === 'extra' ? [{ temp: null, option: '', price: c.price }] : c.variants;
      $('.js-cost', p).innerHTML = vs.map(v => { const cost = costOf(merged([temps.length && v.temp ? 't:' + v.temp : '', opts.length && v.option ? 'o:' + v.option : ''].filter(Boolean))), pc = cost != null && v.price ? pct(cost, v.price) : null;
        return `<tr><td>${esc([v.temp === 'hot' ? 'Hot' : v.temp === 'iced' ? 'Iced' : '', v.option].filter(Boolean).join(' · ') || 'One serving')}</td><td class="r num">${cost == null ? '—' : money(cost)}</td><td class="r num">${v.price == null ? '—' : money(v.price)}</td><td class="r num">${cost == null || v.price == null ? '—' : money(v.price - cost)}</td><td class="r num">${pc == null ? '—' : `<span class="pill pill--plain ${pc > 45 ? 'pill--bad' : pc > 35 ? 'pill--warn' : 'pill--good'}">${pc}%</span>`}</td></tr>`; }).join('');
      $$('.js-dot', p).forEach(d => { const k = d.dataset.dot; d.textContent = k !== 'base' && E.ov[k] && E.ov[k].size ? '•' : ''; });
    }
    const ui = rowsUi(box, rowHtml, (r, el) => {
      if (r) { const it = byName(r.querySelector('[data-n]').value), q = num(r.querySelector('[data-q]').value); r.querySelector('em').textContent = it ? it.use : ''; r.querySelector('.stk-row__c').textContent = it && q > 0 ? fine(q * perUse(it)) : ''; }
      commit(false); if (!r) fillRows(); else costs();
    });
    function fillRows() {
      const rows = cur === 'base' ? E.base : [...merged([cur])].filter(([, q]) => q > 0).map(([i, q]) => ({ item: i, qty: q }));
      ui.fill(rows.filter(r => item(r.item)));
      const out = cur === 'base' ? [] : [...E.ov[cur]].filter(([i, q]) => q === 0 && item(i) && baseQty(i) != null);
      $('.js-out', p).innerHTML = out.length ? 'Not used in this one: ' + out.map(([i]) => `${esc(item(i).name)} <button class="link" type="button" data-back="${i}">put it back</button>`).join(', ') : '';
      const vh = $('.js-vh', p); if (vh) vh.textContent = cur === 'base' ? 'What every serving uses. The other tabs are for what is different.' : `Starts from the main recipe. Change a quantity, remove a line or add what only ${label(cur).toLowerCase()} uses, like a bigger cup and ice.`;
      costs();
    }
    fillRows();
    p.onclick = e => {
      if (e.target.closest('[data-close]')) return closeDrawer();
      const v = e.target.closest('[data-v]'); if (v) { if (!commit(true)) return; cur = v.dataset.v; $$('[data-v]', p).forEach(x => x.classList.toggle('is-on', x === v)); return fillRows(); }
      const back = e.target.closest('[data-back]'); if (back) { commit(false); E.ov[cur].delete(back.dataset.back); return fillRows(); }
      const s = e.target.closest('.js-save'); if (!s || !commit(true)) return;
      busy(s, async () => {
        const body = { kind, id, base: E.base, temp: {}, opt: {} }, list = k => [...E.ov[k]].map(([i, q]) => ({ item: i, qty: q }));
        temps.forEach(t => { body.temp[t] = list('t:' + t); }); opts.forEach(l => { body.opt[l] = list('o:' + l); });
        await post({ recipe: body }, 'Recipe saved'); closeDrawer(); if (RA.is('stock')) show();
      });
    };
    if ($('.js-copy', p)) $('.js-copy', p).onchange = e => {
      const from = D.recipes.items[e.target.value]; if (!from) return;
      E.base = from.base.map(r => ({ ...r }));
      temps.forEach(t => { E.ov['t:' + t] = new Map(((from.temp || {})[t] || []).map(r => [r.item, r.qty])); }); opts.forEach(l => { E.ov['o:' + l] = new Map(((from.opt || {})[l] || []).map(r => [r.item, r.qty])); });
      cur = 'base'; $$('[data-v]', p).forEach(x => x.classList.toggle('is-on', x.dataset.v === 'base')); fillRows(); e.target.value = ''; toast('Copied. Check the quantities, then save.');
    };
  }

  /* ---------- purchases ---------- */
  function purchases() {
    const box = $('.js-body'), list = D.purchases;
    box.innerHTML = `<section class="card"><div class="card__h"><h2>Purchases</h2><button class="link js-buy3" type="button">Receive a purchase</button></div><div class="stk-scroll" style="margin-top:8px">
      ${list.length ? `<table class="tbl"><thead><tr><th>Date</th><th>Supplier</th><th class="hide-s">Items</th><th class="r">Total</th><th class="hide-s">Entered by</th></tr></thead><tbody>
        ${list.map(d => `<tr class="go${d.cancelled ? ' is-off' : ''}" data-id="${d.id}"><td><b>${esc(dayShort(d.day))}</b>${d.cancelled ? ' <span class="pill pill--mute">Cancelled</span>' : ''}<small>${d.invoice ? 'Invoice ' + esc(d.invoice) : 'No invoice number'}</small></td><td>${esc(d.supplierName || '—')}</td>
          <td class="hide-s">${esc(d.lines.slice(0, 3).map(l => l.name).join(', '))}${d.lines.length > 3 ? ` and ${d.lines.length - 3} more` : ''}</td><td class="r num"><b>${money(d.total)}</b></td><td class="hide-s">${esc(d.by || '')}</td></tr>`).join('')}</tbody></table>`
      : '<div class="empty"><b>No purchases yet</b>When a delivery arrives, enter what came and what it cost. The stock goes up and the cost of each item follows what you pay.</div>'}</div></section>`;
    $('.js-buy3').onclick = () => needItems() && buyDrawer();
    box.onclick = e => { const r = e.target.closest('tr[data-id]'); if (r) purchaseModal(D.purchases.find(d => d.id === r.dataset.id)); };
  }
  function purchaseModal(d) {
    if (!d) return;
    const b = modal(`<h2>${esc(d.supplierName || 'Purchase')}${d.invoice ? ' · ' + esc(d.invoice) : ''}</h2><p>${esc(dayShort(d.day))} · entered ${esc(cairoStamp(d.at))}${d.by ? ' by ' + esc(d.by) : ''}${d.note ? ' · ' + esc(d.note) : ''}</p>
      ${d.cancelled ? `<p class="note note--warn" style="margin-top:14px">Cancelled ${esc(cairoStamp(d.cancelled.at))}${d.cancelled.by ? ' by ' + esc(d.cancelled.by) : ''}. The stock was taken back out.</p>` : ''}
      <div class="stk-scroll" style="margin-top:14px"><table class="tbl"><thead><tr><th>Item</th><th class="r">Arrived</th><th class="r">Cost of one</th><th class="r">Total</th></tr></thead><tbody>
        ${d.lines.map(l => `<tr><td><b>${esc(l.name)}</b>${l.before !== l.after ? `<small>its cost went ${money(l.before)} → ${money(l.after)}</small>` : ''}</td><td class="r num">${q3(l.qty)} ${esc(l.unit)}</td><td class="r num">${money(l.cost)}</td><td class="r num">${money(l.qty * l.cost)}</td></tr>`).join('')}
        ${d.extra ? `<tr><td colspan="3">Extra costs, shared over the items</td><td class="r num">${money(d.extra)}</td></tr>` : ''}
        <tr><td colspan="3"><b>Total</b></td><td class="r num"><b>${money(d.total)} EGP</b></td></tr></tbody></table></div>
      <div class="modal__f">${d.cancelled ? '' : '<button class="btn btn--bad js-cancel" type="button">Cancel this purchase</button>'}<button class="btn btn--ghost" data-x type="button">Close</button></div>`);
    b.onclick = async e => {
      if (e.target.closest('[data-x]')) return closeModal();
      if (!e.target.closest('.js-cancel')) return;
      if (!await ask('Cancel this purchase?', 'Use this when it was entered by mistake. Everything on it is taken back off the shelf.', 'Cancel the purchase', true)) return;
      try { await post({ purchaseCancel: d.id }, 'Purchase cancelled'); paint(); } catch (er) { oops(er); }
    };
  }
  function buyDrawer() {
    const p = drawer(`<div class="drawer__h"><div><h2>Receive a purchase</h2><p>What arrived and what it cost. The stock goes up when you save.</p></div>${closer}</div>
      <div class="drawer__b">${dlist()}
        <div class="row2"><label class="field"><span>Supplier</span><select class="select js-sup"><option value="">No supplier</option>${D.suppliers.map(s => `<option value="${s.id}">${esc(s.name)}</option>`).join('')}</select></label>
          <label class="field"><span>Invoice number</span><input class="input js-inv" maxlength="40" placeholder="Optional"></label></div>
        <label class="field"><span>Date on the invoice</span><input class="input js-date" type="date" value="${D.today}" max="${D.today}"></label>
        <div><p class="lbl">What arrived</p><div class="js-lines"></div>
          <p class="hint" style="margin-top:10px">Type the first letters and pick the item. Enter walks through the boxes and starts the next line. ${D.overview.low.length ? '<button class="link js-fill" type="button">Add what is running low</button>' : ''}</p></div>
        <div class="row2"><label class="field"><span>Extra costs</span><span class="unit"><input class="input js-extra" inputmode="decimal" placeholder="0"><em>EGP</em></span><small>Delivery, for example. Shared over the items by their value.</small></label>
          <label class="field"><span>Note</span><input class="input js-note" maxlength="200" placeholder="Optional"></label></div>
        <div class="stk-total"><span>Invoice total</span><b class="num js-total">0 EGP</b></div>
      </div>
      <div class="drawer__f"><button class="btn btn--ghost" data-close type="button">Cancel</button><button class="btn js-save" type="button">Save and add to stock</button></div>`);
    const box = $('.js-lines', p);
    const rowHtml = r => { const it = r.item ? item(r.item) : null; return `<div class="stk-line" data-row><input class="input" data-n list="stk-items" placeholder="Add an item" value="${it ? esc(it.name) : ''}" aria-label="Item">
      <label class="unit"><input class="input" data-q inputmode="decimal" placeholder="How many" value="${r.qty != null ? esc(r.qty) : ''}" aria-label="How many arrived"><em>${it ? esc(it.unit) : ''}</em></label>
      <label class="unit"><input class="input" data-c inputmode="decimal" placeholder="Cost of one" value="${it ? esc(it.cost || '') : ''}" aria-label="Cost of one"><em>EGP</em></label>
      <b class="num" data-t></b><button class="stk-x" data-del type="button" aria-label="Remove this line">×</button><small data-h></small></div>`; };
    const lines = () => $$('[data-row]', box).map(r => ({ r, name: r.querySelector('[data-n]').value.trim(), it: byName(r.querySelector('[data-n]').value), q: num(r.querySelector('[data-q]').value), c: num(r.querySelector('[data-c]').value) })).filter(l => l.name || l.q != null);
    function sum() {
      const ls = lines(), extra = num($('.js-extra', p).value) || 0, goods = ls.reduce((s, l) => s + (l.q > 0 && l.c >= 0 ? l.q * l.c : 0), 0);
      for (const l of ls) {
        const ok = l.it && l.q > 0 && l.c != null && l.c >= 0; l.r.querySelector('[data-t]').textContent = ok ? money(l.q * l.c) : '';
        let h = '';
        if (ok && l.it.costing !== 'fixed') { const landed = l.c + (extra && goods > 0 ? extra * (l.q * l.c / goods) / l.q : 0), have = Math.max(0, l.it.qty), after = n2((have * l.it.cost + l.q * landed) / (have + l.q)); if (after !== l.it.cost) h = `The cost of one ${l.it.unit} goes ${money(l.it.cost)} → ${money(after)} EGP`; }
        l.r.querySelector('[data-h]').textContent = h;
      }
      $('.js-total', p).textContent = money(goods + extra) + ' EGP';
    }
    const ui = rowsUi(box, rowHtml, (r, el, done) => {
      if (r && el && el.matches('[data-n]')) { const it = byName(el.value); r.querySelector('em').textContent = it ? it.unit : ''; const c = r.querySelector('[data-c]'); if (it && (done || !c.value)) c.value = it.cost || ''; }
      sum();
    });
    ui.fill([]); sum(); $('.js-extra', p).oninput = sum;
    p.onclick = e => {
      if (e.target.closest('[data-close]')) return closeDrawer();
      if (e.target.closest('.js-fill')) { const sid = $('.js-sup', p).value, have = new Set(lines().map(l => l.it && l.it.id)), low = D.overview.low.filter(l => (!sid || l.supplier === sid) && !have.has(l.id)); if (!low.length) return toast('Nothing else is low' + (sid ? ' from this supplier' : '') + '.'); const last = box.lastElementChild; if (last && !last.querySelector('[data-n]').value.trim()) last.remove(); low.forEach(l => ui.add({ item: l.id, qty: l.order })); ui.ensure(); sum(); return; }
      const s = e.target.closest('.js-save'); if (!s) return;
      const ls = lines(); let bad = '';
      ls.forEach(l => { const wrong = !l.it || !(l.q > 0) || l.c == null || l.c < 0; l.r.classList.toggle('is-bad', wrong); if (wrong && !bad) bad = !l.it ? `“${l.name}” is not in your items. Pick it from the list, or add it under Items first.` : !(l.q > 0) ? `Type how many ${l.it.unit} of ${l.it.name} arrived.` : `Type what one ${l.it.unit} of ${l.it.name} cost.`; });
      if (bad) return toast(bad, true); if (!ls.length) return toast('Add at least one item.', true);
      busy(s, async () => {
        await post({ purchase: { supplier: $('.js-sup', p).value, invoice: $('.js-inv', p).value, date: $('.js-date', p).value, extra: $('.js-extra', p).value, note: $('.js-note', p).value, lines: ls.map(l => ({ item: l.it.id, qty: l.q, cost: l.c })) } }, 'Purchase saved. The stock is up to date');
        closeDrawer(); if (RA.is('stock')) paint();
      });
    };
  }

  /* ---------- counts ---------- */
  const DRAFT = 'refill-stock-count';
  const draft = { get() { try { return JSON.parse(localStorage.getItem(DRAFT)) || {}; } catch (e) { return {}; } }, set(v) { try { if (Object.keys(v).length) localStorage.setItem(DRAFT, JSON.stringify(v)); else localStorage.removeItem(DRAFT); } catch (e) { /* private window: the count still works, it is just not kept */ } } };
  function counts() {
    const box = $('.js-body'), all = live().sort((a, b) => (a.category || 'zz').localeCompare(b.category || 'zz') || a.name.localeCompare(b.name)), C = draft.get();
    for (const k of Object.keys(C)) if (!all.some(i => i.id === k)) delete C[k];
    let html = '', cat = null;
    for (const i of all) { const c = i.category || 'No category'; if (c !== cat) { cat = c; html += `<tr class="stk-sec"><td colspan="3">${esc(c)}</td></tr>`; }
      html += `<tr data-id="${i.id}" data-name="${esc(i.name.toLowerCase())}"><td><b>${esc(i.name)}</b><small>The system says ${q3(i.qty)} ${esc(i.unit)}</small></td><td class="stk-cnt"><label class="unit"><input class="input" inputmode="decimal" data-c value="${esc(C[i.id] || '')}" aria-label="${esc(i.name)}: counted"><em>${esc(i.unit)}</em></label></td><td class="r num" data-d></td></tr>`; }
    box.innerHTML = `<section class="card"><div class="card__h"><h2>Count the shelf</h2><button class="link js-clear" type="button">Start again</button></div>
        <div class="card__b">${all.length ? `<p class="hint">Type what you really have. Leave a box empty to skip that item. Your typing is kept on this device until you save.</p>
          <div class="mtools" style="margin:14px 0 4px"><label class="search"><svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/></svg><input class="input js-q" type="search" placeholder="Find an item" aria-label="Find an item"></label></div>
          <div class="stk-scroll"><table class="tbl js-ct"><thead><tr><th>Item</th><th>Counted</th><th class="r">Difference</th></tr></thead><tbody>${html}</tbody></table></div>
          <div class="stk-bar"><p class="js-sum"></p><button class="btn js-apply" type="button">Save the count</button></div>` : '<div class="empty"><b>Nothing to count yet</b>Add the things you buy first, under Items.</div>'}</div></section>
      <section class="card"><div class="card__h"><h2>Earlier counts</h2></div><div class="stk-scroll" style="margin-top:8px">${D.counts.length ? `<table class="tbl js-past"><thead><tr><th>When</th><th class="hide-s">By</th><th class="r">Items</th><th class="r">Differences</th><th class="r">Worth</th></tr></thead><tbody>
        ${D.counts.map(c => `<tr class="go" data-id="${c.id}"><td><b>${esc(cairoStamp(c.at))}</b>${c.note ? `<small>${esc(c.note)}</small>` : ''}</td><td class="hide-s">${esc(c.by || '')}</td><td class="r num">${c.lines.length}</td><td class="r num">${c.lines.filter(l => l.diff).length}</td><td class="r num"><span class="${c.value < 0 ? 'stk-neg' : ''}">${signedMoney(c.value)}</span></td></tr>`).join('')}</tbody></table>` : '<div class="empty"><b>No counts yet</b>The first count sets your real starting stock.</div>'}</div></section>`;
    if ($('.js-past')) $('.js-past').onclick = e => { const r = e.target.closest('tr[data-id]'); if (r) countModal(D.counts.find(c => c.id === r.dataset.id)); };
    $('.js-clear').onclick = () => { draft.set({}); counts(); };
    if (!all.length) return;
    const t = $('.js-ct');
    const sum = () => {
      let n = 0, off = 0, val = 0;
      $$('tr[data-id]', t).forEach(r => { const it = item(r.dataset.id), v = num(r.querySelector('[data-c]').value), d = r.querySelector('[data-d]');
        if (v == null || v < 0) { d.textContent = ''; return; } n++; const diff = n3(v - it.qty); if (diff) { off++; val += diff * it.cost; }
        d.innerHTML = diff ? `<span class="${diff < 0 ? 'stk-neg' : 'stk-pos'}">${signed(diff)}</span><small>${signedMoney(diff * it.cost)} EGP</small>` : '<span class="pill pill--good pill--plain">Matches</span>'; });
      $('.js-sum').innerHTML = n ? `<b>${plural(n, 'item')} counted</b> · ${off ? `${plural(off, 'difference')} worth <span class="${val < 0 ? 'stk-neg' : ''}">${signedMoney(val)} EGP</span>` : 'everything matches'}` : 'Nothing typed yet.';
      $('.js-apply').disabled = !n;
    };
    sum();
    t.oninput = e => { if (!e.target.matches('[data-c]')) return; const id = e.target.closest('tr').dataset.id, d = draft.get(); if (e.target.value.trim()) d[id] = e.target.value.trim(); else delete d[id]; draft.set(d); sum(); };
    t.onkeydown = e => { if (e.key !== 'Enter' || !e.target.matches('[data-c]')) return; e.preventDefault(); const ins = $$('tr:not([hidden]) [data-c]', t), nx = ins[ins.indexOf(e.target) + 1]; if (nx) { nx.focus(); nx.select(); } };
    $('.js-q').oninput = e => { const q = e.target.value.trim().toLowerCase(); $$('tr[data-id]', t).forEach(r => { r.hidden = !!q && !r.dataset.name.includes(q); }); $$('tr.stk-sec', t).forEach(r => { r.hidden = !!q; }); };
    $('.js-apply').onclick = async e => {
      const lines = $$('tr[data-id]', t).map(r => ({ item: r.dataset.id, counted: r.querySelector('[data-c]').value.trim() })).filter(l => l.counted !== '');
      const wrong = lines.find(l => num(l.counted) == null || num(l.counted) < 0); if (wrong) return toast(`${item(wrong.item).name}: type a number, 0 or more.`, true);
      if (!await ask('Save this count?', `The stock of ${plural(lines.length, 'item')} is set to what you counted. Differences go into the history as count differences.`, 'Save the count')) return;
      busy(e.target, async () => { await post({ count: { lines: lines.map(l => ({ item: l.item, counted: num(l.counted) })) } }, 'Count saved'); draft.set({}); paint(); countModal(D.counts[0]); });
    };
  }
  function countModal(c) {
    if (!c) return;
    const diffs = c.lines.filter(l => l.diff).sort((a, b) => Math.abs(b.value) - Math.abs(a.value)), same = c.lines.length - diffs.length;
    const b = modal(`<h2>Count of ${esc(cairoStamp(c.at))}</h2><p>${plural(c.lines.length, 'item')} counted${c.by ? ' by ' + esc(c.by) : ''}. Differences worth <b class="${c.value < 0 ? 'stk-neg' : ''}">${signedMoney(c.value)} EGP</b>.</p>
      ${diffs.length ? `<div class="stk-scroll" style="margin-top:14px"><table class="tbl"><thead><tr><th>Item</th><th class="r">Expected</th><th class="r">Counted</th><th class="r">Difference</th></tr></thead><tbody>
        ${diffs.map(l => `<tr><td><b>${esc(l.name)}</b></td><td class="r num">${q3(l.expected)}</td><td class="r num">${q3(l.counted)} ${esc(l.unit)}</td><td class="r num"><span class="${l.diff < 0 ? 'stk-neg' : 'stk-pos'}">${signed(l.diff)}</span><small>${signedMoney(l.value)} EGP</small></td></tr>`).join('')}</tbody></table></div>` : ''}
      <p class="hint" style="margin-top:12px">${same ? `${plural(same, 'item')} matched exactly.` : ''} A minus means less on the shelf than the system expected: waste nobody wrote down, a heavy hand, or a recipe that needs fixing.</p>
      <div class="modal__f"><button class="btn btn--ghost" data-x type="button">Close</button></div>`);
    b.onclick = e => { if (e.target.closest('[data-x]')) closeModal(); };
  }

  /* ---------- history ---------- */
  async function history() {
    const box = $('.js-body'); if (!H.from) { H.from = D.overview.monthFrom; H.to = D.today; }
    const all = D.items.slice().sort((a, b) => a.name.localeCompare(b.name));
    box.innerHTML = `<div class="mtools stk-filters"><label class="field"><span>From</span><input class="input js-from" type="date" value="${H.from}" max="${D.today}"></label><label class="field"><span>To</span><input class="input js-to" type="date" value="${H.to}" max="${D.today}"></label>
        <label class="field"><span>Item</span><select class="select js-item"><option value="">Every item</option>${all.map(i => `<option value="${i.id}"${H.item === i.id ? ' selected' : ''}>${esc(i.name)}</option>`).join('')}</select></label>
        <label class="field"><span>Kind</span><select class="select js-type"><option value="">Everything</option>${Object.entries(D.types).map(([k, v]) => `<option value="${k}"${H.type === k ? ' selected' : ''}>${esc(v)}</option>`).join('')}</select></label>
        <span class="gap"></span><a class="btn btn--ghost btn--sm js-csv" href="#">Excel file</a></div><div class="js-hist"><div class="skel" style="height:220px"></div></div>`;
    const load = async () => {
      $('.js-csv').href = `/api/admin/stock?export=ledger&from=${H.from}&to=${H.to}`;
      let d; try { d = await api(`stock?history=1&from=${H.from}&to=${H.to}&item=${encodeURIComponent(H.item)}&type=${H.type}`); } catch (e) { return oops(e); }
      if (!RA.is('stock') || tab !== 'history' || !$('.js-hist')) return;
      const s = d.summary, k = (label, val, sub) => `<div class="card kpi"><p>${label}</p><b class="num">${val}<small>EGP</small></b><span>${sub}</span></div>`, used = d.usage.filter(u => u.sale.qty || u.waste.qty || u.count.qty).slice(0, 8);
      $('.js-hist').innerHTML = `<div class="grid g4">${k('Bought', whole(s.purchases), 'Purchases received')}${k('Used by sales', whole(s.consumption), 'What the recipes took')}${k('Waste', whole(s.waste), 'Spilled, expired, made wrong')}${k('Count differences', (s.variance > 0 ? '+' : s.variance < 0 ? '−' : '') + whole(Math.abs(s.variance)), s.variance < 0 ? 'Missing at the counts' : 'Minus means missing')}</div>
        <section class="card"><div class="card__h"><h2>Movements</h2><span class="hint">${d.total > d.moves.length ? `The newest ${d.moves.length} of ${d.total}. The Excel file has them all.` : plural(d.total, 'line')}</span></div><div class="stk-scroll" style="margin-top:8px">
          ${d.moves.length ? `<table class="tbl"><thead><tr><th>When</th><th>Item</th><th class="hide-s">Kind</th><th class="r">Quantity</th><th class="r hide-s">Worth</th><th class="hide-s">Details</th></tr></thead><tbody>
            ${d.moves.map(m => { const it = item(m.item); return `<tr><td>${esc(m.type === 'sale' ? dayShort(m.day) : cairoStamp(m.at))}</td><td><b>${it ? esc(it.name) : 'Removed item'}</b><small class="only-s">${esc(D.types[m.type] || m.type)}</small></td><td class="hide-s"><span class="pill pill--${TYPE_PILL[m.type] || 'plain'}">${esc(D.types[m.type] || m.type)}</span></td>
              <td class="r num"><span class="${m.qty < 0 ? '' : 'stk-pos'}">${signed(m.qty)}</span> ${it ? esc(it.unit) : ''}</td><td class="r num hide-s">${signedMoney(m.value)}</td><td class="hide-s"><small>${esc([m.reason, m.note, m.by].filter(Boolean).join(' · ') || (m.type === 'sale' ? 'All paid orders of the day' : ''))}</small></td></tr>`; }).join('')}</tbody></table>`
          : '<div class="empty"><b>Nothing in these dates</b>Try a wider range, or another item.</div>'}</div></section>
        ${used.length && !H.item && !H.type ? `<section class="card"><div class="card__h"><h2>What was used most</h2></div><div class="stk-scroll" style="margin-top:8px"><table class="tbl"><thead><tr><th>Item</th><th class="r">Sales used</th><th class="r">Waste</th><th class="r hide-s">Missing at counts</th><th class="r">Cost</th></tr></thead><tbody>
          ${used.map(u => `<tr><td><b>${esc(u.name)}</b></td><td class="r num">${q3(u.sale.qty)} ${esc(u.unit)}</td><td class="r num">${u.waste.qty ? q3(u.waste.qty) : '—'}</td><td class="r num hide-s">${u.count.qty ? q3(u.count.qty) : '—'}</td><td class="r num">${money(u.sale.cost + u.waste.cost + u.count.cost)}</td></tr>`).join('')}</tbody></table></div></section>` : ''}`;
    };
    const set = (cls, key) => { $(cls).onchange = e => { H[key] = e.target.value; if (H.to < H.from) { [H.from, H.to] = [H.to, H.from]; $('.js-from').value = H.from; $('.js-to').value = H.to; } load(); }; };
    set('.js-from', 'from'); set('.js-to', 'to'); set('.js-item', 'item'); set('.js-type', 'type');
    await load();
  }

  /* ---------- suppliers ---------- */
  function suppliers() {
    const box = $('.js-body');
    box.innerHTML = `<section class="card"><div class="card__h"><h2>Suppliers</h2><button class="link js-new" type="button">New supplier</button></div><div class="stk-scroll" style="margin-top:8px">
      ${D.suppliers.length ? `<table class="tbl"><thead><tr><th>Supplier</th><th>Phone</th><th class="r hide-s">Items</th><th class="hide-s">Note</th></tr></thead><tbody>
        ${D.suppliers.map(s => `<tr class="go" data-id="${s.id}"><td><b>${esc(s.name)}</b><small>${esc(s.contact || 'No contact name')}</small></td><td>${s.phone ? `<a href="tel:${esc(s.phone)}" data-stop>${esc(s.phone)}</a> · <a href="https://wa.me/${esc(wa(s.phone))}" target="_blank" rel="noopener" data-stop>WhatsApp</a>` : '—'}</td>
          <td class="r num hide-s">${D.items.filter(i => i.supplier === s.id && !i.archived).length}</td><td class="hide-s"><small>${esc(s.note || '')}</small></td></tr>`).join('')}</tbody></table>`
      : '<div class="empty"><b>No suppliers yet</b>Add who you buy from. The low-stock list groups the order for each of them, ready to send on WhatsApp.</div>'}</div></section>`;
    $('.js-new').onclick = () => supplierModal(null);
    box.onclick = e => { if (e.target.closest('[data-stop]')) return; const r = e.target.closest('tr[data-id]'); if (r) supplierModal(sup(r.dataset.id)); };
  }
  function supplierModal(s) {
    const x = s || { name: '', contact: '', phone: '', note: '' };
    const b = modal(`<h2>${s ? esc(s.name) : 'New supplier'}</h2>
      <div class="modal__body"><label class="field"><span>Name</span><input class="input" data-f="name" maxlength="60" value="${esc(x.name)}" placeholder="The roastery"></label>
        <div class="row2"><label class="field"><span>Who you talk to</span><input class="input" data-f="contact" maxlength="60" value="${esc(x.contact)}" placeholder="Optional"></label><label class="field"><span>Phone</span><input class="input" data-f="phone" inputmode="tel" maxlength="20" value="${esc(x.phone)}" placeholder="01xxxxxxxxx"></label></div>
        <label class="field"><span>Note</span><input class="input" data-f="note" maxlength="200" value="${esc(x.note)}" placeholder="Delivers on Mondays, order by Saturday"></label></div>
      <div class="modal__f">${s ? '<button class="btn btn--bad js-del" type="button" style="margin-right:auto">Remove</button>' : ''}<button class="btn btn--ghost" data-x type="button">Cancel</button><button class="btn js-ok" type="button">Save</button></div>`);
    b.onclick = async e => {
      if (e.target.closest('[data-x]')) return closeModal();
      if (e.target.closest('.js-del')) { if (!await ask(`Remove ${s.name}?`, 'Its items stay; they just have no supplier. Old purchases keep the name.', 'Remove', true)) return; try { await post({ supplierRemove: s.id }, 'Supplier removed'); show(); } catch (er) { oops(er); } return; }
      const ok = e.target.closest('.js-ok'); if (ok) busy(ok, async () => { const body = { id: x.id }; $$('[data-f]', b).forEach(el => { body[el.dataset.f] = el.value; }); await post({ supplier: body }, 'Saved'); closeModal(); show(); });
    };
    $('.modal__body', b).onkeydown = e => { if (e.key === 'Enter' && e.target.matches('input')) $('.js-ok', b).click(); };
  }
})();
