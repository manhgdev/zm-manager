"""Shared helpers for normalizing, redacting, and orchestrating Deploy & Web Apps."""
from __future__ import annotations

import posixpath
import re
from typing import Iterable
from uuid import uuid4

from . import deploy_worker

DOMAIN_RE = re.compile(r"(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]{0,61}[a-z0-9]")
SUBPATH_RE = re.compile(r"/[A-Za-z0-9_./-]{1,120}")


def split_nginx_domain_target(raw: str) -> tuple[str, str]:
    """Parse 'example.com' or 'example.com/subpath' (or full http(s):// URL) into (host, '/subpath' or '')."""
    val = (raw or "").strip()
    if not val:
        return "", ""
    val = re.sub(r"^https?://", "", val, flags=re.I)
    val = val.split("?", 1)[0].split("#", 1)[0].strip()
    if "/" in val:
        host_part, path_part = val.split("/", 1)
    else:
        host_part, path_part = val, ""
    host = host_part.strip().lower()
    if not DOMAIN_RE.fullmatch(host):
        raise ValueError("Tên miền Nginx không hợp lệ.")
    clean_tail = path_part.strip("/")
    if not clean_tail:
        return host, ""
    subpath = "/" + clean_tail
    if not SUBPATH_RE.fullmatch(subpath) or ".." in subpath.split("/") or "//" in subpath:
        raise ValueError("Đường dẫn subpath Nginx không hợp lệ (chỉ dùng chữ, số, /, _, -, .).")
    return host, subpath


def count_env_vars(env_content: str) -> int:
    count = 0
    for raw in (env_content or "").splitlines():
        line = raw.strip()
        if line and not line.startswith("#") and "=" in line:
            count += 1
    return count


def make_service_name(name: str, app_id: str) -> str:
    slug = re.sub(r"[^a-z0-9-]+", "-", (name or "app").lower()).strip("-")[:32] or "app"
    suffix = re.sub(r"[^a-z0-9]+", "", (app_id or "").lower())[:6] or uuid4().hex[:6]
    candidate = f"zm-app-{slug}-{suffix}"
    return candidate[:60]


def public_app_record(record: dict) -> dict:
    """Strip secrets (`git_token`, `env_content`) before returning an app record to the UI."""
    out = {k: v for k, v in record.items() if k not in {"git_token", "env_content"}}
    out["has_git_token"] = bool(record.get("git_token"))
    out["env_count"] = count_env_vars(record.get("env_content") or "")
    return out


def required_catalog_packages(app_cfg: dict, catalog_keys: Iterable[str]) -> list[str]:
    """Compute Software Center catalog package IDs needed for an app deployment."""
    available = set(catalog_keys)
    needed: list[str] = []

    def add(pkg_id: str) -> None:
        if pkg_id in available and pkg_id not in needed:
            needed.append(pkg_id)

    if app_cfg.get("source_type") == "git":
        add("git")
    elif app_cfg.get("source_type") == "upload" and str(app_cfg.get("upload_id") or "").lower().endswith(".zip"):
        add("unzip")

    pm = app_cfg.get("package_manager") or "none"
    pm_map = {
        "npm": ["node-lts"],
        "yarn": ["yarn"],
        "pnpm": ["pnpm"],
        "bun": ["bun"],
        "pip": ["python-env"],
        "composer": ["composer"],
        "go": ["golang-go"],
        "cargo": ["rust"],
        "deno": ["deno"],
        "maven": ["maven"],
        "gradle": ["gradle"],
        "dotnet": ["dotnet-sdk"],
        "bundler": ["bundler"],
    }
    for pkg in pm_map.get(pm, []):
        add(pkg)

    if app_cfg.get("project_type") == "php":
        add("php-fpm")
        if pm == "composer":
            add("composer")

    rt = app_cfg.get("runtime_mode") or "none"
    if rt == "pm2":
        add("pm2")
        add("pm2-startup")
    elif rt in {"dockerfile", "docker_compose"}:
        add("docker-engine")
        add("docker-service")
        add("docker-compose")

    if (app_cfg.get("nginx_domain") or "").strip():
        add("nginx")
        add("nginx-service")

    return needed


