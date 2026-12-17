const vt=(vi,en)=>vpsEnglish?en:vi;

async function accountDialog(){
  const path=endpoint(), rev=revision, btn=$('#account')||$('#settings-account'), orig=btn?.innerHTML;
  if(btn){btn.disabled=true;btn.textContent=vt('Đang tải…','Loading…');}
  let state;
  try{state=await api(path+'/account');}
  finally{if(btn){btn.disabled=false;if(orig)btn.innerHTML=orig;}}
  if(rev!==revision)return;
  const target=state.user+'@'+state.host+':'+state.port;
  const isRoot=state.user==='root';
  const canChange=Boolean(state.sudo);
  const fields='<p><strong>'+escapeHTML(target)+'</strong> · '+escapeHTML(state.auth)+'</p><p>sudo -n · '+(state.sudo?'✓':'—')+'　 SSH PasswordAuthentication · '+escapeHTML(state.password||'—')+'</p>';
  if(!canChange){modal('Tài khoản & SSH',fields+'<p>'+vt('Tài khoản SSH hiện tại chưa có quyền root hoặc sudo -n để đặt mật khẩu.','Current SSH user lacks root or sudo -n privileges to set passwords.')+'</p>',async()=>{});return;}
  modal('Tài khoản & SSH',fields+'<div class="form-grid"><label class="field">Mật khẩu Linux mới<input name="password" type="password" autocomplete="new-password" required></label><label class="field">Nhập lại mật khẩu<input name="repeat" type="password" autocomplete="new-password" required></label></div><p><label><input id="show-secret" type="checkbox"> Hiện mật khẩu</label></p><p><label><input name="enable" type="checkbox"> '+(isRoot?vt('Cho phép root đăng nhập SSH bằng mật khẩu','Allow root SSH password login'):vt('Cho phép user này đăng nhập SSH bằng mật khẩu','Allow SSH password login for this user'))+'</label></p>'+(isRoot?'':'<p><label><input name="set_root" type="checkbox"> '+vt('Đặt mật khẩu này cho cả root (và cho phép SSH root nếu bật ở trên)','Also set this password for root (and allow root SSH if enabled above)')+'</label></p>'),async form=>{
    if(form.get('password')!==form.get('repeat'))throw new Error('Hai mật khẩu chưa khớp.');
    await submit('password',{password:form.get('password'),enable:form.has('enable'),set_root:form.has('set_root')});
  });
  $('#show-secret').onchange=e=>{for(const input of $('#popup').querySelectorAll('[autocomplete=new-password]'))input.type=e.target.checked?'text':'password';};
}

const hostnameChanges=new Map();
function hostnameControls(view,path){
  const form=view.querySelector('.hostname-form'), input=form.elements.hostname;
  const status=view.querySelector('.hostname-status'), button=form.querySelector('button');
  const current=view.querySelector('.vps-hostname')||view.querySelector('.vps-machine h2');
  function sync(){
    const result=hostnameChanges.get(path);
    if(result?.name)current.textContent=result.name;
    status.textContent=result?.message||'';
    button.disabled=input.disabled=Boolean(result?.running);
  }
  sync();
  form.onsubmit=e=>{
    e.preventDefault();
    const name=input.value.trim().toLowerCase(),expected=current.textContent.trim();
    if(!name||name.length>63||/^[0-9.]+$/.test(name)||name.split('.')[0]==='localhost'||name.endsWith('.localhost')||
       !name.split('.').every(part=>/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/.test(part))){
      input.setCustomValidity(vt('Nhập hostname hợp lệ, dùng chữ, số và dấu gạch ngang.','Enter a valid hostname using letters, numbers and hyphens.'));
      input.reportValidity();return;
    }
    input.value=name;
    modal(vt('Xác nhận đổi hostname','Confirm hostname change'),
      '<p>'+escapeHTML($('#hosts').selectedOptions[0].textContent)+'</p><strong>'+escapeHTML(expected)+' → '+escapeHTML(name)+'</strong><p>'+vt('Cập nhật tên hệ thống, /etc/hosts và cấu hình cloud-init.','Update the system hostname, /etc/hosts and cloud-init configuration.')+'</p>',
      async()=>{
        const job=await api(path+'/hostname',{hostname:name,expected,confirmed:true});
        hostnameChanges.set(path,{running:true,message:vt('Đang đổi hostname…','Changing hostname…')});sync();
        async function follow(){
          let result;
          try{
            while(true){
              result=await api('vps/jobs/'+encodeURIComponent(job.id));
              if(!['queued','running'].includes(result.status))break;
              await new Promise(resolve=>setTimeout(resolve,700));
            }
            if(result.status!=='succeeded')throw new Error(result.error||result.status);
            hostnameChanges.set(path,{name:result.result.hostname,message:vt('Đã đổi hostname thành ','Hostname changed to ')+result.result.hostname});vpsGetCache.clear();window.zmUiCache?.del('vps:');loadHosts($('#hosts').value);
          }catch(error){hostnameChanges.set(path,{message:error.message+' · '+vt('Xem lịch sử tác vụ.','See job history.')});}
          if(form.isConnected){input.value='';sync();}
          else if(endpoint()===path&&(location.hash==='#overview'||location.hash==='#settings'))render();
        }
        follow();
      });
  };
  input.oninput=()=>input.setCustomValidity('');
}

