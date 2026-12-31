import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  unlinkSync,
  writeFileSync
} from 'node:fs'
import { dirname, join } from 'node:path'
import createDOMPurify from 'dompurify'
import { JSDOM } from 'jsdom'
import { marked } from 'marked'
import sharp from 'sharp'
import { buildSomaData, REPO_ROOT, WEBSITE_ROOT } from './lib/soma-data.mjs'
import { securityTxtPublication } from './lib/security-txt.mjs'
import { researchCaseBySlug, researchCaseImageSize, researchCases } from './lib/research-cases.mjs'
import { prepareSkillDistribution } from './lib/skill-distribution.mjs'

const SITE_URL = (process.env.SOMA_SITE_URL?.trim() || 'https://soma.restin.top').replace(
  /\/+$/u,
  ''
)
const CONTACT_EMAIL = process.env.SOMA_CONTACT_EMAIL?.trim() || '1036395054@qq.com'
const INDEXNOW_KEY =
  process.env.SOMA_INDEXNOW_KEY?.trim() || '9889f4e1481d8b4ede9b135f2e066e03'
const ORGANIZATION_ID = `${SITE_URL}/#organization`
const WEBSITE_ID = `${SITE_URL}/#website`
const SOFTWARE_ID = `${SITE_URL}/#software`
// Bump when the stylesheet, scripts or visual assets change so a deployment does not leave
// returning visitors on a cached copy of the previous asset set.
const ASSET_VERSION = '20261212al'
const HOME_ASSET_VERSION = '20261213e'
const SKILL_DETAIL_ASSET_VERSION = '20261213b'
const HERO_ASSET_VERSION = '20261119j'
const DEFAULT_SHARE_IMAGE = `${SITE_URL}/assets/screenshots/new-research-1440.webp?v=${HERO_ASSET_VERSION}`
const DEFAULT_SHARE_IMAGE_ALT = 'Soma 本地科研工作台界面'
const imageDimensions = (name) => {
  const size = researchCaseImageSize[name]
  return size ? ` width="${size[0]}" height="${size[1]}"` : ''
}
const caseThumbnail = (name) => `assets/research-cases/thumbs/${name}`
// Product decision: the case store is hidden for GA. Code and snapshots stay in the repo; a
// later release can opt in explicitly after replay/snapshot/licence/visual review.
const caseStorePublic = process.env.SOMA_CASE_STORE_PUBLIC === 'true'
const data = buildSomaData()
const publicReleaseSnapshot = JSON.parse(
  readFileSync(join(WEBSITE_ROOT, 'data', 'public-release.json'), 'utf8')
)
const SITE_LAST_MODIFIED =
  typeof publicReleaseSnapshot.releaseDate === 'string' ? publicReleaseSnapshot.releaseDate : null
const cloudSkillCatalog = JSON.parse(
  readFileSync(join(REPO_ROOT, 'resources', 'cloud-skills', 'all-skills.json'), 'utf8')
)
const webSkillCatalog = cloudSkillCatalog.skills.map((skill) => {
  const isWorkspaceConfiguration = skill.id === 'customize'
  let description = String(skill.description ?? '')
    .replaceAll('候选版本', '版本')
    .replaceAll('候选版', '版本')
    .replaceAll('catalog', '目录')
    .replaceAll('provenance', '来源记录')
  if (isWorkspaceConfiguration) {
    description = description.replaceAll('当前研究工作区', '当前研究项目')
  }
  if (skill.id === 'self-awareness') {
    description = description.replaceAll('当前工作区', '当前项目')
  }
  const englishDescription = String(skill.englishDescription ?? '').trim()
  return {
    id: skill.id,
    catalogNumber: skill.catalogNumber,
    name: skill.name,
    description: isWorkspaceConfiguration
      ? description.replaceAll('科研专家', '研究工作流').replaceAll('专家', '工作流')
      : description,
    englishDescription: isWorkspaceConfiguration
      ? englishDescription.replaceAll('Specialist', 'workflow')
      : englishDescription,
    examples: Array.isArray(skill.examples) ? skill.examples.map(String) : [],
    category: skill.category,
    group: skill.group,
    groupId: skill.groupId,
    source: skill.source,
    packagePath: skill.packagePath,
    rightsBasis: skill.rightsBasis,
    upstreamLicense: skill.upstreamLicense,
    riskLevel: skill.riskLevel,
    evidenceLevel: skill.evidenceLevel,
    availability: skill.availability,
    preinstalled: skill.preinstalled === true,
    sourceHash: skill.sourceHash,
    detailFile: `skills/${skill.id}.html`
  }
})
const markdownWindow = new JSDOM('').window
const purifyMarkdown = createDOMPurify(markdownWindow)
let skillDistributionById = new Map()
const HOME_DEMO_HTML = readFileSync(
  join(WEBSITE_ROOT, 'scripts', 'templates', 'home-demo.html'),
  'utf8'
)
const releaseDownloads = data.release.downloads ?? {}
const windowsDownload = releaseDownloads['win-x64'] ?? null
const macArmDownload = releaseDownloads['mac-arm64'] ?? null
const macX64Download = releaseDownloads['mac-x64'] ?? null
const releaseHasMac = Boolean(macArmDownload && macX64Download)
const installerUrl =
  windowsDownload?.url ??
  data.release.source?.installerUrl ??
  (data.release.installer ? `downloads/${data.release.installer.file}` : 'docs-install.html')
const directWindowsHref = installerUrl.startsWith('http')
  ? `${installerUrl}${installerUrl.includes('?') ? '&' : '?'}src=website`
  : installerUrl
const installerHref = releaseHasMac ? 'docs-install.html' : directWindowsHref
const downloadCtaLabel = releaseHasMac ? '选择下载平台' : '下载 Windows 版'
const WINDOWS_INSTALLER_DATA_ATTRIBUTE = ' data-soma-installer-link="win-x64"'
const windowsInstallerAttributes =
  !releaseHasMac && installerHref !== 'docs-install.html' ? WINDOWS_INSTALLER_DATA_ATTRIBUTE : ''
const platformSummary = releaseHasMac
  ? 'Windows 10 19041+ / 11 x64，Win11 ARM64 模拟运行，与 macOS 12+'
  : 'Windows 10 19041+ / 11 x64，Win11 ARM64 模拟运行'
const releaseDownloadList = Object.values(releaseDownloads)
const marketplaceCounts = {
  totalSkills: cloudSkillCatalog.totals.canonical,
  cloudSkills: cloudSkillCatalog.totals.cloudPackages,
  localLibrarySkills: cloudSkillCatalog.totals.localLibrary,
  installableSkills:
    cloudSkillCatalog.totals.localLibrary -
    cloudSkillCatalog.totals.preinstalled +
    cloudSkillCatalog.totals.cloudPackages,
  userSelectableSkills: cloudSkillCatalog.totals.canonical - data.skillCounts.runtimeInternal,
  skillGroups: cloudSkillCatalog.totals.groups,
  displaySkillGroups: cloudSkillCatalog.totals.groups + 1
}
// The public site deliberately shows a small, representative slice of the market. The full
// catalogue lives in the desktop app, so these lists are the only entries with public detail
// pages or preview cards.
const curatedDatabaseNames = [
  'GEO',
  'GDC/TCGA',
  'NHANES',
  'MIMIC-IV',
  'UK Biobank',
  'CELLxGENE Discover'
]
const curatedDatabaseSources = curatedDatabaseNames
  .map((name) => data.databaseSources.find((source) => source.name === name))
  .filter(Boolean)

const esc = (value = '') =>
  String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')

const attr = esc
const number = (value) => new Intl.NumberFormat('zh-CN').format(value)
const bytes = (value) => {
  if (!value) return '0 B'
  if (value >= 1024 * 1024) return `${(value / 1024 / 1024).toFixed(1)} MB`
  if (value >= 1024) return `${(value / 1024).toFixed(1)} KB`
  return `${value} B`
}
const formatDate = (value) => {
  if (!value) return '未记录'
  const date = new Date(value)
  if (Number.isNaN(date.valueOf())) return value
  return new Intl.DateTimeFormat('zh-CN', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit'
  }).format(date)
}
const difficultyLabel = (value) =>
  ({ introductory: '入门', intermediate: '进阶', advanced: '深入' })[value] ?? value ?? '未标注'
const databaseAccessLabel = (value) =>
  ({
    direct: '公开直取',
    login: '需要账号',
    application: '申请后使用',
    paid: '订阅或付费',
    directory: '官方入口'
  })[value] ?? '查看来源'
const skillSourceLabel = (value) =>
  ({ 'soma-local': 'Soma 技能库', 'soma-import': 'Soma 云市场' })[value] ?? 'Soma 技能库'
const renderSkillMarkdown = (markdown) => {
  const source = String(markdown ?? '')
    .replace(/^---\s*\n[\s\S]*?\n---\s*\n?/u, '')
    .trim()
  if (!source) return '<p>这项技能暂时没有额外说明。</p>'
  const rendered = marked.parse(source, {
    async: false,
    gfm: true,
    breaks: false
  })
  const sanitized = purifyMarkdown.sanitize(String(rendered), {
    FORBID_TAGS: ['script', 'style', 'iframe', 'object', 'embed', 'form'],
    FORBID_ATTR: ['onerror', 'onload', 'onclick']
  })
  return sanitized
    .replaceAll('<h1>', '<h2>')
    .replaceAll('</h1>', '</h2>')
    .replaceAll('<table>', '<table tabindex="0">')
    .replaceAll('<pre>', '<pre tabindex="0">')
}
const navItems = [
  ['index.html', '产品'],
  ['research-cases.html', '案例'],
  ['skills.html', '技能库'],
  ['databases.html', '科研数据'],
  ['docs.html', '指南']
]

const docsItems = [
  ['docs.html', '指南总览'],
  ['docs-install.html', '安装与首次启动'],
  ['docs-research.html', '新建第一个研究'],
  ['docs-resources.html', '技能与数据'],
  ['docs-agents.html', '科研引擎与科研环境'],
  ['docs-models.html', '模型与点数'],
  ['docs-billing.html', '点数与计费'],
  ['docs-results.html', '看懂结果'],
  ['docs-troubleshooting.html', '遇到问题']
]

function tutorialIndexArt(tracks) {
  return `<div class="index-board tutorial-board" aria-hidden="true">
  <div class="index-board-head"><span>学习路径</span><b>${String(tracks.length).padStart(2, '0')}</b></div>
  <div class="index-board-rows">${tracks
    .map(
      (track) =>
        `<div class="index-row"><em>${track.number}</em><span>${esc(track.title)}</span><b>${esc(track.duration)}</b></div>`
    )
    .join('')}</div>
  <div class="index-board-foot"><span>问题、数据与结果</span><strong>按任务阅读</strong></div>
</div>`
}

function evidenceMap(caption) {
  return `<figure class="evidence-map">
  <div class="evidence-map-head"><span>结果与证据</span><span>同一项目内对齐</span></div>
  <div class="evidence-map-grid">
    <div class="evidence-column"><span>01 / 结果</span><b>report.md</b><b>key-results.json</b><b>figures/</b></div>
    <div class="evidence-map-arrow" aria-hidden="true">→</div>
    <div class="evidence-column"><span>02 / 证据</span><b>run-summary.json</b><b>validation.json</b><b>manifest.json</b></div>
    <div class="evidence-map-arrow" aria-hidden="true">→</div>
    <div class="evidence-column"><span>03 / 来源</span><b>dataset + version</b><b>query / parameters</b><b>execution log</b></div>
  </div>
  <figcaption>${esc(caption)}</figcaption>
</figure>`
}

function caseHeadline(item) {
  const title = item.title.trim()
  const prefixed = /^([A-Za-z0-9][A-Za-z0-9.+_]*)(?:[\s\-—–]+)(.+)$/u.exec(title)
  if (prefixed) return [prefixed[1], prefixed[2]]
  const split = title.split(/[：:—–]/u)
  if (split.length > 1) return [split[0], split.slice(1).join(' — ')]
  if (title.length > 14) return [title.slice(0, 8), title.slice(8)]
  return [title, item.domain]
}

function breakableTitle(value) {
  const segmenter = new Intl.Segmenter('zh-CN', { granularity: 'word' })
  let html = ''
  for (const part of segmenter.segment(value)) {
    const segment = part.segment
    if (!segment.trim()) {
      html += esc(segment)
      continue
    }
    if (html && segment.length > 1) html += '<wbr>'
    html += esc(segment)
  }
  return html
}

function casePoster(item, index, { large = false } = {}) {
  const [headline, subline] = caseHeadline(item)
  const tone = index % 3
  const code = String(index + 1).padStart(2, '0')
  const evidence = item.figures?.[0]
  const evidenceHtml = evidence
    ? `<div class="case-poster-evidence" aria-hidden="true">
    <div class="case-poster-evidence-bar"><span>MACHINE-VERIFIED</span><span>${code}</span></div>
    <img src="${attr(evidence.file)}" alt="" decoding="async" />
  </div>`
    : ''
  return `<figure class="case-poster${large ? ' is-large' : ''}" data-tone="${tone}">
  <div class="case-poster-top"><span>SOMA / OPEN RESEARCH</span><span>CASE ${code}</span></div>
  <div class="case-poster-title"><strong>${esc(headline)}</strong><em>${esc(subline)}</em></div>
  <div class="case-poster-art" aria-hidden="true"><span class="poster-shape poster-shape-a"></span><span class="poster-shape poster-shape-b"></span><b>${code}</b></div>
  ${evidenceHtml}
  <div class="case-poster-tags"><span>PUBLIC DATA</span><span>REPRODUCIBLE</span><span>${item.stepCount} STEPS</span></div>
  <figcaption><span>${esc(item.domain)}</span><span>${item.estimatedMinutes} MIN</span></figcaption>
</figure>`
}

const write = (file, content) => {
  const target = join(WEBSITE_ROOT, file)
  mkdirSync(dirname(target), { recursive: true })
  writeFileSync(target, content, 'utf8')
}
const copy = (source, file) => {
  const target = join(WEBSITE_ROOT, file)
  mkdirSync(dirname(target), { recursive: true })
  copyFileSync(join(REPO_ROOT, source), target)
}

function icon(name) {
  const paths = {
    arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
    copy: '<rect x="8" y="8" width="11" height="11" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/>',
    download: '<path d="M12 3v12m0 0 5-5m-5 5-5-5M4 20h16"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>',
    menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
    folder:
      '<path d="M3 6.5A1.5 1.5 0 0 1 4.5 5h5l2 2h8A1.5 1.5 0 0 1 21 8.5v9a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 17.5Z"/>',
    moon: '<path d="M20 15.5A8.5 8.5 0 0 1 8.5 4 8.5 8.5 0 1 0 20 15.5Z"/>',
    database:
      '<ellipse cx="12" cy="5" rx="8" ry="3"/><path d="M4 5v6c0 1.7 3.6 3 8 3s8-1.3 8-3V5M4 11v6c0 1.7 3.6 3 8 3s8-1.3 8-3v-6"/>',
    skill: '<path d="M12 3 3 8l9 5 9-5-9-5Z"/><path d="m3 12 9 5 9-5M3 16l9 5 9-5"/>',
    case: '<path d="M4 7h16v13H4z"/><path d="M8 7V4h8v3M4 12h16"/>',
    result: '<path d="M6 3h9l4 4v14H6z"/><path d="M14 3v5h5M9 13h6M9 17h6"/>'
  }
  return `<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[name] ?? paths.arrow}</svg>`
}

function _productShot(
  name,
  { alt, className = '', priority = false, version = ASSET_VERSION } = {}
) {
  const base = `assets/screenshots/${name}`
  const versionQuery = `?v=${version}`
  for (const suffix of ['.png', '-720.webp', '-1440.webp']) {
    if (!existsSync(join(WEBSITE_ROOT, `${base}${suffix}`))) {
      throw new Error(`Missing product screenshot: ${base}${suffix}`)
    }
  }
  return `<figure class="sp-shot${className ? ` ${className}` : ''}">
  <picture>
    <source type="image/webp" srcset="${base}-720.webp${versionQuery} 720w, ${base}-1440.webp${versionQuery} 1440w" sizes="(max-width: 760px) 100vw, (max-width: 1180px) 92vw, 1120px" />
    <img src="${base}.png${versionQuery}" alt="${attr(alt)}" width="1440" height="900" loading="eager" decoding="sync" fetchpriority="${priority ? 'high' : 'auto'}" />
  </picture>
</figure>`
}
const absoluteUrl = (value) => {
  if (!value) return null
  return /^https?:\/\//u.test(value) ? value : `${SITE_URL}/${String(value).replace(/^\/+/u, '')}`
}

const jsonLdScript = (value) =>
  `<script type="application/ld+json">${JSON.stringify(value, null, 2).replaceAll('<', '\\u003c')}</script>`

const pageKind = (file) => {
  if (file === 'index.html') return 'home'
  if (file === 'about.html') return 'about'
  if (file.startsWith('research-case-') || file.startsWith('case-') || file.startsWith('tutorial-'))
    return 'article'
  if (file.startsWith('skills/')) return 'techarticle'
  if (file.startsWith('docs-')) return 'techarticle'
  if (
    [
      'research-cases.html',
      'tutorials.html',
      'docs.html',
      'skills.html',
      'databases.html',
      'cases.html'
    ].includes(file)
  )
    return 'collection'
  if (file === '404.html' || file === 'invite.html') return 'noindex'
  return 'web'
}

const pageSchemaType = (kind) =>
  ({
    home: 'WebPage',
    about: 'AboutPage',
    collection: 'CollectionPage',
    article: 'Article',
    techarticle: 'TechArticle',
    web: 'WebPage'
  })[kind] ?? 'WebPage'

const breadcrumbFor = (file, label) => {
  if (file === 'index.html' || file === '404.html' || file === 'invite.html') return []
  const home = { name: '首页', item: `${SITE_URL}/` }
  const current = { name: label, item: absoluteUrl(file) }
  if (file.startsWith('research-case-'))
    return [home, { name: '研究案例', item: absoluteUrl('research-cases.html') }, current]
  if (file.startsWith('tutorial-'))
    return [home, { name: '教程', item: absoluteUrl('tutorials.html') }, current]
  if (file.startsWith('skills/'))
    return [home, { name: '科研技能库', item: absoluteUrl('skills.html') }, current]
  if (file.startsWith('docs-'))
    return [home, { name: '使用指南', item: absoluteUrl('docs.html') }, current]
  if (file.startsWith('case-'))
    return [home, { name: '研究案例', item: absoluteUrl('research-cases.html') }, current]
  const sectionLabels = {
    'research-cases.html': '研究案例',
    'tutorials.html': '教程',
    'docs.html': '使用指南',
    'skills.html': '技能市场',
    'databases.html': '数据连接',
    'about.html': '关于',
    'terms.html': '使用条款',
    'privacy.html': '隐私说明',
    'refund.html': '退款与取消政策',
    'integrity.html': '版本与校验'
  }
  return [home, { name: sectionLabels[file] ?? label, item: current.item }]
}

function structuredDataForPage({
  file,
  title,
  description,
  canonical,
  kind,
  shareImage,
  shareImageAlt,
  dateModified,
  breadcrumbTitle,
  faqs
}) {
  const pageId = `${canonical}#webpage`
  const imageUrl = shareImage ?? DEFAULT_SHARE_IMAGE
  const imageAlt = shareImageAlt ?? DEFAULT_SHARE_IMAGE_ALT
  const pageType = kind === 'article' || kind === 'techarticle' ? 'WebPage' : pageSchemaType(kind)
  const graph = [
    {
      '@type': 'Organization',
      '@id': ORGANIZATION_ID,
      name: 'Soma',
      legalName: '西安市高新区格物致知广告部（个体工商户）',
      url: `${SITE_URL}/`,
      logo: `${SITE_URL}/assets/logo-mark.svg`,
      email: `mailto:${CONTACT_EMAIL}`,
      description:
        'Soma 是面向生命医学研究的本地 AI 科研工作台，帮助研究者从问题、文献和公共数据出发，完成分析、核对结果并保留可复现过程。',
      address: {
        '@type': 'PostalAddress',
        addressCountry: 'CN',
        addressRegion: '陕西省',
        addressLocality: '西安市',
        streetAddress: '高新区丈八街办枫林路2号创新数码时空A211室'
      },
      contactPoint: {
        '@type': 'ContactPoint',
        contactType: 'customer support',
        email: `mailto:${CONTACT_EMAIL}`,
        availableLanguage: ['zh-CN']
      }
    },
    {
      '@type': 'WebSite',
      '@id': WEBSITE_ID,
      url: `${SITE_URL}/`,
      name: 'Soma',
      inLanguage: 'zh-CN',
      publisher: { '@id': ORGANIZATION_ID }
    },
    {
      '@type': 'SoftwareApplication',
      '@id': SOFTWARE_ID,
      name: 'Soma',
      alternateName: 'Soma AI for Science Workbench',
      applicationCategory: 'BusinessApplication',
      applicationSubCategory: 'Biomedical research',
      operatingSystem: releaseHasMac
        ? 'Windows 10, Windows 11, macOS 12 or later'
        : 'Windows 10, Windows 11',
      softwareVersion: data.release.version,
      url: `${SITE_URL}/`,
      downloadUrl: absoluteUrl(installerUrl),
      image: DEFAULT_SHARE_IMAGE,
      inLanguage: 'zh-CN',
      description:
        '面向生物医学研究的本地科研工作台，支持文献与公共数据检索、研究设计、生信分析、结果核对和可复现记录。',
      featureList: [
        '公共数据检索与版本核对',
        '单细胞与空间转录组分析',
        '生存分析与统计复核',
        '文献综述与证据整理',
        '本机执行与运行记录'
      ],
      publisher: { '@id': ORGANIZATION_ID }
    }
  ]
  const pageNode = {
    '@type': pageType,
    '@id': pageId,
    url: canonical,
    name: title,
    description,
    inLanguage: 'zh-CN',
    isPartOf: { '@id': WEBSITE_ID },
    about: { '@id': SOFTWARE_ID },
    publisher: { '@id': ORGANIZATION_ID },
    primaryImageOfPage: {
      '@type': 'ImageObject',
      url: imageUrl,
      caption: imageAlt
    },
    ...(dateModified ? { dateModified } : {})
  }
  if (kind === 'article' || kind === 'techarticle') {
    const articleNode = {
      '@type': kind === 'techarticle' ? 'TechArticle' : 'Article',
      '@id': `${canonical}#article`,
      headline: breadcrumbTitle ?? title,
      description,
      image: imageUrl,
      inLanguage: 'zh-CN',
      isPartOf: { '@id': WEBSITE_ID },
      mainEntityOfPage: { '@id': pageId },
      author: { '@id': ORGANIZATION_ID },
      publisher: { '@id': ORGANIZATION_ID },
      ...(dateModified ? { dateModified } : {})
    }
    pageNode.mainEntity = { '@id': articleNode['@id'] }
    graph.push(pageNode, articleNode)
  } else {
    graph.push(pageNode)
  }
  const breadcrumbs = breadcrumbFor(file, breadcrumbTitle ?? title.split(' · ')[0])
  if (breadcrumbs.length) {
    graph.push({
      '@type': 'BreadcrumbList',
      '@id': `${canonical}#breadcrumb`,
      itemListElement: breadcrumbs.map((item, index) => ({
        '@type': 'ListItem',
        position: index + 1,
        name: item.name,
        item: item.item
      }))
    })
  }
  if (faqs.length) {
    graph.push({
      '@type': 'FAQPage',
      '@id': `${canonical}#faq`,
      mainEntity: faqs.map((faq) => ({
        '@type': 'Question',
        name: faq.question,
        acceptedAnswer: {
          '@type': 'Answer',
          text: faq.answer
        }
      }))
    })
  }
  return { '@context': 'https://schema.org', '@graph': graph }
}

