#!/usr/bin/env node
import fs from 'node:fs'
import path from 'node:path'
import ts from 'typescript'

const root = path.resolve(import.meta.dirname, '..')
const allSkillsPath = path.join(root, 'resources', 'cloud-skills', 'all-skills.json')
const specialistsPath = path.join(root, 'resources', 'specialists', 'seed-catalog.json')
const specialistsRoot = path.join(root, 'resources', 'specialists')
const databaseModulePath = path.join(root, 'src', 'shared', 'soma-database-sources.generated.ts')
const connectorMapPath = path.join(root, 'src', 'shared', 'soma-database-connector-map.ts')
const outputPath = path.join(root, 'resources', 'soma-recommendations', 'curated.json')
const check = process.argv.includes('--check')

const MIN_CANDIDATES = 80
const MAX_CANDIDATES = 120
const TYPES = ['skill', 'connector', 'database', 'expert']

const readJson = (filePath) => JSON.parse(fs.readFileSync(filePath, 'utf8'))

const loadTypeScriptModule = async (filePath) => {
  const source = fs.readFileSync(filePath, 'utf8')
  const output = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.ESNext,
      target: ts.ScriptTarget.ES2022
    }
  }).outputText
  return import(`data:text/javascript;base64,${Buffer.from(output).toString('base64')}`)
}

const skills = readJson(allSkillsPath).skills ?? []
const specialistSeed = readJson(specialistsPath).specialists ?? []
const connectorCatalog = (await import('@aipoch/connector-builtins/catalog')).CONNECTOR_CATALOG
const databaseModule = await loadTypeScriptModule(databaseModulePath)
const databases = databaseModule.SOMA_DATABASE_SOURCES
const connectorMap = (await loadTypeScriptModule(connectorMapPath)).SOMA_DATABASE_CONNECTOR_IDS

const skillById = new Map(skills.map((skill) => [skill.id, skill]))
const connectorById = new Map(connectorCatalog.map((connector) => [connector.id, connector]))
const databaseById = new Map(databases.map((database) => [database.id, database]))
const expertById = new Map(specialistSeed.map((expert) => [expert.id, expert]))

const requiresSkillConnector = (id) => connectorById.get(id)

const expertDetails = (expert) => {
  if (expert.display_name && expert.summary) {
    return { name: expert.display_name, description: expert.summary }
  }
  const directory = expert.directory ?? expert.id
  const detailPath = path.join(specialistsRoot, directory, 'specialist.json')
  if (fs.existsSync(detailPath)) {
    const detail = readJson(detailPath)
    return {
      name: detail.display_name ?? expert.id,
      description: detail.description ?? detail.summary ?? ''
    }
  }
  return { name: expert.id, description: expert.summary ?? '' }
}