async function mongoUpgradeApi(path,data){
  if(previewMode){
    if(path==='releases')return {lts:{focal:'20.04',jammy:'22.04',noble:'24.04',resolute:'26.04'},supported:{'8.0':['focal','jammy','noble'],'7.0':['focal','jammy']}};
    if(path.includes('/active-upgrade'))return null;
    throw new Error(vt('Đang xem dữ liệu minh họa. Chuyển sang dữ liệu thật để thực hiện thao tác.','Preview mode uses sample data. Switch to live data to run this action.'));
  }
  const wsHeaders=window.zmWorkspaceHelper?window.zmWorkspaceHelper.headers():{};
  const res=await fetch('/api/'+path,{method:data?'POST':'GET',headers:{'Content-Type':'application/json','X-MongoDB-Manager':'1','X-CSRF-Token':csrf,...wsHeaders},body:data?JSON.stringify(data):undefined});
  if(res.status===401){managerLogin();throw new Error('HTTP 401');}
  const result=await res.json();
  if(!res.ok)throw new Error(typeof result.detail==='string'?result.detail:'Yêu cầu thất bại ('+res.status+')');
  return result;
}
function showMongoUpgradeJob(initialJob){
  let job=initialJob,timer=null;
  const renderJob=()=>{
    const up=job.upgrade_progress||{};
    const pct=Number.isFinite(up.percent)?Math.max(0,Math.min(100,up.percent)):null;
    const logs=(job.events||[]).map(e=>e.message).filter(Boolean).join('\n')||'…';
    const statusMap={queued:vt('Đang chờ','Queued'),running:vt('Đang chạy','Running'),succeeded:vt('Hoàn tất','Completed'),failed:vt('Có lỗi','Failed'),interrupted:vt('Gián đoạn','Interrupted')};
    const body=`<div class="upgrade-form"><div class="form-grid">
      <div class="upgrade-host"><strong>${escapeHTML(job.target||'VPS')}</strong><span>${escapeHTML(statusMap[job.status]||job.status)}${up.phase?' · '+escapeHTML(up.phase):''}</span></div>
      ${up.ssh_waiting?`<div class="callout">${escapeHTML(vt('Đang chờ VPS khởi động lại và mở lại SSH…','Waiting for VPS reboot and SSH reconnect…'))}</div>`:''}
      ${pct!==null?`<div><div style="display:flex;justify-content:space-between;font-size:12px;margin-bottom:4px"><span>${escapeHTML(up.detail||up.phase||'')}</span><strong>${pct.toFixed(0)}%</strong></div><progress max="100" value="${pct}" style="width:100%"></progress></div>`:''}
      ${job.error?`<div class="callout error" style="white-space:pre-wrap">${escapeHTML(job.error)}</div>`:''}
      <pre style="margin:0;max-height:260px;overflow:auto;font-size:11.5px;background:#0d131a;color:#e6edf3;padding:10px;border-radius:8px">${escapeHTML(logs)}</pre>
    </div></div>`;
    const isFailed=job.status==='failed';
    modal(vt('Nâng cấp Ubuntu · ','Ubuntu Upgrade · ')+escapeHTML(job.target||''),body,async()=>{
      if(isFailed){
        const resumed=await mongoUpgradeApi('jobs/'+encodeURIComponent(job.id)+'/resume',{});
        showMongoUpgradeJob(resumed);
        return false;
      }
    });
    const setBtn=txt=>setTimeout(()=>{const sub=$('#popup [type=submit]');if(sub)sub.textContent=txt;},0);
    setBtn(isFailed?vt('Tiếp tục nâng','Resume upgrade'):vt('Đóng','Close'));
  };
  renderJob();
  if(['queued','running'].includes(job.status)){
    timer=setInterval(async()=>{
      if(!$('dialog')?.open){clearInterval(timer);return;}
      try{
        job=await mongoUpgradeApi('jobs/'+encodeURIComponent(job.id));
        if(!$('dialog')?.open){clearInterval(timer);return;}
        renderJob();
        if(!['queued','running'].includes(job.status)){clearInterval(timer);vpsGetCache.clear();}
      }catch{}
    },2000);
  }
}
function showMultiUbuntuUpgradeJobs(initialJobs){
  let jobs=initialJobs.slice(),timer=null;
  const statusMap={queued:vt('Đang chờ','Queued'),running:vt('Đang chạy','Running'),succeeded:vt('Hoàn tất','Completed'),failed:vt('Có lỗi','Failed'),interrupted:vt('Gián đoạn','Interrupted')};
  const renderAll=()=>{
    const body='<div class="upgrade-form" style="display:grid;gap:10px;max-height:58vh;overflow:auto">'+jobs.map((job,idx)=>{
      const up=job.upgrade_progress||{};
      const pct=Number.isFinite(up.percent)?Math.max(0,Math.min(100,up.percent)):null;
      const tone=job.status==='succeeded'?'#15803d':job.status==='failed'?'#b91c1c':'#1f3f2e';
      const detail=job.error?`<small style="color:#b91c1c;display:block;margin-top:4px">${escapeHTML(job.error)}</small>`:(up.ssh_waiting?`<small style="color:#92400e;display:block;margin-top:4px">${escapeHTML(vt('Đang chờ VPS khởi động lại và mở lại SSH…','Waiting for VPS reboot and SSH reconnect…'))}</small>`:'');
      return `<div style="border:1px solid var(--line);border-radius:8px;padding:10px 12px;background:#fafcfb">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:8px">
          <strong>${escapeHTML(job.target||'VPS')}</strong>
          <span style="font-size:11.5px;font-weight:600;color:${tone}">${escapeHTML(statusMap[job.status]||job.status)}${up.phase?' · '+escapeHTML(up.phase):''}${pct!==null?' ('+pct.toFixed(0)+'%)':''}</span>
        </div>
        ${pct!==null?`<progress max="100" value="${pct}" style="width:100%;margin-top:6px"></progress>`:''}
        ${detail}
        <div style="margin-top:6px;display:flex;justify-content:flex-end"><button type="button" class="button small multi-up-log" data-idx="${idx}">${vt('Chi tiết / Log','Details / Log')}</button></div>
      </div>`;
    }).join('')+'</div>';
    modal(vt('Tiến trình nâng cấp Ubuntu (','Ubuntu Upgrade Progress (')+jobs.length+' VPS)',body,async()=>{});
    setTimeout(()=>{
      const sub=$('#popup [type=submit]');if(sub)sub.textContent=vt('Đóng','Close');
      for(const b of document.querySelectorAll('.multi-up-log')){
        b.onclick=()=>{const j=jobs[Number(b.dataset.idx)];if(j){if(timer)clearInterval(timer);showMongoUpgradeJob(j);}};
      }
    },0);
  };
  renderAll();
  timer=setInterval(async()=>{
    if(!$('dialog')?.open){clearInterval(timer);return;}
    const active=jobs.filter(j=>['queued','running'].includes(j.status));
    if(!active.length){clearInterval(timer);vpsGetCache.clear();return;}
    await Promise.allSettled(jobs.map(async(j,i)=>{
      if(!['queued','running'].includes(j.status))return;
      try{jobs[i]=await mongoUpgradeApi('jobs/'+encodeURIComponent(j.id));}catch{}
    }));
    if($('dialog')?.open)renderAll();
  },2500);
}

