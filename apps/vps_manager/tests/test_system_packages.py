import pytest

from apps.vps_manager.backend import worker


def test_installed_pages_include_held_packages_and_exclude_removed(monkeypatch):
    lines = ["hi \ttool-held\t2", "rc \ttool-removed\t0"]
    lines.extend(f"ii \ttool-{n:02}\t1" for n in range(35))
    monkeypatch.setattr(worker, "command", lambda args: "\n".join(lines))
    result = worker.package_query("installed", "tool", 30, True, False)
    assert result["total"] == 36
    assert result["items"][-1] == {"name": "tool-held", "version": "2"}


def test_repository_install_rechecks_candidate_before_changes(monkeypatch):
    calls = []

    def command(args):
        calls.append(args)
        return "  Candidate: 2.0" if args[0] == "apt-cache" else "simulation"

    monkeypatch.setattr(worker, "command", command)
    monkeypatch.setattr(worker.shutil, "which", lambda tool: tool == "apt-get")
    with pytest.raises(ValueError, match="đã đổi"):
        worker.execute("native-install", {"catalog": [], "name": "tree", "target": "tree=1.0"})
    assert calls[-1] == ["apt-get", "-s", "--no-remove", "install", "tree=2.0"]


@pytest.mark.parametrize("value", ["--option", "/local/file.deb", "https://example.org/a.rpm"])
def test_native_install_only_accepts_repository_names(value):
    with pytest.raises(ValueError):
        worker.native_plan(value, True, False)


def test_service_query_parses_units_and_memory(monkeypatch):
    monkeypatch.setattr(worker.shutil, "which", lambda tool: "/bin/systemctl" if tool == "systemctl" else None)

    def fake_run_systemctl(args):
        if args[0] == "list-unit-files":
            return "nginx.service enabled\nredis-server.service disabled\naccounts-daemon.service enabled\nssh.service enabled\n"
        if args[0] == "list-units":
            return "  nginx.service loaded active running A high performance web server\n  accounts-daemon.service loaded active running Accounts Service\n● ssh.service loaded active running OpenBSD Secure Shell server\n"
        if args[0] == "show":
            return "Id=nginx.service\nMainPID=101\nMemoryCurrent=52428800\n\nId=ssh.service\nMainPID=88\nMemoryCurrent=10485760\n"
        raise AssertionError(args)

    monkeypatch.setattr(worker, "_run_systemctl", fake_run_systemctl)
    rows = worker.service_query()["items"]
    assert [r["name"] for r in rows[:2]] == ["nginx.service", "redis-server.service"]
    assert rows[0]["category"] == "app"
    items = {item["name"]: item for item in rows}
    assert items["accounts-daemon.service"]["category"] == "system"
    assert items["ssh.service"]["category"] == "system"
    assert items["nginx.service"]["active"] == "active"
    assert items["nginx.service"]["memory_bytes"] == 52428800
    assert items["nginx.service"]["protected"] is False
    assert items["ssh.service"]["protected"] is True
    assert items["redis-server.service"]["enabled"] == "disabled"


def test_service_control_blocks_protected_and_invalid(monkeypatch):
    monkeypatch.setattr(worker.shutil, "which", lambda tool: "/bin/systemctl" if tool == "systemctl" else None)
    calls = []
    monkeypatch.setattr(worker, "command", lambda args, timeout=60: calls.append(args) or "")

    with pytest.raises(ValueError, match="quan trọng"):
        worker.service_control("ssh.service", "stop")
    with pytest.raises(ValueError, match="không hợp lệ"):
        worker.service_control("../bad.service", "stop")

    res = worker.service_control("redis-server.service", "disable")
    assert res == {"unit": "redis-server.service", "operation": "disable"}
    assert calls == [["systemctl", "disable", "--now", "redis-server.service"]]


