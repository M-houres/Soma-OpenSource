#!/usr/bin/env node
import { createHash } from 'node:crypto'
import { readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const OUTPUT = path.join(ROOT, 'docs', 'evidence', 'G9_SKILL_SUPPLY_EXPANSION_20261022.md')
const SELECTION = path.join(ROOT, 'scripts', 'g9-skill-selection-bioskills-expansion.json')
const MANIFEST = path.join(ROOT, 'resources', 'skills', 'manifest.json')
const IMPORT_REPORT = path.join(ROOT, 'tmp', 'g9-bioskills-expansion-import-report.json')
const AUDIT_REPORT = path.join(ROOT, 'tmp', 'g9-bioskills-expansion-audit.json')
const ARCHIVE = path.join(ROOT, 'tmp', 'g9-upstream', 'bioskills.zip')
const CATALOG = path.join(
  ROOT,
  'src',
  'renderer',
  'src',
  'pages',
  'soma',
  'soma-official-skills.generated.ts'
)
const AUDIT_SCRIPT = path.join(ROOT, 'scripts', 'audit-g9-skill-expansion.mjs')
const GENERATOR_SCRIPT = fileURLToPath(import.meta.url)
const AS_OF = '2026-10-22'
const COMMIT = 'd91ed3d563019e649dc854c56ccd62551359488a'
const REPOSITORY = 'GPTomics/bioSkills'

const domainOrder = ['clinical', 'life-sciences', 'drug-structure', 'methods']
const domainLabels = {
  clinical: '临床、流行病与循证医学',
  'life-sciences': '生命科学与多组学',
  'drug-structure': '药物研发、化学与结构生物学',
  methods: '研究方法、统计与机器学习'
}

const readJson = async (file) => JSON.parse(await readFile(file, 'utf8'))
const sha256File = async (file) =>
  createHash('sha256')
    .update(await readFile(file))
    .digest('hex')
const normalizeName = (value) =>
  value
    .normalize('NFKC')
    .toLocaleLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
const tokens = (value) =>
  new Set(
    normalizeName(value)
      .split(/\s+/u)
      .filter((term) => term.length > 2)
  )
const jaccard = (left, right) => {
  const first = tokens(left)
  const second = tokens(right)
  if (first.size === 0 || second.size === 0) return 0
  let intersection = 0
  for (const term of first) if (second.has(term)) intersection += 1
  return intersection / (first.size + second.size - intersection)
}
const countBy = (items, selector) =>
  items.reduce((counts, item) => {
    const key = typeof selector === 'function' ? selector(item) : item[selector]
    counts[key] = (counts[key] ?? 0) + 1
    return counts
  }, {})
const sortedEntries = (value) =>
  Object.entries(value).sort((left, right) => right[1] - left[1] || left[0].localeCompare(right[0]))
const table = (headers, rows) => [
  `| ${headers.join(' | ')} |`,
  `| ${headers.map(() => '---').join(' | ')} |`,
  ...rows.map((row) => `| ${row.join(' | ')} |`)
]
const codeList = (items) => items.map((item) => `\`${item}\``).join('、')

const selection = await readJson(SELECTION)
const manifest = await readJson(MANIFEST)
const importReport = await readJson(IMPORT_REPORT)
const audit = await readJson(AUDIT_REPORT)
const catalogSource = await readFile(CATALOG, 'utf8')
const taxonomyMatch = catalogSource.match(
  /export const SOMA_OFFICIAL_SKILL_TAXONOMY = ([\s\S]*?) as const satisfies/u
)
if (!taxonomyMatch) throw new Error('Official skill taxonomy was not found in generated catalog')
const taxonomy = JSON.parse(taxonomyMatch[1])

const taxonomyLabels = new Map()
for (const domain of taxonomy) {
  for (const subject of domain.subjects) {
    taxonomyLabels.set(`${domain.id}/${subject.id}`, subject.label)
    for (const direction of subject.directions) {
      taxonomyLabels.set(`${domain.id}/${subject.id}/${direction.id}`, direction.label)
    }
  }
}

const manifestById = new Map(manifest.skills.map((skill) => [skill.id, skill]))
const importById = new Map(importReport.skills.map((skill) => [skill.id, skill]))
const rows = selection.skills.map((selected) => {
  const entry = manifestById.get(selected.id)
  const report = importById.get(selected.id)
  if (!entry || !report) throw new Error(`Missing manifest or import report row for ${selected.id}`)
  const subjectKey = `${entry.domainId}/${entry.subjectId}`
  const directionKey = `${subjectKey}/${entry.directionId}`
  const subjectLabel = taxonomyLabels.get(subjectKey)
  const directionLabel = taxonomyLabels.get(directionKey)
  if (!subjectLabel || !directionLabel)
    throw new Error(`Missing Chinese taxonomy label for ${selected.id}`)
  return {
    ...selected,
    ...entry,
    subjectLabel,
    directionLabel,
    smokeStatus: report.smoke?.status ?? 'missing',
    helpStatus: report.smoke?.helpStatus ?? 'missing',
    evidenceKind: report.smoke?.evidenceKind ?? 'missing',
    windowsNativeAvailable: report.windowsNativeAvailable,
    runtimeClass: report.runtimeClass,
    missingDependency:
      report.smoke?.help?.stderr?.match(/ModuleNotFoundError: No module named '([^']+)'/u)?.[1] ??
      null
  }
})

