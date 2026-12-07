/* REFILL · admin panel: People (owners only). Who can open the panel and what each one may do,
   invitations and password reset links. The server side is accounts.js.
   Nobody types a password for someone else: an owner makes a link, the other person chooses the password on it. */
(function () {
  'use strict';
  const RA = window.RA, { $, $$, esc, api, toast, oops, modal, closeModal, ask, cairoStamp, ROLE } = RA;
  const view = $('.js-view');
  const NOTE = {
    owner: 'Everything, including people and backups.',
    manager: 'Runs the café: menu, prices, orders, refunds, reports, cards and settings.',
    staff: 'Behind the bar: orders and Refill Cards.',
    accountant: 'The numbers: today and the sales reports.',
    custom: 'You tick exactly what this person can open.',
  };
  let T = null;   // the last answer of /api/admin/team

  const initials = n => String(n || '?').trim().split(/\s+/).map(w => w[0]).slice(0, 2).join('').toUpperCase();
  const permName = k => (T.perms.find(p => p[0] === k) || [k, k])[1];
  const grantable = () => T.perms.filter(p => !T.ownerOnly.includes(p[0]));
  const summary = x => x.role === 'owner' ? 'Everything' : x.perms.length ? x.perms.map(permName).join(', ') : 'Nothing';
  const when = iso => iso ? cairoStamp(iso) : 'Never';
  const linkFor = token => location.origin + '/admin#join=' + token;
  function left(iso) {
    const ms = Date.parse(iso) - Date.now(); if (!(ms > 0)) return 'Expired';
    const h = Math.ceil(ms / 36e5); return h > 36 ? `${Math.round(h / 24)} days left` : h > 1 ? `${h} hours left` : 'Less than an hour left';
  }
  const rolePill = x => `<span class="pill pill--plain ${x.role === 'owner' ? 'pill--good' : x.role === 'staff' || x.role === 'accountant' ? 'pill--mute' : ''}">${esc(ROLE[x.role] || x.role)}</span>`;

  /* the role picker: one card per role, and the tick list when the role is Custom */
  function rolePicker(role, perms) {
    return `<fieldset class="roles"><legend>Role</legend>${T.roles.map(r => `<label class="role"><input type="radio" name="role" value="${r}"${r === role ? ' checked' : ''}><span><b>${esc(ROLE[r])}</b><small>${esc(NOTE[r])}</small></span></label>`).join('')}</fieldset>
      <fieldset class="ticks js-ticks"${role === 'custom' ? '' : ' hidden'}><legend>This person can open</legend>${grantable().map(p => `<label class="tick"><input type="checkbox" name="perm" value="${p[0]}"${(perms || []).includes(p[0]) ? ' checked' : ''}><span><b>${esc(p[1])}</b><small>${esc(p[2])}</small></span></label>`).join('')}
        <p class="hint">People and Backup stay with owners.</p></fieldset>`;
  }
  function wireRoles(f) {
    const ticks = $('.js-ticks', f);
    f.addEventListener('change', e => { if (e.target.name === 'role') ticks.hidden = f.role.value !== 'custom'; });
  }
  const picked = f => ({ role: f.role.value, perms: $$('[name=perm]:checked', f).map(i => i.value) });

  /* the link, shown once: copy it, or send it on WhatsApp or by email */
  function share(kind, who, email, role, token, expiresAt) {
    const link = linkFor(token), until = cairoStamp(expiresAt), first = String(who || '').split(' ')[0];
    const text = kind === 'reset'
      ? `Hi${first ? ' ' + first : ''}, here is your link to choose a new password for the REFILL admin panel. It works once, until ${until}:\n${link}`
      : `Hi${first ? ' ' + first : ''}, you are invited to the REFILL admin panel as ${ROLE[role] || role}. Open this link and choose your password. It works once, until ${until}:\n${link}`;
    const b = modal(`<h2>${kind === 'reset' ? 'Reset link for ' + esc(who) : 'Invitation for ' + esc(who || email)}</h2>
      <p>${kind === 'reset' ? 'Send them this link. They choose a new password on it, and their old one stops working.' : 'Send them this link. They open it, choose their own password and they are in.'} It works once, until ${esc(until)}.</p>
      <div class="modal__body"><p class="gate__code mono link">${esc(link)}</p>
        <div class="sharerow"><button class="btn btn--sm js-copy" type="button">Copy the link</button>
          <a class="btn btn--ghost btn--sm" target="_blank" rel="noopener" href="https://wa.me/?text=${encodeURIComponent(text)}">Send on WhatsApp</a>
          <a class="btn btn--ghost btn--sm" href="mailto:${encodeURIComponent(email)}?subject=${encodeURIComponent(kind === 'reset' ? 'REFILL admin: choose a new password' : 'You are invited to the REFILL admin panel')}&body=${encodeURIComponent(text)}">Send by email</a></div>
        <p class="note"><b>The link is shown only now.</b> Whoever has it can use it, so send it to ${esc(first || 'them')} only. If it gets lost, make a new one: the old link stops working.</p></div>
      <div class="modal__f"><button class="btn js-c" type="button">Done</button></div>`);
    $('.js-copy', b).onclick = e => RA.copy(link, e.currentTarget); $('.js-c', b).onclick = closeModal;
  }

  function inviteForm(paint) {
    const b = modal(`<h2>Invite a person</h2><p>They get a link and choose their own password. You decide what they can open, and you can change it later.</p>
      <form class="modal__body js-f" novalidate>
        <div class="row2"><label class="field"><span>Name</span><input class="input" name="name" autocomplete="off" required maxlength="60"></label>
          <label class="field"><span>Email</span><input class="input" name="email" type="email" autocomplete="off" autocapitalize="none" spellcheck="false" required maxlength="120"><small>What they will sign in with.</small></label></div>
        ${rolePicker('manager', [])}
        <div class="modal__f"><button class="btn btn--ghost js-c" type="button">Cancel</button><button class="btn" type="submit">Make the invitation</button></div></form>`);
    const f = $('.js-f', b); wireRoles(f); $('.js-c', b).onclick = closeModal;
    f.onsubmit = async e => { e.preventDefault(); const btn = $('button[type=submit]', f); btn.disabled = true;
      try {
        const name = f.elements.name.value.trim(), email = f.email.value.trim(), r = picked(f);
        T = await api('team', { action: 'invite', name, email, ...r });
        const i = T.invites.find(x => x.id === T.invite);
        share('invite', name, email, r.role, T.token, i.expiresAt); paint();
      } catch (x) { oops(x); btn.disabled = false; } };
  }

  function person(u, paint) {
    const b = modal(`<div class="who"><i class="av">${esc(initials(u.name))}</i><div><h2>${esc(u.name)}</h2><p>${esc(u.email)}${u.you ? ' · this is you' : ''}${u.off ? ' · switched off' : ''}</p></div></div>
      <form class="modal__body js-f" novalidate>
        <div class="row2"><label class="field"><span>Name</span><input class="input" name="name" required maxlength="60" value="${esc(u.name)}"></label><label class="field"><span>Email</span><input class="input" name="email" type="email" required maxlength="120" value="${esc(u.email)}"></label></div>
        ${rolePicker(u.role, u.perms)}
        <div class="modal__f"><button class="btn btn--ghost js-c" type="button">Cancel</button><button class="btn" type="submit">Save</button></div></form>
      ${u.you ? '' : `<div class="more"><p class="more__h">Access</p>
        <div class="set"><div><b>Forgotten password</b><p>Make a link on which ${esc(u.name.split(' ')[0])} chooses a new password. It works once, for ${T.resetHours} hours.</p></div><div><button class="btn btn--ghost btn--sm js-reset" type="button"${u.off ? ' disabled' : ''}>Make a reset link</button></div></div>
        <div class="set"><div><b>Sign out everywhere</b><p>Ends their session on every phone and computer. They can sign in again.</p></div><div><button class="btn btn--ghost btn--sm js-out" type="button">Sign out</button></div></div>
        <div class="set"><div><b>${u.off ? 'Switched off' : 'Switch off'}</b><p>${u.off ? 'This account cannot sign in. Switch it on to let them back in, with the same role.' : 'Signs them out and blocks signing in, without removing the account. For someone on leave, or while you check something.'}</p></div><div><button class="btn btn--ghost btn--sm js-off" type="button">${u.off ? 'Switch on' : 'Switch off'}</button></div></div>
        <div class="set"><div><b>Remove</b><p>Deletes the account. What they did stays in the activity log.</p></div><div><button class="btn btn--bad btn--sm js-del" type="button">Remove</button></div></div></div>`}`);
    const f = $('.js-f', b); wireRoles(f); $('.js-c', b).onclick = closeModal;
    const act = async (body, msg) => { T = await api('team', { id: u.id, ...body }); closeModal(); if (msg) toast(msg); paint(); return T; };
    f.onsubmit = async e => { e.preventDefault(); const btn = $('button[type=submit]', f); btn.disabled = true;
      try { const r = await act({ action: 'update', name: f.elements.name.value, email: f.email.value.trim(), ...picked(f) }, 'Saved.'); if (r.user) RA.enter({ signedIn: true, user: r.user }); }
      catch (x) { oops(x); btn.disabled = false; } };
    if (u.you) return;
    $('.js-reset', b).onclick = async () => { try { const r = await act({ action: 'reset-link' }); const i = r.invites.find(x => x.id === r.invite); share('reset', u.name, u.email, u.role, r.token, i.expiresAt); } catch (x) { oops(x); } };
    $('.js-out', b).onclick = async () => { if (!await ask(`Sign ${u.name} out everywhere?`, 'Every phone and computer signed in as them will have to sign in again.', 'Sign out')) return;
      try { await act({ action: 'signout' }, `${u.name} is signed out.`); } catch (x) { oops(x); } };
    $('.js-off', b).onclick = async () => { if (!u.off && !await ask(`Switch off ${u.name}?`, 'They are signed out now and cannot sign in until you switch the account on again.', 'Switch off', true)) return;
      try { await act({ action: u.off ? 'on' : 'off' }, u.off ? `${u.name} can sign in again.` : `${u.name} is switched off.`); } catch (x) { oops(x); } };
    $('.js-del', b).onclick = async () => { if (!await ask(`Remove ${u.name}?`, 'They are signed out and can no longer open the panel. What they did stays in the activity log.', 'Remove', true)) return;
      try { await act({ action: 'remove' }, `${u.name} was removed.`); } catch (x) { oops(x); } };
  }

  RA.views.team = async function () {
    view.innerHTML = '<div class="skel"></div><div class="skel" style="margin-top:16px;height:260px"></div>';
    T = await api('team');
    const paint = () => {
      if (!RA.is('team')) return;
      const cols = T.roles.filter(r => r !== 'custom'), on = T.users.filter(u => !u.off).length;
      const state = u => u.off ? '<span class="pill pill--bad">Switched off</span>' : u.lastLoginAt ? '<span class="pill pill--good">Active</span>' : '<span class="pill pill--warn">Has not signed in yet</span>';
      view.innerHTML = `<header class="head"><div><h1>People</h1><p>Who can open this panel, and what each one can do in it. ${on} ${on === 1 ? 'person' : 'people'} can sign in.</p></div><div class="head__r"><button class="btn js-invite" type="button">Invite a person</button></div></header>
        <section class="card"><div class="card__h"><h2>Team</h2></div>
          <div class="scroll"><table class="tbl"><thead><tr><th>Person</th><th>Role</th><th class="hide-s">Can open</th><th class="hide-s">Last sign-in</th><th class="hide-s">Status</th><th></th></tr></thead><tbody>${T.users.map(u => `<tr class="${u.off ? 'is-off' : ''}">
            <td><div class="who who--row"><i class="av">${esc(initials(u.name))}</i><div><b>${esc(u.name)}</b>${u.you ? ' <span class="hint">(you)</span>' : ''}<small>${esc(u.email)}</small><span class="only-s">${state(u)}</span></div></div></td>
            <td>${rolePill(u)}</td><td class="hide-s"><small class="can">${esc(summary(u))}</small></td>
            <td class="hide-s">${esc(when(u.lastLoginAt))}${u.invitedBy ? `<small>Invited by ${esc(u.invitedBy)}</small>` : ''}</td>
            <td class="hide-s">${state(u)}</td><td class="r"><button class="btn btn--ghost btn--sm" type="button" data-edit="${esc(u.id)}">${u.you ? 'Edit' : 'Manage'}</button></td></tr>`).join('')}</tbody></table></div></section>

        <section class="card"><div class="card__h"><h2>Waiting for an answer</h2></div>${T.invites.length ? `
          <div class="scroll"><table class="tbl"><thead><tr><th>For</th><th>Link</th><th class="hide-s">Made by</th><th>Valid</th><th></th></tr></thead><tbody>${T.invites.map(i => `<tr>
            <td><b>${esc(i.name || i.email)}</b><small>${esc(i.email)}</small></td>
            <td>${i.kind === 'reset' ? '<span class="pill pill--plain pill--mute">Password reset</span>' : `<span class="pill pill--plain">Invitation</span><small>as ${esc(ROLE[i.role] || i.role)}${i.role === 'custom' ? ': ' + esc(summary(i)) : ''}</small>`}</td>
            <td class="hide-s">${esc(i.by || '')}<small>${esc(cairoStamp(i.createdAt))}</small></td>
            <td><span class="pill ${i.expired ? 'pill--bad' : 'pill--warn'}">${esc(left(i.expiresAt))}</span></td>
            <td class="r"><span class="acts"><button class="btn btn--ghost btn--sm" type="button" data-renew="${esc(i.id)}">New link</button><button class="btn btn--bad btn--sm" type="button" data-cancel="${esc(i.id)}">Cancel</button></span></td></tr>`).join('')}</tbody></table></div>`
          : '<div class="card__b empty"><b>No open invitations</b>Invite someone and their link waits here until they use it.</div>'}</section>

        <section class="card"><div class="card__h"><h2>What each role can do</h2></div>
          <div class="scroll"><table class="tbl matrix"><thead><tr><th>Permission</th>${cols.map(r => `<th>${esc(ROLE[r])}</th>`).join('')}<th>Custom</th></tr></thead><tbody>${T.perms.map(p => `<tr>
            <td><b>${esc(p[1])}</b><small>${esc(p[2])}</small></td>${cols.map(r => `<td>${T.presets[r].includes(p[0]) ? '<i class="yes" aria-label="Yes"></i>' : '<i class="no" aria-label="No"></i>'}</td>`).join('')}
            <td>${T.ownerOnly.includes(p[0]) ? '<i class="no" aria-label="No"></i>' : '<span class="hint">You choose</span>'}</td></tr>`).join('')}</tbody></table></div>
          <div class="card__b"><p class="hint">The server checks these on every request, so hiding a page is not the only lock. Everything people do here (sign-ins, price changes, refunds, invitations) is written to the activity log under Settings.</p></div></section>`;
      $('.js-invite').onclick = () => inviteForm(paint);
    };
    view.onclick = async e => {
      if (!RA.is('team')) return;
      const ed = e.target.closest('[data-edit]'), rn = e.target.closest('[data-renew]'), cn = e.target.closest('[data-cancel]');
      try {
        if (ed) return person(T.users.find(u => u.id === ed.dataset.edit), paint);
        if (rn) { const was = T.invites.find(i => i.id === rn.dataset.renew);
          if (!await ask('Make a new link?', 'The link you sent before stops working. You will get a new one to send.', 'Make a new link')) return;
          T = await api('team', { action: 'invite-renew', id: was.id }); const i = T.invites.find(x => x.id === T.invite); share(i.kind, i.name, i.email, i.role, T.token, i.expiresAt); paint(); }
        if (cn) { const i = T.invites.find(x => x.id === cn.dataset.cancel);
          if (!await ask(i.kind === 'reset' ? 'Cancel this reset link?' : `Cancel the invitation for ${i.name || i.email}?`, 'The link stops working at once.', 'Cancel it', true)) return;
          T = await api('team', { action: 'invite-cancel', id: i.id }); toast('The link no longer works.'); paint(); }
      } catch (x) { oops(x); }
    };
    paint();
  };
})();
