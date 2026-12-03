#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."

PY=".venv/bin/python"
if [[ ! -x "$PY" ]]; then
    python3 -m venv .venv
fi

if ! "$PY" -c "import webview, PyInstaller" >/dev/null 2>&1; then
    if command -v uv >/dev/null 2>&1; then
        uv pip install --python "$PY" -r desktop/requirements-desktop.txt
    else
        "$PY" -m pip install -r desktop/requirements-desktop.txt
    fi
fi

rm -rf "build/zm-manager" "dist/ZM Manager" "dist/ZM Manager.app" "dist/ZM-Manager-macOS.dmg"
"$PY" -m PyInstaller --noconfirm --clean --workpath build/zm-manager desktop/zm-manager.spec

echo "Đã tạo app macOS: dist/ZM Manager.app"
if command -v hdiutil >/dev/null 2>&1; then
    hdiutil create -volname "ZM Manager" -srcfolder "dist/ZM Manager.app" -ov -format UDZO "dist/ZM-Manager-macOS.dmg" >/dev/null
    echo "Đã tạo bộ cài DMG: dist/ZM-Manager-macOS.dmg"
fi
