/* REFILL · /admin → Attendance: who is in right now, the timesheets (late, left early, overtime, absent),
   the weekly plan per person, the phones set up for fingerprint clock-in, and where the café is.
   The staff side is /clock (clock.js); the server side is attendance.js. */
(function () {
  'use strict';
  const RA = window.RA, { $, esc, api, toast, oops, modal, closeModal, drawer, closeDrawer, ask, cairoStamp, plural, dayShort } = RA;
  const view = $('.js-view');
  let D = null, tab = 'now', openId = null;
  const R = { preset: '7' };
  const TABS = ['now', 'sheet', 'plan', 'phones', 'setup'];
  const WEEK = [6, 0, 1, 2, 3, 4, 5], WD = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'], WDL = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const time = iso => iso ? new Intl.DateTimeFormat(window.RL || 'en-GB', { timeZone: 'Africa/Cairo', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(iso)) : '';
  const dur = m => { m = Math.max(0, Math.round(m || 0)); const h = Math.floor(m / 60); return h ? `${h} h${m % 60 ? ' ' + (m % 60) + ' min' : ''}` : `${m} min`; };
  const hrs = m => (Math.round((m || 0) / 6) / 10).toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const metres = m => m == null ? '' : m >= 1000 ? (m / 1000).toFixed(1) + ' km' : Math.round(m) + ' m';
  const initials = n => String(n || '?').split(' ').map(x => x[0]).join('').slice(0, 2).toUpperCase();
  const range = () => RA.rangeOf(R);
  const egp = n => RA.egp(Math.round(n || 0)) + ' EGP';
  const payRow = id => D.pay && D.pay.rows.find(r => r.id === id);
  /* "Sat–Thu 08:00–16:00 · Fri 12:00–20:00": next days with the same hours, grouped */
  function planText(s) {
    const out = []; let run = null;
    for (const d of WEEK) {
      const v = s.days[d], k = v ? v.from + '–' + v.to : '';
      if (run && run.k === k && k) { run.to = d; continue; }
      if (run && run.k) out.push(run); run = { k, from: d, to: d };
    }
    if (run && run.k) out.push(run);
    return out.map(r => `${WD[r.from]}${r.to !== r.from ? '–' + WD[r.to] : ''} ${r.k}`).join(' · ');
  }
  const SW = (cls, on, label) => `<label class="sw"><input type="checkbox" class="${cls}"${on ? ' checked' : ''}><i></i>${label}</label>`;

  async function load() {
    const [f, t] = range();
    const d = await api(`attendance?from=${encodeURIComponent(f)}&to=${encodeURIComponent(t)}`);
    D = d; if (!RA.today) RA.today = d.today;
    if (RA.is('attendance')) paint();
  }
  async function send(body, msg) {
    const [f, t] = range();
    D = await api('attendance', { ...body, from: f, to: t });
    if (msg) toast(msg);
    if (RA.is('attendance')) paint();
    return D;
  }

  RA.views.attendance = async function (sub) {
    if (TABS.includes(sub)) tab = sub;
    if (!view.querySelector('.js-atpage')) view.innerHTML = '<div class="skel"></div><div class="skel" style="margin-top:16px;height:260px"></div>';
    await load();
    RA.every(30000, () => { if (tab === 'now' || tab === 'phones') load().catch(() => {}); });
  };

  function paint() {
    const s = D.settings, b = D.board, pending = D.phones.filter(p => !p.ok).length;
    const tabs = [['now', 'Right now', ''], ['sheet', 'Timesheets', ''], ['plan', 'Schedule', ''], ['phones', 'Phones', pending || ''], ['setup', 'Setup', '']];
    const keep = document.activeElement && document.activeElement.matches('.js-atpage input, .js-atpage select') ? document.activeElement.className : '';
    if (tab === 'setup' && view.querySelector('.js-set-form') && keep) return;   // do not repaint a form someone is typing in
    view.innerHTML = `<div class="js-atpage at">
      <header class="head"><div><h1>Attendance</h1><p>The team clocks in and out with their fingerprint or face on their own phone, only within ${s.radius} m of the café.</p></div>
        <div class="head__r"><a class="btn btn--ghost" href="/clock" target="_blank" rel="noopener">Open the clock-in page ↗</a></div></header>
      ${!D.ready ? `<div class="note note--warn at-note"><b>${s.lat == null ? 'Set where the café is first.' : 'Clocking in is switched off.'}</b> ${s.lat == null ? 'Stand inside REFILL with your phone and press “Use where I am now” in Setup. Until then nobody can clock in.' : 'Switch it on in Setup.'} ${tab !== 'setup' ? '<button class="link js-tosetup" type="button">Open Setup</button>' : ''}</div>` : ''}
      ${pending && tab !== 'phones' ? `<div class="note at-note"><b>${plural(pending, 'phone is', 'phones are')} waiting for your OK.</b> <button class="link js-tophones" type="button">Check ${pending === 1 ? 'it' : 'them'}</button></div>` : ''}
      <section class="card"><div class="card__h"><div class="seg js-tabs">${tabs.map(t => `<button type="button" data-tab="${t[0]}" class="${tab === t[0] ? 'is-on' : ''}">${t[1]}${t[2] !== '' ? `<b>${t[2]}</b>` : ''}</button>`).join('')}</div>
        ${tab === 'sheet' ? `<div class="at-range">${RA.rangeUi(R)}<a class="btn btn--ghost btn--sm" href="/api/admin/attendance?from=${range()[0]}&to=${range()[1]}&csv=1">Download CSV</a></div>` : ''}</div>
        <div class="card__b js-body">${tab === 'now' ? nowHtml(b) : tab === 'sheet' ? sheetHtml() : tab === 'plan' ? planHtml() : tab === 'phones' ? phonesHtml() : setupHtml()}</div></section></div>`;
    $('.js-tabs').onclick = e => { const x = e.target.closest('[data-tab]'); if (x) { tab = x.dataset.tab; history.replaceState(null, '', '#attendance/' + tab); paint(); } };
    const ts = $('.js-tosetup'); if (ts) ts.onclick = () => { tab = 'setup'; paint(); };
    const tp = $('.js-tophones'); if (tp) tp.onclick = () => { tab = 'phones'; paint(); };
    if (tab === 'sheet') RA.bindRange(R, () => load().catch(oops));
    if (tab === 'setup') bindSetup();
    $('.js-body').onclick = click;
    $('.js-body').onkeydown = e => { if (e.key === 'Enter' && e.target.matches('tr[data-person], tr[data-plan]')) e.target.click(); };
  }

  async function click(e) {
    const p = e.target.closest('[data-person]'); if (p) return person(p.dataset.person);
    const pl = e.target.closest('[data-plan]'); if (pl) return planForm(pl.dataset.plan);
    const ok = e.target.closest('[data-approve]'); if (ok) return send({ key: { id: ok.dataset.approve, approve: true } }, 'Approved. They can clock in now.').catch(oops);
    const rm = e.target.closest('[data-unkey]');
    if (rm) {
      const c = D.phones.find(x => x.id === rm.dataset.unkey); if (!c) return;
      if (await ask('Remove this phone?', `${esc(c.name)} will not be able to clock in with ${esc(c.device)} until they set it up again.`, 'Remove', true)) send({ key: { id: c.id, remove: true } }, 'Removed').catch(oops);
    }
  }

  /* ---------- right now ---------- */
  function nowHtml(b) {
    const rows = b.rows.filter(r => !r.off), here = rows.filter(r => r.in), due = rows.filter(r => !r.in && r.waiting), absent = rows.filter(r => r.absent), late = rows.filter(r => r.late);
    const k = (label, val, sub, tone) => `<div class="card kpi at-kpi${tone ? ' at-kpi--' + tone : ''}"><p>${label}</p><b class="num">${val}</b><span>${sub}</span></div>`;
    const lateNow = due.filter(r => r.lateNow);
    return `<div class="grid g4 at-kpis">
        ${k('In now', here.length, here.length ? esc(here.map(r => r.name.split(' ')[0]).join(', ')) : 'Nobody is clocked in', here.length ? 'good' : '')}
        ${k('Late today', late.length + lateNow.length, late.length + lateNow.length ? esc([...late, ...lateNow].map(r => `${r.name.split(' ')[0]} ${dur(r.late || r.lateNow)}`).join(', ')) : `Within ${D.settings.grace} min of the plan`, late.length + lateNow.length ? 'warn' : '')}
        ${k('Absent today', absent.length, absent.length ? esc(absent.map(r => r.name.split(' ')[0]).join(', ')) : 'Everyone planned came in', absent.length ? 'bad' : '')}
        ${k('Refused tries', b.tries.length, b.tries.length ? 'Today: away from the café, or not sure' : 'None today', b.tries.length ? 'warn' : '')}
      </div>
      <div class="grid g21 at-now">
        <div class="at-list">
          <h3 class="lbl">The team today</h3>
          ${rows.length ? `<ul class="at-people">${rows.map(personRow).join('')}</ul>` : '<p class="empty"><b>No team yet</b>Add people in People. Each person signs in on /clock with their own account.</p>'}
          <h3 class="lbl" style="margin-top:22px">Today’s clock-ins and outs</h3>
          ${b.today.length ? `<div class="scroll"><table class="tbl at-log"><tbody>${b.today.map(p => `<tr class="go" data-person="${esc(p.uid)}" tabindex="0"><td class="num at-t">${esc(time(p.at))}</td><td><b>${esc(p.name)}</b><small>${p.kind === 'in' ? 'Clocked in' : 'Clocked out'}${p.manual ? ' · added by ' + esc(p.by) : ''}${p.edited ? ' · time changed by ' + esc(p.edited.by) : ''}</small></td>
            <td class="r">${p.dist != null ? `<span class="num">${esc(metres(p.dist))}</span><small>±${p.acc} m</small>` : '<span class="hint">By hand</span>'}${p.flags.length ? `<span class="pill pill--warn at-flag" data-tip="Check this|${esc(p.flags.join('. '))}">Check</span>` : ''}</td></tr>`).join('')}</tbody></table></div>` : '<p class="hint at-none">Nothing yet today.</p>'}
          ${b.tries.length ? `<h3 class="lbl" style="margin-top:22px">Refused today</h3><div class="scroll"><table class="tbl at-log at-tries"><tbody>${b.tries.map(t => `<tr><td class="num at-t">${esc(time(t.at))}</td><td><b>${esc(t.name)}</b><small>${esc(t.reason)}</small></td><td class="r">${t.dist != null ? `<span class="num">${esc(metres(t.dist))}</span>${t.acc ? `<small>±${t.acc} m</small>` : ''}` : ''}</td></tr>`).join('')}</tbody></table></div>` : ''}
        </div>
        <div class="at-mapbox">${mapHtml(b)}</div>
      </div>`;
  }
  function personRow(r) {
    let st, tone;
    if (r.in) { st = `In since ${time(r.since)} · ${dur((Date.now() - Date.parse(r.since)) / 60000)}`; tone = 'good'; }
    else if (r.absent) { st = `Absent · planned ${r.plan.from}–${r.plan.to}`; tone = 'bad'; }
    else if (r.waiting && r.lateNow) { st = `Not in yet · ${dur(r.lateNow)} late`; tone = 'warn'; }
    else if (r.waiting) { st = `Expected at ${r.plan.from}`; tone = 'mute'; }
    else if (r.stale) { st = 'Last clock-in was never closed'; tone = 'warn'; }
    else if (r.plan) { st = `Done for today · planned ${r.plan.from}–${r.plan.to}`; tone = 'mute'; }
    else { st = 'Not planned today'; tone = 'mute'; }
    return `<li class="at-p" data-person="${esc(r.id)}" role="button" tabindex="0"><i class="av">${esc(initials(r.name))}</i><span><b>${esc(r.name)}</b><small>${esc(st)}${r.late ? ` · came ${dur(r.late)} late` : ''}</small></span>
      <em class="at-dot at-dot--${tone}" aria-hidden="true"></em>${r.phones ? '' : '<span class="pill pill--mute at-nophone" data-tip="No phone set up|They open /clock on their phone and set up their fingerprint once.">No phone</span>'}</li>`;
  }
  /* a small map of the circle: where today's clock-ins were made, and the refused tries, in metres from the café */
  function mapHtml(b) {
    const s = D.settings;
    if (s.lat == null) return `<div class="at-map at-map--empty"><p>The café’s circle appears here once its location is set.</p></div>`;
    const kx = Math.cos(s.lat * Math.PI / 180) * 111320, ky = 110540;
    const pts = [...b.today.filter(p => p.lat != null).map(p => ({ x: (p.lng - s.lng) * kx, y: (p.lat - s.lat) * ky, ok: true, tip: `${p.name} · ${p.kind === 'in' ? 'in' : 'out'} ${time(p.at)}|${metres(p.dist)} from the café, ±${p.acc} m` })),
      ...b.tries.filter(t => t.lat != null).map(t => ({ x: (t.lng - s.lng) * kx, y: (t.lat - s.lat) * ky, ok: false, tip: `${t.name} · refused ${time(t.at)}|${metres(t.dist)} from the café${t.acc ? ', ±' + t.acc + ' m' : ''}` }))];
    const far = Math.max(s.radius * 1.5, ...pts.map(p => Math.hypot(p.x, p.y) * 1.15).filter(d => d < s.radius * 4));
    const sc = 140 / far, rr = s.radius * sc;
    const dot = p => { let x = p.x * sc, y = -p.y * sc; const d = Math.hypot(x, y); if (d > 146) { x = x / d * 146; y = y / d * 146; } return `<circle class="${p.ok ? 'ok' : 'no'}" cx="${(150 + x).toFixed(1)}" cy="${(150 + y).toFixed(1)}" r="5.5" data-tip="${esc(p.tip)}"/>`; };
    return `<figure class="at-map"><svg viewBox="0 0 300 300" role="img" aria-label="The ${s.radius} metre circle around REFILL with today's clock-ins">
        <circle class="ring2" cx="150" cy="150" r="${Math.min(148, rr * 2).toFixed(1)}"/><circle class="zone" cx="150" cy="150" r="${rr.toFixed(1)}"/>
        <path class="cross" d="M150 8v284M8 150h284"/><text x="154" y="20" class="n">N</text>
        <text x="${(150 + rr * .72 + 4).toFixed(1)}" y="${(150 - rr * .72 - 4).toFixed(1)}" class="r">${s.radius} m</text>
        ${pts.map(dot).join('')}<circle class="home" cx="150" cy="150" r="7"/></svg>
      <figcaption><span><i class="k k--ok"></i>Clocked</span><span><i class="k k--no"></i>Refused</span><span><i class="k k--home"></i>REFILL</span></figcaption></figure>`;
  }

  /* ---------- timesheets ---------- */
  function sheetHtml() {
    const rows = D.sheet;
    if (!rows.length) return '<p class="empty"><b>No team yet</b>Add people in People first.</p>';
    const all = rows.reduce((a, r) => { for (const k in r.totals) a[k] = (a[k] || 0) + r.totals[k]; return a; }, {});
    const pay = D.pay;
    return `<p class="hint at-sub">${esc(RA.rangeText(D.from, D.to))} · late means more than ${D.settings.grace} min after the planned start. Click a person for each day, and to fix a forgotten clock-out.</p>
      ${pay ? `<div class="at-pay"><div><span class="lbl">Labour cost</span><b class="num">${egp(pay.total)}</b><small>Hours × each person’s pay, overtime at ×${pay.otRate}</small></div>
        <div><span class="lbl">Sales, before VAT</span><b class="num">${pay.sales ? egp(pay.sales.net) : '–'}</b><small>${pay.sales ? plural(pay.sales.orders, 'paid order') : ''} · website and till</small></div>
        <div class="${pay.share > 35 ? 'is-high' : ''}"><span class="lbl">Labour as a share of sales</span><b class="num">${pay.share != null ? pay.share.toLocaleString('en-US', { maximumFractionDigits: 1 }) + '%' : '–'}</b><small>Cafés usually aim for 25–35%</small></div></div>
        ${pay.missing.length ? `<p class="note note--warn at-note"><b>No pay set for ${esc(pay.missing.join(', '))}.</b> Their hours count as 0 EGP. Set it in <a class="link" href="#salaries/people">Salaries → People</a>.</p>` : ''}` : ''}
      <div class="scroll"><table class="tbl at-sheet"><thead><tr><th>Person</th><th class="r">Hours</th><th class="r hide-s">Planned</th><th class="r hide-s">Days</th><th class="r">Late</th><th class="r hide-s">Left early</th><th class="r hide-s">Overtime</th><th class="r">Absent</th><th class="r hide-s">To fix</th>${pay ? '<th class="r">Pay</th>' : ''}</tr></thead><tbody>
      ${rows.map(r => { const t = r.totals; return `<tr class="go${r.off ? ' is-off' : ''}" data-person="${esc(r.id)}" tabindex="0"><td><div class="who who--row"><i class="av">${esc(initials(r.name))}</i><span><b>${esc(r.name)}</b><small>${esc(RA.ROLE[r.role] || (r.role === 'gone' ? 'Left the team' : r.role))}</small></span></div></td>
        <td class="r num"><b>${hrs(t.minutes)}</b></td><td class="r num hide-s">${t.planned ? hrs(t.planned) : '<span class="hint">–</span>'}</td><td class="r num hide-s">${t.days}</td>
        <td class="r">${t.late ? `<span class="pill pill--warn">${t.late}×</span><small class="num">${dur(t.lateMin)}</small>` : '<span class="hint">0</span>'}</td>
        <td class="r hide-s">${t.early ? `<span class="num">${t.early}×</span><small class="num">${dur(t.earlyMin)}</small>` : '<span class="hint">0</span>'}</td>
        <td class="r num hide-s">${t.over ? dur(t.over) : '<span class="hint">–</span>'}</td>
        <td class="r">${t.absent ? `<span class="pill pill--bad">${t.absent}</span>` : '<span class="hint">0</span>'}</td>
        <td class="r hide-s">${t.missing ? `<span class="pill pill--warn" data-tip="A clock-in without a clock-out|Open the person and add the time they left.">${t.missing}</span>` : '<span class="hint">–</span>'}</td>${pay ? `<td class="r num">${payRow(r.id) && payRow(r.id).hour ? `<b>${egp(payRow(r.id).pay)}</b><small>${payRow(r.id).hour} EGP/h</small>` : '<span class="hint">No rate</span>'}</td>` : ''}</tr>`; }).join('')}
      </tbody><tfoot><tr><td><b>Everyone</b></td><td class="r num"><b>${hrs(all.minutes)}</b></td><td class="r num hide-s">${hrs(all.planned)}</td><td class="r num hide-s">${all.days}</td><td class="r num">${all.late}</td><td class="r num hide-s">${all.early}</td><td class="r num hide-s">${dur(all.over)}</td><td class="r num">${all.absent}</td><td class="r num hide-s">${all.missing}</td>${pay ? `<td class="r num"><b>${egp(pay.total)}</b></td>` : ''}</tr></tfoot></table></div>`;
  }
  function person(id) {
    openId = id;
    const r = D.sheet.find(x => x.id === id), b = D.board.rows.find(x => x.id === id);
    if (!r) return toast('Nothing for this person in this period', true);
    const t = r.totals, sched = D.schedules[id];
    const pv = p => p ? `<button class="at-pt${p.manual ? ' is-hand' : ''}${p.edited ? ' is-moved' : ''}" type="button" data-punch="${esc(p.id)}" data-tip="${esc(p.kind === 'in' ? 'Clock-in' : 'Clock-out')} ${esc(time(p.at))}|${esc(p.manual ? 'Added by ' + p.by + ': ' + p.note : p.edited ? 'Was ' + time(p.edited.was) + ', changed by ' + p.edited.by + ': ' + p.edited.reason : (p.dist != null ? metres(p.dist) + ' from the café, ±' + p.acc + ' m' : '') + (p.device ? ' · ' + p.device : '') + (p.flags.length ? ' · ' + p.flags.join('. ') : ''))}">${esc(time(p.at))}${p.flags.length ? ' ⚑' : ''}</button>` : '<span class="at-pt is-miss">–</span>';
    const days = [...r.days].reverse();
    const panel = drawer(`<div class="drawer__h"><div class="who"><i class="av">${esc(initials(r.name))}</i><div><h2>${esc(r.name)}</h2><p>${esc(RA.rangeText(D.from, D.to))}${b && b.in ? ` · <b class="at-in">in since ${esc(time(b.since))}</b>` : ''}</p></div></div><button class="icon js-x" type="button" aria-label="Close"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg></button></div>
      <div class="drawer__b">
        <div class="at-mini"><div><span class="lbl">Worked</span><b class="num">${dur(t.minutes)}</b></div><div><span class="lbl">Planned</span><b class="num">${t.planned ? dur(t.planned) : '–'}</b></div><div><span class="lbl">Late</span><b class="num">${t.late}${t.lateMin ? `<small> · ${dur(t.lateMin)}</small>` : ''}</b></div><div><span class="lbl">Absent</span><b class="num">${t.absent}</b></div></div>
        ${payRow(id) && payRow(id).hour ? `<p class="at-paid">Pay for this period <b class="num">${egp(payRow(id).pay)}</b><small>${payRow(id).hour} EGP an hour${payRow(id).overPay ? ` · overtime ${egp(payRow(id).overPay)}` : ''}${t.missing ? ' · forgotten clock-outs count 0 until fixed' : ''}</small></p>` : ''}
        <p class="hint">${sched ? 'Plan: ' + esc(planText(sched) || 'no fixed days') : 'No weekly plan yet, so nobody is counted late or absent. Add one in Schedule.'}</p>
        ${days.length ? `<ul class="at-days">${days.map(d => `<li class="${d.absent ? 'is-absent' : d.missing ? 'is-fix' : ''}"><div class="at-day"><b>${esc(dayShort(d.day))}</b><small>${d.plan ? `Plan ${d.plan.from}–${d.plan.to}` : d.extra ? 'Not a planned day' : ''}</small></div>
          <div class="at-ss">${d.sessions.length ? d.sessions.map(s => `<span class="at-s">${pv(s.in)}<i>→</i>${s.open ? '<span class="at-pt is-open">now</span>' : pv(s.out)}<em class="num">${s.minutes ? dur(s.minutes) : ''}</em></span>`).join('') : `<span class="hint">${d.absent ? 'Absent' : d.waiting ? 'Not in yet' : ''}</span>`}</div>
          <div class="at-tags">${d.late ? `<span class="pill pill--warn">${dur(d.late)} late</span>` : ''}${d.early ? `<span class="pill pill--warn">left ${dur(d.early)} early</span>` : ''}${d.over ? `<span class="pill pill--good">+${dur(d.over)}</span>` : ''}${d.missing ? '<span class="pill pill--bad">no clock-out</span>' : ''}${d.absent ? '<span class="pill pill--bad">absent</span>' : ''}</div></li>`).join('')}</ul>` : '<p class="empty"><b>Nothing in this period</b></p>'}
        <hr><form class="at-add js-add"><h3 class="lbl">Add a missing clock-in or out</h3>
          <div class="at-add__g"><select class="select js-a-kind" aria-label="Kind"><option value="out">Clock-out</option><option value="in">Clock-in</option></select>
          <input class="input js-a-day" type="date" value="${esc(D.today)}" max="${esc(D.today)}" aria-label="Day"><input class="input js-a-time" type="time" required aria-label="Time"></div>
          <input class="input js-a-why" maxlength="160" placeholder="Why, e.g. “forgot to clock out, left at 17:05”" required aria-label="Why">
          <button class="btn btn--ghost btn--sm" type="submit">Add it</button><p class="hint">Changes are kept with the name of who made them and why. Tap a time above to change or remove it.</p></form>
      </div>`);
    panel.onclick = e => {
      if (e.target.closest('.js-x')) return closeDrawer();
      const pt = e.target.closest('[data-punch]'); if (pt) return punchForm(r, pt.dataset.punch);
    };
    $('.js-add', panel).onsubmit = async e => {
      e.preventDefault(); const btn = $('button[type=submit]', e.currentTarget); btn.disabled = true;
      try { await send({ punch: { reason: $('.js-a-why', panel).value, add: { uid: id, kind: $('.js-a-kind', panel).value, day: $('.js-a-day', panel).value, time: $('.js-a-time', panel).value } } }, 'Added'); person(id); }
      catch (x) { oops(x); btn.disabled = false; }
    };
    RA.onDrawerClose = () => { openId = null; };
  }
  function punchForm(r, pid) {
    let p = null, day = '';
    for (const d of r.days) for (const s of d.sessions) for (const x of [s.in, s.out]) if (x && x.id === pid) { p = x; day = d.day; }
    if (!p) return;
    const b = modal(`<h2>${p.kind === 'in' ? 'Clock-in' : 'Clock-out'} · ${esc(r.name)}</h2><p>${esc(dayShort(day))} at ${esc(time(p.at))}${p.dist != null ? ` · ${esc(metres(p.dist))} from the café, ±${p.acc} m${p.device ? ' · ' + esc(p.device) : ''}` : p.manual ? ' · added by ' + esc(p.by) : ''}</p>
      ${p.flags.length ? `<div class="note note--warn" style="margin-top:12px"><b>Worth a look:</b> ${esc(p.flags.join('. '))}.</div>` : ''}
      <div class="modal__body"><div class="at-add__g at-add__g--2"><label class="field"><span>Day</span><input class="input js-p-day" type="date" value="${esc(new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo' }).format(new Date(p.at)))}" max="${esc(D.today)}"></label><label class="field"><span>Time</span><input class="input js-p-time" type="time" value="${esc(time(p.at))}"></label></div>
        <label class="field"><span>Why</span><input class="input js-p-why" maxlength="160" placeholder="Kept with the record"></label></div>
      <div class="modal__f"><button class="btn btn--bad js-p-rm" type="button">Remove</button><button class="btn btn--ghost js-p-x" type="button">Cancel</button><button class="btn js-p-go" type="button">Save the time</button></div>`);
    b.onclick = async e => {
      if (e.target.closest('.js-p-x')) return closeModal();
      const rm = e.target.closest('.js-p-rm'), go = e.target.closest('.js-p-go'); if (!rm && !go) return;
      const why = $('.js-p-why', b).value.trim(); if (why.length < 3) { toast('Write why it is being changed. It is kept with the record.', true); return $('.js-p-why', b).focus(); }
      try {
        await send({ punch: rm ? { id: pid, remove: true, reason: why } : { id: pid, day: $('.js-p-day', b).value, time: $('.js-p-time', b).value, reason: why } }, rm ? 'Removed' : 'Time changed');
        closeModal(); if (openId) person(openId);
      } catch (x) { oops(x); }
    };
  }

  /* ---------- schedule ---------- */
  function planHtml() {
    const ps = D.people.filter(p => !p.off);
    if (!ps.length) return '<p class="empty"><b>No team yet</b>Add people in People first.</p>';
    return `<p class="hint at-sub">The weekly plan decides who is late, left early or absent. People without a plan are only counted for the hours they work. The week starts on Saturday.</p>
      <div class="scroll"><table class="tbl at-plan"><thead><tr><th>Person</th>${WEEK.map(d => `<th>${WD[d]}</th>`).join('')}<th class="r">Hours</th></tr></thead><tbody>
      ${ps.map(p => { const s = D.schedules[p.id], mins = s ? WEEK.reduce((n, d) => { const v = s.days[d]; if (!v) return n; const a = +v.from.slice(0, 2) * 60 + +v.from.slice(3), z = +v.to.slice(0, 2) * 60 + +v.to.slice(3); return n + (z > a ? z - a : z + 1440 - a); }, 0) : 0;
        return `<tr class="go" data-plan="${esc(p.id)}" tabindex="0"><td><b>${esc(p.name)}</b><small>${esc(RA.ROLE[p.role] || p.role)}</small></td>${WEEK.map(d => { const v = s && s.days[d]; return `<td class="at-cell${v ? ' is-on' : ''}">${v ? `<span class="num">${v.from}</span><span class="num">${v.to}</span>` : '<span class="hint">Off</span>'}</td>`; }).join('')}<td class="r num">${mins ? hrs(mins) : '<button class="link" type="button">Plan</button>'}</td></tr>`; }).join('')}
      </tbody></table></div>`;
  }
  function planForm(uid) {
    const p = D.people.find(x => x.id === uid), s = D.schedules[uid] || { days: {} };
    const b = modal(`<h2>${esc(p.name)}’s week</h2><p>Tick the days they work and write the hours. A shift past midnight is fine (18:00 to 02:00).</p>
      <div class="modal__body"><div class="at-week">${WEEK.map(d => { const v = s.days[d]; return `<div class="at-wd" data-d="${d}">${SW('js-w-on', !!v, WDL[d])}<input class="input js-w-from" type="time" value="${v ? esc(v.from) : '09:00'}" aria-label="${WDL[d]} from"${v ? '' : ' disabled'}><span>to</span><input class="input js-w-to" type="time" value="${v ? esc(v.to) : '17:00'}" aria-label="${WDL[d]} to"${v ? '' : ' disabled'}></div>`; }).join('')}</div>
        <button class="link js-w-copy" type="button">Use the first ticked day’s hours for every ticked day</button>
        ${D.owner ? ((payRow(uid) || {}).monthly ? `<p class="note at-rate">${esc(p.name.split(' ')[0])} has a monthly salary, so an hour costs <b class="num">${payRow(uid).hour} EGP</b>. Change it in <a class="link" href="#salaries/people">Salaries → People</a>.</p>` : `<label class="field at-rate"><span>Pay per hour</span><div class="at-unit"><input class="input num js-w-rate" type="number" min="0" step="0.5" inputmode="decimal" value="${(payRow(uid) || {}).hour || ''}" placeholder="45"><i>EGP</i></div><small>Only people who may see salaries see this. Used for labour cost in Timesheets and in Salaries.</small></label>`) : ''}</div>
      <div class="modal__f">${D.schedules[uid] ? '<button class="btn btn--ghost js-w-clear" type="button" style="margin-right:auto">No fixed days</button>' : ''}<button class="btn btn--ghost js-w-x" type="button">Cancel</button><button class="btn js-w-go" type="button">Save the week</button></div>`);
    b.onchange = e => { const row = e.target.closest('.at-wd'); if (row && e.target.matches('.js-w-on')) row.querySelectorAll('input[type=time]').forEach(i => { i.disabled = !e.target.checked; }); };
    b.onclick = async e => {
      if (e.target.closest('.js-w-x')) return closeModal();
      if (e.target.closest('.js-w-copy')) {
        const rows = [...b.querySelectorAll('.at-wd')].filter(r => $('.js-w-on', r).checked); if (!rows.length) return;
        const f = $('.js-w-from', rows[0]).value, t = $('.js-w-to', rows[0]).value; rows.forEach(r => { $('.js-w-from', r).value = f; $('.js-w-to', r).value = t; }); return;
      }
      const clear = e.target.closest('.js-w-clear'); if (!clear && !e.target.closest('.js-w-go')) return;
      const days = {}; if (!clear) b.querySelectorAll('.at-wd').forEach(r => { if ($('.js-w-on', r).checked) days[r.dataset.d] = { from: $('.js-w-from', r).value, to: $('.js-w-to', r).value }; });
      try {
        const rt = $('.js-w-rate', b);
        if (rt && String(rt.value) !== String((payRow(uid) || {}).hour || '')) await send({ rate: { uid, hour: rt.value } });
        await send({ schedule: { uid, days } }, 'Saved'); closeModal();
      } catch (x) { oops(x); }
    };
  }

  /* ---------- phones ---------- */
  function phonesHtml() {
    const ps = [...D.phones].sort((a, b) => (a.ok - b.ok) || (a.createdAt < b.createdAt ? 1 : -1));
    const without = D.people.filter(p => !p.off && !D.phones.some(c => c.uid === p.id));
    return `<p class="hint at-sub">Each person sets up their own phone once on <b>/clock</b>: their fingerprint or face makes a key that stays inside the phone. ${D.settings.approve ? 'A new phone works after you approve it here, so nobody can set up their phone for someone else.' : 'New phones work at once (you can change that in Setup).'}</p>
      ${ps.length ? `<div class="scroll"><table class="tbl at-phones"><thead><tr><th>Person</th><th>Phone</th><th class="hide-s">Set up</th><th class="hide-s">Last used</th><th>State</th><th></th></tr></thead><tbody>${ps.map(c => `<tr><td><b>${esc(c.name)}</b></td>
        <td>${esc(c.device)}${c.synced ? '<small data-tip="Synced passkey|It is kept in their iCloud Keychain or Google Password Manager, so it also works on their other phone or tablet signed in to the same account. Clocking in still needs that device to be at the café.">Synced to their account ⓘ</small>' : '<small>Only on this phone</small>'}</td>
        <td class="hide-s">${esc(cairoStamp(c.createdAt))}</td><td class="hide-s">${c.lastUsedAt ? esc(cairoStamp(c.lastUsedAt)) + `<small>${plural(c.uses, 'time')}</small>` : '<span class="hint">Not yet</span>'}</td>
        <td>${c.ok ? `<span class="pill pill--good">Approved</span>${c.okBy ? `<small>by ${esc(c.okBy)}</small>` : ''}` : '<span class="pill pill--warn">Waiting</span>'}</td>
        <td class="r"><span class="acts">${c.ok ? '' : `<button class="btn btn--sm js-ok" type="button" data-approve="${esc(c.id)}">Approve</button>`}<button class="btn btn--ghost btn--sm" type="button" data-unkey="${esc(c.id)}">Remove</button></span></td></tr>`).join('')}</tbody></table></div>`
        : '<p class="empty"><b>No phones yet</b>Send the team the clock-in link from Setup. Each person opens it on their phone, signs in and sets up their fingerprint.</p>'}
      ${without.length && ps.length ? `<p class="hint at-foot">No phone yet: ${esc(without.map(p => p.name).join(', '))}.</p>` : ''}`;
  }

  /* ---------- setup ---------- */
  function setupHtml() {
    const s = D.settings, link = location.origin + '/clock';
    let qr = ''; try { const q = window.qrcode(0, 'M'); q.addData(link); q.make(); qr = q.createSvgTag({ cellSize: 4, margin: 0, scalable: true }); } catch (e) { /* no QR */ }
    return `<form class="at-set js-set-form">
      <div class="at-set__row">${SW('js-s-on', s.on, 'Clocking in is on')}</div>
      <section class="at-set__sec"><h3>Where REFILL is</h3><p class="hint">Stand inside the café with your phone, location on, and press the button. Or paste the café from Google Maps (the link, or the two numbers).</p>
        <div class="at-loc"><button class="btn js-here" type="button"><svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><circle cx="12" cy="12" r="3" fill="currentColor"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><circle cx="12" cy="12" r="7" fill="none" stroke="currentColor" stroke-width="2"/></svg>Use where I am now</button>
          <input class="input js-s-paste" placeholder="Paste a Google Maps link or 30.1234, 31.6123" aria-label="Paste a Google Maps link or the numbers"></div>
        <p class="hint js-here-msg" aria-live="polite"></p>
        <div class="at-add__g at-add__g--2"><label class="field"><span>Latitude</span><input class="input num js-s-lat" inputmode="decimal" value="${s.lat == null ? '' : s.lat}" placeholder="30.12…"></label><label class="field"><span>Longitude</span><input class="input num js-s-lng" inputmode="decimal" value="${s.lng == null ? '' : s.lng}" placeholder="31.61…"></label></div>
        ${s.lat != null ? `<a class="link" href="https://www.google.com/maps?q=${s.lat},${s.lng}" target="_blank" rel="noopener">Check it on Google Maps ↗</a>` : ''}</section>
      <section class="at-set__sec"><h3>How close</h3>
        <div class="at-set__g">
          <label class="field"><span>Distance from the café</span><div class="at-unit"><input class="input num js-s-radius" type="number" min="20" max="1000" step="5" value="${s.radius}"><i>m</i></div><small>100 m covers the café, the terrace and the parking.</small></label>
          <label class="field"><span>Position must be sure to</span><div class="at-unit"><input class="input num js-s-acc" type="number" min="10" max="200" step="5" value="${s.accuracy}"><i>m</i></div><small>A phone indoors is usually sure to 5–30 m. Less trusting = smaller number.</small></label>
          <label class="field"><span>Grace before “late”</span><div class="at-unit"><input class="input num js-s-grace" type="number" min="0" max="60" value="${s.grace}"><i>min</i></div><small>Coming in this many minutes after the plan still counts as on time.</small></label>
          ${D.owner ? `<label class="field"><span>Overtime is paid at</span><div class="at-unit"><input class="input num js-s-ot" type="number" min="1" max="3" step="0.05" value="${s.otRate}"><i>× pay</i></div><small>For minutes past the planned shift. Egyptian labour law: at least ×1.35 by day, ×1.7 at night.</small></label>` : ''}
          <label class="field"><span>Forgotten clock-out closes after</span><div class="at-unit"><input class="input num js-s-auto" type="number" min="4" max="24" value="${s.autoClose}"><i>hours</i></div><small>Then it shows as “no clock-out” for you to fix, and they can clock in again.</small></label>
        </div></section>
      <section class="at-set__sec"><h3>Extra safety</h3>
        <div class="at-set__row">${SW('js-s-approve', s.approve, 'A new phone needs a manager’s OK')}</div>
        <div class="at-set__row">${SW('js-s-wifi', s.wifi, 'Only on the café Wi-Fi')}</div>
        <p class="hint">On top of the distance, the phone must be on the café’s own internet. This page sees the network you are on now as <b class="num">${esc(s.hereIp || 'unknown')}</b>. Add it only while you are on the café Wi-Fi. If the internet provider changes the café’s address, clocking in stops until you add the new one.</p>
        <div class="at-ips">${s.ips.map(ip => `<span class="pill pill--plain num">${esc(ip)}<button type="button" class="js-ip-x" data-ip="${esc(ip)}" aria-label="Remove ${esc(ip)}">×</button></span>`).join('') || '<span class="hint">No café network saved.</span>'}<button class="btn btn--ghost btn--sm js-ip-add" type="button"${s.ips.includes(s.hereIp) ? ' disabled' : ''}>${s.ips.includes(s.hereIp) ? 'This network is saved' : 'Add this network'}</button></div></section>
      <div class="at-set__go"><button class="btn js-s-save" type="submit">Save</button></div>
      <section class="at-set__sec at-share"><div class="at-share__qr">${qr}</div><div><h3>The clock-in page</h3><p class="hint">Print this QR code by the bar, or send the link to the team. Each person opens it on their own phone, signs in with their REFILL account, sets up their fingerprint once, and adds it to the home screen.</p>
        <p class="at-link"><b class="num">${esc(link)}</b><button class="btn btn--ghost btn--sm js-copy" type="button">Copy the link</button></p></div></section>
    </form>`;
  }
  function bindSetup() {
    const f = $('.js-set-form'), msg = $('.js-here-msg');
    const setLoc = (lat, lng, note) => { $('.js-s-lat').value = (+lat).toFixed(6); $('.js-s-lng').value = (+lng).toFixed(6); msg.textContent = note || ''; };
    $('.js-here').onclick = () => {
      if (!navigator.geolocation) return toast('This browser cannot tell where it is', true);
      msg.textContent = 'Finding where you are… keep the phone still for a moment.';
      let best = null; const start = Date.now();
      const w = navigator.geolocation.watchPosition(p => {
        if (!best || p.coords.accuracy < best.coords.accuracy) best = p;
        msg.textContent = `Sure to ±${Math.round(best.coords.accuracy)} m… waiting for a better fix.`;
        if (best.coords.accuracy <= 12 || Date.now() - start > 15000) finish();
      }, e => { navigator.geolocation.clearWatch(w); msg.textContent = e.code === 1 ? 'Location is blocked for this page. Allow it in the browser, or paste the numbers from Google Maps.' : 'The position could not be found. Try again near a window, or paste it from Google Maps.'; }, { enableHighAccuracy: true, maximumAge: 0, timeout: 20000 });
      const finish = () => { navigator.geolocation.clearWatch(w); const c = best.coords; setLoc(c.latitude, c.longitude, `Got it, sure to ±${Math.round(c.accuracy)} m.${c.accuracy > 40 ? ' That is rough: try again by a window, or paste it from Google Maps.' : ''} Press Save to keep it.`); };
      setTimeout(() => { if (best) finish(); }, 16000);
    };
    $('.js-s-paste').oninput = e => {
      const v = e.target.value, m = /@(-?\d{1,2}\.\d+),(-?\d{1,3}\.\d+)/.exec(v) || /!3d(-?\d{1,2}\.\d+)!4d(-?\d{1,3}\.\d+)/.exec(v) || /[?&](?:q|query|ll|destination)=(-?\d{1,2}\.\d+)(?:,|%2C)\s*(-?\d{1,3}\.\d+)/i.exec(v) || /^\s*(-?\d{1,2}\.\d+)\s*[, ]\s*(-?\d{1,3}\.\d+)\s*$/.exec(v);
      if (m) { setLoc(m[1], m[2], 'Read from what you pasted. Press Save to keep it.'); e.target.value = ''; }
      else if (/maps\.app\.goo\.gl|goo\.gl\/maps/.test(v)) msg.textContent = 'Short links hide the numbers: open the link, then copy the long address from the browser, or right-click the café on the map and copy the two numbers.';
    };
    const ips = () => D.settings.ips.slice();
    f.onclick = async e => {
      const x = e.target.closest('.js-ip-x'); if (x) return send({ settings: { ips: ips().filter(i => i !== x.dataset.ip), ...(D.settings.ips.length === 1 ? { wifi: false } : {}) } }, 'Removed').catch(oops);
      if (e.target.closest('.js-ip-add')) return send({ settings: { addHere: true } }, 'This network is saved as the café’s').catch(oops);
      if (e.target.closest('.js-copy')) { try { await navigator.clipboard.writeText(location.origin + '/clock'); toast('Link copied'); } catch (y) { toast('Select it and copy it by hand', true); } }
    };
    f.onsubmit = async e => {
      e.preventDefault(); const b = $('.js-s-save'); b.disabled = true;
      const lat = $('.js-s-lat').value.trim(), lng = $('.js-s-lng').value.trim();
      try {
        document.activeElement && document.activeElement.blur();
        await send({ settings: { on: $('.js-s-on').checked, lat: lat === '' ? '' : lat, lng: lng === '' ? '' : lng, radius: $('.js-s-radius').value, accuracy: $('.js-s-acc').value, grace: $('.js-s-grace').value, autoClose: $('.js-s-auto').value, approve: $('.js-s-approve').checked, wifi: $('.js-s-wifi').checked, ...($('.js-s-ot') ? { otRate: $('.js-s-ot').value } : {}) } }, 'Saved');
      } catch (x) { oops(x); b.disabled = false; }
    };
  }
})();
