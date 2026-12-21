import asyncio
import hashlib
import time
import json
import os
import posixpath
import re
import threading
from concurrent.futures import ThreadPoolExecutor
from contextlib import asynccontextmanager
from datetime import date, datetime, timezone
from pathlib import Path
from uuid import uuid4
from typing import Literal
from .hostname_worker import valid_hostname
from .worker import is_virtual_nic
from . import db_service, deploy_service, deploy_transfer, deploy_worker, firewall_service, oci_cost, oci_firewall, sftp_service, stack_transfer
from .terminal import run_terminal_session

from fastapi import FastAPI, HTTPException, Query, Request, WebSocket
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.responses import FileResponse, RedirectResponse, StreamingResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, ConfigDict, Field, SecretStr
from shared.manager_core.ssh_transport import fingerprint, probe_host_key, enroll_host_key
from shared.manager_core.http import import_ssh_key_response, register_auth
from shared.manager_core.storage_api import register_storage_routes
from shared.manager_core.web_assets import render_html_page
from shared.manager_core.job_slots import Busy, machine_keys
from shared.manager_core.machines import Machine, public_host
from shared.manager_core.store import Store
from shared.manager_core.workspaces import init_app_state, current_workspace_id, use_store
from shared.manager_core.transport import run_worker

ROOT = Path(__file__).resolve().parents[1]
CATALOG = json.loads((ROOT / "manifests/packages.json").read_text())


KITS = json.loads((ROOT / "manifests/kits.json").read_text())
INSTALL = json.loads((ROOT / "manifests/install.json").read_text())


class ImportedSshKey(BaseModel):
    filename: str = Field(default="id_key", max_length=128)
    content: str = Field(min_length=1, max_length=65536)


class BatchSshUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    machine_ids: list[str] = Field(min_length=1, max_length=100)
    user: str | None = Field(default=None, max_length=64)
    port: int | None = Field(default=None, ge=1, le=65535)
    ssh_auth: Literal["password", "key"] = "password"
    ssh_password: str | None = Field(default=None, max_length=256, repr=False)
    identity: str = Field(default="", max_length=256)


class WebsiteConfig(BaseModel):
    gzip: bool = False
    brotli: bool = False
    cache: bool = False
    allow_ips: str = Field(default="", max_length=2048)
    auth_file: str = Field(default="", max_length=512)
    cors: str = Field(default="", max_length=512)
    headers: str = Field(default="", max_length=4096)
    rate: int = Field(default=0, ge=0, le=10000)
    kind: str = "proxy"
    backend: str = Field(default="", max_length=2048)
    directory: str = Field(default="", max_length=1024)
    redirect: str = Field(default="", max_length=1024)
    location: str = Field(default="/", max_length=512)
    algorithm: str = "round-robin"
    names: list[str] = Field(default_factory=list, max_length=100)
    domain: str = Field(default="", max_length=253)
    port: int = Field(default=3000, ge=1, le=65535)
    save_dir: Literal["conf.d", "sites-available"] = "conf.d"
    conf_name: str = Field(default="", max_length=120)
    raw_conf: str = Field(default="", max_length=250000)


class Operation(WebsiteConfig):
    container: str = Field(default="", max_length=64)
    filename: str = Field(default="", max_length=4096)
    pull: bool = False
    name: str = Field(default="", max_length=100)
    target: str = Field(default="", max_length=512)
    force_https: bool = False
    http2: bool = False
    http3: bool = False
    source: str = Field(default="", max_length=250000)
    file_id: str = Field(default="", max_length=64)
    snapshot: str = Field(default="", max_length=50)
    revision: str = Field(default="", max_length=64)
    operation: str = "save"
    method: str = "http"
    email: str = Field(default="", max_length=254)
    token: str = Field(default="", max_length=256, repr=False)
    packages: list[str] = Field(default_factory=list, max_length=len(CATALOG))
    websites: list[WebsiteConfig] = Field(default_factory=list, max_length=50)
    sites: list[dict] = Field(default_factory=list, max_length=100)
    overwrite: bool = False
    update_renewal: bool = True


class BatchOperation(BaseModel):
    machines: list[str] = Field(min_length=1, max_length=100)
    operation: Operation


def now():
    return datetime.now(timezone.utc).isoformat()


def worker(machine, action, params, emit):
    if action=="hostname":
        return run_worker(machine,ROOT/"backend/hostname_worker.py",{"params":params},True,emit)
    if action.startswith("git-"):
        params = dict(params)
        secret = params.pop("passphrase", None)
        if secret:
            params["passphrase"] = secret.get_secret_value()
        return run_worker(machine, ROOT/"backend/git_worker.py",
                          {"action": action[4:], "params": params}, action in {"git-install","git-update"}, emit)
    if action.startswith("fw-"):
        return run_worker(machine,ROOT/"backend/firewall_worker.py",{"action":action,"params":params},True,emit)
    if action.startswith("docker-"):
        return run_worker(machine,ROOT/"backend/docker_worker.py",{"action":action,"params":params},True,emit)
    if action.startswith("db-"):
        return run_worker(machine, ROOT / "backend/db_worker.py", {"action": action, "params": params}, True, emit)
    if action.startswith("stack-"):
        import getpass
        params = dict(params, login_user=machine["user"] if machine["mode"] == "ssh" else getpass.getuser())
        return run_worker(machine, ROOT / "backend/stack_worker.py", {"action": action, "params": params}, True, emit)
    if action.startswith("deploy-"):
        import getpass
        params = dict(params, login_user=machine["user"] if machine["mode"] == "ssh" else getpass.getuser())
        return run_worker(machine, ROOT / "backend/deploy_worker.py", {"action": action, "params": params}, True, emit)
    if action in {"overview","install","uninstall"}:
        import getpass
        params=dict(params,entries=INSTALL,login_user=machine["user"] if machine["mode"]=="ssh" else getpass.getuser())
    return run_worker(
        machine,
        ROOT / "backend/worker.py",
        {"action": action, "params": dict(params, catalog=list(CATALOG))},
        action in {"native-install", "install", "uninstall", "maintain", "service-control", "site", "sites", "upsert-subpath", "inventory", "detail", "logs", "apply", "diff", "check", "repair-link", "lifecycle", "rename-file", "ssl-status","external-certificate","renew-ssl","renew-test","ssl-renew-enable","ssl-renew-test","cloudflare-token"},
        emit,
    )


class ConnectionTest(Machine):
    expected: str = ""
    machine_id: str = Field(default="", max_length=64)
    auto_trust: bool = False


class HostnameChange(BaseModel):
    hostname: str = Field(min_length=1,max_length=63)
    expected: str = Field(min_length=1,max_length=64)
    confirmed: Literal[True]


GIT_ACTIONS = {
    "restore-public": "Khôi phục public key", "import": "Thêm public key", "install": "Cài Git & OpenSSH", "update": "Cập nhật Git & OpenSSH",
    "identity": "Cấu hình Git", "create": "Tạo SSH key", "load": "Nạp SSH key",
    "delete": "Xóa SSH key", "alias": "Thêm SSH alias", "unalias": "Gỡ SSH alias",
    "test": "Kiểm tra SSH đến Git provider",
}


class GitOperation(BaseModel):
    public_key: str = Field(default="", max_length=16384)
    name: str = Field(default="", max_length=64)
    username: str = Field(default="", max_length=128)
    email: str = Field(default="", max_length=254)
    kind: Literal["ed25519","rsa"] = "ed25519"
    passphrase: SecretStr = Field(default=SecretStr(""), max_length=1024)
    fingerprint: str = Field(default="", max_length=128)
    alias: str = Field(default="", max_length=64)
    provider: Literal["github.com","gitlab.com","bitbucket.org"] = "github.com"


class FirewallChange(BaseModel):
    op: Literal["open", "close", "enable", "install"] = "open"
    port: str = Field(default="", max_length=20)
    protocols: list[Literal["tcp", "udp"]] = Field(default_factory=lambda: ["tcp"], max_length=2)
    source: str = Field(default="", max_length=64)
    layers: list[Literal["ufw", "oci"]] = Field(default_factory=lambda: ["ufw"], max_length=2)
    oci_target: str = Field(default="auto", max_length=200)
    fallback_host: bool = False


class OciAccount(BaseModel):
    name: str = Field(min_length=1, max_length=80)
    auth: Literal["api_key", "instance_principal"] = "api_key"
    region: str = Field(max_length=64)
    tenancy: str = Field(default="", max_length=256)
    user: str = Field(default="", max_length=256)
    fingerprint: str = Field(default="", max_length=128)
    private_key: SecretStr = Field(default=SecretStr(""), max_length=16384)
    passphrase: SecretStr = Field(default=SecretStr(""), max_length=1024)


class RecurringExpense(BaseModel):
    name: str = Field(min_length=1, max_length=100)
    amount: float = Field(gt=0, le=1e15)
    currency: Literal["USD", "VND"]
    months: int = Field(ge=1, le=120)
    due: date


class CostSettings(BaseModel):
    plan: Literal["unknown", "free", "paid", "custom"] = "unknown"
    rate: float = Field(default=26300, gt=0, le=1e7)
    cpu: int = Field(default=1500, gt=0, le=10000000)
    ram: int = Field(default=9000, gt=0, le=100000000)
    items: list[RecurringExpense] = Field(default_factory=list, max_length=100)


class OciLink(BaseModel):
    account_id: str = Field(min_length=1, max_length=64)
    region: str = Field(default="", max_length=64)


class PasswordChange(BaseModel):
    password: SecretStr = Field(min_length=1,max_length=1024)
    enable: bool = False
    set_root: bool = False


class SysUserAction(BaseModel):
    op: Literal["create", "update", "delete"]
    username: str = Field(min_length=1, max_length=32)
    password: str = Field(default="", max_length=1024)
    shell: str = Field(default="", max_length=64)
    home: str = Field(default="", max_length=256)
    groups: list[str] | None = None
    sudo: bool = False
    nopasswd: bool = False
    locked: bool | None = None
    ssh_keys: list[str] | None = None
    remove_home: bool = False


class StorageMountAction(BaseModel):
    op: Literal["mount", "unmount", "format", "partition"]
    device: str = Field(min_length=1, max_length=128)
    mountpoint: str = Field(default="", max_length=256)
    fstype: str = Field(default="ext4", max_length=16)
    persist_fstab: bool = True
    remove_fstab: bool = False
    confirm_device: str = Field(default="", max_length=128)
    owner: str = Field(default="", max_length=32)
    group: str = Field(default="", max_length=32)
    mode: str = Field(default="755", max_length=8)


class PathPermissionsAction(BaseModel):
    path: str = Field(min_length=1, max_length=512)
    create: bool = False
    owner: str = Field(default="", max_length=32)
    group: str = Field(default="", max_length=32)
    mode: str = Field(default="", max_length=8)
    recursive: bool = False
    set_root: bool = False


def account_call(machine, action, params=None, emit=lambda _:None):
    return run_worker(dict(machine,strict_key=True,fresh_key=True),ROOT/"backend/account_worker.py",
                      {"action":action,"params":params or {}},action!="identity",emit)


def account_info(machine):
    if machine["mode"]!="ssh":
        raise ValueError("Chọn VPS kết nối qua SSH.")
    identity = account_call(machine,"identity")
    if identity["user"]!=machine["user"] or not identity["connection"]:
        raise ValueError("User SSH thực tế khác với hồ sơ.")
    policy = account_call(machine,"policy",identity) if identity["sudo"] else {}
    return dict(identity,**policy,host=machine["host"],port=machine["port"],auth=machine.get("ssh_auth","key"))


