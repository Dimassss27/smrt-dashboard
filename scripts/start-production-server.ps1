$ErrorActionPreference = "Stop"
Set-Location (Split-Path -Parent $PSScriptRoot)

while ($true) {
  & npm.cmd run start
  if ($LASTEXITCODE -ne 0) {
    Write-Output "SMRT Dashboard berhenti dengan error. Mencoba restart dalam 5 detik..."
  }
  Start-Sleep -Seconds 5
}
