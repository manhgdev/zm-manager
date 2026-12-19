// "Máy chủ": list and manage saved SSH machines (shared records with MongoDB Manager).
let _serversScrollCleanup=null;
function getServersScroller(){
  const shell=document.querySelector('.shell');
  if(shell){
    const oy=getComputedStyle(shell).overflowY;
    if(oy==='auto'||oy==='scroll')return shell;
  }
  return document.scrollingElement||document.documentElement;
}
async function serversPage(view,path,rev){
  const byHost=(a,b)=>String(a.name||a.host||'').localeCompare(String(b.name||b.host||''),undefined,{numeric:true,sensitivity:'base'});
  const [rawList,clusters]=await Promise.all([api('vps/servers'),api('vps/clusters').catch(()=>[])]);
  const list=previewMode?rawList:rawList.sort((a,b)=>(Number(Boolean(a.profile_id))-Number(Boolean(b.profile_id)))||byHost(a,b));
  const clusterNames=new Map((clusters||[]).map(c=>[c.id,c.name]));
  if(rev!==revision)return;
  const svgIcon=d=>'<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+d+'"/></svg>';
  const add=document.createElement('button');add.type='button';add.className='button';add.dataset.tone='create';add.textContent='+ '+vt('Thêm máy chủ','Add server');add.onclick=()=>addVps();
  const bulkAdd=document.createElement('button');bulkAdd.type='button';bulkAdd.className='button';bulkAdd.textContent='+ '+vt('Thêm từ Seed list','Add from Seed list');bulkAdd.onclick=()=>addFromSeeds();
  const copyIps=document.createElement('button');copyIps.type='button';copyIps.className='button';
  const copyIpsHtml=svgIcon('M9 9h11v11H9z M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1')+' '+vt('Copy IP VPS','Copy VPS IPs');
  copyIps.innerHTML=copyIpsHtml;
  copyIps.onclick=async()=>{
    const ips=[...new Set(list.filter(m=>m.mode==='ssh'&&m.host).map(m=>m.host))];
    if(!ips.length)return;
    await navigator.clipboard?.writeText(ips.join('\n'));
    copyIps.textContent='✓ '+vt('Đã copy '+ips.length+' IP','Copied '+ips.length+' IPs');
    setTimeout(()=>{copyIps.innerHTML=copyIpsHtml;},2500);
  };
  const bulkCheck=document.createElement('button');bulkCheck.type='button';bulkCheck.className='button';bulkCheck.dataset.tone='create';bulkCheck.hidden=true;
  const bulkSsh=document.createElement('button');bulkSsh.type='button';bulkSsh.className='button';bulkSsh.dataset.tone='configure';bulkSsh.hidden=true;
  const bulkDel=document.createElement('button');bulkDel.type='button';bulkDel.className='button';bulkDel.dataset.tone='remove';bulkDel.hidden=true;
  const bulkSshBtn=document.createElement('button');bulkSshBtn.type='button';bulkSshBtn.className='button small';bulkSshBtn.dataset.tone='configure';
  bulkSshBtn.innerHTML=svgIcon('M7.5 15.5a4.5 4.5 0 1 0 0-9 4.5 4.5 0 0 0 0 9z M11 11l10-8 M18 5.5l2.5 2.5 M15 8l2 2')+' '+vt('Cấu hình SSH nhiều VPS','Configure SSH (bulk)');
  const clusterBtn=document.createElement('button');clusterBtn.type='button';clusterBtn.className='button small';clusterBtn.dataset.tone='configure';
  clusterBtn.innerHTML=svgIcon('M9 3h6v5H9z M2 16h6v5H2z M16 16h6v5h-6z M12 8v4 M5 16v-4h14v4')+' '+vt('Gán cụm','Assign cluster');
  const selectedIds=new Set();
  function picked(){return list.filter(m=>selectedIds.has(m.id));}
  function openBulkSshModal(){
    const sshServers=list.filter(m=>m.mode==='ssh');
    if(!sshServers.length){
      modal(vt('Cấu hình SSH nhiều VPS','Configure SSH for multiple VPSs'),'<p>'+escapeHTML(vt('Chưa có máy chủ SSH nào trong danh sách.','No SSH servers in the list yet.'))+'</p>',async()=>{});
      return;
    }
    const pickedSsh=picked().filter(m=>m.mode==='ssh');
    const checkedIds=new Set((pickedSsh.length?pickedSsh:sshServers).map(m=>m.id));
    const statusMap=new Map();
    modal(vt('Cấu hình SSH nhiều VPS','Configure SSH for multiple VPSs'),
      '<p style="margin:0;font-size:11.5px;color:var(--muted)">'+escapeHTML(vt('Chỉ cập nhật hồ sơ trong Manager, không đổi mật khẩu trên VPS. Để trống User/Port để giữ nguyên theo từng VPS.','Updates Manager records only; does not change passwords on VPSs. Leave User/Port blank to keep per-VPS values.'))+'</p>'
      +'<div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center">'
      +'<input class="search-box" type="search" id="vps-ssh-find" style="flex:1;min-width:160px;max-width:none;height:32px;padding:0 10px;font-size:11.5px;border-radius:7px" placeholder="'+escapeHTML(vt('Tìm máy chủ, IP, user…','Find server, IP, user…'))+'">'
      +'<button type="button" class="button small" style="height:30px;min-height:30px" id="vs-pick-all">'+escapeHTML(vt('Tất cả','All'))+'</button>'
      +'<button type="button" class="button small" style="height:30px;min-height:30px" id="vs-pick-none">'+escapeHTML(vt('Bỏ chọn','Clear'))+'</button>'
      +'<span id="vps-ssh-meta" class="badge" style="height:26px;display:inline-flex;align-items:center"></span>'
      +'</div>'
      +'<div id="vps-ssh-list" style="height:215px;min-height:150px;max-height:230px;flex-shrink:0;overflow:auto;border:1px solid var(--line);border-radius:8px;padding:4px 10px;background:#fff"></div>'
      +'<div class="form-grid" style="gap:10px">'
      +'<label class="field">User SSH<input name="user" autocomplete="off" placeholder="'+escapeHTML(vt('Giữ nguyên từng VPS','Keep per-VPS user'))+'"></label>'
      +'<label class="field">Port SSH<input name="port" type="number" min="1" max="65535" placeholder="'+escapeHTML(vt('Giữ nguyên','Keep current'))+'"></label>'
      +'<label class="field">'+escapeHTML(vt('Xác thực SSH','SSH authentication'))+'<select name="ssh_auth"><option value="password">'+escapeHTML(vt('Mật khẩu SSH','SSH password'))+'</option><option value="key">SSH key / Agent</option></select></label>'
      +'<label class="field">'+escapeHTML(vt('Mật khẩu SSH chung','Shared SSH password'))+'<span class="input-eye-wrap"><input name="ssh_password" type="password" autocomplete="new-password" placeholder="'+escapeHTML(vt('Để trống = giữ mật khẩu đã lưu','Blank = keep saved password'))+'"><button type="button" id="vs-show-pw" class="input-eye" aria-label="'+escapeHTML(vt('Hiện mật khẩu','Show password'))+'"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg></button></span></label>'
      +'<label class="field wide" hidden>'+escapeHTML(vt('SSH private key (tùy chọn)','SSH private key (optional)'))+'<input name="identity" placeholder="~/.ssh/id_ed25519"></label>'
      +'</div>'
      +'<div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap"><button type="button" class="button small" data-tone="info" id="vs-test-conn">'+escapeHTML(vt('Kiểm tra kết nối','Test connections'))+'</button><span id="vs-test-summary" style="font-size:12px;font-weight:600"></span><button type="button" class="button small" id="vs-keep-ok" hidden>'+escapeHTML(vt('Chỉ giữ VPS OK','Keep OK only'))+'</button></div>',
      async form=>{
        const raw=Object.fromEntries(form);
        const ids=[...checkedIds];
        if(!ids.length)throw new Error(vt('Chọn ít nhất một máy chủ SSH.','Select at least one SSH server.'));
        if(ids.length>100)throw new Error(vt('Chọn tối đa 100 VPS mỗi lần lưu.','Select at most 100 VPSs per batch.'));
        if(previewMode){
          if(typeof vpsToastStack==='function'){
            const ok=document.createElement('div');ok.className='toast';ok.textContent=vt('Chế độ xem thử không lưu thông tin SSH thật.','Demo mode does not save real SSH credentials.');
            vpsToastStack().append(ok);setTimeout(()=>ok.remove(),4000);
          }
          return;
        }
        const pw=(raw.ssh_password||'');
        if(raw.ssh_auth==='password'&&!pw){
          const missing=sshServers.find(m=>checkedIds.has(m.id)&&!m.has_ssh_password);
          if(missing)throw new Error(vt('VPS '+missing.name+' chưa có mật khẩu SSH. Hãy nhập mật khẩu chung.','VPS '+missing.name+' has no saved SSH password. Please enter one.'));
        }
        const portStr=(raw.port||'').trim();
        const payload={
          machine_ids:ids,
          user:(raw.user||'').trim()||null,
          port:portStr?Number(portStr):null,
          ssh_auth:raw.ssh_auth||'password',
          ssh_password:raw.ssh_auth==='password'?(pw||null):'',
          identity:raw.ssh_auth==='key'?(raw.identity||'').trim():'',
        };
        const res=await api('vps/servers/ssh-batch',payload,'PATCH');
        await loadHosts();render();
        if(typeof vpsToastStack==='function'){
          const ok=document.createElement('div');ok.className='toast';ok.textContent='✓ '+vt('Đã cập nhật SSH cho '+(res.updated||ids.length)+' VPS.','Updated SSH settings for '+(res.updated||ids.length)+' VPSs.');
          vpsToastStack().append(ok);setTimeout(()=>ok.remove(),5000);
        }
      });
    const f=$('#popup'),listBox=$('#vps-ssh-list'),metaBox=$('#vps-ssh-meta'),findBox=$('#vps-ssh-find');
    const authSel=f.elements.ssh_auth,pwInput=f.elements.ssh_password,idInput=f.elements.identity;
    const syncAuth=()=>{
      const isPw=authSel.value==='password';
      pwInput.closest('label').hidden=!isPw;pwInput.disabled=!isPw;
      idInput.closest('label').hidden=isPw;idInput.disabled=isPw;
    };
    setupSshKeyDropzone(f);authSel.onchange=syncAuth;syncAuth();
    const eyeBtn=$('#vs-show-pw');
    if(eyeBtn)eyeBtn.onclick=()=>{const show=pwInput.type==='password';pwInput.type=show?'text':'password';eyeBtn.setAttribute('aria-pressed',String(show));};
    const getMatched=()=>{
      const q=(findBox.value||'').toLowerCase().trim();
      return sshServers.filter(m=>!q||(m.name+' '+(m.host||'')+' '+(m.user||'')).toLowerCase().includes(q));
    };
    const drawList=()=>{
      const matched=getMatched(),shown=matched.slice(0,150);
      listBox.innerHTML=shown.map(m=>{
        const st=statusMap.get(m.id);
        const authTag=m.ssh_auth==='password'?(vt('Mật khẩu','Password')+(m.has_ssh_password?' ✓':'')):'SSH Key';
        const rightBadge=st
          ?(st.state==='testing'
            ?'<span class="badge" style="flex-shrink:0;color:var(--muted)">…</span>'
            :(st.state==='ok'
              ?'<span class="badge ok" style="flex-shrink:0" title="'+escapeHTML(st.detail||'')+'">✓ OK</span>'
              :'<span class="badge remove" style="flex-shrink:0" title="'+escapeHTML(st.detail||'')+'">✗ '+escapeHTML(vt('Lỗi','Err'))+'</span>'))
          :'<span class="badge" style="flex-shrink:0">'+escapeHTML(authTag)+'</span>';
        const errLine=(st&&st.state==='err'&&st.detail)?'<div style="font-size:11px;color:var(--red);padding:2px 0 3px 24px;line-height:1.35">'+escapeHTML(st.detail)+'</div>':'';
        return '<div style="border-bottom:1px solid #eef2ee">'
          +'<label style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding:4px 0;cursor:pointer;font-size:12px">'
          +'<span style="display:flex;align-items:center;gap:7px;min-width:0;flex:1"><input type="checkbox" value="'+escapeHTML(m.id)+'" '+(checkedIds.has(m.id)?'checked':'')+'><span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap"><strong>'+escapeHTML(m.name)+'</strong> <small class="mono" style="color:var(--muted)">'+escapeHTML(m.user+'@'+m.host+':'+m.port)+'</small></span></span>'
          +rightBadge+'</label>'+errLine+'</div>';
      }).join('')||'<small>'+escapeHTML(vt('Không có máy chủ phù hợp.','No matching servers.'))+'</small>';
      metaBox.textContent=checkedIds.size+'/'+sshServers.length+' VPS';
    };
    listBox.onchange=e=>{
      if(e.target.type!=='checkbox')return;
      if(e.target.checked)checkedIds.add(e.target.value);else checkedIds.delete(e.target.value);
      drawList();
    };
    $('#vs-pick-all').onclick=()=>{for(const m of getMatched())checkedIds.add(m.id);drawList();};
    $('#vs-pick-none').onclick=()=>{checkedIds.clear();drawList();};
    findBox.oninput=drawList;
    drawList();
    const testBtn=$('#vs-test-conn'),sumEl=$('#vs-test-summary'),keepOkBtn=$('#vs-keep-ok');
    let lastOkIds=[];
    if(keepOkBtn)keepOkBtn.onclick=()=>{
      if(!lastOkIds.length)return;
      checkedIds.clear();
      for(const id of lastOkIds)checkedIds.add(id);
      drawList();
      keepOkBtn.hidden=true;
    };
    testBtn.onclick=async()=>{
      const targets=sshServers.filter(m=>checkedIds.has(m.id));
      if(!targets.length){if(sumEl){sumEl.style.color='var(--red)';sumEl.textContent=vt('Chọn ít nhất 1 VPS.','Select at least 1 VPS.');}return;}
      const raw=Object.fromEntries(new FormData(f));
      const userOverride=(raw.user||'').trim();
      const portOverride=(raw.port||'').trim()?Number(raw.port):null;
      const origLabel=testBtn.innerHTML;
      testBtn.disabled=true;
      if(keepOkBtn)keepOkBtn.hidden=true;
      statusMap.clear();
      for(const m of targets)statusMap.set(m.id,{state:'testing'});
      drawList();
      if(sumEl){sumEl.style.color='var(--muted)';sumEl.textContent=vt('Đang kiểm tra 0/'+targets.length+'…','Testing 0/'+targets.length+'…');}
      const okIds=[];
      let done=0,failCount=0;
      const updateSummary=()=>{
        if(sumEl){
          sumEl.style.color=failCount?'var(--red)':'var(--green)';
          sumEl.textContent=done+'/'+targets.length+' · ✓ '+okIds.length+(failCount?' · ✗ '+failCount:'');
        }
        if(listBox.isConnected)drawList();
      };
      try{
        let idx=0;
        const worker=async()=>{
          while(idx<targets.length){
            const m=targets[idx++];
            const payload={
              machine_id:m.id,
              name:m.name||m.host||'vps',
              mode:'ssh',
              host:m.host,
              port:portOverride||m.port||22,
              user:userOverride||m.user||'root',
              ssh_auth:raw.ssh_auth||'password',
              ssh_password:raw.ssh_auth==='password'?(raw.ssh_password||''):'',
              identity:raw.ssh_auth==='key'?(raw.identity||'').trim():'',
              auto_trust:true,
            };
            try{
              const res=await api('vps/connection-test',payload);
              okIds.push(m.id);
              statusMap.set(m.id,{state:'ok',detail:(res.user||payload.user)+' · sudo -n '+(res.sudo?'✓':'—')});
            }catch(err){
              failCount++;
              statusMap.set(m.id,{state:'err',detail:err.message});
            }
            done++;
            updateSummary();
          }
        };
        await Promise.all(Array.from({length:Math.min(4,targets.length)},worker));
        lastOkIds=okIds;
        if(keepOkBtn)keepOkBtn.hidden=!(failCount>0&&okIds.length>0);
      }finally{testBtn.disabled=false;testBtn.innerHTML=origLabel;}
    };
  }
  bulkSshBtn.onclick=openBulkSshModal;
  bulkSsh.onclick=openBulkSshModal;
  clusterBtn.onclick=async()=>{
    const latestClusters=await api('vps/clusters').catch(()=>clusters);
    const draft=new Map(list.map(m=>[m.id,m.profile_id||'']));
    const checkedIds=new Set(picked().map(m=>m.id));
    const clusterOpts=sel=>'<option value=""'+(!sel?' selected':'')+'>'+escapeHTML(vt('Độc lập (không thuộc cụm)','Standalone (unlinked)'))+'</option>'+(latestClusters||[]).map(c=>'<option value="'+escapeHTML(c.id)+'"'+(c.id===sel?' selected':'')+'>'+escapeHTML(c.name)+'</option>').join('');
    const filterOpts='<option value="__all__">'+escapeHTML(vt('Tất cả trạng thái','All servers'))+'</option><option value="">'+escapeHTML(vt('Chỉ máy độc lập','Standalone only'))+'</option>'+(latestClusters||[]).map(c=>'<option value="'+escapeHTML(c.id)+'">'+escapeHTML(c.name)+'</option>').join('');
    modal(vt('Gán / đổi / gỡ cụm cho máy chủ','Assign, change or unlink cluster'),
      '<div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">'
      +'<input class="search-box" type="search" id="vps-cluster-find" style="flex:1;min-width:180px;max-width:none;height:34px;padding:0 11px;font-size:11.5px;border-radius:7px" placeholder="'+escapeHTML(vt('Tìm máy chủ, IP…','Find server, IP…'))+'">'
      +'<select id="vps-cluster-filter" style="height:34px;padding:0 10px;font-size:11.5px;border:1px solid var(--line);border-radius:7px;background:#fff">'+filterOpts+'</select>'
      +'</div>'
      +'<div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-top:10px;padding:8px 10px;background:#f7faf8;border:1px solid var(--line);border-radius:8px">'
      +'<button type="button" class="button small" style="height:30px;min-height:30px" id="vc-pick-all">'+escapeHTML(vt('Chọn tất cả','Select all'))+'</button>'
      +'<button type="button" class="button small" style="height:30px;min-height:30px" id="vc-pick-none">'+escapeHTML(vt('Bỏ chọn','Clear'))+'</button>'
      +'<select id="vc-batch-target" style="flex:1;min-width:160px;height:30px;padding:0 10px;font-size:11px;border:1px solid var(--line);border-radius:7px;background:#fff">'+clusterOpts('')+'</select>'
      +'<button type="button" class="button small" style="height:30px;min-height:30px" data-tone="configure" id="vc-batch-apply">'+escapeHTML(vt('Gán các máy đã tick','Apply to checked'))+'</button>'
      +'</div>'
      +'<small id="vps-cluster-meta" style="display:block;margin-top:6px;color:var(--muted)"></small>'
      +'<div id="vps-cluster-list" style="margin-top:6px;max-height:260px;overflow:auto;border:1px solid var(--line);border-radius:8px;padding:6px 10px"></div>',
      async()=>{
        const updates=list.filter(m=>(draft.get(m.id)||'')!==(m.profile_id||''));
        if(!updates.length)return;
        await Promise.all(updates.map(m=>api('vps/servers/'+encodeURIComponent(m.id)+'/cluster',{profile_id:draft.get(m.id)||''},'PATCH')));
        await loadHosts();render();
      });
    const listBox=$('#vps-cluster-list'),metaBox=$('#vps-cluster-meta'),findBox=$('#vps-cluster-find'),filterBox=$('#vps-cluster-filter');
    const getMatched=()=>{
      const q=(findBox.value||'').toLowerCase().trim(),f=filterBox.value;
      return list.filter(m=>{
        const pid=draft.get(m.id)||'';
        if(f!=='__all__'&&pid!==f)return false;
        return !q||(m.name+' '+(m.host||'')+' '+(m.mongo_endpoint||'')).toLowerCase().includes(q);
      });
    };
    const updateMeta=(shownLen,totalLen)=>{
      const changed=list.filter(m=>(draft.get(m.id)||'')!==(m.profile_id||'')).length;
      metaBox.textContent=vt('Đã tick ','Checked ')+checkedIds.size+' · '+vt('Sẽ đổi ','Changed ')+changed+' · '+vt('Hiển thị ','Showing ')+shownLen+'/'+totalLen;
    };
    const drawModalList=()=>{
      const matched=getMatched(),shown=matched.slice(0,100);
      listBox.innerHTML=shown.map(m=>{
        const curPid=draft.get(m.id)||'',dirty=curPid!==(m.profile_id||'');
        return '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding:5px 0;border-bottom:1px solid #eef2ee">'
          +'<label style="display:flex;align-items:center;gap:8px;min-width:0;flex:1;cursor:pointer"><input type="checkbox" value="'+escapeHTML(m.id)+'" '+(checkedIds.has(m.id)?'checked':'')+'><span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap"><strong>'+escapeHTML(m.name)+'</strong>'+(m.host?' <small style="color:var(--muted)">'+escapeHTML(m.host)+'</small>':'')+'</span></label>'
          +'<select data-mid="'+escapeHTML(m.id)+'" style="padding:4px 8px;border:1px solid '+(dirty?'var(--green)':'var(--line)')+';border-radius:6px;background:'+(dirty?'#edf7f1':'#fff')+';max-width:190px">'+clusterOpts(curPid)+'</select>'
          +'</div>';
      }).join('')||'<small>'+vt('Không có máy chủ phù hợp.','No matching servers.')+'</small>';
      updateMeta(shown.length,matched.length);
    };
    listBox.onchange=e=>{
      if(e.target.type==='checkbox'){if(e.target.checked)checkedIds.add(e.target.value);else checkedIds.delete(e.target.value);drawModalList();}
      else if(e.target.dataset.mid){draft.set(e.target.dataset.mid,e.target.value);drawModalList();}
    };
    $('#vc-pick-all').onclick=()=>{for(const m of getMatched())checkedIds.add(m.id);drawModalList();};
    $('#vc-pick-none').onclick=()=>{checkedIds.clear();drawModalList();};
    $('#vc-batch-apply').onclick=()=>{
      let alertEl=$('#fields [role=alert]');
      if(!checkedIds.size){
        if(!alertEl){alertEl=document.createElement('p');alertEl.setAttribute('role','alert');$('#fields').append(alertEl);}
        alertEl.textContent=vt('Tick ít nhất một máy chủ để gán hàng loạt, hoặc đổi trực tiếp ở từng dòng.','Check at least one server for batch apply, or change each row directly.');
        return;
      }
      alertEl?.remove();
      const target=$('#vc-batch-target').value;
      for(const id of checkedIds)draft.set(id,target);
      drawModalList();
    };
    findBox.oninput=filterBox.onchange=drawModalList;
    drawModalList();
  };
  $('#heading-actions').append(bulkCheck,bulkSsh,bulkDel,copyIps,bulkAdd,add);
  view.innerHTML='<section class="panel"><div class="panel-head"><div><h2>'+vt('Danh sách máy chủ','Servers')+'</h2></div><div class="actions" id="srv-panel-actions"><input class="search-box" type="search" id="find-server" placeholder="'+vt('Tìm máy chủ, IP…','Find server, IP…')+'"></div></div><div class="table-wrap"><table><thead><tr><th><input type="checkbox" id="select-all-servers" aria-label="Chọn tất cả"></th><th>#</th><th>'+vt('MÁY CHỦ','SERVER')+'</th><th>'+vt('KẾT CHỦ','CONNECTION').replace('KẾT CHỦ','KẾT NỐI')+'</th><th>'+vt('XÁC THỰC','AUTH')+'</th><th></th></tr></thead><tbody></tbody></table></div><div class="panel-foot" id="srv-pager"></div></section>';
  $('#srv-panel-actions').append(bulkSshBtn,clusterBtn);
  const body=view.querySelector('tbody'),pager=$('#srv-pager'),pickAll=$('#select-all-servers');
  if(_serversScrollCleanup){_serversScrollCleanup();_serversScrollCleanup=null;}
  const hashParams=new URLSearchParams(location.hash.split('?')[1]||'');
  const activeId=$('#hosts')?.value||hashParams.get('machine')||'';
  const savedScrollRaw=localStorage.getItem('vps-servers-scroll');
  const savedPageRaw=localStorage.getItem('vps-servers-page');
  const hasSavedScroll=savedScrollRaw!==null&&savedScrollRaw!=='';
  const shouldScrollToActive=!hasSavedScroll||hashParams.has('machine');
  let page=1,pageSize=Number(sessionStorage.getItem('vps-srv-ps')||25),query='';
  if(shouldScrollToActive&&activeId){
    const activeIdx=list.findIndex(m=>m.id===activeId);
    if(activeIdx>=0)page=Math.floor(activeIdx/pageSize)+1;
  }else if(savedPageRaw){
    const savedPage=Number(savedPageRaw);
    if(Number.isFinite(savedPage)&&savedPage>=1)page=savedPage;
  }
  function syncBulk(){
    const n=selectedIds.size;
    const sshCount=picked().filter(m=>m.mode==='ssh').length;
    bulkCheck.hidden=bulkDel.hidden=!n;
    bulkSsh.hidden=!sshCount;
    bulkCheck.textContent=vt('Kiểm tra ('+n+')','Check ('+n+')');
    bulkSsh.textContent=vt('Cấu hình SSH ('+sshCount+')','SSH ('+sshCount+')');
    bulkDel.textContent=vt('Xóa ('+n+')','Delete ('+n+')');
  }
  function drawPage(){
    const q=query.toLowerCase().trim();
    const filtered=q?list.filter(m=>(m.name+' '+(m.host||'')+' '+(m.user||'')+' '+(m.mongo_endpoint||'')).toLowerCase().includes(q)):list;
    const totalPages=Math.max(1,Math.ceil(filtered.length/pageSize));
    if(page>totalPages)page=totalPages;
    const start=(page-1)*pageSize;
    const slice=filtered.slice(start,start+pageSize);
    body.replaceChildren();
    if(!slice.length){
      body.innerHTML='<tr><td colspan="6">'+(list.length?vt('Không tìm thấy máy chủ phù hợp.','No matching servers.'):vt('Chưa có máy chủ.','No servers yet.'))+'</td></tr>';
    }
    const badge=(t,c)=>'<span class="badge '+c+'">'+t+'</span>';
    slice.forEach((m,idx)=>{
      const tr=document.createElement('tr');
      const isSelected=Boolean(activeId&&m.id===activeId);
      if(isSelected){tr.classList.add('selected-node');tr.tabIndex=-1;}
      const os=hostOsMeta(m);
      const ipLabel=m.host||(m.mongo_endpoint?m.mongo_endpoint.replace(/:\d+$/,''):'');
      const clusterLabel=m.profile_id?(clusterNames.get(m.profile_id)||vt('Thuộc cụm MongoDB','In a MongoDB cluster')):vt('Chưa liên kết cụm','Unlinked');
      tr.innerHTML='<td><input type="checkbox" class="srv-pick" value="'+escapeHTML(m.id)+'" '+(selectedIds.has(m.id)?'checked':'')+'></td><td class="row-number">'+(start+idx+1)+'</td><td><div class="host-cell" style="cursor:pointer" title="'+escapeHTML(vt('Chọn máy chủ này','Select this server'))+'"><span class="sftp-os-badge" style="color:'+os.color+';background:'+os.bg+'" title="'+escapeHTML(os.label)+'">'+os.svg+'</span><div><strong>'+escapeHTML(m.name)+'</strong>'+(ipLabel?'<small class="mongo-address">'+escapeHTML(ipLabel)+'</small>':'')+'<small>'+escapeHTML(os.label+' · '+clusterLabel)+'</small></div></div></td><td>'+badge(m.mode==='ssh'?'SSH':'LOCAL','dark')+' '+(m.mode==='ssh'?'<span class="mono ssh-address">'+escapeHTML(m.user+'@'+(m.host.includes(':')?'['+m.host+']':m.host)+':'+m.port)+'</span>':'')+'</td><td>'+(m.mode==='local'?'—':m.ssh_auth==='password'?vt('Mật khẩu SSH','SSH password')+(m.has_ssh_password?' ✓':''):'SSH key / Agent')+'</td><td><div class="actions srv-actions"></div></td>';
      tr.querySelector('.host-cell').onclick=()=>{if($('#hosts').value!==m.id){$('#hosts').value=m.id;$('#hosts').dispatchEvent(new Event('change'));}};
      const act=tr.querySelector('.actions');
      const sIco=d=>'<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+d+'</svg>';
      const mk=(text,tone,iconPath,fn)=>{const b=document.createElement('button');b.type='button';b.className='button small';b.dataset.tone=tone;b.innerHTML=sIco(iconPath)+'<span>'+escapeHTML(text)+'</span>';b.onclick=fn;act.append(b);};
      const mkIcon=(label,tone,iconPath,fn)=>{const b=document.createElement('button');b.type='button';b.className='button small srv-icon-btn';b.dataset.tone=tone;b.title=label;b.setAttribute('aria-label',label);b.innerHTML=sIco(iconPath);b.onclick=fn;act.append(b);};
      mk(vt('Tổng quan','Overview'),'info','<path d="M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z"/>',()=>{$('#hosts').value=m.id;localStorage.setItem('vps-selected-machine',m.id);location.hash='overview';});
      mk('Terminal','create','<path d="M4 5h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z M7 10l3 3-3 3 M12 16h5"/>',()=>{$('#hosts').value=m.id;localStorage.setItem('vps-selected-machine',m.id);location.hash='terminal?machine='+encodeURIComponent(m.id);});
      mk('Nginx','configure','<circle cx="12" cy="12" r="9"/><path d="M3.6 9h16.8 M3.6 15h16.8 M12 3a14 14 0 0 1 0 18 M12 3a14 14 0 0 0 0 18"/>',()=>{$('#hosts').value=m.id;localStorage.setItem('vps-selected-machine',m.id);location.hash='domains';});
      mk('Firewall','warning','<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/>',()=>{$('#hosts').value=m.id;localStorage.setItem('vps-selected-machine',m.id);location.hash='firewall';});
      mk(vt('Kiểm tra','Check'),'create','<path d="M22 12h-4l-3 9L9 3l-3 9H2"/>',async()=>{
        modal(vt('Kiểm tra VPS · ','Check VPS · ')+escapeHTML(m.name),'<div id="srv-chk"><span class="spinner"></span> '+vt('Đang kiểm tra kết nối & tài nguyên…','Checking connection & resources…')+'</div>',async()=>{});
        try{
          const info=await api('vps/machines/'+encodeURIComponent(m.id)+'?refresh=true');
          const box=$('#srv-chk');if(!box?.isConnected)return;
          const gb=n=>n?(n/1073741824).toFixed(1)+' GB':'—';
          box.innerHTML='<div class="callout" style="margin:0"><strong>'+escapeHTML(info.host)+'</strong> · '+escapeHTML(info.os)+' ('+escapeHTML(info.arch)+')<br>'
            +'CPU: '+escapeHTML(info.cpu)+' · RAM: '+gb(info.memory_available)+' / '+gb(info.memory_total)+' · Disk trống: '+gb(info.disk_free)+'<br>'
            +'Nginx: '+escapeHTML(info.nginx||'—')+' · Load: '+escapeHTML((info.load_average||[]).join(', '))+'</div>';
        }catch(err){const box=$('#srv-chk');if(box?.isConnected)box.innerHTML='<div class="callout error" style="margin:0">✗ '+escapeHTML(err.message)+'</div>';}
      });
      const sep=document.createElement('span');sep.className='srv-act-sep';sep.setAttribute('aria-hidden','true');act.append(sep);
      mkIcon(vt('Sửa','Edit'),'configure','<path d="M12 20h9 M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/>',()=>addVps(m));
      if(!m.profile_id)mkIcon(vt('Xóa','Delete'),'remove','<path d="M3 6h18 M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2 M6 6l1 14a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1l1-14 M10 11v6 M14 11v6"/>',()=>modal(vt('Xóa hồ sơ máy chủ','Delete server record'),'<p>'+escapeHTML(m.name)+' · '+escapeHTML(vt('Hồ sơ chỉ bị xóa khỏi Manager. Dữ liệu và dịch vụ trên VPS giữ nguyên.','Only the Manager record is removed. Data and services on the VPS stay untouched.'))+'</p>',async()=>{await api('vps/servers/'+encodeURIComponent(m.id),undefined,'DELETE');selectedIds.delete(m.id);setTimeout(()=>loadHosts(),0);}));
      body.append(tr);
    });
    if(pickAll){
      pickAll.checked=slice.length>0&&slice.every(m=>selectedIds.has(m.id));
      pickAll.indeterminate=slice.some(m=>selectedIds.has(m.id))&&!pickAll.checked;
    }
    pager.innerHTML='<div class="actions"><label style="font-size:11px;display:inline-flex;align-items:center;gap:6px">'+vt('Hiển thị','Show')+' <select id="srv-ps" style="padding:3px 6px;border:1px solid var(--line);border-radius:6px">'+[25,50,100].map(n=>'<option value="'+n+'"'+(pageSize===n?' selected':'')+'>'+n+'</option>').join('')+'</select></label><span>'+vt('Trang ','Page ')+page+'/'+totalPages+' ('+filtered.length+' '+vt('máy','servers')+')</span></div><div class="actions"><button type="button" class="button small" id="srv-prev"'+(page<=1?' disabled':'')+'>‹ '+vt('Trước','Prev')+'</button><button type="button" class="button small" id="srv-next"'+(page>=totalPages?' disabled':'')+'>'+vt('Sau','Next')+' ›</button></div>';
    $('#srv-ps').onchange=e=>{pageSize=Number(e.target.value);sessionStorage.setItem('vps-srv-ps',String(pageSize));page=1;localStorage.setItem('vps-servers-page','1');drawPage();};
    $('#srv-prev').onclick=()=>{if(page>1){page--;localStorage.setItem('vps-servers-page',String(page));drawPage();}};
    $('#srv-next').onclick=()=>{if(page<totalPages){page++;localStorage.setItem('vps-servers-page',String(page));drawPage();}};
  }
  if(pickAll)pickAll.onchange=()=>{
    const q=query.toLowerCase().trim();
    const filtered=q?list.filter(m=>(m.name+' '+(m.host||'')+' '+(m.user||'')+' '+(m.mongo_endpoint||'')).toLowerCase().includes(q)):list;
    const slice=filtered.slice((page-1)*pageSize,page*pageSize);
    for(const m of slice){if(pickAll.checked)selectedIds.add(m.id);else selectedIds.delete(m.id);}
    drawPage();
    syncBulk();
  };
  body.addEventListener('change',e=>{
    if(!e.target.classList.contains('srv-pick'))return;
    if(e.target.checked)selectedIds.add(e.target.value);else selectedIds.delete(e.target.value);
    syncBulk();
  });
  $('#find-server').oninput=e=>{query=e.target.value;page=1;drawPage();};
  drawPage();
  const scroller=getServersScroller();
  if(shouldScrollToActive){
    const activeRow=body.querySelector('tr.selected-node');
    if(activeRow)activeRow.scrollIntoView({block:'center'});
    localStorage.setItem('vps-servers-page',String(page));
    localStorage.setItem('vps-servers-scroll',String(Math.round(scroller.scrollTop)));
    if(hashParams.has('machine'))history.replaceState(null,'','#servers');
  }else{
    const savedScroll=Number(savedScrollRaw);
    if(Number.isFinite(savedScroll)&&savedScroll>=0){
      scroller.scrollTop=savedScroll;
      requestAnimationFrame(()=>{if(rev===revision&&body.isConnected)scroller.scrollTop=savedScroll;});
    }
  }
  let scrollRaf=0;
  const onScroll=()=>{
    if(scrollRaf)return;
    scrollRaf=requestAnimationFrame(()=>{
      scrollRaf=0;
      if(rev!==revision||!body.isConnected||viewSectionFromDom()!=='servers')return;
      localStorage.setItem('vps-servers-scroll',String(Math.round(getServersScroller().scrollTop)));
    });
  };
  const scrollTarget=scroller===document.scrollingElement||scroller===document.documentElement?window:scroller;
  requestAnimationFrame(()=>{
    if(rev!==revision||!body.isConnected)return;
    scrollTarget.addEventListener('scroll',onScroll,{passive:true});
    _serversScrollCleanup=()=>{
      scrollTarget.removeEventListener('scroll',onScroll);
      if(scrollRaf){cancelAnimationFrame(scrollRaf);scrollRaf=0;}
    };
  });
  syncBulk();
  bulkCheck.onclick=async()=>{
    const items=picked();if(!items.length)return;
    modal(vt('Kiểm tra '+items.length+' máy chủ','Check '+items.length+' servers'),'<div id="bulk-srv-chk"><span class="spinner"></span> '+vt('Đang kiểm tra song song…','Checking in parallel…')+'</div>',async()=>{});
    const rows=await Promise.all(items.map(async m=>{
      try{
        const info=await api('vps/machines/'+encodeURIComponent(m.id)+'?refresh=true');
        const gb=n=>n?(n/1073741824).toFixed(1)+' GB':'—';
        return '<li><strong>'+escapeHTML(m.name)+'</strong> · '+escapeHTML(info.host)+' · '+escapeHTML(info.os)+' · RAM '+gb(info.memory_available)+'/'+gb(info.memory_total)+' · Disk '+gb(info.disk_free)+'</li>';
      }catch(err){return '<li><strong>'+escapeHTML(m.name)+'</strong> · <span style="color:var(--red)">✗ '+escapeHTML(err.message)+'</span></li>';}
    }));
    const box=$('#bulk-srv-chk');if(box?.isConnected)box.innerHTML='<ul style="margin:0;padding-left:18px;display:grid;gap:6px">'+rows.join('')+'</ul>';
  };
  bulkDel.onclick=()=>{
    const items=picked().filter(m=>!m.profile_id);
    if(!items.length){modal(vt('Xóa máy chủ','Delete servers'),'<p>'+vt('Các máy đã chọn đều thuộc cụm MongoDB. Hãy xóa trong MongoDB Manager.','Selected servers belong to a MongoDB cluster.')+'</p>',async()=>{});return;}
    modal(vt('Xóa '+items.length+' máy chủ','Delete '+items.length+' servers'),'<p>'+vt('Chỉ xóa hồ sơ khỏi Manager. Dữ liệu và dịch vụ trên VPS giữ nguyên.','Only Manager records are removed.')+'</p><ul>'+items.map(m=>'<li><strong>'+escapeHTML(m.name)+'</strong> ('+escapeHTML(m.host)+')</li>').join('')+'</ul>',async()=>{
      for(const m of items)await api('vps/servers/'+encodeURIComponent(m.id),undefined,'DELETE');
      await loadHosts();render();
    });
  };
}

