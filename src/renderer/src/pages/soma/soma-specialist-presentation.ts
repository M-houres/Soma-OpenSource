// Official Marketplace specialists ship English metadata. Soma presents a Chinese product surface,
// so keep one display-only translation table keyed by the stable Marketplace id. Editing and
// packaging still use the original package metadata.
type SomaSpecialistPresentation = Readonly<{
  name: string
  summary: string
  iconKey: string
  colorKey: string
}>

export const SOMA_SPECIALIST_PRESENTATIONS: Readonly<Record<string, SomaSpecialistPresentation>> = {
  'public-clinical-survey-specialist': {
    name: '临床人群调查数据挖掘专家',
    summary:
      '基于 NHANES、CHARLS 等公共调查，完成复杂抽样、加权估计、队列构建与可复核的流行病学分析。',
    iconKey: 'stethoscope',
    colorKey: 'teal'
  },
  'cancer-registry-rwe-specialist': {
    name: '肿瘤登记与真实世界数据专家',
    summary: '围绕肿瘤登记、真实世界队列与生存结局，设计登记数据分析、趋势比较和预测模型验证。',
    iconKey: 'chart-column',
    colorKey: 'amber'
  },
  'icu-ehr-public-data-specialist': {
    name: '重症与电子病历公共数据专家',
    summary: '面向 MIMIC、eICU 等授权 EHR 数据，完成表型定义、时序特征、结局建模与目标试验模拟。',
    iconKey: 'clipboard-check',
    colorKey: 'blue'
  },
  'public-transcriptomics-specialist': {
    name: '公共转录组数据挖掘专家',
    summary: '从 GEO、ArrayExpress 等公共表达数据完成 QC、差异表达、富集、共表达与可复现报告。',
    iconKey: 'chart-scatter',
    colorKey: 'green'
  },
  'single-cell-spatial-atlas-specialist': {
    name: '单细胞与空间公共图谱专家',
    summary: '利用 CELLxGENE、HCA 与空间组学数据，完成细胞注释、整合、轨迹、通讯和空间域分析。',
    iconKey: 'petri-dish',
    colorKey: 'purple'
  },
  'cancer-multiomics-public-data-specialist': {
    name: '肿瘤多组学公共数据专家',
    summary:
      '整合 TCGA/GDC、cBioPortal、DepMap 等肿瘤多组学数据，开展分子分型、依赖性和预后证据分析。',
    iconKey: 'molecule',
    colorKey: 'amber'
  },
  'human-genetics-mendelian-randomization-specialist': {
    name: '人类遗传学与孟德尔随机化专家',
    summary:
      '基于 GWAS、FinnGen、gnomAD 等公共遗传数据，完成因果推断、共定位、精细定位和多基因风险分析。',
    iconKey: 'git-branch',
    colorKey: 'blue'
  },
  'drug-target-pharmacology-data-specialist': {
    name: '药物靶点与公共药理数据专家',
    summary:
      '连接 ChEMBL、Open Targets、PubChem 等药理资源，构建靶点—药物—疾病证据链和可成药性评估。',
    iconKey: 'pill',
    colorKey: 'teal'
  },
  'evidence-synthesis-meta-analysis-specialist': {
    name: '文献证据图谱与 Meta 分析专家',
    summary: '从 PubMed、Europe PMC 等来源完成检索、去重、纳排、证据图谱、偏倚评估和 Meta 合并。',
    iconKey: 'book-open',
    colorKey: 'slate'
  },
  'medical-imaging-radiomics-specialist': {
    name: '医学影像公共数据与影像组学专家',
    summary: '基于 IDC、TCIA 等公开影像数据，完成 DICOM 质控、分割、影像组学特征和预测模型验证。',
    iconKey: 'radar',
    colorKey: 'blue'
  },
  'computational-pathology-specialist': {
    name: '计算病理与公共病理数据专家',
    summary: '面向 TCGA/IDC 全切片病理，完成组织检测、瓦片化、特征提取、空间分析与生存关联。',
    iconKey: 'microscope',
    colorKey: 'purple'
  },
  'protein-structure-function-specialist': {
    name: '蛋白结构与功能公共数据专家',
    summary:
      '整合 PDB、AlphaFold、UniProt 与互作通路数据，开展结构证据、口袋、对接和功能注释分析。',
    iconKey: 'molecule',
    colorKey: 'green'
  },
  'microbiome-public-sequencing-specialist': {
    name: '微生物组与公共测序数据专家',
    summary: '从 SRA、ENA、MGnify 等公共测序数据完成扩增子/宏基因组 QC、分类、差异丰度和功能分析。',
    iconKey: 'petri-dish',
    colorKey: 'amber'
  },
  'epigenetics-gene-regulation-specialist': {
    name: '表观遗传与基因调控公共数据专家',
    summary: '基于 ENCODE、GEO、GTEx 等数据，完成 ATAC/ChIP、甲基化、增强子连接和调控网络分析。',
    iconKey: 'workflow',
    colorKey: 'purple'
  },
  'global-burden-public-health-specialist': {
    name: '公共卫生与全球疾病负担数据专家',
    summary:
      '连接 GBD、WHO、World Bank 等公共卫生数据，完成疾病负担、年龄标准化、趋势分解和跨国比较。',
    iconKey: 'globe',
    colorKey: 'slate'
  },
  'clinical-data-interoperability-specialist': {
    name: '临床数据标准与互操作专家',
    summary:
      '把医院数据、EDC 与登记数据映射到 OMOP CDM、CDISC、FHIR 和 REDCap，交付可核验的 ETL、术语映射与数据质量报告。',
    iconKey: 'workflow',
    colorKey: 'slate'
  },
  'target-trial-emulation-specialist': {
    name: '目标试验模拟与真实世界证据专家',
    summary:
      '把真实世界数据问题形式化为目标试验，用新用户、活性对照、倾向评分、负向对照和敏感性分析控制偏倚。',
    iconKey: 'clipboard-check',
    colorKey: 'blue'
  },
  'clinical-trial-design-regulatory-specialist': {
    name: '临床试验设计与监管科学专家',
    summary:
      '从 PICO、终点、样本量、随机化、盲法、适应性设计到 DSMB、注册披露和监管递交，形成可执行试验方案。',
    iconKey: 'clipboard-check',
    colorKey: 'teal'
  },
  'clinical-pharmacology-safety-specialist': {
    name: '临床药理与药物警戒专家',
    summary:
      '围绕药物相互作用、器官功能剂量、治疗药物监测与不良事件信号，形成可追溯的用药安全评估。',
    iconKey: 'pill',
    colorKey: 'amber'
  },
  'pharmacogenomics-precision-dosing-specialist': {
    name: '药物基因组学与精准用药专家',
    summary: '把 CPIC/PharmGKB 证据、HLA 风险、CYP 表型与药物暴露转化为可审计的基因导向用药建议。',
    iconKey: 'molecule',
    colorKey: 'green'
  },
  'evidence-grading-guideline-specialist': {
    name: '证据分级与指南制定专家',
    summary:
      '从系统评价到 GRADE、RoB 2、ROBINS-I、QUADAS-2 和 living guideline，输出可复算的证据分级与推荐。',
    iconKey: 'book-open',
    colorKey: 'slate'
  },
  'clinical-prediction-model-specialist': {
    name: '临床预测模型与验证专家',
    summary: '覆盖预测模型开发、内部验证、外部验证、校准、决策曲线和 TRIPOD 报告，避免只看 AUC。',
    iconKey: 'chart-scatter',
    colorKey: 'blue'
  },
  'imaging-ai-validation-specialist': {
    name: '医学影像 AI 与外部验证专家',
    summary:
      '把影像队列、分割、影像组学和病理模型串成可复现流程，重点审计中心效应、批次效应与外部验证。',
    iconKey: 'radar',
    colorKey: 'purple'
  },
  'multiomics-integration-specialist': {
    name: '多组学整合与系统生物学专家',
    summary:
      '将转录组、蛋白组、代谢组和临床表型做批次校正、相似网络、MOFA 与通路解释，明确因果边界。',
    iconKey: 'network',
    colorKey: 'purple'
  },
  'causal-inference-biostatistics-specialist': {
    name: '因果推断与生物统计方法学专家',
    summary:
      '为观察性研究和临床试验提供 estimand、混杂控制、缺失数据、多重性与敏感性分析的统计方案。',
    iconKey: 'git-branch',
    colorKey: 'blue'
  },
  'scientific-writing-reporting-specialist': {
    name: '学术写作与报告规范专家',
    summary:
      '按 CONSORT、STROBE、PRISMA、TRIPOD 等规范组织结果、图表、摘要与投稿材料，守住证据边界。',
    iconKey: 'book-open',
    colorKey: 'teal'
  },
  'research-data-governance-specialist': {
    name: '科研数据治理与可复现性专家',
    summary:
      '从数据字典、去标识、版本控制、工作流容器到 FAIR 元数据与归档，交付可审计的科研数据资产。',
    iconKey: 'clipboard-check',
    colorKey: 'slate'
  },
  'protein-design-engineering-specialist': {
    name: '蛋白设计与工程专家',
    summary: '把序列、结构、功能位点和实验约束组织成可验证的蛋白设计、筛选与工程优化路线。',
    iconKey: 'molecule',
    colorKey: 'green'
  },
  'spatial-multiomics-architect': {
    name: '空间多组学与组织微环境专家',
    summary: '整合空间转录组、空间蛋白与组织形态，分析区域、邻域、细胞比例和微环境信号。',
    iconKey: 'network',
    colorKey: 'purple'
  },
  'proteomics-ptm-specialist': {
    name: '蛋白质组与翻译后修饰专家',
    summary: '处理质谱蛋白组与修饰组数据，审计定量、位点定位、缺失模式和通路解释。',
    iconKey: 'chart-scatter',
    colorKey: 'teal'
  },
  'metabolomics-exposomics-specialist': {
    name: '代谢组与暴露组专家',
    summary: '处理代谢组与暴露组特征，区分注释等级、批次漂移、缺失机制和生物学解释边界。',
    iconKey: 'beaker',
    colorKey: 'amber'
  },
  'immunogenomics-neoantigen-specialist': {
    name: '免疫组库与肿瘤抗原专家',
    summary: '整合 HLA、肿瘤变异、表达与 TCR/BCR 数据，评估新抗原候选、免疫浸润和验证路径。',
    iconKey: 'shield-check',
    colorKey: 'blue'
  },
  'gene-editing-synthetic-biology-specialist': {
    name: '基因编辑与合成生物学专家',
    summary: '设计 gRNA、碱基编辑、先导编辑与 HDR 构建体，并评估脱靶、嵌合和分阶段验证。',
    iconKey: 'dna',
    colorKey: 'purple'
  },
  'auto-research-specialist': {
    name: '自动科研专家',
    summary: '协调从证据发现、分析验证到写作的完整生物医学研究流程。',
    iconKey: 'brain',
    colorKey: 'purple'
  },
  'cryoem-structure-validator': {
    name: '冷冻电镜结构验证专家',
    summary: '设计半图独立性、图质量、模型几何与归档就绪度验证流程。',
    iconKey: 'microscope',
    colorKey: 'blue'
  },
  'neuroimaging-connectomics-architect': {
    name: '多模态神经影像连接组专家',
    summary: '设计结构 MRI、静息态 fMRI、弥散 MRI 与多模态连接组分析流程。',
    iconKey: 'network',
    colorKey: 'blue'
  },
  'pharmacometrics-pkpd-designer': {
    name: '药代动力学 PK/PD 设计专家',
    summary: '设计单位安全、不确定度感知的 NCA、群体 PK/PD 与剂量探索流程。',
    iconKey: 'syringe',
    colorKey: 'green'
  },
  'synthesis-route-optimizer': {
    name: '合成路线与反应优化专家',
    summary: '设计有证据支撑的逆合成、反应风险、分阶段优化与放大方案。',
    iconKey: 'flask-conical',
    colorKey: 'amber'
  }
}

