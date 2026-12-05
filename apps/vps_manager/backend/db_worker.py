"""Standalone VPS worker for Managed Databases (PostgreSQL, MySQL, MariaDB, Redis, MongoDB)."""
import json
import re
import shutil
import subprocess
import sys
import time
from pathlib import Path

NETWORK_NAME = "zm-net"
CONTAINER_RE = re.compile(r"^zm-db-[a-z0-9][a-z0-9_-]{0,58}$")
BASE_DIR = Path("/var/lib/zm-databases")


def emit(message):
    print(json.dumps({"event": message}), flush=True)


def run(args, timeout=60):
    return subprocess.run(args, capture_output=True, text=True, errors="replace", timeout=timeout)


def cli(args, timeout=120):
    proc = run(["docker", "--host", "unix:///var/run/docker.sock", *args], timeout=timeout)
    if proc.returncode != 0:
        msg = (proc.stderr or proc.stdout or f"docker exit {proc.returncode}").strip()
        raise ValueError(msg[-600:])
    return proc.stdout.strip()


def ensure_network():
    if not shutil.which("docker"):
        raise ValueError("Chưa cài Docker trên VPS. Hãy cài bộ Docker trong Software Center.")
    nets = cli(["network", "ls", "--format", "{{.Name}}"], timeout=15).splitlines()
    if NETWORK_NAME not in nets:
        emit(f"Tạo Docker network {NETWORK_NAME}…")
        cli(["network", "create", NETWORK_NAME], timeout=20)


def validate_container_name(name):
    clean = str(name or "").strip()
    if not CONTAINER_RE.fullmatch(clean):
        raise ValueError("Tên container DB phải bắt đầu bằng 'zm-db-' và chỉ gồm chữ thường, số, '-', '_'.")
    return clean


def safe_db_dir(slug):
    clean = re.sub(r"[^a-z0-9_-]+", "-", str(slug or "").lower()).strip("-")
    if not clean:
        raise ValueError("Slug database không hợp lệ.")
    path = (BASE_DIR / clean).resolve()
    if path.parent != BASE_DIR.resolve():
        raise ValueError("Đường dẫn database không hợp lệ.")
    return path


def dir_size_bytes(path):
    if not path.is_dir():
        return 0
    proc = run(["du", "-sb", str(path)], timeout=10)
    if proc.returncode == 0 and proc.stdout.strip():
        head = proc.stdout.strip().split()[0]
        if head.isdigit():
            return int(head)
    return 0


def wait_ready(container, engine, user="postgres", password="", timeout=35):
    deadline = time.time() + timeout
    while time.time() < deadline:
        if engine == "postgres":
            proc = run(["docker", "--host", "unix:///var/run/docker.sock", "exec", container, "pg_isready", "-U", user or "postgres"], timeout=10)
        elif engine == "mysql":
            cmd = ["docker", "--host", "unix:///var/run/docker.sock", "exec", container, "mysqladmin", "ping", "-h", "127.0.0.1", "--silent"]
            if password:
                cmd += [f"-p{password}"]
            proc = run(cmd, timeout=10)
        elif engine == "mariadb":
            cmd = ["docker", "--host", "unix:///var/run/docker.sock", "exec", container, "mariadb-admin", "ping", "-h", "127.0.0.1", "--silent"]
            if password:
                cmd += [f"-p{password}"]
            proc = run(cmd, timeout=10)
        elif engine == "redis":
            cmd = ["docker", "--host", "unix:///var/run/docker.sock", "exec", container, "redis-cli"]
            if password:
                cmd += ["-a", password]
            cmd += ["ping"]
            proc = run(cmd, timeout=10)
        elif engine == "mongo":
            proc = run(["docker", "--host", "unix:///var/run/docker.sock", "exec", container, "mongosh", "--quiet", "--eval", "db.adminCommand('ping').ok"], timeout=10)
        else:
            return True
        if proc.returncode == 0:
            return True
        time.sleep(1.2)
    return False


def db_status():
    if not shutil.which("docker"):
        return {"docker_ready": False, "containers": {}}
    proc = run(["docker", "--host", "unix:///var/run/docker.sock", "ps", "--all", "--filter", "name=^zm-db-", "--format", "{{json .}}"], timeout=15)
    if proc.returncode != 0:
        return {"docker_ready": False, "containers": {}, "error": (proc.stderr or proc.stdout).strip()[:300]}
    containers = {}
    for line in proc.stdout.splitlines():
        if not line.strip():
            continue
        try:
            row = json.loads(line)
        except ValueError:
            continue
        cname = (row.get("Names") or "").split(",")[0].strip()
        if not cname:
            continue
        slug = cname.removeprefix("zm-db-")
        data_dir = BASE_DIR / slug / "data"
        containers[cname] = {
            "id": row.get("ID", ""),
            "name": cname,
            "image": row.get("Image", ""),
            "state": (row.get("State") or "").lower(),
            "status": row.get("Status", ""),
            "ports": row.get("Ports", ""),
            "size_bytes": dir_size_bytes(data_dir),
        }
    return {"docker_ready": True, "containers": containers}


