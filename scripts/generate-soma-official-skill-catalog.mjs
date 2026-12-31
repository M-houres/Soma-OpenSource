import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import vm from 'node:vm'

import ts from 'typescript'

const root = path.resolve(import.meta.dirname, '..')
const manifestPath = path.join(root, 'resources/skills/manifest.json')
const allSkillsPath = path.join(root, 'resources/cloud-skills/all-skills.json')
const generatedPath = path.join(
  root,
  'src/renderer/src/pages/soma/soma-official-skills.generated.ts'
)
const namesPath = path.join(
  root,
  'src/renderer/src/pages/soma/soma-official-skill-names.generated.ts'
)
const resourceCatalogPath = path.join(root, 'src/renderer/src/pages/soma/resource-catalog.ts')
const checkOnly = process.argv.includes('--check')

const domainOrder = [
  'clinical',
  'life-sciences',
  'drug-structure',
  'methods',
  'academic',
  'data-tools'
]

const explicitCategoryLabels = new Map([
  ['academic/literature-research', '文献研究'],
  ['academic/literature-research/review', '文献检索与综述'],
  ['academic/scholarly-writing', '学术写作'],
  ['academic/scholarly-writing/narrative', '论文叙事'],
  ['academic/scientific-visualization', '科学可视化'],
  ['academic/scientific-visualization/composition', '图表组装'],
  ['academic/scientific-visualization/style', '期刊图表规范'],
  ['clinical/evidence', '循证医学'],
  ['clinical/evidence/evidence-synthesis', '证据综合'],
  ['clinical/clinical-data-standards', '临床数据标准'],
  ['clinical/clinical-data-standards/rwe', '真实世界研究'],
  ['clinical/clinical-pharmacology/pgx-pv', '药物基因组学与药物警戒'],
  ['clinical/clinical-trials/design-regulatory', '设计与监管科学'],
  ['clinical/evidence-synthesis', '证据合成'],
  ['clinical/evidence-synthesis/guidelines', '指南与公共卫生'],
  ['clinical/medical-imaging/pathology', '计算病理'],
  ['data-tools/compute', '计算与运行环境'],
  ['data-tools/compute/management', '环境管理'],
  ['data-tools/compute/remote', '远程计算'],
  ['data-tools/compute/setup', '环境搭建'],
  ['data-tools/workspace', '工作区与能力配置'],
  ['data-tools/workspace/guidance', '工作区配置'],
  ['drug-structure/molecular-recognition', '分子识别'],
  ['drug-structure/molecular-recognition/molecular-docking', '分子对接'],
  ['drug-structure/protein-design', '蛋白质表示与设计'],
  ['drug-structure/protein-design/protein-representation', '蛋白表示'],
  ['drug-structure/protein-design/sequence-design', '蛋白序列设计'],
  ['drug-structure/structural-biology', '结构生物学'],
  ['drug-structure/structural-biology/structure-prediction', '结构预测'],
  ['life-sciences/genomics', '基因组学'],
  ['life-sciences/genomics/genome-modeling', '基因组建模'],
  ['life-sciences/single-cell', '单细胞与空间组学'],
  ['life-sciences/single-cell/single-cell-analysis', '单细胞与空间分析'],
  ['life-sciences/single-cell/spatial', '空间组学'],
  ['life-sciences/clinical-genomics', '临床基因组'],
  ['life-sciences/clinical-genomics/variants', '变异解读'],
  ['life-sciences/metagenomics', '宏基因组与微生物组'],
  ['life-sciences/metagenomics/mag', '宏基因组组装'],
  ['life-sciences/proteomics', '蛋白质组与代谢组'],
  ['life-sciences/proteomics/mass-spec', '质谱分析'],
  ['life-sciences/structural-biology/complexes', '复合物结构'],
  ['life-sciences/transcriptomics/bulk-rna', 'bulk RNA 分析'],
  ['life-sciences/tumor-genomics', '肿瘤基因组'],
  ['life-sciences/tumor-genomics/variants', '肿瘤变异'],
  ['methods/biostatistics', '生物统计与因果推断'],
  ['methods/biostatistics/statistical-modeling', '统计建模'],
  ['methods/biostatistics/survival', '生存分析'],
  ['methods/machine-learning', '机器学习'],
  ['methods/machine-learning/modeling', '模型训练与评估']
])

