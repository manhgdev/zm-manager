"""Cross-platform desktop launcher (macOS & Windows) for MongoDB Manager & ZM VPS Manager."""

from __future__ import annotations

import json
import os
import re
import runpy
import socket
import sys
import threading
import time
from pathlib import Path
from urllib.parse import urlparse
from urllib.request import Request, urlopen

GITHUB_REPO = "manhgdev/zm-manager"


def get_app_version() -> str:
    candidates = []
    meipass = getattr(sys, "_MEIPASS", None)
    if meipass:
        candidates.append(Path(meipass) / "desktop" / "version.json")
    candidates.append(Path(__file__).resolve().parent / "version.json")
    for path in candidates:
        if path.is_file():
            try:
                data = json.loads(path.read_text(encoding="utf-8"))
                ver = str(data.get("version") or "").strip().lstrip("vV")
                if ver:
                    return ver
            except (OSError, ValueError):
                pass
    env_ver = (os.environ.get("ZM_APP_VERSION") or "").strip().lstrip("vV")
    return env_ver or "1.0.0"


def parse_semver(version: str) -> tuple[int, ...]:
    nums = [int(part) for part in re.findall(r"\d+", str(version or ""))]
    return tuple(nums) if nums else (0,)


def select_release_asset(release_data: dict, platform: str | None = None) -> str:
    plat = platform or sys.platform
    assets = release_data.get("assets") or []
    suffixes = (
        ("-macOS.dmg", ".dmg")
        if plat == "darwin"
        else ("-Windows.exe", ".exe", "-Windows.zip", ".zip")
        if plat == "win32"
        else ("-Android.apk", ".apk")
    )
    for suffix in suffixes:
        for asset in assets:
            name = str(asset.get("name") or "")
            url = str(asset.get("browser_download_url") or "")
            if name.endswith(suffix) and url:
                return url
    return str(release_data.get("html_url") or f"https://github.com/{GITHUB_REPO}/releases/latest")


def _handle_frozen_worker() -> None:
    """Allow transport.py local mode (`sys.executable -u <worker.py>`) to work in a frozen bundle."""
    if getattr(sys, "frozen", False) and len(sys.argv) >= 3 and sys.argv[1] == "-u":
        worker_path = sys.argv[2]
        sys.argv = [worker_path, *sys.argv[3:]]
        runpy.run_path(worker_path, run_name="__main__")
        sys.exit(0)


def resolve_data_dir() -> Path:
    env_dir = os.environ.get("MONGO_MANAGER_DATA", "").strip()
    if env_dir:
        path = Path(env_dir).expanduser()
    elif sys.platform == "darwin":
        path = Path.home() / "Library" / "Application Support" / "ZM Manager"
    elif sys.platform == "win32":
        base = Path(os.environ.get("APPDATA") or (Path.home() / "AppData" / "Roaming"))
        path = base / "ZM Manager"
    else:
        path = Path.home() / ".local" / "share" / "zm-manager"
    path.mkdir(parents=True, exist_ok=True)
    return path


def pick_port(preferred: int = 8765) -> int:
    for candidate in (preferred, 0):
        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
            sock.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
            try:
                sock.bind(("127.0.0.1", candidate))
                return int(sock.getsockname()[1])
            except OSError:
                continue
    raise RuntimeError("Không tìm được cổng trống trên 127.0.0.1.")


def wait_for_server(host: str, port: int, timeout: float = 15.0) -> None:
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        try:
            with socket.create_connection((host, port), timeout=0.3):
                return
        except OSError:
            time.sleep(0.05)
    raise RuntimeError(f"Server nội bộ không khởi động kịp trên {host}:{port}.")


def _config_path(data_dir: Path) -> Path:
    return data_dir / "desktop-config.json"


def load_desktop_config(data_dir: Path) -> dict:
    path = _config_path(data_dir)
    if not path.is_file():
        return {}
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
        return data if isinstance(data, dict) else {}
    except (OSError, ValueError):
        return {}


def save_desktop_config(data_dir: Path, config: dict) -> None:
    path = _config_path(data_dir)
    path.write_text(json.dumps(config, ensure_ascii=False, indent=2), encoding="utf-8")


def normalize_server_url(raw: str) -> str:
    value = (raw or "").strip().rstrip("/")
    if value and not value.startswith(("http://", "https://")):
        value = "https://" + value
    parsed = urlparse(value)
    if parsed.scheme not in {"http", "https"} or not parsed.netloc:
        raise ValueError("URL máy chủ không hợp lệ (ví dụ: https://vm.zivofly.com).")
    return f"{parsed.scheme}://{parsed.netloc}"


