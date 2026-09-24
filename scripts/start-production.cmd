@echo off
chcp 65001 >nul
cd /d "%~dp0\.."

if not exist "logs" mkdir "logs"

echo.>> "logs\server.log"
echo [%date% %time%] Starting Mijie AI server...>> "logs\server.log"
"C:\Program Files\nodejs\node.exe" "server.mjs" --production >> "logs\server.log" 2>&1
set "server_exit_code=%errorlevel%"
echo [%date% %time%] Server stopped with exit code %server_exit_code%.>> "logs\server.log"

exit /b %server_exit_code%
