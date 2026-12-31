// Single source of truth for the Soma skill taxonomy.
//
// Canonical skills are grouped into 37 task-oriented groups under 5 top-level
// boards. The historical 79-group assignment remains available below as the
// routing substrate; FINAL_GROUP_BY_LEGACY collapses it onto the published
// taxonomy so every surface reads one stable set of ids and names.

export const CATEGORIES = [
  { id: 'sequencing-omics', name: '测序与组学' },
  { id: 'clinical-translational', name: '临床与转化' },
  { id: 'structure-drug-design', name: '结构、药物与设计' },
  { id: 'evidence-communication', name: '证据与传播' },
  { id: 'special-general', name: '专题与通用' }
]

const LEGACY_GROUPS = [
  // 通用与方法
  {
    id: 'compute-environment',
    name: '科研计算环境',
    category: 'methods',
    description: '搭建、配置和维护可复现的科研计算环境与远程算力入口。'
  },
  {
    id: 'reproducibility-quality',
    name: '可复现与质控',
    category: 'methods',
    description: '用复现检查、结果漂移审计和负对照校准守住研究结论的可审计性。'
  },
  {
    id: 'data-tables',
    name: '数据清洗与表格',
    category: 'methods',
    description: '处理科研表格、大数组、文档解析与外部系统的数据清洗和交换。'
  },
  {
    id: 'omics-files',
    name: '组学文件与坐标',
    category: 'methods',
    description: '统一组学文件格式、基因组坐标、区间运算和跨库标识检索。'
  },
  {
    id: 'cloud-workflows',
    name: '云平台与工作流',
    category: 'methods',
    description: '在云平台和流程引擎上组织、提交、复用与审计组学分析。'
  },
  {
    id: 'data-governance',
    name: '数据治理与互操作',
    category: 'methods',
    description: '管理研究数据版本、隐私脱敏、实验记录与跨系统互操作。'
  },
  {
    id: 'machine-learning',
    name: '机器学习',
    category: 'methods',
    description: '训练、评估、解释和部署面向生物医学数据的机器学习模型。'
  },
  {
    id: 'biomedical-foundation-models',
    name: '生物基础模型',
    category: 'methods',
    description: '使用基因组、蛋白和微生物基础模型完成表征、预测与生成任务。'
  },
  {
    id: 'statistical-inference',
    name: '统计推断',
    category: 'methods',
    description: '选择统计方法、控制多重比较并完成功效、缺失值和不确定性分析。'
  },
  {
    id: 'visualization-reporting',
    name: '可视化与报告',
    category: 'methods',
    description: '制作符合出版规范的图表、热图、基因组轨迹和可复现报告。'
  },
  {
    id: 'experimental-automation',
    name: '实验设计与自动化',
    category: 'methods',
    description: '设计实验、验证方法并连接移液机器人、协议和实验室硬件。'
  },
  {
    id: 'flow-cytometry',
    name: '流式与质谱成像',
    category: 'methods',
    description: '处理流式、CyTOF 与成像质谱的补偿、门控、聚类和空间表型分析。'
  },

  // 测序与基因组
  {
    id: 'sequencing-qc',
    name: '测序质控',
    category: 'genomics',
    description: '从原始读段到比对结果完成质控、修剪、污染检测和长读长处理。'
  },
  {
    id: 'genome-assembly',
    name: '基因组组装',
    category: 'genomics',
    description: '完成短读长、长读长和混合组装、抛光、脚手架与组装质量评估。'
  },
  {
    id: 'genome-annotation',
    name: '基因组注释',
    category: 'genomics',
    description: '预测基因模型并整合功能、原核、真核和跨物种投影注释。'
  },
  {
    id: 'repeat-noncoding',
    name: '重复与非编码',
    category: 'genomics',
    description: '注释重复序列、转座元件和非编码 RNA，并分析其表达与同源性。'
  },
  {
    id: 'germline-variants',
    name: '胚系变异',
    category: 'genomics',
    description: '检测胚系小变异、结构变异、线粒体变异和家系联合变异。'
  },
  {
    id: 'variant-annotation-filtering',
    name: '变异注释与过滤',
    category: 'genomics',
    description: '规范化、过滤、注释和基准评估 VCF，并整理共识序列。'
  },
  {
    id: 'population-gwas',
    name: '群体结构与关联',
    category: 'genomics',
    description: '分析群体结构、亲缘关系、等位基因频率和 GWAS 关联信号。'
  },
  {
    id: 'imputation-phasing',
    name: '插补与单倍型',
    category: 'genomics',
    description: '完成基因型插补、质量评估、单倍型定相和连锁不平衡处理。'
  },
  {
    id: 'selection-diversity',
    name: '选择与多样性',
    category: 'genomics',
    description: '扫描自然选择、稀有变异负荷、遗传力和群体多样性信号。'
  },
  {
    id: 'genetic-causal',
    name: '遗传因果推断',
    category: 'genomics',
    description: '用孟德尔随机化、共定位、精细定位和 TWAS 推断遗传因果。'
  },
  {
    id: 'comparative-genomics',
    name: '比较基因组',
    category: 'genomics',
    description: '比较基因组结构、共线性、泛基因组、基因家族和水平转移。'
  },
  {
    id: 'phylogenetics',
    name: '系统发育与进化',
    category: 'genomics',
    description: '构建和评估系统发育树，估计分歧时间、溯祖关系与进化历史。'
  },
  {
    id: 'methylation',
    name: '甲基化',
    category: 'genomics',
    description: '处理亚硫酸氢盐、芯片和 Nanopore 甲基化数据并解释表观年龄。'
  },
  {
    id: 'chromatin-regulation',
    name: '染色质与调控',
    category: 'genomics',
    description: '分析 ATAC、ChIP、CUT&RUN、增强子和转录因子足迹等调控信号。'
  },
  {
    id: 'three-d-genome',
    name: '三维基因组',
    category: 'genomics',
    description: '处理 Hi-C、HiChIP 和 PLAC-seq，识别区室、TAD 与染色质环。'
  },

  // 转录与单细胞
  {
    id: 'transcript-quantification',
    name: '转录组定量',
    category: 'transcription',
    description: '完成 RNA-seq 定量、计数汇总、批次校正和表达矩阵标准化。'
  },
  {
    id: 'differential-expression',
    name: '差异表达与富集',
    category: 'transcription',
    description: '比较表达差异并完成基因集、通路、节律和转录因子活性分析。'
  },
  {
    id: 'splicing-isoforms',
    name: '剪接与异构体',
    category: 'transcription',
    description: '定量剪接事件、组装转录本并解释异构体转换、融合和异常剪接。'
  },
  {
    id: 'translatome',
    name: '翻译组学',
    category: 'transcription',
    description: '分析 Ribo-seq、翻译起始、开放阅读框、核糖体停滞和翻译效率。'
  },
  {
    id: 'rna-modification',
    name: 'RNA修饰',
    category: 'transcription',
    description: '分析 m6A、CLIP、RNA 编辑、RNA 结构和小 RNA 调控。'
  },
  {
    id: 'single-cell-qc',
    name: '单细胞质控预处理',
    category: 'transcription',
    description: '完成单细胞质控、双细胞识别、归一化、降维聚类和格式读写。'
  },
  {
    id: 'single-cell-integration',
    name: '单细胞整合与注释',
    category: 'transcription',
    description: '整合批次与队列，完成参考映射、细胞注释和公共图谱利用。'
  },
  {
    id: 'single-cell-state-trajectory',
    name: '单细胞状态与轨迹',
    category: 'transcription',
    description: '推断细胞状态、轨迹与伪时间，分析 RNA 速率、克隆谱系和细胞通讯。'
  },
  {
    id: 'single-cell-perturbation-variation',
    name: '单细胞扰动与变异',
    category: 'transcription',
    description: '解析单细胞扰动响应、差异丰度、拷贝数、剪接和遗传变异。'
  },
  {
    id: 'spatial-transcriptomics',
    name: '空间转录组',
    category: 'transcription',
    description: '完成空间转录组预处理、分箱、解卷积、空间域和邻域分析。'
  },
  {
    id: 'spatial-multiomics',
    name: '空间多组学',
    category: 'transcription',
    description: '整合空间蛋白、代谢、表观和分子邻域数据，构建多模态空间图谱。'
  },
  {
    id: 'multiomics-integration',
    name: '多组学整合',
    category: 'transcription',
    description: '对齐、融合和解释转录、蛋白、代谢等多层组学数据。'
  },
  {
    id: 'regulatory-networks',
    name: '基因调控网络',
    category: 'transcription',
    description: '推断调控子、共表达网络、时序网络和网络拓扑结构。'
  },
  {
    id: 'pathway-signaling',
    name: '通路与网络建模',
    category: 'transcription',
    description: '构建代谢网络、信号通路和系统级模型，解释功能与扰动。'
  },

  // 结构与分子
  {
    id: 'peptide-spectra',
    name: '肽段与谱图',
    category: 'molecules',
    description: '处理质谱谱图、肽段鉴定、蛋白推断、谱图库和定量证据。'
  },
  {
    id: 'protein-quantification',
    name: '蛋白定量与修饰',
    category: 'molecules',
    description: '完成蛋白组定量、差异分析、翻译后修饰和公共数据复用。'
  },
  {
    id: 'metabolomics-preprocessing',
    name: '代谢组采集预处理',
    category: 'molecules',
    description: '设计质谱采集方案并完成峰提取、归一化、批次校正和质控。'
  },
  {
    id: 'metabolite-annotation',
    name: '代谢物注释与通路',
    category: 'molecules',
    description: '鉴定代谢物、评估注释置信度并映射到代谢通路和公共数据库。'
  },
  {
    id: 'metabolomics-statistics',
    name: '代谢组统计与示踪',
    category: 'molecules',
    description: '完成代谢组差异统计、生物标志物筛选和同位素示踪分析。'
  },
  {
    id: 'structure-prediction',
    name: '结构预测',
    category: 'molecules',
    description: '预测蛋白、复合物和蛋白-RNA 结构并评估预测置信度。'
  },
  {
    id: 'structure-validation',
    name: '结构比对与验证',
    category: 'molecules',
    description: '比对、验证、检索和可视化实验或预测得到的分子结构。'
  },
  {
    id: 'protein-design',
    name: '蛋白设计与工程',
    category: 'molecules',
    description: '设计蛋白序列、结合界面和突变体，并优化稳定性与可溶性。'
  },
  {
    id: 'molecular-similarity',
    name: '分子描述与相似性',
    category: 'molecules',
    description: '计算分子描述符、指纹、骨架和三维构象相似性。'
  },
  {
    id: 'chemical-databases',
    name: '化学数据库与检索',
    category: 'molecules',
    description: '检索化合物身份、商业可获得性并完成结构标准化与反应枚举。'
  },
  {
    id: 'target-screening',
    name: '靶点与虚拟筛选',
    category: 'molecules',
    description: '对接、筛选和验证靶点结合姿势，整合靶点证据与先导发现。'
  },
  {
    id: 'optimization-admet',
    name: '成药性与药物优化',
    category: 'molecules',
    description: '评估 ADMET、毒理和可成药性，并优化降解剂、抗菌肽和再利用候选。'
  },
  {
    id: 'gene-editing',
    name: '基因编辑设计',
    category: 'molecules',
    description: '设计 sgRNA、碱基编辑、先导编辑和 HDR 模板并评估脱靶。'
  },
  {
    id: 'synthetic-biology',
    name: '合成生物学与筛选',
    category: 'molecules',
    description: '完成 DNA 组装、代谢工程、CRISPR 筛选和无细胞合成优化。'
  },

  // 微生物与免疫
  {
    id: 'metagenomics',
    name: '宏基因组',
    category: 'microbes',
    description: '完成宏基因组分类、组装、MAG 重建、功能谱和耐药基因分析。'
  },
  {
    id: 'microbiome-amplicon',
    name: '微生物组与扩增子',
    category: 'microbes',
    description: '处理 16S/ITS 扩增子、群落多样性、菌株追踪和宿主互作。'
  },
  {
    id: 'immunoinformatics-antigen',
    name: '免疫信息学与抗原',
    category: 'microbes',
    description: '预测 MHC 结合、表位、免疫原性和疫苗覆盖，并分型 HLA。'
  },
  {
    id: 'immune-repertoire',
    name: '免疫组库分析',
    category: 'microbes',
    description: '分析 TCR/BCR 克隆、谱系、多样性和抗原特异性。'
  },
  {
    id: 'tumor-immunology',
    name: '肿瘤免疫与新抗原',
    category: 'microbes',
    description: '评估免疫浸润、免疫评分、检查点关联和肿瘤抗原。'
  },
  {
    id: 'pathogen-epidemiology',
    name: '病原与流行病',
    category: 'microbes',
    description: '完成病原分型、传播推断、系统动力学和耐药监测。'
  },

  // 临床与人群
  {
    id: 'tumor-driver',
    name: '肿瘤驱动与变异',
    category: 'clinical',
    description: '识别肿瘤驱动事件、体细胞变异、MSI、TMB、HRD 和突变特征。'
  },
  {
    id: 'tumor-clonality',
    name: '肿瘤克隆与异质性',
    category: 'clinical',
    description: '分析克隆结构、亚克隆拷贝数、瘤内异质性和肿瘤演化。'
  },
  {
    id: 'tumor-multiomics',
    name: '肿瘤多组学',
    category: 'clinical',
    description: '整合肿瘤队列、依赖图谱、RNA-DNA 与病毒整合等多层证据。'
  },
  {
    id: 'clinical-statistics',
    name: '临床统计与预测',
    category: 'clinical',
    description: '完成临床统计、生存与预测建模、校准验证和决策分析。'
  },
  {
    id: 'pharmacology-pkpd',
    name: '药物基因组与药代',
    category: 'clinical',
    description: '解释药物基因组、剂量调整、PK/PD 和药物相互作用机制。'
  },
  {
    id: 'pharmacovigilance',
    name: '药物警戒与安全',
    category: 'clinical',
    description: '监测不良反应信号、超敏风险、肝损伤和用药安全问题。'
  },
  {
    id: 'real-world-evidence',
    name: '真实世界证据',
    category: 'clinical',
    description: '构建 RWE 队列、目标试验模拟、倾向评分和临床数据标准。'
  },
  {
    id: 'clinical-trials',
    name: '临床试验设计',
    category: 'clinical',
    description: '设计适应性试验、样本量、随机盲法、期中分析和监管递交。'
  },
  {
    id: 'clinical-genomics',
    name: '临床基因组',
    category: 'clinical',
    description: '完成罕见病诊断、ACMG 分级、家系分析和临床变异解读。'
  },
  {
    id: 'precision-medicine',
    name: '精准医学',
    category: 'clinical',
    description: '评估生物标志物、患者分层、分子匹配和治疗决策支持。'
  },
  {
    id: 'liquid-biopsy',
    name: '液体活检',
    category: 'clinical',
    description: '处理 cfDNA、ctDNA、MRD、片段组学和细胞外囊泡分析。'
  },
  {
    id: 'forensic-genomics',
    name: '法医基因组',
    category: 'clinical',
    description: '完成身份、亲缘、混合样本、Y 染色体和线粒体法医分析。'
  },

  // 影像与病理
  {
    id: 'medical-imaging',
    name: '医学影像',
    category: 'imaging',
    description: '整理 DICOM、NIfTI、BIDS 影像并完成配准、匿名化和数据管理。'
  },
  {
    id: 'imaging-ai',
    name: '影像智能与验证',
    category: 'imaging',
    description: '训练、验证和审计影像分割、组学特征与多模态智能模型。'
  },
  {
    id: 'computational-pathology',
    name: '计算病理',
    category: 'imaging',
    description: '分析全切片、显微图像、细胞分割、染色归一化和空间病理。'
  },

  // 证据与传播
  {
    id: 'literature-evidence',
    name: '文献检索与证据',
    category: 'evidence',
    description: '构建检索策略、知识图谱和证据档案，并管理文献与撤稿监测。'
  },
  {
    id: 'systematic-review',
    name: '系统综述',
    category: 'evidence',
    description: '完成系统综述、Meta 分析、偏倚评估和 GRADE 证据分级。'
  },
  {
    id: 'academic-writing',
    name: '学术写作与投稿',
    category: 'evidence',
    description: '组织论文叙事、写作、引用、评审回应和投稿传播材料。'
  }
]

