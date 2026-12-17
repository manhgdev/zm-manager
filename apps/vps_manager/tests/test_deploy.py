import io
import json
import tarfile
import time
import zipfile
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from apps.vps_manager.backend import deploy_service, deploy_transfer, deploy_worker
from apps.vps_manager.backend.app import CATALOG, create_app
from shared.manager_core.store import _decrypt_secrets, _encrypt_secrets
from cryptography.fernet import Fernet


def _make_tar_gz(path: Path, files: dict[str, bytes], symlinks: list[tuple[str, str]] | None = None):
    with tarfile.open(path, "w:gz") as tar:
        for name, data in files.items():
            info = tarfile.TarInfo(name)
            info.size = len(data)
            tar.addfile(info, io.BytesIO(data))
        for name, target in symlinks or []:
            info = tarfile.TarInfo(name)
            info.type = tarfile.SYMTYPE
            info.linkname = target
            tar.addfile(info)


def _make_zip(path: Path, files: dict[str, bytes]):
    with zipfile.ZipFile(path, "w") as zf:
        for name, data in files.items():
            zf.writestr(name, data)


def test_secret_fields_encrypt_git_token_and_env_content():
    cipher = Fernet(Fernet.generate_key())
    doc = {"name": "app", "git_token": "ghp_secret123", "env_content": "DB_PASS=p@ss\nPORT=3000"}
    encrypted = _encrypt_secrets(doc, cipher)
    assert encrypted["git_token"].startswith("enc:")
    assert encrypted["env_content"].startswith("enc:")
    assert "ghp_secret123" not in encrypted["git_token"]
    assert "p@ss" not in encrypted["env_content"]
    decoded = _decrypt_secrets(encrypted, cipher)
    assert decoded == doc


def test_deploy_transfer_inspects_zip_tar_and_rejects_traversal(tmp_path):
    tgz = tmp_path / "repo.tar.gz"
    _make_tar_gz(tgz, {"my-repo-main/package.json": b'{"name":"demo"}', "my-repo-main/index.js": b"console.log(1)"})
    info = deploy_transfer.inspect_archive(tgz)
    assert info["format"] == "tar.gz"
    assert info["file_count"] == 2
    assert info["has_single_root"] is True
    assert info["single_root"] == "my-repo-main"

    zpath = tmp_path / "site.zip"
    _make_zip(zpath, {"index.html": b"<h1>Hi</h1>", "assets/app.js": b""})
    zinfo = deploy_transfer.inspect_archive(zpath)
    assert zinfo["format"] == "zip"
    assert zinfo["has_single_root"] is False

    evil_tar = tmp_path / "evil.tar.gz"
    _make_tar_gz(evil_tar, {"../etc/passwd": b"root"})
    with pytest.raises(ValueError, match="path traversal"):
        deploy_transfer.inspect_archive(evil_tar)

    evil_link = tmp_path / "evil-link.tar.gz"
    _make_tar_gz(evil_link, {}, symlinks=[("app/key", "/etc/shadow")])
    with pytest.raises(ValueError, match="không an toàn"):
        deploy_transfer.inspect_archive(evil_link)

    evil_zip = tmp_path / "evil.zip"
    _make_zip(evil_zip, {"../../secret.txt": b"x"})
    with pytest.raises(ValueError, match="path traversal"):
        deploy_transfer.inspect_archive(evil_zip)


def test_target_dir_validation_blocks_protected_paths():
    for bad in ("/", "/etc", "/etc/nginx", "/var", "/root", "/tmp", "/usr/local", "relative/path", "/var/www/../../etc/ssh"):
        with pytest.raises(ValueError):
            deploy_worker.validate_target_dir(bad)

    for ok in ("/home", "/var/www/my-app", "/opt/apps/api", "/home/ubuntu/site", "/root/demo-web"):
        assert str(deploy_worker.validate_target_dir(ok)) == ok


def test_deploy_to_home_allowed_with_safety_guards(tmp_path, monkeypatch):
    import getpass
    user = getpass.getuser()

    sim_home = tmp_path / "home"
    ubuntu_ssh = sim_home / "ubuntu" / ".ssh"
    ubuntu_ssh.mkdir(parents=True)
    (ubuntu_ssh / "authorized_keys").write_text("ssh-ed25519 AAAA test\n", encoding="utf-8")

    zip_path = tmp_path / "home-app.zip"
    _make_zip(zip_path, {
        "home-app/package.json": b'{"name":"home-app","scripts":{"start":"node server.js"}}',
        "home-app/server.js": b'console.log("ok");',
    })

    chowned = []
    monkeypatch.setattr(deploy_worker, "SHARED_BASE_DIRS", {str(sim_home)})
    monkeypatch.setattr(deploy_worker, "chown_recursive", lambda p, u: chowned.append((str(p), u)))
    monkeypatch.setattr(deploy_worker, "run_root", lambda *a, **kw: None)

    # 1. Upload into shared /home only chowns extracted app entries, never /home/ubuntu
    deploy_worker.sync_source(
        {
            "source_type": "upload",
            "remote_archive": str(zip_path),
            "strip_root": True,
            "manage_env": True,
            "env_content": "",
        },
        sim_home,
        user,
        [],
    )
    assert (sim_home / "server.js").is_file()
    assert (ubuntu_ssh / "authorized_keys").is_file()
    assert set(chowned) == {(str(sim_home / "package.json"), user), (str(sim_home / "server.js"), user)}

    # 2. Existing dir deploy into /home does not walk sibling user homes
    chowned.clear()
    deploy_worker.sync_source({"source_type": "existing", "manage_env": False}, sim_home, user, [])
    assert chowned == []

    # 3. clean_target=True and delete_files=True on shared /home are blocked safely
    with pytest.raises(ValueError, match="Dọn thư mục đích"):
        deploy_worker.sync_source({"source_type": "existing", "clean_target": True}, sim_home, user, [])

    runner = deploy_worker.write_pm2_runner(sim_home, "node server.js", 3000, user)
    assert runner.is_file()
    monkeypatch.setattr(deploy_worker, "validate_target_dir", lambda raw: Path(raw))
    with pytest.raises(ValueError, match="Xóa luôn thư mục mã nguồn"):
        deploy_worker.deploy_remove({
            "runtime_mode": "none",
            "service_name": "zm-app-home-1234",
            "run_user": user,
            "target_dir": str(sim_home),
            "delete_files": True,
        })
    res = deploy_worker.deploy_remove({
        "runtime_mode": "none",
        "service_name": "zm-app-home-1234",
        "run_user": user,
        "target_dir": str(sim_home),
        "delete_files": False,
    })
    assert res == {"removed": "zm-app-home-1234", "deleted_files": False}
    assert (ubuntu_ssh / "authorized_keys").is_file()

    # 4. API level accepts target_dir="/home" cleanly (no 'Không được phép deploy trực tiếp vào thư mục hệ thống' rejection)
    with TestClient(create_app(tmp_path / "data"), base_url="http://127.0.0.1", headers={"X-MongoDB-Manager": "1"}) as client:
        auth = client.post("/api/auth/setup", json={"username": "operator", "password": "fixture-pass"}).json()
        headers = {"X-CSRF-Token": auth["csrf"]}
        ident = client.post("/api/vps/machines", json={"name": "LocalHome", "mode": "local"}, headers=headers).json()["id"]
        created = client.post(
            f"/api/vps/machines/{ident}/apps",
            headers=headers,
            json={
                "name": "app-at-home",
                "target_dir": "/home",
                "source_type": "existing",
                "project_type": "node_ssr",
                "runtime_mode": "none",
                "deploy_now": False,
            },
        )
        assert created.status_code == 202, created.text
        assert created.json()["app"]["target_dir"] == "/home"


def test_infer_project_name_from_git_and_sources(tmp_path):
    import re
    import shutil
    import subprocess as sp

    assert deploy_service.infer_repo_name("git@github.com:manhgdev/api_express.git") == "api_express"
    assert deploy_service.infer_repo_name("https://github.com/manhgdev/api_express.git/") == "api_express"
    assert deploy_service.infer_repo_name("ssh://git@gitlab.com:2222/team/sub/my_svc.git") == "my_svc"
    assert deploy_service.infer_repo_name("https://git.internal/app") == "app"
    assert deploy_service.infer_repo_name("https://github.com/manhgdev") == ""
    assert deploy_service.infer_repo_name("git@github.com:manhgdev") == ""

    if shutil.which("node"):
        deploy_js = (Path(__file__).resolve().parents[1] / "frontend" / "deploy.js").read_text(encoding="utf-8")
        m = re.search(r"function inferRepoNameFromGitUrl[\s\S]*?function inferArchiveProjectName[\s\S]*?\n\}", deploy_js)
        assert m
        js_out = sp.check_output(
            [
                "node",
                "-e",
                m.group(0)
                + "\nconsole.log(JSON.stringify({"
                + "ssh: inferRepoNameFromGitUrl('git@github.com:manhgdev/api_express.git'),"
                + "https: inferRepoNameFromGitUrl('https://github.com/manhgdev/api_express.git/'),"
                + "partial: inferRepoNameFromGitUrl('https://github.com/manhgdev'),"
                + "arcRoot: inferArchiveProjectName({has_single_root:true, single_root:'api_express', id:'up-1234abcd.zip'}, 'up.zip'),"
                + "arcFile: inferArchiveProjectName({has_single_root:false, id:'my_app-a1b2c3d4.tar.gz'}, 'my_app.tar.gz')"
                + "}));",
            ],
            text=True,
        )
        assert json.loads(js_out) == {
            "ssh": "api_express",
            "https": "api_express",
            "partial": "",
            "arcRoot": "api_express",
            "arcFile": "my_app",
        }

    with TestClient(create_app(tmp_path / "data"), base_url="http://127.0.0.1", headers={"X-MongoDB-Manager": "1"}) as client:
        auth = client.post("/api/auth/setup", json={"username": "operator", "password": "fixture-pass"}).json()
        headers = {"X-CSRF-Token": auth["csrf"]}
        ident = client.post("/api/vps/machines", json={"name": "GitNameVPS", "mode": "local"}, headers=headers).json()["id"]

        r_git = client.post(
            f"/api/vps/machines/{ident}/apps",
            headers=headers,
            json={
                "name": "",
                "target_dir": "/var/www/api_express",
                "source_type": "git",
                "git_url": "git@github.com:manhgdev/api_express.git",
                "deploy_now": False,
            },
        )
        assert r_git.status_code == 202, r_git.text
        app_git = r_git.json()["app"]
        assert app_git["name"] == "api_express"
        assert app_git["service_name"].startswith("zm-app-api-express-")

        r_dir = client.post(
            f"/api/vps/machines/{ident}/apps",
            headers=headers,
            json={
                "name": "",
                "target_dir": "/var/www/worker_svc",
                "source_type": "existing",
                "runtime_mode": "none",
                "deploy_now": False,
            },
        )
        assert r_dir.status_code == 202, r_dir.text
        assert r_dir.json()["app"]["name"] == "worker_svc"

        # Choosing base container dir (/home) for Git auto-splits into /home/api_express
        r_home_git = client.post(
            f"/api/vps/machines/{ident}/apps",
            headers=headers,
            json={
                "name": "",
                "target_dir": "/home",
                "source_type": "git",
                "git_url": "git@github.com:manhgdev/api_express.git",
                "deploy_now": False,
            },
        )
        assert r_home_git.status_code == 202, r_home_git.text
        app_hg = r_home_git.json()["app"]
        assert app_hg["name"] == "api_express"
        assert app_hg["target_dir"] == "/home/api_express"


def test_project_auto_detection_covers_multiple_ecosystems(tmp_path):
    # 1. Next.js + pnpm
    nxt = tmp_path / "next-app"
    nxt.mkdir()
    (nxt / "package.json").write_text(json.dumps({
        "dependencies": {"next": "15.0.0", "react": "19.0.0"},
        "scripts": {"dev": "next dev", "build": "next build", "start": "next start"},
    }))
    (nxt / "pnpm-lock.yaml").write_text("lockfileVersion: 9.0")
    s1 = deploy_worker.detect_from_files(nxt)
    assert s1["project_type"] == "node_ssr"
    assert s1["package_manager"] == "pnpm"
    assert s1["install_cmd"] == "pnpm install"
    assert s1["build_cmd"] == "pnpm run build"
    assert s1["start_cmd"] == "pnpm run start"

    # 2. Vite + React SPA + Bun
    spa = tmp_path / "spa-app"
    spa.mkdir()
    (spa / "package.json").write_text(json.dumps({
        "dependencies": {"react": "19.0.0"},
        "devDependencies": {"vite": "6.0.0"},
        "scripts": {"dev": "vite", "build": "vite build"},
    }))
    (spa / "bun.lockb").write_bytes(b"bun")
    s2 = deploy_worker.detect_from_files(spa)
    assert s2["project_type"] == "spa"
    assert s2["package_manager"] == "bun"
    assert s2["output_dir"] == "dist"
    assert s2["runtime_mode"] == "none"

    # 3. Web Dev only
    dev = tmp_path / "dev-app"
    dev.mkdir()
    (dev / "package.json").write_text(json.dumps({
        "devDependencies": {"vite": "6.0.0"},
        "scripts": {"dev": "vite"},
    }))
    s3 = deploy_worker.detect_from_files(dev)
    assert s3["project_type"] == "web_dev"
    assert s3["runtime_mode"] == "systemd"
    assert s3["port"] == 5173

    # 4. Python FastAPI
    py = tmp_path / "py-app"
    py.mkdir()
    (py / "requirements.txt").write_text("fastapi==0.115.0\nuvicorn==0.34.0\n")
    s4 = deploy_worker.detect_from_files(py)
    assert s4["project_type"] == "python"
    assert s4["package_manager"] == "pip"
    assert s4["port"] == 8000

    # 5. PHP Laravel
    php_dir = tmp_path / "laravel"
    (php_dir / "public").mkdir(parents=True)
    (php_dir / "composer.json").write_text('{"require":{}}')
    (php_dir / "public" / "index.php").write_text("<?php echo 1;")
    s5 = deploy_worker.detect_from_files(php_dir)
    assert s5["project_type"] == "php"
    assert s5["package_manager"] == "composer"
    assert s5["output_dir"] == "public"

    # 6. Go & Compose & Static
    go_dir = tmp_path / "go-app"
    go_dir.mkdir()
    (go_dir / "go.mod").write_text("module example.com/app\ngo 1.23")
    assert deploy_worker.detect_from_files(go_dir)["project_type"] == "go"

    cmp_dir = tmp_path / "cmp"
    cmp_dir.mkdir()
    (cmp_dir / "compose.yaml").write_text("services: {}")
    assert deploy_worker.detect_from_files(cmp_dir)["project_type"] == "docker_compose"

    st_dir = tmp_path / "static"
    st_dir.mkdir()
    (st_dir / "index.html").write_text("<h1>Static</h1>")
    assert deploy_worker.detect_from_files(st_dir)["project_type"] == "static"


def test_sync_source_upload_preserves_env_and_strips_root(tmp_path, monkeypatch):
    monkeypatch.setattr(deploy_worker, "chown_recursive", lambda *a, **k: None)
    target = tmp_path / "site"
    target.mkdir()
    (target / ".env").write_text("EXISTING=keep_me\n")
    (target / "old.txt").write_text("stale")
    (target / "uploads").mkdir()
    (target / "uploads" / "img.png").write_bytes(b"png")

    archive = tmp_path / "upload.tar.gz"
    _make_tar_gz(archive, {
        "repo-main/index.html": b"<h1>Updated</h1>",
        "repo-main/app.js": b"console.log('ok')",
    })

    res = deploy_worker.sync_source(
        {
            "source_type": "upload",
            "remote_archive": str(archive),
            "strip_root": True,
            "clean_target": True,
            "preserve_paths": [".env", "uploads"],
            "manage_env": False,
        },
        target,
        "root",
        [],
    )
    assert res["commit"] == ""
    assert (target / "index.html").read_bytes() == b"<h1>Updated</h1>"
    assert not (target / "old.txt").exists()
    assert (target / ".env").read_text() == "EXISTING=keep_me\n"
    assert (target / "uploads" / "img.png").read_bytes() == b"png"
    assert not archive.exists()


