'use strict';
const $ = (q, root = document) => root.querySelector(q);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const paths = {
  eye:'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0',
  grid:'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',
  server:'M4 3h16v7H4z M4 14h16v7H4z M7 6h.01 M7 17h.01 M11 6h6 M11 17h6',
  cluster:'M9 3h6v5H9z M2 16h6v5H2z M16 16h6v5h-6z M12 8v4 M5 16v-4h14v4',
  users:'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2 M9 3a4 4 0 1 0 0 8 4 4 0 0 0 0-8 M20 21v-2a4 4 0 0 0-3-3.87 M16 3.13a4 4 0 0 1 0 7.75',
  backup:'M4 7h16v14H4z M3 3h18v4H3z M9 11h6 M12 14v4 M10 16l2 2 2-2',
  settings:'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z',
  replica:'M12 3a2 2 0 1 0 0 4 2 2 0 0 0 0-4 M5 17a2 2 0 1 0 0 4 2 2 0 0 0 0-4 M19 17a2 2 0 1 0 0 4 2 2 0 0 0 0-4 M12 7v4 M12 11l-7 6 M12 11l7 6',
  pulse:'M2 12h5l3-8 4 16 3-8h5',
  arrow:'M12 19V5 M5 12l7-7 7 7',
  clock:'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18 M12 7v5l3 2',
  plus:'M12 5v14 M5 12h14',
  refresh:'M20 7a9 9 0 0 0-15-1L2 9 M2 3v6h6 M4 17a9 9 0 0 0 15 1l3-3 M22 21v-6h-6',
  check:'M5 12l4 4L19 6',
  shield:'M12 2l8 4v6c0 5-8 10-8 10S4 17 4 12V6z M8 12l3 3 5-6',
  db:'M20 5c0 2-3.6 3-8 3S4 7 4 5s3.6-3 8-3 8 1 8 3 M4 5v14c0 2 3.6 3 8 3s8-1 8-3V5 M4 12c0 2 3.6 3 8 3s8-1 8-3',
  terminal:'M3 4h18v16H3z M6 8l3 3-3 3 M12 15h5',
  external:'M14 3h7v7 M21 3l-9 9 M10 3H3v18h18v-7',
  bolt:'M13 2L3 14h8l-1 8 11-13h-8z',
  book:'M12 5c-3-2-7-2-10-1v15c4-1 7-1 10 1 3-2 6-2 10-1V4c-3-1-7-1-10 1z M12 5v15',
  trash:'M3 6h18 M9 6V3h6v3 M5 6l1 15h12l1-15 M10 10v7 M14 10v7',
  copy:'M9 9h11v11H9z M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1',
  edit:'M12 20h9 M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z',
};
const icon = name => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${paths[name] || paths.grid}"/></svg>`;
const nav = [
  ['overview',uiText("Tổng quan"),'grid',uiText("QUẢN LÝ")],['clusters',uiText("Các cụm MongoDB"),'cluster'],['machines',uiText("Máy chủ"),'server'],['replica','Replica Set','replica'],['users',uiText("User & phân quyền"),'users'],
  ['backup','Backup & restore','backup',uiText("VẬN HÀNH")],['data',uiText("Dữ liệu"),'db'],['diagnostics',uiText("Chẩn đoán & nâng cấp"),'pulse'],['jobs',uiText("Lịch sử tác vụ"),'clock'],
  ['settings',uiText("Cài đặt"),'settings',uiText("HỆ THỐNG")],
  ['integrations',uiText("Google & Email"),'shield'],
];
let state = {profiles:[],machines:[],jobs:[]};
let demo = localStorage.getItem('mongo-manager-demo') === 'true';
let selected = localStorage.getItem('mongo-manager-profile') || '';
let currentRoute = 'overview', currentStatus = null, statusError = '', renderId = 0, pollTimer = null;
let topologyBusy=false, topologyChecked=0;
const statusCache = new Map();
const queryCache = new Map();
let actionContext = null, recordContext = null, previewPlan = null, jobId = null, backupItems = [], backupListedHost = null;
const demoProfiles = [{id:'demo-production',name:'Production',seeds:['203.0.113.10:27017','203.0.113.11:27017','203.0.113.12:27017'],replica_set:'rs0',username:'admin',auth_db:'admin',tls:false,has_password:true}];
const demoMachines = [10,11,12].map((n,i)=>({id:`demo-${n}`,name:`mongo-${String(i+1).padStart(2,'0')}`,mode:'ssh',host:`203.0.113.${n}`,port:22,user:'root',service:'mongod',identity:'',profile_id:'demo-production',mongo_endpoint:`203.0.113.${n}:27017`}));
const demoStatus = {connected:true,version:'9.0.4',fcv:'9.0',replica_set:'rs0',primary:'203.0.113.10:27017',voters:3,healthy_voters:3,majority:2,quorum:true,warnings:[],members:[
  {id:0,host:'203.0.113.10:27017',state:'PRIMARY',health:1,uptime:86400*12,lag:0,priority:1,votes:1},
  {id:1,host:'203.0.113.11:27017',state:'SECONDARY',health:1,uptime:86400*12,lag:0.2,priority:1,votes:1},
  {id:2,host:'203.0.113.12:27017',state:'SECONDARY',health:1,uptime:86400*12,lag:0.1,priority:1,votes:1}]};
