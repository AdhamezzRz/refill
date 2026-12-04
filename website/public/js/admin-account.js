/* REFILL · admin panel: signing in, the first (owner) account, a forgotten password, "Your account" and People.
   The server side is accounts.js. Passwords only ever travel to the server over the sign-in request; nothing is
   kept in this page or in the browser's storage. */
(function () {
  'use strict';
  const RA = window.RA, { $, $$, esc, api, toast, oops, modal, closeModal, ask, cairoStamp } = RA;
  const view = $('.js-view'), card = $('.js-gate-card');
  const CUP = '<svg class="gate__cup" viewBox="0 0 100 100" aria-hidden="true"><path d="M16 4h68"/><path d="M16.7 27h66.6v28.5a33.3 33.3 0 0 1-66.6 0Z"/></svg><p class="gate__brand">REFILL</p>';
  const ROLE = { owner: 'Owner', manager: 'Manager', staff: 'Staff' };
  const ROLE_NOTE = { owner: 'Everything, including people and backups.', manager: 'Menu, prices, orders, reports and settings.', staff: 'Orders and Refill Cards only.' };

  /* a password box with a Show button */
  const pwd = (name, label, auto, hint) => `<label class="field"><span>${label}</span><span class="pwd"><input class="input" name="${name}" type="password" autocomplete="${auto}" required maxlength="200"><button type="button" data-show aria-label="Show the password">Show</button></span>${hint ? `<small>${hint}</small>` : ''}</label>`;
  document.addEventListener('click', e => {
    const b = e.target.closest('[data-show]'); if (!b) return;
    const i = b.parentElement.querySelector('input'), show = i.type === 'password'; i.type = show ? 'text' : 'password'; b.textContent = show ? 'Hide' : 'Show';
  });
  /* a temporary password that is easy to read out and type */
  function tempPassword() { const A = 'abcdefghjkmnpqrstuvwxyz23456789', b = crypto.getRandomValues(new Uint8Array(12)); return [0, 4, 8].map(i => [0, 1, 2, 3].map(j => A[b[i + j] % A.length]).join('')).join('-'); }
  async function copy(text, btn) { try { await navigator.clipboard.writeText(text); if (btn) { const t = btn.textContent; btn.textContent = 'Copied'; setTimeout(() => { btn.textContent = t; }, 1600); } } catch (e) { toast('Select the text and copy it by hand.', true); } }

  /* ---------- the screens before the panel ---------- */
  function form(html, onSubmit) {
    card.innerHTML = html;
    const f = $('form', card), err = $('.gate__err', card);
    if (f) f.addEventListener('submit', async e => {
      e.preventDefault(); const btn = $('button[type=submit]', f); err.textContent = ''; btn.disabled = true;
      try { await onSubmit(f); } catch (x) { err.textContent = x.message; btn.disabled = false; }
    });
    const first = $('input:not([type=checkbox])', card); if (first) setTimeout(() => first.focus(), 60);
    card.onclick = e => { const a = e.target.closest('[data-go]'); if (a) { e.preventDefault(); RA.gate(a.dataset.go); } };
  }
  const SCREEN = {
    login(msg) {
      form(`${CUP}<h1>Sign in</h1><p class="gate__lede">${esc(msg || 'Menu, prices, orders and sales.')}</p>
        <form novalidate><label class="field"><span>Email</span><input class="input" name="email" type="email" autocomplete="username" inputmode="email" autocapitalize="none" spellcheck="false" required maxlength="120"></label>
        ${pwd('password', 'Password', 'current-password')}
        <label class="gate__keep"><input type="checkbox" name="keep" checked><span>Keep me signed in on this device</span></label>
        <button class="btn btn--wide" type="submit">Sign in</button><p class="gate__err" role="alert"></p></form>
        <p class="gate__alt"><a href="#" data-go="forgot">Forgot your password?</a></p>`,
      async f => { const s = await api('login', { email: f.email.value.trim(), password: f.password.value, keep: f.keep.checked }); RA.enter({ signedIn: true, user: s.user }); });
    },
    setup(msg, s) {
      if (s && !s.canSetup) { card.innerHTML = `${CUP}<h1>Almost there</h1><p class="gate__lede" style="max-width:none">The owner account is created with the bar screen key as a setup code, and that key is not set on the server yet. Add a <code>STAFF_KEY</code> setting on Hostinger (6 characters or more), redeploy, then open this page again.</p>`; return; }
      form(`${CUP}<h1>Create the owner account</h1><p class="gate__lede" style="max-width:none">This is done once. Afterwards you sign in with this email and password, and you can add managers and staff.</p>
        <form novalidate><label class="field"><span>Your name</span><input class="input" name="name" autocomplete="name" required maxlength="60"></label>
        <label class="field"><span>Email</span><input class="input" name="email" type="email" autocomplete="username" inputmode="email" autocapitalize="none" spellcheck="false" required maxlength="120"></label>
        ${pwd('password', 'Password', 'new-password', 'At least 8 characters. A short sentence works well.')}
        <label class="field"><span>Setup code</span><input class="input" name="code" autocomplete="off" autocapitalize="none" spellcheck="false" required maxlength="100"><small>The key you type to open the bar screen. It proves this is your café.</small></label>
        <button class="btn btn--wide" type="submit">Create account</button><p class="gate__err" role="alert"></p></form>`,
      async f => { const r = await api('setup', { name: f.elements.name.value, email: f.email.value.trim(), password: f.password.value, code: f.code.value.trim() }); SCREEN.code(r.recovery, r.user); });
    },
    forgot() {
      form(`${CUP}<h1>Reset your password</h1><p class="gate__lede" style="max-width:none">Owners: enter the recovery code you saved when the account was created.</p>
        <form novalidate><label class="field"><span>Email</span><input class="input" name="email" type="email" autocomplete="username" inputmode="email" autocapitalize="none" spellcheck="false" required maxlength="120"></label>
        <label class="field"><span>Recovery code</span><input class="input mono" name="code" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="XXXX-XXXX-XXXX-XXXX" required maxlength="100"></label>
        ${pwd('password', 'New password', 'new-password', 'At least 8 characters.')}
        <button class="btn btn--wide" type="submit">Set the new password</button><p class="gate__err" role="alert"></p></form>
        <p class="gate__note">Manager or staff? Ask an owner to reset your password under Your account, People.</p>
        <p class="gate__alt"><a href="#" data-go="login">Back to sign in</a></p>`,
      async f => { const r = await api('recover', { email: f.email.value.trim(), code: f.code.value.trim(), password: f.password.value }); SCREEN.code(r.recovery, r.user, true); });
    },
    /* shown once, right after the owner account is created or recovered */
    code(code, user, again) {
      card.innerHTML = `${CUP}<h1>${again ? 'Your new recovery code' : 'Save your recovery code'}</h1><p class="gate__lede" style="max-width:none">${again ? 'The old code no longer works. ' : ''}If you forget your password, this code is the way back in. Write it down or keep it in your password manager. It is shown only now.</p>
        <p class="gate__code mono">${esc(code)}</p><p><button class="btn btn--ghost btn--sm js-copy" type="button">Copy the code</button></p>
        <label class="gate__keep" style="margin-top:18px"><input type="checkbox" class="js-saved"><span>I have saved this code</span></label>
        <button class="btn btn--wide js-go" type="button" disabled>Open the panel</button>`;
      $('.js-copy', card).onclick = e => copy(code, e.currentTarget);
      $('.js-saved', card).onchange = e => { $('.js-go', card).disabled = !e.target.checked; };
      $('.js-go', card).onclick = () => RA.enter({ signedIn: true, user });
    },
    /* first sign-in with a temporary password from an owner */
    change() {
      form(`${CUP}<h1>Choose your password</h1><p class="gate__lede" style="max-width:none">You signed in with a temporary password. Pick one only you know.</p>
        <form novalidate>${pwd('password', 'New password', 'new-password', 'At least 8 characters.')}
        <button class="btn btn--wide" type="submit">Save and continue</button><p class="gate__err" role="alert"></p></form>
        <p class="gate__alt"><a href="#" class="js-logout">Sign out</a></p>`,
      async f => { const r = await api('account', { action: 'password', password: f.password.value }); RA.enter({ signedIn: true, user: r.user }); });
    },
  };
  RA.gate = function (screen, msg, session) {
    $('.js-app').hidden = true; $('.js-pub').hidden = true; closeModal(); if (!$('.js-drawer').hidden) RA.closeDrawer();
    $('.js-gate').hidden = false; (SCREEN[screen] || SCREEN.login)(msg, session);
  };

  /* ---------- Your account ---------- */
  const when = iso => iso ? cairoStamp(iso) : 'Never';
  RA.views.account = async function () {
    view.innerHTML = '<div class="skel"></div><div class="skel" style="margin-top:16px;height:260px"></div>';
    const paint = async () => {
      const d = await api('account'), me = d.user, owner = RA.can('team'), team = owner ? await api('team') : null;
      if (!RA.is('account')) return;
      view.innerHTML = `<header class="head"><div><h1>Your account</h1><p>${esc(me.email)} · ${ROLE[me.role]}</p></div><div class="head__r"><button class="btn btn--ghost btn--sm js-logout" type="button">Sign out</button></div></header>
        <div class="grid g2">
          <section class="card"><div class="card__h"><h2>Profile</h2></div><form class="card__b stack js-profile" novalidate>
            <label class="field"><span>Name</span><input class="input" name="name" autocomplete="name" required maxlength="60" value="${esc(me.name)}"></label>
            <label class="field"><span>Email</span><input class="input" name="email" type="email" autocomplete="username" required maxlength="120" value="${esc(me.email)}"><small>This is what you sign in with.</small></label>
            <div class="js-need" hidden>${pwd('current', 'Current password', 'current-password', 'Needed to change the email.')}</div>
            <div><button class="btn btn--sm" type="submit">Save</button></div></form></section>
          <section class="card"><div class="card__h"><h2>Password</h2></div><form class="card__b stack js-pass" novalidate>
            ${pwd('current', 'Current password', 'current-password')}${pwd('password', 'New password', 'new-password', 'At least 8 characters. Changing it signs you out on your other devices.')}
            <div><button class="btn btn--sm" type="submit">Change password</button></div></form></section>
        </div>
        <section class="card"><div class="card__h"><h2>Security</h2></div><div class="card__b">
          ${me.role === 'owner' ? `<div class="set"><div><b>Recovery code</b><p>${d.hasRecovery ? 'You have one. It resets your password if you forget it.' : 'You do not have one yet.'} Making a new code cancels the old one.</p></div><div><button class="btn btn--ghost btn--sm js-recovery" type="button">Make a new code</button></div></div>` : ''}
          <div class="set"><div><b>Sign out everywhere</b><p>Ends your session on every other phone and computer. This device stays signed in.</p></div><div><button class="btn btn--ghost btn--sm js-everywhere" type="button">Sign out other devices</button></div></div>
          <div class="set"><div><b>Last sign-in</b><p>${esc(when(me.lastLoginAt))}, Cairo time.</p></div><div></div></div>
        </div></section>
        ${owner ? `<section class="card"><div class="card__h"><h2>People</h2><button class="btn btn--sm js-add" type="button">Add a person</button></div>
          <div class="scroll"><table class="tbl"><thead><tr><th>Name</th><th>Role</th><th class="hide-s">Last sign-in</th><th></th></tr></thead><tbody>${team.users.map(u => `<tr>
            <td><b>${esc(u.name)}</b>${u.you ? ' <span class="hint">(you)</span>' : ''}<small>${esc(u.email)}</small></td>
            <td><span class="pill pill--plain ${u.role === 'owner' ? 'pill--good' : u.role === 'staff' ? 'pill--mute' : ''}">${ROLE[u.role]}</span>${u.mustChange ? '<small>Has not signed in yet</small>' : ''}</td>
            <td class="hide-s">${esc(when(u.lastLoginAt))}</td><td class="r"><button class="btn btn--ghost btn--sm" type="button" data-edit="${esc(u.id)}">Edit</button></td></tr>`).join('')}</tbody></table></div>
          <div class="card__b"><p class="hint"><b>Owner:</b> ${ROLE_NOTE.owner} <b>Manager:</b> ${ROLE_NOTE.manager} <b>Staff:</b> ${ROLE_NOTE.staff}</p></div></section>` : ''}`;

      const prof = $('.js-profile'), need = $('.js-need');
      $('[name=current]', need).required = false;
      prof.email.oninput = () => { need.hidden = prof.email.value.trim().toLowerCase() === me.email; };
      prof.onsubmit = async e => { e.preventDefault();
        try { const r = await api('account', { action: 'profile', name: prof.elements.name.value, email: prof.email.value.trim(), current: prof.current.value }); RA.me = r.user; RA.enter({ signedIn: true, user: r.user }); toast('Saved.'); } catch (x) { oops(x); } };
      const pass = $('.js-pass');
      pass.onsubmit = async e => { e.preventDefault();
        try { const r = await api('account', { action: 'password', current: pass.current.value, password: pass.password.value }); RA.me = r.user; pass.reset(); toast('Password changed. Your other devices are signed out.'); } catch (x) { oops(x); } };
      $('.js-everywhere').onclick = async () => { if (!await ask('Sign out other devices?', 'Every other phone and computer signed in as you will have to sign in again.', 'Sign out other devices')) return;
        try { await api('account', { action: 'signout-all' }); toast('Other devices are signed out.'); } catch (x) { oops(x); } };
      const rec = $('.js-recovery'); if (rec) rec.onclick = () => {
        const b = modal(`<h2>Make a new recovery code</h2><p>The code you have now stops working. Confirm with your password.</p><form class="modal__body js-f" novalidate>${pwd('current', 'Current password', 'current-password')}
          <div class="modal__f"><button class="btn btn--ghost js-c" type="button">Cancel</button><button class="btn" type="submit">Make the code</button></div></form>`);
        $('.js-c', b).onclick = closeModal;
        $('.js-f', b).onsubmit = async e => { e.preventDefault();
          try { const r = await api('account', { action: 'recovery', current: e.target.current.value }); showSecret('Your new recovery code', 'Write it down or keep it in your password manager. It is shown only now.', r.recovery); paint(); } catch (x) { oops(x); } };
      };
      if (owner) {
        $('.js-add').onclick = () => person(null, paint);
        view.onclick = e => { const b = e.target.closest('[data-edit]'); if (b && RA.is('account')) person(team.users.find(u => u.id === b.dataset.edit), paint); };
      } else view.onclick = null;
    };
    await paint();
  };
  function showSecret(title, text, secret, extra) {
    const b = modal(`<h2>${esc(title)}</h2><p>${text}</p><div class="modal__body">${extra || ''}<p class="gate__code mono">${esc(secret)}</p></div>
      <div class="modal__f"><button class="btn btn--ghost js-copy" type="button">Copy</button><button class="btn js-c" type="button">Done</button></div>`);
    $('.js-copy', b).onclick = e => copy(secret, e.currentTarget); $('.js-c', b).onclick = closeModal;
  }
  const roleSelect = (cur) => `<label class="field"><span>Role</span><select class="select" name="role">${Object.keys(ROLE).map(r => `<option value="${r}"${r === cur ? ' selected' : ''}>${ROLE[r]}: ${ROLE_NOTE[r]}</option>`).join('')}</select></label>`;
  /* add or edit someone (owners only) */
  function person(u, done) {
    const handover = (who, email, pw) => showSecret(`Temporary password for ${who}`, 'Give them this password yourself. They sign in with it once and are asked to choose their own.', pw, `<dl class="dl"><dt>Sign-in page</dt><dd>${esc(location.origin)}/admin</dd><dt>Email</dt><dd>${esc(email)}</dd></dl>`);
    const b = modal(u ? `<h2>${esc(u.name)}</h2><p>${esc(u.email)}${u.you ? ' · this is you' : ''}</p><form class="modal__body js-f" novalidate>
        <div class="row2"><label class="field"><span>Name</span><input class="input" name="name" required maxlength="60" value="${esc(u.name)}"></label><label class="field"><span>Email</span><input class="input" name="email" type="email" required maxlength="120" value="${esc(u.email)}"></label></div>
        ${roleSelect(u.role)}
        <div class="modal__f">${u.you ? '' : '<button class="btn btn--bad btn--sm js-del" type="button" style="margin-right:auto">Remove</button><button class="btn btn--ghost btn--sm js-reset" type="button">Reset password</button>'}<button class="btn btn--ghost js-c" type="button">Cancel</button><button class="btn" type="submit">Save</button></div></form>`
      : `<h2>Add a person</h2><p>They get their own sign-in. You give them a temporary password and they choose their own the first time.</p><form class="modal__body js-f" novalidate>
        <div class="row2"><label class="field"><span>Name</span><input class="input" name="name" required maxlength="60"></label><label class="field"><span>Email</span><input class="input" name="email" type="email" autocapitalize="none" required maxlength="120"></label></div>
        ${roleSelect('manager')}
        <div class="modal__f"><button class="btn btn--ghost js-c" type="button">Cancel</button><button class="btn" type="submit">Add</button></div></form>`);
    $('.js-c', b).onclick = closeModal;
    const f = $('.js-f', b);
    f.onsubmit = async e => { e.preventDefault(); const btn = $('button[type=submit]', f); btn.disabled = true;
      try {
        if (u) { const r = await api('team', { action: 'update', id: u.id, name: f.elements.name.value, email: f.email.value.trim(), role: f.role.value }); closeModal(); toast('Saved.'); if (r.user) return RA.enter({ signedIn: true, user: r.user }); }
        else { const pw = tempPassword(), name = f.elements.name.value.trim(), email = f.email.value.trim(); await api('team', { action: 'add', name, email, role: f.role.value, password: pw }); handover(name, email, pw); }
        await done();
      } catch (x) { oops(x); btn.disabled = false; } };
    if (u && !u.you) {
      $('.js-reset', b).onclick = async () => { if (!await ask(`Reset the password for ${u.name}?`, 'Their current password stops working and they are signed out. You get a temporary password to give them.', 'Reset password')) return;
        try { const pw = tempPassword(); await api('team', { action: 'reset', id: u.id, password: pw }); handover(u.name, u.email, pw); await done(); } catch (x) { oops(x); } };
      $('.js-del', b).onclick = async () => { if (!await ask(`Remove ${u.name}?`, 'They are signed out and can no longer open the panel. What they did stays in the activity log.', 'Remove', true)) return;
        try { await api('team', { action: 'remove', id: u.id }); toast(`${u.name} was removed.`); await done(); } catch (x) { oops(x); } };
    }
  }
})();