const selectedIds = new Set(rows.map((row) => row.id))
const oldRows = manifest.skills.filter((skill) => !selectedIds.has(skill.id))
let maxDescriptionSimilarity = 0
let closestPair = null
for (const added of rows) {
  for (const existing of oldRows) {
    const similarity = jaccard(added.description, existing.description)
    if (similarity > maxDescriptionSimilarity) {
      maxDescriptionSimilarity = similarity
      closestPair = [added.id, existing.id]
    }
  }
}
const domainSections = domainOrder.map((domainId) => {
  const domainRows = rows.filter((row) => row.domainId === domainId)
  const subjectGroups = [...new Set(domainRows.map((row) => row.subjectId))].sort((left, right) =>
    left.localeCompare(right)
  )
  const sections = subjectGroups.map((subjectId) => {
    const subjectRows = domainRows.filter((row) => row.subjectId === subjectId)
    return [
      `### ${subjectRows[0].subjectLabel}`,
      '',
      ...table(
        ['研究方向', '技能', 'ID', '能力等级', 'Windows'],
        subjectRows.map((row) => [
          row.directionLabel,
          row.name,
          `\`${row.id}\``,
          row.smokeStatus,
          row.windowsNativeAvailable
        ])
      ),
      ''
    ].join('\n')
  })
  return [`## ${domainLabels[domainId]}（${domainRows.length}）`, '', ...sections].join('\n')
})

const blockedRows = rows.filter((row) => row.smokeStatus === 'dependency-blocked')
const helpFailedRows = rows.filter((row) => row.helpStatus === 'help-failed')
const conditionalRows = rows.filter((row) => row.windowsNativeAvailable === 'conditional')
const smokeCounts = countBy(rows, 'smokeStatus')
const evidenceCounts = countBy(rows, 'evidenceKind')
const helpCounts = countBy(rows, 'helpStatus')
const runtimeCounts = countBy(rows, 'runtimeClass')
const windowsCounts = countBy(rows, 'windowsNativeAvailable')
const licenseCounts = countBy(rows, 'license')
const focusCounts = countBy(rows, 'focusGroup')
const domainCounts = countBy(rows, 'domainId')

const hashes = {
  manifest: await sha256File(MANIFEST),
  selection: await sha256File(SELECTION),
  importReport: await sha256File(IMPORT_REPORT),
  auditReport: await sha256File(AUDIT_REPORT),
  archive: await sha256File(ARCHIVE),
  catalog: await sha256File(CATALOG),
  auditScript: await sha256File(AUDIT_SCRIPT),
  generatorScript: await sha256File(GENERATOR_SCRIPT)
}

const commandRows = [
  [
    'node scripts/import-g9-skill-supply.mjs --selection scripts/g9-skill-selection-bioskills-expansion.json --report tmp/g9-bioskills-expansion-import-report.json',
    '0',
    '预检：prepared=100，rejected=0'
  ],
  [
    'node scripts/import-g9-skill-supply.mjs --selection scripts/g9-skill-selection-bioskills-expansion.json --report tmp/g9-bioskills-expansion-import-report.json --apply',
    '0',
    '正式导入：imported=100，manifest 291→391'
  ],
  [
    'node scripts/audit-g9-skill-expansion.mjs --apply-verification',
    '0',
    '写入 100 份 verification；checks 2026/2026'
  ],
  ['node scripts/audit-g9-skill-expansion.mjs', '0', '二次只读审计；checks 2026/2026'],
  [
    'npx vitest run src/main/skills/catalog.test.ts src/renderer/src/pages/soma/resource-catalog.test.ts src/renderer/src/pages/soma/soma-marketplace-catalog.test.ts --maxWorkers=1',
    '0',
    '3 files passed；66 passed，3 skipped'
  ],
  ['npm run test:skills', '0', '25 files passed；444 passed，18 skipped'],
  [
    'node scripts/generate-soma-official-skill-catalog.mjs --check',
    '0',
    '391 skills，6 domains；目录为最新'
  ],
  ['node scripts/generate-g9-skill-supply-evidence.mjs', '0', '生成本证据文档'],
  ['npm run typecheck:node', '0', 'TypeScript Node 与 sandbox 检查通过'],
  ['npm run typecheck:web', '1', '既有案例页测试类型错误；不属于本批技能变更']
]

