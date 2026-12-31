import { basename, dirname, join, resolve } from 'node:path'
import type { RuntimeMetadata } from '../runtime-metadata'
import { MIGRATABLE_DATA_DIRS } from './data-directories'
import { directoryHasFiles } from './location-evidence'
export class DataLocationSelectionError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'DataLocationSelectionError'
  }
}

// Runtime is relevant to explicit adoption/onboarding, but does not prove the active data root:
// migrations intentionally leave it behind at their source.
export const hasDataRootContent = (root: string): boolean =>
  [...MIGRATABLE_DATA_DIRS, 'runtime'].some((dir) => directoryHasFiles(join(root, dir)))

// The Windows installer and uninstaller delete the installation tree recursively. Keep relocatable
// research data out of that tree so an upgrade, repair, or uninstall can never remove it. Packaged
// builds nest the application under a `resources` directory:
//   Windows/Linux: <install>/resources/app.asar or <install>/resources/backend
//   macOS:         <App>.app/Contents/Resources/app.asar
// Development and plain-Node hosts run from the source tree and have no guarded installation root.
export const installationRootsForMetadata = (
  metadata: Pick<RuntimeMetadata, 'packaged' | 'applicationPath'> | undefined
): string[] => {
  if (!metadata?.packaged) return []
  const applicationPath = metadata.applicationPath?.trim()
  if (!applicationPath) return []
  const resolved = resolve(applicationPath)
  // Only the application's immediate resources directory participates. Walking arbitrary
  // ancestors would treat a source checkout below a folder named "resources" as an installation.
  const resources = basename(resolved).toLowerCase() === 'resources' ? resolved : dirname(resolved)
  if (basename(resources).toLowerCase() !== 'resources') return []
  const parent = dirname(resources)
  return [basename(parent).toLowerCase() === 'contents' ? dirname(parent) : parent]
}

export const INSTALLATION_DATA_LOCATION_ERROR =
  'Choose a folder outside the Soma installation folder, such as your Documents folder. Data stored inside the installation folder would be deleted when Soma is updated or uninstalled.'
