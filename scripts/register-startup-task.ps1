#Requires -RunAsAdministrator

$ErrorActionPreference = "Stop"

$taskName = "MijieAI-Demo-4173"
$projectRoot = Split-Path -Parent $PSScriptRoot
$cmdPath = Join-Path $env:SystemRoot "System32\cmd.exe"

$action = New-ScheduledTaskAction `
  -Execute $cmdPath `
  -Argument "/d /c scripts\start-production.cmd" `
  -WorkingDirectory $projectRoot

$trigger = New-ScheduledTaskTrigger -AtStartup
$principal = New-ScheduledTaskPrincipal `
  -UserId "SYSTEM" `
  -LogonType ServiceAccount `
  -RunLevel Highest

$settings = New-ScheduledTaskSettingsSet `
  -StartWhenAvailable `
  -RestartCount 999 `
  -RestartInterval (New-TimeSpan -Minutes 1) `
  -ExecutionTimeLimit ([TimeSpan]::Zero) `
  -MultipleInstances IgnoreNew

$task = New-ScheduledTask `
  -Action $action `
  -Trigger $trigger `
  -Principal $principal `
  -Settings $settings `
  -Description "Mijie AI Demo production server on TCP 4173"

Register-ScheduledTask -TaskName $taskName -InputObject $task -Force | Out-Null
Start-ScheduledTask -TaskName $taskName

$logsDirectory = Join-Path $projectRoot "logs"
New-Item -ItemType Directory -Path $logsDirectory -Force | Out-Null
Start-Sleep -Seconds 1

$registeredTask = Get-ScheduledTask -TaskName $taskName
$taskInfo = Get-ScheduledTaskInfo -TaskName $taskName
[PSCustomObject]@{
  TaskName = $registeredTask.TaskName
  TaskPath = $registeredTask.TaskPath
  State = [string]$registeredTask.State
  LastRunTime = $taskInfo.LastRunTime.ToString("s")
  StartupTrigger = $true
  RunAs = "SYSTEM"
  VerifiedAt = (Get-Date).ToString("s")
} | ConvertTo-Json | Set-Content -LiteralPath (Join-Path $logsDirectory "startup-task-status.json") -Encoding UTF8

Write-Output "Scheduled task registered and started: $taskName"