export const GROUPS = [
  // 测序与组学
  {
    id: 'genomics',
    name: '基因组学',
    category: 'sequencing-omics',
    description: '完成基因组组装、注释、变异检测、基因型与变异注释过滤。',
    keywords: ['基因组', '变异检测', '组装', '序列比对', 'VCF', 'BAM', '基因注释', '结构变异']
  },
  {
    id: 'population-genetics',
    name: '群体遗传学',
    category: 'sequencing-omics',
    description: '分析群体结构、关联信号、单倍型、选择、多样性、遗传力与因果推断。',
    keywords: [
      '群体遗传',
      'GWAS',
      '孟德尔随机化',
      '单倍型',
      '选择信号',
      '群体结构',
      '基因型',
      '因果推断'
    ]
  },
  {
    id: 'epigenomics',
    name: '表观基因组学',
    category: 'sequencing-omics',
    description: '分析 DNA 甲基化、染色质调控、三维基因组和表观遗传时钟。',
    keywords: ['甲基化', '染色质', 'ATAC', 'ChIP', 'Hi-C', '表观遗传', '增强子', '组蛋白']
  },
  {
    id: 'transcriptomics',
    name: '转录组学',
    category: 'sequencing-omics',
    description: '完成转录组定量、差异表达、剪接、翻译组与 RNA 修饰分析。',
    keywords: ['转录组', 'RNA-seq', '差异表达', '可变剪接', '表达定量', '翻译组', 'm6A', '融合基因']
  },
  {
    id: 'single-cell-virtual-cell',
    name: '单细胞与虚拟细胞',
    category: 'sequencing-omics',
    description: '完成单细胞质控、整合注释、状态轨迹、扰动与虚拟细胞建模。',
    keywords: [
      '单细胞',
      'scRNA',
      '细胞类型',
      '细胞轨迹',
      '批次整合',
      '扰动分析',
      '虚拟细胞',
      '细胞通讯'
    ]
  },
  {
    id: 'spatial-omics',
    name: '空间组学',
    category: 'sequencing-omics',
    description: '处理空间转录组、空间多组学、解卷积、空间域与邻域分析。',
    keywords: [
      '空间转录组',
      '空间组学',
      '解卷积',
      '空间域',
      '邻域分析',
      'Visium',
      'Xenium',
      '空间表型'
    ]
  },
  {
    id: 'proteomics',
    name: '蛋白质组学',
    category: 'sequencing-omics',
    description: '处理质谱谱图、肽段鉴定、蛋白定量、翻译后修饰和公共蛋白数据。',
    keywords: ['蛋白质组', '质谱', '肽段', '蛋白定量', '蛋白修饰', 'DIA', 'TMT', '蛋白鉴定']
  },
  {
    id: 'metabolomics',
    name: '代谢组学',
    category: 'sequencing-omics',
    description: '完成代谢组采集预处理、代谢物注释、通路映射、统计与同位素示踪。',
    keywords: ['代谢组', '代谢物', '代谢通路', '同位素', '脂质组', 'NMR', '质谱代谢', '代谢物注释']
  },
  {
    id: 'metagenomics-microbiome',
    name: '宏基因组与微生物组',
    category: 'sequencing-omics',
    description: '分析宏基因组、16S/ITS 扩增子、微生物组功能和病原流行病学。',
    keywords: ['宏基因组', '微生物组', '16S', '扩增子', '菌群', '菌株', '病原', '耐药基因']
  },
  {
    id: 'multi-omics-integration',
    name: '多组学整合',
    category: 'sequencing-omics',
    description: '对齐、融合和解释转录、蛋白、代谢与肿瘤多组学数据。',
    keywords: ['多组学', '组学整合', '数据融合', 'MOFA', 'DIABLO', '多模态', '联合分析', '相似网络']
  },
  {
    id: 'network-systems-biology',
    name: '网络与系统生物学',
    category: 'sequencing-omics',
    description: '推断基因调控网络、代谢网络、信号通路和系统级扰动响应。',
    keywords: [
      '调控网络',
      '通路分析',
      '网络分析',
      'WGCNA',
      '系统生物学',
      '信号通路',
      '代谢网络',
      '图分析'
    ]
  },
  {
    id: 'sequencing-qc',
    name: '测序质控',
    category: 'sequencing-omics',
    description: '从原始读段到比对结果完成质控、修剪、污染检测和长读长处理。',
    keywords: [
      '测序质控',
      'FastQC',
      '读段修剪',
      '比对质控',
      '污染检测',
      '覆盖度',
      '长读长',
      'BAM质控'
    ]
  },
  {
    id: 'comparative-genomics-evolution',
    name: '比较基因组与进化',
    category: 'sequencing-omics',
    description: '完成系统发育、泛基因组、共线性、基因家族、分歧与溯祖分析。',
    keywords: [
      '比较基因组',
      '进化分析',
      '系统发育',
      '泛基因组',
      '共线性',
      '基因家族',
      '溯祖',
      '物种分歧'
    ]
  },

  // 临床与转化
  {
    id: 'clinical-genomics',
    name: '临床基因组学',
    category: 'clinical-translational',
    description: '把胚系与体细胞变异解释为临床可用的诊断、风险与用药依据。',
    keywords: ['临床基因组', 'ACMG', '变异解读', '家系分析', '罕见病', 'HPO', '遗传咨询', '致病性']
  },
  {
    id: 'cancer-genomics',
    name: '肿瘤基因组学',
    category: 'clinical-translational',
    description: '分析肿瘤驱动事件、克隆演化、拷贝数、融合与新抗原负荷。',
    keywords: [
      '肿瘤基因组',
      '驱动基因',
      '克隆演化',
      '拷贝数',
      '基因融合',
      '突变负荷',
      'HRD',
      '新抗原'
    ]
  },
  {
    id: 'liquid-biopsy',
    name: '液体活检',
    category: 'clinical-translational',
    description: '处理 cfDNA/ctDNA、甲基化片段、MRD 与早期筛查信号。',
    keywords: [
      '液体活检',
      'ctDNA',
      'cfDNA',
      'MRD',
      '甲基化片段',
      '早期筛查',
      '血浆检测',
      '复发监测'
    ]
  },
  {
    id: 'immunomics',
    name: '免疫组学',
    category: 'clinical-translational',
    description: '分析免疫受体库、抗原呈递、肿瘤免疫微环境与免疫治疗标志物。',
    keywords: ['免疫组学', 'TCR', 'BCR', '抗原呈递', 'HLA', '免疫微环境', '新抗原', '免疫治疗']
  },
  {
    id: 'pharmacogenomics',
    name: '药物基因组学',
    category: 'clinical-translational',
    description: '解释药物反应、剂量、转运体、代谢酶与不良反应的遗传基础。',
    keywords: ['药物基因组', 'PGx', 'CPIC', '药物反应', '用药剂量', '代谢酶', '不良反应', 'HLA分型']
  },
  {
    id: 'precision-medicine',
    name: '精准医学',
    category: 'clinical-translational',
    description: '整合多模态患者证据，形成分层、预后与个体化治疗建议。',
    keywords: [
      '精准医学',
      '患者分层',
      '生物标志物',
      '预后评估',
      '治疗匹配',
      '临床决策',
      '个体化治疗',
      '分子分型'
    ]
  },
  {
    id: 'ai-medical-imaging',
    name: '医学影像与智能',
    category: 'clinical-translational',
    description: '处理 DICOM/BIDS 影像数据，训练、验证和审计分割、配准、放射组学与多模态模型。',
    keywords: [
      '医学影像',
      'DICOM',
      '影像分割',
      '影像配准',
      '放射组学',
      'BIDS',
      '影像匿名化',
      '影像模型'
    ]
  },
  {
    id: 'computational-pathology',
    name: '计算病理',
    category: 'clinical-translational',
    description: '分析全切片、显微图像、细胞分割、染色归一化和空间病理。',
    keywords: [
      '计算病理',
      '全切片',
      'WSI',
      '细胞分割',
      '染色归一化',
      '空间病理',
      '数字病理',
      '显微图像'
    ]
  },
  {
    id: 'clinical-trials',
    name: '临床试验设计',
    category: 'clinical-translational',
    description: '设计试验方案、终点、样本量、随机化、监查与监管递交材料。',
    keywords: [
      '临床试验',
      '试验方案',
      '研究终点',
      '样本量',
      '随机化',
      '期中分析',
      '监查',
      '监管递交'
    ]
  },
  {
    id: 'real-world-evidence-clinical-statistics',
    name: '真实世界证据与临床统计',
    category: 'clinical-translational',
    description: '完成真实世界数据、因果推断、生存分析、预测模型与临床统计报告。',
    keywords: [
      '真实世界',
      'RWE',
      '因果推断',
      '生存分析',
      '预测模型',
      '临床统计',
      'OMOP',
      '倾向评分'
    ]
  },

  // 结构、药物与设计
  {
    id: 'structural-biology',
    name: '结构生物学',
    category: 'structure-drug-design',
    description: '预测、比对、验证和设计蛋白、复合物及分子结构。',
    keywords: [
      '结构生物学',
      '蛋白结构',
      '蛋白折叠',
      '分子对接',
      '蛋白复合物',
      'AlphaFold',
      '分子动力学',
      '结构验证'
    ]
  },
  {
    id: 'ai-drug-discovery',
    name: 'AI 药物发现',
    category: 'structure-drug-design',
    description: '完成分子表征、化学检索、虚拟筛选、成药性优化与先导发现。',
    keywords: ['药物发现', '虚拟筛选', '分子对接', 'ADMET', 'QSAR', '成药性', '化合物', '先导优化']
  },
  {
    id: 'biological-foundation-models',
    name: '生物基础模型',
    category: 'structure-drug-design',
    description: '使用基因组、蛋白、单细胞与空间基础模型完成表征、预测和生成。',
    keywords: [
      '基础模型',
      '基因组语言模型',
      '蛋白语言模型',
      '单细胞模型',
      '表征学习',
      'ESM',
      '进化模型',
      '生成模型'
    ]
  },
  {
    id: 'synthetic-biology-gene-editing',
    name: '合成生物学与基因编辑',
    category: 'structure-drug-design',
    description: '设计基因编辑、载体、克隆、菌株与合成生物线路。',
    keywords: [
      '合成生物学',
      'CRISPR',
      '基因编辑',
      'gRNA',
      '载体设计',
      '分子克隆',
      '菌株工程',
      '线路设计'
    ]
  },

  // 证据与传播
  {
    id: 'literature-evidence-synthesis',
    name: '文献与证据综合',
    category: 'evidence-communication',
    description: '检索、精读、去重、系统综述、Meta 分析与证据分级。',
    keywords: [
      '文献综述',
      '系统综述',
      'Meta分析',
      '文献检索',
      '证据分级',
      '论文精读',
      '文献去重',
      'PRISMA'
    ]
  },
  {
    id: 'academic-writing-publishing',
    name: '学术写作与投稿',
    category: 'evidence-communication',
    description: '组织论文叙事、写作、引用、图表、评审回应和投稿传播材料。',
    keywords: [
      '学术写作',
      '论文写作',
      '投稿',
      '审稿意见',
      '回复信',
      '文献引用',
      '论文图表',
      '英文润色'
    ]
  },
  {
    id: 'academic-fraud-review',
    name: '学术打假',
    category: 'evidence-communication',
    description:
      '筛查论文数据造假、图片复用与拼接、统计异常、论文工厂、引用造假和隐藏提示，产出可复核的学术诚信风险报告。',
    keywords: [
      '学术打假',
      '学术不端',
      '数据造假',
      '图片复用',
      '图片拼接',
      '论文工厂',
      '撤稿',
      '引用造假',
      '统计异常',
      '隐藏提示'
    ]
  },

  // 专题与通用
  {
    id: 'forensic-genomics',
    name: '法医基因组学',
    category: 'special-general',
    description: '完成身份、亲缘、混合样本、祖先与法医遗传标记分析。',
    keywords: [
      '法医基因组',
      '亲缘鉴定',
      '身份鉴定',
      'STR',
      '混合样本',
      '祖先推断',
      'mtDNA',
      '法医遗传'
    ]
  },
  {
    id: 'aging-longevity',
    name: '衰老与长寿',
    category: 'special-general',
    description: '分析细胞衰老、SASP、甲基化与蛋白衰老时钟及抗衰干预。',
    keywords: ['衰老', '长寿', 'SASP', '衰老时钟', '甲基化年龄', '蛋白衰老时钟', '抗衰', '年龄预测']
  },
  {
    id: 'statistical-experimental-design',
    name: '统计、设计与实验自动化',
    category: 'special-general',
    description: '选择统计方法、控制多重比较，完成功效、实验设计与实验室自动化。',
    keywords: [
      '统计分析',
      '实验设计',
      '统计功效',
      '样本量',
      '多重检验',
      '随机化',
      '缺失数据',
      '实验室自动化'
    ]
  },
  {
    id: 'machine-learning-data-science',
    name: '机器学习与数据科学',
    category: 'special-general',
    description: '训练、评估、解释模型，并完成科研表格、大数组与数据交换。',
    keywords: [
      '机器学习',
      '模型训练',
      '交叉验证',
      '特征选择',
      '模型解释',
      '表格数据',
      'PyTorch',
      '数据科学'
    ]
  },
  {
    id: 'visualization-reporting',
    name: '可视化与报告',
    category: 'special-general',
    description: '制作出版级图表、热图、基因组轨迹和可复现报告。',
    keywords: [
      '可视化',
      '科研绘图',
      '热图',
      '火山图',
      '基因组轨迹',
      '图表制作',
      'Matplotlib',
      '出版级图表'
    ]
  },
  {
    id: 'compute-environment-reproducibility',
    name: '计算环境与可复现',
    category: 'special-general',
    description: '搭建计算环境、云工作流、组学文件规范、数据治理与复现质控。',
    keywords: ['计算环境', '容器', '工作流', '可复现', '数据治理', '文件格式', '云平台', '环境配置']
  },
  {
    id: 'flow-cytometry-mass-imaging',
    name: '流式与质谱成像',
    category: 'special-general',
    description: '处理流式、CyTOF 与成像质谱的补偿、门控、聚类和空间表型。',
    keywords: ['流式细胞', 'CyTOF', '质谱成像', '补偿', '门控', '免疫表型', 'IMC', '空间表型']
  }
]

