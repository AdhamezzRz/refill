/* REFILL · /admin → Reports: the website and the till in one place.
   Four tabs: Overview (sales, when people come), Menu (what sells and what earns), Money (how it was
   paid, discounts, refunds, delivery apps, VAT), Team (cashiers, cash counts, customers).
   The sums are made in reports.js; this file only draws them. */
(function () {
  'use strict';
  const RA = window.RA, { $, $$, esc, api, oops, egp, plural, dayShort } = RA;
  const view = $('.js-view');
  const R = { preset: '7', tab: 'overview', sec: 'all', all: false, sort: 'profit' };
  /* categorical colours, checked for colour-blind separation on the card colour; each one belongs to one thing */
  const CH = { website: ['Website', '#257de0'], till: ['At the till', '#f47230'], apps: ['Delivery apps', '#00b894'] };
  const KIND = [['Takeaway', '#257de0'], ['Dine in', '#f47230'], ['Delivery', '#00b894'], ['Delivery app', '#f2a600']];
  const CLS = {
    star: ['Stars', '#257de0', 'Popular and earns well. Keep it exactly as it is, and keep it easy to find on the menu and the till.'],
    plow: ['Workhorses', '#f47230', 'Sells a lot but earns little on each one. Look at the recipe cost, the cup size, or a small price rise.'],
    puzzle: ['Hidden gems', '#00b894', 'Earns well but few people order it. Move it up the menu, give it a better photo, let the team suggest it.'],
    dog: ['Rethink', '#f2a600', 'Sells little and earns little. Rework it, pair it in a promotion, or think about taking it off.'],
  };
  const PAY = { cash: 'Cash', card: 'Card machine', transfer: 'Transfer', gift: 'Gift card', app: 'Paid to the app', online: 'Online', other: 'Other' };
  const DISC = { card: 'Refill Card', promo: 'Promotion', coupon: 'Code', manual: 'At the till', event: 'Happy hour' };
  const WD = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'], ORDER = [6, 0, 1, 2, 3, 4, 5];   // the week starts on Saturday here
  const pct = (v, t) => t ? Math.round(v / t * 100) : 0;
  const hh = h => String(h).padStart(2, '0') + ':00';
  let D = null;

  RA.views.reports = async function () {
    if (!RA.today) RA.today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
    if (!view.querySelector('.js-rep')) view.innerHTML = '<div class="skel"></div><div class="skel" style="margin-top:16px;height:260px"></div>';
    await load();
  };
  async function load() {
    const [from, to] = RA.rangeOf(R);
    D = await api(`sales?from=${from}&to=${to}`); if (!RA.is('reports')) return;
    paint();
  }
  const csv = kind => `/api/admin/sales?from=${D.from}&to=${D.to}&csv=${kind}`;
  const dl = (kind, text) => `<a href="${csv(kind)}">${text || 'Download (CSV)'}</a>`;

  function paint() {
    const tabs = [['overview', 'Overview'], ['menu', 'Menu'], ['money', 'Money'], ['team', 'Team']];
    view.innerHTML = `<div class="js-rep rp">
      <header class="head"><div><h1>Reports</h1><p>${esc(RA.rangeText(D.from, D.to))} · website and till together${D.mode !== 'live' ? ' · <b>test mode</b>' : ''}</p></div>
        <div class="head__r">${RA.rangeUi(R)}</div></header>
      <div class="rp-tabs"><div class="seg js-tabs" role="tablist">${tabs.map(t => `<button type="button" role="tab" aria-selected="${R.tab === t[0]}" data-tab="${t[0]}" class="${R.tab === t[0] ? 'is-on' : ''}">${t[1]}</button>`).join('')}</div></div>
      <div class="js-tab">${R.tab === 'menu' ? menu() : R.tab === 'money' ? money() : R.tab === 'team' ? team() : overview()}</div></div>`;
    RA.bindRange(R, () => load().catch(oops));
    $('.js-tabs').onclick = e => { const b = e.target.closest('[data-tab]'); if (b) { R.tab = b.dataset.tab; paint(); window.scrollTo(0, 0); } };
    const body = $('.js-tab');
    body.onclick = e => {
      const s = e.target.closest('[data-sec]'), o = e.target.closest('[data-sort]');
      if (s) { R.sec = s.dataset.sec; paint(); }
      else if (o) { R.sort = o.dataset.sort; paint(); }
      else if (e.target.closest('.js-all')) { R.all = !R.all; paint(); }
    };
  }

  /* ---------- small pieces ---------- */
  const vs = () => D.days === 1 ? 'the day before' : 'the ' + D.days + ' days before';
  const kpi = (label, val, unit, sub) => `<div class="card kpi"><p>${label}</p><b class="num">${val}${unit ? `<small>${unit}</small>` : ''}</b>${sub}</div>`;
  const kd = (label, val, unit, a, b) => kpi(label, val, unit, RA.delta(a, b, vs()));
  const empty = (title, text) => `<p class="empty"><b>${title}</b>${text}</p>`;
  const nothing = () => empty('No sales in this period', 'Pick other dates, or come back after the first orders.');
  /* a share bar with its legend; parts = [[name, value, colour]] */
  function split(parts, unit) {
    parts = parts.filter(p => p[1] > 0); const t = parts.reduce((s, p) => s + p[1], 0);
    if (!t) return '<p class="hint">No data for this period.</p>';
    return `<div class="split rp-split">${parts.map(p => `<i style="width:${p[1] / t * 100}%;background:${p[2]}" data-tip="${esc(p[0])}|${unit ? egp(p[1]) + ' ' + unit : p[1]} · ${pct(p[1], t)}%"></i>`).join('')}</div>
      <div class="legend">${parts.map(p => `<span><i style="background:${p[2]}"></i>${esc(p[0])} <b>${unit ? egp(p[1]) : p[1]}</b> (${pct(p[1], t)}%)</span>`).join('')}</div>`;
  }
  /* sales by day, each day split by channel */
  function stack(rows, keys, h) {
    const max = Math.max(1, ...rows.map(r => r.total)), every = Math.ceil(rows.length / (innerWidth < 700 ? 7 : 16));
    return `<div class="bars rp-stack" style="--n:${rows.length};height:${h}px" role="img" aria-label="Sales by day">${rows.map((r, i) =>
      `<div class="bars__c" data-tip="${esc(r.tip)}"><div class="rp-col" style="height:${r.total > 0 ? Math.max(2, r.total / max * 100) : 0}%">${keys.filter(k => r[k] > 0).map(k => `<i style="flex:${r[k]};background:${CH[k][1]}"></i>`).join('')}</div><span>${i % every === 0 ? esc(r.label) : ''}</span></div>`).join('')}</div>`;
  }
  const legend = keys => keys.length > 1 ? `<div class="legend">${keys.map(k => `<span><i style="background:${CH[k][1]}"></i>${CH[k][0]}</span>`).join('')}</div>` : '';
  const table = (head, rows, foot) => `<div class="scroll"><table class="tbl rp-tbl"><thead><tr>${head.map(h => `<th class="${h[1] || ''}">${h[0]}</th>`).join('')}</tr></thead><tbody>${rows.join('')}</tbody>${foot ? `<tfoot>${foot}</tfoot>` : ''}</table></div>`;

  /* ---------- Overview ---------- */
  function overview() {
    const n = D.now, b = D.before;
    const profit = n.coverage > 0 ? kpi('Gross profit', egp(Math.round(n.profit)), 'EGP', `<span>${n.margin}% of item sales without VAT${n.coverage < 99.5 ? ` · on the ${Math.round(n.coverage)}% of sales that have a recipe` : ''}</span>`)
      : kd('Items sold', n.items, '', n.items, b.items);
    const keys = ['website', 'till', 'apps'].filter(k => D.byDay.some(d => d[k] > 0));
    const rows = D.byDay.map(d => ({ ...d, total: d.sales, label: RA.fmtDay(d.day, { day: 'numeric', month: 'short' }), tip: `${dayShort(d.day)}|${egp(d.sales)} EGP · ${plural(d.orders, 'order')}${keys.length > 1 ? ' · ' + keys.map(k => CH[k][0] + ' ' + egp(d[k])).join(' · ') : ''}` }));
    const best = [...D.byDay].sort((x, y) => y.sales - x.sales)[0];
    const byHour = Array.from({ length: 24 }, (_, h) => D.heat.reduce((s, r) => ({ orders: s.orders + r[h].orders, sales: s.sales + r[h].sales }), { orders: 0, sales: 0 }));
    return `<div class="grid g4">${kd('Sales', egp(n.sales), 'EGP', n.sales, b.sales)}${kd('Orders', n.orders, '', n.orders, b.orders)}${kd('Average order', egp(n.average), 'EGP', n.average, b.average)}${profit}</div>
      ${!n.orders ? `<section class="card">${nothing()}</section>` : `
      ${D.days > 1 ? `<section class="card"><div class="card__h"><h2>Sales by day</h2><span class="hint">${best && best.sales ? 'Best day: ' + esc(dayShort(best.day)) + ', ' + egp(best.sales) + ' EGP' : ''}</span></div><div class="card__b">${stack(rows, keys, 210)}${legend(keys)}</div></section>`
        : `<section class="card"><div class="card__h"><h2>Sales by hour</h2><span class="hint">The hour each order was paid</span></div><div class="card__b">${RA.bars(byHour.slice(7, 24).map((x, i) => ({ v: x.sales, label: String(i + 7).padStart(2, '0'), tip: `${hh(i + 7)} to ${hh(i + 8)}|${egp(x.sales)} EGP · ${plural(x.orders, 'order')}` })), 180)}</div></section>`}
      <section class="card"><div class="card__h"><h2>When orders come in</h2>${dl('hours')}</div><div class="card__b">${heat()}</div></section>
      <div class="grid g2">
        <section class="card"><div class="card__h"><h2>Where the sales come from</h2></div><div class="card__b">${split(['website', 'till', 'apps'].map(k => { const c = D.channels.find(x => x.id === k); return [CH[k][0], c ? c.sales : 0, CH[k][1]]; }), 'EGP')}
          <dl class="dl rp-dl">${D.channels.map(c => `<dt>${esc(c.name)}</dt><dd>${plural(c.orders, 'order')} · <b>${egp(c.sales)} EGP</b></dd>`).join('')}</dl></div></section>
        <section class="card"><div class="card__h"><h2>Kind of order</h2></div><div class="card__b">${split(KIND.map(k => { const c = D.kinds.find(x => x.name === k[0]); return [k[0], c ? c.orders : 0, k[1]]; }))}
          <dl class="dl rp-dl">${D.kinds.map(c => `<dt>${esc(c.name)}</dt><dd>${plural(c.orders, 'order')} · <b>${egp(c.sales)} EGP</b></dd>`).join('')}</dl></div></section>
      </div>`}
      <p class="note rp-note"><b>How these are counted.</b> Sales are what customers paid for orders that were paid and not refunded, from the website and the till, VAT and delivery fees included, tips left out. An order counts on the day it was placed. Test orders are never counted.</p>`;
  }
  /* orders by day of the week and hour: darker = more orders */
  function heat() {
    let lo = 24, hi = -1; D.heat.forEach(r => r.forEach((c, h) => { if (c.orders) { lo = Math.min(lo, h); hi = Math.max(hi, h); } }));
    if (hi < 0) return '<p class="hint">No orders in this period.</p>';
    lo = Math.min(lo, 8); hi = Math.max(hi, 21);
    const hours = Array.from({ length: hi - lo + 1 }, (_, i) => lo + i), max = Math.max(1, ...D.heat.flat().map(c => c.orders));
    const busiest = []; ORDER.forEach(w => hours.forEach(h => busiest.push([w, h, D.heat[w][h].orders]))); busiest.sort((a, b) => b[2] - a[2]);
    const top = busiest[0];
    return `<div class="rp-heat-wrap"><div class="rp-heat" style="--h:${hours.length}" role="img" aria-label="Orders by day of the week and hour">
      <span></span>${hours.map(h => `<span class="rp-heat__h">${h % 2 === lo % 2 ? String(h).padStart(2, '0') : ''}</span>`).join('')}
      ${ORDER.map(w => `<span class="rp-heat__d">${WD[w]}</span>${hours.map(h => { const c = D.heat[w][h], a = c.orders ? .12 + .88 * c.orders / max : 0;
        return `<i style="${c.orders ? `background:rgba(101,61,38,${a.toFixed(2)})` : ''}" data-tip="${WD[w]} ${hh(h)} to ${hh(h + 1)}|${c.orders ? plural(c.orders, 'order') + ' · ' + egp(c.sales) + ' EGP' : 'No orders'}"></i>`; }).join('')}`).join('')}
    </div></div>
    <div class="rp-heat-key"><span>Fewer</span>${[.12, .34, .56, .78, 1].map(a => `<i style="background:rgba(101,61,38,${a})"></i>`).join('')}<span>More orders</span>${top && top[2] ? `<b>Busiest: ${WD[top[0]]} ${hh(top[1])} to ${hh(top[1] + 1)}, ${plural(top[2], 'order')}</b>` : ''}</div>`;
  }

  /* ---------- Menu: what sells and what earns ---------- */
  function engineer(list) {
    const known = list.filter(i => i.costedQty > 0 && i.qty > 0), total = known.reduce((s, i) => s + i.qty, 0);
    if (known.length < 2 || !total) return { rows: known.map(i => ({ ...i })), line: 0, avg: 0, ok: false };
    const rows = known.map(i => { const price = i.costedNet / i.costedQty, unit = i.cost / i.costedQty; return { ...i, mix: i.qty / total * 100, price, unit, cm: price - unit, profit: (price - unit) * i.qty }; });
    const avg = rows.reduce((s, r) => s + r.cm * r.qty, 0) / total, line = 70 / rows.length;
    rows.forEach(r => { r.cls = r.mix >= line ? (r.cm >= avg ? 'star' : 'plow') : (r.cm >= avg ? 'puzzle' : 'dog'); });
    return { rows, line, avg, ok: true };
  }
  function plot(E) {
    const xs = E.rows.map(r => r.mix), ys = E.rows.map(r => r.cm);
    const xMax = Math.max(E.line * 1.6, ...xs) * 1.08, yMin = Math.min(0, ...ys), yMax = Math.max(E.avg * 1.5, ...ys) * 1.1 || 1;
    const X = v => v / xMax * 100, Y = v => (v - yMin) / (yMax - yMin) * 100;
    const ticks = (lo, hi, n) => { const step = Math.pow(10, Math.floor(Math.log10((hi - lo) / n || 1))), m = [1, 2, 5, 10].find(k => (hi - lo) / (step * k) <= n) * step; const out = []; for (let v = Math.ceil(lo / m) * m; v <= hi + 1e-9; v += m) out.push(+v.toFixed(6)); return out; };
    return `<div class="mx" role="img" aria-label="Each item by how much it sells and how much it earns. The table below has the same numbers.">
      <div class="mx__y">Profit on each one sold (EGP)</div>
      <div class="mx__plot">
        ${ticks(yMin, yMax, 4).map(v => `<span class="mx__gy" style="bottom:${Y(v)}%"><em>${egp(Math.round(v))}</em></span>`).join('')}
        ${ticks(0, xMax, 5).map(v => `<span class="mx__gx" style="left:${X(v)}%"><em>${v}%</em></span>`).join('')}
        <span class="mx__lx" style="left:${X(E.line)}%" data-tip="Popular from here|${E.line.toFixed(1)}% of the items sold (70% of an equal share)"></span>
        <span class="mx__ly" style="bottom:${Y(E.avg)}%" data-tip="Average profit on each item sold|${egp(Math.round(E.avg))} EGP"></span>
        <b class="mx__q mx__q--tl">${CLS.puzzle[0]}</b><b class="mx__q mx__q--tr">${CLS.star[0]}</b><b class="mx__q mx__q--bl">${CLS.dog[0]}</b><b class="mx__q mx__q--br">${CLS.plow[0]}</b>
        ${E.rows.slice().sort((a, b) => b.qty - a.qty).map(r => `<i class="mx__dot" style="left:${X(r.mix)}%;bottom:${Y(r.cm)}%;background:${CLS[r.cls][1]}" data-tip="${esc(r.name)} · ${CLS[r.cls][0]}|${r.qty} sold (${r.mix.toFixed(1)}%) · ${egp(Math.round(r.cm))} EGP profit on each · ${egp(Math.round(r.profit))} EGP in all"></i>`).join('')}
      </div>
      <div class="mx__x">Share of the items sold</div></div>`;
  }
  function menu() {
    if (!D.items.length) return `<section class="card">${nothing()}</section>`;
    const secs = D.sections.map(s => s.name), list = R.sec === 'all' ? D.items : D.items.filter(i => i.section === R.sec);
    const E = engineer(list), noRecipe = list.filter(i => !i.costedQty), sorters = { profit: (a, b) => b.profit - a.profit, qty: (a, b) => b.qty - a.qty, cm: (a, b) => b.cm - a.cm, margin: (a, b) => (b.cm / b.price || 0) - (a.cm / a.price || 0) };
    const rows = E.rows.slice().sort(sorters[R.sort] || sorters.profit), counts = {}; E.rows.forEach(r => { counts[r.cls] = (counts[r.cls] || 0) + 1; });
    const th = (label, key, cls) => [`<button type="button" class="rp-sort${R.sort === key ? ' is-on' : ''}" data-sort="${key}">${label}</button>`, cls];
    const items = R.all ? list : list.slice(0, 15), topQty = list.length ? Math.max(...list.map(i => i.qty)) : 0, total = D.now.itemsNet;
    const est = D.estimated ? `<p class="hint" style="margin-top:10px">Some lines were sold before their recipe was written, so their cost is today's recipe cost.</p>` : '';
    return `<div class="rp-secs"><div class="seg">${[['all', 'Whole menu'], ...secs.map(s => [s, s])].map(s => `<button type="button" data-sec="${esc(s[0])}" class="${R.sec === s[0] ? 'is-on' : ''}">${esc(s[1])}</button>`).join('')}</div></div>
      <section class="card"><div class="card__h"><h2>What sells and what earns</h2>${dl('items', 'Every item (CSV)')}</div><div class="card__b">
        ${E.ok ? `<p class="rp-lede">Each item is placed by how much it sells and how much it earns on each one sold, after ingredients and without VAT. Compare items that do the same job: pick a section above.</p>
          ${plot(E)}
          <div class="mx-key">${Object.keys(CLS).map(k => `<div><b><i style="background:${CLS[k][1]}"></i>${CLS[k][0]} <span>${counts[k] || 0}</span></b><p>${CLS[k][2]}</p></div>`).join('')}</div>
          ${table([['Item'], th('Sold', 'qty', 'r'), ['Price without VAT', 'r hide-s'], ['Ingredients', 'r hide-s'], th('Profit on each', 'cm', 'r'), th('Margin', 'margin', 'r hide-s'), th('Profit in all', 'profit', 'r')],
            rows.map(r => `<tr><td><b>${esc(r.name)}</b><small><span class="rp-cls" style="--c:${CLS[r.cls][1]}">${CLS[r.cls][0]}</span> ${esc(r.category)}${r.costedQty < r.qty ? ` · cost known for ${r.costedQty} of ${r.qty}` : ''}</small></td><td class="r num">${r.qty}<small>${r.mix.toFixed(1)}%</small></td><td class="r num hide-s">${egp(Math.round(r.price))}</td><td class="r num hide-s">${egp(Math.round(r.unit))}</td><td class="r num"><b>${egp(Math.round(r.cm))}</b></td><td class="r num hide-s">${r.price > 0 ? Math.round(r.cm / r.price * 100) + '%' : '—'}</td><td class="r num">${egp(Math.round(r.profit))}</td></tr>`))}${est}`
          : `<div class="note"><b>Add recipes to see what earns.</b> This needs the cost of at least two items in this ${R.sec === 'all' ? 'menu' : 'section'}. Write their recipes in Inventory → Recipes; every sale from then on is costed by itself.${RA.can('stock') ? ' <a href="#stock">Open Inventory</a>' : ''}</div>`}
        ${noRecipe.length && E.ok ? `<p class="hint" style="margin-top:12px">Not placed, no recipe yet: ${noRecipe.slice(0, 12).map(i => esc(i.name)).join(', ')}${noRecipe.length > 12 ? ' and ' + (noRecipe.length - 12) + ' more' : ''}.</p>` : ''}
      </div></section>
      <section class="card"><div class="card__h"><h2>Best sellers</h2><span class="hint">${R.sec === 'all' ? 'The whole menu' : esc(R.sec)}</span></div>
        ${table([['#'], ['Item'], ['Category', 'hide-s'], ['Sold', 'r'], ['Sales', 'r'], ['Share', 'r hide-s']], items.map((t, i) => `<tr><td class="num">${i + 1}</td><td><b>${esc(t.name)}</b>${t.hot + t.iced ? `<small>${t.hot ? t.hot + ' hot' : ''}${t.hot && t.iced ? ' · ' : ''}${t.iced ? t.iced + ' iced' : ''}${t.free ? ' · ' + t.free + ' free' : ''}</small>` : t.free ? `<small>${t.free} free</small>` : ''}${RA.meter(t.qty, topQty)}</td><td class="hide-s">${esc(t.category)}</td><td class="r num"><b>${t.qty}</b></td><td class="r num">${egp(Math.round(t.sales))}</td><td class="r num hide-s">${pct(t.net, total)}%</td></tr>`))}
        ${list.length > 15 ? `<p style="padding:12px 20px"><button class="link js-all" type="button">${R.all ? 'Show the top 15 only' : 'Show all ' + list.length + ' items'}</button></p>` : ''}
        <p class="hint rp-foot">Sales are what was paid for the item: after happy-hour prices and its part of any discount, VAT included. Share is of all item sales.</p></section>
      <div class="grid g2">
        <section class="card"><div class="card__h"><h2>Hot or iced</h2><span class="hint">${plural(D.temps.hot + D.temps.iced, 'drink')}</span></div><div class="card__b">${split([['Hot', D.temps.hot, '#257de0'], ['Iced', D.temps.iced, '#f47230']])}</div></section>
        <section class="card"><div class="card__h"><h2>Extras people add</h2></div><div class="card__b">${D.extras.length ? `<ol class="rank">${D.extras.map((x, i) => `<li><i>${i + 1}</i><span>${esc(x.name)}${RA.meter(x.qty, D.extras[0].qty)}</span><b>${x.qty}<small>times</small></b></li>`).join('')}</ol>` : '<p class="hint">No extras in this period.</p>'}</div></section>
      </div>`;
  }

  /* ---------- Money ---------- */
  function money() {
    const n = D.now;
    if (!n.orders && !n.refunds) return `<section class="card">${nothing()}</section>`;
    const menuPrices = n.sales - n.charges + n.discounts, line = (a, b, cls) => `<dt class="${cls || ''}">${a}</dt><dd class="num ${cls || ''}">${b}</dd>`;
    const payTotal = D.payments.reduce((s, p) => s + p.amount, 0), discTotal = D.discounts.reduce((s, x) => s + x.amount, 0);
    return `<div class="grid g4">${kpi('Without VAT', egp(Math.round(n.net)), 'EGP', `<span>VAT inside the sales: ${egp(n.vat)} EGP</span>`)}${kpi('Discounts and offers', egp(Math.round(n.discounts)), 'EGP', `<span>${pct(n.discounts, menuPrices)}% of the menu prices</span>`)}${kpi('Refunded', egp(n.refunded), 'EGP', `<span>${n.refunds ? plural(n.refunds, 'order') + ', left out of sales' : 'Nothing refunded'}</span>`)}${kpi('Tips', egp(n.tips), 'EGP', '<span>Kept apart, never a sale</span>')}</div>
      <div class="grid g2">
        <section class="card"><div class="card__h"><h2>From menu prices to profit</h2></div><div class="card__b"><dl class="dl rp-dl rp-sum">
          ${line('Items at menu prices', egp(Math.round(menuPrices)))}${line('Discounts and offers', '−' + egp(Math.round(n.discounts)))}${n.charges ? line('Delivery fees and service', '+' + egp(n.charges)) : ''}
          ${line('Sales', egp(n.sales) + ' EGP', 'is-sum')}${line(`VAT (${D.vat}%) inside it`, '−' + egp(n.vat))}${line('Sales without VAT', egp(n.net) + ' EGP', 'is-sum')}
          ${n.appFees ? line('Kept by delivery apps', '−' + egp(n.appFees)) : ''}${n.coverage > 0 ? line(`Ingredients${n.coverage < 99.5 ? ` <small>for ${Math.round(n.coverage)}% of item sales</small>` : ''}`, '−' + egp(Math.round(n.cost))) + line(`Gross profit on those items`, egp(Math.round(n.profit)) + ' EGP', 'is-sum') : ''}
        </dl>${n.coverage > 0 && n.coverage < 99.5 ? '<p class="hint" style="margin-top:10px">Profit is only worked out for items with a recipe. Rent, wages and bills are not in it.</p>' : n.coverage > 0 ? '<p class="hint" style="margin-top:10px">Rent, wages and bills are not in it.</p>' : `<p class="hint" style="margin-top:10px">Write recipes in Inventory to see the ingredient cost and the profit here.</p>`}</div></section>
        <section class="card"><div class="card__h"><h2>How it was paid</h2>${dl('payments')}</div>
          ${D.payments.length ? table([['Way of paying'], ['Payments', 'r'], ['Amount', 'r'], ['Share', 'r']], D.payments.map(p => `<tr><td><b>${esc(p.name)}</b><small>${PAY[p.kind] || esc(p.kind)}</small></td><td class="r num">${p.count}</td><td class="r num"><b>${egp(p.amount)}</b></td><td class="r num">${pct(p.amount, payTotal)}%</td></tr>`),
            `<tr><td>All together</td><td></td><td class="r num">${egp(Math.round(payTotal))}</td><td></td></tr>`) : '<p class="empty">Nothing was paid in this period.</p>'}
          <p class="hint rp-foot">${n.tips ? `Includes ${egp(n.tips)} EGP of tips. ` : ''}A gift card spent is a payment here; a gift card sold is not a sale.</p></section>
      </div>
      <section class="card"><div class="card__h"><h2>Discounts and offers given</h2>${D.discounts.length ? dl('discounts') : ''}</div>
        ${D.discounts.length ? table([['Discount or offer'], ['Kind', 'hide-s'], ['Orders', 'r'], ['Given', 'r'], ['Share', 'r hide-s']], D.discounts.map(x => `<tr><td><b>${esc(x.name || DISC[x.kind] || 'Discount')}</b><small class="only-s">${DISC[x.kind] || esc(x.kind)}</small></td><td class="hide-s">${DISC[x.kind] || esc(x.kind)}</td><td class="r num">${x.uses}</td><td class="r num"><b>${egp(x.amount)}</b></td><td class="r num hide-s">${pct(x.amount, discTotal)}%</td></tr>`))
          + '<p class="hint rp-foot">Happy hour is what the lower price saved. Refill Card is the free drinks.</p>' : '<p class="empty">No discount or offer was used in this period.</p>'}</section>
      <div class="grid g2">
        <section class="card"><div class="card__h"><h2>Delivery apps</h2></div>${D.apps.length ? table([['App'], ['Orders', 'r'], ['Sales', 'r'], ['They kept', 'r'], ['You keep', 'r']], D.apps.map(a => `<tr><td><b>${esc(a.name)}</b></td><td class="r num">${a.orders}</td><td class="r num">${egp(a.sales)}</td><td class="r num">${a.fee ? '−' + egp(a.fee) : '—'}</td><td class="r num"><b>${egp(a.net)}</b></td></tr>`))
          + '<p class="hint rp-foot">What they kept uses the percentage set in Till → Setup → Delivery apps.</p>' : '<p class="empty">No delivery-app orders in this period. They are typed in at the till, with the app chosen.</p>'}</section>
        <section class="card"><div class="card__h"><h2>Refunds</h2><span class="hint">${n.refunds ? plural(n.refunds, 'order') + ' · ' + egp(n.refunded) + ' EGP' : ''}</span></div>${D.refunds.length ? `<div class="card__b"><ol class="rank">${D.refunds.map((r, i) => `<li><i>${i + 1}</i><span>${esc(r.name)}<small>${plural(r.count, 'order')}</small></span><b>${egp(r.amount)}<small>EGP</small></b></li>`).join('')}</ol></div>` : '<p class="empty">Nothing refunded in this period.</p>'}</section>
      </div>`;
  }

  /* ---------- Team ---------- */
  function team() {
    const n = D.now, c = D.customers, people = D.people.filter(p => p.orders || p.refunds);
    return `<section class="card"><div class="card__h"><h2>Who sold what</h2>${people.length ? dl('staff') : ''}</div>
        ${people.length ? table([['Person'], ['Orders', 'r'], ['Sales', 'r'], ['Average', 'r hide-s'], ['Discounts', 'r hide-s'], ['Refunds', 'r'], ['Tips', 'r hide-s']], people.map(p => `<tr><td><b>${esc(p.name)}</b>${p.till ? '' : '<small>Paid online, nobody at the till</small>'}</td><td class="r num">${p.orders}</td><td class="r num"><b>${egp(p.sales)}</b></td><td class="r num hide-s">${egp(p.average)}</td><td class="r num hide-s">${p.discounted ? `${egp(p.discounts)}<small>on ${plural(p.discounted, 'order')}</small>` : '—'}</td><td class="r num">${p.refunds ? `${p.refunds}<small>${egp(p.refunded)} EGP</small>` : '—'}</td><td class="r num hide-s">${p.tips ? egp(p.tips) : '—'}</td></tr>`))
          + '<p class="hint rp-foot">Refunds are counted for the person who gave the money back. Discounts include offers and codes on their orders.</p>' : '<p class="empty">No sales in this period.</p>'}</section>
      <div class="grid g2">
        <section class="card"><div class="card__h"><h2>Cash counts</h2><span class="hint">${plural(D.shifts.closed, 'shift')} closed</span></div>
          ${D.shifts.people.length ? table([['Closed by'], ['Shifts', 'r'], ['Exact', 'r hide-s'], ['Over', 'r'], ['Short', 'r'], ['In all', 'r']], D.shifts.people.map(x => `<tr><td><b>${esc(x.name)}</b></td><td class="r num">${x.shifts}</td><td class="r num hide-s">${x.exact}</td><td class="r num">${x.over ? '+' + egp(x.over) : '—'}</td><td class="r num">${x.short ? '−' + egp(x.short) : '—'}</td><td class="r num"><b class="${x.diff < 0 ? 'rp-bad' : ''}">${x.diff === 0 ? '0' : (x.diff > 0 ? '+' : '−') + egp(Math.abs(x.diff))}</b></td></tr>`))
            + `<p class="hint rp-foot">The drawer counted at closing against what it should hold.${RA.can('shifts') ? ' Every shift is in <a href="#shifts">Till</a>.' : ''}</p>` : '<p class="empty">No shift was closed in this period.</p>'}</section>
        <section class="card"><div class="card__h"><h2>Customers</h2></div><div class="card__b"><dl class="dl rp-dl"><dt>People who ordered</dt><dd><b>${c.total}</b></dd><dt>First time</dt><dd>${c.fresh}</dd><dt>Came back</dt><dd>${c.returning}</dd><dt>Orders with a Refill Card</dt><dd>${c.withCard} of ${n.orders}</dd></dl>
          <hr style="margin:14px 0"><dl class="dl rp-dl"><dt>Website checkouts started</dt><dd>${n.attempts}</dd><dt>Left before paying</dt><dd>${n.unpaid}</dd></dl>
          <p class="hint" style="margin-top:10px">Customers are counted by mobile number, so a till order without a number is not here. Unpaid checkouts are kept for two weeks.</p></div></section>
      </div>
      <section class="card"><div class="card__h"><h2>Top customers</h2>${RA.can('customers') ? '<a href="#customers">All customers</a>' : ''}</div>${D.regulars.length ? table([['Customer'], ['Orders', 'r'], ['Spent', 'r']], D.regulars.map(x => `<tr><td><b>${esc(x.name || 'No name')}</b><small class="num">${esc(x.phone)}</small></td><td class="r num">${x.orders}</td><td class="r num">${egp(x.sales)} EGP</td></tr>`)) : '<p class="empty">No customers with a mobile number in this period.</p>'}</section>`;
  }
})();
