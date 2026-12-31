import {
  AgentHomeSkillCatalog,
  mergeSkillCatalog,
  readSkillProvenance,
  satisfiesSemverRange,
  type AgentHomeSkillDirectory,
  type UserSkillSource
} from '@aipoch/skills'
import type { SpecialistListItem } from '../../shared/specialist'
import { realpath } from 'node:fs/promises'
import { homedir } from 'node:os'
import type { MarketplacePackage } from '../skill-marketplace/package'
import type {
  SkillMarketplaceEntry,
  SkillMarketplaceInstallation
} from '../../shared/skill-marketplace'
import type {
  SkillMarketplaceUpdateImpact,
  SkillMarketplaceUpdatePreview
} from '../../shared/skill-marketplace'
import { canonicalProjectedSkill } from './projected-skill-identity'
import { dirname, join, resolve, sep } from 'node:path'

import type {
  CreateSkillRequest,
  DeleteSkillRequest,
  ImportSkillRequest,
  ImportSkillResult,
  ImportAgentHomeSkillsRequest,
  ImportAgentHomeSkillsResult,
  ImportSkillZipBatchRequest,
  ImportSkillZipBatchResult,
  ImportSkillZipRequest,
  GitHubTokenStatus,
  PreviewGitHubSkillRequest,
  PreviewAgentHomeSkillRequest,
  PreviewSkillZipRequest,
  ScanRepoRequest,
  ScanRepoResult,
  SetSkillEnabledRequest,
  SetSkillsEnabledRequest,
  SkillDetailView,
  SkillImportPreviewContent,
  SkillView,
  UpdateSkillRequest
} from '../../shared/settings'
import type {
  AgentHomeSkillView,
  SkillBundlePreviewResult,
  SkillSource
} from '@aipoch/skills/document'
import { DEFAULT_AGENT_FRAMEWORK_ID, type AgentFrameworkId } from '../agent-framework'
import { codeBuddyStorageDir } from '../agent-framework/codebuddy'
import { codexStorageDir, codexSubscriptionStorageDir } from '../agent-framework/codex'
import {
  createAuthenticatedGitHubFetch,
  isGitHubRateLimitResponse,
  parseGitHubRepo,
  parseGitHubSkillUrl,
  searchGitHubSkillRepositories,
  type FetchLike
} from '@aipoch/skills/sources'
import { decodeBoundedBase64, SKILL_IMPORT_LIMITS } from '@aipoch/skills/sources'
import { ClaudeCodeSkillMaterializer } from './materializer'
import { OS_SKILL_PREFIX, type SkillMaterializationOptions } from '@aipoch/skills/projection'
import { netFetch } from '../network-fetch'
import { resolveBundledSkillsRoot } from './resource-path'
import { SkillRegistry, type BundledSkill } from '@aipoch/skills'
import {
  readSkillFile,
  listSkillPackageFiles,
  skillReferencesFromPackageFiles
} from '@aipoch/skills/sources'
import { buildSkillExportArchive } from './export'
import type { SkillExportArchive } from '@aipoch/skills/sources'
import { UserSkillRepository } from './user-skill-repository'
import { SAFE_SKILL_NAME, isReservedSkillName } from '@aipoch/skills'
import { createLogger, diagnosticErrorFields, errorLogFields } from '@aipoch/diagnostics/node'
import { runtimeMetadataIfConfigured } from '../runtime-metadata'
import type { SettingsRepository } from '../settings/repository'
import type { StoredSettings } from '../settings/types'
import { encryptKey, maskKey, tryDecryptKey } from '../settings/crypto'
import {
  RegisteredSkillHelperCatalog,
  validateRegisteredSkillPackages
} from './registered-helper-catalog'
import type { RegisteredHelperScope, RegisteredSkillPackage } from '@aipoch/skills'
import { isSkillEffectivelyEnabled, trustedSkillActivationPolicy } from '@aipoch/skills/document'
import { isSomaQuarantinedSkill } from '../../shared/soma-skill-quarantine'
import { somaSkillIdAliases } from '../../shared/soma-skill-aliases'
import { BundledSkillPackages } from './bundled-skill-packages'

type SkillCatalogEntry = {
  name: string
  displayName?: string
  description: string
  path: string
  source?: 'connector'
}
type AdditionalSkillCatalogEntry = Omit<SkillCatalogEntry, 'path' | 'description'> & {
  directory: string
  description?: string
}
type AdditionalSkillCatalogEntries =
  | readonly AdditionalSkillCatalogEntry[]
  | ((
      settings: StoredSettings
    ) => readonly AdditionalSkillCatalogEntry[] | Promise<readonly AdditionalSkillCatalogEntry[]>)
const log = createLogger('skills')

const skillVersionCompatible = (versionRange: string | undefined): boolean => {
  if (!versionRange) return true
  const appVersion =
    runtimeMetadataIfConfigured()?.version ?? process.env.OPEN_SCIENCE_APPLICATION_VERSION
  return Boolean(appVersion && satisfiesSemverRange(appVersion, versionRange))
}

type SkillCatalogModuleOptions = {
  repository: SettingsRepository
  storageRoot: string
  userClaudeDir?: string
  userCodexDir?: string
  userAgentsDir?: string
  skillRegistry?: SkillRegistry
  userSkills?: UserSkillRepository
  withUserSkillRecoveryBarrier?: <T>(operation: () => Promise<T>) => Promise<T>
  githubFetch?: FetchLike
  readMarketplaceSpecialists?: () => Promise<SpecialistListItem[]>
  withMarketplaceImpactLock?: <T>(operation: () => Promise<T>) => Promise<T>
  authorizeRegisteredHelper?: (
    skillId: string,
    scope: RegisteredHelperScope | undefined
  ) => boolean | Promise<boolean>
  bundledSkillPackages?: BundledSkillPackages
}

