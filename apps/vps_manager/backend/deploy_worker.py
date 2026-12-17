"""Self-contained worker executed on target VPS for Deploy & Web Apps."""
import json
import os
import posixpath
import pwd
import re
import shlex
import shutil
import socket
import subprocess
import sys
import tarfile
import tempfile
import time
import zipfile
from pathlib import Path, PurePosixPath

PROTECTED_EXACT = {
    "/", "/bin", "/boot", "/dev", "/etc", "/lib", "/lib32", "/lib64",
    "/proc", "/root", "/run", "/sbin", "/sys", "/usr", "/var", "/tmp",
}
SHARED_BASE_DIRS = {"/home"}
PROTECTED_PREFIXES = (
    "/bin/", "/boot/", "/dev/", "/etc/", "/lib/", "/lib32/", "/lib64/",
    "/proc/", "/sbin/", "/sys/", "/usr/",
)
USERNAME_RE = re.compile(r"^[a-z_][a-z0-9_-]{0,31}$")
SERVICE_NAME_RE = re.compile(r"^[a-zA-Z0-9][a-zA-Z0-9_.@-]{0,63}$")
BRANCH_RE = re.compile(r"^[A-Za-z0-9._/-]{1,128}$")
PROVIDERS = {
    "github.com": "+DiY3wvvV6TuJJhbpZisF/zLDA0zPMSvHdkr4UvCOqU",
    "gitlab.com": "eUXGGm1YGsMAS7vkcx6JOJdOGHPem5gQp4taiCfCLB8",
    "bitbucket.org": "ybgmFkzwOSotHTHLJgHO0QN8L0xErw6vd0VhFA9m3SM",
}
ENV_PREAMBLE = (
    'export NVM_DIR="$HOME/.nvm"; '
    '[ -s "$NVM_DIR/nvm.sh" ] && . "$NVM_DIR/nvm.sh" >/dev/null 2>&1 || true; '
    '[ -f "$HOME/.cargo/env" ] && . "$HOME/.cargo/env" >/dev/null 2>&1 || true; '
    'LATEST_NODE=$(ls -d "$HOME/.nvm/versions/node"/*/bin 2>/dev/null | sort -V | tail -n 1); '
    'export PATH="${LATEST_NODE:+$LATEST_NODE:}$HOME/.bun/bin:$HOME/.local/share/pnpm:$HOME/.local/bin:'
    '$HOME/.cargo/bin:$HOME/.deno/bin:$HOME/.dotnet:$HOME/.dotnet/tools:'
    '$HOME/.config/composer/vendor/bin:/usr/local/go/bin:$HOME/go/bin:/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin:/snap/bin:$PATH"; '
    '[ -S "$HOME/.ssh/zm-git-agent/agent.sock" ] && export SSH_AUTH_SOCK="$HOME/.ssh/zm-git-agent/agent.sock"; '
    'export GIT_TERMINAL_PROMPT=0; '
)


def emit(message: str) -> None:
    print(json.dumps({"event": message}), flush=True)


def redact_text(text: str, secrets: list[str] | None = None) -> str:
    out = text or ""
    for sec in secrets or []:
        if sec and len(sec) >= 4:
            out = out.replace(sec, "•••")
    return out


def validate_target_dir(raw_path: str) -> Path:
    text = (raw_path or "").strip()
    if not text or not text.startswith("/") or "\x00" in text or "\\" in text:
        raise ValueError("Đường dẫn thư mục dự án phải là đường dẫn tuyệt đối bắt đầu bằng '/'.")
    parts = PurePosixPath(text).parts
    if any(part == ".." for part in parts):
        raise ValueError("Đường dẫn thư mục dự án không được chứa '..'.")
    norm = posixpath.normpath(text)
    if norm in PROTECTED_EXACT or any(norm.startswith(prefix) for prefix in PROTECTED_PREFIXES):
        raise ValueError(f"Không được phép deploy trực tiếp vào thư mục hệ thống '{norm}'.")
    return Path(norm)


def validate_run_user(raw_user: str, fallback: str = "root") -> str:
    user = (raw_user or fallback or "root").strip()
    if not USERNAME_RE.fullmatch(user):
        raise ValueError("Tên tài khoản Linux chạy ứng dụng không hợp lệ.")
    try:
        pwd.getpwnam(user)
    except KeyError:
        raise ValueError(f"Không tìm thấy user Linux '{user}' trên VPS.") from None
    return user


def validate_service_name(name: str) -> str:
    clean = (name or "").strip()
    if not SERVICE_NAME_RE.fullmatch(clean):
        raise ValueError("Tên tiến trình/service nội bộ không hợp lệ.")
    return clean


def validate_git_url(url: str) -> str:
    clean = (url or "").strip()
    if not clean or clean.startswith("-") or any(ch.isspace() or ord(ch) < 32 for ch in clean):
        raise ValueError("URL Git repository không hợp lệ.")
    if re.fullmatch(r"(?:https?|ssh)://[^\s]+", clean):
        return clean
    if re.fullmatch(r"[A-Za-z0-9._-]+@[A-Za-z0-9._-]+:[A-Za-z0-9._/@-]+", clean):
        return clean
    if re.fullmatch(r"[A-Za-z0-9._-]+:[A-Za-z0-9._/@-]+", clean) and not clean.lower().startswith(("http:", "file:", "ext:")):
        return clean
    raise ValueError("URL Git phải có dạng https://..., ssh://... hoặc git@host:repo.git.")


def validate_branch(branch: str) -> str:
    clean = (branch or "").strip()
    if not clean:
        return ""
    if clean.startswith("-") or ".." in clean or not BRANCH_RE.fullmatch(clean):
        raise ValueError("Tên branch/tag Git không hợp lệ.")
    return clean


def validate_relative_path(raw_rel: str, default: str = ".") -> str:
    clean = (raw_rel or "").strip() or default
    if clean.startswith("/") or "\\" in clean or "\x00" in clean:
        raise ValueError(f"Đường dẫn tương đối không hợp lệ: {clean}")
    parts = PurePosixPath(clean).parts
    if any(part == ".." for part in parts):
        raise ValueError(f"Đường dẫn tương đối không được chứa '..': {clean}")
    norm = posixpath.normpath(clean)
    return "." if norm == "." else norm


def chown_recursive(path: Path, user: str) -> None:
    if os.geteuid() != 0:
        return
    pw = pwd.getpwnam(user)
    uid, gid = pw.pw_uid, pw.pw_gid
    if path.is_file() or path.is_symlink():
        os.lchown(path, uid, gid)
        return
    for root_dir, dirs, files in os.walk(path):
        os.lchown(root_dir, uid, gid)
        for name in dirs:
            os.lchown(os.path.join(root_dir, name), uid, gid)
        for name in files:
            os.lchown(os.path.join(root_dir, name), uid, gid)


def _chown_deploy_target(target_dir: Path, run_user: str, touched: list[Path] | None = None) -> None:
    """Chown target_dir safely without walking sibling user homes when deploying directly into shared base dirs."""
    if str(target_dir) not in SHARED_BASE_DIRS:
        chown_recursive(target_dir, run_user)
        return
    for item in touched or ():
        if item.exists() or item.is_symlink():
            chown_recursive(item, run_user)


def atomic_write(path: Path, content: str, mode: int = 0o644, user: str | None = None) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp = tempfile.mkstemp(dir=str(path.parent), prefix=".zm-")
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as handle:
            handle.write(content)
        os.chmod(tmp, mode)
        if user and os.geteuid() == 0:
            pw = pwd.getpwnam(user)
            os.chown(tmp, pw.pw_uid, pw.pw_gid)
        os.replace(tmp, path)
    except Exception:
        Path(tmp).unlink(missing_ok=True)
        raise


def _format_cmd_failure(raw_output: str, secrets: list[str] | None, fallback: str, script: str = "") -> str:
    """Format multi-line command failure without dropping root-cause lines before the final line."""
    lines = [ln.strip() for ln in redact_text(raw_output or "", secrets).splitlines() if ln.strip()]
    if not lines:
        return fallback
    snippet = "\n".join(lines[-6:])[:800]
    low = snippet.lower()
    if "git " in f" {script} " and any(k in low for k in ("permission denied (publickey)", "could not read from remote repository", "repository not found", "host key verification failed")):
        snippet += "\n→ Gợi ý: Kiểm tra SSH key của user chạy lệnh trên VPS đã gắn vào GitHub (SSH Keys / Deploy Keys), đúng SSH alias, hoặc dùng URL HTTPS + Git Token nếu là repo private."
    return snippet


def run_root(args: list[str], timeout: int = 120, check: bool = True, cwd: Path | None = None, secrets: list[str] | None = None):
    proc = subprocess.run(
        args,
        capture_output=True,
        text=True,
        errors="replace",
        timeout=timeout,
        cwd=str(cwd) if cwd else None,
        env={**os.environ, "LC_ALL": "C"},
    )
    if check and proc.returncode != 0:
        raise RuntimeError(_format_cmd_failure((proc.stderr or "") + "\n" + (proc.stdout or ""), secrets, f"Lệnh thất bại ({args[0]})"))
    return proc


def user_env_cmd(
    user: str,
    script: str,
    cwd: Path | None = None,
    timeout: int = 600,
    check: bool = True,
    stream: bool = False,
    extra_env: dict[str, str] | None = None,
    secrets: list[str] | None = None,
):
    pw = pwd.getpwnam(user)
    cd_part = f"cd {shlex.quote(str(cwd))} && " if cwd else ""
    env_exports = ""
    if extra_env:
        env_exports = "export " + " ".join(f"{k}={shlex.quote(str(v))}" for k, v in extra_env.items()) + "; "
    full = f"{ENV_PREAMBLE}{env_exports}{cd_part}{script}"

    base_env = {
        "HOME": pw.pw_dir,
        "USER": user,
        "LOGNAME": user,
        "LC_ALL": "C.UTF-8",
        "LANG": "C.UTF-8",
    }
    use_runuser = os.geteuid() == 0 and pw.pw_uid != 0
    if not use_runuser and os.environ.get("SSH_AUTH_SOCK"):
        base_env["SSH_AUTH_SOCK"] = os.environ["SSH_AUTH_SOCK"]
    if use_runuser:
        cmd = ["runuser", "-u", user, "--", "env", *[f"{k}={v}" for k, v in base_env.items()], "bash", "-c", full]
    else:
        cmd = ["env", *[f"{k}={v}" for k, v in base_env.items()], "bash", "-c", full]

    if not stream:
        proc = subprocess.run(cmd, capture_output=True, text=True, errors="replace", timeout=timeout)
        if check and proc.returncode != 0:
            raise RuntimeError(_format_cmd_failure((proc.stderr or "") + "\n" + (proc.stdout or ""), secrets, "Thực thi lệnh trên VPS thất bại.", script))
        return proc

    tail: list[str] = []
    proc = subprocess.Popen(cmd, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, errors="replace")
    last_emit = 0.0
    assert proc.stdout is not None
    try:
        for raw_line in proc.stdout:
            line = redact_text(raw_line.rstrip("\r\n"), secrets)
            if not line.strip():
                continue
            tail.append(line[:300])
            if len(tail) > 25:
                tail.pop(0)
            now_m = time.monotonic()
            if now_m - last_emit >= 0.45:
                emit(line[:220])
                last_emit = now_m
        rc = proc.wait(timeout=timeout)
    except subprocess.TimeoutExpired:
        proc.kill()
        proc.wait()
        raise RuntimeError(f"Lệnh vượt quá thời gian ({timeout}s).") from None
    if check and rc != 0:
        raise RuntimeError(_format_cmd_failure("\n".join(tail), secrets, f"Lệnh thoát với mã {rc}.", script))
    return subprocess.CompletedProcess(cmd, rc, "\n".join(tail), "")


def probe_tools(run_user: str) -> dict[str, str]:
    checks = {
        "git": "git --version | awk '{print $3}'",
        "node": "node -v",
        "npm": "npm -v",
        "bun": "bun -v",
        "yarn": "yarn -v",
        "pnpm": "pnpm -v",
        "pm2": "pm2 -v",
        "docker": "docker --version | awk '{print $3}' | tr -d ','",
        "compose": "docker compose version --short",
        "python3": "python3 --version | awk '{print $2}'",
        "pip": "python3 -m pip --version | awk '{print $2}'",
        "php": "php -r 'echo PHP_VERSION;'",
        "composer": "composer --version --no-ansi | awk '{print $3}'",
        "go": "go version | awk '{print $3}'",
        "cargo": "cargo --version | awk '{print $2}'",
        "rustc": "rustc --version | awk '{print $2}'",
        "deno": "deno --version | head -n 1 | awk '{print $2}'",
        "java": "java -version 2>&1 | head -n 1 | awk -F\\\" '{print $2}'",
        "mvn": "mvn -v | head -n 1 | awk '{print $3}'",
        "gradle": "gradle -v | awk '/^Gradle /{print $2}'",
        "dotnet": "dotnet --version",
        "ruby": "ruby -v | awk '{print $2}'",
        "bundle": "bundle -v | awk '{print $3}'",
        "nginx": "nginx -v 2>&1 | awk -F/ '{print $2}'",
        "unzip": "unzip -v | head -n 1 | awk '{print $2}'",
    }
    script = "; ".join(f'echo "{k}=$({cmd} 2>/dev/null || true)"' for k, cmd in checks.items())
    proc = user_env_cmd(run_user, script, timeout=20, check=False)
    tools: dict[str, str] = {}
    for line in (proc.stdout or "").splitlines():
        key, sep, val = line.partition("=")
        if sep and key in checks:
            tools[key] = val.strip().splitlines()[0][:64] if val.strip() else ""
    return tools


def parse_env_example(path: Path) -> list[str]:
    if not path.is_file():
        return []
    keys = []
    for line in path.read_text(errors="replace").splitlines():
        clean = line.strip()
        if not clean or clean.startswith("#") or "=" not in clean:
            continue
        k = clean.split("=", 1)[0].strip()
        if k and re.fullmatch(r"[A-Za-z_][A-Za-z0-9_]*", k) and k not in keys:
            keys.append(k)
    return keys[:80]


def _enrich_db_and_storage(target_dir: Path, suggestion: dict) -> dict:
    """Detect database drivers/ORMs, SQLite files, suggested volumes, and migration commands."""
    detected_dbs: list[str] = []
    suggested_volumes: list[str] = []
    suggested_migrate = ""

    def add_db(kind: str) -> None:
        if kind not in detected_dbs:
            detected_dbs.append(kind)

    pkg_text = (target_dir / "package.json").read_text(errors="replace").lower() if (target_dir / "package.json").is_file() else ""
    req_text = ""
    for rf in ("requirements.txt", "requirements-web.txt", "pyproject.toml"):
        if (target_dir / rf).is_file():
            req_text += "\n" + (target_dir / rf).read_text(errors="replace").lower()
    prisma_file = target_dir / "prisma" / "schema.prisma"
    prisma_text = prisma_file.read_text(errors="replace").lower() if prisma_file.is_file() else ""
    combined = pkg_text + "\n" + req_text + "\n" + prisma_text

    if any(k in combined for k in ('"pg"', '"postgres"', '"@vercel/postgres"', "psycopg2", "psycopg", "asyncpg", 'provider = "postgresql"')):
        add_db("postgres")
    if any(k in combined for k in ('"mysql2"', '"mysql"', "pymysql", "aiomysql", "mysqlclient", 'provider = "mysql"')):
        add_db("mysql")
    if any(k in combined for k in ('"mongoose"', '"mongodb"', "pymongo", "motor", 'provider = "mongodb"')):
        add_db("mongo")
    if any(k in combined for k in ('"redis"', '"ioredis"', '"@upstash/redis"', '"bullmq"', "redis")):
        add_db("redis")
    has_sqlite_file = any(
        any(p.glob(ext))
        for p in (target_dir, target_dir / "data", target_dir / "prisma")
        if p.is_dir()
        for ext in ("*.db", "*.sqlite", "*.sqlite3")
    )
    if has_sqlite_file or any(k in combined for k in ('"better-sqlite3"', '"sqlite3"', "aiosqlite", 'provider = "sqlite"')):
        add_db("sqlite")

    if prisma_file.is_file() or '"prisma"' in pkg_text:
        suggested_migrate = "npx prisma migrate deploy"
    elif (target_dir / "alembic.ini").is_file():
        suggested_migrate = ".venv/bin/alembic upgrade head" if (target_dir / ".venv").is_dir() else "alembic upgrade head"
    elif (target_dir / "manage.py").is_file():
        suggested_migrate = ".venv/bin/python manage.py migrate --noinput"
    elif (target_dir / "artisan").is_file():
        suggested_migrate = "php artisan migrate --force"

    if "sqlite" in detected_dbs or (target_dir / "data").is_dir():
        suggested_volumes.append("data:/app/data")
    if prisma_file.is_file() and "sqlite" in detected_dbs:
        suggested_volumes.append("prisma:/app/prisma")
    if (target_dir / "uploads").is_dir():
        suggested_volumes.append("uploads:/app/uploads")

    suggestion["detected_dbs"] = detected_dbs
    suggestion["suggested_volumes"] = suggested_volumes
    suggestion["suggested_migrate_cmd"] = suggested_migrate
    return suggestion


def detect_from_files(target_dir: Path) -> dict:
    """Analyze a directory and infer project preset, package manager, commands, runtime, and DB/storage hints."""
    return _enrich_db_and_storage(target_dir, _detect_base_from_files(target_dir))


