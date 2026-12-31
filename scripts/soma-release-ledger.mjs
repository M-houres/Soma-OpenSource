// Generate a release ledger that binds a Soma build to the exact source, content, website,
// updater metadata and rollback position it claims to represent. A dirty tree, stale website,
// missing artifact or unverifiable content is a release blocker, not a warning.
import { createHash } from 'node:crypto'
import { arch as hostArch, hostname, platform as hostPlatform } from 'node:os'
import {
  closeSync,
  existsSync,
  openSync,
  readFileSync,
  readSync,
  readdirSync,
  readlinkSync,
  statSync,
  writeFileSync
} from 'node:fs'
import { basename, join, relative, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { spawnSync } from 'node:child_process'
import { load } from 'js-yaml'
import {
  BUILD_PROVENANCE_ATTESTATION_KIND,
  BUILD_PROVENANCE_SCHEMA_VERSION
} from './stage-build-provenance.mjs'

const STABLE_VERSION = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const ATTESTATION_KIND = 'soma-case-execution-attestation-v1'
const RELEASE_MANIFEST_KIND = 'soma-release-manifest'
const RELEASE_MANIFEST_SCHEMA_VERSION = 1
const WINDOWS_AUTHENTICODE_REPORT = 'windows-authenticode.json'

const sha256 = (value) => createHash('sha256').update(value).digest('hex')

export function hashFile(file, algorithm = 'sha256') {
  const fd = openSync(file, 'r')
  try {
    const hash = createHash(algorithm)
    const buffer = Buffer.alloc(1024 * 1024)
    let length
    while ((length = readSync(fd, buffer, 0, buffer.length, null)) > 0) {
      hash.update(buffer.subarray(0, length))
    }
    return hash.digest('hex')
  } finally {
    closeSync(fd)
  }
}

function walk(root, current = root, output = []) {
  for (const entry of readdirSync(current, { withFileTypes: true }).sort((left, right) =>
    left.name.localeCompare(right.name)
  )) {
    const absolute = join(current, entry.name)
    const rel = relative(root, absolute).split('\\').join('/')
    if (entry.isSymbolicLink()) {
      output.push({ kind: 'link', path: rel, target: readlinkSync(absolute) })
    } else if (entry.isDirectory()) {
      output.push({ kind: 'dir', path: rel })
      walk(root, absolute, output)
    } else if (entry.isFile()) {
      output.push({ kind: 'file', path: rel, bytes: statSync(absolute).size, absolute })
    }
  }
  return output
}

export function hashTree(root) {
  const entries = walk(root)
  const digest = createHash('sha256')
  for (const entry of entries) {
    if (entry.kind === 'dir') digest.update(`dir\0${entry.path}\n`)
    else if (entry.kind === 'link') digest.update(`link\0${entry.path}\0${entry.target}\n`)
    else digest.update(`file\0${entry.path}\0${entry.bytes}\0${hashFile(entry.absolute)}\n`)
  }
  return {
    sha256: digest.digest('hex'),
    files: entries.filter((entry) => entry.kind === 'file').length
  }
}

function git(root, args) {
  const result = spawnSync('git', ['-C', root, ...args], { encoding: 'utf8' })
  if (result.status !== 0) throw new Error(result.stderr?.trim() || `git ${args.join(' ')} failed`)
  return result.stdout.trim()
}

export function readGitState(root, { scope = null } = {}) {
  const commit = git(root, ['rev-parse', 'HEAD'])
  const tree = git(root, ['rev-parse', 'HEAD^{tree}'])
  const branch = git(root, ['rev-parse', '--abbrev-ref', 'HEAD'])
  const statusArgs = ['status', '--porcelain=v1', '--untracked-files=all']
  if (scope) statusArgs.push('--', scope)
  const status = git(root, statusArgs)
  const entries = status ? status.split(/\r?\n/).filter(Boolean) : []
  return { commit, tree, branch, dirty: entries.length > 0, dirtyEntries: entries.length, scope }
}

function readJson(file) {
  return JSON.parse(readFileSync(file, 'utf8'))
}

const NON_RUNTIME_SOURCE_PREFIXES = ['docs/', 'scripts/', 'website/', 'services/']
const TEST_ONLY_SOURCE_PATH =
  /(?:^|\/)(?:__tests__|test|tests)\/|\.(?:test|spec)\.(?:[cm]?[jt]sx?)$/u
const isNonRuntimeSourcePath = (path) =>
  path === 'AGENTS.md' ||
  NON_RUNTIME_SOURCE_PREFIXES.some((prefix) => path.startsWith(prefix)) ||
  TEST_ONLY_SOURCE_PATH.test(path)

function isScriptsOnlyPackageJsonChange(repoRoot, recordedCommit) {
  try {
    const read = (revision) => JSON.parse(git(repoRoot, ['show', `${revision}:package.json`]))
    const runtimeShape = (packageJson) => {
      const copy = { ...packageJson }
      delete copy.scripts
      return JSON.stringify(copy)
    }
    return runtimeShape(read(recordedCommit)) === runtimeShape(read('HEAD'))
  } catch {
    return false
  }
}

// A release manifest may be refreshed after the installer exists so the website can advertise the
// live version and installer URL. That refresh must stay bound to the original clean build commit:
// only guidance, tooling, operations and website files may differ, never packaged runtime code.
function reconcileSourceWithBuildProvenance(repoRoot, source, provenance) {
  const recorded = provenance?.parsed?.source
  if (!recorded || (recorded.commit === source.commit && recorded.tree === source.tree)) {
    return { source, driftPaths: [] }
  }
  if (recorded.dirty !== false) return { source, driftPaths: null }
  let changedPaths
  try {
    changedPaths = git(repoRoot, ['diff', '--name-only', `${recorded.commit}..HEAD`])
      .split(/\r?\n/u)
      .filter(Boolean)
  } catch {
    return { source, driftPaths: null }
  }
  const runtimePaths = changedPaths.filter(
    (path) =>
      !isNonRuntimeSourcePath(path) &&
      !(path === 'package.json' && isScriptsOnlyPackageJsonChange(repoRoot, recorded.commit))
  )
  if (runtimePaths.length > 0) return { source, driftPaths: runtimePaths }
  return {
    source: {
      ...source,
      commit: recorded.commit,
      tree: recorded.tree,
      dirty: false,
      dirtyEntries: 0,
      reconciledHead: source.commit,
      reconciledPaths: changedPaths
    },
    driftPaths: []
  }
}

function block(blockers, code, detail) {
  blockers.push({ code, detail })
}

export function declaredStringBody(
  repoRoot,
  relativePath,
  marker,
  code,
  blockers,
  { allowStaticallyEmptyMap = false } = {}
) {
  const file = join(repoRoot, relativePath)
  let source
  try {
    source = readFileSync(file, 'utf8')
  } catch {
    block(blockers, code, `${relativePath} is missing or unreadable`)
    return null
  }
  const start = source.indexOf(marker)
  if (start < 0) {
    block(blockers, code, `${relativePath} does not declare a readable ${marker} literal`)
    return null
  }
  const end = source.indexOf('])', start)
  if (end >= 0) return source.slice(start, end)
  if (allowStaticallyEmptyMap) {
    const statementEnd = source.indexOf('\n', start)
    const statement = source.slice(start, statementEnd < 0 ? source.length : statementEnd).trim()
    if (/=\s*new Map(?:<[^<>]*>)?\(\s*\)\s*$/.test(statement)) return ''
  }
  block(blockers, code, `${relativePath} does not declare a readable ${marker} literal`)
  return null
}

function readDiscoverableSkillIds(repoRoot, manifest, blockers) {
  const builtIn = [
    ...new Set(
      (Array.isArray(manifest?.skills) ? manifest.skills : [])
        .filter((skill) => skill?.exposure !== 'internal')
        .map((skill) =>
          String(skill?.id ?? '')
            .trim()
            .toLowerCase()
        )
        .filter(Boolean)
    )
  ]
  if (!builtIn.length) {
    block(blockers, 'SKILLS_DISCOVERABILITY_EMPTY', 'No visible built-in Skills were found')
    return null
  }

  let marketplaceSkills
  try {
    const cloud = readJson(join(repoRoot, 'resources/cloud-skills/all-skills.json'))
    marketplaceSkills = Array.isArray(cloud?.skills) ? cloud.skills : null
  } catch {
    marketplaceSkills = null
  }
  if (!marketplaceSkills) {
    block(
      blockers,
      'SKILLS_CLOUD_CATALOG_MISSING',
      'resources/cloud-skills/all-skills.json has no readable Skill array'
    )
    return null
  }

  const curation = declaredStringBody(
    repoRoot,
    'src/shared/soma-skill-curation.ts',
    'SOMA_MARKETPLACE_SKILL_EXCLUSIONS',
    'SKILLS_CURATION_MISSING',
    blockers,
    { allowStaticallyEmptyMap: true }
  )
  const quarantine = declaredStringBody(
    repoRoot,
    'src/shared/soma-skill-quarantine.ts',
    'SOMA_QUARANTINED_SKILL_IDS',
    'SKILLS_QUARANTINE_MISSING',
    blockers
  )
  if (curation === null || quarantine === null) return null

  const excluded = new Set(
    [...curation.matchAll(/\[\s*'([^']+)'\s*,\s*'/g)].map((match) => match[1].trim().toLowerCase())
  )
  const quarantined = new Set(
    [...quarantine.matchAll(/'([^']+)'/g)].map((match) => match[1].trim().toLowerCase())
  )
  const discoverable = new Set(builtIn)
  const visibleMarketplace = new Set()
  for (const skill of marketplaceSkills) {
    const id = String(skill?.id ?? '')
      .trim()
      .toLowerCase()
    if (!id || excluded.has(id) || quarantined.has(id)) continue
    visibleMarketplace.add(id)
    discoverable.add(id)
  }
  return {
    ids: [...discoverable].sort(),
    // The installer ships only the built-in Skills. Marketplace and cloud catalogs are signed,
    // independently versioned remote channels, so they are reported for visibility but are not
    // release-bound to the website's official catalog.
    releaseIds: [...builtIn].sort(),
    builtInCount: builtIn.length,
    marketplaceVisible: visibleMarketplace.size,
    marketplaceOnlyCount: [...discoverable].filter((id) => !builtIn.includes(id)).length
  }
}