def test_pm2_runner_and_systemd_unit_generation(tmp_path, monkeypatch):
    import getpass
    user = getpass.getuser()
    runner = deploy_worker.write_pm2_runner(tmp_path, "bun run start", 4100, user)
    content = runner.read_text()
    assert "bun run start" in content
    assert "'4100'" in content
    assert (runner.stat().st_mode & 0o777) == 0o700

    unit = deploy_worker.build_systemd_unit("zm-app-demo-123456", "Demo App", tmp_path, "pnpm run start", 3000, user)
    assert f"User={user}" in unit
    assert f"WorkingDirectory={tmp_path}" in unit
    assert f"EnvironmentFile=-{tmp_path / '.env'}" in unit
    assert "Environment=PORT=3000" in unit
    assert "exec pnpm run start" in unit


def test_required_catalog_packages_and_nginx_spec():
    pkgs = deploy_service.required_catalog_packages(
        {"source_type": "git", "project_type": "node_ssr", "package_manager": "pnpm", "runtime_mode": "pm2", "nginx_domain": "app.example.test"},
        CATALOG.keys(),
    )
    assert pkgs == ["git", "pnpm", "pm2", "pm2-startup", "nginx", "nginx-service"]

    spec_proxy = deploy_service.build_nginx_site_spec(
        {"nginx_domain": "api.example.test", "nginx_names": ["www.api.example.test"], "project_type": "web_dev", "runtime_mode": "systemd", "port": 5173},
        {"target_dir": "/var/www/dev"},
    )
    assert spec_proxy["kind"] == "proxy"
    assert spec_proxy["backend"] == "127.0.0.1:5173"

    spec_spa = deploy_service.build_nginx_site_spec(
        {"nginx_domain": "spa.example.test", "project_type": "spa", "runtime_mode": "none", "output_dir": "dist"},
        {"target_dir": "/var/www/spa"},
    )
    assert spec_spa["kind"] == "spa"
    assert spec_spa["directory"] == "/var/www/spa/dist"


def test_deploy_api_upload_create_orchestration_and_secrets(tmp_path, monkeypatch):
    from apps.vps_manager.backend import app as module

    calls = []

    def fake_worker(machine, action, params, emit):
        calls.append((action, params))
        if action == "install":
            return {"packages": params["packages"]}
        if action == "deploy-run":
            emit("Deploying demo app")
            return {"target_dir": params["target_dir"], "run_user": "root", "commit": "abc1234", "commit_message": "init"}
        if action == "inventory":
            return {"sites": [], "php_sockets": ["/run/php/php8.3-fpm.sock"]}
        if action == "site":
            return {"websites": ["web.example.test"]}
        if action == "deploy-status":
            return {"statuses": {a["id"]: {"state": "running", "detail": "PM2 · online", "port_listening": True} for a in params["apps"]}}
        if action == "deploy-control":
            return {"ok": True}
        if action == "deploy-logs":
            return {"text": "listening on 3000"}
        if action == "deploy-remove":
            return {"removed": params["service_name"]}
        if action == "fw-info":
            return {"ufw_installed": True, "ufw": {"installed": True, "active": True, "rules": []}, "ssh_ports": [22], "oracle": {"detected": False}, "host_blocks": False, "host_open_ports": []}
        if action in {"fw-ufw", "fw-host"}:
            return {"results": [{"layer": "ufw", "proto": "tcp", "status": "created", "detail": "ok"}]}
        raise AssertionError(action)

    monkeypatch.setattr(module, "worker", fake_worker)
    monkeypatch.setattr(module.stack_transfer, "transfer_bundle", lambda *a, **k: None)

    archive_src = tmp_path / "src.zip"
    _make_zip(archive_src, {"app/package.json": b'{"name":"web"}', "app/index.js": b"console.log(1)"})
    raw_bytes = archive_src.read_bytes()

    with TestClient(create_app(tmp_path / "data"), base_url="http://127.0.0.1", headers={"X-MongoDB-Manager": "1"}) as client:
        assert client.get("/api/vps/machines/demo/apps").status_code == 401
        auth = client.post("/api/auth/setup", json={"username": "operator", "password": "fixture-pass"}).json()
        headers = {"X-CSRF-Token": auth["csrf"]}

        ident = client.post("/api/vps/machines", json={"name": "Local", "mode": "local"}, headers=headers).json()["id"]

        # Chunked upload in 2 parts
        mid = len(raw_bytes) // 2
        c1 = client.post(
            "/api/vps/deploy/uploads?filename=web.zip&upload_id=u1&offset=0&final=false",
            headers={**headers, "Content-Type": "application/octet-stream"},
            content=raw_bytes[:mid],
        )
        assert c1.status_code == 200
        c2 = client.post(
            f"/api/vps/deploy/uploads?filename=web.zip&upload_id=u1&offset={mid}&final=true",
            headers={**headers, "Content-Type": "application/octet-stream"},
            content=raw_bytes[mid:],
        )
        assert c2.status_code == 200
        upload_id = c2.json()["id"]
        assert upload_id.endswith(".zip")

        res = client.post(
            f"/api/vps/machines/{ident}/apps",
            headers=headers,
            json={
                "name": "My Web",
                "target_dir": "/var/www/my-web",
                "source_type": "upload",
                "upload_id": upload_id,
                "project_type": "node_ssr",
                "package_manager": "bun",
                "runtime_mode": "pm2",
                "install_cmd": "bun install",
                "start_cmd": "bun run start",
                "port": 3100,
                "env_content": "SECRET_KEY=top_secret_value\nPORT=3100",
                "nginx_domain": "web.example.test",
                "auto_install_tools": True,
            },
        )
        assert res.status_code == 202
        job_id = res.json()["id"]
        app_id = res.json()["app"]["id"]
        assert "top_secret_value" not in res.text

        for _ in range(100):
            job = client.get(f"/api/vps/jobs/{job_id}").json()
            if job["status"] in {"succeeded", "failed"}:
                break
            time.sleep(0.02)
        assert job["status"] == "succeeded"

        actions_called = [a for a, _ in calls]
        assert "install" in actions_called
        assert "deploy-run" in actions_called
        assert "site" in actions_called

        listing = client.get(f"/api/vps/machines/{ident}/apps").json()
        assert len(listing["apps"]) == 1
        item = listing["apps"][0]
        assert item["env_count"] == 2
        assert "top_secret_value" not in json.dumps(listing)
        assert item["live"]["state"] == "running"

        env_res = client.get(f"/api/vps/apps/{app_id}/env").json()
        assert "top_secret_value" in env_res["env_content"]

        logs_res = client.get(f"/api/vps/apps/{app_id}/logs").json()
        assert "listening on 3000" in logs_res["text"]

        redep = client.post(f"/api/vps/apps/{app_id}/deploy", headers=headers, json={})
        assert redep.status_code == 202
        for _ in range(100):
            rdj = client.get(f"/api/vps/jobs/{redep.json()['id']}").json()
            if rdj["status"] in {"succeeded", "failed"}:
                break
            time.sleep(0.02)
        assert rdj["status"] == "succeeded"

        ctrl = client.post(f"/api/vps/apps/{app_id}/control", headers=headers, json={"operation": "restart"})
        assert ctrl.status_code == 202
        for _ in range(100):
            cj = client.get(f"/api/vps/jobs/{ctrl.json()['id']}").json()
            if cj["status"] in {"succeeded", "failed"}:
                break
            time.sleep(0.02)
        assert cj["status"] == "succeeded"

        rem = client.request("DELETE", f"/api/vps/apps/{app_id}", headers=headers, json={"delete_files": False})
        assert rem.status_code == 202
        for _ in range(100):
            rj = client.get(f"/api/vps/jobs/{rem.json()['id']}").json()
            if rj["status"] in {"succeeded", "failed"}:
                break
            time.sleep(0.02)
        assert rj["status"] == "succeeded"
        assert client.get(f"/api/vps/machines/{ident}/apps").json()["apps"] == []


def test_sync_source_git_uses_ephemeral_askpass_and_redacts_token(tmp_path, monkeypatch):
    import getpass
    import subprocess as sp

    user = getpass.getuser()
    target = tmp_path / "git-app"
    seen = []

    def fake_user_env(u, script, cwd=None, timeout=600, check=True, stream=False, extra_env=None, secrets=None):
        seen.append((script, dict(extra_env or {}), list(secrets or [])))
        if "git clone" in script:
            askpass = Path((extra_env or {})["GIT_ASKPASS"])
            assert askpass.is_file()
            assert (askpass.stat().st_mode & 0o777) == 0o700
            assert "ghp_verysecret" in askpass.read_text()
            assert "ghp_verysecret" not in script
            return sp.CompletedProcess(script, 0, "", "")
        if "git rev-parse" in script:
            return sp.CompletedProcess(script, 0, "deadbeef\n", "")
        if "git log" in script:
            return sp.CompletedProcess(script, 0, "initial commit\n", "")
        return sp.CompletedProcess(script, 0, "", "")

    monkeypatch.setattr(deploy_worker, "chown_recursive", lambda *a, **k: None)
    monkeypatch.setattr(deploy_worker, "_ensure_ssh_known_host", lambda *a, **k: None)
    monkeypatch.setattr(deploy_worker, "user_env_cmd", fake_user_env)

    res = deploy_worker.sync_source(
        {
            "source_type": "git",
            "git_url": "https://github.com/org/private-repo.git",
            "git_branch": "main",
            "git_username": "x-access-token",
            "git_token": "ghp_verysecret",
            "shallow": True,
            "manage_env": True,
            "env_content": "JWT=my_jwt_val",
        },
        target,
        user,
        ["ghp_verysecret", "my_jwt_val"],
    )
    assert res == {"commit": "deadbeef", "commit_message": "initial commit"}
    assert (target / ".env").read_text() == "JWT=my_jwt_val\n"
    assert ((target / ".env").stat().st_mode & 0o777) == 0o600
    assert any("git clone --depth 1 --branch main -- https://github.com/org/private-repo.git" in s for s, _, _ in seen)
    # Ephemeral askpass directory must be deleted after sync_source returns
    askpass_path = Path(seen[0][1]["GIT_ASKPASS"])
    assert not askpass_path.exists()
    assert deploy_worker.redact_text("auth failed for ghp_verysecret", ["ghp_verysecret"]) == "auth failed for •••"


def test_multilang_auto_detection_and_catalog_api(tmp_path, monkeypatch):
    # Rust (Axum)
    rust_dir = tmp_path / "rust-axum"
    rust_dir.mkdir()
    (rust_dir / "Cargo.toml").write_text('[package]\nname = "edge-gw"\n[dependencies]\naxum = "0.8"\n')
    sr = deploy_worker.detect_from_files(rust_dir)
    assert sr["project_type"] == "rust"
    assert sr["package_manager"] == "cargo"
    assert sr["runtime_mode"] == "systemd"
    assert sr["build_cmd"] == "cargo build --release"
    assert sr["start_cmd"] == "./target/release/edge-gw"
    assert sr["framework"] == "Rust (Axum)"

    # Rust Trunk (WASM SPA)
    trunk_dir = tmp_path / "rust-trunk"
    trunk_dir.mkdir()
    (trunk_dir / "Cargo.toml").write_text('[package]\nname = "ui-wasm"\n')
    (trunk_dir / "Trunk.toml").write_text("[build]\n")
    st = deploy_worker.detect_from_files(trunk_dir)
    assert st["project_type"] == "spa"
    assert st["package_manager"] == "cargo"
    assert st["build_cmd"] == "trunk build --release"
    assert st["output_dir"] == "dist"
    assert st["nginx_kind"] == "spa"

    # Deno
    deno_dir = tmp_path / "deno-app"
    deno_dir.mkdir()
    (deno_dir / "deno.json").write_text(json.dumps({"tasks": {"start": "deno run -A server.ts"}}))
    sd = deploy_worker.detect_from_files(deno_dir)
    assert sd["project_type"] == "deno"
    assert sd["package_manager"] == "deno"
    assert sd["start_cmd"] == "deno task start"

    # Java (Maven & Gradle)
    mvn_dir = tmp_path / "java-mvn"
    mvn_dir.mkdir()
    (mvn_dir / "pom.xml").write_text("<project><dependencies><dependency>spring-boot</dependency></dependencies></project>")
    sm = deploy_worker.detect_from_files(mvn_dir)
    assert sm["project_type"] == "java"
    assert sm["package_manager"] == "maven"
    assert sm["build_cmd"] == "mvn -B package -DskipTests"
    assert sm["framework"] == "Spring Boot (Maven)"

    grd_dir = tmp_path / "java-grd"
    grd_dir.mkdir()
    (grd_dir / "build.gradle").write_text("plugins { id 'org.springframework.boot' }\n")
    sg = deploy_worker.detect_from_files(grd_dir)
    assert sg["project_type"] == "java"
    assert sg["package_manager"] == "gradle"
    assert sg["build_cmd"] == "gradle build -x test"
    assert sg["framework"] == "Spring Boot (Gradle)"

    # C# / .NET
    net_dir = tmp_path / "dotnet-api"
    net_dir.mkdir()
    (net_dir / "MyWeb.csproj").write_text("<Project><PropertyGroup><AssemblyName>GatewayApi</AssemblyName></PropertyGroup></Project>")
    sn = deploy_worker.detect_from_files(net_dir)
    assert sn["project_type"] == "dotnet"
    assert sn["package_manager"] == "dotnet"
    assert sn["build_cmd"] == "dotnet publish -c Release -o .zm-publish"
    assert sn["start_cmd"] == "dotnet .zm-publish/GatewayApi.dll --urls http://127.0.0.1:${PORT:-5000}"

    # Ruby on Rails & Jekyll
    rails_dir = tmp_path / "rails-app"
    rails_dir.mkdir()
    (rails_dir / "Gemfile").write_text('source "https://rubygems.org"\ngem "rails"\n')
    srb = deploy_worker.detect_from_files(rails_dir)
    assert srb["project_type"] == "ruby"
    assert srb["package_manager"] == "bundler"
    assert srb["start_cmd"] == "bundle exec rails server -b 127.0.0.1 -p ${PORT:-3000}"

    jek_dir = tmp_path / "jekyll-site"
    jek_dir.mkdir()
    (jek_dir / "Gemfile").write_text('gem "jekyll"\n')
    sjk = deploy_worker.detect_from_files(jek_dir)
    assert sjk["project_type"] == "static"
    assert sjk["package_manager"] == "bundler"
    assert sjk["build_cmd"] == "bundle exec jekyll build"
    assert sjk["output_dir"] == "_site"

    # MkDocs & Hugo
    mk_dir = tmp_path / "mkdocs-site"
    mk_dir.mkdir()
    (mk_dir / "mkdocs.yml").write_text("site_name: Docs\n")
    smk = deploy_worker.detect_from_files(mk_dir)
    assert smk["project_type"] == "static"
    assert smk["package_manager"] == "pip"
    assert smk["build_cmd"] == ".venv/bin/mkdocs build"
    assert smk["output_dir"] == "site"

    hg_dir = tmp_path / "hugo-site"
    hg_dir.mkdir()
    (hg_dir / "hugo.toml").write_text('title = "Blog"\n')
    shg = deploy_worker.detect_from_files(hg_dir)
    assert shg["project_type"] == "static"
    assert shg["package_manager"] == "none"
    assert shg["build_cmd"] == "hugo --minify"
    assert shg["output_dir"] == "public"

    # Software Center mapping for new package managers
    for pm, expected in (
        ("cargo", "rust"),
        ("deno", "deno"),
        ("maven", "maven"),
        ("gradle", "gradle"),
        ("dotnet", "dotnet-sdk"),
        ("bundler", "bundler"),
    ):
        pkgs = deploy_service.required_catalog_packages({"source_type": "existing", "package_manager": pm, "runtime_mode": "systemd"}, CATALOG)
        assert expected in pkgs

    # End-to-end API deploy payload for Rust + Cargo + Systemd
    import apps.vps_manager.backend.app as module

    installed_packages = []

    def fake_worker(machine, action, params, emit):
        if action == "install":
            installed_packages.extend(params["packages"])
            return {"packages": params["packages"]}
        if action == "deploy-run":
            return {"target_dir": params["target_dir"], "run_user": "root", "commit": "", "commit_message": ""}
        if action == "inventory":
            return {"sites": [], "php_sockets": []}
        if action == "deploy-status":
            return {"statuses": {}}
        if action == "fw-info":
            return {"ufw_installed": True, "ufw": {"installed": True, "active": True, "rules": []}, "ssh_ports": [22], "oracle": {"detected": False}, "host_blocks": False, "host_open_ports": []}
        if action in {"fw-ufw", "fw-host"}:
            return {"results": [{"layer": "ufw", "proto": "tcp", "status": "created", "detail": "ok"}]}
        return {"ok": True}

    monkeypatch.setattr(module, "worker", fake_worker)

    with TestClient(create_app(tmp_path / "data"), base_url="http://127.0.0.1", headers={"X-MongoDB-Manager": "1"}) as client:
        auth = client.post("/api/auth/setup", json={"username": "operator", "password": "fixture-pass"}).json()
        headers = {"X-CSRF-Token": auth["csrf"]}
        ident = client.post("/api/vps/machines", json={"name": "RustVPS", "mode": "local"}, headers=headers).json()["id"]

        res = client.post(
            f"/api/vps/machines/{ident}/apps",
            headers=headers,
            json={
                "name": "rust-api",
                "target_dir": "/opt/rust-api",
                "source_type": "existing",
                "project_type": "rust",
                "package_manager": "cargo",
                "runtime_mode": "systemd",
                "install_cmd": "cargo fetch",
                "build_cmd": "cargo build --release",
                "start_cmd": "./target/release/rust-api",
                "port": 8080,
                "auto_install_tools": True,
            },
        )
        assert res.status_code == 202
        job_id = res.json()["id"]
        for _ in range(100):
            job = client.get(f"/api/vps/jobs/{job_id}").json()
            if job["status"] in {"succeeded", "failed"}:
                break
            time.sleep(0.02)
        assert job["status"] == "succeeded"
        assert "rust" in installed_packages


