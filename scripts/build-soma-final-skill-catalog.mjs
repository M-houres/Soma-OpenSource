#!/usr/bin/env node
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import yaml from 'js-yaml'
import { CATEGORIES, GROUPS, taxonomyGroupFor } from './soma-skill-taxonomy.mjs'

const root = path.resolve(import.meta.dirname, '..')
const dateTag = '20261115'
const ledgerPath = path.join(root, 'docs', 'audit', `soma-codar-master-ledger-${dateTag}.csv`)
const outRoot = path.join(root, 'resources', 'cloud-skills')
const renameMapPath = path.join(outRoot, 'skill-id-renames.json')
const renameEntries = JSON.parse(fs.readFileSync(renameMapPath, 'utf8'))
const check = process.argv.includes('--check')
const stagingRoot = path.join(root, 'resources', `.cloud-skills-staging-${process.pid}`)
const writeRoot = check ? outRoot : stagingRoot
const packagesRoot = path.join(writeRoot, 'packages')
const registryPath = path.join(root, 'docs', 'audit', `soma-final-skill-registry-${dateTag}.csv`)
const groupsCsvPath = path.join(root, 'docs', 'audit', `soma-final-skill-groups-${dateTag}.csv`)
const CLOUD_SOURCE = 'soma-import'
const CLOUD_IMPORT_KIND = 'soma-import'
const sourceRootArgument = process.argv.find((argument) => argument.startsWith('--source-root='))
const sourceRootValue =
  sourceRootArgument?.slice('--source-root='.length) || process.env.SOMA_CODAR_SOURCE_ROOT || ''
const sourceOverrideRoot = sourceRootValue ? path.resolve(sourceRootValue) : ''
process.on('exit', () => {
  if (!check) fs.rmSync(stagingRoot, { recursive: true, force: true })
})

const displayNameOverrides = new Map([
  ['19-forensic-genomics-ancestry-snp', '祖先 SNP 分析'],
  ['19-forensic-genomics-ibd-analysis', 'IBD 亲缘分析'],
  ['19-forensic-genomics-identity-snp', '身份 SNP 分析'],
  ['19-forensic-genomics-kinship-analysis', '亲缘关系分析'],
  ['19-forensic-genomics-mixture-analysis', '混合样本分析'],
  ['19-forensic-genomics-mtdna-haplogroup', '线粒体单倍群分析'],
  ['19-forensic-genomics-str-genotyping', 'STR 分型'],
  ['19-forensic-genomics-vntr-profiling', 'VNTR 谱型分析'],
  ['19-forensic-genomics-y-snp', 'Y-SNP 谱系分析'],
  ['19-forensic-genomics-y-str', 'Y-STR 单倍型分析']
])

const descriptionOverrides = new Map([
  [
    'md-to-docx',
    '把 Markdown、图片和结构化内容转换为排版规范的 Word 文档，适合论文草稿、报告与交付材料。'
  ],
  [
    'ppt-reader',
    '读取本地 PowerPoint 演示文稿，提取幻灯片文字、表格和演讲者备注，并在可用时渲染页面进行检查。'
  ],
  [
    'docx-equation-processor',
    '保护并编辑 Word 中的 OMML、MathType 与 LaTeX 公式，处理编号、引用和公式密集型学术文档。'
  ]
])

const displayedName = (row) => displayNameOverrides.get(row.source_id) ?? row.display_name
const presentedDescription = (row) => descriptionOverrides.get(row.source_id) ?? row.description

const groups = GROUPS.map((group, index) => ({
  id: group.id,
  name: group.name,
  description: group.description,
  category: CATEGORIES.find((category) => category.id === group.category).name,
  index,
  keywords: group.keywords ?? []
}))

const groupByName = new Map(groups.map((group) => [group.name, group]))
const groupOrder = new Map(groups.map((group) => [group.name, group.index]))
const categoryOrder = new Map(
  CATEGORIES.map((category) => category.name).map((name, index) => [name, index])
)

const baseSkillGroups = {
  alphafold2: '结构生物学与分子动力学',
  boltz: '结构生物学与分子动力学',
  borzoi: '基因组学与演化',
  chai1: '结构生物学与分子动力学',
  diffdock: '药物化学与虚拟筛选',
  esmfold2: '结构生物学与分子动力学',
  evo2: '基因组学与演化',
  'fair-esm2': '结构生物学与分子动力学',
  ligandmpnn: '结构生物学与分子动力学',
  openfold3: '结构生物学与分子动力学',
  proteinmpnn: '结构生物学与分子动力学',
  scgpt: '单细胞组学',
  'scvi-tools': '单细胞组学',
  solublempnn: '结构生物学与分子动力学',
  'indication-dossier': '文献检索与证据综合',
  'literature-review': '文献检索与证据综合',
  'env-management': '科研计算与数据工程',
  'compute-env-setup': '科研计算与数据工程',
  'remote-compute-ssh': '科研计算与数据工程',
  customize: '科研计算与数据工程',
  'figure-composer': '学术写作与投稿传播',
  'figure-style': '学术写作与投稿传播',
  'paper-narrative': '学术写作与投稿传播',
  'self-awareness': '科研计算与数据工程',
  'skill-creator': '科研计算与数据工程'
}

const generalCodarGroups = {
  'public-omics-study-design-report': '科研计算与数据工程',
  'machine-learning-evaluation': '科研计算与数据工程',
  'data-processing-tables': '科研计算与数据工程',
  'infrastructure-workflows': '科研计算与数据工程',
  'scientific-visualization-reporting': '科研计算与数据工程',
  'software-engineering-testing': '科研计算与数据工程',
  'data-privacy-deidentification': '科研计算与数据工程',
  'scientific-problem-hypothesis': '科研计算与数据工程',
  'evidence-validation': '文献检索与证据综合',
  'clinical-trial-workflows': '临床试验设计与监管',
  'clinical-statistics-survival': '临床统计与预测建模',
  'clinical-research-reporting': '临床统计与预测建模',
  shap: '临床统计与预测建模',
  'data-file-format-integrity': '科研计算与数据工程',
  'experiment-protocol-design': '实验方法与实验室自动化',
  'scientific-database-access': '文献检索与证据综合',
  'biomedical-knowledge-graph-rag': '文献检索与证据综合',
  'bioinformatics-agent-reliability-evaluation': '科研计算与数据工程',
  'instrument-data-standardization': '实验方法与实验室自动化',
  'output-fidelity-lock': '科研计算与数据工程',
  'biomedical-result-drift-audit': '科研计算与数据工程',
  'stats-exploratory-analysis': '科研计算与数据工程',
  'image-painter': '学术写作与投稿传播',
  'literature-evidence-writing': '文献检索与证据综合',
  'omics-negative-control-calibration': '科研计算与数据工程',
  'api-external-integration': '科研计算与数据工程',
  xlsx: '学术写作与投稿传播',
  'md-to-docx': '学术写作与投稿传播',
  'mcp-tool-operations': '科研计算与数据工程',
  'nfcore-datasync': '科研计算与数据工程',
  'nfcore-deepmodeloptim': '科研计算与数据工程',
  'nfcore-demo': '科研计算与数据工程',
  'nfcore-fetchngs': '科研计算与数据工程',
  'nfcore-provenancereport': '科研计算与数据工程',
  'nfcore-references': '科研计算与数据工程',
  'nfcore-seqsubmit': '科研计算与数据工程',
  'nfcore-catalog': '科研计算与数据工程',
  pdf: '学术写作与投稿传播',
  'ppt-builder': '学术写作与投稿传播',
  'ppt-reader': '学术写作与投稿传播',
  'docx-equation-processor': '学术写作与投稿传播',
  docx: '学术写作与投稿传播'
}

