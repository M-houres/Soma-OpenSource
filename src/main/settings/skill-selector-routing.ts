import { SOMA_SKILL_ROUTING_RANKING } from '../../shared/soma-feature-switches'
import { CONNECTOR_CATALOG } from '../connectors/catalog'
import { skillRoutingGroupLookup, type SkillRoutingIndex } from './skill-routing-index'
import { rankSkillCandidates, type SkillRankingContext } from './skill-ranking'

export type SkillSelectorCandidate = {
  name: string
  displayName?: string
  description: string
  path: string
  source?: 'connector'
}

export type SkillSelectorInput = Pick<SkillSelectorCandidate, 'name' | 'path'>

export type SkillSelectorCatalogOptions<T extends SkillSelectorCandidate> = {
  text?: string
  ranking?: boolean
  routingIndex?: SkillRoutingIndex
  context?: SkillRankingContext<T>
}

const MAX_CANDIDATES = 128
const MAX_NAME_BYTES = 128
const MAX_DESCRIPTION_BYTES = 2 * 1024
const MAX_CATALOG_BYTES = 256 * 1024

const compactDescription = (description: string): string => description.replace(/\s+/g, ' ').trim()

export const boundedSkillSelectorCatalog = <T extends SkillSelectorCandidate>(
  catalog: T[],
  options: SkillSelectorCatalogOptions<T> = {}
): T[] => {
  const ranking = options.ranking ?? SOMA_SKILL_ROUTING_RANKING
  const eligible = ranking
    ? catalog.filter((original) => {
        // Connector Skills are reachable through explicit mention or runtime injection only. If
        // they entered the ranked pool they would occupy the 128 Skill slots the classifier sees.
        if (original.source === 'connector') return false
        const description = compactDescription(original.description)
        return (
          Boolean(original.name) &&
          Buffer.byteLength(original.name, 'utf8') <= MAX_NAME_BYTES &&
          Buffer.byteLength(description, 'utf8') <= MAX_DESCRIPTION_BYTES
        )
      })
    : catalog
  const candidates = ranking
    ? rankSkillCandidates(eligible, options.text ?? '', {
        ...(options.context
          ? { context: options.context }
          : options.routingIndex
            ? { context: { groupFor: skillRoutingGroupLookup(options.routingIndex) } }
            : {})
      })
    : catalog
  const bounded: T[] = []
  let catalogBytes = 2
  for (const original of candidates) {
    if (bounded.length === MAX_CANDIDATES) break
    const description = compactDescription(original.description)
    if (
      !original.name ||
      Buffer.byteLength(original.name, 'utf8') > MAX_NAME_BYTES ||
      Buffer.byteLength(description, 'utf8') > MAX_DESCRIPTION_BYTES
    ) {
      continue
    }
    const candidate =
      description === original.description ? original : ({ ...original, description } as T)
    const projectedBytes = Buffer.byteLength(
      JSON.stringify({ name: candidate.name, description: candidate.description }),
      'utf8'
    )
    if (catalogBytes + projectedBytes + 1 > MAX_CATALOG_BYTES) continue
    catalogBytes += projectedBytes + 1
    bounded.push(candidate)
  }
  return bounded
}

const normalize = (value: string): string =>
  value.normalize('NFKC').toLowerCase().replace(/[-_]+/g, ' ')

const escapeRegExp = (value: string): string => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

// Users name the database or product a Connector fronts (PubChem, not "chemistry"). Only source
// names that identify exactly one Connector qualify, so shared sources cannot resolve ambiguously.
const connectorSourceAliases: ReadonlyMap<string, readonly string[]> = (() => {
  const counts = new Map<string, number>()
  for (const connector of CONNECTOR_CATALOG) {
    for (const source of connector.sources ?? []) {
      const alias = normalize(source).trim()
      if (alias) counts.set(alias, (counts.get(alias) ?? 0) + 1)
    }
  }
  const byConnector = new Map<string, readonly string[]>()
  for (const connector of CONNECTOR_CATALOG) {
    const aliases: string[] = []
    for (const source of connector.sources ?? []) {
      const alias = normalize(source).trim()
      if (alias.length < 4 || counts.get(alias) !== 1) continue
      aliases.push(alias)
    }
    if (aliases.length > 0) byConnector.set(normalize(connector.id).trim(), aliases)
  }
  return byConnector
})()

const connectorAliasesFor = (name: string): string[] => {
  const normalized = normalize(name).trim()
  if (!normalized.startsWith('mcp ')) return []
  const aliases = [normalized]
  const connectorName = normalized.slice('mcp '.length).trim()
  if (connectorName.length >= 4) aliases.push(connectorName)
  for (const alias of connectorSourceAliases.get(connectorName) ?? []) {
    if (!aliases.includes(alias)) aliases.push(alias)
  }
  return aliases
}

// Exact connector Skill names (the familiar name without `mcp-`, or a source that fronts only that
// Connector) need no model inference. This always runs on the unfiltered catalog: ranked pools drop
// connector entries, so filtering first would make them unreachable. Ordinary Skill names still use
// semantic routing because words such as "research" are often request content, not a selection.
// ASCII guards prevent substring matches.
export const selectExplicitConnectorSkills = <T extends SkillSelectorCandidate>(
  text: string,
  catalog: T[]
): SkillSelectorInput[] => {
  const normalizedText = normalize(text)
  const selected: SkillSelectorInput[] = []
  for (const candidate of catalog) {
    if (candidate.source !== 'connector') continue
    const matches = connectorAliasesFor(candidate.name).some((alias) => {
      if (!alias) return false
      return new RegExp(`(?:^|[^a-z0-9])${escapeRegExp(alias)}(?:$|[^a-z0-9])`, 'i').test(
        normalizedText
      )
    })
    if (!matches) continue
    selected.push({ name: candidate.name, path: candidate.path })
    if (selected.length === 3) break
  }
  return selected
}

export const renderSkillSelectorCatalog = (
  catalog: SkillSelectorCandidate[],
  options: { includeDisplayNames?: boolean } = {}
): string => {
  const includeDisplayNames = options.includeDisplayNames ?? SOMA_SKILL_ROUTING_RANKING
  return JSON.stringify(
    catalog.map(({ name, displayName, description }) =>
      includeDisplayNames && displayName
        ? { name, displayName, description }
        : { name, description }
    )
  )
}

export const resolveSelectedSkills = <T extends SkillSelectorCandidate>(
  requested: unknown[],
  catalog: T[]
): SkillSelectorInput[] => {
  const byName = new Map(catalog.map((candidate) => [candidate.name, candidate] as const))
  const selected: SkillSelectorInput[] = []
  const seen = new Set<string>()
  for (const name of requested) {
    if (typeof name !== 'string' || seen.has(name)) continue
    const candidate = byName.get(name)
    if (!candidate) continue
    seen.add(name)
    selected.push({ name: candidate.name, path: candidate.path })
    if (selected.length === 3) break
  }
  return selected
}
