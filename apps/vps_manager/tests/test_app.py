from fastapi.testclient import TestClient
from apps.vps_manager.backend.app import create_app


def test_independent_auth_and_machine(tmp_path):
    app = create_app(tmp_path)
    with TestClient(
        app, base_url="http://127.0.0.1", headers={"X-MongoDB-Manager": "1"}
    ) as client:
        assert client.get("/vps/").status_code == 200
        assert client.get("/api/vps/machines").status_code == 401
        auth = client.post(
            "/api/auth/setup", json={"username": "operator", "password": "fixture-pass"}
        ).json()
        machine = {"mode": "local", "name": "Local"}
        assert client.post("/api/vps/machines", json=machine).status_code == 403
        client.headers["X-CSRF-Token"] = auth["csrf"]
        ident = client.post("/api/vps/machines", json=machine).json()["id"]
        assert client.get("/api/vps/machines").json()[0]["id"] == ident
        assert (
            client.post(
                f"/api/vps/machines/{ident}/install", json={"packages": ["other"]}
            ).status_code
            == 422
        )
        assert client.post("/api/auth/logout", json={}).status_code == 200
        assert client.get("/api/vps/machines").status_code == 401


def test_batch_queues_distinct_targets_and_reports_missing(tmp_path, monkeypatch):
    from apps.vps_manager.backend import app as module
    monkeypatch.setattr(module, "worker", lambda machine, action, params, emit: {"packages":params["packages"]})
    with TestClient(create_app(tmp_path),base_url="http://127.0.0.1",headers={"X-MongoDB-Manager":"1"}) as client:
        auth = client.post("/api/auth/setup",json={"username":"operator","password":"fixture-pass"}).json()
        client.headers["X-CSRF-Token"]=auth["csrf"]
        ids=[client.post("/api/vps/machines",json={"name":host,"host":host}).json()["id"] for host in ["web-a.test","web-b.test"]]
        results=client.post("/api/vps/batches/install",json={"machines":[*ids,ids[0],"gone"],"operation":{"packages":["nginx"]}}).json()
        assert [row["machine"] for row in results]==[*ids,"gone"]
        for row in results[:2]:
            assert client.get("/api/vps/jobs/"+row["job"]).json()["machine_id"]==row["machine"]
        assert "error" in results[2]


def test_account_job_failure_keeps_stage_and_redacts_password(tmp_path, monkeypatch):
    import time
    from apps.vps_manager.backend import app as module
    secret = "test-secret-only-in-memory"
    def account_call(machine, action, params=None, emit=None):
        if action=="identity":
            if machine.get("ssh_auth")=="password":
                raise RuntimeError("test authentication failed")
            return {"user":"opc","connection":"192.0.2.1 1000 192.0.2.2 22","sudo":True}
        if action=="policy":
            return {"password":"no","pubkey":"yes"}
        if action=="change":
            assert params["password"]==secret
            emit("Đã đặt mật khẩu Linux cho opc")
            emit("verify-ticket:"+"a"*32)
        raise AssertionError(action)
    monkeypatch.setattr(module,"account_call",account_call)
    with TestClient(create_app(tmp_path),base_url="http://127.0.0.1",headers={"X-MongoDB-Manager":"1"}) as client:
        auth=client.post("/api/auth/setup",json={"username":"admin","password":"fixture-pass"}).json()
        client.headers["X-CSRF-Token"]=auth["csrf"]
        machine=client.post("/api/vps/machines",json={"name":"Oracle","host":"oracle.test","user":"opc"}).json()["id"]
        job=client.post(f"/api/vps/machines/{machine}/password",json={"password":secret,"enable":True}).json()["id"]
        for _ in range(100):
            result=client.get("/api/vps/jobs/"+job).json()
            if result["status"]=="failed":
                break
            time.sleep(.02)
        assert "Timer" in result["error"]
        assert secret not in str(result) and "verify-ticket" not in str(result)
        assert secret not in str(client.app.state.store.all("machines"))


def test_install_catalog_dependencies_and_shell_syntax():
    import subprocess
    from apps.vps_manager.backend.app import INSTALL,CATALOG,KITS
    from apps.vps_manager.backend.worker import UNINSTALL_RECIPES
    assert set(INSTALL)==set(CATALOG)
    def visit(item,path):
        assert item not in path
        for dep in INSTALL[item].get("deps",[]):
            visit(dep,path+[item])
    for item,entry in INSTALL.items():
        visit(item,[])
        for key in ("probe","install"):
            if key in entry:
                subprocess.run(["bash","-n"],input=entry[key],text=True,check=True)
        if "install" in entry:
            assert item in UNINSTALL_RECIPES
    kit_items={pkg for items in KITS.values() for pkg in items}
    assert {item for item,entry in INSTALL.items() if not entry.get("hidden")} <= kit_items
    assert INSTALL["libasound2"]["apt"]==["libasound2t64","libasound2"]
    assert INSTALL["g++"]["dnf"]==["gcc-c++"]


def test_overview_snapshot(tmp_path, monkeypatch):
    from apps.vps_manager.backend import app as module
    from unittest.mock import Mock
    probe=Mock(side_effect=[{"host":"one"},{"host":"two"}])
    monkeypatch.setattr(module,"worker",probe)
    with TestClient(create_app(tmp_path),base_url="http://127.0.0.1",headers={"X-MongoDB-Manager":"1"}) as client:
        auth=client.post("/api/auth/setup",json={"username":"admin","password":"fixture-pass"}).json()
        client.headers["X-CSRF-Token"]=auth["csrf"]
        ident=client.post("/api/vps/machines",json={"name":"Test","host":"vm.test"}).json()["id"]
        path="/api/vps/machines/"+ident
        assert client.get(path).json()["host"]=="one"
        assert client.get(path).json()["host"]=="one"
        assert client.get(path+"?refresh=true").json()["host"]=="two"
        assert probe.call_count==2