const foundationModelGroups = {
  'plant-long-context-genome-modeling': '基因组学与演化',
  '21-biological-foundation-models-b01-t03': '基因组学与演化',
  esm: '结构生物学与分子动力学',
  'codar-biological-foundation-models-skill-0533dcdf1534': '结构生物学与分子动力学',
  '21-biological-foundation-models-b04-t01': '单细胞组学',
  '21-biological-foundation-models-nicheformer': '空间组学',
  'microbiology-foundation-model': '宏基因组与微生物组',
  'waypoint-bio': '宏基因组与微生物组',
  'ml-biomedical-time-series': '科研计算与数据工程'
}

const codarPackageGroups = {
  '01 基因组学': '基因组学与演化',
  '02 群体遗传学': '群体遗传与遗传因果',
  '03 表观基因组学': '表观基因组与基因调控',
  '04 转录组学': '转录组学',
  '05 单细胞与虚拟细胞': '单细胞组学',
  '06 空间组学': '空间组学',
  '07 蛋白质组学': '蛋白质组学',
  '08 代谢组学': '代谢组与脂质组学',
  '09 宏基因组与微生物组': '宏基因组与微生物组',
  '10 多组学整合': '多组学与系统生物学',
  '11 网络与系统生物学': '多组学与系统生物学',
  '12 结构生物学': '结构生物学与分子动力学',
  '13 临床基因组学': '临床基因组与精准医学',
  '14 肿瘤基因组学': '肿瘤基因组与液体活检',
  '15 液体活检': '肿瘤基因组与液体活检',
  '16 免疫组学': '免疫组学',
  '17 药物基因组学': '临床药理学与药物警戒',
  '18 精准医学': '临床基因组与精准医学',
  '19 法医基因组学': '法医与身份基因组',
  '20 AI医学影像': '医学影像与计算病理',
  '21 生物基础模型': '科研计算与数据工程',
  '22 AI药物发现': '药物化学与虚拟筛选',
  '26 合成生物学': '合成生物学与基因编辑',
  '27 衰老与长寿生物学': '衰老与长寿'
}

const tumorSpecificLocalIds = new Set([
  'bio-cfdna-preprocessing',
  'bio-clinical-msi-detection',
  'bio-cnv-focal-ecdna',
  'bio-cnv-hrd-scoring',
  'bio-cnv-subclonal',
  'bio-cnv-recurrent-drivers'
])

const microbiomeRegex =
  /microbiome|metagenom|microbial|16s|amr|taxonomy|community|metaphlan|kraken|scikit-bio|微生物|宏基因|菌群|菌株|细菌|真菌|扩增子|耐药/i
const immunologyRegex =
  /immun|tcr|bcr|cibersort|estimate-immune|ssgsea|mhc|hla|epitope|neoantigen|免疫/i
const metabolomeRegex = /metabol|13c-metabolic|nmrglue|lipid|代谢|脂质/i
const spatialRegex = /spatial|空间/i
const singleCellRegex =
  /single-cell|scrna|anndata|pseudotime|trajectory|cell-communication|cell_type|cell-type|scvi|scgpt|单细胞|拟时序/i
const syntheticRegex =
  /synthetic|crispr|gene-editing|genome-engineering|grna|hdr|prime-editing|base-editing|off-target|editing|合成|基因编辑|碱基编辑/i

function parseCsv(text) {
  const rows = []
  let row = []
  let field = ''
  let quoted = false
  const input = text.replace(/^\uFEFF/, '')
  for (let index = 0; index < input.length; index += 1) {
    const char = input[index]
    if (quoted) {
      if (char === '"' && input[index + 1] === '"') {
        field += '"'
        index += 1
      } else if (char === '"') quoted = false
      else field += char
      continue
    }
    if (char === '"') quoted = true
    else if (char === ',') {
      row.push(field)
      field = ''
    } else if (char === '\n') {
      row.push(field.replace(/\r$/, ''))
      if (row.some((value) => value !== '')) rows.push(row)
      row = []
      field = ''
    } else field += char
  }
  if (field !== '' || row.length > 0) {
    row.push(field.replace(/\r$/, ''))
    if (row.some((value) => value !== '')) rows.push(row)
  }
  const [header, ...data] = rows
  return data.map((values) =>
    Object.fromEntries(header.map((key, index) => [key, values[index] ?? '']))
  )
}

const csvEscape = (value) => {
  const text = String(value ?? '')
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
}
// The provenance ledger remains the historical record. The open-source decision manifest is the
// later, explicit owner decision that turns the owned Soma-Proprietary inventory into Apache-2.0.
const openSourceLicenseDecisionPath = path.join(
  root,
  'docs',
  'open-source',
  'skill-license-decisions-20261231.csv'
)
const openSourceLicenseDecisions = fs.existsSync(openSourceLicenseDecisionPath)
  ? new Map(
      parseCsv(fs.readFileSync(openSourceLicenseDecisionPath, 'utf8')).map((row) => [
        row.skillId,
        row.licenseAfter
      ])
    )
  : new Map()
