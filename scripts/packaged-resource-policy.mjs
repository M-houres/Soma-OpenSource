/* eslint-disable @typescript-eslint/explicit-function-return-type */

const GENERATED_RESOURCE_DIRECTORIES = new Set([
  '.git',
  '.ipynb_checkpoints',
  '.pytest_cache',
  '.venv',
  '__pycache__',
  'node_modules',
  'venv'
])

const FORBIDDEN_PACKAGED_DIRECTORIES = new Set([
  '.artifacts',
  '.git',
  '.ipynb_checkpoints',
  '.pytest_cache',
  '.venv',
  '__pycache__',
  'artifacts',
  'blob-report',
  'coverage',
  'playwright-report',
  'test-results',
  'venv'
])

const FORBIDDEN_PACKAGED_FILES = [
  /^\.env(?:\.|$)/u,
  /^\.git-credentials$/u,
  /^\.netrc$/u,
  /^\.npmrc$/u,
  /^credentials\.json$/u,
  /^id_ed25519$/u,
  /^id_rsa$/u,
  /^service-account(?:[.-].*)?\.json$/u,
  /\.(?:key|p12|pfx|pem)$/u
]

export const toPortablePath = (path) => path.replaceAll('\\', '/')

const segmentsOf = (path) => toPortablePath(path).split('/').filter(Boolean)

export const isGeneratedResourcePath = (relativePath) => {
  const path = toPortablePath(relativePath)
  const segments = segmentsOf(path)
  // `skill-quarantine` and `skill-audit-evidence` are inputs to the build-time curation gate
  // (scripts/check-soma-skill-audit.mjs). The runtime reads the compiled quarantine list, so the raw
  // evidence tree is dead weight in every installer.
  if (path === 'skill-quarantine' || path.startsWith('skill-quarantine/')) return true
  if (path === 'skill-audit-evidence' || path.startsWith('skill-audit-evidence/')) return true
  return (
    segments.includes('bin') ||
    segments.some((segment) => GENERATED_RESOURCE_DIRECTORIES.has(segment)) ||
    path === 'data/cache' ||
    path.endsWith('/data/cache') ||
    path.includes('/data/cache/') ||
    path.endsWith('.pyc') ||
    path.endsWith('.pyo')
  )
}

export const isDesktopResourceIncluded = (
  relativePath,
  { desktopPackage, coreSkillIds = new Set() }
) => {
  const path = toPortablePath(relativePath)
  // Normalized packages are produced only for Marketplace uploads. Runtime installs read the
  // original `resources/skill-packages` tree, so neither the asar nor the backend needs a copy.
  if (path === 'skill-packages-normalized' || path.startsWith('skill-packages-normalized/'))
    return false
  if (!desktopPackage) return true
  if (path === 'cases' || path.startsWith('cases/')) return false
  // Default environment packs are delivered as extraResources (the one bundled default Python pack)
  // or fetched from the CDN. Copying them into the backend tree duplicates >1 GB per install.
  if (path === 'default-envs' || path.startsWith('default-envs/')) return false
  if (path === 'default-envs-bundled' || path.startsWith('default-envs-bundled/')) return false
  if (path === 'skill-packages' || path.startsWith('skill-packages/')) return false
  // Cloud Skill sources are uploaded to the signed marketplace and are not runtime content.
  if (path === 'cloud-skills' || path.startsWith('cloud-skills/')) return false
  // The desktop ships the seed catalog and the three self-contained preinstalled archives only.
  if (path.startsWith('specialists/')) {
    const nested = path.slice('specialists/'.length)
    return (
      nested === 'builtin-registry.json' ||
      nested === 'manifest.json' ||
      nested === 'seed-catalog.json' ||
      nested === 'seed-packages' ||
      nested.startsWith('seed-packages/')
    )
  }
  if (path === 'skills') return true
  if (!path.startsWith('skills/')) return true
  const [entry] = path.slice('skills/'.length).split('/')
  return entry === 'manifest.json' || entry === 'metadata-index.json' || coreSkillIds.has(entry)
}

export const forbiddenPackagedResourceReason = (entryPath) => {
  const path = toPortablePath(entryPath)
  const segments = segmentsOf(path)
  const lowerSegments = segments.map((segment) => segment.toLowerCase())

  if (
    path === 'cases' ||
    path.startsWith('cases/') ||
    /(?:^|\/)resources\/cases(?:\/|$)/u.test(path)
  ) {
    return 'case source'
  }
  if (path === 'data/cache' || /(?:^|\/)data\/cache(?:\/|$)/u.test(path)) {
    return 'generated cache'
  }
  const buildOnlyDirectory = lowerSegments.find(
    (segment) => segment === 'skill-audit-evidence' || segment === 'skill-quarantine'
  )
  if (buildOnlyDirectory) return `build-only directory ${buildOnlyDirectory}`
  const forbiddenDirectory = lowerSegments.find((segment) =>
    FORBIDDEN_PACKAGED_DIRECTORIES.has(segment)
  )
  if (forbiddenDirectory) return `forbidden directory ${forbiddenDirectory}`

  const fileName = lowerSegments.at(-1) ?? ''
  if (FORBIDDEN_PACKAGED_FILES.some((pattern) => pattern.test(fileName))) {
    return `sensitive file ${fileName}`
  }
  return null
}
