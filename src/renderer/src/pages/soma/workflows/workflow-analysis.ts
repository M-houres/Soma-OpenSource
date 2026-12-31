import {
  validateWorkflow,
  type SomaWorkflow,
  type WorkflowValidationIssue
} from './workflow-contract'

export type WorkflowReadinessLevel = 'blocking' | 'attention' | 'recommendation'

export type WorkflowReadinessIssue = Readonly<{
  id: string
  level: WorkflowReadinessLevel
  message: string
  nodeId?: string
}>

export type WorkflowReadiness = Readonly<{
  score: number
  blockingCount: number
  attentionCount: number
  recommendationCount: number
  issues: WorkflowReadinessIssue[]
}>

const validationMessage = (issue: WorkflowValidationIssue): string => {
  switch (issue) {
    case 'empty-name':
      return 'Add a workflow name.'
    case 'empty-nodes':
      return 'Add at least one workflow step.'
    case 'duplicate-node':
      return 'Resolve duplicate step identities.'
    case 'missing-edge-node':
      return 'Remove connections that point to missing steps.'
    case 'duplicate-edge':
      return 'Remove duplicate connections.'
    case 'self-edge':
      return 'Remove a step that connects to itself.'
    case 'cycle':
      return 'Remove the cycle so the workflow moves forward.'
    case 'too-many-nodes':
      return 'Reduce the workflow to 100 steps or fewer.'
    case 'too-many-edges':
      return 'Reduce the workflow to 400 connections or fewer.'
  }
}

export const analyzeWorkflowReadiness = (workflow: SomaWorkflow): WorkflowReadiness => {
  const issues: WorkflowReadinessIssue[] = []
  for (const issue of validateWorkflow(workflow)) {
    issues.push({
      id: `validation:${issue}`,
      level: 'blocking',
      message: validationMessage(issue)
    })
  }

  if (!workflow.nodes.some((node) => node.category === 'input')) {
    issues.push({
      id: 'graph:no-input',
      level: 'attention',
      message: 'Add an input step so the workflow states what data it expects.'
    })
  }
  if (!workflow.nodes.some((node) => node.category === 'output')) {
    issues.push({
      id: 'graph:no-output',
      level: 'attention',
      message: 'Add an output step so the workflow promises a concrete deliverable.'
    })
  }

  for (const node of workflow.nodes) {
    if (!node.description.trim()) {
      issues.push({
        id: `description:${node.id}`,
        level: 'recommendation',
        message: 'Add guidance for this step.',
        nodeId: node.id
      })
    }
    if (!node.input?.trim() || !node.output?.trim()) {
      issues.push({
        id: `contract:${node.id}`,
        level: 'recommendation',
        message: 'Define the expected input and output for this step.',
        nodeId: node.id
      })
    }
    if (!node.qualityCheck?.trim()) {
      issues.push({
        id: `quality:${node.id}`,
        level: 'recommendation',
        message: 'Add a completion or quality check for this step.',
        nodeId: node.id
      })
    }
  }

  const blockingCount = issues.filter((issue) => issue.level === 'blocking').length
  const attentionCount = issues.filter((issue) => issue.level === 'attention').length
  const recommendationCount = issues.filter((issue) => issue.level === 'recommendation').length
  const score = Math.max(
    0,
    Math.min(100, 100 - blockingCount * 24 - attentionCount * 8 - recommendationCount * 2)
  )
  return {
    score,
    blockingCount,
    attentionCount,
    recommendationCount,
    issues
  }
}