// These two are host capability utilities, not scientific tasks. Keep them in the
// installed catalog, but classify them under workspace guidance instead of an
// "other / pending" bucket.
const presentationOverrides = {
  'self-awareness': {
    name: '科研宿主自检',
    description: '查询当前工作区、会话、项目文件与可用能力，并整理应用诊断信息。',
    subjectId: 'workspace',
    directionId: 'guidance'
  },
  'skill-creator': {
    name: '技能创建器',
    description: '把可复用的科研方法整理成带测试、说明和发布边界的 Skill 包。',
    subjectId: 'workspace',
    directionId: 'guidance'
  },
  proteinmpnn: {
    description: '根据蛋白骨架反推候选氨基酸序列，可选择固定界面残基并生成多温度采样序列。'
  },
  'figure-style': {
    description:
      '统一科研图表的配色、字号、线宽、标注和图例规范，使多张图在论文中保持一致的视觉表达。'
  },
  'scvi-tools': {
    description:
      '执行单细胞数据整合、批次校正、降维与差异分析，并在保留原始计数的前提下完成细胞标签迁移。'
  },
  esmfold2: {
    description: '从蛋白序列预测三维结构，适合快速筛选、批量建模和没有本地 MSA 数据库时的初筛。'
  },
  'fair-esm2': {
    description:
      '提取蛋白序列表示，用于嵌入计算、相似性比较、突变评分和下游模型的特征输入，并保留序列与模型版本信息。'
  },
  'meta-sensitivity-plot': {
    description:
      '生成留一法和敏感性分析图，识别影响合并结论的研究，并展示不同剔除方案下的效应变化。'
  },
  'compute-env-setup': {
    description:
      '为远程计算主机准备可复现的软件环境、依赖版本和激活方式，并记录主机与安装结果供后续任务复用。'
  },
  evo2: {
    description:
      '使用基因组基础模型进行序列评分、变异分析和功能预测，适合在长序列上做候选排序与初步筛选。'
  },
  ligandmpnn: {
    description: '在配体、核酸或金属参与的结合界面中设计蛋白序列，同时保留配体环境与界面约束。'
  },
  'phylogenetic-tree-styler': {
    description: '生成可发表的系统发育树图，显示分支支持度、分类注释和比例尺，并保留建树参数。'
  },
  'retraction-watcher': {
    description: '检查文献的撤稿、更正和关注声明状态，标记证据链风险，便于在引用前完成来源核验。'
  },
  solublempnn: {
    description:
      '面向可溶性表达约束设计蛋白序列，在保持骨架的同时降低聚集倾向，为后续实验筛选提供候选。'
  },
  boltz: {
    description:
      '预测蛋白、核酸与小分子复合物结构，并可评估结合亲和力，适合抗体抗原和蛋白配体场景。'
  },
  'env-management': {
    description: '检查、修复和复用本地或远程计算环境，定位缺失依赖与版本冲突，并避免重复配置。'
  },
  'literature-review': {
    description:
      '检索、筛选并综合多来源文献，整理已确证、存在争议和研究空白的证据，并保留可核查引用。'
  },
  openfold3: {
    description:
      '以可复现的开放流程进行蛋白结构预测，支持单体、复合物和批量结构建模，并保留运行记录。'
  },
  'paper-narrative': {
    description: '把研究问题、结果和证据组织成清晰的论文叙事与章节结构，明确图表在论证中的位置。'
  },
  'clinical-study-info-extractor': {
    description:
      '从文献中提取研究设计、人群、干预、对照、终点和随访信息，整理成可核对的临床研究摘要。'
  },
  'drug-target-evidence-landscape': {
    description: '汇总靶点、疾病、药物和证据方向，生成可追溯的证据缺口图，辅助确定下一步验证问题。'
  },
  'metagenomic-krona-chart': {
    description:
      '生成物种分类层级图和组成汇总，保留参考库、分类置信度和样本来源信息，便于比较不同样本的群落结构。'
  },
  'sequence-alignment': {
    description: '完成核苷酸或蛋白序列比对，输出一致性、缺口和可复现参数，并整理关键差异位点。'
  },
  'bulk-omics-integrative-planner': {
    description:
      '规划转录组、蛋白组、代谢组和临床结局的联合分析、验证路径与样本量要求，明确各层数据的时间与批次对齐方式。'
  },
  'pseudotime-trajectory-viz': {
    description: '构建和展示细胞状态轨迹、分支和关键基因变化，明确推断边界与需要实验验证的节点。'
  },
  scgpt: {
    description: '使用 scGPT 完成单细胞表达建模、细胞注释与表示学习，并保留模型版本和输入数据信息。'
  },
  diffdock: {
    description:
      '在未预设结合口袋的情况下预测小分子在蛋白靶点中的结合姿态，并输出排序后的候选构象。'
  },
  'circos-plot-generator': {
    description:
      '生成染色体、变异和结构变异的环状图，保留轨道定义、颜色映射和数据来源，便于在论文中复核。'
  },
  'single-cell-research-planner': {
    description:
      '规划样本处理、建库、质控、整合、注释、差异分析和验证路径，并明确样本量、批次与统计假设。'
  }
}

