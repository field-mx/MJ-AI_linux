@echo off
cd /d "%~dp0"
title Mijie AI Server

where node.exe >nul 2>nul
if errorlevel 1 (
  echo Node.js was not found. Install Node.js 20 or newer.
  pause
  exit /b 1
)

powershell.exe -NoProfile -Command "try { $r = Invoke-RestMethod -Uri 'http://127.0.0.1:4173/api/health' -TimeoutSec 3; if ($r.ok) { exit 0 } else { exit 1 } } catch { exit 1 }"
if not errorlevel 1 (
  echo Mijie AI is already running in the background.
  echo Opening http://localhost:4173
  start "" "http://localhost:4173"
  pause
  exit /b 0
)

netstat -ano | findstr /R /C:":4173 .*LISTENING" >nul
if not errorlevel 1 (
  echo TCP port 4173 is occupied by another process.
  echo Run the status tool for details.
  pause
  exit /b 1
)

if not exist "dist\index.html" (
  echo Building the website...
  call npm.cmd run build
  if errorlevel 1 (
    echo Build failed. Review the error above.
    pause
    exit /b 1
  )
)

echo Starting Mijie AI in the foreground...
echo Closing this window will stop this foreground instance.
node.exe server.mjs --production
pause
