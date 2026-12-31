import { describe, expect, it } from 'vitest'

import {
  autoLayoutWorkflow,
  createBlankWorkflow,
  findAvailableWorkflowNodePosition,
  sanitizeWorkflow,
  validateWorkflow,
  workflowToReference,
  wouldCreateCycle,
  type SomaWorkflow
} from './workflow-contract'

const workflow = (): SomaWorkflow => ({
  ...createBlankWorkflow(new Date('2026-12-05T00:00:00.000Z')),
  id: 'workflow-test',
  name: 'Test workflow',
  domain: 'Testing',
  description: 'A graph used by unit tests.',
  nodes: [
    {
      id: 'input',
      title: 'Load data',
      description: '',
      category: 'input',
      x: 300,
      y: 300
    },
    {
      id: 'analysis',
      title: 'Analyze data',
      description: '',
      category: 'analysis',
      x: 200,
      y: 100
    },
    {
      id: 'output',
      title: 'Write report',
      description: '',
      category: 'output',
      x: 100,
      y: 200
    }
  ],
  edges: [
    { id: 'edge-input-analysis', from: 'input', to: 'analysis' },
    { id: 'edge-analysis-output', from: 'analysis', to: 'output' }
  ]
})

describe('Soma workflow contract', () => {
  it('validates a directed acyclic workflow', () => {
    expect(validateWorkflow(workflow())).toEqual([])
  })

  it('detects cycles before a new connection is committed', () => {
    expect(wouldCreateCycle(workflow().edges, 'output', 'input')).toBe(true)
    expect(wouldCreateCycle(workflow().edges, 'input', 'output')).toBe(false)
    expect(
      validateWorkflow({
        ...workflow(),
        edges: [...workflow().edges, { id: 'cycle', from: 'output', to: 'input' }]
      })
    ).toContain('cycle')
  })

  it('lays out dependency levels from top to bottom', () => {
    const laidOut = autoLayoutWorkflow(workflow())
    const byId = new Map(laidOut.nodes.map((node) => [node.id, node]))
    expect(byId.get('input')!.y).toBeLessThan(byId.get('analysis')!.y)
    expect(byId.get('analysis')!.y).toBeLessThan(byId.get('output')!.y)
  })

  it('chooses a non-overlapping default position for new steps', () => {
    const existing = [
      { ...workflow().nodes[0]!, x: 64, y: 64 },
      { ...workflow().nodes[1]!, x: 344, y: 64 }
    ]
    const position = findAvailableWorkflowNodePosition(existing)

    expect(position).toEqual({ x: 624, y: 64 })
    expect(
      existing.every(
        (node) => Math.abs(node.x - position.x) >= 248 || Math.abs(node.y - position.y) >= 116
      )
    ).toBe(true)
  })

  it('drops malformed edges while preserving valid nodes', () => {
    const sanitized = sanitizeWorkflow({
      ...workflow(),
      edges: [
        ...workflow().edges,
        { id: 'missing', from: 'input', to: 'missing' },
        { id: 'self', from: 'input', to: 'input' }
      ]
    })
    expect(sanitized?.nodes).toHaveLength(3)
    expect(sanitized?.edges).toHaveLength(2)
  })

  it('deduplicates node and edge identities before a workflow reaches the editor', () => {
    const source = workflow()
    const sanitized = sanitizeWorkflow({
      ...source,
      nodes: [...source.nodes, { ...source.nodes[0]!, title: 'Duplicate identity' }],
      edges: [
        ...source.edges,
        { ...source.edges[0]!, id: 'duplicate-pair' },
        { ...source.edges[1]!, id: source.edges[0]!.id }
      ]
    })

    expect(sanitized?.nodes).toHaveLength(3)
    expect(sanitized?.edges).toHaveLength(2)
    expect(new Set(sanitized?.nodes.map((node) => node.id)).size).toBe(3)
    expect(new Set(sanitized?.edges.map((edge) => `${edge.from}:${edge.to}`)).size).toBe(2)
  })

  it('preserves valid capability bindings and rejects malformed ones', () => {
    const sanitized = sanitizeWorkflow({
      ...workflow(),
      nodes: workflow().nodes.map((node, index) =>
        index === 0
          ? { ...node, module: { kind: 'skill', id: 'literature-review' } }
          : index === 1
            ? { ...node, module: { kind: 'script', id: 'invalid' } }
            : node
      )
    })

    expect(sanitized?.nodes[0]?.module).toEqual({
      kind: 'skill',
      id: 'literature-review'
    })
    expect(sanitized?.nodes[1]?.module).toBeUndefined()
  })

  it('migrates unknown usage modes to guide and preserves explicit modes', () => {
    expect(sanitizeWorkflow({ ...workflow(), mode: 'future-mode' })?.mode).toBe('guide')
    expect(sanitizeWorkflow({ ...workflow(), mode: 'plan' })?.mode).toBe('plan')
  })

  it('serializes a portable workflow reference with graph and step guidance', () => {
    const reference = workflowToReference(workflow())
    expect(reference).toContain('<soma-workflow-reference id="workflow-test">')
    expect(reference).toContain('input --> analysis')
    expect(reference).toContain('### Load data')
    expect(reference).toContain('</soma-workflow-reference>')
  })
})