const readJson = (file) => JSON.parse(readFileSync(file, 'utf8'))

const loadTsExports = (file) => {
  const source = readFileSync(file, 'utf8')
  const transpiled = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022
    },
    fileName: file
  }).outputText
  const context = { exports: {}, module: { exports: {} } }
  context.exports = context.module.exports
  vm.createContext(context)
  vm.runInContext(transpiled, context, { filename: file })
  return context.module.exports
}

const extractObjectAfter = (source, marker) => {
  const markerIndex = source.indexOf(marker)
  if (markerIndex < 0) return undefined
  const start = source.indexOf('{', markerIndex)
  if (start < 0) return undefined
  let depth = 0
  let quote
  let escaped = false
  let lineComment = false
  let blockComment = false
  for (let index = start; index < source.length; index += 1) {
    const character = source[index]
    const next = source[index + 1]
    if (lineComment) {
      if (character === '\n') lineComment = false
      continue
    }
    if (blockComment) {
      if (character === '*' && next === '/') {
        blockComment = false
        index += 1
      }
      continue
    }
    if (quote) {
      if (escaped) {
        escaped = false
      } else if (character === '\\') {
        escaped = true
      } else if (character === quote) {
        quote = undefined
      }
      continue
    }
    if (character === '/' && next === '/') {
      lineComment = true
      index += 1
      continue
    }
    if (character === '/' && next === '*') {
      blockComment = true
      index += 1
      continue
    }
    if (character === '"' || character === "'" || character === '`') {
      quote = character
      continue
    }
    if (character === '{') depth += 1
    if (character === '}') {
      depth -= 1
      if (depth === 0) return source.slice(start, index + 1)
    }
  }
  throw new Error(`Unclosed object literal after ${marker}`)
}

const readLegacyInstalledMetadata = () => {
  if (!existsSync(resourceCatalogPath)) return {}
  const literal = extractObjectAfter(
    readFileSync(resourceCatalogPath, 'utf8'),
    'export const SOMA_INSTALLED_SKILL_METADATA'
  )
  return literal ? vm.runInNewContext(`(${literal})`) : {}
}

const readExistingGenerated = () => {
  if (!existsSync(generatedPath)) {
    return { presentation: {}, metadata: {}, taxonomy: [] }
  }
  const exports = loadTsExports(generatedPath)
  return {
    presentation: exports.SOMA_OFFICIAL_SKILL_PRESENTATION ?? {},
    metadata: exports.SOMA_OFFICIAL_SKILL_METADATA ?? {},
    taxonomy: exports.SOMA_OFFICIAL_SKILL_TAXONOMY ?? []
  }
}