async function openVpsUpgradeModal(info){
  const curId=$('#hosts').value;
  const hostName=info?.host||$('#hosts').selectedOptions[0]?.textContent||'VPS';
  const subText=[info?.ssh_host||(info?.mode==='local'?'127.0.0.1':''),info?.os,info?.arch].filter(Boolean).join(' · ');
  let ltsMap={jammy:'22.04',noble:'24.04',resolute:'26.04'};
  try{const rel=await mongoUpgradeApi('releases');if(rel?.lts)ltsMap=rel.lts;}catch{}
  const opts=[`<option value="auto">${vt('Bản LTS kế tiếp (khuyên dùng)','Next LTS release (recommended)')}</option>`,
    ...Object.entries(ltsMap).filter(([,ver])=>parseFloat(ver)>=20.04).map(([code,ver])=>`<option value="${escapeHTML(code)}">Ubuntu ${escapeHTML(ver)} LTS</option>`)].join('');
  const choicesHtml=typeof machineChoices==='function'?machineChoices(false):'';
  modal(vt('Nâng cấp Ubuntu','Upgrade Ubuntu'),
    `<div class="upgrade-form"><div class="form-grid">
      <div class="upgrade-host"><strong>${escapeHTML(hostName)}</strong>${subText?`<span>${escapeHTML(subText)}</span>`:''}</div>
      ${choicesHtml}
      <label class="field">${vt('Ubuntu đích','Target Ubuntu')}<select name="target">${opts}</select>
        <small>${vt('Hệ thống sẽ kiểm tra phiên bản Ubuntu, APT, dung lượng và lộ trình nâng trước khi thực thi.','System checks current Ubuntu, APT, disk space and upgrade path before running.')}</small>
      </label>
    </div></div>`,
    async form=>{
      const target=String(form.get('target')||'auto');
      const picked=form.getAll('machines').filter(Boolean);
      const ids=picked.length?picked:[curId].filter(Boolean);
      if(!ids.length)throw new Error(vt('Chọn ít nhất một máy chủ.','Select at least one server.'));
      if(ids.length===1){
        const mId=ids[0];
        const active=await mongoUpgradeApi('machines/'+encodeURIComponent(mId)+'/active-upgrade?action=ubuntu_upgrade').catch(()=>null);
        if(active){showMongoUpgradeJob(active);return false;}
        const mName=window.vpsHostsById?.get(mId)?.name||hostName;
        const plan=await mongoUpgradeApi('plans',{action:'ubuntu_upgrade',machine_id:mId,profile_id:'',params:{target}});
        const u=plan.ubuntu||{};
        const rows=[
          [vt('Ubuntu hiện tại','Current Ubuntu'),u.os||(mId===curId?info?.os:'')||'—'],
          [vt('Kiến trúc CPU','CPU architecture'),u.arch||(mId===curId?info?.arch:'')||'—'],
          ...(u.version||u.series?[[u.version?vt('MongoDB đã cài','Installed MongoDB'):vt('MongoDB dự định cài','Planned MongoDB'),u.version||u.series]]:[]),
          ...(u.service_state?[[vt('Trạng thái dịch vụ','Service status'),u.service_state]]:[]),
          [vt('Lộ trình Ubuntu','Ubuntu release path'),u.route||vt('Đã ở bản mới nhất / Chưa xác minh','Up to date / Unverified')],
        ].map(([k,v])=>`<div class="review-row"><span>${escapeHTML(k)}</span><strong>${escapeHTML(v)}</strong></div>`).join('');
        const canRun=!u.blocked&&Array.isArray(u.path)&&u.path.length>0;
        const noticesHtml=(plan.notices||[]).length?`<div class="callout${u.blocked?' error':''}">${plan.notices.map(escapeHTML).join('<br>')}</div>`:'';
        const confirmHtml=canRun?`<label class="field checkbox"><input type="checkbox" name="backup_confirmed" required> ${vt('Tôi đã có bản sao lưu có thể phục hồi','I have a recoverable backup')}</label>`:'';
        modal(vt('Ubuntu trên ','Ubuntu on ')+escapeHTML(plan.target||mName),
          `<div class="upgrade-form"><div class="form-grid"><div class="review-params">${rows}</div>${noticesHtml}${confirmHtml}</div></div>`,
          async f2=>{
            if(!canRun)return;
            const job=await mongoUpgradeApi('jobs',{plan_id:plan.id,confirmation:'',backup_confirmed:!!f2.get('backup_confirmed')});
            showMongoUpgradeJob(job);
            return false;
          });
        setTimeout(()=>{const sub=$('#popup [type=submit]');if(sub)sub.textContent=canRun?vt('Nâng Ubuntu','Upgrade Ubuntu'):vt('Đóng','Close');},0);
        return false;
      }
      const checked=await Promise.all(ids.map(async mId=>{
        const m=window.vpsHostsById?.get(mId)||{id:mId,name:mId};
        try{
          const active=await mongoUpgradeApi('machines/'+encodeURIComponent(mId)+'/active-upgrade?action=ubuntu_upgrade').catch(()=>null);
          if(active)return {m,active};
          const plan=await mongoUpgradeApi('plans',{action:'ubuntu_upgrade',machine_id:mId,profile_id:'',params:{target}});
          const u=plan.ubuntu||{};
          const ready=!u.blocked&&Array.isArray(u.path)&&u.path.length>0;
          return {m,plan,u,ready};
        }catch(err){return {m,error:err.message};}
      }));
      const runnable=checked.filter(x=>x.ready&&x.plan);
      const summaryRows=checked.map(x=>{
        const badge=typeof hostOsBadge==='function'?hostOsBadge(x.m,'xs'):'';
        let statusHtml='';
        if(x.active)statusHtml=`<span class="badge warn">${escapeHTML(vt('Đang nâng cấp','Upgrading'))}</span>`;
        else if(x.error)statusHtml=`<span class="badge error">${escapeHTML(x.error)}</span>`;
        else if(x.ready)statusHtml=`<span class="badge success">${escapeHTML(x.u.route||vt('Sẵn sàng','Ready'))}</span>`;
        else statusHtml=`<span class="badge">${escapeHTML((x.plan?.notices||[])[0]||vt('Không cần / Bị chặn','Skipped / Blocked'))}</span>`;
        return `<div class="review-row" style="align-items:center"><span style="display:flex;align-items:center;gap:6px">${badge}<strong>${escapeHTML(x.m.name)}</strong> <small style="color:var(--muted)">${escapeHTML(x.u?.os||'')}</small></span><span>${statusHtml}</span></div>`;
      }).join('');
      const confirmHtml=runnable.length?`<label class="field checkbox" style="margin-top:8px"><input type="checkbox" name="backup_confirmed" required> ${vt('Tôi đã có bản sao lưu có thể phục hồi','I have a recoverable backup')}</label>`:'';
      modal(vt('Kiểm tra nâng cấp Ubuntu (','Ubuntu Upgrade Plan (')+runnable.length+'/'+checked.length+' VPS)',
        `<div class="upgrade-form"><div class="review-params" style="max-height:48vh;overflow:auto">${summaryRows}</div>${confirmHtml}</div>`,
        async f2=>{
          if(!runnable.length)return;
          const started=await Promise.all(runnable.map(x=>mongoUpgradeApi('jobs',{plan_id:x.plan.id,confirmation:'',backup_confirmed:!!f2.get('backup_confirmed')})));
          showMultiUbuntuUpgradeJobs(started);
          return false;
        });
      setTimeout(()=>{const sub=$('#popup [type=submit]');if(sub)sub.textContent=runnable.length?(vt('Nâng Ubuntu (','Upgrade Ubuntu (')+runnable.length+' VPS)'):vt('Đóng','Close');},0);
      return false;
    });
  const sub=$('#popup [type=submit]');
  if(sub)sub.textContent=vt('Kiểm tra trước khi nâng','Check before upgrade');
}

let overviewObserver;
function stopOverview(){
  overviewObserver?.disconnect();
  overviewObserver=null;
  clearInterval(window._vpsMetricsTimer);
  window._vpsMetricsTimer=null;
}

