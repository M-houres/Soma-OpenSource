import { existsSync, readFileSync } from 'node:fs'
import { isAbsolute, join, normalize } from 'node:path'

export const PROD_SESSION_DIR_NAME = '.open-science'
export const DEV_SESSION_DIR_NAME = '.open-science-project'
export const LEGACY_SOMA_SESSION_DIR_NAME = '.soma'

const hasLegacySomaProfile = (home: string): boolean => {
  const root = join(home, LEGACY_SOMA_SESSION_DIR_NAME)
  if (!existsSync(root)) return false
  try {
    const settings = JSON.parse(readFileSync(join(root, 'settings.json'), 'utf8')) as {
      onboardingCompletedAt?: unknown
    }
    if (typeof settings.onboardingCompletedAt === 'number') return true
  } catch {
    // Fall through to the database/runtime evidence below. A partially written settings file on a
    // previous install must not hide an otherwise recognizable Soma profile.
  }
  return existsSync(join(root, 'open-science.db')) && existsSync(join(root, 'Soma'))
}

const hasCompletedOnboarding = (root: string): boolean => {
  try {
    const settings = JSON.parse(readFileSync(join(root, 'settings.json'), 'utf8')) as {
      onboardingCompletedAt?: unknown
    }
    return typeof settings.onboardingCompletedAt === 'number'
  } catch {
    return false
  }
}

// Shared by synchronous bootstrap and later Electron-backed callers. Only the first nonblank
// override participates; packaged apps deliberately ignore the development-only STORAGE_ROOT.
export const resolveConfigRootOverride = (
  packaged: boolean,
  env: NodeJS.ProcessEnv = process.env
): string | undefined => {
  const keys = [
    'OPEN_SCIENCE_E2E_STORAGE_ROOT',
    'OPEN_SCIENCE_CONFIG_ROOT',
    ...(!packaged ? ['OPEN_SCIENCE_STORAGE_ROOT'] : [])
  ]
  for (const key of keys) {
    const value = env[key]?.trim()
    if (!value) continue
    if (!isAbsolute(value)) throw new Error(`${key} must be an absolute path.`)
    return normalize(value)
  }
  return undefined
}

export const resolveBootstrapConfigRoot = (
  home: string | (() => string),
  packaged: boolean,
  env: NodeJS.ProcessEnv = process.env
): string => {
  const override = resolveConfigRootOverride(packaged, env)
  if (override) return override
  const resolvedHome = typeof home === 'function' ? home() : home
  if (!packaged) return join(resolvedHome, DEV_SESSION_DIR_NAME)

  const canonical = join(resolvedHome, PROD_SESSION_DIR_NAME)
  const legacy = join(resolvedHome, LEGACY_SOMA_SESSION_DIR_NAME)
  // Soma 0.37.x shipped its profile under ~/.soma. A failed first launch of the new profile can
  // still leave an incomplete ~/.open-science behind, so directory existence alone is not proof
  // that the new profile owns the user's data. Prefer a completed canonical profile; otherwise
  // adopt a recognizable legacy profile. Never merge two profiles.
  if (
    existsSync(canonical) &&
    (hasCompletedOnboarding(canonical) || !hasLegacySomaProfile(resolvedHome))
  )
    return canonical
  if (hasLegacySomaProfile(resolvedHome)) return legacy
  return canonical
}
