/* REFILL · accounts for the admin panel: people sign in with an email address and a password.
   Zero dependencies.

   - Passwords are never stored: only a salted scrypt hash. Accounts live in data/users.json, next to a random
     secret that signs the session cookie.
   - The first account (the owner) is created on the first visit to /admin. To stop a stranger claiming it, that
     one step asks for a setup code: the bar screen key (STAFF_KEY), or ADMIN_KEY when that is set.
   - The owner gets a recovery code. It resets a forgotten password without email. Everyone else asks an owner.
   - Roles are sets of permissions: owner (everything, including people and backups), manager (menu, prices,
     orders, refunds, reports, cards, settings), staff (orders and Refill Cards), accountant (today and reports),
     and custom, where an owner ticks exactly what that one person may open. People and Backup stay with owners.
   - Nobody types a password for someone else. An owner makes an invitation: a link that works once, for 7 days,
     on which the invited person chooses their own password. A forgotten password is a reset link (24 hours).
     Only a hash of each link is stored. There is no mail server: the owner sends the link (WhatsApp, email).
   - An account can be switched off (signed out everywhere, cannot sign in) without being removed.
   - A session is a signed cookie carrying the account id, an expiry and the account's "version". Changing a
     password raises the version, which signs that account out everywhere else. */
'use strict';
const crypto = require('crypto');
const store = require('./store');

const FILE = 'users.json', COOKIE = 'refill_admin';
const ROLES = ['owner', 'manager', 'staff', 'accountant', 'custom'];
/* every permission, in the order the panel shows them: [key, name, what it allows] */
const PERMS = [
  ['today', 'Today', 'The live dashboard: sales so far today and the orders in progress.'],
  ['orders', 'Orders', 'See online orders, with customer names and phone numbers, and mark them ready or collected.'],
  ['refund', 'Refunds', 'Mark an order as refunded, which takes it out of the sales figures.'],
  ['menu', 'Menu and prices', 'Change items, prices and photos, mark things sold out, and publish the menu.'],
  ['offers', 'Offers and coupons', 'Make and change happy hours, promotions, coupon codes and the discounts the till can give.'],
  ['till', 'The till', 'Take orders and payments at the bar (/pos), open and close a shift, keep bills open for tables, sell gift cards.'],
  ['discount', 'Free discounts', 'Type any discount at the till, with a reason. Without this, only the discounts in the list can be given.'],
  ['shifts', 'Shifts and till setup', 'See every shift and its cash count, gift cards, tables, delivery zones, ways to pay and the receipt.'],
  ['customers', 'Customers', 'See every customer with their mobile number, orders and spending, add tags and notes, and download the list.'],
  ['stock', 'Inventory', 'Stock, recipes and costs, purchases, waste and counts.'],
  ['attendance', 'Attendance', 'See who is in, timesheets, lateness and hours, set the team\'s schedule, fix a clock-in, approve phones and set where the café is.'],
  ['salaries', 'Salaries', 'Each person\'s pay, monthly or by the hour, deductions, bonuses, advances and payslips, and marking the month paid.'],
  ['reports', 'Reports', 'Sales reports and the Excel exports.'],
  ['cards', 'Refill Cards', 'See the loyalty cards with customer names and phone numbers, add or take back stamps, edit or remove a card.'],
  ['settings', 'Settings', 'Opening hours, pausing online ordering, how the Refill Card works, and the activity log.'],
  ['cameras', 'Cameras', 'Watch the café cameras live, see what they caught (motion, someone at the door after hours) and which hours were recorded. Only the owner can add or change a recorder.'],
  ['backup', 'Backup', 'Download every order, card and customer phone number in one file.'],
  ['team', 'People', 'Invite people, decide what they can open, switch them off or remove them.'],
  ['api', 'API and webhooks', 'Make keys that let another program read orders, the menu, customers, stock or sales, and send events to other systems.'],
];
const OWNER_ONLY = ['backup', 'team', 'api'];   // never handed out with a custom role
const GRANTABLE = PERMS.map(p => p[0]).filter(k => !OWNER_ONLY.includes(k));
const CAN = {
  owner: PERMS.map(p => p[0]),
  manager: ['today', 'orders', 'refund', 'menu', 'offers', 'till', 'discount', 'shifts', 'customers', 'stock', 'attendance', 'reports', 'cards', 'settings'],
  staff: ['orders', 'till', 'cards'],
  accountant: ['today', 'reports', 'attendance', 'salaries'],
};
const INVITE_DAYS = 7, RESET_HOURS = 24;
const env = k => String(process.env[k] || '').trim();
const fail = store.fail;