def _reserve_free_port() -> int:
    import socket

    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.bind(("127.0.0.1", 0))
        return int(s.getsockname()[1])


def _run_zm_runner_and_fetch(runner_path: Path, port: int, expected_substr: str) -> str:
    import os
    import signal
    import subprocess as sp
    import sys
    import urllib.request

    proc = sp.Popen(
        [sys.executable, str(runner_path)],
        cwd="/",
        stdout=sp.PIPE,
        stderr=sp.STDOUT,
        text=True,
        start_new_session=True,
    )
    try:
        last_err = None
        for _ in range(80):
            if proc.poll() is not None:
                out = proc.stdout.read() if proc.stdout else ""
                raise AssertionError(f"Runner {runner_path} exited prematurely ({proc.returncode}): {out}")
            try:
                with urllib.request.urlopen(f"http://127.0.0.1:{port}/health", timeout=0.5) as resp:
                    body = resp.read().decode("utf-8", errors="replace")
                    if resp.status == 200 and expected_substr in body:
                        return body
            except Exception as exc:
                last_err = exc
                time.sleep(0.1)
        raise AssertionError(f"HTTP server on 127.0.0.1:{port} did not respond cleanly: {last_err}")
    finally:
        try:
            os.killpg(os.getpgid(proc.pid), signal.SIGKILL)
        except OSError:
            pass
        proc.wait(timeout=5)


def test_real_end_to_end_deploy_all_available_runtimes(tmp_path, monkeypatch):
    import getpass
    import shutil
    from apps.vps_manager.backend import worker as vps_worker

    user = getpass.getuser()
    monkeypatch.setattr(deploy_worker, "chown_recursive", lambda *a, **k: None)

    def _mock_pm2_write(target_dir: Path, start_cmd: str, port: int, run_user: str):
        runner = deploy_worker.write_pm2_runner(target_dir, start_cmd, port, run_user)
        return {"runtime": "pm2", "runner": str(runner)}

    # 1. Static HTML via .zip upload + strip_root + Nginx config check
    static_zip = tmp_path / "static.zip"
    _make_zip(static_zip, {"landing-v1/index.html": b"<h1>Static Live</h1>", "landing-v1/app.css": b"body{}"})
    static_dir = tmp_path / "app-static"
    res_static = deploy_worker.deploy_run({
        "run_user": user,
        "target_dir": str(static_dir),
        "source_type": "upload",
        "remote_archive": str(static_zip),
        "strip_root": True,
        "project_type": "static",
        "package_manager": "none",
        "runtime_mode": "none",
        "output_dir": ".",
        "service_name": "zm-app-static-test",
    })
    assert Path(res_static["serve_dir"], "index.html").read_text() == "<h1>Static Live</h1>"
    st_status = deploy_worker.deploy_status({
        "login_user": user,
        "apps": [{"id": "s1", "runtime_mode": "none", "target_dir": str(static_dir), "output_dir": ".", "service_name": "zm-app-static-test"}],
    })["statuses"]["s1"]
    assert st_status["state"] == "ready"
    nginx_static = vps_worker.website_config("static.example.test", 80, deploy_service.build_nginx_site_spec(
        {"nginx_domain": "static.example.test", "project_type": "static", "runtime_mode": "none", "output_dir": "."},
        res_static,
    ))
    assert "try_files $uri $uri/ =404;" in nginx_static

    # 2. Frontend SPA via .tar.gz + real Node build -> dist/ + Nginx SPA config
    if shutil.which("node"):
        spa_tgz = tmp_path / "spa.tar.gz"
        _make_tar_gz(spa_tgz, {
            "spa-main/package.json": json.dumps({"scripts": {"build": "node build.js"}}).encode(),
            "spa-main/build.js": b'const fs=require("fs");fs.mkdirSync("dist",{recursive:true});fs.writeFileSync("dist/index.html","<div id=app>SPA</div>");',
        })
        spa_dir = tmp_path / "app-spa"
        res_spa = deploy_worker.deploy_run({
            "run_user": user,
            "target_dir": str(spa_dir),
            "source_type": "upload",
            "remote_archive": str(spa_tgz),
            "strip_root": True,
            "project_type": "spa",
            "package_manager": "npm",
            "runtime_mode": "none",
            "build_cmd": "npm run build",
            "output_dir": "dist",
            "service_name": "zm-app-spa-test",
        })
        assert Path(res_spa["serve_dir"], "index.html").read_text() == "<div id=app>SPA</div>"
        nginx_spa = vps_worker.website_config("spa.example.test", 80, deploy_service.build_nginx_site_spec(
            {"nginx_domain": "spa.example.test", "project_type": "spa", "runtime_mode": "none", "output_dir": "dist"},
            res_spa,
        ))
        assert "try_files $uri $uri/ /index.html;" in nginx_spa

    # 3. Node.js API (existing dir, chained build_cmd using $PORT across &&, real HTTP check via .zm-run.py)
    if shutil.which("node"):
        node_dir = tmp_path / "app-node"
        node_dir.mkdir()
        (node_dir / "package.json").write_text(json.dumps({"name": "node-e2e", "scripts": {"start": "node server.js"}}))
        (node_dir / "server.js").write_text(
            'const http=require("http");const p=Number(process.env.PORT);'
            'http.createServer((req,res)=>{res.writeHead(200);res.end("NODE_OK:"+process.env.API_SECRET+":"+p);}).listen(p,"127.0.0.1");'
        )
        node_port = _reserve_free_port()
        monkeypatch.setattr(deploy_worker, "start_runtime", lambda p, td, u, sec: _mock_pm2_write(td, p["start_cmd"], p["port"], u))
        deploy_worker.deploy_run({
            "run_user": user,
            "target_dir": str(node_dir),
            "source_type": "existing",
            "project_type": "node_ssr",
            "package_manager": "npm",
            "runtime_mode": "pm2",
            "build_cmd": "echo step1 && echo \"$PORT\" > .built-port",
            "start_cmd": "node server.js",
            "port": node_port,
            "env_content": "API_SECRET=node_env_pass_99",
            "service_name": "zm-app-node-test",
        })
        assert (node_dir / ".built-port").read_text().strip() == str(node_port)
        body = _run_zm_runner_and_fetch(node_dir / ".zm-run.py", node_port, f"NODE_OK:node_env_pass_99:{node_port}")
        assert f"NODE_OK:node_env_pass_99:{node_port}" in body

    # 4. Bun / Web Dev Server via plain .tar upload (simulating folder tar) + real HTTP check
    if shutil.which("bun") or Path.home().joinpath(".bun/bin/bun").is_file():
        bun_tar = tmp_path / "bun-dev.tar"
        with tarfile.open(bun_tar, "w") as tar:
            files = {
                "dev-folder/package.json": json.dumps({"scripts": {"dev": "bun server.ts"}}).encode(),
                "dev-folder/server.ts": (
                    b'const p = Number(Bun.env.PORT);\n'
                    b'Bun.serve({hostname:"127.0.0.1",port:p,fetch(){return new Response("BUN_OK:"+Bun.env.DEV_KEY+":"+p);}});\n'
                ),
            }
            for name, data in files.items():
                ti = tarfile.TarInfo(name)
                ti.size = len(data)
                tar.addfile(ti, io.BytesIO(data))
        bun_dir = tmp_path / "app-bun"
        bun_port = _reserve_free_port()
        monkeypatch.setattr(deploy_worker, "start_runtime", lambda p, td, u, sec: _mock_pm2_write(td, p["start_cmd"], p["port"], u))
        deploy_worker.deploy_run({
            "run_user": user,
            "target_dir": str(bun_dir),
            "source_type": "upload",
            "remote_archive": str(bun_tar),
            "strip_root": True,
            "project_type": "web_dev",
            "package_manager": "bun",
            "runtime_mode": "pm2",
            "start_cmd": "bun server.ts",
            "port": bun_port,
            "env_content": "DEV_KEY=bun_hot_77",
            "service_name": "zm-app-bun-test",
        })
        body = _run_zm_runner_and_fetch(bun_dir / ".zm-run.py", bun_port, f"BUN_OK:bun_hot_77:{bun_port}")
        assert f"BUN_OK:bun_hot_77:{bun_port}" in body

    # 5. Python (.venv auto-create + real HTTP server via .venv/bin/python)
    py_dir = tmp_path / "app-python"
    py_dir.mkdir()
    (py_dir / "main.py").write_text(
        "import http.server, os\n"
        "class H(http.server.BaseHTTPRequestHandler):\n"
        "    def do_GET(self):\n"
        "        self.send_response(200); self.end_headers()\n"
        "        self.wfile.write(f\"PY_OK:{os.environ['PY_SECRET']}:{os.environ['PORT']}\".encode())\n"
        "    def log_message(self, *a): pass\n"
        "http.server.HTTPServer(('127.0.0.1', int(os.environ['PORT'])), H).serve_forever()\n"
    )
    py_port = _reserve_free_port()
    monkeypatch.setattr(deploy_worker, "start_runtime", lambda p, td, u, sec: _mock_pm2_write(td, p["start_cmd"], p["port"], u))
    deploy_worker.deploy_run({
        "run_user": user,
        "target_dir": str(py_dir),
        "source_type": "existing",
        "project_type": "python",
        "package_manager": "pip",
        "runtime_mode": "pm2",
        "install_cmd": ".venv/bin/python -c \"import sys; assert sys.prefix != sys.base_prefix\"",
        "start_cmd": ".venv/bin/python main.py",
        "port": py_port,
        "env_content": "PY_SECRET=py_venv_42",
        "service_name": "zm-app-py-test",
    })
    assert (py_dir / ".venv" / "bin" / "python").is_file()
    body = _run_zm_runner_and_fetch(py_dir / ".zm-run.py", py_port, f"PY_OK:py_venv_42:{py_port}")
    assert f"PY_OK:py_venv_42:{py_port}" in body

    # 6. MkDocs static project auto-creates .venv even though project_type == "static"
    mk_dir = tmp_path / "app-mkdocs"
    mk_dir.mkdir()
    (mk_dir / "mkdocs.yml").write_text("site_name: Demo\n")
    monkeypatch.undo()
    monkeypatch.setattr(deploy_worker, "chown_recursive", lambda *a, **k: None)
    res_mk = deploy_worker.deploy_run({
        "run_user": user,
        "target_dir": str(mk_dir),
        "source_type": "existing",
        "project_type": "static",
        "package_manager": "pip",
        "runtime_mode": "none",
        "install_cmd": ".venv/bin/python -c \"import pathlib; pathlib.Path('.venv-ready').write_text('ok')\"",
        "build_cmd": ".venv/bin/python -c \"import pathlib; pathlib.Path('site').mkdir(exist_ok=True); pathlib.Path('site/index.html').write_text('<h1>Docs</h1>')\"",
        "output_dir": "site",
        "service_name": "zm-app-mkdocs-test",
    })
    assert (mk_dir / ".venv-ready").read_text() == "ok"
    assert Path(res_mk["serve_dir"], "index.html").read_text() == "<h1>Docs</h1>"

    # 7. Go real compilation + native binary HTTP execution
    if shutil.which("go"):
        go_dir = tmp_path / "app-go"
        go_dir.mkdir()
        (go_dir / "go.mod").write_text("module example.com/zmgo\n\ngo 1.21\n")
        (go_dir / "main.go").write_text(
            'package main\n'
            'import ("fmt"; "net/http"; "os")\n'
            'func main() {\n'
            '  p := os.Getenv("PORT"); sec := os.Getenv("GO_SEC")\n'
            '  http.HandleFunc("/health", func(w http.ResponseWriter, r *http.Request) { fmt.Fprintf(w, "GO_OK:%s:%s", sec, p) })\n'
            '  _ = http.ListenAndServe("127.0.0.1:"+p, nil)\n'
            '}\n'
        )
        go_port = _reserve_free_port()
        monkeypatch.setattr(deploy_worker, "start_runtime", lambda p, td, u, sec: _mock_pm2_write(td, p["start_cmd"], p["port"], u))
        deploy_worker.deploy_run({
            "run_user": user,
            "target_dir": str(go_dir),
            "source_type": "existing",
            "project_type": "go",
            "package_manager": "go",
            "runtime_mode": "pm2",
            "build_cmd": "go build -o .zm-app-bin .",
            "start_cmd": "./.zm-app-bin",
            "port": go_port,
            "env_content": "GO_SEC=golang_bin_88",
            "service_name": "zm-app-go-test",
        })
        assert (go_dir / ".zm-app-bin").is_file()
        body = _run_zm_runner_and_fetch(go_dir / ".zm-run.py", go_port, f"GO_OK:golang_bin_88:{go_port}")
        assert f"GO_OK:golang_bin_88:{go_port}" in body

    # 8. Ruby real HTTP server via .zm-run.py
    if shutil.which("ruby"):
        rb_dir = tmp_path / "app-ruby"
        rb_dir.mkdir()
        (rb_dir / "Gemfile").write_text('source "https://rubygems.org"\n')
        (rb_dir / "app.rb").write_text(
            "require 'socket'\n"
            "port = ENV['PORT'].to_i\n"
            "srv = TCPServer.new('127.0.0.1', port)\n"
            "loop do\n"
            "  c = srv.accept\n"
            "  body = \"RUBY_OK:#{ENV['RB_SEC']}:#{port}\"\n"
            "  c.write(\"HTTP/1.1 200 OK\\r\\nContent-Length: #{body.bytesize}\\r\\n\\r\\n#{body}\")\n"
            "  c.close\n"
            "end\n"
        )
        rb_port = _reserve_free_port()
        monkeypatch.setattr(deploy_worker, "start_runtime", lambda p, td, u, sec: _mock_pm2_write(td, p["start_cmd"], p["port"], u))
        deploy_worker.deploy_run({
            "run_user": user,
            "target_dir": str(rb_dir),
            "source_type": "existing",
            "project_type": "ruby",
            "package_manager": "bundler",
            "runtime_mode": "pm2",
            "start_cmd": "ruby app.rb",
            "port": rb_port,
            "env_content": "RB_SEC=ruby_live_55",
            "service_name": "zm-app-ruby-test",
        })
        body = _run_zm_runner_and_fetch(rb_dir / ".zm-run.py", rb_port, f"RUBY_OK:ruby_live_55:{rb_port}")
        assert f"RUBY_OK:ruby_live_55:{rb_port}" in body


