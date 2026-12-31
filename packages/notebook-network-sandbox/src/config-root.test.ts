import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'

import {
  LEGACY_SOMA_SESSION_DIR_NAME,
  PROD_SESSION_DIR_NAME,
  resolveBootstrapConfigRoot
} from './config-root.js'

const roots: string[] = []
const temporaryHome = (): string => {
  const root = mkdtempSync(join(tmpdir(), 'soma-config-root-'))
  roots.push(root)
  return root
}

afterEach(() => roots.splice(0).forEach((root) => rmSync(root, { recursive: true, force: true })))

describe('resolveBootstrapConfigRoot', () => {
  it('keeps the canonical profile when it already exists', () => {
    const home = temporaryHome()
    mkdirSync(join(home, PROD_SESSION_DIR_NAME))
    writeFileSync(
      join(home, PROD_SESSION_DIR_NAME, 'settings.json'),
      JSON.stringify({ onboardingCompletedAt: 2 })
    )
    mkdirSync(join(home, LEGACY_SOMA_SESSION_DIR_NAME))
    writeFileSync(
      join(home, LEGACY_SOMA_SESSION_DIR_NAME, 'settings.json'),
      JSON.stringify({ onboardingCompletedAt: 1 })
    )
    expect(resolveBootstrapConfigRoot(home, true, {})).toBe(join(home, PROD_SESSION_DIR_NAME))
  })

  it('ignores an incomplete canonical profile left by a failed first launch', () => {
    const home = temporaryHome()
    const canonical = join(home, PROD_SESSION_DIR_NAME)
    mkdirSync(canonical)
    writeFileSync(join(canonical, 'settings.json'), JSON.stringify({}))
    writeFileSync(join(canonical, 'open-science.db'), '')
    mkdirSync(join(canonical, 'Soma'))
    mkdirSync(join(home, LEGACY_SOMA_SESSION_DIR_NAME))
    writeFileSync(
      join(home, LEGACY_SOMA_SESSION_DIR_NAME, 'settings.json'),
      JSON.stringify({ onboardingCompletedAt: 1, dataRoot: join(home, '.soma', 'Soma') })
    )
    expect(resolveBootstrapConfigRoot(home, true, {})).toBe(
      join(home, LEGACY_SOMA_SESSION_DIR_NAME)
    )
  })

  it('adopts a completed 0.37.x profile before the canonical profile exists', () => {
    const home = temporaryHome()
    mkdirSync(join(home, LEGACY_SOMA_SESSION_DIR_NAME))
    writeFileSync(
      join(home, LEGACY_SOMA_SESSION_DIR_NAME, 'settings.json'),
      JSON.stringify({ onboardingCompletedAt: 1, dataRoot: join(home, '.soma', 'Soma') })
    )
    expect(resolveBootstrapConfigRoot(home, true, {})).toBe(
      join(home, LEGACY_SOMA_SESSION_DIR_NAME)
    )
  })

  it('does not adopt an unrelated .soma directory without Soma profile evidence', () => {
    const home = temporaryHome()
    mkdirSync(join(home, LEGACY_SOMA_SESSION_DIR_NAME))
    expect(resolveBootstrapConfigRoot(home, true, {})).toBe(join(home, PROD_SESSION_DIR_NAME))
  })

  it('lets explicit configuration override legacy adoption', () => {
    const home = temporaryHome()
    const override = join(home, 'isolated')
    mkdirSync(join(home, LEGACY_SOMA_SESSION_DIR_NAME))
    writeFileSync(
      join(home, LEGACY_SOMA_SESSION_DIR_NAME, 'settings.json'),
      JSON.stringify({ onboardingCompletedAt: 1 })
    )
    expect(resolveBootstrapConfigRoot(home, true, { OPEN_SCIENCE_CONFIG_ROOT: override })).toBe(
      override
    )
  })

  it('keeps the development profile separate from release data', () => {
    const home = temporaryHome()
    mkdirSync(join(home, LEGACY_SOMA_SESSION_DIR_NAME))
    writeFileSync(
      join(home, LEGACY_SOMA_SESSION_DIR_NAME, 'settings.json'),
      JSON.stringify({ onboardingCompletedAt: 1 })
    )
    expect(resolveBootstrapConfigRoot(home, false, {})).toBe(join(home, '.open-science-project'))
  })
})
