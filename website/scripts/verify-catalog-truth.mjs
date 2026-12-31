import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildSomaData } from './lib/soma-data.mjs'

const REPO_ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)), '..')
const WEBSITE_ROOT = join(REPO_ROOT, 'website')
const caseStorePublic = process.env.SOMA_CASE_STORE_PUBLIC === 'true'
const snapshot = JSON.parse(
  readFileSync(join(WEBSITE_ROOT, 'data', 'ops-public-cases.json'), 'utf8')
)
const baseUrlArgument = process.argv.find((argument) => argument.startsWith('--base-url='))
const liveBaseUrl = baseUrlArgument?.slice('--base-url='.length).replace(/\/+$/u, '')
const failures = []
const check = (condition, message) => {
  if (!condition) failures.push(message)
}
const numberForms = (value) => [String(value), new Intl.NumberFormat('zh-CN').format(value)]
const includesNumber = (source, value) => numberForms(value).some((form) => source.includes(form))

const published = new Map(snapshot.items.map((item) => [item.caseId, item]))
check(snapshot.schema === 'soma-ops-public-cases/v1', 'unexpected public-case snapshot schema')
check(published.size === snapshot.items.length, 'public-case snapshot contains duplicate case ids')
for (const item of snapshot.items) {
  check(item.listingStatus === 'published', `${item.caseId}: snapshot item is not published`)
  check(
    item.accessType !== 'free' || item.priceCents === 0,
    `${item.caseId}: free case has a price`
  )
}

