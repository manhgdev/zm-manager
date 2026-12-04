// Termius-style multi-tab, free-form split-pane & broadcast SSH terminal powered by xterm.js + WebSocket PTY.
let _xtermLoadPromise=null;
function ensureXtermLoaded(){
  if(window.Terminal&&window.FitAddon?.FitAddon)return Promise.resolve();
  if(_xtermLoadPromise)return _xtermLoadPromise;
  _xtermLoadPromise=(async()=>{
    if(!document.querySelector('link[href*="/vps/static/vendor/xterm.css"]')){
      const css=document.createElement('link');
      css.rel='stylesheet';css.href='/vps/static/vendor/xterm.css';
      document.head.append(css);
    }
    const loadScript=src=>new Promise((resolve,reject)=>{
      const existing=document.querySelector('script[src="'+src+'"]');
      if(existing){
        if(existing.dataset.loaded==='1'){resolve();return;}
        existing.addEventListener('load',()=>resolve(),{once:true});
        existing.addEventListener('error',()=>reject(new Error('Failed to load '+src)),{once:true});
        return;
      }
      const s=document.createElement('script');
      s.src=src;s.async=false;
      s.onload=()=>{s.dataset.loaded='1';resolve();};
      s.onerror=()=>reject(new Error('Failed to load '+src));
      document.head.append(s);
    });
    await loadScript('/vps/static/vendor/xterm.min.js');
    await loadScript('/vps/static/vendor/xterm-addon-fit.min.js');
  })().catch(err=>{_xtermLoadPromise=null;throw err;});
  return _xtermLoadPromise;
}
const termWorkspaces=[];
const termPanes=new Map();
let activeWsId='',wsSeq=0,paneSeq=0,termFontSize=Number(localStorage.getItem('vps-term-font')||13),linkedResize=localStorage.getItem('vps-term-link-resize')!=='0',termThemeId=localStorage.getItem('vps-term-theme')||'light';
const TERM_THEME_ORDER=['light','dark','termius','solarized-light','dracula'];
const TERM_THEMES={
  light:{
    label:['Sáng','Light'],icon:'☀',
    xterm:{background:'#ffffff',foreground:'#111827',cursor:'#186b4b',cursorAccent:'#ffffff',selectionBackground:'rgba(24,107,75,0.22)',black:'#1f2937',red:'#dc2626',green:'#15803d',yellow:'#b45309',blue:'#1d4ed8',magenta:'#7e22ce',cyan:'#0e7490',white:'#4b5563',brightBlack:'#6b7280',brightRed:'#ef4444',brightGreen:'#16a34a',brightYellow:'#d97706',brightBlue:'#2563eb',brightMagenta:'#9333ea',brightCyan:'#0891b2',brightWhite:'#111827'}
  },
  dark:{
    label:['Tối','Dark'],icon:'☾',
    xterm:{background:'#080b10',foreground:'#e6edf3',cursor:'#9da7b3',cursorAccent:'#080b10',selectionBackground:'rgba(56,139,253,0.35)',black:'#484f58',red:'#ff7b72',green:'#3fb950',yellow:'#d29922',blue:'#58a6ff',magenta:'#bc8cff',cyan:'#39c5cf',white:'#b1bac4',brightBlack:'#6e7681',brightRed:'#ffa198',brightGreen:'#56d364',brightYellow:'#e3b341',brightBlue:'#79c0ff',brightMagenta:'#d2a8ff',brightCyan:'#56d4dd',brightWhite:'#f0f6fc'}
  },
  termius:{
    label:['Termius','Termius'],icon:'☾',
    xterm:{background:'#141724',foreground:'#e8ecf8',cursor:'#3dd68c',cursorAccent:'#141724',selectionBackground:'rgba(61,214,140,0.28)',black:'#343b58',red:'#f7768e',green:'#3dd68c',yellow:'#e0af68',blue:'#7aa2f7',magenta:'#bb9af7',cyan:'#7dcfff',white:'#c0caf5',brightBlack:'#565f89',brightRed:'#ff899d',brightGreen:'#5ce6a0',brightYellow:'#f0c078',brightBlue:'#8db0ff',brightMagenta:'#c9adff',brightCyan:'#94d8ff',brightWhite:'#ffffff'}
  },
  'solarized-light':{
    label:['Solarized','Solarized'],icon:'☀',
    xterm:{background:'#fdf6e3',foreground:'#1e293b',cursor:'#268bd2',cursorAccent:'#fdf6e3',selectionBackground:'rgba(38,139,210,0.22)',black:'#073642',red:'#dc322f',green:'#657b00',yellow:'#b58900',blue:'#268bd2',magenta:'#d33682',cyan:'#2aa198',white:'#657b83',brightBlack:'#586e75',brightRed:'#cb4b16',brightGreen:'#859900',brightYellow:'#b58900',brightBlue:'#268bd2',brightMagenta:'#6c71c4',brightCyan:'#2aa198',brightWhite:'#002b36'}
  },
  dracula:{
    label:['Dracula','Dracula'],icon:'☾',
    xterm:{background:'#282a36',foreground:'#f8f8f2',cursor:'#50fa7b',cursorAccent:'#282a36',selectionBackground:'rgba(189,147,249,0.32)',black:'#21222c',red:'#ff5555',green:'#50fa7b',yellow:'#f1fa8c',blue:'#bd93f9',magenta:'#ff79c6',cyan:'#8be9fd',white:'#f8f8f2',brightBlack:'#6272a4',brightRed:'#ff6e6e',brightGreen:'#69ff94',brightYellow:'#ffffa5',brightBlue:'#d6acff',brightMagenta:'#ff92df',brightCyan:'#a4ffff',brightWhite:'#ffffff'}
  }
};
if(!TERM_THEMES[termThemeId])termThemeId='light';
const TERM_TPL_KEY='vps-term-templates';
let termTemplatesCache=null;

function termWsUrl(machineId,cols,rows){
  const proto=location.protocol==='https:'?'wss:':'ws:';
  const wsTarget=window.zmWorkspaceHelper?window.zmWorkspaceHelper.getTarget():'';
  return proto+'//'+location.host+'/api/vps/machines/'+encodeURIComponent(machineId)+'/terminal?cols='+cols+'&rows='+rows+(wsTarget?'&workspace_user='+encodeURIComponent(wsTarget):'');
}

function loadTermTemplates(){
  if(Array.isArray(termTemplatesCache))return termTemplatesCache;
  try{const raw=JSON.parse(localStorage.getItem(TERM_TPL_KEY)||'[]');termTemplatesCache=Array.isArray(raw)?raw:[];}catch{termTemplatesCache=[];}
  return termTemplatesCache;
}
function saveTermTemplates(list){
  termTemplatesCache=Array.isArray(list)?list:[];
  try{localStorage.setItem(TERM_TPL_KEY,JSON.stringify(termTemplatesCache));}catch{}
}
async function syncTermTemplatesFromServer(onUpdated){
  try{
    const res=await api('vps/terminal-templates');
    let remote=Array.isArray(res?.templates)?res.templates:[];
    const local=loadTermTemplates();
    if(!remote.length&&local.length){
      for(const tpl of local){
        try{
          const saved=await api('vps/terminal-templates',{id:tpl.id||'',name:tpl.name,broadcast:Boolean(tpl.broadcast),panes:tpl.panes||[]});
          remote.push(saved);
        }catch{}
      }
    }
    saveTermTemplates(remote);
    if(typeof onUpdated==='function')onUpdated();
  }catch{}
}

function buildAutoRects(count){
  if(count<=0)return [];
  if(count===1)return [{x:0,y:0,w:100,h:100}];
  const cols=count<=4?2:3;
  const rows=Math.ceil(count/cols);
  const rects=[];
  for(let i=0;i<count;i++){
    const r=Math.floor(i/cols),c=i%cols;
    const rowCount=(r===rows-1&&count%cols!==0)?(count%cols):cols;
    const w=100/rowCount,h=100/rows;
    rects.push({x:c*w,y:r*h,w,h});
  }
  return rects;
}

function createPane(workspaceId,machine,rect){
  const id='pane-'+(++paneSeq);
  const subtitle=machine.mode==='ssh'?(machine.user+'@'+machine.host+':'+machine.port):'local';
  const pane={
    id,workspaceId,machineId:machine.id,
    title:machine.name||machine.host||'VPS',subtitle,
    status:'connecting',term:null,fitAddon:null,ws:null,
    el:null,bodyEl:null,dotEl:null,bcastBtn:null,maxBtn:null,
    broadcastIncluded:true,
    rect:rect?{...rect}:{x:0,y:0,w:100,h:100}
  };
  termPanes.set(id,pane);
  return pane;
}

function createWorkspace(machines,title){
  const id='ws-'+(++wsSeq);
  const rects=buildAutoRects(machines.length);
  const panes=machines.map((m,i)=>createPane(id,m,rects[i]));
  const wsTitle=title||(panes.length===1?panes[0].title:(panes.length+' VPS'));
  const ws={
    id,title:wsTitle,broadcast:false,maximizedPaneId:'',templateId:'',
    activePaneId:panes[0]?.id||'',
    paneIds:panes.map(p=>p.id)
  };
  termWorkspaces.push(ws);
  activeWsId=id;
  return ws;
}

function disposePane(paneId){
  const pane=termPanes.get(paneId);
  if(!pane)return;
  if(pane.reconnectTimer){clearTimeout(pane.reconnectTimer);pane.reconnectTimer=0;}
  if(pane.ws){
    const old=pane.ws;pane.ws=null;
    old.onmessage=old.onerror=old.onclose=null;
    try{old.close();}catch{}
  }
  try{pane.term?.dispose();}catch{}
  pane.el?.remove();
  termPanes.delete(paneId);
}

function closeWorkspace(wsId){
  const idx=termWorkspaces.findIndex(w=>w.id===wsId);
  if(idx<0)return;
  const [ws]=termWorkspaces.splice(idx,1);
  for(const pid of ws.paneIds)disposePane(pid);
  if(activeWsId===wsId)activeWsId=termWorkspaces[Math.max(0,idx-1)]?.id||'';
}

function getActiveWorkspace(){
  return termWorkspaces.find(w=>w.id===activeWsId)||null;
}

