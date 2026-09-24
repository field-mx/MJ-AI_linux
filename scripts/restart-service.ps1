#Requires -RunAsAdministrator

$ErrorActionPreference = "Stop"
$taskName = "MijieAI-Demo-4173"

Stop-ScheduledTask -TaskName $taskName -ErrorAction SilentlyContinue
Start-Sleep -Seconds 2

$listenerPids = Get-NetTCPConnection -LocalPort 4173 -State Listen -ErrorAction SilentlyContinue |
  Select-Object -ExpandProperty OwningProcess -Unique
foreach ($listenerPid in $listenerPids) {
  $processInfo = Get-CimInstance Win32_Process -Filter "ProcessId = $listenerPid"
  $isMijieServer = $processInfo.Name -eq "node.exe" -and $processInfo.CommandLine -like "*server.mjs*"
  if (-not $isMijieServer) {
    throw "TCP 4173 is occupied by a process that is not the Mijie server (PID $listenerPid)."
  }
  Stop-Process -Id $listenerPid -Force
}

Start-Sleep -Seconds 2
Start-ScheduledTask -TaskName $taskName
Start-Sleep -Seconds 3

$health = Invoke-RestMethod -Uri "http://127.0.0.1:4173/api/health" -TimeoutSec 5
if (-not $health.ok) {
  throw "Mijie server health check failed after restart."
}

Write-Output "Restarted scheduled task: $taskName"
