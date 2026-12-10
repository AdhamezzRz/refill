/* REFILL — the Refill Card in the browser: join, see your stamps, show the QR code at the bar. */
(function () {
  'use strict';
  var $ = window.R.$, C = window.REFILL || {};
  var mine = null; try { mine = JSON.parse(localStorage.getItem('refill-card') || 'null'); } catch (e) { /* private mode */ }
  var join = $('.js-rc-join'), view = $('.js-rc-card'), K = C.card || { on: true };
  var terms = [K.reward, K.note].filter(Boolean).join(' ');
  if (terms) { $('.js-rc-terms').textContent = terms; $('.js-rc-terms').hidden = false; }
  function ask() { view.hidden = true; join.hidden = !K.on; $('.js-rc-pause').hidden = K.on; }   // no card on this phone yet
  var PHONE = /^(\+?20|0020|0)?1[0125]\d{8}$/, digits = function (v) { return String(v).replace(/[٠-٩]/g, function (d) { return '٠١٢٣٤٥٦٧٨٩'.indexOf(d); }).replace(/[^\d+]/g, ''); };
  var addPhone = $('.js-rc-phone');
  try { var me = JSON.parse(localStorage.getItem('refill-me') || '{}'); join.name.value = me.name || ''; join.phone.value = me.phone || ''; addPhone.phone.value = me.phone || ''; } catch (e) { /* none */ }
  function post(data) {
    return fetch('/api/card', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) })
      .then(function (r) { return r.json().then(function (j) { if (!r.ok) throw new Error(j.error || 'Try again.'); return j; }); });
  }

  function show(c) {
    join.hidden = true; view.hidden = false; $('.js-rc-pause').hidden = true; addPhone.hidden = c.hasPhone !== false;
    $('.js-rc-free').textContent = c.free ? c.free + (c.free > 1 ? ' drinks' : ' drink') : '—';
    $('.js-rc-strip').src = c.art;
    $('.js-rc-strip').alt = c.have + ' of ' + c.of + ' stamps';
    $('.js-rc-stamps').textContent = c.have + ' of ' + c.of;
    $('.js-rc-name').textContent = c.name;
    $('.js-rc-next').textContent = c.on || c.free ? c.next : 'The card is taking a short break. Your stamps are safe.';
    $('.js-rc-how').textContent = [c.how + '.', c.reward, c.note].filter(Boolean).join(' ');
    $('.js-rc-code').textContent = c.code;
    if (window.qrcode) { var q = window.qrcode(0, 'M'); q.addData('RFC:' + c.code); q.make(); $('.js-rc-qr').innerHTML = q.createSvgTag({ cellSize: 5, margin: 0, scalable: true }); }
    var w = $('.js-rc-wallet');
    if (c.wallet && mine) { w.hidden = false; w.href = '/wallet/card.pkpass?id=' + encodeURIComponent(mine.id) + '&t=' + encodeURIComponent(mine.token); }
  }
  function load() {
    fetch('/api/card?id=' + encodeURIComponent(mine.id) + '&t=' + encodeURIComponent(mine.token), { cache: 'no-store' })
      .then(function (r) { if (!r.ok) throw new Error('gone'); return r.json(); }).then(show)
      .catch(function () { mine = null; ask(); });
  }
  if (mine) load(); else ask();
  join.addEventListener('submit', function (e) {
    e.preventDefault();
    var b = join.querySelector('button'), err = $('.js-rc-err'), name = join.name.value.trim(), phone = digits(join.phone.value);
    err.textContent = '';
    if (name.length < 2) { err.textContent = 'Add your first name.'; join.name.focus(); return; }
    if (!PHONE.test(phone)) { err.textContent = 'Add your mobile number, like 010 1234 5678.'; join.phone.focus(); return; }
    b.disabled = true;
    post({ name: name, phone: phone })
      .then(function (c) { mine = { id: c.id, token: c.token }; try { localStorage.setItem('refill-card', JSON.stringify(mine)); if (!me || !me.phone) localStorage.setItem('refill-me', JSON.stringify({ name: name, phone: phone })); } catch (x) { /* */ } show(c); })
      .catch(function (x) { err.textContent = x.message; b.disabled = false; });
  });
  addPhone.addEventListener('submit', function (e) {   // a card from before numbers were asked for
    e.preventDefault();
    var b = addPhone.querySelector('button'), err = $('.js-rc-perr'), phone = digits(addPhone.phone.value);
    err.textContent = '';
    if (!PHONE.test(phone)) { err.textContent = 'Add your mobile number, like 010 1234 5678.'; addPhone.phone.focus(); return; }
    b.disabled = true;
    post({ id: mine.id, token: mine.token, phone: phone }).then(show).catch(function (x) { err.textContent = x.message; }).then(function () { b.disabled = false; });
  });
  document.addEventListener('visibilitychange', function () { if (!document.hidden && mine) load(); });
})();
