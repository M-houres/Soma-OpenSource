import { canonicalSomaSkillId } from './resource-catalog'
import {
  SOMA_LOCAL_SKILL_ID_SET,
  SOMA_PREINSTALLED_SKILL_ID_SET,
  SOMA_SKILL_GROUP_ID_BY_SKILL_ID,
  type SomaSkillGroupDefinition
} from './soma-skill-group-catalog'

export type SomaSkillGroupMembershipEntry = Readonly<{
  id: string
  groupId?: string
  personal?: boolean
}>

// The packaged groups own the taxonomy. A Skill published after this release may still join the
// group the signed catalog assigned to it, so the library never grows a second "other" shelf.
export const extendSomaSkillGroupsWithMembers = (
  groups: readonly SomaSkillGroupDefinition[],
  entries: readonly SomaSkillGroupMembershipEntry[],
  retiredSkillIds: Iterable<string> = []
): readonly SomaSkillGroupDefinition[] => {
  const groupIds = new Set(groups.map((group) => group.id))
  // The signed catalog can retire a Skill without removing it from the marketplace. Adding every
  // catalog entry back into its old group would undo that retirement and inflate the package count.
  const retired = new Set(Array.from(retiredSkillIds, canonicalSomaSkillId))
  const members = new Map(
    groups.map((group) => [group.id, group.skillIds.map((id) => canonicalSomaSkillId(id))] as const)
  )
  const seen = new Map([...members].map(([groupId, ids]) => [groupId, new Set(ids)] as const))
  let changed = false
  for (const entry of entries) {
    if (entry.personal) continue
    const id = canonicalSomaSkillId(entry.id)
    if (retired.has(id)) continue
    const declaredGroupId = entry.groupId && groupIds.has(entry.groupId) ? entry.groupId : undefined
    const groupId = SOMA_SKILL_GROUP_ID_BY_SKILL_ID.get(id) ?? declaredGroupId
    if (!groupId) continue
    const groupMembers = members.get(groupId)
    const groupSeen = seen.get(groupId)
    if (!groupMembers || !groupSeen || groupSeen.has(id)) continue
    groupSeen.add(id)
    groupMembers.push(id)
    changed = true
  }
  if (!changed) return groups
  return groups.map((group) => {
    const ids = members.get(group.id)!
    if (
      ids.length === group.skillIds.length &&
      ids.every((id, index) => id === group.skillIds[index])
    )
      return group
    const local = ids.filter((id) => SOMA_LOCAL_SKILL_ID_SET.has(id)).length
    return {
      ...group,
      skillIds: ids,
      count: ids.length,
      local,
      cloud: ids.length - local,
      preinstalled: ids.filter((id) => SOMA_PREINSTALLED_SKILL_ID_SET.has(id)).length
    }
  })
}