const SKILL_CURATION = [
  {
    id: 'compute-env-setup',
    scenarios: [
      '课题组的服务器要跑生信分析，想先把 Python 和依赖环境固定下来',
      '换机器以后想复现之前那套运行环境'
    ]
  },
  {
    id: 'env-management',
    scenarios: [
      '不知道本机环境里缺了哪个依赖，想检查并修好',
      '同一个分析换台电脑就跑不起来，想复用原来的环境'
    ]
  },
  {
    id: 'reproducibility-check',
    scenarios: [
      '担心结果不可复现，想把同一份输入连跑两次比较哈希',
      '投稿前想检查随机种子、输入和环境锁有没有记录'
    ]
  },
  {
    id: 'polars',
    scenarios: ['几十 GB 的表格内存放不下，想分块并行做聚合', '想用 Polars 把一份大 CSV 快速做 ETL']
  },
  {
    id: 'polars-bio',
    scenarios: ['想统计 BAM 和 VCF 在目标区域的覆盖深度', '把基因组区间转成 BED 并做区间连接']
  },
  {
    id: 'dask',
    scenarios: [
      '表达矩阵太大，pandas 撑不住，想分区并行计算',
      '想把超内存的 NumPy 任务丢到多核集群上跑'
    ]
  },
  {
    id: 'machine-learning-evaluation',
    scenarios: [
      '临床预测模型内部 AUC 很高，外部验证掉得很厉害，怀疑数据泄漏',
      '想知道模型评估该怎么做交叉验证和校准'
    ]
  },
  {
    id: 'shap',
    scenarios: [
      '想用 SHAP 解释随机森林为什么把这个病人判成高风险',
      '检查模型解释在不同样本上稳不稳定'
    ]
  },
  {
    id: 'umap-tsne-analysis',
    scenarios: ['表达谱想先做 UMAP 和 t-SNE 看看结构', '降维参数和随机种子都要记录下来']
  },
  {
    id: 'scientific-visualization',
    scenarios: [
      '把三个队列的生存曲线合成一张多面板图，要符合期刊投稿要求',
      '想检查图里的不确定性、色觉友好和导出格式'
    ]
  },
  {
    id: 'figure-style',
    scenarios: ['统一组里所有图表的配色、字号和标注规范', '投稿前想把图调整成期刊要求的样式']
  },
  {
    id: 'complexheatmap-r',
    scenarios: [
      'bulk RNA-seq 差异表达做完想画带注释的聚类热图',
      '想用 ComplexHeatmap 做行列表拆分和注释条'
    ]
  },
  {
    id: 'clinical-statistics-survival',
    scenarios: [
      '想比较两个治疗组的生存曲线并报告风险比',
      '生存分析要检查比例风险假设和处理竞争风险'
    ]
  },
  {
    id: 'statistical-power',
    scenarios: ['课题开始前想估算需要多少样本才有统计功效', '审稿人问样本量依据，想补做功效分析']
  },
  {
    id: 'multiple-imputation',
    scenarios: ['数据有不少缺失，想用多重插补并做敏感性分析', '不知道缺失值该删还是该插补']
  },
  {
    id: '01-genome-fastqc',
    scenarios: [
      '刚拿到双端 FASTQ，想先看碱基质量和接头',
      '原始读段里过度代表序列很多，想确认要不要修剪'
    ]
  },
  {
    id: 'sequencing-coverage-efficiency',
    scenarios: [
      '外显子捕获测序想评估目标区域的覆盖均一性和可调用区间',
      '想算 WES 面板的捕获效率和深度分布'
    ]
  },
  {
    id: '01-genome-reads-trimming',
    scenarios: ['确认了接头污染，想把低质量尾部和接头去掉', '修剪前后想比较有效读段有没有丢失']
  },
  {
    id: 'bio-genome-assembly-hifi-assembly',
    scenarios: ['PacBio HiFi 数据想做从头基因组组装', '组装结果想去冗余并检查连续性']
  },
  {
    id: 'bio-genome-assembly-assembly-qc',
    scenarios: ['组装完想用 QUAST 和 BUSCO 评价完整性和连续性', '想确认组装里有没有污染序列']
  },
  {
    id: 'bio-variant-joint-calling',
    scenarios: ['有一批 WGS gVCF，想做多样本联合分型', '联合分型后想评估位点质量']
  },
  {
    id: 'bio-variant-filtering-best-practices',
    scenarios: ['拿到原始 VCF，想按 GATK 最佳实践过滤出高置信变异', '过滤规则和阈值需要留档']
  },
  {
    id: 'bio-variant-annotation',
    scenarios: ['注释 VCF 时同一个位点不同转录本后果不一样', '想固定转录本并保留数据库版本'],
    requires: ['variants']
  },
  {
    id: 'bio-workflow-gwas',
    scenarios: [
      '病例对照芯片数据想做 GWAS，先看 QQ 图有没有膨胀',
      'GWAS 结果想校正群体结构并做曼哈顿图'
    ],
    requires: ['genomes']
  },
  {
    id: 'bio-causal-genomics-colocalization-analysis',
    scenarios: [
      '同一个 GWAS 位点和 eQTL 信号，想判断是不是共享因果变异',
      '想用 coloc 做多信号共定位'
    ]
  },
  {
    id: 'mendelian-randomization',
    scenarios: [
      '想用遗传变异做工具变量，评估某个暴露对结局的因果效应',
      'MR 分析要做敏感性分析和多效性检查'
    ]
  },
  {
    id: 'bio-clinical-polygenic-risk',
    scenarios: [
      '想构建一个疾病的多基因风险评分并做外部验证',
      'PRS 在不同祖源人群里效果差，想检查迁移性'
    ]
  },
  {
    id: 'bulk-rnaseq',
    scenarios: ['从原始 FASTQ 做一套 bulk RNA-seq 定量流程', '想得到基因表达矩阵并检查链特异性']
  },
  {
    id: '04-transcriptomics-deseq2',
    scenarios: ['两组处理的 bulk RNA-seq 计数矩阵想做差异表达', '差异分析结果想按效应量和 FDR 排序']
  },
  {
    id: 'bio-single-cell-trajectory-inference',
    scenarios: ['单细胞聚类后想推断发育轨迹和伪时间', '想结合 RNA 速率判断细胞命运']
  },
  {
    id: 'bio-single-cell-markers-annotation',
    scenarios: ['单细胞聚类后想知道每一群是什么细胞', '自动注释结果不可靠，想人工核对标记基因']
  },
  {
    id: 'bio-single-cell-batch-integration',
    scenarios: [
      '三个批次的单细胞数据合在一起，担心批次和疾病分组混杂',
      '整合后想检查有没有过度校正'
    ]
  },
  {
    id: 'spatial-transcriptomics',
    scenarios: ['Visium 空间转录组想识别组织区域和邻域', '想看哪些基因在空间区域边界富集']
  },
  {
    id: 'alphafold2',
    scenarios: [
      '只有蛋白序列，想预测三维结构并看 pLDDT',
      '想评估 AlphaFold2 模型能不能支持后续分析'
    ]
  },
  {
    id: '12-structural-biology-molecular-docking',
    scenarios: ['蛋白和小分子对接后想检查结合姿态是否合理', '想筛一批化合物并看有没有原子冲突']
  },
  {
    id: 'chemistry-molecule-normalization',
    scenarios: [
      '一批 SMILES 需要统一盐型、互变异构和电荷状态',
      '想清洗分子结构并在 SMILES 和 SDF 之间转换'
    ]
  },
  {
    id: 'bio-chemo-virtual-screening',
    scenarios: ['有一个靶点结构，想从化合物库里做虚拟筛选', '筛完想检查命中分子的结合模式和成药性']
  },
  {
    id: 'metabolomics-differential-statistics',
    scenarios: ['非靶向 LC-MS 提峰对齐后想筛组间差异代谢物', '代谢组矩阵想做 PCA 和多变量统计']
  },
  {
    id: 'metagenomics-analysis',
    scenarios: ['宏基因组 shotgun 测序想估计物种丰度', '同时想筛查耐药基因和功能通路']
  },
  {
    id: '09-metagenomics-16s-analysis',
    scenarios: ['16S 双端数据想生成 ASV 表和物种注释', '扩增子数据想比较不同分组的菌群组成']
  },
  {
    id: 'cibersort-immune-infiltration-analysis',
    scenarios: ['肿瘤表达矩阵想估计免疫细胞浸润比例', '想比较不同亚型的免疫浸润差异']
  },
  {
    id: 'bio-epi-phylodynamics',
    scenarios: ['有一批病毒基因组和采样日期，想重建传播链', '想估计传播速率和时间尺度系统树'],
    requires: ['genomes']
  },
  {
    id: 'clinical-prediction-validation',
    scenarios: ['临床预测模型想换一家医院的数据做外部验证', '外部验证想报告校准和决策曲线']
  },
  {
    id: 'literature-review',
    scenarios: ['想系统检索 PubMed 并写一篇证据可追溯的综述', '想做文献筛选、去重和证据表'],
    requires: ['pubmed']
  },
  {
    id: 'literature-evidence-writing',
    scenarios: ['想把检索到的文献整理成带准确引用的综述段落', '投稿前想检查每一句引用是否支持原文'],
    requires: ['pubmed']
  },
  {
    id: '14-cancer-genomics-somatic-mutation',
    scenarios: ['肿瘤和正常配对测序想检测体细胞 SNV/Indel', '想过滤方向偏倚造成的假阳性'],
    requires: ['gdc']
  },
  {
    id: 'single-cell-public-data',
    scenarios: ['想找公开的单细胞图谱数据做二次分析', '想按组织、疾病和细胞类型筛选公共单细胞数据'],
    requires: ['cellxgene-discover']
  },
  {
    id: 'cellxgene-census',
    scenarios: ['想从 CELLxGENE 里取一批特定细胞类型的数据', '需要跨数据集构建单细胞队列'],
    requires: ['cellxgene-discover']
  },
  {
    id: 'survival-r',
    scenarios: ['想用 R 的 survival 包做 KM 曲线和 Cox 回归', '生存分析结果想画森林图']
  },
  {
    id: 'pathway-enrichment-scaffold-replace',
    scenarios: ['差异基因想做 GO 和 KEGG 富集', '富集结果想按通路层级和 FDR 整理'],
    requires: ['genes']
  },
  {
    id: 'bio-proteomics-differential-abundance',
    scenarios: ['蛋白组定量矩阵想找组间差异蛋白', '想做缺失值处理和差异丰度统计'],
    requires: ['SOMA-DB-0031']
  },
  {
    id: 'bio-genome-engineering-base-editing-design',
    scenarios: ['想为某个突变设计碱基编辑 guide', '需要评估编辑窗口和脱靶风险']
  }
]

