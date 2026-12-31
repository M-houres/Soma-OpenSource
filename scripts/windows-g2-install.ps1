param(
  [Parameter(Mandatory = $true)]
  [string]$Installer,
  [Parameter(Mandatory = $true)]
  [string]$ExpectedSha256,
  [string]$OutDir = 'C:\Users\Administrator\SomaAcceptance\g2-install'
)

$ErrorActionPreference = 'Stop'
New-Item -ItemType Directory -Force -Path $OutDir | Out-Null
if (-not (Test-Path -LiteralPath $Installer)) { throw "Installer not found: $Installer" }

$installerItem = Get-Item -LiteralPath $Installer
$actualSha256 = (Get-FileHash -LiteralPath $Installer -Algorithm SHA256).Hash.ToLowerInvariant()
if ($actualSha256 -ne $ExpectedSha256.ToLowerInvariant()) {
  throw "Installer hash mismatch: expected $ExpectedSha256, got $actualSha256"
}

$appPids = @(Get-Process soma -ErrorAction SilentlyContinue | Select-Object -ExpandProperty Id)
$backendPids = @(
  Get-CimInstance Win32_Process -Filter "Name='node.exe'" -ErrorAction SilentlyContinue |
    Where-Object { $_.ExecutablePath -like 'C:\Users\Administrator\AppData\Local\Programs\Soma\*' } |
    Select-Object -ExpandProperty ProcessId
)
foreach ($processId in ($backendPids + $appPids)) {
  Stop-Process -Id $processId -Force -ErrorAction SilentlyContinue
}
Start-Sleep -Seconds 4

$startedAt = Get-Date
$process = Start-Process -FilePath $Installer -ArgumentList '/S' -PassThru
$completed = $process.WaitForExit(300000)
$exitCode = if ($completed) { $process.ExitCode } else { $null }
Start-Sleep -Seconds 3

$installedExe = 'C:\Users\Administrator\AppData\Local\Programs\Soma\soma.exe'
$installedHash = if (Test-Path -LiteralPath $installedExe) {
  (Get-FileHash -LiteralPath $installedExe -Algorithm SHA256).Hash
} else {
  $null
}
$registry = @(
  Get-ItemProperty 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\*' -ErrorAction SilentlyContinue |
    Where-Object { $_.DisplayName -eq 'Soma' } |
    Select-Object DisplayName, DisplayVersion, PSChildName, UninstallString
)

[ordered]@{
  startedAt = $startedAt.ToString('o')
  finishedAt = (Get-Date).ToString('o')
  installer = $installerItem.FullName
  installerBytes = $installerItem.Length
  installerSha256 = $actualSha256
  waitCompleted = $completed
  exitCode = $exitCode
  killedAppPids = $appPids
  killedBackendPids = $backendPids
  installedExeSha256 = $installedHash
  registry = $registry
} | ConvertTo-Json -Depth 6 | Set-Content -Encoding utf8 (Join-Path $OutDir 'install.json')

Get-Content -Raw -LiteralPath (Join-Path $OutDir 'install.json')
