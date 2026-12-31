import { createLogger } from '@aipoch/diagnostics/node'

import { SessionSuggestionState, type SomaResourceType } from './suggestion-state'
import type { DatabaseAccessPath } from '../../shared/soma-database-access'
import searchAliasesDocument from '../../../resources/skills/search-aliases.json'
import routingIndexDocument from '../../../resources/skills/routing-index.json'

export type { SomaResourceType } from './suggestion-state'

export type SomaResourceStatus =
  | 'installed'
  | 'not_installed'
  | 'connected'
  | 'not_connected'
  | 'needs_application'
  | 'paid'
  | 'directory_only'

export type SomaDatabaseAccessPath = DatabaseAccessPath

export type SomaResourceEntry = {
  id: string
  type: SomaResourceType
  name: string
  description: string
  status: SomaResourceStatus
  scenarios?: readonly string[]
  priority?: number
  preinstalled?: boolean
  requires?: readonly string[]
  accessPath?: SomaDatabaseAccessPath
  statusHint?: string
}

export type SomaResourceSearchItem = Pick<
  SomaResourceEntry,
  'id' | 'type' | 'name' | 'description' | 'status' | 'accessPath' | 'statusHint'
>

export type SomaResourceSearchRequest = {
  query: string
  type?: SomaResourceType
  limit?: number
}

export type SomaResourceSuggestion = SomaResourceSearchItem & {
  contextLabel: string
}

export type SomaResourceSuggestResult =
  { accepted: true; items: SomaResourceSuggestion[] } | { accepted: false; reason: string }

export const SOMA_RESOURCE_SEARCH_DEFAULT_LIMIT = 8
export const SOMA_RESOURCE_SEARCH_MAX_LIMIT = 20
export const SOMA_RESOURCE_MAX_SUGGESTIONS = 3

// A resource search receives a sentence, not a keyword list. Scoring therefore compares how much of
// the sentence each field covers: a whole-sentence hit beats full token coverage, which beats a
// partial hit, and curated priority only breaks ties in the sort below.
const RESOURCE_NAME_WEIGHT = 10
const RESOURCE_SCENARIO_WEIGHT = 5
const RESOURCE_DESCRIPTION_WEIGHT = 2
const RESOURCE_NAME_PHRASE_BONUS = 40
const RESOURCE_SCENARIO_PHRASE_BONUS = 30
const RESOURCE_DESCRIPTION_PHRASE_BONUS = 6
const RESOURCE_NAME_ENTITY_BONUS = 6
const RESOURCE_TYPE_INTENT_BONUS = 12
const RESOURCE_SUBJECT_WEIGHT = 8

// Conversational Chinese produces cross-boundary bigrams ("帮我", "的临", "和分"). They add noise
// and, in the worst case, match the natural-language example phrases stored in curated scenarios.
const QUERY_STOP_HAN_CHARACTERS = new Set([
  '的',
  '了',
  '和',
  '与',
  '及',
  '或',
  '把',
  '将',
  '给',
  '想',
  '找',
  '帮',
  '我',
  '你',
  '请',
  '做',
  '需',
  '要',
  '吗',
  '呢',
  '吧'
])
// These words say what kind of result is wanted, while the remaining subject tokens say what the
// result should be about. Matching "临床" must outweigh matching the generic word "公开" + "数据".
const GENERIC_RESOURCE_QUERY_TOKENS = new Set([
  '公开',
  '开放',
  '免费',
  '数据',
  '据集',
  '据库',
  '来源'
])

type SearchAliases = { aliases?: Record<string, readonly string[]> }

// Curated synonyms stay in data, not in the scorer: a Skill whose users say 细胞类型注释 should be
// found by that phrasing even when its canonical name says 标记基因.
const resourceAliases: ReadonlyMap<string, string> = (() => {
  const document = searchAliasesDocument as unknown as SearchAliases
  const aliases = new Map<string, string>()
  for (const [id, values] of Object.entries(document.aliases ?? {})) {
    if (!Array.isArray(values)) continue
    const text = values
      .filter((value): value is string => typeof value === 'string')
      .map((value) => value.trim())
      .filter(Boolean)
      .join(' ')
    if (text) aliases.set(id, text)
  }
  return aliases
})()