// Composes package operations with application settings, credentials and runtime policy. SettingsService remains a compatibility
// facade for existing Electron, Web, CLI, IPC, runtime, and Specialist callers.
class SkillCatalogModule {
  private readonly skillRegistry: SkillRegistry
  private readonly userSkills: UserSkillRepository
  private readonly githubFetch: FetchLike
  private readonly registeredHelpers: RegisteredSkillHelperCatalog
  private readonly agentHomeSkills: AgentHomeSkillCatalog
  private readonly bundledSkillPackages: BundledSkillPackages
  private userSkillCatalogRead: Promise<BundledSkill[]> | undefined

  constructor(private readonly options: SkillCatalogModuleOptions) {
    this.skillRegistry = options.skillRegistry ?? new SkillRegistry(resolveBundledSkillsRoot)
    this.userSkills =
      options.userSkills ??
      new UserSkillRepository(options.storageRoot, {
        validatePromotion: async (list) => this.validatePromotedRegisteredHelpers(await list()),
        withExternalRecoveryBarrier: options.withUserSkillRecoveryBarrier
      })
    this.agentHomeSkills = new AgentHomeSkillCatalog(this.userSkills)
    this.bundledSkillPackages = options.bundledSkillPackages ?? new BundledSkillPackages()
    this.githubFetch = options.githubFetch ?? netFetch
    this.registeredHelpers = new RegisteredSkillHelperCatalog({
      storageRoot: options.storageRoot,
      packages: () => this.registeredHelperPackages(),
      trustedBuiltinPackages: async () =>
        this.registeredHelperPackagesFromCatalog(await this.skillRegistry.list()),
      authorize: async ({ skillId }, scope) => {
        if (options.authorizeRegisteredHelper) {
          return options.authorizeRegisteredHelper(skillId, scope)
        }
        const isSpecialistScope = scope?.allowedSkillIds !== undefined
        if (isSpecialistScope) {
          return Boolean(scope?.allowedSkillIds?.includes(skillId))
        }
        const disabled = new Set(
          (await this.options.repository.getSettings()).disabledSkillIds ?? []
        )
        const skill = (await this.catalog()).find((entry) => entry.id === skillId)
        // A trusted Specialist scope may force-load a globally disabled Skill. Main Agent requests
        // have no allowedSkillIds and continue to honor global enablement.
        return skill ? isSkillEffectivelyEnabled(skill, disabled) : false
      }
    })
  }

  registeredHelperCatalog(): Pick<
    RegisteredSkillHelperCatalog,
    'resolve' | 'protectedDirectories' | 'refresh'
  > {
    return this.registeredHelpers
  }

  private async refreshRegisteredHelpers(): Promise<void> {
    await this.registeredHelpers.refresh()
  }

  private async registeredHelperPackages(): Promise<readonly RegisteredSkillPackage[]> {
    return this.registeredHelperPackagesFromCatalog(await this.catalog())
  }

  private async registeredHelperPackagesFromCatalog(
    skills: readonly BundledSkill[]
  ): Promise<readonly RegisteredSkillPackage[]> {
    const installed = skills
      .filter((skill) => skill.helpers?.length)
      .map((skill) => ({
        skillId: skill.id,
        origin: skill.source === 'featured' ? ('builtin' as const) : skill.source,
        packageRoot: skill.sourceDir,
        helpers: [...(skill.helpers ?? [])]
      }))
    return installed
  }

  private async validatePromotedRegisteredHelpers(user: readonly BundledSkill[]): Promise<void> {
    const featured = await this.skillRegistry.list()
    await validateRegisteredSkillPackages(
      await this.registeredHelperPackagesFromCatalog(mergeSkillCatalog(featured, user)),
      this.options.storageRoot
    )
  }

  private async authenticatedGitHubFetch(): Promise<FetchLike> {
    const settings = await this.options.repository.getSettings()
    return createAuthenticatedGitHubFetch(this.githubFetch, tryDecryptKey(settings.githubTokenRef))
  }

  async getGitHubTokenStatus(): Promise<GitHubTokenStatus> {
    const settings = await this.options.repository.getSettings()
    const configured = Boolean(settings.githubTokenRef && tryDecryptKey(settings.githubTokenRef))
    return {
      configured,
      ...(configured && settings.githubTokenMask ? { mask: settings.githubTokenMask } : {})
    }
  }

  async saveGitHubToken(token: string): Promise<GitHubTokenStatus> {
    const trimmed = token.trim()
    const response = await createAuthenticatedGitHubFetch(
      this.githubFetch,
      trimmed,
      {}
    )('https://api.github.com/rate_limit', {
      headers: { 'User-Agent': 'open-science', Accept: 'application/vnd.github+json' }
    })

    if (!response.ok) {
      if (response.status === 401) {
        throw new Error('GitHub rejected this token. Check that it is valid and try again.')
      }
      if (isGitHubRateLimitResponse(response)) {
        throw new Error('GitHub token verification was rate-limited. Wait a moment and try again.')
      }
      if (response.status === 403) {
        throw new Error(
          'GitHub forbids this token from accessing the API. Check its permissions and organization access, then try again.'
        )
      }
      throw new Error(`GitHub token verification failed (${response.status}). Try again.`)
    }

    await this.options.repository.setGitHubToken(encryptKey(trimmed), maskKey(trimmed))
    return this.getGitHubTokenStatus()
  }

  async removeGitHubToken(): Promise<GitHubTokenStatus> {
    await this.options.repository.setGitHubToken(undefined, undefined)
    return { configured: false }
  }

