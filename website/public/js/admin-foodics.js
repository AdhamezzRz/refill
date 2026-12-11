/* REFILL · /admin → Foodics: connect a Foodics account, match the menu, and see each website order go into Foodics.
   The server side is foodics.js. */
(function () {
  'use strict';
  const RA = window.RA, { $, esc, api, toast, oops, ask, cairoStamp, plural } = RA;
  const view = $('.js-view');
  let D = null, tab = 'link', onlyOpen = false;

  async function copy(text, what) { try { await navigator.clipboard.writeText(text); toast(what + ' copied'); } catch (e) { toast('Select it and copy it by hand', true); } }
  const egp = n => Number(n || 0).toLocaleString('en-US', { maximumFractionDigits: 2 });
  const STATE = { sent: ['In Foodics', 'good'], waiting: ['Waiting', 'warn'], sending: ['Sending', 'warn'], blocked: ['Needs a match', 'bad'], failed: ['Not sent', 'bad'], unsure: ['Check Foodics', 'bad'] };

  RA.views.foodics = async function () {
    if (!view.querySelector('.js-fdpage')) view.innerHTML = '<div class="skel"></div><div class="skel" style="margin-top:16px;height:260px"></div>';
    try { D = await api('foodics'); if (RA.is('foodics')) { if (D.flash) toast(D.flash, !D.connected); paint(); } } catch (e) { oops(e); }
  };
  async function act(body, done) {
    try { D = await api('foodics', body); paint(); if (done) toast(typeof done === 'function' ? done(D) : done); return D; } catch (e) { oops(e); return null; }
  }

  function paint() {
    const matched = D.rows.filter(r => r.product).length, need = D.rows.length - matched + D.extras.filter(x => !x.option).length;
    const tabs = [['link', 'Connection', ''], ['menu', 'Menu', D.connected ? need || '' : ''], ['orders', 'Orders sent', D.counts.problem || '']];
    view.innerHTML = `<div class="js-fdpage fd">
      <header class="head"><div><h1>Foodics</h1><p>Send each paid website order into Foodics, so it shows on the Foodics cashier and kitchen screens and counts in Foodics reports.</p></div>
        <div class="head__r">${D.connected ? '<button class="btn btn--ghost js-sync" type="button">Refresh from Foodics</button>' : ''}</div></header>
      ${D.note ? `<div class="note note--bad">${esc(D.note)}</div>` : ''}
      ${D.connected && D.counts.problem ? `<div class="note note--bad"><b>${plural(D.counts.problem, 'order needs a look.', 'orders need a look.')}</b> Open Orders sent to see why.</div>` : ''}
      <section class="card"><div class="card__h"><div class="seg js-tabs">${tabs.map(t => `<button type="button" data-tab="${t[0]}" class="${tab === t[0] ? 'is-on' : ''}">${t[1]}${t[2] !== '' ? `<b>${t[2]}</b>` : ''}</button>`).join('')}</div></div>
        <div class="card__b js-body">${tab === 'menu' ? menuHtml() : tab === 'orders' ? ordersHtml() : linkHtml()}</div></section></div>`;
    $('.js-tabs').onclick = e => { const b = e.target.closest('[data-tab]'); if (b) { tab = b.dataset.tab; paint(); } };
    const sy = $('.js-sync'); if (sy) sy.onclick = async () => { sy.disabled = true; sy.textContent = 'Refreshing…'; await act({ sync: 1 }, 'Up to date with Foodics'); };
    wire();
  }

  /* ---------- connection ---------- */
  function linkHtml() {
    const steps = `<ol class="fd-steps">
        <li><b>Ask Foodics for an app.</b> Email <a href="mailto:support@foodics.com">support@foodics.com</a> from the Foodics account owner’s address: you want a private developer app so your website can send its orders into your Foodics account. Ask for the permissions <code>general.read</code>, <code>orders.limited.create</code>, <code>orders.limited.pay</code> and <code>orders.limited.read</code> (and <code>customers.write</code> and <code>customers.list</code> if customers should be saved in Foodics too). Ask them to try it in their sandbox first.</li>
        <li><b>Give them two addresses.</b> The redirect address: ${addr(D.redirect, 'Redirect address')} The webhook address, for the events <code>application.order.updated</code> and <code>menu.updated</code>: ${addr(D.webhook, 'Webhook address')}</li>
        <li><b>Put the keys on the server.</b> Foodics gives you a Client ID and a Client Secret. In Hostinger → your Node.js app → Environment variables, add <code>FOODICS_CLIENT_ID</code>, <code>FOODICS_CLIENT_SECRET</code> and <code>FOODICS_ENV</code> (<code>sandbox</code> to try it, <code>live</code> for real), then restart the app. Never send the secret by chat or email.</li>
        <li><b>Come back here and press Connect.</b> You sign in at Foodics and allow REFILL. Then choose the branch, match the menu, and switch the orders on.</li></ol>`;
    if (!D.configured) return `<div class="fd-intro"><p class="fd-lede">Not set up yet. It takes four steps; the slow one is waiting for Foodics.</p>${steps}</div>`;
    if (!D.connected) return `<div class="fd-intro"><div class="fd-connect"><div><b>Ready to connect</b><p>${D.live ? 'Your live Foodics account. You will sign in at Foodics and allow REFILL.' : 'The Foodics sandbox, a test account. Set FOODICS_ENV to live on the server for the real one. You will sign in at Foodics and allow REFILL.'}</p></div><button class="btn js-connect" type="button">Connect to Foodics</button></div>
      <details class="fd-how"><summary>How it is set up</summary>${steps}</details></div>`;
    const S = D.set, b = D.business || {};
    const sel = (name, list, val, none) => `<select class="input js-set" name="${name}"><option value="">${none}</option>${list.map(x => `<option value="${esc(x.id)}"${x.id === val ? ' selected' : ''}>${esc(x.name)}${x.ref ? ' · ' + esc(x.ref) : ''}</option>`).join('')}</select>`;
    const ready = S.branch && S.pay;
    return `<div class="fd-grid">
      <div class="fd-acct"><span class="pill ${D.live ? 'pill--good' : 'pill--warn'}">${D.live ? 'Live' : 'Sandbox'}</span><b>${esc(b.name || 'Foodics')}</b>
        <p>Account ${esc(b.reference || '')}${b.country ? ' · ' + esc(b.country) : ''} · connected ${esc(cairoStamp(D.connectedAt))}</p>
        <p class="hint">${D.taxIncl ? 'Prices in Foodics are with VAT; orders are sent the same way.' : 'Prices in Foodics are without VAT; orders are sent the same way.'}</p>
        <p class="hint">${D.hookAt ? `Last message from Foodics ${esc(cairoStamp(D.hookAt))} (${esc(D.hookEvent)}).` : 'No message from Foodics yet.'}</p>
        <button class="btn btn--ghost btn--sm js-disconnect" type="button">Disconnect</button></div>
      <div class="fd-set">
        <label class="field"><span>The branch that is REFILL</span>${sel('branch', D.branches, S.branch, 'Choose a branch')}</label>
        <label class="field"><span>Website orders are paid with</span>${sel('pay', D.pays, S.pay, 'Choose a payment method')}
          ${D.pays.some(x => /refill/i.test(x.name)) ? '' : '<button class="link js-makepay" type="button">Make “REFILL website” in Foodics</button>'}</label>
        <label class="field"><span>Delivery fee as a Foodics charge <i>optional</i></span>${sel('charge', D.charges, S.charge, 'None: write it in the notes')}</label>
        <div class="set"><div><b>Send website orders to Foodics</b><p>${!ready ? 'Choose the branch and the payment method first.' : D.live ? 'Each order goes the moment it is paid.' : 'Each order goes the moment it is paid, test orders too (this is the sandbox).'}</p></div><div>${sw('push', S.push, !ready && !S.push)}</div></div>
        <div class="set"><div><b>Send till orders too</b><p>Only if the café’s own till is REFILL’s /pos and Foodics should still see every sale.</p></div><div>${sw('till', S.till)}</div></div>
      </div></div>`;
  }
  const addr = (u, what) => u ? `<span class="fd-addr"><code>${esc(u)}</code><button class="link" type="button" data-copy="${esc(u)}" data-what="${esc(what)}">Copy</button></span>` : '<span class="hint">(set SITE_URL on the server first)</span>';
  const sw = (name, on, off) => `<label class="sw"><input type="checkbox" class="js-sw" data-sw="${name}"${on ? ' checked' : ''}${off ? ' disabled' : ''}><i></i><span>${on ? 'On' : 'Off'}</span></label>`;

  /* ---------- menu ---------- */
  function menuHtml() {
    if (!D.connected) return '<p class="empty"><b>Connect Foodics first</b>The menu is matched once REFILL can read the Foodics products.</p>';
    const pOpts = '<option value="">Not matched</option>' + D.products.map(p => `<option value="${esc(p.id)}">${esc(p.name)} · ${egp(p.price)}${p.active ? '' : ' · inactive'}</option>`).join('');
    const oOpts = '<option value="">Not matched</option>' + D.options.map(p => `<option value="${esc(p.id)}">${esc(p.group ? p.group + ' → ' : '')}${esc(p.name)} · ${egp(p.price)}</option>`).join('');
    const rows = D.rows.filter(r => !onlyOpen || !r.product), xs = D.extras.filter(x => !onlyOpen || !x.option);
    const done = D.rows.filter(r => r.product).length + D.extras.filter(x => x.option).length, all = D.rows.length + D.extras.length;
    const pick = (opts, val) => opts.replace(`value="${esc(val)}"`, `value="${esc(val)}" selected`);
    return `<div class="fd-menu">
      <div class="fd-bar"><div><p><b>${done} of ${all} matched.</b> Orders with something not matched wait here, and go by themselves once it is.</p><p>${D.products.length ? `${plural(D.products.length, 'product')} in Foodics, read ${esc(cairoStamp(D.menuAt))}.` : 'Foodics has no products yet.'}</p></div>
        <div class="fd-bar__r"><label class="sw"><input type="checkbox" class="js-only"${onlyOpen ? ' checked' : ''}><i></i><span>Only not matched</span></label><button class="btn btn--ghost btn--sm js-auto" type="button">Match by name</button></div></div>
      <div class="scroll"><table class="tbl fd-tbl"><thead><tr><th>On the REFILL menu</th><th>In Foodics</th></tr></thead><tbody>
        ${rows.map(r => `<tr class="${r.product ? '' : 'is-open'}"><td><b>${esc(r.label)}</b></td><td><select class="input js-map" data-key="${esc(r.key)}" aria-label="Foodics product for ${esc(r.label)}">${pick(pOpts, r.product)}</select></td></tr>`).join('') || '<tr><td colspan="2" class="hint">Everything is matched.</td></tr>'}
      </tbody></table></div>
      ${D.extras.length ? `<h3 class="fd-h3">Extras</h3><div class="scroll"><table class="tbl fd-tbl"><thead><tr><th>Extra</th><th>Foodics modifier option</th></tr></thead><tbody>
        ${xs.map(x => `<tr class="${x.option ? '' : 'is-open'}"><td><b>${esc(x.name)}</b> <span class="hint num">+${egp(x.price)}</span></td><td><select class="input js-extra" data-id="${esc(x.id)}" aria-label="Foodics option for ${esc(x.name)}">${pick(oOpts, x.option)}</select></td></tr>`).join('') || '<tr><td colspan="2" class="hint">Every extra is matched.</td></tr>'}
      </tbody></table></div>` : ''}</div>`;
  }

  /* ---------- orders ---------- */
  function ordersHtml() {
    if (!D.jobs.length) return `<p class="empty"><b>Nothing sent yet</b>${D.set.push ? 'The next paid website order shows here, with what Foodics said.' : 'Switch on “Send website orders to Foodics” in Connection.'}</p>`;
    return `<div class="scroll"><table class="tbl fd-tbl"><thead><tr><th>Order</th><th>Foodics</th><th class="hide-s">When</th><th></th></tr></thead><tbody>
      ${D.jobs.map(j => { const s = STATE[j.state] || [j.state, 'mute'], again = ['failed', 'unsure', 'blocked'].includes(j.state);
        return `<tr><td><b class="num">#${esc(j.no || '–')}</b> ${esc(j.name)}<small class="num">${egp(j.total)} EGP</small></td>
          <td><span class="pill pill--${s[1]}">${s[0]}</span>${j.ref ? ` <span class="num">${esc(j.ref)}</span>` : ''}${j.ready ? ' <span class="hint">· ready from Foodics</span>' : ''}${j.error ? `<small class="fd-err">${esc(j.error)}</small>` : ''}</td>
          <td class="hide-s num">${esc(cairoStamp(j.sentAt || j.at))}</td>
          <td class="r">${again ? `<button class="btn btn--ghost btn--sm" type="button" data-send="${esc(j.id)}" data-unsure="${j.state === 'unsure' ? 1 : ''}">Send again</button>` : ''}</td></tr>`; }).join('')}
    </tbody></table></div>`;
  }

  function wire() {
    const body = $('.js-body');
    body.onclick = async e => {
      const c = e.target.closest('[data-copy]'); if (c) return copy(c.dataset.copy, c.dataset.what || 'It');
      if (e.target.closest('.js-connect')) { const r = await act({ connect: 1 }); if (r && r.go) location.href = r.go; return; }
      if (e.target.closest('.js-disconnect')) { if (await ask('Disconnect Foodics?', 'Orders stop going to Foodics, and REFILL’s access is taken back. The matches are kept for when you connect again.', 'Disconnect', true)) act({ disconnect: 1 }, 'Disconnected'); return; }
      if (e.target.closest('.js-makepay')) return act({ makePay: 1 }, 'Made in Foodics');
      if (e.target.closest('.js-auto')) return act({ auto: 1 }, d => d.matched ? plural(d.matched, 'new match', 'new matches') : 'Nothing more matches by name');
      const s = e.target.closest('[data-send]');
      if (s) {
        if (s.dataset.unsure && !await ask('Is it in Foodics already?', 'Foodics may have got this order without answering. Look for it in Foodics first: sending it again could make it twice.', 'It is not there: send it')) return;
        s.disabled = true; const r = await act({ send: s.dataset.send }); if (r) toast(r.sent ? 'In Foodics now' : 'Not sent: see why below', !r.sent); return;
      }
    };
    body.onchange = e => {
      const t = e.target;
      if (t.matches('.js-sw')) return act({ set: { [t.dataset.sw]: t.checked } }, 'Saved');
      if (t.matches('.js-set')) return act({ set: { [t.name]: t.value } }, 'Saved');
      if (t.matches('.js-map')) return act({ map: { key: t.dataset.key, product: t.value } }, t.value ? 'Matched' : 'Match removed');
      if (t.matches('.js-extra')) return act({ extra: { id: t.dataset.id, option: t.value } }, t.value ? 'Matched' : 'Match removed');
      if (t.matches('.js-only')) { onlyOpen = t.checked; paint(); }
    };
  }
})();