const CASE_RESOURCE_KINDS = new Set(['skill', 'connector', 'specialist', 'native', 'notebook'])
const RESOURCE_VERSION =
  /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?(?:\+[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/
const SHA256 = /^[a-f0-9]{64}$/
const RUNTIME_NAMES = new Set(['node', 'python', 'r', 'powershell', 'other'])
const EXACT_VERSION = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/
const RUNTIME_TARGET = /^[a-z0-9]+(?:-[a-z0-9]+)*$/
const nonEmptyText = (value, maximum = 10_000) =>
  typeof value === 'string' && value.trim().length > 0 && value.length <= maximum

const requiredResourceIds = (caseDocument, kind) => {
  const requirements = caseDocument?.requiredResources?.[kind]
  if (!Array.isArray(requirements)) return null
  return new Set(
    requirements
      .filter((entry) => entry && typeof entry === 'object' && entry.required !== false)
      .map((entry) => entry.id)
      .filter((id) => typeof id === 'string' && id.length > 0)
  )
}

// A case may legitimately have no Soma Skill or Connector dependency. An empty resource list is
// only truthful when it is bound to the case identity, carries an explicit rationale, and pins the
// exact runtime/dependency inputs used by the scripts. Model participation is declared separately
// because deterministic scripts must not be presented as model-dependent research.
export function caseResourceLockBlockers(caseDocument, lockDocument) {
  const blockers = []
  const resources = lockDocument?.resources
  if (lockDocument?.schemaVersion !== 1 || !Array.isArray(resources)) {
    block(
      blockers,
      'CASE_RESOURCE_LOCK_INVALID',
      'resources.lock.yaml must use schemaVersion 1 with a resources array'
    )
    return { blockers, count: null }
  }

  if (
    typeof lockDocument.caseId !== 'string' ||
    lockDocument.caseId !== caseDocument?.id ||
    typeof lockDocument.caseVersion !== 'string' ||
    lockDocument.caseVersion !== caseDocument?.version
  ) {
    block(
      blockers,
      'CASE_RESOURCE_LOCK_IDENTITY',
      'resources.lock.yaml caseId/caseVersion must exactly match case.yaml'
    )
  }
  if (!nonEmptyText(lockDocument.resourceRationale, 1_000)) {
    block(
      blockers,
      'CASE_RESOURCE_LOCK_RATIONALE',
      'resources.lock.yaml must explain why the pinned resource set is sufficient'
    )
  }

  const runtimes = lockDocument.runtimes
  if (!Array.isArray(runtimes) || runtimes.length === 0 || runtimes.length > 16) {
    block(
      blockers,
      'CASE_RESOURCE_LOCK_RUNTIME',
      'resources.lock.yaml must pin between 1 and 16 exact runtimes'
    )
  } else {
    const pinnedRuntimeNames = new Set()
    for (const [index, runtime] of runtimes.entries()) {
      if (!runtime || typeof runtime !== 'object' || Array.isArray(runtime)) {
        block(blockers, 'CASE_RESOURCE_LOCK_RUNTIME', `runtimes[${index}] must be an object`)
        continue
      }
      if (!RUNTIME_NAMES.has(runtime.name)) {
        block(blockers, 'CASE_RESOURCE_LOCK_RUNTIME', `runtimes[${index}] has an unsupported name`)
      } else {
        pinnedRuntimeNames.add(runtime.name)
      }
      if (typeof runtime.version !== 'string' || !EXACT_VERSION.test(runtime.version)) {
        block(
          blockers,
          'CASE_RESOURCE_LOCK_RUNTIME',
          `runtimes[${index}] must pin an exact version`
        )
      }
      if (typeof runtime.target !== 'string' || !RUNTIME_TARGET.test(runtime.target)) {
        block(blockers, 'CASE_RESOURCE_LOCK_RUNTIME', `runtimes[${index}] has an invalid target`)
      }
      if (runtime.dependencyLock !== undefined) {
        const dependency = runtime.dependencyLock
        if (
          !dependency ||
          typeof dependency !== 'object' ||
          typeof dependency.path !== 'string' ||
          dependency.path.length === 0 ||
          dependency.path.startsWith('/') ||
          dependency.path.includes('\\') ||
          dependency.path.includes('..') ||
          typeof dependency.sha256 !== 'string' ||
          !SHA256.test(dependency.sha256)
        ) {
          block(
            blockers,
            'CASE_RESOURCE_LOCK_RUNTIME',
            `runtimes[${index}].dependencyLock must pin a safe relative path and SHA-256`
          )
        }
      }
    }
    const requiredRuntimes = Array.isArray(caseDocument?.compatibility?.runtimes)
      ? caseDocument.compatibility.runtimes
      : []
    for (const runtime of requiredRuntimes) {
      if (!pinnedRuntimeNames.has(runtime)) {
        block(
          blockers,
          'CASE_RESOURCE_LOCK_RUNTIME',
          `runtime:${runtime} is declared by case.yaml but not pinned`
        )
      }
    }
  }

  const modelPolicy = lockDocument.modelPolicy
  if (
    !modelPolicy ||
    typeof modelPolicy !== 'object' ||
    typeof modelPolicy.executionDependency !== 'boolean' ||
    !nonEmptyText(modelPolicy.rationale, 1_000)
  ) {
    block(
      blockers,
      'CASE_RESOURCE_LOCK_MODEL_POLICY',
      'resources.lock.yaml must declare modelPolicy.executionDependency and a rationale'
    )
  }

  const seen = new Set()
  for (const [index, entry] of resources.entries()) {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
      block(blockers, 'CASE_RESOURCE_LOCK_INVALID', `resources[${index}] must be an object`)
      continue
    }
    if (!CASE_RESOURCE_KINDS.has(entry.kind)) {
      block(blockers, 'CASE_RESOURCE_LOCK_INVALID', `resources[${index}] has an unsupported kind`)
      continue
    }
    if (typeof entry.id !== 'string' || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(entry.id)) {
      block(blockers, 'CASE_RESOURCE_LOCK_INVALID', `resources[${index}] has an invalid id`)
    }
    if (typeof entry.version !== 'string' || !RESOURCE_VERSION.test(entry.version)) {
      block(blockers, 'CASE_RESOURCE_LOCK_INVALID', `resources[${index}] has an invalid version`)
    }
    const digest = entry.kind === 'connector' ? entry.toolSchemaHash : entry.contentDigest
    if (typeof digest !== 'string' || !SHA256.test(digest)) {
      block(
        blockers,
        'CASE_RESOURCE_LOCK_INVALID',
        `resources[${index}] has an invalid content digest`
      )
    }
    const identity = `${entry.kind}:${entry.id}`
    if (seen.has(identity)) {
      block(blockers, 'CASE_RESOURCE_LOCK_DUPLICATE', `${identity} is pinned more than once`)
    }
    seen.add(identity)
  }

  const requiredSkills = requiredResourceIds(caseDocument, 'skills')
  const requiredConnectors = requiredResourceIds(caseDocument, 'connectors')
  if (requiredSkills === null) {
    block(blockers, 'CASE_MANIFEST_INVALID', 'case.yaml requiredResources.skills must be an array')
  }
  if (requiredConnectors === null) {
    block(
      blockers,
      'CASE_MANIFEST_INVALID',
      'case.yaml requiredResources.connectors must be an array'
    )
  }

  for (const [kind, required] of [
    ['skill', requiredSkills],
    ['connector', requiredConnectors]
  ]) {
    if (required === null) continue
    for (const id of required) {
      if (!seen.has(`${kind}:${id}`)) {
        block(
          blockers,
          'CASE_RESOURCE_REQUIREMENT_UNPINNED',
          `${kind}:${id} is declared required but not pinned`
        )
      }
    }
  }

  const declared = new Set([
    ...[...(requiredSkills ?? [])].map((id) => `skill:${id}`),
    ...[...(requiredConnectors ?? [])].map((id) => `connector:${id}`)
  ])
  for (const identity of seen) {
    if (!declared.has(identity)) {
      block(
        blockers,
        'CASE_RESOURCE_LOCK_UNDECLARED',
        `${identity} is pinned but not declared by case.yaml`
      )
    }
  }

  return { blockers, count: resources.length }
}

function readPackageLock(repoRoot, blockers) {
  const file = join(repoRoot, 'package-lock.json')
  try {
    return { path: 'package-lock.json', sha256: hashFile(file) }
  } catch {
    block(blockers, 'PACKAGE_LOCK_MISSING', 'package-lock.json is required for a release ledger')
    return null
  }
}

function readRuntime(repoRoot, blockers) {
  const sourcePath = join(repoRoot, 'src/shared/codex-runtime.ts')
  const pinsPath = join(repoRoot, 'src/shared/managed-runtime-pins.ts')
  let source
  let pinsSource
  try {
    source = readFileSync(sourcePath, 'utf8')
    pinsSource = readFileSync(pinsPath, 'utf8')
  } catch {
    block(blockers, 'RUNTIME_SOURCE_MISSING', 'Agent runtime version sources are missing')
    return null
  }
  const read = (name) => new RegExp(`export const ${name} = '([^']+)'`).exec(source)?.[1] ?? null
  const readPin = (name) =>
    new RegExp(`export const ${name} = '([^']+)'`).exec(pinsSource)?.[1] ?? null
  const managedCodex = read('MANAGED_CODEX_VERSION')
  const minimumCodex = read('MINIMUM_CODEX_CLI_VERSION')
  const minimumAcp = read('MINIMUM_CODEX_ACP_VERSION')
  const managedClaude = readPin('MANAGED_CLAUDE_RUNTIME_VERSION')
  const managedOpencode = readPin('MANAGED_OPENCODE_RUNTIME_VERSION')
  if (!managedCodex || !minimumCodex || !minimumAcp || !managedClaude || !managedOpencode) {
    block(blockers, 'RUNTIME_VERSION_UNPINNED', 'Agent runtime versions are not pinned in source')
  }
  return {
    managedCodex,
    minimumCodex,
    minimumAcp,
    managedClaude,
    managedOpencode,
    sourcePath: 'src/shared/codex-runtime.ts',
    sourceSha256: hashFile(sourcePath),
    pinsPath: 'src/shared/managed-runtime-pins.ts',
    pinsSha256: hashFile(pinsPath)
  }
}

function readMarketplaceSigning(repoRoot, blockers) {
  const sourcePath = join(repoRoot, 'src/main/skill-marketplace/protocol.ts')
  let source
  try {
    source = readFileSync(sourcePath, 'utf8')
  } catch {
    block(blockers, 'MARKETPLACE_TRUST_MISSING', 'Marketplace trust source is missing')
    return null
  }
  const match =
    /export const OFFICIAL_MARKETPLACE_TRUST[\s\S]*?keyId:\s*'([^']+)'[\s\S]*?publicKey:\s*'([^']+)'/.exec(
      source
    )
  if (!match) {
    block(
      blockers,
      'MARKETPLACE_TRUST_UNPARSED',
      'Official Marketplace trust anchor could not be read'
    )
    return null
  }
  let fingerprint = null
  try {
    fingerprint = sha256(Buffer.from(match[2], 'base64'))
  } catch {
    block(blockers, 'MARKETPLACE_TRUST_INVALID', 'Marketplace public key is not valid base64')
  }
  return {
    keyId: match[1],
    publicKey: match[2],
    publicKeySha256: fingerprint,
    sourcePath: 'src/main/skill-marketplace/protocol.ts',
    sourceSha256: hashFile(sourcePath)
  }
}

function readSkills(repoRoot, blockers) {
  const root = join(repoRoot, 'resources/skills')
  const manifestPath = join(root, 'manifest.json')
  const indexPath = join(root, 'metadata-index.json')
  let manifest
  let directories
  try {
    manifest = readJson(manifestPath)
    directories = readdirSync(root, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name)
      .sort()
  } catch {
    block(
      blockers,
      'SKILLS_INVENTORY_MISSING',
      'The built-in Skills directory or manifest is missing'
    )
    return null
  }
  const ids = Array.isArray(manifest.skills) ? manifest.skills.map((skill) => skill.id).sort() : []
  if (ids.length !== directories.length || ids.some((id, index) => id !== directories[index])) {
    block(
      blockers,
      'SKILLS_MANIFEST_DRIFT',
      'Skills manifest IDs do not match the on-disk Skill directories'
    )
  }
  const manifestSha256 = hashFile(manifestPath)
  let metadataIndex
  try {
    metadataIndex = readJson(indexPath)
  } catch {
    block(
      blockers,
      'SKILLS_METADATA_INDEX_MISSING',
      'The built-in Skills metadata index is missing or unreadable'
    )
  }
  if (metadataIndex) {
    blockers.push(...skillMetadataIndexBlockers(manifestSha256, ids, metadataIndex))
  }
  const discoverability = readDiscoverableSkillIds(repoRoot, manifest, blockers)
  const tree = hashTree(root)
  return {
    root: 'resources/skills',
    ids,
    discoverableIds: discoverability?.ids ?? null,
    releaseSkillIds: discoverability?.releaseIds ?? null,
    discoverableCount: discoverability?.ids.length ?? 0,
    marketplaceVisibleCount: discoverability?.marketplaceVisible ?? 0,
    marketplaceOnlyCount: discoverability?.marketplaceOnlyCount ?? 0,
    directoryCount: directories.length,
    manifestSha256,
    metadataIndexSha256: metadataIndex ? hashFile(indexPath) : null,
    metadataIndexSkillCount: Array.isArray(metadataIndex?.skills)
      ? metadataIndex.skills.length
      : null,
    treeSha256: tree.sha256,
    fileCount: tree.files
  }
}

// The runtime consumes this index instead of reading 491 SKILL.md packages. Keep it bound to the
// exact manifest bytes and the exact Skill identity set; a stale index is a release blocker.
export function skillMetadataIndexBlockers(manifestSha256, manifestIds, index) {
  const blockers = []
  const indexIds = Array.isArray(index?.skills)
    ? index.skills
        .map((entry) => (typeof entry?.id === 'string' ? entry.id : null))
        .filter(Boolean)
        .sort()
    : []
  if (
    index?.schemaVersion !== 1 ||
    index?.source?.manifestSha256 !== manifestSha256 ||
    index?.source?.skillCount !== manifestIds.length ||
    indexIds.length !== manifestIds.length ||
    indexIds.some((id, position) => id !== manifestIds[position])
  ) {
    block(
      blockers,
      'SKILLS_METADATA_INDEX_DRIFT',
      'Skill metadata index does not match the manifest bytes and Skill identity set'
    )
  }
  return blockers
}

function readConnectors(repoRoot, blockers) {
  const sourcePath = join(repoRoot, 'packages/connector-builtins/src/catalog.ts')
  let source
  try {
    source = readFileSync(sourcePath, 'utf8')
  } catch {
    block(blockers, 'CONNECTORS_INVENTORY_MISSING', 'The built-in Connector catalog is missing')
    return null
  }
  const catalog = /export const CONNECTOR_CATALOG[\s\S]*?=\s*\[([\s\S]*?)\n\]/u.exec(source)
  if (!catalog) {
    block(blockers, 'CONNECTORS_INVENTORY_INVALID', 'CONNECTOR_CATALOG could not be parsed')
    return null
  }
  const ids = [...catalog[1].matchAll(/^\s{4}id:\s*'([^']+)'/gmu)].map((match) => match[1]).sort()
  if (ids.length === 0 || new Set(ids).size !== ids.length) {
    block(
      blockers,
      'CONNECTORS_INVENTORY_INVALID',
      'CONNECTOR_CATALOG has no IDs or contains duplicate IDs'
    )
  }
  return {
    sourcePath: 'packages/connector-builtins/src/catalog.ts',
    sourceSha256: hashFile(sourcePath),
    ids
  }
}

const parseTopLevelCatalogArray = (source, property) => {
  const marker = `\n  "${property}": [`
  const markerIndex = source.indexOf(marker)
  if (markerIndex < 0) throw new Error(`top-level ${property} array is missing`)
  const start = markerIndex + marker.length - 1
  let depth = 0
  let inString = false
  let escaped = false
  let end = -1
  for (let index = start; index < source.length; index += 1) {
    const character = source[index]
    if (inString) {
      if (escaped) escaped = false
      else if (character === '\\') escaped = true
      else if (character === '"') inString = false
      continue
    }
    if (character === '"') {
      inString = true
      continue
    }
    if (character === '[') depth += 1
    else if (character === ']') {
      depth -= 1
      if (depth === 0) {
        end = index
        break
      }
    }
  }
  if (end < 0) throw new Error(`top-level ${property} array is unterminated`)
  const value = JSON.parse(source.slice(start, end + 1))
  if (!Array.isArray(value)) throw new Error(`top-level ${property} is not an array`)
  return value
}

export function generatedCatalogIds(source) {
  const ids = (property) => {
    const entries = parseTopLevelCatalogArray(source, property)
    return entries
      .map((entry) => {
        if (!entry || typeof entry !== 'object' || typeof entry.id !== 'string' || !entry.id) {
          throw new Error(`top-level ${property} contains an entry without a string id`)
        }
        return entry.id
      })
      .sort()
  }
  return { skills: ids('skills'), connectors: ids('connectors') }
}

const catalogIdDifference = (left, right) => {
  const rightSet = new Set(right)
  return left.filter((id) => !rightSet.has(id))
}

export function catalogInventoryAudit({
  websiteSkills,
  websiteConnectors,
  productSkills,
  productConnectors
}) {
  const blockers = []
  const missingFromWebsiteSkills = catalogIdDifference(productSkills, websiteSkills)
  const unknownWebsiteSkills = catalogIdDifference(websiteSkills, productSkills)
  if (unknownWebsiteSkills.length) {
    block(
      blockers,
      'WEBSITE_CATALOG_UNKNOWN_SKILL_IDS',
      `website references ${unknownWebsiteSkills.length} Skill IDs not present in the product (product=${productSkills.length}, website=${websiteSkills.length}); product Skills not curated by the website=${missingFromWebsiteSkills.length}`
    )
  }
  const missingFromWebsiteConnectors = catalogIdDifference(productConnectors, websiteConnectors)
  const unknownWebsiteConnectors = catalogIdDifference(websiteConnectors, productConnectors)
  if (unknownWebsiteConnectors.length) {
    block(
      blockers,
      'WEBSITE_CATALOG_UNKNOWN_CONNECTOR_IDS',
      `website references ${unknownWebsiteConnectors.length} Connector IDs not present in the product (product=${productConnectors.length}, website=${websiteConnectors.length}); product Connectors not curated by the website=${missingFromWebsiteConnectors.length}`
    )
  }
  return {
    blockers,
    coverage: {
      productSkills: productSkills.length,
      websiteSkills: websiteSkills.length,
      skillsNotCuratedByWebsite: missingFromWebsiteSkills,
      unknownWebsiteSkills,
      productConnectors: productConnectors.length,
      websiteConnectors: websiteConnectors.length,
      connectorsNotCuratedByWebsite: missingFromWebsiteConnectors,
      unknownWebsiteConnectors
    }
  }
}

export function catalogInventoryBlockers(args) {
  return catalogInventoryAudit(args).blockers
}

function readCases(repoRoot, blockers) {
  const root = join(repoRoot, 'resources/cases')
  let caseDirectories
  try {
    caseDirectories = readdirSync(root, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name)
      .sort()
  } catch {
    block(blockers, 'CASES_INVENTORY_MISSING', 'The built-in Cases directory is missing')
    return []
  }
  const cases = []
  for (const caseId of caseDirectories) {
    const caseRoot = join(root, caseId)
    const versions = readdirSync(caseRoot, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name)
      .sort()
    for (const version of versions) {
      const directory = join(caseRoot, version)
      if (!statSync(directory).isDirectory()) continue
      const caseFile = join(directory, 'case.yaml')
      let caseDocument
      try {
        caseDocument = load(readFileSync(caseFile, 'utf8'))
      } catch {
        block(blockers, 'CASE_MANIFEST_INVALID', `${caseId}@${version} has an unreadable case.yaml`)
        continue
      }
      const tree = hashTree(directory)
      const verificationPath = join(directory, 'evidence/verification.json')
      const resourcesPath = join(directory, 'resources.lock.yaml')
      let verification = null
      try {
        const value = readJson(verificationPath)
        const commands = value?.attestation?.commands
        verification = {
          schemaVersion: value?.schemaVersion ?? null,
          status: value?.status ?? null,
          runId: value?.runId ?? null,
          verifiedAt: value?.verifiedAt ?? null,
          attestationKind: value?.attestation?.kind ?? null,
          commands: Array.isArray(commands) ? commands.length : 0,
          sha256: hashFile(verificationPath)
        }
        if (
          verification.schemaVersion !== 2 ||
          verification.status !== 'passed' ||
          verification.attestationKind !== ATTESTATION_KIND ||
          !UUID.test(verification.runId ?? '') ||
          verification.commands < 1
        ) {
          block(
            blockers,
            'CASE_VERIFICATION_NOT_V2',
            `${caseId}@${version} has no valid v2 execution attestation`
          )
        }
      } catch {
        block(
          blockers,
          'CASE_VERIFICATION_MISSING',
          `${caseId}@${version} has no verification.json`
        )
      }
      let resources = null
      try {
        const value = load(readFileSync(resourcesPath, 'utf8'))
        const evaluation = caseResourceLockBlockers(caseDocument, value)
        for (const entry of evaluation.blockers) {
          block(blockers, entry.code, `${caseId}@${version}: ${entry.detail}`)
        }
        resources = {
          schemaVersion: value?.schemaVersion ?? null,
          count: evaluation.count,
          sha256: hashFile(resourcesPath)
        }
      } catch {
        block(
          blockers,
          'CASE_RESOURCE_LOCK_MISSING',
          `${caseId}@${version} has no readable resources.lock.yaml`
        )
      }
      cases.push({ caseId, version, treeSha256: tree.sha256, verification, resources })
    }
  }
  return cases
}

function readBuildProvenance(distDirectory, version, installer, blockmap, blockers) {
  const name = 'soma-build-provenance.json'
  const file = join(distDirectory, name)
  let text
  try {
    text = readFileSync(file, 'utf8')
  } catch {
    block(
      blockers,
      'BUILD_PROVENANCE_MISSING',
      'dist/soma-build-provenance.json is missing; the installer cannot be tied to its source'
    )
    return null
  }

  let parsed
  try {
    parsed = JSON.parse(text)
  } catch {
    block(blockers, 'BUILD_PROVENANCE_INVALID', 'dist/soma-build-provenance.json is not JSON')
    return null
  }

  if (
    parsed?.schemaVersion !== BUILD_PROVENANCE_SCHEMA_VERSION ||
    parsed?.kind !== BUILD_PROVENANCE_ATTESTATION_KIND
  ) {
    block(
      blockers,
      'BUILD_PROVENANCE_INVALID',
      'build provenance has an unsupported schema or kind'
    )
  }
  if (parsed?.product?.name !== 'Soma' || parsed?.product?.version !== version) {
    block(
      blockers,
      'BUILD_PROVENANCE_VERSION_MISMATCH',
      'build provenance product name/version does not match the release'
    )
  }
  if (
    parsed?.source?.dirty !== false ||
    typeof parsed?.source?.commit !== 'string' ||
    !/^[a-f0-9]{40}$/i.test(parsed.source.commit) ||
    typeof parsed?.source?.tree !== 'string' ||
    !/^[a-f0-9]{40}$/i.test(parsed.source.tree)
  ) {
    block(
      blockers,
      'BUILD_PROVENANCE_SOURCE_INVALID',
      'build provenance must record a clean source commit and tree'
    )
  }
  if (!SHA256.test(parsed?.dependencyLock?.sha256 ?? '')) {
    block(
      blockers,
      'BUILD_PROVENANCE_DEPENDENCY_LOCK_INVALID',
      'build provenance has no package-lock SHA-256'
    )
  }

  const recordedInstaller = parsed?.artifacts?.installer
  if (
    !recordedInstaller ||
    recordedInstaller.name !== installer?.name ||
    recordedInstaller.bytes !== installer?.bytes ||
    recordedInstaller.sha256 !== installer?.sha256
  ) {
    block(
      blockers,
      'BUILD_PROVENANCE_INSTALLER_MISMATCH',
      'build provenance does not describe the installer bytes'
    )
  }
  const recordedBlockmap = parsed?.artifacts?.blockmap
  if (
    !recordedBlockmap ||
    recordedBlockmap.name !== blockmap?.name ||
    recordedBlockmap.bytes !== blockmap?.bytes ||
    recordedBlockmap.sha256 !== blockmap?.sha256
  ) {
    block(
      blockers,
      'BUILD_PROVENANCE_BLOCKMAP_MISMATCH',
      'build provenance does not describe the blockmap bytes'
    )
  }

  const packagedPath = join(distDirectory, 'win-unpacked', 'resources', name)
  let packagedSha256 = null
  try {
    packagedSha256 = hashFile(packagedPath)
  } catch {
    block(
      blockers,
      'BUILD_PROVENANCE_PACKAGED_MISSING',
      'dist/win-unpacked/resources/soma-build-provenance.json is missing'
    )
  }
  if (
    packagedSha256 &&
    (parsed?.packagedResource?.sha256 !== packagedSha256 ||
      parsed?.packagedResource?.bytes !== statSync(packagedPath).size)
  ) {
    block(
      blockers,
      'BUILD_PROVENANCE_PACKAGED_MISMATCH',
      'packaged provenance resource does not match the attestation'
    )
  }

  return {
    name,
    bytes: Buffer.byteLength(text),
    sha256: sha256(Buffer.from(text)),
    parsed
  }
}

function readDist(distDirectory, version, blockers, excludedAssetPaths = []) {
  const excluded = new Set([
    resolve(join(distDirectory, 'release-ledger.json')),
    ...excludedAssetPaths.map((file) => resolve(file))
  ])
  const names = readdirSync(distDirectory).sort()
  const files = []
  for (const name of names) {
    const file = join(distDirectory, name)
    if (excluded.has(resolve(file))) continue
    if (!statSync(file).isFile()) continue
    files.push({
      name,
      bytes: statSync(file).size,
      sha256: hashFile(file),
      sha512Base64: hashFileBase64(file)
    })
  }
  const installerName = `Soma-${version}-win-x64-setup.exe`
  const blockmapName = `${installerName}.blockmap`
  const installer = files.find((file) => file.name === installerName) ?? null
  const blockmap = files.find((file) => file.name === blockmapName) ?? null
  const latestPath = join(distDirectory, 'latest.yml')
  let latest = null
  try {
    const text = readFileSync(latestPath, 'utf8')
    const parsed = load(text)
    latest = {
      name: 'latest.yml',
      bytes: Buffer.byteLength(text),
      sha256: sha256(Buffer.from(text)),
      parsed
    }
    if (parsed?.version !== version) {
      block(
        blockers,
        'LATEST_YML_VERSION_MISMATCH',
        `latest.yml declares ${parsed?.version ?? 'no version'} instead of ${version}`
      )
    }
    for (const entry of Array.isArray(parsed?.files) ? parsed.files : []) {
      const match = files.find((file) => file.name === basename(entry.url))
      if (!match) {
        block(blockers, 'LATEST_YML_ARTIFACT_MISSING', `latest.yml references missing ${entry.url}`)
      } else if (match.bytes !== entry.size || match.sha512Base64 !== entry.sha512) {
        block(
          blockers,
          'LATEST_YML_ARTIFACT_MISMATCH',
          `latest.yml digest or size disagrees with ${entry.url}`
        )
      }
    }
  } catch {
    block(blockers, 'LATEST_YML_MISSING', 'dist/latest.yml is missing or unreadable')
  }
  if (!installer) block(blockers, 'INSTALLER_MISSING', `${installerName} is missing`)
  if (!blockmap) block(blockers, 'BLOCKMAP_MISSING', `${blockmapName} is missing`)
  let versionJson = null
  try {
    const file = join(distDirectory, 'version.json')
    versionJson = { present: true, sha256: hashFile(file), parsed: readJson(file) }
  } catch {
    versionJson = { present: false, sha256: null }
    block(
      blockers,
      'VERSION_JSON_MISSING',
      'dist/version.json is missing; website/download metadata is not release-bound'
    )
  }
  if (versionJson.present) {
    if (versionJson.parsed?.version !== version) {
      block(
        blockers,
        'VERSION_JSON_VERSION_MISMATCH',
        `dist/version.json declares ${versionJson.parsed?.version ?? 'no version'} instead of ${version}`
      )
    }
    const download = versionJson.parsed?.downloads?.['win-x64']
    if (!download) {
      block(
        blockers,
        'VERSION_JSON_INSTALLER_MISSING',
        'dist/version.json has no win-x64 download entry'
      )
    } else if (
      installer &&
      (download.size !== installer.bytes || download.sha256 !== installer.sha256)
    ) {
      block(
        blockers,
        'VERSION_JSON_INSTALLER_MISMATCH',
        `dist/version.json installer ${download.size}/${String(download.sha256).slice(0, 12)} does not match local ${installer.bytes}/${installer.sha256.slice(0, 12)}`
      )
    }
  }
  let checksums = { present: false, name: 'SHA256SUMS.txt', sha256: null, entries: 0 }
  try {
    const checksumPath = join(distDirectory, 'SHA256SUMS.txt')
    const text = readFileSync(checksumPath, 'utf8')
    const entries = new Map()
    for (const line of text.split(/\r?\n/)) {
      const match = /^([a-f0-9]{64})\s+\*?(.+?)\s*$/i.exec(line.trim())
      if (match) entries.set(match[2], match[1].toLowerCase())
    }
    checksums = {
      present: true,
      name: 'SHA256SUMS.txt',
      sha256: sha256(Buffer.from(text)),
      entries: entries.size
    }
    for (const requiredName of [installerName, blockmapName]) {
      const expected = entries.get(requiredName)
      if (!expected) {
        block(
          blockers,
          'CHECKSUM_MANIFEST_ENTRY_MISSING',
          `dist/SHA256SUMS.txt does not list ${requiredName}`
        )
        continue
      }
      const asset = files.find((entry) => entry.name === requiredName)
      if (asset && expected !== asset.sha256) {
        block(
          blockers,
          'CHECKSUM_MANIFEST_MISMATCH',
          `dist/SHA256SUMS.txt digest for ${requiredName} does not match the file`
        )
      }
    }
  } catch {
    block(
      blockers,
      'CHECKSUM_MANIFEST_MISSING',
      'dist/SHA256SUMS.txt is missing; release artifacts have no detached checksum manifest'
    )
  }
  const buildProvenance = readBuildProvenance(distDirectory, version, installer, blockmap, blockers)
  return {
    directory: 'dist',
    files,
    installer,
    blockmap,
    latest,
    versionJson,
    checksums,
    buildProvenance
  }
}

function hashFileBase64(file) {
  const fd = openSync(file, 'r')
  try {
    const hash = createHash('sha512')
    const buffer = Buffer.alloc(1024 * 1024)
    let length
    while ((length = readSync(fd, buffer, 0, buffer.length, null)) > 0) {
      hash.update(buffer.subarray(0, length))
    }
    return hash.digest('base64')
  } finally {
    closeSync(fd)
  }
}

export function websiteVersionBlockers(
  advertisedVersion,
  version,
  previousVersion,
  { allowPrevious = Boolean(previousVersion) } = {}
) {
  const blockers = []
  if (!advertisedVersion) {
    block(blockers, 'WEBSITE_VERSION_MISSING', 'about.html has no readable advertised version')
    return blockers
  }
  if (
    advertisedVersion !== version &&
    (!allowPrevious || !previousVersion || advertisedVersion !== previousVersion)
  ) {
    const accepted = allowPrevious && previousVersion ? `${version} or ${previousVersion}` : version
    block(
      blockers,
      'WEBSITE_VERSION_MISMATCH',
      `website advertises ${advertisedVersion}; candidate accepts ${accepted}`
    )
  }
  return blockers
}

function compareStableVersions(left, right) {
  const leftParts = left.split('.').map(Number)
  const rightParts = right.split('.').map(Number)
  for (let index = 0; index < 3; index += 1) {
    if (leftParts[index] !== rightParts[index]) return leftParts[index] - rightParts[index]
  }
  return 0
}

// Resolve the rollback point from the repository itself so no release command can silently keep
// pointing at an old release. Explicit input wins; then the published release snapshot; then the
// previous candidate ledger. Anything that is not an older stable version is rejected.
export function resolvePreviousVersion(repoRoot, explicit) {
  let currentVersion = null
  try {
    currentVersion = readJson(join(repoRoot, 'package.json')).version ?? null
  } catch {
    return { version: null, source: 'none', reason: 'package.json is unreadable' }
  }
  const isOlderStable = (value) =>
    typeof value === 'string' &&
    STABLE_VERSION.test(value) &&
    typeof currentVersion === 'string' &&
    STABLE_VERSION.test(currentVersion) &&
    compareStableVersions(value, currentVersion) < 0

  if (explicit) {
    if (isOlderStable(explicit)) return { version: explicit, source: 'argument' }
    return {
      version: null,
      source: 'argument',
      reason: `explicit previous version ${explicit} is not an older stable release`
    }
  }

  const candidates = [
    [
      'website/data/public-release.json',
      () => readJson(join(repoRoot, 'website/data/public-release.json')).version
    ],
    [
      'git-tags',
      () =>
        git(repoRoot, ['tag', '--list'])
          .split(/\r?\n/u)
          .map((tag) => /^v?(\d+\.\d+\.\d+)$/u.exec(tag.trim())?.[1] ?? null)
          .filter(Boolean)
          .sort(compareStableVersions)
          .reverse()
          .find((candidate) => compareStableVersions(candidate, currentVersion) < 0)
    ],
    [
      'dist/release-ledger.json',
      () => readJson(join(repoRoot, 'dist/release-ledger.json')).rollback?.previousVersion
    ]
  ]
  for (const [source, read] of candidates) {
    try {
      const value = read()
      if (isOlderStable(value)) return { version: value, source }
    } catch {
      // Try the next evidence source.
    }
  }
  return {
    version: null,
    source: 'none',
    reason: `no published version older than ${currentVersion} was found`
  }
}

function readWebsite(websiteRoot, version, productCatalog, blockers, previousVersion) {
  if (!websiteRoot) {
    block(blockers, 'WEBSITE_ROOT_MISSING', 'No website checkout was supplied')
    return null
  }
  let gitState
  try {
    gitState = readGitState(websiteRoot, { scope: '.' })
  } catch {
    block(
      blockers,
      'WEBSITE_GIT_UNAVAILABLE',
      'The website checkout is not a readable Git repository'
    )
    return null
  }
  const aboutPath = join(websiteRoot, 'about.html')
  let advertisedVersion = null
  try {
    const about = readFileSync(aboutPath, 'utf8')
    advertisedVersion = about.match(/<b>v?([0-9]+\.[0-9]+\.[0-9]+)<\/b>/)?.[1] ?? null
  } catch {
    // The website is optional for a candidate, but a final launch requires the coverage checks below.
  }
  blockers.push(
    ...websiteVersionBlockers(advertisedVersion, version, previousVersion, {
      allowPrevious: Boolean(previousVersion)
    })
  )
  const website = {
    root: relative(resolve(websiteRoot), resolve(websiteRoot)) || '.',
    commit: gitState.commit,
    branch: gitState.branch,
    dirty: gitState.dirty,
    dirtyEntries: gitState.dirtyEntries,
    advertisedVersion,
    catalog: null
  }
  if (!productCatalog.skills || !productCatalog.connectors) return website
  if (!Array.isArray(productCatalog.skills.releaseSkillIds)) return website
  const catalogPath = join(websiteRoot, 'assets/catalog.js')
  if (!existsSync(catalogPath)) {
    // 1.6.1 and later publish a static site: the full catalogue lives in the desktop app and
    // the website no longer ships assets/catalog.js or per-skill detail pages. The product
    // catalogue remains the source of truth, so the coverage audit below no longer applies.
    website.catalogModel = 'static-site'
    website.skillDetailPages = 0
    try {
      const sitemap = readFileSync(join(websiteRoot, 'sitemap.xml'), 'utf8')
      website.pages = (sitemap.match(/<loc>/gu) ?? []).length
    } catch {
      website.pages = null
    }
    return website
  }
  try {
    const websiteCatalog = generatedCatalogIds(readFileSync(catalogPath, 'utf8'))
    website.catalog = {
      path: 'assets/catalog.js',
      sha256: hashFile(catalogPath),
      skills: websiteCatalog.skills.length,
      connectors: websiteCatalog.connectors.length
    }
    const catalogAudit = catalogInventoryAudit({
      websiteSkills: websiteCatalog.skills,
      websiteConnectors: websiteCatalog.connectors,
      productSkills: productCatalog.skills.releaseSkillIds,
      productConnectors: productCatalog.connectors.ids
    })
    blockers.push(...catalogAudit.blockers)
    website.catalog.coverage = catalogAudit.coverage
  } catch (error) {
    block(
      blockers,
      'WEBSITE_CATALOG_INVALID',
      `website catalog could not be verified: ${error instanceof Error ? error.message : String(error)}`
    )
  }
  return website
}

function readMigration(distDirectory, blockers) {
  const file = join(distDirectory, 'database-migration-certification.json')
  try {
    const parsed = readJson(file)
    return { path: 'dist/database-migration-certification.json', sha256: hashFile(file), parsed }
  } catch {
    block(
      blockers,
      'MIGRATION_CERTIFICATION_MISSING',
      'database-migration-certification.json is missing'
    )
    return null
  }
}

export function buildReleaseLedger({
  repoRoot,
  distDirectory,
  websiteRoot,
  previousVersion,
  initialRelease = false,
  windowsSignatureReportPath,
  excludedAssetPaths = [],
  allowNonRuntimeSourceCommits = false
}) {
  const blockers = []
  const packageJson = readJson(join(repoRoot, 'package.json'))
  const version = packageJson.version
  if (!STABLE_VERSION.test(version))
    block(blockers, 'PRODUCT_VERSION_INVALID', `Invalid product version: ${version}`)
  let resolvedPreviousVersion = previousVersion ?? null
  if (!initialRelease && !resolvedPreviousVersion) {
    const resolution = resolvePreviousVersion(repoRoot, undefined)
    resolvedPreviousVersion = resolution.version
    if (!resolvedPreviousVersion) {
      block(
        blockers,
        'ROLLBACK_VERSION_MISSING',
        `A previous rollback version must be recorded unless this is an explicit initial release (${resolution.reason})`
      )
    }
  } else if (!initialRelease && resolvedPreviousVersion) {
    const resolution = resolvePreviousVersion(repoRoot, resolvedPreviousVersion)
    if (!resolution.version) {
      block(blockers, 'ROLLBACK_VERSION_MISSING', resolution.reason)
      resolvedPreviousVersion = null
    }
  }
  let source = readGitState(repoRoot)
  if (source.dirty)
    block(
      blockers,
      'PRODUCT_WORKTREE_DIRTY',
      `${source.dirtyEntries} working-tree entries are not committed`
    )
  const skills = readSkills(repoRoot, blockers)
  const connectors = readConnectors(repoRoot, blockers)
  const website = readWebsite(
    websiteRoot,
    version,
    { skills, connectors },
    blockers,
    resolvedPreviousVersion
  )
  if (website?.dirty)
    block(
      blockers,
      'WEBSITE_WORKTREE_DIRTY',
      `${website.dirtyEntries} website working-tree entries are not committed`
    )
  const dependencyLock = readPackageLock(repoRoot, blockers)
  const runtime = readRuntime(repoRoot, blockers)
  const marketplace = readMarketplaceSigning(repoRoot, blockers)
  const cases = readCases(repoRoot, blockers)
  const assets = readDist(distDirectory, version, blockers, excludedAssetPaths)
  if (allowNonRuntimeSourceCommits) {
    const reconciled = reconcileSourceWithBuildProvenance(repoRoot, source, assets.buildProvenance)
    if (reconciled.driftPaths === null) {
      block(
        blockers,
        'BUILD_PROVENANCE_SOURCE_MISMATCH',
        'build provenance source could not be reconciled with the current checkout'
      )
    } else if (reconciled.driftPaths.length > 0) {
      block(
        blockers,
        'BUILD_PROVENANCE_SOURCE_MISMATCH',
        `runtime files changed after the build commit: ${reconciled.driftPaths.join(', ')}`
      )
    } else {
      source = reconciled.source
    }
  }
  blockers.push(
    ...buildProvenanceBindingBlockers(assets.buildProvenance, { source, dependencyLock })
  )
  const migration = readMigration(distDirectory, blockers)
  const signature = readWindowsSignature(
    distDirectory,
    assets.installer,
    windowsSignatureReportPath
  )
  blockers.push(...windowsSignatureBlockers(signature.state))
  return {
    schemaVersion: 1,
    generatedAt: new Date().toISOString(),
    product: {
      name: packageJson.productName ?? packageJson.name,
      version,
      packageVersion: packageJson.version,
      source,
      dependencyLock,
      migration
    },
    website,
    runtime,
    marketplaceSigning: marketplace,
    content: { skills, connectors, cases },
    assets,
    rollback: {
      previousVersion: resolvedPreviousVersion,
      initialRelease,
      strategy: resolvedPreviousVersion ? 'reinstall-previous-version' : 'none'
    },
    signing: {
      windows: signature.state,
      report: signature.report
    },
    releaseEligible: false,
    blockers
  }
}

export function finalizeReleaseLedger(ledger) {
  ledger.blockers.sort(
    (left, right) => left.code.localeCompare(right.code) || left.detail.localeCompare(right.detail)
  )
  ledger.releaseEligible = ledger.blockers.length === 0
  return ledger
}

export function windowsSignatureBlockers(windowsSignatureState) {
  const blockers = []
  if (windowsSignatureState === 'signed') return blockers
  if (windowsSignatureState === 'unsigned') {
    block(
      blockers,
      'WINDOWS_INSTALLER_UNSIGNED',
      'Authenticode verification reported an unsigned Windows installer'
    )
  } else if (windowsSignatureState === 'missing') {
    block(
      blockers,
      'WINDOWS_SIGNATURE_REPORT_MISSING',
      `Authenticode verification (${WINDOWS_AUTHENTICODE_REPORT}) is missing; a release cannot claim a signature that was never checked`
    )
  } else if (windowsSignatureState === 'mismatch') {
    block(
      blockers,
      'WINDOWS_SIGNATURE_REPORT_MISMATCH',
      'The Authenticode report does not describe the staged installer bytes'
    )
  } else {
    block(
      blockers,
      'WINDOWS_SIGNATURE_UNKNOWN',
      `Windows signature state is ${windowsSignatureState}`
    )
  }
  return blockers
}

// Derives the publication signature state from the verification report written on the Windows build
// runner. A caller-supplied state string is intentionally not accepted: it could assert a signature
// that the exact installer bytes never received.
export function resolveWindowsSignatureReport(report, installer) {
  if (!report || typeof report !== 'object') return 'missing'
  if (report.schemaVersion !== 1 || report.kind !== 'windows-authenticode-verification')
    return 'unknown'
  if (report.status === 'unsigned') return 'unsigned'
  if (report.status !== 'valid') return 'unknown'
  const recorded = report.installer
  if (
    !recorded ||
    typeof recorded.name !== 'string' ||
    typeof recorded.sha256 !== 'string' ||
    recorded.name !== installer?.name ||
    recorded.sha256 !== installer?.sha256
  ) {
    return 'mismatch'
  }
  return 'signed'
}

function readWindowsSignature(distDirectory, installer, reportPath) {
  const file = reportPath ?? join(distDirectory, WINDOWS_AUTHENTICODE_REPORT)
  let parsed
  try {
    parsed = readJson(file)
  } catch {
    return { state: 'missing', report: null }
  }
  return {
    state: resolveWindowsSignatureReport(parsed, installer),
    report: {
      path: relative(distDirectory, file).split('\\').join('/'),
      sha256: hashFile(file)
    }
  }
}

export function buildProvenanceBindingBlockers(provenance, { source, dependencyLock } = {}) {
  const blockers = []
  if (!provenance?.parsed) return blockers
  const recorded = provenance.parsed
  if (
    !source ||
    recorded?.source?.commit !== source.commit ||
    recorded?.source?.tree !== source.tree ||
    recorded?.source?.dirty !== false
  ) {
    block(
      blockers,
      'BUILD_PROVENANCE_SOURCE_MISMATCH',
      'build provenance source does not match the ledger source commit/tree'
    )
  }
  if (!dependencyLock || recorded?.dependencyLock?.sha256 !== dependencyLock.sha256) {
    block(
      blockers,
      'BUILD_PROVENANCE_DEPENDENCY_LOCK_MISMATCH',
      'build provenance package-lock SHA-256 does not match the ledger dependency lock'
    )
  }
  return blockers
}

const isRecord = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)