const CONNECTOR_CURATION = [
  {
    id: 'pubmed',
    scenarios: ['想按关键词检索 PubMed 并取回摘要', '想批量拉取某个主题的文献元数据']
  },
  {
    id: 'literature',
    scenarios: ['想跨多个文献库做一次检索', '想按 DOI 取回全文元数据']
  },
  {
    id: 'clinical-trials',
    scenarios: ['想查某个适应症正在招募的临床试验', '想按干预和分期筛选试验']
  },
  {
    id: 'chembl',
    scenarios: ['想查一个化合物在 ChEMBL 里的活性和靶点', '想按靶点找已知抑制剂']
  },
  {
    id: 'gdc',
    scenarios: ['想下载 TCGA 的体细胞变异和表达数据', '想按癌种和样本类型筛选 GDC 文件']
  },
  {
    id: 'cancer-models',
    scenarios: ['想查某个基因在细胞系里的依赖性和表达', '想找适合做敲除实验的癌细胞系']
  },
  {
    id: 'cellxgene-discover',
    scenarios: ['想检索公开单细胞数据集的细胞类型组成', '想下载某个组织的单细胞表达矩阵']
  },
  {
    id: 'genomes',
    scenarios: ['想查一个基因在基因组上的坐标和转录本', '想把变异位点映射到参考基因组']
  },
  {
    id: 'variants',
    scenarios: ['想查某个变异在数据库里的频率和临床意义', '想批量注释 VCF 里的 rsID']
  },
  {
    id: 'structures',
    scenarios: ['想按 PDB ID 下载蛋白结构', '想找一个蛋白的实验结构做对接']
  },
  {
    id: 'genes',
    scenarios: ['想查一个基因的功能、别名和通路', '想把基因列表映射成标准符号']
  },
  {
    id: 'expression',
    scenarios: ['想查一个基因在不同组织里的表达', '想比较肿瘤和正常样本的表达差异']
  },
  {
    id: 'pathway-commons',
    scenarios: ['想查一个通路里包含哪些基因', '想做通路层面的富集分析']
  },
  {
    id: 'biorxiv',
    scenarios: ['想找某个方向最新的预印本', '想跟踪 bioRxiv 上新出的方法论文']
  },
  {
    id: 'zenodo',
    scenarios: ['想给论文找一个可引用的数据 DOI', '想下载别人上传的分析代码和数据']
  },
  {
    id: 'research-browser',
    scenarios: ['想在官方网站上检索并保存表格', '数据库没有 API，只能打开官网查询']
  },
  {
    id: 'molecule',
    scenarios: ['想校验一个 SMILES 并生成二维结构图', '想从 SDF 里读取分子式和分子量']
  },
  {
    id: 'omics-archives',
    scenarios: ['想找 GEO 或 ArrayExpress 里的公开数据集', '想按物种和平台筛选组学数据']
  }
]

