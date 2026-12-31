import type { WorkflowTemplate } from './workflow-templates'

type WorkflowTemplateLanguage = 'en' | 'zh-Hans'

type CatalogEntry = Readonly<{
  name: { en: string; zh: string }
  description: { en: string; zh: string }
}>

type CatalogGroup = Readonly<{
  id: string
  domain: { en: string; zh: string }
  interpretation: { en: string; zh: string }
  interpretationDescription: { en: string; zh: string }
  entries: CatalogEntry[]
}>

const text = (en: string, zh: string): { en: string; zh: string } => ({ en, zh })

type GroupStages = Readonly<{
  scope: { en: string; zh: string }
  prepare: { en: string; zh: string }
  validate: { en: string; zh: string }
  report: { en: string; zh: string }
}>

const GROUP_STAGES: Record<string, GroupStages> = {
  'clinical-epidemiology': {
    scope: text('Define clinical question and cohort', '明确临床问题与队列'),
    prepare: text('Build and validate the study cohort', '构建并校验研究队列'),
    validate: text('Check bias, confounding, and sensitivity', '检查偏倚、混杂与敏感性'),
    report: text('Write a clinical evidence report', '撰写临床证据报告')
  },
  'real-world-evidence': {
    scope: text('Define target trial and data sources', '明确目标试验与数据来源'),
    prepare: text('Assemble the real-world cohort', '构建真实世界队列'),
    validate: text('Check confounding and causal robustness', '检查混杂与因果稳健性'),
    report: text('Produce decision-ready evidence', '生成可支持决策的证据报告')
  },
  'evidence-synthesis': {
    scope: text('Define the review question and protocol', '明确综述问题与方案'),
    prepare: text('Run reproducible evidence retrieval', '执行可复现的文献检索'),
    validate: text('Assess certainty, overlap, and heterogeneity', '评估确定性、重叠与异质性'),
    report: text('Produce a traceable evidence synthesis', '生成可追溯的证据综合')
  },
  'genomics-variants': {
    scope: text('Define samples, reference, and scope', '明确样本、参考基因组与范围'),
    prepare: text('QC samples and call candidate variants', '质控样本并检出候选变异'),
    validate: text('Validate variants and exclude artifacts', '验证变异并排除伪影'),
    report: text('Produce a genomic evidence report', '生成基因组证据报告')
  },
  'transcriptomics-single-cell': {
    scope: text('Define samples, contrasts, and resolution', '明确样本、比较与分析分辨率'),
    prepare: text('QC and quantify expression data', '质控并定量表达数据'),
    validate: text('Validate states, clusters, and stability', '验证状态、聚类与稳定性'),
    report: text('Produce an expression analysis report', '生成表达分析报告')
  },
  'multiomics-microbiome': {
    scope: text('Define layers, samples, and comparators', '明确组学层、样本与比较组'),
    prepare: text('Process layers and align samples', '处理各层组学并对齐样本'),
    validate: text('Check cross-layer robustness and confounding', '检查跨层稳健性与混杂'),
    report: text('Produce an integrated omics report', '生成多组学整合报告')
  },
  'protein-structure-design': {
    scope: text('Define target, sequence, and constraints', '明确靶点、序列与设计约束'),
    prepare: text('Prepare structural and sequence evidence', '准备结构与序列证据'),
    validate: text('Validate confidence, stability, and interfaces', '验证置信度、稳定性与界面'),
    report: text('Produce a structure and design report', '生成结构与设计报告')
  },
  'drug-discovery-chemistry': {
    scope: text('Define target, assay, and design criteria', '明确靶点、实验体系与设计标准'),
    prepare: text('Prepare ligands and screening data', '准备配体与筛选数据'),
    validate: text('Check binding, safety, and developability', '检查结合、安全性与可开发性'),
    report: text('Produce an optimization evidence package', '生成优化证据包')
  },
  'imaging-pathology': {
    scope: text('Define imaging cohort and acquisition', '明确影像队列与采集条件'),
    prepare: text('Preprocess images and perform QC', '完成影像预处理与质量检查'),
    validate: text('Validate model robustness and subgroups', '验证模型稳健性与亚组表现'),
    report: text('Produce an imaging evidence report', '生成影像证据报告')
  },
  'neuroscience-physiology': {
    scope: text('Define task, signals, and hypotheses', '明确任务、信号与假设'),
    prepare: text('Preprocess neural or physiological data', '预处理神经或生理数据'),
    validate: text('Check artifacts, inference, and stability', '检查伪影、推断与稳定性'),
    report: text('Produce a neural evidence report', '生成神经科学证据报告')
  },
  'immunology-infection': {
    scope: text('Define host-pathogen and immune context', '明确宿主、病原与免疫背景'),
    prepare: text('Prepare immune and pathogen data', '准备免疫与病原数据'),
    validate: text('Validate clonality, antigenicity, and bias', '验证克隆性、抗原性与偏倚'),
    report: text('Produce an immune evidence report', '生成免疫证据报告')
  },
  'public-health-burden': {
    scope: text('Define population, outcomes, and scenarios', '明确人群、结局与政策情景'),
    prepare: text('Prepare burden and exposure estimates', '准备疾病负担与暴露估计'),
    validate: text('Validate scenarios and uncertainty', '验证情景与不确定性'),
    report: text('Produce a public-health policy report', '生成公共卫生政策报告')
  },
  'experiment-lab': {
    scope: text('Define hypothesis, controls, and endpoints', '明确假设、对照与终点'),
    prepare: text('Prepare assay, materials, and schedule', '准备检测体系、材料和计划'),
    validate: text('Validate assay quality and reproducibility', '验证检测质量与可复现性'),
    report: text('Produce an executable experiment package', '生成可执行实验包')
  },
  'data-compute-reproducibility': {
    scope: text('Define data product and consumers', '明确数据产品与使用方'),
    prepare: text('Build the pipeline and profile the data', '构建流程并分析数据质量'),
    validate: text('Audit reproducibility, drift, and failures', '审计可复现性、漂移与失败'),
    report: text('Deliver a reproducible data package', '交付可复现数据包')
  },
  'scientific-writing-communication': {
    scope: text('Define manuscript, audience, and venue', '明确文稿、读者与发表场景'),
    prepare: text('Assemble evidence and reporting requirements', '整理证据与报告规范'),
    validate: text('Audit claims, reporting, and compliance', '审计论点、报告与合规性'),
    report: text('Produce the submission-ready package', '生成可投稿交付包')
  }
}

