import { describe, expect, it } from 'vitest'

import type { MessagePart } from '../../shared/session-message-contract'
import { buildResearchSourcePrompt } from './research-source-prompt'

describe('buildResearchSourcePrompt', () => {
  it('returns no prompt when no source was selected', () => {
    expect(buildResearchSourcePrompt([{ type: 'text', text: 'Find a cohort.' }])).toBeUndefined()
  })

  it('injects the selected source context without exposing it as user prose', () => {
    const parts: MessagePart[] = [
      { type: 'text', text: 'Analyze this cohort. @CHARLS' },
      {
        type: 'source',
        sourceKind: 'database',
        sourceId: 'SOMA-DB-0008',
        name: 'CHARLS',
        context: 'Use the approved official web source CHARLS (SOMA-DB-0008).',
        skillId: 'mcp-research-browser'
      }
    ]

    const prompt = buildResearchSourcePrompt(parts)

    expect(prompt).toContain('SOMA-DB-0008')
    expect(prompt).toContain('CHARLS')
    expect(prompt).toContain('application-generated retrieval guidance')
    expect(prompt).toContain('not proof that data was obtained')
  })

  it('treats a workflow chip as the complete research procedure', () => {
    const prompt = buildResearchSourcePrompt([
      {
        type: 'source',
        sourceKind: 'workflow',
        sourceId: 'workflow-wgs',
        name: 'WGS germline variant analysis',
        context: '<soma-workflow-reference>Full workflow</soma-workflow-reference>'
      }
    ])

    expect(prompt).toContain('complete research procedure')
    expect(prompt).toContain('visible Composer request may be intentionally short')
    expect(prompt).toContain('<soma-workflow-reference>Full workflow</soma-workflow-reference>')
  })
})