// Every legacy group maps onto exactly one published group. Skills that need a
// per-skill exception (aging, nicheformer) are handled in taxonomyGroupFor.
const FINAL_GROUP_BY_LEGACY = {
  'genome-assembly': 'genomics',
  'genome-annotation': 'genomics',
  'repeat-noncoding': 'genomics',
  'germline-variants': 'genomics',
  'variant-annotation-filtering': 'genomics',
  'population-gwas': 'population-genetics',
  'imputation-phasing': 'population-genetics',
  'selection-diversity': 'population-genetics',
  'genetic-causal': 'population-genetics',
  methylation: 'epigenomics',
  'chromatin-regulation': 'epigenomics',
  'three-d-genome': 'epigenomics',
  'transcript-quantification': 'transcriptomics',
  'differential-expression': 'transcriptomics',
  'splicing-isoforms': 'transcriptomics',
  translatome: 'transcriptomics',
  'rna-modification': 'transcriptomics',
  'single-cell-qc': 'single-cell-virtual-cell',
  'single-cell-integration': 'single-cell-virtual-cell',
  'single-cell-state-trajectory': 'single-cell-virtual-cell',
  'single-cell-perturbation-variation': 'single-cell-virtual-cell',
  'spatial-transcriptomics': 'spatial-omics',
  'spatial-multiomics': 'spatial-omics',
  'peptide-spectra': 'proteomics',
  'protein-quantification': 'proteomics',
  'metabolomics-preprocessing': 'metabolomics',
  'metabolite-annotation': 'metabolomics',
  'metabolomics-statistics': 'metabolomics',
  metagenomics: 'metagenomics-microbiome',
  'microbiome-amplicon': 'metagenomics-microbiome',
  'pathogen-epidemiology': 'metagenomics-microbiome',
  'multiomics-integration': 'multi-omics-integration',
  'tumor-multiomics': 'multi-omics-integration',
  'regulatory-networks': 'network-systems-biology',
  'pathway-signaling': 'network-systems-biology',
  'sequencing-qc': 'sequencing-qc',
  'comparative-genomics': 'comparative-genomics-evolution',
  phylogenetics: 'comparative-genomics-evolution',
  'clinical-genomics': 'clinical-genomics',
  'tumor-driver': 'cancer-genomics',
  'tumor-clonality': 'cancer-genomics',
  'liquid-biopsy': 'liquid-biopsy',
  'immunoinformatics-antigen': 'immunomics',
  'immune-repertoire': 'immunomics',
  'tumor-immunology': 'immunomics',
  'pharmacology-pkpd': 'pharmacogenomics',
  pharmacovigilance: 'pharmacogenomics',
  'precision-medicine': 'precision-medicine',
  'medical-imaging': 'ai-medical-imaging',
  'imaging-ai': 'ai-medical-imaging',
  'computational-pathology': 'computational-pathology',
  'clinical-trials': 'clinical-trials',
  'real-world-evidence': 'real-world-evidence-clinical-statistics',
  'clinical-statistics': 'real-world-evidence-clinical-statistics',
  'structure-prediction': 'structural-biology',
  'structure-validation': 'structural-biology',
  'protein-design': 'structural-biology',
  'molecular-similarity': 'ai-drug-discovery',
  'chemical-databases': 'ai-drug-discovery',
  'target-screening': 'ai-drug-discovery',
  'optimization-admet': 'ai-drug-discovery',
  'biomedical-foundation-models': 'biological-foundation-models',
  'synthetic-biology': 'synthetic-biology-gene-editing',
  'gene-editing': 'synthetic-biology-gene-editing',
  'literature-evidence': 'literature-evidence-synthesis',
  'systematic-review': 'literature-evidence-synthesis',
  'academic-writing': 'academic-writing-publishing',
  'forensic-genomics': 'forensic-genomics',
  'statistical-inference': 'statistical-experimental-design',
  'experimental-automation': 'statistical-experimental-design',
  'machine-learning': 'machine-learning-data-science',
  'data-tables': 'machine-learning-data-science',
  'visualization-reporting': 'visualization-reporting',
  'compute-environment': 'compute-environment-reproducibility',
  'cloud-workflows': 'compute-environment-reproducibility',
  'data-governance': 'compute-environment-reproducibility',
  'omics-files': 'compute-environment-reproducibility',
  'reproducibility-quality': 'compute-environment-reproducibility',
  'flow-cytometry': 'flow-cytometry-mass-imaging'
}

