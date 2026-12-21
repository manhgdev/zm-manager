// Deploy & Web Apps management: Git clone/pull, archive/folder upload, auto-detect, build & runtime control.
const DEPLOY_PRESETS = {
  node_ssr: {
    label: ['Node.js / Bun (API / SSR)', 'Node.js / Bun (API / SSR)'],
    pm: 'npm',
    runtime: 'pm2',
    install: 'npm install',
    build: 'npm run build',
    start: 'npm run start',
    output: '.',
    port: 3000,
    nginxKind: 'proxy',
  },
  spa: {
    label: ['Frontend SPA (React / Vite / Vue)', 'Frontend SPA (React / Vite / Vue)'],
    pm: 'npm',
    runtime: 'none',
    install: 'npm install',
    build: 'npm run build',
    start: '',
    output: 'dist',
    port: 3000,
    nginxKind: 'spa',
  },
  static: {
    label: ['Web tĩnh (HTML / CSS / JS)', 'Static Website (HTML / CSS / JS)'],
    pm: 'none',
    runtime: 'none',
    install: '',
    build: '',
    start: '',
    output: '.',
    port: 80,
    nginxKind: 'static',
  },
  web_dev: {
    label: ['Web Dev Server (Hot Reload)', 'Web Dev Server (Hot Reload)'],
    pm: 'npm',
    runtime: 'systemd',
    install: 'npm install',
    build: '',
    start: 'npm run dev -- --host 127.0.0.1 --port ${PORT:-5173}',
    output: '.',
    port: 5173,
    nginxKind: 'proxy',
  },
  docker_compose: {
    label: ['Docker Compose', 'Docker Compose'],
    pm: 'none',
    runtime: 'docker_compose',
    install: '',
    build: '',
    start: '',
    output: '.',
    port: 3000,
    nginxKind: 'proxy',
  },
  dockerfile: {
    label: ['Dockerfile (Container)', 'Dockerfile (Container)'],
    pm: 'none',
    runtime: 'dockerfile',
    install: '',
    build: '',
    start: '',
    output: '.',
    port: 3000,
    nginxKind: 'proxy',
  },
  python: {
    label: ['Python Web (FastAPI / Django / Flask)', 'Python Web (FastAPI / Django / Flask)'],
    pm: 'pip',
    runtime: 'systemd',
    install: '.venv/bin/pip install -r requirements.txt',
    build: '',
    start: '.venv/bin/uvicorn main:app --host 127.0.0.1 --port ${PORT:-8000}',
    output: '.',
    port: 8000,
    nginxKind: 'proxy',
  },
  php: {
    label: ['PHP / Laravel (PHP-FPM)', 'PHP / Laravel (PHP-FPM)'],
    pm: 'composer',
    runtime: 'none',
    install: 'composer install --no-dev --optimize-autoloader',
    build: '',
    start: '',
    output: 'public',
    port: 80,
    nginxKind: 'PHP',
  },
  go: {
    label: ['Go Web / Binary', 'Go Web / Binary'],
    pm: 'go',
    runtime: 'systemd',
    install: 'go mod download',
    build: 'go build -o .zm-app-bin .',
    start: './.zm-app-bin',
    output: '.',
    port: 8080,
    nginxKind: 'proxy',
  },
  rust: {
    label: ['Rust (Actix / Axum / Cargo)', 'Rust (Actix / Axum / Cargo)'],
    pm: 'cargo',
    runtime: 'systemd',
    install: 'cargo fetch',
    build: 'cargo build --release',
    start: './target/release/app',
    output: '.',
    port: 8080,
    nginxKind: 'proxy',
  },
  java: {
    label: ['Java / Spring Boot', 'Java / Spring Boot'],
    pm: 'maven',
    runtime: 'systemd',
    install: 'mvn -B dependency:go-offline',
    build: 'mvn -B package -DskipTests',
    start: 'sh -c \'exec java -Dserver.port=${PORT:-8080} -jar "$(ls -t target/*.jar | grep -v original | head -n 1)"\'',
    output: '.',
    port: 8080,
    nginxKind: 'proxy',
  },
  dotnet: {
    label: ['C# / .NET (ASP.NET Core)', 'C# / .NET (ASP.NET Core)'],
    pm: 'dotnet',
    runtime: 'systemd',
    install: 'dotnet restore',
    build: 'dotnet publish -c Release -o .zm-publish',
    start: 'dotnet .zm-publish/App.dll --urls http://127.0.0.1:${PORT:-5000}',
    output: '.',
    port: 5000,
    nginxKind: 'proxy',
  },
  ruby: {
    label: ['Ruby / Rails / Sinatra', 'Ruby / Rails / Sinatra'],
    pm: 'bundler',
    runtime: 'systemd',
    install: 'bundle install',
    build: '',
    start: 'bundle exec puma -b tcp://127.0.0.1:${PORT:-3000}',
    output: '.',
    port: 3000,
    nginxKind: 'proxy',
  },
  deno: {
    label: ['Deno (Fresh / Hono / Oak)', 'Deno (Fresh / Hono / Oak)'],
    pm: 'deno',
    runtime: 'systemd',
    install: 'deno cache main.ts',
    build: '',
    start: 'deno task start',
    output: '.',
    port: 8000,
    nginxKind: 'proxy',
  },
  custom: {
    label: ['Tùy chỉnh (Custom)', 'Custom Commands'],
    pm: 'none',
    runtime: 'systemd',
    install: '',
    build: '',
    start: '',
    output: '.',
    port: 3000,
    nginxKind: 'proxy',
  },
};

function deployCommandsForPm(presetKey, pm) {
  if (presetKey === 'java') {
    if (pm === 'maven') {
      return {
        install: 'mvn -B dependency:go-offline',
        build: 'mvn -B package -DskipTests',
        start: 'sh -c \'exec java -Dserver.port=${PORT:-8080} -jar "$(ls -t target/*.jar | grep -v original | head -n 1)"\'',
      };
    }
    if (pm === 'gradle') {
      return {
        install: '',
        build: 'gradle build -x test',
        start: 'sh -c \'exec java -Dserver.port=${PORT:-8080} -jar "$(ls -t build/libs/*.jar | grep -v plain | head -n 1)"\'',
      };
    }
  }
  if (!['npm', 'bun', 'yarn', 'pnpm'].includes(pm)) return null;
  if (presetKey === 'node_ssr') {
    return {install: `${pm} install`, build: `${pm} run build`, start: `${pm} run start`};
  }
  if (presetKey === 'spa') {
    return {install: `${pm} install`, build: `${pm} run build`, start: ''};
  }
  if (presetKey === 'web_dev') {
    const sep = pm === 'npm' ? ' -- ' : ' ';
    return {install: `${pm} install`, build: '', start: `${pm} run dev${sep}--host 127.0.0.1 --port \${PORT:-5173}`};
  }
  return null;
}