function addFromSeeds(){
  modal(vt('Thêm nhiều máy chủ từ Seed list','Add servers from Seed list'),
    '<div class="form-grid">'
    +'<label class="field wide">'+vt('Seed list (mỗi dòng 1 IP hoặc IP:port)','Seed list (one IP or IP:port per line)')+'<textarea name="seeds" rows="5" required placeholder="171.244.21.247:27017\n160.191.87.38:27017"></textarea></label>'
    +'<label class="field">User SSH<input name="user" value="root" required></label>'
    +'<label class="field">Port SSH<input name="port" type="number" value="22" min="1" max="65535"></label>'
    +'<label class="field">'+vt('Xác thực SSH','SSH authentication')+'<select name="ssh_auth"><option value="password">'+vt('Mật khẩu SSH','SSH password')+'</option><option value="key">SSH key / Agent</option></select></label>'
    +'<label class="field">'+vt('Mật khẩu SSH','SSH password')+'<input name="ssh_password" type="password" autocomplete="new-password"></label>'
    +'<label class="field wide" hidden>'+vt('SSH private key (tùy chọn)','SSH private key (optional)')+'<input name="identity" placeholder="~/.ssh/id_ed25519"></label>'
    +'</div>'
    +'<p><button type="button" class="button" id="seed-test-connection">'+vt('Kiểm tra kết nối','Test connection')+'</button></p><output id="seed-ssh-feedback"></output>',
    async form=>{
      const raw=Object.fromEntries(form);
      const lines=[...new Set(raw.seeds.split(/[\n,]+/).map(s=>s.trim()).filter(Boolean))];
      const existing=new Set((await api('vps/servers')).filter(m=>m.mode==='ssh').map(m=>m.host+':'+m.port));
      if(!lines.length)throw new Error(vt('Nhập ít nhất một seed.','Enter at least one seed.'));
      for(const line of lines){
        const m=line.match(/^\[?([^\]]+?)\](?::(\d+))?$/)||line.match(/^([^:]+)(?::(\d+))?$/);
        const host=m[1],sshPort=Number(raw.port||22),mongo_endpoint=line.includes(':')?line:(host+':27017');
        if(existing.has(host+':'+sshPort))continue;
        existing.add(host+':'+sshPort);
        const payload={mode:'ssh',host,port:Number(raw.port||22),user:raw.user.trim(),ssh_auth:raw.ssh_auth,ssh_password:raw.ssh_auth==='password'?raw.ssh_password:'',identity:raw.ssh_auth==='key'?raw.identity.trim():'',auto_name:true,name:host,mongo_endpoint,votes:1,priority:1};
        let test=await api('vps/connection-test',{...payload,expected:''});
        if(test.fingerprint)test=await api('vps/connection-test',{...payload,expected:test.fingerprint});
        payload.name=test.hostname||host;
        await api('vps/machines',payload);
      }
      await loadHosts();render();
    });
  const f=$('#popup'),auth=f.elements.ssh_auth,testBtn=$('#seed-test-connection'),fb=$('#seed-ssh-feedback');
  const sync=()=>{const pw=auth.value==='password';f.elements.ssh_password.closest('label').hidden=!pw;f.elements.ssh_password.disabled=!pw;f.elements.identity.closest('label').hidden=pw;f.elements.identity.disabled=pw;};
  setupSshKeyDropzone(f);auth.onchange=sync;sync();
  testBtn.onclick=async()=>{
    const raw=Object.fromEntries(new FormData(f));
    const lines=[...new Set((raw.seeds||'').split(/[\n,]+/).map(s=>s.trim()).filter(Boolean))];
    if(!lines.length){fb.textContent=vt('Nhập ít nhất một seed.','Enter at least one seed.');return;}
    testBtn.disabled=true;fb.textContent=vt('Đang kiểm tra kết nối…','Testing connections…');
    const out=[];
    try{
      for(const line of lines){
        const m=line.match(/^\[?([^\]]+?)\](?::(\d+))?$/)||line.match(/^([^:]+)(?::(\d+))?$/);
        const host=m[1],port=Number(raw.port||22);
        const payload={mode:'ssh',host,port,user:(raw.user||'').trim(),ssh_auth:raw.ssh_auth,ssh_password:raw.ssh_auth==='password'?raw.ssh_password:'',identity:raw.ssh_auth==='key'?(raw.identity||'').trim():''};
        try{
          let res=await api('vps/connection-test',{...payload,expected:''});
          if(res.fingerprint)res=await api('vps/connection-test',{...payload,expected:res.fingerprint});
          out.push('✓ '+host+': '+(res.hostname||host)+' ('+res.user+' · sudo -n '+(res.sudo?'✓':'—')+')');
        }catch(err){out.push('✗ '+host+': '+err.message);}
        if(fb.isConnected)fb.innerHTML=out.map(escapeHTML).join('<br>');
      }
    }finally{testBtn.disabled=false;}
  };
}

