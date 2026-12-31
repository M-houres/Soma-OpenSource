import { CONNECTOR_CATALOG } from '@aipoch/connector-builtins/catalog'
import type { ConnectorView, SkillView } from '../../../../shared/settings'
import { formatScientificNotation } from '../../../../shared/scientific-notation'
import { sanitizeSomaProductText } from '../../../../shared/soma-brand-copy'
import coreSkillIds from '../../../../shared/soma-skill-core-ids.json'
import type {
  SomaMarketplaceSkill,
  SomaMarketplaceSkillCatalog,
  SomaMarketplaceSkillDomainId
} from './soma-marketplace-catalog'
import { SOMA_DISCOVERABLE_MARKETPLACE_SKILLS } from './soma-marketplace-catalog'
import {
  findSomaSkillGroup,
  findSomaSkillGroupForSkillId,
  inferSomaSkillGroupId,
  presentSomaSkillGroupDomainId,
  SOMA_CLOUD_MARKETPLACE_SKILLS,
  SOMA_PREINSTALLED_SKILL_ID_SET,
  SOMA_SKILL_ID_BY_LEGACY_ID,
  SOMA_SKILL_GROUPS,
  type SomaSkillGroupDefinition
} from './soma-skill-group-catalog'
import type { SomaOfficialSkillPresentation } from './soma-official-skills.generated'
import {
  SOMA_OFFICIAL_SKILL_INTERNAL_IDS,
  SOMA_OFFICIAL_SKILL_METADATA,
  SOMA_OFFICIAL_SKILL_PRESENTATION,
  SOMA_OFFICIAL_SKILL_TAXONOMY
} from './soma-official-skills.generated'
import { SOMA_SKILL_ID_BY_BUNDLE_NAME } from './soma-skill-bundle-names.generated'
import { findSomaSpecialistExclusiveSkill } from './soma-specialist-skill-presentation'

// Installing a bundled Skill writes a user copy whose id comes from the bundle folder name, while
// package manifests address the same Skill by its catalog id. Resolve both addresses to one
// identity so installed counts, package drill-downs and duplicate installs stay consistent.
export const canonicalSomaSkillId = (raw: string): string => {
  const baseId = raw.replace(/^imported-/iu, '').toLocaleLowerCase()
  const currentId = SOMA_SKILL_ID_BY_LEGACY_ID.get(baseId) ?? baseId
  return SOMA_SKILL_ID_BY_BUNDLE_NAME[currentId] ?? currentId
}

const installedSkillPreference = (skill: SkillView, canonicalId: string): number =>
  (skill.available !== false ? 4 : 0) +
  (skill.enabled ? 2 : 0) +
  (skill.id.toLocaleLowerCase() === canonicalId ? 1 : 0)

// A Skill installed before a rename can leave both the retired and current copies on disk. Every
// user-facing installed list must collapse them by the same canonical identity while retaining the
// actual runtime id of the copy it displays, because enable/delete/detail actions address that id.
export const collapseSomaInstalledSkillDuplicates = (skills: readonly SkillView[]): SkillView[] => {
  const byIdentity = new Map<string, SkillView>()
  for (const skill of skills) {
    const identity = canonicalSomaSkillId(skill.id)
    const current = byIdentity.get(identity)
    if (
      current === undefined ||
      installedSkillPreference(skill, identity) > installedSkillPreference(current, identity)
    ) {
      byIdentity.set(identity, skill)
    }
  }
  return [...byIdentity.values()]
}

export type SomaSkillDomainId =
  | 'clinical'
  | 'public-health'
  | 'life-sciences'
  | 'transcriptomics'
  | 'drug-structure'
  | 'drug-chemistry'
  | 'bioinformatics'
  | 'imaging-pathology'
  | 'methods'
  | 'academic'
  | 'data-tools'

type SomaSkillSourceDomainId =
  'clinical' | 'life-sciences' | 'drug-structure' | 'methods' | 'academic' | 'data-tools'

export type SomaConnectorDomainId =
  'literature' | 'clinical' | 'genomics' | 'omics' | 'structure' | 'chemistry' | 'infrastructure'

type SomaDirectionDefinition = {
  id: string
  label: string
}

type SomaSubjectDefinition = {
  id: string
  label: string
  directions: readonly SomaDirectionDefinition[]
}

type SomaResourceDomainDefinition<Id extends string> = {
  id: Id
  label: string
  description: string
  subjects: readonly SomaSubjectDefinition[]
}

export type SomaResourcePath = {
  domainId: string
  domainLabel: string
  subjectId: string
  subjectLabel: string
  directionId: string
  directionLabel: string
}

export type SomaResourceDirection<T> = {
  id: string
  label: string
  items: T[]
}

export type SomaResourceGroup<T> = {
  id: string
  label: string
  description: string
  items: T[]
  directions: SomaResourceDirection<T>[]
}

export type SomaResourceSection<T> = {
  id: string
  label: string
  description: string
  groups: SomaResourceGroup<T>[]
}

export const formatSomaResourceList = (values: readonly string[], language: string): string => {
  if (language.toLowerCase().startsWith('zh')) return values.join('、')
  try {
    return new Intl.ListFormat(language, { style: 'short', type: 'conjunction' }).format(values)
  } catch {
    return values.join(', ')
  }
}

type SkillPresentationDefinition = {
  name: string
  description: string
  domainId: SomaSkillSourceDomainId
  subjectId: string
  directionId: string
  aliases?: readonly string[]
}

const BASE_SKILL_DOMAINS: readonly SomaResourceDomainDefinition<SomaSkillSourceDomainId>[] = [
  {
    id: 'clinical',
    label: '临床、流行病与循证医学',
    description: '围绕患者、疾病与人群证据开展临床研究和循证综合',
    subjects: [
      {
        id: 'evidence',
        label: '循证医学',
        directions: [{ id: 'evidence-synthesis', label: '证据综合' }]
      },
      {
        id: 'other',
        label: '其他临床研究方向',
        directions: [{ id: 'pending', label: '待复核资源' }]
      }
    ]
  },
  {
    id: 'life-sciences',
    label: '生命科学与多组学',
    description: '从基因组、单细胞和组学数据理解生命过程与疾病机制',
    subjects: [
      {
        id: 'genomics',
        label: '基因组学',
        directions: [{ id: 'genome-modeling', label: '基因组建模' }]
      },
      {
        id: 'single-cell',
        label: '单细胞与空间组学',
        directions: [{ id: 'single-cell-analysis', label: '单细胞分析' }]
      },
      {
        id: 'other',
        label: '其他生命科学方向',
        directions: [{ id: 'pending', label: '待复核资源' }]
      }
    ]
  },
  {
    id: 'drug-structure',
    label: '药物研发、化学与结构生物学',
    description: '预测和设计蛋白、核酸与分子结构，研究结合和功能',
    subjects: [
      {
        id: 'structural-biology',
        label: '结构生物学',
        directions: [{ id: 'structure-prediction', label: '结构预测' }]
      },
      {
        id: 'protein-design',
        label: '蛋白质表示与设计',
        directions: [
          { id: 'protein-representation', label: '蛋白表示' },
          { id: 'sequence-design', label: '序列设计' }
        ]
      },
      {
        id: 'molecular-recognition',
        label: '分子识别',
        directions: [{ id: 'molecular-docking', label: '分子对接' }]
      },
      {
        id: 'other',
        label: '其他药物与结构方向',
        directions: [{ id: 'pending', label: '待复核资源' }]
      }
    ]
  },
  {
    id: 'methods',
    label: '研究方法、统计与机器学习',
    description: '研究设计、统计分析、因果推断与可复现建模方法',
    subjects: [
      {
        id: 'study-design',
        label: '研究设计',
        directions: [{ id: 'design-review', label: '方案设计' }]
      },
      {
        id: 'biostatistics',
        label: '生物统计',
        directions: [{ id: 'statistical-modeling', label: '统计建模' }]
      },
      {
        id: 'machine-learning',
        label: '机器学习',
        directions: [{ id: 'modeling', label: '模型训练与评估' }]
      },
      {
        id: 'other',
        label: '其他方法学方向',
        directions: [{ id: 'pending', label: '待复核资源' }]
      }
    ]
  },
  {
    id: 'academic',
    label: '文献、写作与学术传播',
    description: '检索和综合文献，组织论文叙事，制作规范科研图表',
    subjects: [
      {
        id: 'literature-research',
        label: '文献研究',
        directions: [{ id: 'review', label: '检索与综述' }]
      },
      {
        id: 'scholarly-writing',
        label: '学术写作',
        directions: [{ id: 'narrative', label: '论文叙事' }]
      },
      {
        id: 'scientific-visualization',
        label: '科学可视化',
        directions: [
          { id: 'composition', label: '图表组装' },
          { id: 'style', label: '期刊图表规范' }
        ]
      },
      {
        id: 'other',
        label: '其他学术产出方向',
        directions: [{ id: 'pending', label: '待复核资源' }]
      }
    ]
  },
  {
    id: 'data-tools',
    label: '科研数据、治理与通用工具',
    description: '计算环境、远程执行、工作区配置与通用科研工具',
    subjects: [
      {
        id: 'compute',
        label: '计算与运行环境',
        directions: [
          { id: 'setup', label: '环境搭建' },
          { id: 'management', label: '环境管理' },
          { id: 'remote', label: '远程计算' }
        ]
      },
      {
        id: 'workspace',
        label: '工作区与能力配置',
        directions: [{ id: 'guidance', label: '研究引导' }]
      },
      {
        id: 'other',
        label: '其他通用科研方向',
        directions: [{ id: 'pending', label: '待复核资源' }]
      }
    ]
  }
]

const mergeSkillDomains = (
  domains: readonly SomaResourceDomainDefinition<SomaSkillSourceDomainId>[],
  taxonomy: SomaMarketplaceSkillCatalog['taxonomy']
): readonly SomaResourceDomainDefinition<SomaSkillSourceDomainId>[] =>
  domains.map((domain) => {
    const subjects = domain.subjects.map((subject) => ({
      id: subject.id,
      label: subject.label,
      directions: [...subject.directions]
    }))
    for (const marketplaceSubject of taxonomy.find((entry) => entry.id === domain.id)?.subjects ??
      []) {
      const existing = subjects.find((subject) => subject.id === marketplaceSubject.id)
      if (existing) {
        for (const direction of marketplaceSubject.directions) {
          if (!existing.directions.some((candidate) => candidate.id === direction.id)) {
            existing.directions.push({ id: direction.id, label: direction.label })
          }
        }
      } else {
        subjects.push({
          id: marketplaceSubject.id,
          label: marketplaceSubject.label,
          directions: marketplaceSubject.directions.map((direction) => ({ ...direction }))
        })
      }
    }
    return { ...domain, subjects }
  })