def test_machine_accepts_shared_mongo_fields(tmp_path):
    with TestClient(create_app(tmp_path), base_url="http://127.0.0.1", headers={"X-MongoDB-Manager": "1"}) as client:
        auth = client.post("/api/auth/setup", json={"username": "operator", "password": "fixture-pass"}).json()
        client.headers["X-CSRF-Token"] = auth["csrf"]
        body = {"name": "vps-1", "auto_name": True, "mode": "ssh", "host": "203.0.113.5", "port": 22, "user": "root", "ssh_auth": "password",
                "ssh_password": "x", "votes": 1, "priority": 1, "mongo_endpoint": "203.0.113.5:27017"}
        assert client.post("/api/vps/machines", json=body).status_code == 201
        assert client.post("/api/vps/machines", json=dict(body, profile_id="p")).status_code == 422


def test_server_list_edit_delete(tmp_path):
    with TestClient(create_app(tmp_path), base_url="http://127.0.0.1", headers={"X-MongoDB-Manager": "1"}) as client:
        auth = client.post("/api/auth/setup", json={"username": "operator", "password": "fixture-pass"}).json()
        client.headers["X-CSRF-Token"] = auth["csrf"]
        body = {"name": "a", "mode": "ssh", "host": "203.0.113.5", "ssh_auth": "password", "ssh_password": "secret-pw"}
        ident = client.post("/api/vps/machines", json=body).json()["id"]
        listing = client.get("/api/vps/servers")
        assert "secret-pw" not in listing.text and listing.json()[0]["has_ssh_password"]
        edited = dict(body, name="b", ssh_password=None)
        assert client.put(f"/api/vps/servers/{ident}", json=edited).json()["name"] == "b"
        assert client.delete(f"/api/vps/servers/{ident}").status_code == 200
        assert client.get("/api/vps/servers").json() == []


def test_connection_test_reuses_saved_ssh_password(tmp_path, monkeypatch):
    from apps.vps_manager.backend import app as module

    seen = []
    monkeypatch.setattr(module, "probe_host_key", lambda machine: b"fake-key")
    monkeypatch.setattr(module, "fingerprint", lambda key: "SHA256:fakefp")
    monkeypatch.setattr(module, "enroll_host_key", lambda machine, expected: None)

    def fake_account_info(machine):
        seen.append(dict(machine))
        return {"user": machine["user"], "hostname": "vps-new", "sudo": True}

    monkeypatch.setattr(module, "account_info", fake_account_info)

    with TestClient(create_app(tmp_path), base_url="http://127.0.0.1", headers={"X-MongoDB-Manager": "1"}) as client:
        auth = client.post("/api/auth/setup", json={"username": "operator", "password": "fixture-pass"}).json()
        client.headers["X-CSRF-Token"] = auth["csrf"]
        body = {"name": "a", "mode": "ssh", "host": "203.0.113.5", "port": 22, "user": "root", "ssh_auth": "password", "ssh_password": "secret-pw"}
        ident = client.post("/api/vps/machines", json=body).json()["id"]

        # 1. Editing IP without re-entering password reuses saved password via machine_id
        payload = {"name": "a", "mode": "ssh", "host": "203.0.113.99", "port": 22, "user": "root", "ssh_auth": "password", "ssh_password": None, "machine_id": ident}
        probe = client.post("/api/vps/connection-test", json={**payload, "expected": ""})
        assert probe.status_code == 200 and probe.json()["fingerprint"] == "SHA256:fakefp"
        res = client.post("/api/vps/connection-test", json={**payload, "expected": "SHA256:fakefp"})
        assert res.status_code == 200 and res.json()["hostname"] == "vps-new"
        assert seen[-1]["host"] == "203.0.113.99" and seen[-1]["ssh_password"] == "secret-pw"

        # 2. Providing a new password uses the new password instead of the stored one
        res_new = client.post("/api/vps/connection-test", json={**payload, "ssh_password": "new-pw", "expected": "SHA256:fakefp"})
        assert res_new.status_code == 200
        assert seen[-1]["ssh_password"] == "new-pw"

        # 3. Missing password without machine_id returns 422
        missing = client.post("/api/vps/connection-test", json={"name": "a", "mode": "ssh", "host": "203.0.113.99", "ssh_auth": "password", "ssh_password": None, "expected": ""})
        assert missing.status_code == 422

        # 4. Unknown machine_id with missing password returns 404
        unknown = client.post("/api/vps/connection-test", json={**payload, "machine_id": "nonexistent", "expected": ""})
        assert unknown.status_code == 404


def test_cloudflare_token_saved_and_loaded_per_workspace(tmp_path):
    with TestClient(create_app(tmp_path), base_url="http://127.0.0.1", headers={"X-MongoDB-Manager": "1"}) as client:
        auth = client.post("/api/auth/setup", json={"username": "operator", "password": "fixture-pass"}).json()
        client.headers["X-CSRF-Token"] = auth["csrf"]
        assert client.get("/api/vps/cloudflare-token").json() == {"token": "", "name": "default"}

        ident = client.post("/api/vps/machines", json={
            "name": "vps-cf", "mode": "ssh", "host": "203.0.113.5", "ssh_auth": "password", "ssh_password": "pw",
        }).json()["id"]
        res = client.post("/api/vps/batches/cloudflare-token", json={
            "machines": [ident],
            "operation": {"token": "cfut_saved_token_1234567890", "name": "zm", "update_renewal": True},
        })
        assert res.status_code == 202
        assert client.get("/api/vps/cloudflare-token").json() == {
            "token": "cfut_saved_token_1234567890",
            "name": "zm",
        }


