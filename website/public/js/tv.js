/* REFILL · /tv/1 and /tv/2: the menu screens as one plain video, played by the TV's own video chip (smooth on any TV).
   The video is a recording of /screen/1 or /screen/2 (website/tools/build-tv.js), as many 72-s loops as it takes to show
   every item. Both TVs read the server's clock and play the same moment, so the takeovers line up across the pair.
   The video is only shown while it matches the live menu: after a change in /admin the TV shows the animated page until
   the new recording is ready (a few minutes), then swaps back in the middle of a takeover, where nobody sees the cut.
   ?rotate=270 for a TV turned the other way; a TV whose own picture is upright (a tall window) is handled by itself. */
(function () {
  'use strict';
  var q = new URLSearchParams(location.search);
  var SCREEN = /\/tv\/2/.test(location.pathname) || q.get('s') === '2' ? 2 : 1;
  var ROT = q.get('rotate') === '270' ? 'r270' : 'r90', KEY = SCREEN + '-' + ROT;
  var vids = [document.querySelector('.js-a'), document.querySelector('.js-b')], msg = document.querySelector('.js-msg');
  var live = null, cur = null, next = null, offset = 0, best = Infinity, info = null, blockUntil = 0, lastPoll = 0;

  function fit() { document.documentElement.className = innerHeight > innerWidth ? 'turned' : ''; }
  fit(); addEventListener('resize', fit);
  function say(t) { msg.textContent = t || ''; msg.className = 'msg js-msg' + (t ? ' on' : ''); }
  var now = function () { return Date.now() + offset; };
  var menuOf = function (v) { return String(v || '').split('.')[0]; };
  /* within a takeover (26–36 s and 62–72 s of each 72-s loop), where a cut or a jump cannot be seen */
  function covered() { var t = (now() / 1000) % 72; return (t > 28.5 && t < 34) || (t > 64.5 && t < 70); }
  function pos(d) { return ((now() / 1000) % d + d) % d; }

  /* the animated page, while there is no video for the live menu (or it will not play) */
  function showLive(on) {
    if (on && !live) {
      live = document.createElement('iframe'); live.title = 'REFILL menu';
      live.src = '/screen/' + SCREEN + (q.has('rotate') ? '?rotate=' + q.get('rotate') : '');
      live.onload = function () { live.className = 'on'; };
      document.body.insertBefore(live, msg);
    } else if (!on && live) { live.src = 'about:blank'; live.remove(); live = null; }
  }
  function free(v) { v.className = v.className.replace(' on', ''); try { v.pause(); } catch (e) { /* none */ } v.removeAttribute('src'); v._url = ''; try { v.load(); } catch (e) { /* none */ } }

  /* get the new video ready in the hidden player, then start it at the right moment */
  function prepare(url) {
    var v = vids[0] === cur ? vids[1] : vids[0];
    if (v._url === url) return; free(v);
    v._url = url; v._ready = false; v.muted = true; v.loop = true; v.src = url;
    v.oncanplay = function () { v._ready = true; };
    v.onerror = function () { if (v._url !== url) return; say('The video did not load. Showing the menu page.'); free(v); if (cur === v) cur = null; next = null; blockUntil = Date.now() + 5 * 60000; showLive(true); };
    next = v;
  }
  function start(v) {
    v._startAt = Date.now();
    try { v.currentTime = pos(info.video.duration); } catch (e) { /* not ready */ }
    var p = v.play(); if (p && p.catch) p.catch(function () {});
    v.onplaying = function () {
      v.onplaying = null; v.className += ' on';
      if (cur && cur !== v) free(cur);
      cur = v; next = null; showLive(false); say('');
    };
  }

  function poll() {
    lastPoll = Date.now(); var t0 = Date.now();
    fetch('/api/tv', { cache: 'no-store' }).then(function (r) { return r.json(); }).then(function (j) {
      var rtt = Date.now() - t0; if (rtt < best + 150) { best = Math.min(best, rtt); offset = j.now + rtt / 2 - Date.now(); }
      info = j;
    }).catch(function () { /* keep what is playing */ });
  }

  function tick() {
    if (Date.now() - lastPoll > 60000) poll();
    if (!info) return;
    var vid = info.video, url = vid && vid.files && vid.files[KEY];
    var good = url && menuOf(vid.v) === menuOf(info.live.v) && Date.now() > blockUntil;
    if (!good) {
      if (!cur && !live) showLive(true);
      if (cur && covered()) { free(cur); cur = null; showLive(true); }   // the menu changed: the live page, in the next takeover
      return;
    }
    if (!cur || cur._url !== url) {
      prepare(url);
      if (next && next.onplaying && Date.now() - next._startAt > 10000) next.onplaying = null;   // it did not start: try again
      if (next && next._ready && !next.onplaying && (!cur && !live || covered())) start(next);
      return;
    }
    // the same video on both TVs: put it right if it has drifted, only where nobody sees the jump
    if (!cur.paused && covered() && !cur.seeking) {
      var d = Math.abs(cur.currentTime - pos(vid.duration)); d = Math.min(d, vid.duration - d);
      if (d > 0.6) { try { cur.currentTime = pos(vid.duration); } catch (e) { /* none */ } }
    }
    if (cur.paused && !cur.seeking) { var p = cur.play(); if (p && p.catch) p.catch(function () {}); }
  }
  poll(); setInterval(tick, 500);
  setInterval(function () { best += 50; }, 60000);   // the clock is measured again from time to time
  setInterval(function () { if (new Date().getHours() === 4 && performance.now() > 3600e3) location.reload(); }, 5 * 60 * 1000);
})();