const SKILL_DOMAINS = mergeSkillDomains(BASE_SKILL_DOMAINS, SOMA_OFFICIAL_SKILL_TAXONOMY)

const SKILL_DISPLAY_DOMAINS: readonly SomaResourceDomainDefinition<SomaSkillDomainId>[] = [
  {
    id: 'clinical',
    label: '临床与循证',
    description: '围绕患者、诊疗、临床试验与循证证据开展研究',
    subjects: []
  },
  {
    id: 'public-health',
    label: '流行病与公共卫生',
    description: '研究人群暴露、疾病分布、监测与公共卫生干预',
    subjects: []
  },
  {
    id: 'life-sciences',
    label: '基因组与遗传',
    description: '分析基因、变异、表观调控、通路与遗传机制',
    subjects: []
  },
  {
    id: 'transcriptomics',
    label: '转录组、单细胞与空间组学',
    description: '处理转录组、单细胞、空间组学与轨迹分析任务',
    subjects: []
  },
  {
    id: 'drug-structure',
    label: '蛋白、结构与分子互作',
    description: '预测和分析蛋白结构、分子识别、对接与相互作用',
    subjects: []
  },
  {
    id: 'drug-chemistry',
    label: '药物、药理与化学',
    description: '开展药物化学、成药性、临床药理与化合物研究',
    subjects: []
  },
  {
    id: 'bioinformatics',
    label: '生物信息与公共数据',
    description: '使用公共组学数据、生信流程、多组学整合与转化分析',
    subjects: []
  },
  {
    id: 'imaging-pathology',
    label: '医学影像与计算病理',
    description: '分析医学影像、数字病理、显微图像与相关模型',
    subjects: []
  },
  {
    id: 'methods',
    label: '统计、因果与研究设计',
    description: '设计研究方案，处理统计推断、因果分析与预测建模',
    subjects: []
  },
  {
    id: 'academic',
    label: '文献、证据、写作与可视化',
    description: '检索和综合文献证据，组织论文写作与科研图表',
    subjects: []
  },
  {
    id: 'data-tools',
    label: '通用科研数据与计算',
    description: '管理科研文件、数据、计算环境与可复现工作区',
    subjects: []
  }
]

// Stable upstream subject IDs remain unchanged. This table only changes how Soma groups them
// for researchers; it does not rewrite the vendored catalog or invent new capabilities.
const SKILL_SUBJECT_DISPLAY_DOMAIN: Readonly<Record<string, SomaSkillDomainId>> = {
  'clinical/clinical-practice': 'clinical',
  'clinical/clinical-documentation': 'clinical',
  'clinical/clinical-trials': 'clinical',
  'clinical/evidence': 'clinical',
  'clinical/evidence-medicine': 'clinical',
  'clinical/clinical-statistics': 'methods',
  'clinical/clinical-pharmacology': 'drug-chemistry',
  'clinical/medical-imaging': 'imaging-pathology',
  'clinical/public-health': 'public-health',
  'clinical/multiomics-translational': 'bioinformatics',
  'life-sciences/genomics': 'life-sciences',
  'life-sciences/epigenomics': 'life-sciences',
  'life-sciences/transcriptomics': 'transcriptomics',
  'life-sciences/single-cell': 'transcriptomics',
  'life-sciences/structural-biology': 'drug-structure',
  'life-sciences/proteomics-microbiome': 'bioinformatics',
  'life-sciences/bioinfo-workflow': 'bioinformatics',
  'life-sciences/multiomics-translational': 'bioinformatics',
  'life-sciences/document-tools': 'data-tools',
  'life-sciences/neuro-psych': 'bioinformatics',
  'drug-structure/structural-biology': 'drug-structure',
  'drug-structure/protein-design': 'drug-structure',
  'drug-structure/molecular-recognition': 'drug-structure',
  'drug-structure/chem-tools': 'drug-chemistry',
  'drug-structure/medchem': 'drug-chemistry',
  'methods/biostatistics': 'methods',
  'methods/machine-learning': 'methods',
  'methods/study-design': 'methods',
  'methods/experimental-methods': 'methods',
  'methods/data-software': 'data-tools',
  'methods/file-automation': 'data-tools',
  'methods/systematic-review': 'academic',
  'methods/meta-evidence': 'academic',
  'academic/machine-learning': 'methods',
  'academic/biostatistics': 'methods',
  'academic/epigenomics': 'life-sciences',
  'academic/genomics': 'life-sciences',
  'academic/clinical-documentation': 'clinical',
  'academic/clinical-practice': 'clinical',
  'data-tools/epigenomics': 'life-sciences',
  'data-tools/document-tools': 'data-tools'
}

const SKILL_SOURCE_DOMAIN_FALLBACK: Readonly<Record<SomaSkillSourceDomainId, SomaSkillDomainId>> = {
  clinical: 'clinical',
  'life-sciences': 'life-sciences',
  'drug-structure': 'drug-structure',
  methods: 'methods',
  academic: 'academic',
  'data-tools': 'data-tools'
}

const skillDisplayDomainId = (
  sourceDomainId: SomaSkillSourceDomainId,
  subjectId: string
): SomaSkillDomainId =>
  SKILL_SUBJECT_DISPLAY_DOMAIN[`${sourceDomainId}/${subjectId}`] ??
  SKILL_SOURCE_DOMAIN_FALLBACK[sourceDomainId]

const SKILL_GROUP_DOMAINS = SKILL_DISPLAY_DOMAINS.map(
  (displayDomain): SomaResourceDomainDefinition<SomaSkillDomainId> => {
    const subjects = new Map<
      string,
      { id: string; label: string; directions: Map<string, string> }
    >()
    for (const sourceDomain of SKILL_DOMAINS) {
      for (const sourceSubject of sourceDomain.subjects) {
        if (skillDisplayDomainId(sourceDomain.id, sourceSubject.id) !== displayDomain.id) continue
        const subject = subjects.get(sourceSubject.id) ?? {
          id: sourceSubject.id,
          label: sourceSubject.label,
          directions: new Map<string, string>()
        }
        if (sourceSubject.label.length > subject.label.length) subject.label = sourceSubject.label
        for (const direction of sourceSubject.directions) {
          const current = subject.directions.get(direction.id)
          if (!current || direction.label.length > current.length) {
            subject.directions.set(direction.id, direction.label)
          }
        }
        subjects.set(sourceSubject.id, subject)
      }
    }
    return {
      ...displayDomain,
      subjects: [...subjects.values()].map((subject) => ({
        id: subject.id,
        label: subject.label,
        directions: [...subject.directions].map(([id, label]) => ({ id, label }))
      }))
    }
  }
)