const manifestCaseCatalog = (cases) =>
  (Array.isArray(cases) ? cases : [])
    .map((entry) => ({
      caseId: entry.caseId,
      version: entry.version,
      treeSha256: entry.treeSha256,
      verification: entry.verification
        ? {
            status: entry.verification.status ?? null,
            runId: entry.verification.runId ?? null,
            sha256: entry.verification.sha256 ?? null,
            commands: entry.verification.commands ?? null
          }
        : null,
      resourceLock: entry.resources
        ? {
            count: entry.resources.count ?? null,
            sha256: entry.resources.sha256 ?? null
          }
        : null
    }))
    .sort(
      (left, right) =>
        String(left.caseId).localeCompare(String(right.caseId)) ||
        String(left.version).localeCompare(String(right.version))
    )

// A manifest is intentionally a projection of the ledger, not a second inventory. The top-level
// update fields keep the existing updater parser compatible while the release block binds the bytes,
// catalog revisions and production audit to the same source commit. Consumers must ignore the extra
// fields they do not understand rather than maintaining their own version/hash table.
export function buildReleaseManifest(
  ledger,
  {
    ledgerPath = 'dist/release-ledger.json',
    ledgerSha256,
    allowDirtyProvenance = false,
    allowDirtyWebsite = false
  } = {}
) {
  const version = ledger?.product?.version
  const source = ledger?.product?.source
  const installer = ledger?.assets?.installer
  const blockmap = ledger?.assets?.blockmap
  const feed = ledger?.assets?.latest
  const versionManifest = ledger?.assets?.versionJson
  const checksums = ledger?.assets?.checksums
  const buildProvenance = ledger?.assets?.buildProvenance
  const downloads = versionManifest?.parsed?.downloads
  if (
    typeof version !== 'string' ||
    !source ||
    !installer ||
    !installer.sha512Base64 ||
    !buildProvenance?.parsed ||
    !feed?.parsed ||
    !versionManifest?.parsed ||
    !isRecord(downloads) ||
    typeof ledgerSha256 !== 'string' ||
    !SHA256.test(ledgerSha256)
  ) {
    throw new Error('Release ledger is incomplete; refusing to derive a release manifest')
  }

  const cases = manifestCaseCatalog(ledger.content?.cases)
  const skills = ledger.content?.skills
  const connectors = ledger.content?.connectors
  if (!skills || !connectors) {
    throw new Error(
      'Release ledger has no Skill or Connector catalog; refusing to derive a manifest'
    )
  }
  const catalogRevision = sha256(JSON.stringify({ skills, connectors, cases }))
  const websiteCatalog = ledger.website?.catalog ?? null
  const websiteCatalogModel = ledger.website?.catalogModel ?? 'mirrored'
  const updateFields = {
    version,
    releaseDate: versionManifest.parsed.releaseDate ?? feed.parsed.releaseDate ?? '',
    notes: versionManifest.parsed.notes ?? '',
    ...(isRecord(versionManifest.parsed.localizedNotes)
      ? { localizedNotes: versionManifest.parsed.localizedNotes }
      : {}),
    downloads
  }

  const manifest = {
    schemaVersion: RELEASE_MANIFEST_SCHEMA_VERSION,
    kind: RELEASE_MANIFEST_KIND,
    releaseId: `soma-${version}-${String(source.commit).slice(0, 12)}`,
    generatedAt: ledger.generatedAt,
    ...updateFields,
    release: {
      version,
      commit: source.commit,
      tree: source.tree ?? null,
      branch: source.branch,
      clean: !source.dirty,
      sourceEntries: source.dirtyEntries,
      build: {
        node: process.version,
        platform: hostPlatform(),
        arch: hostArch(),
        hostId: sha256(hostname()).slice(0, 12)
      },
      ledger: { path: ledgerPath, sha256: ledgerSha256 },
      rollback: ledger.rollback,
      signing: ledger.signing,
      runtime: ledger.runtime,
      buildProvenance: {
        path: 'dist/soma-build-provenance.json',
        sha256: buildProvenance.sha256,
        commit: buildProvenance.parsed.source?.commit ?? null,
        tree: buildProvenance.parsed.source?.tree ?? null,
        clean: buildProvenance.parsed.source?.dirty === false,
        packagedResourceSha256: buildProvenance.parsed.packagedResource?.sha256 ?? null
      },
      releaseEligible: ledger.releaseEligible,
      blockers: ledger.blockers
    },
    artifacts: {
      installer: {
        name: installer.name,
        bytes: installer.bytes,
        sha256: installer.sha256,
        sha512Base64: installer.sha512Base64
      },
      blockmap: blockmap
        ? {
            name: blockmap.name,
            bytes: blockmap.bytes,
            sha256: blockmap.sha256,
            sha512Base64: blockmap.sha512Base64
          }
        : null,
      updateFeed: {
        path: 'dist/latest.yml',
        bytes: feed.bytes,
        sha256: feed.sha256,
        version: feed.parsed.version ?? null,
        files: feed.parsed.files ?? []
      },
      versionManifest: {
        path: 'dist/version.json',
        sha256: versionManifest.sha256,
        version: versionManifest.parsed.version ?? null
      },
      checksums: {
        path: 'dist/SHA256SUMS.txt',
        sha256: checksums?.sha256 ?? null,
        entries: checksums?.entries ?? 0
      },
      buildProvenance: {
        name: buildProvenance.name,
        bytes: buildProvenance.bytes,
        sha256: buildProvenance.sha256
      }
    },
    content: {
      catalogRevision,
      skills: {
        count: skills.directoryCount,
        manifestSha256: skills.manifestSha256,
        metadataIndexSha256: skills.metadataIndexSha256,
        metadataIndexSkillCount: skills.metadataIndexSkillCount,
        treeSha256: skills.treeSha256,
        fileCount: skills.fileCount
      },
      connectors: {
        count: Array.isArray(connectors.ids) ? connectors.ids.length : null,
        sourcePath: connectors.sourcePath,
        sourceSha256: connectors.sourceSha256
      },
      cases: {
        count: cases.length,
        revision: sha256(JSON.stringify(cases)),
        items: cases
      }
    },
    website: ledger.website
      ? {
          commit: ledger.website.commit,
          branch: ledger.website.branch,
          clean: !ledger.website.dirty,
          sourceEntries: ledger.website.dirtyEntries,
          advertisedVersion: ledger.website.advertisedVersion,
          catalogModel: websiteCatalogModel,
          pages: ledger.website.pages ?? null,
          skillDetailPages: ledger.website.skillDetailPages ?? null,
          catalog: websiteCatalog
            ? {
                path: websiteCatalog.path,
                sha256: websiteCatalog.sha256,
                skills: websiteCatalog.skills,
                connectors: websiteCatalog.connectors,
                coverage: websiteCatalog.coverage ?? null
              }
            : null
        }
      : null,
    production: ledger.production ?? null,
    releaseEligible: ledger.releaseEligible,
    blockers: ledger.blockers
  }

  const integrity = releaseManifestBlockers(manifest, {
    allowDirtyProvenance,
    allowDirtyWebsite
  })
  if (integrity.length > 0) {
    throw new Error(
      `Release manifest failed integrity checks: ${integrity
        .map((entry) => `${entry.code}: ${entry.detail}`)
        .join('; ')}`
    )
  }
  return manifest
}