def test_detect_project_zm_manager_python_8765(tmp_path):
    from apps.vps_manager.backend.deploy_worker import detect_from_files

    (tmp_path / "requirements-web.txt").write_text("fastapi\nuvicorn\n", encoding="utf-8")
    (tmp_path / "gateway").mkdir()
    (tmp_path / "gateway" / "app.py").write_text("app = None\n", encoding="utf-8")
    (tmp_path / "apps" / "vps_manager").mkdir(parents=True)
    info = detect_from_files(tmp_path)
    assert info["project_type"] == "python"
    assert info["port"] == 8765
    assert info["nginx_kind"] == "proxy"
    assert "requirements-web.txt" in info["install_cmd"]


def test_deploy_status_skips_pm2_god_daemon_in_cwd_to_port(monkeypatch, tmp_path):
    from apps.vps_manager.backend import deploy_worker

    app_dir = tmp_path / "zm-manager"
    app_dir.mkdir()
    norm_dir = str(app_dir)

    monkeypatch.setattr(deploy_worker, "probe_used_ports", lambda: [4003, 8765])
    monkeypatch.setattr(
        deploy_worker,
        "_scan_listening_pids",
        lambda: [
            {"pid": 2143419, "port": 4003, "process": "PM2 v7.0.4: God"},
            {"pid": 9999, "port": 8765, "process": "python3"},
        ],
    )
    monkeypatch.setattr(
        deploy_worker,
        "_scan_nginx_vhosts",
        lambda: ({4003: ["api.zm.io.vn"], 8765: ["vm.zm.io.vn"]}, []),
    )
    monkeypatch.setattr(deploy_worker, "_probe_git_dir", lambda d, run_user="root": {})
    monkeypatch.setattr(
        deploy_worker,
        "run_root",
        lambda *a, **k: type("P", (), {"stdout": "inactive\ndead\n0\n"})(),
    )
    monkeypatch.setattr(
        deploy_worker.os,
        "readlink",
        lambda path: norm_dir if path in ("/proc/2143419/cwd", "/proc/9999/cwd") else "",
    )

    res = deploy_worker.deploy_status({
        "apps": [
            {
                "id": "8",
                "name": "zm-manager",
                "runtime_mode": "systemd",
                "target_dir": norm_dir,
                "output_dir": ".",
                "managed_origin": "discovered",
                "port": 0,
                "nginx_domain": "",
            }
        ]
    })
    st = res["statuses"]["8"]
    assert st["listening_port"] == 8765
    assert st["nginx_domain"] == "vm.zm.io.vn"
    assert st["port_listening"] is True


def test_deploy_discover_finds_sibling_pm2_processes_in_same_dir(monkeypatch, tmp_path):
    from apps.vps_manager.backend import deploy_worker

    proj_dir = tmp_path / "monorepo"
    proj_dir.mkdir()
    norm_dir = str(proj_dir)

    monkeypatch.setattr(deploy_worker, "_scan_nginx_vhosts", lambda: ({}, []))
    monkeypatch.setattr(deploy_worker, "_scan_listening_pids", lambda: [])
    monkeypatch.setattr(deploy_worker, "_scan_compose_projects", lambda: {})
    monkeypatch.setattr(deploy_worker, "_scan_docker_containers", lambda: {})
    monkeypatch.setattr(deploy_worker, "_scan_custom_systemd_units", lambda *a, **k: ([], set()))
    monkeypatch.setattr(
        deploy_worker,
        "_scan_pm2_all",
        lambda users: {
            "3000-api": {"name": "3000-api", "user": "root", "cwd": norm_dir, "status": "online", "pid": 101, "restarts": 0},
            "3000-cron": {"name": "3000-cron", "user": "root", "cwd": norm_dir, "status": "online", "pid": 102, "restarts": 0},
            "3001-socket": {"name": "3001-socket", "user": "root", "cwd": norm_dir, "status": "online", "pid": 103, "restarts": 0},
        },
    )

    res = deploy_worker.deploy_discover({
        "login_user": "root",
        "existing_apps": [
            {
                "id": "1",
                "name": "3000-api",
                "service_name": "3000-api",
                "runtime_mode": "pm2",
                "target_dir": norm_dir,
            }
        ],
    })
    names = [item["name"] for item in res["discovered"]]
    assert "3000-api" not in names
    assert "3000-cron" in names
    assert "3001-socket" in names


