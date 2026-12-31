// Some Specialist packages carry a small number of workflow Skills that are not published as
// standalone catalog entries. They are still first-class capabilities after the Specialist is
// installed, so the product surface must show a human name and a factual one-line description
// instead of leaking the package's English machine identifier.
import { SOMA_SKILL_ID_BY_LEGACY_ID } from './soma-skill-group-catalog'

export type SomaSpecialistSkillPresentation = Readonly<{
  name: string
  description: string
}>

export const SOMA_SPECIALIST_EXCLUSIVE_SKILLS: Readonly<
  Record<string, SomaSpecialistSkillPresentation>
> = {
  'claim-strength-calibrator': {
    name: '主张强度校准',
    description: '根据现有证据与验证层级调整论文主张的措辞、因果强度和适用范围。'
  },
  'clinical-question-clarifier': {
    name: '临床问题澄清',
    description: '把宽泛临床想法收束为有边界、可检验的研究问题，并明确人群、暴露与结局。'
  },
  'differential-expression-analysis': {
    name: '差异表达分析',
    description: '比较两组 bulk 表达数据，识别差异基因并保留统计、质控与运行记录。'
  },
  'discussion-composer': {
    name: '讨论章节撰写',
    description: '基于研究发现、已有证据与局限，组织生物医学论文的讨论章节。'
  },
  'ena-database': {
    name: 'ENA 序列数据库',
    description: '检索并读取欧洲核苷酸档案库中的序列记录、样本信息与相关元数据。'
  },
  'endpoint-definition-designer': {
    name: '研究终点定义',
    description: '把研究目标转成可操作的主要、次要和探索性终点，并说明评价口径。'
  },
  'geo-search-api': {
    name: 'GEO 数据集检索',
    description: '按结构化元数据检索 NCBI GEO 数据集、样本资料和可用的表达数据入口。'
  },
  'lasso-logistics-analysis': {
    name: 'LASSO 逻辑回归',
    description: '使用 LASSO 逻辑回归和交叉验证构建二分类模型，并检查变量选择稳定性。'
  },
  'medical-research-algorithm-matcher': {
    name: '医学研究算法匹配',
    description: '把研究目标与数据类型匹配到经过验证的分析算法，并说明选择依据和边界。'
  },
  'medical-research-gap-finder': {
    name: '医学研究缺口发现',
    description: '在生物医学证据中查找可被研究设计承接、且有证据支撑的研究缺口。'
  },
  'medical-research-gap-to-study-planner': {
    name: '研究缺口转研究方案',
    description: '把已审计的研究缺口转换成包含设计、数据与验证路径的可执行研究计划。'
  },
  'methods-section-writer': {
    name: '方法章节撰写',
    description: '把研究方案、分析流程与质控步骤整理成可投稿的方法章节。'
  },
  'multi-database-literature-collector': {
    name: '多库文献采集',
    description: '跨多个文献库采集、去重并规范化可核验的生物医学文献记录。'
  },
  'novelty-vs-feasibility-assessor': {
    name: '创新性与可行性评估',
    description: '综合研究创新性、可行性、数据条件与证据质量，比较候选研究路线。'
  },
  'pca-dimensionality-reduction': {
    name: 'PCA 降维',
    description: '对表格型数值数据执行主成分分析，并检查解释方差、离群点和降维边界。'
  },
  'primary-plan-recommender': {
    name: '主研究方案推荐',
    description: '比较多个研究路线，结合证据、资源与风险推荐一个主研究方案。'
  },
  'reference-integrity-checker': {
    name: '参考文献一致性核查',
    description: '核查参考文献是否准确支持正文中的对应主张，并标出无法验证的引用。'
  },
  'result-reliability-checker': {
    name: '结果可靠性核查',
    description: '审计研究设计、统计、偏倚控制、验证与结论强度，指出结果可信度边界。'
  },
  'results-section-writer': {
    name: '结果章节撰写',
    description: '从已核验的分析输出组织结构化结果章节，保留数字、图表与证据对应关系。'
  },
  'topic-evidence-mapper': {
    name: '主题证据图谱',
    description: '梳理研究主题、人群、终点、方法与证据密度，形成可追溯的证据图谱。'
  },
  'validation-strategy-designer': {
    name: '验证策略设计',
    description: '设计内部、外部、时间和功能验证路径，并明确成功标准与停止条件。'
  }
}

const normalizeSkillId = (skillId: string): string => {
  const baseId = skillId.replace(/^imported-/iu, '').toLocaleLowerCase()
  return SOMA_SKILL_ID_BY_LEGACY_ID.get(baseId) ?? baseId
}

export const findSomaSpecialistExclusiveSkill = (
  skillId: string
): SomaSpecialistSkillPresentation | undefined =>
  SOMA_SPECIALIST_EXCLUSIVE_SKILLS[normalizeSkillId(skillId)]

export const isSomaSpecialistExclusiveSkillId = (skillId: string): boolean =>
  findSomaSpecialistExclusiveSkill(skillId) !== undefined