export function releaseManifestBlockers(
  manifest,
  {
    requireWebsiteAligned = false,
    previousVersion = undefined,
    allowDirtyProvenance = false,
    allowDirtyWebsite = false
  } = {}
) {
  const blockers = []
  if (!isRecord(manifest)) {
    block(blockers, 'RELEASE_MANIFEST_INVALID', 'manifest must be an object')
    return blockers
  }
  if (manifest.schemaVersion !== RELEASE_MANIFEST_SCHEMA_VERSION) {
    block(blockers, 'RELEASE_MANIFEST_SCHEMA_INVALID', 'unsupported manifest schema version')
  }
  if (manifest.kind !== RELEASE_MANIFEST_KIND) {
    block(blockers, 'RELEASE_MANIFEST_KIND_INVALID', `unexpected manifest kind ${manifest.kind}`)
  }
  if (typeof manifest.version !== 'string' || !STABLE_VERSION.test(manifest.version)) {
    block(blockers, 'RELEASE_MANIFEST_VERSION_INVALID', 'top-level version is invalid')
  }
  if (!isRecord(manifest.release) || manifest.release.version !== manifest.version) {
    block(blockers, 'RELEASE_MANIFEST_VERSION_MISMATCH', 'top-level and release versions disagree')
  }
  const commit = manifest.release?.commit
  if (typeof commit !== 'string' || !/^[a-f0-9]{40}$/i.test(commit)) {
    block(blockers, 'RELEASE_MANIFEST_COMMIT_INVALID', 'release commit must be a full Git SHA')
  }
  if (manifest.releaseId !== `soma-${manifest.version}-${String(commit).slice(0, 12)}`) {
    block(blockers, 'RELEASE_MANIFEST_ID_INVALID', 'releaseId is not bound to version and commit')
  }
  if (
    !isRecord(manifest.release?.ledger) ||
    !SHA256.test(manifest.release.ledger.sha256 ?? '') ||
    typeof manifest.release.ledger.path !== 'string' ||
    manifest.release.ledger.path.length === 0
  ) {
    block(blockers, 'RELEASE_MANIFEST_LEDGER_UNBOUND', 'ledger path and SHA-256 are required')
  }
  const buildProvenance = manifest.release?.buildProvenance
  if (
    !isRecord(buildProvenance) ||
    !SHA256.test(buildProvenance.sha256 ?? '') ||
    typeof buildProvenance.commit !== 'string' ||
    !/^[a-f0-9]{40}$/i.test(buildProvenance.commit) ||
    typeof buildProvenance.tree !== 'string' ||
    !/^[a-f0-9]{40}$/i.test(buildProvenance.tree) ||
    !SHA256.test(buildProvenance.packagedResourceSha256 ?? '')
  ) {
    block(
      blockers,
      'RELEASE_MANIFEST_PROVENANCE_UNBOUND',
      'build provenance path, source and packaged-resource digest are required'
    )
  } else if (
    buildProvenance.commit !== manifest.release.commit ||
    buildProvenance.tree !== manifest.release.tree ||
    (buildProvenance.clean !== true && !allowDirtyProvenance)
  ) {
    block(
      blockers,
      'RELEASE_MANIFEST_PROVENANCE_SOURCE_MISMATCH',
      'build provenance does not match the clean release source'
    )
  }
  if (!Array.isArray(manifest.blockers)) {
    block(blockers, 'RELEASE_MANIFEST_BLOCKERS_INVALID', 'blockers must be an array')
  } else if (manifest.releaseEligible !== (manifest.blockers.length === 0)) {
    block(
      blockers,
      'RELEASE_MANIFEST_STATUS_MISMATCH',
      'releaseEligible must be true exactly when there are no blockers'
    )
  }

  const installer = manifest.artifacts?.installer
  const provenanceArtifact = manifest.artifacts?.buildProvenance
  if (
    !isRecord(provenanceArtifact) ||
    typeof provenanceArtifact.name !== 'string' ||
    provenanceArtifact.name.length === 0 ||
    !Number.isSafeInteger(provenanceArtifact.bytes) ||
    provenanceArtifact.bytes <= 0 ||
    !SHA256.test(provenanceArtifact.sha256 ?? '')
  ) {
    block(
      blockers,
      'RELEASE_MANIFEST_PROVENANCE_ARTIFACT_MISSING',
      'the provenance artifact is missing or malformed'
    )
  } else if (provenanceArtifact.sha256 !== buildProvenance?.sha256) {
    block(
      blockers,
      'RELEASE_MANIFEST_PROVENANCE_ARTIFACT_MISMATCH',
      'provenance artifact digest does not match release.buildProvenance'
    )
  }
  const download = manifest.downloads?.['win-x64']
  if (!installer || !download) {
    block(blockers, 'RELEASE_MANIFEST_INSTALLER_MISSING', 'win-x64 installer is missing')
  } else {
    if (
      installer.bytes !== download.size ||
      installer.sha256 !== download.sha256 ||
      !SHA256.test(installer.sha256 ?? '') ||
      !Number.isSafeInteger(installer.bytes) ||
      installer.bytes <= 0
    ) {
      block(
        blockers,
        'RELEASE_MANIFEST_INSTALLER_MISMATCH',
        'updater download does not match the installer bytes'
      )
    }
    if (
      typeof installer.sha512Base64 !== 'string' ||
      !/^[A-Za-z0-9+/]{86}==$/.test(installer.sha512Base64)
    ) {
      block(blockers, 'RELEASE_MANIFEST_INSTALLER_MISMATCH', 'installer SHA-512 is invalid')
    }
  }

  const feed = manifest.artifacts?.updateFeed
  const feedFile = Array.isArray(feed?.files) ? feed.files[0] : null
  if (!feed || !feedFile) {
    block(blockers, 'RELEASE_MANIFEST_FEED_MISSING', 'update feed has no Windows file entry')
  } else if (
    feed.version !== manifest.version ||
    basename(feedFile.url) !== installer?.name ||
    feedFile.size !== installer?.bytes ||
    feedFile.sha512 !== installer?.sha512Base64
  ) {
    block(
      blockers,
      'RELEASE_MANIFEST_FEED_MISMATCH',
      'update feed does not match the installer bytes'
    )
  }

  const versionManifest = manifest.artifacts?.versionManifest
  if (!versionManifest || versionManifest.version !== manifest.version) {
    block(
      blockers,
      'RELEASE_MANIFEST_VERSION_FILE_MISMATCH',
      'version.json projection is missing or declares another version'
    )
  }
  const content = manifest.content
  if (
    !isRecord(content) ||
    !isRecord(content.skills) ||
    !isRecord(content.connectors) ||
    !isRecord(content.cases) ||
    !Number.isSafeInteger(content.skills.count) ||
    content.skills.count <= 0 ||
    !SHA256.test(content.skills.metadataIndexSha256 ?? '') ||
    !Number.isSafeInteger(content.connectors.count) ||
    content.connectors.count <= 0 ||
    !SHA256.test(content.connectors.sourceSha256 ?? '') ||
    !Number.isSafeInteger(content.cases.count) ||
    content.cases.count < 0
  ) {
    block(blockers, 'RELEASE_MANIFEST_CATALOG_INVALID', 'catalog revisions are incomplete')
  }
  const website = manifest.website
  if (!isRecord(website)) {
    block(
      blockers,
      'RELEASE_MANIFEST_WEBSITE_MISSING',
      'the release manifest must bind the website catalog and advertised version'
    )
  } else {
    if (website.clean !== true && !allowDirtyWebsite) {
      block(
        blockers,
        'RELEASE_MANIFEST_WEBSITE_DIRTY',
        'the website source used for the release must be clean'
      )
    }
    const acceptedPreviousVersion =
      previousVersion ?? manifest.release?.rollback?.previousVersion ?? null
    if (requireWebsiteAligned && website.advertisedVersion !== manifest.version) {
      block(
        blockers,
        'WEBSITE_VERSION_MISMATCH',
        `website advertises ${website.advertisedVersion ?? 'missing'}; final release requires ${manifest.version}`
      )
    } else {
      blockers.push(
        ...websiteVersionBlockers(
          website.advertisedVersion,
          manifest.version,
          acceptedPreviousVersion,
          { allowPrevious: !requireWebsiteAligned }
        )
      )
    }
    const catalog = website.catalog
    if (website.catalogModel === 'static-site') {
      if (!Number.isSafeInteger(website.pages) || website.pages <= 0) {
        block(
          blockers,
          'RELEASE_MANIFEST_WEBSITE_PAGES_MISSING',
          'static website page count is required'
        )
      }
    } else if (
      !isRecord(catalog) ||
      !Number.isSafeInteger(catalog.skills) ||
      catalog.skills <= 0 ||
      !Number.isSafeInteger(catalog.connectors) ||
      catalog.connectors <= 0 ||
      !SHA256.test(catalog.sha256 ?? '')
    ) {
      block(
        blockers,
        'RELEASE_MANIFEST_WEBSITE_CATALOG_MISSING',
        'website catalog identity and counts are required'
      )
    } else {
      const coverage = isRecord(catalog.coverage) ? catalog.coverage : null
      const coverageKeys = [
        'skillsNotCuratedByWebsite',
        'unknownWebsiteSkills',
        'connectorsNotCuratedByWebsite',
        'unknownWebsiteConnectors'
      ]
      if (!coverage || coverageKeys.some((key) => !Array.isArray(coverage[key]))) {
        block(
          blockers,
          'RELEASE_MANIFEST_WEBSITE_COVERAGE_INVALID',
          'website catalog coverage must include all Skill and Connector diff arrays'
        )
      }
      for (const [key, code, label] of [
        ['skillsNotCuratedByWebsite', 'WEBSITE_SKILLS_INCOMPLETE', 'Skills'],
        ['unknownWebsiteSkills', 'WEBSITE_UNKNOWN_SKILLS', 'unknown Skills'],
        ['connectorsNotCuratedByWebsite', 'WEBSITE_CONNECTORS_INCOMPLETE', 'connectors'],
        ['unknownWebsiteConnectors', 'WEBSITE_UNKNOWN_CONNECTORS', 'unknown connectors']
      ]) {
        const missing = Array.isArray(coverage?.[key]) ? coverage[key] : []
        if (missing.length > 0) {
          block(
            blockers,
            code,
            `${missing.length} ${label} prevent the website catalog from matching the product`
          )
        }
      }
    }
  }
  return blockers
}

