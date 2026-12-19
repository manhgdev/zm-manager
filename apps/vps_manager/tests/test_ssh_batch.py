from contextlib import contextmanager
from fastapi.testclient import TestClient

from apps.vps_manager.backend.app import create_app


@contextmanager
def _authed_client(tmp_path):
    with TestClient(
        create_app(tmp_path),
        base_url="http://127.0.0.1",
        headers={"X-MongoDB-Manager": "1"},
    ) as client:
        setup = client.post(
            "/api/auth/setup",
            json={"username": "vpsadmin", "password": "Strong-Admin-Pass-2026!"},
        )
        assert setup.status_code == 200
        client.headers["X-CSRF-Token"] = setup.json()["csrf"]
        yield client


def test_batch_ssh_update_shared_password_preserves_per_host_user_and_port(tmp_path):
    with _authed_client(tmp_path) as api:
        m1 = api.post(
            "/api/vps/machines",
            json={
                "name": "vps-1",
                "mode": "ssh",
                "host": "10.0.0.11",
                "port": 22,
                "user": "root",
                "ssh_auth": "password",
                "ssh_password": "old-pass-1",
            },
        ).json()
        m2 = api.post(
            "/api/vps/machines",
            json={
                "name": "vps-2",
                "mode": "ssh",
                "host": "10.0.0.12",
                "port": 2222,
                "user": "ubuntu",
                "ssh_auth": "key",
                "identity": "~/.ssh/id_ed25519",
            },
        ).json()

        res = api.patch(
            "/api/vps/servers/ssh-batch",
            json={
                "machine_ids": [m1["id"], m2["id"]],
                "ssh_auth": "password",
                "ssh_password": "shared-vps-password-2026",
            },
        )
        assert res.status_code == 200
        data = res.json()
        assert data["updated"] == 2
        assert "shared-vps-password-2026" not in res.text

        by_id = {item["id"]: item for item in data["machines"]}
        assert by_id[m1["id"]]["user"] == "root"
        assert by_id[m1["id"]]["port"] == 22
        assert by_id[m1["id"]]["has_ssh_password"] is True
        assert by_id[m2["id"]]["user"] == "ubuntu"
        assert by_id[m2["id"]]["port"] == 2222
        assert by_id[m2["id"]]["ssh_auth"] == "password"
        assert by_id[m2["id"]]["has_ssh_password"] is True

        # Verify stored password updated on both machines
        assert api.post(f"/api/vps/servers/{m1['id']}/reveal-password").json()["password"] == "shared-vps-password-2026"
        assert api.post(f"/api/vps/servers/{m2['id']}/reveal-password").json()["password"] == "shared-vps-password-2026"


def test_batch_ssh_update_key_and_validation(tmp_path):
    with _authed_client(tmp_path) as api:
        m1 = api.post(
            "/api/vps/machines",
            json={
                "name": "vps-a",
                "mode": "ssh",
                "host": "10.0.0.21",
                "port": 22,
                "user": "root",
                "ssh_auth": "key",
                "identity": "",
            },
        ).json()
        local = api.post("/api/vps/machines", json={"name": "Local", "mode": "local"}).json()

        # Rejects local machine in SSH batch
        assert api.patch(
            "/api/vps/servers/ssh-batch",
            json={"machine_ids": [m1["id"], local["id"]], "ssh_auth": "password", "ssh_password": "pw123456"},
        ).status_code == 422

        # Rejects password mode when machine has no saved password and password is omitted
        assert api.patch(
            "/api/vps/servers/ssh-batch",
            json={"machine_ids": [m1["id"]], "ssh_auth": "password"},
        ).status_code == 422

        # Update user, port and SSH key
        ok = api.patch(
            "/api/vps/servers/ssh-batch",
            json={
                "machine_ids": [m1["id"]],
                "user": "deploy",
                "port": 2200,
                "ssh_auth": "key",
                "identity": "~/.ssh/id_deploy",
            },
        )
        assert ok.status_code == 200
        item = ok.json()["machines"][0]
        assert item["user"] == "deploy"
        assert item["port"] == 2200
        assert item["ssh_auth"] == "key"
        assert item["identity"] == "~/.ssh/id_deploy"
        assert item["has_ssh_password"] is False