  private async catalog(): Promise<BundledSkill[]> {
    const [featured, user] = await Promise.all([this.skillRegistry.list(), this.listUserSkills()])
    return mergeSkillCatalog(featured, user).filter((skill) => !isSomaQuarantinedSkill(skill.id))
  }

  private async bundledSkillNames(): Promise<string[]> {
    return (await this.skillRegistry.list()).map((skill) => skill.name)
  }

  private async managedCatalog(): Promise<BundledSkill[]> {
    return (await this.catalog()).filter((skill) => skill.exposure !== 'internal')
  }

  // Runtime lookups must use the same identity rules as admission. Exact installed ids win; only
  // then do source-prefix, case, and retired-rename aliases fill in. This keeps an id accepted by
  // the Task API resolvable when the ACP turn later asks for its name, path, or force-load state.
  private async managedCatalogByAlias(): Promise<Map<string, BundledSkill>> {
    const skills = await this.managedCatalog()
    const normalize = (value: string): string => value.trim().toLocaleLowerCase('en-US')
    const byAlias = new Map<string, BundledSkill>()
    for (const skill of skills) byAlias.set(normalize(skill.id), skill)
    for (const skill of skills) {
      for (const alias of somaSkillIdAliases(skill.id)) {
        for (const spelling of [
          alias,
          alias.startsWith('imported-') ? alias : `imported-${alias}`
        ]) {
          const key = normalize(spelling)
          if (!byAlias.has(key)) byAlias.set(key, skill)
        }
      }
    }
    return byAlias
  }

  private async settingsCatalog(): Promise<
    Array<{ skill: BundledSkill; available: boolean; catalogEntryKey: string }>
  > {
    const [featured, user] = await Promise.all([this.skillRegistry.list(), this.listUserSkills()])
    const available = new Set(mergeSkillCatalog(featured, user))
    return [...featured, ...user].flatMap((skill, index) =>
      skill.exposure === 'internal' || isSomaQuarantinedSkill(skill.id)
        ? []
        : [
            {
              skill,
              available: available.has(skill),
              catalogEntryKey: `${skill.source}:${skill.id}:${index}`
            }
          ]
    )
  }

  // Main-process adapter for host.skills. This intentionally includes internal bundled Skills so
  // /Customize can load skill-creator, while user-facing projections below use managedCatalog().
  async listHostSkills(): Promise<BundledSkill[]> {
    return this.catalog()
  }

  // Main-process observer adapter. Keeping this read on the existing repository owner avoids a
  // second production transaction facade while excluding immutable bundled packages from each
  // writable-directory reconciliation.
  async listUserSkills(): Promise<BundledSkill[]> {
    // A scan started outside the owner can be queued behind a mutation. Reads inside that
    // mutation must bypass the shared Promise so a guard cannot wait on its own lock.
    if (this.userSkills.isMutationOwnerContext?.()) return this.userSkills.list()
    if (this.userSkillCatalogRead) return this.userSkillCatalogRead
    const read = this.userSkills.list().finally(() => {
      if (this.userSkillCatalogRead === read) this.userSkillCatalogRead = undefined
    })
    this.userSkillCatalogRead = read
    return read
  }

  async withHostSkillRead<T>(
    id: string,
    read: (skill: BundledSkill) => Promise<T>
  ): Promise<T | undefined> {
    const selected = (await this.catalog()).find((skill) => skill.id === id)
    if (!selected) return undefined
    return selected.source === 'featured'
      ? read(selected)
      : this.userSkills.withSkillReadLock(id, read)
  }

  async publishHostSkill(name: string, sourcePath: string, overwrite: boolean): Promise<string> {
    const id = await this.userSkills.publishPersonalDirectory(
      name,
      sourcePath,
      overwrite,
      await this.bundledSkillNames()
    )
    await this.refreshRegisteredHelpers()
    return id
  }

  async listSkills(): Promise<SkillView[]> {
    const [entries, settings] = await Promise.all([
      this.settingsCatalog(),
      this.options.repository.getSettings()
    ])
    const disabled = new Set(settings.disabledSkillIds ?? [])
    return entries.map(({ skill, available, catalogEntryKey }) => {
      const versionCompatible = skillVersionCompatible(skill.versionRange)
      return {
        ...this.toSkillView(skill, disabled),
        available: available && versionCompatible,
        catalogEntryKey,
        ...(skill.source === 'imported' || skill.source === 'personal'
          ? { directoryName: skill.name }
          : {}),
        ...(available && versionCompatible
          ? {}
          : {
              availability: available
                ? ('incompatible-version' as const)
                : ('identity-conflict' as const)
            })
      }
    })
  }

  async listSpecialistSkillCatalog(options: { bundledOnly?: boolean } = {}): Promise<
    Array<{
      id: string
      frameworkName: string
      displayName: string
      source: SkillSource
      mainEnabled: boolean
      available: boolean
      compatibility?: string
      versionRange?: string
    }>
  > {
    const [skills, settings] = await Promise.all([
      options.bundledOnly
        ? this.skillRegistry
            .list()
            .then((entries) =>
              entries.filter(
                (skill) => skill.exposure !== 'internal' && !isSomaQuarantinedSkill(skill.id)
              )
            )
        : this.managedCatalog(),
      this.options.repository.getSettings()
    ])
    const disabled = new Set(settings.disabledSkillIds ?? [])
    return skills.map((skill) => ({
      id: skill.id,
      frameworkName: skill.name,
      displayName: skill.displayName,
      source: skill.source,
      mainEnabled: isSkillEffectivelyEnabled(skill, disabled),
      available: skillVersionCompatible(skill.versionRange),
      ...(skill.compatibility ? { compatibility: skill.compatibility } : {}),
      ...(skill.versionRange ? { versionRange: skill.versionRange } : {})
    }))
  }

