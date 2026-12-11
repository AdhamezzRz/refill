/* REFILL · /admin → Import: bring in the menu, customers, stock, suppliers, recipes, gift cards, coupons or pay from an
   Excel (.xlsx) or CSV file. The file is read and every row checked on the server (imports.js); nothing changes until
   the person presses Import. */
(function () {
  'use strict';
  const RA = window.RA, { $, esc, api, toast, oops, ask, plural } = RA;
  const view = $('.js-view');
  const AR = () => window.REFILL_LANG === 'ar';
  let K = null;          // { kinds, max, sections }
  let F = null;          // the file as the server read it, with the check: { file, need, results, count, applied }
  let st = { mode: 'both', opts: { section: '', hideNew: true }, filter: 'all', shown: 200, kindChosen: false, busy: false };

  const PAGE = { menu: ['menu', 'Open the menu'], customers: ['customers', 'Open Customers'], stock: ['stock', 'Open Inventory'], suppliers: ['stock', 'Open Inventory'], recipes: ['stock', 'Open Inventory'],
    gifts: ['shifts', 'Open the gift cards'], coupons: ['offers', 'Open Offers'], pay: ['salaries', 'Open Salaries'] };
  const ACT = { new: ['New', 'good'], update: ['Changes', 'warn'], same: ['No change', 'mute'], skip: ['Skipped', 'mute'], bad: ['Problem', 'bad'] };
  const WARN = {
    menu: 'The website shows the new menu right away. Menu → History can put the earlier menu back.',
    customers: 'New customers are added; the ones already here get the details in the file. Nothing is deleted.',
    stock: 'Items are added or changed. Where the file says what is on hand, the stock is set to that number and the change shows in the stock history.',
    suppliers: 'Suppliers are added or changed. Nothing is deleted.',
    recipes: 'Each menu item in the file gets exactly the recipe in the file. Costs and stock use it from the next order.',
    gifts: 'New gift cards can be spent at the till straight away. A balance in the file replaces the balance on the card.',
    coupons: 'New coupons work at checkout straight away, unless the file switches them off.',
    pay: 'Pay is changed for the people in the file. Payslips of approved months stay as they are.',
  };
  const kindOf = id => K.kinds.find(k => k.id === id);
  const label = f => AR() ? f.ar : f.label;
  const tpl = (id, fmt, data) => `/api/admin/import?template=${id}${fmt === 'csv' ? '&format=csv' : ''}${data ? '&data=1' : ''}${AR() ? '&lang=ar' : ''}`;

  RA.views.import = async function () {
    if (!view.querySelector('.js-impage')) view.innerHTML = '<div class="skel"></div><div class="skel" style="margin-top:16px;height:260px"></div>';
    try { K = await api('import'); if (RA.is('import')) paint(); } catch (e) { oops(e); }
  };

  function paint() {
    view.innerHTML = `<div class="js-impage im">
      <header class="head"><div><h1>Import</h1><p>Bring in data from an Excel (.xlsx) or CSV file: your menu and prices, customers, stock, recipes, gift cards, coupons and pay.</p></div>
        <div class="head__r">${F ? '<button class="btn btn--ghost btn--sm js-again" type="button">Choose another file</button>' : ''}</div></header>
      ${F ? fileHtml() : startHtml()}</div>`;
    wire();
  }

  /* ---------- before a file ---------- */
  function startHtml() {
    return `<section class="card im-drop js-drop"><div class="card__b">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 15V4M7.5 8.5 12 4l4.5 4.5M5 14v4a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-4"/></svg>
        <b>Drop an Excel or CSV file here</b>
        <p>or</p>
        <label class="btn"><input class="js-file" type="file" accept=".xlsx,.xlsm,.csv,.txt,.tsv,.xls,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv" hidden>Choose a file</label>
        <p class="hint">Up to ${K.max.toLocaleString('en-US')} rows. You see what each row will do before anything changes. Nothing is ever deleted, and an empty cell leaves what is there as it is.</p>
      </div></section>
      <section class="card"><div class="card__h"><h2>What you can import</h2></div><div class="card__b"><div class="im-kinds">
        ${K.kinds.map(k => `<div class="im-kind"><div><b>${esc(AR() ? kindTitle(k) : k.title)}</b><p>${esc(k.desc)}</p>
          <p class="im-cols">${k.fields.map(f => `<span${f.need ? ' class="need"' : ''}>${esc(label(f))}</span>`).join('')}</p></div>
          <div class="im-dl"><span>Template</span><a href="${tpl(k.id, 'xlsx')}">Excel</a><a href="${tpl(k.id, 'csv')}">CSV</a>
            ${k.has ? `<span>What you have now (${k.has.toLocaleString('en-US')})</span><a href="${tpl(k.id, 'xlsx', 1)}">Excel</a><a href="${tpl(k.id, 'csv', 1)}">CSV</a>` : ''}</div></div>`).join('')}
      </div><p class="hint im-tip">The easiest way to change many things at once: download what you have now, change it in Excel, and import it back. Titles in Arabic work too, and so do the files other systems such as Foodics export.</p></div></section>`;
  }
  const KT = { menu: 'أصناف المنيو والأسعار', customers: 'العملاء', stock: 'أصناف المخزون', suppliers: 'الموردون', recipes: 'الوصفات', gifts: 'بطاقات الهدايا', coupons: 'الكوبونات', pay: 'أجور الفريق' };
  const kindTitle = k => KT[k.id] || k.title;

  async function choose(file) {
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) return toast('The file is larger than 10 MB. Split it into smaller files.', true);
    const zone = $('.js-drop'); if (zone) zone.classList.add('is-busy');
    try {
      const buf = new Uint8Array(await file.arrayBuffer()); let bin = '';
      for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode.apply(null, buf.subarray(i, i + 0x8000));
      st = { ...st, filter: 'all', shown: 200, kindChosen: false };
      F = await api('import', { file: btoa(bin), name: file.name });
      if (RA.is('import')) { paint(); scrollTo({ top: 0 }); }
    } catch (e) { oops(e); if (zone) zone.classList.remove('is-busy'); }
  }

  /* ---------- a file ---------- */
  function fileHtml() {
    const f = F.file, k = kindOf(f.kind), c = F.count, mapped = new Set(Object.values(f.map));
    const go = (c.new || 0) + (c.update || 0);
    const field = (lbl, inner) => `<label class="field"><span>${lbl}</span>${inner}</label>`;
    const sel = (cls, opts, val) => `<select class="select ${cls}">${opts.map(([v, t]) => `<option value="${esc(v)}"${String(v) === String(val) ? ' selected' : ''}>${esc(t)}</option>`).join('')}</select>`;
    const done = F.applied;
    return `
      ${done ? `<section class="card im-done"><div class="card__b"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>
          <div><b>${go ? `Imported: ${plural(c.new || 0, 'new', 'new')}, ${plural(c.update || 0, 'changed', 'changed')}` : 'Nothing needed changing'}</b>
          <p>${c.bad ? `${plural(c.bad, 'row was', 'rows were')} left out because of a problem: see them below, fix them in the file and import it again.` : 'Every row went in.'} It is in the activity log under Settings.</p></div>
          <div class="im-done__go"><a class="btn btn--sm" href="#${PAGE[f.kind][0]}">${PAGE[f.kind][1]}</a><button class="btn btn--ghost btn--sm js-again" type="button">Import another file</button></div></div></section>` : ''}
      <section class="card"><div class="card__h"><h2>1 · The file</h2><span class="im-name">${esc(f.name)}</span></div><div class="card__b">
        <div class="im-grid">
          ${field('This file has', sel('js-kind', K.kinds.map(x => [x.id, AR() ? kindTitle(x) : x.title]), f.kind) + (f.guessed && !st.kindChosen ? '<small>Guessed from the column titles. Change it if it is wrong.</small>' : ''))}
          ${f.sheets.length > 1 ? field('Sheet', sel('js-sheet', f.sheets.map((s, i) => [i, `${s.name} (${plural(Math.max(0, s.rows - 1), 'row')})`]), f.sheet)) : ''}
          ${field('The column titles are in', sel('js-header', f.titles.map((t, i) => [i, `Row ${i + 1}${t ? ': ' + t : ''}`]), f.header))}
          ${field('Rows that are here already', sel('js-mode', [['both', 'Add new ones and update the rest'], ['new', 'Only add new ones'], ['update', 'Only update the ones here']], st.mode))}
          ${f.kind === 'menu' ? field('New items without a section go in', sel('js-section', [['', 'Nowhere: they need a Section column']].concat(K.sections.map(s => [s.id, s.title])), st.opts.section)) +
            `<div class="set im-set"><div><b>New items start hidden</b><p>So you can add a photo and check them in Menu before customers see them.</p></div><div><label class="sw"><input type="checkbox" class="js-hide"${st.opts.hideNew ? ' checked' : ''}><i></i><span>${st.opts.hideNew ? 'On' : 'Off'}</span></label></div></div>` : ''}
        </div></div></section>
      <section class="card"><div class="card__h"><h2>2 · Columns</h2><span class="hint">${plural(f.rows, 'row')} under the titles</span></div><div class="card__b">
        ${F.need.length ? `<div class="note note--bad"><b>Choose the column for ${esc(F.need.map(key => label(k.fields.find(x => x.key === key))).join(' and '))}.</b> Every row needs it.</div>` : ''}
        ${f.cols.length ? `<div class="scroll"><table class="tbl im-map"><thead><tr><th>Column in the file</th><th>First values</th><th>Goes into</th></tr></thead><tbody>
          ${f.cols.map(col => `<tr class="${f.map[col.i] ? '' : 'is-off'}"><td><b>${esc(col.title || 'Column ' + (col.i + 1))}</b></td><td class="im-sample">${col.sample.length ? col.sample.map(s => `<span>${esc(s)}</span>`).join('') : '<span class="hint">empty</span>'}</td>
            <td><select class="select js-map" data-col="${col.i}"><option value="">Not imported</option>${k.fields.map(x => `<option value="${x.key}"${f.map[col.i] === x.key ? ' selected' : ''}${mapped.has(x.key) && f.map[col.i] !== x.key ? ' disabled' : ''}>${esc(label(x))}${x.need ? ' *' : ''}</option>`).join('')}</select>
            ${f.map[col.i] ? `<small>${esc(k.fields.find(x => x.key === f.map[col.i]).hint)}</small>` : ''}</td></tr>`).join('')}
        </tbody></table></div>` : '<p class="empty"><b>No columns</b>This sheet is empty.</p>'}
        ${k.fields.filter(x => !mapped.has(x.key)).length ? `<p class="hint im-left">Not in this file: ${esc(k.fields.filter(x => !mapped.has(x.key)).map(label).join(', '))}. ${done ? '' : 'They stay as they are.'}</p>` : ''}
      </div></section>
      ${resultsHtml()}
      ${!done && F.results.length ? `<div class="im-bar"><p>${go ? `<b>${plural(go, 'row', 'rows')} will be imported.</b>` : '<b>Nothing to import.</b>'} ${c.bad ? `${plural(c.bad, 'row has a problem and is', 'rows have a problem and are')} left out.` : ''}</p>
        <button class="btn js-apply" type="button"${go && !st.busy ? '' : ' disabled'}>${st.busy ? 'Importing…' : go ? `Import ${plural(go, 'row', 'rows')}` : 'Import'}</button></div>` : ''}`;
  }

  const COUNT = { new: n => plural(n, 'new', 'new'), update: n => plural(n, 'change'), same: n => plural(n, 'with no change', 'with no change'), skip: n => plural(n, 'skipped', 'skipped'), bad: n => plural(n, 'problem') };
  function resultsHtml() {
    const c = F.count, all = F.results;
    if (!all.length) return '';
    const segs = [['all', 'All', all.length], ['bad', 'Problems', c.bad], ['new', 'New', c.new], ['update', 'Changes', c.update], ['same', 'No change', c.same], ['skip', 'Skipped', c.skip]].filter(s => s[0] === 'all' || s[2]);
    if (!segs.some(s => s[0] === st.filter)) st.filter = 'all';
    const list = st.filter === 'all' ? all : all.filter(r => r.act === st.filter), show = list.slice(0, st.shown);
    return `<section class="card"><div class="card__h"><h2>3 · ${F.applied ? 'What happened' : 'What will happen'}</h2>${c.bad ? '<button class="link js-badcsv" type="button">Download the rows with a problem</button>' : ''}</div><div class="card__b">
      <div class="im-count">${[['new', c.new], ['update', c.update], ['same', c.same], ['skip', c.skip], ['bad', c.bad]].filter(x => x[1]).map(([a, n]) => `<span class="pill pill--${ACT[a][1]}">${COUNT[a](n)}</span>`).join('')}</div>
      <div class="seg js-filter">${segs.map(s => `<button type="button" data-f="${s[0]}" class="${st.filter === s[0] ? 'is-on' : ''}">${s[1]}<b>${s[2]}</b></button>`).join('')}</div>
      <div class="scroll"><table class="tbl im-res"><thead><tr><th>Row</th><th>Name</th><th></th><th>What happens</th></tr></thead><tbody>
        ${show.map(r => `<tr><td class="im-n">${r.n}</td><td><b>${esc(r.name || '—')}</b></td><td><span class="pill pill--${ACT[r.act][1]}">${ACT[r.act][0]}</span></td><td class="im-note${r.act === 'bad' ? ' is-bad' : ''}">${esc(r.note)}</td></tr>`).join('')}
      </tbody></table></div>
      ${list.length > show.length ? `<p class="im-more"><button class="btn btn--ghost btn--sm js-more" type="button">Show ${Math.min(200, list.length - show.length)} more</button> <span class="hint">${(list.length - show.length).toLocaleString('en-US')} not shown</span></p>` : ''}
    </div></section>`;
  }

  /* ---------- talking to the server ---------- */
  let seq = 0;
  async function check(extra) {
    const f = F.file, n = ++seq;
    const body = { id: f.id, sheet: f.sheet, header: f.header, kind: f.kind, map: f.map, mode: st.mode, opts: st.opts, ...extra };
    try { const r = await api('import', body); if (n !== seq || !RA.is('import')) return; F = r; paint(); }
    catch (e) { oops(e); if (/Choose it again/.test(e.message)) { F = null; paint(); } }
  }
  async function apply() {
    const f = F.file, k = kindOf(f.kind), go = (F.count.new || 0) + (F.count.update || 0);
    if (!await ask(`Import ${plural(go, 'row', 'rows')}?`, esc(WARN[f.kind] || '') + (F.count.bad ? ` ${esc(plural(F.count.bad, 'row with a problem is', 'rows with a problem are'))} left out.` : ''), 'Import')) return;
    st.busy = true; paint();
    try {
      const r = await api('import', { id: f.id, sheet: f.sheet, header: f.header, kind: f.kind, map: f.map, mode: st.mode, opts: st.opts, apply: 1 });
      F = r; st.busy = false; st.filter = r.count.bad ? 'bad' : 'all';
      toast(`Imported into ${AR() ? kindTitle(k) : k.title}`);
      K = await api('import').catch(() => K);
      if (RA.is('import')) { paint(); scrollTo({ top: 0, behavior: 'smooth' }); }
    } catch (e) { st.busy = false; oops(e); paint(); }
  }
  function badCsv() {
    const cell = v => { v = String(v == null ? '' : v); if (/^[=+\-@]/.test(v)) v = "'" + v; return /[",\n\r]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
    const rows = [['Row', 'Name', 'Problem'], ...F.results.filter(r => r.act === 'bad').map(r => [r.n, r.name, r.note])];
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(['﻿' + rows.map(r => r.map(cell).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' }));
    a.download = F.file.name.replace(/\.[^.]+$/, '') + ' - problems.csv'; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }

  function wire() {
    view.querySelectorAll('.js-again').forEach(b => { b.onclick = () => { if (F && !F.applied) api('import', { forget: F.file.id }).catch(() => {}); F = null; st.busy = false; paint(); scrollTo({ top: 0 }); }; });
    const inp = $('.js-file'); if (inp) inp.onchange = () => choose(inp.files[0]);
    const zone = $('.js-drop');
    if (zone) {
      zone.ondragover = e => { e.preventDefault(); zone.classList.add('is-over'); };
      zone.ondragleave = () => zone.classList.remove('is-over');
      zone.ondrop = e => { e.preventDefault(); zone.classList.remove('is-over'); choose(e.dataTransfer.files[0]); };
    }
    if (!F) return;
    const on = (sel, fn) => { const el = $(sel); if (el) el.onchange = () => fn(el); };
    on('.js-kind', el => { st.kindChosen = true; st.filter = 'all'; check({ kind: el.value, header: null, map: null, remap: true }); });
    on('.js-sheet', el => check({ sheet: +el.value, header: null, map: null, remap: true, kind: st.kindChosen ? F.file.kind : null }));
    on('.js-header', el => check({ header: +el.value, map: null, remap: true }));
    on('.js-mode', el => { st.mode = el.value; check(); });
    on('.js-section', el => { st.opts.section = el.value; check(); });
    on('.js-hide', el => { st.opts.hideNew = el.checked; check(); });
    view.querySelectorAll('.js-map').forEach(el => { el.onchange = () => { const map = { ...F.file.map }; if (el.value) map[el.dataset.col] = el.value; else delete map[el.dataset.col]; check({ map }); }; });
    const fl = $('.js-filter'); if (fl) fl.onclick = e => { const b = e.target.closest('[data-f]'); if (b) { st.filter = b.dataset.f; st.shown = 200; paint(); } };
    const more = $('.js-more'); if (more) more.onclick = () => { st.shown += 200; paint(); };
    const ap = $('.js-apply'); if (ap) ap.onclick = apply;
    const bc = $('.js-badcsv'); if (bc) bc.onclick = badCsv;
  }
})();
