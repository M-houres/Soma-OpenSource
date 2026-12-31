export const SOMA_WORKFLOW_SCHEMA_VERSION = 1

export const WORKFLOW_LIMITS = {
  name: 80,
  domain: 60,
  description: 1_000,
  nodeTitle: 100,
  nodeDescription: 2_000,
  nodeContract: 500,
  nodes: 100,
  edges: 400
} as const

export type WorkflowCategory = 'input' | 'prep' | 'analysis' | 'validation' | 'output'
export type WorkflowUsageMode = 'guide' | 'plan' | 'execute'

export const workflowModeInstruction = (mode: WorkflowUsageMode): string => {
  switch (mode) {
    case 'plan':
      return 'Use this workflow to propose a reviewable execution plan. Keep material side effects paused until the plan is approved.'
    case 'execute':
      return 'Use this workflow as an execution contract. Follow the dependencies, report progress for each step, and attach evidence before declaring a step complete.'
    case 'guide':
      return 'Use this workflow as a research guide. Adapt it to the available data and tools, and state any material departure from the plan.'
  }
}

export const WORKFLOW_CATEGORIES: ReadonlyArray<{
  id: WorkflowCategory
  label: string
  accentClass: string
  softClass: string
}> = [
  {
    id: 'input',
    label: 'Input',
    accentClass: 'border-sky-500/70',
    softClass: 'bg-sky-500/10 text-sky-700 dark:text-sky-300'
  },
  {
    id: 'prep',
    label: 'Preparation',
    accentClass: 'border-teal-500/70',
    softClass: 'bg-teal-500/10 text-teal-700 dark:text-teal-300'
  },
  {
    id: 'analysis',
    label: 'Analysis',
    accentClass: 'border-violet-500/70',
    softClass: 'bg-violet-500/10 text-violet-700 dark:text-violet-300'
  },
  {
    id: 'validation',
    label: 'Validation',
    accentClass: 'border-rose-500/70',
    softClass: 'bg-rose-500/10 text-rose-700 dark:text-rose-300'
  },
  {
    id: 'output',
    label: 'Output',
    accentClass: 'border-amber-500/70',
    softClass: 'bg-amber-500/10 text-amber-700 dark:text-amber-300'
  }
]

export type WorkflowModuleKind = 'skill' | 'connector'

export type WorkflowModuleReference = Readonly<{
  kind: WorkflowModuleKind
  id: string
}>

export type WorkflowNode = Readonly<{
  id: string
  title: string
  description: string
  input?: string
  output?: string
  qualityCheck?: string
  category: WorkflowCategory
  x: number
  y: number
  module?: WorkflowModuleReference
}>

export type WorkflowEdge = Readonly<{
  id: string
  from: string
  to: string
}>

export type SomaWorkflow = Readonly<{
  schemaVersion: typeof SOMA_WORKFLOW_SCHEMA_VERSION
  id: string
  name: string
  domain: string
  description: string
  mode: WorkflowUsageMode
  nodes: WorkflowNode[]
  edges: WorkflowEdge[]
  createdAt: string
  updatedAt: string
}>

export type WorkflowValidationIssue =
  | 'empty-name'
  | 'empty-nodes'
  | 'duplicate-node'
  | 'missing-edge-node'
  | 'duplicate-edge'
  | 'self-edge'
  | 'cycle'
  | 'too-many-nodes'
  | 'too-many-edges'

const categoryIds = new Set<WorkflowCategory>(WORKFLOW_CATEGORIES.map((item) => item.id))

const safeText = (value: unknown, limit: number): string =>
  typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, limit) : ''

const safeCoordinate = (value: unknown, fallback: number): number => {
  const number = typeof value === 'number' ? value : Number(value)
  return Number.isFinite(number) ? Math.round(number) : fallback
}

export const categoryPresentation = (
  category: WorkflowCategory
): (typeof WORKFLOW_CATEGORIES)[number] =>
  WORKFLOW_CATEGORIES.find((item) => item.id === category) ?? WORKFLOW_CATEGORIES[2]!

