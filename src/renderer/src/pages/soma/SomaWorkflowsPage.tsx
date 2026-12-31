import {
  AlertTriangle,
  ArrowLeft,
  BookMarked,
  ChevronRight,
  CircleCheck,
  ClipboardCopy,
  Database,
  Download,
  GitBranch,
  Layers3,
  Plus,
  Redo2,
  Save,
  Search,
  Sparkles,
  Trash2,
  Undo2,
  Upload,
  WandSparkles
} from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { cn } from '@/lib/utils'
import { useSettingsStore } from '@/stores/settings-store'
import { useNavigationStore } from '@/stores/navigation-store'
import type { ConnectorView, SkillView } from '../../../../shared/settings'

import { SomaPageShell } from './SomaPageShell'
import { SOMA_PAGE_SUBTITLE_CLASS, SOMA_PAGE_TITLE_CLASS } from './soma-page-typography'
import {
  autoLayoutWorkflow,
  categoryPresentation,
  cloneWorkflow,
  createBlankWorkflow,
  createWorkflowId,
  createWorkflowNodeId,
  findAvailableWorkflowNodePosition,
  sanitizeWorkflow,
  validateWorkflow,
  workflowToReference,
  WORKFLOW_CATEGORIES,
  WORKFLOW_LIMITS,
  wouldCreateCycle,
  type SomaWorkflow,
  type WorkflowCategory,
  type WorkflowNode,
  type WorkflowValidationIssue
} from './workflows/workflow-contract'
import { analyzeWorkflowReadiness } from './workflows/workflow-analysis'
import {
  WORKFLOW_STEP_DRAG_TYPE,
  WorkflowCanvas,
  type WorkflowStepPayload,
  type WorkflowSelection
} from './workflows/workflow-canvas'
import {
  presentWorkflowConnectorModule,
  presentWorkflowSkillModule,
  type WorkflowModulePresentation
} from './workflows/workflow-module-presentation'
import { recommendWorkflowCapabilities } from './workflows/workflow-capability-recommendation'
import {
  createWorkflowStepCatalog,
  findWorkflowStepDomainGroup,
  type WorkflowStepDefinition
} from './workflows/workflow-step-catalog'
import { useWorkflowStore } from './workflows/workflow-store'
import { createCatalogWorkflowTemplates } from './workflows/workflow-template-catalog'
import { buildWorkflowResearchSource } from './workflows/workflow-research-context'
import {
  templateToWorkflow,
  WORKFLOW_TEMPLATES,
  type WorkflowTemplate
} from './workflows/workflow-templates'

type EditorState = {
  workflow: SomaWorkflow
  dirty: boolean
  past: SomaWorkflow[]
  future: SomaWorkflow[]
}

type WorkflowCatalogModule = WorkflowModulePresentation & {
  id: string
  catalogKey: string
  category: WorkflowCategory
  module: NonNullable<WorkflowNode['module']>
}

type ModuleFilter = 'all' | 'skill' | 'connector'
type EditorResourcePanel = 'steps' | 'capabilities'
type StepCategoryFilter = 'all' | WorkflowCategory

const WORKFLOW_PROFESSIONAL_GROUPS = [
  {
    id: 'clinical',
    label: 'Clinical research and translation',
    description: 'Disease, patients, diagnosis, treatment, and regulation'
  },
  {
    id: 'omics',
    label: 'Genomics, omics, and bioinformatics',
    description: 'Sequencing, variants, single-cell, spatial, and multi-omics analysis'
  },
  {
    id: 'drug',
    label: 'Drug discovery, structure, and chemistry',
    description: 'Protein and molecular structures, docking, design, and ADMET'
  },
  {
    id: 'methods',
    label: 'Statistics, modeling, and machine learning',
    description: 'Study design, causal inference, statistical models, and evaluation'
  },
  {
    id: 'academic',
    label: 'Evidence, literature, and scholarly communication',
    description: 'Search, synthesis, writing, figures, posters, and publication'
  },
  {
    id: 'data',
    label: 'Research data, compute, and general tools',
    description: 'Data sources, environments, remote compute, and research utilities'
  }
] as const

type WorkflowProfessionalGroup = (typeof WORKFLOW_PROFESSIONAL_GROUPS)[number]

const workflowProfessionalGroup = (module: WorkflowCatalogModule): WorkflowProfessionalGroup => {
  switch (module.domain) {
    case '测序与组学':
    case '组学与表达':
    case '基因组与变异':
      return WORKFLOW_PROFESSIONAL_GROUPS[1]
    case '临床与转化':
    case '临床试验与监管':
      return WORKFLOW_PROFESSIONAL_GROUPS[0]
    case '结构、药物与设计':
    case '结构与分子':
    case '化学与化合物':
      return WORKFLOW_PROFESSIONAL_GROUPS[2]
    case '证据与传播':
    case '文献与出版':
      return WORKFLOW_PROFESSIONAL_GROUPS[4]
    case '通用数据与研究基础设施':
      return WORKFLOW_PROFESSIONAL_GROUPS[5]
  }

  const text = `${module.title} ${module.description} ${module.subject} ${module.direction}`
  if (/临床|患者|诊断|治疗|队列|试验|监管|疾病|流行病/i.test(text)) {
    return WORKFLOW_PROFESSIONAL_GROUPS[0]
  }
  if (/测序|基因组|转录组|单细胞|空间组学|蛋白组|代谢组|微生物组|变异|序列/i.test(text)) {
    return WORKFLOW_PROFESSIONAL_GROUPS[1]
  }
  if (/结构|蛋白|分子|配体|对接|化合物|化学|药物|ADMET|QSAR/i.test(text)) {
    return WORKFLOW_PROFESSIONAL_GROUPS[2]
  }
  if (/统计|回归|模型|机器学习|因果|贝叶斯|生存分析|抽样|预测/i.test(text)) {
    return WORKFLOW_PROFESSIONAL_GROUPS[3]
  }
  if (/文献|证据|论文|写作|图表|绘图|摘要|投稿|出版|引用|综述/i.test(text)) {
    return WORKFLOW_PROFESSIONAL_GROUPS[4]
  }
  return WORKFLOW_PROFESSIONAL_GROUPS[5]
}

const skillCategory = (
  skill: Pick<SkillView, 'id' | 'displayName' | 'description'>
): WorkflowCategory => {
  const text = `${skill.id} ${skill.displayName} ${skill.description}`.toLowerCase()
  if (/\b(import|download|fetch|search|retrieve|upload|input)\b/.test(text)) return 'input'
  if (/\b(qc|quality|clean|filter|preprocess|align|normalize|validate|parse)\b/.test(text)) {
    return 'prep'
  }
  if (/\b(report|export|figure|plot|poster|presentation|summary|write)\b/.test(text)) {
    return 'output'
  }
  return 'analysis'
}

const modulePayloadFromSkill = (skill: SkillView): WorkflowCatalogModule => ({
  id: skill.id,
  catalogKey: `skill:${skill.id}`,
  ...presentWorkflowSkillModule(skill),
  category: skillCategory(skill),
  module: { kind: 'skill', id: skill.id }
})

const modulePayloadFromConnector = (connector: ConnectorView): WorkflowCatalogModule => ({
  id: connector.id,
  catalogKey: `connector:${connector.id}`,
  ...presentWorkflowConnectorModule(connector),
  category: 'input',
  module: { kind: 'connector', id: connector.id }
})

const validationCopy = (issue: WorkflowValidationIssue): string => {
  switch (issue) {
    case 'empty-name':
      return 'Give the workflow a name before saving.'
    case 'empty-nodes':
      return 'Add at least one step before saving.'
    case 'duplicate-node':
      return 'Two steps share the same identity. Remove one and add it again.'
    case 'missing-edge-node':
      return 'A connection refers to a missing step.'
    case 'duplicate-edge':
      return 'Two steps are connected more than once.'
    case 'self-edge':
      return 'A step cannot connect to itself.'
    case 'cycle':
      return 'The workflow contains a cycle. Connections must keep moving forward.'
    case 'too-many-nodes':
      return 'A workflow can contain up to 100 steps.'
    case 'too-many-edges':
      return 'A workflow can contain up to 400 connections.'
  }
}

const copyText = async (text: string): Promise<void> => {
  if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(text)
    return
  }
  const textarea = document.createElement('textarea')
  textarea.value = text
  textarea.style.position = 'fixed'
  textarea.style.opacity = '0'
  document.body.appendChild(textarea)
  textarea.select()
  const copied = document.execCommand('copy')
  textarea.remove()
  if (!copied) throw new Error('copy failed')
}