function addVps(record=null){
  let verified=false,expected='',detected='',autoConnect;
  const field=(name,label,value='',type='text',hint='',extra='')=>'<label class="field"'+(extra.includes('wide')?' data-wide':'')+'>'+label+'<input name="'+name+'" type="'+type+'" value="'+escapeHTML(value)+'"'+(type==='number'?' min="0"':'')+(extra==='placeholder'?' placeholder="'+vt('Tự đọc hostname','Detect hostname')+'"':'')+' autocomplete="'+(type==='password'?'new-password':'off')+'">'+(hint?'<small>'+hint+'</small>':'')+'</label>';
  const select=(name,label,options,value)=>'<label class="field">'+label+'<select name="'+name+'">'+options.map(o=>'<option value="'+escapeHTML(o[0])+'"'+(o[0]===String(value)?' selected':'')+'>'+escapeHTML(o[1])+'</option>').join('')+'</select></label>';
  // Same fields and order as the MongoDB Manager server form; both write the shared machine record.
  modal(record?vt('Sửa máy chủ','Edit server'):vt('Thêm máy chủ','Add server'),'<div class="form-grid">'
    +field('name',vt('Tên máy','Server name'),'','text','','placeholder')
    +field('mongo_host',vt('Địa chỉ IP public','Public IP address'),'','text','')
    +field('mongo_port',vt('Cổng MongoDB','MongoDB port'),27017,'number')
    +select('votes','Votes',[['1','1'],['0','0']],1)
    +field('priority',vt('Ưu tiên bầu primary','Primary election priority'),1,'number',vt('Áp dụng khi thêm Secondary.','Used when adding a secondary.'))
    +select('mode',vt('Kiểu kết nối','Connection type'),[['ssh','ssh'],['local','local']],'ssh')
    +field('user','User SSH','root')+field('port','Port SSH',22,'number')
    +select('ssh_auth',vt('Xác thực SSH','SSH authentication'),[['password',vt('Mật khẩu SSH','SSH password')],['key','SSH key / Agent']],'password')
    +'<label class="field">'+vt('Mật khẩu SSH','SSH password')+'<span class="input-eye-wrap"><input name="ssh_password" type="password" autocomplete="new-password"><button type="button" id="show-ssh-pw" class="input-eye" aria-label="'+vt('Hiện mật khẩu','Show password')+'" title="'+vt('Hiện mật khẩu','Show password')+'"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg></button></span>'+(record?.has_ssh_password?'<small>'+vt('Đã lưu mật khẩu. Để trống để giữ nguyên.','Saved password. Leave empty to keep it.')+'</small>':'')+'</label>'
    +field('identity',vt('SSH private key (tùy chọn)','SSH private key (optional)'),'','text',vt('Để trống để dùng SSH agent hoặc ~/.ssh/config.','Leave empty to use the SSH agent or ~/.ssh/config.'))
    +'<details class="field wide"><summary>'+vt('Địa chỉ SSH riêng','Separate SSH address')+'</summary>'+field('host',vt('Địa chỉ SSH (nếu khác)','SSH address (if different)'),'','text',vt('Để trống để dùng địa chỉ IP public ở trên.','Leave empty to use the public address above.'))+'</details></div>'
    +'<p><button type="button" class="button" id="test-connection">'+vt('Kiểm tra kết nối','Test connection')+'</button></p><output id="ssh-feedback"></output>',async form=>{
    let data=payload(form);
    const moved=record&&(data.host!==record.host||data.port!==record.port||data.user!==record.user||data.mode!==record.mode);
    if(data.mode==='ssh'&&(!record||moved)){await autoConnect();data=payload(form);}
    const saved=await api(record?'vps/servers/'+encodeURIComponent(record.id):'vps/machines',data,record?'PUT':undefined);await loadHosts(saved.id);
    if(location.hash==='#servers')render();
  });
  const form=$('#popup'), fields=form.elements, test=$('#test-connection'), feedback=$('#ssh-feedback');
  function payload(source){
    const raw=source instanceof FormData?Object.fromEntries(source):Object.fromEntries(new FormData(form));
    const v=k=>(raw[k]||'').trim(),ssh=v('mode')==='ssh',address=v('mongo_host').replace(/^\[|\]$/g,'');
    const mongoPort=Number(v('mongo_port')||27017);
    const data={mode:v('mode'),name:v('name'),auto_name:!v('name'),votes:Number(raw.votes),priority:Number(raw.priority||0),port:ssh?Number(v('port')||22):22,user:ssh?v('user'):(v('user')||'root'),
      ssh_auth:ssh?v('ssh_auth'):(v('ssh_auth')||'key'),ssh_password:ssh&&v('ssh_auth')==='password'?(raw.ssh_password||null):'',identity:ssh&&v('ssh_auth')==='key'?v('identity'):'',
      host:ssh?(v('host')||address):'127.0.0.1',mongo_endpoint:address?(address.includes(':')?'['+address+']':address)+':'+mongoPort:''};
    if(!data.votes&&data.priority)throw new Error(vt('Votes = 0 yêu cầu ưu tiên bằng 0.','Votes = 0 requires priority 0.'));
    if(ssh&&!data.host)throw new Error(vt('Nhập địa chỉ IP public hoặc địa chỉ SSH.','Enter the public IP or an SSH address.'));
    if(ssh&&data.ssh_auth==='password'&&!data.ssh_password&&!record?.has_ssh_password)throw new Error(vt('Nhập mật khẩu SSH.','Enter the SSH password.'));
    data.name=data.name||detected||(ssh?data.host:'Local');
    return data;
  }
  let generation=0;
  function update(){
    generation++;verified=false;expected='';feedback.textContent='';test.textContent=vt('Kiểm tra kết nối','Test connection');
    const ssh=fields.mode.value==='ssh';test.hidden=!ssh;
    for(const name of ['user','port','ssh_auth','identity','ssh_password','host']){
      const visible=ssh&&(name!=='identity'||fields.ssh_auth.value==='key')&&(name!=='ssh_password'||fields.ssh_auth.value==='password');
      fields[name].disabled=!visible;fields[name].closest('label').hidden=!visible;
    }
    fields.votes.onchange=fields.votes.oninput=()=>{if(fields.votes.value==='0')fields.priority.value=0;fields.priority.readOnly=fields.votes.value==='0';};
    form.querySelector('details').hidden=!ssh;
  }
  if(record){
    const m=(record.mongo_endpoint||'').match(/^\[?([^\]]+?)\]?:(\d+)$/);
    Object.entries({name:record.auto_name?'':record.name,mongo_host:m?m[1]:'',mongo_port:m?m[2]:27017,votes:record.votes,priority:record.priority,mode:record.mode,user:record.user,port:record.port,ssh_auth:record.ssh_auth||'key',identity:record.identity||'',host:m&&m[1]===record.host?'':record.host}).forEach(([k,v])=>{fields[k].value=v;});
    if(!m&&record.mode==='ssh')fields.mongo_host.value=record.host;
    if(record.has_ssh_password)fields.ssh_password.placeholder='••••••••';
  }
  $('#show-ssh-pw').onclick=async()=>{
    const inp=fields.ssh_password,btn=$('#show-ssh-pw');
    if(inp.type==='password'){
      if(!inp.value&&record?.has_ssh_password){
        btn.disabled=true;
        try{const r=await api('vps/servers/'+encodeURIComponent(record.id)+'/reveal-password',{});inp.value=r.password||'';}
        finally{btn.disabled=false;}
      }
      inp.type='text';btn.setAttribute('aria-pressed','true');
      const hideLabel=vt('Ẩn mật khẩu','Hide password');btn.setAttribute('aria-label',hideLabel);btn.title=hideLabel;
    }else{
      inp.type='password';btn.setAttribute('aria-pressed','false');
      const showLabel=vt('Hiện mật khẩu','Show password');btn.setAttribute('aria-label',showLabel);btn.title=showLabel;
    }
  };
  $('#fields').oninput=update;setupSshKeyDropzone(form);update();
  // Trust on first use, like the MongoDB Manager: the host key is stored on the first successful connection.
  async function connect(){
    const data=payload(),id=generation,req=record?{...data,machine_id:record.id}:data;
    let result=await api('vps/connection-test',{...req,expected});
    if(result.fingerprint){expected=result.fingerprint;result=await api('vps/connection-test',{...req,expected});}
    if(id!==generation)return false;
    verified=true;detected=result.hostname||'';
    feedback.textContent=result.user+' · sudo -n '+(result.sudo?'✓':'—')+' · '+expected;
    return true;
  }
  test.onclick=async()=>{
    test.disabled=true;feedback.textContent=vt('Đang kết nối…','Connecting…');
    try{await connect();}catch(err){feedback.textContent=err.message;}finally{test.disabled=false;}
  };
  autoConnect=async()=>{if(!verified&&!await connect())throw new Error(vt('Thông tin kết nối đã đổi, thử lại.','Connection details changed, try again.'));};
  form.closest('dialog').addEventListener('close',()=>{$('#fields').oninput=null;},{once:true});
}
