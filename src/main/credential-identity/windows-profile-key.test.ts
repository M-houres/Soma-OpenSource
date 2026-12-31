import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { afterEach, expect, it, vi } from 'vitest'
import {
  backupWindowsProfileKey,
  recoverWindowsProfileKey,
  validateWindowsProfileKey
} from './windows-profile-key'

const roots: string[] = []
const fixture = (state?: unknown): string => {
  const profilePath = mkdtempSync(join(tmpdir(), 'windows-key-fixture-'))
  roots.push(profilePath)
  if (state !== undefined) writeFileSync(join(profilePath, 'Local State'), JSON.stringify(state))
  return profilePath
}
const encryptedKey = Buffer.concat([
  Buffer.from('DPAPI'),
  Buffer.from([0, 26, 13, 10, 255])
]).toString('base64')
afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true })
})

it('leaves an entirely fresh Windows profile to its unchanged DPAPI initialization', () => {
  const validate = vi.fn()
  validateWindowsProfileKey({ profilePath: fixture(), hasCiphertexts: false, validate })
  expect(validate).not.toHaveBeenCalled()
})

it.each([undefined, {}, { os_crypt: {} }])(
  'blocks missing DPAPI key with existing ciphertext before Electron can replace it',
  (state) => {
    const validate = vi.fn()
    expect(() =>
      validateWindowsProfileKey({ profilePath: fixture(state), hasCiphertexts: true, validate })
    ).toThrow(/recovery/i)
    expect(validate).not.toHaveBeenCalled()
  }
)

it('validates the actual DPAPI key bytes without changing Local State', () => {
  const profilePath = fixture({ os_crypt: { encrypted_key: encryptedKey }, unrelated: 'preserved' })
  const original = readFileSync(join(profilePath, 'Local State'))
  const validate = vi.fn(() => 'valid' as const)
  validateWindowsProfileKey({ profilePath, hasCiphertexts: true, validate })
  expect(validate).toHaveBeenCalledWith(Buffer.from([0, 26, 13, 10, 255]))
  expect(readFileSync(join(profilePath, 'Local State'))).toEqual(original)
})

it.each(['access-blocked', 'error', 'unsupported'] as const)(
  'blocks existing profile on %s without clearing or replacing the key',
  (status) => {
    const profilePath = fixture({ os_crypt: { encrypted_key: encryptedKey } })
    const original = readFileSync(join(profilePath, 'Local State'))
    expect(() =>
      validateWindowsProfileKey({ profilePath, hasCiphertexts: true, validate: () => status })
    ).toThrow(/recovery/i)
    expect(readFileSync(join(profilePath, 'Local State'))).toEqual(original)
  }
)

it('rejects malformed existing Local State and key encodings without a secret read', () => {
  const profilePath = fixture()
  const validate = vi.fn()
  for (const contents of [
    '{broken',
    JSON.stringify({ os_crypt: { encrypted_key: 'not-base64' } }),
    JSON.stringify({
      os_crypt: { encrypted_key: Buffer.from('wrong-provider').toString('base64') }
    })
  ]) {
    writeFileSync(join(profilePath, 'Local State'), contents)
    expect(() =>
      validateWindowsProfileKey({ profilePath, hasCiphertexts: true, validate })
    ).toThrow(/recovery/i)
    expect(readFileSync(join(profilePath, 'Local State'), 'utf8')).toBe(contents)
  }
  expect(validate).not.toHaveBeenCalled()
})

it('rejects a replaced Local State after native validation instead of trusting stale evidence', () => {
  const profilePath = fixture({ os_crypt: { encrypted_key: encryptedKey } })
  expect(() =>
    validateWindowsProfileKey({
      profilePath,
      hasCiphertexts: true,
      validate: () => {
        writeFileSync(join(profilePath, 'Local State'), '{"replaced":true}')
        return 'valid'
      }
    })
  ).toThrow(/recovery/i)
})

it('backs up and rebuilds an unreadable key only when no credential ciphertext depends on it', () => {
  const profilePath = fixture({
    os_crypt: { encrypted_key: encryptedKey },
    unrelated: 'preserved'
  })
  const original = readFileSync(join(profilePath, 'Local State'), 'utf8')
  const initialize = vi.fn()
  const backup = vi.fn((path: string) => backupWindowsProfileKey(path, new Date(0)))

  expect(
    recoverWindowsProfileKey({
      profilePath,
      hasCiphertexts: false,
      validate: () => 'error',
      initialize,
      backup
    })
  ).toBe('recovered')
  expect(backup).toHaveBeenCalledWith(profilePath)
  expect(initialize).toHaveBeenCalledWith(profilePath)
  const backupName = readdirSync(profilePath).find((name) => name.endsWith('.bak'))
  expect(backupName).toBeDefined()
  expect(readFileSync(join(profilePath, backupName!), 'utf8')).toBe(original)
})

it.each(['valid', 'access-blocked'] as const)(
  'does not rebuild a %s key or a key with dependent ciphertext',
  (status) => {
    const profilePath = fixture({ os_crypt: { encrypted_key: encryptedKey } })
    const original = readFileSync(join(profilePath, 'Local State'))
    const backup = vi.fn()
    const initialize = vi.fn()
    if (status === 'valid') {
      expect(
        recoverWindowsProfileKey({
          profilePath,
          hasCiphertexts: false,
          validate: () => 'valid',
          backup,
          initialize
        })
      ).toBe('unchanged')
    } else {
      expect(() =>
        recoverWindowsProfileKey({
          profilePath,
          hasCiphertexts: true,
          validate: () => status,
          backup,
          initialize
        })
      ).toThrow(/recovery/i)
    }
    expect(backup).not.toHaveBeenCalled()
    expect(initialize).not.toHaveBeenCalled()
    expect(readFileSync(join(profilePath, 'Local State'))).toEqual(original)
  }
)
