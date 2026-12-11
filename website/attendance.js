/* REFILL · attendance: the team clocks in and out on their own phone, with their fingerprint (or Face ID), and only at the café.
   Kept in data/attendance.json. Zero dependencies.

   The fingerprint
     - A web page cannot read a fingerprint. What it can do is ask the phone to prove that its owner just unlocked it with
       their fingerprint or face: a passkey (WebAuthn), made once on the person's phone and kept inside it. The phone signs
       every clock-in with that key, and it signs only after the fingerprint or face matched ("user verified").
     - Here we check everything ourselves: the challenge is ours, single-use and two minutes old at most; the page was
       ours (origin) and the key belongs to this site (rpIdHash); the phone says the person was verified (UV flag); the
       signature is right for the public key saved when the phone was set up; and the signature counter has not gone back.
     - A new phone does nothing until someone with the Attendance permission says it is OK (a setting, on by default),
       so nobody can set up their phone for a colleague.

   The place
     - The phone sends its GPS position and how sure it is (accuracy, in metres). The server measures the distance to the
       café on the Earth's surface (haversine) and accepts it when the distance is within the radius (100 m by default)
       and the accuracy is good enough to trust (60 m by default). The position must be fresh (under two minutes).
     - Optional, for extra certainty: "only on the café Wi-Fi", which compares the address the request comes from with
       the café's own internet address(es), saved by a manager from inside the café.
     - Every refused try is kept with the person, the distance and the reason, and the manager sees it.

   What it cannot do: a phone can be set to report a false position (developer tools, fake-GPS apps). The Wi-Fi lock, the
   flags on suspicious positions and the log of refused tries make that visible; they cannot make it impossible. */
'use strict';
const crypto = require('crypto');
const store = require('./store');
const accounts = require('./accounts');