def _detect_base_from_files(target_dir: Path) -> dict:
    """Analyze a directory and infer project preset, package manager, commands, and runtime."""
    compose_candidates = [name for name in ("compose.yaml", "compose.yml", "docker-compose.yml", "docker-compose.yaml") if (target_dir / name).is_file()]
    dockerfiles = [name for name in ("Dockerfile", "dockerfile") if (target_dir / name).is_file()]
    pkg_file = target_dir / "package.json"
    composer_file = target_dir / "composer.json"
    req_file = next((target_dir / f for f in ("requirements.txt", "requirements-web.txt") if (target_dir / f).is_file()), target_dir / "requirements.txt")
    pyproject_file = target_dir / "pyproject.toml"
    go_mod = target_dir / "go.mod"
    index_html = target_dir / "index.html"

    suggestion = {
        "project_type": "static",
        "package_manager": "none",
        "runtime_mode": "none",
        "install_cmd": "",
        "build_cmd": "",
        "start_cmd": "",
        "output_dir": ".",
        "port": 3000,
        "nginx_kind": "static",
        "framework": "Static HTML",
        "dockerfile_path": dockerfiles[0] if dockerfiles else "Dockerfile",
        "compose_file": compose_candidates[0] if compose_candidates else "compose.yaml",
        "has_dockerfile": bool(dockerfiles),
        "has_compose": bool(compose_candidates),
        "compose_files": compose_candidates,
        "has_ecosystem": any((target_dir / f).is_file() for f in ("ecosystem.config.js", "ecosystem.config.cjs", "ecosystem.config.mjs")),
        "env_example_keys": parse_env_example(target_dir / ".env.example") or parse_env_example(target_dir / ".env.sample"),
    }

    if compose_candidates and not pkg_file.is_file() and not req_file.is_file() and not composer_file.is_file():
        suggestion.update(
            project_type="docker_compose",
            runtime_mode="docker_compose",
            framework="Docker Compose",
            nginx_kind="proxy",
            compose_file=compose_candidates[0],
        )
        return suggestion

    if pkg_file.is_file():
        try:
            pkg = json.loads(pkg_file.read_text(errors="replace"))
        except ValueError:
            pkg = {}
        scripts = pkg.get("scripts") if isinstance(pkg.get("scripts"), dict) else {}
        deps = {**(pkg.get("dependencies") or {}), **(pkg.get("devDependencies") or {})}
        pm_field = str(pkg.get("packageManager") or "")
        pm = "npm"
        if pm_field.startswith("bun@") or (target_dir / "bun.lock").is_file() or (target_dir / "bun.lockb").is_file():
            pm = "bun"
        elif pm_field.startswith("pnpm@") or (target_dir / "pnpm-lock.yaml").is_file():
            pm = "pnpm"
        elif pm_field.startswith("yarn@") or (target_dir / "yarn.lock").is_file():
            pm = "yarn"

        install_cmd = f"{pm} install"
        run_prefix = f"{pm} run "
        build_cmd = f"{run_prefix}build" if "build" in scripts else ""
        start_cmd = f"{run_prefix}start" if "start" in scripts else (f"{run_prefix}dev" if "dev" in scripts else "")
        runtime = "pm2"

        if "next" in deps:
            next_cfg = ""
            for cfg in ("next.config.js", "next.config.mjs", "next.config.ts"):
                if (target_dir / cfg).is_file():
                    next_cfg = (target_dir / cfg).read_text(errors="replace")
                    break
            if re.search(r"""output\s*:\s*['"]export['"]""", next_cfg):
                suggestion.update(
                    project_type="spa",
                    package_manager=pm,
                    runtime_mode="none",
                    install_cmd=install_cmd,
                    build_cmd=build_cmd or f"{run_prefix}build",
                    start_cmd="",
                    output_dir="out",
                    nginx_kind="spa",
                    framework="Next.js (Static Export)",
                )
            else:
                suggestion.update(
                    project_type="node_ssr",
                    package_manager=pm,
                    runtime_mode=runtime,
                    install_cmd=install_cmd,
                    build_cmd=build_cmd,
                    start_cmd=f"{pm} run start" if pm == "npm" else start_cmd,
                    port=3000,
                    nginx_kind="proxy",
                    framework="Next.js SSR",
                )
        elif "nuxt" in deps or "nuxt3" in deps:
            suggestion.update(
                project_type="node_ssr",
                package_manager=pm,
                runtime_mode=runtime,
                install_cmd=install_cmd,
                build_cmd=build_cmd or f"{run_prefix}build",
                start_cmd=start_cmd or "node .output/server/index.mjs",
                port=3000,
                nginx_kind="proxy",
                framework="Nuxt SSR",
            )
        elif "@nestjs/core" in deps:
            prod_script = "start:prod" if "start:prod" in scripts else "start"
            suggestion.update(
                project_type="node_ssr",
                package_manager=pm,
                runtime_mode=runtime,
                install_cmd=install_cmd,
                build_cmd=build_cmd,
                start_cmd=f"{run_prefix}{prod_script}" if prod_script in scripts else "node dist/main.js",
                port=3000,
                nginx_kind="proxy",
                framework="NestJS",
            )
        elif any(k in deps for k in ("express", "fastify", "hono", "elysia", "koa", "@hapi/hapi")):
            fw = next(k.capitalize() for k in ("express", "fastify", "hono", "elysia", "koa") if k in deps)
            entry = pkg.get("main") or ("index.ts" if pm == "bun" and (target_dir / "index.ts").is_file() else "index.js")
            suggestion.update(
                project_type="node_ssr",
                package_manager=pm,
                runtime_mode=runtime,
                install_cmd=install_cmd,
                build_cmd=build_cmd,
                start_cmd=start_cmd or (f"bun {entry}" if pm == "bun" else f"node {entry}"),
                port=3000,
                nginx_kind="proxy",
                framework=fw,
            )
        elif any(k in deps for k in ("vite", "react-scripts", "@vue/cli-service", "@angular/core", "svelte", "astro")) and "start" not in scripts:
            out_dir = "build" if "react-scripts" in deps else "dist"
            if "@angular/core" in deps and (target_dir / "angular.json").is_file():
                fw_name = "Angular SPA"
            elif "astro" in deps:
                fw_name = "Astro"
            elif "vite" in deps:
                fw_name = "Vite SPA"
            elif "react" in deps:
                fw_name = "React SPA"
            elif "vue" in deps:
                fw_name = "Vue SPA"
            else:
                fw_name = "Frontend SPA"
            if "build" in scripts:
                suggestion.update(
                    project_type="spa",
                    package_manager=pm,
                    runtime_mode="none",
                    install_cmd=install_cmd,
                    build_cmd=build_cmd,
                    start_cmd="",
                    output_dir=out_dir,
                    nginx_kind="spa",
                    framework=fw_name,
                )
            else:
                dev_cmd = f"{run_prefix}dev"
                if "vite" in deps:
                    sep = " -- " if pm == "npm" else " "
                    dev_cmd = f"{run_prefix}dev{sep}--host 127.0.0.1 --port ${{PORT:-5173}}"
                suggestion.update(
                    project_type="web_dev",
                    package_manager=pm,
                    runtime_mode="systemd",
                    install_cmd=install_cmd,
                    build_cmd="",
                    start_cmd=dev_cmd,
                    port=5173 if "vite" in deps else 3000,
                    nginx_kind="proxy",
                    framework=f"{fw_name} (Dev)",
                )
        elif "dev" in scripts and "start" not in scripts and "build" not in scripts:
            suggestion.update(
                project_type="web_dev",
                package_manager=pm,
                runtime_mode="systemd",
                install_cmd=install_cmd,
                build_cmd="",
                start_cmd=f"{run_prefix}dev",
                port=3000,
                nginx_kind="proxy",
                framework="Web Dev Server",
            )
        else:
            suggestion.update(
                project_type="node_ssr",
                package_manager=pm,
                runtime_mode=runtime,
                install_cmd=install_cmd,
                build_cmd=build_cmd,
                start_cmd=start_cmd or f"node {pkg.get('main') or 'index.js'}",
                port=3000,
                nginx_kind="proxy",
                framework="Node.js / Bun",
            )
        return suggestion

    if dockerfiles:
        suggestion.update(
            project_type="dockerfile",
            runtime_mode="dockerfile",
            framework="Dockerfile",
            port=3000,
            nginx_kind="proxy",
            dockerfile_path=dockerfiles[0],
        )
        return suggestion

    if composer_file.is_file() or any(target_dir.glob("*.php")):
        is_laravel = (target_dir / "artisan").is_file() or (target_dir / "public" / "index.php").is_file()
        suggestion.update(
            project_type="php",
            package_manager="composer" if composer_file.is_file() else "none",
            runtime_mode="none",
            install_cmd="composer install --no-dev --optimize-autoloader" if composer_file.is_file() else "",
            build_cmd="",
            start_cmd="",
            output_dir="public" if is_laravel else ".",
            nginx_kind="PHP",
            framework="Laravel / PHP" if is_laravel else "PHP",
        )
        return suggestion

    if req_file.is_file() or pyproject_file.is_file() or (target_dir / "manage.py").is_file():
        reqs = req_file.read_text(errors="replace").lower() if req_file.is_file() else ""
        install_cmd = f".venv/bin/python -m pip install -r {req_file.name}" if req_file.is_file() else ".venv/bin/python -m pip install -e ."
        if (target_dir / "manage.py").is_file():
            fw, start_cmd, port = "Django", ".venv/bin/python manage.py runserver 127.0.0.1:${PORT:-8000}", 8000
        elif (target_dir / "gateway" / "app.py").is_file() and (target_dir / "apps" / "vps_manager").is_dir():
            fw, start_cmd, port = "FastAPI (ZM Manager)", ".venv/bin/python -m uvicorn gateway.app:app --host 127.0.0.1 --port ${PORT:-8765}", 8765
        elif "fastapi" in reqs or "uvicorn" in reqs:
            entry = "app.main:app" if (target_dir / "app" / "main.py").is_file() else ("web.app:app" if (target_dir / "web" / "app.py").is_file() else "main:app")
            fw, start_cmd, port = "FastAPI", f".venv/bin/uvicorn {entry} --host 127.0.0.1 --port ${{PORT:-8000}}", 8000
        elif "flask" in reqs:
            fw, start_cmd, port = "Flask", ".venv/bin/gunicorn -b 127.0.0.1:${PORT:-5000} app:app", 5000
        else:
            fw, start_cmd, port = "Python", ".venv/bin/python main.py", 8000
        suggestion.update(
            project_type="python",
            package_manager="pip",
            runtime_mode="systemd",
            install_cmd=install_cmd,
            build_cmd="",
            start_cmd=start_cmd,
            port=port,
            nginx_kind="proxy",
            framework=fw,
        )
        return suggestion

    if go_mod.is_file():
        suggestion.update(
            project_type="go",
            package_manager="go",
            runtime_mode="systemd",
            install_cmd="go mod download",
            build_cmd="go build -o .zm-app-bin .",
            start_cmd="./.zm-app-bin",
            port=8080,
            nginx_kind="proxy",
            framework="Go",
        )
        return suggestion

    cargo_toml = target_dir / "Cargo.toml"
    if cargo_toml.is_file():
        cargo_txt = cargo_toml.read_text(errors="replace")
        if (target_dir / "Trunk.toml").is_file():
            suggestion.update(
                project_type="spa",
                package_manager="cargo",
                runtime_mode="none",
                install_cmd="",
                build_cmd="trunk build --release",
                start_cmd="",
                output_dir="dist",
                nginx_kind="spa",
                framework="Rust Trunk (WASM SPA)",
            )
            return suggestion
        bin_m = re.search(r'(?ms)^\[\[bin\]\].*?^\s*name\s*=\s*["\']([^"\']+)["\']', cargo_txt)
        name_m = bin_m or re.search(r'(?ms)^\[package\].*?^\s*name\s*=\s*["\']([^"\']+)["\']', cargo_txt)
        crate_name = name_m.group(1).strip() if name_m else ""
        low = cargo_txt.lower()
        fw = next(
            (label for key, label in (("axum", "Rust (Axum)"), ("actix-web", "Rust (Actix-web)"), ("rocket", "Rust (Rocket)"), ("poem", "Rust (Poem)"), ("leptos", "Rust (Leptos)"), ("warp", "Rust (Warp)")) if key in low),
            "Rust (Cargo)",
        )
        suggestion.update(
            project_type="rust",
            package_manager="cargo",
            runtime_mode="systemd",
            install_cmd="cargo fetch",
            build_cmd="cargo build --release",
            start_cmd=f"./target/release/{crate_name}" if crate_name else "cargo run --release",
            port=8080,
            nginx_kind="proxy",
            framework=fw,
        )
        return suggestion

    deno_cfg = next((target_dir / f for f in ("deno.json", "deno.jsonc") if (target_dir / f).is_file()), None)
    if deno_cfg:
        deno_txt = deno_cfg.read_text(errors="replace")
        has_start_task = bool(re.search(r'"start"\s*:', deno_txt))
        entry = next((f for f in ("main.ts", "server.ts", "app.ts", "mod.ts", "main.js") if (target_dir / f).is_file()), "main.ts")
        suggestion.update(
            project_type="deno",
            package_manager="deno",
            runtime_mode="systemd",
            install_cmd=f"deno cache {entry}",
            build_cmd="",
            start_cmd="deno task start" if has_start_task else f"deno run -A {entry}",
            port=8000,
            nginx_kind="proxy",
            framework="Deno Fresh" if "fresh" in deno_txt.lower() else "Deno",
        )
        return suggestion

    pom_xml = target_dir / "pom.xml"
    gradle_file = next((target_dir / f for f in ("build.gradle.kts", "build.gradle") if (target_dir / f).is_file()), None)
    if pom_xml.is_file():
        pom_txt = pom_xml.read_text(errors="replace").lower()
        is_spring = "spring-boot" in pom_txt or "springframework.boot" in pom_txt
        suggestion.update(
            project_type="java",
            package_manager="maven",
            runtime_mode="systemd",
            install_cmd="mvn -B dependency:go-offline",
            build_cmd="mvn -B package -DskipTests",
            start_cmd='sh -c \'exec java -Dserver.port=${PORT:-8080} -jar "$(ls -t target/*.jar | grep -v original | head -n 1)"\'',
            port=8080,
            nginx_kind="proxy",
            framework="Spring Boot (Maven)" if is_spring else "Java (Maven)",
        )
        return suggestion
    if gradle_file:
        g_txt = gradle_file.read_text(errors="replace").lower()
        is_spring = "spring-boot" in g_txt or "springframework.boot" in g_txt
        g_bin = "./gradlew" if (target_dir / "gradlew").is_file() else "gradle"
        suggestion.update(
            project_type="java",
            package_manager="gradle",
            runtime_mode="systemd",
            install_cmd="",
            build_cmd=f"{g_bin} build -x test",
            start_cmd='sh -c \'exec java -Dserver.port=${PORT:-8080} -jar "$(ls -t build/libs/*.jar | grep -v plain | head -n 1)"\'',
            port=8080,
            nginx_kind="proxy",
            framework="Spring Boot (Gradle)" if is_spring else "Java (Gradle)",
        )
        return suggestion

    csproj_files = sorted(target_dir.glob("*.csproj"))
    if csproj_files:
        cs_txt = csproj_files[0].read_text(errors="replace")
        asm_m = re.search(r"<AssemblyName>\s*([^<\s]+)\s*</AssemblyName>", cs_txt)
        asm_name = asm_m.group(1) if asm_m else csproj_files[0].stem
        suggestion.update(
            project_type="dotnet",
            package_manager="dotnet",
            runtime_mode="systemd",
            install_cmd="dotnet restore",
            build_cmd="dotnet publish -c Release -o .zm-publish",
            start_cmd=f"dotnet .zm-publish/{asm_name}.dll --urls http://127.0.0.1:${{PORT:-5000}}",
            port=5000,
            nginx_kind="proxy",
            framework="ASP.NET Core (.NET)",
        )
        return suggestion

    gemfile = target_dir / "Gemfile"
    if gemfile.is_file():
        gem_txt = gemfile.read_text(errors="replace").lower()
        if "jekyll" in gem_txt or (target_dir / "_config.yml").is_file():
            suggestion.update(
                project_type="static",
                package_manager="bundler",
                runtime_mode="none",
                install_cmd="bundle install",
                build_cmd="bundle exec jekyll build",
                start_cmd="",
                output_dir="_site",
                nginx_kind="static",
                framework="Jekyll (Ruby)",
            )
            return suggestion
        is_rails = (target_dir / "bin" / "rails").is_file() or "rails" in gem_txt
        start_cmd = (
            "bundle exec rails server -b 127.0.0.1 -p ${PORT:-3000}"
            if is_rails
            else ("bundle exec puma -b tcp://127.0.0.1:${PORT:-3000}" if "puma" in gem_txt else "bundle exec ruby app.rb")
        )
        suggestion.update(
            project_type="ruby",
            package_manager="bundler",
            runtime_mode="systemd",
            install_cmd="bundle install",
            build_cmd="",
            start_cmd=start_cmd,
            port=3000,
            nginx_kind="proxy",
            framework="Ruby on Rails" if is_rails else "Ruby (Bundler)",
        )
        return suggestion

    if (target_dir / "mkdocs.yml").is_file():
        suggestion.update(
            project_type="static",
            package_manager="pip",
            runtime_mode="none",
            install_cmd=".venv/bin/pip install mkdocs",
            build_cmd=".venv/bin/mkdocs build",
            start_cmd="",
            output_dir="site",
            nginx_kind="static",
            framework="MkDocs",
        )
        return suggestion

    if any((target_dir / f).is_file() for f in ("hugo.toml", "hugo.yaml", "hugo.json")):
        suggestion.update(
            project_type="static",
            package_manager="none",
            runtime_mode="none",
            install_cmd="",
            build_cmd="hugo --minify",
            start_cmd="",
            output_dir="public",
            nginx_kind="static",
            framework="Hugo Static",
        )
        return suggestion

    if index_html.is_file():
        suggestion.update(framework="Static HTML")
    elif (target_dir / "dist" / "index.html").is_file():
        suggestion.update(project_type="spa", output_dir="dist", nginx_kind="spa", framework="Built SPA (dist)")
    elif (target_dir / "build" / "index.html").is_file():
        suggestion.update(project_type="spa", output_dir="build", nginx_kind="spa", framework="Built SPA (build)")
    return suggestion


def _record_port(ports: dict[int, str], raw_port: str, proc_name: str = "") -> None:
    if not raw_port.isdigit():
        return
    pnum = int(raw_port)
    if 1 <= pnum <= 65535 and (pnum not in ports or (proc_name and not ports[pnum])):
        ports[pnum] = proc_name


def probe_used_ports() -> list[dict]:
    """Return sorted listening TCP ports on the host with optional process names."""
    ports: dict[int, str] = {}
    if shutil.which("ss"):
        proc = subprocess.run(["ss", "-H", "-ltnp"], capture_output=True, text=True, errors="replace", timeout=10)
        if proc.returncode != 0 or not proc.stdout.strip():
            proc = subprocess.run(["ss", "-H", "-ltn"], capture_output=True, text=True, errors="replace", timeout=10)
        for line in (proc.stdout or "").splitlines():
            cols = line.split()
            if len(cols) < 4:
                continue
            pm = re.search(r'\(\("([^"]+)"', line)
            _record_port(ports, cols[3].rpartition(":")[2], pm.group(1) if pm else "")
    elif shutil.which("lsof"):
        proc = subprocess.run(["lsof", "-nP", "-iTCP", "-sTCP:LISTEN", "-Fpcn"], capture_output=True, text=True, errors="replace", timeout=10)
        cur_cmd = ""
        for line in (proc.stdout or "").splitlines():
            if line.startswith("c"):
                cur_cmd = line[1:].strip()[:48]
            elif line.startswith("n"):
                _record_port(ports, line[1:].rpartition(":")[2], cur_cmd)
    return [{"port": k, "process": v} for k, v in sorted(ports.items())]


_BUILD_OUT_LEAVES = {"dist", "build", "out", "public"}
_PROJECT_ROOT_MARKERS = (
    ".git",
    "package.json",
    "composer.json",
    "vite.config.js",
    "vite.config.ts",
    "vite.config.mjs",
    "vue.config.js",
    "nuxt.config.ts",
    "nuxt.config.js",
    "next.config.js",
    "next.config.mjs",
    "angular.json",
)


def _resolve_static_project_root(norm_root: str) -> tuple[str, str]:
    """If an Nginx static/SPA root points to <project>/dist|build|out|public, return (<project>, <leaf>)."""
    clean = posixpath.normpath(norm_root)
    leaf = posixpath.basename(clean)
    if leaf not in _BUILD_OUT_LEAVES:
        return clean, "."
    parent = posixpath.dirname(clean)
    if (
        not parent
        or parent == clean
        or parent in PROTECTED_EXACT
        or any(parent.startswith(px) for px in PROTECTED_PREFIXES)
    ):
        return clean, "."
    parent_path = Path(parent)
    try:
        if parent_path.is_dir() and any((parent_path / marker).exists() for marker in _PROJECT_ROOT_MARKERS):
            return parent, leaf
    except OSError:
        pass
    return clean, "."


