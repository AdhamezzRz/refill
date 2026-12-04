/* REFILL · accounts for the admin panel: people sign in with an email address and a password.
   Zero dependencies.

   - Passwords are never stored: only a salted scrypt hash. Accounts live in data/users.json, next to a random
     secret that signs the session cookie.
   - The first account (the owner) is created on the first visit to /admin. To stop a stranger claiming it, that
     one step asks for a setup code: the bar screen key (STAFF_KEY), or ADMIN_KEY when that is set.
   - The owner gets a recovery code. It resets a forgotten password without email. Everyone else asks an owner.
   - Roles: owner (everything, including people), manager (menu, prices, orders, reports, settings),
     staff (orders and Refill Cards only).
   - A session is a signed cookie carrying the account id, an expiry and the account's "version". Changing a
     password raises the version, which signs that account out everywhere else. */
'use strict';
const crypto = require('crypto');
const store = require('./store');

const FILE = 'users.json', COOKIE = 'refill_admin';
const ROLES = ['owner', 'manager', 'staff'];
const CAN = {
  owner: ['today', 'orders', 'menu', 'reports', 'cards', 'settings', 'refund', 'backup', 'team'],
  manager: ['today', 'orders', 'menu', 'reports', 'cards', 'settings', 'refund'],
  staff: ['orders', 'cards'],
};
const env = k => String(process.env[k] || '').trim();
const fail = store.fail;

let db = store.read(FILE, null);
if (!db || !Array.isArray(db.users)) db = { secret: crypto.randomBytes(32).toString('hex'), users: [] };
if (!/^[a-f0-9]{64}$/.test(String(db.secret || ''))) db.secret = crypto.randomBytes(32).toString('hex');
const save = () => store.write(FILE, db);

/* ---------- hashing ---------- */
const scrypt = (text, salt) => new Promise((ok, no) => crypto.scrypt(String(text).normalize('NFKC'), Buffer.from(salt, 'hex'), 64, { N: 16384, r: 8, p: 1 }, (e, key) => e ? no(e) : ok(key.toString('hex'))));
const eq = (a, b) => { a = Buffer.from(String(a || '')); b = Buffer.from(String(b || '')); return a.length === b.length && a.length > 0 && crypto.timingSafeEqual(a, b); };
const sha = s => crypto.createHash('sha256').update(String(s)).digest('hex');
async function seal(text) { const salt = crypto.randomBytes(16).toString('hex'); return { salt, hash: await scrypt(text, salt) }; }
const opens = async (sealed, text) => !!sealed && eq(await scrypt(text, sealed.salt), sealed.hash);
const DUMMY = { salt: '00'.repeat(16), hash: '00'.repeat(64) };   // so an unknown email takes as long as a wrong password

/* ---------- checking what people type ---------- */
const cleanName = s => String(s || '').replace(/[<>\u0000-\u001f]/g, '').replace(/\s+/g, ' ').trim().slice(0, 60);
const cleanEmail = s => String(s || '').trim().toLowerCase().slice(0, 120);
const COMMON = new Set(['password', 'password1', 'password123', '12345678', '123456789', '1234567890', 'qwertyui', 'qwerty123', '11111111', '00000000', 'iloveyou', 'refill123', 'refillcafe', 'admin123', 'adminadmin', 'abc12345']);
function checkEmail(email, exceptId) {
  if (!/^[^\s@<>]+@[^\s@<>]+\.[a-z]{2,}$/.test(email)) throw fail('That email address does not look right.');
  if (db.users.some(u => u.email === email && u.id !== exceptId)) throw fail('Someone already signs in with that email address.');
}
function checkPassword(pw, email, name) {
  pw = String(pw || '');
  if (pw.length < 8) throw fail('Use a password of at least 8 characters.');
  if (pw.length > 200) throw fail('That password is too long.');
  const low = pw.toLowerCase();
  if (COMMON.has(low) || /^(.)\1+$/.test(pw) || low === email || low === String(email).split('@')[0] || (name && low === name.toLowerCase())) throw fail('That password is too easy to guess. Pick another one.');
  return pw;
}
const newCode = () => { const A = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789', b = crypto.randomBytes(16); return [0, 4, 8, 12].map(i => [0, 1, 2, 3].map(j => A[b[i + j] % A.length]).join('')).join('-'); };
const codeKey = s => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '');

/* ---------- the people ---------- */
const view = (u, me) => ({ id: u.id, name: u.name, email: u.email, role: u.role, createdAt: u.createdAt, lastLoginAt: u.lastLoginAt || null, you: !!me && me.id === u.id, mustChange: !!u.mustChange });
const byId = id => db.users.find(u => u.id === String(id || '')) || null;
const owners = () => db.users.filter(u => u.role === 'owner');
const count = () => db.users.length;
const can = (u, what) => !!u && (CAN[u.role] || []).includes(what);
const session = u => ({ name: u.name, email: u.email, role: u.role, can: CAN[u.role] || [], mustChange: !!u.mustChange });

/* the code that lets the very first account be created */
function setupCodes() { const a = []; if (env('ADMIN_KEY').length >= 10) a.push(env('ADMIN_KEY')); if (env('STAFF_KEY').length >= 6) a.push(env('STAFF_KEY')); return a; }
const setupOk = code => { const h = sha(String(code || '').trim()); return setupCodes().map(c => eq(sha(c), h)).some(Boolean); };