// The public update source is a separate release surface from the local dist directory. A matching
// version string is not enough: the installer bytes, feed digest and size must match the candidate.
// This check is opt-in at the CLI so offline audits still work, but release verification uses it.
export async function auditProductionRelease({
  baseUrl,
  version,
  asset,
  latest,
  fetchImpl = globalThis.fetch,
  timeoutMs = 15_000,
  tlsVerificationDisabled = process.env.NODE_TLS_REJECT_UNAUTHORIZED === '0'
}) {
  const blockers = []
  const base = baseUrl.replace(/\/+$/, '')
  const checkedAt = new Date().toISOString()
  if (tlsVerificationDisabled) {
    block(
      blockers,
      'PRODUCTION_TLS_VERIFICATION_DISABLED',
      'NODE_TLS_REJECT_UNAUTHORIZED=0 makes the production release result untrustworthy'
    )
    return { baseUrl: base, checkedAt, versionJson: null, latest: null, blockers }
  }
  let versionJson = null
  let latestDocument = null
  const signal =
    typeof AbortSignal?.timeout === 'function' ? AbortSignal.timeout(timeoutMs) : undefined

  try {
    const url = `${base}/version.json`
    const response = await fetchImpl(url, { headers: { accept: 'application/json' }, signal })
    if (!response.ok) throw new Error(`HTTP ${response.status}`)
    const parsed = await response.json()
    versionJson = {
      url,
      version: parsed?.version ?? null,
      downloads: parsed?.downloads ?? null
    }
    if (parsed?.version !== version) {
      block(
        blockers,
        'PRODUCTION_VERSION_MISMATCH',
        `production version.json declares ${parsed?.version ?? 'no version'} instead of ${version}`
      )
    }
    const remote = parsed?.downloads?.['win-x64']
    if (!remote) {
      block(
        blockers,
        'PRODUCTION_INSTALLER_MISSING',
        'production version.json has no win-x64 download'
      )
    } else if (!asset) {
      block(
        blockers,
        'PRODUCTION_INSTALLER_UNVERIFIABLE',
        'local dist has no win-x64 installer to compare'
      )
    } else if (remote.size !== asset.bytes || remote.sha256 !== asset.sha256) {
      block(
        blockers,
        'PRODUCTION_RELEASE_MISMATCH',
        `production installer ${remote.size}/${String(remote.sha256).slice(0, 12)} does not match local ${asset.bytes}/${asset.sha256.slice(0, 12)}`
      )
    }
  } catch (error) {
    block(
      blockers,
      'PRODUCTION_RELEASE_UNAVAILABLE',
      `production version.json could not be verified: ${error instanceof Error ? error.message : String(error)}`
    )
  }

  try {
    const url = `${base}/latest.yml`
    const response = await fetchImpl(url, { headers: { accept: 'text/yaml' }, signal })
    if (!response.ok) throw new Error(`HTTP ${response.status}`)
    const parsed = load(await response.text())
    latestDocument = { url, version: parsed?.version ?? null, files: parsed?.files ?? null }
    if (parsed?.version !== version) {
      block(
        blockers,
        'PRODUCTION_FEED_VERSION_MISMATCH',
        `production latest.yml declares ${parsed?.version ?? 'no version'} instead of ${version}`
      )
    }
    const remoteFile = parsed?.files?.[0]
    const localFile = latest?.parsed?.files?.[0]
    if (!remoteFile || !localFile) {
      block(
        blockers,
        'PRODUCTION_FEED_INCOMPLETE',
        'production or local latest.yml has no file entry'
      )
    } else if (remoteFile.size !== localFile.size || remoteFile.sha512 !== localFile.sha512) {
      block(
        blockers,
        'PRODUCTION_UPDATE_FEED_MISMATCH',
        'production latest.yml digest or size disagrees with the candidate'
      )
    }
  } catch (error) {
    block(
      blockers,
      'PRODUCTION_FEED_UNAVAILABLE',
      `production latest.yml could not be verified: ${error instanceof Error ? error.message : String(error)}`
    )
  }

  return { baseUrl: base, checkedAt, versionJson, latest: latestDocument, blockers }
}