def _probe_git_dir(target_dir: Path, run_user: str = "root") -> dict:
    """Return git remote, branch, and short commit for a directory (including monorepo subdirs & any owner)."""
    if not target_dir.is_dir():
        return {"is_git": False, "git_remote": "", "git_branch": "", "git_commit": ""}

    has_dot_git = (target_dir / ".git").exists()
    remote_url = ""
    branch = ""
    commit = ""

    if shutil.which("git"):
        def _git(*args: str) -> subprocess.CompletedProcess:
            return subprocess.run(
                ["git", "-c", "safe.directory=*", "-C", str(target_dir), *args],
                capture_output=True, text=True, errors="replace", timeout=10,
            )

        if not has_dot_git:
            inside = _git("rev-parse", "--is-inside-work-tree")
            if inside.returncode != 0 or inside.stdout.strip().lower() != "true":
                return {"is_git": False, "git_remote": "", "git_branch": "", "git_commit": ""}
            has_dot_git = True

        g1 = _git("remote", "get-url", "origin")
        remote_url = (g1.stdout or "").strip() if g1.returncode == 0 else ""
        if not remote_url:
            remotes = _git("remote")
            first_remote = next((ln.strip() for ln in (remotes.stdout or "").splitlines() if ln.strip()), "")
            if first_remote:
                g_alt = _git("remote", "get-url", first_remote)
                remote_url = (g_alt.stdout or "").strip() if g_alt.returncode == 0 else ""

        g2 = _git("rev-parse", "--abbrev-ref", "HEAD")
        branch = (g2.stdout or "").strip() if g2.returncode == 0 else ""
        g3 = _git("rev-parse", "--short", "HEAD")
        commit = (g3.stdout or "").strip() if g3.returncode == 0 else ""
    elif not has_dot_git:
        return {"is_git": False, "git_remote": "", "git_branch": "", "git_commit": ""}

    # Fallback: parse .git/config & .git/HEAD directly if git CLI was absent or returned empty
    git_cfg = target_dir / ".git" / "config"
    if not remote_url and git_cfg.is_file():
        try:
            cfg_text = git_cfg.read_text(errors="replace")
            m = re.search(r'\[remote\s+"origin"\]\s+(?:[^\[]*?\n)?\s*url\s*=\s*(.+)', cfg_text)
            if not m:
                m = re.search(r'\[remote\s+"[^"]+"\]\s+(?:[^\[]*?\n)?\s*url\s*=\s*(.+)', cfg_text)
            if m:
                remote_url = m.group(1).strip()
        except OSError:
            pass
    git_head = target_dir / ".git" / "HEAD"
    if not branch and git_head.is_file():
        try:
            head_text = git_head.read_text(errors="replace").strip()
            if head_text.startswith("ref: refs/heads/"):
                branch = head_text[len("ref: refs/heads/"):].strip()
        except OSError:
            pass

    return {
        "is_git": bool(has_dot_git),
        "git_remote": remote_url,
        "git_branch": branch,
        "git_commit": commit,
    }


def inspect_path(p: dict) -> dict:
    run_user = validate_run_user(p.get("run_user") or p.get("login_user") or "root")
    tools = probe_tools(run_user)
    used_ports = probe_used_ports()
    raw_dir = (p.get("target_dir") or "").strip()
    info = {
        "exists": False,
        "is_dir": False,
        "empty": True,
        "is_git": False,
        "git_remote": "",
        "git_branch": "",
        "git_commit": "",
        "nginx_domain": "",
        "nginx_names": [],
        "has_env": False,
        "tools": tools,
        "used_ports": used_ports,
        "suggestion": None,
    }
    if not raw_dir:
        return info
    target_dir = validate_target_dir(raw_dir)
    if target_dir.exists():
        info["exists"] = True
        info["is_dir"] = target_dir.is_dir()
        if target_dir.is_dir():
            entries = [e.name for e in target_dir.iterdir()]
            info["empty"] = len(entries) == 0
            info["has_env"] = (target_dir / ".env").is_file()
            info.update(_probe_git_dir(target_dir, run_user))
            sug = detect_from_files(target_dir)
            info["suggestion"] = sug
            norm_dir = posixpath.normpath(str(target_dir))
            port_domains, static_sites = _scan_nginx_vhosts()
            for site in static_sites:
                sroot = posixpath.normpath(site.get("root") or "")
                if sroot == norm_dir or sroot.startswith(norm_dir + "/"):
                    info["nginx_domain"] = site["domain"]
                    info["nginx_names"] = site.get("names") or []
                    break
            if not info["nginx_domain"]:
                cand_ports: list[int] = []
                sname_hint = str(p.get("service_name") or "").strip()
                listen_rows = _scan_listening_pids()
                pid_to_ports = _build_pid_ports_map(listen_rows)
                listening_set = {int(lr["port"]) for lr in listen_rows}
                pm2_entries = list(_scan_pm2_all([run_user, "root"]).values())
                matched_service = False
                matched_service_ports: list[int] = []
                other_pm2_ports: set[int] = set()
                for pm_entry in pm2_entries:
                    pm_ports = _find_descendant_ports(int(pm_entry["pid"]) if pm_entry.get("pid") else None, pid_to_ports)
                    if not pm_ports and pm_entry.get("pm_port"):
                        pm_ports = [int(pm_entry["pm_port"])]
                    if sname_hint and pm_entry.get("name") == sname_hint:
                        matched_service = True
                        matched_service_ports = pm_ports
                    elif sname_hint and pm_ports:
                        other_pm2_ports.update(pm_ports)
                matched_service_port = _select_primary_port(
                    matched_service_ports,
                    port_domains=port_domains,
                    name_hint=sname_hint,
                )
                if matched_service_port is None and sname_hint.isdigit() and 1024 <= int(sname_hint) <= 65535 and int(sname_hint) in listening_set:
                    matched_service = True
                    matched_service_port = int(sname_hint)
                    matched_service_ports = [matched_service_port]

                if matched_service_port is not None:
                    info["detected_port"] = matched_service_port
                    cand_ports.append(matched_service_port)
                    for mp in matched_service_ports:
                        if mp not in cand_ports:
                            cand_ports.append(mp)
                else:
                    env_file = target_dir / ".env"
                    if env_file.is_file():
                        try:
                            env_port = _extract_port_from_text(env_file.read_text(errors="replace"))
                            if env_port and env_port not in other_pm2_ports:
                                cand_ports.append(env_port)
                        except OSError:
                            pass
                    for cfg_name in ("ecosystem.config.js", "ecosystem.config.cjs", "ecosystem.config.json", "compose.yaml", "compose.yml", "docker-compose.yml", "docker-compose.yaml"):
                        cfg_f = target_dir / cfg_name
                        if cfg_f.is_file():
                            try:
                                cfg_port = _extract_port_from_text(cfg_f.read_text(errors="replace")[:32768])
                                if cfg_port and cfg_port not in other_pm2_ports:
                                    cand_ports.append(cfg_port)
                            except OSError:
                                pass
                    if not matched_service:
                        for pm_entry in pm2_entries:
                            if pm_entry.get("cwd") == norm_dir:
                                pm_ports = _find_descendant_ports(int(pm_entry["pid"]) if pm_entry.get("pid") else None, pid_to_ports)
                                if not pm_ports and pm_entry.get("pm_port"):
                                    pm_ports = [int(pm_entry["pm_port"])]
                                best_pm_port = _select_primary_port(pm_ports, port_domains=port_domains, name_hint=str(pm_entry.get("name") or ""))
                                if best_pm_port:
                                    cand_ports.append(int(best_pm_port))
                                for mp in pm_ports:
                                    if mp not in cand_ports:
                                        cand_ports.append(int(mp))
                    for lr in listen_rows:
                        pid = lr.get("pid")
                        if pid:
                            try:
                                cwd_s = posixpath.normpath(os.readlink(f"/proc/{pid}/cwd"))
                                if (cwd_s == norm_dir or cwd_s.startswith(norm_dir + "/")) and int(lr["port"]) not in other_pm2_ports:
                                    cand_ports.append(int(lr["port"]))
                            except OSError:
                                pass
                    raw_port = p.get("port")
                    if str(raw_port or "").isdigit() and int(raw_port) > 0:
                        cand_ports.append(int(raw_port))
                    if sug and sug.get("port") and int(sug["port"]) not in other_pm2_ports:
                        cand_ports.append(int(sug["port"]))
                for cp in dict.fromkeys(cand_ports):
                    if cp in port_domains:
                        doms = port_domains[cp]
                        info["nginx_domain"] = doms[0]
                        info["nginx_names"] = doms[1:]
                        info["detected_port"] = cp
                        break
    return info


def _ensure_ssh_known_host(git_url: str, run_user: str) -> None:
    host = ""
    if git_url.startswith("ssh://"):
        parsed = re.match(r"^ssh://(?:[^@]+@)?([^:/]+)", git_url)
        if parsed:
            host = parsed.group(1)
    elif "@" in git_url and ":" in git_url:
        host = git_url.split("@", 1)[1].split(":", 1)[0]
    if not host or host not in PROVIDERS:
        return
    pw = pwd.getpwnam(run_user)
    ssh_dir = Path(pw.pw_dir) / ".ssh"
    ssh_dir.mkdir(mode=0o700, exist_ok=True)
    chown_recursive(ssh_dir, run_user)
    known_hosts = ssh_dir / "known_hosts"
    existing = known_hosts.read_text(errors="replace") if known_hosts.is_file() else ""
    if any(line.startswith(f"{host} ") or line.startswith(f"{host},") for line in existing.splitlines()):
        return
    emit(f"Xác minh SSH host key cho {host}…")
    scan = subprocess.run(["ssh-keyscan", "-T", "6", "-t", "ed25519", host], capture_output=True, text=True, timeout=15)
    for row in scan.stdout.splitlines():
        parts = row.split()
        if len(parts) == 3 and parts[:2] == [host, "ssh-ed25519"]:
            with tempfile.NamedTemporaryFile("w", delete=False) as tmp:
                tmp.write(" ".join(parts[1:]) + "\n")
                tmp_path = Path(tmp.name)
            try:
                fp = subprocess.run(["ssh-keygen", "-lf", str(tmp_path)], capture_output=True, text=True, timeout=10)
                if f"SHA256:{PROVIDERS[host]}" not in fp.stdout:
                    raise ValueError(f"Fingerprint SSH của {host} không khớp giá trị chính thức.")
            finally:
                tmp_path.unlink(missing_ok=True)
            with known_hosts.open("a", encoding="utf-8") as kh:
                kh.write(row + "\n")
            os.chmod(known_hosts, 0o644)
            chown_recursive(known_hosts, run_user)
            return


def _backup_preserved(target_dir: Path, preserve_paths: list[str], backup_root: Path) -> list[tuple[str, Path]]:
    saved = []
    for raw in preserve_paths:
        rel = validate_relative_path(raw, "")
        if not rel or rel == ".":
            continue
        src = target_dir / rel
        if not src.exists():
            continue
        dst = backup_root / rel
        dst.parent.mkdir(parents=True, exist_ok=True)
        if src.is_dir():
            shutil.copytree(src, dst, dirs_exist_ok=True)
        else:
            shutil.copy2(src, dst)
        saved.append((rel, dst))
    return saved


def _restore_preserved(target_dir: Path, saved: list[tuple[str, Path]], run_user: str) -> None:
    for rel, src in saved:
        dst = target_dir / rel
        dst.parent.mkdir(parents=True, exist_ok=True)
        if src.is_dir():
            shutil.copytree(src, dst, dirs_exist_ok=True)
        else:
            shutil.copy2(src, dst)
        chown_recursive(dst, run_user)


def _clear_directory(target_dir: Path) -> None:
    for entry in list(target_dir.iterdir()):
        if entry.is_dir() and not entry.is_symlink():
            shutil.rmtree(entry)
        else:
            entry.unlink()


def _safe_extract_archive(archive_path: Path, dest_dir: Path, strip_root: bool) -> list[Path]:
    lower = archive_path.name.lower()
    with tempfile.TemporaryDirectory(prefix="zm-extract-") as tmpdir:
        tmp = Path(tmpdir)
        if lower.endswith(".zip"):
            with zipfile.ZipFile(archive_path, "r") as zf:
                for info in zf.infolist():
                    name = info.filename
                    if not name or name.startswith("/") or "\\" in name or "\x00" in name:
                        raise ValueError(f"Đường dẫn không an toàn trong gói ZIP: {name}")
                    rel = PurePosixPath(name[2:] if name.startswith("./") else name)
                    if any(part == ".." for part in rel.parts):
                        raise ValueError(f"Phát hiện path traversal trong gói ZIP: {name}")
                zf.extractall(tmp)
        else:
            mode = "r:gz" if lower.endswith((".tar.gz", ".tgz")) else "r:"
            with tarfile.open(archive_path, mode) as tar:
                for member in tar.getmembers():
                    if member.name in {".", "./"}:
                        continue
                    if not member.name or member.name.startswith("/") or "\\" in member.name or "\x00" in member.name:
                        raise ValueError(f"Đường dẫn không an toàn trong gói: {member.name}")
                    rel = PurePosixPath(member.name[2:] if member.name.startswith("./") else member.name)
                    if any(part == ".." for part in rel.parts):
                        raise ValueError(f"Phát hiện path traversal trong gói: {member.name}")
                    if member.issym() or member.islnk():
                        link = member.linkname or ""
                        if link.startswith("/") or ".." in PurePosixPath(link).parts:
                            raise ValueError(f"Liên kết không an toàn trong gói: {member.name}")
                    elif not (member.isdir() or member.isfile()):
                        raise ValueError(f"Loại tệp không hợp lệ trong gói: {member.name}")
                tar.extractall(tmp, **({"filter": "tar"} if hasattr(tarfile, "tar_filter") else {}))

        src_root = tmp
        children = [c for c in tmp.iterdir() if c.name not in {"__MACOSX", ".DS_Store"}]
        if strip_root and len(children) == 1 and children[0].is_dir():
            src_root = children[0]
        dest_dir.mkdir(parents=True, exist_ok=True)
        extracted = [dest_dir / item.name for item in src_root.iterdir()]
        shutil.copytree(src_root, dest_dir, dirs_exist_ok=True, symlinks=True)
        return extracted


def sync_source(p: dict, target_dir: Path, run_user: str, secrets: list[str]) -> dict:
    source_type = p.get("source_type") or "git"
    preserve_paths = list(dict.fromkeys([".env", *(p.get("preserve_paths") or [])]))
    clean_target = bool(p.get("clean_target", False))
    if clean_target and str(target_dir) in SHARED_BASE_DIRS:
        raise ValueError(f"Không bật 'Dọn thư mục đích' khi deploy trực tiếp vào '{target_dir}' để tránh xóa nhầm dữ liệu người dùng khác.")
    commit = ""
    commit_message = ""

    with tempfile.TemporaryDirectory(prefix="zm-preserve-") as backup_tmp:
        backup_root = Path(backup_tmp)
        saved = _backup_preserved(target_dir, preserve_paths, backup_root) if target_dir.is_dir() else []

        if source_type == "git":
            git_url = validate_git_url(p.get("git_url") or "")
            branch = validate_branch(p.get("git_branch") or "")
            shallow = bool(p.get("shallow", True))
            clean_git = bool(p.get("clean_git", True))
            git_username = (p.get("git_username") or "oauth2").strip() or "oauth2"
            git_token = (p.get("git_token") or "").strip()

            _ensure_ssh_known_host(git_url, run_user)
            target_dir.parent.mkdir(parents=True, exist_ok=True)

            with tempfile.TemporaryDirectory(prefix="zm-askpass-") as ask_tmp:
                extra_env: dict[str, str] = {}
                if git_token:
                    ask_script = Path(ask_tmp) / "askpass.sh"
                    ask_script.write_text(
                        "#!/bin/sh\n"
                        "case \"$1\" in\n"
                        f"  *sername*) printf '%s\\n' {shlex.quote(git_username)} ;;\n"
                        f"  *) printf '%s\\n' {shlex.quote(git_token)} ;;\n"
                        "esac\n",
                        encoding="utf-8",
                    )
                    os.chmod(ask_script, 0o700)
                    chown_recursive(Path(ask_tmp), run_user)
                    extra_env["GIT_ASKPASS"] = str(ask_script)

                git_root: Path | None = None
                if (target_dir / ".git").exists():
                    git_root = target_dir
                elif target_dir.is_dir() and shutil.which("git"):
                    top = subprocess.run(
                        ["git", "-c", "safe.directory=*", "-C", str(target_dir), "rev-parse", "--show-toplevel"],
                        capture_output=True, text=True, errors="replace", timeout=10,
                    )
                    if top.returncode == 0 and (top.stdout or "").strip():
                        cand_root = Path(top.stdout.strip())
                        if cand_root.is_dir() and (cand_root / ".git").exists() and str(cand_root) not in PROTECTED_EXACT:
                            git_root = cand_root

                if git_root is not None:
                    emit(f"Cập nhật mã nguồn từ Git ({branch or 'mặc định'})…")
                    _chown_deploy_target(git_root, run_user, [git_root / ".git"])
                    user_env_cmd(run_user, f"git remote set-url origin -- {shlex.quote(git_url)}", cwd=git_root, extra_env=extra_env, secrets=secrets)
                    fetch_args = ["git", "fetch", "--prune"] + (["--depth", "1"] if shallow else []) + ["origin"]
                    if branch:
                        fetch_args.append(branch)
                    user_env_cmd(run_user, shlex.join(fetch_args), cwd=git_root, timeout=900, stream=True, extra_env=extra_env, secrets=secrets)
                    if branch:
                        q_br = shlex.quote(branch)
                        if clean_git:
                            user_env_cmd(
                                run_user,
                                f"git checkout -B {q_br} FETCH_HEAD && git reset --hard FETCH_HEAD",
                                cwd=git_root,
                                extra_env=extra_env,
                                secrets=secrets,
                            )
                        else:
                            user_env_cmd(
                                run_user,
                                f"(git checkout {q_br} 2>/dev/null || git checkout -B {q_br} FETCH_HEAD) && git merge --ff-only FETCH_HEAD",
                                cwd=git_root,
                                extra_env=extra_env,
                                secrets=secrets,
                            )
                    else:
                        user_env_cmd(run_user, "git pull --ff-only", cwd=git_root, extra_env=extra_env, secrets=secrets)
                else:
                    if target_dir.exists() and target_dir.is_dir():
                        non_preserved = [e for e in target_dir.iterdir() if e.name not in set(preserve_paths)]
                        if non_preserved and not clean_target:
                            raise ValueError(
                                f"Thư mục '{target_dir}' đã có dữ liệu (không phải Git repo). "
                                f"Hãy chọn thư mục trống hoặc nhập thư mục con mới (ví dụ {posixpath.join(str(target_dir), '<tên-dự-án>')})."
                            )
                        _clear_directory(target_dir)
                    emit(f"Đang git clone về {target_dir}…")
                    target_dir.mkdir(parents=True, exist_ok=True)
                    chown_recursive(target_dir, run_user)
                    clone_cmd = ["git", "clone"]
                    if shallow:
                        clone_cmd += ["--depth", "1"]
                    if branch:
                        clone_cmd += ["--branch", branch]
                    clone_cmd += ["--", git_url, str(target_dir)]
                    user_env_cmd(run_user, shlex.join(clone_cmd), timeout=900, stream=True, extra_env=extra_env, secrets=secrets)

            c1 = user_env_cmd(run_user, "git rev-parse --short HEAD", cwd=target_dir, timeout=15, check=False)
            c2 = user_env_cmd(run_user, "git log -1 --pretty=%s", cwd=target_dir, timeout=15, check=False)
            commit = (c1.stdout or "").strip()
            commit_message = (c2.stdout or "").strip()[:140]

        elif source_type == "upload":
            remote_archive = Path(p.get("remote_archive") or "")
            if not remote_archive.is_file():
                raise ValueError("Không tìm thấy gói mã nguồn tải lên trên VPS.")
            try:
                if target_dir.exists() and target_dir.is_dir() and clean_target:
                    emit(f"Dọn thư mục cũ {target_dir}…")
                    _clear_directory(target_dir)
                emit(f"Giải nén mã nguồn vào {target_dir}…")
                extracted_paths = _safe_extract_archive(remote_archive, target_dir, bool(p.get("strip_root", True)))
                _chown_deploy_target(target_dir, run_user, extracted_paths)
            finally:
                remote_archive.unlink(missing_ok=True)

        elif source_type == "existing":
            if not target_dir.is_dir():
                raise ValueError(f"Thư mục '{target_dir}' chưa tồn tại trên VPS.")
            _chown_deploy_target(target_dir, run_user)
        else:
            raise ValueError("Loại nguồn mã nguồn không hợp lệ.")

        if saved:
            _restore_preserved(target_dir, saved, run_user)

    if p.get("manage_env", True) and p.get("env_content") is not None:
        env_text = str(p.get("env_content") or "")
        if env_text.strip():
            emit("Ghi tệp biến môi trường .env (0600)…")
            atomic_write(target_dir / ".env", env_text.rstrip() + "\n", mode=0o600, user=run_user)

    return {"commit": commit, "commit_message": commit_message}


