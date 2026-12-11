/* REFILL · spreadsheets: read the .xlsx and .csv files people upload, and write .xlsx files. Zero dependencies.

   read(buffer, fileName) → [{ name, rows: [[text, …], …] }]: every cell as the text a person sees in Excel. Numbers come
   out plain (1250, 12.5), percentages as "10%", dates as 2025-03-12, times as 09:30, TRUE/FALSE as written.
   - .xlsx (Excel, Google Sheets, Numbers "Export to Excel"): a zip of XML files. Read with zlib, never run.
   - .csv / .txt: UTF-8 (with or without the mark Excel adds), UTF-16 (Excel's "Unicode text"), or Windows Arabic
     (windows-1256, what Excel on an Arabic Windows saves as "CSV"). Commas, semicolons or tabs, found by themselves.
   - .xls (Excel 97–2003) and .numbers are not read: the message says how to save the file as .xlsx or .csv.

   xlsx([{ name, rows }]) → Buffer: a plain workbook, bold first row, frozen header, columns sized to their text. */
'use strict';
const zlib = require('zlib');

const fail = msg => Object.assign(new Error(msg), { user: true });
const MAX_ROWS = 5000, MAX_COLS = 80, MAX_CELL = 2000, MAX_PART = 60 * 1024 * 1024;

