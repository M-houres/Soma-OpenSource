import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildSomaData } from './lib/soma-data.mjs'

const REPO_ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)), '..')
const WEBSITE_ROOT = join(REPO_ROOT, 'website')
const OUTPUT_PATH = join(REPO_ROOT, '.artifacts', 'product-alignment', 'latest.json')
const failures = []
const warnings = []

const check = (condition, message) => {
  if (!condition) failures.push(message)
}

const read = (path) => readFileSync(path, 'utf8')
const readJson = (path) => JSON.parse(read(path))
const contains = (source, value, label) =>
  check(source.includes(value), `${label}: missing ${JSON.stringify(value)}`)
const numberForms = (value) => [String(value), new Intl.NumberFormat('zh-CN').format(value)]
const containsNumber = (source, value, label) =>
  check(
    numberForms(value).some((form) => source.includes(form)),
    `${label}: missing ${JSON.stringify(value)}`
  )
const excludes = (source, value, label) =>
  check(!source.includes(value), `${label}: must not contain ${JSON.stringify(value)}`)

const data = buildSomaData()
const cloudSkillCatalog = readJson(join(REPO_ROOT, 'resources', 'cloud-skills', 'all-skills.json'))
const cloudSkillCount = cloudSkillCatalog.totals.cloudPackages
const localLibrarySkillCount = cloudSkillCatalog.totals.localLibrary
const installableSkillCount =
  localLibrarySkillCount - cloudSkillCatalog.totals.preinstalled + cloudSkillCount
const userSelectableSkillCount =
  cloudSkillCatalog.totals.canonical - data.skillCounts.runtimeInternal
const htmlFiles = readdirSync(WEBSITE_ROOT)
  .filter((file) => file.endsWith('.html'))
  .sort()
const html = new Map(htmlFiles.map((file) => [file, read(join(WEBSITE_ROOT, file))]))
const allHtml = [...html.values()].join('\n')

const forbiddenPublicCopy = [
  '智能体与运行环境',
  '智能体页面',
  '默认智能体',
  '设置里的智能体',
  '技能和数据库',
  '数据库和技能',
  '界面、技能和数据库',
  'Soma Ops',
  '集赞有礼',
  '底座',
  'Help Center 与 Feedback',
  '版本和可用状态'
]
for (const value of forbiddenPublicCopy) {
  excludes(allHtml, value, 'generated public HTML')
}

const requiredPublicPages = [
  'index.html',
  'integrity.html',
  'skills.html',
  'databases.html',
  'tutorials.html',
  'docs.html',
  'docs-agents.html',
  'docs-models.html',
  'docs-billing.html',
  'docs-troubleshooting.html'
]
for (const file of requiredPublicPages) {
  check(html.has(file), `generated public HTML: missing ${file}`)
}

const index = html.get('index.html') ?? ''
// The homepage links to both markets through the primary navigation; assert the destinations
// rather than the label copy so the footer can stay a single compliance line.
for (const href of ['skills.html', 'databases.html']) {
  check(index.includes(`href="${href}"`), `index.html: missing link to ${href}`)
}
for (const value of [
  cloudSkillCatalog.totals.canonical,
  userSelectableSkillCount,
  data.skillCounts.preinstalled,
  localLibrarySkillCount,
  cloudSkillCount,
  installableSkillCount,
  cloudSkillCatalog.totals.groups,
  data.databaseSourceCounts.sources,
  data.connectorCounts.catalog
]) {
  containsNumber(index, value, 'index.html')
}

for (const value of [
  cloudSkillCatalog.totals.canonical,
  userSelectableSkillCount,
  data.skillCounts.preinstalled,
  localLibrarySkillCount,
  cloudSkillCount,
  installableSkillCount,
  cloudSkillCatalog.totals.groups
]) {
  containsNumber(html.get('skills.html') ?? '', value, 'skills.html')
}
for (const value of [
  cloudSkillCatalog.totals.canonical,
  userSelectableSkillCount,
  localLibrarySkillCount,
  installableSkillCount,
  data.skillCounts.runtimeInternal,
  cloudSkillCatalog.totals.groups,
  data.skillCounts.preinstalled,
  cloudSkillCount
]) {
  containsNumber(html.get('docs-resources.html') ?? '', value, 'docs-resources.html')
}

const publicSkillDetailPages = readdirSync(join(WEBSITE_ROOT, 'skills'))
  .filter((file) => file.endsWith('.html')).length

