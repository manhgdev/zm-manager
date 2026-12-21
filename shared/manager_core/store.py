import json
import logging
import os
import re
import sqlite3
import threading
import time
from pathlib import Path
from urllib.parse import urlsplit, urlunsplit
from uuid import uuid4

from cryptography.fernet import Fernet, InvalidToken

_log = logging.getLogger(__name__)

SECRET_FIELDS = frozenset({
    "ssh_password",
    "password",
    "private_key",
    "token",
    "recovery_code",
    "secret",
    "git_token",
    "env_content",
})
ENC_PREFIX = "enc:"


def mask_uri(uri: str) -> str:
    if not uri:
        return ""
    return re.sub(r"^(mongodb(?:\+srv)?://[^:/@]+):[^@]+@", r"\1:•••@", uri)


def _collection_name(kind: str) -> str:
    clean = re.sub(r"[^a-zA-Z0-9_]+", "_", (kind or "records").strip()).strip("_")
    return clean or "records"


def _encrypt_secrets(obj, cipher: Fernet):
    if isinstance(obj, dict):
        out = {}
        for k, v in obj.items():
            if k in SECRET_FIELDS and isinstance(v, str) and v and not v.startswith(ENC_PREFIX):
                out[k] = ENC_PREFIX + cipher.encrypt(v.encode("utf-8")).decode("utf-8")
            else:
                out[k] = _encrypt_secrets(v, cipher)
        return out
    if isinstance(obj, list):
        return [_encrypt_secrets(item, cipher) for item in obj]
    return obj


def _decrypt_secrets(obj, cipher: Fernet):
    if isinstance(obj, dict):
        out = {}
        for k, v in obj.items():
            if k in SECRET_FIELDS and isinstance(v, str) and v.startswith(ENC_PREFIX):
                try:
                    out[k] = cipher.decrypt(v[len(ENC_PREFIX):].encode("utf-8")).decode("utf-8")
                except InvalidToken:
                    out[k] = ""
            else:
                out[k] = _decrypt_secrets(v, cipher)
        return out
    if isinstance(obj, list):
        return [_decrypt_secrets(item, cipher) for item in obj]
    return obj


