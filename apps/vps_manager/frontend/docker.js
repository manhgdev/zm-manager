const dockerTabs=new Map();
const ICON_REFRESH='<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12a9 9 0 1 1-2.64-6.36"/><path d="M21 3v6h-6"/></svg>';
const ICON_GEAR='<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.09a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.09a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>';
const DOCKER_BTN_ICONS={
  logs:'<rect x="3" y="4" width="18" height="16" rx="2"/><path d="m7 9 3 3-3 3"/><path d="M12 15h5"/>',
  start:'<polygon points="6 4 20 12 6 20 6 4"/>',
  stop:'<rect x="6" y="6" width="12" height="12" rx="2"/>',
  restart:'<path d="M21 12a9 9 0 1 1-2.64-6.36"/><path d="M21 3v6h-6"/>',
  sftp:'<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z"/>',
  edit:'<path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"/>',
  remove:'<path d="M3 6h18"/><path d="M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/><path d="M10 11v6"/><path d="M14 11v6"/>',
  check:'<polyline points="20 6 9 17 4 12"/>',
};
const dockerIcon=k=>`<svg viewBox="0 0 24 24" width="13.5" height="13.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${DOCKER_BTN_ICONS[k]||''}</svg>`;
function formatBytes(bytes){
  if(!bytes)return '0 B';
  const units=['B','KB','MB','GB'];let i=0,val=bytes;
  while(val>=1024&&i<units.length-1){val/=1024;i++;}
  return (i===0?val:val.toFixed(1))+' '+units[i];
}
async function dockerPage(view,path,rev){
  const host=$('#hosts').value,savedTab=dockerTabs.get(host)||sessionStorage.getItem('vps-docker-tab:'+host);
  if(view.dataset.sameView!=='1')view.innerHTML='<div class="loading"><span class="spinner"></span>'+escapeHTML(vt('Đang kiểm tra Docker…','Checking Docker…'))+'</div>';
  const state=await api(path+'/docker/status');
  if(rev!==revision)return;
  const containers=state.containers||[],hasRunning=containers.some(c=>c.State==='running');
  const tab=savedTab||(hasRunning?'containers':'portable');
  const ready=state.active&&state.compose;
  const tabTitle=tab==='compose'?'Docker Compose':tab==='portable'?vt('Đóng gói & Di chuyển VPS','Portable Stack (Export / Deploy)'):'Container';
  const tabButtons=hasRunning
    ? `<button data-dtab="containers">Container</button><button data-dtab="compose">Compose</button><button data-dtab="portable">${vt('Đóng gói & Di chuyển','Portable Stack')}</button>`
    : `<button data-dtab="portable">${vt('Đóng gói & Di chuyển','Portable Stack')}</button><button data-dtab="containers">Container</button><button data-dtab="compose">Compose</button>`;
  view.innerHTML=`<div class="vps-sections">${tabButtons}
    <div class="vps-section-actions"><button type="button" class="button small icon-btn" data-tone="configure" data-setup>${ICON_GEAR}<span>${vt('Cài đặt Docker','Docker Setup')}</span></button><button type="button" class="button small icon-btn" data-tone="info" data-refresh>${ICON_REFRESH}<span>${vt('Làm mới','Refresh')}</span></button></div></div><section class="vps-box docker-panel"><header><h2>${tabTitle}</h2>
    <span>${escapeHTML([state.engine?'Docker Engine':'',state.active?vt('Đang chạy','Running'):vt('Chưa kết nối daemon','Daemon unavailable'),state.compose?'Compose '+state.compose:''].filter(Boolean).join(' · '))}</span></header><div class="docker-body"></div></section>`;
  for(const btn of view.querySelectorAll('[data-dtab]')){
    btn.setAttribute('aria-pressed',String(btn.dataset.dtab===tab));
    btn.onclick=()=>{dockerTabs.set(host,btn.dataset.dtab);sessionStorage.setItem('vps-docker-tab:'+host,btn.dataset.dtab);vpsGetCache.clear();render();};
  }
  const openDockerKit=()=>{packagePages.set(host,'kits');softwareDrafts.set(host,{...(softwareDrafts.get(host)||{}),selected:softwareDrafts.get(host)?.selected||new Set(),mode:'kits',kit:'Docker',filter:'',search:''});location.hash='software';};
  view.querySelector('[data-setup]').onclick=openDockerKit;
  view.querySelector('[data-refresh]').onclick=()=>{vpsGetCache.clear();render();};
  const body=view.querySelector('.docker-body');
  const guideHtml=tab==='portable'
    ? `<div class="docker-guide"><strong>${vt('Hướng dẫn nhanh:','Quick guide:')}</strong> ${vt('Gom toàn bộ app PM2, Compose, Nginx + SSL và MongoDB thành 1 file <code>.tar.gz</code> để tải lên và chạy trên mọi VPS mới (không cần biết Docker vẫn dùng được).','Package PM2, Compose, Nginx + SSL and MongoDB into 1 <code>.tar.gz</code> file to deploy on any VPS.')}<details><summary>${vt('Xem 2 bước thực hiện','See 2-step workflow')}</summary><ol><li>${vt('<strong>Trên VPS cũ (mục 2 bên dưới):</strong> Tích chọn app PM2, Nginx, MongoDB rồi bấm <b>Đóng gói thành 1 file</b>.','<strong>On old VPS (section 2):</strong> Select PM2 apps, Nginx, MongoDB and click <b>Export</b>.')}</li><li>${vt('<strong>Trên VPS mới (mục 1 bên dưới):</strong> Chọn VPS mới ở thanh trên cùng (hoặc tải file <code>.tar.gz</code> lên) → bấm <b>Triển khai lên VPS này</b>.','<strong>On new VPS (section 1):</strong> Switch host (or upload <code>.tar.gz</code>) → click <b>Deploy here</b>.')}</li></ol></details></div>`
    : tab==='compose'
      ? `<div class="docker-guide">${vt('Dùng để chạy project đã có sẵn file <code>compose.yaml</code> trên VPS. Nhập đường dẫn tuyệt đối để kiểm tra service trước khi bật.','Run an existing <code>compose.yaml</code> on this VPS by entering its absolute path.')}</div>`
      : `<div class="docker-guide">${vt('Xem các container Docker đang chạy trên VPS, đọc 200 dòng log gần nhất hoặc Start / Stop / Restart.','Inspect running Docker containers, view the last 200 log lines, or Start / Stop / Restart.')}</div>`;
  if(tab==='portable'){
    await renderPortableStack(body,path,rev,guideHtml);
    return;
  }
  body.insertAdjacentHTML('beforeend',guideHtml);
  if(!ready){
    const fix=document.createElement('button');fix.className='button small icon-btn';fix.dataset.tone='configure';fix.innerHTML=ICON_GEAR+'<span>'+vt('Mở bộ Docker','Open Docker kit')+'</span>';
    fix.onclick=openDockerKit;
    body.append(fix);
    if(state.error){const reason=document.createElement('p');reason.textContent=state.error;body.append(reason);}
    if(!state.active || tab==='compose')return;
  }
  if(tab==='compose'){
    body.insertAdjacentHTML('beforeend',`<form class="compose-form"><label class="field">${vt('File Compose trên VPS','Compose file on server')}<input name="filename" placeholder="/opt/app/compose.yaml" required></label>
    <label><input type="checkbox" name="pull"> ${vt('Tải image mới trước khi triển khai','Pull images before deploying')}</label>
    <div class="actions"><button class="button small icon-btn" data-tone="create" type="submit">${dockerIcon('check')}<span>${vt('Kiểm tra cấu hình','Check configuration')}</span></button><button type="button" class="button small icon-btn" data-compose-sftp>${dockerIcon('sftp')}<span>SFTP</span></button></div><p role="alert"></p></form>`);
    const form=body.querySelector('form');
    form.querySelector('[data-compose-sftp]').onclick=()=>{
      const raw=form.elements.filename.value.trim();
      const dir=raw&&raw.includes('/')?raw.slice(0,raw.lastIndexOf('/'))||'/':'/opt';
      window.openSftpForMachine?.(host,dir,{singlePane:true});
    };
    form.onsubmit=async e=>{
      e.preventDefault();const btn=form.querySelector('button'), filename=form.elements.filename.value.trim(),pull=form.elements.pull.checked;
      btn.disabled=true;form.querySelector('[role=alert]').textContent='';
      try{
        const plan=await api(path+'/docker/plan?'+new URLSearchParams({filename}));
        if(!form.isConnected)return;
        modal(vt('Triển khai Compose','Deploy Compose'),'<p>'+escapeHTML($('#hosts').selectedOptions[0].textContent)+' · '+escapeHTML(plan.project)+'</p><code>'+escapeHTML(filename)+'</code><ul>'+plan.services.map(s=>'<li>'+escapeHTML(s.name)+' · '+escapeHTML(s.image)+'</li>').join('')+'</ul><p>'+(pull?'docker compose pull → ':'')+'docker compose up -d</p>',()=>submit('docker/deploy',{filename,pull,revision:plan.revision}));
      }catch(err){form.querySelector('[role=alert]').textContent=err.message;}finally{btn.disabled=false;}
    };
    return;
  }
  if(!containers.length){body.insertAdjacentHTML('beforeend','<p class="stack-muted">'+escapeHTML(vt('Chưa có container trên VPS.','No containers on this server.'))+'</p>');return;}
  body.insertAdjacentHTML('beforeend',`<div class="table-wrap"><table><thead><tr><th>#</th><th>Container</th><th>${vt('Trạng thái','Status')}</th><th>Port</th><th></th></tr></thead><tbody></tbody></table></div><div class="panel-foot" id="docker-pager"></div>`);
  const tbody=body.querySelector('tbody'),pager=body.querySelector('#docker-pager');
  let dPage=1,dPageSize=Number(sessionStorage.getItem('vps-docker-ps')||25);
  const opMeta={logs:{label:'Log',tone:'info'},start:{label:'Start',tone:'create'},stop:{label:'Stop',tone:'remove'},restart:{label:'Restart',tone:'warning'}};
  function drawDockerPage(){
    tbody.replaceChildren();
    const totalPages=Math.max(1,Math.ceil(containers.length/dPageSize));
    if(dPage>totalPages)dPage=totalPages;
    const start=(dPage-1)*dPageSize,slice=containers.slice(start,start+dPageSize);
    for(const [pos,c] of slice.entries()){
      const running=c.State==='running',tone=running?'create':c.State==='exited'?'remove':'warning';
      const portHtml=c.Ports
        ?String(c.Ports).split(/,\s*/).filter(Boolean).map(p=>'<span class="docker-port-item">'+escapeHTML(p)+'</span>').join('')
        :'—';
      const tr=document.createElement('tr');
      tr.innerHTML='<td class="row-number">'+(start+pos+1)+'</td>'
        +'<td class="docker-name"><strong>'+escapeHTML(c.Names)+'</strong><code title="'+escapeHTML(c.Image)+'">'+escapeHTML(c.Image)+'</code></td>'
        +'<td><span class="site-tag" data-tone="'+tone+'">'+escapeHTML(c.Status||c.State||'—')+'</span></td>'
        +'<td class="docker-ports">'+portHtml+'</td>'
        +'<td><div class="docker-actions button-row"></div></td>';
      const act=tr.querySelector('.docker-actions');
      for(const op of ['logs',...(running?['stop','restart']:['start'])]){
        const meta=opMeta[op],btn=document.createElement('button');
        btn.type='button';btn.className='button small icon-btn';btn.dataset.tone=meta.tone;btn.innerHTML=dockerIcon(op)+'<span>'+meta.label+'</span>';
        btn.onclick=async()=>{
          if(op!=='logs'){modal(meta.label+' · '+escapeHTML(c.Names),'<p>'+escapeHTML($('#hosts').selectedOptions[0].textContent)+' · '+escapeHTML(c.Image)+'</p>',()=>submit('docker/container',{container:c.ID,operation:op}));return;}
          btn.disabled=true;
          try{const result=await api(path+'/docker/logs?'+new URLSearchParams({container:c.ID}));
            if(btn.isConnected)modal('Log · '+escapeHTML(c.Names),'<pre>'+escapeHTML(result.text||vt('Chưa có log.','No logs yet.'))+'</pre>',async()=>{});
          }catch(err){if(btn.isConnected)modal('Docker','<p>'+escapeHTML(err.message)+'</p>',async()=>{});}
          finally{btn.disabled=false;}
        };
        act.append(btn);
      }
      if(c.compose_dir&&typeof window.openSftpForMachine==='function'){
        const sftpBtn=document.createElement('button');
        sftpBtn.type='button';sftpBtn.className='button small icon-btn';sftpBtn.innerHTML=dockerIcon('sftp')+'<span>SFTP</span>';
        sftpBtn.onclick=()=>window.openSftpForMachine(host,c.compose_dir,{singlePane:true});
        act.append(sftpBtn);
      }
      const sep=document.createElement('span');sep.className='srv-act-sep';sep.setAttribute('aria-hidden','true');act.append(sep);
      const editBtn=document.createElement('button');
      const editLbl=vt('Sửa','Edit');
      editBtn.type='button';editBtn.className='button small srv-icon-btn';editBtn.dataset.tone='configure';editBtn.title=editLbl;editBtn.setAttribute('aria-label',editLbl);editBtn.innerHTML=dockerIcon('edit');
      editBtn.onclick=()=>{
        const composeNote=c.compose_dir?'<p><small>'+escapeHTML(vt('Thư mục Compose: ','Compose directory: '))+'<code>'+escapeHTML(c.compose_dir)+'</code></small></p>':'';
        modal(vt('Sửa container','Edit container')+' · '+escapeHTML(c.Names),
          '<p>'+escapeHTML($('#hosts').selectedOptions[0].textContent)+' · <code>'+escapeHTML(c.Image)+'</code></p>'
          +'<label class="field">'+vt('Tên container','Container name')+'<input name="name" required pattern="[a-zA-Z0-9][a-zA-Z0-9_.-]{0,99}" value="'+escapeHTML(c.Names)+'"></label>'
          +composeNote,
          form=>submit('docker/container',{container:c.ID,operation:'rename',name:form.get('name').trim()}));
      };
      act.append(editBtn);
      const delBtn=document.createElement('button');
      const delLbl=vt('Xóa','Delete');
      delBtn.type='button';delBtn.className='button small srv-icon-btn';delBtn.dataset.tone='remove';delBtn.title=delLbl;delBtn.setAttribute('aria-label',delLbl);delBtn.innerHTML=dockerIcon('remove');
      delBtn.onclick=()=>modal(vt('Xóa container','Delete container')+' · '+escapeHTML(c.Names),
        '<p>'+escapeHTML($('#hosts').selectedOptions[0].textContent)+' · <code>'+escapeHTML(c.Image)+'</code></p><p><small>'+escapeHTML(vt('Chạy docker rm -f để xóa container khỏi VPS.','Runs docker rm -f to remove this container from the server.'))+'</small></p>',
        ()=>submit('docker/container',{container:c.ID,operation:'remove'}));
      act.append(delBtn);
      tbody.append(tr);
    }
    pager.innerHTML='<div class="actions"><label style="font-size:11px;display:inline-flex;align-items:center;gap:6px">'+vt('Hiển thị','Show')+' <select id="docker-ps" style="padding:3px 6px;border:1px solid var(--line);border-radius:6px">'+[10,25,50,100].map(n=>'<option value="'+n+'"'+(dPageSize===n?' selected':'')+'>'+n+'</option>').join('')+'</select></label><span>'+vt('Trang ','Page ')+dPage+'/'+totalPages+' ('+containers.length+' container)</span></div><div class="actions"><button type="button" class="button small" id="docker-prev"'+(dPage<=1?' disabled':'')+'>‹ '+vt('Trước','Prev')+'</button><button type="button" class="button small" id="docker-next"'+(dPage>=totalPages?' disabled':'')+'>'+vt('Sau','Next')+' ›</button></div>';
    pager.querySelector('#docker-ps').onchange=e=>{dPageSize=Number(e.target.value);sessionStorage.setItem('vps-docker-ps',String(dPageSize));dPage=1;drawDockerPage();};
    pager.querySelector('#docker-prev').onclick=()=>{if(dPage>1){dPage--;drawDockerPage();}};
    pager.querySelector('#docker-next').onclick=()=>{if(dPage<totalPages){dPage++;drawDockerPage();}};
  }
  drawDockerPage();
}