const demoUserPasswords = new Map([['admin:admin','demo-admin-pass'],['app:app_service','demo-app-pass'],['admin:backup_agent','demo-backup-pass']]);
function demoSavedPassword(path){
  const q=new URLSearchParams((path||'').split('?')[1]||'');
  return demoUserPasswords.get(`${q.get('database')||''}:${q.get('username')||''}`)||'demo-password';
}
const demoJobs = [
 {id:'demo-backup',action:'backup',label:uiText("Backup toàn bộ replica set"),target:'Production',status:'succeeded',created_at:new Date(Date.now()-3600000).toISOString(),events:[{time:new Date().toISOString(),message:uiText("Bản backup minh họa đã hoàn tất.")}],result:{size:'2.4 GB',sha256:uiText("Dữ liệu minh họa")}},
 {id:'demo-health',action:'preflight',label:uiText("Kiểm tra môi trường"),target:'mongo-01',status:'succeeded',created_at:new Date(Date.now()-7200000).toISOString(),events:[],result:{os:'Ubuntu 26.04 LTS',architecture:'x86_64',service_state:'active'}},
 {id:'demo-add',action:'add_member',label:uiText("Thêm Secondary mongo-03"),target:'Production',status:'succeeded',created_at:new Date(Date.now()-86400000).toISOString(),events:[],result:{ready:true}}
];
const profiles = () => demo ? demoProfiles : state.profiles;
const machines = () => demo ? demoMachines : state.machines;
const jobs = () => {
  const cluster=profile(),all=demo?demoJobs:state.jobs;
  if(!cluster)return all.filter(j=>!j.profile_id);
  const names=new Set(machines().filter(m=>m.profile_id===cluster.id).map(m=>m.name));
  return all.filter(j=>j.profile_id?j.profile_id===cluster.id:
    j.target===cluster.name||j.target.endsWith(' → '+cluster.name)||names.has(j.target));
};
const profile = () => profiles().find(p=>p.id===selected) || profiles()[0];
const badge = (text, tone='') => `<span class="badge ${tone}">${esc(text)}</span>`;
const memberTones = new Map([
  ['PRIMARY','role-primary'], ['SECONDARY','role-secondary'], ['ARBITER','role-arbiter'],
  ['STARTUP','role-sync'], ['STARTUP2','role-sync'], ['RECOVERING','role-sync'],
  ['ROLLBACK','error'], ['DOWN','error'], ['REMOVED','error']
]);
const memberBadge = state => badge(state,memberTones.get(state)||'');
const actionColors = {
  'backup-preview':'info', 'member-edit':'info', 'machine-edit':'info', 'machine-hostname':'info', 'machine-inspect':'info', 'machine-cluster':'configure', preflight:'info',
  'prepared-node':'info', 'backup-repeat':'create', 'backup-new':'create', 'node-add':'create', 'machine-new':'create',
  'join-fresh':'create', 'machine-join':'create', 'add-member':'create', 'add-arbiter':'configure', 'mongo-arbiter':'configure', 'ssh-arbiter':'configure', 'write-concern':'configure',
  'step-down':'warning', restore:'warning', 'backup-delete':'remove',
  'member-remove':'remove', 'machine-delete':'remove', 'user-drop':'remove', 'database-drop':'remove',
  'record-delete':'remove', 'profile-delete':'remove', 'cluster-ssh-remove':'remove',
  'user-new':'create', 'machine-new':'create', 'profile-new':'create', 'cluster-ssh-add':'create', provision:'create',
  'profile-open':'info', 'profile-edit':'info', 'job-open':'info', logs:'info', diagnose:'info',
  refresh:'info', collections:'info', 'upgrade-check':'info', 'ubuntu-open':'warning', 'compatibility-refresh':'info', 'mongo-upgrade-open':'create', 'both-upgrade-open':'info',
  'member-ssh':'configure', 'ssh-bulk':'configure', 'user-password':'configure', service:'configure',
  'remember-user':'info', 'backup-schedule':'configure', 'backup-sync':'warning'
};
const button = (label, act, glyph='', tone='', attrs='') => `<button type="button" class="button ${tone}" ${actionColors[act]&&!tone.includes('vote-label')?'data-tone="'+actionColors[act]+'"':''} data-act="${act}" ${attrs}>${glyph?icon(glyph):''}${label}</button>`;
const formatDate = s => s ? new Date(s).toLocaleString(uiLanguage==='en'?'en-US':'vi-VN',{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'}) : '—';
const bytes = n => !Number.isFinite(n) ? '—' : n>=1024**3?`${(n/1024**3).toFixed(1)} GB`:n>=1024**2?`${(n/1024**2).toFixed(1)} MB`:`${(n/1024).toFixed(1)} KB`;
const statusNames = {queued:uiText("Đang chờ"),running:uiText("Đang chạy"),succeeded:uiText("Hoàn tất"),failed:uiText("Thất bại"),interrupted:uiText("Bị gián đoạn")};
const jobBadge = j => badge(statusNames[j.status]||j.status, j.status==='succeeded'?'success':j.status==='failed'||j.status==='interrupted'?'error':'warn');
let csrfToken='',currentAuth=null;
async function api(path, options={}) {
  if(demo&&path==='/releases')return {lts:{focal:'20.04',jammy:'22.04',noble:'24.04',resolute:'26.04'},supported:{'8.0':['focal','jammy','noble'],'7.0':['focal','jammy']}};
  const wsHeaders=window.zmWorkspaceHelper?window.zmWorkspaceHelper.headers():{};
  const response = await fetch('/api'+path,{...options,headers:{'X-MongoDB-Manager':'1','Content-Type':'application/json',...(csrfToken?{'X-CSRF-Token':csrfToken}:{}),...wsHeaders,...options.headers}});
  if(response.status===401&&path!=='/auth/login'){
    if(demo)return {};
    showLogin(uiText("Phiên đăng nhập đã hết hạn. Đăng nhập lại để tiếp tục."));
  }
  if(response.ok && response.headers.get("content-type")?.includes("application/x-ndjson"))return response.body;
  let data;
  try { data=await response.json(); }
  catch(error){
    if(!(error instanceof SyntaxError))throw error;
    const message=[502,503,504].includes(response.status)
      ?dataLabel('Máy chủ web tạm thời chưa nhận được phản hồi từ MongoDB Manager. Thử lại khi dịch vụ sẵn sàng.','The web server could not reach MongoDB Manager. Retry when the service is available.')
      :dataLabel('API trả về nội dung không hợp lệ. Kiểm tra đường dẫn /api trên máy chủ web.','Invalid API response. Check the web server route for /api.');
    throw Object.assign(new Error(message+' (HTTP '+response.status+')'),{invalidResponse:true,status:response.status});
  }
  if(!response.ok){
    const message=typeof data.detail==='string'?data.detail:Array.isArray(data.detail)?data.detail.map(x=>x.msg).join('; '):uiText("Yêu cầu thất bại.");
    const error=new Error(message);
    if(response.status===409){
      error.activeJob=response.headers.get('X-Active-Job');
      error.busy=!!error.activeJob||/^(Đang có tác vụ chạy|Chờ tác vụ)/.test(message);
    }
    throw error;
  }
  const verb=(options.method||'GET').toUpperCase();
  if(verb!=='GET'&&!path.startsWith('/auth/')&&path!=='/plans'&&path!=='/machines/connection-test'&&!/^\/profiles\/[^/]+\/documents$/.test(path)){statusCache.clear();queryCache.clear();window.zmUiCache?.del('mongo:');}
  return data;
}
function toast(message,error=false){
  const dialog=$('#modal');
  const el=document.createElement('div');
  el.className='toast'+(error?' error':'');
  el.textContent=message;
  if(dialog.open){
    dialog.querySelector('.modal-toast')?.remove();
    el.classList.add('modal-toast');
    el.setAttribute('role',error?'alert':'status');
    $('#modal-content').append(el);
    if(el.showPopover){
      el.popover='manual';
      el.showPopover();
    }
  }else $('#toasts').append(el);
  setTimeout(()=>el.remove(),error?5500:2500);
}
function errorBox(message){return `<div class="callout error">${esc(message)}</div>`;}
function empty(title,message,action='profile-new',label=uiText("Kết nối cụm MongoDB"),glyph='cluster'){return `<div class="empty"><span class="empty-icon">${icon(glyph)}</span><h2>${title}</h2><p>${message}</p>${action?button(label,action,'plus','primary'):''}</div>`;}
const MONGO_NAV_STACK_KEY='mongo-nav-stack';
let _mongoNavigatingBack=false,_mongoResetNavStack=false;
const mongoNavStack=(()=>{
  try{
    const raw=JSON.parse(sessionStorage.getItem(MONGO_NAV_STACK_KEY)||'[]');
    return Array.isArray(raw)?raw.filter(x=>x&&typeof x.key==='string'&&typeof x.hash==='string').slice(-40):[];
  }catch{return [];}
})();
function saveMongoNavStack(){try{sessionStorage.setItem(MONGO_NAV_STACK_KEY,JSON.stringify(mongoNavStack.slice(-40)));}catch{}}
function mongoRouteFromHash(hashStr){
  const sec=String(hashStr||'').replace(/^#/,'').split('?')[0];
  return (nav.some(n=>n[0]===sec)||sec==='upgrade'||sec==='accounts')?sec:'overview';
}
function mongoNavEntryForHash(hashStr,profileId=''){
  const sec=mongoRouteFromHash(hashStr);
  const query=(String(hashStr||'').split('?')[1]||'');
  const normalizedHash=query?`#${sec}?${query}`:`#${sec}`;
  return {key:`#${sec}`,hash:normalizedHash,profile:String(profileId||'')};
}
function recordMongoNav(hashStr,profileId){
  const cur=mongoNavEntryForHash(hashStr,profileId);
  const last=mongoNavStack[mongoNavStack.length-1];
  if(!last||last.key!==cur.key||last.profile!==cur.profile){
    mongoNavStack.push(cur);
    if(mongoNavStack.length>40)mongoNavStack.splice(0,mongoNavStack.length-40);
  }else{
    last.hash=cur.hash;
  }
  saveMongoNavStack();
}
function mongoNavEntryLabel(entry){
  const sec=mongoRouteFromHash(entry?.hash);
  const base=nav.find(n=>n[0]===sec)?.[1]||(sec==='upgrade'?uiText('Phiên bản & nâng cấp'):sec==='accounts'?uiText('Người dùng'):uiText('Tổng quan'));
  const curPid=profile()?.id||selected||'';
  if(entry?.profile&&entry.profile!==curPid){
    const p=profiles().find(x=>x.id===entry.profile);
    if(p?.name)return `${base} · ${p.name}`;
  }
  return base;
}
function mongoBackMeta(){
  if(currentRoute==='data'&&typeof currentExplorerPosition==='function'&&currentExplorerPosition()){
    return {hidden:false,label:dataLabel('Quay lại: ','Back: ')+uiText('Dữ liệu')};
  }
  if(mongoNavStack.length>1){
    return {hidden:false,label:dataLabel('Quay lại: ','Back: ')+mongoNavEntryLabel(mongoNavStack[mongoNavStack.length-2])};
  }
  return {hidden:true,label:uiText('Quay lại')};
}
function syncMongoPageBackBtn(){
  const btn=$('#page-back');
  if(!btn)return;
  const meta=mongoBackMeta();
  btn.hidden=meta.hidden;
  btn.title=meta.label;
  btn.setAttribute('aria-label',meta.label);
}
async function goMongoBack(){
  document.body.classList.remove('nav-open');syncSidebarToggle();
  if(currentRoute==='data'&&typeof currentExplorerPosition==='function'&&currentExplorerPosition()){
    history.replaceState({...history.state,dataExplorer:null},'');
    await render();
    return;
  }
  if(mongoNavStack.length>1){
    mongoNavStack.pop();
    const prev=mongoNavStack[mongoNavStack.length-1];
    saveMongoNavStack();
    _mongoNavigatingBack=true;
    if(prev.profile&&profiles().some(p=>p.id===prev.profile)&&selected!==prev.profile){
      backupItems=[];backupListedHost=null;jobId=null;pendingJoin=false;pendingJoinOptions={};
      selected=prev.profile;
      if(!demo)localStorage.setItem('mongo-manager-profile',selected);
      currentStatus=null;statusError='';
    }
    const targetHash=prev.hash||'#overview';
    const curHash=location.hash||('#'+currentRoute);
    if(targetHash!==curHash){
      location.hash=targetHash;
    }else{
      history.replaceState(null,'',targetHash);
      await render();
    }
  }
}
function resetMongoTopNavClick(href){
  _mongoResetNavStack=true;
  if(href==='#data'&&history.state?.dataExplorer){
    history.replaceState({...history.state,dataExplorer:null},'');
  }
  const curHash=location.hash||('#'+currentRoute);
  if(href&&(href===curHash||href==='#'+currentRoute)){
    _mongoResetNavStack=false;
    mongoNavStack.length=0;
    recordMongoNav(href,profile()?.id||selected||'');
    if(href==='#data')render();
    else syncMongoPageBackBtn();
  }
}
function heading(title,desc,actions=''){const meta=mongoBackMeta();const backIcon='<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19 12H5"/><path d="m12 19-7-7 7-7"/></svg>';return `<div class="page-heading"><div class="page-heading-title"><button type="button" id="page-back" class="page-back-btn" data-act="page-back"${meta.hidden?' hidden':''} aria-label="${esc(meta.label)}" title="${esc(meta.label)}">${backIcon}</button><div><h2>${title}</h2><p>${desc}</p></div></div><div class="actions">${actions}</div></div>`;}
function panel(title,body,subtitle='',actions=''){return `<section class="panel"><div class="panel-head"><div><h2>${title}</h2>${subtitle?`<p>${subtitle}</p>`:''}</div>${actions}</div>${body}</section>`;}
function metric(label,value,note,glyph,good=false,route){return `<${route?'a href="#'+route+'"':'article'} class="metric"><div class="metric-head">${label}<span class="metric-icon">${icon(glyph)}</span></div><div class="metric-value">${value}</div><div class="metric-note ${good?'good':''}">${good?'<span class="dot green"></span>':''}${note}</div></${route?'a':'article'}>`;}
function table(headers,rows){return `<div class="table-wrap"><table><thead><tr>${headers.map(h=>`<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table></div>`;}
const narrowSidebar=matchMedia('(max-width:680px)');
document.body.classList.toggle('sidebar-hidden',localStorage.getItem('mongo-sidebar-hidden')==='1');
function syncSidebarToggle(){
  const open=narrowSidebar.matches?document.body.classList.contains('nav-open'):!document.body.classList.contains('sidebar-hidden');
  for(const toggle of document.querySelectorAll('[data-act="sidebar"]')){
    toggle.textContent=open?'«':(!narrowSidebar.matches||toggle.classList.contains('panel-bottom-toggle'))?'»':'☰';
    toggle.setAttribute('aria-expanded',String(open));
    toggle.title=toggle.ariaLabel=open?uiText("Thu gọn menu"):uiText("Mở menu");
  }
}
narrowSidebar.addEventListener('change',syncSidebarToggle);
function updateChrome(){
  $('#navigation').innerHTML=nav.filter(([id])=>id!=='integrations'||currentAuth?.role==='admin').map(([id,title,glyph,group])=>`${group?`<div class="nav-label">${group}</div>`:''}<a class="nav-link ${currentRoute===id?'active':''}" href="#${id}" aria-label="${esc(title)}" title="${esc(title)}">${icon(glyph)}<span>${title}</span>${id==='jobs'&&jobs().some(j=>j.status==='running')?'<span class="nav-count">LIVE</span>':''}</a>`).join('');
  $('#profile-select').innerHTML=profiles().length?profiles().map(p=>`<option value="${esc(p.id)}" ${profile()?.id===p.id?'selected':''}>${esc(p.name)}</option>`).join(''):("<option>"+uiText("Chưa có cụm")+"</option>");
  $('#breadcrumb').textContent=currentRoute==='accounts'?uiText('Người dùng'):(nav.find(n=>n[0]===currentRoute)?.[1]||uiText("Tổng quan"));
  const demoBtn=$('#demo-toggle');
  const demoLabel=demo?uiText("Đang xem thử"):uiText("Xem thử giao diện");
  const demoSvg=demo
    ?`<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94"/><path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19"/><path d="M14.12 14.12a3 3 0 1 1-4.24-4.24"/><line x1="2" y1="2" x2="22" y2="22"/></svg>`
    :`<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/></svg>`;
  demoBtn.innerHTML=`${demoSvg}<span class="demo-label">${esc(demoLabel)}</span>`;
  demoBtn.title=demoLabel;
  demoBtn.setAttribute('aria-label',demoLabel);
  demoBtn.setAttribute('aria-pressed',String(demo));
  $('#demo-banner').hidden=!demo;
  $('#footer-time').textContent=demo?uiText("Chế độ minh họa"):'127.0.0.1 · Local workspace';
}
async function refreshState(){if(!demo){state=await api('/state');window.zmUiCache?.set('mongo:state',state);}updateChrome();}
function nextMachineName(profileId, reserved=[]){
  const used=new Set([...machines().filter(m=>m.profile_id===profileId).map(m=>m.name),...reserved]);
  for(let n=1;;n++){
    const name='mongo-'+String(n).padStart(2,'0');
    if(!used.has(name))return name;
  }
}
function unlinkedVpsName(endpoint){
  const matches=machines().filter(m=>!m.profile_id&&m.mode==='ssh'&&m.mongo_endpoint===endpoint);
  return matches.length===1?matches[0].name:'';
}
function memberLabel(member, fallback){
  const key=JSON.stringify(['mongo-manager-member',demo,profile()?.id,member.id,member.host]);
  const cluster=profile();
  const saved=machines().find(m=>m.profile_id===cluster?.id&&m.mongo_endpoint===member.host);
  const vpsName=saved?.name||unlinkedVpsName(member.host);
  if(vpsName)fallback=vpsName;
  else if(cluster?.member_hostnames?.[member.host])fallback=cluster.member_hostnames[member.host];
  else if(cluster){
    const reserved=[];
    for(const endpoint of new Set([...cluster.seeds,member.host])){
      if(machines().some(m=>m.profile_id===cluster.id&&m.mongo_endpoint===endpoint))continue;
      const name=nextMachineName(cluster.id,reserved);
      if(endpoint===member.host){fallback=name;break;}
      reserved.push(name);
    }
  }
  const name=saved?.name||localStorage.getItem(key)||fallback;
  return `<button type="button" class="member-label" data-machine-id="${esc(saved?.id)}" data-member-key="${esc(key)}" data-fallback="${esc(fallback)}" title="${uiText("Nhấp đúp để đổi tên member")}">${esc(name)}</button>`;
}
function renameMember(event){
  const label=event.target.closest('.member-label');
  if(!label)return;
  const input=document.createElement('input');
  input.className='member-name-input';
  input.setAttribute('aria-label',uiText("Tên hiển thị của member"));
  input.maxLength=80;
  input.value=label.textContent;
  label.replaceWith(input);
  input.focus();
  input.select();
  async function finish(save,restoreFocus){
    if(!input.isConnected)return;
    const key=label.dataset.memberKey;
    const name=input.value.trim();
    input.removeEventListener('blur',onBlur);
    input.disabled=true;
    try{
      if(save && name!==label.textContent){
        const machine=machines().find(m=>m.id===label.dataset.machineId);
        if(machine){
          if(name){
            if(!demo)await api('/profiles/'+machine.profile_id+'/machines/'+machine.id+'/name',{method:'PATCH',body:JSON.stringify({name})});
            machine.name=name;
            machine.auto_name=false;
          }
          localStorage.removeItem(key);
        }else if(name)localStorage.setItem(key,name);
        else localStorage.removeItem(key);
        input.replaceWith(label);
        for(const item of document.querySelectorAll('.member-label')){
          if(item.dataset.memberKey===key)item.textContent=machine?.name||name||item.dataset.fallback;
        }
      }
    }catch(error){toast(error.message,true);}
    if(input.isConnected)input.replaceWith(label);
    if(restoreFocus)label.focus();
  }
  const onBlur=()=>finish(true,false);
  input.addEventListener('blur',onBlur);
  input.addEventListener('keydown',e=>{
    if(e.isComposing||!['Enter','Escape'].includes(e.key))return;
    e.preventDefault();
    e.stopPropagation();
    finish(e.key==='Enter',true);
  });
}
document.addEventListener('dblclick',renameMember);
document.addEventListener('keydown',event=>{
  if(event.key==='Enter' && event.target.matches('.member-label')){
    event.preventDefault();
    renameMember(event);
  }
});
function nodeLink(member){
  const href='#machines?'+new URLSearchParams({member:member.host});
  return `<a class="node-link" href="${esc(href)}" aria-label="${uiText("Quản lý VPS")} ${esc(member.host)}"></a>`;
}
let nodeClickTimer;
document.addEventListener('click',event=>{
  const name=event.target.closest('.topology .member-label');
  if(!name)return;
  clearTimeout(nodeClickTimer);
  if(event.detail===1){
    const link=name.closest('.topo-main,.topo-child').querySelector('.node-link');
    nodeClickTimer=setTimeout(()=>{if(name.isConnected)link.click();},450);
  }
});
function topology(s){
  const primary=s?.members.find(m=>m.state==='PRIMARY');
  const others=s?.members.filter(m=>m!==primary)||[];
  if(!primary)return `<div class="topology">${empty(uiText("Chưa có topology"),uiText("Kết nối cụm để xem các thành viên."),'','')}</div>`;
  return `<div class="topology"><div class="topology-tree"><div class="topo-main">${nodeLink(primary)}<span class="node-icon">${icon('db')}</span><div class="node-name">${memberLabel(primary,demo?'mongo-01':'Primary')}</div>${memberBadge('PRIMARY')}<div class="node-address">${esc(primary.host)}</div></div>${others.length?`<div class="branches${others.length>4?' many-members':''}">${others.map((m,i)=>`<div class="topo-child">${nodeLink(m)}<div class="node-name">${memberLabel(m,demo?`mongo-0${i+2}`:`Member ${m.id}`)}</div>${memberBadge(m.state)}<div class="node-address">${esc(m.host)}</div></div>`).join('')}</div>`:("<div class=\"topology-empty\">"+uiText("Thêm secondary để tạo bản sao dữ liệu.")+"</div>")}</div></div><div class="panel-foot"><span class="legend"><span class="dot green"></span> ${s.members.filter(m=>m.health).length} ${uiText("member đang hoạt động")}</span><span>${esc(s.replica_set)}</span></div>`;
}
function replicaMemberActions(member){
  const hostAttrs=`data-host="${esc(member.host)}"`;
  const election=member.votes!=null&&['PRIMARY','SECONDARY'].includes(member.state)
    ?button(dataLabel('Votes / Ưu tiên','Votes / Priority'),'member-edit','settings','small',hostAttrs):'';
  const remove=member.state==='PRIMARY'?'':button(uiText('Gỡ'),'member-remove','trash','small danger',hostAttrs);
  const role=member.state==='ARBITER'?'SECONDARY':member.state==='SECONDARY'?'ARBITER':'';
  const roleTone=role==='SECONDARY'?'info':'configure';
  const convert=role?button(dataLabel('Chuyển sang ','Convert to ')+role,'member-convert','refresh','small',hostAttrs+` data-role="${role}" data-tone="${roleTone}"`):'';
  return `<div class="actions">${election}${convert}${remove}</div>`;
}
function memberTable(s,full=false){
  if(!s?.members.length)return empty(uiText("Chưa đọc được thành viên"),uiText("Kiểm tra kết nối và quyền xem replica set."),'','');
  return table([uiText("THÀNH VIÊN"),uiText("VAI TRÒ"),uiText("TRẠNG THÁI"),uiText("ĐỘ TRỄ"),'VOTES / PRIORITY',full?uiText("THAO TÁC"):'UPTIME'],s.members.map((m,i)=>`<tr data-node="${esc(m.host)}" tabindex="-1"><td><div class="host-cell"><span class="server-icon">${icon('server')}</span><div><strong>${memberLabel(m,demo?`mongo-0${i+1}`:`Member ${m.id}`)}</strong><small class="mongo-address"><a href="#machines?member=${encodeURIComponent(m.host)}">${esc(m.host)}</a></small></div></div></td><td>${memberBadge(m.state)}</td><td><span class="legend"><span class="dot ${m.health?'green':''}"></span>${m.health?'Healthy':uiText("Không reachable")}</span></td><td class="mono">${m.lag==null?'—':`${m.lag} s`}</td><td class="mono">${m.votes} / ${m.priority}</td><td>${full?replicaMemberActions(m):`${Math.floor(m.uptime/86400)} ${uiText("ngày")}`}</td></tr>`));
}
function overview(){
  const p=profile(),s=currentStatus;
  let html=heading(uiText("Tổng quan cụm"),uiText("Theo dõi hệ thống và quản lý MongoDB của bạn."),button(uiText("Làm mới"),'refresh','refresh')+button(uiText("Thêm node"),'node-add','plus','primary'));
  if(!p){
    html+=`<div class="welcome"><div><div class="eyebrow">${uiText("CHÀO MỪNG ĐẾN WORKSPACE")}</div><h2>${uiText("Một nơi để quản lý")}<br>${uiText("mọi node MongoDB.")}</h2><p>${uiText("Kết nối cụm đang chạy hoặc cài MongoDB trên VPS mới. Bắt đầu từ một node và mở rộng khi bạn cần.")}</p><div class="actions">${button(uiText("Kết nối cụm"),'profile-new','plus','primary')}${button(uiText("Cài đặt VPS mới"),'provision','server')}</div></div><div class="welcome-art">${icon('cluster')}</div></div>`;
    html+=`<div class="metrics">${metric(uiText("Cụm đã kết nối"),'0',uiText("Thêm hồ sơ để bắt đầu"),'cluster',false,'clusters')}${metric(uiText("Máy chủ"),String(machines().length),uiText("Local hoặc SSH"),'server',false,'machines')}${metric(uiText("Tác vụ"),String(jobs().length),uiText("Lịch sử được lưu trên máy này"),'clock',false,'jobs')}${metric(uiText("Phiên bản hỗ trợ"),'8 / 9','Ubuntu 22.04 · 24.04 · 26.04','db',false,'upgrade')}</div>`;
    html+=quickActions();
    html+=`<div class="callout neutral" style="">${uiText("Chưa có kết nối thật. Bạn có thể chọn “Xem thử giao diện” ở góc trên để khám phá với dữ liệu minh họa.")}</div>`;
    return html;
  }
  if(statusError)html+=errorBox(statusError);
  const healthy=s?.members.filter(m=>m.health===1).length||0;
  const lags=s?.members.filter(m=>m.state==='SECONDARY').map(m=>m.lag).filter(v=>v!=null)||[];
  const backup=jobs().find(j=>j.action==='backup'&&j.status==='succeeded');
  html+=`<div class="metrics">${metric(uiText("Trạng thái cụm"),s?.connected?uiText("Đã kết nối"):uiText("Chưa rõ"),s?.quorum?uiText("Đủ số phiếu cho majority"):uiText("Chưa xác minh quorum"),'pulse',!!s?.quorum,'diagnostics')}${metric(uiText("Thành viên"),`${s?.members.length??'—'} <small>nodes</small>`,`${healthy} healthy · ${Math.max(0,(s?.members.length||0)-healthy)} ${uiText("cần kiểm tra")}`,'server',!!healthy,'machines')}${metric('Replication lag',lags.length?`${Math.max(...lags)} <small>${uiText("giây")}</small>`:'—',lags.length?uiText("Độ trễ lớn nhất trên secondary"):uiText("Chưa có dữ liệu secondary"),'clock',lags.length>0,'replica')}${metric(uiText("Backup gần nhất"),backup?formatDate(backup.created_at).split(' ')[0]:'—',backup?uiText("Tác vụ backup đã hoàn tất"):uiText("Chưa ghi nhận backup"),'backup',!!backup,'backup')}</div>`;
  html+=`<div class="layout-two">${panel(`<a href="#replica">${uiText("Sơ đồ replica set")}</a>`,topology(s),uiText("Cấu trúc và vai trò của các thành viên"),badge(s?.replica_set||p.replica_set,'dark'))}${panel(`<a href="#diagnostics">${uiText("Sức khỏe hệ thống")}</a>`,`<div class="health-list"><a class="health-row" href="#upgrade"><span>MongoDB Community</span><strong>${esc(s?.version||'—')}</strong></a><a class="health-row" href="#upgrade"><span>Feature Compatibility</span><strong>${esc(s?.fcv||'—')}</strong></a><a class="health-row" href="#replica"><span>${uiText("Phiếu đang hoạt động")}</span><strong>${s?.healthy_voters??'—'} / ${s?.voters??'—'}</strong></a><a class="health-row" href="#settings"><span>${uiText("Xác thực")}</span><strong>${p.username?'Username / password':uiText("Không có user")}</strong></a><a class="health-row" href="#settings"><span>${uiText("Mã hóa TLS")}</span><strong>${p.tls?uiText("Đã bật"):uiText("Tắt")}</strong></a></div><div class="health-summary">${icon('shield')}<span>${s?.warnings?.length?esc(s.warnings[0]):s?.connected?(demo?uiText("Thông số minh họa để xem trước giao diện."):uiText("Các thông số được đọc trực tiếp từ MongoDB.")):uiText("Kết nối MongoDB để kiểm tra trạng thái.")}</span></div>`,(uiText("Tự cập nhật mỗi 10 giây ·")+" ")+(s?.checked_at?formatDate(s.checked_at):uiText("Chưa có kiểm tra thật")))}</div>`;
  html+=panel(`<a href="#replica">${uiText("Thành viên trong cụm")}</a>`,memberTable(s),uiText("Danh sách các node đã tham gia replica set"),`<a class="text-button" href="#replica">${uiText("Quản lý thành viên →")}</a>`);
  html+=quickActions();
  if(jobs().length)html+=panel(`<a href="#jobs">${uiText("Hoạt động gần đây")}</a>`,activityList(jobs().slice(0,3)),'',`<a class="text-button" href="#jobs">${uiText("Xem tất cả →")}</a>`);
  return html;
}
function quickActions(){if(profile())return `<div class="section-title"><h2>${uiText("Thao tác trong cụm")}</h2></div><div class="button-row cluster-actions">${button(uiText("Thêm Secondary"),'node-add','plus')}${button(uiText("Tạo backup"),'backup-new','backup')}${button(uiText("Kiểm tra kết nối"),'diagnose','pulse')}${button(uiText("Nhật ký VPS"),'logs','terminal')}</div>`;return `<div class="section-title"><h2>${uiText("Thao tác nhanh")}</h2><span class="page-number">WORKSPACE TOOLS</span></div><div class="quick-grid"><button class="quick-card" data-act="provision"><span class="quick-icon">${icon('server')}</span><span><strong>${uiText("Cài đặt MongoDB")}</strong><small>${uiText("Chuẩn bị VPS và tạo replica set")}</small></span><span class="quick-arrow">↗</span></button><button class="quick-card" data-act="backup-new"><span class="quick-icon">${icon('backup')}</span><span><strong>${uiText("Tạo bản backup")}</strong><small>${uiText("Lưu lại dữ liệu của cụm")}</small></span><span class="quick-arrow">↗</span></button><button class="quick-card" data-act="diagnose"><span class="quick-icon">${icon('pulse')}</span><span><strong>${uiText("Kiểm tra kết nối")}</strong><small>${uiText("Chẩn đoán các node từ máy quản trị")}</small></span><span class="quick-arrow">↗</span></button></div><div class="section-title"></div>`;}
function activityList(list){return `<div class="activity">${list.map(j=>`<div class="activity-row"><span class="activity-icon">${icon(j.status==='succeeded'?'check':'clock')}</span><div class="activity-text"><button class="text-button" data-act="job-open" data-id="${esc(j.id)}">${esc(j.label)}</button><small>${esc(j.target)}</small></div><span class="activity-time">${formatDate(j.created_at)}</span>${jobBadge(j)}</div>`).join('')}</div>`;}
function clustersPage(){
 return heading(uiText("Các cụm MongoDB"),uiText("Thêm, sửa kết nối hoặc xóa hồ sơ cụm khỏi ứng dụng."),button(uiText("SSH cho tất cả các cụm"),'ssh-bulk','edit')+button(uiText("Thêm cụm"),'profile-new','plus','primary'))+onboardingCards()+panel(uiText("Danh sách cụm"),profiles().length?table([uiText("TÊN CỤM"),'REPLICA SET','SEED / MEMBER',uiText("THAO TÁC")],profiles().map(p=>`<tr><td><strong>${esc(p.name)}</strong></td><td>${esc(p.replica_set||'Standalone')}</td><td class="mono">${p.seeds.map(esc).join('<br>')}</td><td><div class="actions">${button(uiText("Mở"),'profile-open','external','small',`data-id="${esc(p.id)}"`)}${button(uiText("Sửa"),'profile-edit','edit','small',`data-id="${esc(p.id)}"`)}${button(uiText("Xóa"),'profile-delete','trash','small danger',`data-id="${esc(p.id)}"`)}</div></td></tr>`)):empty(uiText("Chưa có cụm"),uiText("Bấm Thêm cụm rồi nhập seed và tài khoản MongoDB.")))+`<div class="callout neutral">${uiText("Xóa hồ sơ chỉ bỏ kết nối khỏi ứng dụng. Dữ liệu, user MongoDB và replica set trên VPS vẫn giữ nguyên.")}</div>`;
}
const hostnameBatches=new Set();
function workspaceSSHHosts(){return machines().filter(m=>m.mode==='ssh'&&(m.profile_id||'')===(profile()?.id||''));}
let mongoServerPage=1,mongoServerPageSize=Number(sessionStorage.getItem('mongo-srv-ps')||25),mongoServerQuery='';
function machinePage(){
 let html=heading(uiText("Máy chủ"),uiText("Quản lý kết nối SSH, cài đặt và dịch vụ trên từng máy."),button(uiText("Copy IP VPS"),'machine-copy-ips','copy')+button('+ '+uiText("Thêm từ Seed list"),'machine-seed-bulk','')+button('+ '+uiText("Thêm máy chủ"),'machine-new',''));
 if(!profile())html+=onboardingCards();
 const linked=machines().filter(m=>!profile()||m.profile_id===profile().id||!m.profile_id);
 const members=profile()?(currentStatus?.members||profile().seeds.map(host=>({host}))):[];
 const memberByHost=new Map(members.map(member=>[member.host,member]));
 const findMember=m=>memberByHost.get(m.mongo_endpoint)||memberByHost.get((m.mongo_endpoint||m.host)+':27017')||memberByHost.get(m.host+':27017');
 const memberRank=m=>{const st=findMember(m)?.state;return st==='PRIMARY'?0:st?1:m.profile_id?2:3;};
 const byHost=(a,b)=>String(a.name||a.host||a.mongo_endpoint||'').localeCompare(String(b.name||b.host||b.mongo_endpoint||''),undefined,{numeric:true,sensitivity:'base'});
 linked.sort((a,b)=>(memberRank(a)-memberRank(b))||byHost(a,b));
 const q=mongoServerQuery.toLowerCase().trim();
 const filteredLinked=q?linked.filter(m=>(m.name+' '+(m.host||'')+' '+(m.user||'')+' '+(m.mongo_endpoint||'')+' '+(profiles().find(p=>p.id===m.profile_id)?.name||'')).toLowerCase().includes(q)):linked;
 const totalPages=Math.max(1,Math.ceil(filteredLinked.length/mongoServerPageSize));
 if(mongoServerPage>totalPages)mongoServerPage=totalPages;
 const start=(mongoServerPage-1)*mongoServerPageSize;
 const pageItems=filteredLinked.slice(start,start+mongoServerPageSize);
 const rows=pageItems.map((m,index)=>{
   const member=findMember(m);
   const clusterName=profiles().find(p=>p.id===m.profile_id)?.name||'';
   return `<tr data-node="${esc(m.mongo_endpoint)}" tabindex="-1"><td class="row-number">${start+index+1}</td><td><div class="host-cell">${hostOsBadge(m)}<div><strong>${member?.id!=null?memberLabel(member,m.name):esc(m.name)}</strong>${m.mongo_endpoint?`<small class="mongo-address">${esc(m.mongo_endpoint)}</small>`:''}${member?.state?memberBadge(member.state):''}</div></div></td><td>${badge(m.mode==='ssh'?'SSH':'LOCAL','dark')} ${m.mode==='ssh'?`<span class="mono ssh-address">${esc(m.user)}@${esc(m.host.includes(':')?'['+m.host+']':m.host)}:${esc(m.port)}</span>`:''}</td><td class="mono">${esc(m.service)}<div><button type="button" class="cluster-link-btn${m.profile_id?' linked':''}" data-act="machine-cluster-one" data-id="${esc(m.id)}" title="${esc(dataLabel('Bấm để gán hoặc bỏ gán cụm','Click to assign or unlink cluster'))}">${esc(clusterName||dataLabel('Chưa gán','Unlinked'))}</button></div></td><td><div class="actions srv-actions">${!member&&profile()&&currentStatus&&m.mode==='ssh'?button(dataLabel('Thêm node','Add node'),'machine-join','plus','small',`data-id="${esc(m.id)}" title="${esc(dataLabel('Thêm máy chủ vào cụm (Secondary / Arbiter)','Add server to cluster (Secondary / Arbiter)'))}"`):''}${button(dataLabel('Kiểm tra','Inspect'),'machine-inspect','pulse','small',`data-id="${esc(m.id)}" title="${esc(dataLabel('Kiểm tra môi trường & xem nhật ký dịch vụ','Check environment & view service logs'))}"`)}${button(uiText("Dịch vụ"),'service','settings','small',`data-id="${esc(m.id)}"`)}<span class="srv-act-sep" aria-hidden="true"></span>${button('','machine-edit','edit','small srv-icon-btn',`data-id="${esc(m.id)}" title="${esc(uiText("Sửa"))}" aria-label="${esc(uiText("Sửa"))}"`)}${button('','machine-delete','trash','small danger srv-icon-btn',`data-id="${esc(m.id)}" title="${esc(uiText("Xoá"))}" aria-label="${esc(uiText("Xoá"))}"`)}</div></td></tr>`;
 });
 const discovered=[];
 const sortedMembers=[...members].sort((a,b)=>((a.state==='PRIMARY'?0:1)-(b.state==='PRIMARY'?0:1))||String(profile()?.member_hostnames?.[a.host]||a.host||'').localeCompare(String(profile()?.member_hostnames?.[b.host]||b.host||''),undefined,{numeric:true,sensitivity:'base'}));
 for(const member of sortedMembers){
   if(linked.some(m=>m.mongo_endpoint===member.host))continue;
   const label=member.id!=null?memberLabel(member,'Member '+member.id):esc(profile()?.member_hostnames?.[member.host]||member.host);
   const removeBtn=member.state==='PRIMARY'?'':button(uiText("Gỡ"),'member-remove','trash','small danger',`data-host="${esc(member.host)}"`);
   discovered.push(`<tr data-node="${esc(member.host)}" tabindex="-1"><td class="row-number">${discovered.length+1}</td><td><strong>${label}</strong><small class="mongo-address">${esc(member.host)}</small>${member.state?memberBadge(member.state):''}</td><td>${uiText("Chưa cấu hình SSH")}</td><td>—</td><td><div class="actions">${button(uiText("Cấu hình SSH"),'member-ssh','','small',`data-host="${esc(member.host)}"`)}${removeBtn}</div></td></tr>`);
 }
 const headers=[uiText("STT"),uiText("MÁY CHỦ"),uiText("KẾT NỐI"),'SERVICE',uiText("THAO TÁC")];
 const fetching=hostnameBatches.has(profile()?.id||'');
 const hostnameAction=workspaceSSHHosts().length?button(fetching?dataLabel('Đang lấy tên…','Reading hostnames…'):dataLabel('Lấy tên từ VPS','Get VPS hostnames'),'machine-hostname','refresh','small',fetching?'disabled':''):'';
 const clusterAction=linked.length?button(dataLabel('Gán cụm','Assign cluster'),'machine-cluster','cluster','small'):'';
 const searchAction=linked.length?`<input class="search-box" type="search" id="find-mongo-server" value="${esc(mongoServerQuery)}" placeholder="${esc(dataLabel('Tìm máy chủ, IP…','Find server, IP…'))}">`:'';
 const pagerHtml=filteredLinked.length?`<div class="panel-foot" id="mongo-srv-pager"><div class="actions"><label style="font-size:11px;display:inline-flex;align-items:center;gap:6px">${esc(dataLabel('Hiển thị','Show'))} <select id="mongo-srv-ps" style="padding:3px 6px;border:1px solid var(--line);border-radius:6px">${[25,50,100].map(n=>`<option value="${n}"${mongoServerPageSize===n?' selected':''}>${n}</option>`).join('')}</select></label><span>${esc(dataLabel('Trang ','Page '))}${mongoServerPage}/${totalPages} (${filteredLinked.length} ${esc(dataLabel('máy','servers'))})</span></div><div class="actions"><button type="button" class="button small" data-act="mongo-srv-prev" ${mongoServerPage<=1?'disabled':''}>‹ ${esc(dataLabel('Trước','Prev'))}</button><button type="button" class="button small" data-act="mongo-srv-next" ${mongoServerPage>=totalPages?'disabled':''}>${esc(dataLabel('Sau','Next'))} ›</button></div></div>`:'';

 html+=panel(uiText("Máy chủ của bạn"),rows.length?(table(headers,rows)+pagerHtml):(linked.length?`<div class="empty"><p>${esc(dataLabel('Không tìm thấy máy chủ phù hợp.','No matching servers.'))}</p></div>`:empty(uiText("Thêm máy chủ đầu tiên"),uiText("Kết nối bằng mật khẩu SSH hoặc key/agent."),'machine-new',uiText("Thêm máy chủ"),'server')), '', `<div class="actions">${searchAction}${clusterAction}${hostnameAction}</div>`);
 if(discovered.length)html+=panel(uiText("Thành viên chưa lưu hồ sơ máy"),table(headers,discovered));

 if(!profile())html+=`<div class="cards">${feature(uiText("Cài MongoDB Server"),uiText("Kiểm tra repository và cài package Community 8.0 hoặc 9.0 đúng phiên bản Ubuntu."),'server','install',uiText("Cài package"))}${feature(uiText("Tạo replica set"),uiText("Tạo instance mới với keyfile và tài khoản quản trị. VPS mới dùng service mongod."),'cluster','setup',uiText("Bắt đầu setup"))}${feature(uiText("Xem nhật ký dịch vụ"),uiText("Đọc 100 dòng journal gần nhất của service đã cấu hình."),'terminal','logs',uiText("Mở nhật ký"))}</div>`;
 return html;
}

function onboardingCards(){return `<div class="cards onboarding">${feature(uiText("Cụm đã có primary / secondary"),uiText("Nhập endpoint bất kỳ và tài khoản MongoDB. Tự nhận diện replica set và toàn bộ member; tiếp nhận để quản lý."),'cluster','profile-new',uiText("Tiếp nhận cụm đang chạy"))}${feature(uiText("VPS mới → Cụm mới"),uiText("Thêm hồ sơ SSH, kiểm tra môi trường, cài package và tạo replica set một node cùng tài khoản quản trị."),'server','provision',uiText("Cài và tạo cụm mới"))}${feature(uiText("VPS mới → Secondary"),uiText("Chọn cụm đích và một member nguồn (primary hoặc secondary). Đọc keyfile qua SSH, cấu hình node trống, thêm và chờ đồng bộ."),'plus','join-fresh',uiText("Thêm VPS vào cụm"))}</div>`;}
function profileFormData(form){
 const raw=Object.fromEntries(new FormData(form));
 const data=Object.fromEntries(['name','seeds','replica_set','auth_db','username','password','tls_ca'].map(k=>[k,raw[k]??'']));
 data.seeds=data.seeds.split(/[\n,]+/).map(v=>v.trim()).filter(Boolean);data.tls=form.elements.tls.checked;
 if(recordContext.id&&!data.password)data.password=null;
 return data;
}
async function probeProfileForm(){
 const form=$('#record-form');
 const btn=form?.querySelector('[data-act="profile-probe"]');
 const origHtml=btn?btn.innerHTML:'';
 // Only MongoDB fields belong to this read-only probe; optional SSH is saved later.
 const data=profileFormData(form);const output=$('#probe-result');
 if(btn){btn.disabled=true;btn.innerHTML='<span class="spinner"></span>'+esc(uiText("Đang kiểm tra…"));}
 output.innerHTML=`<div class="callout neutral" style="margin:0 0 10px"><span class="spinner"></span>${esc(uiText("Đang đăng nhập và đọc trạng thái cụm…"))}</div>`;
 $('#form-error').replaceChildren();
 output.scrollIntoView({behavior:'smooth',block:'nearest'});
 try{
 const result=demo?{profile:demoProfiles[0],status:demoStatus}:await api('/profiles/probe',{method:'POST',body:JSON.stringify({...data,record_id:recordContext.id||''})});
 if(!form.isConnected)return;
 form.elements.replica_set.value=result.profile.replica_set;form.elements.seeds.value=result.profile.seeds.join('\n');
 const rs=result.status.replica_set||'Standalone';
 const primary=result.status.primary||'—';
 const count=(result.status.members||[]).length;
 output.innerHTML=`<div class="callout" style="margin:0 0 10px;border-color:#b7dec4;background:#eef8f1;color:#175a3c"><strong>✓ ${esc(demo?uiText("Minh họa"):uiText("Kết nối thành công"))}</strong> · ${esc(rs)} · ${count} member · Primary: <code>${esc(primary)}</code></div>`;
 output.scrollIntoView({behavior:'smooth',block:'nearest'});
 }catch(error){
 if(form.isConnected){
  const msg=error?.message||String(error);
  output.innerHTML=`<div class="callout error" style="margin:0 0 10px"><strong>✗ ${esc(uiText("Kết nối thất bại"))}:</strong> ${esc(msg)}</div>`;
  output.scrollIntoView({behavior:'smooth',block:'nearest'});
 }
 }finally{if(btn&&btn.isConnected){btn.disabled=false;btn.innerHTML=origHtml;}}
}
function hostnameField(input,record){
  input.required=false;
  input.dataset.fallback=input.value;
  input.placeholder=dataLabel('Tự đọc hostname','Detect hostname');
  input.title=dataLabel('Để trống để dùng hostname của máy chủ','Leave blank to use the server hostname');
  if(!record || record.auto_name)input.value='';
}
function addClusterSSH(record=null){
 const container=$('#cluster-ssh-list');if(!container)return;
 const index=recordContext.sshIndex++;const prefix='cluster_ssh_'+index+'_';
 const firstSeed=$('[name="seeds"]',$('#record-form')).value.split(/[\n,]+/)[0].trim();
 const host=firstSeed.startsWith('[')?firstSeed.slice(1,firstSeed.indexOf(']')):firstSeed.split(':')[0];
 const row=document.createElement('section');row.className='cluster-ssh-row';row.dataset.recordId=record?.id||'';row.dataset.prefix=prefix;row.dataset.hasPassword=record?.has_ssh_password?'1':'';
 const f=(name,...args)=>field(prefix+name,...args);
 row.innerHTML=`<div class="ssh-row-heading"><strong>${uiText("SSH cho một VPS")}</strong>${button(uiText("Bỏ khỏi lần lưu"),'cluster-ssh-remove','','small')}</div><div class="form-grid">${f('name',uiText("Tên VPS"),record?.name||nextMachineName(recordContext.id||'',Array.from(container.querySelectorAll('input[name$="_name"]'),el=>el.value||el.dataset.fallback)),'text',dataLabel('Để trống để tự đọc hostname. Có thể nhập tên riêng.','Leave blank to detect the hostname, or enter a custom name.'))}${f('mongo_endpoint',uiText("Endpoint MongoDB trên VPS"),record?.mongo_endpoint||firstSeed,'text',uiText("IP:port của member tương ứng; IP trống port dùng 27017."))}${f('host',uiText("Địa chỉ SSH"),record?.host||host)}${f('port','Port SSH',record?.port||22,'number')}${f('user','User SSH',record?.user||'root')}${f('ssh_auth',uiText("Xác thực SSH"),record?.ssh_auth||'password','select','',false,[{value:'password',label:uiText("Mật khẩu SSH")},{value:'key',label:'SSH key / Agent'}])}${f('ssh_password',uiText("Mật khẩu SSH"),'','password',record?.has_ssh_password?uiText("Để trống để giữ mật khẩu đã lưu."):uiText("Mật khẩu của tài khoản hệ điều hành trên VPS."),true)}${f('identity','SSH private key',record?.identity||'','text',uiText("Để trống để dùng agent."),true)}${f('service','Service MongoDB',record?.service||'mongod','text',uiText("Tên systemd service đang chạy."),true)}</div>`;
 if(record?.has_ssh_password)markSavedPassword(row.querySelector('.password-control input'),'/machines/'+record.id+'/reveal-password');
 hostnameField(row.querySelector(`[name="${prefix}name"]`),record);
 container.append(row);
 const sync=()=>{
 const password=row.querySelector(`[name="${prefix}ssh_auth"]`).value==='password';
 for(const key of ['ssh_password','identity']){const input=row.querySelector(`[name="${prefix+key}"]`);const show=key==='ssh_password'?password:!password;input.closest('.field').hidden=!show;input.disabled=!show;}
 };
 row.addEventListener('change',sync);setupSshKeyDropzone(row);sync();
}
function clusterSSHData(){
 return [...document.querySelectorAll('.cluster-ssh-row')].map(row=>{
 const value=key=>row.querySelector(`[name="${row.dataset.prefix+key}"]`).value.trim();
 const secret=row.querySelector(`[name="${row.dataset.prefix}ssh_password"]`).value;
 const auth=value('ssh_auth');if(!value('host')||!value('mongo_endpoint'))throw new Error(uiText("SSH: nhập tên VPS, địa chỉ SSH và endpoint MongoDB tương ứng."));
 if(auth==='password'&&!secret&&!row.dataset.hasPassword)throw new Error((uiText("Nhập mật khẩu SSH cho VPS")+" ")+value('name')+'.');
 return {record_id:row.dataset.recordId,machine:{auto_name:!value('name'),name:value('name')||row.querySelector(`[name="${row.dataset.prefix}name"]`).dataset.fallback,mode:'ssh',host:value('host'),port:Number(value('port')),user:value('user'),ssh_auth:auth,ssh_password:auth==='password'?(secret||null):'',identity:auth==='key'?value('identity'):'',service:value('service'),mongo_endpoint:value('mongo_endpoint')}};
 });
}

function feature(title,desc,glyph,act,label){return `<article class="feature-card"><span class="quick-icon">${icon(glyph)}</span><h2>${title}</h2><p>${desc}</p>${button(label,act,'','')}</article>`;}
function replicaPage(){return heading('Replica Set',uiText("Quản lý thành viên, vai trò và cấu hình bầu chọn."),button(uiText("Node đã chuẩn bị"),'prepared-node','plus')+button(uiText("Thêm node"),'node-add','plus','primary'))+(statusError?errorBox(statusError):'')+panel(uiText("Thành viên"),memberTable(currentStatus,true),'',currentStatus?.members.some(m=>m.state==='PRIMARY')?button(uiText("Đổi primary"),'step-down','refresh','small change-primary'):'')+`<div class="cards">${feature('Step down Primary',uiText("Chuyển quyền primary qua cơ chế bầu chọn. Cần secondary sẵn sàng và đủ quorum."),'cluster','step-down',uiText("Xem trước"))}${feature('Write Concern',uiText("Xem và đặt mức xác nhận ghi cho replica set."),'shield','write-concern',uiText("Cấu hình"))}</div>`;}
function archiveHosts(){return machines().filter(m=>m.profile_id===profile()?.id);}
function archiveHostKey(){return 'mongo-backup-host:'+demo+':'+profile()?.id;}
function selectedArchiveHost(){
  const hosts=archiveHosts(),saved=localStorage.getItem(archiveHostKey());
  const recent=jobs().find(j=>['backup','backups'].includes(j.action)&&hosts.some(m=>m.id===j.machine_id||m.name===j.target));
  return hosts.find(m=>m.id===saved)||hosts.find(m=>m.id===recent?.machine_id||m.name===recent?.target)||hosts[0];
}
const deletedDemoBackups=new Set();
let catalogLoading=false,catalogError='';
async function readBackupCatalog(pid,machineId,id){
  try{return await api('/profiles/'+pid+'/machines/'+machineId+'/backups');}
  catch(error){
    if(!error.invalidResponse||[401,403].includes(error.status)||id!==renderId)throw error;
  }
  // Some proxies return their own HTML page for slow SSH requests.
  const post=(path,body)=>api(path,{method:'POST',body:JSON.stringify(body)});
  const plan=await post('/plans',{action:'backups',profile_id:pid,machine_id:machineId});
  if(id!==renderId)return [];
  let job=await post('/jobs',{plan_id:plan.id,confirmation:plan.confirmation});
  while(['queued','running'].includes(job.status)){
    await new Promise(resolve=>setTimeout(resolve,1000));
    if(id!==renderId)return [];
    job=await api('/jobs/'+job.id);
  }
  if(job.status!=='succeeded')throw new Error(job.error||uiText("Yêu cầu thất bại."));
  return job.result;
}
async function loadArchiveCatalog(id){
  const host=selectedArchiveHost(),pid=profile()?.id;
  backupItems=[];backupListedHost=host;catalogError='';catalogLoading=!!host;
  $('#content').innerHTML=backupPage();
  if(!host)return;
  try{
    const items=demo?[{id:'a'.repeat(32),time:new Date().toISOString(),machine_id:host.id,source:profile().name,source_id:pid,database:'application',size:2048}]:
      await readBackupCatalog(pid,host.id,id);
    if(id!==renderId||currentRoute!=='backup')return;
    backupItems=demo?items.filter(b=>!deletedDemoBackups.has(host.id+'/'+b.id)):items;
  }catch(e){
    if(id!==renderId||currentRoute!=='backup')return;
    catalogError=host.name+' · '+e.message;
  }
  catalogLoading=false;$('#content').innerHTML=backupPage();
}
function backupCatalog(){
  if(catalogLoading)return `<div class="loading"><span class="spinner"></span>${uiText("Đang tải…")} ${esc(backupListedHost?.name||'')}</div>`;
  if(catalogError){
    const verify=backupListedHost?.ssh_auth==='password'&&catalogError.includes('Chưa có khóa của');
    return errorBox(catalogError)+(verify?sshKeyButton(backupListedHost.id):'');
  }
  if(!backupItems.length && backupListedHost)return empty(dataLabel("Chưa có bản backup","No backups found"),esc(backupListedHost.name)+" · /var/backups/mongodb-manager","backup-new",uiText("Tạo backup"),"backup");
  if(!backupItems.length)return empty(dataLabel("Chưa có máy lưu backup","No archive host"),uiText("Thêm máy thực thi trước khi thực hiện."),'machine-new',uiText("Thêm máy chủ"),'server');
  const rows=backupItems.map((b,index)=>{
    const target=`data-backup="${esc(b.id)}" data-id="${esc(b.machine_id||backupListedHost?.id||'')}"`;
    const actions=button(dataLabel('Xem dữ liệu','View data'),'backup-preview','db','small',target)
      +(b.source_id===profile()?.id?button(dataLabel('Backup lại','Back up again'),'backup-repeat','refresh','small',target):'')
      +button('Restore','restore','','small',target)+button(dataLabel('Xóa','Delete'),'backup-delete','','small danger',target);
    const counts=Object.entries(b.restore_counts||{});
    const restored=counts.length?counts.map(([name,n])=>badge(dataLabel(`Đã restore ${n} lần vào ${name}`,`Restored ${n} time(s) to ${name}`),'success')).join('<br>'):badge(dataLabel('Chưa restore','Not restored'),'warn');
    const scope=b.collections?.length?b.collections.join(', '):b.collection;
    return `<tr><td>${formatDate(b.time)} ${index===0?badge(dataLabel('Mới nhất','Latest'),'success'):''}</td><td><code class="archive-id">${esc(b.id)}</code></td>
      <td><strong>${esc(b.source)}</strong><br>${esc(b.database)}${scope?' / '+esc(scope):''}</td><td>${bytes(b.size)}</td>
      <td>${badge(uiText("Có checksum"),'success')} ${restored}</td><td><div class="archive-actions">${actions}</div></td></tr>`;
  });
  return table([uiText("THỜI GIAN"),'ID BACKUP',uiText("NGUỒN / DATABASE"),uiText("DUNG LƯỢNG"),uiText("KIỂM CHỨNG"),''],rows);

}
const demoSchedules = new Map();
function currentSchedule(){
  const id=profile()?.id;
  return demo?demoSchedules.get(id):state.backup_schedules?.find(s=>s.id===id);
}
function scheduleSummary(){
  const schedule=currentSchedule();
  if(!schedule?.enabled)return dataLabel('Lịch backup đang tắt','Backup schedule is off');
  const next=schedule.next_run && new Date(schedule.next_run).toLocaleString(uiLanguage==='en'?'en-GB':'vi-VN',{timeZone:'Asia/Ho_Chi_Minh',dateStyle:'short',timeStyle:'short'});
  return [dataLabel('Lịch đang bật','Schedule enabled'),schedule.cron,next && dataLabel('Lần tới ','Next ')+next+' (UTC+7)'].filter(Boolean).join(' · ');
}
function backupPage(){return heading('Backup & restore',dataLabel('Sao lưu theo database, đồng bộ dữ liệu mới hoặc khôi phục sang cụm khác.','Back up databases, sync current data or restore to another cluster.'),button(dataLabel('Đồng bộ ngay','Sync now'),'backup-sync','refresh')+button(uiText("Làm mới"),'refresh','refresh')+button(uiText("Tạo backup"),'backup-new','plus','primary'))+`<div class="callout">${uiText("Backup được lưu trên máy thực thi tại")} <code>/var/backups/mongodb-manager</code>${dataLabel('. Backup toàn replica set có oplog. Các database được chọn được sao lưu tuần tự.','. Full replica set backups include the oplog. Selected databases are backed up sequentially.')}</div>`+panel(uiText("Các bản backup"),(archiveHosts().length?`<label class="field panel-body">${dataLabel('Máy lưu backup','Archive host')}<select id="archive-host">${archiveHosts().map(m=>`<option value="${esc(m.id)}" ${m.id===selectedArchiveHost()?.id?'selected':''}>${esc(m.name)}</option>`).join('')}</select></label>`:'')+backupCatalog(),esc(scheduleSummary()),button(dataLabel('Lịch backup','Backup schedule'),'backup-schedule','clock'))+`<div class="cards compact-cards">${feature(uiText("Backup toàn cụm hoặc một phần"),dataLabel('Chọn một, nhiều database hoặc toàn cụm.','Select one or more databases or the entire cluster.'),'backup','backup-new',uiText("Tạo bản sao"))}${feature(uiText("Restore từ bản backup"),uiText("Chọn đúng máy chứa backup và cụm đích. Xem lại toàn bộ thông tin trước khi ghi dữ liệu."),'db','restore',uiText("Khôi phục dữ liệu"))}</div>`;}
function sshSettingsPanel(){return panel(uiText(currentRoute==='clusters'?"SSH cho tất cả các cụm":"SSH cho cụm hiện tại"),'',uiText("Mỗi VPS giữ thông tin SSH riêng, có thể áp dụng chung cho các node được chọn."),button(uiText("Cấu hình SSH nhiều VPS"),'ssh-bulk','server','small','data-tone="configure"'));}
let pendingJoin=false,pendingJoinOptions={};
function showNodeAdd(arbiter=null){
  if(arbiter===null){
    modal(uiText("Thêm node"),`<div class="modal-body"><div class="cards compact-cards"><article class="feature-card"><span class="quick-icon">${icon('server')}</span><h2>Secondary</h2><p>${esc(dataLabel('Lưu bản sao dữ liệu, đồng bộ từ Primary và có thể bầu làm Primary.','Stores a data copy, syncs from Primary, and can be elected Primary.'))}</p><div class="actions" style="flex-direction:column;align-items:stretch;width:100%">${button(uiText("Thêm qua MongoDB"),'add-member','plus')}${button(uiText("Chuẩn bị qua SSH"),'join-fresh','server')}</div></article><article class="feature-card"><span class="quick-icon">${icon('cluster')}</span><h2>Arbiter</h2><p>${esc(dataLabel('Chỉ tham gia bỏ phiếu quorum, không lưu dữ liệu MongoDB.','Votes in elections for quorum only, without storing data.'))}</p><div class="actions" style="flex-direction:column;align-items:stretch;width:100%">${button(uiText("Thêm qua MongoDB"),'mongo-arbiter','plus')}${button(uiText("Chuẩn bị qua SSH"),'ssh-arbiter','server')}</div></article></div></div>`,button(uiText("Đóng"),'modal-close'));
    return;
  }
  const role=arbiter?'Arbiter':'Secondary';
  modal((uiText("Thêm")+" ")+role,`<div class="modal-body"><div class="cards compact-cards">${feature(uiText("Node đã chạy MongoDB"),uiText("Nhập endpoint của node đã cấu hình cùng replica set và keyfile. Dùng tài khoản MongoDB của cụm."),'cluster',arbiter?'mongo-arbiter':'add-member',uiText("Thêm qua MongoDB"))}${feature(uiText("VPS cần cài hoặc cấu hình"),uiText("Dùng SSH để kiểm tra phiên bản, cài MongoDB và chuẩn bị keyfile trước khi thêm node."),'server',arbiter?'ssh-arbiter':'join-fresh',uiText("Chuẩn bị qua SSH"))}</div></div>`,button(uiText("Đóng"),'modal-close'));
}
let sshBulkTargets=[];
function openBulkSSH(){
 sshBulkTargets=[];
 for(const p of (currentRoute==='clusters'?profiles():[profile()].filter(Boolean)))for(const endpoint of p.seeds){
   const existing=machines().find(m=>m.mode==='ssh'&&m.profile_id===p.id&&m.mongo_endpoint===endpoint);
   const host=endpoint.startsWith('[')?endpoint.slice(1,endpoint.indexOf(']')):endpoint.slice(0,endpoint.lastIndexOf(':'));
   sshBulkTargets.push({profile:p,endpoint,host,existing});
 }
 if(!sshBulkTargets.length){toast(uiText("Thêm cụm MongoDB trước để cấu hình SSH cho các member."));return;}
 const rows=sshBulkTargets.map((t,i)=>`<tr><td><input type="checkbox" name="targets" value="${i}" checked aria-label="${uiText("Chọn ")}${esc(t.profile.name+' '+t.endpoint)}"></td><td>${esc(t.profile.name)}</td><td class="mono">${esc(t.endpoint)}</td><td>${t.existing?.has_ssh_password?savedPasswordControl('/machines/'+t.existing.id+'/reveal-password'):badge(t.existing?'Key / Agent':uiText("Chưa có SSH"))}</td></tr>`);
 modal(uiText(currentRoute==='clusters'?"SSH cho tất cả các cụm":"SSH cho cụm hiện tại"),`<form id="ssh-bulk-form"><div class="modal-body"><div class="callout neutral">${uiText("Chọn các VPS thực sự dùng cùng thông tin SSH. Lưu chỉ cập nhật hồ sơ trên ứng dụng, không đổi mật khẩu trên VPS. Node thêm về sau cần được cấu hình riêng.")}</div>${table([uiText("CHỌN"),uiText("CỤM"),'MEMBER','SSH'],rows)}<div class="section-title"></div><div class="form-grid">${field('user','User SSH','root')}${field('port','Port SSH',22,'number')}${field('ssh_auth',uiText("Xác thực SSH"),'password','select','',true,[{value:'password',label:uiText("Mật khẩu SSH")},{value:'key',label:'SSH key / Agent'}])}${field('ssh_password',uiText("Mật khẩu SSH"),'','password',uiText("Nhập để áp dụng cho các VPS đã chọn. Để trống chỉ giữ mật khẩu đã lưu; VPS chưa có cần nhập."),true)}${field('identity',uiText("SSH private key (tùy chọn)"),'','text',uiText("Chỉ dùng khi chọn Key / Agent."),true)}</div><div id="form-error"></div></div><div class="modal-footer">${button(uiText("Hủy"),'modal-close')}<button class="button primary" type="submit">${uiText("Lưu cho các VPS đã chọn")}</button></div></form>`);
 setupSshKeyDropzone($('#ssh-bulk-form'));
}
document.addEventListener('submit',async event=>{
 if(event.target.id!=='ssh-bulk-form')return;event.preventDefault();const form=event.target,submit=form.querySelector('button[type="submit"]');submit.disabled=true;
 try{
 const fields=Object.fromEntries(new FormData(form));const chosen=new FormData(form).getAll('targets');if(!chosen.length)throw new Error(uiText("Chọn ít nhất một VPS."));if(chosen.length>50)throw new Error(uiText("Chọn tối đa 50 VPS mỗi lần lưu."));
 const reserved=new Map();
 const records=chosen.map(index=>{const t=sshBulkTargets[Number(index)],old=t.existing;
 if(fields.ssh_auth==='password'&&!fields.ssh_password&&!old?.has_ssh_password)throw new Error('VPS '+t.endpoint+(" "+uiText("chưa có mật khẩu SSH.")));
 const names=reserved.get(t.profile.id)||[];
 const name=old?.name||nextMachineName(t.profile.id,names);names.push(name);reserved.set(t.profile.id,names);
 return {record_id:old?.id||'',machine:{name,auto_name:old?!!old.auto_name:true,mode:'ssh',host:old?.host||t.host,port:Number(fields.port),user:fields.user,ssh_auth:fields.ssh_auth,ssh_password:fields.ssh_auth==='password'?(fields.ssh_password||null):'',identity:fields.ssh_auth==='key'?fields.identity:'',profile_id:t.profile.id,mongo_endpoint:t.endpoint,service:old?.service||'mongod'}};
 });
 if(demo){toast(uiText("Chế độ minh họa không lưu thông tin SSH."));return;}
 await api('/machines/batch',{method:'POST',body:JSON.stringify(records)});form.elements.ssh_password.value='';$('#modal').close();await refreshState();await render();toast((uiText("Đã lưu SSH cho")+" ")+records.length+' VPS.');
 }catch(error){formError(error);}finally{submit.disabled=false;}
});
function settingsPage(){const p=profile();const usersBtn=currentAuth?.can_manage_users?button(dataLabel('Quản lý người dùng →','Manage users →'),'manage-users','users','small','data-tone="info"'):'';return heading(uiText("Cấu hình workspace"),uiText("Thông tin kết nối và các thiết lập của cụm đang chọn."),button(uiText("Chỉnh kết nối"),'profile-edit','settings','primary'))+(demo?'':panel(dataLabel('Tài khoản & Lưu trữ','Account & Storage'),'',dataLabel('Tài khoản đăng nhập, phân quyền người dùng và chế độ lưu trữ.','Web login, user roles, and data storage.'),`<div class="actions">${usersBtn}${button(dataLabel('Lưu trữ dữ liệu (SQLite / MongoDB)','Data Storage (SQLite / MongoDB)'),'storage-settings','db','small','data-tone="info"')}${button(dataLabel('Tài khoản của tôi','My account'),'manager-admin','settings','small','data-tone="configure"')}</div>`))+sshSettingsPanel()+panel(uiText("Hồ sơ MongoDB"),p?`<div class="panel-body">${[[uiText("Tên cụm"),p.name],['Seed list',p.seeds.join(', ')],['Replica set',p.replica_set||'Standalone'],['Username',p.username||uiText("Không dùng")],['Auth database',p.auth_db],['TLS',p.tls?uiText("Bật"):uiText("Tắt")]].map(([k,v])=>`<div class="key-value"><span>${k}</span><strong>${esc(v)}</strong></div>`).join('')}<div class="section-title"></div><div class="actions">${button(uiText("Chỉnh kết nối"),'profile-edit','settings','primary')}${button(uiText("Chuỗi kết nối"),'connection','external')}${button(uiText("Xóa hồ sơ"),'profile-delete','trash','danger')}</div></div>`:empty(uiText("Chưa chọn cụm"),uiText("Tạo hồ sơ kết nối trước khi cấu hình.")))+`<div class="callout neutral">${uiText("Hồ sơ và mật khẩu được mã hóa trên máy quản trị. Khóa mã hóa nằm cùng thư mục dữ liệu, chỉ tài khoản hệ điều hành hiện tại có quyền đọc. SSH hỗ trợ mật khẩu hoặc key/agent của tài khoản chạy ứng dụng.")}</div>`;}
function diagnosticsPage(){const upgradeCard=`<article class="feature-card"><span class="quick-icon">${icon('arrow')}</span><h2>${uiText("Phiên bản & nâng cấp")}</h2><p>${uiText("Kiểm tra tương thích Ubuntu, MongoDB và nâng cấp phiên bản an toàn.")}</p><a class="button" data-tone="configure" href="#upgrade">${icon('arrow')}${uiText("Mở nâng cấp")}</a></article>`;return heading(uiText("Chẩn đoán & nâng cấp"),uiText("Kiểm tra kết nối MongoDB, môi trường máy chủ và nâng cấp phiên bản."),`<a class="button" data-tone="configure" href="#upgrade">${icon('arrow')}${uiText("Phiên bản & nâng cấp")}</a>`+button(uiText("Kiểm tra kết nối"),'diagnose','pulse','primary'))+`<div class="cards diag-cards">${feature(uiText("Kết nối các node"),uiText("Kết nối trực tiếp từng seed, xác thực và đọc vai trò từ máy quản trị."),'cluster','diagnose',uiText("Chạy chẩn đoán"))}${feature(uiText("Môi trường VPS"),uiText("Kiểm tra Ubuntu, CPU, kernel, đĩa, package và service qua SSH."),'server','preflight',uiText("Kiểm tra máy"))}${feature(uiText("Nhật ký MongoDB"),uiText("Xem journal của service để xác định lỗi startup, quyền hoặc port."),'terminal','logs',uiText("Đọc nhật ký"))}${upgradeCard}</div><div class="section-title"><h2>${uiText("Kết quả kiểm tra")}</h2></div><div id="query-result">${empty(uiText("Sẵn sàng kiểm tra"),uiText("Chọn một phép kiểm tra phía trên. Các bước chẩn đoán chỉ đọc thông tin."),'','','pulse')}</div>`;}
function hostCompatibilityPanel(){
  const hosts=machines().filter(m=>(m.profile_id||'')===(profile()?.id||''));
  if(!hosts.length)return panel('Ubuntu',empty(dataLabel('Chưa có máy để kiểm tra','No hosts to inspect'),'', 'machine-new',uiText('Thêm máy')));
  const requested=new URLSearchParams(location.hash.split('?')[1]).get('machine');
  const host=hosts.find(m=>m.id===requested)||hosts[0];
  const options=hosts.map(m=>({value:m.id,label:m.name+' · '+(m.host||'Local')}));
  const selector=field('compatibility_host',dataLabel('Máy cần kiểm tra','Host to inspect'),host.id,'select','',false,options);
  const upgrades=`${button(dataLabel('Nâng cấp Ubuntu','Upgrade Ubuntu'),'ubuntu-open','server')}${button(dataLabel('Nâng cấp MongoDB','Upgrade MongoDB'),'mongo-upgrade-open','db')}${button(dataLabel('Nâng cả hai','Upgrade both'),'both-upgrade-open','arrow')}`;
  return panel(dataLabel('Ubuntu và MongoDB trên máy','Ubuntu and MongoDB on this host'),
    `<div class="panel-body host-compatibility"><div class="compatibility-controls">${selector}<div id="compatibility-branch" hidden></div>${button(dataLabel('Kiểm tra lại','Check again'),'compatibility-refresh','pulse')}${upgrades}</div><div id="compatibility-report" aria-live="polite"></div></div>`,
    dataLabel('Đọc phiên bản trên máy và đối chiếu gói từ kho MongoDB chính thức.','Read host versions and check packages in the official MongoDB repository.'));
}
function compatibilityReport(r,series,machineId){
  const t=dataLabel;
  const statuses={compatible:t('Ubuntu hiện tại phù hợp','Current Ubuntu is compatible'),upgrade:t('Cần nâng Ubuntu','Ubuntu upgrade required'),unsupported:t('Cấu hình chưa được hỗ trợ','Unsupported configuration'),unknown:t('Chưa xác minh được','Verification incomplete')};
  statuses.mongo_upgrade=t('Giữ Ubuntu 26.04 · Cần nâng MongoDB','Keep Ubuntu 26.04 · MongoDB upgrade needed');
  statuses.change_series=t('Giữ Ubuntu 26.04 · Chọn MongoDB 9.0','Keep Ubuntu 26.04 · Select MongoDB 9.0');
  const outcome=['mongo_upgrade','change_series'].includes(r.status)
    ?t(`Kho chính thức có MongoDB Community ${r.package} cho ${r.arch}.`,`The official repository provides MongoDB Community ${r.package} for ${r.arch}.`)
    :r.reason;
  const role=({stopped:t('Đã dừng','Stopped'),uninitialized:t('Replica set chưa khởi tạo','Replica set uninitialized'),other:t('Vai trò khác','Other member role')})[r.role]||r.role||t('Chưa xác minh','Unverified');
  const notes=[];
  if(r.processes>1)notes.push(t(`Có ${r.processes} tiến trình mongod trên máy. Trình nâng Ubuntu tự động yêu cầu một instance duy nhất.`,`This host has ${r.processes} mongod processes. Automated Ubuntu upgrades require a single instance.`));
  if(r.arbiter_version_restricted)notes.push(t('Đã xác nhận ARBITER. Endpoint giới hạn quyền đọc phiên bản MongoDB.', 'ARBITER confirmed. The endpoint restricts access to the MongoDB version.'));
  else if(r.endpoint&&!r.live&&r.role!=='stopped')notes.push(r.endpoint_error||t('Chưa đọc được phiên bản trực tiếp từ endpoint.','The endpoint version could not be verified directly.'));
  const resources=r.resources||{};
  const gib=value=>Number.isFinite(value)?(value/1024**3).toFixed(2)+' GiB':'—';
  const capacity=(used,total)=>gib(used)+' / '+gib(total);
  const rows=[
    ['Ubuntu',r.os,r.hostname], [t('Kiến trúc CPU','CPU architecture'),r.arch,r.current],
    ['CPU',Number.isFinite(resources.cpu_percent)?resources.cpu_percent+'%':'—',resources.cpu_count?resources.cpu_count+' vCPU':'—'],
    ['RAM',capacity(resources.ram_total-resources.ram_available,resources.ram_total),t('Khả dụng','Available')+' · '+gib(resources.ram_available)],
    [t('Ổ đĩa /','Root disk /'),capacity(resources.disk_used,resources.disk_total),t('Còn trống','Free')+' · '+gib(resources.disk_free)+' · '+(resources.disk_medium||t('Chưa rõ loại ổ','Unknown drive type'))],
    ['MongoDB',r.version||r.series,r.live?t('Đọc trực tiếp từ endpoint','Reported by the endpoint'):r.version?t('Đọc từ mongod trên máy','Reported by host binary'):t('Nhánh dự định cài','Planned series')],
    [t('Gói trong kho chính thức','Official repository package'),r.package||'—',r.target?'Ubuntu '+r.target:''],
    [t('Dịch vụ','Service'),r.service,r.service_state], [t('Vai trò MongoDB','MongoDB role'),role,r.endpoint||'—']
  ];
  if(r.pending){
    const visible=rows.filter((_,i)=>i===8?r.endpointReady:i===6?false:i===5?r.version:r.hostReady);
    return table([t('Hạng mục','Item'),t('Kết quả','Result'),t('Chi tiết','Details')],visible.map(row=>'<tr>'+row.map(cell=>'<td>'+esc(cell||'—')+'</td>').join('')+'</tr>'));
  }

  const detail=outcome||r.path.join(' → ');
  return `<div class="compatibility-summary"><div class="compatibility-outcome">${badge(statuses[r.status],r.status==='compatible'?'success':'warn')}${detail?`<span>${esc(detail)}</span>`:''}</div></div>`+
    table([t('Hạng mục','Item'),t('Kết quả','Result'),t('Chi tiết','Details')],rows.map(row=>'<tr>'+row.map(cell=>'<td>'+esc(cell||'—')+'</td>').join('')+'</tr>'))+
    notes.map(note=>`<div class="callout">${esc(note)}</div>`).join('');
}
async function loadCompatibility(){
  const output=$('#compatibility-report'),selector=$('[name="compatibility_host"]');
  if(!output||!selector)return;
  const id=selector.value;
  const branch=$('#compatibility-branch');
  if(branch.dataset.host!==id){branch.hidden=true;branch.replaceChildren();branch.dataset.host=id;}
  try{await loadReleaseOptions();}catch(error){output.innerHTML=errorBox(error.message);return;}
  if(!output.isConnected||selector.value!==id)return;
  const series=output.dataset.series||releaseOptions.series[0];
  const view=document.createElement('div');
  output.replaceChildren(view);
  function finish(report){
    if(!view.isConnected)return;
    branch.hidden=!!report.version;
    branch.innerHTML=!report.version?field('compatibility_series',dataLabel('Nhánh MongoDB dự định cài','Planned MongoDB series'),series,'select','',false,releaseOptions.series):'';
    view.compatibility=report;
    view.innerHTML=compatibilityReport(report,series,id);
  }
  const m=machines().find(host=>host.id===id);
  if(demo){
    finish({os:'Ubuntu 26.04 LTS',arch:'arm64',current:'resolute',hostname:m.name,version:'9.0.4',series:'9.0',package:'9.0.4',target:'26.04',status:'compatible',path:[],live:true,role:demoStatus.members.find(node=>node.host===m.mongo_endpoint)?.state,service:m.service,service_state:'active',endpoint:m.mongo_endpoint,processes:1});
    return;
  }
  const parts={},errors=[];
  function draw(){
    if(!view.isConnected)return;
    const report={...parts.host,...parts.endpoint,version:parts.endpoint?.live_version||parts.host?.version,
      pending:true,hostReady:!!parts.host,endpointReady:!!parts.endpoint};
    const waiting=[];
    if(!parts.host)waiting.push('SSH');
    if(!parts.endpoint)waiting.push('MongoDB');
    if(!waiting.length)waiting.push(dataLabel('kho gói','package repository'));
    view.innerHTML=compatibilityReport(report,series,id)+errors.map(errorBox).join('')+
      (errors.length?'':'<p role="status">'+esc(dataLabel('Đang kiểm tra ','Checking ')+waiting.join(' · ')+'…')+'</p>');
  }
  draw();
  try{
    const body=await api('/machines/'+encodeURIComponent(id)+'/compatibility?stream=true&series='+encodeURIComponent(series));
    if(!body.getReader){finish(body);return;}
    const reader=body.pipeThrough(new TextDecoderStream()).getReader();
    let buffer='',complete=false;
    while(true){
      const {value,done}=await reader.read();
      if(!view.isConnected){await reader.cancel();return;}
      if(done)break;
      buffer+=value;
      let newline;
      while((newline=buffer.indexOf('\n'))>=0){
        const update=JSON.parse(buffer.slice(0,newline));
        buffer=buffer.slice(newline+1);
        if(update.stage==='complete'){complete=true;finish(update.value);}
        else{
          if(update.stage==='error')errors.push(update.value);
          else parts[update.stage]=update.value;
          draw();
        }
      }
    }
    if(!complete&&!errors.length)throw new Error(dataLabel('Kết nối bị ngắt. Bấm Kiểm tra lại.','Connection interrupted. Check again.'));
  }catch(error){errors.push(error.message);draw();}
}

function upgradePage(){return heading(uiText("Phiên bản & nâng cấp"),uiText("Kiểm tra tương thích trước khi thay đổi phiên bản MongoDB."),button(uiText("Kiểm tra điều kiện"),'upgrade-check','pulse','primary'))+`${hostCompatibilityPanel()}<div class="layout-two">${panel(uiText("Quy trình nâng 8.0 → 9.0"),`<div class="panel-body"><ol class="step-list"><li><strong>${uiText("Kiểm tra và backup")}</strong>${uiText("Xác minh driver, FCV và sức khỏe tất cả member. Restore thử trước khi thay phiên bản.")}</li><li><strong>${uiText("Nâng secondary tuần tự")}</strong>${uiText("Đợi từng member quay lại SECONDARY rồi mới chuyển sang node tiếp theo.")}</li><li><strong>${uiText("Chuyển primary")}</strong>${uiText("Step down, chờ primary mới rồi nâng node còn lại.")}</li><li><strong>${uiText("Kiểm chứng ứng dụng")}</strong>${uiText("Giữ FCV cũ trong thời gian kiểm tra. Nâng FCV bằng bước riêng sau đó.")}</li></ol></div>`)}${panel(uiText("Phạm vi tự động hóa"),`<div class="panel-body"><div class="callout">${uiText("Arbiter 8.0 trên Ubuntu 26.04 có thể nâng binary ngay trong bảng trên. Với node chứa dữ liệu và bước nâng FCV, xem quy trình nâng cụm.")}</div><p class="help-links"><a href="https://www.mongodb.com/docs/manual/tutorial/install-mongodb-on-ubuntu/" target="_blank" rel="noopener noreferrer">${dataLabel('Cài MongoDB Community trên Ubuntu ↗','Install MongoDB Community on Ubuntu ↗')}</a></p><p class="help-links"><a href="https://www.mongodb.com/docs/manual/release-notes/9.0-upgrade-from-8.0-replica-set/" target="_blank" rel="noopener noreferrer">${uiText("Mở hướng dẫn MongoDB chính thức ↗")}</a></p>${button(uiText("Xem kết quả kiểm tra"),'upgrade-check','pulse')}</div>`)}</div>`;}
function jobTarget(job){
  return esc(job.target)+(job.endpoint?(' · '+esc(job.endpoint)):'');
}
function jobsPage(){return heading(uiText("Lịch sử tác vụ"),uiText("Theo dõi tiến độ, kết quả và những thao tác cần kiểm tra."),button(uiText("Làm mới"),'refresh','refresh'))+panel(uiText("Tác vụ"),jobs().length?table([uiText("TÁC VỤ"),uiText("ĐÍCH"),dataLabel("THỰC THI TỪ","RUNNER"),uiText("THỜI GIAN"),uiText("TRẠNG THÁI"),''],jobs().map(j=>`<tr data-act="job-open" data-id="${esc(j.id)}" style="cursor:pointer"><td><strong>${esc(j.label)}</strong></td><td>${jobTarget(j)}</td><td>${esc(j.runner_name||"—")}</td><td>${formatDate(j.created_at)}</td><td>${jobBadge(j)}</td><td>${button(uiText("Chi tiết"),'job-open','','small',`data-id="${esc(j.id)}"`)}</td></tr>`)):empty(uiText("Chưa có tác vụ"),uiText("Các thao tác thực hiện từ web sẽ xuất hiện tại đây."),'','','clock'));}
async function render(){
  documentTailObserver?.disconnect();
  const prevRoute=currentRoute,prevScroll=window.scrollY;
  const id=++renderId,hashBase=location.hash.slice(1).split('?')[0],savedTab=localStorage.getItem('mongo-active-tab');
  currentRoute=hashBase||savedTab||'overview';
  if(!hashBase&&currentRoute!=='overview')history.replaceState(null,'','#'+currentRoute);
  localStorage.setItem('mongo-active-tab',currentRoute);
  if(currentRoute==='upgrade'){
    const requested=new URLSearchParams(location.hash.split('?')[1]).get('machine');
    const linked=machines().find(m=>m.id===requested);
    if(linked?.profile_id&&linked.profile_id!==selected){
      selected=linked.profile_id;currentStatus=null;
      if(!demo)localStorage.setItem('mongo-manager-profile',selected);
    }
  }
  if(!nav.some(n=>n[0]===currentRoute)&&currentRoute!=='upgrade'&&currentRoute!=='accounts')currentRoute='overview';
  if(currentRoute==='integrations'&&currentAuth?.role!=='admin')currentRoute='overview';
  const activeHash=location.hash||('#'+currentRoute),activeProfile=profile()?.id||selected||'';
  if(_mongoNavigatingBack){
    _mongoNavigatingBack=false;
    if(!mongoNavStack.length)recordMongoNav(activeHash,activeProfile);
  }else if(_mongoResetNavStack){
    _mongoResetNavStack=false;
    mongoNavStack.length=0;
    recordMongoNav(activeHash,activeProfile);
  }else{
    recordMongoNav(activeHash,activeProfile);
  }
  const routeLabel=nav.find(n=>n[0]===currentRoute)?.[1]||(currentRoute==='upgrade'?uiText('Phiên bản & nâng cấp'):currentRoute==='accounts'?uiText('Người dùng'):'');
  if(routeLabel)document.title=routeLabel+' — MongoDB Manager';
  updateChrome();document.body.classList.remove('nav-open');syncSidebarToggle();
  const needsStatus=['overview','machines','replica'].includes(currentRoute);
  let revalidateStatus=false;
  if(demo){currentStatus=profile()?structuredClone(demoStatus):null;statusError='';}
  else if(needsStatus&&profile()){
    const pid=profile().id, cached=statusCache.get(pid)||window.zmUiCache?.getEntry('mongo:status:'+pid);
    if(cached){
      statusCache.set(pid,{data:cached.data,error:cached.error||'',ts:cached.ts});
      currentStatus=cached.data;statusError=cached.error||'';
      revalidateStatus=Date.now()-cached.ts>15000;
    }else{
      if(prevRoute!==currentRoute||!$('#content').children.length){
        $('#content').innerHTML=heading(nav.find(n=>n[0]===currentRoute)[1],uiText("Đang đọc dữ liệu từ MongoDB…"))+("<div class=\"loading\"><span class=\"spinner\"></span>"+uiText("Đang kết nối cụm")+"</div>");
      }
      try{const data=await api(`/profiles/${pid}/status`);if(id!==renderId)return;currentStatus=data;statusError='';topologyChecked=Date.now();statusCache.set(pid,{data,error:'',ts:topologyChecked});window.zmUiCache?.set('mongo:status:'+pid,data);const saved=state.profiles.find(p=>p.id===pid);if(saved&&data.seeds)saved.seeds=data.seeds;}
      catch(e){if(id!==renderId)return;currentStatus=null;statusError=e.message;statusCache.set(pid,{data:null,error:e.message,ts:Date.now()});}
    }
  }else if(!profile()){currentStatus=null;statusError='';}
  if(id!==renderId)return;
  const pages={overview,clusters:clustersPage, machines:machinePage, replica:replicaPage,backup:backupPage,settings:settingsPage,diagnostics:diagnosticsPage,upgrade:upgradePage,jobs:jobsPage};
  if(currentRoute==='accounts'){
    $('#content').innerHTML=heading(uiText('Người dùng'),uiText('Quản lý tài khoản đăng nhập, vai trò và workspace của người dùng.'))+'<div id="zm-users-page"></div>';
    await window.zmUsersPage({container:$('#zm-users-page'),csrfToken,auth:currentAuth,en:uiLanguage==='en'});
    return;
  }
  if(currentRoute==='integrations'){
    $('#content').innerHTML=heading(uiText('Google & Email'),uiText('Cấu hình đăng nhập Google (OAuth 2.0) và máy chủ gửi Email (SMTP).'))+'<div id="zm-integrations-page"></div>';
    await window.zmIntegrationsPage({container:$('#zm-integrations-page'),csrfToken,auth:currentAuth,en:uiLanguage==='en'});
    return;
  }
  if(currentRoute==='backup'){await loadArchiveCatalog(id);return;}
  if(pages[currentRoute]){
    $('#content').innerHTML=pages[currentRoute]();
    if(currentRoute==='jobs'){
      const requested=new URLSearchParams(location.hash.split('?')[1]).get('job');
      if(requested){
        history.replaceState(null,'','#jobs');
        try{await openJob(requested);}catch(error){toast(error.message,true);}
      }
    }
    if(currentRoute==='upgrade')loadCompatibility();
    let scrolledToRow=false;
    if(currentRoute==='machines'||currentRoute==='replica'){
      const endpoint=new URLSearchParams(location.hash.split('?')[1]).get('member');
      const row=Array.from(document.querySelectorAll('tr[data-node]')).find(r=>r.dataset.node===endpoint);
      if(row){
        row.classList.add('selected-node');
        row.focus({preventScroll:true});
        row.scrollIntoView({block:'center'});
        scrolledToRow=true;
      }
    }
    if(!scrolledToRow&&prevRoute===currentRoute&&prevScroll>0)window.scrollTo(0,prevScroll);
    if(revalidateStatus)refreshTopology(true);
  }
  else {
    const users=currentRoute==='users';
    const pageHeader=users
      ? heading(uiText("User & phân quyền"),uiText("Quản lý quyền truy cập vào các database."),button(uiText("Tạo user"),'user-new','plus','primary'))
      : heading(uiText("Dữ liệu"),uiText("Duyệt database, chọn collection để xem và chỉnh sửa document."),button(uiText("Làm mới"),'refresh','refresh','primary'));
    if(!profile()){$('#content').innerHTML=pageHeader+`<div id="query-result">${empty(uiText("Chưa có kết nối"),uiText("Thêm hồ sơ MongoDB để đọc dữ liệu."))}</div>`;return;}
    const position=users?null:currentExplorerPosition();
    if(position){
      $('#content').innerHTML=pageHeader+`<div id="query-result"><div class="loading"><span class="spinner"></span>${uiText("Đang tải…")}</div></div>`;
      await openDataExplorer(position.database,position);return;
    }
    const qKey=`${profile().id}:${users?'users':'databases'}`;
    const qCached=demo?null:(queryCache.get(qKey)||window.zmUiCache?.getEntry('mongo:query:'+qKey));
    const renderQueryRows=data=>users?panel(uiText("Tài khoản"),table(['USERNAME','DATABASE',uiText("VAI TRÒ"),dataLabel('MẬT KHẨU','PASSWORD'),dataLabel('THAO TÁC','ACTIONS')],data.map(u=>`<tr><td><strong>${esc(u.user)}</strong></td><td>${esc(u.db)}</td><td>${u.roles.map(r=>badge(r.role,'dark')).join(' ')}</td><td>${u.has_password?savedPasswordControl(userPasswordPath(u.db,u.user)):button(dataLabel('Lưu mật khẩu','Save password'),'remember-user','','small',`data-db="${esc(u.db)}" data-user="${esc(u.user)}"` )}</td><td><div class="actions row-actions">${button(dataLabel('Đổi mật khẩu','Change password'),'user-password','','small',`data-user="${esc(u.user)}" data-db="${esc(u.db)}"`)} ${button(uiText("Xóa"),'user-drop','','small',`data-user="${esc(u.user)}" data-db="${esc(u.db)}"`)}</div></td></tr>`))):panel('Databases',table(['DATABASE',uiText("DUNG LƯỢNG"),uiText("LOẠI"),''],data.map(d=>`<tr><td><div class="host-cell"><span class="server-icon">${icon('db')}</span><strong>${esc(d.name)}</strong></div></td><td>${bytes(d.sizeOnDisk)}</td><td>${badge(['admin','local','config'].includes(d.name)?uiText("Hệ thống"):uiText("Ứng dụng"))}</td><td><div class="actions row-actions">${button('Collections','collections','','small',`data-db="${esc(d.name)}"`)} ${!['admin','local','config'].includes(d.name)?button(uiText("Xóa"),'database-drop','','small',`data-db="${esc(d.name)}"`):''}</div></td></tr>`)));
    if(qCached){
      queryCache.set(qKey,{data:qCached.data,ts:qCached.ts});
      $('#content').innerHTML=pageHeader+`<div id="query-result">${renderQueryRows(qCached.data)}</div>`;
      if(Date.now()-qCached.ts>15000){
        api(`/profiles/${profile().id}/query/${users?'users':'databases'}`).then(fresh=>{
          queryCache.set(qKey,{data:fresh,ts:Date.now()});window.zmUiCache?.set('mongo:query:'+qKey,fresh);
          if(id===renderId&&$('#query-result'))$('#query-result').innerHTML=renderQueryRows(fresh);
        }).catch(()=>{});
      }
      return;
    }
    $('#content').innerHTML=pageHeader+`<div id="query-result"><div class="loading"><span class="spinner"></span>${uiText("Đang tải…")}</div></div>`;
    try{const data=demo?(users?[{user:'admin',db:'admin',roles:[{role:'root',db:'admin'}],has_password:true},{user:'app_service',db:'app',roles:[{role:'readWrite',db:'app'}],has_password:true},{user:'backup_agent',db:'admin',roles:[{role:'backup',db:'admin'}],has_password:true}]:[{name:'admin',sizeOnDisk:2*1024**2},{name:'application',sizeOnDisk:2.4*1024**3},{name:'analytics',sizeOnDisk:640*1024**2},{name:'local',sizeOnDisk:256*1024**2}]):await api(`/profiles/${profile().id}/query/${users?'users':'databases'}`);
      if(id!==renderId)return;
      if(!demo){queryCache.set(qKey,{data,ts:Date.now()});window.zmUiCache?.set('mongo:query:'+qKey,data);}
      $('#query-result').innerHTML=renderQueryRows(data);
    }catch(e){if(id===renderId)$('#query-result').innerHTML=errorBox(e.message);}
  }
}

async function connectionForClipboard(template,profileId){
  if(demo||!template.includes('<PASSWORD>'))return template;
  const {password}=await api('/profiles/'+encodeURIComponent(profileId)+'/reveal-password',{method:'POST'});
  if(!password)throw new Error(dataLabel('Hồ sơ chưa lưu mật khẩu. Hãy lưu mật khẩu rồi thử lại.','Save a password in the profile before copying.'));
  return template.replace('<PASSWORD>',encodeURIComponent(password));
}
function modal(title,body,footer='',subtitle=''){
  $('#modal-content').innerHTML=`<div class="modal-header"><div><div class="eyebrow">${demo?uiText("CHẾ ĐỘ XEM THỬ"):'MONGODB MANAGER'}</div><h2>${title}</h2>${subtitle?`<p>${subtitle}</p>`:''}</div><button class="icon-button" data-act="modal-close" aria-label="${uiText("Đóng")}">×</button></div>${body}${footer?`<div class="modal-footer">${footer}</div>`:''}`;
  if(!$('#modal').open)$('#modal').showModal();
  const scrollBody=$('.modal-body',$('#modal'));if(scrollBody)scrollBody.scrollTop=0;
}
function confirmProfileDeletion(name,machineId){
  const dialog=document.createElement('dialog');
  dialog.className='delete-confirmation';
  dialog.setAttribute('aria-labelledby','delete-confirmation-title');
  dialog.innerHTML=`<form method="dialog"><div class="modal-header"><h2 id="delete-confirmation-title">${uiText("Xóa hồ sơ")}</h2></div><div class="modal-body"><p><strong>${esc(name)}</strong> · ${uiText("Hồ sơ sẽ được xóa khỏi ứng dụng. Dữ liệu và dịch vụ trên VPS vẫn giữ nguyên.")}</p></div><div class="modal-footer"><button class="button" value="cancel" autofocus>${uiText("Hủy")}</button><button class="button danger" value="delete">${uiText("Xoá")}</button></div></form>`;
  if(machineId){
    const status=dialog.querySelector('.modal-body p');
    const submit=dialog.querySelector('[value="delete"]');
    submit.disabled=true;
    status.textContent=dataLabel('Đang kiểm tra dịch vụ trên ','Checking service on ')+name+'…';
    api('/machines/'+machineId+'/delete-check').then(result=>{
      status.textContent=name+' · '+result.service+' · '+dataLabel('Đã dừng. Manager sẽ kiểm tra lại khi xác nhận xóa.','Stopped. Manager will check again on confirmation.');
      if(dialog.open)submit.disabled=false;
    }).catch(error=>{
      status.textContent=error.message;
      status.setAttribute('role','alert');
      const m=machines().find(x=>x.id===machineId);
      if(dialog.open&&(m?.mongo_endpoint||m?.profile_id||/replica set/i.test(error.message||''))){
        const go=document.createElement('button');
        go.type='button';
        go.className='button';
        go.dataset.tone='configure';
        go.innerHTML=icon('replica')+esc(dataLabel('Mở Replica Set','Open Replica Set'))+' →';
        go.onclick=async()=>{
          if(m?.profile_id&&m.profile_id!==selected){
            selected=m.profile_id;
            localStorage.setItem('mongo-manager-profile',selected);
            currentStatus=null;
          }
          dialog.close('cancel');
          if($('#modal').open)$('#modal').close();
          const q=m?.mongo_endpoint?('?member='+encodeURIComponent(m.mongo_endpoint)):'';
          location.hash='replica'+q;
          await render();
        };
        dialog.querySelector('.modal-footer').prepend(go);
      }
    });
  }
  document.body.append(dialog);
  return new Promise(resolve=>{
    dialog.addEventListener('close',()=>{
      const accepted=dialog.returnValue==='delete';
      dialog.remove();
      resolve(accepted);
    },{once:true});
    dialog.showModal();
  });
}
function markSavedPassword(input,path){
  input.dataset.savedPassword=path;input.placeholder='••••••••';
}
function savedPasswordControl(path){
  const label=uiText("Hiện mật khẩu");
  const copyLabel=dataLabel('Sao chép mật khẩu','Copy password');
  return `<span class="password-control saved-password-display"><input type="password" readonly tabindex="-1" placeholder="••••••••" aria-label="${uiText('Mật khẩu')}" data-saved-password="${esc(path)}"><button type="button" data-act="password-toggle" aria-pressed="false" aria-label="${label}" title="${label}">${icon('eye')}</button><button type="button" data-act="saved-password-copy" aria-label="${copyLabel}" title="${copyLabel}">${icon('copy')}</button></span>`;
}
function userPasswordPath(db,user){
  return '/profiles/'+profile().id+'/user-password?'+new URLSearchParams({database:db,username:user});
}
function passwordControl(input){
  const label=uiText("Hiện mật khẩu");
  return `<span class="password-control">${input}<button type="button" data-act="password-toggle" aria-pressed="false" aria-label="${label}" title="${label}">${icon('eye')}</button></span>`;
}
async function togglePassword(button){
  const input=button.previousElementSibling;
  const reveal=input.type==='password';
  if(reveal && !input.value && input.dataset.savedPassword){
    if(demo){
      input.value=demoSavedPassword(input.dataset.savedPassword);
    }else{
      button.disabled=true;
      const result=await api(input.dataset.savedPassword,{method:'POST'});
      if(!input.isConnected || button.closest('dialog')?.open===false)return;
      if(!input.value)input.value=result.password;
    }
  }
  if(!reveal&&input.readOnly)input.value='';
  input.type=reveal?'text':'password';
  button.setAttribute('aria-pressed',String(reveal));
  button.title=uiText(reveal?'Ẩn mật khẩu':'Hiện mật khẩu');
  button.setAttribute('aria-label',button.title);
}
function field(name,label,value='',type='text',help='',wide=false,options=[]){
  let input;
  if(type==='select')input=`<select name="${name}">${options.map(o=>`<option value="${esc(o.value??o)}" ${(o.value??o)===value?'selected':''}>${esc(o.label??o)}</option>`).join('')}</select>`;
  else if(type==='checkbox')input=`<input type="checkbox" name="${name}" ${value?'checked':''}>`;
  else if(type==='textarea')input=`<textarea name="${name}" ${name==='seeds'?'required':''}>${esc(value)}</textarea>`;
  else input=`<input name="${name}" type="${type}" value="${esc(value)}" ${type==='password'?'autocomplete="new-password"':''} ${['name','username','host','instance','advertise','replica_set','port','backup_id'].includes(name)?'required':''} ${type==='number'?'step="any"':''}>`;
  if(type==='password')input=passwordControl(input);
  return `<label class="field ${wide?'wide':''} ${type==='checkbox'?'checkbox':''}">${type==='checkbox'?input:''}<span>${label}</span>${type!=='checkbox'?input:''}${help?`<small>${help}</small>`:''}</label>`;
}
function showRecord(kind,record=null,draft={}){
  recordContext={kind,profileId:record?.profile_id||profile()?.id||'',id:record?.id,hasSSHPassword:!!record?.has_ssh_password,sshIndex:0};jobId=null;
  let fields='';
  if(kind==='profiles'){
    fields=field('name',uiText("Tên hiển thị"),record?.name||'','text','')
      +field('replica_set',uiText("Tên replica set"),record?.replica_set??'','text','')
      +field('seeds','Seed list',record?.seeds.join('\n')||'','textarea','',true)
      +field('username','Username MongoDB',record?.username||'')
      +field('password',uiText("Mật khẩu MongoDB"), '', 'password',record?uiText("Để trống để giữ mật khẩu đã lưu."):'')
      +field('auth_db','Auth database',record?.auth_db||'admin')
      +field('tls',uiText("Bật TLS"),record?.tls||false,'checkbox')
      +field('tls_ca',uiText("Đường dẫn CA (nếu dùng)"),record?.tls_ca||'','text',uiText("Để trống để dùng CA hệ thống."),true);
  }else{
    const mode=record?.mode==='local'?'local':'ssh';
    const endpoint=record?.mongo_endpoint||draft.mongo_endpoint||'';
    const [,mongoHost='',mongoPort='27017']=endpoint.match(/^(\[[^\]]+\]|[^:]+)(?::(\d+))?$/)||[];
    const address=mongoHost.replace(/^\[|\]$/g,'');
    const sshOverride=record?.host&&record.host!==address?record.host:'';
    const t=dataLabel;
    const arbiter=pendingJoin&&pendingJoinOptions.arbiter===true;
    fields=field('name',uiText("Tên máy chủ"),record?.name||nextMachineName(recordContext.profileId),'text',t('Để trống để tự đọc hostname.','Leave blank to detect the hostname.'))
      +field('service',uiText("Tên service"),record?.service||'mongod')
      +field('mongo_host',mode==='ssh'?t('Địa chỉ IP public','Public IP address'):t('Địa chỉ MongoDB','MongoDB address'),address)
      +field('mongo_port',t('Cổng MongoDB','MongoDB port'),mongoPort,'number')
      +field('votes','Votes',arbiter?1:Number(record?.votes??pendingJoinOptions?.votes??1),'select','',false,[0,1])
      +field('priority',uiText('Ưu tiên bầu primary'),arbiter?0:record?.priority??pendingJoinOptions?.priority??1,'number',arbiter?t('Arbiter chỉ bỏ phiếu.','An arbiter only votes.'):t('Áp dụng khi thêm Secondary.','Used when adding a secondary.'))
      +`<input type="hidden" name="mode" value="${mode}">`
      +field('user','User SSH',record?.user||'root')
      +field('port','Port SSH',record?.port||22,'number')
      +field('ssh_auth',uiText("Xác thực SSH"),record?.ssh_auth||draft.ssh_auth||'password','select','',false,[{value:'password',label:uiText("Mật khẩu SSH")},{value:'key',label:'SSH key / Agent'}])
      +field('ssh_password',uiText("Mật khẩu SSH"),'','password',record?.has_ssh_password?uiText("Đã lưu mật khẩu. Để trống để giữ nguyên."):'')
      +field('identity',uiText("SSH private key (tùy chọn)"),record?.identity||'','text',uiText("Để trống để dùng SSH agent hoặc ~/.ssh/config."))
      +`<details class="field wide" ${mode==='local'?'hidden':''} ${sshOverride?'open':''}><summary>${t('Địa chỉ SSH riêng','Separate SSH address')}</summary>
          ${field('host',t('Địa chỉ SSH (nếu khác)','SSH address (if different)'),sshOverride,'text',t('Để trống để dùng địa chỉ IP public ở trên.','Leave blank to use the public address above.'))}</details>`;
  }
  modal(record?uiText("Chỉnh sửa hồ sơ"):kind==='profiles'?uiText("Kết nối cụm MongoDB"):uiText("Thêm máy chủ"),`<form id="record-form"><div class="modal-body">${kind==='profiles'?'<div id="probe-result"></div>':''}<div id="form-error"></div><div class="form-grid" style="gap:10px 14px">${fields}</div>${kind==='profiles'?("<details class=\"cluster-ssh\" style=\"margin-top:10px\"><summary>"+uiText("SSH cho các VPS trong cụm (tùy chọn)")+"</summary><p>"+uiText("Tài khoản SSH dùng để đọc log, điều khiển service, cài đặt và xử lý trên VPS. Mỗi VPS có thông tin SSH riêng; tài khoản này khác tài khoản MongoDB ở trên. Lưu hồ sơ không tự chạy lệnh trên VPS.")+"</p><div id=\"cluster-ssh-list\"></div>")+button(uiText("Thêm VPS bằng SSH"),'cluster-ssh-add','plus')+' '+button(uiText("Lưu SSH"),'cluster-ssh-save')+("<p>"+uiText("Có thể lưu SSH trước để kiểm tra VPS khi MongoDB chưa kết nối được. Sau đó tiếp nhận cụm khi đã xử lý xong.")+"</p></details>"):''}</div><div class="modal-footer">${kind==='profiles'?button(uiText("Kiểm tra kết nối"),'profile-probe','','','data-tone="info"'):''}${kind==='machines'&&record?.mode==='ssh'&&record.ssh_auth==='password'&&!demo?sshKeyButton(record.id):''}${record?button(uiText("Xóa hồ sơ"),'record-delete','trash','danger'):''}${button(uiText("Hủy"),'modal-close')}<button class="button primary" type="submit">${icon('check')}${kind==='profiles'?uiText("Kiểm tra & lưu cụm"):uiText("Lưu hồ sơ")}</button></div></form>`,'',kind==='profiles'?uiText("Tiếp nhận cụm đang chạy: chỉ đọc và kiểm tra kết nối, không cài đặt hay khởi tạo lại."):uiText("Với mật khẩu SSH, Manager tự lưu khóa VPS ở lần kết nối đầu tiên. Với key/agent, cần thêm VPS vào known_hosts trước."));
  if(record?.has_password || record?.has_ssh_password){
    markSavedPassword($('#record-form .password-control input'),'/'+kind+'/'+record.id+'/reveal-password');
  }
  if(kind==='machines'){
    const {votes,priority}=$('#record-form').elements;
    priority.min=0;
    priority.max=1000;
    votes.disabled=pendingJoin&&pendingJoinOptions.arbiter===true;
    const syncPriority=()=>{priority.readOnly=votes.disabled||votes.value==='0';if(priority.readOnly)priority.value=0;};
    votes.addEventListener('change',syncPriority);
    syncPriority();
    hostnameField($('#record-form').elements.name,record);setupSshKeyDropzone($('#record-form'));syncSSHFields();$('#record-form').addEventListener('change',syncSSHFields);}
  // Anonymous MongoDB connections are valid.
  if(kind==='profiles'){
    const f=$('#record-form');
    const linked=machines().filter(m=>record?.id&&m.profile_id===record.id&&m.mode==='ssh');
    linked.forEach(addClusterSSH);
    const sum=$('.cluster-ssh > summary', f);
    if(sum&&linked.length)sum.textContent=uiText("SSH cho các VPS trong cụm (tùy chọn)")+` (${linked.length} VPS)`;
    f.elements.name.placeholder=uiText("Ví dụ: Production hoặc Staging");
    f.elements.replica_set.placeholder=uiText("Để trống để tự nhận diện");
    f.elements.seeds.rows=3;
    f.elements.seeds.placeholder="203.0.113.10:27017\n203.0.113.11:27017";
    const syncTls=()=>{
      const caField=f.elements.tls_ca?.closest('.field');
      if(caField)caField.hidden=!f.elements.tls.checked;
    };
    f.elements.tls.addEventListener('change',syncTls);
    syncTls();
    $('[name="username"]', f).removeAttribute('required');
    $('[name="replica_set"]', f).removeAttribute('required');
  }
}
function syncSSHFields(){
  const form=$('#record-form'); if(!form?.elements.ssh_auth)return;
  const remote=form.elements.mode.value==='ssh';
  const password=remote&&form.elements.ssh_auth.value==='password';
  for(const name of ['host','port','user','ssh_auth','identity','ssh_password']){
    const input=form.elements[name];
    const shown=remote&&(name==='identity'?!password:name==='ssh_password'?password:true);
    input.closest('.field').hidden=!shown; input.disabled=!shown;
    if(name==='host')input.required=false;
    if(name==='ssh_password')input.required=password&&!recordContext.hasSSHPassword;
  }
}
const schemas={
  mongo_upgrade:{title:dataLabel('Nâng cấp MongoDB','Upgrade MongoDB'),host:true,profile:true,note:dataLabel('Manager sẽ tìm bản mới nhất trong nhánh đã chọn và kiểm tra máy trước khi xác nhận.','Manager checks the latest package in the chosen series and verifies the host before confirmation.'),fields:[['series',uiText('Nhánh MongoDB'),'','select','',false,[]]]},
  arbiter_upgrade:{title:dataLabel("Nâng MongoDB trên arbiter","Upgrade arbiter MongoDB"),host:true,profile:true,fields:[]},
  preflight:{title:uiText("Kiểm tra môi trường"),host:true,fields:[]},
  logs:{title:uiText("Xem nhật ký dịch vụ"),host:true,fields:[]},
  install:{title:uiText("Cài MongoDB Community"),host:true,note:uiText("Cài mới bằng package chính thức. Nếu đã có mongod, tác vụ sẽ dừng và giữ nguyên phiên bản hiện tại."),fields:[['series',uiText("Nhánh MongoDB"),'','select','',false,[]]]},
  setup:{title:uiText("Tạo replica set một node"),host:true,note:uiText("Cần cài mongod và mongosh trước. Tạo service và đường dẫn riêng theo tên instance. Cụm mới dùng keyfile và mật khẩu, TLS tắt."),fields:[['instance',uiText("Tên instance"),'production','text',uiText("Chữ thường, số, dấu gạch ngang.")],['replica_set',uiText("Tên replica set"),'rs0'],['port','Port MongoDB',27017,'number'],['advertise',uiText("Địa chỉ quảng bá"),'', 'text',uiText("Nhập IP public hoặc DNS của VPS kèm port MongoDB, ví dụ mongo.example.com:27017.")],['bind_ip','Bind address','0.0.0.0','text',uiText("0.0.0.0 hoặc danh sách IP có 127.0.0.1. Firewall quản lý riêng."),true],['username',uiText("User quản trị"),'admin'],['password',uiText("Mật khẩu quản trị"),'','password',uiText("Ít nhất 12 ký tự.")]]},
  service:{
    title:dataLabel('Dịch vụ MongoDB trên máy chủ','MongoDB service on the host'),
    host:true,
    hostLabel:dataLabel('Máy chủ chạy MongoDB','MongoDB host'),
    note:dataLabel('Manager điều khiển dịch vụ MongoDB được ghi sau tên máy, ví dụ mongod. Dừng hoặc khởi động lại MongoDB có thể làm gián đoạn truy cập dữ liệu.', 'Manager controls the MongoDB service listed after the host name, for example mongod. Stopping or restarting MongoDB can interrupt data access.'),
    fields:[['operation','MongoDB','diagnose','select','',true,[
      {value:'diagnose',label:dataLabel('Chẩn đoán dịch vụ','Diagnose service')},
      {value:'repair_keyfile',label:dataLabel('Sửa quyền keyfile và khởi động instance Manager','Repair keyfile permissions and start Manager instance')},
      {value:'start',label:dataLabel('Khởi động MongoDB','Start MongoDB')},
      {value:'stop',label:dataLabel('Dừng MongoDB','Stop MongoDB')},
      {value:'restart',label:dataLabel('Khởi động lại MongoDB','Restart MongoDB')},
      {value:'enable',label:dataLabel('Bật tự chạy MongoDB khi máy chủ khởi động','Enable MongoDB at host boot')},
      {value:'disable',label:dataLabel('Tắt tự chạy MongoDB khi máy chủ khởi động','Disable MongoDB at host boot')}
    ]]]
  },
  add_member:{title:uiText("Thêm thành viên"),profile:true,note:uiText("Node đích phải chạy mongod với cùng replSetName và keyfile. Web thêm membership; không ghi đè cấu hình node đích. Chọn Votes và Ưu tiên khi thêm secondary."),fields:[['host',uiText("Địa chỉ node"),'','text',uiText("IP hoặc hostname:port"),true],['arbiter',uiText("Thêm dưới vai trò Arbiter"),false,'checkbox','',true]]},
  convert_role:{title:dataLabel('Đổi vai trò thành viên','Convert member role'),profile:true,note:dataLabel('Dừng mongod trên VPS đã chọn và thêm lại với thư mục dữ liệu mới.','Stop mongod on this VPS and rejoin with a fresh data directory.'),fields:[['host','Endpoint'],['role',dataLabel('Vai trò mới','New role')]]},
  remove_member:{title:uiText("Gỡ node khỏi cụm"),profile:true,note:uiText("Giữ nguyên dữ liệu trên máy đích. Gỡ bằng reconfig thông thường và kiểm tra quorum trước khi áp dụng."),fields:[['host',uiText("Node cần gỡ"),'','text','',true]]},
  member_options:{title:uiText("Sửa cấu hình member"),profile:true,fields:[['host',uiText("Địa chỉ node"),'','text','',true],['priority',uiText("Ưu tiên bầu primary"),1,'number',uiText("Giá trị cao hơn được ưu tiên. Đặt 0 để node không thể làm primary.")],['votes','Votes',1,'select','',false,[0,1]],['hidden','Hidden member',false,'checkbox',uiText("Hidden hoặc votes=0 cần priority=0."),true]]},
  step_down:{title:'Step down Primary',profile:true,note:uiText("Cần secondary sẵn sàng. Thao tác chờ primary mới, không force bầu chọn."),fields:[]},
  create_user:{title:uiText("Tạo user MongoDB"),profile:true,fields:[['username','Username',''],['database','Database','app'],['password',uiText("Mật khẩu"),'','password',uiText("Ít nhất 12 ký tự."),true],['role',uiText("Quyền"),'readWrite','select',uiText("Root / backup / clusterMonitor phải dùng database admin."),true,['readWrite','read','dbAdmin','backup','clusterMonitor','root']]]},
  password:{title:uiText("Đổi mật khẩu user"),profile:true,fields:[['username','Username',''],['database',uiText("Database xác thực"),'admin'],['password',uiText("Mật khẩu mới"),'','password',dataLabel('Hồ sơ kết nối được cập nhật khi đổi mật khẩu thành công.','The connection profile is updated after a successful password change.'),true]]},
  drop_user:{title:uiText("Xóa user"),profile:true,fields:[['username','Username',''],['database',uiText("Database xác thực"),'admin']]},
  write_concern:{title:uiText("Cấu hình Write Concern"),profile:true,note:uiText("w=1 chỉ yêu cầu primary xác nhận. Với Primary-Secondary-Arbiter, majority cần cả hai node dữ liệu để xác nhận ghi."),fields:[['w',uiText("Mức xác nhận ghi"),'majority','select','',true,[{value:'majority',label:'majority'},{value:'1',label:'w = 1'}]]]},
  backup:{title:uiText("Tạo bản backup"),host:true,profile:true,note:dataLabel('Chọn phạm vi dữ liệu của cụm đang mở.','Choose the data to copy from the current cluster.'),fields:[]},
  backups:{title:uiText("Danh sách backup trên máy"),host:true,fields:[]},
  restore:{title:uiText("Restore bản backup"),host:true,profile:true,note:dataLabel('Chọn máy chứa bản sao và cụm nhận dữ liệu.','Choose the archive host and the destination cluster.'),fields:[['backup_id',uiText("ID bản backup"),'','text',uiText("Lấy từ danh sách backup trên máy."),true],['drop',uiText("Xóa collection đích trước khi restore"),false,'checkbox',uiText("Mặc định tắt. Bật có thể mất dữ liệu hiện tại."),true]]},
  drop_database:{title:uiText("Xóa database"),profile:true,note:uiText("Xóa dữ liệu vĩnh viễn trên cụm được chọn. Không áp dụng cho admin, local hoặc config."),fields:[['database',uiText("Tên database"),'','text','',true]]},
  upgrade_check:{title:uiText("Kiểm tra nâng cấp lên 9.0"),profile:true,note:uiText("Chỉ đọc phiên bản, FCV và trạng thái cụm. Không thay binary hoặc nâng FCV."),fields:[]},
};
schemas.sync_backup={...schemas.backup,title:dataLabel('Đồng bộ ngay','Sync now'),note:dataLabel('Tạo backup mới từ nguồn, sau đó restore một lần sang cụm đích.','Create a fresh source backup, then restore it once to the destination.'),fields:[...schemas.backup.fields,schemas.restore.fields[1]]};
schemas.backup_schedule={...schemas.backup,title:dataLabel('Lịch backup','Backup schedule'),note:dataLabel('Lịch chạy theo giờ Việt Nam (UTC+7) khi dịch vụ MongoDB Manager hoạt động.','Runs on Vietnam time (UTC+7) while MongoDB Manager is running.')};
function backupScope(form,cluster,overrides){
  const picker=form.querySelector('[data-database-list]'),scope=form.elements.scope;
  const collections=form.querySelector('[data-collection-list]');
  const initial=overrides.collections||(overrides.collection?[overrides.collection]:[]);
  let names=[],request=0;
  function chooseDatabase(){
    const single=scope.value==='collections';
    picker.hidden=!single&&scope.value!=='selected';
    collections.hidden=!single;
    if(!single)request++;
    picker.innerHTML=single?field('collection_database','Database',overrides.databases?.[0]||'','select','',true,[{value:'',label:dataLabel('Chọn database','Choose a database')},...names]):
      names.map(name=>`<label><input type="checkbox" name="selected_database" value="${esc(name)}" ${overrides.databases?.includes(name)?'checked':''}> ${esc(name)}</label>`).join('');
    if(single)loadCollections();
  }
  async function loadCollections(){
    const db=form.elements.collection_database.value,seq=++request;
    collections.textContent=db?uiText('Đang tải…'):'';
    if(!db)return;
    try{
      const rows=demo?[{name:'users'},{name:'events'}]:await api('/profiles/'+cluster.id+'/query/namespaces?database='+encodeURIComponent(db));
      if(seq!==request||!form.isConnected)return;
      collections.innerHTML=rows.map(({name})=>`<label><input type="checkbox" name="selected_collection" value="${esc(name)}" ${db===overrides.databases?.[0]&&initial.includes(name)?'checked':''}> ${esc(name)}</label>`).join('')||dataLabel('Database chưa có collection.','No collections in this database.');
    }catch(e){if(seq===request)collections.textContent=e.message;}
  }
  scope.value=initial.length?'collections':overrides.application_only?'apps':overrides.databases?.length?'selected':overrides.application_only===false?'all':'apps';
  scope.onchange=chooseDatabase;
  picker.onchange=e=>{if(e.target.name==='collection_database')loadCollections();};
  chooseDatabase();
  const source=demo?Promise.resolve(['application','analytics','admin'].map(name=>({name}))):api('/profiles/'+cluster.id+'/query/databases');
  source.then(rows=>{names=rows.map(row=>row.name);chooseDatabase();}).catch(e=>{picker.textContent=e.message;});

}
schemas.ubuntu_upgrade={title:dataLabel('Nâng cấp Ubuntu','Upgrade Ubuntu'),host:true,
  note:dataLabel('Máy đã cài MongoDB sẽ dùng phiên bản đang chạy để kiểm tra kho gói.','For existing installations, package checks use the running MongoDB version.'),
  fields:[['target',dataLabel('Ubuntu đích','Target Ubuntu'),'auto','select','',false,
      []]]};
schemas.provision={...schemas.setup,title:uiText("Cài và tạo cụm mới"),note:uiText("Dành cho VPS chưa có cụm ở port này. Kiểm tra đích, cài package nếu thiếu, tạo keyfile và replica set, lưu hồ sơ và xác minh kết nối."),fields:[['series',uiText("Nhánh MongoDB"),'','select','',true,[]],...schemas.setup.fields]};
schemas.join_fresh={title:uiText("Kiểm tra VPS và thêm member"),host:true,profile:true,note:uiText("Mọi chế độ đều kiểm tra SSH, phiên bản và keyfile. Chế độ cài mới cần port/thư mục trống hoặc instance manager khớp cấu hình để tái sử dụng. Manager dùng SSH của primary hiện tại để đọc keyfile. Tài khoản MongoDB cần quyền getCmdLineOpts và quản lý cụm. Không tạo replica set/user riêng trên Secondary. Cụm TLS cần chuẩn bị node riêng."),fields:[['mode',uiText("Cách xử lý VPS"),'prepare','select',uiText("Cài khi thiếu; instance manager khớp cấu hình được tái sử dụng. Không tự cài đè dữ liệu."),true,[{value:'prepare',label:uiText("Kiểm tra và cài/cấu hình instance manager")},{value:'prepared',label:uiText("Kiểm tra node đã cấu hình sẵn (giữ nguyên)")},{value:'replace_empty',label:dataLabel('Dừng standalone trống để dùng lại cổng (giữ dữ liệu cũ)','Stop empty standalone to reuse its port (preserve old data)')}]],['arbiter',uiText("Thêm dưới vai trò Arbiter"),false,'checkbox',uiText("Bỏ chọn để thêm Secondary."),true],['target_keyfile',uiText("Keyfile trên node đã chuẩn bị"),'','text',uiText("Chỉ bắt buộc với chế độ node đã chuẩn bị; nhập đường dẫn thực tế để đối chiếu nguồn."),true],['instance',uiText("Tên instance mới"),'secondary'],['port','Port MongoDB',27017,'number'],['advertise',uiText("Địa chỉ MongoDB của VPS mới (tùy chọn)"),'','text',uiText("Để trống để dùng địa chỉ MongoDB đã lưu hoặc IP public của VPS cùng cổng đã chọn."),true],['bind_ip','Bind address','0.0.0.0','text',uiText("Kiểm tra firewall giữa các VPS trước khi chạy."),true]]};
for(const schema of [schemas.add_member,schemas.join_fresh]){
  schema.fields.push(['votes','Votes',1,'select','',false,[0,1]],
    ['priority',uiText("Ưu tiên bầu primary"),1,'number',uiText("Giá trị cao hơn được ưu tiên. Đặt 0 để node không thể làm primary.")]);
}
let releaseOptions, releaseTime=0;
async function loadReleaseOptions(){
  if(releaseOptions&&Date.now()-releaseTime<3600000)return;
  const data=await api('/releases');
  const series=Object.keys(data.supported).sort((a,b)=>b.localeCompare(a,undefined,{numeric:true}));
  releaseOptions={...data,series};releaseTime=Date.now()-(data.cached?3540000:0);
}
async function openAction(action,overrides={}){
  if(['mongo_upgrade','ubuntu_upgrade','install','provision'].includes(action)){
    try{await loadReleaseOptions();}catch(error){toast(error.message,true);return;}
    const branch=schemas[action].fields.find(f=>f[0]==='series');
    if(branch){branch[6]=releaseOptions.series;branch[2]=releaseOptions.series[0];}
    if(action==='ubuntu_upgrade'){
      const targets=Object.keys(releaseOptions.lts);
      schemas[action].fields.find(f=>f[0]==='target')[6]=[
        {value:'auto',label:overrides.series?dataLabel('Tự chọn LTS tương thích','Compatible LTS'):dataLabel('Bản LTS kế tiếp','Next LTS release')},
        ...Object.entries(releaseOptions.lts).filter(([code])=>targets.includes(code)).map(([value,v])=>({value,label:'Ubuntu '+v+' LTS'}))];
    }
  }
  jobId=null;const schema=schemas[action];
  if(schema.profile&&!profile()){toast(uiText("Thêm hồ sơ MongoDB trước khi thực hiện."));showRecord('profiles');return;}
  const cluster=profile();
  const joining=action==='join_fresh';
  if(joining&&!overrides.machine_id){
    pendingJoinOptions=overrides;
    pendingJoin=true;
    showRecord('machines',null,{ssh_auth:'password'});
    return;
  }
  const memberEndpoints=new Set(currentStatus?.members?.length?currentStatus.members.map(m=>m.host):cluster?.seeds||[]);
  const hosts=machines().filter(m=>joining
    ?m.mode==='ssh'&&(!m.profile_id||m.profile_id===cluster.id)&&!memberEndpoints.has(m.mongo_endpoint)
    :cluster?m.profile_id===cluster.id:!m.profile_id);
  const selectedHost=joining&&hosts.find(m=>m.id===overrides.machine_id);
  if(selectedHost)overrides={votes:selectedHost.votes??1,priority:selectedHost.priority??1,...overrides};
  if(joining&&overrides.machine_id&&!selectedHost){
    toast(dataLabel('VPS đã chọn không còn đủ điều kiện để thêm. Kiểm tra danh sách thành viên và hồ sơ SSH.','The selected VPS is no longer eligible. Check replica set membership and its SSH profile.'),true);
    return;
  }
  if(overrides.combined&&!hosts.some(m=>m.id===overrides.machine_id)){
    toast(dataLabel('Máy đã chọn không thuộc hồ sơ hiện tại. Chọn lại máy để nâng.','The selected server is outside the current profile. Select the server again.'),true);return;
  }
  if(schema.host&&!hosts.length){toast(uiText("Thêm máy thực thi trước khi thực hiện."));showRecord('machines');return;}
  actionContext={action,overrides,profileId:schema.profile?cluster.id:''};
  let fields='';
  const upgrade=['ubuntu_upgrade','mongo_upgrade'].includes(action);
  const upgradeHost=upgrade&&hosts.find(m=>m.id===overrides.machine_id);
  if(upgradeHost){
    fields+=`<input type="hidden" name="machine_id" value="${esc(upgradeHost.id)}"><div class="upgrade-host"><strong>${esc(upgradeHost.name)}</strong><span>${esc(upgradeHost.mongo_endpoint||upgradeHost.host||'localhost')}</span></div>`;
  }else if(selectedHost){
    fields+=`<input type="hidden" name="machine_id" value="${esc(selectedHost.id)}"><div class="field wide"><span>${dataLabel('VPS sẽ thêm vào cụm','VPS to add')}</span><strong>${esc(selectedHost.name)} · ${esc(selectedHost.host)}</strong></div>`;
  }else if(schema.host){
    fields+=field('machine_id',schema.hostLabel||uiText("Máy thực thi"),
      overrides.machine_id||hosts[0].id,'select','',true,
      hosts.map(m=>({value:m.id,label:`${m.name} · ${m.mode==='local'?'Local':`${m.user}@${m.host}`} · ${m.service}`})));
  }
  if(action==='backup_schedule'){
    const presets=[{value:'0 * * * *',label:dataLabel('Mỗi giờ','Hourly')},
      {value:'0 2 * * *',label:dataLabel('Hằng ngày lúc 02:00','Daily at 02:00')},
      {value:'0 2 * * 1',label:dataLabel('Thứ Hai lúc 02:00','Mondays at 02:00')}];
    const expression=overrides.cron||'0 2 * * *';
    fields+=field('frequency',dataLabel('Tần suất','Frequency'),presets.some(p=>p.value===expression)?expression:'custom','select','',false,
      [...presets,{value:'custom',label:dataLabel('Tùy chỉnh','Custom')}]);
    fields+=field('cron',dataLabel('Biểu thức cron','Cron expression'),overrides.cron||'0 2 * * *','text',dataLabel('0 2 * * * chạy hằng ngày lúc 02:00. */30 * * * * chạy mỗi 30 phút.','0 2 * * * runs daily at 02:00. */30 * * * * runs every 30 minutes.'),true);
  }
  if(['backup','sync_backup','backup_schedule'].includes(action)){
    fields+=field('scope',dataLabel('Phạm vi backup','Backup scope'),'all','select','',true,[
      {value:'apps',label:dataLabel('Tất cả database ứng dụng','All application databases')},{value:'all',label:dataLabel('Toàn bộ cụm','Entire cluster')},{value:'selected',label:dataLabel('Chọn database','Select databases')},{value:'collections',label:dataLabel('Chọn collection trong database','Select collections in a database')}]);
    fields+='<div class="backup-database-list wide" data-database-list></div><div class="backup-database-list wide" data-collection-list hidden></div>';
  }
  if(action==='restore'||action==='sync_backup'){
    const targets=profiles().filter(p=>action==='restore'||p.id!==cluster.id);
    if(!targets.length){
      modal(dataLabel('Đồng bộ sang cụm khác','Sync to another cluster'),`<div class="modal-body">${dataLabel('Đồng bộ tạo backup mới rồi khôi phục sang một cụm MongoDB độc lập. Các node primary và secondary trong cùng replica set đã tự đồng bộ với nhau. Thêm kết nối tới cụm nhận dữ liệu để tiếp tục.','Sync creates a new backup and restores it to a separate MongoDB cluster. Members of one replica set already replicate automatically. Add the receiving cluster to continue.')}</div>`,button(uiText('Đóng'),'modal-close')+button(dataLabel('Thêm cụm đích','Add destination cluster'),'profile-new','','primary'));return;
    }
    const options=targets.map(p=>({label:p.name,value:p.id}));
    if(action==='restore'){
      for(const m of machines().filter(m=>m.mongo_endpoint&&targets.some(p=>p.id===m.profile_id))){
        options.push({value:'machine:'+m.id,label:m.name+' · '+m.mongo_endpoint});
      }
      options.unshift({value:'',label:dataLabel('Chọn cụm hoặc máy nhận dữ liệu','Choose a destination cluster or server')});
    }
    fields+=field('destination_id',action==='restore'?dataLabel('Restore vào','Restore to'):dataLabel('Cụm đích','Destination cluster'),overrides.destination_id||(action==='restore'?'':targets[0].id),'select',action==='restore'?dataLabel('Chọn cụm để tự tìm primary, hoặc chọn máy để ghi trực tiếp vào MongoDB trên máy đó. Primary sẽ sao chép thay đổi sang các secondary.','Choose a cluster for primary discovery or a server for a direct write. A primary replicates changes to its secondaries.'):'',true,options);
  }
  if(action==='add_member'){
    const activeHosts=new Set((currentStatus?.members||[]).map(m=>m.host));
    const savedNodes=machines().map(m=>{
      const ep=m.mongo_endpoint||(m.host?(m.host.includes(':')?'['+m.host+']':m.host)+':27017':'');
      return ep&&!activeHosts.has(ep)?{id:m.id,name:m.name,ep,same:m.profile_id===cluster?.id}:null;
    }).filter(Boolean).sort((a,b)=>(b.same-a.same)||a.name.localeCompare(b.name,undefined,{numeric:true,sensitivity:'base'}));
    if(savedNodes.length){
      const curHost=overrides.host||'';
      const opts=`<option value="">${esc(dataLabel('-- Chọn máy chủ hoặc nhập địa chỉ bên dưới --','-- Select a saved server or enter address below --'))}</option>`+savedNodes.map(n=>`<option value="${esc(n.ep)}" ${n.ep===curHost?'selected':''}>${esc(n.name+' · '+n.ep)}</option>`).join('');
      fields+=`<label class="field wide"><span>${esc(dataLabel('Chọn nhanh từ Máy chủ đã lưu','Quick-pick from saved servers'))}</span><select id="add-member-picker">${opts}</select></label>`;
    }
  }
  for(const entry of schema.fields){const f=[...entry];if(overrides[f[0]]!==undefined)f[2]=overrides[f[0]];fields+=field(...f);}
  const heading=overrides.combined?(action==='ubuntu_upgrade'?dataLabel('Nâng cả hai · 1/2 · Ubuntu','Upgrade both · 1/2 · Ubuntu'):dataLabel('Nâng cả hai · 2/2 · MongoDB','Upgrade both · 2/2 · MongoDB')):schema.title;
  modal(heading,`<form id="action-form" class="${upgrade?'upgrade-form':''}"><div class="modal-body">${schema.fields.some(f=>f[0]==='series')&&releaseOptions?.cached?`<div class="callout">${dataLabel('Đang dùng danh mục đã lưu do nguồn phát hành tạm thời không truy cập được.','Showing saved releases because the official feed is unavailable.')}</div>`:''}${schema.note&&!upgrade?`<div class="callout">${schema.note}</div>`:''}<div class="form-grid">${fields}</div><div id="form-error"></div></div><div class="modal-footer">${['add_member','join_fresh'].includes(action)?button(dataLabel('Cấu hình SSH cho VPS','Configure VPS SSH'),'node-ssh-new','server'):''}${action==='add_member'?button(dataLabel('Tự lấy keyfile từ Primary','Copy keyfile from Primary'),'node-auto-keyfile','key'):''}${action==='install'?button(dataLabel('Kiểm tra Ubuntu','Check Ubuntu'),'ubuntu-from-install'):''}${action==='backup_schedule'&&currentSchedule()?.enabled?button(dataLabel('Tạm dừng lịch','Pause schedule'),'schedule-pause'):''}${button(uiText("Hủy"),'modal-close')}<button class="button primary" type="submit">${upgrade?dataLabel('Xem kế hoạch nâng','Preview upgrade') : action==='backup_schedule'?dataLabel('Lưu và bật lịch','Save and enable'):uiText("Xem lại thao tác →")}</button></div></form>`);
  const form=$('#action-form');
  if((action==='password'||action==='create_user')&&form.elements.password){
    form.elements.password.required=true;
  }
  const nodePicker=$('#add-member-picker',form);
  if(nodePicker&&form.elements.host){
    nodePicker.onchange=()=>{if(nodePicker.value)form.elements.host.value=nodePicker.value;};
    form.elements.host.addEventListener('input',()=>{
      const v=form.elements.host.value.trim();
      nodePicker.value=Array.from(nodePicker.options).some(o=>o.value===v)?v:'';
    });
  }
  if(form.elements.frequency){
    const {frequency,cron}=form.elements;
    frequency.onchange=()=>{if(frequency.value==='custom')cron.focus();else cron.value=frequency.value;};
    cron.oninput=()=>{frequency.value=Array.from(frequency.options).some(o=>o.value===cron.value)?cron.value:'custom';};
  }
  if(action==='restore'){
    form.elements.destination_id.required=true;
    const machine=form.elements.machine_id;
    for(const option of Array.from(machine.options))if(option.value!==machine.value)option.remove();
    machine.closest('label').querySelector('span').textContent=dataLabel('Máy đang lưu bản backup','Backup storage host');
    const id=form.elements.backup_id;
    if(overrides.backup_id)id.readOnly=true;
    else{
      const picker=document.createElement('select');picker.name='backup_id';picker.required=true;
      picker.add(new Option(dataLabel('Chọn bản backup','Select a backup'),''));
      for(const b of backupItems)picker.add(new Option(formatDate(b.time)+' · '+b.id,b.id));
      id.replaceWith(picker);
    }
  }
  if(form.elements.scope)backupScope(form,cluster,overrides);
  if(joining){
    const {machine_id,advertise,port}=form.elements;
    advertise.required=false;
    let previous=null;
    const fillEndpoint=()=>{
      const endpoint=hosts.find(m=>m.id===machine_id.value)?.mongo_endpoint||'';
      if(!advertise.value||advertise.value===previous){
        advertise.value=endpoint;
        const savedPort=endpoint.match(/:(\d+)$/)?.[1];
        if(savedPort)port.value=savedPort;
      }
      previous=endpoint;
    };
    fillEndpoint();
    machine_id.addEventListener('change',fillEndpoint);
  }
  const fill=()=>{
    if(form.elements.arbiter && form.elements.votes){
      const {arbiter,votes,priority}=form.elements;
      if(arbiter.checked)votes.value='1';
      votes.disabled=arbiter.checked;
      priority.readOnly=arbiter.checked||votes.value==='0';
      if(priority.readOnly)priority.value='0';
      priority.min=0;priority.max=1000;
    }
    if(form.elements.target_keyfile){const prepared=form.elements.mode?.value==='prepared';form.elements.target_keyfile.closest('.field').hidden=!prepared;form.elements.target_keyfile.disabled=!prepared;form.elements.target_keyfile.required=prepared;}
  };fill();form.addEventListener('change',fill);
}
function formError(error){const target=$('#form-error');if(target)target.innerHTML=`<div class="form-error">${esc(error.message||error)}</div>`;else toast(error.message||error,true);}
async function followBusyJob(error){
  if(!error.busy)return false;
  let id=error.activeJob;
  if(!id){
    const latest=await api('/state');
    id=latest.jobs.find(j=>['queued','running'].includes(j.status))?.id;
  }
  if(!id)return false;
  await openJob(id);
  return true;
}
async function activeUpgrade(id,action){
  if(!demo){
    const active=await api('/machines/'+encodeURIComponent(id)+'/active-upgrade?action='+action);
    if(active||action!=='mongo_upgrade')return active;
    // Managers serving an already-running install may still use the earlier endpoint.
    return (await api('/state')).jobs.find(j=>j.machine_id===id&&j.action==='install'&&['queued','running'].includes(j.status));
  }
  const kinds=action==='mongo_upgrade'?['mongo_upgrade','arbiter_upgrade','install']:['ubuntu_upgrade'];
  return demoJobs.find(j=>j.machine_id===id&&kinds.includes(j.action)&&['running','queued'].includes(j.status));
}
function combinedKey(machineId){return 'upgrade-both:'+demo+':'+machineId;}
function rememberCombinedJob(job){
  if(actionContext?.overrides.combined && job.action==='mongo_upgrade')localStorage.removeItem(combinedKey(actionContext.overrides.machine_id));
  if(actionContext?.overrides.combined && job.action==='ubuntu_upgrade')
    localStorage.setItem(combinedKey(job.machine_id),job.id);
}
function nextMongoButton(machineId){
  return button(dataLabel('Tiếp tục nâng MongoDB','Continue to MongoDB'),'combined-mongo','db','primary',`data-id="${esc(machineId)}"`);
}
async function runPlan(action,plan,confirmation){
  if(demo){
    const result=action==='backups'?[{id:'a'.repeat(32),time:new Date().toISOString(),source:'Production',database:uiText("Tất cả"),size:2.4*1024**3,verified_restore:false}]:{demo:true,message:uiText("Mô phỏng hoàn tất. Không thay đổi máy chủ.")};
    if(action==='ubuntu_upgrade')Object.assign(result,{series:plan.ubuntu.series,version:plan.ubuntu.version});
    if(action==='backups')for(const item of result)Object.assign(item,{source_id:profile()?.id,machine_id:actionContext.overrides.machine_id,databases:[]});
    if(action==='password'&&actionContext?.overrides?.password){
      demoUserPasswords.set(`${actionContext.overrides.database||'admin'}:${actionContext.overrides.username||''}`,actionContext.overrides.password);
    }
    const job={id:'demo-'+Date.now(),action:action,label:plan.label,target:plan.target,status:'succeeded',created_at:new Date().toISOString(),events:[{time:new Date().toISOString(),message:uiText("Đây là tác vụ minh họa, không thực thi lệnh.")}],result};
    if(action==='ubuntu_upgrade')Object.assign(job,{machine_id:actionContext.overrides.machine_id,series:plan.ubuntu.series});
    rememberCombinedJob(job);demoJobs.unshift(job);if(job.action==='backups')backupItems=result;showJob(job);updateChrome();return;
  }
  const payload={plan_id:plan.id,confirmation};
  if(['mongo_upgrade','ubuntu_upgrade'].includes(action))payload.backup_confirmed=!!$('#modal [name=backup_confirmed]')?.checked;
  try{const job=await api('/jobs',{method:'POST',body:JSON.stringify(payload)});rememberCombinedJob(job);showJob(job);}
  catch(error){if(await followBusyJob(error))return;throw error;}
  await refreshState();
}
async function runMachineRead(machineId, action){
  const machine=machines().find(item=>item.id===machineId);
  if(!machine)return;
  const plan=demo?{label:schemas[action].title,target:machine.name,params:{},notices:[],confirmation:''}:
    await api('/plans',{method:'POST',body:JSON.stringify({action,machine_id:machineId,profile_id:'',params:{}})});
  await runPlan(action,plan,'');
}
async function followPackageActivity(plan,id=actionContext.overrides.machine_id,initial=null){
  if(!plan.package_wait)return;
  const panel=document.createElement('div');
  panel.className='callout';
  panel.setAttribute('role','status');
  $('#modal .modal-body').append(panel);
  while(panel.isConnected&&$('#modal').open){
    try{
      const state=initial||await api('/machines/'+encodeURIComponent(id)+'/package-activity');
      initial=null;
      panel.textContent=[state.processes.join(', ')||dataLabel('APT đang rảnh','APT idle'),
        state.pending?dataLabel('Còn gói chờ cấu hình','Package configuration pending'):'',
        state.detail].filter(Boolean).join(' · ');
      if(!state.pending&&!state.processes.length)break;
    }catch(error){panel.textContent=error.message;}
    await new Promise(resolve=>setTimeout(resolve,5000));
  }
}
function showPreview(plan){
  previewPlan=plan;
  const schema=schemas[actionContext.action];
  const labels={application_only:dataLabel('Tất cả database ứng dụng','All application databases'),databases:dataLabel('Database nguồn','Source databases'),destination_id:dataLabel('Cụm đích','Destination cluster'),...Object.fromEntries(schema.fields.map(f=>[f[0],f[1]]))};
  if(plan.already_current){
    if(actionContext.overrides.combined)localStorage.removeItem(combinedKey(actionContext.overrides.machine_id));
    modal(dataLabel('MongoDB đã cập nhật','MongoDB is up to date'),`<div class="modal-body"><strong>${esc(plan.target)}</strong><p>${esc(dataLabel('Phiên bản đã cài khớp với bản mới nhất trong kho của nhánh đã chọn.','The installed version matches the latest package in this series.'))}</p><p>${plan.notices.map(esc).join('<br>')}</p></div>`,button(uiText('Đóng'),'modal-close'));
    return;
  }
  if(plan.install_required){
    modal(dataLabel('Chưa cài MongoDB','MongoDB is not installed'),
      `<div class="modal-body"><strong>${esc(plan.target)}</strong><p>${dataLabel('Máy chưa có mongod. Bạn có thể xem kế hoạch cài MongoDB Community trên máy này.','This server has no mongod installation. You can preview a MongoDB Community installation on this server.')}</p></div>`,
      button(uiText('Đóng'),'modal-close')+button(dataLabel('Xem kế hoạch cài','Preview installation'),'mongo-install-preview','db','primary'));
    return;
  }
  if(plan.install_blocked){
    modal(uiText('Cài MongoDB'),`<div class="modal-body"><strong>${esc(plan.target)}</strong><p>${esc(plan.install_blocked)}</p></div>`,
      button(uiText('Quay lại'),'action-back')+button(dataLabel('Quản lý Ubuntu','Manage Ubuntu'),'ubuntu-install-plan','server','primary'));
    return;
  }
  if(plan.ubuntu){
    const i=plan.ubuntu;
    const back=button(uiText('Quay lại'),'action-back');
    const confirm=!i.blocked&&i.path.length&&i.version?field('backup_confirmed',dataLabel('Tôi đã có bản sao lưu có thể phục hồi','I have a recoverable backup'),false,'checkbox'):'';
    const rows=[
      [dataLabel('Ubuntu hiện tại','Current Ubuntu'),i.os],
      [dataLabel('Kiến trúc CPU','CPU architecture'),i.arch],
      ...(i.version||i.series?[[i.version?dataLabel('MongoDB đã cài','Installed MongoDB'):dataLabel('MongoDB dự định cài','Planned MongoDB'),i.version||i.series]]:[]),
      ...(i.service_state?[[dataLabel('Trạng thái dịch vụ','Service status'),i.service_state]]:[]),
      [dataLabel('Lộ trình Ubuntu','Ubuntu release path'),i.route||dataLabel('Chưa xác minh','Unverified')]];
    const summary=rows.map(([label,value])=>`<div class="review-row"><span>${label}</span><strong>${esc(value)}</strong></div>`).join('');
    modal(dataLabel('Ubuntu trên ','Ubuntu on ')+esc(plan.target),`<div class="modal-body"><div class="review-params">${summary}</div><div class="callout">${plan.notices.map(esc).join('<br>')}</div>${confirm}<div id="form-error"></div></div>`,
      back+(!i.blocked&&!i.path.length&&actionContext.overrides.combined?nextMongoButton(actionContext.overrides.machine_id):!i.blocked&&i.path.length?button(dataLabel('Nâng Ubuntu','Upgrade Ubuntu'),'action-apply','arrow','primary'):button(uiText('Đóng'),'modal-close')));
    followPackageActivity(plan);
    return;
  }
  if(actionContext.action==='convert_role'){
    const {host,role}=plan.params;
    const secondary=role==='SECONDARY';
    const source=secondary?'ARBITER':'SECONDARY';
    const title=dataLabel('Xác nhận chuyển sang ','Confirm conversion to ')+role;
    const details=secondary
      ?dataLabel('Secondary sẽ đồng bộ lại dữ liệu của cụm từ đầu.','The secondary will perform a full initial sync.')
      :dataLabel('Arbiter chỉ bỏ phiếu. Cụm sẽ có ít hơn một bản sao dữ liệu đang hoạt động.','The arbiter only votes. The cluster will have one fewer active data copy.');
    const note=dataLabel('Manager sẽ kiểm tra quorum, dừng mongod trên VPS này và giữ thư mục dữ liệu cũ.','Manager will check quorum, stop mongod on this VPS and retain the old data directory.');
    const submit=demo?uiText('Chạy mô phỏng'):dataLabel('Chuyển sang ','Convert to ')+role;
    modal(title,`<div class="modal-body"><div class="review-params"><div class="review-row"><span>${uiText('Endpoint')}</span><strong>${esc(host)}</strong></div><div class="review-row"><span>${esc(plan.target)}</span><strong>${source} → ${esc(role)}</strong></div></div><p>${note} ${details}</p><div id="form-error"></div></div>`,
      button(uiText('Hủy'),'modal-close')+button(submit,'action-apply','check','primary'));
    return;
  }
  let electionPicker='';
  if(actionContext.action==='step_down'){
    const options=[{value:'',label:uiText("Để MongoDB tự bầu")}];
    for(const m of currentStatus?.members||[]){
      if(m.state==='SECONDARY'&&m.health===1&&m.votes===1&&m.priority>0){
        const key=JSON.stringify(['mongo-manager-member',demo,actionContext.profileId,m.id,m.host]);
        const name=machines().find(v=>v.profile_id===actionContext.profileId&&v.mongo_endpoint===m.host)?.name||localStorage.getItem(key)||unlinkedVpsName(m.host);
        options.push({value:m.host,label:name?name+' · '+m.host:m.host});
      }
    }
    electionPicker=field('next_primary',uiText("Primary mong muốn"),'','select',uiText("Chỉ secondary khỏe có Votes = 1 và Ưu tiên > 0 mới xuất hiện."),true,options);
  }
  const repairNotice=actionContext.action==='service'&&plan.params.operation==='repair_keyfile'
    ? '<div class="callout">'+esc(dataLabel('Manager sẽ đặt quyền keyfile thành 0400 rồi khởi động dịch vụ đang dừng.','Manager will set the keyfile mode to 0400 and start the stopped service.'))+'</div>'
    : '';
  const hasRemoveSsh=actionContext.action==='remove_member'&&machines().some(m=>m.profile_id===actionContext.profileId&&m.mongo_endpoint===plan.params.host&&m.mode==='ssh');
  const removeStopOption=hasRemoveSsh
    ? `<div style="margin:12px 0">${field('stop_service',dataLabel('Dừng mongod và tắt tự khởi động trên VPS trước khi gỡ','Stop mongod and disable autostart on VPS before removing'),plan.params.stop_service!==false,'checkbox',dataLabel('Bỏ chọn nếu muốn giữ dịch vụ mongod đang chạy để thêm lại nhanh sau đó.','Uncheck to keep mongod running for quick re-adding later.'),true)}</div>`
    : '';
  modal(uiText("Xác nhận thao tác"),`<div class="modal-body${electionPicker?' step-down-review':''}"><div class="review-params"><div class="review-row"><span>${uiText("Tác vụ")}</span><span>${esc(plan.label)}</span></div><div class="review-row"><span>${uiText("Máy / cụm đích")}</span><span>${esc(plan.target)}</span></div>${Object.entries(plan.params).filter(([k])=>k!=='stop_service').map(([k,v])=>`<div class="review-row"><span>${esc(labels[k]||k)}</span><span>${esc(k==='password'?(actionContext?.overrides?.password||v):k==='operation'&&actionContext.action==='service'?(schema.fields[0][6].find(option=>option.value===v)?.label||v):k==='destination_id'?(profiles().find(p=>p.id===v)?.name||v):k==='databases'?(v.join(', ')||uiText('Tất cả')):typeof v==='boolean'?(v?uiText("Bật"):uiText("Tắt")):v||'—')}</span></div>`).join('')}</div>${actionContext.action==='mongo_upgrade'?field('backup_confirmed',dataLabel('Tôi đã có bản sao lưu có thể phục hồi','I have a recoverable backup'),false,'checkbox'):''}${removeStopOption}${electionPicker}${repairNotice}${plan.notices.map(n=>`<div class="callout">${esc(n)}</div>`).join('')}${demo?("<div class=\"callout neutral\">"+uiText("Đây là mô phỏng. Không có lệnh nào được gửi đến máy chủ.")+"</div>"):''}<div id="form-error"></div></div>`,(['remove_member','step_down','arbiter_upgrade'].includes(actionContext.action)?button(uiText("Hủy"),'modal-close'):button(uiText("Quay lại"),'action-back'))+button(demo?uiText("Chạy mô phỏng"):uiText("Thực hiện"),'action-apply','check','primary'));
  followPackageActivity(plan);
}
function sshKeyButton(id){
  return button(dataLabel('Xác minh khóa SSH','Verify SSH host key'),'ssh-key','shield','',`data-id="${esc(id)}"`);
}
async function verifySSHKey(id){
  const fromCatalog=currentRoute==='backup'&&selectedArchiveHost()?.id===id;
  const path='/machines/'+id+'/ssh-key';
  const key=await api(path);
  jobId=null;
  modal(dataLabel('Xác minh khóa SSH','Verify SSH host key'),
    `<div class="modal-body"><strong>${esc(key.host)} · ${esc(key.port)}</strong><p>${dataLabel('So sánh fingerprint bên dưới với khóa cùng loại trong console VPS.','Compare this fingerprint with the same key type in the VPS console.')}</p><p><code>${esc(key.algorithm)} ${esc(key.fingerprint)}</code></p><div id="form-error"></div></div>`,
    button(uiText('Hủy'),'modal-close')+button(dataLabel('Khớp, lưu khóa','Fingerprint matches, save'),'ssh-key-save','check','primary'));
  const save=$('[data-act="ssh-key-save"]');
  save.onclick=async()=>{
    save.disabled=true;
    try{
      await api(path,{method:'POST',body:JSON.stringify({fingerprint:key.fingerprint})});
      if(save.isConnected){
        $('#modal').close();
        if(fromCatalog&&currentRoute==='backup'&&selectedArchiveHost()?.id===id)await render();
        else await runMachineRead(id,'preflight');
      }
    }
    catch(error){if(save.isConnected){formError(error);save.disabled=false;}else toast(error.message,true);}
  };
}
let installSample=null;
function showJob(job){
  const index=demo?-1:state.jobs.findIndex(item=>item.id===job.id);
  if(!demo&&index>=0&&JSON.stringify(state.jobs[index])!==JSON.stringify(job)){
    state.jobs[index]=job;
    window.zmUiCache?.set('mongo:state',state);
    if(currentRoute==='jobs')$('#content').innerHTML=jobsPage();
  }
  const terminal=$('#modal .terminal');
  const sameJob=jobId===job.id&&terminal&&$('#modal').open;
  const top=sameJob?terminal.scrollTop:0;
  const follow=!sameJob||terminal.scrollHeight-terminal.clientHeight-top<8;
  const revision=JSON.stringify([job.id,job.status,job.events.length,job.events.at(-1),job.upgrade_progress,['install','ubuntu_upgrade','mongo_upgrade','arbiter_upgrade'].includes(job.action)&&job.status==='running'?Math.floor(Date.now()/10000):0]);
  if(sameJob&&terminal.dataset.revision===revision)return;
  jobId=job.id;
  if(!demo){sessionStorage.setItem('mongo-open-job',job.id);sessionStorage.removeItem('mongo-dismissed-job');}
  if(job.status==='succeeded'&&job.action==='backup'&&job.result?.archives&&job.profile_id===profile()?.id){
    const archive=job.result;
    backupItems=[archive,...backupItems.filter(b=>b.id!==archive.id&&b.machine_id===archive.machine_id)].sort((a,b)=>b.time.localeCompare(a.time));
  }
  if(job.action==='backups'&&job.status==='succeeded'&&job.profile_id===profile()?.id&&Array.isArray(job.result)){
    catalogLoading=false;catalogError='';backupItems=job.result;
    backupListedHost={name:job.target,id:job.machine_id||job.result[0]?.machine_id};
    modal(esc(job.label),`<div class="modal-body"><p>${esc(job.target)} · ${job.result.length} backup</p>${backupCatalog()}</div>`,button(uiText('Đóng'),'modal-close'));
    return;
  }
  const running=['queued','running'].includes(job.status);
  let timing='';
  if(running&&['add_member','join_fresh'].includes(job.action)&&job.events.length){
    timing='<div class="callout neutral">'+esc(job.events.at(-1).message)+'</div>';
  }
  if(['install','ubuntu_upgrade','mongo_upgrade','arbiter_upgrade'].includes(job.action)){
    const status=job.upgrade_progress||{};
    const duration=seconds=>Math.floor(seconds/60)+'m '+Math.floor(seconds%60)+'s';
    const elapsed=Math.max(0,((Date.parse(job.finished_at)||Date.now())-Date.parse(job.started_at||job.created_at))/1000);
    const rows=[[dataLabel('Đã chạy','Elapsed'),duration(elapsed)]];
    if(running){
      const stale=status.ssh_waiting || (status.checked_at && Date.now()/1000-status.checked_at>35);
      if(status.ssh_waiting)rows.push(['SSH',dataLabel('Đang kết nối lại','Reconnecting')+' · '+new Date(status.ssh_attempt_at*1000).toLocaleTimeString()]);
      else if(job.action==='ubuntu_upgrade'&&status.checked_at&&!stale)rows.push(['SSH',dataLabel('Đã kết nối','Connected')]);
      if(stale)rows.push([dataLabel('Trạng thái theo dõi','Monitor status'),dataLabel('Đang chờ dữ liệu mới từ VPS','Waiting for an update from the host')]);
      const aptPhase=status.apt_phase==='dlstatus'?dataLabel('Tải gói APT','APT download'):status.apt_phase==='pmstatus'?dataLabel('Cài và cấu hình gói','Install and configure packages'):'';
      if(aptPhase)rows.push([aptPhase,status.percent+'%']);
      rows.push([stale?dataLabel('Chặng ghi nhận gần nhất','Last observed phase'):dataLabel('Chặng hiện tại','Current phase'),status.phase||job.events.at(-1)?.message||'…']);
      if(status.bytes_total)rows.push([status.package||'APT',Math.floor(status.bytes_done/1000000)+' / '+Math.ceil(status.bytes_total/1000000)+' MB']);
      if(status.packages_total)rows.push([status.downloading?dataLabel('Đã tải','Downloaded'):status.configuring?dataLabel('Bước giải nén và cấu hình','Unpack and configure steps'):dataLabel('Đã cấu hình','Configured'),status.packages_done+' / '+status.packages_total]);
      rows.push([dataLabel('Còn lại (ước tính)','Estimated remaining'),!stale&&Number.isFinite(status.eta_seconds)?duration(status.eta_seconds)+' · '+(aptPhase|| (status.downloading?dataLabel('tải gói Ubuntu','Ubuntu downloads'):status.packages_total?dataLabel('cấu hình gói','package configuration'):dataLabel('gói đang tải','current package'))):dataLabel('Chưa đủ dữ liệu','Not enough data')]);
      if(status.detail)rows.push([dataLabel('Mới nhất','Latest'),status.detail]);
      if(status.checked_at)rows.push([dataLabel('Kiểm tra lúc','Last checked'),new Date(status.checked_at*1000).toLocaleTimeString()]);
    }
    timing='<div class="review-params">'+rows.map(([key,val])=>`<div class="review-row"><span>${esc(key)}</span><strong>${esc(val)}</strong></div>`).join('')+'</div>';
  }
  let footer=button(dataLabel('Sao chép','Copy'),'job-copy','copy','',`data-id="${esc(job.id)}"`)+button(uiText('Đóng'),'modal-close');
  if(job.action==='preflight'&&job.status==='failed'&&job.error?.includes('Chưa có khóa của'))footer+=sshKeyButton(job.machine_id);
  if(job.action==='ubuntu_upgrade'&&!running){
    const action=job.status==='failed'?'ubuntu-verify':'ubuntu-recheck';
    const attrs=`data-job="${esc(job.id)}" data-id="${esc(job.machine_id)}"`;
    if(job.status==='succeeded'&&localStorage.getItem(combinedKey(job.machine_id))===job.id)footer+=nextMongoButton(job.machine_id);
    footer+=button(dataLabel('Kiểm tra lại Ubuntu','Check Ubuntu again'),action,'','',attrs);
  }
  modal(esc(job.label),`${running?'<div class="progress-track"><i></i></div>':''}<div class="modal-body job-detail"><div class="actions">${jobBadge(job)}<span class="mono">${jobTarget(job)}</span>${job.runner_name?'<span>'+dataLabel('Thực thi từ','Runner')+' · '+esc(job.runner_name)+'</span>':''}</div>${timing}${job.error?errorBox(job.error):''}<pre class="terminal">${job.events.map(e=>`<small>${esc(formatDate(e.time))}</small>  ${esc(e.message)}`).join('\n')||uiText("Đang chờ tác vụ…")}</pre>${job.result?`<div><div class="notice-label">${uiText("Kết quả")}</div><pre>${esc(typeof job.result==='string'?job.result:JSON.stringify(job.result,null,2))}</pre></div>`:''}</div>`,footer);
  if(running&&!demo&&job.action==='install'&&!job.upgrade_progress?.apt_phase){
    const detail=document.createElement('div');
    detail.className='callout neutral';
    $('#modal .review-params').after(detail);
    detail.textContent=dataLabel('Đang đọc hoạt động APT trên VPS…','Reading APT activity on the server…');
    api('/machines/'+encodeURIComponent(job.machine_id)+'/package-activity').then(activity=>{
      if(!detail.isConnected)return;
      const dl=activity.download;
      if(dl){
        const now=Date.now()/1000, previous=installSample;
        const bytes=n=>(n/1048576).toFixed(1)+' MiB';
        detail.textContent=[dataLabel('Đang tải','Downloading'),dl.package,bytes(dl.bytes_done)+(dl.bytes_total?' / '+bytes(dl.bytes_total):'')].join(' · ');
        if(previous?.job===job.id&&previous.name===dl.package&&dl.bytes_done>previous.done&&dl.bytes_total>dl.bytes_done){
          const remaining=(dl.bytes_total-dl.bytes_done)*(now-previous.time)/(dl.bytes_done-previous.done);
          detail.textContent+=' · '+dataLabel('Gói này còn khoảng ','This package has about ')+Math.ceil(remaining)+' s';
        }
        installSample={job:job.id,name:dl.package,done:dl.bytes_done,time:now};
      }else detail.textContent=[activity.processes.join(', ')||dataLabel('APT đang rảnh','APT idle'),activity.detail].filter(Boolean).join(' · ');
    }).catch(error=>{if(detail.isConnected)detail.textContent=error.message;});
  }
  const log=$('#modal .terminal');
  log.dataset.revision=revision;
  log.scrollTop=follow?log.scrollHeight:top;
}
async function openJob(id){
  const job=demo?demoJobs.find(j=>j.id===id):await api('/jobs/'+id);
  if(!job){toast(uiText("Không tìm thấy tác vụ."),true);return;}
  showJob(job);
}
async function runDiagnostics(){
  if(!profile()){showRecord('profiles');return;}
  const data=demo?[{host:'203.0.113.10:27017',ok:true,role:'PRIMARY'},{host:'203.0.113.11:27017',ok:true,role:'SECONDARY'},{host:'203.0.113.12:27017',ok:true,role:'SECONDARY'}]:await api(`/profiles/${profile().id}/query/diagnostics`);
  modal(uiText("Kết quả chẩn đoán"),`<div class="modal-body"><div class="callout neutral">${uiText("Kiểm tra từ máy đang chạy web. Kết quả không thay thế kiểm tra mạng hai chiều giữa các member.")}</div>${table(['ENDPOINT',uiText("KẾT QUẢ"),(uiText("VAI TRÒ")+" / GHI CHÚ")],data.map(r=>`<tr><td class="mono">${esc(r.host)}</td><td>${badge(r.ok?uiText("Kết nối được"):uiText("Thất bại"),r.ok?'success':'error')}</td><td>${esc(r.ok?r.role:r.error)}${r.note?'<br><small>'+esc(r.note)+'</small>':''}</td></tr>`))}</div>`,button(uiText("Đóng"),'modal-close'));
}
async function saveRecord(form){
  let data=Object.fromEntries(new FormData(form));const ctx=recordContext;
  if(ctx.kind==='profiles'){data=profileFormData(form);data.machines=clusterSSHData();}
  else {
    data.name=data.name.trim();
    data.votes=Number(form.elements.votes.value);
    data.priority=Number(data.priority);
    data.auto_name=!data.name;
    data.name||=form.elements.name.dataset.fallback;
    data.profile_id=ctx.profileId;
    data.port=Number(data.port||22);
    data.ssh_password||=null;
    const address=data.mongo_host.trim().replace(/^\[|\]$/g,'');
    const mongoPort=Number(data.mongo_port||27017);
    if(!Number.isInteger(mongoPort)||mongoPort<1||mongoPort>65535){
      throw new Error(dataLabel('Cổng MongoDB phải từ 1 đến 65535.','MongoDB port must be between 1 and 65535.'));
    }
    data.mongo_endpoint=address?`${address.includes(':')?'['+address+']':address}:${mongoPort}`:'';
    delete data.mongo_host;
    delete data.mongo_port;
    if(data.mode==='ssh'){
      data.host=data.host.trim()||address;
      if(!data.host)throw new Error(dataLabel('Nhập IP public hoặc địa chỉ SSH của VPS.','Enter the public IP or SSH address of the VPS.'));
    }
  }
  if(demo){toast(uiText("Hồ sơ xem thử không được lưu. Chuyển sang dữ liệu thật để kết nối."));$('#modal').close();return;}
  const adopted=ctx.kind==='profiles'?await api('/profiles/adopt',{method:'POST',body:JSON.stringify({...data,record_id:ctx.id||''})}):null;
  const saved=adopted?adopted.profile:await api('/'+ctx.kind+(ctx.id?'/'+ctx.id:''),{method:ctx.id?'PUT':'POST',body:JSON.stringify(data)});
  if(ctx.kind==='profiles'){if(!profile()){selected=saved.id;localStorage.setItem('mongo-manager-profile',selected);}currentStatus=null;}
  const next=ctx.kind==='machines'&&pendingJoin?pendingJoinOptions:null;
  if(next){pendingJoin=false;pendingJoinOptions={};}
  if(!next)$('#modal').close();
  toast(uiText("Đã lưu hồ sơ."));
  await refreshState();
  await render();
  if(next){
    const {action='join_fresh',...options}=next;
    Object.assign(options,{votes:data.votes,priority:data.priority});
    if(action==='add_member')openAction(action,{...options,host:saved.mongo_endpoint||options.host});
    else {
      if(saved.mongo_endpoint&&!options.advertise){
        const port=saved.mongo_endpoint.match(/:(\d+)$/)?.[1];
        if(port)options.port=Number(port);
      }
      openAction(action,{...options,machine_id:saved.id});
    }
  }
}
document.addEventListener('submit',async event=>{
  if(!['record-form','action-form'].includes(event.target.id))return;
  event.preventDefault();const submit=$('button[type="submit"]',event.target);submit.disabled=true;
  try{
    if(event.target.id==='record-form')await saveRecord(event.target);
    else{
      const schema=schemas[actionContext.action];const data=Object.fromEntries(new FormData(event.target));const params={};
      for(const f of schema.fields){params[f[0]]=f[3]==='checkbox'?event.target.elements[f[0]].checked:(f[3]==='number'||f[0]==='votes')?Number(event.target.elements[f[0]].value):data[f[0]];}
      if(actionContext.action==='ubuntu_upgrade'&&actionContext.overrides.series)params.series=actionContext.overrides.series;
      if(data.scope){
        params.application_only=data.scope==='apps';
        params.databases=data.scope==='selected'?new FormData(event.target).getAll('selected_database'):[];
        if(data.scope==='collections'){
          params.databases=[data.collection_database];
          params.collections=new FormData(event.target).getAll('selected_collection');
          if(!data.collection_database||!params.collections.length)throw Error(dataLabel('Chọn database và ít nhất một collection.','Choose a database and at least one collection.'));
        }
        if(data.scope==='selected'&&!params.databases.length)throw Error(dataLabel('Chọn ít nhất một database.','Select at least one database.'));
      }
      if(actionContext.action==='restore'&&data.destination_id?.startsWith('machine:'))params.destination_machine_id=data.destination_id.slice(8);
      else if(data.destination_id)params.destination_id=data.destination_id;
      actionContext.overrides={...actionContext.overrides,...params,machine_id:data.machine_id};
      if(params.collection&&!params.database&&!params.databases?.length)throw new Error(uiText("Chọn database trước khi chỉ định collection."));
      if(actionContext.action==='backup_schedule'){
        const id=actionContext.profileId;
        const body={cron:data.cron.trim(),machine_id:data.machine_id,params};
        if(!body.cron)throw Error(dataLabel('Nhập biểu thức cron.','Enter a cron expression.'));
        if(demo)demoSchedules.set(id,{...body,id,enabled:true});
        else {
          await api('/profiles/'+id+'/backup-schedule',{method:'PUT',body:JSON.stringify(body)});
          await refreshState();
        }
        $('#modal').close();await render();return;
      }
      const payload={action:actionContext.action,profile_id:actionContext.profileId,machine_id:data.machine_id||'',params};
      let plan;
      if(demo){const target=schema.host?machines().find(m=>m.id===data.machine_id).name:profile().name;plan={id:'demo',label:schema.title,target,params:{...params,...('password'in params?{password:'••••••••'}:{})},notices:[],confirmation:['preflight','logs','backups','upgrade_check'].includes(actionContext.action)?'':target};}
      else {
        if(['install','mongo_upgrade','arbiter_upgrade'].includes(payload.action)){
          const job=await activeUpgrade(payload.machine_id,'mongo_upgrade');
          if(!event.target.isConnected)return;
          if(job){showJob(job);return;}
        }
        plan=await api('/plans',{method:'POST',body:JSON.stringify(payload)});
      }
      if(!event.target.isConnected||!$('#modal').open)return;
      if(demo&&actionContext.action==='ubuntu_upgrade'){
        const route=releaseOptions.lts, releases=Object.keys(route), start=releases.indexOf('jammy');
        const end=params.target==='auto'?(params.series?start:Math.min(start+1,releases.length-1)):releases.indexOf(params.target);
        const blocked=end<start||(params.series&&!releaseOptions.supported[params.series]?.includes(releases[end]));
        const path=blocked?[]:releases.slice(start+1,end+1);
        plan.ubuntu={os:'Ubuntu 22.04 LTS',arch:'amd64',series:params.series,version:'',path,blocked,
          route:['22.04',...path.map(c=>route[c])].join(' → ')};
        plan.notices=[blocked?dataLabel('Đích không tương thích.','Incompatible target.'):uiText('Đây là tác vụ minh họa, không thực thi lệnh.')];
      }
      showPreview(plan);
    }
  }catch(error){if(error.activeJob){await openJob(error.activeJob);return;}formError(error);}finally{submit.disabled=false;}
});
document.addEventListener('click',async event=>{
  const target=event.target.closest('[data-act]');if(!target)return;
  const act=target.dataset.act;
  try{
    if(act==='page-back'){await goMongoBack();return;}
    if(act==='manager-admin'){managerLogin(true);return;}
    if(act==='manage-users'){
      event.preventDefault();
      location.hash='accounts';
      return;
    }
    if(act==='storage-settings'){
      window.zmStorageModal({
        csrfToken,
        en:uiLanguage==='en',
        openModal:(title,html,onSave)=>{
          modal(title,`<form id="zm-storage-form"><div class="modal-body">${html}<div id="form-error"></div></div><div class="modal-footer">${button(uiText('Hủy'),'modal-close')}<button class="button primary" type="submit">${icon('check')}${uiText('Lưu & Áp dụng')}</button></div></form>`);
          $('#zm-storage-form').onsubmit=async e=>{e.preventDefault();const b=e.submitter;b.disabled=true;try{await onSave(e.target);}catch(err){formError(err);}finally{b.disabled=false;}};
        },
        closeModal:()=>$('#modal').close(),
        onSwitched:()=>location.reload()
      }).catch(err=>toast(err.message,true));
      return;
    }
    if(act==='arbiter-upgrade'||act==='ubuntu-upgrade-required'){
      const machine=machines().find(m=>m.id===target.dataset.id);
      if(!machine||(machine.profile_id||'')!==(profile()?.id||''))return;
      const ubuntu=act==='ubuntu-upgrade-required';
      const params=ubuntu?{series:target.dataset.series,target:target.dataset.target}:{version:target.dataset.version};
      const context={action:ubuntu?'ubuntu_upgrade':'arbiter_upgrade',profileId:machine.profile_id||'',overrides:{machine_id:machine.id,...params}};
      const label=target.textContent;
      target.disabled=true;
      target.textContent=dataLabel('Đang kiểm tra…','Checking…');
      try{
        const plan=await api('/plans',{method:'POST',body:JSON.stringify({action:context.action,profile_id:context.profileId,machine_id:machine.id,params})});
        if(target.isConnected){actionContext=context;showPreview(plan);}
      }finally{if(target.isConnected)target.textContent=label;}
      return;
    }
    if(act==='both-upgrade-open'||act==='combined-mongo'){
      const id=target.dataset.id||$('[name="compatibility_host"]').value;
      const mongo=await activeUpgrade(id,'mongo_upgrade');
      if(mongo){showJob(mongo);return;}
      const ubuntu=await activeUpgrade(id,'ubuntu_upgrade');
      if(ubuntu){localStorage.setItem(combinedKey(id),ubuntu.id);showJob(ubuntu);return;}
      if(act==='combined-mongo'){await openAction('mongo_upgrade',{machine_id:id,combined:true});return;}
      const saved=localStorage.getItem(combinedKey(id));
      if(saved){
        const job=demo?demoJobs.find(j=>j.id===saved):await api('/jobs/'+encodeURIComponent(saved));
        if(job?.machine_id===id&&job.action==='ubuntu_upgrade'){showJob(job);return;}
        localStorage.removeItem(combinedKey(id));
      }
      await openAction('ubuntu_upgrade',{machine_id:id,combined:true});return;
    }
    if(act==='mongo-upgrade-open'||act==='ubuntu-open'){
      const selector=$('[name="compatibility_host"]');
      const id=selector.value, action=act==='ubuntu-open'?'ubuntu_upgrade':'mongo_upgrade';
      let job=await activeUpgrade(id,action);
      if(!job&&action==='mongo_upgrade')job=await activeUpgrade(id,'ubuntu_upgrade');
      if(!selector.isConnected||selector.value!==id)return;
      if(job){showJob(job);return;}
      const overrides={machine_id:id};
      if(action==='mongo_upgrade'){
        const report=$('#compatibility-report').firstElementChild?.compatibility;
        overrides.series=report?.series||releaseOptions?.series[0];
      }
      if(!demo){
        const state=await api('/machines/'+encodeURIComponent(id)+'/package-activity');
        if(!selector.isConnected||selector.value!==id)return;
        if(state.pending||state.processes.length){
          modal(dataLabel('Theo dõi APT/dpkg','APT/dpkg activity'),`<div class="modal-body"><strong>${esc(machines().find(m=>m.id===id)?.name||id)}</strong></div>`,
            button(uiText('Đóng'),'modal-close')+button(dataLabel('Xem kế hoạch nâng','Preview upgrade'),'package-plan','arrow','primary'));
          $('#modal [data-act=package-plan]').onclick=()=>openAction(action,overrides);
          followPackageActivity({package_wait:true},id,state);return;
        }
      }
      await openAction(action,overrides);
      return;
    }
    if(act==='compatibility-refresh'){await loadCompatibility();return;}
    if(act==='mongo-install-preview'){
      const machine_id=actionContext.overrides.machine_id,params={series:previewPlan.params.series};
      const job=await activeUpgrade(machine_id,'mongo_upgrade');
      if(job){showJob(job);return;}
      let plan;
      try{plan=await api('/plans',{method:'POST',body:JSON.stringify({action:'install',machine_id,profile_id:'',params})});}
      catch(error){if(error.activeJob){await openJob(error.activeJob);return;}throw error;}
      if(target.isConnected){actionContext={action:'install',overrides:{machine_id,...params},profileId:''};showPreview(plan);}
      return;
    }
    if(act==='ubuntu-install-plan'){openAction('ubuntu_upgrade',actionContext.overrides);return;}
    if(act==='ubuntu-from-install'){
      const form=$('#action-form');
      openAction('ubuntu_upgrade',{machine_id:form.elements.machine_id.value,series:form.elements.series.value});return;
    }
    if(act==='ubuntu-verify'){
      if(!demo){
        const current=await api('/machines/'+encodeURIComponent(target.dataset.id)+'/active-upgrade?action=ubuntu_upgrade');
        if(current){showJob(current);return;}
      }
      const attrs=`data-job="${esc(target.dataset.job)}" data-id="${esc(target.dataset.id)}" data-series="${esc(target.dataset.series)}"`;
      modal(dataLabel('Tiếp tục tác vụ Ubuntu','Resume Ubuntu upgrade'),
        `<div class="modal-body">${dataLabel('Manager sẽ đọc trạng thái trên VPS và tiếp tục các bước còn lại của chặng đã xác nhận. Máy có thể khởi động lại.','Manager will check the host and resume the remaining confirmed steps. The server may reboot.')}</div>`,
        button(uiText('Hủy'),'modal-close')+button(uiText('Tiếp tục'),'ubuntu-verify-apply','','primary',attrs));return;
    }
    if(act==='ubuntu-verify-apply'){
      target.disabled=true;
      try{showJob(await api('/jobs/'+target.dataset.job+'/verify-ubuntu',{method:'POST',body:'{}'}));}
      catch(error){if(await followBusyJob(error))return;toast(error.message,true);openAction('ubuntu_upgrade',{machine_id:target.dataset.id,series:target.dataset.series});}
      return;
    }
    if(act==='ubuntu-recheck'){openAction('ubuntu_upgrade',{machine_id:target.dataset.id,series:target.dataset.series});return;}
    if(act==='password-toggle'){event.preventDefault();await togglePassword(target);return;}
    if(act==='saved-password-copy'){
      event.preventDefault();
      const input=target.closest('.password-control')?.querySelector('input[data-saved-password]');
      if(!input)return;
      let secret=input.value;
      if(!secret){
        if(demo){
          secret=demoSavedPassword(input.dataset.savedPassword);
        }else{
          target.disabled=true;
          const result=await api(input.dataset.savedPassword,{method:'POST'});
          secret=result.password||'';
        }
      }
      if(!secret){toast(dataLabel('Chưa có mật khẩu đã lưu.','No saved password.'),true);return;}
      let ok=false;
      try{if(navigator.clipboard?.writeText){await navigator.clipboard.writeText(secret);ok=true;}}catch{}
      if(!ok){
        const ta=document.createElement('textarea');ta.value=secret;ta.style.cssText='position:fixed;opacity:0';document.body.append(ta);ta.select();
        try{ok=document.execCommand('copy');}catch{}ta.remove();
      }
      toast(ok?dataLabel('Đã sao chép mật khẩu.','Password copied.'):dataLabel('Không sao chép được mật khẩu.','Copy failed.'),!ok);
      return;
    }
    if(act==='ssh-key'){await verifySSHKey(target.dataset.id);return;}
    if(['preflight','logs'].includes(act)&&target.dataset.id){target.disabled=true;await runMachineRead(target.dataset.id,act);return;}
    if(act==='ssh-bulk'){openBulkSSH();return;}
    if(act==='logout'){
      const wasDemo=demo;
      localStorage.removeItem('mongo-manager-demo');
      window.zmUiCache?.clearAll();
      if(!wasDemo){try{await api('/auth/logout',{method:'POST',body:'{}'});}catch{}}
      location.href='/login?next='+encodeURIComponent(location.pathname+location.search+location.hash);
      return;
    }
    if(act==='sidebar'){
      if(narrowSidebar.matches)document.body.classList.toggle('nav-open');
      else localStorage.setItem('mongo-sidebar-hidden',document.body.classList.toggle('sidebar-hidden')?'1':'0');
      syncSidebarToggle();return;
    }
    if(act==='demo'){demo=!demo;localStorage.setItem('mongo-manager-demo',demo);currentStatus=null;statusError='';backupItems=[];backupListedHost=null;await refreshState();await render();return;}
    if(act==='refresh'){statusCache.clear();queryCache.clear();window.zmUiCache?.del('mongo:');await refreshState();await render();return;}
    if(act==='modal-close'){pendingJoin=false;pendingJoinOptions={};$('#modal').close();jobId=null;return;}
    if(act==='cluster-ssh-save'){const attached=clusterSSHData();if(!attached.length)throw new Error(uiText("Thêm ít nhất một VPS SSH trước khi lưu."));if(demo){toast(uiText("Chế độ minh họa không lưu hồ sơ."));return;}if(recordContext.id)attached.forEach(a=>a.machine.profile_id=recordContext.id);await api('/machines/batch',{method:'POST',body:JSON.stringify(attached)});$('#modal').close();await refreshState();await render();toast(uiText("Đã lưu SSH. Bấm Kiểm tra ở VPS để đọc môi trường trước khi xử lý."));return;}
    if(act==='cluster-ssh-add'){addClusterSSH();return;}
    if(act==='cluster-ssh-remove'){target.closest('.cluster-ssh-row').remove();return;}
    if(act==='profile-probe'){await probeProfileForm();return;}
    if(act==='profile-new'){showRecord('profiles');return;}
    if(act==='profile-open'){backupItems=[];backupListedHost=null;jobId=null;pendingJoin=false;pendingJoinOptions={};selected=target.dataset.id;if(!demo)localStorage.setItem('mongo-manager-profile',selected);currentStatus=null;location.hash='overview';await render();return;}
    if(act==='profile-edit'){const p=profiles().find(p=>p.id===target.dataset.id)||profile();if(p)showRecord('profiles',p);return;}
    if(act==='member-ssh'){
      const endpoint=target.dataset.host;
      const name=target.closest('tr').querySelector('strong').textContent;
      showRecord('machines',null,{mongo_endpoint:endpoint,ssh_auth:'password'});
      const fields=$('#record-form').elements;
      if(fields.name){
        fields.name.dataset.fallback=name;
        if(!/^mongo-\d+$/.test(name))fields.name.value=name;
      }
      syncSSHFields();
      return;
    }
    if(act==='machine-new'){showRecord('machines');return;}
    if(act==='machine-seed-bulk'){openMongoSeedBulk();return;}
    if(act==='machine-copy-ips'){const ips=[...new Set(machines().filter(m=>m.mode==='ssh'&&m.host).map(m=>m.host))];if(ips.length){navigator.clipboard?.writeText(ips.join('\n'));toast(uiText('Đã copy ')+ips.length+' IP VPS.');}return;}
    if(act==='node-add'){showNodeAdd();return;}
    if(act==='prepared-node'){openAction('add_member');return;}
    if(act==='add-arbiter'){showNodeAdd(true);return;}
    if(act==='node-ssh-new'||act==='node-auto-keyfile'){
      const form=$('#action-form');
      const action=actionContext.action;
      const options={...actionContext.overrides};
      for(const [name,,,type] of schemas[action].fields){
        const input=form.elements[name];
        if(input)options[name]=type==='checkbox'?input.checked:input.value;
      }
      const endpoint=(options.host||options.advertise||'').trim();
      const sshHost=endpoint.startsWith('[')?endpoint.slice(1,endpoint.indexOf(']')):endpoint.split(':')[0];
      const normalized=endpoint&&endpoint===sshHost?endpoint+':27017':endpoint;
      const existing=machines().find(m=>m.profile_id===profile()?.id&&m.mode==='ssh'&&
        ((normalized&&m.mongo_endpoint===normalized)||(!normalized&&m.id===form.elements.machine_id?.value)));
      if(act==='node-auto-keyfile'){
        const port=normalized.match(/:(\d+)$/)?.[1];
        pendingJoinOptions={action:'join_fresh',arbiter:options.arbiter,votes:options.votes,priority:options.priority,
          ...(port?{port:Number(port),advertise:normalized}:{})};
        if(existing){openAction('join_fresh',{...pendingJoinOptions,machine_id:existing.id});pendingJoinOptions={};return;}
        delete pendingJoinOptions.advertise;
      }else{
        pendingJoinOptions={...options,action};
      }
      pendingJoin=true;
      showRecord('machines',existing||null,{mongo_endpoint:normalized,ssh_auth:'password'});
      return;
    }
    if(act==='mongo-srv-prev'){if(mongoServerPage>1){mongoServerPage--;render();}return;}
    if(act==='mongo-srv-next'){mongoServerPage++;render();return;}
    if(act==='machine-inspect'){
      const m=machines().find(x=>x.id===target.dataset.id);
      if(!m)return;
      modal(dataLabel('Kiểm tra & Nhật ký · ','Inspect & Logs · ')+m.name,`<div class="modal-body"><div class="cards compact-cards"><article class="feature-card"><span class="quick-icon">${icon('pulse')}</span><h2>${esc(uiText("Kiểm tra môi trường"))}</h2><p>${esc(dataLabel('Kiểm tra SSH, phiên bản Ubuntu, công cụ MongoDB và trạng thái cổng trên VPS.','Check SSH, Ubuntu version, MongoDB tools and port status on this VPS.'))}</p><div class="actions" style="flex-direction:column;align-items:stretch;width:100%">${button(uiText("Kiểm tra"),'preflight','pulse','',`data-id="${esc(m.id)}"`)}</div></article><article class="feature-card"><span class="quick-icon">${icon('terminal')}</span><h2>${esc(uiText("Xem nhật ký dịch vụ"))}</h2><p>${esc(uiText("Đọc 100 dòng journal gần nhất của service đã cấu hình."))}</p><div class="actions" style="flex-direction:column;align-items:stretch;width:100%">${button(dataLabel('Mở nhật ký','Open logs'),'logs','terminal','',`data-id="${esc(m.id)}"`)}</div></article></div></div>`,button(uiText("Đóng"),'modal-close'));
      return;
    }
    if(act==='machine-join'){
      const m=machines().find(x=>x.id===target.dataset.id);
      if(!m)return;
      const ep=m.mongo_endpoint||(m.host?(m.host.includes(':')?'['+m.host+']':m.host)+':27017':'');
      const secDirect=ep?button(dataLabel('Thêm trực tiếp','Add directly'),'add-member','plus','',`data-host="${esc(ep)}"`):'';
      const arbDirect=ep?button(dataLabel('Thêm trực tiếp','Add directly'),'mongo-arbiter','plus','',`data-host="${esc(ep)}"`):'';
      modal(dataLabel('Thêm vào cụm · ','Add to cluster · ')+m.name,`<div class="modal-body"><div class="cards compact-cards"><article class="feature-card"><span class="quick-icon">${icon('server')}</span><h2>Secondary</h2><p>${esc(dataLabel('Lưu bản sao dữ liệu, đồng bộ từ Primary và có thể bầu làm Primary.','Stores a data copy, syncs from Primary, and can be elected Primary.'))}</p><div class="actions" style="flex-direction:column;align-items:stretch;width:100%">${secDirect}${button(dataLabel('Cài / chuẩn bị qua SSH','Prepare via SSH'),'join-fresh','server','',`data-id="${esc(m.id)}"`)}</div></article><article class="feature-card"><span class="quick-icon">${icon('cluster')}</span><h2>Arbiter</h2><p>${esc(dataLabel('Chỉ tham gia bỏ phiếu quorum, không lưu dữ liệu MongoDB.','Votes in elections for quorum only, without storing data.'))}</p><div class="actions" style="flex-direction:column;align-items:stretch;width:100%">${arbDirect}${button(dataLabel('Cài / chuẩn bị qua SSH','Prepare via SSH'),'ssh-arbiter','server','',`data-id="${esc(m.id)}"`)}</div></article></div></div>`,button(uiText("Đóng"),'modal-close'));
      return;
    }
    if(act==='machine-cluster-one'){
      if(demo){toast(uiText("Hồ sơ xem thử không được lưu. Chuyển sang dữ liệu thật để kết nối."));return;}
      const m=machines().find(x=>x.id===target.dataset.id);
      if(!m)return;
      const opts=`<option value="" ${!m.profile_id?'selected':''}>${esc(dataLabel('Chưa liên kết cụm (độc lập)','Unlinked (standalone)'))}</option>`+profiles().map(p=>`<option value="${esc(p.id)}" ${p.id===m.profile_id?'selected':''}>${esc(p.name)}</option>`).join('');
      const unlinkBtn=m.profile_id?`<button type="button" class="button danger" id="co-unlink">${icon('trash')}${esc(dataLabel('Bỏ gán cụm','Unlink cluster'))}</button>`:'';
      modal(dataLabel('Gán / bỏ gán cụm','Assign / unlink cluster'),`<form id="cluster-one-form"><div class="modal-body"><p style="margin:0 0 12px"><strong>${esc(m.name)}</strong>${m.mongo_endpoint||m.host?` <span class="mono" style="color:var(--muted)">(${esc(m.mongo_endpoint||m.host)})</span>`:''}</p><label class="field wide"><span>${esc(dataLabel('Cụm MongoDB','MongoDB cluster'))}</span><select name="profile_id">${opts}</select></label><div id="form-error"></div></div><div class="modal-footer">${unlinkBtn}${button(uiText("Hủy"),'modal-close')}<button class="button primary" type="submit">${icon('check')}${esc(dataLabel('Lưu','Save'))}</button></div></form>`);
      const saveCluster=async(pid,btn)=>{
        if(btn)btn.disabled=true;
        try{
          await api('/machines/'+encodeURIComponent(m.id)+'/cluster',{method:'PATCH',body:JSON.stringify({profile_id:pid||''})});
          $('#modal').close();
          const chosen=profiles().find(p=>p.id===pid)?.name;
          toast(chosen?(dataLabel('Đã gán vào cụm ','Assigned to cluster ')+chosen):dataLabel('Đã bỏ gán cụm.','Cluster unlinked.'));
          await refreshState();await render();
        }catch(err){$('#form-error').textContent=err.message;if(btn)btn.disabled=false;}
      };
      if($('#co-unlink'))$('#co-unlink').onclick=e=>saveCluster('',e.currentTarget);
      $('#cluster-one-form').onsubmit=e=>{
        e.preventDefault();
        const pid=e.target.elements.profile_id.value||'';
        if(pid===(m.profile_id||'')){$('#modal').close();return;}
        saveCluster(pid,e.submitter);
      };
      return;
    }
    if(act==='machine-cluster'){
      if(demo){toast(uiText("Hồ sơ xem thử không được lưu. Chuyển sang dữ liệu thật để kết nối."));return;}
      const all=machines();
      if(!all.length){toast(dataLabel('Chưa có máy chủ nào.','No servers yet.'));return;}
      const cur=profile()?.id||'';
      const draft=new Map(all.map(m=>[m.id,m.profile_id||'']));
      const checkedIds=new Set();
      const clusterOpts=sel=>`<option value="" ${!sel?'selected':''}>${esc(dataLabel('Độc lập (không thuộc cụm)','Standalone (unlinked)'))}</option>`+profiles().map(p=>`<option value="${esc(p.id)}" ${p.id===sel?'selected':''}>${esc(p.name)}</option>`).join('');
      const filterOpts=`<option value="__all__">${esc(dataLabel('Tất cả trạng thái','All servers'))}</option><option value="">${esc(dataLabel('Chỉ máy độc lập','Standalone only'))}</option>`+profiles().map(p=>`<option value="${esc(p.id)}">${esc(p.name)}</option>`).join('');
      modal(dataLabel('Gán / đổi / gỡ cụm cho máy chủ','Assign, change or unlink cluster'),`<form id="cluster-assign-form"><div class="modal-body"><div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center"><input class="search-box" type="search" id="cluster-assign-find" style="flex:1;min-width:180px;max-width:none;height:34px;padding:0 11px;font-size:11.5px;border-radius:7px" placeholder="${esc(dataLabel('Tìm máy chủ, IP…','Find server, IP…'))}"><select id="cluster-assign-filter" style="height:34px;padding:0 10px;font-size:11.5px;border:1px solid var(--line);border-radius:7px;background:#fff">${filterOpts}</select></div><div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-top:10px;padding:8px 10px;background:#f7faf8;border:1px solid var(--line);border-radius:8px"><button type="button" class="button small" style="height:30px;min-height:30px" id="ca-pick-all">${esc(dataLabel('Chọn tất cả','Select all'))}</button><button type="button" class="button small" style="height:30px;min-height:30px" id="ca-pick-none">${esc(dataLabel('Bỏ chọn','Clear'))}</button><select id="ca-batch-target" style="flex:1;min-width:160px;height:30px;padding:0 10px;font-size:11px;border:1px solid var(--line);border-radius:7px;background:#fff">${clusterOpts(cur)}</select><button type="button" class="button small" style="height:30px;min-height:30px" data-tone="configure" id="ca-batch-apply">${esc(dataLabel('Gán các máy đã tick','Apply to checked'))}</button></div><small id="cluster-assign-meta" style="display:block;margin-top:6px;color:var(--muted)"></small><div id="cluster-assign-list" style="margin-top:6px;max-height:260px;overflow:auto;border:1px solid var(--line);border-radius:8px;padding:6px 10px"></div><div id="form-error"></div></div><div class="modal-footer">${button(uiText("Hủy"),'modal-close')}<button class="button primary" type="submit">${icon('check')}${uiText("Xác nhận")}</button></div></form>`);
      const listBox=$('#cluster-assign-list'),metaBox=$('#cluster-assign-meta'),findBox=$('#cluster-assign-find'),filterBox=$('#cluster-assign-filter');
      const getMatched=()=>{
        const q=(findBox.value||'').toLowerCase().trim(),f=filterBox.value;
        return all.filter(m=>{
          const pid=draft.get(m.id)||'';
          if(f!=='__all__'&&pid!==f)return false;
          return !q||(m.name+' '+(m.host||'')+' '+(m.mongo_endpoint||'')).toLowerCase().includes(q);
        });
      };
      const updateMeta=(shownLen,totalLen)=>{
        const changed=all.filter(m=>(draft.get(m.id)||'')!==(m.profile_id||'')).length;
        metaBox.textContent=dataLabel('Đã tick ','Checked ')+checkedIds.size+' · '+dataLabel('Sẽ đổi ','Changed ')+changed+' · '+dataLabel('Hiển thị ','Showing ')+shownLen+'/'+totalLen;
      };
      const drawModalList=()=>{
        const matched=getMatched(),shown=matched.slice(0,100);
        listBox.innerHTML=shown.map(m=>{
          const curPid=draft.get(m.id)||'',dirty=curPid!==(m.profile_id||'');
          return `<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding:5px 0;border-bottom:1px solid #eef2ee"><label style="display:flex;align-items:center;gap:8px;min-width:0;flex:1;cursor:pointer"><input type="checkbox" value="${esc(m.id)}" ${checkedIds.has(m.id)?'checked':''}><span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap"><strong>${esc(m.name)}</strong>${m.host?` <small style="color:var(--muted)">${esc(m.host)}</small>`:''}</span></label><select data-mid="${esc(m.id)}" style="padding:4px 8px;border:1px solid ${dirty?'var(--green)':'var(--line)'};border-radius:6px;background:${dirty?'#edf7f1':'#fff'};max-width:190px">${clusterOpts(curPid)}</select></div>`;
        }).join('')||`<small>${esc(dataLabel('Không có máy chủ phù hợp.','No matching servers.'))}</small>`;
        updateMeta(shown.length,matched.length);
      };
      listBox.onchange=e=>{
        if(e.target.type==='checkbox'){if(e.target.checked)checkedIds.add(e.target.value);else checkedIds.delete(e.target.value);drawModalList();}
        else if(e.target.dataset.mid){draft.set(e.target.dataset.mid,e.target.value);drawModalList();}
      };
      $('#ca-pick-all').onclick=()=>{for(const m of getMatched())checkedIds.add(m.id);drawModalList();};
      $('#ca-pick-none').onclick=()=>{checkedIds.clear();drawModalList();};
      $('#ca-batch-apply').onclick=()=>{
        if(!checkedIds.size){$('#form-error').textContent=dataLabel('Tick ít nhất một máy chủ để gán hàng loạt, hoặc đổi trực tiếp ở từng dòng.','Check at least one server for batch apply, or change each row directly.');return;}
        $('#form-error').textContent='';
        const target=$('#ca-batch-target').value;
        for(const id of checkedIds)draft.set(id,target);
        drawModalList();
      };
      findBox.oninput=filterBox.onchange=drawModalList;
      drawModalList();
      $('#cluster-assign-form').onsubmit=async e=>{
        e.preventDefault();
        const updates=all.filter(m=>(draft.get(m.id)||'')!==(m.profile_id||''));
        if(!updates.length){$('#modal').close();return;}
        const btn=e.submitter;btn.disabled=true;
        try{
          await Promise.all(updates.map(m=>api('/machines/'+encodeURIComponent(m.id)+'/cluster',{method:'PATCH',body:JSON.stringify({profile_id:draft.get(m.id)||''})})));
          $('#modal').close();toast(uiText("Đã lưu hồ sơ."));await refreshState();await render();
        }catch(err){$('#form-error').textContent=err.message;}
        finally{btn.disabled=false;}
      };
      return;
    }
    if(act==='machine-hostname'){
      if(demo){toast(dataLabel('Chọn một VPS thật để đọc hostname qua SSH.','Select a real VPS to read its SSH hostname.'));return;}
      const pid=profile()?.id||'',hosts=workspaceSSHHosts();
      if(hostnameBatches.has(pid)||!hosts.length)return;
      hostnameBatches.add(pid);
      target.disabled=true;
      target.textContent=dataLabel('Đang lấy tên…','Reading hostnames…');
      let results;
      try{
        results=await Promise.allSettled(hosts.map(m=>api('/machines/'+m.id+'/hostname',{method:'POST'})));
      }finally{hostnameBatches.delete(pid);}
      await refreshState();
      if(currentRoute==='machines'&&(profile()?.id||'')===pid&&!demo){
        await render();
        const failures=results.flatMap((r,i)=>r.status==='rejected'?[hosts[i].host+' · '+r.reason.message]:[]);
        const summary=dataLabel('Đã cập nhật tên','Hostnames updated')+` · ${hosts.length-failures.length}/${hosts.length} VPS`;
        if(failures.length)modal(summary,`<div class="modal-body">${failures.map(errorBox).join('')}</div>`,button(uiText('Đóng'),'modal-close'));
        else toast(summary);
      }
      return;
    }
    if(act==='machine-edit'){showRecord('machines',machines().find(m=>m.id===target.dataset.id));return;}
    if(act==='record-delete'||act==='profile-delete'||act==='machine-delete'){
      const ctx=act==='profile-delete'?{kind:'profiles',id:target.dataset.id||profile()?.id}:act==='machine-delete'?{kind:'machines',id:target.dataset.id}:recordContext;
      if(!ctx.id)return;
      const label=ctx.kind==='profiles'?profiles().find(p=>p.id===ctx.id)?.name:machines().find(m=>m.id===ctx.id)?.name;
      if(demo){toast(uiText("Không xóa hồ sơ minh họa."));return;}
      if(!await confirmProfileDeletion(label||ctx.id,ctx.kind==='machines'?ctx.id:null))return;
      await api('/'+ctx.kind+'/'+ctx.id,{method:'DELETE'});$('#modal').close();currentStatus=null;await refreshState();await render();return;
    }
    if(act==='connection'){
      const p=profile();if(!p)return;
      const connection=`mongodb://${p.username?encodeURIComponent(p.username)+':<PASSWORD>@':''}${p.seeds.join(',')}/?authSource=${encodeURIComponent(p.auth_db)}${p.replica_set?'&replicaSet='+encodeURIComponent(p.replica_set):''}${p.tls?'&tls=true':''}`;
      const withPassword=!!p.username&&!demo;
      const hint=withPassword
        ?dataLabel('Mật khẩu được ẩn ở đây. Bản sao sẽ chứa mật khẩu đã lưu và được mã hóa URL.','The password is hidden here. The copy includes the URL-encoded saved password.')
        :demo&&p.username?dataLabel('Bản xem thử chỉ sao chép chuỗi mẫu.','Preview copies the template only.'):'';
      const label=withPassword?dataLabel('Sao chép kèm mật khẩu','Copy with password'):dataLabel('Sao chép','Copy');
      modal(uiText("Chuỗi kết nối ứng dụng"),`<div class="modal-body">${hint?'<p>'+esc(hint)+'</p>':''}<pre data-connection>${esc(connection)}</pre><div id="form-error" role="status"></div></div>`,
        button(uiText("Đóng"),'modal-close')+button(label,'connection-copy','copy','primary',`data-id="${esc(p.id)}"`));return;
    }
    if(act==='connection-copy'){
      target.disabled=true;
      const status=$('#modal #form-error');
      status.textContent='';
      const template=$('#modal [data-connection]').textContent;
      const raw=await connectionForClipboard(template,target.dataset.id);
      if(!target.isConnected||!$('#modal').open)return;
      let ok=false;
      try{if(navigator.clipboard?.writeText){await navigator.clipboard.writeText(raw);ok=true;}}catch{}
      if(!ok){
        const copy=event=>{
          if(!event.clipboardData)return;
          event.clipboardData.setData('text/plain',raw);
          event.preventDefault();
          ok=true;
        };
        document.addEventListener('copy',copy);
        try{ok=document.execCommand('copy')&&ok;}catch{ok=false;}
        finally{document.removeEventListener('copy',copy);}
      }
      if(!ok)throw new Error(dataLabel('Không sao chép được. Kiểm tra quyền clipboard.','Copy failed. Check clipboard permissions.'));
      toast(dataLabel('✓ Đã sao chép chuỗi kết nối','✓ Connection string copied'));
      return;
    }
    if(act==='help'){
      modal(uiText("Bắt đầu sử dụng"),`<div class="modal-body"><ol class="step-list"><li><strong>${uiText("Kết nối MongoDB đang chạy")}</strong>${uiText("Thêm hồ sơ với seed, replica set và tài khoản có đủ quyền. Không cần SSH để xem cụm hoặc quản lý user.")}</li><li><strong>${uiText("Quản lý VPS")}</strong>${uiText("Thêm máy SSH bằng mật khẩu hoặc key/agent. Kiểm tra known_hosts và sudo -n trước; chạy Kiểm tra môi trường.")}</li><li><strong>${uiText("Cài một VPS mới")}</strong>${uiText("Cài package trước, sau đó tạo replica set một node. Setup thành công sẽ tạo hồ sơ kết nối tự động.")}</li><li><strong>${uiText("Theo dõi tác vụ")}</strong>${uiText("Xem trước đích, xác nhận rồi chạy. Mở Lịch sử tác vụ để xem tiến độ và kết quả.")}</li></ol><div class="section-title"></div><div class="callout neutral">${uiText("Web lắng nghe trên localhost. Nếu chạy trên VPS, dùng SSH tunnel:")}<br><code>ssh -L 8765:127.0.0.1:8765 user@vps</code></div></div>`,button(uiText("Đã hiểu"),'modal-close'));return;
    }
    if(act==='job-open'){await openJob(target.dataset.id);return;}
    if(act==='job-copy'){
      const pres=[...$('#modal .modal-body').querySelectorAll('pre')];
      const raw=pres.map(p=>p.textContent.trim()).filter(Boolean).join('\n\n');
      if(raw){
        let ok=false;
        try{if(navigator.clipboard?.writeText){await navigator.clipboard.writeText(raw);ok=true;}}catch{}
        if(!ok){
          const ta=document.createElement('textarea');
          ta.value=raw;ta.setAttribute('readonly','');
          ta.style.cssText='position:fixed;left:-9999px;top:0;opacity:0';
          const host=$('#modal')?.open?$('#modal'):document.body;
          host.appendChild(ta);ta.focus();ta.select();ta.setSelectionRange(0,raw.length);
          try{ok=document.execCommand('copy');}catch{}
          ta.remove();
        }
        const prev=target.innerHTML;
        target.textContent=ok?('✓ '+dataLabel('Đã sao chép','Copied')):dataLabel('Không sao chép được','Copy failed');
        setTimeout(()=>{if(target.isConnected)target.innerHTML=prev;},2000);
      }
      return;
    }
    if(act==='diagnose'){target.disabled=true;await runDiagnostics();return;}
    if(act==='collections'){await openDataExplorer(target.dataset.db);return;}
    if(['member-remove','member-convert','step-down'].includes(act)){
      target.disabled=true;
      const cluster=profile();
      if(!cluster){showRecord('profiles');return;}
      const action={'step-down':'step_down','member-remove':'remove_member','member-convert':'convert_role'}[act];
      const params=action==='step_down'?{}:{host:target.dataset.host};
      if(action==='convert_role')params.role=target.dataset.role;
      const plan=demo?{label:schemas[action].title,target:cluster.name,params,notices:[schemas[action].note],confirmation:cluster.name}:
        await api('/plans',{method:'POST',body:JSON.stringify({action,profile_id:cluster.id,params})});
      actionContext={action,profileId:cluster.id,overrides:params};
      showPreview(plan);
      return;
    }
    if(act==='action-back'){openAction(actionContext.action,actionContext.overrides);return;}
    if(act==='action-apply'){
      const backup=$('#modal [name=backup_confirmed]');
      if(backup&&!backup.checked){formError(dataLabel('Xác nhận bản sao lưu trước khi nâng cấp.','Confirm the backup before upgrading.'));return;}
      target.disabled=true;
      let plan=previewPlan;
      const host=$('#modal [name="next_primary"]')?.value;
      if(actionContext.action==='step_down'&&host){
        const params={host};
        plan=demo?{...plan,params}:await api('/plans',{method:'POST',body:JSON.stringify({action:'step_down',profile_id:actionContext.profileId,params})});
      }
      const stopBox=$('#modal [name="stop_service"]');
      if(actionContext.action==='remove_member'&&stopBox&&!stopBox.checked){
        const params={...actionContext.overrides,stop_service:false};
        plan=demo?{...plan,params}:await api('/plans',{method:'POST',body:JSON.stringify({action:'remove_member',profile_id:actionContext.profileId,params})});
      }
      await runPlan(actionContext.action,plan,plan.confirmation);return;
    }
    if(act==='remember-user'){
      const {db,user}=target.dataset,path=userPasswordPath(db,user);
      modal(dataLabel('Lưu mật khẩu','Save password'),`<form id="remember-user-form"><div class="modal-body"><p>${esc(db)} / ${esc(user)}</p>${field('password',uiText('Mật khẩu'),'','password')}<div id="form-error"></div></div><div class="modal-footer">${button(uiText('Hủy'),'modal-close')}<button class="button primary" type="submit">${dataLabel('Kiểm tra và lưu','Verify and save')}</button></div></form>`);
      const form=$('#remember-user-form');form.elements.password.required=true;
      form.onsubmit=async e=>{
        e.preventDefault();const save=form.querySelector('[type=submit]');save.disabled=true;
        try{
          if(demo)throw Error(dataLabel('Chuyển sang dữ liệu thật để lưu mật khẩu.','Switch to live data to save passwords.'));
          await api(path,{method:'PUT',body:JSON.stringify({username:user,password:form.elements.password.value})});
          if(form.isConnected){$('#modal').close();await render();}
        }catch(error){if(form.isConnected)formError(error);}finally{save.disabled=false;}
      };
      return;
    }
    if(act==='backup-schedule'){
      const s=currentSchedule();
      openAction('backup_schedule',{...s?.params,cron:s?.cron,machine_id:s?.machine_id||selectedArchiveHost()?.id});return;
    }
    if(act==='schedule-pause'){
      const id=actionContext.profileId;
      if(demo)demoSchedules.get(id).enabled=false;
      else {await api('/profiles/'+id+'/backup-schedule/pause',{method:'POST'});await refreshState();}
      $('#modal').close();await render();return;
    }
    if(act==='backup-delete'){
      const id=target.dataset.backup, machineId=target.dataset.id, pid=profile().id;
      const host=machines().find(m=>m.id===machineId && m.profile_id===pid);
      if(!host)return;
      jobId=null;
      modal(dataLabel('Xóa bản backup?','Delete backup?'),`<div class="modal-body"><p>${dataLabel('Xóa vĩnh viễn bản backup sau khỏi','Permanently delete this backup from')} <strong>${esc(host.name)}</strong>?</p><code>${esc(id)}</code><div id="form-error"></div></div>`,
        button(uiText('Hủy'),'modal-close')+'<button type="button" class="button danger" data-delete-archive>'+dataLabel('Xóa backup','Delete backup')+'</button>');
      const submit=$('[data-delete-archive]');
      submit.onclick=async()=>{
        submit.disabled=true;
        try{
          if(demo)deletedDemoBackups.add(machineId+'/'+id);
          else await api('/profiles/'+pid+'/machines/'+machineId+'/backups/'+id,{method:'DELETE'});
          backupItems=backupItems.filter(b=>!(b.id===id && (b.machine_id||machineId)===machineId));
          if(submit.isConnected)$('#modal').close();
          if(currentRoute==='backup')await render();
          toast(dataLabel('Đã xóa bản backup.','Backup deleted.'));
        }catch(e){if(submit.isConnected){formError(e);submit.disabled=false;}else toast(e.message,true);}
      };
      return;
    }
    if(act==='backup-preview'){await openBackupPreview(target.dataset.id,target.dataset.backup);return;}
    if(act==='backup-repeat'){
      const previous=backupItems.find(b=>b.id===target.dataset.backup);
      if(previous?.source_id===profile()?.id)openAction('backup',{machine_id:previous.machine_id,application_only:previous.application_only||false,databases:previous.databases,collections:previous.collections?.length?previous.collections:undefined,collection:previous.collection});
      return;
    }
    const mapping={'provision':'provision','join-fresh':'join_fresh','setup':'setup','install':'install','preflight':'preflight','logs':'logs','service':'service','add-member':'add_member','mongo-arbiter':'add_member','ssh-arbiter':'join_fresh','member-edit':'member_options','write-concern':'write_concern','user-new':'create_user','user-password':'password','user-drop':'drop_user','database-drop':'drop_database','backup-new':'backup','backup-sync':'sync_backup','backups-list':'backups','restore':'restore','upgrade-check':'upgrade_check'};
    if(mapping[act]){
      if(act==='restore'&&!target.dataset.backup&&!backupItems.length){toast(dataLabel('Chọn máy có bản backup trong danh sách phía trên.','Select a host containing backups in the catalog above.'));return;}
      const extra=['backup-new','restore'].includes(act)&&backupListedHost?.id?{machine_id:backupListedHost.id}:{};if(target.dataset.id)extra.machine_id=target.dataset.id;if(target.dataset.host)extra.host=target.dataset.host;
      if(target.dataset.db)extra.database=target.dataset.db;if(target.dataset.user)extra.username=target.dataset.user;
      if(target.dataset.backup)extra.backup_id=target.dataset.backup;
      if(act==='mongo-arbiter'||act==='ssh-arbiter')extra.arbiter=true;
      if(act==='member-edit'){const member=currentStatus?.members.find(m=>m.host===extra.host);if(member)Object.assign(extra,{priority:member.priority,votes:member.votes,hidden:!!member.hidden});}
      openAction(mapping[act],extra);
    }
  }catch(error){formError(error);}finally{target.disabled=false;}
});
document.addEventListener('change',e=>{
  if(e.target.name==='compatibility_series'){$('#compatibility-report').dataset.series=e.target.value;loadCompatibility();}
  if(e.target.name==='compatibility_host'){delete $('#compatibility-report').dataset.series;history.replaceState(null,'','#upgrade?machine='+encodeURIComponent(e.target.value));loadCompatibility();}
  if(e.target.id==='archive-host'){
    localStorage.setItem(archiveHostKey(),e.target.value);
    render();
  }
});
$('#profile-select').addEventListener('change',async event=>{if(mongoNavStack.length<=1)_mongoResetNavStack=true;backupItems=[];backupListedHost=null;jobId=null;pendingJoin=false;pendingJoinOptions={};selected=event.target.value;if(currentRoute==='upgrade')history.replaceState(null,'','#upgrade');if(!demo)localStorage.setItem('mongo-manager-profile',selected);currentStatus=null;statusError='';await render();});
$('#navigation').addEventListener('click',e=>{const a=e.target.closest('a');if(a)resetMongoTopNavClick(a.getAttribute('href'));});
$('#sidebar .brand')?.addEventListener('click',()=>resetMongoTopNavClick('#overview'));
$('#modal').addEventListener('close',()=>{if(!$('#modal').open)$('#modal-content').replaceChildren();if(jobId)sessionStorage.setItem('mongo-dismissed-job',jobId);sessionStorage.removeItem('mongo-open-job');jobId=null;if(currentRoute==='backup')$('#content').innerHTML=backupPage();});
window.addEventListener('hashchange',()=>{if(!document.body.classList.contains('auth-pending'))render();});
document.addEventListener('click',e=>{if(document.body.classList.contains('nav-open')&&!e.target.closest('#sidebar,.sidebar-toggle')){document.body.classList.remove('nav-open');syncSidebarToggle();}});
let pollBusy=false, scheduleChecked=0;
async function poll(){
  if(pollBusy)return;
  pollBusy=true;
  try{await pollWorkspace();}finally{pollBusy=false;}
}
async function pollWorkspace(){
  if(demo||document.body.classList.contains('auth-pending'))return;
  try{
    const due=currentSchedule()?.next_run;
    if(due && Date.parse(due)<=Date.now() && ['backup','jobs'].includes(currentRoute) && !document.hidden && !$('#modal').open && Date.now()-scheduleChecked>=10000){
      scheduleChecked=Date.now();await refreshState();await render();return;
    }
    if(jobId){const job=await api('/jobs/'+jobId);if($('#modal').open&&jobId===job.id){showJob(job);if(!['queued','running'].includes(job.status)){jobId=null;await refreshState();await render();return;}}}
    else {
      const pending=jobs().filter(j=>['queued','running'].includes(j.status));
      if(pending.length){
        await refreshState();
        if(jobs().some(j=>pending.some(old=>old.id===j.id)&&!['queued','running'].includes(j.status))){await render();return;}
        if(currentRoute==='jobs')$('#content').innerHTML=jobsPage();
      }
    }
  }catch(error){toast(error.message,true);}
  await refreshTopology();
}
async function refreshTopology(force=false){
  if(topologyBusy||$('.member-name-input')||demo||document.hidden||$('#modal').open||!['overview','machines','replica'].includes(currentRoute)||!profile()||(!force&&Date.now()-topologyChecked<10000)||document.body.classList.contains('auth-pending'))return;
  topologyBusy=true;topologyChecked=Date.now();const requestId=renderId,pid=profile().id,route=currentRoute;
  try{const data=await api(`/profiles/${pid}/status`);if(requestId!==renderId||demo||profile()?.id!==pid||document.body.classList.contains('auth-pending'))return;currentStatus=data;statusError='';statusCache.set(pid,{data,error:'',ts:Date.now()});window.zmUiCache?.set('mongo:status:'+pid,data);const saved=state.profiles.find(p=>p.id===pid);if(saved&&data.seeds)saved.seeds=data.seeds;}
  catch(error){if(requestId!==renderId||demo||profile()?.id!==pid||document.body.classList.contains('auth-pending'))return;currentStatus=null;statusError=error.message;statusCache.set(pid,{data:null,error:error.message,ts:Date.now()});}
  finally{topologyBusy=false;}
  if(requestId===renderId&&!$('.member-name-input')&&!$('#modal').open&&!document.body.classList.contains('auth-pending')){
    $('#content').innerHTML=({overview,machines:machinePage,replica:replicaPage,upgrade:upgradePage})[route]();
    if(route==='machines'){
      const endpoint=new URLSearchParams(location.hash.split('?')[1]).get('member');
      for(const row of document.querySelectorAll('tr[data-node]'))row.classList.toggle('selected-node',row.dataset.node===endpoint);
    }
  }
}
function showLogin(){managerLogin();}
async function enterWorkspace(auth){
  currentAuth=auth;
  csrfToken=auth.csrf||'';$('#login-root').replaceChildren();$('#login-root').hidden=true;document.body.classList.remove('auth-pending');
  const logoutBtn=$('#logout-button');
  logoutBtn.hidden=!auth.enabled&&!demo;
  const logoutTxt=uiText("Đăng xuất");
  logoutBtn.innerHTML=`<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/></svg><span class="logout-label">${esc(logoutTxt)}</span>`;
  logoutBtn.title=logoutTxt;
  logoutBtn.setAttribute('aria-label',logoutTxt);
  const roleTag=window.zmWorkspaceHelper?window.zmWorkspaceHelper.roleLabel(auth.role,uiLanguage==='en'):(auth.role||'');
  $('#admin-username').textContent=auth.username||'';
  const accountLabel=dataLabel('Tài khoản của tôi','My account')+' · '+auth.username;
  const accountButton=$('.account-profile');
  accountButton.title=accountLabel;
  accountButton.setAttribute('aria-label',accountLabel);
  $('#admin-avatar').textContent=(auth.username||'AD').slice(0,2).toUpperCase();
  const topActions=$('.account-actions');
  topActions.querySelectorAll('.zm-extra-btn').forEach(el=>el.remove());
  if(auth.workspace_owner&&auth.workspace_owner.id&&auth.workspace_owner.id!==auth.user_id){
    const wsBtn=document.createElement('button');
    wsBtn.type='button';wsBtn.className='button small warn zm-extra-btn';
    wsBtn.textContent=dataLabel('Workspace: ','Workspace: ')+auth.workspace_owner.username+' ✕';
    wsBtn.onclick=()=>window.zmWorkspaceHelper.setTarget('');
    topActions.prepend(wsBtn);
  }
  const restoreOpenJob=()=>{
    if(demo||$('#modal').open)return;
    const saved=sessionStorage.getItem('mongo-open-job');
    if(saved){openJob(saved).catch(()=>sessionStorage.removeItem('mongo-open-job'));return;}
    const dismissed=sessionStorage.getItem('mongo-dismissed-job');
    const active=jobs().find(j=>['queued','running'].includes(j.status)&&j.id!==dismissed);
    if(active)openJob(active.id).catch(()=>{});
  };
  const cachedState=!demo?window.zmUiCache?.get('mongo:state'):null;
  if(cachedState){
    state=cachedState;updateChrome();render();
    refreshState().then(()=>{render();restoreOpenJob();}).catch(error=>toast(error.message,true));
  }else{
    await refreshState();await render();restoreOpenJob();
  }
  warmMongoDataTab();
  clearInterval(pollTimer);pollTimer=setInterval(poll,2500);
}
function warmMongoDataTab(){
  const pid=profile()?.id;
  if(demo||!pid)return;
  const qKey=`${pid}:databases`;
  const existing=queryCache.get(qKey)||window.zmUiCache?.getEntry('mongo:query:'+qKey);
  if(existing&&Date.now()-existing.ts<=15000)return;
  api(`/profiles/${pid}/query/databases`).then(data=>{
    queryCache.set(qKey,{data,ts:Date.now()});
    window.zmUiCache?.set('mongo:query:'+qKey,data);
  }).catch(()=>{});
}
async function boot(){
  try{
    if(demo){await enterWorkspace({authenticated:true,username:'demo',role:'user',enabled:false});return;}
    const auth=await api('/auth/status');
    if(!auth.authenticated){showLogin();return;}
    await enterWorkspace(auth);
  }catch(error){$('#login-root').textContent=error.message;}
}
boot();