  async skillsNeedingForceLoad(ids: string[]): Promise<string[]> {
    const [settings, byAlias] = await Promise.all([
      this.options.repository.getSettings(),
      this.managedCatalogByAlias()
    ])
    const normalize = (value: string): string => value.trim().toLocaleLowerCase('en-US')
    const disabled = new Set((settings.disabledSkillIds ?? []).flatMap((id) => [id, normalize(id)]))
    const forced: string[] = []
    for (const id of ids) {
      const skill = byAlias.get(normalize(id))
      if (!skill) continue
      const spellings = new Set(
        [skill.id, ...somaSkillIdAliases(skill.id), ...somaSkillIdAliases(id)].flatMap(
          (spelling) => [spelling, normalize(spelling)]
        )
      )
      if (![...spellings].some((spelling) => disabled.has(spelling))) continue
      if (isSkillEffectivelyEnabled(skill, spellings)) continue
      if (!forced.includes(skill.id)) forced.push(skill.id)
    }
    return forced
  }

  async skillNudgeNamesForIds(ids: string[]): Promise<string[]> {
    const byAlias = await this.managedCatalogByAlias()
    return ids
      .map((id) => byAlias.get(id.trim().toLocaleLowerCase('en-US'))?.name)
      .filter((name): name is string => name !== undefined)
  }

  // Explicit Skill ids must resolve to an installed entry before any provider work starts. Unknown
  // ids used to be dropped by namesForIds/descriptorsForIds, which silently changed the user's
  // request instead of reporting that the Skill no longer exists.
  async unknownSkillIds(ids: readonly string[]): Promise<string[]> {
    const byAlias = await this.managedCatalogByAlias()
    return [...new Set(ids.map((id) => id.trim()).filter(Boolean))].filter(
      (id) => !id.startsWith('mcp-') && !byAlias.has(id.toLocaleLowerCase('en-US'))
    )
  }

  async codexSkillDescriptorsForIds(
    ids: string[],
    codexHome: string | undefined
  ): Promise<Array<{ name: string; path: string }>> {
    if (!codexHome || ids.length === 0) return []
    const skillsRoot = this.allowedCodexSkillsRoot(codexHome)
    if (!skillsRoot) return []
    const realRoot = await realpath(skillsRoot).catch(() => undefined)
    if (!realRoot) return []
    const rootWithSep = realRoot.endsWith(sep) ? realRoot : `${realRoot}${sep}`
    const byAlias = await this.managedCatalogByAlias()
    const descriptors: Array<{ name: string; path: string }> = []
    const seen = new Set<string>()
    for (const id of [...new Set(ids)]) {
      const skill = byAlias.get(id.trim().toLocaleLowerCase('en-US'))
      if (!skill || seen.has(skill.id)) continue
      seen.add(skill.id)
      const filePath = join(skillsRoot, `${OS_SKILL_PREFIX}${skill.id}`, 'SKILL.md')
      const realFile = await realpath(filePath).catch(() => undefined)
      if (!realFile || !realFile.startsWith(rootWithSep)) continue
      descriptors.push({
        name: skill.name,
        path: filePath
      })
    }
    return descriptors
  }

  async codexSkillCatalog(
    codexHome: string | undefined,
    additionalEntries: AdditionalSkillCatalogEntries = []
  ): Promise<SkillCatalogEntry[]> {
    if (!codexHome) return []
    const skillsRoot = this.allowedCodexSkillsRoot(codexHome)
    if (!skillsRoot) return []
    return this.projectedSkillCatalog(skillsRoot, additionalEntries)
  }

  async codeBuddySkillCatalog(
    runtimeRoot: string | undefined,
    additionalEntries: AdditionalSkillCatalogEntries = []
  ): Promise<SkillCatalogEntry[]> {
    if (
      !runtimeRoot ||
      resolve(runtimeRoot) !==
        resolve(join(codeBuddyStorageDir(this.options.storageRoot), 'skill-runtime'))
    ) {
      return []
    }
    return this.projectedSkillCatalog(join(runtimeRoot, '.claude', 'skills'), additionalEntries)
  }

  async delegatedSkillCatalog(
    skillsRoot: string,
    forcedSkillIds: ReadonlySet<string>,
    additionalEntries: AdditionalSkillCatalogEntries = []
  ): Promise<SkillCatalogEntry[]> {
    return this.projectedSkillCatalog(skillsRoot, additionalEntries, forcedSkillIds)
  }

  private async projectedSkillCatalog(
    skillsRoot: string,
    additionalEntries: AdditionalSkillCatalogEntries,
    delegatedSkillIds?: ReadonlySet<string>
  ): Promise<SkillCatalogEntry[]> {
    const realRoot = await realpath(skillsRoot).catch(() => undefined)
    if (!realRoot) return []
    const rootWithSep = realRoot.endsWith(sep) ? realRoot : `${realRoot}${sep}`
    const [skills, settings] = await Promise.all([
      this.catalog(),
      this.options.repository.getSettings()
    ])
    const extensions =
      typeof additionalEntries === 'function'
        ? await additionalEntries(settings)
        : additionalEntries
    const disabled = new Set(
      (settings.disabledSkillIds ?? []).filter((id) => !delegatedSkillIds?.has(id))
    )
    const enabled: AdditionalSkillCatalogEntry[] = [
      ...skills
        .filter((skill) => isSkillEffectivelyEnabled(skill, disabled))
        .map((skill) => ({
          directory: delegatedSkillIds ? skill.name : `${OS_SKILL_PREFIX}${skill.id}`,
          name: skill.name,
          ...(skill.displayName?.trim() ? { displayName: skill.displayName.trim() } : {}),
          description: skill.description
        })),
      ...extensions
    ]
    const nameCounts = new Map<string, number>()
    for (const item of enabled) nameCounts.set(item.name, (nameCounts.get(item.name) ?? 0) + 1)
    const result: SkillCatalogEntry[] = []
    for (const item of enabled) {
      if (nameCounts.get(item.name) !== 1) continue
      const filePath = join(skillsRoot, item.directory, 'SKILL.md')
      const realFile = await realpath(filePath).catch(() => undefined)
      if (!realFile || !realFile.startsWith(rootWithSep)) continue
      let description = item.description?.trim()
      if (!description) {
        const parsed = await readSkillFile(dirname(realFile)).catch(() => undefined)
        if (
          !parsed ||
          parsed.fields.name !== item.name ||
          (item.source !== undefined && parsed.fields.source !== item.source)
        ) {
          continue
        }
        description = parsed.fields.description?.trim()
      }
      if (!description) continue
      result.push({
        name: item.name,
        description,
        path: filePath,
        ...(item.displayName ? { displayName: item.displayName } : {}),
        ...(item.source ? { source: item.source } : {})
      })
    }
    return result.sort((a, b) => a.name.localeCompare(b.name))
  }

