import pytest
from shared.manager_core.job_slots import Busy, JobSlots, machine_keys


def test_ssh_alias_cannot_start_second_host_job():
    slots = JobSlots()
    machine = dict(id="a", mode="ssh", host="example.net")
    slots.reserve("first", set(), machine_keys(machine), job_id="first")
    with pytest.raises(Busy) as error:
        slots.reserve("second", set(), machine_keys(dict(machine, id="b")))
    assert error.value.job_id == "first"


def test_runner_identity_and_recovery_are_local(tmp_path):
    from types import SimpleNamespace
    local = SimpleNamespace(mongo_coordination=lambda: None)
    shared = SimpleNamespace(mongo_coordination=lambda: object())
    before = JobSlots(directory=tmp_path)
    after = JobSlots(directory=tmp_path)
    job = dict(id="test", **before.identity())
    assert before.instance == after.instance and before.session != after.session
    assert not after.owns_recovery(shared, {"id": "legacy"})
    assert not JobSlots().owns_recovery(shared, job)
    assert not before.owns_recovery(local, job)
    assert after.owns_recovery(local, job)


def test_mac_shared_storage_is_manual_by_default(monkeypatch):
    from types import SimpleNamespace
    from shared.manager_core import job_slots
    store = SimpleNamespace(mongo_coordination=lambda: object())
    monkeypatch.delenv("ZM_MANAGER_ROLE", raising=False)
    monkeypatch.setattr(job_slots.platform, "system", lambda: "Darwin")
    assert not job_slots.scheduler_enabled(store)
    monkeypatch.setattr(job_slots.platform, "system", lambda: "Linux")
    assert job_slots.scheduler_enabled(store)
    monkeypatch.setenv("ZM_MANAGER_ROLE", "dev")
    assert not job_slots.scheduler_enabled(store)


def test_two_runners_share_reservations_and_expire_dead_leases(monkeypatch):
    from types import SimpleNamespace
    from shared.manager_core import job_slots
    mongo = pytest.importorskip("mongomock").MongoClient()
    meta = mongo.db["_zm_meta"]
    store = SimpleNamespace(workspace_id="team", mongo_coordination=lambda: meta)
    a, b = JobSlots(), JobSlots()
    clock = [1000]
    monkeypatch.setattr(job_slots, "time", SimpleNamespace(time=lambda: clock[0]))
    resource = {("host", "server")}
    try:
        a.reserve("first", resource, set(), "first", store)
        b.reserve("reader", resource, set(), "reader", store)
        b.release("reader")
        with pytest.raises(Busy) as blocked:
            b.reserve("second", set(), resource, "second", store)
        assert blocked.value.job_id == "first"
        b.reserve("other", set(), {("host", "other")}, "other", store)
        b.release("other")
        clock[0] += job_slots.LEASE - 1
        a._renew()
        clock[0] += 5
        with pytest.raises(Busy):
            b.reserve("second", set(), resource, "second", store)
        clock[0] += job_slots.LEASE + 1
        b.reserve("second", set(), resource, "second", store)
        a.release("first")
        with pytest.raises(Busy):
            a.reserve("third", resource, set(), "third", store)
        b.release("second")
        assert meta.find_one()["leases"] == []
    finally:
        a.close()
        b.close()


def test_shared_lease_accepts_per_app_keys():
    from types import SimpleNamespace

    class Meta:
        def __init__(self):
            self.leases = []

        def update_one(self, query, update, upsert=False):
            if "$push" in update:
                self.leases.append(update["$push"]["leases"])
            return SimpleNamespace(matched_count=1)

        def find_one(self, *args, **kwargs):
            return {}

    meta = Meta()
    store = SimpleNamespace(mongo_coordination=lambda: meta, workspace_id="ws")
    slots = JobSlots()
    machine = dict(id="m1", mode="ssh", host="example.net")
    slots.reserve("job", machine_keys(machine), {("app", "m1", "app-1")}, job_id="job", store=store)
    slots.stop.set()
    assert meta.leases[0]["writes"] == ["app:m1:app-1"]
    assert sorted(meta.leases[0]["reads"]) == ["host:example.net", "machine:m1"]