const workflowFilename = (workflow: SomaWorkflow): string =>
  Array.from(workflow.name.trim() || 'soma-workflow')
    .filter((character) => character.charCodeAt(0) >= 32)
    .join('')
    .replace(/[<>:"/\\|?*]/g, '-')
    .replace(/\s+/g, '-')
    .slice(0, 80)

const downloadTextFile = (filename: string, content: string, type: string): void => {
  const url = URL.createObjectURL(new Blob([content], { type }))
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  anchor.style.display = 'none'
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1_000)
}

const nodeContractForCategory = (
  category: WorkflowCategory,
  translate: (value: string) => string
): Pick<WorkflowNode, 'input' | 'output' | 'qualityCheck'> => {
  switch (category) {
    case 'input':
      return {
        input: translate('Research question, source data, and required parameters'),
        output: translate('A complete and reviewed input package'),
        qualityCheck: translate('Source provenance and required fields are verified')
      }
    case 'prep':
      return {
        input: translate('Verified outputs from upstream steps'),
        output: translate('A reproducible intermediate result'),
        qualityCheck: translate('Outputs can be traced to upstream inputs and parameters')
      }
    case 'analysis':
      return {
        input: translate('Prepared data and documented analysis assumptions'),
        output: translate('Analysis evidence with results and diagnostics'),
        qualityCheck: translate('Results include uncertainty, diagnostics, and limitations')
      }
    case 'validation':
      return {
        input: translate('Analysis results and the decisions they support'),
        output: translate('Validated evidence and documented residual uncertainty'),
        qualityCheck: translate(
          'Sensitivity, robustness, edge cases, and alternative explanations are checked'
        )
      }
    case 'output':
      return {
        input: translate('Reviewed evidence from the analysis branches'),
        output: translate('Final research deliverable ready for handoff'),
        qualityCheck: translate('The deliverable is complete and matches the requested format')
      }
  }
}

const localizeTemplate = (
  template: WorkflowTemplate,
  translate: (value: string) => string,
  availableModules: ReadonlySet<string>
): SomaWorkflow => {
  const base = templateToWorkflow(template)
  return {
    ...base,
    id: createWorkflowId(),
    name: translate(template.name),
    domain: translate(template.domain),
    description: translate(template.description),
    nodes: base.nodes.map(({ module, ...node }) => {
      const linkedModule =
        module && availableModules.has(`${module.kind}:${module.id}`) ? module : undefined
      return {
        ...node,
        ...nodeContractForCategory(node.category, translate),
        ...(linkedModule ? { module: linkedModule } : {}),
        title: translate(node.title),
        description: translate(node.description)
      }
    })
  }
}

const WorkflowCard = ({
  workflow,
  builtIn,
  featured = false,
  className,
  onOpen,
  onDuplicate,
  onDelete
}: {
  workflow: SomaWorkflow
  builtIn?: boolean
  featured?: boolean
  className?: string
  onOpen: () => void
  onDuplicate?: () => void
  onDelete?: () => void
}): React.JSX.Element => {
  const { t, i18n } = useTranslation()
  const firstCategory = categoryPresentation(workflow.nodes[0]?.category ?? 'analysis')
  const updated = new Intl.DateTimeFormat(i18n.language, {
    month: 'short',
    day: 'numeric'
  }).format(new Date(workflow.updatedAt))
  return (
    <article
      data-testid="workflow-card"
      data-workflow-id={workflow.id}
      className={cn(
        'group flex flex-col gap-2.5 rounded-xl border bg-bg-000 p-3 transition-[border-color,box-shadow,background-color] hover:border-primary/35 hover:shadow-[0_8px_24px_-22px_color-mix(in_oklab,var(--color-primary)_55%,transparent)] sm:flex-row sm:items-center sm:gap-3',
        featured ? 'border-primary/30 bg-primary/[0.025]' : 'border-border-300/80',
        className
      )}
    >
      <button
        type="button"
        onClick={onOpen}
        className="flex min-w-0 flex-1 items-start gap-3 rounded-lg text-left outline-none focus-visible:ring-2 focus-visible:ring-ring"
        aria-label={t('Open {{name}}', { name: workflow.name })}
      >
        <span
          className={cn(
            'grid size-9 shrink-0 place-items-center rounded-lg',
            firstCategory.softClass
          )}
          aria-hidden="true"
        >
          <GitBranch className="size-4" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex min-w-0 items-center gap-2">
            <span className="truncate text-[14px] font-semibold leading-5 tracking-[-0.015em] text-text-000 group-hover:text-primary">
              {workflow.name || t('Untitled workflow')}
            </span>
            {featured ? (
              <span className="shrink-0 rounded-full bg-primary/8 px-2 py-0.5 text-xs font-semibold text-primary">
                {t('Featured template')}
              </span>
            ) : null}
          </span>
          <span className="mt-1 line-clamp-1 text-xs leading-4.5 text-text-300">
            {workflow.description || t('No description yet.')}
          </span>
          <span className="mt-1.5 flex min-w-0 items-center gap-1.5 text-xs text-text-300">
            <span className="truncate">{workflow.domain || t('General research')}</span>
            <span aria-hidden="true">·</span>
            <span className="shrink-0">
              {t('{{nodes}} steps', { nodes: workflow.nodes.length })}
            </span>
            {!builtIn ? (
              <>
                <span aria-hidden="true">·</span>
                <span className="truncate">{t('Updated {{date}}', { date: updated })}</span>
              </>
            ) : null}
          </span>
        </span>
      </button>
      <div className="flex shrink-0 items-center justify-end gap-1 sm:pl-2">
        {onDuplicate ? (
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            onClick={onDuplicate}
            aria-label={t('Duplicate {{name}}', { name: workflow.name })}
            title={t('Duplicate workflow')}
          >
            <ClipboardCopy className="size-3.5" aria-hidden="true" />
          </Button>
        ) : null}
        {onDelete ? (
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            onClick={onDelete}
            aria-label={t('Delete {{name}}', { name: workflow.name })}
            title={t('Delete workflow')}
            className="text-text-300 hover:text-destructive"
          >
            <Trash2 className="size-3.5" aria-hidden="true" />
          </Button>
        ) : null}
        <Button type="button" variant={builtIn ? 'outline' : 'ghost'} size="xs" onClick={onOpen}>
          {builtIn ? t('Open template') : t('Edit')}
          <ChevronRight className="size-3.5" aria-hidden="true" />
        </Button>
      </div>
    </article>
  )
}

export const SomaWorkflowsPage = (): React.JSX.Element => {
  const { t, i18n } = useTranslation()
  const workflows = useWorkflowStore((state) => state.workflows)
  const saveWorkflow = useWorkflowStore((state) => state.saveWorkflow)
  const deleteWorkflow = useWorkflowStore((state) => state.deleteWorkflow)
  const duplicateWorkflow = useWorkflowStore((state) => state.duplicateWorkflow)
  const skills = useSettingsStore((state) => state.skills)
  const skillsLoaded = useSettingsStore((state) => state.skillsLoaded)
  const loadSkills = useSettingsStore((state) => state.loadSkills)
  const connectors = useSettingsStore((state) => state.connectors)
  const connectorsLoaded = useSettingsStore((state) => state.connectorsLoaded)
  const loadConnectors = useSettingsStore((state) => state.loadConnectors)
  const startGlobalSomaResearchDraft = useNavigationStore(
    (state) => state.startGlobalSomaResearchDraft
  )
  const [editor, setEditor] = useState<EditorState>()
  const [selection, setSelection] = useState<WorkflowSelection>()
  const [libraryQuery, setLibraryQuery] = useState('')
  const [templateDomain, setTemplateDomain] = useState('all')
  const [visibleTemplateLimit, setVisibleTemplateLimit] = useState(16)
  const [moduleQuery, setModuleQuery] = useState('')
  const [moduleFilter, setModuleFilter] = useState<ModuleFilter>('all')
  const [moduleDomain, setModuleDomain] = useState('')
  const [moduleResultLimit, setModuleResultLimit] = useState(24)
  const [editorResourcePanel, setEditorResourcePanel] = useState<EditorResourcePanel>('steps')
  const [stepQuery, setStepQuery] = useState('')
  const [stepDomain, setStepDomain] = useState('__current__')
  const [stepCategoryFilter, setStepCategoryFilter] = useState<StepCategoryFilter>('all')
  const [stepResultLimit, setStepResultLimit] = useState(40)
  const [notice, setNotice] = useState<string>()
  const nameInputRef = useRef<HTMLInputElement>(null)
  const importInputRef = useRef<HTMLInputElement>(null)
  const lastHistoryKindRef = useRef<{ kind: 'edit' | 'move'; at: number } | undefined>(undefined)

  useEffect(() => {
    if (!skillsLoaded) void loadSkills().catch(() => undefined)
    if (!connectorsLoaded) void loadConnectors().catch(() => undefined)
  }, [connectorsLoaded, loadConnectors, loadSkills, skillsLoaded])

  const workflowModules = useMemo(
    () =>
      [
        ...skills
          .filter((skill) => skill.enabled && skill.available !== false)
          .map(modulePayloadFromSkill),
        ...connectors.filter((connector) => connector.enabled).map(modulePayloadFromConnector)
      ].sort((left, right) => left.title.localeCompare(right.title)),
    [connectors, skills]
  )
  const workflowStepCatalog = useMemo(
    () => createWorkflowStepCatalog(i18n.language.startsWith('zh') ? 'zh-Hans' : 'en'),
    [i18n.language]
  )
  const workflowStepCount = useMemo(
    () => workflowStepCatalog.reduce((total, group) => total + group.steps.length, 0),
    [workflowStepCatalog]
  )
  const recommendationTarget =
    selection?.type === 'node'
      ? editor?.workflow.nodes.find((node) => node.id === selection.id)
      : undefined
  const recommendationTargetId = recommendationTarget?.id
  const recommendationTargetTitle = recommendationTarget?.title
  const recommendationTargetDescription = recommendationTarget?.description
  const recommendationTargetModuleKind = recommendationTarget?.module?.kind
  const recommendationTargetModuleId = recommendationTarget?.module?.id
  const editorWorkflowDomain = editor?.workflow.domain ?? ''
  const capabilityRecommendations = useMemo(() => {
    if (!recommendationTargetId || recommendationTargetTitle === undefined) return []
    const step = workflowStepCatalog
      .flatMap((group) => group.steps)
      .find(
        (candidate) =>
          candidate.title === recommendationTargetTitle &&
          (!recommendationTargetDescription ||
            candidate.description === recommendationTargetDescription)
      )
    const domainGroup = findWorkflowStepDomainGroup(editorWorkflowDomain, workflowStepCatalog)
    return recommendWorkflowCapabilities(
      {
        title: recommendationTargetTitle,
        description: recommendationTargetDescription ?? '',
        domain: step?.domain ?? domainGroup?.domain ?? editorWorkflowDomain
      },
      workflowModules
    ).filter(
      ({ capability }) =>
        capability.module.kind !== recommendationTargetModuleKind ||
        capability.module.id !== recommendationTargetModuleId
    )
  }, [
    editorWorkflowDomain,
    recommendationTargetDescription,
    recommendationTargetId,
    recommendationTargetModuleId,
    recommendationTargetModuleKind,
    recommendationTargetTitle,
    workflowModules,
    workflowStepCatalog
  ])
  const availableModuleKeys = useMemo(
    () => new Set(workflowModules.map((module) => module.catalogKey)),
    [workflowModules]
  )
  const modulePresentations = useMemo(
    () => new Map(workflowModules.map((module) => [module.catalogKey, module])),
    [workflowModules]
  )
  const moduleTitles = useMemo(
    () => new Map(workflowModules.map((module) => [module.catalogKey, module.title])),
    [workflowModules]
  )
  const modulesForFilter = useMemo(
    () =>
      workflowModules.filter(
        (module) =>
          moduleFilter === 'all' ||
          (moduleFilter === 'skill' && module.module?.kind === 'skill') ||
          (moduleFilter === 'connector' && module.module?.kind === 'connector')
      ),
    [moduleFilter, workflowModules]
  )
  const moduleDomainGroups = useMemo(() => {
    const groups = new Map<
      string,
      {
        definition: WorkflowProfessionalGroup
        modules: WorkflowCatalogModule[]
        subjects: Set<string>
      }
    >()
    for (const module of modulesForFilter) {
      const definition = workflowProfessionalGroup(module)
      const existing = groups.get(definition.id)
      if (existing) {
        existing.modules.push(module)
        existing.subjects.add(module.subject)
      } else {
        groups.set(definition.id, {
          definition,
          modules: [module],
          subjects: new Set([module.subject])
        })
      }
    }
    return WORKFLOW_PROFESSIONAL_GROUPS.flatMap((definition) => {
      const group = groups.get(definition.id)
      return group
        ? [
            {
              id: definition.id,
              domain: definition,
              modules: group.modules,
              subjects: group.subjects.size
            }
          ]
        : []
    })
  }, [modulesForFilter])
  const normalizedModuleQuery = moduleQuery.trim().toLowerCase()
  const matchedModules = useMemo(() => {
    if (!normalizedModuleQuery) return modulesForFilter
    return modulesForFilter.filter((module) =>
      `${module.title} ${module.description} ${module.module?.kind ?? ''} ${
        module.module?.id ?? ''
      } ${module.domain} ${module.subject} ${module.direction}`
        .toLowerCase()
        .includes(normalizedModuleQuery)
    )
  }, [modulesForFilter, normalizedModuleQuery])
  const selectedModuleDomain = moduleDomainGroups.find((group) => group.id === moduleDomain)
  const scopedModules = useMemo(() => {
    if (normalizedModuleQuery) return matchedModules
    if (!selectedModuleDomain) return []
    return matchedModules.filter(
      (module) => workflowProfessionalGroup(module).id === selectedModuleDomain.id
    )
  }, [matchedModules, normalizedModuleQuery, selectedModuleDomain])
  const visibleModules = scopedModules.slice(0, moduleResultLimit)
  const visibleModuleSubjects = useMemo(() => {
    const groups = new Map<
      string,
      {
        key: string
        subject: string
        professionalGroupLabel: string
        modules: WorkflowCatalogModule[]
      }
    >()
    for (const module of visibleModules) {
      const professionalGroup = workflowProfessionalGroup(module)
      const key = `${professionalGroup.id}::${module.subject}`
      const existing = groups.get(key)
      if (existing) {
        existing.modules.push(module)
      } else {
        groups.set(key, {
          key,
          subject: module.subject,
          professionalGroupLabel: professionalGroup.label,
          modules: [module]
        })
      }
    }
    return [...groups.values()]
  }, [visibleModules])
  const moduleCounts = useMemo(
    () => ({
      all: workflowModules.length,
      skill: workflowModules.filter((module) => module.module?.kind === 'skill').length,
      connector: workflowModules.filter((module) => module.module?.kind === 'connector').length
    }),
    [workflowModules]
  )

  const localizedTemplates = useMemo(() => {
    const language = i18n.language.startsWith('zh') ? 'zh-Hans' : 'en'
    return [
      ...WORKFLOW_TEMPLATES.map((template) => localizeTemplate(template, t, availableModuleKeys)),
      ...createCatalogWorkflowTemplates(language).map((template) =>
        localizeTemplate(template, t, availableModuleKeys)
      )
    ]
  }, [availableModuleKeys, i18n.language, t])
  const templateDomains = useMemo(
    () => [...new Set(localizedTemplates.map((workflow) => workflow.domain))],
    [localizedTemplates]
  )
  const normalizedLibraryQuery = libraryQuery.trim().toLowerCase()
  const filteredTemplates = useMemo(
    () =>
      localizedTemplates.filter(
        (workflow) =>
          (templateDomain === 'all' || workflow.domain === templateDomain) &&
          (!normalizedLibraryQuery ||
            `${workflow.name} ${workflow.domain} ${workflow.description}`
              .toLowerCase()
              .includes(normalizedLibraryQuery))
      ),
    [localizedTemplates, normalizedLibraryQuery, templateDomain]
  )
  const visibleTemplates = filteredTemplates.slice(0, visibleTemplateLimit)
  const filteredWorkflows = useMemo(
    () =>
      normalizedLibraryQuery
        ? workflows.filter((workflow) =>
            `${workflow.name} ${workflow.domain} ${workflow.description}`
              .toLowerCase()
              .includes(normalizedLibraryQuery)
          )
        : workflows,
    [normalizedLibraryQuery, workflows]
  )
  const readiness = useMemo(
    () => (editor ? analyzeWorkflowReadiness(editor.workflow) : undefined),
    [editor]
  )

  const openDraft = (workflow: SomaWorkflow): void => {
    setEditor({
      workflow: cloneWorkflow(workflow),
      dirty: false,
      past: [],
      future: []
    })
    lastHistoryKindRef.current = undefined
    setSelection(undefined)
    setModuleQuery('')
    setModuleFilter('all')
    setModuleDomain('')
    setModuleResultLimit(24)
    setEditorResourcePanel('steps')
    setStepQuery('')
    setStepDomain('__current__')
    setStepCategoryFilter('all')
    setStepResultLimit(40)
    setNotice(undefined)
  }

  const createBlank = (): void => {
    openDraft({
      ...createBlankWorkflow(),
      name: t('Untitled workflow'),
      domain: t('General research')
    })
    queueMicrotask(() => nameInputRef.current?.focus())
  }

  const importWorkflow = async (file: File): Promise<void> => {
    try {
      if (file.size > 5 * 1024 * 1024) {
        throw new Error('file too large')
      }
      const imported = sanitizeWorkflow(JSON.parse(await file.text()) as unknown)
      if (!imported || validateWorkflow(imported).includes('empty-nodes')) {
        throw new Error('invalid workflow')
      }
      openDraft({
        ...imported,
        id: createWorkflowId(),
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      })
      setNotice(t('Workflow imported.'))
    } catch {
      setNotice(t('Could not import this workflow.'))
    }
  }

  const exportDraft = (format: 'json' | 'markdown'): void => {
    if (!editor) return
    if (format === 'json') {
      downloadTextFile(
        `${workflowFilename(editor.workflow)}.soma-workflow.json`,
        `${JSON.stringify(editor.workflow, null, 2)}\n`,
        'application/json;charset=utf-8'
      )
      setNotice(t('Workflow JSON exported.'))
      return
    }
    downloadTextFile(
      `${workflowFilename(editor.workflow)}.md`,
      `${workflowToReference(editor.workflow)}\n`,
      'text/markdown;charset=utf-8'
    )
    setNotice(t('Workflow brief exported.'))
  }

  const updateDraft = (next: SomaWorkflow, kind: 'edit' | 'move' = 'edit'): void => {
    setEditor((current) => {
      if (!current) return current
      if (current.workflow === next) return current
      const now = Date.now()
      const previousChange = lastHistoryKindRef.current
      const coalesceMove =
        kind === 'move' && previousChange?.kind === 'move' && now - previousChange.at < 700
      const past = coalesceMove ? current.past : [...current.past, current.workflow].slice(-60)
      lastHistoryKindRef.current = { kind, at: now }
      return {
        workflow: next,
        dirty: true,
        past,
        future: []
      }
    })
  }

  const undoDraft = (): void => {
    setEditor((current) => {
      const previous = current?.past.at(-1)
      if (!current || !previous) return current
      lastHistoryKindRef.current = undefined
      return {
        workflow: previous,
        dirty: true,
        past: current.past.slice(0, -1),
        future: [current.workflow, ...current.future].slice(0, 60)
      }
    })
  }

  const redoDraft = (): void => {
    setEditor((current) => {
      const next = current?.future[0]
      if (!current || !next) return current
      lastHistoryKindRef.current = undefined
      return {
        workflow: next,
        dirty: true,
        past: [...current.past, current.workflow].slice(-60),
        future: current.future.slice(1)
      }
    })
  }

  const issueAndStop = (workflow: SomaWorkflow): boolean => {
    const issue = validateWorkflow(workflow)[0]
    if (!issue) return false
    setNotice(t(validationCopy(issue)))
    return true
  }

  const saveDraft = (): SomaWorkflow | undefined => {
    if (!editor || issueAndStop(editor.workflow)) return undefined
    try {
      const saved = saveWorkflow(editor.workflow)
      setEditor({ ...editor, workflow: saved, dirty: false })
      setNotice(t('Workflow saved.'))
      return saved
    } catch {
      setNotice(t('Could not save this workflow.'))
      return undefined
    }
  }

  useEffect(() => {
    if (!editor?.dirty || validateWorkflow(editor.workflow).length > 0) return
    const draft = editor.workflow
    const timer = window.setTimeout(() => {
      try {
        const saved = saveWorkflow(draft)
        setEditor((current) =>
          current?.workflow === draft ? { ...current, workflow: saved, dirty: false } : current
        )
      } catch {
        setNotice(t('Could not save this workflow.'))
      }
    }, 1_200)
    return () => window.clearTimeout(timer)
  }, [editor?.dirty, editor?.workflow, saveWorkflow, t])

  const closeEditor = (): void => {
    if (editor?.dirty && !window.confirm(t('Leave without saving your latest changes?'))) {
      return
    }
    setEditor(undefined)
    setSelection(undefined)
    setNotice(undefined)
  }

  const copyDraftReference = async (): Promise<void> => {
    if (!editor || issueAndStop(editor.workflow)) return
    try {
      await copyText(workflowToReference(editor.workflow))
      setNotice(t('Workflow brief copied.'))
    } catch {
      setNotice(t('Could not copy this workflow.'))
    }
  }

  const startNewResearch = async (): Promise<void> => {
    if (!editor || issueAndStop(editor.workflow)) return
    try {
      const doc = { nodes: [buildWorkflowResearchSource(editor.workflow)] }
      if (!startGlobalSomaResearchDraft(doc)) {
        setNotice(t('Could not open a research draft.'))
      }
    } catch {
      setNotice(t('Could not open a research draft.'))
    }
  }

  const addStep = (
    payload: WorkflowStepPayload,
    point?: Readonly<{ x: number; y: number }>
  ): void => {
    if (!editor) return
    if (editor.workflow.nodes.length >= WORKFLOW_LIMITS.nodes) {
      setNotice(t(validationCopy('too-many-nodes')))
      return
    }
    const position = point
      ? { x: Math.round(point.x - 112), y: Math.round(point.y - 46) }
      : findAvailableWorkflowNodePosition(editor.workflow.nodes)
    const nextNode: WorkflowNode = {
      id: createWorkflowNodeId(),
      title: payload.title || t('Untitled step'),
      description: payload.description,
      category: payload.category,
      ...nodeContractForCategory(payload.category, t),
      x: position.x,
      y: position.y
    }
    const next = {
      ...editor.workflow,
      nodes: [...editor.workflow.nodes, nextNode]
    }
    updateDraft(next)
    setSelection({ type: 'node', id: nextNode.id })
  }

  const connect = (from: string, to: string): boolean => {
    if (!editor) return false
    if (editor.workflow.edges.some((edge) => edge.from === from && edge.to === to)) return true
    if (editor.workflow.edges.length >= WORKFLOW_LIMITS.edges) {
      setNotice(t(validationCopy('too-many-edges')))
      return false
    }
    if (wouldCreateCycle(editor.workflow.edges, from, to)) {
      setNotice(t(validationCopy('cycle')))
      return false
    }
    const edge = {
      id: `edge-${createWorkflowNodeId()}`,
      from,
      to
    }
    updateDraft({
      ...editor.workflow,
      edges: [...editor.workflow.edges, edge]
    })
    setSelection({ type: 'edge', id: edge.id })
    return true
  }

  const selectedNode =
    selection?.type === 'node'
      ? editor?.workflow.nodes.find((node) => node.id === selection.id)
      : undefined
  const selectedEdge =
    selection?.type === 'edge'
      ? editor?.workflow.edges.find((edge) => edge.id === selection.id)
      : undefined
  const selectedNodeIndex =
    selectedNode && editor
      ? editor.workflow.nodes.findIndex((node) => node.id === selectedNode.id)
      : -1
  const selectedCategory = selectedNode ? categoryPresentation(selectedNode.category) : undefined
  const selectedLinkedModule =
    selectedNode?.module === undefined
      ? undefined
      : modulePresentations.get(`${selectedNode.module.kind}:${selectedNode.module.id}`)

  const updateNode = (
    nodeId: string,
    patch: Partial<WorkflowNode>,
    kind: 'edit' | 'move' = 'edit'
  ): void => {
    if (!editor) return
    updateDraft(
      {
        ...editor.workflow,
        nodes: editor.workflow.nodes.map((node) =>
          node.id === nodeId ? { ...node, ...patch } : node
        )
      },
      kind
    )
  }

  const addCatalogStep = (step: WorkflowStepDefinition): void => {
    addStep(step)
  }

  const bindCapability = (module: WorkflowCatalogModule): void => {
    if (!selectedNode) {
      setNotice(t('Select a step before binding a capability.'))
      return
    }
    updateNode(selectedNode.id, { module: module.module })
    setNotice(t('Capability bound to this step.'))
  }

  const unbindCapability = (): void => {
    if (!selectedNode) return
    updateNode(selectedNode.id, { module: undefined })
  }

  const removeSelection = (): void => {
    if (!editor || !selection) return
    if (selection.type === 'node') {
      updateDraft({
        ...editor.workflow,
        nodes: editor.workflow.nodes.filter((node) => node.id !== selection.id),
        edges: editor.workflow.edges.filter(
          (edge) => edge.from !== selection.id && edge.to !== selection.id
        )
      })
    } else {
      updateDraft({
        ...editor.workflow,
        edges: editor.workflow.edges.filter((edge) => edge.id !== selection.id)
      })
    }
    setSelection(undefined)
  }

  useEffect(() => {
    if (!editor) return
    const onKeyDown = (event: KeyboardEvent): void => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
        event.preventDefault()
        saveDraft()
        return
      }
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z') {
        const target = event.target as HTMLElement | null
        if (target?.closest('input,textarea,select,[contenteditable="true"]')) return
        event.preventDefault()
        if (event.shiftKey) redoDraft()
        else undoDraft()
        return
      }
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'y') {
        const target = event.target as HTMLElement | null
        if (target?.closest('input,textarea,select,[contenteditable="true"]')) return
        event.preventDefault()
        redoDraft()
        return
      }
      if (event.key !== 'Delete' && event.key !== 'Backspace') return
      const target = event.target as HTMLElement | null
      if (target?.closest('input,textarea,select,[contenteditable="true"]')) return
      if (!selection) return
      event.preventDefault()
      removeSelection()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  })

  if (!editor) {
    return (
      <SomaPageShell scrollResetKey="workflows">
        <div className="@container/workflows mx-auto w-full min-w-0 max-w-[1240px] px-5 pb-20 pt-6 sm:px-7 lg:px-8">
          <header className="flex flex-wrap items-end justify-between gap-4 pb-6">
            <div className="min-w-0 max-w-[720px]">
              <h1 className={SOMA_PAGE_TITLE_CLASS}>{t('Research workflows')}</h1>
              <p className={SOMA_PAGE_SUBTITLE_CLASS}>
                {t(
                  'Turn research questions into reusable steps, bind capabilities only where needed, and bring the workflow into a research conversation.'
                )}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <div className="relative w-52 max-w-full">
                <Search
                  className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-text-300"
                  aria-hidden="true"
                />
                <Input
                  value={libraryQuery}
                  onChange={(event) => {
                    setLibraryQuery(event.target.value)
                    setVisibleTemplateLimit(16)
                  }}
                  placeholder={t('Search workflows')}
                  aria-label={t('Search workflows')}
                  className="h-8 bg-bg-000 pl-8 text-xs"
                />
              </div>
              <input
                ref={importInputRef}
                type="file"
                accept=".json,application/json"
                className="hidden"
                aria-label={t('Import workflow file')}
                onChange={(event) => {
                  const file = event.target.files?.[0]
                  event.target.value = ''
                  if (file) void importWorkflow(file)
                }}
              />
              <Button
                type="button"
                variant="outline"
                onClick={() => importInputRef.current?.click()}
              >
                <Upload className="size-4" aria-hidden="true" />
                {t('Import')}
              </Button>
              <Button type="button" onClick={createBlank} data-testid="workflow-create">
                <Plus className="size-4" aria-hidden="true" />
                {t('New workflow')}
              </Button>
            </div>
          </header>
          <div className="mb-7 flex flex-wrap items-center gap-x-5 gap-y-2 border-y border-border-300/70 py-2.5 text-xs text-text-300">
            <span className="inline-flex items-center gap-1.5">
              <GitBranch className="size-3.5 text-primary" aria-hidden="true" />
              {t('{{count}} research templates', { count: localizedTemplates.length })}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <BookMarked
                className="size-3.5 text-teal-600 dark:text-teal-300"
                aria-hidden="true"
              />
              {t('Steps define the sequence. Skills and data sources are optional capabilities.')}
            </span>
            <span className="ml-auto inline-flex items-center gap-1.5">
              <span className="size-1.5 rounded-full bg-primary" aria-hidden="true" />
              {t('Saved on this device')}
            </span>
          </div>

          <section aria-labelledby="workflow-templates-heading" className="pb-8">
            <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
              <div>
                <h2
                  id="workflow-templates-heading"
                  className="text-[15px] font-semibold text-text-000"
                >
                  {t('Start from a research template')}
                </h2>
                <p className="mt-0.5 text-xs text-text-300">
                  {t('Templates are copied into your workflow library when you open them.')}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-xs tabular-nums text-text-300">
                  {t('{{count}} results', { count: filteredTemplates.length })}
                </span>
                <select
                  value={templateDomain}
                  onChange={(event) => {
                    setTemplateDomain(event.target.value)
                    setVisibleTemplateLimit(16)
                  }}
                  aria-label={t('Filter templates by domain')}
                  className="h-8 max-w-60 rounded-lg border border-border-300 bg-bg-000 px-2.5 text-xs text-text-000 outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <option value="all">{t('All domains')}</option>
                  {templateDomains.map((domain) => (
                    <option key={domain} value={domain}>
                      {domain}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            {visibleTemplates.length > 0 ? (
              <div className="space-y-2">
                <WorkflowCard
                  workflow={visibleTemplates[0]!}
                  builtIn
                  featured
                  onOpen={() => openDraft(visibleTemplates[0]!)}
                />
                {visibleTemplates.slice(1).map((workflow) => (
                  <WorkflowCard
                    key={workflow.id}
                    workflow={workflow}
                    builtIn
                    onOpen={() => openDraft(workflow)}
                  />
                ))}
                {filteredTemplates.length > visibleTemplateLimit ? (
                  <div className="flex justify-center pt-2">
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => setVisibleTemplateLimit((count) => count + 24)}
                    >
                      <Plus className="size-4" aria-hidden="true" />
                      {t('Show more templates')}
                    </Button>
                  </div>
                ) : null}
              </div>
            ) : (
              <p className="rounded-xl border border-dashed border-border-300 px-4 py-8 text-center text-xs text-text-300">
                {t('No templates match this search.')}
              </p>
            )}
          </section>

          <section aria-labelledby="workflow-library-heading">
            <div className="mb-3 flex items-center justify-between gap-3">
              <div>
                <h2
                  id="workflow-library-heading"
                  className="text-[15px] font-semibold text-text-000"
                >
                  {t('My workflows')}
                </h2>
                <p className="mt-0.5 text-xs text-text-300">
                  {t('{{count}} saved', { count: workflows.length })}
                </p>
              </div>
              {workflows.length > 0 ? (
                <Button type="button" variant="outline" size="sm" onClick={createBlank}>
                  <Plus className="size-3.5" aria-hidden="true" />
                  {t('New workflow')}
                </Button>
              ) : null}
            </div>
            {workflows.length > 0 ? (
              <div className="space-y-2">
                {filteredWorkflows.map((workflow) => (
                  <WorkflowCard
                    key={workflow.id}
                    workflow={workflow}
                    onOpen={() => openDraft(workflow)}
                    onDuplicate={() => {
                      try {
                        duplicateWorkflow(workflow.id)
                      } catch {
                        setNotice(t('Could not save this workflow.'))
                      }
                    }}
                    onDelete={() => {
                      if (window.confirm(t('Delete this workflow?'))) {
                        try {
                          deleteWorkflow(workflow.id)
                        } catch {
                          setNotice(t('Could not save this workflow.'))
                        }
                      }
                    }}
                  />
                ))}
                {filteredWorkflows.length === 0 ? (
                  <p className="rounded-xl border border-dashed border-border-300 px-4 py-8 text-center text-xs text-text-300">
                    {t('No saved workflows match this search.')}
                  </p>
                ) : null}
              </div>
            ) : (
              <div className="relative overflow-hidden rounded-[20px] border border-border-300/80 bg-bg-10 px-6 py-14 text-center">
                <div
                  aria-hidden="true"
                  className="absolute inset-0 opacity-65"
                  style={{
                    backgroundImage:
                      'radial-gradient(circle, color-mix(in oklab, var(--color-text-300) 22%, transparent) 1px, transparent 1px)',
                    backgroundSize: '20px 20px'
                  }}
                />
                <svg
                  aria-hidden="true"
                  viewBox="0 0 320 72"
                  className="mx-auto mb-4 h-16 w-80 max-w-full text-primary"
                >
                  <path
                    d="M 48 36 C 92 36, 92 18, 160 18 S 228 36, 272 36"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.5"
                    strokeDasharray="5 6"
                    opacity=".55"
                  />
                  <path
                    d="M 48 36 C 92 36, 92 54, 160 54 S 228 36, 272 36"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.5"
                    strokeDasharray="5 6"
                    opacity=".35"
                  />
                  <circle
                    cx="48"
                    cy="36"
                    r="7"
                    className="fill-bg-000 stroke-primary"
                    strokeWidth="2"
                  />
                  <circle
                    cx="160"
                    cy="18"
                    r="7"
                    className="fill-bg-000 stroke-primary"
                    strokeWidth="2"
                  />
                  <circle
                    cx="160"
                    cy="54"
                    r="7"
                    className="fill-bg-000 stroke-primary"
                    strokeWidth="2"
                  />
                  <circle
                    cx="272"
                    cy="36"
                    r="7"
                    className="fill-bg-000 stroke-primary"
                    strokeWidth="2"
                  />
                </svg>
                <div className="relative">
                  <p className="text-sm font-semibold text-text-000">
                    {t('No saved workflows yet')}
                  </p>
                  <p className="mx-auto mt-1 max-w-md text-xs leading-5 text-text-300">
                    {t(
                      'Open a template to adapt it, or create a blank workflow and add the Skills you use.'
                    )}
                  </p>
                  <Button type="button" className="mt-4" variant="outline" onClick={createBlank}>
                    <Plus className="size-4" aria-hidden="true" />
                    {t('Create a blank workflow')}
                  </Button>
                </div>
              </div>
            )}
          </section>
        </div>
      </SomaPageShell>
    )
  }

  const currentWorkflow = editor.workflow
  const currentStepGroup = findWorkflowStepDomainGroup(currentWorkflow.domain, workflowStepCatalog)
  const effectiveStepDomain =
    stepDomain === '__current__' ? (currentStepGroup?.domain ?? '__all__') : stepDomain
  const scopedStepGroups =
    effectiveStepDomain === '__all__'
      ? workflowStepCatalog
      : workflowStepCatalog.filter((group) => group.domain === effectiveStepDomain)
  const normalizedStepQuery = stepQuery.trim().toLowerCase()
  const stepScopeCount = scopedStepGroups.reduce((total, group) => total + group.steps.length, 0)
  const stepCategoryCounts = WORKFLOW_CATEGORIES.map((category) => ({
    category,
    count: scopedStepGroups.reduce(
      (total, group) => total + group.steps.filter((step) => step.category === category.id).length,
      0
    )
  }))
  const visibleStepGroups = scopedStepGroups.flatMap((group) => {
    const matchingSteps = group.steps.filter(
      (step) =>
        (stepCategoryFilter === 'all' || step.category === stepCategoryFilter) &&
        (!normalizedStepQuery ||
          `${step.title} ${step.description} ${group.domain}`
            .toLowerCase()
            .includes(normalizedStepQuery))
    )
    return matchingSteps.length > 0
      ? [
          {
            domain: group.domain,
            steps: matchingSteps.slice(0, stepResultLimit)
          }
        ]
      : []
  })
  const visibleStepCount = visibleStepGroups.reduce((total, group) => total + group.steps.length, 0)

  const renderWorkflowModule = (module: WorkflowCatalogModule): React.JSX.Element => (
    <button
      key={module.catalogKey}
      type="button"
      onClick={() => bindCapability(module)}
      className="group flex w-full items-start gap-2 rounded-lg border border-transparent px-2.5 py-2 text-left hover:border-border-300 hover:bg-bg-000"
      aria-label={t('Bind {{name}} to the selected step', { name: module.title })}
    >
      <span
        className={cn(
          'mt-0.5 grid size-7 shrink-0 place-items-center rounded-md',
          module.sourceLabel === 'connector'
            ? 'bg-sky-500/10'
            : module.category === 'output'
              ? 'bg-amber-500/10'
              : module.category === 'prep'
                ? 'bg-teal-500/10'
                : module.category === 'input'
                  ? 'bg-sky-500/10'
                  : 'bg-violet-500/10'
        )}
        aria-hidden="true"
      >
        {module.sourceLabel === 'connector' ? (
          <Database className="size-3.5 text-sky-600 dark:text-sky-300" />
        ) : (
          <BookMarked
            className={cn(
              'size-3.5',
              module.category === 'output'
                ? 'text-amber-600 dark:text-amber-300'
                : module.category === 'prep'
                  ? 'text-teal-600 dark:text-teal-300'
                  : module.category === 'input'
                    ? 'text-sky-600 dark:text-sky-300'
                    : 'text-violet-600 dark:text-violet-300'
            )}
          />
        )}
      </span>
      <span className="min-w-0 flex-1">
        <span className="line-clamp-2 block text-xs font-medium leading-4 text-text-000">
          {module.title}
        </span>
        <span className="mt-0.5 line-clamp-1 block text-xs text-text-300">
          {module.direction || module.subject} ·{' '}
          {module.sourceLabel === 'connector' ? t('Data source') : t('Skill')}
        </span>
      </span>
      <ChevronRight
        className="mt-1 size-3 shrink-0 text-text-300/55 group-hover:text-primary"
        aria-hidden="true"
      />
    </button>
  )

  const renderStepBrowser = (): React.JSX.Element => (
    <div className="min-w-0">
      <div className="relative">
        <Search
          className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-text-300"
          aria-hidden="true"
        />
        <Input
          value={stepQuery}
          onChange={(event) => {
            setStepQuery(event.target.value)
            setStepResultLimit(40)
          }}
          placeholder={t('Search research steps')}
          aria-label={t('Search workflow steps')}
          className="h-8 pl-8 text-xs"
        />
      </div>
      <div className="mt-2 grid grid-cols-[minmax(0,1fr)_92px] gap-1.5">
        <select
          value={effectiveStepDomain}
          onChange={(event) => {
            setStepDomain(event.target.value)
            setStepResultLimit(40)
          }}
          aria-label={t('Step professional domain')}
          className="h-8 min-w-0 rounded-lg border border-border-300 bg-bg-000 px-2 text-xs text-text-000 outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <option value="__all__">{t('All research domains')}</option>
          {workflowStepCatalog.map((group) => (
            <option key={group.domain} value={group.domain}>
              {group.domain}
            </option>
          ))}
        </select>
        <select
          value={stepCategoryFilter}
          onChange={(event) => {
            setStepCategoryFilter(event.target.value as StepCategoryFilter)
            setStepResultLimit(40)
          }}
          aria-label={t('Step phase')}
          className="h-8 rounded-lg border border-border-300 bg-bg-000 px-2 text-xs text-text-000 outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <option value="all">{t('All phases')}</option>
          {stepCategoryCounts.map(({ category, count }) => (
            <option key={category.id} value={category.id}>
              {t(category.label)} · {count}
            </option>
          ))}
        </select>
      </div>
      <button
        type="button"
        draggable
        onDragStart={(event) => {
          event.dataTransfer.setData(
            WORKFLOW_STEP_DRAG_TYPE,
            JSON.stringify({
              title: t('Untitled step'),
              description: '',
              category: 'analysis'
            } satisfies WorkflowStepPayload)
          )
          event.dataTransfer.effectAllowed = 'copy'
        }}
        onClick={() =>
          addStep({
            title: t('Untitled step'),
            description: '',
            category: 'analysis'
          })
        }
        className="mt-2 flex w-full items-center gap-2 rounded-lg border border-dashed border-border-300 px-2.5 py-2 text-left text-xs text-text-100 hover:border-primary/50 hover:bg-bg-000"
      >
        <Plus className="size-3.5" aria-hidden="true" />
        {t('Blank step')}
      </button>
      <div className="mt-2 max-h-[210px] space-y-2 overflow-y-auto pr-0.5 lg:max-h-[calc(100vh-290px)]">
        <div className="flex items-center justify-between px-1 text-xs text-text-300">
          <span>
            {normalizedStepQuery || stepCategoryFilter !== 'all'
              ? t('Matching steps')
              : t('{{count}} available steps', { count: stepScopeCount })}
          </span>
          {normalizedStepQuery || stepCategoryFilter !== 'all' ? (
            <span className="tabular-nums">
              {visibleStepCount}/{stepScopeCount}
            </span>
          ) : null}
        </div>
        {visibleStepGroups.map((group) => (
          <div key={group.domain}>
            <div className="flex items-center justify-between gap-2 px-1.5 py-1.5">
              <span className="line-clamp-1 text-xs font-semibold text-text-100">
                {group.domain}
              </span>
              <span className="shrink-0 text-xs tabular-nums text-text-300">
                {group.steps.length}
              </span>
            </div>
            <div className="space-y-1">
              {group.steps.map((step) => {
                const category = categoryPresentation(step.category)
                return (
                  <button
                    key={step.key}
                    type="button"
                    draggable
                    onDragStart={(event) => {
                      event.dataTransfer.setData(
                        WORKFLOW_STEP_DRAG_TYPE,
                        JSON.stringify({
                          title: step.title,
                          description: step.description,
                          category: step.category
                        } satisfies WorkflowStepPayload)
                      )
                      event.dataTransfer.effectAllowed = 'copy'
                    }}
                    onClick={() => addCatalogStep(step)}
                    className="group flex w-full items-start gap-2 rounded-lg border border-transparent px-2.5 py-2 text-left hover:border-border-300 hover:bg-bg-000"
                    title={step.description}
                  >
                    <span
                      className={cn(
                        'mt-0.5 grid size-6 shrink-0 place-items-center rounded-md text-xs font-semibold',
                        category.softClass
                      )}
                      aria-hidden="true"
                    >
                      {step.title.slice(0, 1)}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="line-clamp-2 block text-xs font-medium leading-4 text-text-000">
                        {step.title}
                      </span>
                      <span className="mt-0.5 line-clamp-1 block text-xs text-text-300">
                        {t(category.label)} · {step.description}
                      </span>
                    </span>
                    <Plus
                      className="mt-1 size-3 shrink-0 text-text-300/55 group-hover:text-primary"
                      aria-hidden="true"
                    />
                  </button>
                )
              })}
            </div>
          </div>
        ))}
        {visibleStepCount === 0 ? (
          <div className="rounded-lg border border-dashed border-border-300 px-3 py-6 text-center text-xs leading-4 text-text-300">
            {t('No research steps match this search. Add a blank step to describe your own.')}
          </div>
        ) : null}
        {visibleStepCount < stepScopeCount ? (
          <button
            type="button"
            onClick={() => setStepResultLimit((limit) => limit + 40)}
            className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-dashed border-border-300 px-2 py-2 text-xs text-text-300 hover:border-primary/40 hover:text-text-000"
          >
            <Plus className="size-3" aria-hidden="true" />
            {t('Show more steps')}
          </button>
        ) : null}
      </div>
    </div>
  )

  const renderCapabilityBrowser = (): React.JSX.Element => (
    <div className="min-w-0">
      <div className="mb-2 rounded-lg border border-border-300/70 bg-bg-000 px-2.5 py-2">
        <p className="text-xs font-semibold text-text-300">{t('Binding target')}</p>
        <p className="mt-0.5 line-clamp-2 text-xs font-medium leading-4 text-text-000">
          {selectedNode?.title || t('Select a step on the canvas first')}
        </p>
        <p className="mt-0.5 text-xs leading-3.5 text-text-300">
          {t(
            'Capabilities provide methods or data access. They do not define the research sequence.'
          )}
        </p>
      </div>
      <div className="relative">
        <Search
          className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-text-300"
          aria-hidden="true"
        />
        <Input
          value={moduleQuery}
          onChange={(event) => {
            setModuleQuery(event.target.value)
            setModuleResultLimit(24)
          }}
          placeholder={t('Search capabilities or data sources')}
          aria-label={t('Search workflow capabilities')}
          className="h-8 pl-8 text-xs"
        />
      </div>
      <div
        role="group"
        aria-label={t('Filter workflow capabilities')}
        className="mt-2 grid grid-cols-3 gap-1 rounded-lg bg-bg-200/65 p-0.5"
      >
        {(
          [
            ['all', t('All'), moduleCounts.all],
            ['skill', t('Skills'), moduleCounts.skill],
            ['connector', t('Data sources'), moduleCounts.connector]
          ] as const
        ).map(([filter, label, count]) => (
          <button
            key={filter}
            type="button"
            aria-pressed={moduleFilter === filter}
            onClick={() => {
              setModuleFilter(filter)
              setModuleDomain('')
              setModuleResultLimit(24)
            }}
            className={cn(
              'rounded-md px-1.5 py-1 text-xs font-medium transition-colors',
              moduleFilter === filter
                ? 'bg-bg-000 text-text-000 shadow-sm'
                : 'text-text-300 hover:text-text-000'
            )}
          >
            {label}
            <span className="ml-1 tabular-nums opacity-55">{count}</span>
          </button>
        ))}
      </div>
      <div className="mt-2 max-h-[210px] space-y-1 overflow-y-auto pr-0.5 lg:max-h-[calc(100vh-382px)]">
        {!skillsLoaded || !connectorsLoaded ? (
          <div className="px-2 py-6 text-center text-xs leading-5 text-text-300">
            {t('Loading modules…')}
          </div>
        ) : normalizedModuleQuery ? (
          <>
            <div className="flex items-center justify-between px-1 py-1 text-xs">
              <span className="font-semibold text-text-100">{t('Search results')}</span>
              <span className="tabular-nums text-text-300">{matchedModules.length}</span>
            </div>
            {visibleModuleSubjects.map((group) => (
              <div key={group.key} className="pb-1.5">
                <div className="flex items-center justify-between gap-2 px-1.5 py-1.5 text-xs font-semibold text-text-300">
                  <span className="line-clamp-1">
                    {t(group.professionalGroupLabel)} · {group.subject}
                  </span>
                  <span className="shrink-0 tabular-nums">{group.modules.length}</span>
                </div>
                {group.modules.map(renderWorkflowModule)}
              </div>
            ))}
          </>
        ) : selectedModuleDomain ? (
          <>
            <button
              type="button"
              onClick={() => {
                setModuleDomain('')
                setModuleResultLimit(24)
              }}
              className="flex w-full items-center gap-1.5 rounded-md px-1.5 py-1.5 text-left text-xs text-text-300 hover:bg-bg-000 hover:text-text-000"
            >
              <ArrowLeft className="size-3" aria-hidden="true" />
              {t('Back to all domains')}
            </button>
            <div className="flex items-start justify-between gap-2 px-1.5 pb-2 pt-1">
              <div>
                <p className="text-xs font-semibold leading-4 text-text-000">
                  {t(selectedModuleDomain.domain.label)}
                </p>
                <p className="mt-0.5 text-xs text-text-300">
                  {t('{{count}} modules', { count: selectedModuleDomain.modules.length })}
                </p>
              </div>
              <span className="rounded-full bg-bg-200 px-1.5 py-0.5 text-xs tabular-nums text-text-300">
                {selectedModuleDomain.subjects}
              </span>
            </div>
            {visibleModuleSubjects.map((group) => (
              <div key={group.key} className="pb-1.5">
                <div className="flex items-center justify-between gap-2 px-1.5 py-1.5 text-xs font-semibold text-text-300">
                  <span className="line-clamp-1">{group.subject}</span>
                  <span className="shrink-0 tabular-nums">{group.modules.length}</span>
                </div>
                {group.modules.map(renderWorkflowModule)}
              </div>
            ))}
          </>
        ) : (
          <>
            <div className="flex items-center justify-between px-1 py-1.5">
              <span className="text-xs font-semibold text-text-100">
                {t('Choose a professional domain')}
              </span>
              <span className="text-xs tabular-nums text-text-300">
                {moduleDomainGroups.length}
              </span>
            </div>
            {moduleDomainGroups.map((group) => (
              <button
                key={group.id}
                type="button"
                onClick={() => {
                  setModuleDomain(group.id)
                  setModuleResultLimit(24)
                }}
                className="group flex w-full items-center gap-2 rounded-lg border border-transparent px-2.5 py-2.5 text-left hover:border-border-300 hover:bg-bg-000"
              >
                <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-primary/8">
                  <Layers3 className="size-3.5 text-primary" aria-hidden="true" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="line-clamp-2 block text-xs font-semibold leading-4 text-text-000">
                    {t(group.domain.label)}
                  </span>
                  <span className="mt-0.5 line-clamp-1 block text-xs leading-3.5 text-text-300">
                    {t(group.domain.description)}
                  </span>
                  <span className="mt-0.5 block text-xs text-text-300">
                    {t('{{count}} modules', { count: group.modules.length })} ·{' '}
                    {t('{{count}} research directions', { count: group.subjects })}
                  </span>
                </span>
                <ChevronRight
                  className="size-3.5 shrink-0 text-text-300/55 group-hover:text-primary"
                  aria-hidden="true"
                />
              </button>
            ))}
          </>
        )}
        {scopedModules.length > visibleModules.length ? (
          <button
            type="button"
            onClick={() => setModuleResultLimit((limit) => limit + 24)}
            className="mt-1 flex w-full items-center justify-center gap-1.5 rounded-lg border border-dashed border-border-300 px-2 py-2 text-xs text-text-300 hover:border-primary/40 hover:text-text-000"
          >
            <Plus className="size-3" aria-hidden="true" />
            {t('Show more modules')}
          </button>
        ) : null}
        {normalizedModuleQuery && matchedModules.length === 0 ? (
          <div className="px-2 py-6 text-center text-xs leading-5 text-text-300">
            {t('No enabled modules match this search.')}
          </div>
        ) : null}
      </div>
    </div>
  )

  return (
    <SomaPageShell scrollResetKey={`workflow:${currentWorkflow.id}`}>
      <div className="flex min-h-full min-w-0 flex-col bg-bg-000">
        <header className="sticky top-0 z-30 flex min-h-14 flex-wrap items-center gap-2 border-b border-border-300/80 bg-bg-000/95 px-4 py-2 backdrop-blur">
          <Button type="button" variant="ghost" size="sm" onClick={closeEditor}>
            <ArrowLeft className="size-4" aria-hidden="true" />
            {t('Workflows')}
          </Button>
          <div className="mx-1 h-5 w-px bg-border-300" aria-hidden="true" />
          <div className="flex items-center rounded-lg border border-border-300/80 bg-bg-10 p-0.5">
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              disabled={editor.past.length === 0}
              onClick={undoDraft}
              aria-label={t('Undo')}
              title={`${t('Undo')} (Ctrl+Z)`}
            >
              <Undo2 className="size-3.5" aria-hidden="true" />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              disabled={editor.future.length === 0}
              onClick={redoDraft}
              aria-label={t('Redo')}
              title={`${t('Redo')} (Ctrl+Y)`}
            >
              <Redo2 className="size-3.5" aria-hidden="true" />
            </Button>
          </div>
          <div className="min-w-0 flex-1">
            <Input
              ref={nameInputRef}
              value={currentWorkflow.name}
              maxLength={WORKFLOW_LIMITS.name}
              onChange={(event) => updateDraft({ ...currentWorkflow, name: event.target.value })}
              aria-label={t('Workflow name')}
              placeholder={t('Untitled workflow')}
              className="h-8 max-w-[520px] border-transparent bg-transparent px-2 text-[15px] font-semibold shadow-none hover:border-border-300 focus-visible:border-border-300"
            />
            <div className="px-2 text-xs text-text-300">
              {editor.dirty ? t('Saving changes…') : t('Saved locally')}
            </div>
          </div>
          <Button type="button" variant="outline" size="sm" onClick={() => exportDraft('json')}>
            <Download className="size-3.5" aria-hidden="true" />
            {t('Export JSON')}
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void copyDraftReference()}
          >
            <ClipboardCopy className="size-3.5" aria-hidden="true" />
            {t('Copy workflow brief')}
          </Button>
          <Button type="button" variant="outline" size="sm" onClick={() => void startNewResearch()}>
            <Sparkles className="size-3.5" aria-hidden="true" />
            {t('Use in research')}
          </Button>
          <Button type="button" size="sm" onClick={saveDraft}>
            <Save className="size-3.5" aria-hidden="true" />
            {t('Save workflow')}
          </Button>
        </header>

        {notice ? (
          <div
            role="status"
            className="flex items-center justify-between gap-3 border-b border-primary/15 bg-primary/5 px-4 py-2 text-xs text-text-100"
          >
            <span>{notice}</span>
            <button
              type="button"
              className="text-text-300 underline-offset-2 hover:text-text-000 hover:underline"
              onClick={() => setNotice(undefined)}
            >
              {t('Dismiss')}
            </button>
          </div>
        ) : null}
        <div className="grid min-h-0 flex-1 grid-cols-1 lg:grid-cols-[260px_minmax(0,1fr)] xl:grid-cols-[260px_minmax(0,1fr)_288px]">
          <aside className="min-h-0 border-b border-border-300/80 bg-bg-10 p-3 lg:border-b-0 lg:border-r">
            <div className="px-1 pb-2">
              <div className="flex items-center gap-2">
                <GitBranch className="size-4 text-primary" aria-hidden="true" />
                <span className="text-xs font-semibold text-text-000">
                  {t('Workflow construction')}
                </span>
              </div>
              <p className="mt-1 text-xs leading-4 text-text-300">
                {t('Steps define the research sequence. Capabilities are bound only when needed.')}
              </p>
            </div>
            <div
              role="tablist"
              aria-label={t('Workflow resources')}
              className="grid grid-cols-2 gap-1 rounded-lg bg-bg-200/65 p-0.5"
            >
              <button
                type="button"
                role="tab"
                aria-selected={editorResourcePanel === 'steps'}
                onClick={() => setEditorResourcePanel('steps')}
                className={cn(
                  'flex items-center justify-center gap-1.5 rounded-md px-1.5 py-1.5 text-xs font-medium transition-colors',
                  editorResourcePanel === 'steps'
                    ? 'bg-bg-000 text-text-000 shadow-sm'
                    : 'text-text-300 hover:text-text-000'
                )}
              >
                {t('Research steps')}
                <span className="tabular-nums opacity-55">{workflowStepCount}</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={editorResourcePanel === 'capabilities'}
                onClick={() => setEditorResourcePanel('capabilities')}
                className={cn(
                  'flex items-center justify-center gap-1.5 rounded-md px-1.5 py-1.5 text-xs font-medium transition-colors',
                  editorResourcePanel === 'capabilities'
                    ? 'bg-bg-000 text-text-000 shadow-sm'
                    : 'text-text-300 hover:text-text-000'
                )}
              >
                {t('Capability resources')}
                <span className="tabular-nums opacity-55">{workflowModules.length}</span>
              </button>
            </div>
            <div className="mt-2">
              {editorResourcePanel === 'steps' ? renderStepBrowser() : renderCapabilityBrowser()}
            </div>
          </aside>

          <section className="flex min-h-[560px] min-w-0 flex-col p-2.5 sm:p-3">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2 px-1">
              <div className="flex items-center gap-2 text-xs text-text-300">
                <GitBranch className="size-3.5" aria-hidden="true" />
                {t('{{nodes}} steps · {{edges}} connections', {
                  nodes: currentWorkflow.nodes.length,
                  edges: currentWorkflow.edges.length
                })}
              </div>
              <Button
                type="button"
                variant="ghost"
                size="xs"
                disabled={currentWorkflow.nodes.length === 0}
                onClick={() => {
                  updateDraft(autoLayoutWorkflow(currentWorkflow))
                  setSelection(undefined)
                }}
              >
                <WandSparkles className="size-3" aria-hidden="true" />
                {t('Auto layout')}
              </Button>
            </div>
            <WorkflowCanvas
              workflow={currentWorkflow}
              selection={selection}
              onSelectionChange={setSelection}
              onMoveNode={(nodeId, x, y) =>
                updateNode(
                  nodeId,
                  {
                    x: Math.round(x),
                    y: Math.round(y)
                  },
                  'move'
                )
              }
              onConnect={connect}
              onDropStep={(payload, point) => addStep(payload, point)}
              onRequestNodeDetails={(nodeId) => setSelection({ type: 'node', id: nodeId })}
              moduleTitles={moduleTitles}
            />
          </section>

          <aside className="min-h-0 overflow-y-auto border-t border-border-300/80 bg-bg-10 p-3 xl:border-l xl:border-t-0">
            {readiness ? (
              <div
                data-testid="workflow-readiness"
                className="mb-3 rounded-xl border border-border-300/80 bg-bg-000 p-3"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-xs font-semibold text-text-300">{t('Workflow readiness')}</p>
                    <p className="mt-1 text-[13px] font-semibold text-text-000">
                      {readiness.blockingCount > 0
                        ? t('Needs review')
                        : readiness.attentionCount > 0
                          ? t('Almost ready')
                          : t('Ready to use')}
                    </p>
                  </div>
                  <span
                    className={cn(
                      'grid size-11 place-items-center rounded-full border text-[13px] font-bold tabular-nums',
                      readiness.blockingCount > 0
                        ? 'border-destructive/25 bg-destructive/8 text-destructive'
                        : readiness.attentionCount > 0
                          ? 'border-amber-500/25 bg-amber-500/8 text-amber-700 dark:text-amber-300'
                          : 'border-primary/25 bg-primary/8 text-primary'
                    )}
                  >
                    {readiness.score}
                  </span>
                </div>
                <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-bg-200">
                  <div
                    className={cn(
                      'h-full rounded-full transition-[width]',
                      readiness.blockingCount > 0
                        ? 'bg-destructive'
                        : readiness.attentionCount > 0
                          ? 'bg-amber-500'
                          : 'bg-primary'
                    )}
                    style={{ width: `${readiness.score}%` }}
                  />
                </div>
                {readiness.issues.length > 0 ? (
                  <div className="mt-2.5 space-y-1">
                    {readiness.issues.slice(0, 3).map((issue) => (
                      <button
                        key={issue.id}
                        type="button"
                        disabled={!issue.nodeId}
                        onClick={() => {
                          if (!issue.nodeId) return
                          setSelection({ type: 'node', id: issue.nodeId })
                        }}
                        className={cn(
                          'flex w-full items-start gap-1.5 rounded-md px-1 py-1 text-left text-xs leading-4',
                          issue.nodeId ? 'hover:bg-bg-100' : 'cursor-default'
                        )}
                      >
                        {issue.level === 'blocking' ? (
                          <AlertTriangle
                            className="mt-0.5 size-3 shrink-0 text-destructive"
                            aria-hidden="true"
                          />
                        ) : (
                          <CircleCheck
                            className="mt-0.5 size-3 shrink-0 text-text-300"
                            aria-hidden="true"
                          />
                        )}
                        <span className="text-text-300">{t(issue.message)}</span>
                      </button>
                    ))}
                  </div>
                ) : (
                  <p className="mt-2 flex items-center gap-1.5 text-xs text-primary">
                    <CircleCheck className="size-3" aria-hidden="true" />
                    {t('No readiness issues found.')}
                  </p>
                )}
              </div>
            ) : null}
            {selectedNode ? (
              <div className="space-y-3">
                <div className="rounded-xl border border-border-300/80 bg-bg-000 p-3">
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={cn(
                        'rounded-full px-2 py-0.5 text-xs font-semibold',
                        selectedCategory?.softClass
                      )}
                    >
                      {selectedCategory ? t(selectedCategory.label) : t('Analysis')}
                    </span>
                    <span className="text-xs font-medium tabular-nums text-text-300">
                      {t('Step {{number}}', {
                        number: String(selectedNodeIndex + 1).padStart(2, '0')
                      })}
                    </span>
                  </div>
                  <p className="mt-2 line-clamp-2 text-sm font-semibold leading-5 text-text-000">
                    {selectedNode.title || t('Untitled step')}
                  </p>
                </div>
                <label className="block">
                  <span className="mb-1 block text-xs font-medium text-text-100">{t('Name')}</span>
                  <Input
                    value={selectedNode.title}
                    maxLength={WORKFLOW_LIMITS.nodeTitle}
                    onChange={(event) => updateNode(selectedNode.id, { title: event.target.value })}
                  />
                </label>
                <label className="block">
                  <span className="mb-1 block text-xs font-medium text-text-100">
                    {t('Category')}
                  </span>
                  <select
                    value={selectedNode.category}
                    onChange={(event) =>
                      updateNode(selectedNode.id, {
                        category: event.target.value as WorkflowCategory
                      })
                    }
                    className="h-8 w-full rounded-lg border border-input bg-bg-000 px-2 text-xs text-text-000 outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    {WORKFLOW_CATEGORIES.map((category) => (
                      <option key={category.id} value={category.id}>
                        {t(category.label)}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block">
                  <span className="mb-1 block text-xs font-medium text-text-100">
                    {t('Research guidance')}
                  </span>
                  <Textarea
                    value={selectedNode.description}
                    maxLength={WORKFLOW_LIMITS.nodeDescription}
                    onChange={(event) =>
                      updateNode(selectedNode.id, { description: event.target.value })
                    }
                    className="min-h-28 text-xs leading-5"
                    placeholder={t('What should happen in this step, and what must be checked?')}
                  />
                </label>
                <div className="rounded-xl border border-border-300/80 bg-bg-000 p-2.5">
                  <p className="text-xs font-semibold text-text-100">{t('Step contract')}</p>
                  <div className="mt-2 space-y-2">
                    <label className="block">
                      <span className="mb-1 block text-xs text-text-300">
                        {t('Expected input')}
                      </span>
                      <Textarea
                        value={selectedNode.input ?? ''}
                        maxLength={WORKFLOW_LIMITS.nodeContract}
                        onChange={(event) =>
                          updateNode(selectedNode.id, { input: event.target.value })
                        }
                        className="min-h-16 text-xs leading-4"
                        placeholder={t('Files, data, parameters, or decisions needed here')}
                      />
                    </label>
                    <label className="block">
                      <span className="mb-1 block text-xs text-text-300">
                        {t('Expected output')}
                      </span>
                      <Textarea
                        value={selectedNode.output ?? ''}
                        maxLength={WORKFLOW_LIMITS.nodeContract}
                        onChange={(event) =>
                          updateNode(selectedNode.id, { output: event.target.value })
                        }
                        className="min-h-16 text-xs leading-4"
                        placeholder={t('What this step must produce')}
                      />
                    </label>
                    <label className="block">
                      <span className="mb-1 block text-xs text-text-300">{t('Quality check')}</span>
                      <Textarea
                        value={selectedNode.qualityCheck ?? ''}
                        maxLength={WORKFLOW_LIMITS.nodeContract}
                        onChange={(event) =>
                          updateNode(selectedNode.id, { qualityCheck: event.target.value })
                        }
                        className="min-h-16 text-xs leading-4"
                        placeholder={t('Evidence required before this step is complete')}
                      />
                    </label>
                  </div>
                </div>
                <div className="rounded-xl border border-border-300 bg-bg-000 p-3">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-semibold text-text-300">{t('Bound capability')}</p>
                    <button
                      type="button"
                      onClick={() => setEditorResourcePanel('capabilities')}
                      className="text-xs font-medium text-primary hover:underline"
                    >
                      {selectedNode.module ? t('Change') : t('Choose capability')}
                    </button>
                  </div>
                  {selectedNode.module ? (
                    <>
                      <p className="mt-1 text-xs font-semibold leading-4 text-text-000">
                        {selectedLinkedModule?.title ??
                          t(
                            selectedNode.module.kind === 'connector'
                              ? 'Data connector'
                              : 'Research method'
                          )}
                      </p>
                      <p className="mt-0.5 text-xs leading-4 text-text-300">
                        {selectedNode.module.kind === 'connector' ? t('Connector') : t('Skill')}
                        {selectedLinkedModule?.domain ? ` · ${selectedLinkedModule.domain}` : ''}
                      </p>
                      <button
                        type="button"
                        onClick={unbindCapability}
                        className="mt-1.5 text-xs text-text-300 hover:text-destructive"
                      >
                        {t('Use automatic capability selection')}
                      </button>
                      <details className="mt-2 border-t border-border-300/60 pt-2">
                        <summary className="cursor-pointer list-none text-xs text-text-300 hover:text-text-100">
                          {t('Technical identifier')}
                        </summary>
                        <code className="mt-1 block break-all rounded-md bg-bg-100 px-1.5 py-1 text-xs text-text-300">
                          {selectedNode.module.kind}:{selectedNode.module.id}
                        </code>
                      </details>
                    </>
                  ) : (
                    <p className="mt-1.5 text-xs leading-4 text-text-300">
                      {t(
                        'No capability is bound. The research agent will choose a suitable method or data source during execution.'
                      )}
                    </p>
                  )}
                </div>
                {capabilityRecommendations.length > 0 ? (
                  <div className="rounded-xl border border-border-300 bg-bg-000 p-3">
                    <p className="text-xs font-semibold text-text-300">
                      {t('Recommended capabilities')}
                    </p>
                    <p className="mt-0.5 text-xs leading-3.5 text-text-300">
                      {t('Ranked from this step and its research domain. Review before binding.')}
                    </p>
                    <div className="mt-2 space-y-1">
                      {capabilityRecommendations.map(({ capability }) => (
                        <button
                          key={capability.catalogKey}
                          type="button"
                          onClick={() => bindCapability(capability)}
                          className="group flex w-full items-start gap-2 rounded-lg border border-transparent px-2 py-1.5 text-left hover:border-border-300 hover:bg-bg-100"
                        >
                          <span className="mt-0.5 grid size-6 shrink-0 place-items-center rounded-md bg-primary/8">
                            {capability.sourceLabel === 'connector' ? (
                              <Database className="size-3 text-sky-600 dark:text-sky-300" />
                            ) : (
                              <BookMarked className="size-3 text-primary" />
                            )}
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="line-clamp-1 block text-xs font-medium text-text-000">
                              {capability.title}
                            </span>
                            <span className="mt-0.5 line-clamp-1 block text-xs text-text-300">
                              {capability.direction || capability.subject} ·{' '}
                              {capability.sourceLabel === 'connector'
                                ? t('Data source')
                                : t('Skill')}
                            </span>
                          </span>
                          <Plus
                            className="mt-1 size-3 shrink-0 text-text-300/55 group-hover:text-primary"
                            aria-hidden="true"
                          />
                        </button>
                      ))}
                    </div>
                  </div>
                ) : null}
                <Button
                  type="button"
                  variant="destructive"
                  size="sm"
                  className="w-full"
                  onClick={removeSelection}
                >
                  <Trash2 className="size-3.5" aria-hidden="true" />
                  {t('Delete step')}
                </Button>
              </div>
            ) : selectedEdge ? (
              <div className="space-y-3">
                <p className="text-xs font-semibold text-primary">{t('Selected connection')}</p>
                <p className="text-sm font-semibold text-text-000">
                  {currentWorkflow.nodes.find((node) => node.id === selectedEdge.from)?.title ||
                    t('Unknown step')}
                  <span className="px-1.5 text-text-300">→</span>
                  {currentWorkflow.nodes.find((node) => node.id === selectedEdge.to)?.title ||
                    t('Unknown step')}
                </p>
                <Button
                  type="button"
                  variant="destructive"
                  size="sm"
                  className="w-full"
                  onClick={removeSelection}
                >
                  <Trash2 className="size-3.5" aria-hidden="true" />
                  {t('Delete connection')}
                </Button>
              </div>
            ) : (
              <div className="space-y-3">
                <p className="text-xs font-semibold text-primary">{t('Workflow details')}</p>
                <label className="block">
                  <span className="mb-1 block text-xs font-medium text-text-100">
                    {t('Domain')}
                  </span>
                  <Input
                    value={currentWorkflow.domain}
                    maxLength={WORKFLOW_LIMITS.domain}
                    onChange={(event) =>
                      updateDraft({ ...currentWorkflow, domain: event.target.value })
                    }
                    placeholder={t('General research')}
                  />
                </label>
                <label className="block">
                  <span className="mb-1 block text-xs font-medium text-text-100">
                    {t('Purpose')}
                  </span>
                  <Textarea
                    value={currentWorkflow.description}
                    maxLength={WORKFLOW_LIMITS.description}
                    onChange={(event) =>
                      updateDraft({ ...currentWorkflow, description: event.target.value })
                    }
                    className="min-h-32 text-xs leading-5"
                    placeholder={t('Describe when the agent should use this workflow.')}
                  />
                </label>
                <div className="rounded-xl border border-border-300 bg-bg-000 p-3">
                  <p className="text-xs font-semibold text-text-000">{t('Usage mode')}</p>
                  <p className="mt-0.5 text-xs leading-4 text-text-300">
                    {t('Choose how the agent should apply this workflow in research.')}
                  </p>
                  <div className="mt-2 space-y-1.5">
                    {(
                      [
                        ['guide', 'Research guide', 'Adapt steps as the task evolves'],
                        ['plan', 'Plan first', 'Generate a reviewable execution plan'],
                        ['execute', 'Execute steps', 'Follow dependencies and attach evidence']
                      ] as const
                    ).map(([mode, label, description]) => (
                      <button
                        key={mode}
                        type="button"
                        aria-pressed={currentWorkflow.mode === mode}
                        onClick={() => updateDraft({ ...currentWorkflow, mode })}
                        className={cn(
                          'flex w-full items-start gap-2 rounded-lg border px-2.5 py-2 text-left transition-colors',
                          currentWorkflow.mode === mode
                            ? 'border-primary/35 bg-primary/5'
                            : 'border-transparent hover:border-border-300 hover:bg-bg-100'
                        )}
                      >
                        <span
                          className={cn(
                            'mt-1 size-2 shrink-0 rounded-full',
                            currentWorkflow.mode === mode ? 'bg-primary' : 'bg-text-300/45'
                          )}
                        />
                        <span>
                          <span className="block text-xs font-medium text-text-000">
                            {t(label)}
                          </span>
                          <span className="mt-0.5 block text-xs leading-4 text-text-300">
                            {t(description)}
                          </span>
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
                <div className="rounded-xl border border-border-300 bg-bg-000 p-3">
                  <p className="text-xs font-semibold text-text-000">{t('Editor controls')}</p>
                  <ul className="mt-2 space-y-1.5 text-xs leading-4 text-text-300">
                    <li>{t('Drag the canvas to pan and use the wheel to zoom.')}</li>
                    <li>{t('Drag a node to move it. Drag its lower dot to connect it.')}</li>
                    <li>{t('Select a node or connection, then press Delete to remove it.')}</li>
                  </ul>
                </div>
              </div>
            )}
          </aside>
        </div>
      </div>
    </SomaPageShell>
  )
}
