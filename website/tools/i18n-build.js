#!/usr/bin/env node
/* REFILL · builds public/js/i18n-ar.js from tools/i18n-ar.json (English → Arabic).
   Checks each entry: the same {0} placeholders, Latin digits only, plural objects complete.
   Usage: node tools/i18n-build.js [more.json ...]   (extra files are merged in first, then the result is saved back
   to tools/i18n-ar.json, sorted, so the JSON stays the one place to edit) */
'use strict';
const fs = require('fs'), path = require('path');
const SRC = path.join(__dirname, 'i18n-ar.json'), OUT = path.join(__dirname, '..', 'public/js/i18n-ar.js');
const dict = fs.existsSync(SRC) ? JSON.parse(fs.readFileSync(SRC, 'utf8')) : {};
for (const f of process.argv.slice(2)) Object.assign(dict, JSON.parse(fs.readFileSync(f, 'utf8')));
// the menu has its own Arabic names: categories, items, choices and extras show in Arabic too (an edit in /admin wins)
(function menu(x) {
  if (Array.isArray(x)) return x.forEach(menu);
  if (!x || typeof x !== 'object') return;
  const en = x.name || x.title; if (typeof en === 'string' && typeof x.ar === 'string' && x.ar && dict[en] == null) dict[en] = x.ar;
  Object.values(x).forEach(menu);
})((() => { global.window = global.window || {}; require(path.join(__dirname, '..', 'menu-data.js')); return global.window.MENU; })());

const holes = s => (String(s).match(/\{\d+\}/g) || []).sort().join(',');
const FORMS = ['one', 'two', 'few', 'many', 'other'];
const fix = v => String(v).replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/→/g, '←');   // Latin digits; arrows point the reading way
const problems = [];
for (const [k, v] of Object.entries(dict)) {
  if (v == null) continue;
  if (typeof v === 'object') {
    if (!v.other) { problems.push(['plural without "other"', k]); continue; }
    for (const f of Object.keys(v)) { if (!FORMS.includes(f) && f !== 'zero') problems.push(['unknown plural form ' + f, k]); v[f] = fix(v[f]); }
    if (holes(v.other) !== holes(k)) problems.push(['placeholders differ (other)', k, v.other]);
    continue;
  }
  dict[k] = fix(v);
  if (holes(dict[k]) !== holes(k)) problems.push(['placeholders differ', k, v]);
  if (/^\s/.test(k) !== /^\s/.test(dict[k]) || /\s$/.test(k) !== /\s$/.test(dict[k])) dict[k] = (/^\s/.test(k) ? ' ' : '') + dict[k].trim() + (/\s$/.test(k) ? ' ' : '');
}
if (problems.length) { for (const p of problems) console.error(p.join(' | ')); console.error(`${problems.length} problems: fix them in ${SRC}`); }
const sorted = Object.fromEntries(Object.keys(dict).sort().map(k => [k, dict[k]]));
fs.writeFileSync(SRC, JSON.stringify(sorted, null, 1) + '\n');
fs.writeFileSync(OUT, '/* REFILL · Arabic for the staff screens. Built by tools/i18n-build.js from tools/i18n-ar.json: edit that, not this. */\nwindow.REFILL_AR = ' + JSON.stringify(sorted) + ';\n');
const n = Object.values(sorted).filter(v => v != null).length;
console.error(`${n} translated, ${Object.keys(sorted).length - n} kept in English · ${(fs.statSync(OUT).size / 1024).toFixed(0)} KB`);
process.exit(problems.length ? 1 : 0);