def test_deploy_discover_skips_duplicate_systemd_and_pm2_same_dir_port(monkeypatch, tmp_path):
    from apps.vps_manager.backend import deploy_worker

    zm_dir = tmp_path / "zm-manager"
    zm_dir.mkdir()
    norm_dir = str(zm_dir)

    monkeypatch.setattr(deploy_worker, "_scan_nginx_vhosts", lambda: ({}, []))
    monkeypatch.setattr(
        deploy_worker,
        "_scan_listening_pids",
        lambda: [{"pid": 5001, "port": 8765, "process": "python3"}],
    )
    monkeypatch.setattr(deploy_worker, "_scan_compose_projects", lambda: {})
    monkeypatch.setattr(deploy_worker, "_scan_docker_containers", lambda: {})
    monkeypatch.setattr(
        deploy_worker,
        "_scan_custom_systemd_units",
        lambda *a, **k: (
            [{
                "service_name": "mongodb-manager",
                "name": "mongodb-manager",
                "run_user": "root",
                "target_dir": norm_dir,
                "start_cmd": "uvicorn gateway.app:app --port 8765",
                "port": 8765,
                "state": "running",
                "detail": "systemd · active",
                "pid": 5001,
            }],
            {5001},
        ),
    )
    monkeypatch.setattr(
        deploy_worker,
        "_scan_pm2_all",
        lambda users: {
            "mongodb-manager": {"name": "mongodb-manager", "user": "root", "cwd": norm_dir, "status": "online", "pid": 5001, "restarts": 0},
        },
    )

    res = deploy_worker.deploy_discover({
        "login_user": "root",
        "existing_apps": [
            {
                "id": "8",
                "name": "zm-manager",
                "service_name": "zm-manager",
                "runtime_mode": "systemd",
                "target_dir": norm_dir,
                "port": 8765,
            }
        ],
    })
    assert res["discovered"] == []


def test_deploy_discover_keeps_sibling_when_port_from_other_app(monkeypatch, tmp_path):
    from apps.vps_manager.backend import deploy_worker

    proj_dir = tmp_path / "api_express"
    proj_dir.mkdir()
    norm_dir = str(proj_dir)

    monkeypatch.setattr(deploy_worker, "_scan_nginx_vhosts", lambda: ({}, []))
    monkeypatch.setattr(deploy_worker, "_scan_listening_pids", lambda: [])
    monkeypatch.setattr(deploy_worker, "_scan_compose_projects", lambda: {})
    monkeypatch.setattr(deploy_worker, "_scan_docker_containers", lambda: {})
    monkeypatch.setattr(deploy_worker, "_scan_custom_systemd_units", lambda *a, **k: ([], set()))
    monkeypatch.setattr(
        deploy_worker,
        "_scan_pm2_all",
        lambda users: {
            "4003": {"name": "4003", "user": "root", "cwd": norm_dir, "status": "online", "pid": 1, "restarts": 0},
            "3000-cron": {"name": "3000-cron", "user": "root", "cwd": norm_dir, "status": "online", "pid": 2, "pm_port": 3000, "restarts": 0},
        },
    )

    res = deploy_worker.deploy_discover({
        "login_user": "root",
        "existing_apps": [
            {
                "id": "1",
                "name": "4003",
                "service_name": "4003",
                "runtime_mode": "pm2",
                "target_dir": norm_dir,
                "port": 4003,
                "start_cmd": "",
            },
            {
                "id": "2",
                "name": "pm2-logrotate",
                "service_name": "pm2-logrotate",
                "runtime_mode": "pm2",
                "target_dir": "/root/.pm2/modules/x",
                "port": 3000,
                "start_cmd": "",
            },
        ],
    })
    names = [item["name"] for item in res["discovered"]]
    assert "3000-cron" in names
    assert "4003" not in names


def test_deploy_status_shared_dir_pm2_matches_exact_name_and_port(monkeypatch, tmp_path):
    from apps.vps_manager.backend import deploy_worker

    proj_dir = tmp_path / "api_express"
    proj_dir.mkdir()
    (proj_dir / "pm2.api.json").write_text('{"apps":[{"name":"4003","script":"index.js"}]}', encoding="utf-8")
    (proj_dir / ".env").write_text("PORT=4003\n", encoding="utf-8")
    norm_dir = str(proj_dir)

    monkeypatch.setattr(deploy_worker, "_scan_nginx_vhosts", lambda: ({4003: ["api.zm.io.vn"]}, []))
    monkeypatch.setattr(
        deploy_worker,
        "_scan_listening_pids",
        lambda: [
            {"pid": 1001, "port": 4003, "process": "bun"},
            {"pid": 1002, "port": 3000, "process": "bun"},
        ],
    )
    monkeypatch.setattr(deploy_worker.os, "readlink", lambda path: norm_dir if path.startswith("/proc/") else "")
    monkeypatch.setattr(deploy_worker, "_is_port_listening", lambda port: port in {3000, 4003})
    monkeypatch.setattr(
        deploy_worker,
        "_scan_pm2_all",
        lambda users: {
            "4003": {"name": "4003", "user": "root", "exec_path": f"{norm_dir}/index.js", "cwd": norm_dir, "status": "online", "pid": 1001, "pm_port": 4003, "restarts": 0},
            "3000-cron": {"name": "3000-cron", "user": "root", "exec_path": f"{norm_dir}/cron.js", "cwd": norm_dir, "status": "online", "pid": 1002, "pm_port": 3000, "restarts": 0},
        },
    )

    res = deploy_worker.deploy_status({
        "apps": [
            {
                "id": "1",
                "name": "3000-cron",
                "service_name": "3000-cron",
                "runtime_mode": "pm2",
                "target_dir": norm_dir,
                "start_cmd": "pm2 start pm2.api.json",
                "managed_origin": "discovered",
                "port": 3000,
                "nginx_domain": "",
            },
            {
                "id": "2",
                "name": "4003",
                "service_name": "4003",
                "runtime_mode": "pm2",
                "target_dir": norm_dir,
                "start_cmd": "pm2 start pm2.api.json",
                "managed_origin": "discovered",
                "port": 4003,
                "nginx_domain": "",
            },
        ]
    })

    st_cron = res["statuses"]["1"]
    assert st_cron["detail"] == "PM2 · online (restarts: 0)"
    assert st_cron["listening_port"] == 3000
    assert st_cron["port_listening"] is True
    assert st_cron["nginx_domain"] == ""

    st_api = res["statuses"]["2"]
    assert st_api["detail"] == "PM2 · online (restarts: 0)"
    assert st_api["listening_port"] == 4003
    assert st_api["port_listening"] is True
    assert st_api["nginx_domain"] == "api.zm.io.vn"


