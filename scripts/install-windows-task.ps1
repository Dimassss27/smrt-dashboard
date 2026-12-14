$taskName = "SMRT-AI-Dashboard-Server"
$projectDir = Split-Path -Parent $PSScriptRoot
$scriptPath = Join-Path $PSScriptRoot "start-production-server.ps1"
$currentUser = [Security.Principal.WindowsIdentity]::GetCurrent().Name

$action = New-ScheduledTaskAction `
  -Execute "C:\Windows\System32\WindowsPowerShell\v1.0\powershell.exe" `
  -Argument "-NoProfile -ExecutionPolicy Bypass -File `"$scriptPath`"" `
  -WorkingDirectory $projectDir

$trigger = New-ScheduledTaskTrigger -AtLogOn -User $currentUser
$settings = New-ScheduledTaskSettingsSet `
  -AllowStartIfOnBatteries `
  -DontStopIfGoingOnBatteries `
  -RestartCount 999 `
  -RestartInterval (New-TimeSpan -Minutes 1) `
  -ExecutionTimeLimit (New-TimeSpan -Days 365)

Register-ScheduledTask `
  -TaskName $taskName `
  -Action $action `
  -Trigger $trigger `
  -Settings $settings `
  -Description "Menjalankan SMRT AI Dashboard beserta scheduler sinkronisasi HTR dan Auto Email." `
  -Force | Out-Null

Start-ScheduledTask -TaskName $taskName
Write-Output "Task $taskName terpasang dan dijalankan."