const localCaseIds = readdirSync(join(REPO_ROOT, 'resources', 'cases'), { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .map((entry) => entry.name)
const sitemap = readFileSync(join(WEBSITE_ROOT, 'sitemap.xml'), 'utf8')
const generatedHtmlFiles = readdirSync(WEBSITE_ROOT)
  .filter((file) => file.endsWith('.html'))
  .map((file) => ({ file, content: readFileSync(join(WEBSITE_ROOT, file), 'utf8') }))
const generatedHtml = generatedHtmlFiles.map((entry) => entry.content).join('\n')
const detailPages = generatedHtmlFiles
  .map((entry) => entry.file)
  .filter((file) => file.startsWith('case-'))

const siteData = buildSomaData()
const cloudSkillCatalog = JSON.parse(
  readFileSync(join(REPO_ROOT, 'resources', 'cloud-skills', 'all-skills.json'), 'utf8')
)
const cloudSkillCount = cloudSkillCatalog.totals.cloudPackages
const localLibrarySkillCount = cloudSkillCatalog.totals.localLibrary
const installableSkillCount =
  localLibrarySkillCount - cloudSkillCatalog.totals.preinstalled + cloudSkillCount
const userSelectableSkillCount =
  cloudSkillCatalog.totals.canonical - siteData.skillCounts.runtimeInternal
check(
  !existsSync(join(WEBSITE_ROOT, 'assets', 'catalog.js')),
  'catalog.js must not be published: the website no longer mirrors the full skill catalogue'
)

const skillsHtml = readFileSync(join(WEBSITE_ROOT, 'skills.html'), 'utf8')
const indexHtml = readFileSync(join(WEBSITE_ROOT, 'index.html'), 'utf8')
const docsResourcesHtml = readFileSync(join(WEBSITE_ROOT, 'docs-resources.html'), 'utf8')
const databasesHtml = readFileSync(join(WEBSITE_ROOT, 'databases.html'), 'utf8')
const expectedCatalogMeta = `canonical=${cloudSkillCatalog.totals.canonical};userSelectable=${userSelectableSkillCount};preinstalled=${siteData.skillCounts.preinstalled};local=${localLibrarySkillCount};cloud=${cloudSkillCount};installable=${installableSkillCount};groups=${cloudSkillCatalog.totals.groups}`
for (const [label, html] of [
  ['skills.html', skillsHtml],
  ['index.html', indexHtml]
]) {
  const catalogMeta = html.match(/<meta name="soma:catalog" content="([^"]+)"/u)?.[1]
  check(
    catalogMeta === expectedCatalogMeta,
    `${label}: soma:catalog metadata must be ${expectedCatalogMeta}`
  )
}
for (const value of [
  cloudSkillCatalog.totals.canonical,
  userSelectableSkillCount,
  localLibrarySkillCount,
  installableSkillCount,
  siteData.skillCounts.runtimeInternal,
  cloudSkillCatalog.totals.groups,
  siteData.skillCounts.preinstalled,
  cloudSkillCount
]) {
  check(
    includesNumber(docsResourcesHtml, value),
    `docs-resources.html: missing technical catalog count ${value}`
  )
}
check(skillsHtml.includes('科研技能库'), 'skills.html: missing aligned product name')
check(databasesHtml.includes('科研数据'), 'databases.html: missing aligned product name')
check(
  skillsHtml.includes('data-skill-search'),
  'skills.html: missing searchable catalogue controls'
)
check(skillsHtml.includes('data-skill-catalog'), 'skills.html: missing the public skill catalogue')
check(
  databasesHtml.includes('data-database-catalog') &&
    databasesHtml.includes('data-database-search') &&
    databasesHtml.includes('data-database-domain'),
  'databases.html: missing the source catalogue, search, or domain filters'
)
const databaseCatalog = JSON.parse(
  readFileSync(join(WEBSITE_ROOT, 'assets', 'database-catalog.json'), 'utf8')
)
check(
  databaseCatalog.length === siteData.databaseSourceCounts.sources,
  `database-catalog.json: ${databaseCatalog.length} entries must match ${siteData.databaseSourceCounts.sources} product sources`
)
check(
  new Set(databaseCatalog.map((source) => source.id)).size === databaseCatalog.length,
  'database-catalog.json: source ids must be unique'
)
check(
  databaseCatalog.every(
    (source) =>
      typeof source.name === 'string' &&
      typeof source.officialHome === 'string' &&
      typeof source.accessState === 'string'
  ),
  'database-catalog.json: every source must carry name, official URL, and access state'
)

const skillDetailFiles = readdirSync(join(WEBSITE_ROOT, 'skills'))
  .filter((file) => file.endsWith('.html'))
  .map((file) => `skills/${file}`)
  .sort()
const publishedSkillCatalog = JSON.parse(
  readFileSync(join(WEBSITE_ROOT, 'assets', 'skill-catalog.json'), 'utf8')
)
const skillDistribution = JSON.parse(
  readFileSync(join(WEBSITE_ROOT, 'assets', 'skill-downloads', 'manifest.json'), 'utf8')
)
check(
  publishedSkillCatalog.length === cloudSkillCatalog.totals.canonical,
  `skill-catalog.json: ${publishedSkillCatalog.length} entries must match ${cloudSkillCatalog.totals.canonical} canonical skills`
)
check(
  publishedSkillCatalog.every(
    (skill) =>
      existsSync(join(WEBSITE_ROOT, skill.detailHref)) &&
      existsSync(join(WEBSITE_ROOT, skill.downloadHref))
  ),
  'skill-catalog.json: a detail page or downloadable package is missing'
)
check(
  skillDetailFiles.length === cloudSkillCatalog.totals.canonical,
  `public site must publish ${cloudSkillCatalog.totals.canonical} skill detail pages, found ${skillDetailFiles.length}`
)
const malformedSkillDetailPages = skillDetailFiles.filter((file) => {
  const html = readFileSync(join(WEBSITE_ROOT, file), 'utf8')
  return (
    !html.includes('class="si-package"') ||
    !html.includes('data-skill-download=') ||
    !html.includes('assets/skill-downloads/') ||
    html.includes('<!-- soma-legacy-redirect -->')
  )
})
check(
  malformedSkillDetailPages.length === 0,
  `skill detail pages missing package/download content: ${malformedSkillDetailPages.slice(0, 5).join(', ')}`
)
check(
  skillDistribution.skillCount === cloudSkillCatalog.totals.canonical,
  `skill download manifest: ${skillDistribution.skillCount} entries must match ${cloudSkillCatalog.totals.canonical} canonical skills`
)
check(
  Object.values(skillDistribution.skills).every(
    (entry) =>
      existsSync(join(WEBSITE_ROOT, entry.href)) &&
      statSync(join(WEBSITE_ROOT, entry.href)).size === entry.bytes
  ),
  'skill download manifest: one or more archives are missing or have changed size'
)
check(
  publishedSkillCatalog.every((skill) => sitemap.includes(`/${skill.detailHref}`)),
  'sitemap.xml: one or more skill detail URLs are missing'
)

const legacyPublicClaims = [
  '581',
  '487 项',
  '487项',
  '六类学科',
  '11 个研究领域',
  '11个研究领域',
  '大学科群',
  '云端包'
]
const renderedHtmlOnly = generatedHtmlFiles
  .filter((entry) => !entry.file.startsWith('skills/') && !entry.file.startsWith('skill-'))
  .map((entry) => entry.content)
  .join('\n')
const containsLegacyClaim = (claim) =>
  /^[0-9]+$/u.test(claim)
    ? new RegExp(`(?<![0-9A-Za-z,])${claim}(?![0-9A-Za-z])`, 'u').test(renderedHtmlOnly)
    : renderedHtmlOnly.includes(claim)
for (const claim of legacyPublicClaims) {
  check(!containsLegacyClaim(claim), `generated HTML contains legacy claim: ${claim}`)
}
const live = liveBaseUrl ? { baseUrl: liveBaseUrl, statuses: {}, api: {} } : null

if (caseStorePublic) {
  const casesHtml = readFileSync(join(WEBSITE_ROOT, 'cases.html'), 'utf8')
  const cards = [...casesHtml.matchAll(/data-case-id="([^"]+)"/gu)].map((match) => match[1])
  check(
    cards.length === published.size,
    `cases.html has ${cards.length} cards, expected ${published.size}`
  )
  check(new Set(cards).size === cards.length, 'cases.html has duplicate case cards')
  for (const caseId of cards)
    check(published.has(caseId), `${caseId}: card is not published by Ops`)
  for (const caseId of published.keys())
    check(cards.includes(caseId), `${caseId}: published card is missing`)
  check(
    JSON.stringify(detailPages.map((file) => file.slice(5, -5)).sort()) ===
      JSON.stringify([...published.keys()].sort()),
    `detail pages differ from published cases: ${detailPages.join(', ') || 'none'}`
  )
  for (const caseId of published.keys()) {
    check(
      sitemap.includes(`/case-${caseId}.html`),
      `${caseId}: published case is missing from sitemap`
    )
  }
  if (liveBaseUrl) {
    const catalog = await fetch(`${liveBaseUrl}/v1/catalog/cases`, {
      headers: { accept: 'application/json' },
      redirect: 'error',
      signal: AbortSignal.timeout(30_000)
    })
    check(catalog.ok, `live Ops catalog returned HTTP ${catalog.status}`)
    if (catalog.ok) {
      const body = await catalog.json()
      live.api.catalogCaseIds = (body.items ?? []).map((item) => item.caseId).sort()
      check(
        JSON.stringify(live.api.catalogCaseIds) === JSON.stringify([...published.keys()].sort()),
        'live Ops catalog does not match the committed public-case snapshot'
      )
    }
    for (const caseId of published.keys()) {
      const response = await fetch(`${liveBaseUrl}/case-${caseId}.html`, {
        redirect: 'manual',
        signal: AbortSignal.timeout(30_000)
      })
      live.statuses[caseId] = response.status
      check(response.status === 200, `${caseId}: live published detail page is ${response.status}`)
    }
  }
} else {
  // GA decision: the case store is structurally absent, not CSS-hidden.
  for (const file of ['cases.html', 'docs-cases.html', 'tutorial-case-replay.html']) {
    check(!generatedHtmlFiles.some((entry) => entry.file === file), `${file} must not be generated`)
  }
  check(
    detailPages.length === 0,
    `case detail pages must not be generated: ${detailPages.join(', ')}`
  )
  for (const caseId of new Set([...published.keys(), ...localCaseIds])) {
    check(!generatedHtml.includes(caseId), `${caseId}: case slug leaked into generated HTML`)
    check(!sitemap.includes(caseId), `${caseId}: case slug leaked into sitemap`)
  }
  check(!sitemap.includes('/cases.html'), 'sitemap must not list cases.html')
  check(!generatedHtml.includes('href="cases.html"'), 'generated HTML still links to cases.html')
  check(
    !generatedHtml.includes('href="docs-cases.html"'),
    'generated HTML still links to docs-cases.html'
  )
  check(
    !generatedHtml.includes('href="tutorial-case-replay.html"'),
    'generated HTML still links to tutorial-case-replay.html'
  )
  if (liveBaseUrl) {
    for (const path of ['/cases.html', '/docs-cases.html', '/tutorial-case-replay.html']) {
      const response = await fetch(`${liveBaseUrl}${path}`, {
        redirect: 'manual',
        signal: AbortSignal.timeout(30_000)
      })
      live.statuses[path] = response.status
      check(
        [404, 410].includes(response.status),
        `${path}: expected 404/410, got ${response.status}`
      )
    }
    for (const caseId of published.keys()) {
      const path = `/case-${caseId}.html`
      const response = await fetch(`${liveBaseUrl}${path}`, {
        redirect: 'manual',
        signal: AbortSignal.timeout(30_000)
      })
      live.statuses[path] = response.status
      check(
        [404, 410].includes(response.status),
        `${path}: expected 404/410, got ${response.status}`
      )
    }
    for (const path of ['/v1/catalog/cases']) {
      const response = await fetch(`${liveBaseUrl}${path}`, {
        headers: { accept: 'application/json' },
        redirect: 'manual',
        signal: AbortSignal.timeout(30_000)
      })
      live.api[path] = response.status
      const body = await response.text()
      check(
        [404, 410, 503].includes(response.status),
        `${path}: expected hidden status, got ${response.status}`
      )
      check(
        !body.includes('caseId') && !body.includes('case_id'),
        `${path}: returned case data while hidden`
      )
    }
  }
}

const report = {
  schema: 'soma-catalog-surface-verification/v1',
  generatedAt: new Date().toISOString(),
  mode: caseStorePublic ? 'public' : 'hidden',
  operationsBase: snapshot.operationsBase,
  snapshotFetchedAt: snapshot.fetchedAt,
  skillCatalog: {
    official: siteData.skillCounts.official,
    browsable: siteData.skillCounts.browsable,
    runtimeInternal: siteData.skillCounts.runtimeInternal,
    packages: siteData.skillCounts.packages,
    preinstalled: siteData.skillCounts.preinstalled,
    preinstalledBrowsable: siteData.skillCounts.preinstalledBrowsable,
    onDemand: siteData.skillCounts.onDemand,
    detailPages: publishedSkillCatalog.length,
    publicPreviewSkills: publishedSkillCatalog.length,
    downloadableSkillPackages: skillDistribution.skillCount,
    fullCatalogueOnWebsite: true
  },
  marketplaceSkillCatalog: {
    total: cloudSkillCatalog.totals.canonical,
    userSelectable: userSelectableSkillCount,
    preinstalled: cloudSkillCatalog.totals.preinstalled,
    localLibrary: localLibrarySkillCount,
    cloud: cloudSkillCount,
    installable: installableSkillCount,
    researchGroups: cloudSkillCatalog.totals.groups,
    displayGroups: cloudSkillCatalog.totals.groups + 1,
    runtimeInternal: siteData.skillCounts.runtimeInternal
  },
  generatedCaseDetailPages: detailPages,
  ...(live ? { live } : {}),
  result: failures.length === 0 ? 'passed' : 'failed',
  failures
}
const outputIndex = process.argv.findIndex((argument) => argument === '--json-output')
if (outputIndex >= 0) {
  const output = process.argv[outputIndex + 1]
  if (!output) throw new Error('--json-output requires a path')
  const { writeFileSync, mkdirSync } = await import('node:fs')
  mkdirSync(resolve(output, '..'), { recursive: true })
  writeFileSync(output, `${JSON.stringify(report, null, 2)}\n`, 'utf8')
}
console.log(JSON.stringify(report, null, 2))
if (failures.length) process.exitCode = 1
