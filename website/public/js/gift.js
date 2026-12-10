/* REFILL · /gift?code=RG-XXXX-XXXX : what is left on a gift card, for the person holding the code. */
(function () {
  'use strict';
  var $ = function (s) { return document.querySelector(s); };
  var egp = function (n) { n = Math.round(n * 100) / 100; return n % 1 ? n.toFixed(2) : String(n); };
  function ask(msg) { $('.js-card').hidden = true; $('.js-form').hidden = false; if (msg) { $('.js-msg').textContent = msg; $('.js-msg').className = 'js-msg is-bad'; } }
  function show(g) {
    $('.js-form').hidden = true; $('.js-card').hidden = false;
    $('.js-for').textContent = g.to ? 'For ' + g.to : ''; $('.js-for').hidden = !g.to;
    $('.js-balance').textContent = egp(g.balance); $('.js-code').textContent = g.code;
    $('.js-left').textContent = g.off ? 'This card was switched off. Ask at the bar.' : g.expired ? 'This card ended on ' + g.expires + '.' : g.balance <= 0 ? 'This card has been spent.'
      : (g.balance < g.amount ? 'left of ' + egp(g.amount) + ' EGP' : 'ready to spend') + (g.expires ? ' · good until ' + g.expires : '');
    $('.js-card').classList.toggle('is-off', !!(g.off || g.expired || g.balance <= 0));
    try { var q = window.qrcode(0, 'M'); q.addData(g.code); q.make(); $('.js-qr').innerHTML = q.createSvgTag({ cellSize: 4, margin: 0, scalable: true }); } catch (e) { $('.js-qr').hidden = true; }
  }
  function load(code) {
    fetch('/api/gift?code=' + encodeURIComponent(code)).then(function (r) { return r.json().then(function (j) { return { ok: r.ok, j: j }; }); })
      .then(function (x) { if (x.ok) show(x.j); else ask(x.j.error || 'We could not find that gift card.'); })
      .catch(function () { ask('No connection. Please try again.'); });
  }
  $('.js-form').addEventListener('submit', function (e) { e.preventDefault(); var c = $('.js-in').value.trim(); if (c) { history.replaceState(null, '', '/gift?code=' + encodeURIComponent(c)); load(c); } });
  var code = new URLSearchParams(location.search).get('code');
  if (code) load(code); else ask();
})();
