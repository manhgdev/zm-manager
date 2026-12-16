import pytest

from apps.mongodb_manager.backend import host_worker as worker


def test_diagnosis_classifies_without_echoing_journal(monkeypatch):
    def fake_run(args, **kwargs):
        if args[0] == "journalctl":
            return "Address already in use. secret-marker"
        return "MainPID=0"

    monkeypatch.setattr(worker, "run", fake_run)
    report = worker.service_operation({"service": "mongod", "operation": "diagnose"})
    assert "Cổng bị chiếm" in report["findings"][0]
    assert "secret-marker" not in str(report)


def test_repair_refuses_package_service():
    with pytest.raises(ValueError, match="Manager"):
        worker.repair_keyfile("mongod")


def test_failed_start_collects_findings(monkeypatch):
    def fake_run(args, **kwargs):
        if args[:2] == ["systemctl", "start"]:
            raise RuntimeError("exit 1")
        return "no space left" if args[0] == "journalctl" else "MainPID=0"

    monkeypatch.setattr(worker, "run", fake_run)
    monkeypatch.setattr(worker, "event", lambda msg: None)
    with pytest.raises(RuntimeError, match="Hết dung lượng"):
        worker.service_operation({"service": "mongod", "operation": "start"})


@pytest.mark.parametrize("instance", ["primary", "secondary", "arbiter"])
def test_first_instance_uses_mongod_and_preserves_existing_units(tmp_path, monkeypatch, instance):
    import hashlib

    def path(value):
        return tmp_path / str(value).lstrip("/")

    monkeypatch.setattr(worker, "Path", path)
    config = path("/etc/mongod.conf")
    config.parent.mkdir()
    config.write_text("package defaults")
    digest = hashlib.md5(config.read_bytes(), usedforsecurity=False).hexdigest()
    props = dict(ActiveState="inactive", UnitFileState="disabled", DropInPaths="",
                 FragmentPath="/lib/systemd/system/mongod.service")

    def run(args, **kwargs):
        if args[0] == "dpkg-query":
            return f" /etc/mongod.conf {digest}"
        assert "--all" in args
        return "\n".join(f"{k}={v}" for k, v in props.items())

    monkeypatch.setattr(worker, "run", run)
    separate = "mongod-manager-" + instance
    assert worker.new_instance_service(instance) == "mongod"
    for key, value in [("ActiveState", "active"), ("UnitFileState", "enabled"), ("DropInPaths", "override.conf")]:
        old, props[key] = props[key], value
        assert worker.new_instance_service(instance) == separate
        props[key] = old
    config.write_text("custom config")
    assert worker.new_instance_service(instance) == separate
    config.write_text("package defaults")
    unit = path("/etc/systemd/system/mongod.service.d/manager.conf")
    unit.parent.mkdir(parents=True)
    unit.write_text(f"[Service]\nExecStart=/usr/bin/mongod --config /etc/mongodb-manager/{instance}/mongod.conf\n")
    assert worker.managed_instance("mongod") == instance
    assert worker.new_instance_service("another") == "mongod-manager-another"
    assert worker.managed_instance("mongod-manager-old") == "old"
    unit.unlink()
    old = path("/etc/mongodb-manager/old/mongod.conf")
    old.parent.mkdir(parents=True)
    old.touch()
    assert worker.new_instance_service(instance) == separate


def test_kernel_failure_reports_cause_without_raw_journal(monkeypatch):
    monkeypatch.setattr(worker, "run", lambda args, **kw: "SERVER-121912 sensitive-marker" if args[0] == "journalctl" else "ActiveState=failed")
    report = worker.startup_diagnosis("mongod")
    assert "SERVER-121912" in report["findings"][0]
    assert "sensitive-marker" not in str(report)
