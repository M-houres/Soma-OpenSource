param(
  [ValidateSet(100, 125, 150, 175, 200)]
  [int]$Percent = 150,
  [int]$DpiValueOverride = -999,
  [string]$EvidenceRoot = 'C:\Users\Administrator\SomaAcceptance\g2-system-scale'
)

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
New-Item -ItemType Directory -Force -Path $EvidenceRoot | Out-Null
Add-Type -AssemblyName System.Windows.Forms

$dpiValue = switch ($Percent) {
  100 { 0 }
  125 { 1 }
  150 { 2 }
  175 { 3 }
  200 { 4 }
}
if ($DpiValueOverride -ne -999) { $dpiValue = $DpiValueOverride }

$root = 'HKCU:\Control Panel\Desktop\PerMonitorSettings'
$beforeScreens = @([System.Windows.Forms.Screen]::AllScreens | ForEach-Object {
  [pscustomobject]@{ device = $_.DeviceName; width = $_.Bounds.Width; height = $_.Bounds.Height }
})
$monitorKeys = @(Get-ChildItem -LiteralPath $root -ErrorAction SilentlyContinue)
foreach ($key in $monitorKeys) {
  New-ItemProperty -LiteralPath $key.PSPath -Name DpiValue -PropertyType DWord -Value $dpiValue -Force | Out-Null
}

Stop-Process -Name explorer -Force -ErrorAction SilentlyContinue
Start-Sleep -Seconds 3
if (-not (Get-Process explorer -ErrorAction SilentlyContinue)) {
  Start-Process explorer.exe | Out-Null
}
Start-Sleep -Seconds 8

$afterScreens = @([System.Windows.Forms.Screen]::AllScreens | ForEach-Object {
  [pscustomobject]@{ device = $_.DeviceName; width = $_.Bounds.Width; height = $_.Bounds.Height }
})
$screenshotPath = Join-Path $EvidenceRoot "scale-$Percent-desktop.png"
$bounds = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
$bitmap = New-Object System.Drawing.Bitmap $bounds.Width, $bounds.Height
$graphics = [System.Drawing.Graphics]::FromImage($bitmap)
try {
  $graphics.CopyFromScreen($bounds.Location, [System.Drawing.Point]::Empty, $bounds.Size)
  $bitmap.Save($screenshotPath, [System.Drawing.Imaging.ImageFormat]::Png)
} finally {
  $graphics.Dispose()
  $bitmap.Dispose()
}

[ordered]@{
  timestamp = (Get-Date).ToString('o')
  sessionId = (Get-Process -Id $PID).SessionId
  requestedPercent = $Percent
  dpiValue = $dpiValue
  monitorKeyCount = $monitorKeys.Count
  beforeScreens = $beforeScreens
  afterScreens = $afterScreens
  explorer = @(Get-Process explorer -ErrorAction SilentlyContinue | Select-Object Id, SessionId, StartTime)
  screenshot = $screenshotPath
} | ConvertTo-Json -Depth 6 | Set-Content -LiteralPath (Join-Path $EvidenceRoot "scale-$Percent.json") -Encoding utf8