const FILE = 'attendance.json', fail = store.fail, TZ = 'Africa/Cairo';
const r2 = n => Math.round(n * 100) / 100;
const iso = (t = Date.now()) => new Date(t).toISOString();
const str = (s, max) => String(s == null ? '' : s).replace(/[\u0000-\u001f\u007f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
const b64u = b => Buffer.from(b).toString('base64url');
const unb64u = s => { if (typeof s !== 'string' || !/^[A-Za-z0-9_-]*={0,2}$/.test(s) || s.length > 4096) throw fail('The phone sent something we could not read. Try again.'); return Buffer.from(s, 'base64url'); };
const sha256 = b => crypto.createHash('sha256').update(b).digest();
const rid = p => p + crypto.randomBytes(6).toString('hex');

/* ---------- Cairo time ---------- */
const F = new Intl.DateTimeFormat('en-GB', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23', weekday: 'short' });
const WD = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
function wall(ms) {
  const p = {}; for (const x of F.formatToParts(new Date(ms))) p[x.type] = x.value;
  return { day: `${p.year}-${p.month}-${p.day}`, min: (+p.hour % 24) * 60 + +p.minute, wd: WD.indexOf(p.weekday), asUtc: Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour % 24, +p.minute, +p.second) };
}
const offset = ms => wall(ms).asUtc - Math.floor(ms / 1000) * 1000;
/* the moment a Cairo day and minute happened (Egypt has summer time, so the offset is looked up, twice to settle on the right side) */
function msOf(day, min) { const [y, m, d] = day.split('-').map(Number), guess = Date.UTC(y, m - 1, d, 0, min); return guess - offset(guess - offset(guess)); }
const today = () => wall(Date.now()).day;
const addDays = (day, n) => { const d = new Date(day + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const isDay = s => /^\d{4}-\d{2}-\d{2}$/.test(String(s || '')) && !isNaN(Date.parse(s + 'T12:00:00Z'));
const hm = m => String(Math.floor(((m % 1440) + 1440) % 1440 / 60)).padStart(2, '0') + ':' + String(((m % 60) + 60) % 60).padStart(2, '0');

/* ---------- the data ---------- */
const DEFAULTS = () => ({ on: true, lat: null, lng: null, radius: 100, accuracy: 60, approve: true, wifi: false, ips: [], grace: 10, autoClose: 16, since: '', otRate: 1.35 });
let db = store.read(FILE, null);
if (!db || typeof db !== 'object') db = {};
db.settings = { ...DEFAULTS(), ...(db.settings || {}) };
for (const k of ['creds', 'punches', 'tries']) if (!Array.isArray(db[k])) db[k] = [];
if (!db.schedules || typeof db.schedules !== 'object') db.schedules = {};
if (!db.rates || typeof db.rates !== 'object') db.rates = {};   // pay per hour, by person: only owners see or set it
let salesOf = null, payHook = null;   // payHook (salaries.js): { hour(uid), set(uid, hour, me) }
const connect = ({ sales, pay }) => { if (sales) salesOf = sales; if (pay) payHook = pay; };
const save = () => store.write(FILE, db);
const S = () => db.settings;
const ready = () => S().on && S().lat != null && S().lng != null;

/* ---------- where: the distance on the Earth's surface ---------- */
function metres(lat1, lng1, lat2, lng2) {
  const R = 6371008.8, rad = Math.PI / 180, dLat = (lat2 - lat1) * rad, dLng = (lng2 - lng1) * rad;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(a)));
}
function place(loc) {
  const lat = Number(loc && loc.lat), lng = Number(loc && loc.lng), acc = Number(loc && loc.acc);
  if (!(Math.abs(lat) <= 90 && Math.abs(lng) <= 180) || !isFinite(lat) || !isFinite(lng) || (lat === 0 && lng === 0)) throw fail('Your phone did not give a position. Allow location for this page and try again.');
  if (!(acc > 0) || !isFinite(acc)) throw fail('Your phone did not say how exact its position is. Try again outside the bag or pocket, with location on.');
  const age = Number(loc.now) - Number(loc.at);   // measured on the phone's own clock, so a wrong clock does not matter
  if (!(age >= -5000 && age <= 120000)) throw fail('That position is too old. Wait a moment for a fresh one and try again.');
  const dist = Math.round(metres(S().lat, S().lng, lat, lng));
  const flags = [];
  if (acc < 3) flags.push('Unusually exact position (under 3 m): fake-GPS apps often report this');
  if (Math.abs(lat - S().lat) < 1e-7 && Math.abs(lng - S().lng) < 1e-7) flags.push('Exactly the saved café point');
  return { lat: Math.round(lat * 1e6) / 1e6, lng: Math.round(lng * 1e6) / 1e6, acc: Math.round(acc), dist, inside: dist <= S().radius && acc <= S().accuracy, flags };
}
const ipOf = req => String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',')[0].trim().replace(/^::ffff:/, '');

/* ---------- passkeys (WebAuthn), checked by hand ---------- */
/* a small CBOR reader: enough for an authenticator's attestation and its COSE key */
function cbor(buf) {
  let i = 0;
  const need = n => { if (i + n > buf.length) throw new Error('cbor: short'); };
  const len = ai => {
    if (ai < 24) return ai;
    if (ai === 24) { need(1); return buf[i++]; }
    if (ai === 25) { need(2); const v = buf.readUInt16BE(i); i += 2; return v; }
    if (ai === 26) { need(4); const v = buf.readUInt32BE(i); i += 4; return v; }
    if (ai === 27) { need(8); const v = Number(buf.readBigUInt64BE(i)); i += 8; return v; }
    throw new Error('cbor: length');
  };
  let depth = 0;
  const item = () => {
    need(1); const b = buf[i++], mt = b >> 5, ai = b & 31;
    if (++depth > 16) throw new Error('cbor: deep');
    try {
      if (mt === 7) { if (ai === 20) return false; if (ai === 21) return true; if (ai === 22 || ai === 23) return null; throw new Error('cbor: simple'); }
      const n = len(ai);
      if (mt === 0) return n;
      if (mt === 1) return -1 - n;
      if (mt === 2) { need(n); const v = Buffer.from(buf.subarray(i, i + n)); i += n; return v; }
      if (mt === 3) { need(n); const v = buf.subarray(i, i + n).toString('utf8'); i += n; return v; }
      if (mt === 4) { if (n > 64) throw new Error('cbor: big'); const a = []; for (let k = 0; k < n; k++) a.push(item()); return a; }
      if (mt === 5) { if (n > 64) throw new Error('cbor: big'); const m = new Map(); for (let k = 0; k < n; k++) { const key = item(); m.set(key, item()); } return m; }
      if (mt === 6) return item();
      throw new Error('cbor: type');
    } finally { depth--; }
  };
  const value = item(); return { value, end: i };
}
function authData(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 37) throw fail('The phone sent something we could not read. Try again.');
  const f = buf[32], out = { rpIdHash: buf.subarray(0, 32), up: !!(f & 1), uv: !!(f & 4), be: !!(f & 8), bs: !!(f & 16), at: !!(f & 64), count: buf.readUInt32BE(33) };
  if (out.at) {
    if (buf.length < 55) throw fail('The phone sent something we could not read. Try again.');
    out.aaguid = buf.subarray(37, 53).toString('hex');
    const l = buf.readUInt16BE(53); if (buf.length < 55 + l) throw fail('The phone sent something we could not read. Try again.');
    out.credId = Buffer.from(buf.subarray(55, 55 + l));
    try { out.cose = cbor(buf.subarray(55 + l)).value; } catch (e) { throw fail('The phone sent a key we could not read.'); }
  }
  return out;
}
function keyOf(cose) {
  if (!(cose instanceof Map)) throw fail('The phone sent a key we could not read.');
  const kty = cose.get(1), alg = cose.get(3);
  let k = null;
  if (kty === 2 && alg === -7 && cose.get(-1) === 1) k = { alg: -7, jwk: { kty: 'EC', crv: 'P-256', x: b64u(cose.get(-2)), y: b64u(cose.get(-3)) } };
  else if (kty === 3 && alg === -257) k = { alg: -257, jwk: { kty: 'RSA', n: b64u(cose.get(-1)), e: b64u(cose.get(-2)) } };
  else if (kty === 1 && alg === -8 && cose.get(-1) === 6) k = { alg: -8, jwk: { kty: 'OKP', crv: 'Ed25519', x: b64u(cose.get(-2)) } };
  if (!k) throw fail('This phone offered a kind of key we do not take. Try the phone\'s own browser (Safari on iPhone, Chrome on Android).');
  try { crypto.createPublicKey({ key: k.jwk, format: 'jwk' }); } catch (e) { throw fail('The phone sent a key we could not read.'); }
  return k;
}
function verifySig(k, data, sig) {
  try { return crypto.verify(k.alg === -8 ? null : 'sha256', data, crypto.createPublicKey({ key: k.jwk, format: 'jwk' }), sig); } catch (e) { return false; }
}
/* the site the passkeys belong to: SITE_URL when it is set, else the address the page was opened at (without "www.") */
function rp(req) {
  let host = '';
  try { if (process.env.SITE_URL) host = new URL(process.env.SITE_URL).hostname; } catch (e) { /* not a URL */ }
  if (!host) host = String(req.headers.host || 'localhost').replace(/:\d+$/, '');
  return host.toLowerCase().replace(/^www\./, '');
}
function originOk(origin, id) {
  let u; try { u = new URL(String(origin || '')); } catch (e) { return false; }
  const h = u.hostname.toLowerCase();
  return (u.protocol === 'https:' || (u.protocol === 'http:' && h === 'localhost')) && (h === id || h.endsWith('.' + id));
}
/* challenges: ours, for one person, one kind, used once, two minutes at most */
const challenges = new Map();
function challenge(uid, kind) {
  const now = Date.now();
  for (const [c, v] of challenges) if (v.exp < now) challenges.delete(c);
  if (challenges.size > 2000) challenges.clear();
  const open = [...challenges].filter(([, v]) => v.uid === uid);   // one person keeps at most 10 waiting, so nobody can push out the others'
  for (const [k] of open.slice(0, Math.max(0, open.length - 9))) challenges.delete(k);
  const c = b64u(crypto.randomBytes(32)); challenges.set(c, { uid, kind, exp: now + 120000 }); return c;
}
function client(cdj, type, uid, kind, req) {
  let c; try { c = JSON.parse(unb64u(cdj).toString('utf8')); } catch (e) { throw fail('The phone sent something we could not read. Try again.'); }
  const ch = challenges.get(String(c.challenge || '')); if (ch) challenges.delete(String(c.challenge));
  if (c.type !== type || !ch || ch.uid !== uid || ch.kind !== kind || ch.exp < Date.now()) throw fail('That took too long, or the page was opened twice. Try again.');
  if (!originOk(c.origin, rp(req)) || c.crossOrigin === true) throw fail('This was not done on the REFILL page.');
  return c;
}
const deviceOf = ua => { ua = String(ua || ''); return /iPhone/.test(ua) ? 'iPhone' : /iPad/.test(ua) ? 'iPad' : /Android/.test(ua) ? ((/;\s*([^;)]+?)\s+Build\//.exec(ua) || [])[1] || 'Android phone') : /Macintosh/.test(ua) ? 'Mac' : /Windows/.test(ua) ? 'Windows computer' : 'Phone'; };

/* register: make the options, then check what the phone made */
function regOptions(me, req) {
  const mine = db.creds.filter(c => c.uid === me.id);
  if (mine.length >= 3) throw fail('You already have three phones set up. Ask a manager to remove one first.');
  return { publicKey: {
    challenge: challenge(me.id, 'reg'), rp: { id: rp(req), name: 'REFILL' },
    user: { id: b64u(Buffer.from(me.id)), name: me.email || me.name, displayName: me.name },
    pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -8 }, { type: 'public-key', alg: -257 }],
    authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required', residentKey: 'preferred' },
    attestation: 'none', timeout: 90000, excludeCredentials: mine.map(c => ({ type: 'public-key', id: c.id })) } };
}
function register(me, b, req) {
  const r = b && b.cred && b.cred.response; if (!r) throw fail('The phone did not answer. Try again.');
  client(r.clientDataJSON, 'webauthn.create', me.id, 'reg', req);
  let att; try { att = cbor(unb64u(r.attestationObject)).value; } catch (e) { throw fail('The phone sent something we could not read. Try again.'); }
  if (!(att instanceof Map)) throw fail('The phone sent something we could not read. Try again.');
  const a = authData(att.get('authData'));
  if (!a.rpIdHash.equals(sha256(rp(req)))) throw fail('This key was made for another website.');
  if (!a.up || !a.uv) throw fail('The phone did not check your fingerprint or face. Set one up in the phone\'s settings, then try again.');
  if (!a.at || !a.credId || !a.credId.length) throw fail('The phone did not make a key. Try again.');
  const k = keyOf(a.cose), id = b64u(a.credId);
  if (db.creds.some(c => c.id === id)) throw fail('This phone is already set up.');
  const trusted = accounts.can(me, 'attendance') || !S().approve;
  const c = { id, uid: me.id, name: me.name, alg: k.alg, jwk: k.jwk, count: a.count, synced: a.bs, device: str(b.device, 40) || deviceOf(req.headers['user-agent']),
    createdAt: iso(), ok: trusted, okBy: trusted ? me.name : '', uses: 0 };
  db.creds.push(c); save();
  store.log('attendance', [`${me.name} set up fingerprint clock-in on ${c.device}${trusted ? '' : ' (waiting for a manager\'s OK)'}`]);
  return credView(c);
}
function authOptions(me, req) {
  const mine = db.creds.filter(c => c.uid === me.id);
  if (!mine.length) throw fail('Set up your fingerprint on this phone first.');
  return { publicKey: { challenge: challenge(me.id, 'auth'), rpId: rp(req), userVerification: 'required', timeout: 60000, allowCredentials: mine.map(c => ({ type: 'public-key', id: c.id })) } };
}
/* the fingerprint check: returns the key that signed */
function prove(me, cred, req) {
  const r = cred && cred.response; if (!r) throw fail('The phone did not answer. Try again.');
  const c = db.creds.find(x => x.id === String(cred.id || cred.rawId || ''));
  client(r.clientDataJSON, 'webauthn.get', me.id, 'auth', req);
  if (!c || c.uid !== me.id) throw fail('This phone is not set up for you. Set up your fingerprint again.');
  const raw = unb64u(r.authenticatorData), a = authData(raw);
  if (!a.rpIdHash.equals(sha256(rp(req)))) throw fail('This key was made for another website.');
  if (!a.up || !a.uv) throw fail('Your fingerprint or face was not checked. Try again.');
  if (r.userHandle && unb64u(r.userHandle).toString() !== me.id) throw fail('This fingerprint belongs to another account.');
  if (!verifySig(c, Buffer.concat([raw, sha256(unb64u(r.clientDataJSON))]), unb64u(r.signature))) throw fail('The fingerprint check did not pass. Try again.');
  if ((a.count || c.count) && a.count <= c.count) {   // a copied key would repeat or go back
    store.log('attendance', [`Refused ${me.name}'s clock-in: the phone's signature counter went back (${c.count} → ${a.count}), so the key may have been copied`]);
    throw fail('This phone\'s key looks copied, so it was refused. Ask a manager.');
  }
  c.count = a.count; c.lastUsedAt = iso(); c.uses = (c.uses || 0) + 1; c.synced = a.bs;
  if (!c.ok) throw fail('Your phone is waiting for a manager\'s OK. Ask them to approve it in Attendance → Phones.');
  return c;
}

