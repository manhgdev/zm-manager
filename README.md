# ZM Manager — MongoDB & Linux VPS Control Plane

[![English](https://img.shields.io/badge/English-Current-2563eb?style=for-the-badge)](README.md) [![Tiếng Việt](https://img.shields.io/badge/Ti%E1%BA%BFng%20Vi%E1%BB%87t-Switch%20to%20Vietnamese-555555?style=for-the-badge)](README.vi.md) [![License: AGPL v3](https://img.shields.io/badge/License-AGPLv3-blue.svg?style=for-the-badge)](LICENSE)

A unified, self-hosted web control plane combining **MongoDB Manager** (`http://127.0.0.1:8765/`) and **ZM VPS Manager** (`http://127.0.0.1:8765/vps/`) — sharing one RBAC user system, encrypted credential store, server inventory, and task history across Web, Desktop (macOS/Windows), and Mobile (iOS/Android).

![ZM Manager Landing Page](previews/vps-manager/landing-page-en.webp)

---

## Copy a MongoDB connection string

In MongoDB Manager, open **Settings → Connection string → Copy with password**. The preview keeps `<PASSWORD>` masked. Only the copy action retrieves the saved profile password and URL-encodes it in the clipboard URI. A short toast above the dialog confirms the copy without shifting the preview. Anonymous profiles copy without credentials. Treat the clipboard contents as a secret.

## Development on Mac and primary VPS

When both installations share a MongoDB workspace, use the VPS for production. macOS skips automatic backup dispatch for MongoDB-backed workspaces by default. Manual actions still run on the machine where you submit them and can affect real VPS resources. Set `ZM_MANAGER_ROLE=dev` to disable scheduling explicitly, or `ZM_MANAGER_ROLE=primary` to enable it. Choose one primary scheduler.

Each installation keeps a unique `runner-id` in its data directory. Do not copy this file to another machine. Job history shows the hostname or `ZM_RUNNER_NAME`. Startup recovery skips other installations and older shared jobs whose owner is unknown. Shared resource reservations renew every 10 seconds and expire after 90 seconds without renewal. A lost reservation cannot stop an already running remote command. Check the target before retrying after a network outage.

Update both installations while idle before using them together. Older versions can still change shared jobs on startup. Manager self-deployments wait up to 120 seconds for the detached runtime and a local Manager HTTP response. A restart resumes verification only, without redeploying.

## MongoDB member job status

After startup, Manager waits up to 60 seconds for MongoDB to answer on the target endpoint and reports progress every five seconds. A failed systemd unit ends the wait early with a diagnostic from the journal. This deadline does not apply to replica synchronization. The job list and detail dialog show the endpoint and final status. If the worker exits unexpectedly, Manager marks the unfinished member job as failed without replaying it.

## MongoDB service names

On a fresh Ubuntu VPS, the first Manager instance uses `mongod` for any replica set role. Manager adds a systemd override at `/etc/systemd/system/mongod.service.d/manager.conf` and keeps its configuration in `/etc/mongodb-manager/<instance>/mongod.conf`. The vendor unit and `/etc/mongod.conf` remain intact. Additional instances use `mongod-manager-<instance>`. Existing services keep their names. If Manager cannot verify that the package service is unused and unmodified, it chooses a separate unit.

When preparing a new member over SSH, Manager saves the systemd service returned by the VPS before network checks and replica set synchronization. The **Service** column keeps that name even if joining the cluster is interrupted. Cluster membership is recorded separately after a successful join.

## MongoDB member names

When a member has no linked machine or custom label, the dashboard uses the saved VPS name if exactly one unassigned SSH profile matches its MongoDB host and port. This display lookup leaves SSH assignments unchanged.

## MongoDB member removal

If the saved default `mongod` service is inactive or failed, Manager checks whether a single MongoDB process on the target port belongs to an active `mongod-manager-*` systemd unit. It verifies the unit PID and MongoDB identity before stopping that instance. After successful removal, the VPS profile retains the verified service name for reuse. Unchecking the stop option leaves the service running.

## Administrator credentials and storage sync

The active SQLite or MongoDB database owns account credentials. Manager imports `admin.json` only when the users table or collection is empty. An older copy on Web or Desktop cannot reset an existing account on startup. For an intentional local reset, use `python -m web.manage create-admin --username NAME --replace` with the correct data directory, `python -m web.manage init-admin` to generate a random strong initial administrator password, or `python -m web.manage set-mongo-password` after rotating your MongoDB storage password.

Passwords require at least 6 characters and common weak passwords are rejected, self-registration is disabled by default (`allow_registration = false`) and blocks reserved admin-like usernames, `mode="local"` machines, SFTP `__local__` host file access, host `~/.ssh`/agent keys, OCI `instance_principal`, local `tls_ca` paths, and private/loopback SSH or MongoDB targets are restricted strictly to `admin` (non-admin SSH key auth requires workspace-imported `db://ssh-keys/...` keys with strict per-workspace isolation and `IdentitiesOnly=yes` / disabled host key & agent fallback across OpenSSH, Terminal, and SFTP), desktop Google OAuth handoffs require a server-issued `nonce` + `poll_secret`, initial `/api/auth/setup` is restricted to localhost (or a matching `ZM_SETUP_TOKEN` / `X-Setup-Token`), and password recovery / email OTP endpoints enforce per-IP rate limiting and 5-attempt OTP invalidation. OAuth/SMTP secrets and saved MongoDB preset URIs are masked on API responses, and WebSocket terminal connections enforce same-origin validation.

With automatic sync enabled, switching storage copies only newer or missing records (comparing `_updated_at` so stale local data never overwrites newer cloud records). If copying fails, Manager keeps the current backend active. Separate SQLite installations do not sync continuously. When sharing a MongoDB backend across multiple hosts, Manager syncs its Fernet key automatically by default, or you can set a shared `ZM_ENCRYPTION_KEY` environment variable to keep the key off the database. If the configured MongoDB storage backend fails to connect or authenticate on startup, Manager logs a warning and falls back to local SQLite so the web UI stays reachable for updating the MongoDB URI/password. While MongoDB storage is active, Manager automatically mirrors all writes (and pulls key records such as users, OAuth, profiles, and machines in the background on startup) into local SQLite so local fallback stays up to date. Update both Web and Desktop before using a shared MongoDB database.

## Deploy & Web Apps cache

Reopening **Deploy & Web Apps** or switching its tabs paints the last app list from the browser cache immediately, then refreshes live status over SSH in the background. The page re-renders only when the data changed, and it skips the update while a popup is open or an input has focus. VPS scan results are cached for 60 seconds, and a scan already in progress is reused instead of starting another one. **Refresh** clears both caches and loads fresh data. When the same tab re-renders, for example after a deploy job finishes, the old content stays on screen until the new data arrives, and the scroll position is kept.

The same applies to every VPS Manager page. Re-rendering the current page and server after a job finishes, after **Refresh**, or during the 5-second **Job history** polling keeps the scroll position. Docker, Git & SSH Key, and User & Storage keep their current content instead of showing a full-page spinner.

When MongoDB storage coordinates jobs, per-app reservations such as **Deploy / Update**, app control, and database container control are stored as shared leases like `app:<machine>:<app>`. If a popup action fails, its error appears in a red callout below the form.

## Performance & concurrency

- Deploy & Web Apps jobs lock only their own app (or database container) and hold a shared read lock on the VPS, so jobs for different apps on the same VPS run in parallel. System-wide jobs (packages, firewall, hostname, Docker, Git) still lock the whole VPS.
- Job history and "active install/upgrade" checks query MongoDB server-side (filtered by machine, newest first, limited, indexed on first use) instead of downloading every job.
- Settings caches the MongoDB record count for 60 seconds and paints before the selected VPS answers over SSH. Switching menus shows a loading state immediately.
- Sync HTTP endpoints get up to `ZM_HTTP_THREADS` threads (default 200) so slow SSH calls no longer starve the UI, and background jobs run on `ZM_JOB_WORKERS` workers (default 32).

## Key Features

### ZM VPS Manager
- **Server Health, Bulk SSH & Hostname**: Live CPU load (1/5/15m), RAM, disk, kernel, uptime, top processes, atomic hostname updates via `hostnamectl` + `/etc/hosts`, and bulk SSH configuration (**Configure SSH (bulk)**) to apply a shared SSH password or key (with optional shared user/port and live connection testing) across multiple VPSs at once.
- **Deploy & Web Apps**: Auto-detects **19+ stacks** (Next.js, NestJS, Express, SPA, FastAPI, Django, Laravel, Go, Rust, Java, .NET, Docker/Compose, Static) from Git Clone/Pull, chunked archive/folder upload, or existing directories; supports one-step automatic **Nginx + HTTPS SSL** provisioning for both **subdomains** (`bot.example.com`) and **subpaths** (`example.com/mxh_checker_bot` — creating a new vhost or upserting webhook-safe `location` routes into an existing domain config and issuing/reusing Certbot SSL automatically); accurately matches per-process ports and Nginx domains/subpaths for multi-service directories and multi-port processes such as HTTP + SMTP servers (tracking all listening sockets per PID tree, prioritizing Nginx-proxied HTTP ports over mail/system sockets, ignoring database URL ports in `.env`, auto-clearing stale misattributed domains, identifying portless PM2 background workers/modules, resolving SPA `dist`/`build` roots to their parent Git/monorepo project directories, and deduplicating discovered entries); manages isolated **PostgreSQL, MySQL, MariaDB, Redis, and MongoDB** database containers with automatic `DATABASE_URL` injection and migrations.
- **Docker & Full-VPS Migration**: Manage containers and Compose stacks, or bundle **PM2 + Docker Compose + Nginx/SSL + MongoDB dumps** into a single `.tar.gz` to migrate to a new VPS in one step.
- **Nginx & Auto-SSL**: Multi-domain routing, live config diff & rollback, cross-VPS Nginx & SSL copy (dynamically reading and copying every referenced `include`, `ssl_dhparam`, `auth_basic_user_file`, custom SSL cert/key, and live `*.pem` file directly from the source VPS without hardcoded templates, creating custom log/cache subdirectories, rolling back overwrites on failure, and surfacing exact `nginx -t` `[emerg]` diagnostics), in-place config file & `server_name` renaming (updating `sites-enabled` symlinks, change history, and validating with `nginx -t` + rollback), one-click **SFTP** jump to the config directory with the exact file pre-selected, **Certbot HTTP-01 / Cloudflare DNS-01** issuance, batch renewal, and randomized auto-renew timers.
- **Multi-VPS SSH Terminal & Dual-Pane SFTP**: Browser-based `xterm.js` + WebSocket PTY with drag-and-drop split panes, saved layout templates (create/load/delete), single-row horizontally scrollable toolbar and quick-command bar (including `vnstat`), and **Broadcast** typing, paired with a Termius-style dual-pane SFTP client for direct VPS-to-VPS transfers, `chmod`, and inline file editing.
- **Dual-Layer Firewall**: Unified port management across **Ubuntu UFW / `iptables` / `firewalld`** and **Oracle Cloud (OCI)** Security Lists / NSGs via the `oci` Python SDK.
- **Software Center**: Curated 10-kit installer (with batched APT installs, parallel independent recipe waves, automatic unreachable-proxy bypass, and resilient APT retry/timeout flags), systemd service manager, OS package browser (dpkg/RPM), multi-host batch execution, and reload-persistent live job banners/log modals with percentage progress bar and dynamic ETA.

### MongoDB Manager
- **Replica Set Provisioning & Control**: Bootstrap new clusters from bare Ubuntu VPSs or attach existing ones; add Secondaries/Arbiters, step down Primaries, tune Votes/Priority/Hidden, and configure Write Concern.
- **Users & Role Management**: Create, rotate passwords (auto-syncing the active connection profile, with the entered password shown directly on the confirmation preview for verification), or drop MongoDB database users with read-only masked password reveal/copy controls (including sample passwords in Demo Mode) and aligned single-line action buttons.
- **Interactive Data Explorer**: Browse databases, collections, and indexes in Compact Table or Nested Detail views with Extended JSON filtering and inline/JSON document editing.
- **Backup & Restore**: Full oplog or per-database/collection dumps (`mongodump --gzip`), archive browser, checksum-verified restore, and background cron schedules.
- **Diagnostics & Rolling Upgrades**: Connectivity/journal/keyfile diagnostics (`0400` auto-fix) plus preflight-checked **Ubuntu LTS** and **MongoDB** upgrade plans with live APT progress tracking.

### Platform, Security & Clients
- **Multi-User RBAC & Isolated Workspaces**: `admin`, `manager`, and `user` roles with per-workspace SQLite/MongoDB storage, Google OAuth 2.0, SMTP OTP password reset, modal dialogs for account creation/reset/deletion, and multi-select bulk user actions (lock, unlock, delete) via a floating bottom action bar.
- **Zero-Disk Secret Sync**: SSH passwords, private keys (`db://ssh-keys/<id>`), `.env` files, and OCI keys are **Fernet-encrypted** and synced in MongoDB when using the MongoDB backend; editing a server's IP/SSH details reuses its saved SSH password automatically during connection tests without requiring reveal or re-entry.
- **Built-in Demo Mode & Unified Iconized UI**: Explore both MongoDB and VPS interfaces with simulated sample data without connecting live servers, with strict single-icon-per-button enforcement (automatically skipping any symbol-only button, leading symbol/emoji, trailing arrow, or SSH Terminal workspace, and matching collapse/expand/pane-layout icons accurately), semantic color-toned and height-aligned SFTP toolbars, compact fixed-layout Deploy discovery tables (single-line truncated app names and directory paths with hover tooltips, sticky headers, and always-visible action buttons without duplicate port labels), and compact icon-only action buttons (Edit/Delete across VPS Servers, Deploy & Web Apps, Docker Containers, and MongoDB Machines; Delete-only in Nginx Domains).
- **Cross-Platform**: Packaged native Desktop apps (`desktop/`) and iOS/Android clients (`mobile/`) with biometric unlock and external-browser Google OAuth handoff across both local and remote servers.

---

## Quick Start

Requires **Git** and **Python 3.10+** (on Linux with `root` or passwordless `sudo`, `start-web.sh` installs missing Python/venv/pip dependencies automatically):

```bash
git clone https://github.com/manhgdev/zm-manager.git
cd zm-manager
bash start-web.sh
```

Open **[http://127.0.0.1:8765](http://127.0.0.1:8765)** (binds `127.0.0.1:8765` by default for safety; override with `ZM_HOST` / `ZM_PORT` or expose behind an HTTPS reverse proxy), create your initial admin account or click **Try Demo Mode**.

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

### GPU monitoring

Overview adds one meter per detected GPU and keeps the three original meters on hosts without a supported GPU. The existing metrics worker reads NVIDIA SMI when available and checks Linux PCI sysfs for NVIDIA, AMD and Intel graphics devices. Utilization and VRAM appear only when the driver exposes them. No driver installation or separate SSH request is required.

![Overview with simulated NVIDIA GPU metrics](previews/vps-manager/gpu.png)

### Oracle Cloud monthly costs

In Preview mode, the server picker lists **Ubuntu VPS · Demo** first and **Oracle A1 · Demo** second. Select Oracle and open **Overview** to see sample costs immediately. The demo uses local data only. Expense edits reset on reload.

The cost panel stays hidden on unlinked servers. For a VPS linked in Firewall, the first view of the cost panel each UTC month automatically loads a report. Use **Load costs** to refresh or retry a failed initial attempt. Manager saves the latest report per linked OCI account for the current UTC month. Reloading the page restores its timestamp and figures without contacting Oracle. Failed refreshes preserve the saved report. The initial load and manual refresh request [OCI Usage API](https://docs.oracle.com/en-us/iaas/Content/Billing/Concepts/costanalysisoverview.htm) reports. The linked identity needs `USAGE_REPORT_READ` for billing data. Manager does not change IAM or the VPS. Each Manager process allows one load per linked account per minute. A load queries cost and usage separately and follows any additional pages.

Totals cover the entire tenancy for the current UTC month. The panel header shows the last load time and omits account details already shown in Overview. By default, **Load costs** also reads the home region and [subscription plan](https://docs.oracle.com/en-us/iaas/tools/python/latest/api/osp_gateway/models/oci.osp_gateway.models.SubscriptionSummary.html) after a successful report. Manager caches only the detected plan alongside the report. If access is unavailable or results are ambiguous, select a plan manually in **Settings**. Manual selections skip detection. [Always Free](https://docs.oracle.com/en-us/iaas/Content/FreeTier/freetier_topic-Always_Free_Resources.htm) provides 1,500 OCPU-hours and 9,000 GB-hours per month. The [paid tenancy price list](https://www.oracle.com/cloud/price-list/) specifies 3,000 OCPU-hours and 18,000 GB-hours shared across A1 bare metal, VMs and container instances. Unknown plans show measured usage and a Select OCI plan button. On wide screens, service charges appear alongside A1 usage. Custom limits remain editable. The balance subtracts reported usage from the selected allowance. Delayed reports can overstate the remaining allowance. Missing measurements display as unavailable. Under **Settings**, verify the manual USD/VND rate, recurring expenses and next renewal dates. These are stored in Manager per linked account. Update dates manually after each renewal.

![Monthly Oracle Cloud costs with sample data](previews/vps-manager/oci-cost.png)

When Nginx is inactive or no websites are found, the website and storage panels stack in full-width rows. With websites available, they share the same height side by side on wide screens. Scroll inside the website list to see all domains while the header and Nginx link stay visible.

![Scrollable website list](previews/vps-manager/overview-websites.png)

![Stacked panels with inactive Nginx](previews/vps-manager/overview-stacked.png)
 The vnStat heading uses the same size as the other overview panels.

![Website and storage panels](previews/vps-manager/overview-panels.png)

### Network traffic history

Blue buttons load or refresh data. Purple buttons edit settings and limits. The selected traffic period is dark green.

Overview loads cost settings, vnStat, website inventory and storage details only when each panel enters the viewport. Scrolling back reuses the loaded panels. Live metrics pause while both the resource and process panels are off screen. An empty or failed first attempt is remembered to prevent automatic retries on reload.

**Overview → Network traffic** reads `vnstat --json` on first view and when you click **Refresh**, automatically installing and enabling `vnstat` + `vnstat.service` (and flushing initial counters) when missing on a live VPS while filtering out virtual Docker/container bridges and veth pairs (`br-*`, `docker*`, `veth*`, `lo`, `virbr*`, `cni*`). Manager stores a timestamped snapshot per VPS (automatically refreshing snapshots that lack monthly period samples or were recorded before virtual-interface filtering). Reloading the page uses a valid snapshot without running vnStat again. The displayed periods are relative to the last read. A failed refresh retains the previous successful report. Switch between five-minute, hourly, daily, monthly, yearly and all-time totals without another SSH request. Each interface shows RX and TX using the server’s calendar and decimal units. Traffic, totals and limits switch to TB at 1,000 GB. Enter limits in GB. History lists retained periods newest first. On wide screens, stacked bars compare received (green) and sent (blue) traffic against the busiest period on each interface. Missing periods show a dash. The monthly view opens by default. **Set TX limit** stores a manual monthly limit per interface in this browser. Zero clears it. The estimate includes private traffic and excludes time before monitoring began. Use OCI billing reports for tenancy-wide charges.

![vnStat example with a simulated outbound limit](previews/vps-manager/vnstat.png)

Collapse **History** to show a compact traffic summary. The browser remembers this choice per VPS and network interface across period changes and reloads.

![Compact vnStat summary](previews/vps-manager/vnstat-compact.png)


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
