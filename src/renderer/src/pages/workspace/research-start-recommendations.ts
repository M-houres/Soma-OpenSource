import { somaSpecialistName } from '@/pages/soma/soma-specialist-presentation'
import { somaSpecialistDetail } from '@/pages/soma/soma-specialist-detail'

export type ResearchStartRecommendation = {
  id: string
  specialistId: string
  title: string
  titleEn: string
  prompt: string
  promptEn: string
}

type ExpertStartTemplate = {
  specialistId: string
  titleEn: string
  prompt: string
  promptEn: string
}

export type ResearchStartExpert = {
  id: string
  name: string
  displayName?: string
  description?: string
  enabled: boolean
  kind?: string
  setupPending?: boolean
  capabilityMode?: 'full' | 'selected'
  ownedSkillIds?: readonly string[]
  selectedCapabilities?: {
    skillIds: readonly string[]
    connectorIds: readonly string[]
  }
}

// One concrete example question per expert. The package is an install boundary; it must not decide
// what the user sees first.
const EXPERT_START_TEMPLATES: readonly ExpertStartTemplate[] = [
  {
    specialistId: 'auto-research-specialist',
    titleEn: 'Auto Research Specialist',
    prompt:
      '睡眠时长是否会影响 2 型糖尿病患者的血糖控制？请把这个问题拆成可检验的假设，并给出所需数据、最小分析路径、验证标准和第一步执行方案。',
    promptEn:
      'Does sleep duration affect glycemic control in people with type 2 diabetes? Turn this into testable hypotheses and propose the data needed, minimum analysis path, validation criteria, and first executable step.'
  },
  {
    specialistId: 'public-clinical-survey-specialist',
    titleEn: 'Clinical Survey Data Specialist',
    prompt:
      '在 NHANES 中，久坐时间是否与高血压患病风险独立相关？请考虑复杂抽样、权重，以及年龄、BMI 和用药等协变量。',
    promptEn:
      'In NHANES, is sedentary time independently associated with hypertension prevalence after accounting for complex sampling, weights, age, BMI, and medication use?'
  },
  {
    specialistId: 'evidence-synthesis-meta-analysis-specialist',
    titleEn: 'Evidence Synthesis & Meta-analysis Specialist',
    prompt:
      '他汀治疗与新发糖尿病风险的关系是否因剂量或人群而异？请设计系统检索、纳排和偏倚风险评估，并判断是否适合做 Meta 分析。',
    promptEn:
      'Does the association between statin treatment and incident diabetes vary by dose or population? Design the systematic search, eligibility, and risk-of-bias assessment, and judge whether meta-analysis is appropriate.'
  },
  {
    specialistId: 'cancer-registry-rwe-specialist',
    titleEn: 'Cancer Registry & Real-world Evidence Specialist',
    prompt:
      '接受免疫治疗的晚期非小细胞肺癌患者，真实世界生存是否优于单纯化疗？请设计登记队列分析，并处理竞争风险和混杂。',
    promptEn:
      'Among patients with advanced non-small-cell lung cancer, is real-world survival better with immunotherapy than with chemotherapy alone? Design the registry cohort analysis and address competing risks and confounding.'
  },
  {
    specialistId: 'icu-ehr-public-data-specialist',
    titleEn: 'ICU & EHR Public Data Specialist',
    prompt:
      '脓毒症患者的早期乳酸清除率能否预测 28 天死亡？请用 MIMIC 设计表型、时序特征和结局分析，并说明缺失与混杂处理。',
    promptEn:
      'Does early lactate clearance predict 28-day mortality in sepsis? Use MIMIC to design the phenotype, temporal features, and outcome analysis, including missingness and confounding.'
  },
  {
    specialistId: 'public-transcriptomics-specialist',
    titleEn: 'Public Transcriptomics Specialist',
    prompt:
      '在溃疡性结肠炎黏膜中，哪些基因表达变化能在多个 GEO 数据集中重复？请筛选数据集并设计 QC、差异表达和富集分析。',
    promptEn:
      'Which gene-expression changes in ulcerative colitis mucosa replicate across multiple GEO datasets? Select suitable datasets and design QC, differential-expression, and enrichment analyses.'
  },
  {
    specialistId: 'single-cell-spatial-atlas-specialist',
    titleEn: 'Single-cell & Spatial Atlas Specialist',
    prompt:
      '在肺纤维化组织中，哪些成纤维细胞亚群与疾病进展相关？请用公共单细胞或空间数据设计整合、注释、轨迹和验证方案。',
    promptEn:
      'Which fibroblast states in fibrotic lung tissue are associated with disease progression? Use public single-cell or spatial data to design integration, annotation, trajectory, and validation analyses.'
  },
  {
    specialistId: 'cancer-multiomics-public-data-specialist',
    titleEn: 'Cancer Multiomics Public Data Specialist',
    prompt:
      '肺腺癌中，EGFR 突变状态如何影响代谢基因依赖和预后？请整合 TCGA/GDC、cBioPortal 和 DepMap 设计分型与验证。',
    promptEn:
      'In lung adenocarcinoma, how does EGFR mutation status affect metabolic-gene dependency and prognosis? Integrate TCGA/GDC, cBioPortal, and DepMap to design subtype and validation analyses.'
  },
  {
    specialistId: 'human-genetics-mendelian-randomization-specialist',
    titleEn: 'Human Genetics & Mendelian Randomization Specialist',
    prompt:
      '维生素 D 水平是否因果影响多发性硬化风险？请设计孟德尔随机化研究，并核对工具变量、水平多效性、共定位和样本重叠。',
    promptEn:
      'Does vitamin D level causally affect multiple sclerosis risk? Design a Mendelian randomization study and assess instrument validity, horizontal pleiotropy, colocalization, and sample overlap.'
  },
  {
    specialistId: 'drug-target-pharmacology-data-specialist',
    titleEn: 'Drug Target & Pharmacology Data Specialist',
    prompt:
      '除 PCSK9 抑制剂外，LDLR 通路还有哪些靶点具有可成药性？请构建靶点—药物—疾病证据链，并比较选择性和临床阶段证据。',
    promptEn:
      'Beyond PCSK9 inhibitors, which LDLR-pathway targets are druggable? Build a target-drug-disease evidence chain and compare selectivity and clinical-stage evidence.'
  },
  {
    specialistId: 'medical-imaging-radiomics-specialist',
    titleEn: 'Medical Imaging & Radiomics Specialist',
    prompt:
      '治疗前 CT 影像组学能否预测非小细胞肺癌的病理缓解？请从 TCIA 或 IDC 筛选队列，并设计分割、建模和外部验证。',
    promptEn:
      'Can pretreatment CT radiomics predict pathological response in non-small-cell lung cancer? Select cohorts from TCIA or IDC and design segmentation, modeling, and external validation.'
  },
  {
    specialistId: 'computational-pathology-specialist',
    titleEn: 'Computational Pathology Specialist',
    prompt:
      '在 TCGA 乳腺癌全切片图像中，肿瘤浸润淋巴细胞的空间分布是否与生存相关？请设计质检、瓦片化、特征提取和生存分析。',
    promptEn:
      'In TCGA breast-cancer whole-slide images, is the spatial distribution of tumor-infiltrating lymphocytes associated with survival? Design QC, tiling, feature extraction, and survival analyses.'
  },
  {
    specialistId: 'protein-structure-function-specialist',
    titleEn: 'Protein Structure & Function Specialist',
    prompt:
      '这个错义突变是否会破坏蛋白结构或药物结合口袋？请整合 PDB、AlphaFold 和 UniProt 证据，并评估结构质量与对接可靠性。',
    promptEn:
      'Could this missense variant disrupt the protein structure or a drug-binding pocket? Integrate PDB, AlphaFold, and UniProt evidence and assess structure quality and docking reliability.'
  },
  {
    specialistId: 'microbiome-public-sequencing-specialist',
    titleEn: 'Microbiome & Public Sequencing Specialist',
    prompt:
      '炎症性肠病患者的肠道菌群组成是否与治疗应答相关？请从 SRA、ENA 或 MGnify 筛选数据，并设计 QC、分类、差异丰度和功能分析。',
    promptEn:
      'Is gut-microbiome composition associated with treatment response in inflammatory bowel disease? Select public sequencing data from SRA, ENA, or MGnify and design QC, taxonomic, differential-abundance, and functional analyses.'
  },
  {
    specialistId: 'epigenetics-gene-regulation-specialist',
    titleEn: 'Epigenetics & Gene Regulation Specialist',
    prompt:
      '这个增强子变异是否通过调控靶基因影响疾病风险？请用 ENCODE、GEO 和 GTEx 设计 ATAC/ChIP、甲基化和 enhancer-gene 连接分析。',
    promptEn:
      'Does this enhancer variant affect disease risk by regulating a target gene? Use ENCODE, GEO, and GTEx to design ATAC/ChIP, methylation, and enhancer-gene linkage analyses.'
  },
  {
    specialistId: 'global-burden-public-health-specialist',
    titleEn: 'Global Burden & Public Health Specialist',
    prompt:
      '1990—2023 年，某地区早发冠心病的疾病负担如何变化？请用 GBD 或 WHO 数据做年龄标准化、趋势分解和跨国比较。',
    promptEn:
      'How has the burden of premature coronary heart disease changed in a selected region from 1990 to 2023? Use GBD or WHO data for age standardization, trend decomposition, and cross-country comparison.'
  },
  {
    specialistId: 'clinical-data-interoperability-specialist',
    titleEn: 'Clinical Data Interoperability Specialist',
    prompt:
      '如何把医院 HIS 中的检验和用药数据映射到 OMOP CDM 并保持可追溯？请设计主键、术语映射、质控和溯源方案。',
    promptEn:
      'How can laboratory and medication data from a hospital HIS be mapped to OMOP CDM while remaining traceable? Design the keys, terminology mapping, quality checks, and provenance.'
  },
  {
    specialistId: 'target-trial-emulation-specialist',
    titleEn: 'Target Trial Emulation Specialist',
    prompt:
      '二甲双胍起始治疗是否降低 2 型糖尿病患者的痴呆风险？请把这个问题设计成目标试验模拟，并明确入排、宽限期、权重和敏感性分析。',
    promptEn:
      'Does initiating metformin reduce dementia risk in people with type 2 diabetes? Design a target trial emulation and specify eligibility, grace period, weighting, and sensitivity analyses.'
  },
  {
    specialistId: 'clinical-trial-design-regulatory-specialist',
    titleEn: 'Clinical Trial Design & Regulatory Specialist',
    prompt:
      '针对 KRAS G12C 抑制剂耐药后的二线治疗，如何设计一个监管可接受的随机试验？请定义 estimand、终点、样本量和期中分析。',
    promptEn:
      'How should a regulatory-acceptable randomized trial be designed for second-line treatment after KRAS G12C inhibitor resistance? Define the estimand, endpoints, sample size, and interim analysis.'
  },
  {
    specialistId: 'clinical-pharmacology-safety-specialist',
    titleEn: 'Clinical Pharmacology & Safety Specialist',
    prompt:
      'CYP2C19 慢代谢者使用氯吡格雷时，如何平衡缺血与出血风险？请核对 CPIC/PharmGKB、FAERS 和剂量证据。',
    promptEn:
      'How should ischemic and bleeding risks be balanced when a CYP2C19 poor metabolizer uses clopidogrel? Check CPIC/PharmGKB, FAERS, and dosing evidence.'
  },
  {
    specialistId: 'pharmacogenomics-precision-dosing-specialist',
    titleEn: 'Pharmacogenomics & Precision Dosing Specialist',
    prompt:
      'HLA-B*15:02 阳性患者使用卡马西平，如何把基因证据转化为可审计的剂量和监测建议？请综合 CPIC/PharmGKB、HLA 风险和 CYP 表型。',
    promptEn:
      'For an HLA-B*15:02-positive patient starting carbamazepine, how can genetic evidence become an auditable dosing and monitoring recommendation? Integrate CPIC/PharmGKB, HLA risk, and CYP phenotype.'
  },
  {
    specialistId: 'evidence-grading-guideline-specialist',
    titleEn: 'Evidence Grading & Guideline Specialist',
    prompt:
      '对于一项关于社区筛查的指南推荐，如何用 GRADE 判断证据确定性并形成推荐？请给出可复算的分级路径。',
    promptEn:
      'For a guideline recommendation on community screening, how should GRADE assess certainty and determine the recommendation? Provide a reproducible grading path.'
  },
  {
    specialistId: 'clinical-prediction-model-specialist',
    titleEn: 'Clinical Prediction Model Specialist',
    prompt:
      '如何构建并验证一个预测住院患者 30 天再入院风险的模型？请明确变量、样本量、校准、内部和外部验证及 TRIPOD 报告。',
    promptEn:
      'How should a model predicting 30-day readmission in hospitalized patients be developed and validated? Specify variables, sample size, calibration, internal and external validation, and TRIPOD reporting.'
  },
  {
    specialistId: 'imaging-ai-validation-specialist',
    titleEn: 'Imaging AI Validation Specialist',
    prompt:
      '一个肺结节 CT 深度学习模型在外部医院性能下降，最可能的原因是什么？请审计训练队列、分割、中心效应和批次效应，并设计外部验证。',
    promptEn:
      'Why might a CT deep-learning model for pulmonary nodules underperform at an external hospital? Audit the training cohort, segmentation, center effects, and batch effects, and design external validation.'
  },
  {
    specialistId: 'multiomics-integration-specialist',
    titleEn: 'Multiomics Integration Specialist',
    prompt:
      '在肝癌中，转录组、蛋白组和代谢组信号是否真正互补，还是主要被批次效应驱动？请设计批次校正、MOFA 和通路验证。',
    promptEn:
      'In liver cancer, are transcriptomic, proteomic, and metabolomic signals genuinely complementary or mainly driven by batch effects? Design batch correction, MOFA, and pathway validation.'
  },
  {
    specialistId: 'causal-inference-biostatistics-specialist',
    titleEn: 'Causal Inference & Biostatistics Specialist',
    prompt:
      '他汀使用与认知下降之间的观察性关联是否受适应证混杂影响？请制定 estimand、混杂控制、缺失数据、多重性和敏感性分析方案。',
    promptEn:
      'Is the observational association between statin use and cognitive decline driven by indication confounding? Specify the estimand, confounding control, missing-data handling, multiplicity, and sensitivity analyses.'
  },
  {
    specialistId: 'scientific-writing-reporting-specialist',
    titleEn: 'Scientific Writing & Reporting Specialist',
    prompt:
      '一项回顾性队列研究准备投稿，如何按 STROBE 组织结果、图表和摘要，并避免把关联写成因果？请给出报告清单和证据边界。',
    promptEn:
      'A retrospective cohort study is being prepared for submission. How should STROBE guide the results, figures, and abstract while preventing causal overstatement? Provide the reporting checklist and evidence boundaries.'
  },
  {
    specialistId: 'research-data-governance-specialist',
    titleEn: 'Research Data Governance Specialist',
    prompt:
      '一个多中心临床研究准备共享去标识数据，如何建立数据字典、访问控制、FAIR 元数据和可审计归档？请给出治理方案。',
    promptEn:
      'A multicenter clinical study plans to share de-identified data. How should it build the data dictionary, access controls, FAIR metadata, and auditable archiving? Propose the governance plan.'
  },
  {
    specialistId: 'protein-design-engineering-specialist',
    titleEn: 'Protein Design & Engineering Specialist',
    prompt:
      '我要为一个缺少天然配体的受体设计高亲和力结合蛋白。请给出靶点结构核验、表位选择、骨架与序列生成、计算筛选、可开发性过滤和实验验证的最小路线，并说明如何避免只凭对接分数下结论。',
    promptEn:
      'I need to design a high-affinity binder for a receptor that lacks a natural ligand. Propose the minimum path for target-structure validation, epitope selection, scaffold and sequence generation, computational screening, developability filters, and experimental validation, and explain how to avoid decisions based on docking scores alone.'
  },
  {
    specialistId: 'cryoem-structure-validator',
    titleEn: 'Cryo-EM Structure Validator',
    prompt:
      '一张 3.1 Å 冷冻电镜图和已构建模型准备归档。请按半图独立性、方向分布、局部分辨率、模型几何、配体密度和 B-factor 设计验证清单，并指出哪些问题必须在投稿前修正。',
    promptEn:
      'A 3.1 Å cryo-EM map and fitted model are being prepared for deposition. Build a validation checklist covering half-map independence, orientation distribution, local resolution, model geometry, ligand density, and B-factors, and identify which issues must be fixed before submission.'
  },
  {
    specialistId: 'spatial-multiomics-architect',
    titleEn: 'Spatial Multi-omics Architect',
    prompt:
      '我有同一组织的空间转录组、空间蛋白和 H&E。请设计整合分析：区域与邻域定义、细胞比例、配体-受体、空间变量基因和批间比较，并说明如何避免把技术伪影当作微环境信号。',
    promptEn:
      'I have spatial transcriptomics, spatial proteomics, and H&E from the same tissue. Design an integrated analysis covering region and neighborhood definition, cell composition, ligand-receptor signaling, spatially variable genes, and batch comparisons, and explain how to avoid mistaking technical artifacts for microenvironment signals.'
  },
  {
    specialistId: 'proteomics-ptm-specialist',
    titleEn: 'Proteomics & PTM Specialist',
    prompt:
      '一项磷酸化蛋白组实验包含不同批次和不同富集效率。请设计定量归一化、位点定位可信度、缺失机制、基序富集和激酶推断流程，并给出需要排除的结论。',
    promptEn:
      'A phosphoproteomics experiment spans multiple batches and enrichment efficiencies. Design the workflow for quantitative normalization, site-localization confidence, missingness mechanisms, motif enrichment, and kinase inference, and state which conclusions should be excluded.'
  },
  {
    specialistId: 'metabolomics-exposomics-specialist',
    titleEn: 'Metabolomics & Exposomics Specialist',
    prompt:
      '非靶向代谢组/暴露组数据准备做病例对照比较。请设计 QC、批次校正、缺失填补、注释等级、混杂控制和多重检验方案，并说明哪些代谢物鉴定只能算候选。',
    promptEn:
      'Untargeted metabolomics or exposomics data will be used for a case-control comparison. Design QC, batch correction, missing-value handling, annotation confidence levels, confounding control, and multiplicity control, and explain which metabolite identifications remain candidate-level only.'
  },
  {
    specialistId: 'immunogenomics-neoantigen-specialist',
    titleEn: 'Immunogenomics & Neoantigen Specialist',
    prompt:
      '一位患者的肿瘤 WES/RNA-seq 和 HLA 分型可用于新抗原筛选。请给出从体细胞变异、表达、肽段生成、HLA 结合/呈递到免疫原性排序的流程和验证边界。',
    promptEn:
      'Tumor WES/RNA-seq and HLA typing are available for neoantigen screening in one patient. Lay out the pipeline from somatic variants and expression through peptide generation, HLA binding and presentation, and immunogenicity ranking, including validation boundaries.'
  },
  {
    specialistId: 'gene-editing-synthetic-biology-specialist',
    titleEn: 'Gene Editing & Synthetic Biology Specialist',
    prompt:
      '我要在人多能干细胞中敲入一个报告基因。请比较 CRISPR 敲入、碱基编辑和先导编辑，设计 gRNA、HDR 模板、脱靶评估、克隆筛选和分阶段验证方案。',
    promptEn:
      'I want to knock in a reporter gene in human pluripotent stem cells. Compare CRISPR knock-in, base editing, and prime editing, and design the gRNA, HDR template, off-target assessment, clone screening, and staged validation plan.'
  },
  {
    specialistId: 'neuroimaging-connectomics-architect',
    titleEn: 'Neuroimaging & Connectomics Architect',
    prompt:
      '一项研究同时有结构 MRI、静息态 fMRI 和弥散 MRI。请设计预处理、配准、连接组构建、图论指标、运动与站点效应控制，以及可复现的统计方案。',
    promptEn:
      'A study has structural MRI, resting-state fMRI, and diffusion MRI. Design preprocessing, registration, connectome construction, graph metrics, motion and site-effect control, and a reproducible statistical plan.'
  },
  {
    specialistId: 'pharmacometrics-pkpd-designer',
    titleEn: 'Pharmacometrics PK/PD Designer',
    prompt:
      '一个候选药已完成早期单次和多次给药。请设计 NCA、群体 PK、暴露-反应和剂量模拟，说明协变量、不确定度、亚组达标和采样优化。',
    promptEn:
      'A candidate drug has completed early single- and multiple-dose studies. Design NCA, population PK, exposure-response, and dose simulation, covering covariates, uncertainty, subgroup target attainment, and sampling optimization.'
  },
  {
    specialistId: 'synthesis-route-optimizer',
    titleEn: 'Synthesis Route Optimizer',
    prompt:
      '目标分子有两条候选逆合成路线。请从关键键构建、收率、纯度、安全、成本和放大风险比较，并设计分阶段实验验证与停止标准。',
    promptEn:
      'A target molecule has two candidate retrosynthetic routes. Compare them on key bond construction, yield, purity, safety, cost, and scale-up risk, and design staged experiments with stop criteria.'
  }
]