def test_scan_pm2_all_parses_bare_numeric_port_env(monkeypatch):
    from apps.vps_manager.backend import deploy_worker

    class DummyProc:
        returncode = 0
        stdout = '[{"name":"3000-cron","pm_id":1,"pid":222,"pm2_env":{"status":"online","restart_time":0,"pm_cwd":"/home/api_express","pm_exec_path":"/home/api_express/cron.ts","PORT":"3000"},"monit":{"memory":1024}}]'

    monkeypatch.setattr(deploy_worker, "user_env_cmd", lambda *a, **k: DummyProc())
    found = deploy_worker._scan_pm2_all(["root"])
    assert found["3000-cron"]["pm_port"] == 3000


def test_start_runtime_pm2_reloads_in_place_when_existing(monkeypatch, tmp_path):
    from apps.vps_manager.backend import deploy_worker

    app_dir = tmp_path / "api"
    app_dir.mkdir()
    (app_dir / "pm2.api.json").write_text('{"apps":[{"name":"api-4003"}]}', encoding="utf-8")

    cmds: list[str] = []
    monkeypatch.setattr(deploy_worker, "user_env_cmd", lambda user, cmd, **k: cmds.append(cmd))
    monkeypatch.setattr(deploy_worker, "atomic_write", lambda path, content, **k: path.write_text(content, encoding="utf-8"))

    # 1. Direct PM2: first deploy uses pm2 start
    monkeypatch.setattr(deploy_worker, "_scan_pm2_all", lambda users: {})
    res_first = deploy_worker.start_runtime(
        {"runtime_mode": "pm2", "service_name": "api-4003", "start_cmd": "pm2 start pm2.api.json", "port": 4003},
        app_dir,
        "root",
        [],
    )
    assert res_first.get("reloaded") is None
    assert "pm2 start pm2.api.json" in cmds[-1]

    # 2. Direct PM2: existing process uses pm2 reload --update-env without pm2 delete/start
    monkeypatch.setattr(
        deploy_worker,
        "_scan_pm2_all",
        lambda users: {"api-4003": {"name": "api-4003", "exec_path": str(app_dir / "index.js"), "cwd": str(app_dir)}},
    )
    res_reload = deploy_worker.start_runtime(
        {"runtime_mode": "pm2", "service_name": "api-4003", "start_cmd": "pm2 start pm2.api.json", "port": 4003},
        app_dir,
        "root",
        [],
    )
    assert res_reload.get("reloaded") is True
    assert cmds[-1] == "pm2 reload api-4003 --update-env && pm2 save"

    # 3. Wrapper .zm-run.py: existing process pointing to .zm-run.py uses pm2 reload --update-env
    runner_path = str(app_dir / ".zm-run.py")
    monkeypatch.setattr(
        deploy_worker,
        "_scan_pm2_all",
        lambda users: {"my-web": {"name": "my-web", "exec_path": runner_path, "cwd": str(app_dir)}},
    )
    res_wrap = deploy_worker.start_runtime(
        {"runtime_mode": "pm2", "service_name": "my-web", "start_cmd": "bun run start", "port": 3000},
        app_dir,
        "root",
        [],
    )
    assert res_wrap.get("reloaded") is True
    assert cmds[-1] == "pm2 reload my-web --update-env && pm2 save"


def test_deploy_status_clears_stale_domain_from_sibling_port(monkeypatch, tmp_path):
    from apps.vps_manager.backend import deploy_worker

    proj_dir = tmp_path / "api_express"
    proj_dir.mkdir()
    norm_dir = str(proj_dir)

    monkeypatch.setattr(deploy_worker, "_scan_nginx_vhosts", lambda: ({4003: ["api.zm.io.vn"]}, []))
    monkeypatch.setattr(
        deploy_worker,
        "_scan_listening_pids",
        lambda: [
            {"pid": 1001, "port": 4003, "process": "bun"},
            {"pid": 1002, "port": 3000, "process": "bun"},
            {"pid": 1003, "port": 5000, "process": "bun"},
        ],
    )
    monkeypatch.setattr(deploy_worker.os, "readlink", lambda path: norm_dir if path.startswith("/proc/") else "")
    monkeypatch.setattr(deploy_worker, "_is_port_listening", lambda port: port in {3000, 4003, 5000})
    monkeypatch.setattr(
        deploy_worker,
        "_scan_pm2_all",
        lambda users: {
            "4003": {"name": "4003", "user": "root", "exec_path": f"{norm_dir}/index.js", "cwd": norm_dir, "status": "online", "pid": 1001, "pm_port": 4003, "restarts": 0},
            "3000-cron": {"name": "3000-cron", "user": "root", "exec_path": f"{norm_dir}/cron.js", "cwd": norm_dir, "status": "online", "pid": 1002, "pm_port": 3000, "restarts": 0},
            "5000-tunnel": {"name": "5000-tunnel", "user": "root", "exec_path": f"{norm_dir}/tunnel.js", "cwd": norm_dir, "status": "online", "pid": 1003, "pm_port": 5000, "restarts": 0},
        },
    )

    res = deploy_worker.deploy_status({
        "apps": [
            {
                "id": "1",
                "name": "3000-cron",
                "service_name": "3000-cron",
                "runtime_mode": "pm2",
                "target_dir": norm_dir,
                "managed_origin": "discovered",
                "port": 3000,
                "nginx_domain": "api.zm.io.vn",
            },
            {
                "id": "2",
                "name": "4003",
                "service_name": "4003",
                "runtime_mode": "pm2",
                "target_dir": norm_dir,
                "managed_origin": "discovered",
                "port": 4003,
                "nginx_domain": "api.zm.io.vn",
            },
            {
                "id": "3",
                "name": "5000-tunnel",
                "service_name": "5000-tunnel",
                "runtime_mode": "pm2",
                "target_dir": norm_dir,
                "managed_origin": "discovered",
                "port": 5000,
                "nginx_domain": "tunnel.example.com",
            },
        ]
    })

    st_cron = res["statuses"]["1"]
    assert st_cron["listening_port"] == 3000
    assert st_cron["nginx_domain"] == ""
    assert st_cron["nginx_domain_sync"] is True

    st_api = res["statuses"]["2"]
    assert st_api["listening_port"] == 4003
    assert st_api["nginx_domain"] == "api.zm.io.vn"
    assert st_api["nginx_domain_sync"] is False

    st_tunnel = res["statuses"]["3"]
    assert st_tunnel["nginx_domain_sync"] is False


