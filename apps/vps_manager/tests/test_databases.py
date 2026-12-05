from pathlib import Path
from apps.vps_manager.backend import db_service, deploy_service, deploy_worker
from shared.manager_core.store import Store


def test_db_service_create_urls_and_env_injection(tmp_path):
    store = Store(tmp_path / "store")
    rec, pwd = db_service.create_database_record(
        store,
        "m1",
        {"name": "Main Postgres", "engine": "postgres", "db_name": "appdb", "username": "pguser"},
        lambda s: s,
    )
    assert rec["container_name"] == "zm-db-main-postgres"
    assert rec["host_port"] == 5432
    assert len(pwd) >= 12

    key_h, url_h = db_service.build_connection_url(rec, pwd, for_docker=False)
    key_d, url_d = db_service.build_connection_url(rec, pwd, for_docker=True)
    assert key_h == "DATABASE_URL"
    assert url_h.startswith("postgresql://pguser:")
    assert "@127.0.0.1:5432/appdb" in url_h
    assert key_d == "DATABASE_URL"
    assert "@zm-db-main-postgres:5432/appdb" in url_d

    injected, secrets = db_service.inject_db_env("PORT=3000\nDATABASE_URL=old\n", [rec], lambda s: s, for_docker=True)
    assert "PORT=3000" in injected
    assert f"DATABASE_URL={url_d}" in injected
    assert "DATABASE_URL=old" not in injected
    assert pwd in secrets


def test_detect_from_files_db_sqlite_volumes_and_migrate(tmp_path):
    app_dir = tmp_path / "prisma-sqlite-app"
    (app_dir / "prisma").mkdir(parents=True)
    (app_dir / "data").mkdir()
    (app_dir / "data" / "app.db").write_bytes(b"SQLite format 3\x00")
    (app_dir / "package.json").write_text('{"name":"demo","dependencies":{"next":"15.0.0","prisma":"6.0.0","redis":"4.0.0"},"scripts":{"build":"next build","start":"next start"}}')
    (app_dir / "prisma" / "schema.prisma").write_text('datasource db { provider = "sqlite" url = env("DATABASE_URL") }')

    sug = deploy_worker.detect_from_files(app_dir)
    assert "sqlite" in sug["detected_dbs"]
    assert "redis" in sug["detected_dbs"]
    assert sug["suggested_migrate_cmd"] == "npx prisma migrate deploy"
    assert "data:/app/data" in sug["suggested_volumes"]
    assert "prisma:/app/prisma" in sug["suggested_volumes"]


def test_normalize_app_fields_preserves_relative_volumes(tmp_path):
    cfg = deploy_service.normalize_app_fields(
        {
            "name": "SQLite App",
            "target_dir": "/var/www/sqlite-app",
            "source_type": "upload",
            "upload_id": "src.zip",
            "runtime_mode": "dockerfile",
            "volumes": ["data:/app/data", "/var/lib/zm-volumes/custom:/app/uploads"],
            "migrate_cmd": "npx prisma migrate deploy",
            "linked_dbs": ["db1"],
            "healthcheck_path": "/health",
        },
        None,
        "app123",
        {"id": "m1", "user": "root"},
    )
    assert cfg["volumes"] == ["data:/app/data", "/var/lib/zm-volumes/custom:/app/uploads"]
    assert "data" in cfg["preserve_paths"]
    assert cfg["migrate_cmd"] == "npx prisma migrate deploy"
    assert cfg["linked_dbs"] == ["db1"]
    assert cfg["healthcheck_path"] == "/health"
