"""Per-user workspace Store registry, context-bound store proxy, and request store resolution."""
import contextlib
import contextvars
import os
import shutil
import threading
from pathlib import Path

from fastapi import Request

from .paths import DATA_DIR
from .store import Store

_ACTIVE_STORE: contextvars.ContextVar[Store | None] = contextvars.ContextVar("zm_active_store", default=None)
_ACTIVE_WORKSPACE: contextvars.ContextVar[str] = contextvars.ContextVar("zm_active_workspace", default="default")


def set_active_store(store: Store, workspace_id: str = "default"):
    t1 = _ACTIVE_STORE.set(store)
    t2 = _ACTIVE_WORKSPACE.set(workspace_id or "default")
    return (t1, t2)


def reset_active_store(tokens):
    t1, t2 = tokens
    _ACTIVE_STORE.reset(t1)
    _ACTIVE_WORKSPACE.reset(t2)


@contextlib.contextmanager
def use_store(store: Store, workspace_id: str = "default"):
    tokens = set_active_store(store, workspace_id)
    try:
        yield store
    finally:
        reset_active_store(tokens)


def current_workspace_id() -> str:
    return _ACTIVE_WORKSPACE.get()


class WorkspaceRegistry:
    """Thread-safe cache of Store instances keyed by workspace_id."""

    def __init__(self, root_dir, app_name: str = "shared"):
        self.root_dir = Path(root_dir).expanduser().resolve()
        self.app_name = app_name
        self._stores: dict[str, Store] = {}
        self._lock = threading.Lock()

    def workspace_dir(self, workspace_id: str) -> Path:
        if not workspace_id or workspace_id == "default":
            return self.root_dir
        clean = "".join(ch for ch in workspace_id if ch.isalnum() or ch in "-_")
        if not clean:
            raise ValueError("Workspace ID không hợp lệ.")
        return self.root_dir / "workspaces" / clean

    def get_store(self, workspace_id: str = "default") -> Store:
        key = workspace_id or "default"
        with self._lock:
            store = self._stores.get(key)
            if store is None:
                ws_dir = self.workspace_dir(key)
                store = Store(ws_dir, app_name=self.app_name, workspace_id=key)
                if key != "default":
                    try:
                        ws_eff = store._effective_cfg(store._read_config())
                        if not ws_eff.get("custom", False):
                            root_store = self._stores.get("default")
                            if root_store is None:
                                root_store = Store(self.root_dir, app_name=self.app_name, workspace_id="default")
                                self._stores["default"] = root_store
                            eff = root_store._effective_cfg(root_store._read_config())
                            uri = root_store._decrypt_uri(eff)
                            if eff.get("backend") == "mongodb" and uri:
                                base_db = (eff.get("database") or "zm_manager").strip() or "zm_manager"
                                if store._decrypt_uri(ws_eff) != uri or ws_eff.get("backend") != "mongodb" or ws_eff.get("database") != base_db:
                                    store.save_storage_config("mongodb", uri, base_db, scope="both")
                    except Exception:
                        pass
                self._stores[key] = store
            return store

    def delete_workspace(self, workspace_id: str):
        if not workspace_id or workspace_id == "default":
            return
        with self._lock:
            store = self._stores.pop(workspace_id, None)
            if store is not None and getattr(store, "_mongo", None) is not None:
                try:
                    store._mongo.close()
                except Exception:
                    pass
            target = self.workspace_dir(workspace_id)
            if target.exists():
                shutil.rmtree(target, ignore_errors=True)


class WorkspaceStoreProxy:
    """Delegates Store operations to the active request/thread workspace Store."""

    def __init__(self, registry: WorkspaceRegistry):
        object.__setattr__(self, "_registry", registry)

    def current(self) -> Store:
        active = _ACTIVE_STORE.get()
        if active is not None:
            return active
        return self._registry.get_store("default")

    def __getattr__(self, name):
        return getattr(self.current(), name)

    def __setattr__(self, name, value):
        setattr(self.current(), name, value)


def current_store(request: Request | None = None) -> Store:
    """Return the active workspace Store for the current request or context."""
    if request is not None:
        store = getattr(request.state, "store", None)
        if store is not None:
            return store
    active = _ACTIVE_STORE.get()
    if active is not None:
        return active
    if request is not None:
        return request.app.state.store
    raise RuntimeError("No active Store in context.")


def init_app_state(app, data_dir=None, *, app_name: str):
    """Initialize shared workspace registry, auth, job slots, and return (ws_id, store) pairs."""
    from .auth import Auth
    from .job_slots import JobSlots

    root_dir = data_dir or os.environ.get("MONGO_MANAGER_DATA", DATA_DIR)
    app.state.workspaces = WorkspaceRegistry(root_dir, app_name=app_name)
    system_store = app.state.workspaces.get_store("default")
    app.state.system_store = system_store
    app.state.store = WorkspaceStoreProxy(app.state.workspaces)
    app.state.auth = Auth(system_store)
    app.state.slots = JobSlots(app.state.store, app.state.workspaces.root_dir)
    app.state.admin_lock = threading.Lock()
    app.state.plans = {}
    ws_ids = ["default"] + [
        u.get("workspace_id")
        for u in app.state.auth.users()
        if u.get("workspace_id") and u.get("workspace_id") != "default"
    ]
    return [(ws_id, app.state.workspaces.get_store(ws_id)) for ws_id in dict.fromkeys(ws_ids)]