def _shell_exec(start_cmd: str) -> str:
    if any(tok in start_cmd for tok in ("&&", "||", ";", "|", "\n")):
        return start_cmd
    return "exec " + start_cmd


_PM2_VALUE_FLAGS = {
    "--name", "-n", "--only", "--env", "--interpreter", "-i", "--instances",
    "--max-memory-restart", "--log", "-l", "--output", "-o", "--error", "-e",
    "--cwd", "--node-args", "--namespace", "--restart-delay", "--max-restarts",
    "--min-uptime", "--watch", "--ignore-watch", "--kill-timeout", "--listen-timeout",
    "--wait-ready", "--pid", "-p", "--uid", "--gid", "--cron", "-c",
}


def _parse_direct_pm2_tokens(start_cmd: str) -> list[str] | None:
    """Return CLI args when `start_cmd` is a standalone `pm2 start ...` command."""
    clean = (start_cmd or "").strip()
    if any(tok in clean for tok in ("&&", "||", ";", "|", "\n", "`", "$(")):
        return None
    m = re.match(r"^pm2\s+start\s+(.+)$", clean)
    if not m:
        return None
    try:
        tokens = [t for t in shlex.split(m.group(1)) if t != "--no-daemon"]
    except ValueError:
        return None
    return tokens or None


def _pm2_positional_arg(tokens: list[str]) -> str:
    idx = 0
    while idx < len(tokens):
        tok = tokens[idx]
        if tok == "--":
            return tokens[idx + 1] if idx + 1 < len(tokens) else ""
        if tok.startswith("-"):
            if "=" not in tok and tok in _PM2_VALUE_FLAGS and idx + 1 < len(tokens):
                idx += 2
            else:
                idx += 1
            continue
        return tok
    return ""


def _pm2_config_arg(tokens: list[str], target_dir: Path) -> str:
    """Return relative PM2 ecosystem/config argument when present inside `target_dir`."""
    pos = _pm2_positional_arg(tokens)
    if not pos:
        return ""
    low = PurePosixPath(pos).name.lower()
    is_cfg = (
        low.endswith((".json", ".config.js", ".config.cjs", ".config.mjs"))
        or low.startswith("ecosystem.")
    )
    if not is_cfg:
        return ""
    try:
        resolved = (target_dir / pos).resolve()
        if not resolved.is_relative_to(target_dir.resolve()):
            return ""
    except Exception:
        return ""
    return pos


def _legacy_pm2_names(start_cmd: str, target_dir: Path) -> list[str]:
    """Read app names from `--name` or a PM2 JSON config inside `target_dir`."""
    tokens = _parse_direct_pm2_tokens(start_cmd)
    if not tokens:
        return []
    names: list[str] = []
    idx = 0
    while idx < len(tokens):
        tok = tokens[idx]
        if tok.startswith("--name=") and tok[7:].strip():
            names.append(tok[7:].strip())
        elif tok in {"--name", "-n"} and idx + 1 < len(tokens) and tokens[idx + 1].strip():
            names.append(tokens[idx + 1].strip())
            idx += 1
        idx += 1
    cfg_arg = _pm2_config_arg(tokens, target_dir)
    if cfg_arg and cfg_arg.lower().endswith(".json"):
        cfg_path = (target_dir / cfg_arg).resolve()
        try:
            if cfg_path.is_file():
                data = json.loads(cfg_path.read_text(encoding="utf-8", errors="replace"))
                apps = data.get("apps") if isinstance(data, dict) else (data if isinstance(data, list) else [])
                if isinstance(apps, list):
                    names.extend(
                        str(item["name"]).strip()
                        for item in apps
                        if isinstance(item, dict) and str(item.get("name") or "").strip()
                    )
        except Exception:
            pass
    elif not cfg_arg and not names:
        pos = _pm2_positional_arg(tokens)
        if pos:
            names.append(PurePosixPath(pos).stem)
    return list(dict.fromkeys(n for n in names if n))


def _cleanup_pm2_wrapper_cmd(target_dir: Path, service_name: str) -> str:
    """Remove legacy `.zm-run.py` / `~/.zm-pm2/<service>` wrapper before direct PM2 run."""
    (target_dir / ".zm-run.py").unlink(missing_ok=True)
    safe_dir = re.sub(r"[^a-zA-Z0-9._-]+", "-", service_name or "zm-app")
    return f'pm2 delete {shlex.quote(service_name)} >/dev/null 2>&1 || true; rm -rf "$HOME/.zm-pm2/{safe_dir}";'


DOTENV_PARSER_CODE = r'''
def parse_env_text(text):
    """Parse .env lines following dotenv/Bun rules (strip unquoted # comments, keep # inside quotes)."""
    env = {}
    lines = (text or "").lstrip("\ufeff").splitlines()
    i = 0
    while i < len(lines):
        line = lines[i].strip()
        i += 1
        if not line or line.startswith("#") or "=" not in line:
            continue
        if line.startswith(("export ", "export\t")):
            line = line[6:].lstrip()
        key, rest = line.split("=", 1)
        key = key.strip()
        if not key or any(c.isspace() for c in key):
            continue
        s = rest.lstrip()
        if not s:
            env[key] = ""
            continue
        q = s[0]
        if q in ('"', "'", "`"):
            buf = []
            j = 1
            closed = False
            while True:
                while j < len(s):
                    ch = s[j]
                    if q == '"' and ch == "\\" and j + 1 < len(s):
                        nxt = s[j + 1]
                        buf.append({"n": "\n", "r": "\r", "t": "\t", '"': '"', "\\": "\\"}.get(nxt, "\\" + nxt))
                        j += 2
                        continue
                    if ch == q:
                        closed = True
                        break
                    buf.append(ch)
                    j += 1
                if closed or i >= len(lines):
                    break
                buf.append("\n")
                s = lines[i]
                i += 1
                j = 0
            env[key] = "".join(buf)
        else:
            env[key] = s.split("#", 1)[0].strip()
    return env
'''.strip()


exec(compile(DOTENV_PARSER_CODE, "<zm-dotenv>", "exec"), globals())


def write_pm2_runner(target_dir: Path, start_cmd: str, port: int, run_user: str, service_name: str = "") -> Path:
    runner = target_dir / ".zm-run.py"
    run_line = _shell_exec(start_cmd)
    code = f"""#!/usr/bin/env python3
import os
from pathlib import Path

ENV_PREAMBLE = {ENV_PREAMBLE!r}
RUN_CMD = {run_line!r}
PORT = {str(port)!r}

{DOTENV_PARSER_CODE}

env = dict(os.environ)
app_dir = Path(__file__).resolve().parent
os.chdir(app_dir)
env_file = app_dir / ".env"
if env_file.is_file():
    env.update(parse_env_text(env_file.read_text(encoding="utf-8", errors="replace")))
if PORT and not env.get("PORT"):
    env["PORT"] = PORT
os.execvpe("bash", ["bash", "-c", ENV_PREAMBLE + RUN_CMD], env)
"""
    atomic_write(runner, code, mode=0o700, user=run_user)
    return runner


def build_systemd_unit(service_name: str, app_name: str, target_dir: Path, start_cmd: str, port: int, run_user: str) -> str:
    pw = pwd.getpwnam(run_user)
    exec_script = f"{ENV_PREAMBLE}{_shell_exec(start_cmd)}"
    safe_desc = re.sub(r"[\r\n]+", " ", app_name or service_name)[:80]
    return (
        "[Unit]\n"
        f"Description=ZM VPS App - {safe_desc}\n"
        "After=network.target\n\n"
        "[Service]\n"
        "Type=simple\n"
        f"User={run_user}\n"
        f"WorkingDirectory={target_dir}\n"
        f"Environment=HOME={pw.pw_dir}\n"
        f"Environment=PORT={port}\n"
        f"EnvironmentFile=-{target_dir / '.env'}\n"
        f"ExecStart=/bin/bash -c {shlex.quote(exec_script)}\n"
        "Restart=always\n"
        "RestartSec=3\n"
        f"SyslogIdentifier={service_name}\n\n"
        "[Install]\n"
        "WantedBy=multi-user.target\n"
    )


def ensure_nginx_traversal_permissions(serve_dir: Path) -> None:
    """Warn if Nginx (www-data) is unlikely to traverse parent directories like /root."""
    parts = serve_dir.parts
    if len(parts) >= 2 and parts[1] == "root":
        emit("Cảnh báo: Thư mục nằm trong /root có thể bị quyền 0700 chặn Nginx đọc file tĩnh. Nên đặt web tĩnh ở /var/www/... hoặc /srv/....")
        return
    try:
        subprocess.run(["chmod", "-R", "a+rX", str(serve_dir)], capture_output=True, timeout=30)
    except Exception:
        pass


def start_runtime(p: dict, target_dir: Path, run_user: str, secrets: list[str]) -> dict:
    runtime = p.get("runtime_mode") or "none"
    service_name = validate_service_name(p.get("service_name") or "")
    start_cmd = (p.get("start_cmd") or "").strip()
    port = int(p.get("port") or 3000)
    container_port = int(p.get("container_port") or port)

    if runtime == "none":
        rel_out = validate_relative_path(p.get("output_dir") or ".", ".")
        serve_dir = target_dir if rel_out == "." else (target_dir / rel_out)
        if not serve_dir.is_dir():
            raise ValueError(f"Không tìm thấy thư mục build/tĩnh '{serve_dir}' sau khi build.")
        ensure_nginx_traversal_permissions(serve_dir)
        emit(f"Sẵn sàng phục vụ thư mục tĩnh: {serve_dir}")
        return {"runtime": "none", "serve_dir": str(serve_dir)}

    if runtime == "pm2":
        if not start_cmd:
            pm2_map = _scan_pm2_all([run_user])
            if service_name in pm2_map:
                emit(f"Khởi động lại tiến trình PM2 sẵn có ({service_name})…")
                user_env_cmd(run_user, f"pm2 restart {shlex.quote(service_name)} && pm2 save", cwd=target_dir, timeout=120, stream=True, secrets=secrets)
                return {"runtime": "pm2", "service_name": service_name}
            raise ValueError("Nhập lệnh khởi chạy (ví dụ: npm run start, bun run start hoặc pm2 start pm2.api.json) cho PM2.")
        tokens = _parse_direct_pm2_tokens(start_cmd)
        if tokens:
            pm2_map = _scan_pm2_all([run_user])
            matched = _match_pm2_entry(pm2_map, service_name, start_cmd, target_dir)
            has_legacy_wrapper = (target_dir / ".zm-run.py").exists() or bool(
                matched and posixpath.basename(matched.get("exec_path") or "") == ".zm-run.py"
            )
            if matched and matched.get("name") and not has_legacy_wrapper:
                pm_name = matched["name"]
                emit(f"Tải lại tiến trình PM2 đang chạy ({pm_name})…")
                stale_del = f"pm2 delete {shlex.quote(service_name)} >/dev/null 2>&1 || true; " if service_name != pm_name and service_name in pm2_map else ""
                cmd = f"{stale_del}pm2 reload {shlex.quote(pm_name)} --update-env && pm2 save"
                user_env_cmd(run_user, cmd, cwd=target_dir, timeout=120, stream=True, secrets=secrets)
                return {"runtime": "pm2", "service_name": service_name, "direct_pm2": True, "reloaded": True}
            emit(f"Khởi chạy trực tiếp bằng PM2 ({start_cmd})…")
            wrap_cleanup = _cleanup_pm2_wrapper_cmd(target_dir, service_name)
            del_targets = _direct_pm2_delete_targets(pm2_map, service_name, start_cmd, target_dir)
            del_cmds = " ".join(f"pm2 delete {shlex.quote(t)} >/dev/null 2>&1 || true;" for t in del_targets)
            cmd = f"{wrap_cleanup} {del_cmds} pm2 start {shlex.join(tokens)} && pm2 save"
            user_env_cmd(run_user, cmd, cwd=target_dir, timeout=120, stream=True, secrets=secrets)
            return {"runtime": "pm2", "service_name": service_name, "direct_pm2": True}
        runner = write_pm2_runner(target_dir, start_cmd, port, run_user, service_name=service_name)
        pm2_map = _scan_pm2_all([run_user])
        existing = pm2_map.get(service_name)
        if existing and posixpath.normpath(existing.get("exec_path") or "") == posixpath.normpath(str(runner)):
            emit(f"Tải lại tiến trình PM2 đang chạy ({service_name})…")
            cmd = f"pm2 reload {shlex.quote(service_name)} --update-env && pm2 save"
            user_env_cmd(run_user, cmd, cwd=target_dir, timeout=120, stream=True, secrets=secrets)
            return {"runtime": "pm2", "service_name": service_name, "reloaded": True}
        emit(f"Khởi chạy bằng PM2 ({service_name})…")
        del_cmds = f"pm2 delete {shlex.quote(service_name)} >/dev/null 2>&1 || true;"
        cmd = (
            f"{del_cmds} "
            f"pm2 start {shlex.quote(str(runner))} --name {shlex.quote(service_name)} --interpreter python3 && pm2 save"
        )
        user_env_cmd(run_user, cmd, cwd=target_dir, timeout=120, stream=True, secrets=secrets)
        return {"runtime": "pm2", "service_name": service_name}

    if runtime == "systemd":
        if not start_cmd:
            raise ValueError("Nhập lệnh khởi chạy cho Systemd service.")
        emit(f"Cấu hình Systemd service ({service_name}.service)…")
        unit_path = Path("/etc/systemd/system") / f"{service_name}.service"
        unit_content = build_systemd_unit(service_name, p.get("name") or service_name, target_dir, start_cmd, port, run_user)
        atomic_write(unit_path, unit_content, mode=0o644)
        run_root(["systemctl", "daemon-reload"], timeout=30)
        run_root(["systemctl", "enable", f"{service_name}.service"], timeout=30)
        run_root(["systemctl", "restart", f"{service_name}.service"], timeout=60)
        time.sleep(1.5)
        state = run_root(["systemctl", "is-active", f"{service_name}.service"], timeout=15, check=False).stdout.strip()
        if state not in {"active", "activating"}:
            journal = run_root(["journalctl", "-u", f"{service_name}.service", "-n", "25", "--no-pager"], timeout=15, check=False).stdout.strip()
            raise RuntimeError(f"Service {service_name} không khởi động được ({state}):\n{redact_text(journal[-800:], secrets)}")
        emit(f"Systemd service {service_name} đang hoạt động ({state}).")
        return {"runtime": "systemd", "service_name": f"{service_name}.service"}

    if runtime == "docker_compose":
        rel_cfg = validate_relative_path(p.get("compose_file") or "compose.yaml", "compose.yaml")
        cfg_path = target_dir / rel_cfg
        if not cfg_path.is_file():
            for alt in ("compose.yaml", "compose.yml", "docker-compose.yml", "docker-compose.yaml"):
                if (target_dir / alt).is_file():
                    cfg_path = target_dir / alt
                    break
        if not cfg_path.is_file():
            raise ValueError(f"Không tìm thấy tệp Docker Compose '{rel_cfg}' trong {target_dir}.")
        if p.get("docker_pull"):
            emit("Đang tải image mới (docker compose pull)…")
            run_root(["docker", "--host", "unix:///var/run/docker.sock", "compose", "-f", str(cfg_path), "pull"], timeout=900, cwd=target_dir, secrets=secrets)
        emit(f"Triển khai Docker Compose ({cfg_path.name})…")
        run_root(["docker", "--host", "unix:///var/run/docker.sock", "compose", "-f", str(cfg_path), "up", "-d", "--build"], timeout=1200, cwd=target_dir, secrets=secrets)
        return {"runtime": "docker_compose", "compose_file": str(cfg_path)}

    if runtime == "dockerfile":
        rel_df = validate_relative_path(p.get("dockerfile_path") or "Dockerfile", "Dockerfile")
        df_path = target_dir / rel_df
        if not df_path.is_file():
            raise ValueError(f"Không tìm thấy Dockerfile '{rel_df}' trong {target_dir}.")
        emit(f"Build Docker image ({service_name}:latest)…")
        run_root(["docker", "--host", "unix:///var/run/docker.sock", "build", "-t", f"{service_name}:latest", "-f", str(df_path), "."], timeout=1200, cwd=target_dir, secrets=secrets)
        run_root(["docker", "--host", "unix:///var/run/docker.sock", "rm", "-f", service_name], timeout=30, check=False)
        bind_ip = "0.0.0.0" if p.get("public_port") else "127.0.0.1"
        run_args = [
            "docker", "--host", "unix:///var/run/docker.sock", "run", "-d",
            "--name", service_name,
            "--restart", "unless-stopped",
            "-p", f"{bind_ip}:{port}:{container_port}",
        ]
        nets = run_root(["docker", "--host", "unix:///var/run/docker.sock", "network", "ls", "--format", "{{.Name}}"], timeout=15, check=False).stdout.splitlines()
        if "zm-net" in nets:
            run_args += ["--network", "zm-net"]
        for spec in p.get("volumes") or []:
            raw = str(spec or "").strip()
            if ":" not in raw:
                continue
            host_part, cont_part = raw.split(":", 1)
            host_part, cont_part = host_part.strip(), cont_part.strip()
            if not cont_part.startswith("/") or ".." in Path(cont_part).parts:
                raise ValueError(f"Đường dẫn container volume không hợp lệ: '{cont_part}'.")
            if host_part.startswith("/"):
                hpath = validate_target_dir(host_part)
            else:
                rel = validate_relative_path(host_part, "data")
                hpath = Path("/var/lib/zm-volumes") / service_name / rel
            hpath.mkdir(parents=True, exist_ok=True)
            run_args += ["-v", f"{hpath}:{cont_part}"]
        if (target_dir / ".env").is_file():
            run_args += ["--env-file", str(target_dir / ".env")]
        run_args.append(f"{service_name}:latest")
        emit(f"Khởi chạy Docker container {service_name} ({bind_ip}:{port}->{container_port})…")
        run_root(run_args, timeout=120, cwd=target_dir, secrets=secrets)
        return {"runtime": "dockerfile", "container": service_name}

    raise ValueError("Chế độ chạy (runtime_mode) không hợp lệ.")