document.querySelector('#open-vps').addEventListener('click',async event=>{
  event.preventDefault();
  try{
    const links=demo?{vps:'/vps/'}:await api('/manager-links').catch(()=>({vps:'/vps/'}));
    sessionStorage.setItem('zm-mongo-route',location.hash);
    const url=new URL(links?.vps||'/vps/',location.href);
    const machine=document.querySelector('[name=compatibility_host]')?.value;
    if(machine&&!demo)url.searchParams.set('machine',machine);
    location.assign(url);
  }catch(error){toast(error.message,true);}
});

function openMongoSeedBulk(){
  const pid=profile()?.id||'';
  const defaultSeeds=(profile()?.seeds||[]).join('\n');
  modal(uiText('Thêm nhiều máy chủ từ Seed list'),`<form id="seed-bulk-form"><div class="modal-body"><div class="form-grid">
    <label class="field wide">${uiText('Seed list (mỗi dòng 1 IP hoặc IP:port)')}<textarea name="seeds" rows="5" required placeholder="171.244.21.247:27017\n160.191.87.38:27017">${esc(defaultSeeds)}</textarea></label>
    <label class="field">User SSH<input name="user" value="root" required></label>
    <label class="field">Port SSH<input name="port" type="number" value="22" min="1" max="65535"></label>
    <label class="field">${uiText('Xác thực SSH')}<select name="ssh_auth"><option value="password">${uiText('Mật khẩu SSH')}</option><option value="key">SSH key / Agent</option></select></label>
    <label class="field">${uiText('Mật khẩu SSH')}<input name="ssh_password" type="password" autocomplete="new-password"></label>
    <label class="field wide" hidden>${uiText('SSH private key (tùy chọn)')}<input name="identity" placeholder="~/.ssh/id_ed25519"></label>
  </div><p style="margin:10px 0 6px"><button type="button" class="button" id="mongo-seed-test">${uiText('Kiểm tra kết nối')}</button></p><output id="mongo-seed-feedback" style="display:block;font-size:12px;margin-bottom:6px"></output><div id="form-error"></div></div><div class="modal-footer">${button(uiText('Hủy'),'modal-close')}<button class="button primary" type="submit">${icon('check')}${uiText('Thêm tất cả')}</button></div></form>`);
  const f=$('#seed-bulk-form'),auth=f.elements.ssh_auth,testBtn=$('#mongo-seed-test'),fb=$('#mongo-seed-feedback');
  const sync=()=>{const pw=auth.value==='password';f.elements.ssh_password.closest('label').hidden=!pw;f.elements.ssh_password.disabled=!pw;f.elements.identity.closest('label').hidden=pw;f.elements.identity.disabled=pw;};
  setupSshKeyDropzone(f);auth.onchange=sync;sync();
  testBtn.onclick=async()=>{
    const raw=Object.fromEntries(new FormData(f));
    const lines=[...new Set((raw.seeds||'').split(/[\n,]+/).map(s=>s.trim()).filter(Boolean))];
    if(!lines.length){fb.textContent=uiText('Nhập ít nhất một seed.');return;}
    if(demo){fb.textContent=uiText('Chế độ minh họa không kết nối SSH thật.');return;}
    testBtn.disabled=true;fb.textContent=uiText('Đang kiểm tra kết nối…');
    const out=[];
    try{
      for(const line of lines){
        const m=line.match(/^\[?([^\]]+?)\](?::(\d+))?$/)||line.match(/^([^:]+)(?::(\d+))?$/);
        const host=m[1],port=Number(raw.port||22);
        const payload={host,port,user:(raw.user||'').trim(),ssh_auth:raw.ssh_auth,ssh_password:raw.ssh_auth==='password'?raw.ssh_password:'',identity:raw.ssh_auth==='key'?(raw.identity||'').trim():''};
        try{
          let res=await api('/machines/connection-test',{method:'POST',body:JSON.stringify({...payload,expected:''})});
          if(res.fingerprint)res=await api('/machines/connection-test',{method:'POST',body:JSON.stringify({...payload,expected:res.fingerprint})});
          out.push('✓ '+host+': '+(res.hostname||host)+' ('+res.user+')');
        }catch(err){out.push('✗ '+host+': '+err.message);}
        if(fb.isConnected)fb.innerHTML=out.map(esc).join('<br>');
      }
    }finally{testBtn.disabled=false;}
  };
  f.onsubmit=async e=>{
    e.preventDefault();const btn=e.submitter;btn.disabled=true;$('#form-error').innerHTML='';
    try{
      const raw=Object.fromEntries(new FormData(f));
      const lines=raw.seeds.split(/[\n,]+/).map(s=>s.trim()).filter(Boolean);
      if(!lines.length)throw new Error(uiText('Nhập ít nhất một seed.'));
      const batch=lines.map(line=>{
        const m=line.match(/^\[?([^\]]+?)\](?::(\d+))?$/)||line.match(/^([^:]+)(?::(\d+))?$/);
        const host=m[1],mongo_endpoint=line.includes(':')?line:(host+':27017');
        return {record_id:'',machine:{auto_name:true,name:host,mode:'ssh',host,port:Number(raw.port||22),user:raw.user.trim(),ssh_auth:raw.ssh_auth,ssh_password:raw.ssh_auth==='password'?(raw.ssh_password||null):'',identity:raw.ssh_auth==='key'?raw.identity.trim():'',service:'mongod',votes:1,priority:1,profile_id:pid,mongo_endpoint}};
      });
      await api('/machines/batch',{method:'POST',body:JSON.stringify(batch)});
      $('#modal').close();toast(uiText('Đã thêm các máy chủ từ Seed list.'));await refreshState();await render();
    }catch(err){formError(err);}finally{btn.disabled=false;}
  };
}

