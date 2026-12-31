import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { chromium } from 'playwright'
import { buildSomaData, WEBSITE_ROOT } from './lib/soma-data.mjs'

const baseUrl = (
  process.argv.find((value) => value.startsWith('--base-url='))?.slice(11) ??
  'http://127.0.0.1:4173'
).replace(/\/+$/u, '')
const waitUntil =
  process.argv.find((value) => value.startsWith('--wait-until='))?.slice(13) ?? 'domcontentloaded'
const skipScreenshots = process.argv.includes('--skip-screenshots')
const browserExecutable =
  process.argv.find((value) => value.startsWith('--browser-executable='))?.slice(21) ??
  process.env.SOMA_VISUAL_BROWSER_EXECUTABLE
const baseOrigin = new URL(baseUrl).origin
const isLocalPreview = ['127.0.0.1', 'localhost', '::1'].includes(new URL(baseUrl).hostname)
const evidenceDir = process.argv.find((value) => value.startsWith('--evidence-dir='))?.slice(15)
const screenshotRoot = evidenceDir
  ? resolve(evidenceDir)
  : resolve(WEBSITE_ROOT, '../.artifacts/website-verification')
const pages = readdirSync(WEBSITE_ROOT)
  .filter((file) => file.endsWith('.html'))
  .filter((file) => !file.startsWith('skill-'))
  .filter((file) => file !== 'connectors.html')
  .sort()
const skillDetailPages = readdirSync(join(WEBSITE_ROOT, 'skills'))
  .filter((file) => file.endsWith('.html'))
  .map((file) => `skills/${file}`)
  .sort()
const siteData = buildSomaData()
const cloudSkillCatalog = JSON.parse(
  readFileSync(join(WEBSITE_ROOT, '..', 'resources', 'cloud-skills', 'all-skills.json'), 'utf8')
)
const cloudSkillCount = cloudSkillCatalog.totals.cloudPackages
const localLibrarySkillCount = cloudSkillCatalog.totals.localLibrary
const installableSkillCount =
  localLibrarySkillCount - cloudSkillCatalog.totals.preinstalled + cloudSkillCount
const userSelectableSkillCount =
  cloudSkillCatalog.totals.canonical - siteData.skillCounts.runtimeInternal
const cloudSkillGroups = cloudSkillCatalog.totals.groups
const viewports = [
  { name: 'desktop', width: 1440, height: 980 },
  { name: 'tablet', width: 1024, height: 900 },
  { name: 'mobile', width: 390, height: 844 }
]

mkdirSync(screenshotRoot, { recursive: true })
const browser = await chromium.launch({
  headless: true,
  ...(browserExecutable ? { executablePath: browserExecutable } : {})
})
const createContext = async (options = {}) => {
  const context = await browser.newContext(options)
  context.setDefaultNavigationTimeout(90_000)
  context.setDefaultTimeout(45_000)
  return context
}
const failures = []
const pageChecks = []
const internalUrls = new Set()
const externalOrigins = new Set()
const titles = new Map()
const interactionResults = {}

const publicCopyProhibitedTerms = [
  'releaseEligible',
  '发布账本',
  '阻断项',
  '目录同源',
  '源码修订',
  '独立 Windows 重放',
  '数据合同',
  '执行路径',
  '哈希锁定',
  '发布通道',
  '发布资格',
  '候选版',
  '执行验收',
  '工作区',
  '连接器',
  'catalog',
  'provenance',
  'artifact',
  'case package'
]

const check = (condition, message) => {
  if (!condition) failures.push(message)
}

const waitForVisualReady = async (page) => {
  await page.evaluate(async () => {
    await document.fonts.ready
    const originalScrollY = window.scrollY
    const step = Math.max(Math.floor(window.innerHeight * 0.8), 400)
    for (let y = 0; y <= document.documentElement.scrollHeight; y += step) {
      window.scrollTo(0, y)
      await new Promise((resolve) => setTimeout(resolve, 16))
    }
    window.scrollTo(0, document.documentElement.scrollHeight)
    await new Promise((resolve) => requestAnimationFrame(resolve))
    await Promise.race([
      Promise.all(
        [...document.images].map(async (image) => {
          if (!image.complete) {
            await new Promise((resolve) => {
              image.addEventListener('load', resolve, { once: true })
              image.addEventListener('error', resolve, { once: true })
            })
          }
          await image.decode().catch(() => undefined)
        })
      ),
      new Promise((resolve) => setTimeout(resolve, 5_000))
    ])
    window.scrollTo(0, originalScrollY)
    for (const topbar of document.querySelectorAll('.topbar')) {
      topbar.style.position = 'relative'
      topbar.style.top = 'auto'
    }
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
  })
}

