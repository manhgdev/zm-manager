from datetime import datetime, timezone
from types import SimpleNamespace
from unittest.mock import Mock

import oci
import pytest
from fastapi.testclient import TestClient
from apps.vps_manager.backend import oci_cost
from apps.vps_manager.backend.app import create_app


def test_first_load_and_cached_reload(tmp_path, monkeypatch):
    report = dict(month=datetime.now(timezone.utc).strftime("%Y-%m"), services={"USD": {"Compute": 0}},
                  cpu=5, ram=12, errors=[])
    summary = Mock(return_value=report)
    monkeypatch.setattr(oci_cost, "summary", summary)
    detect = Mock(return_value="paid")
    monkeypatch.setattr(oci_cost, "detect_plan", detect)
    app = create_app(tmp_path)
    with TestClient(app, base_url="http://127.0.0.1", headers={"X-MongoDB-Manager": "1"}) as client:
        auth = client.post("/api/auth/setup", json={"username": "operator", "password": "fixture-pass"}).json()
        client.headers["X-CSRF-Token"] = auth["csrf"]
        machine = client.post("/api/vps/machines", json={"mode": "local", "name": "Local"}).json()
        path = "/api/vps/machines/" + machine["id"]
        assert not client.get(path + "/oci-cost").json()["linked"]
        key = client.post("/api/vps/oci/accounts", json={
            "auth": "instance_principal", "name": "Demo", "region": "ap-singapore-1"
        }).json()["id"]
        assert client.put(path + "/oci-link", json={"account_id": key}).is_success
        assert client.put(f"/api/vps/oci/accounts/{key}/expenses", json={"rate": 25000}).is_success
        assert client.get(path + "/oci-cost").json()["settings"]["rate"] == 25000
        assert client.get(path + "/oci-cost").json()["settings"]["plan"] == "unknown"
        settings_url = f"/api/vps/oci/accounts/{key}/expenses"
        for plan in ("free", "paid", "custom"):
            assert client.put(settings_url, json={"plan": plan}).is_success
            assert client.get(path + "/oci-cost").json()["settings"]["plan"] == plan
        assert client.put(settings_url, json={"plan": "invalid"}).status_code == 422
        assert client.put(settings_url, json={"plan": "unknown"}).is_success
        detect.assert_not_called()
        summary.assert_not_called()
        url = path + "/oci-cost?account_id=" + key
        first = client.post(url + "&initial=true").json()
        assert first["loaded_at"]
        assert client.post(url + "&initial=true").json() == first
        assert client.post(url).status_code == 429
        cached = client.get(path + "/oci-cost").json()["report"]
        assert cached["loaded_at"] and cached["services"] == report["services"]
        assert cached["detected_plan"] == "paid"
        detect.assert_called_once()
        summary.assert_called_once()
        monkeypatch.setattr(oci_cost, "allow_request", lambda _: True)
        summary.return_value = dict(services=None, errors=["403"])
        assert client.post(url).json()["refresh_failed"]
        assert client.get(path + "/oci-cost").json()["report"] == cached
        monkeypatch.setattr("apps.vps_manager.backend.app.now", lambda: "2099-01-01")
        assert client.get(path + "/oci-cost").json()["report"] is None


@pytest.mark.parametrize("status", [403, 429, None])
def test_usage(monkeypatch, status):
    client = Mock()
    monkeypatch.setattr(oci_cost, "clients", lambda _: (oci, "tenant", {}, {}))
    monkeypatch.setattr(oci.usage_api, "UsageapiClient", lambda *a, **kw: client)
    query = client.request_summarized_usages
    if status:
        error = RuntimeError("private")
        error.status = status
        query.side_effect = error
    else:
        def page(**kwargs):
            return SimpleNamespace(data=SimpleNamespace(items=[SimpleNamespace(**kwargs)]), headers={})
        query.side_effect = [page(currency="USD", service="Compute", computed_amount=0),
                             page(sku_name="Compute Ampere A1 Memory", unit="GB Hours", computed_quantity=42)]
    result = oci_cost.summary({})
    if status:
        assert result["errors"] == [str(status)]
        query.assert_called_once()
    else:
        assert result["services"] == {"USD": {"Compute": 0}}
        assert result["ram"] == 42 and result["cpu"] is None


@pytest.mark.parametrize("plans,expected", [(["PAYG"], "paid"), (["FREE_TIER"], "free"),
                                            (["FREE_TIER", "PAYG"], "unknown"), ([], "unknown")])
def test_detect_plan(monkeypatch, plans, expected):
    identity, osp = Mock(), Mock()
    monkeypatch.setattr(oci_cost, "clients", lambda _: (oci, "tenant", {}, {}))
    monkeypatch.setattr(oci.identity, "IdentityClient", lambda *a, **kw: identity)
    monkeypatch.setattr(oci.osp_gateway, "SubscriptionServiceClient", lambda *a, **kw: osp)
    identity.list_region_subscriptions.return_value.data = [SimpleNamespace(region_name="home", is_home_region=True)]
    osp.list_subscriptions.return_value = SimpleNamespace(headers={}, data=SimpleNamespace(
        items=[SimpleNamespace(plan_type=p) for p in plans]))
    assert oci_cost.detect_plan({}) == expected
    osp.list_subscriptions.assert_called_once_with(osp_home_region="home", compartment_id="tenant")
    osp.list_subscriptions.side_effect = PermissionError()
    assert oci_cost.detect_plan({}) == "unknown"
