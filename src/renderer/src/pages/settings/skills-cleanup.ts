import type { SkillView } from '../../../../shared/settings'

export type SkillCleanupCandidate = {
  key: string
  skill: SkillView
  blockedReason?: string
}

export const skillCleanupKey = (
  skill: Pick<SkillView, 'id' | 'source' | 'directoryName' | 'catalogEntryKey'>
): string => skill.catalogEntryKey ?? `${skill.source}:${skill.id}:${skill.directoryName ?? ''}`