def deploy_run(p: dict) -> dict:
    run_user = validate_run_user(p.get("run_user") or p.get("login_user") or "root")
    target_dir = validate_target_dir(p.get("target_dir") or "")
    secrets = [s for s in [p.get("git_token") or ""] if s]
    for val in parse_env_text(str(p.get("env_content") or "")).values():
        if len(val) >= 4:
            secrets.append(val)

    src_meta = sync_source(p, target_dir, run_user, secrets)

    project_type = p.get("project_type") or "custom"
    install_cmd = (p.get("install_cmd") or "").strip()
    build_cmd = (p.get("build_cmd") or "").strip()

    if ".venv/" in f"{install_cmd} {build_cmd} {p.get('start_cmd') or ''}" and not (target_dir / ".venv").is_dir():
        emit("Khởi tạo Python virtualenv (.venv)…")
        user_env_cmd(run_user, "python3 -m venv .venv", cwd=target_dir, timeout=120, stream=True, secrets=secrets)

    extra_build_env = {"PORT": str(int(p.get("port") or 3000))}
    if install_cmd:
        emit(f"Cài dependencies: {install_cmd}")
        user_env_cmd(run_user, install_cmd, cwd=target_dir, timeout=1200, stream=True, extra_env=extra_build_env, secrets=secrets)

    if build_cmd:
        emit(f"Đang build: {build_cmd}")
        user_env_cmd(run_user, build_cmd, cwd=target_dir, timeout=1200, stream=True, extra_env=extra_build_env, secrets=secrets)

    migrate_cmd = (p.get("migrate_cmd") or "").strip()
    if migrate_cmd:
        for chk in p.get("linked_db_checks") or []:
            cname, eng = chk.get("container_name") or "", chk.get("engine") or ""
            if cname and eng:
                emit(f"Đợi database {cname} sẵn sàng…")
                deadline = time.time() + 30
                while time.time() < deadline:
                    if eng == "postgres":
                        pr = run_root(["docker", "--host", "unix:///var/run/docker.sock", "exec", cname, "pg_isready", "-U", chk.get("username") or "postgres"], timeout=10, check=False)
                    elif eng in {"mysql", "mariadb"}:
                        bin_name = "mariadb-admin" if eng == "mariadb" else "mysqladmin"
                        pr = run_root(["docker", "--host", "unix:///var/run/docker.sock", "exec", cname, bin_name, "ping", "-h", "127.0.0.1", "--silent"], timeout=10, check=False)
                    elif eng == "redis":
                        pr = run_root(["docker", "--host", "unix:///var/run/docker.sock", "exec", cname, "redis-cli", "ping"], timeout=10, check=False)
                    else:
                        break
                    if pr.returncode == 0:
                        break
                    time.sleep(1.2)
        emit(f"Chạy migration: {migrate_cmd}")
        user_env_cmd(run_user, migrate_cmd, cwd=target_dir, timeout=600, stream=True, extra_env=extra_build_env, secrets=secrets)

    runtime = p.get("runtime_mode") or "none"
    if runtime != "none" and not p.get("_no_defer") and is_manager_install(target_dir):
        # Restarting the Manager here would kill the job that is running this worker.
        emit("Ứng dụng này là ZM Manager: khởi động lại tiến trình sau khi tác vụ hoàn tất…")
        rt_meta = {"runtime": runtime, "service_name": p.get("service_name") or "", "deferred_runtime": True}
    else:
        rt_meta = start_runtime(p, target_dir, run_user, secrets)
        hc_path = (p.get("healthcheck_path") or "").strip()
        if hc_path and runtime != "none":
            if not hc_path.startswith("/"):
                hc_path = "/" + hc_path
            hc_port = int(p.get("port") or 3000)
            hc_url = f"http://127.0.0.1:{hc_port}{hc_path}"
            emit(f"Kiểm tra healthcheck {hc_url}…")
            import urllib.request
            import urllib.error
            deadline = time.time() + 25
            hc_ok = False
            last_err = ""
            while time.time() < deadline:
                try:
                    req = urllib.request.Request(hc_url, method="GET")
                    with urllib.request.urlopen(req, timeout=3) as resp:
                        if resp.status < 500:
                            emit(f"Healthcheck OK (HTTP {resp.status}).")
                            hc_ok = True
                            break
                        last_err = f"HTTP {resp.status}"
                except urllib.error.HTTPError as exc:
                    if exc.code < 500:
                        emit(f"Healthcheck OK (HTTP {exc.code}).")
                        hc_ok = True
                        break
                    last_err = f"HTTP {exc.code}"
                except Exception as exc:
                    last_err = str(exc)
                time.sleep(1.2)
            if not hc_ok:
                raise RuntimeError(f"Healthcheck {hc_url} thất bại sau 25s ({last_err}).")
    return {
        "target_dir": str(target_dir),
        "run_user": run_user,
        **src_meta,
        **rt_meta,
    }


def is_manager_install(target_dir: Path) -> bool:
    """True when target_dir holds a ZM Manager install (the app that runs deploy jobs)."""
    try:
        return (target_dir / "gateway" / "app.py").is_file() and (target_dir / "apps" / "vps_manager").is_dir()
    except OSError:
        return False


def restart_marker(token):
    if not re.fullmatch(r"[a-f0-9]{32}", token):
        raise ValueError("ID kiểm tra khởi động không hợp lệ.")
    return Path("/run") / ("zm-restart-" + token)


def check_manager_restart(p):
    import http.client
    marker = restart_marker(p["token"])
    if not marker.is_file():
        return {"state": "waiting"}
    state = marker.read_text()
    if state == "failed":
        return {"state": "failed"}
    if state != "started":
        return {"state": "waiting"}
    conn = http.client.HTTPConnection("127.0.0.1", int(p["port"]), timeout=3)
    try:
        conn.request("GET", "/api/auth/status", headers={"X-MongoDB-Manager": "1"})
        response = conn.getresponse()
        data = json.loads(response.read(65536))
        if response.status == 200 and isinstance(data, dict) and "authenticated" in data:
            return {"state": "ready"}
    except (OSError, ValueError, http.client.HTTPException):
        pass
    finally:
        conn.close()
    return {"state": "waiting"}


def deploy_runtime(p: dict) -> dict:
    run_user = validate_run_user(p.get("run_user") or p.get("login_user") or "root")
    target_dir = validate_target_dir(p.get("target_dir") or "")
    secrets = [val for val in parse_env_text(str(p.get("env_content") or "")).values() if len(val) >= 4]
    marker = restart_marker(p["_restart_token"]) if p.get("_restart_token") else None
    try:
        result = start_runtime(p, target_dir, run_user, secrets)
    except Exception:
        if marker:
            marker.write_text("failed")
        raise
    if marker:
        marker.write_text("started")
    return result


DETACHED_ACTIONS = {"deploy-runtime", "deploy-control"}
DETACHED_LOADER = (
    "import json,sys,time; request=json.load(sys.stdin); time.sleep(float(request.pop('_delay', 3))); "
    "scope={'__name__':'host_worker'}; exec(compile(request.pop('_worker'),'deploy_worker.py','exec'),scope); "
    "scope['serve'](request)"
)


def deploy_detach(p: dict) -> dict:
    """Run a runtime action in a new session after a delay, so it survives the caller restarting."""
    inner_action = p.get("inner_action") or ""
    if inner_action not in DETACHED_ACTIONS:
        raise ValueError("Thao tác chạy nền không hợp lệ.")
    source = p.get("worker_source") or ""
    if not source:
        raise ValueError("Thiếu mã worker để chạy nền.")
    params = dict(p.get("inner_params") or {}, _no_defer=True)
    params.setdefault("login_user", p.get("login_user") or "root")
    delay = min(max(float(p.get("delay") or 3), 0), 30)
    sname = re.sub(r"[^A-Za-z0-9_.-]", "-", str(params.get("service_name") or "app"))[:64] or "app"
    log_path = Path(tempfile.gettempdir()) / f"zm-deferred-{sname}.log"
    with open(log_path, "ab") as log:
        proc = subprocess.Popen(
            [sys.executable, "-u", "-c", DETACHED_LOADER],
            stdin=subprocess.PIPE,
            stdout=log,
            stderr=subprocess.STDOUT,
            cwd="/",
            start_new_session=True,
            close_fds=True,
        )
    assert proc.stdin is not None
    with proc.stdin:
        proc.stdin.write(json.dumps({"action": inner_action, "params": params, "_delay": delay, "_worker": source}).encode())
    emit(f"Đã lên lịch {inner_action} sau {delay:g}s (log: {log_path}).")
    return {"scheduled": True, "pid": proc.pid, "log": str(log_path)}


def _scan_pm2_all(users: list[str]) -> dict[str, dict]:
    found: dict[str, dict] = {}
    for u in dict.fromkeys(u for u in users if u):
        proc = user_env_cmd(u, "command -v pm2 >/dev/null 2>&1 && pm2 jlist || echo '[]'", timeout=20, check=False)
        if proc.returncode != 0 or not proc.stdout.strip():
            continue
        try:
            rows = json.loads(proc.stdout.strip().splitlines()[-1])
        except (ValueError, IndexError):
            continue
        if not isinstance(rows, list):
            continue
        for row in rows:
            name = str(row.get("name") or "")
            if not name:
                continue
            env = row.get("pm2_env") or {}
            monit = row.get("monit") or {}
            raw_cwd = env.get("pm_cwd") or ""
            cwd = posixpath.normpath(raw_cwd) if isinstance(raw_cwd, str) and raw_cwd.startswith("/") else ""
            status = env.get("status") or "unknown"
            restarts = int(env.get("restart_time") or 0)
            pm_id = row.get("pm_id")
            logs = [lp for lp in (env.get("pm_out_log_path"), env.get("pm_err_log_path")) if isinstance(lp, str) and lp.endswith(".log")]
            if name not in found:
                raw_env_port = str(env.get("PORT") or (env.get("env") or {}).get("PORT") or "").strip()
                if raw_env_port.isdigit() and 1 <= int(raw_env_port) <= 65535:
                    pm_port = int(raw_env_port)
                else:
                    pm_port = _extract_port_from_text(raw_env_port + " " + " ".join(str(x) for x in (env.get("args") or [])))
                found[name] = {
                    "name": name,
                    "user": u,
                    "exec_path": str(env.get("pm_exec_path") or ""),
                    "pm_id": pm_id,
                    "pm_ids": [pm_id] if pm_id is not None else [],
                    "log_paths": list(dict.fromkeys(logs)),
                    "cwd": cwd,
                    "status": status,
                    "pid": row.get("pid") or None,
                    "pm_port": pm_port,
                    "memory": monit.get("memory") or 0,
                    "restarts": restarts,
                }
            else:
                prev = found[name]
                if pm_id is not None and pm_id not in prev["pm_ids"]:
                    prev["pm_ids"].append(pm_id)
                for lp in logs:
                    if lp not in prev["log_paths"]:
                        prev["log_paths"].append(lp)
                if status == "online":
                    prev["status"] = "online"
                    prev["pid"] = prev["pid"] or row.get("pid") or None
                prev["restarts"] = max(prev["restarts"], restarts)
                prev["memory"] += monit.get("memory") or 0
    return found


def _match_pm2_entry(pm2_map: dict[str, dict], sname: str, start_cmd: str, target_dir: Path, *, allow_wrapper_fallback: bool = True) -> dict | None:
    exact = pm2_map.get(sname)
    if exact and ".zm-run.py" not in (exact.get("exec_path") or ""):
        return exact
    if _parse_direct_pm2_tokens(start_cmd):
        for cand in _legacy_pm2_names(start_cmd, target_dir):
            if cand in pm2_map:
                return pm2_map[cand]
        target_norm = posixpath.normpath(str(target_dir))
        if target_norm not in SHARED_BASE_DIRS:
            cwd_matches = [
                entry for entry in pm2_map.values()
                if entry.get("cwd") == target_norm and entry.get("name") != sname
            ]
            if len(cwd_matches) == 1:
                return cwd_matches[0]
    return exact if allow_wrapper_fallback else None


def _pm2_cli_ref(pm: dict | None, sname: str, start_cmd: str, target_dir: Path) -> str:
    """Return a PM2 CLI selector (pm_id when name is all-digits so PM2 does not confuse name vs id)."""
    if pm:
        pname = str(pm.get("name") or sname)
        if pname.isdigit() and pm.get("pm_id") is not None:
            return str(pm["pm_id"])
        return pname
    for cand in _legacy_pm2_names(start_cmd, target_dir):
        if not cand.isdigit():
            return cand
    return sname


def _direct_pm2_delete_targets(pm2_map: dict[str, dict], sname: str, start_cmd: str, target_dir: Path) -> list[str]:
    tokens = _parse_direct_pm2_tokens(start_cmd) or []
    cfg_arg = _pm2_config_arg(tokens, target_dir) if tokens else ""
    target_norm = posixpath.normpath(str(target_dir))
    targets: list[str] = [t for t in (sname, cfg_arg) if t]
    for cand in _legacy_pm2_names(start_cmd, target_dir):
        entry = pm2_map.get(cand)
        if entry and entry.get("pm_id") is not None:
            targets.append(str(entry["pm_id"]))
        elif not cand.isdigit():
            targets.append(cand)
    if target_norm not in SHARED_BASE_DIRS:
        for entry in pm2_map.values():
            if entry.get("cwd") == target_norm:
                targets.append(str(entry["pm_id"]) if entry.get("pm_id") is not None else str(entry.get("name") or ""))
    return list(dict.fromkeys(t for t in targets if t))


def _scan_docker_containers() -> dict[str, dict]:
    if not shutil.which("docker"):
        return {}
    proc = run_root(["docker", "--host", "unix:///var/run/docker.sock", "ps", "--all", "--format", "{{json .}}"], timeout=15, check=False)
    if proc.returncode != 0:
        return {}
    out: dict[str, dict] = {}
    for line in (proc.stdout or "").splitlines():
        try:
            row = json.loads(line)
        except ValueError:
            continue
        for cname in (row.get("Names") or "").split(","):
            cname = cname.strip()
            if cname:
                out[cname] = {"state": (row.get("State") or "").lower(), "status": row.get("Status") or ""}
    return out


def _scan_compose_projects() -> dict[str, dict]:
    if not shutil.which("docker"):
        return {}
    proc = run_root(["docker", "--host", "unix:///var/run/docker.sock", "compose", "ls", "--all", "--format", "json"], timeout=15, check=False)
    if proc.returncode != 0 or not proc.stdout.strip():
        return {}
    try:
        rows = json.loads(proc.stdout)
    except ValueError:
        return {}
    out = {}
    for row in rows:
        cfg = (row.get("ConfigFiles") or "").split(",")[0].strip()
        if cfg:
            out[cfg] = {"name": row.get("Name") or "", "status": row.get("Status") or ""}
    return out


def _is_port_listening(port: int) -> bool:
    if not port or port < 1 or port > 65535:
        return False
    try:
        with socket.create_connection(("127.0.0.1", port), timeout=0.35):
            return True
    except OSError:
        return False


def _infer_pm2_start_cmd(target_dir: Path, sug: dict | None = None) -> str:
    """Infer PM2 start command from pm2.*.json / ecosystem.config.* or detected project suggestion."""
    if target_dir.is_dir():
        for cand in sorted(target_dir.iterdir()):
            low_n = cand.name.lower()
            if cand.is_file() and (
                low_n in {"ecosystem.config.js", "ecosystem.config.cjs", "ecosystem.config.mjs", "ecosystem.config.json", "pm2.json"}
                or (low_n.startswith("pm2.") and low_n.endswith(".json"))
            ):
                return f"pm2 start {cand.name}"
    if sug and sug.get("start_cmd"):
        return str(sug["start_cmd"])
    if target_dir.is_dir():
        det = _safe_detect_dir(str(target_dir)) or {}
        if det.get("start_cmd"):
            return str(det["start_cmd"])
    return ""


_NON_HTTP_SERVICE_PORTS = {21, 22, 25, 53, 110, 143, 465, 587, 993, 995}


def _build_pid_ports_map(listen_rows: list[dict]) -> dict[int, list[int]]:
    """Map each PID to all distinct listening TCP ports in discovery order."""
    pid_to_ports: dict[int, list[int]] = {}
    for lr in listen_rows:
        pid = lr.get("pid")
        port = lr.get("port")
        if pid and port:
            pnum = int(port)
            bucket = pid_to_ports.setdefault(int(pid), [])
            if pnum not in bucket:
                bucket.append(pnum)
    return pid_to_ports


def _find_descendant_ports(root_pid: int | None, pid_to_ports: dict[int, list[int]]) -> list[int]:
    """Return all distinct listening ports for root_pid and any of its descendant processes via /proc."""
    if not root_pid or not pid_to_ports:
        return []
    children_map: dict[int, list[int]] = {}
    proc_root = Path("/proc")
    if proc_root.is_dir():
        for entry in proc_root.iterdir():
            if not entry.name.isdigit():
                continue
            try:
                stat_txt = (entry / "stat").read_text(errors="replace")
                rp = stat_txt.rfind(")")
                if rp == -1:
                    continue
                ppid = int(stat_txt[rp + 2 :].split()[1])
                children_map.setdefault(ppid, []).append(int(entry.name))
            except (OSError, ValueError, IndexError):
                continue
    found: list[int] = []
    queue = [root_pid]
    seen: set[int] = set()
    while queue:
        cur = queue.pop(0)
        if cur in seen:
            continue
        seen.add(cur)
        for pnum in pid_to_ports.get(cur, ()):
            if pnum not in found:
                found.append(pnum)
        queue.extend(children_map.get(cur, []))
    return found


def _select_primary_port(
    ports: list[int],
    *,
    port_domains: dict[int, list[str]] | None = None,
    saved_domain: str = "",
    preferred_port: int = 0,
    name_hint: str = "",
) -> int | None:
    """Choose the primary HTTP/application port when a single process listens on multiple sockets (e.g. SMTP :25 + HTTP :9001)."""
    if not ports:
        return None
    if len(ports) == 1:
        return ports[0]
    norm_saved = (saved_domain or "").strip().lower()
    if norm_saved and port_domains:
        for pnum in ports:
            if norm_saved in [d.lower() for d in port_domains.get(pnum, ())]:
                return pnum
    if port_domains:
        for pnum in ports:
            if pnum in port_domains:
                return pnum
    if name_hint:
        m = re.search(r"(?:^|[_.-])(\d{2,5})$", name_hint.strip())
        if m:
            hinted = int(m.group(1))
            if hinted in ports:
                return hinted
    if preferred_port and preferred_port in ports and preferred_port not in _NON_HTTP_SERVICE_PORTS:
        return preferred_port
    web_ports = [pnum for pnum in ports if pnum >= 80 and pnum not in _NON_HTTP_SERVICE_PORTS]
    if web_ports:
        return web_ports[0]
    if preferred_port and preferred_port in ports:
        return preferred_port
    return ports[0]


def _find_descendant_port(root_pid: int | None, pid_to_port: dict[int, int]) -> int | None:
    """Return listening port for root_pid or any of its descendant processes via /proc."""
    if not root_pid or not pid_to_port:
        return None
    ports_map = {int(k): ([int(v)] if isinstance(v, int) else list(v)) for k, v in pid_to_port.items()}
    found = _find_descendant_ports(root_pid, ports_map)
    return found[0] if found else None


