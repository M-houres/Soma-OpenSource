param(
  [Parameter(Mandatory = $true)]
  [string]$InstallerDir,
  [Parameter(Mandatory = $true)]
  [string]$ReportPath
)

# Record an explicitly unsigned Windows installer for an internal exception release.
# The signature is still checked: if the file unexpectedly has a valid signature, this refuses
# to downgrade the record. The ledger consumes this report, so it can only report what was observed.
$ErrorActionPreference = 'Stop'
$installers = @(Get-ChildItem -LiteralPath $InstallerDir -File -Filter '*-win-x64-setup.exe')
if ($installers.Count -ne 1) {
  throw "Expected exactly one Windows x64 installer in $InstallerDir; found $($installers.Count)."
}

$installer = $installers[0]
$signature = Get-AuthenticodeSignature -LiteralPath $installer.FullName
if ($signature.Status -ne 'NotSigned') {
  throw "Expected an unsigned installer, but $($installer.Name) reported $($signature.Status)."
}

$report = [ordered]@{
  schemaVersion = 1
  kind = 'windows-authenticode-verification'
  status = 'unsigned'
  publisher = $null
  installer = [ordered]@{
    name = $installer.Name
    bytes = $installer.Length
    sha256 = (Get-FileHash -LiteralPath $installer.FullName -Algorithm SHA256).Hash.ToLowerInvariant()
  }
  verifiedFiles = 1
  verifiedAt = (Get-Date).ToUniversalTime().ToString('yyyy-MM-ddTHH:mm:ss.fffZ')
}

$reportDirectory = Split-Path -Parent $ReportPath
if ($reportDirectory -and -not (Test-Path -LiteralPath $reportDirectory)) {
  New-Item -ItemType Directory -Path $reportDirectory | Out-Null
}
[System.IO.File]::WriteAllText(
  [System.IO.Path]::GetFullPath($ReportPath),
  ($report | ConvertTo-Json -Depth 5),
  [System.Text.UTF8Encoding]::new($false)
)
Write-Host "Recorded unsigned Authenticode status for $($installer.Name)"
