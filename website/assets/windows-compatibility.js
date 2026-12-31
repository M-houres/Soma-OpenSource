// Keep this public asset on the .js extension because the production Nginx MIME table does not
// classify .mjs as a JavaScript module.
const WINDOWS_INSTALLER_SELECTOR = '[data-soma-installer-link="win-x64"]'

const OLD_WINDOWS_NAMES = Object.freeze({
  '6.0': 'Windows Vista',
  6.1: 'Windows 7',
  6.2: 'Windows 8',
  6.3: 'Windows 8.1'
})

function parseVersion(value) {
  const parts = String(value || '')
    .split('.')
    .map((part) => Number.parseInt(part, 10))
  return parts.length >= 2 && parts.every((part) => Number.isFinite(part))
    ? { major: parts[0], minor: parts[1] }
    : null
}

function detectVersionFromUserAgent(userAgent) {
  const match = /Windows NT (\d+)\.(\d+)/i.exec(userAgent)
  if (!match) return null
  return { major: Number(match[1]), minor: Number(match[2]) }
}

function detectArchitectureFromUserAgent(userAgent) {
  if (/ARM64|aarch64/i.test(userAgent)) return 'arm64'
  if (/Windows Phone/i.test(userAgent)) return 'arm'
  if (/WOW64|Win64;\s*x64|\bx64\b/i.test(userAgent)) return 'x64'
  return ''
}

function versionResult(version) {
  if (!version) {
    return {
      versionKnown: false,
      oldOsName: '',
      windows10OrNewer: false,
      windows11OrNewer: false
    }
  }
  const key = `${version.major}.${version.minor}`
  const oldOsName = OLD_WINDOWS_NAMES[key] || ''
  return {
    versionKnown: true,
    oldOsName,
    windows10OrNewer: version.major >= 10,
    // Chromium reports Windows 11 platform versions above 10. User-Agent NT 10.0 alone cannot
    // distinguish Windows 10 from Windows 11 after UA reduction.
    windows11OrNewer: version.major >= 13
  }
}

export function detectWindowsCompatibility(signals = {}) {
  const userAgent = String(signals.userAgent || '')
  const platform = String(signals.platform || '')
  const isWindows = /Windows/i.test(userAgent) || /^Windows$/i.test(platform)
  if (!isWindows) {
    return {
      status: 'unknown',
      reason: 'not-windows',
      osName: platform || 'unknown',
      architecture: '',
      bitness: ''
    }
  }

  const platformVersion = parseVersion(signals.platformVersion)
  const version = versionResult(platformVersion || detectVersionFromUserAgent(userAgent))
  const rawArchitecture = String(signals.architecture || detectArchitectureFromUserAgent(userAgent))
    .trim()
    .toLowerCase()
  const bitness = String(signals.bitness || '').trim()
  const architecture =
    rawArchitecture === 'x86' && bitness === '64'
      ? 'x64'
      : rawArchitecture === 'arm' && bitness === '64'
        ? 'arm64'
        : rawArchitecture
  const osName =
    version.oldOsName ||
    (version.windows11OrNewer
      ? 'Windows 11 或更高版本'
      : version.windows10OrNewer
        ? 'Windows 10 或更高版本'
        : 'Windows（版本未知）')

  if (version.oldOsName) {
    return {
      status: 'incompatible',
      reason: 'windows-version',
      osName: version.oldOsName,
      architecture,
      bitness
    }
  }
  if (
    (architecture === 'x86' && bitness !== '64') ||
    architecture === 'ia32' ||
    bitness === '32' ||
    /32-bit|32 位/i.test(platformVersion ? '' : userAgent)
  ) {
    return {
      status: 'incompatible',
      reason: 'windows-x86',
      osName,
      architecture: architecture || 'x86',
      bitness: bitness || '32'
    }
  }
  if (architecture === 'arm') {
    return {
      status: 'incompatible',
      reason: 'windows-arm',
      osName,
      architecture,
      bitness
    }
  }
  if (architecture === 'arm64') {
    if (platformVersion && version.windows11OrNewer) {
      return {
        status: 'compatible',
        reason: 'windows-11-arm64-emulation',
        osName: 'Windows 11 ARM64',
        architecture,
        bitness
      }
    }
    if (platformVersion && version.windows10OrNewer) {
      return {
        status: 'incompatible',
        reason: 'windows-arm64-windows-10',
        osName,
        architecture,
        bitness
      }
    }
    return {
      status: 'unknown',
      reason: 'arm64-version-unknown',
      osName,
      architecture,
      bitness
    }
  }
  if (version.windows10OrNewer && architecture === 'x64' && (!bitness || bitness === '64')) {
    return {
      status: 'compatible',
      reason: 'windows-10-or-newer-x64',
      osName,
      architecture,
      bitness
    }
  }
  return {
    status: 'unknown',
    reason: 'insufficient-signals',
    osName,
    architecture,
    bitness
  }
}

