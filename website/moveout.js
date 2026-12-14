/* REFILL · moving to Brewzy. While "moveTo" is set in site.config.json, this server sends a copy of everything it keeps
   (the data folder, and the keys that are environment variables here) to Brewzy, by itself: a little after it starts
   and then every few minutes when something changed. Brewzy checks that the copy really comes from this domain by asking
   /.well-known/brewzy-move/<one-time name> here, so there is no password anywhere.

   "moveClosed": true closes this site for the move itself: every page says "back in a few minutes", nothing more is
   saved here, and the copy sent then is marked final. After it the café lives on Brewzy and the domain follows.
   GET /.well-known/brewzy-move/status says how the last copy went (nothing secret). Zero dependencies. */
'use strict';
const fs = require('fs'), path = require('path'), crypto = require('crypto'), zlib = require('zlib'), os = require('os');
const store = require('./store');

let cfg = {}; try { cfg = JSON.parse(fs.readFileSync(path.join(__dirname, 'site.config.json'), 'utf8')); } catch (e) { /* no move */ }
/* the MOVE_TEST_* names are for the tests on a developer's machine */
const TO = process.env.MOVE_TEST_TO || (/^https:\/\/[a-z0-9.-]+$/.test(String(cfg.moveTo || '')) ? cfg.moveTo : '');
const FROM = String(process.env.MOVE_TEST_FROM || cfg.moveFrom || '').toLowerCase(), CLOSED = cfg.moveClosed === true || process.env.MOVE_TEST_CLOSED === '1', on = !!(TO && FROM);
const TMP = path.join(os.tmpdir(), 'refill-moveout-' + crypto.createHash('sha1').update(__dirname).digest('hex').slice(0, 8));
const KEYS = ['KASHIER_MID', 'KASHIER_API_KEY', 'KASHIER_MODE', 'APPLE_TEAM_ID', 'APPLE_PASS_TYPE_ID', 'APPLE_PASS_KEY', 'APPLE_PASS_KEY_PASSWORD', 'APPLE_PASS_CERT',
  'IS_OPEN', 'ORDERS_BEFORE_OPENING', 'FOODICS_CLIENT_ID', 'FOODICS_CLIENT_SECRET', 'FOODICS_ENV', 'CAMERAS_KEY'];
const state = { on, closed: CLOSED, to: TO, last: null, sent: 0, done: false };

function keys() {
  const env = {};
  for (const k of KEYS) { const v = String(process.env[k] || '').trim(); if (v) env[k] = v; }
  if (!env.APPLE_PASS_KEY) { try { env.APPLE_PASS_KEY = fs.readFileSync(path.join(__dirname, 'wallet', 'secret', 'pass.key'), 'utf8'); } catch (e) { /* none */ } }
  return env;
}
/* every file in the data folder, with its size and date */
function walk(dir, rel = '', out = []) {
  for (const d of fs.readdirSync(dir, { withFileTypes: true })) {
    const r = rel ? rel + '/' + d.name : d.name, fp = path.join(dir, d.name);
    if (d.isDirectory()) walk(fp, r, out);
    else if (d.isFile() && !/\.tmp$|\.sock$|\.pid$/.test(d.name)) { const st = fs.statSync(fp); out.push({ p: r, fp, n: st.size, m: Math.round(st.mtimeMs) }); }
  }
  return out;
}
const mark = (files, final) => crypto.createHash('sha1').update(JSON.stringify([files.map(f => [f.p, f.n, f.m]), final, Object.keys(keys())])).digest('hex');

/* the bundle: gzip of records (a 4-byte length, that much JSON, then the file's bytes). See platform/movein.js at Brewzy. */
function bundle(files, final) {
  fs.mkdirSync(TMP, { recursive: true, mode: 0o700 });
  const out = path.join(TMP, 'bundle-' + process.pid + '.gz');
  return new Promise((ok, no) => {
    const gz = zlib.createGzip({ level: 6 }), w = fs.createWriteStream(out, { mode: 0o600 }), h = crypto.createHash('sha256');
    let size = 0;
    gz.on('data', d => { h.update(d); size += d.length; }); gz.pipe(w);
    w.on('finish', () => ok({ file: out, sha256: h.digest('hex'), size })); w.on('error', no); gz.on('error', no);
    /* one record at a time, waiting whenever the packer is full, so a big data folder never sits in memory at once */
    const rec = (head, data) => new Promise(next => {
      const j = Buffer.from(JSON.stringify(head)), l = Buffer.alloc(4); l.writeUInt32BE(j.length);
      if (gz.write(Buffer.concat(data && data.length ? [l, j, data] : [l, j]))) next(); else gz.once('drain', next);
    });
    (async () => {
      await rec({ v: 1, from: FROM, at: new Date().toISOString(), final, staffKey: String(process.env.STAFF_KEY || '').trim(), env: keys() });
      for (const f of files) { let data; try { data = fs.readFileSync(f.fp); } catch (e) { continue; } await rec({ p: f.p, n: data.length, m: f.m }, data); }
      gz.end();
    })().catch(no);
  });
}
async function post(url, body, type) {
  const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': type || 'application/json', 'User-Agent': 'refill-move/1' }, body, signal: AbortSignal.timeout(120000) });
  let d = {}; try { d = await r.json(); } catch (e) { /* not JSON */ }
  return { status: r.status, d };
}

