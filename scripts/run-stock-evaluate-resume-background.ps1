$ErrorActionPreference = "Stop"

$root = Split-Path -Parent $PSScriptRoot
Set-Location $root

$logDir = Join-Path $root "artifacts\evaluate-resume"
New-Item -ItemType Directory -Force -Path $logDir | Out-Null

$timestamp = Get-Date -Format "yyyyMMdd-HHmmss"
$logFile = Join-Path $logDir "stock-resume-loop-$timestamp.log"

"[$(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')] stock evaluate resume started" | Tee-Object -FilePath $logFile
node --env-file=.env scripts/run-evaluate-resume.mjs --modelType=stock --stock-max-dates=10 --max-passes=200 2>&1 | Tee-Object -FilePath $logFile -Append
$resumeExitCode = $LASTEXITCODE
"[$(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')] stock evaluate resume exit code $resumeExitCode" | Tee-Object -FilePath $logFile -Append

node --env-file=.env scripts/check-evaluate-resume-completion.mjs --write-artifact 2>&1 | Tee-Object -FilePath $logFile -Append
$checkExitCode = $LASTEXITCODE
"[$(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')] stock evaluate resume check exit code $checkExitCode" | Tee-Object -FilePath $logFile -Append

if ($resumeExitCode -ne 0) {
  exit $resumeExitCode
}

exit $checkExitCode
