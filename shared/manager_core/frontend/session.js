let _zmRedirectingToLogin=false;
window.zmUiCache=(()=>{
  const PREFIX='zm-cache:';
  const scope=()=>localStorage.getItem('zm-workspace-user')||'self';
  const fullKey=k=>PREFIX+scope()+':'+k;
  return {
    getEntry(k,maxAgeMs=86400000){
      try{
        const raw=localStorage.getItem(fullKey(k));
        if(!raw)return null;
        const parsed=JSON.parse(raw);
        if(!parsed||typeof parsed.ts!=='number'||Date.now()-parsed.ts>maxAgeMs){localStorage.removeItem(fullKey(k));return null;}
        return parsed;
      }catch{return null;}
    },
    get(k,maxAgeMs=86400000){return this.getEntry(k,maxAgeMs)?.data??null;},
    set(k,data){try{localStorage.setItem(fullKey(k),JSON.stringify({ts:Date.now(),data}));}catch{}},
    del(prefix){
      try{
        const p=fullKey(prefix||'');
        for(let i=localStorage.length-1;i>=0;i--){const k=localStorage.key(i);if(k&&k.startsWith(p))localStorage.removeItem(k);}
      }catch{}
    },
    clearAll(){
      try{
        for(let i=localStorage.length-1;i>=0;i--){const k=localStorage.key(i);if(k&&k.startsWith(PREFIX))localStorage.removeItem(k);}
      }catch{}
    }
  };
})();
function managerLogin(editAccount=false){
  if(!editAccount&&localStorage.getItem('mongo-manager-demo')==='true')return;
  if(_zmRedirectingToLogin)return;
  _zmRedirectingToLogin=true;
  if(!editAccount)window.zmUiCache?.clearAll();
  const nextPath=location.pathname+location.search+location.hash;
  if(editAccount){
    const params=new URLSearchParams({next:nextPath,account:'1'});
    location.replace('/login?'+params);
    return;
  }
  const landingUrl=nextPath&&nextPath!=='/'
    ? '/landing-page/index.html?'+new URLSearchParams({next:nextPath})
    : '/landing-page/index.html';
  location.replace(landingUrl);
}

let _zmLastAuthCheck=0;
async function _zmVerifySession(){
  if(localStorage.getItem('mongo-manager-demo')==='true')return;
  const now=Date.now();
  if(now-_zmLastAuthCheck<30000||_zmRedirectingToLogin)return;
  _zmLastAuthCheck=now;
  try{
    const res=await fetch('/api/auth/status',{headers:{'X-MongoDB-Manager':'1'},cache:'no-store'});
    if(res.status===401){managerLogin();return;}
    if(res.ok){
      const data=await res.json().catch(()=>null);
      if(data&&data.authenticated===false)managerLogin();
    }
  }catch{}
}
window.addEventListener('focus',_zmVerifySession);
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')_zmVerifySession();});

window.addEventListener('storage',event=>{
  if(event.key==='mongo-manager-demo')location.reload();
});

