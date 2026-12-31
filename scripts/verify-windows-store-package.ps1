param(
  [Parameter(Mandatory = $true)]
  [string]$PackagePath,
  [Parameter(Mandatory = $true)]
  [string]$ExpectedIdentityName,
  [Parameter(Mandatory = $true)]
  [string]$ExpectedPublisher,
  [Parameter(Mandatory = $true)]
  [string]$ExpectedVersion,
  [string]$MakeAppxPath
)

$ErrorActionPreference = 'Stop'
$package = (Resolve-Path -LiteralPath $PackagePath).Path
$stage = Join-Path ([System.IO.Path]::GetTempPath()) ("soma-store-verify-" + [guid]::NewGuid().ToString('N'))

try {
  if (-not $MakeAppxPath) {
    $makeAppx = Get-Command makeappx.exe -ErrorAction SilentlyContinue
    $MakeAppxPath = if ($makeAppx) { $makeAppx.Source } else { $null }
  }
  if (-not $MakeAppxPath -and $env:ELECTRON_BUILDER_CACHE) {
    $MakeAppxPath = Get-ChildItem -LiteralPath $env:ELECTRON_BUILDER_CACHE -Recurse -Filter makeappx.exe -File -ErrorAction SilentlyContinue |
      Where-Object { $_.FullName -match '[\\/]x64[\\/]makeappx\.exe$' } |
      Sort-Object LastWriteTime -Descending |
      Select-Object -First 1 -ExpandProperty FullName
  }
  if (-not $MakeAppxPath) {
    throw 'makeappx.exe was not found. Install Windows SDK Build Tools or set ELECTRON_BUILDER_CACHE.'
  }

  & $MakeAppxPath unpack /p $package /d $stage /o | Out-Null
  if ($LASTEXITCODE -ne 0) { throw "makeappx unpack failed with exit code $LASTEXITCODE" }

  [xml]$manifest = Get-Content -LiteralPath (Join-Path $stage 'AppxManifest.xml') -Raw
  $identity = $manifest.Package.Identity
  $application = $manifest.Package.Applications.Application
  if ($identity.Name -ne $ExpectedIdentityName) {
    throw "Package identity '$($identity.Name)' does not match '$ExpectedIdentityName'"
  }
  if ($identity.Publisher -ne $ExpectedPublisher) {
    throw "Package publisher '$($identity.Publisher)' does not match '$ExpectedPublisher'"
  }
  if ($identity.Version -ne $ExpectedVersion) {
    throw "Package version '$($identity.Version)' does not match '$ExpectedVersion'"
  }
  if ($application.EntryPoint -ne 'Windows.FullTrustApplication') {
    throw "Package application does not use Windows.FullTrustApplication"
  }

  $capabilities = @($manifest.Package.Capabilities.Capability | ForEach-Object { $_.Name })
  if ($capabilities -notcontains 'runFullTrust') {
    throw 'Package is missing the runFullTrust capability'
  }

  $extensions = @($application.Extensions.Extension)
  if (-not ($extensions | Where-Object { $_.Category -eq 'windows.protocol' })) {
    throw 'Package is missing its protocol extension'
  }
  if (-not ($extensions | Where-Object { $_.Category -eq 'windows.fileTypeAssociation' })) {
    throw 'Package is missing its file association extension'
  }

  foreach ($unexpected in @('app-update.yml', 'open-science-update-progress.exe')) {
    if (Test-Path -LiteralPath (Join-Path $stage "app\resources\$unexpected")) {
      throw "Store package contains direct-download update resource: $unexpected"
    }
  }

  $signature = Get-AuthenticodeSignature -LiteralPath $package
  [pscustomobject]@{
    package = $package
    identityName = $identity.Name
    publisher = $identity.Publisher
    version = $identity.Version
    architecture = $identity.ProcessorArchitecture
    entryPoint = $application.EntryPoint
    capabilities = $capabilities
    extensionCategories = @($extensions | ForEach-Object { $_.Category })
    authenticode = $signature.Status.ToString()
    size = (Get-Item -LiteralPath $package).Length
  } | ConvertTo-Json -Depth 5
} finally {
  if (Test-Path -LiteralPath $stage) {
    Remove-Item -LiteralPath $stage -Recurse -Force
  }
}