async function add({ name, email, password, role }, temporary) {
  name = cleanName(name); email = cleanEmail(email);
  if (name.length < 2) throw fail('Add a name.');
  checkEmail(email); checkPassword(password, email, name);
  if (!ROLES.includes(role)) throw fail('Pick a role.');
  if (db.users.length >= 40) throw fail('That is the most accounts this panel holds. Remove one first.');
  const u = { id: crypto.randomBytes(4).toString('hex'), name, email, role, pw: await seal(password), ver: 1, createdAt: new Date().toISOString() };
  if (temporary) u.mustChange = true;
  checkEmail(email);   // again: two requests can arrive while the password is being hashed
  db.users.push(u); save(); return u;
}
let settingUp = false;
async function setup(input) {
  if (settingUp) throw fail('The owner account is being created. Try again in a moment.');
  settingUp = true;
  try { return await firstAccount(input); } finally { settingUp = false; }
}
async function firstAccount({ name, email, password, code }) {
  if (count()) throw fail('The owner account already exists. Sign in instead.');
  if (!setupCodes().length) throw fail('The setup code is not configured on the server yet.');
  if (!setupOk(code)) throw fail('That setup code is not right. It is the key of the bar screen.');
  const pw = String(password || '');
  if (setupCodes().some(c => c === pw)) throw fail('Do not use the setup code as your password.');
  const recovery = newCode(), sealed = await seal(codeKey(recovery));
  const u = await add({ name, email, password, role: 'owner' });
  u.recovery = sealed; save();
  return { user: u, recovery };
}
async function verify(email, password) {
  const u = db.users.find(x => x.email === cleanEmail(email));
  const ok = await opens(u ? u.pw : DUMMY, password);
  if (!u || !ok) return null;
  u.lastLoginAt = new Date().toISOString(); save(); return u;
}
async function setPassword(u, password, opts = {}) {
  checkPassword(password, u.email, u.name);
  if (await opens(u.pw, password)) throw fail('That is the password you already have. Pick a new one.');
  u.pw = await seal(password); u.ver++;
  if (opts.temporary) u.mustChange = true; else delete u.mustChange;
  save(); return u;
}
async function newRecovery(u) { const code = newCode(); u.recovery = await seal(codeKey(code)); save(); return code; }
/* a forgotten password: the owner's recovery code (or ADMIN_KEY from the server settings) sets a new one */
async function recover(email, code, password) {
  const u = db.users.find(x => x.email === cleanEmail(email)), key = codeKey(code);
  const byCode = await opens(u && u.recovery ? u.recovery : DUMMY, key);
  const byKey = !!u && u.role === 'owner' && env('ADMIN_KEY').length >= 10 && eq(sha(env('ADMIN_KEY')), sha(String(code || '').trim()));
  if (!u || !(byCode || byKey)) return null;
  await setPassword(u, password);
  const recovery = await newRecovery(u);   // a recovery code works once
  u.lastLoginAt = new Date().toISOString(); save();
  return { user: u, recovery };
}
function update(u, { name, email, role }) {
  const lines = [];
  if (name != null) { const n = cleanName(name); if (n.length < 2) throw fail('Add a name.'); if (n !== u.name) { lines.push(`${u.name} is now called ${n}`); u.name = n; } }
  if (email != null) { const e = cleanEmail(email); if (e !== u.email) { checkEmail(e, u.id); lines.push(`${u.name}: email changed to ${e}`); u.email = e; u.ver++; } }
  if (role != null && role !== u.role) {
    if (!ROLES.includes(role)) throw fail('Pick a role.');
    if (u.role === 'owner' && owners().length === 1) throw fail('This is the only owner. Make someone else an owner first.');
    lines.push(`${u.name}: role changed from ${u.role} to ${role}`); u.role = role; u.ver++;
    if (role !== 'owner') delete u.recovery;
  }
  if (lines.length) save();
  return lines;
}
function remove(u) {
  if (u.role === 'owner' && owners().length === 1) throw fail('This is the only owner. Make someone else an owner first.');
  db.users = db.users.filter(x => x.id !== u.id); save();
}
function signOutEverywhere(u) { u.ver++; save(); }

/* ---------- sessions ---------- */
const secure = req => String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim() === 'https';
const sign = s => crypto.createHmac('sha256', Buffer.from(db.secret, 'hex')).update(s).digest('hex');
/* keep = true: 30 days, kept after the browser closes. Otherwise 12 hours and gone when the browser closes. */
function cookieFor(req, u, keep) {
  const exp = (Date.now() + (keep ? 30 * 864e5 : 12 * 36e5)).toString(36), body = `${u.id}.${exp}.${u.ver}.${keep ? 1 : 0}`;
  return `${COOKIE}=${body}.${sign(body)}; Path=/; HttpOnly; SameSite=Strict${keep ? '; Max-Age=' + 30 * 86400 : ''}${secure(req) ? '; Secure' : ''}`;
}
const clearCookie = req => `${COOKIE}=x; Path=/; HttpOnly; SameSite=Strict; Max-Age=0${secure(req) ? '; Secure' : ''}`;
function fromRequest(req) {
  const m = new RegExp('(?:^|;\\s*)' + COOKIE + '=(([a-f0-9]{8})\\.([a-z0-9]+)\\.(\\d+)\\.([01]))\\.([a-f0-9]{64})').exec(String(req.headers.cookie || ''));
  if (!m || !eq(sign(m[1]), m[6]) || !(parseInt(m[3], 36) > Date.now())) return null;
  const u = byId(m[2]);
  return u && String(u.ver) === m[4] ? Object.assign(Object.create(null), { user: u, keep: m[5] === '1' }) : null;
}

module.exports = {
  ROLES, count, can, session, view, byId, list: me => db.users.map(u => view(u, me)), owners,
  canSetup: () => setupCodes().length > 0, setup, add, verify, opens: (u, pw) => opens(u.pw, pw), setPassword, newRecovery, recover, update, remove, signOutEverywhere,
  cookieFor, clearCookie, fromRequest, hasRecovery: u => !!u.recovery, checkPassword,
};