const CATALOG_GROUPS: CatalogGroup[] = [
  {
    id: 'clinical-epidemiology',
    domain: text('Clinical epidemiology', '临床流行病学'),
    interpretation: text('Interpret clinical effect and uncertainty', '解读临床效应与不确定性'),
    interpretationDescription: text(
      'Explain the effect size, uncertainty, clinical relevance, and limits of inference.',
      '解释效应量、不确定性、临床意义和推断边界。'
    ),
    entries: [
      {
        name: text('Prospective cohort analysis', '前瞻性队列分析'),
        description: text(
          'Design and analyze follow-up data with exposure, outcome, censoring, and confounder checks.',
          '分析随访数据中的暴露、结局、删失和混杂因素，并形成队列结论。'
        )
      },
      {
        name: text('Retrospective cohort analysis', '回顾性队列分析'),
        description: text(
          'Build a defensible historical cohort and estimate outcomes with sensitivity analyses.',
          '构建可辩护的历史队列，估计结局并进行敏感性分析。'
        )
      },
      {
        name: text('Case-control study analysis', '病例对照研究分析'),
        description: text(
          'Select cases and controls, assess exposure, and evaluate bias and matching.',
          '选择病例和对照，评估暴露、匹配和偏倚。'
        )
      },
      {
        name: text('Complex survey analysis', '复杂抽样调查分析'),
        description: text(
          'Apply survey weights, strata, and clusters to produce population-representative estimates.',
          '应用抽样权重、分层和群组信息，生成具有人群代表性的估计。'
        )
      },
      {
        name: text('Randomized trial protocol', '随机对照试验方案'),
        description: text(
          'Define eligibility, randomization, endpoints, statistical plan, monitoring, and ethics.',
          '定义入排标准、随机化、终点、统计计划、监查和伦理安排。'
        )
      },
      {
        name: text('Pragmatic trial analysis', '实用性试验分析'),
        description: text(
          'Evaluate an intervention under routine care conditions with implementation-aware analysis.',
          '在常规诊疗条件下评估干预，并纳入实施过程相关信息。'
        )
      },
      {
        name: text('Diagnostic accuracy study', '诊断准确性研究'),
        description: text(
          'Estimate sensitivity and specificity with reference-standard and spectrum-bias checks.',
          '估计敏感度和特异度，并检查参考标准与谱偏倚。'
        )
      },
      {
        name: text('Clinical prediction model', '临床预测模型'),
        description: text(
          'Develop and validate a prediction model with calibration, discrimination, and decision utility.',
          '开发并验证预测模型，检查校准度、区分度和临床决策价值。'
        )
      },
      {
        name: text('Systematic review and meta-analysis', '系统综述与 Meta 分析'),
        description: text(
          'Search, screen, appraise, and synthesize clinical studies with transparent heterogeneity analysis.',
          '完成检索、筛选、质量评价和证据合并，并透明分析异质性。'
        )
      },
      {
        name: text('Clinical guideline adaptation', '临床指南适配'),
        description: text(
          'Adapt recommendations to a local context while preserving evidence quality and applicability.',
          '把推荐意见适配到本地场景，同时保留证据质量与适用性边界。'
        )
      }
    ]
  },
  {
    id: 'real-world-evidence',
    domain: text('Real-world evidence', '真实世界证据'),
    interpretation: text('Interpret causal and policy relevance', '解读因果与政策意义'),
    interpretationDescription: text(
      'Translate real-world estimates into decision-relevant conclusions and limitations.',
      '把真实世界估计转化为可用于决策的结论和局限。'
    ),
    entries: [
      {
        name: text('EHR cohort study', '电子病历队列研究'),
        description: text(
          'Define phenotypes and outcomes in EHR data and account for missingness and care patterns.',
          '在电子病历中定义表型和结局，并处理缺失与就诊模式差异。'
        )
      },
      {
        name: text('Target trial emulation', '目标试验模拟'),
        description: text(
          'Specify the hypothetical trial and emulate eligibility, treatment, follow-up, and estimands.',
          '明确假设试验，并模拟入组、治疗、随访和分析目标。'
        )
      },
      {
        name: text('Propensity score analysis', '倾向评分分析'),
        description: text(
          'Estimate treatment effects with covariate balance, positivity, and sensitivity diagnostics.',
          '通过协变量平衡、正值性和敏感性诊断估计治疗效应。'
        )
      },
      {
        name: text('Instrumental variable analysis', '工具变量分析'),
        description: text(
          'Evaluate instrument validity, exclusion restrictions, and local treatment effects.',
          '评估工具变量有效性、排他性约束和局部治疗效应。'
        )
      },
      {
        name: text('Interrupted time series', '中断时间序列'),
        description: text(
          'Estimate level and trend changes around an intervention with seasonality and autocorrelation checks.',
          '估计干预前后的水平和趋势变化，并检查季节性和自相关。'
        )
      },
      {
        name: text('Difference-in-differences analysis', '双重差分分析'),
        description: text(
          'Compare policy or treatment changes with parallel-trend and event-study diagnostics.',
          '比较政策或治疗变化，并检查平行趋势和事件研究结果。'
        )
      },
      {
        name: text('Competing risks analysis', '竞争风险分析'),
        description: text(
          'Analyze outcomes that can be preempted by competing events and report interpretable risks.',
          '分析可能被竞争事件阻断的结局，并报告可解释的风险。'
        )
      },
      {
        name: text('Time-dependent confounding analysis', '时变混杂分析'),
        description: text(
          'Use longitudinal treatment models to address time-varying exposure and confounding.',
          '使用时变治疗模型处理纵向暴露和混杂。'
        )
      },
      {
        name: text('Pharmacovigilance signal analysis', '药物警戒信号分析'),
        description: text(
          'Mine spontaneous reports for disproportionality signals with sensitivity and reporting-bias review.',
          '分析自发报告中的不成比例信号，并检查敏感性和报告偏倚。'
        )
      },
      {
        name: text('External control arm analysis', '外部对照臂分析'),
        description: text(
          'Compare single-arm trial data with external controls using population adjustment and bias checks.',
          '使用人群校正和偏倚检查比较单臂试验与外部对照。'
        )
      }
    ]
  },
  {
    id: 'evidence-synthesis',
    domain: text('Evidence synthesis', '证据综合'),
    interpretation: text('Interpret strength and consistency', '解读证据强度与一致性'),
    interpretationDescription: text(
      'Assess certainty, disagreement, missing evidence, and decision implications.',
      '评估证据确定性、分歧、缺失证据和决策影响。'
    ),
    entries: [
      {
        name: text('Intervention systematic review', '干预系统综述'),
        description: text(
          'Answer an intervention question with a prespecified search, appraisal, and synthesis.',
          '用预先定义的检索、质量评价和综合方法回答干预问题。'
        )
      },
      {
        name: text('Scoping review', '范围综述'),
        description: text(
          'Map concepts, populations, methods, and evidence gaps without overclaiming effectiveness.',
          '梳理概念、人群、方法和证据空白，避免过度推断效果。'
        )
      },
      {
        name: text('Umbrella review', '伞形综述'),
        description: text(
          'Compare systematic reviews, resolve overlap, and assess credibility across review families.',
          '比较系统综述、处理重叠并评估不同综述家族的可信度。'
        )
      },
      {
        name: text('Rapid evidence review', '快速证据综述'),
        description: text(
          'Produce a time-bounded evidence answer with explicit shortcuts and uncertainty.',
          '在时间限制下形成证据答案，并明确简化步骤和不确定性。'
        )
      },
      {
        name: text('Network meta-analysis', '网状 Meta 分析'),
        description: text(
          'Compare multiple interventions while checking network geometry, consistency, and ranking stability.',
          '比较多种干预，并检查网络结构、一致性和排名稳定性。'
        )
      },
      {
        name: text('Living evidence review', '动态证据综述'),
        description: text(
          'Maintain a review through scheduled searches, versioning, and change detection.',
          '通过定期检索、版本管理和变化检测持续维护综述。'
        )
      },
      {
        name: text('Citation chaining review', '引文追踪综述'),
        description: text(
          'Expand a seed literature set through backward and forward citation chaining.',
          '从种子文献出发，通过前向和后向引文追踪扩展证据集。'
        )
      },
      {
        name: text('Reference verification audit', '参考文献核验审计'),
        description: text(
          'Verify identities, metadata, DOI links, and claim support for a reference list.',
          '核对参考文献身份、元数据、DOI 链接和论述支持关系。'
        )
      },
      {
        name: text('Evidence gap map', '证据差距图谱'),
        description: text(
          'Map interventions and outcomes to reveal saturated areas and unfilled evidence cells.',
          '按干预和结局映射证据，识别研究饱和区与空白区。'
        )
      },
      {
        name: text('Retraction and integrity audit', '撤稿与完整性审计'),
        description: text(
          'Check retractions, corrections, expressions of concern, and citation-chain integrity.',
          '检查撤稿、更正、关注声明和引文链完整性。'
        )
      }
    ]
  },
  {
    id: 'genomics-variants',
    domain: text('Genomics and variants', '基因组与变异'),
    interpretation: text('Interpret variant evidence and actionability', '解读变异证据与可行动性'),
    interpretationDescription: text(
      'Connect variant evidence to gene function, inheritance, and clinical or biological actionability.',
      '把变异证据连接到基因功能、遗传模式和临床或生物学可行动性。'
    ),
    entries: [
      {
        name: text('WGS germline analysis', 'WGS 胚系分析'),
        description: text(
          'Call, filter, annotate, and interpret germline variants from whole-genome sequencing.',
          '从全基因组测序中检出、过滤、注释并解读胚系变异。'
        )
      },
      {
        name: text('WES somatic analysis', 'WES 体细胞分析'),
        description: text(
          'Analyze tumor-normal pairs for somatic variants, mutational signatures, and driver evidence.',
          '分析肿瘤-正常配对中的体细胞变异、突变特征和驱动证据。'
        )
      },
      {
        name: text('Copy-number variant analysis', '拷贝数变异分析'),
        description: text(
          'Identify CNVs with coverage, segmentation, population, and inheritance evidence.',
          '结合覆盖度、分段、人群和遗传证据识别拷贝数变异。'
        )
      },
      {
        name: text('Structural variant analysis', '结构变异分析'),
        description: text(
          'Detect and resolve deletions, duplications, inversions, and translocations.',
          '检出并解析缺失、重复、倒位和易位。'
        )
      },
      {
        name: text('GWAS discovery and replication', 'GWAS 发现与重复验证'),
        description: text(
          'Run association analysis with population structure, quality control, and replication.',
          '在控制群体结构并完成质控后开展关联分析和重复验证。'
        )
      },
      {
        name: text('Fine-mapping causal variants', '因果变异精细定位'),
        description: text(
          'Prioritize likely causal variants using credible sets and functional annotation.',
          '利用可信集和功能注释优先筛选可能的因果变异。'
        )
      },
      {
        name: text('Polygenic risk score analysis', '多基因风险评分分析'),
        description: text(
          'Build, calibrate, and evaluate polygenic scores across ancestry and validation groups.',
          '在不同祖源和验证组中构建、校准和评估多基因评分。'
        )
      },
      {
        name: text('Mendelian randomization', '孟德尔随机化'),
        description: text(
          'Evaluate causal effects with instrument selection, pleiotropy, and sensitivity analyses.',
          '通过工具变量筛选、多效性检查和敏感性分析评估因果效应。'
        )
      },
      {
        name: text('Pharmacogenomics interpretation', '药物基因组学解读'),
        description: text(
          'Translate genotype and star-allele evidence into drug-response and dosing implications.',
          '把基因型、星号等位基因证据转化为药物反应和剂量提示。'
        )
      },
      {
        name: text('Mitochondrial variant analysis', '线粒体变异分析'),
        description: text(
          'Call heteroplasmic mitochondrial variants with coverage, haplogroup, and quality checks.',
          '结合覆盖度、单倍群和质量检查检出异质性线粒体变异。'
        )
      }
    ]
  },
  {
    id: 'transcriptomics-single-cell',
    domain: text('Transcriptomics and single-cell', '转录组与单细胞'),
    interpretation: text(
      'Interpret cell states and biological programs',
      '解读细胞状态与生物学程序'
    ),
    interpretationDescription: text(
      'Connect expression evidence to cell identity, state, regulatory programs, and biological mechanisms.',
      '把表达证据连接到细胞身份、状态、调控程序和生物机制。'
    ),
    entries: [
      {
        name: text('Bulk RNA-seq differential expression', 'Bulk RNA-seq 差异表达'),
        description: text(
          'Quantify expression, model contrasts, and interpret differential and functional results.',
          '完成表达定量、比较建模和差异及功能结果解读。'
        )
      },
      {
        name: text('RNA fusion detection', 'RNA 融合检测'),
        description: text(
          'Detect and validate fusion transcripts with read support and artifact filtering.',
          '结合读段支持和伪影过滤检测并验证融合转录本。'
        )
      },
      {
        name: text('Alternative splicing analysis', '可变剪接分析'),
        description: text(
          'Estimate isoform and splicing changes with event-level and transcript-level evidence.',
          '从事件和转录本层面估计异构体与剪接变化。'
        )
      },
      {
        name: text('Single-cell atlas construction', '单细胞图谱构建'),
        description: text(
          'Build a reproducible atlas with QC, integration, clustering, and annotation.',
          '通过质控、整合、聚类和注释构建可复现的单细胞图谱。'
        )
      },
      {
        name: text('Single-cell trajectory analysis', '单细胞轨迹分析'),
        description: text(
          'Infer transitions and pseudotime with stability and root-selection checks.',
          '推断细胞转换和伪时间，并检查稳定性和根节点选择。'
        )
      },
      {
        name: text('Spatial transcriptomics analysis', '空间转录组分析'),
        description: text(
          'Combine spatial coordinates and expression to identify domains, gradients, and interactions.',
          '结合空间坐标和表达识别区域、梯度和细胞相互作用。'
        )
      },
      {
        name: text('Single-cell multiome analysis', '单细胞多组学分析'),
        description: text(
          'Integrate chromatin accessibility and expression to infer regulatory programs.',
          '整合染色质可及性和表达，推断调控程序。'
        )
      },
      {
        name: text('Perturb-seq analysis', 'Perturb-seq 分析'),
        description: text(
          'Quantify perturbation effects, guides, and transcriptional responses with controls.',
          '结合对照量化扰动效应、guide 和转录响应。'
        )
      },
      {
        name: text('Bulk deconvolution', 'Bulk 去卷积'),
        description: text(
          'Estimate cell composition from bulk expression with reference and uncertainty checks.',
          '使用参考数据估计 bulk 表达的细胞组成并检查不确定性。'
        )
      },
      {
        name: text('Cross-study single-cell integration', '跨研究单细胞整合'),
        description: text(
          'Integrate studies while preserving biological variation and evaluating batch correction.',
          '整合不同研究，同时保留生物变异并评估批次校正。'
        )
      }
    ]
  },
  {
    id: 'multiomics-microbiome',
    domain: text('Multi-omics and microbiome', '多组学与微生物组'),
    interpretation: text('Interpret cross-layer biological evidence', '解读跨层生物学证据'),
    interpretationDescription: text(
      'Reconcile signals across molecules, taxa, pathways, and samples without overclaiming causality.',
      '协调分子、菌群、通路和样本层面的信号，避免过度推断因果。'
    ),
    entries: [
      {
        name: text('16S amplicon analysis', '16S 扩增子分析'),
        description: text(
          'Process amplicon data through denoising, taxonomy, diversity, and differential abundance.',
          '完成扩增子去噪、物种注释、多样性和差异丰度分析。'
        )
      },
      {
        name: text('Shotgun metagenomics', '宏基因组分析'),
        description: text(
          'Assemble and profile metagenomes for taxonomy, genes, pathways, and strain evidence.',
          '组装并分析宏基因组，获得物种、基因、通路和菌株证据。'
        )
      },
      {
        name: text('Metatranscriptomics', '宏转录组分析'),
        description: text(
          'Measure community gene expression and separate activity from genomic presence.',
          '测量群落基因表达，并区分转录活性与基因组存在。'
        )
      },
      {
        name: text('DIA proteomics', 'DIA 蛋白质组学'),
        description: text(
          'Process DIA data with library or library-free search, QC, and protein inference.',
          '完成 DIA 数据处理、质控和蛋白推断，支持谱库或无谱库流程。'
        )
      },
      {
        name: text('Phosphoproteomics', '磷酸化蛋白质组学'),
        description: text(
          'Normalize phosphosite data and infer kinase activity with motif and pathway evidence.',
          '标准化磷酸化位点数据，并结合 motif 和通路推断激酶活性。'
        )
      },
      {
        name: text('Untargeted metabolomics', '非靶向代谢组学'),
        description: text(
          'Process features, annotate metabolites, and interpret pathway-level changes.',
          '处理特征、注释代谢物并解读通路层面的变化。'
        )
      },
      {
        name: text('Lipidomics', '脂质组学'),
        description: text(
          'Analyze lipid classes and species with normalization, annotation, and pathway summaries.',
          '对脂质类别和分子种进行标准化、注释和通路汇总。'
        )
      },
      {
        name: text('Glycomics', '糖组学'),
        description: text(
          'Analyze glycan composition and structural features with batch and annotation controls.',
          '分析聚糖组成和结构特征，并控制批次与注释质量。'
        )
      },
      {
        name: text('Multi-omics integration', '多组学整合'),
        description: text(
          'Integrate omics layers with sample alignment, feature selection, and cross-layer validation.',
          '完成样本对齐、特征筛选和跨层验证，整合多个组学层。'
        )
      },
      {
        name: text('Microbiome-metabolome integration', '微生物组-代谢组整合'),
        description: text(
          'Connect microbial taxa, functions, and metabolites with compositional and confounding checks.',
          '连接菌群、功能和代谢物，并检查组成性数据与混杂。'
        )
      }
    ]
  },
  {
    id: 'protein-structure-design',
    domain: text('Protein structure and design', '蛋白结构与设计'),
    interpretation: text('Interpret structure-function evidence', '解读结构-功能证据'),
    interpretationDescription: text(
      'Connect structural confidence, interfaces, dynamics, and design intent to functional evidence.',
      '把结构可信度、界面、动力学和设计目标连接到功能证据。'
    ),
    entries: [
      {
        name: text('AlphaFold structure prediction', 'AlphaFold 结构预测'),
        description: text(
          'Prepare sequences, predict structures, inspect confidence, and assess biological plausibility.',
          '准备序列、预测结构、检查置信度并评估生物学合理性。'
        )
      },
      {
        name: text('Cryo-EM model validation', '冷冻电镜模型验证'),
        description: text(
          'Validate maps and models with local resolution, fit, geometry, and sequence evidence.',
          '结合局部分辨率、拟合、几何和序列证据验证密度图与模型。'
        )
      },
      {
        name: text('Interface and hotspot analysis', '界面与热点分析'),
        description: text(
          'Characterize binding interfaces, hotspots, conservation, and energetic contributions.',
          '分析结合界面、热点、保守性和能量贡献。'
        )
      },
      {
        name: text('Antibody design and humanization', '抗体设计与人源化'),
        description: text(
          'Design antibody variants with numbering, paratope checks, developability, and immunogenicity review.',
          '设计抗体变体，并检查编号、抗原结合位点、可开发性和免疫原性。'
        )
      },
      {
        name: text('Nanobody engineering', '纳米抗体工程'),
        description: text(
          'Engineer nanobody binders with structural, stability, and specificity evidence.',
          '结合结构、稳定性和特异性证据设计纳米抗体结合物。'
        )
      },
      {
        name: text('Peptide binder design', '肽结合物设计'),
        description: text(
          'Generate and rank peptide binders with docking, affinity, and developability checks.',
          '生成并排序肽结合物，并检查对接、亲和力和可开发性。'
        )
      },
      {
        name: text('Enzyme active-site redesign', '酶活性位点重设计'),
        description: text(
          'Redesign active-site residues with structural, catalytic, and stability constraints.',
          '在结构、催化和稳定性约束下重设计活性位点残基。'
        )
      },
      {
        name: text('Protein stability engineering', '蛋白稳定性工程'),
        description: text(
          'Prioritize stabilizing mutations with energy, structure, conservation, and experimental evidence.',
          '结合能量、结构、保守性和实验证据优先选择稳定化突变。'
        )
      },
      {
        name: text('Conformational ensemble analysis', '构象集合分析'),
        description: text(
          'Characterize alternative states and flexibility with simulation and structural validation.',
          '结合模拟和结构验证分析替代构象与柔性。'
        )
      },
      {
        name: text('Protein-ligand cofolding', '蛋白-配体共折叠'),
        description: text(
          'Predict protein-ligand complexes and assess pose confidence and interaction plausibility.',
          '预测蛋白-配体复合物，并评估构象置信度和相互作用合理性。'
        )
      }
    ]
  },
  {
    id: 'drug-discovery-chemistry',
    domain: text('Drug discovery and chemistry', '药物发现与化学'),
    interpretation: text(
      'Interpret potency, selectivity, and developability',
      '解读活性、选择性与可开发性'
    ),
    interpretationDescription: text(
      'Balance efficacy evidence against exposure, off-target risk, and optimization constraints.',
      '在疗效证据、暴露、脱靶风险和优化约束之间进行权衡。'
    ),
    entries: [
      {
        name: text('Target assessment and prioritization', '靶点评估与优先级'),
        description: text(
          'Assess genetic, functional, safety, and competitive evidence for candidate targets.',
          '评估候选靶点的遗传、功能、安全性和竞争证据。'
        )
      },
      {
        name: text('Virtual screening', '虚拟筛选'),
        description: text(
          'Screen compound libraries with pharmacophore, docking, and chemical diversity checks.',
          '结合药效团、对接和化学多样性检查筛选化合物库。'
        )
      },
      {
        name: text('Molecular docking study', '分子对接研究'),
        description: text(
          'Prepare receptors and ligands, dock candidates, and validate pose plausibility.',
          '准备受体和配体，完成候选对接并验证构象合理性。'
        )
      },
      {
        name: text('De novo ligand generation', '配体从头生成'),
        description: text(
          'Generate target-conditioned molecules and rank synthetic and interaction feasibility.',
          '针对靶点生成分子，并评估合成与相互作用可行性。'
        )
      },
      {
        name: text('ADMET profiling', 'ADMET 评估'),
        description: text(
          'Estimate absorption, distribution, metabolism, excretion, toxicity, and uncertainty.',
          '估计吸收、分布、代谢、排泄、毒性和不确定性。'
        )
      },
      {
        name: text('Molecular dynamics study', '分子动力学研究'),
        description: text(
          'Prepare and run molecular dynamics with convergence, stability, and interaction analysis.',
          '完成分子动力学准备与运行，并检查收敛、稳定性和相互作用。'
        )
      },
      {
        name: text('Free-energy perturbation study', '自由能微扰研究'),
        description: text(
          'Design relative binding free-energy calculations with perturbation maps and convergence checks.',
          '设计相对结合自由能计算，并检查扰动网络和收敛性。'
        )
      },
      {
        name: text('Lead optimization', '先导化合物优化'),
        description: text(
          'Integrate potency, selectivity, ADMET, synthesis, and structure-activity evidence.',
          '整合活性、选择性、ADMET、合成和构效关系证据。'
        )
      },
      {
        name: text('Polypharmacology analysis', '多靶点药理学分析'),
        description: text(
          'Profile multi-target activity and interpret desired and undesired off-target effects.',
          '分析多靶点活性，并解读有益和不良脱靶效应。'
        )
      },
      {
        name: text('Drug repurposing screen', '药物重定位筛选'),
        description: text(
          'Connect disease evidence, drug mechanisms, and safety data to repurposing candidates.',
          '连接疾病证据、药物机制和安全数据，筛选重定位候选。'
        )
      }
    ]
  },
  {
    id: 'imaging-pathology',
    domain: text('Medical imaging and pathology', '医学影像与病理'),
    interpretation: text(
      'Interpret imaging signals and model reliability',
      '解读影像信号与模型可靠性'
    ),
    interpretationDescription: text(
      'Relate imaging features to biology and verify model robustness across acquisition settings.',
      '把影像特征连接到生物学意义，并验证跨采集条件的模型稳健性。'
    ),
    entries: [
      {
        name: text('CT radiomics', 'CT 影像组学'),
        description: text(
          'Extract reproducible CT features and evaluate their association with clinical outcomes.',
          '提取可复现的 CT 特征并评估其与临床结局的关联。'
        )
      },
      {
        name: text('MRI segmentation', 'MRI 分割'),
        description: text(
          'Segment anatomical or lesion regions with preprocessing, QC, and accuracy evaluation.',
          '完成 MRI 预处理、分割、质控和准确性评估。'
        )
      },
      {
        name: text('PET radiomics', 'PET 影像组学'),
        description: text(
          'Analyze PET intensity and texture features with uptake, calibration, and volume controls.',
          '控制摄取、校准和体积因素后分析 PET 强度与纹理特征。'
        )
      },
      {
        name: text('Whole-slide tile quality control', '全切片瓦片质量控制'),
        description: text(
          'Detect artifacts, tissue regions, and staining variation before downstream analysis.',
          '在下游分析前识别伪影、组织区域和染色变异。'
        )
      },
      {
        name: text('Whole-slide classification', '全切片分类'),
        description: text(
          'Train and validate WSI classifiers with patient-level splits and attention review.',
          '按患者级划分训练并验证全切片分类模型，并检查注意力区域。'
        )
      },
      {
        name: text('Pathology spatial analysis', '病理空间分析'),
        description: text(
          'Quantify cell neighborhoods, tissue architecture, and spatial associations.',
          '量化细胞邻域、组织结构及空间关联。'
        )
      },
      {
        name: text('DICOM cohort curation', 'DICOM 队列整理'),
        description: text(
          'Curate DICOM series for consistent anatomy, timing, metadata, and quality inclusion.',
          '整理 DICOM 序列，使解剖范围、时相、元数据和质量纳入规则一致。'
        )
      },
      {
        name: text('Imaging AI external validation', '影像 AI 外部验证'),
        description: text(
          'Test imaging models on independent sites with calibration and subgroup performance.',
          '在独立中心测试影像模型，并检查校准度和亚组表现。'
        )
      },
      {
        name: text('Multimodal imaging analysis', '多模态影像分析'),
        description: text(
          'Integrate imaging modalities with clinical and molecular evidence while preserving provenance.',
          '整合多种影像与临床、分子证据，并保留来源追踪。'
        )
      },
      {
        name: text('Longitudinal imaging analysis', '纵向影像分析'),
        description: text(
          'Quantify lesion or anatomical change across time with registration and measurement reliability.',
          '通过配准和测量可靠性分析病灶或解剖结构的纵向变化。'
        )
      }
    ]
  },
  {
    id: 'neuroscience-physiology',
    domain: text('Neuroscience and physiology', '神经科学与生理学'),
    interpretation: text('Interpret neural and physiological mechanisms', '解读神经与生理机制'),
    interpretationDescription: text(
      'Connect measured signals to system-level function while checking preprocessing and inference limits.',
      '把测量信号连接到系统功能，并检查预处理和推断边界。'
    ),
    entries: [
      {
        name: text('fMRI preprocessing and activation', 'fMRI 预处理与激活分析'),
        description: text(
          'Preprocess functional MRI and model task activation with motion and confound controls.',
          '完成 fMRI 预处理并建模任务激活，控制运动和混杂。'
        )
      },
      {
        name: text('Functional connectivity analysis', '功能连接分析'),
        description: text(
          'Estimate brain networks with atlas, preprocessing, and null-model choices.',
          '结合图谱、预处理和零模型估计脑网络连接。'
        )
      },
      {
        name: text('EEG event-related potential', 'EEG 事件相关电位'),
        description: text(
          'Clean EEG, extract epochs, and analyze event-related components.',
          '清洗 EEG、提取分段并分析事件相关成分。'
        )
      },
      {
        name: text('MEG source localization', 'MEG 源定位'),
        description: text(
          'Localize neural sources with forward modelling, inverse methods, and uncertainty checks.',
          '通过正向建模、逆问题方法和不确定性检查定位神经源。'
        )
      },
      {
        name: text('Diffusion tractography', '弥散成像纤维追踪'),
        description: text(
          'Process diffusion MRI and reconstruct tractography with artifact and reliability checks.',
          '处理弥散 MRI 并重建纤维束，检查伪影和可靠性。'
        )
      },
      {
        name: text('Brain morphometry', '脑形态测量'),
        description: text(
          'Quantify cortical and subcortical structure with harmonization and quality control.',
          '完成皮层和皮层下结构测量，并进行数据协调与质控。'
        )
      },
      {
        name: text('Neuroimaging genetics', '神经影像遗传学'),
        description: text(
          'Connect genetic variation to imaging phenotypes with ancestry and multiple-testing controls.',
          '在祖源和多检验控制下连接遗传变异与影像表型。'
        )
      },
      {
        name: text('Calcium imaging analysis', '钙成像分析'),
        description: text(
          'Extract cell traces, detect events, and analyze population activity.',
          '提取细胞轨迹、检测事件并分析群体活动。'
        )
      },
      {
        name: text('Electrophysiology analysis', '电生理分析'),
        description: text(
          'Analyze spike, local-field, or patch-clamp signals with artifact and stability checks.',
          '分析尖峰、局部场或膜片钳信号，并检查伪影与稳定性。'
        )
      },
      {
        name: text('Connectome graph analysis', '连接组图分析'),
        description: text(
          'Construct brain graphs and compare topology, communities, and network robustness.',
          '构建脑网络图并比较拓扑、社区结构和网络稳健性。'
        )
      }
    ]
  },
  {
    id: 'immunology-infection',
    domain: text('Immunology and infection', '免疫学与感染'),
    interpretation: text(
      'Interpret immune response and pathogen evidence',
      '解读免疫应答与病原证据'
    ),
    interpretationDescription: text(
      'Connect immune, pathogen, and host-response signals to biologically meaningful states.',
      '把免疫、病原和宿主反应信号连接到有生物学意义的状态。'
    ),
    entries: [
      {
        name: text('Bulk immune deconvolution', 'Bulk 免疫去卷积'),
        description: text(
          'Estimate immune cell populations and explain reference and composition uncertainty.',
          '估计免疫细胞组成，并解释参考数据和组成不确定性。'
        )
      },
      {
        name: text('TCR and BCR repertoire analysis', 'TCR 与 BCR 免疫组库分析'),
        description: text(
          'Analyze clonotypes, diversity, convergence, and repertoire dynamics.',
          '分析克隆型、多样性、汇聚和免疫组库动态。'
        )
      },
      {
        name: text('Neoantigen prioritization', '新抗原优先级评估'),
        description: text(
          'Combine variants, expression, HLA typing, processing, and immunogenicity evidence.',
          '整合变异、表达、HLA 分型、加工和免疫原性证据。'
        )
      },
      {
        name: text('Epitope prediction', '表位预测'),
        description: text(
          'Predict and rank T-cell or B-cell epitopes with allele and conservation checks.',
          '预测并排序 T 细胞或 B 细胞表位，并检查等位基因和保守性。'
        )
      },
      {
        name: text('Single-cell immunology', '单细胞免疫学分析'),
        description: text(
          'Resolve immune cell states, clonality, and activation programs from single-cell data.',
          '从单细胞数据解析免疫细胞状态、克隆性和激活程序。'
        )
      },
      {
        name: text('Vaccine response analysis', '疫苗应答分析'),
        description: text(
          'Analyze humoral and cellular responses with baseline, timing, and subgroup controls.',
          '结合基线、时间点和亚组控制分析体液与细胞免疫应答。'
        )
      },
      {
        name: text('Host-pathogen transcriptomics', '宿主-病原转录组分析'),
        description: text(
          'Separate host and pathogen signals and relate them to infection state.',
          '区分宿主与病原信号，并关联到感染状态。'
        )
      },
      {
        name: text('Pathogen variant surveillance', '病原变异监测'),
        description: text(
          'Track lineage-defining variants, prevalence, and antigenic implications over time.',
          '追踪谱系定义变异、流行变化和抗原意义。'
        )
      },
      {
        name: text('Antimicrobial resistance analysis', '抗菌药耐药分析'),
        description: text(
          'Detect resistance determinants and connect genotype, phenotype, and transmission context.',
          '检测耐药决定因素，并连接基因型、表型和传播背景。'
        )
      },
      {
        name: text('Outbreak investigation', '暴发调查'),
        description: text(
          'Combine case timelines, genomic relatedness, exposure, and control measures.',
          '整合病例时间线、基因组关系、暴露和控制措施。'
        )
      }
    ]
  },
  {
    id: 'public-health-burden',
    domain: text('Public health and burden', '公共卫生与疾病负担'),
    interpretation: text(
      'Interpret population impact and policy options',
      '解读人群影响与政策选择'
    ),
    interpretationDescription: text(
      'Translate population estimates into health, equity, and policy implications.',
      '把人群估计转化为健康、公平和政策意义。'
    ),
    entries: [
      {
        name: text('Global burden of disease analysis', '全球疾病负担分析'),
        description: text(
          'Analyze disease burden by age, sex, location, and cause with uncertainty intervals.',
          '按年龄、性别、地区与病因分析疾病负担及不确定性区间。'
        )
      },
      {
        name: text('DALY decomposition', 'DALY 分解'),
        description: text(
          'Decompose disability-adjusted life years by population growth, aging, and risk.',
          '按人口增长、老龄化和风险因素分解伤残调整生命年。'
        )
      },
      {
        name: text('Burden forecasting', '疾病负担预测'),
        description: text(
          'Forecast future burden with scenario assumptions and validation against held-out periods.',
          '在情景假设下预测未来负担，并用留出时间段验证。'
        )
      },
      {
        name: text('Health inequality analysis', '健康不平等分析'),
        description: text(
          'Quantify socioeconomic or geographic inequality with concentration and decomposition methods.',
          '使用集中指数和分解方法量化社会经济或地区不平等。'
        )
      },
      {
        name: text('Economic burden analysis', '经济负担分析'),
        description: text(
          'Estimate direct, indirect, and opportunity costs with transparent price sources.',
          '基于透明的价格来源估计直接、间接和机会成本。'
        )
      },
      {
        name: text('Environmental exposure analysis', '环境暴露分析'),
        description: text(
          'Link environmental exposure and health outcomes with temporal and spatial controls.',
          '在时间和空间控制下连接环境暴露与健康结局。'
        )
      },
      {
        name: text('Screening program evaluation', '筛查项目评估'),
        description: text(
          'Evaluate uptake, yield, harms, stage shift, and long-term outcomes.',
          '评估参与率、检出率、危害、分期迁移和长期结局。'
        )
      },
      {
        name: text('Vaccine impact assessment', '疫苗影响评估'),
        description: text(
          'Estimate direct and indirect vaccine effects with coverage and surveillance data.',
          '结合覆盖率和监测数据估计疫苗直接与间接效果。'
        )
      },
      {
        name: text('Global nutrition analysis', '全球营养分析'),
        description: text(
          'Analyze diet, deficiency, and food-system indicators across populations.',
          '分析不同人群的膳食、营养缺乏和食物系统指标。'
        )
      },
      {
        name: text('Policy scenario analysis', '政策情景分析'),
        description: text(
          'Compare policy scenarios with explicitly stated assumptions and sensitivity ranges.',
          '在明确假设和敏感性范围下比较政策情景。'
        )
      }
    ]
  },
  {
    id: 'experiment-lab',
    domain: text('Experiment and laboratory', '实验与实验室'),
    interpretation: text(
      'Interpret experimental effect and assay quality',
      '解读实验效应与检测质量'
    ),
    interpretationDescription: text(
      'Separate biological effects from assay artifacts and identify the next decisive experiment.',
      '区分生物学效应与检测伪影，并识别下一个关键实验。'
    ),
    entries: [
      {
        name: text('Randomization and allocation', '随机化与分配'),
        description: text(
          'Generate allocation schedules with blocking, stratification, and concealment.',
          '通过区组、分层和分配隐藏生成随机化方案。'
        )
      },
      {
        name: text('Power and sample-size planning', '功效与样本量规划'),
        description: text(
          'Estimate sample size from effect, variance, dropout, and analysis assumptions.',
          '根据效应、变异、脱落和分析假设估计样本量。'
        )
      },
      {
        name: text('Laboratory protocol optimization', '实验方案优化'),
        description: text(
          'Identify critical parameters, failure points, controls, and acceptance criteria.',
          '识别关键参数、失败点、对照和验收标准。'
        )
      },
      {
        name: text('Assay validation', '检测方法验证'),
        description: text(
          'Assess accuracy, precision, range, interference, and robustness.',
          '评估准确性、精密度、测量范围、干扰和稳健性。'
        )
      },
      {
        name: text('CRISPR screen analysis', 'CRISPR 筛选分析'),
        description: text(
          'Analyze guide abundance, quality, effect size, and essential-gene controls.',
          '分析 guide 丰度、质量、效应量和必需基因对照。'
        )
      },
      {
        name: text('Flow cytometry gating', '流式细胞术门控'),
        description: text(
          'Design and validate gates with compensation, controls, and population stability.',
          '通过补偿、对照和群体稳定性设计并验证门控。'
        )
      },
      {
        name: text('Cell culture quality control', '细胞培养质量控制'),
        description: text(
          'Track identity, contamination, passage, viability, and assay readiness.',
          '追踪细胞身份、污染、传代、活力和实验可用性。'
        )
      },
      {
        name: text('Animal experiment design', '动物实验设计'),
        description: text(
          'Plan randomization, blinding, controls, humane endpoints, and analysis.',
          '规划随机化、盲法、对照、人道终点和分析。'
        )
      },
      {
        name: text('High-content screening', '高内涵筛选'),
        description: text(
          'Design plates and analyze imaging features with batch and plate controls.',
          '设计孔板，并在批次和板间控制下分析成像特征。'
        )
      },
      {
        name: text('Organoid profiling', '类器官分析'),
        description: text(
          'Analyze organoid morphology, growth, omics, and treatment response with lineage controls.',
          '结合谱系控制分析类器官形态、生长、组学和治疗反应。'
        )
      }
    ]
  },
  {
    id: 'data-compute-reproducibility',
    domain: text('Data engineering and reproducibility', '数据工程与可复现'),
    interpretation: text(
      'Interpret pipeline reliability and data risk',
      '解读流程可靠性与数据风险'
    ),
    interpretationDescription: text(
      'Connect failures, data assumptions, and environment differences to reproducible conclusions.',
      '把失败、数据假设和环境差异连接到可复现结论。'
    ),
    entries: [
      {
        name: text('Reproducible analysis pipeline', '可复现分析流程'),
        description: text(
          'Capture inputs, parameters, environments, outputs, and validation checks.',
          '记录输入、参数、环境、输出和验证检查。'
        )
      },
      {
        name: text('Research data cleaning', '科研数据清洗'),
        description: text(
          'Profile and clean data with documented rules and reversibility.',
          '在规则有文档且可回溯的前提下检查和清洗数据。'
        )
      },
      {
        name: text('Cross-database harmonization', '跨数据库标准化'),
        description: text(
          'Harmonize identifiers, units, definitions, and missingness across sources.',
          '统一下不同来源的标识、单位、定义和缺失编码。'
        )
      },
      {
        name: text('EHR FHIR extraction', 'EHR FHIR 提取'),
        description: text(
          'Extract and validate FHIR resources while preserving timing and source lineage.',
          '提取并验证 FHIR 资源，同时保留时序和来源谱系。'
        )
      },
      {
        name: text('Privacy-preserving de-identification', '隐私保护去标识化'),
        description: text(
          'Detect and transform direct and indirect identifiers with residual-risk checks.',
          '检测并转换直接和间接标识符，并检查残余风险。'
        )
      },
      {
        name: text('Provenance audit', '来源与谱系审计'),
        description: text(
          'Reconstruct input, transformation, and output relationships from evidence.',
          '依据证据重建输入、转换和输出之间的关系。'
        )
      },
      {
        name: text('Workflow portability assessment', '工作流可移植性评估'),
        description: text(
          'Check operating systems, dependencies, paths, hardware, and runtime assumptions.',
          '检查操作系统、依赖、路径、硬件和运行时假设。'
        )
      },
      {
        name: text('Batch job optimization', '批处理任务优化'),
        description: text(
          'Profile runtime, memory, failures, and resource utilization for batch workloads.',
          '分析批处理任务的运行时间、内存、失败和资源利用。'
        )
      },
      {
        name: text('Notebook reproducibility check', 'Notebook 可复现检查'),
        description: text(
          'Re-run notebooks from clean state and detect hidden state or ordering assumptions.',
          '从干净状态重新运行 Notebook，并检测隐藏状态或执行顺序假设。'
        )
      },
      {
        name: text('Data quality monitoring', '数据质量监测'),
        description: text(
          'Define validity, completeness, and drift checks for ongoing data flows.',
          '为持续数据流定义有效性、完整性和漂移检查。'
        )
      }
    ]
  },
  {
    id: 'scientific-writing-communication',
    domain: text('Scientific writing and communication', '科研写作与传播'),
    interpretation: text(
      'Interpret audience, claims, and evidence fit',
      '解读读者、论点与证据匹配'
    ),
    interpretationDescription: text(
      'Check whether claims fit the intended audience, venue, and available evidence.',
      '检查论点是否符合目标读者、发表场景和现有证据。'
    ),
    entries: [
      {
        name: text('Original research manuscript', '原创研究论文'),
        description: text(
          'Build a manuscript from the research question, evidence, figures, and reporting requirements.',
          '从研究问题、证据、图表和报告规范构建完整论文。'
        )
      },
      {
        name: text('Structured abstract', '结构化摘要'),
        description: text(
          'Compress background, methods, results, and conclusions without overstating findings.',
          '在不夸大发现的前提下压缩背景、方法、结果和结论。'
        )
      },
      {
        name: text('Journal cover letter', '期刊投稿信'),
        description: text(
          'Explain the problem, advance, evidence, fit, and declarations for a target journal.',
          '说明研究问题、创新、证据、期刊契合度和必要声明。'
        )
      },
      {
        name: text('Response to reviewers', '审稿意见回复'),
        description: text(
          'Address reviewer comments with evidence, manuscript changes, and clear disposition.',
          '用证据、稿件修改和明确处理结果逐条回应审稿意见。'
        )
      },
      {
        name: text('Multi-panel figure assembly', '多面板科研图组装'),
        description: text(
          'Organize panels, labels, scales, and captions into a coherent evidence sequence.',
          '组织面板、标签、刻度和图注，形成连贯的证据序列。'
        )
      },
      {
        name: text('Publication table design', '论文表格设计'),
        description: text(
          'Design tables for comparison, clarity, and complete reporting of uncertainty.',
          '围绕比较、清晰度和不确定性完整性设计论文表格。'
        )
      },
      {
        name: text('PRISMA reporting package', 'PRISMA 报告包'),
        description: text(
          'Prepare systematic review flow, checklist, and reporting evidence.',
          '准备系统综述流程图、检查表和报告证据。'
        )
      },
      {
        name: text('STROBE reporting package', 'STROBE 报告包'),
        description: text(
          'Prepare observational study reporting against the STROBE checklist.',
          '依据 STROBE 检查表准备观察性研究报告。'
        )
      },
      {
        name: text('TRIPOD reporting package', 'TRIPOD 报告包'),
        description: text(
          'Prepare prediction-model reporting, calibration, validation, and availability details.',
          '准备预测模型的报告、校准、验证和可用性信息。'
        )
      },
      {
        name: text('Research poster', '科研海报'),
        description: text(
          'Turn a study into a readable poster with a clear question, evidence path, and takeaway.',
          '把研究转化为问题、证据路径和结论清晰可读的海报。'
        )
      }
    ]
  }
]

