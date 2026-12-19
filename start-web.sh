#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")"
# Check before importing the app: starting a second worker also runs job recovery.
probe_python=.venv/bin/python
[[ -x "$probe_python" ]] || probe_python=python3
if "$probe_python" - <<'PYTHON'
import http.client
import json
import socket
import sys

try:
    sock = socket.create_connection(("127.0.0.1", 8765), timeout=2)
except ConnectionRefusedError:
    sys.exit(1)
with sock:
    conn = http.client.HTTPConnection("127.0.0.1", 8765, timeout=3)
    conn.sock = sock
    try:
        conn.request("GET", "/api/auth/status", headers={"X-MongoDB-Manager": "1"})
        response = conn.getresponse()
        status = json.loads(response.read(8192))
        if response.status == 200 and isinstance(status, dict) and {"enabled", "authenticated", "csrf", "public_url"} <= status.keys():
            conn.request("GET", "/vps/")
            vps = conn.getresponse()
            if vps.status != 200 or b"ZM VPS Manager" not in vps.read(16384):
                print("Cổng 8765 đang chạy bản Manager cũ. Chờ tác vụ hoàn tất rồi khởi động lại service.", file=sys.stderr)
                sys.exit(3)
            print("Manager đang chạy: http://localhost:8765/ (hoặc http://127.0.0.1:8765/) và http://localhost:8765/vps/")
            sys.exit(0)
    except (OSError, ValueError, http.client.HTTPException):
        pass
    sys.exit(2)
PYTHON
then
    exit 0
else
    probe_status=$?
    if [[ $probe_status == 3 ]]; then exit 3; fi
    if [[ $probe_status != 1 ]]; then
        echo 'Cổng 8765 đang được sử dụng nhưng chưa xác nhận được MongoDB Manager.' >&2
        exit 1
    fi
fi
run_privileged() {
    if [[ "$(id -u)" -eq 0 ]]; then
        "$@"
    elif command -v sudo >/dev/null 2>&1 && sudo -n true >/dev/null 2>&1; then
        sudo "$@"
    else
        return 1
    fi
}

ensure_system_python_venv() {
    if ! command -v python3 >/dev/null 2>&1 || ! python3 -c 'import sys; sys.exit(sys.version_info < (3, 10))' >/dev/null 2>&1; then
        echo 'Đang cài đặt Python 3 (3.10+)...'
        if command -v apt-get >/dev/null 2>&1; then
            run_privileged apt-get update -qq &&
                run_privileged env DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends python3 python3-venv python3-pip || true
        elif command -v dnf >/dev/null 2>&1; then
            run_privileged dnf install -y python3 python3-pip || true
        elif command -v yum >/dev/null 2>&1; then
            run_privileged yum install -y python3 python3-pip || true
        fi
    fi

    if ! command -v python3 >/dev/null 2>&1 || ! python3 -c 'import sys; sys.exit(sys.version_info < (3, 10))' >/dev/null 2>&1; then
        echo 'Cần Python 3.10 trở lên để tạo môi trường MongoDB Manager.' >&2
        exit 1
    fi

    if ! python3 -c 'import venv, ensurepip' >/dev/null 2>&1; then
        local py_ver
        py_ver="$(python3 -c 'import sys; print(f"{sys.version_info.major}.{sys.version_info.minor}")')"
        echo "Đang cài đặt gói venv/ensurepip cho Python ${py_ver}..."
        if command -v apt-get >/dev/null 2>&1; then
            run_privileged apt-get update -qq && (
                run_privileged env DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends "python${py_ver}-venv" python3-venv python3-pip ||
                    run_privileged env DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends python3-venv python3-pip
            ) || true
        elif command -v dnf >/dev/null 2>&1; then
            run_privileged dnf install -y python3 python3-pip || true
        elif command -v yum >/dev/null 2>&1; then
            run_privileged yum install -y python3 python3-pip || true
        fi
    fi

    if ! python3 -c 'import venv, ensurepip' >/dev/null 2>&1; then
        local py_ver
        py_ver="$(python3 -c 'import sys; print(f"{sys.version_info.major}.{sys.version_info.minor}")')"
        echo "Thiếu venv/ensurepip cho Python ${py_ver}. Trên Debian/Ubuntu hãy chạy: apt install -y python${py_ver}-venv" >&2
        exit 1
    fi
}

