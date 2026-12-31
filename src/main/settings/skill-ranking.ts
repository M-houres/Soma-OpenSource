export type SkillRankingCandidate = {
  name: string
  displayName?: string
  description: string
  path?: string
}

export type SkillRankingGroup = {
  name?: string
  keywords?: readonly string[]
}

export type SkillRankingContext<T extends SkillRankingCandidate = SkillRankingCandidate> = {
  groupFor?: (candidate: T) => SkillRankingGroup | undefined
  priorityFor?: (candidate: T) => number | undefined
}

export type SkillRankingOptions<T extends SkillRankingCandidate = SkillRankingCandidate> = {
  limit?: number
  context?: SkillRankingContext<T>
}

export type SkillRankingQuery = {
  normalized: string
  terms: readonly string[]
  // The group-keyword loop probes every term, so prepared queries carry a set for O(1) lookups.
  termSet?: ReadonlySet<string>
}

export const SKILL_RANKING_MAX_CANDIDATES = 128

export const SKILL_RANKING_SCORE = {
  nameExact: 1_000,
  namePrefix: 400,
  nameContains: 250,
  descriptionContains: 60,
  descriptionTermBonus: 25,
  descriptionTermBonusCap: 5,
  groupNameHit: 120,
  groupKeywordHit: 40,
  curatedPriorityDivisor: 10
} as const

const NORMALIZE_CACHE_LIMIT = 4096
const normalizeCache = new Map<string, string>()

// Matches the selector's existing normalization: NFKC, lower case, hyphens and underscores to
// spaces. Catalogs are rebuilt every turn but reuse the same manifest strings, so a bounded content
// cache keeps repeat turns from re-normalizing every Skill description.
export const normalizeSkillRankingText = (value: string): string => {
  const cached = normalizeCache.get(value)
  if (cached !== undefined) return cached
  const normalized = value
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[-_\s]+/g, ' ')
    .trim()
  if (normalizeCache.size >= NORMALIZE_CACHE_LIMIT) normalizeCache.clear()
  normalizeCache.set(value, normalized)
  return normalized
}

// Matches the installed-Skill search tokenizer: punctuation is erased, terms shorter than two
// characters are dropped, and Han terms of three or more characters contribute every bigram.
export const skillRankingTerms = (text: string): string[] => {
  const normalized = text
    .normalize('NFKC')
    .toLocaleLowerCase('en')
    .replace(/[_./\\-]+/g, ' ')
    .replace(/[^\p{L}\p{N}+#]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  const terms = new Set(normalized.split(' ').filter((term) => term.length >= 2))
  for (const term of [...terms]) {
    if (!/\p{Script=Han}/u.test(term) || term.length < 3) continue
    for (let index = 0; index < term.length - 1; index += 1) {
      terms.add(term.slice(index, index + 2))
    }
  }
  return [...terms]
}

export const prepareSkillRankingQuery = (text: string): SkillRankingQuery => {
  const terms = skillRankingTerms(text)
  return { normalized: normalizeSkillRankingText(text), terms, termSet: new Set(terms) }
}

const nameMatchScore = (name: string, needle: string): number => {
  if (!needle) return 0
  if (name === needle) return SKILL_RANKING_SCORE.nameExact
  if (name.startsWith(needle)) return SKILL_RANKING_SCORE.namePrefix
  if (name.includes(needle)) return SKILL_RANKING_SCORE.nameContains
  return 0
}

const groupNameScore = (groupName: string, query: string, terms: readonly string[]): number => {
  if (!groupName) return 0
  if (query.includes(groupName)) return SKILL_RANKING_SCORE.groupNameHit
  for (const term of terms) {
    if (term.length < 2) continue
    if (groupName.includes(term) || term.includes(groupName)) {
      return SKILL_RANKING_SCORE.groupNameHit
    }
  }
  return 0
}

// Groups are shared by every member Skill; normalize each group once instead of once per candidate.
const normalizedGroupCache = new WeakMap<
  SkillRankingGroup,
  { name: string; keywords: readonly string[] }
>()

const normalizedGroupPresentation = (
  group: SkillRankingGroup
): { name: string; keywords: readonly string[] } => {
  const cached = normalizedGroupCache.get(group)
  if (cached) return cached
  const presentation = {
    name: normalizeSkillRankingText(group.name ?? ''),
    keywords: (group.keywords ?? []).map(normalizeSkillRankingText).filter(Boolean)
  }
  normalizedGroupCache.set(group, presentation)
  return presentation
}

export function scoreSkillCandidate<T extends SkillRankingCandidate>(
  candidate: T,
  text: string,
  context?: SkillRankingContext<T>
): number
export function scoreSkillCandidate<T extends SkillRankingCandidate>(
  candidate: T,
  query: SkillRankingQuery,
  context?: SkillRankingContext<T>
): number
export function scoreSkillCandidate<T extends SkillRankingCandidate>(
  candidate: T,
  queryOrText: string | SkillRankingQuery,
  context?: SkillRankingContext<T>
): number {
  const query =
    typeof queryOrText === 'string' ? prepareSkillRankingQuery(queryOrText) : queryOrText
  if (!query.normalized) return 0
  const name = normalizeSkillRankingText(candidate.name)
  const displayName = normalizeSkillRankingText(candidate.displayName ?? '')
  const description = normalizeSkillRankingText(candidate.description)
  const terms = query.terms
  const termSet = query.termSet ?? new Set(terms)

  let score = Math.max(
    nameMatchScore(name, query.normalized),
    nameMatchScore(displayName, query.normalized)
  )
  for (const term of terms) {
    score = Math.max(score, nameMatchScore(name, term), nameMatchScore(displayName, term))
  }

  const matchedDescriptionTerms = terms.filter((term) => description.includes(term)).length
  if ((query.normalized && description.includes(query.normalized)) || matchedDescriptionTerms > 0) {
    const extraTerms = Math.min(
      Math.max(matchedDescriptionTerms - 1, 0),
      SKILL_RANKING_SCORE.descriptionTermBonusCap
    )
    score +=
      SKILL_RANKING_SCORE.descriptionContains +
      extraTerms * SKILL_RANKING_SCORE.descriptionTermBonus
  }

  const group = context?.groupFor?.(candidate)
  if (group) {
    const presentation = normalizedGroupPresentation(group)
    score += groupNameScore(presentation.name, query.normalized, terms)
    for (const keyword of presentation.keywords) {
      if (query.normalized.includes(keyword) || termSet.has(keyword)) {
        score += SKILL_RANKING_SCORE.groupKeywordHit
      }
    }
  }

  const priority = context?.priorityFor?.(candidate)
  if (priority !== undefined && Number.isFinite(priority)) {
    score += Math.trunc(priority / SKILL_RANKING_SCORE.curatedPriorityDivisor)
  }

  return score
}

export const rankSkillCandidates = <T extends SkillRankingCandidate>(
  catalog: readonly T[],
  text: string,
  options?: SkillRankingOptions<T>
): T[] => {
  const limit = options?.limit ?? SKILL_RANKING_MAX_CANDIDATES
  const query = prepareSkillRankingQuery(text)
  if (catalog.length <= limit || !query.normalized) return catalog.slice()

  const scored = catalog.map((candidate) => ({
    candidate,
    score: scoreSkillCandidate(candidate, query, options?.context)
  }))
  scored.sort(
    (left, right) =>
      right.score - left.score ||
      left.candidate.name.localeCompare(right.candidate.name, 'en') ||
      (left.candidate.path ?? '').localeCompare(right.candidate.path ?? '', 'en')
  )
  return scored.slice(0, limit).map(({ candidate }) => candidate)
}
