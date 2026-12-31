import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'
import YAML from 'yaml'

const LIB_DIR = dirname(fileURLToPath(import.meta.url))
export const WEBSITE_ROOT = resolve(LIB_DIR, '..', '..')
export const REPO_ROOT = resolve(WEBSITE_ROOT, '..')

const EXPECTED = Object.freeze({
  officialSkills: 590,
  canonicalSkills: 1072,
  userSelectableSkills: 1068,
  cloudPackages: 482,
  installableSkills: 1047,
  preinstalledSkills: 25,
  researchPackages: 20,
  onDemandSkills: 565,
  manifestSkills: 590,
  builtInSkills: 586,
  detailSkills: 586,
  discoverableSkills: 586,
  connectors: 37,
  databaseSources: 248
})

const OPS_PUBLIC_CASES_PATH = join(WEBSITE_ROOT, 'data', 'ops-public-cases.json')
export const PUBLIC_RELEASE_PATH = join(WEBSITE_ROOT, 'data', 'public-release.json')
const PUBLIC_RELEASE_SCHEMAS = new Set(['soma-public-release/v1', 'soma-public-release/v2'])
const STABLE_VERSION = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/
const SHA256 = /^[a-f0-9]{64}$/

const SKILL_DOMAINS = Object.freeze([
  {
    id: 'clinical',
    label: '临床、流行病与循证医学',
    short: '临床与循证',
    description: '围绕患者、疾病与人群证据，完成研究设计、证据综合和临床数据解释。'
  },
  {
    id: 'life-sciences',
    label: '生命科学与多组学',
    short: '生命科学',
    description: '从基因组、转录组、单细胞和空间数据理解生命过程与疾病机制。'
  },
  {
    id: 'drug-structure',
    label: '药物研发、化学与结构生物学',
    short: '药物与结构',
    description: '预测和设计蛋白、核酸与小分子结构，研究结合、功能和成药性。'
  },
  {
    id: 'methods',
    label: '研究方法、统计与数据科学',
    short: '方法与统计',
    description: '把研究问题转化为可执行的设计、统计模型、分析路径与敏感性验证。'
  },
  {
    id: 'academic',
    label: '学术写作、审阅与发表',
    short: '学术与发表',
    description: '组织论证、写作、引用、图表与同行评审材料，保留证据边界。'
  },
  {
    id: 'data-tools',
    label: '科研数据工具与运行环境',
    short: '数据工具',
    description: '处理文件、表格、PDF、引用和运行环境，让分析结果可以继续被使用。'
  }
])

const CONNECTOR_DOMAINS = Object.freeze([
  {
    id: 'literature',
    label: '文献与出版',
    description: '生物医学文献、预印本、引用与开放全文来源。'
  },
  {
    id: 'clinical',
    label: '临床试验与监管',
    description: '临床试验注册、肿瘤队列、安全事件与监管记录。'
  },
  { id: 'genomics', label: '基因组与变异', description: '基因、变异、调控、通路与模式生物注释。' },
  { id: 'omics', label: '组学与表达', description: '转录组、单细胞、空间组学与公共表达数据。' },
  { id: 'structure', label: '结构与分子', description: '蛋白结构、功能注释、细胞系与分子记录。' },
  {
    id: 'chemistry',
    label: '化学与化合物',
    description: '化合物、活性、反应、靶点与药物安全信息。'
  },
  {
    id: 'infrastructure',
    label: '通用研究基础设施',
    description: '数据归档、物种资源、基金与通用研究服务。'
  }
])

// The previous flagship cases were removed from the public presentation. The case
// engine and manifests remain intact so the next curated set can be added without
// changing the execution or delivery paths.
const CASE_ORDER = Object.freeze([])
const CASE_PUBLIC_COPY = Object.freeze({})

const STEP_LABELS = Object.freeze({
  'fetch-sources': '锁定并获取公开来源',
  'fetch-geo': '获取 GEO 数据与平台注释',
  'fetch-nhanes': '获取多周期调查文件',
  'fetch-study': '获取登记结果快照',
  'prepare-search': '冻结检索策略',
  'annotate-domains': '映射功能域与结构范围',
  'score-structures': '计算逐残基预测置信度',
  'map-variants': '映射自然变异语境',
  'build-cohort': '建立研究队列',
  'sample-qc': '完成样本与数据质控',
  'differential-expression': '执行差异表达分析',
  'survival-screen': '开展生存关联筛查',
  'weighted-prevalence': '估计调查加权患病率',
  'survey-models': '拟合复杂抽样模型',
  'normalize-records': '统一跨源题录字段',
  'deduplicate-records': '合并跨来源重复记录',
  'screen-records': '执行显式纳入与排除',
  'verify-metadata': '核验题录与标识符',
  'map-evidence': '建立主题证据地图',
  'build-outcome-report': '重建登记结果对照',
  'grade-evidence': '生成结构证据等级',
  sensitivity: '执行预设敏感性分析',
  'sensitivity-analysis': '执行预设敏感性分析',
  'research-report': '生成报告、图表与结果清单',
  'validate-results': '独立重读并验收结果'
})