const DATABASE_CURATION = [
  {
    id: 'SOMA-DB-0001',
    scenarios: ['想做 NHANES 的复杂抽样和加权分析', '想用美国人群调查数据做营养和疾病关联']
  },
  {
    id: 'SOMA-DB-0006',
    scenarios: ['想申请 UK Biobank 做大规模队列分析', '想知道 UK Biobank 的数据访问要多少钱']
  },
  {
    id: 'SOMA-DB-0007',
    scenarios: ['想用 All of Us 的队列数据做精准医学研究', '想了解 All of Us 的申请流程']
  },
  {
    id: 'SOMA-DB-0012',
    scenarios: ['想查某个药正在做哪些临床试验', '想按疾病和分期筛选注册试验']
  },
  {
    id: 'SOMA-DB-0017',
    scenarios: ['想系统检索某个疾病的文献', '想按作者和年份查 PubMed 记录']
  },
  {
    id: 'SOMA-DB-0027',
    scenarios: ['想找公开的 RNA-seq 数据集做复现', '想下载 GSE 的表达矩阵和样本信息']
  },
  {
    id: 'SOMA-DB-0028',
    scenarios: ['想拿 TCGA 的癌种表达和临床数据', '想下载体细胞突变和拷贝数']
  },
  {
    id: 'SOMA-DB-0029',
    scenarios: ['想查一个基因在正常组织里的表达', '想做 eQTL 和组织特异性分析']
  },
  {
    id: 'SOMA-DB-0032',
    scenarios: ['想找某个组织的单细胞图谱', '想按细胞类型下载公开单细胞数据']
  },
  {
    id: 'SOMA-DB-0033',
    scenarios: ['想找某个细胞系的 ChIP-seq 数据', '想下载调控元件和染色质状态']
  },
  {
    id: 'SOMA-DB-0034',
    scenarios: ['想查基因坐标、转录本和同源基因', '想把变异注释到 Ensembl 转录本']
  },
  {
    id: 'SOMA-DB-0035',
    scenarios: ['想查一个变异是不是致病', '想批量看 VCF 位点的临床解释']
  },
  {
    id: 'SOMA-DB-0036',
    scenarios: ['想查一个变异的群体频率', '想按人群分层看变异携带率']
  },
  {
    id: 'SOMA-DB-0038',
    scenarios: ['想查某个性状已发表的 GWAS 位点', '想把我的 GWAS 结果和公共位点比对']
  },
  {
    id: 'SOMA-DB-0040',
    scenarios: ['想评估一个靶点的遗传证据和成药性', '想找某个疾病的潜在药物靶点']
  },
  {
    id: 'SOMA-DB-0041',
    scenarios: ['想查一个基因参与哪些通路', '想做 KEGG 通路富集']
  },
  {
    id: 'SOMA-DB-0042',
    scenarios: ['想查一个反应或通路的成员基因', '想做 Reactome 通路富集']
  },
  {
    id: 'SOMA-DB-0043',
    scenarios: ['想查一个蛋白的功能、结构域和修饰', '想把蛋白列表映射成 UniProt 登录号']
  },
  {
    id: 'SOMA-DB-0044',
    scenarios: ['想下载一个蛋白的实验结构', '想找蛋白-配体复合物做对接']
  },
  {
    id: 'SOMA-DB-0046',
    scenarios: ['想查一个化合物的靶点和活性', '想按靶点找已知抑制剂']
  },
  {
    id: 'SOMA-DB-0048',
    scenarios: ['想查蛋白-蛋白相互作用网络', '想把基因列表做成 PPI 网络']
  },
  {
    id: 'SOMA-DB-0245',
    scenarios: ['想查一个药的靶点、代谢和相互作用', '想了解 DrugBank 的订阅方式']
  }
]

