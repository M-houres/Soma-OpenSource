const WINDOWS_EXTENDED_PATH_PREFIX = '\\\\?\\'
const WINDOWS_DEVICE_PATH_PREFIX = '\\\\.\\'
const WINDOWS_DRIVE_PATH = /^[A-Za-z]:[\\/]/u
const WINDOWS_UNC_PATH = /^\\\\/u
const WINDOWS_SHELL_SCRIPT = /\.(?:cmd|bat)$/iu

/**
 * Windows process creation still observes the legacy path limit for some native runtimes even when
 * Node's filesystem APIs can reach the file. The extended-length prefix removes that limit without
 * changing the path persisted in settings.
 */
export const windowsExtendedLengthPath = (
  path: string,
  platform: NodeJS.Platform = process.platform
): string => {
  if (platform !== 'win32') return path
  if (
    path.startsWith(WINDOWS_EXTENDED_PATH_PREFIX) ||
    path.startsWith(WINDOWS_DEVICE_PATH_PREFIX)
  ) {
    return path
  }

  const normalized = path.replace(/\//gu, '\\')
  if (WINDOWS_DRIVE_PATH.test(normalized)) {
    return `${WINDOWS_EXTENDED_PATH_PREFIX}${normalized}`
  }
  if (WINDOWS_UNC_PATH.test(normalized)) {
    return `${WINDOWS_EXTENDED_PATH_PREFIX}UNC\\${normalized.slice(2)}`
  }
  return path
}

/**
 * Native Windows executables can be started without a shell. Batch shims still need cmd.exe, while
 * every direct executable benefits from the extended-length path form.
 */
export const windowsExecutableInvocation = (
  path: string,
  platform: NodeJS.Platform = process.platform
): { command: string; shell: boolean } => {
  if (platform !== 'win32') return { command: path, shell: false }
  if (WINDOWS_SHELL_SCRIPT.test(path)) return { command: `"${path}"`, shell: true }
  return { command: windowsExtendedLengthPath(path, platform), shell: false }
}
