#!/usr/bin/env node
import fs from 'node:fs'
import path from 'node:path'
import { spawnSync } from 'node:child_process'

const root = path.resolve(import.meta.dirname, '..')
const somaSkillsRoot = path.join(root, 'resources', 'skills')
const somaManifestPath = path.join(somaSkillsRoot, 'manifest.json')
const somaMarketPath = path.join(somaSkillsRoot, 'marketplace-skills.json')
const somaAuditRoot = path.join(
  root,
  'resources',
  'skill-audit-evidence',
  'inventory',
  '2026-11-14',
  'skills'
)
const packageCatalogPath = path.join(root, 'src', 'shared', 'soma-skill-packages.generated.ts')
const codarRoot = 'D:\\Desktop\\Codar技能包_25个'
const codarCsvPath = path.join(codarRoot, '01_技能总表.csv')
const codarCatalogPath = path.join(
  codarRoot,
  '00 通用科研与数据服务',
  'nf-core流程选择与比较',
  'references',
  '流程目录.json'
)
const outDir = path.join(root, 'docs', 'audit')
const dateTag = '20261115'

// 人工比对完成：Soma 版本内容更深、许可已声明，Codar 侧仅作为重复项抑制。
const confirmedSemanticDuplicatePairs = new Map([
  ['03-epigenomics-cut-run', 'bio-chip-seq-cut-and-run-tag'],
  ['grna-design-scaffold-replace', 'bio-genome-engineering-grna-design']
])

const out = {
  master: path.join(outDir, `soma-codar-master-ledger-${dateTag}.csv`),
  summary: path.join(outDir, `soma-codar-master-ledger-summary-${dateTag}.md`),
  duplicates: path.join(outDir, `soma-codar-duplicates-${dateTag}.csv`),
  license: path.join(outDir, `soma-codar-license-review-${dateTag}.csv`),
  risk: path.join(outDir, `soma-codar-risk-review-${dateTag}.csv`),
  thin: path.join(outDir, `soma-codar-thin-text-${dateTag}.csv`),
  gaps: path.join(outDir, `soma-codar-gap-candidates-${dateTag}.csv`),
  nfcore: path.join(outDir, `soma-codar-nfcore-catalog-${dateTag}.csv`),
  canonical: path.join(outDir, `soma-codar-canonical-registry-${dateTag}.csv`)
}

const readText = (file) => fs.readFileSync(file, 'utf8')
const readJson = (file) => JSON.parse(readText(file))
const assert = (condition, message) => {
  if (!condition) throw new Error(message)
}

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
      } else if (char === '"') {
        quoted = false
      } else {
        field += char
      }
      continue
    }
    if (char === '"') {
      quoted = true
    } else if (char === ',') {
      row.push(field)
      field = ''
    } else if (char === '\n') {
      row.push(field.replace(/\r$/, ''))
      if (row.some((value) => value !== '')) rows.push(row)
      row = []
      field = ''
    } else {
      field += char
    }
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

function walkFiles(directory) {
  if (!fs.existsSync(directory)) return []
  const files = []
  const visit = (current) => {
    for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
      const absolute = path.join(current, entry.name)
      if (entry.isDirectory()) visit(absolute)
      else if (entry.isFile()) files.push(absolute)
    }
  }
  visit(directory)
  return files
}

function parseFrontmatter(text) {
  const match = text.match(/^---\r?\n([\s\S]*?)\r?\n---/)
  return match?.[1] ?? ''
}

