# MongoDB Manager & ZM VPS Manager

[![English](https://img.shields.io/badge/English-Current-2563eb?style=for-the-badge)](README.md) [![Tiếng Việt](https://img.shields.io/badge/Ti%E1%BA%BFng%20Vi%E1%BB%87t-Switch%20to%20Vietnamese-555555?style=for-the-badge)](README.vi.md) [![License: AGPL v3](https://img.shields.io/badge/License-AGPLv3-blue.svg?style=for-the-badge)](LICENSE)

Run `bash start-web.sh` to launch **MongoDB Manager** at the [main page](http://127.0.0.1:8765/) and **ZM VPS Manager** at the [VPS page](http://127.0.0.1:8765/vps/). Click **ZM VPS Manager ↗** in the top bar to switch to VPS management, or **← MongoDB Manager** to return to the previous MongoDB view on both desktop and mobile. Both interfaces share the same admin accounts, machine profiles, and task history.

Opening a VPS or MongoDB tab while signed out automatically redirects to the **Landing Page** `/landing-page/index.html` (defaults to Light theme with a Light/Dark toggle, scroll-to-top button, automatic large-screen scaling synced via `zm-ui-zoom`, browser language auto-detection for English/Vietnamese, real screenshots of both MongoDB & ZM VPS, and an interactive lightbox), and from there to `/login` (preserving the `?next=...` target). After initializing the first `admin` account, the system supports **multi-user registration & login** with 3 RBAC roles: **Admin** (`admin` — manages all accounts, toggles self-registration, and switches workspaces), **Manager** (`manager` — manages subordinate `user` accounts), and **User** (`user` — self-registers on `/login` or is created by an Admin/Manager). Each user owns an **isolated storage and execution workspace** (`manager.sqlite3`, `secret.key`, `storage_config.json`, and independent SSH keys per workspace). When using the **MongoDB** backend, the encryption key (`_zm_meta.cipher_key`) along with SSH passwords, OCI accounts, and imported SSH key/PEM files (`db://ssh-keys/<id>`) are Fernet-encrypted and synced directly in MongoDB so any new server can decrypt them automatically without storing static key files on disk. Admins and Managers work in their own workspace by default and can open subordinate user workspaces from the **User Management** modal. Click your account name in the top bar to update your profile. The **Try Demo Mode** button is available in both apps and preserves your selection when switching between them; all package catalogs (`vps/catalog`), release catalogs (`releases`), storage configs (`storage/config`), and upgrade/upload actions are simulated locally to prevent `HTTP 401` errors while signed out. In VPS Manager, this mode uses sample servers, packages, and websites. [Landing Page](previews/vps-manager/landing-page.webp) · [Shared Login Page](previews/vps-manager/shared-login-en.webp) · [Forgot Password (User / Admin)](previews/vps-manager/forgot-password-split.webp) · [User Management & RBAC](previews/mongodb-manager/user-management-en.webp) · [VPS Demo Mode](previews/vps-manager/account-preview.webp).

- [MongoDB Manager Documentation](apps/mongodb_manager/docs/README.md)
- [ZM VPS Manager Documentation](apps/vps_manager/docs/README.md)

The **VPS Overview** page displays 1-, 5-, and 15-minute CPU load averages, RAM usage, root partition capacity, kernel version, and uptime from the latest check. Below that are websites sorted by certificate expiration, the 5 most recent tasks (clickable to inspect logs), and software versions detected in the installed kits. Click **Refresh** to re-read live resource metrics.

In **VPS Overview**, enter a **New Hostname**, click **Change Hostname**, and confirm the old → new name. Manager uses `hostnamectl`, syncs `/etc/hosts`, and writes `preserve_hostname: true` to `/etc/cloud/cloud.cfg.d/zz-zm-manager-hostname.cfg`. Once verified, the new hostname appears immediately on the page. Task history records the admin account, target machine, old name, new name, and result. The SSH connection address and VPS profile name remain unchanged. [Hostname Change Confirmation](previews/vps-manager/hostname-confirm-en.webp).

![Resource Overview and Activity on Ubuntu ARM64](previews/vps-manager/server-health-en.webp)

In **Nginx & Domains**, select a VPS and click edit, enable, disable, or delete directly on any website row. If Nginx is not yet installed on the VPS, the UI displays **Install Nginx Now** or **Open Software Center →** right on the page. Action buttons adapt to each site's state and configuration. **Issue SSL** supports Certbot HTTP-01 and Cloudflare DNS-01. [Domain Management UI](previews/vps-manager/nginx-direct-actions-en.webp).

**New VPS with SSH key only:** choose **Add VPS**, enter the image user (e.g. `ubuntu` or `opc`), select **SSH Key**, and provide the private key path on the Manager host. Click **Test Connection**, verify the fingerprint against the VPS console, and confirm trust. In **VPS Overview → Accounts & SSH**, set a Linux password for the connected user. Only enable password-based SSH authentication if you intentionally want that login method open. [Account Management Preview](previews/vps-manager/account-ssh-en.webp).

**Software Center** organizes 4 unified tabs directly in the toolbar: **My Kits** (10 curated software kits plus an **All** view that hides internal dependency packages), **Services** (lists running systemd services/timers, autostart status, RAM/PID, and allows start/stop/restart/enable/disable), **OS Packages** (reads all dpkg/RPM packages), and **Package Repository** (searches and previews installation plans for packages outside kits), along with a **Package Maintenance** button. Each kit shows the count of satisfied items out of the total for the selected VPS. Use filters to view missing or unverified items. **Continue →** checks the selected machines live, resolves dependencies, and queues the machines that need installation. [Docker Kit on Ubuntu](previews/vps-manager/software-my-kits-en.webp).

**Docker & Compose** manages containers through the VPS's local daemon (when running containers exist, the **Containers** tab is automatically promoted as the default tab). The **Package & Migrate** tab scans **PM2** apps, **Docker Compose** stacks, **Nginx + SSL** configs, and **MongoDB** data (`mongodump --gzip`) on a running VPS to bundle everything into a single `.tar.gz` archive—downloadable or uploadable in one step to automatically install missing software, restore MongoDB data, rebuild apps, and apply Nginx/SSL on any new VPS. The **Containers** tab renders a paginated table (`10 / 25 / 50 / 100`) with readable typography on both desktop and mobile, showing name, image (compact font for long hashes), status, ports (each comma-separated port wrapped cleanly onto its own line), the last 200 log lines, and color-coded icon buttons for Start/Stop/Restart/Logs/Edit (rename)/Delete (plus an **SFTP** button to open the Compose directory directly if the container belongs to Docker Compose). The **Compose** tab accepts an absolute path to a YAML file on the VPS (with an **SFTP** shortcut to that folder), validates the config, and previews projects, services, and images before confirming deployment. [Docker & VPS Migration Guide](apps/vps_manager/docs/README.md#docker--compose) · [Live Containers Preview](previews/vps-manager/docker-containers-en.webp).

**Deploy & Web Apps** includes 2 tabs (**Apps** and **Databases**):
- **Databases**: Create and manage **PostgreSQL**, **MySQL**, **MariaDB**, **Redis**, and **MongoDB** in isolated Docker containers on the internal `zm-net` network (bound to `127.0.0.1` by default, persistent data at `/var/lib/zm-databases/<name>/data`, supporting Start/Stop/Restart/Backup/Logs/SFTP/Delete and one-click URI copying for both Host and Docker).
- **Apps**: Pull source code via **Git Clone / Pull** (public or private via SSH alias / Personal Access Token), **Upload Archive** (`.zip`, `.tar.gz`, `.tgz`, `.tar` with 20 MB chunked upload to bypass Cloudflare limits), **upload an entire local folder** to **any directory** on the VPS (or run from an existing folder—automatically detecting `.git` / GitHub `origin`, branch, and commit to display or switch to `git pull`), and **auto-scan & adopt existing apps on the VPS** (a numbered table covering PM2, Docker Containers, Docker Compose with container names and actual ports, Systemd services, direct port-listening processes, and Nginx sites—with **Collapse / Expand** and a compact scroll container so long lists don't stretch the page). Supports linking a **Managed Database** (auto-injecting `DATABASE_URL` / `REDIS_URL` into `.env` per runtime), **Persistent Volumes** (`/var/lib/zm-volumes/<app>/...` for SQLite/uploads), and **Migrate** commands (`prisma migrate deploy`, `alembic upgrade head`, `artisan migrate --force`). The system **auto-detects project stacks** (`Next.js`, `Nuxt`, `NestJS`, `Express`, `React/Vite/Vue/Angular SPA`, `Web Dev Server`, `Docker Compose`, `Dockerfile`, `Rust Actix/Axum/Rocket/Trunk`, `Java/Spring Boot`, `C#/.NET`, `Ruby/Rails/Jekyll`, `Deno`, `FastAPI/Django/Flask`, `PHP/Laravel`, `Go`, `Hugo`, `MkDocs`, `Static Web`), installs dependencies via `npm`, `bun`, `yarn`, `pnpm`, `cargo`, `maven`, `gradle`, `dotnet`, `bundler`, `deno`, `pip`, `composer`, or `go`, and launches flexibly via **PM2**, **Systemd service**, **Docker / Compose**, or **Static/SPA/PHP Nginx**, complete with encrypted `.env` editing, automatic installation of missing tools, and automatic Nginx domain binding. [Deploy & Web Apps Guide](apps/vps_manager/docs/README.md#deploy--web-apps) · [Deploy & Web Apps UI](previews/vps-manager/deploy-apps-en.webp) · [Deploy Project Modal](previews/vps-manager/deploy-modal-en.webp).

**Firewall** manages two layers in a single table: Ubuntu UFW (automatically syncing `iptables` / `firewalld` if UFW is not installed) and Oracle Cloud (Security List / NSG). When installing **Nginx**, creating/importing an Nginx site, or **Deploying a Project / Stack** with port exposure or domain binding enabled, the system automatically opens the required ports (`80`, `443`, or the app port) on both the host firewall and **Oracle Cloud** (if an OCI account is linked). The table displays LISTEN ports (with process names), local access, external TCP reachability from the Manager host, UFW status, and Oracle status, while warning when a port is open in UFW but still blocked by Oracle Cloud. **Open Port** supports single ports or ranges (`8000-8100`), TCP/UDP, Source CIDR, and targeting UFW (or **Host Firewall (`iptables` / `firewalld`)** when UFW is absent but blocking rules exist; if no firewall is active, the UI shows **Wide Open** with an **Install & Enable UFW (Keep SSH)** button), Oracle Cloud, or both. Already-covered rules are skipped, existing rules are never overwritten, and the SSH port cannot be locked out. Standard VPS hosts use only the UFW layer. Oracle Cloud is detected via Instance Metadata; go to **Oracle Cloud Config** to add an account (API Key or Instance Principal), test connectivity, select a region, and link it to a VPS. Uses the OCI Python SDK (`oci`) with no OCI CLI required. Private keys are encrypted in the datastore, never returned to the UI, and never logged. Minimum IAM policy for the VPS compartment: `read instance-family`, `read virtual-network-family`, `manage security-lists`, `manage network-security-groups`. Instance Principal is available when Manager itself runs on an Oracle VM belonging to a Dynamic Group. Progress and per-layer results are recorded in **Task History**. Preview screenshots will be added to `previews/vps-manager/`.

**Git & SSH Key** displays Git version, OpenSSH Client, Git identity, and public keys for the Linux account on the selected VPS. Generate ED25519 or RSA 4096-bit keys, click **Public Key → Copy**, add it to your Git provider, and click **Test Connection**. Use **+ Alias** to bind separate keys per account, such as `git clone git@github-work:org/project.git`. [Git & SSH Key Management](previews/vps-manager/git-ssh-keys-en.webp) · [Usage Guide](apps/vps_manager/docs/README.md#git--ssh-key).

**SSH Terminal** opens multi-tab interactive SSH sessions right in the browser using `xterm.js` + WebSocket PTY, supporting truecolor, box-drawing characters (`btop`, `htop`), a crisp block cursor, and streaming UTF-8 decoding to prevent character corruption across chunks. Supports **multi-VPS split panes** via **+ Open Multiple VPS** or **+ Split into This Tab**, drag-and-drop pane headers to split/rearrange, resizable dividers, per-pane maximize, and **Broadcast** mode to send keystrokes to multiple VPS hosts simultaneously. [SSH Terminal running btop](previews/vps-manager/ssh-terminal-btop-en.webp) · [Multi-VPS SSH Terminal + Broadcast](previews/vps-manager/ssh-terminal-multi-en.webp).

**SFTP** provides a Termius-style dual-pane, multi-tab file manager and transfer client in the browser: each pane connects independently to any VPS in the workspace to **copy/move files directly between two VPS hosts**, drag-and-drop or upload/download from your local computer (with `.tar.gz` compression when downloading folders or multiple items), create files/folders, rename, edit `chmod` permissions (rwx matrix + octal code), edit text files inline, and track progress in the **Transfer Queue**. Each **SSH Terminal** pane also includes an **SFTP** shortcut button. [Dual-Pane SFTP](previews/vps-manager/sftp-dual-pane-en.webp).

The VPS sidebar is organized by workspace, administration, and operations. On desktop, the « button collapses the sidebar into an icon rail and persists your preference.

In **Software Center → My Kits → Continue** or **Nginx & Domains → + Add Domain**, check multiple **Target Servers** to install the same package kit or create the same website across multiple VPS hosts. **Task History → Multi-Host Tasks** displays per-host results and lets you inspect logs for each machine. [Target Server Selection](previews/vps-manager/multi-targets-en.webp).

Directly on an active HTTPS website row, click **Renew SSL** to run Certbot for the certificates used by that site (supporting `ssl_certificate` via `include`, symlinks/archives, and direct matching against `/etc/letsencrypt/renewal/*.conf`; if a site was copied from another VPS without `/etc/letsencrypt/renewal` profiles, **Issue SSL** remains available to provision a fresh Certbot profile on the target VPS), or **Dry-Run Renew** (`--dry-run`) for both Manager-managed and externally imported sites. The **Nginx & Domains** toolbar includes an **Auto-Renew SSL** status bar (supporting `certbot.timer`, `certbot-renew.timer`, `snap.certbot.renew.timer` with `RandomizedDelaySec`, or `/etc/cron.d/zm-certbot-renew` with randomized hour/minute offsets across VPS hosts to avoid simultaneous spikes), a **Cloudflare Token** button to push/update DNS-01 API tokens (`/etc/letsencrypt/zm-credentials/*.ini`, `0600` permissions) across all or selected VPS hosts (stored encrypted per workspace), and controls to **Enable Auto-Renew SSL** or **Dry-Run Renew All** certificates (all buttons on the **Auto-Renew SSL** bar in [app.js](apps/vps_manager/frontend/app.js) share consistent SVG icons), while also enabling scheduled renewal automatically after a successful **Issue SSL**. When using **Copy Between VPS**, you can enable **Auto-create Certbot Auto-Renew Profile (Cloudflare DNS-01)** to push the saved token, issue the `renewal` profile, and enable auto-renewal on the target VPS in one click. The modal displays the Certbot profile name before execution. [SSL Renewal Actions](previews/vps-manager/nginx-renew-en.webp).

Each configuration file occupies one row in the website list. HTTP redirect routes and HTTPS reverse proxy routes sharing the same file share a single action bar. [Website with Dual Routes](previews/vps-manager/nginx-file-routes.webp). On desktop, domain/config file, routing, and action buttons align in three columns; on mobile, buttons appear directly beneath the site details. Status badges sit next to domain names, HTTP/HTTPS badges are color-coded, and pastel action buttons reflect each operation. **Site Details** opens the live Nginx config on the host, a pre-apply diff, rollback snapshots, SSL status, and logs. [Labels & Action Buttons](previews/vps-manager/nginx-actions.webp) · [Website Inventory](previews/vps-manager/nginx-inventory.webp) · [Nginx Guide](apps/vps_manager/docs/README.md#website-đã-có-trên-vps).

[VPS UI on Mobile](previews/vps-manager/mobile-en.webp)

Manage MongoDB Community on Ubuntu VPS hosts from a bilingual English/Vietnamese web interface. Each workspace maps to one cluster. Manager connects to MongoDB to read data and administer the replica set, and uses SSH on the selected VPS whenever it needs to install packages, control services, or read system logs.

[Feature Manual by Screen](#manual) · [Run Manager](#quickstart) · [Connect Existing Cluster](#connect) · [Bootstrap New Cluster](#bootstrap) · [Add Secondary](#secondary) · [Backup & Restore](#backup)

<a id="quickstart"></a>

## Running Manager & Signing In

On a local machine or admin VPS with Git and Python 3.10+ (on Linux running as `root` or passwordless `sudo`, `start-web.sh` automatically installs `python3`, `python3.<minor>-venv`, and `pip` if missing and recreates `.venv` when needed), run:

```bash
git clone https://github.com/manhgdev/setup_mongodb_replica.git
cd setup_mongodb_replica
bash start-web.sh
```

Open [127.0.0.1:8765](http://127.0.0.1:8765) (or `http://<VPS-IP>:8765` — listens on `0.0.0.0:8765` by default, configurable via `ZM_HOST` / `ZM_PORT` when running `start-web.sh`). On first launch, create the admin account and save the recovery code. Manager signs you in automatically. Click **Try Demo Mode** to explore the sample cluster shown below.

![Overview of a demo workspace with primary and secondaries](previews/mongodb-manager/guide-overview-en.webp)

On mobile, tap **☰** next to the screen title to open the menu. Language, demo mode, and account controls appear in the row below.

![Mobile navigation bar](previews/mongodb-manager/mobile-overview.webp)

<details>
<summary>Running in the background with PM2, remote access, and account recovery</summary>

If running in a terminal, wait for active tasks to finish and press `Ctrl+C`. From the project root, run:

```bash
pm2 start pm2.start.json
pm2 status mongodb-manager
pm2 logs mongodb-manager
```

After updating the backend, wait for running tasks to complete and run `pm2 restart mongodb-manager`. For systemd deployment or HTTPS domain setup, see the [deployment guide](README_WEB.md) and [sample configs](deploy/).

Click your avatar to edit the web account. If you lose your password, click **Forgot Password?** and enter your recovery code. The modal also provides terminal reset instructions on the admin host if the recovery code is lost.

</details>

## From VPS to Replica Set

<details>
<summary>Login, initial onboarding, and account administration</summary>

![MongoDB Manager Login](previews/mongodb-manager/login-preview.webp)

![Initial Onboarding Guide](previews/mongodb-manager/onboarding-preview.webp)

![Web Admin Account Management](previews/mongodb-manager/manager-admin.webp)

</details>

<a id="connect"></a>

### Already Have a Running Cluster

1. Open **MongoDB Clusters → Add Cluster**. Enter the endpoint of a primary or secondary, the MongoDB username, and the authentication database.
2. Click **Test & Save Cluster**. Open **Overview** and verify the replica set name, member addresses, and current primary.
3. To manage services on a member, click its node on the topology diagram and configure SSH for that VPS. SSH profiles are bound to machines, so they remain valid even after a primary election.

<a id="bootstrap"></a>

### Have a Fresh VPS and Want to Build a Cluster

1. In **Machines**, add the public IP, SSH port, and VPS account. SSH password is the default method, with key/agent also supported. Installation tasks require root or appropriate sudo privileges.
2. Choose **New VPS → New Cluster**. Select the MongoDB branch, port, replica set name, and the database admin account to create.
3. Review the plan and execute. Manager installs packages, generates the keyfile, configures the service, and initializes the replica set. Once **Overview** shows a **PRIMARY** member, the cluster is ready to add Secondaries.

<a id="secondary"></a>

### Adding a VPS as a Secondary

Open the target workspace. If the machine profile is already saved, click **Add as Secondary** on that VPS row. Otherwise, open **Replica Set → Add Secondary**. Choose the workflow matching the current state of the MongoDB port on the target VPS:

| Target VPS State | Action in Manager |
| --- | --- |
| MongoDB not installed or port free | **Prepare via SSH**. Manager checks versions, fetches the keyfile from the current primary, and provisions the instance on the target VPS. Both hosts require SSH profiles. |
| Already running matching replica set & keyfile | **Add via MongoDB**. Enter the prepared node's endpoint and use cluster admin credentials. |
| Empty standalone occupying the target port | In the SSH flow, enable **Stop empty standalone to reuse port**. Manager verifies PID, loopback listener, databases, and version branch before stopping the old service. The new instance uses a dedicated data directory. |

Check **Votes** and **Priority** before confirming. New secondaries default to **1 / 1**. Monitor the task until the node reaches **SECONDARY**. If the task reports that the member was added and is syncing, open **Replica Set** to track replication progress.

<a id="manual"></a>

## Screen-by-Screen Manual

| Sidebar Page | Primary Purpose |
| --- | --- |
| [Overview](#overview), [MongoDB Clusters](#clusters) | Switch workspaces, monitor topology, add or edit cluster profiles |
| [Machines](#machines), [Replica Set](#replica) | Administer VPS hosts over SSH, add/remove members, configure voting & write concern |
| [Users & Roles](#users), [Data](#data) | Create database users, browse collections, and edit documents |
| [Backup & Restore](#backup) | Run partial or full cluster backups, browse archives, schedule jobs, and choose restore targets |
| [Settings](#settings), [Diagnostics](#diagnostics) | Edit connections, configure SSH, inspect MongoDB and OS services |
| [Versions & Upgrades](#upgrade), [Task History](#jobs) | Run preflight checks, choose upgrade scope, and track per-VPS progress |

<a id="overview"></a>

### Overview

Select a workspace in the sidebar. The topology diagram reflects the live roles reported by MongoDB. Click a node to jump to its VPS row in **Machines**, or double-click a name to edit its display label—custom labels make it easy to track each VPS across primary failovers.

Status, member, lag, and backup cards link directly to their management views. **Recent Activity** lets you reopen recent tasks to inspect results. After adding a node, verify both its **SECONDARY** role and health status in the member table.

<a id="clusters"></a>

<details>
<summary>Overview UI and live cluster status</summary>

![MongoDB Manager Overview](previews/mongodb-manager/web-preview.webp)

![API Express Live Cluster Status](previews/mongodb-manager/api-express-live.webp)

</details>

### MongoDB Clusters

Each profile stores a display name, seed list, replica set name, authentication database, and TLS options. The seed can point to a primary or secondary, and the replica set name can be left blank for auto-detection on connect. When TLS is enabled, provide the CA path on the **Manager host** if using a custom CA.

- **Test Connection** checks the cluster with the entered fields. **Test & Save Cluster** saves the profile and declared VPS links, and fetches hostnames for auto-named machines.
- **Edit Connection** updates endpoints, credentials, or TLS settings. **Delete Profile** removes the saved connection from Manager (to change actual cluster membership, use **Remove** on the replica set member).
- **SSH for All Clusters** lets you mark VPS hosts that genuinely share credentials. Saving updates Manager's stored credentials; Linux passwords on the VPS itself only change when an administrator changes them on that VPS.

![MongoDB Clusters page in the demo workspace](previews/mongodb-manager/guide-clusters-en.webp)

<a id="machines"></a>

### Machines

Add a VPS with its **Public IP** or public DNS, **MongoDB port** (typically 27017), **SSH user**, and **SSH port** (typically 22). If SSH uses a different host than the MongoDB endpoint, expand **Separate SSH Address**. Verify **Service Name** when multiple instances share one VPS so it points to the right systemd unit.

| Action | Outcome & What to Check |
| --- | --- |
| Fetch Names from VPS | Reads hostnames via SSH for workspace machines. Custom names can be set in **Edit**. |
| Check | Runs environment checks on that specific VPS row, reporting MongoDB tools and active services. |
| View Logs | Opens the systemd journal for the profiled service—useful when install, startup, or node prep fails. |
| Service | Start, stop, restart, enable, or disable boot autostart. Stopping the service drops active connections to that instance. |
| Add as Secondary / Arbiter | Opens the form prefilled with the selected VPS. Non-member hosts appear below current members. |
| Remove | Checks quorum, verifies the process, stops the service, disables autostart, and removes membership—preserving the SSH profile and data for future re-addition. Step down a primary first. |
| Delete | Removes the VPS profile from Manager after re-checking service status. |

SSH supports both passwords and keys/agents. With passwords, Manager pins the host key on first connection. If a host key changes, verify the fingerprint from the VPS console and update it via **Verify SSH Key**. When running Manager under systemd, SSH uses the home directory and `known_hosts` of the service user.

![Machines view with per-VPS actions](previews/mongodb-manager/guide-machines-en.webp)

<a id="replica"></a>

### Replica Set

**PRIMARY** accepts writes. **SECONDARY** replicates data and can stand for election if eligible. **ARBITER** votes in elections without storing application data. The **Members** table displays endpoints and voting settings for review before editing.

- **Votes, Priority, Hidden.** Votes accept `0` or `1`. Priority `0` excludes a node from primary elections. Hidden nodes or nodes with `Votes = 0` must have Priority `0`. Default Secondary: `Votes = 1, Priority = 1`. Arbiter: `Votes = 1, Priority = 0`.
- **Switch Primary / Step Down Primary.** Let MongoDB elect automatically or target a healthy voting secondary with positive priority. Manager verifies replication lag and quorum before stepping down. Confirm the new **PRIMARY** endpoint afterward; writes may pause briefly during election.
- **Convert to SECONDARY / ARBITER.** Confirm the target endpoint and role in the modal. Role conversion stops the service on the selected VPS and re-adds it with a fresh data directory. Converting to Secondary requires initial sync—ensure sufficient free disk space first.
- **Write Concern.** Set the cluster's default write acknowledgment level. With `w=1`, the primary acknowledges writes; with `majority`, acknowledgment depends on the majority of voting data-bearing members. In a Primary + Secondary + Arbiter topology, both data nodes must be available for `majority` writes.

![Member table, voting settings, and Replica Set actions](previews/mongodb-manager/guide-replica-en.webp)

<a id="users"></a>

### Users & Roles

**Create User** requires a username, password, authentication database, and role. For application accounts, choose the app database with `read`, `readWrite`, or `dbAdmin`. The form uses `admin` for `backup`, `clusterMonitor`, and `root` roles.

The table identifies each user by both **username and authentication database**. Click **Change Password** on the matching row; if it's the active connection user, Manager updates its stored profile password once MongoDB accepts the change. **Save Password** lets you store an existing account's known password encrypted after verification. The eye icon reveals the saved value. **Delete** revokes the user in the selected authentication database.

![User list, auth database, roles, and password actions](previews/mongodb-manager/guide-users-en.webp)

<a id="data"></a>

### Data

1. Select a database and open **Collections** (database lists, collections, and first-page documents are pre-warmed and cached locally via stale-while-revalidate for instant tab switching). Filter collections by name in the left panel, drag the divider to resize, or collapse the panel for more document space.
2. Choose **Compact Table** to compare rows or **Detailed** to inspect nested structures, with 5, 10, or 25 documents per page. Scroll inside the viewport and use pagination controls. Open **Indexes** to inspect index names and keys.
3. To filter, enter a field path and value—for example, `metadata.sequence` with `42` matches a number, while `"42"` matches a string. For ObjectIds, use Extended JSON such as `{"$oid":"507f1f77bcf86cd799439011"}`.
4. Open a document, click a value to edit inline, and click **Save**, or use **Edit JSON** for multi-field edits. When inserting a document, omit `_id` to let MongoDB generate one; when updating, preserve `_id`.
5. **Backup Collection** prefills the active database and collection. **Delete** inside the document modal deletes a single document; **Drop Database** in the database list drops the selected application database.

![Data Explorer open to a collection with filter and document list](previews/mongodb-manager/guide-data-en.webp)

<a id="backup"></a>

## Backup & Restore

The **Backup Host** runs Database Tools and stores archives at `/var/backups/mongodb-manager`. The **Restore Target** is the MongoDB instance receiving data. These can reside on two different VPS hosts.

1. **Create Backup.** In the source workspace, open **Backup & Restore**, select a backup host and scope: full replica set with oplog, all application databases, specific databases, or individual collections. Selected databases are dumped sequentially.
2. **Inspect Backup.** In **Backups**, verify ID, timestamp, source, and scope. Click **Browse Data** to inspect collections inside an archive.
3. **Restore.** Click **Restore** on a backup row and pick a target cluster or writable standalone endpoint. Double-check the target database and destination before enabling collection replacement.
4. **Scheduled Backups.** Open **Backup Schedules**, pick a scope and cron schedule (for example, `0 2 * * *` runs daily at 02:00 Vietnam time while Manager is running). **Sync Now** creates a fresh backup and performs a one-time restore into an independent cluster.

### Reading & Verifying Backups

On each row, use **Backup ID**, timestamp, scope, and backup host name to identify the exact snapshot. Two VPS hosts may both have `/var/backups/mongodb-manager` containing different archives—if the list is empty or missing a manifest, verify the selected backup host before restoring.

- **Browse Data** lists collections inside the archive. For partial backups, **From Another Backup** indicates collections read from another snapshot of the same source—check timestamps before validating data.
- **Re-backup** creates a new snapshot. **Delete** removes the archive from its storage host. The restore history column tracks successful restores and targets.
- **Restore** validates checksums before writing. On duplicate-key errors, check if the target already contains data. For collection backups, Manager can compare BSON, options, and indexes to detect an identical already-restored collection. Only enable collection replacement if you intend to discard existing target data.
- **Backup Schedules** are scoped per workspace. Once enabled, verify the next scheduled run in the UI. **Pause Schedule** halts future runs. Schedules continue running in the background as long as the Manager process stays alive, and each run is logged in **Task History**.

![Backup & Restore page with storage host selector and archive list](previews/mongodb-manager/guide-backup-en.webp)

<a id="settings"></a>

## Workspace Settings

Open **Settings** to review cluster name, seed list, replica set, username, auth database, and TLS. **Connection String** displays the workspace URI. **Edit Connection** opens the current profile. **SSH for Current Cluster** applies SSH credentials to checked machines; newly added VPS hosts are configured individually.

The account under **Edit Admin Account** is used for web login. When changing username or password, enter your current Manager password, save, sign in again, and store the new recovery code. The entire system (Landing Page, `/login`, MongoDB Manager, and ZM VPS Manager) automatically detects the OS/browser language (showing Vietnamese for `vi`/`vi-VN`, and English otherwise) and allows manual switching at any time.

![Workspace Settings with MongoDB profile and cluster SSH](previews/mongodb-manager/guide-settings-en.webp)

<a id="diagnostics"></a>

<details>
<summary>Cluster and per-VPS SSH connections</summary>

![Cluster SSH Profile](previews/mongodb-manager/cluster-ssh-preview.webp)

![SSH List Across Clusters](previews/mongodb-manager/ssh-all-clusters.webp)

![SSH Password Authentication Config](previews/mongodb-manager/ssh-password-preview.webp)

</details>

## Symptom-Based Diagnostics

| Symptom | Check in Manager |
| --- | --- |
| MongoDB is running but Manager cannot connect | **Diagnostics → Test Connection**. Inspect per-endpoint results and verify public IP, port, TLS, and auth database. |
| Arbiter reports limited version read permissions | Check role via `hello` and check the version source in the VPS table—binary versions on the VPS may still be readable via SSH. |
| `mongod` fails to start | **Machines → Service → Diagnose Service**. Inspect systemd state, PID, listeners, and journal. If MongoDB writes a custom log file, check `systemLog.path`. |
| Port occupied when adding a Secondary | Check process name, PID, and bind address. If it's an empty standalone on loopback, see the option in [Adding a Secondary](#secondary). |
| Incorrect keyfile permissions | On a stopped Manager-managed instance, choose **Fix Keyfile Permissions & Start Instance**. Manager verifies the unit, config, and owner before setting mode `0400` and starting. |
| Low disk space or WiredTiger error signs | Check `dbPath` and log locations. Keep a recoverable copy before modifying storage; the service page provides diagnostic output for admins. |

![Three diagnostic checks: MongoDB connectivity, VPS environment, and service logs](previews/mongodb-manager/guide-diagnostics-en.webp)

<a id="upgrade"></a>

## Version Checks & Upgrades

Open **Versions & Upgrades**, select a VPS, and click **Re-check**. SSH and MongoDB results appear per section. Check the **Details** column to see whether the version came from the endpoint, local binary, or planned branch. The table also shows CPU, RAM, and root disk usage.

The three buttons **Upgrade Ubuntu**, **Upgrade MongoDB**, and **Upgrade Both** open upgrade plans for the selected machine. Before upgrading a data-bearing node, verify quorum and prepare a restore-tested backup. Track package installation, reboots, and post-upgrade checks in **Task History**.

<details>
<summary>Preview VPS selection and the three upgrade actions</summary>

![Ubuntu and MongoDB check on a VPS in demo mode](previews/mongodb-manager/guide-upgrade-en.webp)

</details>

<details>
<summary>Choosing actions and checking versions on a VPS</summary>

![Separate Ubuntu and MongoDB upgrade buttons](previews/mongodb-manager/upgrade-actions.webp)

![Upgrade both on selected machine](previews/mongodb-manager/upgrade-both.webp)

![Release catalog](previews/mongodb-manager/release-catalog.webp)

![Ubuntu and MongoDB compatibility check](previews/mongodb-manager/ubuntu-compatibility.webp)

![Status when MongoDB service is stopped](previews/mongodb-manager/compatibility-stopped.webp)

</details>

### Reviewing the Plan Before Upgrading

**Preflight Check** inspects the MongoDB version, FCV, and cluster health. For **Upgrade Ubuntu**, review the current release, target release, LTS hops, architecture, and available MongoDB packages in the repo. For **Upgrade MongoDB**, review the target branch, package version, service, node role, and FCV requirements. **Upgrade Both** plans OS and MongoDB upgrades together on the selected VPS. Always preview the plan before confirming execution.

During an Ubuntu upgrade, monitor active packages and the VPS reboot wait phase. Once the machine returns, run **Re-check** to verify Ubuntu release, binary version, service status, and MongoDB role. For rolling cluster upgrades, wait for each node to return to a healthy state before moving to the next.

<details>
<summary>Selecting target and reviewing Ubuntu upgrade plan</summary>

![Select target Ubuntu release](previews/mongodb-manager/upgrade-ubuntu-dialog.webp)

![Ubuntu upgrade path](previews/mongodb-manager/ubuntu-upgrade.webp)

![Ubuntu-only upgrade plan](previews/mongodb-manager/ubuntu-only-plan.webp)

![Preflight check before Ubuntu upgrade with MongoDB service stopped](previews/mongodb-manager/ubuntu-service-inactive.webp)

</details>

<details>
<summary>Selecting branch and reviewing MongoDB upgrade plan</summary>

![Select MongoDB branch](previews/mongodb-manager/upgrade-mongo-dialog.webp)

![Preview MongoDB upgrade plan](previews/mongodb-manager/mongodb-upgrade-plan.webp)

![MongoDB package version when service is stopped](previews/mongodb-manager/mongodb-inactive-current.webp)

</details>

<a id="jobs"></a>

## Task History

Open **Task History → Details** to view the operation name, target VPS or cluster, timestamp, step-by-step logs, and outcome. The modal streams updates while a task runs and can be closed and reopened at any time.

If an operation holds a lock on the same VPS or cluster resource needed by a new action, Manager opens the active task's log instead. Independent work on other VPS hosts can run in parallel. After a failure, check the last completed step before retrying—for example, if membership was already written before a sync timeout, inspect the node in **Replica Set** before adding it again.

![Workspace Task History with status and details button](previews/mongodb-manager/guide-jobs-en.webp)

<details>
<summary>Reopening tasks and tracking package progress</summary>

![Active upgrade monitor](previews/mongodb-manager/active-upgrade-monitor.webp)

![Ubuntu upgrade timing and progress](previews/mongodb-manager/ubuntu-upgrade-progress.webp)

![APT and dpkg activity on VPS](previews/mongodb-manager/upgrade-package-activity.webp)

![APT progress after repository recovery](previews/mongodb-manager/ubuntu-apt-recovery.webp)

</details>

## Operating Manager

- **Migrating the Admin Host.** Back up the entire `.web-data/` directory (or the path configured via `MONGO_MANAGER_DATA`), including databases and encryption keys. Cluster backup archives are stored separately on their designated backup hosts.
- **Packaging.** Run `bash package-web.sh` to build `dist/mongodb-manager-web.tar.gz`. Domain, HTTPS, and service setup steps are documented in the [deployment guide](README_WEB.md).
- **Testing.** After creating the Python environment, run `.venv/bin/python -m pytest -q`. See the [validation log](WEB_VALIDATION.md) for coverage tested on real hosts and VMs.
- **Terminal Usage.** The Bash script suite starts at [menu.sh](menu.sh). CLI node-joining workflows are described in the [replica set join guide](README_JOIN_REPLICA.md).

In the Ubuntu monitor table, the **SSH** row shows the latest connection attempt while the VPS is temporarily unreachable during reboot. Once reconnected, the table updates phase and progress while the log preserves disconnect timestamps for reference.

![Tracking SSH connection during Ubuntu upgrade](previews/mongodb-manager/ubuntu-ssh-status.webp)

If the MongoDB upgrade step detects that `mongod` is not installed on the VPS, click **View Install Plan** to review a fresh install for that host and selected branch.

![MongoDB step on a host without mongod installed](previews/mongodb-manager/mongo-install-required.webp)

**Upgrade MongoDB** and **Upgrade Both** also open active fresh-install tasks on the selected host. The monitor tracks elapsed time, APT/dpkg activity, and download/install progress, displaying per-phase ETAs once APT reports enough progress samples.

![Tracking MongoDB installation](previews/mongodb-manager/mongo-install-progress.webp)

If the plan modal was opened before MongoDB installation began, clicking **View Plan** attaches to the active task even before APT creates the `mongod` service.

![Task downloading packages before mongod service creation](previews/mongodb-manager/mongo-install-service-pending.webp)

**Upgrade MongoDB** reads the installed package version on the VPS even when the unit is masked and `mongod` is stopped. If a reverse proxy returns HTTP 502, the UI displays the Manager connection status.

![Checking MongoDB on linux1929](previews/mongodb-manager/mongo-linux1929-version.webp)

## Updating Documentation

Every feature or UI change is summarized in [CHANGELOG.md](CHANGELOG.md). When updating documentation, save preview screenshots in [previews/](previews/) and use relative links.

### Related Docs & Components

- **Desktop App (macOS & Windows)**: [desktop/](desktop/) — native app packaged with PyInstaller & `pywebview` (`ZM-Manager-macOS.dmg`, `ZM-Manager-Windows.exe`), supporting local execution or connecting to a remote web server.
- **Mobile Apps (iOS & Android)**: [mobile/ios/](mobile/ios/) and [mobile/android/](mobile/android/) — biometric lock (**Face ID** / **Biometric**), multiple server profiles, and Google OAuth login via system browser.
- **Production Deployment & CI/CD**: [README_WEB.md](README_WEB.md), sample Nginx configs in [deploy/](deploy/), GitHub Pages ([.github/workflows/pages.yml](.github/workflows/pages.yml)), and desktop release workflow ([.github/workflows/release-desktop.yml](.github/workflows/release-desktop.yml)).
- **Detailed Changelog**: [CHANGELOG.md](CHANGELOG.md).

## License

Copyright (C) 2026 **manhgdev**

This project is licensed under the **GNU Affero General Public License v3.0 (AGPL-3.0)** — see the [LICENSE](LICENSE) file for details. You are free to view, use, modify, and distribute this software under the terms of AGPL-3.0, provided that any modified versions or network/SaaS deployments also release their complete source code under the same license. Closed-source or proprietary commercial use requires separate written permission from the author.