const SKILL_PRESENTATION: Record<string, SkillPresentationDefinition> = {
  alphafold2: {
    name: 'AlphaFold2 蛋白结构预测',
    description: '从蛋白或复合物序列预测三维结构，并整理 pLDDT、ipTM 与一致性等可信度信息。',
    domainId: 'drug-structure',
    subjectId: 'structural-biology',
    directionId: 'structure-prediction',
    aliases: ['AF2', 'ColabFold', '蛋白折叠']
  },
  boltz: {
    name: 'Boltz 复合物结构预测',
    description: '预测蛋白、核酸与小分子复合物结构，并可评估结合亲和力。',
    domainId: 'drug-structure',
    subjectId: 'structural-biology',
    directionId: 'structure-prediction',
    aliases: ['Boltz-2', '共折叠', '结合亲和力']
  },
  borzoi: {
    name: 'Borzoi 基因组功能预测',
    description: '从 DNA 序列预测转录、剪接与染色质可及性等功能信号，支持变异调控效应评估。',
    domainId: 'life-sciences',
    subjectId: 'genomics',
    directionId: 'genome-modeling',
    aliases: ['调控变异', 'RNA-seq', 'CAGE', 'ChIP']
  },
  chai1: {
    name: 'Chai-1 复合物结构预测',
    description: '预测蛋白、核酸与小分子复合物结构，适用于抗体抗原和蛋白配体场景。',
    domainId: 'drug-structure',
    subjectId: 'structural-biology',
    directionId: 'structure-prediction',
    aliases: ['Chai Discovery', '抗体抗原', '蛋白配体']
  },
  'compute-env-setup': {
    name: '计算环境搭建',
    description: '为远程计算主机准备可复现的软件环境、依赖和激活方式。',
    domainId: 'data-tools',
    subjectId: 'compute',
    directionId: 'setup',
    aliases: ['Slurm', 'SSH', '依赖安装', 'named environment']
  },
  customize: {
    name: '科研工作区配置',
    description: '创建或调整科研专家与技能配置，把可复用能力接入当前研究工作区。',
    domainId: 'data-tools',
    subjectId: 'workspace',
    directionId: 'guidance',
    aliases: ['Specialist', '专家配置', '技能管理']
  },
  diffdock: {
    name: 'DiffDock 分子对接',
    description: '在未预设结合口袋的情况下预测小分子在蛋白靶点中的结合姿态。',
    domainId: 'drug-structure',
    subjectId: 'molecular-recognition',
    directionId: 'molecular-docking',
    aliases: ['盲对接', '配体姿态', 'SMILES', 'SDF']
  },
  'env-management': {
    name: '运行环境与依赖管理',
    description: '检查、修复和复用本地或远程计算环境，避免重复配置依赖。',
    domainId: 'data-tools',
    subjectId: 'compute',
    directionId: 'management',
    aliases: ['Python 环境', '包管理', 'CUDA', '环境修复']
  },
  'fair-esm2': {
    name: 'ESM-2 蛋白序列表示',
    description: '提取蛋白序列表示，用于嵌入、相似性比较和下游建模。',
    domainId: 'drug-structure',
    subjectId: 'protein-design',
    directionId: 'protein-representation',
    aliases: ['ESM2', '蛋白语言模型', '嵌入', 'embedding']
  },
  esmfold2: {
    name: 'ESMFold2 蛋白结构预测',
    description: '从蛋白序列预测三维结构，适合快速筛选与批量建模。',
    domainId: 'drug-structure',
    subjectId: 'structural-biology',
    directionId: 'structure-prediction',
    aliases: ['ESM Fold', '序列折叠']
  },
  evo2: {
    name: 'Evo 2 基因组基础模型',
    description: '使用基因组基础模型进行序列评分、变异分析和功能预测。',
    domainId: 'life-sciences',
    subjectId: 'genomics',
    directionId: 'genome-modeling',
    aliases: ['Evo', 'DNA 基础模型', '变异评分']
  },
  'figure-composer': {
    name: '科研图表组装',
    description: '把真实分析结果组织成多面板科研图，并导出可继续编辑的图形资产。',
    domainId: 'academic',
    subjectId: 'scientific-visualization',
    directionId: 'composition',
    aliases: ['多面板图', 'Figure', '排版', '图表导出']
  },
  'figure-style': {
    name: '科研图表规范',
    description: '统一科研图表的配色、字号、标注和期刊格式规范。',
    domainId: 'academic',
    subjectId: 'scientific-visualization',
    directionId: 'style',
    aliases: ['配色', '期刊格式', '可访问性', 'Figure style']
  },
  'indication-dossier': {
    name: '适应症证据档案',
    description: '汇总疾病机制、临床证据、竞争格局与未满足需求，形成适应症证据档案。',
    domainId: 'clinical',
    subjectId: 'evidence',
    directionId: 'evidence-synthesis',
    aliases: ['疾病证据', '未满足需求', '临床格局', 'Dossier']
  },
  ligandmpnn: {
    name: 'LigandMPNN 配体感知序列设计',
    description: '在配体或小分子环境中设计蛋白序列，兼顾结合界面约束。',
    domainId: 'drug-structure',
    subjectId: 'protein-design',
    directionId: 'sequence-design',
    aliases: ['配体感知设计', '小分子结合', '蛋白序列']
  },
  'literature-review': {
    name: '文献综述',
    description: '检索、筛选并综合多来源文献，形成可追溯的综述证据材料。',
    domainId: 'academic',
    subjectId: 'literature-research',
    directionId: 'review',
    aliases: ['系统综述', 'Literature review', 'Meta 分析', '文献检索']
  },
  openfold3: {
    name: 'OpenFold3 蛋白结构预测',
    description: '以可复现的开放流程进行蛋白结构预测，支持批量结构建模。',
    domainId: 'drug-structure',
    subjectId: 'structural-biology',
    directionId: 'structure-prediction',
    aliases: ['OpenFold', '批量折叠', '开放模型']
  },
  'paper-narrative': {
    name: '论文叙事设计',
    description: '把研究问题、结果和证据组织成清晰的论文叙事与章节结构。',
    domainId: 'academic',
    subjectId: 'scholarly-writing',
    directionId: 'narrative',
    aliases: ['论文写作', '故事线', '摘要', '讨论']
  },
  proteinmpnn: {
    name: 'ProteinMPNN 蛋白序列设计',
    description: '根据蛋白骨架设计候选氨基酸序列。',
    domainId: 'drug-structure',
    subjectId: 'protein-design',
    directionId: 'sequence-design',
    aliases: ['蛋白设计', '反向折叠', '氨基酸序列']
  },
  'remote-compute-ssh': {
    name: '远程计算（SSH）',
    description: '通过 SSH 在远程主机或集群执行长任务，并回收真实运行结果。',
    domainId: 'data-tools',
    subjectId: 'compute',
    directionId: 'remote',
    aliases: ['服务器', '集群', 'GPU', '长任务']
  },
  'self-awareness': {
    name: '科研宿主自检',
    description: '查询当前工作区、会话、项目文件与可用能力，并整理应用诊断信息。',
    domainId: 'data-tools',
    subjectId: 'workspace',
    directionId: 'guidance',
    aliases: ['能力清单', '项目诊断', '应用状态']
  },
  'skill-creator': {
    name: '技能创建器',
    description: '把可复用的科研方法整理成带测试、说明和发布边界的 Skill 包。',
    domainId: 'data-tools',
    subjectId: 'workspace',
    directionId: 'guidance',
    aliases: ['创建技能', 'Skill 包', '方法封装']
  },
  scgpt: {
    name: 'scGPT 单细胞分析',
    description: '使用 scGPT 完成单细胞表达建模、细胞注释与表示学习。',
    domainId: 'life-sciences',
    subjectId: 'single-cell',
    directionId: 'single-cell-analysis',
    aliases: ['单细胞', '单细胞注释', '细胞类型', '表示学习', 'scRNA']
  },
  'scvi-tools': {
    name: 'scvi-tools 单细胞建模',
    description: '执行单细胞数据整合、批次校正、降维与差异分析。',
    domainId: 'life-sciences',
    subjectId: 'single-cell',
    directionId: 'single-cell-analysis',
    aliases: ['批次效应', '数据整合', '降维', '差异分析']
  },
  solublempnn: {
    name: 'SolubleMPNN 可溶性序列设计',
    description: '面向可溶性表达约束设计蛋白序列，降低聚集与表达风险。',
    domainId: 'drug-structure',
    subjectId: 'protein-design',
    directionId: 'sequence-design',
    aliases: ['可溶性', '表达优化', '蛋白聚集']
  }
}

export type SomaInstalledSkillMetadata = {
  input: string
  output: string
  requirements: readonly string[]
  riskLevel: 'low' | 'medium' | 'high'
  riskNote: string
}

// Soma presents capability boundaries for the packages shipped with the app. These are
// operational summaries of the matching SKILL.md instructions, not claims that a package has
// run successfully on this machine. Runtime identity and enabled state remain separate.
export const SOMA_INSTALLED_SKILL_METADATA: Readonly<Record<string, SomaInstalledSkillMetadata>> = {
  alphafold2: {
    input: '单链、多链蛋白或蛋白复合物的氨基酸序列',
    output: 'PDB/mmCIF 结构、pLDDT/PAE/ipTM 可信度指标与运行日志',
    requirements: ['GPU 计算环境', 'ColabFold 运行依赖', '可访问外部 MSA 服务'],
    riskLevel: 'medium',
    riskNote: '计算量大、运行时间可能较长，并依赖外部 MSA 服务'
  },
  boltz: {
    input: '蛋白、核酸和小分子的组成信息与序列',
    output: '复合物结构、置信度指标及可用的结合亲和力预测',
    requirements: ['GPU 计算环境', 'Boltz 模型权重', '可访问模型下载源'],
    riskLevel: 'medium',
    riskNote: 'GPU 显存和时间消耗较高'
  },
  borzoi: {
    input: '约 524 kb 的 DNA 序列、基因组坐标或变异记录',
    output: '转录、剪接、染色质可及性等功能轨道预测和变异效应',
    requirements: ['GPU 计算环境', 'Borzoi 模型权重', '足够的宿主内存'],
    riskLevel: 'medium',
    riskNote: '单次输入窗口大，内存和计算开销较高'
  },
  chai1: {
    input: '蛋白、核酸序列以及小分子 SMILES 或配体描述',
    output: '复合物结构、置信度指标与运行元数据',
    requirements: ['GPU 计算环境', 'Chai-1 模型权重', '可用的 MSA 资源'],
    riskLevel: 'medium',
    riskNote: '大模型显存占用高，运行时间较长'
  },
  'compute-env-setup': {
    input: '目标 SSH 主机、任务需求、软件包与版本约束',
    output: '可复现的环境定义、激活方式和可复用主机事实',
    requirements: ['用户自有的 SSH 主机或集群', '有效的登录凭证', '远程写入权限'],
    riskLevel: 'high',
    riskNote: '会修改远程环境并可能产生远程计算费用'
  },
  customize: {
    input: '要创建或调整的科研专家、技能、范围与用途说明',
    output: '经过确认的专家或技能配置、预览和变更结果',
    requirements: ['当前工作区支持配置写入', '用户确认变更范围'],
    riskLevel: 'medium',
    riskNote: '会修改可复用的科研资源配置'
  },
  diffdock: {
    input: '蛋白结构文件与配体 SMILES/SDF，可选结合约束',
    output: '排序后的结合姿态、置信分数与结构文件',
    requirements: ['至少约 32 GB 宿主内存', '建议使用 GPU', 'DiffDock 模型权重'],
    riskLevel: 'high',
    riskNote: '首次运行耗时和内存开销很高'
  },
  'env-management': {
    input: '缺失包、环境错误、目标语言与当前 Notebook 上下文',
    output: '环境诊断、安装结果、版本检查与必要的内核重启提示',
    requirements: ['可写的 Notebook 或远程环境', '安装操作的权限确认'],
    riskLevel: 'medium',
    riskNote: '会改变当前计算环境的依赖状态'
  },
  'fair-esm2': {
    input: '一条或多条蛋白氨基酸序列，可选突变位置',
    output: '蛋白嵌入、掩码语言模型评分、突变评分和接触预测',
    requirements: ['Python 环境', 'ESM-2 模型权重', '建议使用 GPU'],
    riskLevel: 'medium',
    riskNote: '模型权重较大，批量序列会消耗显存'
  },
  esmfold2: {
    input: '单链或多链蛋白氨基酸序列',
    output: '预测结构、pLDDT/pTM/ipTM/PAE 指标与结构文件',
    requirements: ['GPU 计算环境', 'ESMFold2 模型权重', '可选融合内核依赖'],
    riskLevel: 'high',
    riskNote: '模型显存占用高，首次下载和推理耗时明显'
  },
  evo2: {
    input: 'DNA 序列、基因组区域或待评估的变异',
    output: '序列评分、嵌入、生成序列及可选功能预测',
    requirements: ['GPU 计算环境', 'Evo 2 模型权重', '较大的内存与磁盘空间'],
    riskLevel: 'high',
    riskNote: '长序列推理计算量很高，必须限制输入规模'
  },
  'figure-composer': {
    input: '研究叙事、真实分析结果、图表面板素材与产物引用',
    output: '多面板科研图、可编辑图形资产及面板与数据来源的绑定记录',
    requirements: ['Notebook 运行环境', '已产出的真实图表与原始数据'],
    riskLevel: 'medium',
    riskNote: '会写入图形产物；缺少真实数据时不得生成替代图'
  },
  'figure-style': {
    input: '现有科研图表、作图数据与目标期刊规范',
    output: '图表规范审计、可访问性检查和修正建议',
    requirements: ['可读取的图表或作图代码', '目标期刊的格式要求'],
    riskLevel: 'low',
    riskNote: '默认只审计和修改图表表达，不改变研究结论'
  },
  'indication-dossier': {
    input: '适应症、目标人群、地区、时间范围与决策问题',
    output: '带来源引用的疾病背景、流行病学、治疗格局和未满足需求档案',
    requirements: ['文献或临床连接器', '可追溯的公开数据来源'],
    riskLevel: 'medium',
    riskNote: '依赖外部检索，证据不足时必须明确标注空白'
  },
  ligandmpnn: {
    input: '蛋白骨架 PDB、链映射以及配体或小分子环境',
    output: '配体感知的候选序列、模型评分和结构文件',
    requirements: ['蛋白设计与模型权重', 'Python 编译工具链', '建议使用 GPU'],
    riskLevel: 'medium',
    riskNote: '链映射或配体解析错误会静默改变设计结果'
  },
  'literature-review': {
    input: '研究问题、检索范围、时间窗和纳入排除标准',
    output: '带来源引用的证据综合、空白说明和可核查的参考文献',
    requirements: ['可用文献连接器', '可访问的全文或摘要', '明确的检索范围'],
    riskLevel: 'medium',
    riskNote: '依赖外部来源；不得把未检索到的文献当作证据'
  },
  openfold3: {
    input: '蛋白序列、链信息和 OpenFold3 查询 JSON',
    output: '预测结构文件、置信度指标和运行验证记录',
    requirements: ['GPU 计算环境', 'OpenFold3 权重', '序列比对数据库'],
    riskLevel: 'high',
    riskNote: '数据库、权重和推理都占用大量计算资源'
  },
  'paper-narrative': {
    input: '论文草稿、图表、图注、研究问题与待表达的证据标签',
    output: '图表叙事弧、章节级修改建议和可交接给图表组装的编辑意见',
    requirements: ['可读取的论文与图注', '真实研究结果和证据边界'],
    riskLevel: 'low',
    riskNote: '只重构叙事，不新增未经验证的结果或引用'
  },
  proteinmpnn: {
    input: '蛋白骨架 PDB、链映射、固定位点与采样参数',
    output: '候选氨基酸序列、逐序列评分和预测结构',
    requirements: ['ProteinMPNN 模型权重', 'Python 运行环境', '建议使用 GPU'],
    riskLevel: 'medium',
    riskNote: '链映射或固定位点错误会导致整链被意外重设计'
  },
  'remote-compute-ssh': {
    input: 'SSH 主机、环境、计算任务、输入文件和期望产物路径',
    output: '远程任务记录、状态、日志、退出信息和回收的科研成果',
    requirements: ['用户自有的 SSH/集群资源', '登录凭证与远程权限', '可写远程工作目录'],
    riskLevel: 'high',
    riskNote: '远程任务可能长时间运行并产生外部资源费用'
  },
  scgpt: {
    input: 'AnnData 表达矩阵、基因词表和 scGPT 检查点',
    output: '细胞嵌入、注释结果、表示数据和模型评估指标',
    requirements: ['GPU 计算环境', 'scGPT 词表与权重', 'Python 单细胞分析依赖'],
    riskLevel: 'high',
    riskNote: '预处理要求严格，显存和运行时间开销较高'
  },
  'scvi-tools': {
    input: '保留原始计数的 AnnData、批次字段和可选细胞标签',
    output: '批次校正潜变量、降维结果、标签迁移与差异表达分析',
    requirements: ['AnnData 原始计数矩阵', 'Python 单细胞分析环境', '建议使用 GPU'],
    riskLevel: 'medium',
    riskNote: '输入不是原始计数或批次字段错误时会得到误导性结果'
  },
  solublempnn: {
    input: '蛋白骨架、链映射和可溶性表达约束',
    output: '候选可溶性序列、评分和结构预测',
    requirements: ['SolubleMPNN 模型权重', 'Python 运行环境', '可选正交可溶性筛选'],
    riskLevel: 'medium',
    riskNote: '训练集可溶性不等于目标宿主可溶，需保留实验验证'
  },
  'self-awareness': {
    input: '当前项目、会话、版本和可用能力查询',
    output: '应用能力清单、项目文件目录、版本沿革和诊断结果',
    requirements: ['当前应用上下文', '读取本地项目信息的权限'],
    riskLevel: 'low',
    riskNote: '默认只读，不修改项目或研究数据'
  },
  'skill-creator': {
    input: '技能意图、示例任务、预期产出和评估标准',
    output: '经过测试的 Skill 包、测试用例和可审查的发布候选',
    requirements: ['可写的技能工作区', '测试运行环境', '用户确认发布范围'],
    riskLevel: 'medium',
    riskNote: '会创建或修改本地 Skill 包，但不会自动发布'
  }
}

