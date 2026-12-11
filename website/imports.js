/* REFILL · importing from Excel (.xlsx) and CSV files (/admin → Import). Zero dependencies.

   What can come in, each with the permission the panel already asks for it:
     menu       items and prices, flavours, extras (Menu and prices)   customers   names, mobiles, birthdays, tags (Customers)
     stock      inventory items and what is on hand (Inventory)        suppliers   (Inventory)
     recipes    what each menu item uses (Inventory)                   gifts       gift cards and their balance (Shifts and till setup)
     coupons    coupon codes (Offers and coupons)                      pay         each person's pay (Salaries)

   How it goes
     1. The file is read on the server (sheets.js) and kept in memory for 30 minutes, for the person who sent it.
     2. The page says which sheet, which row has the titles, what the file holds and which column is which. The guess
        comes from the titles (English or Arabic, and the names other systems like Foodics use); the person can change it.
     3. "Check": every row goes through the SAME code the panel uses when someone types it in, on a copy of the data, so
        nothing is kept. Each row says new, changed (and what), no change, or what is wrong with it.
     4. "Import": the same again for real. Rows with a problem are left out; the others are saved, once for each file,
        and one line goes into the activity log. Nothing is ever deleted by an import, and an empty cell never wipes
        what is there: it means "leave it as it is".
   The menu is published as a whole, like the Publish button: the earlier version stays in Menu → History. */
'use strict';
const crypto = require('crypto');
const store = require('./store');
const accounts = require('./accounts');
const sheets = require('./sheets');

const fail = store.fail;
let M = {};   // the other parts: { customers, stock, gifts, offers, salaries, published }
const connect = parts => { M = parts; };