def register(app):
    def verify_restart(store, job, machine):
        check = job["restart_check"]
        message = "Chưa xác minh được ZM Manager sau khi khởi động lại. Kiểm tra dịch vụ trên VPS."
        success = False
        while time.time() < check["deadline"]:
            if app.state.stop.is_set():
                return  # The same runner will continue verification after startup.
            try:
                state = worker(machine, "deploy-verify-restart", {
                    "token": job["id"], "port": check["port"]}, lambda _: None)["state"]
            except Exception:
                state = "waiting"
            if state == "ready":
                message = "ZM Manager đã khởi động lại và phản hồi kiểm tra HTTP."
                success = True
                break
            if state == "failed":
                message = "Tiến trình khởi động lại ZM Manager báo lỗi."
                break
            app.state.stop.wait(3)
        job.update(status="succeeded" if success else "failed", finished_at=now())
        if not success:
            job["error"] = message
        job["events"].append({"time": now(), "message": message})
        store.save("jobs", job, job["id"])
        store.update_fields("vps-apps", check["app_id"], {"last_status": job["status"]},
                            expected={"last_job_id": job["id"]})

    def recover_vps_job(store, ws_id, job):
        if not app.state.slots.owns_recovery(store, job):
            return
        if job.get("restart_check") and job["action"] == "vps_deploy-run":
            try:
                machine = store.get("machines", job["machine_id"])
                app.state.slots.reserve(job["id"], set(), machine_keys(machine), job_id=job["id"], store=store)
            except (KeyError, Busy):
                pass
            else:
                def resume():
                    try:
                        with use_store(store, ws_id):
                            job.update(app.state.slots.identity())
                            store.save("jobs", job, job["id"])
                            verify_restart(store, job, machine)
                    finally:
                        app.state.slots.release(job["id"])
                app.state.pool.submit(resume)
                return
        job.update(status="interrupted", finished_at=now(), error="Tiến trình trên máy thực thi đã dừng. Kiểm tra VPS trước khi chạy lại.")
        store.save("jobs", job, job["id"])

    app.state.recover_vps_job = recover_vps_job

    def record(kind, ident):
        try:
            return app.state.store.get(kind, ident)
        except KeyError:
            raise HTTPException(404, "Không tìm thấy mục đã chọn.") from None

    def _require_non_admin_ssh_policy(request: Request, *, mode: str, host: str = "", ssh_auth: str = "key", identity: str = ""):
        if not app.state.auth.enabled:
            return
        session = getattr(request.state, "session", None)
        if session and session.get("role") == "admin":
            return
        if mode == "local":
            raise HTTPException(403, "Chỉ Admin mới có quyền sử dụng máy chủ cục bộ (local).")
        try:
            public_host(host)
        except ValueError:
            raise HTTPException(403, "Chỉ Admin mới có quyền kết nối tới địa chỉ nội bộ hoặc localhost.") from None
        if ssh_auth == "key" and not (identity or "").strip().startswith("db://ssh-keys/"):
            raise HTTPException(403, "Tài khoản không phải Admin phải import SSH private key riêng (không dùng khóa SSH của máy chủ).")

    @app.post("/api/vps/connection-test")
    def test_connection(body: ConnectionTest, request: Request):
        _require_non_admin_ssh_policy(
            request,
            mode=body.mode,
            host=body.host,
            ssh_auth=body.ssh_auth,
            identity=body.identity,
        )
        machine = body.model_dump(exclude={"expected", "machine_id", "auto_trust"})
        if machine.get("mode") == "ssh" and machine.get("ssh_auth") == "password" and not machine.get("ssh_password"):
            if body.machine_id:
                machine["ssh_password"] = record("machines", body.machine_id).get("ssh_password") or ""
            if not machine.get("ssh_password"):
                raise HTTPException(422, "Thiếu mật khẩu SSH.")
        try:
            if body.auto_trust and not body.expected:
                enroll_host_key(machine, fingerprint(probe_host_key(machine)))
                return account_info(machine)
            if not body.expected:
                return {"fingerprint":fingerprint(probe_host_key(machine))}
            enroll_host_key(machine,body.expected)
            return account_info(machine)
        except (RuntimeError,ValueError,OSError) as exc:
            raise HTTPException(422,str(exc)) from None

    @app.get("/api/vps/machines/{ident}/account")
    def account(ident: str):
        try:
            return account_info(record("machines",ident))
        except (RuntimeError,ValueError,OSError) as exc:
            raise HTTPException(422,str(exc)) from None

    def sysadmin_call(machine, action, params=None):
        payload = dict(params or {}, current_user=machine.get("user") or "root")
        return run_worker(machine, ROOT / "backend/sysadmin_worker.py",
                          {"action": action, "params": payload}, True, lambda _: None)

    @app.get("/api/vps/machines/{ident}/sysadmin")
    def sysadmin_overview(ident: str):
        try:
            return sysadmin_call(record("machines", ident), "overview")
        except (RuntimeError, ValueError, OSError) as exc:
            raise HTTPException(422, str(exc)) from None

    @app.post("/api/vps/machines/{ident}/users")
    def sysadmin_users(ident: str, body: SysUserAction):
        try:
            action = {"create": "user_create", "update": "user_update", "delete": "user_delete"}[body.op]
            return sysadmin_call(record("machines", ident), action, body.model_dump())
        except (RuntimeError, ValueError, OSError) as exc:
            raise HTTPException(422, str(exc)) from None

    @app.post("/api/vps/machines/{ident}/storage/mount")
    def sysadmin_storage_mount(ident: str, body: StorageMountAction):
        try:
            return sysadmin_call(record("machines", ident), "storage_mount", body.model_dump())
        except (RuntimeError, ValueError, OSError) as exc:
            raise HTTPException(422, str(exc)) from None

    @app.post("/api/vps/machines/{ident}/storage/permissions")
    def sysadmin_storage_permissions(ident: str, body: PathPermissionsAction):
        try:
            return sysadmin_call(record("machines", ident), "path_permissions", body.model_dump())
        except (RuntimeError, ValueError, OSError) as exc:
            raise HTTPException(422, str(exc)) from None

    @app.websocket("/api/vps/machines/{ident}/terminal")
    async def machine_terminal(websocket: WebSocket, ident: str, cols: int = 100, rows: int = 30, workspace_user: str = ""):
        auth = app.state.auth
        if not auth.allowed_request(websocket):
            await websocket.close(code=4403)
            return
        origin = (websocket.headers.get("origin") or "").strip()
        if origin:
            from urllib.parse import urlsplit
            origin_netloc = urlsplit(origin).netloc.lower()
            host_netloc = (websocket.headers.get("host") or "").lower()
            if origin_netloc != host_netloc or (auth.origin and origin.rstrip("/").lower() != auth.origin.rstrip("/").lower()):
                await websocket.close(code=4403)
                return
        session = await asyncio.to_thread(auth.session, websocket) if auth.enabled else None
        if auth.enabled and session is None:
            await websocket.close(code=4401)
            return
        ws_id = session.get("workspace_id", "default") if session else "default"
        if session and workspace_user and workspace_user != session["user_id"]:
            target = await asyncio.to_thread(auth.get_user, workspace_user)
            if not target or not auth.can_access_workspace(session, target):
                await websocket.close(code=4403)
                return
            ws_id = target.get("workspace_id", "default")
        ws_store = app.state.workspaces.get_store(ws_id) if hasattr(app.state, "workspaces") else app.state.store
        with use_store(ws_store, ws_id):
            try:
                machine = await asyncio.to_thread(ws_store.get, "machines", ident)
            except KeyError:
                await websocket.close(code=4404)
                return
            if machine.get("mode") == "local" and auth.enabled and (not session or session.get("role") != "admin"):
                await websocket.close(code=4403)
                return
            await websocket.accept()
            await run_terminal_session(websocket, machine, cols=cols, rows=rows, store=ws_store)

    @app.post("/api/vps/machines/{ident}/password",status_code=202)
    def password_change(ident: str,body: PasswordChange):
        machine=record("machines",ident)
        if machine["mode"]!="ssh":
            raise HTTPException(422,"Chỉ hỗ trợ đặt mật khẩu cho máy kết nối SSH.")
        return queue_job(ident,"password",body,machine)

    @app.post("/api/vps/machines/{ident}/hostname",status_code=202)
    def change_hostname(ident: str,body: HostnameChange,request: Request):
        if not valid_hostname(body.hostname):
            raise HTTPException(422,"Hostname không hợp lệ.")
        return queue_job(ident,"hostname",body,record("machines",ident),actor=request.state.session["username"])

    @app.get("/api/vps/machines")
    def machines():
        overviews = {ov["id"]: (ov.get("data") or {}) for ov in app.state.store.all("vps-overviews")}
        return [
            {
                "id": m["id"],
                "name": m["name"],
                "host": m.get("host") or "localhost",
                "user": m.get("user") or "",
                "mode": m.get("mode") or "ssh",
                "os": m.get("os") or overviews.get(m["id"], {}).get("os") or "",
            }
            for m in sorted(app.state.store.all("machines"), key=lambda x: bool(x.get("profile_id")))
        ]

    def public_machine(value):
        value = dict(value)
        value["has_ssh_password"] = bool(value.pop("ssh_password", None))
        return value

    @app.get("/api/vps/seeds")
    def seeds():
        out = []
        for prof in app.state.store.all("profiles"):
            for seed in prof.get("seeds") or []:
                out.append({"cluster": prof.get("name", ""), "seed": seed})
        return out

    @app.get("/api/vps/servers")
    def servers():
        return [public_machine(m) for m in app.state.store.all("machines")]

    @app.get("/api/vps/clusters")
    def clusters():
        return [{"id": p["id"], "name": p.get("name", p["id"])} for p in app.state.store.all("profiles")]

    @app.get("/api/vps/nginx-ready")
    def nginx_ready():
        overviews = {ov["id"]: (ov.get("data") or {}) for ov in app.state.store.all("vps-overviews")}
        out = {}
        for m in app.state.store.all("machines"):
            data = overviews.get(m["id"])
            if not data:
                out[m["id"]] = None
                continue
            pkgs = data.get("packages") or {}
            if "nginx" in pkgs:
                out[m["id"]] = bool(pkgs.get("nginx"))
            elif data.get("nginx") == "active":
                out[m["id"]] = True
            else:
                out[m["id"]] = None
        return out

    @app.patch("/api/vps/servers/ssh-batch")
    def batch_update_server_ssh(body: BatchSshUpdate, request: Request):
        unique_ids = list(dict.fromkeys(mid.strip() for mid in body.machine_ids if mid and mid.strip()))
        if not unique_ids:
            raise HTTPException(422, "Chọn ít nhất một máy chủ SSH.")
        clean_user = (body.user or "").strip() if body.user is not None else ""
        if clean_user and not re.fullmatch(r"[A-Za-z0-9_.-]{1,64}", clean_user):
            raise HTTPException(422, "User SSH không hợp lệ.")
        clean_identity = (body.identity or "").strip()
        if body.ssh_auth == "key" and app.state.auth.enabled:
            session = getattr(request.state, "session", None)
            if (not session or session.get("role") != "admin") and not clean_identity.startswith("db://ssh-keys/"):
                raise HTTPException(403, "Tài khoản không phải Admin phải import SSH private key riêng (không dùng khóa SSH của máy chủ).")
        all_machines = app.state.store.all("machines")
        by_id = {m["id"]: m for m in all_machines}
        occupied = {
            (m.get("host"), int(m.get("port", 22))): m["id"]
            for m in all_machines
            if m.get("mode") == "ssh" and m["id"] not in unique_ids
        }
        batch_endpoints = set()
        records = []
        for ident in unique_ids:
            previous = by_id.get(ident)
            if not previous:
                raise HTTPException(404, "Không tìm thấy hồ sơ máy chủ.")
            if previous.get("mode") != "ssh":
                raise HTTPException(422, f"Máy chủ {previous.get('name') or ident} không dùng kết nối SSH.")
            updated = dict(previous)
            if clean_user:
                updated["user"] = clean_user
            if body.port is not None:
                updated["port"] = body.port
            endpoint_key = (updated.get("host"), int(updated.get("port", 22)))
            if endpoint_key in occupied or endpoint_key in batch_endpoints:
                raise HTTPException(422, f"Máy chủ {endpoint_key[0]}:{endpoint_key[1]} bị trùng cổng SSH.")
            batch_endpoints.add(endpoint_key)
            updated["ssh_auth"] = body.ssh_auth
            if body.ssh_auth == "password":
                next_pw = body.ssh_password if (body.ssh_password is not None and body.ssh_password != "") else previous.get("ssh_password", "")
                if not next_pw:
                    raise HTTPException(422, f"VPS {updated.get('name') or updated.get('host')} chưa có mật khẩu SSH.")
                updated["ssh_password"] = next_pw
                updated["identity"] = ""
            else:
                updated["ssh_password"] = ""
                updated["identity"] = clean_identity
            records.append(("machines", updated, ident))
        saved = app.state.store.save_many(records)
        return {"updated": len(saved), "machines": [public_machine(m) for m in saved]}

    @app.patch("/api/vps/servers/{ident}/cluster")
    def set_server_cluster(ident: str, body: dict):
        record("machines", ident)
        profile_id = str((body or {}).get("profile_id") or "").strip()
        if profile_id:
            try:
                app.state.store.get("profiles", profile_id)
            except KeyError:
                raise HTTPException(422, "Không tìm thấy cụm MongoDB.") from None
        return public_machine(app.state.store.update_fields("machines", ident, {"profile_id": profile_id}))

    @app.post("/api/vps/servers/{ident}/reveal-password")
    def reveal_server_password(ident: str):
        machine = record("machines", ident)
        return {"password": machine.get("ssh_password") or ""}

    @app.post("/api/vps/ssh-keys/import")
    def import_ssh_key(body: ImportedSshKey):
        return import_ssh_key_response(app.state.store, body.filename, body.content)

    @app.put("/api/vps/servers/{ident}")
    def edit_server(ident: str, body: Machine, request: Request):
        _require_non_admin_ssh_policy(
            request,
            mode=body.mode,
            host=body.host,
            ssh_auth=body.ssh_auth,
            identity=body.identity,
        )
        previous = record("machines", ident)
        values = body.model_dump()
        next_profile = (body.profile_id or "").strip()
        if next_profile:
            try:
                app.state.store.get("profiles", next_profile)
            except KeyError:
                raise HTTPException(422, "Không tìm thấy cụm MongoDB.") from None
        values.update(profile_id=next_profile, service=previous.get("service", "mongod"))
        if body.mode == "ssh" and body.ssh_auth == "password":
            if body.ssh_password is None:
                values["ssh_password"] = previous.get("ssh_password", "")
            if not values["ssh_password"]:
                raise HTTPException(422, "Thiếu mật khẩu SSH.")
        else:
            values["ssh_password"] = ""
        if body.mode == "ssh" and any(m["id"] != ident and m.get("mode") == "ssh" and m.get("host") == body.host and int(m.get("port", 22)) == body.port for m in app.state.store.all("machines")):
            raise HTTPException(422, f"Máy chủ {body.host}:{body.port} đã tồn tại.")
        return public_machine(app.state.store.save("machines", values, ident))

    @app.delete("/api/vps/servers/{ident}")
    def delete_server(ident: str):
        machine = record("machines", ident)
        if machine.get("profile_id"):
            raise HTTPException(422, "Máy này thuộc một cụm MongoDB. Xóa trong MongoDB Manager để kiểm tra dịch vụ trước.")
        app.state.store.delete("machines", ident)
        app.state.store.delete("vps-overviews", ident)
        app.state.store.delete("vps-traffic", ident)
        app.state.store.delete("oci-links", ident)
        return {"ok": True}

    @app.post("/api/vps/machines", status_code=201)
    def add_machine(body: Machine, request: Request):
        _require_non_admin_ssh_policy(
            request,
            mode=body.mode,
            host=body.host,
            ssh_auth=body.ssh_auth,
            identity=body.identity,
        )
        values = body.model_dump()
        if body.profile_id:
            raise HTTPException(
                422, "Tạo hồ sơ VPS độc lập rồi liên kết trong MongoDB Manager."
            )
        if body.mode == "ssh" and body.ssh_auth == "password" and not body.ssh_password:
            raise HTTPException(422, "Thiếu mật khẩu SSH.")
        if body.mode == "ssh" and any(m.get("mode") == "ssh" and m.get("host") == body.host and int(m.get("port", 22)) == body.port for m in app.state.store.all("machines")):
            raise HTTPException(422, f"Máy chủ {body.host}:{body.port} đã tồn tại.")
        saved = app.state.store.save("machines", values)
        return {"id": saved["id"], "name": saved["name"]}

    overview_locks = {}
    locks_guard = threading.Lock()
    catalog_version = hashlib.sha256(json.dumps([INSTALL,CATALOG],sort_keys=True).encode()).hexdigest()

    def overview_lock(ident):
        with locks_guard:
            return overview_locks.setdefault(ident,threading.Lock())

    @app.get("/api/vps/catalog")
    def catalog():
        return dict(catalog=CATALOG,kits=KITS,groups={key:value["group"] for key,value in INSTALL.items()},
                    dependencies={key:value["deps"] for key,value in INSTALL.items() if value.get("deps")},
                    hidden=[key for key,value in INSTALL.items() if value.get("hidden")])

    @app.get("/api/vps/machines/{ident}")
    def overview(ident: str, refresh: bool = False):
        machine = record("machines", ident)
        signature = [machine.get(k) for k in ("mode","host","port","user","ssh_auth","identity")]
        store = app.state.store
        with overview_lock(ident):
            try:
                cached = store.get("vps-overviews",ident)
            except KeyError:
                cached = None
            if cached and (cached["target"] != signature or cached["catalog_version"] != catalog_version):
                cached = None
            if refresh or not cached:
                try:
                    data = worker(machine,"overview",{},lambda _:None)
                    if machine.get("auto_name") and data.get("host") and data["host"] != machine.get("name"):
                        store.update_fields("machines", ident, {"name": data["host"]})
                    cached = store.save("vps-overviews",dict(target=signature,catalog_version=catalog_version,
                                       checked=time.time(),data=data),ident)
                except (RuntimeError,OSError) as exc:
                    raise HTTPException(422,str(exc)) from None
            active_install=any(j["status"] in {"running","queued"} for j in store.query("jobs", {"machine_id": ident, "action": "vps_install"}, limit=20, newest_first=True))
            return dict(cached["data"], ssh_host=machine.get("host", ""), ssh_port=machine.get("port", 22),
                        ssh_user=machine.get("user", ""), mode=machine.get("mode", "ssh"),
                        active_install=active_install, checked_at=cached["checked"],
                        stale=time.time()-cached["checked"]>=300,
                        **catalog())

    @app.get("/api/vps/machines/{ident}/git/status")
    def git_status(ident: str):
        try:
            return worker(record("machines",ident),"git-status",{},lambda _: None)
        except (OSError, ValueError, RuntimeError) as exc:
            raise HTTPException(422,str(exc)) from None

    @app.post("/api/vps/machines/{ident}/git/{action}", status_code=202)
    def git_change(ident: str, action: str, body: GitOperation):
        if action not in GIT_ACTIONS:
            raise HTTPException(404)
        return queue_job(ident,"git-"+action,body,record("machines",ident))

    @app.get("/api/vps/machines/{ident}/docker/{section}")
    def docker_read(ident: str, section: str, container: str="", filename: str=""):
        if section not in {"status","logs","plan"}:
            raise HTTPException(404)
        try:
            return worker(record("machines",ident),"docker-"+section,{"container":container,"filename":filename},lambda _:None)
        except (OSError,ValueError,RuntimeError) as exc:
            raise HTTPException(422,str(exc)) from None

    @app.post("/api/vps/machines/{ident}/docker/{section}", status_code=202)
    def docker_change(ident: str, section: str, body: Operation):
        if section not in {"container","deploy"}:
            raise HTTPException(404)
        return queue_job(ident,"docker-"+section,body,record("machines",ident))

    def _workspace_subdir(folder_name: str):
        ws_id = current_workspace_id() or "default"
        safe_ws = "".join(c if c.isalnum() or c in "-_" else "_" for c in ws_id)
        d = Path(app.state.workspaces.root_dir) / folder_name / safe_ws
        d.mkdir(parents=True, exist_ok=True)
        return d

    def workspace_bundles_dir():
        return _workspace_subdir("bundles")

    def workspace_deploy_uploads_dir():
        return _workspace_subdir("deploy_uploads")

    async def _receive_chunked_upload(request: Request, target_dir: Path, dest: Path, upload_id: str, offset: int, final: bool, inspector):
        safe_uid = "".join(c for c in (upload_id or "") if c.isalnum() or c in "-_")[:48]
        part_path = (target_dir / f".upload-{safe_uid}.part") if safe_uid else None
        try:
            if part_path is not None:
                mode = "r+b" if (offset > 0 and part_path.exists()) else "wb"
                written = 0
                with part_path.open(mode) as out:
                    if offset > 0:
                        out.seek(offset)
                    async for chunk in request.stream():
                        if chunk:
                            out.write(chunk)
                            written += len(chunk)
                if not final:
                    return {"upload_id": safe_uid, "offset": offset + written}
                part_path.replace(dest)
            else:
                with dest.open("wb") as out:
                    async for chunk in request.stream():
                        if chunk:
                            out.write(chunk)
            return inspector(dest)
        except ValueError as exc:
            if part_path is not None:
                part_path.unlink(missing_ok=True)
            dest.unlink(missing_ok=True)
            raise HTTPException(422, str(exc)) from None
        except Exception as exc:
            if part_path is not None:
                part_path.unlink(missing_ok=True)
            dest.unlink(missing_ok=True)
            raise HTTPException(500, f"Tải lên thất bại: {exc}") from None

    class StackExport(BaseModel):
        pm2_apps: list[str] = Field(default_factory=list, max_length=100)
        compose_projects: list[str] = Field(default_factory=list, max_length=100)
        nginx_files: list[str] = Field(default_factory=list, max_length=100)
        include_ssl: bool = True
        include_mongo: bool = False
        mongo_uri: str = Field(default="", max_length=512, repr=False)
        bundle_name: str = Field(default="", max_length=64)

    class StackDeploy(BaseModel):
        bundle_id: str = Field(min_length=1, max_length=96)
        install_missing: bool = True
        restore_apps: bool = True
        restore_nginx: bool = True
        overwrite_nginx: bool = False
        restore_mongo: bool = True
        mongo_drop: bool = False
        mongo_uri: str = Field(default="", max_length=512, repr=False)
        open_firewall: bool = True

    @app.get("/api/vps/machines/{ident}/stack/scan")
    def stack_scan(ident: str):
        try:
            return worker(record("machines", ident), "stack-scan", {}, lambda _: None)
        except (OSError, ValueError, RuntimeError) as exc:
            raise HTTPException(422, str(exc)) from None

    @app.get("/api/vps/docker/bundles")
    def list_bundles():
        bdir = workspace_bundles_dir()
        items = []
        for p in sorted(bdir.glob("*.tar.gz"), key=lambda x: x.stat().st_mtime, reverse=True):
            try:
                items.append(stack_transfer.inspect_bundle(p))
            except ValueError:
                continue
        return {"bundles": items}

    @app.post("/api/vps/docker/bundles/upload")
    async def upload_bundle(
        request: Request,
        filename: str = Query(default="zm-stack.tar.gz", max_length=128),
        upload_id: str = Query(default="", max_length=64),
        offset: int = Query(default=0, ge=0),
        final: bool = Query(default=True),
    ):
        raw_name = Path(filename or "zm-stack.tar.gz").name
        safe_stem = "".join(c if c.isalnum() or c in "-_" else "-" for c in raw_name.removesuffix(".tar.gz").removesuffix(".tgz"))[:48].strip("-") or "stack"
        bdir = workspace_bundles_dir()
        bundle_id = f"{safe_stem}-{uuid4().hex[:8]}.tar.gz"
        dest = stack_transfer.safe_bundle_path(bdir, bundle_id)
        return await _receive_chunked_upload(request, bdir, dest, upload_id, offset, final, stack_transfer.inspect_bundle)

    @app.get("/api/vps/docker/bundles/{bundle_id}/download")
    def download_bundle(bundle_id: str):
        try:
            path = stack_transfer.safe_bundle_path(workspace_bundles_dir(), bundle_id)
        except ValueError as exc:
            raise HTTPException(422, str(exc)) from None
        if not path.is_file():
            raise HTTPException(404, "Không tìm thấy gói bundle.")
        return FileResponse(path, media_type="application/gzip", filename=path.name)

    @app.delete("/api/vps/docker/bundles/{bundle_id}")
    def delete_bundle(bundle_id: str):
        try:
            path = stack_transfer.safe_bundle_path(workspace_bundles_dir(), bundle_id)
        except ValueError as exc:
            raise HTTPException(422, str(exc)) from None
        if not path.is_file():
            raise HTTPException(404, "Không tìm thấy gói bundle.")
        path.unlink()
        return {"deleted": bundle_id}

    @app.post("/api/vps/machines/{ident}/stack/export", status_code=202)
    def stack_export(ident: str, body: StackExport):
        if not (body.pm2_apps or body.compose_projects or body.nginx_files or body.include_mongo):
            raise HTTPException(422, "Chọn ít nhất một thành phần (PM2, Compose, Nginx hoặc MongoDB) để đóng gói.")
        return queue_job(ident, "stack-export", body, record("machines", ident))

    @app.post("/api/vps/machines/{ident}/stack/deploy", status_code=202)
    def stack_deploy(ident: str, body: StackDeploy):
        try:
            path = stack_transfer.safe_bundle_path(workspace_bundles_dir(), body.bundle_id)
            stack_transfer.inspect_bundle(path)
        except ValueError as exc:
            raise HTTPException(422, str(exc)) from None
        return queue_job(ident, "stack-deploy", body, record("machines", ident))

    def fw_call(machine, emit=lambda _: None):
        return lambda action, params: worker(machine, action, params, emit)

    @app.get("/api/vps/machines/{ident}/firewall")
    def firewall(ident: str):
        machine = record("machines", ident)
        try:
            return firewall_service.status(machine, app.state.store, ident, fw_call(machine))
        except (OSError, ValueError, RuntimeError) as exc:
            raise HTTPException(422, str(exc)) from None

    @app.post("/api/vps/machines/{ident}/firewall/change", status_code=202)
    def firewall_change(ident: str, body: FirewallChange):
        machine = record("machines", ident)
        if body.op != "enable":
            try:
                firewall_service.parse_range(body.port)
                firewall_service.parse_source(body.source)
            except ValueError as exc:
                raise HTTPException(422, str(exc)) from None
        return queue_job(ident, "firewall", body, machine)

    def cost_settings(key):
        try:
            stored = app.state.store.get("oci-cost-settings", key)
            if "plan" not in stored and (stored.get("cpu"), stored.get("ram")) != (1500, 9000):
                stored["plan"] = "custom"
            settings = CostSettings.model_validate(stored)
        except KeyError:
            settings = CostSettings()
        return settings

    def cached_cost(key):
        try:
            report = app.state.store.get("oci-cost-reports", key)["report"]
        except KeyError:
            return None
        return report if report["month"] == now()[:7] else None

    @app.get("/api/vps/machines/{ident}/oci-cost")
    def machine_cost(ident: str):
        record("machines", ident)
        link, account = firewall_service.link_for(app.state.store, ident)
        if not account:
            return {"linked": False}
        key = link["account_id"]
        settings = cost_settings(key)
        return dict(linked=True, account=account["name"], key=key, settings=settings, report=cached_cost(key))

    @app.post("/api/vps/machines/{ident}/oci-cost")
    def fetch_cost(ident: str, account_id: str, initial: bool = False):
        with overview_lock(("oci-cost", account_id)):
            return load_cost(ident, account_id, initial)

    def load_cost(ident, account_id, initial):
        record("machines", ident)
        link, account = firewall_service.link_for(app.state.store, ident)
        if not account or link["account_id"] != account_id:
            raise HTTPException(409, "Liên kết OCI đã thay đổi.")
        previous = cached_cost(account_id)
        if initial and previous:
            return previous
        if not oci_cost.allow_request(account_id):
            raise HTTPException(429, "Vui lòng chờ 60 giây giữa hai lần tải chi phí OCI.")
        auto_plan = cost_settings(account_id).plan == "unknown"
        report = oci_cost.summary(account)
        if auto_plan and not report["errors"]:
            report["detected_plan"] = oci_cost.detect_plan(account)
        if firewall_service.link_for(app.state.store, ident) != (link, account):
            raise HTTPException(409, "Liên kết OCI đã thay đổi.")
        if previous and previous.get("loaded_at") and (report["errors"] or not report["services"] and previous["services"]):
            return dict(previous, refresh_failed=True, errors=report["errors"])
        # Remember empty or failed initial attempts too, so reloads never loop against OCI.
        if not report["errors"] or report["services"] or report["cpu"] is not None or report["ram"] is not None:
            report["loaded_at"] = now()
        app.state.store.save("oci-cost-reports", {"report": report}, account_id)
        return report

    @app.put("/api/vps/oci/accounts/{ident}/expenses")
    def save_expenses(ident: str, body: CostSettings):
        record("oci-accounts", ident)
        app.state.store.save("oci-cost-settings", body.model_dump(mode="json"), ident)
        return body

    @app.put("/api/vps/machines/{ident}/oci-link")
    def oci_link(ident: str, body: OciLink):
        record("machines", ident)
        record("oci-accounts", body.account_id)
        if body.region and not oci_firewall.REGION.match(body.region):
            raise HTTPException(422, "Region không hợp lệ.")
        app.state.store.save("oci-links", {"account_id": body.account_id, "region": body.region}, ident)
        return {"ok": True}

    @app.delete("/api/vps/machines/{ident}/oci-link")
    def oci_unlink(ident: str):
        app.state.store.delete("oci-links", ident)
        return {"ok": True}

    @app.post("/api/vps/oci/generate-key")
    def oci_generate_key():
        return oci_firewall.generate_keypair()

    @app.get("/api/vps/oci/accounts")
    def oci_accounts():
        return [oci_firewall.public_account(a) for a in app.state.store.all("oci-accounts")]

    def save_oci(body, request: Request, ident=None):
        values = body.model_dump()
        if values["auth"] == "instance_principal" and app.state.auth.enabled:
            session = getattr(request.state, "session", None)
            if not session or session.get("role") != "admin":
                raise HTTPException(403, "Chỉ Admin mới có quyền dùng xác thực OCI Instance Principal của máy chủ.")
        values["private_key"] = body.private_key.get_secret_value().strip()
        values["passphrase"] = body.passphrase.get_secret_value()
        if ident:
            old = record("oci-accounts", ident)
            if not values["private_key"]:
                values["private_key"], values["passphrase"] = old.get("private_key", ""), old.get("passphrase", "")
        if values["auth"] == "instance_principal":
            values.update(tenancy="", user="", fingerprint="", private_key="", passphrase="")
        try:
            values = oci_firewall.validate_account(values)
        except oci_firewall.OciError as exc:
            raise HTTPException(422, str(exc)) from None
        return oci_firewall.public_account(app.state.store.save("oci-accounts", values, ident))

    @app.post("/api/vps/oci/accounts", status_code=201)
    def oci_add(body: OciAccount, request: Request):
        return save_oci(body, request)

    @app.put("/api/vps/oci/accounts/{ident}")
    def oci_edit(ident: str, body: OciAccount, request: Request):
        saved = save_oci(body, request, ident)
        app.state.store.delete("oci-cost-reports", ident)
        return saved

    @app.delete("/api/vps/oci/accounts/{ident}")
    def oci_delete(ident: str):
        record("oci-accounts", ident)
        for machine in app.state.store.all("machines"):
            try:
                if app.state.store.get("oci-links", machine["id"])["account_id"] == ident:
                    app.state.store.delete("oci-links", machine["id"])
            except KeyError:
                pass
        app.state.store.delete("oci-cost-reports", ident)
        app.state.store.delete("oci-cost-settings", ident)
        app.state.store.delete("oci-accounts", ident)
        return {"ok": True}

    @app.post("/api/vps/oci/accounts/{ident}/test")
    def oci_test(ident: str, region: str = Query("", max_length=64)):
        try:
            return oci_firewall.test(record("oci-accounts", ident), region or None)
        except oci_firewall.OciError as exc:
            raise HTTPException(422, str(exc)) from None

    @app.get("/api/vps/machines/{ident}/packages")
    def packages(ident: str, scope: str="installed", query: str=Query("",max_length=100), offset: int=Query(0,ge=0), limit: int=Query(30,ge=1,le=240)):
        try:
            return worker(record("machines",ident),"package-query",dict(scope=scope,query=query,offset=offset,limit=limit),lambda _:None)
        except (RuntimeError,OSError,ValueError) as exc:
            raise HTTPException(422,str(exc)) from None

    @app.get("/api/vps/machines/{ident}/package-plan")
    def package_plan(ident: str, name: str=Query(min_length=1,max_length=100)):
        try:
            return worker(record("machines",ident),"package-plan",{"name":name},lambda _:None)
        except (RuntimeError,OSError,ValueError) as exc:
            raise HTTPException(422,str(exc)) from None

    @app.get("/api/vps/machines/{ident}/services")
    def services(ident: str):
        try:
            return worker(record("machines", ident), "service-query", {}, lambda _: None)
        except (RuntimeError, OSError, ValueError) as exc:
            raise HTTPException(422, str(exc)) from None

    @app.get("/api/vps/machines/{ident}/nginx/test")
    def nginx_test(ident: str):
        try:
            return worker(record("machines", ident), "nginx-test", {}, lambda _: None)
        except (RuntimeError, OSError) as exc:
            raise HTTPException(422, str(exc)) from None

    def _traffic_cache_usable(cached: dict | None) -> bool:
        if not cached or cached.get("state") != "ok":
            return False
        nics = cached.get("interfaces") or []
        if not nics:
            return False
        dict_nics = [n for n in nics if isinstance(n, dict)]
        if not dict_nics:
            return True
        if any(is_virtual_nic(str(n.get("name") or "")) for n in dict_nics):
            return False
        return any((n.get("series") or {}).get("month") for n in dict_nics)

    @app.get("/api/vps/machines/{ident}/traffic")
    def machine_traffic(ident: str, reload: bool = False):
        store = app.state.store
        with overview_lock(("traffic", ident)):
            machine = record("machines", ident)
            target = [machine.get(k) for k in ("mode", "host", "port", "user", "identity")]
            try:
                snapshot = store.get("vps-traffic", ident)
                cached = snapshot["data"] if snapshot["target"] == target else None
            except KeyError:
                cached = None
            usable_cache = _traffic_cache_usable(cached)
            if usable_cache and not reload:
                return cached
            try:
                data = worker(machine, "traffic", {}, lambda _: None)
            except (RuntimeError, ValueError, OSError):
                data = {"state": "error"}
            if usable_cache and data["state"] != "ok":
                return dict(cached, refresh_failed=True)
            data = dict(data, checked=now())
            store.save("vps-traffic", dict(target=target, data=data), ident)
            return data

    @app.get("/api/vps/machines/{ident}/metrics")
    def machine_metrics(ident: str):
        try:
            return worker(record("machines", ident), "metrics", {}, lambda _: None)
        except (RuntimeError, ValueError, OSError) as exc:
            raise HTTPException(502, str(exc)) from None

    @app.get("/api/vps/machines/{ident}/nginx")
    def inventory(ident: str):
        try:
            return worker(record("machines", ident), "inventory", {}, lambda _: None)
        except (RuntimeError, OSError) as exc:
            raise HTTPException(422, str(exc)) from None

    @app.get("/api/vps/machines/{ident}/nginx/{file_id}/{section}")
    def read_site(ident: str, file_id: str, section: str, domain: str = "", cursor: str = ""):
        if section not in {"detail", "logs", "ssl-status"}:
            raise HTTPException(404)
        try:
            return worker(record("machines", ident), section, {"file_id": file_id, "domain":domain,"cursor":cursor[:4096]}, lambda _: None)
        except (RuntimeError, OSError) as exc:
            raise HTTPException(422, str(exc)) from None

    @app.post("/api/vps/machines/{ident}/nginx/{file_id}/{preview_action}")
    def preview(ident: str, file_id: str, preview_action: str, body: Operation):
        if preview_action not in {"diff","check"}:
            raise HTTPException(404)
        try:
            return worker(record("machines", ident), preview_action, dict(body.model_dump(), file_id=file_id), lambda _: None)
        except (RuntimeError, OSError) as exc:
            raise HTTPException(422, str(exc)) from None

    @app.get("/api/vps/machines/{ident}/sites")
    def sites(ident: str):
        try:
            return worker(record("machines", ident), "sites", {}, lambda _: None)
        except (RuntimeError, OSError) as exc:
            raise HTTPException(422, str(exc)) from None

    @app.get("/api/vps/machines/{ident}/pm2")
    def pm2(ident: str):
        try:
            return worker(record("machines", ident), "pm2", {}, lambda _: None)
        except (RuntimeError, OSError) as exc:
            raise HTTPException(422, str(exc)) from None

    @app.get("/api/vps/jobs/{job_id}")
    def one_job(job_id: str):
        return record("jobs", job_id)

    @app.get("/api/vps/machines/{ident}/jobs")
    def jobs(ident: str):
        return app.state.store.query(
            "jobs", {"machine_id": ident}, limit=50, newest_first=True,
            predicate=lambda j: str(j.get("action", "")).startswith("vps_"),
        )

    def _saved_cloudflare_token():
        try:
            return app.state.store.get("secrets", "cloudflare_token")
        except KeyError:
            return {}

    @app.get("/api/vps/cloudflare-token")
    def get_cloudflare_token():
        saved = _saved_cloudflare_token()
        return {"token": saved.get("token", ""), "name": saved.get("name", "default")}

    class DeployAppBody(BaseModel):
        app_id: str = Field(default="", max_length=64)
        name: str = Field(default="", max_length=80)
        target_dir: str = Field(min_length=2, max_length=1024)
        source_type: Literal["git", "upload", "existing"] = "git"
        git_url: str = Field(default="", max_length=1024)
        git_branch: str = Field(default="", max_length=128)
        git_username: str = Field(default="", max_length=128)
        git_token: str | None = Field(default=None, max_length=512, repr=False)
        shallow: bool = True
        clean_git: bool = True
        upload_id: str = Field(default="", max_length=128)
        strip_root: bool = True
        clean_target: bool = False
        project_type: Literal["static", "spa", "node_ssr", "web_dev", "docker_compose", "dockerfile", "python", "php", "go", "rust", "java", "dotnet", "ruby", "deno", "custom"] = "node_ssr"
        package_manager: Literal["none", "npm", "bun", "yarn", "pnpm", "pip", "composer", "go", "cargo", "maven", "gradle", "dotnet", "bundler", "deno"] = "npm"
        runtime_mode: Literal["none", "pm2", "systemd", "dockerfile", "docker_compose"] = "pm2"
        install_cmd: str = Field(default="", max_length=1000)
        build_cmd: str = Field(default="", max_length=1000)
        start_cmd: str = Field(default="", max_length=1000)
        output_dir: str = Field(default=".", max_length=256)
        dockerfile_path: str = Field(default="Dockerfile", max_length=256)
        compose_file: str = Field(default="compose.yaml", max_length=256)
        docker_pull: bool = False
        volumes: list[str] = Field(default_factory=list, max_length=20)
        migrate_cmd: str = Field(default="", max_length=1000)
        linked_dbs: list[str] = Field(default_factory=list, max_length=10)
        healthcheck_path: str = Field(default="", max_length=256)
        port: int = Field(default=3000, ge=0, le=65535)
        container_port: int = Field(default=3000, ge=0, le=65535)
        public_port: bool = False
        run_user: str = Field(default="", max_length=64)
        env_content: str | None = Field(default=None, max_length=65536, repr=False)
        preserve_paths: list[str] = Field(default_factory=lambda: [".env"], max_length=30)
        auto_install_tools: bool = True
        nginx_domain: str = Field(default="", max_length=380)
        nginx_names: list[str] = Field(default_factory=list, max_length=50)
        open_firewall: bool = True
        deploy_now: bool = True
        service_name: str = Field(default="", max_length=64)
        managed_origin: Literal["deployed", "discovered"] = "deployed"
        discovery_source: str = Field(default="", max_length=32)

    class DeployImportBody(BaseModel):
        apps: list[DeployAppBody] = Field(min_length=1, max_length=100)

    class DeployRedeployBody(BaseModel):
        upload_id: str = Field(default="", max_length=128)
        git_branch: str = Field(default="", max_length=128)
        clean_target: bool | None = None
        clean_git: bool | None = None
        pull_git: bool | None = None
        install_cmd: str | None = Field(default=None, max_length=1000)
        build_cmd: str | None = Field(default=None, max_length=1000)
        start_cmd: str | None = Field(default=None, max_length=1000)

    class DeployControlBody(BaseModel):
        operation: Literal["start", "stop", "restart"]

    class DeployRemoveBody(BaseModel):
        delete_files: bool = False
        force: bool = False

    class DatabaseCreateBody(BaseModel):
        name: str = Field(min_length=1, max_length=60)
        engine: Literal["postgres", "mysql", "mariadb", "redis", "mongo"] = "postgres"
        username: str = Field(default="", max_length=64)
        password: str = Field(default="", max_length=128)
        db_name: str = Field(default="", max_length=64)
        host_port: int | None = Field(default=None, ge=1024, le=65535)
        public_port: bool = False

    class DatabaseControlBody(BaseModel):
        operation: Literal["start", "stop", "restart", "backup"]

    @app.get("/api/vps/machines/{ident}/databases")
    def list_databases(ident: str):
        machine = record("machines", ident)
        recs = [d for d in app.state.store.all("vps-databases") if d.get("machine_id") == ident]
        live_map = {}
        docker_ready = False
        status_error = ""
        try:
            res = worker(machine, "db-status", {}, lambda _: None)
            docker_ready = bool(res.get("docker_ready"))
            live_map = res.get("containers") or {}
            status_error = res.get("error") or ""
        except (OSError, ValueError, RuntimeError) as exc:
            status_error = str(exc)
        items = [
            db_service.public_database(r, live_map.get(r["container_name"]), lambda s: s)
            for r in recs
        ]
        return {"databases": items, "docker_ready": docker_ready, "error": status_error}

    @app.post("/api/vps/machines/{ident}/databases", status_code=202)
    def create_database(ident: str, body: DatabaseCreateBody):
        machine = record("machines", ident)
        try:
            saved, password = db_service.create_database_record(app.state.store, ident, body.model_dump(), lambda s: s)
        except ValueError as exc:
            raise HTTPException(422, str(exc)) from None
        spec = db_service.ENGINE_SPECS[saved["engine"]]
        params = {
            "db_id": saved["id"],
            "engine": saved["engine"],
            "image": saved["image"],
            "container_name": saved["container_name"],
            "host_port": saved["host_port"],
            "internal_port": saved["internal_port"],
            "container_data_dir": spec["data_dir"],
            "public_port": saved["public_port"],
            "username": saved["username"],
            "password": password,
            "db_name": saved["db_name"],
            "env": db_service.container_env(saved["engine"], saved["username"], password, saved["db_name"]),
        }
        return queue_job(ident, "db-create", params, machine)

    @app.get("/api/vps/machines/{ident}/databases/{db_id}/logs")
    def database_logs(ident: str, db_id: str):
        machine = record("machines", ident)
        rec = record("vps-databases", db_id)
        if rec.get("machine_id") != ident:
            raise HTTPException(404, "Không tìm thấy database trên VPS này.")
        try:
            return worker(machine, "db-control", {"container_name": rec["container_name"], "operation": "logs"}, lambda _: None)
        except (OSError, ValueError, RuntimeError) as exc:
            raise HTTPException(422, str(exc)) from None

    @app.post("/api/vps/machines/{ident}/databases/{db_id}/control", status_code=202)
    def control_database(ident: str, db_id: str, body: DatabaseControlBody):
        machine = record("machines", ident)
        rec = record("vps-databases", db_id)
        if rec.get("machine_id") != ident:
            raise HTTPException(404, "Không tìm thấy database trên VPS này.")
        return queue_job(
            ident,
            "db-control",
            {
                "container_name": rec["container_name"],
                "operation": body.operation,
                "engine": rec["engine"],
                "username": rec.get("username") or "",
                "password": rec.get("password_enc") or "",
                "db_name": rec.get("db_name") or "",
            },
            machine,
        )

    @app.delete("/api/vps/machines/{ident}/databases/{db_id}", status_code=202)
    def delete_database(ident: str, db_id: str, delete_data: bool = False):
        machine = record("machines", ident)
        rec = record("vps-databases", db_id)
        if rec.get("machine_id") != ident:
            raise HTTPException(404, "Không tìm thấy database trên VPS này.")
        return queue_job(
            ident,
            "db-control",
            {
                "db_id": db_id,
                "container_name": rec["container_name"],
                "operation": "remove",
                "delete_data": bool(delete_data),
            },
            machine,
        )

    @app.post("/api/vps/deploy/uploads")
    async def deploy_upload_archive(
        request: Request,
        filename: str = Query(default="source.tar.gz", max_length=128),
        upload_id: str = Query(default="", max_length=64),
        offset: int = Query(default=0, ge=0),
        final: bool = Query(default=True),
    ):
        udir = workspace_deploy_uploads_dir()
        try:
            archive_name = deploy_transfer.make_upload_id(filename)
            dest = deploy_transfer.safe_upload_path(udir, archive_name)
        except ValueError as exc:
            raise HTTPException(422, str(exc)) from None
        return await _receive_chunked_upload(request, udir, dest, upload_id, offset, final, deploy_transfer.inspect_archive)

    @app.delete("/api/vps/deploy/uploads/{upload_id}")
    def deploy_delete_upload(upload_id: str):
        try:
            path = deploy_transfer.safe_upload_path(workspace_deploy_uploads_dir(), upload_id)
        except ValueError as exc:
            raise HTTPException(422, str(exc)) from None
        path.unlink(missing_ok=True)
        return {"deleted": upload_id}

    @app.get("/api/vps/machines/{ident}/deploy/inspect")
    def deploy_inspect(ident: str, path: str = Query(default="", max_length=1024), run_user: str = Query(default="", max_length=64), port: int = Query(default=0, ge=0, le=65535), service_name: str = Query(default="", max_length=64)):
        machine = record("machines", ident)
        try:
            return worker(machine, "deploy-inspect", {"target_dir": path, "run_user": run_user, "port": port, "service_name": service_name}, lambda _: None)
        except (OSError, ValueError, RuntimeError) as exc:
            raise HTTPException(422, str(exc)) from None

    def _static_out_key(rec: dict) -> str:
        tdir = (rec.get("target_dir") or "").strip()
        if not tdir:
            return ""
        out_dir = (rec.get("output_dir") or ".").strip() or "."
        norm_t = posixpath.normpath(tdir)
        return norm_t if out_dir == "." else posixpath.normpath(posixpath.join(norm_t, out_dir))

    @app.get("/api/vps/machines/{ident}/deploy/discover")
    def deploy_discover_apps(ident: str):
        machine = record("machines", ident)
        existing = [
            {
                "id": a.get("id", ""),
                "service_name": a.get("service_name", ""),
                "target_dir": a.get("target_dir", ""),
                "output_dir": a.get("output_dir", "."),
                "compose_file": a.get("compose_file", "compose.yaml"),
                "runtime_mode": a.get("runtime_mode", "none"),
                "run_user": a.get("run_user", ""),
                "nginx_domain": a.get("nginx_domain", ""),
                "start_cmd": a.get("start_cmd", ""),
                "port": a.get("port", 0),
            }
            for a in app.state.store.all("vps-apps")
            if a.get("machine_id") == ident
        ]
        try:
            return worker(machine, "deploy-discover", {"existing_apps": existing}, lambda _: None)
        except (OSError, ValueError, RuntimeError) as exc:
            raise HTTPException(422, str(exc)) from None

    @app.post("/api/vps/machines/{ident}/apps/import")
    def deploy_import_apps(ident: str, body: DeployImportBody):
        machine = record("machines", ident)
        existing_on_host = [a for a in app.state.store.all("vps-apps") if a.get("machine_id") == ident]
        seen_static_keys = {_static_out_key(a) for a in existing_on_host if a.get("runtime_mode") == "none" and _static_out_key(a)}
        seen_service_keys = {(a.get("runtime_mode", ""), a.get("service_name", "")) for a in existing_on_host if a.get("runtime_mode") != "none" and a.get("service_name")}
        imported = []
        for item in body.apps:
            body_dict = item.model_dump()
            body_dict["source_type"] = "existing"
            body_dict["managed_origin"] = "discovered"
            body_dict["deploy_now"] = False
            app_id = uuid4().hex
            try:
                app_cfg = deploy_service.normalize_app_fields(body_dict, None, app_id, machine)
            except ValueError as exc:
                raise HTTPException(422, str(exc)) from None
            if app_cfg.get("runtime_mode") == "none":
                skey = _static_out_key(app_cfg)
                if skey and skey in seen_static_keys:
                    continue
                if skey:
                    seen_static_keys.add(skey)
            elif app_cfg.get("service_name"):
                svckey = (app_cfg.get("runtime_mode", ""), app_cfg.get("service_name", ""))
                if svckey in seen_service_keys:
                    continue
                seen_service_keys.add(svckey)
            app_cfg["last_status"] = "imported"
            saved = app.state.store.save("vps-apps", app_cfg, app_id)
            imported.append(deploy_service.public_app_record(saved))
        return {"imported": imported, "count": len(imported)}

    @app.get("/api/vps/machines/{ident}/apps")
    def deploy_list_apps(ident: str):
        machine = record("machines", ident)
        apps = [a for a in app.state.store.all("vps-apps") if a.get("machine_id") == ident]
        statuses = {}
        used_ports = []
        status_error = ""
        try:
            res = worker(
                machine,
                "deploy-status",
                {
                    "apps": [
                        {
                            "id": a["id"],
                            "runtime_mode": a.get("runtime_mode", "none"),
                            "service_name": a.get("service_name", ""),
                            "target_dir": a.get("target_dir", ""),
                            "output_dir": a.get("output_dir", "."),
                            "compose_file": a.get("compose_file", "compose.yaml"),
                            "start_cmd": a.get("start_cmd", ""),
                            "run_user": a.get("run_user", ""),
                            "port": a.get("port", 3000),
                            "nginx_domain": a.get("nginx_domain", ""),
                            "git_url": a.get("git_url", ""),
                            "managed_origin": a.get("managed_origin", "deployed"),
                        }
                        for a in apps
                    ]
                },
                lambda _: None,
            )
            statuses = res.get("statuses") or {}
            used_ports = res.get("used_ports") or []
        except (OSError, ValueError, RuntimeError) as exc:
            status_error = str(exc)
        items = []
        seen_discovered_static: set[str] = set()
        for rec in apps:
            live = statuses.get(rec["id"]) or {"state": "unknown", "detail": status_error or "Chưa kiểm tra"}
            if rec.get("managed_origin") == "discovered":
                changed = False
                updated = dict(rec)
                if live.get("listening_port") and updated.get("port") != live["listening_port"]:
                    updated["port"] = int(live["listening_port"])
                    changed = True
                elif live.get("no_port") and updated.get("port"):
                    updated["port"] = 0
                    changed = True
                if live.get("nginx_domain_sync"):
                    new_dom = live.get("nginx_domain") or ""
                    new_names = live.get("nginx_names") or []
                    if updated.get("nginx_domain") != new_dom or (updated.get("nginx_names") or []) != new_names:
                        updated["nginx_domain"] = new_dom
                        updated["nginx_names"] = new_names
                        changed = True
                elif not updated.get("nginx_domain") and live.get("nginx_domain"):
                    updated["nginx_domain"] = live["nginx_domain"]
                    updated["nginx_names"] = live.get("nginx_names") or []
                    changed = True
                if live.get("resolved_target_dir") and updated.get("target_dir") != live["resolved_target_dir"]:
                    updated["target_dir"] = live["resolved_target_dir"]
                    if live.get("resolved_output_dir"):
                        updated["output_dir"] = live["resolved_output_dir"]
                    if updated.get("package_manager") in ("", "none") and live.get("package_manager"):
                        updated["package_manager"] = live["package_manager"]
                    if not updated.get("install_cmd") and live.get("install_cmd"):
                        updated["install_cmd"] = live["install_cmd"]
                    if not updated.get("build_cmd") and live.get("build_cmd"):
                        updated["build_cmd"] = live["build_cmd"]
                    changed = True
                if not updated.get("git_url") and live.get("git_url"):
                    updated["git_url"] = live["git_url"]
                    if not updated.get("git_branch") and live.get("git_branch"):
                        updated["git_branch"] = live["git_branch"]
                    changed = True
                if not updated.get("start_cmd") and live.get("start_cmd"):
                    updated["start_cmd"] = live["start_cmd"]
                    changed = True
                if updated.get("runtime_mode") == "none" and updated.get("name") and updated.get("name") == updated.get("nginx_domain") and updated.get("target_dir"):
                    leaf = os.path.basename(updated["target_dir"].rstrip("/"))
                    proj = os.path.basename(os.path.dirname(updated["target_dir"].rstrip("/"))) if leaf in {"dist", "build", "public", "out"} else leaf
                    if proj and proj != updated["name"]:
                        updated["name"] = proj[:80]
                        changed = True
                if updated.get("runtime_mode") == "none":
                    skey = _static_out_key(updated)
                    if skey and skey in seen_discovered_static:
                        app.state.store.delete("vps-apps", rec["id"])
                        continue
                    if skey:
                        seen_discovered_static.add(skey)
                if changed:
                    rec = app.state.store.save("vps-apps", updated, rec["id"])
            pub = deploy_service.public_app_record(rec)
            if not pub.get("nginx_domain") and live.get("nginx_domain"):
                pub["nginx_domain"] = live["nginx_domain"]
                pub["nginx_names"] = live.get("nginx_names") or []
            if not pub.get("git_url") and live.get("git_url"):
                pub["git_url"] = live["git_url"]
                if not pub.get("git_branch") and live.get("git_branch"):
                    pub["git_branch"] = live["git_branch"]
            if not pub.get("start_cmd") and live.get("start_cmd"):
                pub["start_cmd"] = live["start_cmd"]
            pub["live"] = live
            items.append(pub)
        return {"apps": items, "used_ports": used_ports, "status_error": status_error}

    @app.get("/api/vps/apps/{app_id}/env")
    def deploy_read_env(app_id: str):
        rec = record("vps-apps", app_id)
        return {"id": app_id, "env_content": rec.get("env_content") or ""}

    @app.post("/api/vps/machines/{ident}/apps", status_code=202)
    def deploy_save_and_run(ident: str, body: DeployAppBody):
        machine = record("machines", ident)
        body_dict = body.model_dump()
        edit_id = (body_dict.pop("app_id", "") or "").strip()
        existing = record("vps-apps", edit_id) if edit_id else None
        if existing and existing.get("machine_id") != ident:
            raise HTTPException(422, "Ứng dụng không thuộc máy chủ đã chọn.")
        app_id = edit_id or uuid4().hex
        try:
            app_cfg = deploy_service.normalize_app_fields(body_dict, existing, app_id, machine)
            if app_cfg["source_type"] == "upload" and app_cfg["upload_id"]:
                p = deploy_transfer.safe_upload_path(workspace_deploy_uploads_dir(), app_cfg["upload_id"])
                deploy_transfer.inspect_archive(p)
        except ValueError as exc:
            raise HTTPException(422, str(exc)) from None
        saved = app.state.store.save("vps-apps", app_cfg, app_id)
        if not body.deploy_now:
            return {"id": "", "app": deploy_service.public_app_record(saved)}
        job = queue_job(ident, "deploy-run", {"app_id": app_id, "app_cfg": saved}, machine)
        return {**job, "app": deploy_service.public_app_record(saved)}

    @app.post("/api/vps/apps/{app_id}/deploy", status_code=202)
    def deploy_redeploy(app_id: str, body: DeployRedeployBody | None = None):
        rec = dict(record("vps-apps", app_id))
        machine = record("machines", rec["machine_id"])
        if body and body.git_branch.strip():
            try:
                rec["git_branch"] = deploy_worker.validate_branch(body.git_branch)
            except ValueError as exc:
                raise HTTPException(422, str(exc)) from None
        if body and body.clean_git is not None:
            rec["clean_git"] = body.clean_git
        if body and body.clean_target is not None:
            rec["clean_target"] = body.clean_target
        if body and body.pull_git and rec.get("git_url"):
            try:
                deploy_worker.validate_git_url(rec["git_url"])
                rec["source_type"] = "git"
            except ValueError as exc:
                raise HTTPException(422, str(exc)) from None
        if body and body.install_cmd is not None:
            rec["install_cmd"] = body.install_cmd.strip()
        if body and body.build_cmd is not None:
            rec["build_cmd"] = body.build_cmd.strip()
        if body and body.start_cmd is not None:
            rec["start_cmd"] = body.start_cmd.strip()
        if body and any(x is not None for x in (body.pull_git, body.install_cmd, body.build_cmd, body.start_cmd)):
            app.state.store.save("vps-apps", rec, app_id)
        if body and body.upload_id.strip():
            try:
                p = deploy_transfer.safe_upload_path(workspace_deploy_uploads_dir(), body.upload_id.strip())
                deploy_transfer.inspect_archive(p)
                rec["source_type"] = "upload"
                rec["upload_id"] = body.upload_id.strip()
            except ValueError as exc:
                raise HTTPException(422, str(exc)) from None
        elif rec.get("source_type") == "upload":
            udir = workspace_deploy_uploads_dir()
            has_staged = bool(rec.get("upload_id")) and (udir / rec["upload_id"]).is_file()
            if not has_staged:
                rec["source_type"] = "existing"
        rec["target_dir"] = deploy_service.resolve_target_dir(
            rec.get("target_dir") or "", rec.get("name") or "", rec.get("source_type") or "git", rec
        )
        if rec.get("source_type") == "git" or rec.get("target_dir") in deploy_worker.SHARED_BASE_DIRS:
            rec["clean_target"] = False
        app.state.store.save("vps-apps", rec, app_id)
        return queue_job(rec["machine_id"], "deploy-run", {"app_id": app_id, "app_cfg": rec}, machine)

    @app.post("/api/vps/apps/{app_id}/control", status_code=202)
    def deploy_control_app(app_id: str, body: DeployControlBody):
        rec = record("vps-apps", app_id)
        machine = record("machines", rec["machine_id"])
        return queue_job(
            rec["machine_id"],
            "deploy-control",
            {
                "app_id": app_id,
                "name": rec.get("name", ""),
                "operation": body.operation,
                "runtime_mode": rec.get("runtime_mode", "none"),
                "service_name": rec.get("service_name", ""),
                "target_dir": rec.get("target_dir", ""),
                "compose_file": rec.get("compose_file", "compose.yaml"),
                "start_cmd": rec.get("start_cmd", ""),
                "port": rec.get("port", 3000),
                "run_user": rec.get("run_user", ""),
            },
            machine,
        )

    def _app_log_payload(rec: dict) -> dict:
        return {
            "runtime_mode": rec.get("runtime_mode", "none"),
            "service_name": rec.get("service_name", ""),
            "target_dir": rec.get("target_dir", ""),
            "compose_file": rec.get("compose_file", "compose.yaml"),
            "start_cmd": rec.get("start_cmd", ""),
            "run_user": rec.get("run_user", ""),
        }

    @app.get("/api/vps/apps/{app_id}/logs")
    def deploy_app_logs(app_id: str):
        rec = record("vps-apps", app_id)
        machine = record("machines", rec["machine_id"])
        try:
            return worker(machine, "deploy-logs", _app_log_payload(rec), lambda _: None)
        except (OSError, ValueError, RuntimeError) as exc:
            raise HTTPException(422, str(exc)) from None

    @app.delete("/api/vps/apps/{app_id}/logs")
    def deploy_app_logs_clear(app_id: str):
        rec = record("vps-apps", app_id)
        machine = record("machines", rec["machine_id"])
        try:
            return worker(machine, "deploy-logs-clear", _app_log_payload(rec), lambda _: None)
        except (OSError, ValueError, RuntimeError) as exc:
            raise HTTPException(422, str(exc)) from None

    @app.delete("/api/vps/apps/{app_id}", status_code=202)
    def deploy_remove_app(app_id: str, body: DeployRemoveBody | None = None, delete_files: bool = False, force: bool = False):
        rec = record("vps-apps", app_id)
        del_files = bool(body.delete_files) if body else bool(delete_files)
        do_force = bool(body.force) if body else bool(force)
        if do_force or (rec.get("runtime_mode") == "none" and not del_files):
            app.state.store.delete("vps-apps", app_id)
            return {"deleted": app_id, "id": ""}
        machine = record("machines", rec["machine_id"])
        return queue_job(
            rec["machine_id"],
            "deploy-remove",
            {
                "app_id": app_id,
                "name": rec.get("name", ""),
                "runtime_mode": rec.get("runtime_mode", "none"),
                "service_name": rec.get("service_name", ""),
                "target_dir": rec.get("target_dir", ""),
                "compose_file": rec.get("compose_file", "compose.yaml"),
                "start_cmd": rec.get("start_cmd", ""),
                "run_user": rec.get("run_user", ""),
                "delete_files": del_files,
            },
            machine,
        )

    @app.post("/api/vps/machines/{ident}/{action}", status_code=202)
    def submit(ident: str, action: str, body: Operation):
        if action not in {"site", "nginx-import", "nginx-reload", "install","uninstall","native-install","maintain","service-control","apply","lifecycle","rename-file","repair-link","external-certificate","renew-ssl","renew-test","ssl-renew-enable","ssl-renew-test","cloudflare-token"}:
            raise HTTPException(404)
        if action in {"install","uninstall"} and (
            not body.packages or set(body.packages) - CATALOG.keys()
        ):
            raise HTTPException(422, "Chọn gói trong danh mục.")
        if action == "cloudflare-token" or (action in {"external-certificate", "site"} and body.method == "cloudflare"):
            token_val = body.token.strip()
            if token_val:
                app.state.store.save("secrets", {
                    "token": token_val,
                    "name": (body.name or "default").strip() or "default",
                    "updated_at": now(),
                }, "cloudflare_token")
            else:
                saved = _saved_cloudflare_token()
                if saved.get("token"):
                    body = body.model_copy(update={"token": saved["token"]})
        machine = record("machines", ident)
        return queue_job(ident,action,body,machine)

    def queue_job(ident,action,body,machine,actor=None):
        key = uuid4().hex
        try:
            bd = body if isinstance(body, dict) else body.model_dump()
            sub = bd.get("app_id") if action in {"deploy-run", "deploy-control", "deploy-remove"} else \
                  bd.get("container_name") if action == "db-control" else None
            if sub:
                # Per-app jobs run in parallel with each other; system-wide jobs (packages, firewall...) still exclude them.
                app.state.slots.reserve(key, machine_keys(machine), {("app", ident, str(sub))}, job_id=key)
            else:
                app.state.slots.reserve(key, set(), machine_keys(machine), job_id=key)
        except Busy as exc:
            raise HTTPException(
                409,
                "VPS đang bận.",
                headers={"X-Active-Job": exc.job_id} if exc.job_id else {},
            ) from None
        labels={"hostname":"Đổi hostname","docker-deploy":"Docker Compose",
                "stack-export":"Đóng gói Portable Stack","stack-deploy":"Triển khai Portable Stack",
                "deploy-run":"Deploy ứng dụng","deploy-control":"Điều khiển ứng dụng","deploy-remove":"Gỡ ứng dụng",
                "db-create":"Tạo Database","db-control":"Quản lý Database",
                "maintain":"Bảo trì gói hệ thống","install":"Cài phần mềm","uninstall":"Gỡ phần mềm","native-install":"Cài phần mềm","service-control":"Quản lý dịch vụ","password":"Đặt mật khẩu Linux","firewall":"Firewall","cloudflare-token":"Token Cloudflare","rename-file":"Đổi tên file Nginx"}
        labels.update({"git-"+k:v for k,v in GIT_ACTIONS.items()})
        if action=="docker-container":
            labels[action]="Docker · "+body.operation
        elif action == "deploy-run":
            app_name_lbl = ((body if isinstance(body, dict) else body.model_dump()).get("app_cfg") or {}).get("name") or ""
            if app_name_lbl:
                labels[action] = f"Deploy · {app_name_lbl}"
        elif action == "deploy-control":
            bdict = body if isinstance(body, dict) else body.model_dump()
            labels[action] = f"{str(bdict.get('operation') or '').capitalize()} · {bdict.get('name') or 'App'}"
        elif action == "deploy-remove":
            bdict = body if isinstance(body, dict) else body.model_dump()
            labels[action] = f"Gỡ ứng dụng · {bdict.get('name') or 'App'}"
        job = dict(
            id=key,
            machine_id=ident,
            profile_id=machine.get("profile_id", ""),
            target=machine["name"],
            action="vps_" + action,
            label=labels.get(action,"Cấu hình Nginx"),
            status="queued",
            created_at=now(),
            events=[],
        )
        job.update(app.state.slots.identity())
        if action in {"install","uninstall","native-install","maintain","git-install","git-update"}:
            job["resource"] = "packages"
        if actor:
            job["actor"]=actor
        ws_id = current_workspace_id()
        store = app.state.store.current() if hasattr(app.state.store, "current") else app.state.store

        def run():
            with use_store(store, ws_id):
                _run_vps_job()

        def _run_vps_job():
            def emit(message):
                job["events"].append({"time": now(), "message": message})
                store.save("jobs", job, key)

            deferred_step = None
            try:
                job.update(started_at=now(), status="running")
                emit(job["label"]+(" · "+actor+" · "+body.expected+" → "+body.hostname if actor else ""))
                if action=="password":
                    info=account_info(machine)
                    if not info["sudo"]:
                        raise ValueError("User cần sudo -n.")
                    password=body.password.get_secret_value()
                    verified=False
                    def verify():
                        nonlocal verified
                        emit("Kiểm tra kết nối SSH mới bằng key và mật khẩu")
                        for auth in (machine,dict(machine,ssh_auth="password",ssh_password=password)):
                            if account_call(auth,"identity")["user"]!=info["user"]:
                                raise ValueError("User SSH không khớp.")
                        verified=True

                    def progress(message):
                        if not message.startswith("verify-ticket:"):
                            emit(message)
                            return
                        ticket=message.removeprefix("verify-ticket:")
                        try:
                            verify()
                            account_call(machine,"commit",dict(user=info["user"],ticket=ticket))
                        except Exception:
                            raise ValueError("Đã đặt mật khẩu Linux. Chưa xác minh được SSH. Timer trên VPS sẽ phục hồi cấu hình nếu chưa xác nhận.") from None

                    account_call(machine,"change",dict(user=info["user"],connection=info["connection"],
                                 password=password,enable=body.enable,set_root=body.set_root),progress)
                    if body.enable and not verified:
                        verify()
                    result={"user":info["user"],"root_password_changed":body.set_root,"linux_password_changed":True,"ssh_verified":body.enable}
                elif action=="firewall":
                    result=firewall_service.run_change(machine,store,ident,body.model_dump(),fw_call(machine,emit),emit)
                elif action == "stack-export":
                    params = body.model_dump()
                    raw_name = (params.get("bundle_name") or machine["name"] or "vps").strip()
                    safe_stem = "".join(c if c.isalnum() or c in "-_" else "-" for c in raw_name)[:36].strip("-") or "vps"
                    bundle_id = f"zm-stack-{safe_stem}-{datetime.now(timezone.utc).strftime('%Y%m%d-%H%M%S')}.tar.gz"
                    params["bundle_id"] = bundle_id
                    res = worker(machine, "stack-export", params, emit)
                    bdir = workspace_bundles_dir()
                    local_dest = stack_transfer.safe_bundle_path(bdir, bundle_id)
                    emit(f"Đang tải gói {bundle_id} về Manager…")
                    stack_transfer.transfer_bundle(machine, "get", local_dest, res["remote_path"])
                    if machine["mode"] != "local":
                        try:
                            Path(res["remote_path"])
                        except Exception:
                            pass
                    result = {"bundle_id": bundle_id, "size": local_dest.stat().st_size, "manifest": res["manifest"]}
                elif action == "stack-deploy":
                    params = body.model_dump()
                    bdir = workspace_bundles_dir()
                    local_src = stack_transfer.safe_bundle_path(bdir, params["bundle_id"])
                    remote_tmp = f"/tmp/zm-deploy-{uuid4().hex[:10]}.tar.gz"
                    emit(f"Đang đẩy gói {params['bundle_id']} lên VPS đích…")
                    stack_transfer.transfer_bundle(machine, "put", local_src, remote_tmp)
                    params["remote_path"] = remote_tmp
                    result = worker(machine, "stack-deploy", params, emit)
                    if params.get("open_firewall"):
                        firewall_service.auto_open_ports(machine, store, ident, ["80", "443"], fw_call(machine, emit), emit)
                elif action == "deploy-run":
                    params = dict(body if isinstance(body, dict) else body.model_dump())
                    app_id = params["app_id"]
                    app_cfg = dict(params["app_cfg"])
                    local_archive = None
                    try:
                        if app_cfg.get("auto_install_tools"):
                            needed_pkgs = deploy_service.required_catalog_packages(app_cfg, CATALOG.keys())
                            if needed_pkgs:
                                emit("Kiểm tra & cài công cụ cần thiết trên VPS…")
                                worker(machine, "install", {"packages": needed_pkgs}, emit)
                        if app_cfg.get("source_type") == "upload" and app_cfg.get("upload_id"):
                            udir = workspace_deploy_uploads_dir()
                            local_archive = deploy_transfer.safe_upload_path(udir, app_cfg["upload_id"])
                            deploy_transfer.inspect_archive(local_archive)
                            ext = deploy_transfer.archive_suffix(local_archive.name)
                            remote_tmp = f"/tmp/zm-deploy-src-{uuid4().hex[:10]}{ext}"
                            emit(f"Đang đẩy gói mã nguồn {local_archive.name} lên VPS…")
                            stack_transfer.transfer_bundle(machine, "put", local_archive, remote_tmp)
                            app_cfg["remote_archive"] = remote_tmp
                        if app_cfg.get("linked_dbs"):
                            db_recs = []
                            for did in app_cfg["linked_dbs"]:
                                try:
                                    drec = store.get("vps-databases", did)
                                    if drec.get("machine_id") == ident:
                                        db_recs.append(drec)
                                except KeyError:
                                    pass
                            if db_recs:
                                for_docker = app_cfg.get("runtime_mode") == "dockerfile"
                                injected_env, _ = db_service.inject_db_env(app_cfg.get("env_content") or "", db_recs, lambda s: s, for_docker=for_docker)
                                app_cfg["env_content"] = injected_env
                                app_cfg["linked_db_checks"] = [
                                    {"container_name": d["container_name"], "engine": d["engine"], "username": d.get("username") or ""}
                                    for d in db_recs
                                ]
                        res = worker(machine, "deploy-run", app_cfg, emit)
                        if app_cfg.get("nginx_domain"):
                            host_domain, subpath = deploy_service.split_nginx_domain_target(app_cfg["nginx_domain"])
                            inv = worker(machine, "inventory", {}, lambda _: None)
                            existing_site = next(
                                (
                                    s for s in inv.get("sites", [])
                                    if host_domain in (s.get("domain") or "").lower().split() and s.get("enabled")
                                ),
                                None,
                            ) or next(
                                (s for s in inv.get("sites", []) if host_domain in (s.get("domain") or "").lower().split()),
                                None,
                            )
                            site_spec = deploy_service.build_nginx_site_spec(app_cfg, res, inv.get("php_sockets"))
                            if subpath:
                                if existing_site:
                                    emit(f"Gắn route {host_domain}{subpath} vào cấu hình Nginx ({existing_site['source']})…")
                                    worker(
                                        machine,
                                        "upsert-subpath",
                                        {
                                            "file_id": existing_site.get("file_id", ""),
                                            "domain": host_domain,
                                            "subpath": subpath,
                                            "spec": site_spec,
                                        },
                                        emit,
                                    )
                                    inv = worker(machine, "inventory", {}, lambda _: None)
                                    existing_site = next(
                                        (
                                            s for s in inv.get("sites", [])
                                            if host_domain in (s.get("domain") or "").lower().split() and s.get("enabled")
                                        ),
                                        existing_site,
                                    )
                                else:
                                    emit(f"Tạo cấu hình Nginx cho {host_domain}{subpath}…")
                                    worker(machine, "site", {"operation": "create", "websites": [site_spec]}, emit)
                            elif existing_site:
                                emit(f"Tên miền {host_domain} đã có trên Nginx ({existing_site['source']}).")
                                if (
                                    existing_site.get("managed")
                                    and site_spec.get("kind") == "proxy"
                                    and existing_site.get("port")
                                    and existing_site.get("port") != site_spec.get("port")
                                ):
                                    emit(f"Cập nhật cổng proxy Nginx {host_domain} → {site_spec['port']}…")
                                    worker(
                                        machine,
                                        "site",
                                        {
                                            "operation": "edit",
                                            "domain": existing_site.get("primary") or host_domain,
                                            "port": site_spec["port"],
                                            "revision": existing_site.get("revision") or "",
                                        },
                                        emit,
                                    )
                            else:
                                emit(f"Tạo cấu hình Nginx cho {host_domain}…")
                                worker(machine, "site", {"operation": "create", "websites": [site_spec]}, emit)
                            emit("Tự mở port 80, 443/tcp cho Nginx trên Firewall…")
                            firewall_service.auto_open_ports(machine, store, ident, ["80", "443"], fw_call(machine, emit), emit)
                            if (not existing_site or not existing_site.get("https")) and "ssl_renewal" in inv:
                                target_dom = (existing_site.get("primary") if existing_site else None) or host_domain
                                saved_cf = _saved_cloudflare_token()
                                ssl_method = "cloudflare" if saved_cf.get("token") else "http"
                                ssl_params = {
                                    "domain": target_dom,
                                    "method": ssl_method,
                                    "email": f"admin@{target_dom}",
                                    "token": saved_cf.get("token", ""),
                                    "http2": bool((inv.get("capabilities") or {}).get("http2")),
                                    "force_https": True,
                                    "reuse_existing": True,
                                }
                                emit(f"Tự cấp SSL ({ssl_method}) cho {target_dom} để truy cập HTTPS…")
                                try:
                                    if existing_site and not existing_site.get("managed"):
                                        worker(machine, "external-certificate", {
                                            **ssl_params,
                                            "file_id": existing_site.get("file_id", ""),
                                            "revision": existing_site.get("revision", ""),
                                            "names": app_cfg.get("nginx_names") or [],
                                        }, emit)
                                    else:
                                        worker(machine, "site", {"operation": "certificate", **ssl_params}, emit)
                                except Exception as ssl_exc:
                                    emit(f"Cảnh báo: Chưa tự cấp SSL cho {target_dom} ({ssl_exc}).")
                        if app_cfg.get("open_firewall") and app_cfg.get("runtime_mode") != "none":
                            emit(f"Mở port {app_cfg['port']}/tcp trên Firewall…")
                            firewall_service.auto_open_ports(machine, store, ident, [str(app_cfg["port"])], fw_call(machine, emit), emit)
                        store.update_fields(
                            "vps-apps",
                            app_id,
                            {
                                "last_deploy_at": now(),
                                "last_status": "running" if res.get("deferred_runtime") else "succeeded",
                                "last_commit": res.get("commit", ""),
                                "last_commit_message": res.get("commit_message", ""),
                                "last_job_id": key,
                            },
                        )
                        if local_archive is not None:
                            local_archive.unlink(missing_ok=True)
                        if res.pop("deferred_runtime", False):
                            deferred_step = ("deploy-runtime", dict(app_cfg, _restart_token=key))
                            job["restart_check"] = {"port": int(app_cfg.get("port") or 8765),
                                                    "deadline": time.time() + 120, "app_id": app_id}
                            res["manager_restart"] = True
                            emit("Đang chờ ZM Manager khởi động lại và kiểm tra HTTP…")
                        result = res
                    except Exception:
                        store.update_fields("vps-apps", app_id, {"last_status": "failed", "last_job_id": key})
                        raise
                elif action == "deploy-control":
                    params = dict(body if isinstance(body, dict) else body.model_dump())
                    result = worker(machine, "deploy-control", params, emit)
                    if result.pop("deferred_control", False):
                        deferred_step = ("deploy-control", params)
                        result["manager_restart"] = True
                        emit("ZM Manager sẽ thực hiện thao tác sau vài giây, giao diện có thể mất kết nối tạm thời.")
                elif action == "deploy-remove":
                    params = dict(body if isinstance(body, dict) else body.model_dump())
                    result = worker(machine, "deploy-remove", params, emit)
                    store.delete("vps-apps", params["app_id"])
                elif action == "db-control":
                    payload = dict(body if isinstance(body, dict) else body.model_dump())
                    result = worker(machine, "db-control", payload, emit)
                    if payload.get("operation") == "remove" and payload.get("db_id"):
                        store.delete("vps-databases", payload["db_id"])
                else:
                    payload = body if isinstance(body, dict) else body.model_dump()
                    result = worker(machine, action, payload, emit)
                    if action == "install" and any(pkg in {"nginx", "nginx-service"} for pkg in (payload.get("packages") or [])):
                        emit("Tự mở port 80, 443/tcp cho Nginx trên Firewall…")
                        firewall_service.auto_open_ports(machine, store, ident, ["80", "443"], fw_call(machine, emit), emit)
                    elif action == "native-install" and str(payload.get("name") or "").strip().lower() == "nginx":
                        emit("Tự mở port 80, 443/tcp cho Nginx trên Firewall…")
                        firewall_service.auto_open_ports(machine, store, ident, ["80", "443"], fw_call(machine, emit), emit)
                    elif action == "nginx-import" or (action == "site" and payload.get("operation") in {"create", "enable", "save"}):
                        emit("Tự mở port 80, 443/tcp cho website Nginx trên Firewall…")
                        firewall_service.auto_open_ports(machine, store, ident, ["80", "443"], fw_call(machine, emit), emit)
                job.update(status="succeeded", result=result)
            except Exception as exc:
                job.update(status="failed", error=str(exc))
            finally:
                try:
                    if action=="hostname":
                        with overview_lock(ident):
                            try:
                                cached=store.get("vps-overviews",ident)
                            except KeyError:
                                cached=None
                            if job["status"]=="succeeded":
                                new_host=job["result"]["hostname"]
                                store.update_fields("machines",ident,{"name":new_host})
                                if cached:
                                    cached["data"]["host"]=new_host
                                    store.save("vps-overviews",cached,ident)
                            elif cached:
                                store.delete("vps-overviews",ident)
                    if action in {"install","uninstall","native-install","maintain","git-install","git-update","deploy-run"}:
                        with overview_lock(ident):
                            store.delete("vps-overviews",ident)
                        if action in {"install","uninstall","native-install","maintain"}:
                            with overview_lock(("traffic", ident)):
                                store.delete("vps-traffic", ident)
                    schedule = deferred_step and job["status"] == "succeeded"
                    if schedule and job.get("restart_check"):
                        job["status"] = "running"
                    else:
                        job["finished_at"] = now()
                    store.save("jobs", job, key)
                    if schedule:
                        # The job is persisted first: the deferred step may restart this Manager.
                        try:
                            worker(machine, "deploy-detach", {
                                "inner_action": deferred_step[0],
                                "inner_params": deferred_step[1],
                                "worker_source": (ROOT / "backend/deploy_worker.py").read_text(encoding="utf-8"),
                                "delay": 3,
                            }, lambda _: None)
                        except Exception as exc:
                            job.update(status="failed", finished_at=now(), error=f"Không lên lịch được bước khởi động lại: {exc}")
                            job.pop("result", None)
                            store.save("jobs", job, key)
                            if job.get("restart_check"):
                                store.update_fields("vps-apps", app_id, {"last_status": "failed"}, expected={"last_job_id": key})
                        else:
                            if job.get("restart_check"):
                                verify_restart(store, job, machine)
                finally:
                    app.state.slots.release(key)

        try:
            queued = store.save("jobs", job, key)
            app.state.pool.submit(run)
            return queued
        except Exception:
            app.state.slots.release(key)
            raise

    class NginxCopy(BaseModel):
        source_machine: str = Field(min_length=1, max_length=64)
        target_machines: list[str] = Field(min_length=1, max_length=50)
        file_ids: list[str] = Field(min_length=1, max_length=100)
        include_ssl: bool = True
        overwrite: bool = False
        reissue_ssl: bool = False
        email: str = Field(default="", max_length=254)
        token: str = Field(default="", max_length=256, repr=False)

    @app.post("/api/vps/nginx/copy", status_code=202)
    def nginx_copy(body: NginxCopy):
        src = record("machines", body.source_machine)
        try:
            exported = worker(src, "nginx-export", {"file_ids": body.file_ids, "include_ssl": body.include_ssl}, lambda _: None)
        except (RuntimeError, OSError) as exc:
            raise HTTPException(422, str(exc)) from None
        if not exported.get("sites"):
            raise HTTPException(422, "Không tìm thấy site nào để copy.")
        cf_token = body.token.strip() or _saved_cloudflare_token().get("token", "")
        if body.reissue_ssl and body.token.strip():
            app.state.store.save("secrets", {"token": cf_token, "name": "default", "updated_at": now()}, "cloudflare_token")
        results = []
        for ident in dict.fromkeys(body.target_machines):
            if ident == body.source_machine:
                continue
            try:
                m = record("machines", ident)
                job = queue_job(
                    ident,
                    "nginx-import",
                    Operation(
                        sites=exported["sites"],
                        overwrite=body.overwrite,
                        update_renewal=body.reissue_ssl,
                        email=body.email.strip(),
                        token=cf_token,
                    ),
                    m,
                )
                results.append({"machine": ident, "job": job["id"]})
            except HTTPException as exc:
                results.append({"machine": ident, "error": exc.detail})
        return results

    @app.post("/api/vps/batches/{action}", status_code=202)
    def batch(action: str, body: BatchOperation):
        if action not in {"install","uninstall","cloudflare-token","nginx-reload"} and not (action == "site" and body.operation.operation == "create"):
            raise HTTPException(422, "Chọn cài phần mềm, tạo website hoặc reload Nginx.")
        results = []
        for ident in dict.fromkeys(body.machines):
            try:
                job = submit(ident, action, body.operation)
                results.append({"machine": ident, "job": job["id"]})
            except HTTPException as exc:
                results.append({"machine": ident, "error": exc.detail})
        return results

    sftp_transfers = sftp_service.TransferManager()

    def sftp_machine(ident: str, request: Request):
        is_admin = (not app.state.auth.enabled) or bool(
            getattr(request.state, "session", None) and request.state.session.get("role") == "admin"
        )
        if ident == "__local__":
            if not is_admin:
                raise HTTPException(403, "Chỉ Admin mới có quyền truy cập tệp cục bộ (local).")
            return {"id": "__local__", "name": "Local", "mode": "local"}
        machine = record("machines", ident)
        if machine.get("mode") == "local" and not is_admin:
            raise HTTPException(403, "Chỉ Admin mới có quyền truy cập tệp cục bộ (local).")
        return machine

    class SftpPathBody(BaseModel):
        path: str = Field(min_length=1, max_length=4096)

    class SftpRenameBody(BaseModel):
        old_path: str = Field(min_length=1, max_length=4096)
        new_path: str = Field(min_length=1, max_length=4096)

    class SftpDeleteBody(BaseModel):
        paths: list[str] = Field(min_length=1)

    class SftpChmodBody(BaseModel):
        path: str = Field(min_length=1, max_length=4096)
        mode: str = Field(min_length=1, max_length=8)
        recursive: bool = False

    class TerminalTemplateBody(BaseModel):
        id: str = Field(default="", max_length=64)
        name: str = Field(min_length=1, max_length=60)
        broadcast: bool = False
        panes: list[dict] = Field(min_length=1, max_length=16)

    @app.get("/api/vps/terminal-templates")
    def list_terminal_templates():
        return {"templates": app.state.store.all("terminal-templates")}

    @app.post("/api/vps/terminal-templates")
    def save_terminal_template(body: TerminalTemplateBody):
        tid = (body.id or "").strip() or f"tpl-{uuid4().hex[:12]}"
        rec = {
            "id": tid,
            "name": body.name.strip(),
            "broadcast": bool(body.broadcast),
            "panes": body.panes,
        }
        app.state.store.save("terminal-templates", rec, tid)
        return rec

    @app.delete("/api/vps/terminal-templates/{ident}")
    def delete_terminal_template(ident: str):
        app.state.store.delete("terminal-templates", ident)
        return {"deleted": True, "id": ident}

    class SftpWriteFileBody(BaseModel):
        path: str = Field(min_length=1, max_length=4096)
        content: str = ""

    class SftpTransferBody(BaseModel):
        source_machine: str = Field(min_length=1)
        target_machine: str = Field(min_length=1)
        paths: list[str] = Field(min_length=1)
        target_dir: str = Field(min_length=1, max_length=4096)
        op: Literal["copy", "move"] = "copy"

    class SftpMultiTransferBody(BaseModel):
        source_machine: str = Field(min_length=1)
        target_machines: list[str] = Field(min_length=1)
        paths: list[str] = Field(min_length=1)
        target_dir: str = Field(min_length=1, max_length=4096)

    @app.get("/api/vps/machines/{ident}/sftp/list")
    def sftp_list(ident: str, request: Request, path: str = Query(default="", max_length=4096), show_hidden: bool = False, fallback: bool = False):
        try:
            return sftp_service.list_dir(sftp_machine(ident, request), path=path, show_hidden=show_hidden, fallback_parent=fallback, store=app.state.store)
        except (OSError, ValueError, RuntimeError) as exc:
            raise HTTPException(422, str(exc)) from None

    @app.post("/api/vps/machines/{ident}/sftp/mkdir")
    def sftp_mkdir(ident: str, body: SftpPathBody, request: Request):
        try:
            return sftp_service.mkdir(sftp_machine(ident, request), body.path, store=app.state.store)
        except (OSError, ValueError, RuntimeError) as exc:
            raise HTTPException(422, str(exc)) from None

    @app.post("/api/vps/machines/{ident}/sftp/touch")
    def sftp_touch(ident: str, body: SftpPathBody, request: Request):
        try:
            return sftp_service.touch(sftp_machine(ident, request), body.path, store=app.state.store)
        except (OSError, ValueError, RuntimeError) as exc:
            raise HTTPException(422, str(exc)) from None

    @app.post("/api/vps/machines/{ident}/sftp/rename")
    def sftp_rename(ident: str, body: SftpRenameBody, request: Request):
        try:
            return sftp_service.rename(sftp_machine(ident, request), body.old_path, body.new_path, store=app.state.store)
        except (OSError, ValueError, RuntimeError) as exc:
            raise HTTPException(422, str(exc)) from None

    @app.post("/api/vps/machines/{ident}/sftp/delete")
    def sftp_delete(ident: str, body: SftpDeleteBody, request: Request):
        try:
            return sftp_service.delete_paths(sftp_machine(ident, request), body.paths, store=app.state.store)
        except (OSError, ValueError, RuntimeError) as exc:
            raise HTTPException(422, str(exc)) from None

    @app.post("/api/vps/machines/{ident}/sftp/chmod")
    def sftp_chmod(ident: str, body: SftpChmodBody, request: Request):
        try:
            return sftp_service.chmod(sftp_machine(ident, request), body.path, body.mode, recursive=body.recursive, store=app.state.store)
        except (OSError, ValueError, RuntimeError) as exc:
            raise HTTPException(422, str(exc)) from None

    @app.get("/api/vps/machines/{ident}/sftp/file")
    def sftp_read_file(ident: str, request: Request, path: str = Query(min_length=1, max_length=4096)):
        try:
            return sftp_service.read_text_file(sftp_machine(ident, request), path, store=app.state.store)
        except (OSError, ValueError, RuntimeError) as exc:
            raise HTTPException(422, str(exc)) from None

    @app.put("/api/vps/machines/{ident}/sftp/file")
    def sftp_write_file(ident: str, body: SftpWriteFileBody, request: Request):
        try:
            return sftp_service.write_text_file(sftp_machine(ident, request), body.path, body.content, store=app.state.store)
        except (OSError, ValueError, RuntimeError) as exc:
            raise HTTPException(422, str(exc)) from None

    @app.get("/api/vps/machines/{ident}/sftp/download")
    def sftp_download(ident: str, request: Request, paths: list[str] = Query(min_length=1)):
        try:
            filename, media_type, iterator = sftp_service.prepare_download(sftp_machine(ident, request), paths, store=app.state.store)
        except (OSError, ValueError, RuntimeError) as exc:
            raise HTTPException(422, str(exc)) from None
        safe_hdr = filename.replace('"', "")
        return StreamingResponse(
            iterator,
            media_type=media_type,
            headers={"Content-Disposition": f'attachment; filename="{safe_hdr}"'},
        )

    @app.post("/api/vps/machines/{ident}/sftp/upload")
    async def sftp_upload(
        ident: str,
        request: Request,
        path: str = Query(default="~", max_length=4096),
        filename: str = Query(min_length=1, max_length=255),
        offset: int = Query(default=0, ge=0),
    ):
        try:
            return await sftp_service.upload_from_request_stream(
                sftp_machine(ident, request), path, filename, request, offset=offset, store=app.state.store
            )
        except (OSError, ValueError, RuntimeError) as exc:
            raise HTTPException(422, str(exc)) from None

    @app.post("/api/vps/sftp/transfer", status_code=202)
    def sftp_transfer(body: SftpTransferBody, request: Request):
        try:
            src = sftp_machine(body.source_machine, request)
            dst = sftp_machine(body.target_machine, request)
            return sftp_transfers.start(
                current_workspace_id(), src, dst, body.paths, body.target_dir, op=body.op, store=app.state.store
            )
        except (OSError, ValueError, RuntimeError) as exc:
            raise HTTPException(422, str(exc)) from None

    @app.post("/api/vps/sftp/transfer-multi", status_code=202)
    def sftp_transfer_multi(body: SftpMultiTransferBody, request: Request):
        src = sftp_machine(body.source_machine, request)
        ws_id = current_workspace_id()
        results = []
        for target_id in dict.fromkeys(body.target_machines):
            try:
                dst = sftp_machine(target_id, request)
                job = sftp_transfers.start(
                    ws_id, src, dst, body.paths, body.target_dir, op="copy", store=app.state.store
                )
                results.append({"machine": target_id, "job": job})
            except (HTTPException, OSError, ValueError, RuntimeError) as exc:
                detail = exc.detail if isinstance(exc, HTTPException) else str(exc)
                results.append({"machine": target_id, "error": detail})
        return results

    @app.get("/api/vps/sftp/transfers/{transfer_id}")
    def sftp_transfer_status(transfer_id: str):
        try:
            return sftp_transfers.get(transfer_id, current_workspace_id())
        except KeyError:
            raise HTTPException(404, "Không tìm thấy tác vụ truyền file.") from None

    @app.post("/api/vps/sftp/transfers/{transfer_id}/cancel")
    def sftp_transfer_cancel(transfer_id: str):
        try:
            return sftp_transfers.cancel(transfer_id, current_workspace_id())
        except KeyError:
            raise HTTPException(404, "Không tìm thấy tác vụ truyền file.") from None

    @app.api_route("/vps/", methods=["GET", "HEAD"])
    def index(request: Request):
        frontend = ROOT / "frontend"
        shared_frontend = ROOT.parents[1] / "shared" / "manager_core" / "frontend"
        return render_html_page(
            frontend / "index.html",
            request,
            canonical_path="/vps/",
            asset_dirs=(frontend, shared_frontend),
            app_name="ZM VPS Manager",
            app_description="Quản lý VPS Linux tập trung: Nginx & SSL, Docker Compose, Firewall, SFTP 2 khung và SSH Terminal đa tab.",
        )

    app.mount(
        "/vps/static", StaticFiles(directory=ROOT / "frontend"), name="vps-static"
    )


