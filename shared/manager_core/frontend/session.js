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
  const bodyHtml=`<div class="callout neutral" style="margin-bottom:12px">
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
    const effectiveUri=(info.has_uri&&rawUri===(info.uri_masked||'').trim())?'':rawUri;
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
    presetSel.onchange=()=>{uriInput.value=byId.get(presetSel.value)?.uri||'';};
    uriInput.oninput=()=>{if(uriInput.value.trim())presetSel.value='';};
  }
  const getParams=()=>{
    const rawUri=(uriInput.value||'').trim();
    const effectiveUri=(info.has_uri&&rawUri===(info.uri_masked||'').trim())?'':rawUri;
    return {uri:effectiveUri,database:(root.querySelector('[name=database]').value||'zm_manager').trim(),profile_id:presetSel?.value||''};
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
    <label class="field"><span>${t('Mật khẩu / App Password','Password / App Password')}</span><input name="password" type="text" autocomplete="off" value="${esc(s.password||'')}" placeholder="xxxx xxxx xxxx xxxx"></label>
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