class _SqliteBackend:
    def __init__(self, path: Path, cipher: Fernet):
        self.path = path
        self.cipher = cipher
        with self.connect() as db:
            db.execute("CREATE TABLE IF NOT EXISTS records (kind TEXT, id TEXT, value TEXT, PRIMARY KEY(kind,id))")
        os.chmod(self.path, 0o600)

    def connect(self):
        return sqlite3.connect(self.path, timeout=10)

    def list_kinds(self):
        with self.connect() as db:
            rows = db.execute("SELECT DISTINCT kind FROM records").fetchall()
        return [r[0] for r in rows]

    def count_all(self):
        with self.connect() as db:
            row = db.execute("SELECT COUNT(*) FROM records").fetchone()
        return int(row[0]) if row else 0

    def save(self, kind, value, record_id=None):
        record_id = record_id or uuid4().hex
        value = dict(value, id=record_id)
        value.setdefault("_updated_at", time.time())
        encoded = self.cipher.encrypt(json.dumps(value, ensure_ascii=False, default=str).encode()).decode()
        with self.connect() as db:
            db.execute("INSERT OR REPLACE INTO records VALUES (?,?,?)", (kind, record_id, encoded))
        return value

    def all(self, kind):
        with self.connect() as db:
            rows = db.execute("SELECT value FROM records WHERE kind=? ORDER BY rowid", (kind,)).fetchall()
        return [json.loads(self.cipher.decrypt(row[0].encode())) for row in rows]

    def query(self, kind, match=None, limit=None, newest_first=False, predicate=None):
        rows = self.all(kind)
        if newest_first:
            rows.reverse()
        out = []
        for row in rows:
            if match and any(row.get(k) != v for k, v in match.items()):
                continue
            if predicate and not predicate(row):
                continue
            out.append(row)
            if limit and len(out) >= limit:
                break
        return out

    def save_many(self, records):
        saved = []
        now_ts = time.time()
        with self.connect() as db:
            for kind, value, record_id in records:
                record_id = record_id or uuid4().hex
                value = dict(value, id=record_id)
                value.setdefault("_updated_at", now_ts)
                encoded = self.cipher.encrypt(json.dumps(value, ensure_ascii=False, default=str).encode()).decode()
                db.execute("INSERT OR REPLACE INTO records VALUES (?,?,?)", (kind, record_id, encoded))
                saved.append(value)
        return saved

    def get(self, kind, record_id):
        with self.connect() as db:
            row = db.execute("SELECT value FROM records WHERE kind=? AND id=?", (kind, record_id)).fetchone()
        if not row:
            raise KeyError("Không tìm thấy hồ sơ hoặc tác vụ.")
        return json.loads(self.cipher.decrypt(row[0].encode()))

    def delete(self, kind, record_id, expected=None):
        with self.connect() as db:
            if expected is not None:
                db.execute("BEGIN IMMEDIATE")
                row = db.execute("SELECT value FROM records WHERE kind=? AND id=?", (kind, record_id)).fetchone()
                if not row or json.loads(self.cipher.decrypt(row[0].encode())) != expected:
                    return False
            deleted = db.execute("DELETE FROM records WHERE kind=? AND id=?", (kind, record_id)).rowcount
            if kind == "profiles":
                db.execute("DELETE FROM records WHERE kind=?", ("user-passwords:" + record_id,))
            return bool(deleted)

    def update_fields(self, kind, record_id, changes, expected=None):
        with self.connect() as db:
            db.execute("BEGIN IMMEDIATE")
            row = db.execute("SELECT value FROM records WHERE kind=? AND id=?", (kind, record_id)).fetchone()
            if not row:
                return None
            current = json.loads(self.cipher.decrypt(row[0].encode()))
            if expected and any(current.get(k) != v for k, v in expected.items()):
                return None
            current.update(changes)
            current["_updated_at"] = time.time()
            encoded = self.cipher.encrypt(json.dumps(current, ensure_ascii=False, default=str).encode()).decode()
            db.execute("UPDATE records SET value=? WHERE kind=? AND id=?", (encoded, kind, record_id))
            return current