def test_real_git_http_clone_pull_and_preserve_paths(tmp_path, monkeypatch):
    import functools
    import getpass
    import http.server
    import subprocess as sp
    import threading

    user = getpass.getuser()
    monkeypatch.setattr(deploy_worker, "chown_recursive", lambda *a, **k: None)

    # Create bare repo + working repo, commit v1
    srv_root = tmp_path / "git-http"
    srv_root.mkdir()
    bare = srv_root / "demo.git"
    work = tmp_path / "work"
    sp.run(["git", "init", "--bare", "-b", "main", str(bare)], check=True)
    sp.run(["git", "clone", str(bare), str(work)], check=True)
    sp.run(["git", "-C", str(work), "config", "user.email", "test@example.com"], check=True)
    sp.run(["git", "-C", str(work), "config", "user.name", "Test"], check=True)
    (work / "index.html").write_text("<h1>Git V1</h1>")
    sp.run(["git", "-C", str(work), "add", "."], check=True)
    sp.run(["git", "-C", str(work), "commit", "-m", "v1 commit"], check=True)
    sp.run(["git", "-C", str(work), "push", "origin", "main"], check=True)
    sp.run(["git", "--git-dir", str(bare), "update-server-info"], check=True)

    class QuietHandler(http.server.SimpleHTTPRequestHandler):
        def log_message(self, *args):
            pass

    handler = functools.partial(QuietHandler, directory=str(srv_root))
    httpd = http.server.ThreadingHTTPServer(("127.0.0.1", 0), handler)
    port = httpd.server_address[1]
    thread = threading.Thread(target=httpd.serve_forever, daemon=True)
    thread.start()

    try:
        target = tmp_path / "deployed-git-static"
        res1 = deploy_worker.deploy_run({
            "run_user": user,
            "target_dir": str(target),
            "source_type": "git",
            "git_url": f"http://127.0.0.1:{port}/demo.git",
            "git_branch": "main",
            "shallow": False,
            "clean_git": True,
            "project_type": "static",
            "package_manager": "none",
            "runtime_mode": "none",
            "output_dir": ".",
            "env_content": "APP_MODE=git_v1",
            "preserve_paths": [".env", "uploads"],
            "service_name": "zm-app-git-http",
        })
        assert (target / "index.html").read_text() == "<h1>Git V1</h1>"
        assert (target / ".env").read_text() == "APP_MODE=git_v1\n"
        assert res1["commit"] and res1["commit_message"] == "v1 commit"

        # Add user-uploaded persistent file and push v2 upstream
        (target / "uploads").mkdir()
        (target / "uploads" / "avatar.txt").write_text("keep-me")
        (work / "index.html").write_text("<h1>Git V2</h1>")
        sp.run(["git", "-C", str(work), "commit", "-am", "v2 commit"], check=True)
        sp.run(["git", "-C", str(work), "push", "origin", "main"], check=True)
        sp.run(["git", "--git-dir", str(bare), "update-server-info"], check=True)

        res2 = deploy_worker.deploy_run({
            "run_user": user,
            "target_dir": str(target),
            "source_type": "git",
            "git_url": f"http://127.0.0.1:{port}/demo.git",
            "git_branch": "main",
            "shallow": False,
            "clean_git": True,
            "project_type": "static",
            "package_manager": "none",
            "runtime_mode": "none",
            "output_dir": ".",
            "manage_env": False,
            "preserve_paths": [".env", "uploads"],
            "service_name": "zm-app-git-http",
        })
        assert (target / "index.html").read_text() == "<h1>Git V2</h1>"
        assert (target / "uploads" / "avatar.txt").read_text() == "keep-me"
        assert (target / ".env").read_text() == "APP_MODE=git_v1\n"
        assert res2["commit_message"] == "v2 commit"

        # Switch branch on redeploy (tests FETCH_HEAD handling)
        sp.run(["git", "-C", str(work), "checkout", "-b", "release"], check=True)
        (work / "index.html").write_text("<h1>Git Release</h1>")
        sp.run(["git", "-C", str(work), "commit", "-am", "release commit"], check=True)
        sp.run(["git", "-C", str(work), "push", "origin", "release"], check=True)
        sp.run(["git", "--git-dir", str(bare), "update-server-info"], check=True)

        res3 = deploy_worker.deploy_run({
            "run_user": user,
            "target_dir": str(target),
            "source_type": "git",
            "git_url": f"http://127.0.0.1:{port}/demo.git",
            "git_branch": "release",
            "shallow": False,
            "clean_git": True,
            "project_type": "static",
            "package_manager": "none",
            "runtime_mode": "none",
            "output_dir": ".",
            "manage_env": False,
            "preserve_paths": [".env", "uploads"],
            "service_name": "zm-app-git-http",
        })
        assert (target / "index.html").read_text() == "<h1>Git Release</h1>"
        assert (target / "uploads" / "avatar.txt").read_text() == "keep-me"
        assert res3["commit_message"] == "release commit"
    finally:
        httpd.shutdown()
        httpd.server_close()


def test_all_15_project_types_api_nginx_and_ufw(tmp_path, monkeypatch):
    import getpass
    import apps.vps_manager.backend.app as module
    from apps.vps_manager.backend import worker as vps_worker

    # Verify [[bin]] priority for Rust Cargo.toml
    cargo_bin_dir = tmp_path / "cargo-custom-bin"
    cargo_bin_dir.mkdir()
    (cargo_bin_dir / "Cargo.toml").write_text('[package]\nname = "my-lib"\n[[bin]]\nname = "api-bin"\n[dependencies]\nactix-web = "4"\n')
    assert deploy_worker.detect_from_files(cargo_bin_dir)["start_cmd"] == "./target/release/api-bin"

    # Verify Systemd unit generation for compiled & runtime ecosystems
    user = getpass.getuser()
    for sname, cmd, port in (
        ("zm-app-rust-1", "./target/release/api-bin", 8080),
        ("zm-app-java-1", "java -jar app.jar", 8080),
        ("zm-app-dotnet-1", "dotnet .zm-publish/Api.dll --urls http://127.0.0.1:${PORT:-5000}", 5000),
        ("zm-app-ruby-1", "bundle exec puma -b tcp://127.0.0.1:${PORT:-3000}", 3000),
        ("zm-app-deno-1", "deno task start", 8000),
    ):
        unit = deploy_worker.build_systemd_unit(sname, "Multi", tmp_path, cmd, port, user)
        assert f"WorkingDirectory={tmp_path}" in unit
        assert f"Environment=PORT={port}" in unit
        assert f"exec {cmd}" in unit

    fw_changes = []
    sites_created = []

    def fake_worker(machine, action, params, emit):
        if action == "install":
            return {"packages": params["packages"]}
        if action == "deploy-run":
            return {"target_dir": params["target_dir"], "run_user": "root", "commit": "", "commit_message": ""}
        if action == "inventory":
            return {"sites": [], "php_sockets": ["/run/php/php8.3-fpm.sock"]}
        if action == "site":
            sites_created.extend(params.get("websites") or [])
            return {"websites": [w["domain"] for w in params.get("websites") or []]}
        if action == "deploy-status":
            return {"statuses": {}}
        if action == "fw-info":
            return {"ufw_installed": True, "ufw": {"installed": True, "active": True, "rules": []}, "ssh_ports": [22], "oracle": {"detected": False}, "host_blocks": False, "host_open_ports": []}
        if action in {"fw-ufw", "fw-host"}:
            fw_changes.append({"port": params["port"], "op": params["op"]})
            return {"results": [{"layer": "ufw", "proto": "tcp", "status": "created", "detail": "ok"}]}
        return {"ok": True}

    def fake_fw_run_change(machine, store, ident, req, fw_cb, emit):
        fw_changes.append(req)
        return {"ok": True}

    monkeypatch.setattr(module, "worker", fake_worker)
    monkeypatch.setattr(module.firewall_service, "run_change", fake_fw_run_change)

    cases = [
        ("static", "none", "none", ".", 80, False),
        ("spa", "npm", "none", "dist", 80, False),
        ("node_ssr", "pnpm", "pm2", ".", 3000, True),
        ("web_dev", "bun", "systemd", ".", 5173, False),
        ("docker_compose", "none", "docker_compose", ".", 8080, False),
        ("dockerfile", "none", "dockerfile", ".", 3000, False),
        ("python", "pip", "systemd", ".", 8000, False),
        ("php", "composer", "none", "public", 80, False),
        ("go", "go", "systemd", ".", 8080, False),
        ("rust", "cargo", "systemd", ".", 8080, True),
        ("java", "maven", "systemd", ".", 8080, False),
        ("dotnet", "dotnet", "systemd", ".", 5000, False),
        ("ruby", "bundler", "systemd", ".", 3000, False),
        ("deno", "deno", "systemd", ".", 8000, False),
        ("custom", "none", "systemd", ".", 9000, False),
    ]

    with TestClient(create_app(tmp_path / "data"), base_url="http://127.0.0.1", headers={"X-MongoDB-Manager": "1"}) as client:
        auth = client.post("/api/auth/setup", json={"username": "operator", "password": "fixture-pass"}).json()
        headers = {"X-CSRF-Token": auth["csrf"]}
        ident = client.post("/api/vps/machines", json={"name": "AllTypesVPS", "mode": "local"}, headers=headers).json()["id"]

        for idx, (pt, pm, rt, out_dir, port, open_fw) in enumerate(cases):
            domain_slug = pt.replace("_", "-")
            res = client.post(
                f"/api/vps/machines/{ident}/apps",
                headers=headers,
                json={
                    "name": f"app-{pt}",
                    "target_dir": f"/var/www/app-{pt}",
                    "source_type": "existing",
                    "project_type": pt,
                    "package_manager": pm,
                    "runtime_mode": rt,
                    "start_cmd": "echo start" if rt in {"pm2", "systemd"} else "",
                    "output_dir": out_dir,
                    "port": port,
                    "container_port": port,
                    "public_port": False,
                    "open_firewall": open_fw,
                    "nginx_domain": f"{domain_slug}.example.test",
                    "auto_install_tools": True,
                },
            )
            assert res.status_code == 202, f"Failed for {pt}: {res.text}"
            jid = res.json()["id"]
            for _ in range(100):
                job = client.get(f"/api/vps/jobs/{jid}").json()
                if job["status"] in {"succeeded", "failed"}:
                    break
                time.sleep(0.02)
            assert job["status"] == "succeeded", f"Job failed for {pt}: {job}"

        assert len(sites_created) == len(cases)
        # Validate every generated Nginx site spec parses through worker.website_config without raising
        for site in sites_created:
            conf = vps_worker.website_config(site["domain"], site["port"], site)
            assert f"server_name {site['domain']};" in conf
        php_site = next(s for s in sites_created if s["domain"] == "php.example.test")
        assert php_site["kind"] == "PHP"
        assert php_site["backend"] == "unix:/run/php/php8.3-fpm.sock"
        # Verify open_firewall fired for PM2 & Systemd even when public_port=False
        opened_ports = sorted(c["port"] for c in fw_changes if c["port"] not in {"80", "443"})
        assert opened_ports == ["3000", "8080"]


def test_real_yarn_build_and_http_serve(tmp_path, monkeypatch):
    import getpass
    import shutil

    if not shutil.which("node") or not (shutil.which("yarn") or Path.home().joinpath(".bun/bin/yarn").is_file()):
        pytest.skip("yarn or node not installed")

    user = getpass.getuser()
    monkeypatch.setattr(deploy_worker, "chown_recursive", lambda *a, **k: None)
    monkeypatch.setattr(
        deploy_worker,
        "start_runtime",
        lambda p, td, u, sec: {"runtime": "pm2", "runner": str(deploy_worker.write_pm2_runner(td, p["start_cmd"], p["port"], u))},
    )

    yarn_dir = tmp_path / "app-yarn"
    yarn_dir.mkdir()
    (yarn_dir / "package.json").write_text(json.dumps({
        "name": "yarn-e2e",
        "scripts": {
            "build": "node -e 'require(\"fs\").writeFileSync(\".yarn-built\", process.env.PORT)'",
            "start": "node server.js",
        },
    }))
    (yarn_dir / "yarn.lock").write_text("# yarn lockfile v1\n")
    (yarn_dir / "server.js").write_text(
        'const http=require("http");const p=Number(process.env.PORT);'
        'http.createServer((req,res)=>{res.writeHead(200);res.end("YARN_OK:"+process.env.YARN_KEY+":"+p);}).listen(p,"127.0.0.1");'
    )
    det = deploy_worker.detect_from_files(yarn_dir)
    assert det["package_manager"] == "yarn"
    assert det["build_cmd"] == "yarn run build"

    y_port = _reserve_free_port()
    deploy_worker.deploy_run({
        "run_user": user,
        "target_dir": str(yarn_dir),
        "source_type": "existing",
        "project_type": "node_ssr",
        "package_manager": "yarn",
        "runtime_mode": "pm2",
        "build_cmd": "yarn run build",
        "start_cmd": "yarn run start",
        "port": y_port,
        "env_content": "YARN_KEY=yarn_live_31",
        "service_name": "zm-app-yarn-test",
    })
    assert (yarn_dir / ".yarn-built").read_text().strip() == str(y_port)
    body = _run_zm_runner_and_fetch(yarn_dir / ".zm-run.py", y_port, f"YARN_OK:yarn_live_31:{y_port}")
    assert f"YARN_OK:yarn_live_31:{y_port}" in body


def test_real_local_subprocess_worker_ipc_end_to_end(tmp_path, monkeypatch):
    import shutil
    from shared.manager_core import transport

    if not shutil.which("node"):
        pytest.skip("node not installed")

    # Let transport launch deploy_worker.py directly as current user on local machine without sudo -n
    monkeypatch.setattr(transport.os, "geteuid", lambda: 0)

    zip_src = tmp_path / "spa-bundle.zip"
    _make_zip(zip_src, {
        "frontend-app/package.json": json.dumps({"dependencies": {"vite": "6.0.0"}, "scripts": {"build": "node build.js"}}).encode(),
        "frontend-app/build.js": b'const fs=require("fs");fs.mkdirSync("dist",{recursive:true});fs.writeFileSync("dist/index.html","<h1>IPC Real Deploy</h1>");',
    })
    target_dir = tmp_path / "ipc-target"

    with TestClient(create_app(tmp_path / "data"), base_url="http://127.0.0.1", headers={"X-MongoDB-Manager": "1"}) as client:
        auth = client.post("/api/auth/setup", json={"username": "operator", "password": "fixture-pass"}).json()
        headers = {"X-CSRF-Token": auth["csrf"]}
        ident = client.post("/api/vps/machines", json={"name": "LocalRealWorker", "mode": "local"}, headers=headers).json()["id"]

        up = client.post(
            "/api/vps/deploy/uploads?filename=spa-bundle.zip&final=true",
            headers={**headers, "Content-Type": "application/octet-stream"},
            content=zip_src.read_bytes(),
        )
        assert up.status_code == 200
        upload_id = up.json()["id"]

        create_res = client.post(
            f"/api/vps/machines/{ident}/apps",
            headers=headers,
            json={
                "name": "ipc-spa",
                "target_dir": str(target_dir),
                "source_type": "upload",
                "upload_id": upload_id,
                "strip_root": True,
                "project_type": "spa",
                "package_manager": "npm",
                "runtime_mode": "none",
                "install_cmd": "",
                "build_cmd": "npm run build",
                "output_dir": "dist",
                "env_content": "VITE_API=https://api.example.test",
                "nginx_domain": "",
                "auto_install_tools": False,
            },
        )
        assert create_res.status_code == 202
        job_id = create_res.json()["id"]
        app_id = create_res.json()["app"]["id"]

        for _ in range(150):
            job = client.get(f"/api/vps/jobs/{job_id}").json()
            if job["status"] in {"succeeded", "failed"}:
                break
            time.sleep(0.05)
        assert job["status"] == "succeeded", job
        assert (target_dir / "dist" / "index.html").read_text() == "<h1>IPC Real Deploy</h1>"
        assert (target_dir / ".env").read_text() == "VITE_API=https://api.example.test\n"

        # Real deploy-inspect through transport.run_worker subprocess
        insp = client.get(f"/api/vps/machines/{ident}/deploy/inspect", params={"path": str(target_dir)})
        assert insp.status_code == 200
        insp_data = insp.json()
        assert insp_data["is_dir"] is True
        assert insp_data["has_env"] is True
        assert insp_data["suggestion"]["framework"] == "Vite SPA"
        assert insp_data["tools"]["node"]

        # Real deploy-status through transport.run_worker subprocess
        listing = client.get(f"/api/vps/machines/{ident}/apps")
        assert listing.status_code == 200
        apps_list = listing.json()["apps"]
        assert len(apps_list) == 1
        assert apps_list[0]["live"]["state"] == "ready"
        assert str(target_dir / "dist") in apps_list[0]["live"]["detail"]

        # Real deploy-remove with delete_files=True through transport.run_worker subprocess
        rem = client.request("DELETE", f"/api/vps/apps/{app_id}", headers=headers, json={"delete_files": True})
        assert rem.status_code == 202
        rem_jid = rem.json()["id"]
        for _ in range(150):
            rjob = client.get(f"/api/vps/jobs/{rem_jid}").json()
            if rjob["status"] in {"succeeded", "failed"}:
                break
            time.sleep(0.05)
        assert rjob["status"] == "succeeded"
        assert not target_dir.exists()


