// All VPS API calls in preview mode terminate here, including unsupported operations.
let sampleCatalog, demoExpenses;
const demoServers=[
  {id:'demo',name:'Ubuntu VPS · Demo',mode:'ssh',host:'203.0.113.10',port:22,user:'root',ssh_auth:'password',has_ssh_password:true,mongo_endpoint:'203.0.113.10:27017'},
  {id:'demo-oracle',name:'Oracle A1 · Demo',mode:'ssh',host:'203.0.113.20',port:22,user:'ubuntu',ssh_auth:'key',os:'Ubuntu 24.04 LTS'}
];
function demoOracleReport(){
  const now=new Date(),elapsed=now.getUTCDate();
  return {detected_plan:'paid',month:now.toISOString().slice(0,7),
    cpu:47*elapsed,ram:282*elapsed,services:{USD:{Compute:0,'Block Storage':1.25,'Virtual Cloud Network':0,Telemetry:0}},errors:[]};
}
const demoClearedLogs=new Set();
async function previewVps(path,data,method='GET'){
  const oracle=/^vps\/machines\/demo-oracle(?:[/?]|$)/.test(path);
  const machine=oracle?'vps/machines/demo-oracle':'vps/machines/demo';
  const route=path.split('?')[0];
  if(route==='vps/oci/accounts/demo-oracle/expenses'&&method==='PUT')return demoExpenses=data;
  if(route===machine+'/oci-cost'){
    if(!oracle)return {linked:false};
    const sample=demoOracleReport();
    const cacheKey='demo-oci-loaded-at';
    if(method==='POST')sessionStorage.setItem(cacheKey,new Date().toISOString());
    const stamp=sessionStorage.getItem(cacheKey);
    if(stamp?.startsWith(sample.month))sample.loaded_at=stamp;
    if(method==='POST')return sample;
    demoExpenses??={plan:'unknown',rate:26300,cpu:3000,ram:18000,items:[{name:'Backup',amount:24,currency:'USD',months:12,
      due:new Date(Date.now()+8*86400000).toISOString().slice(0,10)}]};
    return {linked:true,key:'demo-oracle',account:'Oracle A1 · Demo',settings:demoExpenses,sample:sample.loaded_at?sample:null};
  }
  const domain='web.example.test';
  const source='/etc/nginx/sites-available/'+domain;
  const site={domain,primary:domain,source,file_id:'web',kind:'proxy',target:'127.0.0.1:3000',listeners:['443'],https:true,enabled:true,managed:false,expires:64,renewal_names:[domain]};
  if(method==='DELETE'&&/^vps\/apps\/[^/]+\/logs$/.test(route)){
    demoClearedLogs.add(route);
    return {ok:true,text:''};
  }
  if(!data){
    if(/^vps\/apps\/[^/]+\/logs$/.test(route)){
      if(demoClearedLogs.has(route))return {text:''};
      return {text:'[2026-11-30 13:45:01] Server listening on http://127.0.0.1:3000\n[2026-11-30 13:45:04] GET /health 200 2ms\n[2026-11-30 13:45:12] Connected to MongoDB replica set'};
    }
    switch(route){
      case 'vps/catalog':return {
        catalog:{git:{name:'Git'},nginx:{name:'Nginx'},curl:{name:'cURL'},'docker-engine':{name:'Docker'},'docker-compose':{name:'Docker Compose'}},
        kits:[],
        bundles:[],
        groups:{git:'dev',nginx:'web',curl:'net','docker-engine':'container','docker-compose':'container'},
        dependencies:{},
        hidden:[]
      };
      case 'vps/machines':return demoServers.map(({id,name})=>({id,name}));
      case machine:{
        sampleCatalog ||= await previewVps('vps/catalog');
        const catalogMap=sampleCatalog?.catalog||{git:{name:'Git'},nginx:{name:'Nginx'},curl:{name:'cURL'},'docker-engine':{name:'Docker'},'docker-compose':{name:'Docker Compose'}};
        return {catalog:catalogMap,kits:sampleCatalog?.kits||[],bundles:sampleCatalog?.bundles||[],host:oracle?'oracle-a1-demo':'web-demo',os:'Ubuntu 24.04 LTS',arch:oracle?'aarch64':'amd64',cpu:oracle?2:4,memory:oracle?'12 GiB':'8 GiB',disk_total:80*2**30,disk_used:32*2**30,memory_total:(oracle?12:8)*2**30,memory_available:5*2**30,load_average:[0.38,0.46,0.42],kernel:'6.8.0-generic',uptime_seconds:896400,disk_free:48*2**30,nginx:'active',manager:'apt',
        top_processes:[{pid:1220,user:'root',name:'node',cmd:'node /home/api_express/src/index.js',cpu:3.4,mem:1.8,rss:148*1048576,time:'02:40.66'},{pid:842,user:'mongodb',name:'mongod',cmd:'/usr/bin/mongod --config /etc/mongod.conf',cpu:1.9,mem:4.2,rss:340*1048576,time:'01:12.30'},{pid:510,user:'www-data',name:'nginx',cmd:'nginx: worker process',cpu:0.4,mem:0.3,rss:24*1048576,time:'00:05.12'},{pid:1089,user:'root',name:'PM2',cmd:'PM2 v7.1.2: God Daemon (/root/.pm2)',cpu:0.2,mem:1.1,rss:88*1048576,time:'00:09.67'}],
        packages:{...Object.fromEntries(Object.keys(catalogMap).map(id=>[id,''])),git:'2.43.0',nginx:'1.24.0',curl:'8.5.0','docker-engine':'Docker 28 (demo)','docker-service':'active','docker-compose':'2.40 (demo)'}};}
      case machine+'/git/status':return {git:'git version 2.43',ssh:'OpenSSH 9.6',username:'Demo',email:'demo@example.test',keys:[],aliases:{}};
      case machine+'/docker/status':return {engine:true,active:true,compose:'2.40 (demo)',containers:[{ID:'a'.repeat(64),Names:'web-demo',State:'running',Status:'Up · demo',Image:'nginx:alpine',Ports:'127.0.0.1:8080 → 80'}]};
      case machine+'/firewall':return {ufw:{installed:true,active:true,error:'',rules:[]},ssh_ports:[22],listening:[],oracle:{detected:true,region:'ap-singapore-1',shape:'VM.Standard.A1.Flex',instance_id:'ocid1.instance.oc1..demo'},accounts:[{id:'demo',name:'Demo',auth:'api_key',region:'ap-singapore-1'}],link:{account_id:'demo',account:'Demo',region:''},oci_error:'',
        oci:{instance:{id:'ocid1.instance.oc1..demo',name:oracle?'oracle-a1-demo':'web-demo',state:'RUNNING'},vnics:[{id:'ocid1.vnic.oc1..demo',private_ip:'10.0.0.12',public_ip:oracle?'203.0.113.20':'203.0.113.10',vcn:{name:'vcn-demo',cidr:'10.0.0.0/16'},subnet:{name:'public',cidr:'10.0.0.0/24'},security_lists:[{id:'sl',name:'Default',rules:[]}],nsgs:[]}]},
        rows:[{proto:'tcp',min:22,max:22,listening:[{port:22,process:'sshd',local_only:false}],internal:true,external:'open',ufw:'open',oci:'open',warnings:[]},{proto:'tcp',min:80,max:80,listening:[{port:80,process:'nginx',local_only:false}],internal:true,external:'closed',ufw:'open',oci:'closed',warnings:['oci_blocked']},{proto:'tcp',min:443,max:443,listening:[{port:443,process:'nginx',local_only:false}],internal:true,external:'open',ufw:'open',oci:'open',warnings:[]}]};
      case 'vps/servers':return demoServers.map(server=>({...server}));
      case machine+'/docker/logs':return {text:'web-demo · GET / 200'};
      case machine+'/docker/plan':return {project:'web-demo',services:[{name:'web',image:'nginx:alpine'}],revision:'demo'};
      case machine+'/traffic':{
        const key='demo-traffic:'+machine;
        const saved=sessionStorage.getItem(key);
        if(saved&&!path.includes('reload=true'))return JSON.parse(saved);
        const snapshot={...demoTraffic(oracle),checked:new Date().toISOString()};
        sessionStorage.setItem(key,JSON.stringify(snapshot));
        return snapshot;
      }
      case machine+'/metrics':{
        return {cpu:oracle?2:4,disk_free:82*2**30,disk_total:120*2**30,disk_used:38*2**30,memory_total:(oracle?12:8)*2**30,memory_available:3.9*2**30,uptime_seconds:984200,load_average:[0.28,0.25,0.18],top_processes:[{pid:1220,user:'root',name:'node',cmd:'node /home/api_express/src/index.js',cpu:3.4,mem:1.8,rss:148*1048576,time:'02:40.66'},{pid:842,user:'mongodb',name:'mongod',cmd:'/usr/bin/mongod --config /etc/mongod.conf',cpu:1.9,mem:4.2,rss:340*1048576,time:'01:12.30'},{pid:510,user:'www-data',name:'nginx',cmd:'nginx: worker process',cpu:0.4,mem:0.3,rss:24*1048576,time:'00:05.12'},{pid:1089,user:'root',name:'PM2',cmd:'PM2 v7.1.2: God Daemon (/root/.pm2)',cpu:0.2,mem:1.1,rss:88*1048576,time:'00:09.67'}]};
      }
      case machine+'/packages':{
        const params=new URL(path,location.origin).searchParams;
        const installed=params.get('scope')==='installed';
        const items=(installed?['curl','git','nginx']:['curl','git','nginx','tree','zip']).filter(name=>name.includes(params.get('query')||'')).map(name=>({name,version:installed?'1.0 (demo)':''}));
        return {total:items.length,items};
      }
      case machine+'/package-plan':{
        const name=new URL(path,location.origin).searchParams.get('name');
        return {target:name,summary:vpsEnglish?'Preview only':'Kế hoạch minh họa'};
      }
      case machine+'/account':return {user:'ubuntu',host:'web.example.test',port:22,sudo:true,auth:'key',password:'no'};
      case machine+'/sysadmin':return {
        users:[
          {username:'root',uid:0,gid:0,home:'/root',shell:'/bin/bash',groups:['root'],sudo:true,nopasswd:true,locked:false,ssh_keys:[],ssh_key_count:0,is_current:false},
          {username:'ubuntu',uid:1000,gid:1000,home:'/home/ubuntu',shell:'/bin/bash',groups:['ubuntu','sudo','docker'],sudo:true,nopasswd:true,locked:false,ssh_keys:['ssh-ed25519 AAAA... demo@mac'],ssh_key_count:1,is_current:true},
          {username:'deploy',uid:1001,gid:1001,home:'/home/deploy',shell:'/bin/bash',groups:['deploy','www-data'],sudo:false,nopasswd:false,locked:false,ssh_keys:[],ssh_key_count:0,is_current:false}
        ],
        groups:['adm','deploy','docker','sudo','ubuntu','www-data'],
        disks:[
          {name:'sda',path:'/dev/sda',size:53687091200,type:'disk',fstype:'',mountpoint:'',model:'Oracle BlockVolume',protected:true,children:[
            {name:'sda1',path:'/dev/sda1',size:53582233600,type:'part',fstype:'ext4',mountpoint:'/',uuid:'1111-2222',protected:true}
          ]},
          {name:'sdb',path:'/dev/sdb',size:107374182400,type:'disk',fstype:'',mountpoint:'',model:'Data Volume',protected:false,children:[
            {name:'sdb1',path:'/dev/sdb1',size:107373133824,type:'part',fstype:'ext4',mountpoint:'/data',uuid:'3333-4444',protected:false}
          ]}
        ],
        mounts:[
          {device:'/dev/sda1',fstype:'ext4',size:53582233600,used:12884901888,avail:40697331712,percent:'25%',mountpoint:'/',protected:true},
          {device:'/dev/sdb1',fstype:'ext4',size:107373133824,used:1073741824,avail:106299392000,percent:'1%',mountpoint:'/data',protected:false}
        ]
      };
      case machine+'/nginx':return {sites:[site],diagnostics:[],capabilities:{},php_sockets:[],ssl_renewal:{enabled:true,method:'systemd',unit:'certbot.timer',cron:false,detail:'certbot.timer'}};
      case machine+'/nginx/web/detail':return {source:'server {\n    listen 443 ssl;\n    server_name '+domain+';\n    location / { proxy_pass http://127.0.0.1:3000; }\n}',editable:false,domains:[domain],diagnostics:[],history:[]};
      case machine+'/nginx/web/ssl-status':return {served:{names:[domain],expires:'64 days'},timer:'active',cron:false,renewal:{enabled:true,method:'systemd',unit:'certbot.timer',cron:false,detail:'certbot.timer'}};
      case machine+'/nginx/web/logs':
      case machine+'/pm2':return [];
      case machine+'/deploy/inspect':{
        return {
          exists:true,is_dir:true,empty:false,is_git:true,git_remote:'https://github.com/demo/next-shop.git',git_branch:'main',git_commit:'9f2c1a4',has_env:true,
          tools:{git:'2.43.0',node:'v22.14.0',npm:'10.9.2',bun:'1.2.4',yarn:'1.22.22',pnpm:'10.4.1',pm2:'5.4.3',docker:'28.0.1',compose:'2.33.1',python3:'3.12.3',php:'8.3.6',composer:'2.8.5',go:'go1.23.6',cargo:'1.85.0',rustc:'1.85.0',deno:'2.2.4',java:'21.0.6',dotnet:'8.0.406',ruby:'3.3.7',nginx:'1.24.0',unzip:'6.0'},
          used_ports:[{port:22,process:'sshd'},{port:80,process:'nginx'},{port:443,process:'nginx'},{port:3000,process:'node'},{port:5173,process:'bun'},{port:8080,process:'axum_gateway'},{port:27017,process:'mongod'}],
          suggestion:{project_type:'node_ssr',package_manager:'pnpm',runtime_mode:'pm2',install_cmd:'pnpm install',build_cmd:'pnpm run build',start_cmd:'pnpm run start',output_dir:'.',port:3000,nginx_kind:'proxy',framework:'Next.js SSR',has_dockerfile:true,has_compose:false,env_example_keys:['NODE_ENV','PORT','MONGODB_URI']}
        };
      }
      case machine+'/databases':return {
        docker_ready:true,error:'',
        databases:[
          {id:'demo-pg',machine_id:'demo',name:'billing-postgres',engine:'postgres',label:'PostgreSQL 16',image:'postgres:16-alpine',container_name:'zm-db-billing-postgres',host_port:5432,internal_port:5432,public_port:false,username:'postgres',db_name:'billing',data_dir:'/var/lib/zm-databases/billing-postgres/data',env_var:'DATABASE_URL',host_url:'postgresql://postgres:demo@127.0.0.1:5432/billing',docker_url:'postgresql://postgres:demo@zm-db-billing-postgres:5432/billing',live:{state:'running',status:'Up 3 days (healthy)',size_bytes:14680064}},
          {id:'demo-redis',machine_id:'demo',name:'cache-redis',engine:'redis',label:'Redis 7',image:'redis:7-alpine',container_name:'zm-db-cache-redis',host_port:6379,internal_port:6379,public_port:false,username:'',db_name:'0',data_dir:'/var/lib/zm-databases/cache-redis/data',env_var:'REDIS_URL',host_url:'redis://:demo@127.0.0.1:6379/0',docker_url:'redis://:demo@zm-db-cache-redis:6379/0',live:{state:'running',status:'Up 3 days (healthy)',size_bytes:1048576}}
        ]
      };
      case machine+'/deploy/discover':return {
        discovered:[
          {discovery_id:'pm2:manual-billing-api',discovery_source:'pm2',name:'manual-billing-api',service_name:'manual-billing-api',target_dir:'/opt/billing-api',source_type:'existing',project_type:'node_ssr',package_manager:'npm',runtime_mode:'pm2',install_cmd:'npm install',build_cmd:'',start_cmd:'',output_dir:'.',port:4100,run_user:'root',nginx_domain:'billing.example.test',nginx_names:[],live:{state:'running',detail:'PM2 (manual-billing-api) · online (restarts: 1)',port_listening:true}}
        ],
        used_ports:[{port:4100,process:'node'}]
      };
      case machine+'/apps/import':return {imported:[],count:(body?.apps||[]).length};
      case machine+'/apps':return {
        status_error:'',
        used_ports:[{port:22,process:'sshd'},{port:80,process:'nginx'},{port:443,process:'nginx'},{port:3000,process:'node'},{port:5173,process:'bun'},{port:8080,process:'axum_gateway'},{port:27017,process:'mongod'}],
        apps:[
          {id:'demo-api',machine_id:'demo',name:'api-express-v2',service_name:'zm-app-api-express-demo01',target_dir:'/var/www/api-express',source_type:'git',git_url:'https://github.com/zm-demo/api-express.git',git_branch:'main',last_commit:'9f2c1a4',project_type:'node_ssr',package_manager:'pnpm',runtime_mode:'pm2',install_cmd:'pnpm install',build_cmd:'pnpm run build',start_cmd:'pnpm run start',output_dir:'.',port:3000,nginx_domain:'api.example.test',env_count:4,has_git_token:false,live:{state:'running',detail:'PM2 · online (restarts: 0)',dir_exists:true,port_listening:true,git_commit:'9f2c1a4'}},
          {id:'demo-rust',machine_id:'demo',name:'rust-axum-gateway',service_name:'zm-app-rust-axum-demo06',target_dir:'/opt/rust-axum-gateway',source_type:'git',git_url:'https://github.com/zm-demo/rust-axum.git',git_branch:'main',last_commit:'b3e7c90',project_type:'rust',package_manager:'cargo',runtime_mode:'systemd',install_cmd:'cargo fetch',build_cmd:'cargo build --release',start_cmd:'./target/release/axum_gateway',output_dir:'.',port:8080,nginx_domain:'rust.example.test',env_count:3,has_git_token:false,live:{state:'running',detail:'systemd · active (running) · PID 3190',dir_exists:true,port_listening:true,git_commit:'b3e7c90'}},
          {id:'demo-dev',machine_id:'demo',name:'vite-preview-dev',service_name:'zm-app-vite-dev-demo02',target_dir:'/var/www/vite-dev',source_type:'git',git_url:'https://github.com/zm-demo/storefront.git',git_branch:'dev',last_commit:'4d18be2',project_type:'web_dev',package_manager:'bun',runtime_mode:'systemd',install_cmd:'bun install',build_cmd:'',start_cmd:'bun run dev --host 127.0.0.1 --port ${PORT:-5173}',output_dir:'.',port:5173,nginx_domain:'dev.example.test',env_count:2,has_git_token:false,live:{state:'running',detail:'systemd · active (running) · PID 2418',dir_exists:true,port_listening:true,git_commit:'4d18be2'}},
          {id:'demo-spa',machine_id:'demo',name:'admin-dashboard',service_name:'zm-app-admin-demo03',target_dir:'/var/www/admin-spa',source_type:'git',git_url:'https://github.com/zm-demo/admin-spa.git',git_branch:'main',last_commit:'c71e09b',project_type:'spa',package_manager:'yarn',runtime_mode:'none',install_cmd:'yarn install',build_cmd:'yarn run build',start_cmd:'',output_dir:'dist',port:80,nginx_domain:'app.example.test',env_count:1,has_git_token:false,live:{state:'ready',detail:'/var/www/admin-spa/dist',dir_exists:true,port_listening:false,git_commit:'c71e09b'}},
          {id:'demo-static',machine_id:'demo',name:'landing-page',service_name:'zm-app-landing-demo04',target_dir:'/var/www/landing',source_type:'upload',project_type:'static',package_manager:'none',runtime_mode:'none',install_cmd:'',build_cmd:'',start_cmd:'',output_dir:'.',port:80,nginx_domain:'web.example.test',env_count:0,has_git_token:false,live:{state:'ready',detail:'/var/www/landing',dir_exists:true,port_listening:false,git_commit:''}},
          {id:'demo-compose',machine_id:'demo',name:'worker-compose',service_name:'zm-app-worker-demo05',target_dir:'/opt/worker-compose',source_type:'git',git_url:'https://github.com/zm-demo/worker-stack.git',git_branch:'main',last_commit:'88a01fd',project_type:'docker_compose',package_manager:'none',runtime_mode:'docker_compose',compose_file:'compose.yaml',port:8080,nginx_domain:'',env_count:3,has_git_token:true,live:{state:'stopped',detail:'Compose · exited (0)',dir_exists:true,port_listening:false,git_commit:'88a01fd'}}
        ]
      };
      case machine+'/jobs':return [{id:'sample',target:'web-demo',label:'Nginx',status:'succeeded',events:[{message:'nginx -t · OK'}]}];
      case machine+'/sftp/list':
      case 'vps/machines/__local__/sftp/list':{
        const params=new URL(path,location.origin).searchParams;
        const p=params.get('path')||'/root';
        const showHidden=params.get('show_hidden')==='true';
        const fallback=params.get('fallback')==='true';
        const now=Math.floor(Date.now()/1000)-3600;
        const trees={
          '/var/www':[
            {name:'api-express',path:'/var/www/api-express',type:'dir',size:4096,mode:0o755,octal:'0755',perms:'drwxr-xr-x',mtime:now-400},
            {name:'vite-dev',path:'/var/www/vite-dev',type:'dir',size:4096,mode:0o755,octal:'0755',perms:'drwxr-xr-x',mtime:now-900},
            {name:'admin-spa',path:'/var/www/admin-spa',type:'dir',size:4096,mode:0o755,octal:'0755',perms:'drwxr-xr-x',mtime:now-1800},
            {name:'landing',path:'/var/www/landing',type:'dir',size:4096,mode:0o755,octal:'0755',perms:'drwxr-xr-x',mtime:now-3600}
          ],
          '/root':[
            {name:'.ssh',path:'/root/.ssh',type:'dir',size:4096,mode:0o700,octal:'0700',perms:'drwx------',mtime:now-7200},
            {name:'.env',path:'/root/.env',type:'file',size:312,mode:0o600,octal:'0600',perms:'-rw-------',mtime:now-1200},
            {name:'app',path:'/root/app',type:'dir',size:4096,mode:0o755,octal:'0755',perms:'drwxr-xr-x',mtime:now-500},
            {name:'etc-nginx',path:'/etc/nginx',type:'dir',size:4096,mode:0o755,octal:'0755',perms:'drwxr-xr-x',mtime:now-86400},
            {name:'docker-compose.yml',path:'/root/docker-compose.yml',type:'file',size:1480,mode:0o644,octal:'0644',perms:'-rw-r--r--',mtime:now-300},
            {name:'deploy.sh',path:'/root/deploy.sh',type:'file',size:840,mode:0o755,octal:'0755',perms:'-rwxr-xr-x',mtime:now-180},
            {name:'backup-2026.tar.gz',path:'/root/backup-2026.tar.gz',type:'file',size:18432000,mode:0o644,octal:'0644',perms:'-rw-r--r--',mtime:now-43200}
          ],
          '/etc/nginx':[
            {name:'sites-available',path:'/etc/nginx/sites-available',type:'dir',size:4096,mode:0o755,octal:'0755',perms:'drwxr-xr-x',mtime:now-86400},
            {name:'sites-enabled',path:'/etc/nginx/sites-enabled',type:'dir',size:4096,mode:0o755,octal:'0755',perms:'drwxr-xr-x',mtime:now-86400},
            {name:'nginx.conf',path:'/etc/nginx/nginx.conf',type:'file',size:1520,mode:0o644,octal:'0644',perms:'-rw-r--r--',mtime:now-86400}
          ]
        };
        let resolved=trees[p]?p:'';
        if(!resolved && fallback){
          let cur=p;
          while(cur && cur!=='/'){
            const i=cur.lastIndexOf('/');
            cur=i<=0?'/':cur.slice(0,i);
            if(trees[cur]){resolved=cur;break;}
          }
          if(!resolved) resolved='/root';
        }
        resolved=resolved||'/root';
        const entries=trees[resolved].filter(e=>showHidden||!e.name.startsWith('.'));
        return {cwd:resolved,home:'/root',requested_path:p,fallback:resolved!==p,entries};
      }
      case machine+'/sftp/file':
      case 'vps/machines/__local__/sftp/file':{
        const p=new URL(path,location.origin).searchParams.get('path')||'/root/docker-compose.yml';
        return {path:p,size:240,octal:'0644',content:'services:\n  api:\n    image: node:22-alpine\n    restart: unless-stopped\n    ports:\n      - "127.0.0.1:3000:3000"\n'};
      }
    }
  }
  throw new Error(vpsEnglish?'Preview mode uses sample data. Switch to live data to run this action.':'Đang xem dữ liệu minh họa. Chuyển sang dữ liệu thật để thực hiện thao tác.');
}