class _MongoBackend:
    """Mongoose-style MongoDB document backend storing each `kind` as its own collection."""

    def __init__(self, uri: str, database: str, cipher: Fernet, client=None, local_key_bytes: bytes = b"", workspace_id: str = "default"):
        from pymongo import MongoClient

        self.uri = uri
        self.database_name = (database or "zm_manager").strip() or "zm_manager"
        self.cipher = cipher
        self.workspace_id = workspace_id or "default"
        self._local_key_bytes = local_key_bytes
        self._cipher_synced = False
        self.client = client or MongoClient(uri, serverSelectionTimeoutMS=5000, connectTimeoutMS=5000)
        self.db = self.client[self.database_name]
        self._cache_lock = threading.RLock()
        self._all_cache = {}
        self._item_cache = {}
        self._indexed = set()

    def _ensure_cipher(self):
        if self._cipher_synced:
            return
        env_key = os.environ.get("ZM_ENCRYPTION_KEY", "").strip()
        if env_key:
            self.cipher = Fernet(env_key.encode("utf-8"))
            self._cipher_synced = True
            return
        if not self._local_key_bytes:
            return
        try:
            meta = self.db["_zm_meta"]
            doc = meta.find_one({"_id": "cipher_key"})
            if not doc or not doc.get("key"):
                meta.update_one(
                    {"_id": "cipher_key"},
                    {"$setOnInsert": {"key": self._local_key_bytes.decode("utf-8")}},
                    upsert=True,
                )
                doc = meta.find_one({"_id": "cipher_key"})
            if doc and doc.get("key"):
                self.cipher = Fernet(doc["key"].encode("utf-8"))
            self._cipher_synced = True
        except Exception:
            pass

    def _invalidate(self, kind: str = None):
        with self._cache_lock:
            if kind is None:
                self._all_cache.clear()
                self._item_cache.clear()
            else:
                self._all_cache.pop(kind, None)
                for k in [key for key in self._item_cache if key[0] == kind]:
                    self._item_cache.pop(k, None)

    def close(self):
        try:
            self.client.close()
        except Exception:
            pass

    def _scoped(self) -> bool:
        return bool(self.workspace_id and self.workspace_id != "default")

    def _doc_id(self, record_id: str) -> str:
        return f"{self.workspace_id}:{record_id}" if self._scoped() else record_id

    def _ws_filter(self, extra: dict | None = None) -> dict:
        flt = {"_ws": self.workspace_id} if self._scoped() else {"_ws": {"$exists": False}}
        if extra:
            flt.update(extra)
        return flt

    def _col(self, kind: str):
        return self.db[_collection_name(kind)]

    def _prepare_doc(self, kind: str, value: dict, record_id: str) -> dict:
        self._ensure_cipher()
        payload = dict(value, id=record_id)
        payload.setdefault("_updated_at", time.time())
        clean = json.loads(json.dumps(payload, ensure_ascii=False, default=str))
        encrypted = _encrypt_secrets(clean, self.cipher)
        encrypted["_id"] = self._doc_id(record_id)
        encrypted["_kind"] = kind
        if self._scoped():
            encrypted["_ws"] = self.workspace_id
        return encrypted

    def _decode_doc(self, doc: dict) -> dict:
        self._ensure_cipher()
        out = {k: v for k, v in doc.items() if k not in ("_id", "_kind", "_ws")}
        return _decrypt_secrets(out, self.cipher)

    def list_kinds(self):
        kinds = []
        flt = self._ws_filter()
        for name in self.db.list_collection_names():
            if name.startswith("system.") or name in {"_zm_probe", "_zm_meta"}:
                continue
            sample = self.db[name].find_one(flt, {"_kind": 1})
            if sample:
                kinds.append(sample["_kind"] if "_kind" in sample else name)
        return kinds

    def count_all(self):
        total = 0
        flt = self._ws_filter()
        for name in self.db.list_collection_names():
            if name.startswith("system.") or name in {"_zm_probe", "_zm_meta"}:
                continue
            total += self.db[name].count_documents(flt)
        return total

    def save(self, kind, value, record_id=None):
        record_id = record_id or uuid4().hex
        doc = self._prepare_doc(kind, value, record_id)
        self._col(kind).replace_one({"_id": self._doc_id(record_id)}, doc, upsert=True)
        self._invalidate(kind)
        return dict(value, id=record_id)

    def all(self, kind):
        now = time.monotonic()
        with self._cache_lock:
            cached = self._all_cache.get(kind)
            if kind not in {"users", "jobs"} and cached and cached[0] > now:
                return [dict(item) for item in cached[1]]
        docs = [self._decode_doc(d) for d in self._col(kind).find(self._ws_filter())]
        with self._cache_lock:
            self._all_cache[kind] = (time.monotonic() + 8.0, docs)
            for item in docs:
                if "id" in item:
                    self._item_cache[(kind, item["id"])] = (time.monotonic() + 8.0, item)
        return [dict(item) for item in docs]

    def query(self, kind, match=None, limit=None, newest_first=False, predicate=None):
        """Server-side filtered read so hot paths never download a whole collection (e.g. thousands of jobs)."""
        col = self._col(kind)
        if match and kind not in self._indexed:
            self._indexed.add(kind)
            try:
                col.create_index([(k, 1) for k in match] + [("created_at", -1)], background=True)
            except Exception as exc:
                _log.debug("Index creation skipped for %s: %s", kind, exc)
        cursor = col.find(self._ws_filter(dict(match or {})))
        if newest_first:
            cursor = cursor.sort([("created_at", -1), ("_id", -1)])
        if limit and not predicate:
            cursor = cursor.limit(int(limit))
        else:
            cursor = cursor.batch_size(max(int(limit or 100), 50))
        out = []
        for doc in cursor:
            item = self._decode_doc(doc)
            if predicate and not predicate(item):
                continue
            out.append(item)
            if limit and len(out) >= limit:
                break
        return out

    def save_many(self, records):
        from pymongo import ReplaceOne

        saved = []
        grouped = {}
        for kind, value, record_id in records:
            record_id = record_id or uuid4().hex
            doc = self._prepare_doc(kind, value, record_id)
            grouped.setdefault(kind, []).append(ReplaceOne({"_id": self._doc_id(record_id)}, doc, upsert=True))
            saved.append(dict(value, id=record_id))
        for kind, ops in grouped.items():
            if ops:
                self._col(kind).bulk_write(ops, ordered=False)
                self._invalidate(kind)
        return saved

    def get(self, kind, record_id):
        now = time.monotonic()
        with self._cache_lock:
            cached = self._item_cache.get((kind, record_id))
            if kind not in {"users", "jobs"} and cached and cached[0] > now:
                return dict(cached[1])
        doc = self._col(kind).find_one(self._ws_filter({"_id": self._doc_id(record_id)}))
        if not doc:
            raise KeyError("Không tìm thấy hồ sơ hoặc tác vụ.")
        decoded = self._decode_doc(doc)
        with self._cache_lock:
            self._item_cache[(kind, record_id)] = (time.monotonic() + 8.0, decoded)
        return dict(decoded)

    def delete(self, kind, record_id, expected=None):
        flt = self._ws_filter({"_id": self._doc_id(record_id)})
        if expected is not None:
            doc = self._col(kind).find_one(flt)
            if not doc or self._decode_doc(doc) != expected:
                return False
        res = self._col(kind).delete_one(flt)
        self._invalidate(kind)
        if kind == "profiles":
            self.db[_collection_name("user-passwords:" + record_id)].drop()
            self._invalidate("user-passwords:" + record_id)
        return bool(res.deleted_count)

    def update_fields(self, kind, record_id, changes, expected=None):
        col = self._col(kind)
        selector = self._ws_filter({"_id": self._doc_id(record_id)})
        doc = col.find_one(selector)
        if not doc:
            return None
        current = self._decode_doc(doc)
        if expected and any(current.get(k) != v for k, v in expected.items()):
            return None
        current.update(changes)
        current["_updated_at"] = time.time()
        updated_doc = self._prepare_doc(kind, current, record_id)
        for k in SECRET_FIELDS:
            if k not in changes and not current.get(k) and isinstance(doc.get(k), str) and doc[k].startswith(ENC_PREFIX):
                updated_doc[k] = doc[k]
        if not col.replace_one(selector, updated_doc).matched_count:
            return None
        self._invalidate(kind)
        return current