function overviewPage(view,info,path,{live=true}={}){
  stopOverview();
  const pending=new Map(),visibleMetrics=new Set();
  const observer=live?new IntersectionObserver(entries=>{
    if(observer!==overviewObserver)return;
    for(const entry of entries){
      const el=entry.target;
      const visible=entry.isIntersecting&&entry.intersectionRatio>0;
      if(el.id==='ov-meters'||el.id==='ov-processes'){
        if(visible)visibleMetrics.add(el);else visibleMetrics.delete(el);
      }
      if(!visible||!el.isConnected||!pending.has(el))continue;
      const start=pending.get(el);
      pending.delete(el);
      if(el.id!=='ov-processes')observer.unobserve(el);
      start();
    }
  },{threshold:[0,0.001]}):null;
  overviewObserver=observer;
  function whenVisible(el,start){
    if(!observer)return;
    pending.set(el,start);
    observer.observe(el);
  }
  const gib=n=>(n/2**30).toFixed(1)+' GiB';
  const resource=(label,value,caption,ratio)=>`<section><small>${label}</small><strong>${escapeHTML(value)}</strong>
    ${Number.isFinite(ratio)?'<progress max="1" value="'+Math.max(0,Math.min(1,ratio))+'" aria-label="'+label+'"></progress>':''}
    <span>${escapeHTML(caption)}</span></section>`;
  const renderMeters=m=>{
    const memory=m.memory_total, available=m.memory_available, loads=m.load_average;
    return [
      resource(vt('Tải CPU · 1 phút','CPU load · 1 min'),loads?loads[0].toFixed(2):'—',m.cpu+' vCPU'+(loads?' · 5 min '+loads[1].toFixed(2)+' / 15 min '+loads[2].toFixed(2):''),loads?.[0]/m.cpu),
      resource(vt('RAM đang dùng','Memory used'),Number.isFinite(available)?gib(memory-available):'—',memory?vt('Tổng ','Total ')+gib(memory):m.memory,Number.isFinite(available)?1-available/memory:NaN),
      resource(vt('Dung lượng đã dùng · /','Disk used · /'),m.disk_total?gib(m.disk_used):'—',vt('Còn trống ','Free ')+gib(m.disk_free),m.disk_used/m.disk_total),
      ...(m.gpus||[]).map((gpu,index)=>{
        const label='GPU'+(m.gpus.length>1?' '+(index+1):'');
        const busy=Number.isFinite(gpu.busy);
        const memory=gpu.total>0&&Number.isFinite(gpu.used);
        const vram=memory?'VRAM '+(gpu.used/2**30).toFixed(1)+' / '+gib(gpu.total):'';
        if(!busy&&!memory)return `<section class="gpu-model"><small>${label}</small><strong>${escapeHTML(gpu.name)}</strong></section>`;
        return resource(label+(busy?'':' · VRAM'),busy?gpu.busy+'%':gib(gpu.used),
          [gpu.name,vram].filter(Boolean).join(' · '),busy?gpu.busy/100:gpu.used/gpu.total);
      })
    ].join('');
  };
  const renderUptime=m=>{
    const uptime=m.uptime_seconds;
    return (m.kernel?'Kernel '+escapeHTML(m.kernel):'')+(Number.isFinite(uptime)?'<span>'+vt('Đã chạy ','Uptime ')+(uptime<3600?Math.floor(uptime/60)+vt(' phút',' min'):Math.floor(uptime/86400)+vt(' ngày ',' days ')+Math.floor(uptime/3600)%24+vt(' giờ',' hours'))+'</span>':'');
  };
  const panel=(id,title,route,action,extra='')=>`<section class="vps-box overview-panel"><header><div style="display:flex;align-items:center;gap:10px"><h2>${title}</h2>${extra}</div><a href="#${route}">${action} →</a></header><div id="${id}"></div></section>`;
  const quickSummary=[
    ['software',vt('Software Center','Software Center'),vt('Gói hệ điều hành & bộ cài','System packages & kits')],
    ['docker',vt('Docker & Compose','Docker & Compose'),info.docker?('Docker · '+info.docker):vt('Container & Compose YAML','Containers & Compose YAML')],
    ['firewall',vt('Firewall','Firewall'),vt('UFW & Oracle Cloud Security','UFW & Oracle Cloud Security')],
    ['sysadmin',vt('User & Ổ đĩa','Users & Disks'),vt('Tài khoản Linux, mount & phân quyền','Linux users, mounts & permissions')],
    ['git',vt('Git & SSH Key','Git & SSH Keys'),vt('Deploy key & đồng bộ repo','Deploy keys & repo sync')],
    [$('#hosts')?.value?('servers?machine='+encodeURIComponent($('#hosts').value)):'servers',vt('Máy chủ & Cài đặt','Servers & Settings'),vt('Danh sách VPS, lưu trữ & phân quyền','VPS inventory, storage & roles')],
  ].map(([hash,title,sub])=>`<a href="#${hash}" style="display:flex;flex-direction:column;gap:4px;padding:10px 12px;border:1px solid var(--line,#e2e8f0);border-radius:8px;background:#fafcfa;text-decoration:none;color:inherit"><span style="display:flex;justify-content:space-between;align-items:center;gap:8px;font-weight:600;color:var(--green,#2f6e49)"><span>${title}</span><span>→</span></span><span style="font-size:12px;color:#576e60">${escapeHTML(sub)}</span></a>`).join('');
  const ipText=info.mode==='local'?'127.0.0.1':(info.ssh_host||'');
  view.innerHTML=`<article class="vps-box"><header class="vps-machine"><div class="ov-host-box">${typeof hostOsBadge==='function'?hostOsBadge({id:$('#hosts')?.value,name:info.host,host:info.ssh_host,os:info.os,mode:info.mode}):''}<div><h2><span class="vps-hostname">${escapeHTML(info.host)}</span>${ipText?` <small style="font-weight:500;font-size:13px;color:var(--muted)">(${escapeHTML(ipText)})</small>`:''}</h2><a class="ov-host-link" href="#${$('#hosts')?.value?('servers?machine='+encodeURIComponent($('#hosts').value)):'servers'}" title="${escapeHTML(vt('Mở trong danh sách Máy chủ','Open in Servers list'))}">${escapeHTML([info.os,info.arch,info.manager].filter(Boolean).join(' · '))}</a></div></div><div class="actions"><button type="button" class="button small" data-tone="warning" id="ov-upgrade-vps"><svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="m12 16V8"/><path d="m8 12 4-4 4 4"/></svg> ${vt('Nâng cấp máy chủ','Upgrade server')}</button><button class="button small" data-tone="configure" id="account"><svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg> ${vt('Tài khoản & SSH','Account & SSH')}</button></div></header>
    <form class="hostname-form"><label>${vt('Hostname mới','New hostname')}<input name="hostname" required maxlength="63" placeholder="web-01" autocomplete="off" autocapitalize="none" spellcheck="false"></label><button type="submit" class="button small" data-tone="configure">${vt('Đổi hostname','Change hostname')}</button><output class="hostname-status" aria-live="polite"></output></form>
    <div class="overview-meters" id="ov-meters">${renderMeters(info)}</div><div class="overview-system" id="ov-system">${renderUptime(info)}</div></article>
    <section class="oci-cost-placeholder"></section>
    <section class="vps-box ov-traffic"><h2>vnStat</h2></section>
    <div class="overview-panels">${panel('ov-processes',vt('Tác vụ đang chạy · CPU & RAM','Running processes · CPU & RAM'),'terminal','SSH Terminal','<span class="ov-live"><i></i>Live · 10s</span>')}
    ${panel('ov-sites',vt('Website & chứng chỉ','Websites & certificates'),'domains','Nginx')}
    <section class="vps-box overview-panel"><header><h2>${vt('Lưu trữ dữ liệu ứng dụng (SQLite / MongoDB)','App Data Storage (SQLite / MongoDB)')}</h2><a href="#settings" id="ov-storage-cfg">${vt('Cấu hình','Configure')} →</a></header><div id="ov-storage"></div></section>
    <section class="vps-box overview-panel" style="grid-column:1/-1"><header><h2>${vt('Công cụ & dịch vụ trên VPS','VPS tools & services')}</h2><a href="#software">${vt('Mở Software Center','Open Software Center')} →</a></header><div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:10px;padding:12px 16px">${quickSummary}</div></section></div>`;
  if(!hostnameChanges.get(path)?.running && hostnameChanges.get(path)?.name!==info.host)hostnameChanges.delete(path);
  if(live){
    const cost=view.querySelector('.oci-cost-placeholder'),traffic=view.querySelector('.ov-traffic');
    whenVisible(cost,()=>mountCost(cost,path));
    whenVisible(traffic,()=>mountTraffic(traffic,path));
    observer.observe(view.querySelector('#ov-meters'));
    observer.observe(view.querySelector('#ov-processes'));
  }
  hostnameControls(view,path);
  if($('#ov-upgrade-vps'))$('#ov-upgrade-vps').onclick=()=>openVpsUpgradeModal(info);
  if($('#account'))$('#account').onclick=()=>accountDialog().catch(err=>modal(vt('Tài khoản & SSH','Account & SSH'),'<p>'+escapeHTML(err.message)+'</p>',async()=>{}));
  const row=(title,value,job)=>`<${job?'button type="button" data-job="'+escapeHTML(job)+'"':'div'} class="overview-row"><strong>${escapeHTML(title)}</strong><span>${escapeHTML(value)}</span></${job?'button':'div'}>`;
  const renderProcs=list=>{
    if(!list.length)return escapeHTML(vt('Không có dữ liệu tiến trình.','No process data available.'));
    const rows=list.slice(0,5).map((p,idx)=>{
      const cpu=Number(p.cpu||0),mem=Number(p.mem||0),mib=Math.round((p.rss||0)/1048576);
      const tone=cpu>=50?' high':cpu>=15?' warn':'';
      const cmd=p.cmd||p.name||'';
      return `<tr><td class="proc-td-rank">${idx+1}</td><td class="proc-td-num">${escapeHTML(String(p.pid))}</td><td class="proc-td-user">${escapeHTML(p.user||'—')}</td><td class="proc-td-cpu${tone}">${cpu.toFixed(1)}%</td><td class="proc-td-num">${mem.toFixed(1)}%</td><td class="proc-td-num">${mib}M</td><td class="proc-td-num">${escapeHTML(p.time||'—')}</td><td class="proc-td-cmd" title="${escapeHTML(cmd)}">${escapeHTML(cmd)}</td></tr>`;
    }).join('');
    return `<div class="proc-table-wrap"><table class="proc-table"><thead><tr><th>#</th><th>PID</th><th>USER</th><th>CPU%</th><th>MEM%</th><th>RES</th><th>TIME+</th><th>Command</th></tr></thead><tbody>${rows}</tbody></table></div>`;
  };
  const applyMetrics=m=>{
    const meters=$('#ov-meters'),sys=$('#ov-system'),procsEl=$('#ov-processes');
    if(meters)meters.innerHTML=renderMeters({...info,...m});
    if(sys)sys.innerHTML=renderUptime({...info,...m});
    if(procsEl&&m.top_processes)procsEl.innerHTML=renderProcs(m.top_processes);
  };
  if(window._vpsMetricsTimer){clearInterval(window._vpsMetricsTimer);window._vpsMetricsTimer=null;}
  if(live){
    if(info.top_processes===undefined){
      const processes=$('#ov-processes');
      whenVisible(processes,()=>populate(processes,path+'/metrics',fresh=>renderProcs(fresh.top_processes||[])));
    }else{
      $('#ov-processes').innerHTML=renderProcs(info.top_processes);
    }
    let polling=false,failures=0;
    window._vpsMetricsTimer=setInterval(async()=>{
      if(!view.isConnected||endpoint()!==path||(location.hash&&location.hash!=='#overview')){clearInterval(window._vpsMetricsTimer);window._vpsMetricsTimer=null;return;}
      if(document.hidden||!visibleMetrics.size||polling||failures>=2)return;
      polling=true;
      try{
        const m=await api(path+'/metrics');
        failures=0;
        if(observer===overviewObserver&&view.isConnected&&endpoint()===path)applyMetrics(m);
      }catch{failures++;}
      finally{polling=false;}
    },10000);
  }else if(info.top_processes!==undefined){
    $('#ov-processes').innerHTML=renderProcs(info.top_processes);
  }
  async function populate(el,url,format){
    el.textContent=vt('Đang kiểm tra…','Checking…');
    try{const data=await api(url);if(el.isConnected)el.innerHTML=format(data);}
    catch(err){if(el.isConnected)el.textContent=err.message;}
  }
  const storageEl=$('#ov-storage');
  const renderStorage=s=>{
    const active=s.backend==='mongodb'?'MongoDB ('+s.database+')':'SQLite (manager.sqlite3)';
    return row(vt('Chế độ đang dùng','Active backend'),active)
      +row(vt('Số bản ghi SQLite','SQLite records'),String(s.sqlite_count??0))
      +(s.mongo_count!=null?row(vt('Số bản ghi MongoDB','MongoDB records'),String(s.mongo_count)):'')
      +(s.uri_masked?row('MongoDB URI',s.uri_masked):'');
  };
  if(previewMode){
    storageEl.innerHTML=renderStorage({backend:'sqlite',database:'zm_manager',sqlite_count:12,mongo_count:null,uri_masked:''});
  }else{
    whenVisible(storageEl.closest('section'),()=>populate(storageEl,'storage/config',renderStorage));
  }
  const cfgLink=$('#ov-storage-cfg');
  if(cfgLink && !previewMode && window.zmStorageModal){
    cfgLink.onclick=e=>{e.preventDefault();window.zmStorageModal({csrfToken:csrf,en:vpsEnglish,openModal:modal,closeModal:()=>$('dialog').close(),onSwitched:()=>location.reload()}).catch(err=>modal('Storage',escapeHTML(err.message),async()=>{}));};
  }
  const sites=$('#ov-sites');
  const panels=sites.closest('.overview-panels');
  if(info.nginx!=='active'){
    panels.classList.add('stack-overview');
    sites.textContent='Nginx · '+(info.nginx||'—');
    return;
  }
  whenVisible(sites.closest('section'),()=>populate(sites,path+'/nginx',inventory=>{
    panels.classList.toggle('stack-overview',!inventory.sites.length);
    const items=[...inventory.sites].sort((a,b)=>(a.expires??Infinity)-(b.expires??Infinity));
    return (inventory.diagnostics||[]).map(m=>'<p class="overview-warning">'+escapeHTML(m)+'</p>').join('')+
      (items.map(s=>row(s.domain==='_'?vt('Website mặc định','Default website'):s.domain,!s.enabled?vt('Đã tắt','Disabled'):!s.https?'HTTP':s.expires==null?'HTTPS · —':(certificateWarning(s.expires)||('HTTPS · '+s.expires+vt(' ngày',' days'))))).join('')||vt('Chưa tìm thấy website.','No websites found.'));
  }));
}