function demoTraffic(oracle){
  const now=new Date();
  now.setUTCMinutes(Math.floor(now.getUTCMinutes()/5)*5,0,0);
  const current={},series={};
  const tx=oracle?1240e9:72e9;
  for(const [unit,size,factor] of [['fiveminute',16,1/8640],['hour',16,1/720],['day',10,1/30],['month',7,1],['year',4,8]]){
    series[unit]=Array.from({length:unit==='year'?3:12},(_,i)=>{
      const d=new Date(now);
      if(unit==='year')d.setUTCFullYear(d.getUTCFullYear()-i);
      else if(unit==='month')d.setUTCMonth(d.getUTCMonth()-i,1);
      else if(unit==='day')d.setUTCDate(d.getUTCDate()-i);
      else if(unit==='hour')d.setUTCHours(d.getUTCHours()-i,0);
      else d.setUTCMinutes(d.getUTCMinutes()-5*i);
      const period=d.toISOString().slice(0,size).replace('T',' ');
      return {period,rx:186.4e9*factor*(1+i%4/10),tx:tx*factor*(1-i%5/10)};
    });
    current[unit]=series[unit][0].period;
  }
  series.total=[{period:'total',rx:186.4e9*26.4,tx:tx*21.6}];
  return {state:'ok',current,interfaces:[{name:oracle?'ens3':'eth0',series}],sampleLimit:oracle?10000:1000};
}