def deploy_status(p: dict) -> dict:
    apps = p.get("apps") or []
    login_user = p.get("login_user") or "root"
    users = [login_user, "root", *[a.get("run_user") or "" for a in apps]]
    pm2_map = _scan_pm2_all(users) if any(a.get("runtime_mode") == "pm2" for a in apps) else {}
    docker_map = _scan_docker_containers() if any(a.get("runtime_mode") == "dockerfile" for a in apps) else {}
    compose_map = _scan_compose_projects() if any(a.get("runtime_mode") == "docker_compose" for a in apps) else {}
    used_ports = probe_used_ports()
    listen_rows = _scan_listening_pids() if any(a.get("managed_origin") == "discovered" or not a.get("nginx_domain") for a in apps) else []
    pid_to_ports = _build_pid_ports_map(listen_rows)
    cwd_to_ports: dict[str, list[int]] = {}
    for lr in listen_rows:
        proc_lower = (lr.get("process") or "").lower()
        if "pm2" in proc_lower:
            continue
        pid = lr.get("pid")
        if pid and lr.get("port"):
            try:
                cwd_str = posixpath.normpath(os.readlink(f"/proc/{pid}/cwd"))
                bucket = cwd_to_ports.setdefault(cwd_str, [])
                pnum = int(lr["port"])
                if pnum not in bucket:
                    bucket.append(pnum)
            except OSError:
                pass
    need_nginx_scan = any(not a.get("nginx_domain") or a.get("managed_origin") == "discovered" for a in apps)
    port_domains, static_sites = _scan_nginx_vhosts() if need_nginx_scan else ({}, [])
    domain_to_ports: dict[str, set[int]] = {}
    for pnum, doms in port_domains.items():
        for d in doms:
            domain_to_ports.setdefault(d.lower(), set()).add(int(pnum))
    static_domain_set: set[str] = set()
    for site in static_sites:
        if site.get("domain"):
            static_domain_set.add(str(site["domain"]).strip().lower())
        for n in site.get("names") or []:
            static_domain_set.add(str(n).strip().lower())
    statuses = {}

    for app in apps:
        app_id = app.get("id") or ""
        rt = app.get("runtime_mode") or "none"
        sname = app.get("service_name") or ""
        tdir = Path(app.get("target_dir") or "/")
        dir_exists = tdir.is_dir()
        port = int(app.get("port") or 0)
        port_up = _is_port_listening(port) if rt != "none" else False
        state = "unknown"
        detail = ""

        if rt == "none":
            rel_out = (app.get("output_dir") or ".").strip() or "."
            out_path = tdir if rel_out == "." else (tdir / rel_out)
            state = "ready" if out_path.is_dir() else ("missing" if not dir_exists else "unbuilt")
            detail = str(out_path)
        elif rt == "pm2":
            pm = _match_pm2_entry(pm2_map, sname, app.get("start_cmd") or "", tdir)
            if pm:
                state = "running" if pm["status"] == "online" else ("stopped" if pm["status"] == "stopped" else "error")
                pm_label = f"PM2 ({pm['name']})" if pm.get("name") and pm["name"] != sname else "PM2"
                detail = f"{pm_label} · {pm['status']} (restarts: {pm['restarts']})"
            elif port_up and app.get("managed_origin") == "discovered":
                state = "running"
                detail = f"Chạy thủ công · Port :{port} đang lắng nghe"
            else:
                state = "stopped"
                detail = "PM2 · chưa chạy"
        elif rt == "systemd":
            unit = f"{sname}.service"
            proc = run_root(["systemctl", "show", unit, "--property=ActiveState,SubState,MainPID", "--value"], timeout=10, check=False)
            lines = (proc.stdout or "").splitlines()
            active = lines[0].strip() if len(lines) > 0 else "inactive"
            sub = lines[1].strip() if len(lines) > 1 else ""
            pid = lines[2].strip() if len(lines) > 2 else ""
            if active == "active":
                state = "running"
                detail = f"systemd · {active}" + (f" ({sub})" if sub else "") + (f" · PID {pid}" if pid and pid != "0" else "")
            elif active == "failed":
                state = "error"
                detail = f"systemd · {active}" + (f" ({sub})" if sub else "")
            elif port_up and app.get("managed_origin") == "discovered":
                state = "running"
                detail = f"Chạy thủ công · Port :{port} đang lắng nghe"
            else:
                state = "stopped"
                detail = f"systemd · {active}" + (f" ({sub})" if sub else "") + (f" · PID {pid}" if pid and pid != "0" else "")
        elif rt == "dockerfile":
            dc = docker_map.get(sname)
            if dc:
                state = "running" if dc["state"] == "running" else ("error" if dc["state"] in {"dead", "exited"} else "stopped")
                detail = f"Docker · {dc['status']}"
            else:
                state = "stopped"
                detail = "Docker · chưa tạo container"
        elif rt == "docker_compose":
            cfg = str(tdir / (app.get("compose_file") or "compose.yaml"))
            cp = compose_map.get(cfg)
            if cp:
                low = cp["status"].lower()
                state = "running" if "running" in low or "up" in low else "stopped"
                detail = f"Compose · {cp['status']}"
            else:
                state = "stopped"
                detail = "Compose · chưa chạy"

        resolved_target_dir = ""
        resolved_output_dir = ""
        inferred_pkg_mgr = ""
        inferred_install_cmd = ""
        inferred_build_cmd = ""
        effective_tdir = tdir
        if rt == "none" and app.get("managed_origin") == "discovered" and (app.get("output_dir") or ".").strip() in {"", "."}:
            rdir, rout = _resolve_static_project_root(posixpath.normpath(str(tdir)))
            if rdir != posixpath.normpath(str(tdir)):
                resolved_target_dir = rdir
                resolved_output_dir = rout
                effective_tdir = Path(rdir)
                sug = _safe_detect_dir(rdir) or {}
                inferred_pkg_mgr = sug.get("package_manager") or ""
                inferred_install_cmd = sug.get("install_cmd") or ""
                inferred_build_cmd = sug.get("build_cmd") or ""

        git_commit = ""
        git_remote = ""
        git_branch = ""
        if effective_tdir.is_dir():
            if not app.get("git_url"):
                gmeta = _probe_git_dir(effective_tdir, app.get("run_user") or login_user)
                git_remote = gmeta.get("git_remote") or ""
                git_branch = gmeta.get("git_branch") or ""
                git_commit = gmeta.get("git_commit") or ""
            else:
                gc = subprocess.run(["git", "-c", "safe.directory=*", "-C", str(effective_tdir), "rev-parse", "--short", "HEAD"], capture_output=True, text=True, timeout=5)
                if gc.returncode == 0:
                    git_commit = gc.stdout.strip()

        raw_saved_domain = (app.get("nginx_domain") or "").strip()
        saved_domain = raw_saved_domain.lower()
        name_hint = sname or str(app.get("name") or "")
        live_port: int | None = None
        live_port_verified = False
        desc_ports: list[int] = []
        pm_matched: dict | None = None
        other_pm2_ports: set[int] = set()
        if rt == "pm2":
            pm_matched = _match_pm2_entry(pm2_map, sname, app.get("start_cmd") or "", tdir)
            if pm_matched:
                desc_ports = _find_descendant_ports(int(pm_matched["pid"]) if pm_matched.get("pid") else None, pid_to_ports)
                if desc_ports:
                    live_port = _select_primary_port(
                        desc_ports,
                        port_domains=port_domains,
                        saved_domain=saved_domain,
                        preferred_port=port,
                        name_hint=name_hint,
                    )
                    live_port_verified = True
                elif pm_matched.get("pm_port"):
                    live_port = pm_matched["pm_port"]
            if pm2_map:
                for other_pm in pm2_map.values():
                    if pm_matched and other_pm.get("name") == pm_matched.get("name"):
                        continue
                    other_ps = _find_descendant_ports(int(other_pm["pid"]) if other_pm.get("pid") else None, pid_to_ports)
                    if other_ps:
                        other_pm2_ports.update(p_i for p_i in other_ps if p_i not in desc_ports)
                    elif other_pm.get("pm_port") and int(other_pm["pm_port"]) not in desc_ports:
                        other_pm2_ports.add(int(other_pm["pm_port"]))
        pm2_online_no_port = bool(
            rt == "pm2"
            and pm_matched
            and pm_matched.get("status") == "online"
            and live_port is None
            and bool(pid_to_ports)
        )
        if not pm2_online_no_port:
            if live_port is None and sname.isdigit() and 1024 <= int(sname) <= 65535 and _is_port_listening(int(sname)):
                live_port = int(sname)
                live_port_verified = True
            if live_port is None and port_up and port and port not in other_pm2_ports:
                live_port = port
                live_port_verified = True
            if live_port is None and dir_exists and (tdir / ".env").is_file():
                try:
                    env_port = _extract_port_from_text((tdir / ".env").read_text(errors="replace"))
                    if env_port and env_port not in other_pm2_ports:
                        live_port = env_port
                except OSError:
                    pass
            if live_port is None and dir_exists:
                norm_tdir = posixpath.normpath(str(tdir))
                cand_cwd_ports = [cp for cp in cwd_to_ports.get(norm_tdir, ()) if cp not in other_pm2_ports]
                if not cand_cwd_ports:
                    for cwd_k, cwd_ps in cwd_to_ports.items():
                        if cwd_k.startswith(norm_tdir + "/"):
                            cand_cwd_ports.extend(cp for cp in cwd_ps if cp not in other_pm2_ports and cp not in cand_cwd_ports)
                if cand_cwd_ports:
                    desc_ports = cand_cwd_ports
                    live_port = _select_primary_port(
                        cand_cwd_ports,
                        port_domains=port_domains,
                        saved_domain=saved_domain,
                        preferred_port=port,
                        name_hint=name_hint,
                    )
                    live_port_verified = True
        if pm2_online_no_port:
            port_up = False
        elif live_port is not None:
            port_up = True if live_port_verified else _is_port_listening(int(live_port))
        elif port in other_pm2_ports or not port:
            port_up = False

        detected_domain = ""
        detected_names: list[str] = []
        nginx_domain_sync = False
        effective_port = None if pm2_online_no_port else (live_port if live_port is not None else (port or None))
        if rt == "none" and dir_exists:
            if not saved_domain:
                norm_tdir = posixpath.normpath(str(tdir))
                for site in static_sites:
                    sroot = posixpath.normpath(site.get("root") or "")
                    if sroot == norm_tdir or sroot.startswith(norm_tdir + "/"):
                        detected_domain = site["domain"]
                        detected_names = site.get("names") or []
                        break
        elif rt != "none":
            app_ports = set(desc_ports) if desc_ports else ({effective_port} if effective_port else set())
            if effective_port and effective_port in port_domains:
                detected_domain = port_domains[effective_port][0]
                detected_names = port_domains[effective_port][1:]
            else:
                for ap in desc_ports:
                    if ap in port_domains:
                        detected_domain = port_domains[ap][0]
                        detected_names = port_domains[ap][1:]
                        break
            if saved_domain and app.get("managed_origin") == "discovered":
                saved_ports = domain_to_ports.get(saved_domain, set())
                saved_valid = bool(app_ports & saved_ports)
                if not saved_valid and (saved_ports or saved_domain in static_domain_set):
                    nginx_domain_sync = True
                elif saved_valid:
                    matched_p = next((ap for ap in ([effective_port, *desc_ports]) if ap and ap in saved_ports), effective_port)
                    exact_match = next(
                        (d for d in port_domains.get(matched_p, []) if d.lower() == saved_domain),
                        raw_saved_domain,
                    )
                    detected_domain = exact_match
                    detected_names = [d for d in port_domains.get(matched_p, []) if d.lower() != saved_domain]
            elif saved_domain:
                detected_domain = ""
                detected_names = []

        inferred_start_cmd = ""
        if rt == "pm2" and not (app.get("start_cmd") or "").strip() and dir_exists:
            inferred_start_cmd = _infer_pm2_start_cmd(tdir)

        statuses[app_id] = {
            "state": state,
            "detail": detail,
            "dir_exists": dir_exists,
            "port_listening": port_up,
            "listening_port": live_port,
            "no_port": pm2_online_no_port,
            "nginx_domain": detected_domain,
            "nginx_names": detected_names,
            "nginx_domain_sync": nginx_domain_sync,
            "git_commit": git_commit,
            "git_url": git_remote,
            "git_branch": git_branch,
            "start_cmd": inferred_start_cmd,
            "resolved_target_dir": resolved_target_dir,
            "resolved_output_dir": resolved_output_dir,
            "package_manager": inferred_pkg_mgr,
            "install_cmd": inferred_install_cmd,
            "build_cmd": inferred_build_cmd,
        }
    return {"statuses": statuses, "used_ports": used_ports}


def deploy_control(p: dict) -> dict:
    op = p.get("operation") or ""
    if op not in {"start", "stop", "restart"}:
        raise ValueError("Thao tác điều khiển chỉ hỗ trợ start, stop hoặc restart.")
    rt = p.get("runtime_mode") or "none"
    sname = validate_service_name(p.get("service_name") or "")
    run_user = validate_run_user(p.get("run_user") or p.get("login_user") or "root")
    target_dir = validate_target_dir(p.get("target_dir") or "")

    emit(f"{op.capitalize()} · {sname} ({rt})…")
    if rt != "none" and not p.get("_no_defer") and is_manager_install(target_dir):
        emit("Ứng dụng này là ZM Manager: thao tác sẽ chạy sau khi tác vụ hoàn tất…")
        return {"ok": True, "deferred_control": True}
    if rt == "pm2":
        start_cmd = (p.get("start_cmd") or "").strip()
        port = int(p.get("port") or 3000)
        tokens = _parse_direct_pm2_tokens(start_cmd)
        if tokens:
            cfg_arg = _pm2_config_arg(tokens, target_dir)
            pm2_map = _scan_pm2_all([run_user])
            direct_pm = _match_pm2_entry(pm2_map, sname, start_cmd, target_dir, allow_wrapper_fallback=False)
            wrap_cleanup = _cleanup_pm2_wrapper_cmd(target_dir, sname) if op in {"start", "restart"} else ""
            if op == "start":
                if cfg_arg or not direct_pm:
                    user_env_cmd(run_user, f"{wrap_cleanup} pm2 start {shlex.join(tokens)} && pm2 save", cwd=target_dir)
                else:
                    ref = _pm2_cli_ref(direct_pm, sname, start_cmd, target_dir)
                    user_env_cmd(run_user, f"{wrap_cleanup} pm2 start {shlex.quote(ref)} && pm2 save", cwd=target_dir)
            elif op == "restart":
                if direct_pm:
                    target_arg = cfg_arg or _pm2_cli_ref(direct_pm, sname, start_cmd, target_dir)
                    user_env_cmd(run_user, f"{wrap_cleanup} pm2 restart {shlex.quote(target_arg)} && pm2 save", cwd=target_dir)
                else:
                    user_env_cmd(run_user, f"{wrap_cleanup} pm2 start {shlex.join(tokens)} && pm2 save", cwd=target_dir)
            else:
                target_arg = cfg_arg or _pm2_cli_ref(direct_pm or _match_pm2_entry(pm2_map, sname, start_cmd, target_dir), sname, start_cmd, target_dir)
                user_env_cmd(run_user, f"pm2 stop {shlex.quote(target_arg)} && pm2 save", cwd=target_dir)
            return {"ok": True}
        runner = target_dir / ".zm-run.py"
        if op in {"start", "restart"} and start_cmd:
            runner = write_pm2_runner(target_dir, start_cmd, port, run_user, service_name=sname)
        if op == "start":
            proc = user_env_cmd(run_user, f"pm2 describe {shlex.quote(sname)} >/dev/null 2>&1 && pm2 start {shlex.quote(sname)} || echo __MISSING__", cwd=target_dir, check=False)
            if "__MISSING__" in (proc.stdout or ""):
                if not runner.is_file():
                    runner = write_pm2_runner(target_dir, start_cmd, port, run_user, service_name=sname)
                user_env_cmd(run_user, f"pm2 start {shlex.quote(str(runner))} --name {shlex.quote(sname)} --interpreter python3 && pm2 save", cwd=target_dir)
            else:
                user_env_cmd(run_user, "pm2 save", cwd=target_dir, check=False)
        else:
            user_env_cmd(run_user, f"pm2 {op} {shlex.quote(sname)} && pm2 save", cwd=target_dir)
        return {"ok": True}

    if rt == "systemd":
        run_root(["systemctl", op, f"{sname}.service"], timeout=60)
        return {"ok": True}

    if rt == "dockerfile":
        run_root(["docker", "--host", "unix:///var/run/docker.sock", op, sname], timeout=120)
        return {"ok": True}

    if rt == "docker_compose":
        rel_cfg = validate_relative_path(p.get("compose_file") or "compose.yaml", "compose.yaml")
        cfg_path = target_dir / rel_cfg
        action_args = {"start": ["up", "-d"], "stop": ["stop"], "restart": ["restart"]}[op]
        run_root(["docker", "--host", "unix:///var/run/docker.sock", "compose", "-f", str(cfg_path), *action_args], timeout=300, cwd=target_dir)
        return {"ok": True}

    raise ValueError("Ứng dụng tĩnh không có tiến trình nền để điều khiển.")


def deploy_logs(p: dict) -> dict:
    rt = p.get("runtime_mode") or "none"
    sname = validate_service_name(p.get("service_name") or "")
    run_user = validate_run_user(p.get("run_user") or p.get("login_user") or "root")
    target_dir = validate_target_dir(p.get("target_dir") or "")

    if rt == "none":
        return {"text": "Ứng dụng web tĩnh/SPA/PHP được phục vụ trực tiếp qua Nginx (xem nhật ký tại Nginx & tên miền → Chi tiết → Nhật ký)."}
    if rt == "pm2":
        start_cmd = (p.get("start_cmd") or "").strip()
        log_target = sname
        if _parse_direct_pm2_tokens(start_cmd):
            pm2_map = _scan_pm2_all([run_user])
            pm = _match_pm2_entry(pm2_map, sname, start_cmd, target_dir)
            log_target = _pm2_cli_ref(pm, sname, start_cmd, target_dir)
        proc = user_env_cmd(run_user, f"pm2 logs {shlex.quote(log_target)} --lines 200 --nostream", timeout=20, check=False)
        return {"text": ((proc.stdout or "") + "\n" + (proc.stderr or "")).strip()[-65536:] or "Chưa có log PM2."}
    if rt == "systemd":
        proc = run_root(["journalctl", "-u", f"{sname}.service", "-n", "200", "--no-pager"], timeout=20, check=False)
        return {"text": (proc.stdout or proc.stderr or "").strip()[-65536:] or "Chưa có log systemd."}
    if rt == "dockerfile":
        proc = run_root(["docker", "--host", "unix:///var/run/docker.sock", "logs", "--tail", "200", "--timestamps", sname], timeout=20, check=False)
        return {"text": ((proc.stdout or "") + "\n" + (proc.stderr or "")).strip()[-65536:] or "Chưa có log container."}
    if rt == "docker_compose":
        rel_cfg = validate_relative_path(p.get("compose_file") or "compose.yaml", "compose.yaml")
        cfg_path = target_dir / rel_cfg
        proc = run_root(["docker", "--host", "unix:///var/run/docker.sock", "compose", "-f", str(cfg_path), "logs", "--tail", "200", "--no-color"], timeout=20, check=False, cwd=target_dir)
        return {"text": ((proc.stdout or "") + "\n" + (proc.stderr or "")).strip()[-65536:] or "Chưa có log Compose."}
    raise ValueError("Loại runtime không hỗ trợ đọc log.")


def _truncate_log_files(paths: list[str], *, run_user: str = "root", docker_only: bool = False) -> None:
    """Truncate validated log files cleanly to 0 bytes without breaking open descriptors."""
    for raw in dict.fromkeys(p for p in paths if isinstance(p, str) and p.endswith(".log")):
        norm = posixpath.normpath(raw.strip())
        if not norm.startswith("/") or "\x00" in norm:
            continue
        if docker_only and not norm.startswith("/var/lib/docker/containers/"):
            continue
        if not docker_only and "/.pm2/" not in norm:
            continue
        p_obj = Path(norm)
        if p_obj.is_file():
            try:
                with p_obj.open("r+b") as fh:
                    fh.truncate(0)
            except OSError:
                if run_user and run_user != "root":
                    user_env_cmd(run_user, f": > {shlex.quote(norm)}", check=False)