def test_probe_used_ports_and_api_port_visibility(tmp_path, monkeypatch):
    import socket
    import subprocess as sp
    import apps.vps_manager.backend.app as module

    # 1. Verify Linux `ss -H -ltnp` parsing
    ss_out = (
        'LISTEN 0 4096 127.0.0.1:3000 0.0.0.0:* users:(("node",pid=101,fd=20))\n'
        'LISTEN 0 511 *:80 0.0.0.0:* users:(("nginx",pid=102,fd=6))\n'
        'LISTEN 0 4096 [::1]:8080 [::]:* users:(("axum_gateway",pid=103,fd=12))\n'
    )
    monkeypatch.setattr(deploy_worker.shutil, "which", lambda cmd: "/usr/bin/ss" if cmd == "ss" else None)
    monkeypatch.setattr(deploy_worker.subprocess, "run", lambda *a, **k: sp.CompletedProcess(a[0], 0, ss_out, ""))
    parsed_ss = deploy_worker.probe_used_ports()
    assert parsed_ss == [
        {"port": 80, "process": "nginx"},
        {"port": 3000, "process": "node"},
        {"port": 8080, "process": "axum_gateway"},
    ]

    # 2. Real listening socket probe on host (without mocking)
    monkeypatch.undo()
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as srv:
        srv.bind(("127.0.0.1", 0))
        srv.listen(1)
        bound_port = int(srv.getsockname()[1])
        live_ports = {item["port"] for item in deploy_worker.probe_used_ports()}
        if deploy_worker.shutil.which("ss") or deploy_worker.shutil.which("lsof"):
            assert bound_port in live_ports

    # 3. API returns used_ports from both /apps (even when apps == []) and /deploy/inspect
    def fake_worker(machine, action, params, emit):
        if action == "deploy-status":
            return {"statuses": {}, "used_ports": [{"port": 3000, "process": "node"}, {"port": 27017, "process": "mongod"}]}
        if action == "deploy-inspect":
            return {
                "exists": False,
                "is_dir": False,
                "empty": True,
                "is_git": False,
                "git_remote": "",
                "git_branch": "",
                "git_commit": "",
                "has_env": False,
                "tools": {"git": "2.43.0"},
                "used_ports": [{"port": 3000, "process": "node"}, {"port": 8080, "process": "cargo-app"}],
                "suggestion": None,
            }
        return {"ok": True}

    monkeypatch.setattr(module, "worker", fake_worker)
    with TestClient(create_app(tmp_path / "data"), base_url="http://127.0.0.1", headers={"X-MongoDB-Manager": "1"}) as client:
        auth = client.post("/api/auth/setup", json={"username": "operator", "password": "fixture-pass"}).json()
        headers = {"X-CSRF-Token": auth["csrf"]}
        ident = client.post("/api/vps/machines", json={"name": "PortVPS", "mode": "local"}, headers=headers).json()["id"]

        apps_res = client.get(f"/api/vps/machines/{ident}/apps")
        assert apps_res.status_code == 200
        assert apps_res.json()["used_ports"] == [{"port": 3000, "process": "node"}, {"port": 27017, "process": "mongod"}]

        insp_res = client.get(f"/api/vps/machines/{ident}/deploy/inspect", params={"path": ""})
        assert insp_res.status_code == 200
        assert {"port": 8080, "process": "cargo-app"} in insp_res.json()["used_ports"]


def test_real_upload_zip_and_browser_folder_tar_deploy_and_run_app(tmp_path, monkeypatch):
    import getpass
    import re
    import shutil
    import subprocess as sp
    import sys
    from shared.manager_core import transport
    import apps.vps_manager.backend.app as module

    user = getpass.getuser()

    if not shutil.which("node"):
        pytest.skip("node not installed")

    # 1. Generate real folder .tar using the exact JS buildTarBlobFromFiles implementation from deploy.js
    deploy_js_path = Path(__file__).resolve().parents[1] / "frontend" / "deploy.js"
    js_src = deploy_js_path.read_text(encoding="utf-8")
    m = re.search(
        r"function deployEncodeUtf8[\s\S]*?return \{blob: new Blob\(chunks, \{type: 'application/x-tar'\}\), fileCount: kept\};\n\}",
        js_src,
    )
    assert m, "buildTarBlobFromFiles snippet not found in deploy.js"

    server_js_v1 = (
        'const http = require("http");\n'
        'const fs = require("fs");\n'
        'const port = Number(process.env.PORT);\n'
        'const title = process.env.APP_TITLE || "MissingTitle";\n'
        'const deepTxt = fs.readFileSync("sub_' + ("x" * 95) + '/deep.txt", "utf8");\n'
        'const utfTxt = fs.readFileSync("tài-liệu/ghi-chú.txt", "utf8");\n'
        'http.createServer((req, res) => {\n'
        '  if (req.url === "/api/status") {\n'
        '    res.writeHead(200, {"Content-Type": "application/json"});\n'
        '    return res.end(JSON.stringify({ok: true, title, deepTxt, utfTxt, port}));\n'
        '  }\n'
        '  res.writeHead(200, {"Content-Type": "text/html; charset=utf-8"});\n'
        '  res.end("<h1>Uploaded Folder Live: " + title + "</h1>");\n'
        '}).listen(port, "127.0.0.1");\n'
    )
    pkg_json = json.dumps({
        "name": "folder-live-demo",
        "dependencies": {"express": "^4.19.0"},
        "scripts": {"start": "node server.js"},
    })
    node_script = (
        f"const vt = (a, b) => a;\n{m.group(0)}\n"
        "(async () => {\n"
        "  const files = [\n"
        f"    {{ name: 'package.json', webkitRelativePath: 'my-folder-web/package.json', arrayBuffer: async () => Buffer.from({json.dumps(pkg_json)}) }},\n"
        f"    {{ name: 'server.js', webkitRelativePath: 'my-folder-web/server.js', arrayBuffer: async () => Buffer.from({json.dumps(server_js_v1)}) }},\n"
        "    { name: '.env.example', webkitRelativePath: 'my-folder-web/.env.example', arrayBuffer: async () => Buffer.from('APP_TITLE=DemoFolderApp\\n') },\n"
        "    { name: 'deep.txt', webkitRelativePath: 'my-folder-web/sub_" + ("x" * 95) + "/deep.txt', arrayBuffer: async () => Buffer.from('deep-ok') },\n"
        "    { name: 'ghi-chú.txt', webkitRelativePath: 'my-folder-web/tài-liệu/ghi-chú.txt', arrayBuffer: async () => Buffer.from('utf8-ok') },\n"
        "    { name: 'junk.js', webkitRelativePath: 'my-folder-web/node_modules/pkg/index.js', arrayBuffer: async () => Buffer.from('skip') },\n"
        "    { name: 'HEAD', webkitRelativePath: 'my-folder-web/.git/HEAD', arrayBuffer: async () => Buffer.from('skip') },\n"
        "  ];\n"
        "  const out = await buildTarBlobFromFiles(files, true);\n"
        "  process.stdout.write(Buffer.from(await out.blob.arrayBuffer()));\n"
        "})();\n"
    )
    proc = sp.run(["node", "-e", node_script], capture_output=True, check=True)
    folder_tar_bytes = proc.stdout

    # 2. Build Rust ZIP archive to verify upload auto-detect on .zip as well
    rust_zip = tmp_path / "rust-up.zip"
    _make_zip(rust_zip, {
        "rust-svc/Cargo.toml": b'[package]\nname = "zip-axum"\n[dependencies]\naxum = "0.8"\n',
        "rust-svc/src/main.rs": b"fn main() {}\n",
    })

    monkeypatch.setattr(transport.os, "geteuid", lambda: 0)
    monkeypatch.setattr(
        deploy_worker,
        "start_runtime",
        lambda p, td, u, sec: {"runtime": "pm2", "runner": str(deploy_worker.write_pm2_runner(td, p["start_cmd"], p["port"], u))},
    )

    # Real deploy-worker runner script executes sync_source + start_cmd -> writes .zm-run.py without requiring pm2 daemon on macOS
    real_worker_fn = module.worker

    def local_worker_no_pm2(machine, action, params, emit):
        if action == "deploy-run":
            app_params = dict(params)
            app_params.setdefault("login_user", user)
            return deploy_worker.deploy_run(app_params)
        if action == "deploy-status":
            return {"statuses": {a["id"]: {"state": "running", "detail": "Live test"} for a in params["apps"]}, "used_ports": []}
        return real_worker_fn(machine, action, params, emit)

    monkeypatch.setattr(module, "worker", local_worker_no_pm2)

    target_dir = tmp_path / "uploaded-folder-live"
    app_port = _reserve_free_port()

    with TestClient(create_app(tmp_path / "data"), base_url="http://127.0.0.1", headers={"X-MongoDB-Manager": "1"}) as client:
        auth = client.post("/api/auth/setup", json={"username": "operator", "password": "fixture-pass"}).json()
        headers = {"X-CSRF-Token": auth["csrf"]}
        ident = client.post("/api/vps/machines", json={"name": "UploadHost", "mode": "local"}, headers=headers).json()["id"]

        # Verify ZIP upload auto-detection on Rust archive
        up_rust = client.post(
            "/api/vps/deploy/uploads?filename=rust-up.zip&final=true",
            headers={**headers, "Content-Type": "application/octet-stream"},
            content=rust_zip.read_bytes(),
        )
        assert up_rust.status_code == 200
        rust_info = up_rust.json()
        assert rust_info["has_single_root"] is True and rust_info["single_root"] == "rust-svc"
        assert rust_info["suggestion"]["project_type"] == "rust"
        assert rust_info["suggestion"]["framework"] == "Rust (Axum)"

        # Chunked upload of the browser-generated folder TAR (2 parts)
        mid = len(folder_tar_bytes) // 2
        c1 = client.post(
            "/api/vps/deploy/uploads?filename=folder-upload.tar&upload_id=upfolder1&offset=0&final=false",
            headers={**headers, "Content-Type": "application/octet-stream"},
            content=folder_tar_bytes[:mid],
        )
        assert c1.status_code == 200
        c2 = client.post(
            f"/api/vps/deploy/uploads?filename=folder-upload.tar&upload_id=upfolder1&offset={mid}&final=true",
            headers={**headers, "Content-Type": "application/octet-stream"},
            content=folder_tar_bytes[mid:],
        )
        assert c2.status_code == 200
        folder_info = c2.json()
        assert folder_info["file_count"] == 5  # skipped node_modules and .git
        assert folder_info["single_root"] == "my-folder-web"
        assert folder_info["suggestion"]["framework"] == "Express"
        assert folder_info["suggestion"]["env_example_keys"] == ["APP_TITLE"]

        # Deploy uploaded folder app via API
        dep = client.post(
            f"/api/vps/machines/{ident}/apps",
            headers=headers,
            json={
                "name": "uploaded-folder-app",
                "target_dir": str(target_dir),
                "source_type": "upload",
                "upload_id": folder_info["id"],
                "strip_root": True,
                "project_type": folder_info["suggestion"]["project_type"],
                "package_manager": folder_info["suggestion"]["package_manager"],
                "runtime_mode": "pm2",
                "start_cmd": "node server.js",
                "port": app_port,
                "env_content": "APP_TITLE=LiveFolderV1",
                "auto_install_tools": False,
            },
        )
        assert dep.status_code == 202
        jid = dep.json()["id"]
        app_id = dep.json()["app"]["id"]
        for _ in range(100):
            job = client.get(f"/api/vps/jobs/{jid}").json()
            if job["status"] in {"succeeded", "failed"}:
                break
            time.sleep(0.02)
        assert job["status"] == "succeeded", job
        assert not (target_dir / "node_modules").exists()
        assert not (target_dir / ".git").exists()

        # Actually launch the deployed app from uploaded folder & test HTTP HTML + API endpoints
        import urllib.request

        proc_srv = sp.Popen([sys.executable, str(target_dir / ".zm-run.py")], cwd="/", stdout=sp.PIPE, stderr=sp.STDOUT, start_new_session=True)
        try:
            html_body = ""
            api_json = {}
            for _ in range(80):
                try:
                    with urllib.request.urlopen(f"http://127.0.0.1:{app_port}/", timeout=0.5) as r:
                        html_body = r.read().decode("utf-8")
                    with urllib.request.urlopen(f"http://127.0.0.1:{app_port}/api/status", timeout=0.5) as r2:
                        api_json = json.loads(r2.read().decode("utf-8"))
                    break
                except Exception:
                    time.sleep(0.1)
            assert "<h1>Uploaded Folder Live: LiveFolderV1</h1>" in html_body
            assert api_json == {"ok": True, "title": "LiveFolderV1", "deepTxt": "deep-ok", "utfTxt": "utf8-ok", "port": app_port}
        finally:
            import os, signal
            try:
                os.killpg(os.getpgid(proc_srv.pid), signal.SIGKILL)
            except OSError:
                pass
            proc_srv.wait(timeout=5)

        # Now test Redeploy updating the app using an uploaded .zip (v2) while preserving .env
        zip_v2 = tmp_path / "update-v2.zip"
        server_js_v2 = (
            'const http = require("http");\n'
            'const port = Number(process.env.PORT);\n'
            'http.createServer((req, res) => {\n'
            '  res.writeHead(200, {"Content-Type": "text/html; charset=utf-8"});\n'
            '  res.end("<h1>Updated ZIP V2: " + process.env.APP_TITLE + "</h1>");\n'
            '}).listen(port, "127.0.0.1");\n'
        ).encode()
        _make_zip(zip_v2, {
            "v2-wrap/package.json": json.dumps({"name": "zip-v2", "scripts": {"start": "node server.js"}}).encode(),
            "v2-wrap/server.js": server_js_v2,
        })
        up_v2 = client.post(
            "/api/vps/deploy/uploads?filename=update-v2.zip&final=true",
            headers={**headers, "Content-Type": "application/octet-stream"},
            content=zip_v2.read_bytes(),
        )
        assert up_v2.status_code == 200
        redep = client.post(f"/api/vps/apps/{app_id}/deploy", headers=headers, json={"upload_id": up_v2.json()["id"]})
        assert redep.status_code == 202
        rjid = redep.json()["id"]
        for _ in range(100):
            rjob = client.get(f"/api/vps/jobs/{rjid}").json()
            if rjob["status"] in {"succeeded", "failed"}:
                break
            time.sleep(0.02)
        assert rjob["status"] == "succeeded", rjob

        v2_port = _reserve_free_port()
        # Update port for live check or verify existing .env kept on disk + run server v2
        runner_v2 = deploy_worker.write_pm2_runner(target_dir, "node server.js", v2_port, user)
        html_v2 = _run_zm_runner_and_fetch(runner_v2, v2_port, "Updated ZIP V2: LiveFolderV1")
        assert "<h1>Updated ZIP V2: LiveFolderV1</h1>" in html_v2


