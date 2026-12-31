import type { SomaMarketplaceSkill } from './soma-marketplace-catalog.types'
import {
  SOMA_CLOUD_SKILLS,
  SOMA_SKILL_GROUPS,
  SOMA_SKILL_NAVIGATION,
  type SomaSkillGroupDefinition,
  type SomaSkillNavigationEntry
} from './soma-cloud-skills.generated'
import { SOMA_OFFICIAL_SKILL_PRESENTATION } from './soma-official-skills.generated'

export { SOMA_SKILL_GROUPS, SOMA_SKILL_NAVIGATION }
export type { SomaSkillGroupDefinition, SomaSkillNavigationEntry }

const categoryLegacyDomain: Readonly<Record<string, SomaMarketplaceSkill['domainId']>> = {
  测序与组学: 'life-sciences',
  临床与转化: 'clinical',
  '结构、药物与设计': 'drug-structure',
  证据与传播: 'academic',
  专题与通用: 'methods'
}

export type SomaSkillCategoryId =
  | 'sequencing-omics'
  | 'clinical-translational'
  | 'structure-drug-design'
  | 'evidence-communication'
  | 'special-general'

export const SOMA_SKILL_CATEGORY_IDS: Readonly<Record<string, SomaSkillCategoryId>> = {
  测序与组学: 'sequencing-omics',
  临床与转化: 'clinical-translational',
  '结构、药物与设计': 'structure-drug-design',
  证据与传播: 'evidence-communication',
  专题与通用: 'special-general'
}

export const somaSkillCategoryId = (category: string): SomaSkillCategoryId =>
  SOMA_SKILL_CATEGORY_IDS[category] ?? 'special-general'

export const SOMA_PREINSTALLED_NAVIGATION = SOMA_SKILL_NAVIGATION.find(
  (entry) => entry.type === 'filter' && entry.id === 'preinstalled'
)!

export const SOMA_SKILL_GROUP_BY_ID = new Map<string, SomaSkillGroupDefinition>(
  SOMA_SKILL_GROUPS.map((group) => [group.id, group] as const)
)
export const SOMA_SKILL_GROUP_ID_BY_SKILL_ID = new Map(
  SOMA_SKILL_GROUPS.flatMap((group) =>
    group.skillIds.map((skillId) => [skillId.toLocaleLowerCase(), group.id] as const)
  )
)
export const SOMA_PREINSTALLED_SKILL_ID_SET = new Set(
  SOMA_PREINSTALLED_NAVIGATION.skillIds.map((skillId) => skillId.toLocaleLowerCase())
)
// Locally available Skills: the offline bundle plus the user-facing preinstalled set. This is the
// published meaning of a group's `local` count; `preinstalled` is only the subset shipped with the
// base package. Deriving one from the other undercounts every group by its bundled Skills.
export const SOMA_LOCAL_SKILL_ID_SET = new Set(
  Object.keys(SOMA_OFFICIAL_SKILL_PRESENTATION).map((skillId) => skillId.toLocaleLowerCase())
)
export const SOMA_GROUPED_SKILL_ID_SET = new Set(SOMA_SKILL_GROUP_ID_BY_SKILL_ID.keys())

// The signed catalog can lag a desktop release that renamed a Skill. Keep every retired ID mapped
// to its canonical ID so installed copies, marketplace entries and counts agree across versions.
const cloudSkillLegacyId = (skill: { id: string; legacyId?: string }): string | undefined =>
  skill.legacyId
export const SOMA_SKILL_ID_BY_LEGACY_ID = new Map(
  SOMA_CLOUD_SKILLS.flatMap((skill) => {
    const legacyId = cloudSkillLegacyId(skill)
    return legacyId ? [[legacyId.toLocaleLowerCase(), skill.id.toLocaleLowerCase()] as const] : []
  })
)

const canonicalSkillId = (skillId: string): string => {
  const baseId = skillId.replace(/^imported-/iu, '').toLocaleLowerCase()
  return SOMA_SKILL_ID_BY_LEGACY_ID.get(baseId) ?? baseId
}