window.zmStorageModal=async function({csrfToken,openModal,closeModal,onSwitched,en=false}){
  const t=(vi,e)=>en?e:vi;
  if(localStorage.getItem('mongo-manager-demo')==='true'){
    openModal(
      t('Lưu trữ dữ liệu (Xem thử)','App Data Storage (Preview)'),
      `<div class="callout neutral">${t('Chế độ xem thử đang dùng dữ liệu SQLite mẫu và không lưu cấu hình lưu trữ thật.','Preview mode uses sample SQLite data and does not save real storage settings.')}</div>`,
      async()=>{closeModal?.();}
    );
    return;
  }
  const req=async(url,body)=>{
    const res=await fetch(url,{method:body?'POST':'GET',headers:{'Content-Type':'application/json','X-MongoDB-Manager':'1','X-CSRF-Token':csrfToken||'',...(window.zmWorkspaceHelper?window.zmWorkspaceHelper.headers():{})},body:body?JSON.stringify(body):undefined});
    if(res.status===401){managerLogin();throw new Error('HTTP 401');}
    const data=await res.json().catch(()=>({}));
    if(!res.ok)throw new Error(typeof data.detail==='string'?data.detail:'HTTP '+res.status);
    return data;
  };
  const info=await req('/api/storage/config');
  const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const presets=info.presets||[];
  const presetHtml=presets.length?`<label class="field wide">${t('Chọn nhanh từ cụm MongoDB đã lưu','Quick pick from saved MongoDB cluster')}<select id="zm-st-preset"><option value="" selected>— ${t('Nhập chuỗi URI thủ công','Enter custom URI')} —</option>${presets.map(p=>`<option value="${esc(p.id)}">${esc(p.name)} (${esc(p.uri_masked)})</option>`).join('')}</select></label>`:'';
  const isAdmin=info.is_admin!==false;
  const isCustom=Boolean(info.custom_storage);
  const currentMode=isAdmin?(info.backend==='sqlite'?'sqlite':'mongodb'):(info.backend==='sqlite'?'sqlite':(isCustom?'custom':'system'));
  const activeLabel=info.backend==='mongodb'
    ?(isAdmin||isCustom?('Cloud MongoDB ('+esc(info.database)+')'):t('Cloud hệ thống (Mặc định)','System Cloud (Default)'))
    :t('Cục bộ (SQLite)','Local (SQLite)');
  const modeOptions=isAdmin
    ?`<option value="mongodb" ${currentMode==='mongodb'?'selected':''}>${t('Cloud (MongoDB)','Cloud (MongoDB)')}</option>
      <option value="sqlite" ${currentMode==='sqlite'?'selected':''}>${t('Cục bộ (SQLite)','Local (SQLite)')}</option>`
    :`<option value="system" ${currentMode==='system'?'selected':''}>${t('Dữ liệu chung hệ thống (Cloud)','System Cloud (Default)')}</option>
      <option value="custom" ${currentMode==='custom'?'selected':''}>${t('Tự dùng dữ liệu riêng (MongoDB Cloud)','Custom MongoDB Cloud')}</option>
      <option value="sqlite" ${currentMode==='sqlite'?'selected':''}>${t('Cục bộ (SQLite)','Local (SQLite)')}</option>`;
  const mongoErrHtml=info.mongo_error?`<div class="callout error" style="margin-bottom:12px"><strong>${t('Không kết nối được Cloud MongoDB — đang chạy tạm trên SQLite cục bộ','Cloud MongoDB unavailable — running on local SQLite fallback')}</strong><br><small>${esc(info.mongo_error)}</small></div>`:'';
  const bodyHtml=`${mongoErrHtml}<div class="callout neutral" style="margin-bottom:12px">
    <strong>${t('Đang dùng: ','Active: ')}${activeLabel}</strong><br>
    <small>Local: ${info.sqlite_count} ${t('bản ghi','records')}${info.mongo_count!=null?' · Cloud MongoDB: '+info.mongo_count+' '+t('bản ghi','records'):''}</small>
  </div>
  <div class="form-grid" id="zm-storage-fields">
    <label class="field">${t('Chế độ lưu trữ','Storage mode')}<select name="mode" id="zm-st-backend">
      ${modeOptions}
    </select></label>
    <label class="field">${t('Áp dụng cho','Apply to')}<select name="scope" id="zm-st-scope">
      <option value="both" selected>${t('Cả 2 bên (MongoDB & VPS Manager)','Both apps (MongoDB & VPS Manager)')}</option>
      <option value="single">${t('Chỉ trang hiện tại','Current app only')}</option>
    </select></label>
  </div>
  <div id="zm-mongo-only">
    <div class="form-grid" style="margin-top:12px">
      ${presetHtml}
      <label class="field wide">${t('Chuỗi kết nối MongoDB Cloud (URI)','Cloud MongoDB Connection URI')}<input name="uri" autocomplete="off" value="${esc(info.has_uri?(info.uri_masked||''):'')}" placeholder="mongodb://user:pass@host:27017/?authSource=admin"></label>
      <label class="field wide">${t('Tên Database riêng','Database name')}<input name="database" value="${esc(info.database||(isAdmin?'zm_manager':''))}" placeholder="zm_manager"><small>${t('MongoDB tự tạo database này (ví dụ zm_manager) tách biệt hoàn toàn với dữ liệu app của bạn.','MongoDB creates this database separately from your app databases.')}</small></label>
    </div>
    <div style="display:flex;flex-wrap:wrap;gap:8px;margin-top:10px">
      <button type="button" class="button small" data-tone="info" id="zm-st-test">${t('Kiểm tra kết nối','Test connection')}</button>
      <button type="button" class="button small" data-tone="create" id="zm-st-s2m">${t('Đồng bộ lên Cloud (MongoDB)','Sync to Cloud (MongoDB)')}</button>
      <button type="button" class="button small" data-tone="configure" id="zm-st-m2s">${t('Tải từ Cloud về máy','Pull from Cloud to Local')}</button>
    </div>
  </div>
  <output id="zm-st-out" style="display:block;margin-top:10px;font-size:12px"></output>`;
  openModal(t('Lưu trữ dữ liệu Cloud (MongoDB)','Cloud Data Storage (MongoDB)'),bodyHtml,async formEl=>{
    const fd=formEl instanceof FormData?formEl:new FormData(formEl);
    const rootEl=document.getElementById('modal');
    const pid=rootEl.querySelector('#zm-st-preset')?.value||'';
    const rawUri=(fd.get('uri')||'').trim();
    const effectiveUri=(pid||(info.has_uri&&rawUri===(info.uri_masked||'').trim()))?'':rawUri;
    const chosen=String(fd.get('mode')||currentMode);
    const payload=isAdmin
      ?{backend:chosen,scope:fd.get('scope')||'both',uri:effectiveUri,database:(fd.get('database')||'zm_manager').trim(),profile_id:pid,auto_sync:true}
      :{mode:chosen,backend:chosen==='sqlite'?'sqlite':'mongodb',scope:fd.get('scope')||'both',uri:effectiveUri,database:(fd.get('database')||'zm_manager').trim(),profile_id:pid,auto_sync:true};
    await req('/api/storage/switch',payload);
    closeModal();
    if(onSwitched)onSwitched();
  });
  const root=document.getElementById('modal');
  const out=root.querySelector('#zm-st-out'),uriInput=root.querySelector('[name=uri]'),presetSel=root.querySelector('#zm-st-preset'),backendSel=root.querySelector('#zm-st-backend'),mongoBox=root.querySelector('#zm-mongo-only');
  const syncMongoBox=()=>{if(mongoBox)mongoBox.hidden=!['mongodb','custom'].includes(backendSel.value);};
  backendSel.onchange=syncMongoBox;syncMongoBox();
  if(presetSel){
    const byId=new Map(presets.map(p=>[p.id,p]));
    presetSel.onchange=()=>{uriInput.value=byId.get(presetSel.value)?.uri_masked||'';};
    uriInput.oninput=()=>{if(uriInput.value.trim())presetSel.value='';};
  }
  const getParams=()=>{
    const rawUri=(uriInput.value||'').trim();
    const pid=presetSel?.value||'';
    const effectiveUri=(pid||(info.has_uri&&rawUri===(info.uri_masked||'').trim()))?'':rawUri;
    return {uri:effectiveUri,database:(root.querySelector('[name=database]').value||'zm_manager').trim(),profile_id:pid};
  };
  root.querySelector('#zm-st-test').onclick=async()=>{
    out.textContent=t('Đang kiểm tra kết nối…','Testing connection…');
    try{const r=await req('/api/storage/test',getParams());out.textContent='✓ '+t('Kết nối OK','Connected')+' · MongoDB '+r.version+' · '+r.latency_ms+' ms ('+(r.collections.length?r.collections.join(', '):t('DB mới chưa có collection','New DB'))+')';}
    catch(e){out.textContent='✗ '+e.message;}
  };
  root.querySelector('#zm-st-s2m').onclick=async()=>{
    out.textContent=t('Đang đồng bộ SQLite → MongoDB…','Syncing SQLite → MongoDB…');
    try{const r=await req('/api/storage/migrate',{direction:'sqlite_to_mongo',...getParams()});out.textContent='✓ '+t('Đã đồng bộ ','Migrated ')+r.migrated+' '+t('bản ghi','records')+' ('+r.kinds+' collections)';}
    catch(e){out.textContent='✗ '+e.message;}
  };
  root.querySelector('#zm-st-m2s').onclick=async()=>{
    out.textContent=t('Đang đồng bộ MongoDB → SQLite…','Syncing MongoDB → SQLite…');
    try{const r=await req('/api/storage/migrate',{direction:'mongo_to_sqlite',...getParams()});out.textContent='✓ '+t('Đã đồng bộ ','Migrated ')+r.migrated+' '+t('bản ghi về SQLite','records to SQLite');}
    catch(e){out.textContent='✗ '+e.message;}
  };
};