const resolvedLicense = (row) => {
  const ledgerLicense = row.license_kind || row.license_declared || 'UNKNOWN'
  return openSourceLicenseDecisions.get(row._skillId ?? row.source_id) ?? ledgerLicense
}
const assert = (condition, message) => {
  if (!condition) throw new Error(message)
}
assert(Array.isArray(renameEntries), 'skill-id-renames.json must contain an array')
assert(
  renameEntries.length === 122,
  `Expected 122 approved Skill renames, got ${renameEntries.length}`
)
const renameByOldId = new Map()
const renameByNewId = new Map()
for (const entry of renameEntries) {
  assert(entry?.oldId && entry?.newId, 'Every Skill rename must include oldId and newId')
  assert(!renameByOldId.has(entry.oldId), `Duplicate old Skill ID in rename map: ${entry.oldId}`)
  assert(!renameByNewId.has(entry.newId), `Duplicate new Skill ID in rename map: ${entry.newId}`)
  assert(
    !entry.newId.startsWith('codar-'),
    `Approved Skill ID must not start with codar-: ${entry.newId}`
  )
  renameByOldId.set(entry.oldId, entry)
  renameByNewId.set(entry.newId, entry)
}
const readSkill = (sourcePath) => {
  const file = path.join(sourcePath, 'SKILL.md')
  return fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : ''
}
const loadExistingCloudPackages = () => {
  const catalogFile = path.join(outRoot, 'all-skills.json')
  if (!fs.existsSync(catalogFile)) return new Map()
  const catalog = JSON.parse(fs.readFileSync(catalogFile, 'utf8'))
  const packageRoot = path.join(outRoot, 'packages')
  const relocatedPackages = new Map()
  if (fs.existsSync(packageRoot)) {
    for (const groupEntry of fs.readdirSync(packageRoot, { withFileTypes: true })) {
      if (!groupEntry.isDirectory()) continue
      const groupPath = path.join(packageRoot, groupEntry.name)
      for (const packageEntry of fs.readdirSync(groupPath, { withFileTypes: true })) {
        if (packageEntry.isDirectory())
          relocatedPackages.set(packageEntry.name, path.join(groupPath, packageEntry.name))
      }
    }
  }
  const packages = new Map()
  for (const skill of catalog.skills ?? []) {
    if (skill.source === 'soma-local' || !skill.packagePath) continue
    const recordedPath = path.join(root, skill.packagePath)
    // Group moves are presentation-only. Resolve the recorded basename to its new group
    // directory so a catalog rebuild never depends on the previous layout still existing.
    const packagePath = fs.existsSync(recordedPath)
      ? recordedPath
      : (relocatedPackages.get(path.basename(skill.packagePath)) ?? recordedPath)
    for (const key of [skill.id, skill.sourceId, skill.legacyId]) {
      if (key) packages.set(key, packagePath)
    }
  }
  return packages
}
const existingCloudPackages = loadExistingCloudPackages()
const resolveSourcePath = (row) => {
  if (fs.existsSync(path.join(row.source_path, 'SKILL.md'))) return row.source_path
  if (row.scope === 'codar' && sourceOverrideRoot) {
    const normalized = path.normalize(row.source_path)
    const marker = `${path.sep}${row.source_package}${path.sep}`
    const markerIndex = normalized.lastIndexOf(marker)
    if (markerIndex >= 0) {
      const suffix = normalized.slice(markerIndex + marker.length)
      const candidate = path.join(sourceOverrideRoot, row.source_package, suffix)
      if (fs.existsSync(path.join(candidate, 'SKILL.md'))) return candidate
    }
  }
  const fallback = existingCloudPackages.get(row.source_id)
  if (fallback && fs.existsSync(path.join(fallback, 'SKILL.md'))) return fallback
  return ''
}
const stripFrontmatter = (text) => {
  if (!text.startsWith('---')) return text
  const end = text.indexOf('\n---', 3)
  return end < 0 ? text : text.slice(end + 4).replace(/^\r?\n+/, '')
}
const stripGeneratedHeader = (text) =>
  text.replace(/^# [^\n]*\r?\n\r?\n> Soma 云市场技能 · SOMA-SK-\d{4} · [^\n]*\r?\n\r?\n/u, '')
const stripLeadingHeading = (text) => text.replace(/^# [^\n]*\r?\n(?:\r?\n)?/u, '')
const yamlValue = (value) => JSON.stringify(String(value ?? ''))
const yamlList = (values) => `[${values.map((value) => yamlValue(value)).join(', ')}]`
const slug = (value) => {
  const text = String(value ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
  return (
    text ||
    `skill-${createHash('sha256')
      .update(String(value ?? ''))
      .digest('hex')
      .slice(0, 12)}`
  )
}
const normalizeId = (value) => slug(value)
const normalizeName = (value) =>
  String(value ?? '')
    .toLowerCase()
    .replace(/[\s\-_/（）()【】[\]：:，,。.\u3000]/g, '')
    .replace(/(流程|路由|技能|工具|分析)$/g, '')
const sha256 = (text) => createHash('sha256').update(text).digest('hex')
const phaseFor = (text) => {
  if (/质控|质量评估|质量校验|check|validate quality/i.test(text)) return 'qc'
  if (/下载|获取|检索|预处理|比对|组装|注释|fetch|download|align|assemble|annotat/i.test(text))
    return 'acquire'
  if (/验证|外部验证|benchmark|校准/i.test(text)) return 'validate'
  if (/报告|写作|解释|解读|结论|report|writing/i.test(text)) return 'report'
  return 'analyze'
}
const runtimeFor = (row) => {
  if (row.source_id.startsWith('nfcore-')) return 'nextflow'
  if (Number(row.python_count) > 0) return 'python'
  if (Number(row.r_count) > 0) return 'R'
  if (Number(row.shell_count) > 0) return 'shell'
  return 'reference'
}
const copySkillFiles = (source, target) => {
  fs.mkdirSync(target, { recursive: true })
  for (const entry of fs.readdirSync(source, { withFileTypes: true })) {
    const from = path.join(source, entry.name)
    const to = path.join(target, entry.name)
    if (entry.isDirectory()) copySkillFiles(from, to)
    else if (entry.isFile() && entry.name !== 'SKILL.md') fs.copyFileSync(from, to)
  }
}

const rows = parseCsv(fs.readFileSync(ledgerPath, 'utf8'))
assert(rows.length === 1126, `Expected 1126 ledger rows, got ${rows.length}`)
for (const row of rows) {
  row._sourcePath = resolveSourcePath(row)
  row._text = row._sourcePath ? readSkill(row._sourcePath) : ''
  row._contentHash = row._text ? sha256(row._text) : ''
  // Provenance hashes must not change when display metadata (catalog number, group) is
  // regenerated: hash the Skill body instead of the generated frontmatter/header.
  row._provenanceHash = row._text
    ? sha256(stripLeadingHeading(stripGeneratedHeader(stripFrontmatter(row._text))).trim())
    : ''
  row._normalizedId = normalizeId(row.source_id)
  row._normalizedName = normalizeName(row.display_name)
}

const parent = rows.map((_, index) => index)
const find = (index) => {
  let current = index
  while (parent[current] !== current) {
    parent[current] = parent[parent[current]]
    current = parent[current]
  }
  return current
}
const union = (left, right) => {
  const a = find(left)
  const b = find(right)
  if (a !== b) parent[b] = a
}
const keyIndex = new Map()
const addKey = (key, index) => {
  if (!key) return
  if (keyIndex.has(key)) union(keyIndex.get(key), index)
  else keyIndex.set(key, index)
}
const rowIndexBySource = new Map()
for (let index = 0; index < rows.length; index += 1) {
  const row = rows[index]
  if (row.scope === 'soma-local') rowIndexBySource.set(row.source_id, index)
}
const rowIndexByScopedSource = new Map()
for (let index = 0; index < rows.length; index += 1) {
  const row = rows[index]
  rowIndexByScopedSource.set(`${row.scope}\u0000${row.source_id}`, index)
}
const semanticMerges = {
  '05-single-cell-virtual-cell-b09-t01': 'bio-crispr-screens-perturb-seq-analysis',
  '10-multi-omics-integration-mofa': 'bio-multi-omics-integration-mofa-integration',
  'off-target-prediction-off-target-scaffold': 'bio-genome-engineering-off-target-prediction',
  'clinical-research-reporting': 'clinical-reports',
  '02-population-genetics-two-sample-mr': 'mendelian-randomisation',
  'tumor-fraction-estimation': 'bio-tumor-fraction-estimation',
  'codar-synthetic-biology-skill-aa8b0eefe745': 'primer-design',
  'codar-ai-medical-imaging-skill-bbb969059ebe': 'bids',
  'ctdna-mutation-detection-scaffold-replace': 'bio-liquid-biopsy-ctdna-mutation-detection',
  '06-spatial-omics-cell2location': 'bio-spatial-transcriptomics-spatial-deconvolution',
  '21-biological-foundation-models-b04-t01': 'scgpt',
  'codar-synthetic-biology-skill-c8a1977f5d35': 'bio-crispr-screens-library-design',
  'codar-ai-drug-discovery-skill-cb96c8abc0b1': 'bio-chemo-pharmacophore',
  'codar-immunomics-skill-a8af8b7447e9': 'bio-flow-gating',
  '06-spatial-omics-spatial-microenvironment': 'bio-spatial-transcriptomics-spatial-communication',
  '03-epigenomics-dmr-identification': 'bio-methylation-analysis-dmr-detection',
  '03-epigenomics-enhancer-gene-association': 'bio-atac-seq-enhancer-gene-linking',
  '04-transcriptomics-alternative-splicing': 'bio-alternative-splicing-differential-splicing',
  '10-multi-omics-integration-omics-network-fusion':
    'bio-multi-omics-integration-similarity-network',
  '01-genome-sv-detection': 'bio-variant-structural-calling',
  'codar-metagenomics-microbiome-skill-68ff7cd5f267': 'bio-microbiome-differential-abundance',
  'codar-biological-foundation-models-skill-0533dcdf1534': 'esm',
  '21-biological-foundation-models-b01-t03': 'evo2',
  '05-single-cell-virtual-cell-b01-t01': 'bio-single-cell-preprocessing',
  '09-metagenomics-humann': 'bio-metagenomics-functional-profiling'
}
for (const [codarId, localId] of Object.entries(semanticMerges)) {
  const codarIndex = rowIndexByScopedSource.get(`codar\u0000${codarId}`)
  const localIndex = rowIndexBySource.get(localId)
  assert(codarIndex !== undefined, `Semantic merge references missing Codar Skill: ${codarId}`)
  assert(localIndex !== undefined, `Semantic merge references missing Soma Skill: ${localId}`)
  rows[codarIndex]._mergeReason = 'semantic-duplicate'
  union(codarIndex, localIndex)
}
const duplicateStatuses = new Set(['exact-id', 'exact-name', 'semantic-duplicate'])
for (let index = 0; index < rows.length; index += 1) {
  const row = rows[index]
  addKey(`id:${row._normalizedId}`, index)
  if (row._contentHash) addKey(`hash:${row._contentHash}`, index)
  if (!duplicateStatuses.has(row.duplicate_status)) continue
  const canonicalIndex = rowIndexBySource.get(row.canonical_id)
  if (canonicalIndex !== undefined && canonicalIndex !== index) union(index, canonicalIndex)
  const duplicateIndex = rowIndexBySource.get(row.duplicate_of)
  if (duplicateIndex !== undefined && duplicateIndex !== index) union(index, duplicateIndex)
}

const clusters = new Map()
for (let index = 0; index < rows.length; index += 1) {
  const rootIndex = find(index)
  if (!clusters.has(rootIndex)) clusters.set(rootIndex, [])
  clusters.get(rootIndex).push(index)
}

const score = (row) => {
  let value = Number(row.skill_md_bytes) + String(row.description ?? '').length * 5
  value += Number(row.script_count) * 100000
  value += Number(row.reference_file_count) * 20000
  value += Number(row.test_file_count) * 50000
  if (row.scope === 'soma-local') value += 1_000_000_000
  if (row.duplicate_status === 'unique') value += 1000
  if (row.thin_text === 'true') value -= 5000
  return value
}

const canonicalClusters = []
const suppressedRows = []
for (const indices of clusters.values()) {
  const members = indices.map((index) => rows[index]).sort((a, b) => score(b) - score(a))
  const canonical = members[0]
  canonical._canonical = true
  for (const member of members) member._resolvedCanonical = canonical
  canonicalClusters.push(canonical)
  for (const member of members.slice(1)) {
    member._canonical = false
    suppressedRows.push(member)
  }
}

// A blocked upstream licence must never become a published cloud package. Keep the row in the
// ledger and manifest as quarantine evidence, but exclude it from catalog numbering, grouping and
// installable output. The current blocked set is the three Anthropic-proprietary office skills.
const blockedCanonicalRows = canonicalClusters.filter(
  (row) =>
    row.scope === 'codar' &&
    (row.license_clearance === 'blocked' || row.commercial_status === 'blocked')
)
const canonicalRows = canonicalClusters.filter((row) => !blockedCanonicalRows.includes(row))
const quarantinedRows = blockedCanonicalRows.map((row) => ({
  sourceId: row.source_id,
  name: row.display_name,
  licenseKind: row.license_kind,
  licenseClearance: row.license_clearance,
  commercialStatus: row.commercial_status,
  sourceHash: row._provenanceHash,
  reason: 'license-blocked'
}))
assert(
  suppressedRows.every((row) => !blockedCanonicalRows.includes(row._resolvedCanonical)),
  'A suppressed duplicate still references a license-blocked canonical Skill'
)

canonicalRows.sort((a, b) => {
  if (a.scope !== b.scope) return a.scope === 'soma-local' ? -1 : 1
  return score(b) - score(a) || a.source_id.localeCompare(b.source_id)
})
const usedIds = new Map()
for (const row of canonicalRows) {
  const approvedRename = row.scope === 'codar' ? renameByOldId.get(row.source_id) : undefined
  let skillId
  if (row.scope === 'soma-local') skillId = row.source_id
  else if (approvedRename) skillId = approvedRename.newId
  else skillId = slug(row.source_id)
  if (usedIds.has(skillId)) {
    throw new Error(
      `Canonical Skill ID collision: ${row.source_id} and ${usedIds.get(skillId)} both resolve to ${skillId}`
    )
  }
  assert(!skillId.startsWith('codar-'), `Generated Skill ID must not start with codar-: ${skillId}`)
  row._skillId = skillId
  row._sourceId = row.scope === 'soma-local' ? row.source_id : skillId
  if (approvedRename) row._legacyId = approvedRename.oldId
  usedIds.set(skillId, row.source_id)
}

const localGroup = (row) => {
  if (row.current_package === '科研基础包')
    return baseSkillGroups[row.source_id] ?? '科研计算与数据工程'
  if (tumorSpecificLocalIds.has(row.source_id)) return '肿瘤基因组与液体活检'
  const text = `${row.source_id} ${row.display_name} ${row.description}`.toLowerCase()
  switch (row.current_package) {
    case '临床基因组与精准医学':
      return '临床基因组与精准医学'
    case '转录组与单细胞空间组学':
      if (spatialRegex.test(text)) return '空间组学'
      if (singleCellRegex.test(text)) return '单细胞组学'
      return '转录组学'
    case '基因组、演化与合成生物学':
      return syntheticRegex.test(text) ? '合成生物学与基因编辑' : '基因组学与演化'
    case '蛋白组、代谢组与微生物组':
      if (microbiomeRegex.test(text)) return '宏基因组与微生物组'
      if (immunologyRegex.test(text)) return '免疫组学'
      if (metabolomeRegex.test(text)) return '代谢组与脂质组学'
      return '蛋白质组学'
    case '系统生物学与多组学整合':
      return '多组学与系统生物学'
    case '科研计算与数据工程':
      return '科研计算与数据工程'
    case '表观基因组与基因调控':
      return '表观基因组与基因调控'
    case '医学影像与计算病理':
      return '医学影像与计算病理'
    case '学术写作与投稿传播':
      return '学术写作与投稿传播'
    case '药物化学与虚拟筛选':
      return '药物化学与虚拟筛选'
    case '文献检索与证据综合':
      return '文献检索与证据综合'
    case '结构生物学与分子动力学':
      return '结构生物学与分子动力学'
    case '群体遗传与遗传因果':
      return '群体遗传与遗传因果'
    case '人群健康与流行病学':
      return '人群健康与流行病学'
    case '临床药理学与药物警戒':
      return '临床药理学与药物警戒'
    case '临床统计与预测建模':
      return '临床统计与预测建模'
    case '临床试验设计与监管':
      return '临床试验设计与监管'
    case '真实世界证据与因果推断':
      return '真实世界证据与因果推断'
    case '实验方法与实验室自动化':
      return '实验方法与实验室自动化'
    default:
      return groupByName.has(row.current_package) ? row.current_package : '科研计算与数据工程'
  }
}

const codarGroup = (row) => {
  if (foundationModelGroups[row._skillId]) return foundationModelGroups[row._skillId]
  if (row._skillId === 'labarchive-integration') return '实验方法与实验室自动化'
  if (tumorSpecificLocalIds.has(row.source_id)) return '肿瘤基因组与液体活检'
  if (generalCodarGroups[row._skillId]) return generalCodarGroups[row._skillId]
  if (codarPackageGroups[row.source_package]) return codarPackageGroups[row.source_package]
  return '科研计算与数据工程'
}

const researchAiRegex =
  /machine-learning|machine learning|foundation-model|foundation model|biological-foundation|transformer|torch-geometric|pytorch-lightning|scikit-learn|shap|umap|t-sne|tsne|graph neural|model training|time-series|aeon|pymoo|geniml|机器学习|深度学习|基础模型|特征解释|降维|时间序列|多目标优化/i
const researchDataRegex =
  /data-processing|data processing|data-management|data management|data version|datalad|lamindb|labarchive|zarr|polars|bids|nwb|dnanexus|latchbio|nf-core|api-external|mcp-tool|liteparse|file-format|file format|数据表|数据处理|数据管理|数据版本|文件格式|数据存储|数组存储|并行计算|工作流|电子实验记录|外部系统|知识图谱数据/i
const genomicComparativeRegex =
  /phylo|pangenome|synteny|comparative|introgression|gene-family|gene family|species|divergence|molecular clock|coalescent|系统发育|泛基因组|共线性|比较基因组|基因家族|基因渗入|物种|分歧|分子钟|溯祖|演化|进化|同源搜索/i
const genomeAssemblyRegex =
  /assembly|annotation|genome-profiling|genome profiling|interval|browser|long-read|hifi|nanopore|polishing|contamination|ncrna|rna-structure|primer-design|gget|组装|注释|区间|基因组特征|长读长|基因组浏览器|污染检测|非编码 ?rna|rna 结构|引物设计/i
const genomicVariationRegex =
  /variant|vcf|wgs|wes|alignment|align|coverage|bam|cram|mutation|multiqc|变异|比对|覆盖度|测序深度|质控汇总|测序质量|读段|基因型/i
const methylationRegex =
  /methyl|ewas|cpg|dmr|wgbs|bisulfite|methylarray|methylseq|methylong|甲基化|亚硫酸|表观遗传年龄/i
const structurePredictionRegex =
  /predict|prediction|fold|alphafold|boltz|chai|openfold|esm|proteinmpnn|ligandmpnn|solublempnn|rfdiffusion|protein design|design|proteinfold|预测|设计|逆折叠|生成设计|蛋白基础模型|结构建模/i
const cheminformaticsRegex =
  /rdkit|datamol|deepchem|molfeat|torchdrug|pytdc|descriptor|fingerprint|similar|substructure|scaffold|reaction|retrosynth|qsar|medchem|commercial|compound|chemistry|分子描述符|指纹|标准化|构象|相似|子结构|骨架|反应|逆合成|化学信息|分子性质|可获得性|化合物信息|分子处理|分子预测|分子特征|分子图/i
const drugDiscoveryRegex =
  /virtual.screen|docking|分子对接|pose|构象验证|admet|protac|molecular glue|分子胶|pharmacophore|药效团|free.energy|结合自由能|repurpos|药物再利|inhibitor|抑制剂|lead|先导化合物|generative molecule|生成式分子|tox|毒理|药理|mic预测|抗菌肽|gpc|结合活性|靶点证据|target evidence/i
const pathologyRegex =
  /patholog|wsi|tile|h&e|stain|cellpose|cellprofiler|pathml|tiatoolbox|imc|mibi|microscop|omero|cellpainting|lsmquant|wound|single-particle|病理|显微|切片|染色|细胞分割|空间邻域|细胞表型|划痕|单颗粒|虚拟空间转录组/i

const refineGroup = (row, group) => {
  const text = `${row.source_id} ${row.display_name} ${row.description}`.toLowerCase()

  if (group === '科研计算与数据工程') {
    if (researchAiRegex.test(text)) return 'AI 与生物基础模型'
    if (researchDataRegex.test(text)) return '数据工程与研究数据'
    return '科研计算与可视化'
  }

  if (group === '基因组学与演化') {
    if (genomicComparativeRegex.test(text)) return '遗传变异与比较基因组'
    if (genomeAssemblyRegex.test(text)) return '基因组组装与注释'
    if (genomicVariationRegex.test(text)) return '遗传变异与比较基因组'
    return '基因组组装与注释'
  }

  if (group === '表观基因组与基因调控') {
    return methylationRegex.test(text) ? '表观基因组与甲基化' : '染色质与基因调控'
  }

  if (group === '结构生物学与分子动力学') {
    return structurePredictionRegex.test(text) ? '结构预测与蛋白设计' : '分子动力学与结构分析'
  }

  if (group === '药物化学与虚拟筛选') {
    if (drugDiscoveryRegex.test(text)) return '药物发现与虚拟筛选'
    if (cheminformaticsRegex.test(text)) return '化学信息学与分子性质'
    return '药物发现与虚拟筛选'
  }

  if (group === '医学影像与计算病理') {
    if (
      /配准|重采样|registration|resampl|公共数据检索|data commons|nci 影像|影像数据/i.test(text)
    ) {
      return '医学影像'
    }
    return pathologyRegex.test(text) ? '计算病理与显微影像' : '医学影像'
  }

  return group
}

for (const row of canonicalRows) {
  row._displayName = displayedName(row)
  row._description = presentedDescription(row)
  const legacyGroup = refineGroup(
    row,
    row.scope === 'soma-local' ? localGroup(row) : codarGroup(row)
  )
  const taxonomyId = taxonomyGroupFor({
    id: row._skillId,
    legacyId: row._legacyId,
    group: legacyGroup,
    name: row._displayName,
    description: row._description
  })
  row._group = GROUPS.find((group) => group.id === taxonomyId).name
  if (!groupByName.has(row._group))
    throw new Error(`Unknown group for ${row.source_id}: ${row._group}`)
  row._preinstalled = row.scope === 'soma-local' && row.current_package === '科研基础包'
}

canonicalRows.sort((a, b) => {
  const category =
    categoryOrder.get(groupByName.get(a._group).category) -
    categoryOrder.get(groupByName.get(b._group).category)
  if (category !== 0) return category
  const group = groupOrder.get(a._group) - groupOrder.get(b._group)
  if (group !== 0) return group
  return (
    a._displayName.localeCompare(b._displayName, 'zh-CN') || a._skillId.localeCompare(b._skillId)
  )
})
// Catalog numbers are stable per Skill id: carry forward numbers from the committed catalog and
// only assign the next free numbers to genuinely new Skills. Re-grouping must never renumber an
// already published Skill, because docs, support tickets and saved links quote these numbers.
const previousCatalogPath = path.join(outRoot, 'all-skills.json')
const previousCatalogNumberById = new Map()
if (fs.existsSync(previousCatalogPath)) {
  const previousCatalog = JSON.parse(fs.readFileSync(previousCatalogPath, 'utf8'))
  for (const skill of previousCatalog.skills ?? []) {
    if (skill.id && /^SOMA-SK-\d{4}$/u.test(skill.catalogNumber ?? '')) {
      previousCatalogNumberById.set(skill.id, skill.catalogNumber)
    }
  }
}
const usedCatalogNumbers = new Set()
for (const row of canonicalRows) {
  const previousNumber = previousCatalogNumberById.get(row._skillId)
  if (!previousNumber || usedCatalogNumbers.has(previousNumber)) continue
  row._catalogNumber = previousNumber
  usedCatalogNumbers.add(previousNumber)
}
let nextCatalogNumber = 1
for (const row of canonicalRows) {
  if (row._catalogNumber) continue
  let candidate
  do {
    candidate = `SOMA-SK-${String(nextCatalogNumber).padStart(4, '0')}`
    nextCatalogNumber += 1
  } while (usedCatalogNumbers.has(candidate))
  row._catalogNumber = candidate
  usedCatalogNumbers.add(candidate)
}
assert(
  new Set(canonicalRows.map((row) => row._catalogNumber)).size === canonicalRows.length,
  'Catalog numbers must be unique'
)

// Keep the frozen rename provenance aligned with the stable number of each renamed Skill.
const rowByLegacyId = new Map(
  canonicalRows.filter((row) => row._legacyId).map((row) => [row._legacyId, row])
)
for (const entry of renameEntries) {
  const row = rowByLegacyId.get(entry.oldId)
  if (!row) continue
  entry.catalogNumber = row._catalogNumber
  entry.displayName = row._displayName
}

const canonicalBySourceKey = new Map()
for (const row of canonicalRows) canonicalBySourceKey.set(`${row.scope}\u0000${row.source_id}`, row)
for (const row of suppressedRows) {
  const referenced =
    canonicalBySourceKey.get(`${row.scope}\u0000${row.canonical_id}`) ??
    canonicalRows.find((candidate) => candidate.source_id === row.canonical_id)
  const canonical = referenced?._resolvedCanonical ?? row._resolvedCanonical
  if (!canonical) throw new Error(`Missing canonical for suppressed row ${row.source_id}`)
  row._canonicalId = canonical._skillId
  row._displayName = displayedName(row)
  row._description = presentedDescription(row)
  row._group = canonical._group
  row._catalogNumber = ''
}

assert(
  canonicalRows.every((row) => row._sourcePath),
  `Missing source SKILL.md for: ${canonicalRows
    .filter((row) => !row._sourcePath)
    .map((row) => row.source_id)
    .join(', ')}`
)
if (!check) fs.mkdirSync(packagesRoot, { recursive: true })

const cloudSkills = []
for (const row of canonicalRows.filter((candidate) => candidate.scope === 'codar')) {
  const sourcePath = row._sourcePath
  const sourceText = row._text
  const body = stripLeadingHeading(stripGeneratedHeader(stripFrontmatter(sourceText)))
  // The package directory is canonical, not historical: every rebuild places a Skill
  // under its current group so the filesystem layout and groupId can never drift apart.
  const packagePath = path.join(outRoot, 'packages', groupByName.get(row._group).id, row._skillId)
  const stagingPackagePath = path.join(
    packagesRoot,
    path.relative(path.join(outRoot, 'packages'), packagePath)
  )
  const runtime = runtimeFor(row)
  const phase = phaseFor(`${row._displayName} ${row._description} ${body.slice(0, 1200)}`)
  const skillMd =
    `---\n` +
    `name: ${yamlValue(row._displayName)}\n` +
    `displayName: ${yamlValue(row._displayName)}\n` +
    `description: ${yamlValue(row._description || row._displayName)}\n` +
    `license: ${yamlValue(resolvedLicense(row))}\n` +
    `tool_type: ${yamlValue(runtime === 'reference' ? 'reference' : 'mixed')}\n` +
    `metadata:\n` +
    `  version: "1.0.0"\n` +
    `  last-reviewed: "2026-11-15"\n` +
    `  skill-author: Soma\n` +
    `  soma:\n` +
    `    catalog-number: ${yamlValue(row._catalogNumber)}\n` +
    `    group: ${yamlValue(row._group)}\n` +
    `    phase: ${yamlValue(phase)}\n` +
    `    runtime: ${yamlValue(runtime)}\n` +
    `    os: ${yamlList(runtime === 'nextflow' ? ['linux', 'wsl2'] : ['windows', 'macos', 'linux'])}\n` +
    `    gpu: false\n` +
    `    dependencies: ${yamlList(runtime === 'reference' ? [] : ['see SKILL.md setup'])}\n` +
    `    inputs: ["not-declared"]\n` +
    `    outputs: ["not-declared"]\n` +
    `    rights-basis: "soma-owned-or-authorized"\n` +
    `    upstream-license: ${yamlValue(resolvedLicense(row))}\n` +
    `    upstream:\n` +
    `      repo: ${yamlValue(row.source_url || row.source_package)}\n` +
    `      commit: ${yamlValue(row.source_hash)}\n` +
    `      kind: ${CLOUD_IMPORT_KIND}\n` +
    `    references: []\n` +
    `  source:\n` +
    `    package: ${yamlValue(row.source_package)}\n` +
    `    sourceId: ${yamlValue(row._sourceId)}\n` +
    (row._legacyId ? `    legacyId: ${yamlValue(row._legacyId)}\n` : '') +
    `---\n\n` +
    `# ${row._displayName}\n\n` +
    `> Soma 云市场技能 · ${row._catalogNumber} · ${row._group}\n\n` +
    body
  if (!check) {
    copySkillFiles(sourcePath, stagingPackagePath)
    fs.writeFileSync(path.join(stagingPackagePath, 'SKILL.md'), skillMd, 'utf8')
    fs.writeFileSync(
      path.join(stagingPackagePath, 'SOMA_IMPORT.json'),
      `${JSON.stringify(
        {
          skillId: row._skillId,
          catalogNumber: row._catalogNumber,
          sourceId: row._sourceId,
          ...(row._legacyId ? { legacyId: row._legacyId } : {}),
          sourcePackage: row.source_package,
          group: row._group,
          rightsBasis: 'soma-owned-or-authorized',
          upstreamLicense: resolvedLicense(row),
          sourcePath: row.source_package,
          sourceHash: row._provenanceHash
        },
        null,
        2
      )}\n`,
      'utf8'
    )
  }
  cloudSkills.push({
    id: row._skillId,
    catalogNumber: row._catalogNumber,
    sourceId: row._sourceId,
    ...(row._legacyId ? { legacyId: row._legacyId } : {}),
    name: row._displayName,
    description: row._description,
    groupId: groupByName.get(row._group).id,
    group: row._group,
    category: groupByName.get(row._group).category,
    packagePath: path.relative(root, packagePath).replace(/\\/g, '/'),
    installable: true,
    rightsBasis: 'soma-owned-or-authorized',
    upstreamLicense: resolvedLicense(row),
    sourceUrl: row.source_url,
    sourceHash: row._provenanceHash,
    version: row.source_version || '1.0.0',
    riskLevel: row.risk_level,
    evidenceLevel: row.evidence_level
  })
}

const allSkills = canonicalRows.map((row) => ({
  id: row._skillId,
  catalogNumber: row._catalogNumber,
  sourceId: row._sourceId,
  ...(row._legacyId ? { legacyId: row._legacyId } : {}),
  source: row.scope === 'soma-local' ? 'soma-local' : CLOUD_SOURCE,
  name: row._displayName,
  description: row._description,
  groupId: groupByName.get(row._group).id,
  group: row._group,
  category: groupByName.get(row._group).category,
  preinstalled: row._preinstalled,
  availability: row._preinstalled ? 'preinstalled' : 'installable',
  packagePath:
    row.scope === 'soma-local'
      ? `resources/skills/${row.source_id}`
      : cloudSkills.find((skill) => skill.id === row._skillId)?.packagePath,
  rightsBasis: 'soma-owned-or-authorized',
  upstreamLicense: resolvedLicense(row),
  riskLevel: row.risk_level,
  evidenceLevel: row.evidence_level,
  sourceHash: row._provenanceHash,
  sourceUrl: row.source_url
}))

const groupSummaries = groups
  .map((group) => {
    const members = allSkills.filter((skill) => skill.group === group.name)
    return {
      id: group.id,
      name: group.name,
      description: group.description,
      category: group.category,
      keywords: group.keywords,
      count: members.length,
      local: members.filter((skill) => skill.source === 'soma-local').length,
      cloud: members.filter((skill) => skill.source === CLOUD_SOURCE).length,
      preinstalled: members.filter((skill) => skill.preinstalled).length,
      skillIds: members.map((skill) => skill.id)
    }
  })
  .filter((group) => group.count > 0)

const preinstalledSkillIds = allSkills
  .filter((skill) => skill.preinstalled)
  .map((skill) => skill.id)
  .sort((left, right) => left.localeCompare(right))
const navigation = [
  ...groupSummaries.map(({ keywords: _keywords, ...group }) => ({ type: 'group', ...group })),
  {
    type: 'filter',
    id: 'preinstalled',
    name: '预装',
    category: '入口',
    count: preinstalledSkillIds.length,
    local: preinstalledSkillIds.length,
    cloud: 0,
    preinstalled: preinstalledSkillIds.length,
    skillIds: preinstalledSkillIds
  }
]

assert(
  canonicalRows.length + suppressedRows.length + quarantinedRows.length === rows.length,
  'Canonical, suppressed and quarantined rows must cover the ledger'
)
assert(
  new Set(canonicalRows.map((row) => row._skillId)).size === canonicalRows.length,
  'Canonical IDs must be unique'
)
assert(
  new Set(canonicalRows.map((row) => row._catalogNumber)).size === canonicalRows.length,
  'Catalog numbers must be unique'
)
assert(
  groupSummaries.reduce((sum, group) => sum + group.count, 0) === canonicalRows.length,
  'Group counts must sum to canonical skills'
)
assert(
  cloudSkills.length === canonicalRows.filter((row) => row.scope === 'codar').length,
  'Every canonical Codar skill must have a cloud package'
)
assert(
  canonicalRows.filter((row) => row._preinstalled).length === 25,
  'Expected 25 preinstalled skills'
)
assert(
  navigation.length === groups.length + 1,
  'Expected one navigation entry per domain plus the preinstalled entry'
)
assert(groupSummaries.length === groups.length, 'Every taxonomy group must have a summary')
assert(
  navigation.filter((entry) => entry.type === 'filter').length === 1,
  'Expected one filter entry'
)
assert(
  suppressedRows.every((row) => row.scope === 'codar'),
  'Soma local Skills must never be suppressed'
)

if (check) {
  const manifestPath = path.join(outRoot, 'manifest.json')
  const allSkillsPath = path.join(outRoot, 'all-skills.json')
  const groupsPath = path.join(outRoot, 'groups.json')
  assert(fs.existsSync(manifestPath), `Missing ${manifestPath}`)
  assert(fs.existsSync(allSkillsPath), `Missing ${allSkillsPath}`)
  assert(fs.existsSync(groupsPath), `Missing ${groupsPath}`)
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'))
  const allSkillsCatalog = JSON.parse(fs.readFileSync(allSkillsPath, 'utf8'))
  const allSkillsById = new Map(allSkillsCatalog.skills.map((skill) => [skill.id, skill]))
  assert(fs.existsSync(renameMapPath), `Missing Skill rename map: ${renameMapPath}`)
  assert(manifest.totals.canonical === canonicalRows.length, 'Manifest canonical count is stale')
  assert(
    manifest.totals.quarantined === quarantinedRows.length,
    'Manifest quarantine count is stale'
  )
  assert(
    manifest.totals.cloudPackages === cloudSkills.length,
    'Manifest cloud package count is stale'
  )
  assert(manifest.totals.groups === groupSummaries.length, 'Manifest group count is stale')
  assert(manifest.navigation.length === groups.length + 1, 'Manifest navigation count is stale')
  assert(
    !Array.isArray(manifest.skills),
    'manifest.json must be a summary; all-skills.json is the only Skill inventory'
  )
  assert(
    allSkillsCatalog.skills.length === canonicalRows.length,
    'all-skills.json must contain every canonical Skill'
  )
  for (const skill of cloudSkills) {
    assert(!skill.id.startsWith('codar-'), `Cloud Skill ID must not start with codar-: ${skill.id}`)
    const packageDirectory = path.basename(skill.packagePath)
    assert(packageDirectory === skill.id, `Package directory mismatch for ${skill.id}`)
    const packageGroupDirectory = path.basename(path.dirname(skill.packagePath))
    assert(
      packageGroupDirectory === skill.groupId,
      `Package group directory mismatch for ${skill.id}: ${skill.packagePath}`
    )
    const importFile = path.join(root, skill.packagePath, 'SOMA_IMPORT.json')
    assert(fs.existsSync(importFile), `Missing SOMA_IMPORT.json: ${skill.packagePath}`)
    const importMetadata = JSON.parse(fs.readFileSync(importFile, 'utf8'))
    assert(importMetadata.skillId === skill.id, `SOMA_IMPORT skillId mismatch: ${skill.id}`)
    assert(importMetadata.sourceId === skill.id, `SOMA_IMPORT sourceId mismatch: ${skill.id}`)
    assert(skill.sourceId === skill.id, `Cloud catalog sourceId mismatch: ${skill.id}`)
    const catalogSkill = allSkillsById.get(skill.id)
    assert(catalogSkill, `Cloud Skill missing from all-skills.json: ${skill.id}`)
    assert(catalogSkill.sourceId === skill.id, `all-skills sourceId mismatch: ${skill.id}`)
    assert(catalogSkill.legacyId === skill.legacyId, `all-skills legacyId mismatch: ${skill.id}`)
    const approvedRename = renameByNewId.get(skill.id)
    if (approvedRename) {
      assert(skill.legacyId === approvedRename.oldId, `Cloud legacyId mismatch: ${skill.id}`)
      assert(
        importMetadata.legacyId === approvedRename.oldId,
        `SOMA_IMPORT legacyId mismatch: ${skill.id}`
      )
    } else {
      assert(!skill.legacyId, `Unexpected legacyId for ${skill.id}`)
      assert(!importMetadata.legacyId, `Unexpected SOMA_IMPORT legacyId for ${skill.id}`)
    }
    if (skill.legacyId) {
      const mappedRename = renameByOldId.get(skill.legacyId)
      assert(mappedRename?.newId === skill.id, `legacyId does not map back to ${skill.id}`)
    }
    const file = path.join(root, skill.packagePath, 'SKILL.md')
    assert(fs.existsSync(file), `Missing cloud package file: ${skill.packagePath}`)
    const text = fs.readFileSync(file, 'utf8')
    const match = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(text)
    assert(match, `Invalid frontmatter: ${skill.packagePath}`)
    const frontmatter = yaml.load(match[1])
    assert(frontmatter?.name === skill.name, `Frontmatter name mismatch: ${skill.packagePath}`)
    assert(
      frontmatter?.displayName === skill.name,
      `Frontmatter displayName mismatch: ${skill.packagePath}`
    )
    assert(
      frontmatter?.metadata?.soma?.upstream?.kind === CLOUD_IMPORT_KIND,
      `Frontmatter import kind mismatch: ${skill.packagePath}`
    )
    assert(
      frontmatter?.metadata?.source?.sourceId === skill.id,
      `Frontmatter sourceId mismatch: ${skill.id}`
    )
    assert(
      frontmatter?.metadata?.source?.legacyId === skill.legacyId,
      `Frontmatter legacyId mismatch: ${skill.id}`
    )
  }
  const renamedCloudSkills = cloudSkills.filter((skill) => skill.legacyId)
  assert(
    renamedCloudSkills.length === renameByOldId.size,
    `Expected ${renameByOldId.size} renamed cloud packages, got ${renamedCloudSkills.length}`
  )
  const appliedRenameIds = new Set(renamedCloudSkills.map((skill) => skill.legacyId))
  for (const entry of renameEntries) {
    assert(appliedRenameIds.has(entry.oldId), `Skill rename was not applied: ${entry.oldId}`)
  }
  console.log(
    JSON.stringify(
      {
        ok: true,
        canonical: canonicalRows.length,
        suppressed: suppressedRows.length,
        quarantined: quarantinedRows.length,
        groups: groupSummaries.length,
        navigation: navigation.length,
        cloudPackages: cloudSkills.length,
        renamedSkills: renamedCloudSkills.length
      },
      null,
      2
    )
  )
  process.exit(0)
}

const manifest = {
  schemaVersion: 2,
  generatedAt: new Date().toISOString(),
  policy: {
    rightsBasis: 'soma-owned-or-authorized',
    licenseGate: 'blocked-excluded',
    grouping: 'one primary scientific domain per skill; preinstalled is a filter, not a domain'
  },
  totals: {
    sourceEntries: rows.length,
    canonical: canonicalRows.length,
    suppressed: suppressedRows.length,
    quarantined: quarantinedRows.length,
    localLibrary: canonicalRows.filter((row) => row.scope === 'soma-local').length,
    cloudPackages: cloudSkills.length,
    preinstalled: canonicalRows.filter((row) => row._preinstalled).length,
    groups: groupSummaries.length
  },
  groups: groupSummaries,
  navigation,
  quarantine: quarantinedRows,
  tombstones: suppressedRows.map((row) => ({
    sourceId: row._canonicalId,
    legacyId: row.source_id,
    name: row._displayName,
    canonicalId: row._canonicalId,
    reason:
      row._mergeReason ??
      (row.duplicate_status === 'unique' ? 'normalized-id-name-or-content' : row.duplicate_status)
  }))
}

const allSkillsPayload = {
  schemaVersion: 2,
  generatedAt: manifest.generatedAt,
  policy: manifest.policy,
  totals: manifest.totals,
  groups: groupSummaries,
  navigation,
  skills: allSkills
}

fs.writeFileSync(
  path.join(writeRoot, 'skill-id-renames.json'),
  `${JSON.stringify(renameEntries, null, 2)}\n`,
  'utf8'
)
fs.writeFileSync(
  path.join(writeRoot, 'manifest.json'),
  `${JSON.stringify(manifest, null, 2)}\n`,
  'utf8'
)
fs.writeFileSync(
  path.join(writeRoot, 'all-skills.json'),
  `${JSON.stringify(allSkillsPayload, null, 2)}\n`,
  'utf8'
)
fs.writeFileSync(
  path.join(writeRoot, 'groups.json'),
  `${JSON.stringify({ generatedAt: manifest.generatedAt, groups: groupSummaries, navigation }, null, 2)}\n`,
  'utf8'
)

const registryColumns = [
  'catalogNumber',
  'skillId',
  'sourceId',
  'legacyId',
  'source',
  'name',
  'group',
  'category',
  'preinstalled',
  'status',
  'canonicalId',
  'mergeReason',
  'duplicateStatus',
  'rightsBasis',
  'upstreamLicense',
  'riskLevel',
  'evidenceLevel',
  'packagePath'
]
const registryRows = [...canonicalRows, ...suppressedRows].map((row) => ({
  catalogNumber: row._catalogNumber,
  skillId: row._canonical ? row._skillId : '',
  sourceId: row._sourceId ?? row.source_id,
  legacyId: row._legacyId ?? '',
  source: row.scope === 'soma-local' ? 'soma-local' : CLOUD_SOURCE,
  name: row._displayName,
  group: row._group,
  category: groupByName.get(row._group).category,
  preinstalled: row._preinstalled ? 'true' : 'false',
  status: row._canonical ? 'canonical' : 'suppressed',
  canonicalId: row._canonical ? row._skillId : row._canonicalId,
  mergeReason: row._canonical
    ? ''
    : (row._mergeReason ??
      (row.duplicate_status === 'unique' ? 'normalized-id-name-or-content' : row.duplicate_status)),
  duplicateStatus: row.duplicate_status,
  rightsBasis: 'soma-owned-or-authorized',
  upstreamLicense: resolvedLicense(row),
  riskLevel: row.risk_level,
  evidenceLevel: row.evidence_level,
  packagePath:
    row._canonical && row.scope === 'codar'
      ? (cloudSkills.find((skill) => skill.id === row._skillId)?.packagePath ?? '')
      : row._canonical
        ? `resources/skills/${row.source_id}`
        : ''
}))
fs.writeFileSync(
  registryPath,
  `\uFEFF${registryColumns.join(',')}\n${registryRows.map((row) => registryColumns.map((column) => csvEscape(row[column])).join(',')).join('\n')}\n`,
  'utf8'
)

const groupColumns = [
  'catalogNumber',
  'skillId',
  'legacyId',
  'name',
  'group',
  'category',
  'preinstalled',
  'source',
  'packagePath'
]
const groupRows = allSkills.map((skill) => ({
  catalogNumber: skill.catalogNumber,
  skillId: skill.id,
  legacyId: skill.legacyId ?? '',
  name: skill.name,
  group: skill.group,
  category: skill.category,
  preinstalled: skill.preinstalled ? 'true' : 'false',
  source: skill.source,
  packagePath: skill.packagePath
}))
fs.writeFileSync(
  groupsCsvPath,
  `\uFEFF${groupColumns.join(',')}\n${groupRows.map((row) => groupColumns.map((column) => csvEscape(row[column])).join(',')).join('\n')}\n`,
  'utf8'
)

const groupTable = groupSummaries
  .map(
    (group) =>
      `| ${group.category} | ${group.name} | ${group.count} | ${group.local} | ${group.cloud} | ${group.preinstalled} |`
  )
  .join('\n')
const categoryTable = [...new Set(groupSummaries.map((group) => group.category))]
  .map((category) => {
    const members = groupSummaries.filter((group) => group.category === category)
    return `| ${category} | ${members.length} | ${members.reduce((sum, group) => sum + group.count, 0)} |`
  })
  .join('\n')
fs.writeFileSync(
  path.join(writeRoot, 'CATALOG.md'),
  `# Soma 技能总目录\n\n` +
    `生成时间：${manifest.generatedAt}\n\n` +
    `## 总账\n\n` +
    `- 原始条目：**${rows.length}**\n` +
    `- Canonical 技能：**${canonicalRows.length}**\n` +
    `- 合并/抑制：**${suppressedRows.length}**\n` +
    `- Soma 技能库（来源）：**${manifest.totals.localLibrary}**\n` +
    `- 云市场导入包（来源）：**${cloudSkills.length}**\n` +
    `- 预装技能：**${manifest.totals.preinstalled}**（筛选属性，不是分组）\n` +
    `- 学科组：**${groupSummaries.length}**\n` +
    `- 导航入口：**${navigation.length}**（${groupSummaries.length} 个学科组 + 预装筛选）\n\n` +
    `## 大类\n\n| 大类 | 组数 | 技能数 |\n|---|---:|---:|\n${categoryTable}\n\n` +
    `## 分组\n\n| 大类 | 分组 | 总数 | Soma 库 | 云导入 | 预装 |\n|---|---|---:|---:|---:|---:|\n${groupTable}\n\n` +
    `## 口径\n\n` +
    `- 每条技能只有一个主分组；跨领域用标签，不重复计数。\n` +
    `- 预装是筛选属性和徽标，不单独占用学科组。\n` +
    `- nf-core 和基础模型按应用领域归组，不单独设技术组。\n` +
    `- 权利口径按 Soma 自有/已授权处理；内部保留上游许可和来源，不在用户端展示许可标签。\n` +
    `- 合并/抑制项保留在注册表和墓碑中，不进入云市场安装包。\n`
)

if (!check) {
  fs.rmSync(outRoot, { recursive: true, force: true })
  fs.renameSync(stagingRoot, outRoot)
}

console.log(
  JSON.stringify(
    {
      sourceEntries: rows.length,
      canonical: canonicalRows.length,
      suppressed: suppressedRows.length,
      cloudPackages: cloudSkills.length,
      preinstalled: manifest.totals.preinstalled,
      groups: groupSummaries.length,
      navigation: navigation.length,
      registryPath,
      groupsCsvPath
    },
    null,
    2
  )
)
