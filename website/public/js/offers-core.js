/* REFILL · offers: ONE calculation, used by the website's bag, the till and the server (which has the last word).
   Loaded in the browser as window.RefillOffers and on the server with require().

   Four kinds of rule, all made in /admin → Offers:
     event     a happy hour: matching items get a lower menu price in a time window (mode percent | amount | fixed),
               or are served only in the window (mode only, e.g. breakfast until 12:00)
     promo     applied by itself: money off the order or off matching items (type off), buy X get Y (type bxgy),
               or a set of items for one price (type bundle)
     coupon    money off with a code the customer types
     discount  a named discount the cashier picks at the till (staff, friends, a complaint)

   How they combine
     1. Happy-hour prices first. If two fit the same item, the lower price wins. A happy hour never raises a price.
     2. A free drink from a Refill Card.
     3. One promotion: the one that saves the customer most.
     4. A coupon. Unless the coupon says it combines, the better of coupon and promotion is used, not both.
     5. The cashier's discount, on what is left.
   Event prices are menu prices (without VAT, like the menu editor). Every other amount is money off what the customer pays.
   Each discount is rounded to a whole pound. */
(function (root, make) { if (typeof module === 'object' && module.exports) module.exports = make(); else root.RefillOffers = make(); })(this, function () {
  'use strict';
  var r2 = function (n) { return Math.round(n * 100) / 100; };
  var withVat = function (u, vat) { return vat ? Math.round(Math.round(u * 100) * (100 + vat) / 10000) : r2(u); };
  var has = function (list, v) { return !!list && list.indexOf(v) > -1; };
  var sum = function (a) { var s = 0; for (var i = 0; i < a.length; i++) s += a[i]; return s; };

  /* ---------- when ---------- */
  var timed = function (r) { return r.start != null && r.end != null && r.start !== r.end; };
  var inDates = function (r, now) { return !(r.from && now.day < r.from) && !(r.to && now.day > r.to); };
  function inHours(r, now) {
    var days = r.days || [], dayOk = function (d) { return !days.length || has(days, d); };
    if (!timed(r)) return dayOk(now.weekday);
    if (r.end < r.start) return now.minutes >= r.start ? dayOk(now.weekday) : now.minutes < r.end && dayOk((now.weekday + 6) % 7);   // past midnight belongs to the evening before
    return dayOk(now.weekday) && now.minutes >= r.start && now.minutes < r.end;
  }
  var onChannel = function (r, ch) { return !r.channels || !r.channels.length || has(r.channels, ch); };
  var active = function (r, now, ch) { return r.on !== false && onChannel(r, ch) && inDates(r, now) && inHours(r, now); };
  /* the state the panel shows: off | ended | soon (not started yet) | live | waiting (on, but outside its days or hours) */
  function state(r, now) {
    if (r.on === false) return 'off';
    if (r.to && now.day > r.to) return 'ended';
    if (r.from && now.day < r.from) return 'soon';
    return inHours(r, now) ? 'live' : 'waiting';
  }
  var hm = function (m) { m = ((m % 1440) + 1440) % 1440; return ('0' + Math.floor(m / 60)).slice(-2) + ':' + ('0' + (m % 60)).slice(-2); };
  var DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  /* "Fri and Sat, 15:00 to 17:00" */
  function whenText(r) {
    var d = (r.days || []).slice().sort(), parts = [];
    if (d.length && d.length < 7) {
      var run = d.length > 2 && d[d.length - 1] - d[0] === d.length - 1;
      parts.push(run ? DAYS[d[0]] + ' to ' + DAYS[d[d.length - 1]] : d.length === 1 ? DAYS[d[0]] : d.slice(0, -1).map(function (x) { return DAYS[x]; }).join(', ') + ' and ' + DAYS[d[d.length - 1]]);
    } else if (timed(r)) parts.push('Every day');
    if (timed(r)) parts.push(hm(r.start) + ' to ' + hm(r.end));
    return parts.join(', ');
  }

  /* ---------- what ---------- */
  function fits(scope, l) {
    if (!scope || scope.all) return true;
    return has(scope.items, l.id) || has(scope.groups, l.grp) || has(scope.secs, l.sec);
  }
  /* the menu price an item has under the happy hours running now: { base, rule } (rule is null when nothing changes it) */
  function eventPrice(rules, l, base, now, ch) {
    var best = null;
    for (var i = 0; i < rules.length; i++) {
      var r = rules[i];
      if (r.kind !== 'event' || r.mode === 'only' || !active(r, now, ch) || !fits(r.scope, l)) continue;
      var c = r.mode === 'percent' ? base * (1 - r.value / 100) : r.mode === 'amount' ? base - r.value : r.mode === 'fixed' ? +r.value : base;
      c = r2(c);
      if (c > 0 && c < base && (!best || c < best.base)) best = { base: c, rule: r };
    }
    return best || { base: base, rule: null };
  }
  /* "served only at these times": the rule that keeps this item off the menu right now, or null */
  function blockedBy(rules, l, now, ch) {
    var only = rules.filter(function (r) { return r.kind === 'event' && r.mode === 'only' && r.on !== false && onChannel(r, ch) && inDates(r, now) && fits(r.scope, l); });
    if (!only.length) return null;
    for (var i = 0; i < only.length; i++) if (inHours(only[i], now)) return null;
    return only[0];
  }

  /* ---------- the sum ----------
     in:  { lines: [{ id, sec, grp, qty, base, extras: [price], free }], rules, now: { day, weekday, minutes }, channel, vat,
            coupon: rule | null, manual: { name, mode: 'percent' | 'amount', value } | null }
          base and extras are menu prices (without VAT); free = how many units of the line are a Refill Card's free drink.
     out: { lines: [{ base, was, event, eventId, each, wasEach, off, free, blocked }], subtotal, gross, saved, discounts: [{ kind, id, name, amount }],
            discount, total, vat, couponNote } */
  function price(inp) {
    var vat = +inp.vat || 0, now = inp.now, ch = inp.channel || 'online', rules = inp.rules || [];
    var units = [], lines = inp.lines.map(function (l, i) {
      var ev = eventPrice(rules, l, +l.base, now, ch), ex = l.extras || [], xs = sum(ex.map(function (p) { return withVat(+p, vat); })), block = blockedBy(rules, l, now, ch);
      var o = { base: ev.base, was: ev.rule ? +l.base : null, event: ev.rule ? ev.rule.name : null, eventId: ev.rule ? ev.rule.id : null,
        each: withVat(ev.base, vat) + xs, wasEach: withVat(+l.base, vat) + xs, extra: r2(sum(ex.map(Number))), off: 0, free: 0,
        blocked: block ? { id: block.id, name: block.name, when: whenText(block) } : null };
      for (var n = 0; n < l.qty; n++) units.push({ i: i, l: l, p: o.each });
      return o;
    });
    var gross = r2(sum(units.map(function (u) { return u.p; })));
    var out = { lines: lines, subtotal: r2(sum(lines.map(function (o, i) { return (o.base + o.extra) * inp.lines[i].qty; }))), gross: gross,
      saved: r2(sum(lines.map(function (o, i) { return (o.wasEach - o.each) * inp.lines[i].qty; }))), discounts: [], discount: 0, total: gross, vat: 0, couponNote: null };

    /* take `offs` (one amount for each unit) off the units, as one discount rounded to a whole pound */
    function take(kind, r, offs) {
      var want = sum(offs); if (!(want > 0.004)) return 0;
      var room = r2(sum(units.map(function (u, k) { return offs[k] > 0 ? u.p : 0; }))), amount = Math.min(Math.round(want) || r2(want), room);
      if (!(amount > 0)) return 0;
      var f = amount / want, left = amount;
      units.forEach(function (u, k) { if (!(offs[k] > 0)) return; var g = Math.min(u.p, r2(offs[k] * f), left); g = r2(g); u.p = r2(u.p - g); left = r2(left - g); lines[u.i].off = r2(lines[u.i].off + g); });
      units.forEach(function (u, k) { if (left > 0 && offs[k] > 0 && u.p > 0) { var g = Math.min(u.p, left); u.p = r2(u.p - g); left = r2(left - g); lines[u.i].off = r2(lines[u.i].off + g); } });   // the pennies rounding left over
      amount = r2(amount - left);
      out.discounts.push({ kind: kind, id: r.id || '', name: r.name || '', amount: amount });
      return amount;
    }
    var zeros = function () { return units.map(function () { return 0; }); };
    var byPrice = function (dir) { return function (a, b) { return dir * (units[a].p - units[b].p) || a - b; }; };
    var pick = function (scope) { var a = []; units.forEach(function (u, k) { if (u.p > 0 && fits(scope, u.l)) a.push(k); }); return a; };
    var remaining = function () { return r2(sum(units.map(function (u) { return u.p; }))); };

    /* what one rule would take off each unit as things stand now; null when the order does not qualify */
    function offsOf(r) {
      var offs = zeros(), A = pick(r.scope), k, n;
      if (r.min && remaining() < r.min) return null;
      if (r.type === 'bxgy' || r.type === 'bundle') {
        var buy = Math.max(1, r.buy | 0), get = r.type === 'bundle' ? Math.max(0, r.get | 0) : Math.max(1, r.get | 0), B = get ? pick(r.getScope || r.scope) : [];
        var best = null, most = get ? Math.floor(B.length / get) : Math.floor(A.length / buy);
        if (r.limit) most = Math.min(most, r.limit);
        var dir = r.type === 'bundle' ? -1 : 1;   // a set for one price is made of the dearest items; "get one free" frees the cheapest
        for (n = most; n >= 1; n--) {
          var gets = B.slice().sort(byPrice(dir)).slice(0, n * get), rest = A.filter(function (x) { return gets.indexOf(x) < 0; });
          if (rest.length < n * buy) continue;
          if (r.type === 'bxgy') { best = { gets: gets }; break; }
          var set = rest.sort(byPrice(-1)).slice(0, n * buy).concat(gets), worth = sum(set.map(function (x) { return units[x].p; })), save = worth - n * r.value;
          if (save > 0.004 && (!best || save > best.save)) best = { set: set, save: save, worth: worth };
        }
        if (!best) return null;
        if (r.type === 'bxgy') best.gets.forEach(function (x) { offs[x] = units[x].p * Math.min(100, r.value) / 100; });
        else best.set.forEach(function (x) { offs[x] = units[x].p * best.save / best.worth; });
        return offs;
      }
      if (!A.length || (r.minQty && A.length < r.minQty)) return null;
      var worthA = sum(A.map(function (x) { return units[x].p; }));
      var cut = r.mode === 'amount' ? Math.min(+r.value, worthA) : worthA * Math.min(100, r.value) / 100;
      if (r.max && cut > r.max) cut = r.max;
      for (k = 0; k < A.length; k++) offs[A[k]] = units[A[k]].p * cut / worthA;
      return offs;
    }
    var worth = function (offs) { return offs ? Math.round(sum(offs)) || r2(sum(offs)) : 0; };

    /* 2. the Refill Card's free drink */
    inp.lines.forEach(function (l, i) {
      var n = Math.min(l.qty, l.free | 0); if (!n) return;
      var offs = zeros(), done = 0;
      units.forEach(function (u, k) { if (u.i === i && done < n) { offs[k] = u.p; done++; } });
      lines[i].free = n; take('card', { id: 'card', name: n > 1 ? n + ' free drinks · Refill Card' : 'Free drink · Refill Card' }, offs);
    });
    /* 3 and 4. the best promotion, and the coupon */
    var promos = rules.filter(function (r) { return r.kind === 'promo' && active(r, now, ch); }), bestP = null, bestOffs = null;
    promos.forEach(function (r) { var o = offsOf(r); if (worth(o) > worth(bestOffs)) { bestP = r; bestOffs = o; } });
    var c = inp.coupon && inp.coupon.kind === 'coupon' ? inp.coupon : null;
    if (c && !c.combine && bestP) {
      var alone = offsOf(c);
      if (worth(alone) > worth(bestOffs)) { bestP = null; bestOffs = null; }
      else { out.couponNote = alone ? 'A better offer is already on this order: ' + bestP.name + '.' : null; if (alone) c = null; }
    }
    if (bestP) take('promo', bestP, bestOffs);
    if (c) {
      var co = offsOf(c);
      if (co && worth(co) > 0) take('coupon', { id: c.id, name: c.name || c.code }, co);
      else if (!out.couponNote) out.couponNote = c.min && remaining() < c.min ? 'This code works on orders of ' + c.min + ' EGP or more.' : 'This code does not cover anything in this order.';
    }
    /* 5. the cashier's discount */
    var m = inp.manual;
    if (m && +m.value > 0) {
      var all = pick(null), w = sum(all.map(function (x) { return units[x].p; })), cutM = m.mode === 'amount' ? Math.min(+m.value, w) : w * Math.min(100, +m.value) / 100, mo = zeros();
      if (w > 0) { all.forEach(function (x) { mo[x] = units[x].p * cutM / w; }); take('manual', { id: m.id || 'manual', name: m.name || 'Discount' }, mo); }
    }
    out.discount = r2(sum(out.discounts.map(function (d) { return d.amount; })));
    out.total = Math.max(0, r2(gross - out.discount));
    out.vat = vat ? (out.discount ? r2(out.total * vat / (100 + vat)) : r2(out.total - out.subtotal)) : 0;
    return out;
  }

  /* what a rule gives, in a few words: "20% off", "Buy 2, get 1 free", "2 for 150 EGP" */
  function gives(r) {
    if (r.kind === 'event') return r.mode === 'only' ? 'Served only then' : r.mode === 'fixed' ? r.value + ' EGP' : r.mode === 'amount' ? r.value + ' EGP off' : r.value + '% off';
    if (r.type === 'bxgy') return 'Buy ' + r.buy + ', get ' + r.get + (r.value >= 100 ? ' free' : ' at ' + r.value + '% off');
    if (r.type === 'bundle') return (r.buy + (r.get | 0)) + ' for ' + r.value + ' EGP';
    return (r.mode === 'amount' ? r.value + ' EGP off' : r.value + '% off') + (r.max && r.mode !== 'amount' ? ', up to ' + r.max + ' EGP' : '');
  }
  return { price: price, active: active, state: state, whenText: whenText, fits: fits, eventPrice: eventPrice, blockedBy: blockedBy, withVat: withVat, gives: gives, hm: hm };
});