export const somaSpecialistName = (id: string | undefined, fallback: string): string =>
  (id ? SOMA_SPECIALIST_PRESENTATIONS[id]?.name : undefined) ?? fallback

export const somaSpecialistSummary = (id: string | undefined, fallback: string): string =>
  (id ? SOMA_SPECIALIST_PRESENTATIONS[id]?.summary : undefined) ?? fallback

export const somaSpecialistIconKey = (
  id: string | undefined,
  fallback: string | undefined
): string | undefined => (id ? SOMA_SPECIALIST_PRESENTATIONS[id]?.iconKey : undefined) ?? fallback

export const somaSpecialistColorKey = (
  id: string | undefined,
  fallback: string | undefined
): string | undefined => (id ? SOMA_SPECIALIST_PRESENTATIONS[id]?.colorKey : undefined) ?? fallback

// Product order for every Specialist surface. Auto Research leads, the 37 remaining Specialists
// follow in a deliberate clinical-to-omics order, and the non-medical Specialists stay last so the
// first screen matches Soma's biomedical positioning.
const SOMA_PUBLIC_DATA_SPECIALIST_ORDER = [
  'public-clinical-survey-specialist',
  'cancer-registry-rwe-specialist',
  'icu-ehr-public-data-specialist',
  'public-transcriptomics-specialist',
  'single-cell-spatial-atlas-specialist',
  'cancer-multiomics-public-data-specialist',
  'human-genetics-mendelian-randomization-specialist',
  'drug-target-pharmacology-data-specialist',
  'evidence-synthesis-meta-analysis-specialist',
  'medical-imaging-radiomics-specialist',
  'computational-pathology-specialist',
  'protein-structure-function-specialist',
  'microbiome-public-sequencing-specialist',
  'epigenetics-gene-regulation-specialist',
  'global-burden-public-health-specialist',
  'clinical-data-interoperability-specialist',
  'target-trial-emulation-specialist',
  'clinical-trial-design-regulatory-specialist',
  'clinical-pharmacology-safety-specialist',
  'pharmacogenomics-precision-dosing-specialist',
  'evidence-grading-guideline-specialist',
  'clinical-prediction-model-specialist',
  'imaging-ai-validation-specialist',
  'multiomics-integration-specialist',
  'causal-inference-biostatistics-specialist',
  'scientific-writing-reporting-specialist',
  'research-data-governance-specialist'
] as const

const SOMA_SPECIALIST_PRIORITY: ReadonlyMap<string, number> = new Map<string, number>([
  ['auto-research-specialist', 0],
  ...SOMA_PUBLIC_DATA_SPECIALIST_ORDER.map((id, index) => [id, index + 1] as const),
  ['pharmacometrics-pkpd-designer', 100],
  ['cryoem-structure-validator', 100],
  ['neuroimaging-connectomics-architect', 100],
  ['protein-design-engineering-specialist', 100],
  ['spatial-multiomics-architect', 105],
  ['proteomics-ptm-specialist', 105],
  ['metabolomics-exposomics-specialist', 105],
  ['immunogenomics-neoantigen-specialist', 105],
  ['gene-editing-synthetic-biology-specialist', 105],
  ['synthesis-route-optimizer', 110]
])

export const somaSpecialistPriority = (id: string | undefined): number =>
  (id ? SOMA_SPECIALIST_PRIORITY.get(id) : undefined) ?? 50

export const compareSomaSpecialists = (
  left: { id: string; name: string },
  right: { id: string; name: string }
): number =>
  somaSpecialistPriority(left.id) - somaSpecialistPriority(right.id) ||
  left.name.localeCompare(right.name, 'zh-Hans-CN')