def create_app(data_dir=None):
    @asynccontextmanager
    async def lifespan(app):
        ws_stores = init_app_state(app, data_dir, app_name="vps")
        import anyio.to_thread
        anyio.to_thread.current_default_thread_limiter().total_tokens = int(os.getenv("ZM_HTTP_THREADS", "200"))
        with ThreadPoolExecutor(max_workers=int(os.getenv("ZM_JOB_WORKERS", "32"))) as app_pool:
            app.state.pool = app_pool
            app.state.stop = threading.Event()
            for ws_id, ws_store in ws_stores:
                for job in ws_store.all("jobs"):
                    if job["action"].startswith("vps_") and job["status"] in {"queued", "running"}:
                        app.state.recover_vps_job(ws_store, ws_id, job)
            try:
                yield
            finally:
                app.state.stop.set()
        app.state.slots.close()

    app = FastAPI(
        title="ZM VPS Manager", lifespan=lifespan, docs_url=None, redoc_url=None
    )
    app.add_middleware(GZipMiddleware, minimum_size=500)
    from fastapi.exceptions import RequestValidationError
    from fastapi.responses import JSONResponse

    @app.exception_handler(RequestValidationError)
    async def invalid(request, exc):
        return JSONResponse(
            {"detail": "Kiểm tra định dạng các trường đã nhập."}, status_code=422
        )

    register_auth(app, "/vps/static/manager.css")
    register_storage_routes(app)
    register(app)

    @app.api_route("/", methods=["GET", "HEAD"])
    def home():
        return RedirectResponse("/vps/")

    return app