const FIGURE_LABELS = Object.freeze({})

const TEXT_FIGURE_FILES = new Set(['assets/images/screenshots/production-case-run.png'])

const readJson = (file) => JSON.parse(readFileSync(file, 'utf8'))
const readText = (file) => readFileSync(file, 'utf8')

const assert = (condition, message) => {
  if (!condition) throw new Error(message)
}

const escapeRegExp = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

// The generated product catalogs use JSON-compatible object literals. Parse the exact literal
// between balanced braces so the website cannot silently consume a different source than desktop.
function readTsLiteral(exportName, file) {
  const source = readText(file)
  const marker = new RegExp(`(?:export\\s+)?const ${escapeRegExp(exportName)}\\b[\\s\\S]*?=`)
  const match = marker.exec(source)
  assert(match, `${exportName} is missing from ${relative(REPO_ROOT, file)}`)

  let index = match.index + match[0].length
  while (/\s/.test(source[index] ?? '')) index += 1
  assert(
    source[index] === '{' || source[index] === '[',
    `${exportName} does not begin with a literal`
  )

  const start = index
  let depth = 0
  let inString = false
  let escaped = false
  for (; index < source.length; index += 1) {
    const char = source[index]
    if (inString) {
      if (escaped) escaped = false
      else if (char === '\\') escaped = true
      else if (char === '"') inString = false
      continue
    }
    if (char === '"') {
      inString = true
      continue
    }
    if (char === '{' || char === '[') depth += 1
    else if (char === '}' || char === ']') {
      depth -= 1
      if (depth === 0) return JSON.parse(source.slice(start, index + 1))
    }
  }
  throw new Error(`${exportName} literal is unterminated in ${relative(REPO_ROOT, file)}`)
}

// Generated catalogs are TypeScript modules, not JSON: some values are imported asset
// identifiers and Prettier normalizes quotes. Read the exported literal through the TypeScript
// AST so the public site consumes the same source of truth as the desktop application.
function readExportedTsArray(exportName, file) {
  const sourceFile = ts.createSourceFile(
    file,
    readText(file),
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS
  )
  let initializer

  const findDeclaration = (node) => {
    if (
      ts.isVariableDeclaration(node) &&
      ts.isIdentifier(node.name) &&
      node.name.text === exportName
    ) {
      initializer = node.initializer
      return
    }
    ts.forEachChild(node, findDeclaration)
  }
  findDeclaration(sourceFile)

  assert(
    initializer && ts.isArrayLiteralExpression(initializer),
    `${exportName} must be an exported array literal in ${relative(REPO_ROOT, file)}`
  )

  const toValue = (node) => {
    if (ts.isStringLiteralLike(node)) return node.text
    if (ts.isNumericLiteral(node)) return Number(node.text)
    if (node.kind === ts.SyntaxKind.TrueKeyword) return true
    if (node.kind === ts.SyntaxKind.FalseKeyword) return false
    if (node.kind === ts.SyntaxKind.NullKeyword) return null
    if (node.kind === ts.SyntaxKind.Identifier) return undefined
    if (ts.isArrayLiteralExpression(node)) return node.elements.map(toValue)
    if (ts.isParenthesizedExpression(node) || ts.isAsExpression(node))
      return toValue(node.expression)
    if (ts.isObjectLiteralExpression(node)) {
      const value = {}
      for (const property of node.properties) {
        if (!ts.isPropertyAssignment(property)) continue
        const key = ts.isIdentifier(property.name)
          ? property.name.text
          : ts.isStringLiteralLike(property.name)
            ? property.name.text
            : undefined
        if (key !== undefined) value[key] = toValue(property.initializer)
      }
      return value
    }
    throw new Error(
      `Unsupported ${ts.SyntaxKind[node.kind]} in ${exportName} at ${relative(REPO_ROOT, file)}`
    )
  }

  return initializer.elements.map(toValue)
}

function parseConnectorCatalog() {
  const file = join(REPO_ROOT, 'packages/connector-builtins/src/catalog.ts')
  const byId = new Map()
  for (const entry of readExportedTsArray('CONNECTOR_CATALOG', file)) {
    assert(entry.id, 'Connector catalog entry is missing an id')
    assert(
      entry.displayNameZh && entry.descriptionZh && entry.navigation,
      `Connector ${entry.id} is missing Chinese presentation or navigation`
    )
    byId.set(entry.id, entry)
  }
  return byId
}