/* ---------- punches and sessions ---------- */
const live = () => db.punches.filter(p => !p.removed);
const punchesOf = uid => live().filter(p => p.uid === uid).sort((a, b) => a.at < b.at ? -1 : a.at > b.at ? 1 : 0);
function stateOf(uid, now = Date.now()) {
  const list = punchesOf(uid), last = list[list.length - 1];
  if (!last || last.kind === 'out') return { in: false, last: last || null };
  const since = Date.parse(last.at), stale = now - since > S().autoClose * 3600e3;
  return { in: !stale, stale, since: last.at, last };
}
function sessionsOf(uid, now = Date.now()) {
  const out = []; let open = null;
  for (const p of punchesOf(uid)) {
    if (p.kind === 'in') { if (open) out.push({ in: open, out: null, missing: true }); open = p; }
    else if (open) { out.push({ in: open, out: p }); open = null; }
    else out.push({ in: null, out: p, orphan: true });
  }
  if (open) { const stale = now - Date.parse(open.at) > S().autoClose * 3600e3; out.push({ in: open, out: null, open: !stale, missing: stale }); }
  for (const s of out) {
    const a = s.in ? Date.parse(s.in.at) : null, b = s.out ? Date.parse(s.out.at) : null;
    s.day = wall(a != null ? a : b).day;
    s.minutes = a != null && b != null ? Math.max(0, Math.round((b - a) / 60000)) : s.open ? Math.max(0, Math.round((now - a) / 60000)) : 0;
  }
  return out;
}
/* the plan for one person on one day: { from, to, minutes } in Cairo minutes, or null for a day off */
function planOf(uid, day) {
  const sc = db.schedules[uid]; if (!sc || !sc.days) return null;
  const p = sc.days[wall(msOf(day, 720)).wd]; if (!p) return null;
  const to = p.to <= p.from ? p.to + 1440 : p.to;
  return { from: p.from, to, minutes: to - p.from };
}
function people() {
  const users = accounts.list(null).filter(u => !u.off), seen = new Set(users.map(u => u.id));
  for (const p of db.punches) if (!seen.has(p.uid)) { seen.add(p.uid); users.push({ id: p.uid, name: p.name, role: 'gone', off: true }); }
  return users.map(u => ({ id: u.id, name: u.name, role: u.role, off: !!u.off }));
}

