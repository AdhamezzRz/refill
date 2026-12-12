/* REFILL · /admin → Cameras: the café's Hikvision cameras, live, with their events, recordings and the recorder's health.
   The server side is cameras.js: every picture comes through /api/admin/cameras, never straight from the recorder. */
(function () {
  'use strict';
  const RA = window.RA, { $, $$, esc, api, toast, oops, ask, cairoStamp, plural, drawer, closeDrawer, modal, closeModal } = RA;
  const view = $('.js-view');
  const keep = (k, v) => { try { if (v === undefined) return localStorage.getItem('refill-cam-' + k); localStorage.setItem('refill-cam-' + k, v); } catch (e) { return null; } return v; };
  let D = null, tab = 'live', layout = Number(keep('layout')) || 4, page = 0, gen = 0, shown = 60;
  const filt = { cam: '', kind: '', closed: false };
  const LAYOUTS = [1, 4, 9, 16];
  const PACE = { 1: 300, 4: 1500, 9: 3000, 16: 5000 };   // ms between pictures for each tile
  const STATE = { ok: ['Online', 'good'], down: ['Cannot be reached', 'bad'], auth: ['Wrong password', 'bad'], cert: ['Certificate changed', 'bad'], new: ['Checking', 'warn'], '': ['Checking', 'warn'] };
  const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo' }).format(new Date());
  const ago = iso => { if (!iso) return 'never'; const s = Math.max(0, (Date.now() - new Date(iso)) / 1000); return s < 90 ? 'just now' : s < 5400 ? Math.round(s / 60) + ' min ago' : cairoStamp(iso); };
  const gb = mb => mb >= 1048576 ? (mb / 1048576).toFixed(1) + ' TB' : Math.round(mb / 1024) + ' GB';
  const hm = m => String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(Math.floor(m % 60)).padStart(2, '0');

  const cams = () => D.devices.flatMap(d => d.channels.map(c => ({ ...c, dev: d.id, key: d.id + '.' + c.no, recorder: d.name, devState: d.state })));
  const visible = () => cams().filter(c => !c.hidden);

  RA.views.cameras = async function () {
    gen++;
    if (!view.querySelector('.js-campage')) view.innerHTML = '<div class="skel"></div><div class="skel" style="margin-top:16px;height:360px"></div>';
    try { D = await api('cameras'); if (RA.is('cameras')) paint(); } catch (e) { oops(e); }
  };
  async function act(body, done) {
    try { D = await api('cameras', body); if (RA.is('cameras')) paint(); if (done) toast(done); return D; } catch (e) { oops(e); return null; }
  }

  /* ---------- the page ---------- */
  function paint() {
    gen++;
    const down = D.devices.filter(d => d.state !== 'ok').length, off = cams().filter(c => !c.online && !c.hidden).length;
    const bad = D.devices.some(d => d.disks.some(x => x.status && !/^(ok|normal|idle|sleeping)$/.test(x.status)));
    const tabs = [['live', 'Live', ''], ['events', 'Events', D.events.length || ''], ['recorders', 'Recorders', down || bad ? '!' : '']].concat(D.owner ? [['setup', 'Set-up', '']] : []);
    if (!tabs.some(t => t[0] === tab)) tab = 'live';
    view.innerHTML = `<div class="js-campage cm">
      <header class="head"><div><h1>Cameras</h1><p>${D.devices.length ? `Cameras: ${visible().length} · Recorders: ${D.devices.length}` : 'See the café’s Hikvision cameras here, live, from anywhere.'}</p></div>
        <div class="head__r">${D.devices.map(d => `<span class="pill pill--${(STATE[d.state] || STATE[''])[1]}"><span translate="no">${esc(d.name)}</span> · <span>${(STATE[d.state] || STATE[''])[0]}</span></span>`).join('')}</div></header>
      ${down ? `<div class="note note--bad"><b>${down === 1 ? 'A recorder needs a look.' : `Recorders that need a look: ${down}`}</b> <span>${esc(D.devices.find(d => d.state !== 'ok').error || '')}</span> <span>Open Recorders.</span></div>` : ''}
      ${!down && off ? `<div class="note note--warn"><b>${off === 1 ? 'A camera is offline.' : `Cameras offline: ${off}`}</b> ${off === 1 ? 'The recorder cannot see it: check its cable and power.' : 'The recorder cannot see them: check their cables and power.'}</div>` : ''}
      ${bad ? '<div class="note note--bad"><b>A recorder disk has a problem.</b> Recording may have stopped. Open Recorders.</div>' : ''}
      <section class="card"><div class="card__h"><div class="seg js-tabs">${tabs.map(t => `<button type="button" data-tab="${t[0]}" class="${tab === t[0] ? 'is-on' : ''}">${t[1]}${t[2] !== '' ? `<b>${t[2]}</b>` : ''}</button>`).join('')}</div></div>
        <div class="card__b js-body"></div></section></div>`;
    $('.js-tabs').onclick = e => { const b = e.target.closest('[data-tab]'); if (b) { tab = b.dataset.tab; paint(); } };
    const body = $('.js-body');
    if (tab === 'events') events(body); else if (tab === 'recorders') recorders(body); else if (tab === 'setup') setup(body); else live(body);
  }

  /* ---------- live ---------- */
  function live(body) {
    const list = visible();
    if (!D.devices.length) {
      body.innerHTML = `<div class="empty"><b>No cameras yet</b>${D.owner ? 'Add the café’s Hikvision recorder (NVR) and every camera shows here.' : 'The owner adds the café’s recorder under Cameras → Set-up.'}${D.owner ? '<p style="margin-top:14px"><button class="btn js-go-setup" type="button">Set up the cameras</button></p>' : ''}</div>`;
      const g = $('.js-go-setup', body); if (g) g.onclick = () => { tab = 'setup'; paint(); };
      return;
    }
    if (!list.length) { body.innerHTML = '<div class="empty"><b>Every camera is hidden</b>Show them again under Recorders.</div>'; return; }
    const pages = Math.max(1, Math.ceil(list.length / layout)); page = Math.min(page, pages - 1);
    const on = list.slice(page * layout, page * layout + layout);
    body.innerHTML = `<div class="cm-bar">
        <div class="seg js-layout" aria-label="Cameras at once">${LAYOUTS.map(n => `<button type="button" data-n="${n}" class="${layout === n ? 'is-on' : ''}">${n === 1 ? '1' : n === 4 ? '2×2' : n === 9 ? '3×3' : '4×4'}</button>`).join('')}</div>
        ${pages > 1 ? `<div class="cm-pages"><button class="btn btn--ghost btn--sm js-prev" type="button" aria-label="Previous cameras">‹</button><span class="num">${page + 1} / ${pages}</span><button class="btn btn--ghost btn--sm js-next" type="button" aria-label="Next cameras">›</button></div>` : ''}
        <button class="btn btn--ghost btn--sm js-full" type="button">Full screen</button></div>
      <div class="cm-wall js-wall" style="--n:${Math.sqrt(layout)}">${on.map(tile).join('')}</div>
      <p class="hint cm-foot"><span>${layout === 1 ? 'Live: a new picture as fast as the recorder sends it.' : `A new picture every ${PACE[layout] / 1000} seconds. Open a camera for live.`}</span> <span>Video with sound and playback: the Hik-Connect app.</span></p>`;
    $('.js-layout', body).onclick = e => { const b = e.target.closest('[data-n]'); if (b) { layout = Number(b.dataset.n); keep('layout', layout); page = 0; paint(); } };
    const pv = $('.js-prev', body), nx = $('.js-next', body);
    if (pv) pv.onclick = () => { page = (page - 1 + pages) % pages; paint(); };
    if (nx) nx.onclick = () => { page = (page + 1) % pages; paint(); };
    const wall = $('.js-wall', body);
    $('.js-full', body).onclick = () => full(wall);
    wall.onclick = e => { const t = e.target.closest('[data-cam]'); if (t) solo(t.dataset.cam); };
    const g = gen;
    $$('[data-cam]', wall).forEach((t, i) => setTimeout(() => run(t, g, () => PACE[layout], () => false), i * 120));
  }
  const tile = c => `<button class="cm-tile" type="button" data-cam="${esc(c.key)}" aria-label="Open ${esc(c.name)}">
      <img alt="" class="js-img"><span class="cm-msg js-msg">${c.devState === 'ok' || c.devState === 'new' ? 'Loading…' : 'Recorder not reachable'}</span>
      <span class="cm-cap"><i class="cm-dot ${c.online ? 'is-on' : ''}"></i><b translate="no">${esc(c.name)}</b><time class="js-time num"></time></span></button>`;

  /* one picture after another, for one tile, while it is on screen */
  function run(el, g, pace, hd) {
    const img = $('.js-img', el), msg = $('.js-msg', el), time = $('.js-time', el);
    let url = '', fails = 0;
    const alive = () => g === gen && document.body.contains(el) && !el.closest('[hidden]');
    async function next() {
      if (!alive()) { if (url) URL.revokeObjectURL(url); return; }
      if (document.hidden) return setTimeout(next, 1000);
      try {
        const r = await fetch('/api/admin/cameras?snap=' + encodeURIComponent(el.dataset.cam) + (hd() ? '&hd=1' : ''), { cache: 'no-store', credentials: 'same-origin' });
        if (r.status === 401) { RA.gate('login', 'Please sign in again.'); return; }
        if (!r.ok) { let j = null; try { j = await r.json(); } catch (e) { /* not JSON */ } throw new Error((j && j.error) || 'No picture'); }
        const blob = await r.blob(); if (!alive()) return;
        const u = URL.createObjectURL(blob); img.src = u; if (url) URL.revokeObjectURL(url); url = u;
        img.classList.add('is-on'); msg.hidden = true; fails = 0; el.classList.remove('is-bad');
        time.textContent = new Intl.DateTimeFormat(window.RL || 'en-GB', { timeZone: 'Africa/Cairo', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false }).format(new Date());
        setTimeout(next, pace());
      } catch (e) {
        if (!alive()) return;
        fails++; msg.hidden = false; msg.textContent = e.message; el.classList.add('is-bad');
        setTimeout(next, Math.min(30000, 3000 * fails));
      }
    }
    el._hd = hd; next();
  }

  function full(wall) {
    const box = wall.closest('.js-body');
    if (box.requestFullscreen && !document.fullscreenElement) { box.classList.add('cm-max'); box.requestFullscreen().catch(() => box.classList.add('cm-max--css')); }
    else if (document.fullscreenElement) document.exitFullscreen();
    else box.classList.toggle('cm-max--css');
  }
  document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement) $$('.cm-max').forEach(b => b.classList.remove('cm-max')); });

  /* ---------- one camera, big ---------- */
  function solo(key) {
    const list = visible(), i = Math.max(0, list.findIndex(c => c.key === key)), c = list[i] || cams().find(x => x.key === key);
    if (!c) return;
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    $$('.cm-max--css').forEach(b => b.classList.toggle('cm-max--css', false));
    let hd = keep('hd') === '1', day = today();
    const box = modal(`<div class="cm-solo">
      <div class="cm-solo__h"><div><b translate="no">${esc(c.name)}</b><small><span translate="no">${esc(c.recorder)}</span> · <span>Channel ${c.no}</span>${c.w ? ` · <span class="num">${c.w}×${c.h}</span>` : ''}</small></div>
        <div class="cm-solo__r"><label class="sw"><input type="checkbox" class="js-hd"${hd ? ' checked' : ''}><i></i><span>HD</span></label>
          <a class="btn btn--ghost btn--sm" href="/api/admin/cameras?snap=${esc(c.key)}&hd=1&dl=1" download>Save photo</a>
          <button class="btn btn--ghost btn--sm js-x" type="button" aria-label="Close">✕</button></div></div>
      <div class="cm-tile cm-tile--solo" data-cam="${esc(c.key)}"><img alt="" class="js-img"><span class="cm-msg js-msg">Loading…</span>
        <span class="cm-cap"><i class="cm-dot ${c.online ? 'is-on' : ''}"></i><b>Live</b><time class="js-time num"></time></span>
        ${list.length > 1 ? '<button class="cm-nav cm-nav--p js-p" type="button" aria-label="Previous camera">‹</button><button class="cm-nav cm-nav--n js-n" type="button" aria-label="Next camera">›</button>' : ''}</div>
      <div class="cm-rec"><div class="cm-rec__h"><b>Recorded</b><input class="input js-day" type="date" value="${day}" max="${today()}" aria-label="Day"><span class="hint js-rec-sum"></span></div>
        <div class="cm-rec__bar js-rec"><i class="cm-rec__now"></i></div><div class="cm-rec__ticks"><span>00</span><span>06</span><span>12</span><span>18</span><span>24</span></div>
        <p class="hint">To watch a recording, open the Hik-Connect app (or iVMS-4200 on a computer) at that time.</p></div></div>`);
    box.closest('.modal').classList.add('modal--cam');
    const g = ++gen, el = $('[data-cam]', box);
    run(el, g, () => hd ? 600 : 250, () => hd);
    const mo = new MutationObserver(() => { if (!$('.js-modal').hidden) return; mo.disconnect(); if (g === gen) { gen++; if (RA.is('cameras')) paint(); } });
    mo.observe($('.js-modal'), { attributes: true, attributeFilter: ['hidden'] });
    $('.js-hd', box).onchange = e => { hd = e.target.checked; keep('hd', hd ? '1' : '0'); };
    $('.js-x', box).onclick = closeModal;
    const go = d => { closeModal(); solo(list[(i + d + list.length) % list.length].key); };
    const p = $('.js-p', box), n = $('.js-n', box); if (p) p.onclick = () => go(-1); if (n) n.onclick = () => go(1);
    const keys = e => { if (!document.body.contains(el)) return document.removeEventListener('keydown', keys); if (e.key === 'ArrowLeft') go(document.documentElement.dir === 'rtl' ? 1 : -1); if (e.key === 'ArrowRight') go(document.documentElement.dir === 'rtl' ? -1 : 1); };
    document.addEventListener('keydown', keys);
    const rec = async () => {
      const bar = $('.js-rec', box), sum = $('.js-rec-sum', box);
      bar.querySelectorAll('.cm-rec__s').forEach(x => x.remove()); sum.textContent = 'Looking…';
      try {
        const r = await api('cameras?rec=' + encodeURIComponent(c.key) + '&day=' + day);
        if (!document.body.contains(bar)) return;
        bar.insertAdjacentHTML('beforeend', r.spans.map(s => `<i class="cm-rec__s" style="inset-inline-start:${s[0] / 14.4}%;width:${Math.max(0.3, (s[1] - s[0]) / 14.4)}%" data-tip="${hm(s[0])}–${hm(s[1])}|"></i>`).join(''));
        sum.textContent = r.spans.length ? `${Math.floor(r.minutes / 60)} h ${r.minutes % 60} min` : 'Nothing recorded that day';
      } catch (e) { sum.textContent = e.message; }
      const now = $('.cm-rec__now', box); const t = new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Cairo', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date()).split(':');
      now.hidden = day !== today(); now.style.insetInlineStart = ((Number(t[0]) % 24) * 60 + Number(t[1])) / 14.4 + '%';
    };
    $('.js-day', box).onchange = e => { if (/^\d{4}-\d\d-\d\d$/.test(e.target.value)) { day = e.target.value; rec(); } };
    rec();
  }

  /* ---------- events ---------- */
  function events(body) {
    const all = D.events.filter(e => (!filt.cam || e.dev + '.' + e.no === filt.cam) && (!filt.kind || e.type === filt.kind) && (!filt.closed || e.closed));
    const kinds = [...new Map(D.events.map(e => [e.type, e.kind])).entries()];
    const camOpts = cams().map(c => `<option translate="no" value="${esc(c.key)}"${filt.cam === c.key ? ' selected' : ''}>${esc(c.name)}</option>`).join('');
    const list = all.slice(0, shown);
    body.innerHTML = `<div class="cm-bar">
        <select class="input cm-sel js-fcam" aria-label="Camera"><option value="">Every camera</option>${camOpts}</select>
        <select class="input cm-sel js-fkind" aria-label="What happened"><option value="">Everything</option>${kinds.map(([k, v]) => `<option value="${esc(k)}"${filt.kind === k ? ' selected' : ''}>${esc(v)}</option>`).join('')}</select>
        <label class="sw"><input type="checkbox" class="js-fclosed"${filt.closed ? ' checked' : ''}><i></i><span>Only when closed</span></label>
        ${D.owner && D.events.length ? '<button class="btn btn--ghost btn--sm js-clear" type="button">Clear all</button>' : ''}</div>
      ${!D.set.events ? '<div class="note note--warn"><b>Events are off.</b> Switch them on below to keep what the cameras catch.</div>' : ''}
      ${list.length ? `<ul class="cm-evs">${list.map(e => `<li class="cm-ev${e.closed ? ' is-closed' : ''}">
          <button class="cm-ev__img" type="button" data-ev="${esc(e.id)}"${e.img ? '' : ' disabled'}>${e.img ? `<img loading="lazy" alt="" src="/api/admin/cameras?ev=${esc(e.id)}">` : '<span>No still</span>'}</button>
          <div><b>${esc(e.kind)}</b>${e.target ? ` <small>(${esc(e.target)})</small>` : ''}<p translate="no">${esc(e.cam || e.recorder)}</p><time class="num">${esc(cairoStamp(e.at))}</time>${e.closed ? ' <span class="pill pill--warn">After hours</span>' : ''}</div></li>`).join('')}</ul>
        ${all.length > shown ? `<p style="margin-top:14px;text-align:center"><button class="btn btn--ghost btn--sm js-more" type="button">Show more (${all.length - shown})</button></p>` : ''}`
      : `<div class="empty"><b>${D.events.length ? 'Nothing matches' : 'No events yet'}</b>${D.events.length ? 'Try another camera or kind.' : D.devices.length ? 'When a camera sees motion, someone crossing a line, or is covered, it shows here with a picture. Set what counts as an event on the recorder (Configuration → Event).' : 'Add a recorder first.'}</div>`}
      ${D.owner ? `<details class="cm-opts"><summary>What is kept</summary>
        <div class="set set--one"><div><b>Keep camera events</b><p>One open connection to each recorder. Each event is kept with a still from that moment: the last 500 events, the last 200 stills.</p></div><div><label class="sw"><input type="checkbox" class="js-evon"${D.set.events ? ' checked' : ''}><i></i><span>${D.set.events ? 'On' : 'Off'}</span></label></div></div>
        <p class="lbl" style="margin:14px 0 8px">Keep these</p><div class="chk cm-kinds">${D.kinds.map(([k, v]) => `<label><input type="checkbox" data-kind="${esc(k)}"${D.set.skip.includes(k) ? '' : ' checked'}> ${esc(v)}</label>`).join('')}</div>
        <p class="hint" style="margin-top:10px"><span>“After hours” means outside the opening hours in Settings.</span>${D.hours ? ` <span class="num">${hm(D.hours.open)}–${hm(D.hours.close)}</span>` : ''}</p></details>` : ''}`;
    $('.js-fcam', body).onchange = e => { filt.cam = e.target.value; shown = 60; paint(); };
    $('.js-fkind', body).onchange = e => { filt.kind = e.target.value; shown = 60; paint(); };
    $('.js-fclosed', body).onchange = e => { filt.closed = e.target.checked; shown = 60; paint(); };
    const more = $('.js-more', body); if (more) more.onclick = () => { shown += 60; paint(); };
    const clr = $('.js-clear', body); if (clr) clr.onclick = async () => { if (await ask('Clear every event?', 'All events and their stills are deleted. The recordings on the recorder are not touched.', 'Clear all', true)) act({ clearEvents: 1 }, 'Cleared'); };
    const on = $('.js-evon', body); if (on) on.onchange = e => act({ set: { events: e.target.checked } });
    $$('[data-kind]', body).forEach(x => { x.onchange = () => act({ set: { skip: $$('[data-kind]', body).filter(y => !y.checked).map(y => y.dataset.kind) } }); });
    $('.cm-evs', body) && ($('.cm-evs', body).onclick = e => {
      const b = e.target.closest('[data-ev]'); if (!b || b.disabled) return;
      const ev = D.events.find(x => x.id === b.dataset.ev);
      const m = modal(`<div class="cm-shot"><img alt="" src="/api/admin/cameras?ev=${esc(ev.id)}"><div class="cm-shot__f"><div><b>${esc(ev.kind)}</b><p><span translate="no">${esc(ev.cam)}</span> · ${esc(cairoStamp(ev.at))}</p></div>
        <div><a class="btn btn--ghost btn--sm" href="/api/admin/cameras?ev=${esc(ev.id)}" download="refill-event-${esc(ev.id)}.jpg">Save</a>${ev.no ? '<button class="btn btn--sm js-live" type="button">Watch live</button>' : ''}<button class="btn btn--ghost btn--sm js-x" type="button">Close</button></div></div></div>`);
      m.closest('.modal').classList.add('modal--cam');
      $('.js-x', m).onclick = closeModal;
      const l = $('.js-live', m); if (l) l.onclick = () => { closeModal(); solo(ev.dev + '.' + ev.no); };
    });
  }

  /* ---------- recorders ---------- */
  function recorders(body) {
    if (!D.devices.length) { body.innerHTML = `<div class="empty"><b>No recorder yet</b>${D.owner ? 'Add one under Set-up.' : 'The owner adds it.'}</div>`; return; }
    body.innerHTML = D.devices.map(d => {
      const st = STATE[d.state] || STATE[''], i = d.info || {};
      return `<article class="cm-dev" data-dev="${esc(d.id)}">
        <header class="cm-dev__h"><div><b translate="no">${esc(d.name)}</b><span class="pill pill--${st[1]}">${st[0]}</span></div>
          <div class="cm-dev__acts"><button class="btn btn--ghost btn--sm js-test" type="button">Test now</button>${D.owner ? '<button class="btn btn--ghost btn--sm js-edit" type="button">Change</button><button class="btn btn--bad btn--sm js-rm" type="button">Remove</button>' : ''}</div></header>
        ${d.state !== 'ok' && d.error ? `<div class="note note--bad">${esc(d.error)}${d.newFp && D.owner ? ` <button class="link js-trust" type="button">Trust the new certificate</button>` : ''}</div>` : ''}
        <dl class="cm-facts">
          <div><dt>Model</dt><dd translate="no">${esc(i.model || '—')}${i.type ? ` · ${esc(i.type)}` : ''}</dd></div>
          <div><dt>Serial</dt><dd class="mono">${esc(i.serial || '—')}</dd></div>
          <div><dt>Firmware</dt><dd translate="no">${esc(i.firmware || '—')}</dd></div>
          <div><dt>Last answered</dt><dd>${esc(ago(d.seenAt))}</dd></div>
          <div><dt>Events</dt><dd>${!D.set.events || !d.events ? 'Off' : d.alerts ? 'Listening' : esc(d.alertNote || 'Connecting')}${D.owner && D.set.events ? ` <button class="link js-evdev" type="button">${d.events ? 'Switch off' : 'Switch on'}</button>` : ''}</dd></div>
          ${D.owner ? `<div><dt>Address</dt><dd class="mono">${d.tls ? 'https' : 'http'}://${esc(d.host)}:${d.port}</dd></div>` : ''}
        </dl>
        ${d.disks.length ? `<p class="lbl" style="margin:16px 0 8px">Disks</p><div class="cm-disks">${d.disks.map(x => { const used = x.size ? (x.size - x.free) / x.size * 100 : 0, okd = !x.status || /^(ok|normal|idle|sleeping)$/.test(x.status);
          return `<div class="cm-disk"><div><b translate="no">${esc(x.name || 'Disk ' + x.id)}</b><span class="pill pill--${okd ? 'good' : 'bad'}">${esc(x.status || 'ok')}</span></div>
            <div class="meter"><i style="width:${Math.max(1.5, used)}%"></i></div><small class="hint num">${x.size ? `Used: ${gb(x.size - x.free)} of ${gb(x.size)}` : ''}</small></div>`; }).join('')}</div>
          <p class="hint" style="margin-top:6px">A full disk is normal: the recorder writes over the oldest days.</p>` : ''}
        <p class="lbl" style="margin:18px 0 8px">Cameras</p>
        <div class="scroll"><table class="tbl cm-chs"><thead><tr><th>#</th><th>Name in REFILL</th><th class="hide-s">On the recorder</th><th>State</th><th>In Live</th></tr></thead><tbody>
          ${d.channels.map(c => `<tr data-no="${c.no}"><td class="num">${c.no}</td>
            <td>${D.owner ? `<input class="input js-label" translate="no" value="${esc(c.label)}" placeholder="${esc(c.deviceName)}" maxlength="40" aria-label="Name for camera ${c.no}">` : `<b translate="no">${esc(c.name)}</b>`}</td>
            <td class="hide-s"><span translate="no">${esc(c.deviceName)}</span>${c.w ? `<small class="hint"> · ${c.w}×${c.h}</small>` : ''}</td>
            <td><span class="pill pill--${c.online ? 'good' : 'bad'}">${c.online ? 'Online' : 'Offline'}</span></td>
            <td>${D.owner ? `<label class="sw"><input type="checkbox" class="js-show"${c.hidden ? '' : ' checked'}><i></i></label>` : c.hidden ? 'Hidden' : 'Shown'}</td></tr>`).join('')}
        </tbody></table></div></article>`;
    }).join('');
    $$('.cm-dev', body).forEach(el => {
      const id = el.dataset.dev, d = D.devices.find(x => x.id === id);
      $('.js-test', el).onclick = async e => { e.target.disabled = true; e.target.textContent = 'Testing…'; await act({ test: id }, 'The recorder answered'); };
      const tr = $('.js-trust', el); if (tr) tr.onclick = async () => { if (await ask('Trust the new certificate?', 'Only if you changed the recorder’s HTTPS certificate yourself, or reset the recorder. Otherwise someone may be in the way: leave it and check the router.', 'Trust it')) act({ test: id, trust: 1 }, 'Trusted'); };
      const ed = $('.js-edit', el); if (ed) ed.onclick = () => form(d);
      const rm = $('.js-rm', el); if (rm) rm.onclick = async () => { if (await ask(`Remove “${d.name}”?`, 'Its cameras and events leave REFILL. Nothing changes on the recorder, which keeps recording.', 'Remove', true)) act({ remove: id }, 'Removed'); };
      const ev = $('.js-evdev', el); if (ev) ev.onclick = () => act({ set: { deviceEvents: { id, on: !d.events } } });
      $$('tr[data-no]', el).forEach(r => {
        const no = Number(r.dataset.no), lb = $('.js-label', r), sh = $('.js-show', r);
        if (lb) lb.onchange = () => act({ channel: { dev: id, no, label: lb.value } }, 'Saved');
        if (sh) sh.onchange = () => act({ channel: { dev: id, no, hidden: !sh.checked } });
      });
    });
  }

  /* ---------- set up (the owner) ---------- */
  function setup(body) {
    body.innerHTML = `<div class="cm-setup">
      <div class="cm-setup__go">${D.devices.length < 8 ? `<button class="btn js-add" type="button">Add a recorder</button>` : ''}<p class="hint">An NVR or DVR with all the cameras, or one Hikvision camera on its own.</p></div>
      <ol class="fd-steps">
        <li><b>Give REFILL its own user on the recorder.</b> On the recorder (or its web page): Configuration → User Management → Add. Name it <code>refill</code>, level Operator, with a strong password used nowhere else. Tick <i>Remote: Live View</i>, <i>Remote: Playback</i> and <i>Remote: Notify Surveillance Center</i> for the cameras the owner wants to see, and nothing else. Never use the <code>admin</code> user.</li>
        <li><b>Check the web API is on.</b> Configuration → Network → Advanced → Integration Protocol: <i>Enable Hikvision-CGI</i> on, authentication <i>digest</i>. Note the HTTP port (Configuration → Network → Port, usually 80) and HTTPS port (usually 443). HTTPS is better if the recorder has it.</li>
        <li><b>Open one port on the café router.</b> Forward an outside port (for example 8443, or 8081) to the recorder’s local IP (for example 192.168.1.64) and its HTTPS (or HTTP) port. Only that one port: not RTSP, not 8000.</li>
        <li><b>A fixed address.</b> Ask the internet provider (WE, Vodafone, Orange, Etisalat) for a static IP, or set up DDNS on the router (for example No-IP) so the café has a name like <code>refill-cafe.ddns.net</code>.</li>
        <li><b>Add it here.</b> Press Add a recorder, type that address, the outside port, and the <code>refill</code> user. REFILL checks it at once, finds every camera, and remembers the HTTPS certificate.</li></ol>
      <div class="note" style="margin-top:18px"><b>Who sees the cameras.</b> Only the owner, and anyone given the Cameras permission under People. The activity log shows each time someone opens them. The password is kept encrypted on the server and is never shown again.</div></div>`;
    const a = $('.js-add', body); if (a) a.onclick = () => form(null);
  }

  function form(d) {
    const p = drawer(`<div class="drawer__h"><div><h2>${d ? 'Change the recorder' : 'Add a recorder'}</h2><p>REFILL tries it before saving.</p></div><button class="btn btn--ghost btn--sm js-dx" type="button" aria-label="Close">✕</button></div>
      <form class="drawer__b js-form" autocomplete="off">
        <label class="field"><span>Name</span><input class="input" name="name" maxlength="40" value="${esc(d ? d.name : 'Café recorder')}" required></label>
        <label class="field"><span>Address</span><input class="input mono" name="host" maxlength="120" value="${esc(d ? d.host : '')}" placeholder="refill-cafe.ddns.net or 41.x.x.x" inputmode="url" autocapitalize="off" spellcheck="false" required><small>The café’s public IP or DDNS name, not 192.168…</small></label>
        <div class="row2"><label class="field"><span>Port</span><input class="input num" name="port" inputmode="numeric" maxlength="5" value="${esc(d ? d.port : '')}" placeholder="443"></label>
          <label class="field"><span>Connection</span><label class="sw" style="min-height:42px"><input type="checkbox" name="tls"${!d || d.tls ? ' checked' : ''}><i></i><span>HTTPS</span></label></label></div>
        <label class="field"><span>User name on the recorder</span><input class="input" name="user" maxlength="32" value="${esc(d ? d.user : 'refill')}" autocapitalize="off" spellcheck="false" required></label>
        <label class="field"><span>Password</span><input class="input" name="pass" type="password" maxlength="64" autocomplete="new-password" placeholder="${d ? 'Leave empty to keep the saved one' : ''}"${d ? '' : ' required'}></label>
        <p class="fd-err js-err" hidden></p>
      </form>
      <div class="drawer__f"><button class="btn btn--ghost js-dx" type="button">Cancel</button><button class="btn js-save" type="button">${d ? 'Test and save' : 'Test and add'}</button></div>`);
    $$('.js-dx', p).forEach(b => { b.onclick = closeDrawer; });
    const f = $('.js-form', p), save = $('.js-save', p), err = $('.js-err', p);
    f.onsubmit = e => { e.preventDefault(); save.click(); };
    save.onclick = async () => {
      if (!f.reportValidity()) return;
      const v = Object.fromEntries(new FormData(f)); v.tls = f.tls.checked; v.port = Number(v.port) || (v.tls ? 443 : 80);
      save.disabled = true; save.textContent = 'Trying the recorder…'; err.hidden = true;
      try {
        D = await api('cameras', d ? { edit: d.id, ...v } : { add: v });
        closeDrawer(); tab = d ? 'recorders' : 'live'; paint(); toast(d ? 'Saved' : 'Added. Every camera is in Live.');
      } catch (e) { err.textContent = e.message; err.hidden = false; save.disabled = false; save.textContent = d ? 'Test and save' : 'Test and add'; }
    };
  }
})();