const GROUP_NAME = new Map(GROUPS.map((group) => [group.id, group.name]))
const GROUP_CATEGORY = new Map(GROUPS.map((group) => [group.id, group.category]))
const LEGACY_GROUP_IDS = new Set(LEGACY_GROUPS.map((group) => group.id))

// The historical catalog grouped skills by Chinese group name; the build script still
// supplies that name, so keep a name -> historical id map to reach the routing table.
const LEGACY_GROUP_BY_NAME = {
  'AI 与生物基础模型': 'ml',
  表观基因组与甲基化: 'epi',
  代谢组与脂质组学: 'metab',
  单细胞组学: 'sc',
  宏基因组与微生物组: 'meta',
  化学信息学与分子性质: 'chem',
  基因组组装与注释: 'anno',
  计算病理与显微影像: 'path',
  结构预测与蛋白设计: 'struct',
  科研计算与可视化: 'compute',
  临床基因组与精准医学: 'cg',
  临床试验设计与监管: 'trial',
  临床统计与预测建模: 'cstat',
  临床药理学与药物警戒: 'pharm',
  群体遗传与遗传因果: 'popgen',
  染色质与基因调控: 'chrom',
  人群健康与流行病学: 'pathogen',
  实验方法与实验室自动化: 'lab',
  数据工程与研究数据: 'data',
  文献检索与证据综合: 'lit',
  学术写作与投稿传播: 'writing',
  药物发现与虚拟筛选: 'drug',
  遗传变异与比较基因组: 'variant',
  真实世界证据与因果推断: 'rwe',
  肿瘤基因组与液体活检: 'tumor',
  转录组学: 'rna',
  多组学与系统生物学: 'multi',
  法医与身份基因组: 'forensic',
  分子动力学与结构分析: 'struct',
  蛋白质组学: 'prot',
  衰老与长寿: 'compute',
  科研计算: 'compute',
  数据工程: 'data',
  机器学习: 'ml',
  统计与可视化: 'stats',
  实验设计与自动化: 'lab',
  流式与质谱成像: 'flow',
  测序质控: 'qc',
  基因组组装: 'asm',
  基因组注释: 'anno',
  变异检测: 'variant',
  群体遗传: 'popgen',
  遗传因果与风险: 'causal',
  比较基因组: 'comp',
  甲基化与表观遗传: 'epi',
  染色质与调控: 'chrom',
  转录组: 'rna',
  'RNA 调控与翻译组': 'rnal',
  单细胞: 'sc',
  空间组学: 'spatial',
  多组学整合: 'multi',
  系统生物学: 'sys',
  蛋白质组: 'prot',
  代谢组: 'metab',
  蛋白结构与设计: 'struct',
  化学信息: 'chem',
  药物发现: 'drug',
  合成生物学与基因编辑: 'synbio',
  宏基因组: 'meta',
  微生物组: 'micro',
  免疫组学: 'immuno',
  病原与流行病: 'pathogen',
  临床基因组: 'cg',
  精准医学: 'pm',
  肿瘤基因组: 'tumor',
  液体活检: 'lb',
  临床试验: 'trial',
  临床统计: 'cstat',
  真实世界证据: 'rwe',
  药理与用药安全: 'pharm',
  医学影像: 'img',
  计算病理: 'path',
  法医基因组: 'forensic',
  文献与证据: 'lit',
  学术写作: 'writing'
}

