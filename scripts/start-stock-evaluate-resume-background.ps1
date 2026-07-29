$ErrorActionPreference = "Stop"

$root = Split-Path -Parent $PSScriptRoot
Set-Location $root

$runner = Join-Path $PSScriptRoot "run-stock-evaluate-resume-background.ps1"

$process = Start-Process -FilePath "powershell.exe" `
  -ArgumentList @("-NoProfile", "-ExecutionPolicy", "Bypass", "-File", $runner) `
  -WorkingDirectory $root `
  -WindowStyle Hidden `
  -PassThru

Write-Output "started pid=$($process.Id)"