function setupSshKeyDropzone(root){
  if(!root)return;
  for(const inp of root.querySelectorAll('input[name="identity"],input[name$="_identity"]')){
    if(inp.dataset.sshDropReady)continue;
    inp.dataset.sshDropReady='1';
    const wrap=document.createElement('span');wrap.className='ssh-key-drop';
    inp.parentNode.insertBefore(wrap,inp);wrap.append(inp);
    const btn=document.createElement('button');btn.type='button';btn.className='button small ssh-key-import';btn.textContent=uiText('Nhập file');
    const picker=document.createElement('input');picker.type='file';picker.hidden=true;document.body.append(picker);
    const status=document.createElement('small');status.className='ssh-key-hint';
    wrap.append(btn);
    const field=inp.closest('label,.field');
    if(field){const existing=field.querySelector('small');if(existing)existing.after(status);else field.append(status);}
    const importText=async(filename,content)=>{
      if(demo){status.textContent=uiText('Chế độ minh họa không lưu key thật.');return;}
      status.textContent=uiText('Đang nhập SSH key…');status.classList.remove('is-error');
      try{
        const res=await api('/ssh-keys/import',{method:'POST',body:JSON.stringify({filename:filename||'id_key',content})});
        inp.value=res.path;inp.dispatchEvent(new Event('input',{bubbles:true}));
        const isPub=/^(ssh-|ecdsa-sha2-|sk-ssh-|-----BEGIN PUBLIC KEY)/.test(content.trim());
        status.textContent=uiText('Đã nhập: ')+res.name+(isPub?uiText(' (Lưu ý: đây là public key, SSH thường cần private key)'):' (0600)');
      }catch(err){status.textContent=err.message;status.classList.add('is-error');}
    };
    const handleFile=async file=>{
      if(!file)return;
      if(file.size>65536){status.textContent=uiText('File quá lớn (tối đa 64 KB).');status.classList.add('is-error');return;}
      await importText(file.name,await file.text());
    };
    btn.onclick=e=>{e.preventDefault();e.stopPropagation();picker.click();};
    picker.onchange=()=>{if(picker.files[0])handleFile(picker.files[0]);picker.value='';};
    root.closest('dialog')?.addEventListener('close',()=>picker.remove(),{once:true});
    const target=field||wrap;
    for(const ev of ['dragenter','dragover']){target.addEventListener(ev,e=>{e.preventDefault();e.stopPropagation();wrap.classList.add('is-dragover');});}
    target.addEventListener('dragleave',e=>{if(!target.contains(e.relatedTarget))wrap.classList.remove('is-dragover');});
    target.addEventListener('drop',e=>{e.preventDefault();e.stopPropagation();wrap.classList.remove('is-dragover');const f=e.dataTransfer?.files?.[0];if(f)handleFile(f);});
    inp.addEventListener('paste',e=>{const txt=e.clipboardData?.getData('text')||'';if(txt.includes('PRIVATE KEY')){e.preventDefault();importText('pasted_key',txt);}});
  }
}
document.addEventListener('input',e=>{
  if(e.target?.id!=='find-mongo-server')return;
  mongoServerQuery=e.target.value;mongoServerPage=1;
  render().then(()=>{const inp=$('#find-mongo-server');if(inp){inp.focus();inp.setSelectionRange(inp.value.length,inp.value.length);}});
});
document.addEventListener('change',e=>{
  if(e.target?.id!=='mongo-srv-ps')return;
  mongoServerPageSize=Number(e.target.value);sessionStorage.setItem('mongo-srv-ps',String(mongoServerPageSize));mongoServerPage=1;render();
});
