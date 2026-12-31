import { existsSync } from 'node:fs'
import { join } from 'node:path'

type WorkerPathInput = Readonly<{
  applicationPath: string
  resourcesPath: string
  packaged: boolean
  exists?: (path: string) => boolean
}>

// The worker imports onnxruntime-web and Transformers by package name. Bare ESM imports resolve by
// walking up from the worker file, so it must live beside the backend's node_modules. A directory
// backend keeps the worker under <resources>/backend/resources; the Windows archive keeps it at
// the equivalent path inside backend.asar. Electron's Node mode executes ESM from inside an asar
// and resolves that archive's node_modules, so the archive path is usable without unpacking the
// backend. A source checkout keeps the worker under <application>/resources with node_modules at
// the application root.
export const resolvePdfTranslationWorkerDirectory = ({
  applicationPath,
  resourcesPath,
  packaged,
  exists = existsSync
}: WorkerPathInput): string => {
  const directoryBackendWorker = join(
    resourcesPath,
    'backend',
    'resources',
    'pdf-translation-local'
  )
  const archiveBackendWorker = join(
    resourcesPath,
    'backend.asar',
    'resources',
    'pdf-translation-local'
  )
  const unpackedApplicationWorker = join(
    applicationPath.replace(/app\.asar$/, 'app.asar.unpacked'),
    'resources',
    'pdf-translation-local'
  )
  if (exists(join(directoryBackendWorker, 'worker.mjs'))) return directoryBackendWorker
  // Existence checks inside another archive are not reliable in Electron's Node mode. The archive
  // itself is a normal file, and its fixed layout is produced by the backend packaging step.
  if (exists(join(resourcesPath, 'backend.asar'))) return archiveBackendWorker
  if (exists(join(unpackedApplicationWorker, 'worker.mjs'))) return unpackedApplicationWorker
  return (
    (packaged ? directoryBackendWorker : unpackedApplicationWorker)
  )
}
