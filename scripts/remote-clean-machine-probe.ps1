param(
  [Parameter(Mandatory = $true)]
  [string]$InstallDirectory,
  [int]$StartupTimeoutSeconds = 120,
  [int]$ShutdownTimeoutSeconds = 60
)

$ErrorActionPreference = 'Stop'

$executable = Join-Path $InstallDirectory 'soma.exe'
if (-not (Test-Path -LiteralPath $executable -PathType Leaf)) {
  throw "Installed Soma executable not found: $executable"
}

$stdoutPath = Join-Path $env:TEMP 'soma-clean-machine-probe.stdout.log'
$stderrPath = Join-Path $env:TEMP 'soma-clean-machine-probe.stderr.log'
Remove-Item -LiteralPath $stdoutPath, $stderrPath -Force -ErrorAction SilentlyContinue

$process = Start-Process -FilePath $executable `
  -ArgumentList '--open-science-headless', '--serve=0' `
  -PassThru `
  -WindowStyle Hidden `
  -RedirectStandardOutput $stdoutPath `
  -RedirectStandardError $stderrPath

$endpoint = $null
$port = $null
$deadline = [DateTime]::UtcNow.AddSeconds($StartupTimeoutSeconds)
while ([DateTime]::UtcNow -lt $deadline) {
  if ($process.HasExited) {
    $stdout = if (Test-Path -LiteralPath $stdoutPath) { [string](Get-Content -LiteralPath $stdoutPath -Raw) } else { '' }
    $stderr = if (Test-Path -LiteralPath $stderrPath) { [string](Get-Content -LiteralPath $stderrPath -Raw) } else { '' }
    throw "Soma exited before becoming ready (exit $($process.ExitCode)). stdout=$stdout stderr=$stderr"
  }
  if (Test-Path -LiteralPath $stdoutPath) {
    $text = [string](Get-Content -LiteralPath $stdoutPath -Raw)
    $match = [regex]::Match($text, 'Soma Web:\s+(http://127\.0\.0\.1:(\d+)/)')
    if ($match.Success) {
      $endpoint = $match.Groups[1].Value
      $port = [int]$match.Groups[2].Value
      break
    }
  }
  Start-Sleep -Milliseconds 250
}

if (-not $endpoint -or -not $port) {
  Stop-Process -Id $process.Id -Force -ErrorAction SilentlyContinue
  $stdout = if (Test-Path -LiteralPath $stdoutPath) { [string](Get-Content -LiteralPath $stdoutPath -Raw) } else { '' }
  $stderr = if (Test-Path -LiteralPath $stderrPath) { [string](Get-Content -LiteralPath $stderrPath -Raw) } else { '' }
  throw "Soma did not publish a loopback endpoint within $StartupTimeoutSeconds seconds. stdout=$stdout stderr=$stderr"
}

$tokenPath = Join-Path $env:USERPROFILE '.open-science\web-token'
if (-not (Test-Path -LiteralPath $tokenPath -PathType Leaf)) {
  Stop-Process -Id $process.Id -Force -ErrorAction SilentlyContinue
  throw "The local web token was not created at $tokenPath"
}
$token = (Get-Content -LiteralPath $tokenPath -Raw).Trim()
if (-not $token) {
  Stop-Process -Id $process.Id -Force -ErrorAction SilentlyContinue
  throw "The local web token is empty: $tokenPath"
}

$encodedToken = [Uri]::EscapeDataString($token)
$bootstrap = Invoke-RestMethod -Uri "http://127.0.0.1:$port/api/bootstrap?token=$encodedToken" -Method Get -TimeoutSec 30

$shutdownStatus = $null
try {
  $shutdown = Invoke-WebRequest -UseBasicParsing -Uri "http://127.0.0.1:$port/api/shutdown?token=$encodedToken" -Method Post -TimeoutSec 30
  $shutdownStatus = [int]$shutdown.StatusCode
} finally {
  $process.WaitForExit($ShutdownTimeoutSeconds * 1000) | Out-Null
  if (-not $process.HasExited) {
    Stop-Process -Id $process.Id -Force -ErrorAction SilentlyContinue
  }
}

$configuredAiAvailable = $null
if ($null -ne $bootstrap.PSObject.Properties['configuredAi'] -and $null -ne $bootstrap.configuredAi) {
  $configuredAiAvailable = $bootstrap.configuredAi.available
}

[pscustomobject]@{
  host = $env:COMPUTERNAME
  os = [Environment]::OSVersion.VersionString
  installedFrom = $InstallDirectory
  processId = $process.Id
  endpoint = $endpoint
  appVersion = $bootstrap.appVersion
  platform = $bootstrap.platform
  configuredAiAvailable = $configuredAiAvailable
  shutdownHttpStatus = $shutdownStatus
  exitedAfterShutdown = $process.HasExited
  exitCode = if ($process.HasExited) { $process.ExitCode } else { $null }
  tokenFileCreated = (Test-Path -LiteralPath $tokenPath -PathType Leaf)
} | ConvertTo-Json -Depth 6
