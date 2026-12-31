import type { WorkflowCategory } from './workflow-contract'
import { createCatalogWorkflowTemplates } from './workflow-template-catalog'
import type { WorkflowTemplate } from './workflow-templates'

// Workflow steps are curated research actions. Installed Skills and connectors stay in the
// capability library and are bound to a step only when the user needs a specific implementation.
export type WorkflowStepDefinition = Readonly<{
  key: string
  title: string
  description: string
  category: WorkflowCategory
  domain: string
}>

export type WorkflowStepDomainGroup = Readonly<{
  domain: string
  steps: WorkflowStepDefinition[]
}>

const DOMAIN_ALIASES: ReadonlyArray<readonly [RegExp, RegExp]> = [
  [/基因组|genom/i, /基因组与变异|genomics and variants/i],
  [/转录|单细胞|transcript|single-cell/i, /转录组与单细胞|transcriptomics and single-cell/i],
  [/多组学|微生物|multi-omics|microbiome/i, /多组学与微生物组|multi-omics and microbiome/i],
  [/蛋白结构|结构生物|protein structure/i, /蛋白结构与设计|protein structure and design/i],
  [/药物发现|化学|drug discovery|chemistry/i, /药物发现与化学|drug discovery and chemistry/i],
  [/影像|病理|imaging|pathology/i, /医学影像与病理|medical imaging and pathology/i],
  [/神经|生理|neuro|physio/i, /神经科学与生理学|neuroscience and physiology/i],
  [/免疫|感染|immun|infect/i, /免疫学与感染|immunology and infection/i],
  [/公共卫生|疾病负担|public health|burden/i, /公共卫生与疾病负担|public health and burden/i],
  [/实验|实验室|experiment|laboratory/i, /实验与实验室|experiment and laboratory/i],
  [
    /数据工程|可复现|data engineering|reproduc/i,
    /数据工程与可复现|data engineering and reproducibility/i
  ],
  [
    /科研写作|写作|传播|writing|communication/i,
    /科研写作与传播|scientific writing and communication/i
  ],
  [/证据|综述|evidence|synthesis/i, /证据综合|evidence synthesis/i],
  [/临床|流行病|clinical|epidem/i, /临床流行病学|clinical epidemiology/i],
  [/真实世界|real-world/i, /真实世界证据|real-world evidence/i]
]

export const findWorkflowStepDomainGroup = (
  domain: string,
  groups: readonly WorkflowStepDomainGroup[]
): WorkflowStepDomainGroup | undefined => {
  const direct = groups.find(
    (group) => group.domain.localeCompare(domain, undefined, { sensitivity: 'base' }) === 0
  )
  if (direct) return direct
  const alias = DOMAIN_ALIASES.find(([source]) => source.test(domain))
  return alias ? groups.find((group) => alias[1].test(group.domain)) : undefined
}

const addTemplateSteps = (
  target: Map<string, WorkflowStepDefinition>,
  template: WorkflowTemplate
): void => {
  for (const node of template.nodes) {
    const title = node.title.trim()
    if (!title) continue
    const key = `${template.domain}\u0000${node.category}\u0000${title.toLocaleLowerCase()}`
    if (target.has(key)) continue
    target.set(key, {
      key,
      title,
      description: node.description,
      category: node.category,
      domain: template.domain
    })
  }
}

export const createWorkflowStepCatalog = (
  language: 'en' | 'zh-Hans'
): WorkflowStepDomainGroup[] => {
  const steps = new Map<string, WorkflowStepDefinition>()
  for (const template of createCatalogWorkflowTemplates(language)) addTemplateSteps(steps, template)

  const groups = new Map<string, WorkflowStepDefinition[]>()
  for (const step of steps.values()) {
    const existing = groups.get(step.domain)
    if (existing) existing.push(step)
    else groups.set(step.domain, [step])
  }
  return [...groups.entries()].map(([domain, domainSteps]) => ({
    domain,
    steps: domainSteps.sort(
      (left, right) =>
        ['input', 'prep', 'analysis', 'validation', 'output'].indexOf(left.category) -
          ['input', 'prep', 'analysis', 'validation', 'output'].indexOf(right.category) ||
        left.title.localeCompare(right.title)
    )
  }))
}