export const createWorkflowId = (): string => {
  const random =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`
  return `workflow-${random}`
}

export const createWorkflowNodeId = (): string => {
  const random =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().slice(0, 8)
      : Math.random().toString(36).slice(2, 10)
  return `node-${random}`
}

export const cloneWorkflow = (workflow: SomaWorkflow): SomaWorkflow => structuredClone(workflow)

export const findAvailableWorkflowNodePosition = (
  nodes: readonly WorkflowNode[]
): Readonly<{ x: number; y: number }> => {
  const nodeWidth = 224
  const nodeHeight = 92
  for (let index = 0; index < WORKFLOW_LIMITS.nodes; index += 1) {
    const position = {
      x: 64 + (index % 3) * 280,
      y: 64 + Math.floor(index / 3) * 150
    }
    const overlaps = nodes.some(
      (node) =>
        Math.abs(node.x - position.x) < nodeWidth + 24 &&
        Math.abs(node.y - position.y) < nodeHeight + 24
    )
    if (!overlaps) return position
  }
  return {
    x: 64 + (nodes.length % 3) * 280,
    y: 64 + Math.floor(nodes.length / 3) * 150
  }
}

export const createBlankWorkflow = (now = new Date()): SomaWorkflow => {
  const timestamp = now.toISOString()
  return {
    schemaVersion: SOMA_WORKFLOW_SCHEMA_VERSION,
    id: createWorkflowId(),
    name: '',
    domain: '',
    description: '',
    mode: 'guide',
    nodes: [],
    edges: [],
    createdAt: timestamp,
    updatedAt: timestamp
  }
}

export const sanitizeWorkflow = (value: unknown): SomaWorkflow | undefined => {
  if (typeof value !== 'object' || value === null) return undefined
  const record = value as Record<string, unknown>
  if (record.schemaVersion !== SOMA_WORKFLOW_SCHEMA_VERSION) return undefined
  if (typeof record.id !== 'string' || !record.id.trim()) return undefined

  const seenNodeIds = new Set<string>()
  const nodes = Array.isArray(record.nodes)
    ? record.nodes.slice(0, WORKFLOW_LIMITS.nodes).flatMap((candidate): WorkflowNode[] => {
        if (typeof candidate !== 'object' || candidate === null) return []
        const node = candidate as Record<string, unknown>
        const id = safeText(node.id, 120)
        if (!id || seenNodeIds.has(id)) return []
        seenNodeIds.add(id)
        const category = categoryIds.has(node.category as WorkflowCategory)
          ? (node.category as WorkflowCategory)
          : 'analysis'
        const module =
          typeof node.module === 'object' && node.module !== null
            ? (node.module as Record<string, unknown>)
            : undefined
        const moduleKind =
          module?.kind === 'skill' || module?.kind === 'connector' ? module.kind : undefined
        const moduleId = safeText(module?.id, 240)
        return [
          {
            id,
            title: safeText(node.title, WORKFLOW_LIMITS.nodeTitle),
            description: safeText(node.description, WORKFLOW_LIMITS.nodeDescription),
            input: safeText(node.input, WORKFLOW_LIMITS.nodeContract) || undefined,
            output: safeText(node.output, WORKFLOW_LIMITS.nodeContract) || undefined,
            qualityCheck: safeText(node.qualityCheck, WORKFLOW_LIMITS.nodeContract) || undefined,
            category,
            x: safeCoordinate(node.x, 80),
            y: safeCoordinate(node.y, 80),
            ...(moduleKind && moduleId
              ? { module: { kind: moduleKind, id: moduleId } satisfies WorkflowModuleReference }
              : {})
          }
        ]
      })
    : []

  const nodeIds = new Set(nodes.map((node) => node.id))
  const seenEdgeIds = new Set<string>()
  const seenEdgePairs = new Set<string>()
  const edges = Array.isArray(record.edges)
    ? record.edges.slice(0, WORKFLOW_LIMITS.edges).flatMap((candidate): WorkflowEdge[] => {
        if (typeof candidate !== 'object' || candidate === null) return []
        const edge = candidate as Record<string, unknown>
        const id = safeText(edge.id, 160)
        const from = safeText(edge.from, 120)
        const to = safeText(edge.to, 120)
        if (!id || !nodeIds.has(from) || !nodeIds.has(to) || from === to) return []
        const pair = `${from}\0${to}`
        if (seenEdgeIds.has(id) || seenEdgePairs.has(pair)) return []
        seenEdgeIds.add(id)
        seenEdgePairs.add(pair)
        return [{ id, from, to }]
      })
    : []

  const createdAt =
    typeof record.createdAt === 'string' && !Number.isNaN(Date.parse(record.createdAt))
      ? record.createdAt
      : new Date().toISOString()
  const updatedAt =
    typeof record.updatedAt === 'string' && !Number.isNaN(Date.parse(record.updatedAt))
      ? record.updatedAt
      : createdAt

  return {
    schemaVersion: SOMA_WORKFLOW_SCHEMA_VERSION,
    id: record.id.trim().slice(0, 160),
    name: safeText(record.name, WORKFLOW_LIMITS.name),
    domain: safeText(record.domain, WORKFLOW_LIMITS.domain),
    description: safeText(record.description, WORKFLOW_LIMITS.description),
    mode:
      record.mode === 'plan' || record.mode === 'execute' || record.mode === 'guide'
        ? record.mode
        : 'guide',
    nodes,
    edges,
    createdAt,
    updatedAt
  }
}

export const normalizeWorkflow = (workflow: SomaWorkflow): SomaWorkflow => ({
  ...workflow,
  name: safeText(workflow.name, WORKFLOW_LIMITS.name),
  domain: safeText(workflow.domain, WORKFLOW_LIMITS.domain),
  description: safeText(workflow.description, WORKFLOW_LIMITS.description),
  mode:
    workflow.mode === 'plan' || workflow.mode === 'execute' || workflow.mode === 'guide'
      ? workflow.mode
      : 'guide',
  nodes: workflow.nodes.map((node) => ({
    ...node,
    title: safeText(node.title, WORKFLOW_LIMITS.nodeTitle),
    description: safeText(node.description, WORKFLOW_LIMITS.nodeDescription),
    input: safeText(node.input, WORKFLOW_LIMITS.nodeContract) || undefined,
    output: safeText(node.output, WORKFLOW_LIMITS.nodeContract) || undefined,
    qualityCheck: safeText(node.qualityCheck, WORKFLOW_LIMITS.nodeContract) || undefined,
    x: safeCoordinate(node.x, 80),
    y: safeCoordinate(node.y, 80)
  })),
  updatedAt: new Date().toISOString()
})

export const wouldCreateCycle = (
  edges: readonly WorkflowEdge[],
  from: string,
  to: string
): boolean => {
  if (from === to) return true
  const adjacency = new Map<string, string[]>()
  for (const edge of edges) {
    const targets = adjacency.get(edge.from) ?? []
    targets.push(edge.to)
    adjacency.set(edge.from, targets)
  }
  const pending = [to]
  const visited = new Set<string>()
  while (pending.length > 0) {
    const current = pending.pop()!
    if (current === from) return true
    if (visited.has(current)) continue
    visited.add(current)
    pending.push(...(adjacency.get(current) ?? []))
  }
  return false
}

export const validateWorkflow = (workflow: SomaWorkflow): WorkflowValidationIssue[] => {
  const issues: WorkflowValidationIssue[] = []
  if (!workflow.name.trim()) issues.push('empty-name')
  if (workflow.nodes.length === 0) issues.push('empty-nodes')
  if (workflow.nodes.length > WORKFLOW_LIMITS.nodes) issues.push('too-many-nodes')
  if (workflow.edges.length > WORKFLOW_LIMITS.edges) issues.push('too-many-edges')

  const nodeIds = new Set<string>()
  for (const node of workflow.nodes) {
    if (nodeIds.has(node.id)) issues.push('duplicate-node')
    nodeIds.add(node.id)
  }

  const edgeKeys = new Set<string>()
  for (const edge of workflow.edges) {
    if (!nodeIds.has(edge.from) || !nodeIds.has(edge.to)) issues.push('missing-edge-node')
    if (edge.from === edge.to) issues.push('self-edge')
    const key = `${edge.from}\0${edge.to}`
    if (edgeKeys.has(key)) issues.push('duplicate-edge')
    edgeKeys.add(key)
  }

  const indegree = new Map(workflow.nodes.map((node) => [node.id, 0]))
  const adjacency = new Map<string, string[]>()
  for (const edge of workflow.edges) {
    if (!indegree.has(edge.from) || !indegree.has(edge.to)) continue
    indegree.set(edge.to, (indegree.get(edge.to) ?? 0) + 1)
    const targets = adjacency.get(edge.from) ?? []
    targets.push(edge.to)
    adjacency.set(edge.from, targets)
  }
  const ready = [...indegree].filter(([, degree]) => degree === 0).map(([id]) => id)
  let processed = 0
  while (ready.length > 0) {
    const current = ready.shift()!
    processed += 1
    for (const target of adjacency.get(current) ?? []) {
      const degree = (indegree.get(target) ?? 1) - 1
      indegree.set(target, degree)
      if (degree === 0) ready.push(target)
    }
  }
  if (processed !== workflow.nodes.length) issues.push('cycle')
  return [...new Set(issues)]
}

const topologicalOrder = (workflow: SomaWorkflow): WorkflowNode[] => {
  const byId = new Map(workflow.nodes.map((node) => [node.id, node]))
  const indegree = new Map(workflow.nodes.map((node) => [node.id, 0]))
  const adjacency = new Map<string, string[]>()
  for (const edge of workflow.edges) {
    if (!indegree.has(edge.from) || !indegree.has(edge.to)) continue
    indegree.set(edge.to, (indegree.get(edge.to) ?? 0) + 1)
    const targets = adjacency.get(edge.from) ?? []
    targets.push(edge.to)
    adjacency.set(edge.from, targets)
  }
  const byPosition = (left: WorkflowNode, right: WorkflowNode): number =>
    left.y - right.y || left.x - right.x
  const ready = workflow.nodes.filter((node) => indegree.get(node.id) === 0).sort(byPosition)
  const result: WorkflowNode[] = []
  while (ready.length > 0) {
    const current = ready.shift()!
    result.push(current)
    for (const target of adjacency.get(current.id) ?? []) {
      const degree = (indegree.get(target) ?? 1) - 1
      indegree.set(target, degree)
      const node = byId.get(target)
      if (degree === 0 && node) {
        ready.push(node)
        ready.sort(byPosition)
      }
    }
  }
  return result.length === workflow.nodes.length ? result : [...workflow.nodes].sort(byPosition)
}

export const autoLayoutWorkflow = (workflow: SomaWorkflow): SomaWorkflow => {
  const ordered = topologicalOrder(workflow)
  const levels = new Map<string, number>()
  for (const node of ordered) {
    const parents = workflow.edges
      .filter((edge) => edge.to === node.id)
      .map((edge) => levels.get(edge.from) ?? 0)
    levels.set(node.id, parents.length > 0 ? Math.max(...parents) + 1 : 0)
  }
  const byLevel = new Map<number, WorkflowNode[]>()
  for (const node of ordered) {
    const level = levels.get(node.id) ?? 0
    const nodes = byLevel.get(level) ?? []
    nodes.push(node)
    byLevel.set(level, nodes)
  }
  const widest = Math.max(1, ...[...byLevel.values()].map((nodes) => nodes.length))
  return {
    ...workflow,
    nodes: ordered.map((node) => {
      const level = levels.get(node.id) ?? 0
      const row = (byLevel.get(level) ?? []).findIndex((candidate) => candidate.id === node.id)
      return {
        ...node,
        x: 64 + (row + (widest - (byLevel.get(level)?.length ?? 1)) / 2) * 280,
        y: 64 + level * 148
      }
    }),
    updatedAt: new Date().toISOString()
  }
}

const mermaidLabel = (value: string): string =>
  value
    .replace(/&/g, '#38;')
    .replace(/"/g, '#quot;')
    .replace(/[\r\n]+/g, ' ')

export const workflowToReference = (workflow: SomaWorkflow): string => {
  const lines = [
    `<soma-workflow-reference id="${workflow.id}">`,
    `# ${workflow.name || 'Untitled workflow'}`,
    '',
    `Domain: ${workflow.domain || 'General research'}`,
    `Mode: ${workflow.mode}`,
    `Purpose: ${workflow.description || 'Use the workflow steps and dependencies as a research guide.'}`,
    '',
    '```mermaid',
    'flowchart TD'
  ]
  for (const node of workflow.nodes) {
    lines.push(`    ${node.id}["${mermaidLabel(node.title || 'Untitled step')}"]`)
  }
  for (const edge of workflow.edges) lines.push(`    ${edge.from} --> ${edge.to}`)
  lines.push('```', '', '## Steps')
  for (const node of topologicalOrder(workflow)) {
    lines.push(
      '',
      `### ${node.title || 'Untitled step'}`,
      `- Category: ${categoryPresentation(node.category).label}`,
      ...(node.module ? [`- Module: ${node.module.kind}:${node.module.id}`] : []),
      ...(node.input ? [`- Input: ${node.input}`] : []),
      ...(node.output ? [`- Output: ${node.output}`] : []),
      ...(node.qualityCheck ? [`- Quality check: ${node.qualityCheck}`] : []),
      ...(node.description ? [`- Guidance: ${node.description}`] : [])
    )
  }
  lines.push('', workflowModeInstruction(workflow.mode), '</soma-workflow-reference>')
  return lines.join('\n')
}
