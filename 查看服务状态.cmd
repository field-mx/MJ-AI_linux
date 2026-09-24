@echo off
cd /d "%~dp0"
title Mijie AI Server Status

echo ========================================
echo Mijie AI Server Status
echo ========================================
echo.

echo [1] Startup task installation record
if exist "logs\startup-task-status.json" (
  powershell.exe -NoProfile -Command "$s = Get-Content -Raw -LiteralPath 'logs\startup-task-status.json' | ConvertFrom-Json; $verified = if ($s.VerifiedAt -is [string]) { $s.VerifiedAt } else { $s.VerifiedAt.DateTime }; Write-Host ('Task: ' + $s.TaskName); Write-Host ('Installed state: ' + $s.State); Write-Host ('Run as: ' + $s.RunAs); Write-Host ('Startup trigger: ' + $s.StartupTrigger); Write-Host ('Verified: ' + $verified)"
) else (
  echo Startup task verification record was not found.
)
echo.

echo [2] TCP port 4173
netstat -ano | findstr /R /C:":4173 .*LISTENING"
if errorlevel 1 echo NOT RUNNING: no listener was found on TCP 4173.
echo.

echo [3] Health check
powershell.exe -NoProfile -Command "try { $r = Invoke-RestMethod -Uri 'http://127.0.0.1:4173/api/health' -TimeoutSec 5; $r | ConvertTo-Json -Compress } catch { Write-Host ('FAILED: ' + $_.Exception.Message) }"
echo.

echo [4] Last 30 log lines
if exist "logs\server.log" (
  powershell.exe -NoProfile -Command "Get-Content -LiteralPath 'logs\server.log' -Tail 30"
) else (
  echo The server log has not been created.
)
echo.

echo Closing this window does not stop the background service.
echo For Task Scheduler details, run taskschd.msc as Administrator
echo and find MijieAI-Demo-4173.
echo.
pause