/* one person's days from `from` to `to`: worked, planned, late, early, overtime, missing clock-outs, absent */
function sheetOf(uid, from, to, now = Date.now()) {
  const g = S().grace, t = wall(now).day, nowMin = wall(now).min, ss = sessionsOf(uid, now).filter(s => s.day >= from && s.day <= to);
  const since = [S().since, (db.schedules[uid] || {}).since].filter(Boolean).sort().pop() || '';
  const days = [];
  for (let d = from; d <= to; d = addDays(d, 1)) {
    const mine = ss.filter(s => s.day === d), plan = planOf(uid, d);
    if (!mine.length && (!plan || d > t || d < since)) continue;   // before attendance began, a planned day with nothing is not news
    const day = { day: d, plan: plan ? { from: hm(plan.from), to: hm(plan.to), minutes: plan.minutes } : null, sessions: mine.map(s => ({ in: s.in && pv(s.in), out: s.out && pv(s.out), minutes: s.minutes, open: !!s.open, missing: !!s.missing, orphan: !!s.orphan })),
      worked: mine.filter(s => !s.open).reduce((n, s) => n + s.minutes, 0), late: 0, early: 0, over: 0, absent: false, waiting: false, missing: mine.filter(s => s.missing || s.orphan).length, open: mine.some(s => s.open), extra: !plan && mine.length > 0 };
    const first = mine.find(s => s.in), last = [...mine].reverse().find(s => s.out);
    if (plan && first) { const m = Math.round((Date.parse(first.in.at) - msOf(d, plan.from)) / 60000); if (m > g) day.late = m; }
    if (plan && last && !day.open) { const m = Math.round((msOf(d, plan.to) - Date.parse(last.out.at)) / 60000); if (m > g) day.early = m; }
    if (plan && !day.open && day.worked - plan.minutes > g) day.over = day.worked - plan.minutes;
    if (plan && !mine.length) {   // planned, and nobody came: absent once the day or the shift is over; today before that, "not in yet"
      if (d < t || nowMin > plan.to) day.absent = true;
      else { day.waiting = true; if (nowMin > plan.from + g) day.lateNow = nowMin - plan.from; }
    }
    days.push(day);
  }
  const sum = f => days.reduce((n, d) => n + f(d), 0);
  return { days, totals: { days: days.filter(d => d.sessions.length).length, minutes: sum(d => d.worked), planned: sum(d => d.plan && d.day <= t ? d.plan.minutes : 0),
    late: days.filter(d => d.late).length, lateMin: sum(d => d.late), early: days.filter(d => d.early).length, earlyMin: sum(d => d.early), over: sum(d => d.over),
    missing: sum(d => d.missing), absent: days.filter(d => d.absent).length, extra: days.filter(d => d.extra).length } };
}
const pv = p => ({ id: p.id, at: p.at, kind: p.kind, dist: p.dist, acc: p.acc, by: p.by || '', manual: !!p.manual, note: p.note || '', edited: p.was ? { was: p.was, by: p.editedBy, reason: p.reason } : null, flags: p.flags || [], device: p.device || '', ip: p.ip || '' });
const credView = c => ({ id: c.id, uid: c.uid, name: c.name, device: c.device, createdAt: c.createdAt, lastUsedAt: c.lastUsedAt || null, uses: c.uses || 0, synced: !!c.synced, ok: !!c.ok, okBy: c.okBy || '' });
const tryView = t => ({ at: t.at, uid: t.uid, name: t.name, kind: t.kind, reason: t.reason, dist: t.dist, acc: t.acc, lat: t.lat, lng: t.lng });