const localized = (
  value: { en: string; zh: string },
  language: WorkflowTemplateLanguage
): string => (language === 'zh-Hans' ? value.zh : value.en)

export const createCatalogWorkflowTemplates = (
  language: WorkflowTemplateLanguage
): WorkflowTemplate[] =>
  CATALOG_GROUPS.flatMap((group) =>
    group.entries.map((entry, index) => {
      const id = `catalog-${group.id}-${index + 1}`
      const stages = GROUP_STAGES[group.id]!
      return {
        id,
        name: localized(entry.name, language),
        domain: localized(group.domain, language),
        description: localized(entry.description, language),
        nodes: [
          {
            id: 'scope',
            title: localized(stages.scope, language),
            description:
              language === 'zh-Hans'
                ? '明确研究问题、目标人群或对象、数据来源、约束和交付要求。'
                : 'Define the question, target population or objects, sources, constraints, and deliverable.',
            category: 'input',
            x: 280,
            y: 36
          },
          {
            id: 'prepare',
            title: localized(stages.prepare, language),
            description: localized(entry.description, language),
            category: 'prep',
            x: 280,
            y: 164
          },
          {
            id: 'analysis',
            title: localized(entry.name, language),
            description:
              language === 'zh-Hans'
                ? '执行该工作流的核心方法，记录参数、工具版本、中间结果和关键假设。'
                : 'Run the core method and record parameters, tool versions, intermediate results, and assumptions.',
            category: 'analysis',
            x: 280,
            y: 292
          },
          {
            id: 'interpret',
            title: localized(group.interpretation, language),
            description: localized(group.interpretationDescription, language),
            category: 'analysis',
            x: 52,
            y: 420
          },
          {
            id: 'validate',
            title: localized(stages.validate, language),
            description:
              language === 'zh-Hans'
                ? '完成敏感性、稳健性、边界情况和替代解释检查。'
                : 'Check sensitivity, robustness, edge cases, and alternative explanations.',
            category: 'validation',
            x: 508,
            y: 420
          },
          {
            id: 'report',
            title: localized(stages.report, language),
            description:
              language === 'zh-Hans'
                ? '交付方法、结果、图、限制、来源和可复现资产。'
                : 'Deliver methods, results, figures, limitations, provenance, and reproducible assets.',
            category: 'output',
            x: 280,
            y: 548
          }
        ],
        edges: [
          ['scope', 'prepare'],
          ['prepare', 'analysis'],
          ['analysis', 'interpret'],
          ['analysis', 'validate'],
          ['interpret', 'report'],
          ['validate', 'report']
        ]
      }
    })
  )

export const CATALOG_TEMPLATE_COUNT = CATALOG_GROUPS.reduce(
  (total, group) => total + group.entries.length,
  0
)
