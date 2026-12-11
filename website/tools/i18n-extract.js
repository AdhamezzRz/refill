#!/usr/bin/env node
/* REFILL · pulls every English string the staff screens can show, for the Arabic dictionary (public/js/i18n-ar.js).
   It reads the HTML pages and the string and template literals in their scripts and in the server's modules,
   cuts them at HTML tags the way the browser will split them into text nodes, and writes:
     exact:    plain strings, like "Mark everyone paid"
     patterns: strings with a value inside, like "Approve {0}?" (the {0} is whatever the code puts there)
   Usage: node tools/i18n-extract.js > strings.json          (then: node tools/i18n-extract.js --missing)
   --missing lists what public/js/i18n-ar.js does not translate yet. */
'use strict';
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..'), PUB = path.join(ROOT, 'public');

const PAGES = ['admin.html', 'pos.html', 'bar.html', 'pickup.html'];
const pageScripts = PAGES.flatMap(p => [...fs.readFileSync(path.join(PUB, p), 'utf8').matchAll(/src="\/js\/([\w.-]+\.js)"/g)].map(m => 'public/js/' + m[1]))
  .filter(f => !/^public\/js\/(site|i18n|i18n-ar)\.js$/.test(f));
const SERVER = fs.readdirSync(ROOT).filter(f => f.endsWith('.js') && !/^(menu-data|wallet)\.js$/.test(f));   // the menu and the Wallet pass have their own Arabic
const HOLE = '\u0001', CUT = '\u0002';