function argumentValue(argv, name, fallback) {
  const index = argv.indexOf(name)
  return index >= 0 && argv[index + 1] ? argv[index + 1] : fallback
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const argv = process.argv.slice(2)
  if (argv.includes('--help') || argv.includes('-h')) {
    console.log(`Usage: node scripts/soma-release-ledger.mjs [options]

Options:
  --repo-root <path>              Repository root (default: current directory)
  --dist <path>                   Candidate artifact directory (default: <repo>/dist)
  --website-root <path>           Website root (default: <repo>/website)
  --output <path>                 Ledger output (default: <dist>/release-ledger.json)
  --manifest-output <path>        Manifest output (default: <dist>/release-manifest.json)
  --previous-version <version>    Previous published version
  --initial-release               Mark this as the initial release
  --windows-signature-report <p>  Authenticode verification report for the installer
                                  (default: <dist>/windows-authenticode.json)
  --production-base-url <url>     Audit the live update feed
  --allow-non-runtime-source-commits
                                  Refresh a manifest after website/docs-only commits while
                                  keeping it bound to the original clean build commit
  --require-eligible              Fail without writing artifacts when release is blocked
  --dry-run                       Build and report without writing artifacts
  -h, --help                      Show this help`)
    process.exitCode = 0
  } else {
    const repoRoot = resolve(argumentValue(argv, '--repo-root', process.cwd()))
    const distDirectory = resolve(argumentValue(argv, '--dist', join(repoRoot, 'dist')))
    const websiteRoot = resolve(argumentValue(argv, '--website-root', join(repoRoot, 'website')))
    const output = resolve(
      argumentValue(argv, '--output', join(distDirectory, 'release-ledger.json'))
    )
    const manifestOutput = resolve(
      argumentValue(argv, '--manifest-output', join(distDirectory, 'release-manifest.json'))
    )
    const manifestHashOutput = `${manifestOutput}.sha256`
    const previousVersion = argumentValue(argv, '--previous-version', undefined)
    const initialRelease = argv.includes('--initial-release')
    const windowsSignatureReportPath = argumentValue(argv, '--windows-signature-report', undefined)
    const productionBaseUrl = argumentValue(argv, '--production-base-url', undefined)
    const requireEligible = argv.includes('--require-eligible')
    const dryRun = argv.includes('--dry-run')
    const allowNonRuntimeSourceCommits = argv.includes('--allow-non-runtime-source-commits')
    const ledger = buildReleaseLedger({
      repoRoot,
      distDirectory,
      websiteRoot,
      previousVersion,
      initialRelease,
      windowsSignatureReportPath,
      allowNonRuntimeSourceCommits,
      excludedAssetPaths: [output, manifestOutput, manifestHashOutput]
    })
    if (productionBaseUrl) {
      ledger.production = await auditProductionRelease({
        baseUrl: productionBaseUrl,
        version: ledger.product.version,
        asset: ledger.assets.installer,
        latest: ledger.assets.latest
      })
      ledger.blockers.push(...ledger.production.blockers)
    }
    finalizeReleaseLedger(ledger)
    const ledgerText = `${JSON.stringify(ledger, null, 2)}\n`
    const mayWrite = !dryRun && (!requireEligible || ledger.releaseEligible)
    if (mayWrite) {
      writeFileSync(output, ledgerText, 'utf8')
      console.log(`[release-ledger] wrote ${output}`)
    } else {
      console.log('[release-ledger] no artifacts written')
    }
    if (ledger.releaseEligible && mayWrite) {
      const manifest = buildReleaseManifest(ledger, {
        ledgerPath: relative(repoRoot, output).split('\\').join('/'),
        ledgerSha256: sha256(Buffer.from(ledgerText))
      })
      const manifestText = `${JSON.stringify(manifest, null, 2)}\n`
      writeFileSync(manifestOutput, manifestText, 'utf8')
      writeFileSync(
        manifestHashOutput,
        `${sha256(Buffer.from(manifestText))}  ${basename(manifestOutput)}\n`,
        'utf8'
      )
      console.log(`[release-manifest] wrote ${manifestOutput}`)
      console.log(
        `[release-manifest] sha256=${sha256(Buffer.from(manifestText))} bytes=${Buffer.byteLength(manifestText)}`
      )
    } else if (!ledger.releaseEligible) {
      console.log('[release-manifest] skipped because release eligibility has blockers')
    }
    console.log(
      `[release-ledger] releaseEligible=${ledger.releaseEligible} blockers=${ledger.blockers.length}`
    )
    for (const blocker of ledger.blockers)
      console.log(`[release-ledger] ${blocker.code}: ${blocker.detail}`)
    if (requireEligible && !ledger.releaseEligible) process.exitCode = 1
  }
}
