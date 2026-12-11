/* REFILL · /admin → Salaries: the month's payslips (live from Attendance until approved), each person's pay,
   advances paid back in instalments, and the rules. The server side is salaries.js. */
(function () {
  'use strict';
  const RA = window.RA, { $, $$, esc, api, toast, oops, modal, closeModal, drawer, closeDrawer, ask, cairoStamp, plural } = RA;
  const view = $('.js-view');
  let D = null, tab = 'pay', month = '', openUid = null;
  const TABS = ['pay', 'people', 'advances', 'setup'];
  const money = n => (Math.round((n || 0) * 100) / 100).toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
  const egp = n => money(n) + ' EGP';
  const initials = n => String(n || '?').split(' ').map(x => x[0]).join('').slice(0, 2).toUpperCase();
  const monthName = m => new Intl.DateTimeFormat(window.RL || 'en-GB', { timeZone: 'UTC', month: 'long', year: 'numeric' }).format(new Date(m + '-15T12:00:00Z'));
  const shift = (m, n) => { const [y, mo] = m.split('-').map(Number), d = new Date(Date.UTC(y, mo - 1 + n, 1)); return d.toISOString().slice(0, 7); };
  const hrs = m => (Math.round((m || 0) / 6) / 10).toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const SW = (cls, on, label) => `<label class="sw"><input type="checkbox" class="${cls}"${on ? ' checked' : ''}><i></i>${label}</label>`;
  const STATE = { open: ['Open', 'mute'], approved: ['Approved', 'warn'], paid: ['Paid', 'good'] };
  const payText = p => p ? (p.type === 'monthly' ? `${money(p.monthly)} a month` : `${money(p.hour)} an hour`) : '';

  async function load() { D = await api('salaries?month=' + encodeURIComponent(month)); month = D.month; if (RA.is('salaries')) paint(); }
  async function send(body, msg) { D = await api('salaries', { ...body, month }); month = D.month; if (msg) toast(msg); if (RA.is('salaries')) paint(); return D; }

  RA.views.salaries = async function (sub) {
    if (TABS.includes(sub)) tab = sub;
    if (!view.querySelector('.js-slpage')) view.innerHTML = '<div class="skel"></div><div class="skel" style="margin-top:16px;height:260px"></div>';
    await load();
  };

  function paint() {
    const v = D.view, st = STATE[v.status] || STATE.open, adv = D.advances.filter(a => a.left > 0).length;
    const tabs = [['pay', 'Payroll', ''], ['people', 'People', Object.keys(D.profiles).length || ''], ['advances', 'Advances', adv || ''], ['setup', 'Settings', '']];
    view.innerHTML = `<div class="js-slpage sl">
      <header class="head"><div><h1>Salaries</h1><p>Pay worked out from Attendance: hours, overtime, absences and lateness, with allowances, bonuses, advances and insurance.</p></div>
        <div class="head__r sl-month"><button class="icon js-prev" type="button" aria-label="Month before"><svg viewBox="0 0 24 24"><path d="M15 6l-6 6 6 6"/></svg></button>
          <select class="select js-month" aria-label="Month">${monthsList().map(m => `<option value="${m.month}"${m.month === month ? ' selected' : ''}>${esc(monthName(m.month))}${m.status !== 'open' ? ' · ' + STATE[m.status][0] : ''}</option>`).join('')}</select>
          <button class="icon js-next" type="button" aria-label="Month after"${month >= D.today.slice(0, 7) ? ' disabled' : ''}><svg viewBox="0 0 24 24"><path d="M9 6l6 6-6 6"/></svg></button></div></header>
      <section class="card"><div class="card__h"><div class="seg js-tabs">${tabs.map(t => `<button type="button" data-tab="${t[0]}" class="${tab === t[0] ? 'is-on' : ''}">${t[1]}${t[2] !== '' ? `<b>${t[2]}</b>` : ''}</button>`).join('')}</div>
        ${tab === 'pay' ? `<span class="pill pill--${st[1]}">${st[0]}</span>` : ''}</div>
        <div class="card__b js-body">${tab === 'pay' ? payHtml() : tab === 'people' ? peopleHtml() : tab === 'advances' ? advHtml() : setupHtml()}</div></section></div>`;
    $('.js-tabs').onclick = e => { const b = e.target.closest('[data-tab]'); if (b) { tab = b.dataset.tab; history.replaceState(null, '', '#salaries/' + tab); paint(); } };
    $('.js-month').onchange = e => { month = e.target.value; load().catch(oops); };
    $('.js-prev').onclick = () => { month = shift(month, -1); load().catch(oops); };
    $('.js-next').onclick = () => { month = shift(month, 1); load().catch(oops); };
    $('.js-body').onclick = click;
    $('.js-body').onkeydown = e => { if (e.key === 'Enter' && e.target.matches('tr[data-slip], tr[data-prof]')) e.target.click(); };
    if (tab === 'setup') bindSetup();
  }
  function monthsList() {
    const have = new Map(D.months.map(m => [m.month, m])), out = [];
    for (let i = 0; i < 13; i++) { const m = shift(D.today.slice(0, 7), -i); out.push(have.get(m) || { month: m, status: 'open' }); }
    for (const m of D.months) if (!out.some(x => x.month === m.month)) out.push(m);
    if (!out.some(x => x.month === month)) out.push({ month, status: D.view.status });
    return out.sort((a, b) => a.month < b.month ? 1 : -1);
  }

  async function click(e) {
    const s = e.target.closest('[data-slip]'); if (s) return slip(s.dataset.slip);
    const p = e.target.closest('[data-prof]'); if (p) return profileForm(p.dataset.prof);
    if (e.target.closest('.js-approve')) {
      const v = D.view, early = !v.done;
      if (await ask(`Approve ${monthName(month)}?`, `${plural(v.slips.length, 'payslip')}, <b>${egp(v.totals.net)}</b> to pay. They will not change any more, even if a clock-in is fixed later.${early ? ' <b>The month has not ended yet:</b> days still to come are not counted.' : ''}`, 'Approve')) send({ run: { month, approve: true } }, 'Approved').catch(oops);
      return;
    }
    if (e.target.closest('.js-payall')) return payForm(null);
    if (e.target.closest('.js-reopen')) return reopen();
    if (e.target.closest('.js-newadv')) return advForm();
    const c = e.target.closest('[data-cancel-adv]'); if (c) return cancelAdv(c.dataset.cancelAdv);
    if (e.target.closest('.js-toPeople')) { tab = 'people'; paint(); }
  }

  /* ---------- payroll ---------- */
  function payHtml() {
    const v = D.view, t = v.totals, k = (label, val, sub, cls) => `<div class="card kpi sl-kpi${cls ? ' ' + cls : ''}"><p>${label}</p><b class="num">${val}<small>EGP</small></b><span>${sub}</span></div>`;
    if (!v.slips.length) return `<p class="empty"><b>Nobody has pay set yet</b>Set each person's salary, monthly or by the hour, in People. Their payslip is then worked out from Attendance.<br><button class="btn btn--sm js-toPeople" type="button" style="margin-top:14px">Set pay</button></p>`;
    const fix = v.slips.reduce((n, s) => n + (s.info.missing || 0), 0);
    return `${v.live && !v.done ? `<div class="note at-note"><b>${esc(monthName(month))} is still running.</b> These figures are worked out live and grow until the month ends on ${esc(RA.dayShort(v.ends))}.</div>` : ''}
      ${v.live && fix ? `<div class="note note--warn at-note"><b>${plural(fix, 'forgotten clock-out')}.</b> Those shifts count as 0 hours until they are fixed in Attendance → Timesheets.</div>` : ''}
      <div class="grid g4 sl-kpis">${k('Net to pay', money(t.net), v.status === 'approved' ? `${money(t.paid)} paid · ${plural(t.unpaid, 'person', 'people')} left` : v.status === 'paid' ? 'Everyone is paid' : plural(t.people, 'person', 'people'), 'sl-kpi--main')}
        ${k('Earnings', money(t.gross), 'Salaries, hours, overtime, allowances, bonuses')}${k('Deductions', money(t.less), 'Absences, lateness, advances, insurance')}${k('What it costs the café', money(t.cost), t.employer ? `With ${money(t.employer)} of the café's insurance share` : 'Earnings, before deductions')}</div>
      <div class="sl-acts">${v.status === 'open' ? `<button class="btn js-approve" type="button">Approve ${esc(monthName(month))}</button>` : ''}
        ${v.status === 'approved' ? '<button class="btn js-payall" type="button">Mark everyone paid</button>' : ''}
        ${v.status !== 'open' && !v.slips.some(s => s.paid) ? '<button class="btn btn--ghost js-reopen" type="button">Reopen</button>' : ''}
        <a class="btn btn--ghost" href="/api/admin/salaries?month=${month}&csv=1">Download CSV</a>
        ${v.status !== 'open' ? `<span class="hint">Approved by ${esc(v.approvedBy)} · ${esc(cairoStamp(v.approvedAt))}</span>` : ''}</div>
      <div class="scroll"><table class="tbl sl-tbl"><thead><tr><th>Person</th><th class="hide-s">Pay</th><th class="r hide-s">Hours</th><th class="r hide-s">Earnings</th><th class="r hide-s">Deductions</th><th class="r">Net</th><th>State</th></tr></thead><tbody>
      ${v.slips.map(s => `<tr class="go" data-slip="${esc(s.uid)}" tabindex="0"><td><div class="who who--row"><i class="av">${esc(initials(s.name))}</i><span><b>${esc(s.name)}</b><small>${esc(s.title || (s.type === 'monthly' ? 'Monthly' : 'By the hour'))}</small></span></div></td>
        <td class="hide-s num">${esc(s.type === 'monthly' ? money(s.rate) + ' a month' : money(s.rate) + ' an hour')}</td><td class="r num hide-s">${hrs(s.info.minutes)}${s.info.absent ? `<small>${plural(s.info.absent, 'day')} absent</small>` : ''}</td>
        <td class="r num hide-s">${money(s.gross)}</td><td class="r num hide-s">${s.less ? '−' + money(s.less) : '<span class="hint">0</span>'}</td><td class="r num"><b>${money(s.net)}</b>${s.short ? `<small class="sl-short">${money(s.short)} short</small>` : ''}</td>
        <td>${s.paid ? `<span class="pill pill--good">Paid</span><small>${esc(D.methods[s.paid.method] || '')}</small>` : v.status === 'open' ? '<span class="pill pill--mute">Estimate</span>' : '<span class="pill pill--warn">To pay</span>'}</td></tr>`).join('')}
      </tbody><tfoot><tr><td><b>Everyone</b></td><td class="hide-s"></td><td class="r num hide-s">${hrs(v.slips.reduce((n, s) => n + s.info.minutes, 0))}</td><td class="r num hide-s">${money(t.gross)}</td><td class="r num hide-s">−${money(t.less)}</td><td class="r num"><b>${money(t.net)}</b></td><td></td></tr></tfoot></table></div>`;
  }
  const lineHtml = (l, sign, canRm) => `<li><span><b>${esc(l.label)}</b>${l.note ? `<small>${esc(l.note)}</small>` : ''}</span><em class="num">${sign}${money(l.amount)}</em>${canRm && l.id && (l.k === 'bonus' || l.k === 'penalty') ? `<button class="icon sl-rm" type="button" data-rm="${esc(l.id)}" aria-label="Remove"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg></button>` : ''}</li>`;
  function slip(uid) {
    openUid = uid;
    const v = D.view, s = v.slips.find(x => x.uid === uid); if (!s) return;
    const open = v.status === 'open', i = s.info;
    const p = drawer(`<div class="drawer__h"><div class="who"><i class="av">${esc(initials(s.name))}</i><div><h2>${esc(s.name)}</h2><p>${esc(monthName(month))} · ${esc(s.title || (s.type === 'monthly' ? 'Monthly' : 'By the hour'))}</p></div></div><button class="icon js-x" type="button" aria-label="Close"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg></button></div>
      <div class="drawer__b">
        <div class="sl-net"><span class="lbl">Net to pay</span><b class="num">${money(s.net)} <small>EGP</small></b><small>${s.paid ? `Paid ${esc(s.paid.day)} by ${esc(D.methods[s.paid.method] || '')}${s.paid.ref ? ' · ' + esc(s.paid.ref) : ''} · ${esc(s.paid.by)}` : open ? 'Estimate: the month is open' : 'Approved, not paid yet'}</small></div>
        <div class="at-mini"><div><span class="lbl">Hours</span><b class="num">${hrs(i.minutes)}</b></div><div><span class="lbl">Overtime</span><b class="num">${hrs(i.over)}</b></div><div><span class="lbl">Absent</span><b class="num">${i.absent}</b></div><div><span class="lbl">Late</span><b class="num">${i.late}<small> · ${i.lateMin} min</small></b></div></div>
        ${i.missing ? `<div class="note note--warn"><b>${plural(i.missing, 'forgotten clock-out')}</b> counted as 0 hours.</div>` : ''}
        <section><h3 class="lbl">Earnings</h3><ul class="sl-lines">${s.earnings.map(l => lineHtml(l, '', open)).join('')}<li class="sl-sum"><span><b>Total earnings</b></span><em class="num">${money(s.gross)}</em></li></ul></section>
        <section><h3 class="lbl">Deductions</h3><ul class="sl-lines">${s.deductions.length ? s.deductions.map(l => lineHtml(l, '−', open)).join('') : '<li><span class="hint">None</span></li>'}<li class="sl-sum"><span><b>Total deductions</b></span><em class="num">−${money(s.less)}</em></li></ul></section>
        ${s.employer ? `<p class="hint">The café also pays ${egp(s.employer)} of social insurance for ${esc(s.name.split(' ')[0])}.</p>` : ''}
        ${open ? `<hr><form class="sl-add js-add"><h3 class="lbl">Add to this month</h3><div class="seg js-kind"><button type="button" data-k="bonus" class="is-on">Bonus</button><button type="button" data-k="penalty">Deduction</button></div>
          <div class="at-add__g at-add__g--2"><div class="at-unit"><input class="input num js-a-amt" type="number" min="1" step="any" placeholder="Amount" aria-label="Amount" required><i>EGP</i></div><input class="input js-a-note" maxlength="120" placeholder="What for, e.g. “Best barista of the month”" aria-label="What for" required></div>
          <button class="btn btn--ghost btn--sm" type="submit">Add</button></form>` : ''}
      </div>
      <div class="drawer__f"><button class="btn btn--ghost js-print" type="button">Print payslip</button>${!open ? (s.paid ? '<button class="btn btn--ghost js-unpay" type="button">Mark unpaid</button>' : '<button class="btn js-pay" type="button">Mark paid</button>') : ''}</div>`);
    let kind = 'bonus';
    p.onclick = async e => {
      if (e.target.closest('.js-x')) return closeDrawer();
      const k = e.target.closest('[data-k]'); if (k) { kind = k.dataset.k; $$('[data-k]', p).forEach(b => b.classList.toggle('is-on', b === k)); return; }
      const rm = e.target.closest('[data-rm]'); if (rm) { try { await send({ entry: { id: rm.dataset.rm, remove: true } }, 'Removed'); slip(uid); } catch (x) { oops(x); } return; }
      if (e.target.closest('.js-print')) return printSlip(s);
      if (e.target.closest('.js-pay')) return payForm(uid);
      if (e.target.closest('.js-unpay')) { if (await ask('Mark unpaid?', `${esc(s.name)}'s payslip goes back to “to pay”.`, 'Mark unpaid', true)) { try { await send({ run: { month, unpay: true, uid } }, 'Marked unpaid'); slip(uid); } catch (x) { oops(x); } } }
    };
    const f = $('.js-add', p);
    if (f) f.onsubmit = async e => { e.preventDefault(); try { await send({ entry: { uid, month, kind, amount: $('.js-a-amt', p).value, note: $('.js-a-note', p).value } }, kind === 'bonus' ? 'Bonus added' : 'Deduction added'); slip(uid); } catch (x) { oops(x); } };
    RA.onDrawerClose = () => { openUid = null; };
  }
  function payForm(uid) {
    const v = D.view, s = uid && v.slips.find(x => x.uid === uid), left = v.slips.filter(x => !x.paid);
    const b = modal(`<h2>${s ? `Pay ${esc(s.name)}` : `Pay everyone for ${esc(monthName(month))}`}</h2><p>${s ? `<b>${egp(s.net)}</b>` : `${plural(left.length, 'person', 'people')}, <b>${egp(left.reduce((n, x) => n + x.net, 0))}</b>`}. ${s ? '' : 'Each person is marked paid the way their pay is set, unless you choose one way for all.'}</p>
      <div class="modal__body"><div class="at-add__g at-add__g--2"><label class="field"><span>Paid on</span><input class="input js-p-day" type="date" value="${esc(D.today)}" max="${esc(D.today)}"></label>
        <label class="field"><span>Paid by</span><select class="select js-p-m">${s ? '' : '<option value="">As set for each person</option>'}${Object.entries(D.methods).map(([k, n]) => `<option value="${k}"${s && s.method === k ? ' selected' : ''}>${esc(n)}</option>`).join('')}</select></label></div>
        <label class="field"><span>Reference <small>(optional)</small></span><input class="input js-p-ref" maxlength="60" placeholder="Transfer number, receipt…"></label></div>
      <div class="modal__f"><button class="btn btn--ghost js-p-x" type="button">Cancel</button><button class="btn js-p-go" type="button">Mark paid</button></div>`);
    b.onclick = async e => {
      if (e.target.closest('.js-p-x')) return closeModal();
      if (!e.target.closest('.js-p-go')) return;
      try { await send({ run: { month, pay: true, uid: uid || undefined, day: $('.js-p-day', b).value, method: $('.js-p-m', b).value, ref: $('.js-p-ref', b).value } }, 'Marked paid'); closeModal(); if (openUid) slip(openUid); } catch (x) { oops(x); }
    };
  }
  function reopen() {
    const b = modal(`<h2>Reopen ${esc(monthName(month))}?</h2><p>The payslips are worked out live again from Attendance, so they can change. Approve the month again when it is right.</p>
      <div class="modal__body"><label class="field"><span>Why</span><input class="input js-r-why" maxlength="120" placeholder="Kept with the record"></label></div>
      <div class="modal__f"><button class="btn btn--ghost js-r-x" type="button">Cancel</button><button class="btn js-r-go" type="button">Reopen</button></div>`);
    b.onclick = async e => {
      if (e.target.closest('.js-r-x')) return closeModal();
      if (!e.target.closest('.js-r-go')) return;
      try { await send({ run: { month, reopen: true, reason: $('.js-r-why', b).value } }, 'Reopened'); closeModal(); } catch (x) { oops(x); }
    };
  }
  /* one payslip on paper: the page prints only this */
  function printSlip(s) {
    $$('.print-sheet').forEach(n => n.remove());
    const el = document.createElement('div'); el.className = 'print-sheet sl-print';
    const rows = (list, sign) => list.map(l => `<tr><td>${esc(l.label)}${l.note ? `<small>${esc(l.note)}</small>` : ''}</td><td class="r">${sign}${money(l.amount)}</td></tr>`).join('');
    el.innerHTML = `<header><div><b>REFILL</b><span>Specialty coffee &amp; bakehouse · El Shorouk</span></div><div class="r"><b>Payslip</b><span>${esc(monthName(month))}</span></div></header>
      <div class="sl-print__who"><div><span>Name</span><b>${esc(s.name)}</b></div><div><span>Job</span><b>${esc(s.title || '–')}</b></div><div><span>Pay</span><b>${esc(s.type === 'monthly' ? money(s.rate) + ' EGP a month' : money(s.rate) + ' EGP an hour')}</b></div>
        <div><span>Hours</span><b>${hrs(s.info.minutes)}</b></div><div><span>Overtime</span><b>${hrs(s.info.over)} h</b></div><div><span>Absent days</span><b>${s.info.absent}</b></div></div>
      <table><thead><tr><th>Earnings</th><th class="r">EGP</th></tr></thead><tbody>${rows(s.earnings, '')}</tbody><tfoot><tr><td>Total earnings</td><td class="r">${money(s.gross)}</td></tr></tfoot></table>
      <table><thead><tr><th>Deductions</th><th class="r">EGP</th></tr></thead><tbody>${rows(s.deductions, '−') || '<tr><td>None</td><td></td></tr>'}</tbody><tfoot><tr><td>Total deductions</td><td class="r">−${money(s.less)}</td></tr></tfoot></table>
      <div class="sl-print__net"><span>Net to pay</span><b>${money(s.net)} EGP</b></div>
      <p>${s.paid ? `Paid on ${esc(s.paid.day)} by ${esc(D.methods[s.paid.method] || '')}${s.paid.ref ? ' · ' + esc(s.paid.ref) : ''}.` : D.view.status === 'open' ? 'Estimate: this month is not approved yet.' : 'Approved, not paid yet.'}</p>
      <footer><div>Employee's signature</div><div>For REFILL</div></footer>`;
    document.body.appendChild(el); document.body.classList.add('printing');
    const done = () => { document.body.classList.remove('printing'); el.remove(); window.removeEventListener('afterprint', done); };
    window.addEventListener('afterprint', done);
    setTimeout(() => { try { window.print(); } catch (e) { done(); } }, 60);
  }

  /* ---------- people ---------- */
  function peopleHtml() {
    return `<p class="hint at-sub">Monthly: a fixed salary, with absences${D.settings.lateness ? ' and lateness' : ''} taken off at the day's or hour's rate. By the hour: the hours clocked in Attendance. Overtime is paid at ×${D.settings.otRate} for both (set in Attendance → Setup).</p>
      <div class="scroll"><table class="tbl sl-tbl"><thead><tr><th>Person</th><th>Pay</th><th class="hide-s">Allowances</th><th class="hide-s">Insured on</th><th class="hide-s">Paid by</th></tr></thead><tbody>
      ${D.people.map(u => { const p = D.profiles[u.id]; return `<tr class="go" data-prof="${esc(u.id)}" tabindex="0"><td><div class="who who--row"><i class="av">${esc(initials(u.name))}</i><span><b>${esc(u.name)}</b><small>${esc((p && p.title) || RA.ROLE[u.role] || u.role)}</small></span></div></td>
        <td>${p ? `<b class="num">${esc(payText(p))}</b><small>${p.type === 'monthly' ? 'Monthly' : 'By the hour'}${p.start ? ' · since ' + esc(p.start) : ''}</small>` : '<button class="btn btn--ghost btn--sm" type="button">Set pay</button>'}</td>
        <td class="hide-s num">${p && p.allowances.length ? esc(p.allowances.map(a => `${a.name} ${money(a.amount)}`).join(' · ')) : '<span class="hint">–</span>'}</td>
        <td class="hide-s num">${p && p.insured ? money(p.insured) : '<span class="hint">–</span>'}</td><td class="hide-s">${p ? esc(D.methods[p.method] || '') + (p.account ? `<small>${esc(p.account)}</small>` : '') : ''}</td></tr>`; }).join('')}
      </tbody></table></div>`;
  }
  function profileForm(uid) {
    const u = D.people.find(x => x.id === uid), p = D.profiles[uid] || { type: 'monthly', monthly: '', hour: '', allowances: [], insured: '', method: 'cash', account: '', title: '', start: '' };
    let type = p.type;
    const allow = (a, i) => `<div class="sl-al" data-i="${i}"><input class="input js-al-n" maxlength="30" placeholder="Transport" value="${esc(a.name || '')}" aria-label="Allowance name"><div class="at-unit"><input class="input num js-al-a" type="number" min="0" step="any" value="${a.amount || ''}" aria-label="Amount"><i>EGP</i></div><button class="icon js-al-x" type="button" aria-label="Remove"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg></button></div>`;
    const b = modal(`<h2>${esc(u.name)}’s pay</h2><p>Changes count from the open month on. Approved months keep what they had.</p>
      <div class="modal__body">
        <div class="seg js-type"><button type="button" data-t="monthly" class="${type === 'monthly' ? 'is-on' : ''}">Monthly salary</button><button type="button" data-t="hourly" class="${type === 'hourly' ? 'is-on' : ''}">By the hour</button></div>
        <div class="at-add__g at-add__g--2"><label class="field js-f-monthly"${type === 'monthly' ? '' : ' hidden'}><span>Salary a month</span><div class="at-unit"><input class="input num js-p-monthly" type="number" min="0" step="any" value="${p.monthly || ''}" placeholder="8000"><i>EGP</i></div></label>
          <label class="field js-f-hourly"${type === 'hourly' ? '' : ' hidden'}><span>Pay per hour</span><div class="at-unit"><input class="input num js-p-hour" type="number" min="0" step="any" value="${p.hour || ''}" placeholder="45"><i>EGP</i></div></label>
          <label class="field"><span>Job</span><input class="input js-p-title" maxlength="40" value="${esc(p.title || '')}" placeholder="Barista"></label></div>
        <div class="field"><span>Monthly allowances</span><div class="sl-als js-als">${(p.allowances.length ? p.allowances : []).map(allow).join('')}</div><button class="link js-al-add" type="button">Add an allowance</button></div>
        <div class="at-add__g at-add__g--2"><label class="field"><span>Started on</span><input class="input js-p-start" type="date" value="${esc(p.start || '')}"><small>A first month started part-way is paid for the days from this date.</small></label>
          <label class="field"><span>Insured on</span><div class="at-unit"><input class="input num js-p-ins" type="number" min="0" step="any" value="${p.insured || ''}" placeholder="0"><i>EGP</i></div><small>${D.settings.insurance.on ? `${D.settings.insurance.employee}% is taken off each month.` : 'Social insurance is off in Settings.'}</small></label></div>
        <div class="at-add__g at-add__g--2"><label class="field"><span>Paid by</span><select class="select js-p-method">${Object.entries(D.methods).map(([k, n]) => `<option value="${k}"${p.method === k ? ' selected' : ''}>${esc(n)}</option>`).join('')}</select></label>
          <label class="field"><span>Account <small>(optional)</small></span><input class="input js-p-acc" maxlength="60" value="${esc(p.account || '')}" placeholder="Bank account, wallet or InstaPay number"></label></div>
      </div>
      <div class="modal__f"><button class="btn btn--ghost js-p-x" type="button">Cancel</button><button class="btn js-p-go" type="button">Save</button></div>`);
    b.onclick = async e => {
      const t = e.target.closest('[data-t]'); if (t) { type = t.dataset.t; $$('[data-t]', b).forEach(x => x.classList.toggle('is-on', x === t)); $('.js-f-monthly', b).hidden = type !== 'monthly'; $('.js-f-hourly', b).hidden = type !== 'hourly'; return; }
      if (e.target.closest('.js-al-add')) { const box = $('.js-als', b); if (box.children.length < 6) { box.insertAdjacentHTML('beforeend', allow({}, box.children.length)); $('.sl-al:last-child .js-al-n', b).focus(); } return; }
      const x = e.target.closest('.js-al-x'); if (x) { x.closest('.sl-al').remove(); return; }
      if (e.target.closest('.js-p-x')) return closeModal();
      if (!e.target.closest('.js-p-go')) return;
      const allowances = $$('.sl-al', b).map(r => ({ name: $('.js-al-n', r).value, amount: $('.js-al-a', r).value })).filter(a => a.name || a.amount);
      try { await send({ profile: { uid, type, monthly: $('.js-p-monthly', b).value, hour: $('.js-p-hour', b).value, title: $('.js-p-title', b).value, allowances, start: $('.js-p-start', b).value, insured: $('.js-p-ins', b).value, method: $('.js-p-method', b).value, account: $('.js-p-acc', b).value } }, 'Saved'); closeModal(); } catch (x2) { oops(x2); }
    };
  }

  /* ---------- advances ---------- */
  function advHtml() {
    const list = D.advances;
    return `<div class="sl-acts"><button class="btn js-newadv" type="button">Give an advance</button><span class="hint">Money given ahead of payday, taken back from the next salaries in equal parts.</span></div>
      ${list.length ? `<div class="scroll"><table class="tbl sl-tbl"><thead><tr><th>Person</th><th class="r">Given</th><th class="r hide-s">Each month</th><th class="r hide-s">Taken back</th><th class="r">Still owed</th><th></th></tr></thead><tbody>
      ${list.map(a => `<tr class="${a.left > 0 ? '' : 'is-off'}"><td><b>${esc(a.name)}</b><small>${esc(a.given)}${a.note ? ' · ' + esc(a.note) : ''}</small></td><td class="r num">${money(a.amount)}<small>${plural(a.months, 'month')} from ${esc(monthName(a.start))}</small></td>
        <td class="r num hide-s">${money(a.instalment)}</td><td class="r num hide-s">${money(a.repaid)}</td><td class="r num"><b>${money(a.left)}</b>${a.cancelled ? `<small>Closed: ${esc(a.cancelled.reason)}</small>` : a.left <= 0 ? '<small>Paid back</small>' : ''}</td>
        <td class="r">${a.left > 0 ? `<button class="btn btn--ghost btn--sm" type="button" data-cancel-adv="${esc(a.id)}">Close</button>` : ''}</td></tr>`).join('')}</tbody></table></div>` : '<p class="empty"><b>No advances</b>When someone needs money before payday, give it here: it is taken back from their next salaries by itself, and shows on each payslip.</p>'}`;
  }
  function advForm() {
    const next = D.today.slice(0, 7);
    const b = modal(`<h2>Give an advance</h2><p>It is taken back from the salaries in equal parts, starting with the month you choose.</p>
      <div class="modal__body"><label class="field"><span>Person</span><select class="select js-v-who">${D.people.filter(u => D.profiles[u.id]).map(u => `<option value="${esc(u.id)}">${esc(u.name)}</option>`).join('')}</select><small>Only people with pay set can get an advance.</small></label>
        <div class="at-add__g at-add__g--2"><label class="field"><span>Amount</span><div class="at-unit"><input class="input num js-v-amt" type="number" min="1" step="any" placeholder="2000"><i>EGP</i></div></label>
          <label class="field"><span>Paid back over</span><select class="select js-v-months">${[1, 2, 3, 4, 5, 6, 9, 12].map(n => `<option value="${n}">${plural(n, 'month')}</option>`).join('')}</select></label></div>
        <div class="at-add__g at-add__g--2"><label class="field"><span>Given on</span><input class="input js-v-day" type="date" value="${esc(D.today)}" max="${esc(D.today)}"></label>
          <label class="field"><span>First taken back in</span><select class="select js-v-start">${[0, 1, 2].map(n => shift(next, n)).map(m => `<option value="${m}">${esc(monthName(m))}</option>`).join('')}</select></label></div>
        <label class="field"><span>Note <small>(optional)</small></span><input class="input js-v-note" maxlength="120" placeholder="What it is for"></label></div>
      <div class="modal__f"><button class="btn btn--ghost js-v-x" type="button">Cancel</button><button class="btn js-v-go" type="button">Give it</button></div>`);
    b.onclick = async e => {
      if (e.target.closest('.js-v-x')) return closeModal();
      if (!e.target.closest('.js-v-go')) return;
      try { await send({ advance: { uid: $('.js-v-who', b).value, amount: $('.js-v-amt', b).value, months: $('.js-v-months', b).value, given: $('.js-v-day', b).value, start: $('.js-v-start', b).value, note: $('.js-v-note', b).value } }, 'Advance saved'); closeModal(); } catch (x) { oops(x); }
    };
  }
  function cancelAdv(id) {
    const a = D.advances.find(x => x.id === id); if (!a) return;
    const b = modal(`<h2>Close this advance?</h2><p>${esc(a.name)} still owes <b>${egp(a.left)}</b>. Closing it stops taking it back from the salaries.</p>
      <div class="modal__body"><label class="field"><span>Why</span><input class="input js-c-why" maxlength="120" placeholder="Paid back in cash, forgiven…"></label></div>
      <div class="modal__f"><button class="btn btn--ghost js-c-x" type="button">Cancel</button><button class="btn js-c-go" type="button">Close it</button></div>`);
    b.onclick = async e => {
      if (e.target.closest('.js-c-x')) return closeModal();
      if (!e.target.closest('.js-c-go')) return;
      try { await send({ advance: { id, cancel: true, reason: $('.js-c-why', b).value } }, 'Closed'); closeModal(); } catch (x) { oops(x); }
    };
  }

  /* ---------- settings ---------- */
  function setupHtml() {
    const s = D.settings;
    return `<form class="at-set js-sl-set">
      <section class="at-set__sec"><h3>Monthly salaries</h3>
        <div class="at-set__row">${SW('js-s-abs', s.absences, 'Take absent days off the salary')}</div>
        <div class="at-set__row">${SW('js-s-late', s.lateness, 'Take minutes late and left early off the salary')}</div>
        <p class="hint">Only for planned shifts in Attendance → Schedule, after the minutes of grace. People paid by the hour are only paid for the hours they clock.</p>
        <div class="at-set__g"><label class="field"><span>A day is the salary ÷</span><div class="at-unit"><input class="input num js-s-dpm" type="number" min="20" max="31" value="${s.daysPerMonth}"><i>days</i></div><small>30 is the usual in Egypt.</small></label>
          <label class="field"><span>An hour is a day ÷</span><div class="at-unit"><input class="input num js-s-hpd" type="number" min="4" max="12" value="${s.hoursPerDay}"><i>hours</i></div><small>Used for overtime and lateness.</small></label></div></section>
      <section class="at-set__sec"><h3>Social insurance</h3>
        <div class="at-set__row">${SW('js-s-ins', s.insurance.on, 'Take the employee’s share off each month')}</div>
        <div class="at-set__g"><label class="field"><span>Employee’s share</span><div class="at-unit"><input class="input num js-s-ee" type="number" min="0" max="50" step="0.25" value="${s.insurance.employee}"><i>%</i></div><small>11% under the 2019 Social Insurance Law. Set each person's insured wage in People.</small></label>
          <label class="field"><span>Café’s share</span><div class="at-unit"><input class="input num js-s-er" type="number" min="0" max="50" step="0.25" value="${s.insurance.employer}"><i>%</i></div><small>18.75%: shown as a cost, not taken off.</small></label></div>
        <p class="hint">Income tax is not worked out here: add it as a deduction on the payslip if you take it at source. Check the rates with your accountant.</p></section>
      <section class="at-set__sec"><h3>Overtime</h3><p class="hint">Paid at ×${s.otRate} of the hour, for minutes past the planned shift. Change it in <a href="#attendance/setup">Attendance → Setup</a>.</p></section>
      <div class="at-set__go"><button class="btn" type="submit">Save</button></div></form>`;
  }
  function bindSetup() {
    $('.js-sl-set').onsubmit = async e => {
      e.preventDefault();
      try { await send({ settings: { absences: $('.js-s-abs').checked, lateness: $('.js-s-late').checked, daysPerMonth: $('.js-s-dpm').value, hoursPerDay: $('.js-s-hpd').value, insurance: { on: $('.js-s-ins').checked, employee: $('.js-s-ee').value, employer: $('.js-s-er').value } } }, 'Saved'); } catch (x) { oops(x); }
    };
  }
})();