function layout({
  file,
  title,
  description,
  body,
  active = '',
  bodyClass = '',
  extraScript = '',
  extraStyles = '',
  postStyles = '',
  noindex = false,
  kind = null,
  shareImage = null,
  shareImageAlt = null,
  breadcrumbTitle = null,
  dateModified = SITE_LAST_MODIFIED,
  faqs = []
}) {
  const canonical = file === 'index.html' ? `${SITE_URL}/` : `${SITE_URL}/${file}`
  const resolvedKind = kind ?? pageKind(file)
  const resolvedShareImage = shareImage ? absoluteUrl(shareImage) : DEFAULT_SHARE_IMAGE
  const resolvedShareImageAlt = shareImageAlt ?? DEFAULT_SHARE_IMAGE_ALT
  const structuredData = noindex
    ? ''
    : jsonLdScript(
        structuredDataForPage({
          file,
          title,
          description,
          canonical,
          kind: resolvedKind,
          shareImage: resolvedShareImage,
          shareImageAlt: resolvedShareImageAlt,
          dateModified,
          breadcrumbTitle,
          faqs
        })
      )
  const nav = navItems
    .map(
      ([href, label]) =>
        `<a class="nav-link${active === href ? ' is-active' : ''}" href="${href}"${active === href ? ' aria-current="page"' : ''}>${label}</a>`
    )
    .join('')
  const leanProductStyles = [
    'home-aipoch',
    'skills-aipoch',
    'skill-detail-aipoch',
    'databases-aipoch'
  ].some((className) => bodyClass.split(/\s+/u).includes(className))
  const styleLinks = [
    `<link rel="stylesheet" href="assets/site.css?v=${ASSET_VERSION}" />`,
    ...(leanProductStyles
      ? []
      : [`<link rel="stylesheet" href="assets/site-v4.css?v=${ASSET_VERSION}" />`]),
    ...String(extraStyles)
      .split('\n')
      .map((value) => value.trim())
      .filter(Boolean),
    ...(leanProductStyles
      ? []
      : [`<link rel="stylesheet" href="assets/site-v7.css?v=${ASSET_VERSION}" />`]),
    `<link rel="stylesheet" href="assets/aipoch-shared.css?v=${ASSET_VERSION}" />`,
    ...String(postStyles)
      .split('\n')
      .map((value) => value.trim())
      .filter(Boolean)
  ]
  return `<!doctype html>
<html lang="zh-CN" data-theme="light">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />${file.startsWith('skills/') ? '\n  <base href="/" />' : ''}
  <title>${esc(title)}</title>
  <meta name="description" content="${attr(description)}" />
  <meta name="author" content="Soma" />
  <meta name="theme-color" content="#fbfbf9" />
  <meta name="soma:catalog" content="canonical=${marketplaceCounts.totalSkills};userSelectable=${marketplaceCounts.userSelectableSkills};preinstalled=${cloudSkillCatalog.totals.preinstalled};local=${marketplaceCounts.localLibrarySkills};cloud=${marketplaceCounts.cloudSkills};installable=${marketplaceCounts.installableSkills};groups=${marketplaceCounts.skillGroups}" />
  <link rel="canonical" href="${canonical}" />
  <link rel="alternate" type="text/plain" href="${SITE_URL}/llms.txt" title="Soma LLM index" />
  <meta name="robots" content="${noindex ? 'noindex, nofollow' : 'index, follow, max-image-preview:large, max-snippet:-1'}" />
  <link rel="icon" href="assets/favicon.svg" type="image/svg+xml" />
${styleLinks.map((link) => `  ${link}`).join('\n')}
  <meta property="og:type" content="${['article', 'techarticle'].includes(resolvedKind) ? 'article' : 'website'}" />
  <meta property="og:site_name" content="Soma" />
  <meta property="og:locale" content="zh_CN" />
  <meta property="og:title" content="${attr(title)}" />
  <meta property="og:description" content="${attr(description)}" />
  <meta property="og:url" content="${canonical}" />
  <meta property="og:image" content="${attr(resolvedShareImage)}" />
  <meta property="og:image:alt" content="${attr(resolvedShareImageAlt)}" />
  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:title" content="${attr(title)}" />
  <meta name="twitter:description" content="${attr(description)}" />
  <meta name="twitter:image" content="${attr(resolvedShareImage)}" />
  <meta name="twitter:image:alt" content="${attr(resolvedShareImageAlt)}" />
${['article', 'techarticle'].includes(resolvedKind) && dateModified ? `  <meta property="article:modified_time" content="${attr(dateModified)}" />\n` : ''}${structuredData ? `  ${structuredData}\n` : ''}</head>
<body class="${bodyClass ? `${bodyClass} ` : ''}aipoch-site">
  <a class="skip" href="#main">跳到正文</a>
  <header class="topbar">
    <div class="wrap topbar-inner">
      <a class="brand" href="index.html" aria-label="Soma 首页">
        <img src="assets/logo-mark.svg" alt="" width="30" height="30" />
        <span>Soma</span>
      </a>
      <nav class="nav" aria-label="主导航">${nav}</nav>
      <div class="topbar-actions">
        <a class="btn btn-ink btn-sm nav-download" href="${attr(installerHref)}"${windowsInstallerAttributes}>下载 Soma</a>
        <button class="icon-btn menu-btn" type="button" data-menu-toggle aria-expanded="false" aria-controls="mobile-nav" aria-label="打开菜单">${icon('menu')}</button>
      </div>
    </div>
    <nav class="mobile-nav" id="mobile-nav" data-menu-panel aria-label="移动端导航">
      ${navItems.map(([href, label]) => `<a href="${href}"${active === href ? ' class="is-active"' : ''}>${label}</a>`).join('')}
    </nav>
  </header>
  <main id="main">${body}</main>
  ${footer()}
  <dialog class="compatibility-dialog" data-soma-compatibility-dialog aria-labelledby="compatibility-dialog-title">
    <form method="dialog" class="compatibility-dialog-card">
      <span class="kicker">系统要求</span>
      <h2 id="compatibility-dialog-title">这台电脑无法运行当前安装包。</h2>
      <p data-soma-compatibility-detail>当前安装包需要 Windows 10 build 19041 或更高版本、Windows 11 x64，或 Windows 11 ARM64 的 x64 模拟环境。</p>
      <div class="compatibility-dialog-requirement"><b>支持范围</b><span>Windows 10 19041+ / Windows 11 x64 / Windows 11 ARM64 模拟运行</span></div>
      <p class="compatibility-dialog-help">可在 Windows 的“设置 > 系统 > 关于”中核对 Windows 版本、系统类型和处理器架构。安装尚未开始，不会留下未完成的 Soma 文件。</p>
      <button class="btn btn-ink" type="submit" data-soma-compatibility-close>知道了</button>
    </form>
  </dialog>
  <script src="assets/site.js?v=${ASSET_VERSION}" defer></script>${extraScript ? `\n  ${extraScript}` : ''}
  <script type="module" src="assets/windows-compatibility.js?v=${ASSET_VERSION}"></script>
</body>
</html>`
}

function footer() {
  return `<footer class="footer aipoch-footer">
  <div class="af-wrap">
    <div class="af-main">
      <div class="af-brand-column">
        <a class="af-brand" href="index.html" aria-label="Soma 首页">
          <img src="assets/logo-mark.svg" alt="" width="34" height="34" />
          <span>Soma</span>
        </a>
        <p class="af-brand-copy">面向生命医学研究的本地 AI 科研工作台。研究问题、技能、数据与结果记录放在同一条可复核路径里。</p>
        <a class="af-contact" href="mailto:1036395054@qq.com">支持与反馈 · 1036395054@qq.com</a>
      </div>
      <nav class="af-column" aria-label="产品">
        <span class="af-column-label">产品</span>
        <a href="index.html">Soma 工作台</a>
        <a href="skills.html">科研技能</a>
        <a href="databases.html">科研数据</a>
      </nav>
      <nav class="af-column" aria-label="资源">
        <span class="af-column-label">资源</span>
        <a href="research-cases.html">研究案例</a>
        <a href="docs.html">使用指南</a>
        <a href="tutorials.html">教程</a>
      </nav>
      <nav class="af-column" aria-label="支持">
        <span class="af-column-label">支持</span>
        <a href="docs-install.html">安装说明</a>
        <a href="docs-troubleshooting.html">故障处理</a>
        <a href="integrity.html">版本与校验</a>
        <a href="about.html">关于 Soma</a>
      </nav>
      <nav class="af-column" aria-label="协议">
        <span class="af-column-label">协议</span>
        <a href="terms.html">使用条款</a>
        <a href="privacy.html">隐私说明</a>
        <a href="refund.html">退款与取消</a>
        <a href="https://beian.miit.gov.cn/" target="_blank" rel="noopener noreferrer">备案信息</a>
      </nav>
    </div>
    <div class="af-bottom">
      <span>© 2026 Soma · 陕ICP备2026008254号-1</span>
      <span class="af-bottom-meta"><span>AI FOR LIFE SCIENCE RESEARCH</span><span>BUILT FOR TRACEABLE WORK</span></span>
    </div>
  </div>
</footer>`
}

const arrowLink = (href, label) =>
  `<a class="text-link" href="${href}">${label}${icon('arrow')}</a>`
const sectionHead = (kicker, title, copy = '') =>
  `<div class="section-head"><span class="kicker">${esc(kicker)}</span><h2>${title}</h2>${copy ? `<p>${copy}</p>` : ''}</div>`
const caseGridClass = (items) =>
  `case-grid${items.length === 1 ? ' case-grid-one' : items.length === 2 ? ' case-grid-two' : ''}`
function caseCard(item) {
  const detailHref = `case-${item.id}.html`
  const index = data.cases.indexOf(item)
  return `<article class="case-card" data-domain="${attr(item.domain)}" data-case-id="${attr(item.id)}" data-case-version="${attr(item.version)}">
  <a class="case-cover" href="${detailHref}" aria-label="查看案例：${attr(item.title)}">
    ${casePoster(item, index)}
    <span class="case-access free">免费获取</span>
  </a>
  <div class="case-card-body">
    <div class="meta-line"><span>${esc(item.domain)}</span><span>${item.estimatedMinutes} 分钟</span><span>${item.stepCount} 个步骤</span></div>
    <h3><a href="${detailHref}">${esc(item.title)}</a></h3>
    <p>${esc(item.summary)}</p>
    <div class="case-proof"><span class="dot-ok"></span>${item.verificationStatus === 'passed' ? '机器执行验证通过' : '正在复核'}${item.independentWindowsReplay ? ' · 换一台 Windows 也能复现' : ''}</div>
    <div class="case-card-foot"><span>${item.sourceNames.length} 个公开来源</span>${arrowLink(detailHref, '查看完整研究')}</div>
  </div>
</article>`
}

function homePageAipoch() {
  const researchFieldGroups = [
    ...new Set(webSkillCatalog.map((skill) => skill.group).filter(Boolean))
  ]
  return layout({
    file: 'index.html',
    active: 'index.html',
    bodyClass: 'home-v2 home-aipoch',
    extraStyles: `<link rel="stylesheet" href="assets/site-v6.css?v=${ASSET_VERSION}" />
  <link rel="stylesheet" href="assets/research-cases.css?v=${ASSET_VERSION}" />
  <link rel="stylesheet" href="assets/home.css?v=${HOME_ASSET_VERSION}" />`,
    postStyles: `<link rel="stylesheet" href="assets/home-aipoch.css?v=${HOME_ASSET_VERSION}" />`,
    extraScript: `<script src="assets/home.js?v=${HOME_ASSET_VERSION}" defer></script>`,
    title: 'Soma · AI for Science 本地科研工作台',
    description: `Soma 是面向生物医学研究的本地科研工作台。从研究问题、文献与公共数据出发，协助确定研究设计、选择分析方法并完成分析；每一步都保留可核对的过程与结果。${platformSummary} 免费下载。`,
    body: `
<section class="ha-hero">
  <div class="ha-narrow">
    <h1><span>Soma</span><span>AI for Science <span class="ha-title-cn">科研工作台</span></span></h1>
    <p class="ha-hero-lead">Soma 是面向生命医学研究的本地科研工作台。它把科研技能、公共数据、Python 与 R 执行、结果核对和研究记录放进同一个项目，让研究问题沿着可检查的证据路径走向交付。</p>
    <div class="ha-actions">
      <a class="ha-btn ha-btn-primary" href="${attr(installerHref)}"${windowsInstallerAttributes}>${downloadCtaLabel} ${icon('download')}</a>
      <a class="ha-btn ha-btn-outline" href="docs.html">查看使用指南</a>
    </div>
  </div>
  <div class="ha-hero-product">${HOME_DEMO_HTML}</div>
</section>

<section class="ha-section ha-fields">
  <div class="ha-narrow ha-section-heading">
    <span>RESEARCH LIBRARY / ${researchFieldGroups.length} DIRECTIONS</span>
    <h2><span class="ha-number">${number(marketplaceCounts.totalSkills)}</span> 项技能，覆盖 ${researchFieldGroups.length} 个研究方向</h2>
    <p>从基因组、单细胞和空间组学到临床统计、证据综合与学术写作。技能目录连接 ${number(data.databaseSourceCounts.sources)} 个科研数据来源和 ${data.connectorCounts.catalog} 条接入通道，按研究任务找到方法，执行记录回到当前项目。</p>
  </div>
  <div class="ha-narrow ha-field-cloud" aria-label="Soma 科研技能研究方向">
    ${researchFieldGroups
      .map(
        (group, index) =>
          `<span class="ha-field-pill" data-tone="${index % 8}">${esc(group)}</span>`
      )
      .join('')}
  </div>
  <div class="ha-center"><a class="ha-btn ha-btn-outline" href="skills.html">浏览全部科研技能 ${icon('arrow')}</a></div>
</section>

<section class="ha-section ha-workbench">
  <div class="ha-narrow ha-section-heading">
    <span>RUN / INSPECT / SHARE</span>
    <h2>运行、检查与交付，一条研究记录</h2>
    <p>Soma 将科研技能、数据来源和研究资源连接到同一个工作台。每次执行都会回到当前项目，报告、表格、图表与 Notebook 输出保留在可继续的位置。</p>
  </div>
  <div class="ha-workbench-grid">
    <article class="ha-workbench-card">
      <div class="ha-workbench-copy">
        <span>EXECUTE / 01</span><h3>运行 Python、R 与 Notebook。</h3>
        <p>从表达矩阵、公共数据或本地文件开始，在项目目录中执行分析、质控、统计与绘图。权限不足时先停下来，等待批准。</p>
        <ul><li>本机执行与长期运行任务</li><li>可配置 Python、R 与 Notebook 环境</li><li>运行记录回到当前研究</li></ul>
      </div>
      <figure class="ha-workbench-shot"><img src="assets/research-cases/soma-spatial-window.webp" alt="Soma 空间转录组研究运行窗口，显示执行命令、结果文件与报告" width="1600" height="1167" loading="eager" decoding="async" /></figure>
    </article>
    <article class="ha-workbench-card">
      <div class="ha-workbench-copy">
        <span>INSPECT / 02</span><h3>检查结果与来源。</h3>
        <p>在同一个窗口里查看数据、论文、序列、结构、图表和 Notebook 输出。确认结果、来源和参数之间的关系后再继续。</p>
        <ul><li>引用与数据来源可回查</li><li>文件版本与执行记录保持关联</li><li>把不确定结论留在研究记录里</li></ul>
      </div>
      <figure class="ha-workbench-shot"><img src="assets/research-cases/soma-pancancer-window.webp" alt="Soma 泛癌研究窗口，显示结果文件、分析输出与研究报告" width="1600" height="1167" loading="eager" decoding="async" /></figure>
    </article>
    <article class="ha-workbench-card">
      <div class="ha-workbench-copy">
        <span>SHARE / 03</span><h3>交付可继续的研究。</h3>
        <p>报告、表格、图表、代码和验证证据一起交付。协作者可以从已有记录继续，而不是重新拼凑一次研究过程。</p>
        <ul><li>项目目录与文件版本</li><li>研究分支与任务结果</li><li>可交接的研究记录</li></ul>
      </div>
      <figure class="ha-workbench-shot"><img src="assets/research-cases/soma-pathology-window.webp" alt="Soma 病理研究窗口，显示结果文件、指标与完整研究报告" width="1600" height="1167" loading="eager" decoding="async" /></figure>
    </article>
  </div>
</section>

<section class="ha-section ha-cases">
  <div class="ha-narrow ha-section-heading">
    <span>RESEARCH CASES</span>
    <h2>每一个结果，都保留完整来路</h2>
    <p>从公开数据和研究问题出发，查看 Soma 如何组织输入、方法、执行过程、结果与结论边界。</p>
  </div>
  <div class="ha-narrow ha-case-grid">
    ${researchCases
      .slice(0, 3)
      .map(
        (item) =>
          `<article class="ha-case-card"><a href="${item.file}"><img src="assets/research-cases/${item.cover}" alt="${attr(item.coverAlt)}"${imageDimensions(item.cover)} loading="eager" decoding="async" /></a><span>${esc(item.domain)}</span><h3><a href="${item.file}">${esc(item.title)}</a></h3><p>${esc(item.homeSummary)}</p><a class="ha-text-link" href="${item.file}">阅读完整案例 ${icon('arrow')}</a></article>`
      )
      .join('')}
  </div>
  <div class="ha-center"><a class="ha-btn ha-btn-outline" href="research-cases.html">查看全部研究案例</a></div>
</section>

<section class="ha-final">
  <div class="ha-narrow">
    <span class="ha-section-label">START WITH A QUESTION</span>
    <h2>开始构建可检查的科研工作流。</h2>
    <p>下载 Soma，从一个研究问题、一项科研技能或一个数据来源开始。</p>
    <div class="ha-actions ha-center"><a class="ha-btn ha-btn-primary" href="${attr(installerHref)}"${windowsInstallerAttributes}>${downloadCtaLabel} ${icon('download')}</a><a class="ha-btn ha-btn-outline" href="research-cases.html">先看研究案例</a></div>
    <p class="ha-final-note">需要安装帮助？查看 <a href="docs-install.html">安装指南</a>。</p>
  </div>
</section>
`
  })
}

function researchCaseCard(item, compact = false) {
  const copy = compact ? item.homeSummary : item.question
  const metric = compact
    ? ''
    : `    <div class="rc-card-metric"><b>${esc(item.cardMetric)}</b><span>${esc(item.cardNote)}</span></div>`
  return `<article class="rc-card${compact ? ' rc-card-compact' : ''}">
  <a class="rc-card-cover" href="${item.file}" aria-label="阅读案例：${attr(item.title)}">
    <img src="assets/research-cases/${item.cover}" alt="${attr(item.coverAlt)}"${imageDimensions(item.cover)} loading="${compact ? 'eager' : 'lazy'}" decoding="async" />
  </a>
  <div class="rc-card-body">
    <h3><a href="${item.file}">${esc(item.title)}</a></h3>
    <p>${esc(copy)}</p>
${metric}
    <a class="rc-card-link" href="${item.file}">阅读案例 ${icon('arrow')}</a>
  </div>
</article>`
}

function _researchCasesHomeBand() {
  return `<section class="rc-home-band">
  <div class="wrap">
    <div class="rc-section-head rc-section-head-center"><h2>从研究问题到跑完的结果。</h2><p>从找数据、定方法到出图，完整过程留在项目里，打开就能接着做。</p></div>
    <div class="rc-index-grid">${researchCases
      .slice(0, 8)
      .map((item) => researchCaseCard(item, true))
      .join('')}</div>
    <div class="rc-home-more"><p>每个案例都可以打开完整过程。</p><a class="sp-link" href="research-cases.html">查看全部案例 ${icon('arrow')}</a></div>
  </div>
</section>`
}

function researchCasesPageAipoch() {
  const cards = researchCases
    .map(
      (item) => `<a class="uc-card" href="${item.file}" data-case-domain="${attr(item.domain)}">
        <span class="uc-card-image"><img src="${caseThumbnail(item.cover)}" alt="${attr(item.coverAlt)}"${imageDimensions(item.cover)} loading="eager" decoding="async" /></span>
        <span class="uc-card-copy"><small>${esc(item.domain)}</small><b>${esc(item.title)}</b><span>${esc(item.homeSummary)}</span></span>
      </a>`
    )
    .join('')
  return layout({
    file: 'research-cases.html',
    active: 'research-cases.html',
    bodyClass: 'market-page rc-page rc-index-page cases-aipoch',
    extraStyles: `<link rel="stylesheet" href="assets/site-v6.css?v=${ASSET_VERSION}" />
  <link rel="stylesheet" href="assets/research-cases.css?v=${ASSET_VERSION}" />`,
    postStyles: `<link rel="stylesheet" href="assets/cases-aipoch.css?v=${ASSET_VERSION}" />`,
    extraScript: `<script src="assets/cases-aipoch.js?v=${ASSET_VERSION}" defer></script>`,
    title: '研究案例 · Soma',
    description:
      '查看 Soma 的完整研究案例。每个案例从公开数据和具体问题出发，保留输入、方法、执行过程、结果、来源和结论边界。',
    shareImage: 'assets/research-cases/soma-spatial-window.webp',
    shareImageAlt: 'Soma 中完成的空间转录组研究项目窗口',
    body: `
<section class="uc-hero">
  <div class="uc-wrap">
    <span class="uc-kicker">Use Case Gallery</span>
    <h1>研究案例</h1>
    <p>从公开数据和具体问题出发，查看 Soma 如何组织输入、方法、执行、结果与证据。每个案例都能继续阅读完整研究过程。</p>
<div class="uc-case-carousel" role="region" aria-label="研究案例轮播">
      <div class="uc-case-stage" data-case-stage tabindex="0" aria-roledescription="轮播">
        ${researchCases.map((item, index) => `<a class="uc-reel-card" href="${item.file}" data-case-index="${index}" data-case-title="${attr(item.title)}" data-case-domain="${attr(item.domain)}" aria-label="${attr(item.title)}"><span class="uc-reel-media"><img src="${caseThumbnail(item.cover)}" alt="${attr(item.coverAlt)}"${imageDimensions(item.cover)} loading="${index < 3 ? 'eager' : 'lazy'}" decoding="async" /><span class="uc-reel-domain">${esc(item.domain)}</span></span></a>`).join('')}
      </div>
    </div>
    <div class="uc-carousel-caption">
      <button type="button" data-case-prev aria-label="查看上一个案例">${icon('arrow')}</button>
      <div class="uc-carousel-meta">
        <small><span data-case-position>01</span> / ${String(researchCases.length).padStart(2, '0')} · <span data-case-domain>${esc(researchCases[0].domain)}</span></small>
        <h2><a href="${researchCases[0].file}" data-case-title>${esc(researchCases[0].title)}</a></h2>
      </div>
      <button type="button" data-case-next aria-label="查看下一个案例">${icon('arrow')}</button>
    </div>
  </div>
</section>
<section class="uc-gallery">
  <div class="uc-wrap">
    <div class="uc-toolbar"><b>全部案例 ${researchCases.length}</b><span>按研究领域浏览完整记录</span></div>
    <div class="uc-grid">${cards}</div>
  </div>
</section>
<section class="uc-final"><div class="uc-wrap"><span class="uc-kicker">Start with a real question</span><h2>把你的研究问题，变成可检查的结果。</h2><p>下载 Soma，从公开数据、本地文件或一项科研技能开始。</p><div class="uc-actions"><a class="uc-btn uc-btn-primary" href="${attr(installerHref)}"${windowsInstallerAttributes}>${downloadCtaLabel} ${icon('download')}</a><a class="uc-btn uc-btn-outline" href="docs.html">查看使用文档</a></div></div></section>
`
  })
}

function _researchCasesPage() {
  return layout({
    file: 'research-cases.html',
    active: 'research-cases.html',
    bodyClass: 'market-page rc-page rc-index-page',
    extraStyles: `<link rel="stylesheet" href="assets/site-v6.css?v=${ASSET_VERSION}" />
  <link rel="stylesheet" href="assets/research-cases.css?v=${ASSET_VERSION}" />`,
    title: '研究案例 · Soma',
    description:
      'Soma 的真实研究案例：病理与空间组学、单细胞、泛癌生存、乳腺癌免疫复现、血压靶点、心衰预测、显微计数、蛋白界面、GEO 可行性与结合蛋白设计。每个结果都来自公开数据与一次完整运行。',
    shareImage: 'assets/research-cases/soma-spatial-window.webp',
    shareImageAlt: 'Soma 中完成的空间转录组研究项目窗口，包含结果、文件和研究报告',
    body: `
<section class="rc-hero rc-index-hero">
  <div class="wrap rc-hero-grid">
    <div>
      <nav class="rc-breadcrumb" aria-label="面包屑"><a href="index.html">首页</a><span>/</span><span>研究案例</span></nav>
      <span class="rc-eyebrow">真实运行 · 公开数据</span>
      <h1>把研究问题跑成证据。</h1>
      <p class="rc-lead">这些案例都从公开数据出发，在 Soma 里完整跑过一遍。用了什么方法、得到什么结果、哪些结论不能下，都留在同一个项目里。</p>
      <div class="rc-meta rc-meta-tags"><span>多队列复现</span><span>靶点与成药</span><span>临床预测</span><span>显微与结构</span></div>
      <div class="sp-actions"><a class="btn btn-ink" href="${attr(installerHref)}"${windowsInstallerAttributes}>${downloadCtaLabel} ${icon('download')}</a><a class="btn btn-outline" href="docs.html">打开使用文档</a></div>
    </div>
    <figure class="rc-hero-feature">
      <a href="assets/research-cases/soma-spatial-window.webp" target="_blank" rel="noopener" title="查看完整 Soma 项目窗口">
        <img src="assets/research-cases/soma-spatial-window.webp" alt="Soma 中完成的空间转录组研究项目窗口，包含运行结论、结果文件和研究报告"${imageDimensions('soma-spatial-window.webp')} loading="eager" decoding="async" />
      </a>
    </figure>
  </div>
</section>
<section class="rc-index-section"><div class="wrap">
  <div class="rc-section-head rc-section-head-center"><span class="rc-kicker">案例目录</span><h2>从问题开始，读到结果。</h2><p>每个案例都按同一条线索展开：为什么做、用什么数据、怎么分析、得到什么，以及哪些结论不能下。</p></div>
  <div class="rc-index-grid">${researchCases.map((item) => researchCaseCard(item)).join('')}</div>
  <div class="rc-index-note">案例用于展示研究方法与可复现流程，不构成临床诊断、用药或预后建议。</div>
</div></section>`
  })
}

function caseFaqs(item) {
  const fact = (label) => item.facts.find(([key]) => key === label)?.[1] ?? ''
  return [
    {
      question: `“${item.title}”这个案例回答什么问题？`,
      answer: item.question
    },
    {
      question: '这个案例用了哪些数据？',
      answer: `${fact('数据')}${fact('样本量') ? `；${fact('样本量')}` : ''}。数据来自公开来源，使用时仍需核对来源许可、版本和访问条件。`
    },
    {
      question: '用了什么方法，主要结果是什么？',
      answer: `${fact('方法')}。${item.summary}`
    },
    {
      question: '这个结果能直接用于临床吗？',
      answer:
        '不能。案例用于展示研究方法和可复现流程，结果来自公开数据的单次运行，不构成临床诊断、用药、预后或治疗建议。'
    },
    {
      question: '可以换成自己的数据吗？',
      answer:
        '可以先核对数据许可、字段和格式是否与案例一致，再按同一流程运行。不同队列、染色条件、缺失模式或随访定义都可能改变结果，不能把本案例的指标直接当作新数据的预期表现。'
    },
    {
      question: '怎样在 Soma 中复现这个案例？',
      answer:
        '从官网下载 Soma，打开案例后按页面列出的数据来源、参数和步骤运行；先核对输入版本与权限，再检查结果文件、统计量和运行记录。'
    }
  ]
}

