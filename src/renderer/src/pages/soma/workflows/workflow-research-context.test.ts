import { describe, expect, it } from 'vitest'

import { createBlankWorkflow } from './workflow-contract'
import { buildWorkflowResearchSource } from './workflow-research-context'

describe('workflow research context', () => {
  it('keeps the workflow name visible and places the complete procedure in source context', () => {
    const workflow = {
      ...createBlankWorkflow(new Date('2026-12-05T00:00:00.000Z')),
      name: 'WGS germline variant analysis',
      domain: 'Genomics',
      mode: 'plan' as const,
      nodes: [
        {
          id: 'input',
          title: 'Collect FASTQ and sample metadata',
          description: 'Confirm sample identity and reference genome.',
          input: 'FASTQ files',
          output: 'Verified input package',
          qualityCheck: 'Sample identity is confirmed',
          category: 'input' as const,
          x: 0,
          y: 0
        }
      ]
    }

    const source = buildWorkflowResearchSource(workflow)

    expect(source).toMatchObject({
      type: 'source',
      sourceKind: 'workflow',
      sourceId: workflow.id,
      name: 'WGS germline variant analysis'
    })
    expect(source.context).toContain('<soma-workflow-reference')
    expect(source.context).toContain('Collect FASTQ and sample metadata')
    expect(source.context).toContain(
      'Keep material side effects paused until the plan is approved.'
    )
  })
})
