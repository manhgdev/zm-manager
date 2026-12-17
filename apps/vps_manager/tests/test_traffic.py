import json
from apps.vps_manager.backend import worker


def test_traffic_history(monkeypatch):
    monkeypatch.setattr(worker.shutil, "which", lambda name: None)
    assert worker.traffic_history()["state"] == "missing"
    monkeypatch.setattr(worker.shutil, "which", lambda name: "/usr/bin/vnstat")
    now = worker.time.struct_time((2026, 12, 15, 8, 13, 0, 1, 349, 0))
    monkeypatch.setattr(worker.time, "localtime", lambda: now)
    months = [{"date": {"year": 2026, "month": 11}, "rx": 32, "tx": 22}]
    payload = {"jsonversion": "2", "interfaces": [{"name": "ens3", "traffic": {"month": months}}]}
    monkeypatch.setattr(worker.subprocess, "check_output", lambda *a, **kw: json.dumps(payload))
    history = worker.traffic_history()
    assert history["current"]["month"] == "2026-12"
    assert history["interfaces"][0]["series"]["month"][0]["period"] == "2026-11"
    months.append({"date": {"year": 2026, "month": 12}, "rx": 123, "tx": 0})
    traffic = payload["interfaces"][0]["traffic"]
    sample = dict(date=dict(year=2026, month=12, day=15), time=dict(hour=8, minute=10), rx=123, tx=456)
    traffic.update(fiveminute=[sample], hour=[dict(sample, time=dict(hour=8))], day=[sample],
                   year=[dict(sample, date=dict(year=2026))], total=dict(rx=500, tx=600))
    history = worker.traffic_history()
    series = history["interfaces"][0]["series"]
    assert series["month"][0] == {"period": "2026-12", "rx": 123, "tx": 0}
    assert series["total"][0]["tx"] == 600
    for unit, stamp in history["current"].items():
        assert series[unit][0]["period"] == stamp
    payload["jsonversion"] = "1"
    assert worker.traffic_history()["state"] == "unsupported"


def test_snapshot_survives_reload(tmp_path, monkeypatch):
    from unittest.mock import Mock
    from fastapi.testclient import TestClient
    from apps.vps_manager.backend import app as backend

    read = Mock(side_effect=[{"state": "ok", "interfaces": [1]}, {"state": "ok", "interfaces": [2]}, OSError()])
    monkeypatch.setattr(backend, "worker", read)
    with TestClient(backend.create_app(tmp_path), base_url="http://127.0.0.1", headers={"X-MongoDB-Manager": "1"}) as client:
        auth = client.post("/api/auth/setup", json={"username": "operator", "password": "fixture-pass"}).json()
        client.headers["X-CSRF-Token"] = auth["csrf"]
        machine = client.post("/api/vps/machines", json={"mode": "local", "name": "Local"}).json()
        url = "/api/vps/machines/" + machine["id"] + "/traffic"
        first = client.get(url).json()
        assert first["checked"] and client.get(url).json() == first
        read.assert_called_once()
        updated = client.get(url + "?reload=true").json()
        assert updated["interfaces"] == [2]
        assert client.get(url + "?reload=true").json() == dict(updated, refresh_failed=True)
        assert client.get(url).json() == updated
        assert read.call_count == 3


def test_traffic_filters_docker_virtual_nics_and_refreshes_stale_cache(tmp_path, monkeypatch):
    from unittest.mock import Mock
    from fastapi.testclient import TestClient
    from apps.vps_manager.backend import app as backend

    monkeypatch.setattr(worker.shutil, "which", lambda name: "/usr/bin/vnstat")
    now = worker.time.struct_time((2026, 12, 18, 2, 15, 0, 4, 352, 0))
    monkeypatch.setattr(worker.time, "localtime", lambda: now)
    sample = {"date": {"year": 2026, "month": 12}, "rx": 1000, "tx": 2000}
    payload = {
        "jsonversion": "2",
        "interfaces": [
            {"name": "br-050e7008f4fa", "traffic": {"month": [sample], "total": {"rx": 3248, "tx": 11593}}},
            {"name": "docker0", "traffic": {"month": [sample], "total": {"rx": 857953, "tx": 781317}}},
            {"name": "veth03a7246", "traffic": {"month": [sample], "total": {"rx": 3492, "tx": 7672}}},
            {"name": "lo", "traffic": {"month": [sample], "total": {"rx": 100, "tx": 100}}},
            {"name": "eth0", "traffic": {"month": [{"date": {"year": 2026, "month": 12}, "rx": 27991446, "tx": 33867223}], "total": {"rx": 27991446, "tx": 33867223}}},
        ],
    }
    monkeypatch.setattr(worker.subprocess, "check_output", lambda *a, **kw: json.dumps(payload))
    filtered = worker.traffic_history()
    assert filtered["state"] == "ok"
    assert [nic["name"] for nic in filtered["interfaces"]] == ["eth0"]

    # Stale cached snapshots ("missing", zero-month empty snapshot, or polluted with br-*) auto-refresh on GET
    empty_zero = {"state": "ok", "interfaces": [{"name": "eth0", "series": {"month": [], "total": [{"period": "total", "rx": 0, "tx": 0}]}}]}
    polluted = {"state": "ok", "interfaces": [{"name": "br-050e7008f4fa", "series": {"month": [{"period": "2026-12", "rx": 1, "tx": 1}]}}]}
    clean_ok = {"state": "ok", "interfaces": [{"name": "eth0", "series": {"month": [{"period": "2026-12", "rx": 27991446, "tx": 33867223}]}}]}
    read = Mock(side_effect=[{"state": "missing"}, empty_zero, polluted, clean_ok])
    monkeypatch.setattr(backend, "worker", read)
    with TestClient(backend.create_app(tmp_path), base_url="http://127.0.0.1", headers={"X-MongoDB-Manager": "1"}) as client:
        auth = client.post("/api/auth/setup", json={"username": "operator", "password": "fixture-pass"}).json()
        client.headers["X-CSRF-Token"] = auth["csrf"]
        machine = client.post("/api/vps/machines", json={"mode": "local", "name": "Local"}).json()
        url = "/api/vps/machines/" + machine["id"] + "/traffic"
        assert client.get(url).json()["state"] == "missing"
        assert client.get(url).json()["interfaces"][0]["series"]["month"] == []
        assert client.get(url).json()["interfaces"][0]["name"] == "br-050e7008f4fa"
        ok_resp = client.get(url).json()
        assert ok_resp["interfaces"][0]["name"] == "eth0"
        # Once clean_ok is cached, subsequent GET reuses snapshot without calling worker again
        assert client.get(url).json() == ok_resp
        assert read.call_count == 4