function researchCasePage(item) {
  const faqs = caseFaqs(item)
  const byId = Object.fromEntries(item.sections.map((section) => [section.id, section]))
  const questionHtml = byId.question.html
  const questionBlocks = [
    ...questionHtml.matchAll(
      /<div class="rc-question"><span>(研究目标|拟解决的关键问题)<\/span>([\s\S]*?)<\/div>/g
    )
  ]
  const questionIntro = questionHtml
    .slice(0, questionHtml.indexOf('<div class="rc-question">'))
    .trim()
  const objectivesHtml = questionBlocks.find((match) => match[1] === '研究目标')?.[2] ?? ''
  const keyQuestionsHtml =
    questionBlocks.find((match) => match[1] === '拟解决的关键问题')?.[2] ?? ''
  const conclusionHtml = byId.conclusion.html
  const adviceMatch = conclusionHtml.match(
    /<div class="rc-advice"><b>使用建议<\/b>([\s\S]*?)<\/div>/
  )
  const adviceList = (adviceMatch?.[1] ?? '').replace('<ul>', '<ul class="rc-goals">')
  const conclusionSummary = conclusionHtml.replace(adviceMatch?.[0] ?? '', '').trim()
  const limitsHtml = `<h3 class="rc-subhead" id="usage">使用建议</h3>${adviceList}<h3 class="rc-subhead">局限</h3>${byId.limits.html}`
  const orderedSections = [
    { id: 'question', kicker: '案例目标', html: questionIntro },
    byId.background,
    byId.method,
    { id: 'objectives', kicker: '研究目标', html: `<div class="rc-goals">${objectivesHtml}</div>` },
    {
      id: 'questions',
      kicker: '拟解决的关键问题',
      html: `<div class="rc-goals">${keyQuestionsHtml}</div>`
    },
    byId.flow,
    byId.data,
    byId.run ? { ...byId.run, kicker: '用户操作教程' } : null,
    byId.results,
    byId.files,
    { id: 'conclusion', kicker: '结果总结', html: conclusionSummary },
    { id: 'limits', kicker: '使用建议与局限', html: limitsHtml },
    {
      id: 'faq',
      kicker: '常见问题',
      html: `<div class="rc-faq">${faqs
        .map(
          (faq, index) =>
            `<details${index === 0 ? ' open' : ''}><summary>${esc(faq.question)}</summary><p>${esc(faq.answer)}</p></details>`
        )
        .join('')}</div>`
    }
  ].filter(Boolean)
  const workspaceFigure = (image, alt, caption) =>
    image
      ? `<figure class="rc-run-window"><a class="rc-run-window-open" href="assets/research-cases/${image}" target="_blank" rel="noopener" title="查看完整窗口原图"><img src="assets/research-cases/${image}" alt="${attr(alt)}"${imageDimensions(image)} loading="lazy" decoding="async" /></a><figcaption>${esc(caption)}<a href="assets/research-cases/${image}" target="_blank" rel="noopener">查看原图</a></figcaption></figure>`
      : ''
  const workspace = item.workspace
    ? [
        workspaceFigure(
          item.workspace.projectImage,
          item.workspace.projectAlt,
          item.workspace.projectCaption
        )
      ].join('')
    : ''
  const sections = orderedSections
    .map((section) => {
      let html = section.html
      if (section.id === 'data') {
        html = `<h3 class="rc-subhead" id="data-source">数据来源</h3>${html}`
      }
      if (section.id === 'results') {
        html = html.replace(
          '<div class="rc-finding"><span>结果解读</span>',
          '<div class="rc-findings"><h3 class="rc-subhead">结果解读</h3>'
        )
      }
      return `<section id="${section.id}"><h2>${esc(section.kicker)}</h2>${html}${section.id === 'run' ? workspace : ''}</section>`
    })
    .join('')
  const related = item.related
    .map((slug) => researchCaseBySlug.get(slug))
    .filter(Boolean)
    .map(
      (candidate) =>
        `<a class="rc-related-card" href="${candidate.file}"><span>${esc(candidate.domain)}</span><b>${esc(candidate.title)}</b></a>`
    )
    .join('')
  const caseDeepLink = `soma://case/${encodeURIComponent(item.id)}?version=${encodeURIComponent(item.version)}`
  const featuredFacts = item.facts.slice(0, 4)
  return layout({
    file: item.file,
    active: 'research-cases.html',
    bodyClass: 'market-page rc-page case-detail-aipoch',
    extraStyles: `<link rel="stylesheet" href="assets/site-v6.css?v=${ASSET_VERSION}" />
  <link rel="stylesheet" href="assets/research-cases.css?v=${ASSET_VERSION}" />`,
    postStyles: `<link rel="stylesheet" href="assets/case-detail-aipoch.css?v=${ASSET_VERSION}" />`,
    title: `${item.title} · 研究案例 · Soma`,
    description: item.summary,
    shareImage: `assets/research-cases/${item.cover}`,
    shareImageAlt: item.coverAlt,
    breadcrumbTitle: item.title,
    faqs,
    body: `
<section class="rcd-hero">
  <div class="rcd-wrap">
    <a class="rcd-back" href="research-cases.html">${icon('arrow')} 研究案例</a>
    <h1>${esc(item.title)}</h1>
    <p class="rcd-summary">${esc(item.question)}</p>
    <div class="rcd-actions">
      <a class="rcd-button rcd-button-primary" href="${attr(caseDeepLink)}">在 Soma 中打开 ${icon('arrow')}</a>
      <a class="rcd-button" href="${attr(installerHref)}"${windowsInstallerAttributes}>下载 Soma</a>
      <a class="rcd-button" href="#data-source">查看数据来源</a>
    </div>
    <figure class="rcd-cover">
      <img src="assets/research-cases/${item.cover}" alt="${attr(item.coverAlt)}"${imageDimensions(item.cover)} loading="eager" decoding="async" fetchpriority="high" />
      <figcaption><span>${esc(item.domain)} · Soma 运行记录</span><span>${esc(item.facts[1]?.[1] ?? '公开数据')}</span></figcaption>
    </figure>
  </div>
</section>
<section class="rcd-facts"><div class="rcd-wrap rcd-fact-grid">${featuredFacts.map(([label, value]) => `<div><span>${esc(label)}</span><b>${esc(value)}</b></div>`).join('')}</div></section>
<div class="rcd-wrap"><section class="rcd-key-finding"><span>关键发现</span><p>${esc(item.summary)}</p></section></div>
<div class="rcd-wrap rcd-body"><article class="rcd-article rc-article">${sections}</article></div>
<section class="rcd-related"><div class="rcd-wrap"><div class="rcd-related-head"><h2>相关研究</h2><a href="research-cases.html">查看全部案例 ${icon('arrow')}</a></div><div class="rcd-related-grid">${related}</div></div></section>
<section class="rcd-final"><div class="rcd-wrap"><span class="rcd-final-kicker">RUN THIS RESEARCH IN SOMA</span><h2>把这个研究换成你的问题。</h2><div class="rcd-actions"><a class="rcd-button rcd-button-primary" href="${attr(installerHref)}"${windowsInstallerAttributes}>下载 Soma ${icon('download')}</a><a class="rcd-button" href="research-cases.html">浏览其他案例</a></div></div></section>`
  })
}

function casesPage() {
  const domains = [...new Set(data.cases.map((item) => item.domain))]
  return layout({
    file: 'cases.html',
    active: 'cases.html',
    title: '研究案例 · Soma',
    description:
      '浏览 Soma 已经完整跑通的研究案例。每个案例都包含真实研究问题、公开数据来源、执行步骤、结果图与报告，可以复跑，也可以换成自己的研究。',
    body: `
<section class="page-hero cases-hero"><div class="wrap page-hero-grid"><div><span class="kicker">研究案例</span><h1>研究案例</h1><p>每个案例都来自一次真实运行。先从接近你的问题开始，再在 Soma 中获取并复跑。</p><div class="hero-metrics"><div><b>${data.cases.length}</b><span>个上架案例</span></div><div><b>${data.cases.filter((item) => item.verificationStatus === 'passed').length}</b><span>个已完成真实运行</span></div><div><b>${new Set(data.cases.map((item) => item.domain)).size}</b><span>个研究领域</span></div></div></div><figure class="case-visual-card"><img src="assets/visuals/neural-coral.webp" alt="橙粉色神经珊瑚形态的三维视觉，用于研究案例页面" width="1400" height="1077" loading="lazy" /><figcaption><span>已经跑通的研究</span><b>从问题、数据到结果，一套可以复跑的路径。</b></figcaption></figure></div></section>
<section class="section case-catalog-section"><div class="wrap">
  <div class="filter-bar" data-case-filter><div class="filter-row"><button class="filter-chip is-active" type="button" data-case-domain="all">全部 ${data.cases.length}</button>${domains.map((domain) => `<button class="filter-chip" type="button" data-case-domain="${attr(domain)}">${esc(domain)} ${data.cases.filter((item) => item.domain === domain).length}</button>`).join('')}</div></div>
  <div class="case-grid${data.cases.length === 2 ? ' case-grid-with-aside' : ''}">${data.cases.map(caseCard).join('')}${data.cases.length === 2 ? `<aside class="case-catalog-aside"><span class="kicker">案例</span><h2>每个案例都带着完整研究记录。</h2><ul><li><b>01</b><span>真实研究问题与公开数据来源</span></li><li><b>02</b><span>逐步执行记录与参数</span></li><li><b>03</b><span>结果图、报告和可复核材料</span></li><li><b>04</b><span>在 Soma 中打开后本地运行</span></li></ul><a class="text-link" href="${attr(installerHref)}"${windowsInstallerAttributes}>下载 Soma 打开案例 ${icon('arrow')}</a></aside>` : ''}</div>
  <div class="section-endnote"><span>只展示当前已上架案例；草稿、下架和撤回资产不会出现在这里。</span><span>当前 ${data.cases.length} 个已上架案例均可在这里查看完整研究内容。</span></div>
</div></section>
<section class="section section-tint"><div class="wrap"><div class="split-head">${sectionHead('怎么使用', '先看案例<br>再在 Soma 里跑。')}<p>案例不直接打包原始数据。开始运行时，Soma 会按清单从原始来源获取对应数据，所以下载轻，来源也仍然可查。</p></div><div class="steps-3"><div><span>01</span><h3>选一个接近的问题</h3><p>先看研究问题、数据来源、预计用时和已知限制，判断它和你的方向是否接近。</p></div><div><span>02</span><h3>看懂它怎么完成</h3><p>沿着步骤和结果图，看清数据怎样进入分析、结果又怎样变成报告。</p></div><div><span>03</span><h3>复跑，或者换成你的研究</h3><p>在 Soma 里打开案例，按原样跑一遍；也可以修改数据、参数或研究对象，继续做自己的问题。</p></div></div></div></section>
<section class="section section-cta"><div class="wrap cta-inner"><div><span class="kicker">下一步</span><h2>把接近你的案例<br>变成自己的研究。</h2></div><div class="cta-actions"><a class="btn btn-gold" href="${attr(installerHref)}"${windowsInstallerAttributes}>下载 Soma ${icon('arrow')}</a><a class="text-link" href="docs-cases.html">案例如何运行 ${icon('arrow')}</a></div></div></section>`
  })
}
function casePage(item, index) {
  const cover = item.figures[0]
  const uniqueSources = [...new Set(item.datasets.map((dataset) => dataset.source))]
  const deepLink = `soma://case/${encodeURIComponent(item.id)}?version=${encodeURIComponent(item.version)}`
  const accessLabel = (access) =>
    ({ public: '公开访问', registered: '需要注册', restricted: '受控访问' })[access] ?? '按来源要求'
  const datasetRows = item.datasets
    .map(
      (dataset) =>
        `<tr><td>${esc(dataset.name)}</td><td>${esc(dataset.source)}</td><td class="mono">${esc(dataset.accession || '—')}</td><td>${dataset.files} 个文件</td><td>${bytes(dataset.bytes)}</td><td>${esc(accessLabel(dataset.access))}</td></tr>`
    )
    .join('')
  const figureHtml = cover
    ? `<figure class="result-figure"><img src="${cover.file}" alt="${attr(cover.label)}" loading="lazy" /><figcaption>${esc(cover.label)}</figcaption></figure>${item.figures
        .slice(1)
        .map(
          (figure) =>
            `<figure class="result-figure"><img src="${figure.file}" alt="${attr(figure.label)}" loading="lazy" /><figcaption>${esc(figure.label)}</figcaption></figure>`
        )
        .join('')}`
    : `<div class="empty-state"><p>该案例当前没有独立结果图，研究结果以报告与结果文件形式交付。</p></div>`
  const variables = item.variables.length
    ? `<div class="variable-list">${item.variables.map((variable) => `<div><div><b>${esc(variable.label)}</b><span class="mono">默认 ${esc(String(variable.defaultValue))}</span></div><p>${esc(variable.description)}</p></div>`).join('')}</div>`
    : `<p class="muted-copy">这个案例用于核对登记结果，暂不开放分析参数修改。你可以复制项目，换一个研究问题继续。</p>`
  const limits = item.limits.length
    ? `<ul class="check-list">${item.limits.map((limit) => `<li>${esc(limit)}</li>`).join('')}</ul>`
    : `<p class="muted-copy">这个案例没有额外限制说明。研究结论仍受原始数据范围、方法假设与来源使用边界约束。</p>`
  const relatedCases = data.cases.filter((candidate) => candidate.id !== item.id).slice(0, 3)
  return layout({
    file: `case-${item.id}.html`,
    active: 'cases.html',
    bodyClass: 'case-detail-page',
    title: `${item.title} · Soma 研究案例`,
    description: item.summary,
    body: `
<nav class="breadcrumb wrap" aria-label="面包屑"><a href="cases.html">研究案例</a><span>/</span><span>${esc(item.title)}</span></nav>
<header class="case-hero case-detail-hero"><div class="wrap case-detail-copy">
  <div class="case-hero-tags"><span>${esc(item.domain)}</span><span>${difficultyLabel(item.difficulty)}</span><span>${item.estimatedMinutes} 分钟</span></div>
  <span class="case-number">案例 ${String(index + 1).padStart(2, '0')}</span>
  <h1>${breakableTitle(item.title)}</h1>
  <p class="case-hero-summary">${esc(item.summary)}</p>
  <div class="hero-actions"><a class="btn btn-ink" href="${attr(deepLink)}">在 Soma 中打开 ${icon('arrow')}</a><button class="btn btn-outline" type="button" data-copy="${attr(deepLink)}">${icon('copy')} 复制案例链接</button></div>
  <p class="hero-note">支持 ${platformSummary}（64 位）· 免费下载 · 无需配置模型 Key，按实际用量消耗点数</p>
</div><div class="wrap case-detail-poster">${casePoster(item, index, { large: true })}</div>
<div class="wrap case-facts"><div><span>运行状态</span><b>${item.verificationStatus === 'passed' ? '机器执行验证通过' : '正在复核'}</b></div><div><span>预计用时</span><b>${item.estimatedMinutes} 分钟</b></div><div><span>获取方式</span><b>免费获取</b></div><div><span>研究步骤</span><b>${item.stepCount} 步</b></div><div><span>数据与来源</span><b>${item.datasets.length} 个数据集 · ${uniqueSources.length} 个公开来源</b></div></div><p class="wrap case-verification-note">运行状态仅表示技术流程执行通过，不等同于独立科研复核。</p></header>
<section class="section section-tight-top"><div class="wrap case-content">
  <article class="article-main">
    <section id="case-question"><span class="kicker">研究问题</span><h2>${esc(item.question)}</h2><p class="section-lede">${esc(item.summary)}</p></section>
    <section id="case-data"><span class="kicker">数据来源</span><h2>这个研究用了哪些数据？</h2><p>${item.rawDataBundled ? '这个案例包含运行所需的原始数据文件。' : '案例不把原始数据直接塞进包里。开始运行时，Soma 会按下面的清单从公开来源获取固定版本，让来源、大小和内容都能对上。'}</p><div class="table-wrap"><table><thead><tr><th>数据</th><th>来源</th><th>编号</th><th>文件</th><th>下载量</th><th>访问方式</th></tr></thead><tbody>${datasetRows}</tbody></table></div><div class="data-summary"><div><b>${item.datasets.length}</b><span>个数据集</span></div><div><b>${item.dataFileCount}</b><span>个文件</span></div><div><b>${bytes(item.downloadBytes)}</b><span>需要下载</span></div><div><b>${uniqueSources.length}</b><span>个公开来源</span></div></div></section>
    <section id="case-steps"><span class="kicker">研究步骤</span><h2>研究分 ${item.stepCount} 步完成。</h2><ol class="timeline">${item.steps.map((step) => `<li><div class="timeline-num">${String(step.index).padStart(2, '0')}</div><div><h3>${esc(step.label)}</h3><p>${esc(step.success)}</p>${step.minutes ? `<span class="step-time">约 ${step.minutes} 分钟</span>` : ''}</div></li>`).join('')}</ol></section>
    <section id="case-verification"><span class="kicker">运行记录</span><h2>这些结果，来自一次真实运行。</h2><p class="section-lede">机器执行验证仅表示技术流程与证据文件通过检查，不等同于独立科研复核。</p><div class="verification-grid"><div><span>运行结果</span><b>${item.verificationStatus === 'passed' ? '完成' : '待复核'}</b></div><div><span>完成时间</span><b>${esc(formatDate(item.verifiedAt))}</b></div><div><span>研究步骤</span><b>${item.stepCount} 步</b></div><div><span>数据来源</span><b>${uniqueSources.length} 个</b></div></div><details class="tech-details"><summary>查看运行编号与技术记录</summary><div class="tech-details-body"><div><span>运行编号</span><code>${esc(item.runId ?? '—')}</code></div><div><span>案例版本</span><code>${esc(item.version)}</code></div><div><span>记录方式</span><code>${esc(item.verificationMode)}</code></div><div><span>来源许可</span><code>${esc(item.licenseLabel)}</code></div></div></details></section>
    <section id="case-results"><span class="kicker">结果</span><h2>结果长什么样？</h2><div class="figure-stack">${figureHtml}</div></section>
    <section><span class="kicker">继续研究</span><h2>想换成自己的问题？</h2><p class="section-lede">可以调整下面的关键变量。改动后，Soma 会只重跑受影响的步骤，不必从第一行数据重新开始。</p>${variables}</section>
    <section id="case-limits"><span class="kicker">研究边界</span><h2>这个结论能走到哪里？</h2>${limits}</section>
  </article>
  <aside class="article-aside"><div class="aside-sticky"><span class="kicker">案例导航</span><a href="#case-question">研究问题</a><a href="#case-data">数据来源</a><a href="#case-steps">研究步骤</a><a href="#case-verification">运行记录</a><a href="#case-results">结果</a><a href="#case-limits">研究边界</a><div class="aside-card"><span>案例编号</span><code>${esc(item.id)}</code><span>获取方式</span><code>免费获取</code></div><a class="text-link" href="docs-cases.html">了解案例怎样工作 ${icon('arrow')}</a></div></aside>
</div></section>
<section class="section section-tint"><div class="wrap"><div class="split-head">${sectionHead('相关研究', '沿着相近的问题<br>继续往下看。')}<p>这些案例使用相似的数据、方法或研究领域。先看完整过程，再决定哪一个更接近你的问题。</p></div>${relatedCases.length ? `<div class="${caseGridClass(relatedCases)}">${relatedCases.map(caseCard).join('')}</div>` : '<p class="muted-copy">当前没有其他已上架案例。</p>'}</div></section>
<section class="section section-cta"><div class="wrap cta-inner"><div><span class="kicker">下一步</span><h2>把这个案例<br>变成你自己的研究。</h2></div><div class="cta-actions"><a class="btn btn-gold" href="${attr(installerHref)}"${windowsInstallerAttributes}>下载 Soma ${icon('arrow')}</a><a class="text-link" href="cases.html">返回案例库 ${icon('arrow')}</a></div></div></section>`
  })
}

function skillsPage() {
  const skillData = webSkillCatalog.map((skill) => {
    const distribution = skillDistributionById.get(skill.id)
    if (!distribution) throw new Error(`Missing skill distribution for ${skill.id}`)
    return {
      id: skill.id,
      name: skill.name,
      description: skill.description,
      category: skill.category,
      group: skill.group,
      availability: skill.availability,
      preinstalled: skill.preinstalled,
      detailHref: skill.detailFile,
      downloadHref: distribution.href,
      downloadName: distribution.archiveName,
      downloadBytes: distribution.bytes,
      sourceLabel: skillSourceLabel(skill.source)
    }
  })
  const skillCategories = [
    ['all', '全部', skillData.length],
    ...['测序与组学', '临床与转化', '专题与通用', '结构、药物与设计', '证据与传播'].map(
      (category) => [
        category,
        category,
        skillData.filter((skill) => skill.category === category).length
      ]
    )
  ]
  const embeddedSkillData = JSON.stringify(skillData).replaceAll('<', '\\u003c')
  write('assets/skill-catalog.json', embeddedSkillData)
  return layout({
    file: 'skills.html',
    active: 'skills.html',
    bodyClass: 'skills-page market-page skills-aipoch',
    title: '科研技能库 · Soma',
    description: `浏览并下载 Soma 的 ${number(marketplaceCounts.totalSkills)} 项生命医学科研技能，覆盖 ${marketplaceCounts.skillGroups} 个研究方向。每项技能都有独立说明页、安装包、文件清单与授权信息。`,
    shareImage: 'assets/screenshots/skills-1440.webp',
    shareImageAlt: 'Soma 科研技能库界面',
    postStyles: `<link rel="stylesheet" href="assets/skills-aipoch.css?v=${ASSET_VERSION}" />`,
    extraScript: `<script src="assets/skills-aipoch.js?v=${ASSET_VERSION}" defer></script>`,
    body: `
<section class="sa-hero">
  <div class="sa-wrap">
    <div class="sa-hero-copy">
      <h1>Skills</h1>
      <p class="sa-hero-description">浏览 Soma 的生命医学科研技能，覆盖文献证据、研究设计、数据分析、学术写作与专题研究。每项技能都有独立说明页和可下载安装包，并公开文件清单、来源与授权边界。</p>
      <div class="sa-hero-stats">
        <div class="sa-stat"><b>${number(marketplaceCounts.totalSkills)}</b><span>可用技能</span></div>
        <div class="sa-stat"><b>${marketplaceCounts.skillGroups}</b><span>研究方向</span></div>
        <div class="sa-stat"><b>${number(marketplaceCounts.installableSkills)}</b><span>可下载安装</span></div>
      </div>
    </div>
  </div>
</section>

<section class="sa-catalog">
  <div class="sa-wrap">
    <div class="sa-toolbar">
      <div class="sa-filter-row" role="group" aria-label="按研究方向筛选技能">
        ${skillCategories.map(([value, label], index) => `<button class="sa-filter" type="button" data-skill-filter="${attr(value)}" aria-pressed="${index === 0 ? 'true' : 'false'}">${esc(label)}</button>`).join('')}
      </div>
      <div class="sa-search-wrap">
        <div class="sa-search-summary"><span>显示 <b data-skill-visible-count>${number(marketplaceCounts.totalSkills)}</b> 项</span><span>按任务或方向搜索</span></div>
        ${icon('search').replace('class="icon"', 'class="icon sa-search-icon"')}
        <input class="sa-search" type="search" placeholder="搜索技能..." aria-label="搜索技能" data-skill-search />
      </div>
    </div>
    <div class="sa-grid" data-skill-catalog data-installer-href="${attr(installerHref)}" data-installer-direct="${windowsInstallerAttributes ? 'true' : 'false'}" aria-live="polite"></div>
    <p class="sa-empty" data-skill-empty hidden>没有找到匹配的技能。换一个关键词或研究方向再试。</p>
    <div class="sa-load-wrap"><button class="sa-load-more" type="button" data-skill-load-more>加载更多技能</button></div>
  </div>
</section>
`
  })
}