const PREINSTALLED_EXPERTS: readonly ResearchStartExpert[] = [
  {
    id: 'auto-research-specialist',
    name: 'auto-research-specialist',
    description: '',
    enabled: true,
    kind: 'builtin'
  },
  {
    id: 'public-clinical-survey-specialist',
    name: 'public-clinical-survey-specialist',
    description: '',
    enabled: true,
    kind: 'builtin'
  },
  {
    id: 'evidence-synthesis-meta-analysis-specialist',
    name: 'evidence-synthesis-meta-analysis-specialist',
    description: '',
    enabled: true,
    kind: 'builtin'
  }
]

export const PREINSTALLED_RESEARCH_START_SPECIALIST_IDS: readonly string[] =
  PREINSTALLED_EXPERTS.map((expert) => expert.id)

export const researchStartRecommendationsFor = (
  experts: readonly ResearchStartExpert[]
): readonly ResearchStartRecommendation[] => {
  const runnable = new Map(
    experts
      .filter((expert) => expert.kind !== 'reviewer')
      .map((expert) => [expert.id, expert] as const)
  )
  // Every launch card is a Specialist, not an installed-package projection. The catalogue answer
  // only improves the display name; installed state is decided by the card at activation time.
  return EXPERT_START_TEMPLATES.map((template) => {
    const expert = runnable.get(template.specialistId)
    return {
      id: template.specialistId,
      specialistId: template.specialistId,
      title: somaSpecialistName(
        template.specialistId,
        expert?.displayName ?? expert?.name ?? template.titleEn
      ),
      titleEn: template.titleEn,
      prompt: template.prompt,
      promptEn: template.promptEn
    }
  })
}