const skillDomainById = new Map(SKILL_DOMAINS.map((domain) => [domain.id, domain]))
const connectorDomainById = new Map(CONNECTOR_DOMAINS.map((domain) => [domain.id, domain]))
const SKILL_PUBLIC_COPY = Object.freeze({
  customize: {
    name: '科研环境配置',
    description: '创建或调整科研专家与技能配置，把可复用能力接入当前研究环境。'
  },
  flowkit: {
    description:
      '完成流式补偿、logicle 变换、门控、GatingML 和 FlowJo 分析重现，产出门控比例、群体统计与可复现分析。'
  }
})
const SKILL_EVIDENCE_LABELS = Object.freeze({
  'workflow-verified': '工作流验证',
  'syntax-ok': '语法通过',
  'reference-only': '参考收录',
  'dependency-blocked': '依赖待完善'
})
const publicSkillEvidenceLabel = (metadata) => {
  const level =
    metadata?.workflowPassed === true ? 'workflow-verified' : metadata?.verificationLevel
  return SKILL_EVIDENCE_LABELS[level] ?? '官方收录'
}
const SKILL_PATH_PUBLIC_COPY = Object.freeze({
  工作区与能力配置: '研究环境与能力配置',
  工作区配置: '研究环境配置'
})

function buildSkillData() {
  const packageCatalog = readTsLiteral(
    'SOMA_SKILL_PACKAGE_CATALOG',
    join(REPO_ROOT, 'src/shared/soma-skill-packages.generated.ts')
  )
  const coreSkillIds = new Set(
    readJson(join(REPO_ROOT, 'src/shared/soma-skill-core-ids.json')).map((id) =>
      String(id).toLowerCase()
    )
  )
  assert(
    packageCatalog.totals.skills === EXPECTED.officialSkills,
    `Official Skill count changed: ${packageCatalog.totals.skills}`
  )
  assert(
    packageCatalog.totals.core === EXPECTED.preinstalledSkills,
    `Preinstalled Skill count changed: ${packageCatalog.totals.core}`
  )
  assert(
    packageCatalog.totals.packages === EXPECTED.researchPackages,
    `Research package count changed: ${packageCatalog.totals.packages}`
  )
  assert(
    packageCatalog.totals.onDemandSkills === EXPECTED.onDemandSkills,
    `On-demand Skill count changed: ${packageCatalog.totals.onDemandSkills}`
  )
  assert(
    packageCatalog.basePackage.skillIds.length === EXPECTED.preinstalledSkills,
    `Base package does not contain ${EXPECTED.preinstalledSkills} preinstalled Skills`
  )
  assert(
    coreSkillIds.size === EXPECTED.preinstalledSkills,
    `Core Skill id list changed: ${coreSkillIds.size}`
  )
  const metadataIndex = readJson(join(REPO_ROOT, 'resources/skills/metadata-index.json'))
  const metadataById = new Map(
    metadataIndex.skills.map((skill) => [String(skill.id).toLowerCase(), skill])
  )
  const presentation = readTsLiteral(
    'SOMA_OFFICIAL_SKILL_PRESENTATION',
    join(REPO_ROOT, 'src/renderer/src/pages/soma/soma-official-skills.generated.ts')
  )
  const officialMetadata = readTsLiteral(
    'SOMA_OFFICIAL_SKILL_METADATA',
    join(REPO_ROOT, 'src/renderer/src/pages/soma/soma-official-skills.generated.ts')
  )
  const officialMetadataById = new Map(
    Object.entries(officialMetadata).map(([id, value]) => [id.toLowerCase(), value ?? {}])
  )
  const taxonomy = readTsLiteral(
    'SOMA_OFFICIAL_SKILL_TAXONOMY',
    join(REPO_ROOT, 'src/renderer/src/pages/soma/soma-official-skills.generated.ts')
  )
  const manifest = readJson(join(REPO_ROOT, 'resources/skills/manifest.json'))
  assert(
    manifest.skills.length === EXPECTED.manifestSkills,
    `Manifest Skill count changed: ${manifest.skills.length}`
  )
  const internalIds = new Set(
    manifest.skills
      .filter((skill) => skill.exposure === 'internal')
      .map((skill) => String(skill.id).toLowerCase())
  )

  const pathById = new Map()
  for (const domain of taxonomy) {
    for (const subject of domain.subjects ?? []) {
      for (const direction of subject.directions ?? []) {
        pathById.set(`${domain.id}/${subject.id}/${direction.id}`, {
          subjectLabel: SKILL_PATH_PUBLIC_COPY[subject.label] ?? subject.label,
          directionLabel: SKILL_PATH_PUBLIC_COPY[direction.label] ?? direction.label
        })
      }
    }
  }

  const builtIn = []
  for (const [id, item] of Object.entries(presentation)) {
    if (internalIds.has(id.toLowerCase())) continue
    const domain = skillDomainById.get(item.domainId)
    const path = pathById.get(`${item.domainId}/${item.subjectId}/${item.directionId}`)
    assert(domain, `Unknown Skill domain ${item.domainId} for ${id}`)
    assert(
      path,
      `Unknown Skill path ${item.domainId}/${item.subjectId}/${item.directionId} for ${id}`
    )
    const publicCopy = SKILL_PUBLIC_COPY[id] ?? {}
    const metadata = metadataById.get(id.toLowerCase())
    const official = officialMetadataById.get(id.toLowerCase()) ?? {}
    builtIn.push({
      id,
      slug: id,
      name: publicCopy.name ?? item.name,
      description: publicCopy.description ?? item.description,
      domainId: item.domainId,
      domainLabel: domain.label,
      domainShort: domain.short,
      subjectId: item.subjectId,
      subjectLabel: path.subjectLabel,
      directionId: item.directionId,
      directionLabel: path.directionLabel,
      availability: 'builtin',
      updatedAt: metadata?.updatedAt ?? null,
      tags: [],
      input: typeof official.input === 'string' ? official.input : '',
      requirements: Array.isArray(official.requirements) ? official.requirements.map(String) : [],
      output: typeof official.output === 'string' ? official.output : '',
      runNote: typeof official.riskNote === 'string' ? official.riskNote : '',
      evidenceLabel: publicSkillEvidenceLabel(metadata)
    })
  }

  const builtInById = new Map(builtIn.map((skill) => [skill.id.toLowerCase(), skill]))

  const skills = [...builtInById.values()].sort((left, right) => {
    const domainOrder = SKILL_DOMAINS.findIndex((domain) => domain.id === left.domainId)
    const rightDomainOrder = SKILL_DOMAINS.findIndex((domain) => domain.id === right.domainId)
    return (
      domainOrder - rightDomainOrder ||
      left.subjectLabel.localeCompare(right.subjectLabel, 'zh-CN') ||
      left.directionLabel.localeCompare(right.directionLabel, 'zh-CN') ||
      left.name.localeCompare(right.name, 'zh-CN')
    )
  })

  const skillsById = new Map(skills.map((skill) => [skill.id.toLowerCase(), skill]))
  const packageEntries = [
    { ...packageCatalog.basePackage, kind: 'base' },
    ...packageCatalog.packages.map((entry) => ({ ...entry, kind: 'package' }))
  ]
  const packageBySkillId = new Map()
  const resolvedPackages = packageEntries.map((entry) => {
    const visibleSkillIds = entry.skillIds.filter((id) => !internalIds.has(id.toLowerCase()))
    const visibleSkills = visibleSkillIds.map((id) => skillsById.get(id.toLowerCase()))
    assert(
      visibleSkills.every(Boolean),
      `Package ${entry.id} contains a Skill without public presentation`
    )
    const resolvedPackage = {
      id: entry.id,
      name: entry.kind === 'base' ? '基础预装' : entry.name,
      englishName: entry.englishName,
      description: entry.description,
      domainId: entry.domainId,
      kind: entry.kind,
      count: entry.count,
      visibleCount: visibleSkills.length
    }
    for (const id of visibleSkillIds) {
      const normalized = id.toLowerCase()
      assert(!packageBySkillId.has(normalized), `Skill ${id} belongs to more than one package`)
      packageBySkillId.set(normalized, resolvedPackage)
    }
    return resolvedPackage
  })

  for (const skill of skills) {
    const skillPackage = packageBySkillId.get(skill.id.toLowerCase())
    assert(skillPackage, `Skill ${skill.id} is not assigned to a research package`)
    skill.packageId = skillPackage.id
    skill.packageName = skillPackage.name
    skill.packageKind = skillPackage.kind
  }

  assert(
    builtIn.length === EXPECTED.builtInSkills,
    `Built-in Skill count changed: ${builtIn.length}`
  )
  assert(
    skills.length === EXPECTED.detailSkills,
    `Discoverable Skill count changed: ${skills.length}`
  )
  assert(
    new Set(packageCatalog.packages.flatMap((entry) => entry.skillIds)).size ===
      EXPECTED.onDemandSkills,
    'Research package membership contains duplicate Skill ids'
  )
  assert(
    packageCatalog.packages.reduce((total, entry) => total + entry.count, 0) ===
      EXPECTED.onDemandSkills,
    'Research package counts do not add up to the on-demand total'
  )
  assert(
    skills.every((skill) => /^[a-z0-9][a-z0-9-]*$/.test(skill.slug)),
    'A Skill slug is not safe for a static detail page.'
  )

  const basePackage = resolvedPackages.find((entry) => entry.kind === 'base')
  const preinstalledBrowsable = basePackage?.visibleCount ?? 0
  const runtimeInternal = EXPECTED.officialSkills - skills.length
  assert(
    EXPECTED.canonicalSkills === EXPECTED.officialSkills + EXPECTED.cloudPackages,
    'Canonical Skill total must equal the local library plus cloud packages'
  )
  assert(
    EXPECTED.userSelectableSkills === EXPECTED.canonicalSkills - internalIds.size,
    'User-selectable Skill total must exclude runtime-internal tools'
  )
  assert(
    EXPECTED.installableSkills === EXPECTED.onDemandSkills + EXPECTED.cloudPackages,
    'Installable Skill total must equal local on-demand plus cloud packages'
  )
  assert(
    runtimeInternal === internalIds.size,
    `Runtime-internal Skill count changed: ${runtimeInternal} (${internalIds.size})`
  )
  assert(
    preinstalledBrowsable === EXPECTED.preinstalledSkills - internalIds.size,
    `Browsable preinstalled Skill count changed: ${preinstalledBrowsable}`
  )

  const domains = SKILL_DOMAINS.map((domain) => ({
    ...domain,
    count: skills.filter((skill) => skill.domainId === domain.id).length,
    subjects: [
      ...new Set(
        skills.filter((skill) => skill.domainId === domain.id).map((skill) => skill.subjectLabel)
      )
    ]
  }))

  return {
    skills,
    domains,
    basePackage,
    packages: resolvedPackages.filter((entry) => entry.kind === 'package'),
    counts: {
      canonical: EXPECTED.canonicalSkills,
      userSelectable: EXPECTED.userSelectableSkills,
      localLibrary: EXPECTED.officialSkills,
      cloud: EXPECTED.cloudPackages,
      installable: EXPECTED.installableSkills,
      official: EXPECTED.officialSkills,
      preinstalled: EXPECTED.preinstalledSkills,
      preinstalledBrowsable,
      packages: EXPECTED.researchPackages,
      onDemand: EXPECTED.onDemandSkills,
      builtIn: builtIn.length,
      detailPages: skills.length,
      browsable: skills.length,
      runtimeInternal,
      discoverable: EXPECTED.discoverableSkills
    }
  }
}