// Historical group ids may fan out into several new task groups. Keep the full fan-out
// so callers migrating persisted references can resolve every possible target.
const RAW_LEGACY_GROUP_ID_MAP = {
  anno: [
    'repeat-noncoding',
    'genome-annotation',
    'sequencing-qc',
    'omics-files',
    'genome-assembly',
    'splicing-isoforms',
    'comparative-genomics',
    'variant-annotation-filtering'
  ],
  asm: ['genome-assembly'],
  causal: ['genetic-causal'],
  cg: ['clinical-genomics'],
  chem: ['molecular-similarity', 'chemical-databases'],
  chrom: ['chromatin-regulation', 'three-d-genome', 'visualization-reporting'],
  comp: ['phylogenetics', 'comparative-genomics'],
  compute: ['reproducibility-quality', 'compute-environment'],
  cstat: ['statistical-inference', 'clinical-statistics'],
  data: ['omics-files', 'data-tables', 'cloud-workflows', 'data-governance'],
  drug: ['target-screening', 'optimization-admet', 'pharmacology-pkpd'],
  epi: ['methylation'],
  flow: ['flow-cytometry', 'immune-repertoire'],
  forensic: ['forensic-genomics'],
  img: ['medical-imaging', 'imaging-ai'],
  immuno: [
    'immune-repertoire',
    'immunoinformatics-antigen',
    'flow-cytometry',
    'tumor-immunology',
    'pathway-signaling'
  ],
  lab: ['experimental-automation', 'liquid-biopsy'],
  lb: ['liquid-biopsy'],
  lit: ['literature-evidence', 'systematic-review', 'academic-writing'],
  meta: ['metagenomics'],
  metab: [
    'metabolomics-statistics',
    'metabolomics-preprocessing',
    'metabolite-annotation',
    'peptide-spectra'
  ],
  micro: ['microbiome-amplicon'],
  ml: ['machine-learning', 'biomedical-foundation-models'],
  multi: ['multiomics-integration'],
  path: ['computational-pathology'],
  pathogen: ['pathogen-epidemiology', 'clinical-trials'],
  pharm: ['pharmacology-pkpd', 'pharmacovigilance'],
  pm: ['precision-medicine', 'real-world-evidence'],
  popgen: ['imputation-phasing', 'selection-diversity', 'population-gwas'],
  prot: ['protein-quantification', 'peptide-spectra'],
  qc: ['sequencing-qc'],
  rna: [
    'transcript-quantification',
    'differential-expression',
    'splicing-isoforms',
    'translatome',
    'visualization-reporting',
    'variant-annotation-filtering'
  ],
  rnal: ['translatome', 'repeat-noncoding', 'rna-modification'],
  rwe: ['statistical-inference', 'real-world-evidence'],
  sc: [
    'single-cell-state-trajectory',
    'single-cell-perturbation-variation',
    'single-cell-qc',
    'single-cell-integration',
    'repeat-noncoding',
    'spatial-multiomics'
  ],
  spatial: ['spatial-multiomics', 'spatial-transcriptomics'],
  stats: ['visualization-reporting'],
  struct: [
    'structure-prediction',
    'structure-validation',
    'protein-design',
    'target-screening',
    'biomedical-foundation-models'
  ],
  synbio: ['synthetic-biology', 'gene-editing'],
  sys: [
    'regulatory-networks',
    'pathway-signaling',
    'visualization-reporting',
    'multiomics-integration'
  ],
  trial: ['clinical-trials'],
  tumor: ['tumor-multiomics', 'tumor-clonality', 'tumor-driver'],
  variant: [
    'germline-variants',
    'variant-annotation-filtering',
    'comparative-genomics',
    'genome-assembly',
    'genome-annotation'
  ],
  writing: ['academic-writing']
}

export const LEGACY_GROUP_ID_MAP = Object.fromEntries(
  Object.entries(RAW_LEGACY_GROUP_ID_MAP).map(([legacyId, targets]) => [
    legacyId,
    [...new Set(targets.map((target) => FINAL_GROUP_BY_LEGACY[target] ?? target))]
  ])
)

// Stage one: reproduce the 44-group assignment the catalog already published, because
// the raw ledger still speaks in the older 35 package-group names. Stage two below then
// routes those 44 historical groups into the new task groups.
const LEGACY_OVERRIDES = {}
const legacyAssign = (ids, group) => {
  for (const id of ids) LEGACY_OVERRIDES[id] = group
}

legacyAssign(['bio-spatial-proteomics', 'spatial-proteomics'], 'spatial')
legacyAssign(['bio-single-cell-batch-integration', 'cellxgene-census'], 'sc')
legacyAssign(['nfcore-imcyto'], 'flow')
legacyAssign(['pathway-enrichment', 'pathway-enrichment-scaffold-replace'], 'rna')
legacyAssign(['bio-workflows-multiome-pipeline'], 'sc')
legacyAssign(
  [
    'arboreto',
    'bio-gene-regulatory-networks-differential-networks',
    'bio-gene-regulatory-networks-perturbation-simulation',
    'bio-gene-regulatory-networks-scenic-regulons',
    'nfcore-tfactivity'
  ],
  'sys'
)
legacyAssign(
  [
    'bio-rna-structure-secondary-structure-prediction',
    'bio-rna-structure-structure-probing',
    'bio-rna-structure-ncrna-search'
  ],
  'rnal'
)
legacyAssign(
  [
    'bio-genome-intervals-coverage-analysis',
    'bio-genome-intervals-overlap-significance',
    'genomic-coordinates',
    'gget',
    'polars-bio',
    'codar-genomics-skill-8dae37d175c2',
    'nextflow',
    'database-lookup',
    'ontology-term-resolution',
    'bioservices',
    'codar-science-core-skill-8ea27ececb8a',
    'tiledbvcf'
  ],
  'data'
)
legacyAssign(['primer-design'], 'lab')
legacyAssign(['variant-annotation-gene-consequence', 'variant-annotation'], 'variant')
legacyAssign(
  ['alphagenome', 'borzoi', 'evo2', 'genomic-intelligence', 'plant-long-context-genome-modeling'],
  'ml'
)
legacyAssign(
  [
    '02-population-genetics-phylogenetic-analysis',
    'nfcore-genephylomodeler',
    'nfcore-phyloplace',
    'bio-phylo-bayesian-inference',
    'bio-phylogenetics-divergence-dating',
    'bio-phylogenetics-modern-tree-inference',
    'bio-phylo-species-trees',
    'etetoolkit',
    'phylogenetic-tree-styler'
  ],
  'comp'
)
legacyAssign(['nfcore-dualrnaseq'], 'rna')
legacyAssign(['nfcore-hgtseq'], 'comp')
legacyAssign(
  [
    'nfcore-viralrecon',
    'nfcore-viralmetagenome',
    'nfcore-pathogenepidemiology',
    'nfcore-pathogensurveillance',
    'nfcore-plasmodiumdrugres',
    'nfcore-tbanalyzer'
  ],
  'pathogen'
)
legacyAssign(['codar-biological-foundation-models-skill-b3e81cd907bf'], 'ml')
legacyAssign(
  [
    'matplotlib',
    'seaborn',
    'scientific-visualization',
    'figure-composer',
    'figure-style',
    'image-painter',
    'circos-plot-generator'
  ],
  'stats'
)
legacyAssign(['tellurium'], 'sys')
legacyAssign(['ncats-arax'], 'lit')
legacyAssign(['decision-tree-analysis'], 'cstat')
legacyAssign(['networkx', 'string', 'wgcna-analysis', 'pathway-enrichment-analysis'], 'sys')
legacyAssign(['mendelian-randomization'], 'causal')
legacyAssign(['27-aging-longevity-drug-repurposing'], 'drug')
legacyAssign(
  [
    'bio-imc-quality-metrics',
    'bio-imaging-mass-cytometry-cell-segmentation',
    'bio-imaging-mass-cytometry-phenotyping',
    'bio-imaging-mass-cytometry-spatial-analysis',
    'bio-imc-differential',
    'bio-imc-neighborhood-analysis',
    'bio-imc-preprocessing'
  ],
  'flow'
)
legacyAssign(['05-single-cell-virtual-cell-b11-t01', '05-single-cell-virtual-cell-b11-t02'], 'sc')
legacyAssign(
  ['codar-immunomics-skill-1c670551ea1b', 'codar-immunomics-skill-794dc76e7289'],
  'immuno'
)
legacyAssign(
  [
    'bio-flow-compensation',
    'bio-flow-cytometry-bead-normalization',
    'bio-flow-cytometry-clustering-phenotyping',
    'bio-flow-cytometry-doublet-detection',
    'bio-flow-differential',
    'bio-flow-gating',
    'bio-flow-qc',
    'flowio',
    'flowkit'
  ],
  'flow'
)
legacyAssign(
  [
    'bio-clinical-somatic-signatures',
    'bio-clinical-tumor-mutational-burden',
    'bio-clinical-msi-detection',
    'bio-cnv-hrd-scoring',
    'bio-cnv-focal-ecdna',
    'bio-cnv-recurrent-drivers',
    'bio-cnv-subclonal',
    'maftools-cohort',
    '14-cancer-genomics-clonal-evolution',
    '14-cancer-genomics-driver-gene-analysis',
    '14-cancer-genomics-hrd',
    '14-cancer-genomics-intratumor-heterogeneity',
    '14-cancer-genomics-msi',
    '14-cancer-genomics-somatic-mutation',
    '14-cancer-genomics-subclone-analysis',
    '14-cancer-genomics-tmb',
    'bio-cnv-allele-specific',
    'bio-cnv-cnvkit',
    'bio-copy-number-cnv-annotation',
    'bio-copy-number-copy-ratio-segmentation',
    'bio-copy-number-gatk-cnv',
    'nfcore-tumourevo',
    'codar-cancer-genomics-skill-0f1a67cb337a',
    'codar-cancer-genomics-skill-1c6b4862ef35',
    'codar-cancer-genomics-skill-810674cdf14b',
    'codar-cancer-genomics-skill-8d1334cb7465',
    'codar-cancer-genomics-skill-d7bb180eca96',
    'codar-cancer-genomics-skill-f5f1feb94f8a',
    'bio-workflows-somatic-variant-pipeline',
    'nfcore-oncoanalyser',
    'pacsomatic',
    'depmap'
  ],
  'tumor'
)
legacyAssign(
  [
    'bio-liquid-biopsy-ctdna-mutation-detection',
    'bio-liquid-biopsy-fragment-analysis',
    'bio-liquid-biopsy-longitudinal-monitoring',
    'bio-tumor-fraction-estimation',
    'bio-workflows-liquid-biopsy-pipeline',
    'bio-cfdna-preprocessing',
    '15-liquid-biopsy-cancer-origin-prediction',
    '15-liquid-biopsy-exosome-rna-analysis',
    '15-liquid-biopsy-mrd-detection',
    'codar-liquid-biopsy-skill-25a86261e762',
    'codar-liquid-biopsy-skill-9e3ea67c5824',
    'nfcore-evexplorer'
  ],
  'lb'
)
legacyAssign(
  [
    '18-precision-medicine-diagnostic-biomarker',
    '18-precision-medicine-patient-stratification',
    '18-precision-medicine-predictive-biomarker',
    '18-precision-medicine-prognostic-biomarker',
    'bio-clinical-hla-typing',
    'codar-precision-medicine-skill-65e7adb188af',
    'codar-precision-medicine-skill-a6316cbec4a6',
    'codar-precision-medicine-skill-a91e53fcf5a4',
    'codar-precision-medicine-skill-c3b2ae1b951e',
    'clinical-decision-support',
    'clinical-reports',
    'treatment-plans'
  ],
  'pm'
)
legacyAssign(['17-pharmacogenomics-adverse-drug-reaction-prediction'], 'pharm')
legacyAssign(['27-aging-longevity-sasp-analysis'], 'immuno')
legacyAssign(['27-aging-longevity-dna-methylation-clock'], 'epi')
legacyAssign(['27-aging-longevity-protein-aging-clock'], 'prot')
legacyAssign(
  [
    '01-genome-reads-trimming',
    '01-genome-multiqc',
    '01-genome-fastqc',
    '01-genome-alignment',
    '01-genome-bam',
    'pysam',
    'nfcore-bamtofastq',
    'nfcore-demultiplex',
    'nfcore-fastqrepair',
    'nfcore-fastquorum',
    'nfcore-seqinspector',
    'codar-genomics-skill-34a85dd44d83',
    'codar-genomics-skill-f846d6c7c02e'
  ],
  'qc'
)
legacyAssign(['biopython'], 'compute')
legacyAssign(['nfcore-createpanelrefs'], 'lab')
legacyAssign(['sequence-alignment', 'nfcore-multiplesequencealign'], 'comp')
legacyAssign(
  [
    'bio-variant-annotation',
    'bio-variant-consensus-sequences',
    'bio-variant-normalization',
    'bio-variant-filtering-best-practices',
    'bio-variant-joint-calling',
    'bio-variant-structural-calling',
    'bio-variant-deepvariant',
    'bio-variant-gatk-calling',
    'bio-variant-vcf-statistics',
    'bio-long-read-sequencing-clair3-variants',
    'bio-long-read-sequencing-structural-variants',
    'nfcore-sarek'
  ],
  'variant'
)
legacyAssign(['unstructured-medical-text-miner'], 'rwe')
legacyAssign(['26-synthetic-biology-self-driving-lab'], 'lab')
legacyAssign(['bio-genome-annotation-prokaryotic-annotation'], 'anno')
legacyAssign(['bio-crispr-screens-perturb-seq-analysis'], 'sc')
legacyAssign(['nfcore-detaxizer'], 'micro')
legacyAssign(['codar-epigenomics-skill-43e96d934309'], 'epi')
legacyAssign(['nfcore-deepmodeloptim'], 'ml')
legacyAssign(['05-single-cell-virtual-cell-b11-t01', '05-single-cell-virtual-cell-b11-t02'], 'flow')