const EXPERT_CURATION = [
  {
    id: 'auto-research-specialist',
    scenarios: ['想把一个科研问题从检索做到分析和写作', '希望有人端到端带我走完一个研究项目']
  },
  {
    id: 'public-clinical-survey-specialist',
    scenarios: ['想用 NHANES 做加权队列分析', '公共调查数据的复杂抽样不知道怎么处理']
  },
  {
    id: 'evidence-synthesis-meta-analysis-specialist',
    scenarios: ['想做一个系统综述和 Meta 分析', '文献筛选和偏倚评估想按规范流程做']
  },
  {
    id: 'cancer-registry-rwe-specialist',
    scenarios: ['想用肿瘤登记数据做真实世界生存分析', '肿瘤登记库的变量和随访规则不清楚']
  },
  {
    id: 'clinical-prediction-model-specialist',
    scenarios: ['想开发并验证一个临床预测模型', '模型外部验证和校准不知道怎么写']
  },
  {
    id: 'single-cell-spatial-atlas-specialist',
    scenarios: ['想做单细胞和空间转录组的联合图谱', '单细胞图谱的批次和注释想找专家把关']
  },
  {
    id: 'protein-structure-function-specialist',
    scenarios: ['想分析一个蛋白的结构和功能关系', '结构预测结果不知道该怎么验证']
  },
  {
    id: 'microbiome-public-sequencing-specialist',
    scenarios: ['想用公共测序数据做微生物组分析', '16S 和宏基因组的公共数据不知道怎么整合']
  },
  {
    id: 'pharmacogenomics-precision-dosing-specialist',
    scenarios: ['想根据基因型给患者调整用药剂量', '药物基因组证据不知道怎么落到临床']
  },
  {
    id: 'neuroimaging-connectomics-architect',
    scenarios: ['想设计一个脑影像连接组分析', '影像预处理和统计模型想找专家']
  },
  {
    id: 'scientific-writing-reporting-specialist',
    scenarios: ['论文写作和投稿回复想找专家改', '想按期刊规范整理统计报告']
  },
  {
    id: 'computational-pathology-specialist',
    scenarios: ['想用病理切片做 AI 分析', '病理图像的分割和验证不知道怎么设计']
  }
]