let db = store.read(FILE, null);
if (!db || !Array.isArray(db.users)) db = { secret: crypto.randomBytes(32).toString('hex'), users: [] };
if (!/^[a-f0-9]{64}$/.test(String(db.secret || ''))) db.secret = crypto.randomBytes(32).toString('hex');
if (!Array.isArray(db.invites)) db.invites = [];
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
const permsOf = u => !u || u.off ? [] : u.role === 'custom' ? GRANTABLE.filter(k => (u.perms || []).includes(k)) : (CAN[u.role] || []);
const cleanPerms = list => GRANTABLE.filter(k => Array.isArray(list) && list.includes(k));
/* a role and, for the custom role, its ticked permissions: checked the same way for a person and for an invitation */
function roleOf(role, perms) {
  if (!ROLES.includes(role)) throw fail('Pick a role.');
  if (role !== 'custom') return { role };
  const list = cleanPerms(perms);
  if (!list.length) throw fail('Tick at least one thing this person can open.');
  return { role, perms: list };
}
const view = (u, me) => ({ id: u.id, name: u.name, email: u.email, role: u.role, perms: u.role === 'custom' ? cleanPerms(u.perms) : (CAN[u.role] || []), off: !!u.off,
  createdAt: u.createdAt, lastLoginAt: u.lastLoginAt || null, invitedBy: u.invitedBy || '', you: !!me && me.id === u.id, mustChange: !!u.mustChange });
const byId = id => db.users.find(u => u.id === String(id || '')) || null;
const owners = () => db.users.filter(u => u.role === 'owner');
const count = () => db.users.length;
const can = (u, what) => permsOf(u).includes(what);
const session = u => ({ name: u.name, email: u.email, role: u.role, can: permsOf(u), mustChange: !!u.mustChange });

/* the code that lets the very first account be created */
function setupCodes() { const a = []; if (env('ADMIN_KEY').length >= 10) a.push(env('ADMIN_KEY')); if (env('STAFF_KEY').length >= 6) a.push(env('STAFF_KEY')); return a; }
const setupOk = code => { const h = sha(String(code || '').trim()); return setupCodes().map(c => eq(sha(c), h)).some(Boolean); };