window.zmSmtpModal=async function({csrfToken,openModal,closeModal,onSaved,en=false}){
  const t=(vi,e)=>en?e:vi;
  const req=async(url,body)=>{
    const res=await fetch(url,{method:body?'POST':'GET',headers:{'Content-Type':'application/json','X-MongoDB-Manager':'1','X-CSRF-Token':csrfToken||''},body:body?JSON.stringify(body):undefined});
    if(res.status===401){managerLogin();throw new Error('HTTP 401');}
    const data=await res.json().catch(()=>({}));
    if(!res.ok)throw new Error(typeof data.detail==='string'?data.detail:'HTTP '+res.status);
    return data;
  };
  const cfg=await req('/api/auth/settings');
  const s=cfg.smtp||{};
  const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const bodyHtml=`<div class="callout" style="margin-bottom:12px">
    ${t('Nếu dùng Gmail, điền Host <code>smtp.gmail.com</code>, Port <code>587</code> và tạo <strong>App Password</strong> tại:','For Gmail, use Host <code>smtp.gmail.com</code>, Port <code>587</code> and create an <strong>App Password</strong> at:')}
    <a href="https://myaccount.google.com/apppasswords" target="_blank" rel="noopener noreferrer" style="color:var(--green);font-weight:650;text-decoration:underline">${t('Google App Passwords ↗','Google App Passwords ↗')}</a>
  </div>
  ${s.from_env?`<p class="callout warn" style="margin-bottom:12px">${t('Đang dùng biến môi trường SMTP_HOST / SMTP_USER / SMTP_PASSWORD.','Currently overridden by SMTP_* env vars.')}</p>`:''}
  <div class="form-grid">
    <label class="field"><span>SMTP Host</span><input name="host" value="${esc(s.host||'smtp.gmail.com')}" placeholder="smtp.gmail.com"></label>
    <label class="field"><span>SMTP Port</span><input name="port" type="number" min="1" max="65535" value="${esc(s.port||587)}"></label>
    <label class="field"><span>${t('Email đăng nhập SMTP','SMTP Username')}</span><input name="user" value="${esc(s.user||'')}" placeholder="yourname@gmail.com"></label>
    <label class="field"><span>${t('Mật khẩu / App Password','Password / App Password')}</span><input name="password" type="password" autocomplete="new-password" value="" placeholder="${s.has_password?t('•••••••• (đã lưu, để trống để giữ nguyên)','•••••••• (saved, leave blank to keep)'):'xxxx xxxx xxxx xxxx'}"></label>
    <label class="field wide"><span>${t('Email hiển thị (From)','From Email')}</span><input name="from_email" value="${esc(s.from_email||'')}" placeholder="ZM Manager <yourname@gmail.com>"></label>
  </div>`;
  openModal(t('Cấu hình gửi Email (SMTP)','Email Settings (SMTP)'),bodyHtml,async formEl=>{
    const fd=formEl instanceof FormData?formEl:new FormData(formEl);
    await req('/api/auth/settings',{
      allow_registration:cfg.allow_registration!==false,
      smtp_host:(fd.get('host')||'').trim(),
      smtp_port:Number(fd.get('port')||587),
      smtp_user:(fd.get('user')||'').trim(),
      smtp_password:(fd.get('password')||'').trim(),
      smtp_from:(fd.get('from_email')||'').trim(),
    });
    closeModal();
    if(onSaved)onSaved();
  });
};

