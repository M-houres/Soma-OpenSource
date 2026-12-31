#Requires -Version 5.1
[CmdletBinding(DefaultParameterSetName = 'BackupAndReset')]
param(
  [Parameter(ParameterSetName = 'BackupAndReset', Position = 0)]
  [string]$DataRoot,

  [Parameter(ParameterSetName = 'BackupAndReset')]
  [string]$BackupRoot = (Join-Path $env:USERPROFILE 'Soma-Recovery'),

  [Parameter(ParameterSetName = 'Restore', Mandatory = $true)]
  [string]$RestoreFrom,

  [Parameter(ParameterSetName = 'BackupAndReset')]
  [Parameter(ParameterSetName = 'Restore')]
  [switch]$Apply,

  [Parameter(ParameterSetName = 'BackupAndReset')]
  [Parameter(ParameterSetName = 'Restore')]
  [switch]$Force
)

$ErrorActionPreference = 'Stop'

$DatabaseFiles = @(
  'open-science.db',
  'open-science.db-wal',
  'open-science.db-shm',
  'open-science.db-journal'
)

function Stop-Support([string]$Message, [int]$ExitCode = 1) {
  [Console]::Error.WriteLine($Message)
  exit $ExitCode
}

function Get-CanonicalDirectory([string]$Path) {
  if ([string]::IsNullOrWhiteSpace($Path)) {
    throw 'A directory path is required.'
  }
  $full = [System.IO.Path]::GetFullPath($Path)
  if (-not (Test-Path -LiteralPath $full -PathType Container)) {
    throw "Directory not found: $full"
  }
  return (Get-Item -LiteralPath $full -Force).FullName
}

function Assert-RealDirectory([string]$Path) {
  $item = Get-Item -LiteralPath $Path -Force
  if (($item.Attributes -band [System.IO.FileAttributes]::ReparsePoint) -ne 0) {
    throw "Refusing to operate through a reparse point: $Path"
  }
  if (-not $item.PSIsContainer) {
    throw "Not a directory: $Path"
  }
}