class DesktopAPI:
    def __init__(self, data_dir: Path, local_url: str) -> None:
        self.data_dir = data_dir
        self.local_url = local_url
        self._window = None

    def is_desktop(self) -> bool:
        return True

    def get_server_url(self) -> str:
        return str(load_desktop_config(self.data_dir).get("server_url") or "")

    def set_server_url(self, url: str) -> dict:
        clean = normalize_server_url(url)
        cfg = load_desktop_config(self.data_dir)
        cfg["server_url"] = clean
        save_desktop_config(self.data_dir, cfg)
        return {"ok": True, "url": clean}

    def use_local_server(self) -> dict:
        cfg = load_desktop_config(self.data_dir)
        cfg.pop("server_url", None)
        save_desktop_config(self.data_dir, cfg)
        return {"ok": True, "url": self.local_url}

    def open_external(self, url: str) -> dict:
        import subprocess
        import webbrowser
        from urllib.parse import urlsplit

        parsed = urlsplit(str(url or "").strip())
        if parsed.scheme not in {"http", "https"} or not parsed.netloc:
            raise ValueError("URL không hợp lệ.")
        target = parsed.geturl()
        try:
            if sys.platform == "darwin":
                proc = subprocess.run(
                    ["/usr/bin/open", target],
                    check=False,
                    stdout=subprocess.DEVNULL,
                    stderr=subprocess.DEVNULL,
                )
                opened = proc.returncode == 0
            elif sys.platform == "win32":
                os.startfile(target)  # type: ignore[attr-defined]
                opened = True
            else:
                opened = bool(webbrowser.open(target, new=2))
        except Exception:
            opened = False
        return {"ok": opened}

    def focus_app(self) -> dict:
        try:
            if self._window is not None:
                try:
                    self._window.restore()
                except Exception:
                    pass
            if sys.platform == "darwin":
                from AppKit import NSApplicationActivateIgnoringOtherApps, NSRunningApplication

                NSRunningApplication.currentApplication().activateWithOptions_(
                    NSApplicationActivateIgnoringOtherApps
                )
                return {"ok": True}
            if sys.platform == "win32":
                import ctypes
                from ctypes import wintypes

                user32 = ctypes.windll.user32  # type: ignore[attr-defined]
                kernel32 = ctypes.windll.kernel32  # type: ignore[attr-defined]
                hwnd = 0
                try:
                    native = getattr(self._window, "native", None)
                    handle = getattr(native, "Handle", None)
                    if handle is not None:
                        hwnd = int(handle.ToInt64())
                except Exception:
                    hwnd = 0
                if not hwnd:
                    target_pid = os.getpid()
                    found: list[int] = []
                    enum_cb = ctypes.WINFUNCTYPE(wintypes.BOOL, wintypes.HWND, wintypes.LPARAM)

                    def _cb(h: int, _lparam: int) -> bool:
                        pid = wintypes.DWORD()
                        user32.GetWindowThreadProcessId(h, ctypes.byref(pid))
                        if pid.value == target_pid and user32.IsWindowVisible(h):
                            found.append(h)
                            return False
                        return True

                    user32.EnumWindows(enum_cb(_cb), 0)
                    if found:
                        hwnd = found[0]
                if hwnd:
                    if user32.IsIconic(hwnd):
                        user32.ShowWindow(hwnd, 9)  # SW_RESTORE
                    fg = user32.GetForegroundWindow()
                    cur_tid = kernel32.GetCurrentThreadId()
                    fg_tid = user32.GetWindowThreadProcessId(fg, None) if fg else 0
                    if fg_tid and fg_tid != cur_tid:
                        user32.AttachThreadInput(cur_tid, fg_tid, True)
                    user32.SetForegroundWindow(hwnd)
                    user32.BringWindowToTop(hwnd)
                    if fg_tid and fg_tid != cur_tid:
                        user32.AttachThreadInput(cur_tid, fg_tid, False)
                    return {"ok": True}
        except Exception:
            pass
        return {"ok": False}

    def get_version(self) -> str:
        return get_app_version()

    def check_for_updates(self) -> dict:
        current = get_app_version()
        api_url = f"https://api.github.com/repos/{GITHUB_REPO}/releases/latest"
        req = Request(
            api_url,
            headers={
                "Accept": "application/vnd.github+json",
                "User-Agent": f"ZM-Manager/{current}",
            },
        )
        with urlopen(req, timeout=8) as resp:
            release = json.loads(resp.read().decode("utf-8"))
        latest_tag = str(release.get("tag_name") or "").strip()
        latest = latest_tag.lstrip("vV")
        has_update = bool(latest) and parse_semver(latest) > parse_semver(current)
        download_url = select_release_asset(release)
        return {
            "current": current,
            "latest": latest or current,
            "latest_tag": latest_tag or f"v{current}",
            "has_update": has_update,
            "download_url": download_url,
            "release_url": str(release.get("html_url") or f"https://github.com/{GITHUB_REPO}/releases/latest"),
        }


