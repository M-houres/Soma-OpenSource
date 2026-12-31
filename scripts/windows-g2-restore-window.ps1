param(
  [int]$Width = 0,
  [int]$Height = 0,
  [string]$OutDir = 'C:\Users\Administrator\SomaAcceptance\g2-runtime\restored'
)

$ErrorActionPreference = 'Stop'
New-Item -ItemType Directory -Force -Path $OutDir | Out-Null
Add-Type @"
using System;
using System.Runtime.InteropServices;
public static class SomaWindowState {
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int Left, Top, Right, Bottom; }
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr hWnd, int command);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern bool MoveWindow(IntPtr hWnd, int x, int y, int width, int height, bool repaint);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr hWnd, out RECT rect);
  [DllImport("user32.dll")] public static extern uint GetDpiForWindow(IntPtr hWnd);
}
"@

$process = Get-Process soma -ErrorAction SilentlyContinue |
  Where-Object { $_.MainWindowHandle -ne 0 } |
  Select-Object -First 1
if (-not $process) { throw 'Soma process not found.' }

$hwnd = $process.MainWindowHandle
[void][SomaWindowState]::ShowWindow($hwnd, 9)
Start-Sleep -Milliseconds 500
if ($Width -gt 0 -and $Height -gt 0) {
  [void][SomaWindowState]::MoveWindow($hwnd, 0, 0, $Width, $Height, $true)
}
[void][SomaWindowState]::SetForegroundWindow($hwnd)
Start-Sleep -Seconds 2

$rect = New-Object SomaWindowState+RECT
[void][SomaWindowState]::GetWindowRect($hwnd, [ref]$rect)
[ordered]@{
  processId = $process.Id
  handle = $hwnd.ToInt64()
  rect = "$($rect.Left),$($rect.Top),$($rect.Right),$($rect.Bottom)"
  size = "$($rect.Right - $rect.Left)x$($rect.Bottom - $rect.Top)"
  dpi = [SomaWindowState]::GetDpiForWindow($hwnd)
  at = (Get-Date).ToString('o')
} | ConvertTo-Json | Set-Content -Encoding utf8 (Join-Path $OutDir 'restore.json')

& (Join-Path $PSScriptRoot 'windows-g2-capture-dpi-aware.ps1') -OutDir $OutDir
Get-Content -Raw -LiteralPath (Join-Path $OutDir 'restore.json')
