#!/usr/bin/env node
import fs from 'node:fs'
import path from 'node:path'
import yaml from 'js-yaml'
import prettier from 'prettier'

const root = path.resolve(import.meta.dirname, '..')
const cloudRoot = path.join(root, 'resources', 'cloud-skills')
const manifest = JSON.parse(fs.readFileSync(path.join(cloudRoot, 'manifest.json'), 'utf8'))
const allSkills = JSON.parse(fs.readFileSync(path.join(cloudRoot, 'all-skills.json'), 'utf8'))
const localManifest = JSON.parse(
  fs.readFileSync(path.join(root, 'resources', 'skills', 'manifest.json'), 'utf8')
)
const target = path.join(
  root,
  'src',
  'renderer',
  'src',
  'pages',
  'soma',
  'soma-cloud-skills.generated.ts'
)
const check = process.argv.includes('--check')

const cloudSkills = allSkills.skills.filter(
  (skill) =>
    skill.source === 'soma-import' &&
    skill.availability === 'installable' &&
    typeof skill.packagePath === 'string' &&
    skill.packagePath.startsWith('resources/cloud-skills/packages/')
)
if (allSkills.totals.cloudPackages !== cloudSkills.length) {
  throw new Error('Cloud package count does not match all-skills.json totals')
}
if (manifest.totals.cloudPackages !== cloudSkills.length) {
  throw new Error('Cloud package manifest is internally inconsistent')
}
if (allSkills.totals.canonical !== allSkills.skills.length) {
  throw new Error('All-skill catalog is internally inconsistent')
}

const categoryDomain = new Map([
  ['测序与组学', 'life-sciences'],
  ['临床与转化', 'clinical'],
  ['结构、药物与设计', 'drug-structure'],
  ['证据与传播', 'academic'],
  ['专题与通用', 'methods']
])
const allById = new Map(allSkills.skills.map((skill) => [skill.id, skill]))
const internalSkillIds = new Set(
  localManifest.skills
    .filter((skill) => skill.exposure === 'internal')
    .map((skill) => skill.id.toLowerCase())
)
const visibleSkillIds = (skillIds) =>
  skillIds.filter((skillId) => !internalSkillIds.has(skillId.toLowerCase()))
const countSkillIds = (skillIds) => {
  let local = 0
  let cloud = 0
  let preinstalled = 0
  for (const skillId of skillIds) {
    const skill = allById.get(skillId)
    if (!skill) continue
    if (skill.source === 'soma-local') local += 1
    else cloud += 1
    if (skill.preinstalled) preinstalled += 1
  }
  return { count: skillIds.length, local, cloud, preinstalled }
}
const forbiddenDependency = /^(?:not-declared|see skill\.md setup|none|n\/a|unknown)$/iu
const sanitizeCloudBrand = (value) =>
  String(value ?? '')
    .replace(/\bcodar\b/giu, 'Soma')
    .replace(/\bCODAR_([A-Z0-9_]+)\b/gu, 'SOMA_$1')
