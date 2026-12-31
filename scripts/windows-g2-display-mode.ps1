param(
  [ValidateSet('list', 'set')]
  [string]$Action = 'list',
  [int]$Width = 1920,
  [int]$Height = 1080,
  [string]$EvidenceRoot = 'C:\Users\Administrator\SomaAcceptance\g2-display'
)

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
New-Item -ItemType Directory -Force -Path $EvidenceRoot | Out-Null
Add-Type -AssemblyName System.Windows.Forms

Add-Type @"
using System;
using System.Runtime.InteropServices;
public static class SomaDisplayMode {
  [StructLayout(LayoutKind.Sequential, CharSet=CharSet.Auto)]
  public struct DEVMODE {
    [MarshalAs(UnmanagedType.ByValTStr, SizeConst=32)] public string dmDeviceName;
    public short dmSpecVersion;
    public short dmDriverVersion;
    public short dmSize;
    public short dmDriverExtra;
    public int dmFields;
    public int dmPositionX;
    public int dmPositionY;
    public int dmDisplayOrientation;
    public int dmDisplayFixedOutput;
    public short dmColor;
    public short dmDuplex;
    public short dmYResolution;
    public short dmTTOption;
    public short dmCollate;
    [MarshalAs(UnmanagedType.ByValTStr, SizeConst=32)] public string dmFormName;
    public short dmLogPixels;
    public int dmBitsPerPel;
    public int dmPelsWidth;
    public int dmPelsHeight;
    public int dmDisplayFlags;
    public int dmDisplayFrequency;
    public int dmICMMethod;
    public int dmICMIntent;
    public int dmMediaType;
    public int dmDitherType;
    public int dmReserved1;
    public int dmReserved2;
    public int dmPanningWidth;
    public int dmPanningHeight;
  }

  [DllImport("user32.dll", CharSet=CharSet.Auto, SetLastError=true)] public static extern bool EnumDisplaySettings(string deviceName, int modeNum, ref DEVMODE devMode);
  [DllImport("user32.dll", CharSet=CharSet.Auto)] public static extern int ChangeDisplaySettings(ref DEVMODE devMode, int flags);
}
"@

function Read-DevMode([int]$Index, [string]$DeviceName = $null) {
  $mode = New-Object SomaDisplayMode+DEVMODE
  $mode.dmSize = [Runtime.InteropServices.Marshal]::SizeOf($mode)
  if (-not [SomaDisplayMode]::EnumDisplaySettings($DeviceName, $Index, [ref]$mode)) {
    return [pscustomobject]@{
      error = [Runtime.InteropServices.Marshal]::GetLastWin32Error()
      structBytes = [Runtime.InteropServices.Marshal]::SizeOf($mode)
      device = $DeviceName
      modeIndex = $Index
    }
  }
  return $mode
}

function Read-Mode([int]$Index, [string]$DeviceName = $null) {
  $mode = Read-DevMode -Index $Index -DeviceName $DeviceName
  if ($null -ne $mode.error) { return $mode }
  [pscustomobject]@{
    width = $mode.dmPelsWidth
    height = $mode.dmPelsHeight
    bits = $mode.dmBitsPerPel
    hz = $mode.dmDisplayFrequency
  }
}

$screens = @([System.Windows.Forms.Screen]::AllScreens | ForEach-Object {
  [pscustomobject]@{
    device = $_.DeviceName
    primary = $_.Primary
    width = $_.Bounds.Width
    height = $_.Bounds.Height
  }
})
$displayDevice = $screens | Where-Object primary | Select-Object -First 1
$current = Read-Mode -1 -DeviceName $displayDevice.device
$result = [ordered]@{
  timestamp = (Get-Date).ToString('o')
  sessionId = (Get-Process -Id $PID).SessionId
  action = $Action
  screens = $screens
  current = $current
}

if ($Action -eq 'list') {
  $seen = @{}
  $modes = for ($index = 0; $index -lt 1024; $index += 1) {
    $mode = Read-Mode $index -DeviceName $displayDevice.device
    if (-not $mode) { break }
    if ($null -ne $mode.error) {
      $result.enumerationError = $mode
      break
    }
    if ($mode.bits -lt 32) { continue }
    $key = "$($mode.width)x$($mode.height)@$($mode.hz)"
    if ($seen.ContainsKey($key)) { continue }
    $seen[$key] = $true
    $mode
  }
  $result.modes = @($modes | Sort-Object width, height, hz)
} else {
  $target = New-Object SomaDisplayMode+DEVMODE
  $target.dmSize = [Runtime.InteropServices.Marshal]::SizeOf($target)
  if (-not [SomaDisplayMode]::EnumDisplaySettings($displayDevice.device, -1, [ref]$target)) {
    throw "Could not read the current display mode (Win32=$([Runtime.InteropServices.Marshal]::GetLastWin32Error()))."
  }
  $target.dmPelsWidth = $Width
  $target.dmPelsHeight = $Height
  $target.dmFields = 0x00080000 -bor 0x00100000
  $changeResult = [SomaDisplayMode]::ChangeDisplaySettings([ref]$target, 1)
  Start-Sleep -Seconds 2
  $result.requested = "$Width x $Height"
  $result.changeResult = $changeResult
  $result.after = Read-Mode -1 -DeviceName $displayDevice.device
}

$result | ConvertTo-Json -Depth 6 | Set-Content -LiteralPath (Join-Path $EvidenceRoot "$Action.json") -Encoding utf8

