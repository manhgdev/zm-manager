// Translate UI labels only; hostnames, package versions and command output are data.
const englishLabels={
  'Quản trị VPS':'Server management','Dịch vụ & Triển khai':'Services & Deploy','Truy cập & Bảo mật':'Access & Security','Hệ thống':'System','Hoạt động':'Activity','Giám sát':'Monitoring','Phát triển':'Development','Thiết lập VPS':'Server setup','Bảo mật':'Security','Chính sách bảo mật':'Privacy Policy',
  'Máy quản trị cục bộ':'Local control machine','Hướng dẫn kết nối':'Connection guide',
  'Tài khoản & SSH':'Account & SSH','Tất cả':'All','Đã cài':'Installed','Hệ thống':'System','Cài đặt…':'Install…',
  'Mật khẩu Linux mới':'New Linux password','Nhập lại mật khẩu':'Confirm password','Hiện mật khẩu':'Show password',
  'Cho phép user này đăng nhập SSH bằng mật khẩu':'Allow SSH password login for this user',
  'Kiểm tra kết nối':'Test connection','Đường dẫn private key trên máy chạy Manager':'Private key path on the Manager host',
  'Tin cậy fingerprint và kết nối':'Trust fingerprint and connect','Không tìm thấy phần mềm.':'No matching packages.',
  'Gia hạn SSL':'Renew SSL','Gia hạn nếu đến hạn, kiểm tra cấu hình rồi reload Nginx.':'Renew if due, check configuration and reload Nginx.',
  'Máy chủ đích':'Target servers','Tác vụ nhiều máy':'Multi-server jobs','Đóng':'Close','Chọn ít nhất một máy chủ.':'Select at least one server.',
  'Chi tiết':'Details','Cấu hình':'Configuration','Nhật ký':'Logs','Chẩn đoán':'Diagnostics',
  'Lịch sử thay đổi':'Change history','Xem cú pháp':'Syntax highlighting','Kiểu website':'Website type',
  'Domain bổ sung':'Additional domains','URL chuyển hướng':'Redirect URL','Tùy chọn HTTP':'HTTP options',
  'Tạm dừng':'Pause','Tiếp tục':'Resume','Bật tự gia hạn':'Enable automatic renewal',
  'Chưa có bản sao từ editor.':'No editor backups yet.',
  'Không có lỗi cấu hình được ghi nhận.':'No configuration errors reported.',
  'Chưa tìm thấy log riêng trong cấu hình website.':'No readable log found for this website.',
  'Thêm tên miền':'Add domain','Đang bật':'Enabled','Đã tắt':'Disabled','Sửa':'Edit','Đổi tên file':'Rename file','Đổi tên file Nginx':'Rename Nginx file','Bật site':'Enable site','Tắt site':'Disable site','Thử gia hạn':'Test renewal','Cấp SSL':'Issue certificate','Xóa':'Delete','Xác thực':'Validation',
  'Chưa có tên miền do Manager quản lý.':'No domains managed by this application.',
  'Cài Certbot và plugin tương ứng trong Software Center trước khi cấp SSL.':'Install Certbot and the matching plugin in Software Center before requesting a certificate.',
  'Xóa cấu hình tên miền khỏi Nginx trên máy này?':'Remove this domain configuration from Nginx on this server?',
  'Tổng quan VPS':'VPS overview','Nginx & tên miền':'Nginx & domains','Lịch sử tác vụ':'Job history',
  'Tài khoản':'Username','Mật khẩu':'Password','Đăng nhập':'Sign in','Đăng xuất':'Sign out',
  'Máy chủ':'Server','Thêm VPS':'Add server','Hủy':'Cancel','Xác nhận':'Confirm',
  'Tạo tài khoản quản trị':'Create administrator','Lưu mã khôi phục':'Save recovery code',
  'Hệ điều hành':'Operating system','Kiến trúc':'Architecture','Ổ đĩa trống':'Free disk space',
  'Quản lý gói':'Package manager','Chưa có tác vụ.':'No jobs yet.','Chưa cài':'Not installed',
  'Thêm VPS để bắt đầu.':'Add a server to get started.','Đang đọc thông tin VPS…':'Reading server information…',
  'Preset web cơ bản':'Basic web preset','Xem kế hoạch cài':'Preview installation','Cài phần mềm':'Install software',
  'Tên máy':'Server name','Kiểu kết nối':'Connection type','Cổng SSH':'SSH port',
  'Mật khẩu SSH (để trống để dùng khóa SSH)':'SSH password (leave empty for SSH key)',
  'Xem thay đổi':'Preview changes','Áp dụng Nginx':'Apply Nginx configuration','Cổng ứng dụng trên VPS':'Application port on server',
  'Chọn ứng dụng PM2':'Select PM2 application','Deploy & Web Apps':'Deploy & Web Apps','Làm mới':'Refresh'
};
const vpsEnglish=(()=>{
  const saved=localStorage.getItem('mongo-manager-language');
  if(saved==='vi'||saved==='en')return saved==='en';
  const langs=Array.isArray(navigator.languages)&&navigator.languages.length?navigator.languages:[navigator.language||''];
  return !langs.some(code=>/^vi\b/i.test(String(code||'').trim()));
})();
function translateUI(root){
  if(!vpsEnglish)return;
  const walker=document.createTreeWalker(root,NodeFilter.SHOW_TEXT);
  let node;
  while(node=walker.nextNode()){
    if(node.parentElement.closest('pre,code,#hosts,strong'))continue;
    const translated=englishLabels[node.textContent.trim()];
    if(translated)node.textContent=node.textContent.replace(node.textContent.trim(),translated);
  }
}
if(vpsEnglish){
  document.documentElement.lang='en';
  translateUI(document.body);
  new MutationObserver(changes=>{
    for(const change of changes)for(const node of change.addedNodes){
      if(node.nodeType===Node.ELEMENT_NODE)translateUI(node);
      else if(node.parentElement)translateUI(node.parentElement);
    }
  }).observe(document.body,{childList:true,subtree:true});
}