const descriptionOverrides = new Map([
  ['xlsx', '读取、创建和修改 Excel 工作簿，完成表格整理、公式与图表处理，并保留原始数据结构。'],
  [
    'md-to-docx',
    '把 Markdown、图片和结构化内容转换为排版规范的 Word 文档，适合论文草稿、报告与交付材料。'
  ],
  ['pdf', '读取、拆分、合并、旋转和检查 PDF，提取文字与表格，并在需要时生成或填写可交互表单。'],
  [
    'ppt-reader',
    '读取本地 PowerPoint 演示文稿，提取幻灯片文字、表格和演讲者备注，并在可用时渲染页面进行检查。'
  ],
  [
    'docx-equation-processor',
    '保护并编辑 Word 中的 OMML、MathType 与 LaTeX 公式，处理编号、引用和公式密集型学术文档。'
  ],
  [
    'docx',
    '读取、创建和修改 Word 文档，在保留既有样式、编号、目录、公式和引用结构的前提下完成学术与报告写作。'
  ],
  [
    '19-forensic-genomics-y-snp',
    '分析 Y 染色体 SNP 谱系：核对位点、单倍群定义和参考版本，处理样本分型质量与缺失，并说明命名体系和证据边界。'
  ],
  [
    '19-forensic-genomics-y-str',
    '分析 Y 染色体 STR 单倍型：核对试剂盒、位点命名和分型规则，比较样本单倍型，并说明匹配证据与统计边界。'
  ],
  [
    'machine-learning-evaluation',
    '审计机器学习模型与论文结果的有效性：检查数据泄漏、标签构造、验证切分和异常高分，并核对预测是否稳定。'
  ],
  [
    'bioinformatics-agent-reliability-evaluation',
    '评测生信分析助手与自动分析结果是否可靠：检查编造、升级回归和失败模式，并用冻结判据审计真实产物。'
  ],
  [
    'biomedical-result-drift-audit',
    '审计数据库或注释版本变化导致的结果漂移，核对运行条件，并在两版映射可比时固定背景重算。'
  ],
  [
    'omics-negative-control-calibration',
    '通过负对照与置换校准检查组学结果的假阳性风险，区分独立、分块和配对设计并说明显著性边界。'
  ]
])
// Two imported packages arrived with the same generic heading and description. Their source
// documents are distinct workflows, so presentation must not collapse them into one product.
const titleOverrides = new Map([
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
const overviewOverrides = new Map([
  [
    '19-forensic-genomics-y-snp',
    'Y-SNP 分析依据 Y 染色体单核苷酸变异定义单倍群和谱系。先确认参考基因组、位点命名和单倍群树版本，再检查样本分型质量、缺失与污染；结果应报告所用位点集合、命名体系、置信边界，不能仅凭单个 SNP 断言身份或群体归属。'
  ],
  [
    '19-forensic-genomics-y-str',
    'Y-STR 分析比较 Y 染色体短串联重复的单倍型。先确认试剂盒、位点顺序、重复单元命名和等位基因分型规则，再处理缺失、突变和混合样本；用于身份比对或家系推断时，应报告匹配规则、容差和统计证据边界。'
  ]
])
const scopeOverrides = new Map([
  [
    '19-forensic-genomics-y-snp',
    '仅适用于有明确 Y 染色体 SNP 分型和参考体系的样本；单倍群命名随树版本变化，不能把不同版本的结果直接比较；不得把谱系推断当作个体身份确认。'
  ],
  [
    '19-forensic-genomics-y-str',
    '仅适用于具有可靠 Y-STR 分型和可比试剂盒/命名体系的样本；混合、降解或低模板样本需单独评估；匹配概率不能脱离人群数据库和统计模型解释。'
  ]
])
const operatingSystemLabel = new Map([
  ['windows', 'Windows'],
  ['macos', 'macOS'],
  ['linux', 'Linux']
])

const triggerDescriptionPattern = /^(?:当|如果|在用户|用于|适用于|帮助用户|该技能用于|本技能用于)/u
const EMPTY_SCOPE_COPY = '技能文件未单独列出适用范围；使用前需核对输入数据、版本和结果边界。'

const sentenceBoundedText = (value, maximumLength = 220) => {
  const text = String(value ?? '')
    .replace(/\s+/gu, ' ')
    .trim()
  if (text.length <= maximumLength) return text
  const clipped = text.slice(0, maximumLength)
  const boundary = Math.max(
    clipped.lastIndexOf('。'),
    clipped.lastIndexOf('；'),
    clipped.lastIndexOf('！'),
    clipped.lastIndexOf('？')
  )
  if (boundary >= 48) return clipped.slice(0, boundary + 1)
  return `${clipped.replace(/[，、；：,.。\s]+$/u, '')}…`
}

// Marketplace cards used to lead with the package's routing trigger ("当用户…时使用"). Keep that
// trigger in `useWhen` for search and specialist routing, but present the first substantive
// SKILL.md paragraph as the product description. This preserves facts while making the catalog
// read like a product rather than an intent classifier.
const presentCloudDescription = (id, rawDescription, overviewBlocks) => {
  const override = descriptionOverrides.get(id)
  if (override) return override
  const raw = String(rawDescription ?? '').trim()
  const isEnglish = raw.length > 0 && !/[\u3400-\u9fff]/u.test(raw)
  if (raw.length >= 40 && !triggerDescriptionPattern.test(raw) && !isEnglish) return raw
  const narrative = overviewBlocks
    .map((block) => sentenceBoundedText(block))
    .find((block) => block.length >= 40)
  return narrative ?? raw
}

const stripFrontmatter = (source) => {
  const match = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/u.exec(source)
  if (!match) return { metadata: {}, body: source }
  return {
    metadata: yaml.load(match[1]) ?? {},
    body: source.slice(match[0].length)
  }
}

const cleanLine = (line) =>
  line
    .replace(/^#{1,6}\s+/u, '')
    .replace(/^\s*(?:[-*+]|\d+\.)\s+/u, '')
    .replace(/^>\s*/u, '')
    .replace(/!\[[^\]]*\]\([^)]*\)/gu, '')
    .replace(/\[([^\]]+)\]\([^)]*\)/gu, '$1')
    .replace(/[`*]+/gu, '')
    .trim()

// Cloud Skill packages often repeat the machine ID as the first H1 and put the human title
// immediately below it. Prefer the first readable Chinese heading, but keep the original H1 when
// the package has no bilingual title. A raw nf-core route such as `nf-core-datasync流程` is not a
// product title even though it contains Chinese characters.
const presentSkillTitle = (body, fallback) => {
  const headings = [...body.matchAll(/^#\s+(.+?)\s*#*\s*$/gmu)]
    .map((match) => cleanLine(match[1]))
    .filter(Boolean)
  const fallbackText = String(fallback ?? '').trim()
  const readable = headings.filter((heading) => {
    if (!/[\u3400-\u9fff]/u.test(heading)) return false
    if (/^(?:nf-core|19-forensic-genomics)[-_ ]/iu.test(heading) && !/[（(]/u.test(heading)) {
      return false
    }
    return heading.toLocaleLowerCase() !== fallbackText.toLocaleLowerCase()
  })
  return readable[0] ?? headings[0] ?? fallbackText
}

const proseBlocks = (body) => {
  const blocks = body
    .replace(/```[\s\S]*?```/gu, '')
    .split(/\r?\n\s*\r?\n/u)
    .map((block) => block.trim())
    .filter(Boolean)
  const result = []
  for (const block of blocks) {
    if (/^#{1,6}\s/u.test(block) || /^\|/u.test(block)) continue
    const isList = /^(?:[-*+]|\d+\.)\s/u.test(block)
    const pieces = block
      .split(/\r?\n/u)
      .filter((line) => !/^>|^\s*\|/u.test(line))
      .map(cleanLine)
      .filter(Boolean)
    if (pieces.length === 0) continue
    const text = (
      isList
        ? pieces.map((piece) => (/[。；;！？]$/u.test(piece) ? piece : `${piece}；`)).join('')
        : pieces.join(' ')
    )
      .replace(/\s+/gu, ' ')
      .trim()
    const minimumLength = isList ? 30 : 45
    if (text.length < minimumLength || /^(?:soma cloud skill|soma 云市场技能)/iu.test(text)) {
      continue
    }
    result.push(text)
    if (result.join(' ').length > 900) break
  }
  return result
}

const extractScope = (body) => {
  const lines = body.split(/\r?\n/u)
  let start = -1
  let level = 0
  for (let index = 0; index < lines.length; index += 1) {
    const heading = /^(#{1,6})\s+(.+?)\s*#*\s*$/u.exec(lines[index] ?? '')
    if (!heading) continue
    const title = heading[2].toLocaleLowerCase()
    if (start >= 0) {
      if (heading[1].length <= level) return lines.slice(start, index).join('\n').trim()
      continue
    }
    if (
      ['限制', '不适用', '边界', '适用范围', 'limitation', 'scope', 'not suitable'].some(
        (keyword) => title.includes(keyword)
      )
    ) {
      start = index + 1
      level = heading[1].length
    }
  }
  if (start >= 0) return lines.slice(start).join('\n').trim()

  // Many generated Skills state their boundary as a sentence instead of a dedicated heading.
  // Reuse those sentences rather than leaving the field empty; never invent a limitation.
  const candidates = body
    .replace(/```[\s\S]*?```/gu, '')
    .split(/\r?\n/u)
    .map(cleanLine)
    .filter((line) => line && !line.includes('|'))
    .flatMap((line) =>
      line
        .split(/[；;。]/u)
        .map((clause) => clause.trim())
        .filter(
          (clause) =>
            clause.length >= 12 &&
            clause.length <= 240 &&
            /(?:不是|不等于|不能|不得|不应|不可|无法|不支持|仅适用|只适用|不适用|需排除|需要排除|慎用|禁止)/u.test(
              clause
            )
        )
    )
  return [...new Set(candidates)].slice(0, 3).join('；').slice(0, 900)
}

const presentRequirements = (soma) => {
  const requirements = []
  const runtime = String(soma?.runtime ?? '').toLowerCase()
  if (runtime.includes('python')) requirements.push('Python 运行环境')
  if (runtime === 'r' || runtime.includes(' r ') || runtime.includes('/r')) {
    requirements.push('R 运行环境')
  }
  if (runtime.includes('nextflow')) requirements.push('Nextflow')
  if (runtime.includes('shell')) requirements.push('Shell / 命令行')
  const operatingSystems = Array.isArray(soma?.os) ? soma.os.filter(Boolean) : []
  if (operatingSystems.length > 0) {
    requirements.push(
      operatingSystems
        .map((value) => operatingSystemLabel.get(String(value).toLowerCase()) ?? value)
        .join(' / ')
    )
  }
  const dependencies = Array.isArray(soma?.dependencies) ? soma.dependencies : []
  const declared = dependencies
    .map((item) => String(item).trim())
    .filter((item) => item && !forbiddenDependency.test(item))
  if (declared.length > 0) requirements.push(`依赖：${declared.slice(0, 6).join('、')}`)
  return [...new Set(requirements)]
}

const records = cloudSkills.map((skill) => {
  const catalogSkill = allById.get(skill.id)
  if (!catalogSkill) throw new Error(`Cloud Skill missing from all-skills.json: ${skill.id}`)
  if (catalogSkill.groupId !== skill.groupId) {
    throw new Error(`Group mismatch for ${skill.id}`)
  }
  if (catalogSkill.legacyId !== skill.legacyId) {
    throw new Error(`Legacy ID mismatch for ${skill.id}`)
  }
  const skillPath = path.join(root, skill.packagePath, 'SKILL.md')
  const { metadata, body } = stripFrontmatter(fs.readFileSync(skillPath, 'utf8'))
  const soma = metadata?.metadata?.soma ?? {}
  const rawDeclaredDescription = String(metadata?.description ?? skill.description ?? '').trim()
  const overviewBlocks = proseBlocks(body)
  const declaredDescription = /^(?:>-|\|-)$/u.test(rawDeclaredDescription)
    ? (descriptionOverrides.get(skill.id) ?? overviewBlocks[0] ?? '')
    : rawDeclaredDescription
  const overview = overviewBlocks.join('\n\n').slice(0, 700).trim()
  const scope = cleanLine(
    extractScope(body)
      .split(/\r?\n/u)
      .filter((line) => !/^\s*(?:[-*+]|\d+\.)\s*$/u.test(line))
      .join(' ')
  ).slice(0, 900)
  return {
    id: skill.id,
    catalogNumber: skill.catalogNumber,
    sourceId: skill.sourceId,
    name: sanitizeCloudBrand(titleOverrides.get(skill.id) ?? presentSkillTitle(body, skill.name)),
    description: sanitizeCloudBrand(
      presentCloudDescription(skill.id, declaredDescription, overviewBlocks)
    ),
    useWhen: sanitizeCloudBrand(declaredDescription),
    overview: sanitizeCloudBrand(overviewOverrides.get(skill.id) ?? overview),
    scope: sanitizeCloudBrand((scopeOverrides.get(skill.id) ?? scope) || EMPTY_SCOPE_COPY),
    groupId: skill.groupId,
    groupName: sanitizeCloudBrand(skill.group),
    category: sanitizeCloudBrand(skill.category),
    legacyDomainId: categoryDomain.get(skill.category) ?? 'methods',
    requirements: presentRequirements(soma),
    evidenceLevel: String(catalogSkill.evidenceLevel ?? 'E0-unverified'),
    version: String(skill.version ?? '1.0.0'),
    license: 'Soma',
    sourceHash: skill.sourceHash,
    sourceUrl: skill.sourceUrl,
    ...(skill.legacyId ? { legacyId: skill.legacyId } : {})
  }
})

for (const field of ['name', 'description']) {
  const values = new Set(records.map((record) => record[field].trim()))
  if (values.size !== records.length) {
    throw new Error(`Cloud Skill ${field} values must be unique`)
  }
}

const presentGroup = (group) => {
  const skillIds = visibleSkillIds(group.skillIds)
  return {
    id: group.id,
    name: group.name,
    description: group.description ?? '',
    category: group.category,
    ...countSkillIds(skillIds),
    skillIds
  }
}
const groups = allSkills.groups.map(presentGroup)
const navigation = allSkills.navigation.map((entry) => ({
  type: entry.type,
  ...presentGroup(entry)
}))

const unformatted =
  `// Generated by scripts/generate-soma-cloud-skill-presentation.mjs. Do not edit by hand.\n\n` +
  `export type SomaSkillGroupDefinition = Readonly<{\n` +
  `  id: string\n  name: string\n  description: string\n  category: string\n  count: number\n  local: number\n  cloud: number\n  preinstalled: number\n  skillIds: readonly string[]\n}>\n\n` +
  `export type SomaSkillNavigationEntry = SomaSkillGroupDefinition & Readonly<{\n` +
  `  type: 'group' | 'filter'\n}>\n\n` +
  `export type SomaCloudSkillDefinition = Readonly<{\n` +
  `  id: string\n  catalogNumber: string\n  sourceId: string\n  name: string\n  description: string\n  useWhen: string\n  overview: string\n  scope: string\n  groupId: string\n  groupName: string\n  category: string\n  legacyDomainId: 'clinical' | 'life-sciences' | 'drug-structure' | 'methods' | 'academic' | 'data-tools'\n  requirements: readonly string[]\n  evidenceLevel: string\n  version: string\n  license: string\n  sourceHash: string\n  sourceUrl: string\n  legacyId?: string\n}>\n\n` +
  `export const SOMA_SKILL_GROUPS = ${JSON.stringify(groups, null, 2)} as const satisfies readonly SomaSkillGroupDefinition[]\n\n` +
  `export const SOMA_SKILL_NAVIGATION = ${JSON.stringify(navigation, null, 2)} as const satisfies readonly SomaSkillNavigationEntry[]\n\n` +
  `export const SOMA_CLOUD_SKILLS = ${JSON.stringify(records, null, 2)} as const satisfies readonly SomaCloudSkillDefinition[]\n`

const prettierOptions = (await prettier.resolveConfig(target)) ?? {}
const source = await prettier.format(unformatted, {
  ...prettierOptions,
  parser: 'typescript'
})

if (manifest.generatedAt.length === 0) throw new Error('Manifest timestamp is missing')
if (check) {
  const current = fs.existsSync(target) ? fs.readFileSync(target, 'utf8') : ''
  if (current !== source) {
    console.error(
      'Soma cloud Skill presentation is stale. Run npm run generate:soma-cloud-skill-presentation.'
    )
    process.exit(1)
  }
  console.log(
    JSON.stringify(
      {
        ok: true,
        groups: groups.length,
        navigation: navigation.length,
        cloudSkills: records.length
      },
      null,
      2
    )
  )
  process.exit(0)
}

fs.writeFileSync(target, source, 'utf8')
console.log(
  JSON.stringify(
    {
      groups: groups.length,
      navigation: navigation.length,
      cloudSkills: records.length,
      target
    },
    null,
    2
  )
)
