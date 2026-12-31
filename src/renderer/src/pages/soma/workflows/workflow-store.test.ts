// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest'

import { createBlankWorkflow } from './workflow-contract'
import {
  resetWorkflowStoreForTests,
  SOMA_WORKFLOW_STORAGE_KEY,
  useWorkflowStore
} from './workflow-store'

describe('Soma workflow store', () => {
  beforeEach(() => {
    window.localStorage.clear()
    resetWorkflowStoreForTests()
  })

  it('persists saved workflows and restores the latest document', () => {
    const workflow = {
      ...createBlankWorkflow(new Date('2026-12-05T01:00:00.000Z')),
      id: 'workflow-persisted',
      name: 'Persisted workflow',
      domain: 'Testing',
      nodes: [
        {
          id: 'node-1',
          title: 'Input',
          description: '',
          category: 'input' as const,
          x: 20,
          y: 30
        }
      ]
    }
    useWorkflowStore.getState().saveWorkflow(workflow)
    useWorkflowStore.getState().saveWorkflow({ ...workflow, name: 'Updated workflow' })

    const persisted = JSON.parse(
      window.localStorage.getItem(SOMA_WORKFLOW_STORAGE_KEY) ?? '{}'
    ) as {
      workflows?: Array<{ name: string }>
    }
    expect(persisted.workflows).toHaveLength(1)
    expect(persisted.workflows?.[0]?.name).toBe('Updated workflow')
    expect(useWorkflowStore.getState().workflows[0]?.name).toBe('Updated workflow')
  })

  it('duplicates a workflow without sharing mutable graph state', () => {
    const workflow = {
      ...createBlankWorkflow(new Date('2026-12-05T02:00:00.000Z')),
      id: 'workflow-source',
      name: 'Source workflow',
      nodes: [
        {
          id: 'node-1',
          title: 'Input',
          description: '',
          category: 'input' as const,
          x: 20,
          y: 30
        }
      ]
    }
    useWorkflowStore.getState().saveWorkflow(workflow)
    const duplicate = useWorkflowStore.getState().duplicateWorkflow(workflow.id)

    expect(duplicate?.id).not.toBe(workflow.id)
    expect(duplicate?.name).toBe('Source workflow（副本）')
    expect(duplicate?.nodes).toEqual(workflow.nodes)
    expect(duplicate?.nodes).not.toBe(workflow.nodes)
  })

  it('ignores malformed persisted documents', () => {
    window.localStorage.setItem(
      SOMA_WORKFLOW_STORAGE_KEY,
      JSON.stringify({ version: 1, workflows: [{ schemaVersion: 99 }] })
    )
    expect(useWorkflowStore.getState().workflows).toEqual([])
  })
})