function skillDetailPage(skill) {
  const distribution = skillDistributionById.get(skill.id)
  if (!distribution) throw new Error(`Missing skill distribution for ${skill.id}`)
  const rawSkillSource = readFileSync(join(REPO_ROOT, skill.packagePath, 'SKILL.md'), 'utf8')
  const skillSource =
    skill.id === 'customize'
      ? rawSkillSource
          .replaceAll('科研专家', '研究工作流')
          .replaceAll('专家', '工作流')
          .replaceAll('Specialist', 'workflow')
      : rawSkillSource
  const markdown = renderSkillMarkdown(skillSource)
  const related = webSkillCatalog
    .filter((candidate) => candidate.id !== skill.id && candidate.groupId === skill.groupId)
    .slice(0, 3)
  const fileRows = distribution.files
    .map((file) => {
      const segments = file.path.split('/')
      const filename = segments.pop()
      const directory = segments.join('/')
      const depth = segments.length
      const depthClass = Math.min(depth, 6)
      return `<li class="si-file-depth-${depthClass}" data-depth="${depth}" title="${attr(file.path)}"><span class="si-file-name">${directory ? `<span class="si-file-dir">${esc(directory)}/</span>` : ''}${esc(filename)}</span><span class="si-file-size">${bytes(file.bytes)}</span></li>`
    })
    .join('')
  const examples = skill.examples.length
    ? `<ul class="si-example-list">${skill.examples.map((example) => `<li>${esc(example)}</li>`).join('')}</ul>`
    : ''
  const relatedCards = related
    .map(
      (item) => `<a class="si-related-card" href="${item.detailFile}">
  <span>${esc(item.group)}</span>
  <h3>${esc(item.name)}</h3>
  <p>${esc(item.description)}</p>
  <b>查看技能 ${icon('arrow')}</b>
</a>`
    )
    .join('')
  return layout({
    file: skill.detailFile,
    active: 'skills.html',
    bodyClass: 'skill-detail-page skill-detail-aipoch',
    title: `${skill.name} · Soma 科研技能`,
    description: skill.description,
    shareImage: 'assets/screenshots/skills-1440.webp',
    shareImageAlt: `Soma 科研技能库中的${skill.name}技能`,
    breadcrumbTitle: skill.name,
    postStyles: `<link rel="stylesheet" href="assets/skill-detail-aipoch.css?v=${SKILL_DETAIL_ASSET_VERSION}" />`,
    body: `
<section class="si-hero">
  <div class="si-wrap">
    <a class="si-back" href="skills.html">${icon('arrow')} 科研技能库</a>
    <div class="si-hero-grid">
      <div class="si-hero-copy">
        <div class="si-overline"><span>${esc(skill.category)}</span><span>${esc(skill.catalogNumber)}</span></div>
        <h1>${esc(skill.name)}</h1>
        <p class="si-description">${esc(skill.description)}</p>
        <div class="si-actions">
          <a class="si-button si-button-primary" href="${attr(distribution.href)}" download="${attr(distribution.archiveName)}" data-skill-download="${attr(skill.id)}">${icon('download')} 下载技能包</a>
          <a class="si-button si-button-secondary" href="${attr(installerHref)}"${windowsInstallerAttributes}>在 Soma 中安装</a>
        </div>
        <p class="si-action-note">下载包 ${esc(distribution.archiveName)}，下载后由 Soma 检查目录、依赖与权限。</p>
      </div>
      <aside class="si-package" aria-label="技能包文件">
        <div class="si-package-head"><span class="si-window-dots"><i></i><i></i><i></i></span><span>FILES</span></div>
        <div class="si-package-title">${icon('folder')}<span>${esc(skill.id)}/</span></div>
        <ul class="si-file-list" tabindex="0" aria-label="技能包文件列表">${fileRows}</ul>
        <div class="si-package-foot"><span>${distribution.files.length} 个文件</span><span>${bytes(distribution.packageBytes)}</span></div>
      </aside>
    </div>
  </div>
</section>

<section class="si-facts">
  <div class="si-wrap si-fact-grid">
    <div><span>技能编号</span><b>${esc(skill.catalogNumber)}</b></div>
    <div><span>研究方向</span><b>${esc(skill.group)}</b></div>
    <div><span>技能包</span><b>${distribution.files.length} 个文件 · ${bytes(distribution.bytes)}</b></div>
    <div><span>来源 / 授权</span><b>${esc(skillSourceLabel(skill.source))} · ${esc(skill.upstreamLicense || '按技能包说明')}</b></div>
  </div>
</section>

<div class="si-wrap si-layout">
  <article class="si-article">
    <section id="overview" class="si-section">
      <span class="si-section-label">技能说明</span>
      <h2>这个技能解决什么问题？</h2>
      <p class="si-lead">${esc(skill.description)}</p>
      ${examples ? `<div class="si-example-block"><h3>典型任务</h3>${examples}</div>` : ''}
      ${skill.englishDescription ? `<details class="si-english"><summary>查看英文方法说明</summary><p>${esc(skill.englishDescription)}</p></details>` : ''}
    </section>
    <section id="install" class="si-section">
      <span class="si-section-label">安装</span>
      <h2>下载后放进 Soma。</h2>
      <ol class="si-install-steps">
        <li><b>01</b><div><h3>下载技能包</h3><p>下载 ${esc(distribution.archiveName)}，保留技能目录中的 SKILL.md 与配套文件。</p></div></li>
        <li><b>02</b><div><h3>在 Soma 中导入</h3><p>把技能包附加到 Soma 对话或本地技能库，由 Soma 检查目录、依赖与权限。</p></div></li>
        <li><b>03</b><div><h3>加入研究项目</h3><p>选择技能后，所需输入、运行文件与结果记录会进入当前研究。</p></div></li>
      </ol>
      <div class="si-download-strip"><div><span>单独下载</span><b>${esc(distribution.archiveName)}</b><small>${bytes(distribution.bytes)}</small></div><a href="${attr(distribution.href)}" download="${attr(distribution.archiveName)}">${icon('download')} 下载</a></div>
    </section>
    <section id="documentation" class="si-section si-documentation">
      <span class="si-section-label">完整说明</span>
      <h2>${esc(skill.name)}</h2>
      <div class="si-markdown">${markdown}</div>
    </section>
  </article>
  <aside class="si-sidebar">
    <div class="si-sidebar-sticky">
      <span class="si-side-label">本页目录</span>
      <nav aria-label="技能详情目录"><a href="#overview">技能说明</a><a href="#install">安装</a><a href="#documentation">完整说明</a><a href="#metadata">技术信息</a></nav>
      <div id="metadata" class="si-meta-card">
        <span>下载包</span><code>${esc(distribution.archiveName)}</code>
        <span>源目录</span><code>${esc(skill.packagePath)}</code>
        <span>来源哈希</span><code>${esc(skill.sourceHash.slice(0, 16))}…</code>
        <span>授权边界</span><code>${esc(skill.rightsBasis || '未标注')}</code>
      </div>
      <p class="si-evidence-note">下载包可用表示技能文件已经生成。实际执行仍以 Soma 内的依赖检查、数据权限和项目运行结果为准。</p>
    </div>
  </aside>
</div>

${related.length ? `<section class="si-related"><div class="si-wrap"><div class="si-related-head"><h2>同一方向的其他技能</h2><a href="skills.html">浏览全部 ${number(marketplaceCounts.totalSkills)} 项 ${icon('arrow')}</a></div><div class="si-related-grid">${relatedCards}</div></div></section>` : ''}
`
  })
}

function connectorsPage() {
  const featuredDatabaseNames = new Set(curatedDatabaseNames)
  const orderedDatabaseSources = [
    ...curatedDatabaseSources,
    ...data.databaseSources.filter((source) => !featuredDatabaseNames.has(source.name))
  ]
  const databaseCatalog = orderedDatabaseSources.map((source) => ({
    id: source.id,
    name: source.name,
    englishName: source.englishName,
    categoryLabel: source.categoryLabel,
    domainId: source.domainId,
    resourceType: source.resourceType,
    accessMode: source.accessMode,
    accessState: source.accessState,
    dataLevel: source.dataLevel,
    officialHome: source.officialHome,
    summary: source.summary,
    monogram: source.monogram
  }))
  write('assets/database-catalog.json', JSON.stringify(databaseCatalog))
  const databaseCard = (source) => {
    const officialHome = /^https?:\/\//u.test(source.officialHome ?? '')
      ? source.officialHome
      : null
    const content = `<div class="db-card-top"><span class="db-monogram">${esc(source.monogram || [...source.name].slice(0, 2).join(''))}</span><span class="db-card-domain">${esc(source.categoryLabel)}</span></div><h2>${esc(source.name)}</h2><span class="db-card-english">${esc(source.englishName)}</span><p>${esc(source.resourceType)}</p><div class="db-card-meta"><span data-access="${attr(source.accessState)}">${esc(databaseAccessLabel(source.accessState))}</span><span>${esc(source.dataLevel)}</span></div><div class="db-card-foot"><span>${esc(source.accessMode)}</span>${icon('arrow')}</div>`
    return officialHome
      ? `<a class="db-card" href="${attr(officialHome)}" target="_blank" rel="noopener noreferrer" aria-label="打开 ${attr(source.name)} 官方来源">${content}</a>`
      : `<article class="db-card">${content}</article>`
  }
  return layout({
    file: 'databases.html',
    active: 'databases.html',
    bodyClass: 'data-page market-page databases-aipoch',
    title: '科研数据 · Soma',
    description: `浏览 Soma 的 ${data.databaseSourceCounts.sources} 个科研数据来源与 ${data.connectorCounts.catalog} 条接入路径。按 ${data.databaseSourceCounts.categories} 个研究领域搜索，核对访问条件、账号要求、数据层级与官方入口。`,
    shareImage: 'assets/visuals/protein-crystal.webp',
    shareImageAlt: 'Soma 科研数据来源目录',
    postStyles: `<link rel="stylesheet" href="assets/databases-aipoch.css?v=${ASSET_VERSION}" />`,
    extraScript: `<script src="assets/database-aipoch.js?v=${ASSET_VERSION}" defer></script>`,
    body: `
<section class="db-hero">
  <div class="db-wrap">
    <div class="db-hero-copy">
      <h1>科研数据</h1>
      <p class="db-hero-description">浏览 Soma 连接的公共数据库、知识库与研究数据仓储。每个来源都说明研究领域、访问条件、数据层级与接入方式，取数前先知道哪些可直接使用，哪些需要账号、申请或商业许可。</p>
      <div class="db-hero-stats" aria-label="科研数据目录概况">
        <div class="db-hero-stat"><b>${number(data.databaseSourceCounts.sources)}</b><span>数据来源</span></div>
        <div class="db-hero-stat"><b>${number(data.connectorCounts.catalog)}</b><span>接入路径</span></div>
        <div class="db-hero-stat"><b>${data.databaseSourceCounts.categories}</b><span>研究领域</span></div>
      </div>
    </div>
  </div>
</section>

<section class="db-catalog">
  <div class="db-wrap">
    <div class="db-toolbar">
      <div class="db-filter-row" role="group" aria-label="按研究领域筛选数据来源">
        <button class="db-filter" type="button" data-database-domain="all" aria-pressed="true">全部</button>
        ${data.databaseSourceDomains.map((domain) => `<button class="db-filter" type="button" data-database-domain="${attr(domain.id)}" aria-pressed="false">${esc(domain.label)}</button>`).join('')}
      </div>
      <div class="db-toolbox">
        <div class="db-toolbox-summary"><span>显示 <b data-database-visible-count>${number(data.databaseSourceCounts.sources)}</b> 个来源</span><span>共 ${number(data.databaseSourceCounts.sources)} 个</span></div>
        <div class="db-search-row">
          <div class="db-search-wrap">
            ${icon('search').replace('class="icon"', 'class="icon db-search-icon"')}
            <input class="db-search" type="search" placeholder="搜索数据库..." aria-label="搜索数据库" data-database-search />
          </div>
          <select class="db-select" aria-label="按访问条件筛选" data-database-access>
            <option value="all">全部访问</option>
            <option value="direct">公开直取</option>
            <option value="login">需要账号</option>
            <option value="application">申请后使用</option>
            <option value="paid">订阅或付费</option>
            <option value="directory">官方入口</option>
          </select>
        </div>
      </div>
    </div>
    <div class="db-grid" data-database-catalog aria-live="polite">${databaseCatalog.slice(0, 24).map(databaseCard).join('')}</div>
    <p class="db-empty" data-database-empty hidden>没有找到匹配的数据来源。换一个关键词、研究领域或访问条件再试。</p>
    <div class="db-load-wrap"><button class="db-load-more" type="button" data-database-load-more>加载更多来源</button></div>
    <p class="db-note">来源数量统计来自 Soma 的数据库来源清单；接入路径是另一层统计，两者不应互换。</p>
  </div>
</section>
`
  })
}

function tutorialsPage() {
  const tracks = [
    {
      number: '01',
      href: 'tutorial-first-research.html',
      title: 'Soma 入门',
      summary: '从安装、登录到新建第一个研究，理解项目、技能市场、数据连接和结果之间的关系。',
      duration: '15 分钟',
      level: '零基础',
      lessons: ['安装与首次启动', '手机号登录与托管模型', '新建研究并加入资源', '看懂运行结果'],
      outcome: '完成一次可回看的只读研究'
    },
    {
      number: '02',
      href: 'tutorial-public-data.html',
      title: '公共数据挖掘',
      summary:
        '从 GEO、NHANES、ClinicalTrials.gov 等公开来源提出可回答的问题，完成取数、质控和分析。',
      duration: '35 分钟',
      level: '入门',
      lessons: [
        '如何判断数据能否回答问题',
        '公共数据来源与版本',
        '质控与缺失值',
        '从结果走向可复核结论'
      ],
      outcome: '把公开数据整理成可检查的分析记录'
    },
    {
      number: '03',
      href: 'tutorial-bioinformatics.html',
      title: '生信分析',
      summary: '围绕转录组、差异表达、富集与生存分析，建立一条可以回查和复跑的分析路径。',
      duration: '45 分钟',
      level: '入门到进阶',
      lessons: ['表达矩阵与样本设计', '差异表达分析', '通路与富集', '可视化与报告'],
      outcome: '读懂每一步分析在回答什么问题'
    },
    {
      number: '04',
      href: 'tutorial-evidence-writing.html',
      title: '结果复核与写作',
      summary: '把执行记录、图表和证据边界组织成研究材料，避免把技术输出直接写成科学结论。',
      duration: '30 分钟',
      level: '进阶',
      lessons: ['核对运行与数据来源', '结果图和图注', '方法与限制', '研究报告结构'],
      outcome: '写出一段能被复核的方法与结果'
    },
    {
      number: '05',
      href: 'tutorial-account-points.html',
      title: '账号、模型与点数',
      summary:
        '理解手机号登录、托管模型、思考强度、点数预留与结算，避免把账号问题和模型问题混在一起。',
      duration: '20 分钟',
      level: '入门',
      lessons: ['登录与设备状态', '选择托管模型', '点数怎样预留和结算', '邀请与活动奖励'],
      outcome: '能独立核对一次模型调用和点数变化'
    },
    {
      number: '06',
      href: 'tutorial-troubleshooting.html',
      title: '遇到问题怎么排查',
      summary: '按登录、环境、模型、来源权限和文件下载分层排查，保留现场记录，避免反复重试。',
      duration: '20 分钟',
      level: '入门到进阶',
      lessons: [
        '先判断问题在哪一层',
        '用最小任务复现',
        '保留错误与运行记录',
        '升级到人工支持前要准备什么'
      ],
      outcome: '得到一份可复现、可交接的故障记录'
    }
  ]
  const totalMinutes = tracks.reduce((sum, track) => sum + Number.parseInt(track.duration, 10), 0)
  return layout({
    file: 'tutorials.html',
    active: 'tutorials.html',
    bodyClass: 'tutorials-page editorial-aipoch',
    extraStyles: `<link rel="stylesheet" href="assets/research-cases.css?v=${ASSET_VERSION}" />`,
    postStyles: `<link rel="stylesheet" href="assets/editorial-aipoch.css?v=${ASSET_VERSION}" />`,
    title: '教程 · Soma',
    description:
      'Soma 教程中心：六篇图文课程，覆盖首次研究、公共数据挖掘、生信分析、结果复核写作、账号点数和故障排查。',
    body: `
<section class="page-hero tutorials-hero"><div class="wrap page-hero-grid"><div><span class="kicker">学习路径</span><h1>第一次做研究<br>先跟着走一遍。</h1><p>6 条路径对应真实任务：从第一次上手，到公共数据、生信分析、结果复核和故障排查。每条都写清先做什么、看到什么算通过、卡住时查哪里。</p><div class="hero-metrics"><div><b>${tracks.length}</b><span>条学习路径</span></div><div><b>${totalMinutes}</b><span>分钟总时长</span></div></div></div><div class="page-hero-art">${tutorialIndexArt(tracks)}</div></div></section>
<section class="section section-tight-top"><div class="wrap"><div class="truth-note"><strong>从第一篇开始，不必先学完所有工具</strong><p>这六篇课程可以按顺序阅读，也可以直接跳到当前任务。每篇都给出研究目标、操作步骤、应该检查的结果和常见误区；产品界面与能力仍以当前安装版本为准。</p></div><div class="tutorial-grid">${tracks
      .map(
        (track) =>
          `<a class="tutorial-card" href="${track.href}"><span class="tutorial-number">${track.number}</span><h2>${esc(track.title)}</h2><div class="tutorial-card-meta"><span>${esc(track.duration)}</span><span>${esc(track.level)}</span></div><p>${esc(track.summary)}</p><ol>${track.lessons.map((lesson) => `<li>${esc(lesson)}</li>`).join('')}</ol><div class="tutorial-outcome"><span>学完会得到</span><b>${esc(track.outcome)}</b></div><span class="tutorial-status">开始阅读 ${icon('arrow')}</span></a>`
      )
      .join('')}</div></div></section>
<section class="section section-tint"><div class="wrap"><div class="split-head">${sectionHead('需要查具体功能？', '方法看教程<br>细节查文档。')}<p>安装、登录、科研引擎、托管模型、点数和故障处理的完整说明都在使用指南里。</p></div><div class="cta-actions"><a class="btn btn-ink" href="docs.html">打开使用文档 ${icon('arrow')}</a><a class="text-link" href="docs-results.html">看懂结果与记录 ${icon('arrow')}</a></div></div></section>`
  })
}

function tutorialDetailPage({
  file,
  title,
  description,
  kicker,
  heading,
  lead,
  duration,
  level,
  brief,
  sections
}) {
  const toc = sections
    .map(
      ([id, label], index) =>
        `<a href="#${id}"><span>${String(index + 1).padStart(2, '0')}</span>${esc(label)}</a>`
    )
    .join('')
  const article = sections
    .map(
      ([id, label, content], index) =>
        `<section class="tutorial-section" id="${id}"><span class="tutorial-section-index">${String(index + 1).padStart(2, '0')}</span><h2>${esc(label)}</h2>${content}</section>`
    )
    .join('')
  const briefMarkup = brief
    ? `<div class="doc-table"><div><b>本课目标</b><span>${esc(brief.goal)}</span></div><div><b>开始前准备</b><span>${brief.prerequisites.map(esc).join('；')}</span></div><div><b>完成后交付</b><span>${esc(brief.deliverable)}</span></div><div><b>失败时先检查</b><span>${brief.failureChecks.map(esc).join('；')}</span></div></div>
<div class="tutorial-prompt"><span>本课第一个可复制提示词</span><code>${esc(brief.prompt)}</code></div>`
    : ''
  return layout({
    file,
    active: 'tutorials.html',
    bodyClass: 'tutorial-detail-page editorial-aipoch',
    title: `${title} · Soma 教程`,
    description,
    breadcrumbTitle: title,
    postStyles: `<link rel="stylesheet" href="assets/editorial-aipoch.css?v=${ASSET_VERSION}" />`,
    body: `
<section class="tutorial-detail-hero"><div class="wrap tutorial-detail-hero-grid"><div class="tutorial-detail-copy"><a class="tutorial-back" href="tutorials.html">${icon('arrow')} 返回教程中心</a><span class="kicker">${esc(kicker)}</span><h1>${heading}</h1><p>${lead}</p></div><div class="tutorial-detail-meta"><div><span>预计用时</span><b>${esc(duration)}</b></div><div><span>难度</span><b>${esc(level)}</b></div><div><span>课程形式</span><b>步骤 + 图示 + 检查表</b></div></div></div></section>
<div class="wrap tutorial-detail-layout"><aside class="tutorial-toc" aria-label="课程目录"><span>本页目录</span>${toc}</aside><article class="tutorial-article">${briefMarkup}${article}<div class="tutorial-next"><span class="kicker">继续学习</span><h2>把方法放进一次真实研究。</h2><p>读完不等于跑通。回到 Soma 新建一个只读小任务，按本页检查表确认数据、步骤和结果都能回看。</p><div class="cta-actions"><a class="btn btn-ink" href="${attr(installerHref)}"${windowsInstallerAttributes}>获取 Soma ${icon('arrow')}</a><a class="text-link" href="tutorials.html">查看其他课程 ${icon('arrow')}</a></div></div></article></div>`
  })
}

function tutorialFirstResearch() {
  return tutorialDetailPage({
    file: 'tutorial-first-research.html',
    title: '第一次在 Soma 里完成研究',
    description: '从安装、手机号登录到新建第一个只读研究，学会确认数据来源、执行步骤与运行记录。',
    kicker: '路径 01 / SOMA 入门',
    heading: '第一次研究<br>先把一条链路跑通。',
    lead: '不要一上来就做复杂分析。先用一个只读、可核对的公开来源问题，确认登录、模型、数据库、执行过程和结果文件都正常。',
    duration: '15 分钟',
    level: '零基础',
    brief: {
      goal: '用一个只读 PubMed 检索任务，跑通登录、资源选择、执行记录和结果回看。',
      prerequisites: [
        'Windows 10/11 64 位 x64（Intel / AMD）',
        '从官网获取安装包并核对 SHA-256',
        '可接收短信验证码的手机号',
        '默认科研引擎已完成准备'
      ],
      deliverable: '一个包含研究问题、来源、检索条件、前 5 条结果和完整运行记录的 Soma 项目。',
      failureChecks: [
        '手机号是否可接收短信',
        '设置页默认科研引擎是否已就绪',
        '来源是否需要账号或额外权限',
        '结果是否来自可打开的真实文件'
      ],
      prompt:
        '请检索 PubMed 中最近 30 天关于“急性心衰 早期管理”的综述，列出检索式、命中数量、前 5 条记录和来源链接。只整理，不做临床判断。'
    },
    sections: [
      [
        'prepare',
        '先写清一个最小问题',
        `<p>最小问题要能被检查。例如：检索某个公开数据库中与指定主题相关的最新记录，列出检索条件、返回数量和来源链接，不写结论。</p>
<div class="tutorial-prompt"><span>可以直接这样问</span><code>请检索 PubMed 中最近 30 天关于“急性心衰 早期管理”的综述，列出检索式、命中数量、前 5 条记录和来源链接。只整理，不做临床判断。</code></div>
<div class="doc-table"><div><b>研究对象</b><span>疾病、人群、基因、药物或研究问题</span></div><div><b>数据来源</b><span>先选一个公开来源，避免同时混用多个口径</span></div><div><b>输出形式</b><span>表格、清单、报告或一个指定文件</span></div><div><b>不能越过的边界</b><span>只读、不写文件、不给临床建议或因果结论</span></div></div>`
      ],
      [
        'start',
        '安装、登录，确认默认环境',
        `<p>完成手机号和短信验证码登录后，Soma 会检查本机环境并在后台准备默认科研引擎。客户界面不会要求你选择包、读取安装日志或填写模型密钥。托管模型随账号使用。</p>
<div class="doc-table"><div><b>先浏览</b><span>技能市场和数据连接可以先看；发送消息或使用账号功能时再登录。</span></div><div><b>登录</b><span>手机号和短信验证码，不需要配置模型 API Key。</span></div><div><b>首次准备</b><span>Soma 检查本机环境，并在后台准备默认科研引擎。</span></div></div>
<ul class="check-list"><li>下载来源是 Soma 官网，文件名与版本页一致。</li><li>登录后完成了首次环境检查。</li><li>登录成功，账号页能看到当前点数。</li><li>设置页能看到默认科研引擎状态，未准备完成时不强行开长任务。</li></ul>`
      ],
      [
        'new-research',
        '新建研究并加入一个资源',
        `<p>在输入区写研究问题，用下方加号加入技能或数据库。第一次建议只加一个来源，避免问题、数据和方法同时变化。模型先保留默认值，权限选择逐步确认。</p>
<div class="doc-table"><div><b>研究问题</b><span>在输入区写清对象、数据和期望输出。</span></div><div><b>加入能力</b><span>在输入框下方加入技能、数据来源和模型，只在这次研究里生效。</span></div><div><b>第一次运行</b><span>只加一个来源，先确认权限和输出，再扩大范围。</span></div></div>
<div class="callout"><b>项目会长期收纳研究</b><p>第一次发送时，Soma 会把研究放进“我的研究”默认项目；从已有项目里新建，则直接归入该项目。会话负责一次连续研究，项目负责长期保存。</p></div>`
      ],
      [
        'observe',
        '边执行，边看中间结果',
        `<p>执行开始后，重点看三类信息：实际调用了什么来源、每一步是否真的完成、结果文件是否出现。遇到写入文件、调用外部服务或大规模下载时，逐步确认模式会先停下来问你。</p>
<div class="doc-table"><div><b>来源</b><span>数据库名称、检索条件、数据集编号或链接</span></div><div><b>步骤</b><span>已完成、失败、等待确认，以及是否产生可打开的文件</span></div><div><b>结果</b><span>表格或图表能否打开，内容是否与问题对应</span></div><div><b>边界</b><span>模型有没有把整理结果写成未经验证的结论</span></div></div>
${evidenceMap('每个结果都应能回到对应文件、执行步骤和数据来源；只看见一段结论，不算完成核对。')}`
      ],
      [
        'finish',
        '结束时留下可继续的材料',
        `<p>一个合格的最小研究至少留下：研究问题、使用来源、执行记录和一项可打开的结果。若任务失败，保留现场并记录错误类型，不要用“已经完成”替代真实状态。</p>
<ol class="doc-steps"><li><b>能回到来源。</b><span>打开链接或数据编号，确认确实是本次使用的版本。</span></li><li><b>能回到步骤。</b><span>执行记录里能看到关键动作和中间输出。</span></li><li><b>能继续修改。</b><span>下一轮可以换一个来源、缩窄问题或增加一个分析技能。</span></li></ol>
<div class="callout"><b>下一步</b><p>最小链路跑通后，再换一个数据来源或分析技能，确认新结果仍然能回到来源、步骤和结果文件。</p></div>`
      ]
    ]
  })
}