function buildConnectorData() {
  const connectorsById = parseConnectorCatalog()

  const connectors = []
  for (const [id, entry] of connectorsById) {
    const { domainId, subjectId, directionId } = entry.navigation
    const domain = connectorDomainById.get(domainId)
    assert(domain, `Unknown connector domain ${domainId} for ${id}`)
    assert(subjectId && directionId, `Connector ${id} navigation is incomplete`)
    connectors.push({
      id,
      name: entry.displayNameZh,
      description: entry.descriptionZh,
      domainId,
      domainLabel: domain.label,
      requiresNcbi: entry.requiresNcbi
    })
  }

  connectors.sort(
    (left, right) =>
      CONNECTOR_DOMAINS.findIndex((domain) => domain.id === left.domainId) -
        CONNECTOR_DOMAINS.findIndex((domain) => domain.id === right.domainId) ||
      left.name.localeCompare(right.name, 'zh-CN')
  )
  assert(connectors.length === EXPECTED.connectors, `Connector count changed: ${connectors.length}`)
  return {
    connectors,
    domains: CONNECTOR_DOMAINS.map((domain) => ({
      ...domain,
      count: connectors.filter((connector) => connector.domainId === domain.id).length
    })),
    counts: { catalog: connectors.length }
  }
}

function buildDatabaseSourceData() {
  const catalogFile = join(REPO_ROOT, 'src/shared/soma-database-sources.generated.ts')
  const sourceCatalogFile = join(
    REPO_ROOT,
    'src/renderer/src/pages/soma/soma-database-source-catalog.ts'
  )
  const entries = readExportedTsArray('SOMA_DATABASE_SOURCES', catalogFile)
  const domains = readExportedTsArray('SOMA_DATABASE_SOURCE_DOMAINS', sourceCatalogFile)

  assert(
    entries.length === EXPECTED.databaseSources,
    `Database source count changed: ${entries.length}`
  )
  const sourceDomainByCategory = new Map(
    domains.flatMap((domain) =>
      (domain.sourceCategoryIds ?? [domain.id]).map((category) => [category, domain])
    )
  )
  const priorityRank = { P0: 0, P1: 1, P2: 2 }
  const sources = entries
    .map((source) => {
      const sourceDomain = sourceDomainByCategory.get(source.category)
      assert(sourceDomain, `Unknown database category ${source.category}`)
      return {
        id: source.id,
        slug: source.slug,
        name: source.name,
        englishName: source.englishName,
        category: source.category,
        domainId: sourceDomain.id,
        categoryLabel: source.categoryLabel,
        resourceType: source.resourceType,
        priority: source.priority,
        accessMode: source.accessMode,
        accessState: source.accessState,
        dataLevel: source.dataLevel,
        officialHome: source.officialHome,
        officialDocs: source.officialDocs,
        capabilities: source.capabilities,
        summary: source.summary,
        monogram: source.monogram
      }
    })
    .sort(
      (left, right) =>
        domains.findIndex((domain) => domain.id === left.domainId) -
          domains.findIndex((domain) => domain.id === right.domainId) ||
        (priorityRank[left.priority] ?? 9) - (priorityRank[right.priority] ?? 9) ||
        left.name.localeCompare(right.name, 'zh-CN')
    )

  const sourceDomains = domains.map((domain) => ({
    id: domain.id,
    label: domain.zhLabel,
    description: domain.zhDescription,
    count: sources.filter((source) => source.domainId === domain.id).length
  }))
  const accessCounts = sources.reduce((counts, source) => {
    counts[source.accessState] = (counts[source.accessState] ?? 0) + 1
    return counts
  }, {})

  return {
    sources,
    domains: sourceDomains,
    counts: {
      sources: sources.length,
      categories: sourceDomains.length,
      access: accessCounts
    }
  }
}