function frontmatterValue(frontmatter, key) {
  const match = new RegExp(`^${key}:\\s*(.*)$`, 'm').exec(frontmatter)
  return match ? match[1].trim().replace(/^["']|["']$/g, '') : ''
}

function normalizeName(value) {
  return String(value || '')
    .toLowerCase()
    .replace(/[\s\-_（）()【】[\]：:，,。.、/\\+&]/g, '')
}

function bigrams(value) {
  const normalized = normalizeName(value)
  const result = []
  for (let index = 0; index < normalized.length - 1; index += 1) {
    result.push(normalized.slice(index, index + 2))
  }
  return result
}

function diceSimilarity(left, right) {
  const a = bigrams(left)
  const b = bigrams(right)
  if (a.length === 0 || b.length === 0) return 0
  const counts = new Map()
  for (const token of a) counts.set(token, (counts.get(token) ?? 0) + 1)
  let overlap = 0
  for (const token of b) {
    const count = counts.get(token) ?? 0
    if (count > 0) {
      overlap += 1
      counts.set(token, count - 1)
    }
  }
  return (2 * overlap) / (a.length + b.length)
}

function tokens(value) {
  return new Set(
    String(value || '')
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((token) => token.length > 2)
  )
}

function tokenSimilarity(left, right) {
  const a = tokens(left)
  const b = tokens(right)
  if (a.size < 2 || b.size < 2) return 0
  let overlap = 0
  for (const token of a) if (b.has(token)) overlap += 1
  return overlap / (a.size + b.size - overlap)
}

function shorten(value, limit = 180) {
  const text = String(value || '')
    .replace(/\s+/g, ' ')
    .trim()
  return text.length > limit ? `${text.slice(0, limit)}…` : text
}

function licenseInfo(rawLicense, { source = 'none', declaredLabel = '' } = {}) {
  const raw = String(rawLicense || '').trim()
  if (!raw) {
    if (source === 'market')
      return {
        kind: 'none',
        clearance: 'metadata-missing',
        commercial: 'not-listed',
        declared: '',
        source
      }
    return { kind: 'none', clearance: 'missing', commercial: 'missing', declared: '', source }
  }
  const declared = declaredLabel || shorten(raw, 160)
  const classify = (kind, clearance, commercial) => ({
    kind,
    clearance,
    commercial,
    declared,
    source
  })
  if (/Anthropic|All rights reserved|Proprietary|confidential/i.test(raw))
    return classify('proprietary-anthropic', 'blocked', 'blocked')
  if (/non[- ]?commercial|CC[- ]?BY[- ]?NC|CC BY NC/i.test(raw))
    return classify('conditional-noncommercial', 'conditional', 'review-required')
  if (/no[- ]?deriv|CC[- ]?BY[- ]?ND/i.test(raw))
    return classify('conditional-noderivatives', 'conditional', 'review-required')
  if (/PathML|dependency GPL|GPL-2\.0|GPL-3|GPLv3|AGPL|GNU GENERAL PUBLIC/i.test(raw))
    return classify('conditional-copyleft', 'conditional', 'review-required')
  if (/IDC|data license|数据许可混合|non-commercial terms|API non-commercial/i.test(raw))
    return classify('conditional-data-terms', 'conditional', 'review-required')
  if (/NOASSERTION/i.test(raw)) return classify('unknown', 'unknown', 'review-required')
  if (/pola-rs\/polars/i.test(raw))
    return classify('MIT', 'open-declared', 'likely-allowed-with-attribution')
  if (/matplotlib|PSF/i.test(raw))
    return classify('PSF', 'open-declared', 'likely-allowed-with-attribution')
  if (/creativecommons.*by\/4|CC[- ]?BY[- ]?4/i.test(raw))
    return classify('CC-BY-4.0', 'open-declared', 'likely-allowed-with-attribution')
  if (/Creative Commons|CC[- ]?BY/i.test(raw))
    return classify('CC-BY', 'open-declared', 'likely-allowed-with-attribution')
  if (/MIT|Permission is hereby granted, free of charge/i.test(raw))
    return classify('MIT', 'open-declared', 'likely-allowed-with-attribution')
  if (/Apache/i.test(raw))
    return classify('Apache-2.0', 'open-declared', 'likely-allowed-with-attribution')
  if (/BSD/i.test(raw)) return classify('BSD', 'open-declared', 'likely-allowed-with-attribution')
  if (/Biopython/i.test(raw)) return classify('Biopython', 'review-other', 'review-required')
  if (/https?:\/\//i.test(raw)) return classify('declared-url', 'unknown', 'review-required')
  return classify('other', 'review-other', 'review-required')
}

function pythonSyntaxFor(files) {
  if (files.length === 0)
    return {
      status: 'not-applicable',
      checked: 0,
      passed: 0,
      failed: 0,
      unavailable: false,
      errors: []
    }
  const command =
    process.env.SOMA_LEDGER_PYTHON || (process.platform === 'win32' ? 'python' : 'python3')
  const errors = []
  let checked = 0
  let passed = 0
  let failed = 0
  for (const file of files) {
    const result = spawnSync(
      command,
      ['-c', 'import ast,sys; ast.parse(open(sys.argv[1], encoding="utf-8").read())', file],
      { encoding: 'utf8', windowsHide: true }
    )
    if (result.error?.code === 'ENOENT')
      return {
        status: 'unavailable',
        checked,
        passed,
        failed,
        unavailable: true,
        errors: ['python-not-found']
      }
    checked += 1
    if (result.status === 0) passed += 1
    else {
      failed += 1
      errors.push(`${path.basename(file)}: ${shorten(result.stderr || result.stdout, 160)}`)
    }
  }
  return {
    status: failed === 0 ? 'passed' : 'failed',
    checked,
    passed,
    failed,
    unavailable: false,
    errors: errors.slice(0, 10)
  }
}

function collectMetrics(directory, { checkPythonSyntax = false } = {}) {
  const files = walkFiles(directory)
  const skillMd = path.join(directory, 'SKILL.md')
  const text = fs.existsSync(skillMd) ? readText(skillMd) : ''
  const frontmatter = parseFrontmatter(text)
  const licenseFiles = files.filter((file) =>
    /(^|[\\/])(LICENSE|LICENCE|COPYING)(\.|$)/i.test(file)
  )
  const licenseText = licenseFiles.map((file) => readText(file)).join('\n\n')
  const scriptFiles = files.filter((file) => /\.(py|r|sh|ps1|js|mjs)$/i.test(file))
  const pythonFiles = files.filter((file) => /\.py$/i.test(file))
  const rFiles = files.filter((file) => /\.r$/i.test(file))
  const shellFiles = files.filter((file) => /\.sh$/i.test(file))
  const referenceFiles = files.filter((file) => /(^|[\\/])references?([\\/]|$)/i.test(file))
  const testFiles = files.filter((file) => /(^|[\\/])(tests?|fixtures?)([\\/]|$)/i.test(file))
  const upstreamMatch = text.match(/https:\/\/github\.com\/[^\s)`\]]+/i)
  return {
    skillMd,
    text,
    frontmatter,
    bytes: fs.existsSync(skillMd) ? fs.statSync(skillMd).size : 0,
    fileCount: files.length,
    scriptCount: scriptFiles.length,
    pythonCount: pythonFiles.length,
    rCount: rFiles.length,
    shellCount: shellFiles.length,
    referenceFileCount: referenceFiles.length,
    testFileCount: testFiles.length,
    licenseFileCount: licenseFiles.length,
    licenseText,
    licenseFiles,
    frontmatterName: frontmatterValue(frontmatter, 'name'),
    frontmatterDescription: frontmatterValue(frontmatter, 'description'),
    frontmatterLicense: frontmatterValue(frontmatter, 'license'),
    frontmatterToolType: frontmatterValue(frontmatter, 'tool_type'),
    frontmatterCategory: frontmatterValue(frontmatter, 'category'),
    hasSomaMetadata: /(^|\n)soma:\s*/m.test(frontmatter),
    upstreamUrl: upstreamMatch?.[0] ?? '',
    pythonSyntax: checkPythonSyntax
      ? pythonSyntaxFor(pythonFiles)
      : { status: 'not-checked', checked: 0, passed: 0, failed: 0, unavailable: false, errors: [] }
  }
}

function riskTagsFor(name, description = '') {
  const primary = String(name || '')
  const secondary = String(description || '')
  const highRules = [
    ['forensic', /法医|forensic|亲缘鉴定|个体识别|Y-STR|Y-SNP/i],
    [
      'clinical-decision',
      /临床决策|诊断建议|诊断建模|诊断报告|治疗计划|患者分层|精准治疗|用药方案|剂量调整|clinical decision|treatment recommendation|diagnosis recommendation/i
    ],
    [
      'crispr',
      /CRISPR|gRNA|pegRNA|碱基编辑|base editing|\bHDR\b|先导编辑|prime editing|off-target|脱靶/i
    ],
    ['biosafety', /病原|病毒|毒素|生物安全|gain-of-function|dual-use|两用/i],
    ['patient-data', /PHI|EHR|电子病历|患者数据|可识别信息|identifiable patient/i]
  ]
  const mediumRules = [
    ['clinical-research', /临床试验|临床研究|患者|队列|诊断|治疗|clinical|patient|trial/i],
    ['regulatory', /监管|法规|CDISC|FDA|EMA|NMPA|申报|submission|regulatory/i],
    ['drug', /药物|ADMET|药代|剂量|drug|pharmac/i],
    ['genetic-privacy', /家系|亲缘|pedigree|kinship|遗传隐私/i],
    ['gene-editing', /基因编辑|gene editing|knockout|knock-in/i]
  ]
  const tags = highRules.filter(([, pattern]) => pattern.test(primary)).map(([tag]) => tag)
  for (const [tag, pattern] of mediumRules) {
    if (!tags.includes(tag) && pattern.test(`${primary} ${secondary}`)) tags.push(tag)
  }
  return tags
}

function riskLevelFor(tags) {
  if (
    tags.some((tag) =>
      ['forensic', 'clinical-decision', 'crispr', 'biosafety', 'patient-data'].includes(tag)
    )
  )
    return 'high'
  if (
    tags.some((tag) =>
      ['clinical-research', 'regulatory', 'drug', 'genetic-privacy', 'gene-editing'].includes(tag)
    )
  )
    return 'medium'
  return 'low'
}

function evidenceForSomaAudit(audit) {
  const level = audit?.classification ?? 'unverified'
  const reasons = Array.isArray(audit?.reasons) ? audit.reasons.join('; ') : ''
  if (level === 'workflow-verified')
    return { level: 'E4-executed', note: reasons || 'workflow evidence exists' }
  if (level === 'syntax-ok')
    return { level: 'E2-static-checked', note: reasons || 'syntax checked; workflow not proven' }
  if (level === 'dependency-blocked')
    return { level: 'E1-dependency-blocked', note: reasons || 'dependency blocked' }
  if (level === 'reference-only')
    return { level: 'E1-reference', note: reasons || 'reference/guidance only' }
  if (level === 'r-runtime-unavailable')
    return {
      level: 'E1-runtime-unavailable',
      note: reasons || 'R runtime unavailable at audit time'
    }
  return { level: 'E0-unverified', note: reasons || 'no execution evidence' }
}

function evidenceForCodar(metrics, { isCatalog, isNfcore }) {
  if (isCatalog)
    return { level: 'E2-catalog', note: 'pipeline metadata catalog; not an executed workflow' }
  if (metrics.pythonSyntax.status === 'passed')
    return {
      level: 'E2-static-checked',
      note: 'all Python files passed AST parse; workflow not run'
    }
  if (metrics.pythonSyntax.status === 'failed')
    return {
      level: 'E1-syntax-failed',
      note: `Python syntax failed: ${metrics.pythonSyntax.errors.join(' | ')}`
    }
  if (isNfcore)
    return { level: 'E1-reference', note: 'nf-core route metadata; execution_tested=false' }
  if (metrics.scriptCount > 0 || metrics.referenceFileCount > 0 || metrics.testFileCount > 0)
    return { level: 'E1-assets', note: 'assets present; syntax/execution not proven' }
  return { level: 'E0-unverified', note: 'text-only or metadata-only' }
}
function evidenceProfile(
  scope,
  metrics,
  { isCatalog = false, isNfcore = false, isMarket = false } = {}
) {
  if (isMarket)
    return {
      assetClass: 'metadata-only',
      requirement: 'package-artifact-license-review',
      minimum: 'package artifact + license + completeness review'
    }
  if (isCatalog)
    return {
      assetClass: 'catalog-index',
      requirement: 'catalog-schema-sample-query',
      minimum: 'schema validation + sample query + version check'
    }
  if (isNfcore)
    return {
      assetClass: 'workflow',
      requirement: 'nextflow-config-sample-run',
      minimum: 'nextflow config + representative sample profile run'
    }
  if (/mcp|connector|api/i.test(metrics.frontmatterToolType))
    return {
      assetClass: 'connector',
      requirement: 'contract-live-read',
      minimum: 'contract test + one live read'
    }
  if (metrics.scriptCount > 0 || metrics.testFileCount > 0)
    return {
      assetClass: 'executable',
      requirement: 'smoke-test-representative-run',
      minimum: 'smoke test + one representative run (synthetic or public sample)'
    }
  if (metrics.referenceFileCount > 0)
    return {
      assetClass: 'reference',
      requirement: 'source-version-expert-review',
      minimum: 'source/version + expert review + applicability boundaries'
    }
  return {
    assetClass: 'guided',
    requirement: 'dry-run-boundary-review',
    minimum: 'dry run + output boundary review'
  }
}

function qualityScore(row) {
  const evidence = {
    'E4-executed': 300,
    'E2-static-checked': 70,
    'E2-catalog': 50,
    'E1-assets': 25,
    'E1-reference': 20,
    'E1-dependency-blocked': 10,
    'E0-unverified': 0
  }
  return (
    (evidence[row.evidence_level] ?? 0) +
    Number(row.test_file_count || 0) * 20 +
    Number(row.script_count || 0) * 3 +
    Number(row.reference_file_count || 0) * 2 +
    Math.min(Number(row.skill_md_bytes || 0) / 1024, 120) +
    Number(row.file_count || 0) * 0.2
  )
}

function packageMetaFor(folder) {
  const file = path.join(codarRoot, folder, '_包信息.md')
  if (!fs.existsSync(file)) return {}
  const text = readText(file)
  return {
    version: /- 版本：`([^`]+)`/.exec(text)?.[1] ?? '',
    sha256: /- 包 SHA-256：`([a-f0-9]{64})`/i.exec(text)?.[1] ?? '',
    skillCount: Number(/- 技能数：(\d+)/.exec(text)?.[1] ?? 0),
    mcpCount: Number(/- MCP 连接器：(\d+)/.exec(text)?.[1] ?? 0),
    officialUrl: /- 官方包地址：(\S+)/.exec(text)?.[1] ?? ''
  }
}

function provisionalPackageFor(codarPackage) {
  const map = {
    '00': 'research-computing-data-engineering',
    '01': 'genomics-evolution-engineering',
    '02': 'population-genetics-causal-genomics',
    '03': 'epigenomics-regulation',
    '04': 'transcriptomics-single-cell',
    '05': 'transcriptomics-single-cell',
    '06': 'transcriptomics-single-cell',
    '07': 'proteomics-metabolomics-microbiome',
    '08': 'proteomics-metabolomics-microbiome',
    '09': 'proteomics-metabolomics-microbiome',
    10: 'systems-biology-multiomics',
    11: 'systems-biology-multiomics',
    12: 'structural-biology-dynamics',
    13: 'variant-clinical-genomics',
    14: 'variant-clinical-genomics',
    15: 'variant-clinical-genomics',
    16: 'proteomics-metabolomics-microbiome',
    17: 'clinical-pharmacology-safety',
    18: 'variant-clinical-genomics',
    20: 'imaging-pathology',
    21: 'systems-biology-multiomics',
    22: 'drug-discovery-chemistry',
    26: 'genomics-evolution-engineering'
  }
  return map[codarPackage] ?? ''
}

function csvEscape(value) {
  const text = value === null || value === undefined ? '' : String(value)
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
}

function writeCsv(file, rows, columns) {
  fs.writeFileSync(
    file,
    `\uFEFF${[columns.join(','), ...rows.map((row) => columns.map((column) => csvEscape(row[column])).join(','))].join('\n')}\n`,
    'utf8'
  )
}

function countBy(rows, field) {
  const counts = {}
  for (const row of rows) {
    const key = row[field] === '' || row[field] === undefined ? '(empty)' : String(row[field])
    counts[key] = (counts[key] ?? 0) + 1
  }
  return Object.fromEntries(
    Object.entries(counts).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
  )
}

function mdTable(object) {
  return [
    '| 项目 | 数量 |',
    '|---|---:|',
    ...Object.entries(object).map(([key, value]) => `| ${key} | ${value} |`)
  ].join('\n')
}

assert(fs.existsSync(codarRoot), `Codar root not found: ${codarRoot}`)
assert(fs.existsSync(codarCsvPath), `Codar skill table not found: ${codarCsvPath}`)
assert(fs.existsSync(codarCatalogPath), `Codar nf-core catalog not found: ${codarCatalogPath}`)

const manifest = readJson(somaManifestPath)
const market = readJson(somaMarketPath)
const codarCatalog = readJson(codarCatalogPath)
const packageCatalogText = readText(packageCatalogPath)
const packageCatalogMatch = packageCatalogText.match(
  /export const SOMA_SKILL_PACKAGE_CATALOG = (\{[\s\S]*\}) as const satisfies/
)
if (!packageCatalogMatch) throw new Error('Could not parse Soma package catalog')
const packageCatalog = JSON.parse(packageCatalogMatch[1])
const packageBySkillId = new Map()
for (const skillId of packageCatalog.basePackage.skillIds)
  packageBySkillId.set(skillId, {
    id: packageCatalog.basePackage.id,
    name: packageCatalog.basePackage.name,
    number: packageCatalog.basePackage.number
  })
for (const packageInfo of packageCatalog.packages) {
  for (const skillId of packageInfo.skillIds)
    packageBySkillId.set(skillId, {
      id: packageInfo.id,
      name: packageInfo.name,
      number: packageInfo.number
    })
}

const codarFolders = fs
  .readdirSync(codarRoot, { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .map((entry) => entry.name)
const codarPackageMeta = new Map(codarFolders.map((folder) => [folder, packageMetaFor(folder)]))
const somaLocal = manifest.skills.map((skill) => {
  const directory = path.join(somaSkillsRoot, skill.id)
  const metrics = collectMetrics(directory)
  const provenancePath = path.join(directory, 'PROVENANCE.json')
  const provenance = fs.existsSync(provenancePath) ? readJson(provenancePath) : {}
  const auditPath = path.join(somaAuditRoot, `${skill.id}.json`)
  const audit = fs.existsSync(auditPath) ? readJson(auditPath) : undefined
  const rawLicense = provenance.license || metrics.frontmatterLicense
  const license = licenseInfo(rawLicense, { source: 'provenance' })
  const tags = riskTagsFor(skill.name, skill.description)
  const isNfcore = skill.id.startsWith('nfcore-')
  const evidence = evidenceForSomaAudit(audit)
  const profile = evidenceProfile('soma-local', metrics, { isNfcore })
  const packageInfo = packageBySkillId.get(skill.id) ?? { id: '', name: '', number: '' }
  return {
    ledger_id: `soma-local:${skill.id}`,
    scope: 'soma-local',
    source_package: packageInfo.name,
    source_package_id: packageInfo.id,
    source_id: skill.id,
    display_name: skill.name,
    description: skill.description,
    source_path: directory,
    source_locator: `resources/skills/${skill.id}`,
    source_version: String(manifest.version ?? ''),
    source_hash: '',
    source_url: '',
    hash_verification: 'not-applicable',
    provenance_status: 'soma-manifest; soma-audit-2026-11-14',
    skill_md_bytes: metrics.bytes,
    file_count: metrics.fileCount,
    script_count: metrics.scriptCount,
    python_count: metrics.pythonCount,
    r_count: metrics.rCount,
    shell_count: metrics.shellCount,
    reference_file_count: metrics.referenceFileCount,
    test_file_count: metrics.testFileCount,
    license_file_count: metrics.licenseFileCount,
    tool_type: metrics.frontmatterToolType,
    category: metrics.frontmatterCategory,
    has_soma_metadata: metrics.hasSomaMetadata,
    license_declared: license.declared,
    license_kind: license.kind,
    license_source: license.source,
    license_clearance: license.clearance,
    commercial_status: license.commercial,
    evidence_level: evidence.level,
    evidence_class: profile.assetClass,
    evidence_requirement: profile.requirement,
    minimum_evidence: profile.minimum,
    evidence_note: evidence.note,
    audit_classification: audit?.classification ?? 'unverified',
    risk_level: riskLevelFor(tags),
    risk_tags: tags.join(';'),
    current_package: packageInfo.name,
    provisional_package: packageInfo.id,
    mapping_status: 'current',
    exact_group_size: 0,
    exact_group_role: 'unique',
    duplicate_status: 'unique',
    duplicate_relation: '',
    duplicate_of: '',
    similarity: '',
    canonical_id: skill.id,
    canonical_source: 'soma-local',
    is_canonical: 'true',
    upgrade_candidate_id: '',
    merge_action: '',
    disposition: 'KEEP_SOMA',
    recommended_action: 'keep',
    blocking_issue: '',
    thin_text: 'false',
    notes: audit?.reasons?.join('; ') ?? '',
    _normalizedName: normalizeName(skill.name),
    _normalizedId: String(skill.id).toLowerCase(),
    _quality: 0
  }
})

const somaMarket = market.skills.map((skill) => {
  const metrics = {
    frontmatterToolType: '',
    scriptCount: 0,
    testFileCount: 0,
    referenceFileCount: 0
  }
  const tags = riskTagsFor(skill.name, skill.description)
  const license = licenseInfo('', { source: 'market' })
  const profile = evidenceProfile('soma-market', metrics, { isMarket: true })
  return {
    ledger_id: `soma-market:${skill.id}`,
    scope: 'soma-market',
    source_package: skill.packageId ?? '',
    source_package_id: skill.packageId ?? '',
    source_id: skill.id,
    display_name: skill.name,
    description: skill.description,
    source_path: somaMarketPath,
    source_locator: `resources/skills/marketplace-skills.json#${skill.id}`,
    source_version: String(market.generatedAt ?? ''),
    source_hash: '',
    source_url: '',
    hash_verification: 'not-applicable',
    provenance_status: 'soma-marketplace-catalog',
    skill_md_bytes: 0,
    file_count: 0,
    script_count: 0,
    python_count: 0,
    r_count: 0,
    shell_count: 0,
    reference_file_count: 0,
    test_file_count: 0,
    license_file_count: 0,
    tool_type: '',
    category: '',
    has_soma_metadata: false,
    license_declared: license.declared,
    license_kind: license.kind,
    license_source: license.source,
    license_clearance: license.clearance,
    commercial_status: license.commercial,
    evidence_level: 'E0-unverified',
    evidence_class: profile.assetClass,
    evidence_requirement: profile.requirement,
    minimum_evidence: profile.minimum,
    evidence_note: 'market metadata only; package not present locally',
    audit_classification: '',
    risk_level: riskLevelFor(tags),
    risk_tags: tags.join(';'),
    current_package: skill.packageId ?? '',
    provisional_package: skill.packageId ?? '',
    mapping_status: 'market-catalog',
    exact_group_size: 0,
    exact_group_role: 'unique',
    duplicate_status: 'unique',
    duplicate_relation: '',
    duplicate_of: '',
    similarity: '',
    canonical_id: skill.id,
    canonical_source: 'soma-market',
    is_canonical: 'true',
    upgrade_candidate_id: '',
    merge_action: '',
    disposition: 'KEEP_MARKET',
    recommended_action: 'keep-market',
    blocking_issue: '',
    thin_text: 'false',
    notes: 'market descriptor only; no local package',
    _normalizedName: normalizeName(skill.name),
    _normalizedId: String(skill.id).toLowerCase(),
    _quality: 0
  }
})

const codarRows = parseCsv(readText(codarCsvPath))
const codar = codarRows.map((row) => {
  const folder = codarFolders.find((name) => name.startsWith(`${row['包序号']} `))
  if (!folder) throw new Error(`Missing Codar package folder for ${row['包序号']}`)
  const directory = path.join(codarRoot, folder, row['技能目录'])
  const metrics = collectMetrics(directory, { checkPythonSyntax: true })
  const meta = codarPackageMeta.get(folder) ?? {}
  const rawLicense = [metrics.frontmatterLicense, metrics.licenseText].filter(Boolean).join('\n')
  const licenseSource = metrics.frontmatterLicense
    ? 'frontmatter'
    : metrics.licenseFileCount > 0
      ? `file:${metrics.licenseFiles.map((file) => path.basename(file)).join(',')}`
      : 'none'
  const declaredLabel =
    metrics.frontmatterLicense || (metrics.licenseFileCount > 0 ? licenseSource : '')
  const license = licenseInfo(rawLicense, { source: licenseSource, declaredLabel })
  const tags = riskTagsFor(row['技能目录'], row['简介'])
  const isCatalog = row['原技能ID'] === 'nfcore-catalog'
  const isNfcore = String(row['原技能ID']).startsWith('nfcore-')
  const evidence = evidenceForCodar(metrics, { isCatalog, isNfcore })
  const profile = evidenceProfile('codar', metrics, { isCatalog, isNfcore })
  return {
    ledger_id: `codar:${row['原技能ID']}`,
    scope: 'codar',
    source_package: folder,
    source_package_id: row['包序号'],
    source_id: row['原技能ID'],
    display_name: row['技能目录'],
    description: row['简介'],
    source_path: directory,
    source_locator: directory,
    source_version: meta.version ?? '',
    source_hash: meta.sha256 ?? '',
    source_url: meta.officialUrl ?? '',
    hash_verification: meta.sha256 ? 'declared-not-recomputed' : 'missing',
    provenance_status: 'codar-package; package-sha-declared',
    skill_md_bytes: metrics.bytes,
    file_count: metrics.fileCount,
    script_count: metrics.scriptCount,
    python_count: metrics.pythonCount,
    r_count: metrics.rCount,
    shell_count: metrics.shellCount,
    reference_file_count: metrics.referenceFileCount,
    test_file_count: metrics.testFileCount,
    license_file_count: metrics.licenseFileCount,
    tool_type: metrics.frontmatterToolType,
    category: metrics.frontmatterCategory,
    has_soma_metadata: metrics.hasSomaMetadata,
    license_declared: license.declared,
    license_kind: license.kind,
    license_source: license.source,
    license_clearance: license.clearance,
    commercial_status: license.commercial,
    evidence_level: evidence.level,
    evidence_class: profile.assetClass,
    evidence_requirement: profile.requirement,
    minimum_evidence: profile.minimum,
    evidence_note: evidence.note,
    audit_classification: '',
    risk_level: riskLevelFor(tags),
    risk_tags: tags.join(';'),
    current_package: '',
    provisional_package: provisionalPackageFor(row['包序号']),
    mapping_status: 'provisional',
    exact_group_size: 0,
    exact_group_role: 'unique',
    duplicate_status: 'unique',
    duplicate_relation: '',
    duplicate_of: '',
    similarity: '',
    canonical_id: row['原技能ID'],
    canonical_source: 'codar',
    is_canonical: 'true',
    upgrade_candidate_id: '',
    merge_action: '',
    disposition: 'REVIEW_SOMA',
    recommended_action: 'manual-review',
    blocking_issue: '',
    thin_text: 'false',
    notes: isCatalog ? 'nf-core 152-pipeline catalog; treat as method catalog' : '',
    _normalizedName: normalizeName(row['技能目录']),
    _normalizedId: String(row['原技能ID']).toLowerCase(),
    _quality: 0,
    _pythonSyntax: metrics.pythonSyntax
  }
})

const allRows = [...somaLocal, ...somaMarket, ...codar]
function scopeRank(scope) {
  if (scope === 'soma-local') return 3
  if (scope === 'soma-market') return 2
  return 1
}

function compareCanonical(left, right) {
  const rank = scopeRank(right.scope) - scopeRank(left.scope)
  if (rank !== 0) return rank
  const quality = qualityScore(right) - qualityScore(left)
  if (quality !== 0) return quality
  return String(left.source_id).localeCompare(String(right.source_id))
}

function assignExactGroups(rows) {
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
  const keys = new Map()
  for (let index = 0; index < rows.length; index += 1) {
    const row = rows[index]
    const keysForRow = [
      row._normalizedId ? `id:${row._normalizedId}` : '',
      row._normalizedName ? `name:${row._normalizedName}` : ''
    ].filter(Boolean)
    for (const key of keysForRow) {
      if (keys.has(key)) union(index, keys.get(key))
      else keys.set(key, index)
    }
  }
  const groups = new Map()
  for (let index = 0; index < rows.length; index += 1) {
    const rootIndex = find(index)
    if (!groups.has(rootIndex)) groups.set(rootIndex, [])
    groups.get(rootIndex).push(index)
  }
  for (const indices of groups.values()) {
    const groupRows = indices.map((index) => rows[index])
    const canonical = [...groupRows].sort(compareCanonical)[0]
    const groupSize = groupRows.length
    canonical.exact_group_size = groupSize
    canonical.exact_group_role = groupSize > 1 ? 'canonical' : 'unique'
    canonical.duplicate_status = 'unique'
    canonical.canonical_id = canonical.source_id
    canonical.canonical_source = canonical.scope
    canonical.is_canonical = 'true'
    canonical.merge_action = 'keep'
    if (groupSize === 1) continue
    let upgrade = undefined
    for (const row of groupRows) {
      if (row === canonical) continue
      row.exact_group_size = groupSize
      row.exact_group_role = 'member'
      row.duplicate_status =
        row._normalizedId === canonical._normalizedId ? 'exact-id' : 'exact-name'
      row.duplicate_relation = row.scope === canonical.scope ? 'same-scope' : 'cross-source'
      row.duplicate_of = canonical.source_id
      row.similarity = '1.000'
      row.canonical_id = canonical.source_id
      row.canonical_source = canonical.scope
      row.is_canonical = 'false'
      const deeper =
        row.scope === 'codar' &&
        canonical.scope !== 'codar' &&
        ((Number(row.script_count) >= Math.max(3, Number(canonical.script_count) * 3) &&
          Number(row.skill_md_bytes) >= Number(canonical.skill_md_bytes) * 1.5) ||
          (Number(row.test_file_count) > Number(canonical.test_file_count) &&
            Number(row.script_count) > Number(canonical.script_count)))
      row.merge_action =
        row.scope === 'soma-market' && canonical.scope === 'soma-local'
          ? 'merge-market-into-local'
          : deeper
            ? 'upgrade-existing-review'
            : 'suppress-duplicate'
      if (deeper && (!upgrade || qualityScore(row) > qualityScore(upgrade))) upgrade = row
    }
    if (upgrade) {
      canonical.upgrade_candidate_id = upgrade.source_id
      canonical.merge_action = 'upgrade-existing-review'
    }
  }
}

function assignFuzzyMatches(rows) {
  const candidates = rows.filter((row) => row.is_canonical === 'true')
  for (const row of candidates) {
    if (row._normalizedId.startsWith('nfcore-')) continue
    let best = undefined
    for (const other of candidates) {
      if (other === row) continue
      if (other._normalizedId.startsWith('nfcore-') && row._normalizedId.startsWith('nfcore-'))
        continue
      if (
        row.exact_group_size > 1 &&
        other.exact_group_size > 1 &&
        row.duplicate_of === other.source_id
      )
        continue
      const nameScore = diceSimilarity(row.display_name, other.display_name)
      const idScore = tokenSimilarity(row.source_id, other.source_id)
      const score = Math.max(nameScore, idScore)
      if (!best || score > best.score) best = { score, row: other }
    }
    if (!best || best.score < 0.72) continue
    if (
      row.scope === 'soma-local' &&
      confirmedSemanticDuplicatePairs.get(best.row.source_id) === row.source_id
    )
      continue
    const confirmedCanonicalId =
      row.scope === 'codar' ? confirmedSemanticDuplicatePairs.get(row.source_id) : undefined
    if (confirmedCanonicalId && best.row.source_id === confirmedCanonicalId) {
      row.duplicate_status = 'semantic-duplicate'
      row.duplicate_relation = 'cross-source'
      row.duplicate_of = best.row.source_id
      row.similarity = best.score.toFixed(3)
      row.canonical_id = best.row.source_id
      row.canonical_source = best.row.scope
      row.is_canonical = 'false'
      row.merge_action = 'suppress-duplicate'
      continue
    }
    const nearThreshold = row.scope === 'codar' && best.row.scope === 'codar' ? 0.92 : 0.86
    if (best.score >= nearThreshold) {
      row.duplicate_status = 'near-review'
      row.duplicate_relation = row.scope === best.row.scope ? 'same-scope' : 'cross-source'
      row.duplicate_of = best.row.source_id
      row.similarity = best.score.toFixed(3)
      row.merge_action = 'manual-compare'
    } else {
      row.duplicate_status = 'adjacent'
      row.duplicate_relation = row.scope === best.row.scope ? 'same-scope' : 'cross-source'
      row.duplicate_of = best.row.source_id
      row.similarity = best.score.toFixed(3)
      row.merge_action = 'none'
    }
  }
}

function finalizeRows(rows) {
  for (const row of rows) {
    const thin =
      row.scope === 'codar' &&
      Number(row.skill_md_bytes) < 2048 &&
      Number(row.script_count) === 0 &&
      Number(row.reference_file_count) === 0 &&
      Number(row.test_file_count) === 0
    row.thin_text = thin ? 'true' : 'false'
    const flags = []
    if (row.license_clearance === 'blocked') flags.push('license-blocked')
    else if (row.license_clearance === 'missing') flags.push('license-missing')
    else if (row.license_clearance === 'metadata-missing') flags.push('license-not-listed')
    else if (row.license_clearance === 'unknown') flags.push('license-unknown')
    else if (row.license_clearance === 'conditional') flags.push('license-conditional')
    else if (row.license_clearance === 'review-other') flags.push('license-review')
    if (row.risk_level === 'high') flags.push('high-risk')
    if (row.exact_group_role === 'member') flags.push('exact-duplicate')
    if (row.exact_group_role === 'canonical' && row.exact_group_size > 1)
      flags.push('exact-duplicate-group')
    if (row.duplicate_status === 'semantic-duplicate') flags.push('semantic-duplicate')
    if (row.duplicate_status === 'near-review') flags.push('near-duplicate')
    if (row.duplicate_status === 'adjacent') flags.push('adjacent-capability')
    if (row.scope === 'soma-market') flags.push('market-metadata-only')
    if (thin) flags.push('thin-text-only')
    if (row.upgrade_candidate_id) flags.push('upgrade-candidate')
    row.blocking_issue = flags.join(';')
    if (row.exact_group_role === 'member') {
      row.disposition =
        row.scope === 'soma-market' && row.canonical_source === 'soma-local'
          ? 'MERGE_MARKET_INTO_LOCAL'
          : 'MERGE_EXACT'
      row.recommended_action =
        row.disposition === 'MERGE_MARKET_INTO_LOCAL'
          ? 'merge-market-into-local'
          : 'merge-or-suppress'
      continue
    }
    if (row.duplicate_status === 'semantic-duplicate') {
      row.disposition = 'MERGE_SEMANTIC'
      row.recommended_action = 'suppress-duplicate'
      continue
    }
    if (row.duplicate_status === 'near-review') {
      if (row.scope === 'soma-local') {
        row.disposition = 'KEEP_SOMA'
        row.recommended_action = 'keep-and-compare'
      } else if (row.scope === 'soma-market') {
        row.disposition = 'KEEP_MARKET'
        row.recommended_action = 'keep-market-and-compare'
      } else {
        row.disposition = 'REVIEW_MERGE'
        row.recommended_action = 'manual-compare'
      }
      continue
    }
    if (row.scope === 'soma-local') {
      row.disposition = 'KEEP_SOMA'
      row.recommended_action = 'keep'
      continue
    }
    if (row.scope === 'soma-market') {
      row.disposition = 'KEEP_MARKET'
      row.recommended_action = 'keep-market'
      continue
    }
    if (row.risk_level === 'high') {
      row.disposition = 'RISK_REVIEW'
      row.recommended_action = 'risk-review'
    } else if (!['open-declared'].includes(row.license_clearance)) {
      row.disposition = 'LICENSE_REVIEW'
      row.recommended_action = 'license-review'
    } else if (thin) {
      row.disposition = 'THIN_REVIEW'
      row.recommended_action = 'content-review'
    } else if (row.evidence_class === 'reference') {
      row.disposition = 'REFERENCE_CANDIDATE'
      row.recommended_action = 'evaluate-reference'
    } else if (row.evidence_class === 'executable') {
      row.disposition = 'SOMA_GAP_CANDIDATE'
      row.recommended_action = 'evaluate-for-soma'
    } else {
      row.disposition = 'REVIEW_SOMA'
      row.recommended_action = 'manual-review'
    }
  }
}

assignExactGroups(allRows)
assignFuzzyMatches(allRows)
finalizeRows(allRows)

assert(somaLocal.length === 590, `Expected 590 Soma local skills, got ${somaLocal.length}`)
assert(
  somaMarket.length === (market.skills?.length ?? 0),
  `Expected ${market.skills?.length ?? 0} Soma market catalog rows, got ${somaMarket.length}`
)
assert(codar.length === 528, `Expected 528 Codar skills, got ${codar.length}`)
assert(
  allRows.length === somaLocal.length + somaMarket.length + codar.length,
  `Expected ${somaLocal.length + somaMarket.length + codar.length} ledger rows, got ${allRows.length}`
)
assert(
  allRows.every((row) => row.source_id),
  'Every ledger row must have source_id'
)
assert(
  allRows
    .filter((row) => row.scope !== 'soma-market')
    .every((row) => fs.existsSync(row.source_path)),
  'Every local ledger row must have an existing source_path'
)
assert(
  codarCatalog.pipelines.length === 152,
  `Expected 152 nf-core pipelines, got ${codarCatalog.pipelines.length}`
)
assert(
  codar.filter((row) => row.source_id.startsWith('nfcore-')).length === 153,
  'Expected 153 nf-core rows including catalog'
)
const masterColumns = [
  'ledger_id',
  'scope',
  'source_package',
  'source_package_id',
  'source_id',
  'display_name',
  'description',
  'source_path',
  'source_locator',
  'source_version',
  'source_hash',
  'source_url',
  'hash_verification',
  'provenance_status',
  'skill_md_bytes',
  'file_count',
  'script_count',
  'python_count',
  'r_count',
  'shell_count',
  'reference_file_count',
  'test_file_count',
  'license_file_count',
  'tool_type',
  'category',
  'has_soma_metadata',
  'license_declared',
  'license_kind',
  'license_source',
  'license_clearance',
  'commercial_status',
  'evidence_level',
  'evidence_class',
  'evidence_requirement',
  'minimum_evidence',
  'evidence_note',
  'audit_classification',
  'risk_level',
  'risk_tags',
  'current_package',
  'provisional_package',
  'mapping_status',
  'exact_group_size',
  'exact_group_role',
  'duplicate_status',
  'duplicate_relation',
  'duplicate_of',
  'similarity',
  'canonical_id',
  'canonical_source',
  'is_canonical',
  'upgrade_candidate_id',
  'merge_action',
  'disposition',
  'recommended_action',
  'blocking_issue',
  'thin_text',
  'notes'
]
const duplicateColumns = [
  'scope',
  'source_package',
  'source_id',
  'display_name',
  'exact_group_size',
  'exact_group_role',
  'duplicate_status',
  'duplicate_relation',
  'duplicate_of',
  'similarity',
  'canonical_id',
  'canonical_source',
  'is_canonical',
  'upgrade_candidate_id',
  'merge_action',
  'license_clearance',
  'risk_level',
  'disposition',
  'recommended_action',
  'source_path'
]
const reviewColumns = [
  'scope',
  'source_package',
  'source_id',
  'display_name',
  'license_declared',
  'license_kind',
  'license_source',
  'license_clearance',
  'commercial_status',
  'evidence_level',
  'evidence_requirement',
  'risk_level',
  'risk_tags',
  'disposition',
  'recommended_action',
  'blocking_issue',
  'source_path'
]
const visibleReviewColumns = [
  'scope',
  'source_package',
  'source_id',
  'display_name',
  'skill_md_bytes',
  'script_count',
  'reference_file_count',
  'test_file_count',
  'duplicate_status',
  'canonical_id',
  'license_clearance',
  'risk_level',
  'disposition',
  'recommended_action',
  'blocking_issue',
  'source_path'
]
const nfcoreColumns = [
  'record_type',
  'pipeline_id',
  'skill_id',
  'display_name',
  'scientific_title',
  'domain',
  'description',
  'revision_label',
  'commit',
  'archived',
  'capability_scope',
  'execution_tested',
  'parameter_schema_available',
  'input_schema_count',
  'upstream_repository',
  'source_package',
  'license_kind',
  'license_clearance',
  'skill_md_bytes',
  'script_count',
  'reference_file_count',
  'soma_overlap',
  'overlap_status',
  'disposition',
  'recommended_action',
  'notes'
]
const canonicalColumns = [
  'canonical_id',
  'canonical_source',
  'scope',
  'display_name',
  'source_package',
  'current_package',
  'provisional_package',
  'mapping_status',
  'license_kind',
  'license_clearance',
  'commercial_status',
  'evidence_level',
  'evidence_class',
  'evidence_requirement',
  'risk_level',
  'exact_group_size',
  'duplicate_status',
  'upgrade_candidate_id',
  'disposition',
  'recommended_action',
  'source_path',
  'notes'
]

const exactMembers = allRows.filter((row) => row.exact_group_role === 'member')
const exactGroups = allRows.filter(
  (row) => row.exact_group_role === 'canonical' && row.exact_group_size > 1
)
const semanticRows = allRows.filter((row) => row.duplicate_status === 'semantic-duplicate')
const nearRows = allRows.filter((row) => row.duplicate_status === 'near-review')
const adjacentRows = allRows.filter((row) => row.duplicate_status === 'adjacent')
const thinRows = allRows.filter((row) => row.thin_text === 'true')
const gapRows = allRows.filter(
  (row) =>
    row.scope === 'codar' &&
    row.is_canonical === 'true' &&
    !row.source_id.startsWith('nfcore-') &&
    row.thin_text === 'false' &&
    row.risk_level !== 'high' &&
    ['executable', 'reference'].includes(row.evidence_class)
)
const licenseRows = allRows.filter((row) => row.license_clearance !== 'open-declared')
const riskRows = allRows.filter((row) => row.risk_level === 'high')
const canonicalRows = allRows.filter((row) => row.is_canonical === 'true')

const codarStats = {
  packages: codarFolders.length,
  skills: codar.length,
  nfcoreRows: codar.filter((row) => row.source_id.startsWith('nfcore-')).length,
  nfcorePipelines: codarCatalog.pipelines.length,
  licenseFiles: codar.reduce((sum, row) => sum + Number(row.license_file_count), 0),
  proprietary: codar.filter((row) => row.license_clearance === 'blocked').length,
  missingLicense: codar.filter((row) => row.license_clearance === 'missing').length,
  withScripts: codar.filter((row) => Number(row.script_count) > 0).length,
  pythonFiles: codar.reduce((sum, row) => sum + Number(row.python_count), 0),
  pythonSyntaxFiles: codar.reduce((sum, row) => sum + Number(row._pythonSyntax?.checked ?? 0), 0),
  pythonSyntaxPassed: codar.reduce((sum, row) => sum + Number(row._pythonSyntax?.passed ?? 0), 0),
  pythonSyntaxFailed: codar.reduce((sum, row) => sum + Number(row._pythonSyntax?.failed ?? 0), 0),
  pythonSyntaxUnavailable: codar.some((row) => row._pythonSyntax?.status === 'unavailable'),
  testFiles: codar.reduce((sum, row) => sum + Number(row.test_file_count), 0),
  noAssets: codar.filter(
    (row) =>
      Number(row.script_count) === 0 &&
      Number(row.reference_file_count) === 0 &&
      Number(row.test_file_count) === 0
  ).length,
  below2kb: codar.filter((row) => Number(row.skill_md_bytes) < 2048).length,
  thinText: thinRows.length
}

const summary = {
  generatedAt: new Date().toISOString(),
  counts: {
    total: allRows.length,
    somaLocal: somaLocal.length,
    somaMarket: somaMarket.length,
    codar: codar.length
  },
  exact: {
    groups: exactGroups.length,
    members: exactMembers.length,
    membersByScope: countBy(exactMembers, 'scope'),
    groupsByCanonicalScope: countBy(exactGroups, 'scope')
  },
  semantic: {
    members: semanticRows.length,
    canonicalIds: [...new Set(semanticRows.map((row) => row.canonical_id))]
  },
  near: nearRows.length,
  adjacent: adjacentRows.length,
  byScope: countBy(allRows, 'scope'),
  byDisposition: countBy(allRows, 'disposition'),
  byRecommendedAction: countBy(allRows, 'recommended_action'),
  byLicenseClearance: countBy(allRows, 'license_clearance'),
  byCommercialStatus: countBy(allRows, 'commercial_status'),
  byRisk: countBy(allRows, 'risk_level'),
  riskHighByScope: countBy(riskRows, 'scope'),
  byEvidenceLevel: countBy(allRows, 'evidence_level'),
  byEvidenceClass: countBy(allRows, 'evidence_class'),
  byEvidenceRequirement: countBy(allRows, 'evidence_requirement'),
  byScopeLicense: countBy(somaLocal, 'license_clearance'),
  byScopeRisk: countBy(somaLocal, 'risk_level'),
  somaPackages: {
    baseName: packageCatalog.basePackage.name,
    baseSkills: packageCatalog.basePackage.skillIds.length,
    onDemandPackages: packageCatalog.packages.length,
    mappedSkills: somaLocal.filter((row) => row.current_package).length
  },
  codar: codarStats,
  gapCandidates: {
    total: gapRows.length,
    byLicense: countBy(gapRows, 'license_clearance'),
    byEvidenceClass: countBy(gapRows, 'evidence_class')
  },
  somaAudit: manifest.somaAudit ?? {},
  outputs: out
}

fs.mkdirSync(outDir, { recursive: true })
writeCsv(out.master, allRows, masterColumns)
writeCsv(
  out.duplicates,
  allRows.filter(
    (row) => row.exact_group_size > 1 || ['near-review', 'adjacent'].includes(row.duplicate_status)
  ),
  duplicateColumns
)
writeCsv(out.license, licenseRows, reviewColumns)
writeCsv(out.risk, riskRows, reviewColumns)
writeCsv(out.thin, thinRows, visibleReviewColumns)
writeCsv(out.gaps, gapRows, visibleReviewColumns)
writeCsv(out.canonical, canonicalRows, canonicalColumns)
const codarBySkillId = new Map(codar.map((row) => [row.source_id, row]))
const nfcoreRows = []
const catalogRow = codarBySkillId.get('nfcore-catalog')
if (catalogRow) {
  nfcoreRows.push({
    record_type: 'catalog-index',
    pipeline_id: 'nf-core/catalog',
    skill_id: catalogRow.source_id,
    display_name: catalogRow.display_name,
    scientific_title: 'nf-core 流程选择与比较',
    domain: '00 通用科研与数据服务',
    description: catalogRow.description,
    revision_label: '',
    commit: '',
    archived: 'false',
    capability_scope: 'catalog-index',
    execution_tested: 'false',
    parameter_schema_available: 'true',
    input_schema_count: '',
    upstream_repository: '',
    source_package: catalogRow.source_package,
    license_kind: catalogRow.license_kind,
    license_clearance: catalogRow.license_clearance,
    skill_md_bytes: catalogRow.skill_md_bytes,
    script_count: catalogRow.script_count,
    reference_file_count: catalogRow.reference_file_count,
    soma_overlap: catalogRow.duplicate_of,
    overlap_status: catalogRow.duplicate_status,
    disposition: catalogRow.disposition,
    recommended_action: catalogRow.recommended_action,
    notes: 'catalog source: references/流程目录.json; 152 pipelines'
  })
}
for (const pipeline of codarCatalog.pipelines) {
  const row = codarBySkillId.get(pipeline.skill_id)
  nfcoreRows.push({
    record_type: 'pipeline',
    pipeline_id: pipeline.pipeline_id,
    skill_id: pipeline.skill_id,
    display_name: pipeline.display_name,
    scientific_title: pipeline.scientific_title,
    domain: pipeline.domain,
    description: pipeline.description,
    revision_label: pipeline.revision_label,
    commit: pipeline.commit,
    archived: String(Boolean(pipeline.archived)),
    capability_scope: pipeline.capability_scope,
    execution_tested: String(Boolean(pipeline.execution_tested)),
    parameter_schema_available: String(Boolean(pipeline.parameter_schema_available)),
    input_schema_count: pipeline.input_schema_count,
    upstream_repository: pipeline.upstream_repository,
    source_package: row?.source_package ?? '',
    license_kind: row?.license_kind ?? '',
    license_clearance: row?.license_clearance ?? '',
    skill_md_bytes: row?.skill_md_bytes ?? '',
    script_count: row?.script_count ?? '',
    reference_file_count: row?.reference_file_count ?? '',
    soma_overlap: row?.exact_group_role === 'member' ? row.duplicate_of : '',
    overlap_status: row?.duplicate_status ?? 'missing-codar-row',
    disposition: row?.disposition ?? 'MISSING_CODAR_ROW',
    recommended_action: row?.recommended_action ?? 'manual-review',
    notes: pipeline.implementation_note ?? ''
  })
}
writeCsv(out.nfcore, nfcoreRows, nfcoreColumns)
assert(nfcoreRows.length === 153, `Expected 153 nf-core rows, got ${nfcoreRows.length}`)

const summaryText =
  `# Soma + Codar 技能总账摘要\n\n` +
  `生成时间：${summary.generatedAt}\n\n` +
  `## 结论先行\n\n` +
  `- 总账共 **${summary.counts.total}** 行：Soma 本地 **${summary.counts.somaLocal}**、Soma 市场目录 **${summary.counts.somaMarket}**、Codar **${summary.counts.codar}**。\n` +
  `- 确认重复组 **${summary.exact.groups}** 个，确认重复成员 **${summary.exact.members}** 行；高相似待人工比对 **${summary.near}** 行，相邻能力 **${summary.adjacent}** 行。\n` +
  `- 人工确认近重复 **${summary.semantic.members}** 行，全部保留 Soma 本地记录、抑制 Codar 副本。\n` +
  `- Codar 含 **${codarStats.nfcoreRows}** 条 nf-core 行（1 条索引 + ${codarStats.nfcorePipelines} 条具体流程）；与 Soma 本地 8 条 nf-core 路由合计 **161** 条，全部按普通技能处理并按科学领域进入 24 个展示组，没有独立分组、独立状态或选择器特判。\n` +
  `- Codar 的 ${codarStats.skills} 个技能中，**${codarStats.withScripts}** 个带脚本，**${codarStats.noAssets}** 个无脚本/参考/测试，**${codarStats.below2kb}** 个 \`SKILL.md\` 小于 2 KB。\n` +
  `- 许可状态：${Object.entries(summary.byLicenseClearance)
    .map(([key, value]) => `${key} ${value}`)
    .join('；')}。\n` +
  `- 本次没有把“未执行”写成“不可靠”。证据要求按技能类型分级，见下文。\n\n` +
  `## 可靠性口径\n\n` +
  `你说得对：不可能也不应该要求每个技能都有一次真实公开数据运行。**运行证据只对可执行分析强制**；参考、写作、方法学、专家引导和目录型技能，要求的是来源、版本、专家复核和适用边界。\n\n` +
  `| 技能类型 | 最低证据 | 是否强制公开数据 |\n|---|---|---|\n` +
  `| 可执行分析 | 代码烟测 + 一个代表样本运行（合成或公开小样本均可） | 否，但不允许只有静态文本 |\n` +
  `| 连接器 | 契约测试 + 一次真实读取 | 按连接器要求 |\n` +
  `| 目录/路由 | schema 校验 + 样例查询 + 版本核对 | 否 |\n` +
  `| 参考/方法学 | 来源、版本、专家复核、适用边界 | 否 |\n` +
  `| 专家/引导式工作流 | dry run + 输出边界和人工复核 | 否 |\n\n` +
  `同样，“有 LICENSE 或 SHA-256”只说明来源和完整性，不等于科学正确、依赖完整或商业授权已清。\n\n` +
  `## 处置分布\n\n${mdTable(summary.byDisposition)}\n\n` +
  `## 处置口径\n\n` +
  `| 处置 | 含义 | 是否可上架 |\n|---|---|---|\n` +
  `| KEEP_SOMA | Soma 本地已有技能，按现有结构质量门保留 | 已有 |\n` +
  `| KEEP_MARKET | 仅市场目录记录，没有本地包 | 否，先补包和许可 |\n` +
  `| MERGE_EXACT | 精确 ID/名称重复，保留 Soma 主记录 | 否，抑制 Codar 副本 |\n` +
  `| MERGE_SEMANTIC | 人工确认的近重复，保留内容更深的 Soma 版本 | 否，抑制 Codar 副本 |\n` +
  `| RISK_REVIEW | 临床、法医、CRISPR、生物安全、患者数据等边界项 | 审查后 |\n` +
  `| LICENSE_REVIEW | 许可、来源或再分发条件未清 | 否，先清权 |\n` +
  `\n` +
  `## 现有分组基线\n\n` +
  `- Soma 本地 ${summary.counts.somaLocal} 个技能全部映射到当前展示包：基础包 \`${summary.somaPackages.baseName}\` ${summary.somaPackages.baseSkills} 个，按需包 ${summary.somaPackages.onDemandPackages} 个。\n` +
  `- 当前没有 provisional mapping；分组优化不会改变技能的独立实体，只改变展示、安装和专家引用。\n\n` +
  `## 确认重复\n\n` +
  `- 重复组：${summary.exact.groups}\n` +
  `- 重复成员：${summary.exact.members}\n` +
  `- 成员来源：${JSON.stringify(summary.exact.membersByScope)}\n` +
  `- 人工确认近重复：${summary.semantic.members}\n` +
  `- 近重复主记录：${summary.semantic.canonicalIds.join('、')}\n` +
  `- 高相似待比对：${summary.near}\n` +
  `- 相邻能力：${summary.adjacent}\n\n` +
  `精确 ID/名称重复已指定主记录；人工复核的 2 组近重复以 Soma 版本为主、Codar 副本抑制。其余高相似项只做邻近提示，不自动判定合并；nf-core 不同流程之间不做模糊合并。\n\n` +
  `## 许可状态\n\n${mdTable(summary.byLicenseClearance)}\n\n` +
  `许可状态是商业复核状态，不是法律意见：\n\n` +
  `- \`open-declared\`：MIT/Apache/BSD/CC-BY 等已声明宽松许可，仍需保留署名和第三方条款。\n` +
  `- \`conditional\`：GPL/AGPL、非商业 API、数据条款或依赖 copyleft，需要逐项复核。\n` +
  `- \`unknown\`：NOASSERTION 或无法识别的声明。\n` +
  `- \`blocked\`：Anthropic Proprietary 等明确阻断。\n` +
  `- \`missing\`：没有本地许可声明；不等于没有版权。\n` +
  `- \`metadata-missing\`：Soma 市场目录只有描述，没有本地包或许可字段。\n\n` +
  `## 风险分布\n\n${mdTable(summary.byRisk)}\n\n` +
  `高风险只表示需要人工边界审查，不是自动删除。按来源：${Object.entries(summary.riskHighByScope)
    .map(([key, value]) => `${key} ${value}`)
    .join('；')}。主要涉及临床决策、法医、CRISPR/基因编辑、生物安全和患者数据。\n\n` +
  `## 证据分布\n\n` +
  `### 证据等级\n\n${mdTable(summary.byEvidenceLevel)}\n\n` +
  `### 证据要求\n\n${mdTable(summary.byEvidenceRequirement)}\n\n` +
  `## Codar 资产事实\n\n` +
  `| 指标 | 数值 |\n|---|---:|\n` +
  `| 领域包 | ${codarStats.packages} |\n` +
  `| 具体技能 | ${codarStats.skills} |\n` +
  `| nf-core 行（含目录） | ${codarStats.nfcoreRows} |\n` +
  `| nf-core 流程 | ${codarStats.nfcorePipelines} |\n` +
  `| 带脚本技能 | ${codarStats.withScripts} |\n` +
  `| Python 文件 | ${codarStats.pythonFiles} |\n` +
  `| Python AST 通过文件 | ${codarStats.pythonSyntaxPassed} |\n` +
  `| Python AST 失败文件 | ${codarStats.pythonSyntaxFailed} |\n` +
  `| 测试/夹具文件 | ${codarStats.testFiles} |\n` +
  `| 无脚本/参考/测试 | ${codarStats.noAssets} |\n` +
  `| \`SKILL.md\` < 2 KB | ${codarStats.below2kb} |\n` +
  `| 薄文本且无脚本/参考/测试（复核清单） | ${codarStats.thinText} |\n` +
  `| 缺本地许可 | ${codarStats.missingLicense} |\n` +
  `| Proprietary 阻断 | ${codarStats.proprietary} |\n\n` +
  `## Soma 能力候选（许可未清）\n\n` +
  `- 能力空白候选：**${summary.gapCandidates.total}** 个；这是与 Soma 现有能力不重合的补充候选，不是全部 Codar 条目。528 条 Codar 已全部进入总账。\n` +
  `- 按许可：${Object.entries(summary.gapCandidates.byLicense)
    .map(([key, value]) => `${key} ${value}`)
    .join('；')}。\n` +
  `- 按证据类型：${Object.entries(summary.gapCandidates.byEvidenceClass)
    .map(([key, value]) => `${key} ${value}`)
    .join('；')}。\n` +
  `- 先解决许可、来源、适用边界和最小证据，再转为可安装；缺许可不等于能力无价值。\n\n` +
  `## Soma 基线\n\n` +
  `- Soma 本地技能：${summary.counts.somaLocal}\n` +
  `- 2026-11-14 审计：workflow-verified ${summary.somaAudit.workflowVerifiedCount ?? ''}，syntax-ok ${summary.somaAudit.syntaxOkCount ?? ''}，reference-only ${summary.somaAudit.referenceOnlyCount ?? ''}，dependency-blocked ${summary.somaAudit.dependencyBlockedCount ?? ''}，unverified ${summary.somaAudit.unverifiedCount ?? ''}。\n` +
  `- Soma 结构质量门通过 590 个；这证明结构和资产检查通过，不等于每个技能都完成真实科学运行。\n` +
  `- Soma 市场目录本地占位：${summary.counts.somaMarket} 个；无本地包的目录记录已移除，云端市场由签名目录单独管理。\n\n` +
  `## 输出文件\n\n` +
  `- 总账：\`${out.master}\`\n` +
  `- 重复清单：\`${out.duplicates}\`\n` +
  `- 许可复核：\`${out.license}\`\n` +
  `- 高风险复核：\`${out.risk}\`\n` +
  `- 薄文本复核：\`${out.thin}\`\n` +
  `- Soma 空白候选：\`${out.gaps}\`\n` +
  `- nf-core 目录：\`${out.nfcore}\`\n` +
  `- 规范主记录：\`${out.canonical}\`\n\n` +
  `## 下一步\n\n` +
  `分组暂不在这份总账里定稿。你说得对，分组应参考 Soma 既有 19 个按需包再优化，而不是直接采用 Codar 的 25 个包；技能本身仍保持独立实体，包只负责展示、安装和专家引用。\n` +
  `下一步是云端技能目录、组映射和本地安装：重复项不导入；未清权技能只进候选库、不生成可安装包；nf-core 全部保留为技能条目并按组展示。\n`

fs.writeFileSync(out.summary, summaryText, 'utf8')

console.log(
  JSON.stringify(
    {
      counts: summary.counts,
      exact: summary.exact,
      near: summary.near,
      adjacent: summary.adjacent,
      byDisposition: summary.byDisposition,
      byLicenseClearance: summary.byLicenseClearance,
      codar: codarStats,
      outputs: out
    },
    null,
    2
  )
)
