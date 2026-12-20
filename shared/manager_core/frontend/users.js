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
  const selectedIds = new Set();
  const activeTarget = window.zmWorkspaceHelper.getTarget();
  const isAdmin = auth?.role === 'admin';

  // Self-contained modal dialog so actions never jump to the top of the page (works on both MongoDB & VPS views).
  const openUserModal = ({ title, bodyHtml, confirmLabel, confirmClass = 'primary', confirmTone = '', onConfirm }) => {
    let dlg = document.getElementById('zm-user-dialog');
    if (!dlg) {
      dlg = document.createElement('dialog');
      dlg.id = 'zm-user-dialog';
      dlg.style.cssText = 'padding:0;border:1px solid var(--line,#dce5df);border-radius:14px;width:min(440px,calc(100vw - 28px));max-height:85dvh;box-shadow:0 20px 50px rgba(16,36,24,.22);overflow:hidden';
      document.body.append(dlg);
    }
    dlg.innerHTML = `<form id="zm-udlg-form" style="display:flex;flex-direction:column;max-height:85dvh;margin:0;background:#fff">
      <div class="modal-header" style="display:flex;align-items:center;justify-content:space-between;padding:15px 20px;border-bottom:1px solid var(--line,#e7eee9)">
        <h2 style="margin:0;font-size:16px">${title}</h2>
        <button type="button" class="button small" id="zm-udlg-x" aria-label="${t('Đóng', 'Close')}" style="min-width:28px;padding:4px 8px">✕</button>
      </div>
      <div class="modal-body" style="padding:16px 20px;overflow-y:auto;display:grid;gap:12px">
        ${bodyHtml}
        <p id="zm-udlg-err" role="alert" style="margin:0;color:var(--red,#b42318);font-size:12px" hidden></p>
      </div>
      <div class="modal-footer" style="display:flex;justify-content:flex-end;gap:8px;padding:12px 20px;border-top:1px solid var(--line,#e7eee9);background:#fafcfa">
        <button type="button" class="button small" id="zm-udlg-cancel">${t('Hủy', 'Cancel')}</button>
        <button type="submit" class="button small ${confirmClass}" ${confirmTone ? `data-tone="${confirmTone}"` : ''} id="zm-udlg-ok">${confirmLabel}</button>
      </div>
    </form>`;
    const close = () => { if (dlg.open) dlg.close(); };
    dlg.querySelector('#zm-udlg-x').onclick = close;
    dlg.querySelector('#zm-udlg-cancel').onclick = close;
    dlg.querySelector('#zm-udlg-form').onsubmit = async ev => {
      ev.preventDefault();
      const okBtn = dlg.querySelector('#zm-udlg-ok');
      const errEl = dlg.querySelector('#zm-udlg-err');
      errEl.hidden = true; errEl.textContent = '';
      okBtn.disabled = true;
      try {
        await onConfirm(dlg);
        close();
      } catch (err) {
        errEl.textContent = err?.message || String(err);
        errEl.hidden = false;
      } finally {
        okBtn.disabled = false;
      }
    };
    if (!dlg.open) dlg.showModal();
    const firstInput = dlg.querySelector('input:not([type=checkbox]), select');
    if (firstInput) setTimeout(() => firstInput.focus(), 30);
    return dlg;
  };

  const getBulkBar = () => {
    let bar = document.getElementById('zm-u-bulk-bar');
    if (!bar) {
      bar = document.createElement('div');
      bar.id = 'zm-u-bulk-bar';
      bar.style.cssText = 'position:fixed;left:50%;bottom:20px;transform:translateX(-50%);z-index:90;display:none;align-items:center;gap:8px;flex-wrap:wrap;padding:9px 14px;border-radius:999px;background:#173524;color:#f3faf5;box-shadow:0 12px 32px rgba(14,34,22,.32);border:1px solid rgba(255,255,255,.14);font-size:12.5px;max-width:calc(100vw - 24px)';
      document.body.append(bar);
    }
    return bar;
  };

  const hideBulkBar = () => {
    const bar = document.getElementById('zm-u-bulk-bar');
    if (bar) bar.style.display = 'none';
  };

  // Auto-hide floating bar if user navigates away from Users view.
  const detachObserver = new MutationObserver(() => {
    if (!container.isConnected || !container.querySelector('#zm-u-pick-all')) {
      hideBulkBar();
      detachObserver.disconnect();
    }
  });
  detachObserver.observe(document.body, { childList: true, subtree: true });

  const manageableUsers = () => state.users.filter(u => u.id !== auth.user_id && (isAdmin || u.role === 'user'));

  const syncBulkBar = () => {
    const validIds = new Set(manageableUsers().map(u => u.id));
    for (const id of [...selectedIds]) if (!validIds.has(id)) selectedIds.delete(id);
    const count = selectedIds.size;
    const bar = getBulkBar();
    const pickAll = container.querySelector('#zm-u-pick-all');
    if (pickAll) {
      const total = validIds.size;
      pickAll.checked = total > 0 && count === total;
      pickAll.indeterminate = count > 0 && count < total;
    }
    if (!count || !container.isConnected) {
      bar.style.display = 'none';
      return;
    }
    bar.style.display = 'flex';
    bar.innerHTML = `<span style="font-weight:600;padding:0 4px">${t('Đã chọn', 'Selected')} <strong>${count}</strong></span>
      <button type="button" class="button small" id="zm-ub-lock" style="height:28px;min-height:28px;background:rgba(255,255,255,.12);color:#fff;border-color:rgba(255,255,255,.22)">${t('Khóa', 'Lock')}</button>
      <button type="button" class="button small" id="zm-ub-unlock" style="height:28px;min-height:28px;background:rgba(255,255,255,.12);color:#fff;border-color:rgba(255,255,255,.22)">${t('Mở khóa', 'Unlock')}</button>
      <button type="button" class="button small danger" data-tone="remove" id="zm-ub-del" style="height:28px;min-height:28px">${t('Xóa', 'Delete')} (${count})</button>
      <button type="button" class="button small" id="zm-ub-clear" title="${t('Bỏ chọn', 'Clear')}" style="height:28px;min-height:28px;padding:0 9px;background:transparent;color:#cde4d5;border-color:transparent">✕</button>`;

    const pickedUsers = () => state.users.filter(u => selectedIds.has(u.id));
    bar.querySelector('#zm-ub-clear').onclick = () => {
      selectedIds.clear();
      container.querySelectorAll('.zm-u-pick').forEach(cb => { cb.checked = false; });
      syncBulkBar();
    };
    bar.querySelector('#zm-ub-lock').onclick = async () => {
      const items = pickedUsers();
      try {
        await Promise.all(items.map(u => req('/api/users/' + encodeURIComponent(u.id), 'PATCH', { active: false })));
        selectedIds.clear();
        state = await req('/api/users');
        draw(t(`Đã khóa ${items.length} tài khoản.`, `Locked ${items.length} accounts.`));
      } catch (err) { draw('', err.message); }
    };
    bar.querySelector('#zm-ub-unlock').onclick = async () => {
      const items = pickedUsers();
      try {
        await Promise.all(items.map(u => req('/api/users/' + encodeURIComponent(u.id), 'PATCH', { active: true })));
        selectedIds.clear();
        state = await req('/api/users');
        draw(t(`Đã mở khóa ${items.length} tài khoản.`, `Unlocked ${items.length} accounts.`));
      } catch (err) { draw('', err.message); }
    };
    bar.querySelector('#zm-ub-del').onclick = () => {
      const items = pickedUsers();
      const previewNames = items.slice(0, 8).map(u => `<code>${esc(u.username)}</code>`).join(', ')
        + (items.length > 8 ? ` +${items.length - 8}` : '');
      openUserModal({
        title: t(`Xóa ${items.length} tài khoản`, `Delete ${items.length} accounts`),
        bodyHtml: `<p style="margin:0;font-size:13px;line-height:1.5">${t('Bạn có chắc muốn xóa vĩnh viễn các tài khoản sau?', 'Permanently delete the following accounts?')}<br>${previewNames}</p>
          <label style="display:flex;align-items:center;gap:8px;font-size:12.5px;cursor:pointer"><input type="checkbox" id="zm-del-data"> ${t('Xóa luôn dữ liệu workspace của các tài khoản này', 'Also delete workspace data for these accounts')}</label>`,
        confirmLabel: t(`Xóa ${items.length} tài khoản`, `Delete ${items.length}`),
        confirmClass: 'danger',
        confirmTone: 'remove',
        onConfirm: async dlg => {
          const delData = dlg.querySelector('#zm-del-data').checked ? 'true' : 'false';
          for (const u of items) {
            await req('/api/users/' + encodeURIComponent(u.id) + '?delete_data=' + delData, 'DELETE');
            if (activeTarget === u.id) sessionStorage.removeItem(window.zmWorkspaceHelper.KEY);
          }
          selectedIds.clear();
          state = await req('/api/users');
          draw(t(`Đã xóa ${items.length} tài khoản.`, `Deleted ${items.length} accounts.`));
        },
      });
    };
  };

  const draw = (notice = '', error = '') => {
    const roleOpts = isAdmin
      ? `<option value="user">User</option><option value="manager">${t('Quản trị', 'Manager')}</option><option value="admin">Admin</option>`
      : `<option value="user">User</option>`;

    const rows = state.users.map((u, idx) => {
      const isSelf = u.id === auth.user_id;
      const canManage = isAdmin || u.role === 'user';
      const selectable = !isSelf && canManage;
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
      const checkCell = selectable
        ? `<input type="checkbox" class="zm-u-pick" value="${esc(u.id)}" ${selectedIds.has(u.id) ? 'checked' : ''} aria-label="${esc(u.username)}">`
        : '';
      return `<tr><td style="width:32px">${checkCell}</td><td class="row-number">${idx + 1}</td><td><strong>${esc(u.username)}</strong>${isSelf ? ` <small style="color:var(--muted)">(${t('Bạn', 'You')})</small>` : ''}${(meta || googleTag) ? `<br><small style="color:var(--muted);font-size:11px">${esc(meta)}${googleTag}</small>` : ''}</td><td>${roleCell}</td><td>${statusBadge}</td><td>${actions}</td></tr>`;
    }).join('');

    container.innerHTML = `<section class="panel" style="margin-bottom:70px">
      <div class="panel-head">
        <div><h2>${t('Danh sách người dùng', 'Users')} (${state.users.length})</h2><p>${t('Mỗi tài khoản có workspace cụm MongoDB và VPS riêng.', 'Each account has its own MongoDB and VPS workspace.')}</p></div>
        <div class="actions" style="align-items:center">
          ${isAdmin ? `<label style="display:inline-flex;align-items:center;gap:6px;font-size:12px;color:var(--ink);cursor:pointer;padding:0 6px"><input type="checkbox" id="zm-allow-reg" ${state.allow_registration ? 'checked' : ''}><span>${t('Cho phép tự đăng ký', 'Self-registration')}</span></label>` : ''}
          <button type="button" class="button primary small" data-tone="create" id="zm-toggle-create">+ ${t('Tạo tài khoản', 'Create user')}</button>
        </div>
      </div>
      <div style="padding:8px 22px;background:#f8fbf9;border-bottom:1px solid var(--line);font-size:12px;color:var(--muted)">
        <strong>Admin</strong>: ${t('toàn quyền & bật tự đăng ký', 'full access & registration')} ·
        <strong>${t('Quản trị', 'Manager')}</strong>: ${t('quản lý & mở Workspace của User', 'manage & open User workspaces')} ·
        <strong>User</strong>: ${t('chỉ dùng Workspace riêng (không thấy tab này)', 'own workspace only (tab hidden)')}
      </div>
      ${notice ? `<div class="callout" style="margin:12px 16px 0">${notice}</div>` : ''}
      ${error ? `<div class="callout error" style="margin:12px 16px 0">${esc(error)}</div>` : ''}
      <div class="table-wrap"><table>
        <thead><tr><th style="width:32px"><input type="checkbox" id="zm-u-pick-all" aria-label="${t('Chọn tất cả', 'Select all')}"></th><th>#</th><th>USERNAME</th><th>${t('VAI TRÒ', 'ROLE')}</th><th>${t('TRẠNG THÁI', 'STATUS')}</th><th>${t('THAO TÁC', 'ACTIONS')}</th></tr></thead>
        <tbody>${rows}</tbody>
      </table></div>
    </section>`;

    container.querySelector('#zm-toggle-create').onclick = () => {
      openUserModal({
        title: t('Tạo tài khoản mới', 'Create new account'),
        bodyHtml: `<label class="field">Username<input id="zm-new-uname" required placeholder="username" autocomplete="off"></label>
          <label class="field">${t('Mật khẩu (≥6 ký tự)', 'Password (≥6 chars)')}<input id="zm-new-upass" type="password" required minlength="6" placeholder="••••••" autocomplete="new-password"></label>
          <label class="field">${t('Vai trò', 'Role')}<select id="zm-new-urole">${roleOpts}</select></label>`,
        confirmLabel: '+ ' + t('Tạo tài khoản', 'Create'),
        confirmTone: 'create',
        onConfirm: async dlg => {
          const username = dlg.querySelector('#zm-new-uname').value.trim();
          const password = dlg.querySelector('#zm-new-upass').value;
          const role = dlg.querySelector('#zm-new-urole').value;
          const res = await req('/api/users', 'POST', { username, password, role });
          state = await req('/api/users');
          draw(t('Đã tạo tài khoản ', 'Created account ') + `<strong>${esc(res.user.username)}</strong> · ${t('Mã khôi phục: ', 'Recovery code: ')}<code>${esc(res.recovery_code)}</code>`);
        },
      });
    };

    const pickAllEl = container.querySelector('#zm-u-pick-all');
    if (pickAllEl) {
      pickAllEl.onchange = () => {
        if (pickAllEl.checked) {
          for (const u of manageableUsers()) selectedIds.add(u.id);
        } else {
          selectedIds.clear();
        }
        container.querySelectorAll('.zm-u-pick').forEach(cb => { cb.checked = pickAllEl.checked; });
        syncBulkBar();
      };
    }

    container.querySelectorAll('.zm-u-pick').forEach(cb => {
      cb.onchange = () => {
        if (cb.checked) selectedIds.add(cb.value);
        else selectedIds.delete(cb.value);
        syncBulkBar();
      };
    });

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
        openUserModal({
          title: t('Đặt lại mật khẩu', 'Reset password'),
          bodyHtml: `<p style="margin:0;font-size:13px">${t('Đặt mật khẩu mới cho tài khoản', 'Set a new password for')} <strong>${esc(btn.dataset.name)}</strong>:</p>
            <label class="field">${t('Mật khẩu mới (≥6 ký tự)', 'New password (≥6 chars)')}<input id="zm-reset-pw" type="password" required minlength="6" placeholder="••••••" autocomplete="new-password"></label>`,
          confirmLabel: t('Xác nhận', 'Confirm'),
          onConfirm: async dlg => {
            const pw = dlg.querySelector('#zm-reset-pw').value;
            const r = await req('/api/users/' + encodeURIComponent(btn.dataset.id), 'PATCH', { password: pw });
            draw(t('Đã đặt lại mật khẩu. Mã khôi phục mới: ', 'Password reset. New recovery code: ') + `<code>${esc(r.recovery_code)}</code>`);
          },
        });
      };
    }

    for (const btn of container.querySelectorAll('.zm-u-del')) {
      btn.onclick = () => {
        openUserModal({
          title: t('Xóa tài khoản', 'Delete account'),
          bodyHtml: `<p style="margin:0;font-size:13px">${t('Bạn có chắc muốn xóa tài khoản', 'Permanently delete account')} <strong>${esc(btn.dataset.name)}</strong>?</p>
            <label style="display:flex;align-items:center;gap:8px;font-size:12.5px;cursor:pointer"><input type="checkbox" id="zm-del-data"> ${t('Xóa luôn dữ liệu workspace', 'Also delete workspace data')}</label>`,
          confirmLabel: t('Xóa vĩnh viễn', 'Delete'),
          confirmClass: 'danger',
          confirmTone: 'remove',
          onConfirm: async dlg => {
            const delData = dlg.querySelector('#zm-del-data').checked ? 'true' : 'false';
            await req('/api/users/' + encodeURIComponent(btn.dataset.id) + '?delete_data=' + delData, 'DELETE');
            selectedIds.delete(btn.dataset.id);
            if (activeTarget === btn.dataset.id) sessionStorage.removeItem(window.zmWorkspaceHelper.KEY);
            state = await req('/api/users');
            draw(t('Đã xóa tài khoản.', 'Account deleted.'));
          },
        });
      };
    }

    syncBulkBar();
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
              <label class="field"><span>Google Client Secret</span><input name="client_secret" type="password" autocomplete="new-password" value="" placeholder="${g.has_secret ? t('•••••••• (đã lưu, để trống để giữ nguyên)', '•••••••• (saved, leave blank to keep)') : 'GOCSPX-...'}"></label>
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
              <label class="field"><span>${t('Mật khẩu / App Password', 'Password / App Password')}</span><input name="password" type="password" autocomplete="new-password" value="" placeholder="${s.has_password ? t('•••••••• (đã lưu, để trống để giữ nguyên)', '•••••••• (saved, leave blank to keep)') : 'xxxx xxxx xxxx xxxx'}"></label>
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
          const { nonce, poll_secret: pollSecret } = await req('/api/auth/google/desktop-start', 'POST', {});
          const url = location.origin + '/api/auth/google/login?link_ticket=' + encodeURIComponent(ticket) + '&desktop_nonce=' + encodeURIComponent(nonce);
          await openExt(url);
          draw(t('Đang mở trình duyệt để liên kết Google…', 'Opening browser to link Google…'), '');
          const started = Date.now();
          const poll = async () => {
            if (Date.now() - started > 180000) {
              draw('', '', t('Hết thời gian chờ liên kết Google.', 'Google link timed out.'));
              return;
            }
            const res = await fetch('/api/auth/google/desktop-poll?nonce=' + encodeURIComponent(nonce), { headers: { 'X-MongoDB-Manager': '1', 'X-OAuth-Poll-Secret': pollSecret } });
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