function tutorialPublicData() {
  return tutorialDetailPage({
    file: 'tutorial-public-data.html',
    title: '公共数据挖掘：从问题到可复核结论',
    description:
      '以 GEO、NHANES、ClinicalTrials.gov 和 PubMed 为例，学习公共数据来源选择、版本、质控、分析与结论边界。',
    kicker: '路径 02 / 公共数据挖掘',
    heading: '公开数据很多<br>能回答问题的没有那么多。',
    lead: '公共数据挖掘先要证明这份数据能回答当前问题，再把版本、质控、缺失和分析步骤完整留下。下载速度放在后面。',
    duration: '35 分钟',
    level: '入门',
    brief: {
      goal: '把一句模糊的公共数据想法，改写成有来源、有变量、有边界、可被检查的研究问题。',
      prerequisites: [
        '已完成第一次 Soma 研究',
        '知道目标数据库的名称或数据集编号',
        '准备好记录版本、纳排标准和缺失处理规则'
      ],
      deliverable: '一份问题定义、数据来源与版本、样本纳排、质控结果、分析记录和证据边界说明。',
      failureChecks: [
        '关键变量是否真的存在',
        '样本量与时间范围是否足够',
        '权重、批次或平台信息是否遗漏',
        '结论是否超过观察性数据能支持的范围'
      ],
      prompt:
        '在 [人群/样本] 中，[暴露或分组] 与 [主要结局] 是否相关？控制 [关键混杂]；数据来源限定为 [数据库/数据集编号]；输出效应量、置信区间、样本量、纳排标准和运行记录。'
    },
    sections: [
      [
        'question',
        '先把问题变成可检验的句子',
        `<p>把“研究某个病”改写为“在某个人群或样本中，比较暴露/分组与某个结局的关系，并说明时间范围和混杂因素”。问题越具体，越容易判断数据是否够用。</p>
<div class="tutorial-prompt"><span>问题模板</span><code>在 [人群/样本] 中，[暴露或分组] 与 [主要结局] 是否相关？需要控制 [关键混杂]；数据来源限定为 [数据库/数据集编号]；输出关联估计、置信区间、样本量和分析记录。</code></div>
<div class="callout warning"><b>先排除不可能</b><p>如果数据没有关键变量、样本量不足、随访时间不够，或者结局定义与你的问题不一致，再复杂的模型也不能补救。此时先停下来，换问题或换数据。</p></div>`
      ],
      [
        'source',
        '按问题选来源',
        `<p>Soma 已接入文献、临床试验、基因组、组学、结构和通用研究来源。能选到某个数据库，不代表你已有访问权限，也不代表它适合当前研究设计。</p>
<div class="doc-table"><div><b>PubMed</b><span>适合文献检索、背景问题和方法线索；不直接提供患者级分析数据。</span></div><div><b>ClinicalTrials.gov</b><span>适合查注册试验、设计、终点、状态和结果；注册记录不等于完整原始数据。</span></div><div><b>GEO</b><span>适合公开表达数据与部分组学数据；必须核对样本分组、平台、批次和版本。</span></div><div><b>NHANES</b><span>适合横断面调查与复杂抽样分析；要按周期、权重和变量定义处理。</span></div></div>
<div class="doc-table"><div><b>选来源</b><span>按研究问题选择 GEO、TCGA、NHANES 等来源；访问要求由来源方决定。</span></div><div><b>看权限</b><span>公开直取、需要账号、申请后使用和订阅付费会分开提示。</span></div><div><b>留记录</b><span>数据集编号、检索条件、下载时间和文件位置进入研究记录。</span></div></div>
<div class="doc-table"><div><b>选方法</b><span>从技能市场选择与设计匹配的分析技能。</span></div><div><b>依赖技能</b><span>安装技能时，依赖项随包准备，本地状态变为已下载。</span></div><div><b>数据边界</b><span>技能只说明怎么做；真实数据仍来自数据库、公开下载或本地文件。</span></div></div>`
      ],
      [
        'version',
        '固定数据版本与获取范围',
        `<p>同一数据集可能有多个版本、补充文件和修订记录。记录数据集编号、版本日期、下载文件、样本或记录范围，以及任何筛选条件。不要让“最新版”成为一个无法复现的模糊描述。</p>
<ul class="check-list"><li>数据集编号和来源链接写清楚。</li><li>版本、下载日期和文件大小可回查。</li><li>纳排标准与最终样本量一致。</li><li>分析只使用声明过的变量和分组。</li><li>第三方许可或访问限制已经确认。</li></ul>`
      ],
      [
        'quality',
        '质控通过，分析才能继续',
        `<p>先看缺失、异常、批次、重复样本和分组不平衡，再看分布和敏感性。对于调查数据，还要确认权重、分层和设计变量；对于组学数据，还要检查平台、注释版本和样本对应关系。</p>
<div class="doc-table"><div><b>缺失</b><span>缺失比例、缺失机制和是否影响关键结局</span></div><div><b>异常</b><span>超出范围、单位错误、重复记录和不可能值</span></div><div><b>批次</b><span>处理时间、平台、中心或测序批次是否与分组混杂</span></div><div><b>敏感性</b><span>排除异常或改变合理假设后，主要结果是否还成立</span></div></div>`
      ],
      [
        'analysis',
        '把分析和问题一一对应',
        `<p>描述性统计回答样本是什么，关联分析回答变量之间是否一起变化，预测模型回答能否用于新样本，因果方法还要求识别假设。不要用同一种回归替代所有问题。</p>
<ol class="doc-steps"><li><b>先描述样本。</b><span>分组、基线特征、缺失和主要结局分布。</span></li><li><b>再估关联。</b><span>同时报告效应量、置信区间、样本量和 p 值。</span></li><li><b>做敏感性分析。</b><span>换合理定义、排除异常或调整关键混杂后复核。</span></li><li><b>保留运行记录。</b><span>参数、版本、失败尝试和最终结果都能回到原处。</span></li></ol>`
      ],
      [
        'conclusion',
        '把结论留在证据允许的范围内',
        `<p>公开数据往往只能支持关联、描述或假设生成。要写因果结论，必须额外满足设计、时间和混杂控制等条件。数据库中的字段定义、模型预测和统计关联，都要与临床事实分开。</p>
<div class="callout"><b>一个可复核的结尾</b><p>“在本次纳入的 X 个样本中，A 与 B 呈正相关（效应量与置信区间），调整列出的混杂后方向一致；由于数据为观察性来源，不能据此推断因果，也不能直接用于临床决策。”</p></div>`
      ]
    ]
  })
}

function tutorialBioinformatics() {
  return tutorialDetailPage({
    file: 'tutorial-bioinformatics.html',
    title: '生信分析：从表达矩阵到可解释结果',
    description: '学习转录组表达矩阵、样本设计、质控、差异表达、富集分析、生存分析与结果交付。',
    kicker: '路径 03 / 生信分析',
    heading: '一张差异表之前<br>先问样本是怎么来的。',
    lead: '生信分析从样本设计开始：分组是否可比、批次是否混杂、注释版本是否一致，决定了后面每张图能不能解释。',
    duration: '45 分钟',
    level: '入门到进阶',
    brief: {
      goal: '从表达矩阵与样本设计出发，建立一条能检查、能回查、能交接的转录组分析链。',
      prerequisites: [
        '已确认分组方向与样本关系',
        '已完成表达矩阵和元数据一一对应检查',
        '已记录平台注释、批次和归一化方法'
      ],
      deliverable: '样本与分组表、质控图、差异结果表、富集表、关键图和可复核的方法说明。',
      failureChecks: [
        '矩阵列与元数据样本是否错位',
        '是否混用原始计数和标准化矩阵',
        '批次是否与分组混杂',
        '富集结果是否忽略背景基因和基因集版本'
      ],
      prompt:
        '请检查当前表达矩阵与样本元数据能否一一对应，并报告样本量、分组方向、缺失、异常和批次分布；先不要做差异分析。'
    },
    sections: [
      [
        'design',
        '先确认比较的是谁',
        `<p>写清分组定义、比较方向、样本量和配对关系。比如“肿瘤 vs 癌旁”与“癌旁 vs 肿瘤”方向相反；“治疗前后配对”不能当作两组独立样本处理。</p>
<div class="doc-table"><div><b>比较组</b><span>哪一组是参照，哪一组是目标，效应方向如何解释</span></div><div><b>样本关系</b><span>独立样本、配对样本、重复测量或同一受试者多时间点</span></div><div><b>协变量</b><span>年龄、性别、批次、中心、测序深度等是否需要调整</span></div><div><b>最小样本量</b><span>在写入结论前确认当前设计能支持什么级别的推断</span></div></div>
<div class="doc-table"><div><b>先定设计</b><span>明确比较组、样本单位和主要终点，再选差异表达或生存分析技能。</span></div><div><b>再交数据</b><span>把表达矩阵、元数据和分组信息放进同一个项目。</span></div><div><b>保留记录</b><span>参数、版本和输出文件随研究一起保存，方便复核。</span></div></div>`
      ],
      [
        'matrix',
        '表达矩阵和元数据必须对得上',
        `<p>检查行名、列名、样本编号、分组标签和注释版本。样本顺序错位是最危险也最容易被忽略的问题。若使用公开数据，先核对平台注释和原始处理流程。</p>
<ul class="check-list"><li>表达矩阵的基因标识与注释版本一致。</li><li>元数据样本编号能一一对应到矩阵列。</li><li>分组标签没有拼写、大小写或空格差异。</li><li>原始计数与标准化矩阵没有混用。</li><li>重复样本和异常样本已记录处理理由。</li></ul>`
      ],
      [
        'qc',
        '质控、归一化和批次',
        `<p>先看文库大小、检出基因数、分布和样本聚类，再决定过滤与归一化。不要为了得到“好看”的聚类结果反复删样本；每一次排除都要有预先声明或可解释的理由。</p>
<div class="callout"><b>窄窗口也要读得清</b><p>把窗口缩窄或提高界面缩放后，先检查矩阵行名、分组标签、图例和结果列是否完整可读；看不清就调整窗口，不要靠猜。</p></div>`
      ],
      [
        'differential',
        '差异表达：效应量比排名更重要',
        `<p>差异分析要同时报告效应量、不确定性、样本量和多重检验校正。只按 p 值排序会放大大数据集里的微小差异；只按倍数变化又会忽略噪声。</p>
<div class="doc-table"><div><b>输入</b><span>计数矩阵或标准化表达矩阵，取决于方法与设计</span></div><div><b>设计</b><span>包含分组与必要协变量，配对结构明确</span></div><div><b>输出</b><span>基因、效应量、置信区间、校正后显著性和过滤规则</span></div><div><b>检查</b><span>火山图、热图、样本标签和关键基因能否回到原始矩阵</span></div></div>`
      ],
      [
        'enrichment',
        '富集结果要回到基因集与背景',
        `<p>通路富集依赖基因集版本、背景基因和排序方式。报告使用了哪个集合、包含多少基因、阈值如何设定，以及结果是否对背景选择敏感。富集结果支持通路层面的假设，不能单独证明机制。</p>
<div class="callout warning"><b>常见过度解释</b><p>“某通路显著富集”只说明在当前基因集和排序下出现了统计聚集，不等于该通路已被实验验证，也不自动给出因果方向。</p></div>`
      ],
      [
        'report',
        '把图、表、方法和限制放在一起',
        `<p>最终交付至少包含样本与分组表、质控图、差异结果表、富集表、关键图和方法说明。每张图都要有数据来源、比较方向、统计方法和样本量。</p>
<p class="doc-followup">结果文件、图和运行记录应在同一个项目里互相能回到来源。</p>
<div class="callout"><b>下一步</b><p>把生信结果交给真实项目之前，先读“结果复核与写作”，检查哪些句子已经超出当前证据。</p></div>`
      ]
    ]
  })
}

function tutorialEvidenceWriting() {
  return tutorialDetailPage({
    file: 'tutorial-evidence-writing.html',
    title: '结果复核与科研写作',
    description: '把运行记录、数据来源、图表、方法、限制和 AI 使用说明组织成可复核的研究材料。',
    kicker: '路径 04 / 结果复核与写作',
    heading: '先证明结果怎么来的<br>再讨论它说明什么。',
    lead: '科研写作先把数据、方法、结果和限制对齐，再决定哪些结论可以写进报告。',
    duration: '30 分钟',
    level: '进阶',
    brief: {
      goal: '把结果文件、数据来源、执行记录、图表、方法和限制对齐成可复核的研究材料。',
      prerequisites: [
        '已获得真实结果文件',
        '保留数据来源、版本和纳排标准',
        '保留关键参数、失败尝试与人工核对记录'
      ],
      deliverable: '一份结果、图表、方法、限制和 AI 使用说明相互对应的可交付材料。',
      failureChecks: [
        '正文数字是否与图表和源表一致',
        '结果图是否能独立说明比较与样本量',
        '方法是否写到别人能复跑',
        '限制是否具体说明对结论的影响'
      ],
      prompt:
        '请对当前项目做一次证据对账：逐项列出结果文件、数据来源、运行记录、图表和方法，指出任何无法回到来源或超出证据边界的表述。'
    },
    sections: [
      [
        'trace',
        '先做一次证据对账',
        `<p>从结果表或图回到对应文件，再回到执行步骤，最后回到数据来源。任何一环断开，都要先补记录或降低结论强度。</p>
<ol class="doc-steps"><li><b>结果能打开。</b><span>图表、表格和报告来自真实结果文件。</span></li><li><b>步骤能回看。</b><span>关键参数、版本和失败尝试都有记录。</span></li><li><b>来源能对应。</b><span>数据集编号、访问日期和纳排标准与结果样本一致。</span></li><li><b>归属能核对。</b><span>模型调用、项目和研究记录没有混到别的任务。</span></li></ol>
${evidenceMap('结果文件、执行记录和数据来源能互相对应，才足以支撑可复核的写作。')}`
      ],
      [
        'figures',
        '结果图要能自己说明结构',
        `<p>图题写清比较对象、样本量、统计方法和数据来源。坐标轴、单位、误差线、显著性标记和颜色含义不能只在正文里解释。热图、网络图和森林图尤其要保留可读的标签。</p>
<div class="doc-table"><div><b>图题</b><span>一句话说明图里是什么、比较了谁</span></div><div><b>图注</b><span>样本量、方法、阈值、误差和缩写</span></div><div><b>源文件</b><span>图对应的数据表与生成记录</span></div><div><b>一致性</b><span>正文数字、表格数字和图内标注完全一致</span></div></div>`
      ],
      [
        'methods',
        '方法段写成别人能复跑的动作',
        `<p>不要只写“使用 AI 分析数据”。要写清数据来源与版本、纳排标准、变量定义、统计或分析方法、软件环境、参数、缺失处理和敏感性分析。</p>
<div class="callout"><b>可复核的方法句</b><p>“从来源 X 获取版本 Y 的样本 Z，按 A/B 标准纳入 N 个样本；使用 [方法] 处理 [输入]，并以 [参数] 运行；主要结果是 [效应量] 及 95% 置信区间；在排除 [条件] 后进行敏感性分析。”</p></div>`
      ],
      [
        'limits',
        '把限制写进报告',
        `<p>限制要具体到会影响结论解释的地方：样本代表性、测量误差、随访不足、残余混杂、批次、模型假设、外部验证缺失或来源许可限制。每写一条限制，都说明它可能怎样改变结论。</p>
<ul class="check-list"><li>观察性数据没有写成因果结论。</li><li>内部验证没有写成外部验证。</li><li>统计关联没有写成临床有效性。</li><li>模型预测没有写成实验事实。</li><li>缺失或失败的分析没有被隐藏。</li></ul>`
      ],
      [
        'ai',
        'AI 使用说明与作者责任',
        `<p>如果使用 Soma 或托管模型辅助检索、分析、绘图或文字整理，按照目标期刊、机构和项目要求披露工具、用途和人工核对范围。作者仍然对数据、解释、引用和最终文本负责。</p>
<div class="callout warning"><b>引用和数字要回到原文</b><p>模型可以帮助组织和改写；原始数据、方法记录和引用核查仍要由研究者完成。任何引用、数字和结论都要回到来源确认。</p></div>
<h2>交付前最后一遍</h2><div class="doc-table"><div><b>数据</b><span>来源、版本、纳排和样本量一致</span></div><div><b>结果</b><span>图表、数字和正文一致，文件可打开</span></div><div><b>方法</b><span>他人能按描述复跑关键步骤</span></div><div><b>限制</b><span>结论没有超过设计和数据允许的范围</span></div><div><b>披露</b><span>AI 使用与人工核对范围符合要求</span></div></div>`
      ]
    ]
  })
}

function tutorialCaseReplay() {
  return tutorialDetailPage({
    file: 'tutorial-case-replay.html',
    title: '复跑一个研究案例',
    description:
      '从案例商店打开一个真实运行过的案例，核对版本、数据、执行记录和结果，并完成一次不改原始设定的复跑。',
    kicker: '路径 02 / 案例复跑',
    heading: '先复跑别人的研究<br>再把它变成自己的。',
    lead: '案例是一套可以在 Soma 中获取、下载、打开和复跑的研究包。第一次先保持原设定，确认整条链路能走通。',
    duration: '25 分钟',
    level: '入门',
    brief: {
      goal: '选择一个已上架免费案例，核对版本与数据清单，完成一次不改研究设定的复跑，并比较结果。',
      prerequisites: [
        'Soma 已安装并完成手机号登录',
        '账号可以访问案例商店',
        '网络可以下载案例包和公开数据',
        '本机有足够磁盘空间保存案例与结果'
      ],
      deliverable: '一个包含案例版本、运行记录、结果文件和差异说明的项目。',
      failureChecks: [
        '案例是否已从运营目录上架',
        '包版本与详情页是否一致',
        '下载后哈希是否通过',
        '数据来源是否要求额外账号或配额'
      ],
      prompt:
        '请先不要修改案例的研究设定。读取当前案例的版本、数据清单、执行步骤和交付文件，列出复跑前需要确认的条件；等我确认后再开始运行。'
    },
    sections: [
      [
        'choose',
        '先选一个能看懂问题的案例',
        `<p>优先选择研究问题、数据类型和输出形式都容易判断的案例。不要只看封面或时长；先读研究问题、数据来源、预计步骤和结果边界，确认它与你当前想学的方法接近。</p>
<div class="doc-table"><div><b>问题</b><span>要回答什么，允许得出什么级别的结论</span></div><div><b>数据</b><span>公开来源、版本、访问条件和大体规模</span></div><div><b>步骤</b><span>取数、处理、分析、验证和交付是否完整</span></div><div><b>结果</b><span>是否有可打开的表、图或报告，是否说明限制</span></div></div>
<div class="callout"><b>在 Soma 内打开</b><p>当前上架案例在 Soma 内登录后即可打开，不需要在官网下单。案例不随安装包内置，点击“打开案例”后才会从服务端下载。</p></div>`
      ],
      [
        'acquire',
        '打开案例，并核对版本',
        `<p>在案例商店打开详情页，点击“打开案例”。Soma 会下载经过签名的案例包，校验字节与哈希，再导入本地案例目录。下载完成后，详情页与项目里应显示同一个案例版本。</p>
<div class="callout"><b>打开后先核对</b><p>案例进入本地工作台后，先看版本、数据清单、运行记录和结果文件是否都在同一个项目里；不要只看最后一段说明。</p></div>
<ul class="check-list"><li>案例名称和版本与详情页一致。</li><li>下载完成前没有手工解压或修改案例包。</li><li>来源链接可以打开，所需账号或配额已经确认。</li><li>本地磁盘足够保存数据、结果和导出文件。</li></ul>`
      ],
      [
        'inspect',
        '先读结构，不要直接点运行',
        `<p>检查案例里的研究问题、数据清单、依赖说明、执行步骤和预期交付。需要访问第三方数据时，先确认账号、许可、速率限制和引用要求。不要把“能打开目录”当成“数据已经可用”。</p>
<div class="doc-table"><div><b>manifest</b><span>案例版本、文件清单、哈希与数据来源</span></div><div><b>README</b><span>研究目标、运行前提和可修改范围</span></div><div><b>脚本与提示词</b><span>关键参数、依赖版本和权限要求</span></div><div><b>结果与证据</b><span>原始记录、分析输出、图表和限制</span></div></div>`
      ],
      [
        'run',
        '保持原设定跑一遍',
        `<p>第一次复跑不要同时更换数据、参数和模型。用案例声明的版本、默认权限和最小数据范围执行，观察每一步是否产生真实输出。遇到写入、外部服务或大规模下载时，按提示逐步确认。</p>
<ol class="doc-steps"><li><b>确认输入。</b><span>数据编号、样本范围和版本与案例一致。</span></li><li><b>执行步骤。</b><span>每一步都有状态、输出和失败原因，过程记录可以单独核对。</span></li><li><b>比较结果。</b><span>先比较结构、样本量、字段和关键数字，再讨论差异原因。</span></li><li><b>记录差异。</b><span>来源更新、依赖变化或网络限制造成的差异要单独写明。</span></li></ol>`
      ],
      [
        'adapt',
        '确认跑通后，再改成自己的问题',
        `<p>复用案例时，先复制研究，保留原始记录。明确哪些部分可以替换：研究对象、数据来源、纳排标准、参数或输出格式。每改一处，都保留修改理由和新旧结果，不要把改编后的结果冒充原案例复现。</p>
<div class="doc-table"><div><b>从问题开始</b><span>改编案例时，先写自己的研究对象、数据和交付目标。</span></div><div><b>借用方法</b><span>案例只提供步骤和记录作为起点，不替代你的研究设计。</span></div><div><b>重新核对</b><span>数据来源、参数和结论都要按新问题重新检查。</span></div></div>
<div class="callout warning"><b>复跑成功不等于原结论成立</b><p>即使输出能打开，也要核对数据版本、方法假设和证据边界。案例运行的完成状态只证明流程执行过，不替代科学判断。</p></div>
<p>接下来阅读<a href="tutorial-evidence-writing.html">结果复核与科研写作</a>，把复跑记录整理成他人能核查的方法和结果。</p>`
      ]
    ]
  })
}

function tutorialAccountPoints() {
  return tutorialDetailPage({
    file: 'tutorial-account-points.html',
    title: '账号、托管模型与点数',
    description:
      '理解手机号登录、账号设备状态、托管模型、思考强度、点数预留与结算，并能核对一次真实调用。',
    kicker: '路径 05 / 账号与模型',
    heading: '模型随账号来<br>每一笔点数都能回查。',
    lead: 'Soma 使用手机号和短信验证码登录，托管模型由服务端统一接入。你不需要填写厂商密钥；需要理解的是账号状态、模型选择和点数记录怎样对应到一次研究。',
    duration: '20 分钟',
    level: '入门',
    brief: {
      goal: '完成一次手机号登录，确认托管模型可用，找到点数余额与流水，并核对一次模型调用的预留和结算。',
      prerequisites: [
        '可接收短信验证码的手机号',
        '已安装的 Soma 桌面端',
        '稳定的账号与模型网络连接',
        '账号中有可用试用或活动点数'
      ],
      deliverable: '一份包含登录设备、所选模型、任务归属、调用标识和点数变化的核对记录。',
      failureChecks: [
        '验证码是否仍在有效期',
        '设备是否保持登录状态',
        '托管模型是否可用',
        '点数预授权是否足够',
        '调用是否属于当前项目和账号'
      ],
      prompt:
        '请说明当前账号可用的托管模型、本次任务选择的模型与思考强度，并在任务结束后列出这次调用的归属、预授权点数、实际结算点数和余额变化。'
    },
    sections: [
      [
        'login',
        '账号登录，模型由 Soma 托管',
        `<p>需要发送消息或使用账号功能时，用手机号获取验证码。登录成功后，设备会保持账号状态；研究项目、文件和数据位置仍保存在本机。切换账号前，先确认当前设备上的项目和记录归属，不要共用他人的登录态。</p>
<div class="doc-table"><div><b>登录方式</b><span>手机号加短信验证码。</span></div><div><b>模型访问</b><span>托管模型随账号使用，上游密钥不进入客户配置界面。</span></div><div><b>账号状态</b><span>登录后可以在账号页查看当前点数和可用能力。</span></div></div>
<ul class="check-list"><li>手机号填写正确，验证码在有效期内。</li><li>账号页能看到当前设备和登录状态。</li><li>退出登录前已导出需要保留的本地资料。</li><li>不要把验证码、登录令牌或完整手机号发到公开渠道。</li></ul>`
      ],
      [
        'model',
        '先选任务，再选模型与思考强度',
        `<p>Soma 当前默认展示托管模型，不需要客户填写 API Key、服务地址或代理地址。模型名称与可选能力以当前账号和设置页为准；思考强度只在当前模型支持的范围内调整。</p>
<div class="doc-table"><div><b>短任务</b><span>检索、字段整理和小范围核对，优先控制范围与输出格式</span></div><div><b>长任务</b><span>多文件分析或长报告，先确认上下文、运行时长和点数预算</span></div><div><b>高不确定任务</b><span>先做方法讨论和最小复现，不要一次投入完整数据</span></div><div><b>失败回退</b><span>区分账号、模型、点数、网络和执行环境，不连续盲目重试</span></div></div>`
      ],
      [
        'points',
        '点数先预留，再按实际用量结算',
        `<p>模型请求开始前会按任务上限预留点数，结束后按实际输入和输出用量结算，并释放多余预留。账号页显示余额与流水；研究会话保留模型、项目、调用标识和归属，便于两边对上。</p>
<ol class="doc-steps"><li><b>看余额。</b><span>开始前确认可用点数足够，不用旧余额强行发起新请求。</span></li><li><b>看预留。</b><span>运行中区分“已预留”和“已扣除”，不要把预授权当成最终消耗。</span></li><li><b>看结算。</b><span>任务结束后核对实际扣点、剩余额度和失败回退。</span></li><li><b>看归属。</b><span>确认调用属于当前账号、项目和研究，避免把多个任务混在一起。</span></li></ol>
<div class="callout"><b>充值在桌面端账户页发起</b><p>Soma 提供按点数计费的积分包。点数、到账数量和可用状态以当前账号的充值页为准；官网只展示下载与产品说明，不收集支付信息，也不会在浏览器内发起支付。付款前请核对订单信息，并按<a href="refund.html">退款与取消政策</a>处理。</p></div>`
      ],
      [
        'growth',
        '邀请与活动奖励进入同一本点数账',
        `<p>邀请码和运营活动可能提供点数奖励，但都要经过服务端校验、频控和必要的人工审核。奖励通过后进入点数流水，撤销或驳回也会留下记录；不要重复提交同一证据，也不要使用他人手机号或设备刷取奖励。</p>
<div class="doc-table"><div><b>邀请</b><span>生成邀请码、分享链接，在桌面账号页兑换</span></div><div><b>任务活动</b><span>按活动要求提交公开证据，等待审核结果</span></div><div><b>奖励</b><span>只进入账号点数账户，不形成第二套余额</span></div><div><b>异常</b><span>重复、证据不符或风险聚集会被驳回或撤销</span></div></div>`
      ],
      [
        'reconcile',
        '发现点数不一致时怎样核对',
        `<p>先固定时间、研究名称、调用标识、所选模型和预期余额，再对照账号流水与研究记录。不要为了“试出原因”连续发起同类调用，这可能扩大消耗并掩盖原始现场。</p>
<div class="doc-table"><div><b>外观与语言</b><span>统一管理主题、界面缩放、语言和窗口行为。</span></div><div><b>通知</b><span>按需要开启或关闭应用通知。</span></div><div><b>版本核对</b><span>应用版本在同页底部的“关于”处查看。</span></div></div>
<p>相关问题可以继续阅读<a href="docs-models.html">模型与点数</a>和<a href="docs-billing.html">点数与计费</a>；如果仍然异常，按<a href="tutorial-troubleshooting.html">故障排查课</a>整理证据后再寻求支持。</p>`
      ]
    ]
  })
}

