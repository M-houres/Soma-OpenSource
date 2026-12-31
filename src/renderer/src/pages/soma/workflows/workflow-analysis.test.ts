import { describe, expect, it } from 'vitest'

import { analyzeWorkflowReadiness } from './workflow-analysis'
import { createBlankWorkflow, type SomaWorkflow } from './workflow-contract'

const workflow = (): SomaWorkflow => ({
  ...createBlankWorkflow(new Date('2026-12-05T00:00:00.000Z')),
  id: 'workflow-readiness',
  name: 'Readiness workflow',
  nodes: [
    {
      id: 'input',
      title: 'Load data',
      description: 'Load the study data.',
      input: 'Study files',
      output: 'Verified input files',
      qualityCheck: 'Files and checksums are confirmed.',
      category: 'input',
      x: 20,
      y: 20
    },
    {
      id: 'output',
      title: 'Produce report',
      description: 'Produce the final report.',
      input: 'Analysis results',
      output: 'Reviewed report',
      qualityCheck: 'Results and references are checked.',
      category: 'output',
      x: 20,
      y: 180
    }
  ],
  edges: [{ id: 'edge-input-output', from: 'input', to: 'output' }]
})

describe('workflow readiness', () => {
  it('marks a complete workflow with available modules as ready', () => {
    const readiness = analyzeWorkflowReadiness(workflow())
    expect(readiness.score).toBe(100)
    expect(readiness.issues).toEqual([])
  })

  it('reports missing input, output, contracts, and quality checks without blocking on capabilities', () => {
    const readiness = analyzeWorkflowReadiness({
      ...workflow(),
      nodes: [
        {
          ...workflow().nodes[0]!,
          title: 'Unlinked step',
          input: '',
          output: '',
          qualityCheck: '',
          category: 'analysis',
          module: { kind: 'skill', id: 'disabled-skill' }
        }
      ],
      edges: []
    })
    expect(readiness.blockingCount).toBe(0)
    expect(readiness.attentionCount).toBe(2)
    expect(readiness.recommendationCount).toBe(2)
    expect(readiness.score).toBe(80)
    expect(readiness.issues.map((issue) => issue.id)).toEqual(
      expect.arrayContaining([
        'graph:no-input',
        'graph:no-output',
        'contract:input',
        'quality:input'
      ])
    )
  })
})
