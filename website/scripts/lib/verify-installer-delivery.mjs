// Installer binaries are immutable and content-addressed. Production serves them either from the
// same-origin CDN cache path or, when object storage carries the download, from the approved
// release bucket. Both paths must keep the exact version, content address and file name.
const APPROVED_OBJECT_STORAGE_HOSTS = new Set([
  'soma-backup-restin-20261110-1259596337.cos.ap-chengdu.myqcloud.com'
])

export function isApprovedInstallerDelivery({ requestUrl, finalUrl, installerFile, version }) {
  const requested = new URL(requestUrl)
  const final = new URL(finalUrl)
  if (final.protocol !== 'https:') return false
  if (final.pathname.split('/').pop() !== installerFile) return false

  const requestedMatch = /^\/app\/stable\/releases\/([^/]+)\/([a-f0-9]{16})\/([^/]+)$/u.exec(
    requested.pathname
  )
  if (!requestedMatch) return false
  if (requestedMatch[1] !== version || requestedMatch[3] !== installerFile) return false
  const contentAddress = requestedMatch[2]

  if (final.origin === requested.origin) {
    const finalMatch = /^\/downloads\/releases\/([^/]+)\/([a-f0-9]{16})\/([^/]+)$/u.exec(
      final.pathname
    )
    return (
      Boolean(finalMatch) &&
      finalMatch[1] === version &&
      finalMatch[2] === contentAddress &&
      finalMatch[3] === installerFile
    )
  }

  if (APPROVED_OBJECT_STORAGE_HOSTS.has(final.hostname)) {
    const objectMatch = /^\/release\/([^/]+)\/([a-f0-9]{16})\/([^/]+)$/u.exec(final.pathname)
    return (
      Boolean(objectMatch) &&
      objectMatch[1] === version &&
      objectMatch[2] === contentAddress &&
      objectMatch[3] === installerFile
    )
  }

  return false
}

// macOS installers use the version directory rather than the Windows content address. They may be
// served directly by the stable origin, through the same-origin cache, or from the approved bucket.
export function isApprovedMacInstallerDelivery({ requestUrl, finalUrl, installerFile, version }) {
  const name = /^Soma-(\d+\.\d+\.\d+)-mac-(arm64|x64)\.dmg$/u.exec(installerFile)
  if (!name || name[1] !== version) return false
  const requested = new URL(requestUrl)
  const final = new URL(finalUrl)
  if (final.protocol !== 'https:') return false
  if (final.pathname.split('/').pop() !== installerFile) return false
  if (requested.pathname !== `/app/stable/releases/${version}/${installerFile}`) return false
  if (final.origin === requested.origin) {
    return (
      final.pathname === requested.pathname ||
      final.pathname === `/downloads/releases/${version}/${installerFile}`
    )
  }
  return (
    APPROVED_OBJECT_STORAGE_HOSTS.has(final.hostname) &&
    final.pathname === `/release/${version}/${installerFile}`
  )
}

export function publicInstallerUrl({ requestUrl }) {
  const requested = new URL(requestUrl)
  // Keep the stable URL in the website snapshot. The redirected /downloads URL is an
  // implementation detail and must not become the link embedded in generated pages.
  return requested.href
}