def test_deploy_status_does_not_fallback_to_stale_saved_port_for_domain(monkeypatch, tmp_path):
    from apps.vps_manager.backend import deploy_worker

    proj_dir = tmp_path / "api_express"
    proj_dir.mkdir()
    norm_dir = str(proj_dir)

    monkeypatch.setattr(deploy_worker, "_scan_nginx_vhosts", lambda: ({4003: ["api.zm.io.vn"]}, []))
    monkeypatch.setattr(deploy_worker, "_scan_listening_pids", lambda: [{"pid": 1002, "port": 3000, "process": "bun"}])
    monkeypatch.setattr(deploy_worker, "_is_port_listening", lambda port: port in {3000, 4003})
    monkeypatch.setattr(
        deploy_worker,
        "_scan_pm2_all",
        lambda users: {
            "3000-cron": {"name": "3000-cron", "user": "root", "exec_path": f"{norm_dir}/cron.js", "cwd": norm_dir, "status": "online", "pid": 1002, "pm_port": 3000, "restarts": 0},
        },
    )

    res = deploy_worker.deploy_status({
        "apps": [
            {
                "id": "1",
                "name": "3000-cron",
                "service_name": "3000-cron",
                "runtime_mode": "pm2",
                "target_dir": norm_dir,
                "managed_origin": "discovered",
                "port": 4003,
                "nginx_domain": "",
            },
        ]
    })

    st = res["statuses"]["1"]
    assert st["listening_port"] == 3000
    assert st["nginx_domain"] == ""


def test_inspect_path_does_not_borrow_sibling_pm2_domain(monkeypatch, tmp_path):
    from apps.vps_manager.backend import deploy_worker

    proj_dir = tmp_path / "api_express"
    proj_dir.mkdir()
    (proj_dir / ".env").write_text("PORT=4003\n", encoding="utf-8")
    norm_dir = str(proj_dir)

    monkeypatch.setattr(deploy_worker, "probe_tools", lambda user: {})
    monkeypatch.setattr(deploy_worker, "probe_used_ports", lambda: [3000, 4003])
    monkeypatch.setattr(deploy_worker, "_scan_nginx_vhosts", lambda: ({4003: ["api.zm.io.vn"]}, []))
    monkeypatch.setattr(
        deploy_worker,
        "_scan_listening_pids",
        lambda: [
            {"pid": 1001, "port": 4003, "process": "bun"},
            {"pid": 1002, "port": 3000, "process": "bun"},
        ],
    )
    monkeypatch.setattr(deploy_worker.os, "readlink", lambda path: norm_dir if path.startswith("/proc/") else "")
    monkeypatch.setattr(
        deploy_worker,
        "_scan_pm2_all",
        lambda users: {
            "4003": {"name": "4003", "user": "root", "exec_path": f"{norm_dir}/index.js", "cwd": norm_dir, "status": "online", "pid": 1001, "pm_port": 4003, "restarts": 0},
            "3000-cron": {"name": "3000-cron", "user": "root", "exec_path": f"{norm_dir}/cron.js", "cwd": norm_dir, "status": "online", "pid": 1002, "pm_port": 3000, "restarts": 0},
        },
    )

    info_cron = deploy_worker.inspect_path({"target_dir": norm_dir, "run_user": "root", "service_name": "3000-cron", "port": 0})
    assert info_cron.get("detected_port") == 3000
    assert info_cron["nginx_domain"] == ""

    info_api = deploy_worker.inspect_path({"target_dir": norm_dir, "run_user": "root", "service_name": "4003", "port": 0})
    assert info_api.get("detected_port") == 4003
    assert info_api["nginx_domain"] == "api.zm.io.vn"


def test_deploy_discover_pm2_without_real_port_does_not_attach_default_domain(monkeypatch, tmp_path):
    from apps.vps_manager.backend import deploy_worker

    proj_dir = tmp_path / "api_express"
    proj_dir.mkdir()
    norm_dir = str(proj_dir)

    monkeypatch.setattr(deploy_worker, "_scan_nginx_vhosts", lambda: ({3000: ["web.example.com"]}, []))
    monkeypatch.setattr(deploy_worker, "_scan_listening_pids", lambda: [])
    monkeypatch.setattr(deploy_worker, "_scan_compose_projects", lambda: {})
    monkeypatch.setattr(deploy_worker, "_scan_docker_standalone_containers", lambda: [])
    monkeypatch.setattr(deploy_worker, "_scan_custom_systemd_units", lambda *a, **k: ([], set()))
    monkeypatch.setattr(
        deploy_worker,
        "_scan_pm2_all",
        lambda users: {
            "3000-cron": {"name": "3000-cron", "user": "root", "cwd": norm_dir, "status": "online", "pid": 222, "restarts": 0},
        },
    )

    res = deploy_worker.deploy_discover({"login_user": "root", "existing_apps": []})
    items = {d["service_name"]: d for d in res["discovered"]}
    assert "3000-cron" in items
    assert items["3000-cron"]["port"] == 0
    assert items["3000-cron"]["nginx_domain"] == ""


