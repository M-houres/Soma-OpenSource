// Curated, user-facing detail copy for bundled Specialists. The short summary in the catalog is
// the card subtitle; this table answers the two questions a detail page must answer: what kind of
// problem the Specialist is for, and what a user can actually ask it to do.
export type SomaSpecialistDetail = Readonly<{
  suitableFor: readonly string[]
  examples: readonly string[]
}>

const SOMA_SPECIALIST_DETAILS: Readonly<Record<string, SomaSpecialistDetail>> = {
  'auto-research-specialist': {
    suitableFor: [
      '需要从文献、数据获取、分析到写作端到端推进的课题',
      '尚不清楚该用哪些数据库或方法的研究问题'
    ],
    examples: [
      '帮我把“某基因与疾病预后”做成一个可发表的研究方案',
      '从公共数据出发，设计发现与验证路线并给出可追溯报告',
      '审阅我现有的分析结果，指出证据缺口和下一步实验'
    ]
  },
  'public-clinical-survey-specialist': {
    suitableFor: ['NHANES、CHARLS 等复杂抽样调查', '需要加权估计、亚组比较或队列构建的人群研究'],
    examples: [
      '用 NHANES 分析某暴露与代谢结局的关联，并处理抽样权重',
      '比较两个人群队列中某指标的十年趋势',
      '帮我判断这份调查数据能否支持现在的研究问题'
    ]
  },
  'cancer-registry-rwe-specialist': {
    suitableFor: [
      '肿瘤登记、真实世界队列与生存结局研究',
      '需要比较疗效、趋势或验证预测模型的肿瘤数据'
    ],
    examples: [
      '设计一个肿瘤登记数据的真实世界生存分析',
      '比较两种治疗在真实世界队列中的结局差异',
      '检查我的肿瘤预测模型是否存在时间偏倚'
    ]
  },
  'icu-ehr-public-data-specialist': {
    suitableFor: ['MIMIC、eICU 等授权 EHR 数据', '需要表型定义、时序特征或重症结局建模的问题'],
    examples: [
      '在 MIMIC 中定义脓毒症队列并分析液体复苏与结局',
      '构建 ICU 时序特征并评估死亡风险模型',
      '帮我检查 eICU 队列的表型定义和纳排标准'
    ]
  },
  'public-transcriptomics-specialist': {
    suitableFor: ['GEO、ArrayExpress 等公共表达数据', '差异表达、富集、共表达与可复现报告'],
    examples: [
      '从 GEO 找一个疾病数据集并完成差异表达与富集分析',
      '比较两个公共队列的转录组结果是否一致',
      '帮我判断这批公共表达数据能否回答我的问题'
    ]
  },
  'single-cell-spatial-atlas-specialist': {
    suitableFor: ['CELLxGENE、HCA 与空间组学公共数据', '细胞注释、整合、轨迹、通讯和空间域分析'],
    examples: [
      '用公开单细胞数据注释某组织的细胞类型',
      '比较两个单细胞数据集的整合结果和批次效应',
      '设计一个从公共图谱到空间验证的分析路线'
    ]
  },
  'cancer-multiomics-public-data-specialist': {
    suitableFor: [
      'TCGA/GDC、cBioPortal、DepMap 等肿瘤多组学数据',
      '分子分型、依赖性和预后证据分析'
    ],
    examples: [
      '整合 TCGA 表达与临床数据做分子分型和预后分析',
      '用 DepMap 评估某基因的肿瘤依赖性',
      '检查我的肿瘤多组学分析是否存在批次或选择偏倚'
    ]
  },
  'human-genetics-mendelian-randomization-specialist': {
    suitableFor: [
      'GWAS、FinnGen、gnomAD 等公共遗传数据',
      '孟德尔随机化、共定位、精细定位和多基因风险分析'
    ],
    examples: [
      '设计一个两样本孟德尔随机化并检查工具变量有效性',
      '用共定位判断某 GWAS 信号与表达性状是否共享因果变异',
      '帮我审计这份 MR 分析的多效性和弱工具偏倚'
    ]
  },
  'drug-target-pharmacology-data-specialist': {
    suitableFor: [
      'ChEMBL、Open Targets、PubChem 等药理资源',
      '构建靶点—药物—疾病证据链和可成药性评估'
    ],
    examples: [
      '为某靶点整理可成药性、竞品和安全性证据',
      '比较两个候选靶点的遗传与药理支持',
      '帮我判断这条药物重定位证据链是否成立'
    ]
  },
  'evidence-synthesis-meta-analysis-specialist': {
    suitableFor: ['PubMed、Europe PMC 等来源的系统检索与证据图谱', '纳排、偏倚评估和 Meta 合并'],
    examples: [
      '为这个问题做一次系统检索、去重和纳排流程',
      '把这几项研究做成 Meta 分析并检查异质性',
      '评估这篇系统评价的检索和偏倚风险'
    ]
  },
  'medical-imaging-radiomics-specialist': {
    suitableFor: ['IDC、TCIA 等公开影像数据', 'DICOM 质控、分割、影像组学特征和模型验证'],
    examples: [
      '从 TCIA 找一个影像队列并设计影像组学流程',
      '检查我的影像组学特征是否稳定可复现',
      '比较两个中心影像模型的校准和外部验证'
    ]
  },
  'computational-pathology-specialist': {
    suitableFor: ['TCGA/IDC 全切片病理数据', '组织检测、瓦片化、特征提取、空间分析与生存关联'],
    examples: [
      '设计一个全切片病理的瓦片化和特征提取流程',
      '检查我的病理模型是否存在切片或中心泄漏',
      '把病理特征与生存结局做可复核的关联分析'
    ]
  },
  'protein-structure-function-specialist': {
    suitableFor: ['PDB、AlphaFold、UniProt 与互作通路数据', '结构证据、口袋、对接和功能注释分析'],
    examples: [
      '为这个蛋白整理结构、口袋和变异证据',
      '判断某个突变是否可能影响蛋白功能',
      '比较实验结构与 AlphaFold 预测的结构差异'
    ]
  },
  'microbiome-public-sequencing-specialist': {
    suitableFor: [
      'SRA、ENA、MGnify 等公共测序数据',
      '扩增子/宏基因组 QC、分类、差异丰度和功能分析'
    ],
    examples: [
      '从公共数据设计一个微生物组差异丰度研究',
      '检查我的宏基因组分类和功能注释流程',
      '比较两个队列的微生物组结果是否可复现'
    ]
  },
  'epigenetics-gene-regulation-specialist': {
    suitableFor: [
      'ENCODE、GEO、GTEx 等表观与调控数据',
      'ATAC/ChIP、甲基化、增强子连接和调控网络分析'
    ],
    examples: [
      '分析这批 ATAC-seq 数据的差异可及性和转录因子足迹',
      '把增强子与靶基因做证据化连接',
      '检查我的甲基化分析是否存在批次和细胞组成混杂'
    ]
  },
  'global-burden-public-health-specialist': {
    suitableFor: [
      'GBD、WHO、World Bank 等公共卫生数据',
      '疾病负担、年龄标准化、趋势分解和跨国比较'
    ],
    examples: [
      '分析某疾病在不同地区的疾病负担趋势',
      '比较两个国家的年龄标准化率并解释差异',
      '检查这份 GBD 分析的年龄分组和不确定性'
    ]
  },
  'clinical-data-interoperability-specialist': {
    suitableFor: ['医院数据、EDC 与登记数据映射', 'OMOP CDM、CDISC、FHIR 和 REDCap 交付'],
    examples: [
      '把这批医院数据映射到 OMOP CDM 并做质量检查',
      '设计一个 REDCap 到分析数据集的 ETL',
      '检查我的 CDISC 数据集是否符合递交要求'
    ]
  },
  'target-trial-emulation-specialist': {
    suitableFor: ['真实世界数据因果问题', '新用户、活性对照、倾向评分、负向对照和敏感性分析'],
    examples: [
      '把这个真实世界问题形式化为目标试验',
      '设计一个活性对照的新用户队列分析',
      '检查我的 TTE 是否存在不朽时间偏倚'
    ]
  },
  'clinical-trial-design-regulatory-specialist': {
    suitableFor: ['PICO、终点、样本量、随机化、盲法和适应性设计', '注册披露、DSMB 和监管递交'],
    examples: [
      '帮我把这个临床问题写成可执行的试验方案',
      '评估这个适应性设计的样本量和操作风险',
      '检查这份试验方案是否符合注册和监管要求'
    ]
  },
  'clinical-pharmacology-safety-specialist': {
    suitableFor: ['药物相互作用、器官功能剂量和治疗药物监测', '不良事件信号与用药安全评估'],
    examples: [
      '评估这个患者的药物相互作用和剂量风险',
      '设计一个万古霉素 AUC 监测方案',
      '分析这批不良事件报告是否存在安全信号'
    ]
  },
  'pharmacogenomics-precision-dosing-specialist': {
    suitableFor: ['CPIC/PharmGKB 证据、HLA 风险和 CYP 表型', '基因导向用药建议与审计'],
    examples: [
      '根据这个基因型给出可追溯的用药建议',
      '检查这份药物基因组学报告的证据等级',
      '评估 HLA 风险与药物不良反应的关系'
    ]
  },
  'evidence-grading-guideline-specialist': {
    suitableFor: ['GRADE、RoB 2、ROBINS-I、QUADAS-2 和 living guideline', '证据分级与推荐形成'],
    examples: [
      '把这批研究做成 GRADE 证据表',
      '评估这份指南推荐是否与证据强度一致',
      '设计一个 living guideline 的更新流程'
    ]
  },
  'clinical-prediction-model-specialist': {
    suitableFor: ['预测模型开发、内部验证和外部验证', '校准、决策曲线和 TRIPOD 报告'],
    examples: [
      '帮我设计一个临床预测模型的开发与验证方案',
      '检查这个模型的校准和决策曲线',
      '评估这份预测模型研究是否存在过拟合'
    ]
  },
  'imaging-ai-validation-specialist': {
    suitableFor: ['影像队列、分割、影像组学和病理模型', '中心效应、批次效应与外部验证'],
    examples: [
      '审计这个影像 AI 模型的外部验证设计',
      '检查分割和影像组学流程是否存在泄漏',
      '比较两个中心的模型性能和校准'
    ]
  },
  'multiomics-integration-specialist': {
    suitableFor: ['转录组、蛋白组、代谢组和临床表型整合', '批次校正、相似网络、MOFA 与通路解释'],
    examples: [
      '把这几个组学层整合成可解释的模块',
      '检查多组学整合中的批次和缺失问题',
      '帮我判断整合结果是否有因果解释边界'
    ]
  },
  'causal-inference-biostatistics-specialist': {
    suitableFor: ['观察性研究和临床试验的统计方案', 'estimand、混杂、缺失数据、多重性和敏感性分析'],
    examples: [
      '为这个观察性研究写一份因果推断分析计划',
      '检查我的缺失数据处理和敏感性分析',
      '评估这个临床试验的 estimand 和多重性控制'
    ]
  },
  'scientific-writing-reporting-specialist': {
    suitableFor: ['CONSORT、STROBE、PRISMA、TRIPOD 等报告规范', '结果组织、图表、摘要和投稿材料'],
    examples: [
      '按 STROBE 规范整理这篇观察性研究的结果',
      '帮我把这些分析写成论文结果段',
      '检查这篇投稿材料的证据边界和报告缺口'
    ]
  },
  'research-data-governance-specialist': {
    suitableFor: ['数据字典、去标识、版本控制和工作流容器', 'FAIR 元数据、归档和可复现性审计'],
    examples: [
      '为这个项目设计数据字典和版本管理方案',
      '检查这批数据去标识是否充分',
      '把这份分析整理成可归档的 FAIR 数据包'
    ]
  },
  'protein-design-engineering-specialist': {
    suitableFor: ['蛋白骨架设计、序列恢复和界面优化', '需要区分计算打分与实验验证的蛋白工程问题'],
    examples: [
      '为这个结合位点设计一组蛋白候选并排序',
      '比较 ProteinMPNN 和 LigandMPNN 的设计结果',
      '帮我设计蛋白设计的表达与结合验证顺序'
    ]
  },
  'cryoem-structure-validator': {
    suitableFor: ['冷冻电镜重建与精修结果审计', '半图独立性、局部分辨率、模型几何和配体密度检查'],
    examples: [
      '检查这份冷冻电镜结构的半图和 FSC 是否可信',
      '评估模型几何和配体密度是否支持结论',
      '帮我整理冷冻电镜结构的归档验证清单'
    ]
  },
  'spatial-multiomics-architect': {
    suitableFor: ['空间转录组、空间蛋白与组织形态整合', '区域、邻域、细胞比例和微环境分析'],
    examples: [
      '设计一个空间转录组的区域和邻域分析',
      '检查空间坐标、配准和细胞分割是否可靠',
      '把空间多组学结果与组织学特征对齐'
    ]
  },
  'proteomics-ptm-specialist': {
    suitableFor: ['质谱蛋白组与修饰组数据', '定量、位点定位、缺失模式和通路解释'],
    examples: [
      '审计这批磷酸化蛋白质组的定量和定位概率',
      '比较两组蛋白组的缺失模式和差异',
      '把蛋白组结果做通路解释并标明边界'
    ]
  },
  'metabolomics-exposomics-specialist': {
    suitableFor: ['代谢组与暴露组特征数据', '注释等级、批次漂移、缺失机制和统计分析'],
    examples: [
      '检查这批代谢组特征的注释置信度',
      '处理代谢组的批次漂移和缺失值',
      '设计一个暴露组与代谢结局的关联分析'
    ]
  },
  'immunogenomics-neoantigen-specialist': {
    suitableFor: ['HLA、肿瘤变异、表达与 TCR/BCR 数据', '新抗原候选、免疫浸润和验证路径'],
    examples: [
      '为这批肿瘤样本生成新抗原候选并分级',
      '分析肿瘤免疫浸润与 TCR 组库',
      '检查新抗原预测的 HLA 和表达证据'
    ]
  },
  'gene-editing-synthetic-biology-specialist': {
    suitableFor: ['gRNA、碱基编辑、先导编辑和 HDR 设计', '脱靶、嵌合、构建体和分阶段验证'],
    examples: [
      '为这个基因设计一组 gRNA 并评估脱靶',
      '比较碱基编辑和先导编辑的适用性',
      '设计一个从体外到细胞的编辑验证计划'
    ]
  },
  'neuroimaging-connectomics-architect': {
    suitableFor: ['结构 MRI、功能 MRI、弥散 MRI 和电生理', '多模态连接组、头动和站点效应控制'],
    examples: [
      '设计一个静息态 fMRI 连接组分析',
      '检查这批神经影像数据的头动和配准质量',
      '比较两个站点的连接组结果是否可复现'
    ]
  },
  'pharmacometrics-pkpd-designer': {
    suitableFor: ['NCA、群体 PK/PD 和剂量模拟', '协变量、亚组达标和不确定度评估'],
    examples: [
      '为这个给药方案做 NCA 和剂量模拟',
      '设计一个群体 PK 模型并评估协变量',
      '检查这份 PK/PD 分析的不确定度和外推风险'
    ]
  },
  'synthesis-route-optimizer': {
    suitableFor: ['逆合成路线比较与关键键构建', '收率、纯度、安全和放大风险评估'],
    examples: [
      '为这个目标分子比较三条合成路线',
      '评估这条路线的安全和放大风险',
      '设计一个从毫克到克级的反应优化计划'
    ]
  }
}

const EMPTY_DETAIL: SomaSpecialistDetail = { suitableFor: [], examples: [] }

export const somaSpecialistDetail = (id: string | undefined): SomaSpecialistDetail =>
  (id ? SOMA_SPECIALIST_DETAILS[id] : undefined) ?? EMPTY_DETAIL
