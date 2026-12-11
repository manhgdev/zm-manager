const $ = selector => document.querySelector(selector);
const _zmDetectLang = () => {
  const saved = localStorage.getItem('mongo-manager-language');
  if (saved === 'vi' || saved === 'en') return saved;
  const langs = Array.isArray(navigator.languages) && navigator.languages.length ? navigator.languages : [navigator.language || ''];
  return langs.some(code => /^vi\b/i.test(String(code || '').trim())) ? 'vi' : 'en';
};
const en = _zmDetectLang() === 'en';
document.documentElement.lang = en ? 'en' : 'vi';
const dataLabel = (vi, english) => en ? english : vi;
const english = {'Đăng nhập':'Sign in','Đăng ký':'Register','Mật khẩu':'Password','QUẢN TRỊ HỆ THỐNG':'SYSTEM ADMINISTRATION','Quản lý các cụm MongoDB và VPS của bạn.':'Manage your MongoDB clusters and servers.','Phiên tự hết hạn sau 30 phút không hoạt động.':'Your session expires after 30 minutes of inactivity.','Đóng':'Close','Hủy':'Cancel'};
const uiText = text => en ? english[text] || text : text;
const esc = value => String(value).replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
const params = new URLSearchParams(location.search);
const _zmAppClient = () => window.pywebview?.api ? 'desktop' : (window.zmAndroid ? 'android' : '');
let desktopMode = Boolean(_zmAppClient());
const isChangePasswordRoute = location.pathname.replace(/\/+$/, '') === '/change-password';
let target;
try{target=new URL(params.get('next') || (isChangePasswordRoute ? '/change-password' : '/mongodb/'),location.origin);}catch{target=new URL('/mongodb/',location.origin);}
function appReturnHref(){
  const raw = params.get('next');
  if (raw) {
    try {
      const u = new URL(raw, location.origin);
      if (u.origin === location.origin && !['/login', '/change-password', '/change-password/'].includes(u.pathname)) {
        return u.href;
      }
    } catch {}
  }
  return '/mongodb/';
}
function finish(){
  const allowed = target.origin === location.origin && ['/mongodb/', '/vps/', '/', '/change-password', '/change-password/'].includes(target.pathname);
  location.replace(allowed ? target.href : '/mongodb/');
}
let csrf = '';
let allowRegistration = true;
let googleEnabled = false;
let emailResetEnabled = false;
async function api(path, data){
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 12000);
  try{
    const appKind = _zmAppClient();
    const hdrs = {'Content-Type':'application/json','X-MongoDB-Manager':'1','X-CSRF-Token':csrf};
    if (appKind) hdrs['X-ZM-App'] = appKind;
    const response = await fetch('/api'+path,{method:data?'POST':'GET',headers:hdrs,body:data?JSON.stringify(data):undefined,signal:ctrl.signal});
    const result = await response.json();
    if(!response.ok)throw new Error(typeof result.detail==='string'?result.detail:'HTTP '+response.status);
    return result;
  }catch(err){
    if(err&&err.name==='AbortError')throw new Error(dataLabel('Kết nối tới máy chủ quá thời gian (12s). Thử tải lại trang.','Server request timed out (12s). Please reload.'));
    throw err;
  }finally{clearTimeout(timer);}
}
function languagePicker(){
  return '<select class="language-picker" data-language aria-label="Language"><option value="vi" '+(!en?'selected':'')+'>Tiếng Việt</option><option value="en" '+(en?'selected':'')+'>English</option></select>';
}
function svgIcon(paths){
  return '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="flex-shrink:0">'+paths+'</svg>';
}
const loginIcons={
  register:svgIcon('<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><line x1="19" y1="8" x2="19" y2="14"/><line x1="22" y1="11" x2="16" y2="11"/>'),
  forgot:svgIcon('<circle cx="7.5" cy="15.5" r="5.5"/><path d="m21 2-9.6 9.6"/><path d="m15.5 7.5 3 3L22 7l-3-3"/>'),
  back:svgIcon('<path d="M19 12H5"/><path d="m12 19-7-7 7-7"/>'),
  login:svgIcon('<path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4"/><polyline points="10 17 15 12 10 7"/><line x1="15" y1="12" x2="3" y2="12"/>'),
  privacy:svgIcon('<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><path d="m9 12 2 2 4-4"/>')
};
function button(label, action, glyph='', tone=''){
  const cls=tone==='text-button'?'text-button':('button'+(tone?' '+tone:''));
  return '<button type="button" class="'+cls+'" data-act="'+action+'">'+(glyph||'')+label+'</button>';
}
function passwordControl(input){
  return '<span class="password-control">'+input+'<button type="button" data-act="password-toggle" aria-pressed="false" aria-label="'+dataLabel('Hiện mật khẩu','Show password')+'"><svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor"><path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/></svg></button></span>';
}
function field(name,label,value='',type='text',help='',wide=false){
  const input='<input name="'+name+'" type="'+type+'" value="'+esc(value)+'" autocomplete="'+(type==='password'?(name==='current_password'?'current-password':'new-password'):'username')+'">';
  return '<label class="field '+(wide?'wide':'')+'"><span>'+label+'</span>'+(type==='password'?passwordControl(input):input)+(help?'<small>'+help+'</small>':'')+'</label>';
}
function modal(title,body,footer=''){
  $('#modal-content').innerHTML='<div class="modal-header"><h2>'+title+'</h2></div>'+body+(footer?'<div class="modal-footer">'+footer+'</div>':'');
  if(!$('#modal').open)$('#modal').showModal();
}
function recoveryCopy(value){
  return `<div class="recovery-copy"><code>${esc(value)}</code>${button(dataLabel('Sao chép','Copy'),'copy-recovery','','small')}</div>`;
}
function showRecoveryCode(code){
  const t=dataLabel;
  modal(t('Lưu mã khôi phục','Save your recovery code'),`<div class="modal-body"><p>${t('Lưu mã này để đặt lại mật khẩu khi cần. Mã chỉ hiển thị lần này.','Save this code to reset your password later. It is displayed only once.')}</p>${recoveryCopy(code)}</div>`,button(uiText('Đóng'),'modal-close'));
}
const recoveryViewKey='mongo-manager-recovery-view';
function showRecoveryHelp(savedMethod='Terminal'){
  const t=dataLabel;
  const methods={Terminal:'bash start-web.sh',PM2:'pm2 restart mongodb-manager',systemd:'sudo systemctl restart mongodb-manager'};
  modal(t('Hướng dẫn lấy lại mật khẩu','Password recovery guide'),`<div class="modal-body recovery-help">
    <div class="recovery-methods" role="group" aria-label="${t('Cách chạy Manager','Launch method')}">${Object.keys(methods).map(name=>`<button type="button" class="button small" data-method="${name}" aria-pressed="${name==='Terminal'}">${name}</button>`).join('')}</div>
    <div id="recovery-steps"></div></div>`,button(uiText('Đóng'),'modal-close'));
  function updateSteps(method){
    localStorage.setItem(recoveryViewKey,method);
    const systemd=method==='systemd';
    const command=systemd?'sudo -u mongodb-manager /opt/mongodb-manager/.venv/bin/python -m web.manage --data-dir /var/lib/mongodb-manager-web':'.venv/bin/python -m web.manage';
    const location=systemd?t('Trên VPS dùng service systemd đi kèm Manager.','On the VPS using the bundled systemd service.'):t('Mở terminal tại thư mục source của Manager.','Open a terminal in the Manager source directory.');
    $('#recovery-steps').innerHTML=`<section><h3>${t('1. Đặt mật khẩu mới','1. Set a new password')}</h3><p>${location} ${t('Thay USERNAME bằng tên đăng nhập, rồi nhập mật khẩu mới hai lần.','Replace USERNAME with your login and enter the new password twice.')}</p>
      ${recoveryCopy(command+' create-admin --username USERNAME --replace')}
      ${systemd?'':`<small>${t('Nếu dùng MONGO_MANAGER_DATA riêng, đặt biến này như khi chạy Manager.','If you use a custom MONGO_MANAGER_DATA, set it as you do when starting Manager.')}</small>`}
      </section><section><h3>${t('2. Khởi động lại Manager','2. Restart Manager')}</h3><p>${method==='Terminal'?t('Dừng Manager bằng Ctrl+C, chạy lệnh dưới đây rồi đăng nhập lại.','Stop Manager with Ctrl+C, run this command, then sign in again.'):t('Chạy lệnh sau rồi đăng nhập bằng mật khẩu mới.','Run this command, then sign in with the new password.')}</p>
      ${recoveryCopy(methods[method])}</section>`;
  }
  const buttons=document.querySelectorAll('.recovery-methods button');
  const selectMethod=method=>{
    for(const option of buttons)option.setAttribute('aria-pressed',String(option.dataset.method===method));
    updateSteps(method);
  };
  for(const item of buttons)item.onclick=()=>selectMethod(item.dataset.method);
  selectMethod(Object.hasOwn(methods,savedMethod)?savedMethod:'Terminal');
  $('#modal').addEventListener('close',()=>{
    if($('#recovery-form'))localStorage.setItem(recoveryViewKey,'form-admin');
  },{once:true});
}
function showRecoveryForm(){
  localStorage.setItem(recoveryViewKey,'form-email');
  const t=dataLabel;
  const notice=emailResetEnabled?'':`<div class="callout" style="margin:8px 0">${t('Chưa cấu hình máy chủ gửi Email (SMTP). Admin cần vào <strong>Hệ thống → Google &amp; Email</strong> để thiết lập trước khi gửi mã.','Email (SMTP) is not configured yet. Admin needs to configure <strong>System → Google &amp; Email</strong> first.')} ${button(t('Hướng dẫn cho Admin','Admin CLI guide'),'recovery-help','','text-button')}</div>`;
  $('#login-root').innerHTML=`<form id="recovery-form" data-mode="email" class="login-card recovery-card">
    <div class="recovery-heading"><div class="brand"><span class="brandmark">z</span><span>ZM Manager</span></div>${languagePicker()}</div>
    <header><h2>${t('Đặt lại mật khẩu','Reset password')}</h2>
    <p>${t('Nhập tên đăng nhập hoặc email đã liên kết để nhận mã OTP 6 số (hiệu lực 15 phút).','Enter your username or linked email to receive a 6-digit OTP (valid 15 minutes).')}</p></header>
    ${notice}
    <label class="field"><span>${t('Tên đăng nhập hoặc Email','Username or Email')}</span>
      <div style="display:flex;gap:8px;align-items:stretch">
        <input name="identifier" autocomplete="username" placeholder="manhg hoặc email@gmail.com" style="flex:1;min-width:0">
        <button type="button" class="button" data-act="send-email-code" style="flex-shrink:0;white-space:nowrap">${t('Gửi mã','Send code')}</button>
      </div>
      <small id="email-code-status" style="color:#186b4b;font-weight:550"></small>
    </label>
    <label class="field"><span>${t('Mã xác nhận 6 số','6-digit code')}</span><input name="code" inputmode="numeric" autocomplete="one-time-code" maxlength="6" placeholder="000000" style="letter-spacing:.2em;font-weight:600"></label>
    <div class="recovery-passwords">${field('password',t('Mật khẩu mới','New password'),'','password',t('Ít nhất 6 ký tự','At least 6 characters'))}${field('repeat',t('Nhập lại mật khẩu','Confirm password'),'','password')}</div>
    <div id="login-error" role="alert"></div><button type="submit" class="button primary">${t('Đặt lại mật khẩu','Reset password')}</button><div style="display:flex;justify-content:center">${button(t('Quay lại đăng nhập','Back to sign in'),'back-login',loginIcons.back,'text-button')}</div></form>`;
  for(const input of $('#recovery-form').querySelectorAll('input'))input.required=true;
  $('#recovery-form').elements.password.minLength=6;
}
function showLogin(message='',setup=false,register=false){
  localStorage.removeItem(recoveryViewKey);
  if($('#modal').open)$('#modal').close();
  const root=$('#login-root');
  const t=dataLabel;
  const isNew=setup||register;
  const title=setup?t('Tạo tài khoản quản trị đầu tiên','Create the first administrator account'):(register?t('Đăng ký tài khoản','Create an account'):uiText("Đăng nhập"));
  const sub=register?t('Mỗi người dùng có không gian lưu trữ và quản lý cụm/VPS riêng.','Each user gets an isolated workspace for clusters and servers.'):uiText("Quản lý các cụm MongoDB và VPS của bạn.");
  const switchLinks=setup
    ?`<div style="display:flex;flex-direction:column;gap:8px;align-items:center">${button(t('Đã có tài khoản? Kết nối máy chủ Web','Already have an account? Connect Web Server'),'connect-remote','','text-button')}${desktopMode?button(t('Bỏ qua, dùng ngay trên máy này','Skip, use locally on this device'),'quick-local-setup','','text-button'):''}</div>`
    :(register
    ?`<div style="display:flex;justify-content:center">${button(t('Đã có tài khoản? Đăng nhập','Already have an account? Sign in'),'back-login',loginIcons.login,'text-button')}</div>`
    :`<div style="display:flex;justify-content:space-between;align-items:center;gap:8px 12px;flex-wrap:wrap">${allowRegistration?button(t('Đăng ký tài khoản mới','Create an account'),'show-register',loginIcons.register,'text-button'):'<span></span>'}${button(t('Quên mật khẩu?','Forgot password?'),'forgot-password',loginIcons.forgot,'text-button')}</div>`);
  const landingLink=`<div style="display:flex;justify-content:center;gap:14px;flex-wrap:wrap;padding-top:12px;margin-top:2px;border-top:1px solid #edf2ee"><a href="/" class="text-button">${loginIcons.back}${t('Trang giới thiệu','Overview')}</a><a href="/privacy" class="text-button">${loginIcons.privacy}${t('Chính sách bảo mật','Privacy Policy')}</a></div>`;
  const demoBtn=(!setup&&!register)?`<button type="button" class="button" data-act="demo-preview" style="justify-content:center;width:100%">${t('Xem thử giao diện (Demo)','Try Demo Mode')}</button>`:'';
  const rememberSaved=localStorage.getItem('zm-login-remember')==='1';
  const rememberBox=!desktopMode?`<label class="field checkbox" style="display:flex;flex-direction:row;align-items:center;gap:8px;font-size:13px;font-weight:500;cursor:pointer;margin:2px 0"><input type="checkbox" name="remember" id="login-remember" ${rememberSaved?'checked':''} style="width:16px;height:16px;margin:0;flex-shrink:0"><span>${t('Giữ đăng nhập 7 ngày (không tự đăng xuất)','Keep me signed in for 7 days (no auto-logout)')}</span></label>`:'';
  const googleBtn=googleEnabled?`<a id="google-login-btn" href="/api/auth/google/login?next=${encodeURIComponent(target.pathname)}${(!desktopMode&&rememberSaved)?'&remember=1':''}" class="button" style="justify-content:center;gap:10px;width:100%"><svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true"><path fill="#4285F4" d="M23.5 12.3c0-.8-.1-1.6-.2-2.3H12v4.5h6.5c-.3 1.5-1.1 2.8-2.4 3.6v3h3.9c2.3-2.1 3.5-5.2 3.5-8.8z"/><path fill="#34A853" d="M12 24c3.2 0 6-1.1 8-3l-3.9-3c-1.1.7-2.5 1.2-4.1 1.2-3.1 0-5.8-2.1-6.7-5H1.3v3.1C3.3 21.3 7.3 24 12 24z"/><path fill="#FBBC05" d="M5.3 14.2c-.2-.7-.4-1.4-.4-2.2s.1-1.5.4-2.2V6.7H1.3C.5 8.3 0 10.1 0 12s.5 3.7 1.3 5.3l4-3.1z"/><path fill="#EA4335" d="M12 4.8c1.8 0 3.4.6 4.6 1.8l3.5-3.5C17.9 1.2 15.2 0 12 0 7.3 0 3.3 2.7 1.3 6.7l4 3.1c.9-2.9 3.6-5 6.7-5z"/></svg><span>${t('Đăng nhập bằng Google','Sign in with Google')}</span></a>`:'';
  const idleText=uiText("Phiên tự hết hạn sau 30 phút không hoạt động.");
  const keepText=t('Phiên được giữ trong 7 ngày, không tự đăng xuất khi không hoạt động.','Session stays active for 7 days with no idle auto-logout.');
  const sessionNote=desktopMode?t('Phiên đăng nhập được giữ trên ứng dụng này.','Session stays signed in on this app.'):(rememberSaved?keepText:idleText);
  root.innerHTML=`<form id="login-form" data-setup="${setup}" data-register="${register}" class="login-card"><div class="recovery-heading"><div class="brand"><span class="brandmark">z</span><span>ZM Manager</span></div>${languagePicker()}</div><div class="eyebrow">${uiText("QUẢN TRỊ HỆ THỐNG")}</div><h2>${title}</h2><p>${sub}</p><label class="field"><span>Username</span><input name="username" autocomplete="username" required maxlength="80"></label><label class="field"><span>${uiText("Mật khẩu")}</span>${passwordControl('<input name="password" type="password" autocomplete="'+(isNew?'new-password':'current-password')+'" required maxlength="1000" '+(isNew?'minlength="6"':'')+'>')}</label>${isNew?field('repeat',t('Nhập lại mật khẩu','Confirm password'),'','password'):''}${register?field('email',t('Email (tùy chọn — để khôi phục mật khẩu)','Email (optional — for password reset)'),'','email'):''}${rememberBox}<div id="login-error" role="alert">${message?esc(message):''}</div><button type="submit" class="button primary">${setup?t('Tạo tài khoản','Create account'):(register?uiText('Đăng ký'):uiText("Đăng nhập"))}</button>${googleBtn}${demoBtn}<small id="login-session-note">${isNew?t('Mật khẩu từ 6 ký tự.', 'Use at least 6 characters.'):sessionNote}</small>${switchLinks}${landingLink}</form>`;
  const remEl=$('#login-remember');
  if(remEl){
    remEl.onchange=()=>{
      const on=remEl.checked;
      localStorage.setItem('zm-login-remember',on?'1':'0');
      const note=$('#login-session-note');
      if(note&&!isNew)note.textContent=on?keepText:idleText;
      const g=$('#google-login-btn');
      if(g)g.href=`/api/auth/google/login?next=${encodeURIComponent(target.pathname)}${on?'&remember=1':''}`;
    };
  }
}
async function openConnectModal(backToApp=false){
  const t=dataLabel;
  let current='';
  try{if(window.pywebview?.api?.get_server_url)current=await window.pywebview.api.get_server_url();}catch{}
  const savedUrl=current||localStorage.getItem('zm-remote-server-url')||'https://vm.zivofly.com';
  const localBtn=window.pywebview?.api?.use_local_server?button(t('Dùng máy chủ cục bộ','Use Local Server'),'use-local-server'):'';
  modal(t('Kết nối máy chủ Web','Connect to Web Server'),`<form id="connect-remote-form"><div class="modal-body">
    <p style="margin:0 0 12px;font-size:12px;color:var(--muted)">${t('Nhập địa chỉ ZM Manager đã triển khai trên web (ví dụ: https://vm.zivofly.com) để đăng nhập bằng tài khoản sẵn có và đồng bộ dữ liệu trên mọi thiết bị.','Enter your deployed ZM Manager web URL (e.g. https://vm.zivofly.com) to sign in with an existing account and sync your database across devices.')}</p>
    <div class="form-grid"><label class="field wide"><span>${t('Địa chỉ máy chủ (URL)','Server URL')}</span><input name="server_url" type="url" required placeholder="https://vm.zivofly.com" value="${esc(savedUrl)}"></label></div>
    <p role="alert" class="form-error"></p></div>
    <div class="modal-footer">${localBtn}${button(uiText('Hủy'),'modal-close')}<button class="button primary" type="submit">${t('Kết nối & Đăng nhập','Connect & Sign in')}</button></div></form>`);
  const form=$('#connect-remote-form');
  form.onsubmit=async e=>{
    e.preventDefault();
    const errEl=form.querySelector('.form-error');if(errEl)errEl.textContent='';
    let raw=(form.elements.server_url.value||'').trim().replace(/\/+$/,'');
    if(raw&&!/^https?:\/\//i.test(raw))raw='https://'+raw;
    try{
      const u=new URL(raw);
      if(!['http:','https:'].includes(u.protocol))throw new Error();
      const clean=u.origin;
      localStorage.setItem('zm-remote-server-url',clean);
      if(window.pywebview?.api?.set_server_url)await window.pywebview.api.set_server_url(clean);
      location.href=clean+'/login';
    }catch{
      if(errEl)errEl.textContent=t('URL không hợp lệ. Ví dụ: https://vm.zivofly.com','Invalid URL. Example: https://vm.zivofly.com');
    }
  };
  if(backToApp)$('#modal').addEventListener('close',()=>{if(!$('#login-form'))finish();},{once:true});
}
function editAccount(auth){
  const t=dataLabel;
  const roleNames={admin:'Admin',manager:t('Quản trị','Manager'),user:'User'};
  const roleBadge=roleNames[auth.role]||'User';
  document.title=t('Đổi mật khẩu — ZM Manager','Change password — ZM Manager');
  const backHref=appReturnHref();
  $('#login-root').innerHTML=`<form id="manager-admin-form" class="login-card">
    <div class="recovery-heading"><div class="brand"><span class="brandmark">z</span><span>ZM Manager</span></div>${languagePicker()}</div>
    <div class="eyebrow">${t('BẢO MẬT TÀI KHOẢN','ACCOUNT SECURITY')}</div>
    <h2>${t('Đổi mật khẩu','Change password')} <small style="font-weight:500;font-size:13px;opacity:.75">(${esc(roleBadge)})</small></h2>
    <p>${t('Cập nhật mật khẩu đăng nhập cho tài khoản ZM Manager của bạn. Sau khi đổi, phiên hiện tại sẽ đăng xuất và cấp mã khôi phục mới.','Update the sign-in password for your ZM Manager account. After saving, your current session will sign out and a new recovery code will be issued.')}</p>
    ${field('username',t('Tên đăng nhập','Username'),auth.username||'','text','',true)}
    ${auth.enabled?field('current_password',t('Mật khẩu hiện tại','Current password'),'','password','',true):''}
    ${field('password',t('Mật khẩu mới','New password'),'','password',t('Ít nhất 6 ký tự.','At least 6 characters.'),true)}
    ${field('repeat',t('Nhập lại mật khẩu mới','Confirm new password'),'','password','',true)}
    <div id="login-error" role="alert" class="form-error"></div>
    <button type="submit" class="button primary">${t('Lưu mật khẩu mới','Save new password')}</button>
    <div style="display:flex;justify-content:center;padding-top:10px;margin-top:2px;border-top:1px solid #edf2ee"><a href="${esc(backHref)}" class="text-button">${loginIcons.back}${t('Quay lại ứng dụng','Back to app')}</a></div>
  </form>`;
  const form=$('#manager-admin-form');
  if(form.elements.username)form.elements.username.required=true;
  if(form.elements.current_password)form.elements.current_password.required=true;
  if(form.elements.password){form.elements.password.required=true;form.elements.password.minLength=6;}
  if(form.elements.repeat)form.elements.repeat.required=true;
}
document.addEventListener('change',e=>{
  if(e.target.matches('[data-language]')){localStorage.setItem('mongo-manager-language',e.target.value);location.reload();}
});
document.addEventListener('click',async event=>{
  const gBtn=event.target.closest('#google-login-btn');
  const callPyBridge=(fn,args=[])=>{
    if(window.pywebview?.api?.[fn])return window.pywebview.api[fn](...args);
    const id=String(Date.now())+Math.random().toString(36).slice(2,6);
    if(window.pywebview?._jsApiCallback){window.pywebview._jsApiCallback(fn,args,id);return {ok:true};}
    if(window.webkit?.messageHandlers?.jsBridge){window.webkit.messageHandlers.jsBridge.postMessage(JSON.stringify({funcName:fn,params:args,id}));return {ok:true};}
    if(window.chrome?.webview?.postMessage&&window.pywebview){window.chrome.webview.postMessage([fn,JSON.stringify(args),id]);return {ok:true};}
    return null;
  };
  const openExt=(window.pywebview?.api?.open_external||window.pywebview?._jsApiCallback||window.webkit?.messageHandlers?.jsBridge||(window.chrome?.webview?.postMessage&&window.pywebview))
    ?(u=>callPyBridge('open_external',[u]))
    :(window.zmAndroid?.openExternal
      ?(u=>({ok:Boolean(window.zmAndroid.openExternal(u))}))
      :(window.webkit?.messageHandlers?.zmOpenExternal
        ?(u=>{window.webkit.messageHandlers.zmOpenExternal.postMessage(u);return {ok:true};})
        :null));
  if(gBtn&&openExt){
    event.preventDefault();
    const err=$('#login-error');
    const nonce=(crypto.randomUUID?crypto.randomUUID():Math.random().toString(36).slice(2)+Date.now());
    const authUrl=location.origin+'/api/auth/google/login?desktop_nonce='+encodeURIComponent(nonce)+'&next='+encodeURIComponent(location.pathname);
    try{
      const opened=await openExt(authUrl);
      if(!opened||opened.ok===false){location.href=gBtn.href;return;}
      if(err){err.style.color='#186b4b';err.textContent=dataLabel('Đang mở trình duyệt để đăng nhập Google… Hoàn tất trên trình duyệt rồi quay lại ứng dụng.','Opening browser for Google sign-in… Finish in your browser and return to the app.');}
      const started=Date.now();
      const poll=async()=>{
        if(Date.now()-started>180000){if(err){err.style.color='';err.textContent=dataLabel('Hết thời gian chờ đăng nhập Google.','Google sign-in timed out.');}return;}
        try{
          const hdrs={'X-MongoDB-Manager':'1'};
          const appKind=_zmAppClient();if(appKind)hdrs['X-ZM-App']=appKind;
          const res=await fetch('/api/auth/google/desktop-poll?nonce='+encodeURIComponent(nonce),{headers:hdrs});
          const data=await res.json().catch(()=>({}));
          if(data.status==='ok'){try{window.webkit?.messageHandlers?.zmCloseAuthSession?.postMessage('ok');}catch{}try{await callPyBridge('focus_app');}catch{}sessionStorage.removeItem('zm_workspace_user');finish();return;}
          if(data.status==='error'||!res.ok){if(err){err.style.color='';err.textContent=data.detail||dataLabel('Đăng nhập Google thất bại.','Google sign-in failed.');}return;}
        }catch{}
        setTimeout(poll,1200);
      };
      setTimeout(poll,1200);
    }catch{location.href=gBtn.href;}
    return;
  }
  const target=event.target.closest('[data-act]');
  if(!target)return;
  const act=target.dataset.act;
  if(act==='modal-close'){$('#modal').close();return;}
  if(act==='password-toggle'){
    const input=target.previousElementSibling, reveal=input.type==='password';
    input.type=reveal?'text':'password';target.setAttribute('aria-pressed',String(reveal));
    target.setAttribute('aria-label',reveal?dataLabel('Ẩn mật khẩu','Hide password'):dataLabel('Hiện mật khẩu','Show password'));return;
  }
  if(act==='copy-recovery'){
    const code=target.closest('.recovery-copy').querySelector('code');
    try{
      await navigator.clipboard.writeText(code.textContent);
      target.textContent=dataLabel('Đã sao chép','Copied');
    }catch{
      const range=document.createRange();range.selectNodeContents(code);
      const selection=window.getSelection();selection.removeAllRanges();selection.addRange(range);
      target.textContent=dataLabel('Nhấn Ctrl+C hoặc ⌘C','Press Ctrl+C or ⌘C');
    }
    return;
  }
  if(act==='recovery-help'){showRecoveryHelp();return;}
  if(act==='forgot-password'){showRecoveryForm();return;}
  if(act==='send-email-code'){
    const form=$('#recovery-form'),ident=(form?.elements?.identifier?.value||'').trim();
    const err=$('#login-error'),st=$('#email-code-status');
    if(err)err.textContent='';if(st)st.textContent='';
    if(!ident){if(err)err.textContent=dataLabel('Vui lòng nhập tên đăng nhập hoặc email.','Please enter username or email.');return;}
    target.disabled=true;
    try{
      await api('/auth/forgot-email',{identifier:ident});
      if(st)st.textContent=dataLabel('Đã gửi mã OTP 6 số nếu tài khoản có email liên kết.','6-digit OTP sent if account has a linked email.');
      let sec=30;
      const base=dataLabel('Gửi mã','Send code');
      target.textContent=`${sec}s`;
      const iv=setInterval(()=>{
        sec-=1;
        if(!document.body.contains(target)||sec<=0){clearInterval(iv);target.disabled=false;target.textContent=base;}
        else target.textContent=`${sec}s`;
      },1000);
    }catch(e){if(err)err.textContent=e.message;target.disabled=false;}
    return;
  }
  if(act==='show-register'){showLogin('',false,true);return;}
  if(act==='demo-preview'){
    localStorage.setItem('mongo-manager-demo','true');
    const rawNext=params.get('next')||'/vps/';
    let dest='/vps/';
    try{const u=new URL(rawNext,location.origin);if(u.origin===location.origin&&u.pathname!=='/login')dest=u.pathname+u.search+u.hash;}catch{}
    location.href=dest;
    return;
  }
  if(act==='back-login'){showLogin();return;}
  if(act==='connect-remote'){openConnectModal();return;}
  if(act==='use-local-server'){
    if(window.pywebview?.api?.use_local_server){const res=await window.pywebview.api.use_local_server();location.href=res.url;}
    return;
  }
  if(act==='quick-local-setup'){
    target.disabled=true;
    try{
      const rand=Array.from(crypto.getRandomValues(new Uint8Array(18)),b=>b.toString(36).padStart(2,'0')).join('').slice(0,24);
      await api('/auth/setup',{method:'POST',body:JSON.stringify({username:'local',password:rand})});
      finish();
    }catch(err){const output=$('#login-error');if(output)output.textContent=err.message;}
    finally{target.disabled=false;}
    return;
  }
});
document.addEventListener('submit',async event=>{
  if(event.target.id==='manager-admin-form'){
    event.preventDefault();
    const form=event.target, submit=form.querySelector('button[type=submit]');
    const {repeat,...body}=Object.fromEntries(new FormData(form));
    submit.disabled=true;
    try{
      if((body.password||'').length<6)throw new Error(dataLabel('Mật khẩu mới cần ít nhất 6 ký tự.','New password must be at least 6 characters.'));
      if(repeat!==body.password)throw new Error(dataLabel('Hai mật khẩu chưa khớp.','Passwords do not match.'));
      const updated=await api('/auth/account',body);
      if($('#modal').open)$('#modal').close();
      if(isChangePasswordRoute){
        try{target=new URL(appReturnHref(),location.origin);}catch{}
      }
      showLogin(dataLabel('Đã đổi mật khẩu thành công. Vui lòng đăng nhập lại.','Password changed successfully. Please sign in again.'));showRecoveryCode(updated.recovery_code);
    }catch(error){form.querySelector('[role=alert]').textContent=error.message;}
    finally{submit.disabled=false;}
    return;
  }
  if(!['login-form','recovery-form'].includes(event.target.id))return;event.preventDefault();
  const form=event.target,submit=form.querySelector('button[type=submit]');submit.disabled=true;$('#login-error').replaceChildren();
  try{
    const {repeat,...credentials}=Object.fromEntries(new FormData(form));
    const setup=form.dataset.setup==='true';
    const register=form.dataset.register==='true';
    const recovering=form.id==='recovery-form';
    if((setup||register||recovering)&&credentials.password!==repeat)throw new Error(dataLabel('Hai mật khẩu chưa khớp.','Passwords do not match.'));
    if(recovering){
      await api('/auth/reset-email',credentials);
      finish();return;
    }
    const endpoint=setup?'/auth/setup':(register?'/auth/register':'/auth/login');
    if(form.elements.remember)credentials.remember=Boolean(form.elements.remember.checked);
    await api(endpoint, credentials);
    sessionStorage.removeItem('zm_workspace_user');
    form.elements.password.value='';
    finish();
  }
  catch(error){const output=$('#login-error');if(output)output.textContent=error.message;}
  finally{submit.disabled=false;}
});
async function boot(){
  const auth=await api('/auth/status');
  csrf=auth.csrf;
  allowRegistration=auth.allow_registration!==false;
  desktopMode=desktopMode||Boolean(auth.desktop_mode);
  googleEnabled=Boolean(auth.google_enabled);
  emailResetEnabled=Boolean(auth.email_reset_enabled);
  if(params.get('connect')==='1'){
    if(auth.authenticated)$('#login-root').replaceChildren();
    else showLogin('',!auth.enabled,false);
    openConnectModal(Boolean(auth.authenticated));
    return;
  }
  if(auth.authenticated){
    if(isChangePasswordRoute||params.get('account')==='1'){
      editAccount(auth);
    }else finish();
    return;
  }
  const saved=localStorage.getItem(recoveryViewKey);
  const wantRegister=params.get('mode')==='register'&&auth.enabled&&allowRegistration;
  showLogin(params.get('error')||'',!auth.enabled,wantRegister);
  if(saved&&auth.enabled){
    if(saved==='form')showRecoveryForm('user');
    else if(saved==='form-admin')showRecoveryForm('admin');
    else{showRecoveryForm('admin');showRecoveryHelp(saved);}
  }
}
boot().catch(err=>showLogin(err.message));
