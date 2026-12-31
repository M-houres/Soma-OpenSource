import { createHash } from 'node:crypto'
import { access, readFile } from 'node:fs/promises'
import { join } from 'node:path'

import type { SkillActivationPolicy, SkillSource } from './types'
import { createLogger } from './diagnostics'
import { parseFrontmatter } from './frontmatter'
import { skillPackageCompatibility } from './skill-package-compatibility'
import { readSkillHelperDescriptors, type SkillHelperDescriptor } from './registered-helper-catalog'
import { trustedSkillActivationPolicy } from './activation-policy'
import {
  isSkillVerificationLevel,
  isSkillRepositoryUrl,
  readSkillProvenance,
  type SkillProvenanceStatus,
  type SkillVerificationLevel
} from './skill-provenance'

const log = createLogger('skills')

const METADATA_INDEX_FILE = 'metadata-index.json'
const FALLBACK_SCAN_CONCURRENCY = 12

// One bundled skill resolved from manifest + its SKILL.md. `sourceDir` is the absolute directory the
// materializer copies from; author/license/thirdParty/category/requirements come from the SKILL.md
// frontmatter (may be absent). `category`/`requirements` let the materializer flag skills whose model
// tooling needs a compute backend this app does not provide.
export type BundledSkill = {
  id: string
  // Stable invocation name from SKILL.md. Presentation must use displayName instead.
  name: string
  displayName: string
  description: string
  source: SkillSource
  updatedAt: string
  sourceDir: string
  compatibility?: string
  versionRange?: string
  author?: string
  license?: string
  thirdParty?: string
  category?: string
  requirements?: string
  // Internal bundled Skills are materialized for the agent runtime but omitted from every Settings
  // and Specialist picker surface. The source remains `featured`; exposure is a presentation rule,
  // not a fourth persisted Skill source.
  exposure?: 'catalog' | 'internal'
  activationPolicy?: SkillActivationPolicy
  // Host-private executable descriptor metadata. Renderer projections deliberately omit this field.
  helpers?: readonly SkillHelperDescriptor[]
  // Import/provenance evidence shipped beside the Skill. These fields describe verification that
  // actually exists on disk; they are never inferred from availability or enablement.
  provenanceStatus?: SkillProvenanceStatus
  verificationLevel?: SkillVerificationLevel
  workflowPassed?: boolean
  runtimeClass?: string
  licenseFromProvenance?: boolean
  upstreamRepoUrl?: string
}

export type { SkillProvenanceStatus, SkillVerificationLevel }

type ManifestEntry = {
  id: string
  name: string
  description?: string
  source: SkillSource
  updatedAt: string
  exposure?: 'catalog' | 'internal'
  activationPolicy?: SkillActivationPolicy
}

type SkillRegistryOptions = Readonly<{
  // Generators must inspect the source tree, never the index they are about to replace.
  useMetadataIndex?: boolean
}>

type MetadataIndex = {
  schemaVersion?: unknown
  source?: { manifestSha256?: unknown; skillCount?: unknown }
  skills?: unknown
}

const SAFE_ID = /^[a-z0-9-]+$/

// Reads and validates the manifest, dropping malformed entries.
const readManifest = async (
  rootDir: string
): Promise<{ entries: ManifestEntry[]; sha256?: string }> => {
  try {
    const raw = await readFile(join(rootDir, 'manifest.json'), 'utf8')
    const parsed = JSON.parse(raw) as unknown

    if (
      typeof parsed !== 'object' ||
      parsed === null ||
      !Array.isArray((parsed as { skills?: unknown }).skills)
    ) {
      return { entries: [] }
    }

    const entries = (parsed as { skills: unknown[] }).skills.filter(
      (entry): entry is ManifestEntry => {
        const record = entry as Record<string, unknown>
        return (
          typeof record?.id === 'string' &&
          SAFE_ID.test(record.id) &&
          typeof record?.name === 'string' &&
          (record?.description === undefined || typeof record?.description === 'string') &&
          record?.source === 'featured' &&
          (record?.exposure === undefined ||
            record?.exposure === 'catalog' ||
            record?.exposure === 'internal') &&
          (record?.activationPolicy === undefined ||
            record?.activationPolicy === 'user-controlled' ||
            record?.activationPolicy === 'always-on') &&
          typeof record?.updatedAt === 'string'
        )
      }
    )
    return { entries, sha256: createHash('sha256').update(raw).digest('hex') }
  } catch {
    return { entries: [] }
  }
}