function tutorialTroubleshooting() {
  return tutorialDetailPage({
    file: 'tutorial-troubleshooting.html',
    title: '遇到问题怎么排查',
    description:
      '按登录、运行环境、托管模型、数据权限和执行步骤分层排查，保留现场并用最小任务复现。',
    kicker: '路径 06 / 故障排查',
    heading: '先判断卡在哪一层<br>再决定要不要重试。',
    lead: '同一个“没有结果”可能来自登录过期、默认科研引擎未就绪、模型不可用、数据库权限不足或执行步骤失败。逐层缩小问题，比连续重试更快，也不会破坏原始现场。',
    duration: '20 分钟',
    level: '入门到进阶',
    brief: {
      goal: '把一个模糊故障缩小到单一层，保留错误、时间和任务标识，并用最小任务验证是否恢复。',
      prerequisites: [
        '记录问题发生时间与当前操作',
        '保留原研究和错误截图',
        '准备一条只读的最小测试问题',
        '确认本机网络和磁盘空间正常'
      ],
      deliverable: '一份包含故障层级、复现步骤、错误原文、任务标识和验证结果的问题记录。',
      failureChecks: [
        '登录是否已过期',
        '默认科研引擎是否就绪',
        '托管模型与点数是否可用',
        '数据来源是否需要账号或配额',
        '结果文件是否通过校验'
      ],
      prompt:
        '请帮我排查这次研究没有完成的原因。先不要修改文件或重跑长任务；按登录、运行环境、托管模型、数据权限和执行步骤分层检查，并列出你已经确认和仍无法确认的项目。'
    },
    sections: [
      [
        'classify',
        '先把问题分到五层',
        `<p>从外到内依次检查：账号登录、运行环境、托管模型与点数、数据来源权限、具体任务执行。前一层没有通过时，不要用重跑后一层来碰运气。</p>
<div class="doc-table"><div><b>账号</b><span>验证码、会话过期、设备登录状态或账号切换</span></div><div><b>环境</b><span>默认科研引擎、科研环境、磁盘、网络或系统检查</span></div><div><b>模型</b><span>模型可用性、上下文、思考强度、点数预留与结算</span></div><div><b>来源</b><span>第三方账号、许可、速率限制、字段变更或数据集下线</span></div><div><b>任务</b><span>输入文件、参数、权限确认和某一步真实失败</span></div></div>`
      ],
      [
        'reproduce',
        '先用最小任务复现',
        `<p>保留原研究，另建一个只读小任务。先不调用大型数据或写入文件，确认登录、模型和基本检索正常。若最小任务通过，再把原任务拆成“取数、处理、分析、交付”逐段验证。</p>
<div class="callout"><b>一次只改变一个条件</b><p>不要同时换模型、换数据、改参数和重装环境。否则即使恢复，也无法知道是哪一步修复了问题。</p></div>`
      ],
      [
        'capture',
        '保留能复核的现场',
        `<p>记录发生时间、研究名称、任务状态、错误原文、所用模型和数据来源编号。截图时遮挡手机号、令牌、个人路径和第三方密钥。失败的任务不要删除，也不要手工把状态改成完成。</p>
<ul class="check-list"><li>错误原文和错误码已保存。</li><li>任务属于哪个账号、项目和研究已经确认。</li><li>失败前最后一次成功步骤可以回看。</li><li>日志和截图不包含密码、令牌或完整手机号。</li><li>是否已尝试过最小任务和一次有限重试已经记录。</li></ul>`
      ],
      [
        'environment',
        '环境与引擎问题按状态处理',
        `<p>默认科研引擎在后台准备，客户不需要查看厂商安装器或手工选择包。设置页显示准备中时先等待当前任务完成；显示不可用时查看原因，再按界面提供的更新或检查动作处理。</p>
<div class="doc-table"><div><b>执行入口</b><span>设置页显示当前科研执行入口是否可用。</span></div><div><b>准备状态</b><span>首次启动或升级后，环境会在后台准备；未完成时不要反复触发安装。</span></div><div><b>失败排查</b><span>先看状态和原因，再用一条只读小任务复现。</span></div></div>
<div class="callout warning"><b>不要从第三方页面补装运行组件</b><p>需要更新或修复时使用应用内入口。自行替换二进制、修改安装目录或安装来源不明的包，会破坏版本校验并扩大故障范围。</p></div>`
      ],
      [
        'escalate',
        '什么时候停止重试并交给支持',
        `<p>如果最小任务连续失败、登录或支付状态与账号页不一致、结果文件哈希异常，或错误涉及数据损坏和账号安全，停止重试并保留现场。应用内的 Help Center（帮助中心）可以提供支持入口。</p>
<ol class="doc-steps"><li><b>停止继续消耗。</b><span>不要反复发起会扣点数或下载大文件的任务。</span></li><li><b>整理证据。</b><span>附上时间、任务标识、错误原文、已做检查和复现结果。</span></li><li><b>说明影响范围。</b><span>是单条研究、某个来源、某个模型，还是整个账号都不可用。</span></li><li><b>等待可操作结论。</b><span>在明确修复前，不把失败任务当成已验证结果继续写作。</span></li></ol>
<p>特定的安装、登录、模型、数据和网络问题，可以分别查阅<a href="docs-troubleshooting.html">故障处理文档</a>、<a href="docs-install.html">安装说明</a>和<a href="docs-models.html">模型与点数</a>。</p>`
      ]
    ]
  })
}

function docsPage({ file, title, description, heading, lead, sections, activeDoc = 'docs.html' }) {
  const sidebar = docsItems
    .map(
      ([href, label]) =>
        `<a href="${href}"${href === activeDoc ? ' class="is-active" aria-current="page"' : ''}>${label}</a>`
    )
    .join('')
  return layout({
    file,
    active: 'docs.html',
    bodyClass: 'docs-page editorial-aipoch',
    title: title === '使用指南' ? '使用指南 · Soma' : `${title} · Soma 使用指南`,
    description,
    breadcrumbTitle: title,
    postStyles: `<link rel="stylesheet" href="assets/editorial-aipoch.css?v=${ASSET_VERSION}" />`,
    body: `
<section class="docs-hero"><div class="wrap"><span class="kicker">Soma 使用指南</span><h1>${heading}</h1><p>${lead}</p></div></section>
<div class="wrap docs-layout"><aside class="docs-nav" aria-label="指南目录"><span>指南目录</span>${sidebar}</aside><article class="docs-article">${sections}</article></div>`
  })
}

function docsHub() {
  const cards = [
    [
      'docs-install.html',
      '安装与首次启动',
      '按步骤完成安装、手机号登录和首次研究准备，再用一个只读的小问题确认一切正常。'
    ],
    [
      'docs-research.html',
      '新建第一个研究',
      '从一句研究问题开始，加入科研技能和科研资源，决定哪些步骤需要你确认。'
    ],
    [
      'docs-resources.html',
      '技能与数据',
      '从方法说明确认输入、输出和运行条件，再判断数据是否可访问、结果能否复核。'
    ],
    [
      'docs-agents.html',
      '科研引擎与科研环境',
      '理解 Soma 统一的科研执行入口、自动准备和分析环境，不需要自己处理包名、版本与安装日志。'
    ],
    [
      'docs-models.html',
      '模型与点数',
      '托管模型随手机号账号使用，不需要填写 API Key；了解模型选择、思考强度、失败回退和点数消耗。'
    ],
    [
      'docs-billing.html',
      '点数与计费',
      '哪些能力免费、点数从哪里来、一次模型调用怎样记录，以及余额不足时该看什么。'
    ],
    [
      'docs-results.html',
      '看懂结果',
      '看懂图表、报告和运行记录，知道哪些结论可以往前走，哪些还需要验证。'
    ],
    [
      'docs-troubleshooting.html',
      '遇到问题',
      '处理安装提示、登录与连接、数据库访问和长时间没有响应等常见情况。'
    ]
  ]
  return docsPage({
    file: 'docs.html',
    title: '使用指南',
    description:
      'Soma 使用指南：安装、新建研究、技能市场与数据连接、科研引擎、托管模型、点数计费、结果阅读和常见问题。',
    heading: '第一次使用<br>从这里开始。',
    lead: '从安装、新建研究到看懂结果，按实际操作顺序来写。第一次使用，建议先花几分钟走完一个只读的小问题。',
    activeDoc: 'docs.html',
    sections: `<div class="doc-index-grid">${cards.map(([href, label, copy], index) => `<a href="${href}"><span>${String(index + 1).padStart(2, '0')}</span><h2>${label}</h2><p>${copy}</p><b>阅读 ${icon('arrow')}</b></a>`).join('')}</div>
    <section class="doc-callout"><span class="kicker">当前版本</span><h2>Soma ${esc(data.release.version)}</h2><p>指南以当前桌面版本为准。产品界面和目录有更新时，以你安装的版本为准。</p><a class="text-link" href="${attr(installerHref)}"${windowsInstallerAttributes}>下载 Soma ${icon('arrow')}</a></section>`
  })
}

function docsInstall() {
  const downloadChoices = releaseDownloadList
    .map((download) => {
      const href = download.url.startsWith('http')
        ? `${download.url}${download.url.includes('?') ? '&' : '?'}src=website`
        : download.url
      const compatibility = download.platform === 'win-x64' ? WINDOWS_INSTALLER_DATA_ATTRIBUTE : ''
      return `<a class="btn btn-ink" href="${attr(href)}"${compatibility}>下载 ${esc(download.label)} ${icon('download')}</a>`
    })
    .join('')
  return docsPage({
    file: 'docs-install.html',
    title: '安装与首次启动',
    description: `Soma ${platformSummary} 安装、首次启动、手机号登录和托管模型说明。`,
    heading: '装好之后<br>先跑通一个最小任务。',
    lead: `从官网下载 ${platformSummary} 安装包，完成安装和首次研究准备；需要发送消息或使用账号功能时，再用手机号登录。第一次不必直接跑复杂任务，先用一个只读的小问题确认环境正常。`,
    activeDoc: 'docs-install.html',
    sections: `
<h2>1. 开始前</h2><div class="doc-table"><div><b>系统</b><span>${releaseHasMac ? '推荐 Windows 11 64 位 x64，或 macOS 12 及以上（Apple 芯片 / Intel）。Windows 10 最低要求 build 19041（2004），推荐升级到 22H2。' : '推荐 Windows 11 64 位 x64。Windows 10 最低要求 build 19041（2004），推荐升级到 22H2。'}</span></div><div><b>Windows 10 生命周期</b><span>Windows 10 Home 和 Pro 已在 2025 年 10 月 14 日结束 Microsoft 支持，继续联网使用前应确认设备仍有安全更新或 ESU</span></div><div><b>处理器架构</b><span>Windows 11 ARM64 可通过系统 x64 模拟运行当前安装包，标记为实验支持。Windows 10 ARM64、32 位 ARM、32 位 x86 和 Windows 7 / 8.1 无法运行</span></div><div><b>网络</b><span>下载安装包、登录、使用托管模型和访问公开数据来源时需要联网</span></div><div><b>磁盘</b><span>预留安装空间，以及保存研究文件和结果的余量</span></div><div><b>账号</b><span>准备一个可以接收短信验证码的手机号。当前使用手机号登录</span></div></div>
<h2>2. 选择平台并安装</h2><div class="callout"><b>只从官网下载</b><p>下面的链接来自当前稳定通道。下载后用“版本与校验”页核对文件名、大小和 SHA-256；不要使用第三方转存。</p><div class="hero-actions">${downloadChoices}</div></div>
<div class="doc-table"><div><b>Windows</b><span>运行安装包完成安装。官网会先在支持的浏览器中检查 Windows 版本和处理器架构，安装器也会在解压前再次检查。若 Edge 显示“已阻止”，打开下载项菜单选择“保留”；若出现“Windows 已保护你的电脑”，点“更多信息”再点“仍要运行”。当前安装包尚未完成 Windows 代码签名，对签名有硬性要求的环境应等待签名版。</span></div>${releaseHasMac ? `<div><b>macOS</b><span>打开 DMG，把 Soma 拖入“应用程序”；也可以解压 ZIP 后移动 Soma.app。不要直接在只读 DMG 内长期运行。当前快照未记录 Developer ID 与公证结果，签名状态以“版本与校验”页和系统提示为准；未通过正式签名与公证的包只能作为非正式候选。</span></div>` : ''}</div>
<h2>3. 首次启动与登录</h2><ol class="doc-steps"><li><b>先浏览，需要时登录。</b><span>启动后可以先浏览技能市场和数据连接；发送消息或使用账号功能时，输入手机号并完成短信验证码验证。Soma 的托管模型随账号使用，不需要填写 API Key 或服务地址。</span></li><li><b>完成首次环境检查。</b><span>登录后确认运行环境与研究数据位置，并按需配置 Notebook 运行环境；默认引擎会在后台准备，不显示安装日志。</span></li><li><b>允许必要权限。</b><span>macOS 首次访问“文稿”“下载”或本地网络时可能弹出系统授权；只在需要时允许，并在拒绝后按系统设置重新开启。</span></li></ol>
<h2>4. 第一次打开会看到什么</h2><div class="doc-table"><div><b>登录</b><span>使用手机号和短信验证码，不需要填写模型 API Key。</span></div><div><b>环境检查</b><span>登录后完成本机环境检查、数据位置确认和可选的科研环境配置。</span></div><div><b>默认引擎</b><span>默认科研引擎在后台准备；准备完成前不要开始长任务。</span></div></div>
<h2>5. 先跑一个最小任务</h2><div class="callout"><b>从只读的小问题开始</b><p>例如让 Soma 查一条公开文献并说明来源。确认登录、网络、托管模型和研究记录都正常，再运行下载量更大、耗时更长的研究。</p></div>
<h2>6. 以后怎么更新</h2><p>${releaseHasMac ? 'macOS 正式版会通过应用内更新检查 latest-mac.yml；Windows 使用 latest.yml。首个 macOS 版本没有旧 macOS 版本可升级，因此首版只验证“检查更新且不误报”；真实跨版本升级要等第二个 macOS 稳定版。' : '应用版本和可用资源以 Soma 桌面端显示为准。技能市场和数据连接会在应用内更新，不需要为每一次资源更新重新安装应用。'}</p>
<details class="tech-details"><summary>安装包校验与版本信息</summary><div class="tech-details-body"><p>如果你需要核对安装包，请在“版本与校验”页查看当前文件名、大小和 SHA-256。只从 Soma 官网下载，不要使用第三方转存包。</p><a class="text-link" href="integrity.html">查看版本与校验 ${icon('arrow')}</a></div></details>`
  })
}

function docsResearch() {
  return docsPage({
    file: 'docs-research.html',
    title: '新建第一个研究',
    description: '在 Soma 中新建研究，选择科研技能和科研资源，设置权限并查看执行过程。',
    heading: '先说清问题<br>再让 Soma 动手。',
    lead: '一个研究从问题开始。输入框就是入口，科研技能、科研资源和模型在输入框下方直接加入，不需要先搭一套复杂的项目结构。',
    activeDoc: 'docs-research.html',
    sections: `
<h2>新建一个研究</h2><ol class="doc-steps"><li><b>说清问题。</b><span>写研究对象、手上有什么数据、最后想拿到什么。如果有不能越过的边界，也一起写进去。</span></li><li><b>加入需要的资源。</b><span>点输入框下方的加号，选择科研技能和科研资源；也可以直接采用 Soma 给出的建议。</span></li><li><b>选择模型和思考强度。</b><span>模型影响能力和成本，思考强度影响执行深度。按任务难度选择，不必每次都开到最高。</span></li><li><b>决定哪些步骤要确认。</b><span>第一次使用建议保留逐步确认。涉及写入文件、调用外部服务或大规模下载时，先看清再继续。</span></li><li><b>发送并看过程。</b><span>任务开始后查看正在执行的步骤、中间结果和文件，留意中间输出。</span></li></ol>
<div class="doc-table"><div><b>写问题</b><span>研究问题和边界直接写在输入区。</span></div><div><b>看建议</b><span>Soma 会根据问题建议数据来源或技能。</span></div><div><b>再确认</b><span>加入前先看访问条件和依赖，避免运行到一半才发现缺权限。</span></div></div>
<h2>“新建研究”和“项目”怎么配合？</h2><div class="callout"><b>新建研究就是开始一次新的会话</b><p>第一次发送时，Soma 会自动把它放进“我的研究”默认项目。如果你是从某个项目里新建，这次研究会直接归到那个项目。项目像长期使用的文件夹，会话是其中一次连续研究。</p></div>
<h2>哪些步骤需要你确认？</h2><div class="doc-table"><div><b>逐步确认</b><span>每次调用工具或写入文件前都问你，适合第一次使用和高影响任务。</span></div><div><b>自动审批</b><span>减少重复询问，但仍受产品和来源权限限制。</span></div><div><b>完全权限</b><span>只在你清楚任务范围和影响时使用。</span></div></div>
<h2>什么时候应该停下来</h2><p>如果出现重复发送、任务越权、不同项目的数据混在一起、草稿丢失，或者真实来源无法访问，先停止并保留现场。不要把失败包装成“已经完成”。</p>`
  })
}
function docsResources() {
  return docsPage({
    file: 'docs-resources.html',
    title: '技能与数据',
    description: 'Soma 技能与数据的选择方式、目录说明与访问边界。',
    heading: '找方法<br>也找数据。',
    lead: '研究任务需要的方法和数据，都在 Soma 里。常用方法打开即用；更专门的方法和数据来源，可以按研究方向继续添加。数据库文件、账号凭据和取数记录留在本机。',
    activeDoc: 'docs-resources.html',
    sections: `
<h2>按研究任务找方法，也找数据</h2><p>技能把方法、步骤和交付物组织成一条可以执行的路径。先从研究问题出发判断需要什么，再把对应技能加入当前研究。数据连接在同一个工作流里完成检索、取数和版本确认。</p><div class="field-strip" aria-label="Soma 的 ${marketplaceCounts.skillGroups} 个研究方向"><span class="field-strip-label">研究方向</span>${cloudSkillCatalog.groups.map((group) => `<span>${esc(group.name)}</span>`).join('')}</div><p><a class="text-link" href="skills.html">打开技能市场 ${icon('arrow')}</a></p>
<h2>先看方法，再下载安装包</h2><p>官网提供全部 ${number(marketplaceCounts.totalSkills)} 项科研技能的方法说明、文件清单、授权信息与下载包。下载前可以确认技能是否匹配研究任务，安装后仍由 Soma 检查依赖、权限与运行环境。</p><p><a class="text-link" href="skills.html">浏览全部 ${number(marketplaceCounts.totalSkills)} 项技能 ${icon('arrow')}</a></p>
<h2>数据连接</h2><p>${number(data.databaseSourceCounts.sources)} 个数据来源按 ${data.databaseSourceCounts.categories} 类研究领域组织，并由 ${data.connectorCounts.catalog} 条接入通道统一访问。能选到某个来源，不代表你的账号或机构已经有访问权限；数据库文件、账号凭据和取数记录留在本地。</p><div class="taxonomy-grid taxonomy-connectors">${data.databaseSourceDomains.map((domain) => `<div><b>${esc(domain.label)}</b><span>${domain.count} 个</span><p>${esc(domain.description)}</p></div>`).join('')}<div><b>完整目录</b><span>${number(data.databaseSourceCounts.sources)} 个</span><p>在 Soma 内按方向浏览全部来源，并在取数前核对访问条件。</p></div></div>
<h2>目录怎样更新？</h2><p>技能和数据来源会随应用更新，你不需要手动维护目录。当前账号能用哪些资源，以应用内显示的状态为准。</p>
<h2>怎么选？</h2><div class="callout"><b>先想清楚研究要做什么，再看技能和数据来源</b><p>例如“比较两个队列的生存差异”，先确认终点、队列和统计假设，再选临床统计类技能和相应临床数据来源。来源存在，不等于它已经构成一套完整研究。</p></div>
<details class="tech-details"><summary>目录规模与更新方式</summary><div class="tech-details-body"><p>产品内共 ${number(marketplaceCounts.totalSkills)} 条规范技能目录，其中 ${number(data.skillCounts.runtimeInternal)} 项为运行环境内置，用户可选 ${number(marketplaceCounts.userSelectableSkills)} 项。预装 ${number(data.skillCounts.preinstalled)} 项（其中 ${number(data.skillCounts.preinstalledBrowsable)} 项在核心预装组可见，${number(data.skillCounts.runtimeInternal)} 项为运行环境内置）；${number(data.skillCounts.onDemand)} 项来自 Soma 技能库，${number(marketplaceCounts.cloudSkills)} 项来自 Soma 云市场导入，合计 ${number(marketplaceCounts.installableSkills)} 项按需技能均从签名云市场获取。技能库按 ${marketplaceCounts.skillGroups} 个研究分组组织，连同核心预装组共 ${marketplaceCounts.displaySkillGroups} 个分组。官网为全部 ${number(marketplaceCounts.totalSkills)} 项技能提供详情与下载包，安装依赖和运行状态以 Soma 内的检查结果为准。</p></div></details>`
  })
}

function docsAgents() {
  return docsPage({
    file: 'docs-agents.html',
    title: '科研引擎与科研环境',
    description: 'Soma 统一科研执行入口、自动准备与科研环境说明。',
    heading: '一个入口<br>把研究跑起来。',
    lead: 'Soma 不要求你先研究命令行、包名或安装日志。首次使用会准备统一的科研执行入口；你只需要写下研究问题，运行方式由 Soma 负责。',
    activeDoc: 'docs-agents.html',
    sections: `
<h2>默认会准备什么</h2><p>完成登录和首次环境检查后，Soma 会在后台准备科研执行入口和分析环境。客户界面只显示是否可用和必要进度，不展示安装脚本、内部路径或厂商安装日志。网络中断或准备失败时，设置页会给出可操作的状态，不会把未完成的环境当作可用。</p>
<div class="callout"><b>不需要选择引擎、配置参数或填写密钥</b><p>手机号登录后，Soma 使用随账号提供的托管模型。首次使用不需要填写 API Key、服务地址或模型网关地址，也不需要比较不同引擎的协议差异。</p></div>
<h2>由 Soma 统一维护和更新</h2><p>科研执行入口、模型桥接和分析环境由 Soma 统一维护和更新。你不需要自己安装命令行工具、选择运行协议或维护版本组合；应用升级后，Soma 会检查并准备当前版本需要的能力。</p>
<div class="doc-table"><div><b>研究任务</b><span>直接描述目标、手头数据和希望得到的结果，Soma 会把任务交给当前可用的执行环境。</span></div><div><b>模型访问</b><span>托管模型随账号使用，上游密钥不会发到客户端。</span></div><div><b>本机分析</b><span>Python、R 和常用科研包由应用准备；默认 Python 环境随应用提供，R 与其他版本在需要时准备好。</span></div></div>
<div class="doc-table"><div><b>只看状态</b><span>设置页展示执行入口是否可用和必要进度。</span></div><div><b>不用选引擎</b><span>客户不需要比较协议、选择引擎或填写密钥。</span></div><div><b>按提示处理</b><span>准备失败时按设置页给出的原因更新或重新检查。</span></div></div>

<h2>什么时候需要重新准备</h2><p>应用升级、系统环境变化或运行时损坏后，Soma 可能需要重新检查环境。遇到这种情况，先保留当前研究，等准备完成后再新建任务；不要把旧的运行状态直接当成新环境已经可用。</p>
<details class="tech-details"><summary>技术说明：执行环境与模型是两层</summary><div class="tech-details-body"><p>科研执行入口负责组织任务、调用工具和维护会话；模型负责理解与生成。两层都由 Soma 托管配置，但模型不可用和环境未准备好是两类不同问题，排查时应分开确认。</p></div></details>
<h2>排查顺序</h2><div class="doc-table"><div><b>显示准备中</b><span>先等待当前准备完成，不要重复点击多个安装入口。</span></div><div><b>显示不可用</b><span>查看设置页给出的原因；必要时更新应用后重新检查。</span></div><div><b>能打开但任务失败</b><span>先检查登录、网络和分析环境状态，再用一条只读小任务复现。</span></div></div>`
  })
}

function docsModels() {
  return docsPage({
    file: 'docs-models.html',
    title: '模型与点数',
    description: 'Soma 托管模型的选择、思考强度、失败回退、点数消耗与账号使用说明。',
    heading: '模型随账号来<br>不用把密钥交给用户。',
    lead: 'Soma 当前默认只展示托管模型。手机号登录后即可研究，不需要自己申请 API Key；模型选择、思考强度和剩余点数会随任务一起记录。',
    activeDoc: 'docs-models.html',
    sections: `
<h2>托管模型是什么</h2><p>托管模型由 Soma 服务端统一接入，桌面端只使用当前账号的登录态。模型请求会带上项目、研究会话和资产归属，以便计算点数、回看用量和处理异常。上游密钥不会发给客户端。</p>
<div class="callout"><b>客户不需要填写 API Key</b><p>登录后，Soma 会自动准备托管模型。设置页只显示可用模型和能力，不要求填写厂商地址、密钥或代理地址。</p></div>
<h2>怎样选模型</h2><div class="doc-table"><div><b>先看任务类型</b><span>文献整理、数据理解、代码执行和长文写作对上下文与推理深度的要求不同。</span></div><div><b>再看上下文</b><span>处理长报告或多文件项目时，确认当前模型的上下文是否能容纳输入和输出。</span></div><div><b>最后看成本</b><span>更高能力通常意味着更高点数消耗。先用小任务验证，再扩展到大任务。</span></div></div>
<h2>思考强度</h2><p>思考强度控制模型在任务上投入的推理深度。日常整理和简单检索不需要每次开到最高；复杂方法选择、长链条分析或异常排查可以适当提高。客户端会在当前模型支持的档位内选择，不会把不支持的档位发给上游。</p>
<h2>失败时会发生什么</h2><ol class="doc-steps"><li><b>先保留当前结果。</b><span>不要删除正在运行的研究或已经生成的文件。</span></li><li><b>看错误类型。</b><span>区分登录过期、网络中断、模型不可用、点数不足和执行环境错误。</span></li><li><b>用最小任务复现。</b><span>换一条只读问题，确认是单个任务失败还是整个模型不可用。</span></li><li><b>再决定重试或换模型。</b><span>长任务反复失败时，先降低范围，不要连续重复提交。</span></li></ol>
<h2>点数和模型调用的关系</h2><p>一次模型调用会根据输入、输出和当前价格配置预授权点数，完成后按实际用量结算，剩余额度释放。具体扣点以任务结束后的点数记录和账单明细为准。余额不足时，新的模型调用会被拒绝，已有研究文件不会被删除。</p>
<details class="tech-details"><summary>技术说明：归属和计费记录</summary><div class="tech-details-body"><p>托管模型请求可以附带项目、会话、资产和引擎归属，用于把模型消耗对应到具体研究。点数继续使用同一套不可变流水记录，不另建一套并行积分系统。</p></div></details>`
  })
}