def test_redeploy_legacy_home_git_app_clears_clean_target_and_runs(tmp_path, monkeypatch):
    import functools
    import getpass
    import http.server
    import shutil
    import subprocess as sp
    import threading
    import apps.vps_manager.backend.app as module

    if not shutil.which("git") or not (shutil.which("bun") or shutil.which("node")):
        pytest.skip("git and bun/node required")

    user = getpass.getuser()
    sim_home = tmp_path / "home"
    ubuntu_ssh = sim_home / "ubuntu" / ".ssh"
    ubuntu_ssh.mkdir(parents=True)
    (ubuntu_ssh / "authorized_keys").write_text("ssh-ed25519 AAAA\n", encoding="utf-8")

    # Build a real local bare Git repository served over HTTP
    srv_root = tmp_path / "git-http"
    srv_root.mkdir()
    bare = srv_root / "api_express.git"
    work = tmp_path / "work"
    sp.run(["git", "init", "--bare", "-b", "main", str(bare)], check=True)
    sp.run(["git", "clone", str(bare), str(work)], check=True)
    sp.run(["git", "-C", str(work), "config", "user.email", "test@example.com"], check=True)
    sp.run(["git", "-C", str(work), "config", "user.name", "Test"], check=True)
    (work / "package.json").write_text(json.dumps({"name": "api_express", "scripts": {"start": "node server.js"}}), encoding="utf-8")
    (work / "server.js").write_text(
        'const http = require("http");\n'
        'const port = Number(process.env.PORT);\n'
        'http.createServer((req, res) => {\n'
        '  res.writeHead(200, {"Content-Type": "text/html; charset=utf-8"});\n'
        '  res.end("<h1>api_express live via Git (" + (process.env.APP_ENV || "") + ")</h1>");\n'
        '}).listen(port, "127.0.0.1");\n',
        encoding="utf-8",
    )
    sp.run(["git", "-C", str(work), "add", "."], check=True)
    sp.run(["git", "-C", str(work), "commit", "-m", "initial api_express"], check=True)
    sp.run(["git", "-C", str(work), "push", "origin", "main"], check=True)
    sp.run(["git", "--git-dir", str(bare), "update-server-info"], check=True)

    class QuietHandler(http.server.SimpleHTTPRequestHandler):
        def log_message(self, *args):
            pass

    httpd = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(QuietHandler, directory=str(srv_root)))
    git_port = httpd.server_address[1]
    threading.Thread(target=httpd.serve_forever, daemon=True).start()

    monkeypatch.setattr(deploy_service, "CONTAINER_BASE_DIRS", {str(sim_home)})
    monkeypatch.setattr(deploy_worker, "SHARED_BASE_DIRS", {str(sim_home)})
    monkeypatch.setattr(deploy_worker, "validate_target_dir", lambda raw: Path(raw))
    monkeypatch.setattr(deploy_worker, "chown_recursive", lambda *a, **k: None)
    monkeypatch.setattr(
        deploy_worker,
        "start_runtime",
        lambda p, td, u, sec: {"runtime": "pm2", "runner": str(deploy_worker.write_pm2_runner(td, p["start_cmd"], p["port"], u))},
    )
    real_worker_fn = module.worker

    def local_worker_no_pm2(machine, action, params, emit):
        if action == "deploy-run":
            app_params = dict(params)
            app_params.setdefault("login_user", user)
            return deploy_worker.deploy_run(app_params)
        if action == "deploy-status":
            return {"statuses": {a["id"]: {"state": "running", "detail": "Live test"} for a in params["apps"]}, "used_ports": []}
        return real_worker_fn(machine, action, params, emit)

    monkeypatch.setattr(module, "worker", local_worker_no_pm2)
    app_port = _reserve_free_port()

    try:
        with TestClient(create_app(tmp_path / "data"), base_url="http://127.0.0.1", headers={"X-MongoDB-Manager": "1"}) as client:
            auth = client.post("/api/auth/setup", json={"username": "operator", "password": "fixture-pass"}).json()
            headers = {"X-CSRF-Token": auth["csrf"]}
            ident = client.post("/api/vps/machines", json={"name": "HomeGitVPS", "mode": "local"}, headers=headers).json()["id"]

            # Simulate legacy record stuck at target_dir=/home with clean_target=True from old openRedeployModal bug
            legacy_id = "legacyapi123"
            start_cmd = "bun run start" if shutil.which("bun") else "node server.js"
            client.app.state.store.save("vps-apps", {
                "id": legacy_id,
                "machine_id": ident,
                "name": "api_express",
                "service_name": "zm-app-api-express-legacy",
                "target_dir": str(sim_home),
                "source_type": "git",
                "git_url": f"http://127.0.0.1:{git_port}/api_express.git",
                "git_branch": "main",
                "git_username": "",
                "git_token": "",
                "shallow": False,
                "clean_git": True,
                "clean_target": True,
                "project_type": "node_ssr",
                "package_manager": "bun" if shutil.which("bun") else "npm",
                "runtime_mode": "pm2",
                "install_cmd": "",
                "build_cmd": "",
                "start_cmd": start_cmd,
                "output_dir": ".",
                "port": app_port,
                "container_port": app_port,
                "run_user": user,
                "preserve_paths": [".env"],
                "env_content": "APP_ENV=prod\n",
                "auto_install_tools": False,
                "nginx_domain": "",
                "nginx_names": [],
                "open_firewall": False,
                "last_commit": "",
                "last_status": "failed",
            }, legacy_id)

            redep = client.post(
                f"/api/vps/apps/{legacy_id}/deploy",
                headers=headers,
                json={"git_branch": "main", "clean_git": True, "clean_target": True},
            )
            assert redep.status_code == 202, redep.text
            jid = redep.json()["id"]
            for _ in range(120):
                job = client.get(f"/api/vps/jobs/{jid}").json()
                if job["status"] in {"succeeded", "failed"}:
                    break
                time.sleep(0.02)
            assert job["status"] == "succeeded", job

            apps_res = client.get(f"/api/vps/machines/{ident}/apps").json()["apps"]
            saved_app = next(a for a in apps_res if a["id"] == legacy_id)
            assert saved_app["target_dir"] == str(sim_home / "api_express")
            assert saved_app["clean_target"] is False
            assert (ubuntu_ssh / "authorized_keys").is_file()
            assert (sim_home / "api_express" / ".git").is_dir()

            html = _run_zm_runner_and_fetch(sim_home / "api_express" / ".zm-run.py", app_port, "api_express live via Git (prod)")
            assert "<h1>api_express live via Git (prod)</h1>" in html
    finally:
        httpd.shutdown()
        httpd.server_close()


def test_format_cmd_failure_preserves_multiline_git_error_and_redacts():
    raw = (
        "Cloning into '/home/api_express'...\n"
        "ERROR: Repository not found.\n"
        "fatal: Could not read from remote repository with secret-tok99.\n"
        "\n"
        "Please make sure you have the correct access rights\n"
        "and the repository exists.\n"
    )
    msg = deploy_worker._format_cmd_failure(raw, ["secret-tok99"], "fallback", "git clone -- git@github.com:org/repo.git")
    assert "ERROR: Repository not found." in msg
    assert "and the repository exists." in msg
    assert "secret-tok99" not in msg
    assert "Gợi ý: Kiểm tra SSH key" in msg


def test_ufw_missing_fallback_and_pm2_config_foreground_wrapper(tmp_path, monkeypatch):
    from apps.vps_manager.backend import firewall_service, firewall_worker

    # 1. ufw_rules returns installed=False instead of raising FileNotFoundError when ufw missing
    monkeypatch.setattr(firewall_worker.shutil, "which", lambda name: None)
    assert firewall_worker.ufw_rules() == {"installed": False, "active": False, "rules": [], "error": ""}

    # 2. run_change with fallback_host=True automatically calls fw-host when ufw is missing
    calls = []

    def fake_fw_call(action, params):
        calls.append((action, params))
        if action == "fw-info":
            return {"ufw_installed": False, "ssh_ports": [22], "oracle": {"detected": True}}
        if action == "fw-host":
            return {"results": [{"layer": "iptables", "detail": "Đã đồng bộ iptables tcp/4003"}]}
        raise AssertionError(f"unexpected {action}")

    res = firewall_service.run_change(
        {"mode": "ssh", "port": 22}, None, "m1",
        {"op": "open", "port": "4003", "protocols": ["tcp"], "source": "0.0.0.0/0", "layers": ["ufw"], "fallback_host": True},
        fake_fw_call, lambda _: None,
    )
    assert res == {"results": [{"layer": "iptables", "detail": "Đã đồng bộ iptables tcp/4003"}]}
    assert [c[0] for c in calls] == ["fw-info", "fw-host"]

    # 3. `pm2 start pm2.api.json` runs directly without `.zm-run.py` wrapper and tracks status/control/logs/remove by config & pm_id
    app_dir = tmp_path / "api_express"
    app_dir.mkdir()
    (app_dir / "pm2.api.json").write_text(json.dumps({"apps": [{"name": "4003", "script": "./src/index.js"}]}), encoding="utf-8")
    stale_runner = app_dir / ".zm-run.py"
    stale_runner.write_text("# legacy wrapper\n", encoding="utf-8")
    assert deploy_worker._legacy_pm2_names("pm2 start pm2.api.json", app_dir) == ["4003"]

    import getpass
    import subprocess as sp

    user = getpass.getuser()
    ran_cmds = []

    def fake_user_cmd(u, run_cmd, **kw):
        ran_cmds.append((run_cmd, kw.get("cwd")))
        if "pm2 jlist" in run_cmd:
            jlist = [{"name": "4003", "pm_id": 0, "pid": 4321, "pm2_env": {"status": "online", "restart_time": 0, "pm_cwd": str(app_dir)}, "monit": {"memory": 12345}}]
            return sp.CompletedProcess(["bash"], 0, stdout=json.dumps(jlist), stderr="")
        return sp.CompletedProcess(["bash"], 0, stdout="mock pm2 logs\n", stderr="")

    monkeypatch.setattr(deploy_worker, "user_env_cmd", fake_user_cmd)
    rt = deploy_worker.start_runtime(
        {"runtime_mode": "pm2", "service_name": "zm-app-api-express-0bc0a9", "start_cmd": "pm2 start pm2.api.json", "port": 4003},
        app_dir,
        user,
        [],
    )
    assert rt["direct_pm2"] is True
    assert not stale_runner.exists()
    assert any("pm2 start pm2.api.json && pm2 save" in c[0] and c[1] == app_dir for c in ran_cmds)

    st = deploy_worker.deploy_status({
        "login_user": user,
        "apps": [{"id": "a1", "runtime_mode": "pm2", "service_name": "zm-app-api-express-0bc0a9", "start_cmd": "pm2 start pm2.api.json", "target_dir": str(app_dir), "port": 4003}],
    })
    assert st["statuses"]["a1"]["state"] == "running"
    assert "4003" in st["statuses"]["a1"]["detail"]

    deploy_worker.deploy_control({
        "operation": "restart", "runtime_mode": "pm2", "service_name": "zm-app-api-express-0bc0a9",
        "start_cmd": "pm2 start pm2.api.json", "run_user": user, "target_dir": str(app_dir), "port": 4003,
    })
    assert any("pm2 restart pm2.api.json && pm2 save" in c[0] for c in ran_cmds)

    logs = deploy_worker.deploy_logs({
        "runtime_mode": "pm2", "service_name": "zm-app-api-express-0bc0a9",
        "start_cmd": "pm2 start pm2.api.json", "run_user": user, "target_dir": str(app_dir),
    })
    assert "mock pm2 logs" in logs["text"]
    assert any("pm2 logs 0 --lines 200 --nostream" in c[0] for c in ran_cmds)

    deploy_worker.deploy_remove({
        "runtime_mode": "pm2", "service_name": "zm-app-api-express-0bc0a9",
        "start_cmd": "pm2 start pm2.api.json", "run_user": user, "target_dir": str(app_dir), "delete_files": False,
    })
    assert any("pm2 delete pm2.api.json" in c[0] for c in ran_cmds)


def test_zm_runner_dotenv_strips_inline_comments_and_control_refreshes_runner(tmp_path, monkeypatch):
    import getpass
    import shlex
    import shutil
    import subprocess as sp
    import sys

    app_dir = tmp_path / "api_express_env"
    app_dir.mkdir()
    raw_env = (
        "\ufeffMONGODB_URI=mongodb://10.0.0.1:27017,103.116.38.241:27017/db?replicaSet=rs0    "
        "#DNCLOUD (SECONDARY - down - sẽ tự rejoin khi khởi động lại)\n"
        "UNQUOTED_NO_SPACE=val123#drop_this\n"
        'QUOTED_HASH="mongodb://u:p#1@10.0.0.1:27017/db" # trailing comment\n'
        "SINGLE_HASH='v#2\\nlit' # trailing single\n"
        "export EXP_KEY=exp99 # exported\n"
        "PORT=   # use app port\n"
    )
    (app_dir / ".env").write_text(raw_env, encoding="utf-8")

    parsed = deploy_worker.parse_env_text(raw_env)
    assert parsed["MONGODB_URI"] == "mongodb://10.0.0.1:27017,103.116.38.241:27017/db?replicaSet=rs0"
    assert parsed["UNQUOTED_NO_SPACE"] == "val123"
    assert parsed["QUOTED_HASH"] == "mongodb://u:p#1@10.0.0.1:27017/db"
    assert parsed["SINGLE_HASH"] == "v#2\\nlit"
    assert parsed["EXP_KEY"] == "exp99"
    assert parsed["PORT"] == ""

    user = getpass.getuser()
    bun_bin = shutil.which("bun")
    if bun_bin:
        cmd = f"{shlex.quote(bun_bin)} run check.js"
        (app_dir / "check.js").write_text(
            "console.log(JSON.stringify({u:process.env.MONGODB_URI,n:process.env.UNQUOTED_NO_SPACE,"
            "q:process.env.QUOTED_HASH,s:process.env.SINGLE_HASH,e:process.env.EXP_KEY,p:process.env.PORT}));\n",
            encoding="utf-8",
        )
    else:
        cmd = f"{shlex.quote(sys.executable)} check.py"
        (app_dir / "check.py").write_text(
            "import json, os; print(json.dumps({'u':os.environ['MONGODB_URI'],'n':os.environ['UNQUOTED_NO_SPACE'],"
            "'q':os.environ['QUOTED_HASH'],'s':os.environ['SINGLE_HASH'],'e':os.environ['EXP_KEY'],'p':os.environ['PORT']}))\n",
            encoding="utf-8",
        )

    runner = deploy_worker.write_pm2_runner(app_dir, cmd, 4003, user, service_name="zm-app-env-test")
    out = sp.check_output([sys.executable, str(runner)], cwd="/", text=True, timeout=15)
    got = json.loads(out.strip().splitlines()[-1])
    assert got == {
        "u": "mongodb://10.0.0.1:27017,103.116.38.241:27017/db?replicaSet=rs0",
        "n": "val123",
        "q": "mongodb://u:p#1@10.0.0.1:27017/db",
        "s": "v#2\\nlit",
        "e": "exp99",
        "p": "4003",
    }

    # deploy_control(restart) refreshes stale .zm-run.py on disk before calling pm2 restart
    runner.write_text("# stale runner\n", encoding="utf-8")
    seen_cmds = []

    def fake_user_env_cmd(u, run_cmd, **kw):
        seen_cmds.append(run_cmd)
        return sp.CompletedProcess(["bash"], 0, stdout="", stderr="")

    monkeypatch.setattr(deploy_worker, "user_env_cmd", fake_user_env_cmd)
    deploy_worker.deploy_control({
        "operation": "restart",
        "runtime_mode": "pm2",
        "service_name": "zm-app-env-test",
        "run_user": user,
        "target_dir": str(app_dir),
        "start_cmd": cmd,
        "port": 4003,
    })
    assert "parse_env_text" in runner.read_text(encoding="utf-8")
    assert any("pm2 restart zm-app-env-test" in c for c in seen_cmds)