  async getSkillDetail(id: string): Promise<SkillDetailView> {
    const [skills, settings] = await Promise.all([
      this.managedCatalog(),
      this.options.repository.getSettings()
    ])
    const skill = skills.find((entry) => entry.id === id)
    if (!skill) throw new Error(`Unknown skill: ${id}`)

    const disabled = new Set(settings.disabledSkillIds ?? [])
    const readDetail = async (lockedSkill: BundledSkill): Promise<SkillDetailView> => {
      const [packageFiles, { fields, body }, provenance] = await Promise.all([
        listSkillPackageFiles(lockedSkill.sourceDir),
        readSkillFile(lockedSkill.sourceDir),
        readSkillProvenance(lockedSkill.sourceDir)
      ])
      const { provenanceLicense, ...verification } = provenance
      const license = fields.license ?? provenanceLicense
      return {
        ...this.toSkillView(lockedSkill, disabled),
        license,
        ...(!fields.license && provenanceLicense ? { licenseFromProvenance: true } : {}),
        verification: {
          provenance: verification.provenanceStatus,
          level: verification.verificationLevel,
          workflowPassed: verification.workflowPassed,
          ...(verification.runtimeClass ? { runtimeClass: verification.runtimeClass } : {}),
          ...(verification.upstreamRepoUrl ? { upstreamRepoUrl: verification.upstreamRepoUrl } : {})
        },
        etag: JSON.stringify(lockedSkill.compatibility),
        body,
        metadata: Object.fromEntries(
          Object.entries(fields).filter(([key]) => key !== 'name' && key !== 'description')
        ),
        references: skillReferencesFromPackageFiles(packageFiles),
        packageFiles
      }
    }

    if (skill.source === 'featured') return readDetail(skill)
    const detail = await this.userSkills.withSkillReadLock(id, readDetail)
    if (!detail) throw new Error(`Unknown skill: ${id}`)
    return detail
  }

  async buildSkillExport(
    id: string,
    source?: UserSkillSource,
    directoryName?: string
  ): Promise<SkillExportArchive> {
    if (isSomaQuarantinedSkill(id)) {
      throw new Error('This Skill has been withdrawn and cannot be exported.')
    }
    const targetedUserSkill = source !== undefined && directoryName !== undefined
    if (!targetedUserSkill && (await this.skillRegistry.list()).some((entry) => entry.id === id)) {
      throw new Error('Built-in Skills cannot be exported.')
    }
    const build = (skill: BundledSkill): Promise<SkillExportArchive> =>
      buildSkillExportArchive(skill, this.options.storageRoot)
    const archive = targetedUserSkill
      ? await this.userSkills.withResolvedSkillReadLock(id, source, directoryName, build)
      : await this.userSkills.withSkillReadLock(id, build)
    if (!archive) throw new Error(`Unknown skill: ${id}`)
    return archive
  }

  async setSkillEnabled(request: SetSkillEnabledRequest): Promise<SkillView[]> {
    if (request.enabled && isSomaQuarantinedSkill(request.id)) {
      throw new Error('This Skill has been withdrawn and cannot be enabled.')
    }
    await this.options.repository.setSkillEnabled(request.id, request.enabled)
    return this.listSkills()
  }

  async setSkillsEnabled(request: SetSkillsEnabledRequest): Promise<SkillView[]> {
    const ids = [...new Set(request.ids)]
    const withdrawnId = ids.find((id) => isSomaQuarantinedSkill(id))
    if (request.enabled && withdrawnId) {
      throw new Error(`This Skill has been withdrawn and cannot be enabled: ${withdrawnId}`)
    }
    const catalog = await this.managedCatalog()
    if (!request.enabled) {
      const required = catalog.find(
        (skill) =>
          ids.includes(skill.id) &&
          trustedSkillActivationPolicy(skill.source, skill.activationPolicy) === 'always-on'
      )
      if (required) {
        throw new Error(`Application-required Skill cannot be disabled: ${required.id}`)
      }
    }
    const selectableIds = new Set(
      catalog
        .filter((skill) => skill.source === 'imported' || skill.source === 'personal')
        .map((skill) => skill.id)
    )
    const unsupported = ids.find((id) => !selectableIds.has(id))
    if (unsupported) throw new Error(`Skill cannot be managed in bulk: ${unsupported}`)

    await this.options.repository.setSkillsEnabled(ids, request.enabled)
    return this.listSkills()
  }

  async createSkill(request: CreateSkillRequest): Promise<SkillView[]> {
    await this.userSkills.createPersonal(request, await this.bundledSkillNames())
    await this.refreshRegisteredHelpers()
    return this.listSkills()
  }

