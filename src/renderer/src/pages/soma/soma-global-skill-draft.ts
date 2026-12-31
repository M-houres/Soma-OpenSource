import type { ResearchSourceReference } from '../../../../shared/session-message-contract'

export type SomaGlobalSkillDraftIntent = {
  requestId: number
  skillId?: string
  skillName?: string
  specialistId?: string
  leadText?: string
  source?: ResearchSourceReference
}

let nextRequestId = 0
let pendingIntent: SomaGlobalSkillDraftIntent | undefined

// The resource catalog cannot create a Project just to stage a Skill. This in-memory handoff is
// consumed by the native composer after it opens the global research draft; the first real send
// remains the only operation that creates or reuses "My research".
export const queueSomaGlobalSkillDraft = (input: {
  id?: string
  name?: string
  specialistId?: string
  leadText?: string
  source?: ResearchSourceReference
}): SomaGlobalSkillDraftIntent => {
  const leadText = input.leadText?.trim()
  const skillId = input.id?.trim()
  const skillName = input.name?.trim()
  const specialistId = input.specialistId?.trim()
  const intent = {
    requestId: ++nextRequestId,
    ...(skillId ? { skillId } : {}),
    ...(skillId && skillName ? { skillName } : {}),
    ...(specialistId ? { specialistId } : {}),
    ...(leadText ? { leadText } : {}),
    ...(input.source ? { source: { ...input.source } } : {})
  }
  pendingIntent = intent
  return intent
}

export const peekSomaGlobalSkillDraft = (): SomaGlobalSkillDraftIntent | undefined => pendingIntent

export const consumeSomaGlobalSkillDraft = (
  expectedRequestId?: number
): SomaGlobalSkillDraftIntent | undefined => {
  if (!pendingIntent) return undefined
  if (expectedRequestId !== undefined && pendingIntent.requestId !== expectedRequestId) {
    return undefined
  }
  const consumed = pendingIntent
  pendingIntent = undefined
  return consumed
}

export const cancelSomaGlobalSkillDraft = (expectedRequestId: number): void => {
  if (pendingIntent?.requestId === expectedRequestId) pendingIntent = undefined
}

export const resetSomaGlobalSkillDraftForTests = (): void => {
  nextRequestId = 0
  pendingIntent = undefined
}