def test_deploy_logs_clear_pm2_flushes_and_api_route(tmp_path, monkeypatch):
    import getpass
    import subprocess as sp
    import apps.vps_manager.backend.app as module

    app_dir = tmp_path / "api_express"
    app_dir.mkdir()
    pm2_log_dir = tmp_path / "home" / ".pm2" / "logs"
    pm2_log_dir.mkdir(parents=True)
    err_log = pm2_log_dir / "4003-error.log"
    out_log = pm2_log_dir / "4003-out.log"
    err_log.write_text("old error line\n", encoding="utf-8")
    out_log.write_text("old out line\n", encoding="utf-8")

    user = getpass.getuser()
    ran_cmds = []

    def fake_user_cmd(u, run_cmd, **kw):
        ran_cmds.append(run_cmd)
        if "pm2 jlist" in run_cmd:
            jlist = [
                {
                    "name": "4003",
                    "pm_id": 0,
                    "pid": 111,
                    "pm2_env": {"status": "online", "restart_time": 0, "pm_cwd": str(app_dir), "pm_out_log_path": str(out_log), "pm_err_log_path": str(err_log)},
                    "monit": {"memory": 100},
                },
                {
                    "name": "4003",
                    "pm_id": 1,
                    "pid": 112,
                    "pm2_env": {"status": "online", "restart_time": 0, "pm_cwd": str(app_dir), "pm_out_log_path": str(out_log), "pm_err_log_path": str(err_log)},
                    "monit": {"memory": 100},
                },
            ]
            return sp.CompletedProcess(["bash"], 0, stdout=json.dumps(jlist), stderr="")
        if "pm2 logs" in run_cmd:
            return sp.CompletedProcess(["bash"], 0, stdout="", stderr="")
        return sp.CompletedProcess(["bash"], 0, stdout="", stderr="")

    monkeypatch.setattr(deploy_worker, "user_env_cmd", fake_user_cmd)
    cleared = deploy_worker.deploy_logs_clear({
        "runtime_mode": "pm2",
        "service_name": "zm-app-api-express-0bc0a9",
        "start_cmd": "pm2 start pm2.api.json",
        "run_user": user,
        "target_dir": str(app_dir),
    })
    assert cleared["ok"] is True
    assert err_log.read_text(encoding="utf-8") == ""
    assert out_log.read_text(encoding="utf-8") == ""
    assert any("pm2 flush 0" in c and "pm2 flush 1" in c for c in ran_cmds)

    # Also test REST DELETE /api/vps/apps/{id}/logs
    seen_actions = []
    monkeypatch.setattr(module, "worker", lambda machine, action, params, emit: (seen_actions.append((action, params)) or {"ok": True, "text": ""}))
    with TestClient(create_app(tmp_path / "mgr-data"), base_url="http://127.0.0.1", headers={"X-MongoDB-Manager": "1"}) as client:
        auth = client.post("/api/auth/setup", json={"username": "operator", "password": "fixture-pass"}).json()
        headers = {"X-CSRF-Token": auth["csrf"]}
        mid = client.post("/api/vps/machines", json={"name": "Local", "mode": "local"}, headers=headers).json()["id"]
        client.app.state.store.save("vps-apps", {
            "id": "a1", "machine_id": mid, "name": "api_express", "runtime_mode": "pm2",
            "service_name": "zm-app-api-express-0bc0a9", "target_dir": str(app_dir), "start_cmd": "pm2 start pm2.api.json",
        }, "a1")
        res = client.delete("/api/vps/apps/a1/logs", headers=headers)
        assert res.status_code == 200
        assert res.json()["ok"] is True
        assert seen_actions == [("deploy-logs-clear", {
            "runtime_mode": "pm2", "service_name": "zm-app-api-express-0bc0a9",
            "target_dir": str(app_dir), "compose_file": "compose.yaml",
            "start_cmd": "pm2 start pm2.api.json", "run_user": "",
        })]








def test_deploy_discover_and_import_manual_apps(tmp_path, monkeypatch):
    import getpass
    from fastapi.testclient import TestClient
    from apps.vps_manager.backend import app as module
    from apps.vps_manager.backend.app import create_app

    user = getpass.getuser()
    app_dir = tmp_path / "manual-billing"
    app_dir.mkdir()
    (app_dir / "package.json").write_text(json.dumps({"name": "billing-api", "scripts": {"start": "node index.js"}}))
    (app_dir / ".git").mkdir()
    monkeypatch.setattr(deploy_worker, "_probe_git_dir", lambda tdir, run_user: (
        {"is_git": True, "git_remote": "https://github.com/zm-demo/billing-api.git", "git_branch": "main", "git_commit": "abc1234"}
        if tdir == app_dir else {"is_git": False, "git_remote": "", "git_branch": "", "git_commit": ""}
    ))

    assert deploy_worker.validate_service_name("manual-billing-api") == "manual-billing-api"

    monkeypatch.setattr(deploy_worker, "_pm2_users_to_scan", lambda login_user, existing_apps: [user])
    monkeypatch.setattr(deploy_worker, "_scan_pm2_all", lambda users: {
        "manual-billing-api": {
            "name": "manual-billing-api",
            "user": user,
            "exec_path": str(app_dir / "index.js"),
            "pm_id": 0,
            "pm_ids": [0],
            "log_paths": [],
            "cwd": str(app_dir),
            "status": "online",
            "pid": 4242,
            "memory": 1234,
            "restarts": 1,
        },
        "already-managed": {
            "name": "zm-app-existing-111111",
            "user": user,
            "exec_path": "/opt/existing/app.js",
            "pm_id": 1,
            "pm_ids": [1],
            "log_paths": [],
            "cwd": "/opt/existing",
            "status": "online",
            "pid": 4343,
            "memory": 100,
            "restarts": 0,
        },
    })
    monkeypatch.setattr(deploy_worker, "_scan_compose_projects", lambda: {
        "/opt/manual-stack/compose.yaml": {"name": "manual-stack", "status": "running(2)"},
    })
    monkeypatch.setattr(deploy_worker, "_scan_docker_standalone_containers", lambda: [
        {"name": "redis-ui", "image": "rediscommander/redis-commander", "state": "running", "status_text": "Up 2 hours", "port": 8081, "mounts": ""},
    ])
    monkeypatch.setattr(deploy_worker, "_scan_custom_systemd_units", lambda existing_names, pid_port_map: ([
        {
            "service_name": "custom-worker",
            "name": "Custom Worker",
            "run_user": user,
            "target_dir": str(tmp_path / "worker"),
            "start_cmd": "/usr/bin/python3 worker.py",
            "port": 9001,
            "state": "running",
            "detail": "systemd · active (running) · PID 5151",
            "pid": 5151,
        }
    ], {5151}))
    monkeypatch.setattr(deploy_worker, "_scan_listening_pids", lambda: [
        {"port": 4100, "process": "node", "pid": 4242},
        {"port": 9001, "process": "python3", "pid": 5151},
    ])
    monkeypatch.setattr(deploy_worker, "_scan_nginx_vhosts", lambda: ({4100: ["billing.example.test"]}, []))
    monkeypatch.setattr(deploy_worker, "probe_used_ports", lambda: [{"port": 4100, "process": "node"}])

    res = deploy_worker.deploy_discover({
        "login_user": user,
        "existing_apps": [{"service_name": "zm-app-existing-111111", "target_dir": "/opt/existing", "runtime_mode": "pm2"}],
    })
    found = {item["discovery_id"]: item for item in res["discovered"]}
    assert "pm2:manual-billing-api" in found
    assert "pm2:zm-app-existing-111111" not in found
    assert found["pm2:manual-billing-api"]["nginx_domain"] == "billing.example.test"
    assert found["pm2:manual-billing-api"]["port"] == 4100
    assert found["pm2:manual-billing-api"]["git_url"] == "https://github.com/zm-demo/billing-api.git"
    assert found["pm2:manual-billing-api"]["git_branch"] == "main"
    assert found["pm2:manual-billing-api"]["last_commit"] == "abc1234"

    # Verify _iter_nginx_blocks + upstream port extraction on multi-server upstream config
    upstream_cfg = """
upstream backend_servers_api {
    least_conn;
    server 161.118.198.188:4003 weight=5 max_fails=3 fail_timeout=10s;
    server 140.245.38.44:4003 weight=5 max_fails=3 fail_timeout=10s;
}
server {
    listen 443 ssl;
    if ($scheme = http) { return 301 https://$host$request_uri; }
    server_name api.zm.io.vn;
    location / {
        proxy_pass http://backend_servers_api;
        proxy_set_header Connection "";
    }
}
"""
    ups = deploy_worker._iter_nginx_blocks(upstream_cfg, "upstream")
    assert ups and ups[0][0] == "backend_servers_api"
    srvs = deploy_worker._iter_nginx_blocks(upstream_cfg, "server")
    assert srvs and "proxy_pass http://backend_servers_api;" in srvs[0][1]
    assert "compose:/opt/manual-stack/compose.yaml" in found
    assert "docker:redis-ui" in found
    assert "systemd:custom-worker" in found

    # deploy_status reports running for discovered manual process when port is listening
    monkeypatch.setattr(deploy_worker, "_is_port_listening", lambda port: port == 4100)
    monkeypatch.setattr(deploy_worker, "_scan_pm2_all", lambda users: {})
    st = deploy_worker.deploy_status({
        "login_user": user,
        "apps": [{"id": "m1", "runtime_mode": "pm2", "service_name": "manual-proc", "target_dir": str(app_dir), "port": 4100, "managed_origin": "discovered"}],
    })["statuses"]["m1"]
    assert st["state"] == "running"
    assert "Port :4100" in st["detail"]

    # REST endpoints: /deploy/discover & /apps/import
    monkeypatch.setattr(module, "worker", lambda machine, action, params, emit: (
        {"discovered": [found["pm2:manual-billing-api"]], "used_ports": []} if action == "deploy-discover" else {"statuses": {}, "used_ports": []}
    ))
    with TestClient(create_app(tmp_path / "mgr-data"), base_url="http://127.0.0.1", headers={"X-MongoDB-Manager": "1"}) as client:
        auth = client.post("/api/auth/setup", json={"username": "operator", "password": "fixture-pass"}).json()
        headers = {"X-CSRF-Token": auth["csrf"]}
        mid = client.post("/api/vps/machines", json={"name": "Local", "mode": "local"}, headers=headers).json()["id"]

        d_res = client.get(f"/api/vps/machines/{mid}/deploy/discover", headers=headers)
        assert d_res.status_code == 200
        assert len(d_res.json()["discovered"]) == 1

        imp_res = client.post(f"/api/vps/machines/{mid}/apps/import", json={"apps": [found["pm2:manual-billing-api"]]}, headers=headers)
        assert imp_res.status_code == 200
        assert imp_res.json()["count"] == 1
        imported_app = imp_res.json()["imported"][0]
        assert imported_app["service_name"] == "manual-billing-api"
        assert imported_app["managed_origin"] == "discovered"
        assert imported_app["source_type"] == "existing"
        assert imported_app["discovery_source"] == "pm2"


def test_self_deploy_and_control_defers_runtime_and_schedules_detach(tmp_path, monkeypatch):
    import getpass
    from apps.vps_manager.backend import app as module

    user = getpass.getuser()
    mgr_dir = tmp_path / "zm-manager"
    (mgr_dir / "gateway").mkdir(parents=True)
    (mgr_dir / "gateway" / "app.py").write_text("app = None\n")
    (mgr_dir / "apps" / "vps_manager").mkdir(parents=True)
    normal_dir = tmp_path / "normal-app"
    normal_dir.mkdir()

    assert deploy_worker.is_manager_install(mgr_dir) is True
    assert deploy_worker.is_manager_install(normal_dir) is False

    # Worker unit test: deploy_run defers start_runtime on Manager dir, but runs it when _no_defer=True
    started = []
    monkeypatch.setattr(deploy_worker, "chown_recursive", lambda *a, **k: None)
    monkeypatch.setattr(deploy_worker, "start_runtime", lambda p, td, u, sec: (started.append((td, p.get("_no_defer"))) or {"runtime": "pm2", "service_name": p.get("service_name")}))

    res_deferred = deploy_worker.deploy_run({
        "run_user": user,
        "target_dir": str(mgr_dir),
        "source_type": "existing",
        "runtime_mode": "pm2",
        "service_name": "mongodb-manager",
        "port": 8765,
    })
    assert res_deferred["deferred_runtime"] is True
    assert started == []

    res_exec = deploy_worker.deploy_runtime({
        "run_user": user,
        "target_dir": str(mgr_dir),
        "runtime_mode": "pm2",
        "service_name": "mongodb-manager",
        "port": 8765,
        "_no_defer": True,
    })
    assert res_exec["runtime"] == "pm2"
    assert started == [(mgr_dir, True)]

    # deploy_control also defers when targeting the Manager install
    ctrl_deferred = deploy_worker.deploy_control({
        "operation": "restart",
        "runtime_mode": "pm2",
        "service_name": "mongodb-manager",
        "target_dir": str(mgr_dir),
        "run_user": user,
    })
    assert ctrl_deferred["deferred_control"] is True

    # deploy_detach rejects unknown inner_action and spawns detached session for allowed actions
    with pytest.raises(ValueError):
        deploy_worker.deploy_detach({"inner_action": "deploy-remove", "worker_source": "x"})

    spawned = []

    class FakeStdin:
        def __init__(self):
            self.buf = bytearray()

        def __enter__(self):
            return self

        def __exit__(self, *a):
            return False

        def write(self, data):
            self.buf.extend(data)

    class FakeProc:
        pid = 99123

        def __init__(self):
            self.stdin = FakeStdin()

    def fake_popen(cmd, **kw):
        proc = FakeProc()
        spawned.append((cmd, kw, proc))
        return proc

    monkeypatch.setattr(deploy_worker.subprocess, "Popen", fake_popen)
    det = deploy_worker.deploy_detach({
        "inner_action": "deploy-runtime",
        "inner_params": {"target_dir": str(mgr_dir), "service_name": "mongodb-manager", "runtime_mode": "pm2"},
        "worker_source": "def serve(r): pass",
        "delay": 3,
    })
    assert det["scheduled"] is True
    assert det["pid"] == 99123
    assert len(spawned) == 1
    assert spawned[0][1]["start_new_session"] is True
    payload = json.loads(spawned[0][2].stdin.buf.decode())
    assert payload["action"] == "deploy-runtime"
    assert payload["params"]["_no_defer"] is True
    assert payload["_delay"] == 3.0

    # End-to-end API test: job finishes as succeeded + manager_restart=True, then schedules deploy-detach
    worker_calls = []

    def fake_app_worker(machine, action, params, emit):
        worker_calls.append((action, params))
        if action == "deploy-run":
            return {"target_dir": str(mgr_dir), "run_user": user, "runtime": "pm2", "service_name": "mongodb-manager", "deferred_runtime": True}
        if action == "deploy-control":
            return {"ok": True, "deferred_control": True}
        if action == "inventory":
            return {"sites": [{"domain": "vm.zivofly.com", "primary": "vm.zivofly.com", "source": "/etc/nginx/sites-enabled/vm", "managed": True, "https": False, "port": 8765}], "php_sockets": [], "capabilities": {"http2": True}, "ssl_renewal": {}}
        if action == "deploy-verify-restart":
            return {"state": "ready"}
        if action == "deploy-detach":
            return {"scheduled": True, "pid": 99124}
        return {"ok": True}

    monkeypatch.setattr(module, "worker", fake_app_worker)
    monkeypatch.setattr(module.firewall_service, "auto_open_ports", lambda *a, **k: None)
    with TestClient(create_app(tmp_path / "mgr-self-data"), base_url="http://127.0.0.1", headers={"X-MongoDB-Manager": "1"}) as client:
        assert client.head("/").status_code == 200
        assert client.head("/vps/").status_code == 200
        auth = client.post("/api/auth/setup", json={"username": "operator", "password": "fixture-pass"}).json()
        headers = {"X-CSRF-Token": auth["csrf"]}
        mid = client.post("/api/vps/machines", json={"name": "Local", "mode": "local"}, headers=headers).json()["id"]

        r = client.post(f"/api/vps/machines/{mid}/apps", json={
            "name": "mongodb-manager",
            "source_type": "existing",
            "target_dir": str(mgr_dir),
            "runtime_mode": "pm2",
            "service_name": "mongodb-manager",
            "port": 8765,
            "nginx_domain": "vm.zivofly.com",
            "deploy_now": True,
        }, headers=headers)
        assert r.status_code == 202
        job_id = r.json()["id"]

        for _ in range(40):
            j = client.get(f"/api/vps/jobs/{job_id}", headers=headers).json()
            if j["status"] in {"succeeded", "failed", "interrupted"}:
                break
            time.sleep(0.05)
        assert j["status"] == "succeeded"
        assert j["result"]["manager_restart"] is True
        detach_calls = [c for c in worker_calls if c[0] == "deploy-detach"]
        assert len(detach_calls) == 1
        assert detach_calls[0][1]["inner_action"] == "deploy-runtime"
        cert_calls = [c for c in worker_calls if c[0] == "site" and c[1].get("operation") == "certificate"]
        assert len(cert_calls) == 1
        assert cert_calls[0][1]["domain"] == "vm.zivofly.com"
        assert cert_calls[0][1]["http2"] is True
        assert cert_calls[0][1]["reuse_existing"] is True

        apps_list = client.get(f"/api/vps/machines/{mid}/apps", headers=headers).json()["apps"]
        app_id = apps_list[0]["id"]
        rc = client.post(f"/api/vps/apps/{app_id}/control", json={"operation": "restart"}, headers=headers)
        assert rc.status_code == 202
        ctrl_job_id = rc.json()["id"]
        for _ in range(40):
            jc = client.get(f"/api/vps/jobs/{ctrl_job_id}", headers=headers).json()
            if jc["status"] in {"succeeded", "failed", "interrupted"}:
                break
            time.sleep(0.05)
        assert jc["status"] == "succeeded"
        assert jc["result"]["manager_restart"] is True
        detach_calls_after = [c for c in worker_calls if c[0] == "deploy-detach"]
        assert len(detach_calls_after) == 2
        assert detach_calls_after[1][1]["inner_action"] == "deploy-control"


