/* REFILL · the live data the owner changes from /admin: the menu, the settings, uploaded photos, the activity log.
   Zero dependencies. Everything is a JSON file in the data folder (DATA_DIR, or website/data).

   The menu starts as menu-data.js (the file in the repository, next to this one). The first time the owner publishes
   a change, the whole menu is saved to menu.json in the data folder and that copy is what the website, the screens and
   the checkout use. The pages ask for /menu-data.js and the server answers with the live menu (see publicJs).
   menu-data.js is NOT inside public/ on purpose: the host serves files in public/ itself, without asking this server,
   so a copy there would show the repository menu (hidden items included) and never the one edited at /admin.

   The data folder is outside the app folder, because a deploy replaces the app folder and everything saved in it:
   DATA_DIR when it is set, otherwise refill-data in the home folder of the account that runs the site. */
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm'), crypto = require('crypto'), os = require('os');

const ROOT = __dirname;
function dataFolder() {
  if (process.env.DATA_DIR) return { dir: path.resolve(process.env.DATA_DIR), kept: true };
  const inside = path.join(ROOT, 'data');
  try {
    const home = os.homedir(), dir = path.join(home, 'refill-data');
    if (home && path.isAbsolute(home) && path.resolve(home) !== path.parse(home).root && !path.resolve(dir).startsWith(ROOT + path.sep)) {
      fs.mkdirSync(dir, { recursive: true }); fs.accessSync(dir, fs.constants.W_OK);
      // the first start after the move: bring along what was saved inside the app folder
      if (!fs.readdirSync(dir).length && fs.existsSync(inside)) fs.cpSync(inside, dir, { recursive: true });
      return { dir, kept: true };
    }
  } catch (e) { console.warn('[store] no data folder outside the app (' + e.message + '): saving inside it, where a deploy can erase it'); }
  return { dir: inside, kept: false };
}
const { dir: DATA, kept: KEPT } = dataFolder();
/* when this data folder was first used: if it changes after a deploy, the host erased the folder */
let SINCE = null;
try {
  fs.mkdirSync(DATA, { recursive: true });
  const f = path.join(DATA, 'since.txt');
  if (!fs.existsSync(f)) fs.writeFileSync(f, new Date().toISOString());
  SINCE = fs.readFileSync(f, 'utf8').trim().slice(0, 30);
} catch (e) { /* read-only: writable() reports it */ }
const UPLOADS = path.join(DATA, 'uploads');
const read = (f, d) => { try { return JSON.parse(fs.readFileSync(path.join(DATA, f), 'utf8')); } catch (e) { return d; } };
function write(f, v) {
  fs.mkdirSync(DATA, { recursive: true });
  const fp = path.join(DATA, f);
  fs.writeFileSync(fp + '.tmp', JSON.stringify(v)); fs.renameSync(fp + '.tmp', fp);
}
const clone = o => JSON.parse(JSON.stringify(o));
const fail = msg => Object.assign(new Error(msg), { user: true });

