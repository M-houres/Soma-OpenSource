// Chromium's native window occlusion tracker can decide a freshly shown Electron window is
// occluded before its first compositor frame. On some Windows GPU drivers the window then stays
// white until something forces a repaint (a DevTools connection, for example). The feature is an
// optimization only, and disabling it keeps the first frame reliable on those machines.
const WINDOWS_OCCLUSION_FEATURE = 'CalculateNativeWinOcclusion'

type CommandLineLike = {
  getSwitchValue: (name: string) => string
  appendSwitch: (name: string, value?: string) => void
  removeSwitch?: (name: string) => void
}

export const disableWindowsOcclusionTracking = (
  platform: NodeJS.Platform,
  commandLine: CommandLineLike
): void => {
  if (platform !== 'win32') return

  const features = new Set(
    commandLine
      .getSwitchValue('disable-features')
      .split(',')
      .map((feature) => feature.trim())
      .filter(Boolean)
  )
  if (features.has(WINDOWS_OCCLUSION_FEATURE)) return
  features.add(WINDOWS_OCCLUSION_FEATURE)

  // Chromium reads one --disable-features value; replace any existing occurrence instead of
  // appending a second switch that may be ignored.
  commandLine.removeSwitch?.('disable-features')
  commandLine.appendSwitch('disable-features', [...features].join(','))
}