const isOptionalString = (value: unknown): boolean =>
  value === undefined || typeof value === 'string'

const isIndexedSkill = (value: unknown): value is Omit<BundledSkill, 'sourceDir'> => {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false
  const record = value as Record<string, unknown>
  return (
    typeof record.id === 'string' &&
    SAFE_ID.test(record.id) &&
    typeof record.name === 'string' &&
    typeof record.displayName === 'string' &&
    typeof record.description === 'string' &&
    record.source === 'featured' &&
    typeof record.updatedAt === 'string' &&
    typeof record.compatibility === 'string' &&
    isOptionalString(record.versionRange) &&
    isOptionalString(record.author) &&
    isOptionalString(record.license) &&
    isOptionalString(record.thirdParty) &&
    isOptionalString(record.category) &&
    isOptionalString(record.requirements) &&
    (record.exposure === undefined ||
      record.exposure === 'catalog' ||
      record.exposure === 'internal') &&
    (record.activationPolicy === undefined ||
      record.activationPolicy === 'user-controlled' ||
      record.activationPolicy === 'always-on') &&
    (record.helpers === undefined || Array.isArray(record.helpers)) &&
    (record.provenanceStatus === undefined ||
      record.provenanceStatus === 'recorded' ||
      record.provenanceStatus === 'missing') &&
    (record.verificationLevel === undefined ||
      isSkillVerificationLevel(record.verificationLevel)) &&
    (record.workflowPassed === undefined || typeof record.workflowPassed === 'boolean') &&
    isOptionalString(record.runtimeClass) &&
    (record.licenseFromProvenance === undefined ||
      typeof record.licenseFromProvenance === 'boolean') &&
    (record.upstreamRepoUrl === undefined || isSkillRepositoryUrl(record.upstreamRepoUrl))
  )
}

const readMetadataIndex = async (
  rootDir: string,
  manifestSha256: string | undefined,
  manifestEntries: readonly ManifestEntry[]
): Promise<BundledSkill[] | undefined> => {
  if (!manifestSha256) return undefined
  try {
    const raw = await readFile(join(rootDir, METADATA_INDEX_FILE), 'utf8')
    const parsed = JSON.parse(raw) as MetadataIndex
    if (
      parsed.schemaVersion !== 1 ||
      parsed.source?.manifestSha256 !== manifestSha256 ||
      parsed.source?.skillCount !== manifestEntries.length ||
      !Array.isArray(parsed.skills) ||
      parsed.skills.length !== manifestEntries.length
    ) {
      return undefined
    }

    const expectedIds = new Set(manifestEntries.map((entry) => entry.id))
    const seen = new Set<string>()
    const skills: BundledSkill[] = []
    for (const candidate of parsed.skills) {
      if (!isIndexedSkill(candidate) || !expectedIds.has(candidate.id) || seen.has(candidate.id)) {
        return undefined
      }
      seen.add(candidate.id)
      skills.push({ ...candidate, sourceDir: join(rootDir, candidate.id) })
    }
    if (seen.size !== expectedIds.size) return undefined

    // The index describes the complete source manifest, while an installed app may intentionally
    // ship only its small always-on core and provide the remaining Skills as on-demand packages.
    // A manifest row without a local SKILL.md is not installed; it must not surface as a ghost
    // Skill that fails only when the agent tries to load it.
    const present = await mapWithConcurrency(
      skills,
      32,
      async (skill): Promise<BundledSkill | undefined> => {
        try {
          await access(join(skill.sourceDir, 'SKILL.md'))
          return skill
        } catch {
          return undefined
        }
      }
    )
    return present
      .filter((skill): skill is BundledSkill => skill !== undefined)
      .sort((a, b) => a.displayName.localeCompare(b.displayName))
  } catch (error) {
    log.warn('bundled Skill metadata index unavailable; using source scan', { error })
    return undefined
  }
}