def db_create(p):
    ensure_network()
    container = validate_container_name(p["container_name"])
    engine = p["engine"]
    image = p["image"]
    host_port = int(p["host_port"])
    internal_port = int(p["internal_port"])
    container_data_dir = p["container_data_dir"]
    bind_ip = "0.0.0.0" if p.get("public_port") else "127.0.0.1"
    slug = container.removeprefix("zm-db-")
    root_dir = safe_db_dir(slug)
    data_dir = root_dir / "data"
    backup_dir = root_dir / "backups"
    data_dir.mkdir(parents=True, exist_ok=True)
    backup_dir.mkdir(parents=True, exist_ok=True)

    emit(f"Tải image {image}…")
    cli(["pull", image], timeout=600)
    run(["docker", "--host", "unix:///var/run/docker.sock", "rm", "-f", container], timeout=30)

    args = [
        "run", "-d",
        "--name", container,
        "--network", NETWORK_NAME,
        "--restart", "unless-stopped",
        "-p", f"{bind_ip}:{host_port}:{internal_port}",
        "-v", f"{data_dir}:{container_data_dir}",
    ]
    for k, v in (p.get("env") or {}).items():
        args += ["-e", f"{k}={v}"]
    args.append(image)
    if engine == "redis" and p.get("password"):
        args += ["redis-server", "--appendonly", "yes", "--requirepass", p["password"]]

    emit(f"Khởi tạo container {container}…")
    cli(args, timeout=120)
    emit(f"Đợi {container} sẵn sàng…")
    ready = wait_ready(container, engine, p.get("username") or "postgres", p.get("password") or "", timeout=40)
    if not ready:
        emit(f"Cảnh báo: {container} vẫn đang khởi động, có thể kiểm tra log sau.")
    return {"container": container, "data_dir": str(data_dir), "ready": ready}


def db_control(p):
    container = validate_container_name(p["container_name"])
    op = p["operation"]
    engine = p.get("engine") or ""
    if op == "logs":
        return {"text": cli(["logs", "--tail", "200", "--timestamps", container], timeout=30)[-65536:]}
    if op in {"start", "stop", "restart"}:
        emit(f"{op} · {container}")
        cli([op, container], timeout=120)
        if op in {"start", "restart"} and engine:
            wait_ready(container, engine, p.get("username") or "postgres", p.get("password") or "", timeout=30)
        return {"ok": True}
    if op == "wait-ready":
        ok = wait_ready(container, engine, p.get("username") or "postgres", p.get("password") or "", timeout=int(p.get("timeout") or 35))
        return {"ready": ok}
    if op == "backup":
        slug = container.removeprefix("zm-db-")
        bdir = safe_db_dir(slug) / "backups"
        bdir.mkdir(parents=True, exist_ok=True)
        ts = time.strftime("%Y%m%d-%H%M%S", time.gmtime())
        user = p.get("username") or "root"
        password = p.get("password") or ""
        dbname = p.get("db_name") or "app"
        if engine == "postgres":
            dest = bdir / f"{slug}-{ts}.sql.gz"
            cmd = f"docker --host unix:///var/run/docker.sock exec {container} pg_dump -U {user} {dbname} | gzip > {dest}"
        elif engine in {"mysql", "mariadb"}:
            dump_bin = "mariadb-dump" if engine == "mariadb" else "mysqldump"
            dest = bdir / f"{slug}-{ts}.sql.gz"
            cmd = f"docker --host unix:///var/run/docker.sock exec -e MYSQL_PWD={json.dumps(password)} {container} {dump_bin} -u {user} --single-transaction {dbname} | gzip > {dest}"
        elif engine == "mongo":
            dest = bdir / f"{slug}-{ts}.archive.gz"
            cmd = f"docker --host unix:///var/run/docker.sock exec {container} mongodump --username {user} --password {json.dumps(password)} --authenticationDatabase admin --archive --gzip > {dest}"
        elif engine == "redis":
            dest = bdir / f"{slug}-{ts}.rdb"
            cli(["exec", container, "redis-cli", *(["-a", password] if password else []), "SAVE"], timeout=60)
            cli(["cp", f"{container}:/data/dump.rdb", str(dest)], timeout=60)
            return {"backup_path": str(dest)}
        else:
            raise ValueError(f"Engine '{engine}' chưa hỗ trợ backup tự động.")
        emit(f"Đang backup {container}…")
        proc = subprocess.run(["bash", "-lc", cmd], capture_output=True, text=True, timeout=300)
        if proc.returncode != 0:
            raise ValueError("Backup thất bại: " + (proc.stderr or proc.stdout).strip()[:400])
        return {"backup_path": str(dest)}
    if op == "remove":
        emit(f"Xóa container {container}…")
        run(["docker", "--host", "unix:///var/run/docker.sock", "rm", "-f", container], timeout=60)
        if p.get("delete_data"):
            slug = container.removeprefix("zm-db-")
            root_dir = safe_db_dir(slug)
            if root_dir.is_dir():
                shutil.rmtree(root_dir, ignore_errors=True)
        return {"removed": True}
    raise ValueError("Thao tác database không hợp lệ.")


def execute(action, p):
    if action == "db-status":
        return db_status()
    if action == "db-create":
        return db_create(p)
    if action == "db-control":
        return db_control(p)
    raise ValueError("Thao tác db_worker không hợp lệ.")


def serve(request):
    try:
        print(json.dumps({"result": execute(request["action"], request["params"])}), flush=True)
    except Exception as exc:
        print(json.dumps({"error": str(exc)}), flush=True)
        sys.exit(1)


if __name__ == "__main__":
    serve(json.load(sys.stdin))
