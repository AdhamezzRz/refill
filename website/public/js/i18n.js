/* REFILL · Arabic for the staff screens (/admin, /pos, the bar and pickup screens).
   Loaded first in <head>. In English it only sets window.RL. In Arabic it turns the page right-to-left, loads the
   dictionary (i18n-ar.js, built by tools/i18n-extract.js) and translates every text the page shows, including what
   the scripts draw later, as it appears: plain strings, and strings with values inside ("Approve {0}?").
   The choice is kept on this device (localStorage "refill-lang", shared with /clock). */
(function () {
  'use strict';
  const root = document.documentElement, me = document.currentScript;
  let lang = 'en';
  try { lang = localStorage.getItem('refill-lang') === 'ar' ? 'ar' : 'en'; } catch (e) { /* private mode */ }
  window.REFILL_LANG = lang;
  window.RL = lang === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB';   // dates and months in Arabic, digits stay 0–9
  window.refillLang = l => { try { localStorage.setItem('refill-lang', l); } catch (e) { /* stays this visit only */ } location.reload(); };

  /* the switch: any button with data-lang-toggle */
  document.addEventListener('click', e => { const b = e.target.closest('[data-lang-toggle]'); if (b) { e.preventDefault(); window.refillLang(lang === 'ar' ? 'en' : 'ar'); } });
  const labelSwitches = () => document.querySelectorAll('[data-lang-toggle]').forEach(b => {
    b.setAttribute('translate', 'no'); const t = b.querySelector('[data-lang-label]') || b;
    t.textContent = lang === 'ar' ? 'English' : 'العربية'; b.setAttribute('lang', lang === 'ar' ? 'en' : 'ar'); b.setAttribute('aria-label', lang === 'ar' ? 'Switch to English' : 'التبديل إلى العربية');
  });
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', labelSwitches); else labelSwitches();
  if (lang !== 'ar') return;

  root.lang = 'ar'; root.dir = 'rtl'; root.classList.add('is-ar');
  root.style.visibility = 'hidden';   // until the words are in: no flash of English
  let shown = false; const show = () => { if (!shown) { shown = true; root.style.visibility = ''; } };
  setTimeout(show, 2500);

  /* ---------- the dictionary ---------- */
  let D = null, PAT = [];
  const cache = new Map(), PR = new Intl.PluralRules('ar');
  const missing = window.__i18nMissing = new Set();
  const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  function prepare() {
    D = window.REFILL_AR || {};
    for (const k of Object.keys(D)) {
      if (D[k] == null || !/\{\d+\}/.test(k)) continue;
      const parts = k.split(/\{(\d+)\}/), order = []; let lazy = '^', greedy = '^', lit = '';
      parts.forEach((p, i) => {
        if (i % 2 === 0) { lazy += esc(p); greedy += esc(p); lit += p; return; }
        order.push(+p);
        const glued = i > 1 && !/\s$/.test(parts[i - 1]);   // "absences{0} taken", "{3}{4}": the value can be nothing
        lazy += glued ? '(.*?)' : '(.+?)'; greedy += glued ? '(.*)' : '(.+)';
      });
      const letters = lit.replace(/[^A-Za-z]/g, '').length; if (letters < 2) continue;
      const anchor = k.split(/\{\d+\}/).sort((a, b) => b.length - a.length)[0];
      const thin = lit.split(/[^A-Za-z]+/).filter(Boolean).every(w => STOP.has(w.toLowerCase()));   // "{0} from {1}": only when the values translate
      PAT.push({ res: [new RegExp(lazy + '$'), new RegExp(greedy + '$')], order, val: D[k], lit: letters, anchor, thin });
    }
    PAT.sort((a, b) => b.lit - a.lit || b.anchor.length - a.anchor.length);   // the most specific pattern wins
  }
  const plural = (v, caps) => {
    if (typeof v === 'string') return v;
    const n = caps.map(c => Number(String(c).replace(/[,\s]/g, ''))).find(x => isFinite(x));
    return (n != null && v[PR.select(n)]) || v.other || v.many || '';
  };
  // small words are never translated on their own inside a value: "in" is not always "clocked in"
  var STOP = new Set('a an and as at by for from in into is it of off on or out the to up with no yes all'.split(' '));
  const words = s => {   // a short value inside a sentence, like "Sat 08:00" or "1.5 kg": translate the words the dictionary knows
    if (s.split(/\s+/).length > 3) return null;
    let hit = false; const out = s.split(/(\s+)/).map(w => { const v = D[w]; if (typeof v === 'string' && /[A-Za-z]{2}/.test(w) && !STOP.has(w.toLowerCase())) { hit = true; return v; } return w; }).join('');
    return hit ? out : null;
  };
  // a value inside a pattern: translated, or short enough to stay as it is (a name, a product), or the match is wrong
  function part(c, depth) {
    const t = c.trim(); if (!/[A-Za-z]/.test(t)) return { v: c, bad: 0 };
    const x = tr(t, depth + 1); if (x != null) return { v: c.replace(t, x), bad: 0 };
    const w = words(t); if (w != null) return { v: c.replace(t, w), bad: 1 };
    return { v: c, bad: t.split(/\s+/).length > 6 ? 99 : 2 };
  }
  // "16 orders · 1,875 EGP · yesterday", "Espresso bar · hot and iced": each piece on its own; names stay as they are
  function pieces(s, depth) {
    let hit = false, broke = false;
    const out = s.split(/(\s*·\s*)/).map((x, i) => {
      if (i % 2 || !/[A-Za-z]/.test(x)) return x;
      const v = tr(x, depth + 1) || words(x); if (v != null) { hit = true; return v; }
      if (x.split(/\s+/).length > 3) broke = true;   // an English sentence in there: not a list of pieces
      return x;
    }).join('');
    return hit && !broke ? out : null;
  }
  function tr(s, depth) {
    if (cache.has(s)) return cache.get(s);
    let out = null;
    if (D[s] !== undefined) out = D[s] === null ? s : plural(D[s], []);
    else if (depth < 4 && /·/.test(s)) out = pieces(s, depth);
    if (out == null && D[s] === undefined && depth < 4) {
      for (const p of PAT) {
        if (p.anchor && s.indexOf(p.anchor) < 0) continue;
        let best = null;
        for (const re of p.res) {   // "cash in 100": try the short and the long split, keep the one that reads
          const m = re.exec(s); if (!m) continue;
          const caps = []; p.order.forEach((n, i) => { caps[n] = m[i + 1]; });
          let bad = 0; const done = caps.map(c => { if (c == null) return c; const r = part(c, depth); bad += r.bad; return r.v; });
          if (!best || bad < best.bad) best = { bad, caps, done };
          if (!bad) break;
        }
        if (!best || best.bad >= 99 || (p.thin && best.bad >= 2)) continue;   // a whole English sentence left inside: not this pattern
        out = plural(p.val, best.caps).replace(/\{(\d+)\}/g, (a, i) => best.done[i] == null ? '' : best.done[i]);
        break;
      }
    }
    cache.set(s, out); return out;
  }
  window.refillT = s => (D && tr(String(s), 0)) || String(s);   // for scripts that need a word before it is on the page

  /* ---------- the page ---------- */
  const SKIP = 'script,style,textarea,code,pre,[translate="no"],[contenteditable="true"]';
  const ATTR = ['placeholder', 'aria-label', 'title', 'alt', 'data-tip'];
  const mine = new WeakMap();   // what we wrote, so our own changes are not translated twice
  function word(raw) {
    if (!/[A-Za-z]/.test(raw)) return null;
    const core = raw.replace(/\s+/g, ' ').trim(); if (!core) return null;
    let t = tr(core, 0);
    if (t == null) t = words(core);
    if (t == null) { if (/[A-Za-z]{2,}/.test(core) && !/[\u0600-\u06FF]/.test(core)) missing.add(core); return null; }
    return t === core ? null : raw.replace(/^(\s*)[\s\S]*?(\s*)$/, (a, l, r) => l + t + r);
  }
  const signed = s => s.replace(/(^|[\s(])([−+-])(?=\d)/g, '$1\u200E$2');   // keeps "−0.18" from turning into "0.18−" right to left
  function text(n) {
    if (mine.get(n) === n.nodeValue) return;
    const p = n.parentElement; if (!p || p.closest(SKIP)) return;
    const raw = n.nodeValue, t = signed(word(raw) || raw);
    if (t !== raw) { n.nodeValue = t; mine.set(n, t); }
  }
  function attrs(el) {
    if ((el.tagName === 'TEXTAREA' ? el.parentElement || el : el).closest(SKIP)) return;   // a text box's own placeholder is still read
    for (const a of ATTR) {
      const v = el.getAttribute(a); if (!v || mine.get(el) === a + v) continue;
      const t = a === 'data-tip' ? v.split('|').map(x => word(x) || x).join('|') : word(v);
      if (t != null && t !== v) { el.setAttribute(a, t); mine.set(el, a + t); }
    }
    if (el.tagName === 'INPUT' && /^(button|submit)$/.test(el.type) && el.value) { const t = word(el.value); if (t) el.value = t; }
  }
  function walk(node) {
    if (node.nodeType === 3) return text(node);
    if (node.nodeType !== 1 || node.closest(SKIP)) return;
    attrs(node);
    const w = document.createTreeWalker(node, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT, { acceptNode: x => x.nodeType === 1 && x.matches(SKIP) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT });
    let x; while ((x = w.nextNode())) { if (x.nodeType === 3) text(x); else attrs(x); }
  }
  function start() {
    prepare();
    walk(root); document.title = word(document.title) || document.title;
    new MutationObserver(list => {
      for (const m of list) {
        if (m.type === 'characterData') text(m.target);
        else if (m.type === 'attributes') attrs(m.target);
        else m.addedNodes.forEach(walk);
      }
    }).observe(root, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTR });
    show();
  }

  /* the native dialogs some screens still use */
  const _confirm = window.confirm, _prompt = window.prompt, _alert = window.alert;
  window.confirm = m => _confirm.call(window, D ? window.refillT(m) : m);
  window.prompt = (m, d) => _prompt.call(window, D ? window.refillT(m) : m, d);
  window.alert = m => _alert.call(window, D ? window.refillT(m) : m);

  const s = document.createElement('script');
  s.src = (me && me.dataset.dict) || '/js/i18n-ar.js';
  s.onload = () => { if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start(); };
  s.onerror = show;
  document.head.appendChild(s);
})();