let lastMark = '', running = false;
async function send() {
  if (!on || running || state.done) return;
  running = true;
  let b = null, nonceFile = null;
  try {
    const files = walk(store.DATA), m = mark(files, CLOSED);
    if (m === lastMark) return;
    b = await bundle(files, CLOSED);
    const nonce = crypto.randomBytes(16).toString('hex');
    nonceFile = path.join(TMP, 'n-' + nonce); fs.writeFileSync(nonceFile, b.sha256, { mode: 0o600 });
    const hi = await post(TO + '/api/movein/hello', JSON.stringify({ from: FROM, nonce, sha256: b.sha256, size: b.size, final: CLOSED }));
    if (hi.status === 409 && hi.d.done) { state.done = true; state.last = { at: new Date().toISOString(), ok: true, note: 'Brewzy already holds the final copy.' }; return; }
    if (hi.status !== 200 || !hi.d.token) throw new Error('hello: ' + hi.status + ' ' + (hi.d.error || ''));
    const part = Math.max(65536, Number(hi.d.part) || 8388608), fd = fs.openSync(b.file, 'r');
    try {
      for (let n = 0, at = 0; at < b.size; n++) {
        const buf = Buffer.alloc(Math.min(part, b.size - at)); fs.readSync(fd, buf, 0, buf.length, at); at += buf.length;
        const r = await post(TO + '/api/movein/put/' + hi.d.token + '?part=' + n, buf, 'application/octet-stream');
        if (r.status !== 200) throw new Error('part ' + n + ': ' + r.status + ' ' + (r.d.error || ''));
      }
    } finally { fs.closeSync(fd); }
    const end = await post(TO + '/api/movein/done/' + hi.d.token, '{}');
    if (end.status !== 200) throw new Error('done: ' + end.status + ' ' + (end.d.error || ''));
    lastMark = m; state.sent++; if (end.d.final) state.done = true;
    state.last = { at: new Date().toISOString(), ok: true, files: end.d.files, bytes: end.d.bytes, final: !!end.d.final };
    console.log(`[move] copy ${state.sent} sent to Brewzy: ${end.d.files} files, ${Math.round(b.size / 1024)} KB packed${end.d.final ? ' · FINAL' : ''}`);
  } catch (e) {
    state.last = { at: new Date().toISOString(), ok: false, error: String(e.message || e).slice(0, 200) };
    console.warn('[move] the copy was not sent: ' + state.last.error);
  } finally {
    running = false;
    try { if (b) fs.unlinkSync(b.file); } catch (e) { /* gone */ }
    try { if (nonceFile) fs.unlinkSync(nonceFile); } catch (e) { /* gone */ }
  }
}
if (on) {
  setTimeout(send, CLOSED ? 3000 : 20000).unref();
  setInterval(send, (CLOSED ? 1 : 10) * 60000).unref();
  console.log(`[move] this site is moving to ${TO}${CLOSED ? ' · CLOSED for the move: sending the final copy' : ': copies go by themselves'}`);
}

const PAGE = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="refresh" content="20"><title>REFILL · Back in a few minutes</title>
<style>html,body{height:100%;margin:0}body{display:grid;place-items:center;background:#f3efe6;color:#2a1c14;font:16px/1.5 system-ui,-apple-system,Segoe UI,sans-serif;text-align:center;padding:24px;box-sizing:border-box}h1{font-size:28px;letter-spacing:.18em;margin:0 0 14px}p{margin:6px 0;max-width:34em}small{color:#8a7462}</style></head>
<body><main><h1>REFILL</h1><p>We are moving to a faster home. Back in a few minutes.</p><p dir="rtl" lang="ar">ننتقل إلى مكان أسرع. نعود خلال دقائق.</p><p><small>This page tries again by itself.</small></p></main></body></html>`;

/* first in line in server.js: the proof for Brewzy, the status, and the closed page */
function handle(req, res, p) {
  if (!on) return false;
  if (p.startsWith('/.well-known/brewzy-move/')) {
    const name = p.slice('/.well-known/brewzy-move/'.length), head = { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' };
    if (name === 'status') { res.writeHead(200, { ...head, 'Content-Type': 'application/json' }); res.end(JSON.stringify({ moving: true, closed: CLOSED, sent: state.sent, done: state.done, last: state.last })); return true; }
    let sha = ''; if (/^[a-f0-9]{32}$/.test(name)) { try { sha = fs.readFileSync(path.join(TMP, 'n-' + name), 'utf8'); } catch (e) { /* not ours */ } }
    res.writeHead(sha ? 200 : 404, head); res.end(sha || 'not found'); return true;
  }
  if (!CLOSED || p === '/healthz') return false;
  res.writeHead(503, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'Retry-After': '120', 'X-Content-Type-Options': 'nosniff' });
  res.end(req.method === 'HEAD' ? undefined : PAGE); return true;
}
module.exports = { handle, send, state, _test: { walk, bundle } };
