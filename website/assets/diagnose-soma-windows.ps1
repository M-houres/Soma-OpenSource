[CmdletBinding()]
param(
    [string]$InstallerPath = "",
    [string]$OutputPath = ""
)

$ErrorActionPreference = "Continue"
$minimumWindowsBuild = 19041
$lines = [System.Collections.Generic.List[string]]::new()
$machineNames = @{
    0x014c = "x86"
    0x01c4 = "arm"
    0x8664 = "x64"
    0xaa64 = "arm64"
}

function Add-ReportLine {
    param([string]$Value = "")
    $lines.Add($Value)
}

function Get-NativeMachine {
    try {
        Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;

public static class SomaHostArchitecture
{
    [DllImport("kernel32.dll", SetLastError = true)]
    private static extern bool IsWow64Process2(
        IntPtr hProcess,
        out ushort processMachine,
        out ushort nativeMachine);

    public static ushort GetNativeMachine()
    {
        ushort processMachine;
        ushort nativeMachine;
        if (!IsWow64Process2(
            new IntPtr(-1),
            out processMachine,
            out nativeMachine))
        {
            return 0;
        }
        return nativeMachine;
    }
}
'@ -ErrorAction Stop | Out-Null
        return [SomaHostArchitecture]::GetNativeMachine()
    } catch {
        return 0
    }
}

$osVersion = [Environment]::OSVersion.Version
$versionKey = "HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion"
$windows = Get-ItemProperty -LiteralPath $versionKey -ErrorAction SilentlyContinue
$buildNumber = 0
$revision = 0
if ($windows -and [int]::TryParse([string]$windows.CurrentBuildNumber, [ref]$buildNumber)) {
    [void][int]::TryParse([string]$windows.UBR, [ref]$revision)
} else {
    $buildNumber = $osVersion.Build
    $revision = $osVersion.Revision
}

$nativeMachine = Get-NativeMachine
$nativeArchitecture = $machineNames[[int]$nativeMachine]
if (-not $nativeArchitecture) {
    $nativeArchitecture = $env:PROCESSOR_ARCHITEW6432
    if (-not $nativeArchitecture) {
        $nativeArchitecture = $env:PROCESSOR_ARCHITECTURE
    }
    switch ($nativeArchitecture) {
        "AMD64" { $nativeArchitecture = "x64" }
        "x86" { $nativeArchitecture = "x86" }
        "ARM" { $nativeArchitecture = "arm" }
        "ARM64" { $nativeArchitecture = "arm64" }
    }
}
if (-not $nativeArchitecture) {
    $nativeArchitecture = "unknown"
}

$compatibility = "UNKNOWN"
$reason = "The host architecture or Windows build could not be determined."
if ($nativeArchitecture -in @("x86", "arm")) {
    $compatibility = "UNSUPPORTED"
    $reason = "The current Soma package requires a 64-bit x64 Intel or AMD host."
} elseif ($nativeArchitecture -eq "x64") {
    if ($osVersion.Major -lt 10) {
        $compatibility = "UNSUPPORTED"
        $reason = "Soma requires Windows 10 build 19041 or newer."
    } elseif ($buildNumber -lt $minimumWindowsBuild) {
        $compatibility = "UNSUPPORTED"
        $reason = "This Windows build is older than 19041."
    } else {
        $compatibility = "SUPPORTED"
        $reason = "The Windows version and x64 architecture meet the current package requirements."
    }
} elseif ($nativeArchitecture -eq "arm64") {
    if ($buildNumber -ge 22000) {
        $compatibility = "SUPPORTED"
        $reason = "Windows 11 ARM64 can run the x64 Soma package through Windows x64 emulation."
    } else {
        $compatibility = "UNSUPPORTED"
        $reason = "Windows 10 ARM does not support x64 application emulation."
    }
}

$displayVersion = if ($windows.DisplayVersion) { $windows.DisplayVersion } else { "unknown" }
$productName = if ($windows.ProductName) { $windows.ProductName } else { "Windows" }
$edition = if ($windows.EditionID) { $windows.EditionID } else { "unknown" }

Add-ReportLine "Soma Windows Compatibility Report"
Add-ReportLine "GeneratedAt=$((Get-Date).ToUniversalTime().ToString("o"))"
Add-ReportLine "ReportVersion=1"
Add-ReportLine ""
Add-ReportLine "OperatingSystem=$productName"
Add-ReportLine "DisplayVersion=$displayVersion"
Add-ReportLine "Edition=$edition"
Add-ReportLine "Version=$($osVersion.Major).$($osVersion.Minor).$buildNumber.$revision"
Add-ReportLine "Build=$buildNumber"
Add-ReportLine "NativeArchitecture=$nativeArchitecture"
Add-ReportLine "NativeMachine=$('0x{0:X4}' -f $nativeMachine)"
Add-ReportLine "ProcessArchitecture=$env:PROCESSOR_ARCHITECTURE"
Add-ReportLine "ProcessArchitectureFallback=$env:PROCESSOR_ARCHITEW6432"
Add-ReportLine "PowerShellVersion=$($PSVersionTable.PSVersion)"
Add-ReportLine ""
Add-ReportLine "MinimumWindowsBuild=$minimumWindowsBuild"
Add-ReportLine "Compatibility=$compatibility"
Add-ReportLine "Reason=$reason"

if ($InstallerPath) {
    Add-ReportLine ""
    if (Test-Path -LiteralPath $InstallerPath -PathType Leaf) {
        $installer = Get-Item -LiteralPath $InstallerPath
        $hash = Get-FileHash -LiteralPath $installer.FullName -Algorithm SHA256
        $signature = Get-AuthenticodeSignature -LiteralPath $installer.FullName
        Add-ReportLine "InstallerName=$($installer.Name)"
        Add-ReportLine "InstallerBytes=$($installer.Length)"
        Add-ReportLine "InstallerSHA256=$($hash.Hash)"
        Add-ReportLine "InstallerSignature=$($signature.Status)"
        if ($signature.SignerCertificate) {
            Add-ReportLine "InstallerSigner=$($signature.SignerCertificate.Subject)"
        }
    } else {
        Add-ReportLine "InstallerPathNotFound=$InstallerPath"
    }
}

Add-ReportLine ""
Add-ReportLine "Privacy=This report excludes user names, computer names, file paths, account tokens, and research data."

if (-not $OutputPath) {
    $desktop = [Environment]::GetFolderPath("Desktop")
    $stamp = Get-Date -Format "yyyyMMdd-HHmmss"
    $OutputPath = Join-Path $desktop "Soma-Windows-Diagnostics-$stamp.txt"
}

$OutputPath = [System.IO.Path]::GetFullPath($OutputPath)
Set-Content -LiteralPath $OutputPath -Value $lines -Encoding UTF8

Write-Host "Soma Windows compatibility: $compatibility"
Write-Host "Reason: $reason"
Write-Host "Report: $OutputPath"
