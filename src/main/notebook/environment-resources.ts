import { resolveMicromamba, type MicromambaDeps } from '@aipoch/environment'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { runtimeMetadataIfConfigured } from '../runtime-metadata'
import { APP } from '../../shared/app-config'
import { PROD_SESSION_DIR_NAME } from '../../shared/config-root'

type BundleDirDeps = { resourcesPath?: string; override?: string }
// Resolves the packaged default-env bundle directory (per-pack manifest + self-contained
// `<language>-<version>.tar.zst` archives, produced by scripts/stage-default-envs.mjs). Mirrors
// resolveLoopScript: env override →
// app.asar.unpacked (resources/** ships unpacked) → resourcesPath → dev source tree. Returns undefined
// when no bundle exists on disk, so the caller can try the CDN adapter.
export const resolveBundleDir = (deps: BundleDirDeps = {}): string | undefined => {
  const override = deps.override ?? process.env.OPEN_SCIENCE_ENV_BUNDLE_DIR
  if (override) return existsSync(override) ? override : undefined

  const resourcesPath = deps.resourcesPath ?? runtimeMetadataIfConfigured()?.resourcesPath
  const candidates = [
    resourcesPath && join(resourcesPath, 'app.asar.unpacked', 'resources', 'default-envs'),
    resourcesPath && join(resourcesPath, 'resources', 'default-envs'),
    join(__dirname, '../../resources/default-envs'),
    join(__dirname, '../../../resources/default-envs')
  ].filter((candidate): candidate is string => Boolean(candidate))

  return candidates.find((candidate) => existsSync(candidate))
}

export const DEFAULT_RUNTIME_CDN_BASE = APP.runtimeCdnBaseUrl
export const resolveRuntimeCdnBase = (override?: string): string =>
  (override ?? process.env.OPEN_SCIENCE_ENV_CDN_BASE ?? DEFAULT_RUNTIME_CDN_BASE).replace(
    /\/+$/,
    ''
  )

// Product overrides and installation layout are resolved here, never inside the package.
export type NotebookMicromambaDeps = MicromambaDeps & {
  home?: string
  storageDirectoryName?: string
  applicationPath?: string
  packaged?: boolean
  arch?: string
}

const developmentPlatformDirectories: Partial<Record<NodeJS.Platform, string>> = {
  darwin: 'mac',
  linux: 'linux',
  win32: 'win'
}
const developmentPlatformDirectory = (platform: NodeJS.Platform): string | undefined =>
  developmentPlatformDirectories[platform]

// electron-vite keeps the main-process bundle in out/main; packaged builds resolve the binary from
// process.resourcesPath instead. Development launches must use the checked-in platform binary so
// Notebook provisioning works without requiring every developer to set an environment variable.
const resolveDevelopmentMicromamba = (
  applicationPath: string | undefined,
  platform: NodeJS.Platform,
  arch: string
): string | undefined => {
  if (!applicationPath) return undefined
  const platformDirectory = developmentPlatformDirectory(platform)
  if (!platformDirectory) return undefined
  const binary = platform === 'win32' ? 'micromamba.exe' : 'micromamba'
  const candidate = join(applicationPath, 'resources', 'bin', platformDirectory, arch, binary)
  return existsSync(candidate) ? candidate : undefined
}

export const notebookMicromambaOptions = (deps: NotebookMicromambaDeps = {}): MicromambaDeps => {
  const env = deps.env ?? process.env
  const home = deps.home ?? env.HOME ?? env.USERPROFILE
  const metadata = runtimeMetadataIfConfigured()
  const platform = deps.platform ?? process.platform
  const packaged = deps.packaged ?? metadata?.packaged
  return {
    env,
    platform,
    override:
      deps.override ??
      env.OPEN_SCIENCE_MICROMAMBA_BIN ??
      (packaged === false
        ? resolveDevelopmentMicromamba(
            deps.applicationPath ?? metadata?.applicationPath,
            platform,
            deps.arch ?? process.arch
          )
        : undefined),
    resourcesPath: deps.resourcesPath ?? metadata?.resourcesPath,
    runtimeRoot:
      deps.runtimeRoot ??
      (home ? join(home, deps.storageDirectoryName ?? PROD_SESSION_DIR_NAME, 'runtime') : undefined)
  }
}

export const resolveNotebookMicromamba = (deps: NotebookMicromambaDeps = {}): string | undefined =>
  resolveMicromamba(notebookMicromambaOptions(deps))