export async function getWindowsCompatibility(navigatorLike = globalThis.navigator) {
  const userAgent = String(navigatorLike?.userAgent || '')
  const fallback = detectWindowsCompatibility({ userAgent })
  const userAgentData = navigatorLike?.userAgentData
  if (!userAgentData || typeof userAgentData.getHighEntropyValues !== 'function') {
    return fallback
  }

  try {
    const values = await userAgentData.getHighEntropyValues([
      'architecture',
      'bitness',
      'platformVersion'
    ])
    const detected = detectWindowsCompatibility({
      userAgent,
      platform: userAgentData.platform,
      platformVersion: values.platformVersion,
      architecture: values.architecture,
      bitness: values.bitness
    })
    return detected.status === 'unknown' && fallback.status !== 'unknown' ? fallback : detected
  } catch {
    return fallback
  }
}

export function compatibilityReason(result) {
  if (result.reason === 'windows-version') {
    return `检测到 ${result.osName}。Soma 当前使用的桌面运行环境已不支持 Windows 7、8 和 8.1。`
  }
  if (result.reason === 'windows-x86') {
    return '检测到 32 位 Windows。Soma 当前只提供 64 位 x64 安装包，无法安装在这台电脑上。'
  }
  if (result.reason === 'windows-arm') {
    return '检测到 32 位 ARM Windows，无法运行当前 x64 安装包。'
  }
  if (result.reason === 'windows-arm64-windows-10') {
    return '检测到 Windows 10 ARM64。Windows 10 ARM 只支持 x86 模拟，无法运行当前 x64 安装包。'
  }
  return '这台电脑的系统版本或处理器架构不满足当前安装包的要求。'
}

function showCompatibilityDialog(documentLike, result) {
  const dialog = documentLike.querySelector('[data-soma-compatibility-dialog]')
  if (!dialog || typeof dialog.showModal !== 'function') {
    globalThis.alert?.(
      `${compatibilityReason(result)}\n\n需要 Windows 10 build 19041 或更高版本、Windows 11 的 64 位 x64 系统。Windows 11 ARM64 可通过系统 x64 模拟运行。`
    )
    return
  }
  const detail = dialog.querySelector('[data-soma-compatibility-detail]')
  if (detail) detail.textContent = compatibilityReason(result)
  if (!dialog.open) dialog.showModal()
}

export function installWindowsDownloadGuard({
  documentLike = globalThis.document,
  windowLike = globalThis.window,
  navigatorLike = globalThis.navigator
} = {}) {
  if (!documentLike) return
  const links = [...documentLike.querySelectorAll(WINDOWS_INSTALLER_SELECTOR)]
  if (!links.length) return

  const compatibility = getWindowsCompatibility(navigatorLike)
  const dialog = documentLike.querySelector('[data-soma-compatibility-dialog]')
  dialog?.querySelector('[data-soma-compatibility-close]')?.addEventListener('click', () => {
    dialog.close()
  })
  dialog?.addEventListener('click', (event) => {
    if (event.target === dialog) dialog.close()
  })

  for (const link of links) {
    link.addEventListener('click', async (event) => {
      if (
        event.defaultPrevented ||
        event.button !== 0 ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey
      ) {
        return
      }
      event.preventDefault()
      const result = await compatibility
      if (result.status === 'incompatible') {
        showCompatibilityDialog(documentLike, result)
        return
      }
      windowLike.location.assign(link.href)
    })
  }
}

if (typeof document !== 'undefined') {
  installWindowsDownloadGuard()
}
