import { spawnSync } from 'node:child_process'
import {
  constants,
  copyFileSync,
  closeSync,
  existsSync,
  fsyncSync,
  openSync,
  readFileSync,
  statSync
} from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { NATIVE_SECRET_ATTEMPT_DELAYS_MS, sleepSync } from './native-retry'
import { initializeNodeWindowsProfileKey } from './node-cipher'
import { CredentialIdentityError } from './selection'

export type WindowsKeyValidation = 'valid' | 'access-blocked' | 'error' | 'unsupported'

// This is a real key-read check after backend selection, never a metadata probe. Only ciphertext
// crosses stdin; the helper clears its decrypted buffer and returns a fixed result, not a key.
export const validateWindowsKey = (ciphertext: Buffer): WindowsKeyValidation => {
  if (process.platform !== 'win32') return 'unsupported'
  try {
    const { validatorExecutablePath } = createRequire(import.meta.url)(
      '@aipoch/credential-identity-probe-native'
    ) as { validatorExecutablePath: string }
    const executable = validatorExecutablePath.replace(/(\.asar)([/\\])/u, '$1.unpacked$2')
    for (const delay of NATIVE_SECRET_ATTEMPT_DELAYS_MS) {
      if (delay) sleepSync(delay)
      const result = spawnSync(executable, [], {
        input: ciphertext,
        encoding: 'utf8',
        timeout: 10_000,
        maxBuffer: 4096,
        windowsHide: true,
        stdio: ['pipe', 'pipe', 'ignore']
      })
      if (result.error || result.status !== 0 || result.signal) continue
      const value: unknown = JSON.parse(result.stdout)
      if (!value || typeof value !== 'object') return 'error'
      const output = value as Record<string, unknown>
      if (output.schemaVersion !== 1 || output.platform !== 'win32') return 'error'
      return ['valid', 'access-blocked', 'error', 'unsupported'].includes(String(output.status))
        ? (output.status as WindowsKeyValidation)
        : 'error'
    }
    return 'error'
  } catch {
    return 'error'
  }
}

// Electron's Windows OSCrypt Init can replace an unreadable Local State key before ready. Stop
// first if its existing DPAPI envelope cannot be read by this user; never write Local State here.
export const validateWindowsProfileKey = (options: {
  profilePath: string
  hasCiphertexts: boolean
  validate?: (ciphertext: Buffer) => WindowsKeyValidation
}): void => {
  const path = join(options.profilePath, 'Local State')
  try {
    let original: Buffer
    try {
      if (statSync(path).size > 8 * 1024 * 1024) throw new Error('Local State is too large')
      original = readFileSync(path)
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT' && !options.hasCiphertexts) return
      throw error
    }
    const value: unknown = JSON.parse(original.toString('utf8'))
    if (!value || typeof value !== 'object' || Array.isArray(value))
      throw new Error('Invalid Local State')
    const key = (value as { os_crypt?: { encrypted_key?: unknown } }).os_crypt?.encrypted_key
    if (key === undefined && !options.hasCiphertexts) return
    if (typeof key !== 'string') throw new Error('Missing DPAPI key')
    const bytes = Buffer.from(key, 'base64')
    if (
      bytes.toString('base64') !== key ||
      bytes.length <= 5 ||
      bytes.length > 65541 ||
      bytes.subarray(0, 5).toString('ascii') !== 'DPAPI'
    )
      throw new Error('Invalid DPAPI key envelope')
    if ((options.validate ?? validateWindowsKey)(bytes.subarray(5)) !== 'valid')
      throw new Error('Existing DPAPI key cannot be verified')
    if (!readFileSync(path).equals(original))
      throw new Error('Local State changed during validation')
  } catch {
    throw new CredentialIdentityError('windows-profile-key-unavailable')
  }
}

// Keep the unreadable envelope before replacing it. This copy is deliberately outside the
// credential ciphertext set: it is evidence for manual recovery, never read by Soma at startup.
export const backupWindowsProfileKey = (
  profilePath: string,
  now: Date = new Date()
): string | undefined => {
  const path = join(profilePath, 'Local State')
  if (!existsSync(path)) return undefined
  const stamp = now.toISOString().replace(/[:.]/gu, '-')
  let backup = `${path}.soma-unreadable-${stamp}.bak`
  for (let suffix = 2; existsSync(backup); suffix += 1)
    backup = `${path}.soma-unreadable-${stamp}-${suffix}.bak`
  copyFileSync(path, backup, constants.COPYFILE_EXCL)
  const fd = openSync(backup, 'r+')
  try {
    fsyncSync(fd)
  } finally {
    closeSync(fd)
  }
  return backup
}

// A missing credential inventory means the old profile has no user API keys, tokens, OAuth state,
// compute credentials, or protected database fields. In that case the Local State key can be
// rebuilt safely: preserve the unreadable envelope, keep every other profile and database file,
// and let the normal initializer create the new DPAPI envelope. If ciphertexts exist, recovery is
// never automatic because the original key is the only way to decrypt them.
export const recoverWindowsProfileKey = (options: {
  profilePath: string
  hasCiphertexts: boolean
  validate?: (ciphertext: Buffer) => WindowsKeyValidation
  backup?: (profilePath: string) => string | undefined
  initialize?: (profilePath: string) => void
}): 'unchanged' | 'recovered' => {
  try {
    validateWindowsProfileKey(options)
    return 'unchanged'
  } catch (error) {
    if (!(error instanceof CredentialIdentityError)) throw error
    if (error.reason !== 'windows-profile-key-unavailable' || options.hasCiphertexts) throw error
    const backup = options.backup ?? backupWindowsProfileKey
    const initialize =
      options.initialize ??
      ((path: string) => initializeNodeWindowsProfileKey(path, { replaceUnreadableKey: true }))
    backup(options.profilePath)
    try {
      initialize(options.profilePath)
    } catch {
      throw new CredentialIdentityError('windows-profile-key-recovery-failed')
    }
    return 'recovered'
  }
}
