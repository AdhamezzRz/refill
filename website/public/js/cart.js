/* REFILL — the order bag and checkout (menu page).
   Shows only when ordering is switched on (Kashier keys set and the menu has prices).
   The bag lives in localStorage; prices shown here are for display, the server recalculates everything. */
(function () {
  'use strict';
  var R = window.R, $ = R.$, $$ = R.$$, M = window.MENU, C = window.REFILL || {};
  var esc = function (s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;'); };
  var byId = {}, grpOf = {}; M.sections.forEach(function (s) { s.groups.forEach(function (g) { g.items.forEach(function (it) { byId[it.id] = it; grpOf[it.id] = g.id; }); }); });
  /* extras (an extra shot, a sauce, nuts): which ones are offered with an item, through its category or by name */
  var EXTRAS = M.extras || [], exById = {}; EXTRAS.forEach(function (x) { exById[x.id] = x; });
  function extrasFor(it) { return EXTRAS.filter(function (x) { return (x.groups || []).indexOf(grpOf[it.id]) > -1 || (x.items || []).indexOf(it.id) > -1; }); }
  function pickExtras(it, ids) { ids = ids || []; return extrasFor(it).filter(function (x) { return ids.indexOf(x.id) > -1; }); }

  function unitPrice(it, temp, opt) {
    if (it.options && it.options[opt] && it.options[opt][2] != null) return +it.options[opt][2];
    var p = it.price; if (p == null) return null;
    if (typeof p === 'object' && !Array.isArray(p)) return p[temp] != null ? +p[temp] : null;
    if (Array.isArray(p)) { for (var i = 0; i < p.length; i++) if (p[i] != null) return +p[i]; return null; }
    return +p;
  }
  function orderable(it) {
    if ((it.tags || []).indexOf('soon') > -1 || (it.tags || []).indexOf('out') > -1) return false;
    var temps = it.serve || [null], n = it.options ? it.options.length : 1;
    for (var t = 0; t < temps.length; t++) for (var o = 0; o < n; o++) if (unitPrice(it, temps[t], o) != null) return true;
    return false;
  }
  var cart = R.cart = { enabled: !!C.ordering, unitPrice: unitPrice, orderable: orderable, extrasFor: extrasFor };

  /* offers: happy hours, promotions and a coupon (made in /admin → Offers). The sum is offers-core.js, the file the server runs too.
     The clock is the server's, so a phone with the wrong time still sees the right prices. */
  var O = window.RefillOffers, RULES = C.offers || [], skew = (C.now || Date.now()) - Date.now(), secOf = {};
  M.sections.forEach(function (s) { s.groups.forEach(function (g) { g.items.forEach(function (it) { secOf[it.id] = s.id; }); }); });
  function cairoNow() {
    var p = {}; new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false })
      .formatToParts(new Date(Date.now() + skew)).forEach(function (x) { p[x.type] = x.value; });
    var day = p.year + '-' + p.month + '-' + p.day;
    return { day: day, minutes: (+p.hour % 24) * 60 + +p.minute, weekday: new Date(day + 'T12:00:00Z').getUTCDay() };
  }
  var ref = function (it) { return { id: it.id, sec: secOf[it.id], grp: grpOf[it.id] }; };
  cart.offer = function (it, base) { return O && base != null ? O.eventPrice(RULES, ref(it), +base, cairoNow(), 'online') : { base: base, rule: null }; };   // an item's happy-hour price, when one runs now
  cart.later = function (it) { return O ? O.blockedBy(RULES, ref(it), cairoNow(), 'online') : null; };                                                    // the rule that says "served only at these times", when it is not time
  cart.live = function () { var t = cairoNow(); return O ? RULES.filter(function (r) { return r.show !== false && r.mode !== 'only' && O.active(r, t, 'online'); }) : []; };
  cart.served = function (r) { return 'Served ' + O.whenText(r).replace(/^Every day/, 'every day'); };
  cart.gives = function (r) { return O.gives(r); };
  cart.stamp = function () { var t = cairoNow(); return RULES.map(function (r) { return r.id + (O && O.active(r, t, 'online') ? 1 : 0); }).join(''); };   // changes when an offer starts or ends
  if (!cart.enabled) return;
  document.body.classList.add('can-order');

  var KEY = 'refill-cart', lines = [];
  try { lines = JSON.parse(localStorage.getItem(KEY) || '[]').filter(function (l) { return byId[l.id] && l.qty > 0; }); } catch (e) { lines = []; }
  var keyOf = function (l) { return l.id + '|' + (l.opt || 0) + '|' + l.temp + ((l.extras || []).length ? '|' + l.extras.join(',') : ''); };
  lines.forEach(function (l) { l.extras = pickExtras(byId[l.id], l.extras).map(function (x) { return x.id; }); l.key = keyOf(l); });   // an extra taken off the menu leaves the bag
  function persist() { try { localStorage.setItem(KEY, JSON.stringify(lines)); } catch (e) { /* private mode */ } }
  function labelOf(l) {
    var it = byId[l.id], both = it.serve && it.serve.length > 1;
    return (l.temp === 'iced' && both ? 'Iced ' : '') + it.name + (it.options ? ' · ' + it.options[l.opt || 0][0] : '');
  }
  function extrasOf(l) { return pickExtras(byId[l.id], l.extras); }
  /* one unit without VAT (item + extras), and what it is charged: every part with VAT, rounded on its own */
  function lineUnit(l) { return (unitPrice(byId[l.id], l.temp, l.opt || 0) || 0) + extrasOf(l).reduce(function (s, x) { return s + x.price; }, 0); }
  function lineCharged(l) { return withVat(unitPrice(byId[l.id], l.temp, l.opt || 0) || 0) + extrasOf(l).reduce(function (s, x) { return s + withVat(x.price); }, 0); }
  /* menu prices are without VAT; the server charges each unit with VAT, rounded to a whole pound (same sum here) */
  var VAT = +M.vat || 0;
  function withVat(u) { return VAT ? Math.round(Math.round(u * 100) * (100 + VAT) / 10000) : u; }
  /* the whole sum: happy-hour prices, the best promotion, the coupon. The server does it again when you pay. */
  var coupon = null;
  function quote() {
    if (O) return O.price({ lines: lines.map(function (l) { return { id: l.id, sec: secOf[l.id], grp: grpOf[l.id], qty: l.qty, base: unitPrice(byId[l.id], l.temp, l.opt || 0) || 0, extras: extrasOf(l).map(function (x) { return x.price; }) }; }),
      rules: RULES, now: cairoNow(), channel: 'online', vat: VAT, coupon: coupon });
    var sub = lines.reduce(function (s, l) { return s + lineUnit(l) * l.qty; }, 0), tot = lines.reduce(function (s, l) { return s + lineCharged(l) * l.qty; }, 0);
    return { lines: lines.map(function (l) { return { base: unitPrice(byId[l.id], l.temp, l.opt || 0) || 0, was: null, blocked: null }; }), subtotal: sub, gross: tot, total: tot, discounts: [], discount: 0, couponNote: null };
  }
  function total() { return quote().total; }
  /* delivery (offered when /admin → Till → Setup says so): the area decides the fee and the smallest order. The server checks all of it again. */
  var DLV = C.delivery && C.delivery.zones && C.delivery.zones.length ? C.delivery : null, delivering = false, zoneId = '';
  function zone() { if (!delivering || !DLV) return null; return DLV.zones.filter(function (z) { return z.id === zoneId; })[0] || null; }
  function fee() { var z = zone(); return z ? +z.fee || 0 : 0; }
  function short(q) { var z = zone(); return z && z.min && q.total < z.min ? Math.round((z.min - q.total) * 100) / 100 : 0; }   // what is missing to reach the area's smallest order
  function count() { return lines.reduce(function (s, l) { return s + l.qty; }, 0); }
  var fmt = function (n) { return (Math.round(n * 100) / 100).toLocaleString('en-US') + ' EGP'; };

  cart.add = function (it, opt, temp, extras) {
    if (!orderable(it)) return;
    var late = cart.later(it); if (late) { toast(cart.served(late)); return; }
    temp = it.serve ? (it.serve.indexOf(temp) > -1 ? temp : it.serve[0]) : null; opt = opt || 0;
    if (unitPrice(it, temp, opt) == null) return;
    var nl = { id: it.id, opt: opt, temp: temp, qty: 1, extras: pickExtras(it, extras).map(function (x) { return x.id; }) }; nl.key = keyOf(nl);
    var l = lines.filter(function (x) { return x.key === nl.key; })[0];
    if (l) l.qty = Math.min(20, l.qty + 1); else lines.push(nl);
    persist(); paint();
    var b = $('.js-bag');
    if (window.gsap && !R.reduce) window.gsap.fromTo(b, { scale: 1.08 }, { scale: 1, duration: .6, ease: 'elastic.out(1, .5)' });
    toast('Added ' + labelOf(nl) + (nl.extras.length ? ' + ' + (nl.extras.length === 1 ? exById[nl.extras[0]].name.toLowerCase() : nl.extras.length + ' extras') : ''));
  };
  cart.clear = function () { lines = []; persist(); paint(); };

  var toastT = null;
  function toast(msg) {
    var t = $('.js-toast'); t.textContent = msg; t.classList.add('is-on');
    clearTimeout(toastT); toastT = setTimeout(function () { t.classList.remove('is-on'); }, 1800);
  }

  /* ---------- table mode: the order is brought to the table ---------- */
  var table = (new URLSearchParams(location.search).get('table') || '').replace(/\D/g, '').slice(0, 3);

  /* ---------- bag + checkout ---------- */
  var bag = $('.js-bag'), co = $('.js-co'), card = co && $('.co__card', co), pickup = 'asap', lastFocus = null, payText = 'Pay';
  function paint() {
    var n = count();
    bag.hidden = !n;
    $('.js-bag-count').textContent = n + (n === 1 ? ' item' : ' items');
    $('.js-bag-total').textContent = fmt(total());
    if (co.hidden) return;
    var q = quote(), late = false;
    $('.js-co-lines').innerHTML = lines.length ? lines.map(function (l, i) {
      var x = q.lines[i], ex = extrasOf(l), was = lineUnit(l), u = x.was != null ? Math.round((was - x.was + x.base) * 100) / 100 : was;
      if (x.blocked) late = true;
      return '<li><div><b>' + esc(labelOf(l)) + '</b>' + (ex.length ? '<span class="co__x">' + ex.map(function (e) { return '+ ' + esc(e.name); }).join(' · ') + '</span>' : '') +
        (x.blocked ? '<span class="co__late">' + esc(cart.served(x.blocked)) + '. Take it out to pay.</span>' : '<span>' + (x.was != null ? '<s>' + fmt(was) + '</s> ' + fmt(u) + ' · ' + esc(x.event) : fmt(u)) + '</span>') + '</div>' +
        '<div class="qty"><button type="button" data-q="-1" data-i="' + i + '" aria-label="One less">−</button><output>' + l.qty + '</output>' +
        '<button type="button" data-q="1" data-i="' + i + '" aria-label="One more">+</button></div></li>';
    }).join('') : '<li class="co__empty">Your bag is empty.</li>';
    var z = zone(), due = Math.round((q.total + fee()) * 100) / 100, less = short(q);
    $('.js-co-total').textContent = fmt(due);
    var tax = $('.js-co-tax');
    if (tax) {
      tax.hidden = !(VAT || q.discount || z) || !lines.length;
      $('.js-co-fee-row').hidden = !z; if (z) { $('.js-co-fee-k').textContent = 'Delivery · ' + z.name; $('.js-co-fee').textContent = z.fee ? fmt(z.fee) : 'Free'; }
      $('.js-co-sub').textContent = fmt(q.subtotal); $('.js-co-vat-row').hidden = !VAT; $('.js-co-vat').textContent = fmt(q.gross - q.subtotal); $('.js-co-vat-k').textContent = 'VAT ' + VAT + '%';
      $('.js-co-offs').innerHTML = q.discounts.map(function (d) { return '<p class="co__off"><span>' + esc(d.name) + '</span><span>− ' + fmt(d.amount) + '</span></p>'; }).join('');
    }
    var cc = $('.js-co-code');
    if (cc) {
      cc.hidden = !lines.length || !O;
      $('.js-code-on').hidden = !coupon; if (coupon) { $('.js-code-open').hidden = true; $('.js-code-row').hidden = true; $('.js-code-name').textContent = coupon.code; $('.js-code-msg').textContent = q.couponNote || ''; }
      else if ($('.js-code-row').hidden) $('.js-code-open').hidden = false;
    }
    var min = $('.js-dlv-min'); if (min) { min.hidden = !less || !lines.length; if (less) min.textContent = 'Delivery to ' + z.name + ' starts at ' + fmt(z.min) + '. Add ' + fmt(less) + ' more, or pick it up at the bar.'; }
    payText = lines.length && !(due > 0) ? 'Place the order · free' : 'Pay ' + fmt(due);
    $('.js-co-pay').textContent = payText;
    $('.js-co-pay').disabled = !lines.length || late || !!less;
  }
  function open() {
    lastFocus = document.activeElement; co.hidden = false; void co.offsetWidth; co.classList.add('is-open');
    document.body.style.overflow = 'hidden'; if (R.lenis) R.lenis.stop();
    $('.js-co-err').textContent = ''; paint(); card.scrollTop = 0;
    $('.co__close', co).focus({ preventScroll: true });
  }
  function close() {
    co.classList.remove('is-open'); document.body.style.overflow = ''; if (R.lenis) R.lenis.start();
    setTimeout(function () { if (!co.classList.contains('is-open')) co.hidden = true; }, 600);
    if (lastFocus) lastFocus.focus({ preventScroll: true });
  }
  bag.addEventListener('click', open);
  $$('.js-co-close', co).forEach(function (b) { b.addEventListener('click', close); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !co.hidden) close(); });
  $('.js-co-lines').addEventListener('click', function (e) {
    var b = e.target.closest('[data-q]'); if (!b) return;
    var l = lines[+b.getAttribute('data-i')]; if (!l) return;
    l.qty = Math.max(0, Math.min(20, l.qty + +b.getAttribute('data-q')));
    lines = lines.filter(function (x) { return x.qty > 0; }); persist(); paint();
  });

  /* pick up or delivery */
  var how = $('.js-co-how'), dlv = $('.js-co-dlv'), zsel = dlv && $('.js-dlv-zone', dlv), DKEY = 'refill-delivery';
  function zonesUi() {
    if (!zsel) return;
    var on = !!DLV && !table; how.hidden = !on; $('.js-co-kicker').textContent = on ? 'Order ahead · pick up or delivery' : 'Order ahead · pick up at the bar';
    if (!on) { delivering = false; }
    else {
      if (!DLV.zones.some(function (z) { return z.id === zoneId; })) zoneId = DLV.zones.length === 1 ? DLV.zones[0].id : '';
      zsel.innerHTML = (DLV.zones.length > 1 ? '<option value="">Choose your area</option>' : '') + DLV.zones.map(function (z) {
        return '<option value="' + esc(z.id) + '"' + (z.id === zoneId ? ' selected' : '') + '>' + esc(z.name) + ' · ' + (z.fee ? fmt(z.fee) : 'free delivery') + (z.min ? ' · orders from ' + fmt(z.min) : '') + '</option>'; }).join('');
      var note = $('.js-dlv-note'); note.hidden = !DLV.note; note.textContent = DLV.note || '';
    }
    $$('[data-type]', co).forEach(function (x) { var is = (x.getAttribute('data-type') === 'delivery') === delivering; x.classList.toggle('is-on', is); x.setAttribute('aria-checked', is); x.tabIndex = is ? 0 : -1; });
    dlv.hidden = !delivering; $('.js-co-when').hidden = delivering; $('.js-co-when-h').hidden = delivering;
  }
  if (zsel) {
    try { var kept = JSON.parse(localStorage.getItem(DKEY) || '{}'); zoneId = String(kept.zone || ''); $('.js-co-form').address.value = String(kept.address || '').slice(0, 160); } catch (e) { /* none */ }
    $('.js-co-type').addEventListener('click', function (e) { var b = e.target.closest('[data-type]'); if (!b) return; delivering = b.getAttribute('data-type') === 'delivery'; zonesUi(); paint(); });
    $('.js-co-type').addEventListener('keydown', function (e) {   // a radio group: the arrows move the choice
      if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].indexOf(e.key) < 0) return; e.preventDefault();
      delivering = !delivering; zonesUi(); paint(); $('[data-type="' + (delivering ? 'delivery' : 'pickup') + '"]', co).focus();
    });
    zsel.addEventListener('change', function () { zoneId = zsel.value; paint(); });
    zonesUi();
  }

  if (table) {
    $('.js-co-when').innerHTML = '<p class="co__table">We will bring it to <b>table ' + (table.length < 2 ? '0' + table : table) + '</b>.</p>';
  } else {
    $('.js-co-when').addEventListener('click', function (e) {
      var b = e.target.closest('[data-pick]'); if (!b) return; pickup = b.getAttribute('data-pick');
      $$('[data-pick]', co).forEach(function (x) { var on = x === b; x.classList.toggle('is-on', on); x.setAttribute('aria-checked', on); });
    });
  }
  if (C.payMode === 'test') $('.js-co-test').hidden = false;

  var form = $('.js-co-form');
  try { var me = JSON.parse(localStorage.getItem('refill-me') || '{}'); form.name.value = me.name || ''; form.phone.value = me.phone || ''; } catch (e) { /* none */ }
  form.addEventListener('submit', function (e) {
    e.preventDefault();
    var err = $('.js-co-err'), pay = $('.js-co-pay'); err.textContent = '';
    if (!lines.length) return;
    var name = form.name.value.trim(), phone = form.phone.value.replace(/[^\d+]/g, '');
    if (name.length < 2) { err.textContent = 'Add your name so we can call it out.'; form.name.focus(); return; }
    if (!/^(\+?20|0)?1[0125]\d{8}$/.test(phone)) { err.textContent = 'Add a mobile number like 01xxxxxxxxx.'; form.phone.focus(); return; }
    var z = zone(), address = delivering ? form.address.value.replace(/\s+/g, ' ').trim() : '';
    if (delivering && !z) { err.textContent = 'Choose your area for the delivery.'; zsel.focus(); return; }
    if (delivering && address.length < 8) { err.textContent = 'Add the address: street, building number, floor and flat.'; form.address.focus(); return; }
    try { localStorage.setItem('refill-me', JSON.stringify({ name: name, phone: phone })); if (delivering) localStorage.setItem(DKEY, JSON.stringify({ zone: z.id, address: address })); } catch (x) { /* private mode */ }
    pay.disabled = true; pay.textContent = 'Opening secure payment…';
    fetch('/api/checkout', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ items: lines.map(function (l) { return { id: l.id, opt: l.opt, temp: l.temp, qty: l.qty, extras: l.extras || [] }; }),
        name: name, phone: phone, note: form.note.value, pickup: pickup, table: table, type: delivering ? 'delivery' : '', zone: delivering ? z.id : '', address: address, coupon: coupon ? coupon.code : '', expect: Math.round((total() + fee()) * 100) / 100, card: (function () { try { return JSON.parse(localStorage.getItem('refill-card') || 'null'); } catch (e) { return null; } })() })
    }).then(function (r) { return r.json().then(function (j) { return { ok: r.ok, j: j }; }); }).then(function (x) {
      if (!x.ok && x.j.offers) { RULES = x.j.offers; skew = (x.j.now || Date.now()) - Date.now(); }   // an offer started, ended or changed: show the new sum before paying
      if (!x.ok && x.j.coupon) setCoupon(null);
      if (!x.ok && 'delivery' in x.j) { DLV = x.j.delivery && x.j.delivery.zones && x.j.delivery.zones.length ? x.j.delivery : null; zonesUi(); }   // a fee changed, an area closed, or delivery was switched off
      if (!x.ok || !x.j.url) throw new Error(x.j.error || 'Something went wrong. Try again.');
      try { var mine = JSON.parse(localStorage.getItem('refill-orders') || '{}'); mine[x.j.id] = x.j.token; localStorage.setItem('refill-orders', JSON.stringify(mine)); } catch (y) { /* private mode */ }
      location.href = x.j.url;
    }).catch(function (x) { paint(); err.textContent = x.message; });
  });

  /* ---------- a coupon code ---------- */
  function setCoupon(c) { coupon = c; try { if (c) sessionStorage.setItem('refill-coupon', c.code); else sessionStorage.removeItem('refill-coupon'); } catch (e) { /* private mode */ } }
  function checkCode(code, quiet) {
    var msg = $('.js-code-msg'), go = $('.js-code-go'); code = String(code || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (code.length < 3) { if (!quiet) msg.textContent = 'Type the code first.'; return; }
    go.disabled = true; if (!quiet) msg.textContent = '';
    fetch('/api/coupon', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code: code, phone: form.phone.value.replace(/[^\d+]/g, '') }) })
      .then(function (r) { return r.json().then(function (j) { return { ok: r.ok, j: j }; }); })
      .then(function (x) {
        go.disabled = false;
        if (!x.ok || !x.j.coupon) { setCoupon(null); if (!quiet) msg.textContent = x.j.error || 'That code is not valid.'; paint(); return; }
        setCoupon(x.j.coupon); $('.js-code-in').value = ''; paint();
      }).catch(function () { go.disabled = false; if (!quiet) msg.textContent = 'No connection. Try again.'; });
  }
  if ($('.js-co-code')) {
    $('.js-code-open').addEventListener('click', function () { this.hidden = true; $('.js-code-row').hidden = false; $('.js-code-in').focus(); });
    $('.js-code-go').addEventListener('click', function () { checkCode($('.js-code-in').value); });
    $('.js-code-in').addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); checkCode(this.value); } });   // Enter applies the code, it does not pay
    $('.js-code-x').addEventListener('click', function () { setCoupon(null); $('.js-code-msg').textContent = ''; paint(); });
    try { var saved = sessionStorage.getItem('refill-coupon'); if (saved) checkCode(saved, true); } catch (e) { /* private mode */ }
  }
  setInterval(function () { if (!bag.hidden) paint(); }, 30000);   // a happy hour starting or ending changes the total

  paint();
})();