try {
  console.log(
    `[website:verify] start base=${baseUrl} pages=${pages.length} viewports=${viewports.length}`
  )
  for (const viewport of viewports) {
    const context = await createContext({ viewport })
    for (const pageName of pages) {
      const page = await context.newPage()
      page.setDefaultTimeout(30_000)
      page.setDefaultNavigationTimeout(60_000)
      const consoleErrors = []
      const pageErrors = []
      page.on('console', (message) => {
        if (message.type() === 'error') consoleErrors.push(message.text())
      })
      page.on('pageerror', (error) => pageErrors.push(error.message))
      page.on('request', (request) => {
        const url = new URL(request.url())
        if (['http:', 'https:'].includes(url.protocol) && url.origin !== baseOrigin) {
          externalOrigins.add(url.origin)
        }
      })

      try {
        console.log(`[website:verify] ${viewport.name} ${pageName} begin`)
        const response = await page.goto(`${baseUrl}/${pageName}`, {
          waitUntil
        })
        check(
          response?.status() === 200,
          `${viewport.name} ${pageName}: HTTP ${response?.status()}`
        )

        const result = await page.evaluate(() => {
          const ids = [...document.querySelectorAll('[id]')].map((node) => node.id)
          const duplicateIds = [...new Set(ids.filter((id, index) => ids.indexOf(id) !== index))]
          const unnamedLinks = [...document.querySelectorAll('a[href]')].filter((link) => {
            const text = link.textContent?.trim()
            return !text && !link.getAttribute('aria-label') && !link.querySelector('img[alt]')
          }).length
          const unnamedButtons = [...document.querySelectorAll('button')].filter((button) => {
            const text = button.textContent?.trim()
            return !text && !button.getAttribute('aria-label') && !button.getAttribute('title')
          }).length
          const localTargets = [
            ...document.querySelectorAll(
              'a[href], link[rel="stylesheet"][href], link[rel="icon"][href], script[src], img[src], source[src]'
            )
          ]
            .map(
              (node) =>
                new URL(node.getAttribute('href') ?? node.getAttribute('src'), location.href)
            )
            .filter(
              (url) => ['http:', 'https:'].includes(url.protocol) && url.origin === location.origin
            )
            .map((url) => {
              url.hash = ''
              return url.href
            })

          const userFacingMain = document.querySelector('main')?.cloneNode(true)
          userFacingMain?.querySelectorAll('details').forEach((details) => details.remove())
          const userFacingText = userFacingMain?.textContent?.replace(/\s+/gu, ' ').trim() ?? ''

          return {
            lang: document.documentElement.lang,
            title: document.title.trim(),
            description: document.querySelector('meta[name="description"]')?.content?.trim() ?? '',
            h1Count: document.querySelectorAll('h1').length,
            jsonLdCount: document.querySelectorAll('script[type="application/ld+json"]').length,
            jsonLdValid: [...document.querySelectorAll('script[type="application/ld+json"]')].every(
              (script) => {
                try {
                  JSON.parse(script.textContent ?? '')
                  return true
                } catch {
                  return false
                }
              }
            ),
            duplicateIds,
            missingAlt: document.querySelectorAll('img:not([alt])').length,
            inlineScripts: document.querySelectorAll(
              'script:not([src]):not([type="application/ld+json"])'
            ).length,
            inlineStyles: document.querySelectorAll('[style]').length,
            unnamedLinks,
            unnamedButtons,
            overflow: {
              scrollWidth: document.documentElement.scrollWidth,
              clientWidth: document.documentElement.clientWidth
            },
            localTargets,
            userFacingText
          }
        })

        check(result.lang === 'zh-CN', `${viewport.name} ${pageName}: lang is ${result.lang}`)
        check(Boolean(result.title), `${viewport.name} ${pageName}: title is empty`)
        if (pageName === 'index.html') {
          check(
            !/\b\d+\.\d+\.\d+\b/u.test(result.title),
            `${viewport.name} ${pageName}: title must not contain a release version`
          )
        }
        check(Boolean(result.description), `${viewport.name} ${pageName}: description is empty`)
        check(result.h1Count === 1, `${viewport.name} ${pageName}: h1 count is ${result.h1Count}`)
        if (!['404.html', 'invite.html'].includes(pageName)) {
          check(
            result.jsonLdCount === 1,
            `${viewport.name} ${pageName}: expected one JSON-LD block, found ${result.jsonLdCount}`
          )
          check(result.jsonLdValid, `${viewport.name} ${pageName}: JSON-LD is not valid JSON`)
        }
        check(
          result.duplicateIds.length === 0,
          `${viewport.name} ${pageName}: duplicate IDs ${result.duplicateIds.join(', ')}`
        )
        check(
          result.missingAlt === 0,
          `${viewport.name} ${pageName}: ${result.missingAlt} images lack alt`
        )
        check(
          result.inlineScripts === 0,
          `${viewport.name} ${pageName}: ${result.inlineScripts} inline scripts violate CSP`
        )
        check(
          result.inlineStyles === 0,
          `${viewport.name} ${pageName}: ${result.inlineStyles} inline styles violate CSP`
        )
        check(
          result.unnamedLinks === 0,
          `${viewport.name} ${pageName}: ${result.unnamedLinks} links lack a name`
        )
        check(
          result.unnamedButtons === 0,
          `${viewport.name} ${pageName}: ${result.unnamedButtons} buttons lack a name`
        )
        check(
          result.overflow.scrollWidth <= result.overflow.clientWidth + 1,
          `${viewport.name} ${pageName}: horizontal overflow ${result.overflow.scrollWidth}/${result.overflow.clientWidth}`
        )
        const leakedTerms = publicCopyProhibitedTerms.filter((term) =>
          result.userFacingText.includes(term)
        )
        check(
          leakedTerms.length === 0,
          `${viewport.name} ${pageName}: engineering copy leaked outside technical details: ${leakedTerms.join(', ')}`
        )
        check(
          consoleErrors.length === 0,
          `${viewport.name} ${pageName}: console ${consoleErrors.join(' | ')}`
        )
        check(
          pageErrors.length === 0,
          `${viewport.name} ${pageName}: pageerror ${pageErrors.join(' | ')}`
        )

        if (viewport.name === 'desktop') {
          if (titles.has(result.title)) {
            failures.push(`${pageName}: duplicate title also used by ${titles.get(result.title)}`)
          }
          titles.set(result.title, pageName)
          for (const url of result.localTargets) internalUrls.add(url)

          if (pageName === 'skills.html') {
            await page.waitForSelector('.sa-card')
            const count = await page.locator('.sa-card').count()
            check(count === 36, `skills.html: rendered ${count} skill cards, expected 36`)
            check(
              (await page.locator('[data-skill-search], [data-skill-filter]').count()) > 0,
              'skills.html: catalogue search and filters are missing'
            )
            const catalogMeta = await page
              .locator('meta[name="soma:catalog"]')
              .getAttribute('content')
            for (const expected of [
              `canonical=${cloudSkillCatalog.totals.canonical}`,
              `userSelectable=${userSelectableSkillCount}`,
              `preinstalled=${siteData.skillCounts.preinstalled}`,
              `local=${localLibrarySkillCount}`,
              `cloud=${cloudSkillCount}`,
              `installable=${installableSkillCount}`,
              `groups=${cloudSkillGroups}`
            ]) {
              check(
                Boolean(catalogMeta?.split(';').includes(expected)),
                `skills.html: soma:catalog metadata is missing ${expected}`
              )
            }
            const firstSkillHref = await page.locator('.sa-card-main').first().getAttribute('href')
            check(
              Boolean(firstSkillHref?.endsWith('.html')),
              'skills.html: skill cards must provide a detail-page action'
            )
          }
          if (pageName === 'databases.html') {
            await page.waitForSelector('.db-card')
            const sourceCount = await page.locator('.db-card').count()
            check(
              sourceCount === 24,
              `databases.html: rendered ${sourceCount} source rows, expected the first page of 24`
            )
            check(
              (await page.locator('[data-database-search], [data-database-domain]').count()) > 0,
              'databases.html: source search and filters are missing'
            )
            check(
              (await page.locator('.connector-card, .database-preview-card').count()) === 0,
              'databases.html: legacy connector or preview cards are still rendered'
            )
          }

          if (['index.html', 'skills.html', 'databases.html'].includes(pageName)) {
            check(
              (await page.locator('.hv2-workbench, .hv2-data-board').count()) === 0,
              `${pageName}: simulated product UI is still rendered`
            )
            const productShots = page.locator('img[src*="assets/screenshots/"]')
            if (pageName === 'index.html') {
              check(
                (await page.locator('.sp-home-demo[data-home-demo]').count()) === 1,
                `${pageName}: missing the original interactive hero product preview`
              )
              check(
                (await page.locator('.ha-hero-product .sp-home-demo').count()) === 1 &&
                  (await page.locator('.ha-workbench-shot').count()) === 3,
                `${pageName}: expected the hero preview and three workbench screenshots`
              )
              check(
                (await page.locator('.sp-cloud').count()) === 0,
                `${pageName}: capability cloud replaced a product screenshot`
              )
            } else {
              const visualProof =
                pageName === 'skills.html'
                  ? (await page.locator('.sa-hero, .sa-grid').count()) === 2
                  : pageName === 'databases.html'
                    ? (await page.locator('.db-hero, .db-grid').count()) === 2
                    : (await productShots.count()) >= 1
              check(visualProof, `${pageName}: missing the required visual proof`)
              check(
                (await page.locator('.sp-cloud').count()) === 0,
                `${pageName}: removed capability cloud is still rendered`
              )
              check(
                (await page.locator('.sp-flow-band').count()) === 0,
                `${pageName}: removed how-to band is still rendered`
              )
            }
            const alts = await productShots.evaluateAll((nodes) =>
              nodes.map((node) => node.getAttribute('alt') ?? '')
            )
            check(
              alts.every((alt) => alt.trim().length > 0),
              `${pageName}: a product screenshot has no alt text`
            )
            if (pageName === 'index.html') {
              const workbenchAlts = await page
                .locator('.ha-workbench-shot img')
                .evaluateAll((nodes) =>
                  nodes.map((node) => (node.getAttribute('alt') ?? '').trim())
                )
              check(
                workbenchAlts.length === 3 && workbenchAlts.every(Boolean),
                'index.html: all three workbench screenshots require descriptive alt text'
              )
            }
          }
        }
        pageChecks.push({
          viewport: viewport.name,
          page: pageName,
          status: response?.status() ?? null
        })
        console.log(`[website:verify] ${viewport.name} ${pageName} ok`)
      } catch (error) {
        failures.push(
          `${viewport.name} ${pageName}: ${error instanceof Error ? error.message : String(error)}`
        )
        console.log(
          `[website:verify] ${viewport.name} ${pageName} failed: ${
            error instanceof Error ? error.message : String(error)
          }`
        )
      } finally {
        await page.close()
      }
    }
    await context.close()
  }

  try {
    const legacySkillPath = join(WEBSITE_ROOT, 'skills', 'literature-review.html')
    check(
      existsSync(legacySkillPath) &&
        readFileSync(legacySkillPath, 'utf8').includes('si-package') &&
        !readFileSync(legacySkillPath, 'utf8').includes('<!-- soma-legacy-redirect -->'),
      'legacy skill URL must resolve to a complete detail page'
    )
    check(
      readFileSync(legacySkillPath, 'utf8').includes('data-skill-download'),
      'legacy skill URL must expose a downloadable package'
    )
    const requestContext = await createContext()
    console.log(`[website:verify] internal resources begin count=${internalUrls.size}`)
    for (const url of [...internalUrls].sort()) {
      // Installers live outside the public website bundle and are served by the release feed.
      // Local preview intentionally excludes them; a production base URL still checks them.
      if (
        isLocalPreview &&
        (new URL(url).pathname.startsWith('/downloads/') ||
          new URL(url).pathname.startsWith('/app/stable/releases/'))
      )
        continue
      const response = await requestContext.request.head(url, { timeout: 30_000 })
      check(response.status() === 200, `internal resource ${url}: HTTP ${response.status()}`)
    }
    await requestContext.close()
    console.log('[website:verify] internal resources ok')

    const sitemap = readFileSync(join(WEBSITE_ROOT, 'sitemap.xml'), 'utf8')
    const sitemapPaths = [...sitemap.matchAll(/<loc>(.*?)<\/loc>/gu)].map(
      (match) => new URL(match[1]).pathname
    )
    const sitemapLastmods = [...sitemap.matchAll(/<lastmod>(.*?)<\/lastmod>/gu)].map(
      (match) => match[1]
    )
    const allSitemapPages = [...pages, ...skillDetailPages].sort()
    const noindexPages = allSitemapPages.filter((page) =>
      readFileSync(join(WEBSITE_ROOT, page), 'utf8').includes(
        '<meta name="robots" content="noindex, nofollow" />'
      )
    )
    const expectedSitemapPaths = allSitemapPages
      .filter((page) => page !== '404.html' && !noindexPages.includes(page))
      .map((page) => (page === 'index.html' ? '/' : `/${page}`))
    check(
      expectedSitemapPaths.every((path) => sitemapPaths.includes(path)),
      'sitemap.xml: one or more public pages are missing'
    )
    check(
      sitemapPaths.every((path) => expectedSitemapPaths.includes(path)),
      'sitemap.xml: one or more listed pages do not exist'
    )
    check(
      noindexPages.every((page) => !sitemapPaths.includes(`/${page}`)),
      'sitemap.xml: noindex pages must not be listed'
    )
    check(
      sitemapLastmods.length === sitemapPaths.length,
      'sitemap.xml: every URL must have a lastmod value'
    )
    check(
      sitemapLastmods.every((value) => !Number.isNaN(Date.parse(value))),
      'sitemap.xml: one or more lastmod values are not valid dates'
    )

    const llmsPath = join(WEBSITE_ROOT, 'llms.txt')
    check(existsSync(llmsPath), 'llms.txt: file is missing')
    if (existsSync(llmsPath)) {
      const llms = readFileSync(llmsPath, 'utf8')
      check(llms.startsWith('# Soma'), 'llms.txt: missing # Soma heading')
      check(llms.includes('Canonical: https://soma.restin.top/'), 'llms.txt: missing canonical URL')
      check(llms.includes('## 核心能力'), 'llms.txt: missing capabilities section')
    }

    const indexNowKeyFiles = readdirSync(WEBSITE_ROOT).filter((file) =>
      /^[0-9a-f]{32}\.txt$/u.test(file)
    )
    check(indexNowKeyFiles.length === 1, 'IndexNow key: expected exactly one 32-hex .txt file')
    for (const file of indexNowKeyFiles) {
      const expectedKey = file.slice(0, -4)
      const actualKey = readFileSync(join(WEBSITE_ROOT, file), 'utf8').trim()
      check(actualKey === expectedKey, `IndexNow key: ${file} content does not match its filename`)
    }

    const interactionContext = await createContext({
      viewport: viewports[0],
      acceptDownloads: true
    })
    console.log('[website:verify] interactions begin')
    const skills = await interactionContext.newPage()
    await skills.goto(`${baseUrl}/skills.html`, { waitUntil })
    await skills.waitForSelector('.sa-card')
    const skillPreviewCount = await skills.locator('.sa-card').count()
    check(
      skillPreviewCount === 36,
      `skills.html: rendered ${skillPreviewCount} skill cards, expected 36`
    )
    check(
      (await skills.locator('[data-skill-search], [data-skill-filter]').count()) > 0,
      'skills.html: catalogue search and filters are missing'
    )
    const skillDetailHrefs = await skills
      .locator('.sa-card-main')
      .evaluateAll((nodes) => nodes.map((node) => node.getAttribute('href')))
    check(
      skillDetailHrefs.every((href) => href?.startsWith('skills/') && href.endsWith('.html')),
      'skills.html: skill cards must link to skill detail pages'
    )
    const skillDownloadHrefs = await skills
      .locator('.sa-card-download')
      .evaluateAll((nodes) => nodes.map((node) => node.getAttribute('href')))
    check(
      skillDownloadHrefs.every(
        (href) => href?.startsWith('assets/skill-downloads/') && href.endsWith('.tar.gz')
      ),
      'skills.html: skill cards must expose downloadable packages'
    )
    const [skillDownload] = await Promise.all([
      skills.waitForEvent('download'),
      skills.locator('.sa-card-download').first().click()
    ])
    check(
      /\.tar\.gz$/u.test(skillDownload.suggestedFilename()),
      `skills.html: downloaded ${skillDownload.suggestedFilename()} instead of a tar.gz package`
    )
    await skills.locator('.sa-card-main').first().click()
    await skills.waitForURL((url) => url.pathname.startsWith('/skills/'), { timeout: 15_000 })
    check(
      (await skills.locator('.si-package, [data-skill-download]').count()) === 2,
      'skill detail: package browser or download action is missing'
    )
    await skills.goBack({ waitUntil })
    await skills.waitForSelector('.sa-card')
    await skills.locator('[data-skill-filter="证据与传播"]').click()
    const filteredCount = await skills.locator('.sa-card').count()
    check(
      filteredCount === 36,
      `skills.html: rendered ${filteredCount} filtered skill cards, expected first page of 36`
    )
    await skills.locator('[data-skill-filter="all"]').click()
    await skills.locator('[data-skill-search]').fill('scanpy')
    const searchedCount = await skills.locator('.sa-card').count()
    check(
      searchedCount === 1,
      `skills.html: search rendered ${searchedCount} skill cards, expected 1`
    )
    interactionResults.skillPreviews = skillPreviewCount
    interactionResults.skillFiltered = filteredCount
    interactionResults.skillSearched = searchedCount
    interactionResults.skillDownload = skillDownload.suggestedFilename()

    const databasesPage = await interactionContext.newPage()
    await databasesPage.goto(`${baseUrl}/databases.html`, { waitUntil })
    await databasesPage.waitForSelector('.db-card')
    const sourceRowCount = await databasesPage.locator('.db-card').count()
    check(
      sourceRowCount === 24,
      `databases.html: rendered ${sourceRowCount} source rows, expected 24`
    )
    check(
      (await databasesPage.locator('[data-database-search], [data-database-domain]').count()) > 0,
      'databases.html: source directory controls are missing'
    )
    check(
      (await databasesPage.locator('.db-card').filter({ hasText: 'NHANES' }).count()) === 1,
      'databases.html: representative source NHANES is missing'
    )
    await databasesPage.locator('[data-database-search]').fill('NHANES')
    await databasesPage.waitForFunction(() => document.querySelectorAll('.db-card').length === 1)
    const databaseSearchCount = await databasesPage.locator('.db-card').count()
    check(
      databaseSearchCount === 1,
      `databases.html: search rendered ${databaseSearchCount} rows, expected 1`
    )
    await databasesPage.locator('[data-database-search]').fill('')
    await databasesPage.waitForFunction(() => document.querySelectorAll('.db-card').length === 24)
    await databasesPage.locator('[data-database-load-more]').click()
    await databasesPage.waitForFunction(() => document.querySelectorAll('.db-card').length === 48)
    const databaseLoadedCount = await databasesPage.locator('.db-card').count()
    check(
      databaseLoadedCount === 48,
      `databases.html: load more rendered ${databaseLoadedCount} rows, expected 48`
    )
    interactionResults.databaseRows = sourceRowCount
    interactionResults.databaseSearch = databaseSearchCount
    interactionResults.databaseLoaded = databaseLoadedCount

    const legacyWindowsContext = await createContext({
      viewport: viewports[0],
      userAgent:
        'Mozilla/5.0 (Windows NT 6.1; Win64; x64) AppleWebKit/537.36 Chrome/142.0.0.0 Safari/537.36'
    })
    await legacyWindowsContext.addInitScript(() => {
      Object.defineProperty(navigator, 'userAgentData', {
        configurable: true,
        value: undefined
      })
    })
    const legacyWindowsPage = await legacyWindowsContext.newPage()
    await legacyWindowsPage.goto(`${baseUrl}/index.html`, { waitUntil })
    await legacyWindowsPage.locator('[data-soma-installer-link="win-x64"]').first().click()
    const compatibilityDialog = legacyWindowsPage.locator('[data-soma-compatibility-dialog]')
    await compatibilityDialog.waitFor({ state: 'visible' })
    check(
      new URL(legacyWindowsPage.url()).pathname === '/index.html',
      'legacy Windows download navigated away before showing compatibility guidance'
    )
    check(
      (await compatibilityDialog.locator('[data-soma-compatibility-detail]').innerText()).includes(
        'Windows 7'
      ),
      'legacy Windows compatibility dialog did not identify Windows 7'
    )
    await compatibilityDialog.locator('[data-soma-compatibility-close]').click()
    check(
      !(await compatibilityDialog.evaluate((dialog) => dialog.open)),
      'legacy Windows compatibility dialog did not close'
    )
    await legacyWindowsContext.close()
    interactionResults.legacyWindowsGuard = true

    await interactionContext.close()
    console.log('[website:verify] interactions ok')

    const mobileContext = await createContext({ viewport: viewports[2] })
    const mobile = await mobileContext.newPage()
    await mobile.goto(`${baseUrl}/index.html`, { waitUntil })
    await mobile.locator('[data-menu-toggle]').click()
    check(
      await mobile.locator('[data-menu-panel]').evaluate((node) => node.classList.contains('open')),
      'mobile menu did not open'
    )
    check(
      (await mobile.locator('[data-menu-toggle]').getAttribute('aria-expanded')) === 'true',
      'mobile menu aria-expanded did not update'
    )
    await mobile.keyboard.press('Escape')
    check(
      !(await mobile
        .locator('[data-menu-panel]')
        .evaluate((node) => node.classList.contains('open'))),
      'mobile menu did not close on Escape'
    )
    await mobileContext.close()

    const redirectContext = await createContext({ viewport: viewports[0] })
    const redirectPage = await redirectContext.newPage()
    await redirectPage.goto(`${baseUrl}/connectors.html`, { waitUntil })
    await redirectPage
      .waitForURL((url) => url.pathname === '/databases.html', { timeout: 15_000 })
      .catch(() => undefined)
    check(
      new URL(redirectPage.url()).pathname === '/databases.html',
      `connectors.html: expected a redirect to databases.html, received ${redirectPage.url()}`
    )
    await redirectPage.waitForSelector('.db-card', { timeout: 15_000 }).catch(() => undefined)
    check(
      (await redirectPage.locator('.db-card').count()) === 24,
      'connectors.html: redirect target did not render the focused data page'
    )
    await redirectContext.close()

    if (!skipScreenshots) {
      const screenshotContext = await createContext({ viewport: viewports[0] })
      const screenshotPages = [
        ['index.html', 'home-desktop.png'],
        ['skills.html', 'skills-desktop.png'],
        ['skills/scanpy.html', 'skill-scanpy-desktop.png'],
        ['databases.html', 'databases-desktop.png'],
        ['tutorials.html', 'tutorials-desktop.png'],
        ['tutorial-first-research.html', 'tutorial-first-research-desktop.png'],
        ['tutorial-public-data.html', 'tutorial-public-data-desktop.png'],
        ['tutorial-bioinformatics.html', 'tutorial-bioinformatics-desktop.png'],
        ['tutorial-evidence-writing.html', 'tutorial-evidence-writing-desktop.png'],
        ['tutorial-account-points.html', 'tutorial-account-points-desktop.png'],
        ['tutorial-troubleshooting.html', 'tutorial-troubleshooting-desktop.png'],
        ['docs.html', 'docs-desktop.png'],
        ['docs-agents.html', 'docs-agents-desktop.png'],
        ['docs-models.html', 'docs-models-desktop.png'],
        ['docs-billing.html', 'docs-billing-desktop.png'],
        ['integrity.html', 'integrity-desktop.png']
      ]
      for (const [pageName, screenshotName] of screenshotPages) {
        console.log(`[website:verify] screenshot start ${screenshotName}`)
        const page = await screenshotContext.newPage()
        page.setDefaultNavigationTimeout(60_000)
        await page.goto(`${baseUrl}/${pageName}`, { waitUntil })
        if (pageName === 'skills.html') await page.waitForSelector('.sa-card')
        if (pageName.startsWith('skills/')) await page.waitForSelector('.si-package')
        if (pageName === 'databases.html') await page.waitForSelector('.db-card')
        await waitForVisualReady(page)
        await page.screenshot({ path: join(screenshotRoot, screenshotName), fullPage: true })
        await page.close()
        console.log(`[website:verify] screenshot ok ${screenshotName}`)
      }
      await screenshotContext.close()

      const tabletScreenshotContext = await createContext({ viewport: viewports[1] })
      for (const [pageName, screenshotName] of [['databases.html', 'databases-tablet.png']]) {
        console.log(`[website:verify] screenshot start ${screenshotName}`)
        const page = await tabletScreenshotContext.newPage()
        page.setDefaultNavigationTimeout(60_000)
        await page.goto(`${baseUrl}/${pageName}`, { waitUntil })
        await page.waitForSelector('.db-card')
        await waitForVisualReady(page)
        await page.screenshot({ path: join(screenshotRoot, screenshotName), fullPage: true })
        await page.close()
        console.log(`[website:verify] screenshot ok ${screenshotName}`)
      }
      await tabletScreenshotContext.close()

      const mobileScreenshotContext = await createContext({ viewport: viewports[2] })
      for (const [pageName, screenshotName] of [
        ['index.html', 'home-mobile.png'],
        ['skills.html', 'skills-mobile.png'],
        ['skills/scanpy.html', 'skill-scanpy-mobile.png'],
        ['databases.html', 'databases-mobile.png']
      ]) {
        console.log(`[website:verify] screenshot start ${screenshotName}`)
        const page = await mobileScreenshotContext.newPage()
        page.setDefaultNavigationTimeout(60_000)
        await page.goto(`${baseUrl}/${pageName}`, { waitUntil })
        if (pageName === 'skills.html') await page.waitForSelector('.sa-card')
        if (pageName.startsWith('skills/')) await page.waitForSelector('.si-package')
        if (pageName === 'databases.html') await page.waitForSelector('.db-card')
        await waitForVisualReady(page)
        await page.screenshot({ path: join(screenshotRoot, screenshotName), fullPage: true })
        await page.close()
        console.log(`[website:verify] screenshot ok ${screenshotName}`)
      }
      await mobileScreenshotContext.close()
    }
  } catch (error) {
    failures.push(`verification harness: ${error instanceof Error ? error.message : String(error)}`)
    console.error(
      `[website:verify] harness failed: ${error instanceof Error ? error.message : String(error)}`
    )
  }

  check(externalOrigins.size === 0, `external network requests: ${[...externalOrigins].join(', ')}`)
  writeFileSync(
    join(screenshotRoot, 'verification.json'),
    `${JSON.stringify(
      {
        schemaVersion: 1,
        checkedAt: new Date().toISOString(),
        baseUrl,
        pages: pages.length,
        viewports: viewports.map((viewport) => viewport.name),
        pageChecks,
        internalResourcesChecked: internalUrls.size,
        externalOrigins: [...externalOrigins],
        interactions: interactionResults,
        failures
      },
      null,
      2
    )}\n`,
    'utf8'
  )
} finally {
  await browser.close()
}

console.log(
  `[website:verify] pages=${pages.length} viewports=${viewports.length} interactions=${Object.keys(interactionResults).length} failures=${failures.length}`
)
if (failures.length) {
  console.error(failures.join('\n'))
  process.exitCode = 1
} else {
  console.log(
    `[website:verify] internalResources=${internalUrls.size} screenshots=${screenshotRoot}`
  )
}