const FLOW = /flow|cytof|fcs|compensation|gating|mass-cytometry|mibi/i
const ASM = /assembly|assemble|polish|scaffold|hifi|contig|genomeqc|genomeskim|readsimulator/i
const COMP =
  /phylo|pangenome|synteny|comparative|ortholog|introgression|gene-family|species|divergence|coalescent|ancestral|hgt|multiple-sequence|pairgenome|alignment/i
const SYS =
  /systems-biology|metabolic-reconstruction|context-specific|flux|essentiality|strain-design|cobrapy|bacmodel|community-metabolic|sbml|network/i
const METHYL =
  /methyl|bisulfite|cpg|dmr|ewas|epigenetic-clock|deconvolution|methylarray|methylong|methylseq/i
const CAUSAL =
  /causal|mendelian|colocal|fine-mapping|twas|transcriptome-wide|pleiotropy|mediation|genetic-correlation|heritability|polygenic|prs|qtl|drug-target|effector-gene|gwas-functional|gene-priorit|phewas/i
const RNA_REG =
  /ribo|clip|m6a|mirna|small-rna|rnastruct|rna-structure|structure-probing|ncrna-search|rna-editing|dartseq|translation|orf-detection|trf|pirna/i
const MICRO =
  /16s|its|amplicon|qiime|microbiome|community|edna|coproid|scikit-bio|diversity|taxonomy-assignment|functional-prediction|host-microbiome/i
const SYNBIO =
  /synthetic|crispr|genome-engineering|base-editing|prime-editing|gene-design|cloning|restriction|plasmid|hdr|mageck|deepmutscan|perturb-seq/i

function legacyGroupIdFor(skill) {
  const matchId = skill.legacyId ?? skill.id
  const override = LEGACY_OVERRIDES[skill.id] ?? LEGACY_OVERRIDES[matchId]
  if (override) return override
  const legacy = skill.group
  const base = LEGACY_GROUP_BY_NAME[legacy] ?? 'compute'
  const text = `${matchId} ${skill.name ?? ''} ${skill.description ?? ''}`.toLocaleLowerCase()

  if (legacy === '实验方法与实验室自动化') return FLOW.test(text) ? 'flow' : 'lab'
  if (legacy === '计算病理与显微影像' && FLOW.test(text)) return 'flow'
  if (legacy === '免疫组学' && FLOW.test(text)) return 'flow'
  if (legacy === '基因组组装与注释') return ASM.test(text) ? 'asm' : 'anno'
  if (legacy === '遗传变异与比较基因组') return COMP.test(text) ? 'comp' : 'variant'
  if (legacy === '多组学与系统生物学') return SYS.test(text) ? 'sys' : 'multi'
  if (legacy === '肿瘤基因组与液体活检') {
    return /liquid|cfdna|ctdna|mrd|exosome/i.test(text) ? 'lb' : 'tumor'
  }
  if (legacy === '表观基因组与甲基化') return METHYL.test(text) ? 'epi' : 'chrom'
  if (legacy === '染色质与基因调控') return METHYL.test(text) ? 'epi' : 'chrom'
  if (legacy === '群体遗传与遗传因果') return CAUSAL.test(text) ? 'causal' : 'popgen'
  if (legacy === '转录组学') return RNA_REG.test(text) ? 'rnal' : 'rna'
  if (legacy === '宏基因组与微生物组') return MICRO.test(text) ? 'micro' : 'meta'
  if (legacy === '药物发现与虚拟筛选') return SYNBIO.test(text) ? 'synbio' : 'drug'
  return base
}