def main() -> None:
    _handle_frozen_worker()

    repo_root = Path(__file__).resolve().parents[1]
    if str(repo_root) not in sys.path:
        sys.path.insert(0, str(repo_root))

    data_dir = resolve_data_dir()
    os.environ["MONGO_MANAGER_DATA"] = str(data_dir)
    os.environ.setdefault("ZM_DESKTOP_MODE", "1")

    import uvicorn
    import webview
    import webview.menu as wm
    from gateway.app import create_app

    preferred_port = int(os.environ.get("ZM_DESKTOP_PORT", "8765"))
    port = pick_port(preferred_port)
    fastapi_app = create_app(data_dir=data_dir)

    config = uvicorn.Config(
        fastapi_app,
        host="127.0.0.1",
        port=port,
        log_level="warning",
        timeout_graceful_shutdown=3,
    )
    server = uvicorn.Server(config)
    server_thread = threading.Thread(target=server.run, daemon=True)
    server_thread.start()

    wait_for_server("127.0.0.1", port)

    local_url = f"http://127.0.0.1:{port}/mongodb/"
    api = DesktopAPI(data_dir, local_url)
    initial_url = api.get_server_url() or local_url

    webview.settings["ALLOW_DOWNLOADS"] = True
    window = webview.create_window(
        "ZM Manager — MongoDB & VPS",
        initial_url,
        js_api=api,
        width=1440,
        height=920,
        min_size=(960, 640),
    )
    api._window = window

    def open_connect():
        window.load_url(f"http://127.0.0.1:{port}/login?connect=1")

    def switch_local():
        api.use_local_server()
        window.load_url(local_url)

    def check_updates():
        def _run():
            try:
                info = api.check_for_updates()
                if info["has_update"]:
                    msg = (
                        f"Đã có phiên bản mới {info['latest_tag']} (hiện tại v{info['current']}).\n"
                        "Bạn có muốn mở tải bản cập nhật ngay không?"
                    )
                    should_open = window.evaluate_js(f"confirm({json.dumps(msg)})")
                    if should_open:
                        api.open_external(info["download_url"])
                else:
                    msg = f"Bạn đang dùng phiên bản mới nhất (v{info['current']})."
                    window.evaluate_js(f"alert({json.dumps(msg)})")
            except Exception as exc:
                msg = f"Không kiểm tra được cập nhật: {exc}"
                try:
                    window.evaluate_js(f"alert({json.dumps(msg)})")
                except Exception:
                    pass

        threading.Thread(target=_run, daemon=True).start()

    webkit_fix_css = (
        ":where(select:not([multiple])){background-color:#fff;line-height:1.35;cursor:pointer}"
        "select:not([multiple]){-webkit-appearance:none!important;appearance:none!important;"
        "background-image:url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='10' height='10' viewBox='0 0 24 24' fill='none' stroke='%234b6053' stroke-width='2.2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E\")!important;"
        "background-repeat:no-repeat!important;background-position:right 7px center!important;background-size:10px 10px!important;"
        "padding-right:22px!important}"
        "select:not([multiple])::picker-icon{display:none!important}"
        ".cluster-picker select{background-color:transparent!important;background-position:right 2px center!important;padding-right:18px!important}"
        ".language-picker{padding:0 22px 0 8px;height:28px;line-height:normal;font-size:11px}"
        ".term-shell:not([data-theme=light]):not([data-theme=solarized-light]) .term-tpl-select{background-color:#21262d!important;background-image:url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='10' height='10' viewBox='0 0 24 24' fill='none' stroke='%23c9d1d9' stroke-width='2.2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E\")!important;padding-right:20px!important}"
        "input[type=search]{-webkit-appearance:none;appearance:none}"
    )

    def inject_webkit_fix():
        try:
            window.evaluate_js(
                "(function(){if(document.getElementById('zm-desktop-webkit-fix'))return;"
                "var s=document.createElement('style');s.id='zm-desktop-webkit-fix';"
                f"s.textContent={json.dumps(webkit_fix_css)};document.head.appendChild(s);}})();"
            )
        except Exception:
            pass

    window.events.loaded += inject_webkit_fix

    app_version = get_app_version()
    menu_items = [
        wm.Menu(
            "Máy chủ",
            [
                wm.MenuAction("Kết nối máy chủ Web (URL)…", open_connect),
                wm.MenuAction("Dùng máy chủ cục bộ (Local)", switch_local),
                wm.MenuSeparator(),
                wm.MenuAction(f"Kiểm tra cập nhật (v{app_version})…", check_updates),
                wm.MenuAction("Tải lại trang", lambda: window.evaluate_js("location.reload()")),
            ],
        )
    ]
    if sys.platform == "darwin":
        ua = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15 ZMManagerApp/1.0"
    elif sys.platform == "win32":
        ua = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0 ZMManagerApp/1.0"
    else:
        ua = None
    try:
        webview.start(menu=menu_items, private_mode=False, user_agent=ua)
    finally:
        server.should_exit = True
        server_thread.join(timeout=5)


if __name__ == "__main__":
    main()
