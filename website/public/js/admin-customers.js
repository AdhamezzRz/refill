/* REFILL · admin panel: Customers. Everyone who ordered, holds a Refill Card or was added by hand, with what they
   buy and how often. The server side is customers.js: a profile is put together there from the orders, the cards
   and the details saved here (name, email, birthday, tags, note, blocked). */
(function () {
  'use strict';
  const RA = window.RA, { $, $$, esc, api, toast, oops, modal, closeModal, drawer, closeDrawer, ask, egp, plural, cairoStamp } = RA;
  const view = $('.js-view');
  const S = { seg: 'all', q: '', tag: '', sort: 'last', shown: 100 };   // kept while the panel is open, so coming back shows the same list
  let D = null;

  /* ---------- words ---------- */
  const SEG = { new: ['New', 'good'], regular: ['Regular', 'good'], lapsed: ['Lapsed', 'warn'], top: ['Top spender', 'top'], birthday: ['Birthday this month', 'warn'], blocked: ['Blocked', 'bad'] };
  const SEG_HELP = { all: '', new: 'Their first order was in the last 30 days.', regular: 'Three orders or more in the last 60 days.',
    lapsed: 'Ordered at least twice, but not in the last 45 days. Worth a message.', top: 'The top tenth by money spent.', card: 'They hold a Refill Card.', birthday: 'Their saved birthday is this month.',
    blocked: 'Marked blocked: the staff see a warning. Orders are never stopped.' };
  const USUAL = { morning: 'Mornings, before noon', afternoon: 'Afternoons, 12 to 5', evening: 'Evenings, 5 to 9', night: 'Late, after 9' };
  const STATUS = { paid: ['Being made', 'warn'], ready: ['Ready', 'good'], collected: ['Collected', 'mute'], refunded: ['Refunded', 'bad'] };
  const SORTS = [['last', 'Latest order first'], ['spent', 'Most spent first'], ['orders', 'Most orders first'], ['name', 'Name, A to Z']];
  const tel = p => String(p).replace(/^(\d{3})(\d{4})(\d{4})$/, '$1 $2 $3');
  const initials = n => (String(n).trim().split(/\s+/).slice(0, 2).map(w => [...w][0] || '').join('') || '?').toUpperCase();
  const dayText = d => d ? new Intl.DateTimeFormat(window.RL || 'en-GB', { timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(d + 'T12:00:00Z')) : '';
  const ago = n => n == null ? 'No orders yet' : n <= 0 ? 'Today' : n === 1 ? 'Yesterday' : n < 61 ? n + ' days ago' : n < 730 ? Math.round(n / 30.4) + ' months ago' : Math.floor(n / 365) + ' years ago';
  const pills = c => c.segs.filter(s => SEG[s]).sort((a, b) => (b === 'blocked') - (a === 'blocked')).map(s => `<span class="pill pill--${SEG[s][1]}">${SEG[s][0]}</span>`).join(' ');
  const query = extra => `customers?seg=${S.seg}&sort=${S.sort}&q=${encodeURIComponent(S.q)}&tag=${encodeURIComponent(S.tag)}${extra || ''}`;
  const x = '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>';

  /* ---------- the list ---------- */
  function rows() {
    const list = D.customers;
    if (!list.length) return D.kpi.customers
      ? `<p class="empty"><b>Nobody here</b>${S.q || S.tag ? 'Nothing matches that search in this group.' : 'No customer is in this group right now.'}</p>`
      : '<p class="empty"><b>No customers yet</b>They appear here by themselves after their first paid order or when they get a Refill Card. You can also add one by hand.</p>';
    return `<ul class="custs"><li class="cust cust--h" aria-hidden="true"><span></span><span>Customer</span><span>Orders</span><span>Spent</span><span>Last order</span></li>${list.slice(0, S.shown).map(c =>
      `<li class="cust${c.blocked ? ' is-blocked' : ''}" data-p="${esc(c.phone)}" tabindex="0" role="button" aria-label="${esc(c.name)}, open">
        <i class="av">${esc(initials(c.name))}</i>
        <div class="cust__who"><b>${esc(c.name)}</b><small class="num">${esc(tel(c.phone))}${c.card ? ` · Refill Card${c.card.free ? ', ' + plural(c.card.free, 'free drink') + ' waiting' : ''}` : ''}</small>
          <small class="cust__m">${c.orders ? `${plural(c.orders, 'order')} · ${egp(c.spent)} EGP · ${ago(c.lastAgo).toLowerCase()}` : 'No orders yet'}</small>
          ${c.segs.some(s => SEG[s]) || c.tags.length ? `<span class="cust__t">${pills(c)}${c.tags.map(t => ` <span class="tag">${esc(t)}</span>`).join('')}</span>` : ''}</div>
        <div class="cust__n"><b class="num">${c.orders}</b></div>
        <div class="cust__n"><b class="num">${egp(c.spent)}</b><small>EGP</small></div>
        <div class="cust__n"><b>${ago(c.lastAgo)}</b><small>${esc(dayText(c.lastDay))}</small></div></li>`).join('')}</ul>
      ${list.length > S.shown ? `<p class="custs__more"><button class="btn btn--ghost btn--sm js-cmore" type="button">Show ${Math.min(200, list.length - S.shown)} more</button><span class="hint">Showing ${S.shown} of ${D.total}</span></p>`
        : D.total > list.length ? `<p class="hint" style="padding:12px 20px">Showing the first ${list.length} of ${D.total}. Search or pick a group to see the rest.</p>` : ''}`;
  }
  async function paint(keep) {
    const d = await api(query()); if (!RA.is('customers')) return;
    D = d;
    const k = (label, val, sub) => `<div class="card kpi"><p>${label}</p><b class="num">${val}</b><span>${sub}</span></div>`;
    if (keep && $('.js-culist')) { $('.js-culist').innerHTML = rows(); }
    else {
      view.innerHTML = `<header class="head"><div><h1>Customers</h1><p>Everyone who has ordered, holds a Refill Card or was added by hand. Tap a customer for the full picture.</p></div>
          <div class="head__r"><a class="btn btn--ghost btn--sm js-cuexp" href="#">Export</a><button class="btn js-cuadd" type="button">Add a customer</button></div></header>
        <div class="grid g4">${k('Customers', egp(d.kpi.customers), d.kpi.buyers === d.kpi.customers ? 'All of them have ordered' : egp(d.kpi.buyers) + ' have ordered')}${k('New this month', egp(d.kpi.fresh), 'First order in the last 30 days')}${k('Come back', d.kpi.returning + '<small>%</small>', 'Ordered more than once')}${k('Average spend', egp(Math.round(d.kpi.average)) + '<small>EGP</small>', 'For each customer who ordered')}</div>
        <div class="mtools custtools"><div class="seg js-cusegs" role="group" aria-label="Groups">${d.segs.map(s => `<button type="button" data-s="${s[0]}" class="${S.seg === s[0] ? 'is-on' : ''}" aria-pressed="${S.seg === s[0]}">${s[1]}<b>${d.counts[s[0]]}</b></button>`).join('')}</div></div>
        <div class="mtools"><label class="search"><svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/></svg><input class="input js-cuq" type="search" placeholder="Name, number or tag" value="${esc(S.q)}" aria-label="Search customers"></label><span class="gap"></span>
          ${d.tags.length || S.tag ? `<select class="select input custsel js-cutag" aria-label="Show one tag"><option value="">Every tag</option>${(d.tags.some(t => t.name.toLowerCase() === S.tag.toLowerCase()) || !S.tag ? d.tags : d.tags.concat({ name: S.tag, n: 0 })).map(t => `<option value="${esc(t.name)}"${t.name.toLowerCase() === S.tag.toLowerCase() ? ' selected' : ''}>${esc(t.name)} (${t.n})</option>`).join('')}</select>` : ''}
          <select class="select input custsel js-cusort" aria-label="Order of the list">${SORTS.map(o => `<option value="${o[0]}"${S.sort === o[0] ? ' selected' : ''}>${o[1]}</option>`).join('')}</select></div>
        <p class="hint custhelp js-cuhelp"></p>
        <section class="card js-culist">${rows()}</section>`;
      $('.js-cusegs').onclick = e => { const b = e.target.closest('button'); if (b) { S.seg = b.dataset.s; S.shown = 100; paint().catch(oops); } };
      let t; $('.js-cuq').oninput = e => { clearTimeout(t); t = setTimeout(() => { S.q = e.target.value.trim(); S.shown = 100; paint(true).catch(oops); }, 260); };
      if ($('.js-cutag')) $('.js-cutag').onchange = e => { S.tag = e.target.value; S.shown = 100; paint().catch(oops); };
      $('.js-cusort').onchange = e => { S.sort = e.target.value; paint(true).catch(oops); };
      $('.js-cuadd').onclick = add;
      const list = $('.js-culist');
      list.onclick = e => { if (e.target.closest('.js-cmore')) { S.shown += 200; list.innerHTML = rows(); return; } const li = e.target.closest('.cust[data-p]'); if (li) open(li.dataset.p).catch(oops); };
      list.onkeydown = e => { if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('.cust[data-p]')) { e.preventDefault(); e.target.click(); } };
    }
    $('.js-cuexp').href = '/api/admin/' + query('&export=1');
    $('.js-cuhelp').textContent = [SEG_HELP[S.seg], S.tag ? `Only the tag “${S.tag}”.` : ''].filter(Boolean).join(' ');
  }

  /* ---------- add one by hand ---------- */
  function add() {
    const b = modal(`<h2>Add a customer</h2><p>For someone who has not ordered yet. Their orders join by themselves the first time they use this number.</p>
      <div class="modal__body"><label class="field"><span>Name</span><input class="input js-an" maxlength="60" autocomplete="off"></label>
        <label class="field"><span>Mobile number</span><input class="input num js-ap" type="tel" inputmode="tel" maxlength="20" placeholder="01xxxxxxxxx" autocomplete="off"></label>
        <label class="field"><span>Note</span><input class="input js-ao" maxlength="500" placeholder="Optional, like: oat milk" autocomplete="off"></label></div>
      <div class="modal__f"><button class="btn btn--ghost js-ax" type="button">Cancel</button><button class="btn js-as" type="button">Add</button></div>`);
    const go = async () => {
      try {
        const r = await api('customers', { save: { isNew: true, name: $('.js-an', b).value, phone: $('.js-ap', b).value, note: $('.js-ao', b).value } });
        closeModal(); toast('Customer added.'); await paint(); show(r);
      } catch (e) { oops(e); }
    };
    b.onclick = e => { if (e.target.closest('.js-ax')) closeModal(); else if (e.target.closest('.js-as')) go(); };
    $('.modal__body', b).onkeydown = e => { if (e.key === 'Enter' && e.target.matches('input')) go(); };
  }

  /* ---------- one customer ---------- */
  async function open(phone) { show(await api('customers?id=' + encodeURIComponent(phone))); }
  function show(r) {
    const c = r.customer, M = r.months, wa = '20' + c.phone.replace(/^0/, ''), b = c.birthday || {};
    let tags = c.tags.slice();
    const stat = (label, val, sub) => `<div><p>${label}</p><b class="num">${val}</b>${sub ? `<span>${sub}</span>` : ''}</div>`;
    const facts = [];
    if (c.firstDay) facts.push(['First order', `${esc(dayText(c.firstDay))}`]);
    if (c.top.length) facts.push(['Favourites', c.top.map(t => `${esc(t.name)} <span class="hint">× ${t.qty}</span>`).join('<br>')]);
    if (c.usual) facts.push(['Usually comes', USUAL[c.usual]]);
    if (c.channels.length) facts.push(['Orders through', c.channels.map(h => `${esc(h.name)} ${h.orders}`).join(' · ')]);
    if (c.savedWithOffers) facts.push(['Saved with offers', `${egp(c.savedWithOffers)} EGP`]);
    if (c.coupons.length) facts.push(['Coupons used', c.coupons.map(esc).join(', ')]);
    if (c.refunds) facts.push(['Refunded orders', String(c.refunds)]);
    const tagBox = () => `${tags.map((t, i) => `<span class="tag">${esc(t)}<button type="button" data-rm="${i}" aria-label="Remove the tag ${esc(t)}">×</button></span>`).join('')}${tags.length < 8 ? '<input class="js-tin" maxlength="24" placeholder="' + (tags.length ? 'Add another' : 'For example: VIP, student, office next door') + '" aria-label="Add a tag" autocomplete="off">' : ''}`;
    const ideas = () => { const have = tags.map(t => t.toLowerCase()), left = (D ? D.tags : []).filter(t => !have.includes(t.name.toLowerCase())).slice(0, 6); return tags.length < 8 && left.length ? 'Used before: ' + left.map(t => `<button type="button" class="tagidea" data-add="${esc(t.name)}">${esc(t.name)}</button>`).join(' ') : ''; };
    const p = drawer(`<div class="drawer__h"><div class="who"><i class="av">${esc(initials(c.name))}</i><div><h2>${esc(c.name)}</h2><p class="num">${esc(tel(c.phone))}</p></div></div><button class="icon js-x" type="button" aria-label="Close">${x}</button></div>
      <div class="drawer__b">
        ${c.blocked ? '<div class="note note--bad"><b>Blocked.</b> A warning for the staff. Their orders are not stopped.</div>' : ''}
        ${c.segs.some(s => SEG[s] && s !== 'blocked') ? `<div>${pills({ segs: c.segs.filter(s => s !== 'blocked') })}</div>` : ''}
        <div class="cstats">${stat('Orders', c.orders)}${stat('Spent', egp(c.spent), 'EGP')}${stat('Average', egp(c.average), 'EGP an order')}${stat('Last order', c.orders ? ago(c.lastAgo) : '—', c.orders ? esc(dayText(c.lastDay)) : 'No orders yet')}</div>
        <dl class="dl"><dt>Mobile</dt><dd><a href="tel:${esc(c.phone)}">${esc(tel(c.phone))}</a> · <a href="https://wa.me/${esc(wa)}" target="_blank" rel="noopener">WhatsApp</a></dd>
          ${c.email ? `<dt>Email</dt><dd><a href="mailto:${esc(c.email)}">${esc(c.email)}</a></dd>` : ''}
          <dt>Refill Card</dt><dd>${c.card ? `${RA.can('cards') ? `<a class="num" href="#cards" title="Open the Refill Cards">${esc(c.card.code)}</a>` : `<span class="num">${esc(c.card.code)}</span>`} · ${plural(c.card.stamps, 'stamp')}${c.card.free ? `<br><b>${plural(c.card.free, 'free drink')} waiting</b>` : ''}` : 'No card yet'}</dd>
          ${facts.map(f => `<dt>${f[0]}</dt><dd>${f[1]}</dd>`).join('')}</dl>
        <hr>
        <div class="row2"><label class="field"><span>Name</span><input class="input js-kn" maxlength="60" value="${esc(c.name === 'No name yet' ? '' : c.name)}" autocomplete="off"></label>
          <label class="field"><span>Email</span><input class="input js-ke" type="email" maxlength="120" value="${esc(c.email)}" placeholder="Optional" autocomplete="off"></label></div>
        <div class="field"><span>Birthday</span><div class="bday"><select class="select input js-kd" aria-label="Day"><option value="">Day</option>${Array.from({ length: 31 }, (_, i) => `<option${b.d === i + 1 ? ' selected' : ''}>${i + 1}</option>`).join('')}</select>
          <select class="select input js-km" aria-label="Month"><option value="">Month</option>${M.map((m, i) => `<option value="${i + 1}"${b.m === i + 1 ? ' selected' : ''}>${m}</option>`).join('')}</select>
          <input class="input num js-ky" type="number" inputmode="numeric" min="1900" max="2100" step="1" placeholder="Year" value="${b.y || ''}" aria-label="Year, optional"></div><small>The year is optional. Customers with a birthday this month have their own group.</small></div>
        <div class="field"><span>Tags</span><div class="tagbox js-tags">${tagBox()}</div><small class="tagideas js-tideas">${ideas()}</small><small>Press Enter after each one. Up to 8. Use them to find a group again, like “VIP” or “office next door”.</small></div>
        <label class="field"><span>Note</span><textarea class="input area js-ko" maxlength="500" placeholder="Anything the team should know. For example: oat milk, allergic to nuts.">${esc(c.note)}</textarea></label>
        <div class="set set--one"><div><b>Blocked</b><p>A warning only: the name shows in red here and at the till. It never stops an order.</p></div><div><label class="sw"><input type="checkbox" class="js-kb"${c.blocked ? ' checked' : ''}><i></i><span class="js-kbl">${c.blocked ? 'Blocked' : 'No'}</span></label></div></div>
        <div><p class="lbl">Orders</p>${c.history.length ? `<ul class="hist hist--o">${c.history.map(h => `<li><time>${esc(cairoStamp(h.at))}</time><span>${h.no ? '#' + esc(h.no) : 'Order'} · ${esc(h.channel)}${h.status !== 'collected' ? ` <span class="pill pill--${(STATUS[h.status] || ['', 'mute'])[1]}">${(STATUS[h.status] || [esc(h.status)])[0]}</span>` : ''}<small>${esc(h.items)}</small></span><b class="num${h.status === 'refunded' ? ' is-void' : ''}">${egp(h.total)}</b></li>`).join('')}</ul>${c.more ? `<p class="hint" style="margin-top:8px">And ${plural(c.more, 'older order')}. Find them in Orders by searching for the number.</p>` : ''}` : '<p class="hint" style="margin-top:8px">No orders yet.</p>'}</div>
        ${c.saved ? `<div class="more"><div class="set"><div><b>Remove the saved details</b><p>${c.orders || c.card ? 'The name, email, birthday, tags and note saved here are deleted. Their orders and their Refill Card stay.' : 'This customer was added by hand and has no orders, so they leave the list.'}</p></div><div><button class="btn btn--bad btn--sm js-krm" type="button">Remove</button></div></div></div>` : ''}
      </div>
      <div class="drawer__f"><button class="btn btn--ghost js-x" type="button">Close</button><button class="btn js-ksave" type="button">Save</button></div>`);
    const redraw = focus => { $('.js-tags', p).innerHTML = tagBox(); $('.js-tideas', p).innerHTML = ideas(); if (focus && $('.js-tin', p)) $('.js-tin', p).focus(); };
    const addTag = v => { let did = false; String(v).split(',').forEach(s => { s = s.replace(/\s+/g, ' ').trim().slice(0, 24); if (s && tags.length < 8 && !tags.some(t => t.toLowerCase() === s.toLowerCase())) { tags.push(s); did = true; } }); return did; };
    const typed = () => { const i = $('.js-tin', p); if (i && i.value.trim()) { addTag(i.value); i.value = ''; return true; } return false; };
    p.onkeydown = e => {
      if (!e.target.matches('.js-tin')) return;
      if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); typed(); redraw(true); }
      else if (e.key === 'Backspace' && !e.target.value && tags.length) { tags.pop(); redraw(true); }
    };
    p.onchange = e => { if (e.target.matches('.js-kb')) $('.js-kbl', p).textContent = e.target.checked ? 'Blocked' : 'No'; };
    p.onclick = async e => {
      if (e.target.closest('.js-x')) return closeDrawer();
      const rm = e.target.closest('[data-rm]'), idea = e.target.closest('[data-add]');
      if (rm) { tags.splice(Number(rm.dataset.rm), 1); return redraw(true); }
      if (idea) { addTag(idea.dataset.add); return redraw(); }
      if (e.target.closest('.js-tags') && !e.target.closest('.tag') && $('.js-tin', p)) return $('.js-tin', p).focus();
      try {
        if (e.target.closest('.js-ksave')) {
          typed();
          const n = await api('customers', { save: { phone: c.phone, name: $('.js-kn', p).value, email: $('.js-ke', p).value, birthday: { d: $('.js-kd', p).value, m: $('.js-km', p).value, y: $('.js-ky', p).value },
            tags, note: $('.js-ko', p).value, blocked: $('.js-kb', p).checked } });
          const top = $('.drawer__b', p).scrollTop;
          toast('Saved.'); if (RA.is('customers')) await paint(); show(n); $('.drawer__b', p).scrollTop = top;
        } else if (e.target.closest('.js-krm')) {
          if (!await ask('Remove the saved details?', `The name, email, birthday, tags and note saved for ${esc(c.name)} will be deleted.${c.orders || c.card ? ' Their orders and their Refill Card stay.' : ''}`, 'Remove', true)) return;
          const g = await api('customers', { remove: c.phone }); toast('Saved details removed.');
          if (RA.is('customers')) await paint();
          if (g.gone) closeDrawer(); else await open(c.phone);
        }
      } catch (err) { oops(err); }
    };
  }

  RA.views.customers = async function (arg) {
    view.innerHTML = '<div class="skel"></div><div class="skel" style="margin-top:16px;height:260px"></div>';
    await paint();
    if (arg && /^\+?[\d٠-٩]{10,15}$/.test(arg)) { history.replaceState(null, '', '#customers'); open(arg).catch(oops); }
  };
})();