function docsBilling() {
  return docsPage({
    file: 'docs-billing.html',
    title: '点数与计费',
    description: 'Soma 点数来源、免费范围、模型消耗、余额不足和账单核对说明。',
    heading: '先看清点数<br>再决定跑多远。',
    lead: 'Soma 应用可免费下载，技能市场和数据连接不单独收费；托管模型调用会按实际用量消耗点数。点数余额、来源和每次消耗都可以在产品内核对。',
    activeDoc: 'docs-billing.html',
    sections: `
<h2>哪些功能免费</h2><div class="doc-table"><div><b>下载与目录</b><span>Soma 应用可免费下载；浏览、选择和更新技能市场与数据连接不单独收费。第三方来源的账号与配额要求仍需自行满足。</span></div><div><b>账户与邀请</b><span>生成邀请码、查看邀请记录和兑换邀请奖励不额外收费。</span></div><div><b>托管模型调用</b><span>按实际输入、输出和模型价格消耗点数。试用或活动点数会在账号页显示。</span></div></div>
<h2>点数获取</h2><p>账户中的点数可能来自购买、试用、邀请奖励或运营活动。可用点数、到账数量和状态以桌面端账户页当前展示为准。</p>
<h2>点数从哪里来</h2><p>当前可能出现的来源包括新用户试用、邀请奖励、运营活动和后台人工调整。所有入账和扣减都写入同一套不可变点数流水；活动奖励不会创建另一套独立余额。</p>
<h2>一次调用怎样结算</h2><ol class="doc-steps"><li><b>先预授权。</b><span>请求开始前，按任务上限预留可用点数，避免执行中途超出余额。</span></li><li><b>再按实际用量结算。</b><span>调用结束后根据输入和输出用量计算实际消耗，释放多余预留。</span></li><li><b>写入记录。</b><span>余额变化、模型、归属和调用标识进入点数与用量记录，方便之后核对。</span></li><li><b>余额不足时停止。</b><span>不会用旧余额继续发起新请求，也不会静默把失败任务标成完成。</span></li></ol>
<h2>在哪里核对</h2><p>账号页会显示可用点数、点数流水和相关活动记录。研究会话里会显示本次任务使用的模型与归属信息。发现余额与预期不一致时，先记录时间、任务和调用标识，再联系支持；不要反复重试消耗更多点数。</p>
<div class="callout"><b>充值在桌面端账户页发起</b><p>积分包、点数和可用状态以账户页当前展示为准。支付由桌面端向微信支付发起，官网不收集支付密码、短信验证码或银行卡信息。付款前请核对订单信息，退款按<a href="refund.html">退款与取消政策</a>处理。</p></div>
<h2>活动与邀请的边界</h2><p>邀请奖励和任务活动可能有时间窗、次数、预算和审核要求。奖励通过后进入点数账户；如果发现重复提交、证据不符或风险聚集，运营可以驳回或撤销奖励。撤销会留下记录，不会悄悄修改历史。</p>
<h2>发票</h2><p>已支付订单可在支付后 90 天内联系客服申请电子发票，支持个人或单位抬头。申请时请提供订单号、抬头和接收邮箱；开票主体为西安市高新区格物致知广告部（个体工商户），处理结果会通过邮件或客服回复告知。需要增值税专用发票或指定品目时，请在下单前联系客服确认能否开具。</p><h2>需要联系支持时</h2><p>准备好账号手机号后四位、发生时间、研究名称、调用标识和预期余额。不要在公开渠道发送完整手机号、登录令牌、截图中的个人信息或第三方密钥。</p>`
  })
}

function docsCases() {
  return docsPage({
    file: 'docs-cases.html',
    title: '使用研究案例',
    description: 'Soma 研究案例包含什么、数据从哪里获取、怎样复跑和继续自己的研究。',
    heading: '案例拿到手<br>可以怎么用。',
    lead: '一个案例是一段完整研究的起点：为什么做、用什么数据、怎么分析、得到什么，以及还能往哪里继续。',
    activeDoc: 'docs-cases.html',
    sections: `
<h2>一个案例里有什么</h2><div class="doc-table"><div><b>研究问题</b><span>要回答什么、假设是什么、结论不能走到哪里</span></div><div><b>数据</b><span>公开来源、数据集编号、下载内容和访问要求</span></div><div><b>步骤</b><span>从取数到分析的顺序、关键参数和预计用时</span></div><div><b>结果</b><span>图表、报告、数据清单和一次真实运行留下的记录</span></div><div><b>继续研究</b><span>可以替换的数据、阈值或研究对象</span></div></div>
<h2>为什么原始数据不直接放进案例？</h2><p>公共组学、影像或调查数据可能有好几 GB。案例会保留清楚的数据清单，开始运行时再从原始来源获取固定版本。这样不必重复分发大文件，来源和版本也仍然查得到。少数必须随案例提供的文件，会单独处理并说明。</p>
<h2>案例获取</h2><p>当前上架的案例在 Soma 中登录后即可免费获取，不需要在官网下单或支付。是否上架由运营设置决定，不代表案例质量高低。一个案例要上架，必须有完整研究问题、能真实执行的步骤、可检查的结果和明确的继续研究方向。</p>
<h2>怎样在 Soma 中打开</h2><p>安装 Soma、用手机号登录后，在案例商店点“打开案例”，下载完成就会进入研究运行台。还没安装时，可以先在官网看完整研究内容；官网不直接分发案例包。</p>
<details class="tech-details"><summary>案例链接格式</summary><div class="tech-details-body"><p>案例使用 <span class="mono">soma://case/&lt;case-id&gt;?version=&lt;version&gt;</span> 打开。这个链接只负责把案例交给桌面端，不在浏览器里执行研究。</p></div></details>
<h2>导出到别的工具</h2><p>案例包含代码、数据清单、依赖说明和执行指引，可以导出后继续使用。换到其他环境时，要重新检查软件、模型、账号和数据访问权限是否具备。</p>`
  })
}

function docsResults() {
  return docsPage({
    file: 'docs-results.html',
    title: '看懂结果',
    description: 'Soma 的结果、图表、运行记录与结论边界怎么看。',
    heading: '看懂结果<br>也看懂它是怎么来的。',
    lead: '一张图能说明结果，但不能单独说明研究过程。Soma 把结果、数据来源和执行记录放在同一个项目里，方便你判断这个结果能信到什么程度。',
    activeDoc: 'docs-results.html',
    sections: `
<h2>结果与证据</h2><p>一次执行结束后，先看结果文件、运行摘要和校验记录是否都落到了同一个项目里。界面上能展开还不够，文件本身也要能再次打开。</p>${evidenceMap('结果文件、运行记录和数据来源应当彼此对应，并留下可检查的最终回复。')}
<h2>拿到结果，先看这五件事</h2><ol class="doc-steps"><li><b>数据是不是同一份。</b><span>数据集编号、获取范围和参数，能不能对得上这次研究。</span></li><li><b>步骤是不是真的跑完。</b><span>每一步有没有实际输出和完成记录。</span></li><li><b>结果能不能重新打开。</b><span>图表、表格和报告是否来自结果文件，能不能再次读取和核对。</span></li><li><b>结论有没有走得过头。</b><span>数据库事实、模型预测、统计关联和因果解释要分开看。</span></li><li><b>有没有别人复核过。</b><span>复杂研究最好有另一台电脑复跑通过的记录，版本也要和当前研究一致。</span></li></ol>
<h2>导出</h2><p>结果可以报告、图表、数据清单、代码与执行记录的形式导出。导出不保证外部环境自动具备相同依赖或凭证；需要在目标环境重新检查。</p>
<h2>不要这样判断</h2><div class="callout warning"><b>模型说“完成了”，不等于结果已经核对</b><p>模型输出只是过程里的一部分。结果要靠文件、运行记录、数据来源和可重复的步骤来确认。</p></div>`
  })
}

function docsTroubleshooting() {
  return docsPage({
    file: 'docs-troubleshooting.html',
    title: '遇到问题',
    description: 'Soma 安装、模型连接、数据库访问、长时间任务和结果异常的排查说明。',
    heading: '卡住了<br>先从这几处查。',
    lead: '先确认问题发生在哪一步：安装、模型、数据来源、执行还是结果。状态不清楚时，不要反复发送同一个任务。',
    activeDoc: 'docs-troubleshooting.html',
    sections: `
<h2>Windows 提示“未知发布者”</h2><p>Soma ${esc(data.release.version)} 当前安装包尚未完成 Windows 代码签名，因此 Windows 可能显示“未知发布者”。请先确认安装包来自 Soma 官网，并在“版本与校验”页核对文件名、大小和 SHA-256；哈希不一致时不要安装。对代码签名有硬性要求的机构环境，应等待签名版。</p>
<h2>Windows 提示“此应用无法在你的电脑上运行”</h2><p>这条提示最常见的原因是系统不兼容。当前安装包支持 Windows 11、Windows 10 build 19041+ 的 x64 系统，也支持 Windows 11 ARM64 通过系统 x64 模拟运行。Windows 10 ARM64、32 位 Windows 和 Windows 7 / 8.1 无法运行。</p><div class="doc-table"><div><b>先看版本</b><span>按 Win+R，输入 winver。Windows 10 最低要求 build 19041，推荐 22H2；也可以升级到 Windows 11。Windows 10 Home / Pro 已经结束主流支持。</span></div><div><b>再看系统类型</b><span>打开“设置 > 系统 > 关于”，确认处理器架构。Windows 11 ARM64 使用模拟模式，Windows 10 ARM 仍不受支持。</span></div><div><b>安装器也会检查</b><span>新版安装包会在解压前给出同样原因并停止，避免先占用磁盘再失败。</span></div></div><div class="callout"><b>生成兼容性诊断报告</b><p>下载并运行 <a href="assets/diagnose-soma-windows.ps1" download>只读诊断脚本</a>。脚本会输出 Windows 版本、build、位数、真实宿主架构和兼容判断，不读取研究文件、账号令牌或用户目录。</p><p>在 PowerShell 中运行 <code>powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\\diagnose-soma-windows.ps1</code>，报告会保存到桌面。需要核对安装包时，可追加 <code>-InstallerPath "安装包完整路径"</code>。</p></div><p>如果以上版本与架构都满足，先重新从官网下载并核对 SHA-256。仍然失败时，把诊断报告、winver 截图以及“设置 > 系统 > 关于”的系统类型发给客服，不要反复运行同一个安装包。</p>
<h2>登录或模型连接不可用</h2><div class="doc-table"><div><b>验证码没有收到</b><span>确认手机号、信号和短信拦截设置；等待倒计时结束后再获取。Soma 的托管模型随账号使用，不需要填写 API Key 或服务地址。</span></div><div><b>登录后请求失败</b><span>检查网络和账号状态，稍后重试一次。仍失败时保留错误时间与提示，不要反复提交同一个任务。</span></div><div><b>回答中断</b><span>查看运行记录和上下文限制，确认能否继续，不要直接重复发送。</span></div></div>
<h2>数据库打不开</h2><p>公开来源也会限流、维护或要求账号。能选到某个数据库，不代表你已经取得访问权限。遇到需要注册或机构订阅的来源，按来源网站要求处理；不要拿旧缓存冒充本次数据。</p>
<h2>任务很久没有反应</h2><p>先看当前执行到哪一步、最后一次操作是什么、有没有生成文件。如果没有新的进展，先停止并检查记录。反复发送可能造成重复计费、重复写入，或者把不同项目的数据混在一起。</p>
<h2>草稿或结果不见了</h2><p>先停止继续编辑，保留当前项目和会话，记下发生时间、项目名、会话标题和最后一步操作。不要急着重装，以免把还能恢复的现场覆盖掉。</p>
<h2>联系我们前，准备好这些</h2><ul class="check-list"><li>Soma 版本和操作系统版本</li><li>问题发生在安装、启动、模型、数据库还是研究运行</li><li>能复现问题的最短操作步骤</li><li>运行编号、错误提示或日志时间</li><li>是否涉及自有数据、账号或未公开研究内容</li></ul>`
  })
}
function aboutPage() {
  return layout({
    file: 'about.html',
    active: '',
    bodyClass: 'about-page public-aipoch',
    postStyles: `<link rel="stylesheet" href="assets/public-aipoch.css?v=${ASSET_VERSION}" />`,
    title: '关于 Soma',
    description:
      'Soma 是面向生命医学研究的 AI 科研工作台，帮助研究者从问题出发，找到数据和方法，执行分析，最后拿到可以继续使用的成果。',
    body: `
<section class="page-hero about-hero"><div class="wrap about-grid"><div><span class="kicker">关于 Soma</span><h1>把研究做完<br>也把过程留下。</h1><p>科研里最耗时间的，常常不是跑模型，而是把问题说清、找到能用的数据、把方法跑完，再判断结果能不能支撑下一步。Soma 把这些环节放进一个桌面工作台：你可以随时停下来检查，也能从上次的地方接着做。</p></div><figure class="about-visual"><img src="assets/research-cases/soma-spatial-window.webp" alt="Soma 中完成的空间转录组研究项目窗口，保留数据、运行过程和结果"${imageDimensions('soma-spatial-window.webp')} loading="lazy" /></figure></div></section>
<section class="section"><div class="wrap about-grid"><div class="about-statement"><span class="kicker">我们的判断</span><h2>AI 负责执行<br>判断仍由研究者完成。</h2><p>Soma 把数据来源、方法、运行过程和结果放在同一个项目里。模型可以参与理解、规划和执行；数据库事实、预测结果、统计关联和临床解释会分开标注。</p></div><div class="about-principles"><div><span>01</span><b>从问题开始</b><p>先问你想回答什么、手上有哪些数据，再决定用哪些工具。</p></div><div><span>02</span><b>每个结果有出处</b><p>用了哪份数据、怎么做、生成了什么，都能回到原处检查。</p></div><div><span>03</span><b>结果还能继续用</b><p>交付内容包含报告、图表、代码和可以继续修改的项目。</p></div></div></div></section>
<section class="section section-tint"><div class="wrap about-version"><div><span class="kicker">当前版本</span><h2>Soma <b>${esc(data.release.version)}</b></h2><p>${releaseHasMac ? 'Windows 与 macOS 桌面版' : 'Windows 桌面版'}，本地执行，手机号登录，托管模型随账号使用。</p></div><div class="version-facts"><div><span>科研技能</span><b>${number(marketplaceCounts.totalSkills)}</b></div><div><span>研究方向</span><b>${marketplaceCounts.skillGroups}</b></div><div><span>数据来源</span><b>${number(data.databaseSourceCounts.sources)}</b></div><div><span>平台</span><b>${releaseHasMac ? 'Windows / macOS' : 'Windows'}</b></div></div></div></section>
<section class="section about-boundary"><div class="wrap about-grid"><div class="about-statement"><span class="kicker">我们的边界</span><h2>证据到哪里<br>话就说到哪里。</h2></div><ul class="check-list boundary-list"><li>研究结果必须有数据、方法和运行记录支撑。</li><li>演示数据和空模板不会进入结果页。</li><li>模型预测会标明为预测，不写成实验事实。</li><li>数据库账号和机构授权由研究者自行取得。</li><li>证据不足时，不给出临床、致病性或因果结论。</li></ul></div></section>`
  })
}

function legalPage({ file, title, description, heading, lead, sections }) {
  return layout({
    file,
    active: '',
    bodyClass: 'legal-page public-aipoch',
    postStyles: `<link rel="stylesheet" href="assets/public-aipoch.css?v=${ASSET_VERSION}" />`,
    title: `${title} · Soma`,
    description,
    body: `<section class="legal-hero"><div class="wrap narrow"><span class="kicker">${title}</span><h1>${heading}</h1><p>${lead}</p><span class="legal-date">最后更新：2026-10-29</span></div></section><section class="section legal-section"><div class="wrap narrow prose">${sections}</div></section>`
  })
}

function termsPage() {
  return legalPage({
    file: 'terms.html',
    title: '使用条款',
    description: 'Soma 官网与桌面产品的使用边界、研究责任与第三方服务说明。',
    heading: '使用条款',
    lead: '本页说明 Soma 官网与桌面产品的基本使用边界，以及付费积分包的购买、使用和退款规则。',
    sections: `<h2>1. 服务对象</h2><p>Soma 面向具备相应科研训练与判断能力的研究人员。产品输出不构成医疗建议、临床诊断，也不代替研究者对结论作出判断。</p><h2>2. 官网信息</h2><p>官网是静态信息网站，不提供登录、账号注册或支付。研究与结果生成发生在 Soma 桌面端。官网只提供产品说明和下载指引。</p><h2>3. 桌面产品与账号</h2><p>使用发送消息或账号功能时，需要手机号和短信验证码登录；仅浏览界面、技能市场和数据连接不需要先登录。当前收取的账号信息用于身份识别、会话恢复和服务安全。官网不在浏览器中创建或登录桌面账号。</p><h2>4. 研究数据</h2><p>Soma 不自带研究数据。研究使用的第三方公开数据，其使用许可、访问条件和再分发限制由来源方决定。产品内展示的来源信息反映接入时的核查结果，不替代你针对具体用途再做核查。</p><h2>5. 研究责任</h2><p>研究者对研究设计、数据使用、统计解释、论文写作、临床决策和最终结论承担责任。不得将 Soma 的输出直接作为临床诊疗依据。</p><h2>6. 第三方服务</h2><p>模型、文献数据库、公共组学来源和其他第三方服务可能中断、限流或调整规则。Soma 不保证这些服务始终可用，也不替代你取得账号、接口额度或机构订阅。</p><h2>7. 运营主体与联系方式</h2><p>本站及 Soma 桌面产品由西安市高新区格物致知广告部（个体工商户）运营，统一社会信用代码 92610131MAK19R744W，注册地址：西安市高新区丈八街办枫林路2号创新数码时空A211室。客服邮箱：1036395054@qq.com；客服微信：18949579610。</p><h2>8. 付费、退款与取消</h2><p>Soma 当前通过桌面端账户页销售积分包，具体点数、价格和适用服务以付款时账户页展示为准。支付由桌面端向微信支付发起；官网不收集支付密码、短信验证码或银行卡信息。退款与取消规则以<a href="refund.html">退款与取消政策</a>为准：未使用且未消耗的积分包可在购买后 7 日内通过客服邮箱申请全额退款；已使用、已消耗的积分或其他已交付数字内容不支持无理由退款。因重复支付、支付异常或未交付产生的订单，核实后全额退款。我们会在收到完整申请后 7 个工作日内处理并回复。</p><h2>9. 变更</h2><p>产品、价格状态和官网信息会随版本更新。当前可用资源和服务范围，以对应版本中的说明为准。</p>`
  })
}

function privacyPage() {
  return legalPage({
    file: 'privacy.html',
    title: '隐私说明',
    description: 'Soma 官网与桌面端的数据处理边界。',
    heading: '隐私说明',
    lead: '官网不要求注册，也不接收上传。桌面端账号和托管模型会按产品内说明处理必要数据。',
    sections: `<h2>1. 本官网</h2><p>官网是静态信息站，不要求注册，不提供上传，不接入广告或第三方行为分析。访问日志由托管服务器按其安全和运维规则处理。</p><h2>2. 桌面端账号</h2><p>桌面端使用手机号和短信验证码登录。手机号、登录会话和登录记录由 Soma 运营服务处理，用于身份识别、会话恢复和服务安全。官网不代替桌面端登录。</p><h2>3. 托管模型与研究数据</h2><p>研究问题、文件、运行结果和会话记录主要保存在你的电脑上。使用 Soma 托管模型时，完成任务所需的对话内容会发送到 Soma 配置的模型服务；使用数据库或导出功能时，相关数据也可能发送到对应外部环境。发送敏感数据或未公开研究材料前，请先确认目标服务的条款。</p><h2>4. 第三方来源</h2><p>模型服务商、短信服务、文献数据库、公共数据来源和云服务各有自己的隐私与使用规则。Soma 不能替用户确认或替代这些来源的授权。</p><h2>5. 研究合规</h2><p>涉及人类受试者、患者数据、伦理审批或受控数据的研究，由研究者和所属机构负责满足适用法规与授权要求。</p><h2>6. 个人信息处理者</h2><p>本站及 Soma 桌面产品的个人信息处理者为西安市高新区格物致知广告部（个体工商户），统一社会信用代码 92610131MAK19R744W，注册地址：西安市高新区丈八街办枫林路2号创新数码时空A211室。联系邮箱：1036395054@qq.com；联系微信：18949579610。</p><h2 id="rights">7. 你的个人信息权利</h2><p>你可以通过客服邮箱 1036395054@qq.com 或客服微信 18949579610 申请查询、更正、复制、删除你的个人信息，撤回已作出的同意，或注销账号。为保护账号安全，我们会在核验身份后处理；除法律另有规定外，将在收到请求后 15 个工作日内完成并回复。依法需要留存的信息，将在法定期限届满后删除或匿名化。</p>`
  })
}
function refundPage() {
  return legalPage({
    file: 'refund.html',
    title: '退款与取消政策',
    description: 'Soma 付费服务的退款、取消与处理时限说明。',
    heading: '退款与取消政策',
    lead: '本页说明 Soma 付费积分包的退款条件、申请方式和处理时限，适用于通过桌面端账户页完成支付的订单。',
    sections: `<h2>1. 适用范围</h2><p>本政策适用于由西安市高新区格物致知广告部（个体工商户）提供并通过 Soma 桌面端账户页销售的付费数字服务，目前为账号积分包。实体商品不在本政策范围内。</p><h2>2. 可退款情形</h2><p>未使用且未消耗的积分包在购买后 7 日内，可申请全额退款。因重复支付、支付异常或服务未能交付导致的订单，不受 7 日限制，核实后全额退款。</p><h2>3. 不支持无理由退款的情形</h2><p>已使用或已消耗的积分、已交付的数字内容、已完成的定制服务，以及购买前已明确标注不可退款的促销项目，不支持无理由退款。法律另有规定的除外。</p><h2>4. 如何申请</h2><p>请通过客服邮箱 1036395054@qq.com 或客服微信 18949579610 提交退款申请，并提供订单号、支付时间和退款原因。我们可能需要你补充核验信息，但不会索取支付密码或短信验证码。</p><h2>5. 处理时限</h2><p>我们会在收到完整申请后 7 个工作日内完成审核并回复。审核通过后，退款将按原支付渠道退回；到账时间以支付机构处理为准，通常为 1 至 15 个工作日。</p><h2>6. 取消与争议</h2><p>未支付的订单可自行取消，超过支付时限会自动关闭。对退款结果有异议的，可再次通过上述客服渠道申诉；我们会在 7 个工作日内答复。争议处理适用中华人民共和国法律。</p><h2>7. 运营主体</h2><p>西安市高新区格物致知广告部（个体工商户），统一社会信用代码 92610131MAK19R744W，注册地址：西安市高新区丈八街办枫林路2号创新数码时空A211室。</p>`
  })
}
function integrityPage() {
  const unsigned =
    data.release.signature?.authenticode === 'NotSigned' ||
    data.release.blockers.includes('WINDOWS_INSTALLER_UNSIGNED')
  const checksumsHref = data.release.source?.checksumsUrl ?? '/app/stable/SHA256SUMS.txt'
  const signatureState = (platform) => {
    if (platform === 'win-x64') return unsigned ? '尚未接入' : '已签名'
    const status = data.release.signature?.platforms?.[platform]
    if (!status || status.status === 'not-recorded') return '未记录（不得视为已签名或已公证）'
    if (status.notarized === true) return 'Developer ID + 公证'
    return 'Developer ID 已记录，公证状态未知'
  }
  const downloadRows = releaseDownloadList
    .map((download) => {
      const href = download.url.startsWith('http')
        ? `${download.url}${download.url.includes('?') ? '&' : '?'}src=website`
        : download.url
      const compatibility = download.platform === 'win-x64' ? WINDOWS_INSTALLER_DATA_ATTRIBUTE : ''
      return `<h3>${esc(download.label)}</h3><div class="integrity-table"><div><span>安装包</span><b class="mono">${esc(download.file)}</b></div><div><span>文件大小</span><b>${bytes(download.bytes)}</b></div><div><span>SHA-256</span><b class="mono break">${esc(download.sha256)}</b></div><div><span>签名状态</span><b>${esc(signatureState(download.platform))}</b></div></div><p><a class="text-link" href="${attr(href)}"${compatibility}>直接下载 ${esc(download.label)} ${icon('arrow')}</a></p>`
    })
    .join('')
  const verificationSteps = [
    '<li><b>从官网下载。</b><span>只使用 Soma 官网提供的安装包，不要使用第三方转存。</span></li>',
    '<li><b>核对文件大小。</b><span>与上方对应平台的字节数一致，再进行哈希计算。</span></li>',
    windowsDownload
      ? `<li><b>Windows 计算哈希。</b><span>在 PowerShell 中运行 <code>Get-FileHash .\\${esc(windowsDownload.file)} -Algorithm SHA256</code>。</span></li>`
      : '',
    releaseHasMac
      ? `<li><b>macOS 计算哈希。</b><span>在终端运行 <code>shasum -a 256 ~/Downloads/Soma-${esc(data.release.version)}-mac-arm64.dmg</code>（Intel 版把 arm64 换成 x64）。</span></li>`
      : '',
    '<li><b>与上方数值比对。</b><span>哈希完全一致，说明文件没有在传输过程中被替换或损坏。</span></li>'
  ]
    .filter(Boolean)
    .join('')
  return layout({
    file: 'integrity.html',
    active: '',
    bodyClass: 'integrity-page public-aipoch',
    postStyles: `<link rel="stylesheet" href="assets/public-aipoch.css?v=${ASSET_VERSION}" />`,
    title: '版本与校验 · Soma',
    description: `Soma ${platformSummary} 当前版本、安装包信息、SHA-256 校验值和核对方法。`,
    body: `
<section class="page-hero page-hero-compact"><div class="wrap page-hero-grid"><div><span class="kicker">VERSION &amp; CHECKSUM</span><h1>安装包信息<br>公开可查。</h1><p>这一页给需要核对安装包的人看：当前版本、文件名、大小和 SHA-256。普通使用不需要先读这里。</p></div><div class="page-fact ok"><b>v${esc(data.release.version)}</b><span>${releaseHasMac ? '桌面版' : 'Windows 桌面版'}</span><small>${platformSummary}</small></div></div></section>
<section class="section section-tight-top"><div class="wrap integrity-layout"><div class="integrity-main">
  <h2>当前版本</h2><div class="integrity-table"><div><span>产品版本</span><b>${esc(data.release.version)}</b></div><div><span>平台</span><b>${platformSummary}</b></div><div><span>发布状态</span><b>${data.release.releaseEligible ? '正式稳定版' : '内部例外 / 非正式'}</b></div></div>${downloadRows}
  <h2>怎样核对安装包</h2><ol class="doc-steps">${verificationSteps}</ol>
<h2>目录口径</h2><div class="doc-table"><div><b>科研技能</b><span>产品内共 ${number(marketplaceCounts.totalSkills)} 项科研技能，覆盖 ${marketplaceCounts.skillGroups} 个研究方向。官网公开每项技能的说明页、文件清单与下载包；下载包可用不等于依赖已经满足，实际安装状态以 Soma 内的检查和运行结果为准。</span></div><div><b>数据来源</b><span>${number(data.databaseSourceCounts.sources)} 个来源、${data.connectorCounts.catalog} 条接入通道。可检索不代表已有访问权限，取数前仍需核对来源许可与账号条件。</span></div></div>
</div><aside class="integrity-aside"><span class="kicker">安全下载</span><h3>只从官网获取安装包。</h3><p>不要使用网盘转存、第三方下载站或他人发送的安装文件。若哈希不一致，请停止安装并重新下载。</p>${unsigned ? '<p><b>Windows 签名状态：</b>当前安装包尚未完成 Windows 代码签名，Windows 可能显示“未知发布者”。需要强制签名合规的机构环境请等待签名版。</p>' : ''}${releaseHasMac ? '<p><b>macOS 签名状态：</b>只有记录并通过 Developer ID 与公证的包才是正式版；未记录或未公证的候选包不得对外宣称已签名。</p>' : ''}<a class="text-link" href="${attr(checksumsHref)}">下载 SHA256SUMS ${icon('arrow')}</a><a class="text-link" href="docs-install.html">选择平台下载 ${icon('arrow')}</a></aside></div></section>`
  })
}

