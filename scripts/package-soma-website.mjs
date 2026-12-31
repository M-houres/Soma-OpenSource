import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { copyFileSync } from 'node:fs'
import { dirname, join, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

import * as tar from 'tar'

import { buildSomaData } from '../website/scripts/lib/soma-data.mjs'

const REPO_ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)))
const WEBSITE_ROOT = join(REPO_ROOT, 'website')
const EXCLUDED_PREFIXES = [
  'data/',
  'downloads/',
  'scripts/',
  'assets/screenshots/_source/',
  'assets/screenshots/specialists'
]
const EXCLUDED_FILES = new Set(['README.md'])

const argument = (name) => {
  const prefix = `--${name}=`
  return process.argv.find((value) => value.startsWith(prefix))?.slice(prefix.length)
}

const outputArgument = argument('output')
if (!outputArgument)
  throw new Error('usage: package-soma-website.mjs --output=<directory> [--archive-name=<name>]')

const outputDirectory = resolve(REPO_ROOT, outputArgument)
const artifactsRoot = join(REPO_ROOT, '.artifacts')
if (!outputDirectory.startsWith(`${artifactsRoot}${sep}`)) {
  throw new Error(`output must be inside ${artifactsRoot}`)
}
if (existsSync(outputDirectory)) throw new Error(`output already exists: ${outputDirectory}`)

const archiveName = argument('archive-name') ?? 'soma-website-v8.tar.gz'
if (!/^soma-website-[a-z0-9.-]+\.tar\.gz$/u.test(archiveName)) {
  throw new Error(`invalid archive name: ${archiveName}`)
}

const sha256 = (path) => createHash('sha256').update(readFileSync(path)).digest('hex')
const toPosix = (path) => path.split(sep).join('/')
const isPublicFile = (relativePath) =>
  !EXCLUDED_FILES.has(relativePath) &&
  !EXCLUDED_PREFIXES.some((prefix) => relativePath.startsWith(prefix)) &&
  (!relativePath.endsWith('.gz') ||
    (relativePath.startsWith('assets/skill-downloads/') && relativePath.endsWith('.tar.gz')))

const walk = (directory) =>
  readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name)
    return entry.isDirectory() ? walk(path) : [path]
  })

const files = walk(WEBSITE_ROOT)
  .map((path) => ({ path, relativePath: toPosix(relative(WEBSITE_ROOT, path)) }))
  .filter((entry) => isPublicFile(entry.relativePath))
  .sort((left, right) => left.relativePath.localeCompare(right.relativePath))

const publicHtmlPages = files.filter((entry) => entry.relativePath.endsWith('.html')).length
const skillDetailPages = files
  .filter((entry) => /^skills\/[^/]+\.html$/u.test(entry.relativePath))
  .filter(
    (entry) =>
      !readFileSync(join(WEBSITE_ROOT, entry.relativePath), 'utf8').includes(
        '<!-- soma-legacy-redirect -->'
      )
  ).length
const publishedCasePages = files.filter((entry) =>
  /^case-[^/]+\.html$/u.test(entry.relativePath)
).length
const caseStorePublic = process.env.SOMA_CASE_STORE_PUBLIC === 'true'
const websiteData = buildSomaData()
const cloudSkillCatalog = JSON.parse(
  readFileSync(join(REPO_ROOT, 'resources', 'cloud-skills', 'all-skills.json'), 'utf8')
)
const publicSkillCatalog = JSON.parse(
  readFileSync(join(WEBSITE_ROOT, 'assets', 'skill-catalog.json'), 'utf8')
)
const skillDistribution = JSON.parse(
  readFileSync(join(WEBSITE_ROOT, 'assets', 'skill-downloads', 'manifest.json'), 'utf8')
)
const specialistMarketplaceVersions = ['v1', 'v2']
const specialistMarketplaceRoots = new Map(
  specialistMarketplaceVersions.map((version) => [
    version,
    JSON.parse(
      readFileSync(
        join(WEBSITE_ROOT, 'specialist-marketplace', version, 'marketplace.json'),
        'utf8'
      )
    )
  ])
)
const specialistMarketplaceRoot = specialistMarketplaceRoots.get('v2')
const expectedHtmlPages =
  readdirSync(WEBSITE_ROOT).filter((name) => name.endsWith('.html')).length +
  readdirSync(join(WEBSITE_ROOT, 'skills')).filter((name) => name.endsWith('.html')).length