export const EXACT = {
  // 2026-11-29 inherited additions
  'meta-analysis-suite': 'systematic-review',
  'diagnostic-accuracy': 'clinical-statistics',
  'clinical-prediction-model': 'clinical-statistics',
  'nhanes-analysis': 'clinical-statistics',
  'scientific-validation': 'reproducibility-quality',
  'pdf-generation': 'academic-writing',
  'pdf-page-evidence-reading': 'literature-evidence',
  'local-pdf-cataloging': 'literature-evidence',

  // Panel reference construction is a genomics deliverable, not statistical design.
  'nfcore-createpanelrefs': 'genome-annotation',

  // 单细胞轨迹与通讯拆分
  'single-cell-metabolite-communication': 'single-cell-state-trajectory',
  'bio-single-cell-metabolite-communication': 'single-cell-state-trajectory',
  'single-cell-regulatory-network': 'single-cell-state-trajectory',
  'bio-single-cell-trajectory-inference': 'single-cell-state-trajectory',
  '05-single-cell-virtual-cell-b06-t05': 'single-cell-state-trajectory',
  'bio-single-cell-lineage-tracing': 'single-cell-state-trajectory',
  'bio-single-cell-cell-communication': 'single-cell-state-trajectory',
  'pseudotime-trajectory-viz': 'single-cell-state-trajectory',
  '05-single-cell-virtual-cell-b05-t02': 'single-cell-state-trajectory',
  '05-single-cell-virtual-cell-b06-t03': 'single-cell-state-trajectory',
  scvelo: 'single-cell-state-trajectory',
  'single-cell-differential-abundance': 'single-cell-perturbation-variation',
  'bio-single-cell-differential-abundance': 'single-cell-perturbation-variation',
  'bio-single-cell-cnv-inference': 'single-cell-perturbation-variation',
  'single-cell-alternative-splicing': 'single-cell-perturbation-variation',
  '05-single-cell-virtual-cell-b09-t05': 'single-cell-perturbation-variation',
  'single-cell-genetic-variant-detection': 'single-cell-perturbation-variation',
  '01-genome-single-cell-cnv': 'single-cell-perturbation-variation',
  'single-cell-secreted-signaling': 'single-cell-perturbation-variation',
  '05-single-cell-virtual-cell-b09-t04': 'single-cell-perturbation-variation',
  'transcriptomic-reverse-perturbation': 'single-cell-perturbation-variation',
  'bio-crispr-screens-perturb-seq-analysis': 'single-cell-perturbation-variation',

  // 跨旧组归位
  gtars: 'omics-files',
  deeptools: 'visualization-reporting',
  'complexheatmap-r': 'visualization-reporting',
  'data-network-visualization': 'visualization-reporting',
  'statistical-analysis-advisor': 'statistical-inference',
  'statistical-power': 'statistical-inference',
  pymc: 'statistical-inference',
  statsmodels: 'statistical-inference',
  'uncertainty-and-units': 'statistical-inference',
  'knn-imputation': 'statistical-inference',
  'multiple-imputation': 'statistical-inference',
  'survival-r': 'statistical-inference',
  'clinical-statistics-survival': 'statistical-inference',
  'drug-pharmacokinetic-analysis': 'pharmacology-pkpd',
  esm: 'biomedical-foundation-models',
  'bio-multi-omics-integration-similarity-network': 'multiomics-integration',
  'bio-rna-structure-ncrna-search': 'repeat-noncoding',
  '04-transcriptomics-mirna-analysis': 'repeat-noncoding',
  'nfcore-smrnaseq': 'repeat-noncoding',
  'single-cell-transposon-expression': 'repeat-noncoding',
  'nfcore-isoseq': 'splicing-isoforms',
  'nfcore-rnavar': 'variant-annotation-filtering',
  'genomics-vcf-normalization': 'variant-annotation-filtering',
  'genomics-vcf-sample-qc': 'variant-annotation-filtering',
  'genomics-assembly-qc': 'genome-assembly',
  'genomics-pangenome-synteny': 'comparative-genomics',
  'nfcore-kmermaid': 'comparative-genomics',
  'nfcore-denovohybrid': 'genome-assembly',
  'nfcore-neutronstar': 'genome-assembly',
  '01-genome-long-read-sequencing': 'sequencing-qc',
  'bio-long-read-sequencing-long-read-qc': 'sequencing-qc',
  'genomics-long-read-alignment': 'sequencing-qc',
  'sequencing-basecalling': 'sequencing-qc',
  'nfcore-nanoseq': 'sequencing-qc',
  'bio-genome-annotation-annotation-transfer': 'genome-annotation',
  'genomics-annotation-projection': 'genome-annotation',
  pyopenms: 'peptide-spectra',
  matchms: 'peptide-spectra',
  '12-structural-biology-molecular-docking': 'target-screening',
  'bio-workflows-tcr-pipeline': 'immune-repertoire',
  'nfcore-pixelator': 'spatial-multiomics',
  '04-transcriptomics-5-utr': 'translatome',
  'bio-cnv-hrd-scoring': 'tumor-driver',
  'bio-cnv-recurrent-drivers': 'tumor-driver',
  'bio-copy-number-cnv-annotation': 'tumor-driver',
  depmap: 'tumor-multiomics',
  'nfcore-oncoanalyser': 'tumor-multiomics',
  'nfcore-rnadnavar': 'tumor-multiomics',
  'nfcore-variantprioritization': 'tumor-multiomics',
  'nfcore-viralintegration': 'tumor-multiomics',
  'oncology-gene-dependency': 'tumor-multiomics',
  'oncology-public-cohort': 'tumor-multiomics',
  'oncology-variant-landscape': 'tumor-multiomics',
  'immunology-antibody-developability': 'immunoinformatics-antigen',
  '17-pharmacogenomics-drug-response-prediction': 'pharmacology-pkpd',
  '17-pharmacogenomics-adverse-drug-reaction-prediction': 'pharmacovigilance',
  'bio-workflows-multiome-pipeline': 'single-cell-integration',
  'nfcore-scdownstream': 'single-cell-integration',
  'nfcore-provenancereport': 'data-governance',
  'bio-analytical-validation': 'liquid-biopsy',
  'bio-spatial-image-analysis': 'spatial-transcriptomics',
  'proteomics-quality-control': 'peptide-spectra',
  'nfcore-dualrnaseq': 'differential-expression',
  '04-transcriptomics-tf-activity-inference': 'differential-expression',
  'bio-clinical-cdisc-data-handling': 'clinical-statistics',
  'nfcore-variantcatalogue': 'imputation-phasing',
  string: 'pathway-signaling',
  'compute-systems-network-modeling': 'pathway-signaling',
  'drug-network-pharmacology': 'pathway-signaling',
  'bio-metabolomics-targeted-analysis': 'metabolomics-statistics',
  'literature-evidence-writing': 'academic-writing',
  'bio-expression-tximport': 'transcript-quantification',
  '22-ai-ai-drug-discovery-molecular-generation': 'optimization-admet',
  'clinical-cohort-protocol-designer': 'clinical-trials',
  'data-clinical-interoperability': 'real-world-evidence',
  'bio-experimental-multiple-testing': 'statistical-inference',
  '16-immunomics-tumor-antigen-prediction': 'tumor-immunology',
  '27-aging-longevity-sasp-analysis': 'pathway-signaling',
  '27-aging-longevity-dna-methylation-clock': 'methylation',
  '27-aging-longevity-protein-aging-clock': 'protein-quantification',
  '27-aging-longevity-drug-repurposing': 'optimization-admet'
}

for (const [id, group] of Object.entries(EXACT)) {
  if (!LEGACY_GROUP_IDS.has(group)) throw new Error(`unknown exact target ${group} for ${id}`)
}

const rule = {
  exact: (ids, group) => ({ ids, group }),
  prefix: (prefixes, group) => ({ prefixes, group }),
  text: (re, group) => ({ re, group })
}