const hanToken = /\p{Script=Han}/u
const hanRunPattern = /\p{Script=Han}+/gu
// Identifier-like tokens (GEO, PubMed, 16S) stay whole; they name the resource a user asked for.
const wordPattern = /[A-Za-z0-9][A-Za-z0-9+#]*(?:[-.][A-Za-z0-9+#]+)*/gu

const normalizeText = (value: string): string =>
  value.normalize('NFKC').toLowerCase().replace(/[-_]+/g, ' ').replace(/\s+/g, ' ').trim()

const compactText = (value: string): string => value.replace(/[^\p{L}\p{N}+#]+/gu, '')

// A zero-result query still deserves an answer. The routing index already groups every Skill by
// research area, so score those groups before falling back to the fixed starter set. Group text is
// normalized once at module load so the fallback stays cheap enough for every empty search.
type FallbackRoutingGroup = {
  id: string
  skillIds: readonly string[]
  text: string
  compact: string
}

const fallbackRoutingGroups: readonly FallbackRoutingGroup[] = (() => {
  const document = routingIndexDocument as unknown as {
    groups?: ReadonlyArray<{
      id?: unknown
      name?: unknown
      category?: unknown
      keywords?: unknown
      skillIds?: unknown
    }>
  }
  const groups: FallbackRoutingGroup[] = []
  for (const group of document.groups ?? []) {
    if (typeof group.id !== 'string' || !Array.isArray(group.skillIds)) continue
    const skillIds = group.skillIds.filter((id): id is string => typeof id === 'string')
    if (skillIds.length === 0) continue
    const text = normalizeText(
      [
        typeof group.name === 'string' ? group.name : '',
        typeof group.category === 'string' ? group.category : '',
        ...(Array.isArray(group.keywords)
          ? group.keywords.filter((keyword): keyword is string => typeof keyword === 'string')
          : [])
      ].join(' ')
    )
    groups.push({ id: group.id, skillIds, text, compact: compactText(text) })
  }
  return groups
})()

export type SomaResourceFallback = {
  reason: 'starter' | 'group'
  group?: string
  hint: string
}

export type SomaResourceSearchWithFallbackResult = {
  results: SomaResourceSearchItem[]
  fallback?: SomaResourceFallback
}

const RESOURCE_FALLBACK_LIMIT = 3
const RESOURCE_FALLBACK_HINT =
  'No exact match. These are the closest available capabilities; say so before offering them.'
const RESOURCE_FALLBACK_STARTER_IDS = [
  'figure-style',
  'literature-evidence-writing',
  'auto-research-specialist'
] as const

const fallbackLog = createLogger('resource-catalog-fallback')

type ResourceQuery = {
  normalized: string
  compact: string
  tokens: readonly string[]
  entities: readonly string[]
  subjectTokens: readonly string[]
  preferredTypes: readonly SomaResourceType[]
}

// ICU's zh dictionary splits compounds such as 富集/聚类/对接 into single characters, so Han text is
// indexed by character bigram instead of by "word". Bigrams that only occur in filler text simply
// never match and dilute both sides equally.
const prepareResourceQuery = (text: string): ResourceQuery => {
  const normalized = normalizeText(text)
  if (!normalized)
    return {
      normalized: '',
      compact: '',
      tokens: [],
      entities: [],
      subjectTokens: [],
      preferredTypes: []
    }
  const compact = compactText(normalized)
  const tokens = new Set<string>()
  const entities = new Set<string>()
  for (const run of normalized.match(hanRunPattern) ?? []) {
    if (run.length === 1) {
      tokens.add(run)
      continue
    }
    for (let index = 0; index < run.length - 1; index += 1) {
      const token = run.slice(index, index + 2)
      if ([...token].some((character) => QUERY_STOP_HAN_CHARACTERS.has(character))) continue
      tokens.add(token)
    }
  }
  for (const match of normalized.match(wordPattern) ?? []) {
    const token = match.toLowerCase()
    if (token.length < 2 || /^\d+$/u.test(token)) continue
    tokens.add(token)
    if (token.length >= 3) entities.add(token)
  }
  // A lone Han character matches nearly every entry, so it only survives as a single-token query.
  const listed = [...tokens]
  const filtered =
    listed.length > 1
      ? listed.filter((token) => !hanToken.test(token) || token.length >= 2)
      : listed
  const resolved = filtered.length > 0 ? filtered : compact.length >= 2 ? [compact] : []
  const subjectTokens = resolved.filter((token) => !GENERIC_RESOURCE_QUERY_TOKENS.has(token))
  const preferredTypes: SomaResourceType[] = []
  const asksForData = /(?:数据(?:库|源|集)?|公开.{0,6}数据|database|dataset|data source)/iu.test(
    normalized
  )
  const asksForOperation =
    /(?:分析|清洗|建模|统计|处理|可视化|绘图|预测|analy(?:sis|ze)|clean|model|statistic|visual|plot|predict)/iu.test(
      normalized
    )
  if (asksForData && !asksForOperation) preferredTypes.push('database')
  return {
    normalized,
    compact,
    tokens: resolved,
    entities: [...entities],
    subjectTokens,
    preferredTypes
  }
}

const tokenCoverage = (field: string, tokens: readonly string[]): number => {
  if (!field || tokens.length === 0) return 0
  let matched = 0
  for (const token of tokens) if (field.includes(token)) matched += 1
  return matched / tokens.length
}

type PreparedResourceText = {
  name: string
  nameCompact: string
  description: string
  descriptionCompact: string
  scenarios: readonly string[]
  scenarioCompacts: readonly string[]
}

// The bundled catalog is built once and reused for every query, so normalizing each field is
// memoized per entry. Keys are entry objects, so a rebuilt catalog simply misses and recomputes.
const preparedResourceText = new WeakMap<SomaResourceEntry, PreparedResourceText>()

const prepareResourceText = (resource: SomaResourceEntry): PreparedResourceText => {
  const cached = preparedResourceText.get(resource)
  if (cached) return cached
  const alias = resourceAliases.get(resource.id)
  const name = normalizeText(alias ? `${resource.name} ${alias}` : resource.name)
  const description = normalizeText(resource.description)
  const scenarios: string[] = []
  for (const scenario of resource.scenarios ?? []) {
    const normalized = normalizeText(scenario)
    if (normalized) scenarios.push(normalized)
  }
  const prepared: PreparedResourceText = {
    name,
    nameCompact: compactText(name),
    description,
    descriptionCompact: description ? compactText(description) : '',
    scenarios,
    scenarioCompacts: scenarios.map(compactText)
  }
  preparedResourceText.set(resource, prepared)
  return prepared
}

const scoreResource = (resource: SomaResourceEntry, query: ResourceQuery): number => {
  const prepared = prepareResourceText(resource)
  const { name, nameCompact, description, descriptionCompact } = prepared

  let score = tokenCoverage(name, query.tokens) * RESOURCE_NAME_WEIGHT
  if (query.compact && nameCompact.includes(query.compact)) {
    score += RESOURCE_NAME_PHRASE_BONUS
  } else if (query.entities.some((entity) => nameCompact === entity)) {
    // A bare resource name (GEO, PubMed) is strong evidence, but it should not outrank a name that
    // covers the rest of the sentence, so it raises the name score to a floor instead of stacking.
    score = Math.max(score, RESOURCE_NAME_ENTITY_BONUS)
  }

  if (description) {
    score += tokenCoverage(description, query.tokens) * RESOURCE_DESCRIPTION_WEIGHT
    if (query.compact && descriptionCompact.includes(query.compact)) {
      score += RESOURCE_DESCRIPTION_PHRASE_BONUS
    }
  }

  let scenarioCoverage = 0
  let scenarioPhrase = false
  for (let index = 0; index < prepared.scenarios.length; index += 1) {
    scenarioCoverage = Math.max(
      scenarioCoverage,
      tokenCoverage(prepared.scenarios[index]!, query.tokens)
    )
    if (!scenarioPhrase && query.compact) {
      scenarioPhrase = prepared.scenarioCompacts[index]!.includes(query.compact)
    }
  }
  score += scenarioCoverage * RESOURCE_SCENARIO_WEIGHT
  if (scenarioPhrase) score += RESOURCE_SCENARIO_PHRASE_BONUS
  if (query.subjectTokens.length > 0) {
    const subjectText = `${name} ${description} ${prepared.scenarios.join(' ')}`
    score += tokenCoverage(subjectText, query.subjectTokens) * RESOURCE_SUBJECT_WEIGHT
  }
  if (query.preferredTypes.includes(resource.type)) score += RESOURCE_TYPE_INTENT_BONUS
  return score
}

const searchItem = (resource: SomaResourceEntry): SomaResourceSearchItem => ({
  id: resource.id,
  type: resource.type,
  name: resource.name,
  description: resource.description,
  status: resource.status,
  ...(resource.accessPath ? { accessPath: resource.accessPath } : {}),
  ...(resource.statusHint ? { statusHint: resource.statusHint } : {})
})

export const searchSomaResources = (
  catalog: readonly SomaResourceEntry[],
  request: SomaResourceSearchRequest
): SomaResourceSearchItem[] => {
  const query = prepareResourceQuery(request.query)
  if (!query.normalized) return []
  const limit = Math.min(
    Math.max(1, Math.trunc(request.limit ?? SOMA_RESOURCE_SEARCH_DEFAULT_LIMIT)),
    SOMA_RESOURCE_SEARCH_MAX_LIMIT
  )
  return catalog
    .filter((resource) => request.type === undefined || resource.type === request.type)
    .map((resource) => ({ resource, score: scoreResource(resource, query) }))
    .filter(({ score }) => score > 0)
    .sort(
      (left, right) =>
        right.score - left.score ||
        (right.resource.priority ?? 0) - (left.resource.priority ?? 0) ||
        left.resource.name.localeCompare(right.resource.name, 'en') ||
        left.resource.id.localeCompare(right.resource.id, 'en')
    )
    .slice(0, limit)
    .map(({ resource }) => searchItem(resource))
}

const scoreFallbackGroup = (group: FallbackRoutingGroup, query: ResourceQuery): number => {
  let score = 0
  for (const token of query.tokens) {
    if (token.length < 2 || !group.text.includes(token)) continue
    score += token.length >= 3 ? 3 : 2
  }
  if (query.compact && group.compact.includes(query.compact)) score += 20
  return score
}

export const searchSomaResourcesWithFallback = (
  catalog: readonly SomaResourceEntry[],
  request: SomaResourceSearchRequest
): SomaResourceSearchWithFallbackResult => {
  const results = searchSomaResources(catalog, request)
  if (results.length > 0) return { results }

  const query = prepareResourceQuery(request.query)
  const limit = Math.min(
    RESOURCE_FALLBACK_LIMIT,
    Math.max(1, Math.trunc(request.limit ?? SOMA_RESOURCE_SEARCH_DEFAULT_LIMIT))
  )
  const byId = new Map(catalog.map((entry) => [entry.id, entry]))
  const matchesRequestedType = (entry: SomaResourceEntry): boolean =>
    request.type === undefined || entry.type === request.type

  if (query.normalized) {
    // Rank every matching group, not just the top scorer. A group can win on keywords while the
    // caller's catalog (a filtered or partially refreshed one) has none of its members; falling
    // straight to the fixed starter set would hide a slightly weaker but usable group.
    const rankedGroups = fallbackRoutingGroups
      .map((group) => ({ group, score: scoreFallbackGroup(group, query) }))
      .filter(({ score }) => score > 0)
      .sort((left, right) => right.score - left.score)
    for (const { group } of rankedGroups) {
      const seen = new Set<string>()
      const members: Array<{ entry: SomaResourceEntry; order: number; match: number }> = []
      group.skillIds.forEach((id, order) => {
        if (seen.has(id)) return
        const entry = byId.get(id)
        if (!entry || entry.type !== 'skill' || !matchesRequestedType(entry)) return
        seen.add(id)
        members.push({ entry, order, match: scoreResource(entry, query) })
      })
      members.sort(
        (left, right) =>
          Number(right.entry.preinstalled === true) - Number(left.entry.preinstalled === true) ||
          right.match - left.match ||
          (right.entry.priority ?? 0) - (left.entry.priority ?? 0) ||
          left.order - right.order
      )
      const picked = members.slice(0, limit)
      if (picked.length > 0) {
        return {
          results: picked.map(({ entry }) => searchItem(entry)),
          fallback: { reason: 'group', group: group.id, hint: RESOURCE_FALLBACK_HINT }
        }
      }
    }
  }

  const starterResults: SomaResourceSearchItem[] = []
  for (const id of RESOURCE_FALLBACK_STARTER_IDS) {
    if (starterResults.length >= limit) break
    const entry = byId.get(id)
    if (!entry) {
      fallbackLog.warn('fallback starter resource is missing from the catalog', { id })
      continue
    }
    if (entry.type !== 'skill' && entry.type !== 'expert') {
      fallbackLog.warn('fallback starter resource has an unexpected type', { id, type: entry.type })
      continue
    }
    if (!matchesRequestedType(entry)) continue
    starterResults.push(searchItem(entry))
  }
  if (starterResults.length === 0) return { results: starterResults }
  return {
    results: starterResults,
    fallback: { reason: 'starter', hint: RESOURCE_FALLBACK_HINT }
  }
}

const suggestable = (status: SomaResourceStatus): boolean =>
  !['installed', 'connected'].includes(status)

export const suggestSomaResources = (
  catalog: readonly SomaResourceEntry[],
  state: SessionSuggestionState,
  request: {
    type: SomaResourceType
    contextLabel: string
    resourceIds: readonly string[]
  }
): SomaResourceSuggestResult => {
  const contextLabel = request.contextLabel.trim()
  if (!contextLabel) return { accepted: false, reason: 'invalid-request' }
  const ids = [...new Set(request.resourceIds.map((id) => id.trim()).filter(Boolean))]
  if (ids.length === 0 || ids.length > SOMA_RESOURCE_MAX_SUGGESTIONS) {
    return { accepted: false, reason: 'invalid-request' }
  }
  if (ids.length !== request.resourceIds.length) {
    return { accepted: false, reason: 'invalid-request' }
  }

  const byId = new Map(catalog.map((resource) => [resource.id, resource]))
  const selected: SomaResourceEntry[] = []
  for (const id of ids) {
    const resource = byId.get(id)
    if (!resource) return { accepted: false, reason: 'unknown-resource' }
    if (resource.type !== request.type) return { accepted: false, reason: 'type-mismatch' }
    if (!suggestable(resource.status)) {
      return {
        accepted: false,
        reason: resource.status === 'installed' ? 'already-installed' : 'already-connected'
      }
    }
    if (state.isInstalled(resource.type, resource.id)) {
      return { accepted: false, reason: 'already-installed' }
    }
    if (state.isSuggested(resource.type, resource.id)) {
      return { accepted: false, reason: 'already-suggested' }
    }
    if (state.isDismissed(resource.type, resource.id)) {
      return { accepted: false, reason: 'already-dismissed' }
    }
    selected.push(resource)
  }

  for (const resource of selected) state.markSuggested(resource.type, resource.id)
  return {
    accepted: true,
    items: selected.map((resource) => ({ ...searchItem(resource), contextLabel }))
  }
}
