export type ChatSkillSelectorCandidate = {
  name: string
  displayName?: string
  description: string
  path: string
  source?: 'connector'
}

export type ChatSkillSelectorInput = Pick<ChatSkillSelectorCandidate, 'name' | 'path'>
