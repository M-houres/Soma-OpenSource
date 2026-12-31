import { OLD_TO_NEW } from './soma-skill-id-aliases.generated'

const currentByLegacy = new Map<string, string>()
const legacyIdsByCurrent = new Map<string, readonly string[]>()
for (const [legacyId, currentId] of Object.entries(OLD_TO_NEW)) {
  currentByLegacy.set(legacyId.toLocaleLowerCase(), currentId.toLocaleLowerCase())
  const normalizedCurrent = currentId.toLocaleLowerCase()
  const ids = legacyIdsByCurrent.get(normalizedCurrent)
  legacyIdsByCurrent.set(
    normalizedCurrent,
    ids === undefined ? [legacyId.toLocaleLowerCase()] : [...ids, legacyId.toLocaleLowerCase()]
  )
}

// A profile can outlive a Skill rename. Runtime catalog adapters expose every known spelling as an
// alias so persisted selections resolve against the currently installed copy instead of silently
// disappearing from the Specialist's effective capability list.
export const somaSkillIdAliases = (value: string): readonly string[] => {
  const trimmed = value.trim()
  if (!trimmed) return []
  const baseId = trimmed.replace(/^imported-/iu, '').toLocaleLowerCase()
  const currentId = currentByLegacy.get(baseId) ?? baseId
  const aliases = new Set([trimmed, baseId, currentId])
  for (const legacyId of legacyIdsByCurrent.get(currentId) ?? []) aliases.add(legacyId)
  return [...aliases]
}

// Two ids that name the same installed Skill can differ by source prefix, case, or a retired
// rename. Every admission boundary must agree on that identity; comparing raw strings made the
// preflight accept an id that the runtime later failed to resolve.
export const somaSkillIdsMatch = (left: string, right: string): boolean => {
  const leftAliases = new Set(
    somaSkillIdAliases(left).map((alias) => alias.toLocaleLowerCase('en-US'))
  )
  if (leftAliases.size === 0) return false
  return somaSkillIdAliases(right).some((alias) =>
    leftAliases.has(alias.toLocaleLowerCase('en-US'))
  )
}

// Runtime projections are keyed by the current public id. Retired ids (for example the legacy
// `codar-*` marketplace ids) must be rewritten before a Skill directory is created, otherwise the
// retired brand leaks into the projected directory and SKILL.md frontmatter.
export const canonicalSomaSkillId = (value: string): string => {
  const trimmed = value.trim()
  const baseId = trimmed.replace(/^imported-/iu, '').toLocaleLowerCase()
  // Only a known rename changes the identity. Local prefixes such as `imported-` are meaningful
  // installation addresses and must survive for Skills that were never renamed.
  return currentByLegacy.get(baseId) ?? trimmed
}