export const SOMA_INSTALLED_SKILL_METADATA_IDS = Object.keys(SOMA_INSTALLED_SKILL_METADATA)

export const presentSomaInstalledSkillMetadata = (
  skill: SkillView
): SomaInstalledSkillMetadata | undefined => {
  const baseId = canonicalSomaSkillId(skill.id)
  return SOMA_INSTALLED_SKILL_METADATA[baseId] ?? SOMA_OFFICIAL_SKILL_METADATA[baseId]
}

const SKILL_APPLICABILITY_REPLACEMENTS: readonly [string, string][] = [
  [
    '依赖外部来源；不得把未检索到的文献当作证据',
    '需要可访问的文献或数据来源；未检索到的文献不应作为证据。'
  ],
  [
    '依赖外部检索，证据不足时必须明确标注空白',
    '需要可访问的外部检索服务；证据不足时应明确标注空白。'
  ],
  ['只重构叙事，不新增未经验证的结果或引用', '只调整叙事表达，不新增未经核实的结果或引用。'],
  ['依赖外部来源', '需要可访问的文献或数据来源'],
  ['许可需复核', '使用许可需按上游项目条款核对'],
  ['数据许可混合，需逐项复核', '数据使用许可因来源而异，需逐项核对'],
  ['依赖外部服务', '需要可访问的外部服务'],
  ['未经验证', '未经核实']
]

/**
 * Presents operational caveats as user-facing applicability text. The stored metadata keeps its
 * original wording for search, routing, and internal review.
 */
export const presentSomaSkillApplicability = (value: string): string => {
  let presented = sanitizeSomaProductText(value).trim()
  for (const [source, replacement] of SKILL_APPLICABILITY_REPLACEMENTS) {
    presented = presented.replaceAll(source, replacement)
  }
  presented = presented.replace(/[；;，,、\s]+$/u, '')
  if (!presented) return ''
  return /[。！？.!?]$/u.test(presented) ? presented : `${presented}。`
}

const CONNECTOR_METADATA = new Map(CONNECTOR_CATALOG.map((meta) => [meta.id, meta]))

const CONNECTOR_DOMAINS: readonly SomaResourceDomainDefinition<SomaConnectorDomainId>[] = [
  {
    id: 'literature',
    label: '文献与出版',
    description: '生物医学索引、预印本、全文与跨来源文献图谱',
    subjects: [
      {
        id: 'biomedical-index',
        label: '生物医学文献索引',
        directions: [{ id: 'pubmed', label: 'PubMed / PMC / Europe PMC' }]
      },
      {
        id: 'preprints',
        label: '预印本',
        directions: [{ id: 'preprint-servers', label: 'bioRxiv / medRxiv' }]
      },
      {
        id: 'literature-graph',
        label: '跨来源文献图谱',
        directions: [
          {
            id: 'open-scholarly-graph',
            label: 'OpenAlex / arXiv / Crossref / DataCite / Semantic Scholar'
          }
        ]
      },
      {
        id: 'other',
        label: '其他文献来源',
        directions: [{ id: 'pending', label: '待复核来源' }]
      }
    ]
  },
  {
    id: 'clinical',
    label: '临床试验与监管',
    description: '注册试验、临床基因组、肿瘤研究、疾病表型与监管数据',
    subjects: [
      {
        id: 'trial-registry',
        label: '临床试验注册',
        directions: [{ id: 'registry', label: 'ClinicalTrials.gov' }]
      },
      {
        id: 'clinical-genomics',
        label: '临床基因组与精准医学',
        directions: [{ id: 'clinical-evidence', label: 'ClinGen / CIViC / Open Targets / ClinPGx' }]
      },
      {
        id: 'oncology',
        label: '肿瘤研究与基因组',
        directions: [
          { id: 'cancer-models', label: 'cBioPortal' },
          { id: 'cancer-genomics', label: 'GDC' }
        ]
      },
      {
        id: 'disease-phenotype',
        label: '疾病与表型',
        directions: [{ id: 'monarch', label: 'Monarch Initiative' }]
      },
      {
        id: 'immunology',
        label: '免疫表位',
        directions: [{ id: 'iedb', label: 'IEDB' }]
      },
      {
        id: 'regulatory',
        label: '药品与器械监管',
        directions: [{ id: 'openfda', label: 'openFDA' }]
      },
      {
        id: 'other',
        label: '其他临床数据来源',
        directions: [{ id: 'pending', label: '待复核来源' }]
      }
    ]
  },
  {
    id: 'genomics',
    label: '基因组与变异',
    description: '基因功能、基因组注释、人群变异、通路与模式生物',
    subjects: [
      {
        id: 'gene-function',
        label: '基因、蛋白与通路注释',
        directions: [
          { id: 'gene-ontology', label: 'MyGene / UniProt / OLS / QuickGO' },
          { id: 'pathway-network', label: 'Pathway Commons / Reactome' }
        ]
      },
      {
        id: 'genome-annotation',
        label: '基因组与序列注释',
        directions: [
          { id: 'genome-search', label: 'NCBI / Ensembl / UCSC / EMBL-EBI' },
          { id: 'biomart', label: 'Ensembl BioMart' }
        ]
      },
      {
        id: 'variation',
        label: '人群变异与遗传关联',
        directions: [
          { id: 'variant-interpretation', label: 'gnomAD / ClinVar / dbSNP / MaveDB' },
          { id: 'genetic-association', label: 'GWAS / eQTL / PheWeb' }
        ]
      },
      {
        id: 'model-organisms',
        label: '模式生物与同源基因',
        directions: [{ id: 'alliance', label: 'Alliance of Genome Resources' }]
      },
      {
        id: 'other',
        label: '其他基因组来源',
        directions: [{ id: 'pending', label: '待复核来源' }]
      }
    ]
  },
  {
    id: 'omics',
    label: '组学与表达',
    description: '表达、调控、RNA 互作、单细胞、空间组学与公共组学档案',
    subjects: [
      {
        id: 'expression-regulation',
        label: '表达与调控',
        directions: [
          { id: 'expression-atlas', label: 'GTEx / Bgee' },
          { id: 'functional-genomics', label: 'ENCODE / JASPAR / UniBind' },
          { id: 'rna-interaction', label: 'ENCORI / Rfam' }
        ]
      },
      {
        id: 'single-cell',
        label: '单细胞与空间组学',
        directions: [
          { id: 'cell-atlas', label: 'CELLxGENE Discover / Broad Single Cell Portal' },
          { id: 'cell-guide', label: 'CELLxGENE CellGuide' }
        ]
      },
      {
        id: 'archives-proteomics',
        label: '公共组学档案与蛋白质组',
        directions: [
          { id: 'omics-archives', label: 'GEO / ArrayExpress / ENA / PRIDE' },
          { id: 'proteomics', label: 'PDC' }
        ]
      },
      {
        id: 'other',
        label: '其他组学来源',
        directions: [{ id: 'pending', label: '待复核来源' }]
      }
    ]
  },
  {
    id: 'structure',
    label: '结构与分子',
    description: '实验结构、分子互作、序列比对、蛋白注释与细胞系',
    subjects: [
      {
        id: 'structure-interaction',
        label: '实验结构与分子互作',
        directions: [{ id: 'pdb-af', label: 'PDB / AlphaFold / EMDB / IntAct' }]
      },
      {
        id: 'sequence-annotation',
        label: '序列比对与蛋白注释',
        directions: [
          { id: 'hmmer', label: 'HMMER / EMBL-EBI' },
          { id: 'protein-annotation', label: 'InterPro / Pfam / HPA / STRING' },
          { id: 'interproscan', label: 'InterProScan' }
        ]
      },
      {
        id: 'cell-lines',
        label: '细胞系身份',
        directions: [{ id: 'cellosaurus', label: 'Cellosaurus' }]
      },
      {
        id: 'other',
        label: '其他结构来源',
        directions: [{ id: 'pending', label: '待复核来源' }]
      }
    ]
  },
  {
    id: 'chemistry',
    label: '化学与化合物',
    description: '化合物、生物活性、可购买分子库与三维结构查看',
    subjects: [
      {
        id: 'compound-space',
        label: '化合物空间',
        directions: [
          { id: 'compound-data', label: 'PubChem / ChEBI / Rhea / BindingDB' },
          { id: 'purchasable', label: 'ZINC22' }
        ]
      },
      {
        id: 'bioactivity',
        label: '药物活性与靶点',
        directions: [{ id: 'chembl', label: 'ChEMBL' }]
      },
      {
        id: 'molecule-view',
        label: '分子结构查看',
        directions: [{ id: 'molecule', label: 'OpenChemLib' }]
      },
      {
        id: 'other',
        label: '其他化学来源',
        directions: [{ id: 'pending', label: '待复核来源' }]
      }
    ]
  },
  {
    id: 'infrastructure',
    label: '通用数据与研究基础设施',
    description: '公开网页取数、研究归档、基金机会与抗体等通用科研资源',
    subjects: [
      {
        id: 'official-web',
        label: '公开网页取数',
        directions: [{ id: 'official-public-sites', label: '公开科研网站' }]
      },
      {
        id: 'research-archive',
        label: '研究数据归档',
        directions: [{ id: 'zenodo', label: 'Zenodo' }]
      },
      {
        id: 'funding-reagents',
        label: '基金与实验资源',
        directions: [{ id: 'grants-antibodies', label: 'Grants.gov / Antibody Registry' }]
      },
      {
        id: 'other',
        label: '其他基础设施来源',
        directions: [{ id: 'pending', label: '待复核来源' }]
      }
    ]
  }
]