class _DualBackend:
    """Dual-write backend: reads from MongoDB and mirrors all writes to local SQLite automatically."""

    def __init__(self, mongo: _MongoBackend, sqlite: _SqliteBackend):
        self.mongo = mongo
        self.sqlite = sqlite

    def list_kinds(self):
        return self.mongo.list_kinds()

    def count_all(self):
        return self.mongo.count_all()

    def _mirror(self, fn, *args):
        try:
            fn(*args)
        except Exception as exc:
            _log.debug("SQLite mirror write skipped: %s", exc)

    def save(self, kind, value, record_id=None):
        res = self.mongo.save(kind, value, record_id)
        self._mirror(self.sqlite.save, kind, res, res["id"])
        return res

    def all(self, kind):
        return self.mongo.all(kind)

    def query(self, kind, match=None, limit=None, newest_first=False, predicate=None):
        return self.mongo.query(kind, match, limit, newest_first, predicate)

    def save_many(self, records):
        saved = self.mongo.save_many(records)
        normalized = [(kind, val, val["id"]) for (kind, _, _), val in zip(records, saved)]
        if normalized:
            self._mirror(self.sqlite.save_many, normalized)
        return saved

    def get(self, kind, record_id):
        return self.mongo.get(kind, record_id)

    def delete(self, kind, record_id, expected=None):
        ok = self.mongo.delete(kind, record_id, expected)
        if ok or expected is None:
            self._mirror(self.sqlite.delete, kind, record_id)
        return ok

    def update_fields(self, kind, record_id, changes, expected=None):
        res = self.mongo.update_fields(kind, record_id, changes, expected)
        if res is not None:
            self._mirror(self.sqlite.save, kind, res, record_id)
        return res


