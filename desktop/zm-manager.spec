# -*- mode: python ; coding: utf-8 -*-

import json
import os
import sys
from pathlib import Path
from PyInstaller.utils.hooks import collect_submodules

ROOT = Path(SPECPATH).resolve().parent
RAW_VERSION = (os.environ.get("ZM_APP_VERSION") or "1.0.0").strip()
APP_VERSION = RAW_VERSION.lstrip("vV") or "1.0.0"

version_file = ROOT / "desktop/version.json"
version_file.write_text(
    json.dumps({"version": APP_VERSION, "repo": "manhgdev/zm-manager"}, indent=2) + "\n",
    encoding="utf-8",
)


def add_tree(src_rel: str, dst_rel: str, *, include_suffixes=None):
    src_dir = ROOT / src_rel
    items = []
    if not src_dir.exists():
        return items
    for path in src_dir.rglob("*"):
        if not path.is_file():
            continue
        if "__pycache__" in path.parts:
            continue
        if path.suffix in {".pyc", ".pyo", ".bk1", ".bk2", ".bk3"}:
            continue
        if include_suffixes and path.suffix not in include_suffixes:
            continue
        rel_parent = path.relative_to(src_dir).parent
        target = Path(dst_rel) / rel_parent
        items.append((str(path), str(target)))
    return items


datas = []
datas += add_tree("apps/mongodb_manager/frontend", "apps/mongodb_manager/frontend")
datas += add_tree("apps/vps_manager/frontend", "apps/vps_manager/frontend")
datas += add_tree("apps/vps_manager/manifests", "apps/vps_manager/manifests")
datas += add_tree("shared/manager_core/frontend", "shared/manager_core/frontend")
datas += add_tree("shared/manager_core/landing", "shared/manager_core/landing")
datas += add_tree("previews", "previews")

datas.append((str(ROOT / "apps/mongodb_manager/backend/release-catalog.json"), "apps/mongodb_manager/backend"))
datas.append((str(ROOT / "apps/mongodb_manager/backend/host_worker.py"), "apps/mongodb_manager/backend"))
datas.append((str(version_file), "desktop"))

for worker_file in (ROOT / "apps/vps_manager/backend").glob("*worker*.py"):
    datas.append((str(worker_file), "apps/vps_manager/backend"))

hiddenimports = [
    "uvicorn.logging",
    "uvicorn.loops",
    "uvicorn.loops.auto",
    "uvicorn.protocols",
    "uvicorn.protocols.http",
    "uvicorn.protocols.http.auto",
    "uvicorn.protocols.websockets",
    "uvicorn.protocols.websockets.auto",
    "uvicorn.lifespan",
    "uvicorn.lifespan.on",
    "websockets",
    "pymongo",
    "bson",
    "cryptography",
    "paramiko",
    "croniter",
    "oci",
    "webview",
    *collect_submodules("gateway"),
    *collect_submodules("apps.mongodb_manager.backend"),
    *collect_submodules("apps.vps_manager.backend"),
    *collect_submodules("shared.manager_core"),
]

if sys.platform == "darwin":
    hiddenimports += ["objc", "WebKit", "Cocoa", "Foundation", "AppKit"]

a = Analysis(
    [str(ROOT / "desktop/app.py")],
    pathex=[str(ROOT)],
    binaries=[],
    datas=datas,
    hiddenimports=hiddenimports,
    hookspath=[],
    hooksconfig={},
    runtime_hooks=[],
    excludes=["pytest", "tests", "apps.mongodb_manager.tests", "apps.vps_manager.tests", "gateway.tests"],
    noarchive=False,
)

pyz = PYZ(a.pure)

if sys.platform == "win32":
    exe = EXE(
        pyz,
        a.scripts,
        a.binaries,
        a.datas,
        [],
        name="ZM Manager",
        icon=str(ROOT / "desktop/icon.ico"),
        debug=False,
        bootloader_ignore_signals=False,
        strip=False,
        upx=False,
        console=False,
    )
else:
    exe = EXE(
        pyz,
        a.scripts,
        [],
        exclude_binaries=True,
        name="ZM Manager",
        icon=None,
        debug=False,
        bootloader_ignore_signals=False,
        strip=False,
        upx=False,
        console=False,
    )

    coll = COLLECT(
        exe,
        a.binaries,
        a.datas,
        strip=False,
        upx=False,
        upx_exclude=[],
        name="ZM Manager",
    )

    if sys.platform == "darwin":
        app = BUNDLE(
            coll,
            name="ZM Manager.app",
            icon=str(ROOT / "desktop/icon.icns"),
            bundle_identifier="com.zm.manager",
            info_plist={
                "CFBundleName": "ZM Manager",
                "CFBundleDisplayName": "ZM Manager",
                "CFBundleShortVersionString": APP_VERSION,
                "NSHighResolutionCapable": True,
                "LSUIElement": False,
            },
        )
