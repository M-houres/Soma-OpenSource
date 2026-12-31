param(
  [string]$OutDir = 'C:\Users\Administrator\SomaAcceptance\g2-capture'
)

$ErrorActionPreference = 'Stop'
New-Item -ItemType Directory -Force -Path $OutDir | Out-Null
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
Add-Type @"
using System;
using System.Runtime.InteropServices;
public static class SomaDpiCapture {
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int Left, Top, Right, Bottom; }
  [DllImport("user32.dll")] public static extern bool SetProcessDpiAwarenessContext(IntPtr value);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr hWnd, out RECT rect);
  [DllImport("user32.dll")] public static extern bool PrintWindow(IntPtr hWnd, IntPtr hdcBlt, uint flags);
  [DllImport("user32.dll")] public static extern uint GetDpiForWindow(IntPtr hWnd);
}
"@
[SomaDpiCapture]::SetProcessDpiAwarenessContext([IntPtr](-4)) | Out-Null

$process = Get-Process soma -ErrorAction SilentlyContinue |
  Where-Object { $_.MainWindowHandle -ne 0 -and $_.MainWindowTitle -eq 'Soma' } |
  Select-Object -First 1
if (-not $process) { throw 'Soma main window not found.' }

$rect = New-Object SomaDpiCapture+RECT
[void][SomaDpiCapture]::GetWindowRect($process.MainWindowHandle, [ref]$rect)
$width = $rect.Right - $rect.Left
$height = $rect.Bottom - $rect.Top
$windowBitmap = New-Object System.Drawing.Bitmap $width, $height
$windowGraphics = [System.Drawing.Graphics]::FromImage($windowBitmap)
try {
  $hdc = $windowGraphics.GetHdc()
  try { $printWindow = [SomaDpiCapture]::PrintWindow($process.MainWindowHandle, $hdc, 2) }
  finally { $windowGraphics.ReleaseHdc($hdc) }
  $windowPath = Join-Path $OutDir 'window.png'
  $windowBitmap.Save($windowPath, [System.Drawing.Imaging.ImageFormat]::Png)
} finally {
  $windowGraphics.Dispose()
  $windowBitmap.Dispose()
}

$screen = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
$desktopBitmap = New-Object System.Drawing.Bitmap $screen.Width, $screen.Height
$desktopGraphics = [System.Drawing.Graphics]::FromImage($desktopBitmap)
try {
  $desktopGraphics.CopyFromScreen($screen.Location, [System.Drawing.Point]::Empty, $screen.Size)
  $desktopPath = Join-Path $OutDir 'desktop.png'
  $desktopBitmap.Save($desktopPath, [System.Drawing.Imaging.ImageFormat]::Png)
} finally {
  $desktopGraphics.Dispose()
  $desktopBitmap.Dispose()
}

[ordered]@{
  processId = $process.Id
  windowHandle = $process.MainWindowHandle.ToInt64()
  windowRect = "$($rect.Left),$($rect.Top),$($rect.Right),$($rect.Bottom)"
  windowSize = "${width}x${height}"
  screen = "$($screen.Width)x$($screen.Height)"
  dpi = [SomaDpiCapture]::GetDpiForWindow($process.MainWindowHandle)
  printWindow = $printWindow
  windowScreenshot = $windowPath
  desktopScreenshot = $desktopPath
  capturedAt = (Get-Date).ToString('o')
} | ConvertTo-Json | Set-Content -LiteralPath (Join-Path $OutDir 'capture.json') -Encoding utf8
Get-Content -Raw -LiteralPath (Join-Path $OutDir 'capture.json')