function versionParts(version) {
  return String(version)
    .split(/[.+-]/)
    .slice(0, 3)
    .map((part) => Number.parseInt(part, 10) || 0)
}

function compareVersions(left, right) {
  const a = versionParts(left)
  const b = versionParts(right)
  return a[0] - b[0] || a[1] - b[1] || a[2] - b[2]
}

function extractBullets(markdown, headings) {
  for (const heading of headings) {
    const escaped = escapeRegExp(heading)
    const match = new RegExp(`^##\\s+${escaped}\\s*$`, 'mu').exec(markdown)
    if (!match) continue
    const start = match.index + match[0].length
    const rest = markdown.slice(start)
    const next = /^##\s+/mu.exec(rest)
    const section = next ? rest.slice(0, next.index) : rest
    return [...section.matchAll(/^\s*[-*]\s+(.+)$/gmu)]
      .map((item) => item[1].replace(/\*\*/g, '').trim())
      .filter(Boolean)
      .slice(0, 8)
  }
  return []
}

function extractFigureTitle(file) {
  const source = readText(file)
  const aria = /aria-label="([^"]+)"/u.exec(source)?.[1]
  if (aria) return aria
  const title = /<title[^>]*>([^<]+)<\/title>/u.exec(source)?.[1]
  if (title) return title
  const text = /<text[^>]*font-size="(?:1[6-9]|2[0-9])[^>]*>([^<]+)<\/text>/u.exec(source)?.[1]
  return text || '案例结果图'
}