const failures = []
const candidates = []
const seenIds = new Set()

const resolveResource = (type, id) => {
  if (type === 'skill') return skillById.get(id)
  if (type === 'connector') return connectorById.get(id)
  if (type === 'database') return databaseById.get(id)
  if (type === 'expert') return expertById.get(id)
  return undefined
}

const resolvableAnywhere = (id) =>
  Boolean(
    skillById.get(id) ??
    connectorById.get(id) ??
    databaseById.get(id) ??
    expertById.get(id) ??
    requiresSkillConnector(id)
  )

const databaseStatusHint = (database) => {
  if (database.accessPath === 'connector') return '连接后可直连取数'
  if (database.accessPath === 'browser') return '打开官网检索'
  if (database.accessPath === 'application') return '申请访问后使用'
  if (database.accessPath === 'paid') return '查看订阅与授权方式'
  return '查看来源说明'
}

const addCandidates = (type, curation) => {
  for (const entry of curation) {
    const id = entry.id
    if (seenIds.has(id)) {
      failures.push(`${type} ${id} appears more than once`)
      continue
    }
    seenIds.add(id)
    const resource = resolveResource(type, id)
    if (!resource) {
      failures.push(`${type} ${id} is not in the corresponding catalog`)
      continue
    }
    if (!Array.isArray(entry.scenarios) || entry.scenarios.length === 0) {
      failures.push(`${type} ${id} has no scenarios`)
      continue
    }
    const scenarios = entry.scenarios.map((scenario) => scenario.trim())
    if (scenarios.some((scenario) => scenario.length < 4)) {
      failures.push(`${type} ${id} has a scenario that is too short`)
      continue
    }

    let description = ''
    let priority = 200
    let statusHint = ''
    if (type === 'skill') {
      description = resource.description
      priority = resource.preinstalled ? 300 : 200
      statusHint = '安装后即可使用'
    } else if (type === 'connector') {
      description = resource.descriptionZh ?? resource.description ?? ''
      statusHint = '一键连接'
    } else if (type === 'database') {
      description = resource.summary
      priority = resource.priority === 'P0' ? 300 : resource.priority === 'P1' ? 200 : 100
      statusHint = databaseStatusHint(resource)
    } else {
      const details = expertDetails(resource)
      description = details.description
      priority = resource.preinstall ? 300 : 200
      statusHint = '安装专家后使用'
    }
    if (!description.trim()) {
      failures.push(`${type} ${id} has no description`)
      continue
    }

    const derivedRequires =
      type === 'database' && connectorMap[resource.slug] ? [connectorMap[resource.slug]] : []
    const requires = [...new Set([...(entry.requires ?? []), ...derivedRequires])]
    for (const required of requires) {
      if (!resolvableAnywhere(required)) {
        failures.push(`${type} ${id} requires unknown resource ${required}`)
      }
    }
    if (typeof entry.priority === 'number' && Number.isFinite(entry.priority)) {
      priority = entry.priority
    }

    candidates.push({
      id,
      type,
      scenarios,
      description: description.trim(),
      priority,
      requires,
      statusHint
    })
  }
}

