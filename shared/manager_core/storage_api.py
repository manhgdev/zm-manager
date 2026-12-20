"""Shared FastAPI routes for inspecting, testing, migrating, and switching app storage (SQLite <-> MongoDB)."""
import re
from urllib.parse import quote
from fastapi import HTTPException, Request
from pydantic import BaseModel, Field
from typing import Literal

from .machines import public_host
from .store import mask_uri, migrate_store, test_mongo_storage
from .workspaces import current_store


def _validate_mongo_uri_for_role(uri: str, is_admin: bool) -> None:
    if is_admin or not uri:
        return
    m = re.match(r"^mongodb(?:\+srv)?://([^/?#]+)", uri.strip(), re.IGNORECASE)
    if not m:
        raise HTTPException(422, "Chuỗi kết nối MongoDB (URI) không hợp lệ.")
    authority = m.group(1)
    if "@" in authority:
        authority = authority.rsplit("@", 1)[1]
    hosts = [part.strip() for part in authority.split(",") if part.strip()]
    if not hosts:
        raise HTTPException(422, "Chuỗi kết nối MongoDB thiếu địa chỉ host.")
    for item in hosts:
        if item.startswith("["):
            host = item[1:].split("]", 1)[0]
        else:
            host = item.rsplit(":", 1)[0]
        try:
            public_host(host)
        except ValueError:
            raise HTTPException(403, "Chỉ Admin mới có quyền kết nối MongoDB tới địa chỉ nội bộ hoặc localhost.") from None


def _profile_uri(profile: dict) -> str:
    seeds = ",".join(profile.get("seeds") or [])
    if not seeds:
        raise ValueError("Cụm MongoDB chưa có seed list.")
    options = []
    if profile.get("username"):
        options.append("authSource=" + quote(profile.get("auth_db") or "admin", safe=""))
    if profile.get("replica_set"):
        options.append("replicaSet=" + quote(profile["replica_set"], safe=""))
    if profile.get("tls"):
        options.append("tls=true")
    auth = ""
    if profile.get("username"):
        u = quote(profile["username"], safe="")
        p = quote(profile.get("password") or "", safe="")
        auth = f"{u}:{p}@" if p else f"{u}@"
    qs = ("?" + "&".join(options)) if options else ""
    return f"mongodb://{auth}{seeds}/{qs}"


class StorageTestRequest(BaseModel):
    uri: str = Field(default="", max_length=2048)
    database: str = Field(default="zm_manager", max_length=128)
    profile_id: str = Field(default="", max_length=64)


class StorageSwitchRequest(BaseModel):
    backend: Literal["sqlite", "mongodb"] = "mongodb"
    mode: Literal["system", "custom", "sqlite"] | None = None
    uri: str = Field(default="", max_length=2048)
    database: str = Field(default="zm_manager", max_length=128)
    profile_id: str = Field(default="", max_length=64)
    auto_sync: bool = True
    scope: Literal["both", "single"] = "both"


class StorageMigrateRequest(BaseModel):
    direction: Literal["sqlite_to_mongo", "mongo_to_sqlite"] = "sqlite_to_mongo"
    uri: str = Field(default="", max_length=2048)
    database: str = Field(default="zm_manager", max_length=128)
    profile_id: str = Field(default="", max_length=64)