if (publicHtmlPages !== expectedHtmlPages) {
  throw new Error(`expected ${expectedHtmlPages} public HTML pages, found ${publicHtmlPages}`)
}
const skillsHtml = readFileSync(join(WEBSITE_ROOT, 'skills.html'), 'utf8')
if (
  !skillsHtml.includes('data-skill-catalog') ||
  !skillsHtml.includes('data-skill-search') ||
  !existsSync(join(WEBSITE_ROOT, 'assets', 'skill-catalog.json'))
) {
  throw new Error('searchable public Skill catalogue is incomplete')
}
if (
  skillDetailPages !== cloudSkillCatalog.totals.canonical ||
  publicSkillCatalog.length !== cloudSkillCatalog.totals.canonical
) {
  throw new Error(
    `expected ${cloudSkillCatalog.totals.canonical} skill detail pages and catalogue entries, found ${skillDetailPages} pages and ${publicSkillCatalog.length} entries`
  )
}
if (skillDistribution.skillCount !== cloudSkillCatalog.totals.canonical) {
  throw new Error(
    `expected ${cloudSkillCatalog.totals.canonical} downloadable Skill packages, found ${skillDistribution.skillCount}`
  )
}
if (caseStorePublic && publishedCasePages !== websiteData.cases.length) {
  throw new Error(
    `expected ${websiteData.cases.length} published case pages, found ${publishedCasePages}`
  )
}
if (!caseStorePublic && publishedCasePages !== 0) {
  throw new Error(`case store is hidden but found ${publishedCasePages} case pages`)
}
const requiredPublicFiles = [
  'index.html',
  'assets/skill-catalog.json',
  'assets/skill-downloads/manifest.json',
  ...specialistMarketplaceVersions.flatMap((version) => [
    `specialist-marketplace/${version}/marketplace.json`,
    `specialist-marketplace/${version}/marketplace.json.sig`
  ]),
  ...(caseStorePublic ? ['cases.html'] : []),
  'sitemap.xml',
  'robots.txt',
  'llms.txt',
  'security.txt',
  '.well-known/security.txt'
]
for (const required of requiredPublicFiles) {
  if (!files.some((entry) => entry.relativePath === required)) {
    throw new Error(
      `missing required public file: ${required} (run website/scripts/build-site.mjs with SOMA_SECURITY_CONTACT before packaging)`
    )
  }
}
const publicFileSet = new Set(files.map((entry) => entry.relativePath))
for (const [version, root] of specialistMarketplaceRoots) {
  for (const specialist of root.specialists) {
    const releaseRelative = `specialist-marketplace/${version}/${specialist.latest.release.path}`
    if (!publicFileSet.has(releaseRelative)) {
      throw new Error(`missing Specialist release file: ${releaseRelative}`)
    }
    const release = JSON.parse(readFileSync(join(WEBSITE_ROOT, releaseRelative), 'utf8'))
    const artifactRelative = `specialist-marketplace/${version}/${release.artifact.path}`
    if (!publicFileSet.has(artifactRelative)) {
      throw new Error(`missing Specialist artifact: ${artifactRelative}`)
    }
  }
}
const indexNowKeys = files.filter(
  (entry) => !entry.relativePath.includes('/') && /^[0-9a-f]{32}\.txt$/u.test(entry.relativePath)
)
if (indexNowKeys.length !== 1) {
  throw new Error(`expected exactly one IndexNow key file, found ${indexNowKeys.length}`)
}
const indexNowKey = indexNowKeys[0].relativePath.slice(0, -4)
if (readFileSync(join(WEBSITE_ROOT, indexNowKeys[0].relativePath), 'utf8').trim() !== indexNowKey) {
  throw new Error(`IndexNow key file content does not match ${indexNowKeys[0].relativePath}`)
}
for (const relative of ['security.txt', '.well-known/security.txt']) {
  const securityTxt = readFileSync(join(WEBSITE_ROOT, relative), 'utf8')
  for (const field of ['Contact:', 'Expires:', 'Canonical:']) {
    if (!new RegExp(`^${field}`, 'mu').test(securityTxt)) {
      throw new Error(`${relative} is missing ${field}`)
    }
  }
}

const contentDirectory = join(outputDirectory, 'content')
mkdirSync(contentDirectory, { recursive: true })
for (const entry of files) {
  const destination = join(contentDirectory, entry.relativePath)
  mkdirSync(dirname(destination), { recursive: true })
  copyFileSync(entry.path, destination)
}

const createdAt = new Date().toISOString()
const publicRelease = {
  schemaVersion: 1,
  createdAt,
  archive: archiveName,
  productVersion: websiteData.release.version,
  releaseEligible: websiteData.release.releaseEligible,
  publicFileCount: files.length,
  fileCount: files.length + 2,
  publishedCasePages,
  skillDetailPages,
  downloadableSkillPackages: skillDistribution.skillCount,
  specialistMarketplacePackages: specialistMarketplaceRoot.specialists.length,
  publicHtmlPages,
  excluded: ['downloads/', 'scripts/', 'data/', 'README.md']
}
writeFileSync(
  join(contentDirectory, 'release.json'),
  JSON.stringify(publicRelease, null, 2) + String.fromCharCode(10),
  'utf8'
)

const archivedContent = walk(contentDirectory)
  .map((file) => ({ path: file, relativePath: toPosix(relative(contentDirectory, file)) }))
  .sort((left, right) => left.relativePath.localeCompare(right.relativePath))
const manifest = archivedContent.map((entry) => sha256(entry.path) + '  ' + entry.relativePath)
writeFileSync(
  join(contentDirectory, 'SHA256SUMS.txt'),
  manifest.join(String.fromCharCode(10)) + String.fromCharCode(10),
  'utf8'
)
const archivePath = join(outputDirectory, archiveName)
await tar.c({ cwd: contentDirectory, file: archivePath, gzip: true, portable: true }, ['.'])

let archivedFiles = 0
await tar.t({
  file: archivePath,
  onentry: (entry) => {
    if (entry.type === 'File') archivedFiles += 1
  }
})
if (archivedFiles !== files.length + 2) {
  throw new Error('archive has ' + archivedFiles + ' files, expected ' + (files.length + 2))
}

const contentBytes = walk(contentDirectory).reduce((total, path) => total + statSync(path).size, 0)
const release = {
  ...publicRelease,
  createdAt,
  archiveSha256: sha256(archivePath),
  archiveBytes: statSync(archivePath).size,
  contentBytes
}
writeFileSync(
  join(outputDirectory, 'release.json'),
  `${JSON.stringify(release, null, 2)}\n`,
  'utf8'
)
console.log(JSON.stringify(release, null, 2))
