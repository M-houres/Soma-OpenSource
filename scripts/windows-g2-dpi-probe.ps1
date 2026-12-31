param(
  [ValidateSet(100, 125, 150)]
  [int]$Percent = 150,
  [int]$LogicalValue = -999,
  [switch]$NoChange,
  [string]$EvidenceRoot = 'C:\Users\Administrator\SomaAcceptance\g2-dpi'
)

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
New-Item -ItemType Directory -Force -Path $EvidenceRoot | Out-Null

Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
Add-Type @"
using System;
using System.Runtime.InteropServices;
public static class SomaDpiProbe {
  [DllImport("user32.dll")] public static extern bool SetProcessDpiAwarenessContext(IntPtr value);
  [DllImport("user32.dll")] public static extern uint GetDpiForSystem();
  [DllImport("user32.dll")] public static extern uint GetDpiForWindow(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern bool SystemParametersInfo(uint action, int param, IntPtr value, uint winIni);
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
}
"@

$dpiAwarenessSet = [SomaDpiProbe]::SetProcessDpiAwarenessContext([IntPtr](-4))

$spiSetLogicalDpiOverride = 0x009F
$spifUpdateIniFile = 0x0001
$spifSendChange = 0x0002
if ($LogicalValue -eq -999) {
  $LogicalValue = switch ($Percent) {
    100 { 0 }
    125 { 1 }
    150 { 2 }
  }
}

$beforeDpi = [SomaDpiProbe]::GetDpiForSystem()
$changed = $null
if (-not $NoChange) {
  $changed = [SomaDpiProbe]::SystemParametersInfo(
    $spiSetLogicalDpiOverride,
    $LogicalValue,
    [IntPtr]::Zero,
    $spifUpdateIniFile -bor $spifSendChange
  )
  Start-Sleep -Seconds 3
}
$afterDpi = [SomaDpiProbe]::GetDpiForSystem()

$bounds = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
$desktop = New-Object System.Drawing.Bitmap $bounds.Width, $bounds.Height
$graphics = [System.Drawing.Graphics]::FromImage($desktop)
try {
  $graphics.CopyFromScreen($bounds.Location, [System.Drawing.Point]::Empty, $bounds.Size)
  $screenshot = Join-Path $EvidenceRoot "dpi-$Percent-desktop.png"
  $desktop.Save($screenshot, [System.Drawing.Imaging.ImageFormat]::Png)
} finally {
  $graphics.Dispose()
  $desktop.Dispose()
}

[ordered]@{
  timestamp = (Get-Date).ToString('o')
  sessionId = (Get-Process -Id $PID).SessionId
  requestedPercent = $Percent
  dpiAwarenessSet = $dpiAwarenessSet
  logicalValue = $LogicalValue
  systemParametersInfoResult = $changed
  beforeDpi = $beforeDpi
  afterDpi = $afterDpi
  effectivePercent = [math]::Round(($afterDpi / 96.0) * 100)
  screen = "$($bounds.Width)x$($bounds.Height)"
  screenshot = $screenshot
} | ConvertTo-Json -Depth 5 | Set-Content -LiteralPath (Join-Path $EvidenceRoot "dpi-$Percent.json") -Encoding utf8

