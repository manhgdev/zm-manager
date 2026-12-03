$ErrorActionPreference = "Stop"
Set-Location (Join-Path $PSScriptRoot "..")

$py = ".venv\Scripts\python.exe"
if (-not (Test-Path $py)) {
    python -m venv .venv
}

& $py -c "import webview, PyInstaller" 2>$null
if ($LASTEXITCODE -ne 0) {
    & $py -m pip install -r desktop\requirements-desktop.txt
}

if (Test-Path "build\zm-manager") { Remove-Item -Recurse -Force "build\zm-manager" }
if (Test-Path "dist\ZM Manager") { Remove-Item -Recurse -Force "dist\ZM Manager" }
if (Test-Path "dist\ZM Manager.exe") { Remove-Item -Force "dist\ZM Manager.exe" }

& $py -m PyInstaller --noconfirm --clean --workpath build\zm-manager desktop\zm-manager.spec
Write-Host "Da tao app Windows: dist\ZM Manager.exe"