function readOpsPublicCases() {
  assert(
    existsSync(OPS_PUBLIC_CASES_PATH),
    'Missing website/data/ops-public-cases.json; run npm run website:sync-cases.'
  )
  const snapshot = readJson(OPS_PUBLIC_CASES_PATH)
  assert(
    snapshot?.schema === 'soma-ops-public-cases/v1',
    'website/data/ops-public-cases.json has an unsupported schema.'
  )
  assert(Array.isArray(snapshot.items), 'The Ops public-case snapshot has no items array.')
  const items = snapshot.items
  assert(
    items.every(
      (item) =>
        item?.listingStatus === 'published' &&
        typeof item.caseId === 'string' &&
        item.caseId.length > 0 &&
        typeof item.version === 'string' &&
        item.version.length > 0
    ),
    'The Ops public-case snapshot contains a non-published or malformed case.'
  )
  assert(
    new Set(items.map((item) => item.caseId)).size === items.length,
    'The Ops public-case snapshot contains duplicate case ids.'
  )
  return snapshot
}

function buildCaseData() {
  const publicCatalog = readOpsPublicCases()
  const publishedByCaseId = new Map(publicCatalog.items.map((item) => [item.caseId, item]))
  const casesRoot = join(REPO_ROOT, 'resources/cases')
  const caseIds = readdirSync(casesRoot, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
  const cases = []

  for (const id of caseIds) {
    const product = publishedByCaseId.get(id)
    if (!product) continue
    const versions = readdirSync(join(casesRoot, id), { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name)
      .filter((version) => existsSync(join(casesRoot, id, version, 'case.yaml')))
      .sort(compareVersions)
    const version = product.version
    assert(
      versions.includes(version),
      `${id}: Ops published version ${version} is not in resources/cases.`
    )
    const root = join(casesRoot, id, version)
    const manifest = YAML.parse(readText(join(root, 'case.yaml')))
    const dataManifestPath = join(root, 'data/manifest.yaml')
    const dataManifest = existsSync(dataManifestPath)
      ? YAML.parse(readText(dataManifestPath))
      : { datasets: [] }
    const summaryPath = join(root, 'results/summary.md')
    const summaryMarkdown = existsSync(summaryPath) ? readText(summaryPath) : ''
    const runSummaryPath = join(root, 'evidence/run-summary.json')
    const runSummary = existsSync(runSummaryPath) ? readJson(runSummaryPath) : null

    const datasets = (dataManifest.datasets ?? []).map((dataset) => ({
      id: dataset.id,
      name: dataset.name,
      source: dataset.source?.name ?? '',
      accession: dataset.source?.accession ?? '',
      access: dataset.access ?? 'unknown',
      redistribution: dataset.redistribution ?? 'unknown',
      allowsCaseSale: dataset.license?.allowsCaseSale ?? 'pending-review',
      files: Array.isArray(dataset.files) ? dataset.files.length : 0,
      bytes: Array.isArray(dataset.files)
        ? dataset.files.reduce((total, file) => total + (file.sizeBytes ?? 0), 0)
        : 0
    }))
    const licenseAllowed =
      datasets.length > 0 && datasets.every((dataset) => dataset.allowsCaseSale === 'allowed')
    const figuresRoot = join(root, 'results/figures')
    const figures = existsSync(figuresRoot)
      ? readdirSync(figuresRoot)
          .filter((name) => name.toLowerCase().endsWith('.svg'))
          .sort()
          .map((name) => ({
            source: join(figuresRoot, name),
            file: `assets/figures/${id}/${name}`,
            label: FIGURE_LABELS[name] ?? extractFigureTitle(join(figuresRoot, name))
          }))
      : []
    const pricingEligibility = manifest.pricingEligibility ?? 'not-for-sale'
    const saleEligible =
      licenseAllowed && pricingEligibility !== 'not-for-sale' && pricingEligibility !== 'not-sale'
    const workflowSteps = Array.isArray(manifest.workflow?.steps) ? manifest.workflow.steps : []
    const publicCopy = CASE_PUBLIC_COPY[id] ?? {}

    cases.push({
      id,
      version,
      productId: product.id,
      sku: product.sku,
      title: product.title,
      summary: product.summary,
      question: publicCopy.question ?? manifest.researchQuestion,
      domain: product.metadata?.domain ?? publicCopy.domain ?? manifest.domain,
      domainTags: manifest.domainTags ?? [],
      difficulty: manifest.difficulty,
      estimatedMinutes: manifest.estimatedMinutes,
      pricingEligibility,
      accessType: product.accessType,
      priceCents: product.priceCents,
      currency: product.currency,
      accessLabel: product.accessType === 'free' ? '免费获取' : '按运营目录提供',
      saleEligible,
      licenseAllowed,
      licenseLabel: licenseAllowed ? '来源许可已通过' : '来源许可审核中',
      listingStatus: product.listingStatus,
      listingLabel: '已上架',
      independentWindowsReplay: false,
      runId: runSummary?.runId ?? null,
      verificationStatus: runSummary?.status ?? 'unverified',
      verificationMode: runSummary?.verificationMode ?? 'unknown',
      verifiedAt: runSummary?.verifiedAt ?? null,
      stepCount: workflowSteps.length,
      outputs: workflowSteps.reduce((total, step) => total + (step.outputs?.length ?? 0), 0),
      steps: workflowSteps.map((step, index) => ({
        index: index + 1,
        id: step.id,
        label: STEP_LABELS[step.id] ?? step.id.replaceAll('-', ' '),
        success: Array.isArray(step.successCriteria) ? (step.successCriteria[0] ?? '') : '',
        minutes: step.estimatedMinutes ?? null
      })),
      variables: Array.isArray(manifest.variables)
        ? manifest.variables.map((variable) => ({
            id: variable.id,
            label: variable.label,
            description: variable.description,
            defaultValue: variable.defaultValue
          }))
        : [],
      datasets,
      sourceNames: [...new Set(datasets.map((dataset) => dataset.source).filter(Boolean))],
      downloadBytes: datasets.reduce((total, dataset) => total + dataset.bytes, 0),
      dataFileCount: datasets.reduce((total, dataset) => total + dataset.files, 0),
      rawDataBundled: manifest.dataManifest?.rawDataBundled === true,
      figures,
      limits: extractBullets(summaryMarkdown, ['限制', '已知限制', 'Limitations', 'Boundaries']),
      root: relative(REPO_ROOT, root)
    })
  }

  cases.sort((left, right) => {
    const leftIndex = CASE_ORDER.indexOf(left.id)
    const rightIndex = CASE_ORDER.indexOf(right.id)
    return (leftIndex < 0 ? 999 : leftIndex) - (rightIndex < 0 ? 999 : rightIndex)
  })
  assert(
    cases.length === publishedByCaseId.size,
    `Website can render ${cases.length} published cases, but Ops published ${publishedByCaseId.size}.`
  )
  return cases
}

// The website describes what the public channel actually serves. A local electron-builder
// candidate is not public just because it exists in dist/: reading it here previously made the
// download and integrity pages advertise bytes that production did not serve.
export function readPublicReleaseData(snapshotPath = PUBLIC_RELEASE_PATH) {
  const snapshot = readJson(snapshotPath)
  assert(
    PUBLIC_RELEASE_SCHEMAS.has(snapshot?.schema),
    'Public release snapshot has an unsupported schema'
  )
  assert(snapshot.channel === 'stable', 'Public release snapshot must describe the stable channel')
  assert(
    typeof snapshot.version === 'string' && STABLE_VERSION.test(snapshot.version),
    'Public release snapshot has an invalid version'
  )
  const expectedDownloadFiles = (key) =>
    key === 'win-x64'
      ? `Soma-${snapshot.version}-win-x64-setup.exe`
      : key === 'mac-arm64' || key === 'mac-x64'
        ? `Soma-${snapshot.version}-${key}.dmg`
        : null
  const rawDownloads =
    snapshot.schema === 'soma-public-release/v2'
      ? snapshot.downloads
      : snapshot.installer
        ? {
            'win-x64': {
              ...snapshot.installer,
              url: snapshot.source?.installerUrl,
              label: 'Windows 10 19041+ / 11 x64 · Win11 ARM64 模拟运行'
            }
          }
        : null
  assert(rawDownloads && typeof rawDownloads === 'object', 'Public release has no downloads')
  const downloads = {}
  for (const [key, download] of Object.entries(rawDownloads)) {
    const expectedFile = expectedDownloadFiles(key)
    assert(expectedFile, `Public release has an unsupported download: ${key}`)
    assert(download && typeof download === 'object', `Public release download ${key} is invalid`)
    assert(download.file === expectedFile, `Public release ${key} file name is invalid`)
    assert(
      Number.isSafeInteger(download.bytes) && download.bytes > 0,
      `Public release ${key} size is invalid`
    )
    assert(
      typeof download.sha256 === 'string' && SHA256.test(download.sha256),
      `Public release ${key} SHA-256 is invalid`
    )
    assert(
      typeof download.url === 'string' && new URL(download.url).protocol === 'https:',
      `Public release ${key} URL is invalid`
    )
    assert(
      new URL(download.url).pathname.split('/').pop() === expectedFile,
      `Public release ${key} URL does not end with its file name`
    )
    downloads[key] = {
      platform: key,
      label: typeof download.label === 'string' ? download.label : key,
      file: download.file,
      bytes: download.bytes,
      sha256: download.sha256,
      url: download.url
    }
  }
  assert(
    downloads['mac-arm64'] === undefined || downloads['mac-x64'] !== undefined,
    'macOS arm64 and x64 must be published together'
  )
  assert(
    downloads['mac-x64'] === undefined || downloads['mac-arm64'] !== undefined,
    'macOS arm64 and x64 must be published together'
  )
  assert(Object.keys(downloads).length > 0, 'Public release has no supported downloads')
  assert(Array.isArray(snapshot.blockers), 'Public release blockers must be an array')
  const blockers = snapshot.blockers
    .filter((blocker) => typeof blocker === 'string' && blocker.length > 0)
    .sort()
  assert(blockers.length === snapshot.blockers.length, 'Public release blockers must contain codes')

  return {
    version: snapshot.version,
    channel: snapshot.channel,
    publicDownloadReady: snapshot.releaseEligible === true,
    releaseEligible: snapshot.releaseEligible === true,
    downloads,
    installer:
      downloads['win-x64'] === undefined
        ? null
        : {
            file: downloads['win-x64'].file,
            bytes: downloads['win-x64'].bytes,
            sha256: downloads['win-x64'].sha256
          },
    // Keep the real signature state separate from eligibility blockers: accepting the unsigned
    // risk removes WINDOWS_INSTALLER_UNSIGNED from blockers, but the download page must still
    // disclose that the installer is unsigned.
    signature:
      snapshot.signature && typeof snapshot.signature === 'object'
        ? {
            authenticode: snapshot.signature.authenticode ?? null,
            timestamped: snapshot.signature.timestamped === true,
            signatureRiskAccepted: snapshot.signature.signatureRiskAccepted === true,
            platforms:
              snapshot.signature.platforms && typeof snapshot.signature.platforms === 'object'
                ? snapshot.signature.platforms
                : null
          }
        : null,
    blockers,
    worktreeDirty: false,
    source: snapshot.source ?? null
  }
}

function readReleaseData() {
  return readPublicReleaseData()
}

export function buildSomaData() {
  const skillData = buildSkillData()
  const connectorData = buildConnectorData()
  const databaseSourceData = buildDatabaseSourceData()
  const cases = buildCaseData()
  const release = readReleaseData()

  return {
    source: {
      skills: 'resources/skills/manifest.json + official/Shop presentation',
      connectors: 'packages/connector-builtins/src/catalog.ts',
      databaseSources:
        'src/renderer/src/pages/soma/soma-database-sources.generated.ts + database source catalog',
      cases:
        'website/data/ops-public-cases.json + resources/cases/<id>/<published-version> + verified run summaries',
      release: 'website/data/public-release.json (verified from the public stable channel)'
    },
    expected: EXPECTED,
    skills: skillData.skills,
    skillDomains: skillData.domains,
    skillCounts: skillData.counts,
    skillBasePackage: skillData.basePackage,
    skillPackages: skillData.packages,
    connectors: connectorData.connectors,
    connectorDomains: connectorData.domains,
    connectorCounts: connectorData.counts,
    databaseSources: databaseSourceData.sources,
    databaseSourceDomains: databaseSourceData.domains,
    databaseSourceCounts: databaseSourceData.counts,
    cases,
    release
  }
}

export { CONNECTOR_DOMAINS, EXPECTED, FIGURE_LABELS, SKILL_DOMAINS, TEXT_FIGURE_FILES }
