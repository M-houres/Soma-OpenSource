import { readFileSync } from 'node:fs'
import { basename, dirname, join, resolve } from 'node:path'

import { runtimeMetadataIfConfigured } from '../runtime-metadata'
import { toUnpackedAsarPath } from '../skills/resource-path'
import type { SkillRankingGroup } from './skill-ranking'

export type SkillRoutingIndexGroup = {
  id: string
  name: string
  category?: string
  keywords?: readonly string[]
  skillIds: readonly string[]
}

export type SkillRoutingIndex = {
  version: number
  source?: string
  generatedAt?: string
  groups: readonly SkillRoutingIndexGroup[]
}

export const EMPTY_SKILL_ROUTING_INDEX: SkillRoutingIndex = { version: 1, groups: [] }

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const stringArray = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((entry): entry is string => typeof entry === 'string') : []

export const parseSkillRoutingIndex = (value: unknown): SkillRoutingIndex => {
  if (!isRecord(value) || !Array.isArray(value.groups)) return EMPTY_SKILL_ROUTING_INDEX
  const groups: SkillRoutingIndexGroup[] = []
  for (const entry of value.groups) {
    if (!isRecord(entry)) continue
    if (typeof entry.id !== 'string' || typeof entry.name !== 'string') continue
    const skillIds = stringArray(entry.skillIds)
    if (skillIds.length === 0) continue
    groups.push({
      id: entry.id,
      name: entry.name,
      ...(typeof entry.category === 'string' ? { category: entry.category } : {}),
      ...(Array.isArray(entry.keywords) ? { keywords: stringArray(entry.keywords) } : {}),
      skillIds
    })
  }
  return {
    version: typeof value.version === 'number' ? value.version : 1,
    ...(typeof value.source === 'string' ? { source: value.source } : {}),
    ...(typeof value.generatedAt === 'string' ? { generatedAt: value.generatedAt } : {}),
    groups
  }
}

const cache = new Map<string, SkillRoutingIndex>()

export const loadSkillRoutingIndex = (filePath: string | undefined): SkillRoutingIndex => {
  if (!filePath) return EMPTY_SKILL_ROUTING_INDEX
  const absolutePath = resolve(filePath)
  const cached = cache.get(absolutePath)
  if (cached) return cached
  let index = EMPTY_SKILL_ROUTING_INDEX
  try {
    index = parseSkillRoutingIndex(JSON.parse(readFileSync(absolutePath, 'utf8')) as unknown)
  } catch {
    index = EMPTY_SKILL_ROUTING_INDEX
  }
  cache.set(absolutePath, index)
  return index
}

// Mirrors resolveBundledSkillsRoot so dev (no asar) and packaged (asar.unpacked) both resolve.
export const skillRoutingIndexPath = (applicationPath: string): string =>
  toUnpackedAsarPath(join(applicationPath, 'resources', 'skills', 'routing-index.json'))

let bundledIndex: SkillRoutingIndex | undefined

// Resolved once per process. Plain-Node hosts without runtime metadata degrade to the empty index,
// which keeps ranking byte-identical to the unindexed behavior.
export const bundledSkillRoutingIndex = (): SkillRoutingIndex => {
  if (!bundledIndex) {
    const metadata = runtimeMetadataIfConfigured()
    bundledIndex = loadSkillRoutingIndex(
      metadata ? skillRoutingIndexPath(metadata.applicationPath) : undefined
    )
  }
  return bundledIndex
}

const selectorSkillId = (candidate: { name: string; path?: string }): string => {
  if (!candidate.path) return candidate.name
  const directory = basename(dirname(candidate.path))
  return directory.startsWith('os-') ? directory.slice('os-'.length) : directory
}

type SkillRoutingGroupLookup = (candidate: {
  name: string
  path?: string
}) => SkillRankingGroup | undefined

// The selector calls the classifier for every candidate, so reuse one lookup per index object.
const lookupCache = new WeakMap<SkillRoutingIndex, SkillRoutingGroupLookup>()

export const skillRoutingGroupLookup = (index: SkillRoutingIndex): SkillRoutingGroupLookup => {
  const cached = lookupCache.get(index)
  if (cached) return cached
  const groupsBySkillId = new Map<string, SkillRankingGroup>()
  for (const group of index.groups) {
    // One shared value per group lets the ranker cache its normalized name and keywords.
    const groupValue: SkillRankingGroup = { name: group.name, keywords: group.keywords }
    for (const skillId of group.skillIds) {
      if (groupsBySkillId.has(skillId)) continue
      groupsBySkillId.set(skillId, groupValue)
    }
  }
  const lookup = (candidate: { name: string; path?: string }): SkillRankingGroup | undefined =>
    groupsBySkillId.get(selectorSkillId(candidate))
  lookupCache.set(index, lookup)
  return lookup
}