const mapWithConcurrency = async <T, R>(
  items: readonly T[],
  concurrency: number,
  operation: (item: T) => Promise<R>
): Promise<R[]> => {
  const results = new Array<R>(items.length)
  let cursor = 0
  const workers = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (cursor < items.length) {
      const index = cursor
      cursor += 1
      results[index] = await operation(items[index]!)
    }
  })
  await Promise.all(workers)
  return results
}

// Reads bundled skills shipped with the app. Malformed/missing entries are skipped, never thrown, so a
// single bad skill can never break the panel or block an agent spawn. The bundled-skills root is
// resolved lazily on first read so constructing a registry never touches electron (safe under tests).
class SkillRegistry {
  private cachedRoot?: string
  private cachedList?: BundledSkill[]
  private inFlightRoot?: string
  private inFlightList?: Promise<BundledSkill[]>

  constructor(
    private readonly locateRoot: string | (() => string),
    private readonly options: SkillRegistryOptions = {}
  ) {}

  private get rootDir(): string {
    return typeof this.locateRoot === 'function' ? this.locateRoot() : this.locateRoot
  }

  async list(): Promise<BundledSkill[]> {
    const rootDir = this.rootDir
    if (this.cachedRoot === rootDir && this.cachedList) return [...this.cachedList]
    if (this.inFlightRoot === rootDir && this.inFlightList) {
      return [...(await this.inFlightList)]
    }

    const operation = this.loadList(rootDir)
    this.inFlightRoot = rootDir
    this.inFlightList = operation
    try {
      const skills = await operation
      this.cachedRoot = rootDir
      this.cachedList = skills
      return [...skills]
    } finally {
      if (this.inFlightList === operation) {
        this.inFlightRoot = undefined
        this.inFlightList = undefined
      }
    }
  }

  private async loadList(rootDir: string): Promise<BundledSkill[]> {
    const manifest = await readManifest(rootDir)
    if (manifest.entries.length === 0) return []

    if (this.options.useMetadataIndex !== false) {
      const indexed = await readMetadataIndex(rootDir, manifest.sha256, manifest.entries)
      if (indexed) return indexed
    }

    const scanned = await mapWithConcurrency(
      manifest.entries,
      FALLBACK_SCAN_CONCURRENCY,
      async (entry): Promise<BundledSkill | undefined> => {
        const sourceDir = join(rootDir, entry.id)
        try {
          const raw = await readFile(join(sourceDir, 'SKILL.md'), 'utf8')
          const { fields } = parseFrontmatter(raw)
          const [provenance, compatibility, helpers] = await Promise.all([
            readSkillProvenance(sourceDir),
            skillPackageCompatibility(sourceDir),
            readSkillHelperDescriptors(sourceDir)
          ])
          const { provenanceLicense, ...verification } = provenance
          const license = fields.license ?? provenanceLicense

          return {
            id: entry.id,
            name: fields.name || entry.id,
            displayName: fields.displayname || entry.name || fields.name || entry.id,
            description: entry.description ?? fields.description ?? '',
            source: entry.source,
            updatedAt: entry.updatedAt,
            sourceDir,
            compatibility,
            ...((fields.versionrange ?? fields['version-range'])
              ? { versionRange: fields.versionrange ?? fields['version-range'] }
              : {}),
            author: fields.author,
            license,
            ...(!fields.license && provenanceLicense ? { licenseFromProvenance: true } : {}),
            // The "Third-party software, content, terms, and information" row; several key spellings.
            thirdParty: fields['third-party'] ?? fields['third_party'] ?? fields.thirdparty,
            category: fields.category,
            requirements: fields.requirements,
            exposure: entry.exposure,
            activationPolicy: trustedSkillActivationPolicy(entry.source, entry.activationPolicy),
            helpers,
            ...verification
          }
        } catch (error) {
          log.warn('skipping bundled skill with unreadable SKILL.md', { id: entry.id, error })
          return undefined
        }
      }
    )

    // Featured skills always display alphabetically by presentation label; manifest order is not significant.
    return scanned
      .filter((skill): skill is BundledSkill => skill !== undefined)
      .sort((a, b) => a.displayName.localeCompare(b.displayName))
  }

  async body(id: string): Promise<string> {
    const raw = await readFile(join(this.rootDir, id, 'SKILL.md'), 'utf8')

    return parseFrontmatter(raw).body
  }
}

export { SkillRegistry }
export type { SkillRegistryOptions }
