/* REFILL · /admin → API: keys that let another program read the data, webhooks that tell other systems
   the moment something happens, the last deliveries, and how to use both. The server side is api.js. */
(function () {
  'use strict';
  const RA = window.RA, { $, $$, esc, api, toast, oops, modal, closeModal, drawer, closeDrawer, ask, cairoStamp, plural } = RA;
  const view = $('.js-view');
  let D = null, tab = 'keys';

  const scopeName = id => ((D.scopes.find(s => s.id === id) || {}).name || id);
  const eventName = id => ((D.events.find(e => e.id === id) || {}).name || id);
  const base = () => location.origin + '/api/v1';
  const hostOf = u => { try { return new URL(u).host; } catch (e) { return u; } };
  async function copy(text, what) { try { await navigator.clipboard.writeText(text); toast(what + ' copied'); } catch (e) { toast('Select it and copy it by hand', true); } }

  RA.views.api = async function () {
    if (!view.querySelector('.js-apipage')) view.innerHTML = '<div class="skel"></div><div class="skel" style="margin-top:16px;height:260px"></div>';
    try { D = await api('api'); if (RA.is('api')) paint(); } catch (e) { oops(e); }
  };

  function paint() {
    const hooksOff = D.hooks.filter(h => h.off && h.offNote).length;
    const tabs = [['keys', 'Keys', D.keys.length], ['hooks', 'Webhooks', D.hooks.length], ['log', 'Deliveries', D.log.length], ['docs', 'How to use it', '']];
    view.innerHTML = `<div class="js-apipage ap">
      <header class="head"><div><h1>API and webhooks</h1><p>Let another program read your orders, menu, customers, stock or sales, and tell other systems the moment something happens.</p></div>
        <div class="head__r">${tab === 'keys' ? '<button class="btn js-newkey" type="button">New key</button>' : tab === 'hooks' ? '<button class="btn js-newhook" type="button">New webhook</button>' : ''}</div></header>
      ${D.mode !== 'live' ? '<div class="note note--warn"><b>Payments are in test mode.</b> The API and webhooks only see test orders until Kashier is switched to live, and then only live ones.</div>' : ''}
      ${hooksOff ? `<div class="note note--bad"><b>${plural(hooksOff, 'webhook was', 'webhooks were')} switched off by itself.</b> ${D.maxFails} deliveries in a row failed. Open it in Webhooks to see why, then switch it back on.</div>` : ''}
      <section class="card"><div class="card__h"><div class="seg js-tabs">${tabs.map(t => `<button type="button" data-tab="${t[0]}" class="${tab === t[0] ? 'is-on' : ''}">${t[1]}${t[2] !== '' ? `<b>${t[2]}</b>` : ''}</button>`).join('')}</div></div>
        <div class="card__b js-body">${tab === 'keys' ? keysHtml() : tab === 'hooks' ? hooksHtml() : tab === 'log' ? logHtml() : docsHtml()}</div></section></div>`;
    $('.js-tabs').onclick = e => { const b = e.target.closest('[data-tab]'); if (b) { tab = b.dataset.tab; paint(); } };
    const nk = $('.js-newkey'); if (nk) nk.onclick = () => keyForm(null);
    const nh = $('.js-newhook'); if (nh) nh.onclick = () => hookForm(null);
    $('.js-body').onclick = e => {
      const k = e.target.closest('[data-key]'); if (k) return keyForm(D.keys.find(x => x.id === k.dataset.key));
      const h = e.target.closest('[data-hook]'); if (h) return hookDrawer(D.hooks.find(x => x.id === h.dataset.hook));
      const c = e.target.closest('[data-copy]'); if (c) return copy(c.dataset.copy, c.dataset.what || 'It');
      if (e.target.closest('.js-newkey2')) return keyForm(null);
      if (e.target.closest('.js-newhook2')) return hookForm(null);
    };
    $('.js-body').onkeydown = e => { if (e.key === 'Enter' && e.target.matches('tr[data-key], tr[data-hook]')) e.target.click(); };
  }

  /* ---------- keys ---------- */
  function keysHtml() {
    if (!D.keys.length) return `<p class="empty"><b>No keys yet</b>A key lets one program read what you choose, and nothing else. Make one for each program, so you can switch one off without touching the others.<br><button class="btn btn--sm js-newkey2" type="button" style="margin-top:14px">Make the first key</button></p>`;
    return `<div class="scroll"><table class="tbl"><thead><tr><th>Key</th><th>It can read</th><th class="hide-s">Last used</th><th class="r hide-s">Requests</th><th>State</th></tr></thead><tbody>${D.keys.map(k =>
      `<tr class="go" data-key="${esc(k.id)}" tabindex="0"><td><b>${esc(k.name)}</b><small class="num">${esc(k.hint)}</small></td><td>${k.scopes.map(s => `<span class="pill pill--plain">${esc(scopeName(s))}</span>`).join(' ')}</td>
        <td class="hide-s">${k.lastUsedAt ? esc(cairoStamp(k.lastUsedAt)) : '<span class="hint">Never</span>'}</td><td class="r num hide-s">${k.uses}</td><td>${k.off ? '<span class="pill pill--mute">Off</span>' : '<span class="pill pill--good">On</span>'}</td></tr>`).join('')}</tbody></table></div>
      <p class="hint ap-foot">Each key may make ${D.rate} requests a minute. Only a fingerprint of each key is kept here: a lost key cannot be shown again, so make a new one and delete the old.</p>`;
  }
  const scopeChecks = on => D.scopes.map(s => `<label class="ap-check${s.can ? '' : ' is-off'}"><input type="checkbox" value="${esc(s.id)}"${on.includes(s.id) ? ' checked' : ''}${s.can ? '' : ' disabled'}><span><b>${esc(s.name)}</b><small>${esc(s.text)}${s.can ? '' : ' Your account cannot open this, so it cannot hand it out.'}</small></span></label>`).join('');
  function keyForm(k) {
    const b = modal(`<h2>${k ? esc(k.name) : 'New key'}</h2><p>${k ? `Made ${esc(cairoStamp(k.createdAt))}${k.by ? ' by ' + esc(k.by) : ''} · ${esc(k.hint)} · ${plural(k.uses, 'request')}` : 'Name it after the program or person that will use it. It only reads: nothing can be changed or ordered with a key.'}</p>
      <div class="modal__body"><label class="field"><span>Name</span><input class="input js-k-name" maxlength="40" placeholder="Accountant’s sheet" value="${k ? esc(k.name) : ''}"></label>
        <div class="field"><span>It can read</span><div class="ap-checks js-k-scopes">${scopeChecks(k ? k.scopes : [])}</div></div>
        ${k ? `<label class="sw"><input type="checkbox" class="js-k-on"${k.off ? '' : ' checked'}><i></i>The key works</label>` : ''}</div>
      <div class="modal__f">${k ? '<button class="btn btn--ghost ap-del js-k-del" type="button">Delete</button>' : ''}<button class="btn btn--ghost js-k-x" type="button">Cancel</button><button class="btn js-k-go" type="button">${k ? 'Save' : 'Make the key'}</button></div>`);
    b.onclick = async e => {
      if (e.target.closest('.js-k-x')) return closeModal();
      if (e.target.closest('.js-k-del')) {
        closeModal();
        if (!(await ask('Delete this key?', `Whatever uses “${esc(k.name)}” stops working at once. This cannot be undone.`, 'Delete the key', true))) return;
        try { D = await api('api', { key: { id: k.id, action: 'delete' } }); paint(); toast('Key deleted'); } catch (x) { oops(x); }
        return;
      }
      if (!e.target.closest('.js-k-go')) return;
      const name = $('.js-k-name', b).value, scopes = $$('.js-k-scopes input:checked', b).map(i => i.value);
      try {
        if (!k) { const r = await api('api', { key: { create: { name, scopes } } }); D = r; paint(); madeKey(r.secret, name); return; }
        D = await api('api', { key: { id: k.id, action: 'save', name, scopes } });
        const on = $('.js-k-on', b).checked; if (on === k.off) D = await api('api', { key: { id: k.id, action: on ? 'on' : 'off' } });
        closeModal(); paint(); toast('Saved');
      } catch (x) { oops(x); }
    };
  }
  function madeKey(secret, name) {
    const b = modal(`<h2>Copy the key now</h2><p>This is the only time it is shown. Paste it into “${esc(name)}”. If it is lost, make a new key.</p>
      <div class="ap-secret"><code class="js-s">${esc(secret)}</code><button class="btn btn--ghost btn--sm js-s-copy" type="button">Copy</button></div>
      <p class="hint" style="margin-top:12px">Send it as a header: <code>Authorization: Bearer ${esc(secret.slice(0, 12))}…</code> to <code>${esc(base())}</code>. Treat it like a password: anyone who has it can read what it opens.</p>
      <div class="modal__f"><button class="btn js-s-x" type="button">I have copied it</button></div>`);
    b.onclick = e => { if (e.target.closest('.js-s-copy')) copy(secret, 'Key'); else if (e.target.closest('.js-s-x')) closeModal(); };
  }

  /* ---------- webhooks ---------- */
  const hookState = h => h.off ? (h.offNote ? '<span class="pill pill--bad">Switched off</span>' : '<span class="pill pill--mute">Off</span>') : h.lastOk === false ? '<span class="pill pill--warn">Last try failed</span>' : '<span class="pill pill--good">On</span>';
  function hooksHtml() {
    if (!D.hooks.length) return `<p class="empty"><b>No webhooks yet</b>A webhook sends a message to another system the moment something happens here: an order is paid, a shift is closed, the milk runs low.<br><button class="btn btn--sm js-newhook2" type="button" style="margin-top:14px">Add the first webhook</button></p>`;
    return `<div class="scroll"><table class="tbl"><thead><tr><th>Webhook</th><th>Sends</th><th class="hide-s">Last delivery</th><th>State</th></tr></thead><tbody>${D.hooks.map(h =>
      `<tr class="go" data-hook="${esc(h.id)}" tabindex="0"><td><b>${esc(h.name)}</b><small>${esc(hostOf(h.url))}</small></td><td>${h.events.map(ev => `<span class="pill pill--plain">${esc(eventName(ev))}</span>`).join(' ')}</td>
        <td class="hide-s">${h.lastAt ? esc(cairoStamp(h.lastAt)) + (h.lastOk ? '' : ' · <span class="ap-bad">failed</span>') : '<span class="hint">Nothing sent yet</span>'}</td><td>${hookState(h)}</td></tr>`).join('')}</tbody></table></div>
      <p class="hint ap-foot">A failed delivery is tried ${D.tries} times in all (at once, then after ${D.backoff.map(s => s < 60 ? s + ' seconds' : Math.round(s / 60) + ' minutes').join(', ')}). After ${D.maxFails} failed deliveries in a row a webhook switches itself off.${D.waiting ? ` ${plural(D.waiting, 'delivery is', 'deliveries are')} waiting to be tried again.` : ''}</p>`;
  }
  const eventChecks = on => D.events.map(ev => `<label class="ap-check${ev.can ? '' : ' is-off'}"><input type="checkbox" value="${esc(ev.id)}"${on.includes(ev.id) ? ' checked' : ''}${ev.can ? '' : ' disabled'}><span><b>${esc(ev.name)}</b> <code>${esc(ev.id)}</code><small>${esc(ev.text)}</small></span></label>`).join('');
  function hookForm(h) {
    const b = modal(`<h2>${h ? 'Change ' + esc(h.name) : 'New webhook'}</h2><p>${h ? 'The signing secret stays the same.' : 'Paste the address the other system gave you. It must be a public https address.'}</p>
      <div class="modal__body"><label class="field"><span>Name</span><input class="input js-h-name" maxlength="40" placeholder="Kitchen printer, Accounting, Slack…" value="${h ? esc(h.name) : ''}"></label>
        <label class="field"><span>Address</span><input class="input js-h-url" type="url" inputmode="url" maxlength="300" placeholder="https://hooks.example.com/refill" value="${h ? esc(h.url) : ''}"></label>
        <div class="field"><span>Send a message when</span><div class="ap-checks js-h-events">${eventChecks(h ? h.events : ['order.paid'])}</div></div></div>
      <div class="modal__f"><button class="btn btn--ghost js-h-x" type="button">Cancel</button><button class="btn js-h-go" type="button">${h ? 'Save' : 'Add the webhook'}</button></div>`);
    b.onclick = async e => {
      if (e.target.closest('.js-h-x')) return closeModal();
      if (!e.target.closest('.js-h-go')) return;
      const name = $('.js-h-name', b).value, url = $('.js-h-url', b).value, events = $$('.js-h-events input:checked', b).map(i => i.value);
      try {
        if (!h) { const r = await api('api', { hook: { create: { name, url, events } } }); D = r; paint(); madeSecret(r.signing, name, true); return; }
        D = await api('api', { hook: { id: h.id, action: 'save', name, url, events } }); closeModal(); paint(); toast('Saved');
        hookDrawer(D.hooks.find(x => x.id === h.id));
      } catch (x) { oops(x); }
    };
  }
  function madeSecret(secret, name, fresh) {
    const b = modal(`<h2>${fresh ? 'The webhook is added' : 'A new signing secret'}</h2><p>Give this signing secret to the system behind “${esc(name)}”, so it can check that each message really comes from REFILL. It is shown only now.${fresh ? '' : ' The old secret stopped working.'}</p>
      <div class="ap-secret"><code>${esc(secret)}</code><button class="btn btn--ghost btn--sm js-s-copy" type="button">Copy</button></div>
      <p class="hint" style="margin-top:12px">Send a test from the webhook to check it works.</p>
      <div class="modal__f"><button class="btn js-s-x" type="button">I have copied it</button></div>`);
    b.onclick = e => { if (e.target.closest('.js-s-copy')) copy(secret, 'Secret'); else if (e.target.closest('.js-s-x')) closeModal(); };
  }
  function hookDrawer(h) {
    if (!h) return;
    const mine = D.log.filter(l => l.hook === h.id).slice(0, 8);
    const p = drawer(`<div class="drawer__h"><div><h2>${esc(h.name)}</h2><p>Added ${esc(cairoStamp(h.createdAt))}${h.by ? ' by ' + esc(h.by) : ''}</p></div><button class="icon js-x" type="button" aria-label="Close"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg></button></div>
      <div class="drawer__b"><div>${hookState(h)}</div>
        ${h.offNote ? `<div class="note note--bad">${esc(h.offNote)}</div>` : ''}
        <dl class="dl"><dt>Address</dt><dd class="num">${esc(h.url)}</dd><dt>Sends</dt><dd>${h.events.map(ev => esc(eventName(ev))).join(', ')}</dd>
          <dt>Phone numbers</dt><dd>${h.pii ? 'Included in orders' : 'Left out (its maker cannot see customers)'}</dd></dl>
        <label class="sw"><input type="checkbox" class="js-on"${h.off ? '' : ' checked'}><i></i>Send messages</label>
        <div class="ap-acts"><button class="btn btn--ghost btn--sm js-test" type="button">Send a test</button><button class="btn btn--ghost btn--sm js-edit" type="button">Change</button><button class="btn btn--ghost btn--sm js-roll" type="button">New signing secret</button></div>
        <p class="ap-test js-testres" role="status" hidden></p>
        <div><p class="lbl" style="margin-bottom:8px">Last deliveries</p>${mine.length ? `<ul class="ap-log">${mine.map(logLine).join('')}</ul>` : '<p class="hint">Nothing sent yet.</p>'}</div>
        <hr><button class="btn btn--bad btn--sm js-del" type="button" style="justify-self:start">Delete this webhook</button></div>`);
    p.onclick = async e => {
      if (e.target.closest('.js-x')) return closeDrawer();
      if (e.target.closest('.js-edit')) { closeDrawer(); return hookForm(h); }
      if (e.target.closest('.js-test')) {
        const t = e.target.closest('.js-test'), out = $('.js-testres', p); t.disabled = true; t.textContent = 'Sending…'; out.hidden = true;
        try {
          const r = await api('api', { hook: { id: h.id, action: 'test' } }); D = r; paint();
          if ($('.js-drawer').hidden) return;
          hookDrawer(D.hooks.find(x => x.id === h.id)); const res = $('.js-testres');
          if (res) { res.hidden = false; res.className = 'ap-test js-testres ' + (r.test.ok ? 'is-ok' : 'is-bad'); res.textContent = r.test.ok ? `It worked: answered ${r.test.status} in ${r.test.ms} ms.` : `It did not work: ${r.test.error || 'no answer'}.`; }
        } catch (x) { oops(x); t.disabled = false; t.textContent = 'Send a test'; }
        return;
      }
      if (e.target.closest('.js-roll')) {
        if (!(await ask('Make a new signing secret?', `The old one stops working at once, so “${esc(h.name)}” must be given the new one.`, 'Make a new one'))) return;
        try { const r = await api('api', { hook: { id: h.id, action: 'roll' } }); D = r; closeDrawer(); paint(); madeSecret(r.signing, h.name, false); } catch (x) { oops(x); }
        return;
      }
      if (e.target.closest('.js-del')) {
        if (!(await ask('Delete this webhook?', `Nothing more is sent to ${esc(hostOf(h.url))}. This cannot be undone.`, 'Delete it', true))) return;
        try { D = await api('api', { hook: { id: h.id, action: 'delete' } }); closeDrawer(); paint(); toast('Webhook deleted'); } catch (x) { oops(x); }
      }
    };
    p.onchange = async e => {
      if (!e.target.matches('.js-on')) return;
      try { D = await api('api', { hook: { id: h.id, action: e.target.checked ? 'on' : 'off' } }); paint(); hookDrawer(D.hooks.find(x => x.id === h.id)); toast(e.target.checked ? 'Sending again' : 'Switched off'); } catch (x) { oops(x); e.target.checked = !e.target.checked; }
    };
  }

  /* ---------- deliveries ---------- */
  const logLine = l => `<li class="${l.ok ? 'is-ok' : l.done ? 'is-bad' : 'is-wait'}"><span><b>${esc(l.test ? 'Test' : eventName(l.event))}</b><small>${esc(cairoStamp(l.at))} · ${esc(l.name)}</small></span>
    <span>${l.ok ? `${l.status} · ${l.ms} ms` : esc(l.error || 'Failed')}${l.tries > 1 ? ` <small>${plural(l.tries, 'try', 'tries')}</small>` : ''}${!l.ok && !l.done ? ' <small>tries again soon</small>' : ''}</span></li>`;
  function logHtml() {
    if (!D.log.length) return '<p class="empty"><b>Nothing sent yet</b>The last 100 deliveries to your webhooks show here, with what each system answered.</p>';
    return `<ul class="ap-log ap-log--page">${D.log.map(logLine).join('')}</ul>`;
  }

  /* ---------- how to use it ---------- */
  function docsHtml() {
    const B = esc(base()), code = (t, what) => `<div class="ap-code"><pre>${t}</pre><button class="btn btn--ghost btn--sm" type="button" data-copy="${esc(t.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&').replace(/&quot;/g, '"'))}" data-what="${what || 'It'}">Copy</button></div>`;
    const ep = [
      ['/ping', '', 'Checks the key: its name and what it may read.'],
      ['/orders', 'orders', 'Paid, ready, collected and refunded orders, newest first. <code>from</code> and <code>to</code> (days like 2026-01-31), <code>status</code> (paid, ready, collected, refunded, pending, failed, or several with commas, or all), <code>channel</code> (online or till), <code>updated_since</code> (a time: reads forward from it, oldest first, to catch up on changes), <code>limit</code> (1 to 200) and <code>cursor</code>.'],
      ['/orders/{id}', 'orders', 'One order.'],
      ['/menu', 'menu', 'The published menu: sections, items, prices with and without VAT, sold out, extras.'],
      ['/customers', 'customers', 'Every customer by mobile number: orders, spending, tags, Refill Card. <code>segment</code> (new, regular, lapsed, top, card, birthday, blocked), <code>limit</code>, <code>cursor</code>.'],
      ['/stock', 'stock', 'Stock items with quantity, cost, value and low level. <code>low=1</code> for only what is running low.'],
      ['/shifts', 'sales', 'Till shifts with their Z summary and cash count. <code>from</code>, <code>to</code>, <code>open</code> (1 or 0), <code>limit</code> (up to 100).'],
      ['/summary', 'sales', 'Sales for any days: totals, by channel, kind, way of paying and day. <code>from</code> and <code>to</code>, up to 366 days.'],
    ];
    return `<div class="ap-docs">
      <section><h3>Reading with a key</h3><p>Every address starts with <code>${B}</code> and answers JSON. Send the key in the <code>Authorization</code> header. Nothing can be changed with a key: it only reads.</p>
        ${code(`curl ${B}/orders?from=${RA.today || '2026-01-01'} \\\n  -H "Authorization: Bearer rk_live_…"`, 'Example')}
        <table class="tbl ap-ep ap-ep--get"><thead><tr><th>GET</th><th>Needs</th><th>What it gives</th></tr></thead><tbody>${ep.map(e => `<tr><td><code>${esc(e[0])}</code></td><td>${e[1] ? esc(scopeName(e[1])) : '—'}</td><td>${e[2]}</td></tr>`).join('')}</tbody></table>
        <p class="hint">Lists come in pages: when <code>has_more</code> is true, ask again with <code>cursor</code> set to <code>next_cursor</code>. Money is in EGP. Phone numbers and addresses on orders are only there when the key may also read Customers. Errors look like <code>{"error":{"code":"…","message":"…"}}</code>; <code>429</code> means too many requests, and <code>Retry-After</code> says how many seconds to wait.</p></section>
      <section><h3>Webhooks</h3><p>Each message is a <code>POST</code> with a JSON body <code>{ id, event, created, data }</code>. Answer with any 2xx within ${D.timeout} seconds; anything else is tried again. The same message can arrive twice: use <code>id</code> to skip one you already have.</p>
        <p>The <code>X-Refill-Signature</code> header is <code>t=&lt;unix time&gt;,v1=&lt;signature&gt;</code>. The signature is the HMAC-SHA256, in hex, of the time, a dot and the raw body, made with the webhook's signing secret. Check it, and refuse a time more than five minutes old:</p>
        ${code(`const crypto = require('crypto');
function fromRefill(rawBody, header, secret) {
  const p = Object.fromEntries(String(header).split(',').map(x => x.split('=')));
  if (Math.abs(Date.now() / 1000 - Number(p.t)) > 300) return false;
  const want = crypto.createHmac('sha256', secret).update(p.t + '.' + rawBody).digest('hex');
  return p.v1 && want.length === p.v1.length &&
    crypto.timingSafeEqual(Buffer.from(want), Buffer.from(p.v1));
}`, 'Code')}
        <table class="tbl ap-ep"><thead><tr><th>Event</th><th>When</th></tr></thead><tbody>${D.events.map(ev => `<tr><td><code>${esc(ev.id)}</code></td><td>${esc(ev.text)}</td></tr>`).join('')}</tbody></table>
        <p class="hint">Order events carry <code>data.order</code>, shaped like an order from <code>/orders</code>. Gift card codes, card tokens and passwords are never sent.</p></section></div>`;
  }
})();