type PresentedResource = {
  name: string
  description: string
  path: SomaResourcePath
  matchTerms: readonly string[]
}

const CJK_PATTERN = /[\u3400-\u9fff]/u

const normalizeSearchText = (value: string): string =>
  value.normalize('NFKC').trim().toLocaleLowerCase()

const resolvePath = <Id extends string>(
  domains: readonly SomaResourceDomainDefinition<Id>[],
  domainId: Id,
  subjectId: string,
  directionId: string
): SomaResourcePath => {
  const domain = domains.find((candidate) => candidate.id === domainId)
  const subject = domain?.subjects.find((candidate) => candidate.id === subjectId)
  const direction = subject?.directions.find((candidate) => candidate.id === directionId)
  if (!domain || !subject || !direction) {
    throw new Error(`Soma resource path is incomplete: ${domainId}/${subjectId}/${directionId}`)
  }
  return {
    domainId: domain.id,
    domainLabel: domain.label,
    subjectId: subject.id,
    subjectLabel: subject.label,
    directionId: direction.id,
    directionLabel: direction.label
  }
}

const fallbackPath = <Id extends string>(
  domains: readonly SomaResourceDomainDefinition<Id>[],
  domainId: Id
): SomaResourcePath => {
  const domain = domains.find((candidate) => candidate.id === domainId)
  // A fallback must still land on a real, user-facing shelf. The legacy `other/pending` pair was
  // an audit marker and must never be the visible classification for a custom or newly published
  // item.
  const subject = domain?.subjects.find(
    (candidate) =>
      candidate.id !== 'other' &&
      candidate.directions.some((direction) => direction.id !== 'pending')
  )
  const direction = subject?.directions.find((candidate) => candidate.id !== 'pending')
  if (!domain || !subject || !direction) {
    throw new Error(`Soma resource domain has no usable fallback path: ${domainId}`)
  }
  return resolvePath(domains, domain.id, subject.id, direction.id)
}

const resolveSkillPath = (
  domainId: SomaSkillSourceDomainId,
  subjectId: string,
  directionId: string
): SomaResourcePath => {
  const sourcePath = resolvePath(SKILL_DOMAINS, domainId, subjectId, directionId)
  const displayDomainId = skillDisplayDomainId(domainId, subjectId)
  const displayDomain = SKILL_GROUP_DOMAINS.find((candidate) => candidate.id === displayDomainId)
  const displaySubject = displayDomain?.subjects.find((candidate) => candidate.id === subjectId)
  const displayDirection = displaySubject?.directions.find(
    (candidate) => candidate.id === directionId
  )
  return {
    domainId: displayDomain?.id ?? sourcePath.domainId,
    domainLabel: displayDomain?.label ?? sourcePath.domainLabel,
    subjectId: sourcePath.subjectId,
    subjectLabel: displaySubject?.label ?? sourcePath.subjectLabel,
    directionId: sourcePath.directionId,
    directionLabel: displayDirection?.label ?? sourcePath.directionLabel
  }
}

const inferSkillDomainId = (text: string): SomaSkillSourceDomainId => {
  const normalized = text.toLocaleLowerCase()
  if (
    /(clinical|patient|trial|disease|diagnos|epidem|cohort|临床|患者|疾病|诊断|流行病|循证)/u.test(
      normalized
    )
  )
    return 'clinical'
  if (
    /(genome|genomic|gene|single.?cell|scrna|omics|transcript|rna|dna|基因|基因组|组学|单细胞|转录)/u.test(
      normalized
    )
  )
    return 'life-sciences'
  if (
    /(protein|structure|fold|docking|ligand|molecule|drug|蛋白|结构|折叠|对接|配体|分子|药物)/u.test(
      normalized
    )
  )
    return 'drug-structure'
  if (
    /(statistic|bayesian|causal|machine.?learning|regression|统计|因果|机器学习|回归|建模)/u.test(
      normalized
    )
  )
    return 'methods'
  if (
    /(literature|paper|citation|review|writing|figure|plot|文献|论文|引用|综述|写作|图表|绘图)/u.test(
      normalized
    )
  )
    return 'academic'
  return 'data-tools'
}

const inferConnectorDomainId = (text: string): SomaConnectorDomainId => {
  const normalized = text.toLocaleLowerCase()
  if (/(pubmed|paper|preprint|literature|doi|crossref|arxiv|文献|论文|预印本)/u.test(normalized))
    return 'literature'
  if (
    /(clinical|trial|patient|disease|phenotype|regulatory|临床|试验|疾病|表型|监管)/u.test(
      normalized
    )
  )
    return 'clinical'
  if (
    /(expression|regulation|single.?cell|proteom|transcript|genomics|组学|表达|调控|单细胞|蛋白组)/u.test(
      normalized
    )
  )
    return 'omics'
  if (
    /(protein|structure|pdb|fold|sequence|domain|cell line|蛋白|结构|序列|结构域|细胞系)/u.test(
      normalized
    )
  )
    return 'structure'
  if (
    /(compound|chem|molecule|ligand|drug|zinc|purchas|化合物|化学|分子|配体|药物)/u.test(normalized)
  )
    return 'chemistry'
  if (/(gene|genome|variant|gwas|eqtl|pathway|基因|基因组|变异|通路)/u.test(normalized))
    return 'genomics'
  return 'infrastructure'
}

export const findSomaMarketplaceSkill = (
  skill: SkillView,
  marketplaceSkills: readonly SomaMarketplaceSkill[] = SOMA_PRESENTATION_MARKETPLACE_SKILLS
): SomaMarketplaceSkill | undefined => {
  const identities = new Set(
    [skill.name, skill.id, /^imported-/iu.test(skill.id) ? skill.id.slice(9) : '']
      .filter(Boolean)
      .map(canonicalSomaSkillId)
  )
  return marketplaceSkills.find(
    (candidate) =>
      identities.has(canonicalSomaSkillId(candidate.id)) ||
      (candidate.legacyId !== undefined &&
        identities.has(canonicalSomaSkillId(candidate.legacyId))) ||
      identities.has(canonicalSomaSkillId(candidate.englishName))
  )
}

// Presentation and search text are pure functions of one Skill object, but they were recomputed
// for every keystroke, render, and count query. Cache them per object; the stores replace Skill
// objects when their content changes, so the cache follows the current data.
const skillPresentationCache = new WeakMap<SkillView, PresentedResource>()
const skillMatchTextCache = new WeakMap<SkillView, string>()
const presentationSearchTextCache = new WeakMap<object, string>()

const computeSkillPresentation = (skill: SkillView): PresentedResource => {
  const baseId = canonicalSomaSkillId(skill.id)
  const known = SKILL_PRESENTATION[baseId]
  const official = SOMA_OFFICIAL_SKILL_PRESENTATION[baseId]
  const marketplace = findSomaMarketplaceSkill(skill)
  const specialistSkill = findSomaSpecialistExclusiveSkill(baseId)
  const metadata = SOMA_INSTALLED_SKILL_METADATA[baseId] ?? SOMA_OFFICIAL_SKILL_METADATA[baseId]
  const group = findSomaSkillGroupForSkillId(baseId)
  const inferredGroup = findSomaSkillGroup(
    inferSomaSkillGroupId(`${skill.name} ${skill.displayName} ${skill.description}`)
  )
  const path = group
    ? presentSomaSkillGroupPath(group)
    : official
      ? resolveSkillPath(official.domainId, official.subjectId, official.directionId)
      : marketplace
        ? presentMarketplaceSkillPath(marketplace)
        : known
          ? resolveSkillPath(known.domainId, known.subjectId, known.directionId)
          : inferredGroup
            ? presentSomaSkillGroupPath(inferredGroup)
            : fallbackPath(
                SKILL_DOMAINS,
                inferSkillDomainId(`${skill.name} ${skill.displayName} ${skill.description}`)
              )
  return {
    name: formatScientificNotation(
      official?.name ??
        marketplace?.name ??
        specialistSkill?.name ??
        (known?.name || skill.displayName || skill.name)
    ),
    description: formatScientificNotation(
      sanitizeSomaProductText(
        official?.description ??
          marketplace?.description ??
          specialistSkill?.description ??
          known?.description ??
          skill.description
      )
    ),
    path,
    matchTerms: [
      // Raw ids stay internal. Legacy cloud ids must not make the retired brand searchable.
      /^codar-/iu.test(skill.name) ? '' : skill.name,
      skill.displayName,
      skill.description,
      known?.name ?? '',
      known?.description ?? '',
      metadata?.input ?? '',
      metadata?.output ?? '',
      metadata?.riskNote ?? '',
      ...(metadata?.requirements ?? []),
      path.domainLabel,
      path.subjectLabel,
      path.directionLabel,
      marketplace?.name ?? '',
      marketplace?.description ?? '',
      marketplace?.englishName ?? '',
      marketplace?.catalogNumber ?? '',
      marketplace?.output ?? '',
      specialistSkill?.name ?? '',
      specialistSkill?.description ?? '',
      ...(marketplace?.tags ?? []),
      ...(marketplace?.requirements ?? []),
      ...(official?.aliases ?? []),
      ...(known?.aliases ?? [])
    ].filter((term) => term.trim().length > 0)
  }
}