export const presentSomaSkillGroupDomainId = (
  group: SomaSkillGroupDefinition
): SomaMarketplaceSkill['domainId'] => categoryLegacyDomain[group.category] ?? 'methods'

export const findSomaSkillGroup = (groupId: string): SomaSkillGroupDefinition | undefined =>
  SOMA_SKILL_GROUP_BY_ID.get(groupId)

export const findSomaSkillGroupForSkillId = (
  skillId: string
): SomaSkillGroupDefinition | undefined => {
  const groupId = SOMA_SKILL_GROUP_ID_BY_SKILL_ID.get(canonicalSkillId(skillId))
  return groupId ? SOMA_SKILL_GROUP_BY_ID.get(groupId) : undefined
}

export const isSomaGroupedSkillId = (skillId: string): boolean =>
  SOMA_GROUPED_SKILL_ID_SET.has(canonicalSkillId(skillId))

// Specific groups come before broad ones: the first matching hint wins, so "clinical genomics"
// must reach clinical-genomics rather than the generic clinical-trials rule.
export const SOMA_GROUP_HINTS: readonly (readonly [RegExp, string])[] = [
  [/(forensic|kinship|str.?profile|y.?snp|mtdna|法医|亲缘|单倍群)/iu, 'forensic-genomics'],
  [/(patholog|histolog|wsi|whole.?slide|免疫组化|病理|全切片)/iu, 'computational-pathology'],
  [/(liquid.?biopsy|ctdna|cfdna|mrd|液体活检|血浆|复发监测)/iu, 'liquid-biopsy'],
  [/(immun|tcr|bcr|epitope|neoantigen|免疫|抗体|表位|抗原呈递)/iu, 'immunomics'],
  [/(pharmacogen|pgx|cpic|药物基因组|药物反应|用药剂量|不良反应)/iu, 'pharmacogenomics'],
  [
    /(cancer.?genom|tumor.?genom|onco|驱动基因|克隆演化|突变负荷|hrd|肿瘤基因组)/iu,
    'cancer-genomics'
  ],
  [
    /(clinical.?genom|acmg|variant.?interpret|变异解读|罕见病|hpo|家系|遗传咨询)/iu,
    'clinical-genomics'
  ],
  [
    /(precision.?medicine|patient.?strat|精准医学|患者分层|治疗匹配|分子分型|预后)/iu,
    'precision-medicine'
  ],
  [
    /(dicom|bids|radiolog|medical.?imaging|neuroimag|影像组学|医学影像|影像|匿名化)/iu,
    'ai-medical-imaging'
  ],
  [/(clinical.?trial|trial.?design|临床试验|试验方案|期中分析|监查|监管递交)/iu, 'clinical-trials'],
  [
    /(real.?world|rwe|omop|fhir|真实世界|倾向评分|临床统计|因果推断)/iu,
    'real-world-evidence-clinical-statistics'
  ],
  [/(spatial|空间转录组|空间组学|空间域|邻域)/iu, 'spatial-omics'],
  [/(single.?cell|scrna|单细胞|细胞轨迹|细胞通讯|虚拟细胞)/iu, 'single-cell-virtual-cell'],
  [/(methyl|epigen|chromatin|atac|chip.?seq|hi.?c|甲基化|表观|染色质)/iu, 'epigenomics'],
  [/(transcript|rna.?seq|expression|转录|差异表达|剪接|m6a)/iu, 'transcriptomics'],
  [/(flow|cytometr|cytof|imc|质谱成像|流式)/iu, 'flow-cytometry-mass-imaging'],
  [/(proteom|mass.?spec|peptide|质谱|蛋白组|肽段)/iu, 'proteomics'],
  [/(metabol|lipidom|代谢组|代谢物|脂质)/iu, 'metabolomics'],
  [/(metagenom|microbiom|16s|amplicon|宏基因组|微生物组|菌群|菌株)/iu, 'metagenomics-microbiome'],
  [/(multi.?omics|多组学|组学整合|mofa|diablo)/iu, 'multi-omics-integration'],
  [/(network|systems.?biology|wgcna|通路|网络|调控网络|系统生物学)/iu, 'network-systems-biology'],
  [
    /(sequencing.?qc|fastqc|read.?trim|测序质控|质控|修剪|污染检测|覆盖度|长读长)/iu,
    'sequencing-qc'
  ],
  [
    /(comparative.?genom|phylogen|evolution|比较基因组|进化|系统发育|泛基因组|共线性|基因家族)/iu,
    'comparative-genomics-evolution'
  ],
  [
    /(population.?genet|gwas|mendelian|haplotype|群体遗传|孟德尔|单倍型|选择信号|群体结构)/iu,
    'population-genetics'
  ],
  [/(genom|genetic|variant|mutation|snp|vcf|基因|基因组|变异|突变|组装|注释)/iu, 'genomics'],
  [
    /(structure|fold|protein.?design|docking|molecular.?dynamic|结构|折叠|蛋白设计|对接|分子动力学)/iu,
    'structural-biology'
  ],
  [
    /(drug|pharma|compound|ligand|molecul|admet|qsar|药物|药理|化合物|配体|虚拟筛选|成药性)/iu,
    'ai-drug-discovery'
  ],
  [
    /(foundation.?model|language.?model|esm|alphagenome|borzoi|基础模型|表征学习)/iu,
    'biological-foundation-models'
  ],
  [
    /(crispr|synthetic|editing|grna|基因编辑|合成生物|载体设计|分子克隆)/iu,
    'synthetic-biology-gene-editing'
  ],
  [
    /(literature|systematic.?review|meta.?analysis|prisma|citation|文献|综述|meta分析|证据分级)/iu,
    'literature-evidence-synthesis'
  ],
  [
    /(writ|manuscript|submission|rebuttal|写作|论文|投稿|审稿|回复信|润色)/iu,
    'academic-writing-publishing'
  ],
  [/(aging|longevity|sasp|senescen|衰老|长寿|衰老时钟|甲基化年龄)/iu, 'aging-longevity'],
  [
    /(statistic|bayes|regression|power|experimental.?design|统计|回归|功效|实验设计|多重检验|缺失数据)/iu,
    'statistical-experimental-design'
  ],
  [
    /(machine.?learning|deep.?learning|pytorch|scikit|xgboost|机器学习|深度学习|模型训练|交叉验证|特征选择)/iu,
    'machine-learning-data-science'
  ],
  [
    /(visual|plot|figure|chart|heatmap|matplotlib|可视化|图表|绘图|热图|火山图)/iu,
    'visualization-reporting'
  ],
  [
    /(reproduc|container|workflow|nextflow|snakemake|docker|可复现|容器|工作流|数据治理|文件格式|云平台|环境配置)/iu,
    'compute-environment-reproducibility'
  ]
]
export const inferSomaSkillGroupId = (text: string): string => {
  const normalized = text.toLocaleLowerCase()
  return (
    SOMA_GROUP_HINTS.find(([pattern]) => pattern.test(normalized))?.[1] ??
    'compute-environment-reproducibility'
  )
}

const presentCloudSkillEnglishName = (id: string): string =>
  /^codar-/iu.test(id) ? '' : id.replace(/[-_]+/gu, ' ').trim()

export const SOMA_CLOUD_MARKETPLACE_SKILLS: readonly SomaMarketplaceSkill[] = SOMA_CLOUD_SKILLS.map(
  (skill) => ({
    id: skill.id,
    ...(cloudSkillLegacyId(skill) ? { legacyId: cloudSkillLegacyId(skill) } : {}),
    name: skill.name,
    description: skill.description,
    overview: skill.overview,
    scope: skill.scope,
    domainId: skill.legacyDomainId,
    subjectId: skill.groupId,
    subjectLabel: skill.groupName,
    directionId: skill.groupId,
    directionLabel: skill.category,
    englishName: presentCloudSkillEnglishName(skill.id),
    tags: [skill.groupName, skill.category, skill.useWhen],
    requirements: skill.requirements,
    output: '',
    version: skill.version,
    license: skill.license,
    snapshotId: '',
    groupId: skill.groupId,
    groupName: skill.groupName,
    catalogNumber: skill.catalogNumber
  })
)
