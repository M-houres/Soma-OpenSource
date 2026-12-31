import { describe, expect, it } from 'vitest'

import { CATALOG_TEMPLATE_COUNT, createCatalogWorkflowTemplates } from './workflow-template-catalog'
import { validateWorkflow } from './workflow-contract'
import { templateToWorkflow } from './workflow-templates'

describe('workflow template catalog', () => {
  it('contains 150 professional templates across distinct domains', () => {
    const templates = createCatalogWorkflowTemplates('en')
    expect(CATALOG_TEMPLATE_COUNT).toBe(150)
    expect(templates).toHaveLength(150)
    expect(new Set(templates.map((template) => template.id)).size).toBe(150)
    expect(new Set(templates.map((template) => template.domain)).size).toBe(15)
  })

  it('creates valid bilingual directed graphs', () => {
    for (const language of ['en', 'zh-Hans'] as const) {
      const templates = createCatalogWorkflowTemplates(language)
      for (const template of templates) {
        const workflow = templateToWorkflow(template)
        expect(workflow.nodes).toHaveLength(6)
        expect(workflow.edges).toHaveLength(6)
        expect(validateWorkflow(workflow)).toEqual([])
      }
    }
    expect(createCatalogWorkflowTemplates('zh-Hans')[0]?.name).toBe('前瞻性队列分析')
    expect(createCatalogWorkflowTemplates('en')[0]?.nodes[0]?.title).toBe(
      'Define clinical question and cohort'
    )
    expect(createCatalogWorkflowTemplates('zh-Hans')[0]?.nodes[0]?.title).toBe('明确临床问题与队列')
  })
})
