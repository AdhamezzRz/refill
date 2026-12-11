/* REFILL · salaries: each person's pay, the month's payslips, and paying them. Kept in data/salaries.json. Zero dependencies.

   Pay
     - Monthly: a fixed salary for the month (less for a month started part-way). One day is the salary ÷ 30 and one hour
       a day ÷ 8 (Egyptian practice; both can be changed). Absent days and minutes late or left early can be deducted
       at that rate (switches in Settings); overtime past the planned shift is paid at the hour × the overtime rate set
       in Attendance (×1.35 by default).
     - By the hour: the hours clocked in Attendance × the rate, overtime the same way. Nothing to deduct: hours not
       worked are simply not paid.
     - Fixed allowances (transport, meals…), one-off bonuses and penalties, advances paid back in instalments, and the
       employee's social insurance share (11% of the insurable wage by default, off until switched on).

   The month
     - While it is open, the payslips are worked out live from Attendance. "Approve" freezes them: nothing that changes
       later (a fixed clock-in, a new bonus) moves an approved payslip. Each payslip is then marked paid, with how.
       A month can be reopened, with a reason, until a payslip in it is paid.
     - Everyone sees their own approved payslips on /clock; only people with the Salaries permission see anyone else's. */
'use strict';
const crypto = require('crypto');
const store = require('./store');
const accounts = require('./accounts');