function notFoundPage() {
  return layout({
    file: '404.html',
    active: '',
    noindex: true,
    bodyClass: 'not-found-page public-aipoch',
    postStyles: `<link rel="stylesheet" href="assets/public-aipoch.css?v=${ASSET_VERSION}" />`,
    title: '页面不存在 · Soma',
    description: '请求的 Soma 页面不存在。',
    body: `<section class="not-found"><div class="wrap"><span class="error-code">404</span><h1>这条路径没有留下记录。</h1><p>页面可能已移动，或链接本身有误。可以回到产品首页，或从文档重新开始。</p><div class="hero-actions"><a class="btn btn-ink" href="index.html">返回首页</a><a class="btn btn-outline" href="docs.html">打开使用文档</a></div></div></section>`
  })
}

function invitePage() {
  return layout({
    file: 'invite.html',
    active: '',
    noindex: true,
    bodyClass: 'invite-page public-aipoch',
    postStyles: `<link rel="stylesheet" href="assets/public-aipoch.css?v=${ASSET_VERSION}" />`,
    title: 'Soma 邀请 · 一起把研究做完',
    description:
      '查看 Soma 邀请码、双方奖励与下载方式。官网不登录，邀请码在 Soma 桌面端用手机号登录后兑换。',
    extraScript: `<script src="assets/invite.js?v=${ASSET_VERSION}" defer></script>`,
    body: `
<section class="invite-hero">
  <div class="wrap invite-grid">
    <div class="invite-copy">
      <span class="status-pill"><i></i>SOMA / INVITATION</span>
      <h1>一份邀请<br>一起把研究<span class="mark">做完</span>。</h1>
      <p class="invite-lede">把 Soma 交给一位正在做研究的同事。对方下载桌面端、用手机号登录，再输入你的邀请码；奖励会直接进入双方的点数账户。</p>
      <div class="invite-principles">
        <div><span>01</span><b>官网只做说明</b><p>这里负责介绍邀请和引导下载，不在浏览器里创建账号。</p></div>
        <div><span>02</span><b>登录后兑换</b><p>邀请码在 Soma 账号页输入，奖励和服务端记录同步完成。</p></div>
        <div><span>03</span><b>奖励进账户</b><p>具体点数以邀请码读取到的实时配置和桌面端显示为准。</p></div>
      </div>
    </div>
    <aside class="invite-ticket" aria-live="polite">
      <div class="invite-ticket-head"><span>SOMA / INVITE PASS</span><span data-invite-state>正在读取</span></div>
      <div class="invite-ticket-title"><span>你的邀请码</span><strong data-invite-code>—</strong></div>
      <p class="invite-ticket-message" data-invite-message>正在读取这张邀请的实时信息…</p>
      <dl class="invite-rewards">
        <div><dt>新用户获得</dt><dd data-invitee-reward>—</dd></div>
        <div><dt>邀请人获得</dt><dd data-inviter-reward>—</dd></div>
      </dl>
      <div class="invite-ticket-actions">
        <a class="btn btn-ink" href="${attr(installerHref)}"${windowsInstallerAttributes}>下载 Soma ${icon('download')}</a>
        <button class="btn btn-outline invite-copy-code" type="button" data-copy-invite-code disabled>复制邀请码</button>
      </div>
      <div class="invite-ticket-foot"><span>官网不保存登录态</span><span data-invite-visibility>等待邀请码</span></div>
    </aside>
  </div>
</section>

<section class="section invite-steps-section">
  <div class="wrap">
    <div class="split-head">
      <div class="section-head"><span class="kicker">怎么领取</span><h2>三步完成兑换<br>然后开始一项研究。</h2></div>
      <p>邀请码不需要在官网兑换。先把 Soma 装到电脑上，再用手机号和短信验证码登录；账号页会显示这张邀请是否仍然可用。</p>
    </div>
    <div class="invite-step-grid">
      <article class="invite-step"><span>01</span><h3>下载桌面端</h3><p>从 Soma 官网下载${releaseHasMac ? ' Windows 或 macOS 版' : ' Windows 版'}，安装后使用手机号和短信验证码登录。</p></article>
      <article class="invite-step"><span>02</span><h3>手机号登录</h3><p>在 Soma 桌面端完成手机号和短信验证码登录。官网不需要账号，也不会在浏览器中接管登录。</p></article>
      <article class="invite-step"><span>03</span><h3>输入邀请码</h3><p>打开账号页，粘贴这张邀请码。兑换成功后，奖励会写入服务端点数账本，后续使用和记录都能核对。</p></article>
    </div>
  </div>
</section>

<section class="section section-tint invite-guide-section">
  <div class="wrap invite-guide">
    <div>
      <span class="kicker">邀请边界</span>
      <h2>奖励怎么发<br>先说明白。</h2>
      <ul class="invite-checklist">
        <li>邀请码只适用于 Soma 桌面端，官网不提供兑换按钮。</li>
        <li>一个账号能否兑换、双方各得多少，以服务端实时配置为准。</li>
        <li>邀请奖励与活动奖励是否叠加，由对应活动规则决定。</li>
        <li>若账号注销，邀请关系、提交证据与截图会按隐私政策清理。</li>
      </ul>
    </div>
    <div class="invite-lookup-card">
      <span class="kicker">查看另一张邀请</span>
      <h3>手上是另一张邀请？</h3>
      <p>输入邀请码后，这个页面会读取对应的奖励配置。邀请码只会用于展示和复制，不会在官网替你登录或发奖。</p>
      <form class="invite-lookup-form" data-invite-lookup>
        <label for="invite-lookup-code">邀请码</label>
        <div><input id="invite-lookup-code" name="code" autocomplete="off" spellcheck="false" maxlength="64" placeholder="例如 SOMA7K2X9Q" /><button class="btn btn-ink" type="submit">读取邀请 ${icon('arrow')}</button></div>
      </form>
      <button class="text-link invite-share-link" type="button" data-copy-invite-link disabled>复制当前邀请链接 ${icon('copy')}</button>
    </div>
  </div>
</section>

<section class="section invite-endnote">
  <div class="wrap invite-endnote-inner">
    <span class="kicker">从邀请到研究</span>
    <h2>把邀请发给<br>正在做研究的同事。</h2>
    <div class="invite-endnote-links"><a class="btn btn-ink" href="${attr(installerHref)}"${windowsInstallerAttributes}>下载 Soma ${icon('arrow')}</a><a class="text-link" href="docs-results.html">看懂一次研究怎样交付 ${icon('arrow')}</a></div>
  </div>
</section>`
  })
}

function sitemap(pageFiles, lastModified = null) {
  const pages = pageFiles.filter((file) => file !== '404.html' && file !== 'invite.html')
  const lastmod = lastModified ? `<lastmod>${esc(lastModified)}</lastmod>` : ''
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${pages.map((page) => `  <url><loc>${SITE_URL}/${page === 'index.html' ? '' : page}</loc>${lastmod}</url>`).join('\n')}\n</urlset>\n`
}

function llmsTxt() {
  const updated = SITE_LAST_MODIFIED
    ? new Date(SITE_LAST_MODIFIED).toISOString().slice(0, 10)
    : '未记录'
  const cases = researchCases
    .map((item) => `- [${item.title}](${SITE_URL}/${item.file})：${item.homeSummary}`)
    .join('\n')
  return `# Soma

> Soma 是面向生命医学研究的本地 AI 科研工作台。它把研究问题、文献与公共数据、分析方法、运行过程和可核对的结果放在同一个桌面项目里。

Canonical: ${SITE_URL}/
Language: zh-CN
Last updated: ${updated}

## 产品事实

- 产品名称：Soma
- 产品形态：${releaseHasMac ? 'Windows 10 19041+/11 x64、Win11 ARM64 模拟运行与 macOS 12+ 桌面应用' : 'Windows 10 19041+/11 x64、Win11 ARM64 模拟运行桌面应用'}，研究分析在本机执行
- 主要用户：研究生、博士后、临床研究者、生物信息分析人员和科研团队
- 当前版本：${data.release.version}
- 下载地址：${absoluteUrl(installerUrl)}
- 收费方式：免费下载；模型调用按点数计费，具体价格以桌面端账户页为准
- 产品内科研技能：${number(marketplaceCounts.totalSkills)} 项，覆盖 ${marketplaceCounts.skillGroups} 个研究方向
- 科研数据来源：${number(data.databaseSourceCounts.sources)} 个；接入通道 ${data.connectorCounts.catalog} 条
- 官网是静态信息站，不提供浏览器内登录、上传或支付

## 核心能力

- 从研究问题出发，组织文献检索、研究设计、数据来源和分析步骤
- 支持公共数据挖掘、单细胞、空间转录组、病理、生存分析和统计复核等任务
- 在本机执行分析，保留输入、参数、图表、结果文件与运行记录
- 把数据事实、模型生成内容、统计关联和临床解释分开标注
- 通过技能和数据来源目录，帮助研究者判断方法是否适用

## 真实研究案例

${cases}

## 官方入口

- [首页](${SITE_URL}/)：产品定位、主要能力和下载入口
- [研究案例](${SITE_URL}/research-cases.html)：来自公开数据的完整研究过程
- [教程](${SITE_URL}/tutorials.html)：从第一次研究到公共数据、生信分析和结果复核
- [使用指南](${SITE_URL}/docs.html)：安装、研究创建、模型、点数、结果和排错
- [科研技能库](${SITE_URL}/skills.html)：全部 ${number(marketplaceCounts.totalSkills)} 项科研技能的详情与下载包
- [科研数据](${SITE_URL}/databases.html)：${number(data.databaseSourceCounts.sources)} 个科研数据来源与访问条件
- [版本与校验](${SITE_URL}/integrity.html)：安装包版本、大小和 SHA-256
- [关于 Soma](${SITE_URL}/about.html)：产品判断与运营主体

## 使用边界

- Soma 不替代研究者的研究设计、统计判断、论文责任或临床决策。
- 公开数据能否使用取决于来源方的许可、访问条件和机构要求。
- 模型生成的结论需要回到数据、方法、运行记录和结果文件中核对。
- 案例展示用于说明研究方法与可复现流程，不构成临床诊断、用药或预后建议。
- 安装包尚未完成 Windows 代码签名时，Windows 可能显示“未知发布者”；请从官网下载并核对 SHA-256。

## 引用与联系

- 引用本网站时，请使用名称“Soma”和网址 ${SITE_URL}/
- 运营主体：西安市高新区格物致知广告部（个体工商户）
- 客服邮箱：${CONTACT_EMAIL}
- 使用条款：${SITE_URL}/terms.html
- 隐私说明：${SITE_URL}/privacy.html
`
}

function buildAssets() {
  if (!caseStorePublic) return
  for (const item of data.cases) {
    for (const figure of item.figures) {
      const relativeSource = figure.source
        .replace(`${REPO_ROOT}\\`, '')
        .replace(`${REPO_ROOT}/`, '')
        .replaceAll('\\', '/')
      if (!existsSync(join(REPO_ROOT, relativeSource))) {
        throw new Error(`Missing case figure: ${relativeSource}`)
      }
      copy(relativeSource, figure.file)
    }
  }
}

async function ensureCaseThumbnails() {
  const sourceDirectory = join(WEBSITE_ROOT, 'assets', 'research-cases')
  const targetDirectory = join(sourceDirectory, 'thumbs')
  mkdirSync(targetDirectory, { recursive: true })
  for (const item of researchCases) {
    const source = join(sourceDirectory, item.cover)
    const target = join(targetDirectory, item.cover)
    if (existsSync(target) && statSync(target).mtimeMs >= statSync(source).mtimeMs) {
      continue
    }
    await sharp(source)
      .resize({ width: 900, withoutEnlargement: true })
      .webp({ quality: 78, effort: 5 })
      .toFile(target)
  }
}

function pruneUnpublishedCasePages() {
  const published = new Set(caseStorePublic ? data.cases.map((item) => `case-${item.id}.html`) : [])
  for (const hidden of ['cases.html', 'docs-cases.html', 'tutorial-case-replay.html']) {
    if (!caseStorePublic && existsSync(join(WEBSITE_ROOT, hidden))) {
      unlinkSync(join(WEBSITE_ROOT, hidden))
    }
  }
  for (const file of readdirSync(WEBSITE_ROOT)) {
    if (file.startsWith('case-') && file.endsWith('.html') && !published.has(file)) {
      unlinkSync(join(WEBSITE_ROOT, file))
    }
  }
  const publishedIds = new Set(caseStorePublic ? data.cases.map((item) => item.id) : [])
  const figuresRoot = join(WEBSITE_ROOT, 'assets', 'figures')
  if (!existsSync(figuresRoot)) return
  for (const directory of readdirSync(figuresRoot, { withFileTypes: true })) {
    if (directory.isDirectory() && !publishedIds.has(directory.name)) {
      rmSync(join(figuresRoot, directory.name), { recursive: true, force: true })
    }
  }
}

function pruneUnpublishedSkillPages() {
  const published = new Set(webSkillCatalog.map((skill) => skill.detailFile))
  for (const file of readdirSync(WEBSITE_ROOT)) {
    if (file.startsWith('skill-') && file.endsWith('.html') && !published.has(file)) {
      unlinkSync(join(WEBSITE_ROOT, file))
    }
  }
  const legacyCatalog = join(WEBSITE_ROOT, 'assets', 'catalog.js')
  if (existsSync(legacyCatalog)) unlinkSync(legacyCatalog)
}

function pruneRetiredPages() {
  const retired = [join(WEBSITE_ROOT, 'quality.html'), join(WEBSITE_ROOT, 'specialists.html')]
  for (const file of retired) {
    if (existsSync(file)) unlinkSync(file)
  }
}

const LEGACY_SKILL_REDIRECT_MARKER = '<!-- soma-legacy-redirect -->'

// 1.6.0 and earlier published one page per skill. The catalogue now lives in the desktop app,
// so those URLs terminate here until Nginx answers them with a permanent redirect. Keeping a
// 200 + meta-refresh instead of a 404 preserves bookmarks and lets crawlers follow the move.
function writeLegacySkillRedirects(publishedSkillFiles = new Set()) {
  const listPath = join(WEBSITE_ROOT, 'data', 'legacy-skill-pages.txt')
  if (!existsSync(listPath)) return 0
  const files = readFileSync(listPath, 'utf8')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .map((url) => new URL(url).pathname.replace(/^\//u, ''))
    .filter((file) => /^skill-[a-z0-9-]+\.html$/u.test(file))
    .filter((file) => !publishedSkillFiles.has(file))
  for (const file of files) {
    write(
      file,
      `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<meta name="robots" content="noindex, follow" />
<link rel="canonical" href="${SITE_URL}/skills.html" />
<meta http-equiv="refresh" content="0; url=skills.html" />
<title>方法说明已移至技能市场 · Soma</title>
${LEGACY_SKILL_REDIRECT_MARKER}
</head>
<body><p>这项方法的说明已并入 <a href="skills.html">技能市场</a>，正在跳转。</p></body>
</html>
`
    )
  }
  return files.length
}

function writeSecurityTxt() {
  // The published security contact is the operator support address already served in production.
  // Defaulting it here keeps an ordinary rebuild (no shell env) from silently deleting a live file.
  const publication = securityTxtPublication({
    ...process.env,
    SOMA_SECURITY_CONTACT: process.env.SOMA_SECURITY_CONTACT?.trim() || 'mailto:1036395054@qq.com',
    SOMA_SECURITY_EXPIRES:
      process.env.SOMA_SECURITY_EXPIRES?.trim() ||
      new Date(Date.now() + 300 * 86_400_000).toISOString(),
    SOMA_SECURITY_POLICY:
      process.env.SOMA_SECURITY_POLICY?.trim() || 'https://soma.restin.top/privacy.html'
  })
  const targets = [
    join(WEBSITE_ROOT, '.well-known', 'security.txt'),
    join(WEBSITE_ROOT, 'security.txt')
  ]
  if (!publication.publish) {
    for (const target of targets) {
      // Remove only a file this build generated; never touch an operator-managed one.
      if (existsSync(target) && readFileSync(target, 'utf8').startsWith('# Generated by')) {
        unlinkSync(target)
      }
    }
    console.log('[website] ' + publication.reason)
    return
  }
  for (const target of targets) {
    mkdirSync(dirname(target), { recursive: true })
    writeFileSync(target, publication.content)
  }
  console.log('[website] published /security.txt and /.well-known/security.txt')
}

async function main() {
  pruneUnpublishedCasePages()
  pruneUnpublishedSkillPages()
  pruneRetiredPages()
  const skillDistribution = await prepareSkillDistribution({
    skills: webSkillCatalog,
    repoRoot: REPO_ROOT,
    websiteRoot: WEBSITE_ROOT
  })
  skillDistributionById = skillDistribution.byId
  await ensureCaseThumbnails()
  buildAssets()
  writeSecurityTxt()
  const pages = [
    ['index.html', homePageAipoch()],
    ['research-cases.html', researchCasesPageAipoch()],
    ...researchCases.map((item) => [item.file, researchCasePage(item)]),
    ...(caseStorePublic
      ? [
          ['cases.html', casesPage()],
          ...data.cases.map((item, index) => [`case-${item.id}.html`, casePage(item, index)])
        ]
      : []),
    ['skills.html', skillsPage()],
    ...webSkillCatalog.map((skill) => [skill.detailFile, skillDetailPage(skill)]),

    ['databases.html', connectorsPage()],
    ['tutorials.html', tutorialsPage()],
    ['tutorial-first-research.html', tutorialFirstResearch()],
    ...(caseStorePublic ? [['tutorial-case-replay.html', tutorialCaseReplay()]] : []),
    ['tutorial-public-data.html', tutorialPublicData()],
    ['tutorial-bioinformatics.html', tutorialBioinformatics()],
    ['tutorial-evidence-writing.html', tutorialEvidenceWriting()],
    ['tutorial-account-points.html', tutorialAccountPoints()],
    ['tutorial-troubleshooting.html', tutorialTroubleshooting()],
    ['docs.html', docsHub()],
    ['docs-install.html', docsInstall()],
    ['docs-research.html', docsResearch()],
    ['docs-resources.html', docsResources()],
    ['docs-agents.html', docsAgents()],
    ['docs-models.html', docsModels()],
    ...(caseStorePublic ? [['docs-cases.html', docsCases()]] : []),
    ['docs-billing.html', docsBilling()],
    ['docs-results.html', docsResults()],
    ['docs-troubleshooting.html', docsTroubleshooting()],
    ['invite.html', invitePage()],
    ['about.html', aboutPage()],
    ['terms.html', termsPage()],
    ['privacy.html', privacyPage()],
    ['refund.html', refundPage()],
    ['integrity.html', integrityPage()],
    ['404.html', notFoundPage()]
  ]
  for (const [file, content] of pages) write(file, content)
  write(
    'connectors.html',
    `<!doctype html>\n<html lang="zh-CN">\n<head>\n<meta charset="utf-8" />\n<meta name="viewport" content="width=device-width, initial-scale=1" />\n<meta name="robots" content="noindex, follow" />\n<title>正在前往数据连接 · Soma</title>\n<link rel="canonical" href="${SITE_URL}/databases.html" />\n<meta http-equiv="refresh" content="0; url=databases.html" />\n</head>\n<body><p>正在前往 <a href="databases.html">数据连接</a>。</p></body>\n</html>\n`
  )
  const publishedSkillFiles = new Set(webSkillCatalog.map((skill) => skill.detailFile))
  const legacyRedirects = writeLegacySkillRedirects(publishedSkillFiles)
  write('llms.txt', llmsTxt())
  write(`${INDEXNOW_KEY}.txt`, `${INDEXNOW_KEY}\n`)
  write(
    'sitemap.xml',
    sitemap(
      pages.map(([file]) => file),
      SITE_LAST_MODIFIED
    )
  )
  write('robots.txt', `User-agent: *\nAllow: /\nSitemap: ${SITE_URL}/sitemap.xml\n`)
  write(
    'README.md',
    `# Soma 官网

生成：

\`\`\`powershell
npm run website:sync-cases
node website/scripts/build-site.mjs
\`\`\`

本地验收：

\`\`\`powershell
python -m http.server 4173 --bind 127.0.0.1 --directory website
node website/scripts/verify-site.mjs --base-url=http://127.0.0.1:4173
node website/scripts/verify-catalog-truth.mjs
node website/scripts/verify-visual-contract.mjs
\`\`\`

数据来自产品源码、云端技能目录、科研数据源目录、接入通道、案例包和发布账本。案例数据保留在仓库中，但 GA 默认不生成案例页、案例卡片或 sitemap 条目；只有显式设置 \`SOMA_CASE_STORE_PUBLIC=true\` 才会重新上架。不要手工修改生成后的 HTML，也不要把 \`scripts/\`、\`data/\`、\`README.md\`、安装包或旧资源上传到生产目录。

- 规范技能目录：${marketplaceCounts.totalSkills}
- 用户可选技能：${marketplaceCounts.userSelectableSkills}
- Soma 技能库：${marketplaceCounts.localLibrarySkills}
- 预装技能：${data.skillCounts.preinstalled}（${data.skillCounts.preinstalledBrowsable} 可见 + ${data.skillCounts.runtimeInternal} 运行环境内部）
- Soma 技能库可安装：${data.skillCounts.onDemand}
- Soma 云市场导入技能：${marketplaceCounts.cloudSkills}
- 可安装总量：${marketplaceCounts.installableSkills}
- 技能研究方向：${marketplaceCounts.skillGroups}
- 官网完整技能详情与下载包：${webSkillCatalog.length}
- 本次新生成技能包：${skillDistribution.generated}
- 科研数据来源：${data.databaseSourceCounts.sources}
- 数据接入通道：${data.connectorCounts.catalog}
- 研究方向：${data.databaseSourceCounts.categories}
- 案例商店：${caseStorePublic ? '公开' : '隐藏（GA 默认）'}
- 产品版本：${data.release.version}
- 发布资格：${data.release.releaseEligible}
- LLM 索引：llms.txt

口径说明：安装包只带必须的预装集；官网为 ${webSkillCatalog.length} 项技能提供独立说明页和可下载安装包。数据连接的来源数量与接入通道数量不是同一层级，页面和文案不得混用。
`
  )
  console.log(
    `[website] generated ${pages.length} pages + ${legacyRedirects} legacy redirects + sitemap (caseStore=${caseStorePublic ? 'public' : 'hidden'})`
  )
  console.log(
    `[website] canonicalSkills=${marketplaceCounts.totalSkills} userSelectableSkills=${marketplaceCounts.userSelectableSkills} localLibrarySkills=${marketplaceCounts.localLibrarySkills} cloudSkills=${marketplaceCounts.cloudSkills} installableSkills=${marketplaceCounts.installableSkills} preinstalled=${data.skillCounts.preinstalled} preinstalledBrowsable=${data.skillCounts.preinstalledBrowsable} runtimeInternal=${data.skillCounts.runtimeInternal} groups=${marketplaceCounts.skillGroups} displayGroups=${marketplaceCounts.displaySkillGroups} databaseSources=${data.databaseSourceCounts.sources} channels=${data.connectorCounts.catalog} cases=${caseStorePublic ? data.cases.length : 'hidden'} releaseEligible=${data.release.releaseEligible}`
  )
}

await main()