/* ---------- the staff side: /clock, through /api/admin/clock, any signed-in person ---------- */
function meView(me, req) {
  const st = stateOf(me.id), mine = db.creds.filter(c => c.uid === me.id), t = today(), now = Date.now();
  const todays = punchesOf(me.id).filter(p => wall(Date.parse(p.at)).day === t).map(pv);
  const week = addDays(t, -((wall(now).wd + 1) % 7));   // the week starts on Saturday
  const wk = sheetOf(me.id, week, t);
  let next = null;
  for (let i = 0; i < 8 && !next; i++) { const d = addDays(t, i), p = planOf(me.id, d); if (p && (i > 0 || wall(now).min < p.to)) next = { day: d, from: hm(p.from), to: hm(p.to) }; }
  return { me: { id: me.id, name: me.name, role: me.role }, ready: ready(), on: S().on, place: ready() ? { lat: S().lat, lng: S().lng, radius: S().radius, accuracy: S().accuracy } : null, wifi: S().wifi,
    state: { in: st.in, stale: !!st.stale, since: st.since || null }, today: todays, week: { from: week, minutes: wk.totals.minutes + (st.in ? Math.round((now - Date.parse(st.since)) / 60000) : 0) },
    next, phones: mine.map(credView), rpId: rp(req), now: iso() };
}
function punch(me, b, req) {
  if (!S().on) throw fail('Clocking in is switched off. Ask a manager.');
  if (!ready()) throw fail('The café\'s location is not set yet. Ask a manager to set it in Attendance → Setup.');
  const kind = b.kind === 'out' ? 'out' : 'in', st = stateOf(me.id);
  if (kind === 'in' && st.in) throw fail('You are already clocked in. Clock out first.');
  if (kind === 'out' && !st.in) throw fail(st.stale ? 'Your last clock-in was too long ago to close. Ask a manager to fix it, then clock in.' : 'You are not clocked in.');
  const c = prove(me, b.cred, req);   // the fingerprint first: a refused place is then known to be this person
  const ip = ipOf(req);
  let where;
  try {
    where = place(b.loc);
    if (!where.inside) {
      const why = where.dist > S().radius ? `You are ${where.dist >= 1000 ? (where.dist / 1000).toFixed(1) + ' km' : where.dist + ' m'} from REFILL. Clock ${kind} from the café (within ${S().radius} m).`
        : `Your phone is only sure of its position to ±${where.acc} m. Step near a window or outside the door for a moment, then try again.`;
      throw Object.assign(fail(why), { where });
    }
    if (S().wifi && S().ips.length && !S().ips.includes(ip)) throw Object.assign(fail('Connect to the café Wi-Fi, then try again.'), { where });
  } catch (e) {
    const w = e.where || {};
    db.tries.unshift({ at: iso(), uid: me.id, name: me.name, kind, reason: e.message, dist: w.dist != null ? w.dist : null, acc: w.acc || null, lat: w.lat || null, lng: w.lng || null, ip });
    db.tries = db.tries.slice(0, 1000); save();
    throw e;
  }
  const p = { id: rid('pu'), uid: me.id, name: me.name, kind, at: iso(), lat: where.lat, lng: where.lng, acc: where.acc, dist: where.dist, cred: c.id.slice(0, 12), device: c.device, ip, flags: where.flags, by: 'self' };
  db.punches.push(p); save();
  return { punch: pv(p) };
}
const clock = {
  perm: '*',
  get(ctx) { return meView(ctx.me, ctx.req); },
  post(ctx, b) {
    const me = ctx.me, a = String(b.action || '');
    if (a === 'reg-options') return regOptions(me, ctx.req);
    if (a === 'register') { const c = register(me, b, ctx.req); return { ...meView(me, ctx.req), made: c }; }
    if (a === 'options') return authOptions(me, ctx.req);
    if (a === 'where') { if (!ready()) throw fail('The café\'s location is not set yet.'); const w = place(b.loc); return { dist: w.dist, acc: w.acc, inside: w.inside, radius: S().radius, accuracy: S().accuracy }; }
    if (a === 'punch') { const out = punch(me, b, ctx.req); return { ...meView(me, ctx.req), ...out }; }
    if (a === 'forget') {
      const c = db.creds.find(x => x.id === String(b.id || '') && x.uid === me.id); if (!c) throw fail('That phone is no longer set up.');
      db.creds.splice(db.creds.indexOf(c), 1); save(); store.log('attendance', [`${me.name} removed fingerprint clock-in from ${c.device}`]);
      return meView(me, ctx.req);
    }
    throw fail('That did not work. Please try again.');
  },
};