addCandidates('skill', SKILL_CURATION)
addCandidates('connector', CONNECTOR_CURATION)
addCandidates('database', DATABASE_CURATION)
addCandidates('expert', EXPERT_CURATION)

if (candidates.length < MIN_CANDIDATES || candidates.length > MAX_CANDIDATES) {
  failures.push(
    `expected ${MIN_CANDIDATES}-${MAX_CANDIDATES} candidates, found ${candidates.length}`
  )
}
for (const type of TYPES) {
  if (!candidates.some((candidate) => candidate.type === type)) {
    failures.push(`no ${type} candidates`)
  }
}

if (failures.length > 0) {
  console.error('SOMA recommendation catalog check failed:')
  for (const failure of failures) console.error(`- ${failure}`)
  process.exit(1)
}

const output = { version: 1, candidates }
const serialized = `${JSON.stringify(output, null, 2)}\n`

if (check) {
  const existing = fs.existsSync(outputPath) ? fs.readFileSync(outputPath, 'utf8') : ''
  if (existing !== serialized) {
    console.error(`SOMA recommendation catalog is stale: ${path.relative(root, outputPath)}`)
    process.exit(1)
  }
} else {
  fs.mkdirSync(path.dirname(outputPath), { recursive: true })
  fs.writeFileSync(outputPath, serialized, 'utf8')
}

const counts = Object.fromEntries(
  TYPES.map((type) => [type, candidates.filter((candidate) => candidate.type === type).length])
)
console.log(JSON.stringify({ check, candidates: candidates.length, ...counts }, null, 2))