async function renderPortableStack(body,path,rev,guideHtml=''){
  body.innerHTML=`${guideHtml}<div class="stack-grid">
    <section class="stack-card">
      <div class="stack-card-head">
        <div><h3>${vt('1. Tải lên & Chạy trên VPS này','1. Upload & Deploy to this VPS')}</h3>
        <small>${vt('Tải lên 1 file gói (.tar.gz) chứa Project (PM2/Compose), Nginx, SSL và MongoDB để triển khai tự động.','Upload a single .tar.gz bundle (PM2/Compose, Nginx, SSL, MongoDB) to deploy automatically.')}</small></div>
      </div>
      <form class="stack-upload-form">
        <input type="file" name="file" accept=".tar.gz,.tgz" required>
        <button class="button small primary" type="submit">${vt('Tải lên gói (.tar.gz)','Upload bundle (.tar.gz)')}</button>
        <span class="stack-upload-msg" role="alert"></span>
      </form>
      <div class="stack-bundles-list"><p class="stack-muted">${vt('Đang tải danh sách gói…','Loading bundles…')}</p></div>
    </section>
    <section class="stack-card">
      <div class="stack-card-head">
        <div><h3>${vt('2. Đóng gói VPS hiện tại thành 1 file','2. Export this VPS into 1 bundle')}</h3>
        <small>${vt('Quét các app PM2, Docker Compose, Nginx + SSL và dữ liệu MongoDB đang chạy trên VPS này để tải về hoặc đẩy sang VPS khác.','Scan running PM2 apps, Docker Compose, Nginx + SSL, and MongoDB on this VPS.')}</small></div>
        <button type="button" class="button small icon-btn" id="stack-rescan">${ICON_REFRESH}<span>${vt('Quét lại VPS','Scan VPS')}</span></button>
      </div>
      <div class="stack-scan-area"><p class="stack-muted">${vt('Đang quét ứng dụng, Nginx và MongoDB trên VPS…','Scanning apps, Nginx and MongoDB…')}</p></div>
    </section>
  </div>`;

  const bundlesList=body.querySelector('.stack-bundles-list');
  const uploadForm=body.querySelector('.stack-upload-form');
  const uploadMsg=body.querySelector('.stack-upload-msg');

  async function loadBundles(){
    try{
      const data=await api('vps/docker/bundles');
      if(!bundlesList.isConnected)return;
      const rows=data.bundles||[];
      if(!rows.length){
        bundlesList.innerHTML=`<p class="stack-muted">${vt('Chưa có gói nào trên Manager. Hãy tải lên file .tar.gz hoặc đóng gói từ VPS bên dưới.','No bundles yet. Upload a .tar.gz or export from a VPS below.')}</p>`;
        return;
      }
      bundlesList.innerHTML='';
      for(const b of rows){
        const m=b.manifest||{};
        const tags=[
          (m.pm2_apps||[]).length?`${m.pm2_apps.length} PM2`:'',
          (m.compose_projects||[]).length?`${m.compose_projects.length} Compose`:'',
          (m.nginx_sites||[]).length?`${m.nginx_sites.length} Nginx`:'',
          (m.ssl_certs||[]).length?`${m.ssl_certs.length} SSL`:'',
          (m.mongodb||{}).included?'MongoDB':''
        ].filter(Boolean).join(' · ')||vt('Trống','Empty');
        const row=document.createElement('div');row.className='stack-bundle-row';
        row.innerHTML=`<div><strong>${escapeHTML(b.id)}</strong><small>${escapeHTML(formatBytes(b.size))} · ${escapeHTML(tags)}</small></div>
          <div class="docker-actions">
            <button type="button" class="button small primary" data-deploy>${vt('Triển khai lên VPS này','Deploy here')}</button>
            <a class="button small" href="/api/vps/docker/bundles/${encodeURIComponent(b.id)}/download">${vt('Tải về','Download')}</a>
            <button type="button" class="button small" data-tone="remove" data-del>${vt('Xóa','Delete')}</button>
          </div>`;
        row.querySelector('[data-deploy]').onclick=()=>{
          const hostName=$('#hosts').selectedOptions[0]?.textContent||host;
          const summaryList=[
            ...(m.pm2_apps||[]).map(a=>`<li>PM2: <strong>${escapeHTML(a.name)}</strong> (<code>${escapeHTML(a.cwd)}</code>)</li>`),
            ...(m.compose_projects||[]).map(c=>`<li>Compose: <strong>${escapeHTML(c.name)}</strong></li>`),
            ...(m.nginx_sites||[]).map(n=>`<li>Nginx: <strong>${escapeHTML(n.filename)}</strong> (${escapeHTML((n.domains||[]).join(', '))})</li>`),
            (m.mongodb||{}).included?`<li>MongoDB: <strong>dump.archive.gz</strong> (${escapeHTML(formatBytes(m.mongodb.size||0))})</li>`:''
          ].filter(Boolean).join('');
          modal(vt('Triển khai gói lên VPS','Deploy Bundle to VPS'),
            `<p>${vt('Máy chủ đích','Target VPS')}: <strong>${escapeHTML(hostName)}</strong></p>
             <code>${escapeHTML(b.id)}</code>
             <ul>${summaryList||'<li>—</li>'}</ul>
             <div class="stack-opts">
               <label><input type="checkbox" name="install_missing" checked> ${vt('Tự động cài phần mềm còn thiếu (Nginx, Node/PM2, Docker, Mongo tools)','Auto-install missing software (Nginx, Node/PM2, Docker, Mongo tools)')}</label>
               <label><input type="checkbox" name="restore_apps" checked> ${vt('Khôi phục & khởi chạy ứng dụng (PM2 / Compose)','Restore & start apps (PM2 / Compose)')}</label>
               <label><input type="checkbox" name="restore_nginx" checked> ${vt('Khôi phục cấu hình Nginx & chứng chỉ SSL','Restore Nginx & SSL certificates')}</label>
               <label><input type="checkbox" name="overwrite_nginx"> ${vt('Ghi đè file Nginx nếu đã tồn tại','Overwrite existing Nginx files')}</label>
               ${(m.mongodb||{}).included?`<label><input type="checkbox" name="restore_mongo" checked> ${vt('Khôi phục dữ liệu MongoDB (mongorestore)','Restore MongoDB data (mongorestore)')}</label>
               <label><input type="checkbox" name="mongo_drop"> ${vt('Xóa collection cũ trước khi restore (--drop)','Drop existing collections before restore (--drop)')}</label>
               <label class="field">${vt('MongoDB URI (để trống nếu dùng localhost:27017)','MongoDB URI (leave blank for localhost:27017)')}<input name="mongo_uri" placeholder="mongodb://user:pass@127.0.0.1:27017/?authSource=admin"></label>`:''}
               <label><input type="checkbox" name="open_firewall" checked> ${vt('Mở port 80, 443 trên UFW (nếu đang bật)','Open ports 80, 443 on UFW if active')}</label>
             </div>`,
            fd=>submit('stack/deploy',{
              bundle_id:b.id,
              install_missing:fd.get('install_missing')==='on',
              restore_apps:fd.get('restore_apps')==='on',
              restore_nginx:fd.get('restore_nginx')==='on',
              overwrite_nginx:fd.get('overwrite_nginx')==='on',
              restore_mongo:fd.get('restore_mongo')==='on',
              mongo_drop:fd.get('mongo_drop')==='on',
              mongo_uri:(fd.get('mongo_uri')||'').toString().trim(),
              open_firewall:fd.get('open_firewall')==='on',
            })
          );
        };
        row.querySelector('[data-del]').onclick=()=>{
          modal(vt('Xóa gói bundle','Delete bundle'),`<p>${vt('Bạn có chắc muốn xóa gói','Delete bundle')} <code>${escapeHTML(b.id)}</code>?</p>`,async()=>{
            await api('vps/docker/bundles/'+encodeURIComponent(b.id),undefined,'DELETE');
            await loadBundles();
          });
        };
        bundlesList.append(row);
      }
    }catch(err){
      if(bundlesList.isConnected)bundlesList.innerHTML=`<p role="alert">${escapeHTML(err.message)}</p>`;
    }
  }

  uploadForm.onsubmit=async e=>{
    e.preventDefault();
    const file=uploadForm.elements.file.files[0];
    if(!file)return;
    const btn=uploadForm.querySelector('button');
    btn.disabled=true;uploadMsg.textContent=vt('Đang tải lên…','Uploading…');
    try{
      if(previewMode)throw new Error(vt('Đang xem dữ liệu minh họa. Chuyển sang dữ liệu thật để thực hiện thao tác.','Preview mode uses sample data. Switch to live data to run this action.'));
      const wsHeaders=window.zmWorkspaceHelper?window.zmWorkspaceHelper.headers():{};
      const CHUNK_BYTES=20*1024*1024;
      const uploadId=file.size>CHUNK_BYTES?(Date.now().toString(36)+Math.random().toString(36).slice(2,8)):'';
      let data=null;
      for(let offset=0;offset<Math.max(file.size,1);offset+=CHUNK_BYTES){
        const end=Math.min(file.size,offset+CHUNK_BYTES);
        const slice=file.size?file.slice(offset,end):file;
        const isFinal=!uploadId||end>=file.size;
        const q=new URLSearchParams({filename:file.name});
        if(uploadId){q.set('upload_id',uploadId);q.set('offset',String(offset));q.set('final',isFinal?'true':'false');}
        if(file.size>CHUNK_BYTES)uploadMsg.textContent=vt('Đang tải lên… ','Uploading… ')+Math.round((offset/file.size)*100)+'%';
        const res=await fetch('/api/vps/docker/bundles/upload?'+q.toString(),{method:'POST',headers:{'Content-Type':'application/gzip','X-MongoDB-Manager':'1','X-CSRF-Token':csrf,...wsHeaders},body:slice});
        if(res.status===401){managerLogin();throw new Error('HTTP 401');}
        data=await res.json();
        if(!res.ok)throw new Error(data.detail||vt('Tải lên thất bại','Upload failed'));
        if(isFinal)break;
      }
      uploadMsg.textContent='';uploadForm.reset();
      await loadBundles();
    }catch(err){uploadMsg.textContent=err.message;}
    finally{btn.disabled=false;}
  };

  const scanArea=body.querySelector('.stack-scan-area');
  async function runScan(){
    scanArea.innerHTML=`<p class="stack-muted">${vt('Đang quét VPS…','Scanning VPS…')}</p>`;
    try{
      const scan=await api(path+'/stack/scan');
      if(rev!==revision||!scanArea.isConnected)return;
      const pm2Html=(scan.pm2||[]).length?(scan.pm2.map(a=>`<label class="stack-pick"><input type="checkbox" name="pm2_apps" value="${escapeHTML(a.name)}" checked> <span><strong>${escapeHTML(a.name)}</strong> <small>${escapeHTML(a.cwd)}${a.port?' · :'+escapeHTML(a.port):''}</small></span></label>`).join('')):`<p class="stack-muted">${vt('Không có app PM2 nào.','No PM2 apps found.')}</p>`;
      const compHtml=(scan.compose||[]).length?(scan.compose.map(c=>`<label class="stack-pick"><input type="checkbox" name="compose_projects" value="${escapeHTML(c.name)}" checked> <span><strong>${escapeHTML(c.name)}</strong> <small>${escapeHTML(c.dir)}</small></span></label>`).join('')):`<p class="stack-muted">${vt('Không có Compose project nào.','No Compose projects found.')}</p>`;
      const nginxHtml=(scan.nginx||[]).length?(scan.nginx.map(n=>`<label class="stack-pick"><input type="checkbox" name="nginx_files" value="${escapeHTML(n.filename)}" checked> <span><strong>${escapeHTML(n.filename)}</strong> <small>${escapeHTML((n.domains||[]).join(', ')||'—')}${n.ssl_certs?.length?' · SSL':''}</small></span></label>`).join('')):`<p class="stack-muted">${vt('Không có cấu hình Nginx nào.','No Nginx sites found.')}</p>`;
      const mongoInfo=scan.mongodb||{};
      const dbNames=(mongoInfo.databases||[]).map(d=>d.name).join(', ');
      scanArea.innerHTML=`<form class="stack-export-form">
        <div class="stack-scan-cols">
          <div><h4>PM2 Apps</h4>${pm2Html}</div>
          <div><h4>Docker Compose</h4>${compHtml}</div>
          <div><h4>Nginx & SSL</h4>${nginxHtml}</div>
        </div>
        <div class="stack-mongo-box">
          <label><input type="checkbox" name="include_ssl" checked> ${vt('Đóng gói kèm chứng chỉ SSL (/etc/letsencrypt/live)','Include SSL certificates (/etc/letsencrypt/live)')}</label>
          <label><input type="checkbox" name="include_mongo" ${mongoInfo.active&&mongoInfo.has_tools?'checked':''}> ${vt('Đóng gói dữ liệu MongoDB (mongodump --gzip)','Include MongoDB dump (mongodump --gzip)')} ${dbNames?`<small>(${escapeHTML(dbNames)})</small>`:''}</label>
          <label class="field">${vt('MongoDB URI (nếu cần xác thực, mặc định localhost:27017)','MongoDB URI (if auth enabled)')}<input name="mongo_uri" placeholder="mongodb://user:pass@127.0.0.1:27017/?authSource=admin"></label>
          <label class="field">${vt('Tên gói (tùy chọn)','Bundle name (optional)')}<input name="bundle_name" placeholder="my-vps-stack"></label>
        </div>
        <button type="submit" class="button small primary">${vt('Đóng gói thành 1 file (.tar.gz)','Export into 1 bundle (.tar.gz)')}</button>
        <p role="alert"></p>
      </form>`;
      const expForm=scanArea.querySelector('.stack-export-form');
      expForm.onsubmit=async e=>{
        e.preventDefault();
        const fd=new FormData(expForm);
        const payload={
          pm2_apps:fd.getAll('pm2_apps'),
          compose_projects:fd.getAll('compose_projects'),
          nginx_files:fd.getAll('nginx_files'),
          include_ssl:fd.get('include_ssl')==='on',
          include_mongo:fd.get('include_mongo')==='on',
          mongo_uri:(fd.get('mongo_uri')||'').toString().trim(),
          bundle_name:(fd.get('bundle_name')||'').toString().trim(),
        };
        expForm.querySelector('[role=alert]').textContent='';
        if(!payload.pm2_apps.length&&!payload.compose_projects.length&&!payload.nginx_files.length&&!payload.include_mongo){
          expForm.querySelector('[role=alert]').textContent=vt('Chọn ít nhất 1 thành phần để đóng gói.','Select at least 1 component to export.');
          return;
        }
        modal(vt('Xác nhận đóng gói VPS','Confirm VPS Export'),
          `<p>${vt('Hệ thống sẽ nén các thành phần đã chọn thành 1 file .tar.gz và lưu trên Manager để tải về hoặc triển khai sang VPS khác.','Selected components will be packaged into 1 .tar.gz bundle.')}</p>
           <ul>
             <li>PM2 Apps: <strong>${payload.pm2_apps.length}</strong></li>
             <li>Docker Compose: <strong>${payload.compose_projects.length}</strong></li>
             <li>Nginx sites: <strong>${payload.nginx_files.length}</strong> (SSL: ${payload.include_ssl?'Có':'Không'})</li>
             <li>MongoDB dump: <strong>${payload.include_mongo?'Có':'Không'}</strong></li>
           </ul>`,
          ()=>submit('stack/export',payload)
        );
      };
    }catch(err){
      if(scanArea.isConnected)scanArea.innerHTML=`<p role="alert">${escapeHTML(err.message)}</p>`;
    }
  }
  body.querySelector('#stack-rescan').onclick=runScan;
  await Promise.all([loadBundles(),runScan()]);
}
