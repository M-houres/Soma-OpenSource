import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { SomaCommerceDeviceIdentity } from './device-identity'

describe('SomaCommerceDeviceIdentity', () => {
  let directory: string

  beforeEach(async () => {
    directory = await mkdtemp(join(tmpdir(), 'soma-commerce-device-'))
  })

  afterEach(async () => {
    await rm(directory, { recursive: true, force: true })
  })

  it('creates and persists one stable installation-scoped key', async () => {
    const identity = new SomaCommerceDeviceIdentity(directory)
    const first = await identity.deviceKey()
    const second = await identity.deviceKey()

    expect(first).toMatch(/^[0-9a-f-]{36}$/u)
    expect(second).toBe(first)
    await expect(readFile(join(directory, 'soma-commerce-device-id'), 'utf8')).resolves.toBe(first)
  })

  it('fails closed instead of silently replacing a malformed device identity', async () => {
    await writeFile(join(directory, 'soma-commerce-device-id'), 'not-a-device-key', 'utf8')
    const identity = new SomaCommerceDeviceIdentity(directory)

    await expect(identity.deviceKey()).rejects.toThrow(/malformed/iu)
  })
})
