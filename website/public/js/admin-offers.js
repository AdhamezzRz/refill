/* REFILL · admin panel: Offers. Happy hours, promotions, coupon codes and the till's named discounts.
   The server side is offers.js; the sum itself is offers-core.js, the same file the website's bag and the till run. */
(function () {
  'use strict';
  const RA = window.RA, { $, $$, esc, api, toast, oops, modal, closeModal, drawer, closeDrawer, ask, egp, plural, cairoStamp } = RA;
  const O = window.RefillOffers, view = $('.js-view');
  const KIND = { event: 'Happy hour', promo: 'Promotion', coupon: 'Coupon', discount: 'Till discount' };
  const kindOf = r => r.kind === 'event' && r.mode === 'only' ? 'Serving hours' : KIND[r.kind];
  const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  let D = null, tab = 'all';

  /* ---------- words ---------- */
  const names = () => { const g = new Map(), i = new Map(); D.tree.forEach(s => s.groups.forEach(x => { g.set(x.id, x); x.items.forEach(it => i.set(it.id, it)); })); return { g, i }; };
  function scopeText(s) {
    if (!s || s.all) return 'Everything on the menu';
    const n = names(), parts = (s.groups || []).map(id => n.g.has(id) ? n.g.get(id).title : null).concat((s.items || []).map(id => n.i.has(id) ? n.i.get(id).name : null)).filter(Boolean);
    if (!parts.length) return 'Nothing on the menu any more';
    return parts.length > 3 ? parts.slice(0, 2).join(', ') + ' and ' + (parts.length - 2) + ' more' : parts.join(', ');
  }
  const day = d => new Intl.DateTimeFormat(window.RL || 'en-GB', { timeZone: 'UTC', day: 'numeric', month: 'short', year: d.slice(0, 4) === D.today.slice(0, 4) ? undefined : 'numeric' }).format(new Date(d + 'T12:00:00Z'));
  function whenText(r) {
    const w = O.whenText(r), dates = r.from && r.to ? `${day(r.from)} to ${day(r.to)}` : r.from ? `from ${day(r.from)}` : r.to ? `until ${day(r.to)}` : '';
    return [w, dates].filter(Boolean).join(' · ') || 'Always';
  }
  function whatText(r) {
    if (r.kind === 'discount') return O.gives(r) + ' the bill, picked by the cashier';
    if (r.kind === 'event') return r.mode === 'only' ? `${scopeText(r.scope)}: served only at these times` : `${O.gives(r)} · ${scopeText(r.scope)}`;
    if (r.type === 'bxgy') return `Buy ${r.buy} of ${scopeText(r.scope)}, get ${r.get}${r.getScope ? ' of ' + scopeText(r.getScope) : ''} ${r.value >= 100 ? 'free' : 'at ' + r.value + '% off'}`;
    if (r.type === 'bundle') return r.get ? `${r.buy} of ${scopeText(r.scope)} + ${r.get} of ${scopeText(r.getScope || r.scope)} for ${r.value} EGP` : `Any ${r.buy} of ${scopeText(r.scope)} for ${r.value} EGP`;
    return `${O.gives(r)} · ${scopeText(r.scope)}` + (r.min ? ` · orders of ${r.min} EGP or more` : '') + (r.minQty ? ` · ${r.minQty} items or more` : '');
  }
  const STATE = { live: ['Live now', 'good'], waiting: ['On · outside its hours', ''], soon: ['Scheduled', 'warn'], ended: ['Ended', 'mute'], off: ['Off', 'mute'] };
  const pill = r => { const s = STATE[r.state] || STATE.off, always = r.state === 'live' && (r.kind === 'coupon' || r.kind === 'discount'); return `<span class="pill ${s[1] ? 'pill--' + s[1] : ''}">${always ? 'Active' : s[0]}</span>`; };
  const limits = r => r.kind !== 'coupon' ? '' : [r.uses ? `${r.uses} uses in total` : '', r.perPerson ? (r.perPerson === 1 ? 'once for each customer' : `${r.perPerson} times for each customer`) : '', r.firstOrder ? 'first order only' : ''].filter(Boolean).join(' · ');

  /* ---------- the list ---------- */
  RA.views.offers = async function () {
    if (!view.querySelector('.js-offers')) view.innerHTML = '<div class="skel"></div><div class="skel" style="margin-top:16px;height:260px"></div>';
    D = await api('offers'); if (!RA.is('offers')) return;
    paint();
  };
  function paint() {
    const all = D.rules.filter(r => D.till || r.kind !== 'discount'), list = all.filter(r => tab === 'all' || r.kind === tab);
    const live = all.filter(r => r.state === 'live' && r.kind !== 'discount').length, uses = all.reduce((s, r) => s + r.used.uses, 0), amount = all.reduce((s, r) => s + r.used.amount, 0);
    const tabs = [['all', 'All'], ['event', 'Happy hours'], ['promo', 'Promotions'], ['coupon', 'Coupons']].concat(D.till ? [['discount', 'Till discounts']] : []);
    const k = (label, val, unit, sub) => `<div class="card kpi"><p>${label}</p><b class="num">${val}${unit ? `<small>${unit}</small>` : ''}</b><span>${sub}</span></div>`;
    view.innerHTML = `<div class="js-offers">
      <header class="head"><div><h1>Offers</h1><p>Happy hours, promotions and coupon codes. The website${D.till ? ', the till' : ''} and the receipt all use the same sum.</p></div>
        <div class="head__r"><button class="btn js-new" type="button">New offer</button></div></header>
      <div class="grid g3">
        ${k('Live right now', live, '', live ? 'Applied to orders by themselves, or with a code' : 'Nothing is running at the moment')}
        ${k('Orders with an offer', uses, '', 'Paid orders, since the start')}
        ${k('Given to customers', egp(Math.round(amount)), 'EGP', 'Money taken off those orders')}
      </div>
      <section class="card"><div class="card__h"><div class="seg js-tabs">${tabs.map(t => `<button type="button" data-tab="${t[0]}" class="${tab === t[0] ? 'is-on' : ''}">${t[1]}<b>${t[0] === 'all' ? all.length : all.filter(r => r.kind === t[0]).length}</b></button>`).join('')}</div></div>
        <div class="card__b offers">${list.length ? list.map(row).join('') : `<div class="empty"><b>${all.length ? 'Nothing of this kind yet' : 'No offers yet'}</b>Start with a happy hour for the quiet part of the afternoon, or a welcome code for new customers.<p style="margin-top:14px"><button class="btn btn--ghost js-new" type="button">New offer</button></p></div>`}</div></section>
      <p class="hint" style="margin-top:14px">How they combine: a happy-hour price comes first. Then one promotion, the one that saves the customer most. A coupon replaces the promotion when it saves more, unless you let it combine. Each discount is rounded to a whole pound.</p></div>`;
    $$('.js-new').forEach(b => b.onclick = starters);
    $('.js-tabs').onclick = e => { const b = e.target.closest('[data-tab]'); if (b) { tab = b.dataset.tab; paint(); } };
    $('.offers').onclick = e => { const a = e.target.closest('[data-edit]'); if (a) edit(D.rules.find(r => r.id === a.closest('[data-id]').dataset.id)); };
    $('.offers').onchange = async e => {
      const sw = e.target.closest('[data-sw]'); if (!sw) return;
      try { D = await api('offers', { id: sw.closest('[data-id]').dataset.id, action: sw.checked ? 'on' : 'off' }); toast(sw.checked ? 'Switched on' : 'Switched off'); paint(); } catch (x) { oops(x); sw.checked = !sw.checked; }
    };
  }
  function row(r) {
    const used = r.used.uses ? `<b>${plural(r.used.uses, 'order')}</b> · ${egp(Math.round(r.used.amount))} EGP given` + (r.uses ? ` · ${Math.max(0, r.uses - r.used.uses)} left` : '') : 'Not used yet';
    return `<article class="offer${r.on === false || r.state === 'ended' ? ' is-off' : ''}" data-id="${r.id}">
      <button class="offer__main" type="button" data-edit>
        <span class="offer__top"><i class="offer__k offer__k--${r.kind}">${kindOf(r)}</i>${r.kind === 'coupon' ? `<code>${esc(r.code)}</code>` : ''}</span>
        <b>${esc(r.name)}</b><span>${esc(whatText(r))}</span>
        <small>${esc(whenText(r))}${limits(r) ? ' · ' + esc(limits(r)) : ''}</small></button>
      <div class="offer__side"><span class="offer__used">${used}</span>${pill(r)}<label class="sw" title="${r.on === false ? 'Switch on' : 'Switch off'}"><input type="checkbox" data-sw${r.on === false ? '' : ' checked'} aria-label="${esc(r.name)} is on"><i></i></label></div></article>`;
  }

  /* ---------- a new one: pick a starting point ---------- */
  const START = [
    ['event', 'Happy hour', 'A lower price at the quiet hours: 20% off from 3 to 5.', { kind: 'event', name: 'Happy hour', mode: 'percent', value: 20, start: 900, end: 1020 }],
    ['event', 'Served only at certain times', 'Breakfast until noon: outside the hours it cannot be ordered.', { kind: 'event', name: 'Breakfast', mode: 'only', start: 480, end: 720, scope: { groups: [], items: [] } }],
    ['promo', 'Money off', 'A percentage or an amount off the order, or off some items. No code needed.', { kind: 'promo', type: 'off', name: '10% off', mode: 'percent', value: 10 }],
    ['promo', 'Buy some, get one', 'Buy 2, get 1 free. Or buy a coffee and get a pastry at half price.', { kind: 'promo', type: 'bxgy', name: 'Buy 2, get 1 free', buy: 2, get: 1, value: 100, scope: { groups: [], items: [] } }],
    ['promo', 'A set for one price', 'A coffee and a croissant for one price, or any three pastries.', { kind: 'promo', type: 'bundle', name: 'Coffee and croissant', buy: 1, get: 1, value: 150, scope: { groups: [], items: [] }, getScope: { groups: [], items: [] } }],
    ['coupon', 'Coupon code', 'A code the customer types: for new customers, an apology, a partner.', { kind: 'coupon', name: 'Welcome', code: 'WELCOME10', mode: 'percent', value: 10, perPerson: 1 }],
    ['discount', 'Till discount', 'A named discount the cashier picks: staff, friends of the house.', { kind: 'discount', name: 'Staff', mode: 'percent', value: 30 }],
  ];
  function starters() {
    const list = START.filter(s => D.till || s[0] !== 'discount');
    const b = modal(`<h2>New offer</h2><p>Pick the closest one. Everything can be changed on the next screen, and nothing is live until you save.</p>
      <div class="starters">${list.map((s, i) => `<button type="button" data-st="${START.indexOf(s)}"><i class="offer__k offer__k--${s[0]}">${kindOf(s[3])}</i><b>${s[1]}</b><span>${s[2]}</span></button>`).join('')}</div>
      <div class="modal__f"><button class="btn btn--ghost" data-x type="button">Cancel</button></div>`);
    b.onclick = e => {
      if (e.target.closest('[data-x]')) return closeModal();
      const s = e.target.closest('[data-st]'); if (!s) return;
      closeModal(); edit({ on: true, days: [], from: '', to: '', start: null, end: null, channels: [], scope: { all: true }, show: true, ...JSON.parse(JSON.stringify(START[+s.dataset.st][3])) });
    };
  }

  /* ---------- the editor ---------- */
  const hm = m => m == null ? '' : O.hm(m), mins = v => { const m = /^(\d{1,2}):(\d{2})$/.exec(v || ''); return m ? +m[1] * 60 + +m[2] : null; };
  const flat = s => { if (!s || s.all) return { all: true }; const g = new Set(s.groups || []); (s.secs || []).forEach(id => { const sec = D.tree.find(x => x.id === id); if (sec) sec.groups.forEach(x => g.add(x.id)); }); return { groups: [...g], items: [...(s.items || [])] }; };
  function edit(src) {
    const R = JSON.parse(JSON.stringify(src)), isNew = !R.id, open = new Set();
    R.scope = flat(R.scope); if (R.getScope) R.getScope = flat(R.getScope);
    let find = '';
    const seg = (key, opts, cur) => `<div class="seg" role="group">${opts.map(o => `<button type="button" data-seg="${key}" data-v="${o[0]}" class="${String(cur) === String(o[0]) ? 'is-on' : ''}">${o[1]}</button>`).join('')}</div>`;
    const num = (key, label, unit, hint, ph) => `<label class="field"><span>${label}</span><span class="unit"><input class="input num" type="number" inputmode="decimal" min="0" step="any" data-f="${key}" value="${R[key] || ''}" placeholder="${ph || ''}"><em>${unit}</em></span>${hint ? `<small>${hint}</small>` : ''}</label>`;
    const sw = (key, title, text) => `<div class="set"><div><b>${title}</b><p>${text}</p></div><div><label class="sw"><input type="checkbox" data-c="${key}"${R[key] ? ' checked' : ''}><i></i></label></div></div>`;
    function scope(key, label) {
      const s = R[key] || { all: true }, q = find.trim().toLowerCase();
      const tree = s.all ? '' : `<input class="input" type="search" placeholder="Find an item or a category" data-find value="${esc(find)}">` + D.tree.map(sec => {
        const groups = sec.groups.map(g => {
          const whole = s.groups.includes(g.id), picked = g.items.filter(it => s.items.includes(it.id)).length, hit = !q || g.title.toLowerCase().includes(q), items = g.items.filter(it => hit || it.name.toLowerCase().includes(q));
          if (!items.length && !hit) return '';
          const show = open.has(key + g.id) || (q && !g.title.toLowerCase().includes(q));
          return `<div class="scope__g"><div class="scope__r"><label class="ck"><input type="checkbox" data-g="${g.id}" data-k="${key}"${whole ? ' checked' : ''}><span>${esc(g.title)}</span></label>
            <button type="button" class="scope__o" data-open="${key + g.id}" aria-expanded="${!!show}">${whole ? 'All ' + g.items.length : picked ? picked + ' of ' + g.items.length : plural(g.items.length, 'item')} <i>${show ? '▴' : '▾'}</i></button></div>
            ${show ? `<div class="scope__i">${items.map(it => `<label class="ck"><input type="checkbox" data-i="${it.id}" data-k="${key}"${whole || s.items.includes(it.id) ? ' checked' : ''}${whole ? ' disabled' : ''}><span>${esc(it.name)}${it.hidden ? ' <em>hidden</em>' : ''}</span></label>`).join('')}</div>` : ''}</div>`;
        }).join('');
        return groups ? `<p class="lbl">${esc(sec.title)}</p>${groups}` : '';
      }).join('');
      return `<div class="scope"><p class="lbl">${label}</p>${seg('all:' + key, [[1, 'Everything on the menu'], [0, 'Chosen items']], s.all ? 1 : 0)}${s.all ? '' : `<div class="scope__t">${tree}</div><small class="hint">${esc(scopeText(s))}</small>`}</div>`;
    }
    function body() {
      const k = R.kind, timedOn = R.start != null, money = (max, min) => `${seg('mode', [['percent', 'Percent'], ['amount', 'Pounds']], R.mode)}
        <div class="row2">${num('value', R.mode === 'amount' ? 'Money off' : 'Percent off', R.mode === 'amount' ? 'EGP' : '%')}${max && R.mode !== 'amount' ? num('max', 'At most', 'EGP', 'Optional. The most it takes off one order.', 'No limit') : '<span></span>'}</div>
        ${min ? num('min', 'Smallest order', 'EGP', 'Optional. It works on orders of at least this much (VAT included).', 'Any order') : ''}`;
      let what = '';
      if (k === 'event') what = `<p class="lbl">What happens</p>${seg('mode', [['percent', 'Percent off'], ['amount', 'Pounds off'], ['fixed', 'Set price'], ['only', 'Served only then']], R.mode)}
        ${R.mode === 'only' ? '<p class="note">Outside the days and hours below, these items stay on the menu but cannot be ordered, and the menu says when they are served.</p>'
          : `<div class="row2">${num('value', R.mode === 'fixed' ? 'Happy-hour price' : R.mode === 'amount' ? 'Off the price' : 'Percent off', R.mode === 'percent' ? '%' : 'EGP', R.mode === 'percent' ? '' : 'A menu price, without VAT, like the prices in the menu editor.')}<span></span></div>`}
        ${scope('scope', R.mode === 'only' ? 'Which items' : 'On which items')}`;
      else if (k === 'promo') what = `<p class="lbl">What it does</p>${seg('type', [['off', 'Money off'], ['bxgy', 'Buy some, get one'], ['bundle', 'A set for one price']], R.type)}` + (
        R.type === 'off' ? money(true, true) + `<div class="row2">${num('minQty', 'At least this many items', 'items', 'Optional. For “any 3 pastries, 15% off”.', 'Any number')}<span></span></div>` + scope('scope', 'Takes money off')
        : R.type === 'bxgy' ? `<div class="row2">${num('buy', 'The customer buys', 'items')}${num('get', 'and gets', 'items')}</div><div class="row2">${num('value', 'at', '% off', '100 = free. The cheapest ones are the free ones.')}${num('limit', 'Times on one order', 'times', 'Optional.', 'No limit')}</div>
          ${scope('scope', 'Buys from')}${seg('same', [[1, 'Gets from the same items'], [0, 'Gets something else']], R.getScope ? 0 : 1)}${R.getScope ? scope('getScope', 'Gets from') : ''}`
        : `<div class="row2">${num('buy', 'This many', 'items')}${num('get', 'plus this many of something else', 'items', 'Leave 0 for “any 3 pastries”.', '0')}</div><div class="row2">${num('value', 'For', 'EGP', 'What the customer pays for the set, VAT included.')}${num('limit', 'Sets on one order', 'sets', 'Optional.', 'No limit')}</div>
          ${scope('scope', R.get ? 'The first items' : 'Any of these')}${R.get ? scope('getScope', 'The other items') : ''}`);
      else if (k === 'coupon') what = `<div class="row2"><label class="field"><span>Code</span><input class="input code" maxlength="20" data-f="code" value="${esc(R.code || '')}" autocapitalize="characters" autocomplete="off" spellcheck="false"><small>Letters and digits. The customer types it in the bag.</small></label>
          <label class="field"><span>&nbsp;</span><button class="btn btn--ghost js-gen" type="button">Make a random code</button></label></div>
        <p class="lbl">What it gives</p>${money(true, true)}${scope('scope', 'Takes money off')}
        <p class="lbl">Limits</p><div class="row2">${num('uses', 'Uses in total', 'uses', 'Optional.', 'No limit')}${num('perPerson', 'For each customer', 'times', 'Counted by mobile number.', 'No limit')}</div>
        ${sw('firstOrder', 'First order only', 'Only for a mobile number that has never ordered before.')}${sw('combine', 'Works on top of a promotion', 'Off: the customer gets whichever saves more, the code or the promotion. On: both.')}`;
      else what = `<p class="lbl">What it gives</p>${money(false, false)}<p class="note">The cashier picks it at the till. It comes off what is left after happy hours, promotions and a coupon.</p>`;
      const when = k === 'discount' ? '' : `<hr><p class="lbl">When</p>
        <div class="days">${[['', 'Every day']].concat(DAYS.map((d, i) => [i, d])).map(d => `<button type="button" data-day="${d[0]}" class="${d[0] === '' ? (R.days.length ? '' : 'is-on') : R.days.includes(d[0]) ? 'is-on' : ''}">${d[1]}</button>`).join('')}</div>
        ${seg('timed', [[0, 'All day'], [1, 'Between two times']], timedOn ? 1 : 0)}
        ${timedOn ? `<div class="row2"><label class="field"><span>From</span><input class="input num" type="time" data-t="start" value="${hm(R.start)}"></label><label class="field"><span>Until</span><input class="input num" type="time" data-t="end" value="${hm(R.end)}"><small>Cairo time. Past midnight is fine: 22:00 until 02:00.</small></label></div>` : ''}
        <div class="row2"><label class="field"><span>First day</span><input class="input num" type="date" data-f="from" value="${esc(R.from || '')}"><small>Empty: starts now.</small></label><label class="field"><span>Last day</span><input class="input num" type="date" data-f="to" value="${esc(R.to || '')}"><small>Empty: runs until you switch it off.</small></label></div>
        ${D.till ? `<p class="lbl">Where</p>${seg('where', [['', 'Website and till'], ['online', 'Website only'], ['till', 'Till only']], R.channels.length === 1 ? R.channels[0] : '')}` : ''}`;
      const show = k === 'event' || k === 'promo' ? `${sw('show', 'Announce it on the website menu', 'A line at the top of the menu while it runs. Happy-hour prices always show next to the old price.')}
        <label class="field"><span>The line customers read</span><input class="input" maxlength="120" data-f="note" value="${esc(R.note || '')}" placeholder="For example: 20% off iced drinks, every day from 3 to 5."><small>Optional. Without it, the name is used.</small></label>` : '';
      return `<label class="field"><span>Name</span><input class="input" maxlength="50" data-f="name" value="${esc(R.name || '')}"><small>${k === 'discount' ? 'The cashier sees it, and it prints on the receipt.' : 'Customers see it on their order.'}</small></label>${what}${when}${show}
        ${isNew ? '' : `<div class="more"><div class="set"><div><b>Make a copy</b><p>A copy starts switched off, so you can change it first.</p></div><div><button class="btn btn--ghost btn--sm js-copy" type="button">Copy</button></div></div>
          <div class="set"><div><b>Remove this offer</b><p>Orders that already used it keep their discount.${src.used && src.used.uses ? ' Used on ' + plural(src.used.uses, 'order') + ' so far.' : ''}</p></div><div><button class="btn btn--bad btn--sm js-rm" type="button">Remove</button></div></div></div>`}`;
    }
    const p = drawer(`<div class="drawer__h"><div><h2>${isNew ? 'New ' + kindOf(R).toLowerCase() : esc(R.name)}</h2><p class="js-sum"></p></div><button class="btn btn--ghost btn--sm" data-close type="button">Close</button></div>
      <div class="drawer__b js-ob"></div><div class="drawer__f"><button class="btn btn--ghost" data-close type="button">Cancel</button><button class="btn js-save" type="button">${isNew ? 'Save and switch on' : 'Save'}</button></div>`);
    const box = $('.js-ob', p);
    const sum = () => { let t = ''; try { t = whatText(R) + ' · ' + whenText(R); } catch (e) { /* half typed */ } $('.js-sum', p).textContent = t; };
    const draw = keep => { const y = box.scrollTop, f = keep && document.activeElement && document.activeElement.matches('[data-find]'); box.innerHTML = body(); box.scrollTop = y; if (f) { const i = $('[data-find]', box); if (i) { i.focus(); i.setSelectionRange(find.length, find.length); } } sum(); };
    draw();
    box.oninput = e => {
      const t = e.target;
      if (t.matches('[data-find]')) { find = t.value; return draw(true); }
      if (t.dataset.f) { R[t.dataset.f] = t.type === 'number' ? (t.value === '' ? '' : Number(t.value)) : t.dataset.f === 'code' ? (t.value = t.value.toUpperCase().replace(/[^A-Z0-9]/g, '')) : t.value; if (t.dataset.f === 'get' && R.kind === 'promo' && R.type === 'bundle') { if (R.get && !R.getScope) R.getScope = { groups: [], items: [] }; return draw(); } sum(); }
      if (t.dataset.t) { R[t.dataset.t] = mins(t.value); sum(); }
    };
    box.onchange = e => {
      const t = e.target;
      if (t.dataset.c) { R[t.dataset.c] = t.checked; return; }
      const s = t.dataset.k && R[t.dataset.k]; if (!s) return;
      if (t.dataset.g) { const g = D.tree.flatMap(x => x.groups).find(x => x.id === t.dataset.g); s.groups = s.groups.filter(x => x !== g.id); if (t.checked) { s.groups.push(g.id); s.items = s.items.filter(id => !g.items.some(it => it.id === id)); } }
      if (t.dataset.i) { s.items = s.items.filter(x => x !== t.dataset.i); if (t.checked) s.items.push(t.dataset.i); }
      draw();
    };
    p.onclick = async e => {
      if (e.target.closest('[data-close]')) return closeDrawer();
      const sg = e.target.closest('[data-seg]'), dy = e.target.closest('[data-day]'), op = e.target.closest('[data-open]');
      if (op) { open.has(op.dataset.open) ? open.delete(op.dataset.open) : open.add(op.dataset.open); return draw(); }
      if (dy) { const d = dy.dataset.day; if (d === '') R.days = []; else { const n = +d; R.days = R.days.includes(n) ? R.days.filter(x => x !== n) : R.days.concat(n).sort(); if (R.days.length === 7) R.days = []; } return draw(); }
      if (sg) {
        const key = sg.dataset.seg, v = sg.dataset.v;
        if (key.startsWith('all:')) { const sk = key.slice(4); R[sk] = v === '1' ? { all: true } : { groups: [], items: [] }; }
        else if (key === 'timed') { if (v === '1') { R.start = R.start == null ? 900 : R.start; R.end = R.end == null ? 1020 : R.end; } else { R.start = null; R.end = null; } }
        else if (key === 'where') R.channels = v ? [v] : [];
        else if (key === 'same') R.getScope = v === '1' ? null : { groups: [], items: [] };
        else if (key === 'type') { R.type = v; if (v === 'off') { R.mode = R.mode === 'amount' ? 'amount' : 'percent'; R.value = 10; } else if (v === 'bxgy') { R.buy = R.buy || 2; R.get = R.get || 1; R.value = 100; } else { R.buy = R.buy || 1; R.get = R.get == null ? 1 : R.get; R.value = 150; if (R.get && !R.getScope) R.getScope = { groups: [], items: [] }; } }
        else if (key === 'mode') { if (R.mode !== v) { R.mode = v; if (v === 'only') { if (R.scope.all) R.scope = { groups: [], items: [] }; if (R.start == null) { R.start = 480; R.end = 720; } } else R.value = ''; } }
        return draw();
      }
      if (e.target.closest('.js-gen')) { const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; R.code = Array.from(crypto.getRandomValues(new Uint8Array(8)), b => A[b % A.length]).join(''); return draw(); }
      if (e.target.closest('.js-copy')) { try { D = await api('offers', { id: R.id, action: 'copy' }); closeDrawer(); paint(); toast('Copied. The copy is switched off.'); } catch (x) { oops(x); } return; }
      if (e.target.closest('.js-rm')) {
        if (!await ask('Remove this offer?', `“${esc(R.name)}” stops working at once. Orders that already used it keep their discount.`, 'Remove', true)) return;
        try { D = await api('offers', { id: R.id, action: 'remove' }); closeDrawer(); paint(); toast('Removed'); } catch (x) { oops(x); } return;
      }
      const sv = e.target.closest('.js-save'); if (!sv) return;
      sv.disabled = true;
      try { D = await api('offers', { save: R }); closeDrawer(); paint(); toast(isNew ? 'Saved. It is on.' : 'Saved'); } catch (x) { oops(x); sv.disabled = false; }
    };
  }
})();
