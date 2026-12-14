/* REFILL · in-store menu screens. Two portrait 43" TVs behind the bar: /screen/1 (drinks) and /screen/2 (bakehouse & kitchen).
   Everything is a function of time, render(t), on one 72-second loop:
     0–26 s   page A   (screen 1: coffee · screen 2: bakehouse)
    26–36 s   takeover across both screens: the Refill Card, its cups filling (as many stamps as the owner set in
              /admin, in their words; when the card is switched off there, "order ahead" plays here instead)
    36–62 s   page B   (screen 1: not coffee · screen 2: kitchen)
    62–72 s   takeover across both screens: order ahead, skip the line
   Above each menu there is a stage with no frame around it. One item at a time steps onto it: its photo floats in, the
   light behind it takes the colour of the item itself, its name is written beside it, a price seal is stamped, and its
   line in the list lights up. After 6.5 s it leaves and the next one arrives in a different arrangement (a ring of
   turning text, an arch, a halo, or a short film playing inside an arch). Each loop shows the next four of the page.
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
  var clipOf = {}; CLIPS.forEach(function (c, i) { clipOf[c.id] = i; });
  var PAGES = SCREEN === 1 ? ['coffee', 'not-coffee'] : ['bakehouse', 'kitchen'];
  var clamp = function (v, a, b) { return Math.max(a, Math.min(b, v)); };
  var mod = function (a, n) { return ((a % n) + n) % n; };

  /* ---------- build: the stage ---------- */
  var tv = $('.js-tv'), hero = $('.js-hero');
  var RING = 'Refill · Specialty coffee · Bakehouse · El Shorouk · ';
  var MOTES = [[-0.50, -0.33, 26], [0.47, -0.41, 18], [0.55, 0.06, 22], [-0.53, 0.20, 16], [0.16, -0.53, 14], [-0.22, -0.52, 20]];   // x, y (of the subject's size), size in px
  var MOTIF = {
    bean: '<svg viewBox="-12 -16 24 32"><ellipse rx="10.5" ry="14.5"/><path d="M-1.5 -13.5C6 -5 -6 5 1.5 13.5" fill="none" stroke="#1f130b" stroke-width="2.2" stroke-linecap="round"/></svg>',
    leaf: '<svg viewBox="-12 -16 24 32"><path d="M0 -15C11 -6 11 7 0 15C-11 7 -11 -6 0 -15Z"/><path d="M0 -10V11" fill="none" stroke="#1f130b" stroke-width="1.6" stroke-linecap="round"/></svg>',
    spark: '<svg viewBox="-12 -16 24 32"><path d="M0 -13C1.6 -4 3 -1.6 11 0C3 1.6 1.6 4 0 13C-1.6 4 -3 1.6 -11 0C-3 -1.6 -1.6 -4 0 -13Z"/></svg>'
  };
  hero.innerHTML = '<div class="scene js-scene">' +
    '<p class="ghost"><span></span></p>' +
    '<div class="sub">' +
      '<div class="sub__disc"></div>' +
      '<svg class="sub__halo" viewBox="-300 -300 600 600"><circle r="296"/><circle r="238"/><circle r="180"/></svg>' +
      '<svg class="sub__ring" viewBox="-300 -300 600 600"><defs><path id="ringp" d="M0 -258a258 258 0 1 1 -0.01 0"/></defs><text><textPath href="#ringp" xlink:href="#ringp" xmlns:xlink="http://www.w3.org/1999/xlink" textLength="1612">' + RING + RING + '</textPath></text></svg>' +
      '<div class="sub__arch"><div class="sub__film"></div></div><div class="sub__line"></div>' +
      '<div class="sub__motes">' + MOTES.map(function () { return '<i></i>'; }).join('') + '</div>' +
      '<div class="sub__shadow"></div><img class="sub__img" alt="">' +
    '</div>' +
    '<div class="seal"><small>from</small><b></b><span>EGP</span></div>' +
    '<div class="cap"><p class="cap__k"><b></b><i></i><span></span></p><p class="cap__n"></p><p class="cap__ar ar"></p><p class="cap__d"></p><p class="cap__f"></p></div>' +
    '</div><div class="ticks"><i><b></b></i><i><b></b></i><i><b></b></i><i><b></b></i></div>';
  var sceneEl = $('.js-scene'), ghost = $('.ghost'), sub = $('.sub'), subImg = $('.sub__img'), subShadow = $('.sub__shadow'), subDisc = $('.sub__disc'),
    subHalo = $('.sub__halo'), subRing = $('.sub__ring'), subArch = $('.sub__arch'), subLine = $('.sub__line'), seal = $('.seal'), cap = $('.cap'),
    capKids = [].slice.call(cap.children), capRule = $('.cap__k i'), capName = $('.cap__n'), ticks = $('.ticks'),
    tickEls = [].slice.call(ticks.querySelectorAll('b')), moteEls = [].slice.call(hero.querySelectorAll('.sub__motes i')), moodEls = [].slice.call(document.querySelectorAll('.mood'));

  /* The films: a still photo with the video on top. The video is only shown once it is really playing, so a browser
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
      // no file yet: hold() gives one only to the film on stage and the next one (TVs have one or two video decoders)
      var live = function () { if (!el.paused && el.readyState >= 2) el.classList.add('is-live'); };
      el.addEventListener('playing', live); el.addEventListener('timeupdate', live);
      ['error', 'emptied', 'abort'].forEach(function (ev) { el.addEventListener(ev, function () { el.classList.remove('is-live'); }); });
      // a TV that will not play a film from memory gets it from the website instead
      el.addEventListener('error', function () { var ci = CLIPS.indexOf(c); if (el._src && el._src.indexOf('blob:') === 0) { clipUrl[ci] = '/assets/screens/' + c.f + '.mp4?v=720'; el._src = null; } });
    }
    box.appendChild(el); mediaEls.push(el);
    $('.sub__film').appendChild(box); return box;
  });

  /* Each film (560×720, about 1 MB) is downloaded once, one after another, and kept in memory: a film then starts at once
     from memory instead of loading from the internet every time it comes on stage. */
  var clipUrl = CLIPS.map(function (c) { return '/assets/screens/' + c.f + '.mp4?v=720'; });
  (function grab(i) {
    if (CAPTURE || i >= CLIPS.length || !window.fetch || !window.URL || !URL.createObjectURL) return;
    fetch(clipUrl[i]).then(function (r) { if (!r.ok) throw 0; return r.blob(); })
      .then(function (bl) { if (bl.size > 10000) clipUrl[i] = URL.createObjectURL(bl); }, function () { /* keeps the address */ })
      .then(function () { setTimeout(function () { grab(i + 1); }, 300); });
  })(0);
  /* only the film on stage and the one coming next hold a file; the others give their decoder back */
  function hold(vid, ci, on) {
    if (on) {
      if (!vid._src || (vid._src !== clipUrl[ci] && vid.paused)) { vid._src = clipUrl[ci]; vid.src = clipUrl[ci]; vid._ask = 0; vid._fixed = false; }
    } else if (vid._src) {
      vid._src = null; vid._fixed = false; vid.classList.remove('is-live');
      try { vid.pause(); } catch (e) { /* none */ }
      vid.removeAttribute('src'); try { vid.load(); } catch (e) { /* none */ }
    }
  }

  /* The colour of the light behind an item is read from its own photo: the hue of its most vivid part
     (matcha turns the stage green, berries plum, coffee and pastry warm brown). */
  var tones = {};
  function tone(src) {
    if (tones[src]) return tones[src];
    var tn = tones[src] = { h: 28 }, im = new Image();
    im.onload = function () {
      try {
        var c = document.createElement('canvas'); c.width = c.height = 24; var x = c.getContext('2d'); x.drawImage(im, 0, 0, 24, 24);
        var d = x.getImageData(0, 0, 24, 24).data, bins = [], all = 0, i, k;
        for (k = 0; k < 24; k++) bins.push({ w: 0, x: 0, y: 0 });   // 24 slices of the colour wheel
        for (i = 0; i < d.length; i += 4) {
          if (d[i + 3] < 128) continue;
          var r = d[i] / 255, g = d[i + 1] / 255, b = d[i + 2] / 255, mx = Math.max(r, g, b), dl = mx - Math.min(r, g, b); if (dl < 0.1) continue;
          var h = mod((mx === r ? (g - b) / dl : mx === g ? (b - r) / dl + 2 : (r - g) / dl + 4) * 60, 360), wt = dl * dl * mx, bn = bins[Math.floor(h / 15) % 24];
          bn.w += wt; bn.x += Math.cos(h * Math.PI / 180) * wt; bn.y += Math.sin(h * Math.PI / 180) * wt; all += wt;
        }
        if (all < 0.4) return;
        /* cups, crusts and coffee are brown in nearly every photo. A colour that is not brown wins when it holds a fair share. */
        var around = function (c) { var o = { w: 0, x: 0, y: 0 }; [c - 1, c, c + 1].forEach(function (j) { var q = bins[mod(j, 24)]; o.w += q.w; o.x += q.x; o.y += q.y; }); return o; };
        var best = null, brown = { w: 0, x: 0, y: 0 };
        for (k = 0; k < 24; k++) {
          if (k >= 1 && k <= 3) { brown.w += bins[k].w; brown.x += bins[k].x; brown.y += bins[k].y; continue; }   // 15–60°
          var o = around(k); if (!best || o.w > best.w) best = o;
        }
        var pick = best && best.w > all * 0.24 ? best : brown.w ? brown : best;
        tn.h = Math.round(mod(Math.atan2(pick.y, pick.x) * 180 / Math.PI, 360));
      } catch (e) { /* the warm brown stays */ }
    };
    im.src = src; return tn;
  }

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
    var pg = { el: el, sec: s, heroH: heroH, rows: [].slice.call(el.querySelectorAll('.grp__h, .row, .xs')), spot: el.querySelector('.spot') };
    cast(pg); return pg;
  });

  /* ---------- who steps onto the stage: every item of the page that has a price and a photo (or a film) ----------
     An item can have several faces: hot and iced, or one per flavour. It shows the next face each time its turn comes round. */
  function cast(pg) {
    var s = pg.sec, n = 0; pg.films = []; pg.photos = [];
    s.groups.forEach(function (g) {
      g.items.forEach(function (it) {
        var tags = it.tags || []; if (tags.indexOf('soon') > -1) return;
        n++; if (tags.indexOf('out') > -1) return;
        var e = { it: it, g: g, num: (n < 10 ? '0' : '') + n, row: pg.el.querySelector('.row[data-id="' + it.id + '"]'), faces: [],
          motif: /matcha|tea/.test(it.id + ' ' + g.id) ? 'leaf' : s.id === 'coffee' || /mocha|coffee|frappe$/.test(it.id) ? 'bean' : 'spark' };
        var t0 = (it.serve || [null])[0];
        if (clipOf[it.id] != null) {
          var c = CLIPS[clipOf[it.id]], p = it.options ? range(it) : price(it, c.t || t0);
          if (p == null) return;
          e.faces.push({ film: clipOf[it.id], temp: c.t || t0, p: String(p).split('–')[0], from: String(p).indexOf('–') > -1, src: '/assets/screens/' + c.f + '.jpg' });
          pg.films.push(e); return;
        }
        if (it.options) {
          var seen = {};
          it.options.forEach(function (o, oi) { var p = price(it, t0, oi); if (!o[1] || seen[o[1]] || p == null) return; seen[o[1]] = 1; e.faces.push({ img: o[1], opt: oi, temp: t0, p: p }); });
        } else (it.serve || [null]).forEach(function (tp) {
          var img = tp === 'iced' ? it.iced : tp === 'hot' ? it.img : it.img || it.iced, p = price(it, tp);
          if (img && p != null) e.faces.push({ img: img, temp: tp, p: p });
        });
        if (!e.faces.length) return;
        e.faces.forEach(function (f) { f.src = '/assets/menu/' + f.img + '.webp'; });
        pg.photos.push(e);
      });
    });
    for (var P = pg.photos, i = P.length - 1, seed = 20261207 + s.id.length; i > 0; i--) {   // the same order on every device
      seed = (seed * 1664525 + 1013904223) % 4294967296; var j = Math.floor(seed / 4294967296 * (i + 1)), x = P[i]; P[i] = P[j]; P[j] = x;
    }
    pg.films.concat(pg.photos).forEach(function (e) { e.faces.forEach(function (f) { f.tone = tone(f.src); }); });   // loaded, and their colour read, before they are needed
  }

  /* The scene for one slot of one loop: who, which face, which side, which arrangement. Worked out from the clock alone,
     so two TVs showing the same screen always agree. One film per page per loop (when the page has any), in slot 1 or 3. */
  var sceneCache = {}, cacheN = null;
  function sceneFor(pi, n, slot) {
    if (cacheN !== n) { cacheN = n; sceneCache = {}; }
    var key = pi + '.' + slot; if (key in sceneCache) return sceneCache[key];
    var pg = pages[pi], F = pg.films, P = pg.photos, e, turn = 0, k, variant;
    if (!F.length && !P.length) return (sceneCache[key] = null);
    var fs = F.length ? (mod(n, 2) ? 2 : 0) : -1;
    if (slot === fs || !P.length) { k = slot === fs ? n : n * 4 + slot; e = F[mod(k, F.length)]; variant = 'film'; }
    else { k = n * (F.length ? 3 : 4) + (F.length && slot > fs ? slot - 1 : slot); e = P[mod(k, P.length)]; turn = Math.floor(k / P.length); variant = ['ring', 'arch', 'halo'][mod(k, 3)]; }
    var H = pg.heroH, right = mod(slot + n, 2) === 0, S = clamp(H - 40, 480, H >= 700 ? 570 : 520);
    var sc = { e: e, f: e.faces[mod(turn, e.faces.length)], variant: variant, film: variant === 'film', right: right, H: H, S: S,
      cx: right ? 1080 - 46 - S / 2 : 46 + S / 2, cy: Math.round(H / 2 + 4), h: null };
    return (sceneCache[key] = sc);
  }
  /* colours of a scene, from the hue of its photo */
  function dress(sc) {
    var h = sc.f.tone.h; if (sc.h === h) return sc; sc.h = h;
    var green = h > 58 && h < 175, sat = green ? 34 : 46;
    var hd = h >= 20 && h <= 58 ? 22 + (h - 20) * 0.2 : h > 58 && h <= 110 ? 96 + (h - 85) * 0.3 : h;   // dark yellow turns olive: caramel and mango stay a warm brown, matcha a clear green
    sc.acc = 'hsl(' + h + ',' + (green ? 42 : 56) + '%,' + (green ? 70 : 73) + '%)';
    sc.t1 = 'hsl(' + hd + ',' + sat + '%,33%)'; sc.t2 = 'hsl(' + hd + ',' + sat + '%,19%)'; h = hd;
    var y = 140 + sc.cy;
    sc.mood = 'radial-gradient(760px 600px at ' + sc.cx + 'px ' + y + 'px, hsla(' + h + ',' + sat + '%,34%,.95) 0%, hsla(' + h + ',' + sat + '%,20%,.7) 46%, hsla(' + h + ',' + sat + '%,14%,0) 100%), ' +
      'linear-gradient(180deg, hsl(' + h + ',' + (sat - 8) + '%,15%) 0px, hsl(' + h + ',' + (sat - 8) + '%,12%) ' + Math.round(140 + sc.H * 0.6) + 'px, hsla(' + h + ',' + (sat - 8) + '%,10%,0) ' + (140 + sc.H + 150) + 'px)';
    return sc;
  }

  /* fill the stage with a scene (once, as it arrives; everything is still hidden at that moment) */
  var shown = null, shownH = null, litRow = null;
  function fitName(el, text, maxW) {
    var width = function (html) { el.innerHTML = '<span>' + html + '</span>'; return el.firstChild.offsetWidth * 1.05; };
    el.style.fontSize = '100px';
    var one = width(esc(text)), size = Math.min(124, maxW / one * 100);
    if (size >= 84 || text.indexOf(' ') < 0) { el.style.fontSize = Math.max(52, size).toFixed(1) + 'px'; return; }
    var words = text.split(' '), best = null;
    for (var i = 1; i < words.length; i++) {
      var a = esc(words.slice(0, i).join(' ')), b = esc(words.slice(i).join(' ')), wd = Math.max(width(a), width(b));
      if (!best || wd < best.w) best = { w: wd, html: a + '<br>' + b };
    }
    el.innerHTML = '<span>' + best.html + '</span>'; el.style.fontSize = clamp(maxW / best.w * 100, 52, 108).toFixed(1) + 'px';
  }
  function fill(sc) {
    var e = sc.e, f = sc.f, it = e.it, S = sc.S, dir = sc.right ? 1 : -1, both = it.serve && it.serve.length > 1;
    tv.style.setProperty('--acc', sc.acc); tv.style.setProperty('--t1', sc.t1); tv.style.setProperty('--t2', sc.t2);
    sub.className = 'sub sub--' + sc.variant;
    sub.style.left = (sc.cx - S / 2) + 'px'; sub.style.top = (sc.cy - S / 2) + 'px'; sub.style.width = sub.style.height = S + 'px';
    if (!sc.film && subImg.getAttribute('src') !== f.src) subImg.setAttribute('src', f.src);
    if (sub._motif !== e.motif) { sub._motif = e.motif; moteEls.forEach(function (m, i) { m.innerHTML = MOTIF[e.motif]; m.style.width = MOTES[i][2] + 'px'; m.style.height = (MOTES[i][2] * 4 / 3) + 'px'; }); }
    /* the big word behind: the last word of the name */
    var word = it.name.split(' ').pop(); if (word.length < 3) word = it.name;
    var gs = ghost.firstChild; ghost.style.fontSize = '100px'; gs.textContent = word;
    var gsz = clamp(1010 / gs.offsetWidth * 100, 130, 330); ghost.style.fontSize = gsz.toFixed(0) + 'px'; ghost.style.top = (sc.cy - gsz * 0.56) + 'px';
    /* price seal, on the outer lower corner of the subject */
    seal.style.left = (sc.cx + dir * S * (sc.film ? 0.36 : 0.34)) + 'px'; seal.style.top = (sc.cy + S * 0.31) + 'px';
    seal.querySelector('small').style.display = f.from ? '' : 'none'; seal.querySelector('b').textContent = f.p;
    /* the words beside it */
    var capW = Math.round(1080 - 64 - 46 - S * (sc.film ? 0.87 : 0.95) - 26);
    cap.className = 'cap' + (sc.right ? '' : ' cap--r');
    cap.style.left = sc.right ? '64px' : 'auto'; cap.style.right = sc.right ? 'auto' : '64px'; cap.style.width = capW + 'px'; cap.style.height = (sc.H - 30) + 'px';
    capKids[0].firstChild.textContent = 'N° ' + e.num; capKids[0].lastChild.textContent = ((it.tags || []).indexOf('new') > -1 ? 'New · ' : '') + e.g.title;
    fitName(capName, (f.temp === 'iced' && both ? 'Iced ' : '') + it.name, capW);
    capKids[2].textContent = it.ar || ''; capKids[3].textContent = it.desc || '';
    var line = '';
    if (it.options) line = it.options.map(function (o, oi) { return f.opt === oi ? '<b>' + esc(o[0]) + '</b>' : esc(o[0]); }).join(' · ');
    else if (both) { var ph = price(it, 'hot'), pi = price(it, 'iced'), diff = ph !== pi; line = ['hot', 'iced'].map(function (tp) { var tx = (tp === 'hot' ? 'Hot' : 'Iced') + (diff ? ' ' + (tp === 'hot' ? ph : pi) : ''); return f.temp === tp ? '<b>' + tx + '</b>' : tx; }).join(' · '); }
    else if (f.temp) line = '<b>' + (f.temp === 'hot' ? 'Served hot' : 'Over ice') + '</b>';
    capKids[4].innerHTML = line; capKids[4].style.display = line ? '' : 'none'; capKids[3].style.display = it.desc ? '' : 'none';
    /* its line in the list */
    var pg = pages[sc.page];
    if (e.row) { pg.spot.style.top = (e.row.offsetTop + 1) + 'px'; pg.spot.style.height = e.row.offsetHeight + 'px'; }
  }
  function light(row) { if (litRow === row) return; if (litRow) litRow.classList.remove('is-on'); litRow = row; if (row) row.classList.add('is-on'); }
  if (document.fonts && document.fonts.load) { document.fonts.load('100px Script').then(function () { shown = null; }, function () {}); document.fonts.ready.then(function () { shown = null; }); }   // names are measured to fit: again once the script font is in

  /* ---------- build: takeovers (2160 px wide; each screen shows its half) ---------- */
  function cupSvg(id) {
    return '<svg viewBox="-8 -8 116 116"><defs><clipPath id="' + id + '"><path d="M16.72 55.52V27.04H83.28V55.52A33.28 33.28 0 0 1 16.72 55.52Z"/></clipPath>' +
      '<linearGradient id="' + id + 'g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#c7ad91"/><stop offset=".16" stop-color="#2f1a0f"/></linearGradient></defs>' +
      '<circle class="glow" cx="50" cy="58" r="50" fill="#c7ad91" opacity="0"/>' +
      '<g clip-path="url(#' + id + ')"><rect class="liq" x="0" y="88.8" width="100" height="62" fill="url(#' + id + 'g)"/></g>' +
      '<g fill="none" stroke="#f2e9db" stroke-width="5"><path d="M6.2 3.36H93.8"/><path d="M13.36 55.52V23.68H86.64V55.52A36.64 36.64 0 0 1 13.36 55.52Z"/></g></svg>';
  }
  function qr(text) { if (!window.qrcode) return ''; var x = window.qrcode(0, 'M'); x.addData(text); x.make(); return x.createSvgTag({ cellSize: 8, margin: 0, scalable: true }); }
  /* The card as the owner set it: K.of stamps and one cup on us, half of the row on each screen (five stamps: three and three). */
  var K = M.card || { on: true, of: 5, title: ['Five cups.', 'The sixth is on us.'], ar: 'خمس أختام، والسادس علينا', how: 'One stamp for every drink' };
  var NC = K.of + 1, LEFTN = Math.ceil(NC / 2), CSTEP = Math.min(290, 960 / LEFTN), CSIZE = Math.round(Math.min(230, CSTEP * 0.8)), CTOP = 760 + (230 - CSIZE) / 2, CK = Math.max(CSIZE / 230, 0.72);
  var CUPX = []; for (var ci = 0; ci < NC; ci++) CUPX.push(ci < LEFTN ? 540 + (ci - (LEFTN - 1) / 2) * CSTEP : 1620 + (ci - LEFTN - (NC - LEFTN - 1) / 2) * CSTEP);
  var CFILL = Math.min(0.7, 3.5 / (NC - 1));   // seconds between one cup filling and the next: the row is always full by 5 s
  var tkEsc = function (s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;'); };
  var tkFit = function (s) { return Math.min(200, Math.round(2100 / Math.max(1, s.length))); };   // script lines stay inside one screen
  var T1A = K.title[0], T1B = (K.title[1].charAt(0).toLowerCase() + K.title[1].slice(1)).split(' is on us');
  var tk1 = $('.js-tk1'); tk1.className = 'tk tk--card js-tk1';
  tk1.innerHTML = '<div class="tk__w">' +
    '<p class="abs tk__kick" style="left:0;width:1080px;top:150px;text-align:center;color:#c7ad91">The Refill Card</p>' +
    '<p class="abs tk__script t1-a" style="left:0;width:1080px;top:260px;text-align:center;font-size:' + tkFit(T1A) + 'px">' + tkEsc(T1A) + '</p>' +
    '<p class="abs tk__script t1-b" style="left:1080px;width:1080px;top:170px;text-align:center;line-height:1.05;font-size:' + tkFit(T1B[0]) + 'px">' + tkEsc(T1B[0]) + '<br>is on us.</p>' +
    CUPX.map(function (x, i) {
      return '<div class="cupx t1-cup" style="left:' + (x - CSIZE / 2) + 'px;top:' + CTOP + 'px;width:' + CSIZE + 'px;height:' + CSIZE + 'px">' + cupSvg('tc' + i) + '</div>' +
        (i < NC - 1 ? '<p class="abs t1-num" style="left:' + (x - 60) + 'px;width:120px;top:' + (CTOP + CSIZE + 20) + 'px;text-align:center;text-indent:.3em;font:700 ' + Math.round(22 * CK) + 'px/1 Montserrat;letter-spacing:.3em;color:#c7ad91">' + (i < 9 ? '0' : '') + (i + 1) + '</p>'
          : '<p class="abs t1-onus" style="left:' + (x - 140) + 'px;width:280px;top:' + (CTOP + CSIZE) + 'px;text-align:center;font:400 ' + Math.round(84 * CK) + 'px/1 Script;color:#f2e9db">on us</p>');
    }).join('') +
    '<p class="abs ar t1-ar" style="left:0;width:1080px;top:1240px;text-align:center;color:#f2e9db">' + tkEsc(K.ar) + '</p>' +
    '<p class="abs tk__p t1-p" style="left:140px;width:800px;top:1360px;text-align:center;color:rgba(242,233,219,.8)">' + tkEsc(K.how) + '. Ask at the bar, or scan to get your card.</p>' +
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
  var ease = function (x) { x = clamp(x, 0, 1); return 1 - Math.pow(1 - x, 3); };
  var inOut = function (x) { x = clamp(x, 0, 1); return x < .5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2; };
  var win = function (t, a, d) { return ease((t - a) / d); };
  var back = function (x, k) { x = clamp(x, 0, 1); k = k == null ? 1.9 : k; return 1 + (k + 1) * Math.pow(x - 1, 3) + k * Math.pow(x - 1, 2); };   // overshoots, then settles: the "pop"

  /* ---------- render(t) ---------- */
  var secEl = $('.js-sec'), list = $('.js-list'), lastPage = -1, moodCss = ['', ''];
  function setSec(i) {
    if (i === lastPage) return; lastPage = i;
    var s = pages[i].sec;
    secEl.innerHTML = '<span>0' + (SCREEN === 1 ? i + 1 : i + 3) + ' · ' + esc(s.title) + '</span><span class="ar">' + esc(s.ar) + '</span>';
    hero.style.height = pages[i].heroH + 'px';
    list.style.top = (140 + pages[i].heroH + 44) + 'px';
  }
  function setMood(i, sc) {
    var css = sc ? dress(sc).mood : '';
    if (moodCss[i] !== css) { moodCss[i] = css; moodEls[i].style.background = css || 'none'; moodEls[i].style.opacity = css ? 1 : 0; }
  }
  /* which film is on stage at a moment (the same sums as render), so the next one can get its file a little early */
  function filmAt(t) {
    var n = Math.floor(t / LOOP); t = ((t % LOOP) + LOOP) % LOOP;
    var page = t < 31 ? 0 : t < 67 ? 1 : 0, pStart = page === 0 ? (t >= 67 ? 72 : 0) : 36;
    if (t >= 67) pStart = 72;
    var lt = t - pStart; if (lt < -10) lt += LOOP;
    if (!(lt >= 0 && lt < 26) || !pages[page]) return -1;
    var s = sceneFor(page, n, Math.floor(clamp(lt, 0, 25.99) / SLOT));
    return s && s.film ? s.f.film : -1;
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

    /* the stage: four scenes of 6.5 s */
    var pg = pages[page], live = lt >= 0 && lt < 26, slot = Math.floor(clamp(lt, 0, 25.99) / SLOT), w = lt - slot * SLOT;
    var sc = live ? sceneFor(page, loopN, slot) : null;
    if (sc) { sc.page = page; dress(sc); }

    /* the light: the new colour opens as a circle from where the item stands, over the colour before it */
    setMood(0, lt >= 26 ? sceneFor(page, loopN, 3) : sc && slot > 0 ? sceneFor(page, loopN, slot - 1) : null);
    setMood(1, sc);
    if (sc) { var mr = inOut(w / 1.1); moodEls[1].style.clipPath = mr >= 1 ? 'none' : 'circle(' + (mr * 1500).toFixed(0) + 'px at ' + sc.cx + 'px ' + (140 + sc.cy) + 'px)'; }

    if (sc && (sc !== shown || sc.h !== shownH)) { shown = sc; shownH = sc.h; fill(sc); }
    if (!sc) shown = null;
    sceneEl.style.visibility = sc ? 'visible' : 'hidden';
    var te = win(lt, 0.4, 0.8) * (1 - win(lt, 25.6, 0.4)); ticks.style.opacity = live ? te : 0;
    tickEls.forEach(function (b, i) { b.style.transform = 'scaleX(' + (!live ? 0 : i < slot ? 1 : i === slot ? clamp(w / SLOT, 0, 1) : 0).toFixed(4) + ')'; });

    /* films: only the one on stage plays */
    var soon = CAPTURE ? -1 : filmAt(T + 2.5);
    CLIPS.forEach(function (c, ci) {
      var el = clipEls[ci], vid = mediaEls[ci], o = sc && sc.film && sc.f.film === ci ? 1 : 0, local = clamp(w, 0, 6.5);
      el.style.opacity = o;
      if (!CAPTURE) hold(vid, ci, o > 0 || ci === soon);
      if (CAPTURE) {
        if (o > 0) { var fr = String(Math.min(164, Math.floor(local * 25) + 1)).padStart(3, '0'), src = '/screens/frames/' + c.f + '/' + fr + '.jpg'; if (vid.getAttribute('src') !== src) vid.setAttribute('src', src); }
      } else if (o > 0) {
        var nowMs = Date.now();
        if (vid.paused) {   // start it, and if the browser refuses, ask again once a second (not on every frame)
          if (!vid._ask || nowMs - vid._ask > 1000) {
            vid._ask = nowMs;
            if (vid.ended || (vid.duration && local >= vid.duration - 0.3)) { /* the slot is nearly over: the last frame stays */ }
            else {
              // a jump costs a slow TV a stall, so only when the film starts well after its moment
              if (vid.readyState >= 1 && local > 0.6 && Math.abs(vid.currentTime - local) > 0.6) { try { vid.currentTime = local; } catch (e) { /* not loaded */ } }
              var pr = vid.play(); if (pr && pr.catch) pr.catch(function () {});
            }
          }
        } else if (!vid._fixed && vid.readyState >= 3 && Math.abs(vid.currentTime - local) > 1.5) {
          // it plays on by itself; a film far behind the clock is put right once, never chased every second
          vid._fixed = true; try { vid.currentTime = local; } catch (e) { /* not loaded */ }
        }
      } else if (!vid.paused) { vid.pause(); }
      else if (vid.classList && vid.classList.contains('is-live')) vid.classList.remove('is-live');
    });

    if (!sc) { pg.spot.style.opacity = 0; light(null); }
    else {
      var dir = sc.right ? 1 : -1, x = clamp((w - 5.85) / 0.6, 0, 1), out = x * x, vis = 1 - out;   // out: the scene leaves
      var bob = Math.sin(T * 1.5) * 6, fadeIn = function (a) { return clamp((w - a) / 0.3, 0, 1) * vis; };
      /* what stands behind the item */
      var e1 = back((w - 0.12) / 0.85, 1.3), s1 = (Math.max(0, e1) * (1 - 0.12 * out)).toFixed(4), o1 = fadeIn(0.12);
      if (sc.variant === 'ring') {
        subDisc.style.opacity = o1; subDisc.style.transform = 'scale(' + s1 + ')';
        subRing.style.opacity = fadeIn(0.3) * 0.9; subRing.style.transform = 'rotate(' + ((T * 7 * dir) % 360).toFixed(2) + 'deg) scale(' + (0.7 + 0.3 * ease((w - 0.3) / 0.9)).toFixed(4) + ')';
      } else if (sc.variant === 'halo') {
        subDisc.style.opacity = o1; subDisc.style.transform = 'translate(' + (-dir * 13) + '%,-12%) scale(' + (s1 * 0.62).toFixed(4) + ')';
        subHalo.style.opacity = fadeIn(0.25) * 0.42; subHalo.style.transform = 'scale(' + ((0.6 + 0.4 * ease((w - 0.25) / 1.2)) * (1 + 0.012 * Math.sin(T * 1.2))).toFixed(4) + ')';
      } else {
        var ea = ease((w - 0.1) / 0.95), ya = ((1 - ea) * 90 + out * 30).toFixed(1);
        subArch.style.opacity = subLine.style.opacity = clamp((w - 0.1) / 0.35, 0, 1) * vis;
        subArch.style.transform = 'translateY(' + ya + 'px)'; subLine.style.transform = 'translateY(' + ya + 'px) scale(' + (0.94 + 0.06 * ease((w - 0.5) / 0.9)).toFixed(4) + ')';
      }
      /* the item itself springs in, floats, and lifts away */
      if (!sc.film) {
        var e2 = back((w - 0.3) / 0.9, 1.7);
        subImg.style.opacity = fadeIn(0.3);
        subImg.style.transform = 'translateY(' + ((1 - e2) * 80 + bob - out * 50).toFixed(1) + 'px) rotate(' + ((1 - e2) * dir * -15 + Math.sin(T * 1.1) * 1.2).toFixed(2) + 'deg) scale(' + (0.5 + 0.5 * e2 - 0.08 * out).toFixed(4) + ')';
        subShadow.style.opacity = clamp((w - 0.55) / 0.5, 0, 1) * vis * 0.6; subShadow.style.transform = 'scaleX(' + (1 - bob * 0.006).toFixed(4) + ')';
      }
      moteEls.forEach(function (m, i) {
        var em = back((w - 0.7 - i * 0.08) / 0.6, 2.2), p = MOTES[i];
        m.style.opacity = em <= 0 ? 0 : vis * (0.35 + 0.1 * (i % 3));
        m.style.transform = 'translate(' + (p[0] * sc.S * (sc.film ? 0.86 : 1) + Math.sin(T * 0.55 + i * 1.7) * 9).toFixed(1) + 'px,' + (p[1] * sc.S + Math.cos(T * 0.45 + i * 2.3) * 11 - out * 30).toFixed(1) + 'px) rotate(' + ((i * 67 + T * (i % 2 ? 9 : -7)) % 360).toFixed(1) + 'deg) scale(' + Math.max(0, em).toFixed(3) + ')';
      });
      /* the big word drifts behind */
      var g = ease((w - 0.1) / 1.2);
      ghost.style.opacity = g * vis * 0.17; ghost.style.transform = 'translateX(' + (-dir * ((1 - g) * 150 + w * 9 - 30)).toFixed(1) + 'px)';
      /* the words arrive line by line */
      capKids.forEach(function (el, k) {
        var e = ease((w - 0.5 - k * 0.11) / 0.75);
        el.style.opacity = e * vis; el.style.transform = 'translateY(' + ((1 - e) * 30 - out * 18).toFixed(1) + 'px)';
      });
      capRule.style.transform = 'scaleX(' + ease((w - 0.7) / 0.8).toFixed(4) + ')';
      /* the price is stamped */
      var e3 = back((w - 1.15) / 0.6, 2.6);
      seal.style.transform = 'rotate(' + (dir * (-9 + (1 - e3) * -50)).toFixed(1) + 'deg) scale(' + (Math.max(0, e3) * (1 - out)).toFixed(4) + ')';
      /* and its line in the list lights up */
      if (sc.e.row) {
        var se = ease((w - 0.6) / 0.6);
        pg.spot.style.opacity = se * vis; pg.spot.style.transform = 'scaleX(' + (0.15 + 0.85 * se).toFixed(3) + ')';
        light(w > 0.7 && w < 5.95 ? sc.e.row : null);
      } else { pg.spot.style.opacity = 0; light(null); }
    }

    /* takeovers: a pour-down reveal in, and out */
    (K.on ? [[tk1, [26], renderCard], [tk2, [62], renderOrder]] : [[tk1, [], renderCard], [tk2, [26, 62], renderOrder]]).forEach(function (x) {
      var el = x[0], l = -1; x[1].forEach(function (a) { if (t - a >= 0 && t - a <= 10) l = t - a; });
      if (l < 0) { el.style.visibility = 'hidden'; return; }
      el.style.visibility = 'visible';
      var inn = inOut(l / 0.9), out = inOut((l - 9.1) / 0.9);
      el.style.clipPath = l < 9.1 ? 'inset(0 0 ' + ((1 - inn) * 100).toFixed(2) + '% 0)' : 'inset(' + (out * 100).toFixed(2) + '% 0 0 0)';
      x[2](l);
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
      var last = i === NC - 1, start = 1.4 + i * CFILL, f = inOut((l - start) / 0.55), y = 88.8 - (88.8 - 27.04) * (last ? 1 : 0.86) * f;
      c.querySelector('.liq').setAttribute('y', y.toFixed(2));
      var pop = last ? 1 + 0.08 * Math.sin(clamp((l - start - 0.4) / 0.6, 0, 1) * Math.PI) : 1;
      c.style.transform = 'scale(' + pop.toFixed(3) + ')';
      if (last) c.querySelector('.glow').setAttribute('opacity', (0.22 * win(l, start + 0.3, 0.8)).toFixed(3));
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
    var w = innerWidth, h = innerHeight;
    var rot = ROT == null ? (w > h ? 90 : 0) : ROT, side = rot === 90 || rot === 270;
    var s = side ? Math.min(w / 1920, h / 1080) : Math.min(w / 1080, h / 1920);
    document.documentElement.style.cssText = 'width:' + w + 'px;height:' + h + 'px';
    document.body.style.cssText = 'width:' + w + 'px;height:' + h + 'px';
    tv.style.transform = 'translate(' + (w / 2) + 'px,' + (h / 2) + 'px) rotate(' + rot + 'deg) scale(' + s + ') translate(-540px,-960px)';
  }

  if (CAPTURE) {
    window.__render = render; window.__ready = true;
    window.__pages = pages.map(function (pg) { return { films: pg.films.length, photos: pg.photos.length }; });   // how many loops show every item: tools/build-tv.js
    render(0); return;
  }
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