  async updateSkill(request: UpdateSkillRequest): Promise<SkillView[]> {
    if ('name' in request) throw new Error('Skill name is immutable.')
    if (request.etag !== undefined && (typeof request.etag !== 'string' || !request.etag)) {
      throw new Error('Invalid Skill etag.')
    }
    const skill = (await this.managedCatalog()).find((entry) => entry.id === request.id)
    if (!skill || skill.source !== 'personal') {
      throw new Error(`Not a personal skill id: ${request.id}`)
    }
    await this.userSkills.updatePersonal(
      request.id,
      {
        name: skill.name,
        description: request.description,
        body: request.body,
        metadata: request.metadata,
        references: request.references
      },
      request.etag
    )
    await this.refreshRegisteredHelpers()
    return this.listSkills()
  }

  async deleteSkill(
    request: DeleteSkillRequest,
    guard?: (request: DeleteSkillRequest) => Promise<void>
  ): Promise<SkillView[]> {
    if (
      !request.source &&
      (await this.skillRegistry.list()).some((skill) => skill.id === request.id)
    ) {
      throw new Error('Built-in Skills cannot be deleted.')
    }
    await this.userSkills.delete(
      request.id,
      request.source,
      request.directoryName,
      guard ? () => guard(request) : undefined
    )
    await this.refreshRegisteredHelpers()
    const skills = await this.listSkills()
    if (!skills.some((skill) => skill.id === request.id)) {
      await this.options.repository.setSkillEnabled(request.id, true)
    }
    return skills
  }

  async importSkill(request: ImportSkillRequest, signal?: AbortSignal): Promise<ImportSkillResult> {
    const outcome = await this.userSkills.importFromGitHub(
      request.url,
      await this.authenticatedGitHubFetch(),
      await this.bundledSkillNames(),
      { signal }
    )
    await this.refreshRegisteredHelpers()
    return { ...outcome, skills: await this.listSkills() }
  }

  async marketplaceInstallation(
    id: string,
    version: string,
    reservedNames?: string[],
    localSkills?: readonly BundledSkill[]
  ): Promise<SkillMarketplaceInstallation> {
    const installation = await this.userSkills.marketplaceInstallation(
      id,
      version,
      reservedNames ?? (await this.bundledSkillNames()),
      localSkills
    )
    return installation.kind === 'installed'
      ? { ...installation, localSkillId: installation.localSkillId ?? `imported-${id}` }
      : installation
  }

  async marketplaceInstallations(
    entries: SkillMarketplaceEntry[]
  ): Promise<Record<string, SkillMarketplaceInstallation>> {
    const localSkills = await this.userSkills.list()
    const localNames = new Set(localSkills.map((skill) => skill.name))
    const reservedNames = await this.bundledSkillNames()
    const takenNames = new Set(
      [...reservedNames, ...localSkills.map((skill) => skill.name)].map((name) =>
        name.toLowerCase()
      )
    )
    const installations: Record<string, SkillMarketplaceInstallation> = {}
    // Only local candidates need content hashing; catalog size must not multiply full disk scans.
    for (const entry of entries) {
      if (!SAFE_SKILL_NAME.test(entry.id) || isReservedSkillName(entry.id)) {
        installations[entry.id] = { kind: 'conflict', reason: 'invalid-name' }
      } else if (localNames.has(entry.id)) {
        installations[entry.id] = await this.marketplaceInstallation(
          entry.id,
          entry.version,
          reservedNames,
          localSkills
        )
      } else if (takenNames.has(entry.id)) {
        installations[entry.id] = { kind: 'conflict', reason: 'name-taken' }
      }
    }
    return installations
  }

  async installMarketplace(
    pkg: MarketplacePackage,
    expectedVersion: string | null,
    updateToken?: string
  ): Promise<Pick<ImportSkillResult, 'id' | 'status'> & { refreshFailed?: boolean }> {
    const outcome = await this.installMarketplacePackage(pkg, expectedVersion, updateToken)
    const startedAt = Date.now()
    log.info('Marketplace Skill committed; refreshing runtime helpers', {
      id: outcome.id,
      status: outcome.status
    })
    try {
      await this.refreshMarketplace()
      log.info('Marketplace Skill runtime helpers refreshed', {
        id: outcome.id,
        durationMs: Date.now() - startedAt
      })
      return outcome
    } catch (error) {
      // The transaction already committed; a reload failure must not invite another first install.
      log.warn('Registered Skill helper refresh failed after Marketplace install', {
        ...diagnosticErrorFields(error),
        ...errorLogFields(error)
      })
      return { ...outcome, refreshFailed: true }
    }
  }

  installMarketplacePackage(
    pkg: MarketplacePackage,
    expectedVersion: string | null,
    updateToken?: string
  ): ReturnType<UserSkillRepository['installMarketplace']> {
    return this.bundledSkillNames().then((reservedNames) =>
      this.userSkills.installMarketplace(
        pkg,
        expectedVersion,
        reservedNames,
        updateToken,
        (id, owners) => this.marketplaceUsageRevision(id, owners),
        this.options.withMarketplaceImpactLock
      )
    )
  }

  async restoreMarketplace(
    pkg: MarketplacePackage,
    expectedVersion: string | null,
    updateToken?: string
  ): Promise<Pick<ImportSkillResult, 'id' | 'status'> & { refreshFailed?: boolean }> {
    const outcome = await this.restoreMarketplacePackage(pkg, expectedVersion, updateToken)
    try {
      await this.refreshMarketplace()
      return outcome
    } catch (error) {
      log.warn('Registered Skill helper refresh failed after Marketplace restore', {
        ...diagnosticErrorFields(error),
        ...errorLogFields(error)
      })
      return { ...outcome, refreshFailed: true }
    }
  }