const skillPresentation = (skill: SkillView): PresentedResource => {
  const cached = skillPresentationCache.get(skill)
  if (cached) return cached
  const presentation = computeSkillPresentation(skill)
  skillPresentationCache.set(skill, presentation)
  return presentation
}

const connectorPresentation = (connector: ConnectorView): PresentedResource => {
  const metadata = CONNECTOR_METADATA.get(connector.id)
  const path = metadata
    ? resolvePath(
        CONNECTOR_DOMAINS,
        metadata.navigation.domainId,
        metadata.navigation.subjectId,
        metadata.navigation.directionId
      )
    : fallbackPath(
        CONNECTOR_DOMAINS,
        inferConnectorDomainId(
          `${connector.id} ${connector.name} ${connector.displayName} ${connector.description} ${connector.sources.join(' ')}`
        )
      )
  return {
    name: formatScientificNotation(
      (metadata?.displayNameZh ?? connector.displayName) || connector.name
    ),
    description: formatScientificNotation(
      sanitizeSomaProductText(metadata?.descriptionZh ?? connector.description)
    ),
    path,
    matchTerms: [
      connector.id,
      connector.name,
      connector.displayName,
      connector.description,
      metadata?.displayNameZh ?? '',
      metadata?.descriptionZh ?? '',
      metadata?.useWhenZh ?? '',
      ...(metadata?.aliases ?? []),
      ...connector.sources,
      path.domainLabel,
      path.subjectLabel,
      path.directionLabel,
      ...(metadata?.capabilityTags ?? [])
    ].filter((term) => term.trim().length > 0)
  }
}

export const presentSkillName = (skill: SkillView): string => skillPresentation(skill).name

export const presentSkillDescription = (skill: SkillView): string =>
  skillPresentation(skill).description

// Specialist packages store capability references by stable id. Settings must not leak those
// internal English identifiers into the Chinese product surface, so resolve the same catalog
// presentation metadata used by the Skill browser.
export const presentSomaSkillIdName = (skillId: string): string => {
  const baseId = canonicalSomaSkillId(skillId)
  const official = SOMA_OFFICIAL_SKILL_PRESENTATION[baseId]
  const known = SKILL_PRESENTATION[baseId]
  const specialistSkill = findSomaSpecialistExclusiveSkill(baseId)
  const marketplace = SOMA_CLOUD_MARKETPLACE_SKILLS.find(
    (candidate) =>
      candidate.id.toLowerCase() === baseId || candidate.englishName.toLowerCase() === baseId
  )
  return formatScientificNotation(
    official?.name ?? marketplace?.name ?? specialistSkill?.name ?? known?.name ?? skillId
  )
}

export const presentSomaSkillIdDescription = (skillId: string, fallback = ''): string => {
  const baseId = canonicalSomaSkillId(skillId)
  const official = SOMA_OFFICIAL_SKILL_PRESENTATION[baseId]
  const known = SKILL_PRESENTATION[baseId]
  const marketplace = SOMA_CLOUD_MARKETPLACE_SKILLS.find(
    (candidate) =>
      candidate.id.toLowerCase() === baseId || candidate.englishName.toLowerCase() === baseId
  )
  const specialistSkill = findSomaSpecialistExclusiveSkill(baseId)
  return formatScientificNotation(
    sanitizeSomaProductText(
      official?.description ??
        marketplace?.description ??
        specialistSkill?.description ??
        known?.description ??
        fallback
    )
  )
}

export const presentSkillPath = (skill: SkillView): SomaResourcePath =>
  skillPresentation(skill).path

export type SomaSkillCatalogItem = (
  | {
      kind: 'installed'
      key: string
      skill: SkillView
      marketplaceSkill?: SomaMarketplaceSkill
    }
  | { kind: 'bundled'; key: string; skill: SomaBundledSkill }
  | { kind: 'marketplace'; key: string; skill: SomaMarketplaceSkill }
) & {
  // Populated from the signed resource catalog. It is display-only; identity, installation and
  // runtime routing always stay bound to the bundled catalog id.
  catalogPresentation?: SomaSkillCatalogPresentation
}

export type SomaSkillCatalogPresentation = Readonly<{
  name: string
  description: string
  path: SomaResourcePath
}>

export type SomaBundledSkill = Readonly<{
  id: string
  presentation: SomaOfficialSkillPresentation
}>

const coreSkillIdSet = new Set(coreSkillIds)
export const SOMA_BUNDLED_SKILLS: readonly SomaBundledSkill[] = Object.entries(
  SOMA_OFFICIAL_SKILL_PRESENTATION
)
  .filter(([id]) => !coreSkillIdSet.has(id))
  .map(([id, presentation]) => ({ id, presentation }))

const SOMA_PRESENTATION_MARKETPLACE_SKILLS: readonly SomaMarketplaceSkill[] = (() => {
  const byId = new Map<string, SomaMarketplaceSkill>()
  for (const skill of SOMA_DISCOVERABLE_MARKETPLACE_SKILLS) byId.set(skill.id.toLowerCase(), skill)
  return [...byId.values()]
})()

// Official on-demand Skills are cloud artifacts. The presentation is generated into the app so
// the catalog and search remain complete before the signed network index arrives; installation is
// still resolved through the live catalog and never from a local archive.
const asOfficialMarketplaceSkill = (
  id: string,
  presentation: SomaOfficialSkillPresentation
): SomaMarketplaceSkill => {
  const path = resolveSkillPath(
    presentation.domainId,
    presentation.subjectId,
    presentation.directionId
  )
  const metadata = SOMA_OFFICIAL_SKILL_METADATA[id]
  const group = findSomaSkillGroupForSkillId(id)
  return {
    id,
    name: presentation.name,
    description: presentation.description,
    domainId: path.domainId as SomaMarketplaceSkillDomainId,
    subjectId: path.subjectId,
    subjectLabel: path.subjectLabel,
    directionId: path.directionId,
    directionLabel: path.directionLabel,
    englishName: id,
    tags: presentation.aliases,
    requirements: metadata?.requirements ?? [],
    output: metadata?.output ?? '',
    version: '1.0.0',
    license: 'Soma',
    snapshotId: '',
    ...(group ? { groupId: group.id, groupName: group.name } : {})
  }
}

const SOMA_OFFICIAL_ON_DEMAND_MARKETPLACE_SKILLS: readonly SomaMarketplaceSkill[] =
  SOMA_BUNDLED_SKILLS.map((skill) => asOfficialMarketplaceSkill(skill.id, skill.presentation))

const SOMA_INTERNAL_SKILL_ID_SET = new Set(
  SOMA_OFFICIAL_SKILL_INTERNAL_IDS.map((id) => id.toLowerCase())
)

export const isSomaInternalSkillId = (id: string): boolean =>
  SOMA_INTERNAL_SKILL_ID_SET.has(id.toLowerCase())

const matchesSomaBundledSkill = (query: string, skill: SomaBundledSkill): boolean => {
  const path = resolveSkillPath(
    skill.presentation.domainId,
    skill.presentation.subjectId,
    skill.presentation.directionId
  )
  return matchesNormalizedText(
    query,
    cachedNormalizedSearchText(skill, () =>
      [
        skill.presentation.name,
        skill.presentation.description,
        path.domainLabel,
        path.subjectLabel,
        path.directionLabel,
        ...skill.presentation.aliases
      ].join(' ')
    )
  )
}

export const presentMarketplaceSkillName = (skill: SomaMarketplaceSkill): string =>
  formatScientificNotation(skill.name)

export const presentMarketplaceSkillDescription = (skill: SomaMarketplaceSkill): string =>
  formatScientificNotation(sanitizeSomaProductText(skill.description))

export const presentSomaSkillGroupPath = (group: SomaSkillGroupDefinition): SomaResourcePath => ({
  domainId: presentSomaSkillGroupDomainId(group),
  domainLabel: group.category,
  subjectId: group.id,
  subjectLabel: group.name,
  directionId: 'group',
  directionLabel: group.category
})

export const presentMarketplaceSkillPath = (skill: SomaMarketplaceSkill): SomaResourcePath => {
  const group =
    (skill.groupId ? findSomaSkillGroup(skill.groupId) : undefined) ??
    findSomaSkillGroupForSkillId(skill.id)
  if (group) return presentSomaSkillGroupPath(group)
  const domainId = SKILL_DOMAINS.some((domain) => domain.id === skill.domainId)
    ? skill.domainId
    : inferSkillDomainId(`${skill.id} ${skill.name} ${skill.description}`)
  try {
    return resolveSkillPath(domainId, skill.subjectId, skill.directionId)
  } catch {
    const inferred = findSomaSkillGroup(
      inferSomaSkillGroupId(`${skill.id} ${skill.name} ${skill.description}`)
    )
    return inferred ? presentSomaSkillGroupPath(inferred) : fallbackPath(SKILL_DOMAINS, domainId)
  }
}

export const presentSomaOfficialSkillPath = (id: string): SomaResourcePath | undefined => {
  const baseId = canonicalSomaSkillId(id)
  const official = SOMA_OFFICIAL_SKILL_PRESENTATION[baseId]
  return official
    ? resolveSkillPath(official.domainId, official.subjectId, official.directionId)
    : undefined
}

export const presentSomaSkillCatalogName = (item: SomaSkillCatalogItem): string => {
  if (item.catalogPresentation) return item.catalogPresentation.name
  if (item.kind === 'marketplace') return presentMarketplaceSkillName(item.skill)
  if (item.kind === 'bundled') return formatScientificNotation(item.skill.presentation.name)
  const baseId = canonicalSomaSkillId(item.skill.id)
  const official = SOMA_OFFICIAL_SKILL_PRESENTATION[baseId]
  return official
    ? formatScientificNotation(official.name)
    : (item.marketplaceSkill?.name ?? presentSkillName(item.skill))
}