def infer_repo_name(git_url: str) -> str:
    """Extract clean project name from HTTPS/SSH/SCP Git URLs (e.g. git@github.com:user/api_express.git -> api_express)."""
    raw = (git_url or "").strip().rstrip("/")
    if not raw:
        return ""
    if "://" in raw:
        rest = raw.split("://", 1)[1]
        if "/" not in rest:
            return ""
        authority, path_part = rest.split("/", 1)
        host = authority.split("@")[-1].split(":")[0].lower()
    elif ":" in raw:
        left, path_part = raw.split(":", 1)
        host = left.split("@")[-1].lower()
    else:
        return ""
    parts = [seg for seg in path_part.split("/") if seg]
    if not parts:
        return ""
    last = parts[-1]
    if host in {"github.com", "gitlab.com", "bitbucket.org"} and len(parts) < 2 and not last.lower().endswith(".git"):
        return ""
    stem = re.sub(r"\.git$", "", last, flags=re.I)
    return re.sub(r"[^a-zA-Z0-9._-]+", "-", stem).strip("-")[:80]


def infer_project_name(body_dict: dict) -> str:
    """Resolve app name from explicit input or fall back to Git repo, upload archive, or target directory."""
    explicit = (body_dict.get("name") or "").strip()
    if explicit:
        return explicit[:80]
    src = body_dict.get("source_type") or "git"
    if src == "git":
        inferred = infer_repo_name(body_dict.get("git_url") or "")
        if inferred:
            return inferred
    elif src == "upload":
        uid = (body_dict.get("upload_id") or "").strip()
        for suf in (".tar.gz", ".tgz", ".tar", ".zip"):
            if uid.lower().endswith(suf):
                uid = uid[: len(uid) - len(suf)]
                break
        stem = re.sub(r"-[0-9a-f]{8}$", "", uid, flags=re.I)
        clean = re.sub(r"[^a-zA-Z0-9._-]+", "-", stem).strip("-")[:80]
        if clean:
            return clean
    leaf = posixpath.basename((body_dict.get("target_dir") or "").strip().rstrip("/"))
    clean_leaf = re.sub(r"[^a-zA-Z0-9._-]+", "-", leaf).strip("-")[:80]
    if clean_leaf:
        return clean_leaf
    raise ValueError("Hãy nhập Tên dự án hoặc URL Git / thư mục đích để tự đặt tên.")


CONTAINER_BASE_DIRS = {"/home", "/var/www", "/opt", "/srv"}


def resolve_target_dir(target_dir: str, app_name: str, source_type: str, existing: dict | None = None) -> str:
    """Expand shared base container dirs (/home, /var/www, /opt, /srv) into <base>/<slug> unless already successfully deployed."""
    clean = str(deploy_worker.validate_target_dir(target_dir or ""))
    has_live_deploy = bool((existing or {}).get("last_commit")) or (existing or {}).get("last_status") == "succeeded"
    if not has_live_deploy and source_type in {"git", "upload"} and clean in CONTAINER_BASE_DIRS:
        sub = re.sub(r"[^a-z0-9_-]+", "-", (app_name or "").lower()).strip("-") or "my-web-app"
        return posixpath.join(clean, sub)
    return clean


