import { randomUUID } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

const DEVICE_IDENTITY_FILE = 'soma-commerce-device-id'
const DEVICE_KEY_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu

const isMissingFile = (error: unknown): boolean =>
  typeof error === 'object' && error !== null && 'code' in error && error.code === 'ENOENT'

const isExistingFile = (error: unknown): boolean =>
  typeof error === 'object' && error !== null && 'code' in error && error.code === 'EEXIST'

/**
 * A stable installation-scoped identifier used only to bind Soma account sessions to a device.
 * It is not a hardware identifier and deliberately does not contain machine or user information.
 */
export class SomaCommerceDeviceIdentity {
  constructor(private readonly directory: string) {}

  async deviceKey(): Promise<string> {
    const path = join(this.directory, DEVICE_IDENTITY_FILE)
    try {
      return await this.readValid(path)
    } catch (error) {
      if (!isMissingFile(error)) throw error
    }

    await mkdir(this.directory, { recursive: true, mode: 0o700 })
    const candidate = randomUUID()
    try {
      await writeFile(path, candidate, { encoding: 'utf8', flag: 'wx', mode: 0o600 })
      return candidate
    } catch (error) {
      if (!isExistingFile(error)) throw error
      return this.readValid(path)
    }
  }

  private async readValid(path: string): Promise<string> {
    const value = (await readFile(path, 'utf8')).trim()
    if (!DEVICE_KEY_PATTERN.test(value)) {
      throw new Error('The saved Soma device identity is malformed.')
    }
    return value
  }
}
