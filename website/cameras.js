/* REFILL · Cameras: the café's Hikvision recorder (NVR or DVR) or cameras, inside /admin → Cameras.

   How it works: the server talks to the recorder over Hikvision's own web API (ISAPI, plain HTTP or HTTPS with Digest
   sign-in, the same one the recorder's web page uses). The browser never talks to the recorder: every picture comes
   through this server, from /api/admin/cameras, to people signed in with the Cameras permission. So the recorder's
   password stays on the server, and the recorder's address is never shown to the browser.

   - Live: a still from each camera's sub-stream, refreshed every few seconds in the grid, and continuously (a few
     frames a second) when one camera is opened. HD uses the main stream. Video (RTSP/H.264) cannot play in a browser
     without a converter, so live here is fast stills; full video and playback stay in the Hik-Connect app.
   - Events: one open connection per recorder to its alert stream (/ISAPI/Event/notification/alertStream): motion,
     line crossing, intrusion, video loss, a covered camera, disk errors… Each is kept with a still from that moment.
   - Health: every two minutes, which cameras are online, and each disk's state and free space. A change is written
     to the activity log (a camera going offline, a disk error).
   - Recordings: which hours of a day each camera has recorded (/ISAPI/ContentMgmt/search), as a 24-hour bar.

   The recorder must be reachable from the internet: a fixed IP or DDNS name, and the recorder's HTTP (or HTTPS)
   port forwarded on the café router. /admin → Cameras → Set-up explains it.

   Safety:
   - The password is kept encrypted (AES-256-GCM) in DATA_DIR/cameras.json, with a key from CAMERAS_KEY or, if that
     is not set, DATA_DIR/cameras.key. It is never sent back to the browser and never in the backup.
   - HTTPS: recorders use their own (self-signed) certificate, so its fingerprint is remembered on the first
     connection and every later connection must show the same one, or nothing is sent.
   - A wrong password stops all requests to that recorder at once (Hikvision locks the user after a few wrong tries)
     until the owner saves the right one.
   - Only the owner adds, changes or removes a recorder. Addresses inside this server (127.x, link-local) are refused.

   Environment (all optional):
     CAMERAS_KEY           any long random text: the key the recorder passwords are encrypted with
     CAMERAS_ALLOW_LOCAL   1 = allow recorders on 127.0.0.1 (tests only)
     CAMERAS_OFF           1 = do not connect to recorders in the background (no health checks or events) */
'use strict';
const crypto = require('crypto'), http = require('http'), tls = require('tls'), net = require('net'), dns = require('dns'), fs = require('fs'), path = require('path');
const store = require('./store');