def test_mongo_storage(uri: str, database: str = "zm_manager", client=None) -> dict:
    from pymongo import MongoClient

    own_client = client is None
    mc = client or MongoClient(uri, serverSelectionTimeoutMS=5000, connectTimeoutMS=5000)
    try:
        t0 = time.monotonic()
        info = mc.admin.command("ping")
        if not info.get("ok"):
            raise RuntimeError("MongoDB ping thất bại.")
        build = mc.admin.command("buildInfo")
        db_name = (database or "zm_manager").strip() or "zm_manager"
        db = mc[db_name]
        probe_id = f"probe_{uuid4().hex[:8]}"
        db["_zm_probe"].replace_one({"_id": probe_id}, {"_id": probe_id, "ok": True}, upsert=True)
        db["_zm_probe"].delete_one({"_id": probe_id})
        cols = [c for c in db.list_collection_names() if not c.startswith("system.") and c != "_zm_probe"]
        return {
            "ok": True,
            "database": db_name,
            "version": build.get("version", ""),
            "latency_ms": round((time.monotonic() - t0) * 1000, 1),
            "collections": cols,
        }
    finally:
        if own_client:
            mc.close()


def _record_ts(rec: dict | None) -> float:
    if not isinstance(rec, dict):
        return 0.0
    try:
        return float(rec.get("_updated_at") or 0.0)
    except (TypeError, ValueError):
        return 0.0


def migrate_store(source, target, *, prefer_newer: bool = True) -> dict:
    """Copy records from source backend into target backend without letting stale data overwrite newer records."""
    total = 0
    skipped = 0
    kinds = source.list_kinds()
    existing_by_kind = {}
    for kind in kinds:
        try:
            existing_by_kind[kind] = {r["id"]: r for r in target.all(kind) if r.get("id")}
        except Exception:
            existing_by_kind[kind] = {}
    existing_machines = {
        (m.get("mode"), m.get("host"), int(m.get("port") or 22), m.get("user")): m
        for m in existing_by_kind.get("machines", {}).values()
    }
    existing_users = {
        u.get("username"): u
        for u in existing_by_kind.get("users", {}).values()
        if u.get("username")
    }
    batch = []
    for kind in kinds:
        target_map = existing_by_kind.get(kind, {})
        for item in source.all(kind):
            rid = item.get("id")
            prev = target_map.get(rid)
            if kind == "machines":
                key = (item.get("mode"), item.get("host"), int(item.get("port") or 22), item.get("user"))
                prev = existing_machines.get(key) or prev
            elif kind == "users":
                uname = item.get("username")
                prev = (existing_users.get(uname) if uname else None) or prev

            if prev is not None:
                rid = prev["id"]
                src_ts = _record_ts(item)
                dst_ts = _record_ts(prev)
                if prefer_newer and dst_ts > src_ts:
                    skipped += 1
                    continue
                if prefer_newer and src_ts == 0.0 and dst_ts == 0.0:
                    # Legacy records without timestamps: preserve target's existing richer fields.
                    merged = dict(prev)
                    for k, v in item.items():
                        if v not in (None, "", [], {}):
                            merged[k] = v
                    merged["id"] = rid
                    item = merged
                else:
                    merged = dict(item, id=rid)
                    for sf in SECRET_FIELDS:
                        if not merged.get(sf) and prev.get(sf):
                            merged[sf] = prev[sf]
                    if kind == "users":
                        for keep_k in ("password_hash", "recovery_hash", "pin_hash", "email", "google_sub"):
                            if not merged.get(keep_k) and prev.get(keep_k):
                                merged[keep_k] = prev[keep_k]
                    item = merged
            batch.append((kind, item, rid))
            total += 1
    if batch:
        target.save_many(batch)
    return {"migrated": total, "skipped": skipped, "kinds": len(kinds)}