def normalize_app_fields(body_dict: dict, existing: dict | None, app_id: str, machine: dict) -> dict:
    """Validate and merge incoming DeployAppBody values with an existing app record."""
    source_type = body_dict.get("source_type") or "git"
    app_name = infer_project_name(body_dict)
    target_dir = resolve_target_dir(body_dict.get("target_dir") or "", app_name, source_type, existing)
    if source_type == "git":
        deploy_worker.validate_git_url(body_dict.get("git_url") or "")
        deploy_worker.validate_branch(body_dict.get("git_branch") or "")
    elif source_type == "upload" and not body_dict.get("upload_id"):
        if not existing:
            raise ValueError("Hãy tải lên tệp nén hoặc thư mục mã nguồn trước khi deploy.")

    raw_domain_input = (body_dict.get("nginx_domain") or "").strip()
    host_domain, subpath = split_nginx_domain_target(raw_domain_input) if raw_domain_input else ("", "")
    raw_domain = f"{host_domain}{subpath}" if host_domain else ""
    extra_names = []
    for item in body_dict.get("nginx_names") or []:
        clean = str(item or "").strip().lower()
        if not clean:
            continue
        if not DOMAIN_RE.fullmatch(clean.removeprefix("*.")):
            raise ValueError(f"Domain phụ không hợp lệ: {clean}")
        if clean != host_domain and clean not in extra_names:
            extra_names.append(clean)

    run_user = (body_dict.get("run_user") or "").strip()
    if run_user and not deploy_worker.USERNAME_RE.fullmatch(run_user):
        raise ValueError("Tên tài khoản Linux không hợp lệ.")

    output_dir = deploy_worker.validate_relative_path(body_dict.get("output_dir") or ".", ".")
    dockerfile_path = deploy_worker.validate_relative_path(body_dict.get("dockerfile_path") or "Dockerfile", "Dockerfile")
    compose_file = deploy_worker.validate_relative_path(body_dict.get("compose_file") or "compose.yaml", "compose.yaml")

    git_token = body_dict.get("git_token")
    if git_token is None:
        git_token = (existing or {}).get("git_token", "")

    env_content = body_dict.get("env_content")
    if env_content is None:
        env_content = (existing or {}).get("env_content", "")

    explicit_sname = (body_dict.get("service_name") or "").strip()
    service_name = explicit_sname or ((existing or {}).get("service_name") or "")
    if not deploy_worker.SERVICE_NAME_RE.fullmatch(service_name):
        service_name = make_service_name(app_name, app_id)

    preserve = []
    for item in body_dict.get("preserve_paths") or [".env"]:
        rel = deploy_worker.validate_relative_path(str(item), "")
        if rel and rel != "." and rel not in preserve:
            preserve.append(rel)
    if ".env" not in preserve:
        preserve.insert(0, ".env")

    volumes = []
    for v_raw in body_dict.get("volumes") or []:
        spec = str(v_raw or "").strip()
        if ":" not in spec:
            continue
        hpart, cpart = spec.split(":", 1)
        hpart, cpart = hpart.strip(), cpart.strip()
        if not hpart or not cpart.startswith("/"):
            continue
        volumes.append(f"{hpart}:{cpart}")
        if not hpart.startswith("/"):
            rel_v = deploy_worker.validate_relative_path(hpart, "")
            if rel_v and rel_v != "." and rel_v not in preserve:
                preserve.append(rel_v)

    linked_dbs = [str(d).strip() for d in (body_dict.get("linked_dbs") or []) if str(d).strip()][:10]
    migrate_cmd = (body_dict.get("migrate_cmd") or "").strip()[:1000]

    return {
        "id": app_id,
        "machine_id": machine["id"],
        "name": app_name,
        "service_name": service_name,
        "target_dir": target_dir,
        "source_type": source_type,
        "git_url": (body_dict.get("git_url") or "").strip(),
        "git_branch": (body_dict.get("git_branch") or "").strip(),
        "git_username": (body_dict.get("git_username") or "").strip(),
        "git_token": git_token,
        "shallow": bool(body_dict.get("shallow", True)),
        "clean_git": bool(body_dict.get("clean_git", True)),
        "upload_id": (body_dict.get("upload_id") or "").strip(),
        "strip_root": bool(body_dict.get("strip_root", True)),
        "clean_target": False if (source_type == "git" or target_dir in deploy_worker.SHARED_BASE_DIRS) else bool(body_dict.get("clean_target", False)),
        "project_type": body_dict.get("project_type") or "node_ssr",
        "package_manager": body_dict.get("package_manager") or "npm",
        "runtime_mode": body_dict.get("runtime_mode") or "pm2",
        "install_cmd": (body_dict.get("install_cmd") or "").strip(),
        "build_cmd": (body_dict.get("build_cmd") or "").strip(),
        "start_cmd": (body_dict.get("start_cmd") or "").strip(),
        "output_dir": output_dir,
        "dockerfile_path": dockerfile_path,
        "compose_file": compose_file,
        "docker_pull": bool(body_dict.get("docker_pull", False)),
        "volumes": volumes,
        "migrate_cmd": migrate_cmd,
        "linked_dbs": linked_dbs,
        "healthcheck_path": (body_dict.get("healthcheck_path") or "").strip()[:256],
        "port": int(body_dict["port"]) if body_dict.get("port") is not None and str(body_dict.get("port")).strip() != "" else 3000,
        "container_port": int(body_dict["container_port"]) if body_dict.get("container_port") is not None and str(body_dict.get("container_port")).strip() != "" else (int(body_dict["port"]) if body_dict.get("port") is not None and str(body_dict.get("port")).strip() != "" else 3000),
        "public_port": bool(body_dict.get("public_port", False)),
        "run_user": run_user,
        "env_content": env_content,
        "preserve_paths": preserve,
        "auto_install_tools": bool(body_dict.get("auto_install_tools", True)),
        "nginx_domain": raw_domain,
        "nginx_names": extra_names,
        "open_firewall": bool(body_dict.get("open_firewall", True)),
        "managed_origin": str(body_dict.get("managed_origin") or (existing or {}).get("managed_origin") or "deployed"),
        "discovery_source": str(body_dict.get("discovery_source") or (existing or {}).get("discovery_source") or ""),
        "last_deploy_at": (existing or {}).get("last_deploy_at", ""),
        "last_commit": (existing or {}).get("last_commit", ""),
        "last_commit_message": (existing or {}).get("last_commit_message", ""),
        "last_status": (existing or {}).get("last_status", ""),
        "last_job_id": (existing or {}).get("last_job_id", ""),
    }


