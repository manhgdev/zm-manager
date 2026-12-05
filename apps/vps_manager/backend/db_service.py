"""Manager-side service for Managed Databases (PostgreSQL, MySQL, MariaDB, Redis, MongoDB)."""
import re
import secrets
from urllib.parse import quote_plus

ENGINE_SPECS = {
    "postgres": {
        "label": "PostgreSQL 16",
        "image": "postgres:16-alpine",
        "internal_port": 5432,
        "default_host_port": 5432,
        "data_dir": "/var/lib/postgresql/data",
        "default_user": "postgres",
        "default_db": "app",
        "env_var": "DATABASE_URL",
    },
    "mysql": {
        "label": "MySQL 8.4",
        "image": "mysql:8.4",
        "internal_port": 3306,
        "default_host_port": 3306,
        "data_dir": "/var/lib/mysql",
        "default_user": "app",
        "default_db": "app",
        "env_var": "DATABASE_URL",
    },
    "mariadb": {
        "label": "MariaDB 11",
        "image": "mariadb:11",
        "internal_port": 3306,
        "default_host_port": 3306,
        "data_dir": "/var/lib/mysql",
        "default_user": "app",
        "default_db": "app",
        "env_var": "DATABASE_URL",
    },
    "redis": {
        "label": "Redis 7",
        "image": "redis:7-alpine",
        "internal_port": 6379,
        "default_host_port": 6379,
        "data_dir": "/data",
        "default_user": "",
        "default_db": "0",
        "env_var": "REDIS_URL",
    },
    "mongo": {
        "label": "MongoDB 7",
        "image": "mongo:7",
        "internal_port": 27017,
        "default_host_port": 27017,
        "data_dir": "/data/db",
        "default_user": "admin",
        "default_db": "app",
        "env_var": "MONGODB_URI",
    },
}

SLUG_RE = re.compile(r"^[a-z0-9][a-z0-9_-]{0,40}$")


def sanitize_slug(raw_name: str, fallback: str = "db") -> str:
    slug = re.sub(r"[^a-z0-9_-]+", "-", (raw_name or "").strip().lower()).strip("-_")[:40]
    if not slug or not SLUG_RE.fullmatch(slug):
        return fallback
    return slug


def container_env(engine: str, username: str, password: str, db_name: str) -> dict[str, str]:
    if engine == "postgres":
        return {"POSTGRES_USER": username, "POSTGRES_PASSWORD": password, "POSTGRES_DB": db_name}
    if engine == "mysql":
        return {"MYSQL_ROOT_PASSWORD": password, "MYSQL_USER": username, "MYSQL_PASSWORD": password, "MYSQL_DATABASE": db_name}
    if engine == "mariadb":
        return {"MARIADB_ROOT_PASSWORD": password, "MARIADB_USER": username, "MARIADB_PASSWORD": password, "MARIADB_DATABASE": db_name}
    if engine == "mongo":
        return {"MONGO_INITDB_ROOT_USERNAME": username, "MONGO_INITDB_ROOT_PASSWORD": password, "MONGO_INITDB_DATABASE": db_name}
    return {}


def build_connection_url(record: dict, password: str, for_docker: bool = False) -> tuple[str, str]:
    engine = record["engine"]
    spec = ENGINE_SPECS[engine]
    host = record["container_name"] if for_docker else "127.0.0.1"
    port = spec["internal_port"] if for_docker else int(record["host_port"])
    user_q = quote_plus(record.get("username") or "")
    pass_q = quote_plus(password or "")
    db_name = record.get("db_name") or spec["default_db"]
    if engine == "postgres":
        return spec["env_var"], f"postgresql://{user_q}:{pass_q}@{host}:{port}/{db_name}"
    if engine in {"mysql", "mariadb"}:
        return spec["env_var"], f"mysql://{user_q}:{pass_q}@{host}:{port}/{db_name}"
    if engine == "redis":
        auth = f":{pass_q}@" if pass_q else ""
        return spec["env_var"], f"redis://{auth}{host}:{port}/0"
    if engine == "mongo":
        return spec["env_var"], f"mongodb://{user_q}:{pass_q}@{host}:{port}/{db_name}?authSource=admin"
    raise ValueError(f"Unsupported engine: {engine}")


