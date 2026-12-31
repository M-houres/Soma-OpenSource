import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'

import type { SecureStorageCipher } from '../secure-storage'
import { protectedSafeStorage } from '../secure-storage'

const SESSION_FILE = 'soma-commerce-session.bin'

type StoredSession = Readonly<{
  token: string
  expiresAt: string
  accountId?: string
}>

export class SomaCommerceSessionStore {
  constructor(
    private readonly userDataDirectory: string,
    private readonly cipher: SecureStorageCipher = protectedSafeStorage
  ) {}

  private get path(): string {
    return join(this.userDataDirectory, SESSION_FILE)
  }

  async read(): Promise<StoredSession | undefined> {
    let ciphertext: Buffer
    try {
      ciphertext = await readFile(this.path)
    } catch (error) {
      if (error && typeof error === 'object' && 'code' in error && error.code === 'ENOENT') {
        return undefined
      }
      throw error
    }
    if (!this.cipher.isEncryptionAvailable()) {
      await this.clear().catch(() => undefined)
      return undefined
    }
    let decoded: unknown
    try {
      decoded = JSON.parse(this.cipher.decryptString(ciphertext))
    } catch {
      // A session token is disposable: an unreadable cache must never block startup.
      await this.clear().catch(() => undefined)
      return undefined
    }
    if (decoded === null || typeof decoded !== 'object' || Array.isArray(decoded)) {
      await this.clear().catch(() => undefined)
      return undefined
    }
    const value = decoded as Partial<StoredSession>
    if (
      typeof value.token !== 'string' ||
      typeof value.expiresAt !== 'string' ||
      (value.accountId !== undefined && typeof value.accountId !== 'string')
    ) {
      await this.clear().catch(() => undefined)
      return undefined
    }
    const expiresAt = Date.parse(value.expiresAt)
    if (!Number.isFinite(expiresAt) || expiresAt <= Date.now()) {
      await this.clear()
      return undefined
    }
    return {
      token: value.token,
      expiresAt: value.expiresAt,
      ...(value.accountId ? { accountId: value.accountId } : {})
    }
  }

  async write(session: StoredSession): Promise<void> {
    if (!this.cipher.isEncryptionAvailable()) {
      throw new Error('Secure storage is unavailable; refusing to save the Soma account token.')
    }
    await mkdir(dirname(this.path), { recursive: true })
    const temporaryPath = `${this.path}.${process.pid}.part`
    try {
      await writeFile(temporaryPath, this.cipher.encryptString(JSON.stringify(session)), {
        mode: 0o600
      })
      await rename(temporaryPath, this.path)
    } finally {
      await rm(temporaryPath, { force: true }).catch(() => undefined)
    }
  }

  async clear(): Promise<void> {
    await rm(this.path, { force: true })
  }
}

export type { StoredSession }
