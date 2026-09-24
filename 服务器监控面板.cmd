@echo off
cd /d "%~dp0"
title Mijie AI Server Control

powershell.exe -NoProfile -Command "try { $r = Invoke-RestMethod -Uri 'http://127.0.0.1:4173/api/health' -TimeoutSec 3; if ($r.ok) { exit 0 } else { exit 1 } } catch { exit 1 }"
if errorlevel 1 (
  echo The website service is not running.
  echo Restart Windows or start MijieAI-Demo-4173 in Task Scheduler.
  pause
  exit /b 1
)

start "" "http://localhost:4173/server-control"