function openJobDetail(job){
  const labels={queued:vt('Đang chờ','Queued'),running:vt('Đang chạy','Running'),succeeded:vt('Hoàn tất','Completed'),failed:vt('Có lỗi','Failed'),interrupted:vt('Gián đoạn','Interrupted')};
  const fmtDate=s=>s?new Date(s).toLocaleString(vpsEnglish?'en-GB':'vi-VN',{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'}):'—';
  const logs=(job.events||[]).map(e=>e.message).filter(Boolean).join('\n')||'…';
  const errHtml=job.error?'<div class="callout error" style="margin-top:10px">'+escapeHTML(job.error)+'</div>':'';
  const resHtml=job.result?'<pre style="margin-top:10px;max-height:220px;overflow:auto">'+escapeHTML(JSON.stringify(job.result,null,2))+'</pre>':'';
  if(job.id&&(job.status==='running'||job.status==='queued')){
    try{sessionStorage.setItem('vps-open-job-modal',job.id);}catch{}
  }
  const prog=typeof computeJobProgress==='function'?computeJobProgress(job):null;
  const progHtml='<div id="live-job-progress" class="job-progress" data-job-progress="'+escapeHTML(job.id)+'"'+(prog?'':' hidden')+'>'+(prog&&typeof renderJobProgressHtml==='function'?renderJobProgressHtml(prog):'')+'</div>';
  modal(escapeHTML(job.label||'Tác vụ')+' · '+(labels[job.status]||job.status),
    '<p><strong>'+escapeHTML(job.target||'')+'</strong> · '+escapeHTML(fmtDate(job.created_at))+(job.runner_name?' · '+vt('Thực thi từ','Runner')+' · '+escapeHTML(job.runner_name):'')+'</p>'
    +progHtml
    +'<pre id="live-job-log" data-job-modal="'+escapeHTML(job.id)+'" style="max-height:280px;overflow:auto">'+escapeHTML(logs)+'</pre>'+errHtml+resHtml,
    async()=>{});
  const dlg=$('dialog');
  if(dlg&&job.id){
    const onClose=()=>{try{if(sessionStorage.getItem('vps-open-job-modal')===job.id)sessionStorage.removeItem('vps-open-job-modal');}catch{}};
    dlg.addEventListener('close',onClose,{once:true});
  }
}
function jobsPage(view,jobs,id){
  const labels={queued:vt('Đang chờ','Queued'),running:vt('Đang chạy','Running'),succeeded:vt('Hoàn tất','Completed'),failed:vt('Có lỗi','Failed'),interrupted:vt('Gián đoạn','Interrupted')};
  const badgeCls={queued:'warn',running:'blue',succeeded:'success',failed:'error',interrupted:'error'};
  const fmtDate=s=>s?new Date(s).toLocaleString(vpsEnglish?'en-GB':'vi-VN',{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'}):'—';
  const refBtn=document.createElement('button');refBtn.type='button';refBtn.className='button';refBtn.dataset.tone='info';refBtn.innerHTML=VPS_REFRESH_SVG+' '+escapeHTML(vt('Làm mới','Refresh'));refBtn.onclick=()=>render();
  if(!$('#heading-actions').querySelector('.jobs-refresh')){refBtn.classList.add('jobs-refresh');$('#heading-actions').append(refBtn);}
  const openDetail=openJobDetail;
  if(!jobs.length){
    view.innerHTML='<section class="panel"><div class="panel-head"><div><h2>'+vt('Tác vụ','Jobs')+'</h2></div></div><div class="panel-body"><p style="color:var(--muted);margin:0">'+vt('Chưa có tác vụ nào cho máy này.','No jobs recorded for this server.')+'</p></div></section>';
    return;
  }
  const rows=jobs.map(j=>'<tr class="job-row" data-id="'+escapeHTML(j.id)+'" style="cursor:pointer"><td><strong>'+escapeHTML(j.label)+'</strong></td><td>'+escapeHTML(j.target||'—')+'</td><td>'+escapeHTML(j.runner_name||'—')+'</td><td>'+escapeHTML(fmtDate(j.created_at))+'</td><td><span class="badge '+(badgeCls[j.status]||'')+'">'+escapeHTML(labels[j.status]||j.status)+'</span></td><td><button type="button" class="button small job-open-btn" data-tone="info" data-id="'+escapeHTML(j.id)+'">'+vt('Chi tiết','Details')+'</button></td></tr>').join('');
  view.innerHTML='<section class="panel"><div class="panel-head"><div><h2>'+vt('Tác vụ','Jobs')+'</h2></div></div><div class="table-wrap"><table><thead><tr><th>'+vt('TÁC VỤ','JOB')+'</th><th>'+vt('ĐÍCH','TARGET')+'</th><th>'+vt('THỰC THI TỪ','RUNNER')+'</th><th>'+vt('THỜI GIAN','TIME')+'</th><th>'+vt('TRẠNG THÁI','STATUS')+'</th><th></th></tr></thead><tbody>'+rows+'</tbody></table></div></section>';
  for(const row of view.querySelectorAll('.job-row')){
    row.onclick=()=>{const j=jobs.find(x=>x.id===row.dataset.id);if(j)openDetail(j);};
  }
  if(id){const reqJob=jobs.find(x=>x.id===id);if(reqJob){selectedJob='';sessionStorage.removeItem('vps-selected-job');openDetail(reqJob);}}
}

// Published monthly allowances. Keep manual values separate from plan selection.
function a1Plans(){
  return {
    unknown:{label:vt('Tự nhận diện khi tải chi phí','Detect when loading costs')},
    free:{label:'Always Free',cpu:1500,ram:9000},
    paid:{label:vt('Trả phí (PAYG)','Paid (PAYG)'),cpu:3000,ram:18000},
    custom:{label:vt('Tùy chỉnh','Custom')}
  };
}

async function mountCost(box,path){
  let data;
  try{data=await api(path+'/oci-cost');}
  catch{box.remove();return;}
  if(!box.isConnected)return;
  if(!data.linked){box.remove();return;}
  box.className='vps-box oci-cost';
  let report=previewMode?data.sample:data.report;
  const num=n=>n.toLocaleString(vt('vi-VN','en-US'),{maximumFractionDigits:2});
  const cash=(n,c)=>n.toLocaleString(vt('vi-VN','en-US'),{style:'currency',currency:c});
  function draw(){
    const s=data.settings, groups=Object.entries(report?.services||{});
    const monthly=s.items.reduce((sum,x)=>sum+x.amount*(x.currency==='USD'?s.rate:1)/x.months,0);
    const today=new Date();
    const midnight=Date.UTC(today.getFullYear(),today.getMonth(),today.getDate());
    const due=s.items.filter(x=>Date.parse(x.due)>=midnight&&Date.parse(x.due)<=midnight+30*86400000)
      .sort((a,b)=>a.due.localeCompare(b.due));
    const plans=a1Plans(),auto=s.plan==='unknown';
    const plan=plans[auto?report?.detected_plan:s.plan]||plans.unknown;
    const planLabel=!auto?plan.label:plan.cpu?plan.label+vt(' · Tự nhận diện',' · Auto'):vt('Chưa xác định','Unknown');
    const limits=s.plan==='custom'?s:plan;
    const icon=path=>`<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${path}"/></svg>`;
    const meter=(key,title)=>{
      const used=report[key],limit=limits[key],pct=limit&&used!=null?used/limit*100:null;
      const color=pct>=95?'#b53835':pct>=80?'#ab660d':key==='cpu'?'#157859':'#276bb1';
      return `<div class="a1-meter" style="--meter:${color}">
        <div class="cost-line"><span>${title}</span>${pct!=null?`<b>${num(pct)}%</b>`:''}</div>
        <strong>${used==null?'—':num(used)}</strong>${limit?` <span>/ ${num(limit)}</span>`:''}
        ${pct!=null?`<div class="cost-track"><i style="width:${Math.min(100,Math.max(0,pct))}%"></i></div>
        <small>${used>limit?vt('Vượt hạn mức','Over allowance'):vt('Còn lại','Remaining')} <b>${num(Math.abs(limit-used))}</b></small>`:
        `<small>${used==null?vt('Chưa có số liệu','No data'):vt('Đã dùng','Used')}</small>`}</div>`;
    };
    const services=groups.map(([c,rows])=>Object.entries(rows).sort((a,b)=>b[1]-a[1]).map(([name,n])=>
      `<div class="cost-service"><span>${escapeHTML(name)}</span><b>${cash(n,c)}</b></div>`).join('')).join('');
    const stamp=report?.loaded_at?new Date(report.loaded_at).toLocaleString(vt('vi-VN','en-US'),{dateStyle:'short',timeStyle:'short'}):'';
    box.innerHTML=`<div class="cost-line bill-head"><div><h2>${vt('Chi phí tháng này','Monthly costs')}</h2>
      ${stamp?`<small data-loaded-at>${vt('Đã tải','Loaded')} ${stamp}</small>`:''}</div>
      <div class="actions"><button class="button small" data-tone="configure" data-edit>${icon('M3 7h4m4 0h10M3 17h10m4 0h4M7 5h4v4H7zM13 15h4v4h-4z')}${vt('Cài đặt','Settings')}</button>
      <button class="button small" data-tone="info" data-load>${icon('M20 10a8 8 0 0 0-14-3L3 10m0-6v6h6M4 14a8 8 0 0 0 14 3l3-3m0 6v-6h-6')}<span>${vt('Tải chi phí','Load costs')}</span></button></div></div>
      <div role="status"></div>
      <div class="bill-summary">
        <div><span>${icon('M6 18a4 4 0 0 1 0-8 6 6 0 0 1 12 0 4 4 0 0 1 0 8Z')}Oracle Cloud</span>
        <strong>${groups.map(([c,rows])=>cash(Object.values(rows).reduce((a,b)=>a+b,0),c)).join(' · ')||'—'}</strong>
        <small>${report?(groups.length?vt('Số liệu có thể trễ vài giờ','Reporting may lag by hours'):vt('Chưa có dữ liệu chi phí','No cost data')):vt('Chưa có báo cáo','No report yet')}</small></div>
        <div><span>${icon('M3 8h17l-4-4m5 12H4l4 4')}${vt('Định kỳ mỗi tháng','Monthly recurring')}</span><strong>${cash(monthly,'VND')}</strong>
        <small>${s.items.length} ${vt('khoản','items')} · 1 USD = ${cash(s.rate,'VND')}</small></div>
        <div><span>${icon('M4 5h16v16H4zM8 3v4m8-4v4M4 10h16')}${vt('Gia hạn trong 30 ngày','Renewals in 30 days')}</span>
        <strong>${due.length}</strong>${due.length?'':'<small>'+vt('Không có khoản sắp hạn','No renewals due')+'</small>'}
        ${due.map(x=>`<div class="cost-line"><b>${escapeHTML(x.name)}</b>${new Date(x.due+'T00:00:00').toLocaleDateString(vt('vi-VN','en-US'))}</div>`).join('')}</div>
      </div>
      ${report?`<div class="bill-detail"><div><div class="cost-line"><h3>${vt('Hạn mức Ampere A1','Ampere A1 allowance')}</h3>
        ${limits.cpu?`<span class="bill-plan">${planLabel}</span>`:`<button class="button small" data-tone="configure" data-plan>${vt('Chọn gói OCI','Select OCI plan')}</button>`}</div>
        <div class="cost-meters">${meter('cpu',vt('OCPU-giờ','OCPU hours'))}${meter('ram',vt('RAM · GB-giờ','RAM · GB hours'))}</div>
        <small>${limits.cpu?vt('Hạn mức dùng chung từ ngày 1 hằng tháng (UTC).','Shared allowance from the first of each month (UTC).'):vt('Chưa nhận diện được gói. Chọn gói để xem hạn mức còn lại.','Plan unknown. Select a plan to see the remaining allowance.')}</small></div>
        ${services?`<div class="bill-services"><h3>${vt('Chi phí theo dịch vụ','Cost by service')}</h3>${services}</div>`:''}</div>`:''}`;
    const status=box.querySelector('[role=status]');
    if(report?.refresh_failed)status.textContent=vt('Không cập nhật được. Đang hiển thị bản đã lưu. ','Refresh failed. Showing saved data. ')+report.errors.join(', ');
    else if(report?.errors.length)status.textContent=vt('Không tải được dữ liệu OCI. Kiểm tra quyền đọc hoặc thử lại sau. ','OCI data unavailable. Check read permissions or try later. ')+report.errors.join(', ');
    const btn=box.querySelector('[data-load]');
    async function loadReport(initial){
      const edit=box.querySelector('[data-edit]');
      edit.disabled=true;
      btn.disabled=true;
      btn.setAttribute('aria-busy','true');
      btn.querySelector('span').textContent=vt('Đang tải…','Loading…');
      status.textContent='';
      try{report=await api(path+'/oci-cost?account_id='+encodeURIComponent(data.key)+(initial?'&initial=true':''),{});draw();}
      catch(err){
        status.textContent=err.message;
        btn.disabled=false;
        edit.disabled=false;
        btn.removeAttribute('aria-busy');
        btn.querySelector('span').textContent=vt('Tải chi phí','Load costs');
      }
    }
    btn.onclick=()=>loadReport(false);
    if(!report)loadReport(true);
    const choose=box.querySelector('[data-plan]');
    if(choose)choose.onclick=()=>{box.querySelector('[data-edit]').click();$('#fields [name=plan]').focus();};
    box.querySelector('[data-edit]').onclick=()=>editCostSettings(s,async next=>{
      data.settings=await api('vps/oci/accounts/'+encodeURIComponent(data.key)+'/expenses',next,'PUT');
      draw();
    });
  }
  draw();
}

function editCostSettings(settings,save){
  const field=(key,label)=>`<label class="field">${label}<input type="number" min="1" required name="${key}" value="${settings[key]}"></label>`;
  const plans=a1Plans();
  const options=Object.entries(plans).map(([id,p])=>`<option value="${id}" ${settings.plan===id?'selected':''}>${p.label}</option>`).join('');
  modal(vt('Chi phí định kỳ và hạn mức','Recurring costs and limits'),
    field('rate',vt('Tỷ giá thủ công · VND/USD','Manual rate · VND/USD'))+
    `<label class="field">${vt('Loại tài khoản Oracle Cloud','Oracle Cloud account type')}<select name="plan">${options}</select></label>
    <p id="a1-summary"></p><div id="a1-custom">${field('cpu','A1 · OCPU-h')}${field('ram','A1 · GB-h')}</div>`+
    '<div id="cost-items"></div><button type="button" class="button" data-tone="create" id="cost-add">+ '+vt('Thêm khoản định kỳ','Add expense')+'</button>',
    async form=>{
      const items=Array.from($('#cost-items').children,row=>{
        const get=k=>row.querySelector('[data-'+k+']').value;
        return {name:get('name').trim(),amount:+get('amount'),currency:get('currency'),months:+get('months'),due:get('due')};
      });
      const plan=form.get('plan');
      await save({plan,rate:+form.get('rate'),cpu:+form.get('cpu'),ram:+form.get('ram'),items});
    });
  const select=$('#fields [name=plan]');
  select.onchange=()=>{
    const p=plans[select.value];
    $('#a1-custom').hidden=select.value!=='custom';
    $('#a1-summary').textContent=p.cpu?`${p.cpu} OCPU-h · ${p.ram} GB-h / ${vt('tháng','month')}`:'';
  };
  select.onchange();
  function add(x={}){
    const row=document.createElement('fieldset');
    row.className='cost-item';
    row.innerHTML=`<label class="field">${vt('Tên khoản','Name')}<input data-name required maxlength="100"></label>
      <label class="field">${vt('Số tiền mỗi kỳ','Amount per cycle')}<input data-amount required type="number" min="0.01" step="0.01"></label>
      <label class="field">${vt('Tiền tệ','Currency')}<select data-currency><option>VND</option><option>USD</option></select></label>
      <label class="field">${vt('Chu kỳ (tháng)','Cycle (months)')}<input data-months type="number" min="1" max="120" required value="1"></label>
      <label class="field">${vt('Ngày gia hạn','Next renewal')}<input data-due required type="date"></label>
      <button type="button" class="button small" data-tone="remove">${vt('Xóa','Remove')}</button>`;
    for(const k of ['name','amount','currency','months','due'])if(x[k]!=null)row.querySelector('[data-'+k+']').value=x[k];
    row.querySelector('button').onclick=()=>row.remove();
    $('#cost-items').append(row);
  }
  settings.items.forEach(add);
  $('#cost-add').onclick=()=>add();
}

const vnstatAutoAttempted=new Set();

async function mountTraffic(box,path,unit='month',reload=false){
  const title=vt('Lưu lượng mạng · vnStat','Network traffic · vnStat');
  box.innerHTML=`<div class="cost-line"><div class="traffic-title"><h2>${title}</h2></div><button class="button small" data-tone="info" disabled>${vt('Làm mới','Refresh')}</button></div><div role="status">${vt('Đang đọc…','Loading…')}</div>`;
  const refresh=box.querySelector('button'),body=box.querySelector('[role=status]');
  refresh.onclick=()=>mountTraffic(box,path,unit,true);
  let data;
  try{data=await api(path+'/traffic'+(reload?'?reload=true':''));}
  catch{data={state:'error'};}
  refresh.disabled=false;
  if(data.checked){
    const stamp=document.createElement('small');
    stamp.textContent=(data.refresh_failed?vt('Làm mới thất bại. Đang dùng bản lưu lúc ','Refresh failed. Showing snapshot from '):vt('Đã đọc lúc ','Last read '))+new Date(data.checked).toLocaleString(vt('vi-VN','en-US'));
    box.querySelector('.traffic-title').append(stamp);
  }
  if(data.state!=='ok'){
    const messages={
      missing:vt('Chưa cài vnStat.','vnStat is not installed.'),
      unsupported:vt('Cần vnStat 2.x.','Requires vnStat 2.x.'),
      empty:vt('Chưa có dữ liệu. Kiểm tra dịch vụ vnStat.','No data yet. Check the vnStat service.'),
      error:vt('Không đọc được dữ liệu vnStat.','Could not read vnStat data.')
    };
    const canInstall=data.state==='missing'||data.state==='empty';
    const pkgs=data.state==='missing'?['vnstat','vnstat-service']:['vnstat-service'];
    const hostLabel=$('#hosts')?.selectedOptions?.[0]?.textContent?.trim()||'';
    const renderFallback=(extraErr='')=>{
      if(!box.isConnected)return;
      refresh.disabled=false;
      const errSpan=extraErr?` <span style="color:#b42318">(${escapeHTML(extraErr)})</span>`:'';
      const btnHtml=(canInstall&&!previewMode)
        ?` <button type="button" class="button small" data-tone="create" data-vnstat-install>${data.state==='missing'?vt('Cài & bật vnStat','Install & enable vnStat'):vt('Khởi động dịch vụ vnStat','Start vnStat service')}</button>`
        :'';
      body.innerHTML=`${messages[data.state]||messages.error}${errSpan}${btnHtml} <a href="#software">Software Center</a>`;
      const btn=body.querySelector('[data-vnstat-install]');
      if(btn)btn.onclick=()=>runAutoInstall();
    };
    const runAutoInstall=async()=>{
      if(!box.isConnected)return;
      refresh.disabled=true;
      body.textContent=data.state==='missing'
        ?vt('Chưa cài vnStat · Đang tự động cài đặt và bật dịch vụ vnStat…','vnStat is not installed · Auto-installing and enabling vnStat…')
        :vt('Chưa có dữ liệu · Đang tự động bật và khởi tạo dịch vụ vnStat…','No data yet · Auto-starting and initializing vnStat service…');
      try{
        const job=await api(path+'/install',{packages:pkgs});
        const reloadAfter=async()=>{if(box.isConnected)await mountTraffic(box,path,unit,true);};
        if(typeof trackJobBanner==='function'&&job?.id){
          trackJobBanner(job.id,{prefix:hostLabel?hostLabel+' · ':'',onDone:reloadAfter});
        }else if(job?.id){
          for(let i=0;i<60&&box.isConnected;i++){
            await new Promise(r=>setTimeout(r,1500));
            const st=await api('vps/jobs/'+encodeURIComponent(job.id)).catch(()=>null);
            if(st&&st.status!=='queued'&&st.status!=='running')break;
          }
          await reloadAfter();
        }
      }catch(err){
        if(err?.job&&typeof trackJobBanner==='function'){
          trackJobBanner(err.job,{prefix:hostLabel?hostLabel+' · ':'',onDone:async()=>{if(box.isConnected)await runAutoInstall();}});
        }else{
          renderFallback(err?.message||'');
        }
      }
    };
    const autoKey=path+':'+data.state;
    if(canInstall&&!previewMode&&!vnstatAutoAttempted.has(autoKey)){
      vnstatAutoAttempted.add(autoKey);
      await runAutoInstall();
      return;
    }
    renderFallback();
    return;
  }
  const labels={fiveminute:vt('5 phút','5 min'),hour:vt('Giờ','Hour'),day:vt('Ngày','Day'),month:vt('Tháng','Month'),year:vt('Năm','Year'),total:vt('Tất cả','All time')};
  const fmt=n=>n.toLocaleString(vt('vi-VN','en-US'),{maximumFractionDigits:3});
  const bytes=n=>n==null?'—':n>=1e12?fmt(n/1e12)+' TB':n>=1e9?fmt(n/1e9)+' GB':n>=1e6?fmt(n/1e6)+' MB':n>=1e3?fmt(n/1e3)+' KB':fmt(n)+' B';
  const gb=n=>bytes(n*1e9);
  body.removeAttribute('role');
  body.className='traffic-body';
  const tabs=document.createElement('div');
  tabs.className='traffic-tabs';
  tabs.setAttribute('role','group');
  tabs.setAttribute('aria-label',vt('Khoảng thời gian','Time period'));
  refresh.before(tabs);
  body.innerHTML='';
  tabs.innerHTML=Object.entries(labels).map(([key,label])=>
    `<button type="button" data-unit="${key}" aria-pressed="${key===unit}">${label}</button>`).join('');
  const renders=[];
  for(const tab of tabs.querySelectorAll('[data-unit]'))tab.onclick=()=>{
    unit=tab.dataset.unit;
    for(const btn of tabs.querySelectorAll('[data-unit]'))btn.setAttribute('aria-pressed',String(btn===tab));
    renders.forEach(fn=>fn());
  };
  for(const nic of data.interfaces){
    const key='vps-tx-limit:'+path+':'+nic.name;
    const historyKey='vps-traffic-history:'+path+':'+nic.name;
    const row=document.createElement('div');
    body.append(row);
    renders.push(draw);
    function draw(){
      const points=nic.series[unit],stamp=data.current[unit]||'total';
      const point=points.find(x=>x.period===stamp);
      const limit=Number(localStorage.getItem(key)??data.sampleLimit??0),tx=point?.tx/1e9;
      const pct=limit?100*tx/limit:0;
      const monthly=unit==='month';
      const quota=monthly&&limit&&point;
      const peak=points.reduce((max,x)=>Math.max(max,x.rx+x.tx),1);
      const period=value=>escapeHTML(vt(value.replace(/^(\d{4})-(\d{2})(?:-(\d{2}))?/,(_,y,m,d)=>d?d+'/'+m+'/'+y:m+'/'+y),value));
      const bar=x=>`<span class="net-bar" aria-hidden="true"><i style="width:${100*x.rx/peak}%"></i><i style="width:${100*x.tx/peak}%"></i></span>`;
      const stat=(label,value,kind)=>`<div class="net-stat ${kind}"><span>${label}</span><strong>${bytes(value)}</strong></div>`;
      row.className='net-interface';
      row.innerHTML=`<div class="net-summary"><div class="cost-line"><b>${escapeHTML(nic.name)}</b><span>${unit==='total'?labels.total:period(stamp)}</span></div>
        <div class="cost-grid net-values">
        ${stat(vt('Tổng lưu lượng','Total traffic'),point&&point.rx+point.tx,'net-total')}
        ${stat(vt('Nhận','Received')+' · RX',point?.rx,'net-rx')}
        ${stat(vt('Gửi','Sent')+' · TX',point?.tx,'net-tx')}</div>
        ${!point?'<p>'+vt('Chưa có dữ liệu kỳ này.','No data for this period.')+'</p>':''}
        ${monthly?`<div class="net-quota"><div class="cost-line"><span>${vt('Hạn mức gửi','TX limit')}${limit?' · '+gb(limit):''}</span>
        <button class="button small" data-tone="configure" data-limit>${limit?vt('Điều chỉnh','Edit'):vt('Đặt hạn mức','Set limit')}</button></div>
        ${quota?`<div class="cost-track"><i style="width:${Math.min(100,pct)}%;background:${pct>=90?'#cb4141':'#167653'}"></i></div>
        <div class="cost-line"><b>${fmt(Math.round(pct*10)/10)}%</b><span>${tx>limit?vt('Vượt','Over'):vt('Còn lại','Remaining')} ${gb(Math.abs(limit-tx))}</span></div>`:''}</div>`:''}</div>
        ${unit!=='total'&&points.length?`<details class="traffic-history" ${localStorage.getItem(historyKey)==='closed'?'':'open'}><summary>${vt('Lịch sử','History')} · ${points.length}</summary>
        <div><table><thead><tr><th>${labels[unit]}</th><th class="net-plot">${vt('Lưu lượng','Traffic')}</th><th class="net-rx">RX</th><th class="net-tx">TX</th><th>${vt('Tổng','Total')}</th></tr></thead>
        <tbody>${points.map(x=>`<tr><td>${period(x.period)}</td><td class="net-plot">${bar(x)}</td><td>${bytes(x.rx)}</td><td>${bytes(x.tx)}</td><td>${bytes(x.rx+x.tx)}</td></tr>`).join('')}</tbody></table></div></details>`:''}`;
      const history=row.querySelector('.traffic-history');
      if(history)history.ontoggle=()=>{
        if(history.isConnected)localStorage.setItem(historyKey,history.open?'open':'closed');
      };
      if(!monthly)return;
      row.querySelector('button').onclick=()=>modal(vt('Hạn mức gửi mỗi tháng','Monthly TX limit'),
        `<label class="field">${escapeHTML(nic.name)} · GB<input name="limit" type="number" min="0" step="any" required value="${limit}"></label>
        <small>${vt('Lưu trên trình duyệt này. Nhập 0 để bỏ hạn mức.','Saved in this browser. Enter 0 to clear.')}</small>`,
        form=>{localStorage.setItem(key,form.get('limit'));draw();});
    }
    draw();
  }
  body.insertAdjacentHTML('beforeend','<small>'+vt('vnStat gồm cả lưu lượng nội bộ. Hạn mức gửi do bạn đặt cho từng giao diện mạng.','vnStat includes private traffic since monitoring began. Per-interface limits are estimates. OCI bills the entire tenancy.')+'</small>');
}