async function add({ name, email, password, role, perms, invitedBy }) {
  name = cleanName(name); email = cleanEmail(email);
  if (name.length < 2) throw fail('Add a name.');
  checkEmail(email); checkPassword(password, email, name);
  const r = roleOf(role, perms);
  if (db.users.length >= 40) throw fail('That is the most accounts this panel holds. Remove one first.');
  const u = { id: crypto.randomBytes(4).toString('hex'), name, email, ...r, pw: await seal(password), ver: 1, createdAt: new Date().toISOString() };
  if (invitedBy) u.invitedBy = invitedBy;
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
  u.recovery = sealed; u.lastLoginAt = new Date().toISOString(); save();
  return { user: u, recovery };
}
async function verify(email, password) {
  const u = db.users.find(x => x.email === cleanEmail(email));
  const ok = await opens(u ? u.pw : DUMMY, password);
  if (!u || !ok) return null;
  if (u.off) return u;   // the right password, but the account is switched off: the caller says so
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
function update(u, { name, email, role, perms }) {
  const lines = [];
  if (name != null) { const n = cleanName(name); if (n.length < 2) throw fail('Add a name.'); if (n !== u.name) { lines.push(`${u.name} is now called ${n}`); u.name = n; } }
  if (email != null) { const e = cleanEmail(email); if (e !== u.email) { checkEmail(e, u.id); lines.push(`${u.name}: email changed to ${e}`); u.email = e; u.ver++; } }
  if (role != null) {
    const r = roleOf(role, perms), before = u.role, was = permsOf({ ...u, off: false }).join(','), now = (r.perms || CAN[role]).join(',');
    if (before === 'owner' && role !== 'owner' && !u.off && owners().filter(o => !o.off).length === 1) throw fail('This is the only owner. Make someone else an owner first.');
    if (role !== before || now !== was) {
      u.role = r.role; if (r.perms) u.perms = r.perms; else delete u.perms;
      if (role !== before) { lines.push(`${u.name}: role changed from ${before} to ${role}` + (r.perms ? ` (${labels(r.perms)})` : '')); u.ver++; }   // a new role signs them out
      else lines.push(`${u.name}: can now open ${labels(r.perms)}`);
      if (role !== 'owner') delete u.recovery;
    }
  }
  if (lines.length) save();
  return lines;
}
function remove(u) {
  if (u.role === 'owner' && !u.off && owners().filter(o => !o.off).length === 1) throw fail('This is the only owner. Make someone else an owner first.');
  db.users = db.users.filter(x => x.id !== u.id); db.invites = db.invites.filter(i => i.userId !== u.id); save();
}
function signOutEverywhere(u) { u.ver++; save(); }
/* switched off: signed out everywhere and cannot sign in, but the account and its history stay */
function setOff(u, off) {
  if (off && u.role === 'owner' && owners().filter(o => !o.off).length === 1) throw fail('This is the only owner. Make someone else an owner first.');
  if (off) { u.off = true; db.invites = db.invites.filter(i => i.userId !== u.id); } else delete u.off;
  u.ver++; save();
}

/* ---------- invitations and reset links ---------- */
const labels = list => PERMS.filter(p => list.includes(p[0])).map(p => p[1]).join(', ');
const tokenHash = t => sha('refill-link:' + String(t || ''));
const live = i => Date.parse(i.expiresAt) > Date.now();
function prune() { const old = Date.now() - 30 * 864e5, n = db.invites.length; db.invites = db.invites.filter(i => Date.parse(i.expiresAt) > old); return db.invites.length !== n; }
function mint(i, hours) { const token = crypto.randomBytes(32).toString('base64url'); i.hash = tokenHash(token); i.expiresAt = new Date(Date.now() + hours * 36e5).toISOString(); return token; }
const inviteView = i => ({ id: i.id, kind: i.kind, name: i.name, email: i.email, role: i.role, perms: i.role === 'custom' ? cleanPerms(i.perms) : (CAN[i.role] || []),
  by: i.byName, createdAt: i.createdAt, expiresAt: i.expiresAt, expired: !live(i) });
/* an owner invites someone: the link carries the role, the invited person brings the password */
function invite({ name, email, role, perms }, by) {
  name = cleanName(name); email = cleanEmail(email);
  checkEmail(email);
  const r = roleOf(role, perms);
  prune(); db.invites = db.invites.filter(i => !(i.kind === 'invite' && i.email === email));   // a new invitation replaces the old one
  if (db.users.length + db.invites.filter(i => i.kind === 'invite').length >= 40) throw fail('That is the most accounts this panel holds. Remove one first.');
  const i = { id: crypto.randomBytes(5).toString('hex'), kind: 'invite', name, email, ...r, byId: by.id, byName: by.name, createdAt: new Date().toISOString() };
  const token = mint(i, INVITE_DAYS * 24); db.invites.push(i); save();
  return { invite: i, token };
}
/* a link on which someone who forgot their password sets a new one */
function resetLink(u, by) {
  if (u.off) throw fail('This account is switched off. Switch it on first.');
  db.invites = db.invites.filter(i => i.userId !== u.id);
  const i = { id: crypto.randomBytes(5).toString('hex'), kind: 'reset', userId: u.id, name: u.name, email: u.email, role: u.role, byId: by.id, byName: by.name, createdAt: new Date().toISOString() };
  const token = mint(i, RESET_HOURS); db.invites.push(i); save();
  return { invite: i, token };
}
const inviteById = id => db.invites.find(i => i.id === String(id || '')) || null;
function renew(i) { const token = mint(i, i.kind === 'reset' ? RESET_HOURS : INVITE_DAYS * 24); save(); return token; }
function revoke(i) { db.invites = db.invites.filter(x => x.id !== i.id); save(); }
function findLink(token) {
  if (!/^[A-Za-z0-9_-]{40,50}$/.test(String(token || ''))) return null;
  const h = tokenHash(token), i = db.invites.find(x => eq(x.hash, h));
  return i && live(i) ? i : null;
}
const peek = token => { const i = findLink(token); return i ? inviteView(i) : null; };
let accepting = new Set();
async function accept(token, { name, password }) {
  const i = findLink(token);
  if (!i) return null;
  if (accepting.has(i.id)) throw fail('This link is being used right now. Try again in a moment.');
  accepting.add(i.id);
  try {
    let u;
    if (i.kind === 'reset') {
      u = byId(i.userId); if (!u || u.off) return null;
      checkPassword(password, u.email, u.name);
      u.pw = await seal(password); u.ver++; delete u.mustChange;
    } else {
      u = await add({ name: cleanName(name) || i.name, email: i.email, password, role: i.role, perms: i.perms, invitedBy: i.byName });
    }
    db.invites = db.invites.filter(x => x.id !== i.id);   // a link works once
    u.lastLoginAt = new Date().toISOString(); save();
    return { user: u, kind: i.kind, by: i.byName };
  } finally { accepting.delete(i.id); }
}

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
  return u && !u.off && String(u.ver) === m[4] ? Object.assign(Object.create(null), { user: u, keep: m[5] === '1' }) : null;
}

module.exports = {
  ROLES, PERMS, OWNER_ONLY, PRESETS: CAN, INVITE_DAYS, RESET_HOURS, count, can, session, view, byId, list: me => db.users.map(u => view(u, me)), owners,
  canSetup: () => setupCodes().length > 0, setup, add, verify, opens: (u, pw) => opens(u.pw, pw), setPassword, newRecovery, recover, update, remove, signOutEverywhere, setOff,
  invite, resetLink, inviteById, renew, revoke, peek, accept, invites: () => { if (prune()) save(); return db.invites.map(inviteView); },
  cookieFor, clearCookie, fromRequest, hasRecovery: u => !!u.recovery, checkPassword,
};
