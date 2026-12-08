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

function overviewPage(view,info,path,{live=true}={}){
  const gib=n=>(n/2**30).toFixed(1)+' GiB';
  const resource=(label,value,caption,ratio)=>`<section><small>${label}</small><strong>${escapeHTML(value)}</strong>
    ${Number.isFinite(ratio)?'<progress max="1" value="'+Math.max(0,Math.min(1,ratio))+'" aria-label="'+label+'"></progress>':''}
    <span>${escapeHTML(caption)}</span></section>`;
  const renderMeters=m=>{
    const memory=m.memory_total, available=m.memory_available, loads=m.load_average;
    return [
      resource(vt('Tải CPU · 1 phút','CPU load · 1 min'),loads?loads[0].toFixed(2):'—',m.cpu+' vCPU'+(loads?' · 5 min '+loads[1].toFixed(2)+' / 15 min '+loads[2].toFixed(2):''),loads?.[0]/m.cpu),
      resource(vt('RAM đang dùng','Memory used'),Number.isFinite(available)?gib(memory-available):'—',memory?vt('Tổng ','Total ')+gib(memory):m.memory,Number.isFinite(available)?1-available/memory:NaN),
      resource(vt('Dung lượng đã dùng · /','Disk used · /'),m.disk_total?gib(m.disk_used):'—',vt('Còn trống ','Free ')+gib(m.disk_free),m.disk_used/m.disk_total)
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
    <div class="overview-panels">${panel('ov-processes',vt('Tác vụ đang chạy · CPU & RAM','Running processes · CPU & RAM'),'terminal','SSH Terminal','<span class="ov-live"><i></i>Live · 10s</span>')}
    ${panel('ov-sites',vt('Website & chứng chỉ','Websites & certificates'),'domains','Nginx')}
    <section class="vps-box overview-panel"><header><h2>${vt('Lưu trữ dữ liệu ứng dụng (SQLite / MongoDB)','App Data Storage (SQLite / MongoDB)')}</h2><a href="#settings" id="ov-storage-cfg">${vt('Cấu hình','Configure')} →</a></header><div id="ov-storage"></div></section>
    <section class="vps-box overview-panel" style="grid-column:1/-1"><header><h2>${vt('Công cụ & dịch vụ trên VPS','VPS tools & services')}</h2><a href="#software">${vt('Mở Software Center','Open Software Center')} →</a></header><div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:10px;padding:12px 16px">${quickSummary}</div></section></div>`;
  if(!hostnameChanges.get(path)?.running && hostnameChanges.get(path)?.name!==info.host)hostnameChanges.delete(path);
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
      populate($('#ov-processes'),path+'/metrics',fresh=>renderProcs(fresh.top_processes||[]));
    }else{
      $('#ov-processes').innerHTML=renderProcs(info.top_processes);
    }
    let polling=false,failures=0;
    window._vpsMetricsTimer=setInterval(async()=>{
      if(!view.isConnected||endpoint()!==path||(location.hash&&location.hash!=='#overview')){clearInterval(window._vpsMetricsTimer);window._vpsMetricsTimer=null;return;}
      if(document.hidden||polling||failures>=2)return;
      polling=true;
      try{
        const m=await api(path+'/metrics');
        failures=0;
        if(view.isConnected&&endpoint()===path)applyMetrics(m);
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
    populate(storageEl,'storage/config',renderStorage);
  }
  const cfgLink=$('#ov-storage-cfg');
  if(cfgLink && !previewMode && window.zmStorageModal){
    cfgLink.onclick=e=>{e.preventDefault();window.zmStorageModal({csrfToken:csrf,en:vpsEnglish,openModal:modal,closeModal:()=>$('dialog').close(),onSwitched:()=>location.reload()}).catch(err=>modal('Storage',escapeHTML(err.message),async()=>{}));};
  }
  const sites=$('#ov-sites');
  if(info.nginx!=='active'){sites.textContent='Nginx · '+(info.nginx||'—');return;}
  populate(sites,path+'/nginx',inventory=>{
    const items=[...inventory.sites].sort((a,b)=>(a.expires??Infinity)-(b.expires??Infinity));
    return (inventory.diagnostics||[]).map(m=>'<p class="overview-warning">'+escapeHTML(m)+'</p>').join('')+
      (items.slice(0,5).map(s=>row(s.domain==='_'?vt('Website mặc định','Default website'):s.domain,!s.enabled?vt('Đã tắt','Disabled'):!s.https?'HTTP':s.expires==null?'HTTPS · —':(certificateWarning(s.expires)||('HTTPS · '+s.expires+vt(' ngày',' days'))))).join('')||vt('Chưa tìm thấy website.','No websites found.'));
  });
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
    '<p><strong>'+escapeHTML(job.target||'')+'</strong> · '+escapeHTML(fmtDate(job.created_at))+'</p>'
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
  const rows=jobs.map(j=>'<tr class="job-row" data-id="'+escapeHTML(j.id)+'" style="cursor:pointer"><td><strong>'+escapeHTML(j.label)+'</strong></td><td>'+escapeHTML(j.target||'—')+'</td><td>'+escapeHTML(fmtDate(j.created_at))+'</td><td><span class="badge '+(badgeCls[j.status]||'')+'">'+escapeHTML(labels[j.status]||j.status)+'</span></td><td><button type="button" class="button small job-open-btn" data-tone="info" data-id="'+escapeHTML(j.id)+'">'+vt('Chi tiết','Details')+'</button></td></tr>').join('');
  view.innerHTML='<section class="panel"><div class="panel-head"><div><h2>'+vt('Tác vụ','Jobs')+'</h2></div></div><div class="table-wrap"><table><thead><tr><th>'+vt('TÁC VỤ','JOB')+'</th><th>'+vt('ĐÍCH','TARGET')+'</th><th>'+vt('THỜI GIAN','TIME')+'</th><th>'+vt('TRẠNG THÁI','STATUS')+'</th><th></th></tr></thead><tbody>'+rows+'</tbody></table></div></section>';
  for(const row of view.querySelectorAll('.job-row')){
    row.onclick=()=>{const j=jobs.find(x=>x.id===row.dataset.id);if(j)openDetail(j);};
  }
  if(id){const reqJob=jobs.find(x=>x.id===id);if(reqJob){selectedJob='';sessionStorage.removeItem('vps-selected-job');openDetail(reqJob);}}
}