const labelFor = (kind, domainId, subjectId, directionId) => {
  if (kind === 'direction') {
    return (
      explicitCategoryLabels.get(`${domainId}/${subjectId}/${directionId}`) ??
      explicitCategoryLabels.get(`${domainId}/${directionId}`) ??
      directionId.replaceAll('-', ' ')
    )
  }
  return explicitCategoryLabels.get(`${domainId}/${subjectId}`) ?? subjectId.replaceAll('-', ' ')
}

const directorySize = (directory) => {
  if (!existsSync(directory)) return 0
  let total = 0
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const target = path.join(directory, entry.name)
    if (entry.isDirectory()) total += directorySize(target)
    else if (entry.isFile()) total += statSync(target).size
  }
  return total
}

const unique = (values) => [...new Set(values.filter((value) => value && value.trim()))]

const USER_FACING_INPUT =
  '准备研究实际使用的原始数据、文件或分析结果；格式、参数和样本要求以任务为准。'
const USER_FACING_OUTPUT = '可核对的分析结果、图表或报告；运行后仍需检查结果是否支持结论。'
const GENERIC_INPUTS = new Set([
  '由 SKILL.md 规定的真实研究数据、参数与研究材料；禁止用演示数据冒充结果。',
  '由该技能 SKILL.md 规定的科研数据、文件、序列、参数或研究材料',
  '准备这项研究需要的原始数据或分析结果；具体格式、参数与样本要求会在方法说明中列出。',
  USER_FACING_INPUT
])
const GENERIC_OUTPUTS = new Set([
  '按 SKILL.md 约定生成可核验的研究产物；实际结果必须在运行后检查。',
  USER_FACING_OUTPUT
])
const REQUIREMENT_LABELS = {
  'native-windows': 'Windows 本地运行',
  'native-windows-service': 'Windows 后台服务',
  'native-windows-gpu': 'Windows 本地 GPU 运行',
  'reference-workflow': '参考工作流',
  本地: '本地运行',
  本地离线包: '本地离线运行'
}
const presentRequirement = (value) =>
  REQUIREMENT_LABELS[String(value).toLowerCase()] ??
  (value === '依赖见 SKILL.md'
    ? '具体运行依赖会在启动任务时检查'
    : value === '运行环境待核验' || value === 'unverified'
      ? '运行环境会在启动任务时检查'
      : value === '包内容待核验'
        ? '运行依赖会在启动任务时检查'
        : value)
const presentSkillMetadata = (metadata) => ({
  ...metadata,
  input: GENERIC_INPUTS.has(metadata.input) ? USER_FACING_INPUT : metadata.input,
  output: GENERIC_OUTPUTS.has(metadata.output) ? USER_FACING_OUTPUT : metadata.output,
  requirements: unique((metadata.requirements ?? []).map(presentRequirement))
})

const presentRiskNote = (note) =>
  note
    .replaceAll('尚未在 Windows 实机执行验证。', '')
    .replaceAll('尚未在 Windows 实机执行验证；', '')
    .replaceAll('运行时状态以安装后的实机检查为准。', '')
    .replaceAll('Windows 运行边界尚未验证。', '')
    .replaceAll('Windows 可用性有条件，运行前必须检查依赖。', '部分能力需要额外运行依赖。')
    .replaceAll(
      '上游标明不支持 Windows，仅可作为参考或需 WSL/Linux。',
      '需要 WSL 或 Linux 运行环境。'
    )
    .replaceAll('已有上游工作流通过记录，仍需在 Windows 端复核。', '')
    .replaceAll('尚未完成端到端科研工作流验证。', '')
    .replaceAll('Windows 原生可用性有静态来源标记。', '')
    .replaceAll('Windows 仅条件可用；', '部分能力需要额外运行依赖；')
    .replaceAll('上游技能未声明许可；', '使用时请遵守上游项目许可；')
    .replaceAll('许可尚未完成复核；', '')
    .replaceAll('运行环境待核验', '运行环境见技能说明')
    .trim() || '结果需结合真实研究数据与任务运行记录核验。'