def test_deploy_status_pm2_worker_without_port_does_not_claim_other_pm2_port(monkeypatch, tmp_path):
    from apps.vps_manager.backend import deploy_service, deploy_worker

    cron_dir = tmp_path / "api_express"
    cron_dir.mkdir()
    mod_dir = tmp_path / "pm2-logrotate"
    mod_dir.mkdir()

    monkeypatch.setattr(deploy_worker, "_scan_nginx_vhosts", lambda: ({}, []))
    monkeypatch.setattr(
        deploy_worker,
        "_scan_listening_pids",
        lambda: [{"pid": 1002, "port": 3000, "process": "bun"}],
    )
    monkeypatch.setattr(deploy_worker, "_is_port_listening", lambda port: port == 3000)
    monkeypatch.setattr(
        deploy_worker,
        "_scan_pm2_all",
        lambda users: {
            "3000-cron": {"name": "3000-cron", "user": "root", "exec_path": str(cron_dir / "cron.js"), "cwd": str(cron_dir), "status": "online", "pid": 1002, "pm_port": 3000, "restarts": 0},
            "pm2-logrotate": {"name": "pm2-logrotate", "user": "root", "exec_path": str(mod_dir / "app.js"), "cwd": str(mod_dir), "status": "online", "pid": 2005, "pm_port": None, "restarts": 0},
        },
    )

    res = deploy_worker.deploy_status({
        "apps": [
            {
                "id": "1",
                "name": "3000-cron",
                "service_name": "3000-cron",
                "runtime_mode": "pm2",
                "target_dir": str(cron_dir),
                "managed_origin": "discovered",
                "port": 3000,
                "nginx_domain": "",
            },
            {
                "id": "6",
                "name": "pm2-logrotate",
                "service_name": "pm2-logrotate",
                "runtime_mode": "pm2",
                "target_dir": str(mod_dir),
                "managed_origin": "discovered",
                "port": 3000,
                "nginx_domain": "",
            },
        ]
    })

    st_cron = res["statuses"]["1"]
    assert st_cron["listening_port"] == 3000
    assert st_cron["port_listening"] is True
    assert st_cron["no_port"] is False

    st_rot = res["statuses"]["6"]
    assert st_rot["listening_port"] is None
    assert st_rot["port_listening"] is False
    assert st_rot["no_port"] is True

    norm = deploy_service.normalize_app_fields(
        {
            "name": "pm2-logrotate",
            "service_name": "pm2-logrotate",
            "source_type": "existing",
            "target_dir": str(mod_dir),
            "runtime_mode": "pm2",
            "port": 0,
            "container_port": 0,
        },
        None,
        "app-rot",
        {"id": "m1"},
    )
    assert norm["port"] == 0


