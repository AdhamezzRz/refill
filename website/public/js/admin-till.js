/* REFILL · /admin → Till: every shift and its cash count, gift cards, tables, and how the till is set up.
   The till itself is /pos (public/js/pos.js); the sums are made in till.js and gifts.js. */
(function () {
  'use strict';
  const RA = window.RA, { $, $$, esc, api, toast, oops, modal, closeModal, drawer, closeDrawer, ask, egp, plural, cairoStamp } = RA;
  const view = $('.js-view');
  const X = '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>';
  const BIN = '<svg viewBox="0 0 24 24"><path d="M5 7h14M10 7V4.5h4V7M7 7l1 12.5h8L17 7"/></svg>';
  const clone = x => JSON.parse(JSON.stringify(x));
  const KIND = { cash: 'Cash drawer', card: 'Card machine', transfer: 'Transfer (InstaPay, wallet)', other: 'Other', gift: 'Gift card' };
  let D = null, G = null, W = null, dirty = false, tab = 'shifts', gq = '';

  /* ---------- printing: one sheet, everything else hidden while it prints ---------- */
  function print(html, cls) {
    $$('.print-sheet').forEach(n => n.remove());
    const s = document.createElement('div'); s.className = 'print-sheet ' + (cls || ''); s.innerHTML = html; document.body.appendChild(s);
    document.body.classList.add('printing');
    const done = () => { document.body.classList.remove('printing'); s.remove(); window.removeEventListener('afterprint', done); };
    window.addEventListener('afterprint', done);
    setTimeout(() => { try { window.print(); } catch (e) { done(); } }, 60);
  }
  const qr = (text, cell) => { try { const q = window.qrcode(0, 'M'); q.addData(text); q.make(); return q.createSvgTag({ cellSize: cell || 4, margin: 0, scalable: true }); } catch (e) { return ''; } };

  /* ---------- the page ---------- */
  RA.views.shifts = async function () {
    if (!view.querySelector('.js-till')) view.innerHTML = '<div class="skel"></div><div class="skel" style="margin-top:16px;height:260px"></div>';
    D = await api('till'); if (!RA.is('shifts')) return;
    if (!dirty || !W) W = clone(D.setup);
    paint();
    if (tab === 'gifts') loadGifts();
  };
  async function loadGifts() { try { G = await api('till?view=gifts'); D.gifts = G.stats; if (RA.is('shifts') && tab === 'gifts') paint(); } catch (e) { oops(e); } }

  const diffPill = s => s.closedAt == null ? '<span class="pill pill--warn">Open now</span>'
    : s.diff == null ? '<span class="pill pill--mute">Not counted</span>'
    : s.diff === 0 ? '<span class="pill pill--good">Exact</span>'
    : s.diff > 0 ? `<span class="pill pill--warn">${egp(s.diff)} over</span>` : `<span class="pill pill--bad">${egp(-s.diff)} short</span>`;
  const k = (label, val, unit, sub) => `<div class="card kpi"><p>${label}</p><b class="num">${val}${unit ? `<small>${unit}</small>` : ''}</b><span>${sub}</span></div>`;

  function paint() {
    const open = D.shifts.filter(s => !s.closedAt), last = D.shifts.find(s => s.closedAt), tables = W.areas.reduce((n, a) => n + a.tables.length, 0);
    const tabs = [['shifts', 'Shifts', D.shifts.length], ['gifts', 'Gift cards', D.gifts.cards], ['tables', 'Tables', tables], ['setup', 'Setup', '']];
    const shown = open.length ? open : last ? [last] : [];
    view.innerHTML = `<div class="js-till tl">
      <header class="head"><div><h1>Till</h1><p>Every shift and its cash count, gift cards, tables, and how the till is set up.</p></div>
        <div class="head__r">${tab === 'shifts' && D.shifts.length ? '<a class="btn btn--ghost btn--sm" href="/api/admin/till?csv=1">Download shifts</a>' : ''}${tab === 'gifts' ? '<button class="btn btn--sm js-gift-new" type="button">New gift card</button>' : ''}<a class="btn btn--sm${tab === 'gifts' ? ' btn--ghost' : ''}" href="/pos" target="_blank" rel="noopener">Open the till ↗</a></div></header>
      <div class="grid g4">
        ${k('Shifts open now', open.length, '', open.length ? esc(open.map(s => `${s.tillName} · ${s.by}`).join(', ')) : 'No till is open at the moment')}
        ${k(open.length ? 'Sold in this shift' : 'Sold in the last shift', egp(shown.reduce((n, s) => n + s.z.net, 0)), 'EGP', shown.length ? `${plural(shown.reduce((n, s) => n + s.z.orders, 0), 'order')}, after refunds` : 'Nothing sold at the till yet')}
        ${k('Cash in the drawer', egp(open.reduce((n, s) => n + s.z.cash.expected, 0)), 'EGP', open.length ? 'What the open drawers should hold now' : 'Counted again when a shift starts')}
        ${k('Gift cards to honour', egp(D.gifts.owed), 'EGP', D.gifts.withMoney ? `Still on ${plural(D.gifts.withMoney, 'card')}. Money you already took.` : 'No gift card has money on it')}
      </div>
      <section class="card"><div class="card__h"><div class="seg js-tabs">${tabs.map(t => `<button type="button" data-tab="${t[0]}" class="${tab === t[0] ? 'is-on' : ''}">${t[1]}${t[2] !== '' ? `<b>${t[2]}</b>` : ''}</button>`).join('')}</div>${tab === 'gifts' ? `<label class="search"><svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/></svg><input class="input js-gq" type="search" placeholder="Code, name or mobile" value="${esc(gq)}" aria-label="Find a gift card"></label>` : ''}</div>
        <div class="card__b js-body">${tab === 'shifts' ? shiftsHtml() : tab === 'gifts' ? giftsHtml() : tab === 'tables' ? tablesHtml() : setupHtml()}</div></section>
      ${dirty ? `<div class="tl-bar"><p><b>Changes not saved yet.</b> The till keeps the old setup until you save.</p><div><button class="btn btn--ghost js-undo" type="button">Discard</button><button class="btn js-save" type="button">Save changes</button></div></div>` : ''}</div>`;
    $('.js-tabs').onclick = e => { const b = e.target.closest('[data-tab]'); if (!b) return; tab = b.dataset.tab; paint(); if (tab === 'gifts') loadGifts(); };
    const body = $('.js-body');
    if (tab === 'shifts') body.onclick = e => { const r = e.target.closest('tr[data-id]'); if (r) openShift(r.dataset.id); };
    if (tab === 'gifts') {
      $('.js-gift-new').onclick = newGift;
      body.onclick = e => { const r = e.target.closest('tr[data-id]'); if (r) openGift(r.dataset.id); else if (e.target.closest('.js-gift-new2')) newGift(); };
      const q = $('.js-gq'); q.oninput = () => { gq = q.value; body.innerHTML = giftsHtml(); };
    }
    if (tab === 'tables' || tab === 'setup') wireEditor(body);
    const sv = $('.js-save'); if (sv) { sv.onclick = save; $('.js-undo').onclick = () => { W = clone(D.setup); dirty = false; paint(); }; }
  }

  /* ---------- shifts ---------- */
  function shiftsHtml() {
    const bills = D.tabs.length ? `<div class="note tl-bills"><b>${plural(D.tabs.length, 'bill')} kept open at the till</b> · ${egp(D.tabs.reduce((n, t) => n + (t.total || 0), 0))} EGP not paid yet: ${D.tabs.slice(0, 8).map(t => esc(t.name) + ' ' + egp(t.total || 0)).join(', ')}${D.tabs.length > 8 ? ' …' : ''}</div>` : '';
    if (!D.shifts.length) return bills + `<div class="empty"><b>No shift yet</b>A shift starts when someone opens the till and counts the cash in the drawer. It ends with a second count, and the difference is kept here.<p style="margin-top:14px"><a class="btn btn--ghost" href="/pos" target="_blank" rel="noopener">Open the till</a></p></div>`;
    return bills + `<div class="tl-scroll"><table class="tbl"><thead><tr><th>Shift</th><th>Opened</th><th class="hide-s">Closed</th><th class="r">Orders</th><th class="r">Net sales</th><th class="r hide-s">Cash counted</th><th>Drawer</th></tr></thead><tbody>${D.shifts.map(s =>
      `<tr class="go" data-id="${esc(s.id)}" tabindex="0"><td><b class="num">#${s.no}</b><small>${esc(s.tillName)}</small></td><td>${esc(cairoStamp(s.openedAt))}<small>${esc(s.by)}</small></td>
        <td class="hide-s">${s.closedAt ? esc(cairoStamp(s.closedAt)) + `<small>${esc(s.closedBy)}</small>` : '<span class="hint">Still open</span>'}</td>
        <td class="r num">${s.z.orders}</td><td class="r num"><b>${egp(s.z.net)}</b>${s.z.refunds ? `<small>${egp(s.z.refunds)} refunded</small>` : ''}</td>
        <td class="r num hide-s">${s.counted == null ? '—' : egp(s.counted)}<small>of ${egp(s.z.cash.expected)}</small></td><td>${diffPill(s)}</td></tr>`).join('')}</tbody></table></div>
      <p class="hint" style="margin-top:14px">Net sales are what was sold minus what was refunded. Tips and gift cards sold are counted apart: a tip is not a sale, and a gift card becomes a sale when it is spent.</p>`;
  }
  const line = (name, v, cls) => `<dt class="${cls || ''}">${name}</dt><dd class="num ${cls || ''}">${v}</dd>`;
  function zHtml(s, list) {
    const z = s.z, c = z.cash, small = (title, rows) => rows.length ? `<div><p class="lbl">${title}</p><dl class="dl tl-dl">${rows.map(r => line(esc(r.name || '—') + (r.orders != null ? ` <small>${plural(r.orders, 'order')}</small>` : r.uses != null ? ` <small>${plural(r.uses, 'time')}</small>` : ''), egp(r.total != null ? r.total : r.amount))).join('')}</dl></div>` : '';
    return `<div class="cstats"><div><p>Net sales</p><b class="num">${egp(z.net)}</b></div><div><p>Orders</p><b class="num">${z.orders}</b></div><div><p>Average</p><b class="num">${egp(z.average)}</b></div><div><p>Tips</p><b class="num">${egp(z.tips)}</b></div></div>
      <div><p class="lbl">Sales</p><dl class="dl tl-dl">${line('Items sold', z.items)}${line('Before discounts', egp(z.gross))}${z.discounts ? line('Discounts and offers', '−' + egp(z.discounts)) : ''}${z.charges ? line('Delivery and service', egp(z.charges)) : ''}${line('Sales', egp(z.sales))}${z.refunds ? line(`Refunds <small>${plural(z.refundCount, 'order')}</small>`, '−' + egp(z.refunds)) : ''}${line('Net sales', egp(z.net) + ' EGP', 'is-sum')}${line('VAT inside it', egp(z.vat))}${z.gifts.count ? line(`Gift cards sold <small>${z.gifts.count}</small>`, egp(z.gifts.amount)) : ''}</dl></div>
      ${z.methods.length ? `<div><p class="lbl">How it was paid</p><dl class="dl tl-dl">${z.methods.map(m => line(esc(m.name) + (m.refunds || m.gift ? ` <small>${[m.sales ? 'sales ' + egp(m.sales) : '', m.gift ? 'gift cards ' + egp(m.gift) : '', m.refunds ? 'refunds −' + egp(m.refunds) : ''].filter(Boolean).join(' · ')}</small>` : ''), egp(m.total))).join('')}</dl></div>` : ''}
      <div><p class="lbl">The cash drawer</p><dl class="dl tl-dl">${line('Cash at the start', egp(c.float))}${line('Cash sales', egp(c.sales))}${c.gift ? line('Gift cards sold for cash', egp(c.gift)) : ''}${c.in ? line('Cash put in', egp(c.in)) : ''}${c.out ? line('Cash taken out', '−' + egp(c.out)) : ''}${c.drop ? line('Moved to the safe', '−' + egp(c.drop)) : ''}${c.refunds ? line('Cash refunds', '−' + egp(c.refunds)) : ''}${line('Should hold', egp(c.expected) + ' EGP', 'is-sum')}${s.counted != null ? line('Counted', egp(s.counted)) + line('Difference', s.diff === 0 ? 'Exact' : s.diff > 0 ? '+' + egp(s.diff) + ' over' : egp(-s.diff) + ' short', s.diff < 0 ? 'is-bad' : '') : ''}</dl>${s.note ? `<p class="note" style="margin-top:10px"><b>Note at closing:</b> ${esc(s.note)}</p>` : ''}</div>
      ${(s.moves || []).filter(m => m.kind !== 'gift').length ? `<div><p class="lbl">Cash moved</p><ul class="hist hist--o">${s.moves.filter(m => m.kind !== 'gift').map(m => `<li><time>${esc(cairoStamp(m.at))}</time><span>${m.kind === 'in' ? 'Put in' : m.kind === 'out' ? 'Taken out' : 'To the safe'}<small>${esc(m.reason || '')}${m.by ? ' · ' + esc(m.by) : ''}</small></span><b class="num">${m.kind === 'in' ? '+' : '−'}${egp(m.amount)}</b></li>`).join('')}</ul></div>` : ''}
      ${small('By kind of order', z.types)}${z.sources.length > 1 || (z.sources[0] && z.sources[0].name !== 'At the till') ? small('Where it came from', z.sources) : ''}${z.people.length > 1 ? small('By cashier', z.people) : ''}${small('Discounts given', z.discountList)}
      ${list && list.length ? `<div class="no-print"><p class="lbl">Orders in this shift</p><ul class="hist hist--o">${list.map(o => `<li><time>${esc(cairoStamp(o.at))}</time><span>#${esc(o.no || '')} ${esc(o.name || (o.table ? 'Table ' + o.table : 'Till order'))}<small>${esc(o.payments.map(p => p.name).join(' + ') || '—')}${o.by ? ' · ' + esc(o.by) : ''}${o.refund ? ' · refunded' + (o.refund.reason ? ': ' + esc(o.refund.reason) : '') : ''}</small></span><b class="num${o.refund ? ' is-void' : ''}">${egp(o.total)}</b></li>`).join('')}</ul></div>` : ''}`;
  }
  async function openShift(id) {
    let d; try { d = await api('till?view=shift&id=' + encodeURIComponent(id)); } catch (e) { return oops(e); }
    const s = d.shift, head = `${esc(s.tillName)} · opened ${esc(cairoStamp(s.openedAt))} by ${esc(s.by)}${s.closedAt ? ` · closed ${esc(cairoStamp(s.closedAt))}${s.closedBy ? ' by ' + esc(s.closedBy) : ''}` : ''}`;
    const p = drawer(`<div class="drawer__h"><div><h2>Shift #${s.no} ${diffPill(s)}</h2><p>${head}</p></div><button class="icon js-x" type="button" aria-label="Close">${X}</button></div>
      <div class="drawer__b">${zHtml(s, d.orders)}${s.closedAt ? '' : '<p class="note">This shift is still open. It is closed at the till: Shift → Close the shift, where the cash is counted.</p>'}</div>
      <div class="drawer__f"><button class="btn btn--ghost js-print" type="button">Print this report</button></div>`);
    p.onclick = e => {
      if (e.target.closest('.js-x')) closeDrawer();
      else if (e.target.closest('.js-print')) print(`<h1>${esc(D.setup.receipt.title)}</h1><h2>Shift #${s.no} ${s.closedAt ? '· report' : '· so far'}</h2><p>${head}</p>${zHtml(s, null)}`, 'print-z');
    };
  }

  /* ---------- gift cards ---------- */
  const giftState = c => c.off ? ['Switched off', 'mute'] : c.expired ? ['Expired', 'bad'] : c.balance <= 0 ? ['Used up', 'mute'] : ['Active', 'good'];
  function giftsHtml() {
    if (!G) return '<div class="skel" style="height:160px"></div>';
    if (!G.gifts.length) return `<div class="empty"><b>No gift card yet</b>A gift card is a code with money on it, like RG-7K2M-9XQP. The till sells them and takes them as payment, and the holder checks the balance on the website.<p style="margin-top:14px"><button class="btn btn--ghost js-gift-new2" type="button">New gift card</button></p></div>`;
    const q = gq.trim().toLowerCase().replace(/[\s-]/g, ''), list = !q ? G.gifts : G.gifts.filter(c => [c.code, c.to, c.phone, c.note].some(v => String(v || '').toLowerCase().replace(/[\s-]/g, '').includes(q)));
    if (!list.length) return '<div class="empty"><b>Nothing found</b>Try the last four letters of the code, a name or a mobile number.</div>';
    return `<div class="tl-scroll"><table class="tbl"><thead><tr><th>Card</th><th class="r">Left</th><th class="hide-s">Last day</th><th>State</th><th class="hide-s">Made</th></tr></thead><tbody>${list.slice(0, 400).map(c => { const st = giftState(c);
      return `<tr class="go${c.off ? ' is-off' : ''}" data-id="${esc(c.id)}" tabindex="0"><td><b class="num">${esc(c.code)}</b><small>${esc(c.to || 'No name')}${c.phone ? ' · ' + esc(c.phone) : ''}</small></td><td class="r num"><b>${egp(c.balance)}</b><small>of ${egp(c.amount)}</small></td><td class="hide-s">${c.expires ? esc(RA.dayShort(c.expires)) : '<span class="hint">No last day</span>'}</td><td><span class="pill pill--${st[1]}">${st[0]}</span></td><td class="hide-s">${esc(cairoStamp(c.createdAt))}<small>${esc(c.by || '')}</small></td></tr>`; }).join('')}</tbody></table></div>
      <p class="hint" style="margin-top:14px">Sold in all: ${egp(G.stats.sold)} EGP on ${plural(G.stats.cards, 'card')}. Spent so far: ${egp(G.stats.spent)} EGP. A card sold at the till is money in that shift; a card made here is not, so use this for gifts from the house and corrections.</p>`;
  }
  const TX = { issued: 'Loaded', spent: 'Spent', 'put back': 'Put back (refund)', changed: 'Changed here' };
  const share = c => `A REFILL gift card for you${c.to ? ', ' + c.to : ''}: ${egp(c.balance)} EGP.\nCode: ${c.code}\nShow it at the bar when you pay. Balance: ${location.origin}/gift?code=${c.code}`;
  function openGift(id) {
    const c = G.gifts.find(x => x.id === id); if (!c) return;
    const st = giftState(c), wa = String(c.phone || '').replace(/\D/g, '').replace(/^0/, '20');
    const p = drawer(`<div class="drawer__h"><div><h2 class="num">${esc(c.code)}</h2><p>Made ${esc(cairoStamp(c.createdAt))}${c.by ? ' by ' + esc(c.by) : ''}${c.paid ? ' · ' + esc(c.paid) : ''}</p></div><button class="icon js-x" type="button" aria-label="Close">${X}</button></div>
      <div class="drawer__b">
        <div class="tl-gift"><div class="tl-gift__qr">${qr(location.origin + '/gift?code=' + c.code, 3)}</div><div><p class="lbl">Left on the card</p><b class="num">${egp(c.balance)}<small>EGP</small></b><span>of ${egp(c.amount)} EGP · <span class="pill pill--${st[1]}">${st[0]}</span></span></div></div>
        <div class="tl-acts"><button class="btn btn--ghost btn--sm js-copy" type="button">Copy the code</button>${wa ? `<a class="btn btn--ghost btn--sm" href="https://wa.me/${esc(wa)}?text=${encodeURIComponent(share(c))}" target="_blank" rel="noopener">Send on WhatsApp</a>` : ''}<a class="btn btn--ghost btn--sm" href="/gift?code=${esc(c.code)}" target="_blank" rel="noopener">What the holder sees ↗</a></div>
        <div class="row2"><label class="field"><span>Left on it (EGP)</span><input class="input num js-g-bal" inputmode="decimal" value="${c.balance}"></label><label class="field"><span>Last day</span><input class="input js-g-exp" type="date" value="${esc(c.expires || '')}"></label></div>
        <label class="field"><span>For</span><input class="input js-g-to" maxlength="60" value="${esc(c.to || '')}" placeholder="Name of the person"></label>
        <label class="field"><span>Note</span><input class="input js-g-note" maxlength="120" value="${esc(c.note || '')}" placeholder="Only you see this"><small>Changing the balance here is written in the history with your name.</small></label>
        <div><p class="lbl">History</p><ul class="hist hist--o">${c.tx.slice().reverse().map(t => `<li><time>${esc(cairoStamp(t.at))}</time><span>${TX[t.kind] || esc(t.kind)}<small>${esc([t.by, t.ref].filter(Boolean).join(' · '))}</small></span><b class="num">${t.d > 0 ? '+' : '−'}${egp(Math.abs(t.d))}</b></li>`).join('')}</ul></div>
      </div>
      <div class="drawer__f"><button class="btn ${c.off ? 'btn--ghost' : 'btn--bad'} js-g-off" type="button">${c.off ? 'Switch on again' : 'Switch off'}</button><button class="btn js-g-save" type="button">Save</button></div>`);
    const send = async (body, msg) => { try { const r = await api('till', { gift: { id: c.id, ...body } }); G.gifts[G.gifts.indexOf(c)] = r.gift; G.stats = D.gifts = r.stats; toast(msg); closeDrawer(); paint(); } catch (e) { oops(e); } };
    p.onclick = async e => {
      if (e.target.closest('.js-x')) closeDrawer();
      else if (e.target.closest('.js-copy')) { try { await navigator.clipboard.writeText(c.code); toast('Code copied'); } catch (x) { toast(c.code); } }
      else if (e.target.closest('.js-g-save')) send({ action: 'set', balance: Number($('.js-g-bal', p).value.replace(',', '.')), expires: $('.js-g-exp', p).value, to: $('.js-g-to', p).value, note: $('.js-g-note', p).value }, 'Saved');
      else if (e.target.closest('.js-g-off')) {
        if (!c.off && !await ask('Switch this gift card off?', `The till will refuse ${esc(c.code)} until you switch it on again. The ${egp(c.balance)} EGP on it stays there.`, 'Switch off', true)) return;
        send({ action: c.off ? 'on' : 'off' }, c.off ? 'Switched on' : 'Switched off');
      }
    };
  }
  function newGift() {
    const b = modal(`<h2>New gift card</h2><p>Made here, the card is not counted as money in any shift. To sell one over the counter, use the till: More → Gift cards.</p>
      <div class="tl-form"><div class="tl-chips js-amounts">${[100, 200, 300, 500, 1000].map(a => `<button type="button" data-a="${a}">${egp(a)}</button>`).join('')}</div>
        <div class="row2"><label class="field"><span>Amount (EGP)</span><input class="input num js-n-amount" inputmode="numeric" placeholder="200"></label><label class="field"><span>Last day (optional)</span><input class="input js-n-exp" type="date"></label></div>
        <div class="row2"><label class="field"><span>For</span><input class="input js-n-to" maxlength="60" placeholder="Name"></label><label class="field"><span>Mobile</span><input class="input js-n-phone" inputmode="tel" maxlength="20" placeholder="01…"></label></div>
        <label class="field"><span>Note</span><input class="input js-n-note" maxlength="120" placeholder="Why it was made. Only you see this."></label></div>
      <div class="modal__f"><button class="btn btn--ghost js-n-x" type="button">Cancel</button><button class="btn js-n-go" type="button">Make the card</button></div>`);
    b.onclick = async e => {
      const a = e.target.closest('[data-a]'); if (a) { $('.js-n-amount', b).value = a.dataset.a; return; }
      if (e.target.closest('.js-n-x')) return closeModal();
      if (!e.target.closest('.js-n-go')) return;
      try {
        const r = await api('till', { gift: { issue: { amount: Number($('.js-n-amount', b).value), to: $('.js-n-to', b).value, phone: $('.js-n-phone', b).value, expires: $('.js-n-exp', b).value, note: $('.js-n-note', b).value } } });
        if (G) G.gifts.unshift(r.gift); if (G) G.stats = r.stats; D.gifts = r.stats; paint(); madeGift(r.gift);
      } catch (x) { oops(x); }
    };
  }
  function madeGift(c) {
    const wa = String(c.phone || '').replace(/\D/g, '').replace(/^0/, '20');
    const b = modal(`<h2>The card is ready</h2><div class="tl-made"><div class="tl-gift__qr">${qr(location.origin + '/gift?code=' + c.code, 4)}</div><b class="num">${esc(c.code)}</b><span>${egp(c.balance)} EGP${c.to ? ' for ' + esc(c.to) : ''}</span></div>
      <p>Give the code to the person. They say it or show it at the bar when they pay.</p>
      <div class="modal__f"><button class="btn btn--ghost js-m-copy" type="button">Copy the code</button>${wa ? `<a class="btn btn--ghost" href="https://wa.me/${esc(wa)}?text=${encodeURIComponent(share(c))}" target="_blank" rel="noopener">WhatsApp</a>` : ''}<button class="btn js-m-x" type="button">Done</button></div>`);
    b.onclick = async e => { if (e.target.closest('.js-m-x')) closeModal(); else if (e.target.closest('.js-m-copy')) { try { await navigator.clipboard.writeText(c.code); toast('Code copied'); } catch (x) { toast(c.code); } } };
  }

  /* ---------- the editor behind Tables and Setup: W is the working copy, saved in one go ---------- */
  const at = path => path.split('.').reduce((o, key) => o[key], W);
  const sw = (path, on, label) => `<label class="sw"><input type="checkbox" data-sw="${path}"${on ? ' checked' : ''}><i></i>${label || ''}</label>`;
  const inp = (list, i, f, val, o) => `<input class="input${o.num ? ' num' : ''}" data-list="${list}" data-i="${i}" data-f="${f}" value="${esc(val == null ? '' : val)}" placeholder="${esc(o.ph || '')}" aria-label="${esc(o.label || o.ph || f)}"${o.num ? ' inputmode="numeric"' : ''}${o.max ? ` maxlength="${o.max}"` : ''}${o.lock ? ' disabled' : ''}>`;
  const del = (list, i, what, lock) => `<button class="icon js-del" type="button" data-list="${list}" data-i="${i}" aria-label="Remove ${esc(what)}"${lock ? ' disabled' : ''}>${BIN}</button>`;

  function tablesHtml() {
    const numbered = W.areas.some(a => a.tables.some(t => /\d/.test(t.name)));
    return `<div class="tl-ed">${W.areas.length ? '' : '<div class="empty"><b>No tables yet</b>Add an area such as Inside or Terrace, then its tables. The till shows them as a floor plan, keeps one bill per table, and each table gets a QR code for the menu.</div>'}
      ${W.areas.map((a, i) => `<div class="tl-area"><div class="tl-area__h">${inp('areas', i, 'name', a.name, { ph: 'Area name', max: 30 })}<span class="hint">${plural(a.tables.length, 'table')} · ${plural(a.tables.reduce((n, t) => n + (Number(t.seats) || 0), 0), 'seat')}</span>${del('areas', i, 'this area')}</div>
        <div class="tl-tables">${a.tables.map((t, j) => `<div class="tl-table"><label><span>Table</span>${inp(`areas.${i}.tables`, j, 'name', t.name, { ph: '1', max: 12, label: 'Table name' })}</label><label><span>Seats</span>${inp(`areas.${i}.tables`, j, 'seats', t.seats, { ph: '2', num: 1, max: 2, label: 'Seats' })}</label>${del(`areas.${i}.tables`, j, 'table ' + t.name)}</div>`).join('')}
          <button class="tl-add js-add-table" type="button" data-i="${i}">+ Table</button><button class="tl-add js-add-table" type="button" data-i="${i}" data-n="5">+ 5 tables</button></div></div>`).join('')}
      <div class="tl-acts"><button class="btn btn--ghost btn--sm js-add-area" type="button">Add an area</button>${numbered ? '<button class="btn btn--ghost btn--sm js-qr" type="button">Print the table QR codes</button>' : ''}</div>
      <p class="hint">A guest who scans a table's code opens the menu already knowing the table. The code holds the table's number, so give tables numbers (1, 2, 12) and not only names.</p></div>`;
  }
  function setupHtml() {
    const kinds = D.kinds.map(x => [x, KIND[x]]);
    const sel = (list, i, f, val, opts, lock) => `<select class="select" data-list="${list}" data-i="${i}" data-f="${f}" aria-label="Kind"${lock ? ' disabled' : ''}>${opts.map(o => `<option value="${o[0]}"${o[0] === val ? ' selected' : ''}>${o[1]}</option>`).join('')}</select>`;
    const rowSw = (list, i, f, on, label, lock) => `<label class="sw"><input type="checkbox" data-list="${list}" data-i="${i}" data-f="${f}"${on ? ' checked' : ''}${lock ? ' disabled' : ''}><i></i>${label}</label>`;
    const firstCash = W.methods.findIndex(m => m.kind === 'cash');
    const set = (title, text, control) => `<div class="set"><div><b>${title}</b><p>${text}</p></div><div>${control}</div></div>`;
    return `<div class="tl-ed">
      <div class="tl-sec"><h3>Ways to pay</h3><p class="hint">The buttons on the till's pay screen. The kind decides where the money is counted: only a cash drawer kind is counted in the drawer at the end of a shift.</p>
        <div class="tl-rows">${W.methods.map((m, i) => `<div class="tl-row tl-row--pay">${inp('methods', i, 'name', m.name, { ph: 'Name', max: 30 })}${sel('methods', i, 'kind', m.kind, kinds, i === firstCash)}${rowSw('methods', i, 'on', m.on !== false, 'On', i === firstCash)}${del('methods', i, m.name, i === firstCash)}</div>`).join('')}</div>
        <button class="btn btn--ghost btn--sm js-add" type="button" data-list="methods">Add a way to pay</button></div>
      <div class="tl-sec"><h3>Delivery zones</h3><p class="hint">For an order sent out with your own rider. The fee is added to the bill; the smallest order is what the bill must reach before the fee.</p>
        ${set('Offer delivery on the website', 'Customers choose their area at checkout and pay the fee online with the order. Only the zones switched on are offered. Off: the website stays pick-up only, and the zones are for the till.' + (W.online && !W.zones.some(z => z.on !== false && String(z.name || '').trim()) ? ' <b class="tl-warn">Add a zone first: with none, the website offers no delivery.</b>' : ''), sw('online', W.online))}
        ${W.online ? set('A line shown with it', 'Optional. What the customer should expect, shown under the delivery choice.', `<input class="input tl-quick" data-v="onlineNote" maxlength="60" value="${esc(W.onlineNote || '')}" placeholder="About 45 minutes" aria-label="A line shown with delivery on the website">`) : ''}
        <div class="tl-rows">${W.zones.length ? `<div class="tl-row tl-row--zone tl-row--h"><span>Area</span><span>Fee (EGP)</span><span>Smallest order</span><span></span><span></span></div>` : ''}${W.zones.map((z, i) => `<div class="tl-row tl-row--zone">${inp('zones', i, 'name', z.name, { ph: 'El Shorouk', max: 30 })}${inp('zones', i, 'fee', z.fee, { ph: '0', num: 1, max: 4, label: 'Fee' })}${inp('zones', i, 'min', z.min || '', { ph: 'None', num: 1, max: 5, label: 'Smallest order' })}${rowSw('zones', i, 'on', z.on !== false, 'On')}${del('zones', i, z.name)}</div>`).join('')}</div>
        <button class="btn btn--ghost btn--sm js-add" type="button" data-list="zones">Add a zone</button></div>
      <div class="tl-sec"><h3>Delivery apps</h3><p class="hint">Talabat, elmenus and the like. The cashier types the order into the till and picks the app, so the reports show what each one brought and what it kept. Nothing is sent to the app.</p>
        <div class="tl-rows">${W.sources.length ? `<div class="tl-row tl-row--app tl-row--h"><span>App</span><span>Their cut (%)</span><span></span><span></span></div>` : ''}${W.sources.map((o, i) => `<div class="tl-row tl-row--app">${inp('sources', i, 'name', o.name, { ph: 'Talabat', max: 30 })}${inp('sources', i, 'fee', o.fee || '', { ph: '0', max: 5, label: 'Their cut in percent' })}${rowSw('sources', i, 'paid', o.paid !== false, 'Customer pays the app')}${del('sources', i, o.name)}</div>`).join('')}</div>
        <button class="btn btn--ghost btn--sm js-add" type="button" data-list="sources">Add an app</button></div>
      <div class="tl-sec"><h3>Tills</h3><p class="hint">One for each screen that has its own cash drawer. Each till has its own shifts.</p>
        <div class="tl-rows">${W.tills.map((t, i) => `<div class="tl-row tl-row--one">${inp('tills', i, 'name', t.name, { ph: 'Till 1', max: 30 })}${del('tills', i, t.name, W.tills.length < 2)}</div>`).join('')}</div>
        <button class="btn btn--ghost btn--sm js-add" type="button" data-list="tills"${W.tills.length >= 8 ? ' disabled' : ''}>Add a till</button></div>
      <div class="tl-sec"><h3>Rules</h3>
        ${set('A sale needs an open shift', 'The cashier counts the drawer before the first sale, so every pound belongs to a shift.', sw('shift', W.shift))}
        ${set('Count the drawer blind', 'At closing, cashiers count the cash without being told what the drawer should hold. People who may see all shifts still see it.', sw('blind', W.blind))}
        ${set('Ask for a tip', 'The pay screen offers a tip. Tips are kept apart from sales in every report.', sw('tips', W.tips))}
        ${set('Gift cards', 'The till sells gift cards and takes them as payment.', sw('gift', W.gift))}
        ${set('Show till orders on the bar screen', 'A till order appears on the bar screen as "to make" and is ticked off there. Leave it off when the cashier makes the drinks.', sw('bar', W.bar))}
        ${set('Service charge on dine-in', 'A percentage added to bills for a table. 0 for none.', `<span class="tl-unit"><input class="input num" data-v="service" inputmode="numeric" maxlength="2" value="${esc(W.service)}" aria-label="Service charge in percent"><i>%</i></span>`)}
        ${set('Quick cash buttons', 'Notes the cashier taps instead of typing, in pounds, separated by commas.', `<input class="input num tl-quick" data-v="quick" value="${esc(W.quick.join(', '))}" placeholder="50, 100, 200" aria-label="Quick cash amounts">`)}</div>
      <div class="tl-sec"><h3>The receipt</h3><p class="hint">Printed from the till on 80 mm paper, and sent on WhatsApp.</p>
        <div class="tl-rc"><div class="tl-rc__f"><label class="field"><span>Name at the top</span><input class="input" data-r="title" maxlength="30" value="${esc(W.receipt.title)}"></label>
          <label class="field"><span>Lines under it</span><textarea class="area" data-r="lines" rows="3" maxlength="200" placeholder="Up to four lines: what you are, where you are">${esc(W.receipt.lines.join('\n'))}</textarea></label>
          <div class="row2"><label class="field"><span>Tax registration no.</span><input class="input num" data-r="tax" maxlength="30" value="${esc(W.receipt.tax)}"></label><label class="field"><span>Phone</span><input class="input num" data-r="phone" maxlength="20" value="${esc(W.receipt.phone)}"></label></div>
          <label class="field"><span>Last line</span><input class="input" data-r="foot" maxlength="80" value="${esc(W.receipt.foot)}"></label></div>
          <div class="tl-rc__pv js-rc" aria-label="How the receipt starts and ends">${receiptPv()}</div></div></div></div>`;
  }
  const receiptPv = () => { const r = W.receipt; return `<b>${esc(r.title || 'REFILL')}</b>${r.lines.map(l => `<span>${esc(l)}</span>`).join('')}${r.tax ? `<span>Tax reg. ${esc(r.tax)}</span>` : ''}${r.phone ? `<span>${esc(r.phone)}</span>` : ''}<hr><p><i>2 × Flat White</i><i>170</i></p><p><i>1 × Butter Croissant</i><i>75</i></p><hr><p><b>Total</b><b>245 EGP</b></p><hr><span>${esc(r.foot)}</span>`; };

  const BLANK = { methods: () => ({ name: '', kind: 'transfer', on: true }), zones: () => ({ name: '', fee: 0, min: 0, on: true }), sources: () => ({ name: '', paid: true, fee: 0 }), tills: () => ({ name: 'Till ' + (W.tills.length + 1) }) };
  const touch = () => { if (!dirty) { dirty = true; paint(); } };
  function wireEditor(body) {
    body.oninput = e => {
      const t = e.target, keep = () => { const id = [t.dataset.list, t.dataset.i, t.dataset.f, t.dataset.v, t.dataset.r].join('|'), pos = t.selectionStart; touch(); const n = $$('.js-body input, .js-body textarea').find(x => [x.dataset.list, x.dataset.i, x.dataset.f, x.dataset.v, x.dataset.r].join('|') === id); if (n && n !== t) { n.focus(); try { n.setSelectionRange(pos, pos); } catch (x) { /* not a text field */ } } };
      if (t.type === 'checkbox' || t.tagName === 'SELECT') return;
      if (t.dataset.list) { const row = at(t.dataset.list)[t.dataset.i], f = t.dataset.f; row[f] = f === 'name' ? t.value : Number(t.value.replace(',', '.')) || 0; if (f === 'seats' && !t.value.trim()) row[f] = ''; keep(); }
      else if (t.dataset.v === 'service') { W.service = t.value.trim() === '' ? 0 : Number(t.value); keep(); }
      else if (t.dataset.v === 'onlineNote') { W.onlineNote = t.value; keep(); }
      else if (t.dataset.v === 'quick') { W.quick = t.value.split(/[,\s]+/).map(Number).filter(n => Number.isInteger(n) && n > 0); keep(); }
      else if (t.dataset.r) { W.receipt[t.dataset.r] = t.dataset.r === 'lines' ? t.value.split('\n').map(l => l.trim()).filter(Boolean).slice(0, 4) : t.value; const pv = $('.js-rc'); if (pv) pv.innerHTML = receiptPv(); keep(); }
    };
    body.onchange = e => {
      const t = e.target;
      if (t.dataset.sw) { W[t.dataset.sw] = t.checked; dirty = true; paint(); }
      else if (t.dataset.list && t.type === 'checkbox') { at(t.dataset.list)[t.dataset.i][t.dataset.f] = t.checked; dirty = true; paint(); }
      else if (t.dataset.list && t.tagName === 'SELECT') { at(t.dataset.list)[t.dataset.i][t.dataset.f] = t.value; dirty = true; paint(); }
    };
    body.onclick = async e => {
      const d = e.target.closest('.js-del'), a = e.target.closest('.js-add'), tb = e.target.closest('.js-add-table');
      if (d) {
        const list = at(d.dataset.list), row = list[d.dataset.i];
        if (d.dataset.list === 'areas' && row.tables.length && !await ask('Remove this area?', `${esc(row.name || 'This area')} and its ${plural(row.tables.length, 'table')} leave the floor plan. Bills already kept open stay open.`, 'Remove', true)) return;
        list.splice(d.dataset.i, 1); dirty = true; paint();
      } else if (a) { at(a.dataset.list).push(BLANK[a.dataset.list]()); dirty = true; paint(); const rows = $$(`.js-body input[data-list="${a.dataset.list}"][data-f="name"]`); if (rows.length) rows[rows.length - 1].focus(); }
      else if (tb) {
        let next = Math.max(0, ...W.areas.flatMap(x => x.tables.map(t => parseInt(String(t.name).replace(/\D/g, ''), 10) || 0)));
        for (let n = Number(tb.dataset.n) || 1; n > 0 && W.areas[tb.dataset.i].tables.length < 60; n--) W.areas[tb.dataset.i].tables.push({ name: String(++next), seats: 2 });
        dirty = true; paint();
      } else if (e.target.closest('.js-add-area')) { W.areas.push({ name: W.areas.length ? '' : 'Inside', tables: [] }); dirty = true; paint(); const n = $$('.js-body input[data-list="areas"]'); n[n.length - 1].focus(); }
      else if (e.target.closest('.js-qr')) printQr();
    };
  }
  async function save() {
    const b = $('.js-save'); b.disabled = true;
    try { const r = await api('till', { setup: W }); D.setup = r.setup; W = clone(r.setup); dirty = false; toast('Saved. The till picks it up within half a minute.'); paint(); }
    catch (e) { oops(e); b.disabled = false; }
  }
  function printQr() {
    const cards = [];
    for (const a of W.areas) for (const t of a.tables) { const n = String(t.name).replace(/\D/g, '').slice(0, 3); if (n) cards.push(`<div class="qrc"><b>${esc(D.setup.receipt.title || 'REFILL')}</b><div>${qr(location.origin + '/order?table=' + n, 5)}</div><strong>Table ${esc(t.name)}</strong><span>Scan for the menu</span><small>${esc(a.name)}</small></div>`); }
    if (!cards.length) return toast('Give the tables numbers first.', true);
    print(`<div class="qrs">${cards.join('')}</div>`, 'print-qr');
  }
})();