const metadataFromSkill = (skill) => {
  const skillDirectory = path.join(root, 'resources/skills', skill.id)
  const provenancePath = path.join(skillDirectory, 'PROVENANCE.json')
  const provenance = existsSync(provenancePath) ? readJson(provenancePath) : undefined
  const compatibility = provenance?.runtimeClass ?? 'unverified'
  const windows = provenance?.windowsNativeAvailable ?? 'unverified'
  const dependencies = unique([
    ...(provenance?.dependencies?.requirements ?? []),
    ...(provenance?.dependencies?.pythonImports ?? []).slice(0, 5)
  ]).slice(0, 6)
  const risky =
    windows === 'no' ||
    windows === 'conditional' ||
    /gpu|wsl|linux|physical|hardware/i.test(compatibility)
  const clinicalBoundary = /clinical|patient|diagnos|treatment|clinical-/i.test(
    `${skill.id} ${skill.name} ${skill.description}`
  )
  const workflowVerified = provenance?.verification?.workflowPassed === true
  const riskNoteParts = [
    clinicalBoundary ? '存在临床边界，不用于患者诊疗。' : '',
    workflowVerified
      ? '已有上游工作流通过记录，仍需在 Windows 端复核。'
      : '尚未完成端到端科研工作流验证。',
    windows === 'no'
      ? '上游标明不支持 Windows，仅可作为参考或需 WSL/Linux。'
      : windows === 'conditional'
        ? 'Windows 可用性有条件，运行前必须检查依赖。'
        : windows === 'unverified'
          ? 'Windows 运行边界尚未验证。'
          : 'Windows 原生可用性有静态来源标记。'
  ].filter(Boolean)
  return {
    input: USER_FACING_INPUT,
    output: USER_FACING_OUTPUT,
    requirements: unique([
      compatibility === 'unverified' ? '运行环境待核验' : compatibility,
      dependencies.length > 0
        ? `依赖：${dependencies.join('、')}`
        : '具体运行依赖会在启动任务时检查',
      directorySize(skillDirectory) > 0 ? '本地离线包' : '包内容待核验'
    ]),
    riskLevel: risky ? 'high' : 'medium',
    riskNote: presentRiskNote(riskNoteParts.join(''))
  }
}

const manifest = readJson(manifestPath)
const allSkills = readJson(allSkillsPath)
if (!Array.isArray(manifest.skills) || manifest.skills.length === 0) {
  throw new Error('resources/skills/manifest.json contains no skills')
}

const existing = readExistingGenerated()
const legacyMetadata = readLegacyInstalledMetadata()
const evidenceLevelById = new Map(
  allSkills.skills.map((skill) => [skill.id, skill.evidenceLevel ?? 'E0-unverified'])
)
const presentations = {}
const metadata = {}
const taxonomyLabels = new Map()
const internalSkillIds = manifest.skills
  .filter((skill) => skill.exposure === 'internal')
  .map((skill) => skill.id)

for (const taxonomy of existing.taxonomy ?? []) {
  for (const subject of taxonomy.subjects ?? []) {
    taxonomyLabels.set(`${taxonomy.id}/${subject.id}`, subject.label)
    for (const direction of subject.directions ?? []) {
      taxonomyLabels.set(`${taxonomy.id}/${subject.id}/${direction.id}`, direction.label)
    }
  }
}

for (const skill of manifest.skills) {
  const override = presentationOverrides[skill.id]
  const previous = existing.presentation[skill.id]
  const domainId = previous?.domainId ?? skill.domainId
  if (!domainOrder.includes(domainId)) {
    throw new Error(`Unknown domainId ${domainId} for ${skill.id}`)
  }
  const subjectId = override?.subjectId ?? previous?.subjectId ?? skill.subjectId
  const directionId = override?.directionId ?? previous?.directionId ?? skill.directionId
  presentations[skill.id] = {
    name: override?.name ?? previous?.name ?? skill.name,
    description: override?.description ?? previous?.description ?? skill.description,
    domainId,
    subjectId,
    directionId,
    aliases: unique([skill.id, skill.name, ...(previous?.aliases ?? [])])
  }
  const previousMetadata = previous && existing.metadata[skill.id]
  const installedMetadata = legacyMetadata[skill.id]
  const selectedMetadata = previousMetadata ?? installedMetadata ?? metadataFromSkill(skill)
  metadata[skill.id] = {
    ...presentSkillMetadata(selectedMetadata),
    evidenceLevel: String(evidenceLevelById.get(skill.id) ?? 'E0-unverified'),
    riskNote: presentRiskNote(selectedMetadata.riskNote)
  }
}

