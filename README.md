# ZM Manager — MongoDB & Linux VPS Control Plane

[![English](https://img.shields.io/badge/English-Current-2563eb?style=for-the-badge)](README.md) [![Tiếng Việt](https://img.shields.io/badge/Ti%E1%BA%BFng%20Vi%E1%BB%87t-Switch%20to%20Vietnamese-555555?style=for-the-badge)](README.vi.md) [![License: AGPL v3](https://img.shields.io/badge/License-AGPLv3-blue.svg?style=for-the-badge)](LICENSE)

A unified, self-hosted web control plane combining **MongoDB Manager** (`http://127.0.0.1:8765/`) and **ZM VPS Manager** (`http://127.0.0.1:8765/vps/`) — sharing one RBAC user system, encrypted credential store, server inventory, and task history across Web, Desktop (macOS/Windows), and Mobile (iOS/Android).

![ZM Manager Landing Page](previews/vps-manager/landing-page-en.webp)

---

## Key Features

### ZM VPS Manager
- **Server Health & Hostname**: Live CPU load (1/5/15m), RAM, disk, kernel, uptime, top processes, and atomic hostname updates via `hostnamectl` + `/etc/hosts`.
- **Deploy & Web Apps**: Auto-detects **19+ stacks** (Next.js, NestJS, Express, SPA, FastAPI, Django, Laravel, Go, Rust, Java, .NET, Docker/Compose, Static) from Git Clone/Pull, chunked archive/folder upload, or existing directories; accurately matches per-process ports and Nginx domains for multi-service directories (auto-clearing stale misattributed domains, identifying portless PM2 background workers/modules, resolving SPA `dist`/`build` roots to their parent Git/monorepo project directories, and deduplicating discovered entries); manages isolated **PostgreSQL, MySQL, MariaDB, Redis, and MongoDB** database containers with automatic `DATABASE_URL` injection and migrations.
- **Docker & Full-VPS Migration**: Manage containers and Compose stacks, or bundle **PM2 + Docker Compose + Nginx/SSL + MongoDB dumps** into a single `.tar.gz` to migrate to a new VPS in one step.
- **Nginx & Auto-SSL**: Multi-domain routing, live config diff & rollback, in-place config file & `server_name` renaming (updating `sites-enabled` symlinks, change history, and validating with `nginx -t` + rollback), one-click **SFTP** jump to the config directory with the exact file pre-selected, **Certbot HTTP-01 / Cloudflare DNS-01** issuance, batch renewal, and randomized auto-renew timers.
- **Multi-VPS SSH Terminal & Dual-Pane SFTP**: Browser-based `xterm.js` + WebSocket PTY with drag-and-drop split panes, saved layout templates (create/load/delete), single-row horizontally scrollable toolbar and quick-command bar (including `vnstat`), and **Broadcast** typing, paired with a Termius-style dual-pane SFTP client for direct VPS-to-VPS transfers, `chmod`, and inline file editing.
- **Dual-Layer Firewall**: Unified port management across **Ubuntu UFW / `iptables` / `firewalld`** and **Oracle Cloud (OCI)** Security Lists / NSGs via the `oci` Python SDK.
- **Software Center**: Curated 10-kit installer (with batched APT installs, parallel independent recipe waves, automatic unreachable-proxy bypass, and resilient APT retry/timeout flags), systemd service manager, OS package browser (dpkg/RPM), multi-host batch execution, and reload-persistent live job banners/log modals with percentage progress bar and dynamic ETA.

### MongoDB Manager
- **Replica Set Provisioning & Control**: Bootstrap new clusters from bare Ubuntu VPSs or attach existing ones; add Secondaries/Arbiters, step down Primaries, tune Votes/Priority/Hidden, and configure Write Concern.
- **Interactive Data Explorer**: Browse databases, collections, and indexes in Compact Table or Nested Detail views with Extended JSON filtering and inline/JSON document editing.
- **Backup & Restore**: Full oplog or per-database/collection dumps (`mongodump --gzip`), archive browser, checksum-verified restore, and background cron schedules.
- **Diagnostics & Rolling Upgrades**: Connectivity/journal/keyfile diagnostics (`0400` auto-fix) plus preflight-checked **Ubuntu LTS** and **MongoDB** upgrade plans with live APT progress tracking.

### Platform, Security & Clients
- **Multi-User RBAC & Isolated Workspaces**: `admin`, `manager`, and `user` roles with per-workspace SQLite/MongoDB storage, Google OAuth 2.0, and SMTP OTP password reset.
- **Zero-Disk Secret Sync**: SSH passwords, private keys (`db://ssh-keys/<id>`), `.env` files, and OCI keys are **Fernet-encrypted** and synced in MongoDB when using the MongoDB backend; editing a server's IP/SSH details reuses its saved SSH password automatically during connection tests without requiring reveal or re-entry.
- **Built-in Demo Mode & Unified Iconized UI**: Explore both MongoDB and VPS interfaces with simulated sample data without connecting live servers, with strict single-icon-per-button enforcement (automatically skipping any symbol-only button, leading symbol/emoji, trailing arrow, or SSH Terminal workspace, and matching collapse/expand/pane-layout icons accurately), semantic color-toned and height-aligned SFTP toolbars, balanced wrapped directory paths without duplicate port labels in Deploy discovery tables, and compact icon-only action buttons (Edit/Delete across VPS Servers, Deploy & Web Apps, Docker Containers, and MongoDB Machines; Delete-only in Nginx Domains).
- **Cross-Platform**: Packaged native Desktop apps (`desktop/`) and iOS/Android clients (`mobile/`) with biometric unlock and external-browser Google OAuth handoff across both local and remote servers.

---

## Quick Start

Requires **Git** and **Python 3.10+** (on Linux with `root` or passwordless `sudo`, `start-web.sh` installs missing Python/venv/pip dependencies automatically):

```bash
git clone https://github.com/manhgdev/zm-manager.git
cd zm-manager
bash start-web.sh
```

Open **[http://127.0.0.1:8765](http://127.0.0.1:8765)** (binds `0.0.0.0:8765` by default; override with `ZM_HOST` / `ZM_PORT`), create your initial admin account or click **Try Demo Mode**.

<details>
<summary>Run in background with PM2 or run tests</summary>

```bash
# Background process via PM2
pm2 start pm2.start.json
pm2 status mongodb-manager

# Run test suite
.venv/bin/python -m pytest -q
```

</details>

---

## Screenshots

![VPS Server Health](previews/vps-manager/server-health-en.webp)

![MongoDB Overview](previews/mongodb-manager/guide-overview-en.webp)

<details>
<summary>More ZM VPS Manager screenshots (Deploy, Docker, SSH Terminal, SFTP, Nginx, Mobile)</summary>

![VPS Demo Mode](previews/vps-manager/account-preview-en.webp)
![Deploy & Web Apps](previews/vps-manager/deploy-apps-en.webp)
![Deploy Modal](previews/vps-manager/deploy-modal-en.webp)
![Docker Containers](previews/vps-manager/docker-containers-en.webp)
![Multi-VPS SSH Terminal with Broadcast](previews/vps-manager/ssh-terminal-multi-en.webp)
![SSH Terminal running btop](previews/vps-manager/ssh-terminal-btop-en.webp)
![Dual-Pane SFTP](previews/vps-manager/sftp-dual-pane-en.webp)
![Nginx Inventory](previews/vps-manager/nginx-inventory-en.webp)
![Nginx Direct Actions](previews/vps-manager/nginx-direct-actions-en.webp)
![SSL Renewal](previews/vps-manager/nginx-renew-en.webp)
![Software Center Kits](previews/vps-manager/software-my-kits-en.webp)
![Multi-Target Selection](previews/vps-manager/multi-targets-en.webp)
![Git & SSH Keys](previews/vps-manager/git-ssh-keys-en.webp)
![Account & SSH](previews/vps-manager/account-ssh-en.webp)
![Hostname Confirmation](previews/vps-manager/hostname-confirm-en.webp)
![VPS Mobile UI](previews/vps-manager/mobile-en.webp)

</details>

<details>
<summary>More MongoDB Manager screenshots (Clusters, Replica Set, Data, Backup, Upgrades, Auth)</summary>

![MongoDB Clusters](previews/mongodb-manager/guide-clusters-en.webp)
![Machines](previews/mongodb-manager/guide-machines-en.webp)
![Replica Set](previews/mongodb-manager/guide-replica-en.webp)
![Users & Roles](previews/mongodb-manager/guide-users-en.webp)
![Data Explorer](previews/mongodb-manager/guide-data-en.webp)
![Backup & Restore](previews/mongodb-manager/guide-backup-en.webp)
![Workspace Settings](previews/mongodb-manager/guide-settings-en.webp)
![Diagnostics](previews/mongodb-manager/guide-diagnostics-en.webp)
![Versions & Upgrades](previews/mongodb-manager/guide-upgrade-en.webp)
![Task History](previews/mongodb-manager/guide-jobs-en.webp)
![MongoDB Mobile UI](previews/mongodb-manager/mobile-overview-en.webp)
![Shared Login](previews/vps-manager/shared-login-en.webp)
![Forgot Password](previews/vps-manager/forgot-password-split-en.webp)
![User Management & RBAC](previews/mongodb-manager/user-management-en.webp)

</details>

---

## Documentation & Project Structure

| Component | Path |
| --- | --- |
| **MongoDB Manager Docs** | [apps/mongodb_manager/docs/README.md](apps/mongodb_manager/docs/README.md) |
| **ZM VPS Manager Docs** | [apps/vps_manager/docs/README.md](apps/vps_manager/docs/README.md) |
| **Desktop App (macOS & Windows)** | [desktop/](desktop/) |
| **Mobile Apps (iOS & Android)** | [mobile/ios/](mobile/ios/) · [mobile/android/](mobile/android/) |
| **Deployment Configs (Nginx / Systemd)** | [deploy/](deploy/) |
| **Vietnamese README** | [README.vi.md](README.vi.md) |

---

## License

Copyright (C) 2026 **manhgdev**

Licensed under the **GNU Affero General Public License v3.0 (AGPL-3.0)** — see [LICENSE](LICENSE). You are free to view, use, modify, and distribute this software under AGPL-3.0, provided that modified versions or network/SaaS deployments release their source code under the same license. Proprietary or closed-source commercial use requires separate written permission from the author.