check(
  cloudSkillCatalog.totals.canonical === localLibrarySkillCount + cloudSkillCount,
  'skill counts: canonical total must equal local library plus cloud packages'
)
check(
  installableSkillCount ===
    localLibrarySkillCount - cloudSkillCatalog.totals.preinstalled + cloudSkillCount,
  'skill counts: installable total must equal local on-demand plus cloud packages'
)
check(
  userSelectableSkillCount ===
    cloudSkillCatalog.totals.canonical - data.skillCounts.runtimeInternal,
  'skill counts: user-selectable total must exclude runtime-internal tools'
)
check(
  data.skillCounts.preinstalled ===
    data.skillCounts.preinstalledBrowsable + data.skillCounts.runtimeInternal,
  'skill counts: preinstalled total must equal browsable preinstalled plus runtime-internal'
)
check(
  publicSkillDetailPages === cloudSkillCatalog.totals.canonical,
  `skill counts: public detail pages ${publicSkillDetailPages} must match canonical ${cloudSkillCatalog.totals.canonical}`
)
check(!html.has('specialists.html'), 'generated public HTML: Expert page must be removed')
check(!allHtml.includes('href="specialists.html"'), 'generated public HTML: Expert links remain')
contains(
  html.get('skills.html') ?? '',
  'data-skill-search',
  'skills.html: catalogue search is missing'
)
contains(
  html.get('skills.html') ?? '',
  'data-skill-catalog',
  'skills.html: public catalogue is missing'
)
containsNumber(
  html.get('docs-resources.html') ?? '',
  data.skillCounts.runtimeInternal,
  'docs-resources.html: runtime-internal count must be explained'
)
contains(
  html.get('docs-resources.html') ?? '',
  '项为运行环境内置',
  'docs-resources.html: runtime-internal boundary must be explained'
)
contains(
  html.get('docs-resources.html') ?? '',
  `官网为全部 ${new Intl.NumberFormat('zh-CN').format(data.skillCounts.canonical)} 项技能提供详情与下载包`,
  'docs-resources.html: complete downloadable Skill catalogue must be explained'
)
contains(
  html.get('docs-resources.html') ?? '',
  '项按需技能均从签名云市场获取',
  'docs-resources.html: on-demand delivery source must be explained'
)

for (const file of ['databases.html', 'docs-resources.html']) {
  const source = html.get(file) ?? ''
  for (const value of [
    String(data.databaseSourceCounts.sources),
    String(data.connectorCounts.catalog)
  ]) {
    contains(source, value, file)
  }
}

const docsAgents = html.get('docs-agents.html') ?? ''
contains(docsAgents, '科研引擎与科研环境', 'docs-agents.html')
contains(docsAgents, '科研引擎', 'docs-agents.html')
contains(docsAgents, '科研环境', 'docs-agents.html')
contains(docsAgents, '由 Soma 统一维护和更新', 'docs-agents.html')
contains(docsAgents, '不需要选择引擎、配置参数或填写密钥', 'docs-agents.html')
excludes(docsAgents, '智能体', 'docs-agents.html')
excludes(docsAgents, '自定义运行配置', 'docs-agents.html')
excludes(docsAgents, '多种模型端点', 'docs-agents.html')

const integrity = html.get('integrity.html') ?? ''
contains(integrity, data.release.version, 'integrity.html')
if (data.release.installer?.file) {
  contains(integrity, data.release.installer.file, 'integrity.html')
}

const adminHtml = read(join(REPO_ROOT, 'services', 'soma-ops', 'admin', 'index.html'))
const adminApp = read(join(REPO_ROOT, 'services', 'soma-ops', 'admin', 'app.js'))
const accountGrowthRoutes = read(
  join(REPO_ROOT, 'services', 'soma-ops', 'src', 'routes', 'account-growth.ts')
)
const adminAnnouncementRoutes = read(
  join(REPO_ROOT, 'services', 'soma-ops', 'src', 'routes', 'admin-announcements.ts')
)
contains(adminHtml, 'Soma 运营后台', 'services/soma-ops/admin/index.html')
contains(adminApp, 'Soma 运营后台', 'services/soma-ops/admin/app.js')
contains(adminApp, '科研技能库与科研资源库', 'services/soma-ops/admin/app.js')
contains(adminApp, '分享有礼', 'services/soma-ops/admin/app.js')
contains(adminApp, '邀请有礼', 'services/soma-ops/admin/app.js')
contains(adminApp, '活动审核', 'services/soma-ops/admin/app.js')
contains(adminApp, '科研目录', 'services/soma-ops/admin/app.js')
contains(adminApp, '每日签到', 'services/soma-ops/admin/app.js')
contains(adminApp, '未读公告会在桌面端登录后自动弹出', 'services/soma-ops/admin/app.js')
excludes(adminApp, '分享有奖', 'services/soma-ops/admin/app.js')
for (const value of ['技能库与资源库发布', '集赞（旧版）', '增长审核']) {
  excludes(adminApp, value, 'services/soma-ops/admin/app.js')
}

for (const route of [
  '/v1/announcements',
  '/v1/announcements/:id/dismiss',
  '/v1/me/daily-sign/status',
  '/v1/me/daily-sign',
  '/v1/redemption-codes/redeem'
]) {
  contains(accountGrowthRoutes, route, 'services/soma-ops/src/routes/account-growth.ts')
}
for (const route of ['/v1/admin/announcements', '/v1/admin/announcements/:id']) {
  contains(adminAnnouncementRoutes, route, 'services/soma-ops/src/routes/admin-announcements.ts')
}
check(
  existsSync(
    join(REPO_ROOT, 'services', 'soma-ops', 'migrations', '037_align_share_reward_copy.sql')
  ),
  'services/soma-ops/migrations: missing 037_align_share_reward_copy.sql'
)