/* ---------- zip ---------- */
function unzip(buf) {
  let e = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) if (buf.readUInt32LE(i) === 0x06054b50) { e = i; break; }
  if (e < 0) throw fail('This file is not a real Excel file (.xlsx). Open it in Excel and save it again as “Excel Workbook (.xlsx)” or “CSV UTF-8”.');
  const count = buf.readUInt16LE(e + 10), files = new Map();
  let p = buf.readUInt32LE(e + 16);
  for (let i = 0; i < count && p + 46 <= buf.length; i++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) break;
    const method = buf.readUInt16LE(p + 10), size = buf.readUInt32LE(p + 20), nlen = buf.readUInt16LE(p + 28), xlen = buf.readUInt16LE(p + 30), clen = buf.readUInt16LE(p + 32), loc = buf.readUInt32LE(p + 42);
    files.set(buf.toString('utf8', p + 46, p + 46 + nlen).replace(/\\/g, '/').replace(/^\//, '').toLowerCase(), { method, size, loc });
    p += 46 + nlen + xlen + clen;
  }
  return name => {
    const f = files.get(String(name).replace(/^\//, '').toLowerCase()); if (!f || f.loc + 30 > buf.length) return null;
    const start = f.loc + 30 + buf.readUInt16LE(f.loc + 26) + buf.readUInt16LE(f.loc + 28), data = buf.subarray(start, start + f.size);
    try {
      if (f.method === 0) return data.toString('utf8');
      if (f.method === 8) return zlib.inflateRawSync(data, { maxOutputLength: MAX_PART }).toString('utf8');
    } catch (err) { throw fail('This Excel file is damaged or too large to read. Save it again, or save it as CSV.'); }
    throw fail('This Excel file is packed in a way that cannot be read. Save it again as “Excel Workbook (.xlsx)”.');
  };
}

/* ---------- xml, just enough of it ---------- */
const ENT = { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" };
const unxml = s => String(s).replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, k) => k[0] === '#' ? String.fromCodePoint(k[1] === 'x' || k[1] === 'X' ? parseInt(k.slice(2), 16) : +k.slice(1)) : ENT[k.toLowerCase()] != null ? ENT[k.toLowerCase()] : m);
const attr = (s, name) => { const m = new RegExp('(?:^|\\s)' + name + '\\s*=\\s*("([^"]*)"|\'([^\']*)\')').exec(s); return m ? unxml(m[2] != null ? m[2] : m[3]) : null; };
const texts = s => { let out = ''; s = s.replace(/<(?:\w+:)?rPh\b[\s\S]*?<\/(?:\w+:)?rPh>/g, ''); const re = /<(?:\w+:)?t\b[^>]*?(?:\/>|>([\s\S]*?)<\/(?:\w+:)?t>)/g; let m; while ((m = re.exec(s))) out += unxml(m[1] || ''); return out; };
const colNum = ref => { let n = 0; for (const ch of String(ref).toUpperCase()) { const c = ch.charCodeAt(0); if (c < 65 || c > 90) break; n = n * 26 + c - 64; } return n - 1; };
const colName = i => { let s = ''; i++; while (i > 0) { const r = (i - 1) % 26; s = String.fromCharCode(65 + r) + s; i = Math.floor((i - 1) / 26); } return s; };

/* ---------- numbers and dates the way Excel shows them ---------- */
const DATE_IDS = new Set([14, 15, 16, 17, 22, 27, 30, 36, 45, 46, 47, 50, 57]), TIME_IDS = new Set([18, 19, 20, 21, 45, 46, 47]), PCT_IDS = new Set([9, 10]);
function kindOfFormat(id, code) {
  if (code == null) return PCT_IDS.has(id) ? 'pct' : DATE_IDS.has(id) ? (TIME_IDS.has(id) ? 'time' : id === 22 ? 'datetime' : 'date') : TIME_IDS.has(id) ? 'time' : '';
  const c = code.replace(/"[^"]*"|\\.|\[[^\]]*\]|_.|\*./g, '');
  if (/%/.test(c)) return 'pct';
  const time = /[hs]/i.test(c), date = /[dy]/i.test(c) || (/m/i.test(c) && !time);
  return date && time ? 'datetime' : date ? 'date' : time ? 'time' : '';
}
const plain = n => { if (!Number.isFinite(n)) return ''; if (Number.isInteger(n) && Math.abs(n) < 1e15) return String(n); return String(Number(n.toPrecision(12))); };
function fromSerial(v, kind, d1904) {
  const n = Number(v); if (!Number.isFinite(n)) return String(v);
  const t = Math.round(((d1904 ? n + 1462 : n) - 25569) * 86400) * 1000, d = new Date(t);
  if (isNaN(d)) return plain(n);
  const day = d.toISOString().slice(0, 10), hm = d.toISOString().slice(11, 16);
  if (kind === 'time') return n < 1 ? hm : day + ' ' + hm;
  if (kind === 'datetime') return hm === '00:00' ? day : day + ' ' + hm;
  return day;
}

/* ---------- .xlsx ---------- */
function readXlsx(buf) {
  const get = unzip(buf);
  const wb = get('xl/workbook.xml'); if (!wb) throw fail('This file is not an Excel workbook. Save it as “Excel Workbook (.xlsx)” or as CSV.');
  const d1904 = /<(?:\w+:)?workbookPr\b[^>]*date1904\s*=\s*"(1|true)"/i.test(wb);
  const rels = new Map(); const rx = get('xl/_rels/workbook.xml.rels') || '';
  for (const m of rx.matchAll(/<(?:\w+:)?Relationship\b([^>]*)\/?>/g)) rels.set(attr(m[1], 'Id'), attr(m[1], 'Target'));
  const shared = []; const ss = get('xl/sharedStrings.xml') || '';
  for (const m of ss.matchAll(/<(?:\w+:)?si\b[^>]*?(?:\/>|>([\s\S]*?)<\/(?:\w+:)?si>)/g)) shared.push(texts(m[1] || ''));
  const fmts = new Map(), xf = []; const st = get('xl/styles.xml') || '';
  for (const m of st.matchAll(/<(?:\w+:)?numFmt\b([^>]*)\/?>/g)) fmts.set(+attr(m[1], 'numFmtId'), attr(m[1], 'formatCode') || '');
  const cx = /<(?:\w+:)?cellXfs\b[^>]*>([\s\S]*?)<\/(?:\w+:)?cellXfs>/.exec(st);
  if (cx) for (const m of cx[1].matchAll(/<(?:\w+:)?xf\b([^>]*?)\/?>/g)) { const id = +(attr(m[1], 'numFmtId') || 0); xf.push(kindOfFormat(id, fmts.has(id) ? fmts.get(id) : null)); }
  const out = [];
  for (const m of wb.matchAll(/<(?:\w+:)?sheet\b([^>]*?)\/?>/g)) {
    const name = attr(m[1], 'name') || 'Sheet', rid = attr(m[1], 'r:id') || attr(m[1], 'id'), target = rels.get(rid);
    if (!target || attr(m[1], 'state') === 'veryHidden') continue;
    const xml = get(target.startsWith('/') ? target : 'xl/' + target.replace(/^\.\//, '')); if (xml == null) continue;
    const rows = []; let next = 0;
    for (const r of xml.matchAll(/<(?:\w+:)?row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/(?:\w+:)?row>)/g)) {
      const at = attr(r[1], 'r'), ri = at ? +at - 1 : next; next = ri + 1;
      if (ri >= MAX_ROWS + 50) throw fail(`This sheet has more than ${MAX_ROWS.toLocaleString('en-US')} rows. Split it into smaller files.`);
      const row = []; let ci = 0;
      for (const c of (r[2] || '').matchAll(/<(?:\w+:)?c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/(?:\w+:)?c>)/g)) {
        const ref = attr(c[1], 'r'), col = ref ? colNum(ref) : ci; ci = col + 1;
        if (col >= MAX_COLS) continue;
        const t = attr(c[1], 't') || 'n', s = +(attr(c[1], 's') || 0), inner = c[2] || '', vm = /<(?:\w+:)?v\b[^>]*>([\s\S]*?)<\/(?:\w+:)?v>/.exec(inner), v = vm ? unxml(vm[1]) : '';
        let text = '';
        if (t === 's') text = shared[+v] != null ? shared[+v] : '';
        else if (t === 'inlineStr') text = texts(inner);
        else if (t === 'str') text = v;
        else if (t === 'b') text = v === '1' ? 'TRUE' : v === '0' ? 'FALSE' : '';
        else if (t === 'e') text = '';
        else if (t === 'd') text = v.slice(0, 10);
        else if (v !== '') { const k = xf[s] || ''; text = k === 'pct' ? plain(Number(v) * 100) + '%' : k ? fromSerial(v, k, d1904) : plain(Number(v)); }
        row[col] = text.slice(0, MAX_CELL);
      }
      rows[ri] = row;
    }
    out.push({ name, rows: tidy(rows) });
  }
  if (!out.length) throw fail('This Excel file has no sheets that can be read.');
  return out;
}

/* ---------- .csv ---------- */
function decode(buf) {
  if (buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf) return buf.subarray(3).toString('utf8');
  if (buf[0] === 0xff && buf[1] === 0xfe) return new TextDecoder('utf-16le').decode(buf.subarray(2));
  if (buf[0] === 0xfe && buf[1] === 0xff) return new TextDecoder('utf-16be').decode(buf.subarray(2));
  try { return new TextDecoder('utf-8', { fatal: true }).decode(buf); } catch (e) { /* not UTF-8 */ }
  try { return new TextDecoder('windows-1256').decode(buf); } catch (e) { return buf.toString('latin1'); }
}
function readCsv(buf) {
  let text = decode(buf).replace(/^\ufeff/, '');
  let sep = null; const hint = /^sep=(.)\r?\n/i.exec(text); if (hint) { sep = hint[1]; text = text.slice(hint[0].length); }
  if (!sep) {   // the separator used most on the first lines, outside quotes
    const n = { ',': 0, ';': 0, '\t': 0 }; let q = false, lines = 0;
    for (let i = 0; i < text.length && lines < 5; i++) { const ch = text[i]; if (ch === '"') q = !q; else if (!q && ch === '\n') lines++; else if (!q && n[ch] != null) n[ch]++; }
    sep = Object.keys(n).sort((a, b) => n[b] - n[a])[0]; if (!n[sep]) sep = ',';
  }
  const rows = []; let row = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) { if (ch === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += ch; continue; }
    if (ch === '"' && cell === '') q = true;
    else if (ch === sep) { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && text[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; if (rows.length > MAX_ROWS + 50) throw fail(`This file has more than ${MAX_ROWS.toLocaleString('en-US')} rows. Split it into smaller files.`); }
    else cell += ch;
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  /* what admin.js wrote to stop a spreadsheet running a cell as a formula ('=…, '-5) comes back as it was */
  return [{ name: 'CSV', rows: tidy(rows.map(r => r.slice(0, MAX_COLS).map(c => c.replace(/^'(?=[=+\-@])/, '').slice(0, MAX_CELL)))) }];
}

/* cells trimmed, empty rows and columns at the end taken off, holes filled */
function tidy(rows) {
  const out = []; let width = 0;
  for (let i = 0; i < rows.length; i++) {
    const r = Array.from(rows[i] || [], c => String(c == null ? '' : c).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').replace(/\u00a0/g, ' ').trim());
    while (r.length && r[r.length - 1] === '') r.pop();
    out.push(r); if (r.length) width = Math.max(width, r.length);
  }
  while (out.length && !out[out.length - 1].length) out.pop();
  if (out.length > MAX_ROWS + 1) throw fail(`This sheet has more than ${MAX_ROWS.toLocaleString('en-US')} rows. Split it into smaller files.`);
  return out.map(r => { while (r.length < width) r.push(''); return r; });
}

function read(buf, name) {
  if (!Buffer.isBuffer(buf) || !buf.length) throw fail('The file is empty.');
  const ext = (/\.([a-z0-9]+)$/i.exec(String(name || '')) || [])[1] || '';
  const zipped = buf.readUInt32LE(0) === 0x04034b50;
  if (/^xls$/i.test(ext) || buf.readUInt32LE(0) === 0xe011cfd0) throw fail('This is an old Excel file (.xls). Open it in Excel and choose File → Save As → “Excel Workbook (.xlsx)”, then choose it here.');
  if (/^numbers$/i.test(ext)) throw fail('This is a Numbers file. In Numbers choose File → Export To → Excel, then choose the .xlsx file here.');
  if (/^ods$/i.test(ext)) throw fail('This is an OpenDocument sheet. Save it as “Excel 2007-365 (.xlsx)” or as CSV, then choose it here.');
  if (zipped || /^xls[xm]$/i.test(ext)) return readXlsx(buf);
  if (/[\u0000]/.test(buf.subarray(0, 512).toString('latin1')) && !(buf[0] === 0xff || buf[0] === 0xfe)) throw fail('This file cannot be read as a sheet. Save it as “Excel Workbook (.xlsx)” or as CSV.');
  return readCsv(buf);
}

/* ---------- writing .xlsx ---------- */
const CRC = (() => { const t = new Int32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c; } return t; })();
const crc32 = b => zlib.crc32 ? zlib.crc32(b) : (() => { let c = -1; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ -1) >>> 0; })();
function zip(files) {
  const parts = [], central = []; let off = 0;
  for (const [name, text] of files) {
    const data = Buffer.from(text, 'utf8'), n = Buffer.from(name), z = zlib.deflateRawSync(data), c = crc32(data);
    const h = Buffer.alloc(30); h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(0x0800, 6); h.writeUInt16LE(8, 8);
    h.writeUInt32LE(0x00210000, 10); h.writeUInt32LE(c, 14); h.writeUInt32LE(z.length, 18); h.writeUInt32LE(data.length, 22); h.writeUInt16LE(n.length, 26);
    const ce = Buffer.alloc(46); ce.writeUInt32LE(0x02014b50, 0); ce.writeUInt16LE(20, 4); ce.writeUInt16LE(20, 6); ce.writeUInt16LE(0x0800, 8); ce.writeUInt16LE(8, 10);
    ce.writeUInt32LE(0x00210000, 12); ce.writeUInt32LE(c, 16); ce.writeUInt32LE(z.length, 20); ce.writeUInt32LE(data.length, 24); ce.writeUInt16LE(n.length, 28); ce.writeUInt32LE(off, 42);
    parts.push(h, n, z); central.push(ce, n); off += 30 + n.length + z.length;
  }
  const cd = Buffer.concat(central), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10); end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(off, 16);
  return Buffer.concat([...parts, cd, end]);
}
const xesc = s => String(s).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const sheetName = (s, used) => { let n = String(s || 'Sheet').replace(/[[\]:*?/\\]/g, ' ').trim().slice(0, 31) || 'Sheet', b = n; for (let i = 2; used.has(n.toLowerCase()); i++) n = b.slice(0, 28) + ' ' + i; used.add(n.toLowerCase()); return n; };
function sheetXml(rows, rtl) {
  const width = Math.max(1, ...rows.map(r => r.length)), w = Array(width).fill(8);
  const body = rows.map((r, ri) => `<row r="${ri + 1}">` + r.map((v, ci) => {
    if (v == null || v === '') return '';
    const ref = colName(ci) + (ri + 1), s = ri === 0 ? ' s="1"' : '';
    w[ci] = Math.min(60, Math.max(w[ci], String(v).length + 2));
    if (typeof v === 'number' && Number.isFinite(v)) return `<c r="${ref}"${s}><v>${v}</v></c>`;
    return `<c r="${ref}"${s} t="inlineStr"><is><t xml:space="preserve">${xesc(String(v).slice(0, 32000))}</t></is></c>`;
  }).join('') + '</row>').join('');
  return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
    `<sheetViews><sheetView workbookViewId="0"${rtl ? ' rightToLeft="1"' : ''}>${rows.length > 1 ? '<pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/>' : ''}</sheetView></sheetViews>` +
    `<cols>${w.map((x, i) => `<col min="${i + 1}" max="${i + 1}" width="${x}" customWidth="1"/>`).join('')}</cols><sheetData>${body}</sheetData></worksheet>`;
}
function xlsx(sheets, opt = {}) {
  const used = new Set(), list = sheets.map(s => ({ name: sheetName(s.name, used), rows: s.rows || [] }));
  const files = [
    ['[Content_Types].xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
      list.map((s, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('') + '</Types>'],
    ['_rels/.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>'],
    ['xl/workbook.xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>' +
      list.map((s, i) => `<sheet name="${xesc(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('') + '</sheets></workbook>'],
    ['xl/_rels/workbook.xml.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      list.map((s, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('') +
      `<Relationship Id="rId${list.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`],
    ['xl/styles.xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>'],
    ...list.map((s, i) => [`xl/worksheets/sheet${i + 1}.xml`, sheetXml(s.rows, opt.rtl)]),
  ];
  return zip(files);
}

module.exports = { read, xlsx, MAX_ROWS, _test: { readCsv, readXlsx, kindOfFormat, fromSerial, colName, colNum, decode } };
