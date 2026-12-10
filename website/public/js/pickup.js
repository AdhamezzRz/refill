/* REFILL — the customer's order status after paying. Polls /api/order every few seconds. */
(function () {
  'use strict';
  var $ = window.R.$, root = $('.js-pk'); if (!root) return;
  var esc = function (s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;'); };
  var id = new URLSearchParams(location.search).get('id') || '', token = '';
  try { token = (JSON.parse(localStorage.getItem('refill-orders') || '{}'))[id] || ''; } catch (e) { /* private mode */ }
  var tries = 0, timer = null, last = '';

  function set(title, lede, kicker) { $('.js-pk-title').textContent = title; $('.js-pk-lede').textContent = lede; if (kicker) $('.js-pk-kicker').textContent = kicker; }
  function actions(html) { $('.js-pk-actions').innerHTML = html; }
  var when = function (o) {
    if (o.type === 'delivery') return 'We will bring it to you' + (o.zone ? ' in ' + o.zone : '') + '.';
    if (o.table) return 'We will bring it to table ' + (o.table.length < 2 ? '0' + o.table : o.table) + '.';
    return o.pickup === 'asap' ? 'Pick it up at the bar as soon as it is ready.' : 'Pick it up at the bar in about ' + (o.pickup === '60' ? 'an hour' : o.pickup + ' minutes') + '.';
  };

  if (!id || !token) {
    root.setAttribute('data-state', 'unknown');
    set('Order not found here', 'Open this page on the phone you ordered with. If you paid, show your Kashier receipt at the bar and we will sort it out.');
    actions('<a class="btn" href="/menu">Back to the menu</a>');
    return;
  }

  function paint(o) {
    var key = o.status + o.no;
    root.setAttribute('data-state', o.status);
    $('.js-pk-items').innerHTML = o.items.map(function (l) { return '<li><span>' + l.qty + ' × ' + esc(l.label) + '</span><span>' + (l.unit * l.qty) + ' ' + o.currency + '</span></li>'; }).join('') +
      (o.vat ? '<li><span>VAT ' + o.vatRate + '%</span><span>' + o.vat + ' ' + o.currency + '</span></li>' : '') +
      (o.discounts || []).map(function (d) { return '<li class="pk__off"><span>' + esc(d.name) + '</span><span>− ' + d.amount + ' ' + o.currency + '</span></li>'; }).join('') +
      (o.charges || []).map(function (c) { return '<li><span>' + esc(c.name) + '</span><span>' + c.amount + ' ' + o.currency + '</span></li>'; }).join('') +
      (o.type === 'delivery' && o.address ? '<li class="pk__to"><span>Delivered to</span><span>' + esc(o.address) + '</span></li>' : '') +
      '<li class="pk__total"><span>Total</span><span>' + o.total + ' ' + o.currency + '</span></li>';
    if (o.status === 'pending') {
      set('Waiting for the payment', 'This usually takes a few seconds. Keep this page open.', 'Your order');
      return;
    }
    if (o.status === 'failed') {
      set('The payment did not go through', 'Nothing was charged. Your bag is still saved, so you can try again.', 'Your order');
      actions('<a class="btn" href="/menu">Try again</a>');
      return;
    }
    if (o.status === 'refunded') { set('This order was refunded', 'If that is a surprise, ask us at the bar.'); return; }
    try { localStorage.removeItem('refill-cart'); } catch (e) { /* private mode */ }
    $('.js-pk-no').hidden = false; $('.js-pk-num').textContent = '#' + o.no;
    $('.js-pk-steps').hidden = false;
    var stage = o.status === 'paid' ? 1 : 2, away = o.type === 'delivery';
    if (away) $('[data-step="ready"] span', $('.js-pk-steps')).textContent = o.status === 'collected' ? 'Delivered' : 'On its way';
    [].forEach.call($('.js-pk-steps').children, function (li, i) { li.classList.toggle('is-done', i <= stage); li.classList.toggle('is-now', i === stage); });
    if (o.status === 'paid') set('Thank you, ' + o.name + '.', 'Paid. We are making it now. ' + when(o), o.mode === 'test' ? 'Test order · no real money' : 'Order confirmed');
    else if (o.status === 'ready') set(away ? 'It\'s on its way!' : 'It\'s ready!', away ? 'Order #' + o.no + ' has left the bar. Keep your phone close: the rider may call.' : o.table ? 'On its way to your table.' : 'Come to the bar and say order #' + o.no + '.', away ? 'On its way' : 'Ready');
    else set('Enjoy it, ' + o.name + '.', (away ? 'Delivered' : 'Collected') + '. See you for the next refill.', 'Done');
    $('.js-pk-meta').textContent = o.mode === 'test' ? 'This was a test payment.' : '';
    actions('<a class="btn btn--ghost" href="/menu">Order something else</a>');
    extras(o);
    if (key !== last && last && o.status === 'ready' && navigator.vibrate) navigator.vibrate([120, 60, 120]);
    last = key;
  }
  /* Apple Wallet ticket + Refill Card stamps */
  var cardBusy = false;
  function myCard() { try { return JSON.parse(localStorage.getItem('refill-card') || 'null'); } catch (e) { return null; } }
  var lastExtras = '';
  function extras(o) {
    var sig = JSON.stringify([o.status === 'collected', o.wallet, o.stamps]);
    if (sig === lastExtras) return; lastExtras = sig;
    var w = $('.js-pk-wallet');
    if (o.wallet && o.status !== 'collected') {
      w.hidden = false;
      w.innerHTML = '<a class="wbadge" href="/wallet/order.pkpass?id=' + encodeURIComponent(id) + '&t=' + encodeURIComponent(token) + '"><img src="/assets/wallet-badge.svg" alt="Add to Apple Wallet" width="220" height="64"></a>' +
        '<p>Add your order to Apple Wallet and your iPhone tells you the moment it is ready.</p>';
    } else w.hidden = true;
    var box = $('.js-pk-card'), st = o.stamps || { added: 0 };
    if (!st.added && !st.stamped) { box.hidden = true; return; }
    box.hidden = false;
    var elsewhere = function (n) {   // the stamps went to the card that already belongs to this order's number
      return '<p class="label">The Refill Card</p><h2 class="pk__card-t">' + (n ? '+' + n + (n === 1 ? ' stamp' : ' stamps') + ' on your Refill Card' : 'Your Refill Card') + '</h2>' +
        '<p class="pk__card-l">Your number already has a card, so they went there. Open it on the phone you started it on, or give your number at the bar.</p>';
    };
    if (st.stamped && !st.card) { if (st.byPhone) box.innerHTML = elsewhere(st.added); else box.hidden = true; return; }
    if (st.stamped && st.card) {
      box.innerHTML = cardHtml(st.card, st.added ? '+' + st.added + (st.added === 1 ? ' stamp' : ' stamps') + ' on your Refill Card' : 'Your Refill Card');
      return;
    }
    var mine = myCard(), n = st.added;
    var me = {}; try { me = JSON.parse(localStorage.getItem('refill-me') || '{}'); } catch (e) { /* */ }
    box.innerHTML = '<p class="label">The Refill Card</p><h2 class="pk__card-t">This order is worth ' + n + (n === 1 ? ' stamp' : ' stamps') + '.</h2>' +
      '<p class="pk__card-l">' + esc(((window.REFILL || {}).card || {}).short || 'Five cups, the sixth is on us') + '.</p>' +
      (mine ? '<button class="btn js-claim" type="button">Add them to my card</button>'
        : '<form class="pk__join js-join"><input class="field" name="name" maxlength="40" placeholder="Your first name" value="' + (me.name || '').replace(/"/g, '&quot;') + '" required><button class="btn" type="submit">Start my Refill Card</button></form>') +
      '<p class="pk__err js-card-err" role="alert"></p>';
    var claim = function (name) {
      if (cardBusy) return; cardBusy = true;
      fetch('/api/card', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: mine && mine.id, token: mine && mine.token, name: name, order: id, orderToken: token }) })
        .then(function (r) { return r.json().then(function (j) { if (!r.ok) throw new Error(j.error || 'Try again.'); return j; }); })
        .then(function (c) { if (c.other) { box.innerHTML = elsewhere(c.added); return; } try { localStorage.setItem('refill-card', JSON.stringify({ id: c.id, token: c.token })); } catch (e) { /* */ } box.innerHTML = cardHtml(c, c.added ? '+' + c.added + (c.added === 1 ? ' stamp' : ' stamps') + ' added' : 'Your Refill Card'); })
        .catch(function (e) { $('.js-card-err').textContent = e.message; })
        .then(function () { cardBusy = false; });
    };
    var b = $('.js-claim'); if (b) b.addEventListener('click', function () { claim(''); });
    var f = $('.js-join'); if (f) f.addEventListener('submit', function (e) { e.preventDefault(); claim(f.name.value.trim()); });
  }
  function cardHtml(c, head) {
    var mine = myCard();
    return '<p class="label">The Refill Card</p><h2 class="pk__card-t">' + esc(head) + '</h2>' +
      '<img class="pk__strip" src="' + esc(c.art) + '" alt="' + c.have + ' of ' + c.of + ' stamps" width="750" height="246">' +
      '<p class="pk__card-l">' + esc(c.next) + '</p>' +
      '<div class="pg__actions">' + (c.wallet && mine ? '<a class="wbadge" href="/wallet/card.pkpass?id=' + encodeURIComponent(mine.id) + '&t=' + encodeURIComponent(mine.token) + '"><img src="/assets/wallet-badge.svg" alt="Add to Apple Wallet" width="220" height="64"></a>' : '') +
      '<a class="btn btn--ghost" href="/card">Open my card</a></div>';
  }

  function poll() {
    fetch('/api/order?id=' + encodeURIComponent(id) + '&t=' + encodeURIComponent(token), { cache: 'no-store' })
      .then(function (r) { if (!r.ok) throw new Error('not found'); return r.json(); })
      .then(function (o) {
        paint(o); tries++;
        var wait = o.status === 'pending' ? (tries < 20 ? 2500 : 8000) : o.status === 'collected' || o.status === 'failed' ? 0 : 6000;
        if (wait) timer = setTimeout(poll, wait);
      })
      .catch(function () {
        root.setAttribute('data-state', 'unknown');
        set('Order not found here', 'Open this page on the phone you ordered with, or show your Kashier receipt at the bar.');
        actions('<a class="btn" href="/menu">Back to the menu</a>');
      });
  }
  poll();
  document.addEventListener('visibilitychange', function () { if (!document.hidden) { clearTimeout(timer); poll(); } });
})();
