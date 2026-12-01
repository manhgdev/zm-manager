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
  const activeLabel=info.backend==='mongodb'?'MongoDB ('+esc(info.database)+')':'SQLite (manager.sqlite3)';
  const bodyHtml=`<div class="callout neutral" style="margin-bottom:12px">
    <strong>${t('Đang dùng: ','Active: ')}${activeLabel}</strong><br>
    <small>SQLite: ${info.sqlite_count} ${t('bản ghi','records')}${info.mongo_count!=null?' · MongoDB: '+info.mongo_count+' '+t('bản ghi','records'):''}</small>
  </div>
  <div class="form-grid" id="zm-storage-fields">
    <label class="field">${t('Chế độ lưu trữ','Storage backend')}<select name="backend" id="zm-st-backend">
      <option value="sqlite"${info.backend==='sqlite'?' selected':''}>${t('SQLite cục bộ','Local SQLite')}</option>
      <option value="mongodb"${info.backend==='mongodb'?' selected':''}>${t('MongoDB riêng','Dedicated MongoDB')}</option>
    </select></label>
    <label class="field">${t('Áp dụng cho','Apply to')}<select name="scope" id="zm-st-scope">
      <option value="both" selected>${t('Cả 2 bên (MongoDB & VPS Manager)','Both apps (MongoDB & VPS Manager)')}</option>
      <option value="single">${t('Chỉ trang hiện tại','Current app only')}</option>
    </select></label>
  </div>
  <div id="zm-mongo-only"${info.backend==='mongodb'?'':' hidden'}>
    <div class="form-grid" style="margin-top:12px">
      ${presetHtml}
      <label class="field wide">${t('Chuỗi kết nối MongoDB (URI)','MongoDB Connection URI')}<input name="uri" autocomplete="off" value="${esc(info.has_uri?(info.uri_masked||''):'')}" placeholder="mongodb://user:pass@host:27017/?authSource=admin"></label>
      <label class="field wide">${t('Tên Database riêng','Database name')}<input name="database" value="${esc(info.database||'zm_manager')}" placeholder="zm_manager"><small>${t('MongoDB tự tạo database này (ví dụ zm_manager) tách biệt hoàn toàn với dữ liệu app của bạn.','MongoDB creates this database separately from your app databases.')}</small></label>
    </div>
    <div style="display:flex;flex-wrap:wrap;gap:8px;margin-top:10px">
      <button type="button" class="button small" data-tone="info" id="zm-st-test">${t('Kiểm tra kết nối','Test connection')}</button>
      <button type="button" class="button small" data-tone="create" id="zm-st-s2m">${t('Đồng bộ SQLite → MongoDB','Sync SQLite → MongoDB')}</button>
      <button type="button" class="button small" data-tone="configure" id="zm-st-m2s">${t('Đồng bộ MongoDB → SQLite','Sync MongoDB → SQLite')}</button>
    </div>
  </div>
  <output id="zm-st-out" style="display:block;margin-top:10px;font-size:12px"></output>`;
  openModal(t('Lưu trữ dữ liệu ứng dụng (SQLite / MongoDB)','App Data Storage (SQLite / MongoDB)'),bodyHtml,async formEl=>{
    const fd=formEl instanceof FormData?formEl:new FormData(formEl);
    const rootEl=document.getElementById('modal');
    const pid=rootEl.querySelector('#zm-st-preset')?.value||'';
    const rawUri=(fd.get('uri')||'').trim();
    const effectiveUri=(info.has_uri&&rawUri===(info.uri_masked||'').trim())?'':rawUri;
    await req('/api/storage/switch',{backend:fd.get('backend'),scope:fd.get('scope')||'both',uri:effectiveUri,database:(fd.get('database')||'zm_manager').trim(),profile_id:pid,auto_sync:true});
    closeModal();
    if(onSwitched)onSwitched();
  });
  const root=document.getElementById('modal');
  const out=root.querySelector('#zm-st-out'),uriInput=root.querySelector('[name=uri]'),presetSel=root.querySelector('#zm-st-preset'),backendSel=root.querySelector('#zm-st-backend'),mongoBox=root.querySelector('#zm-mongo-only');
  const syncMongoBox=()=>{if(mongoBox)mongoBox.hidden=backendSel.value!=='mongodb';};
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