  restoreMarketplacePackage(
    pkg: MarketplacePackage,
    expectedVersion: string | null,
    updateToken?: string
  ): ReturnType<UserSkillRepository['restoreMarketplace']> {
    return this.bundledSkillNames().then((reservedNames) =>
      this.userSkills.restoreMarketplace(
        pkg,
        expectedVersion,
        reservedNames,
        updateToken,
        (id, owners) => this.marketplaceUsageRevision(id, owners),
        this.options.withMarketplaceImpactLock
      )
    )
  }

  private async marketplaceImpact(
    id: string,
    ownerIds: readonly string[] = []
  ): Promise<SkillMarketplaceUpdateImpact> {
    if (!this.options.readMarketplaceSpecialists)
      throw new Error('Specialist impact inspection is unavailable.')
    const [items, settings] = await Promise.all([
      this.options.readMarketplaceSpecialists(),
      this.options.repository.getSettings()
    ])
    const specialists = new Map(
      items.flatMap((item) =>
        item.kind === 'reviewer'
          ? []
          : item.ownedSkillIds?.includes(id) ||
              (item.capabilityMode === 'full'
                ? !item.fullAccess.excludedSkillIds.includes(id)
                : item.selectedCapabilities.skillIds.includes(id))
            ? [[item.id, { id: item.id, name: item.displayName?.trim() || item.name }] as const]
            : []
      )
    )
    for (const ownerId of ownerIds)
      if (!specialists.has(ownerId)) specialists.set(ownerId, { id: ownerId, name: ownerId })
    return {
      mainEnabled: !(settings.disabledSkillIds ?? []).includes(id),
      specialists: [...specialists.values()].sort((a, b) => a.id.localeCompare(b.id))
    }
  }

  private async marketplaceUsageRevision(id: string, ownerIds: readonly string[]): Promise<string> {
    return JSON.stringify(await this.marketplaceImpact(id, ownerIds))
  }

  async previewMarketplaceUpdate(pkg: MarketplacePackage): Promise<SkillMarketplaceUpdatePreview> {
    const reservedNames = await this.bundledSkillNames()
    let impact: SkillMarketplaceUpdateImpact | undefined
    const preview = await this.userSkills.previewMarketplaceUpdate(
      pkg,
      reservedNames,
      async (id, ownerIds) => {
        impact = await this.marketplaceImpact(id, ownerIds)
        return JSON.stringify(impact)
      }
    )
    if (!impact) throw new Error('Skill update impact was not inspected.')
    return { ...preview, ...impact }
  }

  async refreshMarketplace(): Promise<void> {
    await this.refreshRegisteredHelpers()
  }

  async importSkillZip(request: ImportSkillZipRequest): Promise<ImportSkillResult> {
    const zip = decodeBoundedBase64(request.dataBase64, SKILL_IMPORT_LIMITS.maxBundleBytes)
    const outcome = await this.userSkills.importFromZip(zip, {
      subPath: request.subPath,
      replaceId: request.replaceId,
      reservedNames: await this.bundledSkillNames()
    })
    await this.refreshRegisteredHelpers()
    return { ...outcome, skills: await this.listSkills() }
  }

  async installBundledSkill(id: string): Promise<ImportSkillResult> {
    const bundled = await this.bundledSkillPackages.read(id)
    const outcome = await this.userSkills.importFromZip(bundled.zip, {
      subPath: bundled.subPath
    })
    await this.refreshRegisteredHelpers()
    return { ...outcome, skills: await this.listSkills() }
  }

  async importSkillZipBatch(
    request: ImportSkillZipBatchRequest
  ): Promise<ImportSkillZipBatchResult> {
    const zip = decodeBoundedBase64(request.dataBase64, SKILL_IMPORT_LIMITS.maxBundleBytes)
    const outcomes = await this.importSkillArchiveBatch(zip, request.items)
    return {
      results: outcomes.map((entry) =>
        entry.outcome
          ? { subPath: entry.subPath, ...entry.outcome }
          : { subPath: entry.subPath, error: entry.error ?? 'Import failed.' }
      ),
      skills: await this.listSkills()
    }
  }

  async previewSkillZip(request: PreviewSkillZipRequest): Promise<SkillBundlePreviewResult> {
    return this.previewSkillArchive(
      decodeBoundedBase64(request.dataBase64, SKILL_IMPORT_LIMITS.maxBundleBytes)
    )
  }

  async previewSkillArchive(zip: Buffer): Promise<SkillBundlePreviewResult> {
    return this.userSkills.previewZip(zip)
  }

  async importSkillArchiveBatch(
    zip: Buffer,
    items: ImportSkillZipBatchRequest['items']
  ): ReturnType<UserSkillRepository['importFromZipBatch']> {
    const outcomes = await this.userSkills.importFromZipBatch(
      zip,
      items,
      await this.bundledSkillNames()
    )
    await this.refreshRegisteredHelpers()
    return outcomes
  }

  async previewGitHubSkill(
    request: PreviewGitHubSkillRequest,
    signal?: AbortSignal
  ): Promise<SkillImportPreviewContent> {
    const location = parseGitHubSkillUrl(request.url)
    if (!location) throw new Error('Not a recognizable GitHub URL.')
    const preview = await this.userSkills.previewGitHubSkill(
      request.url,
      await this.authenticatedGitHubFetch(),
      { signal }
    )
    const suffix = location.path ? `/${location.path}` : ''
    const revision = location.ref ? `@${location.ref}` : ''
    return {
      ...preview,
      sourceLabel: `github.com/${location.owner}/${location.repo}${revision}${suffix}`
    }
  }