function getActivePane(){
  const ws=getActiveWorkspace();
  if(!ws)return null;
  return termPanes.get(ws.activePaneId)||termPanes.get(ws.paneIds[0])||null;
}

const termModState={ctrl:'off',alt:'off',ctrlAt:0,altAt:0};
let termModSyncFn=null;
function syncTermModButtons(){if(typeof termModSyncFn==='function')termModSyncFn();}
function applyStickyModifiers(data){
  if(!data)return data;
  const ctrlOn=termModState.ctrl!=='off',altOn=termModState.alt!=='off';
  if(!ctrlOn&&!altOn)return data;
  let out=data;
  if(ctrlOn&&altOn&&/^\x1b\[[ABCDHF]$/.test(out)){
    out='\x1b[1;7'+out.slice(2);
  }else if(ctrlOn){
    if(out.length===1){
      const ch=out,u=ch.toUpperCase(),code=u.charCodeAt(0);
      if(code>=65&&code<=90)out=String.fromCharCode(code-64);
      else if(ch===' '||ch==='@')out='\x00';
      else if(ch==='[')out='\x1b';
      else if(ch==='\\')out='\x1c';
      else if(ch===']')out='\x1d';
      else if(ch==='^')out='\x1e';
      else if(ch==='_'||ch==='-')out='\x1f';
      else if(ch==='?')out='\x7f';
    }else if(/^\x1b\[[ABCDHF]$/.test(out)){
      out='\x1b[1;5'+out.slice(2);
    }
  }
  if(altOn&&!(ctrlOn&&/^\x1b\[1;7/.test(out))){
    if(/^\x1b\[[ABCDHF]$/.test(out))out='\x1b[1;3'+out.slice(2);
    else if(out.length===1)out='\x1b'+out;
  }
  let changed=false;
  if(termModState.ctrl==='armed'){termModState.ctrl='off';changed=true;}
  if(termModState.alt==='armed'){termModState.alt='off';changed=true;}
  if(changed)syncTermModButtons();
  return out;
}

const isIOSDevice=()=>/iPad|iPhone|iPod/.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
function focusPaneInput(pane){
  if(!pane)return;
  if(pane.iosInput)pane.iosInput.focus({preventScroll:true});
  else pane.term?.focus();
}
function attachIosInputProxy(pane){
  if(!isIOSDevice()||!pane?.bodyEl||!pane?.term)return;
  const el=document.createElement('div');
  el.className='term-ios-input';
  el.contentEditable='true';
  el.setAttribute('autocorrect','off');
  el.setAttribute('autocapitalize','off');
  el.setAttribute('autocomplete','off');
  el.setAttribute('spellcheck','false');
  el.setAttribute('aria-label','Terminal input');
  pane.bodyEl.style.position='relative';
  pane.bodyEl.append(el);
  pane.iosInput=el;
  let composing=false,handledKeyAt=0;
  const clear=()=>{if(el.textContent)el.textContent='';};
  el.addEventListener('compositionstart',()=>{composing=true;});
  el.addEventListener('compositionend',e=>{
    composing=false;
    const txt=e.data||el.textContent||'';
    clear();
    if(txt)sendPaneInput(pane,txt);
  });
  el.addEventListener('beforeinput',e=>{
    if(composing)return;
    const t=e.inputType||'';
    if(t==='insertLineBreak'||t==='insertParagraph'){
      e.preventDefault();handledKeyAt=Date.now();sendPaneInput(pane,'\r');clear();
    }else if(t==='deleteContentBackward'){
      e.preventDefault();handledKeyAt=Date.now();sendPaneInput(pane,'\x7f');clear();
    }else if((t==='insertText'||t==='insertFromPaste')&&e.data){
      e.preventDefault();handledKeyAt=Date.now();sendPaneInput(pane,e.data,t==='insertFromPaste'?{raw:true}:undefined);clear();
    }
  });
  el.addEventListener('input',()=>{
    if(composing)return;
    const txt=el.textContent||'';
    clear();
    if(txt&&(Date.now()-handledKeyAt)>20)sendPaneInput(pane,txt);
  });
  el.addEventListener('keydown',e=>{
    if(e.isComposing||composing)return;
    const map={Enter:'\r',Backspace:'\x7f',Escape:'\x1b',ArrowUp:'\x1b[A',ArrowDown:'\x1b[B',ArrowRight:'\x1b[C',ArrowLeft:'\x1b[D',Home:'\x1b[H',End:'\x1b[F',PageUp:'\x1b[5~',PageDown:'\x1b[6~',Delete:'\x1b[3~'};
    if(e.key==='Tab'){e.preventDefault();handledKeyAt=Date.now();sendPaneInput(pane,e.shiftKey?'\x1b[Z':'\t');return;}
    if(map[e.key]){e.preventDefault();handledKeyAt=Date.now();sendPaneInput(pane,map[e.key]);return;}
    if((e.ctrlKey||e.altKey)&&!e.metaKey&&e.key&&e.key.length===1){
      e.preventDefault();handledKeyAt=Date.now();
      let d=e.key;
      if(e.ctrlKey){const code=d.toUpperCase().charCodeAt(0);if(code>=65&&code<=90)d=String.fromCharCode(code-64);}
      if(e.altKey)d='\x1b'+d;
      sendPaneInput(pane,d,{raw:true});
    }
  });
  if(pane.term.textarea){
    pane.term.textarea.tabIndex=-1;
    pane.term.textarea.addEventListener('focus',()=>{el.focus({preventScroll:true});});
  }
}

function sendPaneInput(sourcePane,data,opts){
  if(!sourcePane||!data)return;
  const payload=opts?.raw?data:applyStickyModifiers(data);
  const ws=termWorkspaces.find(w=>w.id===sourcePane.workspaceId);
  const targets=(ws?.broadcast&&sourcePane.broadcastIncluded)
    ?ws.paneIds.map(id=>termPanes.get(id)).filter(p=>p&&p.broadcastIncluded)
    :[sourcePane];
  for(const p of targets){
    if(previewMode){p.demoInput?.(payload);continue;}
    if(p.ws?.readyState===1)p.ws.send(JSON.stringify({type:'data',data:payload}));
  }
}

function applyPaneRect(pane,maximized){
  if(!pane?.el)return;
  if(maximized){
    pane.el.style.left='0%';pane.el.style.top='0%';pane.el.style.width='100%';pane.el.style.height='100%';
  }else{
    const r=pane.rect;
    pane.el.style.left=r.x+'%';pane.el.style.top=r.y+'%';pane.el.style.width=r.w+'%';pane.el.style.height=r.h+'%';
  }
}

function fitWorkspacePanes(ws){
  if(!ws)return;
  const ids=ws.maximizedPaneId?[ws.maximizedPaneId]:ws.paneIds;
  for(const pid of ids){
    const p=termPanes.get(pid);
    if(p?.fitAddon&&p.el?.isConnected){
      try{p.fitAddon.fit();}catch{}
    }
  }
}

function syncPaneChrome(pane){
  if(!pane?.el)return;
  const ws=termWorkspaces.find(w=>w.id===pane.workspaceId);
  const isActive=ws?.activePaneId===pane.id;
  const isBcast=Boolean(ws?.broadcast&&pane.broadcastIncluded);
  const isMax=ws?.maximizedPaneId===pane.id;
  pane.el.classList.toggle('is-active',isActive);
  pane.el.classList.toggle('is-broadcast',isBcast);
  pane.el.classList.toggle('is-maximized',isMax);
  pane.el.hidden=Boolean(ws?.maximizedPaneId&&!isMax);
  applyPaneRect(pane,isMax);
  if(pane.dotEl)pane.dotEl.dataset.state=pane.status;
  if(pane.bcastBtn){
    pane.bcastBtn.hidden=!ws?.broadcast;
    pane.bcastBtn.classList.toggle('is-on',pane.broadcastIncluded);
    pane.bcastBtn.title=pane.broadcastIncluded?vt('Đang nhận Broadcast (bấm để loại trừ)','Receiving Broadcast (click to exclude)'):vt('Đang tắt Broadcast cho khung này','Broadcast muted for this pane');
  }
  if(pane.maxBtn){
    pane.maxBtn.textContent=isMax?'🗗':'⛶';
    pane.maxBtn.title=isMax?vt('Thu về vị trí cũ','Restore size'):vt('Phóng to khung này','Maximize pane');
  }
}

function connectPane(pane,preserveScreen){
  if(!pane?.term)return;
  if(pane.reconnectTimer){clearTimeout(pane.reconnectTimer);pane.reconnectTimer=0;}
  if(pane.ws){
    const old=pane.ws;pane.ws=null;
    old.onmessage=old.onerror=old.onclose=null;
    try{old.close();}catch{}
  }
  pane.status='connecting';
  if(!preserveScreen)pane.term.reset();
  pane.fitAddon?.fit();
  syncPaneChrome(pane);
  const cols=pane.term.cols||80,rows=pane.term.rows||24;
  if(previewMode){
    pane.status='connected';
    syncPaneChrome(pane);
    pane.term.writeln('\x1b[32m● Connected (Demo)\x1b[0m · '+pane.subtitle);
    pane.term.write('\r\nroot@'+pane.title+':~# ');
    let line='';
    pane.demoInput=d=>{
      if(d==='\x03'){
        line='';pane.term.write('^C\r\nroot@'+pane.title+':~# ');
      }else if(d==='\x0c'){
        pane.term.clear();pane.term.write('root@'+pane.title+':~# '+line);
      }else if(d==='\r'){
        pane.term.write('\r\n');
        const cmd=line.trim();line='';
        if(cmd==='clear')pane.term.clear();
        else if(cmd==='uname -a')pane.term.writeln('Linux '+pane.title+' 6.8.0-generic aarch64 GNU/Linux');
        else if(cmd==='uptime')pane.term.writeln(' 18:40:00 up 12 days,  4:20,  1 user,  load average: 0.08, 0.12, 0.09');
        else if(cmd==='hostname')pane.term.writeln(pane.title);
        else if(cmd)pane.term.writeln('demo: '+cmd);
        pane.term.write('root@'+pane.title+':~# ');
      }else if(d==='\x7f'){
        if(line.length){line=line.slice(0,-1);pane.term.write('\b \b');}
      }else if(d>=' '){
        line+=d;pane.term.write(d);
      }
    };
    return;
  }
  const ws=new WebSocket(termWsUrl(pane.machineId,cols,rows));
  pane.ws=ws;
  if(!preserveScreen)pane.term.writeln('\x1b[90mĐang kết nối SSH tới '+pane.subtitle+'…\x1b[0m');
  ws.onmessage=ev=>{
    if(pane.ws!==ws)return;
    let msg;try{msg=JSON.parse(ev.data);}catch{return;}
    if(msg.type==='data')pane.term.write(msg.data);
    else if(msg.type==='status'&&msg.state==='connected'){
      pane.status='connected';pane.retryCount=0;pane.autoReconnecting=false;syncPaneChrome(pane);updateTermHeader();
      pane.fitAddon?.fit();
      const activeWs=getActiveWorkspace();
      if(activeWs?.id===pane.workspaceId&&activeWs.activePaneId===pane.id)pane.term?.focus();
      if(ws.readyState===1)ws.send(JSON.stringify({type:'resize',cols:pane.term.cols,rows:pane.term.rows}));
    }else if(msg.type==='error'){
      pane.status='error';syncPaneChrome(pane);updateTermHeader();
      pane.term.writeln('\r\n\x1b[31m✗ '+msg.message+'\x1b[0m');
    }else if(msg.type==='exit'){
      pane.status='closed';syncPaneChrome(pane);updateTermHeader();
      pane.term.writeln('\r\n\x1b[33m[Phiên SSH đã đóng (code '+msg.code+')]\x1b[0m');
    }
  };
  ws.onerror=()=>{
    if(pane.ws!==ws)return;
    if(pane.autoReconnecting)return;
    if(pane.status==='connecting')pane.term.writeln('\r\n\x1b[31m✗ '+vt('Không thể mở WebSocket SSH (kiểm tra proxy Nginx/Cloudflare cho WebSocket Upgrade).','Unable to open SSH WebSocket (check Nginx/Cloudflare WebSocket Upgrade proxy).')+'\x1b[0m');
    pane.status='error';syncPaneChrome(pane);updateTermHeader();
  };
  ws.onclose=ev=>{
    if(pane.ws!==ws)return;
    if(ev.code===4401){pane.autoReconnecting=false;managerLogin();return;}
    const scheduleRetry=()=>{
      const tries=(pane.retryCount||0)+1;
      if(tries<=6&&pane.el?.isConnected){
        pane.retryCount=tries;
        pane.autoReconnecting=true;
        pane.status='connecting';syncPaneChrome(pane);updateTermHeader();
        if(tries===1)pane.term.writeln('\r\n\x1b[90m⟳ '+vt('Đang kết nối lại…','Reconnecting…')+'\x1b[0m');
        pane.reconnectTimer=setTimeout(()=>{if(pane.el?.isConnected&&termPanes.has(pane.id))connectPane(pane,true);},2000);
        return true;
      }
      pane.autoReconnecting=false;
      return false;
    };
    if(pane.status==='connecting'){
      if(pane.autoReconnecting&&scheduleRetry())return;
      pane.autoReconnecting=false;
      pane.status='error';syncPaneChrome(pane);updateTermHeader();
      pane.term.writeln('\r\n\x1b[31m✗ '+vt('WebSocket bị đóng trước khi kết nối (mã '+ev.code+(ev.reason?': '+ev.reason:'')+').','WebSocket closed before connecting (code '+ev.code+(ev.reason?': '+ev.reason:'')+').')+'\x1b[0m');
    }else if(pane.status==='connected'){
      if(scheduleRetry())return;
      pane.status='closed';syncPaneChrome(pane);updateTermHeader();
      pane.term.writeln('\r\n\x1b[33m['+vt('Mất kết nối WebSocket (mã '+ev.code+'). Bấm ↻ để kết nối lại.','WebSocket disconnected (code '+ev.code+'). Click ↻ to reconnect.')+']\x1b[0m');
    }
  };
}

function updateTermHeader(){
  const bar=document.getElementById('term-tabs');
  if(!bar)return;
  for(const el of bar.querySelectorAll('.term-tab')){
    const ws=termWorkspaces.find(w=>w.id===el.dataset.id);
    if(!ws)continue;
    el.classList.toggle('active',ws.id===activeWsId);
    const statuses=ws.paneIds.map(id=>termPanes.get(id)?.status);
    const dot=el.querySelector('.term-dot');
    if(dot)dot.dataset.state=statuses.every(s=>s==='connected')?'connected':statuses.some(s=>s==='error')?'error':statuses.some(s=>s==='connecting')?'connecting':'closed';
    const bcastBadge=el.querySelector('.term-tab-bcast');
    if(bcastBadge)bcastBadge.hidden=!ws.broadcast;
  }
  const bcastBtn=document.getElementById('term-broadcast');
  const activeWs=getActiveWorkspace();
  if(bcastBtn){
    bcastBtn.classList.toggle('is-active',Boolean(activeWs?.broadcast));
    bcastBtn.disabled=!activeWs;
  }
}

async function terminalPage(view,path,rev){
  const [rawServers]=await Promise.all([api('vps/servers'),ensureXtermLoaded()]);
  const servers=rawServers.slice().sort((a,b)=>String(a.name||a.host||'').localeCompare(String(b.name||b.host||''),undefined,{numeric:true,sensitivity:'base'}));
  if(rev!==revision)return;
  const hashParams=new URLSearchParams(location.hash.split('?')[1]||'');
  const reqId=hashParams.get('machine')||$('#hosts').value;
  if(hashParams.has('machine'))history.replaceState(null,'','#terminal');

  if(reqId){
    const existingWs=termWorkspaces.find(w=>w.paneIds.some(pid=>termPanes.get(pid)?.machineId===reqId));
    if(existingWs&&hashParams.has('machine')){
      activeWsId=existingWs.id;
      const matchPid=existingWs.paneIds.find(pid=>termPanes.get(pid)?.machineId===reqId);
      if(matchPid)existingWs.activePaneId=matchPid;
    }else if(!termWorkspaces.length||hashParams.has('machine')){
      const m=servers.find(s=>s.id===reqId)||servers[0];
      if(m)createWorkspace([m]);
    }
  }else if(!termWorkspaces.length&&servers[0]){
    createWorkspace([servers[0]]);
  }

  const picker=document.createElement('select');picker.className='term-host-select';picker.ariaLabel='Chọn VPS';
  servers.forEach(s=>picker.append(new Option(s.name,s.id)));
  if(reqId&&servers.some(s=>s.id===reqId))picker.value=reqId;

  const newBtn=document.createElement('button');newBtn.type='button';newBtn.className='button';newBtn.dataset.tone='create';newBtn.textContent='+ '+vt('Mở tab SSH','New SSH tab');
  newBtn.onclick=()=>{
    const m=servers.find(s=>s.id===picker.value);
    if(!m)return;
    createWorkspace([m]);
    renderAll();
  };

  const splitBtn=document.createElement('button');splitBtn.type='button';splitBtn.className='button';splitBtn.dataset.tone='info';splitBtn.textContent='+ '+vt('Thêm vào tab này','Add to this tab');
  splitBtn.onclick=()=>{
    const m=servers.find(s=>s.id===picker.value);
    if(!m)return;
    const ws=getActiveWorkspace();
    if(!ws){createWorkspace([m]);renderAll();return;}
    const pane=createPane(ws.id,m,{x:10,y:10,w:45,h:45});
    ws.paneIds.push(pane.id);
    const rects=buildAutoRects(ws.paneIds.length);
    ws.paneIds.forEach((pid,i)=>{const p=termPanes.get(pid);if(p)p.rect={...rects[i]};});
    ws.activePaneId=pane.id;
    ws.maximizedPaneId='';
    ws.title=ws.paneIds.length+' VPS';
    renderAll();
  };

  const multiBtn=document.createElement('button');multiBtn.type='button';multiBtn.className='button';multiBtn.dataset.tone='configure';multiBtn.textContent='+ '+vt('Mở nhiều VPS','Open multi-VPS');
  multiBtn.onclick=()=>{
    if(!servers.length)return;
    const items=servers.map(s=>`<label class="term-pick-item"><input type="checkbox" name="machines" value="${escapeHTML(s.id)}">${hostOsBadge(s,'sm')}<span><strong>${escapeHTML(s.name)}</strong><small>${escapeHTML(s.user+'@'+(s.host||'local'))}</small></span></label>`).join('');
    modal(vt('Mở nhiều VPS cùng lúc (Split-pane)','Open multiple VPSs (Split-pane)'),
      `<div class="term-pick-bar"><input type="search" id="term-pick-filter" placeholder="${vt('Tìm nhanh VPS…','Filter servers…')}"><button type="button" class="button small" id="term-pick-all">${vt('Chọn tất cả','Select all')}</button><button type="button" class="button small" id="term-pick-none">${vt('Bỏ chọn','Clear')}</button></div>
       <label class="field" style="margin-bottom:8px">${vt('Tên tab workspace','Workspace tab name')}<input name="title" maxlength="40" placeholder="all vps (${servers.length})"></label>
       <div class="term-pick-grid" id="term-pick-grid">${items}</div>
       <label class="field checkbox" style="margin-top:10px"><input type="checkbox" name="broadcast" checked> ${vt('Bật sẵn Broadcast Input (gõ đồng bộ tất cả VPS)','Enable Broadcast Input (type across all VPSs)')}</label>`,
      async form=>{
        const ids=form.getAll('machines');
        if(!ids.length)throw new Error(vt('Chọn ít nhất 1 VPS.','Select at least 1 server.'));
        const chosen=ids.map(id=>servers.find(s=>s.id===id)).filter(Boolean);
        const ws=createWorkspace(chosen,String(form.get('title')||'').trim()||(chosen.length+' VPS'));
        ws.broadcast=form.has('broadcast');
        renderAll();
      });
    const grid=$('#term-pick-grid');
    $('#term-pick-filter').oninput=e=>{
      const q=e.target.value.trim().toLowerCase();
      for(const el of grid.children)el.hidden=q&&!el.textContent.toLowerCase().includes(q);
    };
    $('#term-pick-all').onclick=()=>{for(const cb of grid.querySelectorAll('input[type=checkbox]'))if(!cb.closest('label').hidden)cb.checked=true;};
    $('#term-pick-none').onclick=()=>{for(const cb of grid.querySelectorAll('input[type=checkbox]'))cb.checked=false;};
  };

  $('#heading-actions').append(picker,newBtn,splitBtn,multiBtn);
  enhanceHostSelect(picker,{hosts:servers,className:'term-host-select-box',placeholder:vt('Chọn máy chủ…','Select host…')});

  const snippets=[
    ['btop','COLORTERM=truecolor btop','monitor'],
    ['htop','htop','monitor'],
    ['df -h','df -h','disk'],
    ['free -h','free -h','disk'],
    ['bench.sh','curl -Lso- bench.sh | bash','monitor'],
    ['nginx -t','sudo nginx -t','web'],
    ['docker ps','docker ps','web'],
    ['ufw','sudo ufw status','sec'],
    ['ports','ss -tulpn','sec'],
    ['sudo -i','sudo -i','sec']
  ];

  view.innerHTML='<section class="term-shell" id="term-shell" data-theme="'+escapeHTML(termThemeId)+'">'
    +'<div class="term-head">'
      +'<div class="term-tabs" id="term-tabs"></div>'
      +'<div class="term-controls">'
        +'<select class="term-tpl-select" id="term-tpl-select" aria-label="Template"></select>'
        +'<button type="button" class="button small term-icon-btn" id="term-tpl-save" title="'+vt('Lưu hoặc cập nhật template','Save or update template')+'">💾</button>'
        +'<button type="button" class="button small term-icon-btn" id="term-tpl-del" data-tone="remove" hidden title="'+vt('Xoá template đang chọn','Delete selected template')+'">🗑</button>'
        +'<button type="button" class="button small term-icon-btn term-link-toggle'+(linkedResize?' is-active':'')+'" id="term-link-resize" title="'+vt('Kéo dính các ô sát cạnh (bấm để tắt kéo rời)','Linked edge resize (click for free resize)')+'">⛓</button>'
        +'<button type="button" class="button small term-icon-btn" id="term-tile" title="'+vt('Xếp đều các ô thành lưới','Auto-tile panes into grid')+'">⊞</button>'
        +'<button type="button" class="button small term-bcast-toggle" id="term-broadcast" title="'+vt('Gõ đồng bộ tới tất cả VPS trong tab','Broadcast input to all panes')+'">Broadcast</button>'
        +'<button type="button" class="button small term-icon-btn" id="term-font-dn" title="Thu nhỏ chữ">A-</button>'
        +'<button type="button" class="button small term-icon-btn" id="term-font-up" title="Phóng to chữ">A+</button>'
        +'<button type="button" class="button small term-icon-btn" id="term-keybar-toggle" title="'+vt('Bàn phím phụ (Ctrl / Alt / Mũi tên cho Mobile & iPad)','Accessory keyboard (Ctrl / Alt / Arrows for Mobile & iPad)')+'">⌨</button>'
        +'<button type="button" class="button small term-icon-btn" id="term-theme" aria-haspopup="listbox" aria-expanded="false" aria-label="Theme"></button>'
        +'<button type="button" class="button small term-icon-btn" id="term-clear" title="'+vt('Xoá màn hình','Clear')+'">⌫</button>'
        +'<button type="button" class="button small term-icon-btn" id="term-reconnect" title="'+vt('Kết nối lại','Reconnect')+'">↻</button>'
        +'<button type="button" class="button small term-icon-btn" id="term-fullscreen" title="'+vt('Toàn màn hình','Fullscreen')+'">⛶</button>'
      +'</div>'
    +'</div>'
    +'<div class="term-snippets">'+snippets.map(([label,cmd,kind])=>'<button type="button" class="term-chip" data-kind="'+kind+'" data-cmd="'+escapeHTML(cmd)+'">'+escapeHTML(label)+'</button>').join('')+'</div>'
    +'<div class="term-stage" id="term-stage"></div>'
    +'<div class="term-keybar" id="term-keybar" hidden></div>'
    +'</section>';

  const stage=$('#term-stage'),tabsBar=$('#term-tabs'),shell=$('#term-shell');
  let floatingTip=$('#term-floating-tip');
  if(!floatingTip){floatingTip=document.createElement('div');floatingTip.id='term-floating-tip';floatingTip.className='term-floating-tip';floatingTip.hidden=true;document.body.append(floatingTip);}
  tabsBar.addEventListener('mouseover',e=>{
    const dot=e.target.closest('.term-tab-tpl-dot');
    if(!dot)return;
    const r=dot.getBoundingClientRect();
    floatingTip.textContent=dot.dataset.tip||'';
    floatingTip.style.left=(r.left+r.width/2)+'px';
    floatingTip.style.top=(r.bottom+8)+'px';
    floatingTip.hidden=false;
  });
  tabsBar.addEventListener('mouseout',e=>{
    if(e.target.closest('.term-tab-tpl-dot'))floatingTip.hidden=true;
  });

  function startPointerOp(e,pane,mode){
    if(e.button!==0||e.target.closest('button'))return;
    const ws=getActiveWorkspace();
    if(!ws||ws.maximizedPaneId===pane.id)return;
    e.preventDefault();
    const stageRect=stage.getBoundingClientRect();
    const startX=e.clientX,startY=e.clientY;
    const orig={...pane.rect};
    const origRight=orig.x+orig.w,origBottom=orig.y+orig.h;
    const others=ws.paneIds.map(id=>termPanes.get(id)).filter(p=>p&&p.id!==pane.id);
    const linkedE=(linkedResize&&mode.includes('e'))?others.filter(p=>Math.abs(p.rect.x-origRight)<1.8&&p.rect.y<origBottom-0.5&&(p.rect.y+p.rect.h)>orig.y+0.5).map(p=>({p,orig:{...p.rect}})):[];
    const linkedW=(linkedResize&&mode.includes('w'))?others.filter(p=>Math.abs((p.rect.x+p.rect.w)-orig.x)<1.8&&p.rect.y<origBottom-0.5&&(p.rect.y+p.rect.h)>orig.y+0.5).map(p=>({p,orig:{...p.rect}})):[];
    const linkedS=(linkedResize&&mode.includes('s'))?others.filter(p=>Math.abs(p.rect.y-origBottom)<1.8&&p.rect.x<origRight-0.5&&(p.rect.x+p.rect.w)>orig.x+0.5).map(p=>({p,orig:{...p.rect}})):[];
    const linkedN=(linkedResize&&mode.includes('n'))?others.filter(p=>Math.abs((p.rect.y+p.rect.h)-orig.y)<1.8&&p.rect.x<origRight-0.5&&(p.rect.x+p.rect.w)>orig.x+0.5).map(p=>({p,orig:{...p.rect}})):[];
    const minW=14,minH=16;
    const maxDxE=linkedE.length?Math.min(100-origRight,...linkedE.map(item=>item.orig.w-minW)):(100-origRight);
    const minDxE=minW-orig.w;
    const minDxW=linkedW.length?Math.max(-orig.x,...linkedW.map(item=>minW-item.orig.w)):(-orig.x);
    const maxDxW=orig.w-minW;
    const maxDyS=linkedS.length?Math.min(100-origBottom,...linkedS.map(item=>item.orig.h-minH)):(100-origBottom);
    const minDyS=minH-orig.h;
    const minDyN=linkedN.length?Math.max(-orig.y,...linkedN.map(item=>minH-item.orig.h)):(-orig.y);
    const maxDyN=orig.h-minH;
    pane.el.classList.add('is-moving');
    let raf=0;
    const onMove=ev=>{
      const rawDx=((ev.clientX-startX)/Math.max(stageRect.width,1))*100;
      const rawDy=((ev.clientY-startY)/Math.max(stageRect.height,1))*100;
      if(mode==='move'){
        pane.rect.x=Math.max(0,Math.min(100-orig.w,orig.x+rawDx));
        pane.rect.y=Math.max(0,Math.min(100-orig.h,orig.y+rawDy));
        applyPaneRect(pane,false);
      }else{
        if(mode.includes('e')){
          const dx=Math.max(minDxE,Math.min(maxDxE,rawDx));
          pane.rect.w=orig.w+dx;
          for(const item of linkedE){item.p.rect.x=item.orig.x+dx;item.p.rect.w=item.orig.w-dx;applyPaneRect(item.p,false);}
        }
        if(mode.includes('w')){
          const dx=Math.max(minDxW,Math.min(maxDxW,rawDx));
          pane.rect.x=orig.x+dx;pane.rect.w=orig.w-dx;
          for(const item of linkedW){item.p.rect.w=item.orig.w+dx;applyPaneRect(item.p,false);}
        }
        if(mode.includes('s')){
          const dy=Math.max(minDyS,Math.min(maxDyS,rawDy));
          pane.rect.h=orig.h+dy;
          for(const item of linkedS){item.p.rect.y=item.orig.y+dy;item.p.rect.h=item.orig.h-dy;applyPaneRect(item.p,false);}
        }
        if(mode.includes('n')){
          const dy=Math.max(minDyN,Math.min(maxDyN,rawDy));
          pane.rect.y=orig.y+dy;pane.rect.h=orig.h-dy;
          for(const item of linkedN){item.p.rect.h=item.orig.h+dy;applyPaneRect(item.p,false);}
        }
        applyPaneRect(pane,false);
        if(!raf)raf=requestAnimationFrame(()=>{raf=0;fitWorkspacePanes(ws);});
      }
    };
    const onUp=()=>{
      window.removeEventListener('pointermove',onMove);
      window.removeEventListener('pointerup',onUp);
      pane.el.classList.remove('is-moving');
      if(mode!=='move')fitWorkspacePanes(ws);
    };
    window.addEventListener('pointermove',onMove);
    window.addEventListener('pointerup',onUp);
  }

  function ensurePaneMounted(pane){
    if(pane.el)return pane.el;
    const wrap=document.createElement('div');
    wrap.className='term-pane-wrap';
    wrap.dataset.paneId=pane.id;
    wrap.innerHTML='<div class="term-pane-card">'
      +'<div class="term-pane-head" title="'+vt('Kéo tiêu đề để di chuyển tự do ô này','Drag header to move this pane freely')+'">'
        +'<div class="term-pane-meta"><span class="term-drag-grip" aria-hidden="true">⋮⋮</span><span class="term-dot" data-state="'+pane.status+'"></span><strong>'+escapeHTML(pane.title)+'</strong><small>'+escapeHTML(pane.subtitle)+'</small></div>'
        +'<div class="term-pane-actions">'
          +'<button type="button" class="term-pane-btn term-pane-sftp" title="'+vt('Mở SFTP cho VPS này','Open SFTP for this server')+'">SFTP</button>'
          +'<button type="button" class="term-pane-btn term-pane-bcast" title="Broadcast">B</button>'
          +'<button type="button" class="term-pane-btn term-pane-max" title="Phóng to">⛶</button>'
          +'<button type="button" class="term-pane-btn term-pane-reconn" title="Kết nối lại">↻</button>'
          +'<button type="button" class="term-pane-btn term-pane-close" title="Đóng">×</button>'
        +'</div>'
      +'</div>'
      +'<div class="term-pane-body"></div>'
      +'<div class="term-resize-n"></div>'
      +'<div class="term-resize-w"></div>'
      +'<div class="term-resize-e"></div>'
      +'<div class="term-resize-s"></div>'
      +'<div class="term-resize-se" title="'+vt('Kéo góc để đổi kích thước','Drag corner to resize')+'">◢</div>'
      +'</div>';
    pane.el=wrap;
    pane.headEl=wrap.querySelector('.term-pane-head');
    pane.bodyEl=wrap.querySelector('.term-pane-body');
    pane.dotEl=wrap.querySelector('.term-dot');
    pane.bcastBtn=wrap.querySelector('.term-pane-bcast');
    pane.maxBtn=wrap.querySelector('.term-pane-max');

    const term=new window.Terminal({
      fontSize:termFontSize,
      fontFamily:'Menlo,Monaco,"DejaVu Sans Mono","Courier New",monospace',
      cursorBlink:false,
      cursorStyle:'block',
      cursorInactiveStyle:'outline',
      drawBoldTextInBrightColors:true,
      minimumContrastRatio:1,
      scrollback:5000,
      theme:TERM_THEMES[termThemeId].xterm
    });
    const fitAddon=new window.FitAddon.FitAddon();
    term.loadAddon(fitAddon);
    term.open(pane.bodyEl);
    if(term.textarea){
      term.textarea.setAttribute('autocomplete','off');
      term.textarea.setAttribute('autocorrect','off');
      term.textarea.setAttribute('autocapitalize','off');
      term.textarea.setAttribute('spellcheck','false');
      term.textarea.setAttribute('lang','en');
    }
    pane.term=term;pane.fitAddon=fitAddon;
    attachIosInputProxy(pane);

    term.attachCustomKeyEventHandler(ev=>{
      if(!previewMode&&ev.key==='Enter'&&!ev.isComposing&&!ev.shiftKey&&!ev.ctrlKey&&!ev.altKey&&!ev.metaKey){
        if(ev.type==='keydown'){ev.preventDefault();sendPaneInput(pane,'\r');}
        else if(ev.type==='keypress'){ev.preventDefault();}
        return false;
      }
      if(!previewMode&&ev.key==='Tab'&&!ev.ctrlKey&&!ev.altKey&&!ev.metaKey){
        if(ev.type==='keydown'){ev.preventDefault();sendPaneInput(pane,ev.shiftKey?'\x1b[Z':'\t');}
        else if(ev.type==='keypress'){ev.preventDefault();}
        return false;
      }
      if((termModState.ctrl!=='off'||termModState.alt!=='off')&&ev.key&&ev.key.length===1&&!ev.isComposing&&!ev.ctrlKey&&!ev.altKey&&!ev.metaKey){
        if(ev.type==='keydown'){
          ev.preventDefault();
          pane._suppressOnData={ch:ev.key,at:Date.now()};
          sendPaneInput(pane,ev.key);
        }else if(ev.type==='keypress'){ev.preventDefault();}
        return false;
      }
      return true;
    });
    term.onData(data=>{
      if(pane._suppressOnData&&pane._suppressOnData.ch===data&&(Date.now()-pane._suppressOnData.at)<60){
        pane._suppressOnData=null;
        return;
      }
      sendPaneInput(pane,data);
    });
    term.onResize(({cols,rows})=>{if(pane.ws?.readyState===1)pane.ws.send(JSON.stringify({type:'resize',cols,rows}));});

    wrap.addEventListener('pointerdown',()=>{
      const ws=termWorkspaces.find(w=>w.id===pane.workspaceId);
      if(ws){
        ws.activePaneId=pane.id;
        for(const id of ws.paneIds)syncPaneChrome(termPanes.get(id));
      }
    });
    pane.bodyEl.onclick=()=>focusPaneInput(pane);

    pane.headEl.addEventListener('pointerdown',e=>startPointerOp(e,pane,'move'));
    wrap.querySelector('.term-resize-n').addEventListener('pointerdown',e=>startPointerOp(e,pane,'n'));
    wrap.querySelector('.term-resize-w').addEventListener('pointerdown',e=>startPointerOp(e,pane,'w'));
    wrap.querySelector('.term-resize-e').addEventListener('pointerdown',e=>startPointerOp(e,pane,'e'));
    wrap.querySelector('.term-resize-s').addEventListener('pointerdown',e=>startPointerOp(e,pane,'s'));
    wrap.querySelector('.term-resize-se').addEventListener('pointerdown',e=>startPointerOp(e,pane,'se'));

    pane.bcastBtn.onclick=e=>{
      e.stopPropagation();
      pane.broadcastIncluded=!pane.broadcastIncluded;
      syncPaneChrome(pane);
    };
    pane.maxBtn.onclick=e=>{
      e.stopPropagation();
      const ws=termWorkspaces.find(w=>w.id===pane.workspaceId);
      if(!ws)return;
      ws.maximizedPaneId=ws.maximizedPaneId===pane.id?'':pane.id;
      ws.activePaneId=pane.id;
      renderStage();
    };
    wrap.querySelector('.term-pane-sftp').onclick=e=>{e.stopPropagation();window.openSftpForMachine?.(pane.machineId);};
    wrap.querySelector('.term-pane-reconn').onclick=e=>{e.stopPropagation();connectPane(pane);};
    wrap.querySelector('.term-pane-close').onclick=e=>{
      e.stopPropagation();
      const ws=termWorkspaces.find(w=>w.id===pane.workspaceId);
      if(!ws)return;
      ws.paneIds=ws.paneIds.filter(id=>id!==pane.id);
      if(ws.maximizedPaneId===pane.id)ws.maximizedPaneId='';
      disposePane(pane.id);
      if(!ws.paneIds.length){closeWorkspace(ws.id);}
      else{
        if(!ws.paneIds.includes(ws.activePaneId))ws.activePaneId=ws.paneIds[0];
        if(ws.paneIds.length===1){
          const sole=termPanes.get(ws.paneIds[0]);
          if(sole){sole.rect={x:0,y:0,w:100,h:100};ws.title=sole.title;}
        }
      }
      renderAll();
    };

    connectPane(pane);
    return wrap;
  }

  function renderStage(){
    stage.replaceChildren();
    const ws=getActiveWorkspace();
    if(!ws||!ws.paneIds.length){
      stage.innerHTML='<div class="term-empty">'+vt('Chưa có tab SSH nào. Chọn VPS ở trên và bấm + Mở tab SSH hoặc + Mở nhiều VPS.','No SSH tabs open. Select a server above and click + New SSH tab or + Open multi-VPS.')+'</div>';
      updateTermHeader();
      return;
    }
    const canvas=document.createElement('div');
    canvas.className='term-canvas';
    for(const pid of ws.paneIds){
      const pane=termPanes.get(pid);
      if(!pane)continue;
      const el=ensurePaneMounted(pane);
      syncPaneChrome(pane);
      canvas.append(el);
    }
    stage.append(canvas);
    updateTermHeader();
    requestAnimationFrame(()=>{
      fitWorkspacePanes(ws);
      getActivePane()?.term?.focus();
    });
  }

  function openTemplateWorkspace(tid){
    const tpl=loadTermTemplates().find(t=>t.id===tid);
    if(!tpl)return;
    const id='ws-'+(++wsSeq);
    const paneIds=[];
    for(const item of (tpl.panes||[])){
      const m=servers.find(s=>s.id===item.machineId);
      if(!m)continue;
      const p=createPane(id,m,item.rect);
      p.broadcastIncluded=item.broadcastIncluded!==false;
      paneIds.push(p.id);
    }
    if(!paneIds.length)return;
    termWorkspaces.push({id,title:tpl.name,broadcast:Boolean(tpl.broadcast),maximizedPaneId:'',templateId:tpl.id,activePaneId:paneIds[0],paneIds});
    activeWsId=id;
    renderAll();
    syncTemplatesUI();
  }

  function quickUpdateWorkspaceTemplate(ws){
    if(!ws?.templateId)return false;
    const list=loadTermTemplates();
    const idx=list.findIndex(t=>t.id===ws.templateId);
    if(idx<0)return false;
    const panes=ws.paneIds.map(pid=>termPanes.get(pid)).filter(Boolean).map(p=>({machineId:p.machineId,broadcastIncluded:p.broadcastIncluded,rect:{...p.rect}}));
    if(!panes.length)return false;
    list[idx]={...list[idx],broadcast:ws.broadcast,panes};
    saveTermTemplates(list);
    syncTemplatesUI();
    return true;
  }

  function mergeWorkspaces(srcId,dstId,side){
    if(!srcId||!dstId||srcId===dstId)return;
    const srcIdx=termWorkspaces.findIndex(w=>w.id===srcId);
    const dstWs=termWorkspaces.find(w=>w.id===dstId);
    if(srcIdx<0||!dstWs)return;
    const [srcWs]=termWorkspaces.splice(srcIdx,1);
    const oldPanes=dstWs.paneIds.map(id=>termPanes.get(id)).filter(Boolean);
    const newPanes=srcWs.paneIds.map(id=>termPanes.get(id)).filter(Boolean);
    for(const p of newPanes){
      p.workspaceId=dstWs.id;
      if(!dstWs.paneIds.includes(p.id))dstWs.paneIds.push(p.id);
    }
    dstWs.maximizedPaneId='';
    dstWs.activePaneId=srcWs.paneIds[0]||dstWs.activePaneId;
    if(!dstWs.templateId)dstWs.title=dstWs.paneIds.length+' VPS';
    if(side&&oldPanes.length&&newPanes.length){
      const scaleRect=(r,box)=>({
        x:box.x+(r.x/100)*box.w,
        y:box.y+(r.y/100)*box.h,
        w:(r.w/100)*box.w,
        h:(r.h/100)*box.h
      });
      const boxes={
        left:{old:{x:50,y:0,w:50,h:100},neu:{x:0,y:0,w:50,h:100}},
        right:{old:{x:0,y:0,w:50,h:100},neu:{x:50,y:0,w:50,h:100}},
        top:{old:{x:0,y:50,w:100,h:50},neu:{x:0,y:0,w:100,h:50}},
        bottom:{old:{x:0,y:0,w:100,h:50},neu:{x:0,y:50,w:100,h:50}}
      }[side];
      if(boxes){
        oldPanes.forEach(p=>{p.rect=scaleRect(p.rect,boxes.old);});
        const nRects=buildAutoRects(newPanes.length);
        newPanes.forEach((p,i)=>{p.rect=scaleRect(nRects[i],boxes.neu);});
      }
    }else{
      const rects=buildAutoRects(dstWs.paneIds.length);
      dstWs.paneIds.forEach((pid,i)=>{const p=termPanes.get(pid);if(p)p.rect={...rects[i]};});
    }
    activeWsId=dstWs.id;
    renderAll();
    syncTemplatesUI();
  }

  let draggingWsId='';
  function renderAll(){
    tabsBar.replaceChildren();
    const savedTplIds=new Set(loadTermTemplates().map(t=>t.id));
    for(const ws of termWorkspaces){
      const sub=ws.paneIds.length===1?(termPanes.get(ws.paneIds[0])?.subtitle||''):(ws.paneIds.length+' panes');
      const hasTpl=Boolean(ws.templateId&&savedTplIds.has(ws.templateId));
      const tipText=hasTpl?vt('Cập nhật template  ⌘ S','Update template  ⌘ S'):vt('Lưu template  ⌘ S','Save template  ⌘ S');
      const btn=document.createElement('div');
      btn.className='term-tab'+(ws.id===activeWsId?' active':'');
      btn.dataset.id=ws.id;
      btn.draggable=true;
      btn.title=vt('Kéo tab này thả vào tab khác hoặc xuống khung dưới để chia đôi','Drag onto another tab or down onto the stage to split');
      btn.innerHTML='<span class="term-dot"></span><span class="term-tab-title"><strong>'+escapeHTML(ws.title)+'</strong><small>'+escapeHTML(sub)+'</small></span><span class="term-tab-bcast" hidden>B</span>'
        +'<button type="button" class="term-tab-tpl-dot'+(hasTpl?' is-linked':'')+'" data-tip="'+escapeHTML(tipText)+'" aria-label="'+escapeHTML(tipText)+'"></button>'
        +'<button type="button" class="term-tab-close" aria-label="Đóng">×</button>';
      btn.ondragstart=e=>{
        draggingWsId=ws.id;
        if(e.dataTransfer){e.dataTransfer.effectAllowed='move';e.dataTransfer.setData('text/plain',ws.id);}
        btn.classList.add('is-dragging');
      };
      btn.ondragend=()=>{
        draggingWsId='';
        btn.classList.remove('is-dragging');
        for(const t of tabsBar.querySelectorAll('.term-tab'))t.classList.remove('is-drop-target');
        stage.querySelector('.term-drop-overlay')?.remove();
      };
      btn.ondragover=e=>{
        if(!draggingWsId||draggingWsId===ws.id)return;
        e.preventDefault();
        btn.classList.add('is-drop-target');
      };
      btn.ondragleave=()=>btn.classList.remove('is-drop-target');
      btn.ondrop=e=>{
        e.preventDefault();
        btn.classList.remove('is-drop-target');
        const srcId=draggingWsId||e.dataTransfer?.getData('text/plain');
        if(srcId&&srcId!==ws.id)mergeWorkspaces(srcId,ws.id);
      };
      btn.onclick=e=>{
        const dot=e.target.closest('.term-tab-tpl-dot');
        if(dot){
          e.stopPropagation();
          activeWsId=ws.id;
          if(hasTpl&&quickUpdateWorkspaceTemplate(ws)){
            dot.classList.add('is-saved');
            setTimeout(()=>dot.classList.remove('is-saved'),900);
          }else{
            tplSave.click();
          }
          return;
        }
        if(e.target.closest('.term-tab-close')){closeWorkspace(ws.id);renderAll();syncTemplatesUI();return;}
        activeWsId=ws.id;
        renderStage();
        syncTemplatesUI();
      };
      tabsBar.append(btn);
    }
    const addTabBtn=document.createElement('button');
    addTabBtn.type='button';
    addTabBtn.className='term-tab-add';
    addTabBtn.title=vt('Mở tab SSH hoặc Template','Open SSH tab or Template');
    addTabBtn.textContent='+';
    addTabBtn.onclick=()=>{
      const tpls=loadTermTemplates();
      const tplHtml=tpls.length
        ?('<div class="term-pick-section"><div class="term-pick-label">'+vt('Templates đã lưu','Saved templates')+'</div>'
          +tpls.map(t=>`<button type="button" class="button sftp-host-pick-btn term-tpl-pick" data-tid="${escapeHTML(t.id)}"><span class="term-tpl-ico">⊞</span><strong>${escapeHTML(t.name)}</strong><span class="badge" style="margin-left:auto">${(t.panes||[]).length} panes${t.broadcast?' · Broadcast':''}</span></button>`).join('')
          +'</div>')
        :'';
      const rows=servers.map(s=>{
        const os=hostOsMeta(s);
        const addr=s.mode==='ssh'?((s.user||'root')+'@'+(s.host||'')+':'+(s.port||22)):'local';
        return `<button type="button" class="button sftp-host-pick-btn term-quick-pick" data-id="${escapeHTML(s.id)}"><span class="sftp-os-badge" style="color:${os.color};background:${os.bg}" title="${escapeHTML(os.label)}">${os.svg}</span><span class="sftp-host-pick-main"><strong>${escapeHTML(s.name)}</strong><small>${escapeHTML(os.label)}</small></span><span class="sftp-host-pick-right"><code class="mono">${escapeHTML(addr)}</code></span></button>`;
      }).join('');
      modal(vt('Mở tab SSH mới','Open new SSH tab'),
        '<div class="sftp-host-picker-list">'+tplHtml+'<div class="term-pick-section"><div class="term-pick-label">'+vt('Máy chủ','Servers')+'</div>'+rows+'</div></div>',
        async()=>{});
      for(const b of document.querySelectorAll('.term-tpl-pick')){
        b.onclick=()=>{
          $('dialog').close();
          openTemplateWorkspace(b.dataset.tid);
        };
      }
      for(const b of document.querySelectorAll('.term-quick-pick')){
        b.onclick=()=>{
          const m=servers.find(x=>x.id===b.dataset.id);
          if(!m)return;
          $('dialog').close();
          createWorkspace([m]);
          renderAll();
          syncTemplatesUI();
        };
      }
    };
    tabsBar.append(addTabBtn);
    renderStage();
  }

  const tplSelect=$('#term-tpl-select'),tplSave=$('#term-tpl-save'),tplDel=$('#term-tpl-del');
  const serversById=new Map(servers.map(s=>[s.id,s]));
  function syncTemplatesUI(){
    const list=loadTermTemplates(),ws=getActiveWorkspace();
    tplSelect.innerHTML='<option value="">'+vt('Template ('+list.length+')','Templates ('+list.length+')')+'</option>';
    for(const t of list){
      const count=(t.panes||[]).length;
      tplSelect.append(new Option(t.name+' ('+count+')',t.id));
    }
    if(ws?.templateId&&list.some(t=>t.id===ws.templateId))tplSelect.value=ws.templateId;
    tplDel.hidden=!tplSelect.value;
    const isUpdate=Boolean(ws?.templateId&&list.some(t=>t.id===ws.templateId));
    tplSave.title=isUpdate?vt('Cập nhật template đang mở','Update current template'):vt('Lưu template mới','Save new template');
    tplSave.classList.toggle('is-active',isUpdate);
  }
  tplSelect.onchange=()=>{
    const tid=tplSelect.value;
    tplDel.hidden=!tid;
    if(!tid)return;
    openTemplateWorkspace(tid);
  };
  tplSave.onclick=()=>{
    const ws=getActiveWorkspace();
    if(!ws)return;
    const list=loadTermTemplates();
    const existing=ws.templateId?list.find(t=>t.id===ws.templateId):null;
    modal(existing?vt('Cập nhật / Lưu template','Update / Save template'):vt('Lưu template SSH','Save SSH template'),
      `<label class="field">${vt('Tên template','Template name')}<input name="name" required maxlength="40" value="${escapeHTML(existing?existing.name:ws.title)}"></label>`
      +(existing?`<label class="field checkbox" style="margin-top:8px"><input type="checkbox" name="as_new"> ${vt('Lưu thành template mới (không ghi đè bản cũ)','Save as new template (keep existing)')}</label>`:''),
      async form=>{
        const name=String(form.get('name')||'').trim();
        if(!name)throw new Error(vt('Nhập tên template.','Enter template name.'));
        const panes=ws.paneIds.map(pid=>termPanes.get(pid)).filter(Boolean).map(p=>({machineId:p.machineId,broadcastIncluded:p.broadcastIncluded,rect:{...p.rect}}));
        if(!panes.length)throw new Error(vt('Tab hiện tại không có khung VPS nào.','No panes to save.'));
        const next=loadTermTemplates().slice();
        const asNew=form.has('as_new');
        let payload;
        if(existing&&!asNew){
          payload={id:existing.id,name,broadcast:ws.broadcast,panes};
        }else{
          const id='tpl-'+Date.now();
          payload={id,name,broadcast:ws.broadcast,panes};
        }
        const saved=await api('vps/terminal-templates',payload);
        if(existing&&!asNew){
          const idx=next.findIndex(t=>t.id===existing.id);
          if(idx>=0)next[idx]=saved;else next.push(saved);
        }else{
          next.push(saved);
          ws.templateId=saved.id;
        }
        ws.title=saved.name;
        saveTermTemplates(next);
        renderAll();
        syncTemplatesUI();
      });
  };
  tplDel.onclick=()=>{
    const tid=tplSelect.value;
    if(!tid)return;
    const list=loadTermTemplates(),tpl=list.find(t=>t.id===tid);
    if(!tpl)return;
    modal(vt('Xoá template','Delete template'),'<p>'+vt('Xoá template ','Delete template ')+'<strong>'+escapeHTML(tpl.name)+'</strong>?</p>',async()=>{
      await api('vps/terminal-templates/'+encodeURIComponent(tid),{method:'DELETE'});
      saveTermTemplates(loadTermTemplates().filter(t=>t.id!==tid));
      for(const w of termWorkspaces)if(w.templateId===tid)w.templateId='';
      syncTemplatesUI();
    });
  };
  syncTermTemplatesFromServer(()=>{if(rev===revision){renderAll();syncTemplatesUI();}});

  $('#term-link-resize').onclick=e=>{
    linkedResize=!linkedResize;
    localStorage.setItem('vps-term-link-resize',linkedResize?'1':'0');
    e.currentTarget.classList.toggle('is-active',linkedResize);
  };

  $('#term-tile').onclick=()=>{
    const ws=getActiveWorkspace();
    if(!ws||!ws.paneIds.length)return;
    ws.maximizedPaneId='';
    const rects=buildAutoRects(ws.paneIds.length);
    ws.paneIds.forEach((pid,i)=>{const p=termPanes.get(pid);if(p)p.rect={...rects[i]};});
    renderStage();
  };

  $('#term-broadcast').onclick=()=>{
    const ws=getActiveWorkspace();
    if(!ws)return;
    ws.broadcast=!ws.broadcast;
    for(const id of ws.paneIds)syncPaneChrome(termPanes.get(id));
    updateTermHeader();
    getActivePane()?.term?.focus();
  };

  for(const chip of shell.querySelectorAll('.term-chip')){
    chip.onclick=()=>{
      const pane=getActivePane();
      if(!pane?.term)return;
      sendPaneInput(pane,chip.dataset.cmd+'\r',{raw:true});
      pane.term.focus();
    };
  }
  const setFont=delta=>{
    termFontSize=Math.min(22,Math.max(10,termFontSize+delta));
    localStorage.setItem('vps-term-font',String(termFontSize));
    for(const p of termPanes.values()){if(p.term){p.term.options.fontSize=termFontSize;p.fitAddon?.fit();}}
  };
  const themeBtn=$('#term-theme');
  let themeMenu=null;
  const applyTheme=id=>{
    termThemeId=TERM_THEMES[id]?id:'light';
    localStorage.setItem('vps-term-theme',termThemeId);
    shell.dataset.theme=termThemeId;
    syncThemeBtn();
    const xtheme=TERM_THEMES[termThemeId].xterm;
    for(const p of termPanes.values()){
      if(p.term){p.term.options.theme=xtheme;p.term.refresh(0,p.term.rows-1);}
    }
  };
  const closeThemeMenu=()=>{
    if(themeMenu){themeMenu.remove();themeMenu=null;}
    if(themeBtn)themeBtn.setAttribute('aria-expanded','false');
  };
  const syncThemeBtn=()=>{
    if(!themeBtn)return;
    const def=TERM_THEMES[termThemeId]||TERM_THEMES.light;
    themeBtn.textContent=def.icon;
    themeBtn.title=vt('Giao diện: ','Theme: ')+vt(def.label[0],def.label[1]);
  };
  if(themeBtn){
    syncThemeBtn();
    themeBtn.onclick=ev=>{
      ev.stopPropagation();
      if(themeMenu){closeThemeMenu();return;}
      themeMenu=document.createElement('div');
      themeMenu.className='term-theme-menu';
      themeMenu.setAttribute('role','listbox');
      themeMenu.dataset.light=(termThemeId==='light'||termThemeId==='solarized-light')?'1':'0';
      for(const id of TERM_THEME_ORDER){
        const def=TERM_THEMES[id];
        const item=document.createElement('button');
        item.type='button';
        item.className='term-theme-item'+(id===termThemeId?' is-active':'');
        item.setAttribute('role','option');
        item.setAttribute('aria-selected',String(id===termThemeId));
        item.innerHTML=`<span class="term-theme-swatch" style="background:${def.xterm.background};border-color:${def.xterm.foreground}"></span><span>${escapeHTML(vt(def.label[0],def.label[1]))}</span>`;
        item.onclick=e=>{e.stopPropagation();applyTheme(id);closeThemeMenu();};
        themeMenu.append(item);
      }
      document.body.append(themeMenu);
      const r=themeBtn.getBoundingClientRect();
      themeMenu.style.top=(r.bottom+6)+'px';
      themeMenu.style.left=Math.max(8,Math.min(window.innerWidth-themeMenu.offsetWidth-8,r.right-themeMenu.offsetWidth))+'px';
      themeBtn.setAttribute('aria-expanded','true');
    };
    document.addEventListener('click',ev=>{
      if(themeMenu&&!themeMenu.contains(ev.target)&&ev.target!==themeBtn)closeThemeMenu();
    });
  }
  $('#term-font-dn').onclick=()=>setFont(-1);
  $('#term-font-up').onclick=()=>setFont(1);
  $('#term-clear').onclick=()=>{
    const ws=getActiveWorkspace();
    if(!ws)return;
    if(ws.broadcast){for(const id of ws.paneIds)termPanes.get(id)?.term?.clear();}
    else getActivePane()?.term?.clear();
  };
  $('#term-reconnect').onclick=()=>{
    const ws=getActiveWorkspace();
    if(!ws)return;
    if(ws.broadcast){ws.paneIds.forEach((id,idx)=>setTimeout(()=>connectPane(termPanes.get(id)),idx*70));}
    else{const p=getActivePane();if(p)connectPane(p);}
  };
  const TERM_FS_KEY='vps-term-fullscreen';
  if(sessionStorage.getItem(TERM_FS_KEY)==='1'){
    shell.classList.add('is-fullscreen');
    setTimeout(()=>fitWorkspacePanes(getActiveWorkspace()),50);
  }
  $('#term-fullscreen').onclick=()=>{
    shell.classList.toggle('is-fullscreen');
    sessionStorage.setItem(TERM_FS_KEY,shell.classList.contains('is-fullscreen')?'1':'0');
    syncViewportLayout();
    setTimeout(()=>fitWorkspacePanes(getActiveWorkspace()),50);
  };
  const getStageDropSide=(ev)=>{
    const r=stage.getBoundingClientRect();
    const rx=(ev.clientX-r.left)/Math.max(r.width,1);
    const ry=(ev.clientY-r.top)/Math.max(r.height,1);
    if(rx<0.28)return 'left';
    if(rx>0.72)return 'right';
    if(ry<0.35)return 'top';
    if(ry>0.65)return 'bottom';
    return 'right';
  };
  const showStageOverlay=(ev)=>{
    const side=getStageDropSide(ev);
    let ov=stage.querySelector('.term-drop-overlay');
    if(!ov){ov=document.createElement('div');ov.className='term-drop-overlay';stage.append(ov);}
    ov.dataset.side=side;
    const labels={left:vt('Thả để chia bên trái','Drop to split left'),right:vt('Thả để chia bên phải','Drop to split right'),top:vt('Thả để chia bên trên','Drop to split top'),bottom:vt('Thả để chia bên dưới','Drop to split bottom')};
    ov.textContent=labels[side]||'';
  };
  stage.addEventListener('dragenter',e=>{
    if(!draggingWsId||draggingWsId===activeWsId)return;
    e.preventDefault();
    if(e.dataTransfer)e.dataTransfer.dropEffect='move';
    showStageOverlay(e);
  },true);
  stage.addEventListener('dragover',e=>{
    if(!draggingWsId||draggingWsId===activeWsId)return;
    e.preventDefault();
    if(e.dataTransfer)e.dataTransfer.dropEffect='move';
    showStageOverlay(e);
  },true);
  stage.addEventListener('dragleave',e=>{
    if(!e.relatedTarget||!stage.contains(e.relatedTarget))stage.querySelector('.term-drop-overlay')?.remove();
  },true);
  stage.addEventListener('drop',e=>{
    stage.querySelector('.term-drop-overlay')?.remove();
    if(!draggingWsId||draggingWsId===activeWsId)return;
    e.preventDefault();
    e.stopPropagation();
    const side=getStageDropSide(e);
    const srcId=draggingWsId;
    draggingWsId='';
    mergeWorkspaces(srcId,activeWsId,side);
  },true);

  const keybar=$('#term-keybar'),keybarToggle=$('#term-keybar-toggle');
  const KEYBAR_PREF_KEY='vps-term-keybar';
  let keybarFnOpen=false;
  const isTouchLike=()=>window.matchMedia?.('(pointer: coarse)').matches||window.innerWidth<=1024;
  const isKeybarVisible=()=>{
    const pref=localStorage.getItem(KEYBAR_PREF_KEY)||'auto';
    return pref==='on'||(pref==='auto'&&isTouchLike());
  };
  const renderKeybar=()=>{
    if(!keybar)return;
    const mk=(label,attrs,cls='')=>`<button type="button" class="term-key${cls?' '+cls:''}" ${attrs}>${label}</button>`;
    const mainKeys=[
      mk('esc','data-seq="\x1b"','is-fn'),
      mk('tab','data-seq="\t"','is-fn'),
      mk('ctrl','data-mod="ctrl" id="term-mod-ctrl"','is-mod'),
      mk('alt','data-mod="alt" id="term-mod-alt"','is-mod'),
      mk('/','data-seq="/"'),
      mk('|','data-seq="|"'),
      mk('~','data-seq="~"'),
      mk('-','data-seq="-"'),
      mk('^C','data-raw="\x03" title="Ctrl+C"','is-danger'),
      mk('←','data-seq="\x1b[D" data-repeat="1"','is-arrow'),
      mk('↓','data-seq="\x1b[B" data-repeat="1"','is-arrow'),
      mk('↑','data-seq="\x1b[A" data-repeat="1"','is-arrow'),
      mk('→','data-seq="\x1b[C" data-repeat="1"','is-arrow'),
      mk('_','data-seq="_"'),
      mk('fn','data-action="fn" id="term-keybar-fn"','is-fn'),
      mk('📋','data-action="paste" title="'+vt('Dán','Paste')+'"','is-fn'),
      mk('⌨','data-action="kbd" title="'+vt('Hiện/ẩn bàn phím ảo','Toggle soft keyboard')+'"','is-fn')
    ].join('');
    const fnKeys=[
      mk('Home','data-seq="\x1b[H"','is-fn'),
      mk('End','data-seq="\x1b[F"','is-fn'),
      mk('PgUp','data-seq="\x1b[5~"','is-fn'),
      mk('PgDn','data-seq="\x1b[6~"','is-fn'),
      mk('Del','data-seq="\x1b[3~"','is-fn'),
      mk('⇧Tab','data-seq="\x1b[Z"','is-fn'),
      mk('^D','data-raw="\x04"','is-fn'),
      mk('^Z','data-raw="\x1a"','is-fn'),
      mk('^L','data-raw="\x0c"','is-fn'),
      mk('^A','data-raw="\x01"','is-fn'),
      mk('^E','data-raw="\x05"','is-fn'),
      mk('^R','data-raw="\x12"','is-fn'),
      mk('^W','data-raw="\x17"','is-fn'),
      mk('&amp;','data-seq="&amp;"'),
      mk('$','data-seq="$"'),
      mk('*','data-seq="*"'),
      mk('\\','data-seq="\\"'),
      mk(';','data-seq=";"'),
      mk(':','data-seq=":"'),
      ...[
        ['F1','\x1bOP'],['F2','\x1bOQ'],['F3','\x1bOR'],['F4','\x1bOS'],
        ['F5','\x1b[15~'],['F6','\x1b[17~'],['F7','\x1b[18~'],['F8','\x1b[19~'],
        ['F9','\x1b[20~'],['F10','\x1b[21~'],['F11','\x1b[23~'],['F12','\x1b[24~']
      ].map(([l,s])=>mk(l,`data-seq="${s}"`,'is-fn'))
    ].join('');
    keybar.innerHTML=`<div class="term-keybar-ext" id="term-keybar-ext"${keybarFnOpen?'':' hidden'}>${fnKeys}</div><div class="term-keybar-main">${mainKeys}</div>`;
    syncTermModButtons();
  };
  termModSyncFn=()=>{
    const c=$('#term-mod-ctrl'),a=$('#term-mod-alt'),f=$('#term-keybar-fn');
    if(c){
      c.classList.toggle('is-armed',termModState.ctrl==='armed');
      c.classList.toggle('is-locked',termModState.ctrl==='locked');
      c.textContent=termModState.ctrl==='locked'?'ctrl🔒':'ctrl';
    }
    if(a){
      a.classList.toggle('is-armed',termModState.alt==='armed');
      a.classList.toggle('is-locked',termModState.alt==='locked');
      a.textContent=termModState.alt==='locked'?'alt🔒':'alt';
    }
    if(f)f.classList.toggle('is-armed',keybarFnOpen);
  };
  const syncKeybarVisibility=()=>{
    const show=isKeybarVisible();
    if(keybar)keybar.hidden=!show;
    if(keybarToggle)keybarToggle.classList.toggle('is-active',show);
    setTimeout(()=>fitWorkspacePanes(getActiveWorkspace()),30);
  };
  if(keybar){
    renderKeybar();
    syncKeybarVisibility();
    const toggleMod=which=>{
      const now=Date.now(),atKey=which+'At',cur=termModState[which];
      if(cur==='off'){
        termModState[which]='armed';termModState[atKey]=now;
      }else if(cur==='armed'&&(now-(termModState[atKey]||0))<380){
        termModState[which]='locked';
      }else{
        termModState[which]='off';
      }
      syncTermModButtons();
    };
    const openPasteModal=()=>{
      modal(vt('Dán văn bản vào Terminal','Paste text to Terminal'),
        `<label class="field">${vt('Nội dung cần gửi','Text to send')}<textarea name="text" rows="4" autofocus placeholder="${vt('Dán lệnh hoặc đoạn text tại đây…','Paste command or text here…')}"></textarea></label>`,
        async form=>{
          const txt=String(form.get('text')||'');
          if(!txt)return;
          const p=getActivePane();
          if(p)sendPaneInput(p,txt,{raw:true});
          p?.term?.focus();
        });
    };
    const triggerKeyBtn=btn=>{
      const pane=getActivePane();
      if(btn.dataset.mod){toggleMod(btn.dataset.mod);focusPaneInput(pane);return;}
      if(btn.dataset.action==='fn'){
        keybarFnOpen=!keybarFnOpen;
        const ext=$('#term-keybar-ext');
        if(ext)ext.hidden=!keybarFnOpen;
        syncTermModButtons();
        fitWorkspacePanes(getActiveWorkspace());
        return;
      }
      if(btn.dataset.action==='paste'){
        if(navigator.clipboard?.readText){
          navigator.clipboard.readText().then(txt=>{
            if(txt&&pane)sendPaneInput(pane,txt,{raw:true});
            else openPasteModal();
            pane?.term?.focus();
          }).catch(openPasteModal);
        }else{openPasteModal();}
        return;
      }
      if(btn.dataset.action==='kbd'){
        const targetEl=pane?.iosInput||pane?.term?.textarea;
        if(!targetEl)return;
        if(document.activeElement===targetEl)targetEl.blur();
        else focusPaneInput(pane);
        return;
      }
      if(!pane)return;
      if(btn.dataset.raw!==undefined)sendPaneInput(pane,btn.dataset.raw,{raw:true});
      else if(btn.dataset.seq!==undefined)sendPaneInput(pane,btn.dataset.seq);
    };
    let repeatDelay=0,repeatTick=0,activePtr=null;
    const stopRepeat=()=>{
      if(repeatDelay){clearTimeout(repeatDelay);repeatDelay=0;}
      if(repeatTick){clearInterval(repeatTick);repeatTick=0;}
      if(activePtr?.btn)activePtr.btn.classList.remove('is-pressed');
      activePtr=null;
    };
    keybar.addEventListener('mousedown',e=>{if(e.target.closest('.term-key'))e.preventDefault();});
    keybar.addEventListener('pointerdown',e=>{
      const btn=e.target.closest('.term-key');
      if(!btn)return;
      e.preventDefault();
      stopRepeat();
      btn.classList.add('is-pressed');
      activePtr={btn,id:e.pointerId,x:e.clientX,y:e.clientY,moved:false,repeated:false};
      if(btn.dataset.repeat==='1'){
        repeatDelay=setTimeout(()=>{
          if(!activePtr||activePtr.moved)return;
          activePtr.repeated=true;
          triggerKeyBtn(btn);
          repeatTick=setInterval(()=>{
            if(!activePtr||activePtr.moved){stopRepeat();return;}
            triggerKeyBtn(btn);
          },68);
        },320);
      }
    });
    keybar.addEventListener('pointermove',e=>{
      if(!activePtr||e.pointerId!==activePtr.id)return;
      if(Math.hypot(e.clientX-activePtr.x,e.clientY-activePtr.y)>10){
        activePtr.moved=true;
        stopRepeat();
      }
    });
    const onPtrEnd=e=>{
      if(!activePtr||e.pointerId!==activePtr.id)return;
      const {btn,moved,repeated}=activePtr;
      stopRepeat();
      if(!moved&&!repeated)triggerKeyBtn(btn);
    };
    keybar.addEventListener('pointerup',onPtrEnd);
    keybar.addEventListener('pointercancel',stopRepeat);
  }
  if(keybarToggle){
    keybarToggle.onclick=()=>{
      const next=!isKeybarVisible();
      localStorage.setItem(KEYBAR_PREF_KEY,next?'on':'off');
      syncKeybarVisibility();
    };
  }

  const syncViewportLayout=()=>{
    if(!shell.isConnected)return;
    const vv=window.visualViewport;
    if(!vv)return;
    const kbdOpen=vv.height<window.innerHeight*0.84;
    if(shell.classList.contains('is-fullscreen')){
      shell.style.top=Math.max(0,vv.offsetTop)+'px';
      shell.style.height=vv.height+'px';
      shell.style.bottom='auto';
      if(keybar){keybar.classList.remove('is-floating');keybar.style.bottom='';}
    }else{
      shell.style.top='';shell.style.height='';shell.style.bottom='';
      if(keybar&&!keybar.hidden){
        const focusedInTerm=shell.contains(document.activeElement);
        const floatIt=kbdOpen&&focusedInTerm;
        keybar.classList.toggle('is-floating',floatIt);
        keybar.style.bottom=floatIt?Math.max(0,window.innerHeight-(vv.offsetTop+vv.height))+'px':'';
      }
    }
    fitWorkspacePanes(getActiveWorkspace());
  };
  if(window.visualViewport){
    window.visualViewport.addEventListener('resize',syncViewportLayout);
    window.visualViewport.addEventListener('scroll',syncViewportLayout);
    shell.addEventListener('focusin',()=>setTimeout(syncViewportLayout,60));
    shell.addEventListener('focusout',()=>setTimeout(syncViewportLayout,120));
  }

  const onResize=()=>{
    if((localStorage.getItem(KEYBAR_PREF_KEY)||'auto')==='auto')syncKeybarVisibility();
    syncViewportLayout();
    fitWorkspacePanes(getActiveWorkspace());
  };
  if(window.ResizeObserver)new ResizeObserver(onResize).observe(stage);
  window.addEventListener('resize',onResize);
  const onKeySave=e=>{
    if(!shell.isConnected)return;
    if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='s'){
      e.preventDefault();
      const ws=getActiveWorkspace();
      if(!ws)return;
      if(quickUpdateWorkspaceTemplate(ws)){
        const dot=tabsBar.querySelector('.term-tab.active .term-tab-tpl-dot');
        if(dot){dot.classList.add('is-saved');setTimeout(()=>dot.classList.remove('is-saved'),900);}
      }else{
        tplSave.click();
      }
    }
  };
  window.addEventListener('keydown',onKeySave);
  renderAll();
  syncTemplatesUI();
}