// Locale belongs to the caller: pass the catalog's English description only for an English UI so
// this shared module does not pull the full presentation catalog into eager workspace chunks.
export const presentSomaSkillCatalogDescription = (
  item: SomaSkillCatalogItem,
  englishDescription?: string
): string => {
  const english = englishDescription?.trim()
  if (english) return formatScientificNotation(sanitizeSomaProductText(english))
  if (item.catalogPresentation) return item.catalogPresentation.description
  if (item.kind === 'marketplace') return presentMarketplaceSkillDescription(item.skill)
  if (item.kind === 'bundled') {
    return formatScientificNotation(item.skill.presentation.description)
  }
  const baseId = canonicalSomaSkillId(item.skill.id)
  const official = SOMA_OFFICIAL_SKILL_PRESENTATION[baseId]
  return official
    ? formatScientificNotation(sanitizeSomaProductText(official.description))
    : (item.marketplaceSkill?.description ?? presentSkillDescription(item.skill))
}

export const presentSomaSkillCatalogPath = (item: SomaSkillCatalogItem): SomaResourcePath => {
  if (item.catalogPresentation) return item.catalogPresentation.path
  const group = findSomaSkillGroupForSkillId(somaSkillCatalogIdentity(item))
  if (group) return presentSomaSkillGroupPath(group)
  return item.kind === 'installed'
    ? (() => {
        const official = presentSomaOfficialSkillPath(item.skill.id)
        if (official) return official
        return item.marketplaceSkill
          ? presentMarketplaceSkillPath(item.marketplaceSkill)
          : presentSkillPath(item.skill)
      })()
    : item.kind === 'bundled'
      ? resolveSkillPath(
          item.skill.presentation.domainId,
          item.skill.presentation.subjectId,
          item.skill.presentation.directionId
        )
      : presentMarketplaceSkillPath(item.skill)
}

// A catalog entry keeps its identity when its install state changes: bundled -> installed,
// marketplace -> installed. React keys and row order use this, never the presentation kind.
export const somaSkillCatalogIdentity = (item: SomaSkillCatalogItem): string =>
  canonicalSomaSkillId(
    item.kind === 'installed' ? (item.marketplaceSkill?.id ?? item.skill.id) : item.skill.id
  )

export type SomaSkillCatalogPresentationSource = Readonly<{
  name: string
  description: string
  groupId?: string
}>

export const applySomaSkillCatalogPresentation = (
  catalog: readonly SomaSkillCatalogItem[],
  presentations: ReadonlyMap<string, SomaSkillCatalogPresentationSource>,
  groups?: ReadonlyMap<string, SomaSkillGroupDefinition>
): readonly SomaSkillCatalogItem[] => {
  if (presentations.size === 0) return catalog
  return catalog.map((item) => {
    const published = presentations.get(somaSkillCatalogIdentity(item))
    if (!published) return item
    const group = published.groupId
      ? (groups?.get(published.groupId) ?? findSomaSkillGroup(published.groupId))
      : undefined
    return {
      ...item,
      catalogPresentation: {
        name: formatScientificNotation(sanitizeSomaProductText(published.name)),
        description: formatScientificNotation(sanitizeSomaProductText(published.description)),
        path: group ? presentSomaSkillGroupPath(group) : presentSomaSkillCatalogPath(item)
      }
    }
  })
}

// Resolve a package against the complete catalog, never a search-filtered view. A package is a
// single installable unit: if any declared Skill is missing, callers must stop instead of silently
// installing a subset and reporting success.
export const resolveSomaSkillPackageItems = (
  catalog: readonly SomaSkillCatalogItem[],
  skillIds: readonly string[]
): { items: SomaSkillCatalogItem[]; missingSkillIds: string[] } => {
  const byIdentity = new Map(catalog.map((item) => [somaSkillCatalogIdentity(item), item]))
  const items: SomaSkillCatalogItem[] = []
  const missingSkillIds: string[] = []
  for (const id of skillIds) {
    const item = byIdentity.get(canonicalSomaSkillId(id))
    if (item) items.push(item)
    else missingSkillIds.push(id)
  }
  return { items, missingSkillIds }
}

export const presentSomaSkillMetadataById = (
  id: string
): SomaInstalledSkillMetadata | undefined => {
  const baseId = canonicalSomaSkillId(id)
  return SOMA_INSTALLED_SKILL_METADATA[baseId] ?? SOMA_OFFICIAL_SKILL_METADATA[baseId]
}

export type SomaSkillCatalogOrigin = 'bundled' | 'cloud' | 'local' | 'custom'

// Distinguish what the user actually installed: included with Soma, fetched from the signed
// cloud catalog, imported from their own files, or authored locally.
export const presentSomaSkillCatalogOrigin = (
  item: SomaSkillCatalogItem
): SomaSkillCatalogOrigin => {
  if (item.kind === 'bundled') return 'bundled'
  if (item.kind === 'marketplace') return 'cloud'
  if (item.skill.source === 'personal') return 'custom'
  // Marketplace packages are materialised as imported user Skills. Their catalog identity is the
  // package id, so check the install source before matching the official metadata sets: every
  // cloud Skill has metadata, but only the preinstalled `featured` copy is included with Soma.
  if (item.skill.source === 'imported') return item.marketplaceSkill ? 'cloud' : 'local'
  return 'bundled'
}

export const presentConnectorName = (connector: ConnectorView): string =>
  connectorPresentation(connector).name

export const presentSomaConnectorIdName = (connectorId: string): string => {
  const metadata = CONNECTOR_METADATA.get(connectorId.toLowerCase())
  return metadata?.displayNameZh ?? connectorId
}

// Connector-provided Skills are addressed internally as `mcp-<connector-id>`. Keep that stable name
// for loading and tool routing, but never surface the transport identity in the transcript.
export const presentConnectorSkillName = (skillName: string): string | undefined => {
  const normalized = skillName.trim()
  if (!normalized.startsWith('mcp-')) return undefined
  const metadata = CONNECTOR_METADATA.get(normalized.slice('mcp-'.length))
  return metadata ? formatScientificNotation(metadata.displayNameZh) : undefined
}

export const presentConnectorDescription = (connector: ConnectorView): string =>
  connectorPresentation(connector).description

export const presentConnectorPath = (connector: ConnectorView): SomaResourcePath =>
  connectorPresentation(connector).path

export const presentConnectorDomainId = (connector: ConnectorView): SomaConnectorDomainId =>
  connectorPresentation(connector).path.domainId as SomaConnectorDomainId

export const somaSkillPathLabel = (skill: SkillView): string => {
  const path = presentSkillPath(skill)
  return `${path.domainLabel} · ${path.subjectLabel} · ${path.directionLabel}`
}

export const somaConnectorPathLabel = (connector: ConnectorView): string => {
  const path = presentConnectorPath(connector)
  return `${path.domainLabel} · ${path.subjectLabel} · ${path.directionLabel}`
}

const searchTerms = (query: string): string[] =>
  normalizeSearchText(query)
    .split(/\s+/u)
    .filter((term) => term.length > 0)

const matchesNormalizedText = (query: string, normalizedText: string): boolean => {
  const terms = searchTerms(query)
  if (terms.length === 0) return true
  return terms.every((term) => normalizedText.includes(term))
}

const matchesNormalizedTerms = (query: string, text: string): boolean =>
  matchesNormalizedText(query, normalizeSearchText(text))

// The same catalog objects are searched on every keystroke. Normalize each one once instead of
// re-NFKC-normalizing hundreds of long descriptions per input event.
const cachedNormalizedSearchText = (key: object, build: () => string): string => {
  const cached = presentationSearchTextCache.get(key)
  if (cached !== undefined) return cached
  const value = normalizeSearchText(build())
  presentationSearchTextCache.set(key, value)
  return value
}

export const matchesSomaSkill = (query: string, skill: SkillView): boolean => {
  let searchText = skillMatchTextCache.get(skill)
  if (searchText === undefined) {
    searchText = normalizeSearchText(skillPresentation(skill).matchTerms.join(' '))
    skillMatchTextCache.set(skill, searchText)
  }
  return matchesNormalizedText(query, searchText)
}

export const matchesSomaMarketplaceSkill = (query: string, skill: SomaMarketplaceSkill): boolean =>
  matchesNormalizedText(
    query,
    cachedNormalizedSearchText(skill, () =>
      [
        skill.name,
        skill.description,
        skill.overview ?? '',
        skill.scope ?? '',
        skill.englishName,
        skill.catalogNumber ?? '',
        skill.subjectLabel,
        skill.directionLabel,
        ...skill.tags
      ].join(' ')
    )
  )

export const matchesSomaConnector = (query: string, connector: ConnectorView): boolean =>
  matchesNormalizedTerms(query, connectorPresentation(connector).matchTerms.join(' '))

export const filterSomaSkills = (
  skills: SkillView[],
  options: { query?: string; enabledOnly?: boolean } = {}
): SkillView[] =>
  skills.filter(
    (skill) =>
      (!options.enabledOnly || skill.enabled) && matchesSomaSkill(options.query ?? '', skill)
  )