/* ---------- the manager side: /admin → Attendance ---------- */
function minOf(s) { const m = /^(\d{1,2}):(\d{2})$/.exec(String(s || '').trim()); if (!m || +m[1] > 23 || +m[2] > 59) return null; return +m[1] * 60 + +m[2]; }
function saveSettings(x, me, req) {
  const s = S(), was = { ...s }, num = (v, lo, hi, msg) => { const n = Number(v); if (!isFinite(n) || n < lo || n > hi) throw fail(msg); return Math.round(n); };
  const out = { ...s };
  if ('on' in x) out.on = !!x.on;
  if ('lat' in x || 'lng' in x) {
    if (x.lat === '' || x.lat == null) { out.lat = null; out.lng = null; }
    else {
      const lat = Number(x.lat), lng = Number(x.lng);
      if (!(Math.abs(lat) <= 90) || !(Math.abs(lng) <= 180) || (lat === 0 && lng === 0)) throw fail('That location does not look right. Use “Use where I am now” inside the café, or paste the numbers from Google Maps.');
      out.lat = Math.round(lat * 1e6) / 1e6; out.lng = Math.round(lng * 1e6) / 1e6;
    }
  }
  if ('radius' in x) out.radius = num(x.radius, 20, 1000, 'The distance goes from 20 to 1000 metres.');
  if ('accuracy' in x) out.accuracy = num(x.accuracy, 10, 200, 'The accuracy goes from 10 to 200 metres.');
  if ('grace' in x) out.grace = num(x.grace, 0, 60, 'Minutes of grace go from 0 to 60.');
  if ('autoClose' in x) out.autoClose = num(x.autoClose, 4, 24, 'A shift left open closes itself after 4 to 24 hours.');
  if ('otRate' in x) { const n = Number(x.otRate); if (!isFinite(n) || n < 1 || n > 3) throw fail('Overtime is paid at 1 to 3 times the hourly rate.'); out.otRate = Math.round(n * 100) / 100; }
  if ('approve' in x) out.approve = !!x.approve;
  if ('wifi' in x) out.wifi = !!x.wifi;
  if (Array.isArray(x.ips)) out.ips = [...new Set(x.ips.map(i => str(i, 45)).filter(i => /^[0-9a-f:.]{3,45}$/i.test(i)))].slice(0, 6);
  if (x.addHere) { const ip = ipOf(req); if (!out.ips.includes(ip)) out.ips = [...out.ips, ip].slice(-6); }
  if (out.wifi && !out.ips.length) throw fail('Add the café\'s network first: open this page on the café Wi-Fi and press “Add this network”.');
  if (out.lat != null && !out.since) out.since = today();
  db.settings = out; save();
  const lines = [];
  if (was.on !== out.on) lines.push(out.on ? 'Clocking in switched on' : 'Clocking in switched off');
  if (was.lat !== out.lat || was.lng !== out.lng) lines.push(out.lat == null ? 'Café location cleared' : `Café location set to ${out.lat}, ${out.lng}`);
  if (was.radius !== out.radius) lines.push(`Clock-in distance: ${was.radius} m → ${out.radius} m`);
  if (was.accuracy !== out.accuracy) lines.push(`Position must be sure to ${out.accuracy} m`);
  if (was.grace !== out.grace) lines.push(`Grace before “late”: ${out.grace} minutes`);
  if (was.otRate !== out.otRate) lines.push(`Overtime paid at ×${out.otRate}`);
  if (was.approve !== out.approve) lines.push(out.approve ? 'New phones need a manager\'s OK' : 'New phones work at once');
  if (was.wifi !== out.wifi) lines.push(out.wifi ? 'Clocking in only on the café Wi-Fi' : 'Clocking in on any network');
  if (JSON.stringify(was.ips) !== JSON.stringify(out.ips)) lines.push(`Café networks: ${out.ips.length}`);
  if (lines.length) store.log('attendance', lines);
}
function saveSchedule(x, me) {
  const u = accounts.byId(x.uid); if (!u) throw fail('That person no longer exists.');
  const days = {};
  for (let d = 0; d < 7; d++) {
    const v = x.days && x.days[d]; if (!v) continue;
    const from = minOf(v.from), to = minOf(v.to);
    if (from == null || to == null) throw fail(`Write the hours for ${u.name} like 09:00 and 17:00.`);
    if (from === to) throw fail(`${u.name}'s shift starts and ends at the same time.`);
    days[d] = { from, to };
  }
  const was = db.schedules[x.uid];
  db.schedules[x.uid] = { days, since: (was && was.since) || today(), by: me.name, at: iso() };
  if (!Object.keys(days).length) delete db.schedules[x.uid];
  save(); store.log('attendance', [`Schedule for ${u.name}: ${Object.keys(days).map(d => `${WD[d]} ${hm(days[d].from)}–${hm(days[d].to)}`).join(', ') || 'no fixed days'}`]);
}
/* "2026-12-10" and "08:57" in Cairo → the moment */
function momentOf(day, time) {
  const m = minOf(time); if (!isDay(day) || m == null) throw fail('Choose the day and write the time like 08:57.');
  const t = msOf(day, m); if (t > Date.now() + 60000) throw fail('That time has not happened yet.');
  return t;
}
function punchAct(x, me) {
  const reason = str(x.reason, 160); if (reason.length < 3) throw fail('Write why it is being changed. It is kept with the record.');
  if (x.add) {
    const u = accounts.byId(x.add.uid); if (!u) throw fail('That person no longer exists.');
    const t = momentOf(x.add.day, x.add.time), kind = x.add.kind === 'out' ? 'out' : 'in';
    const p = { id: rid('pu'), uid: u.id, name: u.name, kind, at: iso(t), manual: true, by: me.name, note: reason, dist: null, acc: null };
    db.punches.push(p); save(); store.log('attendance', [`${me.name} added a clock-${kind} for ${u.name} at ${x.add.day} ${x.add.time}: ${reason}`]);
    return;
  }
  const p = db.punches.find(y => y.id === String(x.id || '') && !y.removed); if (!p) throw fail('That record no longer exists.');
  if (x.remove) { p.removed = { by: me.name, at: iso(), reason }; save(); store.log('attendance', [`${me.name} removed ${p.name}'s clock-${p.kind} of ${p.at}: ${reason}`]); return; }
  if (x.time) {
    const t = momentOf(x.day || wall(Date.parse(p.at)).day, x.time);
    if (!p.was) p.was = p.at;
    p.at = iso(t); p.editedBy = me.name; p.reason = reason; save();
    store.log('attendance', [`${me.name} moved ${p.name}'s clock-${p.kind} from ${p.was} to ${p.at}: ${reason}`]);
    return;
  }
  throw fail('That did not work. Please try again.');
}
function keyAct(x, me) {
  const c = db.creds.find(y => y.id === String(x.id || '')); if (!c) throw fail('That phone is no longer set up.');
  if (x.approve) { c.ok = true; c.okBy = me.name; store.log('attendance', [`${me.name} approved ${c.name}'s ${c.device} for clocking in`]); }
  else if (x.remove) { db.creds.splice(db.creds.indexOf(c), 1); store.log('attendance', [`${me.name} removed ${c.name}'s ${c.device} from clocking in`]); }
  else throw fail('That did not work. Please try again.');
  save();
}
function board(now = Date.now()) {
  const t = today(), ps = people();
  const rows = ps.map(p => {
    const st = stateOf(p.id, now), sh = sheetOf(p.id, t, t, now), d = sh.days[0] || null;
    return { id: p.id, name: p.name, role: p.role, off: p.off, in: st.in, since: st.since || null, stale: !!st.stale, plan: d && d.plan, late: d ? d.late : 0, lateNow: d && d.lateNow || 0, absent: !!(d && d.absent), waiting: !!(d && d.waiting),
      phones: db.creds.filter(c => c.uid === p.id).length, pending: db.creds.filter(c => c.uid === p.id && !c.ok).length };
  });
  const todays = live().filter(p => wall(Date.parse(p.at)).day === t).sort((a, b) => a.at < b.at ? 1 : -1).map(p => ({ ...pv(p), name: p.name, uid: p.uid, lat: p.lat, lng: p.lng }));
  const tries = db.tries.filter(x => wall(Date.parse(x.at)).day === t).map(tryView);
  return { rows, today: todays, tries, recentTries: db.tries.slice(0, 40).map(tryView) };
}
/* ---------- pay: hours × the person's rate, overtime (past the plan) at ×otRate. Only for people who may see salaries. ---------- */
const rateOf = uid => payHook ? payHook.hour(uid) || 0 : (db.rates[uid] && db.rates[uid].hour) || 0;   // Salaries keeps the pay once it is connected
const payOf = (uid, worked, over) => { const h = rateOf(uid); return h ? r2(h * (worked - over) / 60 + h * S().otRate * over / 60) : 0; };
function payView(sheet, from, to) {
  const rows = sheet.map(p => ({ id: p.id, hour: rateOf(p.id), monthly: !!(payHook && payHook.type && payHook.type(p.id) === 'monthly'), pay: payOf(p.id, p.totals.minutes, p.totals.over), overPay: rateOf(p.id) ? r2(rateOf(p.id) * S().otRate * p.totals.over / 60) : 0 }));
  const total = r2(rows.reduce((n, r) => n + r.pay, 0)), s = salesOf ? salesOf(from, to) : null;
  return { otRate: S().otRate, rows, total, missing: sheet.filter(p => p.totals.minutes && !rateOf(p.id)).map(p => p.name),
    sales: s, share: s && s.net > 0 ? r2(total / s.net * 100) : null };
}
function rateAct(x, me) {
  if (!accounts.can(me, 'salaries')) throw Object.assign(fail('Only people who can open Salaries can see or set pay.'), { status: 403 });
  const u = accounts.byId(x.uid); if (!u) throw fail('That person no longer exists.');
  const h = x.hour === '' || x.hour == null ? 0 : Number(x.hour);
  if (!isFinite(h) || h < 0 || h > 10000) throw fail('Write the pay per hour in EGP, like 45.');
  if (payHook) return payHook.set(u.id, h, me);
  const was = rateOf(u.id);
  if (h) db.rates[u.id] = { hour: r2(h), by: me.name, at: iso() }; else delete db.rates[u.id];
  save(); store.log('attendance', [`Pay per hour for ${u.name}: ${was || '–'} → ${h ? r2(h) + ' EGP' : '–'}`]);
}