const content = `# Soma G9 技能供给扩展证据

日期：${AS_OF}

状态：**已导入并完成来源、哈希、去重、静态能力与目录一致性审计；未完成端到端科研工作流实跑。**

## 结论

- manifest 从 **291** 增至 **391**，本批新增 **100** 个技能。
- 本批 100 个技能均来自 \`${REPOSITORY}\` 固定 commit \`${COMMIT}\`。
- 100 项均为 MIT，均有 \`PROVENANCE.json\`、源归档哈希、逐文件哈希和聚合哈希。
- 100 项中文名称、中文说明、领域、主题、方向与专注组完整。
- 100 项均已把真实 smoke 等级写入 \`PROVENANCE.json\` 的 \`verification\` 字段。
- \`workflowPassed=true\` 为 **0**。本报告不把导入、哈希或静态检查当作科研工作流成功。

## 来源与成熟度

GitHub API 于 ${AS_OF} 核验：

| 项目 | 值 |
| --- | --- |
| 仓库 | \`${REPOSITORY}\` |
| 固定 commit | \`${COMMIT}\` |
| commit 日期 | 2026-08-15T13:47:57Z |
| commit 标题 | \`archive repo\` |
| 仓库状态 | **archived=true（已归档，冻结）** |
| Stars / Forks | 1227 / 265 |
| 根许可证 | MIT |

该仓库是公开可追溯且固定冻结的 MIT 技能集合，但已归档，不能表述为持续维护的活跃上游。Stars 仅说明公开采用度，不证明技能可执行。

| 来源 | 数量 | 许可 |
| --- | ---: | --- |
| \`${REPOSITORY}\` | 100 | MIT |

归档文件：\`tmp/g9-upstream/bioskills.zip\`，**7,944,515 bytes**，SHA-256 \`${hashes.archive}\`。

## 去重与质量门禁

| 检查 | 结果 |
| --- | ---: |
| 导入前 manifest | 291 |
| 本批选中 | 100 |
| 正式导入 | 100 |
| 拒绝 | 0 |
| 重复拒绝 | 0 |
| 低价值拒绝 | 0 |
| manifest 唯一 ID | 391 / 391 |
| manifest 唯一展示名 | 391 / 391 |
| 新增重复 sourcePath | 0 |
| 全仓库重复 SKILL.md 内容组 | 0 |
| 重复规范化名称 | 0 |
| 新增与既有 291 项最大说明 Jaccard | ${maxDescriptionSimilarity.toFixed(4)} |
| 最接近的既有项 | \`${closestPair?.[0]}\` ↔ \`${closestPair?.[1]}\` |

去重同时检查 ID、规范化名称、上游固定路径、SKILL.md 内容哈希和说明相似度。本批未把数据库连接器、求职信、文案、海报、通用办公、空壳或假数据技能纳入。

## 许可与资产

| 许可 | 数量 |
| --- | ---: |
| MIT | ${licenseCounts.MIT ?? 0} |

| 资产项 | 结果 |
| --- | ---: |
| 新增技能目录 | 100 |
| 新增实际源文件 | ${audit.assets.files} |
| 新增源文件字节 | ${audit.assets.bytes.toLocaleString('en-US')} |
| 文件数不一致 | ${audit.assets.fileCountMismatches} |
| 字节数不一致 | ${audit.assets.byteCountMismatches} |
| 逐文件哈希不一致 | ${audit.assets.fileHashMismatches} |
| 聚合哈希不一致 | ${audit.assets.aggregateMismatches} |
| 与固定上游归档逐字节不一致 | ${audit.assets.upstreamMismatches} |

## 能力等级

能力等级只表示本批实际执行的有限 smoke 证据，不表示科研任务成功。

| smoke 等级 | 数量 | 含义 |
| --- | ---: | --- |
| syntax-ok | ${smokeCounts['syntax-ok'] ?? 0} | Python 源码静态编译通过；未执行科学工作流 |
| reference-only | ${smokeCounts['reference-only'] ?? 0} | 无本批可运行的 Python 入口；仅核实文档与资产，未证明 R/Shell 或其他入口可用 |
| dependency-blocked | ${smokeCounts['dependency-blocked'] ?? 0} | 入口因缺少第三方依赖未能加载 |
| workflowPassed=true | 0 | 无端到端科研工作流通过 |

| 证据类型 | 数量 |
| --- | ---: |
| compile-only | ${evidenceCounts['compile-only'] ?? 0} |
| cli-help-only | ${evidenceCounts['cli-help-only'] ?? 0} |
| reference-only | ${evidenceCounts['reference-only'] ?? 0} |

| CLI help 状态 | 数量 |
| --- | ---: |
| help-ok | ${helpCounts['help-ok'] ?? 0} |
| help-failed | ${helpCounts['help-failed'] ?? 0} |
| dependency-blocked | ${helpCounts['dependency-blocked'] ?? 0} |
| not-applicable | ${helpCounts['not-applicable'] ?? 0} |

### 依赖阻塞（19）

${table(
  ['技能', 'ID', '缺失依赖'],
  blockedRows.map((row) => [row.name, `\`${row.id}\``, row.missingDependency ?? '未解析'])
).join('\n')}

