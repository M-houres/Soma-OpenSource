import { tmpdir } from 'node:os'
import { isAbsolute, join, relative, resolve } from 'node:path'

const E2E_CASE_CATALOG_ROOT = 'OPEN_SCIENCE_E2E_CASE_CATALOG_ROOT'

type SomaCaseCatalogRootInput = Readonly<{
  resourcesRoot: string
  packaged: boolean
  environment: NodeJS.ProcessEnv
}>

const isStrictDescendant = (parent: string, candidate: string): boolean => {
  const path = relative(parent, candidate)
  return path.length > 0 && !path.startsWith('..') && !isAbsolute(path)
}

export const resolveSomaCaseCatalogRoot = ({
  resourcesRoot,
  packaged,
  environment
}: SomaCaseCatalogRootInput): string => {
  const fallback = join(resourcesRoot, 'cases')
  const override = environment[E2E_CASE_CATALOG_ROOT]?.trim()
  if (!override) return fallback
  if (packaged || environment.OPEN_SCIENCE_E2E_ISOLATE_HOME !== '1') {
    throw new Error(
      `${E2E_CASE_CATALOG_ROOT} is limited to isolated, non-packaged acceptance processes.`
    )
  }
  if (!isAbsolute(override)) {
    throw new Error(`${E2E_CASE_CATALOG_ROOT} must be an absolute path.`)
  }
  const resolved = resolve(override)
  if (!isStrictDescendant(resolve(tmpdir()), resolved)) {
    throw new Error(`${E2E_CASE_CATALOG_ROOT} must stay inside the operating-system temp root.`)
  }
  return resolved
}