def deploy_logs_clear(p: dict) -> dict:
    rt = p.get("runtime_mode") or "none"
    sname = validate_service_name(p.get("service_name") or "")
    run_user = validate_run_user(p.get("run_user") or p.get("login_user") or "root")
    target_dir = validate_target_dir(p.get("target_dir") or "")

    if rt == "none":
        return {"ok": True, **deploy_logs(p)}
    if rt == "systemd":
        raise ValueError("Systemd dùng journal chung toàn hệ thống nên không hỗ trợ xóa riêng log từng ứng dụng.")
    if rt == "pm2":
        start_cmd = (p.get("start_cmd") or "").strip()
        pm2_map = _scan_pm2_all([run_user])
        pm = _match_pm2_entry(pm2_map, sname, start_cmd, target_dir) if _parse_direct_pm2_tokens(start_cmd) else pm2_map.get(sname)
        flush_refs: list[str] = []
        log_paths: list[str] = []
        if pm:
            flush_refs.extend(str(i) for i in (pm.get("pm_ids") or []) if i is not None)
            log_paths.extend(pm.get("log_paths") or [])
        if not flush_refs:
            flush_refs.append(_pm2_cli_ref(pm, sname, start_cmd, target_dir))
        if sname in pm2_map:
            log_paths.extend(pm2_map[sname].get("log_paths") or [])
        home_dir = pwd.getpwnam(run_user).pw_dir
        for cand_name in dict.fromkeys([sname, *([pm["name"]] if pm and pm.get("name") else [])]):
            for suffix in ("out", "error"):
                log_paths.append(f"{home_dir}/.pm2/logs/{cand_name}-{suffix}.log")
        flush_cmd = " ".join(f"pm2 flush {shlex.quote(ref)} >/dev/null 2>&1 || true;" for ref in dict.fromkeys(flush_refs))
        user_env_cmd(run_user, flush_cmd, timeout=20, check=False)
        _truncate_log_files(log_paths, run_user=run_user, docker_only=False)
        return {"ok": True, **deploy_logs(p)}
    if rt == "dockerfile":
        proc = run_root(["docker", "--host", "unix:///var/run/docker.sock", "inspect", "--format", "{{.LogPath}}", sname], timeout=15, check=False)
        paths = [ln.strip() for ln in (proc.stdout or "").splitlines() if ln.strip()]
        _truncate_log_files(paths, docker_only=True)
        return {"ok": True, **deploy_logs(p)}
    if rt == "docker_compose":
        rel_cfg = validate_relative_path(p.get("compose_file") or "compose.yaml", "compose.yaml")
        cfg_path = target_dir / rel_cfg
        ps_proc = run_root(["docker", "--host", "unix:///var/run/docker.sock", "compose", "-f", str(cfg_path), "ps", "-q"], timeout=20, check=False, cwd=target_dir)
        cids = [ln.strip() for ln in (ps_proc.stdout or "").splitlines() if ln.strip()]
        if cids:
            insp = run_root(["docker", "--host", "unix:///var/run/docker.sock", "inspect", "--format", "{{.LogPath}}", *cids], timeout=20, check=False)
            _truncate_log_files([ln.strip() for ln in (insp.stdout or "").splitlines() if ln.strip()], docker_only=True)
        return {"ok": True, **deploy_logs(p)}
    raise ValueError("Loại runtime không hỗ trợ xóa log.")


def deploy_remove(p: dict) -> dict:
    rt = p.get("runtime_mode") or "none"
    sname = validate_service_name(p.get("service_name") or "")
    run_user = validate_run_user(p.get("run_user") or p.get("login_user") or "root")
    target_dir = validate_target_dir(p.get("target_dir") or "")
    delete_files = bool(p.get("delete_files", False))
    if delete_files and str(target_dir) in SHARED_BASE_DIRS:
        raise ValueError(f"Không cho phép xóa toàn bộ thư mục '{target_dir}' khi gỡ ứng dụng (hãy bỏ chọn 'Xóa luôn thư mục mã nguồn').")

    emit(f"Gỡ tiến trình/service · {sname}…")
    if rt == "pm2":
        start_cmd = (p.get("start_cmd") or "").strip()
        wrap_cleanup = _cleanup_pm2_wrapper_cmd(target_dir, sname)
        del_cmds = wrap_cleanup
        if _parse_direct_pm2_tokens(start_cmd):
            pm2_map = _scan_pm2_all([run_user])
            del_targets = _direct_pm2_delete_targets(pm2_map, sname, start_cmd, target_dir)
            del_cmds = " ".join(f"pm2 delete {shlex.quote(t)} >/dev/null 2>&1 || true;" for t in del_targets) + f" {wrap_cleanup}"
        user_env_cmd(run_user, f"{del_cmds} pm2 save >/dev/null 2>&1 || true", cwd=target_dir if target_dir.is_dir() else None, check=False)
    elif rt == "systemd":
        unit = f"{sname}.service"
        run_root(["systemctl", "disable", "--now", unit], timeout=30, check=False)
        (Path("/etc/systemd/system") / unit).unlink(missing_ok=True)
        run_root(["systemctl", "daemon-reload"], timeout=30, check=False)
    elif rt == "dockerfile":
        run_root(["docker", "--host", "unix:///var/run/docker.sock", "rm", "-f", sname], timeout=60, check=False)
    elif rt == "docker_compose":
        rel_cfg = validate_relative_path(p.get("compose_file") or "compose.yaml", "compose.yaml")
        cfg_path = target_dir / rel_cfg
        if cfg_path.is_file():
            run_root(["docker", "--host", "unix:///var/run/docker.sock", "compose", "-f", str(cfg_path), "down"], timeout=120, check=False, cwd=target_dir)

    if delete_files and target_dir.is_dir():
        emit(f"Đang xóa thư mục {target_dir}…")
        shutil.rmtree(target_dir)

    return {"removed": sname, "deleted_files": delete_files}


_DISCOVER_SKIP_UNITS = {
    "nginx", "docker", "dockerd", "containerd", "mongod", "mongodb", "redis", "redis-server",
    "postgresql", "postgres", "mysql", "mysqld", "mariadb", "mariadbd", "caddy", "haproxy",
    "certbot", "ssh", "sshd", "ufw", "fail2ban", "cron", "rsyslog", "dbus", "snapd",
}
_DISCOVER_SKIP_PROCS = {
    "sshd", "nginx", "systemd", "dockerd", "docker-proxy", "containerd", "containerd-shim",
    "mongod", "postgres", "mysqld", "mariadbd", "redis-server", "caddy", "haproxy",
    "php-fpm", "rpcbind", "avahi-daemon", "cupsd", "chronyd", "ntpd", "dnsmasq", "named",
    "exim4", "postfix", "master", "udevd", "systemd-resolved", "pm2",
}


def _pm2_users_to_scan(login_user: str, existing_apps: list[dict]) -> list[str]:
    users = [login_user, "root", *[a.get("run_user") or "" for a in existing_apps]]
    home_root = Path("/home")
    try:
        if home_root.is_dir():
            for entry in home_root.iterdir():
                if entry.is_dir() and USERNAME_RE.fullmatch(entry.name) and (entry / ".pm2").is_dir():
                    users.append(entry.name)
    except OSError:
        pass
    return list(dict.fromkeys(u for u in users if u))


def _iter_nginx_blocks(text: str, keyword: str) -> list[tuple[str, str]]:
    """Extract (header, body) for `keyword [header] { body }` blocks, ignoring comments and quoted strings."""
    out: list[tuple[str, str]] = []
    pat = re.compile(rf"(?<![A-Za-z0-9_.-]){re.escape(keyword)}\b([^\n{{;]*)\{{")
    pos = 0
    n = len(text)
    while pos < n:
        m = pat.search(text, pos)
        if not m:
            break
        line_start = text.rfind("\n", 0, m.start()) + 1
        if "#" in text[line_start : m.start()]:
            pos = m.end()
            continue
        header = m.group(1).strip()
        start = m.end()
        depth = 1
        i = start
        quote = ""
        while i < n and depth > 0:
            ch = text[i]
            if quote:
                if ch == "\\" and i + 1 < n:
                    i += 2
                    continue
                if ch == quote:
                    quote = ""
            else:
                if ch == "\\" and i + 1 < n:
                    i += 2
                    continue
                if ch == "#":
                    nl = text.find("\n", i)
                    i = n if nl == -1 else nl
                elif ch in ('"', "'"):
                    quote = ch
                elif ch == "{":
                    depth += 1
                elif ch == "}":
                    depth -= 1
            i += 1
        if depth == 0:
            out.append((header, text[start : i - 1]))
            pos = i
        else:
            break
    return out


def _scan_nginx_vhosts() -> tuple[dict[int, list[str]], list[dict]]:
    """Return (port -> [domains], static_or_php_sites) from Nginx (`nginx -T` + /etc/nginx files)."""
    port_domains: dict[int, list[str]] = {}
    static_sites: list[dict] = []
    nginx_root = Path("/etc/nginx")
    if not nginx_root.is_dir():
        return port_domains, static_sites
    files: list[Path] = []
    if (nginx_root / "nginx.conf").is_file():
        files.append(nginx_root / "nginx.conf")
    for sub, pat in (("sites-enabled", "*"), ("conf.d", "*.conf")):
        d = nginx_root / sub
        if d.is_dir():
            files.extend(sorted(p for p in d.glob(pat) if p.is_file()))
    if not files:
        nginx_bin = shutil.which("nginx") or ("/usr/sbin/nginx" if Path("/usr/sbin/nginx").is_file() else "")
        if nginx_bin:
            dump = run_root([nginx_bin, "-T"], timeout=15, check=False)
            for cfg_name in re.findall(r"(?m)^# configuration file (.+):$", dump.stdout or ""):
                files.append(Path(cfg_name.strip()))
    seen_real: set[Path] = set()
    upstreams: dict[str, list[int]] = {}
    raw_texts: list[tuple[Path, str]] = []
    for path in files:
        try:
            real = path.resolve()
            if real in seen_real or real.stat().st_size > 1_000_000:
                continue
            seen_real.add(real)
            text = real.read_text(errors="replace")
            raw_texts.append((real, text))
            for u_name, u_body in _iter_nginx_blocks(text, "upstream"):
                u_ports = [int(p_str) for p_str in re.findall(r"(?m)^\s*server\s+(?!unix:)[^\s;]+:(\d+)\b", u_body) if p_str.isdigit()]
                if u_name and u_ports:
                    upstreams[u_name] = list(dict.fromkeys(u_ports))
        except OSError:
            continue

    for real, text in raw_texts:
        for _, block in _iter_nginx_blocks(text, "server"):
            sm = re.search(r"(?m)^\s*server_name\s+([^;]+);", block)
            if not sm:
                continue
            domains = [d.strip().lower() for d in sm.group(1).split() if d.strip() and d.strip() not in {"_", "localhost"}]
            if not domains:
                continue
            def _extract_proxy_ports(snippet: str) -> list[int]:
                pm_loc = re.search(r"proxy_pass\s+https?://(?:127\.0\.0\.1|localhost|0\.0\.0\.0|\[::1\]):(\d+)", snippet)
                if pm_loc:
                    return [int(pm_loc.group(1))]
                um_loc = re.search(r"proxy_pass\s+https?://([A-Za-z0-9_.-]+)(?:/[^\s;]*)?\s*;", snippet)
                if um_loc and um_loc.group(1) in upstreams:
                    return upstreams[um_loc.group(1)]
                return []

            found_proxy_in_server = False
            for loc_hdr, loc_body in _iter_nginx_blocks(block, "location"):
                loc_ports = _extract_proxy_ports(loc_body)
                if not loc_ports:
                    continue
                found_proxy_in_server = True
                hdr_tokens = [t for t in (loc_hdr or "").split() if t not in {"=", "^~", "~", "~*"}]
                loc_path = hdr_tokens[0] if hdr_tokens else "/"
                clean_sub = ""
                if loc_path.startswith("/") and loc_path != "/" and re.fullmatch(r"/[A-Za-z0-9_./-]+", loc_path):
                    clean_sub = "/" + loc_path.strip("/")
                route_labels = [f"{d}{clean_sub}" for d in domains] if clean_sub else domains
                for pnum in loc_ports:
                    bucket = port_domains.setdefault(pnum, [])
                    for lbl in route_labels:
                        if lbl.lower() not in [b.lower() for b in bucket]:
                            bucket.append(lbl)

            if not found_proxy_in_server:
                matched_ports = _extract_proxy_ports(block)
                if matched_ports:
                    for pnum in matched_ports:
                        bucket = port_domains.setdefault(pnum, [])
                        for d in domains:
                            if d.lower() not in [b.lower() for b in bucket]:
                                bucket.append(d)
                    continue
            else:
                continue
            rm = re.search(r"(?m)^\s*root\s+([^;]+);", block)
            if rm:
                root_dir = posixpath.normpath(rm.group(1).strip().strip("\"'"))
                if root_dir not in {"/var/www/html", "/usr/share/nginx/html"} and not root_dir.startswith("/usr/"):
                    is_php = "fastcgi_pass" in block
                    is_spa = bool(re.search(r"try_files\s+[^;]*?/index\.html", block))
                    static_sites.append({
                        "domain": domains[0],
                        "names": domains[1:],
                        "root": root_dir,
                        "location": "/",
                        "project_type": "php" if is_php else ("spa" if is_spa else "static"),
                        "source": str(real),
                    })
            for loc_hdr, loc_body in _iter_nginx_blocks(block, "location"):
                am = re.search(r"(?m)^\s*alias\s+([^;]+);", loc_body)
                if not am:
                    continue
                alias_dir = posixpath.normpath(am.group(1).strip().strip("\"'"))
                if alias_dir in {"/var/www/html", "/usr/share/nginx/html"} or alias_dir.startswith("/usr/"):
                    continue
                is_php = "fastcgi_pass" in loc_body
                is_spa = bool(re.search(r"try_files\s+[^;]*?/index\.html", loc_body))
                loc_path = loc_hdr.split()[-1] if loc_hdr else "/"
                static_sites.append({
                    "domain": domains[0],
                    "names": domains[1:],
                    "root": alias_dir,
                    "location": loc_path,
                    "project_type": "php" if is_php else ("spa" if is_spa else "static"),
                    "source": str(real),
                })
    return port_domains, static_sites


def _scan_listening_pids() -> list[dict]:
    """Return listening TCP sockets with port and optional pid/process name."""
    rows: list[dict] = []
    if shutil.which("ss"):
        proc = run_root(["ss", "-H", "-ltnp"], timeout=10, check=False)
        for line in (proc.stdout or "").splitlines():
            cols = line.split()
            if len(cols) < 4:
                continue
            raw_port = cols[3].rpartition(":")[2]
            if not raw_port.isdigit():
                continue
            pnum = int(raw_port)
            if not (1 <= pnum <= 65535):
                continue
            pm = re.search(r'\(\("([^"]+)",pid=(\d+)', line)
            rows.append({
                "port": pnum,
                "process": pm.group(1) if pm else "",
                "pid": int(pm.group(2)) if pm else None,
            })
    elif shutil.which("lsof"):
        proc = subprocess.run(["lsof", "-nP", "-iTCP", "-sTCP:LISTEN", "-Fpcn"], capture_output=True, text=True, errors="replace", timeout=10)
        cur_pid: int | None = None
        cur_cmd = ""
        for line in (proc.stdout or "").splitlines():
            if line.startswith("p") and line[1:].isdigit():
                cur_pid = int(line[1:])
                cur_cmd = ""
            elif line.startswith("c"):
                cur_cmd = line[1:].strip()[:48]
            elif line.startswith("n"):
                raw_port = line[1:].rpartition(":")[2]
                if raw_port.isdigit():
                    pnum = int(raw_port)
                    if 1 <= pnum <= 65535:
                        rows.append({"port": pnum, "process": cur_cmd, "pid": cur_pid})
    return rows


def _extract_port_from_text(text: str) -> int | None:
    if not text:
        return None
    for pat in (
        r"(?m)^\s*(?:PORT|APP_PORT|HTTP_PORT|WEB_PORT|SERVER_PORT)\s*=\s*[\"']?(\d{2,5})[\"']?\b",
        r"\b(?:PORT|APP_PORT|HTTP_PORT|WEB_PORT|SERVER_PORT)=(\d{2,5})\b",
        r"--port[=\s]+(\d{2,5})",
        r"(?:^|\s)-p\s+(\d{2,5})\b",
    ):
        m = re.search(pat, text)
        if m and m.group(1).isdigit():
            val = int(m.group(1))
            if 1 <= val <= 65535:
                return val
    cleaned = re.sub(
        r"(?:postgres(?:ql)?|mongodb(?:\+srv)?|mysql|mariadb|redis(?:s)?|amqp(?:s)?|smtp(?:s)?)://[^\s\"']+",
        "",
        text,
        flags=re.I,
    )
    m = re.search(r":(\d{2,5})\b", cleaned)
    if m and m.group(1).isdigit():
        val = int(m.group(1))
        if 1 <= val <= 65535 and val not in {3306, 5432, 6379, 27017, 5672}:
            return val
    return None


def _safe_detect_dir(raw_dir: str) -> dict | None:
    try:
        tdir = validate_target_dir(raw_dir)
    except ValueError:
        return None
    if not tdir.is_dir():
        return None
    try:
        return detect_from_files(tdir)
    except OSError:
        return None


def _scan_docker_standalone_containers() -> list[dict]:
    if not shutil.which("docker"):
        return []
    proc = run_root(["docker", "--host", "unix:///var/run/docker.sock", "ps", "--all", "--format", "{{json .}}"], timeout=15, check=False)
    if proc.returncode != 0 or not (proc.stdout or "").strip():
        return []
    rows = []
    for line in (proc.stdout or "").splitlines():
        try:
            row = json.loads(line)
        except ValueError:
            continue
        labels = row.get("Labels") or ""
        if "com.docker.compose.project=" in labels:
            continue
        cname = (row.get("Names") or "").split(",")[0].strip()
        if not cname or not SERVICE_NAME_RE.fullmatch(cname):
            continue
        ports_str = row.get("Ports") or ""
        pm = re.search(r":(\d+)->\d+/", ports_str)
        host_port = int(pm.group(1)) if pm else None
        state = (row.get("State") or "").lower()
        rows.append({
            "name": cname,
            "image": row.get("Image") or "",
            "state": "running" if state == "running" else ("error" if state in {"dead", "exited"} else "stopped"),
            "status_text": row.get("Status") or state or "unknown",
            "port": host_port,
            "mounts": row.get("Mounts") or "",
        })
    return rows


def _scan_compose_container_map() -> dict[str, dict]:
    if not shutil.which("docker"):
        return {}
    proc = run_root(["docker", "--host", "unix:///var/run/docker.sock", "ps", "--all", "--format", "{{json .}}"], timeout=15, check=False)
    if proc.returncode != 0 or not (proc.stdout or "").strip():
        return {}
    by_project: dict[str, dict] = {}
    for line in (proc.stdout or "").splitlines():
        try:
            row = json.loads(line)
        except ValueError:
            continue
        labels = row.get("Labels") or ""
        proj_m = re.search(r"(?:^|,)com\.docker\.compose\.project=([^,]+)", labels)
        if not proj_m:
            continue
        proj = proj_m.group(1).strip()
        entry = by_project.setdefault(proj, {"containers": [], "ports": []})
        cname = (row.get("Names") or "").split(",")[0].strip()
        if cname:
            entry["containers"].append(cname)
        pm = re.search(r":(\d+)->\d+/", row.get("Ports") or "")
        if pm:
            pnum = int(pm.group(1))
            if pnum not in entry["ports"]:
                entry["ports"].append(pnum)
    return by_project