function inferRepoNameFromGitUrl(url) {
  const raw = String(url || '').trim().replace(/\/+$/, '');
  if (!raw) return '';
  let host = '';
  let pathPart = '';
  const schemeIdx = raw.indexOf('://');
  if (schemeIdx !== -1) {
    const rest = raw.slice(schemeIdx + 3);
    const slashIdx = rest.indexOf('/');
    if (slashIdx === -1) return '';
    host = rest.slice(0, slashIdx).split('@').pop().split(':')[0].toLowerCase();
    pathPart = rest.slice(slashIdx + 1);
  } else if (raw.includes(':')) {
    const colonIdx = raw.indexOf(':');
    host = raw.slice(0, colonIdx).split('@').pop().toLowerCase();
    pathPart = raw.slice(colonIdx + 1);
  } else {
    return '';
  }
  const parts = pathPart.split('/').filter(Boolean);
  if (!parts.length) return '';
  const last = parts[parts.length - 1];
  if (['github.com', 'gitlab.com', 'bitbucket.org'].includes(host) && parts.length < 2 && !/\.git$/i.test(last)) {
    return '';
  }
  return last.replace(/\.git$/i, '').replace(/[^a-zA-Z0-9._-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80);
}

function inferArchiveProjectName(info, fallbackFilename) {
  let raw = info && info.has_single_root && info.single_root ? String(info.single_root) : String(fallbackFilename || (info && info.id) || '');
  raw = raw.replace(/\.(tar\.gz|tgz|tar|zip)$/i, '').replace(/-[0-9a-f]{8}$/i, '');
  return raw.replace(/[^a-zA-Z0-9._-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80);
}

function deployEncodeUtf8(str) {
  return new TextEncoder().encode(str || '');
}

function buildTarHeader(nameBytes, size, typeFlag) {
  const hdr = new Uint8Array(512);
  const putStr = (offset, maxLen, text) => {
    const bytes = typeof text === 'string' ? deployEncodeUtf8(text) : text;
    hdr.set(bytes.subarray(0, maxLen), offset);
  };
  const putOct = (offset, len, val) => {
    const s = Math.max(0, Math.floor(val)).toString(8).padStart(len - 1, '0') + '\0';
    putStr(offset, len, s);
  };
  putStr(0, 100, nameBytes);
  putOct(100, 8, typeFlag === '5' ? 0o755 : 0o644);
  putOct(108, 8, 0);
  putOct(116, 8, 0);
  putOct(124, 12, size);
  putOct(136, 12, Math.floor(Date.now() / 1000));
  for (let i = 148; i < 156; i++) hdr[i] = 32;
  hdr[156] = typeFlag.charCodeAt(0);
  putStr(257, 6, 'ustar\0');
  putStr(263, 2, '00');
  let sum = 0;
  for (let i = 0; i < 512; i++) sum += hdr[i];
  const chk = sum.toString(8).padStart(6, '0') + '\0 ';
  putStr(148, 8, chk);
  return hdr;
}

async function buildTarBlobFromFiles(fileList, skipHeavy = true) {
  const skipDirs = new Set(['node_modules', '.git', '.next', '.nuxt', '.venv', 'venv', '__pycache__', '.cache']);
  const chunks = [];
  let kept = 0;
  for (const file of Array.from(fileList || [])) {
    const rawRel = (file.webkitRelativePath || file.name || '').replace(/\\/g, '/').replace(/^\/+/, '');
    if (!rawRel) continue;
    const parts = rawRel.split('/').filter(Boolean);
    if (!parts.length || parts.includes('..')) continue;
    if (skipHeavy && parts.some(seg => skipDirs.has(seg))) continue;
    const relPath = parts.join('/');
    const nameBytes = deployEncodeUtf8(relPath);
    if (nameBytes.length > 99) {
      const longPayload = deployEncodeUtf8(relPath + '\0');
      chunks.push(buildTarHeader(deployEncodeUtf8('././@LongLink'), longPayload.length, 'L'));
      chunks.push(longPayload);
      const lpad = (512 - (longPayload.length % 512)) % 512;
      if (lpad) chunks.push(new Uint8Array(lpad));
    }
    const buf = new Uint8Array(await file.arrayBuffer());
    chunks.push(buildTarHeader(nameBytes.subarray(0, 99), buf.length, '0'));
    chunks.push(buf);
    const pad = (512 - (buf.length % 512)) % 512;
    if (pad) chunks.push(new Uint8Array(pad));
    kept++;
  }
  if (!kept) throw new Error(vt('Không có tệp hợp lệ nào để đóng gói.', 'No valid files found to package.'));
  chunks.push(new Uint8Array(1024));
  return {blob: new Blob(chunks, {type: 'application/x-tar'}), fileCount: kept};
}

async function uploadDeployArchive(fileOrBlob, filename, onProgress) {
  const wsHeaders = window.zmWorkspaceHelper ? window.zmWorkspaceHelper.headers() : {};
  const CHUNK_BYTES = 20 * 1024 * 1024;
  const size = fileOrBlob.size || 0;
  if (previewMode) {
    throw new Error(vt('Đang xem dữ liệu minh họa. Chuyển sang dữ liệu thật để thực hiện thao tác.', 'Preview mode uses sample data. Switch to live data to run this action.'));
  }
  const uploadId = size > CHUNK_BYTES ? (Date.now().toString(36) + Math.random().toString(36).slice(2, 8)) : '';
  let data = null;
  for (let offset = 0; offset < Math.max(size, 1); offset += CHUNK_BYTES) {
    const end = Math.min(size, offset + CHUNK_BYTES);
    const slice = size ? fileOrBlob.slice(offset, end) : fileOrBlob;
    const isFinal = !uploadId || end >= size;
    const q = new URLSearchParams({filename: filename || 'source.tar'});
    if (uploadId) {
      q.set('upload_id', uploadId);
      q.set('offset', String(offset));
      q.set('final', isFinal ? 'true' : 'false');
    }
    if (onProgress) onProgress(size ? Math.round((offset / size) * 100) : 0);
    const res = await fetch('/api/vps/deploy/uploads?' + q.toString(), {
      method: 'POST',
      headers: {'Content-Type': 'application/octet-stream', 'X-MongoDB-Manager': '1', 'X-CSRF-Token': csrf, ...wsHeaders},
      body: slice,
    });
    if (res.status === 401) {
      managerLogin();
      throw new Error('HTTP 401');
    }
    data = await res.json();
    if (!res.ok) throw new Error(data.detail || vt('Tải lên thất bại', 'Upload failed'));
    if (isFinal) break;
  }
  return data;
}

function openVpsDirBrowser(machinePath, initialDir, onSelect) {
  const dlg = document.createElement('dialog');
  dlg.className = 'conf-preview-dialog deploy-dir-dialog';
  dlg.innerHTML = `<div class="modal-header"><div><h2>${vt('Chọn thư mục trên VPS', 'Browse VPS directory')}</h2><p class="mono" id="dp-dir-cur" style="margin:4px 0 0;font-size:12px;color:#5c7065"></p></div><button type="button" class="icon-button dp-close" aria-label="${vt('Đóng', 'Close')}">×</button></div>
    <div class="modal-body" style="display:grid;gap:10px;padding-top:12px">
      <div class="deploy-dir-bar">
        <button type="button" class="button small" id="dp-up">↑ ${vt('Lên', 'Up')}</button>
        <input type="text" id="dp-path-input" placeholder="/var/www/my-app" spellcheck="false">
        <button type="button" class="button small" data-tone="info" id="dp-go">${vt('Mở', 'Open')}</button>
        <button type="button" class="button small" data-tone="create" id="dp-mkdir-toggle">+ ${vt('Tạo thư mục', 'New folder')}</button>
      </div>
      <div id="dp-mkdir-box" class="deploy-mkdir-box" hidden>
        <input type="text" id="dp-mkdir-name" placeholder="my-app">
        <button type="button" class="button small primary" id="dp-mkdir-save">${vt('Tạo', 'Create')}</button>
      </div>
      <p id="dp-info" class="deploy-inspect-banner" style="margin:0" hidden></p>
      <p id="dp-err" role="alert" hidden></p>
      <div id="dp-list" class="deploy-dir-list"></div>
    </div>
    <div class="modal-footer">
      <button type="button" class="button dp-close">${vt('Hủy', 'Cancel')}</button>
      <button type="button" class="button primary" id="dp-choose">${vt('Chọn thư mục này', 'Select this directory')}</button>
    </div>`;
  document.body.append(dlg);
  const close = () => dlg.close();
  dlg.querySelectorAll('.dp-close').forEach(b => b.onclick = close);
  dlg.addEventListener('close', () => dlg.remove(), {once: true});
  dlg.showModal();

  let curPath = initialDir || '/';
  const curLabel = dlg.querySelector('#dp-dir-cur');
  const pathInput = dlg.querySelector('#dp-path-input');
  const listEl = dlg.querySelector('#dp-list');
  const infoEl = dlg.querySelector('#dp-info');
  const errEl = dlg.querySelector('#dp-err');
  const mkdirBox = dlg.querySelector('#dp-mkdir-box');
  const mkdirName = dlg.querySelector('#dp-mkdir-name');

  const setErr = msg => {
    errEl.hidden = !msg;
    errEl.textContent = msg || '';
  };

  async function load(dir, allowFallback = false) {
    setErr('');
    infoEl.hidden = true;
    const prevHtml = listEl.innerHTML;
    listEl.innerHTML = `<div class="deploy-dir-empty">${vt('Đang đọc thư mục…', 'Loading directory…')}</div>`;
    try {
      const q = new URLSearchParams({show_hidden: 'true'});
      if (dir) q.set('path', dir);
      if (allowFallback) q.set('fallback', 'true');
      const res = await api(machinePath + '/sftp/list?' + q.toString());
      if (!dlg.isConnected) return;
      curPath = res.cwd || dir || '/';
      curLabel.textContent = curPath;
      pathInput.value = curPath;
      if (res.fallback && res.requested_path) {
        infoEl.hidden = false;
        infoEl.textContent = vt(
          `Thư mục "${res.requested_path}" chưa tồn tại trên VPS — đang mở thư mục cha gần nhất (${curPath}). Bạn có thể chọn thư mục khác hoặc bấm "+ Tạo thư mục".`,
          `Directory "${res.requested_path}" does not exist on VPS yet — opened nearest existing directory (${curPath}). Pick another folder or click "+ New folder".`,
        );
        const leaf = String(res.requested_path).split('/').filter(Boolean).pop() || '';
        if (leaf && !mkdirName.value) mkdirName.value = leaf;
      }
      const dirs = (res.entries || []).filter(e => e.type === 'dir');
      if (!dirs.length) {
        listEl.innerHTML = `<div class="deploy-dir-empty">${vt('Không có thư mục con.', 'No subdirectories.')}</div>`;
        return;
      }
      listEl.replaceChildren();
      for (const d of dirs) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'deploy-dir-item';
        btn.innerHTML = `<span>📁</span><strong>${escapeHTML(d.name)}</strong><small>${escapeHTML(d.perms || '')}</small>`;
        btn.onclick = () => load(d.path);
        listEl.append(btn);
      }
    } catch (err) {
      if (dlg.isConnected) {
        setErr(err.message);
        listEl.innerHTML = prevHtml.includes('deploy-dir-item') ? prevHtml : '';
      }
    }
  }

  dlg.querySelector('#dp-up').onclick = () => {
    if (!curPath || curPath === '/') return;
    const clean = curPath.replace(/\/+$/, '');
    const idx = clean.lastIndexOf('/');
    load(idx <= 0 ? '/' : clean.slice(0, idx));
  };
  dlg.querySelector('#dp-go').onclick = () => load(pathInput.value.trim() || '/');
  pathInput.onkeydown = e => {
    if (e.key === 'Enter') {
      e.preventDefault();
      load(pathInput.value.trim() || '/');
    }
  };
  dlg.querySelector('#dp-mkdir-toggle').onclick = () => {
    mkdirBox.hidden = !mkdirBox.hidden;
    if (!mkdirBox.hidden) mkdirName.focus();
  };
  dlg.querySelector('#dp-mkdir-save').onclick = async () => {
    const raw = mkdirName.value.trim();
    if (!raw || raw.includes('/') || raw === '..') {
      setErr(vt('Tên thư mục không hợp lệ.', 'Invalid folder name.'));
      return;
    }
    const nextPath = (curPath === '/' ? '' : curPath.replace(/\/+$/, '')) + '/' + raw;
    try {
      await api(machinePath + '/sftp/mkdir', {path: nextPath});
      mkdirName.value = '';
      mkdirBox.hidden = true;
      await load(nextPath);
    } catch (err) {
      setErr(err.message);
    }
  };
  dlg.querySelector('#dp-choose').onclick = () => {
    const chosen = pathInput.value.trim() || curPath;
    onSelect(chosen);
    close();
  };
  load(initialDir || '/var/www', true);
}

function deployBadgeMeta(state) {
  const map = {
    running: {tone: 'create', label: vt('Đang chạy', 'Running')},
    ready: {tone: 'create', label: vt('Sẵn sàng', 'Ready')},
    stopped: {tone: 'off', label: vt('Đã dừng', 'Stopped')},
    unbuilt: {tone: 'warning', label: vt('Chưa build', 'Not built')},
    missing: {tone: 'remove', label: vt('Thiếu thư mục', 'Missing dir')},
    error: {tone: 'remove', label: vt('Lỗi', 'Error')},
    unknown: {tone: 'info', label: vt('Chưa kiểm tra', 'Unchecked')},
  };
  return map[state] || map.unknown;
}

const deployTabs = new Map();
const deployDiscoverInflight = new Map();
const DEPLOY_DISCOVER_FRESH_MS = 60000;

function deployCachedApps(path) {
  const key = path + '/apps';
  if (vpsGetCache.has(key)) return vpsGetCache.get(key);
  const entry = window.zmUiCache?.getEntry('vps:' + key);
  if (!entry?.data) return null;
  vpsGetCache.set(key, entry.data);
  return entry.data;
}

function fetchDeployDiscover(path, force = false) {
  if (!force && deployDiscoverInflight.has(path)) return deployDiscoverInflight.get(path);
  const req = api(path + '/deploy/discover').then(res => {
    window.zmUiCache?.set('vps:' + path + '/deploy/discover', res);
    return res;
  }).finally(() => {
    if (deployDiscoverInflight.get(path) === req) deployDiscoverInflight.delete(path);
  });
  deployDiscoverInflight.set(path, req);
  return req;
}

function deployScroller(view) {
  for (let el = view.parentElement; el && el !== document.body; el = el.parentElement) {
    const oy = getComputedStyle(el).overflowY;
    if ((oy === 'auto' || oy === 'scroll') && el.scrollHeight > el.clientHeight) return el;
  }
  return document.scrollingElement || document.documentElement;
}

async function deployPage(view, path, rev, freshApps = null) {
  const hostId = $('#hosts').value;
  const activeTab = deployTabs.get(hostId) || sessionStorage.getItem('vps-deploy-tab:' + hostId) || 'apps';
  // Stale-while-revalidate: paint cached apps instantly, refresh live status in the background.
  const cachedApps = freshApps || deployCachedApps(path);
  // Re-rendering the same tab (job finished, refresh, background update) keeps the current scroll position.
  const scroller = deployScroller(view);
  const sameView = view.dataset.deployView === path + '|' + activeTab && Boolean(view.querySelector('[data-dptab]'));
  const keepTop = sameView ? scroller.scrollTop : null;
  if (!cachedApps && !sameView) {
    view.innerHTML = `<div class="loading"><span class="spinner"></span> ${escapeHTML(vt('Đang tải danh sách ứng dụng…', 'Loading deployed apps…'))}</div>`;
  }
  let data = {apps: [], status_error: ''};
  let dbData = {databases: [], docker_ready: false, error: ''};
  try {
    const [appsRes, dbRes] = await Promise.all([
      cachedApps ? Promise.resolve(cachedApps) : api(path + '/apps?refresh=true'),
      api(path + '/databases').catch(() => ({databases: [], docker_ready: false, error: ''})),
    ]);
    data = appsRes;
    dbData = dbRes || dbData;
  } catch (err) {
    if (rev !== revision) return;
    view.innerHTML = `<article class="panel"><div class="panel-body"><p role="alert">${escapeHTML(err.message)}</p></div></article>`;
    return;
  }
  if (rev !== revision) return;
  view.dataset.deployView = path + '|' + activeTab;
  if (keepTop !== null) {
    view.style.minHeight = view.offsetHeight + 'px';
    requestAnimationFrame(() => {
      scroller.scrollTop = keepTop;
      view.style.minHeight = '';
    });
  }
  if (cachedApps && !freshApps) {
    api(path + '/apps?refresh=true').then(res => {
      if (rev !== revision || !view.isConnected || $('dialog')?.open) return;
      const focused = document.activeElement;
      if (focused && view.contains(focused) && focused.matches('input, textarea, select')) return;
      if (JSON.stringify(res) === JSON.stringify(cachedApps)) return;
      deployPage(view, path, rev, res);
    }).catch(() => {});
  }

  const apps = data.apps || [];
  const databases = dbData.databases || [];
  let liveUsedPorts = Array.isArray(data.used_ports) ? data.used_ports : [];
  const buildUsedPortMap = (excludeAppId = '') => {
    const map = new Map();
    for (const a of apps) {
      if (excludeAppId && a.id === excludeAppId) continue;
      if ((a.runtime_mode || 'none') === 'none') continue;
      const p = Number(a.port);
      if (Number.isInteger(p) && p > 0) {
        map.set(p, {owner: a.name || a.service_name || 'App', source: 'app'});
      }
    }
    for (const item of liveUsedPorts) {
      const p = Number(item?.port);
      if (!Number.isInteger(p) || p < 1 || p > 65535) continue;
      const proc = (item.process || '').trim();
      if (excludeAppId) {
        const own = apps.find(a => a.id === excludeAppId);
        if (own && Number(own.port) === p && !map.has(p)) continue;
      }
      if (map.has(p)) {
        const prev = map.get(p);
        if (proc && !prev.owner.includes(proc)) prev.owner += ` · ${proc}`;
      } else {
        map.set(p, {owner: proc || vt('Tiến trình trên VPS', 'Listening on VPS'), source: 'live'});
      }
    }
    return map;
  };
  const pickAvailablePort = (preferred, excludeAppId = '') => {
    const map = buildUsedPortMap(excludeAppId);
    let cand = Number(preferred) || 3000;
    if (cand < 1024 && map.has(cand)) cand = 3000;
    while (map.has(cand) && cand < 65535) cand++;
    return cand;
  };
  const runningCount = apps.filter(a => ['running', 'ready'].includes(a.live?.state)).length;
  const stoppedCount = apps.filter(a => ['stopped', 'error', 'missing', 'unbuilt'].includes(a.live?.state)).length;

  const refreshBtn = document.createElement('button');
  refreshBtn.type = 'button';
  refreshBtn.className = 'button';
  refreshBtn.dataset.tone = 'info';
  refreshBtn.innerHTML = VPS_REFRESH_SVG + ' ' + escapeHTML(vt('Làm mới', 'Refresh'));
  refreshBtn.onclick = () => {
    vpsGetCache.clear();
    deployDiscoverInflight.delete(path);
    window.zmUiCache?.del('vps:' + path + '/apps');
    window.zmUiCache?.del('vps:' + path + '/deploy/discover');
    render();
  };

  const scanBtn = document.createElement('button');
  scanBtn.type = 'button';
  scanBtn.className = 'button';
  scanBtn.dataset.tone = 'configure';
  scanBtn.id = 'deploy-scan-btn';
  scanBtn.innerHTML = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 7V5a2 2 0 0 1 2-2h2"/><path d="M17 3h2a2 2 0 0 1 2 2v2"/><path d="M21 17v2a2 2 0 0 1-2 2h-2"/><path d="M7 21H5a2 2 0 0 1-2-2v-2"/><circle cx="12" cy="12" r="3"/><path d="m16 16-1.9-1.9"/></svg> ' + escapeHTML(vt('Quét app', 'Scan Apps'));

  const addBtn = document.createElement('button');
  addBtn.type = 'button';
  addBtn.className = 'button';
  addBtn.dataset.tone = 'create';
  addBtn.id = 'deploy-new-btn';
  addBtn.textContent = '+ ' + vt('Deploy Project mới', 'New Deployment');
  addBtn.onclick = () => openDeployModal();
  const addDbBtn = document.createElement('button');
  addDbBtn.type = 'button';
  addDbBtn.className = 'button';
  addDbBtn.dataset.tone = 'create';
  addDbBtn.textContent = '+ ' + vt('Tạo Database', 'New Database');
  addDbBtn.onclick = () => openCreateDbModal();
  if (activeTab === 'databases') {
    $('#heading-actions').append(refreshBtn, addDbBtn);
  } else {
    $('#heading-actions').append(refreshBtn, scanBtn, addBtn);
  }

  const subTabsHtml = `<div class="vps-sections" style="margin-bottom:12px">
    <button type="button" data-dptab="apps" aria-pressed="${activeTab === 'apps'}">${vt('Ứng dụng', 'Apps')} (${apps.length})</button>
    <button type="button" data-dptab="databases" aria-pressed="${activeTab === 'databases'}">Databases (${databases.length})</button>
  </div>`;

  function openCreateDbModal(presetEngine = 'postgres', onCreated = null) {
    const engines = [
      ['postgres', 'PostgreSQL 16 (5432)'],
      ['mysql', 'MySQL 8.4 (3306)'],
      ['mariadb', 'MariaDB 11 (3306)'],
      ['redis', 'Redis 7 (6379)'],
      ['mongo', 'MongoDB 7 (27017)'],
    ];
    modal(vt('Tạo Database trên VPS', 'Create Managed Database'), `
      <div class="deploy-grid-2">
        <label class="field">${vt('Tên Database', 'Database label')}<input name="name" required placeholder="app-db" value="app-db"></label>
        <label class="field">Engine<select name="engine">${engines.map(([k, l]) => `<option value="${k}" ${k === presetEngine ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
        <label class="field">${vt('Tên DB (Database name)', 'Database name')}<input name="db_name" placeholder="app" value="app"></label>
        <label class="field">Username<input name="username" placeholder="postgres / app"></label>
        <label class="field">${vt('Password (để trống = tự sinh mạnh)', 'Password (blank = auto-generate)')}<input name="password" type="password" autocomplete="new-password" placeholder="••••••••"></label>
        <label class="field">${vt('Port trên host (để trống = tự chọn)', 'Host port (blank = auto)')}<input name="host_port" type="number" min="1024" max="65535" placeholder="5432"></label>
      </div>
      <div class="deploy-checks"><label><input type="checkbox" name="public_port"> ${vt('Mở công khai 0.0.0.0 (mặc định chỉ nghe 127.0.0.1 & zm-net)', 'Bind 0.0.0.0 publicly (default 127.0.0.1 & zm-net)')}</label></div>
    `, async form => {
      const payload = {
        name: (form.get('name') || '').toString().trim(),
        engine: form.get('engine'),
        db_name: (form.get('db_name') || '').toString().trim(),
        username: (form.get('username') || '').toString().trim(),
        password: (form.get('password') || '').toString(),
        host_port: form.get('host_port') ? Number(form.get('host_port')) : null,
        public_port: form.get('public_port') === 'on',
      };
      const jobRes = await api(path + '/databases', payload);
      if ($('dialog')?.open) $('dialog').close();
      if (jobRes?.id) await trackJobBanner(jobRes.id);
      if (typeof onCreated === 'function') await onCreated();
    });
  }

  const quickPresets = [
    {key: 'node_ssr', title: 'Node.js / Bun · PM2', sub: 'npm / bun / yarn / pnpm · Next, Nest, Express'},
    {key: 'spa', title: 'Frontend SPA · Nginx', sub: 'React, Vite, Vue, Angular, Svelte → dist/'},
    {key: 'static', title: 'Web tĩnh · HTML', sub: 'Upload ZIP/Folder hoặc Git · Hugo, HTML/CSS/JS'},
    {key: 'web_dev', title: 'Web Dev · Hot Reload', sub: 'npm/bun dev · Vite/Next dev + WS Nginx'},
    {key: 'docker_compose', title: 'Docker Compose', sub: 'compose.yaml / docker-compose.yml + .env'},
    {key: 'dockerfile', title: 'Dockerfile · Container', sub: 'Build image & chạy container độc lập'},
    {key: 'python', title: 'Python · FastAPI / Django', sub: '.venv + pip · Uvicorn, Gunicorn, Flask'},
    {key: 'php', title: 'PHP / Laravel · Composer', sub: 'PHP-FPM + Composer (Laravel, WordPress)'},
    {key: 'go', title: 'Go · Web / Binary', sub: 'go mod download · go build'},
    {key: 'rust', title: 'Rust · Cargo', sub: 'Actix-web, Axum, Rocket, Leptos, Trunk WASM'},
    {key: 'java', title: 'Java · Spring Boot', sub: 'Maven / Gradle · Executable JAR'},
    {key: 'dotnet', title: 'C# / .NET · ASP.NET Core', sub: 'dotnet restore · dotnet publish'},
    {key: 'ruby', title: 'Ruby · Rails / Sinatra', sub: 'Bundler · Puma / Rails'},
    {key: 'deno', title: 'Deno · Fresh / Hono', sub: 'deno cache · deno task start'},
    {key: 'custom', title: vt('Tùy chỉnh · Custom', 'Custom Commands'), sub: vt('Lệnh cài, build, start tự nhập', 'Custom install, build & start commands')},
  ];

  const hasApps = apps.length > 0;
  const presetsSectionHtml = `
    <section class="panel deploy-presets-panel"${hasApps ? '' : ' style="margin-bottom:14px"'}>
      <div class="panel-head">
        <div>
          <h2>${vt('Triển khai nhanh theo loại web', 'Quick Deploy by Web Type')}</h2>
          <p>${vt('Chọn mẫu phù hợp để tải mã nguồn qua Git hoặc Upload vào thư mục bất kỳ trên VPS.', 'Pick a preset to pull via Git or upload source into any directory on this server.')}</p>
        </div>
      </div>
      <div class="panel-body deploy-preset-strip">
        ${quickPresets.map(p => `<button type="button" class="deploy-preset-card" data-preset="${p.key}"><strong>${escapeHTML(p.title)}</strong><small>${escapeHTML(p.sub)}</small></button>`).join('')}
      </div>
    </section>`;
  const listSectionHtml = `
    <section class="panel deploy-list-panel"${hasApps ? ' style="margin-bottom:14px"' : ''}>
      <div class="panel-head">
        <div class="deploy-filters">
          <input class="domain-search" type="search" id="deploy-search" placeholder="${vt('Tìm tên app, thư mục, domain…', 'Search app, directory, domain…')}">
          <select id="deploy-type-filter" aria-label="${vt('Loại web', 'Web type')}">
            <option value="">${vt('Mọi loại web', 'All web types')}</option>
            ${Object.entries(DEPLOY_PRESETS).map(([k, v]) => `<option value="${k}">${escapeHTML(v.label[vpsEnglish ? 1 : 0])}</option>`).join('')}
          </select>
          <select id="deploy-state-filter" aria-label="${vt('Trạng thái', 'Status')}">
            <option value="">${vt('Mọi trạng thái', 'All states')}</option>
            <option value="running">${vt('Đang chạy / Sẵn sàng', 'Running / Ready')}</option>
            <option value="stopped">${vt('Đã dừng / Lỗi', 'Stopped / Error')}</option>
          </select>
        </div>
      </div>
      <div class="deploy-lang-tabs" id="deploy-lang-tabs" ${apps.length ? '' : 'hidden'}></div>
      <div class="panel-body" id="deploy-list"></div>
      <div class="panel-foot" id="deploy-pager"></div>
    </section>`;

  const discoverSectionHtml = `
    <section class="panel deploy-discover-panel" id="deploy-discover-panel" hidden style="margin-bottom:14px">
      <div class="panel-head">
        <div>
          <h2 id="deploy-discover-title">${vt('Ứng dụng phát hiện trên VPS', 'Apps Detected on VPS')}</h2>
          <p>${vt('Các tiến trình PM2, Docker, Systemd, Nginx hoặc cổng đang chạy chưa nằm trong danh sách quản lý.', 'PM2, Docker, Systemd, Nginx or listening processes not yet tracked in Deploy & Web Apps.')}</p>
        </div>
        <div class="deploy-discover-head-actions">
          <button type="button" class="button small" data-tone="create" id="deploy-import-all-btn"><svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 6 7 17l-5-5"/><path d="m22 10-7.5 7.5L13 16"/></svg> ${vt('Nhận tất cả', 'Import All')}</button>
          <button type="button" class="button small" id="deploy-discover-toggle" aria-expanded="true"></button>
        </div>
      </div>
      <div class="panel-body" id="deploy-discover-list"></div>
    </section>`;

  if (activeTab === 'databases') {
    const dbRowsHtml = databases.length
      ? `<div class="table-wrap"><table><thead><tr><th>#</th><th>Database</th><th>${vt('Trạng thái', 'Status')}</th><th>${vt('Port / Dung lượng', 'Port / Size')}</th><th>${vt('Kết nối', 'Connection')}</th><th></th></tr></thead><tbody id="db-tbody"></tbody></table></div>`
      : `<p class="stack-muted" style="margin:0">${escapeHTML(vt('Chưa có Managed Database nào trên VPS này. Bấm “+ Tạo Database” để khởi tạo PostgreSQL, MySQL, MariaDB, Redis hoặc MongoDB.', 'No Managed Databases on this VPS yet. Click “+ New Database” to create PostgreSQL, MySQL, MariaDB, Redis or MongoDB.'))}</p>`;
    view.innerHTML = `${subTabsHtml}
      ${dbData.error ? `<div class="callout error" style="margin-bottom:12px">${escapeHTML(dbData.error)}</div>` : ''}
      <section class="panel"><div class="panel-head"><div><h2>Managed Databases</h2><p>${vt('Chạy trong container Docker cô lập trên network nội bộ zm-net, dữ liệu lưu bền vững tại /var/lib/zm-databases/.', 'Isolated Docker containers on internal zm-net with persistent storage in /var/lib/zm-databases/.')}</p></div></div><div class="panel-body">${dbRowsHtml}</div></section>`;
    for (const tb of view.querySelectorAll('[data-dptab]')) {
      tb.onclick = () => {deployTabs.set(hostId, tb.dataset.dptab); sessionStorage.setItem('vps-deploy-tab:' + hostId, tb.dataset.dptab); render();};
    }
    const dbTbody = view.querySelector('#db-tbody');
    if (dbTbody) {
      const fmtSz = b => !b ? '0 B' : b < 1048576 ? (b / 1024).toFixed(1) + ' KB' : (b / 1048576).toFixed(1) + ' MB';
      for (const [idx, db] of databases.entries()) {
        const running = db.live?.state === 'running';
        const tone = running ? 'create' : db.live?.state === 'exited' ? 'remove' : 'warning';
        const tr = document.createElement('tr');
        tr.innerHTML = `<td class="row-number">${idx + 1}</td>
          <td><strong>${escapeHTML(db.name)}</strong><small class="deploy-detail-line">${escapeHTML(db.label)} · <code>${escapeHTML(db.container_name)}</code></small></td>
          <td><span class="site-tag" data-tone="${tone}">${escapeHTML(db.live?.status || db.live?.state || '—')}</span></td>
          <td><code>${db.public_port ? '0.0.0.0' : '127.0.0.1'}:${db.host_port}</code><small class="deploy-detail-line">${escapeHTML(fmtSz(db.live?.size_bytes || 0))}</small></td>
          <td><div class="button-row"><button type="button" class="button small" data-tone="info" data-copy-host>${vt('Copy Host URI', 'Copy Host URI')}</button><button type="button" class="button small" data-tone="configure" data-copy-docker>${vt('Copy Docker URI', 'Copy Docker URI')}</button></div></td>
          <td><div class="button-row">
            ${running
              ? `<button type="button" class="button small" data-tone="remove" data-dbop="stop">Stop</button><button type="button" class="button small" data-tone="warning" data-dbop="restart">Restart</button>`
              : `<button type="button" class="button small" data-tone="create" data-dbop="start">Start</button>`}
            <button type="button" class="button small" data-tone="info" data-dbop="logs">Log</button>
            <button type="button" class="button small" data-tone="create" data-dbop="backup">Backup</button>
            <button type="button" class="button small" data-db-sftp>SFTP</button>
            <button type="button" class="button small" data-tone="remove" data-db-del>${vt('Xóa', 'Delete')}</button>
          </div></td>`;
        tr.querySelector('[data-copy-host]').onclick = () => navigator.clipboard?.writeText(db.host_url);
        tr.querySelector('[data-copy-docker]').onclick = () => navigator.clipboard?.writeText(db.docker_url);
        tr.querySelector('[data-db-sftp]').onclick = () => window.openSftpForMachine?.(hostId, db.data_dir, {singlePane: true});
        for (const opBtn of tr.querySelectorAll('[data-dbop]')) {
          const op = opBtn.dataset.dbop;
          opBtn.onclick = async () => {
            if (op === 'logs') {
              opBtn.disabled = true;
              try {
                const res = await api(`${path}/databases/${encodeURIComponent(db.id)}/logs`);
                modal(`Log · ${escapeHTML(db.name)}`, `<pre>${escapeHTML(res.text || vt('Chưa có log.', 'No logs yet.'))}</pre>`, async () => {});
              } finally {opBtn.disabled = false;}
              return;
            }
            const job = await api(`${path}/databases/${encodeURIComponent(db.id)}/control`, {operation: op});
            if (job?.id) return trackJobBanner(job.id);
          };
        }
        tr.querySelector('[data-db-del]').onclick = () => {
          modal(vt('Xóa Database', 'Delete Database') + ' · ' + escapeHTML(db.name),
            `<p><code>${escapeHTML(db.container_name)}</code></p><label><input type="checkbox" name="delete_data"> ${vt('Xóa luôn thư mục dữ liệu trên VPS (không thể hoàn tác)', 'Also delete data directory on VPS (irreversible)')}</label>`,
            async form => {
              const delData = form.get('delete_data') === 'on';
              const job = await api(`${path}/databases/${encodeURIComponent(db.id)}?delete_data=${delData}`, undefined, 'DELETE');
              if ($('dialog')?.open) $('dialog').close();
              if (job?.id) return trackJobBanner(job.id);
            });
        };
        dbTbody.append(tr);
      }
    }
    return;
  }

  view.innerHTML = `
    ${subTabsHtml}
    <div class="deploy-summary-grid">
      <div class="vps-box deploy-stat"><span>${vt('Tổng dự án trên VPS', 'Total apps on VPS')}</span><strong>${apps.length}</strong></div>
      <div class="vps-box deploy-stat"><span>${vt('Đang chạy / Sẵn sàng', 'Running / Ready')}</span><strong style="color:#166044">${runningCount}</strong></div>
      <div class="vps-box deploy-stat"><span>${vt('Đã dừng / Cần kiểm tra', 'Stopped / Needs attention')}</span><strong style="color:${stoppedCount ? '#9e3035' : '#47585f'}">${stoppedCount}</strong></div>
    </div>
    ${data.status_error ? `<div class="callout error" style="margin-bottom:12px">${escapeHTML(data.status_error)}</div>` : ''}
    ${discoverSectionHtml}
    ${hasApps ? listSectionHtml + presetsSectionHtml : presetsSectionHtml + listSectionHtml}
  `;
  for (const tb of view.querySelectorAll('[data-dptab]')) {
    tb.onclick = () => {deployTabs.set(hostId, tb.dataset.dptab); sessionStorage.setItem('vps-deploy-tab:' + hostId, tb.dataset.dptab); render();};
  }

  for (const btn of view.querySelectorAll('.deploy-preset-card')) {
    btn.onclick = () => openDeployModal({project_type: btn.dataset.preset});
  }

  const listEl = $('#deploy-list');
  const searchEl = $('#deploy-search');
  const typeFilter = $('#deploy-type-filter');
  const stateFilter = $('#deploy-state-filter');

  const DEPLOY_ACTION_ICONS = {
    redeploy: '<path d="M4.5 16.5c-1.5 1.26-2 5-2 5s3.74-.5 5-2c.71-.84.7-2.13-.09-2.91a2.18 2.18 0 0 0-2.91-.09z"/><path d="m12 15-3-3a22 22 0 0 1 2-3.95A12.88 12.88 0 0 1 22 2c0 2.72-.78 7.5-6 11a22.35 22.35 0 0 1-4 2z"/><path d="M9 12H4s.55-3.03 2-4c1.62-1.08 5 0 5 0"/><path d="M12 15v5s3.03-.55 4-2c1.08-1.62 0-5 0-5"/>',
    start: '<polygon points="6 4 20 12 6 20 6 4"/>',
    restart: '<path d="M21 12a9 9 0 1 1-2.64-6.36"/><path d="M21 3v6h-6"/>',
    stop: '<rect x="6" y="6" width="12" height="12" rx="2"/>',
    logs: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="m7 9 3 3-3 3"/><path d="M12 15h5"/>',
    edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"/>',
    sftp: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z"/>',
    remove: '<path d="M3 6h18"/><path d="M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/><path d="M10 11v6"/><path d="M14 11v6"/>',
  };
  const deployActionIcon = k => `<svg viewBox="0 0 24 24" width="13.5" height="13.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${DEPLOY_ACTION_ICONS[k] || ''}</svg>`;

  let dpPage = 1;
  let dpPageSize = Number(sessionStorage.getItem('vps-dp-ps') || 25);
  const dpPager = $('#deploy-pager');
  const langTabsEl = $('#deploy-lang-tabs');

  const DEPLOY_LANG_ORDER = ['node_ssr', 'web_dev', 'spa', 'static', 'python', 'php', 'go', 'rust', 'java', 'dotnet', 'ruby', 'deno', 'docker_compose', 'dockerfile', 'custom'];
  function renderLangTabs() {
    if (!langTabsEl || !apps.length) return;
    const counts = new Map();
    for (const a of apps) {
      const k = a.project_type || 'custom';
      counts.set(k, (counts.get(k) || 0) + 1);
    }
    const activeTf = typeFilter.value;
    const pills = [`<button type="button" class="deploy-lang-tab" data-lang="" aria-pressed="${activeTf === ''}">${vt('Tất cả', 'All')} <span>${apps.length}</span></button>`];
    for (const k of DEPLOY_LANG_ORDER) {
      const c = counts.get(k);
      if (!c) continue;
      const lbl = (DEPLOY_PRESETS[k] || DEPLOY_PRESETS.custom).label[vpsEnglish ? 1 : 0];
      pills.push(`<button type="button" class="deploy-lang-tab" data-lang="${k}" aria-pressed="${activeTf === k}">${escapeHTML(lbl)} <span>${c}</span></button>`);
    }
    langTabsEl.innerHTML = pills.join('');
    for (const b of langTabsEl.querySelectorAll('.deploy-lang-tab')) {
      b.onclick = () => {
        typeFilter.value = b.dataset.lang;
        dpPage = 1;
        drawApps();
      };
    }
  }

  function drawApps() {
    renderLangTabs();
    const q = (searchEl.value || '').trim().toLowerCase();
    const tf = typeFilter.value;
    const sf = stateFilter.value;
    const orderIdx = k => {
      const i = DEPLOY_LANG_ORDER.indexOf(k || 'custom');
      return i === -1 ? 999 : i;
    };
    const filtered = apps
      .filter(a => {
        if (tf && a.project_type !== tf) return false;
        const st = a.live?.state || 'unknown';
        if (sf === 'running' && !['running', 'ready'].includes(st)) return false;
        if (sf === 'stopped' && ['running', 'ready'].includes(st)) return false;
        if (!q) return true;
        return [a.name, a.target_dir, a.nginx_domain, a.git_url, a.project_type, a.runtime_mode].filter(Boolean).join(' ').toLowerCase().includes(q);
      })
      .sort((a, b) => orderIdx(a.project_type) - orderIdx(b.project_type) || String(a.name || '').localeCompare(String(b.name || '')));
    listEl.replaceChildren();
    if (!filtered.length) {
      listEl.innerHTML = `<div class="deploy-empty">
        <p>${escapeHTML(apps.length ? vt('Không tìm thấy dự án phù hợp bộ lọc.', 'No projects match the current filter.') : vt('Chưa có dự án nào được deploy trên VPS này. Bấm "+ Deploy Project mới" hoặc chọn một mẫu phía trên để bắt đầu.', 'No deployed projects on this server yet. Click "+ New Deployment" or pick a preset above to start.'))}</p>
      </div>`;
      if (dpPager) dpPager.innerHTML = '';
      return;
    }

    const totalPages = Math.max(1, Math.ceil(filtered.length / dpPageSize));
    if (dpPage > totalPages) dpPage = totalPages;
    const start = (dpPage - 1) * dpPageSize;
    const slice = filtered.slice(start, start + dpPageSize);
    const showGroupHeaders = !tf && new Set(slice.map(a => a.project_type || 'custom')).size > 1;
    let lastGroupType = '';

    slice.forEach((app, pos) => {
      const idx = start + pos;
      const ptype = app.project_type || 'custom';
      if (showGroupHeaders && ptype !== lastGroupType) {
        lastGroupType = ptype;
        const grpLbl = (DEPLOY_PRESETS[ptype] || DEPLOY_PRESETS.custom).label[vpsEnglish ? 1 : 0];
        const grpCount = filtered.filter(x => (x.project_type || 'custom') === ptype).length;
        const hdr = document.createElement('div');
        hdr.className = 'deploy-lang-group-head';
        hdr.innerHTML = `<strong>${escapeHTML(grpLbl)}</strong><span>${grpCount}</span>`;
        listEl.append(hdr);
      }
      const live = app.live || {};
      const badge = deployBadgeMeta(live.state);
      const preset = DEPLOY_PRESETS[app.project_type] || DEPLOY_PRESETS.custom;
      const rtLabels = {pm2: 'PM2', systemd: 'Systemd', dockerfile: 'Docker', docker_compose: 'Compose', none: vt('Tĩnh / Nginx', 'Static / Nginx')};
      const row = document.createElement('article');
      row.className = 'deploy-app-row';
      const hasRuntime = app.runtime_mode !== 'none';
      const displayPort = Number(live.listening_port || (live.no_port ? 0 : app.port) || 0);
      const isUp = live.state === 'running';
      const domainHtml = app.nginx_domain
        ? `<a class="deploy-domain-link" href="http://${escapeHTML(app.nginx_domain)}" target="_blank" rel="noopener noreferrer">${escapeHTML(app.nginx_domain)} ↗</a>`
        : `<button type="button" class="text-button" data-op="bind-domain">+ ${vt('Gắn domain Nginx', 'Attach Nginx domain')}</button>`;

      row.innerHTML = `
        <div class="deploy-app-main">
          <div class="deploy-app-title">
            <span class="deploy-app-stt" title="${vt('Số thứ tự', 'Index')}">#${idx + 1}</span>
            <strong>${escapeHTML(app.name)}</strong>
            <span class="site-tag" data-tone="${badge.tone}">${escapeHTML(badge.label)}</span>
            ${app.managed_origin === 'discovered' ? `<span class="site-tag" data-tone="info">${vt('Chạy tay', 'Manual')}</span>` : ''}
            <span class="site-tag site-kind">${escapeHTML(preset.label[vpsEnglish ? 1 : 0])}</span>
            <span class="site-tag" data-tone="info">${escapeHTML(rtLabels[app.runtime_mode] || app.runtime_mode)}</span>
            ${app.package_manager && app.package_manager !== 'none' ? `<span class="site-tag" data-protocol="http">${escapeHTML(app.package_manager)}</span>` : ''}
          </div>
          <div class="deploy-app-meta">
            <span>📁 <code>${escapeHTML(app.target_dir)}</code></span>
            ${hasRuntime
              ? (displayPort > 0
                  ? `<span>🔌 :${escapeHTML(String(displayPort))}${live.port_listening ? ' · ' + vt('Đang lắng nghe', 'Listening') : ''}</span>`
                  : `<span>⚙️ ${vt('Chạy nền · Không mở port', 'Worker · No port')}</span>`)
              : `<span>📂 ${escapeHTML(app.output_dir || '.')}</span>`}
            <span>🌐 ${domainHtml}</span>
            ${(app.git_url || live.git_commit) ? `<span>🔀 ${escapeHTML(app.git_branch || 'git')}${live.git_commit || app.last_commit ? ' @ ' + escapeHTML(live.git_commit || app.last_commit) : ''}</span>` : ''}
            ${app.env_count ? `<span>🔐 ${app.env_count} .env</span>` : ''}
          </div>
          ${live.detail ? `<small class="deploy-detail-line">${escapeHTML(live.detail)}</small>` : ''}
        </div>
        <div class="deploy-app-actions">
          <button type="button" class="button small" data-tone="create" data-op="redeploy" title="${escapeHTML(vt('Deploy / Cập nhật', 'Deploy / Update'))}">${deployActionIcon('redeploy')}<span>Deploy</span></button>
          ${hasRuntime ? (isUp
            ? `<button type="button" class="button small" data-tone="configure" data-op="restart">${deployActionIcon('restart')}<span>Restart</span></button><button type="button" class="button small" data-tone="warning" data-op="stop">${deployActionIcon('stop')}<span>Stop</span></button>`
            : `<button type="button" class="button small" data-tone="create" data-op="start">${deployActionIcon('start')}<span>Start</span></button>`) : ''}
          ${hasRuntime ? `<button type="button" class="button small" data-tone="info" data-op="logs">${deployActionIcon('logs')}<span>Log</span></button>` : ''}
          <button type="button" class="button small" data-op="sftp">${deployActionIcon('sftp')}<span>SFTP</span></button>
          <span class="srv-act-sep" aria-hidden="true"></span>
          <button type="button" class="button small srv-icon-btn" data-tone="configure" data-op="edit" title="${escapeHTML(vt('Sửa', 'Edit'))}" aria-label="${escapeHTML(vt('Sửa', 'Edit'))}">${deployActionIcon('edit')}</button>
          <button type="button" class="button small srv-icon-btn" data-tone="remove" data-op="remove" title="${escapeHTML(vt('Xóa', 'Delete'))}" aria-label="${escapeHTML(vt('Xóa', 'Delete'))}">${deployActionIcon('remove')}</button>
        </div>
      `;

      row.querySelector('[data-op="redeploy"]').onclick = () => openRedeployModal(app);
      if (row.querySelector('[data-op="start"]')) row.querySelector('[data-op="start"]').onclick = () => openControlModal(app, 'start');
      if (row.querySelector('[data-op="stop"]')) row.querySelector('[data-op="stop"]').onclick = () => openControlModal(app, 'stop');
      if (row.querySelector('[data-op="restart"]')) row.querySelector('[data-op="restart"]').onclick = () => openControlModal(app, 'restart');
      if (row.querySelector('[data-op="logs"]')) row.querySelector('[data-op="logs"]').onclick = () => openLogsModal(app);
      row.querySelector('[data-op="edit"]').onclick = () => openEditModal(app);
      if (row.querySelector('[data-op="bind-domain"]')) row.querySelector('[data-op="bind-domain"]').onclick = () => openEditModal(app, true);
      row.querySelector('[data-op="sftp"]').onclick = () => window.openSftpForMachine(hostId, app.target_dir, {singlePane: true});
      row.querySelector('[data-op="remove"]').onclick = () => openRemoveModal(app);
      listEl.append(row);
    });
    if (dpPager) {
      dpPager.innerHTML = `<div class="actions"><label style="font-size:11px;display:inline-flex;align-items:center;gap:6px">${vt('Hiển thị', 'Show')} <select id="dp-ps" style="padding:3px 6px;border:1px solid var(--line);border-radius:6px">${[10, 25, 50, 100].map(n => `<option value="${n}"${dpPageSize === n ? ' selected' : ''}>${n}</option>`).join('')}</select></label><span>${vt('Trang ', 'Page ')}${dpPage}/${totalPages} (${filtered.length} ${vt('ứng dụng', 'apps')})</span></div><div class="actions"><button type="button" class="button small" id="dp-prev"${dpPage <= 1 ? ' disabled' : ''}>‹ ${vt('Trước', 'Prev')}</button><button type="button" class="button small" id="dp-next"${dpPage >= totalPages ? ' disabled' : ''}>${vt('Sau', 'Next')} ›</button></div>`;
      $('#dp-ps').onchange = e => {
        dpPageSize = Number(e.target.value);
        sessionStorage.setItem('vps-dp-ps', String(dpPageSize));
        dpPage = 1;
        drawApps();
      };
      $('#dp-prev').onclick = () => { if (dpPage > 1) { dpPage--; drawApps(); } };
      $('#dp-next').onclick = () => { if (dpPage < totalPages) { dpPage++; drawApps(); } };
    }
  }

  searchEl.oninput = () => { dpPage = 1; drawApps(); };
  typeFilter.onchange = () => { dpPage = 1; drawApps(); };
  stateFilter.onchange = () => { dpPage = 1; drawApps(); };
  drawApps();

  const discoverPanel = $('#deploy-discover-panel');
  const discoverList = $('#deploy-discover-list');
  const discoverTitle = $('#deploy-discover-title');
  const importAllBtn = $('#deploy-import-all-btn');
  const discoverToggleBtn = $('#deploy-discover-toggle');
  const DISCOVER_COLLAPSED_KEY = 'vps-deploy-discover-collapsed';
  let discoverCollapsed = localStorage.getItem(DISCOVER_COLLAPSED_KEY) === 'true';
  let discoveredApps = [];

  function syncDiscoverCollapsed(forceExpand = false) {
    if (forceExpand) {
      discoverCollapsed = false;
      localStorage.setItem(DISCOVER_COLLAPSED_KEY, 'false');
    }
    const collapsed = discoverCollapsed && discoveredApps.length > 0;
    discoverPanel.classList.toggle('is-collapsed', collapsed);
    discoverList.hidden = collapsed;
    if (discoverToggleBtn) {
      discoverToggleBtn.hidden = !discoveredApps.length;
      discoverToggleBtn.setAttribute('aria-expanded', String(!collapsed));
      discoverToggleBtn.innerHTML = collapsed
        ? `<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg> ${vt('Mở rộng', 'Expand')} (${discoveredApps.length})`
        : `<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m18 15-6-6-6 6"/></svg> ${vt('Thu nhỏ', 'Collapse')}`;
    }
  }
  if (discoverToggleBtn) {
    discoverToggleBtn.onclick = () => {
      discoverCollapsed = !discoverCollapsed;
      localStorage.setItem(DISCOVER_COLLAPSED_KEY, String(discoverCollapsed));
      syncDiscoverCollapsed();
    };
  }

  async function importDiscovered(items) {
    if (!items.length) return;
    await api(path + '/apps/import', {apps: items});
    vpsGetCache.clear();
    await render();
  }

  function renderDiscovered(items, errMsg = '') {
    discoveredApps = items || [];
    if (!discoverPanel.isConnected) return;
    if (errMsg) {
      discoverPanel.hidden = false;
      importAllBtn.hidden = true;
      if (discoverToggleBtn) discoverToggleBtn.hidden = true;
      discoverPanel.classList.remove('is-collapsed');
      discoverList.hidden = false;
      discoverTitle.textContent = vt('Quét app trên VPS', 'Scan Apps on VPS');
      discoverList.innerHTML = `<div class="callout error">${escapeHTML(errMsg)}</div>`;
      return;
    }
    if (!discoveredApps.length) {
      discoverPanel.hidden = true;
      if (discoverToggleBtn) discoverToggleBtn.hidden = true;
      discoverList.replaceChildren();
      return;
    }
    discoverPanel.hidden = false;
    importAllBtn.hidden = discoveredApps.length < 2;
    discoverTitle.textContent = vt(`Phát hiện ${discoveredApps.length} app trên VPS`, `Detected ${discoveredApps.length} app(s) on VPS`);
    syncDiscoverCollapsed();
    discoverList.replaceChildren();
    const srcLabels = {pm2: 'PM2', docker: 'Docker', docker_compose: 'Compose', systemd: 'Systemd', process: 'Process', nginx: 'Nginx'};
    const wrap = document.createElement('div');
    wrap.className = 'table-wrap';
    wrap.innerHTML = `<table class="deploy-discover-table"><thead><tr><th>#</th><th>${vt('Ứng dụng', 'App')}</th><th>${vt('Thư mục', 'Directory')}</th><th>${vt('Cổng / Tên miền', 'Port / Domain')}</th><th>${vt('Trạng thái', 'Status')}</th><th></th></tr></thead><tbody></tbody></table>`;
    const tbody = wrap.querySelector('tbody');
    for (const [idx, item] of discoveredApps.entries()) {
      const badge = deployBadgeMeta(item.live?.state || 'unknown');
      const tr = document.createElement('tr');
      const netParts = [
        item.runtime_mode !== 'none' ? (Number(item.port) > 0 ? `<code>:${escapeHTML(String(item.port))}</code>` : `<span>${vt('Không mở port', 'No port')}</span>`) : '',
        item.nginx_domain ? `<span>${escapeHTML(item.nginx_domain)}</span>` : '',
      ].filter(Boolean).join(' · ') || '—';
      const netPlain = [
        item.runtime_mode !== 'none' ? (Number(item.port) > 0 ? `:${item.port}` : vt('Không mở port', 'No port')) : '',
        item.nginx_domain || '',
      ].filter(Boolean).join(' · ') || '—';
      const detailText = (item.live?.detail || '').replace(/\s*·\s*Port\s*:?\d+\b/gi, '').trim();
      tr.innerHTML = `
        <td class="row-number">${idx + 1}</td>
        <td>
          <div class="deploy-app-title">
            <span class="site-tag" data-tone="info">${escapeHTML(srcLabels[item.discovery_source] || item.discovery_source || 'VPS')}</span>
            <strong title="${escapeHTML(item.name)}">${escapeHTML(item.name)}</strong>
          </div>
          ${detailText ? `<small class="deploy-detail-line" title="${escapeHTML(detailText)}">${escapeHTML(detailText)}</small>` : ''}
        </td>
        <td class="deploy-discover-dir"><code title="${escapeHTML(item.target_dir)}">${escapeHTML(item.target_dir)}</code>${item.run_user ? `<small class="deploy-detail-line" title="${escapeHTML(item.run_user)}">${escapeHTML(item.run_user)}</small>` : ''}</td>
        <td class="deploy-discover-net" title="${escapeHTML(netPlain)}">${netParts}</td>
        <td><span class="site-tag" data-tone="${badge.tone}">${escapeHTML(badge.label)}</span></td>
        <td>
          <div class="deploy-app-actions button-row">
            <button type="button" class="button small" data-tone="create" data-op="import-one" title="${escapeHTML(vt('Nhận vào danh sách', 'Import to list'))}"><svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 17V3"/><path d="m6 11 6 6 6-6"/><path d="M19 21H5"/></svg> ${vt('Nhận', 'Import')}</button>
            <button type="button" class="button small" data-tone="configure" data-op="import-edit" title="${escapeHTML(vt('Cấu hình & Nhận', 'Configure & Import'))}"><svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="21" x2="14" y1="4" y2="4"/><line x1="10" x2="3" y1="4" y2="4"/><line x1="21" x2="12" y1="12" y2="12"/><line x1="8" x2="3" y1="12" y2="12"/><line x1="21" x2="16" y1="20" y2="20"/><line x1="12" x2="3" y1="20" y2="20"/><line x1="14" x2="14" y1="2" y2="6"/><line x1="8" x2="8" y1="10" y2="14"/><line x1="16" x2="16" y1="18" y2="22"/></svg> ${vt('Cấu hình', 'Configure')}</button>
          </div>
        </td>
      `;
      tr.querySelector('[data-op="import-one"]').onclick = async btnEv => {
        const btn = btnEv.currentTarget;
        btn.disabled = true;
        try {
          await importDiscovered([item]);
        } catch (err) {
          btn.disabled = false;
          renderDiscovered(discoveredApps, err.message);
        }
      };
      tr.querySelector('[data-op="import-edit"]').onclick = () => {
        openDeployModal({...item, _isImport: true, managed_origin: 'discovered', deploy_now: false});
      };
      tbody.append(tr);
    }
    discoverList.append(wrap);
  }

  importAllBtn.onclick = async () => {
    importAllBtn.disabled = true;
    try {
      await importDiscovered(discoveredApps);
    } catch (err) {
      importAllBtn.disabled = false;
      renderDiscovered(discoveredApps, err.message);
    }
  };

  async function scanManualApps({silent = false} = {}) {
    scanBtn.disabled = true;
    if (!silent) {
      discoverPanel.hidden = false;
      importAllBtn.hidden = true;
      if (discoverToggleBtn) discoverToggleBtn.hidden = true;
      discoverCollapsed = false;
      localStorage.setItem(DISCOVER_COLLAPSED_KEY, 'false');
      discoverPanel.classList.remove('is-collapsed');
      discoverList.hidden = false;
      discoverTitle.textContent = vt('Đang quét ứng dụng trên VPS…', 'Scanning apps on VPS…');
      discoverList.innerHTML = `<div class="loading"><span class="spinner"></span> ${escapeHTML(vt('Đang kiểm tra PM2, Docker, Systemd, Nginx và cổng đang mở…', 'Checking PM2, Docker, Systemd, Nginx and listening ports…'))}</div>`;
      discoverPanel.scrollIntoView({behavior: 'smooth', block: 'nearest'});
    }
    try {
      const res = await fetchDeployDiscover(path, !silent);
      if (rev !== revision) return;
      if (Array.isArray(res.used_ports)) liveUsedPorts = res.used_ports;
      const found = res.discovered || [];
      if (!found.length && !silent) {
        discoverPanel.hidden = false;
        importAllBtn.hidden = true;
        discoverTitle.textContent = vt('Không phát hiện app mới', 'No new apps found');
        discoverList.innerHTML = `<p style="margin:0;color:var(--muted)">${escapeHTML(vt('Tất cả ứng dụng PM2, Docker, Systemd và tiến trình web đang chạy đã nằm trong danh sách hoặc chưa có app nào chạy ngoài danh sách.', 'All running PM2, Docker, Systemd and web processes are already tracked or none were found.'))}</p>`;
      } else {
        renderDiscovered(found);
      }
    } catch (err) {
      if (rev === revision && !silent) renderDiscovered([], err.message);
    } finally {
      if (scanBtn.isConnected) scanBtn.disabled = false;
    }
  }

  scanBtn.onclick = () => scanManualApps({silent: false});
  const cachedDiscover = window.zmUiCache?.getEntry('vps:' + path + '/deploy/discover');
  if (cachedDiscover?.data) {
    if (Array.isArray(cachedDiscover.data.used_ports)) liveUsedPorts = cachedDiscover.data.used_ports;
    renderDiscovered(cachedDiscover.data.discovered || []);
  }
  if (!cachedDiscover || Date.now() - cachedDiscover.ts > DEPLOY_DISCOVER_FRESH_MS || deployDiscoverInflight.has(path)) {
    scanManualApps({silent: true});
  }

  function openControlModal(app, op) {
    modal(
      `${op.toUpperCase()} · ${app.name}`,
      `<p>${escapeHTML($('#hosts').selectedOptions[0]?.textContent || '')} · <code>${escapeHTML(app.service_name)}</code></p><p>${vt('Thực hiện thao tác điều khiển ứng dụng trên VPS?', 'Run control operation on this server?')}</p>`,
      async () => {
        const res = await api(`vps/apps/${encodeURIComponent(app.id)}/control`, {operation: op});
        if ($('dialog')?.open) $('dialog').close();
        return trackJobBanner(res.id);
      },
    );
  }

  async function openLogsModal(app) {
    modal(
      `Log · ${app.name}`,
      `<p id="dp-log-note" class="deploy-detail-line" hidden style="margin:0 0 8px"></p><pre id="dp-log-pre">${escapeHTML(vt('Đang đọc nhật ký ứng dụng…', 'Loading application logs…'))}</pre>`,
      async () => false,
    );
    const footer = $('#popup .modal-footer');
    const submitBtn = $('#popup [type=submit]');
    const cancelBtn = $('#cancel');
    if (submitBtn) submitBtn.hidden = true;
    if (cancelBtn) cancelBtn.textContent = vt('Đóng', 'Close');

    const loadLogs = async () => {
      const pre = $('#dp-log-pre');
      if (!pre || !pre.isConnected) return;
      try {
        const res = await api(`vps/apps/${encodeURIComponent(app.id)}/logs`);
        if (!pre.isConnected) return;
        pre.textContent = res.text || vt('Chưa có log.', 'No logs yet.');
        pre.scrollTop = pre.scrollHeight;
      } catch (err) {
        if (pre.isConnected) pre.textContent = '✗ ' + err.message;
      }
    };

    if (footer && cancelBtn) {
      const canClear = ['pm2', 'dockerfile', 'docker_compose'].includes(app.runtime_mode);
      const refreshBtn = document.createElement('button');
      refreshBtn.type = 'button';
      refreshBtn.id = 'dp-log-refresh';
      refreshBtn.className = 'button dp-wiz-btn';
      refreshBtn.dataset.tone = 'info';
      refreshBtn.innerHTML = `${deployActionIcon('restart')}<span>${vt('Làm mới', 'Refresh')}</span>`;
      refreshBtn.onclick = async () => {
        const note = $('#dp-log-note');
        if (note) note.hidden = true;
        refreshBtn.disabled = true;
        try { await loadLogs(); } finally { refreshBtn.disabled = false; }
      };

      if (canClear) {
        const clearBtn = document.createElement('button');
        clearBtn.type = 'button';
        clearBtn.id = 'dp-log-clear';
        clearBtn.className = 'button dp-wiz-btn';
        clearBtn.dataset.tone = 'remove';
        const clearHtml = `${deployActionIcon('remove')}<span>${vt('Xóa log', 'Clear logs')}</span>`;
        clearBtn.innerHTML = clearHtml;
        clearBtn.onclick = async () => {
          const pre = $('#dp-log-pre');
          const note = $('#dp-log-note');
          clearBtn.disabled = true;
          refreshBtn.disabled = true;
          clearBtn.innerHTML = `<span class="spinner"></span><span>${vt('Đang xóa…', 'Clearing…')}</span>`;
          try {
            const res = await api(`vps/apps/${encodeURIComponent(app.id)}/logs`, undefined, 'DELETE');
            if (pre && pre.isConnected) {
              pre.textContent = res.text || vt('Chưa có log.', 'No logs yet.');
              pre.scrollTop = pre.scrollHeight;
            }
            if (note && note.isConnected) {
              note.hidden = false;
              note.style.color = '#20553a';
              note.textContent = vt('✓ Đã xóa nhật ký ứng dụng.', '✓ Application logs cleared.');
            }
          } catch (err) {
            if (note && note.isConnected) {
              note.hidden = false;
              note.style.color = '#a33529';
              note.textContent = '✗ ' + err.message;
            }
          } finally {
            if (clearBtn.isConnected) {
              clearBtn.disabled = false;
              clearBtn.innerHTML = clearHtml;
            }
            if (refreshBtn.isConnected) refreshBtn.disabled = false;
          }
        };
        cancelBtn.before(clearBtn);
      }
      cancelBtn.before(refreshBtn);
    }

    await loadLogs();
  }

  function openRemoveModal(app) {
    const isManual = app.managed_origin === 'discovered';
    modal(
      (isManual ? vt('Gỡ khỏi danh sách', 'Untrack project') : vt('Xóa dự án', 'Delete project')) + ' · ' + app.name,
      isManual
        ? `<p>${vt('Ứng dụng này được nhận từ tiến trình chạy tay', 'This app was imported from a manually run process')} (<code>${escapeHTML(app.service_name)}</code>). ${vt('Mặc định chỉ gỡ khỏi danh sách quản lý và giữ nguyên ứng dụng đang chạy trên VPS.', 'By default, this only removes it from the list and keeps it running on the VPS.')}</p>
           <label><input type="checkbox" name="stop_service"> ${vt('Dừng & gỡ luôn tiến trình/service trên VPS', 'Also stop & remove service/process on VPS')}</label>
           <label><input type="checkbox" name="delete_files"> ${vt('Xóa luôn thư mục mã nguồn trên VPS:', 'Also delete source directory on VPS:')} <code>${escapeHTML(app.target_dir)}</code></label>`
        : `<p>${vt('Thao tác này sẽ dừng và gỡ tiến trình/service', 'This will stop and remove service')} <code>${escapeHTML(app.service_name)}</code>.</p>
           <label><input type="checkbox" name="delete_files"> ${vt('Xóa luôn thư mục mã nguồn trên VPS:', 'Also delete source directory on VPS:')} <code>${escapeHTML(app.target_dir)}</code></label>
           <label><input type="checkbox" name="force"> ${vt('Xóa khỏi danh sách ngay cả khi VPS không kết nối được', 'Remove from list even if VPS is unreachable')}</label>`,
      async form => {
        const res = await api(`vps/apps/${encodeURIComponent(app.id)}`, {
          delete_files: form.get('delete_files') === 'on',
          force: isManual ? form.get('stop_service') !== 'on' : form.get('force') === 'on',
        }, 'DELETE');
        if ($('dialog')?.open) $('dialog').close();
        if (res.id) return trackJobBanner(res.id);
        vpsGetCache.clear();
        await render();
      },
    );
  }

  function openRedeployModal(app) {
    const isGit = app.source_type === 'git';
    const isUpload = app.source_type === 'upload';
    const hasGitRemote = Boolean((app.git_url || '').trim());
    const hasRuntime = (app.runtime_mode || 'none') !== 'none';
    let uploadedId = '';
    modal(
      vt('Deploy / Cập nhật', 'Deploy / Update') + ' · ' + app.name,
      `<p>📁 <code>${escapeHTML(app.target_dir)}</code></p>
       ${hasGitRemote && !isGit ? `<label><input type="checkbox" name="pull_git" checked> ${vt('Cập nhật mã nguồn từ Git trước khi chạy (git pull):', 'Pull latest code from Git first (git pull):')} <code>${escapeHTML(app.git_url)}</code></label>` : ''}
       ${(isGit || hasGitRemote) ? `<label class="field">${vt('Branch Git', 'Git branch')}<input name="git_branch" value="${escapeHTML(app.git_branch || '')}" placeholder="main"></label>
       <label><input type="checkbox" name="clean_git" ${app.clean_git ? 'checked' : ''}> ${vt('Reset sạch theo commit mới nhất (git reset --hard)', 'Hard reset to latest commit (git reset --hard)')}</label>` : ''}
       ${isUpload ? `<div class="deploy-upload-box">
         <p style="margin:0 0 8px">${vt('Chọn tệp nén mới (.zip, .tar.gz, .tgz, .tar) hoặc thư mục để cập nhật, hoặc để trống để chạy lại từ code đang có trên VPS.', 'Pick a new archive (.zip, .tar.gz, .tgz, .tar) or folder to update, or leave empty to rebuild from the existing directory.')}</p>
         <div class="actions">
           <input type="file" id="dp-reup-file" accept=".zip,.tar.gz,.tgz,.tar">
           <input type="file" id="dp-reup-dir" webkitdirectory directory multiple hidden>
           <button type="button" class="button small" id="dp-reup-dir-btn">📁 ${vt('Chọn thư mục từ máy', 'Pick local folder')}</button>
         </div>
         <label><input type="checkbox" id="dp-reup-skip" checked> ${vt('Bỏ qua node_modules / .git khi nén thư mục', 'Skip node_modules / .git when packing folder')}</label>
         <small id="dp-reup-status"></small>
       </div>` : ''}
       ${!isGit && !isUpload && !hasGitRemote ? `<p>${vt('Chạy lại các bước cài dependencies, build và khởi động lại từ thư mục hiện tại trên VPS.', 'Re-run install, build and restart from the existing directory on VPS.')}</p>` : ''}
       <div class="deploy-grid-2" style="margin-top:8px">
         <label class="field">${vt('Lệnh cài (Install)', 'Install Command')}<input name="install_cmd" value="${escapeHTML(app.install_cmd || '')}" placeholder="bun i / npm install"></label>
         <label class="field">${vt('Lệnh build (nếu có)', 'Build Command (optional)')}<input name="build_cmd" value="${escapeHTML(app.build_cmd || '')}" placeholder="npm run build"></label>
         ${hasRuntime ? `<label class="field wide">${vt('Lệnh khởi chạy (Start)', 'Start Command')}<input name="start_cmd" value="${escapeHTML(app.start_cmd || '')}" placeholder="pm2 start pm2.api.json / npm start / bun run start"></label>` : ''}
       </div>`,
      async form => {
        const payload = {
          install_cmd: (form.get('install_cmd') || '').toString().trim(),
          build_cmd: (form.get('build_cmd') || '').toString().trim(),
        };
        if (hasRuntime) payload.start_cmd = (form.get('start_cmd') || '').toString().trim();
        if (isGit || hasGitRemote) {
          payload.git_branch = (form.get('git_branch') || '').toString().trim();
          payload.clean_git = form.get('clean_git') === 'on';
          if (!isGit) payload.pull_git = form.get('pull_git') === 'on';
        }
        if (uploadedId) payload.upload_id = uploadedId;
        const res = await api(`vps/apps/${encodeURIComponent(app.id)}/deploy`, payload);
        if ($('dialog')?.open) $('dialog').close();
        return trackJobBanner(res.id);
      },
    );
    if (isUpload) {
      const fInput = $('#dp-reup-file'), dInput = $('#dp-reup-dir'), dBtn = $('#dp-reup-dir-btn'), stEl = $('#dp-reup-status');
      const runUp = async (blob, fname) => {
        stEl.textContent = vt('Đang tải lên…', 'Uploading…');
        const info = await uploadDeployArchive(blob, fname, pct => {stEl.textContent = vt('Đang tải lên… ', 'Uploading… ') + pct + '%';});
        uploadedId = info.id;
        stEl.textContent = `✓ ${info.id} (${info.file_count} files)`;
      };
      fInput.onchange = () => {
        if (fInput.files[0]) runUp(fInput.files[0], fInput.files[0].name).catch(e => {stEl.textContent = '✗ ' + e.message;});
      };
      dBtn.onclick = () => dInput.click();
      dInput.onchange = async () => {
        if (!dInput.files.length) return;
        try {
          stEl.textContent = vt('Đang đóng gói thư mục…', 'Packing folder…');
          const packed = await buildTarBlobFromFiles(dInput.files, $('#dp-reup-skip').checked);
          await runUp(packed.blob, 'folder-upload.tar');
        } catch (err) {
          stEl.textContent = '✗ ' + err.message;
        }
      };
    }
  }

  async function openEditModal(app, focusDomain = false) {
    let envContent = '';
    if (!previewMode) {
      try {
        const res = await api(`vps/apps/${encodeURIComponent(app.id)}/env`);
        envContent = res.env_content || '';
      } catch {}
    } else {
      envContent = 'NODE_ENV=production\nPORT=' + (app.port || 3000);
    }
    openDeployModal({...app, env_content: envContent, app_id: app.id, _openAdvanced: focusDomain});
  }

  function openDeployModal(initial = {}) {
    const isEdit = Boolean(initial.app_id);
    const excludeId = initial.app_id || '';
    const presetKey = initial.project_type || 'node_ssr';
    const preset = DEPLOY_PRESETS[presetKey] || DEPLOY_PRESETS.node_ssr;
    const initSource = initial.source_type || 'git';
    const initPm = initial.package_manager || preset.pm;
    const initRt = initial.runtime_mode || preset.runtime;
    const rawInitPort = Number(initial.port || preset.port || 3000);
    let portAutoChangedFrom = 0;
    let initPort = rawInitPort;
    if (!isEdit && !initial.port) {
      const picked = pickAvailablePort(rawInitPort, '');
      if (picked !== rawInitPort) {
        initPort = picked;
        portAutoChangedFrom = rawInitPort;
      }
    }
    const hasGitAuth = Boolean(initial.git_username || initial.has_git_token);
    const hasCustomSys = Boolean((initial.run_user || '').trim() || (Array.isArray(initial.preserve_paths) && initial.preserve_paths.join(',') !== '.env'));
    let currentUploadId = initial.upload_id || '';
    let cmdsEditedByUser = isEdit;
    let portEditedByUser = isEdit || Boolean(initial.port);
    let currentStep = initial._openAdvanced ? 3 : 1;

    const stepsMeta = [
      {num: 1, label: vt('Tên & Nguồn code', 'Name & Source')},
      {num: 2, label: vt('Cách chạy & Lệnh', 'Stack & Runtime')},
      {num: 3, label: vt('Domain & Deploy', 'Domain & Deploy')},
    ];

    const html = `<div class="deploy-form">
      <div class="deploy-stepper" role="tablist" aria-label="${vt('Các bước triển khai', 'Deployment steps')}">
        ${stepsMeta.map((st, idx) => `${idx ? '<span class="deploy-step-arrow" aria-hidden="true">→</span>' : ''}<button type="button" class="deploy-step-btn" data-step-btn="${st.num}"><span class="deploy-step-num">${st.num}</span><span class="deploy-step-title">${escapeHTML(st.label)}</span></button>`).join('')}
      </div>

      <section class="deploy-step-panel" data-step="1">
        ${!isEdit && initial.project_type ? `<div class="deploy-preset-pill" id="dp-preset-pill">⚡ ${vt('Mẫu đã chọn:', 'Selected preset:')} ${escapeHTML(preset.label[vpsEnglish ? 1 : 0])}</div>` : ''}
        <div class="deploy-grid-2 deploy-name-dir">
          <label class="field">${vt('Tên dự án', 'Project name')}<input name="name" maxlength="80" value="${escapeHTML(initial.name || '')}" placeholder="${vt('Tự lấy từ Git / nguồn…', 'Auto from Git / source…')}"></label>
          <label class="field">${vt('Thư mục trên VPS', 'Target directory on VPS')}
            <span class="deploy-dir-input-row">
              <input name="target_dir" maxlength="1024" value="${escapeHTML(initial.target_dir || '/var/www/my-web-app')}" placeholder="/var/www/my-web-app">
              <button type="button" class="button small" id="dp-browse-dir">${vt('Duyệt…', 'Browse…')}</button>
              <button type="button" class="button small" data-tone="info" id="dp-detect-btn">${vt('Tự nhận diện', 'Auto-detect')}</button>
            </span>
          </label>
        </div>

        <fieldset class="deploy-source-tabs">
          <legend>${vt('Chọn nguồn mã nguồn', 'Choose source code')}</legend>
          <div class="vps-sections" style="margin:0 0 8px">
            <button type="button" data-src-tab="git" aria-pressed="${initSource === 'git'}">Git Repo</button>
            <button type="button" data-src-tab="upload" aria-pressed="${initSource === 'upload'}">${vt('Upload ZIP / Thư mục', 'Upload Archive / Folder')}</button>
            <button type="button" data-src-tab="existing" aria-pressed="${initSource === 'existing'}">${vt('Có sẵn trên VPS', 'Existing VPS Dir')}</button>
          </div>
          <input type="hidden" name="source_type" value="${escapeHTML(initSource)}">

          <div id="dp-src-git" class="deploy-grid-2 deploy-git-top" ${initSource === 'git' ? '' : 'hidden'}>
            <label class="field">Git URL (HTTPS hoặc SSH)
              <input name="git_url" value="${escapeHTML(initial.git_url || '')}" placeholder="https://github.com/user/repo.git">
            </label>
            <label class="field">${vt('Branch / Tag', 'Branch / Tag')}<input name="git_branch" value="${escapeHTML(initial.git_branch || '')}" placeholder="main"></label>
            <details class="deploy-sub-details wide" ${hasGitAuth ? 'open' : ''}>
              <summary>${vt('Repo private & tùy chọn Git nâng cao (nếu cần)', 'Private repo credentials & Git options (optional)')}</summary>
              <div class="deploy-grid-2">
                <label class="field">${vt('Git Username', 'Git Username')}<input name="git_username" value="${escapeHTML(initial.git_username || '')}" placeholder="oauth2"></label>
                <label class="field">${vt('Git Token / Password', 'Git Token / Password')}
                  <input name="git_token" type="password" autocomplete="new-password" placeholder="${initial.has_git_token ? vt('•••••• (đã lưu, nhập để đổi)', '•••••• (saved, enter to replace)') : 'ghp_... / glpat-...'}">
                </label>
                <div class="deploy-checks wide">
                  <label><input type="checkbox" name="shallow" ${initial.shallow !== false ? 'checked' : ''}> ${vt('Shallow clone (--depth 1)', 'Shallow clone (--depth 1)')}</label>
                  <label><input type="checkbox" name="clean_git" ${initial.clean_git !== false ? 'checked' : ''}> ${vt('Reset sạch khi pull (git reset --hard)', 'Clean reset on pull')}</label>
                </div>
              </div>
            </details>
          </div>

          <div id="dp-src-upload" class="deploy-upload-box" ${initSource === 'upload' ? '' : 'hidden'}>
            <div class="actions">
              <input type="file" id="dp-up-file" accept=".zip,.tar.gz,.tgz,.tar">
              <input type="file" id="dp-up-dir" webkitdirectory directory multiple hidden>
              <button type="button" class="button small" id="dp-up-dir-btn">📁 ${vt('Chọn cả thư mục từ máy', 'Upload local folder')}</button>
            </div>
            <div class="deploy-checks" style="margin-top:6px">
              <label><input type="checkbox" id="dp-up-skip" checked> ${vt('Bỏ qua node_modules / .git khi nén thư mục', 'Skip node_modules / .git when packing folder')}</label>
              <label><input type="checkbox" name="strip_root" ${initial.strip_root !== false ? 'checked' : ''}> ${vt('Bóc thư mục gốc bọc ngoài (strip root)', 'Strip wrapper folder')}</label>
              <label><input type="checkbox" name="clean_target" ${initial.clean_target ? 'checked' : ''}> ${vt('Dọn thư mục cũ trước khi giải nén', 'Clean target before extract')}</label>
            </div>
            <small id="dp-up-status">${currentUploadId ? '✓ ' + escapeHTML(currentUploadId) : vt('Hỗ trợ tải file lớn tự động chia chunk 20 MB.', 'Large files are automatically chunked at 20 MB.')}</small>
          </div>

          <div id="dp-src-existing" ${initSource === 'existing' ? '' : 'hidden'}>
            <p style="margin:0;font-size:12.5px;color:#3d5c4c">${vt('Dùng trực tiếp mã nguồn đã có trong thư mục ở trên. Bạn có thể bấm "Tự nhận diện" để phát hiện GitHub/Git, stack và điền sẵn lệnh.', 'Use source code already on this VPS. Click "Auto-detect" above to detect GitHub/Git repo, stack and prefill commands.')}</p>
            <div id="dp-existing-git-box" class="callout info" hidden style="margin-top:8px"></div>
          </div>
          <div id="dp-inspect-banner" class="deploy-inspect-banner" hidden></div>
        </fieldset>
      </section>

      <section class="deploy-step-panel" data-step="2" hidden>
        <div class="deploy-grid-3">
          <label class="field">${vt('Loại Web / Ngôn ngữ', 'Web Type / Language')}
            <select name="project_type">
              ${Object.entries(DEPLOY_PRESETS).map(([k, v]) => `<option value="${k}" ${k === presetKey ? 'selected' : ''}>${escapeHTML(v.label[vpsEnglish ? 1 : 0])}</option>`).join('')}
            </select>
          </label>
          <label class="field">${vt('Trình quản lý gói', 'Package Manager')}
            <select name="package_manager">
              ${[
                ['npm', 'npm'], ['bun', 'Bun'], ['yarn', 'Yarn'], ['pnpm', 'pnpm'],
                ['cargo', 'Rust Cargo'], ['pip', 'Python pip (.venv)'], ['composer', 'PHP Composer'],
                ['go', 'Go modules'], ['maven', 'Java Maven'], ['gradle', 'Java Gradle'],
                ['dotnet', '.NET SDK'], ['bundler', 'Ruby Bundler'], ['deno', 'Deno'],
                ['none', vt('Không cần', 'None')],
              ].map(([k, lbl]) => `<option value="${k}" ${k === initPm ? 'selected' : ''}>${escapeHTML(lbl)}</option>`).join('')}
            </select>
          </label>
          <label class="field">${vt('Chế độ chạy nền', 'Runtime Mode')}
            <select name="runtime_mode">
              ${[
                ['pm2', 'PM2'],
                ['systemd', 'Systemd Service'],
                ['docker_compose', 'Docker Compose'],
                ['dockerfile', 'Dockerfile (Container)'],
                ['none', vt('Tĩnh / SPA / PHP (Nginx)', 'Static / SPA / PHP (Nginx)')],
              ].map(([k, lbl]) => `<option value="${k}" ${k === initRt ? 'selected' : ''}>${escapeHTML(lbl)}</option>`).join('')}
            </select>
          </label>
        </div>

        <div class="deploy-grid-2">
          <label class="field" id="dp-install-wrap">${vt('Lệnh cài dependencies', 'Install command')}<input name="install_cmd" value="${escapeHTML(initial.install_cmd ?? '')}" placeholder="npm install / cargo fetch"></label>
          <label class="field" id="dp-build-wrap">${vt('Lệnh Build (tùy chọn)', 'Build command (optional)')}<input name="build_cmd" value="${escapeHTML(initial.build_cmd ?? '')}" placeholder="npm run build / cargo build --release"></label>
          <label class="field wide" id="dp-start-wrap">${vt('Lệnh khởi chạy (Start / Dev)', 'Start / Dev command')}<input name="start_cmd" value="${escapeHTML(initial.start_cmd ?? '')}" placeholder="npm run start / ./target/release/app"></label>
          <label class="field" id="dp-out-wrap">${vt('Thư mục Output / Root tĩnh', 'Output / Document root')}<input name="output_dir" value="${escapeHTML(initial.output_dir ?? preset.output)}" placeholder="dist / build / public / ."></label>
          <label class="field" id="dp-df-wrap" hidden>${vt('Tệp Dockerfile', 'Dockerfile path')}<input name="dockerfile_path" value="${escapeHTML(initial.dockerfile_path || 'Dockerfile')}" placeholder="Dockerfile"></label>
          <label class="field" id="dp-cmp-wrap" hidden>${vt('Tệp Compose', 'Compose file')}<input name="compose_file" value="${escapeHTML(initial.compose_file || 'compose.yaml')}" placeholder="compose.yaml"></label>
          <div class="field" id="dp-port-wrap">
            <span>${vt('Port ứng dụng', 'App port')}</span>
            <input name="port" type="number" min="1" max="65535" value="${isEdit || initial.port ? initPort : ''}" placeholder="${initPort || 3000}">
            <div id="dp-port-hint" class="deploy-port-hint" hidden></div>
          </div>
          <label class="field" id="dp-cport-wrap" hidden>${vt('Port trong Container', 'Container port')}<input name="container_port" type="number" min="1" max="65535" value="${initial.container_port || initial.port ? Number(initial.container_port || initPort) : ''}" placeholder="${initPort || 3000}"></label>
        </div>

        <div class="deploy-checks">
          <label><input type="checkbox" name="auto_install_tools" ${initial.auto_install_tools !== false ? 'checked' : ''}> ${vt('Tự cài công cụ còn thiếu nếu chưa có trên VPS', 'Auto-install missing tools on VPS')}</label>
          <label id="dp-pubport-wrap" hidden><input type="checkbox" name="public_port" ${initial.public_port ? 'checked' : ''}> ${vt('Mở lắng nghe công khai 0.0.0.0 (Docker)', 'Bind 0.0.0.0 publicly (Docker)')}</label>
          <label id="dp-dpull-wrap" hidden><input type="checkbox" name="docker_pull" ${initial.docker_pull ? 'checked' : ''}> ${vt('Pull image mới trước khi up (Compose)', 'Pull images before compose up')}</label>
        </div>

        <details class="deploy-sub-details" ${hasCustomSys || initial.migrate_cmd || (initial.volumes && initial.volumes.length) ? 'open' : ''}>
          <summary>${vt('Tùy chọn hệ thống (Linux user, Migration, Persistent Volumes / SQLite)', 'System options (Linux user, Migration, Persistent Volumes / SQLite)')}</summary>
          <div class="deploy-grid-2">
            <label class="field">${vt('Linux User chạy app (mặc định SSH user)', 'Linux run user (default SSH user)')}<input name="run_user" value="${escapeHTML(initial.run_user || '')}" placeholder="ubuntu / root"></label>
            <label class="field">${vt('Giữ lại đường dẫn khi cập nhật', 'Preserve paths on redeploy')}<input name="preserve_paths" value="${escapeHTML((initial.preserve_paths || ['.env']).join(', '))}" placeholder=".env, uploads, storage"></label>
            <label class="field wide">${vt('Lệnh Migrate sau khi build (tùy chọn)', 'Migration command after build (optional)')}<input name="migrate_cmd" value="${escapeHTML(initial.migrate_cmd || '')}" placeholder="npx prisma migrate deploy / .venv/bin/alembic upgrade head"></label>
            <label class="field wide">${vt('Đường dẫn Healthcheck HTTP (tùy chọn — kiểm tra sau khi start)', 'HTTP Healthcheck path (optional — verified after start)')}<input name="healthcheck_path" value="${escapeHTML(initial.healthcheck_path || '')}" placeholder="/health hoặc /api/health"></label>
            <label class="field wide">${vt('Persistent Volumes (mỗi dòng 1 cặp host:container — dùng cho SQLite / uploads)', 'Persistent Volumes (one host:container per line — for SQLite / uploads)')}<textarea name="volumes" rows="2" spellcheck="false" placeholder="data:/app/data&#10;uploads:/app/uploads">${escapeHTML((initial.volumes || []).join('\n'))}</textarea></label>
          </div>
        </details>
      </section>

      <section class="deploy-step-panel" data-step="3" hidden>
        <div class="deploy-wiz-summary" id="dp-summary-card"></div>
        <div class="deploy-grid-2">
          <label class="field">${vt('Tên miền / Subpath Nginx (để trống nếu chưa gắn)', 'Nginx domain or domain/subpath (optional)')}<input name="nginx_domain" value="${escapeHTML(initial.nginx_domain || '')}" placeholder="bot.example.com hoặc example.com/mxh_bot"></label>
          <label class="field">${vt('Domain phụ (tùy chọn)', 'Additional domains (optional)')}<input name="nginx_names" value="${escapeHTML((initial.nginx_names || []).join(', '))}" placeholder="www.example.com"></label>
          <div class="field wide" id="dp-linked-dbs-wrap">
            <div style="display:flex;align-items:center;justify-content:space-between;gap:8px">
              <span>${vt('Liên kết Managed Database (tự điền DATABASE_URL / REDIS_URL vào .env)', 'Link Managed Databases (auto-inject DATABASE_URL / REDIS_URL into .env)')}</span>
              <button type="button" class="button small" data-tone="create" id="dp-quick-db-btn">+ ${vt('Tạo nhanh DB', 'Quick Create DB')}</button>
            </div>
            <div id="dp-quick-db-box" hidden style="margin-top:8px;padding:10px;border:1px solid var(--line);border-radius:8px;background:#f8fbf9">
              <div class="deploy-grid-2">
                <label class="field">${vt('Tên DB', 'DB label')}<input id="qdb-name" placeholder="app-db" value="app-db"></label>
                <label class="field">Engine<select id="qdb-engine"><option value="postgres">PostgreSQL 16</option><option value="mysql">MySQL 8.4</option><option value="mariadb">MariaDB 11</option><option value="redis">Redis 7</option><option value="mongo">MongoDB 7</option></select></label>
              </div>
              <div class="actions" style="margin-top:8px">
                <button type="button" class="button small" data-tone="create" id="qdb-create-go">${vt('Tạo & Liên kết', 'Create & Link')}</button>
                <button type="button" class="button small" id="qdb-cancel">${vt('Hủy', 'Cancel')}</button>
                <small id="qdb-status" style="color:var(--muted)"></small>
              </div>
            </div>
            <div class="deploy-checks" id="dp-linked-dbs-list" style="margin-top:6px">
              ${databases.length
                ? databases.map(db => `<label><input type="checkbox" name="linked_db" value="${escapeHTML(db.id)}" ${(initial.linked_dbs || []).includes(db.id) ? 'checked' : ''}> <strong>${escapeHTML(db.name)}</strong> <small>(${escapeHTML(db.label)} · ${db.host_port})</small></label>`).join('')
                : `<small style="color:var(--muted)">${escapeHTML(vt('Chưa có Managed Database trên VPS. Bấm “+ Tạo nhanh DB” ở trên để tạo ngay.', 'No Managed Databases yet. Click “+ Quick Create DB” above to create one.'))}</small>`}
            </div>
          </div>
          <label class="field wide">${vt('Biến môi trường .env (tùy chọn — lưu mã hóa, ghi quyền 0600)', 'Environment .env (optional — encrypted, saved 0600)')}
            <textarea name="env_content" rows="4" spellcheck="false" placeholder="PORT=3000&#10;DATABASE_URL=...">${escapeHTML(initial.env_content || '')}</textarea>
          </label>
        </div>
        <div class="deploy-checks">
          <label id="dp-ufw-wrap"><input type="checkbox" name="open_firewall" ${initial.open_firewall !== false ? 'checked' : ''}> ${vt('Tự mở port ứng dụng trên Firewall (UFW / Oracle Cloud)', 'Auto-open app port on Firewall (UFW / Oracle Cloud)')}</label>
          <label><input type="checkbox" name="deploy_now" ${initial.deploy_now === false ? '' : 'checked'}> ${vt('Chạy Deploy ngay sau khi lưu', 'Run Deploy immediately after saving')}</label>
        </div>
      </section>
    </div>`;

    let currentStepRef = currentStep;
    const submitModalForm = async form => {
      if (currentStepRef < 3) {
        if (validateAndAdvance(currentStepRef, currentStepRef + 1)) return false;
        throw new Error(vt('Hãy kiểm tra lại thông tin ở bước hiện tại.', 'Please check fields in the current step.'));
      }
      const err1 = validateStepFields(1);
      if (err1) {
        showStep(1);
        throw new Error(err1);
      }
      const err2 = validateStepFields(2);
      if (err2) {
        showStep(2);
        throw new Error(err2);
      }
      const rawToken = form.get('git_token');
      const payload = {
        app_id: initial.app_id || '',
        name: els.name.value.trim() || resolveAutoName({allowTargetDir: true}),
        target_dir: els.target_dir.value.trim(),
        source_type: form.get('source_type'),
        git_url: (form.get('git_url') || '').toString().trim(),
        git_branch: (form.get('git_branch') || '').toString().trim(),
        git_username: (form.get('git_username') || '').toString().trim(),
        git_token: rawToken ? rawToken.toString() : (isEdit ? null : ''),
        shallow: form.get('shallow') === 'on',
        clean_git: form.get('clean_git') === 'on',
        upload_id: currentUploadId,
        strip_root: form.get('strip_root') === 'on',
        clean_target: form.get('clean_target') === 'on',
        project_type: form.get('project_type'),
        package_manager: form.get('package_manager'),
        runtime_mode: form.get('runtime_mode'),
        install_cmd: (form.get('install_cmd') || '').toString().trim(),
        build_cmd: (form.get('build_cmd') || '').toString().trim(),
        start_cmd: (form.get('start_cmd') || '').toString().trim(),
        output_dir: (form.get('output_dir') || '.').toString().trim() || '.',
        dockerfile_path: (form.get('dockerfile_path') || 'Dockerfile').toString().trim() || 'Dockerfile',
        compose_file: (form.get('compose_file') || 'compose.yaml').toString().trim() || 'compose.yaml',
        docker_pull: form.get('docker_pull') === 'on',
        port: Number(form.get('port') || 3000),
        container_port: Number(form.get('container_port') || form.get('port') || 3000),
        public_port: form.get('public_port') === 'on',
        run_user: (form.get('run_user') || '').toString().trim(),
        env_content: (form.get('env_content') || '').toString(),
        preserve_paths: (form.get('preserve_paths') || '.env').toString().split(/[\s,]+/).filter(Boolean),
        volumes: (form.get('volumes') || '').toString().split(/\r?\n/).map(x => x.trim()).filter(Boolean),
        migrate_cmd: (form.get('migrate_cmd') || '').toString().trim(),
        healthcheck_path: (form.get('healthcheck_path') || '').toString().trim(),
        linked_dbs: [...formEl.querySelectorAll('input[name="linked_db"]:checked')].map(el => el.value),
        auto_install_tools: form.get('auto_install_tools') === 'on',
        nginx_domain: (() => {
          const rawDom = (form.get('nginx_domain') || '').toString().trim().replace(/^https?:\/\//i, '').split(/[?#]/)[0];
          const sl = rawDom.indexOf('/');
          if (sl === -1) return rawDom.toLowerCase();
          const h = rawDom.slice(0, sl).trim().toLowerCase();
          const sub = rawDom.slice(sl + 1).replace(/^\/+|\/+$/g, '');
          return sub ? `${h}/${sub}` : h;
        })(),
        nginx_names: (form.get('nginx_names') || '').toString().split(/[\s,]+/).filter(Boolean),
        open_firewall: form.get('open_firewall') === 'on',
        deploy_now: form.get('deploy_now') === 'on',
        service_name: initial.service_name || '',
        managed_origin: initial.managed_origin || 'deployed',
        discovery_source: initial.discovery_source || '',
      };
      const res = await api(path + '/apps', payload);
      if ($('dialog')?.open) $('dialog').close();
      if (res.id) return trackJobBanner(res.id);
      vpsGetCache.clear();
      await render();
    };

    modal(isEdit ? vt('Sửa & Deploy dự án', 'Edit & Deploy Project') : vt('Deploy Project mới', 'New Project Deployment'), html, submitModalForm);

    const formEl = $('#popup');
    const els = formEl.elements;
    const quickDbBtn = formEl.querySelector('#dp-quick-db-btn');
    const quickDbBox = formEl.querySelector('#dp-quick-db-box');
    const quickDbGo = formEl.querySelector('#qdb-create-go');
    const quickDbCancel = formEl.querySelector('#qdb-cancel');
    const quickDbStatus = formEl.querySelector('#qdb-status');
    const linkedDbsList = formEl.querySelector('#dp-linked-dbs-list');
    if (quickDbBtn && quickDbBox) {
      quickDbBtn.onclick = () => {quickDbBox.hidden = !quickDbBox.hidden;};
      quickDbCancel.onclick = () => {quickDbBox.hidden = true;};
      quickDbGo.onclick = async () => {
        const qName = formEl.querySelector('#qdb-name').value.trim() || 'app-db';
        const qEngine = formEl.querySelector('#qdb-engine').value;
        quickDbGo.disabled = true;
        quickDbStatus.textContent = vt('Đang tạo container DB…', 'Creating DB container…');
        try {
          const jobRes = await api(path + '/databases', {name: qName, engine: qEngine});
          if (jobRes?.id) {
            for (let i = 0; i < 90; i++) {
              const j = await api(`vps/jobs/${encodeURIComponent(jobRes.id)}`);
              if (j.status === 'succeeded') break;
              if (j.status === 'failed') throw new Error(j.error || 'Tạo DB thất bại');
              await new Promise(r => setTimeout(r, 1000));
            }
          }
          const latest = await api(path + '/databases');
          const freshDbs = latest.databases || [];
          const prevChecked = new Set([...formEl.querySelectorAll('input[name="linked_db"]:checked')].map(el => el.value));
          const newest = freshDbs.find(d => d.name === qName && d.engine === qEngine) || freshDbs[freshDbs.length - 1];
          if (newest) prevChecked.add(newest.id);
          linkedDbsList.innerHTML = freshDbs.map(db => `<label><input type="checkbox" name="linked_db" value="${escapeHTML(db.id)}" ${prevChecked.has(db.id) ? 'checked' : ''}> <strong>${escapeHTML(db.name)}</strong> <small>(${escapeHTML(db.label)} · ${db.host_port})</small></label>`).join('');
          quickDbBox.hidden = true;
          quickDbStatus.textContent = '';
        } catch (err) {
          quickDbStatus.textContent = err.message;
        } finally {
          quickDbGo.disabled = false;
        }
      };
    }
    const footerEl = formEl.querySelector('.modal-footer');
    const submitBtn = footerEl?.querySelector('[type=submit]');

    const prevBtn = document.createElement('button');
    prevBtn.type = 'button';
    prevBtn.className = 'button dp-wiz-btn';
    prevBtn.id = 'dp-wiz-prev';
    prevBtn.textContent = '← ' + vt('Quay lại', 'Back');

    const nextBtn = document.createElement('button');
    nextBtn.type = 'button';
    nextBtn.className = 'button primary dp-wiz-btn';
    nextBtn.id = 'dp-wiz-next';
    nextBtn.textContent = vt('Tiếp tục', 'Next') + ' →';

    if (footerEl && submitBtn) {
      footerEl.insertBefore(prevBtn, submitBtn);
      footerEl.insertBefore(nextBtn, submitBtn);
    }

    const DEPLOY_CONTAINER_DIRS = new Set(['/', '/home', '/var/www', '/opt', '/srv']);
    let targetBaseDir = '/var/www';
    let nameTouched = isEdit || Boolean((initial.name || '').trim());
    let dirTouched = isEdit || Boolean((initial.target_dir || '').trim());
    let lastUploadName = '';

    function resolveAutoName({allowTargetDir = false} = {}) {
      const src = els.source_type.value;
      if (src === 'git') {
        const repo = inferRepoNameFromGitUrl(els.git_url.value);
        if (repo) return repo;
      } else if (src === 'upload') {
        if (lastUploadName) return lastUploadName;
        if (currentUploadId) {
          const arc = inferArchiveProjectName({id: currentUploadId}, '');
          if (arc) return arc;
        }
      }
      if (allowTargetDir) {
        const rawDir = els.target_dir.value.trim().replace(/\/+$/, '') || '/';
        const leaf = rawDir.split('/').filter(Boolean).pop() || '';
        if (leaf && rawDir !== '/var/www/my-web-app' && !DEPLOY_CONTAINER_DIRS.has(rawDir)) return leaf.slice(0, 80);
      }
      return '';
    }

    function syncAutoNameAndDir({clearIfEmpty = false} = {}) {
      if (isEdit) return;
      if (!nameTouched) {
        const auto = resolveAutoName({allowTargetDir: false});
        if (auto) els.name.value = auto;
        else if (clearIfEmpty) els.name.value = '';
      }
      if (!dirTouched) {
        const base = els.name.value.trim() || resolveAutoName({allowTargetDir: false});
        const slug = base.toLowerCase().replace(/[^a-z0-9_-]+/g, '-').replace(/^-|-$/g, '') || 'my-web-app';
        els.target_dir.value = (targetBaseDir === '/' ? '' : targetBaseDir) + '/' + slug;
      }
    }

    function maybeExpandContainerDir() {
      if (isEdit || els.source_type.value === 'existing') return false;
      const clean = els.target_dir.value.trim().replace(/\/+$/, '') || '/';
      if (!DEPLOY_CONTAINER_DIRS.has(clean)) return false;
      targetBaseDir = clean;
      dirTouched = false;
      syncAutoNameAndDir();
      return true;
    }

    function showStepAlert(msg) {
      $('#fields [role=alert]')?.remove();
      if (!msg) return;
      const p = document.createElement('p');
      p.setAttribute('role', 'alert');
      p.textContent = msg;
      $('#fields').append(p);
    }

    function validateStepFields(stepNum) {
      if (stepNum === 1) {
        const dirVal = els.target_dir.value.trim();
        if (!dirVal || !dirVal.startsWith('/')) {
          els.target_dir.focus();
          return vt('Thư mục trên VPS phải là đường dẫn tuyệt đối bắt đầu bằng "/".', 'Target directory must start with "/".');
        }
        const src = els.source_type.value;
        if (src === 'git' && !els.git_url.value.trim()) {
          els.git_url.focus();
          return vt('Hãy nhập Git Repository URL.', 'Please enter a Git Repository URL.');
        }
        if (src === 'upload' && !currentUploadId && !isEdit) {
          return vt('Hãy chọn file nén hoặc thư mục để tải lên trước khi tiếp tục.', 'Please upload a source archive or folder before continuing.');
        }
        if (!els.name.value.trim()) {
          const autoName = resolveAutoName({allowTargetDir: true});
          if (autoName) {
            els.name.value = autoName;
            if (!dirTouched) syncAutoNameAndDir();
          }
        }
        maybeExpandContainerDir();
        if (!els.name.value.trim()) {
          els.name.focus();
          return vt('Hãy nhập Tên dự án trước khi tiếp tục.', 'Please enter a project name.');
        }
      }
      if (stepNum === 2) {
        const rt = els.runtime_mode.value;
        if (rt !== 'none') {
          const p = Number(els.port.value);
          if (!Number.isInteger(p) || p < 1 || p > 65535) {
            els.port.focus();
            return vt('Port ứng dụng phải nằm trong khoảng 1–65535.', 'App port must be between 1 and 65535.');
          }
        }
      }
      return '';
    }

    function updateSummaryCard() {
      const box = $('#dp-summary-card');
      if (!box) return;
      const srcLabels = {git: 'Git Repo', upload: vt('Upload từ máy', 'Local Upload'), existing: vt('Thư mục có sẵn', 'Existing Dir')};
      const rtLabels = {pm2: 'PM2', systemd: 'Systemd', dockerfile: 'Dockerfile', docker_compose: 'Docker Compose', none: vt('Nginx tĩnh / SPA / PHP', 'Static / SPA / PHP')};
      const pt = DEPLOY_PRESETS[els.project_type.value]?.label[vpsEnglish ? 1 : 0] || els.project_type.value;
      const pm = els.package_manager.value;
      const rt = els.runtime_mode.value;
      const pNum = Number(els.port.value || 0);
      const conflict = rt !== 'none' && pNum ? buildUsedPortMap(excludeId).get(pNum) : null;
      const where = rt === 'none' ? (els.output_dir.value.trim() || '.') : (pNum ? ':' + pNum : vt('chưa nhập port', 'port unset'));
      box.innerHTML = `
        <strong>${escapeHTML(els.name.value.trim() || resolveAutoName({allowTargetDir: true}) || 'my-web-app')} → <code>${escapeHTML(els.target_dir.value.trim() || '/var/www/my-web-app')}</code></strong>
        <div class="deploy-wiz-summary-meta">
          <span>📦 ${escapeHTML(srcLabels[els.source_type.value] || els.source_type.value)}</span>
          <span>⚙️ ${escapeHTML(pt)}${pm !== 'none' ? ' · ' + escapeHTML(pm) : ''}</span>
          <span>🚀 ${escapeHTML(rtLabels[rt] || rt)} (${escapeHTML(where)})${conflict ? ` · <strong style="color:#85500d">⚠ ${vt('Trùng port:', 'Port in use:')} ${escapeHTML(conflict.owner)}</strong>` : ''}</span>
        </div>
      `;
    }

    function renderPortHint() {
      const hint = $('#dp-port-hint');
      if (!hint) return;
      if (els.runtime_mode.value === 'none') {
        hint.hidden = true;
        return;
      }
      const val = Number(els.port.value);
      const map = buildUsedPortMap(excludeId);
      if (!Number.isInteger(val) || val < 1 || val > 65535) {
        hint.hidden = true;
        return;
      }
      const busy = map.get(val);
      if (busy) {
        const freePort = pickAvailablePort(val < 1024 ? 3000 : val + 1, excludeId);
        hint.hidden = false;
        hint.className = 'deploy-port-hint is-busy';
        hint.innerHTML = `<span>⚠ ${vt(`Port ${val} đang dùng (${busy.owner})`, `Port ${val} is in use (${busy.owner})`)}</span><button type="button" class="deploy-port-fix-btn" id="dp-use-free-port">${vt('Dùng port trống:', 'Use free:')} ${freePort}</button>`;
        hint.querySelector('#dp-use-free-port').onclick = () => {
          els.port.value = freePort;
          if (els.container_port) els.container_port.value = els.container_port.value || freePort;
          portAutoChangedFrom = 0;
          portEditedByUser = true;
          renderPortHint();
          saveModalFormState();
        };
        return;
      }
      if (portAutoChangedFrom && val !== portAutoChangedFrom && map.has(portAutoChangedFrom)) {
        hint.hidden = false;
        hint.className = 'deploy-port-hint is-free';
        hint.textContent = `✓ ${vt(`Tự chọn port trống ${val} (port ${portAutoChangedFrom} đã có dịch vụ dùng).`, `Auto-picked free port ${val} (port ${portAutoChangedFrom} is already occupied).`)}`;
        return;
      }
      if (isEdit && val === Number(initial.port)) {
        hint.hidden = false;
        hint.className = 'deploy-port-hint is-free';
        hint.textContent = `✓ ${vt(`Port ${val} đang gắn cho dự án này.`, `Port ${val} is assigned to this project.`)}`;
        return;
      }
      const busyList = Array.from(map.keys()).filter(p => p >= 1024).sort((a, b) => a - b).slice(0, 5);
      hint.hidden = false;
      hint.className = 'deploy-port-hint is-free';
      hint.textContent = `✓ ${vt(`Port ${val} chưa thấy sử dụng`, `Port ${val} appears available`)}${busyList.length ? ` · ${vt('Đang dùng:', 'In use:')} ${busyList.join(', ')}` : ''}`;
    }

    function syncSubmitLabel() {
      if (!submitBtn) return;
      const deployNow = els.deploy_now.checked;
      submitBtn.textContent = deployNow
        ? (isEdit ? vt('Lưu & Deploy ngay', 'Save & Deploy') : vt('Deploy ngay', 'Deploy Now'))
        : vt('Lưu cấu hình', 'Save Config');
    }

    function showStep(stepNum) {
      currentStepRef = Math.max(1, Math.min(3, stepNum));
      showStepAlert('');
      for (const panel of formEl.querySelectorAll('.deploy-step-panel')) {
        panel.hidden = Number(panel.dataset.step) !== currentStepRef;
      }
      for (const btn of formEl.querySelectorAll('.deploy-step-btn')) {
        const n = Number(btn.dataset.stepBtn);
        btn.classList.toggle('is-active', n === currentStepRef);
        btn.classList.toggle('is-done', n < currentStepRef);
        btn.setAttribute('aria-current', n === currentStepRef ? 'step' : 'false');
        const numEl = btn.querySelector('.deploy-step-num');
        if (numEl) numEl.textContent = n < currentStepRef ? '✓' : String(n);
      }
      prevBtn.hidden = currentStepRef === 1;
      nextBtn.hidden = currentStepRef === 3;
      if (submitBtn) submitBtn.hidden = currentStepRef !== 3;
      if (currentStepRef === 3) {
        updateSummaryCard();
        syncSubmitLabel();
      }
      const fieldsEl = $('#fields');
      if (fieldsEl) fieldsEl.scrollTop = 0;
    }

    function validateAndAdvance(fromStep, toStep) {
      for (let s = fromStep; s < toStep; s++) {
        const err = validateStepFields(s);
        if (err) {
          showStep(s);
          showStepAlert(err);
          return false;
        }
      }
      showStep(toStep);
      return true;
    }

    prevBtn.onclick = () => showStep(currentStepRef - 1);
    nextBtn.onclick = () => validateAndAdvance(currentStepRef, currentStepRef + 1);
    for (const btn of formEl.querySelectorAll('.deploy-step-btn')) {
      btn.onclick = () => {
        const target = Number(btn.dataset.stepBtn);
        if (target <= currentStepRef || isEdit) showStep(target);
        else validateAndAdvance(currentStepRef, target);
      };
    }

    const stepKeyHandler = e => {
      if (!formEl.querySelector('.deploy-form') || !$('dialog')?.open) {
        formEl.removeEventListener('keydown', stepKeyHandler);
        return;
      }
      if (e.key === 'Enter' && currentStepRef < 3 && !['TEXTAREA', 'BUTTON'].includes(e.target?.tagName)) {
        e.preventDefault();
        validateAndAdvance(currentStepRef, currentStepRef + 1);
      }
    };
    formEl.addEventListener('keydown', stepKeyHandler);

    const srcInput = els.source_type;
    const syncSourceTabs = next => {
      srcInput.value = next;
      for (const b of formEl.querySelectorAll('[data-src-tab]')) {
        b.setAttribute('aria-pressed', String(b.dataset.srcTab === next));
      }
      $('#dp-src-git').hidden = next !== 'git';
      $('#dp-src-upload').hidden = next !== 'upload';
      $('#dp-src-existing').hidden = next !== 'existing';
      syncAutoNameAndDir({clearIfEmpty: true});
      maybeExpandContainerDir();
      showStepAlert('');
      const curDir = els.target_dir.value.trim();
      if ((next === 'existing' || (next === 'git' && !els.git_url.value.trim())) && curDir && !DEPLOY_CONTAINER_DIRS.has(curDir) && typeof inspectTargetDir === 'function') {
        inspectTargetDir({quietIfMissing: true});
      }
    };
    for (const b of formEl.querySelectorAll('[data-src-tab]')) {
      b.onclick = () => syncSourceTabs(b.dataset.srcTab);
    }

    const syncRuntimeFields = () => {
      const rt = els.runtime_mode.value;
      const isDocker = rt === 'dockerfile' || rt === 'docker_compose';
      $('#dp-install-wrap').hidden = isDocker || (els.package_manager.value === 'none' && !els.install_cmd.value.trim());
      $('#dp-build-wrap').hidden = isDocker;
      $('#dp-start-wrap').hidden = !['pm2', 'systemd'].includes(rt);
      $('#dp-out-wrap').hidden = rt !== 'none';
      $('#dp-df-wrap').hidden = rt !== 'dockerfile';
      $('#dp-cmp-wrap').hidden = rt !== 'docker_compose';
      $('#dp-port-wrap').hidden = rt === 'none';
      $('#dp-cport-wrap').hidden = rt !== 'dockerfile';
      $('#dp-pubport-wrap').hidden = rt !== 'dockerfile';
      $('#dp-dpull-wrap').hidden = rt !== 'docker_compose';
      if ($('#dp-ufw-wrap')) $('#dp-ufw-wrap').hidden = rt === 'none';
    };

    for (const fname of ['install_cmd', 'build_cmd', 'start_cmd']) {
      els[fname].addEventListener('input', () => {cmdsEditedByUser = true;});
    }

    els.project_type.onchange = () => {
      const p = DEPLOY_PRESETS[els.project_type.value] || DEPLOY_PRESETS.custom;
      els.package_manager.value = p.pm;
      els.runtime_mode.value = p.runtime;
      els.install_cmd.value = p.install;
      els.build_cmd.value = p.build;
      els.start_cmd.value = p.start;
      els.output_dir.value = p.output;
      if (!portEditedByUser) {
        const picked = pickAvailablePort(p.port, excludeId);
        portAutoChangedFrom = picked !== p.port ? p.port : 0;
        els.port.value = picked;
        els.container_port.value = p.port;
      }
      cmdsEditedByUser = false;
      const pill = $('#dp-preset-pill');
      if (pill) pill.textContent = '⚡ ' + vt('Mẫu đã chọn:', 'Selected preset:') + ' ' + p.label[vpsEnglish ? 1 : 0];
      syncRuntimeFields();
      renderPortHint();
    };

    els.port.addEventListener('input', () => {
      portAutoChangedFrom = 0;
      portEditedByUser = true;
      renderPortHint();
    });

    els.package_manager.onchange = () => {
      if (!cmdsEditedByUser) {
        const cmds = deployCommandsForPm(els.project_type.value, els.package_manager.value);
        if (cmds) {
          els.install_cmd.value = cmds.install;
          els.build_cmd.value = cmds.build;
          els.start_cmd.value = cmds.start;
        }
      }
      syncRuntimeFields();
    };

    els.runtime_mode.onchange = () => {
      syncRuntimeFields();
      renderPortHint();
    };
    els.deploy_now.onchange = syncSubmitLabel;
    syncRuntimeFields();
    renderPortHint();
    showStep(currentStepRef);

    // Auto-suggest project name (from Git URL / archive) & target_dir in new deployment
    if (!isEdit) {
      els.target_dir.addEventListener('input', () => {dirTouched = true;});
      els.target_dir.addEventListener('blur', maybeExpandContainerDir);
      els.name.addEventListener('input', () => {
        nameTouched = Boolean(els.name.value.trim());
        syncAutoNameAndDir();
      });
      els.git_url.addEventListener('input', () => syncAutoNameAndDir({clearIfEmpty: true}));
      if (!nameTouched && els.git_url.value.trim()) syncAutoNameAndDir();
    }

    $('#dp-browse-dir').onclick = () => {
      openVpsDirBrowser(path, els.target_dir.value.trim() || '/var/www', picked => {
        els.target_dir.value = picked;
        if (!maybeExpandContainerDir()) dirTouched = true;
        if (srcInput.value !== 'upload' && picked && !DEPLOY_CONTAINER_DIRS.has(picked)) {
          inspectTargetDir({quietIfMissing: true});
        }
      });
    };

    const applyDetectedSuggestion = s => {
      if (!s) return;
      els.project_type.value = s.project_type;
      els.package_manager.value = s.package_manager;
      els.runtime_mode.value = s.runtime_mode;
      els.install_cmd.value = s.install_cmd || '';
      els.build_cmd.value = s.build_cmd || '';
      els.start_cmd.value = s.start_cmd || '';
      els.output_dir.value = s.output_dir || '.';
      if (s.port && !portEditedByUser) {
        const picked = pickAvailablePort(s.port, excludeId);
        portAutoChangedFrom = picked !== s.port ? s.port : 0;
        els.port.value = picked;
        els.container_port.value = s.port;
      }
      if (s.dockerfile_path) els.dockerfile_path.value = s.dockerfile_path;
      if (s.compose_file) els.compose_file.value = s.compose_file;
      syncRuntimeFields();
      renderPortHint();
      const pill = $('#dp-preset-pill');
      const matchedLabel = DEPLOY_PRESETS[s.project_type]?.label[vpsEnglish ? 1 : 0];
      if (pill && matchedLabel) {
        const dbHint = s.detected_dbs?.length ? ` · DB: ${s.detected_dbs.join(', ')}` : '';
        pill.textContent = '✓ ' + vt('Nhận diện:', 'Detected:') + ' ' + matchedLabel + dbHint;
      }
      if (s.suggested_migrate_cmd && els.migrate_cmd && !els.migrate_cmd.value.trim()) {
        els.migrate_cmd.value = s.suggested_migrate_cmd;
      }
      if (s.suggested_volumes?.length && els.volumes && !els.volumes.value.trim()) {
        els.volumes.value = s.suggested_volumes.join('\n');
      }
      if (s.env_example_keys?.length && !els.env_content.value.trim()) {
        els.env_content.value = s.env_example_keys.map(k => `${k}=`).join('\n');
      }
    };

    async function inspectTargetDir({quietIfMissing = false} = {}) {
      const btn = $('#dp-detect-btn');
      const banner = $('#dp-inspect-banner');
      const gitBox = $('#dp-existing-git-box');
      const dirVal = els.target_dir.value.trim();
      if (!dirVal) return;
      btn.disabled = true;
      if (!quietIfMissing) {
        banner.hidden = false;
        banner.textContent = vt('Đang quét thư mục và công cụ trên VPS…', 'Inspecting VPS directory and tools…');
      }
      try {
        const res = await api(path + '/deploy/inspect?' + new URLSearchParams({
          path: dirVal,
          run_user: els.run_user.value.trim(),
          port: portEditedByUser ? (els.port.value || '0') : '0',
          service_name: initial.service_name || '',
        }));
        if (!banner.isConnected) return;
        if (Array.isArray(res.used_ports)) liveUsedPorts = res.used_ports;
        if (res.is_git) {
          const remote = (res.git_remote || '').trim();
          const branch = (res.git_branch || '').trim();
          const commit = (res.git_commit || '').trim();
          if (remote && (!els.git_url.value.trim() || srcInput.value === 'existing')) {
            els.git_url.value = remote;
          }
          if (branch && branch !== 'HEAD' && (!els.git_branch.value.trim() || srcInput.value === 'existing')) {
            els.git_branch.value = branch;
          }
          if (remote && !nameTouched && !els.name.value.trim()) {
            const inferred = inferRepoNameFromGitUrl(remote);
            if (inferred) els.name.value = inferred;
          }
          if (gitBox) {
            gitBox.hidden = false;
            gitBox.innerHTML = `<div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px">
              <div>
                <strong>🔀 ${vt('Phát hiện Git repo trong thư mục:', 'Detected Git repo in directory:')}</strong>
                ${remote ? `<code>${escapeHTML(remote)}</code>` : `<em>${vt('(chưa có remote origin)', '(no origin remote)')}</em>`}
                ${branch || commit ? `<span style="margin-left:6px;opacity:.85">(${escapeHTML(branch || 'HEAD')}${commit ? ' @ ' + escapeHTML(commit) : ''})</span>` : ''}
              </div>
              ${remote ? `<button type="button" class="button small" data-tone="configure" id="dp-use-detected-git">${vt('Chuyển sang Git Repo (Pull khi Deploy)', 'Switch to Git Repo (Pull on Deploy)')}</button>` : ''}
            </div>`;
            const switchBtn = $('#dp-use-detected-git');
            if (switchBtn) switchBtn.onclick = () => syncSourceTabs('git');
          }
        } else if (gitBox) {
          gitBox.hidden = true;
          gitBox.innerHTML = '';
        }

        if (res.detected_port && (!portEditedByUser || initial.managed_origin === 'discovered')) {
          els.port.value = res.detected_port;
          els.container_port.value = res.detected_port;
          renderPortHint();
        }
        if (res.nginx_domain && !els.nginx_domain.value.trim()) {
          els.nginx_domain.value = res.nginx_domain;
          if (Array.isArray(res.nginx_names) && res.nginx_names.length && !els.nginx_names.value.trim()) {
            els.nginx_names.value = res.nginx_names.join(', ');
          }
          updateSummaryCard();
        }

        const installedTools = Object.entries(res.tools || {}).filter(([, v]) => Boolean(v)).map(([k, v]) => `${k}${v.length < 18 ? ' ' + v : ''}`);
        const s = res.suggestion;
        if (s && isEdit && quietIfMissing) {
          if (!els.install_cmd.value.trim() && s.install_cmd) els.install_cmd.value = s.install_cmd;
          if (!els.start_cmd.value.trim() && s.start_cmd) els.start_cmd.value = s.start_cmd;
        }
        if (s && !(isEdit && quietIfMissing)) {
          applyDetectedSuggestion(s);
          banner.hidden = false;
          banner.innerHTML = `✓ ${vt('Nhận diện:', 'Detected:')} <strong>${escapeHTML(s.framework)}</strong> · ${escapeHTML(s.package_manager)} → ${escapeHTML(s.runtime_mode)}`
            + (s.has_dockerfile ? ` · Dockerfile` : '')
            + (s.has_compose ? ` · Compose` : '')
            + (res.is_git && res.git_remote ? ` · Git: <code>${escapeHTML(res.git_remote)}</code>` : '')
            + (res.nginx_domain ? ` · 🌐 <code>${escapeHTML(res.nginx_domain)}</code>` : '')
            + (installedTools.length ? `<br><small>${vt('Công cụ sẵn có:', 'Installed tools:')} ${escapeHTML(installedTools.join(', '))}</small>` : '');
        } else if (!quietIfMissing || res.is_git || res.nginx_domain) {
          renderPortHint();
          banner.hidden = false;
          banner.innerHTML = (res.exists ? vt('Thư mục hiện chưa có tệp cấu hình để nhận diện.', 'Directory has no recognized manifest yet.') : vt('Thư mục chưa tồn tại (sẽ tự tạo khi deploy).', 'Directory does not exist yet (will be created on deploy).'))
            + (res.nginx_domain ? ` · 🌐 <code>${escapeHTML(res.nginx_domain)}</code>` : '')
            + (installedTools.length ? `<br><small>${vt('Công cụ sẵn có:', 'Installed tools:')} ${escapeHTML(installedTools.join(', '))}</small>` : '');
        }
      } catch (err) {
        if (banner.isConnected && !quietIfMissing) {
          banner.hidden = false;
          banner.textContent = '✗ ' + err.message;
        }
      } finally {
        if (btn.isConnected) btn.disabled = false;
      }
    }

    $('#dp-detect-btn').onclick = () => inspectTargetDir({quietIfMissing: false});
    els.target_dir.addEventListener('change', () => {
      const curDir = els.target_dir.value.trim();
      if (srcInput.value !== 'upload' && curDir && !DEPLOY_CONTAINER_DIRS.has(curDir)) {
        inspectTargetDir({quietIfMissing: true});
      }
    });
    const initDirTrimmed = (initial.target_dir || '').trim();
    if (initSource !== 'upload' && initDirTrimmed && !DEPLOY_CONTAINER_DIRS.has(initDirTrimmed) && (initSource === 'existing' || !els.git_url.value.trim() || !els.nginx_domain.value.trim())) {
      inspectTargetDir({quietIfMissing: true});
    }

    const fInput = $('#dp-up-file'), dInput = $('#dp-up-dir'), dBtn = $('#dp-up-dir-btn'), upStatus = $('#dp-up-status');
    const handleUpload = async (blob, filename) => {
      upStatus.textContent = vt('Đang tải lên…', 'Uploading…');
      const info = await uploadDeployArchive(blob, filename, pct => {
        if (upStatus.isConnected) upStatus.textContent = vt('Đang tải lên… ', 'Uploading… ') + pct + '%';
      });
      currentUploadId = info.id;
      lastUploadName = inferArchiveProjectName(info, filename);
      syncAutoNameAndDir();
      if (info.suggestion && !cmdsEditedByUser) {
        applyDetectedSuggestion(info.suggestion);
      }
      if (upStatus.isConnected) {
        upStatus.textContent = `✓ ${info.id} · ${info.file_count} files`
          + (info.has_single_root ? ` (root: ${info.single_root})` : '')
          + (info.suggestion ? ` · ${vt('Nhận diện:', 'Detected:')} ${info.suggestion.framework}` : '');
      }
    };
    fInput.onchange = () => {
      const file = fInput.files[0];
      fInput.value = '';
      if (file) handleUpload(file, file.name).catch(e => {upStatus.textContent = '✗ ' + e.message;});
    };
    dBtn.onclick = () => {
      dInput.value = '';
      dInput.click();
    };
    dInput.onchange = async () => {
      const pickedFiles = Array.from(dInput.files || []);
      dInput.value = '';
      if (!pickedFiles.length) return;
      try {
        upStatus.textContent = vt('Đang đóng gói thư mục…', 'Packing folder…');
        const packed = await buildTarBlobFromFiles(pickedFiles, $('#dp-up-skip').checked);
        await handleUpload(packed.blob, 'folder-upload.tar');
      } catch (err) {
        if (upStatus.isConnected) upStatus.textContent = '✗ ' + err.message;
      }
    };
  }
}