const localeRoot = join(REPO_ROOT, 'src', 'shared', 'i18n', 'locales')
const expectedRendererCopy = {
  'zh-Hans': {
    'Research environment': '科研环境',
    'Research skills': '科研技能库',
    'Research databases': '科研数据库',
    'Creation rewards': '创作有礼',
    'Forward and collect likes': '转发集赞',
    'Creation rewards are not available yet.': '创作有礼暂未开放。'
  }
}
const locales = Object.fromEntries(
  Object.keys(expectedRendererCopy).map((locale) => [
    locale,
    readJson(join(localeRoot, `${locale}.json`))
  ])
)
for (const [locale, expected] of Object.entries(expectedRendererCopy)) {
  for (const [key, value] of Object.entries(expected)) {
    check(locales[locale].renderer?.[key] === value, `${locale} renderer: ${key} must be ${value}`)
  }
}

const shareCampaignCopy = 'I am joining the Soma campaign "{{name}}".'
const legacyShareCopy =
  /集赞有礼|集讚有禮|分享有奖|分享有獎|Kreativkampagne|creación de SOMA|création SOMA|創作キャンペーン|창작 캠페인|Творческая кампания|Награды за публикации/iu
const legacyActivityEmptyCopy =
  'New check-ins, campaigns, and invite rewards will appear here when operations enables them.'
for (const [locale, catalog] of Object.entries(locales)) {
  check(
    !Object.prototype.hasOwnProperty.call(catalog.renderer ?? {}, legacyActivityEmptyCopy),
    `${locale} renderer: activity center must not advertise check-ins`
  )
  for (const key of [shareCampaignCopy, 'Open Soma > My > Campaigns']) {
    check(
      !legacyShareCopy.test(String(catalog.renderer?.[key] ?? '')),
      `${locale} renderer: campaign copy still uses a legacy or misleading label in ${key}`
    )
  }
}
check(
  !read(
    join(REPO_ROOT, 'src', 'renderer', 'src', 'pages', 'soma', 'SomaActivityCenterDialog.tsx')
  ).includes(legacyActivityEmptyCopy),
  'SomaActivityCenterDialog: activity center must not advertise check-ins'
)

const packageVersion = readJson(join(REPO_ROOT, 'package.json')).version
const publicRelease = data.release
const releaseChannelAligned = packageVersion === publicRelease.version
if (!releaseChannelAligned) {
  warnings.push(
    `release channel: local product ${packageVersion} differs from public stable ${publicRelease.version}; keep the rebuilt website unpublished until the stable channel is switched`
  )
}

const report = {
  schema: 'soma-product-alignment/v1',
  checkedAt: new Date().toISOString(),
  sources: {
    publicPages: htmlFiles.length,
    adminNavigation: true,
    translatedLocales: Object.keys(expectedRendererCopy).length
  },
  productTruth: {
    canonicalSkills: cloudSkillCatalog.totals.canonical,
    userSelectableSkills: userSelectableSkillCount,
    localLibrarySkills: localLibrarySkillCount,
    cloudSkills: cloudSkillCount,
    installableSkills: installableSkillCount,
    officialSkills: data.skillCounts.official,
    browsableSkills: data.skillCounts.browsable,
    runtimeInternalSkills: data.skillCounts.runtimeInternal,
    researchPackages: data.skillCounts.packages,
    preinstalledSkills: data.skillCounts.preinstalled,
    browsablePreinstalledSkills: data.skillCounts.preinstalledBrowsable,
    onDemandSkills: data.skillCounts.onDemand,
    databaseSources: data.databaseSourceCounts.sources,
    connectorChannels: data.connectorCounts.catalog,
    releaseVersion: data.release.version
  },
  marketplaceSkillCatalog: {
    totalSkills: cloudSkillCatalog.totals.canonical,
    userSelectableSkills: userSelectableSkillCount,
    localLibrarySkills: localLibrarySkillCount,
    cloudSkills: cloudSkillCount,
    installableSkills: installableSkillCount,
    preinstalledSkills: cloudSkillCatalog.totals.preinstalled,
    researchGroups: cloudSkillCatalog.totals.groups,
    displayGroups: cloudSkillCatalog.totals.groups + 1
  },
  releaseChannel: {
    productVersion: packageVersion,
    publicStableVersion: publicRelease.version,
    aligned: releaseChannelAligned
  },
  warnings,
  result: failures.length === 0 ? (warnings.length ? 'passed_with_warnings' : 'passed') : 'failed',
  failures
}

mkdirSync(dirname(OUTPUT_PATH), { recursive: true })
writeFileSync(OUTPUT_PATH, `${JSON.stringify(report, null, 2)}\n`, 'utf8')
console.log(JSON.stringify(report, null, 2))
if (failures.length) process.exitCode = 1