const FILE = 'cameras.json', fail = store.fail;
const DIR = path.join(store.DATA, 'cameras');
const env = k => String(process.env[k] || '').trim();
const LOCAL = env('CAMERAS_ALLOW_LOCAL') === '1', OFF = env('CAMERAS_OFF') === '1';
const HEALTH_MS = Number(env('CAMERAS_HEALTH_MS')) >= 1000 ? Number(env('CAMERAS_HEALTH_MS')) : 120000;   // tests only
const MAX_EVENTS = 500, MAX_SHOTS = 200, SAME_EVENT_MS = 60000, MAX_DEVICES = 8;
const iso = () => new Date().toISOString();
const str = (s, max) => String(s == null ? '' : s).replace(/[\u0000-\u001f\u007f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
const newId = () => crypto.randomBytes(6).toString('hex');

/* ---------- what is kept ---------- */
let db = store.read(FILE, null);
if (!db || typeof db !== 'object') db = {};
if (!Array.isArray(db.devices)) db.devices = [];
if (!Array.isArray(db.events)) db.events = [];
db.set = { events: true, skip: [], ...(db.set || {}) };
let soon = null;
const save = () => { clearTimeout(soon); soon = null; try { store.write(FILE, db); } catch (e) { console.error('[cameras] could not save: ' + e.message); } };
const saveSoon = (ms = 3000) => { if (soon) return; soon = setTimeout(save, ms); if (soon.unref) soon.unref(); };
const byId = id => db.devices.find(d => d.id === String(id || '')) || null;

/* ---------- the password, encrypted at rest ---------- */
const KEY = (() => {
  if (env('CAMERAS_KEY')) return crypto.createHash('sha256').update('refill-cameras:' + env('CAMERAS_KEY')).digest();
  const f = path.join(store.DATA, 'cameras.key');
  try { const k = Buffer.from(fs.readFileSync(f, 'utf8').trim(), 'hex'); if (k.length === 32) return k; } catch (e) { /* first start */ }
  const k = crypto.randomBytes(32);
  try { fs.mkdirSync(store.DATA, { recursive: true }); fs.writeFileSync(f, k.toString('hex'), { mode: 0o600 }); } catch (e) { console.error('[cameras] could not keep the key: ' + e.message); }
  return k;
})();
function seal(text) {
  const iv = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', KEY, iv);
  const data = Buffer.concat([c.update(String(text), 'utf8'), c.final()]);
  return { iv: iv.toString('base64'), tag: c.getAuthTag().toString('base64'), data: data.toString('base64') };
}
function open(s) {
  try { const d = crypto.createDecipheriv('aes-256-gcm', KEY, Buffer.from(s.iv, 'base64')); d.setAuthTag(Buffer.from(s.tag, 'base64')); return Buffer.concat([d.update(Buffer.from(s.data, 'base64')), d.final()]).toString('utf8'); }
  catch (e) { return null; }   // the key changed: the owner types the password again
}

/* ---------- where a recorder may be ---------- */
function blocked(ip) {
  if (LOCAL) return false;
  ip = String(ip || '').toLowerCase().replace(/^::ffff:/, '');
  if (net.isIPv4(ip)) { const [a, b] = ip.split('.').map(Number); return a === 127 || a === 0 || (a === 169 && b === 254) || a >= 224; }
  return ip === '::1' || ip === '::' || /^fe[89ab]/.test(ip) || /^ff/.test(ip);
}
function lookup(host, opts, cb) {
  if (typeof opts === 'function') { cb = opts; opts = {}; }
  dns.lookup(host, { family: opts.family || 0, all: true }, (e, list) => {
    if (e) return cb(e);
    const ok = list.filter(a => !blocked(a.address));
    if (!ok.length) return cb(Object.assign(new Error('blocked'), { code: 'EBLOCKED' }));
    if (opts.all) cb(null, ok); else cb(null, ok[0].address, ok[0].family);
  });
}
const cleanHost = s => String(s || '').trim().toLowerCase().replace(/^[a-z]+:\/\//, '').replace(/\/.*$/, '').replace(/:\d+$/, '').replace(/^\[|\]$/g, '');
const hostOk = h => !!h && h.length <= 120 && (net.isIP(h) ? !blocked(h) : /^[a-z0-9]([a-z0-9-]{0,62}[a-z0-9])?(\.[a-z0-9]([a-z0-9-]{0,62}[a-z0-9])?)+$/.test(h) && h !== 'localhost');

/* ---------- talking to a recorder: ISAPI over HTTP(S) with Digest sign-in ---------- */
const auth = new Map();   // device id → the last Digest challenge, reused with a counter so most requests need one trip
const busy = new Map();   // device id → requests in flight (recorders do not like many at once)
const waiting = new Map();
const LIMIT = 3;
function slot(id) {
  return new Promise(ok => {
    const n = busy.get(id) || 0;
    if (n < LIMIT) { busy.set(id, n + 1); return ok(); }
    const q = waiting.get(id) || []; q.push(ok); waiting.set(id, q);
  });
}
function free(id) {
  const q = waiting.get(id) || [];
  if (q.length) return q.shift()();
  busy.set(id, Math.max(0, (busy.get(id) || 1) - 1));
}

function challenge(res) {
  const raw = [];
  for (let i = 0; i < res.rawHeaders.length; i += 2) if (/^www-authenticate$/i.test(res.rawHeaders[i])) raw.push(res.rawHeaders[i + 1]);
  const digests = raw.filter(h => /^digest\s/i.test(h)).map(h => {
    const c = {}; for (const m of h.slice(7).matchAll(/(\w+)\s*=\s*(?:"([^"]*)"|([^\s,]+))/g)) c[m[1].toLowerCase()] = m[2] != null ? m[2] : m[3];
    return c;
  });
  const pick = digests.find(c => /sha-256/i.test(c.algorithm || '')) || digests[0];
  if (pick) return { kind: 'digest', ...pick, nc: 0 };
  if (raw.some(h => /^basic/i.test(h))) return { kind: 'basic' };
  return null;
}
function authHeader(dev, c, method, uri, pass) {
  if (c.kind === 'basic') return 'Basic ' + Buffer.from(dev.user + ':' + pass).toString('base64');
  const alg = String(c.algorithm || 'MD5'), sha = /sha-256/i.test(alg), sess = /-sess$/i.test(alg);
  const H = s => crypto.createHash(sha ? 'sha256' : 'md5').update(s).digest('hex');
  const qop = c.qop ? (c.qop.split(',').map(s => s.trim()).includes('auth') ? 'auth' : c.qop.split(',')[0].trim()) : '';
  c.nc++; const nc = c.nc.toString(16).padStart(8, '0'), cnonce = crypto.randomBytes(8).toString('hex');
  let ha1 = H(`${dev.user}:${c.realm}:${pass}`); if (sess) ha1 = H(`${ha1}:${c.nonce}:${cnonce}`);
  const ha2 = H(`${method}:${uri}`);
  const response = qop ? H(`${ha1}:${c.nonce}:${nc}:${cnonce}:${qop}:${ha2}`) : H(`${ha1}:${c.nonce}:${ha2}`);
  return `Digest username="${dev.user}", realm="${c.realm}", nonce="${c.nonce}", uri="${uri}", algorithm=${alg}, response="${response}"` +
    (c.opaque ? `, opaque="${c.opaque}"` : '') + (qop ? `, qop=${qop}, nc=${nc}, cnonce="${cnonce}"` : '');
}

const oops = (code, msg) => Object.assign(new Error(msg), { user: true, code });
function socketFor(dev, cb) {
  const done = (e, s) => { if (cb) { const f = cb; cb = null; f(e, s); } };
  if (net.isIP(dev.host) && blocked(dev.host)) return done(oops('blocked', 'That address is inside this server. Use the café’s public address.'));
  if (!dev.tls) {
    const s = net.connect({ host: dev.host, port: dev.port, lookup });
    s.once('connect', () => done(null, s)); s.once('error', e => done(e));
    return;
  }
  const s = tls.connect({ host: dev.host, port: dev.port, lookup, rejectUnauthorized: false, servername: net.isIP(dev.host) ? undefined : dev.host, minVersion: 'TLSv1.2' });
  s.once('secureConnect', () => {
    const cert = s.getPeerCertificate(), fp = cert && cert.fingerprint256;
    if (!fp) { s.destroy(); return done(oops('cert', 'The recorder did not show a certificate.')); }
    dev._fp = fp;
    if (dev.fp && dev.fp !== fp) { s.destroy(); return done(oops('cert', 'The recorder’s HTTPS certificate changed. If you changed it yourself, press Test and trust the new one.')); }
    done(null, s);
  });
  s.once('error', e => done(e));
}

/* one request; resolves { status, type, body } (body: Buffer), or with stream: true, { status, res } to read yourself */
function once(dev, method, uri, opt, header) {
  return new Promise((ok, no) => {
    let settled = false;
    const fin = (f, v) => { if (!settled) { settled = true; clearTimeout(t); f(v); } };
    const t = setTimeout(() => { if (req) req.destroy(); fin(no, oops('timeout', 'The recorder did not answer in time.')); }, opt.timeout || 10000);
    const headers = { Host: dev.host + ':' + dev.port, Accept: opt.accept || '*/*', 'User-Agent': 'REFILL', Connection: 'close' };
    if (header) headers.Authorization = header;
    if (opt.body) { headers['Content-Type'] = opt.type || 'application/xml'; headers['Content-Length'] = Buffer.byteLength(opt.body); }
    let req = null;
    req = http.request({ method, path: uri, headers, createConnection: (o, cb) => { socketFor(dev, cb); } }, res => {
      if (opt.stream && res.statusCode === 200) { clearTimeout(t); settled = true; return ok({ status: 200, res, req }); }
      const parts = []; let size = 0; const max = opt.max || 2 * 1024 * 1024;
      res.on('data', b => { size += b.length; if (size > max) { req.destroy(); return fin(no, oops('big', 'The recorder sent too much.')); } parts.push(b); });
      res.on('end', () => fin(ok, { status: res.statusCode, type: String(res.headers['content-type'] || ''), body: Buffer.concat(parts), res }));
      res.on('error', e => fin(no, e));
    });
    req.on('error', e => fin(no, e));
    req.end(opt.body || undefined);
  });
}
async function call(dev, method, uri, opt = {}) {
  if (dev.state === 'auth' && !opt.force) throw oops('auth', 'The recorder’s user name or password is wrong. Save the right one under Set-up.');
  const pass = dev.pass ? open(dev.pass) : null;
  if (pass == null) throw oops('auth', 'Type the recorder’s password again under Set-up.');
  await slot(dev.id);
  try {
    let c = auth.get(dev.id), r;
    r = await once(dev, method, uri, opt, c ? authHeader(dev, c, method, uri, pass) : null);
    if (r.status === 401) {
      if (r.res && opt.stream) r.res.resume();
      const fresh = challenge(r.res);
      if (!fresh) throw oops('auth', 'The recorder refused the sign-in.');
      if (fresh.kind === 'basic' && !dev.tls) throw oops('auth', 'This recorder only signs in with Basic, which sends the password as plain text. Switch on HTTPS on the recorder and here.');
      auth.set(dev.id, fresh);
      r = await once(dev, method, uri, opt, authHeader(dev, fresh, method, uri, pass));
      if (r.status === 401) {
        auth.delete(dev.id);
        if (r.res && opt.stream) r.res.resume();
        if (!opt.force) lock(dev);
        throw oops('auth', 'The recorder says the user name or password is wrong. Nothing more is tried until you save the right one (the recorder locks a user after a few wrong tries).');
      }
    }
    return r;
  } finally { free(dev.id); }
}
function lock(dev) {
  if (dev.state === 'auth' || !db.devices.includes(dev)) return;
  dev.state = 'auth'; dev.error = 'Wrong user name or password'; saveSoon(100);
  stopAlerts(dev);
  store.as('Cameras'); store.log('cameras', [`${dev.name}: the recorder refused the password. REFILL stopped trying until it is fixed.`]);
}
function why(e) {
  if (!e) return 'That did not work.';
  if (e.user) return e.message;
  const c = e.code || '';
  if (c === 'ENOTFOUND' || c === 'EAI_AGAIN') return 'That address was not found. Check the DDNS name or IP.';
  if (c === 'ECONNREFUSED') return 'The address answered but the port is closed. Check the port forwarding on the café router.';
  if (c === 'EHOSTUNREACH' || c === 'ENETUNREACH' || c === 'ETIMEDOUT') return 'The recorder could not be reached. Check the address, the port forwarding and that the recorder is on.';
  if (c === 'ECONNRESET' || c === 'EPIPE') return 'The recorder closed the connection. If it uses HTTPS, switch HTTPS on here (or off).';
  if (/^HPE_/.test(c)) return 'The answer on that port was not plain HTTP. If the recorder uses HTTPS there, switch HTTPS on here.';
  if (c === 'EBLOCKED') return 'That address is inside this server. Use the café’s public address.';
  if (/wrong version number|ssl|tls|EPROTO/i.test(String(e.message) + c)) return 'HTTPS did not work on that port. Switch HTTPS off here, or use the recorder’s HTTPS port.';
  return 'The recorder could not be reached (' + (c || e.message || 'error') + ').';
}

/* ---------- reading Hikvision XML ---------- */
const decode = s => String(s).replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
const rx = name => `<(?:\\w+:)?${name}(?:\\s[^>]*)?>([\\s\\S]*?)</(?:\\w+:)?${name}>`;
const tag = (xml, name) => { const m = new RegExp(rx(name)).exec(xml); return m ? decode(m[1].trim()) : ''; };
const blocks = (xml, name) => [...String(xml).matchAll(new RegExp(rx(name), 'g'))].map(m => m[1]);
const xmlEsc = s => String(s).replace(/[<>&'"]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' }[c]));
async function getXml(dev, uri, opt) {
  const r = await call(dev, 'GET', uri, opt);
  if (r.status === 403) throw oops('denied', 'The recorder’s user may not do this. Give it more rights on the recorder (see Set-up).');
  if (r.status === 404) throw oops('missing', 'The recorder does not know ' + uri + '.');
  if (r.status !== 200) throw oops('status', 'The recorder answered ' + r.status + '.');
  return r.body.toString('utf8');
}

/* ---------- finding what a recorder has ---------- */
async function discover(dev, force) {
  const infoXml = await getXml(dev, '/ISAPI/System/deviceInfo', { force });
  if (!/<DeviceInfo/i.test(infoXml)) throw oops('nothik', 'That address answered, but not like a Hikvision recorder or camera (no ISAPI). Check the port.');
  dev.info = { name: str(tag(infoXml, 'deviceName'), 60), model: str(tag(infoXml, 'model'), 60), serial: str(tag(infoXml, 'serialNumber'), 80),
    firmware: str(tag(infoXml, 'firmwareVersion') + ' ' + tag(infoXml, 'firmwareReleasedDate'), 60), type: str(tag(infoXml, 'deviceType'), 30), mac: str(tag(infoXml, 'macAddress'), 30) };
  const found = new Map();   // channel number → { no, name, w, h }
  try {
    const x = await getXml(dev, '/ISAPI/Streaming/channels');
    for (const b of blocks(x, 'StreamingChannel')) {
      const id = Number(tag(b, 'id')); if (!(id > 0) || id % 100 !== 1) continue;
      if (tag(b, 'enabled') === 'false') continue;
      const no = Math.floor(id / 100);
      found.set(no, { no, name: str(tag(b, 'channelName'), 40), w: Number(tag(b, 'videoResolutionWidth')) || 0, h: Number(tag(b, 'videoResolutionHeight')) || 0 });
    }
  } catch (e) { if (e.code === 'auth') throw e; }
  try {   // an NVR: its IP cameras, with their names
    const x = await getXml(dev, '/ISAPI/ContentMgmt/InputProxy/channels');
    for (const b of blocks(x, 'InputProxyChannel')) {
      const no = Number(tag(b, 'id')); if (!(no > 0)) continue;
      const f = found.get(no) || { no, w: 0, h: 0 };
      f.name = str(tag(b, 'name'), 40) || f.name; found.set(no, f);
    }
  } catch (e) { if (e.code === 'auth') throw e; }
  if (!found.size) found.set(1, { no: 1, name: dev.info.name || 'Camera 1', w: 0, h: 0 });
  const old = new Map((dev.channels || []).map(c => [c.no, c]));
  dev.channels = [...found.values()].sort((a, b) => a.no - b.no).slice(0, 64).map(f => {
    const o = old.get(f.no) || {};
    return { no: f.no, name: f.name || 'Camera ' + f.no, label: o.label || '', hidden: !!o.hidden, w: f.w || o.w || 0, h: f.h || o.h || 0, online: o.online !== false, sub: o.sub !== false };
  });
  await health(dev, true);
}

/* every two minutes: who is online, how the disks are */
async function health(dev, quiet) {
  if (dev.state === 'auth') return;
  const was = dev.state;
  try {
    let st = null;
    try { st = await getXml(dev, '/ISAPI/ContentMgmt/InputProxy/channels/status'); } catch (e) { if (e.code === 'auth') throw e; if (e.code !== 'missing' && e.code !== 'denied' && e.code !== 'status') throw e; }
    const lines = [];
    if (st) {
      const on = new Map(blocks(st, 'InputProxyChannelStatus').map(b => [Number(tag(b, 'id')), tag(b, 'online') === 'true']));
      for (const c of dev.channels || []) {
        if (!on.has(c.no)) continue;
        const now = on.get(c.no);
        if (c.online && !now && !quiet) lines.push(`${dev.name}: ${c.label || c.name} went offline`);
        if (!c.online && now && !quiet) lines.push(`${dev.name}: ${c.label || c.name} is back online`);
        c.online = now;
      }
    } else if (!(dev.channels || []).length || dev.info && !/nvr|dvr/i.test(dev.info.type || '')) { /* a single camera: online when it answers */ }
    let disks = [];
    try {
      const x = await getXml(dev, '/ISAPI/ContentMgmt/Storage');
      disks = blocks(x, 'hdd').map(b => ({ id: str(tag(b, 'id'), 6), name: str(tag(b, 'hddName'), 30), type: str(tag(b, 'hddType'), 20), status: str(tag(b, 'status'), 20).toLowerCase(),
        size: Number(tag(b, 'capacity')) || 0, free: Number(tag(b, 'freeSpace')) || 0 }));
    } catch (e) { if (e.code === 'auth') throw e; }
    const bad = d => d.status && !/^(ok|normal|idle|sleeping)$/.test(d.status);
    const before = new Map((dev.disks || []).map(d => [d.id, d.status]));
    for (const d of disks) if (bad(d) && before.get(d.id) !== d.status && !quiet) lines.push(`${dev.name}: disk ${d.name || d.id} is “${d.status}”`);
    if (!quiet && dev.disks && dev.disks.length && !disks.length && dev.info && /nvr|dvr/i.test(dev.info.type || '')) { /* storage not readable this time: keep the last */ }
    else dev.disks = disks;
    dev.state = 'ok'; dev.error = ''; dev.seenAt = iso(); dev.checkedAt = dev.seenAt;
    if (was === 'down' && !quiet) lines.unshift(`${dev.name}: the recorder is reachable again`);
    if (lines.length) { store.as('Cameras'); store.log('cameras', lines); }
    saveSoon();
  } catch (e) {
    dev.checkedAt = iso();
    if (e.code === 'auth') { saveSoon(); return; }
    if (e.code === 'cert') { dev.state = 'cert'; dev.error = e.message; saveSoon(); return; }
    if (was !== 'down' && !quiet && was) { store.as('Cameras'); store.log('cameras', [`${dev.name}: the recorder cannot be reached (${why(e)})`]); }
    dev.state = 'down'; dev.error = why(e); saveSoon();
    if (quiet) throw e;
  }
}

/* ---------- pictures ---------- */
const shots = new Map();   // "dev.no.q" → { at, buf, wait }
async function picture(dev, no, hd) {
  const ch = (dev.channels || []).find(c => c.no === no);
  if (!ch) throw oops('missing', 'That camera is not on this recorder.');
  const key = dev.id + '.' + no + '.' + (hd ? 1 : 2), s = shots.get(key);
  if (s && s.buf && Date.now() - s.at < 700) return s.buf;   // several people watching: one request to the recorder
  if (s && s.wait) return s.wait;
  const wait = (async () => {
    const get = async q => {
      const r = await call(dev, 'GET', `/ISAPI/Streaming/channels/${no}0${q}/picture`, { timeout: hd ? 15000 : 8000, max: 8 * 1024 * 1024, accept: 'image/jpeg' });
      if (r.status === 200 && /^image\//i.test(r.type) && r.body.length > 100) return r.body;
      if (r.status === 403) throw oops('denied', 'The recorder’s user may not see this camera live. Give it Live view on the recorder.');
      throw oops('status', r.status === 200 ? 'The recorder did not send a picture.' : 'No picture from this camera (' + r.status + ').');
    };
    if (hd || !ch.sub) return get(1);
    try { return await get(2); }
    catch (e) { if (e.code === 'auth' || e.code === 'denied' || !/status/.test(e.code)) throw e; ch.sub = false; saveSoon(); return get(1); }   // no stills from the sub-stream on this model
  })();
  shots.set(key, { at: 0, buf: s && s.buf, wait });
  try { const buf = await wait; shots.set(key, { at: Date.now(), buf }); if (!ch.online) { ch.online = true; saveSoon(); } return buf; }
  catch (e) { shots.delete(key); throw e; }
}

/* ---------- events: the alert stream ---------- */
const KINDS = {
  vmd: 'Motion', linedetection: 'Line crossed', fielddetection: 'Someone in an area', regionentrance: 'Entered an area', regionexiting: 'Left an area',
  videoloss: 'Camera lost', shelteralarm: 'Camera covered', tamperdetection: 'Camera covered', scenechangedetection: 'Camera moved', defocus: 'Out of focus',
  diskfull: 'Recorder disk full', diskerror: 'Recorder disk error', nicbroken: 'Recorder network cable out', ipconflict: 'IP address conflict',
  illaccess: 'Wrong sign-in on the recorder', io: 'Alarm input', pir: 'Motion (PIR)', facedetection: 'Face', unattendedbaggage: 'Object left behind',
  attendedbaggage: 'Object taken', loitering: 'Someone lingering', group: 'People gathering', rapidmove: 'Fast movement', parking: 'Parking',
  audioexception: 'Sound', humanrecognition: 'Person', vehicledetection: 'Vehicle', recordexception: 'Recording failed', videomismatch: 'Video mismatch',
};
const alerts = new Map();   // device id → { req, timer, tries, stop }
function startAlerts(dev) {
  if (OFF || !db.set.events || dev.state === 'auth' || dev.events === false) return;
  const a = alerts.get(dev.id) || { tries: 0 }; alerts.set(dev.id, a);
  if (a.req || a.timer) return;
  a.stop = false;
  (async () => {
    let buf = '', idle = null, seen = false;
    const restart = why => {
      clearTimeout(idle); if (a.req) { try { a.req.destroy(); } catch (e) { /* gone */ } } a.req = null;
      if (a.stop || !alerts.has(dev.id)) return;
      a.tries = seen ? 0 : a.tries + 1;
      const wait = [5, 15, 30, 60, 120, 300][Math.min(a.tries, 5)] * 1000;
      dev.alertNote = why || ''; a.timer = setTimeout(() => { a.timer = null; startAlerts(dev); }, wait); if (a.timer.unref) a.timer.unref();
    };
    try {
      const r = await call(dev, 'GET', '/ISAPI/Event/notification/alertStream', { stream: true, timeout: 15000, accept: 'multipart/mixed, application/xml' });
      if (r.status !== 200 || !r.res) { if (r.status === 403) dev.alertNote = 'The recorder’s user may not read events.'; return restart(r.status === 403 ? 'The recorder’s user may not read events (give it “Notify surveillance center”).' : 'No event stream (' + r.status + ')'); }
      a.req = r.req; dev.alertNote = ''; dev.alertAt = iso();
      const kick = () => { clearTimeout(idle); idle = setTimeout(() => restart('The event stream went quiet'), 120000); if (idle.unref) idle.unref(); };
      kick();
      r.res.on('data', chunk => {
        kick(); seen = true;
        buf += chunk.toString('latin1');
        let m;
        while ((m = /<EventNotificationAlert[\s\S]*?<\/EventNotificationAlert>/.exec(buf))) {
          const xml = Buffer.from(m[0], 'latin1').toString('utf8'); buf = buf.slice(m.index + m[0].length);
          try { onAlert(dev, xml); } catch (e) { console.error('[cameras] event: ' + e.message); }
        }
        if (buf.length > 256 * 1024) buf = buf.slice(-16 * 1024);   // pictures inside the stream: not needed, a still is taken
      });
      r.res.on('end', () => restart('The recorder closed the event stream'));
      r.res.on('error', () => restart('The event stream broke'));
    } catch (e) { restart(why(e)); }
  })();
}
function stopAlerts(dev) {
  const a = alerts.get(dev.id); if (!a) return;
  a.stop = true; clearTimeout(a.timer); a.timer = null;
  if (a.req) { try { a.req.destroy(); } catch (e) { /* gone */ } }
  alerts.delete(dev.id);
}
const last = new Map();
function onAlert(dev, xml) {
  const state = tag(xml, 'eventState').toLowerCase(), raw = tag(xml, 'eventType'), type = raw.toLowerCase();
  if (!type || state === 'inactive') return;   // "videoloss, inactive" every few seconds is the recorder's heartbeat
  if (type === 'videoloss' && !state) return;
  dev.alertAt = iso();
  const no = Number(tag(xml, 'dynChannelID')) || Number(tag(xml, 'channelID')) || Number(tag(xml, 'inputIOPortID')) || 0;
  if ((db.set.skip || []).includes(type)) return;
  const k = dev.id + '.' + no + '.' + type, t = Date.now();
  if (t - (last.get(k) || 0) < SAME_EVENT_MS) return;   // motion repeats every second while it lasts: one per minute
  last.set(k, t);
  const ch = (dev.channels || []).find(c => c.no === no);
  const h = store.settings().hours || {}, mins = (() => { const p = new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Cairo', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date()).split(':'); return (Number(p[0]) % 24) * 60 + Number(p[1]); })();
  const openNow = h.open == null || h.close == null ? true : h.open <= h.close ? mins >= h.open && mins < h.close : mins >= h.open || mins < h.close;
  const ev = { id: newId(), at: iso(), dev: dev.id, no, type, kind: KINDS[type] || raw.slice(0, 40), target: str(tag(xml, 'targetType'), 20), closed: !openNow, img: '' };
  db.events.unshift(ev);
  for (const old of db.events.splice(MAX_EVENTS)) dropShot(old);
  saveSoon();
  if (ch && no) picture(dev, no, false).then(buf => keepShot(ev, buf)).catch(() => {});
}
function keepShot(ev, buf) {
  try {
    fs.mkdirSync(DIR, { recursive: true });
    const name = 'ev-' + ev.id + '.jpg'; fs.writeFileSync(path.join(DIR, name), buf); ev.img = name;
    const withImg = db.events.filter(e => e.img);
    for (const old of withImg.slice(MAX_SHOTS)) dropShot(old);
    saveSoon();
  } catch (e) { console.error('[cameras] could not keep a still: ' + e.message); }
}
function dropShot(ev) { if (!ev.img) return; try { fs.unlinkSync(path.join(DIR, path.basename(ev.img))); } catch (e) { /* gone */ } ev.img = ''; }

/* ---------- recordings: what a camera recorded on a day ---------- */
async function recorded(dev, no, day) {
  const spans = [];
  const id = crypto.randomUUID ? crypto.randomUUID().toUpperCase() : newId();
  for (let page = 0, pos = 0; page < 6; page++) {
    const xml = `<?xml version="1.0" encoding="UTF-8"?><CMSearchDescription><searchID>${id}</searchID><trackIDList><trackID>${no}01</trackID></trackIDList>` +
      `<timeSpanList><timeSpan><startTime>${day}T00:00:00Z</startTime><endTime>${day}T23:59:59Z</endTime></timeSpan></timeSpanList>` +
      `<maxResults>100</maxResults><searchResultPostion>${pos}</searchResultPostion><metadataList><metadataDescriptor>//recordType.meta.std-cgi.com</metadataDescriptor></metadataList></CMSearchDescription>`;
    const r = await call(dev, 'POST', '/ISAPI/ContentMgmt/search', { body: xml, timeout: 15000 });
    if (r.status === 403) throw oops('denied', 'The recorder’s user may not search recordings. Give it Playback on the recorder.');
    if (r.status !== 200) throw oops('status', 'The recorder could not search its recordings (' + r.status + ').');
    const x = r.body.toString('utf8'), items = blocks(x, 'searchMatchItem');
    for (const b of items) {
      const s = tag(b, 'startTime'), e = tag(b, 'endTime');   // Hikvision writes the recorder's own clock with a "Z": read it as wall-clock time
      const m = t => { const g = /T(\d\d):(\d\d):(\d\d)/.exec(t); return g ? Number(g[1]) * 60 + Number(g[2]) + Number(g[3]) / 60 : null; };
      const a = s.slice(0, 10) < day ? 0 : m(s), z = e.slice(0, 10) > day ? 1440 : m(e);
      if (a != null && z != null && z > a) spans.push([Math.round(a * 10) / 10, Math.round(z * 10) / 10, str(tag(b, 'recordType') || tag(b, 'metadataDescriptor').replace(/.*\/\//, '').replace(/\..*/, ''), 20)]);
    }
    pos += items.length;
    if (!/MORE/i.test(tag(x, 'responseStatusStrg')) || !items.length) break;
  }
  spans.sort((a, b) => a[0] - b[0]);
  const merged = [];
  for (const s of spans) { const p = merged[merged.length - 1]; if (p && s[0] <= p[1] + 0.5) p[1] = Math.max(p[1], s[1]); else merged.push(s.slice(0, 2)); }
  return { day, spans: merged, minutes: Math.round(merged.reduce((n, s) => n + s[1] - s[0], 0)) };
}

/* ---------- background ---------- */
let tick = null;
function startAll() {
  if (OFF) return;
  clearInterval(tick);
  tick = setInterval(() => { for (const d of db.devices) if (d.state !== 'auth') health(d).then(() => { if (d.state === 'ok') startAlerts(d); }).catch(() => {}); }, HEALTH_MS);
  if (tick.unref) tick.unref();
  for (const d of db.devices) if (d.state !== 'auth') health(d).then(() => { if (d.state === 'ok') startAlerts(d); }).catch(() => {});
}

/* ---------- what the panel sees ---------- */
const owner = ctx => ctx.me && ctx.me.role === 'owner';
const devView = (d, full) => ({
  id: d.id, name: d.name, state: d.state || 'new', error: d.error || '', seenAt: d.seenAt || '', checkedAt: d.checkedAt || '', addedAt: d.addedAt || '',
  info: d.info || {}, disks: d.disks || [], events: d.events !== false, alerts: !!(alerts.get(d.id) || {}).req, alertNote: d.alertNote || '', alertAt: d.alertAt || '',
  channels: (d.channels || []).map(c => ({ no: c.no, name: c.label || c.name, deviceName: c.name, label: c.label, hidden: c.hidden, online: c.online, w: c.w, h: c.h })),
  ...(full ? { host: d.host, port: d.port, tls: !!d.tls, user: d.user, hasPass: !!d.pass, fp: d.fp || '', newFp: d.state === 'cert' && d._fp && d._fp !== d.fp ? d._fp : '' } : {}),
});
const evView = e => { const d = byId(e.dev), c = d && (d.channels || []).find(x => x.no === e.no); return { id: e.id, at: e.at, dev: e.dev, no: e.no, type: e.type, kind: e.kind, target: e.target, closed: e.closed, img: !!e.img, cam: c ? c.label || c.name : e.no ? 'Channel ' + e.no : '', recorder: d ? d.name : '' }; };
function state(ctx) {
  const mine = owner(ctx);
  const seenKinds = [...new Set(db.events.map(e => e.type))].map(t => [t, KINDS[t] || t]);
  return { owner: mine, devices: db.devices.map(d => devView(d, mine)), events: db.events.slice(0, 300).map(evView), set: { events: db.set.events, skip: db.set.skip || [] },
    kinds: Object.entries(KINDS).filter(([k]) => !['tamperdetection'].includes(k)).concat(seenKinds.filter(([k]) => !KINDS[k])), hours: store.settings().hours || null, off: OFF };
}

const IMG_HEAD = { 'Content-Type': 'image/jpeg', 'Cache-Control': 'no-store, private', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer' };
const JSON_HEAD = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' };
function sendErr(res, e, img) {
  if (res.headersSent) return;
  const code = e && e.code === 'auth' ? 409 : e && (e.code === 'missing') ? 404 : 502;
  if (!(e && e.user)) console.error('[cameras] ' + (e && e.stack || e));
  res.writeHead(code, JSON_HEAD); res.end(JSON.stringify({ error: why(e) }));
}
function later(res, p) {
  p.then(out => { if (!res.headersSent) { res.writeHead(200, JSON_HEAD); res.end(JSON.stringify(out)); } }, e => sendErr(res, e));
}
const seenBy = new Map();
function opened(ctx) {   // the activity log shows who looked at the cameras (once an hour each)
  const k = ctx.me.id || ctx.me.email, t = Date.now();
  if (t - (seenBy.get(k) || 0) < 3600000) return;
  seenBy.set(k, t); store.as(ctx.me.name); store.log('cameras', [`${ctx.me.name} opened the cameras`]);
}
function cam(q) {
  const m = /^([a-f0-9]{12})\.(\d{1,3})$/.exec(String(q || ''));
  const d = m && byId(m[1]); if (!d) throw oops('missing', 'That camera is not here any more.');
  return [d, Number(m[2])];
}

function fields(b, d) {
  const name = str(b.name, 40) || (d && d.name) || 'Recorder';
  const host = cleanHost(b.host);
  if (!hostOk(host)) throw fail('Type the recorder’s public address: the café’s fixed IP or a DDNS name like refill.ddns.net. Not a 192.168… address: that only works inside the café.');
  if (net.isIPv4(host) && /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(host) && !LOCAL) throw fail('That is an address inside the café (' + host + '). This server is on the internet: use the café’s public IP or DDNS name, with the port forwarded on the router.');
  const port = Number(b.port) || (b.tls ? 443 : 80);
  if (!(port >= 1 && port <= 65535)) throw fail('The port is a number from 1 to 65535.');
  const user = str(b.user, 32); if (!user) throw fail('Type the recorder user name.');
  const pass = String(b.pass == null ? '' : b.pass);
  if (pass.length > 64) throw fail('That password is too long.');
  if (!d && !pass) throw fail('Type the recorder password.');
  return { name, host, port, tls: !!b.tls, user, pass };
}

const admin = {
  perm: 'cameras',
  get(ctx) {
    const q = ctx.url.searchParams, res = ctx.res;
    if (q.get('snap')) {
      const [d, no] = cam(q.get('snap')), hd = q.get('hd') === '1';
      picture(d, no, hd).then(buf => {
        if (res.headersSent) return;
        const extra = q.get('dl') === '1' ? { 'Content-Disposition': `attachment; filename="refill-camera-${no}-${new Date().toISOString().slice(0, 19).replace(/[T:]/g, '-')}.jpg"` } : {};
        res.writeHead(200, { ...IMG_HEAD, ...extra, 'Content-Length': buf.length }); res.end(buf);
      }, e => sendErr(res, e, true));
      return undefined;
    }
    if (q.get('ev')) {
      const e = db.events.find(x => x.id === q.get('ev'));
      if (!e || !e.img) throw oops('missing', 'That still is not kept any more.');
      let buf; try { buf = fs.readFileSync(path.join(DIR, path.basename(e.img))); } catch (x) { throw oops('missing', 'That still is not kept any more.'); }
      res.writeHead(200, { ...IMG_HEAD, 'Cache-Control': 'private, max-age=86400', 'Content-Length': buf.length }); res.end(buf);
      return undefined;
    }
    if (q.get('rec')) {
      const [d, no] = cam(q.get('rec')), day = String(q.get('day') || '');
      if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) throw fail('Choose a day.');
      later(res, recorded(d, no, day));
      return undefined;
    }
    opened(ctx);
    return state(ctx);
  },
  post(ctx, b) {
    store.as(ctx.me.name);
    const res = ctx.res;
    const mustOwn = () => { if (!owner(ctx)) throw Object.assign(fail('Only the owner can change the camera set-up.'), { status: 403 }); };
    if (b.add) {
      mustOwn();
      if (db.devices.length >= MAX_DEVICES) throw fail('That is the most recorders REFILL keeps.');
      const f = fields(b.add, null);
      if (db.devices.some(d => d.host === f.host && d.port === f.port)) throw fail('That recorder is here already.');
      const d = { id: newId(), name: f.name, host: f.host, port: f.port, tls: f.tls, user: f.user, pass: seal(f.pass), fp: '', channels: [], addedAt: iso(), state: 'new' };
      later(res, discover(d, true).then(() => {
        if (d.tls && d._fp) d.fp = d._fp;
        db.devices.push(d); save();
        store.log('cameras', [`Added the recorder “${d.name}” (${d.info.model || 'Hikvision'}). Cameras: ${d.channels.length}`]);
        startAlerts(d);
        return { ...state(ctx), added: d.id };
      }, e => { auth.delete(d.id); throw e.user ? e : oops('net', why(e)); }));
      return undefined;
    }
    if (b.edit) {
      mustOwn();
      const d = byId(b.edit); if (!d) throw fail('That recorder is not here any more.');
      const f = fields(b, d);
      const trial = { ...d, ...f, pass: f.pass ? seal(f.pass) : d.pass, state: '', channels: d.channels, fp: f.host === d.host && f.port === d.port && f.tls === d.tls ? d.fp : '' };
      later(res, discover(trial, true).then(() => {
        stopAlerts(d); auth.delete(d.id);
        Object.assign(d, { name: f.name, host: f.host, port: f.port, tls: f.tls, user: f.user, pass: trial.pass, info: trial.info, channels: trial.channels, disks: trial.disks, state: 'ok', error: '', seenAt: trial.seenAt, checkedAt: trial.checkedAt });
        d.fp = f.tls ? trial.fp || trial._fp || '' : '';
        save(); store.log('cameras', [`Changed the recorder “${d.name}”`]); startAlerts(d);
        return state(ctx);
      }, e => { auth.delete(d.id); throw e.user ? e : oops('net', why(e)); }));
      return undefined;
    }
    if (b.test) {
      const d = byId(b.test); if (!d) throw fail('That recorder is not here any more.');
      if (b.trust) { mustOwn(); if (!d._fp) throw fail('Press Test first.'); d.fp = d._fp; store.log('cameras', [`Trusted the new HTTPS certificate of “${d.name}”`]); }
      if (d.state === 'auth') mustOwn();   // a locked recorder is only tried again by the owner, who knows the password is right now
      const was = d.state; if (d.state === 'auth' || d.state === 'cert') d.state = '';
      later(res, discover(d, true).then(() => { save(); if (was !== 'ok') startAlerts(d); return { ...state(ctx), tested: d.id }; },
        e => { if (e.code === 'auth') { d.state = 'auth'; d.error = 'Wrong user name or password'; } else if (e.code === 'cert') { d.state = 'cert'; d.error = e.message; } else { d.state = 'down'; d.error = why(e); } save(); throw e.user ? e : oops('net', why(e)); }));
      return undefined;
    }
    if (b.remove) {
      mustOwn();
      const d = byId(b.remove); if (!d) throw fail('That recorder is not here any more.');
      stopAlerts(d); auth.delete(d.id);
      db.devices = db.devices.filter(x => x !== d);
      for (const e of db.events.filter(x => x.dev === d.id)) dropShot(e);
      db.events = db.events.filter(x => x.dev !== d.id);
      save(); store.log('cameras', [`Removed the recorder “${d.name}”`]);
      return state(ctx);
    }
    if (b.channel && typeof b.channel === 'object') {
      mustOwn();
      const d = byId(b.channel.dev), c = d && (d.channels || []).find(x => x.no === Number(b.channel.no));
      if (!c) throw fail('That camera is not here any more.');
      if (b.channel.label !== undefined) c.label = str(b.channel.label, 40);
      if (b.channel.hidden !== undefined) c.hidden = !!b.channel.hidden;
      save(); return state(ctx);
    }
    if (b.set && typeof b.set === 'object') {
      mustOwn();
      const s = b.set;
      if (s.events !== undefined) {
        db.set.events = !!s.events;
        for (const d of db.devices) { if (db.set.events) startAlerts(d); else stopAlerts(d); }
        store.log('cameras', [db.set.events ? 'Camera events are kept' : 'Camera events are no longer kept']);
      }
      if (Array.isArray(s.skip)) db.set.skip = [...new Set(s.skip.map(x => String(x).toLowerCase().slice(0, 40)).filter(x => /^[a-z0-9_]+$/.test(x)))].slice(0, 60);
      if (s.deviceEvents && typeof s.deviceEvents === 'object') {
        const d = byId(s.deviceEvents.id); if (!d) throw fail('That recorder is not here any more.');
        d.events = !!s.deviceEvents.on; if (d.events && db.set.events) startAlerts(d); else stopAlerts(d);
      }
      save(); return state(ctx);
    }
    if (b.clearEvents) {
      mustOwn();
      for (const e of db.events) dropShot(e);
      const n = db.events.length; db.events = []; save();
      store.log('cameras', [`Cleared the camera events (${n})`]);
      return state(ctx);
    }
    throw fail('That did not work. Please try again.');
  },
  backup: () => ({ devices: db.devices.map(d => ({ name: d.name, host: d.host, port: d.port, tls: !!d.tls, user: d.user, info: d.info || {}, channels: (d.channels || []).map(c => ({ no: c.no, name: c.name, label: c.label, hidden: c.hidden })) })),
    events: db.events.map(({ img, ...e }) => e), set: db.set }),
};

/* the server starts: connect to the recorders in the background */
const t0 = setTimeout(startAll, 3000); if (t0.unref) t0.unref();

module.exports = { admin, _test: { db: () => db, challenge, authHeader, onAlert, recorded, blocked, hostOk, cleanHost, discover, health, picture, startAlerts, stopAlerts, seal, open } };
