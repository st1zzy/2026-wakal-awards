@echo off
setlocal
if /i "%~1"=="--check" goto check
"%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe" -NoLogo -NoProfile -STA -File "%~dp0copy-admin-key.ps1"
if errorlevel 1 (
  echo Cannot copy the Wakal Awards key. Check your Kubernetes login.
  pause
  exit /b 1
)
start "" "https://admin.2026.wakalawards.live/#recovery"
exit /b 0
:check
"%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe" -NoLogo -NoProfile -STA -File "%~dp0copy-admin-key.ps1" -CheckOnly
exit /b %errorlevel%