def register_storage_routes(app):
    def resolve_uri(store, uri: str, profile_id: str) -> str:
        clean = (uri or "").strip()
        if clean:
            return clean
        if profile_id:
            return _profile_uri(store.get("profiles", profile_id))
        return ""

    @app.get("/api/storage/config")
    def get_storage_config(request: Request):
        store = current_store(request)
        info = store.storage_info()
        session = getattr(request.state, "session", None)
        is_admin = (not app.state.auth.enabled) or bool(session and session.get("role") == "admin")
        raw_cfg = store._read_config()
        eff_cfg = store._effective_cfg(raw_cfg)
        custom_storage = bool(eff_cfg.get("custom", False))
        presets = []
        for p in store.all("profiles"):
            try:
                full_uri = _profile_uri(p)
                presets.append({
                    "id": p["id"],
                    "name": p.get("name") or p["id"],
                    "uri_masked": mask_uri(full_uri),
                })
            except Exception:
                continue
        info["presets"] = presets
        info["is_admin"] = is_admin
        info["custom_storage"] = custom_storage
        if not is_admin and not custom_storage:
            info["database"] = ""
            info["uri_masked"] = ""
            info["has_uri"] = False
        return info

    @app.post("/api/storage/test")
    def test_storage(body: StorageTestRequest, request: Request):
        store = current_store(request)
        session = getattr(request.state, "session", None)
        is_admin = (not app.state.auth.enabled) or bool(session and session.get("role") == "admin")
        eff_cfg = store._effective_cfg(store._read_config())
        custom_storage = bool(eff_cfg.get("custom", False))
        uri = resolve_uri(store, body.uri, body.profile_id)
        if not is_admin:
            if not uri and not custom_storage:
                raise HTTPException(403, "Chỉ Admin mới có quyền kiểm tra kết nối MongoDB hệ thống.")
            _validate_mongo_uri_for_role(uri or store._decrypt_uri(eff_cfg), False)
        try:
            mb = store.get_mongo_backend(uri, body.database)
            try:
                return test_mongo_storage(mb.uri, mb.database_name, client=mb.client)
            finally:
                mb.close()
        except Exception as exc:
            raise HTTPException(422, str(exc)) from None

    @app.post("/api/storage/migrate")
    def migrate_storage(body: StorageMigrateRequest, request: Request):
        store = current_store(request)
        session = getattr(request.state, "session", None)
        is_admin = (not app.state.auth.enabled) or bool(session and session.get("role") == "admin")
        eff_cfg = store._effective_cfg(store._read_config())
        custom_storage = bool(eff_cfg.get("custom", False))
        uri = resolve_uri(store, body.uri, body.profile_id)
        if not is_admin:
            if not uri and not custom_storage:
                raise HTTPException(403, "Chỉ Admin mới có quyền đồng bộ trực tiếp trên MongoDB hệ thống.")
            _validate_mongo_uri_for_role(uri or store._decrypt_uri(eff_cfg), False)
        try:
            mb = store.get_mongo_backend(uri, body.database)
            try:
                test_mongo_storage(mb.uri, mb.database_name, client=mb.client)
                if body.direction == "sqlite_to_mongo":
                    res = migrate_store(store.sqlite_backend(), mb)
                else:
                    res = migrate_store(mb, store.sqlite_backend())
                return res
            finally:
                mb.close()
        except Exception as exc:
            raise HTTPException(422, str(exc)) from None

    @app.post("/api/storage/switch")
    def switch_storage(body: StorageSwitchRequest, request: Request):
        store = current_store(request)
        session = getattr(request.state, "session", None)
        is_admin = (not app.state.auth.enabled) or bool(session and session.get("role") == "admin")
        if body.mode == "system":
            if store.config_path.exists():
                store.config_path.unlink()
            root_store = app.state.store.get_store("default") if hasattr(app.state.store, "get_store") else None
            if root_store is not None and root_store is not store:
                eff = root_store._effective_cfg(root_store._read_config())
                uri = root_store._decrypt_uri(eff)
                if eff.get("backend") == "mongodb" and uri:
                    base_db = (eff.get("database") or "zm_manager").strip() or "zm_manager"
                    store.save_storage_config("mongodb", uri, base_db, scope="both")
                    return get_storage_config(request)
            store.reload()
            return get_storage_config(request)

        backend = "sqlite" if body.mode == "sqlite" else ("mongodb" if body.mode == "custom" else body.backend)
        if backend == "mongodb":
            uri = resolve_uri(store, body.uri, body.profile_id)
            if not is_admin:
                eff_cfg = store._effective_cfg(store._read_config())
                _validate_mongo_uri_for_role(uri or store._decrypt_uri(eff_cfg), False)
            try:
                mb = store.get_mongo_backend(uri, body.database)
                try:
                    test_mongo_storage(mb.uri, mb.database_name, client=mb.client)
                    # Only push SQLite -> MongoDB when genuinely migrating from SQLite, NOT when recovering from a MongoDB fallback error.
                    if body.auto_sync and store._backend_name == "sqlite" and not getattr(store, "_mongo_error", ""):
                        migrate_store(store.sqlite_backend(), mb, prefer_newer=True)
                finally:
                    mb.close()
                store.save_storage_config("mongodb", mb.uri, body.database, scope=body.scope)
                if not is_admin or body.mode == "custom":
                    cfg = store._read_config()
                    cfg["custom"] = True
                    for app_cfg in (cfg.get("apps") or {}).values():
                        if isinstance(app_cfg, dict):
                            app_cfg["custom"] = True
                    store._write_config(cfg)
            except Exception as exc:
                raise HTTPException(422, str(exc)) from None
        else:
            if body.auto_sync and store._backend_name == "mongodb":
                try:
                    mb = store.get_mongo_backend()
                    try:
                        migrate_store(mb, store.sqlite_backend())
                    finally:
                        mb.close()
                except Exception as exc:
                    raise HTTPException(422, "Đồng bộ sang SQLite thất bại. Vẫn dùng MongoDB.") from exc
            store.save_storage_config("sqlite", "", body.database, scope=body.scope)
        return get_storage_config(request)