def build_nginx_site_spec(app_cfg: dict, deploy_result: dict, php_sockets: list[str] | None = None) -> dict:
    """Build a website spec compatible with worker.create_websites for a deployed app."""
    raw_target = (app_cfg.get("nginx_domain") or "").strip()
    domain, subpath = split_nginx_domain_target(raw_target) if raw_target else ("", "")
    location = subpath or "/"
    names = list(app_cfg.get("nginx_names") or [])
    ptype = app_cfg.get("project_type") or "node_ssr"
    rt = app_cfg.get("runtime_mode") or "none"
    target_dir = deploy_result.get("target_dir") or app_cfg.get("target_dir") or "/var/www/html"
    rel_out = (app_cfg.get("output_dir") or ".").strip() or "."
    serve_dir = target_dir if rel_out == "." else posixpath.join(target_dir, rel_out)

    if rt == "none" and ptype in {"static", "spa", "php"}:
        if ptype == "php":
            sock = (php_sockets or ["/run/php/php-fpm.sock"])[0]
            return {
                "domain": domain,
                "names": names,
                "location": location,
                "kind": "PHP",
                "backend": f"unix:{sock}",
                "directory": serve_dir,
                "port": 80,
                "gzip": True,
                "save_dir": "sites-available",
            }
        return {
            "domain": domain,
            "names": names,
            "location": location,
            "kind": "spa" if ptype == "spa" else "static",
            "directory": serve_dir,
            "port": 80,
            "gzip": True,
            "save_dir": "sites-available",
        }

    port = int(app_cfg.get("port") or 3000)
    return {
        "domain": domain,
        "names": names,
        "location": location,
        "kind": "proxy",
        "backend": f"127.0.0.1:{port}",
        "port": port,
        "gzip": True,
        "save_dir": "sites-available",
    }
