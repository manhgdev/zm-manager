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
    DMG_NAME="ZM Manager"
    DMG_STAGE="build/dmg-stage"
    DMG_TEMP="build/ZM-Manager-temp.dmg"
    DMG_OUT="dist/ZM-Manager-macOS.dmg"

    rm -rf "$DMG_STAGE" "$DMG_TEMP" "$DMG_OUT"
    mkdir -p "$DMG_STAGE"
    ditto "dist/ZM Manager.app" "$DMG_STAGE/ZM Manager.app"
    ln -s /Applications "$DMG_STAGE/Applications"

    if [[ -z "${CI:-}" && -z "${GITHUB_ACTIONS:-}" ]] && command -v osascript >/dev/null 2>&1; then
        hdiutil create -volname "$DMG_NAME" -srcfolder "$DMG_STAGE" -ov -format UDRW "$DMG_TEMP" >/dev/null
        MOUNT_DIR=$(hdiutil attach -readwrite -noverify -noautoopen "$DMG_TEMP" | awk '/\/Volumes\// {for (i=3; i<=NF; i++) printf (i==3 ? "%s" : " %s"), $i; print ""}' | head -n 1)
        if [[ -n "${MOUNT_DIR:-}" && -d "$MOUNT_DIR" ]]; then
            perl -e 'alarm 15; exec @ARGV' osascript <<EOF >/dev/null 2>&1 || true
tell application "Finder"
    tell disk "$DMG_NAME"
        open
        set current view of container window to icon view
        set toolbar visible of container window to false
        set statusbar visible of container window to false
        set the bounds of container window to {200, 120, 740, 460}
        set viewOptions to the icon view options of container window
        set arrangement of viewOptions to not arranged
        set icon size of viewOptions to 96
        set text size of viewOptions to 13
        set position of item "ZM Manager.app" of container window to {145, 165}
        set position of item "Applications" of container window to {395, 165}
        update without registering applications
        delay 1
        close
    end tell
end tell
EOF
            sync
            hdiutil detach "$MOUNT_DIR" >/dev/null 2>&1 || hdiutil detach -force "$MOUNT_DIR" >/dev/null 2>&1 || true
        fi
        hdiutil convert "$DMG_TEMP" -format UDZO -imagekey zlib-level=9 -o "$DMG_OUT" >/dev/null
    else
        hdiutil create -volname "$DMG_NAME" -srcfolder "$DMG_STAGE" -ov -format UDZO "$DMG_OUT" >/dev/null
    fi

    rm -rf "$DMG_STAGE" "$DMG_TEMP"
    echo "Đã tạo bộ cài DMG: $DMG_OUT"
fi
