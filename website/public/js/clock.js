/* REFILL · /clock: clock in and out with a fingerprint (or Face ID), only at the café.
   The fingerprint stays in the phone: the phone signs with a passkey once its owner is verified, and attendance.js checks
   the signature. The position comes from the phone's GPS; the server measures the distance and decides. */
(function () {
  'use strict';
  const $ = (s, el) => (el || document).querySelector(s), $$ = (s, el) => [...(el || document).querySelectorAll(s)];
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const store = { get: k => { try { return localStorage.getItem(k); } catch (e) { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* private mode */ } } };

  /* ---------- words ---------- */
  const W = {
    en: {
      'signin.title': 'Clock in', 'signin.lede': 'Sign in once with your REFILL account. This phone remembers you.', email: 'Email', password: 'Password', 'signin.go': 'Sign in',
      'hi.m': 'Good morning, {n}', 'hi.a': 'Good afternoon, {n}', 'hi.e': 'Good evening, {n}',
      'st.out': 'Not clocked in', 'st.in': 'On shift since {t} · {d}', 'st.stale': 'Your last clock-in was never closed. Ask a manager to fix it.',
      'setup.title': 'Set up your fingerprint', 'setup.text': 'Once, on your own phone. After that you clock in with your fingerprint or face, only at the café.',
      'setup.s1': 'Press the button below.', 'setup.s2': 'Your phone asks for your fingerprint or face. Use it.', 'setup.s3': 'A manager approves the phone, once.', 'setup.go': 'Use my fingerprint',
      'setup.done': 'Done. You can clock in now.', 'setup.waiting': 'Done. A manager approves this phone once, then you can clock in.', 'setup.dup': 'This phone is already set up for you.',
      'wait.title': 'Waiting for a manager\'s OK', 'wait.text': 'Your phone is set up. A manager approves it once in Attendance → Phones, then you can clock in. This page checks by itself.',
      'nogo.title': 'This browser cannot use your fingerprint', 'nogo.text': 'Open this page in Safari on iPhone, or Chrome on Android, and make sure a fingerprint or Face ID is set up in the phone\'s settings.',
      'where.look': 'Finding where you are…', 'where.in': 'You are at REFILL', 'where.out': '{d} from REFILL', 'where.weak': 'Your position is not sure enough',
      'where.s': 'Within {r} m · position ±{a} m', 'where.sOut': 'Clocking in works within {r} m of the café.', 'where.sWeak': 'Sure to ±{a} m; it needs ±{x} m. Step near a window or the door.',
      'where.denied': 'Location is off for this page', 'where.deniedS': 'Allow location for this site in the phone\'s settings, then reload.', 'where.fail': 'Your position could not be found', 'where.retry': 'Try again',
      'where.noplace': 'Clocking in is not ready yet', 'where.noplaceS': 'A manager sets where the café is in Attendance → Setup.', 'where.offS': 'Clocking in is switched off for now.',
      'go.in': 'Clock in', 'go.out': 'Clock out', 'go.wait': 'Waiting for a manager to approve your phone.', 'go.far': 'Clocking in and out works only at the café.', 'go.hint': 'Touch, then use your fingerprint or face.', 'go.busy': 'Checking…',
      cancel: 'The fingerprint check was cancelled.', notHere: 'This phone is not set up for you yet. Open the menu: “Set up this phone too”.',
      'done.in': 'Clocked in · {t}', 'done.inP': '{d} from the café. Have a great shift!', 'done.out': 'Clocked out · {t}', 'done.outP': 'You worked {d} today. Thank you!',
      ok: 'OK', today: 'Today', 'tl.in': 'Clocked in', 'tl.out': 'Clocked out', 'tl.manual': 'added by {b}',
      'fact.week': 'This week', 'fact.next': 'Next shift', 'fact.none': 'Not planned', 'fact.today': 'Today', 'fact.tomorrow': 'Tomorrow',
      phones: 'Phones set up for you', 'phones.add': 'Set up this phone too', 'phones.remove': 'Remove', 'phones.waiting': 'Waiting for OK', 'phones.used': 'Last used {t}', 'phones.never': 'Not used yet', 'phones.none': 'None yet.',
      signout: 'Sign out', close: 'Close', m: '{n} m', km: '{n} km', h: '{h} h {m} min', min: '{m} min', noconn: 'No connection. Check the internet and try again.',
      'role.owner': 'Owner', 'role.manager': 'Manager', 'role.staff': 'Staff', 'role.accountant': 'Accountant', 'role.custom': 'Team',
      'slips.open': 'My payslips', 'slips.lede': 'Each month once it is approved. Tap a month to see how it adds up.', 'slips.none': 'No payslips yet. They show here once a month is approved.',
      'slips.net': 'Net pay', 'slips.paid': 'Paid {d}', 'slips.topay': 'Approved, not paid yet', 'slips.earn': 'Earnings', 'slips.ded': 'Deductions', 'slips.gross': 'Total earnings', 'slips.less': 'Total deductions',
      'slips.adv': 'Advance still owed', 'slips.advof': '{left} EGP of {amount} · {i} EGP a month', 'egp': '{n} EGP', 'slips.hours': '{h} h worked',
      'l.base.monthly': 'Monthly salary', 'l.base.hourly': 'Hours worked', 'l.overtime': 'Overtime', 'l.bonus': 'Bonus', 'l.penalty': 'Deduction', 'l.absence': 'Absent days', 'l.late': 'Late and left early', 'l.advance': 'Advance paid back', 'l.insurance': 'Social insurance',
      'n.days': '{n} days', 'n.hours': '{n} h', 'n.min': '{n} min',
      'pay.cash': 'cash', 'pay.bank': 'bank transfer', 'pay.instapay': 'InstaPay', 'pay.wallet': 'mobile wallet',
    },
    ar: {
      'signin.title': 'تسجيل الحضور', 'signin.lede': 'سجّل الدخول مرة واحدة بحساب REFILL الخاص بك، وسيتذكرك هذا الهاتف.', email: 'البريد الإلكتروني', password: 'كلمة المرور', 'signin.go': 'تسجيل الدخول',
      'hi.m': 'صباح الخير يا {n}', 'hi.a': 'أهلاً يا {n}', 'hi.e': 'مساء الخير يا {n}',
      'st.out': 'لم تسجّل حضورك بعد', 'st.in': 'في الوردية منذ {t} · {d}', 'st.stale': 'آخر تسجيل حضور لم يُغلق. اطلب من المدير تصحيحه.',
      'setup.title': 'فعّل بصمتك', 'setup.text': 'مرة واحدة فقط على هاتفك الشخصي. بعدها تسجّل حضورك ببصمتك أو بوجهك، من داخل الكافيه فقط.',
      'setup.s1': 'اضغط الزر بالأسفل.', 'setup.s2': 'سيطلب هاتفك بصمتك أو وجهك. استخدمها.', 'setup.s3': 'يوافق المدير على الهاتف مرة واحدة.', 'setup.go': 'استخدم بصمتي',
      'setup.done': 'تم. يمكنك تسجيل الحضور الآن.', 'setup.waiting': 'تم. يوافق المدير على هذا الهاتف مرة واحدة، وبعدها يمكنك تسجيل الحضور.', 'setup.dup': 'هذا الهاتف مفعّل لك بالفعل.',
      'wait.title': 'في انتظار موافقة المدير', 'wait.text': 'تم تفعيل هاتفك. يوافق عليه المدير مرة واحدة من صفحة الحضور ← الهواتف، وبعدها يمكنك تسجيل الحضور. هذه الصفحة تتحقق تلقائياً.',
      'nogo.title': 'هذا المتصفح لا يدعم البصمة', 'nogo.text': 'افتح هذه الصفحة في Safari على iPhone أو Chrome على Android، وتأكد من إعداد البصمة أو Face ID في إعدادات الهاتف.',
      'where.look': 'جارٍ تحديد موقعك…', 'where.in': 'أنت في REFILL', 'where.out': 'على بُعد {d} من REFILL', 'where.weak': 'موقعك غير دقيق بما يكفي',
      'where.s': 'داخل نطاق {r} م · الدقة ±{a} م', 'where.sOut': 'تسجيل الحضور متاح فقط في نطاق {r} م من الكافيه.', 'where.sWeak': 'الدقة ±{a} م والمطلوب ±{x} م. اقترب من نافذة أو من الباب.',
      'where.denied': 'الموقع مغلق لهذه الصفحة', 'where.deniedS': 'اسمح بالموقع لهذا الموقع من إعدادات الهاتف، ثم أعد تحميل الصفحة.', 'where.fail': 'تعذّر تحديد موقعك', 'where.retry': 'حاول مرة أخرى',
      'where.noplace': 'تسجيل الحضور غير جاهز بعد', 'where.noplaceS': 'يحدد المدير مكان الكافيه من صفحة الحضور ← الإعداد.', 'where.offS': 'تسجيل الحضور متوقف حالياً.',
      'go.in': 'تسجيل حضور', 'go.out': 'تسجيل انصراف', 'go.wait': 'في انتظار موافقة المدير على هاتفك.', 'go.far': 'الحضور والانصراف من داخل الكافيه فقط.', 'go.hint': 'اضغط ثم استخدم بصمتك أو وجهك.', 'go.busy': 'جارٍ التحقق…',
      cancel: 'تم إلغاء التحقق بالبصمة.', notHere: 'هذا الهاتف غير مفعّل لك بعد. افتح القائمة واختر «فعّل هذا الهاتف أيضاً».',
      'done.in': 'تم تسجيل الحضور · {t}', 'done.inP': 'على بُعد {d} من الكافيه. وردية موفقة!', 'done.out': 'تم تسجيل الانصراف · {t}', 'done.outP': 'عملت {d} اليوم. شكراً لك!',
      ok: 'حسناً', today: 'اليوم', 'tl.in': 'حضور', 'tl.out': 'انصراف', 'tl.manual': 'أضافه {b}',
      'fact.week': 'هذا الأسبوع', 'fact.next': 'الوردية القادمة', 'fact.none': 'غير محددة', 'fact.today': 'اليوم', 'fact.tomorrow': 'غداً',
      phones: 'الهواتف المفعّلة لك', 'phones.add': 'فعّل هذا الهاتف أيضاً', 'phones.remove': 'إزالة', 'phones.waiting': 'في انتظار الموافقة', 'phones.used': 'آخر استخدام {t}', 'phones.never': 'لم يُستخدم بعد', 'phones.none': 'لا يوجد بعد.',
      signout: 'تسجيل الخروج', close: 'إغلاق', m: '{n} م', km: '{n} كم', h: '{h} س {m} د', min: '{m} د', noconn: 'لا يوجد اتصال. تحقق من الإنترنت وحاول مرة أخرى.',
      'role.owner': 'مالك', 'role.manager': 'مدير', 'role.staff': 'فريق العمل', 'role.accountant': 'محاسب', 'role.custom': 'فريق العمل',
      'slips.open': 'قسائم راتبي', 'slips.lede': 'كل شهر بعد اعتماده. اضغط على الشهر لترى تفاصيله.', 'slips.none': 'لا توجد قسائم بعد. تظهر هنا بعد اعتماد الشهر.',
      'slips.net': 'صافي الراتب', 'slips.paid': 'صُرف {d}', 'slips.topay': 'معتمد، لم يُصرف بعد', 'slips.earn': 'المستحقات', 'slips.ded': 'الخصومات', 'slips.gross': 'إجمالي المستحقات', 'slips.less': 'إجمالي الخصومات',
      'slips.adv': 'سلفة متبقية', 'slips.advof': 'متبقٍ {left} ج.م من {amount} · {i} ج.م شهرياً', 'egp': '{n} ج.م', 'slips.hours': '{h} ساعة عمل',
      'l.base.monthly': 'الراتب الشهري', 'l.base.hourly': 'ساعات العمل', 'l.overtime': 'ساعات إضافية', 'l.bonus': 'مكافأة', 'l.penalty': 'خصم', 'l.absence': 'أيام الغياب', 'l.late': 'التأخير والانصراف المبكر', 'l.advance': 'قسط سلفة', 'l.insurance': 'التأمينات الاجتماعية',
      'n.days': '{n} يوم', 'n.hours': '{n} ساعة', 'n.min': '{n} دقيقة',
      'pay.cash': 'نقداً', 'pay.bank': 'تحويل بنكي', 'pay.instapay': 'إنستاباي', 'pay.wallet': 'محفظة إلكترونية',
    },
  };
  let lang = store.get('refill-lang') === 'ar' ? 'ar' : 'en';
  const t = (k, v) => String((W[lang][k] != null ? W[lang][k] : W.en[k]) || k).replace(/\{(\w+)\}/g, (a, x) => v && v[x] != null ? v[x] : a);
  const loc = () => lang === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB';
  const clockFmt = o => new Intl.DateTimeFormat(loc(), { timeZone: 'Africa/Cairo', hourCycle: 'h23', ...o });
  const at = iso => clockFmt({ hour: '2-digit', minute: '2-digit' }).format(new Date(iso));
  const dist = m => m >= 1000 ? t('km', { n: (m / 1000).toFixed(m >= 10000 ? 0 : 1) }) : t('m', { n: Math.round(m) });
  const dur = min => { min = Math.max(0, Math.round(min)); return min >= 60 ? t('h', { h: Math.floor(min / 60), m: min % 60 }) : t('min', { m: min }); };
  function words() {
    document.documentElement.lang = lang; document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
    $('.js-lang').textContent = lang === 'ar' ? 'EN' : 'ع'; $('.js-lang').setAttribute('aria-label', lang === 'ar' ? 'English' : 'العربية');
    $$('[data-t]').forEach(el => { el.textContent = t(el.dataset.t); });
  }

  /* ---------- small helpers ---------- */
  let toastT;
  function toast(msg, bad) { const el = $('.js-toast'); el.textContent = msg; el.classList.toggle('is-bad', !!bad); el.classList.add('is-on'); clearTimeout(toastT); toastT = setTimeout(() => el.classList.remove('is-on'), bad ? 5200 : 3000); }
  async function api(path, data) {
    let r;
    try { r = await fetch('/api/admin/' + path, data === undefined ? { cache: 'no-store' } : { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Refill-Admin': '1' }, body: JSON.stringify(data) }); }
    catch (e) { throw new Error(t('noconn')); }
    let j = null; try { j = await r.json(); } catch (e) { /* not JSON */ }
    if (r.status === 401) { gate(); throw Object.assign(new Error(j && j.error || 'Please sign in again.'), { status: 401 }); }
    if (!r.ok) throw Object.assign(new Error((j && j.error) || 'That did not work. Please try again.'), { status: r.status });
    return j;
  }
  const toBuf = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)), c => c.charCodeAt(0)).buffer;
  const b64u = buf => { let s = ''; for (const b of new Uint8Array(buf)) s += String.fromCharCode(b); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
  const R = 6371008.8, rad = Math.PI / 180;
  function metres(a, b, c, d) { const x = Math.sin((c - a) * rad / 2) ** 2 + Math.cos(a * rad) * Math.cos(c * rad) * Math.sin((d - b) * rad / 2) ** 2; return 2 * R * Math.asin(Math.min(1, Math.sqrt(x))); }
  const bearing = (a, b, c, d) => Math.atan2(Math.sin((d - b) * rad) * Math.cos(c * rad), Math.cos(a * rad) * Math.sin(c * rad) - Math.sin(a * rad) * Math.cos(c * rad) * Math.cos((d - b) * rad));

  /* ---------- state ---------- */
  let D = null, fix = null, geoErr = null, watch = null, canBio = null, busy = false, opts = null, regOpts = null;
  const mineOk = () => D && D.phones.some(p => p.ok);
  function gate(msg) { $('.js-app').hidden = true; $('.js-menu').hidden = true; $('.js-gate').hidden = false; if (msg) $('.js-gate-lede').textContent = msg; stopGeo(); }

  /* ---------- the position ---------- */
  function startGeo() {
    if (watch != null || !navigator.geolocation) { if (!navigator.geolocation) { geoErr = 2; paintWhere(); } return; }
    watch = navigator.geolocation.watchPosition(p => { fix = { lat: p.coords.latitude, lng: p.coords.longitude, acc: p.coords.accuracy, at: p.timestamp, got: Date.now() }; geoErr = null; paintWhere(); },
      e => { geoErr = e.code; if (e.code === 1) fix = null; paintWhere(); }, { enableHighAccuracy: true, maximumAge: 0, timeout: 25000 });
  }
  function stopGeo() { if (watch != null && navigator.geolocation) navigator.geolocation.clearWatch(watch); watch = null; }
  function freshFix() {
    if (fix && Date.now() - fix.got < 20000) return Promise.resolve(fix);
    return new Promise((res, rej) => navigator.geolocation.getCurrentPosition(p => { fix = { lat: p.coords.latitude, lng: p.coords.longitude, acc: p.coords.accuracy, at: p.timestamp, got: Date.now() }; res(fix); },
      e => fix && Date.now() - fix.got < 100000 ? res(fix) : rej(new Error(e.code === 1 ? t('where.deniedS') : t('where.fail'))), { enableHighAccuracy: true, maximumAge: 0, timeout: 12000 }));
  }
  function judge() {
    if (!D || !D.place || !fix) return null;
    const d = metres(D.place.lat, D.place.lng, fix.lat, fix.lng);
    return { d, acc: fix.acc, inside: d <= D.place.radius && fix.acc <= D.place.accuracy, near: d <= D.place.radius, b: bearing(D.place.lat, D.place.lng, fix.lat, fix.lng) };
  }

  /* ---------- painting ---------- */
  function paint() {
    if (!D) return;
    words();
    const h = +clockFmt({ hour: '2-digit' }).format(new Date()), first = D.me.name.split(' ')[0];
    $('.js-hi').textContent = t(h < 12 ? 'hi.m' : h < 17 ? 'hi.a' : 'hi.e', { n: first });
    $('.js-initials').textContent = D.me.name.split(' ').map(x => x[0]).join('').slice(0, 2).toUpperCase();
    tick();
    const st = D.state;
    $('.js-status').innerHTML = st.in ? `<span class="pill pill--in js-since">${esc(t('st.in', { t: at(st.since), d: dur((Date.now() - Date.parse(st.since)) / 60000) }))}</span>`
      : st.stale ? `<span class="pill pill--warn">${esc(t('st.stale'))}</span>` : `<span class="pill">${esc(t('st.out'))}</span>`;
    const noBio = canBio === false, none = !D.phones.length;
    $('.js-nogo').hidden = !noBio || !none;
    $('.js-setup').hidden = noBio || !none;
    $('.js-wait').hidden = none || mineOk();
    const live = !none && mineOk();
    $('.js-where').hidden = !live && !(none && D.place); $('.js-gowrap').hidden = !live;
    if (D.place && (live || none)) startGeo();
    paintWhere();
    const tl = D.today;
    $('.js-today').hidden = !tl.length;
    $('.js-tl').innerHTML = tl.map(p => `<li class="is-${p.kind}"><span><b>${esc(t('tl.' + p.kind))}</b>${p.manual ? `<small> · ${esc(t('tl.manual', { b: p.by }))}</small>` : p.dist != null ? `<small> · ${esc(dist(p.dist))}</small>` : ''}</span><time>${esc(at(p.at))}</time></li>`).join('');
    const nx = D.next, dayName = d => d === D.now.slice(0, 10) ? t('fact.today') : '';
    let next = t('fact.none'), nsub = '';
    if (nx) {
      const today = clockFmt({ year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date()).reduce((o, p) => (o[p.type] = p.value, o), {});
      const td = `${today.year}-${today.month}-${today.day}`, tmr = new Date(td + 'T12:00:00Z'); tmr.setUTCDate(tmr.getUTCDate() + 1);
      next = `${nx.from}–${nx.to}`; nsub = nx.day === td ? t('fact.today') : nx.day === tmr.toISOString().slice(0, 10) ? t('fact.tomorrow') : new Intl.DateTimeFormat(loc(), { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'short' }).format(new Date(nx.day + 'T12:00:00Z'));
    }
    void dayName;
    $('.js-facts').innerHTML = `<div class="fact"><span>${esc(t('fact.week'))}</span><b>${esc(dur(D.week.minutes))}</b></div><div class="fact"><span>${esc(t('fact.next'))}</span><b dir="ltr">${esc(next)}</b>${nsub ? `<small>${esc(nsub)}</small>` : ''}</div>`;
  }
  function paintWhere() {
    if (!D) return;
    const w = $('.js-where'), h = $('.js-where-h'), s = $('.js-where-s'), go = $('.js-go'), why = $('.js-go-why'), dot = $('.js-dot');
    w.className = 'where js-where'; if (w.hidden === undefined) return;
    const kind = D.state.in ? 'out' : 'in';
    $('.js-go-t').textContent = busy ? t('go.busy') : t('go.' + kind); go.classList.toggle('is-out', kind === 'out');
    let ok = false, reason = '';
    if (!D.place || !D.on) { h.textContent = t('where.noplace'); s.textContent = D.on ? t('where.noplaceS') : t('where.offS'); reason = h.textContent; dot.style.transform = ''; }
    else if (geoErr === 1) { w.classList.add('is-out'); h.textContent = t('where.denied'); s.textContent = t('where.deniedS'); reason = t('go.far'); }
    else if (!fix) {
      if (geoErr) { w.classList.add('is-weak'); h.textContent = t('where.fail'); s.innerHTML = `<button type="button" class="js-retry">${esc(t('where.retry'))}</button>`; }
      else { w.classList.add('is-look'); h.textContent = t('where.look'); s.textContent = ''; }
      reason = '';
    } else {
      const j = judge(), off = Math.min(1, j.d / (D.place.radius * 2.4)) * 24;
      dot.style.transform = `translate(${Math.sin(j.b) * off}px, ${-Math.cos(j.b) * off}px)`;
      if (j.inside) { w.classList.add('is-in'); h.textContent = t('where.in'); s.textContent = t('where.s', { r: D.place.radius, a: Math.round(j.acc) }); ok = true; }
      else if (j.near) { w.classList.add('is-weak'); h.textContent = t('where.weak'); s.textContent = t('where.sWeak', { a: Math.round(j.acc), x: D.place.accuracy }); reason = s.textContent; }
      else { w.classList.add('is-out'); h.textContent = t('where.out', { d: dist(j.d) }); s.textContent = t('where.sOut', { r: D.place.radius }); reason = t('go.far'); }
    }
    if (!mineOk()) { ok = false; reason = t('go.wait'); }
    go.disabled = !ok || busy; go.classList.toggle('is-busy', busy);
    if (!why.dataset.err) { why.textContent = ok ? t('go.hint') : reason; why.classList.remove('is-bad'); }
    if (ok && !opts) prefetch();
  }
  function tick() {
    const now = new Date();
    $('.js-time').textContent = clockFmt({ hour: '2-digit', minute: '2-digit' }).format(now);
    $('.js-sec').textContent = clockFmt({ second: '2-digit' }).format(now).padStart(2, '0');
    $('.js-date').textContent = new Intl.DateTimeFormat(loc(), { timeZone: 'Africa/Cairo', weekday: 'long', day: 'numeric', month: 'long' }).format(now);
    const s = $('.js-since'); if (s && D && D.state.in) s.textContent = t('st.in', { t: at(D.state.since), d: dur((now - Date.parse(D.state.since)) / 60000) });
  }

  /* ---------- the passkey: options fetched ahead, so the tap goes straight to the fingerprint (Safari wants that) ---------- */
  async function prefetch() {
    if (!mineOk()) return;
    try { const o = await api('clock', { action: 'options' }); opts = { o, at: Date.now() }; } catch (e) { opts = null; }
  }
  setInterval(() => { if (opts && Date.now() - opts.at > 90000) { opts = null; if (!busy && D && mineOk()) prefetch(); } }, 15000);
  async function prefetchReg() { try { const o = await api('clock', { action: 'reg-options' }); regOpts = { o, at: Date.now() }; } catch (e) { regOpts = null; } }

  function err(where, msg) { const el = where; el.textContent = msg; el.hidden = false; el.dataset.err = '1'; el.classList.add('is-bad'); setTimeout(() => { delete el.dataset.err; if (el.classList.contains('go__why')) paintWhere(); }, 6000); }
  async function go() {
    if (busy || !D) return;
    const kind = D.state.in ? 'out' : 'in', why = $('.js-go-why'); delete why.dataset.err;
    busy = true; paintWhere();
    try {
      const o = opts && Date.now() - opts.at < 100000 ? opts.o : await api('clock', { action: 'options' }); opts = null;
      const pk = o.publicKey;
      let cred;
      try { cred = await navigator.credentials.get({ publicKey: { ...pk, challenge: toBuf(pk.challenge), allowCredentials: pk.allowCredentials.map(c => ({ ...c, id: toBuf(c.id) })) } }); }
      catch (e) { throw new Error(e && e.name === 'NotAllowedError' ? (store.get('refill-clock-cred') ? t('cancel') : t('notHere')) : (e && e.message) || t('cancel')); }
      if (!cred) throw new Error(t('cancel'));
      const f = await freshFix();
      const r = await api('clock', { action: 'punch', kind, loc: { lat: f.lat, lng: f.lng, acc: f.acc, at: f.at, now: Date.now() },
        cred: { id: cred.id, rawId: b64u(cred.rawId), type: cred.type, response: { clientDataJSON: b64u(cred.response.clientDataJSON), authenticatorData: b64u(cred.response.authenticatorData), signature: b64u(cred.response.signature), userHandle: cred.response.userHandle ? b64u(cred.response.userHandle) : null } } });
      D = r; busy = false; paint(); done(r.punch);
    } catch (e) {
      busy = false; paintWhere();
      if (e.status !== 401) err(why, e.message);
    } finally { busy = false; paintWhere(); }
  }
  function done(p) {
    try { navigator.vibrate && navigator.vibrate([20, 40, 30]); } catch (e) { /* no vibration */ }
    const el = $('.js-done'); el.classList.toggle('is-out', p.kind === 'out');
    let worked = 0, open = null;
    for (const x of D.today) { if (x.kind === 'in') open = x; else if (open) { worked += (Date.parse(x.at) - Date.parse(open.at)) / 60000; open = null; } }
    $('.js-done-h').textContent = t('done.' + p.kind, { t: at(p.at) });
    $('.js-done-p').textContent = p.kind === 'in' ? t('done.inP', { d: dist(p.dist || 0) }) : t('done.outP', { d: dur(worked) });
    el.hidden = false; $('.js-done-x').focus();
  }
  async function register(btn) {
    const e1 = $('.js-setup-err'); e1.hidden = true;
    if (btn) btn.disabled = true;
    try {
      const o = regOpts && Date.now() - regOpts.at < 100000 ? regOpts.o : await api('clock', { action: 'reg-options' }); regOpts = null;
      const pk = o.publicKey;
      let cred;
      try { cred = await navigator.credentials.create({ publicKey: { ...pk, challenge: toBuf(pk.challenge), user: { ...pk.user, id: toBuf(pk.user.id) }, excludeCredentials: pk.excludeCredentials.map(c => ({ ...c, id: toBuf(c.id) })) } }); }
      catch (e) { throw new Error(e && e.name === 'InvalidStateError' ? t('setup.dup') : e && e.name === 'NotAllowedError' ? t('cancel') : (e && e.message) || t('cancel')); }
      const r = await api('clock', { action: 'register', cred: { id: cred.id, rawId: b64u(cred.rawId), type: cred.type, response: { clientDataJSON: b64u(cred.response.clientDataJSON), attestationObject: b64u(cred.response.attestationObject) } } });
      store.set('refill-clock-cred', r.made.id); D = r; closeSheet(); paint(); toast(r.made.ok ? t('setup.done') : t('setup.waiting'));
    } catch (e) { if (e.status !== 401) { if (!$('.js-setup').hidden) { e1.textContent = e.message; e1.hidden = false; } else toast(e.message, true); } prefetchReg(); }
    finally { if (btn) btn.disabled = false; }
  }

  /* ---------- the menu ---------- */
  function openSheet() {
    $('.js-sheet-name').textContent = D.me.name; $('.js-sheet-role').textContent = t('role.' + D.me.role);
    $('.js-phones').innerHTML = D.phones.length ? D.phones.map(p => `<li><span><b>${esc(p.device)}</b><small>${esc(p.ok ? (p.lastUsedAt ? t('phones.used', { t: new Intl.DateTimeFormat(loc(), { timeZone: 'Africa/Cairo', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(p.lastUsedAt)) }) : t('phones.never')) : t('phones.waiting'))}</small></span><button type="button" data-forget="${esc(p.id)}">${esc(t('phones.remove'))}</button></li>`).join('') : `<li>${esc(t('phones.none'))}</li>`;
    $('.js-addphone').hidden = canBio === false || D.phones.length >= 3;
    $('.js-sheet').hidden = false; if (!regOpts) prefetchReg();
  }
  const closeSheet = () => { $('.js-sheet').hidden = true; };

  /* ---------- my payslips (approved months only) ---------- */
  let SL = null;
  const money = n => (Math.round((n || 0) * 100) / 100).toLocaleString('en-US', { maximumFractionDigits: 2 });
  const monthName = m => new Intl.DateTimeFormat(loc(), { timeZone: 'UTC', month: 'long', year: 'numeric' }).format(new Date(m + '-15T12:00:00Z'));
  const lineName = (l, s) => l.k === 'allowance' ? l.label : t(l.k === 'base' ? 'l.base.' + s.type : 'l.' + l.k);
  const lineNote = l => {
    if (l.k === 'bonus' || l.k === 'penalty') return l.note || '';
    if (lang === 'en') return l.note || '';
    if (l.k === 'absence') return t('n.days', { n: l.qty });
    if (l.k === 'late') return t('n.min', { n: l.qty });
    if ((l.k === 'base' || l.k === 'overtime') && l.qty != null) return t('n.hours', { n: Math.round(l.qty / 6) / 10 });
    return '';
  };
  function paintSlips() {
    const box = $('.js-slips-list'); if (!SL) { box.innerHTML = '<p class="slips__none">…</p>'; return; }
    const lines = (list, s, sign) => list.map(l => { const n = lineNote(l); return `<li><span>${esc(lineName(l, s))}${n ? `<small>${esc(n)}</small>` : ''}</span><b class="num">${sign}${money(l.amount)}</b></li>`; }).join('');
    box.innerHTML = (SL.advances.length ? SL.advances.map(a => `<p class="slips__adv"><b>${esc(t('slips.adv'))}</b>${esc(t('slips.advof', { left: money(a.left), amount: money(a.amount), i: money(a.instalment) }))}</p>`).join('') : '')
      + (SL.slips.length ? SL.slips.map((s, i) => `<details class="slip"${i === 0 ? ' open' : ''}><summary><span><b>${esc(monthName(s.month))}</b><small>${esc(s.paid ? t('slips.paid', { d: new Intl.DateTimeFormat(loc(), { timeZone: 'UTC', day: 'numeric', month: 'short' }).format(new Date(s.paid.day + 'T12:00:00Z')) }) + ' · ' + t('pay.' + s.paid.method) : t('slips.topay'))}</small></span><em class="num">${esc(t('egp', { n: money(s.net) }))}</em></summary>
        <p class="slip__h">${esc(t('slips.hours', { h: Math.round(s.info.minutes / 6) / 10 }))}</p>
        <h3>${esc(t('slips.earn'))}</h3><ul>${lines(s.earnings, s, '')}<li class="slip__sum"><span>${esc(t('slips.gross'))}</span><b class="num">${money(s.gross)}</b></li></ul>
        ${s.deductions.length ? `<h3>${esc(t('slips.ded'))}</h3><ul>${lines(s.deductions, s, '−')}<li class="slip__sum"><span>${esc(t('slips.less'))}</span><b class="num">−${money(s.less)}</b></li></ul>` : ''}
        <p class="slip__net"><span>${esc(t('slips.net'))}</span><b class="num">${esc(t('egp', { n: money(s.net) }))}</b></p></details>`).join('')
      : `<p class="slips__none">${esc(t('slips.none'))}</p>`);
  }
  async function openSlips() {
    closeSheet(); $('.js-slips').hidden = false; paintSlips();
    try { SL = await api('payslips'); paintSlips(); } catch (e) { if (e.status !== 401) toast(e.message, true); }
  }
  const closeSlips = () => { $('.js-slips').hidden = true; };

  /* ---------- start ---------- */
  async function load() {
    try { D = await api('clock'); } catch (e) { if (e.status !== 401) toast(e.message, true); return; }
    $('.js-gate').hidden = true; $('.js-app').hidden = false; $('.js-menu').hidden = false;
    paint(); if (!D.phones.length && canBio !== false) prefetchReg();
  }
  async function boot() {
    words();
    if (window.PublicKeyCredential && navigator.credentials && PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable) {
      try { canBio = await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable(); } catch (e) { canBio = false; }
    } else canBio = false;
    let s; try { s = await (await fetch('/api/admin/session', { cache: 'no-store' })).json(); } catch (e) { return gate(t('noconn')); }
    if (!s.signedIn) return gate();
    load();
  }

  $('.js-lang').onclick = () => { lang = lang === 'ar' ? 'en' : 'ar'; store.set('refill-lang', lang); words(); paint(); if (!$('.js-slips').hidden) paintSlips(); };
  $('.js-login').addEventListener('submit', async e => {
    e.preventDefault(); const f = e.currentTarget, er = $('.js-gate-err'), b = $('button[type=submit]', f); er.hidden = true; b.disabled = true;
    try {
      const r = await fetch('/api/admin/login', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Refill-Admin': '1' }, body: JSON.stringify({ email: f.email.value, password: f.password.value, keep: true }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || 'That did not work.');
      if (j.user && j.user.mustChange) throw new Error('Choose your own password first in the admin panel (/admin), then come back.');
      f.password.value = ''; await load();
    } catch (x) { er.textContent = x.message === 'Failed to fetch' ? t('noconn') : x.message; er.hidden = false; } finally { b.disabled = false; }
  });
  $('.js-go').onclick = go;
  $('.js-register').onclick = e => register(e.currentTarget);
  $('.js-done-x').onclick = () => { $('.js-done').hidden = true; };
  $('.js-menu').onclick = openSheet;
  $$('.js-sheet-x').forEach(b => { b.onclick = closeSheet; });
  $('.js-addphone').onclick = e => register(e.currentTarget);
  $('.js-slips-open').onclick = openSlips;
  $$('.js-slips-x').forEach(b => { b.onclick = closeSlips; });
  $('.js-out').onclick = async () => { try { await api('logout', {}); } catch (e) { /* signed out anyway */ } closeSheet(); D = null; gate(); };
  $('.js-phones').onclick = async e => {
    const b = e.target.closest('[data-forget]'); if (!b) return;
    try { D = await api('clock', { action: 'forget', id: b.dataset.forget }); if (store.get('refill-clock-cred') === b.dataset.forget) store.set('refill-clock-cred', ''); paint(); openSheet(); } catch (x) { toast(x.message, true); }
  };
  document.addEventListener('click', e => { if (e.target.closest('.js-retry')) { geoErr = null; stopGeo(); startGeo(); paintWhere(); } });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') { closeSheet(); closeSlips(); $('.js-done').hidden = true; } });
  document.addEventListener('visibilitychange', () => { if (document.hidden) stopGeo(); else if (D) { load(); } });
  setInterval(tick, 1000);
  setInterval(() => { if (D && !document.hidden && !busy) api('clock').then(x => { const was = mineOk(); D = x; if (!was && mineOk()) toast(t('setup.done')); paint(); }).catch(() => {}); }, 30000);
  boot();
})();