/* ---------- the menu ---------- */
const BASE_FILE = path.join(ROOT, 'menu-data.js');
function loadBase() {
  const box = { window: {} };
  vm.runInNewContext(fs.readFileSync(BASE_FILE, 'utf8'), box, { timeout: 500 });
  return clone(box.window.MENU);
}
let base = loadBase();   // normalised just below, so it compares cleanly with what the admin page saves
let doc = null;          // the live menu: { rev, savedAt, menu }
const TAGS = ['v', 'n', 'new', 'soon'];
const slug = s => String(s || '').toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
const str = (s, max) => String(s == null ? '' : s).replace(/[\u0000-\u001f\u007f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
const asset = s => { s = String(s == null ? '' : s).trim(); return /^[a-z0-9][a-z0-9-]{0,60}$/.test(s) ? s : null; };
const num = v => { if (v === '' || v == null) return null; const n = Math.round(Number(v) * 100) / 100; return Number.isFinite(n) && n > 0 && n <= 100000 ? n : null; };

/* Take whatever the admin page sends and return a clean menu, or throw a message the owner can read. */
function normalize(input) {
  if (!input || !Array.isArray(input.sections)) throw fail('The menu is empty.');
  const ids = new Set(), gids = new Set(), pairs = [];
  const sections = base.sections.map(bs => {   // the four sections are part of the site's design: their text can change, the set cannot
    const s = input.sections.find(x => x && x.id === bs.id) || bs;
    const out = { ...bs, title: str(s.title, 40) || bs.title, ar: str(s.ar, 40), when: str(s.when, 60), intro: str(s.intro, 300) };
    out.groups = (Array.isArray(s.groups) ? s.groups : []).slice(0, 30).map(g => {
      const title = str(g.title, 50); if (!title) throw fail('A category has no name.');
      let gid = slug(g.id) || slug(title) || 'category'; for (let n = 2; gids.has(gid); n++) gid = `${slug(g.id) || slug(title) || 'category'}-${n}`;
      gids.add(gid);
      const grp = { id: gid, title, ar: str(g.ar, 50) };
      if (str(g.desc, 200)) grp.desc = str(g.desc, 200);
      grp.items = (Array.isArray(g.items) ? g.items : []).slice(0, 80).map(x => {
        const name = str(x.name, 60); if (!name) throw fail(`An item in "${title}" has no name.`);
        let id = slug(x.id) || slug(name) || 'item'; for (let n = 2; ids.has(id); n++) id = `${slug(x.id) || slug(name) || 'item'}-${n}`;
        ids.add(id);
        const it = { id, name, ar: str(x.ar, 60) };
        const serve = ['hot', 'iced'].filter(k => Array.isArray(x.serve) && x.serve.includes(k));
        if (serve.length) it.serve = serve;
        if (Array.isArray(x.options) && x.options.length) {
          it.options = x.options.slice(0, 12).map(o => {
            const label = str(Array.isArray(o) ? o[0] : '', 30); if (!label) throw fail(`A flavour of "${name}" has no name.`);
            const p = num(Array.isArray(o) ? o[2] : null), row = [label, asset(Array.isArray(o) ? o[1] : null)];
            if (p != null) row.push(p);
            return row;
          });
        }
        let price = null;
        if (x.price != null && typeof x.price === 'object' && !Array.isArray(x.price)) {
          const o = {}; (serve.length ? serve : []).forEach(k => { const v = num(x.price[k]); if (v != null) o[k] = v; });
          const keys = Object.keys(o);
          price = !keys.length ? null : (serve.length === 1 || (keys.length === 2 && o.hot === o.iced)) ? o[keys[0]] : o;
        } else price = num(x.price);
        if (price != null) it.price = price;
        if (asset(x.img)) it.img = asset(x.img);
        if (asset(x.iced)) it.iced = asset(x.iced);
        it.desc = str(x.desc, 240);
        const tags = TAGS.filter(t => Array.isArray(x.tags) && x.tags.includes(t));
        if (tags.length) it.tags = tags;
        if (x.pairs) pairs.push([it, slug(x.pairs)]);
        if (x.soldOut) it.soldOut = true;
        if (x.hidden) it.hidden = true;
        return it;
      });
      return grp;
    });
    return out;
  });
  pairs.forEach(([it, id]) => { if (ids.has(id) && id !== it.id) it.pairs = id; });
  if (!ids.size) throw fail('The menu needs at least one item.');
  /* extras: a menu saved before extras existed (or an old version being restored) keeps the ones that are live now */
  const from = Array.isArray(input.extras) ? input.extras : (doc && doc.menu.extras) || base.extras || [], xids = new Set();
  const extras = from.slice(0, 40).map(x => {
    const name = str(x && x.name, 40); if (!name) throw fail('An extra has no name.');
    const price = Number(x.price) === 0 && x.price !== '' && x.price != null ? 0 : num(x.price);
    if (price == null) throw fail(`The extra "${name}" needs a price. Type 0 if it is free.`);
    let id = slug(x.id) || slug(name) || 'extra'; for (let n = 2; xids.has(id); n++) id = `${slug(x.id) || slug(name) || 'extra'}-${n}`;
    xids.add(id);
    const list = (v, known) => [...new Set((Array.isArray(v) ? v : []).map(k => slug(k)).filter(k => known.has(k)))];
    const ex = { id, name, ar: str(x.ar, 40), price, groups: list(x.groups, gids), items: list(x.items, ids) };
    if (x.off) ex.off = true;
    return ex;
  });
  return { currency: base.currency, vat: Number(base.vat) > 0 ? Number(base.vat) : 0, hours: base.hours, sections, legend: base.legend, extras };
}

base = normalize(base);
doc = read('menu.json', null);
if (doc && doc.menu && !Array.isArray(doc.menu.extras)) doc.menu.extras = base.extras;   // saved before extras existed
if (!doc || !doc.menu || !Array.isArray(doc.menu.sections)) doc = { rev: 0, savedAt: null, menu: base };
else { try { doc.menu = normalize(doc.menu); } catch (e) { console.warn('[store] saved menu is not valid, using the default: ' + e.message); doc = { rev: 0, savedAt: null, menu: base }; } }
let index = new Map(), xindex = new Map(), pub = null;
function reindex() {
  index = new Map(); pub = null;
  doc.menu.sections.forEach(s => s.groups.forEach(g => g.items.forEach(it => index.set(it.id, { it, section: s, group: g }))));
  xindex = new Map((doc.menu.extras || []).map(x => [x.id, x]));
}
reindex();
/* extras: is this one offered with this item (through its category, or by name)? */
const extraFits = (x, it, group) => x.groups.includes(group.id) || x.items.includes(it.id);
const extrasFor = (it, group) => (doc.menu.extras || []).filter(x => !x.off && extraFits(x, it, group));

/* price for one unit: an option's own price, then { hot, iced }, then a single number */
function unitPrice(it, temp, opt) {
  if (it.options && it.options[opt] && it.options[opt][2] != null) return Number(it.options[opt][2]);
  const p = it.price;
  if (p == null) return null;
  if (typeof p === 'object') return p[temp] != null ? Number(p[temp]) : null;
  return Number(p);
}
/* Menu prices are without VAT. One unit with VAT, rounded to a whole pound (the "Price + VAT" column of the costing sheet). */
const vat = () => base.vat || 0;
const withVat = unit => Math.round(Math.round(unit * 100) * (100 + vat()) / 10000);
const priceList = it => {
  const out = [];
  if (it.options && it.options.some(o => o[2] != null)) it.options.forEach(o => out.push([o[0], o[2] != null ? o[2] : unitPrice(it, (it.serve || [null])[0], 0)]));
  else if (it.price != null && typeof it.price === 'object') Object.keys(it.price).forEach(k => out.push([k, it.price[k]]));
  else if (it.price != null) out.push(['', it.price]);
  return out;
};
const priceText = it => priceList(it).map(([k, v]) => (k ? k + ' ' : '') + v).join(' / ') || 'no price';

/* What changed between two menus, in words (for the activity log and the "review" list). */
function diff(a, b) {
  const flat = m => { const o = new Map(); m.sections.forEach(s => s.groups.forEach(g => g.items.forEach(it => o.set(it.id, { it, g: g.title })))); return o; };
  const A = flat(a), B = flat(b), out = [];
  for (const [id, { it, g }] of B) {
    const was = A.get(id);
    if (!was) { out.push(`Added ${it.name} (${priceText(it)}) to ${g}`); continue; }
    const o = was.it;
    if (priceText(o) !== priceText(it)) out.push(`${it.name}: price ${priceText(o)} → ${priceText(it)}`);
    if (!!o.soldOut !== !!it.soldOut) out.push(`${it.name}: ${it.soldOut ? 'marked sold out' : 'back in stock'}`);
    if (!!o.hidden !== !!it.hidden) out.push(`${it.name}: ${it.hidden ? 'hidden from the menu' : 'shown on the menu again'}`);
    if (was.g !== g) out.push(`${it.name}: moved to ${g}`);
    const text = x => JSON.stringify([x.name, x.ar, x.desc, x.serve, x.tags, x.img, x.iced, x.pairs, (x.options || []).map(p => [p[0], p[1]])]);
    if (text(o) !== text(it)) out.push(`${it.name}: details edited`);
  }
  for (const [id, { it }] of A) if (!B.has(id)) out.push(`Removed ${it.name}`);
  const XA = new Map((a.extras || []).map(x => [x.id, x])), XB = new Map((b.extras || []).map(x => [x.id, x])), xp = x => x.price ? '+' + x.price : 'free';
  for (const [id, x] of XB) {
    const o = XA.get(id);
    if (!o) { out.push(`Added the extra ${x.name} (${xp(x)})`); continue; }
    if (o.price !== x.price) out.push(`${x.name} (extra): price ${xp(o)} → ${xp(x)}`);
    if (!!o.off !== !!x.off) out.push(`${x.name} (extra): ${x.off ? 'switched off' : 'offered again'}`);
    if (o.name !== x.name || o.ar !== x.ar) out.push(`${o.name} (extra): renamed`);
    const where = e => JSON.stringify([[...e.groups].sort(), [...e.items].sort()]);
    if (where(o) !== where(x)) out.push(`${x.name} (extra): offered with different items`);
  }
  for (const [id, x] of XA) if (!XB.has(id)) out.push(`Removed the extra ${x.name}`);
  if (!out.length && JSON.stringify((a.extras || []).map(x => x.id)) !== JSON.stringify((b.extras || []).map(x => x.id))) out.push('Order of extras changed');
  const cats = m => m.sections.map(s => s.groups.map(g => g.id + '|' + g.title + '|' + g.ar + '|' + (g.desc || '')).join(',')).join(';');
  if (cats(a) !== cats(b)) out.push('Categories changed');
  const order = m => m.sections.map(s => s.groups.map(g => g.items.map(i => i.id).join(',')).join('|')).join(';');
  if (!out.length && order(a) !== order(b)) out.push('Order of items changed');
  const sec = m => JSON.stringify(m.sections.map(s => [s.title, s.ar, s.when, s.intro]));
  if (sec(a) !== sec(b)) out.push('Section text edited');
  return out;
}

const HISTORY = 25;
function saveMenu(input, expectedRev) {
  if (expectedRev != null && Number(expectedRev) !== doc.rev) throw fail('The menu was changed somewhere else since you opened it. Reload to see the latest version.');
  const next = normalize(input), lines = diff(doc.menu, next);
  if (!lines.length) return { rev: doc.rev, changes: [] };
  const history = read('menu-history.json', []);
  history.unshift({ rev: doc.rev, at: doc.savedAt, replacedAt: new Date().toISOString(), menu: doc.menu });
  const nextDoc = { rev: doc.rev + 1, savedAt: new Date().toISOString(), menu: next };
  write('menu.json', nextDoc); write('menu-history.json', history.slice(0, HISTORY));
  doc = nextDoc; reindex();
  log('menu', lines);
  return { rev: doc.rev, changes: lines };
}
const versions = () => read('menu-history.json', []).map(h => ({ rev: h.rev, at: h.at, replacedAt: h.replacedAt, items: h.menu.sections.reduce((n, s) => n + s.groups.reduce((m, g) => m + g.items.length, 0), 0) }));
function restoreMenu(rev) {
  const h = rev === 'default' ? { menu: base } : read('menu-history.json', []).find(x => x.rev === Number(rev));
  if (!h) throw fail('That version is no longer kept.');
  return saveMenu(h.menu, null);
}

/* The menu as the public site reads it: hidden items left out, sold-out items tagged "out", opening hours from the settings. */
function publicJs() {
  if (pub) return pub;
  const m = clone(doc.menu);
  m.hours = settings().hours;
  m.legend = { ...m.legend, out: 'Sold out today' };
  m.sections.forEach(s => {
    s.groups.forEach(g => {
      g.items = g.items.filter(it => !it.hidden);
      g.items.forEach(it => { if (it.soldOut) it.tags = [...(it.tags || []), 'out']; delete it.soldOut; delete it.hidden; if (it.pairs && (!index.has(it.pairs) || index.get(it.pairs).it.hidden)) delete it.pairs; });
    });
    s.groups = s.groups.filter(g => g.items.length);
  });
  m.extras = (m.extras || []).filter(x => !x.off).map(x => ({ id: x.id, name: x.name, ar: x.ar, price: x.price, groups: x.groups, items: x.items }));
  m.card = card();   // the Refill Card as the in-store screens announce it
  /* v: changes when what the public sees changes, or when a deploy changes the screen page itself. The in-store screens watch it. */
  const json = JSON.stringify(m), v = crypto.createHash('sha1').update(json).digest('hex').slice(0, 12) + '.' + BUILD;
  const body = '/* REFILL menu, live. Edited at /admin. */\nwindow.MENU = ' + json + ';\nwindow.MENU.v = ' + JSON.stringify(v) + ';\n';
  pub = { body, v, etag: '"m' + crypto.createHash('sha1').update(body).digest('hex').slice(0, 16) + '"' };
  if (v !== seen.v) seen = { v, at: Date.now() };
  return pub;
}
const BUILD = (() => {   // a fingerprint of the files the screens run, the same on every start of the same deploy
  const h = crypto.createHash('sha1');
  for (const f of ['public/screen.html', 'public/js/screen.js', 'public/css/screen.css']) { try { h.update(fs.readFileSync(path.join(ROOT, f))); } catch (e) { /* not there */ } }
  return h.digest('hex').slice(0, 8);
})();
let seen = { v: '', at: Date.now() };
/* the version the public sees now, and when it last changed (ms) */
const version = () => { publicJs(); return { v: seen.v, at: seen.at }; };

/* ---------- settings ---------- */
let fileCfg = {};
try { fileCfg = JSON.parse(fs.readFileSync(path.join(ROOT, 'site.config.json'), 'utf8')); } catch (e) { /* optional */ }
const yes = v => /^(1|true|yes)$/i.test(String(v == null ? '' : v));
const DEFAULTS = () => ({
  launched: yes(process.env.IS_OPEN || fileCfg.isOpen),          // false = the site says "Opening soon"
  paused: false, pausedNote: '',                                   // pause online ordering without closing the site
  hours: { open: base.hours.open, close: base.hours.close },       // minutes after midnight, Cairo time
  anyHour: yes(process.env.ORDERS_BEFORE_OPENING),                 // take orders outside opening hours (for a test order)
  card: CARD,
});
/* The Refill Card, as the owner sets it in /admin → Refill Card */
const CARD = {
  on: true,        // off: no new cards and no new stamps; cards people already have stay, and free drinks can still be given
  stamps: 5,       // stamps for a free drink (3 to 10)
  earn: 'drink',   // a stamp for every 'drink', every 'item' (food too), or every `per` EGP of an order ('spend')
  min: 0,          // 'drink' / 'item': only ones priced at least this on the menu (EGP); 0 = every one
  per: 150,        // 'spend': EGP paid for one stamp
  cap: 0,          // the most stamps one order can earn; 0 = no limit
  rewardMax: 0,    // the free drink can be any drink up to this menu price (EGP); 0 = any drink
  note: '',        // one more line on the card, e.g. "Not valid with other offers."
};
const EARN = ['drink', 'item', 'spend'];
function cardRules(s) {
  s = s && typeof s === 'object' ? s : {};
  const int = (v, lo, hi, d) => { v = Math.trunc(Number(v)); return v >= lo && v <= hi ? v : d; };
  return { on: typeof s.on === 'boolean' ? s.on : CARD.on, stamps: int(s.stamps, 3, 10, CARD.stamps), earn: EARN.includes(s.earn) ? s.earn : CARD.earn,
    min: int(s.min, 0, 100000, CARD.min), per: int(s.per, 1, 100000, CARD.per), cap: int(s.cap, 0, 50, CARD.cap), rewardMax: int(s.rewardMax, 0, 100000, CARD.rewardMax), note: str(s.note, 100) };
}
let saved = read('settings.json', {});
function settings() {
  const d = DEFAULTS(), s = saved || {};
  const h = s.hours && Number.isInteger(s.hours.open) && Number.isInteger(s.hours.close) ? s.hours : d.hours;
  return { launched: typeof s.launched === 'boolean' ? s.launched : d.launched, paused: !!s.paused, pausedNote: str(s.pausedNote, 140),
    hours: { open: h.open, close: h.close }, anyHour: typeof s.anyHour === 'boolean' ? s.anyHour : d.anyHour, card: cardRules(s.card) };
}
/* The card in words, for every place that shows it: the card page, the pass, the bar, the screens. */
const NUM = { 3: 'Three', 4: 'Four', 5: 'Five', 6: 'Six', 7: 'Seven', 8: 'Eight', 9: 'Nine', 10: 'Ten' };
const ORD = { 4: 'fourth', 5: 'fifth', 6: 'sixth', 7: 'seventh', 8: 'eighth', 9: 'ninth', 10: 'tenth', 11: 'eleventh' };
const AR_NUM = { 3: 'تلات', 4: 'أربع', 5: 'خمس', 6: 'ست', 7: 'سبع', 8: 'تمن', 9: 'تسع', 10: 'عشر' };   // the way it is said in Cairo, like the rest of the Arabic here
const AR_ORD = { 4: 'الرابع', 5: 'الخامس', 6: 'السادس', 7: 'السابع', 8: 'التامن', 9: 'التاسع', 10: 'العاشر', 11: 'الحداشر' };
function cardWords(r) {
  const n = r.stamps, cups = r.earn === 'drink';   // "five cups" only when a stamp really is a drink
  const earn = r.earn === 'spend' ? `One stamp for every ${r.per} EGP you spend` : (r.earn === 'item' ? 'One stamp for everything you order' : 'One stamp for every drink') + (r.min ? ` of ${r.min} EGP or more` : '');
  const arEarn = r.earn === 'spend' ? `ختم على كل ${r.per} جنيه` : (r.earn === 'item' ? 'ختم على كل حاجة تطلبها' : 'ختم على كل مشروب') + (r.min ? ` بـ ${r.min} جنيه أو أكتر` : '');
  return {
    title: cups ? [`${NUM[n]} cups.`, `The ${ORD[n + 1]} is on us.`] : [`${NUM[n]} stamps.`, 'The next drink is on us.'],
    short: cups ? `${NUM[n]} cups, the ${ORD[n + 1]} is on us` : `${NUM[n]} stamps, the next drink is on us`,
    ar: cups ? `${AR_NUM[n]} أختام، و${AR_ORD[n + 1]} علينا` : `${AR_NUM[n]} أختام، والمشروب اللي بعدهم علينا`,
    how: earn + (r.cap ? `, up to ${r.cap} on one order` : ''), arHow: arEarn,
    reward: r.rewardMax ? `The free drink is any drink up to ${r.rewardMax} EGP.` : '',
    unit: cups ? 'drink' : 'stamp',
  };
}
const cardLook = r => ({ on: r.on, of: r.stamps, earn: r.earn, min: r.min, per: r.per, cap: r.cap, rewardMax: r.rewardMax, note: r.note, ...cardWords(r) });
const cardPreview = input => cardLook(cardRules({ ...settings().card, ...(input && typeof input === 'object' ? input : {}) }));   // what the card would say, without saving
const card = () => { const r = settings().card; return { on: r.on, of: r.stamps, earn: r.earn, min: r.min, per: r.per, cap: r.cap, rewardMax: r.rewardMax, note: r.note, ...cardWords(r) }; };
function saveSettings(input) {
  const cur = settings(), next = { ...cur };
  if (typeof input.launched === 'boolean') next.launched = input.launched;
  if (typeof input.paused === 'boolean') next.paused = input.paused;
  if (input.pausedNote != null) next.pausedNote = str(input.pausedNote, 140);
  if (typeof input.anyHour === 'boolean') next.anyHour = input.anyHour;
  if (input.hours) {
    const o = Math.trunc(Number(input.hours.open)), c = Math.trunc(Number(input.hours.close));
    if (!(o >= 0 && o < 1440 && c > o && c <= 1440)) throw fail('Opening hours need an opening time before the closing time.');
    next.hours = { open: o, close: c };
  }
  if (input.card && typeof input.card === 'object') {
    const c = input.card, n = v => Number(v), whole = (v, lo, hi) => Number.isInteger(n(v)) && n(v) >= lo && n(v) <= hi;
    if (c.stamps != null && !whole(c.stamps, 3, 10)) throw fail('A card needs between 3 and 10 stamps for a free drink.');
    if (c.earn != null && !EARN.includes(c.earn)) throw fail('Choose how a stamp is earned.');
    if (c.min != null && !whole(c.min, 0, 100000)) throw fail('The lowest price that earns a stamp must be a whole number of pounds (0 for every one).');
    if (c.per != null && !whole(c.per, 1, 100000)) throw fail('The amount spent for one stamp must be a whole number of pounds, at least 1.');
    if (c.cap != null && !whole(c.cap, 0, 50)) throw fail('The most stamps for one order must be between 1 and 50 (0 for no limit).');
    if (c.rewardMax != null && !whole(c.rewardMax, 0, 100000)) throw fail('The value of the free drink must be a whole number of pounds (0 for any drink).');
    next.card = cardRules({ ...cur.card, ...c });
  }
  const hm = m => String(Math.floor(m / 60) % 24).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
  const lines = [], cardLines = [];
  {
    const a = cur.card, b = next.card, EARNS = { drink: 'every drink', item: 'everything ordered', spend: 'money spent' };
    if (a.on !== b.on) cardLines.push(b.on ? 'Refill Card switched on' : 'Refill Card paused: no new cards or stamps');
    if (a.stamps !== b.stamps) cardLines.push(`Stamps for a free drink: ${a.stamps} → ${b.stamps}`);
    if (a.earn !== b.earn) cardLines.push(`A stamp is earned for ${EARNS[b.earn]} (was ${EARNS[a.earn]})`);
    if (a.min !== b.min && b.earn !== 'spend') cardLines.push(`Lowest price that earns a stamp: ${a.min || 'none'} → ${b.min ? b.min + ' EGP' : 'none'}`);
    if (a.per !== b.per && b.earn === 'spend') cardLines.push(`Spend for one stamp: ${a.per} → ${b.per} EGP`);
    if (a.cap !== b.cap) cardLines.push(`Most stamps for one order: ${a.cap || 'no limit'} → ${b.cap || 'no limit'}`);
    if (a.rewardMax !== b.rewardMax) cardLines.push(`Free drink worth up to: ${a.rewardMax ? a.rewardMax + ' EGP' : 'any drink'} → ${b.rewardMax ? b.rewardMax + ' EGP' : 'any drink'}`);
    if (a.note !== b.note) cardLines.push(`Line on the card: ${b.note || '(none)'}`);
    if (!cardLines.length && JSON.stringify(a) !== JSON.stringify(b)) cardLines.push('Refill Card rules saved');
  }
  if (cur.launched !== next.launched) lines.push(next.launched ? 'Site set to open (launched)' : 'Site set to "Opening soon"');
  if (cur.paused !== next.paused) lines.push(next.paused ? 'Online ordering paused' : 'Online ordering resumed');
  if (cur.pausedNote !== next.pausedNote && next.paused) lines.push(`Pause note: ${next.pausedNote || '(none)'}`);
  if (cur.anyHour !== next.anyHour) lines.push(next.anyHour ? 'Orders accepted outside opening hours' : 'Orders only during opening hours');
  if (cur.hours.open !== next.hours.open || cur.hours.close !== next.hours.close) lines.push(`Opening hours ${hm(cur.hours.open)}–${hm(cur.hours.close)} → ${hm(next.hours.open)}–${hm(next.hours.close)}`);
  if (lines.length || cardLines.length) { write('settings.json', next); saved = next; pub = null; if (lines.length) log('settings', lines); if (cardLines.length) log('card', cardLines); }
  return settings();
}

/* ---------- uploaded photos: data/uploads/u-xxxxxxxxxxxx[.-s].webp|png|jpg, served at /assets/menu/u-….webp ---------- */
const KINDS = [['webp', 'image/webp', b => b.slice(0, 4).toString('latin1') === 'RIFF' && b.slice(8, 12).toString('latin1') === 'WEBP'],
  ['png', 'image/png', b => b[0] === 0x89 && b.slice(1, 4).toString('latin1') === 'PNG'], ['jpg', 'image/jpeg', b => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff]];
function saveImage(largeB64, smallB64) {
  const dec = s => { const b = Buffer.from(String(s || '').replace(/^data:[^,]*,/, ''), 'base64'); const k = KINDS.find(x => b.length > 16 && x[2](b)); if (!k) throw fail('That file is not a photo we can use (PNG, JPG or WebP).'); if (b.length > 3 * 1024 * 1024) throw fail('That photo is too large.'); return [b, k[0]]; };
  const [big, ext] = dec(largeB64), [small, ext2] = dec(smallB64 || largeB64);
  const name = 'u-' + crypto.randomBytes(6).toString('hex');
  fs.mkdirSync(UPLOADS, { recursive: true });
  fs.writeFileSync(path.join(UPLOADS, `${name}.${ext}`), big); fs.writeFileSync(path.join(UPLOADS, `${name}-s.${ext2}`), small);
  return name;
}
function image(file) {   // file: "u-abc123" or "u-abc123-s"
  if (!/^u-[a-f0-9]{12}(-s)?$/.test(file)) return null;
  for (const [ext, type] of KINDS) { const fp = path.join(UPLOADS, `${file}.${ext}`); if (fs.existsSync(fp)) return { fp, type }; }
  return null;
}

/* ---------- activity log ---------- */
let audit = read('audit.json', []);
let actor = '';   // who is making the change: set by admin.js just before it acts
const as = name => { actor = String(name || '').slice(0, 60); };
function log(type, lines) {
  audit.unshift({ at: new Date().toISOString(), type, by: actor, lines: lines.slice(0, 60) });
  audit = audit.slice(0, 400);
  try { write('audit.json', audit); } catch (e) { console.error('[store] could not write the activity log: ' + e.message); }
}
function writable() { try { fs.mkdirSync(DATA, { recursive: true }); fs.accessSync(DATA, fs.constants.W_OK); return true; } catch (e) { return false; } }

module.exports = {
  DATA, KEPT, SINCE, read, write, fail, unitPrice, priceText, vat, withVat,
  menu: () => doc.menu, rev: () => doc.rev, savedAt: () => doc.savedAt, base: () => base, isDefault: () => doc.rev === 0,
  item: id => index.get(String(id || '')) || null, items: () => [...index.values()],
  extra: id => xindex.get(String(id || '')) || null, extras: () => doc.menu.extras || [], extraFits, extrasFor,
  saveMenu, versions, restoreMenu, diff, normalize, publicJs, version,
  settings, saveSettings, card, cardPreview, saveImage, image, log, as, audit: () => audit, writable,
};