const taxonomyByDomain = new Map()
for (const presentation of Object.values(presentations)) {
  const domain = taxonomyByDomain.get(presentation.domainId) ?? new Map()
  taxonomyByDomain.set(presentation.domainId, domain)
  const subject = domain.get(presentation.subjectId) ?? new Map()
  domain.set(presentation.subjectId, subject)
  subject.set(presentation.directionId, true)
}

const taxonomy = domainOrder
  .filter((domainId) => taxonomyByDomain.has(domainId))
  .map((domainId) => ({
    id: domainId,
    subjects: [...taxonomyByDomain.get(domainId).entries()]
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([subjectId, directions]) => ({
        id: subjectId,
        label:
          explicitCategoryLabels.get(`${domainId}/${subjectId}`) ??
          taxonomyLabels.get(`${domainId}/${subjectId}`) ??
          labelFor('subject', domainId, subjectId),
        directions: [...directions.keys()]
          .sort((left, right) => left.localeCompare(right))
          .map((directionId) => ({
            id: directionId,
            label:
              explicitCategoryLabels.get(`${domainId}/${subjectId}/${directionId}`) ??
              taxonomyLabels.get(`${domainId}/${subjectId}/${directionId}`) ??
              labelFor('direction', domainId, subjectId, directionId)
          }))
      }))
  }))

if (Object.keys(presentations).length !== manifest.skills.length) {
  throw new Error('Presentation count does not match manifest')
}

const output = `import type { SomaMarketplaceSkillCatalog } from './soma-marketplace-catalog.types'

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

export const SOMA_OFFICIAL_SKILL_PRESENTATION: Readonly<Record<string, SomaOfficialSkillPresentation>> = ${JSON.stringify(presentations, null, 2)}

export const SOMA_OFFICIAL_SKILL_METADATA: Readonly<Record<string, SomaOfficialSkillMetadata>> = ${JSON.stringify(metadata, null, 2)}

export const SOMA_OFFICIAL_SKILL_INTERNAL_IDS = ${JSON.stringify(internalSkillIds, null, 2)} as const

export const SOMA_OFFICIAL_SKILL_TAXONOMY = ${JSON.stringify(taxonomy, null, 2)} as const satisfies SomaMarketplaceSkillCatalog['taxonomy']
`
const namesOutput = `export const SOMA_OFFICIAL_SKILL_NAMES: Readonly<Record<string, string>> = ${JSON.stringify(
  Object.fromEntries(
    Object.entries(presentations).map(([id, presentation]) => [id, presentation.name])
  ),
  null,
  2
)}\n`

if (checkOnly) {
  if (!existsSync(generatedPath) || readFileSync(generatedPath, 'utf8') !== output) {
    console.error('Official skill catalog is stale. Run npm run generate:soma-official-skills.')
    process.exitCode = 1
  } else if (!existsSync(namesPath) || readFileSync(namesPath, 'utf8') !== namesOutput) {
    console.error('Official skill names are stale. Run npm run generate:soma-official-skills.')
    process.exitCode = 1
  } else {
    console.log(
      `Official skill catalog is current: ${manifest.skills.length} skills, ${taxonomy.length} domains.`
    )
  }
} else {
  writeFileSync(generatedPath, output)
  writeFileSync(namesPath, namesOutput)
  console.log(
    `Wrote ${path.relative(root, generatedPath)}: ${manifest.skills.length} skills, ${taxonomy.length} domains.`
  )
  console.log(`Wrote ${path.relative(root, namesPath)}: ${manifest.skills.length} names.`)
}