function hostOsMeta(s){
  const item=s||{};
  const hay=[item.os,item.name,item.host,item.user].filter(Boolean).join(' ').toLowerCase();
  if(/win|windows|administrator/.test(hay)){
    return {
      key:'windows',label:'Windows',color:'#0284c7',bg:'#e0f2fe',
      svg:'<svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" aria-hidden="true"><path d="M3 5.5 10.5 4.4v7.1H3V5.5zm8.5-1.2L21 3v8.5h-9.5V4.3zM3 12.5h7.5v7.1L3 18.5v-6zm8.5 0H21V21l-9.5-1.3v-7.2z"/></svg>'
    };
  }
  if(/redhat|rhel|centos|rocky|alma|fedora|oracle|opc|ec2-user/.test(hay)){
    return {
      key:'redhat',label:/oracle|opc/.test(hay)?'Oracle/RHEL':'Red Hat',color:'#dc2626',bg:'#fee2e2',
      svg:'<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 14c1.5-4.5 4-7 7-7s5.5 2.5 7 7"/><path d="M3 15c2.5 2 5.5 3 9 3s6.5-1 9-3"/><path d="M9 11.5c1.8-.6 4.2-.6 6 0"/></svg>'
    };
  }
  if(/ubuntu/.test(hay)){
    return {
      key:'ubuntu',label:'Ubuntu',color:'#ea580c',bg:'#ffedd5',
      svg:'<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><circle cx="12" cy="12" r="5"/><circle cx="12" cy="4" r="1.5" fill="currentColor"/><circle cx="5.2" cy="16" r="1.5" fill="currentColor"/><circle cx="18.8" cy="16" r="1.5" fill="currentColor"/></svg>'
    };
  }
  if(/debian/.test(hay)){
    return {
      key:'debian',label:'Debian',color:'#be123c',bg:'#ffe4e6',
      svg:'<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M12 12a2 2 0 1 0-2-2c0 2.2 1.8 4 4 4a5 5 0 0 0 5-5c0-3.5-3-6-7-6-4.5 0-8 3.5-8 8 0 5 3.8 9 9 9"/></svg>'
    };
  }
  if(item.mode==='local'||item.id==='__local__'||/mac|darwin/.test(hay)){
    return {
      key:'local',label:'Local',color:'#475569',bg:'#f1f5f9',
      svg:'<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="12" rx="2"/><path d="M2 20h20"/></svg>'
    };
  }
  return {
    key:'linux',label:'Linux',color:'#15803d',bg:'#dcfce7',
    svg:'<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="m7 10 3 2.5L7 15"/><path d="M13 15h4"/></svg>'
  };
}
function hostOsBadge(s,size){
  const os=hostOsMeta(s);
  const cls=size?'sftp-os-badge is-'+size:'sftp-os-badge';
  return `<span class="${cls}" style="color:${os.color};background:${os.bg}" title="${os.label}">${os.svg}</span>`;
}
const VPS_REFRESH_SVG='<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 12a9 9 0 0 1 15-6.7L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-15 6.7L3 16"/><path d="M3 21v-5h5"/></svg>';
function enhanceHostSelect(sel,opts={}){
  if(!sel||sel.dataset.hostEnhanced==='1')return sel?._hostPickerSync;
  sel.dataset.hostEnhanced='1';
  sel.hidden=true;
  sel.setAttribute('aria-hidden','true');
  const wrap=document.createElement('div');
  wrap.className='host-select-box'+(opts.className?' '+opts.className:'');
  const btn=document.createElement('button');
  btn.type='button';
  btn.className='host-picker-btn';
  btn.setAttribute('aria-haspopup','listbox');
  btn.setAttribute('aria-expanded','false');
  const menu=document.createElement('div');
  menu.className='host-picker-menu';
  menu.setAttribute('role','listbox');
  menu.hidden=true;
  sel.parentNode.insertBefore(wrap,sel.nextSibling);
  wrap.append(btn,menu);
  const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const resolveList=()=>{
    const byId=new Map((opts.hosts||[]).map(h=>[h.id,h]));
    return Array.from(sel.options).filter(o=>o.value).map(o=>byId.get(o.value)||window.vpsHostsById?.get(o.value)||{id:o.value,name:o.textContent});
  };
  const sync=()=>{
    const id=sel.value,opt=sel.selectedOptions?.[0];
    const m=id?(resolveList().find(x=>x.id===id)||{id,name:opt?.textContent||id}):null;
    if(!m){
      btn.innerHTML='<span class="cluster-dot"></span><span class="host-picker-name">'+esc(opts.placeholder||opt?.textContent||'—')+'</span><span class="host-picker-caret">▾</span>';
      return;
    }
    btn.innerHTML=hostOsBadge(m,'sm')+'<span class="host-picker-name">'+esc(m.name||opt?.textContent||id)+'</span><span class="host-picker-caret">▾</span>';
  };
  const close=()=>{menu.hidden=true;btn.setAttribute('aria-expanded','false');};
  const open=()=>{
    const items=resolveList();
    if(!items.length)return;
    let query='';
    const draw=()=>{
      const q=query.trim().toLowerCase();
      const shown=q?items.filter(m=>(m.name+' '+(m.host||'')+' '+(m.os||'')+' '+(m.user||'')).toLowerCase().includes(q)):items;
      let listEl=menu.querySelector('.host-picker-items');
      if(!listEl){
        menu.innerHTML=(items.length>5?'<input type="search" class="host-picker-search" placeholder="'+esc(typeof vt==='function'?vt('Tìm máy chủ…','Find server…'):'Find server…')+'">':'')+'<div class="host-picker-items"></div>';
        const searchEl=menu.querySelector('.host-picker-search');
        if(searchEl){searchEl.oninput=()=>{query=searchEl.value;draw();};setTimeout(()=>searchEl.focus(),0);}
        listEl=menu.querySelector('.host-picker-items');
      }
      listEl.innerHTML=shown.map(m=>{
        const os=hostOsMeta(m);
        const sub=[os.label,m.user&&m.host?(m.user+'@'+m.host):m.host].filter(Boolean).join(' · ');
        const active=m.id===sel.value?' is-active':'';
        return `<button type="button" class="host-picker-item${active}" role="option" aria-selected="${m.id===sel.value}" data-id="${esc(m.id)}">${hostOsBadge(m,'sm')}<span class="host-picker-item-meta"><strong>${esc(m.name)}</strong><small>${esc(sub)}</small></span></button>`;
      }).join('')||'<small style="padding:8px;color:var(--muted)">—</small>';
      for(const b of listEl.querySelectorAll('.host-picker-item')){
        b.onclick=()=>{
          const nextId=b.dataset.id;
          close();
          if(sel.value!==nextId){sel.value=nextId;sync();sel.dispatchEvent(new Event('change',{bubbles:true}));}
        };
      }
    };
    menu.innerHTML='';
    draw();
    menu.hidden=false;
    const anchor=wrap.getBoundingClientRect();
    const mw=menu.offsetWidth||320;
    menu.style.top=Math.min(anchor.bottom+6,window.innerHeight-120)+'px';
    menu.style.left=Math.max(12,Math.min(anchor.left,window.innerWidth-mw-12))+'px';
    menu.style.maxHeight=Math.max(160,window.innerHeight-anchor.bottom-18)+'px';
    btn.setAttribute('aria-expanded','true');
  };
  btn.onclick=e=>{e.stopPropagation();if(menu.hidden)open();else close();};
  document.addEventListener('click',e=>{if(!menu.hidden&&!wrap.contains(e.target))close();});
  document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!menu.hidden)close();});
  sel.addEventListener('change',sync);
  sel._hostPickerSync=sync;
  sync();
  return sync;
}
(function initUiZoom(){
  const key='zm-ui-zoom';
  const levels=['auto','90','100','110','125','140','150','175','200','300','350'];
  const autoPct=()=>{
    const w=window.innerWidth||0;
    if(w>=4400)return '350';
    if(w>=3840)return '300';
    if(w>=3000)return '200';
    if(w>=2400)return '175';
    if(w>=2200)return '125';
    return '100';
  };
  const apply=v=>{
    const pct=v==='auto'?autoPct():v;
    const z=(!pct||pct==='100')?'':String(Number(pct)/100);
    document.documentElement.style.zoom=z;
    if(z)document.documentElement.style.setProperty('--ui-zoom',z);
    else document.documentElement.style.removeProperty('--ui-zoom');
  };
  let saved='auto';
  try{const raw=localStorage.getItem(key);if(levels.includes(raw))saved=raw;}catch{}
  apply(saved);
  const actions=document.querySelector('.top-actions');
  if(!actions||document.getElementById('ui-zoom'))return;
  const sel=document.createElement('select');
  sel.id='ui-zoom';
  sel.className='language-picker ui-zoom-picker';
  sel.setAttribute('aria-label','Zoom');
  const autoLabel=(vpsEnglish?'Auto':'Tự động')+` (${autoPct()}%)`;
  sel.innerHTML=levels.map(v=>`<option value="${v}"${v===saved?' selected':''}>${v==='auto'?autoLabel:(v+'%')}</option>`).join('');
  const fitWidth=()=>{
    const txt=sel.selectedOptions?.[0]?.textContent||'100%';
    const ctx=document.createElement('canvas').getContext('2d');
    ctx.font=getComputedStyle(sel).font;
    sel.style.width=Math.ceil(ctx.measureText(txt).width+32)+'px';
  };
  sel.onchange=()=>{
    try{localStorage.setItem(key,sel.value);}catch{}
    apply(sel.value);
    fitWidth();
  };
  const previewBtn=document.getElementById('preview-mode');
  const langEl=document.getElementById('language');
  if(previewBtn&&previewBtn.parentElement===actions)previewBtn.insertAdjacentElement('afterend',sel);
  else if(langEl&&langEl.parentElement===actions)langEl.insertAdjacentElement('beforebegin',sel);
  else actions.prepend(sel);
  if(langEl&&langEl.parentElement===actions)sel.insertAdjacentElement('afterend',langEl);
  fitWidth();
  const syncLangLabels=()=>{
    const compact=window.innerWidth<=680||(window.matchMedia?.('(pointer: coarse)').matches&&window.innerWidth<=1024);
    if(langEl){
      for(const opt of langEl.options){
        if(opt.value==='vi')opt.textContent=compact?'VI':'Tiếng Việt';
        else if(opt.value==='en')opt.textContent=compact?'EN':'English';
      }
    }
    const mongoLink=document.getElementById('mongo');
    if(mongoLink)mongoLink.textContent=compact?'← Mongo':'← MongoDB Manager';
  };
  syncLangLabels();
  window.addEventListener('resize',syncLangLabels);
})();
