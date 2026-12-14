/* REFILL · /tv/1 and /tv/2: the in-store menu screens as a plain video, for TVs that stutter on the animated page.
   The videos are recorded on GitHub from the live menu (website/tools/build-tv.js, .github/workflows/tv-screens.yml) and
   published as files of the release "screens"; tv.json there says which menu version they show.
   GET /api/tv → { now, live: {v, at}, video: tv.json or null }. The TV page plays the video only while its version is
   the live one, so a price changed in /admin is never shown wrong: until the new video is ready the TV shows the
   animated page. Zero dependencies. */
'use strict';
const https = require('https');

const MANIFEST = process.env.TV_MANIFEST_URL || 'https://github.com/AdhamezzRz/refill/releases/download/screens/tv.json';
let cache = { at: 0, data: null }, busy = null;

function get(url, hops = 5) {
  return new Promise((ok, no) => {
    const lib = url.startsWith('http:') ? require('http') : https;
    const req = lib.get(url, { timeout: 10000, headers: { 'User-Agent': 'refill-tv/1', Accept: 'application/json' } }, res => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location && hops > 0) { res.resume(); return get(new URL(res.headers.location, url).href, hops - 1).then(ok, no); }
      if (res.statusCode !== 200) { res.resume(); return no(new Error('tv.json: ' + res.statusCode)); }
      let s = ''; res.setEncoding('utf8'); res.on('data', c => { s += c; if (s.length > 100000) req.destroy(); }); res.on('end', () => { try { ok(JSON.parse(s)); } catch (e) { no(e); } });
    });
    req.on('timeout', () => req.destroy(new Error('tv.json: timeout'))); req.on('error', no);
  });
}

/* tv.json, read at most once a minute; the last good one is kept when GitHub does not answer */
function manifest() {
  if (Date.now() - cache.at < 60000) return Promise.resolve(cache.data);
  if (!busy) busy = get(MANIFEST).then(d => {
    const base = MANIFEST.replace(/[^/]*$/, '');
    const ok = d && typeof d.v === 'string' && d.duration > 0 && d.files && typeof d.files === 'object';
    cache = { at: Date.now(), data: ok ? { ...d, files: Object.fromEntries(Object.entries(d.files).map(([k, f]) => [k, /^https:\/\//.test(f) ? f : base + f])) } : cache.data };
  }, () => { cache.at = Date.now() - 30000; }).then(() => { busy = null; return cache.data; });
  return busy;
}

/* the media hosts the videos stream from (GitHub sends them on to its file servers) */
const MEDIA = [...new Set([new URL(MANIFEST).origin, 'https://github.com', 'https://objects.githubusercontent.com', 'https://release-assets.githubusercontent.com'])].join(' ');

function handle(req, res, p, { headers, send, pub, version }) {
  if (p === '/tv/1' || p === '/tv/2' || p === '/tv') {
    send(req, res, require('path').join(pub, 'tv.html'), 200, { 'Content-Security-Policy': headers['Content-Security-Policy'].replace("media-src 'self' blob:", "media-src 'self' blob: " + MEDIA) });
    return true;
  }
  if (p === '/api/tv') {
    manifest().then(video => {
      res.writeHead(200, { ...headers, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify({ now: Date.now(), live: version(), video: video || null }));
    });
    return true;
  }
  return false;
}

module.exports = { handle, manifest, MEDIA };