(()=>{
  const SVG_NS='http://www.w3.org/2000/svg';
  const ICONS={
    x:'M18 6 6 18 M6 6l12 12',
    check:'M20 6 9 17l-5-5',
    save:'M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z M17 21v-8H7v8 M7 3v5h8',
    trash:'M3 6h18 M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2 M6 6l1 14a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1l1-14 M10 11v6 M14 11v6',
    copy:'M9 9h11v11H9z M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1',
    download:'M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4 M7 10l5 5 5-5 M12 15V3',
    upload:'M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4 M17 8l-5-5-5 5 M12 3v12',
    refresh:'M3 12a9 9 0 0 1 15-6.7L21 8 M21 3v5h-5 M21 12a9 9 0 0 1-15 6.7L3 16 M3 21v-5h5',
    play:'M6 4l14 8-14 8V4z',
    stop:'M6 6h12v12H6z',
    edit:'M12 20h9 M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z',
    lock:'M7 11V7a5 5 0 0 1 10 0v4 M5 11h14v10H5z',
    unlock:'M7 11V7a5 5 0 0 1 9.9-1 M5 11h14v10H5z',
    key:'M7.5 15.5a4.5 4.5 0 1 0 0-9 4.5 4.5 0 0 0 0 9z M11 11l10-8 M18 5.5l2.5 2.5 M15 8l2 2',
    send:'M22 2 11 13 M22 2l-7 20-4-9-9-4 20-7z',
    login:'M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4 M10 17l5-5-5-5 M15 12H3',
    logout:'M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4 M16 17l5-5-5-5 M21 12H9',
    link:'M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71 M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71',
    back:'M19 12H5 M12 19l-7-7 7-7',
    arrow:'M5 12h14 M12 5l7 7-7 7',
    activity:'M22 12h-4l-3 9L9 3l-3 9H2',
    terminal:'M4 5h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z M7 10l3 3-3 3 M12 16h5',
    folder:'M3 7a2 2 0 0 1 2-2h5l2 2h7a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z',
    eye:'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12Z M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z',
    settings:'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z',
    db:'M12 5c4.97 0 9-1.34 9-3s-4.03-3-9-3-9 1.34-9 3 4.03 3 9 3z M3 5v14c0 1.66 4.03 3 9 3s9-1.34 9-3V5 M3 12c0 1.66 4.03 3 9 3s9-1.34 9-3',
    server:'M4 4h16v6H4z M4 14h16v6H4z M7 7h.01 M7 17h.01',
    user:'M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2 M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z',
    pkg:'M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z M3.3 7l8.7 5 8.7-5 M12 22V12',
    plus:'M12 5v14 M5 12h14',
    search:'M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16z M21 21l-4.35-4.35',
    help:'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20z M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3 M12 17h.01',
    grid:'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',
    globe:'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20z M2 12h20 M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z',
    shield:'M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z',
    columns:'M12 3v18 M3 5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5z',
    up:'M18 15l-6-6-6 6',
    down:'M6 9l6 6 6-6',
    chevron:'M9 18l6-6-6-6',
  };
  function pickIcon(el,text){
    const raw=(text||'').trim().toLowerCase();
    const act=(el.dataset.act||'').toLowerCase();
    const id=(el.id||'').toLowerCase();
    const tone=(el.dataset.tone||'').toLowerCase();
    const hay=raw+' '+act+' '+id;
    if(el.classList.contains('danger')||tone==='remove'||/\b(xóa|delete|remove|drop|gỡ|uninstall|prune|purge|dọn)\b/.test(hay))return 'trash';
    if(/\b(hủy google|unlink|đăng xuất|sign out|logout)\b/.test(hay))return 'logout';
    if(/\b(hủy|cancel|đóng|close|bỏ qua|skip)\b/.test(raw)||id==='cancel'||act==='modal-close')return 'x';
    if(/\b(sao chép|chép|copy|đã chép|copied)\b/.test(hay))return 'copy';
    if(/\b(di chuyển|move)\b/.test(hay))return 'arrow';
    if(/\b(thu gọn|thu nhỏ|collapse)\b/.test(raw))return 'up';
    if(/\b(mở rộng|expand)\b/.test(raw))return 'down';
    if(/\b(khung|pane|dual|split)\b/.test(raw))return 'columns';
    if(/\b(tải về|tải từ|download|pull|export|xuất)\b/.test(hay))return 'download';
    if(/\b(tải lên|upload|deploy|triển khai|đồng bộ lên|push|import|nhập)\b/.test(hay))return 'upload';
    if(/\b(khởi động lại|restart|làm mới|refresh|reload|gia hạn|renew|đồng bộ|sync|thử lại|retry)\b/.test(hay))return 'refresh';
    if(/\b(dừng|stop|tạm dừng|pause|tắt|disable|ngắt|disconnect)\b/.test(hay))return 'stop';
    if(/\b(chạy|start|run|khởi động|tiếp tục|resume|bật|enable|exec)\b/.test(hay))return 'play';
    if(/\b(mở khóa|unlock)\b/.test(hay))return 'unlock';
    if(/\b(khóa|lock)\b/.test(hay))return 'lock';
    if(/\b(mật khẩu|password|đặt lại mk|reset pw|khôi phục|recovery|ssh key|keyfile|token|ssl|cert)\b/.test(hay))return 'key';
    if(/\b(gửi|send|smtp|email)\b/.test(hay))return 'send';
    if(/\b(đăng nhập|sign in|login)\b/.test(hay))return 'login';
    if(/\b(kết nối|connect|liên kết|link)\b/.test(hay))return 'link';
    if(/\b(lưu|save)\b/.test(hay))return 'save';
    if(/\b(xác nhận|confirm|đã hiểu|got it|áp dụng|apply|hoàn tất|done)\b/.test(hay))return 'check';
    if(/\b(sửa|chỉnh|edit|đổi tên|rename|cập nhật|update|chmod|phân quyền)\b/.test(hay))return 'edit';
    if(/\b(tổng quan|overview|dashboard)\b/.test(hay))return 'grid';
    if(/\b(nginx|domain|tên miền|website)\b/.test(hay))return 'globe';
    if(/\b(firewall|tường lửa|bảo mật|security|ufw|oci)\b/.test(hay))return 'shield';
    if(/\b(kiểm tra|test|check|chẩn đoán|diagnose|inspect|ping|xác thực|validate)\b/.test(hay))return 'activity';
    if(/\b(nhật ký|logs?|terminal|shell|console|ssh|cli|lệnh|broadcast)\b/.test(hay))return 'terminal';
    if(/\b(thư mục|folder|file|tệp|duyệt|browse)\b/.test(raw+' '+act)||/\bsftp\b/.test(raw))return 'folder';
    if(/\b(xem|view|preview|demo|chi tiết|detail|hiện|show)\b/.test(hay))return 'eye';
    if(/\b(hướng dẫn|guide|help|trợ giúp)\b/.test(hay))return 'help';
    if(/\b(tìm|search|lọc|filter|truy vấn|query)\b/.test(hay))return 'search';
    if(/\b(cài|install|build|nâng cấp|upgrade|khởi tạo|init|setup|preset|kit)\b/.test(hay))return 'pkg';
    if(/\b(backup|restore|mongodb|database|db|lưu trữ|storage|collection|index)\b/.test(hay))return 'db';
    if(/\b(máy chủ|server|vps|cục bộ|local|host|node|container|docker)\b/.test(hay))return 'server';
    if(/\b(người dùng|tài khoản|user|account|đăng ký|register)\b/.test(hay))return 'user';
    if(/\b(cấu hình|cài đặt|setting|config|tùy chọn|option|quản lý|manage)\b/.test(hay))return 'settings';
    if(/\b(quay lại|back|trước|prev)\b/.test(raw)||raw.startsWith('←'))return 'back';
    if(/\b(tiếp|next|mở workspace|open workspace|mở|open)\b/.test(raw)||raw.endsWith('→')||raw.endsWith('↗'))return 'arrow';
    if(tone==='create'||/\b(thêm|tạo|add|create|new)\b/.test(hay)||raw.startsWith('+'))return 'plus';
    if(el.type==='submit')return 'check';
    return 'chevron';
  }
  function makeSvg(name){
    const svg=document.createElementNS(SVG_NS,'svg');
    svg.setAttribute('class','zm-auto-ico');
    svg.setAttribute('viewBox','0 0 24 24');
    svg.setAttribute('width','14');
    svg.setAttribute('height','14');
    svg.setAttribute('fill','none');
    svg.setAttribute('stroke','currentColor');
    svg.setAttribute('stroke-width','1.9');
    svg.setAttribute('stroke-linecap','round');
    svg.setAttribute('stroke-linejoin','round');
    svg.setAttribute('aria-hidden','true');
    svg.style.flexShrink='0';
    const path=document.createElementNS(SVG_NS,'path');
    path.setAttribute('d',ICONS[name]||ICONS.chevron);
    svg.appendChild(path);
    return svg;
  }
  function decorateButton(el){
    if(!(el instanceof Element))return;
    if(el.dataset.noIcon!==undefined)return;
    if(el.classList.contains('icon-button')||el.classList.contains('host-picker-btn')||el.classList.contains('account-profile')||el.classList.contains('demo-toggle'))return;
    if(el.closest('.password-control,.term-shell,[data-section="terminal"]'))return;
    if(el.querySelector('svg,img,.spinner,.avatar,[aria-hidden="true"]'))return;
    const text=(el.textContent||'').trim();
    if(!text||!/\p{L}/u.test(text))return;
    if(!/^[\p{L}\p{N}]/u.test(text)||/[←→↑↓↗↖↘↙‹›«»✕×]$/u.test(text))return;
    el.prepend(makeSvg(pickIcon(el,text)));
  }
  function decorateTree(root=document){
    if(!(root instanceof Element||root instanceof Document))return;
    if(root instanceof Element&&root.matches('button.button,a.button,button.text-button,a.text-button'))decorateButton(root);
    root.querySelectorAll('button.button,a.button,button.text-button,a.text-button').forEach(decorateButton);
  }
  window.zmDecorateButtons=decorateTree;
  let raf=0;
  const schedule=()=>{if(raf)return;raf=requestAnimationFrame(()=>{raf=0;decorateTree(document.body);});};
  const init=()=>{
    if(!document.body)return;
    decorateTree(document.body);
    new MutationObserver(muts=>{
      for(const m of muts){
        if(m.addedNodes&&m.addedNodes.length){
          let relevant=false;
          for(const n of m.addedNodes){if(!(n instanceof Element&&n.classList.contains('zm-auto-ico'))){relevant=true;break;}}
          if(relevant){schedule();return;}
        }
      }
    }).observe(document.body,{childList:true,subtree:true});
  };
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});
  else init();
})();
