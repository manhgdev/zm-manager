"""Process reservations plus shared MongoDB leases for overlapping resources."""
import logging
import os
import platform
import threading
import time
from uuid import uuid4

from pymongo.errors import PyMongoError

LOG = logging.getLogger(__name__)
HEARTBEAT = 10
LEASE = 90


def machine_keys(machine):
    if not machine:
        return set()
    host = machine.get("host", "").lower().rstrip(".") if machine.get("mode") == "ssh" else "localhost"
    return {("machine", machine["id"]), ("host", host)}


class Busy(Exception):
    def __init__(self, job_id):
        self.job_id = job_id


def instance_id(directory):
    path = directory / "runner-id"
    try:
        with path.open("x") as out:
            out.write(uuid4().hex)
    except FileExistsError:
        pass
    value = path.read_text().strip()
    if not value:
        raise RuntimeError("Thiếu ID máy thực thi.")
    return value


def scheduler_enabled(store):
    role = os.getenv("ZM_MANAGER_ROLE", "").lower()
    if role:
        return role == "primary"
    return not (platform.system() == "Darwin" and store.mongo_coordination() is not None)


class JobSlots:
    def __init__(self, store=None, directory=None):
        self.guard = threading.Lock()
        self.active = {}
        self.shared = {}
        self.store = store
        self.instance = instance_id(directory) if directory else uuid4().hex
        self.session = uuid4().hex
        self.name = os.getenv("ZM_RUNNER_NAME") or platform.node() or self.instance[:8]
        self.stop = threading.Event()
        self.thread = None

    def identity(self):
        return dict(runner_id=self.instance, runner_name=self.name, runner_session=self.session,
                    runner_pid=os.getpid())

    def owns_recovery(self, store, job):
        # Legacy jobs in shared storage have no reliable owner.
        if not job.get("runner_id"):
            return store.mongo_coordination() is None
        if job["runner_id"] != self.instance or job.get("runner_session") == self.session:
            return False
        pid = job.get("runner_pid")
        if isinstance(pid, int) and pid > 0 and pid != os.getpid() and os.name == "posix":
            try:
                os.kill(pid, 0)
                return False
            except ProcessLookupError:
                pass
            except PermissionError:
                return False
        meta = store.mongo_coordination()
        if meta is not None:
            meta.update_one({"_id": self._key(store)}, {"$pull": {"leases": {
                "owner": job["id"], "session": job.get("runner_session")}}})
        return True

    @staticmethod
    def _key(store):
        return "job-slots:" + store.workspace_id

    def reserve(self, owner, reads, writes, job_id=None, store=None):
        store = store or (self.store.current() if self.store is not None else None)
        meta = store.mongo_coordination() if store is not None else None
        with self.guard:
            for held_reads, held_writes, blocking_job in self.active.values():
                if writes & (held_reads | held_writes) or reads & held_writes:
                    raise Busy(blocking_job)
            if meta is not None:
                key = self._key(store)
                self._claim(meta, key, owner, reads, writes, job_id)
                self.shared[owner] = (store, key)
                if self.thread is None:
                    self.thread = threading.Thread(target=self._heartbeat, daemon=True, name="job-leases")
                    self.thread.start()
            self.active[owner] = (reads, writes, job_id)

    def _claim(self, meta, key, owner, reads, writes, job_id):
        def encode(keys):
            # Keys may carry more than two parts, e.g. ("app", machine_id, app_id) for per-app jobs.
            return [":".join(str(part) for part in item) for item in keys]
        now = time.time()
        lease = dict(owner=owner, job=job_id, session=self.session, instance=self.instance,
                     reads=encode(reads), writes=encode(writes), expires=now + LEASE)
        conflict = {"expires": {"$gt": now}, "$or": [
            {"writes": {"$in": encode(reads | writes)}}, {"reads": {"$in": encode(writes)}}]}
        meta.update_one({"_id": key}, {"$setOnInsert": {"leases": []}}, upsert=True)
        meta.update_one({"_id": key}, {"$pull": {"leases": {"expires": {"$lte": now}}}})
        # One conditional document update acquires all resources or none.
        result = meta.update_one({"_id": key, "leases": {"$not": {"$elemMatch": conflict}}},
                                 {"$push": {"leases": lease}})
        if not result.matched_count:
            held = meta.find_one({"_id": key}, {"leases": {"$elemMatch": conflict}}) or {}
            raise Busy(next((item.get("job") for item in held.get("leases", [])), None))

    def _heartbeat(self):
        while not self.stop.wait(HEARTBEAT):
            self._renew()

    def _renew(self):
        with self.guard:
            targets = list(self.shared.items())
        for owner, (store, key) in targets:
            try:
                meta = store.mongo_coordination()
                if meta is not None:
                    meta.update_one({"_id": key, "leases": {"$elemMatch": {
                        "session": self.session, "owner": owner}}},
                        {"$set": {"leases.$.expires": time.time() + LEASE}})
            except PyMongoError:
                LOG.exception("Cannot renew job lease %s", owner)

    def release(self, owner):
        with self.guard:
            self.active.pop(owner, None)
            shared = self.shared.pop(owner, None)
        if shared:
            store, key = shared
            try:
                meta = store.mongo_coordination()
                if meta is not None:
                    meta.update_one({"_id": key}, {"$pull": {"leases": {
                        "session": self.session, "owner": owner}}})
            except PyMongoError:
                LOG.exception("Cannot release job lease %s, waiting for expiry", owner)

    def close(self):
        self.stop.set()
        if self.thread:
            self.thread.join(timeout=2)
