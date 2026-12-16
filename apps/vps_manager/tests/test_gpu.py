from apps.vps_manager.backend import worker


def test_no_gpu_or_virtual_display(tmp_path, monkeypatch):
    monkeypatch.setattr(worker.shutil, "which", lambda _: None)
    assert worker.gpu_metrics(tmp_path) == []
    dev = tmp_path / "0000:00:01.0"
    dev.mkdir()
    (dev / "class").write_text("0x030000")
    (dev / "vendor").write_text("0x1af4")
    assert worker.gpu_metrics(tmp_path) == []
    (dev / "vendor").write_text("0x1002")
    (dev / "product_name").write_text("Radeon")
    (dev / "gpu_busy_percent").write_text("0")
    assert worker.gpu_metrics(tmp_path) == [dict(name="AMD Radeon", busy=0, used=None, total=None)]


def test_nvidia_metrics(tmp_path, monkeypatch):
    monkeypatch.setattr(worker.shutil, "which", lambda _: "/usr/bin/nvidia-smi")
    monkeypatch.setattr(worker.subprocess, "check_output", lambda *a, **kw:
                        "NVIDIA L4, 37, 4096, 23034\nNVIDIA A10, [N/A], [N/A], [N/A]\n")
    cards = worker.gpu_metrics(tmp_path)
    assert cards[0] == dict(name="NVIDIA L4", busy=37, used=4*2**30, total=23034*2**20)
    assert cards[1]["busy"] is None
    def timeout(*args, **kwargs):
        raise worker.subprocess.TimeoutExpired("nvidia-smi", 2)
    monkeypatch.setattr(worker.subprocess, "check_output", timeout)
    assert worker.gpu_metrics(tmp_path) == []