class Store:
    def __init__(self, directory, app_name: str = "shared", workspace_id: str = "default"):
        self.app_name = app_name
        self.workspace_id = workspace_id or "default"
        self.directory = Path(directory).expanduser().resolve()
        self.directory.mkdir(mode=0o700, parents=True, exist_ok=True)
        os.chmod(self.directory, 0o700)
        env_key = os.environ.get("ZM_ENCRYPTION_KEY", "").strip()
        if env_key:
            self.key_bytes = env_key.encode("utf-8")
        else:
            key = self.directory / "secret.key"
            if not key.exists():
                fd = os.open(key, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600)
                with os.fdopen(fd, "wb") as output:
                    output.write(Fernet.generate_key())
            self.key_bytes = key.read_bytes()
        self.cipher = Fernet(self.key_bytes)
        self.path = self.directory / "manager.sqlite3"
        self.config_path = self.directory / "storage_config.json"
        self._lock = threading.RLock()
        self._config_mtime = None
        self._sqlite = _SqliteBackend(self.path, self.cipher)
        self._mongo = None
        self._mongo_error = ""
        self._active = self._sqlite
        self._backend_name = "sqlite"
        self.reload()
        from shared.manager_core.ssh_transport import register_key_store
        register_key_store(self)

    def _read_config(self) -> dict:
        if not self.config_path.exists():
            return {"backend": "sqlite", "database": "zm_manager", "mongo_uri_enc": ""}
        try:
            return json.loads(self.config_path.read_text(encoding="utf-8"))
        except Exception:
            return {"backend": "sqlite", "database": "zm_manager", "mongo_uri_enc": ""}

    def _write_config(self, cfg: dict):
        fd = os.open(self.config_path, os.O_CREAT | os.O_WRONLY | os.O_TRUNC, 0o600)
        with os.fdopen(fd, "w", encoding="utf-8") as f:
            json.dump(cfg, f, indent=2)
        os.chmod(self.config_path, 0o600)

    def _decrypt_uri(self, cfg: dict) -> str:
        enc = cfg.get("mongo_uri_enc") or ""
        if not enc:
            return ""
        try:
            return self.cipher.decrypt(enc.encode("utf-8")).decode("utf-8")
        except Exception:
            return ""

    def _effective_cfg(self, cfg: dict) -> dict:
        apps = cfg.get("apps") or {}
        if self.app_name in apps:
            return apps[self.app_name]
        return cfg

    def reload(self):
        with self._lock:
            self._config_mtime = self.config_path.stat().st_mtime if self.config_path.exists() else None
            cfg = self._effective_cfg(self._read_config())
            if self._mongo is not None:
                self._mongo.close()
                self._mongo = None
            self._mongo_error = ""
            uri = self._decrypt_uri(cfg)
            if cfg.get("backend") == "mongodb" and uri:
                candidate = _MongoBackend(uri, cfg.get("database") or "zm_manager", self.cipher, local_key_bytes=self.key_bytes, workspace_id=self.workspace_id)
                try:
                    candidate.client.admin.command("ping")
                except Exception as exc:
                    candidate.close()
                    self._mongo_error = str(exc)
                    _log.warning(
                        "MongoDB storage backend unavailable (%s); falling back to local SQLite so Manager can still start.",
                        exc,
                    )
                    self._active = self._sqlite
                    self._backend_name = "sqlite"
                    return
                self._mongo = candidate
                self._active = _DualBackend(self._mongo, self._sqlite)
                self._backend_name = "mongodb"
                self._schedule_sqlite_mirror(candidate)
            else:
                self._active = self._sqlite
                self._backend_name = "sqlite"

    def _schedule_sqlite_mirror(self, mongo_backend: _MongoBackend):
        """Background pull from MongoDB into local SQLite so local fallback always has fresh users/OAuth/machines."""
        sync_kinds = (
            "users",
            "oauth",
            "profiles",
            "machines",
            "ssh-keys",
            "oci-accounts",
            "oci-links",
            "backup-schedules",
        )

        def _run():
            try:
                batch = []
                for kind in sync_kinds:
                    if self._mongo is not mongo_backend:
                        return
                    for item in mongo_backend.all(kind):
                        rid = item.get("id")
                        if rid:
                            batch.append((kind, item, rid))
                if batch and self._mongo is mongo_backend:
                    self._sqlite.save_many(batch)
            except Exception as exc:
                _log.debug("Background MongoDB->SQLite mirror skipped: %s", exc)

        threading.Thread(target=_run, name=f"zm-sqlite-mirror-{self.workspace_id}", daemon=True).start()

    def storage_info(self) -> dict:
        cfg = self._effective_cfg(self._read_config())
        uri = self._decrypt_uri(cfg)
        info = {
            "app_name": self.app_name,
            "backend": self._backend_name,
            "database": cfg.get("database") or "zm_manager",
            "has_uri": bool(uri),
            "uri_masked": mask_uri(uri),
            "sqlite_count": self._sqlite.count_all(),
            "mongo_count": None,
            "mongo_error": self._mongo_error,
        }
        if self._mongo is not None:
            # count_all scans every remote collection; reuse the result briefly so Settings opens instantly.
            cached = getattr(self, "_mongo_count_cache", None)
            if cached and cached[0] is self._mongo and cached[1] > time.monotonic():
                info["mongo_count"] = cached[2]
            else:
                try:
                    info["mongo_count"] = self._mongo.count_all()
                    self._mongo_count_cache = (self._mongo, time.monotonic() + 60, info["mongo_count"])
                except Exception:
                    info["mongo_count"] = None
        return info

    def save_storage_config(self, backend: str, uri: str = "", database: str = "zm_manager", scope: str = "both"):
        raw = self._read_config()
        cur = self._effective_cfg(raw)
        entry = {
            "backend": backend,
            "database": (database or "zm_manager").strip() or "zm_manager",
            "mongo_uri_enc": self.cipher.encrypt(uri.strip().encode("utf-8")).decode("utf-8") if uri else (cur.get("mongo_uri_enc") or ""),
        }
        apps = dict(raw.get("apps") or {})
        if scope == "both":
            apps["mongo"] = dict(entry)
            apps["vps"] = dict(entry)
            raw = {**entry, "apps": apps}
        else:
            apps[self.app_name] = dict(entry)
            raw["apps"] = apps
        self._write_config(raw)
        self.reload()

    def get_mongo_backend(self, uri: str = "", database: str = "") -> _MongoBackend:
        cfg = self._effective_cfg(self._read_config())
        real_uri = (uri or "").strip() or self._decrypt_uri(cfg)
        real_db = (database or "").strip() or cfg.get("database") or "zm_manager"
        if not real_uri:
            raise ValueError("Chưa nhập chuỗi kết nối MongoDB (URI).")
        return _MongoBackend(real_uri, real_db, self.cipher, local_key_bytes=self.key_bytes, workspace_id=self.workspace_id)

    def sqlite_backend(self) -> _SqliteBackend:
        return self._sqlite

    def mongo_coordination(self):
        self._ensure_fresh()
        return self._mongo.db["_zm_meta"] if self._mongo is not None else None

    def _ensure_fresh(self):
        mtime = self.config_path.stat().st_mtime if self.config_path.exists() else None
        if mtime != self._config_mtime:
            self.reload()

    def connect(self):
        return self._sqlite.connect()

    def save(self, kind, value, record_id=None):
        self._ensure_fresh()
        return self._active.save(kind, value, record_id)

    def all(self, kind):
        self._ensure_fresh()
        return self._active.all(kind)

    def query(self, kind, match=None, limit=None, newest_first=False, predicate=None):
        self._ensure_fresh()
        return self._active.query(kind, match, limit, newest_first, predicate)

    def save_many(self, records):
        self._ensure_fresh()
        return self._active.save_many(records)

    def get(self, kind, record_id):
        self._ensure_fresh()
        return self._active.get(kind, record_id)

    def delete(self, kind, record_id, expected=None):
        self._ensure_fresh()
        return self._active.delete(kind, record_id, expected)

    def update_fields(self, kind, record_id, changes, expected=None):
        self._ensure_fresh()
        return self._active.update_fields(kind, record_id, changes, expected)
