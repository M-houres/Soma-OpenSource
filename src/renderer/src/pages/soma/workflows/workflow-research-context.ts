import type { ResearchSourceReference } from '../../../../../shared/session-message-contract'
import { MAX_RESEARCH_SOURCE_CONTEXT_LENGTH } from '../../../../../shared/session-persistence'

import { workflowToReference, type SomaWorkflow } from './workflow-contract'

export const buildWorkflowResearchSource = (workflow: SomaWorkflow): ResearchSourceReference => {
  const context = workflowToReference(workflow)
  if (context.length > MAX_RESEARCH_SOURCE_CONTEXT_LENGTH) {
    throw new Error('Workflow reference exceeds the research source context limit.')
  }
  return {
    type: 'source',
    sourceKind: 'workflow',
    sourceId: workflow.id,
    name: workflow.name.trim() || 'Untitled workflow',
    context
  }
}