def test_clean_proxy_env_strips_unreachable_proxy_and_keeps_reachable(monkeypatch):
    worker._PROXY_HEALTH_CACHE.clear()
    worker._PROXY_NOTIFIED.clear()
    events = []
    monkeypatch.setattr(worker, "event", events.append)

    class _DummySock:
        def __enter__(self): return self
        def __exit__(self, *a): return False

    def fake_connect(addr, timeout=1.0):
        if addr == ("127.0.0.1", 18080):
            raise OSError("Connection refused")
        return _DummySock()

    monkeypatch.setattr(worker.socket, "create_connection", fake_connect)
    env, stripped = worker._clean_proxy_env(
        {
            "HTTP_PROXY": "http://127.0.0.1:18080",
            "HTTPS_PROXY": "http://127.0.0.1:18080",
            "ALL_PROXY": "http://127.0.0.1:8888",
            "PATH": "/usr/bin",
        },
        notify=True,
    )
    assert "HTTP_PROXY" not in env and "HTTPS_PROXY" not in env
    assert env["ALL_PROXY"] == "http://127.0.0.1:8888"
    assert set(stripped) == {"HTTP_PROXY", "HTTPS_PROXY"}
    assert events == ["Bỏ qua proxy không phản hồi · http://127.0.0.1:18080"]


def test_install_catalog_passes_apt_retry_and_timeout_flags(monkeypatch):
    calls = []
    installed = {"done": False}

    def fake_version(entry, apt, user):
        return "1.0" if installed["done"] else ""

    def fake_command(args, check=True, timeout=60):
        calls.append((args, timeout))
        if args[0] == "apt-cache":
            return "  Candidate: 7:8.0.1-3"
        if "install" in args:
            installed["done"] = True
        return ""

    events = []
    monkeypatch.setattr(worker, "package_version", fake_version)
    monkeypatch.setattr(worker, "command", fake_command)
    monkeypatch.setattr(worker, "event", events.append)

    entries = {"ffmpeg": {"apt": ["ffmpeg"]}}
    res = worker.install_catalog(["ffmpeg"], entries, "/usr/bin/apt-get", None, "root")
    assert res == {"packages": ["ffmpeg"]}
    assert events == [
        "Kế hoạch cài · 1 gói",
        "Đang cài · ffmpeg (1/1)",
        "Hoàn tất · ffmpeg (1/1)",
    ]
    install_call, install_timeout = calls[-1]
    assert "Acquire::Retries=3" in install_call
    assert "Acquire::http::Timeout=30" in install_call
    assert "Acquire::https::Timeout=30" in install_call
    assert install_timeout == 1800


def test_install_catalog_batches_standard_apt_and_parallelizes_safe_recipes(monkeypatch):
    apt_install_calls = []
    installed = set()
    events = []

    def fake_version(entry, apt, user):
        key = entry.get("_id")
        return "1.0" if key in installed else ""

    def fake_command(args, check=True, timeout=60):
        if args[0] == "apt-cache":
            return "  Candidate: 1.0"
        if "install" in args:
            pkgs = args[args.index("-y") + 1:]
            apt_install_calls.append(pkgs)
            installed.update(pkgs)
        return ""

    class _DummyProc:
        returncode = 0
        stdout = ""
        stderr = ""

    def fake_recipe(script, as_user, user, timeout, errexit=True):
        installed.add(script.split()[-1])
        return _DummyProc()

    monkeypatch.setattr(worker, "package_version", fake_version)
    monkeypatch.setattr(worker, "command", fake_command)
    monkeypatch.setattr(worker, "recipe_process", fake_recipe)
    monkeypatch.setattr(worker, "event", events.append)

    entries = {
        "nginx": {"_id": "nginx", "apt": ["nginx"]},
        "git": {"_id": "git", "apt": ["git"]},
        "zip": {"_id": "zip", "apt": ["zip"]},
        "rust": {"_id": "rust", "install": "install rust", "deps": ["git"], "user": True},
        "deno": {"_id": "deno", "install": "install deno", "deps": ["zip"], "user": True},
        "pm2": {"_id": "pm2", "install": "npm i -g pm2", "deps": ["git"], "user": True},
    }
    assert worker._is_parallel_safe_recipe("rust", entries["rust"]) is True
    assert worker._is_parallel_safe_recipe("pm2", entries["pm2"]) is False

    res = worker.install_catalog(["nginx", "git", "zip", "rust", "deno", "pm2"], entries, "/usr/bin/apt-get", None, "root")
    assert res == {"packages": ["nginx", "git", "zip", "rust", "deno", "pm2"]}
    assert apt_install_calls == [["nginx", "git", "zip"]]
    assert any(e.startswith("Đang cài gộp APT · 3 gói") for e in events)
    assert any(e.startswith("Đang cài song song · 2 gói") for e in events)