if [[ -d .venv ]]; then
    if [[ ! -x .venv/bin/python ]] ||
        ! .venv/bin/python -c 'import sys; sys.exit(sys.version_info < (3, 10))' >/dev/null 2>&1 ||
        { ! .venv/bin/python -m pip --version >/dev/null 2>&1 && ! .venv/bin/python -c 'import ensurepip' >/dev/null 2>&1; }; then
        echo 'Phát hiện .venv chưa hoàn chỉnh hoặc không tương thích, đang tạo lại...'
        rm -rf .venv
    fi
fi

if [[ ! -x .venv/bin/python ]]; then
    ensure_system_python_venv
    if ! python3 -m venv .venv; then
        rm -rf .venv
        echo 'Không thể tạo môi trường .venv.' >&2
        exit 1
    fi
fi
if ! .venv/bin/python - <<'PYTHON'
from importlib.metadata import PackageNotFoundError, version
from pathlib import Path
try:
    from packaging.requirements import Requirement
    manifests = [Path("apps/mongodb_manager/requirements.txt"), Path("apps/vps_manager/requirements.txt")]
    for line in {line for manifest in manifests for line in manifest.read_text().splitlines()}:
        if line.strip() and not line.startswith("#"):
            req = Requirement(line)
            if version(req.name) not in req.specifier:
                raise SystemExit(1)
    import fastapi, uvicorn, websockets, pymongo, cryptography, paramiko
except (ImportError, PackageNotFoundError):
    raise SystemExit(1)
PYTHON
then
    if ! .venv/bin/python -m pip --version >/dev/null 2>&1; then
        .venv/bin/python -m ensurepip --upgrade
    fi
    .venv/bin/python -m pip install -r requirements-web.txt
fi
ZM_HOST="${ZM_HOST:-127.0.0.1}"
ZM_PORT="${ZM_PORT:-8765}"
if [[ "$ZM_HOST" == "0.0.0.0" && -z "${MONGO_MANAGER_PUBLIC_URL:-}" ]]; then
    echo "Cảnh báo: Đang mở cổng HTTP trực tiếp trên 0.0.0.0:${ZM_PORT} không có HTTPS. Khuyến nghị giữ ZM_HOST=127.0.0.1 và dùng Nginx/Caddy HTTPS." >&2
fi
if [[ -t 1 && -z "${NO_COLOR:-}" ]]; then
    c_reset='\033[0m'
    c_green='\033[1;32m'
    c_cyan='\033[1;36m'
    c_url='\033[4;36m'
    c_url_local='\033[1;4;32m'
    c_yellow='\033[1;33m'
    c_dim='\033[2m'
else
    c_reset='' c_green='' c_cyan='' c_url='' c_url_local='' c_yellow='' c_dim=''
fi
printf '%b\n' "${c_green}MongoDB Manager:${c_reset} ${c_url}http://${ZM_HOST}:${ZM_PORT}${c_reset}"
printf '%b\n' "${c_cyan}Localhost:${c_reset}       ${c_url_local}http://localhost:${ZM_PORT}${c_reset}"
printf '%b\n' "${c_yellow}Ctrl+C${c_reset} ${c_dim}để dừng.${c_reset}"
exec .venv/bin/python -m uvicorn gateway.app:app --host "$ZM_HOST" --port "$ZM_PORT" --workers 1 --proxy-headers --forwarded-allow-ips=127.0.0.1,::1 --timeout-graceful-shutdown 5 --reload --reload-dir apps --reload-dir shared --reload-dir gateway --reload-include '*.py' --reload-include '*.html' --reload-include '*.js' --reload-include '*.css'
