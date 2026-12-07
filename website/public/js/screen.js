/* REFILL · in-store menu screens. Two portrait 43" TVs behind the bar: /screen/1 (drinks) and /screen/2 (bakehouse & kitchen).
   Everything is a function of time, render(t), on one 72-second loop:
     0–26 s   page A   (screen 1: coffee · screen 2: bakehouse) with motion clips
    26–36 s   takeover across both screens: the Refill Card, six cups filling
    36–62 s   page B   (screen 1: not coffee · screen 2: kitchen)
    62–72 s   takeover across both screens: order ahead, skip the line
   While a page is up, a product photo pops out over the clip every few seconds (a card with its name and a price sticker)
   and its line in the list lights up, so every item gets its moment. Each loop shows the next four of the page.
   Both screens read the same clock (the server's), so the takeovers line up across the pair.
   Prices, names and extras come from /menu-data.js (the live menu). When the menu is published at /admin, both screens
   load the new one at the same moment, hidden behind the next takeover. ?capture=1 is used to export the MP4s. */
(function () {
  'use strict';
  var M = window.MENU, $ = function (s, r) { return (r || document).querySelector(s); };
  var q = new URLSearchParams(location.search);
  var SCREEN = /\/screen\/2/.test(location.pathname) || q.get('s') === '2' ? 2 : 1;
  var CAPTURE = q.has('capture');
  if (+M.vat && $('.js-ft-r')) $('.js-ft-r').innerHTML = 'Prices in EGP · <b>+ ' + (+M.vat) + '% VAT</b>';
  var LOOP = 72, SLOT = 6.5, FADE = 0.7;
  document.body.classList.add('screen-' + SCREEN);
  var esc = function (s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;'); };

  /* ---------- menu data ---------- */
  var byId = {}, secs = {}, grpOf = {};
  M.sections.forEach(function (s) { secs[s.id] = s; s.groups.forEach(function (g) { g.items.forEach(function (it) { byId[it.id] = it; grpOf[it.id] = g; }); }); });
  function price(it, temp, opt) {
    if (it.options && it.options[opt || 0] && it.options[opt || 0][2] != null) return +it.options[opt || 0][2];
    var p = it.price; if (p == null) return null;
    if (typeof p === 'object') return p[temp] != null ? +p[temp] : null;
    return +p;
  }
  function range(it) {
    if (!it.options) return null;
    var ps = it.options.map(function (o) { return o[2] != null ? +o[2] : price(it, (it.serve || [null])[0]); }).filter(function (v) { return v != null; });
    if (!ps.length) return null;
    var lo = Math.min.apply(null, ps), hi = Math.max.apply(null, ps);
    return lo === hi ? String(lo) : lo + '–' + hi;
  }

  /* ---------- what each screen shows ---------- */
  var CLIPS = SCREEN === 1
    ? [{ f: 'latte', id: 'latte', t: 'hot' }, { f: 'spanish', id: 'spanish-latte', t: 'iced' }, { f: 'matcha', id: 'spanish-matcha', t: 'iced' }, { f: 'hotchoc', id: 'hot-chocolate', t: 'hot' }]
    : [{ f: 'fudge', id: 'fudge' }, { f: 'sansebastian', id: 'san-sebastian' }, { f: 'croissant', id: 'croissant' }, { f: 'frenchtoast', id: 'french-toast' }];
  CLIPS = CLIPS.filter(function (c) { return byId[c.id]; });   // an item can be taken off the menu in /admin
  var PAGES = SCREEN === 1 ? ['coffee', 'not-coffee'] : ['bakehouse', 'kitchen'];

  /* ---------- build: hero clips + titles ---------- */
  /* Each clip is a still photo with the video on top. The video is only shown once it is really playing, so a browser
     that will not play it (a phone saving power or data, a slow connection, an old TV browser) shows the photo, never a black box. */
  var mediaEls = [];
  var clipEls = CLIPS.map(function (c) {
    var box = document.createElement('div'), el;
    if (CAPTURE) { el = document.createElement('img'); }
    else {
      var still = document.createElement('img'); still.alt = ''; still.decoding = 'async'; still.src = '/assets/screens/' + c.f + '.jpg'; box.appendChild(still);
      el = document.createElement('video'); el.className = 'clip';
      el.muted = true; el.defaultMuted = true; el.playsInline = true; el.preload = 'auto'; el.loop = false; el.disablePictureInPicture = true;
      el.setAttribute('muted', ''); el.setAttribute('playsinline', ''); el.setAttribute('webkit-playsinline', '');
      el.src = '/assets/screens/' + c.f + '.mp4';
      var live = function () { if (!el.paused && el.readyState >= 2) el.classList.add('is-live'); };
      el.addEventListener('playing', live); el.addEventListener('timeupdate', live);
      ['error', 'emptied', 'abort'].forEach(function (ev) { el.addEventListener(ev, function () { el.classList.remove('is-live'); }); });
    }
    box.appendChild(el); mediaEls.push(el);
    $('.js-clips').appendChild(box); return box;
  });
  var titleEls = CLIPS.map(function (c) {
    var it = byId[c.id], p = it.options ? range(it) : price(it, c.t);
    var label = (c.t === 'iced' && it.serve && it.serve.length > 1 ? 'Iced ' : '') + it.name;
    var d = document.createElement('div');
    /* the price is a round sticker above the name */
    d.innerHTML = (p != null ? '<div class="stick js-stick">' + (it.options ? '<small>from</small>' : '') + '<b>' + String(p).split('–')[0] + '</b><span>EGP</span></div>' : '') +
      '<p class="hero__name">' + esc(label) + '</p><div class="hero__meta"><b>' +
      esc(it.options ? it.options.length + ' fillings' : c.t ? (c.t === 'hot' ? 'Served hot' : 'Over ice') : grpOf[it.id].title) +
      '</b><span class="ar">' + esc(it.ar) + '</span></div>';
    $('.js-title').appendChild(d); return d;
  });
  var stickEls = titleEls.map(function (d) { return d.querySelector('.js-stick'); });
  $('.js-tag').innerHTML = '<i></i>' + (SCREEN === 1 ? 'Now pouring' : 'Fresh today');

  /* ---------- build: the two menu pages ---------- */
  var ROW = 50, HEAD = 64;
  var pages = PAGES.map(function (sid) {
    var s = secs[sid], rows = 0, groups = s.groups.length;
    var html = s.groups.map(function (g) {
      var drinks = g.items.some(function (it) { return it.serve; });
      var hot = drinks && g.items.some(function (it) { return it.serve && it.serve.indexOf('hot') > -1; });
      var iced = drinks && g.items.some(function (it) { return it.serve && it.serve.indexOf('iced') > -1; });
      var two = hot && iced;
      var out = '<div class="grp"><div class="grp__h"><b>' + esc(g.title) + '</b>' + (g.ar ? '<span class="ar">' + esc(g.ar) + '</span>' : '') +
        (two ? '<span class="cols"><span>HOT</span><span>ICED</span></span>' : '') + '</div>';
      g.items.forEach(function (it) {
        if ((it.tags || []).indexOf('soon') > -1) return;
        rows++;
        var cells;
        if (it.options) cells = (two ? '<span class="row__p is-na"></span>' : '') + '<span class="row__p row__p--r">' + (range(it) || '') + '</span>';
        else if (two) cells = ['hot', 'iced'].map(function (k) { var v = it.serve.indexOf(k) > -1 ? price(it, k) : null; return '<span class="row__p' + (v == null ? ' is-na' : '') + '">' + (v == null ? '—' : v) + '</span>'; }).join('');
        else cells = '<span class="row__p">' + (price(it, (it.serve || [null])[0]) || '') + '</span>';
        out += '<div class="row' + (it.options ? ' row--opts' + (it.options.length > 3 ? ' row--many' : '') : '') + '" data-id="' + esc(it.id) + '"><span class="row__n">' + esc(it.name) +
          (it.options ? '<small>' + it.options.map(function (o) { return esc(o[0]); }).join(' · ') + '</small>' : '') +
          '</span><span class="ar">' + esc(it.ar) + '</span><span class="row__dots"></span>' + cells + '</div>';
      });
      return out + '</div>';
    }).join('');
    /* extras offered with anything on this page (an extra shot, a sauce, nuts): one line under the list */
    var xs = (M.extras || []).filter(function (x) {
      return s.groups.some(function (g) { return g.items.length && ((x.groups || []).indexOf(g.id) > -1 || g.items.some(function (it) { return (x.items || []).indexOf(it.id) > -1; })); });
    });
    if (xs.length) html += '<div class="xs"><b>Extras</b><span class="ar">إضافات</span>' + xs.map(function (x) {
      return '<span class="xs__i">' + esc(x.name) + '<i>' + (x.price ? '+' + x.price : 'free') + '</i></span>';
    }).join('') + '</div>';
    var el = document.createElement('div'); el.className = 'page'; el.innerHTML = '<div class="spot"></div>' + html; $('.js-list').appendChild(el);
    var xsEl = el.querySelector('.xs');
    var need = rows * ROW + groups * HEAD + (groups - 1) * 26 + (xsEl ? xsEl.offsetHeight + 22 : 0);
    var heroH = Math.max(540, Math.min(810, 1920 - 96 - 140 - 44 - need));
    return { el: el, sec: s, heroH: heroH, rows: [].slice.call(el.querySelectorAll('.grp__h, .row, .xs')), spot: el.querySelector('.spot'), pool: popPool(s, el) };
  });

  /* ---------- build: the pop-ups. Every item of a page that has a photo and a price, in a fixed shuffled order ---------- */
  function popPool(s, pageEl) {
    var out = [], clip = {}; CLIPS.forEach(function (c) { clip[c.id] = 1; });
    s.groups.forEach(function (g) {
      g.items.forEach(function (it) {
        var tags = it.tags || []; if (clip[it.id] || tags.indexOf('soon') > -1 || tags.indexOf('out') > -1) return;
        var temp = it.img ? (it.serve && it.serve.indexOf('hot') > -1 ? 'hot' : (it.serve || [null])[0]) : it.iced ? 'iced' : (it.serve || [null])[0];
        var img = it.options ? it.options[0][1] : (temp === 'iced' ? it.iced || it.img : it.img || it.iced);
        var p = it.options ? range(it) : price(it, temp);
        if (!img || p == null) return;
        var both = it.serve && it.serve.length > 1;
        var kick = tags.indexOf('new') > -1 ? 'New' : it.options ? it.options.length + (it.serve ? ' flavours' : ' fillings') : both ? 'Hot or iced' : temp === 'iced' ? 'Over ice' : temp === 'hot' ? 'Served hot' : g.title;
        out.push({ id: it.id, name: it.name, ar: it.ar, img: '/assets/menu/' + img + '.webp', from: !!it.options && String(p).indexOf('–') > -1, price: String(p).split('–')[0], kick: kick, row: pageEl.querySelector('.row[data-id="' + it.id + '"]') });
      });
    });
    for (var i = out.length - 1, seed = 20261207 + s.id.length; i > 0; i--) {   // the same order on every device
      seed = (seed * 1664525 + 1013904223) % 4294967296; var j = Math.floor(seed / 4294967296 * (i + 1)), x = out[i]; out[i] = out[j]; out[j] = x;
    }
    out.forEach(function (o) { var im = new Image(); im.src = o.img; });   // ready before they are needed
    return out;
  }
  var pop = document.createElement('div'); pop.className = 'pop';
  pop.innerHTML = '<svg class="pop__burst" viewBox="-150 -150 300 300">' + [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map(function (i) {
    var a = i * Math.PI / 6, r1 = i % 2 ? 112 : 104, r2 = i % 2 ? 128 : 140;
    return '<path d="M' + (Math.cos(a) * r1).toFixed(1) + ' ' + (Math.sin(a) * r1).toFixed(1) + 'L' + (Math.cos(a) * r2).toFixed(1) + ' ' + (Math.sin(a) * r2).toFixed(1) + '"/>';
  }).join('') + '</svg><img class="pop__img" alt=""><div class="pop__t"><p class="pop__k"></p><p class="pop__n"></p><p class="pop__ar ar"></p></div><div class="pop__p"><small>from</small><b></b><span>EGP</span></div>';
  $('.js-hero').appendChild(pop);
  var popImg = pop.querySelector('.pop__img'), popBurst = pop.querySelector('.pop__burst'), popPrice = pop.querySelector('.pop__p'), popNow = null;
  function fillPop(o) {
    if (popNow === o) return; popNow = o;
    popImg.src = o.img; pop.querySelector('.pop__k').textContent = o.kick; pop.querySelector('.pop__n').textContent = o.name; pop.querySelector('.pop__ar').textContent = o.ar;
    popPrice.querySelector('small').style.display = o.from ? '' : 'none'; popPrice.querySelector('b').textContent = o.price;
  }

  /* ---------- build: takeovers (2160 px wide; each screen shows its half) ---------- */
  function cupSvg(id) {
    return '<svg viewBox="-8 -8 116 116"><defs><clipPath id="' + id + '"><path d="M16.72 55.52V27.04H83.28V55.52A33.28 33.28 0 0 1 16.72 55.52Z"/></clipPath>' +
      '<linearGradient id="' + id + 'g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#c7ad91"/><stop offset=".16" stop-color="#2f1a0f"/></linearGradient></defs>' +
      '<circle class="glow" cx="50" cy="58" r="50" fill="#c7ad91" opacity="0"/>' +
      '<g clip-path="url(#' + id + ')"><rect class="liq" x="0" y="88.8" width="100" height="62" fill="url(#' + id + 'g)"/></g>' +
      '<g fill="none" stroke="#f2e9db" stroke-width="5"><path d="M6.2 3.36H93.8"/><path d="M13.36 55.52V23.68H86.64V55.52A36.64 36.64 0 0 1 13.36 55.52Z"/></g></svg>';
  }
  function qr(text) { if (!window.qrcode) return ''; var x = window.qrcode(0, 'M'); x.addData(text); x.make(); return x.createSvgTag({ cellSize: 8, margin: 0, scalable: true }); }
  var CUPX = [250, 540, 830, 1330, 1620, 1910];
  var tk1 = $('.js-tk1'); tk1.className = 'tk tk--card js-tk1';
  tk1.innerHTML = '<div class="tk__w">' +
    '<p class="abs tk__kick" style="left:0;width:1080px;top:150px;text-align:center;color:#c7ad91">The Refill Card</p>' +
    '<p class="abs tk__script t1-a" style="left:0;width:1080px;top:260px;text-align:center">Five cups.</p>' +
    '<p class="abs tk__script t1-b" style="left:1080px;width:1080px;top:170px;text-align:center;line-height:1.05">the sixth<br>is on us.</p>' +
    CUPX.map(function (x, i) {
      return '<div class="cupx t1-cup" style="left:' + (x - 115) + 'px;top:760px">' + cupSvg('tc' + i) + '</div>' +
        (i < 5 ? '<p class="abs t1-num" style="left:' + (x - 60) + 'px;width:120px;top:1010px;text-align:center;font:700 22px/1 Montserrat;letter-spacing:.3em;color:#c7ad91">0' + (i + 1) + '</p>'
          : '<p class="abs t1-onus" style="left:' + (x - 140) + 'px;width:280px;top:990px;text-align:center;font:400 84px/1 Script;color:#f2e9db">on us</p>');
    }).join('') +
    '<p class="abs ar t1-ar" style="left:0;width:1080px;top:1240px;text-align:center;color:#f2e9db">خمس أختام، والسادس علينا</p>' +
    '<p class="abs tk__p t1-p" style="left:140px;width:800px;top:1360px;text-align:center;color:rgba(242,233,219,.8)">One stamp for every drink. Ask at the bar, or scan to get your card.</p>' +
    '<div class="qr t1-qr" style="left:' + (1620 - 230) + 'px;top:1180px;width:460px">' + qr('https://therefillcafe.com/card') + '<p>THEREFILLCAFE.COM/CARD</p></div>' +
    '<p class="abs tk__kick" style="left:1080px;width:1080px;top:1780px;text-align:center;color:#c7ad91">Works in Apple Wallet</p>' +
    '<p class="abs tk__kick" style="left:0;width:1080px;top:1780px;text-align:center;color:#c7ad91">REFILL · El Shorouk</p></div>';

  var tk2 = $('.js-tk2');
  tk2.innerHTML = '<div class="tk__w">' +
    '<p class="abs tk__kick" style="left:96px;top:190px;color:#8a6a4f">Order ahead</p>' +
    '<p class="abs tk__script t2-s" style="left:80px;top:250px;font-size:190px;color:#653d26">skip the line</p>' +
    ['Scan the code', 'Order &amp; pay on your phone', 'We call your name'].map(function (t, i) {
      return '<div class="abs step t2-step" style="left:110px;top:' + (640 + i * 150) + 'px"><b>' + (i + 1) + '</b><span>' + t + '</span></div>';
    }).join('') +
    '<p class="abs ar t2-ar" style="left:96px;width:900px;top:1110px;text-align:left;color:#653d26">اطلب من موبايلك، واستلم من غير طابور</p>' +
    '<div class="notif t2-n" style="left:160px;top:1380px"><span class="notif__ic"><i></i></span><div><b>REFILL <span>now</span></b><p>Order #012: Ready at the bar</p></div></div>' +
    '<p class="abs tk__kick t2-wl" style="left:160px;width:760px;top:1610px;text-align:center;color:#8a6a4f">Add your order to Apple Wallet. We ping you when it’s ready.</p>' +
    '<svg class="abs t2-cup" style="left:' + (1620 - 400) + 'px;top:300px;width:800px;height:800px;overflow:visible" viewBox="0 0 100 100"><g fill="none" stroke="#653d26" stroke-width="3.2"><path d="M6.2 3.36H93.8"/><path d="M13.36 55.52V23.68H86.64V55.52A36.64 36.64 0 0 1 13.36 55.52Z"/></g></svg>' +
    '<div class="qr t2-qr" style="left:' + (1620 - 230) + 'px;top:520px;width:460px;box-shadow:0 20px 50px rgba(101,61,38,.18)">' + qr('https://therefillcafe.com/menu') + '<p>THEREFILLCAFE.COM</p></div>' +
    '<p class="abs tk__big t2-big" style="left:1080px;width:1080px;top:1240px;text-align:center;color:#653d26">Scan.<br>Order.<br>Pick up.</p>' +
    '<p class="abs tk__kick" style="left:1080px;width:1080px;top:1780px;text-align:center;color:#8a6a4f">Card or mobile wallet · Secure by Kashier</p></div>';

  /* ---------- easing ---------- */
  var clamp = function (v, a, b) { return Math.max(a, Math.min(b, v)); };
  var ease = function (x) { x = clamp(x, 0, 1); return 1 - Math.pow(1 - x, 3); };
  var inOut = function (x) { x = clamp(x, 0, 1); return x < .5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2; };
  var win = function (t, a, d) { return ease((t - a) / d); };
  var back = function (x, k) { x = clamp(x, 0, 1); k = k == null ? 1.9 : k; return 1 + (k + 1) * Math.pow(x - 1, 3) + k * Math.pow(x - 1, 2); };   // overshoots, then settles: the "pop"

  /* ---------- render(t) ---------- */
  var secEl = $('.js-sec'), hero = $('.js-hero'), list = $('.js-list'), lastPage = -1;
  function setSec(i) {
    if (i === lastPage) return; lastPage = i;
    var s = pages[i].sec;
    secEl.innerHTML = '<span>0' + (SCREEN === 1 ? i + 1 : i + 3) + ' · ' + esc(s.title) + '</span><span class="ar">' + esc(s.ar) + '</span>';
    hero.style.height = pages[i].heroH + 'px';
    list.style.top = (140 + pages[i].heroH + 44) + 'px';
  }
  function render(t) {
    var loopN = Math.floor(t / LOOP), T = t;
    t = ((t % LOOP) + LOOP) % LOOP;
    var page = t < 31 ? 0 : t < 67 ? 1 : 0, pStart = page === 0 ? (t >= 67 ? 72 : 0) : 36;
    if (t >= 67) pStart = 72;   // page A comes back under the end of the second takeover
    setSec(page);
    var lt = t - pStart; if (lt < -10) lt += LOOP;

    /* list rows rise in, one after another */
    pages.forEach(function (pg, i) {
      var on = i === page;
      pg.el.style.visibility = on ? 'visible' : 'hidden';
      if (!on) return;
      pg.rows.forEach(function (r, k) {
        var e = win(lt, 0.55 + k * 0.045, 0.8);
        r.style.opacity = e; r.style.transform = 'translateY(' + ((1 - e) * 26).toFixed(1) + 'px)';
      });
    });

    /* hero clips: four slots of 6.5 s, cross-faded */
    var off = page === 0 ? 0 : 2, slotF = clamp(lt, 0, 25.99) / SLOT, slot = Math.floor(slotF), within = lt - slot * SLOT;
    CLIPS.forEach(function (c, ci) {
      var el = clipEls[ci], vid = mediaEls[ci], tl = titleEls[ci], k = (ci - off + 4) % 4;   // the slot this clip plays in
      var start = k * SLOT, o = 0;
      if (k === slot) o = k === 0 ? 1 : clamp((lt - start + FADE) / FADE, 0, 1);
      else if (k === slot + 1 && within > SLOT - FADE) o = clamp((within - (SLOT - FADE)) / FADE, 0, 1);
      el.style.opacity = o;
      var local = clamp(lt - start + FADE, 0, 6.5);
      el.style.transform = 'scale(' + (1.06 - 0.06 * clamp(local / 6.5, 0, 1)).toFixed(4) + ')';
      if (CAPTURE) {
        if (o > 0) { var fr = String(Math.min(164, Math.floor(local * 25) + 1)).padStart(3, '0'), src = '/screens/frames/' + c.f + '/' + fr + '.jpg'; if (vid.getAttribute('src') !== src) vid.setAttribute('src', src); }
      } else if (o > 0) {
        var nowMs = Date.now();
        if (vid.paused) {   // start it, and if the browser refuses, ask again once a second (not on every frame)
          if (!vid._ask || nowMs - vid._ask > 1000) {
            vid._ask = nowMs;
            if (vid.readyState >= 1 && local < (vid.duration || 6.5) - 0.3) { try { vid.currentTime = local; } catch (e) { /* not loaded */ } }
            if (vid.ended || (vid.duration && local >= vid.duration - 0.3)) { /* the slot is nearly over: the last frame stays */ }
            else { var pr = vid.play(); if (pr && pr.catch) pr.catch(function () {}); }
          }
        } else if (Math.abs(vid.currentTime - local) > 0.35 && (!vid._seek || nowMs - vid._seek > 1000)) { vid._seek = nowMs; try { vid.currentTime = local; } catch (e) { /* not loaded */ } }
      } else if (!vid.paused) { vid.pause(); }
      else if (vid.classList && vid.classList.contains('is-live') && o === 0 && k !== slot + 1) vid.classList.remove('is-live');
      var te = k === slot ? win(within, 0.4, 0.9) * (1 - win(within, SLOT - 0.5, 0.4)) : 0;
      if (k === 0 && slot === 0) te = win(lt, 0.9, 0.9) * (1 - win(within, SLOT - 0.5, 0.4));
      tl.style.opacity = te; tl.style.transform = 'translateY(' + ((1 - te) * 24).toFixed(1) + 'px)';
      var st = stickEls[ci];   // the price sticker pops a moment after the name
      if (st && te > 0) { var se = k === slot ? back((within - (k === 0 && slot === 0 ? 1.5 : 1.0)) / 0.6, 2.4) : 0; st.style.transform = 'rotate(' + (-9 + (1 - se) * -40).toFixed(1) + 'deg) scale(' + Math.max(0, se).toFixed(3) + ')'; }
    });

    /* pop-ups: from 2 s to 6 s of every clip, a product photo springs out over the picture and its line lights up */
    var pg = pages[page], item = lt >= 0 && lt < 26 && pg.pool.length ? pg.pool[(((loopN * 4 + slot) % pg.pool.length) + pg.pool.length) % pg.pool.length] : null;
    var pa = within - 2.0, pout = clamp((within - 5.75) / 0.4, 0, 1);
    if (!item || pa <= 0 || pout >= 1) { pop.style.opacity = 0; pg.spot.style.opacity = 0; }
    else {
      fillPop(item);
      var e1 = back(pa / 0.65), e2 = back((pa - 0.16) / 0.7, 2.6), e3 = back((pa - 0.4) / 0.55, 3), fade = clamp(pa / 0.25, 0, 1) * (1 - pout);
      pop.style.opacity = fade;
      pop.style.transform = 'translateY(' + ((1 - e1) * 70 + pout * 30).toFixed(1) + 'px) rotate(' + ((1 - e1) * 5).toFixed(2) + 'deg) scale(' + (0.6 + 0.4 * e1 - pout * 0.12).toFixed(3) + ')';
      popImg.style.transform = 'translateY(' + (Math.sin(T * 1.7) * 5).toFixed(1) + 'px) rotate(' + ((1 - e2) * -22 + Math.sin(T * 1.1) * 1.4).toFixed(2) + 'deg) scale(' + Math.max(0, e2).toFixed(3) + ')';
      popPrice.style.transform = 'rotate(' + (10 + (1 - e3) * 60).toFixed(1) + 'deg) scale(' + Math.max(0, e3).toFixed(3) + ')';
      var bz = clamp((pa - 0.12) / 0.6, 0, 1);
      popBurst.style.opacity = bz <= 0 || bz >= 1 ? 0 : (1 - bz) * 0.9; popBurst.style.transform = 'rotate(' + (bz * 18).toFixed(1) + 'deg) scale(' + (0.55 + ease(bz) * 0.7).toFixed(3) + ')';
      if (item.row) {
        var sp = pg.spot, se2 = ease((pa - 0.25) / 0.6);
        sp.style.top = (item.row.offsetTop + 1) + 'px'; sp.style.height = item.row.offsetHeight + 'px';
        sp.style.opacity = se2 * (1 - pout); sp.style.transform = 'scaleX(' + (0.15 + 0.85 * se2).toFixed(3) + ')';
      } else pg.spot.style.opacity = 0;
    }

    /* takeovers: a pour-down reveal in, and out */
    [[tk1, 26], [tk2, 62]].forEach(function (x, n) {
      var el = x[0], a = x[1], l = t - a;
      if (l < 0 || l > 10) { el.style.visibility = 'hidden'; return; }
      el.style.visibility = 'visible';
      var inn = inOut(l / 0.9), out = inOut((l - 9.1) / 0.9);
      el.style.clipPath = l < 9.1 ? 'inset(0 0 ' + ((1 - inn) * 100).toFixed(2) + '% 0)' : 'inset(' + (out * 100).toFixed(2) + '% 0 0 0)';
      if (n === 0) renderCard(l); else renderOrder(l);
    });
  }
  function fade(sel, root, l, a, d, dy) {
    [].forEach.call(root.querySelectorAll(sel), function (el, i) {
      var e = win(l, a + i * 0.12, d || 0.8);
      el.style.opacity = e; el.style.transform = 'translateY(' + ((1 - e) * (dy == null ? 30 : dy)).toFixed(1) + 'px)';
    });
  }
  function renderCard(l) {
    fade('.t1-a', tk1, l, 0.5); fade('.t1-b', tk1, l, 0.8); fade('.t1-ar, .t1-p', tk1, l, 6.0); fade('.t1-num', tk1, l, 1.0, 0.6, 12);
    [].forEach.call(tk1.querySelectorAll('.t1-cup'), function (c, i) {
      var start = 1.4 + i * 0.7, f = inOut((l - start) / 0.55), y = 88.8 - (88.8 - 27.04) * (i === 5 ? 1 : 0.86) * f;
      c.querySelector('.liq').setAttribute('y', y.toFixed(2));
      var pop = i === 5 ? 1 + 0.08 * Math.sin(clamp((l - start - 0.4) / 0.6, 0, 1) * Math.PI) : 1;
      c.style.transform = 'scale(' + pop.toFixed(3) + ')';
      if (i === 5) c.querySelector('.glow').setAttribute('opacity', (0.22 * win(l, start + 0.3, 0.8)).toFixed(3));
    });
    var on = tk1.querySelector('.t1-onus'), e = win(l, 5.2, 0.7); on.style.opacity = e; on.style.transform = 'scale(' + (0.8 + 0.2 * e).toFixed(3) + ')';
    var qe = win(l, 1.6, 0.9), qq = tk1.querySelector('.t1-qr'); qq.style.opacity = qe; qq.style.transform = 'translateY(' + ((1 - qe) * 40).toFixed(1) + 'px)';
  }
  function renderOrder(l) {
    fade('.t2-s', tk2, l, 0.5); fade('.t2-step', tk2, l, 1.3, 0.7, 24); fade('.t2-ar', tk2, l, 2.6);
    var n = tk2.querySelector('.t2-n'), ne = win(l, 4.4, 0.9); n.style.opacity = ne; n.style.transform = 'translateY(' + ((1 - ne) * 80).toFixed(1) + 'px) scale(' + (0.96 + 0.04 * ne).toFixed(3) + ')';
    fade('.t2-wl', tk2, l, 5.2);
    var c = tk2.querySelector('.t2-cup'), ce = win(l, 0.6, 1.2); c.style.opacity = ce; c.style.transform = 'translateY(' + ((1 - ce) * 40).toFixed(1) + 'px)';
    var qq = tk2.querySelector('.t2-qr'), qe = win(l, 1.1, 0.9); qq.style.opacity = qe; qq.style.transform = 'scale(' + (0.9 + 0.1 * qe).toFixed(3) + ')';
    fade('.t2-big', tk2, l, 2.0);
  }

  /* ---------- fit any TV resolution ---------- */
  /* Rotation, for TVs that are mounted upright but whose picture cannot be rotated in their own settings:
     ?rotate=90 turns the picture a quarter turn clockwise, ?rotate=270 the other way, ?rotate=0 never turns it.
     With no ?rotate, a landscape screen is turned 90 automatically and a portrait one is left alone. */
  var ROT = q.has('rotate') ? ((parseInt(q.get('rotate'), 10) || 0) % 360 + 360) % 360 : null;
  function fit() {
    var w = innerWidth, h = innerHeight, tv = $('.js-tv');
    var rot = ROT == null ? (w > h ? 90 : 0) : ROT, side = rot === 90 || rot === 270;
    var s = side ? Math.min(w / 1920, h / 1080) : Math.min(w / 1080, h / 1920);
    document.documentElement.style.cssText = 'width:' + w + 'px;height:' + h + 'px';
    document.body.style.cssText = 'width:' + w + 'px;height:' + h + 'px';
    tv.style.transform = 'translate(' + (w / 2) + 'px,' + (h / 2) + 'px) rotate(' + rot + 'deg) scale(' + s + ') translate(-540px,-960px)';
  }

  if (CAPTURE) { window.__render = render; window.__ready = true; render(0); return; }
  fit(); addEventListener('resize', fit);

  /* ---------- one clock for both screens: the server's ---------- */
  var offset = 0, best = Infinity, bestAt = 0;
  /* ---------- a new menu (published at /admin) or a new version of the site: both screens load it together ----------
     The server says which version is live and when it changed. Each screen works out the same moment from that:
     the middle of the first takeover at least 45 s after the change, when both TVs are covered. */
  var V = M.v || '', reloadAt = 0;
  var JOINS = [31, 67];   // seconds into the loop: the middle of each takeover
  function nextJoin(ms) {
    var s = ms / 1000, base = Math.floor(s / LOOP) * LOOP, c = [base + JOINS[0], base + JOINS[1], base + LOOP + JOINS[0]];
    for (var i = 0; i < c.length; i++) if (c[i] >= s) return c[i] * 1000;
  }
  var want = '';
  /* a version this screen already reloaded for in the last ten minutes is left alone, so it can never reload in a circle */
  function tried(v) { try { var p = (sessionStorage.getItem('refill-screen-v') || '').split('|'); return p[0] === v && Date.now() - +p[1] < 10 * 60 * 1000; } catch (e) { return false; } }
  function refresh() {   // only leave this page when the new one can be reached: a TV must never land on an error page
    fetch('/menu-data.js', { cache: 'no-store' }).then(function (r) { if (!r.ok) throw 0; try { if (want) sessionStorage.setItem('refill-screen-v', want + '|' + Date.now()); } catch (e) { /* private mode */ } location.reload(); })
      .catch(function () { reloadAt = nextJoin(Date.now() + offset + 20000); });
  }
  function sync() {
    var t0 = Date.now();
    fetch('/api/time', { cache: 'no-store' }).then(function (r) { return r.json(); }).then(function (j) {
      var t1 = Date.now(), rtt = t1 - t0;
      if (rtt <= best || t1 - bestAt > 10 * 60 * 1000) { best = rtt; bestAt = t1; offset = j.now + rtt / 2 - t1; }   // keep the steadiest reading, so the picture never jumps
      if (!j.v) return;
      if (!V) V = j.v;
      else if (j.v !== V && !reloadAt && !tried(j.v)) { want = j.v; var now = t1 + offset, at = nextJoin((j.at || now) + 45000); reloadAt = at > now + 1500 ? at : nextJoin(now + 3000); }
    }).catch(function () {});
  }
  sync(); setInterval(sync, 20 * 1000);
  (function loop() {
    var now = Date.now() + offset;
    if (reloadAt && now >= reloadAt) { reloadAt = 0; refresh(); }
    render(now / 1000); requestAnimationFrame(loop);
  })();

  /* keep the screen awake, and start fresh every morning at 04:00 */
  function wake() { if (navigator.wakeLock) navigator.wakeLock.request('screen').catch(function () {}); }
  wake(); document.addEventListener('visibilitychange', function () { if (!document.hidden) wake(); });
  document.addEventListener('click', function () { if (document.documentElement.requestFullscreen && !document.fullscreenElement) document.documentElement.requestFullscreen().catch(function () {}); wake(); });
  setInterval(function () { var h = new Date().getHours(); if (h === 4 && performance.now() > 3600e3 && !reloadAt) reloadAt = nextJoin(Date.now() + offset + 5000); }, 5 * 60 * 1000);
})();
