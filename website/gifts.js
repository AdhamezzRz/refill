/* REFILL · gift cards. Sold at the till or made in /admin → Till → Gift cards, spent at the till as a way to pay.
   Zero dependencies. Kept in data/gifts.json.

   A gift card is money the café owes: selling one is not a sale (it is cash in), spending it is a sale paid "by gift card".
   So the reports never count the same money twice. Each card keeps every movement (issued, spent, put back, changed).
   The person who holds the code can see the balance at /gift?code=… (a page to send on WhatsApp). */
'use strict';
const crypto = require('crypto');
const store = require('./store');

const FILE = 'gifts.json', fail = store.fail;
let db = store.read(FILE, null);
if (!db || !Array.isArray(db.cards)) db = { cards: [] };
const save = () => store.write(FILE, db);
const r2 = n => Math.round(n * 100) / 100;
const str = (s, max) => String(s == null ? '' : s).replace(/[\u0000-\u001f\u007f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';   // no 0/O/1/I
const key = code => String(code || '').toUpperCase().replace(/^RG[-\s]?/, '').replace(/[^A-Z0-9]/g, '');
const pretty = k => 'RG-' + k.slice(0, 4) + '-' + k.slice(4);
function newCode() { for (;;) { const b = crypto.randomBytes(8), k = Array.from(b, x => A[x % A.length]).join(''); if (!db.cards.some(c => c.key === k)) return k; } }
const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo' }).format(new Date());
const isDay = s => /^\d{4}-\d{2}-\d{2}$/.test(String(s || '')) && !isNaN(new Date(s + 'T12:00:00Z'));
const expired = c => !!c.expires && today() > c.expires;
const find = code => { const k = key(code); return k.length === 8 ? db.cards.find(c => c.key === k) || null : null; };
const move = (c, d, kind, by, ref) => { c.balance = r2(c.balance + d); c.updatedAt = new Date().toISOString(); c.tx.push({ at: c.updatedAt, d: r2(d), kind, by: str(by, 60), ref: str(ref, 40) }); c.tx = c.tx.slice(-200); };

/* a new card: amount in whole pounds, who it is for, an optional last day */
function issue({ amount, to, phone, note, expires, by, ref, paid }) {
  amount = Number(amount);
  if (!Number.isInteger(amount) || amount < 10 || amount > 50000) throw fail('A gift card holds a whole number of pounds, from 10 to 50,000.');
  if (expires && (!isDay(expires) || expires < today())) throw fail('The last day of the gift card is in the past.');
  if (db.cards.length >= 20000) throw fail('There are too many gift cards. Remove the empty ones first.');
  const c = { id: 'gc' + crypto.randomBytes(6).toString('hex'), key: newCode(), amount, balance: 0, to: str(to, 60), phone: str(phone, 20).replace(/[^\d+]/g, ''), note: str(note, 120),
    expires: expires || '', createdAt: new Date().toISOString(), by: str(by, 60), paid: str(paid, 30), tx: [] };
  move(c, amount, 'issued', by, ref); db.cards.unshift(c); save();
  return c;
}
/* why this card cannot pay right now, or '' */
function problem(c, amount) {
  if (!c) return 'That gift card code is not right.';
  if (c.off) return 'This gift card was switched off.';
  if (expired(c)) return 'This gift card ended on ' + c.expires + '.';
  if (amount != null && c.balance + 0.005 < amount) return c.balance > 0 ? `This gift card has ${c.balance} EGP left.` : 'This gift card is empty.';
  return '';
}
function spend(code, amount, ref, by) {
  const c = find(code), p = problem(c, amount); if (p) throw fail(p);
  if (!(amount > 0)) throw fail('Type the amount to take from the gift card.');
  move(c, -amount, 'spent', by, ref); save(); return c;
}
function putBack(code, amount, ref, by) { const c = find(code); if (!c || !(amount > 0)) return null; move(c, amount, 'put back', by, ref); save(); return c; }

const view = c => ({ id: c.id, code: pretty(c.key), amount: c.amount, balance: c.balance, to: c.to, phone: c.phone, note: c.note, expires: c.expires, expired: expired(c), off: !!c.off,
  createdAt: c.createdAt, updatedAt: c.updatedAt, by: c.by, paid: c.paid || '', tx: c.tx });
const brief = c => ({ code: pretty(c.key), balance: c.balance, to: c.to, expires: c.expires, problem: problem(c) });
function stats() {
  const live = db.cards.filter(c => !c.off && !expired(c));
  return { cards: db.cards.length, owed: r2(live.reduce((s, c) => s + c.balance, 0)), sold: r2(db.cards.reduce((s, c) => s + c.amount, 0)),
    spent: r2(db.cards.reduce((s, c) => s + c.tx.reduce((n, t) => n + (t.kind === 'spent' ? -t.d : t.kind === 'put back' ? -t.d : 0), 0), 0)), withMoney: live.filter(c => c.balance > 0).length };
}
/* /admin → Till → Gift cards */
function admin(b, me) {
  if (b.issue) { const c = issue({ ...b.issue, by: me.name, paid: 'made in the panel' }); store.log('gift', [`Gift card ${pretty(c.key)} made: ${c.amount} EGP${c.to ? ' for ' + c.to : ''}`]); return c; }
  const c = db.cards.find(x => x.id === String(b.id || '')); if (!c) throw fail('That gift card no longer exists.');
  if (b.action === 'off' || b.action === 'on') { c.off = b.action === 'off'; save(); store.log('gift', [`Gift card ${pretty(c.key)} switched ${b.action}`]); }
  else if (b.action === 'set') {
    const to = Number(b.balance);
    if (!(to >= 0 && to <= 50000) || Math.round(to * 100) !== to * 100) throw fail('The balance must be between 0 and 50,000 pounds.');
    if (b.expires != null) { if (b.expires && !isDay(b.expires)) throw fail('That date does not look right.'); c.expires = b.expires || ''; }
    if (b.to != null) c.to = str(b.to, 60);
    if (b.note != null) c.note = str(b.note, 120);
    if (to !== c.balance) { store.log('gift', [`Gift card ${pretty(c.key)}: balance ${c.balance} → ${to} EGP`]); move(c, to - c.balance, 'changed', me.name, ''); }
    save();
  } else throw fail('That did not work. Please try again.');
  return c;
}

/* /api/gift?code=… : the balance, for the person holding the code */
const hits = new Map();
function handle(req, res, p, url) {
  if (p !== '/api/gift') return false;
  const json = (status, obj) => { res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' }); res.end(JSON.stringify(obj)); };
  const ip = String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',')[0].trim(), t = Date.now(), list = (hits.get(ip) || []).filter(x => t - x < 10 * 60 * 1000);
  list.push(t); hits.set(ip, list); if (hits.size > 5000) hits.clear();
  if (list.length > 30) return json(429, { error: 'Too many tries. Give it a few minutes.' }), true;
  const c = find(url.searchParams.get('code'));
  if (!c) return json(404, { error: 'We could not find a gift card with that code.' }), true;
  json(200, { code: pretty(c.key), amount: c.amount, balance: c.balance, to: c.to, expires: c.expires, expired: expired(c), off: !!c.off });
  return true;
}
module.exports = { handle, issue, find, problem, spend, putBack, view, brief, stats, admin, pretty: c => pretty(c.key), all: () => db.cards, _test: { key } };
