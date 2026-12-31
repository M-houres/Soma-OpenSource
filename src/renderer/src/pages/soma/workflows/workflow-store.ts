import { create } from 'zustand'

import {
  createWorkflowId,
  normalizeWorkflow,
  sanitizeWorkflow,
  type SomaWorkflow
} from './workflow-contract'

export const SOMA_WORKFLOW_STORAGE_KEY = 'soma.workflows.v1'

type PersistedWorkflowDocument = {
  version: 1
  workflows: SomaWorkflow[]
}

type WorkflowStore = {
  workflows: SomaWorkflow[]
  saveWorkflow: (workflow: SomaWorkflow) => SomaWorkflow
  deleteWorkflow: (workflowId: string) => void
  duplicateWorkflow: (workflowId: string) => SomaWorkflow | undefined
}

const readWorkflows = (): SomaWorkflow[] => {
  if (typeof window === 'undefined') return []
  try {
    const raw = window.localStorage.getItem(SOMA_WORKFLOW_STORAGE_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw) as Partial<PersistedWorkflowDocument>
    if (parsed.version !== 1 || !Array.isArray(parsed.workflows)) return []
    const seen = new Set<string>()
    return parsed.workflows.flatMap((candidate): SomaWorkflow[] => {
      const workflow = sanitizeWorkflow(candidate)
      if (!workflow || seen.has(workflow.id)) return []
      seen.add(workflow.id)
      return [workflow]
    })
  } catch {
    return []
  }
}

const persistWorkflows = (workflows: SomaWorkflow[]): void => {
  if (typeof window === 'undefined') return
  const document: PersistedWorkflowDocument = {
    version: 1,
    workflows
  }
  window.localStorage.setItem(SOMA_WORKFLOW_STORAGE_KEY, JSON.stringify(document))
}

const sortWorkflows = (workflows: SomaWorkflow[]): SomaWorkflow[] =>
  [...workflows].sort((left, right) => Date.parse(right.updatedAt) - Date.parse(left.updatedAt))

export const useWorkflowStore = create<WorkflowStore>((set, get) => ({
  workflows: sortWorkflows(readWorkflows()),

  saveWorkflow: (workflow) => {
    const normalized = normalizeWorkflow(workflow)
    const current = get().workflows
    const exists = current.some((candidate) => candidate.id === normalized.id)
    const workflows = sortWorkflows(
      exists
        ? current.map((candidate) => (candidate.id === normalized.id ? normalized : candidate))
        : [normalized, ...current]
    )
    persistWorkflows(workflows)
    set({ workflows })
    return normalized
  },

  deleteWorkflow: (workflowId) => {
    const workflows = get().workflows.filter((workflow) => workflow.id !== workflowId)
    persistWorkflows(workflows)
    set({ workflows })
  },

  duplicateWorkflow: (workflowId) => {
    const source = get().workflows.find((workflow) => workflow.id === workflowId)
    if (!source) return undefined
    const timestamp = new Date().toISOString()
    return get().saveWorkflow({
      ...structuredClone(source),
      id: createWorkflowId(),
      name: `${source.name}（副本）`.slice(0, 80),
      createdAt: timestamp,
      updatedAt: timestamp
    })
  }
}))

export const resetWorkflowStoreForTests = (): void => {
  useWorkflowStore.setState({ workflows: [] })
  if (typeof window !== 'undefined') {
    window.localStorage.removeItem(SOMA_WORKFLOW_STORAGE_KEY)
  }
}