def pick_host_port(store, machine_id: str, engine: str, requested_port: int | None = None) -> int:
    if requested_port and 1024 <= int(requested_port) <= 65535:
        return int(requested_port)
    used = {
        int(item.get("host_port") or 0)
        for item in store.all("vps-databases")
        if item.get("machine_id") == machine_id
    }
    base = ENGINE_SPECS[engine]["default_host_port"]
    port = base
    while port in used:
        port += 1
    return port


def create_database_record(store, machine_id: str, payload: dict, seal_fn) -> tuple[dict, str]:
    engine = payload["engine"]
    if engine not in ENGINE_SPECS:
        raise ValueError("Engine database không hợp lệ.")
    spec = ENGINE_SPECS[engine]
    raw_name = (payload.get("name") or f"{engine}-db").strip()[:60]
    slug = sanitize_slug(raw_name, engine)
    existing_containers = {
        item.get("container_name")
        for item in store.all("vps-databases")
        if item.get("machine_id") == machine_id
    }
    candidate = f"zm-db-{slug}"
    suffix = 2
    while candidate in existing_containers:
        candidate = f"zm-db-{slug[:34]}-{suffix}"
        suffix += 1
    password = (payload.get("password") or "").strip() or secrets.token_urlsafe(16)
    username = (payload.get("username") or "").strip() or spec["default_user"]
    db_name = (payload.get("db_name") or "").strip() or spec["default_db"]
    host_port = pick_host_port(store, machine_id, engine, payload.get("host_port"))
    record = {
        "machine_id": machine_id,
        "name": raw_name,
        "engine": engine,
        "image": spec["image"],
        "container_name": candidate,
        "host_port": host_port,
        "internal_port": spec["internal_port"],
        "public_port": bool(payload.get("public_port", False)),
        "username": username,
        "db_name": db_name,
        "password_enc": seal_fn(password),
        "data_dir": f"/var/lib/zm-databases/{candidate.removeprefix('zm-db-')}/data",
    }
    saved = store.save("vps-databases", record)
    return saved, password


def public_database(record: dict, live: dict | None, unseal_fn) -> dict:
    password = unseal_fn(record.get("password_enc") or "")
    env_var, host_url = build_connection_url(record, password, for_docker=False)
    _, docker_url = build_connection_url(record, password, for_docker=True)
    return {
        "id": record["id"],
        "machine_id": record["machine_id"],
        "name": record["name"],
        "engine": record["engine"],
        "label": ENGINE_SPECS[record["engine"]]["label"],
        "image": record["image"],
        "container_name": record["container_name"],
        "host_port": record["host_port"],
        "internal_port": record["internal_port"],
        "public_port": bool(record.get("public_port")),
        "username": record.get("username") or "",
        "db_name": record.get("db_name") or "",
        "data_dir": record.get("data_dir") or "",
        "env_var": env_var,
        "host_url": host_url,
        "docker_url": docker_url,
        "live": live or {"state": "unknown", "status": "Chưa kiểm tra", "size_bytes": 0},
    }


def inject_db_env(env_content: str, db_records: list[dict], unseal_fn, for_docker: bool = False) -> tuple[str, list[str]]:
    """Prepend or update connection URLs for linked Managed Databases into env_content."""
    if not db_records:
        return env_content, []
    lines = (env_content or "").splitlines()
    injected: dict[str, str] = {}
    secrets_list: list[str] = []
    for rec in db_records:
        password = unseal_fn(rec.get("password_enc") or "")
        if password:
            secrets_list.append(password)
        key, url = build_connection_url(rec, password, for_docker=for_docker)
        injected[key] = url
        secrets_list.append(url)
    out = []
    seen = set()
    for line in lines:
        stripped = line.strip()
        if stripped and not stripped.startswith("#") and "=" in stripped:
            k = stripped.split("=", 1)[0].strip()
            if k in injected:
                out.append(f"{k}={injected[k]}")
                seen.add(k)
                continue
        out.append(line)
    for k, v in injected.items():
        if k not in seen:
            out.append(f"{k}={v}")
    return "\n".join(out).strip() + "\n", secrets_list