const searchTerms = (value: string): string[] => {
  const normalized = value
    .normalize('NFKC')
    .toLocaleLowerCase('en-US')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
  const words = normalized.split(/\s+/u).filter((word) => word.length >= 2)
  const compact = normalized.replace(/\s+/gu, '')
  const chineseRuns = compact.match(/\p{Script=Han}{2,}/gu) ?? []
  const chineseTerms = chineseRuns.flatMap((run) => {
    const terms: string[] = []
    for (let size = 2; size <= Math.min(4, run.length); size += 1) {
      for (let index = 0; index <= run.length - size; index += 1) {
        terms.push(run.slice(index, index + size))
      }
    }
    return terms
  })
  return [...new Set([...words, ...chineseTerms])]
}

export const rankResearchStartRecommendations = (
  recommendations: readonly ResearchStartRecommendation[],
  experts: readonly ResearchStartExpert[],
  query: string
): readonly ResearchStartRecommendation[] => {
  const queryTerms = searchTerms(query)
  if (queryTerms.length === 0) return recommendations
  const expertsById = new Map(experts.map((expert) => [expert.id, expert] as const))
  const normalizedQuery = query.normalize('NFKC').toLocaleLowerCase('en-US').trim()
  return recommendations
    .map((recommendation, index) => {
      const expert = expertsById.get(recommendation.specialistId)
      const detail = somaSpecialistDetail(recommendation.specialistId)
      const capabilityText = [
        ...(expert?.ownedSkillIds ?? []),
        ...(expert?.selectedCapabilities?.skillIds ?? []),
        ...(expert?.selectedCapabilities?.connectorIds ?? [])
      ].join(' ')
      const primaryText = [
        recommendation.title,
        recommendation.titleEn,
        recommendation.prompt,
        recommendation.promptEn,
        expert?.displayName ?? '',
        expert?.description ?? '',
        ...detail.suitableFor,
        ...detail.examples
      ].join(' ')
      const searchable = searchTerms(`${primaryText} ${capabilityText}`)
      const matched = new Set(searchable)
      const score = queryTerms.reduce(
        (total, term) => total + (matched.has(term) ? Math.max(2, term.length) : 0),
        0
      )
      const phraseMatch =
        normalizedQuery.length >= 3 &&
        primaryText.normalize('NFKC').toLocaleLowerCase('en-US').includes(normalizedQuery)
          ? 20
          : 0
      return { recommendation, score: score + phraseMatch, index }
    })
    .filter((entry) => entry.score > 0)
    .sort((left, right) => right.score - left.score || left.index - right.index)
    .map((entry) => entry.recommendation)
}

export const relatedResearchStartSpecialists = (
  ranked: readonly ResearchStartRecommendation[],
  primarySpecialistId: string,
  limit = 2
): readonly ResearchStartRecommendation[] =>
  ranked
    .filter((recommendation) => recommendation.specialistId !== primarySpecialistId)
    .slice(0, Math.max(0, limit))

export const RESEARCH_START_RECOMMENDATIONS: readonly ResearchStartRecommendation[] =
  researchStartRecommendationsFor(PREINSTALLED_EXPERTS)
