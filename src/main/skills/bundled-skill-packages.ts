import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { SKILL_IMPORT_LIMITS } from '@aipoch/skills/sources'

import { resolveBundledSkillPackagesRoot } from './resource-path'

type SkillPackageEntry = {
  file: string
  subPath: string
  sha256: string
  bytes: number
}

type SkillPackageManifest = {
  schemaVersion: 1
  sourceManifestSha256: string
  packages: Record<string, SkillPackageEntry>
}

const SAFE_PACKAGE_ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/
const SAFE_PACKAGE_FILE = /^[a-z0-9]+(?:-[a-z0-9]+)*\.zip$/
const SHA256 = /^[a-f0-9]{64}$/

const parseManifest = (value: unknown): SkillPackageManifest => {
  if (typeof value !== 'object' || value === null) throw new Error('Invalid Skill package index.')
  const candidate = value as Partial<SkillPackageManifest>
  if (
    candidate.schemaVersion !== 1 ||
    typeof candidate.sourceManifestSha256 !== 'string' ||
    !SHA256.test(candidate.sourceManifestSha256) ||
    typeof candidate.packages !== 'object' ||
    candidate.packages === null
  ) {
    throw new Error('Invalid Skill package index.')
  }
  for (const [id, entry] of Object.entries(candidate.packages)) {
    if (
      !SAFE_PACKAGE_ID.test(id) ||
      typeof entry !== 'object' ||
      entry === null ||
      typeof entry.file !== 'string' ||
      !SAFE_PACKAGE_FILE.test(entry.file) ||
      entry.file.slice(0, -4) !== id ||
      entry.subPath !== id ||
      typeof entry.sha256 !== 'string' ||
      !SHA256.test(entry.sha256) ||
      !Number.isSafeInteger(entry.bytes) ||
      entry.bytes <= 0 ||
      entry.bytes > SKILL_IMPORT_LIMITS.maxBundleBytes
    ) {
      throw new Error('Invalid Skill package index entry.')
    }
  }
  return candidate as SkillPackageManifest
}

// Reads the signed-by-manifest on-demand Skill archive shipped with this build. The caller supplies
// only a catalog id; filesystem paths never cross the renderer boundary.
class BundledSkillPackages {
  constructor(private readonly locateRoot: string | (() => string) = resolveBundledSkillPackagesRoot) {}

  private get rootDir(): string {
    return typeof this.locateRoot === 'function' ? this.locateRoot() : this.locateRoot
  }

  async read(id: string): Promise<{ zip: Buffer; subPath: string }> {
    if (!SAFE_PACKAGE_ID.test(id)) throw new Error('Invalid bundled Skill id.')
    const manifest = parseManifest(
      JSON.parse(await readFile(join(this.rootDir, 'manifest.json'), 'utf8')) as unknown
    )
    const entry = manifest.packages[id]
    if (!entry) throw new Error('This Skill is not available in the bundled package set.')
    const zip = await readFile(join(this.rootDir, entry.file))
    if (zip.byteLength !== entry.bytes) throw new Error('Bundled Skill package size changed.')
    const digest = createHash('sha256').update(zip).digest('hex')
    if (digest !== entry.sha256) throw new Error('Bundled Skill package integrity check failed.')
    return { zip, subPath: entry.subPath }
  }
}

export { BundledSkillPackages }