def test_spa_dist_resolves_parent_project_and_git_repo(monkeypatch, tmp_path):
    import subprocess
    from apps.vps_manager.backend import deploy_worker

    mono_root = tmp_path / "vue"
    mono_root.mkdir()
    subprocess.run(["git", "init", "-b", "main"], cwd=mono_root, check=True, capture_output=True)
    subprocess.run(["git", "config", "user.email", "test@example.com"], cwd=mono_root, check=True, capture_output=True)
    subprocess.run(["git", "config", "user.name", "Test"], cwd=mono_root, check=True, capture_output=True)
    subprocess.run(["git", "remote", "add", "origin", "git@github.com:manhgdev/temp_mail.git"], cwd=mono_root, check=True, capture_output=True)

    admin_proj = mono_root / "vue_backend_api"
    (admin_proj / "dist").mkdir(parents=True)
    (admin_proj / "package.json").write_text('{"name":"vue-admin","scripts":{"build":"vite build"}}', encoding="utf-8")

    web_proj = mono_root / "vue_web_api"
    (web_proj / "dist").mkdir(parents=True)
    (web_proj / "package.json").write_text('{"name":"vue-web","scripts":{"build":"vite build"}}', encoding="utf-8")

    subprocess.run(["git", "add", "."], cwd=mono_root, check=True, capture_output=True)
    subprocess.run(["git", "commit", "-m", "init"], cwd=mono_root, check=True, capture_output=True)

    # 1. deploy_status upgrades legacy discovered SPA records pointing at .../dist and detects Git from parent/monorepo
    monkeypatch.setattr(deploy_worker, "_scan_nginx_vhosts", lambda: ({}, []))
    monkeypatch.setattr(deploy_worker, "_scan_listening_pids", lambda: [])
    st_res = deploy_worker.deploy_status({
        "apps": [
            {
                "id": "8",
                "name": "vue_backend_api (zivofly.com/admin/)",
                "service_name": "",
                "runtime_mode": "none",
                "target_dir": str(admin_proj / "dist"),
                "output_dir": ".",
                "managed_origin": "discovered",
                "port": 80,
                "nginx_domain": "zivofly.com",
                "git_url": "",
            },
            {
                "id": "9",
                "name": "vue_web_api",
                "service_name": "",
                "runtime_mode": "none",
                "target_dir": str(web_proj / "dist"),
                "output_dir": ".",
                "managed_origin": "discovered",
                "port": 80,
                "nginx_domain": "zivofly.com",
                "git_url": "",
            },
        ]
    })

    st8 = st_res["statuses"]["8"]
    assert st8["resolved_target_dir"] == str(admin_proj)
    assert st8["resolved_output_dir"] == "dist"
    assert st8["git_url"] == "git@github.com:manhgdev/temp_mail.git"
    assert st8["git_branch"] == "main"
    assert st8["git_commit"]
    assert st8["build_cmd"]

    st9 = st_res["statuses"]["9"]
    assert st9["resolved_target_dir"] == str(web_proj)
    assert st9["resolved_output_dir"] == "dist"
    assert st9["git_url"] == "git@github.com:manhgdev/temp_mail.git"
    assert st9["git_branch"] == "main"

    # 2. deploy_discover also discovers parent project dir + output_dir="dist" + git_url
    monkeypatch.setattr(
        deploy_worker,
        "_scan_nginx_vhosts",
        lambda: (
            {},
            [
                {"domain": "zivofly.com", "names": [], "root": str(admin_proj / "dist"), "location": "/admin/", "project_type": "spa"},
                {"domain": "zivofly.com", "names": [], "root": str(web_proj / "dist"), "location": "/", "project_type": "spa"},
            ],
        ),
    )
    monkeypatch.setattr(deploy_worker, "_scan_pm2_all", lambda users: {})
    monkeypatch.setattr(deploy_worker, "_scan_compose_projects", lambda: {})
    monkeypatch.setattr(deploy_worker, "_scan_docker_standalone_containers", lambda: [])
    monkeypatch.setattr(deploy_worker, "_scan_custom_systemd_units", lambda *a, **k: ([], set()))

    disc = deploy_worker.deploy_discover({"login_user": "root", "existing_apps": []})
    by_dir = {d["target_dir"]: d for d in disc["discovered"]}
    assert str(admin_proj) in by_dir
    assert by_dir[str(admin_proj)]["output_dir"] == "dist"
    assert by_dir[str(admin_proj)]["git_url"] == "git@github.com:manhgdev/temp_mail.git"
    assert by_dir[str(admin_proj)]["git_branch"] == "main"
    assert str(web_proj) in by_dir
    assert by_dir[str(web_proj)]["output_dir"] == "dist"
    assert by_dir[str(web_proj)]["git_url"] == "git@github.com:manhgdev/temp_mail.git"


def test_discovered_spa_deduplicates_on_import_and_list(tmp_path, monkeypatch):
    from apps.vps_manager.backend import app as module

    monkeypatch.setattr(
        module,
        "worker",
        lambda machine, action, params, emit: {
            "statuses": {
                a["id"]: {
                    "state": "ready",
                    "detail": "/home/vue/vue_backend_api/dist",
                    "resolved_target_dir": "/home/vue/vue_backend_api" if a["target_dir"].endswith("/dist") else "",
                    "resolved_output_dir": "dist" if a["target_dir"].endswith("/dist") else "",
                }
                for a in (params.get("apps") or [])
            },
            "used_ports": [],
        },
    )

    app_inst = create_app(tmp_path)
    with TestClient(app_inst, base_url="http://127.0.0.1", headers={"X-MongoDB-Manager": "1"}) as client:
        auth = client.post("/api/auth/setup", json={"username": "admin", "password": "fixture-pass"}).json()
        client.headers["X-CSRF-Token"] = auth["csrf"]
        mid = client.post("/api/vps/machines", json={"mode": "local", "name": "Local"}).json()["id"]

        # 1. Import deduplicates identical static output paths (parent+dist vs .../dist+.)
        imp = client.post(
            f"/api/vps/machines/{mid}/apps/import",
            json={
                "apps": [
                    {
                        "name": "vue_backend_api (/admin/)",
                        "target_dir": "/home/vue/vue_backend_api",
                        "output_dir": "dist",
                        "source_type": "existing",
                        "project_type": "spa",
                        "runtime_mode": "none",
                        "port": 80,
                        "nginx_domain": "zivofly.com",
                    },
                    {
                        "name": "vue_backend_api (zivofly.com/admin/)",
                        "target_dir": "/home/vue/vue_backend_api/dist",
                        "output_dir": ".",
                        "source_type": "existing",
                        "project_type": "spa",
                        "runtime_mode": "none",
                        "port": 80,
                        "nginx_domain": "zivofly.com",
                    },
                ]
            },
        )
        assert imp.status_code == 200
        assert imp.json()["count"] == 1

        # 2. Legacy duplicate already stored in DB gets auto-cleaned on GET /apps
        app_inst.state.store.save(
            "vps-apps",
            {
                "id": "legacy-dup",
                "machine_id": mid,
                "name": "vue_backend_api (zivofly.com/admin/)",
                "service_name": "",
                "target_dir": "/home/vue/vue_backend_api/dist",
                "output_dir": ".",
                "source_type": "existing",
                "project_type": "spa",
                "runtime_mode": "none",
                "port": 80,
                "nginx_domain": "zivofly.com",
                "managed_origin": "discovered",
            },
            "legacy-dup",
        )
        listed = client.get(f"/api/vps/machines/{mid}/apps")
        assert listed.status_code == 200
        assert len(listed.json()["apps"]) == 1
        assert len([a for a in app_inst.state.store.all("vps-apps") if a.get("machine_id") == mid]) == 1