/* ---------- reading what a person typed in a cell ---------- */
const str = (s, max) => String(s == null ? '' : s).replace(/[\u0000-\u001f\u007f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
const digits = s => String(s == null ? '' : s).replace(/[٠-٩]/g, d => d.charCodeAt(0) - 0x660).replace(/[۰-۹]/g, d => d.charCodeAt(0) - 0x6f0).replace(/٫/g, '.').replace(/٬/g, ',');
/* a word as the matching sees it: no case, no accents, one way to write each Arabic letter, letters and digits only */
const norm = s => digits(s).toLowerCase().normalize('NFKD').replace(/[̀-ًͯ-ٰٟـ]/g, '').replace(/[أإآٱ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').replace(/[^\p{L}\p{N}]+/gu, '');
function number(s) {   // "1,250.50", "EGP 45", "45 ج.م", "٤٥", "10%" → a number, or NaN
  let t = digits(s).replace(/\s+/g, '').replace(/(egp|l\.?e\.?|ج\.?م\.?|جنيها?|جنيه|pounds?|%|\$)/gi, '');
  if (/^[-+]?\d{1,3}(,\d{3})+(\.\d+)?$/.test(t)) t = t.replace(/,/g, '');
  else if (/^[-+]?\d+,\d{1,3}$/.test(t)) t = t.replace(',', '.');
  return /^[-+]?(\d+\.?\d*|\.\d+)$/.test(t) ? Number(t) : NaN;
}
const MONTH = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12, january: 1, february: 2, march: 3, april: 4, june: 6, july: 7, august: 8, september: 9, october: 10, november: 11, december: 12,
  يناير: 1, فبراير: 2, مارس: 3, ابريل: 4, مايو: 5, يونيو: 6, يونيه: 6, يوليو: 7, يوليه: 7, اغسطس: 8, سبتمبر: 9, اكتوبر: 10, نوفمبر: 11, ديسمبر: 12 };
const MONTHS_EN = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const DAYS_IN = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
/* a date in any of the usual ways: 2025-03-12, 12/03/2025 (day first, as in Egypt), 3/25/2025, 12 March 2025, 12 مارس.
   Excel dates already arrive as 2025-03-12 from sheets.js. → { y, m, d } (y may be null), or null. */
function dateParts(s) {
  const t = digits(s).trim().toLowerCase().replace(/[،,]/g, ' ');
  let y = null, m = null, d = null, x;
  if ((x = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:$|[ t])/.exec(t))) [y, m, d] = [+x[1], +x[2], +x[3]];
  else if ((x = /^(\d{1,2})[-/.](\d{1,2})(?:[-/.](\d{2}|\d{4}))?(?:$|\s)/.exec(t))) {
    const a = +x[1], b = +x[2]; [d, m] = a > 12 || b <= 12 ? [a, b] : [b, a];
    if (x[3]) y = x[3].length === 2 ? (+x[3] < 50 ? 2000 : 1900) + +x[3] : +x[3];
  } else {
    const words = t.normalize('NFKD').replace(/[أإآ]/g, 'ا').split(/[\s\-/.]+/).filter(Boolean);
    for (const w of words) { if (MONTH[w] != null) m = MONTH[w]; else if (/^\d{4}$/.test(w)) y = +w; else if (/^\d{1,2}(st|nd|rd|th)?$/.test(w)) d = parseInt(w, 10); }
    if (m == null || d == null) return null;
  }
  if (!(m >= 1 && m <= 12 && d >= 1 && d <= DAYS_IN[m - 1])) return null;
  if (y != null && (y < 1900 || y > 2200 || (m === 2 && d === 29 && !(y % 4 === 0 && (y % 100 !== 0 || y % 400 === 0))))) return null;
  return { y, m, d };
}
const isoOf = p => `${p.y}-${String(p.m).padStart(2, '0')}-${String(p.d).padStart(2, '0')}`;
const YES = new Set(['yes', 'y', 'true', '1', 'on', 'نعم', 'ايوه', 'ايوا', 'اه', 'صح', 'مفعل', '✓', '✔', 'x']), NO = new Set(['no', 'n', 'false', '0', 'off', 'لا', 'غلط', 'متوقف', '✗', '✘', '-']);
function bool(s) { const k = norm(s) || String(s).trim(); if (YES.has(k)) return true; if (NO.has(k)) return false; return null; }
const list = s => String(s).split(/[;,،|\n]+/).map(x => str(x, 60)).filter(Boolean);

/* field types: what an empty cell, a good cell and a bad cell give */
const TYPE = {
  text: (s, f) => str(s, f.max || 200),
  money: s => { const n = number(s); if (!Number.isFinite(n) || n < 0) throw fail('is not an amount in pounds'); return Math.round(n * 100) / 100; },
  num: s => { const n = number(s); if (!Number.isFinite(n) || n < 0) throw fail('is not a number'); return Math.round(n * 1000) / 1000; },
  int: s => { const n = number(s); if (!Number.isInteger(n) || n < 0) throw fail('is not a whole number'); return n; },
  day: s => { const p = dateParts(s); if (!p || p.y == null) throw fail('is not a date like 2025-03-12'); return isoOf(p); },
  dm: s => { const p = dateParts(s); if (!p) throw fail('is not a date like 12 March or 1990-03-12'); return p.y != null ? { m: p.m, d: p.d, y: p.y } : { m: p.m, d: p.d }; },
  bool: s => { const b = bool(s); if (b == null) throw fail('should be yes or no'); return b; },
  list: s => list(s),
  raw: s => String(s).trim(),
};

/* ---------- what each kind of file holds ---------- */
/* a field: key, English title, Arabic title, type, and other names a column may have. need: a new row must have it. */
const F = (key, label, ar, type, more = {}) => ({ key, label, ar, type, also: [], ...more });
const MENU_STATUS = v => { const k = norm(v); if (!k) return null;
  if (/hid|مخفي|مخفى|اخف/.test(k)) return 'hidden'; if (/sold|out|نفد|نفذ|خلص/.test(k)) return 'soldout'; if (/soon|قريب/.test(k)) return 'soon';
  if (/^(on|onthemenu|show|shown|visible|active|available|yes|true|1)$/.test(k) || /منيو|ظاهر|متاح|متوفر/.test(k)) return 'on';
  if (/^(off|switchedoff|no|false|0|inactive)$/.test(k) || /متوقف|موقوف/.test(k)) return 'off';
  if (/offered|متاحه/.test(k)) return 'on';
  return undefined; };
const SERVE = { hot: 'Hot', iced: 'Iced' };

const KINDS = [
  { id: 'menu', perm: 'menu', log: 'menu', title: 'Menu items and prices', ar: 'أصناف المنيو والأسعار',
    desc: 'Change prices, names, Arabic names and descriptions, add new items and flavours, hide items or mark them sold out. The same columns as Menu → Download CSV.',
    fields: [
      F('section', 'Section', 'القسم', 'text', { max: 40, hint: 'Coffee, Not coffee, Bakehouse or Kitchen. Needed for a new item.' }),
      F('category', 'Category', 'الفئة', 'text', { max: 50, also: ['group', 'menu category', 'category name', 'المجموعة', 'التصنيف'], hint: 'A new category is made when the name is new.' }),
      F('name', 'Item', 'الصنف', 'text', { max: 60, need: true, also: ['name', 'item name', 'product', 'product name', 'اسم الصنف', 'المنتج', 'اسم المنتج', 'الاسم'] }),
      F('ar', 'Arabic', 'بالعربية', 'text', { max: 60, also: ['arabic name', 'name localized', 'name ar', 'name (ar)', 'الاسم بالعربي', 'الاسم العربي', 'عربي'] }),
      F('option', 'Flavour', 'النكهة', 'text', { max: 30, also: ['flavor', 'option', 'variant', 'size', 'الحجم', 'الاختيار'], hint: 'One row for each flavour. Leave it empty for the item itself.' }),
      F('hot', 'Hot (EGP)', 'ساخن', 'money', { also: ['hot', 'hot price', 'سعر الساخن', 'سخن'], hint: 'Without VAT, as on the menu page.' }),
      F('iced', 'Iced (EGP)', 'مثلج', 'money', { also: ['iced', 'cold', 'iced price', 'سعر المثلج', 'ساقع', 'بارد'], hint: 'Without VAT.' }),
      F('price', 'Price (EGP)', 'السعر', 'money', { also: ['price', 'selling price', 'unit price', 'سعر البيع', 'السعر بدون ضريبة'], hint: 'For food, or one price for a drink served hot and iced. Without VAT.' }),
      F('status', 'Status', 'الحالة', 'raw', { also: ['visibility', 'active', 'is active', 'الظهور'], hint: 'On the menu, Hidden, Sold out or Coming soon. For extras: Offered or Switched off.' }),
      F('desc', 'Description', 'الوصف', 'text', { max: 4000, also: ['details', 'description localized', 'التفاصيل'] }),
    ] },
  { id: 'customers', perm: 'customers', log: 'customers', title: 'Customers', ar: 'العملاء',
    desc: 'Names and mobile numbers from another system or a list you kept, with emails, birthdays, tags and notes. A number that is here already gets the new details.',
    fields: [
      F('name', 'Name', 'الاسم', 'text', { max: 60, also: ['customer', 'customer name', 'full name', 'client', 'اسم العميل', 'العميل'], hint: 'Needed for a new customer.' }),
      F('phone', 'Mobile', 'الموبايل', 'raw', { need: true, also: ['phone', 'mobile number', 'phone number', 'telephone', 'tel', 'cell', 'whatsapp', 'رقم الموبايل', 'رقم الهاتف', 'الهاتف', 'التليفون', 'موبايل', 'جوال', 'واتساب'], hint: 'An Egyptian mobile, like 010 1234 5678. +20 is fine.' }),
      F('email', 'Email', 'البريد الإلكتروني', 'text', { max: 120, also: ['e-mail', 'mail', 'email address', 'الايميل', 'ايميل'] }),
      F('birthday', 'Birthday', 'تاريخ الميلاد', 'dm', { also: ['date of birth', 'dob', 'birth date', 'birthdate', 'عيد الميلاد'], hint: 'Like 12 March, or 1990-03-12.' }),
      F('tags', 'Tags', 'الوسوم', 'list', { also: ['tag', 'groups', 'labels', 'segment', 'التاجات'], hint: 'Separated by ; — added to the tags the customer has.' }),
      F('note', 'Note', 'ملاحظة', 'text', { max: 500, also: ['notes', 'comment', 'comments', 'ملاحظات'] }),
      F('blocked', 'Blocked', 'محظور', 'bool', { also: ['block', 'blacklist', 'banned'], hint: 'Yes or no.' }),
    ] },
  { id: 'stock', perm: 'stock', log: 'stock', title: 'Inventory items', ar: 'أصناف المخزون',
    desc: 'What you buy and keep: beans, milk, cups. Its unit, cost, levels and supplier, and what is on the shelf now. The same columns as Inventory → Download CSV.',
    fields: [
      F('name', 'Item', 'الصنف', 'text', { max: 60, need: true, also: ['name', 'ingredient', 'stock item', 'material', 'raw material', 'inventory item', 'اسم الصنف', 'الخامة', 'المادة'] }),
      F('category', 'Category', 'الفئة', 'text', { max: 30, also: ['group', 'type', 'المجموعة', 'التصنيف'] }),
      F('qty', 'On hand', 'المتوفر', 'num', { also: ['quantity', 'qty', 'stock', 'in stock', 'current stock', 'quantity on hand', 'الكمية', 'الرصيد', 'المخزون'], hint: 'In the unit below. For an item that is here, the stock is set to this number.' }),
      F('unit', 'Unit', 'الوحدة', 'text', { max: 16, also: ['storage unit', 'uom', 'unit of measure', 'وحدة التخزين'], hint: 'How you buy and count it: bag, carton, piece.' }),
      F('cost', 'Cost of one unit (EGP)', 'تكلفة الوحدة', 'money', { also: ['cost', 'unit cost', 'cost per unit', 'cost (egp)', 'price', 'التكلفة', 'سعر الشراء'] }),
      F('low', 'Low level', 'الحد الأدنى', 'num', { also: ['minimum', 'min', 'minimum level', 'reorder level', 'alert level'] }),
      F('par', 'Order up to', 'اطلب حتى', 'num', { also: ['par', 'par level', 'maximum', 'max', 'maximum level', 'الحد الأقصى'] }),
      F('supplier', 'Supplier', 'المورد', 'text', { max: 60, also: ['vendor', 'supplier name', 'اسم المورد'], hint: 'A new supplier is added when the name is new.' }),
      F('use', 'Recipes measure in', 'وحدة الوصفات', 'text', { max: 16, also: ['recipe unit', 'ingredient unit', 'وحدة الوصفة'], hint: 'g, ml or piece.' }),
      F('factor', 'One unit is', 'الوحدة الواحدة تساوي', 'raw', { also: ['factor', 'conversion', 'unit size', 'pack size'], hint: 'How many of the recipe unit are in one unit, like 1000 g.' }),
      F('costing', 'Cost follows', 'التكلفة تتبع', 'raw', { also: ['costing', 'costing method'], hint: 'Average of purchases, or The cost you typed.' }),
    ] },
  { id: 'suppliers', perm: 'stock', log: 'stock', title: 'Suppliers', ar: 'الموردون',
    desc: 'The people and companies you buy from.',
    fields: [
      F('name', 'Supplier', 'المورد', 'text', { max: 60, need: true, also: ['name', 'supplier name', 'vendor', 'company', 'اسم المورد', 'الشركة'] }),
      F('contact', 'Contact person', 'المسؤول', 'text', { max: 60, also: ['contact', 'contact name', 'person', 'اسم المسؤول'] }),
      F('phone', 'Phone', 'الهاتف', 'raw', { also: ['mobile', 'phone number', 'telephone', 'الموبايل', 'رقم الهاتف'] }),
      F('note', 'Note', 'ملاحظة', 'text', { max: 200, also: ['notes', 'address', 'ملاحظات', 'العنوان'] }),
    ] },
  { id: 'recipes', perm: 'stock', log: 'stock', title: 'Recipes', ar: 'الوصفات',
    desc: 'What each menu item uses, one ingredient on each row. A menu item in the file gets exactly the recipe in the file.',
    fields: [
      F('item', 'Menu item', 'صنف المنيو', 'text', { max: 60, need: true, also: ['item', 'product', 'product name', 'menu', 'الصنف', 'المنتج'] }),
      F('variant', 'Served', 'التقديم', 'text', { max: 30, also: ['variant', 'hot / iced', 'hot/iced', 'flavour', 'flavor', 'option', 'النكهة', 'ساخن او مثلج'], hint: 'Empty for every way it is served. Hot, Iced, or a flavour: that row changes one ingredient for it only (0 takes it out).' }),
      F('ingredient', 'Ingredient', 'المكوّن', 'text', { max: 60, need: true, also: ['stock item', 'inventory item', 'material', 'raw material', 'الخامة', 'المكون', 'المادة'] }),
      F('qty', 'Quantity', 'الكمية', 'raw', { need: true, also: ['qty', 'amount', 'quantity used', 'المقدار'] }),
      F('unit', 'Unit', 'الوحدة', 'text', { max: 16, also: ['uom', 'measure'], hint: 'Optional: the recipe unit of the ingredient (g, ml). kg and l are turned into g and ml.' }),
    ] },
  { id: 'gifts', perm: 'shifts', log: 'gift', title: 'Gift cards', ar: 'بطاقات الهدايا',
    desc: 'Gift cards from another system, with what is left on them. A code of ours (RG-…) updates that card; any other code is kept in the card’s note and the card gets a new code.',
    fields: [
      F('code', 'Code', 'الكود', 'raw', { also: ['gift card', 'card', 'card code', 'card number', 'number', 'رقم الكارت', 'رقم البطاقة'] }),
      F('amount', 'Amount (EGP)', 'المبلغ', 'money', { also: ['amount', 'value', 'face value', 'original amount', 'initial balance', 'القيمة'], hint: 'What it was sold for, a whole number from 10 to 50,000.' }),
      F('balance', 'Balance (EGP)', 'الرصيد', 'money', { also: ['balance', 'remaining', 'left', 'current balance', 'المتبقي'] }),
      F('to', 'For', 'إلى', 'text', { max: 60, also: ['name', 'customer', 'recipient', 'holder', 'owner', 'باسم', 'العميل'] }),
      F('phone', 'Phone', 'الهاتف', 'raw', { also: ['mobile', 'phone number', 'الموبايل'] }),
      F('expires', 'Last day', 'آخر يوم', 'day', { also: ['expires', 'expiry', 'expiry date', 'expiration', 'valid until', 'end date', 'ينتهي', 'تاريخ الانتهاء'] }),
      F('note', 'Note', 'ملاحظة', 'text', { max: 120, also: ['notes', 'ملاحظات'] }),
      F('status', 'Status', 'الحالة', 'raw', { also: ['active', 'state'], hint: 'On or Switched off.' }),
    ] },
  { id: 'coupons', perm: 'offers', log: 'offers', title: 'Coupons', ar: 'الكوبونات',
    desc: 'Coupon codes customers type at checkout. They take money off the whole order; set limits to items in Offers afterwards. A code that is here already gets the new details.',
    fields: [
      F('code', 'Code', 'الكود', 'raw', { need: true, also: ['coupon', 'coupon code', 'promo code', 'promo', 'voucher', 'كود الخصم', 'الكوبون'] }),
      F('name', 'Name', 'الاسم', 'text', { max: 50, also: ['title', 'description', 'الوصف'], hint: 'Customers see it on their order. The code when empty.' }),
      F('value', 'Discount', 'خصم', 'raw', { also: ['discount value', 'value', 'amount', 'percent', 'percentage', 'off', 'قيمة الخصم', 'الخصم', 'النسبة'], hint: '10% or 50 EGP. Needed for a new coupon.' }),
      F('mode', 'Type', 'النوع', 'raw', { also: ['discount type', 'نوع الخصم'], hint: 'Percent or Amount, when the discount column has only a number.' }),
      F('max', 'Most off (EGP)', 'أقصى خصم', 'money', { also: ['max discount', 'maximum discount', 'cap', 'الحد الأقصى للخصم'] }),
      F('min', 'Smallest order (EGP)', 'أقل طلب', 'money', { also: ['minimum order', 'min order', 'minimum spend', 'الحد الأدنى للطلب'] }),
      F('uses', 'Uses', 'عدد الاستخدامات', 'int', { also: ['max uses', 'usage limit', 'limit', 'total uses'], hint: 'How many times it can be used in all. Empty or 0: no limit.' }),
      F('perPerson', 'Uses per customer', 'لكل عميل', 'int', { also: ['per customer', 'per person', 'limit per customer'] }),
      F('firstOrder', 'First order only', 'أول طلب فقط', 'bool', { also: ['first order', 'new customers only'] }),
      F('combine', 'Works with other offers', 'مع العروض الأخرى', 'bool', { also: ['combine', 'combinable', 'stack'] }),
      F('from', 'First day', 'أول يوم', 'day', { also: ['from', 'start', 'start date', 'starts', 'valid from', 'من'] }),
      F('to', 'Last day', 'آخر يوم', 'day', { also: ['to', 'end', 'end date', 'ends', 'expires', 'valid until', 'إلى', 'الى'] }),
      F('where', 'Where', 'أين', 'raw', { also: ['channel', 'channels', 'القناة'], hint: 'Website, Till or Both.' }),
      F('on', 'Status', 'الحالة', 'raw', { also: ['active', 'enabled'], hint: 'On or Off.' }),
    ] },
  { id: 'pay', perm: 'salaries', log: 'salaries', title: 'Staff pay', ar: 'أجور الفريق',
    desc: 'Each person’s pay: monthly or by the hour, job, start date and how they are paid. The people must be in Team already; they are found by email or name.',
    fields: [
      F('person', 'Person', 'الشخص', 'text', { max: 80, need: true, also: ['name', 'employee', 'staff', 'employee name', 'الاسم', 'الموظف', 'اسم الموظف'] }),
      F('email', 'Email', 'البريد الإلكتروني', 'text', { max: 200, also: ['e-mail', 'mail', 'الايميل'] }),
      F('type', 'Pay', 'نوع الأجر', 'raw', { also: ['pay type', 'salary type', 'paid', 'نوع الراتب'], hint: 'Monthly or By the hour.' }),
      F('amount', 'Rate', 'الأجر', 'money', { also: ['salary', 'monthly salary', 'basic salary', 'hourly rate', 'rate per hour', 'pay rate', 'wage', 'amount', 'المرتب', 'الراتب', 'الراتب الأساسي', 'اجر الساعة'], hint: 'The monthly salary, or the pay for one hour, in EGP.' }),
      F('title', 'Job', 'الوظيفة', 'text', { max: 40, also: ['job title', 'position', 'role', 'title', 'المسمى الوظيفي'] }),
      F('start', 'Started on', 'تاريخ البدء', 'day', { also: ['start', 'start date', 'hire date', 'joined', 'joining date', 'تاريخ التعيين'] }),
      F('method', 'Paid by', 'طريقة الدفع', 'raw', { also: ['payment method', 'pay method'], hint: 'Cash, Bank transfer, InstaPay or Mobile wallet.' }),
      F('account', 'Account', 'رقم الحساب', 'text', { max: 60, also: ['bank account', 'iban', 'account number', 'wallet number', 'الحساب'] }),
      F('insured', 'Insurable wage (EGP)', 'الأجر التأميني', 'money', { also: ['insurable wage', 'insurance salary', 'insured wage'] }),
    ] },
];
const KIND = Object.fromEntries(KINDS.map(k => [k.id, k]));
for (const k of KINDS) for (const f of k.fields) f.names = new Set([f.label, f.ar, f.key, ...f.also].map(norm).concat([f.label, f.ar, ...f.also].map(x => norm(x.replace(/\(.*?\)/g, '')))).filter(Boolean));
const allowed = me => KINDS.filter(k => accounts.can(me, k.perm));

/* ---------- which column is which ---------- */
const fieldOf = (kind, title) => { const a = norm(title), b = norm(String(title).replace(/\(.*?\)/g, '')); return kind.fields.find(f => f.names.has(a)) || kind.fields.find(f => b && f.names.has(b)) || null; };
function autoMap(kind, head) {
  const map = {}, used = new Set();
  head.forEach((t, i) => { const f = t ? fieldOf(kind, t) : null; if (f && !used.has(f.key)) { map[i] = f.key; used.add(f.key); } });
  return map;
}
const score = (kind, head) => { const m = Object.values(autoMap(kind, head)); return m.length + m.filter(k => kind.fields.find(f => f.key === k).need).length * 0.5; };
/* the titles row: the first of the first ten rows that names the most columns */
function guess(rows, kinds, want) {
  let best = { kind: want ? KIND[want] : kinds[0], header: 0, s: -1 };
  for (let r = 0; r < Math.min(10, rows.length); r++) {
    if (rows[r].filter(Boolean).length < 1) continue;
    for (const k of want ? [KIND[want]] : kinds) { const s = score(k, rows[r]); if (s > best.s) best = { kind: k, header: r, s }; }
  }
  if (best.s <= 0) best.header = Math.max(0, rows.findIndex(r => r.some(Boolean)));
  return best;
}

/* ---------- files kept for a while, for the person who sent them ---------- */
const uploads = new Map();
const sweep = () => { const t = Date.now(); for (const [id, u] of uploads) if (t - u.at > 30 * 60 * 1000) uploads.delete(id); };
function upload(me, b) {
  sweep();
  const name = str(b.name, 120) || 'file', data = Buffer.from(String(b.file || ''), 'base64');
  if (data.length > 10 * 1024 * 1024) throw fail('The file is larger than 10 MB. Split it into smaller files.');
  const list = sheets.read(data, name).map(s => ({ name: s.name, rows: s.rows })).filter(s => s.rows.length);
  if (!list.length) throw fail('There is nothing in this file.');
  for (const [id, u] of uploads) if (u.by === me.id) uploads.delete(id);   // one file at a time for each person
  const id = crypto.randomBytes(9).toString('hex');
  uploads.set(id, { id, by: me.id, at: Date.now(), name, sheets: list });
  return id;
}
function mine(me, id) { const u = uploads.get(String(id || '')); if (!u || u.by !== me.id) throw fail('The file is no longer here (files are kept for 30 minutes). Choose it again.'); u.at = Date.now(); return u; }

/* ---------- running the rows ---------- */
/* While a file runs, the parts' writes and log lines are caught: on a check nothing is written; on the import each file is
   written once at the end, and the lines go into one entry of the activity log. */
function sandbox(apply, parts, fn) {
  const w = store.write, l = store.log, files = new Map(); let lines = [];
  store.log = (type, ls) => { lines.push(...ls); };
  store.write = apply ? (f, v) => { files.set(f, v); } : () => {};
  const take = () => { const x = lines; lines = []; return x; };
  try {
    let go = () => fn(take);
    if (!apply) for (const p of parts) { const inner = go; go = () => p.trial(inner); }
    return go();
  } finally {
    store.write = w; store.log = l;
    for (const [f, v] of files) store.write(f, v);
  }
}
/* rows → [{ n, v, bad }]: n is the row number in Excel, v the typed values, bad the cells that could not be read */
function rowsOf(kind, table, header, map) {
  const fields = Object.entries(map).map(([i, key]) => [+i, kind.fields.find(f => f.key === key)]).filter(([i, f]) => f && i >= 0);
  const out = [];
  for (let r = header + 1; r < table.length; r++) {
    const cells = table[r]; if (!cells || !cells.some(Boolean)) continue;
    const v = {}, bad = [];
    for (const [i, f] of fields) {
      const raw = cells[i]; if (raw == null || raw === '') continue;
      try { v[f.key] = TYPE[f.type](raw, f); } catch (e) { bad.push(`${f.label}: “${str(raw, 40)}” ${e.message}`); }
    }
    out.push({ n: r + 1, v, bad });
  }
  return out;
}
const R = (n, act, name, note) => ({ n, act, name: str(name, 80), note: str(note, 400) });
/* the usual loop: each row through fn(v) → { isNew, name, changed }; log lines become what the row changes */
function each(rows, ctx, take, keyOf, fn) {
  const seen = new Map(), out = [];
  for (const row of rows) {
    const key = keyOf(row.v);
    if (row.bad.length) { out.push(R(row.n, 'bad', key || '', row.bad.join('. ') + '.')); continue; }
    if (key && seen.has(key)) { out.push(R(row.n, 'bad', key, `The same as row ${seen.get(key)}. Only the first one is used.`)); continue; }
    if (key) seen.set(key, row.n);
    try {
      const r = fn(row.v, row);
      const lines = take();
      if (r.skip) out.push(R(row.n, 'skip', r.name, r.skip));
      else out.push(R(row.n, r.isNew ? 'new' : r.changed || lines.length ? 'update' : 'same', r.name, lines.join(' · ') || (r.isNew ? 'Added' : r.changed ? 'Details changed' : '')));
    } catch (e) {
      take();
      if (!e.user) console.error('[import] ' + (e.stack || e.message));
      out.push(R(row.n, 'bad', key || '', e.user ? e.message : 'This row could not be imported.'));
    }
  }
  return out;
}
const modeSkip = (ctx, isNew) => ctx.mode === 'new' && !isNew ? 'Already here. Only new ones are imported.' : ctx.mode === 'update' && isNew ? 'Not here yet. Only the ones already here are updated.' : '';
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/* ---------- customers ---------- */
function runCustomers(rows, ctx) {
  const C = M.customers, known = new Map(C.list().map(c => [c.phone, c]));
  return sandbox(ctx.apply, [C], take => each(rows, ctx, take, v => C.phoneOf(v.phone) || str(v.phone, 20), v => {
    const phone = C.phoneOf(v.phone);
    if (!phone) throw fail(v.phone ? `“${str(v.phone, 20)}” is not an Egyptian mobile number (01x xxxx xxxx).` : 'There is no mobile number.');
    const k = known.get(phone), isNew = !k, saved = C.saved(phone) || {}, name = v.name || saved.name || (k ? k.name : '');
    const skip = modeSkip(ctx, isNew); if (skip) return { skip, name: name || phone };
    const tags = [...(saved.tags || [])]; for (const t of v.tags || []) if (!tags.some(x => x.toLowerCase() === t.toLowerCase())) tags.push(t);
    C.saveOne({ quick: true, phone, isNew, name, email: v.email != null ? v.email : saved.email, birthday: v.birthday || saved.birthday || null, tags, note: v.note != null ? v.note : saved.note, blocked: v.blocked != null ? v.blocked : saved.blocked });
    if (isNew) known.set(phone, { phone, name });
    return { isNew, name: `${name || 'Customer'} (${phone})` };
  }));
}

/* ---------- inventory ---------- */
const UNIT = { kg: ['g', 1000], kgs: ['g', 1000], كيلو: ['g', 1000], l: ['ml', 1000], lt: ['ml', 1000], liter: ['ml', 1000], litre: ['ml', 1000], لتر: ['ml', 1000], g: ['g', 1], gm: ['g', 1], gram: ['g', 1], grams: ['g', 1], جرام: ['g', 1], ml: ['ml', 1], مل: ['ml', 1], pc: ['piece', 1], pcs: ['piece', 1], piece: ['piece', 1], pieces: ['piece', 1], قطعة: ['piece', 1] };
function runStock(rows, ctx) {
  const S = M.stock, touched = [];
  const out = sandbox(ctx.apply, [S], take => {
    const res = each(rows, ctx, take, v => norm(v.name), v => {
      const old = S.find(v.name), isNew = !old, skip = modeSkip(ctx, isNew); if (skip) return { skip, name: v.name };
      const before = old ? JSON.stringify(old) : '';
      let use = v.use != null ? str(v.use, 16).toLowerCase() : null, factor = null;
      if (v.factor != null) {
        const m = /^([\d.,]+)\s*(.*)$/.exec(digits(v.factor).trim()); let n = m ? number(m[1]) : NaN;
        if (!(n > 0)) throw fail(`One unit is: “${str(v.factor, 30)}” is not a number like 1000 g.`);
        const w = m[2] ? str(m[2], 16).toLowerCase() : '', conv = UNIT[norm(w)], u2 = use != null ? use : old ? old.use : '';
        if (w && u2 && conv && conv[0] === u2 && norm(w) !== norm(u2)) n *= conv[1];   // 1 kg, when recipes measure in g
        else if (w && !u2) use = w;
        factor = Math.round(n * 1000) / 1000;
      }
      let supplier = old ? old.supplier : '';
      if (v.supplier) { const found = S.suppliers().find(s => norm(s.name) === norm(v.supplier)); supplier = found ? found.id : S.saveSupplier({ name: v.supplier }).id; }
      let costing = old ? old.costing : 'average';
      if (v.costing != null) { const c = norm(v.costing); costing = /fix|typ|ثابت|كتبت|يدوي/.test(c) ? 'fixed' : /aver|avg|متوسط/.test(c) ? 'average' : null; if (!costing) throw fail('Cost follows: write Average of purchases, or The cost you typed.'); }
      const unit = v.unit != null ? str(v.unit, 16).toLowerCase() : old ? old.unit : '';
      const x = { id: old ? old.id : '', name: v.name, category: v.category != null ? v.category : old ? old.category : '', unit, use: use != null ? use : old ? old.use : '',
        factor: factor != null ? factor : old ? old.factor : '', cost: v.cost != null ? v.cost : old ? old.cost : 0, costing, low: v.low != null ? v.low : old ? old.low : 0, par: v.par != null ? v.par : old ? old.par : 0, supplier, qty: isNew && v.qty != null ? v.qty : '' };
      if (x.use && x.unit && x.use === x.unit) x.factor = 1;
      const it = S.saveItem(x, ctx.me.name);
      if (!isNew && v.qty != null && Math.abs(v.qty - it.qty) > 0.0005) { S.adjust({ item: it.id, mode: 'set', qty: v.qty, reason: 'Imported from a file' }, ctx.me.name); touched.push(it.id); }
      return { isNew, name: it.name, changed: !isNew && before !== JSON.stringify(it) };
    });
    S.save();
    return res;
  });
  if (ctx.apply && touched.length) S.ranOut(touched);
  return out;
}
function runSuppliers(rows, ctx) {
  const S = M.stock;
  return sandbox(ctx.apply, [S], take => {
    const res = each(rows, ctx, take, v => norm(v.name), v => {
      const old = S.suppliers().find(s => norm(s.name) === norm(v.name)), isNew = !old, skip = modeSkip(ctx, isNew); if (skip) return { skip, name: v.name };
      const before = old ? JSON.stringify(old) : '';
      const s = S.saveSupplier({ id: old ? old.id : '', name: old && norm(old.name) === norm(v.name) && v.name.toLowerCase() === old.name.toLowerCase() ? old.name : v.name,
        contact: v.contact != null ? v.contact : old ? old.contact : '', phone: v.phone != null ? v.phone : old ? old.phone : '', note: v.note != null ? v.note : old ? old.note : '' });
      return { isNew, name: s.name, changed: !isNew && before !== JSON.stringify(s) };
    });
    S.save();
    return res;
  });
}

/* ---------- recipes: the rows of one menu item together ---------- */
const menuFind = name => { const k = norm(name); if (!k) return null; for (const r of store.items()) if (norm(r.it.name) === k || (r.it.ar && norm(r.it.ar) === k)) return { kind: 'item', it: r.it }; for (const x of store.extras()) if (norm(x.name) === k || (x.ar && norm(x.ar) === k)) return { kind: 'extra', it: x }; return null; };
const VARIANT_HOT = /^(hot|ساخن|سخن|حار)$/, VARIANT_ICED = /^(iced|ice|cold|مثلج|ساقع|بارد)$/, VARIANT_ALL = /^(all|base|any|everything|both|كل|الكل|الاساس|اساسي)$/;
function runRecipes(rows, ctx) {
  const S = M.stock;
  return sandbox(ctx.apply, [S], take => {
    const groups = new Map(), out = [];
    for (const row of rows) {
      const m = row.v.item ? menuFind(row.v.item) : null, key = m ? m.kind + ':' + m.it.id : 'x:' + norm(row.v.item);
      if (!groups.has(key)) groups.set(key, { m, rows: [] });
      groups.get(key).rows.push(row);
    }
    for (const { m, rows: list } of groups.values()) {
      const name = m ? m.it.name : str(list[0].v.item, 60), problems = [], lines = { base: [], temp: {}, opt: {} };
      for (const row of list) {
        const v = row.v, p = msg => problems.push([row.n, msg]);
        if (row.bad.length) { p(row.bad.join('. ') + '.'); continue; }
        if (!m) { p(v.item ? `“${str(v.item, 60)}” is not on the menu. Check the name, or add it to the menu first.` : 'There is no menu item.'); continue; }
        const ing = v.ingredient ? S.find(v.ingredient) : null;
        if (!ing) { p(v.ingredient ? `“${str(v.ingredient, 60)}” is not in Inventory. Import the inventory items first.` : 'There is no ingredient.'); continue; }
        if (v.qty == null) { p('There is no quantity.'); continue; }
        const q = /^([\d.,]+)\s*(.*)$/.exec(digits(v.qty).trim()), qty = q ? number(q[1]) : NaN;
        if (!(qty >= 0) || qty > 100000) { p(`Quantity: “${str(v.qty, 30)}” is not a number.`); continue; }
        let n = qty; const u = (q && q[2]) || v.unit || '';
        if (u) {
          const k = norm(u), conv = UNIT[k];
          if (norm(ing.use) === k || (conv && conv[0] === ing.use && conv[1] === 1)) n = qty;
          else if (conv && conv[0] === ing.use) n = qty * conv[1];
          else if (norm(ing.unit) === k) n = qty * ing.factor;
          else { p(`${ing.name} is measured in ${ing.use} in recipes, not in “${str(u, 16)}”.`); continue; }
        }
        n = Math.round(n * 1000) / 1000;
        const vr = norm(v.variant || '');
        let list2 = lines.base;
        if (!vr || VARIANT_ALL.test(vr)) list2 = lines.base;
        else if (m.kind === 'extra') { p('An extra has one recipe: leave Served empty.'); continue; }
        else if (VARIANT_HOT.test(vr) || VARIANT_ICED.test(vr)) {
          const t = VARIANT_HOT.test(vr) ? 'hot' : 'iced';
          if (!(m.it.serve || []).includes(t)) { p(`${m.it.name} is not served ${t}.`); continue; }
          list2 = lines.temp[t] = lines.temp[t] || [];
        } else {
          const o = (m.it.options || []).find(o => norm(o[0]) === vr);
          if (!o) { p(`${m.it.name} has no flavour called “${str(v.variant, 30)}”.`); continue; }
          list2 = lines.opt[o[0]] = lines.opt[o[0]] || [];
        }
        if (list2.some(r => r.item === ing.id)) { p(`${ing.name} is on another row of this recipe already.`); continue; }
        list2.push({ item: ing.id, qty: n });
      }
      if (problems.length) {
        const first = problems[0][0], bad = new Map(problems);
        for (const row of list) out.push(R(row.n, 'bad', name, bad.get(row.n) || `Row ${first} of this recipe has a problem, so the recipe is left as it is.`));
        continue;
      }
      const book = m.kind === 'extra' ? S.recipes().extras : S.recipes().items, before = book[m.it.id] ? JSON.stringify(book[m.it.id]) : '', isNew = !before;
      const skip = modeSkip(ctx, isNew);
      if (skip) { for (const row of list) out.push(R(row.n, 'skip', name, skip)); continue; }
      try {
        S.saveRecipe(m.kind === 'extra' ? { kind: 'extra', id: m.it.id, base: lines.base } : { kind: 'item', id: m.it.id, base: lines.base, temp: lines.temp, opt: lines.opt });
        const said = take(), after = book[m.it.id], now = after ? JSON.stringify(after) : '';
        const act = isNew ? 'new' : now !== before ? 'update' : 'same';
        list.forEach((row, i) => out.push(R(row.n, act, name, i ? `Part of the recipe of ${name}` : (act === 'same' ? '' : said.join(' · ')))));
      } catch (e) { take(); for (const row of list) out.push(R(row.n, 'bad', name, e.user ? e.message : 'This recipe could not be saved.')); }
    }
    S.save();
    return out.sort((a, b) => a.n - b.n);
  });
}

/* ---------- gift cards and coupons ---------- */
function runGifts(rows, ctx) {
  const G = M.gifts;
  return sandbox(ctx.apply, [G], take => each(rows, ctx, take, v => v.code ? norm(v.code) : '', v => {
    const old = v.code ? G.lookup(v.code) : null, isNew = !old, skip = modeSkip(ctx, isNew); if (skip) return { skip, name: v.code || v.to || '' };
    const st = v.status != null ? MENU_STATUS(v.status) : null;
    if (st === undefined) throw fail('Status: write On or Switched off.');
    const r = G.importOne({ ...v, off: st === 'off' || st === 'hidden' ? true : st === 'on' ? false : null }, ctx.me.name);
    return { isNew, name: r.code + (v.to ? ' · ' + v.to : '') };
  }));
}
function runCoupons(rows, ctx) {
  const O = M.offers;
  return sandbox(ctx.apply, [O], take => each(rows, ctx, take, v => String(v.code || '').toUpperCase().replace(/[^A-Z0-9]/g, ''), v => {
    const code = String(v.code || '').toUpperCase().replace(/[^A-Z0-9]/g, ''), old = O.all().find(r => r.kind === 'coupon' && r.code === code), isNew = !old;
    const skip = modeSkip(ctx, isNew); if (skip) return { skip, name: code };
    const x = { code };
    for (const k of ['name', 'max', 'min', 'uses', 'perPerson', 'firstOrder', 'combine', 'from', 'to']) if (v[k] != null) x[k] = v[k];
    if (v.value != null) {
      const n = number(v.value); if (!(n > 0)) throw fail(`Discount: “${str(v.value, 20)}” is not 10% or 50 EGP.`);
      x.value = n; if (/%/.test(v.value)) x.mode = 'percent'; else if (/egp|le|ج|جنيه|pound|\$/i.test(v.value)) x.mode = 'amount';
    }
    if (v.mode != null && !x.mode) { const t = norm(v.mode); x.mode = /perc|pct|نسب|٪/.test(t) || v.mode.includes('%') ? 'percent' : /amount|fixed|egp|cash|value|مبلغ|قيمه|ثابت|جنيه/.test(t) ? 'amount' : null; if (!x.mode) throw fail('Type: write Percent or Amount.'); }
    if (isNew && x.value == null) throw fail('Write the discount, like 10% or 50 EGP.');
    if (v.where != null) { const t = norm(v.where); x.channels = /both|all|كل|الاثنين|الاتنين/.test(t) ? ['online', 'till'] : /web|site|online|موقع|اونلاين/.test(t) ? ['online'] : /till|pos|store|shop|كاشير|المحل/.test(t) ? ['till'] : null; if (!x.channels) throw fail('Where: write Website, Till or Both.'); }
    if (v.on != null) { const st = MENU_STATUS(v.on); if (st !== 'on' && st !== 'off' && st !== 'hidden') throw fail('Status: write On or Off.'); x.on = st === 'on'; }
    O.importCoupon(x);
    return { isNew, name: code };
  }));
}

/* ---------- staff pay ---------- */
const METHOD = v => { const t = norm(v); return /cash|كاش|نقد/.test(t) ? 'cash' : /insta|انستا/.test(t) ? 'instapay' : /wallet|vodafone|محفظ|فودافون|اورنج|اتصالات/.test(t) ? 'wallet' : /bank|transfer|بنك|تحويل/.test(t) ? 'bank' : null; };
function runPay(rows, ctx) {
  const P = M.salaries, people = P.people().filter(p => !p.off).map(p => { const u = accounts.byId(p.id); return { ...p, email: u ? String(u.email || '').toLowerCase() : '' }; });
  return sandbox(ctx.apply, [P], take => each(rows, ctx, take, v => (v.email || '').toLowerCase() || norm(v.person), v => {
    let who = v.email ? people.find(p => p.email && p.email === v.email.toLowerCase()) : null;
    if (!who) { const k = norm(v.person), hits = people.filter(p => norm(p.name) === k); if (hits.length > 1) throw fail(`There are ${hits.length} people called ${v.person} in Team. Add an Email column to tell them apart.`); who = hits[0]; }
    if (!who) throw fail(`No one called ${str(v.person || v.email, 60)} is in Team. Add them in Team first.`);
    const old = P.profiles()[who.id], isNew = !old, skip = modeSkip(ctx, isNew); if (skip) return { skip, name: who.name };
    let type = old ? old.type : null;
    if (v.type != null) { const t = norm(v.type); type = /hour|ساع/.test(t) ? 'hourly' : /month|شهر/.test(t) ? 'monthly' : null; if (!type) throw fail('Pay: write Monthly or By the hour.'); }
    if (!type) throw fail('Pay: write Monthly or By the hour.');
    let method = old ? old.method : 'cash'; if (v.method != null) { method = METHOD(v.method); if (!method) throw fail('Paid by: write Cash, Bank transfer, InstaPay or Mobile wallet.'); }
    const x = { ...(old || {}), uid: who.id, type, method };
    if (v.amount != null) { if (type === 'hourly') x.hour = v.amount; else x.monthly = v.amount; }
    else if (old && old.type !== type) throw fail('The pay type changed: write the new salary or rate too.');
    for (const k of ['title', 'start', 'account', 'insured']) if (v[k] != null) x[k] = v[k];
    const was = old ? JSON.stringify({ ...old, by: 0, at: 0 }) : '';
    P.saveProfile(x, ctx.me);
    const now = P.profiles()[who.id];
    return { isNew, name: who.name, changed: !isNew && was !== JSON.stringify({ ...now, by: 0, at: 0 }) };
  }));
}

/* ---------- the menu: worked on a copy of the whole menu, published once ---------- */
const sectionOf = (menu, s) => { const k = norm(s); return k ? menu.sections.find(x => norm(x.id) === k || norm(x.title) === k || (x.ar && norm(x.ar) === k)) || null : null; };
const isExtras = v => /^(extras?|addons?|addon|اضافات|الاضافات|اضافه)$/.test(norm(v.section || ''));
const single = p => p == null ? null : typeof p === 'object' ? (p.hot != null && p.iced != null && p.hot !== p.iced ? null : p.hot != null ? p.hot : p.iced) : p;
function runMenu(rows, ctx) {
  let menu = JSON.parse(JSON.stringify(store.menu()));
  const out = [], opts = ctx.opts || {}, info = new Map();   // info: the mark put on each item a row changed → what to say about it
  const places = () => { const m = []; menu.sections.forEach(s => s.groups.forEach(g => g.items.forEach(it => m.push({ it, s, g })))); return m; };
  const groups = new Map();
  for (const row of rows) {
    const k = isExtras(row.v) ? 'x:' + norm(row.v.name) : 'i:' + norm(row.v.name) + '|' + norm(row.v.category || '');
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(row);
  }
  let mark = 0;
  for (const list of groups.values()) {
    const first = list[0], v0 = first.v, name = str(v0.name, 60), snap = JSON.stringify(menu);
    const badRow = list.find(r => r.bad.length);
    if (!name || badRow) { list.forEach(r => out.push(R(r.n, 'bad', name, r.bad.length ? r.bad.join('. ') + '.' : !name ? 'There is no item name.' : `Row ${badRow.n} of ${name} has a problem, so ${name} is left as it is.`))); continue; }
    try {
      if (isExtras(v0)) { out.push(extraRow(menu, list, ctx, places)); continue; }
      const k = norm(name), hits = places().filter(h => norm(h.it.name) === k || (h.it.ar && norm(h.it.ar) === k));
      const hit = hits.length > 1 && v0.category ? hits.find(h => norm(h.g.title) === norm(v0.category) || (h.g.ar && norm(h.g.ar) === norm(v0.category))) || hits[0] : hits[0];
      const isNew = !hit, skip = modeSkip(ctx, isNew);
      if (skip) { list.forEach(r => out.push(R(r.n, 'skip', name, skip))); continue; }
      const notes = [];
      let sec = v0.section ? sectionOf(menu, v0.section) : null;
      if (v0.section && !sec) throw fail(`Section: “${str(v0.section, 40)}” is not one of ${menu.sections.map(s => s.title).join(', ')}.`);
      if (isNew && !sec && opts.section) sec = sectionOf(menu, opts.section);
      if (isNew && !sec) throw fail(`A new item needs its Section: ${menu.sections.map(s => s.title).join(', ')}.`);
      let grp = null;
      if (v0.category) {
        const inSec = sec || hit.s, k2 = norm(v0.category);
        grp = inSec.groups.find(g => norm(g.title) === k2 || (g.ar && norm(g.ar) === k2));
        if (!grp) { if (inSec.groups.length >= 30) throw fail(`${inSec.title} has 30 categories already.`); grp = { id: '', title: str(v0.category, 50), ar: '', items: [] }; inSec.groups.push(grp); notes.push(`New category ${grp.title} in ${inSec.title}`); }
      } else if (isNew) { grp = sec.groups[0]; if (!grp) throw fail(`Write the Category of ${name}.`); }
      else if (sec && sec !== hit.s) throw fail(`To move ${name} to ${sec.title}, write its Category too.`);
      let it;
      if (isNew) {
        if (grp.items.length >= 80) throw fail(`The category ${grp.title} has 80 items already.`);
        it = { id: '', name, ar: '', desc: '' }; if (opts.hideNew !== false) it.hidden = true;
        grp.items.push(it);
      } else {
        it = hit.it;
        if (grp && grp !== hit.g) { if (grp.items.length >= 80) throw fail(`The category ${grp.title} has 80 items already.`); hit.g.items.splice(hit.g.items.indexOf(it), 1); grp.items.push(it); }
      }
      const priceRows = list.filter(r => !r.v.option), flavourRows = list.filter(r => r.v.option);
      if (priceRows.length > 1) throw fail(`${name} is in the file more than once without a flavour (rows ${priceRows.map(r => r.n).join(', ')}).`);
      const vt = (priceRows[0] || first).v;
      if (vt.ar != null) it.ar = vt.ar;
      if (vt.desc != null) it.desc = str(vt.desc, 240);
      /* Hot / Iced for a drink, Price for everything else (or one price for a drink served both ways) */
      const setPrices = v => {
        const drink = (it.serve && it.serve.length) || v.hot != null || v.iced != null;
        if (!drink) { if (v.price != null) it.price = v.price; return; }
        const serve = new Set(it.serve || []), cur = it.price == null ? {} : typeof it.price === 'object' ? { ...it.price } : Object.fromEntries([...serve].map(t => [t, it.price]));
        if (v.hot != null) { serve.add('hot'); cur.hot = v.hot; }
        if (v.iced != null) { serve.add('iced'); cur.iced = v.iced; }
        if (v.price != null && v.hot == null && v.iced == null) for (const t of serve) cur[t] = v.price;
        const added = [...serve].filter(t => !(it.serve || []).includes(t)); if (!isNew && added.length) notes.push(`Now served ${added.join(' and ')} too`);
        it.serve = ['hot', 'iced'].filter(t => serve.has(t));
        it.price = it.serve.length === 1 ? cur[it.serve[0]] : { hot: cur.hot, iced: cur.iced };
      };
      if (priceRows.length) setPrices(vt);
      /* one row for each flavour; a flavour's price that is the item's own price is not kept on the flavour */
      if (flavourRows.length) {
        it.options = it.options ? it.options.map(o => [...o]) : [];
        const seen = new Set();
        for (const r of flavourRows) {
          const label = str(r.v.option, 30), k3 = norm(label), v = r.v;
          if (seen.has(k3)) throw fail(`The flavour ${label} is in the file twice.`); seen.add(k3);
          let o = it.options.find(x => norm(x[0]) === k3);
          if (!o) { if (it.options.length >= 12) throw fail(`${name} has 12 flavours already.`); o = [label, null]; it.options.push(o); notes.push(`New flavour ${label}`); }
          if (v.hot != null && v.iced != null && v.hot !== v.iced) { setPrices(v); o.length = 2; continue; }
          const p = v.price != null ? v.price : v.hot != null ? v.hot : v.iced; if (p == null) continue;
          /* an item whose flavours all have their own price (Croissant) has no price of its own: the new one gets its own too */
          if (it.price == null && !it.options.some(x => x !== o && x[2] != null)) setPrices(v);
          if (it.price != null && single(it.price) === p) o.length = 2; else o[2] = p;
        }
        if (!it.options.length) delete it.options;
      }
      if (vt.status != null) {
        const st = MENU_STATUS(vt.status); if (st === undefined || st === 'off') throw fail('Status: write On the menu, Hidden, Sold out or Coming soon.');
        delete it.hidden; delete it.soldOut; it.tags = (it.tags || []).filter(t => t !== 'soon');
        if (st === 'hidden') it.hidden = true; else if (st === 'soldout') it.soldOut = true; else if (st === 'soon') it.tags.push('soon');
        if (!it.tags.length) delete it.tags;
      }
      if (it.price == null && !(it.options || []).some(o => o[2] != null)) throw fail(isNew ? `${name} needs a price: Hot and Iced for a drink, or Price.` : `${name} has no price.`);
      it.__mark = ++mark; info.set(mark, { isNew, rows: list, notes, was: isNew ? null : hit.it.id });
    } catch (e) {
      if (!e.user) console.error('[import] ' + (e.stack || e.message));
      menu = JSON.parse(snap);   // this item is left as it was; the others go on
      list.forEach(r => out.push(R(r.n, 'bad', name, e.user ? e.message : 'This row could not be imported.')));
    }
  }
  /* the whole menu, cleaned like the Publish button does it; then what each marked item became */
  let next;
  try { next = store.normalize(menu); } catch (e) { throw fail('The menu would not be valid: ' + e.message); }
  const cur = new Map(store.items().map(r => [r.it.id, r]));
  menu.sections.forEach((s, si) => s.groups.forEach((g, gi) => g.items.forEach((raw, ii) => {
    const t = raw.__mark && info.get(raw.__mark); if (!t) return;
    const ng = next.sections[si].groups[gi], now = ng.items[ii], was = t.isNew ? null : cur.get(t.was);
    const lines = was ? store.diff({ sections: [{ groups: [{ title: was.group.title, items: [was.it] }] }], extras: [] }, { sections: [{ groups: [{ title: ng.title, items: [now] }] }], extras: [] }).filter(l => !/^(Categories changed|Order of items changed|Section text edited)$/.test(l)) : [];
    const act = t.isNew ? 'new' : lines.length || t.notes.length ? 'update' : 'same';
    const note = t.isNew ? [`Added to ${ng.title}${now.hidden ? ', hidden until you show it' : ''}: ${store.priceText(now)}`, ...t.notes] : [...lines, ...t.notes];
    t.rows.forEach((r, i) => out.push(R(r.n, act, now.name, i ? `Part of ${now.name}` : note.join(' · '))));
  })));
  out.sort((a, b) => a.n - b.n);
  if (ctx.apply && out.some(r => r.act === 'new' || r.act === 'update')) {
    store.as(ctx.me.name);
    store.saveMenu(next, store.rev());
    if (M.published) M.published();
  }
  return out;
}
function extraRow(menu, list, ctx, places) {
  const first = list[0], v0 = first.v, name = str(v0.name, 60);
  if (list.length > 1) throw fail(`The extra ${name} is in the file more than once (rows ${list.map(r => r.n).join(', ')}).`);
  const x = (menu.extras || []).find(e => norm(e.name) === norm(name) || (e.ar && norm(e.ar) === norm(name))), isNew = !x, skip = modeSkip(ctx, isNew);
  if (skip) return R(first.n, 'skip', name, skip);
  const was = x ? JSON.stringify(x) : '', e = x || { id: '', name, ar: '', price: null, groups: [], items: [] }, notes = [];
  if (v0.ar != null) e.ar = v0.ar;
  const p = v0.price != null ? v0.price : v0.hot != null ? v0.hot : v0.iced; if (p != null) e.price = p;
  if (e.price == null) throw fail(`The extra ${name} needs a price. Write 0 if it is free.`);
  if (v0.status != null) { const st = MENU_STATUS(v0.status); if (st === undefined) throw fail('Status: write Offered or Switched off.'); if (st === 'off' || st === 'hidden' || st === 'soldout') e.off = true; else delete e.off; }
  if (v0.desc != null) {
    const w = /^(offered with|متاحة مع|متاح مع)\s*:?\s*(.*)$/i.exec(v0.desc), nothing = /^(not offered with anything|غير متاحة مع أي شيء)/i.test(v0.desc);
    if (w || nothing) {
      const all = places(), ids = [], missing = [];
      for (const n of w ? list2(w[2]) : []) { const h = all.find(h => norm(h.it.name) === norm(n) || (h.it.ar && norm(h.it.ar) === norm(n))); if (h) ids.push(h.it.id); else missing.push(n); }
      const now = all.filter(h => e.groups.includes(h.g.id) || e.items.includes(h.it.id)).map(h => h.it.id).sort();
      if (JSON.stringify(now) !== JSON.stringify([...ids].sort())) { e.groups = []; e.items = ids; }
      if (missing.length) notes.push(`Not on the menu, left out: ${missing.join(', ')}`);
    }
  }
  if (isNew) { if ((menu.extras || []).length >= 40) throw fail('The menu has 40 extras already.'); (menu.extras = menu.extras || []).push(e); if (!e.items.length && !e.groups.length) notes.push('Choose what it comes with in Menu → Extras'); }
  const changed = !isNew && was !== JSON.stringify(e);
  return R(first.n, isNew ? 'new' : changed ? 'update' : 'same', name, [isNew ? `Added the extra ${name} (+${e.price})` : changed ? 'Changed' : '', ...notes].filter(Boolean).join(' · '));
}
const list2 = s => String(s).split(/[;,،]+/).map(x => str(x, 60)).filter(Boolean);

const RUN = { menu: runMenu, customers: runCustomers, stock: runStock, suppliers: runSuppliers, recipes: runRecipes, gifts: runGifts, coupons: runCoupons, pay: runPay };

/* ---------- what is here now, in the columns of the file (for "Download what you have") ---------- */
function current(kind) {
  const k = kind.id;
  if (k === 'menu') {
    const rows = [];
    for (const { it, section, group } of store.items()) (it.options || [null]).forEach((o, i) => {
      const drink = !!(it.serve && it.serve.length), p = t => store.unitPrice(it, t, o ? i : -1);
      rows.push([section.title, group.title, it.name, it.ar, o ? o[0] : '', drink && it.serve.includes('hot') ? p('hot') : '', drink && it.serve.includes('iced') ? p('iced') : '', drink ? '' : p(null),
        it.hidden ? 'Hidden' : it.soldOut ? 'Sold out' : (it.tags || []).includes('soon') ? 'Coming soon' : 'On the menu', it.desc]);
    });
    for (const x of store.extras()) {
      const names = store.items().filter(({ it, group }) => store.extraFits(x, it, group)).map(({ it }) => it.name);
      rows.push(['Extras', '', x.name, x.ar, '', '', '', x.price, x.off ? 'Switched off' : 'Offered', names.length ? 'Offered with: ' + names.join(', ') : 'Not offered with anything']);
    }
    return rows;
  }
  if (k === 'customers') return M.customers.list().map(c => [c.name, c.phone.replace(/^(\d{3})(\d{4})(\d{4})$/, '$1 $2 $3'), c.email || '', c.birthday ? (c.birthday.y ? isoOf(c.birthday) : `${c.birthday.d} ${MONTHS_EN[c.birthday.m - 1]}`) : '', (c.tags || []).join('; '), c.note || '', c.blocked ? 'Yes' : '']);
  if (k === 'stock') return M.stock.items().map(i => [i.name, i.category, i.qty, i.unit, i.cost, i.low || '', i.par || '', i.supplierName, i.use, `${i.factor} ${i.use}`, i.costing === 'fixed' ? 'The cost you typed' : 'Average of purchases']);
  if (k === 'suppliers') return M.stock.suppliers().map(s => [s.name, s.contact || '', s.phone || '', s.note || '']);
  if (k === 'recipes') {
    const rows = [], R2 = M.stock.recipes(), name = id => { const i = M.stock.itemById(id); return i ? [i.name, i.use] : null; };
    const add = (item, variant, list) => (list || []).forEach(r => { const n = name(r.item); if (n) rows.push([item, variant, n[0], r.qty, n[1]]); });
    for (const { it } of store.items()) { const x = R2.items[it.id]; if (!x) continue; add(it.name, '', x.base); for (const t of Object.keys(x.temp || {})) add(it.name, SERVE[t] || t, x.temp[t]); for (const o of Object.keys(x.opt || {})) add(it.name, o, x.opt[o]); }
    for (const e of store.extras()) add(e.name, '', R2.extras[e.id]);
    return rows;
  }
  if (k === 'gifts') return M.gifts.all().map(c => [M.gifts.view(c).code, c.amount, c.balance, c.to, c.phone, c.expires, c.note, c.off ? 'Switched off' : 'On']);
  if (k === 'coupons') return M.offers.all().filter(r => r.kind === 'coupon').map(r => [r.code, r.name, r.mode === 'amount' ? r.value + ' EGP' : r.value + '%', r.mode === 'amount' ? 'Amount' : 'Percent', r.max || '', r.min || '', r.uses || '', r.perPerson || '', r.firstOrder ? 'Yes' : 'No', r.combine ? 'Yes' : 'No', r.from || '', r.to || '',
    !r.channels || !r.channels.length || r.channels.length === 2 ? 'Both' : r.channels[0] === 'till' ? 'Till' : 'Website', r.on ? 'On' : 'Off']);
  if (k === 'pay') {
    const P = M.salaries, prof = P.profiles();
    return P.people().filter(p => !p.off && prof[p.id]).map(p => { const x = prof[p.id], u = accounts.byId(p.id); return [p.name, u ? u.email : '', x.type === 'hourly' ? 'By the hour' : 'Monthly', x.type === 'hourly' ? x.hour : x.monthly, x.title || '', x.start || '', P.METHODS[x.method] || 'Cash', x.account || '', x.insured || '']; });
  }
  return [];
}
const counts = { menu: () => store.items().length, customers: () => M.customers.count(), stock: () => M.stock.items().length, suppliers: () => M.stock.suppliers().length, recipes: () => Object.keys(M.stock.recipes().items).length + Object.keys(M.stock.recipes().extras).length,
  gifts: () => M.gifts.all().length, coupons: () => M.offers.all().filter(r => r.kind === 'coupon').length, pay: () => Object.keys(M.salaries.profiles()).length };

function template(ctx, kind, format, withData, ar) {
  const head = kind.fields.map(f => ar ? f.ar : f.label), rows = withData ? current(kind) : [];
  const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo' }).format(new Date());
  const file = `refill-${kind.id}-${withData ? day : 'template'}`;
  if (format === 'csv') return ctx.csv(file + '.csv', [head, ...rows]);
  const help = [[ar ? 'العمود' : 'Column', ar ? 'ما يُكتب فيه' : 'What to write', ar ? 'مطلوب' : 'Needed'],
    ...kind.fields.map(f => [ar ? f.ar : f.label, f.hint || '', f.need ? (ar ? 'نعم' : 'Yes') : '']), [],
    [ar ? 'الخلية الفارغة تترك القيمة الحالية كما هي.' : 'An empty cell leaves what is there as it is.'],
    [ar ? 'لا يتم حذف أي شيء عند الاستيراد.' : 'Nothing is ever deleted by an import.']];
  const buf = sheets.xlsx([{ name: ar ? kind.ar : kind.title, rows: [head, ...rows] }, { name: ar ? 'طريقة الملء' : 'How to fill', rows: help }], { rtl: ar });
  ctx.res.writeHead(200, { 'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'Content-Disposition': `attachment; filename="${file}.xlsx"`, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
  ctx.res.end(buf);
}

/* ---------- /admin → Import ---------- */
const kindView = (k, ctx) => ({ id: k.id, title: k.title, desc: k.desc, has: (() => { try { return counts[k.id](); } catch (e) { return 0; } })(),
  fields: k.fields.map(f => ({ key: f.key, label: f.label, ar: f.ar, need: !!f.need, hint: f.hint || '' })) });
function describe(u, kinds, b) {
  const si = Math.max(0, Math.min(u.sheets.length - 1, b.sheet | 0)), table = u.sheets[si].rows;
  const want = b.kind && kinds.some(k => k.id === b.kind) ? b.kind : null;
  const g = guess(table, kinds, want);
  const header = Number.isInteger(b.header) && b.header >= 0 && b.header < Math.min(10, table.length) ? b.header : g.header;
  const kind = g.kind, head = table[header] || [];
  let map = b.map && typeof b.map === 'object' ? Object.fromEntries(Object.entries(b.map).filter(([i, key]) => +i >= 0 && +i < head.length && kind.fields.some(f => f.key === key))) : null;
  if (!map || b.remap) map = autoMap(kind, head);
  const data = table.slice(header + 1).filter(r => r.some(Boolean));
  return { si, table, header, kind, map, file: { id: u.id, name: u.name, sheets: u.sheets.map(s => ({ name: s.name, rows: s.rows.length })), sheet: si, header, kind: kind.id, guessed: !want, map,
    titles: table.slice(0, 10).map(r => r.filter(Boolean).slice(0, 4).join(' · ').slice(0, 80)),
    cols: head.map((t, i) => ({ i, title: t, sample: data.slice(0, 3).map(r => r[i] || '').filter(Boolean) })).filter(c => c.title || c.sample.length), rows: data.length } };
}
const admin = {
  perm: '*', limit: 15 * 1024 * 1024,
  get(ctx) {
    const kinds = allowed(ctx.me);
    if (!kinds.length) throw Object.assign(fail('Your account cannot import anything. Ask an owner.'), { status: 403 });
    const q = ctx.url.searchParams, t = q.get('template');
    if (t) { const k = kinds.find(x => x.id === t); if (!k) throw fail('That cannot be imported here.'); return template(ctx, k, q.get('format') === 'csv' ? 'csv' : 'xlsx', q.get('data') === '1', q.get('lang') === 'ar'); }
    return { kinds: kinds.map(k => kindView(k, ctx)), max: sheets.MAX_ROWS, sections: store.menu().sections.map(s => ({ id: s.id, title: s.title })) };
  },
  post(ctx, b) {
    const kinds = allowed(ctx.me);
    if (!kinds.length) throw Object.assign(fail('Your account cannot import anything. Ask an owner.'), { status: 403 });
    if (b.file != null) { const id = upload(ctx.me, b); b = { id, remap: true }; }
    if (b.forget) { uploads.delete(String(b.forget)); return { ok: true }; }
    const u = mine(ctx.me, b.id), d = describe(u, kinds, b);
    const ctxRun = { apply: !!b.apply, mode: ['new', 'update'].includes(b.mode) ? b.mode : 'both', me: ctx.me, opts: { section: str(b.opts && b.opts.section, 40), hideNew: !(b.opts && b.opts.hideNew === false) } };
    const need = d.kind.fields.filter(f => f.need && !Object.values(d.map).includes(f.key));
    if (b.apply && need.length) throw fail(`Choose the column for ${need.map(f => f.label).join(' and ')}.`);
    let results = [];
    if (!need.length && d.file.rows) {
      if (d.file.rows > sheets.MAX_ROWS) throw fail(`This sheet has more than ${sheets.MAX_ROWS.toLocaleString('en-US')} rows. Split it into smaller files.`);
      results = RUN[d.kind.id](rowsOf(d.kind, d.table, d.header, d.map), ctxRun);
    }
    const count = { new: 0, update: 0, same: 0, skip: 0, bad: 0 }; results.forEach(r => { count[r.act] = (count[r.act] || 0) + 1; });
    if (b.apply) {
      if (count.new + count.update) {
        store.as(ctx.me.name);
        store.log(d.kind.log, [`Imported ${d.kind.title.toLowerCase()} from ${u.name}: ${count.new} new, ${count.update} changed${count.bad ? `, ${count.bad} left out` : ''}`]);
      }
      uploads.delete(u.id);
    }
    return { file: d.file, need: need.map(f => f.key), results, count, applied: !!b.apply };
  },
};

module.exports = { connect, admin, KINDS, _test: { dateParts, number, norm, autoMap, guess, rowsOf, uploads } };