def _scan_custom_systemd_units(existing_names: set[str], pid_port_map: dict[int, int]) -> tuple[list[dict], set[int]]:
    unit_dir = Path("/etc/systemd/system")
    if not unit_dir.is_dir():
        return [], set()
    units: list[dict] = []
    used_pids: set[int] = set()
    for path in sorted(unit_dir.glob("*.service")):
        if not path.is_file() or path.is_symlink() and str(os.readlink(path)) == "/dev/null":
            continue
        stem = path.stem
        low = stem.lower()
        if stem in existing_names or low.startswith(("zm-app-", "pm2-", "systemd-", "getty@", "snap-")):
            continue
        if any(low == skip or low.startswith(skip + "@") or low.startswith(skip + "-") for skip in _DISCOVER_SKIP_UNITS):
            continue
        try:
            text = path.read_text(errors="replace")
        except OSError:
            continue
        desc_m = re.search(r"(?m)^Description=(.+)$", text)
        user_m = re.search(r"(?m)^User=(.+)$", text)
        wd_m = re.search(r"(?m)^WorkingDirectory=(.+)$", text)
        exec_m = re.search(r"(?m)^ExecStart=(.+)$", text)
        env_lines = re.findall(r"(?m)^Environment=(.+)$", text)
        workdir = wd_m.group(1).strip().strip("\"'") if wd_m else ""
        exec_start = exec_m.group(1).strip() if exec_m else ""
        unit_user = user_m.group(1).strip() if user_m else "root"

        proc = run_root(["systemctl", "show", path.name, "--property=ActiveState,SubState,MainPID", "--value"], timeout=8, check=False)
        lines = (proc.stdout or "").splitlines()
        active = lines[0].strip() if len(lines) > 0 else "inactive"
        sub = lines[1].strip() if len(lines) > 1 else ""
        pid_str = lines[2].strip() if len(lines) > 2 else "0"
        pid = int(pid_str) if pid_str.isdigit() and int(pid_str) > 0 else None
        if pid:
            used_pids.add(pid)

        app_prefixes = ("/home/", "/var/www/", "/opt/", "/srv/", "/root/")
        looks_like_app = (
            workdir.startswith(app_prefixes)
            or any(p in exec_start for p in app_prefixes)
            or (pid is not None and pid in pid_port_map)
        )
        if not looks_like_app:
            continue
        port = (pid_port_map.get(pid) if pid else None) or _extract_port_from_text(" ".join(env_lines) + " " + exec_start)
        units.append({
            "service_name": stem,
            "name": (desc_m.group(1).strip() if desc_m else stem)[:80],
            "run_user": unit_user if USERNAME_RE.fullmatch(unit_user) else "root",
            "target_dir": workdir or "/opt",
            "start_cmd": exec_start,
            "port": port or 3000,
            "state": "running" if active == "active" else ("error" if active == "failed" else "stopped"),
            "detail": f"systemd · {active}" + (f" ({sub})" if sub else "") + (f" · PID {pid}" if pid else ""),
            "pid": pid,
        })
    return units, used_pids


def deploy_discover(p: dict) -> dict:
    """Scan the VPS for manually running apps (PM2, Compose, Docker, Systemd, raw processes, Nginx) not yet tracked."""
    login_user = validate_run_user(p.get("login_user") or "root")
    existing_apps = p.get("existing_apps") or []
    existing_names = {str(a.get("service_name") or "").strip() for a in existing_apps if a.get("service_name")}
    existing_dirs = {posixpath.normpath(str(a.get("target_dir") or "")) for a in existing_apps if a.get("target_dir")}
    for a in existing_apps:
        tdir_s = str(a.get("target_dir") or "").strip()
        out_s = str(a.get("output_dir") or ".").strip() or "."
        if tdir_s and out_s != ".":
            existing_dirs.add(posixpath.normpath(posixpath.join(tdir_s, out_s)))
    existing_compose = {
        posixpath.normpath(str(Path(a.get("target_dir") or "/") / (a.get("compose_file") or "compose.yaml")))
        for a in existing_apps
        if a.get("runtime_mode") == "docker_compose" and a.get("target_dir")
    }
    existing_domains = {str(a.get("nginx_domain") or "").strip().lower() for a in existing_apps if a.get("nginx_domain")}
    existing_dir_ports = {
        (posixpath.normpath(str(a.get("target_dir") or "")), int(a.get("port") or 0))
        for a in existing_apps
        if a.get("target_dir") and int(a.get("port") or 0) > 0
    }

    port_domains, static_sites = _scan_nginx_vhosts()
    listen_rows = _scan_listening_pids()
    pid_ports_map = _build_pid_ports_map(listen_rows)
    pid_port_map: dict[int, int] = {
        pid_k: (_select_primary_port(p_list, port_domains=port_domains) or p_list[0])
        for pid_k, p_list in pid_ports_map.items()
        if p_list
    }

    discovered: list[dict] = []
    known_pids: set[int] = set()
    claimed_dirs: set[str] = set(existing_dirs)
    claimed_ports: set[int] = set()

    def attach_domain(item: dict) -> None:
        port = item.get("port")
        if port and port in port_domains and not item.get("nginx_domain"):
            doms = port_domains[port]
            item["nginx_domain"] = doms[0]
            item["nginx_names"] = doms[1:]

    # 1. PM2 processes across users
    pm2_map = _scan_pm2_all(_pm2_users_to_scan(login_user, existing_apps))
    matched_pm2_names: set[str] = set()
    for a in existing_apps:
        if a.get("runtime_mode") == "pm2":
            m_entry = _match_pm2_entry(
                pm2_map,
                a.get("service_name") or "",
                a.get("start_cmd") or "",
                Path(a.get("target_dir") or "/"),
            )
            if m_entry and m_entry.get("name"):
                matched_pm2_names.add(m_entry["name"])
    for pm_name, pm in pm2_map.items():
        pid = pm.get("pid")
        if pid:
            known_pids.add(int(pid))
        desc_ports = _find_descendant_ports(int(pid) if pid else None, pid_ports_map)
        cwd = pm.get("cwd") or ""
        if not cwd and pm.get("exec_path"):
            cwd = posixpath.dirname(pm["exec_path"])
        norm_cwd = posixpath.normpath(cwd) if cwd.startswith("/") else ""
        if pm_name in existing_names or pm_name in matched_pm2_names:
            claimed_ports.update(desc_ports)
            continue
        if not SERVICE_NAME_RE.fullmatch(pm_name):
            continue
        target_dir = norm_cwd if norm_cwd and norm_cwd not in PROTECTED_EXACT else "/opt"
        sug = _safe_detect_dir(target_dir) or {}
        desc_port = _select_primary_port(desc_ports, port_domains=port_domains, name_hint=pm_name) or pm.get("pm_port")
        if desc_port and norm_cwd and any((norm_cwd, int(dp)) in existing_dir_ports for dp in (desc_ports or [int(desc_port)])):
            claimed_ports.update(desc_ports)
            continue
        port = desc_port or (0 if pm.get("status") == "online" else (sug.get("port") or 0))
        if desc_ports:
            claimed_ports.update(desc_ports)
        elif desc_port:
            claimed_ports.add(int(desc_port))
        if target_dir != "/opt":
            claimed_dirs.add(target_dir)
        start_cmd_sug = _infer_pm2_start_cmd(Path(target_dir), sug)
        item = {
            "discovery_id": f"pm2:{pm_name}",
            "discovery_source": "pm2",
            "name": pm_name[:80],
            "service_name": pm_name,
            "target_dir": target_dir,
            "source_type": "existing",
            "project_type": sug.get("project_type") or "node_ssr",
            "package_manager": sug.get("package_manager") or "npm",
            "runtime_mode": "pm2",
            "install_cmd": sug.get("install_cmd") or "",
            "build_cmd": sug.get("build_cmd") or "",
            "start_cmd": start_cmd_sug,
            "output_dir": sug.get("output_dir") or ".",
            "port": int(port),
            "run_user": pm.get("user") or login_user,
            "nginx_domain": "",
            "nginx_names": [],
            "live": {
                "state": "running" if pm.get("status") == "online" else ("stopped" if pm.get("status") == "stopped" else "error"),
                "detail": f"PM2 ({pm_name}) · {pm.get('status')} (restarts: {pm.get('restarts', 0)})",
                "port_listening": bool(pid and pid in pid_port_map),
            },
        }
        if desc_port:
            attach_domain(item)
        discovered.append(item)

    # 2. Docker Compose projects
    compose_projects = _scan_compose_projects()
    compose_containers = _scan_compose_container_map() if compose_projects else {}
    for cfg_path, cp in compose_projects.items():
        norm_cfg = posixpath.normpath(cfg_path)
        if norm_cfg in existing_compose:
            continue
        tdir = posixpath.dirname(norm_cfg)
        cfile = posixpath.basename(norm_cfg)
        proj_name = (cp.get("name") or posixpath.basename(tdir) or "compose-app")[:80]
        sname = re.sub(r"[^a-zA-Z0-9_.@-]+", "-", proj_name).strip("-")[:60] or "compose-app"
        if sname in existing_names:
            continue
        low_st = (cp.get("status") or "").lower()
        claimed_dirs.add(tdir)
        cinfo = compose_containers.get(cp.get("name") or "") or compose_containers.get(proj_name) or {}
        cnames = cinfo.get("containers") or []
        cports = cinfo.get("ports") or []
        real_port = cports[0] if cports else 3000
        if cports:
            claimed_ports.update(cports)
        detail = f"Compose · {cp.get('status') or 'unknown'}" + (f" · {', '.join(cnames)}" if cnames else "")
        item = {
            "discovery_id": f"compose:{norm_cfg}",
            "discovery_source": "docker_compose",
            "name": proj_name,
            "service_name": sname,
            "target_dir": tdir,
            "compose_file": cfile,
            "source_type": "existing",
            "project_type": "docker_compose",
            "package_manager": "none",
            "runtime_mode": "docker_compose",
            "install_cmd": "",
            "build_cmd": "",
            "start_cmd": "",
            "output_dir": ".",
            "port": int(real_port),
            "run_user": "root",
            "nginx_domain": "",
            "nginx_names": [],
            "live": {
                "state": "running" if "running" in low_st or "up" in low_st else "stopped",
                "detail": detail,
                "port_listening": bool(cports),
            },
        }
        if cports:
            attach_domain(item)
        discovered.append(item)

    # 3. Standalone Docker containers
    for dc in _scan_docker_standalone_containers():
        cname = dc["name"]
        if cname in existing_names:
            continue
        port = dc.get("port") or 3000
        if dc.get("port"):
            claimed_ports.add(int(dc["port"]))
        item = {
            "discovery_id": f"docker:{cname}",
            "discovery_source": "docker",
            "name": cname[:80],
            "service_name": cname,
            "target_dir": "/opt",
            "source_type": "existing",
            "project_type": "dockerfile",
            "package_manager": "none",
            "runtime_mode": "dockerfile",
            "install_cmd": "",
            "build_cmd": "",
            "start_cmd": "",
            "output_dir": ".",
            "port": int(port),
            "run_user": "root",
            "nginx_domain": "",
            "nginx_names": [],
            "live": {
                "state": dc["state"],
                "detail": f"Docker ({dc['image']}) · {dc['status_text']}",
                "port_listening": bool(dc.get("port")),
            },
        }
        if dc.get("port"):
            attach_domain(item)
        discovered.append(item)

    # 4. Custom Systemd services
    systemd_units, sys_pids = _scan_custom_systemd_units(existing_names, pid_port_map)
    known_pids.update(sys_pids)
    for su in systemd_units:
        tdir = posixpath.normpath(su["target_dir"])
        if tdir != "/opt" and tdir in existing_dirs:
            continue
        sug = _safe_detect_dir(tdir) or {}
        if tdir != "/opt":
            claimed_dirs.add(tdir)
        if su.get("pid") and su["pid"] in pid_port_map:
            claimed_ports.add(pid_port_map[su["pid"]])
        item = {
            "discovery_id": f"systemd:{su['service_name']}",
            "discovery_source": "systemd",
            "name": su["name"],
            "service_name": su["service_name"],
            "target_dir": tdir,
            "source_type": "existing",
            "project_type": sug.get("project_type") or "custom",
            "package_manager": sug.get("package_manager") or "none",
            "runtime_mode": "systemd",
            "install_cmd": sug.get("install_cmd") or "",
            "build_cmd": sug.get("build_cmd") or "",
            "start_cmd": su["start_cmd"],
            "output_dir": sug.get("output_dir") or ".",
            "port": int(su["port"]),
            "run_user": su["run_user"],
            "nginx_domain": "",
            "nginx_names": [],
            "live": {
                "state": su["state"],
                "detail": su["detail"],
                "port_listening": bool(su.get("pid") and su["pid"] in pid_port_map),
            },
        }
        attach_domain(item)
        discovered.append(item)

    # 5. Raw manual listening processes (started via terminal / nohup / screen / tmux)
    seen_proc_pids: set[int] = set()
    for lr in listen_rows:
        pid = lr.get("pid")
        port = lr["port"]
        proc_name = (lr.get("process") or "").lower()
        if not pid or pid in known_pids or pid in seen_proc_pids or port in claimed_ports:
            continue
        if any(proc_name == s or proc_name.startswith(s) for s in _DISCOVER_SKIP_PROCS):
            continue
        seen_proc_pids.add(pid)
        try:
            cgroup = Path(f"/proc/{pid}/cgroup").read_text(errors="replace") if Path(f"/proc/{pid}/cgroup").is_file() else ""
            if "docker" in cgroup or "containerd" in cgroup:
                continue
            cwd = os.readlink(f"/proc/{pid}/cwd")
            raw_cmd = Path(f"/proc/{pid}/cmdline").read_bytes()
            cmdline = " ".join(part.decode("utf-8", errors="replace") for part in raw_cmd.split(b"\x00") if part).strip()
            uid = os.stat(f"/proc/{pid}").st_uid
            proc_user = pwd.getpwuid(uid).pw_name
        except (OSError, KeyError):
            continue
        norm_cwd = posixpath.normpath(cwd)
        if not norm_cwd.startswith("/") or norm_cwd in PROTECTED_EXACT or any(norm_cwd.startswith(px) for px in PROTECTED_PREFIXES):
            continue
        if norm_cwd in claimed_dirs:
            continue
        claimed_dirs.add(norm_cwd)
        claimed_ports.add(port)
        sug = _safe_detect_dir(norm_cwd) or {}
        app_name = posixpath.basename(norm_cwd) or proc_name or f"app-{port}"
        item = {
            "discovery_id": f"process:{pid}:{port}",
            "discovery_source": "process",
            "manual_pid": pid,
            "name": app_name[:80],
            "service_name": "",
            "target_dir": norm_cwd,
            "source_type": "existing",
            "project_type": sug.get("project_type") or "custom",
            "package_manager": sug.get("package_manager") or "none",
            "runtime_mode": "pm2",
            "install_cmd": sug.get("install_cmd") or "",
            "build_cmd": sug.get("build_cmd") or "",
            "start_cmd": cmdline[:1000],
            "output_dir": sug.get("output_dir") or ".",
            "port": int(port),
            "run_user": proc_user if USERNAME_RE.fullmatch(proc_user) else login_user,
            "nginx_domain": "",
            "nginx_names": [],
            "live": {
                "state": "running",
                "detail": f"Chạy thủ công ({lr.get('process') or 'process'}) · PID {pid} · Port :{port}",
                "port_listening": True,
            },
        }
        attach_domain(item)
        discovered.append(item)

    # 6. Unmanaged Nginx static / SPA / PHP sites (including location alias sub-apps)
    for site in static_sites:
        norm_root = posixpath.normpath(site["root"])
        if norm_root in claimed_dirs:
            continue
        if norm_root in PROTECTED_EXACT or any(norm_root.startswith(px) for px in PROTECTED_PREFIXES):
            continue
        proj_dir, out_dir = _resolve_static_project_root(norm_root)
        if proj_dir in claimed_dirs:
            continue
        claimed_dirs.add(norm_root)
        claimed_dirs.add(proj_dir)
        sug = _safe_detect_dir(proj_dir) or {} if proj_dir != norm_root else {}
        loc = (site.get("location") or "/").strip()
        base_leaf = posixpath.basename(norm_root)
        proj_label = posixpath.basename(posixpath.dirname(norm_root)) if base_leaf in _BUILD_OUT_LEAVES else base_leaf
        proj_label = proj_label or site["domain"]
        app_title = f"{proj_label} ({loc})" if loc and loc != "/" else proj_label
        discovered.append({
            "discovery_id": f"nginx:{site['domain']}:{norm_root}",
            "discovery_source": "nginx",
            "name": app_title[:80],
            "service_name": "",
            "target_dir": proj_dir,
            "source_type": "existing",
            "project_type": site["project_type"],
            "package_manager": sug.get("package_manager") or ("composer" if site["project_type"] == "php" else "none"),
            "runtime_mode": "none",
            "install_cmd": sug.get("install_cmd") or "",
            "build_cmd": sug.get("build_cmd") or "",
            "start_cmd": "",
            "output_dir": out_dir,
            "port": 80,
            "run_user": login_user,
            "nginx_domain": site["domain"],
            "nginx_names": site["names"],
            "live": {
                "state": "ready" if Path(norm_root).is_dir() else "missing",
                "detail": f"Nginx ({site['project_type'].upper()} · {loc}) · {norm_root}",
                "port_listening": False,
            },
        })

    for item in discovered:
        tdir_str = item.get("target_dir") or ""
        if tdir_str and tdir_str != "/opt":
            try:
                tdir_path = validate_target_dir(tdir_str)
            except ValueError:
                continue
            if tdir_path.is_dir():
                git_meta = _probe_git_dir(tdir_path, item.get("run_user") or login_user)
                if git_meta.get("git_remote"):
                    item["git_url"] = git_meta["git_remote"]
                if git_meta.get("git_branch"):
                    item["git_branch"] = git_meta["git_branch"]
                if git_meta.get("git_commit"):
                    item["last_commit"] = git_meta["git_commit"]
                    item["live"]["git_commit"] = git_meta["git_commit"]

    return {"discovered": discovered, "used_ports": probe_used_ports()}


def execute(action: str, p: dict):
    if action == "deploy-inspect":
        return inspect_path(p)
    if action == "deploy-discover":
        return deploy_discover(p)
    if action == "deploy-run":
        return deploy_run(p)
    if action == "deploy-verify-restart":
        return check_manager_restart(p)
    if action == "deploy-runtime":
        return deploy_runtime(p)
    if action == "deploy-detach":
        return deploy_detach(p)
    if action == "deploy-status":
        return deploy_status(p)
    if action == "deploy-control":
        return deploy_control(p)
    if action == "deploy-logs":
        return deploy_logs(p)
    if action == "deploy-logs-clear":
        return deploy_logs_clear(p)
    if action == "deploy-remove":
        return deploy_remove(p)
    raise ValueError("Thao tác Deploy không hợp lệ.")


def serve(request: dict) -> None:
    try:
        print(json.dumps({"result": execute(request["action"], request["params"])}), flush=True)
    except Exception as exc:
        print(json.dumps({"error": str(exc)}), flush=True)
        sys.exit(1)


if __name__ == "__main__":
    serve(json.load(sys.stdin))
