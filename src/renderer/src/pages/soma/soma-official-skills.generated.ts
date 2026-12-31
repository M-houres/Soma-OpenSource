import type { SomaMarketplaceSkillCatalog } from './soma-marketplace-catalog.types'

export type SomaOfficialSkillPresentation = Readonly<{
  name: string
  description: string
  domainId: 'clinical' | 'life-sciences' | 'drug-structure' | 'methods' | 'academic' | 'data-tools'
  subjectId: string
  directionId: string
  aliases: readonly string[]
}>

export type SomaOfficialSkillMetadata = Readonly<{
  input: string
  output: string
  requirements: readonly string[]
  riskLevel: 'low' | 'medium' | 'high'
  evidenceLevel: string
  riskNote: string
}>

export const SOMA_OFFICIAL_SKILL_PRESENTATION: Readonly<Record<string, SomaOfficialSkillPresentation>> = {
  "alphafold2": {
    "name": "AlphaFold2 蛋白结构预测",
    "description": "从蛋白或复合物序列预测三维结构，并整理 pLDDT、ipTM 与一致性等可信度信息。",
    "domainId": "drug-structure",
    "subjectId": "structural-biology",
    "directionId": "structure-prediction",
    "aliases": [
      "alphafold2",
      "AlphaFold2 蛋白结构预测"
    ]
  },
  "boltz": {
    "name": "Boltz 复合物结构预测",
    "description": "预测蛋白、核酸与小分子复合物结构，并可评估结合亲和力，适合抗体抗原和蛋白配体场景。",
    "domainId": "drug-structure",
    "subjectId": "structural-biology",
    "directionId": "structure-prediction",
    "aliases": [
      "boltz",
      "Boltz 复合物结构预测"
    ]
  },
  "borzoi": {
    "name": "Borzoi 基因组功能预测",
    "description": "从 DNA 序列预测转录、剪接与染色质可及性等功能信号，支持变异调控效应评估。",
    "domainId": "life-sciences",
    "subjectId": "genomics",
    "directionId": "genome-modeling",
    "aliases": [
      "borzoi",
      "Borzoi 基因组功能预测"
    ]
  },
  "chai1": {
    "name": "Chai-1 复合物结构预测",
    "description": "预测蛋白、核酸与小分子复合物结构，适用于抗体抗原和蛋白配体场景。",
    "domainId": "drug-structure",
    "subjectId": "structural-biology",
    "directionId": "structure-prediction",
    "aliases": [
      "chai1",
      "Chai-1 复合物结构预测"
    ]
  },
  "diffdock": {
    "name": "DiffDock 分子对接",
    "description": "在未预设结合口袋的情况下预测小分子在蛋白靶点中的结合姿态，并输出排序后的候选构象。",
    "domainId": "drug-structure",
    "subjectId": "molecular-recognition",
    "directionId": "molecular-docking",
    "aliases": [
      "diffdock",
      "DiffDock 分子对接"
    ]
  },
  "esmfold2": {
    "name": "ESMFold2 蛋白结构预测",
    "description": "从蛋白序列预测三维结构，适合快速筛选、批量建模和没有本地 MSA 数据库时的初筛。",
    "domainId": "drug-structure",
    "subjectId": "structural-biology",
    "directionId": "structure-prediction",
    "aliases": [
      "esmfold2",
      "ESMFold2 蛋白结构预测"
    ]
  },
  "evo2": {
    "name": "Evo 2 基因组基础模型",
    "description": "使用基因组基础模型进行序列评分、变异分析和功能预测，适合在长序列上做候选排序与初步筛选。",
    "domainId": "life-sciences",
    "subjectId": "genomics",
    "directionId": "genome-modeling",
    "aliases": [
      "evo2",
      "Evo 2 基因组基础模型"
    ]
  },
  "fair-esm2": {
    "name": "ESM-2 蛋白序列表示",
    "description": "提取蛋白序列表示，用于嵌入计算、相似性比较、突变评分和下游模型的特征输入，并保留序列与模型版本信息。",
    "domainId": "drug-structure",
    "subjectId": "protein-design",
    "directionId": "protein-representation",
    "aliases": [
      "fair-esm2",
      "ESM-2 蛋白序列表示"
    ]
  },
  "ligandmpnn": {
    "name": "LigandMPNN 配体感知序列设计",
    "description": "在配体、核酸或金属参与的结合界面中设计蛋白序列，同时保留配体环境与界面约束。",
    "domainId": "drug-structure",
    "subjectId": "protein-design",
    "directionId": "sequence-design",
    "aliases": [
      "ligandmpnn",
      "LigandMPNN 配体感知序列设计"
    ]
  },
  "openfold3": {
    "name": "OpenFold3 蛋白结构预测",
    "description": "以可复现的开放流程进行蛋白结构预测，支持单体、复合物和批量结构建模，并保留运行记录。",
    "domainId": "drug-structure",
    "subjectId": "structural-biology",
    "directionId": "structure-prediction",
    "aliases": [
      "openfold3",
      "OpenFold3 蛋白结构预测"
    ]
  },
  "proteinmpnn": {
    "name": "ProteinMPNN 蛋白序列设计",
    "description": "根据蛋白骨架反推候选氨基酸序列，可选择固定界面残基并生成多温度采样序列。",
    "domainId": "drug-structure",
    "subjectId": "protein-design",
    "directionId": "sequence-design",
    "aliases": [
      "proteinmpnn",
      "ProteinMPNN 蛋白序列设计"
    ]
  },
  "scgpt": {
    "name": "scGPT 单细胞分析",
    "description": "使用 scGPT 完成单细胞表达建模、细胞注释与表示学习，并保留模型版本和输入数据信息。",
    "domainId": "life-sciences",
    "subjectId": "single-cell",
    "directionId": "single-cell-analysis",
    "aliases": [
      "scgpt",
      "scGPT 单细胞分析"
    ]
  },
  "scvi-tools": {
    "name": "scvi-tools 单细胞建模",
    "description": "执行单细胞数据整合、批次校正、降维与差异分析，并在保留原始计数的前提下完成细胞标签迁移。",
    "domainId": "life-sciences",
    "subjectId": "single-cell",
    "directionId": "single-cell-analysis",
    "aliases": [
      "scvi-tools",
      "scvi-tools 单细胞建模"
    ]
  },
  "solublempnn": {
    "name": "SolubleMPNN 可溶性序列设计",
    "description": "面向可溶性表达约束设计蛋白序列，在保持骨架的同时降低聚集倾向，为后续实验筛选提供候选。",
    "domainId": "drug-structure",
    "subjectId": "protein-design",
    "directionId": "sequence-design",
    "aliases": [
      "solublempnn",
      "SolubleMPNN 可溶性序列设计"
    ]
  },
  "indication-dossier": {
    "name": "适应症证据档案",
    "description": "汇总疾病机制、临床证据、竞争格局与未满足需求，形成适应症证据档案。",
    "domainId": "clinical",
    "subjectId": "evidence",
    "directionId": "evidence-synthesis",
    "aliases": [
      "indication-dossier",
      "适应症证据档案"
    ]
  },
  "literature-review": {
    "name": "文献综述",
    "description": "检索、筛选并综合多来源文献，整理已确证、存在争议和研究空白的证据，并保留可核查引用。",
    "domainId": "academic",
    "subjectId": "literature-research",
    "directionId": "review",
    "aliases": [
      "literature-review",
      "文献综述"
    ]
  },
  "env-management": {
    "name": "运行环境与依赖管理",
    "description": "检查、修复和复用本地或远程计算环境，定位缺失依赖与版本冲突，并避免重复配置。",
    "domainId": "data-tools",
    "subjectId": "compute",
    "directionId": "management",
    "aliases": [
      "env-management",
      "运行环境与依赖管理"
    ]
  },
  "compute-env-setup": {
    "name": "计算环境搭建",
    "description": "为远程计算主机准备可复现的软件环境、依赖版本和激活方式，并记录主机与安装结果供后续任务复用。",
    "domainId": "data-tools",
    "subjectId": "compute",
    "directionId": "setup",
    "aliases": [
      "compute-env-setup",
      "计算环境搭建"
    ]
  },
  "remote-compute-ssh": {
    "name": "远程计算（SSH）",
    "description": "通过 SSH 在远程主机或集群执行长任务，并回收真实运行结果。",
    "domainId": "data-tools",
    "subjectId": "compute",
    "directionId": "remote",
    "aliases": [
      "remote-compute-ssh",
      "远程计算（SSH）"
    ]
  },
  "customize": {
    "name": "科研工作区配置",
    "description": "创建或调整科研专家与技能配置，把可复用能力接入当前研究工作区。",
    "domainId": "data-tools",
    "subjectId": "workspace",
    "directionId": "guidance",
    "aliases": [
      "customize",
      "科研工作区配置"
    ]
  },
  "figure-composer": {
    "name": "科研图表组装",
    "description": "把真实分析结果组织成多面板科研图，并导出可继续编辑的图形资产。",
    "domainId": "academic",
    "subjectId": "scientific-visualization",
    "directionId": "composition",
    "aliases": [
      "figure-composer",
      "科研图表组装"
    ]
  },
  "figure-style": {
    "name": "科研图表规范",
    "description": "统一科研图表的配色、字号、线宽、标注和图例规范，使多张图在论文中保持一致的视觉表达。",
    "domainId": "academic",
    "subjectId": "scientific-visualization",
    "directionId": "style",
    "aliases": [
      "figure-style",
      "科研图表规范"
    ]
  },
  "paper-narrative": {
    "name": "论文叙事设计",
    "description": "把研究问题、结果和证据组织成清晰的论文叙事与章节结构，明确图表在论证中的位置。",
    "domainId": "academic",
    "subjectId": "scholarly-writing",
    "directionId": "narrative",
    "aliases": [
      "paper-narrative",
      "论文叙事设计"
    ]
  },
  "self-awareness": {
    "name": "科研宿主自检",
    "description": "查询当前工作区、会话、项目文件与可用能力，并整理应用诊断信息。",
    "domainId": "data-tools",
    "subjectId": "workspace",
    "directionId": "guidance",
    "aliases": [
      "self-awareness",
      "科研宿主自检",
      "Self-awareness"
    ]
  },
  "skill-creator": {
    "name": "技能创建器",
    "description": "把可复用的科研方法整理成带测试、说明和发布边界的 Skill 包。",
    "domainId": "data-tools",
    "subjectId": "workspace",
    "directionId": "guidance",
    "aliases": [
      "skill-creator",
      "技能创建器",
      "Skill Creator"
    ]
  },
  "13c-metabolic-flux": {
    "name": "13C 代谢通量",
    "description": "从稳态 13C 同位素示踪数据估计胞内代谢通量，并做原子映射与多起点拟合，产出通量分布、拟合诊断与可复现参数。",
    "domainId": "life-sciences",
    "subjectId": "proteomics-microbiome",
    "directionId": "proteomics-metabolomics",
    "aliases": [
      "13c-metabolic-flux",
      "13C 代谢通量",
      "Carbon-13 metabolic flux inference"
    ]
  },
  "aeon": {
    "name": "Aeon 时间序列",
    "description": "完成时间序列分类、回归、聚类、预测、异常检测和相似性检索，产出模型、交叉验证、预测与诊断。",
    "domainId": "methods",
    "subjectId": "machine-learning",
    "directionId": "modeling",
    "aliases": [
      "aeon",
      "Aeon 时间序列",
      "Aeon Time Series Machine Learning"
    ]
  },
  "alphagenome": {
    "name": "AlphaGenome 变异效应",
    "description": "查询 AlphaGenome Atlas 的 GRCh38 单核苷酸变异效应，获取 AVI、Phred、SHAP 归因与多组织轨迹，用于非编码变异机制研究，产出变异排序表、解释证据和可追溯查询记录。",
    "domainId": "life-sciences",
    "subjectId": "genomics",
    "directionId": "variant-effect-prediction",
    "aliases": [
      "alphagenome",
      "AlphaGenome 变异效应",
      "AlphaGenome",
      "AlphaGenome Atlas",
      "AVI"
    ]
  },
  "analytical-method-validation": {
    "name": "分析方法验证",
    "description": "按 ICH Q2/Q14、USP、CLSI 等框架规划和校验 HPLC、LC-MS、qPCR 等方法，产出验证方案、接受标准、统计比较与报告。",
    "domainId": "methods",
    "subjectId": "experimental-methods",
    "directionId": "assay-validation",
    "aliases": [
      "analytical-method-validation",
      "分析方法验证",
      "Analytical Method Validation"
    ]
  },
  "anndata": {
    "name": "AnnData 单细胞数据",
    "description": "读写 .h5ad/Zarr 单细胞注释矩阵，管理观测、变量和 scverse 互操作，产出规范化 AnnData 对象、校验结果与导出。",
    "domainId": "life-sciences",
    "subjectId": "transcriptomics",
    "directionId": "single-cell-data",
    "aliases": [
      "anndata",
      "AnnData 单细胞数据"
    ]
  },
  "arboreto": {
    "name": "基因调控网络推断",
    "description": "用 GRNBoost2/GENIE3 从 bulk 或单细胞表达推断转录因子—靶基因关系，产出调控边排序、网络稳定性与可复现结果。",
    "domainId": "life-sciences",
    "subjectId": "genomics",
    "directionId": "regulatory-genomics",
    "aliases": [
      "arboreto",
      "基因调控网络推断"
    ]
  },
  "bids": {
    "name": "BIDS 神经影像",
    "description": "校验和整理 BIDS 数据集，完成 DICOM 转换、PyBIDS 查询与元数据审计，产出合规 BIDS 数据集、查询结果与验证报告。",
    "domainId": "life-sciences",
    "subjectId": "neuro-psych",
    "directionId": "neuro-signals",
    "aliases": [
      "bids",
      "BIDS 神经影像",
      "Brain Imaging Data Structure (BIDS)"
    ]
  },
  "biopython": {
    "name": "Biopython 生物序列工具",
    "description": "完成序列解析、BLAST、NCBI Entrez、系统发育和 PDB 结构等通用生物信息学操作，产出序列/结构处理结果、比对与注释。",
    "domainId": "life-sciences",
    "subjectId": "genomics",
    "directionId": "sequence-analysis",
    "aliases": [
      "biopython",
      "Biopython 生物序列工具",
      "Biopython: Computational Molecular Biology in Python"
    ]
  },
  "bioservices": {
    "name": "BioServices 跨库查询",
    "description": "通过 BioServices 访问 UniProt、KEGG、ChEMBL、Reactome、QuickGO 与 UniChem，用于蛋白注释、通路检索和化合物标识映射，产出带服务来源的注释表、通路记录和跨库映射结果。",
    "domainId": "life-sciences",
    "subjectId": "bioinfo-workflow",
    "directionId": "bioinfo-tools",
    "aliases": [
      "bioservices",
      "BioServices 跨库查询",
      "BioServices",
      "UniProt/KEGG/ChEMBL",
      "生物服务接口"
    ]
  },
  "bulk-rnaseq": {
    "name": "Bulk RNA-seq 流程",
    "description": "从 FASTQ 或定量结果构建基因计数矩阵，并处理链特异性、参考版本和质控，产出计数矩阵、QC 记录与 PyDESeq2 交接。",
    "domainId": "life-sciences",
    "subjectId": "transcriptomics",
    "directionId": "differential-enrichment",
    "aliases": [
      "bulk-rnaseq",
      "Bulk RNA-seq 流程",
      "Bulk RNA-seq"
    ]
  },
  "cellprofiler": {
    "name": "CellProfiler 显微图像",
    "description": "批量执行细胞核分割、细胞计数和荧光强度测量，并保留图像/通道清单，产出对象计数、形态/荧光表与叠加图。",
    "domainId": "clinical",
    "subjectId": "medical-imaging",
    "directionId": "microscopy-analysis",
    "aliases": [
      "cellprofiler",
      "CellProfiler 显微图像",
      "CellProfiler quantitative microscopy"
    ]
  },
  "cellxgene-census": {
    "name": "CELLxGENE 人群单细胞",
    "description": "查询 CZ CELLxGENE Census 的版本化单细胞与空间转录组数据，按物种、组织、疾病、检测和细胞类型筛选，用于人群尺度图谱研究，产出可追溯的元数据、表达切片和参考比较结果。",
    "domainId": "life-sciences",
    "subjectId": "transcriptomics",
    "directionId": "single-cell-data",
    "aliases": [
      "cellxgene-census",
      "CELLxGENE 人群单细胞",
      "CELLxGENE Census",
      "CZ Census",
      "Census 单细胞"
    ]
  },
  "citation-management": {
    "name": "参考文献管理",
    "description": "检索并核验 PubMed、OpenAlex、Crossref 等元数据，生成可靠 BibTeX，产出核验后的元数据、BibTeX 与引用报告。",
    "domainId": "academic",
    "subjectId": "citation-management",
    "directionId": "reference-audit",
    "aliases": [
      "citation-management",
      "参考文献管理",
      "Citation Management"
    ]
  },
  "clinical-decision-support": {
    "name": "临床决策支持研究评估",
    "description": "面向研究场景评估临床决策支持模型、队列、证据与治理材料，不用于患者诊疗，产出 GRADE 证据档案、模型评价、队列表与治理审计包。",
    "domainId": "clinical",
    "subjectId": "clinical-practice",
    "directionId": "clinical-decisions",
    "aliases": [
      "clinical-decision-support",
      "临床决策支持研究评估",
      "Clinical Decision-Support Research and Evaluation"
    ]
  },
  "clinical-reports": {
    "name": "临床研究报告撰写",
    "description": "为病例、诊断、试验、CSR 与安全性报告生成可核查的草稿结构和本地检查，产出研究报告草稿、来源追踪与结构校验结果。",
    "domainId": "clinical",
    "subjectId": "clinical-documentation",
    "directionId": "clinical-writing",
    "aliases": [
      "clinical-reports",
      "临床研究报告撰写",
      "Clinical Reports"
    ]
  },
  "cobrapy": {
    "name": "COBRApy 代谢建模",
    "description": "基于 COBRApy 构建约束代谢网络，执行 FBA、pFBA、FVA、基因敲除、通量采样和培养基设计，用于系统生物学与代谢工程研究，产出通量解、敲除筛选和模型校验记录。",
    "domainId": "life-sciences",
    "subjectId": "proteomics-microbiome",
    "directionId": "metabolic-modeling",
    "aliases": [
      "cobrapy",
      "COBRApy 代谢建模",
      "COBRApy",
      "COBRA",
      "约束代谢建模"
    ]
  },
  "dask": {
    "name": "Dask 并行计算",
    "description": "把超内存 pandas/NumPy 和生信任务分区到多核或集群执行，产出并行结果、任务图、诊断与资源记录。",
    "domainId": "methods",
    "subjectId": "data-software",
    "directionId": "data-engineering",
    "aliases": [
      "dask",
      "Dask 并行计算"
    ]
  },
  "database-lookup": {
    "name": "科研数据库检索",
    "description": "按明确端点和过滤条件检索 80 个科研与监管数据库，并记录可复现来源，产出结构化查询结果、分页记录与来源摘要。",
    "domainId": "life-sciences",
    "subjectId": "bioinfo-workflow",
    "directionId": "bioinfo-tools",
    "aliases": [
      "database-lookup",
      "科研数据库检索",
      "Database Lookup"
    ]
  },
  "datalad": {
    "name": "DataLad 数据版本",
    "description": "用 Git/DataLad 管理大型科研数据、版本、来源和可复现获取，产出版本化数据集、来源记录与可复现安装。",
    "domainId": "methods",
    "subjectId": "data-software",
    "directionId": "data-versioning",
    "aliases": [
      "datalad",
      "DataLad 数据版本"
    ]
  },
  "datamol": {
    "name": "Datamol 分子处理",
    "description": "标准化 SMILES/SDF、去重、盐剥离、描述符与分子可视化，产出标准化分子、描述符表与质量控制。",
    "domainId": "drug-structure",
    "subjectId": "chem-tools",
    "directionId": "cheminformatics",
    "aliases": [
      "datamol",
      "Datamol 分子处理",
      "Datamol Cheminformatics Skill"
    ]
  },
  "deepchem": {
    "name": "DeepChem 分子预测",
    "description": "构建 ADMET、毒性、溶解度等分子性质预测，并处理 scaffold/group holdout，产出预测模型、校准/评估与数据泄漏审计。",
    "domainId": "drug-structure",
    "subjectId": "chem-tools",
    "directionId": "cheminformatics",
    "aliases": [
      "deepchem",
      "DeepChem 分子预测"
    ]
  },
  "deeptools": {
    "name": "DeepTools 基因组信号",
    "description": "处理 BAM/bigWig 的覆盖度、归一化、热图和基因组区间信号比较，产出覆盖轨迹、热图、矩阵与 QC。",
    "domainId": "life-sciences",
    "subjectId": "epigenomics",
    "directionId": "chromatin-profiling",
    "aliases": [
      "deeptools",
      "DeepTools 基因组信号",
      "deepTools: NGS Data Analysis Toolkit"
    ]
  },
  "depmap": {
    "name": "DepMap 癌症依赖图谱",
    "description": "检索和分析 DepMap CRISPR 依赖、肿瘤模型注释、组学与 PRISM 药敏数据，产出依赖图谱关联、共必需性与药敏分析报告。",
    "domainId": "life-sciences",
    "subjectId": "genomics",
    "directionId": "functional-genomics",
    "aliases": [
      "depmap",
      "DepMap 癌症依赖图谱",
      "DepMap — Cancer Dependency Map"
    ]
  },
  "dnanexus-integration": {
    "name": "DNAnexus 基因组云",
    "description": "使用 dx CLI、dxpy、dxCompiler 与 Nextflow 在 DNAnexus 上构建和运行可复现基因组工作流，管理项目数据、作业、成本和重试，产出工作流描述、运行日志与可审计的数据谱系。",
    "domainId": "methods",
    "subjectId": "data-software",
    "directionId": "cloud-workflows",
    "aliases": [
      "dnanexus-integration",
      "DNAnexus 基因组云",
      "DNAnexus",
      "dxpy",
      "dx CLI"
    ]
  },
  "etetoolkit": {
    "name": "ETE 系统发育树",
    "description": "使用 ETE 4 读取和编辑 Newick/Nexus 系统发育树，完成拓扑比较、注释、基因树事件分析与出版级渲染，用于已有树的比较和可视化研究，产出标注树、比较指标和高质量图像。",
    "domainId": "life-sciences",
    "subjectId": "genomics",
    "directionId": "comparative-phylo",
    "aliases": [
      "etetoolkit",
      "ETE 系统发育树",
      "ETE Toolkit",
      "ETE 4",
      "系统发育树"
    ]
  },
  "experimental-design": {
    "name": "实验设计 DOE",
    "description": "在采集数据前设计随机化、区组、析因/响应面、交叉和序贯实验，产出设计矩阵、随机化方案与偏倚检查。",
    "domainId": "methods",
    "subjectId": "study-design",
    "directionId": "experimental-design",
    "aliases": [
      "experimental-design",
      "实验设计 DOE",
      "Experimental Design"
    ]
  },
  "flowkit": {
    "name": "FlowKit 流式细胞",
    "description": "完成流式补偿、logicle 变换、门控、GatingML 和 FlowJo 工作区复现，产出门控比例、群体统计与可复现分析。",
    "domainId": "methods",
    "subjectId": "experimental-methods",
    "directionId": "cell-molecular",
    "aliases": [
      "flowkit",
      "FlowKit 流式细胞"
    ]
  },
  "folklore-variant-evidence": {
    "name": "Folklore 临床变异证据",
    "description": "通过公开 Folklore MCP 查询 ClinGen 基因—疾病有效性与单个 GRCh38 胚系变异的证据、文献和 ACMG/AMP 线索，用于专业变异复核，产出带解析状态、来源和局限的证据摘要。",
    "domainId": "clinical",
    "subjectId": "evidence-medicine",
    "directionId": "evidence-quality",
    "aliases": [
      "folklore-variant-evidence",
      "Folklore 临床变异证据",
      "Folklore",
      "ClinGen 证据",
      "变异证据 MCP"
    ]
  },
  "geniml": {
    "name": "Geniml 基因组区间模型",
    "description": "校验 BED/universe，规划 Region2Vec/scEmbed 训练并检查模型与分词器兼容性，产出区间模型方案、兼容性审计与共识 universe。",
    "domainId": "life-sciences",
    "subjectId": "bioinfo-workflow",
    "directionId": "biomedical-ai",
    "aliases": [
      "geniml",
      "Geniml 基因组区间模型"
    ]
  },
  "genomic-coordinates": {
    "name": "基因组坐标规范化",
    "description": "在 BED/GFF/VCF/BAM 等格式间转换坐标，校验组装、chr 前缀、indel 与 HGVS，产出规范化坐标、等价性检查与错误报告。",
    "domainId": "life-sciences",
    "subjectId": "genomics",
    "directionId": "genomic-data-engineering",
    "aliases": [
      "genomic-coordinates",
      "基因组坐标规范化",
      "Genomic Coordinates"
    ]
  },
  "genomic-intelligence": {
    "name": "Genomic Intelligence 序列建模",
    "description": "调用 Genomic Intelligence 托管 DNA 语言模型，从序列预测启动子、剪接、增强子、染色质状态、表达和基因注释，用于序列到功能研究，产出带模型版本、参数和来源的预测表。",
    "domainId": "life-sciences",
    "subjectId": "genomics",
    "directionId": "regulatory-genomics",
    "aliases": [
      "genomic-intelligence",
      "Genomic Intelligence 序列建模",
      "Genomic Intelligence",
      "GI MCP",
      "DNA 语言模型"
    ]
  },
  "gtars": {
    "name": "Gtars 基因组区间运算",
    "description": "执行区间集合运算、重叠计数、consensus、coverage 与 tokenization，产出区间统计、覆盖度、分词结果与审计。",
    "domainId": "life-sciences",
    "subjectId": "genomics",
    "directionId": "genomic-data-engineering",
    "aliases": [
      "gtars",
      "Gtars 基因组区间运算"
    ]
  },
  "hypothesis-generation": {
    "name": "证据约束假设生成",
    "description": "把观察转成可检验假设、竞争解释、判别性预测和预注册分析计划，产出假设树、判别预测、测量方案与预注册草案。",
    "domainId": "academic",
    "subjectId": "research-frontier",
    "directionId": "research-gap",
    "aliases": [
      "hypothesis-generation",
      "证据约束假设生成",
      "Scientific Hypothesis Generation"
    ]
  },
  "imaging-data-commons": {
    "name": "NCI 影像数据",
    "description": "发现和下载 NCI Imaging Data Commons 的 CT/MR/PET/数字病理数据与 DICOM 元数据，产出数据集清单、DICOM 下载与引用信息。",
    "domainId": "clinical",
    "subjectId": "medical-imaging",
    "directionId": "medical-imaging",
    "aliases": [
      "imaging-data-commons",
      "NCI 影像数据",
      "Imaging Data Commons"
    ]
  },
  "iso-standards-readiness": {
    "name": "ISO 实验室标准就绪度",
    "description": "准备 ISO 13485、14971、17025、15189 等管理体系和实验室能力证据，产出差距分析、证据矩阵与整改清单。",
    "domainId": "methods",
    "subjectId": "experimental-methods",
    "directionId": "assay-validation",
    "aliases": [
      "iso-standards-readiness",
      "ISO 实验室标准就绪度",
      "ISO Standards Readiness Evidence Preparation"
    ]
  },
  "lab-hardware-cad": {
    "name": "实验室硬件 CAD",
    "description": "用 build123d 设计微流控、支架、板架等实验硬件并导出 STEP/STL/DXF，产出参数化 CAD、STEP/STL/DXF 与干涉检查。",
    "domainId": "methods",
    "subjectId": "experimental-methods",
    "directionId": "lab-hardware",
    "aliases": [
      "lab-hardware-cad",
      "实验室硬件 CAD",
      "Lab Hardware CAD"
    ]
  },
  "labarchive-integration": {
    "name": "LabArchives 电子实验记录",
    "description": "通过 LabArchives ELN 与 Inventory API 读取、整理和核验实验记录、附件、库存与存储位置，用于机构实验数据管理，产出条目操作计划、校验结果和可审计的同步记录。",
    "domainId": "methods",
    "subjectId": "data-software",
    "directionId": "lab-data-management",
    "aliases": [
      "labarchive-integration",
      "LabArchives 电子实验记录",
      "LabArchives",
      "ELN API",
      "电子实验记录"
    ]
  },
  "latchbio-integration": {
    "name": "Latch 生信工作流",
    "description": "使用 Latch SDK、CLI、Data 和 Registry 构建、注册和运行生信工作流，配置资源接口、移动数据并监控任务，用于可复现云端分析，产出工作流定义、运行记录和资源清单。",
    "domainId": "methods",
    "subjectId": "data-software",
    "directionId": "cloud-workflows",
    "aliases": [
      "latchbio-integration",
      "Latch 生信工作流",
      "Latch",
      "LatchBio",
      "Latch SDK"
    ]
  },
  "liteparse": {
    "name": "LiteParse 文档解析",
    "description": "本地解析 PDF/DOCX/Office/图片，输出带坐标的文本、Markdown 与页面图像，产出空间文本、Markdown、页面图与 RAG JSON。",
    "domainId": "data-tools",
    "subjectId": "document-tools",
    "directionId": "pdf-conversion",
    "aliases": [
      "liteparse",
      "LiteParse 文档解析",
      "LiteParse — Local Document Parsing"
    ]
  },
  "mageck": {
    "name": "MAGeCK CRISPR 筛选",
    "description": "分析 pooled CRISPR 筛选读数，完成文库 QC、对照比较和基因命中排序，产出基因命中排序、效应量、FDR 与 QC。",
    "domainId": "life-sciences",
    "subjectId": "genomics",
    "directionId": "functional-genomics",
    "aliases": [
      "mageck",
      "MAGeCK CRISPR 筛选",
      "MAGeCK pooled-screen analysis"
    ]
  },
  "matlab": {
    "name": "MATLAB/Octave 数值计算",
    "description": "规划、审查和迁移 MATLAB/Octave 数组、时间表、MAT 文件与数值实验，产出可运行/迁移代码、测试与 MAT 交换。",
    "domainId": "methods",
    "subjectId": "data-software",
    "directionId": "numerical-computing",
    "aliases": [
      "matlab",
      "MATLAB/Octave 数值计算",
      "MATLAB and GNU Octave"
    ]
  },
  "medchem": {
    "name": "药物化学过滤",
    "description": "用 Lipinski/Veber/CNS、PAINS/NIBR/ChEMBL 警报和 medchem 查询语言筛库，产出通过/淘汰清单、结构警报与理由。",
    "domainId": "drug-structure",
    "subjectId": "medchem",
    "directionId": "adme-tox",
    "aliases": [
      "medchem",
      "药物化学过滤"
    ]
  },
  "molecular-dynamics": {
    "name": "分子动力学",
    "description": "用 OpenMM/MDAnalysis 搭建蛋白-配体体系，运行能量最小化和轨迹分析，产出轨迹、RMSD/RMSF、接触图和稳定性报告。",
    "domainId": "life-sciences",
    "subjectId": "structural-biology",
    "directionId": "protein-dynamics",
    "aliases": [
      "molecular-dynamics",
      "分子动力学",
      "Molecular Dynamics"
    ]
  },
  "molfeat": {
    "name": "Molfeat 分子特征",
    "description": "为 QSAR/虚拟筛选生成 ECFP、MACCS、RDKit、药效团与预训练分子嵌入，产出特征矩阵、配置与分子-标签对齐报告。",
    "domainId": "drug-structure",
    "subjectId": "chem-tools",
    "directionId": "cheminformatics",
    "aliases": [
      "molfeat",
      "Molfeat 分子特征",
      "Molfeat — Small-molecule featurization"
    ]
  },
  "ncats-arax": {
    "name": "NCATS ARAX 知识图谱",
    "description": "查询 ARAX/RTX-KG2 的类型化生物医学关系，并保留证据来源和限定条件，产出带来源的证据边、路径与知识图谱摘要。",
    "domainId": "life-sciences",
    "subjectId": "bioinfo-workflow",
    "directionId": "biomedical-ai",
    "aliases": [
      "ncats-arax",
      "NCATS ARAX 知识图谱",
      "NCATS ARAX"
    ]
  },
  "networkx": {
    "name": "NetworkX 网络分析",
    "description": "构建和分析生物网络、通路、共表达或文献网络，计算中心性和社区，产出网络指标、社区、路径与可复现图。",
    "domainId": "methods",
    "subjectId": "data-software",
    "directionId": "network-analysis",
    "aliases": [
      "networkx",
      "NetworkX 网络分析"
    ]
  },
  "neurokit2": {
    "name": "NeuroKit2 生理信号",
    "description": "处理 ECG、EEG、EDA、呼吸等生理信号，完成清洗、峰值检测和特征提取，产出清洗信号、峰值/事件、特征表与 QC。",
    "domainId": "life-sciences",
    "subjectId": "neuro-psych",
    "directionId": "neuro-signals",
    "aliases": [
      "neurokit2",
      "NeuroKit2 生理信号"
    ]
  },
  "nextflow": {
    "name": "Nextflow 生信流程",
    "description": "编排可复现的容器化生信流程，管理参数、资源、缓存和失败重试，产出可复现运行、日志、缓存与结果清单。",
    "domainId": "life-sciences",
    "subjectId": "bioinfo-workflow",
    "directionId": "bioinfo-tools",
    "aliases": [
      "nextflow",
      "Nextflow 生信流程"
    ]
  },
  "nmrglue": {
    "name": "NMR 数据处理",
    "description": "处理一维复数 NMR FID，完成相位、基线、积分和 ppm 轴校验，产出相位谱、峰候选、积分区间与 QC。",
    "domainId": "life-sciences",
    "subjectId": "proteomics-microbiome",
    "directionId": "proteomics-metabolomics",
    "aliases": [
      "nmrglue",
      "NMR 数据处理",
      "nmrglue: calibrated 1D FID processing"
    ]
  },
  "nwb-conversion": {
    "name": "NWB 神经数据",
    "description": "将神经电生理与行为数据整理为 NWB 标准，校验元数据和实验结构，产出 NWB 文件、结构校验与数据字典。",
    "domainId": "life-sciences",
    "subjectId": "neuro-psych",
    "directionId": "neuro-signals",
    "aliases": [
      "nwb-conversion",
      "NWB 神经数据",
      "Validated NWB conversion"
    ]
  },
  "omero-integration": {
    "name": "OMERO 影像管理",
    "description": "通过 OMERO API 管理图像、数据集、注释和元数据，适合团队级显微影像，产出影像入库、注释、查询与导出。",
    "domainId": "clinical",
    "subjectId": "medical-imaging",
    "directionId": "medical-imaging",
    "aliases": [
      "omero-integration",
      "OMERO 影像管理",
      "OMERO Integration"
    ]
  },
  "onekgpd": {
    "name": "千人基因组变异查询",
    "description": "查询 1000 Genomes 变异与样本群体频率，并保留坐标和群体口径，产出变异频率、样本分层与坐标明确的查询结果。",
    "domainId": "life-sciences",
    "subjectId": "genomics",
    "directionId": "population-genomics",
    "aliases": [
      "onekgpd",
      "千人基因组变异查询",
      "OneKGPd: Individual-Level Queries over the 1000 Genomes Project"
    ]
  },
  "ontology-term-resolution": {
    "name": "本体术语解析",
    "description": "把基因、疾病、细胞类型和化学实体解析到标准本体标识，并处理歧义，产出标准本体 ID、映射候选与歧义报告。",
    "domainId": "life-sciences",
    "subjectId": "bioinfo-workflow",
    "directionId": "bioinfo-tools",
    "aliases": [
      "ontology-term-resolution",
      "本体术语解析",
      "Ontology Term Resolution"
    ]
  },
  "open-notebook": {
    "name": "Open Notebook 研究笔记",
    "description": "通过自托管 Open Notebook 摄取文献与资料，进行带引用的检索、笔记和研究整理，产出带引用的笔记、检索结果与研究摘要。",
    "domainId": "academic",
    "subjectId": "literature-search",
    "directionId": "fulltext",
    "aliases": [
      "open-notebook",
      "Open Notebook 研究笔记",
      "Open Notebook"
    ]
  },
  "opentrons-integration": {
    "name": "Opentrons 移液机器人",
    "description": "编写、审查、模拟和排错 Flex/OT-2 的 Python 液体处理协议，产出可模拟协议、运行参数与安全审查。",
    "domainId": "methods",
    "subjectId": "experimental-methods",
    "directionId": "lab-automation",
    "aliases": [
      "opentrons-integration",
      "Opentrons 移液机器人",
      "Opentrons Integration"
    ]
  },
  "pacsomatic": {
    "name": "PacBio 体细胞流程",
    "description": "从未比对 BAM 生成 nf-core/pacsomatic 的样本表并准备肿瘤-正常配对分析，产出样本表、启动参数、运行日志与变异结果。",
    "domainId": "life-sciences",
    "subjectId": "genomics",
    "directionId": "variant-calling",
    "aliases": [
      "pacsomatic",
      "PacBio 体细胞流程"
    ]
  },
  "paper-lookup": {
    "name": "多库文献检索",
    "description": "统一检索 PubMed、PMC、Europe PMC、arXiv、OpenAlex 等十余个学术来源并保留出处，产出去重文献表、全文线索与来源追踪。",
    "domainId": "academic",
    "subjectId": "literature-search",
    "directionId": "search-strategy",
    "aliases": [
      "paper-lookup",
      "多库文献检索",
      "Paper Lookup"
    ]
  },
  "pathml": {
    "name": "PathML 计算病理",
    "description": "面向全切片 H&E、CODEX 与 Vectra 计算病理研究，完成切片读取、瓦片化、质控、空间图和受限模型推理，产出可追溯特征表、瓦片元数据和模型评估记录，并保留去标识边界。",
    "domainId": "clinical",
    "subjectId": "medical-imaging",
    "directionId": "computational-pathology",
    "aliases": [
      "pathml",
      "PathML 计算病理",
      "PathML",
      "全切片病理",
      "计算病理"
    ]
  },
  "pathogen-variant-surveillance": {
    "name": "病原变异监测",
    "description": "查询 GenSpectrum LAPIS 的病原谱系、变异频率、周趋势与采样延迟，产出谱系占比、突变频率、趋势与来源报告。",
    "domainId": "clinical",
    "subjectId": "public-health",
    "directionId": "outbreak-modeling",
    "aliases": [
      "pathogen-variant-surveillance",
      "病原变异监测",
      "Pathogen Variant Surveillance"
    ]
  },
  "pathway-enrichment": {
    "name": "通路与基因集富集",
    "description": "对差异基因、CRISPR 命中或聚类标志基因做 GO/通路/GSEA 富集和结果解释，产出富集表、通路图、FDR 与解释边界。",
    "domainId": "life-sciences",
    "subjectId": "epigenomics",
    "directionId": "gene-pathway",
    "aliases": [
      "pathway-enrichment",
      "通路与基因集富集",
      "Pathway Enrichment"
    ]
  },
  "peer-review": {
    "name": "同行评审",
    "description": "对稿件、方案和预印本做有证据边界的结构化同行评审与主张—证据核查，产出结构化评审报告、问题清单与证据核查。",
    "domainId": "academic",
    "subjectId": "ethics-compliance",
    "directionId": "integrity",
    "aliases": [
      "peer-review",
      "同行评审",
      "Peer Review"
    ]
  },
  "pkpd-modeling": {
    "name": "PK/PD 建模",
    "description": "完成非房室分析、房室/群体 PK、PK/PD、生物等效性和首次人体剂量推算，产出 PK/PD 参数、诊断图、剂量建议边界。",
    "domainId": "clinical",
    "subjectId": "clinical-pharmacology",
    "directionId": "clinical-pharmacology",
    "aliases": [
      "pkpd-modeling",
      "PK/PD 建模",
      "Pharmacokinetic and Pharmacodynamic Modelling"
    ]
  },
  "polars": {
    "name": "Polars 大数据表",
    "description": "用 Polars 对流式/超内存表格做 ETL、聚合、窗口和 Arrow 互操作，产出清洗/聚合结果、惰性查询与性能报告。",
    "domainId": "methods",
    "subjectId": "data-software",
    "directionId": "data-engineering",
    "aliases": [
      "polars",
      "Polars 大数据表"
    ]
  },
  "polars-bio": {
    "name": "Polars Bio 基因组数据",
    "description": "用 Polars 完成 BED/VCF/BAM/GFF 等基因组区间连接、覆盖和格式读写，产出区间结果、覆盖统计与格式转换。",
    "domainId": "life-sciences",
    "subjectId": "genomics",
    "directionId": "genomic-data-engineering",
    "aliases": [
      "polars-bio",
      "Polars Bio 基因组数据"
    ]
  },
  "primer-design": {
    "name": "PCR 引物设计",
    "description": "用 Primer3 设计并审计 PCR/RT-qPCR 引物、热力学条件和参考序列脱靶，产出引物对、评分、脱靶检查与坐标记录。",
    "domainId": "life-sciences",
    "subjectId": "genomics",
    "directionId": "sequence-analysis",
    "aliases": [
      "primer-design",
      "PCR 引物设计",
      "Primer design and specificity"
    ]
  },
  "protocolsio-integration": {
    "name": "protocols.io 协议",
    "description": "读取、校验并导出 protocols.io 协议版本，生成不变更内容的操作计划，产出协议快照、校验结果与导出/操作计划。",
    "domainId": "methods",
    "subjectId": "experimental-methods",
    "directionId": "protocols",
    "aliases": [
      "protocolsio-integration",
      "protocols.io 协议",
      "protocols.io Integration"
    ]
  },
  "pydeseq2": {
    "name": "PyDESeq2 差异表达",
    "description": "完成 bulk RNA-seq 计数校验、设计公式、对照、Wald 检验、FDR 与 LFC 收缩，产出差异表达表、收缩 LFC、诊断图与报告。",
    "domainId": "life-sciences",
    "subjectId": "transcriptomics",
    "directionId": "differential-enrichment",
    "aliases": [
      "pydeseq2",
      "PyDESeq2 差异表达"
    ]
  },
  "pydicom": {
    "name": "DICOM 医学影像",
    "description": "读取、检查、转换和预检 DICOM 元数据、像素数据与脱敏字段，产出结构化元数据、像素转换与脱敏审计。",
    "domainId": "clinical",
    "subjectId": "medical-imaging",
    "directionId": "medical-imaging",
    "aliases": [
      "pydicom",
      "DICOM 医学影像"
    ]
  },
  "pyhealth": {
    "name": "临床 EHR 机器学习",
    "description": "构建 MIMIC、eICU、OMOP 等临床数据的预测、用药与编码机器学习流程，产出患者级预测、校准评估与可复现实验记录。",
    "domainId": "clinical",
    "subjectId": "clinical-statistics",
    "directionId": "clinical-ml",
    "aliases": [
      "pyhealth",
      "临床 EHR 机器学习"
    ]
  },
  "pylabrobot": {
    "name": "PyLabRobot 实验室自动化",
    "description": "设计跨品牌液体处理计划、离线仿真和设备集成方案，产出可仿真流程、设备配置与安全门控。",
    "domainId": "methods",
    "subjectId": "experimental-methods",
    "directionId": "lab-automation",
    "aliases": [
      "pylabrobot",
      "PyLabRobot 实验室自动化"
    ]
  },
  "pymc": {
    "name": "PyMC 贝叶斯建模",
    "description": "构建层次贝叶斯模型，执行 NUTS/变分推断、后验预测检查和模型比较，产出后验分布、诊断、预测区间与模型比较。",
    "domainId": "methods",
    "subjectId": "biostatistics",
    "directionId": "bayesian-modeling",
    "aliases": [
      "pymc",
      "PyMC 贝叶斯建模",
      "PyMC Bayesian Modeling"
    ]
  },
  "pymoo": {
    "name": "Pymoo 多目标优化",
    "description": "为实验参数、配方或资源分配求 Pareto 前沿，处理约束和多目标权衡，产出 Pareto 解集、收敛诊断与敏感性。",
    "domainId": "methods",
    "subjectId": "machine-learning",
    "directionId": "modeling",
    "aliases": [
      "pymoo",
      "Pymoo 多目标优化",
      "Pymoo - Multi-Objective Optimization in Python"
    ]
  },
  "pysam": {
    "name": "Pysam 基因组文件",
    "description": "读写 SAM/BAM/CRAM、VCF/BCF、FASTA/FASTQ 与 tabix，并计算覆盖和 pileup，产出过滤后的记录、覆盖度、索引与统计。",
    "domainId": "life-sciences",
    "subjectId": "genomics",
    "directionId": "genomic-file-processing",
    "aliases": [
      "pysam",
      "Pysam 基因组文件"
    ]
  },
  "pytdc": {
    "name": "TDC 治疗数据平台",
    "description": "访问 TDC 治疗 ML 数据集、任务拆分、评估器和有限分子 oracle 评分，产出基准拆分、指标、模型结果与数据卡。",
    "domainId": "drug-structure",
    "subjectId": "chem-tools",
    "directionId": "cheminformatics",
    "aliases": [
      "pytdc",
      "TDC 治疗数据平台",
      "PyTDC (Therapeutics Data Commons)"
    ]
  },
  "pytorch-lightning": {
    "name": "PyTorch Lightning 训练框架",
    "description": "组织可扩展的深度学习训练、分布式、日志、检查点和回调，产出可复现训练、检查点、日志与评估。",
    "domainId": "methods",
    "subjectId": "machine-learning",
    "directionId": "modeling",
    "aliases": [
      "pytorch-lightning",
      "PyTorch Lightning 训练框架",
      "PyTorch Lightning"
    ]
  },
  "pyzotero": {
    "name": "Zotero 文献库",
    "description": "通过 Zotero API 检索、整理、导出文献条目、集合、标签与附件，产出文献条目、集合、BibTeX 与附件操作结果。",
    "domainId": "academic",
    "subjectId": "citation-management",
    "directionId": "reference-audit",
    "aliases": [
      "pyzotero",
      "Zotero 文献库"
    ]
  },
  "qiime2-amplicon": {
    "name": "QIIME 2 16S 扩增子",
    "description": "把双端 16S 读段处理为 ASV、物种注释和多样性分析，并保留运行溯源，产出 ASV 表、分类、多样性与 QIIME 2 归档。",
    "domainId": "life-sciences",
    "subjectId": "proteomics-microbiome",
    "directionId": "microbiome-immune",
    "aliases": [
      "qiime2-amplicon",
      "QIIME 2 16S 扩增子",
      "QIIME 2 paired-end 16S amplicons"
    ]
  },
  "rdkit": {
    "name": "RDKit 化学信息学",
    "description": "完成 SMILES/SDF 解析、描述符、指纹、子结构、反应与 2D/3D 构象操作，产出标准化分子、描述符、指纹与子结构结果。",
    "domainId": "drug-structure",
    "subjectId": "chem-tools",
    "directionId": "cheminformatics",
    "aliases": [
      "rdkit",
      "RDKit 化学信息学",
      "RDKit Cheminformatics Toolkit"
    ]
  },
  "relion": {
    "name": "RELION 冷冻电镜",
    "description": "校验并执行单颗粒 cryo-EM 精修、半图后处理和 FSC 诊断，产出精修模型、FSC、后处理图与诊断。",
    "domainId": "life-sciences",
    "subjectId": "structural-biology",
    "directionId": "cryo-em-analysis",
    "aliases": [
      "relion",
      "RELION 冷冻电镜",
      "RELION single-particle refinement"
    ]
  },
  "relsa-severity-assessment": {
    "name": "RELSA 动物严重度",
    "description": "把体重、体温、行为等指标合成动物实验严重度评分并评估人道终点风险，产出 RELSA 分数、风险区间与 3R 报告。",
    "domainId": "methods",
    "subjectId": "experimental-methods",
    "directionId": "animal-research",
    "aliases": [
      "relsa-severity-assessment",
      "RELSA 动物严重度",
      "RELSA severity assessment and exploratory score forecasting"
    ]
  },
  "scanpy": {
    "name": "Scanpy 单细胞分析",
    "description": "完成单细胞质控、归一化、降维、聚类、注释与差异表达的标准化流程，产出聚类/UMAP、标志基因、差异结果与图。",
    "domainId": "life-sciences",
    "subjectId": "transcriptomics",
    "directionId": "clustering-annotation",
    "aliases": [
      "scanpy",
      "Scanpy 单细胞分析",
      "Scanpy: Single-Cell Analysis"
    ]
  },
  "scholar-evaluation": {
    "name": "学术成果评价",
    "description": "按可解释指标评估论文、学者或研究产出，明确指标与声望边界，产出可解释评价报告、指标依据与局限。",
    "domainId": "academic",
    "subjectId": "ethics-compliance",
    "directionId": "integrity",
    "aliases": [
      "scholar-evaluation",
      "学术成果评价",
      "Scholar Evaluation"
    ]
  },
  "scientific-brainstorming": {
    "name": "科研头脑风暴",
    "description": "以证据约束、独立生成、对抗审查和决策日志推进早期研究选题，产出候选方向、假设、评估记录与决策日志。",
    "domainId": "academic",
    "subjectId": "research-frontier",
    "directionId": "research-gap",
    "aliases": [
      "scientific-brainstorming",
      "科研头脑风暴",
      "Scientific Brainstorming"
    ]
  },
  "scientific-critical-thinking": {
    "name": "科研批判性思维",
    "description": "系统检查主张、证据、偏倚、替代解释与结论边界，适用于医学研究论证，产出批判性评估、偏倚清单与不确定性记录。",
    "domainId": "academic",
    "subjectId": "ethics-compliance",
    "directionId": "integrity",
    "aliases": [
      "scientific-critical-thinking",
      "科研批判性思维",
      "Scientific Critical Thinking"
    ]
  },
  "scientific-visualization": {
    "name": "科研可视化",
    "description": "生成并审计可发表的 Matplotlib/Seaborn/Plotly 图表，检查不确定性、色觉和导出，产出多面板图、配色/可读性审计与出版导出。",
    "domainId": "academic",
    "subjectId": "data-visualization",
    "directionId": "figure-composition",
    "aliases": [
      "scientific-visualization",
      "科研可视化",
      "Scientific Visualization"
    ]
  },
  "scientific-writing": {
    "name": "科研论文写作",
    "description": "按证据边界组织科研论文、报告与修订，提供离线结构和合规检查，产出论文/报告草稿、修订清单与投稿检查。",
    "domainId": "academic",
    "subjectId": "manuscript-writing",
    "directionId": "manuscript",
    "aliases": [
      "scientific-writing",
      "科研论文写作",
      "Scientific Writing"
    ]
  },
  "scikit-learn": {
    "name": "Scikit-learn 机器学习",
    "description": "完成临床/组学数据的分类、回归、聚类、交叉验证、校准和模型评估，产出模型、交叉验证、校准与可复现报告。",
    "domainId": "methods",
    "subjectId": "machine-learning",
    "directionId": "modeling",
    "aliases": [
      "scikit-learn",
      "Scikit-learn 机器学习"
    ]
  },
  "scvelo": {
    "name": "scVelo RNA 速率",
    "description": "从剪接未剪接计数估计单细胞 RNA 速率、方向性和驱动基因，产出速率图、方向性、驱动基因与诊断。",
    "domainId": "life-sciences",
    "subjectId": "transcriptomics",
    "directionId": "trajectory-analysis",
    "aliases": [
      "scvelo",
      "scVelo RNA 速率",
      "scVelo RNA Velocity"
    ]
  },
  "statistical-power": {
    "name": "统计功效与样本量",
    "description": "为 t 检验、ANOVA、比例、回归、混合模型、生存和复杂设计计算样本量与功效，产出样本量、功效曲线、MDE 与报告文本。",
    "domainId": "methods",
    "subjectId": "study-design",
    "directionId": "sample-size",
    "aliases": [
      "statistical-power",
      "统计功效与样本量",
      "Statistical Power & Sample Size"
    ]
  },
  "statsmodels": {
    "name": "Statsmodels 统计建模",
    "description": "拟合 OLS、GLM、离散/混合模型和 ARIMA/SARIMAX，并做诊断与推断，产出系数、边际效应、诊断与时序预测。",
    "domainId": "methods",
    "subjectId": "biostatistics",
    "directionId": "statistical-modeling",
    "aliases": [
      "statsmodels",
      "Statsmodels 统计建模",
      "Statsmodels: Statistical Modeling and Econometrics"
    ]
  },
  "tamarind": {
    "name": "Tamarind 分子设计云",
    "description": "通过 Tamarind Bio REST API 或 MCP 调用结构预测、蛋白与抗体设计、对接、亲和力预测和分子动力学工具，用于云端分子设计，产出任务参数、候选结构、评分和来源记录。",
    "domainId": "life-sciences",
    "subjectId": "structural-biology",
    "directionId": "prediction",
    "aliases": [
      "tamarind",
      "Tamarind 分子设计云",
      "Tamarind Bio",
      "Tamarind API",
      "分子设计云"
    ]
  },
  "tellurium": {
    "name": "Tellurium 生化动力学",
    "description": "从 SBML/Antimony 构建生化反应网络，模拟时间过程、参数扰动并导出可复现归档，产出浓度曲线、稳态、单位检查与 COMBINE 归档。",
    "domainId": "methods",
    "subjectId": "experimental-methods",
    "directionId": "cell-molecular",
    "aliases": [
      "tellurium",
      "Tellurium 生化动力学",
      "Tellurium kinetic experiments"
    ]
  },
  "tiledbvcf": {
    "name": "TileDB-VCF 变异库",
    "description": "将 VCF/BCF 建为可增量查询的变异队列，支持区域/样本切片和统计，产出索引队列、区域/样本查询与导出。",
    "domainId": "life-sciences",
    "subjectId": "genomics",
    "directionId": "genomic-data-engineering",
    "aliases": [
      "tiledbvcf",
      "TileDB-VCF 变异库",
      "TileDB-VCF"
    ]
  },
  "torch-geometric": {
    "name": "PyTorch Geometric 图神经网络",
    "description": "构建分子、PPI 和知识图谱的图神经网络，处理异构/大规模图，产出 GNN 模型、评估、解释与训练配置。",
    "domainId": "methods",
    "subjectId": "machine-learning",
    "directionId": "modeling",
    "aliases": [
      "torch-geometric",
      "PyTorch Geometric 图神经网络",
      "PyTorch Geometric (PyG)"
    ]
  },
  "torchdrug": {
    "name": "TorchDrug 分子图学习",
    "description": "构建和排查 TorchDrug 分子图、性质预测、自监督预训练、分子生成、逆合成、蛋白表示与知识图谱推理流程，用于药物发现建模，产出可复现配置、训练指标和候选评估。",
    "domainId": "drug-structure",
    "subjectId": "chem-tools",
    "directionId": "cheminformatics",
    "aliases": [
      "torchdrug",
      "TorchDrug 分子图学习",
      "TorchDrug",
      "分子图神经网络",
      "分子性质预测"
    ]
  },
  "transformers": {
    "name": "Hugging Face 模型微调",
    "description": "加载和微调文本、视觉、音频与多模态模型，构建生物医学 NLP/基础模型流程，产出推理/微调结果、指标与模型卡。",
    "domainId": "methods",
    "subjectId": "machine-learning",
    "directionId": "modeling",
    "aliases": [
      "transformers",
      "Hugging Face 模型微调"
    ]
  },
  "treatment-plans": {
    "name": "治疗计划文档校验",
    "description": "仅整理和校验已由临床人员确认的治疗计划记录，不提供诊疗建议，产出治疗计划文档包、发布门禁与审计记录。",
    "domainId": "clinical",
    "subjectId": "clinical-documentation",
    "directionId": "clinical-writing",
    "aliases": [
      "treatment-plans",
      "治疗计划文档校验",
      "Treatment-Plan Documentation"
    ]
  },
  "uncertainty-and-units": {
    "name": "不确定度与单位",
    "description": "用 pint/uncertainties 做量纲检查、单位换算、GUM 不确定度预算和传播，产出一致单位、合成/扩展不确定度与报告。",
    "domainId": "methods",
    "subjectId": "biostatistics",
    "directionId": "measurement-uncertainty",
    "aliases": [
      "uncertainty-and-units",
      "不确定度与单位",
      "Uncertainty and units"
    ]
  },
  "waypoint-bio": {
    "name": "Waypoint 微生物模型",
    "description": "使用 Waypoint 微生物基础模型检查点、Atlas 语料和 Compass 基准，产出模型推理、基准结果与可复现配置。",
    "domainId": "life-sciences",
    "subjectId": "bioinfo-workflow",
    "directionId": "biomedical-ai",
    "aliases": [
      "waypoint-bio",
      "Waypoint 微生物模型",
      "Waypoint: Outpost Bio's Open Microbiome Foundation Models"
    ]
  },
  "zarr-python": {
    "name": "Zarr 数组存储",
    "description": "存储和查询分块多维科研数组，支持压缩、分片和 S3/GCS 远程访问，产出 Zarr 数据集、元数据与可复现读写脚本。",
    "domainId": "methods",
    "subjectId": "data-software",
    "directionId": "array-storage",
    "aliases": [
      "zarr-python",
      "Zarr 数组存储",
      "Zarr Python"
    ]
  },
  "adaptive-trial-simulator": {
    "name": "自适应临床试验模拟",
    "description": "模拟适应性设计的样本量、期中分析与决策规则，产出情景结果、停止边界和方案风险说明。",
    "domainId": "methods",
    "subjectId": "study-design",
    "directionId": "experimental-design",
    "aliases": [
      "adaptive-trial-simulator",
      "自适应临床试验模拟"
    ]
  },
  "inclusion-criteria-gen": {
    "name": "临床纳排标准生成",
    "description": "把研究目标转成可执行的纳入和排除标准，标注边界情况，产出受试者筛选规则。",
    "domainId": "methods",
    "subjectId": "study-design",
    "directionId": "experimental-design",
    "aliases": [
      "inclusion-criteria-gen",
      "临床纳排标准生成"
    ]
  },
  "randomization-gen": {
    "name": "随机化方案生成",
    "description": "生成区组或分层随机化序列与分配表，产出可复现的临床试验随机化方案。",
    "domainId": "methods",
    "subjectId": "study-design",
    "directionId": "experimental-design",
    "aliases": [
      "randomization-gen",
      "随机化方案生成"
    ]
  },
  "univariate-multivariable-cox-regression": {
    "name": "Cox 比例风险回归",
    "description": "执行单因素和多因素 Cox 回归，检查比例风险假设，产出风险比、置信区间和模型诊断。",
    "domainId": "clinical",
    "subjectId": "clinical-statistics",
    "directionId": "clinical-ml",
    "aliases": [
      "univariate-multivariable-cox-regression",
      "Cox 比例风险回归"
    ]
  },
  "time-dependent-roc": {
    "name": "时间依赖 ROC 分析",
    "description": "计算时间依赖 ROC 和动态 AUC，用于生存资料中不同时间点的判别能力评估。",
    "domainId": "clinical",
    "subjectId": "clinical-statistics",
    "directionId": "clinical-ml",
    "aliases": [
      "time-dependent-roc",
      "时间依赖 ROC 分析"
    ]
  },
  "nomogram-construction": {
    "name": "临床列线图构建",
    "description": "根据多因素预后模型构建列线图，并整理变量贡献、校准和临床解释边界。",
    "domainId": "clinical",
    "subjectId": "clinical-statistics",
    "directionId": "clinical-ml",
    "aliases": [
      "nomogram-construction",
      "临床列线图构建"
    ]
  },
  "model-calibration-curve": {
    "name": "预测模型校准曲线",
    "description": "评估临床预测模型的校准度、截距和斜率，产出校准曲线与偏差说明。",
    "domainId": "clinical",
    "subjectId": "clinical-statistics",
    "directionId": "clinical-ml",
    "aliases": [
      "model-calibration-curve",
      "预测模型校准曲线"
    ]
  },
  "decision-curve-analysis": {
    "name": "决策曲线分析",
    "description": "计算不同阈值下的净获益并比较临床决策策略，产出决策曲线和适用边界。",
    "domainId": "clinical",
    "subjectId": "clinical-statistics",
    "directionId": "clinical-ml",
    "aliases": [
      "decision-curve-analysis",
      "决策曲线分析"
    ]
  },
  "external-model-validation": {
    "name": "预测模型外部验证",
    "description": "在独立队列验证临床预测模型，检查判别、校准、分布漂移和结局定义差异。",
    "domainId": "clinical",
    "subjectId": "clinical-statistics",
    "directionId": "clinical-ml",
    "aliases": [
      "external-model-validation",
      "预测模型外部验证"
    ]
  },
  "clinical-data-cleaner": {
    "name": "临床数据清洗",
    "description": "处理临床数据缺失、异常、单位、重复和编码不一致，产出清洗日志与可追溯变更。",
    "domainId": "clinical",
    "subjectId": "clinical-statistics",
    "directionId": "clinical-ml",
    "aliases": [
      "clinical-data-cleaner",
      "临床数据清洗"
    ]
  },
  "table-1-generator": {
    "name": "临床基线表 Table 1",
    "description": "生成分组临床基线统计表，选择并标注合适的描述统计和组间检验方法。",
    "domainId": "clinical",
    "subjectId": "clinical-statistics",
    "directionId": "clinical-ml",
    "aliases": [
      "table-1-generator",
      "临床基线表 Table 1"
    ]
  },
  "clinical-trial-protocol-skill": {
    "name": "临床试验方案工作流",
    "description": "组织试验背景、目标、设计、终点、统计、伦理和安全管理章节，形成完整方案结构。",
    "domainId": "methods",
    "subjectId": "study-design",
    "directionId": "experimental-design",
    "aliases": [
      "clinical-trial-protocol-skill",
      "临床试验方案工作流"
    ]
  },
  "meta-protocol-writer": {
    "name": "系统综述与 Meta 分析方案",
    "description": "生成 PROSPERO 风格的系统综述和 Meta 分析方案，明确检索、筛选、提取和偏倚评估。",
    "domainId": "clinical",
    "subjectId": "evidence-medicine",
    "directionId": "evidence-quality",
    "aliases": [
      "meta-protocol-writer",
      "系统综述与 Meta 分析方案"
    ]
  },
  "meta-sensitivity-plot": {
    "name": "Meta 敏感性分析图",
    "description": "生成留一法和敏感性分析图，识别影响合并结论的研究，并展示不同剔除方案下的效应变化。",
    "domainId": "clinical",
    "subjectId": "evidence-medicine",
    "directionId": "evidence-quality",
    "aliases": [
      "meta-sensitivity-plot",
      "Meta 敏感性分析图"
    ]
  },
  "meta-funnel-plot": {
    "name": "Meta 发表偏倚漏斗图",
    "description": "生成漏斗图并执行 Egger 等发表偏倚检查，输出解释和边界。",
    "domainId": "clinical",
    "subjectId": "evidence-medicine",
    "directionId": "evidence-quality",
    "aliases": [
      "meta-funnel-plot",
      "Meta 发表偏倚漏斗图"
    ]
  },
  "meta-baujat-plot": {
    "name": "Meta Baujat 异质性图",
    "description": "用 Baujat 图识别异质性和影响力来源，辅助解释合并结果。",
    "domainId": "clinical",
    "subjectId": "evidence-medicine",
    "directionId": "evidence-quality",
    "aliases": [
      "meta-baujat-plot",
      "Meta Baujat 异质性图"
    ]
  },
  "systematic-review-screener": {
    "name": "系统综述文献筛选",
    "description": "按预设标准对标题和摘要进行可追溯筛选，记录排除原因和复核状态。",
    "domainId": "academic",
    "subjectId": "literature-research",
    "directionId": "review",
    "aliases": [
      "systematic-review-screener",
      "系统综述文献筛选"
    ]
  },
  "biomedical-search-strategy-builder": {
    "name": "生物医学检索策略构建",
    "description": "生成 PubMed、Embase 等数据库的检索式、布尔逻辑和同义词扩展，记录检索日期。",
    "domainId": "academic",
    "subjectId": "literature-search",
    "directionId": "search-strategy",
    "aliases": [
      "biomedical-search-strategy-builder",
      "生物医学检索策略构建"
    ]
  },
  "retraction-watcher": {
    "name": "撤稿与更正监测",
    "description": "检查文献的撤稿、更正和关注声明状态，标记证据链风险，便于在引用前完成来源核验。",
    "domainId": "academic",
    "subjectId": "literature-research",
    "directionId": "review",
    "aliases": [
      "retraction-watcher",
      "撤稿与更正监测"
    ]
  },
  "decision-tree-analysis": {
    "name": "临床决策树分析",
    "description": "训练和解释临床决策树模型，输出树结构、分裂规则、性能和过拟合诊断。",
    "domainId": "methods",
    "subjectId": "machine-learning",
    "directionId": "modeling",
    "aliases": [
      "decision-tree-analysis",
      "临床决策树分析"
    ]
  },
  "mendelian-randomisation": {
    "name": "孟德尔随机化分析",
    "description": "完成工具变量筛选、MR-Egger、加权中位数等因果分析并检查多效性。",
    "domainId": "methods",
    "subjectId": "biostatistics",
    "directionId": "statistical-modeling",
    "aliases": [
      "mendelian-randomisation",
      "孟德尔随机化分析"
    ]
  },
  "bio-causal-genomics-mediation-analysis": {
    "name": "基因组因果中介分析",
    "description": "估计遗传暴露通过中介变量影响疾病结局的路径，产出中介效应和敏感性分析。",
    "domainId": "methods",
    "subjectId": "biostatistics",
    "directionId": "statistical-modeling",
    "aliases": [
      "bio-causal-genomics-mediation-analysis",
      "基因组因果中介分析"
    ]
  },
  "bio-causal-genomics-pleiotropy-detection": {
    "name": "遗传多效性检测",
    "description": "检测孟德尔随机化中的水平多效性，输出稳健性诊断和替代方法比较。",
    "domainId": "methods",
    "subjectId": "biostatistics",
    "directionId": "statistical-modeling",
    "aliases": [
      "bio-causal-genomics-pleiotropy-detection",
      "遗传多效性检测"
    ]
  },
  "knn-imputation": {
    "name": "KNN 缺失值插补",
    "description": "对临床或组学缺失数据进行 K 近邻插补，检查插补质量和下游结果敏感性。",
    "domainId": "methods",
    "subjectId": "biostatistics",
    "directionId": "statistical-modeling",
    "aliases": [
      "knn-imputation",
      "KNN 缺失值插补"
    ]
  },
  "dicom-anonymizer": {
    "name": "DICOM 医学影像匿名化",
    "description": "移除 DICOM 身份信息并保留匿名化映射和审计清单，用于合规的数据共享。",
    "domainId": "clinical",
    "subjectId": "medical-imaging",
    "directionId": "medical-imaging",
    "aliases": [
      "dicom-anonymizer",
      "DICOM 医学影像匿名化"
    ]
  },
  "cibersort-immune-infiltration-analysis": {
    "name": "CIBERSORT 免疫浸润分析",
    "description": "从表达矩阵估计免疫细胞组成，输出细胞比例、模型质量和解释边界。",
    "domainId": "life-sciences",
    "subjectId": "proteomics-microbiome",
    "directionId": "microbiome-immune",
    "aliases": [
      "cibersort-immune-infiltration-analysis",
      "CIBERSORT 免疫浸润分析"
    ]
  },
  "estimate-immune-score-analysis": {
    "name": "ESTIMATE 肿瘤免疫评分",
    "description": "计算肿瘤纯度、免疫评分和基质评分，整理组间比较和可视化结果。",
    "domainId": "life-sciences",
    "subjectId": "proteomics-microbiome",
    "directionId": "microbiome-immune",
    "aliases": [
      "estimate-immune-score-analysis",
      "ESTIMATE 肿瘤免疫评分"
    ]
  },
  "tumor-immune-infiltration-diagnostic-ml-research-planner": {
    "name": "肿瘤免疫浸润诊断建模方案",
    "description": "规划免疫浸润特征、诊断模型、内部与外部验证、混杂控制和偏倚评估。",
    "domainId": "clinical",
    "subjectId": "clinical-statistics",
    "directionId": "clinical-ml",
    "aliases": [
      "tumor-immune-infiltration-diagnostic-ml-research-planner",
      "肿瘤免疫浸润诊断建模方案"
    ]
  },
  "single-cell-research-planner": {
    "name": "单细胞研究方案设计",
    "description": "规划样本处理、建库、质控、整合、注释、差异分析和验证路径，并明确样本量、批次与统计假设。",
    "domainId": "life-sciences",
    "subjectId": "single-cell",
    "directionId": "single-cell-analysis",
    "aliases": [
      "single-cell-research-planner",
      "单细胞研究方案设计"
    ]
  },
  "spatial-transcriptomics-mapper": {
    "name": "空间转录组区域映射",
    "description": "结合空间坐标、聚类和基因表达进行区域化分析，产出国空间图和区域统计。",
    "domainId": "life-sciences",
    "subjectId": "single-cell",
    "directionId": "single-cell-analysis",
    "aliases": [
      "spatial-transcriptomics-mapper",
      "空间转录组区域映射"
    ]
  },
  "pseudotime-trajectory-viz": {
    "name": "拟时序轨迹可视化",
    "description": "构建和展示细胞状态轨迹、分支和关键基因变化，明确推断边界与需要实验验证的节点。",
    "domainId": "life-sciences",
    "subjectId": "transcriptomics",
    "directionId": "trajectory-analysis",
    "aliases": [
      "pseudotime-trajectory-viz",
      "拟时序轨迹可视化"
    ]
  },
  "batch-effect-correction": {
    "name": "批次效应校正",
    "description": "评估样本批次效应并比较校正方法，保留校正前后诊断图和生物信号检查。",
    "domainId": "life-sciences",
    "subjectId": "single-cell",
    "directionId": "single-cell-analysis",
    "aliases": [
      "batch-effect-correction",
      "批次效应校正"
    ]
  },
  "consensus-clustering-analysis": {
    "name": "共识聚类分析",
    "description": "运行多算法共识聚类，评估簇稳定性和参数敏感性，输出可复现分群。",
    "domainId": "life-sciences",
    "subjectId": "transcriptomics",
    "directionId": "clustering-annotation",
    "aliases": [
      "consensus-clustering-analysis",
      "共识聚类分析"
    ]
  },
  "umap-tsne-analysis": {
    "name": "UMAP 与 t-SNE 降维",
    "description": "生成 UMAP 或 t-SNE 嵌入，记录参数和随机种子，并检查邻域结构解释风险。",
    "domainId": "life-sciences",
    "subjectId": "transcriptomics",
    "directionId": "clustering-annotation",
    "aliases": [
      "umap-tsne-analysis",
      "UMAP 与 t-SNE 降维"
    ]
  },
  "gene-protein-expression-matrix-normalization": {
    "name": "基因与蛋白表达矩阵标准化",
    "description": "完成表达矩阵归一化、批次检查和质控，输出标准化矩阵及方法记录。",
    "domainId": "life-sciences",
    "subjectId": "transcriptomics",
    "directionId": "differential-enrichment",
    "aliases": [
      "gene-protein-expression-matrix-normalization",
      "基因与蛋白表达矩阵标准化"
    ]
  },
  "wgcna-analysis": {
    "name": "WGCNA 共表达网络",
    "description": "构建加权基因共表达网络、模块和枢纽基因，输出网络稳定性和富集结果。",
    "domainId": "life-sciences",
    "subjectId": "transcriptomics",
    "directionId": "differential-enrichment",
    "aliases": [
      "wgcna-analysis",
      "WGCNA 共表达网络"
    ]
  },
  "gsea": {
    "name": "GSEA 基因集富集分析",
    "description": "完成排序基因集的 GSEA 富集、归一化评分和结果表，保留基因集来源。",
    "domainId": "life-sciences",
    "subjectId": "transcriptomics",
    "directionId": "differential-enrichment",
    "aliases": [
      "gsea",
      "GSEA 基因集富集分析"
    ]
  },
  "gokegg": {
    "name": "GO 与 KEGG 富集分析",
    "description": "完成 GO 和 KEGG 过表达或富集分析，输出校正后显著性和通路解释边界。",
    "domainId": "life-sciences",
    "subjectId": "transcriptomics",
    "directionId": "differential-enrichment",
    "aliases": [
      "gokegg",
      "GO 与 KEGG 富集分析"
    ]
  },
  "immune-pathway-analysis": {
    "name": "免疫通路评分分析",
    "description": "计算免疫相关通路或细胞状态评分，比较组间差异并检查 signature 来源。",
    "domainId": "life-sciences",
    "subjectId": "proteomics-microbiome",
    "directionId": "microbiome-immune",
    "aliases": [
      "immune-pathway-analysis",
      "免疫通路评分分析"
    ]
  },
  "variant-annotation": {
    "name": "VCF 变异注释",
    "description": "对 VCF 变异进行基因、转录本、编码影响和频率注释，保留数据库版本。",
    "domainId": "life-sciences",
    "subjectId": "genomics",
    "directionId": "variant-calling",
    "aliases": [
      "variant-annotation",
      "VCF 变异注释"
    ]
  },
  "metagenomic-krona-chart": {
    "name": "宏基因组 Krona 组成图",
    "description": "生成物种分类层级图和组成汇总，保留参考库、分类置信度和样本来源信息，便于比较不同样本的群落结构。",
    "domainId": "life-sciences",
    "subjectId": "proteomics-microbiome",
    "directionId": "microbiome-immune",
    "aliases": [
      "metagenomic-krona-chart",
      "宏基因组 Krona 组成图"
    ]
  },
  "microbiome-diversity-reporter": {
    "name": "微生物组多样性分析",
    "description": "计算 alpha/beta 多样性、PCoA 和 PERMANOVA，产出群落差异与组间比较。",
    "domainId": "life-sciences",
    "subjectId": "proteomics-microbiome",
    "directionId": "microbiome-immune",
    "aliases": [
      "microbiome-diversity-reporter",
      "微生物组多样性分析"
    ]
  },
  "sequence-alignment": {
    "name": "核酸与蛋白序列比对",
    "description": "完成核苷酸或蛋白序列比对，输出一致性、缺口和可复现参数，并整理关键差异位点。",
    "domainId": "life-sciences",
    "subjectId": "genomics",
    "directionId": "sequence-analysis",
    "aliases": [
      "sequence-alignment",
      "核酸与蛋白序列比对"
    ]
  },
  "circos-plot-generator": {
    "name": "Circos 基因组环状图",
    "description": "生成染色体、变异和结构变异的环状图，保留轨道定义、颜色映射和数据来源，便于在论文中复核。",
    "domainId": "life-sciences",
    "subjectId": "genomics",
    "directionId": "genomic-file-processing",
    "aliases": [
      "circos-plot-generator",
      "Circos 基因组环状图"
    ]
  },
  "phylogenetic-tree-styler": {
    "name": "系统发育树可视化",
    "description": "生成可发表的系统发育树图，显示分支支持度、分类注释和比例尺，并保留建树参数。",
    "domainId": "life-sciences",
    "subjectId": "genomics",
    "directionId": "comparative-phylo",
    "aliases": [
      "phylogenetic-tree-styler",
      "系统发育树可视化"
    ]
  },
  "clinical-study-info-extractor": {
    "name": "临床研究信息抽取",
    "description": "从文献中提取研究设计、人群、干预、对照、终点和随访信息，整理成可核对的临床研究摘要。",
    "domainId": "academic",
    "subjectId": "literature-research",
    "directionId": "review",
    "aliases": [
      "clinical-study-info-extractor",
      "临床研究信息抽取"
    ]
  },
  "unstructured-medical-text-miner": {
    "name": "非结构化医学文本挖掘",
    "description": "从病历或报告中抽取医学实体、时间、药物和关系，输出可核查的结构化记录。",
    "domainId": "clinical",
    "subjectId": "clinical-practice",
    "directionId": "clinical-decisions",
    "aliases": [
      "unstructured-medical-text-miner",
      "非结构化医学文本挖掘"
    ]
  },
  "drug-target-evidence-landscape": {
    "name": "药物靶点证据图谱",
    "description": "汇总靶点、疾病、药物和证据方向，生成可追溯的证据缺口图，辅助确定下一步验证问题。",
    "domainId": "drug-structure",
    "subjectId": "chem-tools",
    "directionId": "cheminformatics",
    "aliases": [
      "drug-target-evidence-landscape",
      "药物靶点证据图谱"
    ]
  },
  "bulk-omics-integrative-planner": {
    "name": "批量组学整合方案",
    "description": "规划转录组、蛋白组、代谢组和临床结局的联合分析、验证路径与样本量要求，明确各层数据的时间与批次对齐方式。",
    "domainId": "life-sciences",
    "subjectId": "bioinfo-workflow",
    "directionId": "bioinfo-tools",
    "aliases": [
      "bulk-omics-integrative-planner",
      "批量组学整合方案"
    ]
  },
  "statistical-analysis-advisor": {
    "name": "统计分析方法选择",
    "description": "根据研究设计、变量类型和样本量推荐统计检验或模型，并检查假设与替代方案。",
    "domainId": "methods",
    "subjectId": "biostatistics",
    "directionId": "statistical-modeling",
    "aliases": [
      "statistical-analysis-advisor",
      "统计分析方法选择"
    ]
  },
  "multi-omics-clinical-integration-planner": {
    "name": "多组学临床整合方案",
    "description": "规划多组学特征与临床结局的联合分析、验证队列和因果解释边界。",
    "domainId": "life-sciences",
    "subjectId": "bioinfo-workflow",
    "directionId": "bioinfo-tools",
    "aliases": [
      "multi-omics-clinical-integration-planner",
      "多组学临床整合方案"
    ]
  },
  "clinical-cohort-protocol-designer": {
    "name": "临床队列研究方案设计",
    "description": "设计暴露、结局、随访、入排标准和偏倚控制，产出可执行的队列研究方案。",
    "domainId": "methods",
    "subjectId": "study-design",
    "directionId": "experimental-design",
    "aliases": [
      "clinical-cohort-protocol-designer",
      "临床队列研究方案设计"
    ]
  },
  "pyopenms": {
    "name": "PyOpenMS 质谱分析",
    "description": "处理 LC-MS/MS 数据，完成特征检测、肽段鉴定、蛋白定量和代谢物质谱流程。",
    "domainId": "life-sciences",
    "subjectId": "proteomics-microbiome",
    "directionId": "proteomics-metabolomics",
    "aliases": [
      "pyopenms",
      "PyOpenMS 质谱分析"
    ]
  },
  "matchms": {
    "name": "MatchMS 质谱谱图匹配",
    "description": "清洗和比较质谱谱图，完成相似度匹配、代谢物候选检索和结果溯源。",
    "domainId": "life-sciences",
    "subjectId": "proteomics-microbiome",
    "directionId": "proteomics-metabolomics",
    "aliases": [
      "matchms",
      "MatchMS 质谱谱图匹配"
    ]
  },
  "flowio": {
    "name": "FlowIO 流式 FCS 读写",
    "description": "解析和生成 FCS 2.0-3.1 文件，检查通道、事件矩阵和多数据集结构。",
    "domainId": "methods",
    "subjectId": "experimental-methods",
    "directionId": "assay-validation",
    "aliases": [
      "flowio",
      "FlowIO 流式 FCS 读写"
    ]
  },
  "scikit-survival": {
    "name": "Scikit-survival 生存建模",
    "description": "执行删失或竞争风险生存建模、泄漏安全预处理、概率预测和校准评估。",
    "domainId": "clinical",
    "subjectId": "clinical-statistics",
    "directionId": "clinical-ml",
    "aliases": [
      "scikit-survival",
      "Scikit-survival 生存建模"
    ]
  },
  "scikit-bio": {
    "name": "Scikit-bio 微生物组分析",
    "description": "完成序列、系统发育、alpha/beta 多样性、PCoA、PERMANOVA 和 UniFrac 分析。",
    "domainId": "life-sciences",
    "subjectId": "proteomics-microbiome",
    "directionId": "microbiome-immune",
    "aliases": [
      "scikit-bio",
      "Scikit-bio 微生物组分析"
    ]
  },
  "gget": {
    "name": "GGET 生物信息检索",
    "description": "通过统一接口查询基因、序列、BLAST、结构、富集和公开组学资源。",
    "domainId": "life-sciences",
    "subjectId": "genomics",
    "directionId": "sequence-analysis",
    "aliases": [
      "gget",
      "GGET 生物信息检索"
    ]
  },
  "neuropixels-analysis": {
    "name": "Neuropixels 电生理分析",
    "description": "加载 SpikeGLX、Open Ephys 或 NWB 记录，完成预处理、漂移校正、spike sorting 和单元质控。",
    "domainId": "life-sciences",
    "subjectId": "neuro-psych",
    "directionId": "neuro-signals",
    "aliases": [
      "neuropixels-analysis",
      "Neuropixels 电生理分析"
    ]
  },
  "esm": {
    "name": "ESM 蛋白基础模型",
    "description": "使用 ESM3 生成蛋白、提取 ESMC 嵌入并运行 ESMFold2 结构预测。",
    "domainId": "drug-structure",
    "subjectId": "structural-biology",
    "directionId": "structure-prediction",
    "aliases": [
      "esm",
      "ESM 蛋白基础模型"
    ]
  },
  "shap": {
    "name": "SHAP 模型解释",
    "description": "计算局部和全局 SHAP 归因，检查解释稳定性并审计机器学习预测依据。",
    "domainId": "methods",
    "subjectId": "machine-learning",
    "directionId": "modeling",
    "aliases": [
      "shap",
      "SHAP 模型解释"
    ]
  },
  "exploratory-data-analysis": {
    "name": "科研数据探索性分析",
    "description": "对 CSV/TSV/JSON、HDF5、FASTA/FASTQ 和图像元数据进行有界探索，检查缺失、泄漏和异常。",
    "domainId": "methods",
    "subjectId": "data-software",
    "directionId": "data-engineering",
    "aliases": [
      "exploratory-data-analysis",
      "科研数据探索性分析"
    ]
  },
  "seaborn": {
    "name": "Seaborn 统计可视化",
    "description": "生成分布、关系、分类和回归统计图，明确聚合、不确定性和缺失值处理。",
    "domainId": "academic",
    "subjectId": "scientific-visualization",
    "directionId": "style",
    "aliases": [
      "seaborn",
      "Seaborn 统计可视化"
    ]
  },
  "lamindb": {
    "name": "LaminDB 研究数据管理",
    "description": "管理实验数据、谱系、版本和查询，保留数据集来源与可复现元数据。",
    "domainId": "methods",
    "subjectId": "data-software",
    "directionId": "lab-data-management",
    "aliases": [
      "lamindb",
      "LaminDB 研究数据管理"
    ]
  },
  "matplotlib": {
    "name": "Matplotlib 科研绘图",
    "description": "生成可定制、可复现的科研图表，控制坐标、字体、输出格式和分辨率。",
    "domainId": "academic",
    "subjectId": "scientific-visualization",
    "directionId": "composition",
    "aliases": [
      "matplotlib",
      "Matplotlib 科研绘图"
    ]
  },
  "ssgsea-immune-infiltration-analysis": {
    "name": "ssGSEA 免疫浸润分析",
    "description": "从 bulk 表达矩阵计算 ssGSEA/GSVA 免疫浸润评分，比较组间差异并检查输入与基因集来源。",
    "domainId": "life-sciences",
    "subjectId": "proteomics-microbiome",
    "directionId": "microbiome-immune",
    "aliases": [
      "ssgsea-immune-infiltration-analysis",
      "ssGSEA 免疫浸润分析"
    ]
  },
  "bio-atac-seq-footprinting": {
    "name": "ATAC-seq 转录因子足迹分析",
    "description": "输入 ATAC-seq 比对文件与候选 motif，校正 Tn5 插入偏差并检测转录因子结合足迹，输出差异足迹和 TF 活性结果。",
    "domainId": "life-sciences",
    "subjectId": "epigenomics",
    "directionId": "chromatin-profiling",
    "aliases": [
      "bio-atac-seq-footprinting",
      "ATAC-seq 转录因子足迹分析"
    ]
  },
  "bio-atac-seq-motif-deviation": {
    "name": "ATAC-seq motif 可及性偏差",
    "description": "输入 ATAC-seq peak 或单细胞可及性矩阵，用 chromVAR 计算 motif z-score 并做背景校正，输出样本或细胞水平的 TF motif 活性。",
    "domainId": "life-sciences",
    "subjectId": "epigenomics",
    "directionId": "chromatin-profiling",
    "aliases": [
      "bio-atac-seq-motif-deviation",
      "ATAC-seq motif 可及性偏差"
    ]
  },
  "bio-atac-seq-single-cell-atac": {
    "name": "单细胞 ATAC-seq 分析",
    "description": "输入 10x scATAC 或 Multiome 数据，完成细胞质控、共识 peak、双细胞检测和聚类比较，输出细胞类型可及性图谱。",
    "domainId": "life-sciences",
    "subjectId": "epigenomics",
    "directionId": "chromatin-profiling",
    "aliases": [
      "bio-atac-seq-single-cell-atac",
      "单细胞 ATAC-seq 分析"
    ]
  },
  "bio-chip-seq-cut-and-run-tag": {
    "name": "CUT&RUN/CUT&Tag 分析",
    "description": "输入 CUT&RUN 或 CUT&Tag 测序读段和 IgG 对照，做 spike-in 归一化、峰 calling 与片段特征检查，输出可信染色质结合区域。",
    "domainId": "life-sciences",
    "subjectId": "epigenomics",
    "directionId": "chromatin-profiling",
    "aliases": [
      "bio-chip-seq-cut-and-run-tag",
      "CUT&RUN/CUT&Tag 分析"
    ]
  },
  "bio-chip-seq-super-enhancers": {
    "name": "超级增强子识别",
    "description": "输入 H3K27ac、MED1 或 BRD4 ChIP-seq 信号，拼接增强子并寻找拐点，输出超级增强子及其核心调控基因。",
    "domainId": "life-sciences",
    "subjectId": "epigenomics",
    "directionId": "chromatin-profiling",
    "aliases": [
      "bio-chip-seq-super-enhancers",
      "超级增强子识别"
    ]
  },
  "bio-chip-seq-chromatin-state-segmentation": {
    "name": "染色质状态分割",
    "description": "输入多组蛋白修饰 ChIP-seq 信号，用 ChromHMM 或相近模型学习状态并注释基因组区段，输出染色质状态图谱。",
    "domainId": "life-sciences",
    "subjectId": "epigenomics",
    "directionId": "chromatin-profiling",
    "aliases": [
      "bio-chip-seq-chromatin-state-segmentation",
      "染色质状态分割"
    ]
  },
  "bio-methylation-analysis-cell-type-deconvolution": {
    "name": "甲基化细胞组成解卷积",
    "description": "输入 bulk DNA 甲基化矩阵和参考细胞库，估计细胞类型比例并校正 EWAS 混杂，输出细胞组成与校正结果。",
    "domainId": "life-sciences",
    "subjectId": "epigenomics",
    "directionId": "chromatin-profiling",
    "aliases": [
      "bio-methylation-analysis-cell-type-deconvolution",
      "甲基化细胞组成解卷积"
    ]
  },
  "bio-methylation-analysis-dmr-detection": {
    "name": "差异甲基化区域检测",
    "description": "输入 WGBS、RRBS、芯片或长读长甲基化计数，按区域模型检测差异甲基化，输出 DMR 区间、效应量和区域统计。",
    "domainId": "life-sciences",
    "subjectId": "epigenomics",
    "directionId": "chromatin-profiling",
    "aliases": [
      "bio-methylation-analysis-dmr-detection",
      "差异甲基化区域检测"
    ]
  },
  "bio-methylation-analysis-epigenetic-clocks": {
    "name": "表观遗传年龄时钟",
    "description": "输入 DNA 甲基化芯片或测序数据，计算甲基化年龄并评估年龄加速，输出个体表观遗传年龄与偏差。",
    "domainId": "life-sciences",
    "subjectId": "epigenomics",
    "directionId": "chromatin-profiling",
    "aliases": [
      "bio-methylation-analysis-epigenetic-clocks",
      "表观遗传年龄时钟"
    ]
  },
  "bio-hi-c-analysis-compartment-analysis": {
    "name": "Hi-C 染色质区室分析",
    "description": "输入 Hi-C 接触矩阵和分辨率参数，计算 A/B 区室特征并比较样本，输出区室边界和区室化评分。",
    "domainId": "life-sciences",
    "subjectId": "genomics",
    "directionId": "regulatory-genomics",
    "aliases": [
      "bio-hi-c-analysis-compartment-analysis",
      "Hi-C 染色质区室分析"
    ]
  },
  "bio-hi-c-analysis-loop-calling": {
    "name": "Hi-C 染色质环识别",
    "description": "输入平衡化 Hi-C 接触矩阵，调用显著远距离接触并做背景校正，输出染色质环列表和置信度。",
    "domainId": "life-sciences",
    "subjectId": "genomics",
    "directionId": "regulatory-genomics",
    "aliases": [
      "bio-hi-c-analysis-loop-calling",
      "Hi-C 染色质环识别"
    ]
  },
  "bio-hi-c-analysis-tad-detection": {
    "name": "TAD 拓扑结构域识别",
    "description": "输入 Hi-C 矩阵及边界信号，检测拓扑关联域并比较条件差异，输出 TAD 边界与结构变化。",
    "domainId": "life-sciences",
    "subjectId": "genomics",
    "directionId": "regulatory-genomics",
    "aliases": [
      "bio-hi-c-analysis-tad-detection",
      "TAD 拓扑结构域识别"
    ]
  },
  "bio-crispr-screens-base-editing-analysis": {
    "name": "碱基编辑筛选分析",
    "description": "输入碱基编辑筛选的 sgRNA 计数和样本设计，计算编辑效率与富集，输出靶点、编辑类型和筛选命中。",
    "domainId": "life-sciences",
    "subjectId": "genomics",
    "directionId": "functional-genomics",
    "aliases": [
      "bio-crispr-screens-base-editing-analysis",
      "碱基编辑筛选分析"
    ]
  },
  "bio-crispr-screens-combinatorial-screens": {
    "name": "组合 CRISPR 筛选分析",
    "description": "输入组合 sgRNA 文库计数与配对设计，解析基因组合效应和上位作用，输出组合命中及交互评分。",
    "domainId": "life-sciences",
    "subjectId": "genomics",
    "directionId": "functional-genomics",
    "aliases": [
      "bio-crispr-screens-combinatorial-screens",
      "组合 CRISPR 筛选分析"
    ]
  },
  "bio-crispr-screens-perturb-seq-analysis": {
    "name": "Perturb-seq 扰动组学分析",
    "description": "输入带扰动标签的单细胞表达矩阵，关联 sgRNA 与转录响应，输出扰动效应、靶基因模块和细胞状态变化。",
    "domainId": "life-sciences",
    "subjectId": "genomics",
    "directionId": "functional-genomics",
    "aliases": [
      "bio-crispr-screens-perturb-seq-analysis",
      "Perturb-seq 扰动组学分析"
    ]
  },
  "bio-crispr-screens-prime-editing-screens": {
    "name": "先导编辑筛选分析",
    "description": "输入 prime editing 筛选的 pegRNA 计数和编辑读出，估计编辑效率与富集，输出候选 pegRNA 和脱靶风险。",
    "domainId": "life-sciences",
    "subjectId": "genomics",
    "directionId": "functional-genomics",
    "aliases": [
      "bio-crispr-screens-prime-editing-screens",
      "先导编辑筛选分析"
    ]
  },
  "bio-alternative-splicing-differential-splicing": {
    "name": "差异可变剪接分析",
    "description": "输入 RNA-seq 比对或 junction 计数，按 rMATS、leafcutter 等模型比较条件，输出差异剪接事件、delta PSI 和 FDR。",
    "domainId": "life-sciences",
    "subjectId": "transcriptomics",
    "directionId": "differential-enrichment",
    "aliases": [
      "bio-alternative-splicing-differential-splicing",
      "差异可变剪接分析"
    ]
  },
  "bio-alternative-splicing-isoform-switching": {
    "name": "转录本异构体转换分析",
    "description": "输入转录本定量和样本分组，检测差异转录本使用并预测 NMD 或蛋白结构后果，输出异构体转换清单。",
    "domainId": "life-sciences",
    "subjectId": "transcriptomics",
    "directionId": "differential-enrichment",
    "aliases": [
      "bio-alternative-splicing-isoform-switching",
      "转录本异构体转换分析"
    ]
  },
  "bio-alternative-splicing-outlier-splicing-detection": {
    "name": "异常剪接离群检测",
    "description": "输入单样本 RNA-seq 与对照面板，用 FRASER 和 OUTRIDER 检测异常剪接和表达离群，输出候选致病剪接事件。",
    "domainId": "life-sciences",
    "subjectId": "transcriptomics",
    "directionId": "differential-enrichment",
    "aliases": [
      "bio-alternative-splicing-outlier-splicing-detection",
      "异常剪接离群检测"
    ]
  },
  "bio-ribo-seq-orf-detection": {
    "name": "Ribo-seq 开放阅读框识别",
    "description": "输入 Ribo-seq 与 RNA-seq 数据，识别翻译中的开放阅读框并评估周期性，输出候选 ORF 和翻译证据。",
    "domainId": "life-sciences",
    "subjectId": "transcriptomics",
    "directionId": "differential-enrichment",
    "aliases": [
      "bio-ribo-seq-orf-detection",
      "Ribo-seq 开放阅读框识别"
    ]
  },
  "bio-ribo-seq-ribosome-stalling": {
    "name": "核糖体停滞分析",
    "description": "输入 Ribo-seq 读段和转录本注释，定位核糖体密度异常与停滞位点，输出密码子或区域级停滞信号。",
    "domainId": "life-sciences",
    "subjectId": "transcriptomics",
    "directionId": "differential-enrichment",
    "aliases": [
      "bio-ribo-seq-ribosome-stalling",
      "核糖体停滞分析"
    ]
  },
  "bio-ribo-seq-translation-efficiency": {
    "name": "翻译效率分析",
    "description": "输入配对的 Ribo-seq 与 RNA-seq 定量，计算翻译效率并比较条件，输出基因或转录本的翻译变化。",
    "domainId": "life-sciences",
    "subjectId": "transcriptomics",
    "directionId": "differential-enrichment",
    "aliases": [
      "bio-ribo-seq-translation-efficiency",
      "翻译效率分析"
    ]
  },
  "bio-small-rna-seq-target-prediction": {
    "name": "miRNA 靶基因预测",
    "description": "输入差异 miRNA 与 mRNA 表达，整合 seed 预测和反向相关证据，输出候选靶基因及证据等级。",
    "domainId": "life-sciences",
    "subjectId": "transcriptomics",
    "directionId": "differential-enrichment",
    "aliases": [
      "bio-small-rna-seq-target-prediction",
      "miRNA 靶基因预测"
    ]
  },
  "bio-small-rna-seq-trf-pirna-profiling": {
    "name": "tRF 与 piRNA 图谱分析",
    "description": "输入 small RNA-seq 读段，注释 tRNA 片段、piRNA 和其他小 RNA，输出类别丰度、locus 与 ping-pong 信号。",
    "domainId": "life-sciences",
    "subjectId": "transcriptomics",
    "directionId": "differential-enrichment",
    "aliases": [
      "bio-small-rna-seq-trf-pirna-profiling",
      "tRF 与 piRNA 图谱分析"
    ]
  },
  "bio-rna-structure-secondary-structure-prediction": {
    "name": "RNA 二级结构预测",
    "description": "输入 RNA 序列或比对，用热力学与协变模型预测二级结构和碱基配对概率，输出结构集合与可信度。",
    "domainId": "life-sciences",
    "subjectId": "genomics",
    "directionId": "sequence-analysis",
    "aliases": [
      "bio-rna-structure-secondary-structure-prediction",
      "RNA 二级结构预测"
    ]
  },
  "bio-rna-structure-structure-probing": {
    "name": "RNA 结构探针分析",
    "description": "输入 SHAPE-MaP 或 DMS-MaPseq 读段，生成逐核苷酸反应性并约束折叠，输出实验支持的 RNA 结构。",
    "domainId": "life-sciences",
    "subjectId": "genomics",
    "directionId": "sequence-analysis",
    "aliases": [
      "bio-rna-structure-structure-probing",
      "RNA 结构探针分析"
    ]
  },
  "bio-genome-engineering-hdr-template-design": {
    "name": "HDR 修复模板设计",
    "description": "输入靶点、编辑类型和基因组序列，设计同源臂与阻断突变，输出 ssODN 或双链供体方案。",
    "domainId": "life-sciences",
    "subjectId": "genomics",
    "directionId": "genomic-data-engineering",
    "aliases": [
      "bio-genome-engineering-hdr-template-design",
      "HDR 修复模板设计"
    ]
  },
  "bio-genome-engineering-off-target-prediction": {
    "name": "CRISPR 脱靶预测",
    "description": "输入 sgRNA 与参考基因组，枚举错配和凸起位点并评分，输出候选脱靶位点及验证优先级。",
    "domainId": "life-sciences",
    "subjectId": "genomics",
    "directionId": "genomic-data-engineering",
    "aliases": [
      "bio-genome-engineering-off-target-prediction",
      "CRISPR 脱靶预测"
    ]
  },
  "bio-genome-engineering-prime-editing-design": {
    "name": "先导编辑 pegRNA 设计",
    "description": "输入靶点变异和局部序列，设计 PBS、RTT 与切口策略，输出 pegRNA、nicking guide 和效率排序。",
    "domainId": "life-sciences",
    "subjectId": "genomics",
    "directionId": "genomic-data-engineering",
    "aliases": [
      "bio-genome-engineering-prime-editing-design",
      "先导编辑 pegRNA 设计"
    ]
  },
  "bio-liquid-biopsy-ctdna-mutation-detection": {
    "name": "ctDNA 突变检测",
    "description": "输入血浆 cfDNA 测序和匹配白细胞对照，做 UMI 纠错与 CHIP 扣除，输出低 VAF 体细胞突变及证据。",
    "domainId": "life-sciences",
    "subjectId": "genomics",
    "directionId": "variant-calling",
    "aliases": [
      "bio-liquid-biopsy-ctdna-mutation-detection",
      "ctDNA 突变检测"
    ]
  },
  "bio-liquid-biopsy-fragment-analysis": {
    "name": "cfDNA 片段组学分析",
    "description": "输入血浆 WGS 或片段长度数据，提取末端 motif、片段比例和核小体足迹，输出肿瘤检测用片段特征。",
    "domainId": "life-sciences",
    "subjectId": "genomics",
    "directionId": "functional-genomics",
    "aliases": [
      "bio-liquid-biopsy-fragment-analysis",
      "cfDNA 片段组学分析"
    ]
  },
  "bio-liquid-biopsy-longitudinal-monitoring": {
    "name": "ctDNA 纵向监测",
    "description": "输入多时间点 ctDNA 变异与检测限，整合 MRD 判定和清除动力学，输出复发风险与治疗响应轨迹。",
    "domainId": "clinical",
    "subjectId": "clinical-practice",
    "directionId": "clinical-decisions",
    "aliases": [
      "bio-liquid-biopsy-longitudinal-monitoring",
      "ctDNA 纵向监测"
    ]
  },
  "bio-imaging-mass-cytometry-cell-segmentation": {
    "name": "IMC/MIBI 细胞分割",
    "description": "输入多重组织图像与通道信息，分割细胞核或全细胞并检查膜信号，输出可用于定量的细胞掩膜。",
    "domainId": "clinical",
    "subjectId": "medical-imaging",
    "directionId": "microscopy-analysis",
    "aliases": [
      "bio-imaging-mass-cytometry-cell-segmentation",
      "IMC/MIBI 细胞分割"
    ]
  },
  "bio-imaging-mass-cytometry-phenotyping": {
    "name": "IMC/MIBI 细胞表型",
    "description": "输入分割后的标记强度矩阵，聚类或分类细胞并检查双阳性伪影，输出细胞类型与表型比例。",
    "domainId": "clinical",
    "subjectId": "medical-imaging",
    "directionId": "microscopy-analysis",
    "aliases": [
      "bio-imaging-mass-cytometry-phenotyping",
      "IMC/MIBI 细胞表型"
    ]
  },
  "bio-imaging-mass-cytometry-spatial-analysis": {
    "name": "IMC/MIBI 空间邻域分析",
    "description": "输入细胞坐标和表型，构建邻域图并做置换检验，输出细胞共定位、邻域富集和空间生态位。",
    "domainId": "clinical",
    "subjectId": "medical-imaging",
    "directionId": "microscopy-analysis",
    "aliases": [
      "bio-imaging-mass-cytometry-spatial-analysis",
      "IMC/MIBI 空间邻域分析"
    ]
  },
  "bio-immunoinformatics-epitope-prediction": {
    "name": "B/T 细胞表位预测",
    "description": "输入抗原序列和 HLA 信息，预测 MHC 呈递及结构表位，输出候选 T/B 细胞表位和置信度。",
    "domainId": "life-sciences",
    "subjectId": "proteomics-microbiome",
    "directionId": "microbiome-immune",
    "aliases": [
      "bio-immunoinformatics-epitope-prediction",
      "B/T 细胞表位预测"
    ]
  },
  "bio-immunoinformatics-immunogenicity-scoring": {
    "name": "新抗原免疫原性评分",
    "description": "输入突变、HLA 与表达信息，整合呈递、加工和识别特征，输出新抗原候选的免疫原性排序。",
    "domainId": "life-sciences",
    "subjectId": "proteomics-microbiome",
    "directionId": "microbiome-immune",
    "aliases": [
      "bio-immunoinformatics-immunogenicity-scoring",
      "新抗原免疫原性评分"
    ]
  },
  "bio-immunoinformatics-neoantigen-prediction": {
    "name": "肿瘤新抗原预测",
    "description": "输入肿瘤突变、HLA 分型和表达数据，筛选可呈递的新抗原，输出候选肽段及验证优先级。",
    "domainId": "life-sciences",
    "subjectId": "proteomics-microbiome",
    "directionId": "microbiome-immune",
    "aliases": [
      "bio-immunoinformatics-neoantigen-prediction",
      "肿瘤新抗原预测"
    ]
  },
  "bio-spatial-transcriptomics-high-resolution-binning": {
    "name": "空间转录组高分辨率分箱",
    "description": "输入低分辨率空间 barcode 与图像，重建亚 spot 或单细胞级表达，输出高分辨率空间表达矩阵。",
    "domainId": "life-sciences",
    "subjectId": "transcriptomics",
    "directionId": "single-cell-data",
    "aliases": [
      "bio-spatial-transcriptomics-high-resolution-binning",
      "空间转录组高分辨率分箱"
    ]
  },
  "bio-spatial-transcriptomics-spatial-communication": {
    "name": "空间细胞通讯分析",
    "description": "输入空间表达和细胞类型注释，构建物理邻域并检验配体受体，输出空间通讯网络和关键通路。",
    "domainId": "life-sciences",
    "subjectId": "transcriptomics",
    "directionId": "single-cell-data",
    "aliases": [
      "bio-spatial-transcriptomics-spatial-communication",
      "空间细胞通讯分析"
    ]
  },
  "bio-spatial-transcriptomics-spatial-deconvolution": {
    "name": "空间转录组解卷积",
    "description": "输入空间表达与单细胞参考，估计每个位置细胞组成，输出空间细胞比例和置信区间。",
    "domainId": "life-sciences",
    "subjectId": "transcriptomics",
    "directionId": "single-cell-data",
    "aliases": [
      "bio-spatial-transcriptomics-spatial-deconvolution",
      "空间转录组解卷积"
    ]
  },
  "bio-spatial-transcriptomics-spatial-domains": {
    "name": "空间域识别",
    "description": "输入空间坐标和表达矩阵，构建物理邻域并做空间聚类，输出组织区域、边界和域特异基因。",
    "domainId": "life-sciences",
    "subjectId": "transcriptomics",
    "directionId": "single-cell-data",
    "aliases": [
      "bio-spatial-transcriptomics-spatial-domains",
      "空间域识别"
    ]
  },
  "bio-tcr-bcr-analysis-immcantation-analysis": {
    "name": "BCR 体细胞突变与谱系分析",
    "description": "输入 BCR 重排序列，重建胚系并进行克隆聚类、SHM 计数和谱系推断，输出亲和成熟证据。",
    "domainId": "life-sciences",
    "subjectId": "proteomics-microbiome",
    "directionId": "microbiome-immune",
    "aliases": [
      "bio-tcr-bcr-analysis-immcantation-analysis",
      "BCR 体细胞突变与谱系分析"
    ]
  },
  "bio-tcr-bcr-analysis-scirpy-analysis": {
    "name": "单细胞 TCR/BCR 整合分析",
    "description": "输入 10x VDJ 与单细胞表达，完成链配对质控、克隆型和多样性分析，输出克隆扩增与细胞状态关联。",
    "domainId": "life-sciences",
    "subjectId": "proteomics-microbiome",
    "directionId": "microbiome-immune",
    "aliases": [
      "bio-tcr-bcr-analysis-scirpy-analysis",
      "单细胞 TCR/BCR 整合分析"
    ]
  },
  "bio-tcr-bcr-analysis-specificity-annotation": {
    "name": "TCR/BCR 抗原特异性注释",
    "description": "输入受体序列和参考数据库，做 CDR3 匹配、聚类和生成概率检验，输出抗原特异性假设及置信边界。",
    "domainId": "life-sciences",
    "subjectId": "proteomics-microbiome",
    "directionId": "microbiome-immune",
    "aliases": [
      "bio-tcr-bcr-analysis-specificity-annotation",
      "TCR/BCR 抗原特异性注释"
    ]
  },
  "bio-metagenomics-amr-detection": {
    "name": "宏基因组耐药基因检测",
    "description": "输入 shotgun 宏基因组读段或组装，比对耐药数据库并去混杂，输出耐药基因、机制和宿主关联。",
    "domainId": "life-sciences",
    "subjectId": "proteomics-microbiome",
    "directionId": "microbiome-immune",
    "aliases": [
      "bio-metagenomics-amr-detection",
      "宏基因组耐药基因检测"
    ]
  },
  "bio-metagenomics-strain-tracking": {
    "name": "微生物菌株追踪",
    "description": "输入宏基因组或分离株数据，计算群体 ANI 与 SNP 距离，输出菌株共享、传播和宿主内演化证据。",
    "domainId": "life-sciences",
    "subjectId": "proteomics-microbiome",
    "directionId": "microbiome-immune",
    "aliases": [
      "bio-metagenomics-strain-tracking",
      "微生物菌株追踪"
    ]
  },
  "bio-metagenomics-functional-profiling": {
    "name": "宏基因组功能谱分析",
    "description": "输入 shotgun 宏基因组读段，做物种分层和 UniRef/MetaCyc 比对，输出基因家族与通路功能谱。",
    "domainId": "life-sciences",
    "subjectId": "proteomics-microbiome",
    "directionId": "microbiome-immune",
    "aliases": [
      "bio-metagenomics-functional-profiling",
      "宏基因组功能谱分析"
    ]
  },
  "bio-microbiome-differential-abundance": {
    "name": "微生物组差异丰度分析",
    "description": "输入 ASV 或特征表和样本协变量，用组合感知模型检验差异并做多方法共识，输出差异菌群与效应量。",
    "domainId": "life-sciences",
    "subjectId": "proteomics-microbiome",
    "directionId": "microbiome-immune",
    "aliases": [
      "bio-microbiome-differential-abundance",
      "微生物组差异丰度分析"
    ]
  },
  "bio-microbiome-functional-prediction": {
    "name": "16S 功能潜力预测",
    "description": "输入 16S/ITS ASV 表，用 PICRUSt2 推断 KO/EC 与 MetaCyc 通路，输出带 NSTI 质量标志的功能潜力。",
    "domainId": "life-sciences",
    "subjectId": "proteomics-microbiome",
    "directionId": "microbiome-immune",
    "aliases": [
      "bio-microbiome-functional-prediction",
      "16S 功能潜力预测"
    ]
  },
  "bio-proteomics-dia-analysis": {
    "name": "DIA 蛋白组定量分析",
    "description": "输入 DIA 质谱原始文件，构建或使用谱库并做峰组打分，输出前体、肽段和蛋白组定量及 q 值。",
    "domainId": "life-sciences",
    "subjectId": "proteomics-microbiome",
    "directionId": "proteomics-metabolomics",
    "aliases": [
      "bio-proteomics-dia-analysis",
      "DIA 蛋白组定量分析"
    ]
  },
  "bio-proteomics-ptm-analysis": {
    "name": "蛋白翻译后修饰组分析",
    "description": "输入富集磷酸化或泛素化质谱数据，定位修饰位点并校正蛋白丰度，输出位点差异和激酶活性。",
    "domainId": "life-sciences",
    "subjectId": "proteomics-microbiome",
    "directionId": "proteomics-metabolomics",
    "aliases": [
      "bio-proteomics-ptm-analysis",
      "蛋白翻译后修饰组分析"
    ]
  },
  "bio-proteomics-protein-inference": {
    "name": "肽段到蛋白组推断",
    "description": "输入肽段鉴定和共享肽信息，按简约或概率模型建立蛋白组，输出不可区分的蛋白组及 FDR。",
    "domainId": "life-sciences",
    "subjectId": "proteomics-microbiome",
    "directionId": "proteomics-metabolomics",
    "aliases": [
      "bio-proteomics-protein-inference",
      "肽段到蛋白组推断"
    ]
  },
  "bio-proteomics-proteomics-qc": {
    "name": "蛋白组质量评估",
    "description": "输入原始或定量蛋白组矩阵，检查质量精度、缺失和批次并定位异常样本，输出 QC 报告和排除建议。",
    "domainId": "life-sciences",
    "subjectId": "proteomics-microbiome",
    "directionId": "proteomics-metabolomics",
    "aliases": [
      "bio-proteomics-proteomics-qc",
      "蛋白组质量评估"
    ]
  },
  "bio-metabolomics-targeted-analysis": {
    "name": "靶向代谢物质谱分析",
    "description": "输入 MRM/PRM 靶向质谱数据，做内标校正、标准曲线和浓度计算，输出目标代谢物定量。",
    "domainId": "life-sciences",
    "subjectId": "proteomics-microbiome",
    "directionId": "proteomics-metabolomics",
    "aliases": [
      "bio-metabolomics-targeted-analysis",
      "靶向代谢物质谱分析"
    ]
  },
  "bio-metabolomics-lipidomics": {
    "name": "脂质组学分析",
    "description": "输入脂质组学峰表与脂质类别信息，做类别感知归一化和差异检验，输出脂质注释、丰度变化和通路解释。",
    "domainId": "life-sciences",
    "subjectId": "proteomics-microbiome",
    "directionId": "proteomics-metabolomics",
    "aliases": [
      "bio-metabolomics-lipidomics",
      "脂质组学分析"
    ]
  },
  "bio-metabolomics-metabolite-annotation": {
    "name": "代谢物注释与置信分级",
    "description": "输入 LC-MS/MS 谱图与候选库，匹配碎片和保留时间并评定注释等级，输出代谢物身份及置信度。",
    "domainId": "life-sciences",
    "subjectId": "proteomics-microbiome",
    "directionId": "proteomics-metabolomics",
    "aliases": [
      "bio-metabolomics-metabolite-annotation",
      "代谢物注释与置信分级"
    ]
  },
  "bio-genome-assembly-hifi-assembly": {
    "name": "HiFi 基因组组装",
    "description": "输入 PacBio HiFi reads 和预估基因组大小，完成组装、去冗余与质量评估，输出 contig 级基因组。",
    "domainId": "life-sciences",
    "subjectId": "genomics",
    "directionId": "genomic-data-engineering",
    "aliases": [
      "bio-genome-assembly-hifi-assembly",
      "HiFi 基因组组装"
    ]
  },
  "bio-genome-assembly-metagenome-assembly": {
    "name": "宏基因组组装与分箱",
    "description": "输入 shotgun 宏基因组 reads，组装 contig、覆盖度分箱并评估完整度，输出 MAG 与污染度。",
    "domainId": "life-sciences",
    "subjectId": "genomics",
    "directionId": "genomic-data-engineering",
    "aliases": [
      "bio-genome-assembly-metagenome-assembly",
      "宏基因组组装与分箱"
    ]
  },
  "bio-genome-assembly-scaffolding": {
    "name": "基因组脚手架构建",
    "description": "输入 contig 组装和长距离连接证据，排序定向并补 gap，输出更连续的染色体级 scaffolds。",
    "domainId": "life-sciences",
    "subjectId": "genomics",
    "directionId": "genomic-data-engineering",
    "aliases": [
      "bio-genome-assembly-scaffolding",
      "基因组脚手架构建"
    ]
  },
  "bio-genome-annotation-eukaryotic-gene-prediction": {
    "name": "真核基因结构预测",
    "description": "输入组装基因组和 RNA/蛋白证据，预测基因、外显子和转录本，输出带证据支持的基因模型。",
    "domainId": "life-sciences",
    "subjectId": "genomics",
    "directionId": "functional-genomics",
    "aliases": [
      "bio-genome-annotation-eukaryotic-gene-prediction",
      "真核基因结构预测"
    ]
  },
  "bio-genome-annotation-annotation-transfer": {
    "name": "跨物种注释迁移",
    "description": "输入参考注释与目标基因组比对，投影基因和外显子并判定完整性，输出目标物种注释。",
    "domainId": "life-sciences",
    "subjectId": "genomics",
    "directionId": "functional-genomics",
    "aliases": [
      "bio-genome-annotation-annotation-transfer",
      "跨物种注释迁移"
    ]
  },
  "bio-genome-annotation-ncrna-annotation": {
    "name": "非编码 RNA 注释",
    "description": "输入基因组序列和 RNA-seq 证据，用协方差模型与专项工具注释 ncRNA，输出家族、坐标和置信度。",
    "domainId": "life-sciences",
    "subjectId": "genomics",
    "directionId": "functional-genomics",
    "aliases": [
      "bio-genome-annotation-ncrna-annotation",
      "非编码 RNA 注释"
    ]
  },
  "bio-long-read-sequencing-clair3-variants": {
    "name": "长读长变异检测",
    "description": "输入 PacBio 或 Nanopore 比对文件，用 Clair3 调用 SNV/indel 并过滤，输出高置信变异集。",
    "domainId": "life-sciences",
    "subjectId": "genomics",
    "directionId": "variant-calling",
    "aliases": [
      "bio-long-read-sequencing-clair3-variants",
      "长读长变异检测"
    ]
  },
  "bio-long-read-sequencing-nanopore-methylation": {
    "name": "Nanopore 甲基化检测",
    "description": "输入 Nanopore 电信号或比对读段，调用 CpG/非 CpG 甲基化并归一化，输出样本甲基化图谱。",
    "domainId": "life-sciences",
    "subjectId": "epigenomics",
    "directionId": "chromatin-profiling",
    "aliases": [
      "bio-long-read-sequencing-nanopore-methylation",
      "Nanopore 甲基化检测"
    ]
  },
  "bio-long-read-sequencing-structural-variants": {
    "name": "长读长结构变异检测",
    "description": "输入长读长比对和参考基因组，检测缺失、插入、倒位和易位并合并，输出结构变异及断点。",
    "domainId": "life-sciences",
    "subjectId": "genomics",
    "directionId": "variant-calling",
    "aliases": [
      "bio-long-read-sequencing-structural-variants",
      "长读长结构变异检测"
    ]
  },
  "bio-structural-biology-interface-analysis": {
    "name": "蛋白界面与埋藏面积分析",
    "description": "输入复合物结构，定义接触并计算埋藏面积和界面残基，输出界面、表位和稳定性证据。",
    "domainId": "drug-structure",
    "subjectId": "structural-biology",
    "directionId": "structure-prediction",
    "aliases": [
      "bio-structural-biology-interface-analysis",
      "蛋白界面与埋藏面积分析"
    ]
  },
  "bio-structural-biology-binding-site-detection": {
    "name": "蛋白口袋与可成药位点识别",
    "description": "输入 apo 或预测蛋白结构，检测表面空腔并评估可成药性，输出候选口袋和排序。",
    "domainId": "drug-structure",
    "subjectId": "structural-biology",
    "directionId": "structure-prediction",
    "aliases": [
      "bio-structural-biology-binding-site-detection",
      "蛋白口袋与可成药位点识别"
    ]
  },
  "bio-structural-biology-structure-validation": {
    "name": "蛋白结构可靠性验证",
    "description": "输入实验或预测结构，检查分辨率、几何、pLDDT/PAE 等指标，输出可用区域与风险说明。",
    "domainId": "drug-structure",
    "subjectId": "structural-biology",
    "directionId": "structure-prediction",
    "aliases": [
      "bio-structural-biology-structure-validation",
      "蛋白结构可靠性验证"
    ]
  },
  "bio-comparative-genomics-positive-selection": {
    "name": "正选择与适应性进化分析",
    "description": "输入多物种 codon 比对和系统树，用 PAML/HyPhy 检验 dN/dS，输出受选择基因、位点和分支。",
    "domainId": "life-sciences",
    "subjectId": "genomics",
    "directionId": "comparative-phylo",
    "aliases": [
      "bio-comparative-genomics-positive-selection",
      "正选择与适应性进化分析"
    ]
  },
  "bio-comparative-genomics-pangenome-analysis": {
    "name": "泛基因组构建与分析",
    "description": "输入多个基因组或组装，构建核心与附属基因集或泛基因组图，输出基因存在缺失和结构变异。",
    "domainId": "life-sciences",
    "subjectId": "genomics",
    "directionId": "comparative-phylo",
    "aliases": [
      "bio-comparative-genomics-pangenome-analysis",
      "泛基因组构建与分析"
    ]
  },
  "bio-comparative-genomics-synteny-analysis": {
    "name": "共线性与基因组重排分析",
    "description": "输入多物种基因组和注释，检测共线块与重排，输出同源区块、倒位和易位。",
    "domainId": "life-sciences",
    "subjectId": "genomics",
    "directionId": "comparative-phylo",
    "aliases": [
      "bio-comparative-genomics-synteny-analysis",
      "共线性与基因组重排分析"
    ]
  },
  "bio-population-genetics-selection-statistics": {
    "name": "群体选择信号扫描",
    "description": "输入群体变异和单倍型数据，计算 FST、iHS、XP-EHH 等统计量，输出候选选择区域。",
    "domainId": "life-sciences",
    "subjectId": "genomics",
    "directionId": "population-genomics",
    "aliases": [
      "bio-population-genetics-selection-statistics",
      "群体选择信号扫描"
    ]
  },
  "bio-population-genetics-rare-variant-association": {
    "name": "罕见变异关联分析",
    "description": "输入基因型、表型和协变量，按基因或区域做 burden/SKAT 检验，输出关联信号和掩码说明。",
    "domainId": "life-sciences",
    "subjectId": "genomics",
    "directionId": "population-genomics",
    "aliases": [
      "bio-population-genetics-rare-variant-association",
      "罕见变异关联分析"
    ]
  },
  "bio-causal-genomics-colocalization-analysis": {
    "name": "共定位分析",
    "description": "输入 GWAS 与 eQTL/pQTL 汇总统计，估计共享因果变异后验，输出共定位证据和敏感性问题。",
    "domainId": "life-sciences",
    "subjectId": "genomics",
    "directionId": "variant-effect-prediction",
    "aliases": [
      "bio-causal-genomics-colocalization-analysis",
      "共定位分析"
    ]
  },
  "bio-causal-genomics-fine-mapping": {
    "name": "精细定位因果变异",
    "description": "输入 GWAS 汇总统计和 LD 参考，构建可信集并整合功能先验，输出候选因果变异及后验概率。",
    "domainId": "life-sciences",
    "subjectId": "genomics",
    "directionId": "variant-effect-prediction",
    "aliases": [
      "bio-causal-genomics-fine-mapping",
      "精细定位因果变异"
    ]
  },
  "bio-causal-genomics-proteome-mr-drug-target": {
    "name": "蛋白组孟德尔随机化靶点评估",
    "description": "输入 cis-pQTL、结局 GWAS 和共定位结果，做蛋白靶点 MR 与安全性扫描，输出靶点优先级。",
    "domainId": "life-sciences",
    "subjectId": "genomics",
    "directionId": "variant-effect-prediction",
    "aliases": [
      "bio-causal-genomics-proteome-mr-drug-target",
      "蛋白组孟德尔随机化靶点评估"
    ]
  },
  "bio-phylogenetics-divergence-dating": {
    "name": "分子钟分歧时间估计",
    "description": "输入序列比对、系统树和化石或采样日期校准，估计节点年龄，输出时间树和不确定性区间。",
    "domainId": "life-sciences",
    "subjectId": "genomics",
    "directionId": "comparative-phylo",
    "aliases": [
      "bio-phylogenetics-divergence-dating",
      "分子钟分歧时间估计"
    ]
  },
  "bio-phylogenetics-modern-tree-inference": {
    "name": "现代系统发育树推断",
    "description": "输入多序列比对和替代模型，用最大似然或贝叶斯方法建树，输出带支持率的系统树。",
    "domainId": "life-sciences",
    "subjectId": "genomics",
    "directionId": "comparative-phylo",
    "aliases": [
      "bio-phylogenetics-modern-tree-inference",
      "现代系统发育树推断"
    ]
  },
  "bio-gene-regulatory-networks-differential-networks": {
    "name": "差异基因调控网络分析",
    "description": "输入两组表达矩阵和网络构建参数，比较边或模块变化，输出疾病相关网络差异和关键节点。",
    "domainId": "life-sciences",
    "subjectId": "epigenomics",
    "directionId": "gene-pathway",
    "aliases": [
      "bio-gene-regulatory-networks-differential-networks",
      "差异基因调控网络分析"
    ]
  },
  "bio-gene-regulatory-networks-perturbation-simulation": {
    "name": "基因调控网络扰动模拟",
    "description": "输入调控网络和候选扰动，模拟敲除或过表达传播，输出受影响基因模块和预测表型。",
    "domainId": "life-sciences",
    "subjectId": "genomics",
    "directionId": "regulatory-genomics",
    "aliases": [
      "bio-gene-regulatory-networks-perturbation-simulation",
      "基因调控网络扰动模拟"
    ]
  },
  "bio-multi-omics-integration-mofa-integration": {
    "name": "MOFA 多组学因子整合",
    "description": "输入多组学矩阵和样本分组，学习共享与特异因子，输出因子载荷、样本嵌入和组学贡献。",
    "domainId": "life-sciences",
    "subjectId": "bioinfo-workflow",
    "directionId": "bioinfo-tools",
    "aliases": [
      "bio-multi-omics-integration-mofa-integration",
      "MOFA 多组学因子整合"
    ]
  },
  "bio-multi-omics-integration-similarity-network": {
    "name": "相似性网络融合多组学",
    "description": "输入多组学样本相似性矩阵，融合网络并聚类，输出样本亚型和组学间一致性。",
    "domainId": "life-sciences",
    "subjectId": "bioinfo-workflow",
    "directionId": "bioinfo-tools",
    "aliases": [
      "bio-multi-omics-integration-similarity-network",
      "相似性网络融合多组学"
    ]
  },
  "bio-systems-biology-context-specific-models": {
    "name": "组织特异代谢模型构建",
    "description": "输入通用代谢网络和组学表达，构建上下文特异模型，输出组织或疾病状态下的活跃反应。",
    "domainId": "life-sciences",
    "subjectId": "proteomics-microbiome",
    "directionId": "metabolic-modeling",
    "aliases": [
      "bio-systems-biology-context-specific-models",
      "组织特异代谢模型构建"
    ]
  },
  "bio-systems-biology-strain-design": {
    "name": "微生物菌株代谢设计",
    "description": "输入基因组尺度代谢模型和设计目标，计算敲除或过表达策略，输出候选菌株改造方案。",
    "domainId": "life-sciences",
    "subjectId": "proteomics-microbiome",
    "directionId": "metabolic-modeling",
    "aliases": [
      "bio-systems-biology-strain-design",
      "微生物菌株代谢设计"
    ]
  },
  "bio-temporal-genomics-circadian-rhythms": {
    "name": "昼夜节律分析",
    "description": "输入时间序列表达或活动数据，拟合周期模型并检验振幅，输出节律基因、相位和置信度。",
    "domainId": "life-sciences",
    "subjectId": "transcriptomics",
    "directionId": "differential-enrichment",
    "aliases": [
      "bio-temporal-genomics-circadian-rhythms",
      "昼夜节律分析"
    ]
  },
  "bio-temporal-genomics-differential-rhythmicity": {
    "name": "差异节律性分析",
    "description": "输入多条件时间序列，比较周期、振幅和相位变化，输出条件间节律差异及通路解释。",
    "domainId": "life-sciences",
    "subjectId": "transcriptomics",
    "directionId": "trajectory-analysis",
    "aliases": [
      "bio-temporal-genomics-differential-rhythmicity",
      "差异节律性分析"
    ]
  },
  "bio-clinical-biostatistics-adaptive-designs": {
    "name": "自适应临床试验设计",
    "description": "输入终点、期中分析和决策规则，模拟样本量与停止边界，输出自适应设计的情景评估。",
    "domainId": "methods",
    "subjectId": "biostatistics",
    "directionId": "statistical-modeling",
    "aliases": [
      "bio-clinical-biostatistics-adaptive-designs",
      "自适应临床试验设计"
    ]
  },
  "bio-clinical-biostatistics-missing-data-sensitivity": {
    "name": "缺失数据敏感性分析",
    "description": "输入含缺失的临床数据集和缺失机制假设，比较完整案例与多重插补，输出结论稳健性。",
    "domainId": "methods",
    "subjectId": "biostatistics",
    "directionId": "statistical-modeling",
    "aliases": [
      "bio-clinical-biostatistics-missing-data-sensitivity",
      "缺失数据敏感性分析"
    ]
  },
  "bio-clinical-biostatistics-subgroup-analysis": {
    "name": "临床试验亚组分析",
    "description": "输入试验数据和预设亚组，估计交互效应并控制多重性，输出亚组森林图和解释边界。",
    "domainId": "methods",
    "subjectId": "biostatistics",
    "directionId": "statistical-modeling",
    "aliases": [
      "bio-clinical-biostatistics-subgroup-analysis",
      "临床试验亚组分析"
    ]
  },
  "bio-clinical-biostatistics-multiplicity-graphical": {
    "name": "多重检验图形化控制",
    "description": "输入多个假设及检验依赖关系，构建图形化检验流程，输出可控 FWER 的决策结果。",
    "domainId": "methods",
    "subjectId": "biostatistics",
    "directionId": "statistical-modeling",
    "aliases": [
      "bio-clinical-biostatistics-multiplicity-graphical",
      "多重检验图形化控制"
    ]
  },
  "bio-single-cell-cnv-inference": {
    "name": "单细胞拷贝数推断",
    "description": "输入 scRNA-seq 表达和正常参考，推断细胞级 CNV 并聚类，输出恶性细胞和克隆结构。",
    "domainId": "life-sciences",
    "subjectId": "single-cell",
    "directionId": "single-cell-analysis",
    "aliases": [
      "bio-single-cell-cnv-inference",
      "单细胞拷贝数推断"
    ]
  },
  "bio-single-cell-doublet-detection": {
    "name": "单细胞双细胞检测",
    "description": "输入 scRNA-seq 计数矩阵和预期双细胞率，运行多方法检测，输出双细胞标签和过滤建议。",
    "domainId": "life-sciences",
    "subjectId": "single-cell",
    "directionId": "single-cell-analysis",
    "aliases": [
      "bio-single-cell-doublet-detection",
      "单细胞双细胞检测"
    ]
  },
  "bio-single-cell-cell-communication": {
    "name": "单细胞细胞通讯分析",
    "description": "输入单细胞表达和细胞类型注释，推断配体受体互作并比较条件，输出通讯网络和关键通路。",
    "domainId": "life-sciences",
    "subjectId": "single-cell",
    "directionId": "single-cell-analysis",
    "aliases": [
      "bio-single-cell-cell-communication",
      "单细胞细胞通讯分析"
    ]
  },
  "bio-chemoinformatics-protac-degraders": {
    "name": "PROTAC 与分子胶设计",
    "description": "输入靶蛋白、E3 连接酶和连接链条件，评估三元复合物与降解剂参数，输出候选降解剂设计。",
    "domainId": "drug-structure",
    "subjectId": "chem-tools",
    "directionId": "cheminformatics",
    "aliases": [
      "bio-chemoinformatics-protac-degraders",
      "PROTAC 与分子胶设计"
    ]
  },
  "bio-chemoinformatics-free-energy-calculations": {
    "name": "结合自由能计算",
    "description": "输入蛋白-配体结构和扰动图，运行 FEP/ABFE 计算与循环闭合检查，输出相对或绝对结合自由能。",
    "domainId": "drug-structure",
    "subjectId": "chem-tools",
    "directionId": "cheminformatics",
    "aliases": [
      "bio-chemoinformatics-free-energy-calculations",
      "结合自由能计算"
    ]
  },
  "bio-workflows-somatic-variant-pipeline": {
    "name": "肿瘤体细胞变异全流程",
    "description": "输入肿瘤-正常配对测序，完成污染估计、方向偏倚过滤和体细胞调用，输出可注释的 SNV/indel 与 SV。",
    "domainId": "life-sciences",
    "subjectId": "genomics",
    "directionId": "variant-calling",
    "aliases": [
      "bio-workflows-somatic-variant-pipeline",
      "肿瘤体细胞变异全流程"
    ]
  },
  "bio-workflows-multiome-pipeline": {
    "name": "单细胞多组学联合流程",
    "description": "输入 10x Multiome RNA+ATAC 数据，完成双模态质控、联合嵌入和峰基因关联，输出细胞类型与调控图谱。",
    "domainId": "life-sciences",
    "subjectId": "single-cell",
    "directionId": "single-cell-analysis",
    "aliases": [
      "bio-workflows-multiome-pipeline",
      "单细胞多组学联合流程"
    ]
  },
  "bio-workflows-liquid-biopsy-pipeline": {
    "name": "液体活检全流程",
    "description": "输入血浆 cfDNA 测序，完成 UMI 纠错、CHIP 扣除、肿瘤分数和纵向追踪，输出 MRD 监测结果。",
    "domainId": "clinical",
    "subjectId": "clinical-practice",
    "directionId": "clinical-decisions",
    "aliases": [
      "bio-workflows-liquid-biopsy-pipeline",
      "液体活检全流程"
    ]
  },
  "bio-workflows-tcr-pipeline": {
    "name": "TCR/BCR 免疫组库全流程",
    "description": "输入 bulk 或单细胞 VDJ 测序，完成克隆型、多样性、SHM 和谱系分析，输出免疫组库报告。",
    "domainId": "life-sciences",
    "subjectId": "proteomics-microbiome",
    "directionId": "microbiome-immune",
    "aliases": [
      "bio-workflows-tcr-pipeline",
      "TCR/BCR 免疫组库全流程"
    ]
  },
  "bio-clinical-bayesian-trials": {
    "name": "贝叶斯临床试验设计",
    "description": "输入先验分布、试验终点和样本方案，执行贝叶斯功效模拟与后验决策分析，输出试验设计和决策阈值。",
    "domainId": "methods",
    "subjectId": "biostatistics",
    "directionId": "statistical-modeling",
    "aliases": [
      "bio-clinical-bayesian-trials",
      "贝叶斯临床试验设计"
    ]
  },
  "bio-clinical-categorical-tests": {
    "name": "临床分类变量关联检验",
    "description": "输入临床分类结局和分组变量，选择卡方、Fisher 或趋势检验并评估效应量与置信区间，输出规范的关联分析结果。",
    "domainId": "methods",
    "subjectId": "biostatistics",
    "directionId": "statistical-modeling",
    "aliases": [
      "bio-clinical-categorical-tests",
      "临床分类变量关联检验"
    ]
  },
  "bio-clinical-cdisc-data-handling": {
    "name": "CDISC 临床数据标准化",
    "description": "输入原始临床数据字典和受试者记录，按 SDTM/ADaM 结构映射变量并做一致性检查，输出可追溯的临床试验分析数据集。",
    "domainId": "methods",
    "subjectId": "biostatistics",
    "directionId": "statistical-modeling",
    "aliases": [
      "bio-clinical-cdisc-data-handling",
      "CDISC 临床数据标准化"
    ]
  },
  "bio-clinical-effect-measures": {
    "name": "临床试验效应量估计",
    "description": "输入二分类、连续或时间结局，计算风险差、风险比、优势比和均值差及置信区间，输出可解释的治疗效应量。",
    "domainId": "methods",
    "subjectId": "biostatistics",
    "directionId": "statistical-modeling",
    "aliases": [
      "bio-clinical-effect-measures",
      "临床试验效应量估计"
    ]
  },
  "bio-clinical-logistic-regression": {
    "name": "临床结局 Logistic 回归",
    "description": "输入患者结局、暴露和协变量，拟合校正后的 Logistic 回归并检查共线性与拟合，输出风险比和预测概率。",
    "domainId": "methods",
    "subjectId": "biostatistics",
    "directionId": "statistical-modeling",
    "aliases": [
      "bio-clinical-logistic-regression",
      "临床结局 Logistic 回归"
    ]
  },
  "bio-clinical-power-sample-size": {
    "name": "临床试验样本量与功效",
    "description": "输入主要终点、预期效应、显著性水平和脱落率，计算样本量与统计功效并做敏感性场景，输出可复现的试验规模依据。",
    "domainId": "methods",
    "subjectId": "study-design",
    "directionId": "sample-size",
    "aliases": [
      "bio-clinical-power-sample-size",
      "临床试验样本量与功效"
    ]
  },
  "bio-clinical-survival-analysis": {
    "name": "临床试验生存分析",
    "description": "输入随访时间、事件状态和治疗组，完成 Kaplan-Meier、Cox 回归与比例风险检查，输出生存曲线和风险比。",
    "domainId": "clinical",
    "subjectId": "clinical-statistics",
    "directionId": "clinical-ml",
    "aliases": [
      "bio-clinical-survival-analysis",
      "临床试验生存分析"
    ]
  },
  "bio-experimental-batch-design": {
    "name": "批次实验设计",
    "description": "输入样本、处理组和批次限制，生成随机化与区组方案并检查混杂，输出可执行的批次平衡设计。",
    "domainId": "methods",
    "subjectId": "study-design",
    "directionId": "experimental-design",
    "aliases": [
      "bio-experimental-batch-design",
      "批次实验设计"
    ]
  },
  "bio-experimental-multiple-testing": {
    "name": "高通量多重检验校正",
    "description": "输入多终点或多组学检验结果，按 FDR、Bonferroni 或分层策略校正并报告错误控制水平，输出可审计的显著性结果。",
    "domainId": "methods",
    "subjectId": "biostatistics",
    "directionId": "statistical-modeling",
    "aliases": [
      "bio-experimental-multiple-testing",
      "高通量多重检验校正"
    ]
  },
  "bio-ml-biomarker-discovery": {
    "name": "生物标志物特征筛选",
    "description": "输入临床表型和组学特征矩阵，执行稳定特征选择、交叉验证与泄漏控制，输出候选生物标志物组合。",
    "domainId": "clinical",
    "subjectId": "clinical-statistics",
    "directionId": "clinical-ml",
    "aliases": [
      "bio-ml-biomarker-discovery",
      "生物标志物特征筛选"
    ]
  },
  "bio-ml-model-validation": {
    "name": "生物医学模型验证",
    "description": "输入训练集、外部验证集和预测模型，评估区分度、校准、稳健性与数据泄漏风险，输出模型适用边界。",
    "domainId": "clinical",
    "subjectId": "clinical-statistics",
    "directionId": "clinical-ml",
    "aliases": [
      "bio-ml-model-validation",
      "生物医学模型验证"
    ]
  },
  "bio-ml-omics-classifiers": {
    "name": "组学分类模型构建",
    "description": "输入高维组学矩阵和样本标签，构建惩罚回归或树模型并在独立数据上验证，输出分类性能和特征解释。",
    "domainId": "clinical",
    "subjectId": "clinical-statistics",
    "directionId": "clinical-ml",
    "aliases": [
      "bio-ml-omics-classifiers",
      "组学分类模型构建"
    ]
  },
  "bio-ml-prediction-explanation": {
    "name": "组学模型可解释性分析",
    "description": "输入训练好的组学分类器和特征数据，计算全局与局部重要性并检查稳定性，输出可解释的特征贡献报告。",
    "domainId": "clinical",
    "subjectId": "clinical-statistics",
    "directionId": "clinical-ml",
    "aliases": [
      "bio-ml-prediction-explanation",
      "组学模型可解释性分析"
    ]
  },
  "bio-ml-predictive-survival": {
    "name": "临床预测性生存建模",
    "description": "输入时间到事件数据和协变量，构建并交叉验证生存预测模型，评估时间依赖区分度与校准，输出风险分层结果。",
    "domainId": "clinical",
    "subjectId": "clinical-statistics",
    "directionId": "clinical-ml",
    "aliases": [
      "bio-ml-predictive-survival",
      "临床预测性生存建模"
    ]
  },
  "bio-workflow-clinical-trial": {
    "name": "临床试验分析全流程",
    "description": "输入试验方案、受试者数据和终点定义，串联数据核查、统计分析与敏感性检查，输出可复现的试验分析包。",
    "domainId": "methods",
    "subjectId": "study-design",
    "directionId": "experimental-design",
    "aliases": [
      "bio-workflow-clinical-trial",
      "临床试验分析全流程"
    ]
  },
  "bio-workflow-gwas": {
    "name": "GWAS 分析全流程",
    "description": "输入基因型、表型和协变量，完成质控、关联检验、群体结构校正和结果汇总，输出可复现的关联分析结果。",
    "domainId": "life-sciences",
    "subjectId": "genomics",
    "directionId": "population-genomics",
    "aliases": [
      "bio-workflow-gwas",
      "GWAS 分析全流程"
    ]
  },
  "bio-acmg-variant-classification": {
    "name": "ACMG/AMP 变异分级",
    "description": "输入临床变异及其证据项，按 ACMG/AMP 规则组合致病性证据并检查冲突，输出分级结果和证据追踪。",
    "domainId": "clinical",
    "subjectId": "evidence-medicine",
    "directionId": "evidence-quality",
    "aliases": [
      "bio-acmg-variant-classification",
      "ACMG/AMP 变异分级"
    ]
  },
  "bio-clinical-hla-typing": {
    "name": "HLA 临床分型",
    "description": "输入测序读段或基因型，调用 HLA 等位基因并检查模棱两可结果，输出可供临床解释的分型与置信信息。",
    "domainId": "clinical",
    "subjectId": "clinical-practice",
    "directionId": "clinical-decisions",
    "aliases": [
      "bio-clinical-hla-typing",
      "HLA 临床分型"
    ]
  },
  "bio-clinical-msi-detection": {
    "name": "微卫星不稳定检测",
    "description": "输入肿瘤测序数据和微卫星位点，计算不稳定程度并结合临床阈值解释，输出 MSI 状态与证据摘要。",
    "domainId": "clinical",
    "subjectId": "evidence-medicine",
    "directionId": "evidence-quality",
    "aliases": [
      "bio-clinical-msi-detection",
      "微卫星不稳定检测"
    ]
  },
  "bio-clinical-pharmacogenomics": {
    "name": "药物基因组学解释",
    "description": "输入药物、基因型和人群信息，解析星号等位基因、活性评分及 CPIC/DPWG 建议，输出用药风险解释。",
    "domainId": "clinical",
    "subjectId": "clinical-pharmacology",
    "directionId": "clinical-pharmacology",
    "aliases": [
      "bio-clinical-pharmacogenomics",
      "药物基因组学解释"
    ]
  },
  "bio-clinical-polygenic-risk": {
    "name": "多基因风险评分构建",
    "description": "输入 GWAS 汇总统计和目标人群基因型，构建、校准并验证多基因风险评分，输出分层结果和适用边界。",
    "domainId": "life-sciences",
    "subjectId": "genomics",
    "directionId": "variant-effect-prediction",
    "aliases": [
      "bio-clinical-polygenic-risk",
      "多基因风险评分构建"
    ]
  },
  "bio-clinical-somatic-signatures": {
    "name": "肿瘤突变特征分析",
    "description": "输入体细胞突变谱和参考特征库，提取突变签名并评估暴露与临床关联，输出签名贡献和解释。",
    "domainId": "life-sciences",
    "subjectId": "genomics",
    "directionId": "variant-calling",
    "aliases": [
      "bio-clinical-somatic-signatures",
      "肿瘤突变特征分析"
    ]
  },
  "bio-clinical-tumor-mutational-burden": {
    "name": "肿瘤突变负荷计算",
    "description": "输入肿瘤体细胞突变和可评估基因组范围，统一 TMB 计算口径并评估阈值，输出可用于免疫治疗研究的负荷结果。",
    "domainId": "life-sciences",
    "subjectId": "genomics",
    "directionId": "variant-effect-prediction",
    "aliases": [
      "bio-clinical-tumor-mutational-burden",
      "肿瘤突变负荷计算"
    ]
  },
  "bio-clinical-variant-prioritization": {
    "name": "罕见病变异优先级排序",
    "description": "输入先证者及家系变异、表型和遗传模式，结合频率与功能证据排序候选变异，输出可复核的优先列表。",
    "domainId": "life-sciences",
    "subjectId": "genomics",
    "directionId": "variant-effect-prediction",
    "aliases": [
      "bio-clinical-variant-prioritization",
      "罕见病变异优先级排序"
    ]
  },
  "bio-epi-amr-surveillance": {
    "name": "抗菌耐药基因组监测",
    "description": "输入病原基因组和耐药基因库，识别耐药决定因子并汇总样本分布，输出可用于监测的耐药谱。",
    "domainId": "clinical",
    "subjectId": "public-health",
    "directionId": "outbreak-modeling",
    "aliases": [
      "bio-epi-amr-surveillance",
      "抗菌耐药基因组监测"
    ]
  },
  "bio-epi-pathogen-typing": {
    "name": "病原体分子分型",
    "description": "输入病原基因组或核心基因序列，执行多位点或全基因组分型并解析克隆关系，输出可追溯的型别结果。",
    "domainId": "clinical",
    "subjectId": "public-health",
    "directionId": "outbreak-modeling",
    "aliases": [
      "bio-epi-pathogen-typing",
      "病原体分子分型"
    ]
  },
  "bio-epi-phylodynamics": {
    "name": "病原系统动力学分析",
    "description": "输入带采样时间的病原序列，重建时间尺度系统树并估计传播速率，输出疫情演化与不确定性区间。",
    "domainId": "clinical",
    "subjectId": "public-health",
    "directionId": "outbreak-modeling",
    "aliases": [
      "bio-epi-phylodynamics",
      "病原系统动力学分析"
    ]
  },
  "bio-epi-transmission-inference": {
    "name": "病原传播链推断",
    "description": "输入病例序列、采样时间和流行病学信息，估计传播簇与方向并标注不确定性，输出传播网络证据。",
    "domainId": "clinical",
    "subjectId": "public-health",
    "directionId": "outbreak-modeling",
    "aliases": [
      "bio-epi-transmission-inference",
      "病原传播链推断"
    ]
  },
  "bio-variant-clinical-interpretation": {
    "name": "临床变异解读工作流",
    "description": "输入肿瘤或胚系 VCF、表型和人群频率，完成规范化、注释与证据分级，输出可追溯的临床变异报告。",
    "domainId": "life-sciences",
    "subjectId": "genomics",
    "directionId": "variant-effect-prediction",
    "aliases": [
      "bio-variant-clinical-interpretation",
      "临床变异解读工作流"
    ]
  },
  "bio-variant-filtering-best-practices": {
    "name": "变异过滤最佳实践",
    "description": "输入原始变异调用和质控指标，按深度、质量、基因型与范围过滤并记录规则，输出可复现的高置信变异集。",
    "domainId": "life-sciences",
    "subjectId": "genomics",
    "directionId": "variant-calling",
    "aliases": [
      "bio-variant-filtering-best-practices",
      "变异过滤最佳实践"
    ]
  },
  "bio-variant-gatk-calling": {
    "name": "GATK 生殖系变异检测",
    "description": "输入比对文件和参考基因组，执行局部重比对、碱基质量校正和 HaplotypeCaller，输出标准 VCF。",
    "domainId": "life-sciences",
    "subjectId": "genomics",
    "directionId": "variant-calling",
    "aliases": [
      "bio-variant-gatk-calling",
      "GATK 生殖系变异检测"
    ]
  },
  "bio-variant-deepvariant": {
    "name": "DeepVariant 深度学习变异检测",
    "description": "输入 BAM/CRAM 与参考基因组，运行 DeepVariant 推理并做结果校验，输出高精度变异调用。",
    "domainId": "life-sciences",
    "subjectId": "genomics",
    "directionId": "variant-calling",
    "aliases": [
      "bio-variant-deepvariant",
      "DeepVariant 深度学习变异检测"
    ]
  },
  "bio-variant-joint-calling": {
    "name": "多样本联合变异检测",
    "description": "输入多个样本的 gVCF 和样本元数据，执行联合基因分型与位点质量评估，输出批次一致的联合变异集。",
    "domainId": "life-sciences",
    "subjectId": "genomics",
    "directionId": "variant-calling",
    "aliases": [
      "bio-variant-joint-calling",
      "多样本联合变异检测"
    ]
  },
  "bio-variant-structural-calling": {
    "name": "结构变异检测与合并",
    "description": "输入比对文件或 SV caller 结果，检测缺失、插入、倒位和易位并合并断点，输出标准化结构变异集。",
    "domainId": "life-sciences",
    "subjectId": "genomics",
    "directionId": "variant-calling",
    "aliases": [
      "bio-variant-structural-calling",
      "结构变异检测与合并"
    ]
  },
  "bio-variant-normalization": {
    "name": "变异规范化与拆分",
    "description": "输入 VCF/BCF，统一参考等位基因、左对齐多等位位点并检查重复记录，输出可比较的规范化变异集。",
    "domainId": "life-sciences",
    "subjectId": "genomics",
    "directionId": "genomic-file-processing",
    "aliases": [
      "bio-variant-normalization",
      "变异规范化与拆分"
    ]
  },
  "bio-variant-vcf-statistics": {
    "name": "VCF 质量统计与筛选",
    "description": "输入多样本 VCF，统计位点质量、基因型缺失和样本异常并生成筛选建议，输出质控摘要。",
    "domainId": "life-sciences",
    "subjectId": "genomics",
    "directionId": "genomic-file-processing",
    "aliases": [
      "bio-variant-vcf-statistics",
      "VCF 质量统计与筛选"
    ]
  },
  "bio-variant-consensus-sequences": {
    "name": "变异共识序列构建",
    "description": "输入参考序列和已过滤变异，按样本基因型生成共识 FASTA 并记录掩码规则，输出可复现的个体序列。",
    "domainId": "life-sciences",
    "subjectId": "genomics",
    "directionId": "sequence-analysis",
    "aliases": [
      "bio-variant-consensus-sequences",
      "变异共识序列构建"
    ]
  },
  "bio-cnv-cnvkit": {
    "name": "CNVkit 拷贝数分析",
    "description": "输入肿瘤与对照测序数据，完成覆盖度校正、分段和拷贝数调用，输出基因级与区段级 CNV 结果。",
    "domainId": "life-sciences",
    "subjectId": "genomics",
    "directionId": "variant-calling",
    "aliases": [
      "bio-cnv-cnvkit",
      "CNVkit 拷贝数分析"
    ]
  },
  "bio-cnv-allele-specific": {
    "name": "等位基因特异拷贝数分析",
    "description": "输入杂合位点、测序深度和肿瘤纯度，估计等位基因特异拷贝数与克隆结构，输出等位状态和不确定性。",
    "domainId": "life-sciences",
    "subjectId": "genomics",
    "directionId": "variant-calling",
    "aliases": [
      "bio-cnv-allele-specific",
      "等位基因特异拷贝数分析"
    ]
  },
  "bio-cnv-focal-ecdna": {
    "name": "局灶扩增与染色体外 DNA",
    "description": "输入全基因组或 panel 拷贝数数据，识别局灶高扩增并评估 ecDNA 特征，输出候选癌基因扩增区域。",
    "domainId": "life-sciences",
    "subjectId": "genomics",
    "directionId": "variant-calling",
    "aliases": [
      "bio-cnv-focal-ecdna",
      "局灶扩增与染色体外 DNA"
    ]
  },
  "bio-cnv-hrd-scoring": {
    "name": "同源重组缺陷评分",
    "description": "输入 SNP、CNV 或基因组 scar 特征，计算 HRD 评分并核对阈值适用性，输出同源重组缺陷状态。",
    "domainId": "life-sciences",
    "subjectId": "genomics",
    "directionId": "variant-effect-prediction",
    "aliases": [
      "bio-cnv-hrd-scoring",
      "同源重组缺陷评分"
    ]
  },
  "bio-cnv-germline-interpretation": {
    "name": "胚系拷贝数变异解读",
    "description": "输入胚系 CNV、家系和临床表型，按频率、剂量敏感性和遗传模式分级，输出候选致病 CNV。",
    "domainId": "life-sciences",
    "subjectId": "genomics",
    "directionId": "variant-effect-prediction",
    "aliases": [
      "bio-cnv-germline-interpretation",
      "胚系拷贝数变异解读"
    ]
  },
  "bio-cnv-subclonal": {
    "name": "亚克隆拷贝数与肿瘤演化",
    "description": "输入多区域或纵向测序，推断亚克隆拷贝数和克隆比例，输出肿瘤演化与耐药相关模型。",
    "domainId": "life-sciences",
    "subjectId": "genomics",
    "directionId": "variant-calling",
    "aliases": [
      "bio-cnv-subclonal",
      "亚克隆拷贝数与肿瘤演化"
    ]
  },
  "bio-cnv-recurrent-drivers": {
    "name": "复发性与驱动拷贝数分析",
    "description": "输入多样本分段 CNV，识别复发区间并评估癌基因与抑癌基因影响，输出候选驱动拷贝数事件。",
    "domainId": "life-sciences",
    "subjectId": "genomics",
    "directionId": "variant-calling",
    "aliases": [
      "bio-cnv-recurrent-drivers",
      "复发性与驱动拷贝数分析"
    ]
  },
  "bio-assembly-short-read": {
    "name": "短读长基因组组装",
    "description": "输入双端短读长和质控指标，构建重叠群并评估连续性，输出可继续支架化的组装草图。",
    "domainId": "life-sciences",
    "subjectId": "genomics",
    "directionId": "genomic-data-engineering",
    "aliases": [
      "bio-assembly-short-read",
      "短读长基因组组装"
    ]
  },
  "bio-assembly-long-read": {
    "name": "长读长基因组组装",
    "description": "输入高噪声长读长和覆盖度信息，选择适合的组装策略并纠正错误，输出连续性与完整性评估。",
    "domainId": "life-sciences",
    "subjectId": "genomics",
    "directionId": "genomic-data-engineering",
    "aliases": [
      "bio-assembly-long-read",
      "长读长基因组组装"
    ]
  },
  "bio-assembly-polishing": {
    "name": "基因组组装抛光",
    "description": "输入草稿组装和短或长读长证据，迭代纠正碱基与 indel 错误并验证质量，输出抛光后的组装。",
    "domainId": "life-sciences",
    "subjectId": "genomics",
    "directionId": "genomic-data-engineering",
    "aliases": [
      "bio-assembly-polishing",
      "基因组组装抛光"
    ]
  },
  "bio-annotation-repeat": {
    "name": "重复序列与转座子注释",
    "description": "输入基因组序列和重复库，识别串联重复与转座子家族并输出坐标，提供后续基因注释掩码。",
    "domainId": "life-sciences",
    "subjectId": "genomics",
    "directionId": "functional-genomics",
    "aliases": [
      "bio-annotation-repeat",
      "重复序列与转座子注释"
    ]
  },
  "bio-annotation-functional": {
    "name": "基因组功能注释",
    "description": "输入基因模型和参考蛋白或结构域库，推断功能、通路与直系同源关系，输出可追溯的注释表。",
    "domainId": "life-sciences",
    "subjectId": "genomics",
    "directionId": "functional-genomics",
    "aliases": [
      "bio-annotation-functional",
      "基因组功能注释"
    ]
  },
  "bio-imputation-genotype": {
    "name": "基因型插补",
    "description": "输入稀疏基因型和参考单倍型面板，估计未分型位点剂量并检查质量，输出可分析的插补基因型。",
    "domainId": "life-sciences",
    "subjectId": "genomics",
    "directionId": "population-genomics",
    "aliases": [
      "bio-imputation-genotype",
      "基因型插补"
    ]
  },
  "bio-imputation-qc": {
    "name": "插补质量评估",
    "description": "输入插补结果和掩码真值，评估 call rate、剂量分布与插补准确度，输出位点和样本过滤建议。",
    "domainId": "life-sciences",
    "subjectId": "genomics",
    "directionId": "population-genomics",
    "aliases": [
      "bio-imputation-qc",
      "插补质量评估"
    ]
  },
  "bio-phasing-haplotype": {
    "name": "统计单倍型定相",
    "description": "输入未定相基因型和参考单倍型，估计染色体相位并报告 switch error 风险，输出可用的单倍型数据。",
    "domainId": "life-sciences",
    "subjectId": "genomics",
    "directionId": "population-genomics",
    "aliases": [
      "bio-phasing-haplotype",
      "统计单倍型定相"
    ]
  },
  "bio-expression-count-qc": {
    "name": "表达计数矩阵质量控制",
    "description": "输入 RNA-seq 计数矩阵和样本元数据，检查文库大小、零膨胀、离群样本与批次问题，输出可分析矩阵。",
    "domainId": "life-sciences",
    "subjectId": "transcriptomics",
    "directionId": "differential-enrichment",
    "aliases": [
      "bio-expression-count-qc",
      "表达计数矩阵质量控制"
    ]
  },
  "bio-expression-tximport": {
    "name": "转录本定量汇总",
    "description": "输入 Salmon、kallisto 或 RSEM 定量结果，汇总转录本到基因并保留样本映射，输出差异分析就绪矩阵。",
    "domainId": "life-sciences",
    "subjectId": "transcriptomics",
    "directionId": "differential-enrichment",
    "aliases": [
      "bio-expression-tximport",
      "转录本定量汇总"
    ]
  },
  "bio-expression-featurecounts": {
    "name": "比对结果表达计数",
    "description": "输入 BAM 和基因注释，按链方向与重叠规则生成表达计数，输出可复现的基因水平矩阵和计数日志。",
    "domainId": "life-sciences",
    "subjectId": "transcriptomics",
    "directionId": "differential-enrichment",
    "aliases": [
      "bio-expression-featurecounts",
      "比对结果表达计数"
    ]
  },
  "bio-single-cell-differential-abundance": {
    "name": "单细胞组成差异分析",
    "description": "输入细胞类型标签、样本分组和批次信息，检验细胞组成差异并校正混杂，输出组成效应与置信区间。",
    "domainId": "life-sciences",
    "subjectId": "single-cell",
    "directionId": "single-cell-analysis",
    "aliases": [
      "bio-single-cell-differential-abundance",
      "单细胞组成差异分析"
    ]
  },
  "bio-single-cell-hashing": {
    "name": "单细胞哈希去多重与双细胞识别",
    "description": "输入带 hashtag 的单细胞计数，去多重样本并识别跨样本双细胞，输出样本归属和双细胞标记。",
    "domainId": "life-sciences",
    "subjectId": "single-cell",
    "directionId": "single-cell-analysis",
    "aliases": [
      "bio-single-cell-hashing",
      "单细胞哈希去多重与双细胞识别"
    ]
  },
  "bio-single-cell-lineage-tracing": {
    "name": "单细胞谱系追踪分析",
    "description": "输入克隆条形码或遗传谱系标记，重建细胞克隆关系与分化路径，输出谱系树和克隆组成。",
    "domainId": "life-sciences",
    "subjectId": "single-cell",
    "directionId": "single-cell-analysis",
    "aliases": [
      "bio-single-cell-lineage-tracing",
      "单细胞谱系追踪分析"
    ]
  },
  "bio-single-cell-multimodal": {
    "name": "单细胞多模态整合",
    "description": "输入同一细胞的 RNA、ATAC 或蛋白数据，学习联合嵌入并评估模态对齐，输出整合后的多模态图谱。",
    "domainId": "life-sciences",
    "subjectId": "single-cell",
    "directionId": "single-cell-analysis",
    "aliases": [
      "bio-single-cell-multimodal",
      "单细胞多模态整合"
    ]
  },
  "bio-single-cell-reference-annotation": {
    "name": "单细胞参考图谱注释",
    "description": "输入查询单细胞数据和参考图谱，执行标签转移并校准不确定样本，输出细胞类型注释与置信度。",
    "domainId": "life-sciences",
    "subjectId": "single-cell",
    "directionId": "single-cell-analysis",
    "aliases": [
      "bio-single-cell-reference-annotation",
      "单细胞参考图谱注释"
    ]
  },
  "bio-spatial-neighborhoods": {
    "name": "空间邻域图构建",
    "description": "输入空间坐标和表达矩阵，构建邻域图并检验微环境富集，输出空间邻域和细胞互作候选。",
    "domainId": "life-sciences",
    "subjectId": "transcriptomics",
    "directionId": "single-cell-data",
    "aliases": [
      "bio-spatial-neighborhoods",
      "空间邻域图构建"
    ]
  },
  "bio-spatial-image-analysis": {
    "name": "空间转录组图像分析",
    "description": "输入组织图像和空间坐标，完成组织区域识别与图像表达配准，输出空间域和形态学关联结果。",
    "domainId": "life-sciences",
    "subjectId": "transcriptomics",
    "directionId": "single-cell-data",
    "aliases": [
      "bio-spatial-image-analysis",
      "空间转录组图像分析"
    ]
  },
  "bio-spatial-statistics": {
    "name": "空间转录组统计建模",
    "description": "输入空间坐标、表达矩阵和区域标签，检验空间自相关与邻域效应并控制多重比较，输出空间统计结果。",
    "domainId": "life-sciences",
    "subjectId": "transcriptomics",
    "directionId": "single-cell-data",
    "aliases": [
      "bio-spatial-statistics",
      "空间转录组统计建模"
    ]
  },
  "bio-spatial-proteomics": {
    "name": "空间蛋白组分析",
    "description": "输入空间蛋白标记强度和细胞分割结果，校正批次并检验邻域关联，输出细胞表型与空间组织模式。",
    "domainId": "life-sciences",
    "subjectId": "proteomics-microbiome",
    "directionId": "proteomics-metabolomics",
    "aliases": [
      "bio-spatial-proteomics",
      "空间蛋白组分析"
    ]
  },
  "bio-spatial-multiomics": {
    "name": "空间多组学整合",
    "description": "输入匹配的空间转录组和蛋白组数据，完成模态归一化与联合嵌入，输出空间多组学区域和跨模态关联。",
    "domainId": "life-sciences",
    "subjectId": "transcriptomics",
    "directionId": "single-cell-data",
    "aliases": [
      "bio-spatial-multiomics",
      "空间多组学整合"
    ]
  },
  "bio-multiomics-harmonization": {
    "name": "多组学数据协调",
    "description": "输入不同平台的多组学矩阵，校正尺度与批次并检查样本对齐，输出可联合分析的数据层。",
    "domainId": "life-sciences",
    "subjectId": "bioinfo-workflow",
    "directionId": "bioinfo-tools",
    "aliases": [
      "bio-multiomics-harmonization",
      "多组学数据协调"
    ]
  },
  "bio-multiomics-mixomics": {
    "name": "mixOmics 多组学整合",
    "description": "输入匹配的多组学矩阵，执行稀疏 PLS 或 DIABLO 整合并交叉验证，输出跨组学特征关联和分类表现。",
    "domainId": "life-sciences",
    "subjectId": "bioinfo-workflow",
    "directionId": "bioinfo-tools",
    "aliases": [
      "bio-multiomics-mixomics",
      "mixOmics 多组学整合"
    ]
  },
  "bio-proteomics-differential-abundance": {
    "name": "差异蛋白丰度分析",
    "description": "输入蛋白定量矩阵、样本分组和缺失模式，执行校正检验并控制假发现率，输出差异蛋白与效应量。",
    "domainId": "life-sciences",
    "subjectId": "proteomics-microbiome",
    "directionId": "proteomics-metabolomics",
    "aliases": [
      "bio-proteomics-differential-abundance",
      "差异蛋白丰度分析"
    ]
  },
  "bio-proteomics-spectral-libraries": {
    "name": "DIA 谱图库构建与评估",
    "description": "输入 DIA 质谱数据和参考谱图库，校准保留时间与碎片离子并评估匹配质量，输出可复用的定量谱图库。",
    "domainId": "life-sciences",
    "subjectId": "proteomics-microbiome",
    "directionId": "proteomics-metabolomics",
    "aliases": [
      "bio-proteomics-spectral-libraries",
      "DIA 谱图库构建与评估"
    ]
  },
  "bio-metabolomics-normalization-qc": {
    "name": "代谢组归一化与质量控制",
    "description": "输入代谢物峰表、样本元数据和内标，执行漂移校正、归一化与异常样本检查，输出分析就绪矩阵。",
    "domainId": "life-sciences",
    "subjectId": "proteomics-microbiome",
    "directionId": "proteomics-metabolomics",
    "aliases": [
      "bio-metabolomics-normalization-qc",
      "代谢组归一化与质量控制"
    ]
  },
  "bio-metabolomics-pathway": {
    "name": "代谢物通路映射",
    "description": "输入显著代谢物和通路数据库，完成代谢物 ID 统一与通路富集，输出可解释的代谢通路结果。",
    "domainId": "life-sciences",
    "subjectId": "proteomics-microbiome",
    "directionId": "proteomics-metabolomics",
    "aliases": [
      "bio-metabolomics-pathway",
      "代谢物通路映射"
    ]
  },
  "bio-metabolomics-statistical": {
    "name": "代谢组统计建模",
    "description": "输入代谢组峰表、分组和协变量，执行多变量统计与差异分析并校正多重检验，输出代谢物效应和判别模型。",
    "domainId": "life-sciences",
    "subjectId": "proteomics-microbiome",
    "directionId": "proteomics-metabolomics",
    "aliases": [
      "bio-metabolomics-statistical",
      "代谢组统计建模"
    ]
  },
  "bio-metabolomics-xcms": {
    "name": "XCMS 非靶向 LC-MS 预处理",
    "description": "输入原始 LC-MS 数据和样本序列，完成峰检测、对齐与分组，输出可追溯的代谢物特征矩阵。",
    "domainId": "life-sciences",
    "subjectId": "proteomics-microbiome",
    "directionId": "proteomics-metabolomics",
    "aliases": [
      "bio-metabolomics-xcms",
      "XCMS 非靶向 LC-MS 预处理"
    ]
  },
  "bio-metagenomics-contamination-controls": {
    "name": "宏基因组污染控制",
    "description": "输入样本、空白对照和分类结果，估计污染物并校正批次影响，输出污染来源和过滤后的群落数据。",
    "domainId": "life-sciences",
    "subjectId": "proteomics-microbiome",
    "directionId": "microbiome-immune",
    "aliases": [
      "bio-metagenomics-contamination-controls",
      "宏基因组污染控制"
    ]
  },
  "bio-metagenomics-kraken": {
    "name": "Kraken 宏基因组分类",
    "description": "输入宏基因组 reads 和 k-mer 数据库，完成快速分类与置信过滤，输出物种组成和未分类比例。",
    "domainId": "life-sciences",
    "subjectId": "proteomics-microbiome",
    "directionId": "microbiome-immune",
    "aliases": [
      "bio-metagenomics-kraken",
      "Kraken 宏基因组分类"
    ]
  },
  "bio-metagenomics-metaphlan": {
    "name": "MetaPhlAn 物种谱分析",
    "description": "输入宏基因组或宏转录组 reads，基于标记基因推断物种组成并做相对丰度分析，输出可比较的群落谱。",
    "domainId": "life-sciences",
    "subjectId": "proteomics-microbiome",
    "directionId": "microbiome-immune",
    "aliases": [
      "bio-metagenomics-metaphlan",
      "MetaPhlAn 物种谱分析"
    ]
  },
  "bio-microbiome-amplicon-processing": {
    "name": "16S 扩增子处理",
    "description": "输入双端 16S reads 和样本表，完成去噪、嵌合体过滤与特征表构建，输出 ASV 表和代表序列。",
    "domainId": "life-sciences",
    "subjectId": "proteomics-microbiome",
    "directionId": "microbiome-immune",
    "aliases": [
      "bio-microbiome-amplicon-processing",
      "16S 扩增子处理"
    ]
  },
  "bio-flow-compensation": {
    "name": "流式细胞补偿与变换",
    "description": "输入多色流式 FCS 文件和单染对照，计算补偿矩阵并做适当变换，输出可比较的荧光通道数据。",
    "domainId": "methods",
    "subjectId": "experimental-methods",
    "directionId": "cell-molecular",
    "aliases": [
      "bio-flow-compensation",
      "流式细胞补偿与变换"
    ]
  },
  "bio-flow-gating": {
    "name": "流式细胞门控分析",
    "description": "输入补偿后的 FCS 数据和设门策略，识别目标细胞群并报告门控比例，输出可复现的群体统计。",
    "domainId": "methods",
    "subjectId": "experimental-methods",
    "directionId": "cell-molecular",
    "aliases": [
      "bio-flow-gating",
      "流式细胞门控分析"
    ]
  },
  "bio-flow-differential": {
    "name": "流式细胞差异分析",
    "description": "输入多样本流式群比例或通道强度，校正批次并检验组间差异，输出免疫细胞群变化和效应量。",
    "domainId": "methods",
    "subjectId": "experimental-methods",
    "directionId": "cell-molecular",
    "aliases": [
      "bio-flow-differential",
      "流式细胞差异分析"
    ]
  },
  "bio-flow-qc": {
    "name": "流式细胞质量控制",
    "description": "输入 FCS 文件和实验元数据，检查事件数、补偿、通道漂移和异常样本，输出可审计的质控报告。",
    "domainId": "methods",
    "subjectId": "experimental-methods",
    "directionId": "assay-validation",
    "aliases": [
      "bio-flow-qc",
      "流式细胞质量控制"
    ]
  },
  "bio-immuno-mhc-binding": {
    "name": "MHC I 类结合预测",
    "description": "输入肽段序列和 HLA 等位基因，预测 MHC I 结合与加工可能性并校准阈值，输出候选表位排序。",
    "domainId": "life-sciences",
    "subjectId": "proteomics-microbiome",
    "directionId": "microbiome-immune",
    "aliases": [
      "bio-immuno-mhc-binding",
      "MHC I 类结合预测"
    ]
  },
  "bio-immuno-mhc-class-ii": {
    "name": "MHC II 类呈递预测",
    "description": "输入抗原序列和 HLA II 类等位基因，预测结合核心与呈递概率，输出 CD4 表位候选和不确定性。",
    "domainId": "life-sciences",
    "subjectId": "proteomics-microbiome",
    "directionId": "microbiome-immune",
    "aliases": [
      "bio-immuno-mhc-class-ii",
      "MHC II 类呈递预测"
    ]
  },
  "bio-systems-flux-balance": {
    "name": "通量平衡分析",
    "description": "输入代谢网络模型和培养基约束，求解通量与基因敲除效应，输出生长表型、副产物和必需基因结果。",
    "domainId": "life-sciences",
    "subjectId": "proteomics-microbiome",
    "directionId": "metabolic-modeling",
    "aliases": [
      "bio-systems-flux-balance",
      "通量平衡分析"
    ]
  },
  "bio-structural-preparation": {
    "name": "蛋白结构准备与修复",
    "description": "输入 PDB 或 mmCIF 结构，补全缺失原子、修复残基并分配质子化状态，输出可用于建模和对接的结构。",
    "domainId": "drug-structure",
    "subjectId": "structural-biology",
    "directionId": "structure-prediction",
    "aliases": [
      "bio-structural-preparation",
      "蛋白结构准备与修复"
    ]
  },
  "bio-structural-geometry": {
    "name": "蛋白几何与界面分析",
    "description": "输入蛋白或复合物结构，计算表面积、接触界面和几何特征，输出可比较的结构描述与候选界面。",
    "domainId": "drug-structure",
    "subjectId": "structural-biology",
    "directionId": "structure-prediction",
    "aliases": [
      "bio-structural-geometry",
      "蛋白几何与界面分析"
    ]
  },
  "bio-structural-alignment": {
    "name": "蛋白结构叠合与构象比较",
    "description": "输入两个或多个蛋白结构，执行原子对应与叠合并计算 RMSD，输出构象差异和可变区域。",
    "domainId": "drug-structure",
    "subjectId": "structural-biology",
    "directionId": "structure-prediction",
    "aliases": [
      "bio-structural-alignment",
      "蛋白结构叠合与构象比较"
    ]
  },
  "bio-structural-modification": {
    "name": "蛋白结构编辑与突变建模",
    "description": "输入基础结构和目标突变，生成突变体并检查冲突与局部能量，输出可用于后续计算的结构模型。",
    "domainId": "drug-structure",
    "subjectId": "structural-biology",
    "directionId": "structure-prediction",
    "aliases": [
      "bio-structural-modification",
      "蛋白结构编辑与突变建模"
    ]
  },
  "bio-chemo-admet": {
    "name": "分子 ADMET 性质预测",
    "description": "输入候选分子及结构信息，预测吸收、分布、代谢、排泄和毒性性质并标注模型适用域，输出优先级建议。",
    "domainId": "drug-structure",
    "subjectId": "medchem",
    "directionId": "adme-tox",
    "aliases": [
      "bio-chemo-admet",
      "分子 ADMET 性质预测"
    ]
  },
  "bio-chemo-covalent-design": {
    "name": "共价抑制剂设计",
    "description": "输入靶点结构和亲电弹头库，评估可逆或不可逆结合构象与反应性，输出候选共价抑制剂和风险提示。",
    "domainId": "drug-structure",
    "subjectId": "chem-tools",
    "directionId": "cheminformatics",
    "aliases": [
      "bio-chemo-covalent-design",
      "共价抑制剂设计"
    ]
  },
  "bio-chemo-pharmacophore": {
    "name": "药效团建模",
    "description": "输入活性分子集合或受体结构，提取药效团特征并筛选化合物，输出匹配分子和模型解释。",
    "domainId": "drug-structure",
    "subjectId": "chem-tools",
    "directionId": "cheminformatics",
    "aliases": [
      "bio-chemo-pharmacophore",
      "药效团建模"
    ]
  },
  "bio-chemo-pose-validation": {
    "name": "分子对接构象验证",
    "description": "输入对接构象、晶体参照和评分结果，检查姿态合理性、冲突与富集表现，输出可信度分层。",
    "domainId": "drug-structure",
    "subjectId": "molecular-recognition",
    "directionId": "molecular-docking",
    "aliases": [
      "bio-chemo-pose-validation",
      "分子对接构象验证"
    ]
  },
  "bio-chemo-retrosynthesis": {
    "name": "逆合成路线规划",
    "description": "输入目标分子和可用反应规则，搜索可执行的前体路线并评估步骤与可行性，输出候选合成路径。",
    "domainId": "drug-structure",
    "subjectId": "chem-tools",
    "directionId": "cheminformatics",
    "aliases": [
      "bio-chemo-retrosynthesis",
      "逆合成路线规划"
    ]
  },
  "bio-chemo-scaffold-analysis": {
    "name": "分子骨架与跃迁分析",
    "description": "输入化合物集合和活性标签，提取 Murcko 骨架并分析骨架活性关系，输出系列分群和跃迁候选。",
    "domainId": "drug-structure",
    "subjectId": "chem-tools",
    "directionId": "cheminformatics",
    "aliases": [
      "bio-chemo-scaffold-analysis",
      "分子骨架与跃迁分析"
    ]
  },
  "bio-chemo-virtual-screening": {
    "name": "大规模虚拟筛选",
    "description": "输入靶点结构和化合物库，执行构象生成、对接与打分过滤，输出优先实验验证的候选分子。",
    "domainId": "drug-structure",
    "subjectId": "chem-tools",
    "directionId": "cheminformatics",
    "aliases": [
      "bio-chemo-virtual-screening",
      "大规模虚拟筛选"
    ]
  },
  "bio-chemo-standardization": {
    "name": "分子结构标准化",
    "description": "输入 SMILES 或结构文件，统一盐型、互变异构、电荷和立体化学并去重，输出可比较的标准化分子集。",
    "domainId": "drug-structure",
    "subjectId": "chem-tools",
    "directionId": "cheminformatics",
    "aliases": [
      "bio-chemo-standardization",
      "分子结构标准化"
    ]
  },
  "bio-imc-preprocessing": {
    "name": "IMC 数据预处理",
    "description": "输入 IMC/MIBI 原始强度和细胞坐标，完成背景校正、通道转换和批次检查，输出可分析的单细胞表。",
    "domainId": "clinical",
    "subjectId": "medical-imaging",
    "directionId": "microscopy-analysis",
    "aliases": [
      "bio-imc-preprocessing",
      "IMC 数据预处理"
    ]
  },
  "bio-imc-differential": {
    "name": "IMC 差异表型分析",
    "description": "输入 IMC 单细胞表型、分组和空间信息，检验细胞类型与标记表达差异，输出病理样本间比较结果。",
    "domainId": "clinical",
    "subjectId": "medical-imaging",
    "directionId": "microscopy-analysis",
    "aliases": [
      "bio-imc-differential",
      "IMC 差异表型分析"
    ]
  },
  "bio-imc-quality-metrics": {
    "name": "IMC 成像质量评估",
    "description": "输入 IMC 采集元数据和通道强度，检查染色、配准、饱和与批次偏差，输出可追溯的质控指标。",
    "domainId": "clinical",
    "subjectId": "medical-imaging",
    "directionId": "microscopy-analysis",
    "aliases": [
      "bio-imc-quality-metrics",
      "IMC 成像质量评估"
    ]
  },
  "bio-imc-neighborhood-analysis": {
    "name": "IMC 空间细胞邻域分析",
    "description": "输入空间细胞分割和标记强度，构建邻域图并识别交互富集，输出细胞邻域与空间组织模式。",
    "domainId": "clinical",
    "subjectId": "medical-imaging",
    "directionId": "microscopy-analysis",
    "aliases": [
      "bio-imc-neighborhood-analysis",
      "IMC 空间细胞邻域分析"
    ]
  },
  "bio-clinical-biostatistics-trial-reporting": {
    "name": "临床试验统计报告与估计目标",
    "description": "输入试验数据与统计分析计划，整理 ITT/FAS/PP 分析集、Table 1、MMRM 效应估计和缺失数据敏感性结果，输出符合 ICH E9(R1) 与 CONSORT 2025 的统计报告素材。",
    "domainId": "methods",
    "subjectId": "biostatistics",
    "directionId": "statistical-modeling",
    "aliases": [
      "bio-clinical-biostatistics-trial-reporting",
      "临床试验统计报告与估计目标"
    ]
  },
  "bio-causal-genomics-effector-gene-prioritization": {
    "name": "GWAS 效应基因优先级",
    "description": "整合 MAGMA 基因检验、Open Targets L2G、cS2G、eQTL 与染色质连接证据，对 GWAS 位点的候选效应基因排序，输出证据分层和不确定性说明。",
    "domainId": "life-sciences",
    "subjectId": "genomics",
    "directionId": "variant-effect-prediction",
    "aliases": [
      "bio-causal-genomics-effector-gene-prioritization",
      "GWAS 效应基因优先级"
    ]
  },
  "bio-causal-genomics-genetic-correlation": {
    "name": "跨性状遗传相关性",
    "description": "输入两性状 GWAS 汇总统计或个体基因型，使用 cross-trait LDSC、HDL、LAVA 等方法估计全局与局部遗传相关，输出相关值、标准误和区域异质性。",
    "domainId": "life-sciences",
    "subjectId": "genomics",
    "directionId": "population-genomics",
    "aliases": [
      "bio-causal-genomics-genetic-correlation",
      "跨性状遗传相关性"
    ]
  },
  "bio-causal-genomics-genomic-sem": {
    "name": "基因组结构方程模型",
    "description": "从 GWAS 汇总统计拟合共同因子、CFA/ESEM 和多变量模型，执行因子 GWAS 与 SNP 异质性检验，输出载荷、路径系数和模型拟合诊断。",
    "domainId": "life-sciences",
    "subjectId": "genomics",
    "directionId": "population-genomics",
    "aliases": [
      "bio-causal-genomics-genomic-sem",
      "基因组结构方程模型"
    ]
  },
  "bio-causal-genomics-heritability-partitioning": {
    "name": "SNP 遗传力分区",
    "description": "使用 LDSC、S-LDSC 或 LDAK 从 GWAS 汇总统计估计 SNP 遗传力，并分区到功能注释、细胞类型和位点集合，输出富集与条件分析结果。",
    "domainId": "life-sciences",
    "subjectId": "genomics",
    "directionId": "population-genomics",
    "aliases": [
      "bio-causal-genomics-heritability-partitioning",
      "SNP 遗传力分区"
    ]
  },
  "bio-causal-genomics-transcriptome-wide-association": {
    "name": "转录组关联分析",
    "description": "用 FUSION、PrediXcan、S-PrediXcan 或 UTMOST 将组织特异 eQTL 权重与 GWAS 结合，执行基因水平关联和 FOCUS 细定位，输出候选基因与组织证据。",
    "domainId": "life-sciences",
    "subjectId": "genomics",
    "directionId": "variant-effect-prediction",
    "aliases": [
      "bio-causal-genomics-transcriptome-wide-association",
      "转录组关联分析"
    ]
  },
  "bio-experimental-design-randomization-blocking": {
    "name": "随机化与区组实验设计",
    "description": "输入实验单元、处理、分层因素和批次约束，生成区组随机化或分层分配方案，并检查平衡、伪重复与可复现随机种子，输出分配表和设计说明。",
    "domainId": "methods",
    "subjectId": "study-design",
    "directionId": "experimental-design",
    "aliases": [
      "bio-experimental-design-randomization-blocking",
      "随机化与区组实验设计"
    ]
  },
  "bio-population-genetics-linkage-disequilibrium": {
    "name": "连锁不平衡与信号聚类",
    "description": "计算 r²、D′ 和复合 LD，执行 pruning、lead SNP clumping 与单倍型块划分，输出独立信号和区域 LD 结构。",
    "domainId": "life-sciences",
    "subjectId": "genomics",
    "directionId": "population-genomics",
    "aliases": [
      "bio-population-genetics-linkage-disequilibrium",
      "连锁不平衡与信号聚类"
    ]
  },
  "bio-population-genetics-population-structure": {
    "name": "群体结构推断",
    "description": "用 PCA、ADMIXTURE、FST 和 f 统计描述样本祖先结构、群体分化和混合，输出主成分、聚类、分化指数及诊断图。",
    "domainId": "life-sciences",
    "subjectId": "genomics",
    "directionId": "population-genomics",
    "aliases": [
      "bio-population-genetics-population-structure",
      "群体结构推断"
    ]
  },
  "bio-population-genetics-scikit-allel-analysis": {
    "name": "群体遗传学阵列分析",
    "description": "用 scikit-allel 计算核苷酸多样性、SFS、FST、f3/f4、PCA、LD pruning 和选择扫描，输出窗口统计与可视化输入。",
    "domainId": "life-sciences",
    "subjectId": "genomics",
    "directionId": "population-genomics",
    "aliases": [
      "bio-population-genetics-scikit-allel-analysis",
      "群体遗传学阵列分析"
    ]
  },
  "bio-phylo-bayesian-inference": {
    "name": "贝叶斯系统发育推断",
    "description": "为 MrBayes、BEAST2 或 RevBayes 配置模型与先验，运行 MCMC 并检查 ESS、PSRF、ASDSF 和链间一致性，输出后验树、收敛诊断和可信区间。",
    "domainId": "life-sciences",
    "subjectId": "genomics",
    "directionId": "comparative-phylo",
    "aliases": [
      "bio-phylo-bayesian-inference",
      "贝叶斯系统发育推断"
    ]
  },
  "bio-phylo-species-trees": {
    "name": "多物种溯祖树估计",
    "description": "从多位点基因树用 ASTRAL/ASTER、SVDQuartets 或 BPP 估计物种树，显式处理不完全谱系分选，输出物种树、支持度和基因树冲突。",
    "domainId": "life-sciences",
    "subjectId": "genomics",
    "directionId": "comparative-phylo",
    "aliases": [
      "bio-phylo-species-trees",
      "多物种溯祖树估计"
    ]
  },
  "bio-variant-annotation": {
    "name": "变异功能注释与转录本选择",
    "description": "用 VEP、SnpEff 或 bcftools csq 注释变异后果、群体频率和致病性评分，并固定转录本、基因组版本与合并规则，输出可审计的注释表。",
    "domainId": "life-sciences",
    "subjectId": "genomics",
    "directionId": "variant-effect-prediction",
    "aliases": [
      "bio-variant-annotation",
      "变异功能注释与转录本选择"
    ]
  },
  "bio-copy-number-copy-ratio-segmentation": {
    "name": "拷贝数比值分段",
    "description": "对 read-depth 拷贝数比值做 GC、可比对性和波状伪影校正，使用 CBS、HMM 或 fused-lasso 分段并评估纯度/倍性影响，输出 CN 区段。",
    "domainId": "life-sciences",
    "subjectId": "genomics",
    "directionId": "variant-calling",
    "aliases": [
      "bio-copy-number-copy-ratio-segmentation",
      "拷贝数比值分段"
    ]
  },
  "bio-copy-number-gatk-cnv": {
    "name": "GATK 拷贝数变异检测",
    "description": "运行 GATK 体细胞与胚系 CNV 流程，完成 read count 收集、tangent normalization、分段、倍性和离散 CNV 调用，输出分段与质控指标。",
    "domainId": "life-sciences",
    "subjectId": "genomics",
    "directionId": "variant-calling",
    "aliases": [
      "bio-copy-number-gatk-cnv",
      "GATK 拷贝数变异检测"
    ]
  },
  "bio-copy-number-cnv-annotation": {
    "name": "拷贝数变异临床注释",
    "description": "将 CNV 区段与基因、剂量敏感性、人群频率、癌症驱动和临床变异数据库相交，按证据等级注释并输出候选清单。",
    "domainId": "life-sciences",
    "subjectId": "genomics",
    "directionId": "variant-effect-prediction",
    "aliases": [
      "bio-copy-number-cnv-annotation",
      "拷贝数变异临床注释"
    ]
  },
  "bio-comparative-genomics-hgt-detection": {
    "name": "水平基因转移检测",
    "description": "综合 GC/密码子组成、系统发育不一致和 BLAST 分布证据检测原核基因组水平转移，区分污染、基因丢失和不完全谱系分选，输出候选转移区间。",
    "domainId": "life-sciences",
    "subjectId": "genomics",
    "directionId": "comparative-phylo",
    "aliases": [
      "bio-comparative-genomics-hgt-detection",
      "水平基因转移检测"
    ]
  },
  "bio-crispr-screens-library-design": {
    "name": "CRISPR 池化文库设计",
    "description": "为敲除、CRISPRi/a、Cas12a 和碱基编辑筛选设计 sgRNA 文库，评估 on/off-target、启动子窗口、对照组成和克隆架构，输出可合成文库方案。",
    "domainId": "life-sciences",
    "subjectId": "genomics",
    "directionId": "functional-genomics",
    "aliases": [
      "bio-crispr-screens-library-design",
      "CRISPR 池化文库设计"
    ]
  },
  "bio-comparative-genomics-gene-family-evolution": {
    "name": "基因家族扩张收缩分析",
    "description": "基于物种树和基因家族计数拟合出生-死亡模型，检验谱系特异扩张/收缩并校正注释误差，输出速率、显著家族和功能富集候选。",
    "domainId": "life-sciences",
    "subjectId": "genomics",
    "directionId": "comparative-phylo",
    "aliases": [
      "bio-comparative-genomics-gene-family-evolution",
      "基因家族扩张收缩分析"
    ]
  },
  "bio-long-read-sequencing-long-read-qc": {
    "name": "长读长测序质量控制",
    "description": "从 ONT/PacBio 测序摘要和 reads 计算读长、质量、产量与 barcode 指标，按下游目标选择过滤策略，输出运行质控和可追溯过滤结果。",
    "domainId": "life-sciences",
    "subjectId": "genomics",
    "directionId": "genomic-data-engineering",
    "aliases": [
      "bio-long-read-sequencing-long-read-qc",
      "长读长测序质量控制"
    ]
  },
  "bio-methylation-calling": {
    "name": "亚硫酸盐测序甲基化调用",
    "description": "从 bisulfite/EM-seq 比对结果提取每个胞嘧啶的甲基化比例，检查转化率、覆盖和 C/T 变异，输出 CpG/CHG/CHH 覆盖与 bedGraph。",
    "domainId": "life-sciences",
    "subjectId": "epigenomics",
    "directionId": "chromatin-profiling",
    "aliases": [
      "bio-methylation-calling",
      "亚硫酸盐测序甲基化调用"
    ]
  },
  "bio-genome-assembly-assembly-qc": {
    "name": "基因组组装质量评估",
    "description": "用 QUAST、BUSCO、Merqury 和结构一致性检查，从连续性、基因空间完整性和碱基正确性评估组装，输出多指标报告。",
    "domainId": "life-sciences",
    "subjectId": "genomics",
    "directionId": "genomic-data-engineering",
    "aliases": [
      "bio-genome-assembly-assembly-qc",
      "基因组组装质量评估"
    ]
  },
  "bio-genome-assembly-contamination-detection": {
    "name": "组装污染检测与剔除",
    "description": "用 FCS-GX、BlobToolKit、CheckM2 等检测外源序列、接头和 MAG 污染，区分线粒体/叶绿体与真正污染，输出过滤建议和保留边界。",
    "domainId": "life-sciences",
    "subjectId": "genomics",
    "directionId": "genomic-data-engineering",
    "aliases": [
      "bio-genome-assembly-contamination-detection",
      "组装污染检测与剔除"
    ]
  },
  "bio-genome-assembly-genome-profiling": {
    "name": "基因组特征预调查",
    "description": "从原始 reads 构建 k-mer 谱，用 GenomeScope2 和 Smudgeplot 估计基因组大小、杂合度、重复含量与倍性，输出组装策略依据。",
    "domainId": "life-sciences",
    "subjectId": "genomics",
    "directionId": "genomic-data-engineering",
    "aliases": [
      "bio-genome-assembly-genome-profiling",
      "基因组特征预调查"
    ]
  },
  "bio-genome-annotation-annotation-qc": {
    "name": "基因注释完整性评估",
    "description": "用 BUSCO、OMArk、CheckM2 和基因集一致性检查评估注释完整性、污染与碎片化，输出缺失/重复区域和可用性结论。",
    "domainId": "life-sciences",
    "subjectId": "genomics",
    "directionId": "functional-genomics",
    "aliases": [
      "bio-genome-annotation-annotation-qc",
      "基因注释完整性评估"
    ]
  },
  "bio-genome-annotation-prokaryotic-annotation": {
    "name": "原核基因组注释",
    "description": "用 Bakta 或 Prokka 对细菌、古菌、MAG 和质粒注释 CDS、rRNA、tRNA、CRISPR 与功能，输出 INSDC 兼容 GFF3/GenBank。",
    "domainId": "life-sciences",
    "subjectId": "genomics",
    "directionId": "functional-genomics",
    "aliases": [
      "bio-genome-annotation-prokaryotic-annotation",
      "原核基因组注释"
    ]
  },
  "bio-long-read-sequencing-haplotype-phasing": {
    "name": "长读长单倍型定相",
    "description": "用 WhatsHap、LongPhase 或 HiPhase 从 ONT/PacBio 读段定相 SNV、SV 和甲基化，输出 HP/PS 标记、phase block 和切换错误诊断。",
    "domainId": "life-sciences",
    "subjectId": "genomics",
    "directionId": "population-genomics",
    "aliases": [
      "bio-long-read-sequencing-haplotype-phasing",
      "长读长单倍型定相"
    ]
  },
  "bio-long-read-sequencing-isoseq-analysis": {
    "name": "Iso-Seq 全长异构体分析",
    "description": "用 SQANTI3 对 PacBio/ONT 全长转录本分类、过滤和定量，识别 novel isoform、融合与 ARTIFACT，输出异构体结构和表达表。",
    "domainId": "life-sciences",
    "subjectId": "transcriptomics",
    "directionId": "differential-enrichment",
    "aliases": [
      "bio-long-read-sequencing-isoseq-analysis",
      "Iso-Seq 全长异构体分析"
    ]
  },
  "bio-comparative-genomics-whole-genome-alignment": {
    "name": "全基因组比对",
    "description": "用 Cactus、Minigraph-Cactus、LASTZ 或 MUMmer 构建成对或多基因组比对，处理重排、倒位和重复，输出 MAF/PAF/chain-net 等可追踪结果。",
    "domainId": "life-sciences",
    "subjectId": "genomics",
    "directionId": "comparative-phylo",
    "aliases": [
      "bio-comparative-genomics-whole-genome-alignment",
      "全基因组比对"
    ]
  },
  "bio-comparative-genomics-ortholog-inference": {
    "name": "直系同源基因推断",
    "description": "用 OrthoFinder、SonicParanoid 等从蛋白集推断同源群、直系同源和物种树，输出基因家族、复制事件和比较基因组输入。",
    "domainId": "life-sciences",
    "subjectId": "genomics",
    "directionId": "comparative-phylo",
    "aliases": [
      "bio-comparative-genomics-ortholog-inference",
      "直系同源基因推断"
    ]
  },
  "bio-comparative-genomics-introgression-detection": {
    "name": "基因渗入检测",
    "description": "用 Dsuite、ABBA-BABA、f4-ratio 和 f-branch 检测群体或物种间基因渗入，结合窗口统计和网络方法定位候选渗入区间。",
    "domainId": "life-sciences",
    "subjectId": "genomics",
    "directionId": "comparative-phylo",
    "aliases": [
      "bio-comparative-genomics-introgression-detection",
      "基因渗入检测"
    ]
  },
  "bio-comparative-genomics-genome-distance-and-species-delineation": {
    "name": "基因组距离与物种界定",
    "description": "用 skani、FastANI、ANI/AAI 和 dDDH 计算基因组距离，结合分类阈值和系统发育证据提出物种界定，输出距离矩阵与候选划分。",
    "domainId": "life-sciences",
    "subjectId": "genomics",
    "directionId": "comparative-phylo",
    "aliases": [
      "bio-comparative-genomics-genome-distance-and-species-delineation",
      "基因组距离与物种界定"
    ]
  },
  "bio-analytical-validation": {
    "name": "ctDNA 检测分析验证",
    "description": "按分子计数和 Poisson 抽样上限设计 LOD、稀释系列、重复性、干扰与特异性验证，输出检测限、置信区间和验证边界。",
    "domainId": "methods",
    "subjectId": "experimental-methods",
    "directionId": "assay-validation",
    "aliases": [
      "bio-analytical-validation",
      "ctDNA 检测分析验证"
    ]
  },
  "bio-cfdna-preprocessing": {
    "name": "cfDNA 文库预处理",
    "description": "针对血浆 cfDNA 的建库化学处理 UMI、双端一致性、片段选择和错误抑制，输出可分析的 BAM/consensus 与分子计数质控。",
    "domainId": "life-sciences",
    "subjectId": "genomics",
    "directionId": "genomic-data-engineering",
    "aliases": [
      "bio-cfdna-preprocessing",
      "cfDNA 文库预处理"
    ]
  },
  "bio-methylation-based-detection": {
    "name": "cfDNA 甲基化癌症检测",
    "description": "从 cfDNA 甲基化 reads 构建单分子甲基化单倍型，选择转化化学并做造血背景解卷积，输出癌症信号、组织来源和置信边界。",
    "domainId": "life-sciences",
    "subjectId": "epigenomics",
    "directionId": "chromatin-profiling",
    "aliases": [
      "bio-methylation-based-detection",
      "cfDNA 甲基化癌症检测"
    ]
  },
  "bio-tumor-fraction-estimation": {
    "name": "cfDNA 肿瘤分数估计",
    "description": "从浅层全基因组 cfDNA 测序用 ichorCNA 等联合估计肿瘤分数、倍性和克隆结构，输出置信区间与质控指标。",
    "domainId": "life-sciences",
    "subjectId": "genomics",
    "directionId": "variant-calling",
    "aliases": [
      "bio-tumor-fraction-estimation",
      "cfDNA 肿瘤分数估计"
    ]
  },
  "bio-methylation-array-preprocessing": {
    "name": "甲基化芯片预处理",
    "description": "从 Illumina IDAT 生成 beta/M 矩阵，处理 Type I/II 探针、背景、染料偏倚和检测 p 值，输出 QC 后的甲基化对象。",
    "domainId": "life-sciences",
    "subjectId": "epigenomics",
    "directionId": "chromatin-profiling",
    "aliases": [
      "bio-methylation-array-preprocessing",
      "甲基化芯片预处理"
    ]
  },
  "bio-methylation-differential-cpg": {
    "name": "差异 CpG 位点检验",
    "description": "对 array 或 bisulfite 计数用 limma、DSS 或 methylKit 做位点级差异检验，处理协变量、覆盖度和多重比较，输出 DMC 表。",
    "domainId": "life-sciences",
    "subjectId": "epigenomics",
    "directionId": "chromatin-profiling",
    "aliases": [
      "bio-methylation-differential-cpg",
      "差异 CpG 位点检验"
    ]
  },
  "bio-methylation-ewas-design": {
    "name": "表观基因组关联研究设计",
    "description": "为 EWAS 规划细胞组成、批次、年龄/吸烟/祖先等混杂控制，安排芯片随机化、重复和敏感性分析，输出可执行研究方案。",
    "domainId": "life-sciences",
    "subjectId": "epigenomics",
    "directionId": "chromatin-profiling",
    "aliases": [
      "bio-methylation-ewas-design",
      "表观基因组关联研究设计"
    ]
  },
  "bio-atac-seq-atac-peak-calling": {
    "name": "ATAC-seq 峰识别",
    "description": "用 MACS3、Genrich 或 HMMRATAC 从 ATAC BAM 识别开放染色质区域，处理 Tn5 偏移、线粒体、重复和峰宽，输出 peak 集与 QC。",
    "domainId": "life-sciences",
    "subjectId": "epigenomics",
    "directionId": "chromatin-profiling",
    "aliases": [
      "bio-atac-seq-atac-peak-calling",
      "ATAC-seq 峰识别"
    ]
  },
  "bio-atac-seq-differential-accessibility": {
    "name": "ATAC-seq 差异可及性分析",
    "description": "从 ATAC-seq 峰计数矩阵和样本分组出发，执行归一化、差异可及性检验、多重校正与效应量整理，输出开放染色质变化表及质控诊断。",
    "domainId": "life-sciences",
    "subjectId": "epigenomics",
    "directionId": "chromatin-profiling",
    "aliases": [
      "bio-atac-seq-differential-accessibility",
      "ATAC-seq 差异可及性分析"
    ]
  },
  "bio-atac-seq-enhancer-gene-linking": {
    "name": "增强子与靶基因连接",
    "description": "整合 ATAC 峰、H3K27ac、启动子距离、Hi-C 或 ABC 模型证据，为候选增强子连接靶基因并按证据强弱分层，输出可追溯的连接表。",
    "domainId": "life-sciences",
    "subjectId": "epigenomics",
    "directionId": "chromatin-profiling",
    "aliases": [
      "bio-atac-seq-enhancer-gene-linking",
      "增强子与靶基因连接"
    ]
  },
  "bio-chipseq-differential-binding": {
    "name": "ChIP-seq 差异结合分析",
    "description": "从 ChIP-seq 计数或 BAM 出发，构建 consensus peaks、归一化背景并检验条件间结合差异，输出差异峰、注释和诊断图。",
    "domainId": "life-sciences",
    "subjectId": "epigenomics",
    "directionId": "chromatin-profiling",
    "aliases": [
      "bio-chipseq-differential-binding",
      "ChIP-seq 差异结合分析"
    ]
  },
  "bio-chipseq-spike-in-normalization": {
    "name": "ChIP-seq Spike-in 归一化",
    "description": "使用外源 spike-in 读段估计全局缩放因子，校正 ChIP 与 input 的文库差异，输出归一化信号、差异结果和归一化边界说明。",
    "domainId": "life-sciences",
    "subjectId": "epigenomics",
    "directionId": "chromatin-profiling",
    "aliases": [
      "bio-chipseq-spike-in-normalization",
      "ChIP-seq Spike-in 归一化"
    ]
  },
  "bio-hi-c-analysis-hic-differential": {
    "name": "Hi-C 差异染色质互作",
    "description": "对多条件 Hi-C 接触矩阵做距离依赖归一化、区组统计和差异互作检验，输出差异接触、结构域背景和多重检验结果。",
    "domainId": "life-sciences",
    "subjectId": "epigenomics",
    "directionId": "chromatin-profiling",
    "aliases": [
      "bio-hi-c-analysis-hic-differential",
      "Hi-C 差异染色质互作"
    ]
  },
  "bio-hi-c-analysis-hichip-plac-loops": {
    "name": "HiChIP 与 PLAC-seq 环识别",
    "description": "从 HiChIP/PLAC-seq 比对结果构建接触矩阵、调用显著染色质环并结合锚点注释，输出 loop 清单和质控统计。",
    "domainId": "life-sciences",
    "subjectId": "epigenomics",
    "directionId": "chromatin-profiling",
    "aliases": [
      "bio-hi-c-analysis-hichip-plac-loops",
      "HiChIP 与 PLAC-seq 环识别"
    ]
  },
  "bio-clip-seq-clip-peak-calling": {
    "name": "CLIP-seq 结合峰识别",
    "description": "从 CLIP/eCLIP 比对和 UMI 去重结果调用蛋白-RNA 结合峰，校正输入背景和片段偏好，输出峰表与实验质控。",
    "domainId": "life-sciences",
    "subjectId": "transcriptomics",
    "directionId": "differential-enrichment",
    "aliases": [
      "bio-clip-seq-clip-peak-calling",
      "CLIP-seq 结合峰识别"
    ]
  },
  "bio-clip-seq-differential-clip": {
    "name": "CLIP-seq 差异结合分析",
    "description": "对多条件 CLIP 峰或计数做归一化与差异富集检验，整理条件特异结合位点、靶基因和效应方向，输出差异结合表。",
    "domainId": "life-sciences",
    "subjectId": "transcriptomics",
    "directionId": "differential-enrichment",
    "aliases": [
      "bio-clip-seq-differential-clip",
      "CLIP-seq 差异结合分析"
    ]
  },
  "bio-clip-seq-m6a-clip": {
    "name": "m6A CLIP 峰识别与定位",
    "description": "处理 MeRIP/miCLIP 数据，比较免疫沉淀与输入、识别 m6A 富集区间并检查基序和背景，输出修饰峰及置信分层。",
    "domainId": "life-sciences",
    "subjectId": "transcriptomics",
    "directionId": "differential-enrichment",
    "aliases": [
      "bio-clip-seq-m6a-clip",
      "m6A CLIP 峰识别与定位"
    ]
  },
  "bio-differential-expression-de-results": {
    "name": "差异表达结果整理与诊断",
    "description": "从 DESeq2、edgeR 或 PyDESeq2 结果出发，处理 padj 缺失、独立过滤、多重校正、注释和排名列表，输出可审计的差异结果与诊断。",
    "domainId": "life-sciences",
    "subjectId": "transcriptomics",
    "directionId": "differential-enrichment",
    "aliases": [
      "bio-differential-expression-de-results",
      "差异表达结果整理与诊断"
    ]
  },
  "bio-differential-expression-timeseries-de": {
    "name": "时间序列差异表达分析",
    "description": "对多时间点表达数据拟合时间效应、处理交互与受试者随机效应，使用 limma 或混合模型识别动态基因，输出轨迹和统计表。",
    "domainId": "life-sciences",
    "subjectId": "transcriptomics",
    "directionId": "differential-enrichment",
    "aliases": [
      "bio-differential-expression-timeseries-de",
      "时间序列差异表达分析"
    ]
  },
  "bio-splice-variant-prediction": {
    "name": "剪接变异效应预测",
    "description": "输入变异和转录本注释，预测剪接供体/受体破坏、外显子跳跃和异常转录本，并按 ACMG/ClinGen 证据整理候选。",
    "domainId": "life-sciences",
    "subjectId": "genomics",
    "directionId": "variant-effect-prediction",
    "aliases": [
      "bio-splice-variant-prediction",
      "剪接变异效应预测"
    ]
  },
  "bio-splicing-quantification": {
    "name": "剪接事件定量",
    "description": "从 RNA-seq 比对结果量化外显子包含、跳跃和剪接连接，校正有效长度与样本差异，输出 PSI/剪接事件矩阵。",
    "domainId": "life-sciences",
    "subjectId": "transcriptomics",
    "directionId": "differential-enrichment",
    "aliases": [
      "bio-splicing-quantification",
      "剪接事件定量"
    ]
  },
  "bio-ribo-seq-initiation-site-mapping": {
    "name": "翻译起始位点定位",
    "description": "从 Ribo-seq 与 RNA-seq 联合数据识别翻译起始密码子和开放阅读框，检查读段相位与三核苷酸周期性，输出候选起始位点。",
    "domainId": "life-sciences",
    "subjectId": "transcriptomics",
    "directionId": "differential-enrichment",
    "aliases": [
      "bio-ribo-seq-initiation-site-mapping",
      "翻译起始位点定位"
    ]
  },
  "bio-ribo-seq-ribosome-periodicity": {
    "name": "核糖体足迹周期性评估",
    "description": "按读段长度统计 Ribo-seq 足迹在密码子三核苷酸框架中的分布，评估 P-site 偏移和周期质量，输出可用的长度区间与质控图。",
    "domainId": "life-sciences",
    "subjectId": "transcriptomics",
    "directionId": "differential-enrichment",
    "aliases": [
      "bio-ribo-seq-ribosome-periodicity",
      "核糖体足迹周期性评估"
    ]
  },
  "bio-small-rna-seq-differential-mirna": {
    "name": "miRNA 差异表达分析",
    "description": "从 miRNA 计数矩阵执行过滤、归一化、差异检验和靶基因方向整理，处理低计数、isomiR 与多重比较，输出差异 miRNA 表。",
    "domainId": "life-sciences",
    "subjectId": "transcriptomics",
    "directionId": "differential-enrichment",
    "aliases": [
      "bio-small-rna-seq-differential-mirna",
      "miRNA 差异表达分析"
    ]
  },
  "bio-small-rna-seq-mirge3-analysis": {
    "name": "miRge3 小 RNA 定量",
    "description": "使用 miRge3 完成小 RNA 接头处理、比对、miRNA/isomiR 注释和计数，输出样本级表达矩阵与比对质控。",
    "domainId": "life-sciences",
    "subjectId": "transcriptomics",
    "directionId": "differential-enrichment",
    "aliases": [
      "bio-small-rna-seq-mirge3-analysis",
      "miRge3 小 RNA 定量"
    ]
  },
  "bio-rna-structure-ncrna-search": {
    "name": "非编码 RNA 同源搜索",
    "description": "使用 Infernal/Rfam 协方差模型搜索结构非编码 RNA，处理数据库版本、E-value 和截断模型，输出同源命中与置信区间。",
    "domainId": "life-sciences",
    "subjectId": "genomics",
    "directionId": "sequence-analysis",
    "aliases": [
      "bio-rna-structure-ncrna-search",
      "非编码 RNA 同源搜索"
    ]
  },
  "bio-epitranscriptomics-m6a-differential": {
    "name": "m6A 差异修饰分析",
    "description": "对 MeRIP-seq 峰计数或位点水平数据做条件间差异检验，校正区域长度、输入背景和多重比较，输出差异 m6A 区域及注释。",
    "domainId": "life-sciences",
    "subjectId": "transcriptomics",
    "directionId": "differential-enrichment",
    "aliases": [
      "bio-epitranscriptomics-m6a-differential",
      "m6A 差异修饰分析"
    ]
  },
  "bio-single-cell-preprocessing": {
    "name": "单细胞 RNA-seq 预处理",
    "description": "从原始细胞-基因计数执行低质量细胞与基因过滤、环境 RNA 评估、归一化和高变基因选择，输出可复现的 AnnData/Seurat 对象。",
    "domainId": "life-sciences",
    "subjectId": "single-cell",
    "directionId": "single-cell-analysis",
    "aliases": [
      "bio-single-cell-preprocessing",
      "单细胞 RNA-seq 预处理"
    ]
  },
  "bio-single-cell-batch-integration": {
    "name": "单细胞批次整合",
    "description": "评估样本批次与生物条件是否混杂，使用 Harmony 等方法整合嵌入并检查过度校正，输出整合后的降维空间和批次诊断。",
    "domainId": "life-sciences",
    "subjectId": "single-cell",
    "directionId": "single-cell-analysis",
    "aliases": [
      "bio-single-cell-batch-integration",
      "单细胞批次整合"
    ]
  },
  "bio-single-cell-clustering": {
    "name": "单细胞图聚类与分辨率选择",
    "description": "从降维嵌入构建近邻图，运行 Leiden/Louvain 聚类并扫描分辨率，结合稳定性与标记基因判断簇是否真实，输出细胞簇标签。",
    "domainId": "life-sciences",
    "subjectId": "single-cell",
    "directionId": "single-cell-analysis",
    "aliases": [
      "bio-single-cell-clustering",
      "单细胞图聚类与分辨率选择"
    ]
  },
  "bio-single-cell-markers-annotation": {
    "name": "单细胞标记基因与细胞注释",
    "description": "计算簇特异标记、检查表达比例与效应量，结合参考图谱和人工标记表完成细胞类型注释，输出注释依据与不确定标签。",
    "domainId": "life-sciences",
    "subjectId": "single-cell",
    "directionId": "single-cell-analysis",
    "aliases": [
      "bio-single-cell-markers-annotation",
      "单细胞标记基因与细胞注释"
    ]
  },
  "bio-single-cell-trajectory-inference": {
    "name": "单细胞轨迹与 RNA 速率推断",
    "description": "从单细胞表达或剪接计数构建细胞状态轨迹，比较 Monocle3 与 scVelo 等路径，检查根节点、方向和速率一致性，输出轨迹与驱动基因。",
    "domainId": "life-sciences",
    "subjectId": "single-cell",
    "directionId": "single-cell-analysis",
    "aliases": [
      "bio-single-cell-trajectory-inference",
      "单细胞轨迹与 RNA 速率推断"
    ]
  },
  "bio-genome-intervals-overlap-significance": {
    "name": "基因组区间重叠显著性检验",
    "description": "比较两组基因组区间的重叠是否高于结构化零模型期望，执行置换检验、背景区间匹配和多重校正，输出重叠统计、p 值与零分布诊断。",
    "domainId": "life-sciences",
    "subjectId": "genomics",
    "directionId": "functional-genomics",
    "aliases": [
      "bio-genome-intervals-overlap-significance",
      "基因组区间重叠显著性检验"
    ]
  },
  "bio-genome-intervals-coverage-analysis": {
    "name": "测序覆盖度与深度分析",
    "description": "从 BAM 或深度轨道计算中位深度、阈值以上覆盖宽度、累积覆盖曲线和均一性指标，输出 callable 区间及靶向捕获质控。",
    "domainId": "life-sciences",
    "subjectId": "genomics",
    "directionId": "genomic-data-engineering",
    "aliases": [
      "bio-genome-intervals-coverage-analysis",
      "测序覆盖度与深度分析"
    ]
  },
  "bio-single-cell-metabolite-communication": {
    "name": "单细胞代谢物通讯分析",
    "description": "整合单细胞表达、代谢酶和转运体信息，推断细胞间代谢物交换与配体-受体路径，输出通讯评分和通路解释。",
    "domainId": "life-sciences",
    "subjectId": "single-cell",
    "directionId": "single-cell-analysis",
    "aliases": [
      "bio-single-cell-metabolite-communication",
      "单细胞代谢物通讯分析"
    ]
  },
  "bio-spatial-transcriptomics-spatial-preprocessing": {
    "name": "空间转录组预处理",
    "description": "从空间计数矩阵和坐标执行质量控制、归一化、组织区域过滤与空间邻居图构建，输出可分析的空间对象和质控图。",
    "domainId": "life-sciences",
    "subjectId": "single-cell",
    "directionId": "single-cell-analysis",
    "aliases": [
      "bio-spatial-transcriptomics-spatial-preprocessing",
      "空间转录组预处理"
    ]
  },
  "bio-multi-omics-integration-design": {
    "name": "多组学整合设计与诊断",
    "description": "根据样本对应关系、组学尺度和研究问题选择早期、中期或后期整合策略，生成缺失与批次诊断并输出可执行分析设计。",
    "domainId": "life-sciences",
    "subjectId": "proteomics-microbiome",
    "directionId": "proteomics-metabolomics",
    "aliases": [
      "bio-multi-omics-integration-design",
      "多组学整合设计与诊断"
    ]
  },
  "bio-machine-learning-atlas-mapping": {
    "name": "单细胞图谱映射与分布外检测",
    "description": "把查询单细胞数据映射到参考图谱，评估标签转移置信度、分布外细胞和参考覆盖缺口，输出注释与拒识建议。",
    "domainId": "life-sciences",
    "subjectId": "transcriptomics",
    "directionId": "single-cell-data",
    "aliases": [
      "bio-machine-learning-atlas-mapping",
      "单细胞图谱映射与分布外检测"
    ]
  },
  "bio-gene-regulatory-networks-scenic-regulons": {
    "name": "SCENIC 调控子推断",
    "description": "从单细胞表达和基序数据库推断转录因子调控子，执行 GRNBoost、cisTarget 与 AUCell 评分，输出 regulon 活性和靶基因。",
    "domainId": "life-sciences",
    "subjectId": "genomics",
    "directionId": "regulatory-genomics",
    "aliases": [
      "bio-gene-regulatory-networks-scenic-regulons",
      "SCENIC 调控子推断"
    ]
  },
  "bio-temporal-genomics-periodicity-detection": {
    "name": "时间序列周期信号检测",
    "description": "对不等间隔时间序列使用 Lomb-Scargle、小波或其他方法检测周期、相位和显著性，并做多重检验与噪声诊断。",
    "domainId": "life-sciences",
    "subjectId": "genomics",
    "directionId": "regulatory-genomics",
    "aliases": [
      "bio-temporal-genomics-periodicity-detection",
      "时间序列周期信号检测"
    ]
  },
  "bio-proteomics-peptide-identification": {
    "name": "蛋白质组肽段鉴定与 FDR",
    "description": "从搜索引擎结果整理 PSM、肽段和蛋白层级证据，执行目标-诱饵 FDR、pickup 与共享肽处理，输出受控的鉴定表。",
    "domainId": "life-sciences",
    "subjectId": "proteomics-microbiome",
    "directionId": "proteomics-metabolomics",
    "aliases": [
      "bio-proteomics-peptide-identification",
      "蛋白质组肽段鉴定与 FDR"
    ]
  },
  "bio-proteomics-quantification": {
    "name": "蛋白质组定量与归一化",
    "description": "从肽段强度或 LFQ 数据执行缺失处理、log 变换、归一化和差异分析，检查样本聚类与缺失机制，输出蛋白丰度矩阵。",
    "domainId": "life-sciences",
    "subjectId": "proteomics-microbiome",
    "directionId": "proteomics-metabolomics",
    "aliases": [
      "bio-proteomics-quantification",
      "蛋白质组定量与归一化"
    ]
  },
  "bio-metabolomics-isotope-tracing": {
    "name": "代谢同位素示踪分析",
    "description": "从质谱同位素峰或 MID 数据校正天然同位素，计算标记比例和通量方向，输出代谢物标记分布与通路解释。",
    "domainId": "life-sciences",
    "subjectId": "proteomics-microbiome",
    "directionId": "proteomics-metabolomics",
    "aliases": [
      "bio-metabolomics-isotope-tracing",
      "代谢同位素示踪分析"
    ]
  },
  "bio-metabolomics-msdial-preprocessing": {
    "name": "MS-DIAL 代谢组预处理",
    "description": "整理 MS-DIAL 峰表，执行样本与峰过滤、缺失处理、归一化和批次诊断，输出可进入统计与注释的代谢组矩阵。",
    "domainId": "life-sciences",
    "subjectId": "proteomics-microbiome",
    "directionId": "proteomics-metabolomics",
    "aliases": [
      "bio-metabolomics-msdial-preprocessing",
      "MS-DIAL 代谢组预处理"
    ]
  },
  "bio-comparative-genomics-ancestral-reconstruction": {
    "name": "祖先状态重建",
    "description": "在系统发育树上重建序列、离散性状或连续性状的祖先状态，比较模型并量化节点不确定性，输出祖先状态、置信区间和模型诊断。",
    "domainId": "life-sciences",
    "subjectId": "genomics",
    "directionId": "comparative-phylo",
    "aliases": [
      "bio-comparative-genomics-ancestral-reconstruction",
      "祖先状态重建"
    ]
  },
  "bio-microbiome-taxonomy-assignment": {
    "name": "微生物组分类学注释",
    "description": "从 16S/ITS 或宏基因组序列选择参考库和分类器，执行区域比对、置信阈值与未分类处理，输出分类丰度表和注释质控。",
    "domainId": "life-sciences",
    "subjectId": "proteomics-microbiome",
    "directionId": "microbiome-immune",
    "aliases": [
      "bio-microbiome-taxonomy-assignment",
      "微生物组分类学注释"
    ]
  },
  "bio-metagenomics-abundance": {
    "name": "宏基因组丰度估计",
    "description": "从宏基因组分类或功能计数执行组成性归一化、稀疏性处理和差异丰度候选排序，输出丰度矩阵与组成性诊断。",
    "domainId": "life-sciences",
    "subjectId": "proteomics-microbiome",
    "directionId": "microbiome-immune",
    "aliases": [
      "bio-metagenomics-abundance",
      "宏基因组丰度估计"
    ]
  },
  "bio-systems-biology-gene-essentiality": {
    "name": "基因组尺度必需性预测",
    "description": "基于代谢网络或全基因组模型执行单基因/组合基因敲除模拟，结合通量约束预测必需基因和合成致死对，输出候选及模型边界。",
    "domainId": "life-sciences",
    "subjectId": "proteomics-microbiome",
    "directionId": "metabolic-modeling",
    "aliases": [
      "bio-systems-biology-gene-essentiality",
      "基因组尺度必需性预测"
    ]
  },
  "bio-systems-biology-metabolic-reconstruction": {
    "name": "代谢网络重建与缺口填充",
    "description": "从基因组注释或反应列表构建代谢网络，检查质量与能量平衡、识别缺口并生成候选补全方案，输出可求解的约束模型。",
    "domainId": "life-sciences",
    "subjectId": "proteomics-microbiome",
    "directionId": "metabolic-modeling",
    "aliases": [
      "bio-systems-biology-metabolic-reconstruction",
      "代谢网络重建与缺口填充"
    ]
  },
  "bio-systems-biology-community-metabolic-modeling": {
    "name": "微生物群落代谢建模",
    "description": "构建多成员群落模型，定义共享空间、交换代谢物和成员丰度，模拟互养与竞争并输出通量分配和生长预测。",
    "domainId": "life-sciences",
    "subjectId": "proteomics-microbiome",
    "directionId": "metabolic-modeling",
    "aliases": [
      "bio-systems-biology-community-metabolic-modeling",
      "微生物群落代谢建模"
    ]
  },
  "bio-crispr-screens-screen-qc": {
    "name": "CRISPR 筛选文库与样本质控",
    "description": "评估 sgRNA 文库覆盖、Gini、重复相关性、必需基因富集和样本漂移，识别失败或需重做的筛选样本，输出质控结论。",
    "domainId": "life-sciences",
    "subjectId": "genomics",
    "directionId": "functional-genomics",
    "aliases": [
      "bio-crispr-screens-screen-qc",
      "CRISPR 筛选文库与样本质控"
    ]
  },
  "bio-tcr-bcr-analysis-mixcr-analysis": {
    "name": "MiXCR 免疫受体克隆分析",
    "description": "从 TCR/BCR 测序 reads 执行 V(D)J 比对、克隆组装和克隆型计数，检查链配对与测序错误，输出克隆型表和多样性指标。",
    "domainId": "life-sciences",
    "subjectId": "proteomics-microbiome",
    "directionId": "microbiome-immune",
    "aliases": [
      "bio-tcr-bcr-analysis-mixcr-analysis",
      "MiXCR 免疫受体克隆分析"
    ]
  },
  "bio-tcr-bcr-analysis-vdjtools-analysis": {
    "name": "VDJtools 免疫组库多样性分析",
    "description": "对 MiXCR 等克隆型表执行长度分布、V/J 使用、克隆多样性与样本间重叠分析，输出组库结构比较和可视化。",
    "domainId": "life-sciences",
    "subjectId": "proteomics-microbiome",
    "directionId": "microbiome-immune",
    "aliases": [
      "bio-tcr-bcr-analysis-vdjtools-analysis",
      "VDJtools 免疫组库多样性分析"
    ]
  },
  "bio-flow-cytometry-clustering-phenotyping": {
    "name": "流式与 CyTOF 聚类表型",
    "description": "对补偿后的流式或 CyTOF 数据做变换、降维和聚类，识别细胞群并检查标记表达与样本组成，输出表型标签和统计。",
    "domainId": "methods",
    "subjectId": "experimental-methods",
    "directionId": "cell-molecular",
    "aliases": [
      "bio-flow-cytometry-clustering-phenotyping",
      "流式与 CyTOF 聚类表型"
    ]
  },
  "bio-flow-cytometry-doublet-detection": {
    "name": "流式细胞双细胞检测",
    "description": "利用 FSC/SSC 面积高度、事件相关性和混合模型识别粘连或双细胞事件，输出双细胞评分与过滤阈值。",
    "domainId": "methods",
    "subjectId": "experimental-methods",
    "directionId": "cell-molecular",
    "aliases": [
      "bio-flow-cytometry-doublet-detection",
      "流式细胞双细胞检测"
    ]
  },
  "bio-flow-cytometry-bead-normalization": {
    "name": "CyTOF 珠归一化与漂移校正",
    "description": "使用 EQ/珠通道估计批次内信号漂移，拟合校正曲线并评估归一化前后稳定性，输出校正后的 CyTOF 事件表。",
    "domainId": "methods",
    "subjectId": "experimental-methods",
    "directionId": "cell-molecular",
    "aliases": [
      "bio-flow-cytometry-bead-normalization",
      "CyTOF 珠归一化与漂移校正"
    ]
  },
  "bio-structural-biology-structure-navigation": {
    "name": "蛋白结构解析与批量提取",
    "description": "读取 PDB/mmCIF 结构，提取链序列、配体、缺失残基和无序区域，批量遍历结构并输出可分析的结构元数据。",
    "domainId": "drug-structure",
    "subjectId": "structural-biology",
    "directionId": "structure-prediction",
    "aliases": [
      "bio-structural-biology-structure-navigation",
      "蛋白结构解析与批量提取"
    ]
  },
  "bio-conformer-generation": {
    "name": "分子三维构象生成",
    "description": "从 SMILES 或分子集生成低能三维构象，执行能量优化、构象去重和立体化学检查，输出可用于对接或形状分析的构象库。",
    "domainId": "drug-structure",
    "subjectId": "chem-tools",
    "directionId": "cheminformatics",
    "aliases": [
      "bio-conformer-generation",
      "分子三维构象生成"
    ]
  },
  "bio-molecular-descriptors": {
    "name": "分子描述符计算与筛选",
    "description": "从 SMILES 计算理化、拓扑和片段描述符，处理缺失与标准化并检查适用域，输出可进入 QSAR 或过滤规则的分子特征表。",
    "domainId": "drug-structure",
    "subjectId": "chem-tools",
    "directionId": "cheminformatics",
    "aliases": [
      "bio-molecular-descriptors",
      "分子描述符计算与筛选"
    ]
  },
  "bio-qsar-modeling": {
    "name": "QSAR 定量构效关系建模",
    "description": "从分子结构和活性标签构建训练/验证拆分、特征选择和回归分类模型，执行适用域与外部验证，输出性质预测和不确定性。",
    "domainId": "drug-structure",
    "subjectId": "chem-tools",
    "directionId": "cheminformatics",
    "aliases": [
      "bio-qsar-modeling",
      "QSAR 定量构效关系建模"
    ]
  },
  "bio-reaction-enumeration": {
    "name": "化学反应组合枚举",
    "description": "从反应 SMARTS、构建块和产物规则枚举可合成分子，执行价态与重复检查并输出去重后的候选库。",
    "domainId": "drug-structure",
    "subjectId": "chem-tools",
    "directionId": "cheminformatics",
    "aliases": [
      "bio-reaction-enumeration",
      "化学反应组合枚举"
    ]
  },
  "bio-similarity-searching": {
    "name": "分子相似性检索",
    "description": "从查询分子和化合物库计算指纹相似度，选择 Tanimoto、Tversky 或余弦度量并做最近邻检索，输出相似分子和活性悬崖诊断。",
    "domainId": "drug-structure",
    "subjectId": "chem-tools",
    "directionId": "cheminformatics",
    "aliases": [
      "bio-similarity-searching",
      "分子相似性检索"
    ]
  },
  "bio-shape-similarity": {
    "name": "分子三维形状相似性",
    "description": "基于构象叠合和形状/静电特征比较分子，执行查询搜索、打分和阈值选择，输出三维相似候选及叠合质量。",
    "domainId": "drug-structure",
    "subjectId": "chem-tools",
    "directionId": "cheminformatics",
    "aliases": [
      "bio-shape-similarity",
      "分子三维形状相似性"
    ]
  },
  "bio-genome-engineering-grna-design": {
    "name": "CRISPR sgRNA 设计",
    "description": "从目标基因或基因组区间枚举 PAM 邻近 guide，评估 on-target、off-target、GC 和多聚碱基风险，输出排序后的 sgRNA 候选。",
    "domainId": "life-sciences",
    "subjectId": "genomics",
    "directionId": "functional-genomics",
    "aliases": [
      "bio-genome-engineering-grna-design",
      "CRISPR sgRNA 设计"
    ]
  },
  "bio-genome-engineering-base-editing-design": {
    "name": "碱基编辑 guide 设计",
    "description": "根据碱基编辑窗口、PAM 和目标碱基转换枚举 guide，评估 bystander 编辑、脱靶和修复结果，输出候选与风险分层。",
    "domainId": "life-sciences",
    "subjectId": "genomics",
    "directionId": "functional-genomics",
    "aliases": [
      "bio-genome-engineering-base-editing-design",
      "碱基编辑 guide 设计"
    ]
  },
  "bio-crispr-screens-bagel-essentiality": {
    "name": "BAGEL2 必需基因分析",
    "description": "从 CRISPR 计数表构建对照分布，计算基因级 Bayes 因子并排序必需基因，检查文库偏倚和假发现，输出必需性结果。",
    "domainId": "life-sciences",
    "subjectId": "genomics",
    "directionId": "functional-genomics",
    "aliases": [
      "bio-crispr-screens-bagel-essentiality",
      "BAGEL2 必需基因分析"
    ]
  },
  "bio-crispr-screens-copy-number-correction": {
    "name": "CRISPR 筛选拷贝数校正",
    "description": "从 sgRNA 计数和 CNV 估计校正局部拷贝数对读段丰度的影响，重算基因级得分并比较校正前后，输出校正结果和诊断。",
    "domainId": "life-sciences",
    "subjectId": "genomics",
    "directionId": "functional-genomics",
    "aliases": [
      "bio-crispr-screens-copy-number-correction",
      "CRISPR 筛选拷贝数校正"
    ]
  },
  "bio-crispr-screens-drugz-chemogenomic": {
    "name": "DrugZ 化学基因组筛选",
    "description": "对药物处理与对照的 sgRNA 计数执行 DrugZ 联合分析，估计基因级药敏/增敏效应并检查重复一致性，输出候选靶点。",
    "domainId": "life-sciences",
    "subjectId": "genomics",
    "directionId": "functional-genomics",
    "aliases": [
      "bio-crispr-screens-drugz-chemogenomic",
      "DrugZ 化学基因组筛选"
    ]
  },
  "omop-cdm-etl": {
    "name": "OMOP CDM ETL 与字段映射",
    "description": "把医院、登记库或理赔数据映射到 OMOP CDM 5.4，产出可审计的 source-to-concept 映射、ETL 脚本与初始质量报告。",
    "domainId": "clinical",
    "subjectId": "clinical-data-standards",
    "directionId": "rwe",
    "aliases": [
      "omop-cdm-etl",
      "OMOP CDM ETL 与字段映射"
    ]
  },
  "ohdsi-cohort-phenotyping": {
    "name": "OHDSI 表型与队列构建",
    "description": "用 OHDSI 表型定义、概念集与 CohortGenerator 构建可复现的暴露、结局与纳入排除队列。",
    "domainId": "clinical",
    "subjectId": "clinical-data-standards",
    "directionId": "rwe",
    "aliases": [
      "ohdsi-cohort-phenotyping",
      "OHDSI 表型与队列构建"
    ]
  },
  "ohdsi-data-quality": {
    "name": "OHDSI 数据质量诊断（DQD）",
    "description": "运行 DataQualityDashboard，按 completeness、conformance、plausibility 三类检查定位 OMOP 数据的系统性缺陷。",
    "domainId": "clinical",
    "subjectId": "clinical-data-standards",
    "directionId": "rwe",
    "aliases": [
      "ohdsi-data-quality",
      "OHDSI 数据质量诊断（DQD）"
    ]
  },
  "propensity-score-iptw": {
    "name": "倾向评分与 IPTW 效应估计",
    "description": "构建倾向评分、检查重叠与协变量平衡，用 IPTW 或标准化估计 ATE/ATT，并给出稳健方差。",
    "domainId": "clinical",
    "subjectId": "clinical-data-standards",
    "directionId": "rwe",
    "aliases": [
      "propensity-score-iptw",
      "倾向评分与 IPTW 效应估计"
    ]
  },
  "target-trial-emulation": {
    "name": "目标试验模拟（TTE）",
    "description": "把观察性数据映射成目标试验的 eligibility、treatment、assignment、follow-up 与 estimand，处理换药与延迟入组。",
    "domainId": "clinical",
    "subjectId": "clinical-data-standards",
    "directionId": "rwe",
    "aliases": [
      "target-trial-emulation",
      "目标试验模拟（TTE）"
    ]
  },
  "difference-in-differences": {
    "name": "双重差分（DID）与事件研究",
    "description": "用处理组/对照组的前后变化估计政策或干预效应，检查平行趋势并给出事件研究图。",
    "domainId": "clinical",
    "subjectId": "clinical-data-standards",
    "directionId": "rwe",
    "aliases": [
      "difference-in-differences",
      "双重差分（DID）与事件研究"
    ]
  },
  "interrupted-time-series": {
    "name": "中断时间序列（ITS）",
    "description": "估计政策或干预前后的水平变化与斜率变化，处理季节性与自相关。",
    "domainId": "clinical",
    "subjectId": "clinical-data-standards",
    "directionId": "rwe",
    "aliases": [
      "interrupted-time-series",
      "中断时间序列（ITS）"
    ]
  },
  "competing-risks": {
    "name": "竞争风险分析",
    "description": "在存在竞争事件时估计 cause-specific hazard 与 cumulative incidence function，避免把竞争事件当删失。",
    "domainId": "clinical",
    "subjectId": "clinical-data-standards",
    "directionId": "rwe",
    "aliases": [
      "competing-risks",
      "竞争风险分析"
    ]
  },
  "multiple-imputation": {
    "name": "多重插补与缺失数据敏感性",
    "description": "按缺失机制选择插补模型，生成多重插补数据集并汇总效应，报告缺失比例与敏感性。",
    "domainId": "clinical",
    "subjectId": "clinical-data-standards",
    "directionId": "rwe",
    "aliases": [
      "multiple-imputation",
      "多重插补与缺失数据敏感性"
    ]
  },
  "cdisc-sdtm-adam": {
    "name": "CDISC SDTM/ADaM 数据集构建",
    "description": "按 SDTM IG 与 ADaM IG 组织受试者、暴露、事件、实验室与结局数据，保留可追溯的 derivations。",
    "domainId": "clinical",
    "subjectId": "clinical-data-standards",
    "directionId": "rwe",
    "aliases": [
      "cdisc-sdtm-adam",
      "CDISC SDTM/ADaM 数据集构建"
    ]
  },
  "define-xml": {
    "name": "define.xml 与递交元数据",
    "description": "生成 define.xml 2.1 元数据，覆盖数据集、变量、codelist、method 与注释，供监管递交和内部复用。",
    "domainId": "clinical",
    "subjectId": "clinical-data-standards",
    "directionId": "rwe",
    "aliases": [
      "define-xml",
      "define.xml 与递交元数据"
    ]
  },
  "fhir-smart": {
    "name": "FHIR/SMART 数据接入",
    "description": "用 FHIR R4 资源与 SMART on FHIR 授权拉取患者、观察、用药与就诊数据，处理分页、版本与同意。",
    "domainId": "clinical",
    "subjectId": "clinical-data-standards",
    "directionId": "rwe",
    "aliases": [
      "fhir-smart",
      "FHIR/SMART 数据接入"
    ]
  },
  "redcap-api": {
    "name": "REDCap API 数据导出与校验",
    "description": "通过 REDCap API 导出项目数据、元数据、重复表单与审计日志，生成可复现的清洗输入。",
    "domainId": "clinical",
    "subjectId": "clinical-data-standards",
    "directionId": "rwe",
    "aliases": [
      "redcap-api",
      "REDCap API 数据导出与校验"
    ]
  },
  "clinical-deidentification": {
    "name": "临床文本去标识与风险复核",
    "description": "对病历、病理与影像报告做 PHI 检测、替换与人工复核，输出可审计的去标识映射。",
    "domainId": "clinical",
    "subjectId": "clinical-data-standards",
    "directionId": "rwe",
    "aliases": [
      "clinical-deidentification",
      "临床文本去标识与风险复核"
    ]
  },
  "record-statement": {
    "name": "RECORD 声明与观察性研究报告",
    "description": "按 RECORD 清单报告数据来源、选择、编码、偏倚与可及性，把数据库研究写清楚。",
    "domainId": "clinical",
    "subjectId": "clinical-data-standards",
    "directionId": "rwe",
    "aliases": [
      "record-statement",
      "RECORD 声明与观察性研究报告"
    ]
  },
  "external-control-arm": {
    "name": "外部对照臂设计与偏倚控制",
    "description": "为单臂试验或罕见病研究设计外部对照，评估人群可比性、终点一致性与监管可接受性。",
    "domainId": "clinical",
    "subjectId": "clinical-data-standards",
    "directionId": "rwe",
    "aliases": [
      "external-control-arm",
      "外部对照臂设计与偏倚控制"
    ]
  },
  "rwe-protocol": {
    "name": "RWE 研究方案与预注册",
    "description": "把真实世界研究写成可执行的 protocol：问题、数据源、队列、estimand、分析计划与偏倚控制。",
    "domainId": "clinical",
    "subjectId": "clinical-data-standards",
    "directionId": "rwe",
    "aliases": [
      "rwe-protocol",
      "RWE 研究方案与预注册"
    ]
  },
  "table1-baseline": {
    "name": "Table 1 基线表与组间比较",
    "description": "生成符合期刊规范的 Table 1，报告缺失、标准化差异与组间比较，不把 P 值当平衡指标。",
    "domainId": "clinical",
    "subjectId": "clinical-data-standards",
    "directionId": "rwe",
    "aliases": [
      "table1-baseline",
      "Table 1 基线表与组间比较"
    ]
  },
  "immortal-time-bias": {
    "name": "Immortal time 与时间相关偏倚检查",
    "description": "识别 immortal time、landmark 与时间依赖暴露偏倚，给出时间零点、landmark 与敏感性分析方案。",
    "domainId": "clinical",
    "subjectId": "clinical-data-standards",
    "directionId": "rwe",
    "aliases": [
      "immortal-time-bias",
      "Immortal time 与时间相关偏倚检查"
    ]
  },
  "estimand-sensitivity-rwe": {
    "name": "RWE estimand 与敏感性分析",
    "description": "把 ICH E9(R1) estimand 五要素落到 RWE 分析，设计 intercurrent event 处理与定量偏倚分析。",
    "domainId": "clinical",
    "subjectId": "clinical-data-standards",
    "directionId": "rwe",
    "aliases": [
      "estimand-sensitivity-rwe",
      "RWE estimand 与敏感性分析"
    ]
  },
  "cpic-guideline-application": {
    "name": "CPIC 指南查询与落地",
    "description": "按基因-药物对查 CPIC 指南，提取表型、推荐等级、证据级别与可执行剂量建议，保留指南版本。",
    "domainId": "clinical",
    "subjectId": "clinical-pharmacology",
    "directionId": "pgx-pv",
    "aliases": [
      "cpic-guideline-application",
      "CPIC 指南查询与落地"
    ]
  },
  "pharmcat-annotation": {
    "name": "PharmCAT 基因型注释",
    "description": "用 PharmCAT 从 VCF 提取 PGx 位点、判定 diplotype、输出表型与 CPIC 推荐，并检查位点覆盖与矛盾。",
    "domainId": "clinical",
    "subjectId": "clinical-pharmacology",
    "directionId": "pgx-pv",
    "aliases": [
      "pharmcat-annotation",
      "PharmCAT 基因型注释"
    ]
  },
  "cyp2d6-phenoconversion": {
    "name": "CYP2D6 表型转换与药物抑制",
    "description": "处理 CYP2D6 基因型、拷贝数、底物与强抑制剂导致的 phenoconversion，避免只看基因型。",
    "domainId": "clinical",
    "subjectId": "clinical-pharmacology",
    "directionId": "pgx-pv",
    "aliases": [
      "cyp2d6-phenoconversion",
      "CYP2D6 表型转换与药物抑制"
    ]
  },
  "hla-adr-risk": {
    "name": "HLA 药物超敏风险解释",
    "description": "解释 HLA-B*57:01、HLA-B*15:02、HLA-B*58:01 等位点与阿巴卡韦、卡马西平、别嘌醇的风险，区分携带与未携带。",
    "domainId": "clinical",
    "subjectId": "clinical-pharmacology",
    "directionId": "pgx-pv",
    "aliases": [
      "hla-adr-risk",
      "HLA 药物超敏风险解释"
    ]
  },
  "pharmgkb-clinpgx-evidence": {
    "name": "PharmGKB/ClinPGx 证据检索",
    "description": "检索 PharmGKB/ClinPGx 的基因-药物证据、临床注释与指南，区分证据等级并保留访问日期。",
    "domainId": "clinical",
    "subjectId": "clinical-pharmacology",
    "directionId": "pgx-pv",
    "aliases": [
      "pharmgkb-clinpgx-evidence",
      "PharmGKB/ClinPGx 证据检索"
    ]
  },
  "warfarin-dosing": {
    "name": "华法林基因导向剂量评估",
    "description": "结合 CYP2C9、VKORC1、年龄、体重与合并用药评估华法林起始剂量，强调 INR 监测优先。",
    "domainId": "clinical",
    "subjectId": "clinical-pharmacology",
    "directionId": "pgx-pv",
    "aliases": [
      "warfarin-dosing",
      "华法林基因导向剂量评估"
    ]
  },
  "clopidogrel-cyp2c19": {
    "name": "氯吡格雷 CYP2C19 反应性评估",
    "description": "按 CYP2C19 表型评估氯吡格雷活性代谢物暴露与心血管事件风险，讨论替代 P2Y12 抑制剂。",
    "domainId": "clinical",
    "subjectId": "clinical-pharmacology",
    "directionId": "pgx-pv",
    "aliases": [
      "clopidogrel-cyp2c19",
      "氯吡格雷 CYP2C19 反应性评估"
    ]
  },
  "tacrolimus-cyp3a5": {
    "name": "他克莫司 CYP3A5 剂量评估",
    "description": "按 CYP3A5 expresser/non-expresser 表型评估他克莫司起始剂量与谷浓度监测，结合移植类型与合并用药。",
    "domainId": "clinical",
    "subjectId": "clinical-pharmacology",
    "directionId": "pgx-pv",
    "aliases": [
      "tacrolimus-cyp3a5",
      "他克莫司 CYP3A5 剂量评估"
    ]
  },
  "allopurinol-hla-b-58-01": {
    "name": "别嘌醇 HLA-B*58:01 风险解释",
    "description": "按 HLA-B*58:01 状态评估别嘌醇严重皮肤不良反应风险，讨论替代降尿酸方案与人群筛查。",
    "domainId": "clinical",
    "subjectId": "clinical-pharmacology",
    "directionId": "pgx-pv",
    "aliases": [
      "allopurinol-hla-b-58-01",
      "别嘌醇 HLA-B*58:01 风险解释"
    ]
  },
  "vancomycin-auc-tdm": {
    "name": "万古霉素 AUC 导向 TDM",
    "description": "用贝叶斯或两点采样估算万古霉素 AUC24/MIC，按肾功能与感染部位设定目标，避免只看谷浓度。",
    "domainId": "clinical",
    "subjectId": "clinical-pharmacology",
    "directionId": "pgx-pv",
    "aliases": [
      "vancomycin-auc-tdm",
      "万古霉素 AUC 导向 TDM"
    ]
  },
  "organ-impairment-dosing": {
    "name": "肾/肝/儿科/妊娠剂量调整",
    "description": "按 eGFR/Child-Pugh、体重与胎龄调整药物剂量，标明证据来源与监测要求。",
    "domainId": "clinical",
    "subjectId": "clinical-pharmacology",
    "directionId": "pgx-pv",
    "aliases": [
      "organ-impairment-dosing",
      "肾/肝/儿科/妊娠剂量调整"
    ]
  },
  "drug-drug-interaction": {
    "name": "药物相互作用核查与分级",
    "description": "按机制、严重程度与证据质量核查 DDI，区分药代/药效、禁忌/需监测，并给出替代方案。",
    "domainId": "clinical",
    "subjectId": "clinical-pharmacology",
    "directionId": "pgx-pv",
    "aliases": [
      "drug-drug-interaction",
      "药物相互作用核查与分级"
    ]
  },
  "faers-disproportionality": {
    "name": "FAERS 不成比例分析",
    "description": "从 FAERS/openFDA 构建药物-事件 2x2 表，计算 ROR/PRR/IC，处理重复报告与混杂，输出信号清单。",
    "domainId": "clinical",
    "subjectId": "clinical-pharmacology",
    "directionId": "pgx-pv",
    "aliases": [
      "faers-disproportionality",
      "FAERS 不成比例分析"
    ]
  },
  "livertox-rucam": {
    "name": "药物性肝损伤评估（LiverTox/RUCAM）",
    "description": "结合 LiverTox 证据与 RUCAM 量表评估药物性肝损伤的可能性，列出替代病因与因果权重。",
    "domainId": "clinical",
    "subjectId": "clinical-pharmacology",
    "directionId": "pgx-pv",
    "aliases": [
      "livertox-rucam",
      "药物性肝损伤评估（LiverTox/RUCAM）"
    ]
  },
  "population-pk-pd": {
    "name": "群体 PK/PD 建模",
    "description": "用非线性混合效应模型估计群体 PK 参数、协变量效应与个体暴露，支持剂量模拟。",
    "domainId": "clinical",
    "subjectId": "clinical-pharmacology",
    "directionId": "pgx-pv",
    "aliases": [
      "population-pk-pd",
      "群体 PK/PD 建模"
    ]
  },
  "pgx-report": {
    "name": "PGx 报告生成与解释边界",
    "description": "把基因型、表型、CPIC 推荐、证据等级与局限性组织成可读的 PGx 报告，避免越界诊断。",
    "domainId": "clinical",
    "subjectId": "clinical-pharmacology",
    "directionId": "pgx-pv",
    "aliases": [
      "pgx-report",
      "PGx 报告生成与解释边界"
    ]
  },
  "pharmacogenomic-cds": {
    "name": "PGx 临床决策支持规则接入",
    "description": "把 PGx 结果接入 CDS 规则：触发条件、推荐动作、证据链接与忽略理由，避免硬编码到界面。",
    "domainId": "clinical",
    "subjectId": "clinical-pharmacology",
    "directionId": "pgx-pv",
    "aliases": [
      "pharmacogenomic-cds",
      "PGx 临床决策支持规则接入"
    ]
  },
  "medication-safety-signal": {
    "name": "用药安全信号评估与跟进",
    "description": "把 FAERS、文献与院内数据信号汇总，按时序、剂量反应、去激发/再激发与生物学合理性评估。",
    "domainId": "clinical",
    "subjectId": "clinical-pharmacology",
    "directionId": "pgx-pv",
    "aliases": [
      "medication-safety-signal",
      "用药安全信号评估与跟进"
    ]
  },
  "ich-e9r1-estimand": {
    "name": "ICH E9(R1) estimand 定义",
    "description": "把试验问题写成 treatment、population、variable、intercurrent event 与 population-level summary 五要素，绑定统计方法。",
    "domainId": "clinical",
    "subjectId": "clinical-trials",
    "directionId": "design-regulatory",
    "aliases": [
      "ich-e9r1-estimand",
      "ICH E9(R1) estimand 定义"
    ]
  },
  "pico-endpoint-definition": {
    "name": "PICO 与终点定义",
    "description": "把研究问题拆成 PICO，定义主要/次要终点、测量时点、阈值与缺失处理，避免终点漂移。",
    "domainId": "clinical",
    "subjectId": "clinical-trials",
    "directionId": "design-regulatory",
    "aliases": [
      "pico-endpoint-definition",
      "PICO 与终点定义"
    ]
  },
  "randomization-blinding": {
    "name": "随机化与盲法设计",
    "description": "选择随机化方法、区组、分层因素与盲法层级，生成可审计的分配序列与揭盲记录。",
    "domainId": "clinical",
    "subjectId": "clinical-trials",
    "directionId": "design-regulatory",
    "aliases": [
      "randomization-blinding",
      "随机化与盲法设计"
    ]
  },
  "sample-size-trial": {
    "name": "临床试验样本量与把握度",
    "description": "按主要终点、效应量、变异、脱落率与检验水准计算样本量，给出敏感性场景。",
    "domainId": "clinical",
    "subjectId": "clinical-trials",
    "directionId": "design-regulatory",
    "aliases": [
      "sample-size-trial",
      "临床试验样本量与把握度"
    ]
  },
  "interim-analysis-alpha-spending": {
    "name": "期中分析与 alpha spending",
    "description": "设计期中分析时点、alpha spending 函数、停止边界与执行偏差容忍度，控制整体 I 类错误。",
    "domainId": "clinical",
    "subjectId": "clinical-trials",
    "directionId": "design-regulatory",
    "aliases": [
      "interim-analysis-alpha-spending",
      "期中分析与 alpha spending"
    ]
  },
  "dsmb-charter": {
    "name": "DSMB 章程与数据监查",
    "description": "编写独立数据监查委员会章程：成员、职责、数据范围、会议节奏、停止建议与保密规则。",
    "domainId": "clinical",
    "subjectId": "clinical-trials",
    "directionId": "design-regulatory",
    "aliases": [
      "dsmb-charter",
      "DSMB 章程与数据监查"
    ]
  },
  "adaptive-design-trial": {
    "name": "适应性试验设计",
    "description": "设计样本量重估、剂量选择、富集或无缝 II/III 期等适应性方案，控制操作偏倚与 I 类错误。",
    "domainId": "clinical",
    "subjectId": "clinical-trials",
    "directionId": "design-regulatory",
    "aliases": [
      "adaptive-design-trial",
      "适应性试验设计"
    ]
  },
  "platform-trial": {
    "name": "平台试验与主方案设计",
    "description": "设计多臂多阶段平台试验：共享对照、添加/删除臂、主方案与子方案、统计效率与监管沟通。",
    "domainId": "clinical",
    "subjectId": "clinical-trials",
    "directionId": "design-regulatory",
    "aliases": [
      "platform-trial",
      "平台试验与主方案设计"
    ]
  },
  "consort-spirit-reporting": {
    "name": "CONSORT/SPIRIT 报告核对",
    "description": "按 CONSORT 2010/SPIRIT 2013 清单核对试验方案与报告，覆盖流程图、盲法、样本量、结局与偏差。",
    "domainId": "clinical",
    "subjectId": "clinical-trials",
    "directionId": "design-regulatory",
    "aliases": [
      "consort-spirit-reporting",
      "CONSORT/SPIRIT 报告核对"
    ]
  },
  "trial-registration-disclosure": {
    "name": "试验注册与结果披露",
    "description": "核对 ClinicalTrials.gov/WHO ICTRP 注册、方案变更、结果摘要与个体数据共享声明。",
    "domainId": "clinical",
    "subjectId": "clinical-trials",
    "directionId": "design-regulatory",
    "aliases": [
      "trial-registration-disclosure",
      "试验注册与结果披露"
    ]
  },
  "cdisc-submission-package": {
    "name": "CDISC 递交包与 eCTD 准备",
    "description": "组织 SDTM/ADaM、define.xml、临床研究报告与 eCTD 模块，跑一致性检查并生成递交清单。",
    "domainId": "clinical",
    "subjectId": "clinical-trials",
    "directionId": "design-regulatory",
    "aliases": [
      "cdisc-submission-package",
      "CDISC 递交包与 eCTD 准备"
    ]
  },
  "external-control-regulatory": {
    "name": "外部对照的监管解释",
    "description": "把外部对照证据放到监管证据链中解释：可接受性、偏倚、敏感性分析与沟通要点。",
    "domainId": "clinical",
    "subjectId": "clinical-trials",
    "directionId": "design-regulatory",
    "aliases": [
      "external-control-regulatory",
      "外部对照的监管解释"
    ]
  },
  "rob2-assessment": {
    "name": "RoB 2 随机试验偏倚评估",
    "description": "按 RoB 2 五个领域评估随机试验偏倚，使用信号问题、判断依据与总体风险分级。",
    "domainId": "clinical",
    "subjectId": "evidence-synthesis",
    "directionId": "guidelines",
    "aliases": [
      "rob2-assessment",
      "RoB 2 随机试验偏倚评估"
    ]
  },
  "robins-i-assessment": {
    "name": "ROBINS-I 非随机研究偏倚评估",
    "description": "按 ROBINS-I 七个领域评估观察性研究的混杂、选择、分类与报告偏倚，给出总体风险。",
    "domainId": "clinical",
    "subjectId": "evidence-synthesis",
    "directionId": "guidelines",
    "aliases": [
      "robins-i-assessment",
      "ROBINS-I 非随机研究偏倚评估"
    ]
  },
  "grade-evidence-profile": {
    "name": "GRADE 证据分级",
    "description": "从研究设计起步，按风险偏倚、不一致、间接性、不精确与发表偏倚降级，给出证据确定性。",
    "domainId": "clinical",
    "subjectId": "evidence-synthesis",
    "directionId": "guidelines",
    "aliases": [
      "grade-evidence-profile",
      "GRADE 证据分级"
    ]
  },
  "network-meta-analysis": {
    "name": "网络 Meta 分析",
    "description": "构建干预网络、检查传递性与一致性，用频率学或贝叶斯模型估计相对效应与排序。",
    "domainId": "clinical",
    "subjectId": "evidence-synthesis",
    "directionId": "guidelines",
    "aliases": [
      "network-meta-analysis",
      "网络 Meta 分析"
    ]
  },
  "publication-bias-assessment": {
    "name": "发表偏倚与报告偏倚评估",
    "description": "用漏斗图、Egger/ Harbord、trim-and-fill 与试验注册比对评估发表偏倚，解释局限性。",
    "domainId": "clinical",
    "subjectId": "evidence-synthesis",
    "directionId": "guidelines",
    "aliases": [
      "publication-bias-assessment",
      "发表偏倚与报告偏倚评估"
    ]
  },
  "dose-response-meta": {
    "name": "剂量反应 Meta 分析",
    "description": "从分组或个体数据拟合线性/非线性剂量反应曲线，处理参照组与相关误差。",
    "domainId": "clinical",
    "subjectId": "evidence-synthesis",
    "directionId": "guidelines",
    "aliases": [
      "dose-response-meta",
      "剂量反应 Meta 分析"
    ]
  },
  "quadas-2-assessment": {
    "name": "QUADAS-2 诊断准确性偏倚评估",
    "description": "按 QUADAS-2 四领域评估诊断准确性研究的偏倚与适用性，覆盖病例选择、待测试验、参考标准与流程。",
    "domainId": "clinical",
    "subjectId": "evidence-synthesis",
    "directionId": "guidelines",
    "aliases": [
      "quadas-2-assessment",
      "QUADAS-2 诊断准确性偏倚评估"
    ]
  },
  "grade-adolopment-living-review": {
    "name": "GRADE-ADOLOPMENT 与 Living Review",
    "description": "把现有指南适配到本地情境，建立证据更新监测与 living review 流程，记录改编理由。",
    "domainId": "clinical",
    "subjectId": "evidence-synthesis",
    "directionId": "guidelines",
    "aliases": [
      "grade-adolopment-living-review",
      "GRADE-ADOLOPMENT 与 Living Review"
    ]
  },
  "dicom-nifti-bids-conversion": {
    "name": "DICOM/NIfTI/BIDS 影像整理",
    "description": "把 DICOM 序列整理成 NIfTI 与 BIDS 结构，保留空间信息、去标识与扫描参数，供下游建模复现。",
    "domainId": "clinical",
    "subjectId": "medical-imaging",
    "directionId": "pathology",
    "aliases": [
      "dicom-nifti-bids-conversion",
      "DICOM/NIfTI/BIDS 影像整理"
    ]
  },
  "monai-medical-imaging": {
    "name": "MONAI 医学影像建模",
    "description": "用 MONAI 构建可复现的影像预处理、分割/分类训练与推理管线，记录变换、划分与随机种子。",
    "domainId": "clinical",
    "subjectId": "medical-imaging",
    "directionId": "pathology",
    "aliases": [
      "monai-medical-imaging",
      "MONAI 医学影像建模"
    ]
  },
  "nnunet-segmentation": {
    "name": "nnU-Net 分割训练与推理",
    "description": "按 nnU-Net 数据格式组织影像与标签，跑 plans/preprocess/train/predict，记录 fold 与后处理。",
    "domainId": "clinical",
    "subjectId": "medical-imaging",
    "directionId": "pathology",
    "aliases": [
      "nnunet-segmentation",
      "nnU-Net 分割训练与推理"
    ]
  },
  "pyradiomics-feature-extraction": {
    "name": "PyRadiomics 影像组学特征提取",
    "description": "按 IBSI 口径提取形状、一阶与纹理特征，固定重采样、离散化与 ROI，输出可复现特征表。",
    "domainId": "clinical",
    "subjectId": "medical-imaging",
    "directionId": "pathology",
    "aliases": [
      "pyradiomics-feature-extraction",
      "PyRadiomics 影像组学特征提取"
    ]
  },
  "totalsegmentator-organ-segmentation": {
    "name": "TotalSegmentator 器官分割",
    "description": "用 TotalSegmentator 做 CT/MR 多器官分割，校验标签、体积与异常病例，输出结构化掩膜。",
    "domainId": "clinical",
    "subjectId": "medical-imaging",
    "directionId": "pathology",
    "aliases": [
      "totalsegmentator-organ-segmentation",
      "TotalSegmentator 器官分割"
    ]
  },
  "ibsi-claim-reporting": {
    "name": "IBSI/CLAIM 影像组学报告规范",
    "description": "按 IBSI 与 CLAIM 清单报告影像采集、预处理、特征、建模、验证与可重复性。",
    "domainId": "clinical",
    "subjectId": "medical-imaging",
    "directionId": "pathology",
    "aliases": [
      "ibsi-claim-reporting",
      "IBSI/CLAIM 影像组学报告规范"
    ]
  },
  "wsi-tile-qc": {
    "name": "全切片图像 tile 质控",
    "description": "对 WSI 做组织检测、tile 提取、模糊/血迹/折叠过滤与染色质量评估，输出可追溯 tile 清单。",
    "domainId": "clinical",
    "subjectId": "medical-imaging",
    "directionId": "pathology",
    "aliases": [
      "wsi-tile-qc",
      "全切片图像 tile 质控"
    ]
  },
  "stain-normalization": {
    "name": "H&E 染色归一化",
    "description": "用 Macenko/Vahadane/Reinhard 等方法做染色归一化，固定参考图并评估下游稳定性。",
    "domainId": "clinical",
    "subjectId": "medical-imaging",
    "directionId": "pathology",
    "aliases": [
      "stain-normalization",
      "H&E 染色归一化"
    ]
  },
  "tiatoolbox-pathology": {
    "name": "TIAToolbox 计算病理分析",
    "description": "用 TIAToolbox 做 WSI 读取、组织分割、patch 分类、分割与特征提取，统一坐标与倍率。",
    "domainId": "clinical",
    "subjectId": "medical-imaging",
    "directionId": "pathology",
    "aliases": [
      "tiatoolbox-pathology",
      "TIAToolbox 计算病理分析"
    ]
  },
  "clam-wsi-classification": {
    "name": "CLAM 全切片分类",
    "description": "用 CLAM 的 attention MIL 做 WSI 分类，处理 tile 特征、弱标签、队列划分与注意力热图。",
    "domainId": "clinical",
    "subjectId": "medical-imaging",
    "directionId": "pathology",
    "aliases": [
      "clam-wsi-classification",
      "CLAM 全切片分类"
    ]
  },
  "imaging-model-external-validation": {
    "name": "影像模型外部验证",
    "description": "在独立中心/扫描仪/时间段验证影像模型，报告判别、校准、亚组与失败模式。",
    "domainId": "clinical",
    "subjectId": "medical-imaging",
    "directionId": "pathology",
    "aliases": [
      "imaging-model-external-validation",
      "影像模型外部验证"
    ]
  },
  "nfcore-rnaseq": {
    "name": "nf-core/rnaseq 路由",
    "description": "检测 Nextflow/Java/容器环境，校验 samplesheet，用 test profile 跑通 nf-core/rnaseq，再切本地或远程执行。",
    "domainId": "life-sciences",
    "subjectId": "transcriptomics",
    "directionId": "bulk-rna",
    "aliases": [
      "nfcore-rnaseq",
      "nf-core/rnaseq 路由"
    ]
  },
  "nfcore-sarek": {
    "name": "nf-core/sarek 路由",
    "description": "用 sarek 跑 germline/somatic 变异检测，校验 samplesheet、对照配对、interval 与 annotator 配置。",
    "domainId": "life-sciences",
    "subjectId": "clinical-genomics",
    "directionId": "variants",
    "aliases": [
      "nfcore-sarek",
      "nf-core/sarek 路由"
    ]
  },
  "nfcore-scrnaseq": {
    "name": "nf-core/scrnaseq 路由",
    "description": "用 scrnaseq 处理 10x/其他单细胞 FASTQ，校验 samplesheet、barcode 白名单与 aligner。",
    "domainId": "life-sciences",
    "subjectId": "single-cell",
    "directionId": "spatial",
    "aliases": [
      "nfcore-scrnaseq",
      "nf-core/scrnaseq 路由"
    ]
  },
  "nfcore-spatialvi": {
    "name": "nf-core/spatialvi 路由",
    "description": "用 spatialvi 处理 Visium 空间转录组，校验 samplesheet、图像与 spaceranger 参考。",
    "domainId": "life-sciences",
    "subjectId": "single-cell",
    "directionId": "spatial",
    "aliases": [
      "nfcore-spatialvi",
      "nf-core/spatialvi 路由"
    ]
  },
  "nfcore-quantms": {
    "name": "nf-core/quantms 路由",
    "description": "用 quantms 处理 DDA/DIA 质谱数据，校验 samplesheet、FASTA、实验设计与定量方法。",
    "domainId": "life-sciences",
    "subjectId": "proteomics",
    "directionId": "mass-spec",
    "aliases": [
      "nfcore-quantms",
      "nf-core/quantms 路由"
    ]
  },
  "nfcore-mag": {
    "name": "nf-core/mag 路由",
    "description": "用 mag 做宏基因组组装、分箱与分类，校验 samplesheet、宿主过滤与 bin QC。",
    "domainId": "life-sciences",
    "subjectId": "metagenomics",
    "directionId": "mag",
    "aliases": [
      "nfcore-mag",
      "nf-core/mag 路由"
    ]
  },
  "nfcore-raredisease": {
    "name": "nf-core/raredisease 路由",
    "description": "用 raredisease 做罕见病三联/家系分析，校验 pedigree、samplesheet、参考与注释。",
    "domainId": "life-sciences",
    "subjectId": "clinical-genomics",
    "directionId": "variants",
    "aliases": [
      "nfcore-raredisease",
      "nf-core/raredisease 路由"
    ]
  },
  "nfcore-oncoanalyser": {
    "name": "nf-core/oncoanalyser 路由",
    "description": "用 oncoanalyser 整合 WGS/WES/RNA 肿瘤分析，校验配对样本、参考与输出契约。",
    "domainId": "life-sciences",
    "subjectId": "tumor-genomics",
    "directionId": "variants",
    "aliases": [
      "nfcore-oncoanalyser",
      "nf-core/oncoanalyser 路由"
    ]
  },
  "maftools-cohort": {
    "name": "maftools 肿瘤突变队列分析",
    "description": "用 maftools 读取 MAF，做 oncoplot、共突变、突变特征与临床关联，处理队列异质性。",
    "domainId": "life-sciences",
    "subjectId": "tumor-genomics",
    "directionId": "variants",
    "aliases": [
      "maftools-cohort",
      "maftools 肿瘤突变队列分析"
    ]
  },
  "protein-complex-prediction": {
    "name": "蛋白复合物结构预测与评估",
    "description": "用 AlphaFold-Multimer/Boltz 预测复合物，评估 ipTM/pTM、界面与冲突，输出可复现模型。",
    "domainId": "life-sciences",
    "subjectId": "structural-biology",
    "directionId": "complexes",
    "aliases": [
      "protein-complex-prediction",
      "蛋白复合物结构预测与评估"
    ]
  },
  "deseq2-r": {
    "name": "DESeq2 差异表达（R）",
    "description": "用 DESeq2 做 bulk RNA-seq 差异表达，处理设计矩阵、离散估计、LFC 收缩与结果导出。",
    "domainId": "life-sciences",
    "subjectId": "transcriptomics",
    "directionId": "bulk-rna",
    "aliases": [
      "deseq2-r",
      "DESeq2 差异表达（R）"
    ]
  },
  "edger-limma-r": {
    "name": "edgeR/limma 差异表达（R）",
    "description": "用 edgeR/limma-voom 做 bulk 或芯片差异表达，处理 TMM 标准化、权重与对照定义。",
    "domainId": "life-sciences",
    "subjectId": "transcriptomics",
    "directionId": "bulk-rna",
    "aliases": [
      "edger-limma-r",
      "edgeR/limma 差异表达（R）"
    ]
  },
  "complexheatmap-r": {
    "name": "ComplexHeatmap 表达热图",
    "description": "用 ComplexHeatmap 做可复现的聚类热图、注释条、行/列拆分与显著性标记，避免视觉误导。",
    "domainId": "life-sciences",
    "subjectId": "transcriptomics",
    "directionId": "bulk-rna",
    "aliases": [
      "complexheatmap-r",
      "ComplexHeatmap 表达热图"
    ]
  },
  "clusterprofiler-r": {
    "name": "clusterProfiler 富集分析",
    "description": "用 clusterProfiler 做 GO/KEGG/Reactome 过表征与 GSEA，处理背景基因、物种注释与多重检验。",
    "domainId": "life-sciences",
    "subjectId": "transcriptomics",
    "directionId": "bulk-rna",
    "aliases": [
      "clusterprofiler-r",
      "clusterProfiler 富集分析"
    ]
  },
  "msstats-r": {
    "name": "MSstats 蛋白组差异分析",
    "description": "用 MSstats 做质谱蛋白/肽段差异分析，处理 run 级归一化、缺失值与实验设计。",
    "domainId": "life-sciences",
    "subjectId": "proteomics",
    "directionId": "mass-spec",
    "aliases": [
      "msstats-r",
      "MSstats 蛋白组差异分析"
    ]
  },
  "survival-r": {
    "name": "survival 生存分析（R）",
    "description": "用 survival 做 KM、Cox、时间依赖协变量与比例风险检验，报告绝对风险与校准。",
    "domainId": "methods",
    "subjectId": "biostatistics",
    "directionId": "survival",
    "aliases": [
      "survival-r",
      "survival 生存分析（R）"
    ]
  },
  "metafor-r": {
    "name": "metafor 配对/亚组 Meta 分析",
    "description": "用 metafor 拟合随机效应模型，处理效应尺度、异质性、亚组与敏感性分析。",
    "domainId": "clinical",
    "subjectId": "evidence-synthesis",
    "directionId": "guidelines",
    "aliases": [
      "metafor-r",
      "metafor 配对/亚组 Meta 分析"
    ]
  },
  "reproducibility-check": {
    "name": "复现检查",
    "description": "在隔离副本中把项目命令跑两次，比较声明输出的哈希，检查种子、输入与环境锁，输出可审计的复现报告。",
    "domainId": "methods",
    "subjectId": "data-software",
    "directionId": "data-engineering",
    "aliases": [
      "reproducibility-check",
      "复现检查"
    ]
  },
  "geng-academic-fraud-detector": {
    "name": "论文打假检测（耿同学六式）",
    "description": "逐项检查论文中的图片复用、数据异常、图片拼接、统计异常、量产发表和引用/方法矛盾，输出带证据位置的学术打假审查报告。",
    "domainId": "academic",
    "subjectId": "academic-fraud-review",
    "directionId": "integrity-audit",
    "aliases": [
      "geng-academic-fraud-detector",
      "论文打假检测（耿同学六式）"
    ]
  },
  "academic-integrity-self-audit": {
    "name": "学术诚信自查与纠正",
    "description": "面向投稿、修回、发表后质疑和课题组复核，结合数值、图像、引文脚本自查论文数据造假、图片操纵、统计异常和方法缺口，输出风险分级与纠正计划。",
    "domainId": "academic",
    "subjectId": "academic-fraud-review",
    "directionId": "integrity-audit",
    "aliases": [
      "academic-integrity-self-audit",
      "学术诚信自查与纠正"
    ]
  },
  "bio-fraud-forensics": {
    "name": "生物医学论文造假取证",
    "description": "按论文工厂、图像复用/拼接、GRIM/statcheck 统计取证、Text/reagent/network 多层信号筛查生物医学论文，并输出可复现的 PubPeer 级问题清单。",
    "domainId": "academic",
    "subjectId": "academic-fraud-review",
    "directionId": "integrity-audit",
    "aliases": [
      "bio-fraud-forensics",
      "生物医学论文造假取证"
    ]
  },
  "ethical-research": {
    "name": "科研诚信与可核查研究助手",
    "description": "复核稿件中的引用、统计、隐藏提示、不可见字符、聊天机器人残留与夸大表述，提供证据分级、质疑清单和 AI 使用声明。",
    "domainId": "academic",
    "subjectId": "academic-fraud-review",
    "directionId": "integrity-audit",
    "aliases": [
      "ethical-research",
      "科研诚信与可核查研究助手"
    ]
  },
  "research-integrity-citation": {
    "name": "调研引用真实性审查",
    "description": "用流程和脚本强制核对报告/综述的引用存在性、元数据、正文支持关系与检索痕迹，防止 AI 编造文献和幽灵引用。",
    "domainId": "academic",
    "subjectId": "academic-fraud-review",
    "directionId": "integrity-audit",
    "aliases": [
      "research-integrity-citation",
      "调研引用真实性审查"
    ]
  },
  "manuscript-integrity-check": {
    "name": "稿件完整性与投稿前审查",
    "description": "系统性检查稿件未完成内容、超出证据的表述、数字与统计不一致、章节错位、投稿要求及上传文件泄漏，产出可执行的修改清单。",
    "domainId": "academic",
    "subjectId": "academic-fraud-review",
    "directionId": "integrity-audit",
    "aliases": [
      "manuscript-integrity-check",
      "稿件完整性与投稿前审查"
    ]
  },
  "paperconan": {
    "name": "论文柯南：源数据数值取证",
    "description": "检查论文补充源数据表中的重复行列、固定差值、末位数字和统计模式，输出可定位、可复核的数值异常线索。",
    "domainId": "academic",
    "subjectId": "academic-fraud-review",
    "directionId": "integrity-audit",
    "aliases": [
      "paperconan",
      "论文柯南：源数据数值取证"
    ]
  },
  "geng-pre-submission-integrity": {
    "name": "投稿前科研诚信自检（进阶版）",
    "description": "在投稿前系统检查 Word/LaTeX 论文中的末位数字、GRIM、表格算术、回归/方差分析、参考文献和图像复用拼接信号，输出可复核报告。",
    "domainId": "academic",
    "subjectId": "academic-fraud-review",
    "directionId": "integrity-audit",
    "aliases": [
      "geng-pre-submission-integrity",
      "投稿前科研诚信自检（进阶版）"
    ]
  },
  "research-integrity-evidence": {
    "name": "科研证据边界与诚信审计",
    "description": "将研究结论逐条绑定证据状态、访问深度和失败控制，审查检索、证明、复算与评审中的过度断言。",
    "domainId": "academic",
    "subjectId": "academic-fraud-review",
    "directionId": "integrity-audit",
    "aliases": [
      "research-integrity-evidence",
      "科研证据边界与诚信审计"
    ]
  },
  "paper-fraud-auditor": {
    "name": "论文造假风险审查（PDF 证据链）",
    "description": "将论文 PDF 转为可追溯证据台账，执行图片复用、实验数据、末位数字与 Benford 多轮审查，生成带定位的人工复核报告。",
    "domainId": "academic",
    "subjectId": "academic-fraud-review",
    "directionId": "integrity-audit",
    "aliases": [
      "paper-fraud-auditor",
      "论文造假风险审查（PDF 证据链）"
    ]
  },
  "statistical-consistency-check": {
    "name": "统计一致性复核（statcheck / GRIM / GRIMMER）",
    "description": "重算论文报告的 p 值，应用 GRIM/GRIMMER 检验，并将正文数字回溯到分析输出，定位不可能值、决策错误与未溯源数字。",
    "domainId": "academic",
    "subjectId": "academic-fraud-review",
    "directionId": "integrity-audit",
    "aliases": [
      "statistical-consistency-check",
      "统计一致性复核（statcheck / GRIM / GRIMMER）"
    ]
  },
  "citation-verification": {
    "name": "引文真实性与撤稿校验",
    "description": "通过 Crossref、DataCite、OpenAlex、PubMed 与 arXiv 逐条核对文献存在性、元数据、撤稿状态，并生成引用闸门报告。",
    "domainId": "academic",
    "subjectId": "academic-fraud-review",
    "directionId": "integrity-audit",
    "aliases": [
      "citation-verification",
      "引文真实性与撤稿校验"
    ]
  }
}

export const SOMA_OFFICIAL_SKILL_METADATA: Readonly<Record<string, SomaOfficialSkillMetadata>> = {
  "alphafold2": {
    "input": "单链、多链蛋白或蛋白复合物的氨基酸序列",
    "output": "PDB/mmCIF 结构、pLDDT/PAE/ipTM 可信度指标与运行日志",
    "requirements": [
      "GPU 计算环境",
      "ColabFold 运行依赖",
      "可访问外部 MSA 服务"
    ],
    "riskLevel": "medium",
    "riskNote": "计算量大、运行时间可能较长，并依赖外部 MSA 服务",
    "evidenceLevel": "E1-reference"
  },
  "boltz": {
    "input": "蛋白、核酸和小分子的组成信息与序列",
    "output": "复合物结构、置信度指标及可用的结合亲和力预测",
    "requirements": [
      "GPU 计算环境",
      "Boltz 模型权重",
      "可访问模型下载源"
    ],
    "riskLevel": "medium",
    "riskNote": "GPU 显存和时间消耗较高",
    "evidenceLevel": "E1-reference"
  },
  "borzoi": {
    "input": "约 524 kb 的 DNA 序列、基因组坐标或变异记录",
    "output": "转录、剪接、染色质可及性等功能轨道预测和变异效应",
    "requirements": [
      "GPU 计算环境",
      "Borzoi 模型权重",
      "足够的宿主内存"
    ],
    "riskLevel": "medium",
    "riskNote": "单次输入窗口大，内存和计算开销较高",
    "evidenceLevel": "E1-reference"
  },
  "chai1": {
    "input": "蛋白、核酸序列以及小分子 SMILES 或配体描述",
    "output": "复合物结构、置信度指标与运行元数据",
    "requirements": [
      "GPU 计算环境",
      "Chai-1 模型权重",
      "可用的 MSA 资源"
    ],
    "riskLevel": "medium",
    "riskNote": "大模型显存占用高，运行时间较长",
    "evidenceLevel": "E1-reference"
  },
  "diffdock": {
    "input": "蛋白结构文件与配体 SMILES/SDF，可选结合约束",
    "output": "排序后的结合姿态、置信分数与结构文件",
    "requirements": [
      "至少约 32 GB 宿主内存",
      "建议使用 GPU",
      "DiffDock 模型权重"
    ],
    "riskLevel": "high",
    "riskNote": "首次运行耗时和内存开销很高",
    "evidenceLevel": "E1-reference"
  },
  "esmfold2": {
    "input": "单链或多链蛋白氨基酸序列",
    "output": "预测结构、pLDDT/pTM/ipTM/PAE 指标与结构文件",
    "requirements": [
      "GPU 计算环境",
      "ESMFold2 模型权重",
      "可选融合内核依赖"
    ],
    "riskLevel": "high",
    "riskNote": "模型显存占用高，首次下载和推理耗时明显",
    "evidenceLevel": "E1-reference"
  },
  "evo2": {
    "input": "DNA 序列、基因组区域或待评估的变异",
    "output": "序列评分、嵌入、生成序列及可选功能预测",
    "requirements": [
      "GPU 计算环境",
      "Evo 2 模型权重",
      "较大的内存与磁盘空间"
    ],
    "riskLevel": "high",
    "riskNote": "长序列推理计算量很高，必须限制输入规模",
    "evidenceLevel": "E1-reference"
  },
  "fair-esm2": {
    "input": "一条或多条蛋白氨基酸序列，可选突变位置",
    "output": "蛋白嵌入、掩码语言模型评分、突变评分和接触预测",
    "requirements": [
      "Python 环境",
      "ESM-2 模型权重",
      "建议使用 GPU"
    ],
    "riskLevel": "medium",
    "riskNote": "模型权重较大，批量序列会消耗显存",
    "evidenceLevel": "E1-reference"
  },
  "ligandmpnn": {
    "input": "蛋白骨架 PDB、链映射以及配体或小分子环境",
    "output": "配体感知的候选序列、模型评分和结构文件",
    "requirements": [
      "蛋白设计与模型权重",
      "Python 编译工具链",
      "建议使用 GPU"
    ],
    "riskLevel": "medium",
    "riskNote": "链映射或配体解析错误会静默改变设计结果",
    "evidenceLevel": "E1-reference"
  },
  "openfold3": {
    "input": "蛋白序列、链信息和 OpenFold3 查询 JSON",
    "output": "预测结构文件、置信度指标和运行验证记录",
    "requirements": [
      "GPU 计算环境",
      "OpenFold3 权重",
      "序列比对数据库"
    ],
    "riskLevel": "high",
    "riskNote": "数据库、权重和推理都占用大量计算资源",
    "evidenceLevel": "E1-reference"
  },
  "proteinmpnn": {
    "input": "蛋白骨架 PDB、链映射、固定位点与采样参数",
    "output": "候选氨基酸序列、逐序列评分和预测结构",
    "requirements": [
      "ProteinMPNN 模型权重",
      "Python 运行环境",
      "建议使用 GPU"
    ],
    "riskLevel": "medium",
    "riskNote": "链映射或固定位点错误会导致整链被意外重设计",
    "evidenceLevel": "E1-reference"
  },
  "scgpt": {
    "input": "AnnData 表达矩阵、基因词表和 scGPT 检查点",
    "output": "细胞嵌入、注释结果、表示数据和模型评估指标",
    "requirements": [
      "GPU 计算环境",
      "scGPT 词表与权重",
      "Python 单细胞分析依赖"
    ],
    "riskLevel": "high",
    "riskNote": "预处理要求严格，显存和运行时间开销较高",
    "evidenceLevel": "E1-reference"
  },
  "scvi-tools": {
    "input": "保留原始计数的 AnnData、批次字段和可选细胞标签",
    "output": "批次校正潜变量、降维结果、标签迁移与差异表达分析",
    "requirements": [
      "AnnData 原始计数矩阵",
      "Python 单细胞分析环境",
      "建议使用 GPU"
    ],
    "riskLevel": "medium",
    "riskNote": "输入不是原始计数或批次字段错误时会得到误导性结果",
    "evidenceLevel": "E2-static-checked"
  },
  "solublempnn": {
    "input": "蛋白骨架、链映射和可溶性表达约束",
    "output": "候选可溶性序列、评分和结构预测",
    "requirements": [
      "SolubleMPNN 模型权重",
      "Python 运行环境",
      "可选正交可溶性筛选"
    ],
    "riskLevel": "medium",
    "riskNote": "训练集可溶性不等于目标宿主可溶，需保留实验验证",
    "evidenceLevel": "E1-reference"
  },
  "indication-dossier": {
    "input": "适应症、目标人群、地区、时间范围与决策问题",
    "output": "带来源引用的疾病背景、流行病学、治疗格局和未满足需求档案",
    "requirements": [
      "文献或临床连接器",
      "可追溯的公开数据来源"
    ],
    "riskLevel": "medium",
    "riskNote": "依赖外部检索，证据不足时必须明确标注空白",
    "evidenceLevel": "E1-reference"
  },
  "literature-review": {
    "input": "研究问题、检索范围、时间窗和纳入排除标准",
    "output": "带来源引用的证据综合、空白说明和可核查的参考文献",
    "requirements": [
      "可用文献连接器",
      "可访问的全文或摘要",
      "明确的检索范围"
    ],
    "riskLevel": "medium",
    "riskNote": "依赖外部来源；不得把未检索到的文献当作证据",
    "evidenceLevel": "E2-static-checked"
  },
  "env-management": {
    "input": "缺失包、环境错误、目标语言与当前 Notebook 上下文",
    "output": "环境诊断、安装结果、版本检查与必要的内核重启提示",
    "requirements": [
      "可写的 Notebook 或远程环境",
      "安装操作的权限确认"
    ],
    "riskLevel": "medium",
    "riskNote": "会改变当前计算环境的依赖状态",
    "evidenceLevel": "E1-reference"
  },
  "compute-env-setup": {
    "input": "目标 SSH 主机、任务需求、软件包与版本约束",
    "output": "可复现的环境定义、激活方式和可复用主机事实",
    "requirements": [
      "用户自有的 SSH 主机或集群",
      "有效的登录凭证",
      "远程写入权限"
    ],
    "riskLevel": "high",
    "riskNote": "会修改远程环境并可能产生远程计算费用",
    "evidenceLevel": "E1-reference"
  },
  "remote-compute-ssh": {
    "input": "SSH 主机、环境、计算任务、输入文件和期望产物路径",
    "output": "远程任务记录、状态、日志、退出信息和回收的科研成果",
    "requirements": [
      "用户自有的 SSH/集群资源",
      "登录凭证与远程权限",
      "可写远程工作目录"
    ],
    "riskLevel": "high",
    "riskNote": "远程任务可能长时间运行并产生外部资源费用",
    "evidenceLevel": "E1-reference"
  },
  "customize": {
    "input": "要创建或调整的科研专家、技能、范围与用途说明",
    "output": "经过确认的专家或技能配置、预览和变更结果",
    "requirements": [
      "当前工作区支持配置写入",
      "用户确认变更范围"
    ],
    "riskLevel": "medium",
    "riskNote": "会修改可复用的科研资源配置",
    "evidenceLevel": "E1-reference"
  },
  "figure-composer": {
    "input": "研究叙事、真实分析结果、图表面板素材与产物引用",
    "output": "多面板科研图、可编辑图形资产及面板与数据来源的绑定记录",
    "requirements": [
      "Notebook 运行环境",
      "已产出的真实图表与原始数据"
    ],
    "riskLevel": "medium",
    "riskNote": "会写入图形产物；缺少真实数据时不得生成替代图",
    "evidenceLevel": "E2-static-checked"
  },
  "figure-style": {
    "input": "现有科研图表、作图数据与目标期刊规范",
    "output": "图表规范审计、可访问性检查和修正建议",
    "requirements": [
      "可读取的图表或作图代码",
      "目标期刊的格式要求"
    ],
    "riskLevel": "low",
    "riskNote": "默认只审计和修改图表表达，不改变研究结论",
    "evidenceLevel": "E2-static-checked"
  },
  "paper-narrative": {
    "input": "论文草稿、图表、图注、研究问题与待表达的证据标签",
    "output": "图表叙事弧、章节级修改建议和可交接给图表组装的编辑意见",
    "requirements": [
      "可读取的论文与图注",
      "真实研究结果和证据边界"
    ],
    "riskLevel": "low",
    "riskNote": "只重构叙事，不新增未经验证的结果或引用",
    "evidenceLevel": "E2-static-checked"
  },
  "self-awareness": {
    "input": "当前项目、会话、版本和可用能力查询",
    "output": "应用能力清单、项目文件目录、版本沿革和诊断结果",
    "requirements": [
      "当前应用上下文",
      "读取本地项目信息的权限"
    ],
    "riskLevel": "low",
    "riskNote": "默认只读，不修改项目或研究数据",
    "evidenceLevel": "E1-reference"
  },
  "skill-creator": {
    "input": "技能意图、示例任务、预期产出和评估标准",
    "output": "经过测试的 Skill 包、测试用例和可审查的发布候选",
    "requirements": [
      "可写的技能工作区",
      "测试运行环境",
      "用户确认发布范围"
    ],
    "riskLevel": "medium",
    "riskNote": "会创建或修改本地 Skill 包，但不会自动发布",
    "evidenceLevel": "E2-static-checked"
  },
  "13c-metabolic-flux": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "通量分布、拟合诊断与可复现参数",
    "requirements": [
      "Python 3.11+ mfapy",
      "本地运行"
    ],
    "riskLevel": "low",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E2-static-checked"
  },
  "aeon": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "模型、交叉验证、预测与诊断",
    "requirements": [
      "Python 3.11-3.14 aeon 1.6",
      "本地运行"
    ],
    "riskLevel": "low",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E1-reference"
  },
  "alphagenome": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "变异效应表、SHAP 归因、轨迹分数与查询记录",
    "requirements": [
      "Python 3.10+",
      "alphagenome 0.9+",
      "网络访问",
      "ALPHAGENOME_API_KEY（免费非商业）"
    ],
    "riskLevel": "high",
    "riskNote": "需要用户 API 密钥；存在临床边界，不用于患者诊疗；依赖外部服务；含非商业条款；",
    "evidenceLevel": "E2-static-checked"
  },
  "analytical-method-validation": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "验证方案、接受标准、统计比较与报告",
    "requirements": [
      "Python 3.11+",
      "标准库",
      "离线"
    ],
    "riskLevel": "low",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E2-static-checked"
  },
  "anndata": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "规范化 AnnData 对象、校验结果与导出",
    "requirements": [
      "Python 3.12+ anndata",
      "本地运行"
    ],
    "riskLevel": "low",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E1-reference"
  },
  "arboreto": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "调控边排序、网络稳定性与可复现结果",
    "requirements": [
      "Python 3.10+ arboreto/Dask",
      "本地运行"
    ],
    "riskLevel": "low",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E2-static-checked"
  },
  "bids": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "合规 BIDS 数据集、查询结果与验证报告",
    "requirements": [
      "Python 3.10+ PyBIDS、dcm2niix",
      "本地运行"
    ],
    "riskLevel": "low",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E2-static-checked"
  },
  "biopython": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "序列/结构处理结果、比对与注释",
    "requirements": [
      "Python 3.10+ Biopython",
      "本地/NCBI 网络"
    ],
    "riskLevel": "low",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E1-reference"
  },
  "bioservices": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "跨库注释表、通路记录与标识映射",
    "requirements": [
      "Python 3.9-3.13",
      "bioservices 1.16",
      "网络访问",
      "NCBI_EMAIL（BLAST 可选）"
    ],
    "riskLevel": "high",
    "riskNote": "含 GPL/传染性依赖，许可需复核；依赖外部服务；",
    "evidenceLevel": "E2-static-checked"
  },
  "bulk-rnaseq": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "计数矩阵、QC 记录与 PyDESeq2 交接",
    "requirements": [
      "Nextflow/容器或 STAR/Salmon",
      "Python 3.11+",
      "WSL 或 Linux"
    ],
    "riskLevel": "high",
    "riskNote": "需要 WSL/Linux 环境；",
    "evidenceLevel": "E2-static-checked"
  },
  "cellprofiler": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "对象计数、形态/荧光表与叠加图",
    "requirements": [
      "Python 3.12+ helper",
      "CellProfiler 4.2.8",
      "本地运行"
    ],
    "riskLevel": "low",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E2-static-checked"
  },
  "cellxgene-census": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "元数据表、表达切片与参考图谱比较",
    "requirements": [
      "Python 3.10+",
      "cellxgene-census 1.18",
      "TileDB-SOMA 2.3",
      "网络访问",
      "Linux 或 macOS/WSL"
    ],
    "riskLevel": "high",
    "riskNote": "需要下载大型公开数据；需要 WSL/Linux 环境；",
    "evidenceLevel": "E1-reference"
  },
  "citation-management": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "核验后的元数据、BibTeX 与引用报告",
    "requirements": [
      "Python 3.9+ requests",
      "公共学术 API"
    ],
    "riskLevel": "low",
    "riskNote": "依赖外部服务；",
    "evidenceLevel": "E2-static-checked"
  },
  "clinical-decision-support": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "GRADE 证据档案、模型评价、队列表与治理审计包",
    "requirements": [
      "Python 3.11+",
      "标准库",
      "本地离线"
    ],
    "riskLevel": "low",
    "riskNote": "存在临床边界，不用于患者诊疗；",
    "evidenceLevel": "E2-static-checked"
  },
  "clinical-reports": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "研究报告草稿、来源追踪与结构校验结果",
    "requirements": [
      "Python 3.11+",
      "标准库",
      "本地运行"
    ],
    "riskLevel": "low",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E2-static-checked"
  },
  "cobrapy": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "FBA/FVA 结果、敲除筛选与模型校验",
    "requirements": [
      "Python 3.9+",
      "cobra 0.32.1",
      "GLPK/swiglpk",
      "可选商业求解器"
    ],
    "riskLevel": "high",
    "riskNote": "含 GPL/传染性依赖，许可需复核；",
    "evidenceLevel": "E1-reference"
  },
  "dask": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "并行结果、任务图、诊断与资源记录",
    "requirements": [
      "Python 3.10+ Dask",
      "本地/集群"
    ],
    "riskLevel": "low",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E1-reference"
  },
  "database-lookup": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "结构化查询结果、分页记录与来源摘要",
    "requirements": [
      "Python 3.11+",
      "公共/注册 API",
      "部分需 key"
    ],
    "riskLevel": "low",
    "riskNote": "依赖外部服务；",
    "evidenceLevel": "E1-reference"
  },
  "datalad": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "版本化数据集、来源记录与可复现安装",
    "requirements": [
      "Python 3.10+ DataLad/Git",
      "本地/远程"
    ],
    "riskLevel": "low",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E1-reference"
  },
  "datamol": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "标准化分子、描述符表与质量控制",
    "requirements": [
      "Python 3.11+ datamol/RDKit",
      "本地运行"
    ],
    "riskLevel": "low",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E1-reference"
  },
  "deepchem": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "预测模型、校准/评估与数据泄漏审计",
    "requirements": [
      "Python 3.11 DeepChem 2.8",
      "本地/GPU"
    ],
    "riskLevel": "medium",
    "riskNote": "GPU 可选或可加速；",
    "evidenceLevel": "E2-static-checked"
  },
  "deeptools": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "覆盖轨迹、热图、矩阵与 QC",
    "requirements": [
      "Python 3.x + deepTools",
      "本地运行"
    ],
    "riskLevel": "low",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E2-static-checked"
  },
  "depmap": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "依赖图谱关联、共必需性与药敏分析报告",
    "requirements": [
      "Python 3.10+ pandas/scipy",
      "DepMap 公共数据"
    ],
    "riskLevel": "low",
    "riskNote": "使用时需要署名；依赖外部服务；",
    "evidenceLevel": "E2-static-checked"
  },
  "dnanexus-integration": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "工作流定义、运行日志与数据谱系",
    "requirements": [
      "Python 3.11+",
      "dx-toolkit/dxpy",
      "DNAnexus 账户",
      "网络访问",
      "组织许可（部分功能）"
    ],
    "riskLevel": "high",
    "riskNote": "需要外部服务账号；可能产生外部费用；依赖外部云算力；",
    "evidenceLevel": "E2-static-checked"
  },
  "etetoolkit": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "标注树、比较指标与出版级图像",
    "requirements": [
      "Python 3.10+",
      "ete4 4.4.0",
      "可选 Chrome/Chromium",
      "可选 PyQt5"
    ],
    "riskLevel": "high",
    "riskNote": "含 GPL/传染性依赖，许可需复核；",
    "evidenceLevel": "E2-static-checked"
  },
  "experimental-design": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "设计矩阵、随机化方案与偏倚检查",
    "requirements": [
      "Python 3.12+ NumPy/pandas/pyDOE",
      "本地运行"
    ],
    "riskLevel": "low",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E2-static-checked"
  },
  "flowkit": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "门控比例、群体统计与可复现分析",
    "requirements": [
      "Python 3.13 flowkit",
      "本地运行"
    ],
    "riskLevel": "low",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E2-static-checked"
  },
  "folklore-variant-evidence": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "变异证据摘要、文献线索与解析状态",
    "requirements": [
      "网络访问",
      "MCP/JSON-RPC 客户端",
      "公开 Folklore 端点"
    ],
    "riskLevel": "low",
    "riskNote": "存在临床边界，不用于患者诊疗；依赖外部服务；",
    "evidenceLevel": "E1-reference"
  },
  "geniml": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "区间模型方案、兼容性审计与共识 universe",
    "requirements": [
      "Python 3.12+ geniml/gtars",
      "本地运行"
    ],
    "riskLevel": "medium",
    "riskNote": "部分能力需要额外运行依赖；",
    "evidenceLevel": "E2-static-checked"
  },
  "genomic-coordinates": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "规范化坐标、等价性检查与错误报告",
    "requirements": [
      "Python 3.11+",
      "标准库",
      "本地运行"
    ],
    "riskLevel": "low",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E2-static-checked"
  },
  "genomic-intelligence": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "调控预测表、轨迹分数与模型调用记录",
    "requirements": [
      "Python 3.10+",
      "requests",
      "网络访问",
      "可选 GI_API_KEY"
    ],
    "riskLevel": "low",
    "riskNote": "依赖外部服务；",
    "evidenceLevel": "E1-reference"
  },
  "gtars": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "区间统计、覆盖度、分词结果与审计",
    "requirements": [
      "Python 3.10+/Rust CLI",
      "本地运行"
    ],
    "riskLevel": "medium",
    "riskNote": "部分能力需要额外运行依赖；",
    "evidenceLevel": "E2-static-checked"
  },
  "hypothesis-generation": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "假设树、判别预测、测量方案与预注册草案",
    "requirements": [
      "Agent 指南",
      "可选本地脚本"
    ],
    "riskLevel": "low",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E2-static-checked"
  },
  "imaging-data-commons": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "数据集清单、DICOM 下载与引用信息",
    "requirements": [
      "Python 3.11+ idc-index",
      "公共 HTTPS",
      "可选 Google"
    ],
    "riskLevel": "high",
    "riskNote": "依赖外部服务；数据许可混合，需逐项复核；",
    "evidenceLevel": "E2-static-checked"
  },
  "iso-standards-readiness": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "差距分析、证据矩阵与整改清单",
    "requirements": [
      "Python 3.11+",
      "本地脚本"
    ],
    "riskLevel": "low",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E2-static-checked"
  },
  "lab-hardware-cad": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "参数化 CAD、STEP/STL/DXF 与干涉检查",
    "requirements": [
      "Python 3.11-3.14 build123d",
      "本地运行"
    ],
    "riskLevel": "low",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E2-static-checked"
  },
  "labarchive-integration": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "条目操作计划、库存映射与审计记录",
    "requirements": [
      "Python 3.11+",
      "LabArchives 账户",
      "访问密钥/UID",
      "网络访问"
    ],
    "riskLevel": "medium",
    "riskNote": "需要用户凭证；依赖外部服务；",
    "evidenceLevel": "E2-static-checked"
  },
  "latchbio-integration": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "工作流定义、运行记录与资源清单",
    "requirements": [
      "Python 3.9-3.12",
      "Latch SDK 2.77.1",
      "Latch 账户",
      "网络访问",
      "Docker（本地镜像构建）"
    ],
    "riskLevel": "high",
    "riskNote": "需要外部服务账号；可能产生外部费用；依赖外部云算力；",
    "evidenceLevel": "E2-static-checked"
  },
  "liteparse": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "空间文本、Markdown、页面图与 RAG JSON",
    "requirements": [
      "Python 3.10+ liteparse",
      "LibreOffice 可选"
    ],
    "riskLevel": "low",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E2-static-checked"
  },
  "mageck": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "基因命中排序、效应量、FDR 与 QC",
    "requirements": [
      "Python 3.11+ MAGeCK",
      "本地/集群"
    ],
    "riskLevel": "medium",
    "riskNote": "部分能力需要额外运行依赖；",
    "evidenceLevel": "E2-static-checked"
  },
  "matlab": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可运行/迁移代码、测试与 MAT 交换",
    "requirements": [
      "MATLAB R2026a 或 GNU Octave 11.3",
      "本地运行"
    ],
    "riskLevel": "high",
    "riskNote": "需要商业软件许可；",
    "evidenceLevel": "E2-static-checked"
  },
  "medchem": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "通过/淘汰清单、结构警报与理由",
    "requirements": [
      "Python 3.11+ medchem/RDKit",
      "本地运行"
    ],
    "riskLevel": "low",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E2-static-checked"
  },
  "molecular-dynamics": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "轨迹、RMSD/RMSF、接触图和稳定性报告",
    "requirements": [
      "Python 3.11+ OpenMM/MDAnalysis",
      "GPU 可选"
    ],
    "riskLevel": "medium",
    "riskNote": "GPU 可选或可加速；",
    "evidenceLevel": "E1-reference"
  },
  "molfeat": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "特征矩阵、配置与分子-标签对齐报告",
    "requirements": [
      "Python 3.11+ molfeat",
      "本地/预训练模型网络"
    ],
    "riskLevel": "low",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E1-reference"
  },
  "ncats-arax": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "带来源的证据边、路径与知识图谱摘要",
    "requirements": [
      "Python 3.10+",
      "公共 ARAX HTTPS API"
    ],
    "riskLevel": "low",
    "riskNote": "依赖外部服务；",
    "evidenceLevel": "E2-static-checked"
  },
  "networkx": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "网络指标、社区、路径与可复现图",
    "requirements": [
      "Python 3.12+ NetworkX",
      "本地运行"
    ],
    "riskLevel": "low",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E1-reference"
  },
  "neurokit2": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "清洗信号、峰值/事件、特征表与 QC",
    "requirements": [
      "Python 3.11+ NeuroKit2",
      "本地运行"
    ],
    "riskLevel": "low",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E2-static-checked"
  },
  "nextflow": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可复现运行、日志、缓存与结果清单",
    "requirements": [
      "Nextflow、Java、容器",
      "Linux/WSL"
    ],
    "riskLevel": "high",
    "riskNote": "需要 WSL/Linux 环境；",
    "evidenceLevel": "E1-reference"
  },
  "nmrglue": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "相位谱、峰候选、积分区间与 QC",
    "requirements": [
      "Python 3.12+ nmrglue/NumPy/SciPy",
      "本地运行"
    ],
    "riskLevel": "low",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E2-static-checked"
  },
  "nwb-conversion": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "NWB 文件、结构校验与数据字典",
    "requirements": [
      "Python 3.11+ PyNWB",
      "本地运行"
    ],
    "riskLevel": "low",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E2-static-checked"
  },
  "omero-integration": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "影像入库、注释、查询与导出",
    "requirements": [
      "Python + OMERO 服务",
      "网络/凭据"
    ],
    "riskLevel": "medium",
    "riskNote": "依赖外部服务；依赖机构服务；",
    "evidenceLevel": "E2-static-checked"
  },
  "onekgpd": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "变异频率、样本分层与坐标明确的查询结果",
    "requirements": [
      "Python 3.11+",
      "1000 Genomes 公共端点",
      "部分离线"
    ],
    "riskLevel": "medium",
    "riskNote": "依赖外部服务；需要大型参考资产；",
    "evidenceLevel": "E2-static-checked"
  },
  "ontology-term-resolution": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "标准本体 ID、映射候选与歧义报告",
    "requirements": [
      "Python 3.11+",
      "本地/本体下载"
    ],
    "riskLevel": "low",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E2-static-checked"
  },
  "open-notebook": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "带引用的笔记、检索结果与研究摘要",
    "requirements": [
      "Python 3.11+",
      "自托管 Open Notebook Docker 后端"
    ],
    "riskLevel": "medium",
    "riskNote": "依赖外部服务；依赖机构服务；",
    "evidenceLevel": "E2-static-checked"
  },
  "opentrons-integration": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可模拟协议、运行参数与安全审查",
    "requirements": [
      "Python 3.10+ Opentrons",
      "物理执行需设备"
    ],
    "riskLevel": "high",
    "riskNote": "需要实体实验设备；",
    "evidenceLevel": "E2-static-checked"
  },
  "pacsomatic": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "样本表、启动参数、运行日志与变异结果",
    "requirements": [
      "Nextflow 24.04+、Java、容器",
      "Linux/WSL"
    ],
    "riskLevel": "high",
    "riskNote": "需要 WSL/Linux 环境；",
    "evidenceLevel": "E2-static-checked"
  },
  "paper-lookup": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "去重文献表、全文线索与来源追踪",
    "requirements": [
      "Python 3.11+",
      "curl/公共 API",
      "可选 API key"
    ],
    "riskLevel": "low",
    "riskNote": "依赖外部服务；",
    "evidenceLevel": "E2-static-checked"
  },
  "pathml": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "特征表、瓦片元数据与模型评估",
    "requirements": [
      "Python 3.10-3.12",
      "PathML 3.0.8",
      "OpenSlide",
      "JDK/Bio-Formats",
      "可选 GPU"
    ],
    "riskLevel": "high",
    "riskNote": "含 GPL/传染性依赖，许可需复核；GPU 可选或可加速；需要本地原生工具链；部分能力需要额外运行依赖；上游含 GPL 依赖。",
    "evidenceLevel": "E2-static-checked"
  },
  "pathogen-variant-surveillance": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "谱系占比、突变频率、趋势与来源报告",
    "requirements": [
      "Python 3.11+",
      "公共 LAPIS API"
    ],
    "riskLevel": "low",
    "riskNote": "依赖外部服务；",
    "evidenceLevel": "E2-static-checked"
  },
  "pathway-enrichment": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "富集表、通路图、FDR 与解释边界",
    "requirements": [
      "Python 3.11+ gseapy/gprofiler",
      "网络可选"
    ],
    "riskLevel": "low",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E2-static-checked"
  },
  "peer-review": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "结构化评审报告、问题清单与证据核查",
    "requirements": [
      "Python 3.11+",
      "本地确定性 CLI"
    ],
    "riskLevel": "low",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E2-static-checked"
  },
  "pkpd-modeling": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "PK/PD 参数、诊断图、剂量建议边界",
    "requirements": [
      "Python 3.11+ NumPy/SciPy",
      "本地运行"
    ],
    "riskLevel": "low",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E2-static-checked"
  },
  "polars": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "清洗/聚合结果、惰性查询与性能报告",
    "requirements": [
      "Python 3.10+ Polars",
      "本地运行"
    ],
    "riskLevel": "low",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E1-reference"
  },
  "polars-bio": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "区间结果、覆盖统计与格式转换",
    "requirements": [
      "Python 3.11+ polars-bio",
      "本地运行"
    ],
    "riskLevel": "low",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E1-reference"
  },
  "primer-design": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "引物对、评分、脱靶检查与坐标记录",
    "requirements": [
      "Python 3.11+ Primer3",
      "可选 BLAST"
    ],
    "riskLevel": "low",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E2-static-checked"
  },
  "protocolsio-integration": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "协议快照、校验结果与导出/操作计划",
    "requirements": [
      "Python 3.11+",
      "官方 REST",
      "需 token"
    ],
    "riskLevel": "low",
    "riskNote": "依赖外部服务；",
    "evidenceLevel": "E2-static-checked"
  },
  "pydeseq2": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "差异表达表、收缩 LFC、诊断图与报告",
    "requirements": [
      "Python 3.11+ PyDESeq2",
      "本地运行"
    ],
    "riskLevel": "low",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E2-static-checked"
  },
  "pydicom": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "结构化元数据、像素转换与脱敏审计",
    "requirements": [
      "Python 3.11+ pydicom",
      "本地运行"
    ],
    "riskLevel": "low",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E2-static-checked"
  },
  "pyhealth": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "患者级预测、校准评估与可复现实验记录",
    "requirements": [
      "Python 3.12/3.13",
      "PyHealth 2.0.2",
      "PyTorch",
      "GPU（可选/按任务）"
    ],
    "riskLevel": "medium",
    "riskNote": "GPU 可选或可加速；使用时请遵守上游项目许可；",
    "evidenceLevel": "E2-static-checked"
  },
  "pylabrobot": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可仿真流程、设备配置与安全门控",
    "requirements": [
      "Python 3.9+ PyLabRobot",
      "物理设备可选"
    ],
    "riskLevel": "high",
    "riskNote": "需要实体实验设备；",
    "evidenceLevel": "E2-static-checked"
  },
  "pymc": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "后验分布、诊断、预测区间与模型比较",
    "requirements": [
      "Python 3.12+ PyMC",
      "本地/GPU 可选"
    ],
    "riskLevel": "medium",
    "riskNote": "GPU 可选或可加速；",
    "evidenceLevel": "E2-static-checked"
  },
  "pymoo": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "Pareto 解集、收敛诊断与敏感性",
    "requirements": [
      "Python 3.10+ pymoo 0.6.2",
      "本地运行"
    ],
    "riskLevel": "low",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E2-static-checked"
  },
  "pysam": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "过滤后的记录、覆盖度、索引与统计",
    "requirements": [
      "Python 3.11+ pysam/HTSlib",
      "本地运行"
    ],
    "riskLevel": "low",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E2-static-checked"
  },
  "pytdc": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "基准拆分、指标、模型结果与数据卡",
    "requirements": [
      "Python 3.11 PyTDC",
      "网络下载数据"
    ],
    "riskLevel": "low",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E2-static-checked"
  },
  "pytorch-lightning": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可复现训练、检查点、日志与评估",
    "requirements": [
      "Python 3.10+ Lightning/PyTorch",
      "GPU 可选"
    ],
    "riskLevel": "medium",
    "riskNote": "GPU 可选或可加速；",
    "evidenceLevel": "E2-static-checked"
  },
  "pyzotero": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "文献条目、集合、BibTeX 与附件操作结果",
    "requirements": [
      "Python 3.10+ pyzotero",
      "本地 Zotero 或 Web API"
    ],
    "riskLevel": "medium",
    "riskNote": "需要用户凭证；依赖外部服务；",
    "evidenceLevel": "E1-reference"
  },
  "qiime2-amplicon": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "ASV 表、分类、多样性与 QIIME 2 归档",
    "requirements": [
      "QIIME 2 环境",
      "Linux/WSL",
      "本地运行"
    ],
    "riskLevel": "high",
    "riskNote": "需要 WSL/Linux 环境；",
    "evidenceLevel": "E2-static-checked"
  },
  "rdkit": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "标准化分子、描述符、指纹与子结构结果",
    "requirements": [
      "Python 3.11+ RDKit",
      "本地运行"
    ],
    "riskLevel": "low",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E2-static-checked"
  },
  "relion": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "精修模型、FSC、后处理图与诊断",
    "requirements": [
      "RELION 5.0.1、MPI/FFTW",
      "Linux/WSL",
      "GPU 可选（加速构建）"
    ],
    "riskLevel": "high",
    "riskNote": "GPU 可选或可加速；需要 WSL/Linux 环境；",
    "evidenceLevel": "E2-static-checked"
  },
  "relsa-severity-assessment": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "RELSA 分数、风险区间与 3R 报告",
    "requirements": [
      "Python 3.12+ NumPy/pandas/statsmodels",
      "本地运行"
    ],
    "riskLevel": "low",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E2-static-checked"
  },
  "scanpy": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "聚类/UMAP、标志基因、差异结果与图",
    "requirements": [
      "Python 3.12+ scanpy",
      "本地运行"
    ],
    "riskLevel": "low",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E2-static-checked"
  },
  "scholar-evaluation": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可解释评价报告、指标依据与局限",
    "requirements": [
      "Python 3.11+",
      "本地 JSON/CSV"
    ],
    "riskLevel": "low",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E2-static-checked"
  },
  "scientific-brainstorming": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "候选方向、假设、评估记录与决策日志",
    "requirements": [
      "无需网络",
      "可选 Python 3.11+ 本地 CLI"
    ],
    "riskLevel": "low",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E2-static-checked"
  },
  "scientific-critical-thinking": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "批判性评估、偏倚清单与不确定性记录",
    "requirements": [
      "无需网络",
      "Agent 指南",
      "可选本地脚本"
    ],
    "riskLevel": "low",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E1-reference"
  },
  "scientific-visualization": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "多面板图、配色/可读性审计与出版导出",
    "requirements": [
      "Python 3.11+ matplotlib/seaborn/plotly"
    ],
    "riskLevel": "low",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E2-static-checked"
  },
  "scientific-writing": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "论文/报告草稿、修订清单与投稿检查",
    "requirements": [
      "Python 3.11+",
      "本地离线 CLI"
    ],
    "riskLevel": "low",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E2-static-checked"
  },
  "scikit-learn": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "模型、交叉验证、校准与可复现报告",
    "requirements": [
      "Python 3.12+ scikit-learn",
      "本地运行"
    ],
    "riskLevel": "low",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E2-static-checked"
  },
  "scvelo": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "速率图、方向性、驱动基因与诊断",
    "requirements": [
      "Python 3.11+ scVelo",
      "本地运行"
    ],
    "riskLevel": "low",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E2-static-checked"
  },
  "statistical-power": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "样本量、功效曲线、MDE 与报告文本",
    "requirements": [
      "Python 3.12+ statsmodels/scipy",
      "本地运行"
    ],
    "riskLevel": "low",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E2-static-checked"
  },
  "statsmodels": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "系数、边际效应、诊断与时序预测",
    "requirements": [
      "Python 3.12+ statsmodels 0.15",
      "本地运行"
    ],
    "riskLevel": "low",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E1-reference"
  },
  "tamarind": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "候选结构、评分与云端任务记录",
    "requirements": [
      "Python 3.10+",
      "requests",
      "Tamarind 账户/API key",
      "网络访问"
    ],
    "riskLevel": "high",
    "riskNote": "需要外部服务账号；需要用户 API 密钥；可能产生外部费用；依赖外部云算力；",
    "evidenceLevel": "E1-reference"
  },
  "tellurium": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "浓度曲线、稳态、单位检查与 COMBINE 归档",
    "requirements": [
      "Python 3.11 Tellurium/libRoadRunner",
      "本地运行"
    ],
    "riskLevel": "medium",
    "riskNote": "部分能力需要额外运行依赖；",
    "evidenceLevel": "E2-static-checked"
  },
  "tiledbvcf": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "索引队列、区域/样本查询与导出",
    "requirements": [
      "Python 3.9-3.12 + 原生 TileDB-VCF",
      "本地/云"
    ],
    "riskLevel": "medium",
    "riskNote": "部分能力需要额外运行依赖；",
    "evidenceLevel": "E1-reference"
  },
  "torch-geometric": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "GNN 模型、评估、解释与训练配置",
    "requirements": [
      "Python 3.10+ PyTorch/PyG",
      "GPU 可选"
    ],
    "riskLevel": "medium",
    "riskNote": "GPU 可选或可加速；",
    "evidenceLevel": "E1-reference"
  },
  "torchdrug": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "模型配置、训练指标与候选评估",
    "requirements": [
      "Python 3.7-3.10",
      "PyTorch 1.8-2.0",
      "torch-scatter/torch-cluster",
      "RDKit",
      "fair-esm",
      "可选 GPU"
    ],
    "riskLevel": "medium",
    "riskNote": "GPU 可选或可加速；依赖较旧的固定技术栈；",
    "evidenceLevel": "E1-reference"
  },
  "transformers": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "推理/微调结果、指标与模型卡",
    "requirements": [
      "Python 3.10+ Transformers/PyTorch",
      "模型下载",
      "GPU（可选/按任务）"
    ],
    "riskLevel": "medium",
    "riskNote": "GPU 可选或可加速；",
    "evidenceLevel": "E1-reference"
  },
  "treatment-plans": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "治疗计划文档包、发布门禁与审计记录",
    "requirements": [
      "Python 3.11+",
      "标准库",
      "本地运行"
    ],
    "riskLevel": "low",
    "riskNote": "存在临床边界，不用于患者诊疗；",
    "evidenceLevel": "E2-static-checked"
  },
  "uncertainty-and-units": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "一致单位、合成/扩展不确定度与报告",
    "requirements": [
      "Python 3.11+ pint/uncertainties",
      "本地运行"
    ],
    "riskLevel": "low",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E2-static-checked"
  },
  "waypoint-bio": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "模型推理、基准结果与可复现配置",
    "requirements": [
      "Python 3.11+ waypoint-bio",
      "CPU/GPU"
    ],
    "riskLevel": "medium",
    "riskNote": "GPU 可选或可加速；",
    "evidenceLevel": "E2-static-checked"
  },
  "zarr-python": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "Zarr 数据集、元数据与可复现读写脚本",
    "requirements": [
      "Python 3.12+ zarr 3.4",
      "本地/对象存储"
    ],
    "riskLevel": "low",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E1-reference"
  },
  "adaptive-trial-simulator": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 后台服务",
      "依赖：matplotlib、numpy、scipy",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E2-static-checked"
  },
  "inclusion-criteria-gen": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "依赖：scripts",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E2-static-checked"
  },
  "randomization-gen": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 后台服务",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E2-static-checked"
  },
  "univariate-multivariable-cox-regression": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E0-unverified"
  },
  "time-dependent-roc": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E2-static-checked"
  },
  "nomogram-construction": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E0-unverified"
  },
  "model-calibration-curve": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E0-unverified"
  },
  "decision-curve-analysis": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E0-unverified"
  },
  "external-model-validation": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E2-static-checked"
  },
  "clinical-data-cleaner": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "依赖：numpy、pandas、scipy、scripts",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "存在临床边界，不用于患者诊疗。",
    "evidenceLevel": "E2-static-checked"
  },
  "table-1-generator": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 后台服务",
      "依赖：numpy、pandas、scipy",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E2-static-checked"
  },
  "clinical-trial-protocol-skill": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "依赖：scipy",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "存在临床边界，不用于患者诊疗。",
    "evidenceLevel": "E2-static-checked"
  },
  "meta-protocol-writer": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E2-static-checked"
  },
  "meta-sensitivity-plot": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "依赖：matplotlib、numpy、pandas、scipy",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E2-static-checked"
  },
  "meta-funnel-plot": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "依赖：matplotlib、numpy、pandas、scipy",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E2-static-checked"
  },
  "meta-baujat-plot": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "依赖：matplotlib、numpy、pandas、scipy",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E2-static-checked"
  },
  "systematic-review-screener": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 后台服务",
      "依赖：yaml",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E2-static-checked"
  },
  "biomedical-search-strategy-builder": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "依赖：dataclasses、requests",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E2-static-checked"
  },
  "retraction-watcher": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 后台服务",
      "依赖：PyPDF2",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E2-static-checked"
  },
  "decision-tree-analysis": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E2-static-checked"
  },
  "mendelian-randomisation": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 后台服务",
      "依赖：__future__、matplotlib、numpy、scipy",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E2-static-checked"
  },
  "bio-causal-genomics-mediation-analysis": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "参考工作流",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E1-reference"
  },
  "bio-causal-genomics-pleiotropy-detection": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "参考工作流",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E1-reference"
  },
  "knn-imputation": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 后台服务",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E2-static-checked"
  },
  "dicom-anonymizer": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "依赖：dataclasses、pydicom、__future__、main",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E1-dependency-blocked"
  },
  "cibersort-immune-infiltration-analysis": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E2-static-checked"
  },
  "estimate-immune-score-analysis": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E2-static-checked"
  },
  "tumor-immune-infiltration-diagnostic-ml-research-planner": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "参考工作流",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "存在临床边界，不用于患者诊疗。",
    "evidenceLevel": "E1-reference"
  },
  "single-cell-research-planner": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "参考工作流",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E1-reference"
  },
  "spatial-transcriptomics-mapper": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 后台服务",
      "依赖：h5py、matplotlib、numpy、pandas、pil、pyarrow",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E1-dependency-blocked"
  },
  "pseudotime-trajectory-viz": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 后台服务",
      "依赖：scanpy>=1.9.0、anndata>=0.8.0、matplotlib>=3.5.0、seaborn>=0.12.0、numpy>=1.21.0、pandas>=1.3.0",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E2-static-checked"
  },
  "batch-effect-correction": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E2-static-checked"
  },
  "consensus-clustering-analysis": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E2-static-checked"
  },
  "umap-tsne-analysis": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 后台服务",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E2-static-checked"
  },
  "gene-protein-expression-matrix-normalization": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E2-static-checked"
  },
  "wgcna-analysis": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E2-static-checked"
  },
  "gsea": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E2-static-checked"
  },
  "gokegg": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E2-static-checked"
  },
  "immune-pathway-analysis": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E2-static-checked"
  },
  "variant-annotation": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 后台服务",
      "依赖：dataclasses、scripts",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E2-static-checked"
  },
  "metagenomic-krona-chart": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 后台服务",
      "依赖：pandas、plotly",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E2-static-checked"
  },
  "microbiome-diversity-reporter": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 后台服务",
      "依赖：matplotlib、numpy、pandas、plotly、scipy、seaborn",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E1-dependency-blocked"
  },
  "sequence-alignment": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 后台服务",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E2-static-checked"
  },
  "circos-plot-generator": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 后台服务",
      "依赖：yaml、pandas、scripts",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E2-static-checked"
  },
  "phylogenetic-tree-styler": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 后台服务",
      "依赖：ete3、matplotlib、numpy、pandas",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E1-dependency-blocked"
  },
  "clinical-study-info-extractor": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "存在临床边界，不用于患者诊疗。",
    "evidenceLevel": "E2-static-checked"
  },
  "unstructured-medical-text-miner": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 后台服务",
      "依赖：negspacy、numpy、pandas、pyarrow、pyyaml、scispacy",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E1-dependency-blocked"
  },
  "drug-target-evidence-landscape": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "参考工作流",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E1-reference"
  },
  "bulk-omics-integrative-planner": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "参考工作流",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E1-reference"
  },
  "statistical-analysis-advisor": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 后台服务",
      "依赖：dataclasses、enum、matplotlib、numpy、scipy、scripts",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E2-static-checked"
  },
  "multi-omics-clinical-integration-planner": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "参考工作流",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "存在临床边界，不用于患者诊疗。",
    "evidenceLevel": "E1-reference"
  },
  "clinical-cohort-protocol-designer": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "参考工作流",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "存在临床边界，不用于患者诊疗。",
    "evidenceLevel": "E1-reference"
  },
  "pyopenms": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 后台服务",
      "依赖：_common、detect_features_metabo、matplotlib、numpy、pandas",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E1-dependency-blocked"
  },
  "matchms": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 后台服务",
      "依赖：__future__、importlib、matchms、numpy",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E1-dependency-blocked"
  },
  "flowio": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 后台服务",
      "依赖：__future__、flowio、numpy、pandas",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E1-dependency-blocked"
  },
  "scikit-survival": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 后台服务",
      "依赖：__future__、_common、evaluate_survival_metrics、importlib、numpy",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E1-dependency-blocked"
  },
  "scikit-bio": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "依赖：matplotlib、numpy、pandas、scipy、seaborn",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E1-reference"
  },
  "gget": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 后台服务",
      "依赖：gget、pandas",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E1-dependency-blocked"
  },
  "neuropixels-analysis": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "依赖：_common、a、anthropic、bombcell、compute_metrics",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E1-dependency-blocked"
  },
  "esm": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地 GPU 运行",
      "依赖：esm、esm_embeddings、numpy、sklearn、torch",
      "本地离线运行"
    ],
    "riskLevel": "high",
    "riskNote": "部分能力需要额外运行依赖。",
    "evidenceLevel": "E1-dependency-blocked"
  },
  "shap": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "依赖：__future__、importlib、matplotlib、numpy、pandas",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E2-static-checked"
  },
  "exploratory-data-analysis": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "依赖：Bio、PIL、__future__、_capabilities、_common",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E1-dependency-blocked"
  },
  "seaborn": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 后台服务",
      "依赖：ipywidgets、matplotlib、numpy、pandas、scipy",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E1-reference"
  },
  "lamindb": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 后台服务",
      "依赖：bionty、django、duckdb、lamindb、pandas",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E1-reference"
  },
  "matplotlib": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 后台服务",
      "依赖：cycler、matplotlib、mpl_toolkits、numpy、pandas",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E1-dependency-blocked"
  },
  "ssgsea-immune-infiltration-analysis": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E2-static-checked"
  },
  "bio-atac-seq-footprinting": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地 GPU 运行",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "high",
    "riskNote": "部分能力需要额外运行依赖。",
    "evidenceLevel": "E0-unverified"
  },
  "bio-atac-seq-motif-deviation": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "依赖：decoupler",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E1-dependency-blocked"
  },
  "bio-atac-seq-single-cell-atac": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地 GPU 运行",
      "依赖：scvi、snapatac2",
      "本地离线运行"
    ],
    "riskLevel": "high",
    "riskNote": "部分能力需要额外运行依赖。",
    "evidenceLevel": "E1-dependency-blocked"
  },
  "bio-chip-seq-cut-and-run-tag": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E0-unverified"
  },
  "bio-chip-seq-super-enhancers": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "依赖：matplotlib、pandas",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E0-unverified"
  },
  "bio-chip-seq-chromatin-state-segmentation": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E0-unverified"
  },
  "bio-methylation-analysis-cell-type-deconvolution": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E2-static-checked"
  },
  "bio-methylation-analysis-dmr-detection": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E2-static-checked"
  },
  "bio-methylation-analysis-epigenetic-clocks": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E2-static-checked"
  },
  "bio-hi-c-analysis-compartment-analysis": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "依赖：bioframe、cooler、cooltools、matplotlib、numpy",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E1-dependency-blocked"
  },
  "bio-hi-c-analysis-loop-calling": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地 GPU 运行",
      "依赖：bioframe、cooler、cooltools、numpy",
      "本地离线运行"
    ],
    "riskLevel": "high",
    "riskNote": "部分能力需要额外运行依赖。",
    "evidenceLevel": "E1-dependency-blocked"
  },
  "bio-hi-c-analysis-tad-detection": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "依赖：cooler、cooltools",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E1-dependency-blocked"
  },
  "bio-crispr-screens-base-editing-analysis": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "依赖：Bio、pandas",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E0-unverified"
  },
  "bio-crispr-screens-combinatorial-screens": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "依赖：numpy、pandas、scipy",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E2-static-checked"
  },
  "bio-crispr-screens-perturb-seq-analysis": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "依赖：anndata、muon、numpy、pandas、pertpy",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E1-dependency-blocked"
  },
  "bio-crispr-screens-prime-editing-screens": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "依赖：Bio、pandas",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E1-dependency-blocked"
  },
  "bio-alternative-splicing-differential-splicing": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "依赖：numpy、pandas、statsmodels",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E0-unverified"
  },
  "bio-alternative-splicing-isoform-switching": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E2-static-checked"
  },
  "bio-alternative-splicing-outlier-splicing-detection": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E2-static-checked"
  },
  "bio-ribo-seq-orf-detection": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "依赖：pandas",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E0-unverified"
  },
  "bio-ribo-seq-ribosome-stalling": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "依赖：Bio、numpy、plastid、twobitreader",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E1-dependency-blocked"
  },
  "bio-ribo-seq-translation-efficiency": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "依赖：numpy、pandas、scipy、statsmodels",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E2-static-checked"
  },
  "bio-small-rna-seq-target-prediction": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "依赖：Bio、pandas",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E1-dependency-blocked"
  },
  "bio-small-rna-seq-trf-pirna-profiling": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "依赖：numpy",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E2-static-checked"
  },
  "bio-rna-structure-secondary-structure-prediction": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "依赖：RNA、matplotlib、numpy",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E0-unverified"
  },
  "bio-rna-structure-structure-probing": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "依赖：RNA、matplotlib、numpy、pandas",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E0-unverified"
  },
  "bio-genome-engineering-hdr-template-design": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "依赖：Bio、primer3",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E1-dependency-blocked"
  },
  "bio-genome-engineering-off-target-prediction": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地 GPU 运行",
      "依赖：pandas",
      "本地离线运行"
    ],
    "riskLevel": "high",
    "riskNote": "部分能力需要额外运行依赖。",
    "evidenceLevel": "E2-static-checked"
  },
  "bio-genome-engineering-prime-editing-design": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "依赖：Bio",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E1-dependency-blocked"
  },
  "bio-liquid-biopsy-ctdna-mutation-detection": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "依赖：pandas、pysam",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E1-dependency-blocked"
  },
  "bio-liquid-biopsy-fragment-analysis": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "依赖：finaletoolkit、matplotlib、numpy、pandas、pysam",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E1-dependency-blocked"
  },
  "bio-liquid-biopsy-longitudinal-monitoring": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "依赖：matplotlib、numpy、pandas、scipy",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E2-static-checked"
  },
  "bio-imaging-mass-cytometry-cell-segmentation": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地 GPU 运行",
      "依赖：deepcell、numpy、skimage、tifffile",
      "本地离线运行"
    ],
    "riskLevel": "high",
    "riskNote": "部分能力需要额外运行依赖。",
    "evidenceLevel": "E1-dependency-blocked"
  },
  "bio-imaging-mass-cytometry-phenotyping": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "依赖：anndata、astir、numpy、scanpy、squidpy",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E1-dependency-blocked"
  },
  "bio-imaging-mass-cytometry-spatial-analysis": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "依赖：anndata、numpy、pandas、sklearn、squidpy",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E1-dependency-blocked"
  },
  "bio-immunoinformatics-epitope-prediction": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "依赖：pandas",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E2-static-checked"
  },
  "bio-immunoinformatics-immunogenicity-scoring": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "依赖：pandas",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E2-static-checked"
  },
  "bio-immunoinformatics-neoantigen-prediction": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "依赖：pandas",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E2-static-checked"
  },
  "bio-spatial-transcriptomics-high-resolution-binning": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地 GPU 运行",
      "依赖：bin2cell、numpy、pandas、scanpy",
      "本地离线运行"
    ],
    "riskLevel": "high",
    "riskNote": "部分能力需要额外运行依赖。",
    "evidenceLevel": "E1-dependency-blocked"
  },
  "bio-spatial-transcriptomics-spatial-communication": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "依赖：commot、numpy、pandas、squidpy、statsmodels",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E1-dependency-blocked"
  },
  "bio-spatial-transcriptomics-spatial-deconvolution": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地 GPU 运行",
      "依赖：anndata、cell2location、numpy、pandas、scanpy",
      "本地离线运行"
    ],
    "riskLevel": "high",
    "riskNote": "部分能力需要额外运行依赖。",
    "evidenceLevel": "E1-dependency-blocked"
  },
  "bio-spatial-transcriptomics-spatial-domains": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "依赖：STAGATE、numpy、scanpy、sklearn、squidpy",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E1-dependency-blocked"
  },
  "bio-tcr-bcr-analysis-immcantation-analysis": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E2-static-checked"
  },
  "bio-tcr-bcr-analysis-scirpy-analysis": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "依赖：matplotlib、mudata、scanpy、scirpy",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E1-dependency-blocked"
  },
  "bio-tcr-bcr-analysis-specificity-annotation": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "依赖：numpy、olga、pandas、tcrdist",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E1-dependency-blocked"
  },
  "bio-metagenomics-amr-detection": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "依赖：pandas",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E0-unverified"
  },
  "bio-metagenomics-strain-tracking": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "依赖：pandas",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E0-unverified"
  },
  "bio-metagenomics-functional-profiling": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "依赖：pandas",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E0-unverified"
  },
  "bio-microbiome-differential-abundance": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E2-static-checked"
  },
  "bio-microbiome-functional-prediction": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "依赖：pandas",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E0-unverified"
  },
  "bio-proteomics-dia-analysis": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "依赖：pandas",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E0-unverified"
  },
  "bio-proteomics-ptm-analysis": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "依赖：numpy、pandas、scipy",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E2-static-checked"
  },
  "bio-proteomics-protein-inference": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "依赖：pandas、pyopenms",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E1-dependency-blocked"
  },
  "bio-proteomics-proteomics-qc": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "依赖：numpy、pandas、scipy、sklearn",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E2-static-checked"
  },
  "bio-metabolomics-targeted-analysis": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E2-static-checked"
  },
  "bio-metabolomics-lipidomics": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "依赖：pygoslin",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E1-dependency-blocked"
  },
  "bio-metabolomics-metabolite-annotation": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "依赖：matchms、numpy",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E1-dependency-blocked"
  },
  "bio-genome-assembly-hifi-assembly": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E0-unverified"
  },
  "bio-genome-assembly-metagenome-assembly": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E0-unverified"
  },
  "bio-genome-assembly-scaffolding": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E0-unverified"
  },
  "bio-genome-annotation-eukaryotic-gene-prediction": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "依赖：gffutils",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E0-unverified"
  },
  "bio-genome-annotation-annotation-transfer": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "依赖：Bio、gffutils、pandas",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E0-unverified"
  },
  "bio-genome-annotation-ncrna-annotation": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "依赖：pandas",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E0-unverified"
  },
  "bio-long-read-sequencing-clair3-variants": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E0-unverified"
  },
  "bio-long-read-sequencing-nanopore-methylation": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E0-unverified"
  },
  "bio-long-read-sequencing-structural-variants": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E0-unverified"
  },
  "bio-structural-biology-interface-analysis": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "依赖：Bio",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E1-dependency-blocked"
  },
  "bio-structural-biology-binding-site-detection": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E2-static-checked"
  },
  "bio-structural-biology-structure-validation": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "依赖：Bio、numpy",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E1-dependency-blocked"
  },
  "bio-comparative-genomics-positive-selection": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "依赖：ete4、scipy",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E1-dependency-blocked"
  },
  "bio-comparative-genomics-pangenome-analysis": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "依赖：numpy、pandas",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E0-unverified"
  },
  "bio-comparative-genomics-synteny-analysis": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "依赖：numpy、pandas、scipy",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E2-static-checked"
  },
  "bio-population-genetics-selection-statistics": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "依赖：allel、numpy",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E1-dependency-blocked"
  },
  "bio-population-genetics-rare-variant-association": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E0-unverified"
  },
  "bio-causal-genomics-colocalization-analysis": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E2-static-checked"
  },
  "bio-causal-genomics-fine-mapping": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E0-unverified"
  },
  "bio-causal-genomics-proteome-mr-drug-target": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E2-static-checked"
  },
  "bio-phylogenetics-divergence-dating": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "依赖：Bio",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E1-dependency-blocked"
  },
  "bio-phylogenetics-modern-tree-inference": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E0-unverified"
  },
  "bio-gene-regulatory-networks-differential-networks": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "依赖：matplotlib、networkx、numpy、pandas、scipy",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E2-static-checked"
  },
  "bio-gene-regulatory-networks-perturbation-simulation": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "依赖：celloracle、dynamo、matplotlib、numpy、pandas",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E1-dependency-blocked"
  },
  "bio-multi-omics-integration-mofa-integration": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E2-static-checked"
  },
  "bio-multi-omics-integration-similarity-network": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E2-static-checked"
  },
  "bio-systems-biology-context-specific-models": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "依赖：cobra、corda、numpy",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E1-dependency-blocked"
  },
  "bio-systems-biology-strain-design": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "依赖：cobra、numpy、straindesign",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E1-dependency-blocked"
  },
  "bio-temporal-genomics-circadian-rhythms": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "依赖：CosinorPy、matplotlib、numpy、pandas、statsmodels",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E1-dependency-blocked"
  },
  "bio-temporal-genomics-differential-rhythmicity": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E2-static-checked"
  },
  "bio-clinical-biostatistics-adaptive-designs": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "存在临床边界，不用于患者诊疗。",
    "evidenceLevel": "E2-static-checked"
  },
  "bio-clinical-biostatistics-missing-data-sensitivity": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "依赖：numpy、pandas、sklearn、statsmodels",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "存在临床边界，不用于患者诊疗。",
    "evidenceLevel": "E2-static-checked"
  },
  "bio-clinical-biostatistics-subgroup-analysis": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "依赖：econml、matplotlib、numpy、pandas、statsmodels",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "存在临床边界，不用于患者诊疗。",
    "evidenceLevel": "E1-dependency-blocked"
  },
  "bio-clinical-biostatistics-multiplicity-graphical": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "依赖：statsmodels",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "存在临床边界，不用于患者诊疗。",
    "evidenceLevel": "E2-static-checked"
  },
  "bio-single-cell-cnv-inference": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E2-static-checked"
  },
  "bio-single-cell-doublet-detection": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地 GPU 运行",
      "依赖：matplotlib、scanpy",
      "本地离线运行"
    ],
    "riskLevel": "high",
    "riskNote": "部分能力需要额外运行依赖。",
    "evidenceLevel": "E2-static-checked"
  },
  "bio-single-cell-cell-communication": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "依赖：cellphonedb、liana、matplotlib、pandas、scanpy",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E1-dependency-blocked"
  },
  "bio-chemoinformatics-protac-degraders": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "依赖：rdkit",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E1-dependency-blocked"
  },
  "bio-chemoinformatics-free-energy-calculations": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地 GPU 运行",
      "依赖：alchemlyb、openfe",
      "本地离线运行"
    ],
    "riskLevel": "high",
    "riskNote": "部分能力需要额外运行依赖。",
    "evidenceLevel": "E1-dependency-blocked"
  },
  "bio-workflows-somatic-variant-pipeline": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E0-unverified"
  },
  "bio-workflows-multiome-pipeline": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E2-static-checked"
  },
  "bio-workflows-liquid-biopsy-pipeline": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "依赖：finaletoolkit、numpy、pandas、pysam、the",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E1-dependency-blocked"
  },
  "bio-workflows-tcr-pipeline": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "依赖：mudata、scirpy",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E0-unverified"
  },
  "bio-clinical-bayesian-trials": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "存在临床边界，不用于患者诊疗。",
    "evidenceLevel": "E2-static-checked"
  },
  "bio-clinical-categorical-tests": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "依赖：numpy、pandas、pingouin、scipy、statsmodels",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "存在临床边界，不用于患者诊疗。",
    "evidenceLevel": "E1-dependency-blocked"
  },
  "bio-clinical-cdisc-data-handling": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "依赖：numpy、pandas、pyreadstat",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "存在临床边界，不用于患者诊疗。",
    "evidenceLevel": "E2-static-checked"
  },
  "bio-clinical-effect-measures": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "依赖：matplotlib、numpy、pandas、statsmodels",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "存在临床边界，不用于患者诊疗。",
    "evidenceLevel": "E2-static-checked"
  },
  "bio-clinical-logistic-regression": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "依赖：firthmodels、numpy、pandas、scipy、sklearn",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "存在临床边界，不用于患者诊疗。",
    "evidenceLevel": "E1-dependency-blocked"
  },
  "bio-clinical-power-sample-size": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "依赖：numpy、scipy、statsmodels",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "存在临床边界，不用于患者诊疗。",
    "evidenceLevel": "E4-executed"
  },
  "bio-clinical-survival-analysis": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "依赖：lifelines、numpy、pandas",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "存在临床边界，不用于患者诊疗。",
    "evidenceLevel": "E4-executed"
  },
  "bio-experimental-batch-design": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E2-static-checked"
  },
  "bio-experimental-multiple-testing": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "依赖：statsmodels",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E2-static-checked"
  },
  "bio-ml-biomarker-discovery": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "依赖：boruta、numpy、pandas、sklearn",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E1-dependency-blocked"
  },
  "bio-ml-model-validation": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "依赖：numpy、sklearn",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E2-static-checked"
  },
  "bio-ml-omics-classifiers": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "依赖：imblearn、numpy、pandas、scipy、sklearn",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E1-dependency-blocked"
  },
  "bio-ml-prediction-explanation": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "依赖：lime、numpy、shap、sklearn",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E1-dependency-blocked"
  },
  "bio-ml-predictive-survival": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "依赖：lifelines、numpy、sklearn、sksurv",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E1-dependency-blocked"
  },
  "bio-workflow-clinical-trial": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "依赖：matplotlib、numpy、pandas、pyreadstat、scipy",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "存在临床边界，不用于患者诊疗。",
    "evidenceLevel": "E1-dependency-blocked"
  },
  "bio-workflow-gwas": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E0-unverified"
  },
  "bio-acmg-variant-classification": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 后台服务",
      "依赖：pandas、requests",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E2-static-checked"
  },
  "bio-clinical-hla-typing": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "存在临床边界，不用于患者诊疗。",
    "evidenceLevel": "E0-unverified"
  },
  "bio-clinical-msi-detection": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "依赖：pandas",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "存在临床边界，不用于患者诊疗。",
    "evidenceLevel": "E0-unverified"
  },
  "bio-clinical-pharmacogenomics": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "依赖：pandas、requests",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "存在临床边界，不用于患者诊疗。",
    "evidenceLevel": "E2-static-checked"
  },
  "bio-clinical-polygenic-risk": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "依赖：numpy、scipy、statsmodels",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "存在临床边界，不用于患者诊疗。",
    "evidenceLevel": "E0-unverified"
  },
  "bio-clinical-somatic-signatures": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "依赖：SigProfilerAssignment、SigProfilerExtractor、SigProfilerMatrixGenerator、pandas",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "存在临床边界，不用于患者诊疗。",
    "evidenceLevel": "E1-dependency-blocked"
  },
  "bio-clinical-tumor-mutational-burden": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "依赖：cyvcf2",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "存在临床边界，不用于患者诊疗。",
    "evidenceLevel": "E1-dependency-blocked"
  },
  "bio-clinical-variant-prioritization": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "依赖：cyvcf2、myvariant、pandas",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "存在临床边界，不用于患者诊疗。",
    "evidenceLevel": "E1-dependency-blocked"
  },
  "bio-epi-amr-surveillance": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "依赖：pandas",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E2-static-checked"
  },
  "bio-epi-pathogen-typing": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "依赖：numpy、pandas、scipy",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E2-static-checked"
  },
  "bio-epi-phylodynamics": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "依赖：numpy、pandas",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E2-static-checked"
  },
  "bio-epi-transmission-inference": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "依赖：numpy、pandas、scipy",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E2-static-checked"
  },
  "bio-variant-clinical-interpretation": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "依赖：cyvcf2",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "存在临床边界，不用于患者诊疗。",
    "evidenceLevel": "E1-dependency-blocked"
  },
  "bio-variant-filtering-best-practices": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地 GPU 运行",
      "依赖：cyvcf2",
      "本地离线运行"
    ],
    "riskLevel": "high",
    "riskNote": "部分能力需要额外运行依赖。",
    "evidenceLevel": "E0-unverified"
  },
  "bio-variant-gatk-calling": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E0-unverified"
  },
  "bio-variant-deepvariant": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地 GPU 运行",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "high",
    "riskNote": "部分能力需要额外运行依赖。",
    "evidenceLevel": "E0-unverified"
  },
  "bio-variant-joint-calling": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E0-unverified"
  },
  "bio-variant-structural-calling": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E0-unverified"
  },
  "bio-variant-normalization": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "依赖：cyvcf2",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E0-unverified"
  },
  "bio-variant-vcf-statistics": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "依赖：cyvcf2",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E1-dependency-blocked"
  },
  "bio-variant-consensus-sequences": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "依赖：Bio、cyvcf2",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E0-unverified"
  },
  "bio-cnv-cnvkit": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E0-unverified"
  },
  "bio-cnv-allele-specific": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E2-static-checked"
  },
  "bio-cnv-focal-ecdna": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E0-unverified"
  },
  "bio-cnv-hrd-scoring": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E2-static-checked"
  },
  "bio-cnv-germline-interpretation": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "依赖：pandas",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E2-static-checked"
  },
  "bio-cnv-subclonal": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E2-static-checked"
  },
  "bio-cnv-recurrent-drivers": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E0-unverified"
  },
  "bio-assembly-short-read": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E0-unverified"
  },
  "bio-assembly-long-read": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E0-unverified"
  },
  "bio-assembly-polishing": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E0-unverified"
  },
  "bio-annotation-repeat": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "依赖：Bio、matplotlib、pandas",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E0-unverified"
  },
  "bio-annotation-functional": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "依赖：pandas",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E0-unverified"
  },
  "bio-imputation-genotype": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E0-unverified"
  },
  "bio-imputation-qc": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "依赖：cyvcf2、numpy、pandas",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E1-dependency-blocked"
  },
  "bio-phasing-haplotype": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E0-unverified"
  },
  "bio-expression-count-qc": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "依赖：matplotlib、numpy、pandas、seaborn、sklearn",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E2-static-checked"
  },
  "bio-expression-tximport": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E2-static-checked"
  },
  "bio-expression-featurecounts": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "依赖：pandas",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E0-unverified"
  },
  "bio-single-cell-differential-abundance": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "依赖：pandas、scanpy、sccoda",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E1-dependency-blocked"
  },
  "bio-single-cell-hashing": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "依赖：pandas、pegasus、scanpy",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E1-dependency-blocked"
  },
  "bio-single-cell-lineage-tracing": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "依赖：cassiopeia、cospar、numpy、pandas、scanpy",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E1-dependency-blocked"
  },
  "bio-single-cell-multimodal": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地 GPU 运行",
      "依赖：anndata、mudata、muon、numpy、scanpy",
      "本地离线运行"
    ],
    "riskLevel": "high",
    "riskNote": "部分能力需要额外运行依赖。",
    "evidenceLevel": "E1-dependency-blocked"
  },
  "bio-single-cell-reference-annotation": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "依赖：celltypist、matplotlib、numpy、scanpy",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E1-dependency-blocked"
  },
  "bio-spatial-neighborhoods": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "依赖：numpy、scanpy、squidpy",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E1-dependency-blocked"
  },
  "bio-spatial-image-analysis": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地 GPU 运行",
      "依赖：cellpose、numpy、pandas、skimage、squidpy",
      "本地离线运行"
    ],
    "riskLevel": "high",
    "riskNote": "部分能力需要额外运行依赖。",
    "evidenceLevel": "E1-dependency-blocked"
  },
  "bio-spatial-statistics": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "依赖：esda、libpysal、scanpy、squidpy",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E1-dependency-blocked"
  },
  "bio-spatial-proteomics": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "依赖：numpy、pandas、scanpy、scimap、squidpy",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E1-dependency-blocked"
  },
  "bio-spatial-multiomics": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "依赖：anndata、mudata、muon、numpy、paste",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E1-dependency-blocked"
  },
  "bio-multiomics-harmonization": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E2-static-checked"
  },
  "bio-multiomics-mixomics": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E2-static-checked"
  },
  "bio-proteomics-differential-abundance": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "依赖：numpy、pandas、scipy、statsmodels",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E2-static-checked"
  },
  "bio-proteomics-spectral-libraries": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地 GPU 运行",
      "依赖：koinapy、numpy、pandas、scipy",
      "本地离线运行"
    ],
    "riskLevel": "high",
    "riskNote": "部分能力需要额外运行依赖。",
    "evidenceLevel": "E1-dependency-blocked"
  },
  "bio-metabolomics-normalization-qc": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E2-static-checked"
  },
  "bio-metabolomics-pathway": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E2-static-checked"
  },
  "bio-metabolomics-statistical": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "依赖：matplotlib、numpy、pandas、scipy、statsmodels",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E2-static-checked"
  },
  "bio-metabolomics-xcms": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E2-static-checked"
  },
  "bio-metagenomics-contamination-controls": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "依赖：numpy、pandas",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E0-unverified"
  },
  "bio-metagenomics-kraken": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E0-unverified"
  },
  "bio-metagenomics-metaphlan": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E0-unverified"
  },
  "bio-microbiome-amplicon-processing": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E0-unverified"
  },
  "bio-flow-compensation": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E2-static-checked"
  },
  "bio-flow-gating": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E2-static-checked"
  },
  "bio-flow-differential": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E2-static-checked"
  },
  "bio-flow-qc": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E2-static-checked"
  },
  "bio-immuno-mhc-binding": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "依赖：abundant、mhcflurry、pandas",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E1-dependency-blocked"
  },
  "bio-immuno-mhc-class-ii": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "依赖：pandas",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E0-unverified"
  },
  "bio-systems-flux-balance": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "依赖：cobra",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E1-dependency-blocked"
  },
  "bio-structural-preparation": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "依赖：openmm、pdbfixer",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E1-dependency-blocked"
  },
  "bio-structural-geometry": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "依赖：Bio、numpy",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E1-dependency-blocked"
  },
  "bio-structural-alignment": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地 GPU 运行",
      "依赖：Bio",
      "本地离线运行"
    ],
    "riskLevel": "high",
    "riskNote": "部分能力需要额外运行依赖。",
    "evidenceLevel": "E1-dependency-blocked"
  },
  "bio-structural-modification": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "依赖：Bio、numpy",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E1-dependency-blocked"
  },
  "bio-chemo-admet": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "依赖：pandas、rdkit",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E1-dependency-blocked"
  },
  "bio-chemo-covalent-design": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "依赖：rdkit",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E1-dependency-blocked"
  },
  "bio-chemo-pharmacophore": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "依赖：plip、rdkit",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E1-dependency-blocked"
  },
  "bio-chemo-pose-validation": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "依赖：numpy、pandas、posebusters、rdkit",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E1-dependency-blocked"
  },
  "bio-chemo-retrosynthesis": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地 GPU 运行",
      "依赖：aizynthfinder、pandas、rdkit",
      "本地离线运行"
    ],
    "riskLevel": "high",
    "riskNote": "部分能力需要额外运行依赖。",
    "evidenceLevel": "E1-dependency-blocked"
  },
  "bio-chemo-scaffold-analysis": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "依赖：pandas、rdkit",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E1-dependency-blocked"
  },
  "bio-chemo-virtual-screening": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地 GPU 运行",
      "依赖：meeko、pandas、rdkit、vina",
      "本地离线运行"
    ],
    "riskLevel": "high",
    "riskNote": "部分能力需要额外运行依赖。",
    "evidenceLevel": "E1-dependency-blocked"
  },
  "bio-chemo-standardization": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "依赖：chembl_structure_pipeline、pandas、rdkit",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E1-dependency-blocked"
  },
  "bio-imc-preprocessing": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "依赖：numpy、readimc、scipy、tifffile",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E1-dependency-blocked"
  },
  "bio-imc-differential": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "依赖：numpy、pandas、sccoda、scipy、statsmodels",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E1-dependency-blocked"
  },
  "bio-imc-quality-metrics": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "依赖：numpy、pandas、scanpy、sklearn",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E2-static-checked"
  },
  "bio-imc-neighborhood-analysis": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "依赖：napari、numpy",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E1-dependency-blocked"
  },
  "bio-clinical-biostatistics-trial-reporting": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "依赖：numpy、pandas、sklearn、statsmodels、tableone",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "存在临床边界，不用于患者诊疗。",
    "evidenceLevel": "E1-dependency-blocked"
  },
  "bio-causal-genomics-effector-gene-prioritization": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "依赖：pandas、requests",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E0-unverified"
  },
  "bio-causal-genomics-genetic-correlation": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E0-unverified"
  },
  "bio-causal-genomics-genomic-sem": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E0-unverified"
  },
  "bio-causal-genomics-heritability-partitioning": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E0-unverified"
  },
  "bio-causal-genomics-transcriptome-wide-association": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E0-unverified"
  },
  "bio-experimental-design-randomization-blocking": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E2-static-checked"
  },
  "bio-population-genetics-linkage-disequilibrium": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "依赖：allel、scipy",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E0-unverified"
  },
  "bio-population-genetics-population-structure": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "依赖：allel、numpy",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E0-unverified"
  },
  "bio-population-genetics-scikit-allel-analysis": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "依赖：allel、numpy",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E1-dependency-blocked"
  },
  "bio-phylo-bayesian-inference": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "依赖：numpy、pandas",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E2-static-checked"
  },
  "bio-phylo-species-trees": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E0-unverified"
  },
  "bio-variant-annotation": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "依赖：cyvcf2",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E0-unverified"
  },
  "bio-copy-number-copy-ratio-segmentation": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "依赖：numpy、pandas、statsmodels",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E2-static-checked"
  },
  "bio-copy-number-gatk-cnv": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E0-unverified"
  },
  "bio-copy-number-cnv-annotation": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "依赖：pandas、pybedtools",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E1-dependency-blocked"
  },
  "bio-comparative-genomics-hgt-detection": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "依赖：numpy、pandas",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E2-static-checked"
  },
  "bio-crispr-screens-library-design": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "依赖：Bio、numpy、pandas",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E1-dependency-blocked"
  },
  "bio-comparative-genomics-gene-family-evolution": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "依赖：pandas、statsmodels",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E0-unverified"
  },
  "bio-long-read-sequencing-long-read-qc": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E0-unverified"
  },
  "bio-methylation-calling": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E0-unverified"
  },
  "bio-genome-assembly-assembly-qc": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "依赖：pandas",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E0-unverified"
  },
  "bio-genome-assembly-contamination-detection": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "依赖：pandas",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E0-unverified"
  },
  "bio-genome-assembly-genome-profiling": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E0-unverified"
  },
  "bio-genome-annotation-annotation-qc": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "依赖：gffutils、matplotlib",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E0-unverified"
  },
  "bio-genome-annotation-prokaryotic-annotation": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "依赖：Bio、gffutils、pandas",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E0-unverified"
  },
  "bio-long-read-sequencing-haplotype-phasing": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E0-unverified"
  },
  "bio-long-read-sequencing-isoseq-analysis": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E0-unverified"
  },
  "bio-comparative-genomics-whole-genome-alignment": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E0-unverified"
  },
  "bio-comparative-genomics-ortholog-inference": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地 GPU 运行",
      "依赖：pandas",
      "本地离线运行"
    ],
    "riskLevel": "high",
    "riskNote": "部分能力需要额外运行依赖。",
    "evidenceLevel": "E2-static-checked"
  },
  "bio-comparative-genomics-introgression-detection": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "依赖：pandas",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E0-unverified"
  },
  "bio-comparative-genomics-genome-distance-and-species-delineation": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "依赖：numpy、pandas、scipy",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E0-unverified"
  },
  "bio-analytical-validation": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "依赖：numpy、scipy、statsmodels",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E2-static-checked"
  },
  "bio-cfdna-preprocessing": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "依赖：numpy、pysam",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E1-dependency-blocked"
  },
  "bio-methylation-based-detection": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "依赖：numpy、pandas、scipy、statsmodels",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E2-static-checked"
  },
  "bio-tumor-fraction-estimation": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E2-static-checked"
  },
  "bio-methylation-array-preprocessing": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E2-static-checked"
  },
  "bio-methylation-differential-cpg": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "依赖：numpy、pandas、scipy、statsmodels",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E2-static-checked"
  },
  "bio-methylation-ewas-design": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "依赖：numpy、pandas",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E2-static-checked"
  },
  "bio-atac-seq-atac-peak-calling": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E0-unverified"
  },
  "bio-atac-seq-differential-accessibility": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E2-static-checked"
  },
  "bio-atac-seq-enhancer-gene-linking": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "依赖：pandas",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E0-unverified"
  },
  "bio-chipseq-differential-binding": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "依赖：pandas、pydeseq2",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E1-dependency-blocked"
  },
  "bio-chipseq-spike-in-normalization": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E2-static-checked"
  },
  "bio-hi-c-analysis-hic-differential": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "依赖：cooltools",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E1-dependency-blocked"
  },
  "bio-hi-c-analysis-hichip-plac-loops": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E0-unverified"
  },
  "bio-clip-seq-clip-peak-calling": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "依赖：pandas",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E0-unverified"
  },
  "bio-clip-seq-differential-clip": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E2-static-checked"
  },
  "bio-clip-seq-m6a-clip": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E0-unverified"
  },
  "bio-differential-expression-de-results": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E2-static-checked"
  },
  "bio-differential-expression-timeseries-de": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E2-static-checked"
  },
  "bio-splice-variant-prediction": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "依赖：mmsplice、pandas、requests",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E1-dependency-blocked"
  },
  "bio-splicing-quantification": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "依赖：pandas",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E2-static-checked"
  },
  "bio-ribo-seq-initiation-site-mapping": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E0-unverified"
  },
  "bio-ribo-seq-ribosome-periodicity": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "依赖：numpy、plastid、scipy",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E1-dependency-blocked"
  },
  "bio-small-rna-seq-differential-mirna": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E2-static-checked"
  },
  "bio-small-rna-seq-mirge3-analysis": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "依赖：numpy、pandas",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E2-static-checked"
  },
  "bio-rna-structure-ncrna-search": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "依赖：Bio、pandas",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E0-unverified"
  },
  "bio-epitranscriptomics-m6a-differential": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E2-static-checked"
  },
  "bio-single-cell-preprocessing": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地 GPU 运行",
      "依赖：numpy、scanpy、scipy",
      "本地离线运行"
    ],
    "riskLevel": "high",
    "riskNote": "部分能力需要额外运行依赖。",
    "evidenceLevel": "E2-static-checked"
  },
  "bio-single-cell-batch-integration": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "依赖：harmonypy、matplotlib、scanpy、scvi、sklearn",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E1-dependency-blocked"
  },
  "bio-single-cell-clustering": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "依赖：scanpy",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E2-static-checked"
  },
  "bio-single-cell-markers-annotation": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "依赖：pandas、scanpy",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E2-static-checked"
  },
  "bio-single-cell-trajectory-inference": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "依赖：cellrank、numpy、palantir、scanpy、scvelo",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E1-dependency-blocked"
  },
  "bio-genome-intervals-overlap-significance": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "依赖：pybedtools",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E0-unverified"
  },
  "bio-genome-intervals-coverage-analysis": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "依赖：numpy",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E0-unverified"
  },
  "bio-single-cell-metabolite-communication": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "依赖：mebocost、numpy、pandas、scanpy",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E1-dependency-blocked"
  },
  "bio-spatial-transcriptomics-spatial-preprocessing": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "依赖：numpy、scanpy、squidpy",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E1-dependency-blocked"
  },
  "bio-multi-omics-integration-design": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E2-static-checked"
  },
  "bio-machine-learning-atlas-mapping": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "依赖：anndata、numpy、scanpy、scvi、sklearn",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E1-dependency-blocked"
  },
  "bio-gene-regulatory-networks-scenic-regulons": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "依赖：ctxcore、loompy、matplotlib、numpy、pandas",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E1-dependency-blocked"
  },
  "bio-temporal-genomics-periodicity-detection": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "依赖：astropy、matplotlib、numpy、pywt、scipy",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E1-dependency-blocked"
  },
  "bio-proteomics-peptide-identification": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "依赖：numpy、pandas、pyopenms",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E1-dependency-blocked"
  },
  "bio-proteomics-quantification": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "依赖：numpy、pandas",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E2-static-checked"
  },
  "bio-metabolomics-isotope-tracing": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "依赖：isocor、numpy",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E1-dependency-blocked"
  },
  "bio-metabolomics-msdial-preprocessing": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "依赖：pandas",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E2-static-checked"
  },
  "bio-comparative-genomics-ancestral-reconstruction": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "依赖：pandas",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E2-static-checked"
  },
  "bio-microbiome-taxonomy-assignment": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E0-unverified"
  },
  "bio-metagenomics-abundance": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "依赖：numpy、pandas、scipy、skbio",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E0-unverified"
  },
  "bio-systems-biology-gene-essentiality": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "依赖：cobra、sklearn",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E1-dependency-blocked"
  },
  "bio-systems-biology-metabolic-reconstruction": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "依赖：cobra",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E1-dependency-blocked"
  },
  "bio-systems-biology-community-metabolic-modeling": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "依赖：micom",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E1-dependency-blocked"
  },
  "bio-crispr-screens-screen-qc": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "依赖：matplotlib、numpy、pandas、scipy、seaborn",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E2-static-checked"
  },
  "bio-tcr-bcr-analysis-mixcr-analysis": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E0-unverified"
  },
  "bio-tcr-bcr-analysis-vdjtools-analysis": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "依赖：pandas",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E0-unverified"
  },
  "bio-flow-cytometry-clustering-phenotyping": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E2-static-checked"
  },
  "bio-flow-cytometry-doublet-detection": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E2-static-checked"
  },
  "bio-flow-cytometry-bead-normalization": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E2-static-checked"
  },
  "bio-structural-biology-structure-navigation": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "依赖：Bio",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E1-dependency-blocked"
  },
  "bio-conformer-generation": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "依赖：numpy、rdkit",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E1-dependency-blocked"
  },
  "bio-molecular-descriptors": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "依赖：mhfp、numpy、pandas、rdkit",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E1-dependency-blocked"
  },
  "bio-qsar-modeling": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地 GPU 运行",
      "依赖：mapie、numpy、scipy、shap、sklearn",
      "本地离线运行"
    ],
    "riskLevel": "high",
    "riskNote": "部分能力需要额外运行依赖。",
    "evidenceLevel": "E0-unverified"
  },
  "bio-reaction-enumeration": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "依赖：pandas、rdkit、rxnmapper、sklearn",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E1-dependency-blocked"
  },
  "bio-similarity-searching": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "依赖：mhfp、numpy、rdkit",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E1-dependency-blocked"
  },
  "bio-shape-similarity": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "依赖：rdkit",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E1-dependency-blocked"
  },
  "bio-genome-engineering-grna-design": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "依赖：Bio",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E1-dependency-blocked"
  },
  "bio-genome-engineering-base-editing-design": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "依赖：Bio",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E1-dependency-blocked"
  },
  "bio-crispr-screens-bagel-essentiality": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "依赖：pandas",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E0-unverified"
  },
  "bio-crispr-screens-copy-number-correction": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "依赖：chronos、pandas、scipy",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E1-dependency-blocked"
  },
  "bio-crispr-screens-drugz-chemogenomic": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "依赖：numpy、pandas",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E2-static-checked"
  },
  "omop-cdm-etl": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E1-reference"
  },
  "ohdsi-cohort-phenotyping": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E1-reference"
  },
  "ohdsi-data-quality": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E1-reference"
  },
  "propensity-score-iptw": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E1-reference"
  },
  "target-trial-emulation": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "存在临床边界，不用于患者诊疗。",
    "evidenceLevel": "E1-reference"
  },
  "difference-in-differences": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E1-reference"
  },
  "interrupted-time-series": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E1-reference"
  },
  "competing-risks": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E1-reference"
  },
  "multiple-imputation": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E1-reference"
  },
  "cdisc-sdtm-adam": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E1-reference"
  },
  "define-xml": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E1-reference"
  },
  "fhir-smart": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E1-reference"
  },
  "redcap-api": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E1-reference"
  },
  "clinical-deidentification": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "存在临床边界，不用于患者诊疗。",
    "evidenceLevel": "E1-reference"
  },
  "record-statement": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E1-reference"
  },
  "external-control-arm": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E1-reference"
  },
  "rwe-protocol": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E1-reference"
  },
  "table1-baseline": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E1-reference"
  },
  "immortal-time-bias": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E1-reference"
  },
  "estimand-sensitivity-rwe": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E1-reference"
  },
  "cpic-guideline-application": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E1-reference"
  },
  "pharmcat-annotation": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E1-reference"
  },
  "cyp2d6-phenoconversion": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E1-reference"
  },
  "hla-adr-risk": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E1-reference"
  },
  "pharmgkb-clinpgx-evidence": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E1-reference"
  },
  "warfarin-dosing": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E1-reference"
  },
  "clopidogrel-cyp2c19": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E1-reference"
  },
  "tacrolimus-cyp3a5": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E1-reference"
  },
  "allopurinol-hla-b-58-01": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E1-reference"
  },
  "vancomycin-auc-tdm": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E1-reference"
  },
  "organ-impairment-dosing": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E1-reference"
  },
  "drug-drug-interaction": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E1-reference"
  },
  "faers-disproportionality": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E1-reference"
  },
  "livertox-rucam": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E1-reference"
  },
  "population-pk-pd": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E1-reference"
  },
  "pgx-report": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E1-reference"
  },
  "pharmacogenomic-cds": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E1-reference"
  },
  "medication-safety-signal": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E1-reference"
  },
  "ich-e9r1-estimand": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "存在临床边界，不用于患者诊疗。",
    "evidenceLevel": "E1-reference"
  },
  "pico-endpoint-definition": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E1-reference"
  },
  "randomization-blinding": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E1-reference"
  },
  "sample-size-trial": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E1-reference"
  },
  "interim-analysis-alpha-spending": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E1-reference"
  },
  "dsmb-charter": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E1-reference"
  },
  "adaptive-design-trial": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E1-reference"
  },
  "platform-trial": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E1-reference"
  },
  "consort-spirit-reporting": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E1-reference"
  },
  "trial-registration-disclosure": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "存在临床边界，不用于患者诊疗。",
    "evidenceLevel": "E1-reference"
  },
  "cdisc-submission-package": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E1-reference"
  },
  "external-control-regulatory": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E1-reference"
  },
  "rob2-assessment": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E4-executed"
  },
  "robins-i-assessment": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E1-reference"
  },
  "grade-evidence-profile": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E4-executed"
  },
  "network-meta-analysis": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E1-reference"
  },
  "publication-bias-assessment": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E1-reference"
  },
  "dose-response-meta": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E1-reference"
  },
  "quadas-2-assessment": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E1-reference"
  },
  "grade-adolopment-living-review": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E1-reference"
  },
  "dicom-nifti-bids-conversion": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E1-reference"
  },
  "monai-medical-imaging": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E1-reference"
  },
  "nnunet-segmentation": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E1-reference"
  },
  "pyradiomics-feature-extraction": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E1-reference"
  },
  "totalsegmentator-organ-segmentation": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E1-reference"
  },
  "ibsi-claim-reporting": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E1-reference"
  },
  "wsi-tile-qc": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E1-reference"
  },
  "stain-normalization": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E1-reference"
  },
  "tiatoolbox-pathology": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E1-reference"
  },
  "clam-wsi-classification": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E1-reference"
  },
  "imaging-model-external-validation": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E1-reference"
  },
  "nfcore-rnaseq": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "wsl-or-linux",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "high",
    "riskNote": "需要 WSL 或 Linux 运行环境。",
    "evidenceLevel": "E1-reference"
  },
  "nfcore-sarek": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "wsl-or-linux",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "high",
    "riskNote": "需要 WSL 或 Linux 运行环境。",
    "evidenceLevel": "E1-reference"
  },
  "nfcore-scrnaseq": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "wsl-or-linux",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "high",
    "riskNote": "需要 WSL 或 Linux 运行环境。",
    "evidenceLevel": "E1-reference"
  },
  "nfcore-spatialvi": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "wsl-or-linux",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "high",
    "riskNote": "需要 WSL 或 Linux 运行环境。",
    "evidenceLevel": "E1-reference"
  },
  "nfcore-quantms": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "wsl-or-linux",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "high",
    "riskNote": "需要 WSL 或 Linux 运行环境。",
    "evidenceLevel": "E1-reference"
  },
  "nfcore-mag": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "wsl-or-linux",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "high",
    "riskNote": "需要 WSL 或 Linux 运行环境。",
    "evidenceLevel": "E1-reference"
  },
  "nfcore-raredisease": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "wsl-or-linux",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "high",
    "riskNote": "需要 WSL 或 Linux 运行环境。",
    "evidenceLevel": "E1-reference"
  },
  "nfcore-oncoanalyser": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "wsl-or-linux",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "high",
    "riskNote": "需要 WSL 或 Linux 运行环境。",
    "evidenceLevel": "E1-reference"
  },
  "maftools-cohort": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E1-reference"
  },
  "protein-complex-prediction": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E1-reference"
  },
  "deseq2-r": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E1-reference"
  },
  "edger-limma-r": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E1-reference"
  },
  "complexheatmap-r": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E1-reference"
  },
  "clusterprofiler-r": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E1-reference"
  },
  "msstats-r": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E1-reference"
  },
  "survival-r": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E1-reference"
  },
  "metafor-r": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E4-executed"
  },
  "reproducibility-check": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "Windows 本地运行",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E4-executed"
  },
  "geng-academic-fraud-detector": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "reference",
      "依赖：PDF/图像读取能力、可选的 DOI/撤稿信息联网核查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E1-reference"
  },
  "academic-integrity-self-audit": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "python-scripts",
      "依赖：Python>=3.8（标准库）、PIL、__future__、argparse、collections、csv",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E2-static-checked"
  },
  "bio-fraud-forensics": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "reference",
      "依赖：PDF/图像证据读取能力、可选的 PubPeer/Retraction Watch/DOI 联网核查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E1-reference"
  },
  "ethical-research": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "python-scripts",
      "依赖：Python>=3.10（标准库）、联网核查 Crossref/DataCite/arXiv/OpenAlex、__future__、argparse、dataclasses、datetime",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E2-static-checked"
  },
  "research-integrity-citation": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "python-scripts",
      "依赖：Python>=3.9（标准库）、联网核查 Crossref/PubMed、__future__、argparse、citation_core、concurrent",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E2-static-checked"
  },
  "manuscript-integrity-check": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "python-scripts",
      "依赖：Python>=3.11、uv、typer>=0.12、httpx>=0.27、pydantic>=2.6、pyyaml>=6",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E2-static-checked"
  },
  "paperconan": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "external-cli",
      "依赖：Python>=3.10、paperconan[all] CLI、numpy>=1.24、scipy>=1.10、openpyxl>=3.1、python-calamine>=0.2",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E1-reference"
  },
  "geng-pre-submission-integrity": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "python-scripts",
      "依赖：Python>=3.9（核心数据检查为标准库）、Pillow>=9.1（可选，图像检查）、reportlab>=3.6（可选，PDF 报告）、python-docx>=1.2（可选，Word 批注版）、PyMuPDF>=1.23（可选，PDF 图像/文本）、PIL",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E2-static-checked"
  },
  "research-integrity-evidence": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "reference",
      "具体运行依赖会在启动任务时检查",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E1-reference"
  },
  "paper-fraud-auditor": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "python-scripts",
      "依赖：Python>=3.10、MINERU_API_TOKEN（PDF 转换）、openpyxl、Pillow、PIL、__future__",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E2-static-checked"
  },
  "statistical-consistency-check": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "python-scripts",
      "依赖：Python>=3.10（标准库）、__future__、_dist、argparse、decimal、json",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E2-static-checked"
  },
  "citation-verification": {
    "input": "准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。",
    "output": "可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。",
    "requirements": [
      "python-scripts",
      "依赖：Python>=3.9（标准库）、网络：api.crossref.org、api.datacite.org、api.openalex.org、eutils.ncbi.nlm.nih.gov、export.arxiv.org、__future__、argparse、difflib、json",
      "本地离线运行"
    ],
    "riskLevel": "medium",
    "riskNote": "结果需结合真实研究数据与任务运行记录核验。",
    "evidenceLevel": "E2-static-checked"
  }
}

export const SOMA_OFFICIAL_SKILL_INTERNAL_IDS = [
  "compute-env-setup",
  "remote-compute-ssh",
  "self-awareness",
  "skill-creator"
] as const

export const SOMA_OFFICIAL_SKILL_TAXONOMY = [
  {
    "id": "clinical",
    "subjects": [
      {
        "id": "clinical-data-standards",
        "label": "临床数据标准",
        "directions": [
          {
            "id": "rwe",
            "label": "真实世界研究"
          }
        ]
      },
      {
        "id": "clinical-documentation",
        "label": "临床文档、写作与运营",
        "directions": [
          {
            "id": "clinical-writing",
            "label": "临床研究与监管写作"
          }
        ]
      },
      {
        "id": "clinical-pharmacology",
        "label": "临床药理与药物安全",
        "directions": [
          {
            "id": "clinical-pharmacology",
            "label": "临床药理、用药与 PK/PD"
          },
          {
            "id": "pgx-pv",
            "label": "药物基因组学与药物警戒"
          }
        ]
      },
      {
        "id": "clinical-practice",
        "label": "临床诊疗与患者沟通",
        "directions": [
          {
            "id": "clinical-decisions",
            "label": "诊断、治疗与患者沟通"
          }
        ]
      },
      {
        "id": "clinical-statistics",
        "label": "临床统计与预测模型",
        "directions": [
          {
            "id": "clinical-ml",
            "label": "临床预测建模"
          }
        ]
      },
      {
        "id": "clinical-trials",
        "label": "临床试验与转化设计",
        "directions": [
          {
            "id": "design-regulatory",
            "label": "设计与监管科学"
          }
        ]
      },
      {
        "id": "evidence",
        "label": "循证医学",
        "directions": [
          {
            "id": "evidence-synthesis",
            "label": "证据综合"
          }
        ]
      },
      {
        "id": "evidence-medicine",
        "label": "循证医学与临床情报",
        "directions": [
          {
            "id": "evidence-quality",
            "label": "循证医学与质量评价"
          }
        ]
      },
      {
        "id": "evidence-synthesis",
        "label": "证据合成",
        "directions": [
          {
            "id": "guidelines",
            "label": "指南与公共卫生"
          }
        ]
      },
      {
        "id": "medical-imaging",
        "label": "医学影像与数字病理",
        "directions": [
          {
            "id": "computational-pathology",
            "label": "计算病理"
          },
          {
            "id": "medical-imaging",
            "label": "医学影像与数字病理"
          },
          {
            "id": "microscopy-analysis",
            "label": "显微图像分析"
          },
          {
            "id": "pathology",
            "label": "计算病理"
          }
        ]
      },
      {
        "id": "public-health",
        "label": "流行病与公共卫生",
        "directions": [
          {
            "id": "outbreak-modeling",
            "label": "疾病建模、监测与暴发"
          }
        ]
      }
    ]
  },
  {
    "id": "life-sciences",
    "subjects": [
      {
        "id": "bioinfo-workflow",
        "label": "生信流程与工具",
        "directions": [
          {
            "id": "bioinfo-tools",
            "label": "生信工具与数据库查询"
          },
          {
            "id": "biomedical-ai",
            "label": "医学 AI 与组学模型"
          }
        ]
      },
      {
        "id": "clinical-genomics",
        "label": "临床基因组",
        "directions": [
          {
            "id": "variants",
            "label": "变异解读"
          }
        ]
      },
      {
        "id": "epigenomics",
        "label": "基因调控、通路与表观组",
        "directions": [
          {
            "id": "chromatin-profiling",
            "label": "染色质信号分析"
          },
          {
            "id": "gene-pathway",
            "label": "基因、通路与功能"
          }
        ]
      },
      {
        "id": "genomics",
        "label": "基因组学",
        "directions": [
          {
            "id": "comparative-phylo",
            "label": "比较基因组与系统发育"
          },
          {
            "id": "functional-genomics",
            "label": "功能基因组筛选"
          },
          {
            "id": "genome-modeling",
            "label": "基因组建模"
          },
          {
            "id": "genomic-data-engineering",
            "label": "基因组数据工程"
          },
          {
            "id": "genomic-file-processing",
            "label": "基因组文件处理"
          },
          {
            "id": "population-genomics",
            "label": "群体基因组"
          },
          {
            "id": "regulatory-genomics",
            "label": "调控基因组"
          },
          {
            "id": "sequence-analysis",
            "label": "序列与引物分析"
          },
          {
            "id": "variant-calling",
            "label": "体细胞变异检测"
          },
          {
            "id": "variant-effect-prediction",
            "label": "变异效应预测"
          }
        ]
      },
      {
        "id": "metagenomics",
        "label": "宏基因组与微生物组",
        "directions": [
          {
            "id": "mag",
            "label": "宏基因组组装"
          }
        ]
      },
      {
        "id": "neuro-psych",
        "label": "神经科学与精神健康",
        "directions": [
          {
            "id": "neuro-signals",
            "label": "神经信号与脑数据"
          }
        ]
      },
      {
        "id": "proteomics",
        "label": "蛋白质组与代谢组",
        "directions": [
          {
            "id": "mass-spec",
            "label": "质谱分析"
          }
        ]
      },
      {
        "id": "proteomics-microbiome",
        "label": "蛋白组、代谢组与微生物组",
        "directions": [
          {
            "id": "metabolic-modeling",
            "label": "代谢网络建模"
          },
          {
            "id": "microbiome-immune",
            "label": "微生物组与微生态"
          },
          {
            "id": "proteomics-metabolomics",
            "label": "蛋白组与代谢组"
          }
        ]
      },
      {
        "id": "single-cell",
        "label": "单细胞与空间组学",
        "directions": [
          {
            "id": "single-cell-analysis",
            "label": "单细胞与空间分析"
          },
          {
            "id": "spatial",
            "label": "空间组学"
          }
        ]
      },
      {
        "id": "structural-biology",
        "label": "结构预测、分析与设计",
        "directions": [
          {
            "id": "complexes",
            "label": "复合物结构"
          },
          {
            "id": "cryo-em-analysis",
            "label": "冷冻电镜分析"
          },
          {
            "id": "prediction",
            "label": "结构预测与建模"
          },
          {
            "id": "protein-dynamics",
            "label": "蛋白动力学"
          }
        ]
      },
      {
        "id": "transcriptomics",
        "label": "转录组与单细胞",
        "directions": [
          {
            "id": "bulk-rna",
            "label": "bulk RNA 分析"
          },
          {
            "id": "clustering-annotation",
            "label": "聚类、注释与降维"
          },
          {
            "id": "differential-enrichment",
            "label": "差异表达与富集"
          },
          {
            "id": "single-cell-data",
            "label": "单细胞数据查询"
          },
          {
            "id": "trajectory-analysis",
            "label": "单细胞轨迹分析"
          }
        ]
      },
      {
        "id": "tumor-genomics",
        "label": "肿瘤基因组",
        "directions": [
          {
            "id": "variants",
            "label": "肿瘤变异"
          }
        ]
      }
    ]
  },
  {
    "id": "drug-structure",
    "subjects": [
      {
        "id": "chem-tools",
        "label": "化学信息、实验化学与材料",
        "directions": [
          {
            "id": "cheminformatics",
            "label": "化学信息与分子模拟"
          }
        ]
      },
      {
        "id": "medchem",
        "label": "药物化学与成药性",
        "directions": [
          {
            "id": "adme-tox",
            "label": "ADME、毒性与安全性"
          }
        ]
      },
      {
        "id": "molecular-recognition",
        "label": "分子识别",
        "directions": [
          {
            "id": "molecular-docking",
            "label": "分子对接"
          }
        ]
      },
      {
        "id": "protein-design",
        "label": "蛋白质表示与设计",
        "directions": [
          {
            "id": "protein-representation",
            "label": "蛋白表示"
          },
          {
            "id": "sequence-design",
            "label": "蛋白序列设计"
          }
        ]
      },
      {
        "id": "structural-biology",
        "label": "结构生物学",
        "directions": [
          {
            "id": "structure-prediction",
            "label": "结构预测"
          }
        ]
      }
    ]
  },
  {
    "id": "methods",
    "subjects": [
      {
        "id": "biostatistics",
        "label": "生物统计与因果推断",
        "directions": [
          {
            "id": "bayesian-modeling",
            "label": "贝叶斯建模"
          },
          {
            "id": "measurement-uncertainty",
            "label": "测量不确定度"
          },
          {
            "id": "statistical-modeling",
            "label": "统计建模"
          },
          {
            "id": "survival",
            "label": "生存分析"
          }
        ]
      },
      {
        "id": "data-software",
        "label": "数据工程与科研软件",
        "directions": [
          {
            "id": "array-storage",
            "label": "分块数组存储"
          },
          {
            "id": "cloud-workflows",
            "label": "云端工作流"
          },
          {
            "id": "data-engineering",
            "label": "数据工程与质控"
          },
          {
            "id": "data-versioning",
            "label": "数据版本与谱系"
          },
          {
            "id": "lab-data-management",
            "label": "实验记录管理"
          },
          {
            "id": "network-analysis",
            "label": "网络分析"
          },
          {
            "id": "numerical-computing",
            "label": "数值计算"
          }
        ]
      },
      {
        "id": "experimental-methods",
        "label": "实验方法与实验室方案",
        "directions": [
          {
            "id": "animal-research",
            "label": "动物实验与福利"
          },
          {
            "id": "assay-validation",
            "label": "分析方法验证"
          },
          {
            "id": "cell-molecular",
            "label": "细胞与分子实验"
          },
          {
            "id": "lab-automation",
            "label": "实验室自动化"
          },
          {
            "id": "lab-hardware",
            "label": "实验硬件设计"
          },
          {
            "id": "protocols",
            "label": "实验协议管理"
          }
        ]
      },
      {
        "id": "machine-learning",
        "label": "机器学习",
        "directions": [
          {
            "id": "modeling",
            "label": "模型训练与评估"
          }
        ]
      },
      {
        "id": "study-design",
        "label": "研究设计、方案与方法学",
        "directions": [
          {
            "id": "experimental-design",
            "label": "实验设计与优化"
          },
          {
            "id": "sample-size",
            "label": "样本量与把握度"
          }
        ]
      }
    ]
  },
  {
    "id": "academic",
    "subjects": [
      {
        "id": "academic-fraud-review",
        "label": "academic fraud review",
        "directions": [
          {
            "id": "integrity-audit",
            "label": "integrity audit"
          }
        ]
      },
      {
        "id": "citation-management",
        "label": "引文与参考文献管理",
        "directions": [
          {
            "id": "reference-audit",
            "label": "参考文献核验与撤稿监测"
          }
        ]
      },
      {
        "id": "data-visualization",
        "label": "数据可视化与统计图",
        "directions": [
          {
            "id": "figure-composition",
            "label": "多面板、图注与期刊规范"
          }
        ]
      },
      {
        "id": "ethics-compliance",
        "label": "伦理、隐私与合规",
        "directions": [
          {
            "id": "integrity",
            "label": "科研诚信与发表规范"
          }
        ]
      },
      {
        "id": "literature-research",
        "label": "文献研究",
        "directions": [
          {
            "id": "review",
            "label": "文献检索与综述"
          }
        ]
      },
      {
        "id": "literature-search",
        "label": "文献检索与全文获取",
        "directions": [
          {
            "id": "fulltext",
            "label": "全文获取与下载"
          },
          {
            "id": "search-strategy",
            "label": "检索策略与多库检索"
          }
        ]
      },
      {
        "id": "manuscript-writing",
        "label": "论文写作与摘要",
        "directions": [
          {
            "id": "manuscript",
            "label": "论文写作与结构"
          }
        ]
      },
      {
        "id": "research-frontier",
        "label": "研究前沿、空白与选题",
        "directions": [
          {
            "id": "research-gap",
            "label": "研究缺口与可行性"
          }
        ]
      },
      {
        "id": "scholarly-writing",
        "label": "学术写作",
        "directions": [
          {
            "id": "narrative",
            "label": "论文叙事"
          }
        ]
      },
      {
        "id": "scientific-visualization",
        "label": "科学可视化",
        "directions": [
          {
            "id": "composition",
            "label": "图表组装"
          },
          {
            "id": "style",
            "label": "期刊图表规范"
          }
        ]
      }
    ]
  },
  {
    "id": "data-tools",
    "subjects": [
      {
        "id": "compute",
        "label": "计算与运行环境",
        "directions": [
          {
            "id": "management",
            "label": "环境管理"
          },
          {
            "id": "remote",
            "label": "远程计算"
          },
          {
            "id": "setup",
            "label": "环境搭建"
          }
        ]
      },
      {
        "id": "document-tools",
        "label": "科研文档与 PDF 工具",
        "directions": [
          {
            "id": "pdf-conversion",
            "label": "PDF、OCR 与格式转换"
          }
        ]
      },
      {
        "id": "workspace",
        "label": "工作区与能力配置",
        "directions": [
          {
            "id": "guidance",
            "label": "工作区配置"
          }
        ]
      }
    ]
  }
] as const satisfies SomaMarketplaceSkillCatalog['taxonomy']
