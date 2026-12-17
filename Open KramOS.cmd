@echo off
cd /d "%~dp0"
powershell -NoProfile -Command "if (-not (Get-NetTCPConnection -LocalAddress 127.0.0.1 -LocalPort 5174 -State Listen -ErrorAction SilentlyContinue)) { Start-Process -FilePath 'npm.cmd' -ArgumentList 'run','dev','--','--host','127.0.0.1','--port','5174','--strictPort' -WindowStyle Minimized; for ($i=0; $i -lt 30; $i++) { Start-Sleep -Milliseconds 300; if (Get-NetTCPConnection -LocalAddress 127.0.0.1 -LocalPort 5174 -State Listen -ErrorAction SilentlyContinue) { break } } }"
start "" "http://127.0.0.1:5174/"