  async scanRepoSkills(request: ScanRepoRequest, signal?: AbortSignal): Promise<ScanRepoResult> {
    if (parseGitHubRepo(request.repo)) {
      return {
        skills: await this.userSkills.scanRepo(
          request.repo,
          await this.authenticatedGitHubFetch(),
          { signal }
        )
      }
    }
    return {
      skills: [],
      repositories: await searchGitHubSkillRepositories(
        request.repo,
        await this.authenticatedGitHubFetch(),
        { signal }
      )
    }
  }

  async listAgentHomeSkills(): Promise<AgentHomeSkillView[]> {
    const settings = await this.options.repository.getSettings()
    return this.agentHomeSkills.list(
      this.agentHomeDirs(settings.agentFrameworkId ?? DEFAULT_AGENT_FRAMEWORK_ID)
    )
  }

  async migrateAgentHomeSkillIdentities(): Promise<void> {
    // Preserve startup's best-effort behavior if the bundled catalog cannot be read.
    try {
      await this.agentHomeSkills.migrateIdentities(
        this.allAgentHomeDirs(),
        await this.bundledSkillNames()
      )
    } catch (error) {
      log.warn('Agent Home Skill identity migration scan failed', diagnosticErrorFields(error))
    }
  }

  async previewAgentHomeSkill(
    request: PreviewAgentHomeSkillRequest
  ): Promise<SkillImportPreviewContent> {
    const settings = await this.options.repository.getSettings()
    return this.agentHomeSkills.previewAgentHomeSkill(
      this.agentHomeDirs(settings.agentFrameworkId ?? DEFAULT_AGENT_FRAMEWORK_ID),
      request
    )
  }

  async importAgentHomeSkills(
    request: ImportAgentHomeSkillsRequest
  ): Promise<ImportAgentHomeSkillsResult> {
    const settings = await this.options.repository.getSettings()
    const results = await this.agentHomeSkills.importAgentHomeSkills(
      this.agentHomeDirs(settings.agentFrameworkId ?? DEFAULT_AGENT_FRAMEWORK_ID),
      request?.skills,
      await this.bundledSkillNames()
    )
    await this.refreshRegisteredHelpers()
    return { results, skills: await this.listSkills() }
  }

  private agentHomeDirs(framework: AgentFrameworkId): AgentHomeSkillDirectory[] {
    const sources = this.allAgentHomeDirs()
    if (framework === 'claude-code') {
      return sources.filter(({ source }) => source === 'agents' || source === 'claude')
    }
    if (framework === 'codex') {
      return sources.filter(({ source }) => source === 'agents' || source === 'codex')
    }
    return sources.filter(({ source }) => source === 'agents')
  }

  private allAgentHomeDirs(): AgentHomeSkillDirectory[] {
    return [
      {
        source: 'agents',
        displayRoot: '~/.agents/skills',
        dir: join(this.options.userAgentsDir ?? join(homedir(), '.agents'), 'skills')
      },
      {
        source: 'claude',
        displayRoot: '~/.claude/skills',
        dir: join(this.options.userClaudeDir ?? join(homedir(), '.claude'), 'skills')
      },
      {
        source: 'codex',
        displayRoot: '~/.codex/skills',
        dir: join(this.options.userCodexDir ?? join(homedir(), '.codex'), 'skills')
      }
    ]
  }

  async materializeSkills(
    configRoot: string,
    disabledIds: readonly string[],
    forcedIds: ReadonlySet<string> = new Set(),
    options: SkillMaterializationOptions = {}
  ): Promise<void> {
    const disabled = new Set(disabledIds.filter((id) => !forcedIds.has(id)))
    const skills = (await this.catalog()).filter((skill) =>
      isSkillEffectivelyEnabled(skill, disabled)
    )
    await new ClaudeCodeSkillMaterializer().sync(
      configRoot,
      // Project the current public identity. Installed copies can still carry a retired id after a
      // rename; rewriting it here keeps directory names, frontmatter names, and the agent-facing
      // catalog free of legacy brands without touching the installed package itself.
      skills.map(canonicalProjectedSkill),
      options
    )
  }

  private allowedCodexSkillsRoot(codexHome: string): string | undefined {
    const requested = resolve(codexHome)
    const allowed = new Set([
      resolve(codexStorageDir(this.options.storageRoot)),
      resolve(codexSubscriptionStorageDir(this.options.storageRoot))
    ])
    return allowed.has(requested) ? join(requested, 'skills') : undefined
  }

  private toSkillView(skill: BundledSkill, disabled: Set<string>): SkillView {
    return {
      id: skill.id,
      name: skill.name,
      displayName: skill.displayName,
      description: skill.description,
      source: skill.source,
      updatedAt: skill.updatedAt,
      enabled: isSkillEffectivelyEnabled(skill, disabled),
      activationPolicy: trustedSkillActivationPolicy(skill.source, skill.activationPolicy),
      available: skillVersionCompatible(skill.versionRange),
      ...(skill.versionRange ? { versionRange: skill.versionRange } : {}),
      author: skill.author,
      license: skill.license,
      ...(skill.licenseFromProvenance ? { licenseFromProvenance: true } : {}),
      thirdParty: skill.thirdParty,
      ...(skill.provenanceStatus
        ? {
            verification: {
              provenance: skill.provenanceStatus,
              level: skill.verificationLevel ?? ('unverified' as const),
              workflowPassed: skill.workflowPassed === true,
              ...(skill.runtimeClass ? { runtimeClass: skill.runtimeClass } : {}),
              ...(skill.upstreamRepoUrl ? { upstreamRepoUrl: skill.upstreamRepoUrl } : {})
            }
          }
        : {})
    }
  }
}

export { SkillCatalogModule }
export type { AdditionalSkillCatalogEntry, SkillCatalogEntry, SkillCatalogModuleOptions }
