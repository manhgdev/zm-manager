window.zmWorkspaceHelper = {
  KEY: 'zm_workspace_user',
  getTarget() {
    return sessionStorage.getItem(this.KEY) || '';
  },
  setTarget(userId) {
    if (userId) sessionStorage.setItem(this.KEY, userId);
    else sessionStorage.removeItem(this.KEY);
    location.reload();
  },
  headers() {
    const t = this.getTarget();
    return t ? { 'X-Workspace-User': t } : {};
  },
  roleLabel(role, en = false) {
    if (role === 'admin') return 'Admin';
    if (role === 'manager') return en ? 'Manager' : 'Quản trị';
    return 'User';
  },
};

window.zmUsersPage = async function ({ container, csrfToken, auth, en = false }) {
  const t = (vi, e) => (en ? e : vi);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const req = async (url, method = 'GET', body = undefined) => {
    const res = await fetch(url, {
      method,
      headers: { 'Content-Type': 'application/json', 'X-MongoDB-Manager': '1', 'X-CSRF-Token': csrfToken || '' },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    if (res.status === 401) { managerLogin(); throw new Error('HTTP 401'); }
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(typeof data.detail === 'string' ? data.detail : 'HTTP ' + res.status);
    return data;
  };

  container.innerHTML = `<div class="loading"><span class="spinner"></span>${t('Đang tải danh sách người dùng…', 'Loading users…')}</div>`;
  let state = await req('/api/users');
  let showCreate = false;
  const activeTarget = window.zmWorkspaceHelper.getTarget();
  const isAdmin = auth?.role === 'admin';

  const draw = (notice = '', error = '') => {
    const roleOpts = isAdmin
      ? `<option value="user">User</option><option value="manager">${t('Quản trị', 'Manager')}</option><option value="admin">Admin</option>`
      : `<option value="user">User</option>`;

    const rows = state.users.map((u, idx) => {
      const isSelf = u.id === auth.user_id;
      const canManage = isAdmin || u.role === 'user';
      const roleCell = isAdmin && !isSelf
        ? `<select class="zm-u-role" data-id="${esc(u.id)}" style="height:30px;padding:2px 8px;border:1px solid var(--line);border-radius:6px;background:#fff;font-size:12px">
            <option value="user"${u.role === 'user' ? ' selected' : ''}>User</option>
            <option value="manager"${u.role === 'manager' ? ' selected' : ''}>${t('Quản trị', 'Manager')}</option>
            <option value="admin"${u.role === 'admin' ? ' selected' : ''}>Admin</option>
          </select>`
        : `<span class="badge dark">${esc(window.zmWorkspaceHelper.roleLabel(u.role, en))}</span>`;

      const statusBadge = u.active
        ? `<span class="badge ok">${t('Hoạt động', 'Active')}</span>`
        : `<span class="badge remove">${t('Đã khóa', 'Locked')}</span>`;

      const isCurrentWs = (activeTarget && activeTarget === u.id) || (!activeTarget && isSelf);
      const wsBtn = isCurrentWs
        ? `<span class="badge">${t('Đang mở', 'Current')}</span>`
        : (canManage || isSelf ? `<button type="button" class="button small zm-u-ws" data-id="${esc(isSelf ? '' : u.id)}">${t('Mở Workspace', 'Open Workspace')}</button>` : '');

      const linkUrl = `/api/auth/google/login?link=1&next=${encodeURIComponent(location.pathname + location.hash)}`;
      const googleLinkBtn = isSelf
        ? (u.google_linked
            ? `<button type="button" class="button small zm-u-gunlink">${t('Hủy Google', 'Unlink Google')}</button>`
            : (state.google_enabled ? `<a href="${linkUrl}" class="button small">${t('Liên kết Google', 'Link Google')}</a>` : ''))
        : '';

      const actions = canManage && !isSelf
        ? `<div class="actions">${wsBtn}
            <button type="button" class="button small zm-u-toggle" data-id="${esc(u.id)}" data-active="${u.active}">${u.active ? t('Khóa', 'Lock') : t('Mở khóa', 'Unlock')}</button>
            <button type="button" class="button small zm-u-reset" data-id="${esc(u.id)}" data-name="${esc(u.username)}">${t('Đặt lại MK', 'Reset PW')}</button>
            <button type="button" class="button small danger zm-u-del" data-tone="remove" data-id="${esc(u.id)}" data-name="${esc(u.username)}">${t('Xóa', 'Delete')}</button>
          </div>`
        : `<div class="actions">${wsBtn}${googleLinkBtn}</div>`;

      const googleTag = u.google_linked ? ` · <span style="color:#186b4b">${esc(u.email)}</span>` : '';
      const meta = [u.created_by ? `${t('Tạo bởi', 'By')} ${u.created_by}` : '', u.created_at ? new Date(u.created_at).toLocaleDateString(en ? 'en-GB' : 'vi-VN') : ''].filter(Boolean).join(' · ');
      return `<tr><td class="row-number">${idx + 1}</td><td><strong>${esc(u.username)}</strong>${isSelf ? ` <small style="color:var(--muted)">(${t('Bạn', 'You')})</small>` : ''}${(meta || googleTag) ? `<br><small style="color:var(--muted);font-size:11px">${esc(meta)}${googleTag}</small>` : ''}</td><td>${roleCell}</td><td>${statusBadge}</td><td>${actions}</td></tr>`;
    }).join('');

    container.innerHTML = `<section class="panel">
      <div class="panel-head">
        <div><h2>${t('Danh sách người dùng', 'Users')} (${state.users.length})</h2><p>${t('Mỗi tài khoản có workspace cụm MongoDB và VPS riêng.', 'Each account has its own MongoDB and VPS workspace.')}</p></div>
        <div class="actions" style="align-items:center">
          ${isAdmin ? `<label style="display:inline-flex;align-items:center;gap:6px;font-size:12px;color:var(--ink);cursor:pointer;padding:0 6px"><input type="checkbox" id="zm-allow-reg" ${state.allow_registration ? 'checked' : ''}><span>${t('Cho phép tự đăng ký', 'Self-registration')}</span></label>` : ''}
          <button type="button" class="button primary small" data-tone="create" id="zm-toggle-create">${showCreate ? t('Đóng', 'Close') : '+ ' + t('Tạo tài khoản', 'Create user')}</button>
        </div>
      </div>
      <div style="padding:8px 22px;background:#f8fbf9;border-bottom:1px solid var(--line);font-size:12px;color:var(--muted)">
        <strong>Admin</strong>: ${t('toàn quyền & bật tự đăng ký', 'full access & registration')} ·
        <strong>${t('Quản trị', 'Manager')}</strong>: ${t('quản lý & mở Workspace của User', 'manage & open User workspaces')} ·
        <strong>User</strong>: ${t('chỉ dùng Workspace riêng (không thấy tab này)', 'own workspace only (tab hidden)')}
      </div>
      ${showCreate ? `<div class="panel-body" style="border-bottom:1px solid var(--line);background:#f8fbf9">
        <form id="zm-create-user-form" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:12px;align-items:end">
          <label class="field">Username<input id="zm-new-uname" required placeholder="username" autocomplete="off"></label>
          <label class="field">${t('Mật khẩu (≥6 ký tự)', 'Password (≥6 chars)')}<input id="zm-new-upass" type="password" required minlength="6" placeholder="••••••" autocomplete="new-password"></label>
          <label class="field">${t('Vai trò', 'Role')}<select id="zm-new-urole">${roleOpts}</select></label>
          <button type="submit" class="button primary" data-tone="create" style="height:39px">+ ${t('Tạo', 'Create')}</button>
        </form>
      </div>` : ''}
      ${notice ? `<div class="callout" style="margin:12px 16px 0">${notice}</div>` : ''}
      ${error ? `<div class="callout error" style="margin:12px 16px 0">${esc(error)}</div>` : ''}
      <div id="zm-user-subpanel"></div>
      <div class="table-wrap"><table>
        <thead><tr><th>#</th><th>USERNAME</th><th>${t('VAI TRÒ', 'ROLE')}</th><th>${t('TRẠNG THÁI', 'STATUS')}</th><th>${t('THAO TÁC', 'ACTIONS')}</th></tr></thead>
        <tbody>${rows}</tbody>
      </table></div>
    </section>`;

    const sub = container.querySelector('#zm-user-subpanel');
    container.querySelector('#zm-toggle-create').onclick = () => { showCreate = !showCreate; draw(); };

    const regEl = container.querySelector('#zm-allow-reg');
    if (regEl) {
      regEl.onchange = async () => {
        try {
          const r = await req('/api/auth/settings', 'POST', { allow_registration: regEl.checked });
          state.allow_registration = r.allow_registration;
          draw(t('Đã cập nhật cấu hình tự đăng ký.', 'Updated self-registration setting.'));
        } catch (e) { draw('', e.message); }
      };
    }

    const createForm = container.querySelector('#zm-create-user-form');
    if (createForm) {
      createForm.onsubmit = async e => {
        e.preventDefault();
        const username = container.querySelector('#zm-new-uname').value.trim();
        const password = container.querySelector('#zm-new-upass').value;
        const role = container.querySelector('#zm-new-urole').value;
        try {
          const res = await req('/api/users', 'POST', { username, password, role });
          state = await req('/api/users');
          showCreate = false;
          draw(t('Đã tạo tài khoản ', 'Created account ') + `<strong>${esc(res.user.username)}</strong> · ${t('Mã khôi phục: ', 'Recovery code: ')}<code>${esc(res.recovery_code)}</code>`);
        } catch (err) { draw('', err.message); }
      };
    }

    container.querySelectorAll('.zm-u-gunlink').forEach(btn => {
      btn.onclick = async () => {
        try {
          await req('/api/auth/google/unlink', 'POST', {});
          state = await req('/api/users');
          draw(t('Đã hủy liên kết tài khoản Google.', 'Unlinked Google account.'));
        } catch (err) { draw('', err.message); }
      };
    });

    for (const sel of container.querySelectorAll('.zm-u-role')) {
      sel.onchange = async () => {
        try {
          await req('/api/users/' + encodeURIComponent(sel.dataset.id), 'PATCH', { role: sel.value });
          state = await req('/api/users');
          draw(t('Đã cập nhật vai trò.', 'Role updated.'));
        } catch (err) { state = await req('/api/users'); draw('', err.message); }
      };
    }

    for (const btn of container.querySelectorAll('.zm-u-toggle')) {
      btn.onclick = async () => {
        try {
          const next = btn.dataset.active !== 'true';
          await req('/api/users/' + encodeURIComponent(btn.dataset.id), 'PATCH', { active: next });
          state = await req('/api/users');
          draw(next ? t('Đã mở khóa tài khoản.', 'Account unlocked.') : t('Đã khóa tài khoản.', 'Account locked.'));
        } catch (err) { draw('', err.message); }
      };
    }

    for (const btn of container.querySelectorAll('.zm-u-ws')) {
      btn.onclick = () => window.zmWorkspaceHelper.setTarget(btn.dataset.id);
    }

    for (const btn of container.querySelectorAll('.zm-u-reset')) {
      btn.onclick = () => {
        sub.innerHTML = `<form id="zm-reset-form" class="callout" style="margin:12px 16px 0;display:flex;gap:10px;align-items:center;flex-wrap:wrap">
          <span>${t('Đặt mật khẩu mới cho', 'New password for')} <strong>${esc(btn.dataset.name)}</strong>:</span>
          <input id="zm-reset-pw" type="password" required minlength="6" placeholder="≥ 6 ${t('ký tự', 'chars')}" style="width:180px;padding:6px 10px;border:1px solid var(--line);border-radius:6px">
          <button type="submit" class="button small primary">${t('Xác nhận', 'Confirm')}</button>
          <button type="button" class="button small" id="zm-reset-cancel">${t('Hủy', 'Cancel')}</button>
        </form>`;
        sub.querySelector('#zm-reset-cancel').onclick = () => { sub.innerHTML = ''; };
        sub.querySelector('#zm-reset-form').onsubmit = async e => {
          e.preventDefault();
          try {
            const pw = sub.querySelector('#zm-reset-pw').value;
            const r = await req('/api/users/' + encodeURIComponent(btn.dataset.id), 'PATCH', { password: pw });
            draw(t('Đã đặt lại mật khẩu. Mã khôi phục mới: ', 'Password reset. New recovery code: ') + `<code>${esc(r.recovery_code)}</code>`);
          } catch (err) { draw('', err.message); }
        };
      };
    }

    for (const btn of container.querySelectorAll('.zm-u-del')) {
      btn.onclick = () => {
        sub.innerHTML = `<div class="callout error" style="margin:12px 16px 0;display:flex;gap:10px;align-items:center;flex-wrap:wrap">
          <span>${t('Xóa tài khoản', 'Delete account')} <strong>${esc(btn.dataset.name)}</strong>?</span>
          <label style="display:flex;align-items:center;gap:5px;font-size:12px"><input type="checkbox" id="zm-del-data"> ${t('Xóa luôn dữ liệu workspace', 'Also delete workspace data')}</label>
          <button type="button" class="button small danger" data-tone="remove" id="zm-del-ok">${t('Xóa vĩnh viễn', 'Delete')}</button>
          <button type="button" class="button small" id="zm-del-cancel">${t('Hủy', 'Cancel')}</button>
        </div>`;
        sub.querySelector('#zm-del-cancel').onclick = () => { sub.innerHTML = ''; };
        sub.querySelector('#zm-del-ok').onclick = async () => {
          try {
            const delData = sub.querySelector('#zm-del-data').checked ? 'true' : 'false';
            await req('/api/users/' + encodeURIComponent(btn.dataset.id) + '?delete_data=' + delData, 'DELETE');
            if (activeTarget === btn.dataset.id) sessionStorage.removeItem(window.zmWorkspaceHelper.KEY);
            state = await req('/api/users');
            draw(t('Đã xóa tài khoản.', 'Account deleted.'));
          } catch (err) { draw('', err.message); }
        };
      };
    }
  };

  draw();
};

window.zmIntegrationsPage = async function ({ container, csrfToken, auth, en = false }) {
  const t = (vi, e) => (en ? e : vi);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const req = async (url, method = 'GET', body = undefined) => {
    const res = await fetch(url, {
      method,
      headers: { 'Content-Type': 'application/json', 'X-MongoDB-Manager': '1', 'X-CSRF-Token': csrfToken || '' },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    if (res.status === 401) { managerLogin(); throw new Error('HTTP 401'); }
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(typeof data.detail === 'string' ? data.detail : 'HTTP ' + res.status);
    return data;
  };

  if (auth?.role !== 'admin') {
    container.innerHTML = `<section class="panel"><div class="panel-body"><div class="callout">${t('Chỉ tài khoản Admin mới có quyền cấu hình Google OAuth và Email (SMTP).', 'Only Admin accounts can configure Google OAuth and Email (SMTP).')}</div></div></section>`;
    return;
  }

  let cfg = await req('/api/auth/settings');
  let usersState = await req('/api/users').catch(() => ({ users: [] }));
  const notifyToast = (msg, isErr = false) => {
    if (typeof toast === 'function') toast(msg, isErr);
    else if (typeof vpsToast === 'function') vpsToast(msg, isErr);
  };

  const draw = (googleMsg = '', smtpMsg = '', error = '') => {
    const g = cfg.google || {};
    const s = cfg.smtp || {};
    const originUrl = location.origin;
    const callbackUrl = originUrl + '/api/auth/google/callback';
    const gIcon = `<svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" style="flex-shrink:0"><path fill="#4285F4" d="M23.5 12.3c0-.8-.1-1.6-.2-2.3H12v4.5h6.5c-.3 1.5-1.1 2.8-2.4 3.6v3h3.9c2.3-2.1 3.5-5.2 3.5-8.8z"/><path fill="#34A853" d="M12 24c3.2 0 6-1.1 8-3l-3.9-3c-1.1.7-2.5 1.2-4.1 1.2-3.1 0-5.8-2.1-6.7-5H1.3v3.1C3.3 21.3 7.3 24 12 24z"/><path fill="#FBBC05" d="M5.3 14.2c-.2-.7-.4-1.4-.4-2.2s.1-1.5.4-2.2V6.7H1.3C.5 8.3 0 10.1 0 12s.5 3.7 1.3 5.3l4-3.1z"/><path fill="#EA4335" d="M12 4.8c1.8 0 3.4.6 4.6 1.8l3.5-3.5C17.9 1.2 15.2 0 12 0 7.3 0 3.3 2.7 1.3 6.7l4 3.1c.9-2.9 3.6-5 6.7-5z"/></svg>`;
    const gBadge = g.enabled ? `<span class="badge ok">${t('Đang bật', 'Enabled')}</span>` : `<span class="badge">${t('Chưa cấu hình', 'Not configured')}</span>`;
    const sBadge = s.enabled ? `<span class="badge ok">${t('Đang bật', 'Enabled')}</span>` : `<span class="badge">${t('Chưa cấu hình', 'Not configured')}</span>`;
    const stepNum = n => `<span style="display:inline-grid;place-items:center;width:20px;height:20px;border-radius:99px;background:#e6f2ea;color:#186b4b;font-size:11px;font-weight:700;flex-shrink:0">${n}</span>`;
    const me = (usersState.users || []).find(u => u.id === auth?.user_id);
    const linkAction = me && me.google_linked
      ? `<span class="badge ok">${t('Đã liên kết: ', 'Linked: ')}${esc(me.email)}</span>`
      : (g.enabled ? `<a id="zm-google-link-btn" href="/api/auth/google/login?link=1&next=${encodeURIComponent(location.pathname + location.hash)}" class="button small">${t('Liên kết tài khoản hiện tại với Google', 'Link current account with Google')}</a>` : '');

    container.innerHTML = `
      ${error ? `<div class="callout error" style="margin-bottom:12px">${esc(error)}</div>` : ''}
      <section class="panel" style="margin-bottom:14px">
        <div class="panel-head">
          <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap">
            ${gIcon}
            <div>
              <h2>${t('Cấu hình đăng nhập Google (OAuth 2.0)', 'Google OAuth 2.0 Settings')}</h2>
              <p>${t('Cho phép đăng nhập bằng tài khoản Google và liên kết với tài khoản hiện có.', 'Allow Google sign-in and linking with existing accounts.')}</p>
            </div>
          </div>
          ${gBadge}
        </div>
        <div class="panel-body">
          <div style="background:#f9fcfa;border:1px solid var(--line);border-radius:10px;padding:14px 16px;margin-bottom:16px;display:grid;gap:10px;font-size:12px;line-height:1.6;color:#2c4338">
            <div style="display:flex;align-items:flex-start;gap:10px">${stepNum(1)}<div>${t('Mở', 'Open')} <a href="https://console.cloud.google.com/apis/credentials" target="_blank" rel="noopener noreferrer" style="color:#186b4b;font-weight:650;text-decoration:underline">${t('Google Cloud Console → Credentials ↗', 'Google Cloud Console → Credentials ↗')}</a> → <strong>Create Credentials → OAuth client ID</strong> → ${t('chọn Application type là', 'select Application type')} <strong>Web application</strong>.</div></div>
            <div style="display:flex;align-items:flex-start;gap:10px">${stepNum(2)}<div style="min-width:0;flex:1"><div>${t('Mục <strong>Authorized JavaScript origins</strong>: bấm <strong>+ Add URI</strong> và dán:', 'Under <strong>Authorized JavaScript origins</strong>, click <strong>+ Add URI</strong> and paste:')}</div><div class="code-line" style="margin-top:6px;background:#fff"><code>${esc(originUrl)}</code><button type="button" class="button small" id="zm-copy-gorigin">${t('Sao chép', 'Copy')}</button></div></div></div>
            <div style="display:flex;align-items:flex-start;gap:10px">${stepNum(3)}<div style="min-width:0;flex:1"><div>${t('Mục <strong>Authorized redirect URIs</strong>: bấm <strong>+ Add URI</strong> và dán:', 'Under <strong>Authorized redirect URIs</strong>, click <strong>+ Add URI</strong> and paste:')}</div><div class="code-line" style="margin-top:6px;background:#fff"><code>${esc(callbackUrl)}</code><button type="button" class="button small" id="zm-copy-gcb">${t('Sao chép', 'Copy')}</button></div></div></div>
            <div style="display:flex;align-items:flex-start;gap:10px">${stepNum(4)}<div>${t('Bấm <strong>Create</strong>, copy <strong>Client ID</strong> + <strong>Client Secret</strong> vào form bên dưới rồi bấm <strong>Lưu cấu hình Google</strong>.', 'Click <strong>Create</strong>, paste <strong>Client ID</strong> + <strong>Client Secret</strong> below, then click <strong>Save Google settings</strong>.')}<br><small style="color:var(--muted)">${t('Lưu ý: Nếu app Google ở trạng thái Testing, vào <strong>OAuth consent screen → Audience</strong> thêm email vào <strong>Test users</strong> hoặc bấm <strong>Publish App</strong>.', 'Note: If your Google app is in Testing mode, add your email under <strong>OAuth consent screen → Audience → Test users</strong> or click <strong>Publish App</strong>.')}</small></div></div>
          </div>
          ${g.from_env ? `<p class="callout warn" style="margin-bottom:12px">${t('Đang dùng biến môi trường GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET.', 'Currently overridden by GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET env vars.')}</p>` : ''}
          <form id="zm-google-oauth-form">
            <div class="form-grid">
              <label class="field"><span>Google Client ID</span><input name="client_id" value="${esc(g.client_id || '')}" placeholder="1234567890-xxxx.apps.googleusercontent.com"></label>
              <label class="field"><span>Google Client Secret</span><input name="client_secret" type="text" autocomplete="off" value="${esc(g.client_secret || '')}" placeholder="GOCSPX-..."></label>
            </div>
            <p class="form-error" role="alert" hidden></p>
            <div class="actions" style="margin-top:12px;align-items:center">
              <button type="submit" class="button primary small">${t('Lưu cấu hình Google', 'Save Google settings')}</button>
              ${linkAction}
              ${googleMsg ? `<span class="badge ok">${esc(googleMsg)}</span>` : ''}
            </div>
          </form>
        </div>
      </section>
      <section class="panel">
        <div class="panel-head">
          <div>
            <h2>${t('Cấu hình gửi Email (SMTP)', 'Email Settings (SMTP)')}</h2>
            <p>${t('Gửi mã OTP 6 số qua email khi người dùng quên mật khẩu.', 'Send 6-digit OTP verification codes for password reset.')}</p>
          </div>
          ${sBadge}
        </div>
        <div class="panel-body">
          <div class="callout" style="margin-bottom:14px">
            ${t('Nếu dùng Gmail, điền Host <code>smtp.gmail.com</code>, Port <code>587</code> và tạo <strong>App Password</strong> tại:', 'For Gmail, use Host <code>smtp.gmail.com</code>, Port <code>587</code> and create an <strong>App Password</strong> at:')}
            <a href="https://myaccount.google.com/apppasswords" target="_blank" rel="noopener noreferrer" style="color:#186b4b;font-weight:650;text-decoration:underline">${t('Google App Passwords ↗', 'Google App Passwords ↗')}</a>
          </div>
          ${s.from_env ? `<p class="callout warn" style="margin-bottom:12px">${t('Đang dùng biến môi trường SMTP_HOST / SMTP_USER / SMTP_PASSWORD.', 'Currently overridden by SMTP_* env vars.')}</p>` : ''}
          <form id="zm-smtp-form">
            <div class="form-grid">
              <label class="field"><span>SMTP Host</span><input name="host" value="${esc(s.host || 'smtp.gmail.com')}" placeholder="smtp.gmail.com"></label>
              <label class="field"><span>SMTP Port</span><input name="port" type="number" min="1" max="65535" value="${esc(s.port || 587)}"></label>
              <label class="field"><span>${t('Email đăng nhập SMTP', 'SMTP Username')}</span><input name="user" value="${esc(s.user || '')}" placeholder="yourname@gmail.com"></label>
              <label class="field"><span>${t('Mật khẩu / App Password', 'Password / App Password')}</span><input name="password" type="text" autocomplete="off" value="${esc(s.password || '')}" placeholder="xxxx xxxx xxxx xxxx"></label>
              <label class="field wide"><span>${t('Email hiển thị (From)', 'From Email')}</span><input name="from_email" value="${esc(s.from_email || '')}" placeholder="ZM Manager <yourname@gmail.com>"></label>
            </div>
            <p class="form-error" role="alert" hidden></p>
            <div class="actions" style="margin-top:12px;align-items:center">
              <button type="submit" class="button primary small">${t('Lưu cấu hình SMTP', 'Save SMTP')}</button>
              ${smtpMsg ? `<span class="badge ok">${esc(smtpMsg)}</span>` : ''}
            </div>
          </form>
        </div>
      </section>`;

    const flashCopy = (btn, label) => {
      const orig = btn.textContent;
      btn.textContent = label;
      setTimeout(() => { btn.textContent = orig; }, 1800);
    };
    const copyOriginBtn = container.querySelector('#zm-copy-gorigin');
    if (copyOriginBtn) copyOriginBtn.onclick = () => {
      navigator.clipboard?.writeText(originUrl);
      flashCopy(copyOriginBtn, t('Đã chép ✓', 'Copied ✓'));
    };
    const copyCbBtn = container.querySelector('#zm-copy-gcb');
    if (copyCbBtn) copyCbBtn.onclick = () => {
      navigator.clipboard?.writeText(callbackUrl);
      flashCopy(copyCbBtn, t('Đã chép ✓', 'Copied ✓'));
    };

    const linkBtn = container.querySelector('#zm-google-link-btn');
    const callPyBridge = (fn, args = []) => {
      if (window.pywebview?.api?.[fn]) return window.pywebview.api[fn](...args);
      const id = String(Date.now()) + Math.random().toString(36).slice(2, 6);
      if (window.pywebview?._jsApiCallback) { window.pywebview._jsApiCallback(fn, args, id); return { ok: true }; }
      if (window.webkit?.messageHandlers?.jsBridge) { window.webkit.messageHandlers.jsBridge.postMessage(JSON.stringify({ funcName: fn, params: args, id })); return { ok: true }; }
      if (window.chrome?.webview?.postMessage && window.pywebview) { window.chrome.webview.postMessage([fn, JSON.stringify(args), id]); return { ok: true }; }
      return null;
    };
    const openExt = (window.pywebview?.api?.open_external || window.pywebview?._jsApiCallback || window.webkit?.messageHandlers?.jsBridge || (window.chrome?.webview?.postMessage && window.pywebview))
      ? (u => callPyBridge('open_external', [u]))
      : (window.zmAndroid?.openExternal
        ? (u => ({ ok: Boolean(window.zmAndroid.openExternal(u)) }))
        : (window.webkit?.messageHandlers?.zmOpenExternal
          ? (u => { window.webkit.messageHandlers.zmOpenExternal.postMessage(u); return { ok: true }; })
          : null));
    if (linkBtn && openExt) {
      linkBtn.onclick = async ev => {
        ev.preventDefault();
        try {
          const { ticket } = await req('/api/auth/google/desktop-ticket', 'POST', {});
          const nonce = (crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).slice(2) + Date.now());
          const url = location.origin + '/api/auth/google/login?link_ticket=' + encodeURIComponent(ticket) + '&desktop_nonce=' + encodeURIComponent(nonce);
          await openExt(url);
          draw(t('Đang mở trình duyệt để liên kết Google…', 'Opening browser to link Google…'), '');
          const started = Date.now();
          const poll = async () => {
            if (Date.now() - started > 180000) {
              draw('', '', t('Hết thời gian chờ liên kết Google.', 'Google link timed out.'));
              return;
            }
            const res = await fetch('/api/auth/google/desktop-poll?nonce=' + encodeURIComponent(nonce), { headers: { 'X-MongoDB-Manager': '1' } });
            const data = await res.json().catch(() => ({}));
            if (data.status === 'ok') {
              try { await callPyBridge('focus_app'); } catch {}
              usersState = await req('/api/users').catch(() => ({ users: [] }));
              draw(t('Đã liên kết tài khoản Google.', 'Google account linked.'), '');
              return;
            }
            if (data.status === 'error' || !res.ok) {
              draw('', '', data.detail || t('Liên kết Google thất bại.', 'Google link failed.'));
              return;
            }
            setTimeout(poll, 1200);
          };
          setTimeout(poll, 1200);
        } catch (err) {
          draw('', '', err.message);
        }
      };
    }

    const gForm = container.querySelector('#zm-google-oauth-form');
    gForm.onsubmit = async ev => {
      ev.preventDefault();
      const btn = gForm.querySelector('button[type="submit"]');
      const origText = btn ? btn.textContent : '';
      const errEl = gForm.querySelector('.form-error');
      if (errEl) { errEl.textContent = ''; errEl.hidden = true; }
      if (btn) { btn.disabled = true; btn.textContent = t('Đang lưu…', 'Saving…'); }
      try {
        await req('/api/auth/settings', 'POST', {
          allow_registration: cfg.allow_registration,
          google_client_id: gForm.elements.client_id.value.trim(),
          google_client_secret: gForm.elements.client_secret.value.trim(),
          google_allowed_emails: '',
        });
        cfg = await req('/api/auth/settings');
        const msg = t('Đã lưu cấu hình Google OAuth.', 'Saved Google OAuth settings.');
        notifyToast(msg);
        draw(msg, '');
      } catch (err) {
        if (errEl) { errEl.textContent = err.message; errEl.hidden = false; }
        notifyToast(err.message, true);
      } finally {
        if (btn) { btn.disabled = false; btn.textContent = origText; }
      }
    };

    const sForm = container.querySelector('#zm-smtp-form');
    sForm.onsubmit = async ev => {
      ev.preventDefault();
      const btn = sForm.querySelector('button[type="submit"]');
      const origText = btn ? btn.textContent : '';
      const errEl = sForm.querySelector('.form-error');
      if (errEl) { errEl.textContent = ''; errEl.hidden = true; }
      if (btn) { btn.disabled = true; btn.textContent = t('Đang lưu…', 'Saving…'); }
      try {
        await req('/api/auth/settings', 'POST', {
          allow_registration: cfg.allow_registration,
          smtp_host: sForm.elements.host.value.trim(),
          smtp_port: Number(sForm.elements.port.value || 587),
          smtp_user: sForm.elements.user.value.trim(),
          smtp_password: sForm.elements.password.value.trim(),
          smtp_from: sForm.elements.from_email.value.trim(),
        });
        cfg = await req('/api/auth/settings');
        const msg = t('Đã lưu cấu hình Email (SMTP).', 'Saved SMTP settings.');
        notifyToast(msg);
        draw('', msg);
      } catch (err) {
        if (errEl) { errEl.textContent = err.message; errEl.hidden = false; }
        notifyToast(err.message, true);
      } finally {
        if (btn) { btn.disabled = false; btn.textContent = origText; }
      }
    };
  };

  draw();
};

window.zmChangePasswordPage = async function ({ container, csrfToken, auth, en = false }) {
  const t = (vi, e) => (en ? e : vi);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const isDemo = localStorage.getItem('mongo-manager-demo') === 'true';
  const roleLabel = window.zmWorkspaceHelper ? window.zmWorkspaceHelper.roleLabel(auth?.role, en) : (auth?.role || 'User');
  const notifyToast = (msg, isErr = false) => {
    if (typeof toast === 'function') toast(msg, isErr);
    else if (typeof vpsToast === 'function') vpsToast(msg, isErr);
  };
  const eyeSvg = '<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/></svg>';
  const pwInput = (name, ac, req = true, minLen = 0) =>
    `<span class="password-control"><input name="${name}" type="password" autocomplete="${ac}" ${req ? 'required' : ''} ${minLen ? `minlength="${minLen}"` : ''} maxlength="1000"><button type="button" class="zm-pw-eye" aria-pressed="false" aria-label="${t('Hiện mật khẩu', 'Show password')}">${eyeSvg}</button></span>`;

  if (isDemo) {
    container.innerHTML = `<section class="panel"><div class="panel-head"><div><h2>${t('Đổi mật khẩu', 'Change password')}</h2><p>${t('Cập nhật mật khẩu đăng nhập tài khoản ZM Manager.', 'Update your ZM Manager sign-in password.')}</p></div><span class="badge">${t('Xem thử', 'Demo')}</span></div><div class="panel-body"><div class="callout neutral">${t('Chế độ xem thử không hỗ trợ đổi mật khẩu. Hãy chuyển sang dữ liệu thật để quản lý tài khoản.', 'Password changes are disabled in Demo mode. Switch to live data to manage your account.')}</div></div></section>`;
    return;
  }

  const drawForm = () => {
    container.innerHTML = `<section class="panel" style="max-width:640px">
      <div class="panel-head">
        <div>
          <h2>${t('Đổi mật khẩu tài khoản', 'Change account password')}</h2>
          <p>${t('Sau khi đổi mật khẩu, tất cả phiên đang đăng nhập của tài khoản này sẽ tự động đăng xuất và hệ thống cấp mã khôi phục mới.', 'After changing your password, all active sessions for this account will be signed out and a new recovery code will be issued.')}</p>
        </div>
        <span class="badge dark">${esc(roleLabel)}</span>
      </div>
      <div class="panel-body">
        <form id="zm-change-password-form">
          <div class="form-grid">
            <label class="field wide">
              <span>${t('Tên đăng nhập', 'Username')}</span>
              <input name="username" type="text" autocomplete="username" required maxlength="80" value="${esc(auth?.username || '')}">
              <small>${t('Giữ nguyên nếu bạn chỉ muốn đổi mật khẩu.', 'Leave unchanged if you only want to change your password.')}</small>
            </label>
            <label class="field wide">
              <span>${t('Mật khẩu hiện tại', 'Current password')}</span>
              ${pwInput('current_password', 'current-password', true, 0)}
            </label>
            <label class="field">
              <span>${t('Mật khẩu mới', 'New password')}</span>
              ${pwInput('password', 'new-password', true, 6)}
              <small>${t('Ít nhất 6 ký tự.', 'At least 6 characters.')}</small>
            </label>
            <label class="field">
              <span>${t('Nhập lại mật khẩu mới', 'Confirm new password')}</span>
              ${pwInput('repeat', 'new-password', true, 6)}
            </label>
          </div>
          <p class="form-error" role="alert" hidden style="margin-top:10px"></p>
          <div class="actions" style="margin-top:16px">
            <button type="submit" class="button primary" data-tone="configure">${t('Đổi mật khẩu', 'Change password')}</button>
          </div>
        </form>
      </div>
    </section>`;

    container.querySelectorAll('.zm-pw-eye').forEach(btn => {
      btn.onclick = () => {
        const input = btn.previousElementSibling;
        const reveal = input.type === 'password';
        input.type = reveal ? 'text' : 'password';
        btn.setAttribute('aria-pressed', String(reveal));
        btn.setAttribute('aria-label', reveal ? t('Ẩn mật khẩu', 'Hide password') : t('Hiện mật khẩu', 'Show password'));
      };
    });

    const form = container.querySelector('#zm-change-password-form');
    form.onsubmit = async ev => {
      ev.preventDefault();
      const errEl = form.querySelector('.form-error');
      const submitBtn = form.querySelector('button[type="submit"]');
      const origText = submitBtn ? submitBtn.textContent : '';
      if (errEl) { errEl.textContent = ''; errEl.hidden = true; }
      const username = (form.elements.username.value || '').trim();
      const current_password = form.elements.current_password.value || '';
      const password = form.elements.password.value || '';
      const repeat = form.elements.repeat.value || '';
      if (password.length < 6) {
        if (errEl) { errEl.textContent = t('Mật khẩu mới cần ít nhất 6 ký tự.', 'New password must be at least 6 characters.'); errEl.hidden = false; }
        return;
      }
      if (password !== repeat) {
        if (errEl) { errEl.textContent = t('Hai mật khẩu mới chưa khớp.', 'New passwords do not match.'); errEl.hidden = false; }
        return;
      }
      if (submitBtn) { submitBtn.disabled = true; submitBtn.textContent = t('Đang lưu…', 'Saving…'); }
      try {
        const res = await fetch('/api/auth/account', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-MongoDB-Manager': '1', 'X-CSRF-Token': csrfToken || '' },
          body: JSON.stringify({ username, current_password, password }),
        });
        const data = await res.json().catch(() => ({}));
        if (res.status === 401) { managerLogin(); return; }
        if (!res.ok) throw new Error(typeof data.detail === 'string' ? data.detail : 'HTTP ' + res.status);
        window.zmUiCache?.clearAll();
        const msg = t('Đã đổi mật khẩu thành công.', 'Password changed successfully.');
        notifyToast(msg);
        drawSuccess(data.recovery_code || '');
      } catch (err) {
        if (errEl) { errEl.textContent = err.message; errEl.hidden = false; }
        notifyToast(err.message, true);
        if (submitBtn) { submitBtn.disabled = false; submitBtn.textContent = origText; }
      }
    };
  };

  const drawSuccess = recoveryCode => {
    const nextUrl = '/login?' + new URLSearchParams({ next: location.pathname });
    container.innerHTML = `<section class="panel" style="max-width:640px">
      <div class="panel-head">
        <div>
          <h2>${t('Đã đổi mật khẩu thành công', 'Password updated')}</h2>
          <p>${t('Phiên đăng nhập cũ đã được thu hồi. Lưu mã khôi phục bên dưới rồi đăng nhập lại bằng mật khẩu mới.', 'Your previous session has been revoked. Save the recovery code below and sign in again with your new password.')}</p>
        </div>
        <span class="badge ok">${t('Hoàn tất', 'Done')}</span>
      </div>
      <div class="panel-body">
        ${recoveryCode ? `<div class="callout" style="margin-bottom:14px">
          <strong>${t('Mã khôi phục mới (chỉ hiển thị một lần)', 'New recovery code (shown only once)')}</strong>
          <div class="recovery-copy" style="margin-top:8px;margin-bottom:0">
            <code id="zm-pw-recovery-code">${esc(recoveryCode)}</code>
            <button type="button" class="button small" id="zm-pw-copy-code">${t('Sao chép', 'Copy')}</button>
          </div>
        </div>` : ''}
        <div class="actions">
          <a href="${esc(nextUrl)}" class="button primary">${t('Đăng nhập lại →', 'Sign in again →')}</a>
        </div>
      </div>
    </section>`;
    const copyBtn = container.querySelector('#zm-pw-copy-code');
    if (copyBtn) {
      copyBtn.onclick = async () => {
        try {
          await navigator.clipboard.writeText(recoveryCode);
          copyBtn.textContent = t('Đã sao chép ✓', 'Copied ✓');
        } catch {
          const codeEl = container.querySelector('#zm-pw-recovery-code');
          if (codeEl) {
            const range = document.createRange();
            range.selectNodeContents(codeEl);
            const sel = window.getSelection();
            sel.removeAllRanges();
            sel.addRange(range);
          }
          copyBtn.textContent = t('Nhấn Ctrl+C hoặc ⌘C', 'Press Ctrl+C or ⌘C');
        }
      };
    }
  };

  drawForm();
};