function Assert-SafeDataRoot([string]$Path) {
  $trimmed = [System.IO.Path]::GetFullPath($Path).TrimEnd('\', '/')
  $driveRoot = [System.IO.Path]::GetPathRoot($trimmed).TrimEnd('\', '/')
  if ($trimmed.Equals($driveRoot, [System.StringComparison]::OrdinalIgnoreCase)) {
    throw "Refusing to use a drive root as the Soma data directory: $Path"
  }
  $profile = [System.IO.Path]::GetFullPath($env:USERPROFILE).TrimEnd('\', '/')
  if ($trimmed.Equals($profile, [System.StringComparison]::OrdinalIgnoreCase)) {
    throw "Refusing to use the Windows profile root as the Soma data directory: $Path"
  }
}

function Assert-PathOutside([string]$Path, [string]$Parent, [string]$Label) {
  $full = [System.IO.Path]::GetFullPath($Path).TrimEnd('\', '/')
  $root = [System.IO.Path]::GetFullPath($Parent).TrimEnd('\', '/')
  if ($full.Equals($root, [System.StringComparison]::OrdinalIgnoreCase) -or
      $full.StartsWith($root + [System.IO.Path]::DirectorySeparatorChar, [System.StringComparison]::OrdinalIgnoreCase) -or
      $full.StartsWith($root + '/', [System.StringComparison]::OrdinalIgnoreCase)) {
    throw "$Label must be outside the Soma data directory: $full"
  }
}

function Find-DataRoot {
  $candidates = @(
    (Join-Path $env:USERPROFILE '.soma'),
    (Join-Path $env:USERPROFILE '.open-science'),
    (Join-Path $env:USERPROFILE 'Open-Science'),
    (Join-Path $env:USERPROFILE 'OpenScience')
  ) | Where-Object { Test-Path -LiteralPath (Join-Path $_ 'open-science.db') -PathType Leaf }

  $unique = @($candidates | ForEach-Object { (Get-Item -LiteralPath $_ -Force).FullName } | Select-Object -Unique)
  if ($unique.Count -eq 1) { return $unique[0] }
  if ($unique.Count -eq 0) {
    throw 'No Soma database was found. Pass -DataRoot with the folder that contains open-science.db.'
  }
  throw "More than one Soma data folder was found. Pass -DataRoot explicitly:`n$($unique -join "`n")"
}

function Assert-SomaClosed {
  $running = @(Get-Process -ErrorAction SilentlyContinue | Where-Object {
    $_.ProcessName -match '^(soma|soma-desktop|open-science|open-science-desktop)$'
  })
  if ($running.Count -gt 0) {
    $details = ($running | ForEach-Object { "$($_.ProcessName) ($($_.Id))" }) -join ', '
    throw "Close Soma completely before continuing, including its tray process: $details"
  }
}

function Get-ExistingDatabaseFiles([string]$Root) {
  $files = @()
  foreach ($name in $DatabaseFiles) {
    $path = Join-Path $Root $name
    if (Test-Path -LiteralPath $path -PathType Leaf) { $files += $path }
  }
  return $files
}

function Get-Sha256([string]$Path) {
  $sha = [System.Security.Cryptography.SHA256]::Create()
  $stream = [System.IO.File]::Open($Path, [System.IO.FileMode]::Open, [System.IO.FileAccess]::Read, [System.IO.FileShare]::Read)
  try {
    $digest = $sha.ComputeHash($stream)
    return (-join ($digest | ForEach-Object { $_.ToString('x2') }))
  }
  finally {
    $stream.Dispose()
    $sha.Dispose()
  }
}

function Write-JsonFile([string]$Path, $Value) {
  $json = $Value | ConvertTo-Json -Depth 8
  [System.IO.File]::WriteAllText($Path, $json + "`n", [System.Text.UTF8Encoding]::new($false))
}

function Get-UniqueDirectory([string]$Parent, [string]$Prefix) {
  $stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
  $candidate = Join-Path $Parent "$Prefix-$stamp"
  if (-not (Test-Path -LiteralPath $candidate)) { return $candidate }
  $suffix = 2
  while (Test-Path -LiteralPath "$candidate-$suffix") { $suffix += 1 }
  return "$candidate-$suffix"
}

function Get-TreeFiles([string]$Root) {
  return @(Get-ChildItem -LiteralPath $Root -Recurse -Force -File | ForEach-Object {
    $relative = $_.FullName.Substring($Root.TrimEnd('\', '/').Length).TrimStart('\', '/')
    [pscustomobject]@{
      relativePath = $relative
      length = $_.Length
      sha256 = Get-Sha256 $_.FullName
    }
  })
}

function Copy-Tree([string]$Source, [string]$Destination) {
  if (-not (Test-Path -LiteralPath $Destination)) {
    New-Item -ItemType Directory -Path $Destination | Out-Null
  }
  & robocopy $Source $Destination /E /COPY:DAT /DCOPY:DAT /R:1 /W:1 /XJ /NFL /NDL /NJH /NJS /NP | Out-Null
  $code = $LASTEXITCODE
  if ($code -ge 8) {
    throw "robocopy failed with exit code $code while copying the data directory."
  }
}

function Confirm-Action([string]$Phrase) {
  if ($Force) { return }
  $answer = Read-Host "Type $Phrase to continue"
  if ($answer -ne $Phrase) {
    Write-Host 'Cancelled. Nothing was changed.'
    exit 0
  }
}

function Invoke-BackupAndReset([string]$Root, [string]$BackupBase) {
  $root = Get-CanonicalDirectory $Root
  Assert-SafeDataRoot $root
  Assert-RealDirectory $root
  $database = Join-Path $root 'open-science.db'
  if (-not (Test-Path -LiteralPath $database -PathType Leaf)) {
    throw "open-science.db was not found in $root"
  }
  if ((Get-Item -LiteralPath $database -Force).Attributes -band [System.IO.FileAttributes]::ReparsePoint) {
    throw "Refusing to move a reparse-point database: $database"
  }

  if ([string]::IsNullOrWhiteSpace($BackupBase)) {
    $BackupBase = Join-Path $env:USERPROFILE 'Soma-Recovery'
  }
  $backupBase = [System.IO.Path]::GetFullPath($BackupBase)
  Assert-PathOutside $backupBase $root 'BackupRoot'
  if (Test-Path -LiteralPath $backupBase) {
    $backupBase = (Get-Item -LiteralPath $backupBase -Force).FullName
    Assert-RealDirectory $backupBase
  }

  $dbFiles = @(Get-ExistingDatabaseFiles $root)
  $tree = @(Get-ChildItem -LiteralPath $root -Recurse -Force -File)
  $totalBytes = ($tree | Measure-Object -Property Length -Sum).Sum
  $backupDirectory = Get-UniqueDirectory $backupBase 'soma-recovery'
  $quarantineDirectory = Get-UniqueDirectory $root 'open-science.foreign-backup'

  Write-Host 'Soma database recovery plan'
  Write-Host "  Data directory:       $root"
  Write-Host "  Database files:       $($dbFiles.Count)"
  Write-Host "  Full backup:          $backupDirectory"
  Write-Host "  Quarantined database: $quarantineDirectory"
  Write-Host ("  Files to back up:     {0} ({1:N0} bytes)" -f $tree.Count, [long]$totalBytes)
  Write-Host '  The backup is a full copy. The live database files are moved, never deleted.'

  if (-not $Apply) {
    Write-Host 'Preview only. Nothing was changed. Re-run with -Apply to execute.'
    return
  }

  Assert-SomaClosed
  Confirm-Action 'BACKUP AND RESET'

  if (-not (Test-Path -LiteralPath $backupBase)) {
    New-Item -ItemType Directory -Path $backupBase | Out-Null
  }
  $copyDirectory = Join-Path $backupDirectory 'data'
  New-Item -ItemType Directory -Path $backupDirectory | Out-Null
  try {
    Copy-Tree $root $copyDirectory

    $sourceFiles = Get-TreeFiles $root
    $copyFiles = Get-TreeFiles $copyDirectory
    if ($sourceFiles.Count -ne $copyFiles.Count) {
      throw "Backup file count mismatch: source=$($sourceFiles.Count), copy=$($copyFiles.Count)"
    }
    $copyByPath = @{}
    foreach ($file in $copyFiles) { $copyByPath[$file.relativePath] = $file }
    foreach ($file in $sourceFiles) {
      $copy = $copyByPath[$file.relativePath]
      if (-not $copy) { throw "Backup is missing $($file.relativePath)" }
      if ($copy.length -ne $file.length -or $copy.sha256 -ne $file.sha256) {
        throw "Backup verification failed for $($file.relativePath)"
      }
    }

    Write-JsonFile (Join-Path $backupDirectory 'manifest.json') ([ordered]@{
      schema = 1
      kind = 'soma-database-full-backup'
      createdAt = (Get-Date).ToUniversalTime().ToString('o')
      reason = 'database_history_invalid'
      sourceDirectory = $root
      backupDirectory = $backupDirectory
      files = $sourceFiles
      totalBytes = [long]$totalBytes
    })

    New-Item -ItemType Directory -Path $quarantineDirectory | Out-Null
    $moved = @()
    try {
      foreach ($name in $DatabaseFiles) {
        $source = Join-Path $root $name
        if (-not (Test-Path -LiteralPath $source -PathType Leaf)) { continue }
        Move-Item -LiteralPath $source -Destination (Join-Path $quarantineDirectory $name)
        $moved += $name
      }
      Write-JsonFile (Join-Path $quarantineDirectory 'quarantine-manifest.json') ([ordered]@{
        schema = 1
        kind = 'soma-foreign-database-quarantine'
        createdAt = (Get-Date).ToUniversalTime().ToString('o')
        reason = 'database_history_invalid'
        sourceDirectory = $root
        fullBackupDirectory = $backupDirectory
        movedFiles = $moved
      })
    }
    catch {
      for ($index = $moved.Count - 1; $index -ge 0; $index -= 1) {
        $name = $moved[$index]
        $source = Join-Path $quarantineDirectory $name
        $destination = Join-Path $root $name
        if (Test-Path -LiteralPath $source -PathType Leaf) {
          Move-Item -LiteralPath $source -Destination $destination -Force
        }
      }
      throw
    }
  }
  catch {
    if (Test-Path -LiteralPath $backupDirectory) {
      Write-Host "Backup preserved for inspection: $backupDirectory"
    }
    throw
  }

  Write-Host ''
  Write-Host 'Done. No user file was deleted.'
  Write-Host "  Full backup:          $backupDirectory"
  Write-Host "  Quarantined database: $quarantineDirectory"
  Write-Host 'Start Soma. It will create a new empty database. To return to the previous database, run this tool with -RestoreFrom and the full backup path after closing Soma.'
}

function Invoke-Restore([string]$BackupPath, [string]$RequestedRoot) {
  $backupDirectory = Get-CanonicalDirectory $BackupPath
  Assert-RealDirectory $backupDirectory
  $manifestPath = Join-Path $backupDirectory 'manifest.json'
  if (-not (Test-Path -LiteralPath $manifestPath -PathType Leaf)) {
    throw "manifest.json was not found in $backupDirectory"
  }
  $manifest = Get-Content -LiteralPath $manifestPath -Raw | ConvertFrom-Json
  if ($manifest.schema -ne 1 -or $manifest.kind -ne 'soma-database-full-backup') {
    throw 'This folder is not a Soma database backup produced by this tool.'
  }
  $root = Get-CanonicalDirectory ([string]$manifest.sourceDirectory)
  Assert-SafeDataRoot $root
  if (-not [string]::IsNullOrWhiteSpace($RequestedRoot)) {
    $requested = Get-CanonicalDirectory $RequestedRoot
    if (-not $requested.Equals($root, [System.StringComparison]::OrdinalIgnoreCase)) {
      throw "The backup belongs to $root, not $requested"
    }
  }
  Assert-RealDirectory $root

  $copyDirectory = Join-Path $backupDirectory 'data'
  if (-not (Test-Path -LiteralPath $copyDirectory -PathType Container)) {
    throw "The backup has no data directory: $copyDirectory"
  }
  foreach ($file in @($manifest.files)) {
    $path = Join-Path $copyDirectory ($file.relativePath -replace '/', '\')
    if (-not (Test-Path -LiteralPath $path -PathType Leaf)) {
      throw "Backup file is missing: $($file.relativePath)"
    }
    if ((Get-Item -LiteralPath $path -Force).Length -ne [long]$file.length -or
        (Get-Sha256 $path) -ne [string]$file.sha256) {
      throw "Backup checksum failed: $($file.relativePath)"
    }
  }

  $restoreDirectory = Get-UniqueDirectory $root 'open-science.pre-restore'
  Write-Host 'Soma database restore plan'
  Write-Host "  Data directory:       $root"
  Write-Host "  Backup:               $backupDirectory"
  Write-Host "  Current DB set moved: $restoreDirectory"
  Write-Host '  Only the SQLite database files are restored; attachments are already in the data directory.'

  if (-not $Apply) {
    Write-Host 'Preview only. Nothing was changed. Re-run with -Apply to execute.'
    return
  }

  Assert-SomaClosed
  Confirm-Action 'RESTORE DATABASE'

  $staging = Get-UniqueDirectory $root 'open-science.restore-staging'
  New-Item -ItemType Directory -Path $staging | Out-Null
  try {
    foreach ($name in $DatabaseFiles) {
      $source = Join-Path $copyDirectory $name
      if (Test-Path -LiteralPath $source -PathType Leaf) {
        Copy-Item -LiteralPath $source -Destination (Join-Path $staging $name)
      }
    }
    if (-not (Test-Path -LiteralPath (Join-Path $staging 'open-science.db') -PathType Leaf)) {
      throw 'The backup does not contain open-science.db'
    }

    New-Item -ItemType Directory -Path $restoreDirectory | Out-Null
    $moved = @()
    try {
      foreach ($name in $DatabaseFiles) {
        $source = Join-Path $root $name
        if (Test-Path -LiteralPath $source -PathType Leaf) {
          Move-Item -LiteralPath $source -Destination (Join-Path $restoreDirectory $name)
          $moved += $name
        }
      }
      foreach ($name in $DatabaseFiles) {
        $source = Join-Path $staging $name
        if (Test-Path -LiteralPath $source -PathType Leaf) {
          Move-Item -LiteralPath $source -Destination (Join-Path $root $name)
        }
      }
      Write-JsonFile (Join-Path $restoreDirectory 'pre-restore-manifest.json') ([ordered]@{
        schema = 1
        kind = 'soma-database-pre-restore'
        createdAt = (Get-Date).ToUniversalTime().ToString('o')
        restoredFrom = $backupDirectory
        movedFiles = $moved
      })
    }
    catch {
      foreach ($name in $DatabaseFiles) {
        $restored = Join-Path $root $name
        if (Test-Path -LiteralPath $restored -PathType Leaf) {
          Remove-Item -LiteralPath $restored -Force
        }
      }
      foreach ($name in $moved) {
        $source = Join-Path $restoreDirectory $name
        if (Test-Path -LiteralPath $source -PathType Leaf) {
          Move-Item -LiteralPath $source -Destination (Join-Path $root $name) -Force
        }
      }
      throw
    }
  }
  finally {
    Remove-Item -LiteralPath $staging -Recurse -Force -ErrorAction SilentlyContinue
  }

  Write-Host ''
  Write-Host 'Restore complete. No user file was deleted.'
  Write-Host "  Previous database: $restoreDirectory"
  Write-Host 'Start Soma with the original build, or with a build that understands this database history.'
}

try {
  if ($PSCmdlet.ParameterSetName -eq 'Restore') {
    Invoke-Restore $RestoreFrom $DataRoot
  }
  else {
    if ([string]::IsNullOrWhiteSpace($DataRoot)) { $DataRoot = Find-DataRoot }
    Invoke-BackupAndReset $DataRoot $BackupRoot
  }
  exit 0
}
catch {
  Stop-Support ("Soma database recovery failed: " + $_.Exception.Message)
}