const FILE = 'salaries.json', fail = store.fail, r2 = n => Math.round((Number(n) || 0) * 100) / 100;
const iso = (t = Date.now()) => new Date(t).toISOString();
const str = (s, max) => String(s == null ? '' : s).replace(/[\u0000-\u001f\u007f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
const rid = p => p + crypto.randomBytes(6).toString('hex');
const isMonth = m => /^\d{4}-(0[1-9]|1[0-2])$/.test(String(m || ''));
const isDay = s => /^\d{4}-\d{2}-\d{2}$/.test(String(s || '')) && !isNaN(Date.parse(s + 'T12:00:00Z'));
const lastDay = m => { const [y, mo] = m.split('-').map(Number); return new Date(Date.UTC(y, mo, 0)).toISOString().slice(0, 10); };
const daysIn = m => +lastDay(m).slice(8);
const addMonths = (m, n) => { const [y, mo] = m.split('-').map(Number), d = new Date(Date.UTC(y, mo - 1 + n, 1)); return d.toISOString().slice(0, 7); };
const METHODS = { cash: 'Cash', bank: 'Bank transfer', instapay: 'InstaPay', wallet: 'Mobile wallet' };

const DEFAULTS = () => ({ absences: true, lateness: false, daysPerMonth: 30, hoursPerDay: 8, insurance: { on: false, employee: 11, employer: 18.75 } });
let db = store.read(FILE, null);
if (!db || typeof db !== 'object') db = {};
db.settings = { ...DEFAULTS(), ...(db.settings || {}) }; db.settings.insurance = { ...DEFAULTS().insurance, ...(db.settings.insurance || {}) };
if (!db.profiles || typeof db.profiles !== 'object') db.profiles = {};
for (const k of ['entries', 'advances']) if (!Array.isArray(db[k])) db[k] = [];
if (!db.runs || typeof db.runs !== 'object') db.runs = {};
const save = () => store.write(FILE, db);
/* imports.js checks a whole file with the same code as the panel, on a copy: nothing is kept */
const trial = fn => { const real = db; db = JSON.parse(JSON.stringify(db)); try { return fn(); } finally { db = real; } };
const S = () => db.settings;

let A = null;   // attendance.forPay
function connect(att) {
  A = att;
  let moved = 0;   // hourly rates set in Attendance before Salaries existed become hourly profiles
  for (const [uid, r] of Object.entries(A.rates())) if (!db.profiles[uid] && r && r.hour) { db.profiles[uid] = { type: 'hourly', hour: r.hour, allowances: [], insured: 0, method: 'cash', account: '', title: '', start: '', by: r.by || '', at: r.at || iso() }; moved++; }
  if (moved) save();
}
const nameOf = uid => { const u = accounts.byId(uid); if (u) return u.name; const p = A ? A.people().find(x => x.id === uid) : null; return p ? p.name : 'Someone'; };

/* ---------- the hour a person costs: Attendance's labour cost uses it too ---------- */
function hourOf(uid) {
  const p = db.profiles[uid]; if (!p) return null;
  if (p.type === 'hourly') return p.hour || 0;
  return r2((p.monthly || 0) / S().daysPerMonth / S().hoursPerDay);
}
const typeOf = uid => (db.profiles[uid] && db.profiles[uid].type) || null;
function setHour(uid, h, me) {   // from Attendance → Schedule's "Pay per hour"
  const p = db.profiles[uid];
  if (p && p.type === 'monthly') throw fail(`${nameOf(uid)} has a monthly salary. Change it in Salaries → People.`);
  if (!h) { if (p) { delete db.profiles[uid]; save(); store.log('salaries', [`Pay for ${nameOf(uid)} cleared`]); } return; }
  db.profiles[uid] = { ...(p || { allowances: [], insured: 0, method: 'cash', account: '', title: '', start: '' }), type: 'hourly', hour: r2(h), by: me.name, at: iso() };
  save(); store.log('salaries', [`Pay for ${nameOf(uid)}: ${r2(h)} EGP an hour`]);
}

/* ---------- advances: what is still owed, and what this month takes back ---------- */
function repaid(a, before) {   // taken back in approved months (before a month, or all)
  let n = 0;
  for (const [m, run] of Object.entries(db.runs)) if (run.status !== 'draft' && (!before || m < before)) for (const s of run.slips) for (const l of s.deductions) if (l.k === 'advance' && l.id === a.id) n += l.amount;
  return r2(n);
}
function dueOf(a, month) {   // month by month from the start: an approved month counts what it took, an open one its instalment
  if (a.cancelled || month < a.start) return 0;
  const each = a.amount / a.months; let taken = 0;
  for (let m = a.start; ; m = addMonths(m, 1)) {
    const run = db.runs[m], frozen = run && run.status !== 'draft';
    const due = frozen ? null : r2(Math.max(0, Math.min(a.amount - taken, each)));
    if (m === month) return frozen ? 0 : due;
    if (frozen) { for (const s of run.slips) for (const l of s.deductions) if (l.k === 'advance' && l.id === a.id) taken += l.amount; }
    else if (db.profiles[a.uid]) taken += due;
    if (taken >= a.amount - 0.005) return 0;
  }
}
const advView = a => { const back = repaid(a); return { id: a.id, uid: a.uid, name: nameOf(a.uid), amount: a.amount, months: a.months, instalment: r2(a.amount / a.months), start: a.start, given: a.given, note: a.note, by: a.by, at: a.at, repaid: back, left: a.cancelled ? 0 : r2(a.amount - back), cancelled: a.cancelled || null }; };

/* ---------- one payslip, worked out live ---------- */
function slipOf(uid, month, today) {
  const p = db.profiles[uid]; if (!p) return null;
  const s = S(), from = month + '-01', end = lastDay(month), to = end < today ? end : today, done = end < today;
  const sh = A.sheet(uid, from, to), t = sh.totals, ot = A.settings().otRate || 1.35;
  const hour = hourOf(uid), day = p.type === 'monthly' ? r2((p.monthly || 0) / s.daysPerMonth) : 0;
  const earn = [], ded = [], info = { minutes: t.minutes, planned: t.planned, over: t.over, absent: t.absent, late: t.late, lateMin: t.lateMin, early: t.early, earlyMin: t.earlyMin, missing: t.missing, days: t.days, done, to };
  if (p.type === 'monthly') {
    let base = p.monthly || 0, note = '';
    if (p.start && p.start > from) {   // started part-way through the month
      if (p.start > end) base = 0;
      else { const days = daysIn(month) - (+p.start.slice(8)) + 1; base = r2(base * days / daysIn(month)); note = `from ${p.start}, ${days} of ${daysIn(month)} days`; }
    }
    earn.push({ k: 'base', label: 'Monthly salary', note, amount: r2(base) });
    if (s.absences && t.absent) ded.push({ k: 'absence', label: 'Absent days', note: `${t.absent} × ${day}`, qty: t.absent, amount: r2(t.absent * day) });
    const lm = t.lateMin + t.earlyMin;
    if (s.lateness && lm) ded.push({ k: 'late', label: 'Late and left early', note: `${lm} min × ${hour} an hour`, qty: lm, amount: r2(lm * hour / 60) });
  } else {
    const plain = Math.max(0, t.minutes - t.over);
    earn.push({ k: 'base', label: 'Hours worked', note: `${r2(plain / 60)} h × ${hour}`, qty: plain, amount: r2(plain * hour / 60) });
  }
  if (t.over && hour) earn.push({ k: 'overtime', label: 'Overtime', note: `${r2(t.over / 60)} h × ${hour} × ${ot}`, qty: t.over, amount: r2(t.over * hour * ot / 60) });
  for (const a of p.allowances || []) if (a.amount) earn.push({ k: 'allowance', label: a.name, amount: r2(a.amount) });
  for (const e of db.entries.filter(x => x.uid === uid && x.month === month)) (e.kind === 'bonus' ? earn : ded).push({ k: e.kind, id: e.id, label: e.kind === 'bonus' ? 'Bonus' : 'Deduction', note: e.note, amount: e.amount });
  const ins = s.insurance;
  if (ins.on && p.insured) ded.push({ k: 'insurance', label: 'Social insurance', note: `${ins.employee}% of ${p.insured}`, amount: r2(p.insured * ins.employee / 100) });
  const gross = r2(earn.reduce((n, l) => n + l.amount, 0));
  // advances last, and never more than the payslip can carry: what is not taken now is taken in a later month
  let room = r2(gross - ded.reduce((n, l) => n + l.amount, 0));
  for (const a of db.advances.filter(x => x.uid === uid)) {
    const d = dueOf(a, month), take = r2(Math.max(0, Math.min(d, room)));
    if (take) { ded.push({ k: 'advance', id: a.id, label: 'Advance paid back', note: `${a.given} · ${r2(a.amount)} in ${a.months}${take < d ? ` · ${r2(d - take)} moved to next month` : ''}`, amount: take }); room = r2(room - take); }
  }
  const less = r2(ded.reduce((n, l) => n + l.amount, 0));
  const employer = ins.on && p.insured ? r2(p.insured * ins.employer / 100) : 0;
  return { uid, name: nameOf(uid), title: p.title || '', type: p.type, rate: p.type === 'monthly' ? p.monthly : p.hour, hour, method: p.method || 'cash', account: p.account || '',
    earnings: earn, deductions: ded, gross, less, net: r2(Math.max(0, gross - less)), short: gross - less < 0 ? r2(less - gross) : 0, employer, cost: r2(gross + employer), info };
}
const totalsOf = slips => ({ people: slips.length, gross: r2(slips.reduce((n, s) => n + s.gross, 0)), less: r2(slips.reduce((n, s) => n + s.less, 0)), net: r2(slips.reduce((n, s) => n + s.net, 0)),
  employer: r2(slips.reduce((n, s) => n + s.employer, 0)), cost: r2(slips.reduce((n, s) => n + s.cost, 0)), paid: r2(slips.reduce((n, s) => n + (s.paid ? s.net : 0), 0)), unpaid: slips.filter(s => !s.paid).length });
function monthView(month) {
  const t = A.today(), run = db.runs[month];
  if (run && run.status !== 'draft') return { month, status: run.status, slips: run.slips, totals: totalsOf(run.slips), approvedBy: run.approvedBy, approvedAt: run.approvedAt, live: false };
  const slips = Object.keys(db.profiles).map(uid => slipOf(uid, month, t)).filter(Boolean).filter(s => s.gross || s.less || (accounts.byId(s.uid) && !accounts.byId(s.uid).off));
  slips.sort((a, b) => a.name.localeCompare(b.name));
  return { month, status: 'open', slips, totals: totalsOf(slips), live: true, ends: lastDay(month), done: lastDay(month) < t };
}

/* ---------- the admin side: /admin → Salaries ---------- */
function saveProfile(x, me) {
  const u = accounts.byId(x.uid); if (!u) throw fail('That person no longer exists.');
  const type = x.type === 'hourly' ? 'hourly' : 'monthly', num = (v, max, msg) => { const n = v === '' || v == null ? 0 : Number(v); if (!isFinite(n) || n < 0 || n > max) throw fail(msg); return r2(n); };
  const p = { type, monthly: type === 'monthly' ? num(x.monthly, 10000000, 'Write the monthly salary in EGP, like 8000.') : 0, hour: type === 'hourly' ? num(x.hour, 100000, 'Write the pay per hour in EGP, like 45.') : 0,
    allowances: (Array.isArray(x.allowances) ? x.allowances : []).slice(0, 6).map(a => ({ name: str(a && a.name, 30), amount: num(a && a.amount, 1000000, 'An allowance must be a number of EGP.') })).filter(a => a.name && a.amount),
    insured: num(x.insured, 10000000, 'The insurable wage must be a number of EGP.'), method: METHODS[x.method] ? x.method : 'cash', account: str(x.account, 60), title: str(x.title, 40),
    start: isDay(x.start) ? x.start : '', by: me.name, at: iso() };
  if (type === 'monthly' && !p.monthly) throw fail('Write the monthly salary in EGP, like 8000.');
  if (type === 'hourly' && !p.hour) throw fail('Write the pay per hour in EGP, like 45.');
  const was = db.profiles[u.id]; db.profiles[u.id] = p; save();
  store.log('salaries', [`Pay for ${u.name}: ${type === 'monthly' ? p.monthly + ' EGP a month' : p.hour + ' EGP an hour'}${p.allowances.length ? ' + ' + p.allowances.map(a => `${a.name} ${a.amount}`).join(', ') : ''}${was ? '' : ' (new)'}`]);
}
const openMonth = m => { const r = db.runs[m]; if (r && r.status !== 'draft') throw fail('This month is approved. Reopen it first to change it.'); };
function entryAct(x, me) {
  if (x.remove) {
    const e = db.entries.find(y => y.id === String(x.id || '')); if (!e) throw fail('That line no longer exists.');
    openMonth(e.month); db.entries.splice(db.entries.indexOf(e), 1); save(); store.log('salaries', [`Removed ${e.kind} of ${e.amount} EGP for ${nameOf(e.uid)} (${e.month})`]); return;
  }
  const u = accounts.byId(x.uid); if (!u) throw fail('That person no longer exists.');
  if (!isMonth(x.month)) throw fail('Choose the month.'); openMonth(x.month);
  const amount = Number(x.amount); if (!(amount > 0) || amount > 10000000) throw fail('Write the amount in EGP.');
  const note = str(x.note, 120); if (note.length < 3) throw fail('Write what it is for. It shows on the payslip.');
  const e = { id: rid('en'), uid: u.id, month: x.month, kind: x.kind === 'bonus' ? 'bonus' : 'penalty', amount: r2(amount), note, by: me.name, at: iso() };
  db.entries.push(e); save(); store.log('salaries', [`${e.kind === 'bonus' ? 'Bonus' : 'Deduction'} of ${e.amount} EGP for ${u.name} (${e.month}): ${note}`]);
}
function advanceAct(x, me) {
  if (x.cancel) {
    const a = db.advances.find(y => y.id === String(x.id || '')); if (!a) throw fail('That advance no longer exists.');
    const reason = str(x.reason, 120); if (reason.length < 3) throw fail('Write why. It is kept with the record.');
    a.cancelled = { by: me.name, at: iso(), reason, left: r2(a.amount - repaid(a)) }; save();
    store.log('salaries', [`Advance for ${nameOf(a.uid)} closed with ${a.cancelled.left} EGP not taken back: ${reason}`]); return;
  }
  const u = accounts.byId(x.uid); if (!u) throw fail('That person no longer exists.');
  const amount = Number(x.amount); if (!(amount > 0) || amount > 10000000) throw fail('Write the amount in EGP.');
  const months = Math.round(Number(x.months) || 1); if (months < 1 || months > 24) throw fail('Paid back over 1 to 24 months.');
  const given = isDay(x.given) ? x.given : A.today(), start = isMonth(x.start) ? x.start : given.slice(0, 7);
  if (db.runs[start] && db.runs[start].status !== 'draft') throw fail(`${start} is already approved. Start taking it back from a later month.`);
  const a = { id: rid('ad'), uid: u.id, amount: r2(amount), months, given, start, note: str(x.note, 120), by: me.name, at: iso() };
  db.advances.push(a); save(); store.log('salaries', [`Advance of ${a.amount} EGP to ${u.name}, taken back over ${months} month${months > 1 ? 's' : ''} from ${start}`]);
}
function runAct(x, me) {
  const m = String(x.month || ''); if (!isMonth(m)) throw fail('Choose the month.');
  const run = db.runs[m];
  if (x.approve) {
    if (run && run.status !== 'draft') throw fail('This month is already approved.');
    if (m > A.today().slice(0, 7)) throw fail('That month has not started yet.');
    const v = monthView(m); if (!v.slips.length) throw fail('Nobody has pay set yet. Set it in People.');
    db.runs[m] = { status: 'approved', slips: v.slips.map(s => ({ ...s, paid: null })), approvedBy: me.name, approvedAt: iso() }; save();
    store.log('salaries', [`Approved the salaries of ${m}: ${v.slips.length} payslips, ${v.totals.net} EGP to pay`]); return;
  }
  if (!run || run.status === 'draft') throw fail('Approve the month first.');
  if (x.reopen) {
    if (run.slips.some(s => s.paid)) throw fail('A payslip in this month is already paid. Mark it unpaid first.');
    const reason = str(x.reason, 120); if (reason.length < 3) throw fail('Write why it is reopened. It is kept with the record.');
    delete db.runs[m]; save(); store.log('salaries', [`Reopened the salaries of ${m}: ${reason}`]); return;
  }
  if (x.pay || x.unpay) {
    const ids = x.uid ? [String(x.uid)] : run.slips.filter(s => !s.paid).map(s => s.uid);
    const method = METHODS[x.method] ? x.method : null, day = isDay(x.day) ? x.day : A.today();
    let n = 0;
    for (const s of run.slips) if (ids.includes(s.uid)) {
      if (x.pay && !s.paid) { s.paid = { at: iso(), day, by: me.name, method: method || s.method, ref: str(x.ref, 60) }; n++; }
      if (x.unpay && s.paid) { s.paid = null; n++; }
    }
    if (!n) throw fail(x.pay ? 'Everyone in this month is already paid.' : 'That payslip is not paid.');
    run.status = run.slips.every(s => s.paid) ? 'paid' : 'approved'; save();
    store.log('salaries', [x.pay ? `Marked ${n} payslip${n > 1 ? 's' : ''} of ${m} paid` : `Marked ${nameOf(x.uid)}'s payslip of ${m} unpaid`]); return;
  }
  throw fail('That did not work. Please try again.');
}
function saveSettings(x, me) {
  const s = S(), out = { ...s, insurance: { ...s.insurance } }, num = (v, lo, hi, msg) => { const n = Number(v); if (!isFinite(n) || n < lo || n > hi) throw fail(msg); return r2(n); };
  if ('absences' in x) out.absences = !!x.absences;
  if ('lateness' in x) out.lateness = !!x.lateness;
  if ('daysPerMonth' in x) out.daysPerMonth = num(x.daysPerMonth, 20, 31, 'Days in a month go from 20 to 31.');
  if ('hoursPerDay' in x) out.hoursPerDay = num(x.hoursPerDay, 4, 12, 'Hours in a day go from 4 to 12.');
  if (x.insurance) {
    if ('on' in x.insurance) out.insurance.on = !!x.insurance.on;
    if ('employee' in x.insurance) out.insurance.employee = num(x.insurance.employee, 0, 50, 'The employee share goes from 0 to 50%.');
    if ('employer' in x.insurance) out.insurance.employer = num(x.insurance.employer, 0, 50, 'The café\'s share goes from 0 to 50%.');
  }
  db.settings = out; save(); store.log('salaries', [`Salary settings saved by ${me.name}`]);
}

const admin = {
  perm: 'salaries',
  get(ctx) {
    const q = ctx.url.searchParams, t = A.today(), m = isMonth(q.get('month')) ? q.get('month') : t.slice(0, 7);
    const v = monthView(m);
    if (q.get('csv')) return ctx.csv(`refill-salaries-${m}.csv`, [['Person', 'Job', 'Pay', 'Rate', 'Hours', 'Overtime (h)', 'Absent days', 'Earnings', 'Deductions', 'Net to pay', 'Paid by', 'Account', 'Paid on']]
      .concat(v.slips.map(s => [s.name, s.title, s.type === 'monthly' ? 'Monthly' : 'By the hour', s.rate, r2(s.info.minutes / 60), r2(s.info.over / 60), s.info.absent, s.gross, s.less, s.net, METHODS[(s.paid && s.paid.method) || s.method], s.account, s.paid ? s.paid.day : ''])));
    const people = A.people().filter(p => !p.off).map(p => ({ id: p.id, name: p.name, role: p.role }));
    const months = [...new Set([t.slice(0, 7), ...Object.keys(db.runs)])].sort().reverse().map(k => ({ month: k, status: db.runs[k] ? db.runs[k].status : 'open', net: db.runs[k] ? totalsOf(db.runs[k].slips).net : null }));
    return { today: t, month: m, view: v, months, people, profiles: db.profiles, settings: { ...S(), otRate: A.settings().otRate },
      entries: db.entries.filter(e => e.month === m), advances: db.advances.map(advView).sort((a, b) => (b.left > 0) - (a.left > 0) || (a.at < b.at ? 1 : -1)), methods: METHODS };
  },
  post(ctx, b) {
    const me = ctx.me;
    if (b.profile) saveProfile(b.profile, me);
    else if (b.entry) entryAct(b.entry, me);
    else if (b.advance) advanceAct(b.advance, me);
    else if (b.run) runAct(b.run, me);
    else if (b.settings) saveSettings(b.settings, me);
    else throw fail('That did not work. Please try again.');
    return admin.get({ ...ctx, url: new URL('http://x/?month=' + encodeURIComponent(b.month || (b.run && b.run.month) || (b.entry && b.entry.month) || '')) });
  },
};
/* everyone: their own approved payslips, on /clock */
const mine = {
  perm: '*',
  get(ctx) {
    const uid = ctx.me.id, out = [];
    for (const [m, run] of Object.entries(db.runs)) if (run.status !== 'draft') { const s = run.slips.find(x => x.uid === uid); if (s) out.push({ month: m, ...s }); }
    out.sort((a, b) => a.month < b.month ? 1 : -1);
    return { slips: out.slice(0, 24), advances: db.advances.filter(a => a.uid === uid && !a.cancelled).map(advView).filter(a => a.left > 0).map(a => ({ amount: a.amount, left: a.left, instalment: a.instalment, given: a.given })) };
  },
};

module.exports = { connect, admin, mine, hourOf, typeOf, setHour, trial, saveProfile, profiles: () => db.profiles, people: () => (A ? A.people() : []), METHODS, backup: () => ({ settings: db.settings, profiles: db.profiles, entries: db.entries, advances: db.advances, runs: db.runs }),
  _test: { db: () => db, slipOf, monthView, lastDay, addMonths } };
