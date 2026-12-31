import { z } from 'zod'

export const SESSION_GOAL_OBJECTIVE_MAX_LENGTH = 4000
export const SESSION_GOAL_TEXT_MAX_LENGTH = 2000
export const SESSION_GOAL_COMPLETION_MAX_CRITERIA = 32

export const SESSION_GOAL_STATUSES = ['active', 'completed', 'cancelled'] as const

export type SessionGoalStatus = (typeof SESSION_GOAL_STATUSES)[number]

export type SessionGoal = {
  objective: string
  successCriteria?: string
  constraints?: string
  status: SessionGoalStatus
  completion?: SessionGoalCompletion
  createdAt: number
  updatedAt: number
}

export type SessionGoalContext = Pick<SessionGoal, 'objective' | 'successCriteria' | 'constraints'>

export const sessionGoalContextSchema = z
  .object({
    objective: z.string().trim().min(1).max(SESSION_GOAL_OBJECTIVE_MAX_LENGTH),
    successCriteria: z.string().trim().min(1).max(SESSION_GOAL_TEXT_MAX_LENGTH).optional(),
    constraints: z.string().trim().min(1).max(SESSION_GOAL_TEXT_MAX_LENGTH).optional()
  })
  .strict()

export type SessionGoalCriterionVerification = {
  criterion: string
  evidence: string
}

export type SessionGoalCompletion = {
  verifiedAt: number
  criteria: SessionGoalCriterionVerification[]
}

const normalizeText = (value: unknown, maxLength: number): string | undefined => {
  if (typeof value !== 'string') return undefined
  const trimmed = value.trim()
  return trimmed.length > 0 && trimmed.length <= maxLength ? trimmed : undefined
}

const normalizeTimestamp = (value: unknown): number | undefined =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : undefined

const normalizeCriterionText = (value: unknown): string | undefined => {
  if (typeof value !== 'string') return undefined
  const trimmed = value.trim()
  return trimmed.length <= SESSION_GOAL_TEXT_MAX_LENGTH ? trimmed : undefined
}

const sanitizeCompletion = (value: unknown): SessionGoalCompletion | undefined => {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return undefined
  const record = value as Record<string, unknown>
  const verifiedAt = normalizeTimestamp(record.verifiedAt)
  if (verifiedAt === undefined || !Array.isArray(record.criteria)) return undefined
  if (
    record.criteria.length === 0 ||
    record.criteria.length > SESSION_GOAL_COMPLETION_MAX_CRITERIA
  ) {
    return undefined
  }

  const criteria: SessionGoalCriterionVerification[] = []
  for (const item of record.criteria) {
    if (typeof item !== 'object' || item === null || Array.isArray(item)) return undefined
    const entry = item as Record<string, unknown>
    const criterion = normalizeCriterionText(entry.criterion)
    const evidence = normalizeCriterionText(entry.evidence)
    if (criterion === undefined || !evidence) return undefined
    criteria.push({ criterion, evidence })
  }

  return { verifiedAt, criteria }
}

/**
 * Splits free-form success criteria into verifiable items. Newlines are the primary
 * separator; semicolons are accepted because users commonly type criteria inline.
 */
export const parseSessionGoalCriteria = (successCriteria: string | undefined): string[] => {
  if (!successCriteria) return []
  const seen = new Set<string>()
  const criteria: string[] = []
  for (const raw of successCriteria.split(/\r?\n|[;\uFF1B]/u)) {
    const criterion = raw
      .trim()
      .replace(/^(?:[-*\u2022]|\(?\d+[.)\u3001])\s*/u, '')
      .trim()
    if (!criterion || seen.has(criterion)) continue
    seen.add(criterion)
    criteria.push(criterion)
    if (criteria.length >= SESSION_GOAL_COMPLETION_MAX_CRITERIA) break
  }
  return criteria
}

export const sanitizeSessionGoalContext = (value: unknown): SessionGoalContext | undefined => {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return undefined
  const record = value as Record<string, unknown>
  const objective = normalizeText(record.objective, SESSION_GOAL_OBJECTIVE_MAX_LENGTH)
  if (!objective) return undefined
  const successCriteria = normalizeText(record.successCriteria, SESSION_GOAL_TEXT_MAX_LENGTH)
  const constraints = normalizeText(record.constraints, SESSION_GOAL_TEXT_MAX_LENGTH)
  return {
    objective,
    ...(successCriteria ? { successCriteria } : {}),
    ...(constraints ? { constraints } : {})
  }
}

export const sanitizeSessionGoal = (value: unknown): SessionGoal | undefined => {
  const context = sanitizeSessionGoalContext(value)
  if (!context || typeof value !== 'object' || value === null) return undefined
  const record = value as Record<string, unknown>
  const status = SESSION_GOAL_STATUSES.includes(record.status as SessionGoalStatus)
    ? (record.status as SessionGoalStatus)
    : 'active'
  const createdAt = normalizeTimestamp(record.createdAt)
  const updatedAt = normalizeTimestamp(record.updatedAt)
  if (createdAt === undefined || updatedAt === undefined) return undefined
  const completion = sanitizeCompletion(record.completion)
  return { ...context, status, ...(completion ? { completion } : {}), createdAt, updatedAt }
}

export const sessionGoalContext = (
  goal: SessionGoal | undefined
): SessionGoalContext | undefined =>
  goal?.status === 'active'
    ? {
        objective: goal.objective,
        ...(goal.successCriteria ? { successCriteria: goal.successCriteria } : {}),
        ...(goal.constraints ? { constraints: goal.constraints } : {})
      }
    : undefined