def test_external_certificate_without_source_reuses_matching_cert(tmp_path, monkeypatch):
    import hashlib
    import subprocess as sp
    from apps.vps_manager.backend import worker as vps_worker

    nginx_root = tmp_path / "nginx"
    (nginx_root / "conf.d").mkdir(parents=True)
    (nginx_root / "nginx.conf").write_text("events {}\nhttp {}\n")
    (nginx_root / "sites-available").mkdir(parents=True)
    (nginx_root / "sites-enabled").mkdir(parents=True)
    site_conf = nginx_root / "sites-available" / "vm.zivofly.com.conf"
    site_text = (
        "# ZM VPS Manager\n"
        "server {\n"
        "    listen 80;\n"
        "    server_name vm.zivofly.com;\n"
        "    location / { proxy_pass http://127.0.0.1:8765; }\n"
        "}\n"
    )
    site_conf.write_text(site_text)
    (nginx_root / "sites-enabled" / "vm.zivofly.com.conf").symlink_to(site_conf)
    cert_dir = tmp_path / "letsencrypt" / "live" / "zivofly.com"
    cert_dir.mkdir(parents=True)

    monkeypatch.setattr(vps_worker.shutil, "which", lambda name: "/usr/sbin/nginx" if name == "nginx" else None)
    monkeypatch.setattr(
        vps_worker.subprocess,
        "run",
        lambda *a, **k: sp.CompletedProcess(a[0], 0, stdout=f"# configuration file {site_conf.resolve()}:\n{site_text}\n", stderr=""),
    )
    monkeypatch.setattr(vps_worker, "command", lambda *a, **k: "")
    monkeypatch.setattr(vps_worker, "_find_matching_cert", lambda dom: cert_dir if dom == "vm.zivofly.com" else None)
    monkeypatch.setattr(vps_worker, "enable_certbot_renewal", lambda: {"detail": "ok"})

    inv = vps_worker.discover_sites(nginx_root)
    file_id = inv["sites"][0]["file_id"]
    rev = hashlib.sha256(site_text.encode()).hexdigest()
    res = vps_worker.website_file("external-certificate", {
        "file_id": file_id,
        "revision": rev,
        "domain": "vm.zivofly.com",
        "method": "http",
        "email": "admin@vm.zivofly.com",
        "reuse_existing": True,
    }, nginx_root)
    assert res["file"] == str(site_conf.resolve())
    updated = site_conf.read_text()
    assert "listen 443 ssl;" in updated
    assert f"ssl_certificate {cert_dir}/fullchain.pem;" in updated


def test_manager_restart_requires_runtime_marker_and_manager_http(tmp_path, monkeypatch):
    import http.client
    from unittest.mock import MagicMock
    marker = tmp_path / "restart"
    monkeypatch.setattr(deploy_worker, "restart_marker", lambda token: marker)
    conn = MagicMock()
    monkeypatch.setattr(http.client, "HTTPConnection", lambda *args, **kwargs: conn)
    check = {"token": "job", "port": 8765}
    assert deploy_worker.check_manager_restart(check)["state"] == "waiting"
    marker.write_text("failed")
    assert deploy_worker.check_manager_restart(check)["state"] == "failed"
    conn.request.assert_not_called()
    marker.write_text("started")
    response = conn.getresponse.return_value
    response.status = 200
    response.read.return_value = b'{"other": true}'
    assert deploy_worker.check_manager_restart(check)["state"] == "waiting"
    response.read.return_value = b'{"authenticated": false}'
    assert deploy_worker.check_manager_restart(check)["state"] == "ready"


def test_gateway_leaves_foreign_jobs_untouched_and_resumes_only_local_check(tmp_path, monkeypatch):
    from gateway.app import create_app as gateway_app
    from apps.vps_manager.backend import app as module
    from shared.manager_core.job_slots import JobSlots
    from shared.manager_core.store import Store
    store = Store(tmp_path)
    old = JobSlots(directory=tmp_path)
    for action in ("vps_deploy-run", "add_member", "ubuntu_upgrade"):
        store.save("jobs", dict(action=action, status="running", runner_id="other", events=[]), action)
    store.save("machines", {"mode":"local", "name":"local"}, "host")
    store.save("vps-apps", {"last_job_id":"local-job"}, "app")
    store.save("jobs", dict(action="vps_deploy-run", status="running", machine_id="host", events=[],
                            restart_check={"app_id":"app", "deadline":time.time()+10, "port":8765},
                            **old.identity()), "local-job")
    calls = []
    def verify(machine, action, params, emit):
        calls.append(action)
        return {"state":"ready"}
    monkeypatch.setattr(module, "worker", verify)
    with TestClient(gateway_app(tmp_path)):
        for _ in range(100):
            if store.get("jobs", "local-job")["status"] == "succeeded":
                break
            time.sleep(.01)
        assert store.get("jobs", "local-job")["status"] == "succeeded"
        for action in ("vps_deploy-run", "add_member", "ubuntu_upgrade"):
            assert store.get("jobs", action)["status"] == "running"
    assert calls == ["deploy-verify-restart"]


def test_multi_port_process_preserves_and_detects_nginx_domain_over_smtp_port(tmp_path, monkeypatch):
    app_dir = tmp_path / "temp_mail"
    app_dir.mkdir()
    (app_dir / ".env").write_text("DATABASE_URL=postgresql://user:secret@127.0.0.1:5432/tempmail\n")

    # Single Bun/PM2 PID 7777 listening on both HTTP :9001 and SMTP :25 (with :25 listed last so single-dict would overwrite :9001)
    monkeypatch.setattr(deploy_worker, "_scan_listening_pids", lambda: [
        {"port": 9001, "process": "MainThread", "pid": 7777},
        {"port": 25, "process": "MainThread", "pid": 7777},
    ])
    monkeypatch.setattr(deploy_worker, "_scan_nginx_vhosts", lambda: ({9001: ["maildomain.io.vn"]}, []))
    monkeypatch.setattr(deploy_worker, "probe_used_ports", lambda: [
        {"port": 25, "process": "MainThread"},
        {"port": 9001, "process": "MainThread"},
    ])
    monkeypatch.setattr(deploy_worker, "_is_port_listening", lambda port: port in {25, 9001})
    monkeypatch.setattr(deploy_worker, "_scan_pm2_all", lambda users: {
        "tempmail_9001": {
            "name": "tempmail_9001",
            "user": "root",
            "exec_path": f"{app_dir}/index.ts",
            "cwd": str(app_dir),
            "status": "online",
            "pid": 7777,
            "pm_port": None,
            "restarts": 2,
        }
    })

    # 1. deploy_status with previously mis-saved port=25 & bound maildomain.io.vn keeps domain and heals port to 9001
    st_bound = deploy_worker.deploy_status({
        "login_user": "root",
        "apps": [{
            "id": "tm-1",
            "name": "tempmail_9001",
            "service_name": "tempmail_9001",
            "runtime_mode": "pm2",
            "target_dir": str(app_dir),
            "port": 25,
            "nginx_domain": "maildomain.io.vn",
            "managed_origin": "discovered",
        }],
    })["statuses"]["tm-1"]
    assert st_bound["listening_port"] == 9001
    assert st_bound["nginx_domain"] == "maildomain.io.vn"
    assert st_bound["nginx_domain_sync"] is False

    # 2. deploy_status even when nginx_domain was empty auto-detects maildomain.io.vn via port 9001
    st_empty = deploy_worker.deploy_status({
        "login_user": "root",
        "apps": [{
            "id": "tm-2",
            "name": "tempmail_9001",
            "service_name": "tempmail_9001",
            "runtime_mode": "pm2",
            "target_dir": str(app_dir),
            "port": 25,
            "nginx_domain": "",
            "managed_origin": "discovered",
        }],
    })["statuses"]["tm-2"]
    assert st_empty["listening_port"] == 9001
    assert st_empty["nginx_domain"] == "maildomain.io.vn"

    # 3. deploy_discover picks port 9001 + maildomain.io.vn and claims :25 so no duplicate raw socket entry appears
    disc = deploy_worker.deploy_discover({"login_user": "root", "existing_apps": []})["discovered"]
    pm_items = [x for x in disc if x["discovery_id"] == "pm2:tempmail_9001"]
    assert len(pm_items) == 1
    assert pm_items[0]["port"] == 9001
    assert pm_items[0]["nginx_domain"] == "maildomain.io.vn"
    assert not any(x["port"] == 25 for x in disc)

    # 4. _extract_port_from_text ignores postgres/redis URLs while extracting HTTP_PORT / PORT
    assert deploy_worker._extract_port_from_text("DATABASE_URL=postgresql://u:p@localhost:5432/db\nREDIS_URL=redis://127.0.0.1:6379\n") is None
    assert deploy_worker._extract_port_from_text("DATABASE_URL=postgresql://u:p@localhost:5432/db\nHTTP_PORT=9001\n") == 9001


def test_subpath_nginx_domain_auto_creates_upserts_and_issues_https(tmp_path, monkeypatch):
    from unittest.mock import Mock
    from apps.vps_manager.backend import app as module, deploy_service, worker as vps_worker

    # 1. URL / subpath parsing & validation
    assert deploy_service.split_nginx_domain_target("https://ZMAITOOL.com/mxh_checker_bot/") == ("zmaitool.com", "/mxh_checker_bot")
    assert deploy_service.split_nginx_domain_target("mxh.zmaitool.com") == ("mxh.zmaitool.com", "")
    with pytest.raises(ValueError):
        deploy_service.split_nginx_domain_target("zmaitool.com/../etc")

    # 2. Fresh website_config for subpath generates exact-match + ^~ prefix proxy blocks without 301 breaking POST webhooks
    fresh_cfg = vps_worker.website_config("zmaitool.com", 9999, {"kind": "proxy", "location": "/mxh_checker_bot"})
    assert "# BEGIN ZM-SUBPATH /mxh_checker_bot" in fresh_cfg
    assert "location = /mxh_checker_bot {" in fresh_cfg
    assert "rewrite ^ / break;" in fresh_cfg
    assert "location ^~ /mxh_checker_bot/ {" in fresh_cfg
    assert "proxy_pass http://127.0.0.1:9999/;" in fresh_cfg
    assert "proxy_set_header X-Forwarded-Prefix /mxh_checker_bot;" in fresh_cfg

    # 3. Upserting subpath into an existing Certbot split HTTPS+HTTP config inserts into HTTPS block before `location /`
    nginx_root = tmp_path / "nginx"
    (nginx_root / "sites-available").mkdir(parents=True)
    site_file = nginx_root / "sites-available" / "zmaitool.com.conf"
    site_file.write_text(
        "server {\n"
        "    server_name zmaitool.com;\n"
        "    location / {\n"
        "        proxy_pass http://127.0.0.1:3000;\n"
        "    }\n"
        "    listen 443 ssl;\n"
        "    ssl_certificate /etc/letsencrypt/live/zmaitool.com/fullchain.pem;\n"
        "    ssl_certificate_key /etc/letsencrypt/live/zmaitool.com/privkey.pem;\n"
        "}\n"
        "server {\n"
        "    if ($host = zmaitool.com) { return 301 https://$host$request_uri; }\n"
        "    listen 80;\n"
        "    server_name zmaitool.com;\n"
        "    return 404;\n"
        "}\n"
    )
    monkeypatch.setattr(vps_worker, "discover_sites", lambda root: {
        "sites": [{
            "file_id": "fid-zm",
            "source": str(site_file),
            "domain": "zmaitool.com",
            "primary": "zmaitool.com",
            "enabled": True,
            "https": True,
            "renewal_names": ["zmaitool.com"],
        }],
        "diagnostics": [],
        "broken": [],
    })
    monkeypatch.setattr(vps_worker, "command", Mock(return_value=""))

    up_res = vps_worker.upsert_subpath({
        "file_id": "fid-zm",
        "domain": "zmaitool.com",
        "subpath": "/mxh_checker_bot",
        "spec": {"kind": "proxy", "port": 9999, "backend": "127.0.0.1:9999"},
    }, nginx_root)
    assert up_res["updated"] is True
    updated_txt = site_file.read_text()
    assert updated_txt.index("# BEGIN ZM-SUBPATH /mxh_checker_bot") < updated_txt.index("location / {")

    # Redeploying same subpath on a new port updates in-place without duplicating blocks
    vps_worker.upsert_subpath({
        "file_id": "fid-zm",
        "domain": "zmaitool.com",
        "subpath": "/mxh_checker_bot",
        "spec": {"kind": "proxy", "port": 9998, "backend": "127.0.0.1:9998"},
    }, nginx_root)
    re_txt = site_file.read_text()
    assert re_txt.count("# BEGIN ZM-SUBPATH /mxh_checker_bot") == 1
    assert "http://127.0.0.1:9998/;" in re_txt

    # 4. _scan_nginx_vhosts maps root :3000 -> zmaitool.com and subpath :9998 -> zmaitool.com/mxh_checker_bot
    se_dir = nginx_root / "sites-enabled"
    se_dir.mkdir()
    (se_dir / "zmaitool.com.conf").symlink_to(site_file)
    (nginx_root / "nginx.conf").write_text("events {}\nhttp {}\n")
    orig_path = deploy_worker.Path
    monkeypatch.setattr(deploy_worker, "Path", lambda p: nginx_root if p == "/etc/nginx" else orig_path(p))
    p_doms, _ = deploy_worker._scan_nginx_vhosts()
    monkeypatch.setattr(deploy_worker, "Path", orig_path)
    assert p_doms[3000] == ["zmaitool.com"]
    assert p_doms[9998] == ["zmaitool.com/mxh_checker_bot"]

    # 5. End-to-end API deploy with subpath onto an HTTP-only existing domain calls upsert-subpath + external-certificate
    app_dir = tmp_path / "mxh_checker_bot"
    app_dir.mkdir()
    calls = []

    def fake_worker(machine, action, params, emit):
        calls.append((action, params))
        if action == "deploy-run":
            return {"target_dir": str(app_dir), "run_user": "root", "runtime": "pm2", "service_name": "mxh_checker_bot"}
        if action == "inventory":
            return {
                "sites": [{
                    "file_id": "fid-http",
                    "domain": "zmaitool.com",
                    "primary": "zmaitool.com",
                    "source": "/etc/nginx/sites-available/zmaitool.com.conf",
                    "managed": False,
                    "enabled": True,
                    "https": False,
                    "revision": "rev-after",
                }],
                "php_sockets": [],
                "capabilities": {"http2": True},
                "ssl_renewal": {},
            }
        return {"ok": True}

    monkeypatch.setattr(module, "worker", fake_worker)
    monkeypatch.setattr(module.firewall_service, "auto_open_ports", lambda *a, **k: None)
    with TestClient(create_app(tmp_path / "subpath-mgr"), base_url="http://127.0.0.1", headers={"X-MongoDB-Manager": "1"}) as client:
        auth = client.post("/api/auth/setup", json={"username": "operator", "password": "fixture-pass"}).json()
        headers = {"X-CSRF-Token": auth["csrf"]}
        mid = client.post("/api/vps/machines", json={"name": "Local", "mode": "local"}, headers=headers).json()["id"]
        resp = client.post(f"/api/vps/machines/{mid}/apps", json={
            "name": "mxh_checker_bot",
            "source_type": "existing",
            "target_dir": str(app_dir),
            "runtime_mode": "pm2",
            "service_name": "mxh_checker_bot",
            "port": 9999,
            "nginx_domain": "zmaitool.com/mxh_checker_bot",
            "deploy_now": True,
        }, headers=headers)
        assert resp.status_code == 202
        jid = resp.json()["id"]
        for _ in range(40):
            j = client.get(f"/api/vps/jobs/{jid}", headers=headers).json()
            if j["status"] in {"succeeded", "failed"}:
                break
            time.sleep(0.05)
        assert j["status"] == "succeeded"
        assert any(a == "upsert-subpath" and p["subpath"] == "/mxh_checker_bot" for a, p in calls)
        assert any(a == "external-certificate" and p["domain"] == "zmaitool.com" for a, p in calls)


