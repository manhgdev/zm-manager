(() => {
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));

  function detectDefaultLanguage() {
    const saved = localStorage.getItem('mongo-manager-language');
    if (saved === 'vi' || saved === 'en') return saved;
    const langs = Array.isArray(navigator.languages) && navigator.languages.length
      ? navigator.languages
      : [navigator.language || ''];
    const isVi = langs.some((code) => /^vi\b/i.test(String(code || '').trim()));
    return isVi ? 'vi' : 'en';
  }

  let lang = detectDefaultLanguage();
  let theme = localStorage.getItem('zm-landing-theme') === 'dark' ? 'dark' : 'light';
  const params = new URLSearchParams(location.search);
  const nextParam = params.get('next') || '';

  function applyTheme(nextTheme, persist = false) {
    theme = nextTheme === 'dark' ? 'dark' : 'light';
    document.documentElement.dataset.theme = theme;
    if (persist) localStorage.setItem('zm-landing-theme', theme);
    const metaTheme = $('meta[name="theme-color"]');
    if (metaTheme) metaTheme.content = theme === 'light' ? '#f4f8f6' : '#060d0a';
    const btn = $('#theme-toggle');
    if (btn) {
      const label =
        theme === 'light'
          ? lang === 'en'
            ? 'Switch to dark mode'
            : 'Chuyển sang giao diện tối'
          : lang === 'en'
            ? 'Switch to light mode'
            : 'Chuyển sang giao diện sáng';
      btn.setAttribute('aria-label', label);
      btn.title = label;
    }
  }

  function updateScrollTopVisibility() {
    const topBtn = $('#scroll-top');
    if (!topBtn) return;
    const visible = window.scrollY > 240;
    topBtn.classList.toggle('is-visible', visible);
    topBtn.tabIndex = visible ? 0 : -1;
  }

  // Large-screen UI Zoom (synced with MongoDB & ZM VPS Manager via 'zm-ui-zoom')
  const zoomApi = (() => {
    const key = 'zm-ui-zoom';
    const levels = ['auto', '90', '100', '110', '125', '140', '150', '175', '200', '300', '350'];
    let saved = 'auto';
    let sel = null;

    const autoPct = () => {
      const w = window.innerWidth || 0;
      if (w >= 4400) return '350';
      if (w >= 3840) return '300';
      if (w >= 3000) return '200';
      if (w >= 2400) return '175';
      if (w >= 2200) return '125';
      return '100';
    };

    const apply = (v) => {
      const pct = v === 'auto' ? autoPct() : v;
      const z = !pct || pct === '100' ? '' : String(Number(pct) / 100);
      document.documentElement.style.zoom = z;
      if (z) document.documentElement.style.setProperty('--ui-zoom', z);
      else document.documentElement.style.removeProperty('--ui-zoom');
    };

    const fitWidth = () => {
      if (!sel) return;
      const txt = sel.selectedOptions?.[0]?.textContent || '100%';
      const ctx = document.createElement('canvas').getContext('2d');
      if (!ctx) return;
      ctx.font = getComputedStyle(sel).font;
      sel.style.width = Math.ceil(ctx.measureText(txt).width + 40) + 'px';
    };

    const refreshLabels = () => {
      if (!sel) return;
      const autoLabel = (lang === 'en' ? 'Auto' : 'Tự động') + ` (${autoPct()}%)`;
      const autoOpt = sel.querySelector('option[value="auto"]');
      if (autoOpt) autoOpt.textContent = autoLabel;
      fitWidth();
    };

    const init = () => {
      try {
        const raw = localStorage.getItem(key);
        if (levels.includes(raw)) saved = raw;
      } catch {}
      apply(saved);

      const actions = $('.nav-actions');
      const langBtn = $('#lang-toggle');
      if (!actions || $('#ui-zoom')) return;
      sel = document.createElement('select');
      sel.id = 'ui-zoom';
      sel.className = 'ui-zoom-picker';
      sel.setAttribute('aria-label', 'Zoom');
      const autoLabel = (lang === 'en' ? 'Auto' : 'Tự động') + ` (${autoPct()}%)`;
      sel.innerHTML = levels
        .map((v) => `<option value="${v}"${v === saved ? ' selected' : ''}>${v === 'auto' ? autoLabel : v + '%'}</option>`)
        .join('');
      sel.onchange = () => {
        saved = sel.value;
        try {
          localStorage.setItem(key, saved);
        } catch {}
        apply(saved);
        fitWidth();
      };
      if (langBtn && langBtn.parentElement === actions) langBtn.insertAdjacentElement('beforebegin', sel);
      else actions.prepend(sel);
      fitWidth();

      window.addEventListener('resize', () => {
        if (saved === 'auto') {
          apply('auto');
          refreshLabels();
        }
      });
    };

    return { init, refreshLabels };
  })();

  const I18N = {
    en: {
      brand_sub: 'UNIFIED CONTROL PLANE',
      nav_unified: 'Platform',
      nav_mongo: 'MongoDB Manager',
      nav_vps: 'ZM VPS Manager',
      nav_gallery: 'Screenshots',
      nav_privacy: 'Privacy Policy',
      nav_security: 'Security',
      btn_login: 'Sign in',
      btn_start: 'Get started',
      btn_zoom: 'Expand ⤢',
      hero_pill: 'Self-Hosted · All-in-One Control Plane · MongoDB + Linux VPS',
      hero_title: 'Manage <span class="grad-emerald">MongoDB Replica Sets</span> &amp; <span class="grad-cyan">Linux VPS Fleet</span> in one unified console.',
      hero_desc: 'From automated MongoDB cluster provisioning, data explorer, and scheduled backups to 19+ framework auto-deploy, Cloudflare DNS-01 auto-SSL, dual-layer UFW + Oracle Cloud firewall, Termius-style SFTP, and multi-VPS split SSH terminal — all secured with Fernet encryption.',
      hero_cta_primary: 'Sign in to console',
      hero_cta_secondary: 'Explore features ↓',
      stat_1: 'MongoDB & VPS unified',
      stat_2: 'Auto-detected frameworks',
      stat_3: 'Isolated multi-user workspaces',
      stat_4: 'Zero-disk DB secret encryption',
      fb1_title: 'Replica Set Healthy',
      fb1_sub: 'Primary + Secondary · Oplog Sync',
      fb2_title: 'Split SSH & Dual SFTP',
      fb2_sub: 'Multi-VPS Broadcast · Auto SSL DNS-01',
      sec_unified_tag: 'UNIFIED ARCHITECTURE',
      sec_unified_title: 'One account. Two control centers. Complete ownership.',
      sec_unified_desc: 'Switch effortlessly between MongoDB Manager and ZM VPS Manager on desktop or mobile — sharing server profiles, SSH keys, and conflict-free job queues.',
      bento1_title: 'Multi-user RBAC & Isolated Workspaces',
      bento1_desc: 'Three roles (Admin, Manager, User) with isolated SQLite/MongoDB storage, secret.key, and SSH keys per workspace. Admins and Managers can jump into subordinate workspaces in one click.',
      bento2_title: 'Dual Storage SQLite ↔ MongoDB',
      bento2_desc: 'Two-way sync between local SQLite and dedicated MongoDB. SSH passwords, OCI API keys, and PEM/SSH keys (db://ssh-keys/<id>) are Fernet-encrypted directly in DB — move to a new host with zero key files left on disk.',
      bento3_title: 'Smart Parallel Job Queue & Demo Mode',
      bento3_desc: 'Per-VPS resource locking runs independent servers in parallel while preventing collisions on the same host. Built-in interactive Demo mode lets you explore safely.',
      bento4_title: 'Responsive Desktop & Mobile (VI / EN)',
      bento4_desc: 'Fluid layout for every viewport, full Vietnamese & English UI, ETag + GZip performance, and single-command launch via bash, PM2, or systemd.',
      mini_users: 'User RBAC',
      mini_login: 'Shared Login',
      mini_mobile: 'Mobile UI',
      sec_mongo_tag: 'MONGODB MANAGER',
      sec_mongo_title: 'Operate MongoDB Replica Sets from bare VPS to production scale',
      sec_mongo_desc: 'Every critical workflow — mongod install, keyfile 0400, Primary step-down, data browsing, oplog backups, and Ubuntu LTS + MongoDB upgrades — visualized and verified step by step.',
      m1_t: 'Topology & Replica Set',
      m1_s: 'Primary/Secondary/Arbiter graph, Step-down, Votes & Write Concern',
      m2_t: 'Bare VPS Bootstrap & Machines',
      m2_s: 'SSH install, 0400 keyfile, add Secondary/Arbiter & systemd control',
      m3_t: 'Data Explorer & User RBAC',
      m3_s: 'Browse collections, Extended JSON filters, inline edits & DB roles',
      m4_t: 'Backup, Restore & Cron Schedules',
      m4_s: 'Full oplog dumps, browse archives, checksum restore & cluster sync',
      m5_t: 'Ubuntu/MongoDB Upgrades & Diagnostics',
      m5_s: 'FCV checks, upgrade plans, live APT progress & job history',
      sec_vps_title: 'Complete Linux VPS operations hub for Developers & DevOps',
      sec_vps_desc: 'Control your entire Ubuntu/Linux server fleet from the browser: live metrics, Nginx & auto-SSL, 19+ framework deploys, Docker & VPS migration, dual-layer Firewall, dual-pane SFTP, and split SSH terminal.',
      v1_t: 'VPS Health, SSH Accounts & Hostname',
      v1_s: 'CPU Load 1/5/15m, RAM, Disk, Hostname sync & Linux user setup',
      v2_t: 'Nginx, Domains & Auto-SSL',
      v2_s: 'HTTP/HTTPS routes, Certbot HTTP-01, Cloudflare DNS-01 & cross-VPS copy',
      v3_t: 'Deploy & Web Apps (19+ Frameworks)',
      v3_s: 'Git Clone, 20MB chunk uploads, auto-detect stacks & import running apps',
      v4_t: 'Docker, Compose & VPS Migration',
      v4_s: 'Pack PM2 + Docker + Nginx/SSL + MongoDB into one .tar.gz migration bundle',
      v5_t: 'Multi-VPS Split SSH Terminal + Broadcast',
      v5_s: 'xterm.js Truecolor, btop/htop, drag-split panes & broadcast commands',
      v6_t: 'Dual-Pane SFTP (Termius-style)',
      v6_s: 'Direct VPS-to-VPS transfers, chmod matrix, inline editor & transfer queue',
      v7_t: 'Software Center, Dual Firewall & Git Keys',
      v7_s: '10 multi-VPS kits, UFW + Oracle Cloud NSG, Git SSH keys & aliases',
      sec_gallery_tag: 'REAL SCREENSHOTS',
      sec_gallery_title: 'Explore real interfaces across MongoDB & ZM VPS',
      sec_gallery_desc: 'Every screenshot is captured directly from the live platform — click any image to inspect full screen.',
      flt_all: 'All (12)',
      flt_ops: 'Terminal & SFTP',
      flt_auth: 'Security & RBAC',
      g1: 'Replica Set Topology & Overview',
      g2: 'Linux VPS Health & Resources',
      g3: 'Split-pane SSH Terminal & Broadcast',
      g4: 'Dual-pane SFTP between 2 VPS',
      g5: 'Deploy & Web Apps (19+ Frameworks)',
      g6: 'Nginx Domains & Auto-SSL Renewal',
      g7: 'Collection & Document Data Explorer',
      g8: 'Backup, Restore & Scheduled Cron',
      g9: 'Ubuntu LTS & MongoDB Upgrades',
      g10: 'Docker, Compose & VPS Migration',
      g11: 'Software Center & Multi-VPS Kits',
      g12: 'Multi-user RBAC & Workspaces',
      sec_arch_tag: 'SECURITY & DEPLOYMENT',
      sec_arch_title: 'Security engineered from the core',
      sec_arch_desc: '100% self-hosted on your own infrastructure. Zero third-party telemetry, with multi-layer protection on every request.',
      sec_1: 'XSS/CSRF-hardened sessions with 30-minute idle timeout and brute-force rate limiting.',
      sec_2: 'MongoDB credentials, SSH passwords, PEM keys, OCI private keys, and Cloudflare tokens are Fernet-encrypted.',
      sec_3: 'Strict Content-Security-Policy, HTTPS origin locking for public domains, and PIN/Recovery Code reset.',
      quick_title: 'Up and running in 30 seconds',
      btn_copy: 'Copy',
      quick_foot: 'Supports macOS, Ubuntu/Linux, Python 3.10+, PM2, systemd, Nginx & Caddy HTTPS.',
      cta_tag: 'READY TO LAUNCH',
      cta_title: 'Take full command of your MongoDB clusters & VPS fleet today',
      cta_desc: 'Sign in to your workspace or create a new account to start managing everything from one place.',
      btn_login_now: 'Sign in now',
      btn_register: 'Create account',
    },
  };

  const HERO_TABS = {
    mongo: {
      img: '/landing-page/previews/mongodb-manager/guide-overview.webp',
      url: 'https://manager.domain/ — MongoDB Replica Set Topology',
      caption: {
        vi: 'MongoDB Manager — Tổng quan cụm Replica Set, Primary & Secondary',
        en: 'MongoDB Manager — Replica Set Topology, Primary & Secondary overview',
      },
    },
    vps: {
      img: '/landing-page/previews/vps-manager/server-health.webp',
      url: 'https://manager.domain/vps/ — ZM VPS Manager Health & Operations',
      caption: {
        vi: 'ZM VPS Manager — Tổng quan tài nguyên CPU, RAM, Disk & chứng chỉ SSL',
        en: 'ZM VPS Manager — Live CPU, RAM, Disk & SSL certificate health',
      },
    },
  };

  const SPOTLIGHTS = {
    mongo: {
      topo: {
        title: { vi: 'Sơ đồ Topology & Điều phối Replica Set trực quan', en: 'Visual Replica Set Topology & Election Control' },
        desc: {
          vi: 'Theo dõi vai trò Primary, Secondary, Arbiter và độ trễ đồng bộ theo thời gian thực. Đổi nhãn hiển thị cho từng VPS, thực hiện Step-down Primary an toàn sau khi kiểm tra quorum, cấu hình Votes, Priority, Hidden và Write Concern mặc định.',
          en: 'Monitor Primary, Secondary, Arbiter roles and replication lag in real time. Rename display labels per VPS, safely step down Primary after quorum checks, and tune Votes, Priority, Hidden, and default Write Concern.',
        },
        bullets: {
          vi: [
            'Kiểm tra quorum & đồng bộ trước khi chuyển đổi Primary',
            'Hỗ trợ chuyển đổi vai trò Secondary ↔ Arbiter an toàn',
            'Bấm trực tiếp node trên sơ đồ để mở quản trị VPS qua SSH',
          ],
          en: [
            'Automatic quorum & sync verification before Primary handoff',
            'Safe Secondary ↔ Arbiter role transitions with clean data paths',
            'Click any topology node to jump straight to its VPS SSH controls',
          ],
        },
        shots: [
          { label: { vi: 'Tổng quan Topology', en: 'Topology Overview' }, src: '/landing-page/previews/mongodb-manager/guide-overview.webp' },
          { label: { vi: 'Thành viên Replica Set', en: 'Replica Members' }, src: '/landing-page/previews/mongodb-manager/guide-replica.webp' },
        ],
      },
      bootstrap: {
        title: { vi: 'Từ VPS trắng đến Cụm Replica Set hoàn chỉnh', en: 'From Bare VPS to Production Replica Set' },
        desc: {
          vi: 'Kết nối cụm có sẵn hoặc cài mới MongoDB trên VPS trắng qua SSH. Tự động tạo keyfile 0400, đồng bộ keyfile sang node mới, xử lý an toàn standalone trống đang giữ cổng và quản trị dịch vụ systemd / journal log cho từng máy.',
          en: 'Attach existing clusters or bootstrap MongoDB on fresh Ubuntu VPS over SSH. Generates and distributes 0400 keyfiles automatically, handles idle standalone listeners safely, and exposes systemd controls + journal logs.',
        },
        bullets: {
          vi: [
            'Cài đặt nhánh MongoDB, tạo tài khoản admin & khởi tạo Replica Set',
            'Thêm Secondary/Arbiter qua SSH hoặc endpoint MongoDB sẵn có',
            'Quản lý hồ sơ SSH gắn theo máy — giữ nguyên kể cả khi đổi Primary',
          ],
          en: [
            'Install MongoDB series, create admin user & initiate Replica Set',
            'Add Secondary or Arbiter via SSH preparation or existing endpoint',
            'Per-machine SSH profiles persist seamlessly across Primary elections',
          ],
        },
        shots: [
          { label: { vi: 'Các cụm MongoDB', en: 'MongoDB Clusters' }, src: '/landing-page/previews/mongodb-manager/guide-clusters.webp' },
          { label: { vi: 'Quản lý Máy chủ', en: 'Server Fleet' }, src: '/landing-page/previews/mongodb-manager/guide-machines.webp' },
        ],
      },
      data: {
        title: { vi: 'Trình duyệt Dữ liệu trực quan & Phân quyền User RBAC', en: 'Interactive Data Explorer & Database RBAC' },
        desc: {
          vi: 'Duyệt database, collection, index ở chế độ Bảng gọn hoặc Chi tiết lồng nhau. Lọc nhanh bằng Extended JSON (ObjectId), sửa document trực tiếp hoặc dạng JSON. Quản lý tài khoản theo đúng authSource và lưu mật khẩu mã hóa.',
          en: 'Inspect databases, collections, and indexes in Compact Table or Nested Detail views. Filter with Extended JSON (ObjectId), edit documents inline or as raw JSON, and manage users per authSource with encrypted password storage.',
        },
        bullets: {
          vi: [
            'Xem Bảng gọn so sánh nhiều dòng hoặc Chi tiết JSON lồng nhau',
            'Lọc dữ liệu linh hoạt theo đường dẫn trường & Extended JSON',
            'Tạo, đổi mật khẩu, lưu mã hóa & thu hồi quyền User theo authSource',
          ],
          en: [
            'Compact table comparison and expandable nested document detail views',
            'Field-path and Extended JSON filtering with pagination',
            'Create, rotate, encrypt-store, and revoke DB users per authSource',
          ],
        },
        shots: [
          { label: { vi: 'Trình duyệt Dữ liệu', en: 'Data Explorer' }, src: '/landing-page/previews/mongodb-manager/guide-data.webp' },
          { label: { vi: 'User & Phân quyền', en: 'Users & Roles' }, src: '/landing-page/previews/mongodb-manager/guide-users.webp' },
        ],
      },
      backup: {
        title: { vi: 'Backup, Restore có kiểm chứng & Lập lịch tự động', en: 'Verified Backup, Restore & Automated Cron' },
        desc: {
          vi: 'Sao lưu toàn Replica Set kèm oplog, tất cả database hoặc từng collection riêng lẻ. Duyệt trực tiếp dữ liệu ngay bên trong archive trước khi khôi phục, kiểm tra checksum và lập lịch cron định kỳ hoặc Đồng bộ ngay sang cụm độc lập.',
          en: 'Back up full replica sets with oplog, all app databases, or individual collections. Browse collections inside archives before restoring, verify checksums, and schedule cron jobs or one-click cluster sync.',
        },
        bullets: {
          vi: [
            'Tách biệt linh hoạt máy lưu archive và cụm đích nhận restore',
            'Duyệt collection ngay trong file backup & theo dõi lịch sử restore',
            'Lịch cron chạy nền ổn định ngay cả khi đóng trình duyệt',
          ],
          en: [
            'Decoupled backup storage host and restore target cluster/standalone',
            'Inspect archive collections directly & track restore audit history',
            'Background cron schedules keep running even when browser tabs close',
          ],
        },
        shots: [
          { label: { vi: 'Backup & Restore', en: 'Backup & Restore' }, src: '/landing-page/previews/mongodb-manager/guide-backup.webp' },
          { label: { vi: 'Cấu hình Workspace', en: 'Workspace Config' }, src: '/landing-page/previews/mongodb-manager/guide-settings.webp' },
        ],
      },
      upgrade: {
        title: { vi: 'Nâng cấp Ubuntu LTS / MongoDB & Chẩn đoán sự cố', en: 'Ubuntu LTS / MongoDB Upgrades & Diagnostics' },
        desc: {
          vi: 'Kiểm tra tự động tương thích giữa nhánh Ubuntu LTS và MongoDB, đối chiếu FCV và sức khỏe cụm trước khi lập kế hoạch nâng cấp. Theo dõi tiến độ APT/dpkg, tự reconnect SSH khi VPS reboot và chẩn đoán nhanh lỗi kết nối, keyfile hay dịch vụ.',
          en: 'Automatically verify Ubuntu LTS and MongoDB branch compatibility, FCV, and cluster health before upgrading. Track live APT/dpkg progress, SSH reconnects across reboots, and run symptom-based diagnostics.',
        },
        bullets: {
          vi: [
            'Xem trước kế hoạch nâng riêng Ubuntu, nâng MongoDB hoặc nâng cả hai',
            'Tự nhận diện phiên bản binary kể cả khi dịch vụ mongod đang dừng',
            'Chẩn đoán kết nối, môi trường VPS, systemd journal & lịch sử tác vụ',
          ],
          en: [
            'Preview plans for Ubuntu-only, MongoDB-only, or combined upgrades',
            'Detects installed binary versions even when mongod is stopped/masked',
            'Built-in connection, OS environment, journal diagnostics & job logs',
          ],
        },
        shots: [
          { label: { vi: 'Phiên bản & Nâng cấp', en: 'Version & Upgrades' }, src: '/landing-page/previews/mongodb-manager/guide-upgrade.webp' },
          { label: { vi: 'Chẩn đoán hệ thống', en: 'Diagnostics' }, src: '/landing-page/previews/mongodb-manager/guide-diagnostics.webp' },
          { label: { vi: 'Lịch sử tác vụ', en: 'Job History' }, src: '/landing-page/previews/mongodb-manager/guide-jobs.webp' },
        ],
      },
    },
    vps: {
      health: {
        title: { vi: 'Giám sát tài nguyên VPS, Tài khoản SSH & Đổi Hostname', en: 'VPS Resource Health, SSH Accounts & Hostname' },
        desc: {
          vi: 'Theo dõi tải CPU 1/5/15 phút, RAM, phân vùng gốc, kernel, uptime và hạn chứng chỉ SSL ngay trên một màn hình. Đổi hostname đồng bộ hostnamectl + /etc/hosts + cloud-init và quản lý mật khẩu/SSH key an toàn.',
          en: 'Monitor 1/5/15m CPU load, RAM, root disk, kernel, uptime, and SSL expiry in one view. Rename hostnames cleanly via hostnamectl + /etc/hosts + cloud-init and manage Linux passwords and SSH keys.',
        },
        bullets: {
          vi: [
            'Hỗ trợ thêm VPS chỉ có SSH key (ubuntu, opc) và đối chiếu fingerprint',
            'Ghi vết đầy đủ lịch sử đổi hostname & thao tác quản trị',
            'Xem nhanh 5 tác vụ gần nhất và phần mềm đã cài trên máy',
          ],
          en: [
            'Onboard key-only VPS images (ubuntu, opc) with fingerprint verification',
            'Full audit history for hostname changes and admin actions',
            'Quick view of recent jobs and detected software versions',
          ],
        },
        shots: [
          { label: { vi: 'Tổng quan tài nguyên', en: 'Server Health' }, src: '/landing-page/previews/vps-manager/server-health.webp' },
          { label: { vi: 'Tài khoản & SSH', en: 'Accounts & SSH' }, src: '/landing-page/previews/vps-manager/account-ssh.webp' },
          { label: { vi: 'Đổi Hostname', en: 'Hostname Rename' }, src: '/landing-page/previews/vps-manager/hostname-confirm.webp' },
        ],
      },
      nginx: {
        title: { vi: 'Nginx, Tên miền & Tự gia hạn SSL Cloudflare DNS-01', en: 'Nginx Domains & Automated Cloudflare DNS-01 SSL' },
        desc: {
          vi: 'Quản lý toàn bộ tuyến HTTP/HTTPS của từng file cấu hình trên một dòng gọn gàng. Hỗ trợ Node.js, SPA, Web tĩnh, PHP-FPM, WebSocket, SSE, gRPC; xem diff & rollback cấu hình; cấp và tự gia hạn SSL Certbot HTTP-01 / Cloudflare DNS-01 giãn cách ngẫu nhiên.',
          en: 'Manage HTTP redirects and HTTPS reverse-proxy routes per config file in one clean row. Supports Node.js, SPA, Static, PHP-FPM, WebSocket, SSE, and gRPC with config diff/rollback and staggered auto-renewing SSL.',
        },
        bullets: {
          vi: [
            'Đẩy API Token Cloudflare DNS-01 mã hóa đồng loạt nhiều VPS',
            'Copy website giữa các VPS kèm tự tạo hồ sơ tự gia hạn Certbot mới',
            'Tự động cài Nginx & mở port 80/443 trên UFW + Oracle Cloud',
          ],
          en: [
            'Push encrypted Cloudflare DNS-01 tokens across multiple VPS at once',
            'Copy sites between VPS with automatic Certbot renewal provisioning',
            'Auto-install Nginx and open ports 80/443 on UFW + Oracle Cloud',
          ],
        },
        shots: [
          { label: { vi: 'Quản lý tên miền', en: 'Domain Actions' }, src: '/landing-page/previews/vps-manager/nginx-direct-actions.webp' },
          { label: { vi: 'Gia hạn & Tự động SSL', en: 'SSL Renewal' }, src: '/landing-page/previews/vps-manager/nginx-renew.webp' },
        ],
      },
      deploy: {
        title: { vi: 'Deploy & Web Apps — Tự nhận diện 19+ Frameworks', en: 'Deploy & Web Apps — 19+ Auto-Detected Stacks' },
        desc: {
          vi: 'Triển khai từ Git Clone/Pull (SSH alias/PAT), upload file nén chia chunk 20MB vượt giới hạn Cloudflare hoặc chọn nguyên thư mục từ máy tính. Tự nhận diện Next.js, Nuxt, NestJS, Vite, Docker, Rust, Java, .NET, Python, Go, PHP… và tự quét nhận quản lý app đang chạy tay.',
          en: 'Deploy via Git Clone/Pull (SSH alias/PAT), 20MB chunked archive uploads bypassing Cloudflare limits, or local folder uploads. Auto-detects Next.js, Nuxt, NestJS, Vite, Docker, Rust, Java, .NET, Python, Go, PHP and imports existing running apps.',
        },
        bullets: {
          vi: [
            'Khởi chạy linh hoạt qua PM2, Systemd, Docker/Compose hoặc Nginx',
            'Chỉnh sửa .env mã hóa, tự cài công cụ thiếu & tự gắn tên miền Nginx',
            'Tự phát hiện repo .git, branch, commit trong thư mục có sẵn trên VPS',
          ],
          en: [
            'Flexible runtimes: PM2, Systemd service, Docker/Compose, or Nginx',
            'Encrypted .env editor, missing-tool auto-install & instant Nginx binding',
            'Detects existing .git repos, branches, and commits right on the VPS',
          ],
        },
        shots: [
          { label: { vi: 'Danh sách Web Apps', en: 'Web Apps Overview' }, src: '/landing-page/previews/vps-manager/deploy-apps.webp' },
          { label: { vi: 'Popup Deploy Project', en: 'Deploy Modal' }, src: '/landing-page/previews/vps-manager/deploy-modal.webp' },
        ],
      },
      docker: {
        title: { vi: 'Docker, Compose & Đóng gói Di chuyển toàn bộ VPS', en: 'Docker, Compose & One-Click VPS Stack Migration' },
        desc: {
          vi: 'Quản lý container (Start/Stop/Restart, 200 dòng log) và triển khai Docker Compose YAML có xem trước service/image. Đặc biệt: quét PM2, Docker Compose, Nginx + SSL và mongodump để đóng gói thành 1 file .tar.gz duy nhất và dựng lại trọn vẹn trên bất kỳ VPS mới nào.',
          en: 'Manage containers (Start/Stop/Restart, 200-line logs) and preview Compose YAML stacks before deploying. Pack PM2 apps, Docker Compose, Nginx + SSL, and MongoDB dumps into a single .tar.gz bundle to migrate onto any new VPS.',
        },
        bullets: {
          vi: [
            'Quét tự động toàn bộ PM2, Docker, Nginx/SSL và dữ liệu MongoDB',
            'Tự cài phần mềm còn thiếu và khôi phục ứng dụng trên VPS đích',
            'Kiểm tra hợp lệ Compose YAML trước khi xác nhận triển khai',
          ],
          en: [
            'Auto-discovers PM2, Docker Compose, Nginx/SSL & MongoDB databases',
            'Installs missing dependencies and restores the full stack on target VPS',
            'Validates Compose YAML & previews services/images before apply',
          ],
        },
        shots: [
          { label: { vi: 'Docker & Container', en: 'Docker Containers' }, src: '/landing-page/previews/vps-manager/docker-containers.webp' },
        ],
      },
      terminal: {
        title: { vi: 'SSH Terminal Đa Khung (Split-pane + Broadcast)', en: 'Multi-VPS Split-Pane SSH Terminal + Broadcast' },
        desc: {
          vi: 'Phiên SSH tương tác ngay trên trình duyệt bằng xterm.js + WebSocket PTY hỗ trợ truecolor, ký tự box-drawing (btop, htop) và giải mã UTF-8 theo luồng. Chia khung nhiều VPS trong cùng tab, kéo thả đổi vị trí và bật Broadcast để gõ lệnh đồng loạt.',
          en: 'Interactive browser SSH via xterm.js + WebSocket PTY with truecolor, box-drawing (btop/htop), and streaming UTF-8. Split multiple VPS panes in one tab, drag to rearrange, maximize panes, and enable Broadcast mode.',
        },
        bullets: {
          vi: [
            'Hỗ trợ chia khung linh hoạt, kéo thanh chia kích thước & phóng to khung',
            'Chế độ Broadcast gửi lệnh đồng thời tới nhiều VPS cùng lúc',
            'Nút mở nhanh SFTP ngay trên thanh tiêu đề từng khung SSH',
          ],
          en: [
            'Flexible split-pane layout, resizable dividers & instant pane zoom',
            'Broadcast mode executes commands simultaneously across selected VPS',
            'One-click SFTP shortcut built into every SSH pane header',
          ],
        },
        shots: [
          { label: { vi: 'Nhiều VPS + Broadcast', en: 'Multi-VPS + Broadcast' }, src: '/landing-page/previews/vps-manager/ssh-terminal-multi.webp' },
          { label: { vi: 'Truecolor chạy btop', en: 'Truecolor btop' }, src: '/landing-page/previews/vps-manager/ssh-terminal-btop.webp' },
        ],
      },
      sftp: {
        title: { vi: 'SFTP 2 Khung Song Song (Phong cách Termius)', en: 'Dual-Pane SFTP File Manager (Termius-Style)' },
        desc: {
          vi: 'Mỗi khung kết nối độc lập tới bất kỳ VPS nào trong workspace để chép hoặc di chuyển file trực tiếp giữa 2 VPS. Kéo-thả upload/download (tự nén .tar.gz cho thư mục), phân quyền chmod rwx/octal, sửa file text trực tiếp và theo dõi hàng đợi truyền file.',
          en: 'Connect each pane independently to any VPS in your workspace to copy/move files directly between servers. Drag-and-drop upload/download (.tar.gz for folders), rwx/octal chmod matrix, inline text editor, and live transfer queue.',
        },
        bullets: {
          vi: [
            'Truyền file trực tiếp giữa 2 VPS khác nhau không cần tải về máy cá nhân',
            'Tạo file/thư mục, đổi tên, chỉnh chmod và sửa file cấu hình trực tiếp',
            'Hỗ trợ nhiều tab SFTP song song & hủy tác vụ truyền đang chạy',
          ],
          en: [
            'Direct VPS-to-VPS file transfers without round-tripping through your PC',
            'Create files/folders, rename, chmod matrix & inline config editing',
            'Multiple parallel SFTP tabs with live progress & cancellable queue',
          ],
        },
        shots: [
          { label: { vi: 'SFTP 2 khung song song', en: 'Dual-Pane SFTP' }, src: '/landing-page/previews/vps-manager/sftp-dual-pane.webp' },
        ],
      },
      infra: {
        title: { vi: 'Software Center, Firewall 2 Lớp (UFW + OCI) & Git SSH Key', en: 'Software Center, Dual Firewall (UFW + OCI) & Git Keys' },
        desc: {
          vi: 'Cài đặt đồng loạt 10 bộ phần mềm chọn sẵn trên nhiều VPS, quản lý dịch vụ systemd & kho gói APT/RPM. Hợp nhất tường lửa UFW/iptables và Oracle Cloud Security List/NSG (tự mở port khi deploy) cùng quản lý Git SSH Key ED25519/RSA & Alias.',
          en: 'Batch-install 10 curated software kits across multiple VPS, manage systemd services & APT/RPM packages. Unify UFW/iptables with Oracle Cloud Security Lists/NSGs (auto-opening deploy ports) and manage Git SSH keys & aliases.',
        },
        bullets: {
          vi: [
            'Cảnh báo ngay khi port UFW đã mở nhưng Oracle Cloud vẫn đang chặn',
            'Không bao giờ cho phép đóng nhầm port SSH, hỗ trợ dải port & CIDR',
            'Tạo nhanh SSH key ED25519/RSA 4096-bit & cấu hình Git host alias',
          ],
          en: [
            'Instant alerts when UFW allows a port that Oracle Cloud still blocks',
            'Built-in SSH port lockout protection, port ranges & Source CIDR rules',
            'Generate ED25519/RSA-4096 keys and multi-account Git SSH aliases',
          ],
        },
        shots: [
          { label: { vi: 'Software Center', en: 'Software Center' }, src: '/landing-page/previews/vps-manager/software-my-kits.webp' },
          { label: { vi: 'Git & SSH Key', en: 'Git & SSH Keys' }, src: '/landing-page/previews/vps-manager/git-ssh-keys.webp' },
          { label: { vi: 'Triển khai đa VPS', en: 'Multi-VPS Targets' }, src: '/landing-page/previews/vps-manager/multi-targets.webp' },
        ],
      },
    },
  };

  // Preserve default Vietnamese texts for toggling back
  const viDefaults = new Map();
  $$('[data-i18n]').forEach((el) => viDefaults.set(el, el.textContent));
  $$('[data-i18n-html]').forEach((el) => viDefaults.set(el, el.innerHTML));

  const activeState = {
    hero: 'mongo',
    mongo: { key: 'topo', shotIndex: 0 },
    vps: { key: 'health', shotIndex: 0 },
  };

  function localizedPreviewSrc(src) {
    if (!src) return src;
    const base = src.replace(/\?v=\d+$/i, '').replace(/-en(?=\.webp(?:[?#]|$))/i, '');
    return lang === 'en'
      ? base.replace(/\.webp(?=[?#]|$)/i, '-en.webp?v=2')
      : base.replace(/\.webp(?=[?#]|$)/i, '.webp?v=2');
  }

  function applyLanguage() {
    document.documentElement.lang = lang;
    const toggle = $('#lang-toggle');
    if (toggle) toggle.textContent = lang === 'vi' ? 'EN' : 'VI';

    $$('[data-i18n]').forEach((el) => {
      const k = el.dataset.i18n;
      el.textContent = lang === 'en' && I18N.en[k] ? I18N.en[k] : viDefaults.get(el);
    });
    $$('[data-i18n-html]').forEach((el) => {
      const k = el.dataset.i18nHtml;
      el.innerHTML = lang === 'en' && I18N.en[k] ? I18N.en[k] : viDefaults.get(el);
    });
    $$('img[src*="previews/"]').forEach((img) => {
      const next = localizedPreviewSrc(img.getAttribute('src'));
      if (next && img.getAttribute('src') !== next) img.setAttribute('src', next);
    });
    $$('[data-lightbox*="previews/"]').forEach((el) => {
      const next = localizedPreviewSrc(el.getAttribute('data-lightbox'));
      if (next && el.getAttribute('data-lightbox') !== next) el.setAttribute('data-lightbox', next);
    });

    renderHero(activeState.hero);
    renderSpotlight('mongo', activeState.mongo.key, activeState.mongo.shotIndex);
    renderSpotlight('vps', activeState.vps.key, activeState.vps.shotIndex);
  }

  function renderHero(tabKey) {
    activeState.hero = tabKey;
    const data = HERO_TABS[tabKey];
    const img = $('#hero-img');
    const url = $('#hero-url');
    const frame = $('#hero-browser');
    if (img) {
      img.src = localizedPreviewSrc(data.img);
      img.alt = data.caption[lang];
    }
    if (url) url.textContent = data.url;
    if (frame) frame.classList.toggle('is-vps', tabKey === 'vps');
    $$('[data-hero-tab]').forEach((btn) => {
      const on = btn.dataset.heroTab === tabKey;
      btn.classList.toggle('active', on);
      btn.setAttribute('aria-selected', String(on));
    });
  }

  function renderSpotlight(group, key, shotIndex = 0) {
    const item = SPOTLIGHTS[group][key];
    if (!item) return;
    activeState[group] = { key, shotIndex };

    const container = $(`[data-spotlight="${group}"]`);
    if (container) {
      $$('.spot-tab', container).forEach((btn) => {
        const on = btn.dataset.spotKey === key;
        btn.classList.toggle('active', on);
        btn.setAttribute('aria-selected', String(on));
      });
    }

    const shot = item.shots[shotIndex] || item.shots[0];
    const img = $(`#${group}-stage-img`);
    if (img) {
      img.src = localizedPreviewSrc(shot.src);
      img.alt = `${item.title[lang]} — ${shot.label[lang]}`;
    }

    const titleEl = $(`#${group}-stage-title`);
    const descEl = $(`#${group}-stage-desc`);
    const listEl = $(`#${group}-stage-list`);
    if (titleEl) titleEl.textContent = item.title[lang];
    if (descEl) descEl.textContent = item.desc[lang];
    if (listEl) {
      listEl.innerHTML = item.bullets[lang].map((b) => `<li>${b}</li>`).join('');
    }

    const thumbs = $(`#${group}-thumbs`);
    if (thumbs) {
      if (item.shots.length > 1) {
        thumbs.hidden = false;
        thumbs.innerHTML = item.shots
          .map(
            (s, i) =>
              `<button type="button" class="stage-thumb${i === shotIndex ? ' active' : ''}" data-thumb-group="${group}" data-thumb-idx="${i}">${s.label[lang]}</button>`
          )
          .join('');
      } else {
        thumbs.hidden = true;
        thumbs.innerHTML = '';
      }
    }
  }

  // Lightbox (Native <dialog>)
  const lightbox = $('#lightbox');
  const lbImg = $('#lb-img');
  const lbCaption = $('#lb-caption');
  const lbCounter = $('#lb-counter');
  let lbItems = [];
  let lbIndex = 0;

  function openLightbox(items, startIndex = 0) {
    if (!lightbox || !items.length) return;
    lbItems = items;
    lbIndex = Math.max(0, Math.min(startIndex, items.length - 1));
    updateLightbox();
    if (!lightbox.open) lightbox.showModal();
  }

  function updateLightbox() {
    const cur = lbItems[lbIndex];
    if (!cur) return;
    lbImg.src = cur.src;
    lbImg.alt = cur.caption || '';
    lbCaption.textContent = cur.caption || '';
    lbCounter.textContent = `${lbIndex + 1} / ${lbItems.length}`;
    const multi = lbItems.length > 1;
    $('#lb-prev').hidden = !multi;
    $('#lb-next').hidden = !multi;
  }

  function stepLightbox(delta) {
    if (lbItems.length < 2) return;
    lbIndex = (lbIndex + delta + lbItems.length) % lbItems.length;
    updateLightbox();
  }

  // Wire Auth-aware links & session detection
  const isStaticPages = /\.github\.io$/i.test(location.hostname) || location.protocol === 'file:';
  const authOrigin = isStaticPages ? 'https://vm.zivofly.com' : '';

  function buildLoginHref(mode = '') {
    const qs = new URLSearchParams();
    if (nextParam) qs.set('next', nextParam);
    if (mode === 'register') qs.set('mode', 'register');
    const str = qs.toString();
    return authOrigin + (str ? `/login?${str}` : '/login');
  }

  function syncAuthLinks() {
    $$('[data-auth-link="login"]').forEach((a) => (a.href = buildLoginHref()));
    $$('[data-auth-link="register"]').forEach((a) => (a.href = buildLoginHref('register')));
  }

  async function detectAuthState() {
    if (isStaticPages) return;
    try {
      const res = await fetch('/api/auth/status', {
        headers: { 'X-MongoDB-Manager': '1' },
        cache: 'no-store',
      });
      if (!res.ok) return;
      const auth = await res.json();
      if (auth.authenticated) {
        const navGroup = $('#nav-auth-actions');
        const mobileGroup = $('#mobile-auth-actions');
        const heroGroup = $('#hero-auth-actions');
        const footerGroup = $('#footer-auth-actions');
        const mongoLabel = lang === 'en' ? 'Open MongoDB →' : 'Vào MongoDB →';
        const vpsLabel = lang === 'en' ? 'Open VPS →' : 'Vào ZM VPS →';
        const safeUser = String(auth.username || 'User').replace(/[<>&"]/g, '');

        if (navGroup) {
          navGroup.innerHTML = `<span class="user-pill">● ${safeUser}</span><a href="/mongodb/" class="btn btn-primary">${mongoLabel}</a><a href="/vps/" class="btn btn-ghost">${vpsLabel}</a>`;
        }
        if (mobileGroup) {
          mobileGroup.innerHTML = `<a href="/mongodb/" class="btn btn-primary">${mongoLabel}</a><a href="/vps/" class="btn btn-ghost">${vpsLabel}</a>`;
        }
        if (heroGroup) {
          heroGroup.innerHTML = `<a href="/mongodb/" class="btn btn-primary btn-lg">${mongoLabel}</a><a href="/vps/" class="btn btn-glass btn-lg">${vpsLabel}</a>`;
        }
        if (footerGroup) {
          footerGroup.innerHTML = `<a href="/mongodb/" class="btn btn-primary btn-lg">${mongoLabel}</a><a href="/vps/" class="btn btn-glass btn-lg">${vpsLabel}</a>`;
        }
      } else if (auth.enabled && auth.allow_registration === false) {
        $$('[data-auth-link="register"]').forEach((a) => {
          a.href = buildLoginHref();
          a.textContent = lang === 'en' ? 'Sign in' : 'Đăng nhập';
        });
      }
    } catch {
      // Offline or preview fallback: default /login links work
    }
  }

  // Event delegation
  document.addEventListener('click', async (e) => {
    const heroBtn = e.target.closest('[data-hero-tab]');
    if (heroBtn) {
      renderHero(heroBtn.dataset.heroTab);
      return;
    }

    const spotBtn = e.target.closest('.spot-tab');
    if (spotBtn) {
      const group = spotBtn.closest('[data-spotlight]')?.dataset.spotlight;
      if (group) renderSpotlight(group, spotBtn.dataset.spotKey, 0);
      return;
    }

    const thumbBtn = e.target.closest('[data-thumb-group]');
    if (thumbBtn) {
      const g = thumbBtn.dataset.thumbGroup;
      renderSpotlight(g, activeState[g].key, Number(thumbBtn.dataset.thumbIdx));
      return;
    }

    if (e.target.closest('#hero-zoom') || e.target.closest('.browser-viewport')) {
      const cur = HERO_TABS[activeState.hero];
      const otherKey = activeState.hero === 'mongo' ? 'vps' : 'mongo';
      const other = HERO_TABS[otherKey];
      openLightbox(
        [
          { src: localizedPreviewSrc(cur.img), caption: cur.caption[lang] },
          { src: localizedPreviewSrc(other.img), caption: other.caption[lang] },
        ],
        0
      );
      return;
    }

    const stageZoom = e.target.closest('[data-stage-zoom]') || e.target.closest('.stage-visual');
    if (stageZoom) {
      const group = stageZoom.dataset.stageZoom || stageZoom.closest('[data-spotlight]')?.dataset.spotlight;
      if (group) {
        const st = activeState[group];
        const item = SPOTLIGHTS[group][st.key];
        openLightbox(
          item.shots.map((s) => ({ src: localizedPreviewSrc(s.src), caption: `${item.title[lang]} — ${s.label[lang]}` })),
          st.shotIndex
        );
      }
      return;
    }

    const lbTrigger = e.target.closest('[data-lightbox]');
    if (lbTrigger) {
      const inGallery = lbTrigger.closest('#gallery-grid');
      if (inGallery) {
        const visibleTriggers = $$('.gallery-card:not([hidden]) [data-lightbox]');
        const items = visibleTriggers.map((btn) => ({
          src: btn.dataset.lightbox,
          caption: btn.dataset.caption || '',
        }));
        openLightbox(items, visibleTriggers.indexOf(lbTrigger));
      } else {
        openLightbox([{ src: lbTrigger.dataset.lightbox, caption: lbTrigger.dataset.caption || '' }], 0);
      }
      return;
    }

    const filterBtn = e.target.closest('[data-filter]');
    if (filterBtn) {
      const cat = filterBtn.dataset.filter;
      $$('[data-filter]').forEach((b) => b.classList.toggle('active', b === filterBtn));
      $$('.gallery-card').forEach((card) => {
        card.hidden = cat !== 'all' && card.dataset.cat !== cat;
      });
      return;
    }

    if (e.target.closest('#theme-toggle')) {
      applyTheme(theme === 'dark' ? 'light' : 'dark', true);
      return;
    }

    if (e.target.closest('#scroll-top')) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }

    if (e.target.closest('#lang-toggle')) {
      lang = lang === 'vi' ? 'en' : 'vi';
      localStorage.setItem('mongo-manager-language', lang);
      applyLanguage();
      applyTheme(theme);
      zoomApi.refreshLabels();
      detectAuthState();
      return;
    }

    if (e.target.closest('#mobile-toggle')) {
      const drawer = $('#mobile-drawer');
      const btn = $('#mobile-toggle');
      const open = drawer.hidden;
      drawer.hidden = !open;
      btn.setAttribute('aria-expanded', String(open));
      return;
    }

    if (e.target.closest('#mobile-drawer a')) {
      $('#mobile-drawer').hidden = true;
      $('#mobile-toggle').setAttribute('aria-expanded', 'false');
      return;
    }

    if (e.target.closest('#copy-quickstart')) {
      const btn = $('#copy-quickstart');
      const code = $('#quickstart-code')?.textContent || '';
      try {
        await navigator.clipboard.writeText(code);
        btn.textContent = lang === 'en' ? 'Copied ✓' : 'Đã sao chép ✓';
        setTimeout(() => {
          btn.textContent = lang === 'en' ? 'Copy' : 'Sao chép';
        }, 1800);
      } catch {
        btn.textContent = lang === 'en' ? 'Press ⌘C / Ctrl+C' : 'Nhấn ⌘C / Ctrl+C';
      }
      return;
    }

    if (e.target.closest('#lb-close')) {
      lightbox.close();
      return;
    }
    if (e.target.closest('#lb-prev')) {
      stepLightbox(-1);
      return;
    }
    if (e.target.closest('#lb-next')) {
      stepLightbox(1);
      return;
    }
    if (e.target === lightbox) {
      lightbox.close();
    }
  });

  document.addEventListener('keydown', (e) => {
    if (!lightbox?.open) return;
    if (e.key === 'ArrowLeft') stepLightbox(-1);
    else if (e.key === 'ArrowRight') stepLightbox(1);
  });

  // Scroll Reveal Observer
  if ('IntersectionObserver' in window) {
    const io = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add('in');
            io.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.08, rootMargin: '0px 0px -30px 0px' }
    );
    $$('.reveal').forEach((el) => io.observe(el));
  } else {
    $$('.reveal').forEach((el) => el.classList.add('in'));
  }

  window.addEventListener('scroll', updateScrollTopVisibility, { passive: true });

  // Boot
  zoomApi.init();
  applyTheme(theme);
  updateScrollTopVisibility();
  syncAuthLinks();
  applyLanguage();
  zoomApi.refreshLabels();
  detectAuthState();
})();
