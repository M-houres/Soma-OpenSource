import { JSON_SCHEMA, dump, load } from 'js-yaml'
import { z } from 'zod'
import { somaSkillIdsMatch } from './soma-skill-aliases'

export const SOMA_RESOURCE_LOCK_FILE_NAME = 'resources.lock.yaml'
export const SOMA_RESOURCE_LOCK_SCHEMA_VERSION = 1 as const

export const SOMA_RESOURCE_LOCK_MAX_YAML_BYTES = 1024 * 1024
export const SOMA_RESOURCE_LOCK_MAX_RESOURCES = 4096
export const SOMA_RESOURCE_LOCK_MAX_UNKNOWN_FIELDS_PER_OBJECT = 16
export const SOMA_RESOURCE_LOCK_MAX_UNKNOWN_FIELDS_TOTAL = 64
export const SOMA_RESOURCE_LOCK_MAX_UNKNOWN_BYTES_PER_OBJECT = 4096
export const SOMA_RESOURCE_LOCK_MAX_UNKNOWN_BYTES_TOTAL = 16384
export const SOMA_RESOURCE_LOCK_MAX_UNKNOWN_DEPTH = 8

const RESOURCE_ID_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/u
const RESOURCE_VERSION_PATTERN =
  /^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)(?:-[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?(?:\+[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/u
const SHA256_PATTERN = /^[a-f0-9]{64}$/u
const TARGET_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/u
const EXTRA_KEY_PATTERN = /^[A-Za-z][A-Za-z0-9_.-]{0,63}$/u
const UNSAFE_EXTRA_KEYS = new Set(['__proto__', 'constructor', 'prototype'])
const RUNTIME_VERSION_PATTERN = /^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$/u

const resourceIdSchema = z.string().min(1).max(120).regex(RESOURCE_ID_PATTERN)
const resourceVersionSchema = z.string().min(5).max(128).regex(RESOURCE_VERSION_PATTERN)
const digestSchema = z.string().regex(SHA256_PATTERN)
const targetSchema = z.string().min(1).max(64).regex(TARGET_PATTERN)
const snapshotIdSchema = z
  .string()
  .min(1)
  .max(128)
  .refine((value) => !/[\u0000-\u001f\u007f]/u.test(value), {
    message: 'Must not contain control characters'
  })

const runtimeLockSchema = z
  .object({
    name: z.enum(['node', 'python', 'r', 'powershell', 'other']),
    version: z.string().min(5).max(64).regex(RUNTIME_VERSION_PATTERN, {
      message: 'Must be an exact version such as 24.15.0.'
    }),
    target: targetSchema,
    dependencyLock: z
      .object({
        path: z
          .string()
          .trim()
          .min(1)
          .max(512)
          .refine(
            (value) =>
              !value.startsWith('/') &&
              !value.includes('\\') &&
              !value.includes('..') &&
              !/^[A-Za-z]:/u.test(value),
            { message: 'Must be a relative POSIX path inside the case package.' }
          ),
        sha256: digestSchema
      })
      .strict()
      .optional()
  })
  .strict()

const modelPolicySchema = z
  .object({
    executionDependency: z.boolean(),
    rationale: z.string().trim().min(1).max(1_000)
  })
  .strict()

const skillLockSchema = z
  .object({
    kind: z.literal('skill'),
    id: resourceIdSchema,
    version: resourceVersionSchema,
    contentDigest: digestSchema,
    source: z.enum(['featured', 'imported', 'personal']),
    snapshotId: snapshotIdSchema.nullable()
  })
  .loose()

const connectorLockSchema = z
  .object({
    kind: z.literal('connector'),
    id: resourceIdSchema,
    version: resourceVersionSchema,
    toolSchemaHash: digestSchema
  })
  .loose()

const specialistLockSchema = z
  .object({
    kind: z.literal('specialist'),
    id: resourceIdSchema,
    version: resourceVersionSchema,
    contentDigest: digestSchema
  })
  .loose()

const nativeLockSchema = z
  .object({
    kind: z.literal('native'),
    id: resourceIdSchema,
    version: resourceVersionSchema,
    contentDigest: digestSchema,
    target: targetSchema
  })
  .loose()

const notebookLockSchema = z
  .object({
    kind: z.literal('notebook'),
    id: resourceIdSchema,
    version: resourceVersionSchema,
    contentDigest: digestSchema,
    target: targetSchema
  })
  .loose()

export const somaResourceLockEntrySchema = z.discriminatedUnion('kind', [
  skillLockSchema,
  connectorLockSchema,
  specialistLockSchema,
  nativeLockSchema,
  notebookLockSchema
])

export const somaResourceLockSchema = z
  .object({
    schemaVersion: z.literal(SOMA_RESOURCE_LOCK_SCHEMA_VERSION),
    caseId: z.string().trim().min(3).max(80).optional(),
    caseVersion: resourceVersionSchema.optional(),
    resources: z.array(somaResourceLockEntrySchema).max(SOMA_RESOURCE_LOCK_MAX_RESOURCES),
    resourceRationale: z.string().trim().min(1).max(1_000).optional(),
    runtimes: z.array(runtimeLockSchema).max(16).optional(),
    modelPolicy: modelPolicySchema.optional()
  })
  .loose()

export type SomaResourceLockKind = 'skill' | 'connector' | 'specialist' | 'native' | 'notebook'
export type SomaResourceLockEntry = z.infer<typeof somaResourceLockEntrySchema>
export type SomaResourceLock = z.infer<typeof somaResourceLockSchema>

export type SomaResourceLockIssueCode =
  'invalid-yaml' | 'invalid-schema' | 'duplicate-resource' | 'unbounded-extension'

export type SomaResourceLockIssue = Readonly<{
  code: SomaResourceLockIssueCode
  path: readonly (string | number)[]
  message: string
}>

export class SomaResourceLockError extends Error {
  readonly issues: readonly SomaResourceLockIssue[]

  constructor(issues: readonly SomaResourceLockIssue[]) {
    super(issues[0]?.message ?? 'Invalid resources.lock.yaml')
    this.name = 'SomaResourceLockError'
    this.issues = issues
  }
}

export type SomaResourceLockParseResult = Readonly<
  { ok: true; value: SomaResourceLock } | { ok: false; issues: readonly SomaResourceLockIssue[] }
>

export type SomaResourceLockMismatch = Readonly<{
  locked: SomaResourceLockEntry
  available: SomaResourceLockEntry
}>

export type SomaResourceLockCompatibility = Readonly<{
  compatible: boolean
  missing: readonly SomaResourceLockEntry[]
  versionMismatch: readonly SomaResourceLockMismatch[]
  schemaMismatch: readonly SomaResourceLockMismatch[]
  matched: readonly SomaResourceLockEntry[]
  checked: number
}>

type UnknownRecord = Record<string, unknown>
type UnknownBudget = { fields: number; bytes: number }
type UnknownCanonicalizer = {
  budget: UnknownBudget
  stack: Set<object>
}

const ROOT_KEYS = new Set([
  'schemaVersion',
  'caseId',
  'caseVersion',
  'resources',
  'resourceRationale',
  'runtimes',
  'modelPolicy'
])
const ENTRY_KEYS: Record<SomaResourceLockKind, ReadonlySet<string>> = {
  skill: new Set(['kind', 'id', 'version', 'contentDigest', 'source', 'snapshotId']),
  connector: new Set(['kind', 'id', 'version', 'toolSchemaHash']),
  specialist: new Set(['kind', 'id', 'version', 'contentDigest']),
  native: new Set(['kind', 'id', 'version', 'contentDigest', 'target']),
  notebook: new Set(['kind', 'id', 'version', 'contentDigest', 'target'])
}
const KIND_ORDER: Record<SomaResourceLockKind, number> = {
  skill: 0,
  connector: 1,
  specialist: 2,
  native: 3,
  notebook: 4
}

const utf8Encoder = new TextEncoder()

const byteLength = (value: string): number => utf8Encoder.encode(value).byteLength

const compareText = (left: string, right: string): number =>
  left < right ? -1 : left > right ? 1 : 0

const isPlainRecord = (value: unknown): value is UnknownRecord => {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false
  const prototype = Object.getPrototypeOf(value)
  return prototype === Object.prototype || prototype === null
}

const issue = (
  code: SomaResourceLockIssueCode,
  path: readonly (string | number)[],
  message: string
): SomaResourceLockIssue => ({ code, path, message })

const schemaIssues = (error: z.ZodError): SomaResourceLockIssue[] =>
  error.issues.map((entry) =>
    issue(
      'invalid-schema',
      entry.path.map((part) => (typeof part === 'number' ? part : String(part))),
      entry.message
    )
  )

const resourceKey = (entry: Pick<SomaResourceLockEntry, 'kind' | 'id'>): string =>
  `${entry.kind}:${entry.id}`

const assertUniqueResources = (resources: readonly SomaResourceLockEntry[]): void => {
  const firstIndex = new Map<string, number>()
  const issues: SomaResourceLockIssue[] = []
  for (const [index, entry] of resources.entries()) {
    const key = resourceKey(entry)
    const first = firstIndex.get(key)
    if (first === undefined) {
      firstIndex.set(key, index)
      continue
    }
    issues.push(
      issue(
        'duplicate-resource',
        ['resources', index],
        `Duplicate resource "${key}" (first declared at resources[${first}])`
      )
    )
  }
  if (issues.length > 0) throw new SomaResourceLockError(issues)
}

const assertSafeUnknownKey = (key: string, path: readonly (string | number)[]): void => {
  if (!EXTRA_KEY_PATTERN.test(key) || UNSAFE_EXTRA_KEYS.has(key)) {
    throw new SomaResourceLockError([
      issue('unbounded-extension', [...path, key], 'Unsafe resource lock extension key')
    ])
  }
}

const assertNoUnsafeKeys = (
  value: unknown,
  path: readonly (string | number)[],
  seen: Set<object>
): void => {
  if (value === null || typeof value !== 'object' || seen.has(value)) return
  seen.add(value)
  if (Array.isArray(value)) {
    value.forEach((item, index) => assertNoUnsafeKeys(item, [...path, index], seen))
    return
  }
  if (!isPlainRecord(value)) return
  for (const key of Object.keys(value).sort(compareText)) {
    assertSafeUnknownKey(key, path)
    assertNoUnsafeKeys(value[key], [...path, key], seen)
  }
}

const canonicalizeUnknownValue = (
  value: unknown,
  path: readonly (string | number)[],
  depth: number,
  state: UnknownCanonicalizer
): unknown => {
  if (depth > SOMA_RESOURCE_LOCK_MAX_UNKNOWN_DEPTH) {
    throw new SomaResourceLockError([
      issue('unbounded-extension', path, 'Resource lock extension nesting is too deep')
    ])
  }
  if (
    value === null ||
    typeof value === 'string' ||
    typeof value === 'boolean' ||
    (typeof value === 'number' && Number.isFinite(value))
  ) {
    return value
  }
  if (typeof value !== 'object') {
    throw new SomaResourceLockError([
      issue('unbounded-extension', path, 'Resource lock extensions must be JSON-like values')
    ])
  }
  if (state.stack.has(value)) {
    throw new SomaResourceLockError([
      issue('unbounded-extension', path, 'Resource lock extensions must not contain cycles')
    ])
  }
  state.stack.add(value)
  try {
    if (Array.isArray(value)) {
      return value.map((item, index) =>
        canonicalizeUnknownValue(item, [...path, index], depth + 1, state)
      )
    }
    if (!isPlainRecord(value)) {
      throw new SomaResourceLockError([
        issue('unbounded-extension', path, 'Resource lock extensions must be plain objects')
      ])
    }
    const result: UnknownRecord = {}
    for (const key of Object.keys(value).sort(compareText)) {
      assertSafeUnknownKey(key, path)
      result[key] = canonicalizeUnknownValue(value[key], [...path, key], depth + 1, state)
    }
    return result
  } finally {
    state.stack.delete(value)
  }
}

const extractUnknownFields = (
  value: UnknownRecord,
  knownKeys: ReadonlySet<string>,
  path: readonly (string | number)[],
  state: UnknownCanonicalizer
): UnknownRecord => {
  const keys = Object.keys(value)
    .filter((key) => !knownKeys.has(key))
    .sort(compareText)
  if (keys.length > SOMA_RESOURCE_LOCK_MAX_UNKNOWN_FIELDS_PER_OBJECT) {
    throw new SomaResourceLockError([
      issue('unbounded-extension', path, 'Too many unknown resource lock fields')
    ])
  }
  state.budget.fields += keys.length
  if (state.budget.fields > SOMA_RESOURCE_LOCK_MAX_UNKNOWN_FIELDS_TOTAL) {
    throw new SomaResourceLockError([
      issue('unbounded-extension', path, 'Too many unknown resource lock fields in total')
    ])
  }

  const result: UnknownRecord = {}
  let objectBytes = 0
  for (const key of keys) {
    assertSafeUnknownKey(key, path)
    const canonical = canonicalizeUnknownValue(value[key], [...path, key], 0, state)
    const encoded = JSON.stringify(canonical)
    if (encoded === undefined) {
      throw new SomaResourceLockError([
        issue('unbounded-extension', [...path, key], 'Resource lock extension is not serializable')
      ])
    }
    const bytes = byteLength(encoded)
    objectBytes += bytes
    if (objectBytes > SOMA_RESOURCE_LOCK_MAX_UNKNOWN_BYTES_PER_OBJECT) {
      throw new SomaResourceLockError([
        issue('unbounded-extension', path, 'Resource lock extension is too large')
      ])
    }
    state.budget.bytes += bytes
    if (state.budget.bytes > SOMA_RESOURCE_LOCK_MAX_UNKNOWN_BYTES_TOTAL) {
      throw new SomaResourceLockError([
        issue('unbounded-extension', path, 'Resource lock extensions are too large in total')
      ])
    }
    result[key] = canonical
  }
  return result
}

const canonicalizeEntry = (
  entry: SomaResourceLockEntry,
  index: number,
  state: UnknownCanonicalizer
): SomaResourceLockEntry => {
  const extras = extractUnknownFields(
    entry as unknown as UnknownRecord,
    ENTRY_KEYS[entry.kind],
    ['resources', index],
    state
  )
  switch (entry.kind) {
    case 'skill':
      return {
        kind: entry.kind,
        id: entry.id,
        version: entry.version,
        contentDigest: entry.contentDigest,
        source: entry.source,
        snapshotId: entry.snapshotId,
        ...extras
      } as SomaResourceLockEntry
    case 'connector':
      return {
        kind: entry.kind,
        id: entry.id,
        version: entry.version,
        toolSchemaHash: entry.toolSchemaHash,
        ...extras
      } as SomaResourceLockEntry
    case 'specialist':
      return {
        kind: entry.kind,
        id: entry.id,
        version: entry.version,
        contentDigest: entry.contentDigest,
        ...extras
      } as SomaResourceLockEntry
    case 'native':
    case 'notebook':
      return {
        kind: entry.kind,
        id: entry.id,
        version: entry.version,
        contentDigest: entry.contentDigest,
        target: entry.target,
        ...extras
      } as SomaResourceLockEntry
  }
}

const compareEntries = (left: SomaResourceLockEntry, right: SomaResourceLockEntry): number =>
  KIND_ORDER[left.kind] - KIND_ORDER[right.kind] || compareText(left.id, right.id)

const canonicalizeLock = (lock: SomaResourceLock): SomaResourceLock => {
  const state: UnknownCanonicalizer = {
    budget: { fields: 0, bytes: 0 },
    stack: new Set()
  }
  const extras = extractUnknownFields(lock as unknown as UnknownRecord, ROOT_KEYS, [], state)
  const resources = lock.resources
    .map((entry, index) => canonicalizeEntry(entry, index, state))
    .sort(compareEntries)
  return {
    schemaVersion: lock.schemaVersion,
    ...(lock.caseId ? { caseId: lock.caseId } : {}),
    ...(lock.caseVersion ? { caseVersion: lock.caseVersion } : {}),
    resources,
    ...(lock.resourceRationale ? { resourceRationale: lock.resourceRationale } : {}),
    ...(lock.runtimes
      ? {
          runtimes: lock.runtimes.map((runtime) => ({
            name: runtime.name,
            version: runtime.version,
            target: runtime.target,
            ...(runtime.dependencyLock
              ? {
                  dependencyLock: {
                    path: runtime.dependencyLock.path,
                    sha256: runtime.dependencyLock.sha256
                  }
                }
              : {})
          }))
        }
      : {}),
    ...(lock.modelPolicy
      ? {
          modelPolicy: {
            executionDependency: lock.modelPolicy.executionDependency,
            rationale: lock.modelPolicy.rationale
          }
        }
      : {}),
    ...extras
  } as SomaResourceLock
}

export const parseSomaResourceLock = (input: unknown): SomaResourceLock => {
  assertNoUnsafeKeys(input, [], new Set())
  const parsed = somaResourceLockSchema.safeParse(input)
  if (!parsed.success) throw new SomaResourceLockError(schemaIssues(parsed.error))
  assertUniqueResources(parsed.data.resources)
  return canonicalizeLock(parsed.data)
}

export const safeParseSomaResourceLock = (input: unknown): SomaResourceLockParseResult => {
  try {
    return { ok: true, value: parseSomaResourceLock(input) }
  } catch (error) {
    if (error instanceof SomaResourceLockError) return { ok: false, issues: error.issues }
    throw error
  }
}

export const parseSomaResourceLockYaml = (text: string): SomaResourceLock => {
  if (byteLength(text) > SOMA_RESOURCE_LOCK_MAX_YAML_BYTES) {
    throw new SomaResourceLockError([
      issue('unbounded-extension', [], 'resources.lock.yaml is too large')
    ])
  }
  let input: unknown
  try {
    input = load(text, { filename: SOMA_RESOURCE_LOCK_FILE_NAME, schema: JSON_SCHEMA })
  } catch (error) {
    throw new SomaResourceLockError([
      issue(
        'invalid-yaml',
        [],
        error instanceof Error ? error.message : 'Invalid resources.lock.yaml'
      )
    ])
  }
  return parseSomaResourceLock(input)
}

export const safeParseSomaResourceLockYaml = (text: string): SomaResourceLockParseResult => {
  try {
    return { ok: true, value: parseSomaResourceLockYaml(text) }
  } catch (error) {
    if (error instanceof SomaResourceLockError) return { ok: false, issues: error.issues }
    throw error
  }
}

export const serializeSomaResourceLock = (lock: SomaResourceLock): string => {
  const canonical = parseSomaResourceLock(lock)
  return dump(canonical, {
    schema: JSON_SCHEMA,
    noRefs: true,
    lineWidth: -1,
    indent: 2,
    quotingType: '"',
    forceQuotes: false,
    sortKeys: false
  })
}

const schemaFingerprint = (entry: SomaResourceLockEntry): string => {
  switch (entry.kind) {
    case 'skill':
    case 'specialist':
      return entry.contentDigest
    case 'connector':
      return entry.toolSchemaHash
    case 'native':
    case 'notebook':
      return `${entry.contentDigest}:${entry.target}`
  }
}

const catalogEntries = (
  catalog: SomaResourceLock | readonly SomaResourceLockEntry[]
): readonly SomaResourceLockEntry[] =>
  Array.isArray(catalog)
    ? (catalog as readonly SomaResourceLockEntry[])
    : (catalog as SomaResourceLock).resources

export const compareSomaResourceLock = (
  projectLock: SomaResourceLock | readonly SomaResourceLockEntry[],
  availableCatalog: SomaResourceLock | readonly SomaResourceLockEntry[]
): SomaResourceLockCompatibility => {
  const lockedEntries = [...catalogEntries(projectLock)].sort(compareEntries)
  const availableEntries = [...catalogEntries(availableCatalog)].sort(compareEntries)
  assertUniqueResources(lockedEntries)
  assertUniqueResources(availableEntries)

  const availableByKey = new Map(
    availableEntries.map((entry) => [resourceKey(entry), entry] as const)
  )
  const findAvailable = (locked: SomaResourceLockEntry): SomaResourceLockEntry | undefined => {
    const exact = availableByKey.get(resourceKey(locked))
    if (exact) return exact
    if (locked.kind !== 'skill') return undefined
    const aliasMatches = availableEntries.filter(
      (entry): entry is Extract<SomaResourceLockEntry, { kind: 'skill' }> =>
        entry.kind === 'skill' && somaSkillIdsMatch(locked.id, entry.id)
    )
    if (aliasMatches.length === 1) return aliasMatches[0]
    const sameSource = aliasMatches.filter((entry) => entry.source === locked.source)
    return sameSource.length === 1 ? sameSource[0] : undefined
  }
  const missing: SomaResourceLockEntry[] = []
  const versionMismatch: SomaResourceLockMismatch[] = []
  const schemaMismatch: SomaResourceLockMismatch[] = []
  const matched: SomaResourceLockEntry[] = []

  for (const locked of lockedEntries) {
    const available = findAvailable(locked)
    if (!available) {
      missing.push(locked)
      continue
    }
    const versionMatches = locked.version === available.version
    const schemaMatches = schemaFingerprint(locked) === schemaFingerprint(available)
    if (!versionMatches) versionMismatch.push({ locked, available })
    if (!schemaMatches) schemaMismatch.push({ locked, available })
    if (versionMatches && schemaMatches) matched.push(locked)
  }

  return {
    compatible: missing.length === 0 && versionMismatch.length === 0 && schemaMismatch.length === 0,
    missing,
    versionMismatch,
    schemaMismatch,
    matched,
    checked: lockedEntries.length
  }
}