export const buildSomaSkillCatalog = (
  installedSkills: SkillView[],
  options: {
    query?: string
    enabledOnly?: boolean
    includeBundled?: boolean
    marketplaceSkills?: readonly SomaMarketplaceSkill[]
  } = {}
): SomaSkillCatalogItem[] => {
  const marketplaceCatalog = options.marketplaceSkills ?? SOMA_DISCOVERABLE_MARKETPLACE_SKILLS
  const marketplaceIds = new Set(marketplaceCatalog.map((skill) => canonicalSomaSkillId(skill.id)))
  // `available` is only present once a signed catalog covered enough of the packaged set to be
  // treated as complete. In that state an on-demand Skill absent from the catalog must not offer an
  // install that cannot resolve, even though its presentation still ships with the app.
  const signedCatalogSettled = marketplaceCatalog.some((skill) => skill.available !== undefined)
  const completeMarketplaceCatalog = [
    ...marketplaceCatalog,
    ...SOMA_OFFICIAL_ON_DEMAND_MARKETPLACE_SKILLS.filter(
      (skill) => !marketplaceIds.has(canonicalSomaSkillId(skill.id))
    ).map((skill) => (signedCatalogSettled ? { ...skill, available: false } : skill))
  ]
  const query = options.query ?? ''
  // A Skill installed before a rename can coexist with its current copy on disk. Both entries
  // canonicalise to one identity, so keep the most usable copy instead of rendering the same card
  // twice with a duplicate React key. Preference favours an enabled copy, then one whose id already
  // uses the canonical spelling, then the copy that matches the current search.
  const installedPreference = (skill: SkillView): number =>
    (options.enabledOnly ? (skill.enabled && skill.available !== false ? 16 : 0) : 0) +
    (matchesSomaSkill(query, skill) ? 8 : 0) +
    (skill.available !== false ? 4 : 0) +
    (skill.enabled ? 2 : 0) +
    (skill.id.toLocaleLowerCase() === canonicalSomaSkillId(skill.id) ? 1 : 0)
  const installedByIdentity = new Map<string, SkillView>()
  for (const skill of installedSkills) {
    const identity = canonicalSomaSkillId(skill.id)
    const existing = installedByIdentity.get(identity)
    if (existing === undefined || installedPreference(skill) > installedPreference(existing)) {
      installedByIdentity.set(identity, skill)
    }
  }
  const installedItems = [...installedByIdentity.values()].flatMap(
    (skill): SomaSkillCatalogItem[] => {
      if (options.enabledOnly && (!skill.enabled || skill.available === false)) return []
      const marketplaceSkill = findSomaMarketplaceSkill(skill, completeMarketplaceCatalog)
      if (
        !matchesSomaSkill(query, skill) &&
        !(marketplaceSkill && matchesSomaMarketplaceSkill(query, marketplaceSkill))
      ) {
        return []
      }
      return [
        {
          kind: 'installed',
          key: `installed:${skill.catalogEntryKey ?? skill.id}`,
          skill,
          ...(marketplaceSkill ? { marketplaceSkill } : {})
        }
      ]
    }
  )
  if (options.enabledOnly) return installedItems

  const installedIds = new Set<string>()
  for (const skill of installedSkills) {
    installedIds.add(canonicalSomaSkillId(skill.id))
    installedIds.add(canonicalSomaSkillId(skill.name))
    installedIds.add(canonicalSomaSkillId(skill.displayName))
  }
  const bundledMarketplaceIds = new Set(
    completeMarketplaceCatalog.map((skill) => canonicalSomaSkillId(skill.id))
  )
  const bundledItems =
    options.includeBundled === false
      ? []
      : SOMA_BUNDLED_SKILLS.filter(
          (skill) =>
            !installedIds.has(canonicalSomaSkillId(skill.id)) &&
            !bundledMarketplaceIds.has(canonicalSomaSkillId(skill.id)) &&
            matchesSomaBundledSkill(query, skill)
        ).map((skill): SomaSkillCatalogItem => ({
          kind: 'bundled',
          key: `bundled:${skill.id}`,
          skill
        }))
  // A Skill that the signed cloud catalog also lists is a Marketplace Skill even though an offline
  // archive exists. This keeps one product list and one install path: preinstalled Skills are the
  // only ones that never need a download.
  const bundledIds = new Set(
    SOMA_BUNDLED_SKILLS.filter(
      (skill) => !bundledMarketplaceIds.has(canonicalSomaSkillId(skill.id))
    ).map((skill) => canonicalSomaSkillId(skill.id))
  )
  const marketplaceItems = completeMarketplaceCatalog
    .filter(
      (skill) =>
        !installedIds.has(canonicalSomaSkillId(skill.id)) &&
        !bundledIds.has(canonicalSomaSkillId(skill.id)) &&
        matchesSomaMarketplaceSkill(query, skill)
    )
    .map((skill): SomaSkillCatalogItem => ({
      kind: 'marketplace',
      key: `marketplace:${skill.id}`,
      skill
    }))
  return [...installedItems, ...bundledItems, ...marketplaceItems]
}

// The catalog is expensive to assemble and cheap to filter. Search and tab switches reuse the
// already-built items so typing does not rebuild 1,000+ entries on every keystroke.
const matchesSomaSkillCatalogItem = (item: SomaSkillCatalogItem, query: string): boolean => {
  if (item.catalogPresentation) {
    const presentation = item.catalogPresentation
    const searchText = cachedNormalizedSearchText(presentation, () =>
      [
        presentation.name,
        presentation.description,
        presentation.path.domainLabel,
        presentation.path.subjectLabel,
        presentation.path.directionLabel
      ].join(' ')
    )
    if (matchesNormalizedText(query, searchText)) return true
  }
  if (item.kind === 'installed') {
    return (
      matchesSomaSkill(query, item.skill) ||
      (item.marketplaceSkill !== undefined &&
        matchesSomaMarketplaceSkill(query, item.marketplaceSkill))
    )
  }
  if (item.kind === 'bundled') return matchesSomaBundledSkill(query, item.skill)
  return matchesSomaMarketplaceSkill(query, item.skill)
}

export const filterSomaSkillCatalog = (
  catalog: readonly SomaSkillCatalogItem[],
  options: { query?: string; enabledOnly?: boolean } = {}
): readonly SomaSkillCatalogItem[] => {
  const query = options.query ?? ''
  if (!options.enabledOnly && query.trim().length === 0) return catalog
  return catalog.filter(
    (item) =>
      (!options.enabledOnly ||
        (item.kind === 'installed' && item.skill.enabled && item.skill.available !== false)) &&
      matchesSomaSkillCatalogItem(item, query)
  )
}

export const filterSomaConnectors = (
  connectors: ConnectorView[],
  options: { query?: string; enabledOnly?: boolean } = {}
): ConnectorView[] =>
  connectors.filter(
    (connector) =>
      (!options.enabledOnly || connector.enabled) &&
      matchesSomaConnector(options.query ?? '', connector)
  )

const groupResources = <T, Id extends string>(
  items: T[],
  domains: readonly SomaResourceDomainDefinition<Id>[],
  identify: (item: T) => SomaResourcePath,
  resourceLabel: string
): SomaResourceSection<T>[] => {
  const itemsByDirection = new Map<string, T[]>()
  for (const item of items) {
    const path = identify(item)
    const key = `${path.domainId}\u0000${path.subjectId}\u0000${path.directionId}`
    const bucket = itemsByDirection.get(key)
    if (bucket) bucket.push(item)
    else itemsByDirection.set(key, [item])
  }

  return domains
    .map((domain): SomaResourceSection<T> | null => {
      const groups = domain.subjects
        .map((subject) => {
          const directions = subject.directions
            .map((direction) => {
              const directionItems =
                itemsByDirection.get(`${domain.id}\u0000${subject.id}\u0000${direction.id}`) ?? []
              return {
                id: `${domain.id}:${subject.id}:${direction.id}`,
                label: direction.label,
                items: directionItems
              } satisfies SomaResourceDirection<T>
            })
            .filter((direction) => direction.items.length > 0)
          const subjectItems = directions.flatMap((direction) => direction.items)
          return {
            id: `${domain.id}:${subject.id}`,
            label: subject.label,
            description: `按${subject.label}组织的${resourceLabel}`,
            items: subjectItems,
            directions
          } satisfies SomaResourceGroup<T>
        })
        .filter((group) => group.items.length > 0)
      if (groups.length === 0) return null
      return {
        id: domain.id,
        label: domain.label,
        description: domain.description,
        groups
      } satisfies SomaResourceSection<T>
    })
    .filter((section): section is SomaResourceSection<T> => section !== null)
}

export const groupSomaConnectors = (
  connectors: ConnectorView[]
): SomaResourceSection<ConnectorView>[] =>
  groupResources(
    connectors,
    CONNECTOR_DOMAINS,
    (connector) => connectorPresentation(connector).path,
    '科研连接器'
  )

/**
 * The single browsable official Skill count used by the Skills page and the composer picker.
 * Runtime-only installed Skills and personal imports are not part of the catalog, so counting the
 * raw catalog would overstate what the user can actually open.
 */
let cachedBrowsableOfficialCount:
  | {
      installedSkills: readonly SkillView[]
      marketplaceSkills: readonly SomaMarketplaceSkill[] | undefined
      groups: readonly { skillIds: readonly string[] }[]
      value: number
    }
  | undefined

export const countBrowsableOfficialSkills = (
  installedSkills: readonly SkillView[],
  marketplaceSkills?: readonly SomaMarketplaceSkill[],
  groups: readonly { skillIds: readonly string[] }[] = SOMA_SKILL_GROUPS
): number => {
  if (
    cachedBrowsableOfficialCount &&
    cachedBrowsableOfficialCount.installedSkills === installedSkills &&
    cachedBrowsableOfficialCount.marketplaceSkills === marketplaceSkills &&
    cachedBrowsableOfficialCount.groups === groups
  ) {
    return cachedBrowsableOfficialCount.value
  }
  const available = new Set(
    buildSomaSkillCatalog([...installedSkills], marketplaceSkills ? { marketplaceSkills } : {}).map(
      somaSkillCatalogIdentity
    )
  )
  const visibleSkillIds = new Set(
    groups.flatMap((group) => group.skillIds.map((id) => canonicalSomaSkillId(id)))
  )
  let value = 0
  for (const id of visibleSkillIds) {
    if (available.has(id) || SOMA_PREINSTALLED_SKILL_ID_SET.has(id)) value += 1
  }
  cachedBrowsableOfficialCount = { installedSkills, marketplaceSkills, groups, value }
  return value
}

export const matchSomaSkills = (
  question: string,
  skills: readonly SkillView[],
  limit = 4,
  options: { minimumScore?: number } = {}
): SkillView[] => {
  const normalized = normalizeSearchText(question)
  if (!normalized) return []
  const minimumScore = options.minimumScore ?? 1
  return skills
    .map((skill) => {
      const presentation = skillPresentation(skill)
      const termScore = presentation.matchTerms.reduce((total, term) => {
        const normalizedTerm = normalizeSearchText(term)
        return normalizedTerm && normalized.includes(normalizedTerm) ? total + 1 : total
      }, 0)
      const nameScore = normalized.includes(normalizeSearchText(presentation.name)) ? 4 : 0
      return { skill, score: termScore + nameScore }
    })
    .filter(({ score }) => score >= minimumScore)
    .sort((left, right) => right.score - left.score)
    .slice(0, limit)
    .map(({ skill }) => skill)
}

export const matchSomaConnectors = (
  question: string,
  connectors: readonly ConnectorView[],
  limit = 3
): ConnectorView[] => {
  const normalized = normalizeSearchText(question)
  if (!normalized) return []
  return connectors
    .map((connector) => {
      const presentation = connectorPresentation(connector)
      const termScore = presentation.matchTerms.reduce((total, term) => {
        const normalizedTerm = normalizeSearchText(term)
        return normalizedTerm && normalized.includes(normalizedTerm) ? total + 1 : total
      }, 0)
      const nameScore = normalized.includes(normalizeSearchText(presentation.name)) ? 4 : 0
      return { connector, score: termScore + nameScore }
    })
    .filter(({ score }) => score > 0)
    .sort((left, right) => right.score - left.score)
    .slice(0, limit)
    .map(({ connector }) => connector)
}

export const hasChinesePresentation = (value: string): boolean => CJK_PATTERN.test(value)
