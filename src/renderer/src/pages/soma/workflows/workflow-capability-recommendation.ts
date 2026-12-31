export type WorkflowRecommendationContext = Readonly<{
  title: string
  description: string
  domain: string
}>

export type WorkflowCapabilityCandidate = Readonly<{
  catalogKey: string
  title: string
  description: string
  domain: string
  subject: string
  direction: string
}>

export type WorkflowCapabilityRecommendation<T extends WorkflowCapabilityCandidate> = Readonly<{
  capability: T
  score: number
}>

const STOP_TERMS = new Set([
  '分析',
  '研究',
  '数据',
  '方法',
  '步骤',
  '工作流',
  '科研',
  'analysis',
  'data',
  'method',
  'research',
  'workflow'
])

const textTokens = (value: string): string[] => {
  const normalized = value.toLocaleLowerCase()
  const tokens = new Set(
    normalized
      .split(/[^\p{L}\p{N}]+/u)
      .filter((token) => token.length >= 3)
      .filter((token) => !STOP_TERMS.has(token))
  )
  for (const run of normalized.match(/\p{Script=Han}{2,}/gu) ?? []) {
    for (let size = 2; size <= Math.min(4, run.length); size += 1) {
      for (let start = 0; start <= run.length - size; start += 1) {
        const token = run.slice(start, start + size)
        if (!STOP_TERMS.has(token)) tokens.add(token)
      }
    }
  }
  return [...tokens]
}

const scoreCapability = (
  context: WorkflowRecommendationContext,
  capability: WorkflowCapabilityCandidate
): number => {
  const stepTitle = context.title.toLocaleLowerCase()
  const stepDescription = context.description.toLocaleLowerCase()
  const capabilityTitle = capability.title.toLocaleLowerCase()
  const capabilityText =
    `${capability.title} ${capability.description} ${capability.subject} ${capability.direction}`.toLocaleLowerCase()
  let score = 0

  if (
    context.domain &&
    capability.domain &&
    (context.domain.includes(capability.domain) ||
      capability.domain.includes(context.domain) ||
      capability.domain.includes(context.domain.replace(/学$/, '')))
  ) {
    score += 5
  }
  for (const token of textTokens(context.title)) {
    if (capabilityTitle.includes(token)) score += 8
    else if (capabilityText.includes(token)) score += 3
  }
  for (const token of textTokens(context.description)) {
    if (capabilityTitle.includes(token)) score += 3
    else if (capabilityText.includes(token)) score += 1
  }
  if (stepTitle && capabilityTitle.includes(stepTitle)) score += 12
  if (stepDescription.length >= 8 && capabilityText.includes(stepDescription)) score += 6
  return score
}

export const recommendWorkflowCapabilities = <T extends WorkflowCapabilityCandidate>(
  context: WorkflowRecommendationContext,
  capabilities: readonly T[],
  limit = 3,
  minimumScore = 6
): WorkflowCapabilityRecommendation<T>[] =>
  capabilities
    .map((capability) => ({ capability, score: scoreCapability(context, capability) }))
    .filter(({ score }) => score >= minimumScore)
    .sort(
      (left, right) =>
        right.score - left.score || left.capability.title.localeCompare(right.capability.title)
    )
    .slice(0, limit)