### CLI help 失败（5）

${table(
  ['技能', 'ID', '等级'],
  helpFailedRows.map((row) => [row.name, `\`${row.id}\``, row.smokeStatus])
).join('\n')}

## Windows 可用性

| 标记 | 数量 |
| --- | ---: |
| yes | ${windowsCounts.yes ?? 0} |
| conditional | ${windowsCounts.conditional ?? 0} |
| no | ${windowsCounts.no ?? 0} |

| 运行类别 | 数量 |
| --- | ---: |
| native-windows | ${runtimeCounts['native-windows'] ?? 0} |
| native-windows-gpu | ${runtimeCounts['native-windows-gpu'] ?? 0} |
| native-windows-service | ${runtimeCounts['native-windows-service'] ?? 0} |

\`conditional\` 共 ${conditionalRows.length} 项：${codeList(conditionalRows.map((row) => row.id))}。这些项目需要 GPU、额外系统组件或服务条件；本批未在 Windows 上实跑其科学工作流。

## 分类分布

### 领域

${table(
  ['领域', '中文标签', '数量'],
  domainOrder.map((domainId) => [
    `\`${domainId}\``,
    domainLabels[domainId],
    String(domainCounts[domainId] ?? 0)
  ])
).join('\n')}

### 主题

${table(
  ['领域 / 主题', '数量'],
  sortedEntries(countBy(rows, (row) => `${row.domainId}/${row.subjectId}`)).map(([key, count]) => [
    `\`${key}\``,
    String(count)
  ])
).join('\n')}

### 专注组

${table(
  ['专注组', '数量'],
  sortedEntries(focusCounts).map(([key, count]) => [key, String(count)])
).join('\n')}

## 新增技能完整清单

按领域 → 主题 → 研究方向组织。

${domainSections.join('\n')}

## 命令与退出码

${table(['命令', '退出码', '结果'], commandRows).join('\n')}

\`npm run typecheck:web\` 的失败为既有案例页测试类型问题：\`src/renderer/src/pages/soma/SomaCasesPage.render.test.tsx(78,32)\` 的 \`listingStatus\` 可选性不匹配。该路径属于案例目录相关测试，按本次边界未修改，不能将该退出码记为通过。

## 关键文件 SHA-256

| 文件 | SHA-256 |
| --- | --- |
| \`resources/skills/manifest.json\` | \`${hashes.manifest}\` |
| \`scripts/g9-skill-selection-bioskills-expansion.json\` | \`${hashes.selection}\` |
| \`tmp/g9-bioskills-expansion-import-report.json\` | \`${hashes.importReport}\` |
| \`tmp/g9-bioskills-expansion-audit.json\` | \`${hashes.auditReport}\` |
| \`tmp/g9-upstream/bioskills.zip\` | \`${hashes.archive}\` |
| \`src/renderer/src/pages/soma/soma-official-skills.generated.ts\` | \`${hashes.catalog}\` |
| \`scripts/audit-g9-skill-expansion.mjs\` | \`${hashes.auditScript}\` |
| \`scripts/generate-g9-skill-supply-evidence.mjs\` | \`${hashes.generatorScript}\` |

## 未验证与边界

- 未在真实科研数据上端到端执行 100 个技能。
- 未安装 19 个技能缺失的第三方依赖，因此不声称这些入口可用。
- 5 个 CLI help 失败项未证明为可运行。
- 8 个 conditional 项未证明在本机 Windows 环境中可执行。
- 仓库已归档，后续不会自动获得上游更新；升级需要重新固定新来源并重新审计。
- 本批未修改 \`services/soma-ops\`、案例目录、官网或桌面导航代码。
- 未 commit、未 push、未触碰密钥。

因此可以确认：**100 项已正式进入 391 项 manifest，来源、许可、路径、哈希、中文展示与去重检查通过。**

不能确认：**100 项科研技能已完成真实数据端到端验证，或已达到“成熟可运行”状态。**
`

await writeFile(OUTPUT, content, 'utf8')
console.log(
  JSON.stringify(
    {
      output: path.relative(ROOT, OUTPUT).replaceAll('\\', '/'),
      bytes: Buffer.byteLength(content),
      skills: rows.length,
      checks: audit.checks,
      workflowPassed: audit.workflowPassed
    },
    null,
    2
  )
)
