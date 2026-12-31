import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import type { SecureStorageCipher } from '../secure-storage'
import { SomaCommerceSessionStore } from './session-store'

const cipher: SecureStorageCipher = {
  isEncryptionAvailable: () => true,
  encryptString: (value) => Buffer.from(`encrypted:${value}`, 'utf8'),
  decryptString: (value) => value.toString('utf8').replace(/^encrypted:/u, '')
}

describe('SomaCommerceSessionStore', () => {
  let directory: string

  beforeEach(async () => {
    directory = await mkdtemp(join(tmpdir(), 'soma-commerce-session-'))
  })

  afterEach(async () => {
    await rm(directory, { recursive: true, force: true })
  })

  it('encrypts the token at rest and round-trips a live session', async () => {
    const store = new SomaCommerceSessionStore(directory, cipher)
    const expiresAt = new Date(Date.now() + 60_000).toISOString()
    await store.write({
      token: 'secret-token',
      expiresAt,
      accountId: '11111111-1111-4111-8111-111111111111'
    })

    const raw = await readFile(join(directory, 'soma-commerce-session.bin'), 'utf8')
    expect(raw).toContain('encrypted:')
    expect(raw).toContain('secret-token')
    await expect(store.read()).resolves.toEqual({
      token: 'secret-token',
      expiresAt,
      accountId: '11111111-1111-4111-8111-111111111111'
    })
  })

  it('clears an expired session instead of returning a stale token', async () => {
    const store = new SomaCommerceSessionStore(directory, cipher)
    await store.write({
      token: 'expired-token',
      expiresAt: new Date(Date.now() - 1_000).toISOString()
    })

    await expect(store.read()).resolves.toBeUndefined()
    await expect(store.read()).resolves.toBeUndefined()
  })

  it('refuses to write when secure storage is unavailable', async () => {
    const store = new SomaCommerceSessionStore(directory, {
      ...cipher,
      isEncryptionAvailable: () => false
    })

    await expect(
      store.write({ token: 'secret', expiresAt: new Date(Date.now() + 60_000).toISOString() })
    ).rejects.toThrow(/secure storage is unavailable/iu)
  })

  it('discards a malformed stored session instead of blocking startup', async () => {
    const store = new SomaCommerceSessionStore(directory, {
      ...cipher,
      encryptString: () => Buffer.from('encrypted:{"token":42}', 'utf8')
    })
    await store.write({
      token: 'ignored',
      expiresAt: new Date(Date.now() + 60_000).toISOString()
    })

    await expect(store.read()).resolves.toBeUndefined()
    await expect(readFile(join(directory, 'soma-commerce-session.bin'))).rejects.toMatchObject({
      code: 'ENOENT'
    })
  })

  it('discards a session that the current key cannot decrypt', async () => {
    const store = new SomaCommerceSessionStore(directory, {
      ...cipher,
      decryptString: () => {
        throw new Error('Error while decrypting the ciphertext provided to safeStorage.')
      }
    })
    await store.write({
      token: 'unreadable-token',
      expiresAt: new Date(Date.now() + 60_000).toISOString()
    })

    await expect(store.read()).resolves.toBeUndefined()
    await expect(readFile(join(directory, 'soma-commerce-session.bin'))).rejects.toMatchObject({
      code: 'ENOENT'
    })
  })
})