function csvRows(from, to, pay) {
  const rows = [['Person', 'Day', 'Planned from', 'Planned to', 'Clock in', 'Clock out', 'Hours', 'Late (min)', 'Left early (min)', 'Overtime (min)', 'Note'].concat(pay ? ['Pay per hour (EGP)', 'Pay for the day (EGP)'] : [])];
  const at = p => p ? new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(p.at)) : '';
  for (const p of people()) {
    const sh = sheetOf(p.id, from, to);
    for (const d of sh.days) {
      const money = last => pay ? [rateOf(p.id) || '', last ? payOf(p.id, d.worked, d.over) : ''] : [];
      if (!d.sessions.length) { rows.push([p.name, d.day, d.plan ? d.plan.from : '', d.plan ? d.plan.to : '', '', '', 0, '', '', '', d.absent ? 'Absent' : d.waiting ? 'Not in yet' : ''].concat(money(true))); continue; }
      d.sessions.forEach((s, i) => rows.push([p.name, d.day, i === 0 && d.plan ? d.plan.from : '', i === 0 && d.plan ? d.plan.to : '', at(s.in), at(s.out), r2(s.minutes / 60), i === 0 ? d.late || '' : '', i === d.sessions.length - 1 ? d.early || '' : '', i === d.sessions.length - 1 ? d.over || '' : '',
        [s.missing ? 'No clock-out' : '', s.orphan ? 'Clock-out without clock-in' : '', s.open ? 'Still in' : '', d.extra ? 'Not a planned day' : '', (s.in && s.in.manual) || (s.out && s.out.manual) ? 'Added by a manager' : '', (s.in && s.in.edited) || (s.out && s.out.edited) ? 'Time changed by a manager' : ''].filter(Boolean).join('; ')].concat(money(i === d.sessions.length - 1))));
    }
  }
  return rows;
}
const admin = {
  perm: 'attendance',
  get(ctx) {
    const q = ctx.url.searchParams, t = today();
    let from = q.get('from'), to = q.get('to');
    if (!isDay(from) || !isDay(to) || from > to) { to = t; from = addDays(t, -6); }
    if ((Date.parse(to) - Date.parse(from)) / 864e5 > 366) throw Object.assign(fail('Pick a period of one year or less.'), { status: 400 });
    const owner = accounts.can(ctx.me, 'salaries');   // pay is seen by people who can open Salaries
    if (q.get('csv')) return ctx.csv(`refill-attendance-${from}-to-${to}.csv`, csvRows(from, to, owner));
    const ps = people(), sheet = ps.map(p => ({ id: p.id, name: p.name, role: p.role, off: p.off, ...sheetOf(p.id, from, to) })).filter(p => !p.off || p.days.some(d => d.sessions.length));
    return { today: t, from, to, settings: { ...S(), hereIp: ipOf(ctx.req) }, ready: ready(), board: board(), people: ps, sheet, pay: owner ? payView(sheet, from, to) : null,
      schedules: Object.fromEntries(Object.entries(db.schedules).map(([uid, s]) => [uid, { days: Object.fromEntries(Object.entries(s.days).map(([d, v]) => [d, { from: hm(v.from), to: hm(v.to) }])), since: s.since }])),
      phones: db.creds.map(credView), owner };
  },
  post(ctx, b) {
    const me = ctx.me;
    if (b.settings) saveSettings(b.settings, me, ctx.req);
    else if (b.schedule) saveSchedule(b.schedule, me);
    else if (b.punch) punchAct(b.punch, me);
    else if (b.key) keyAct(b.key, me);
    else if (b.rate) rateAct(b.rate, me);
    else throw fail('That did not work. Please try again.');
    return admin.get({ ...ctx, url: new URL('http://x/?from=' + encodeURIComponent(b.from || '') + '&to=' + encodeURIComponent(b.to || '')) });
  },
};

/* for salaries.js */
const forPay = { people, sheet: (uid, from, to) => sheetOf(uid, from, to), settings: () => ({ ...S() }), today, addDays, rates: () => ({ ...db.rates }) };
module.exports = { clock, admin, connect, forPay, backup: () => ({ settings: db.settings, schedules: db.schedules, rates: db.rates, punches: db.punches, phones: db.creds.map(credView) }),
  _test: { metres, cbor, authData, keyOf, msOf, wall, sheetOf, sessionsOf, db: () => db, rp, originOk } };