/* ---------- a small JS tokenizer: strings, templates (with nested ${}), comments, regex literals ---------- */
function literals(src) {
  const out = []; let i = 0, prev = '';   // prev: last significant char, to tell a regex from a division
  const regexOk = () => !prev || /[(,=:[!&|?{};+\-*%<>~^]/.test(prev) || /\b(return|typeof|case|do|else|in|of|new|delete|void|throw)$/.test(src.slice(Math.max(0, i - 10), i).trimEnd());
  function str(q) { let s = ''; i++; while (i < src.length && src[i] !== q) { if (src[i] === '\\') { s += esc(src[i + 1]); i += 2; continue; } s += src[i++]; } i++; return s; }
  function esc(c) { return c === 'n' ? '\n' : c === 't' ? '\t' : c; }
  function tpl() {   // returns { parts: [text, text...] joined by holes, inner: nested literals }
    let s = ''; i++;
    while (i < src.length && src[i] !== '`') {
      if (src[i] === '\\') { s += esc(src[i + 1]); i += 2; continue; }
      if (src[i] === '$' && src[i + 1] === '{') { i += 2; s += HOLE; expr(); continue; }
      s += src[i++];
    }
    i++; return s;
  }
  function expr() {   // inside ${ ... } until the matching }
    let depth = 1;
    while (i < src.length && depth) {
      const c = src[i];
      if (c === '{') { depth++; i++; prev = c; continue; }
      if (c === '}') { depth--; i++; prev = c; continue; }
      if (step()) continue;
      i++;
    }
  }
  function step() {   // handles one token that needs care; returns true if it consumed it
    const c = src[i];
    if (c === '/' && src[i + 1] === '/') { while (i < src.length && src[i] !== '\n') i++; return true; }
    if (c === '/' && src[i + 1] === '*') { i = src.indexOf('*/', i + 2) + 2; if (i < 2) i = src.length; return true; }
    if (c === '"' || c === "'") { out.push(str(c)); prev = 'x'; return true; }
    if (c === '`') { out.push(tpl()); prev = 'x'; return true; }
    if (c === '/' && regexOk()) { i++; let cls = false; while (i < src.length) { if (src[i] === '\\') { i += 2; continue; } if (src[i] === '[') cls = true; else if (src[i] === ']') cls = false; else if (src[i] === '/' && !cls) break; else if (src[i] === '\n') break; i++; } i++; while (/[a-z]/.test(src[i] || '')) i++; prev = 'x'; return true; }
    if (!/\s/.test(c)) prev = /[\w$]/.test(c) ? (src.slice(Math.max(0, i - 8), i + 1).match(/\b(return|typeof|case|else|in|of|new|throw)$/) ? '(' : 'x') : c;
    return false;
  }
  while (i < src.length) { if (!step()) i++; }
  return out;
}

/* ---------- 'Remove ' + name + '’s card?' → one string with a hole, like a template ---------- */
const EXPR = String.raw`(?:\(\s*[^()]*\)|[\w$.]+(?:\([^()]*\))?(?:\[[^\]]*\])?)`;
const LIT = String.raw`(['"])((?:(?!\1)[^\\\n]|\\.)*)\1`;
function joined(src) {
  const quote = (s, q) => q + s.replace(new RegExp(q, 'g'), '\\' + q) + q;
  const mid = new RegExp(LIT + String.raw`\s*\+\s*(` + EXPR + String.raw`)\s*\+\s*` + LIT.replace('\\1', '\\4').replace("(['\"])", "(['\"])"), 'g');
  const out = [];
  let s = src, before;
  do { before = s; s = s.replace(mid, (a, q1, A, x, q2, B) => { const t = quote(A + HOLE + B.replace(new RegExp('\\\\' + q2, 'g'), q2), q1); out.push(t); return t; }); } while (s !== before);
  s.replace(new RegExp(LIT + String.raw`\s*\+\s*(` + EXPR + String.raw`)(?=\s*[),;:}\]])`, 'g'), (a, q, A) => { out.push(quote(A + HOLE, q)); return a; });
  s.replace(new RegExp(String.raw`(?:[(=,:?]|return)\s*(` + EXPR + String.raw`)\s*\+\s*` + LIT.replace('\\1', '\\3'), 'g'), (a, x, q, B) => { out.push(quote(HOLE + B, q)); return a; });
  return out.join(';\n');
}

/* ---------- cut a literal into what the browser shows ---------- */
const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“', mdash: '—', ndash: '–', hellip: '…', middot: '·', times: '×', minus: '−', larr: '←', rarr: '→', nearr: '↗' };
const decode = s => s.replace(/&(#\d+|#x[\da-f]+|\w+);/gi, (a, e) => e[0] === '#' ? String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : +e.slice(1)) : ENT[e] != null ? ENT[e] : a);
const ATTRS = /\b(placeholder|aria-label|title|data-tip|alt|label|content)="([^"]*)"/g;
function segments(lit) {
  const out = [];
  for (const m of lit.matchAll(ATTRS)) for (const v of (m[1] === 'data-tip' ? m[2].split('|') : [m[2]])) out.push(v);
  const text = lit.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<!--[\s\S]*?-->/g, CUT).replace(/<\/?[a-zA-Z][^>]*>/g, CUT);
  out.push(...text.split(CUT));
  return out.map(s => decode(s).replace(/\s+/g, ' ').trim()).filter(Boolean);
}
const looksLikeText = s => {
  const lettersOutside = s.split(HOLE).join(' ');
  if (!/[A-Za-z]{2,}/.test(lettersOutside)) return false;
  if (/^[a-z][\w-]*$/.test(s)) return false;                          // an identifier or a class name
  if (/="|^["'<]|<[a-z/]|^-to-/i.test(s)) return false;               // a piece of HTML markup
  if (/^[\w-]+(\.[\w-]+)+$|^[.#[/]|^https?:|=>|\bfunction\b|\bjs-\w|^\w+\(|[{};]\s*$|^--|^@|^[a-z-]+:|\$\{/.test(s)) return false;
  if (/^[a-z][\w-]*( [a-z][\w-]*)+$/.test(s) && /-/.test(s)) return false;   // "btn btn--ghost"
  if (/\.(csv|json|png|svg|pkpass|html|js|css)$|^(Content|Cache|Access|X)-[A-Z]|^(GET|POST|HEAD|PUT|DELETE)\b/.test(s)) return false;
  if (/^[A-Z_]+$/.test(s) && s.length > 2 && !/^(OK|EGP|VAT|CSV|QR|PIN|API|URL|ID)$/.test(s)) return false;
  return true;
};
const asKey = s => { let n = 0; return s.replace(/\u0001/g, () => `{${n++}}`); };

function collect() {
  const exact = new Map(), patterns = new Map();
  const add = (s, from) => {
    if (!looksLikeText(s)) return;
    const holes = (s.match(/\u0001/g) || []).length;
    if (holes && s.replace(/\u0001/g, '').replace(/[^A-Za-z]/g, '').length < 2) return;
    const m = holes ? patterns : exact, k = holes ? asKey(s) : s;
    if (!m.has(k)) m.set(k, new Set()); m.get(k).add(from);
    if (holes) for (const piece of s.split(HOLE).map(x => x.trim()).filter(x => /[A-Za-z]{2,}/.test(x))) add(piece, from);   // when a hole turns out to be HTML
  };
  for (const p of PAGES) for (const s of segments(fs.readFileSync(path.join(PUB, p), 'utf8'))) add(s, p);
  for (const f of [...pageScripts, ...SERVER]) {
    const src = fs.readFileSync(path.join(ROOT, f), 'utf8');
    for (const lit of literals(src).concat(literals(joined(src)))) for (const s of segments(lit)) add(s, f);
    for (const m of src.matchAll(/plural\([^,()]+(?:\([^()]*\))?[^,()]*,\s*'([^']+)'(?:,\s*'([^']+)')?\)/g)) { add(HOLE + ' ' + m[1], f); add(HOLE + ' ' + (m[2] || m[1] + 's'), f); }
  }
  if (process.argv.includes('--sources')) return [...exact, ...patterns].map(([s, f]) => ({ s, from: [...f] }));
  return { exact: [...exact.keys()].sort(), patterns: [...patterns.keys()].sort() };
}

const all = collect();
if (Array.isArray(all)) process.stdout.write(JSON.stringify(all) + '\n');
else if (process.argv.includes('--missing')) {
  global.window = {}; require(path.join(PUB, 'js/i18n-ar.js')); const D = global.window.REFILL_AR || {};
  const miss = { exact: all.exact.filter(s => D[s] == null), patterns: all.patterns.filter(s => D[s] == null) };
  process.stdout.write(JSON.stringify(miss, null, 1) + '\n');
  console.error(`missing ${miss.exact.length} of ${all.exact.length} strings and ${miss.patterns.length} of ${all.patterns.length} patterns`);
} else {
  process.stdout.write(JSON.stringify(all, null, 1) + '\n');
  console.error(`${all.exact.length} strings, ${all.patterns.length} patterns from ${PAGES.length} pages, ${pageScripts.length} scripts, ${SERVER.length} server modules`);
}