export const ROUTERS = {
  sc: {
    default: 'single-cell-integration',
    rules: [
      rule.prefix(
        [
          '05-single-cell-virtual-cell-b01-t02',
          '05-single-cell-virtual-cell-b02',
          '05-single-cell-virtual-cell-b03'
        ],
        'single-cell-qc'
      ),
      rule.prefix(
        [
          '05-single-cell-virtual-cell-b01-t03',
          '05-single-cell-virtual-cell-b04',
          '05-single-cell-virtual-cell-b10-t01'
        ],
        'single-cell-integration'
      ),
      rule.prefix(
        ['05-single-cell-virtual-cell-b05', '05-single-cell-virtual-cell-b06'],
        'single-cell-state-trajectory'
      ),
      rule.prefix(['05-single-cell-virtual-cell-b09'], 'single-cell-perturbation-variation'),
      rule.exact(
        [
          'nfcore-hadge',
          'nfcore-marsseq',
          'nfcore-scflow',
          'nfcore-scnanoseq',
          'nfcore-scrnaseq',
          'nfcore-smartseq2'
        ],
        'single-cell-qc'
      ),
      rule.text(
        /预处理|质控|双细胞|环境RNA|线粒体|降维|聚类|归一化|数据格式|格式与读写|哈希|workflow|流程|planner|anndata|scanpy|reads|barcode/i,
        'single-cell-qc'
      ),
      rule.text(
        /整合|注释|参考|图谱|映射|公共|cohort|census|probabilistic|scvi|scgpt|多模态|multiome|CITE|markers|atlas|建模/i,
        'single-cell-integration'
      ),
      rule.text(
        /扰动|敲除|药物|CNV|拷贝数|丰度|剪接|变异|转座|分泌|reverse|downstream|perturb/i,
        'single-cell-perturbation-variation'
      ),
      rule.text(/轨迹|伪时间|速度|通讯|调控|谱系|状态|lineage/i, 'single-cell-state-trajectory')
    ]
  },
  rna: {
    default: 'transcript-quantification',
    rules: [
      rule.text(
        /剪接|splic|异构体|isoform|组装|assembly|融合|fusion|circrna|lnc|denovotranscript|isoseq|rnasplice|转录本/i,
        'splicing-isoforms'
      ),
      rule.text(
        /差异|deseq|edger|limma|gsea|富集|clusterprofiler|gokegg|pathway|节律|periodic|circadian|共识聚类|heatmap|de-results|timeseries|调控元件/i,
        'differential-expression'
      ),
      rule.text(
        /定量|quant|count|计数|tximport|featurecounts|矩阵|归一化|批次|batch|rnaseq|cageseq|nanostring|nascent|slamseq|stableexpression|alleleexpression/i,
        'transcript-quantification'
      )
    ]
  },
  struct: {
    default: 'structure-validation',
    rules: [
      rule.text(
        /design|mpnn|逆折叠|溶解度|突变|mutation|编辑|rfdiffusion|protein-rna|设计|工程|esm2|esm-2/i,
        'protein-design'
      ),
      rule.text(
        /alphafold|fold|boltz|chai|complex-prediction|结构预测|proteinfold|openfold/i,
        'structure-prediction'
      )
    ]
  },
  data: {
    default: 'data-tables',
    rules: [
      rule.text(
        /nextflow|nfcore|workflow|infrastructure|dnanexus|latch|云|流程/i,
        'cloud-workflows'
      ),
      rule.text(
        /privacy|脱敏|datalad|lamindb|labarchive|bids|nwb|neuropixels|provenance|版本|电子实验记录|数据管理/i,
        'data-governance'
      ),
      rule.text(
        /genome-intervals|coordinates|gget|bioservices|database|ontology|browser|tiledbvcf|区间|坐标|数据库|本体/i,
        'omics-files'
      )
    ]
  },
  chrom: {
    default: 'chromatin-regulation',
    rules: [
      rule.text(
        /hi-c|hichip|plac|染色质环|chromatin-loop|tad|区室|compartment|loop-calling|chromatin-architecture|nfcore-hic|enhancer-gene-linking/i,
        'three-d-genome'
      )
    ]
  },
  tumor: {
    default: 'tumor-driver',
    rules: [
      rule.text(
        /克隆|clonal|heterogeneity|异质性|subclone|亚克隆|copy-number|拷贝数|cnv|allele-specific|focal|ecdna|evolution|tumourevo|circdna|purity|纯度|wgd|segmentation/i,
        'tumor-clonality'
      )
    ]
  },
  immuno: {
    default: 'immunoinformatics-antigen',
    rules: [
      rule.exact(
        ['immunology-flow-data-qc', 'immunology-flow-differential-state'],
        'flow-cytometry'
      ),
      rule.text(
        /tcr|bcr|免疫受体|克隆|clonotype|repertoire|抗体谱系|抗体|abotyper|mixcr|scirpy|vdjtools|immcantation|specificity|特异性/i,
        'immune-repertoire'
      ),
      rule.text(
        /浸润|infiltration|cibersort|estimate|ssgsea|免疫评分|tide|检查点|sasp|衰老|epic|immune-pathway|immune-score|疗效预测/i,
        'tumor-immunology'
      )
    ]
  },
  cstat: { default: 'clinical-statistics', rules: [] },
  popgen: {
    default: 'population-gwas',
    rules: [
      rule.text(
        /imput|插补|填充|phasing|定相|haplotype|单倍型|variantcatalogue/i,
        'imputation-phasing'
      ),
      rule.text(
        /selection|选择|rare-variant|稀有变异|scikit-allel|radseq|rarevariantburden|ldsc|遗传力|遗传相关/i,
        'selection-diversity'
      )
    ]
  },
  pharm: {
    default: 'pharmacology-pkpd',
    rules: [
      rule.text(
        /安全|adverse|ADR|超敏|过敏|肝损伤|livertox|faers|药物相互作用|drug-drug|interaction|pharmacovigilance|medication-safety|风险/i,
        'pharmacovigilance'
      )
    ]
  },
  variant: {
    default: 'germline-variants',
    rules: [
      rule.text(
        /annotation|注释|filtering|过滤|normalization|规范化|vcf|benchmark|consensus|共识|rnavar/i,
        'variant-annotation-filtering'
      )
    ]
  },
  metab: {
    default: 'metabolomics-statistics',
    rules: [
      rule.text(
        /鉴定|注释|annotation|lipid|脂质|pathway|通路|public|ion-mobility|离子迁移|ICP|NMR|nmr/i,
        'metabolite-annotation'
      ),
      rule.text(
        /预处理|采集|acquisition|targeted-metabolomics|untargeted|msdial|xcms|normalization|归一化|批次|CE-MS|metaboigniter|ribomsqc/i,
        'metabolomics-preprocessing'
      ),
      rule.text(
        /statistic|统计|differential|差异|flux|通量|isotope|同位素|示踪|biomarker|标志物|exposome|暴露|targeted-analysis/i,
        'metabolomics-statistics'
      )
    ]
  },
  lit: {
    default: 'literature-evidence',
    rules: [
      rule.text(
        /meta|系统综述|systematic|grade|rob2|robins|quadas|publication-bias|发表偏倚|dose-response|network-meta|protocol-writer|baujat|funnel|sensitivity-plot|screener|living-review|证据分级|偏倚/i,
        'systematic-review'
      )
    ]
  },
  prot: {
    default: 'protein-quantification',
    rules: [
      rule.text(
        /肽段|peptide|谱图|spectral|library|lfq|quantms|mspepid|protein-inference|蛋白质推断|质谱/i,
        'peptide-spectra'
      )
    ]
  },
  drug: {
    default: 'optimization-admet',
    rules: [
      rule.text(
        /docking|对接|screening|筛选|pharmacophore|药效团|pose|构象|covalent|共价|free-energy|自由能|target|靶点|gpcr|drug-discovery|先导|结合能/i,
        'target-screening'
      )
    ]
  },
  rnal: {
    default: 'rna-modification',
    rules: [
      rule.text(/ribo|翻译|translation|orf|起始位点|periodicity|stalling|utr/i, 'translatome')
    ]
  },
  sys: {
    default: 'pathway-signaling',
    rules: [
      rule.text(
        /regulatory|调控网络|regulon|scenic|arboreto|network|拓扑|topology|wgcna|tfactivity|differential-regulation|temporal-gene|perturbation/i,
        'regulatory-networks'
      )
    ]
  },
  synbio: {
    default: 'synthetic-biology',
    rules: [
      rule.text(
        /bio-genome-engineering|base-editing|prime-editing|pegRNA|grna|hdr|off-target|library-design/i,
        'gene-editing'
      )
    ]
  },
  comp: {
    default: 'comparative-genomics',
    rules: [
      rule.text(
        /phylo|系统发育|tree|树|divergence|分歧|coalescent|溯祖|multiplesequencealign|sequence-alignment|etetoolkit|genephylomodeler|phyloplace/i,
        'phylogenetics'
      )
    ]
  },
  meta: { default: 'metagenomics', rules: [] },
  rwe: { default: 'real-world-evidence', rules: [] },
  anno: {
    default: 'genome-annotation',
    rules: [rule.text(/repeat|重复|transposon|转座|ncrna|非编码/i, 'repeat-noncoding')]
  },
  spatial: {
    default: 'spatial-transcriptomics',
    rules: [
      rule.text(
        /空间ATAC|表观|代谢组|多组学|蛋白|mcmicro|molkart|panoramaseq|sopa|spatialaxe|pixelator|imaging|质谱/i,
        'spatial-multiomics'
      )
    ]
  },
  img: {
    default: 'medical-imaging',
    rules: [
      rule.text(
        /ai|人工智能|深度学习|radiomics|影像组学|segmentation|分割|monai|nnunet|totalsegmentator|validation|验证|trustworthy|可信|multimodal|多模态|model|模型|liverctanalysis|pyradiomics|cnn|feature-extraction|ibsi|claim/i,
        'imaging-ai'
      )
    ]
  },
  flow: { default: 'flow-cytometry', rules: [] },
  causal: { default: 'genetic-causal', rules: [] },
  chem: {
    default: 'molecular-similarity',
    rules: [
      rule.text(
        /retrosynthesis|逆合成|standard|标准化|reaction|反应|commercial|商业|identity|身份|normalization|medchem|pytdc/i,
        'chemical-databases'
      )
    ]
  },
  trial: { default: 'clinical-trials', rules: [] },
  compute: {
    default: 'reproducibility-quality',
    rules: [
      rule.text(
        /compute-env|env-management|remote-compute|matlab|biopython|neurokit|customize|self-awareness|skill-creator/i,
        'compute-environment'
      )
    ]
  },
  ml: {
    default: 'machine-learning',
    rules: [
      rule.text(
        /foundation|基础模型|alphagenome|borzoi|evo2|genomic-intelligence|long-context|waypoint/i,
        'biomedical-foundation-models'
      )
    ]
  },
  micro: { default: 'microbiome-amplicon', rules: [] },
  lab: { default: 'experimental-automation', rules: [] },
  multi: { default: 'multiomics-integration', rules: [] },
  cg: { default: 'clinical-genomics', rules: [] },
  path: { default: 'computational-pathology', rules: [] },
  asm: { default: 'genome-assembly', rules: [] },
  epi: { default: 'methylation', rules: [] },
  qc: { default: 'sequencing-qc', rules: [] },
  pathogen: { default: 'pathogen-epidemiology', rules: [] },
  pm: { default: 'precision-medicine', rules: [] },
  lb: { default: 'liquid-biopsy', rules: [] },
  forensic: { default: 'forensic-genomics', rules: [] },
  writing: { default: 'academic-writing', rules: [] },
  stats: { default: 'visualization-reporting', rules: [] }
}

for (const [legacyId, router] of Object.entries(ROUTERS)) {
  const targets = [router.default, ...router.rules.map((entry) => entry.group)]
  for (const target of targets) {
    if (!LEGACY_GROUP_IDS.has(target)) {
      throw new Error(`unknown router target ${target} for ${legacyId}`)
    }
  }
}

/** Map one catalog row (skillId, display name, legacy group) onto the taxonomy. */
const ACADEMIC_FRAUD_REVIEW_SKILL_IDS = new Set([
  'academic-integrity-self-audit',
  'bio-fraud-forensics',
  'citation-verification',
  'ethical-research',
  'geng-academic-fraud-detector',
  'geng-pre-submission-integrity',
  'manuscript-integrity-check',
  'paper-fraud-auditor',
  'paperconan',
  'research-integrity-citation',
  'research-integrity-evidence',
  'statistical-consistency-check'
])

export function taxonomyGroupFor(skill) {
  const canonicalId = skill.id
  if (ACADEMIC_FRAUD_REVIEW_SKILL_IDS.has(canonicalId)) return 'academic-fraud-review'
  const legacyId = skill.legacyId
  const finalize = (legacyGroupId) => {
    if (canonicalId.startsWith('27-')) return 'aging-longevity'
    if (canonicalId === '21-biological-foundation-models-nicheformer') {
      return 'biological-foundation-models'
    }
    return FINAL_GROUP_BY_LEGACY[legacyGroupId] ?? legacyGroupId
  }
  const exact = EXACT[canonicalId] ?? (legacyId ? EXACT[legacyId] : undefined)
  if (exact) return finalize(exact)

  const legacyGroupId = legacyGroupIdFor(skill)
  const router = legacyGroupId ? ROUTERS[legacyGroupId] : undefined
  if (!router) {
    throw new Error(`no taxonomy router for groupId=${legacyGroupId} (${skill.group})`)
  }

  const text = `${canonicalId} ${skill.name ?? ''}`.toLocaleLowerCase()
  for (const entry of router.rules) {
    if (entry.ids && entry.ids.includes(canonicalId)) return finalize(entry.group)
    if (entry.prefixes && entry.prefixes.some((prefix) => canonicalId.startsWith(prefix))) {
      return finalize(entry.group)
    }
    if (entry.re && entry.re.test(text)) return finalize(entry.group)
  }
  return finalize(router.default)
}

export function groupName(id) {
  return GROUP_NAME.get(id) ?? id
}

export function groupCategory(id) {
  return GROUP_CATEGORY.get(id) ?? 'special-general'
}
