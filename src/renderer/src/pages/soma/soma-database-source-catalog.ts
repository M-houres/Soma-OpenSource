import {
  SOMA_DATABASE_SOURCES,
  type SomaDatabaseAccessPath,
  type SomaDatabaseSource
} from './soma-database-sources.generated'
import {
  presentSomaDatabaseConnector,
  SOMA_DATABASE_CONNECTOR_IDS
} from './soma-database-connector-map'

export type SomaDatabaseSourceDomain = {
  id: string
  // Legacy catalog categories that roll up into this display group. Keeping the ids stable
  // avoids rewriting 248 audited source records when only the presentation grouping changes.
  sourceCategoryIds: readonly string[]
  zhLabel: string
  enLabel: string
  zhDescription: string
  enDescription: string
}

export const SOMA_DATABASE_SOURCE_DOMAINS: readonly SomaDatabaseSourceDomain[] = [
  {
    id: 'clinical-population',
    sourceCategoryIds: ['clinical-population'],
    zhLabel: '临床与人群',
    enLabel: 'Clinical & population',
    zhDescription: '队列、登记库、临床试验与公开健康调查',
    enDescription: 'Cohorts, registries, clinical trials and public health surveys'
  },
  {
    id: 'genomics-omics',
    sourceCategoryIds: ['genomics-omics'],
    zhLabel: '基因组与组学',
    enLabel: 'Genomics & omics',
    zhDescription: '基因组、转录组、单细胞、表观与多组学资源',
    enDescription: 'Genome, transcriptome, single-cell, epigenomic and multi-omic resources'
  },
  {
    id: 'protein-pathway',
    sourceCategoryIds: ['protein-structure', 'protein-pathway'],
    zhLabel: '分子与通路',
    enLabel: 'Molecules & pathways',
    zhDescription: '蛋白结构、互作、通路、蛋白组与代谢组资源',
    enDescription: 'Protein structures, interactions, pathways, proteomics and metabolomics'
  },
  {
    id: 'drug-toxicology',
    sourceCategoryIds: ['drug-toxicology', 'chemistry-knowledge'],
    zhLabel: '药物与化学',
    enLabel: 'Drugs & chemistry',
    zhDescription: '药物、靶点、化合物、药理、不良反应与监管信息',
    enDescription:
      'Drugs, targets, compounds, pharmacology, adverse events and regulatory information'
  },
  {
    id: 'imaging-neuro',
    sourceCategoryIds: ['imaging-neuro'],
    zhLabel: '影像与神经',
    enLabel: 'Imaging & neuro',
    zhDescription: '医学影像、神经影像、脑图谱与影像队列',
    enDescription: 'Medical imaging, neuroimaging, brain atlases and imaging cohorts'
  },
  {
    id: 'literature-repositories',
    sourceCategoryIds: ['literature-repositories'],
    zhLabel: '文献索引与数据仓储',
    enLabel: 'Literature indexes & data repositories',
    zhDescription: '文献索引、预印本、数据集与代码归档；论文收藏与阅读在文献库中完成',
    enDescription:
      'Literature indexes, preprints, datasets and code archives; save and read papers in Literature'
  },
  {
    id: 'clinical-knowledge',
    sourceCategoryIds: ['clinical-knowledge'],
    zhLabel: '临床知识与标准',
    enLabel: 'Clinical knowledge & standards',
    zhDescription: '疾病分类、术语、指南、临床标准与决策知识',
    enDescription:
      'Classifications, terminology, guidelines, clinical standards and decision knowledge'
  }
]

export type SomaDatabaseSourceSection = {
  id: string
  label: string
  description: string
  items: SomaDatabaseSource[]
}

export const presentDatabaseSourceCategoryLabel = (
  categoryId: string,
  language: string,
  domains: readonly SomaDatabaseSourceDomain[] = SOMA_DATABASE_SOURCE_DOMAINS
): string => {
  const domain = domains.find((candidate) => candidate.sourceCategoryIds.includes(categoryId))
  return language.toLowerCase().startsWith('zh')
    ? (domain?.zhLabel ?? categoryId)
    : (domain?.enLabel ?? categoryId)
}

// Distinguishes a connector-backed source from a catalog entry that only links to the official
// website. The map is bundled with the executable, so this signal cannot be widened by a hosted
// catalog update.
export const presentDatabaseSourceConnector = (
  source: SomaDatabaseSource,
  language: string
): { id: string; label: string } | undefined => presentSomaDatabaseConnector(source.slug, language)

export const presentDatabaseSourceAccessLabel = (
  source: SomaDatabaseSource,
  language: string
): string => {
  const zh = language.toLowerCase().startsWith('zh')
  // accessState describes the commercial/identity barrier. readiness describes whether Soma has a
  // working retrieval path. Neither one alone is enough: "direct" has historically meant only
  // "public website", so it must never be rendered as a green, ready-to-use source.
  if (source.accessState === 'paid') return zh ? '需订阅' : 'Subscription required'
  if (source.accessState === 'login') return zh ? '需登录' : 'Sign in required'
  if (source.accessState === 'application') return zh ? '需申请' : 'Application required'
  const labels: Partial<Record<string, [string, string]>> = {
    READY_API: ['可检索', 'Search ready'],
    READY_FILE: ['可下载', 'Download ready'],
    BROWSER_FLOW: ['网页浏览', 'Web browsing'],
    PARTIAL_ACCESS: ['部分可用', 'Partial access'],
    NEEDS_AUTH: ['需登录', 'Sign in required'],
    APPLICATION_FLOW: ['需申请', 'Application required'],
    NEEDS_ENDPOINT: ['待接入', 'Not connected'],
    NEEDS_RETEST: ['待复核', 'Needs review']
  }
  return (labels[source.readiness] ?? [
    source.accessState === 'directory' ? '网页入口' : '受限访问',
    source.accessState === 'directory' ? 'Web entry' : 'Limited access'
  ])[zh ? 0 : 1]
}

export const presentDatabaseSourceAccessHint = (
  source: SomaDatabaseSource,
  language: string
): string => {
  const zh = language.toLowerCase().startsWith('zh')
  if (source.accessState === 'paid')
    return zh
      ? '部分或全部内容需要付费或机构订阅。'
      : 'Some or all content requires payment or an institutional subscription.'
  if (source.accessState === 'login')
    return zh ? '需要在来源站点登录或提供来源凭据。' : 'Requires a source account or credential.'
  if (source.accessState === 'application')
    return zh
      ? '需要申请、数据使用协议或机构审批。'
      : 'Requires an application, data-use agreement, or institutional approval.'
  const hints: Partial<Record<string, [string, string]>> = {
    READY_API: [
      '已核验可自动检索；以任务实际运行状态为准。',
      'Automated retrieval is verified; the actual task run remains authoritative.'
    ],
    READY_FILE: [
      '已核验可下载文件；以实际下载和解析结果为准。',
      'File download is verified; the actual download and parsing result remains authoritative.'
    ],
    BROWSER_FLOW: [
      '可在官网浏览或手动检索，暂未提供稳定的自动取数路径。',
      'Browse or search on the official website; no stable automated retrieval path is offered yet.'
    ],
    PARTIAL_ACCESS: [
      '仅部分数据或接口可自动访问，使用前请确认覆盖范围。',
      'Only part of the data or API is automatically available; confirm coverage before use.'
    ],
    NEEDS_AUTH: ['需要在来源站点登录或提供来源凭据。', 'Requires a source account or credential.'],
    APPLICATION_FLOW: [
      '需要申请、数据使用协议或机构审批。',
      'Requires an application, data-use agreement, or institutional approval.'
    ],
    NEEDS_ENDPOINT: [
      '尚未接入自动取数；可通过官网查看并手动下载。',
      'No automated endpoint is connected yet; inspect and download from the official website.'
    ],
    NEEDS_RETEST: [
      '接入状态待复核；使用前请通过官网确认可用性。',
      'The integration status needs review; confirm availability on the official website.'
    ]
  }
  return (hints[source.readiness] ?? [
    source.accessState === 'directory'
      ? '暂未确认稳定的自动取数路径，仅提供网页入口。'
      : '暂未确认稳定的自动取数路径，请先通过来源官网使用。',
    source.accessState === 'directory'
      ? 'No stable automated retrieval path is confirmed; only the source website is provided.'
      : 'No stable automated retrieval path is confirmed; use the source website for now.'
  ])[zh ? 0 : 1]
}

// One user-visible action per source. `kind` mirrors `accessPath` exactly so a paid or
// application-only source can never be rendered as a plain "open" button.
export type SomaDatabaseAccessActionKind = SomaDatabaseAccessPath

export type SomaDatabaseAccessActionStatus =
  | 'installed'
  | 'not_installed'
  | 'connected'
  | 'not_connected'
  | 'needs_application'
  | 'paid'
  | 'directory_only'

export type SomaDatabasePrimaryAction = {
  kind: SomaDatabaseAccessActionKind
  label: string
  href?: string
  hint: string
}

const databaseSourceLink = (source: SomaDatabaseSource): string | undefined => {
  const entry = source.entryUrl.trim()
  if (entry) return entry
  const home = source.officialHome?.trim()
  return home || undefined
}

export const presentDatabaseSourceAccessPathLabel = (
  source: SomaDatabaseSource,
  language: string
): string => presentDatabaseAccessPathLabel(source.accessPath, language)

export const presentDatabaseAccessPathLabel = (
  accessPath: SomaDatabaseAccessPath,
  language: string
): string => {
  const zh = language.toLowerCase().startsWith('zh')
  const labels: Record<SomaDatabaseAccessPath, [string, string]> = {
    connector: ['连接器直连', 'Direct Connector'],
    browser: ['浏览器', 'Browser'],
    application: ['需申请', 'Application required'],
    paid: ['需订阅', 'Subscription required'],
    directory: ['官网获取', 'Official website']
  }
  return labels[accessPath][zh ? 0 : 1]
}

export const presentDatabaseSourceVerificationDate = (
  source: SomaDatabaseSource,
  language: string
): string | undefined => {
  if (!source.lastVerifiedAt) return undefined
  const timestamp = Date.parse(source.lastVerifiedAt)
  if (Number.isNaN(timestamp)) return undefined
  return new Intl.DateTimeFormat(language, {
    year: 'numeric',
    month: 'short',
    day: 'numeric'
  }).format(timestamp)
}

export const presentDatabaseSourcePrimaryAction = (
  source: SomaDatabaseSource,
  status: SomaDatabaseAccessActionStatus | undefined,
  language: string
): SomaDatabasePrimaryAction => {
  const zh = language.toLowerCase().startsWith('zh')

  if (source.accessPath === 'connector') {
    const connector = presentDatabaseSourceConnector(source, language)
    if (status === 'connected') {
      return {
        kind: 'connector',
        label: zh ? '用于科研' : 'Use in research',
        hint: zh
          ? `直接建立科研草稿，「${source.name}」会作为短标签加入。`
          : `Open a research draft with ${source.name} staged as a compact source chip.`
      }
    }
    return {
      kind: 'connector',
      label: zh ? '连接' : 'Connect',
      hint: zh
        ? `先在连接器页启用${connector ? `「${connector.label}」` : '对应连接器'}，再回到这里用于科研。`
        : `Enable ${connector ? connector.label : 'the matching Connector'} on the Connectors page, then return here to use it in research.`
    }
  }

  if (source.accessPath === 'paid') {
    return {
      kind: 'paid',
      label: zh ? '需订阅' : 'Subscription required',
      ...(databaseSourceLink(source) ? { href: databaseSourceLink(source) } : {}),
      hint: zh
        ? '需要机构或个人订阅；Soma 不会绕过付费墙，也不会把目录入口当作数据结果。'
        : 'Requires an institutional or personal subscription. Soma does not bypass paywalls or treat a catalog entry as data.'
    }
  }

  if (source.accessPath === 'application') {
    return {
      kind: 'application',
      label: zh ? '去申请' : 'Apply for access',
      ...(databaseSourceLink(source) ? { href: databaseSourceLink(source) } : {}),
      hint: zh
        ? '需要提交申请；审批和数据使用协议由来源方决定，Soma 不能代办。'
        : 'You need to submit an application. Approval and data-use terms are controlled by the source; Soma cannot apply on your behalf.'
    }
  }

  if (source.accessPath === 'directory') {
    return {
      kind: 'directory',
      label: zh ? '打开官网' : 'Open official website',
      ...(databaseSourceLink(source) ? { href: databaseSourceLink(source) } : {}),
      hint: zh
        ? 'Soma 尚未接入自动取数，可打开官网获取数据，或先作为来源加入科研计划。'
        : 'Soma has not integrated automated retrieval yet. Open the official website for data, or stage the source in a research plan.'
    }
  }

  const href = databaseSourceLink(source)
  if (!href) {
    return {
      kind: 'browser',
      label: zh ? '暂无入口' : 'No link yet',
      hint: zh
        ? '目录暂未提供可用链接，请稍后重试或改用其他来源。'
        : 'The catalog has no usable link yet. Try again later or use another source.'
    }
  }
  return {
    kind: 'browser',
    label: zh ? '在浏览器打开' : 'Open in browser',
    href,
    hint: zh
      ? '在官方站点检索或下载；需要登录时请使用你自己的账号。'
      : 'Search or download on the official site; sign in with your own account when required.'
  }
}

export const isSomaDatabaseSourceReady = (source: SomaDatabaseSource): boolean =>
  source.accessState === 'direct' &&
  (source.readiness === 'READY_API' || source.readiness === 'READY_FILE')

// A direct route means the user can act now without an application or subscription. It does not
// claim that a disabled Connector has already completed a live retrieval.
export const hasSomaDatabaseDirectRoute = (source: SomaDatabaseSource): boolean =>
  source.accessPath === 'connector' || source.accessPath === 'browser'

const DATABASE_LICENSE_PLACEHOLDER = /按官方条款（需在连接器接入时确认并记录 URL）/u
const DATABASE_RATE_LIMIT_PLACEHOLDER = /官方配额\/需核验|官方限制\/需核验/u

// The audited catalog has concrete licensing for only a small minority of sources. Do not turn
// the generic placeholder into a product claim: tell the user what is known, and point to the
// authoritative page for the rest.
export const presentDatabaseSourceLicense = (
  source: SomaDatabaseSource,
  language: string
): { text: string; verified: boolean } => {
  const zh = language.toLowerCase().startsWith('zh')
  const terms = source.licenseTerms.trim()
  const verified = terms.length > 0 && !DATABASE_LICENSE_PLACEHOLDER.test(terms)
  if (verified) return { text: terms, verified: true }
  return {
    text: zh
      ? '本目录尚未核验该来源的具体许可条款。下载、分析、再分发或发表前，请以来源官网公布的数据许可、使用协议和引用要求为准。'
      : 'This catalog has not verified the specific license terms for this source. Before downloading, analyzing, redistributing or publishing, follow the license, data-use agreement and citation requirements on the source website.',
    verified: false
  }
}

export const presentDatabaseSourceRateLimit = (
  source: SomaDatabaseSource,
  language: string
): string => {
  const zh = language.toLowerCase().startsWith('zh')
  const value = source.rateLimit.trim()
  if (value && !DATABASE_RATE_LIMIT_PLACEHOLDER.test(value)) return value
  return zh
    ? '目录未记录固定限额；以来源官网公布的配额和调用规则为准。'
    : 'No fixed limit is recorded in this catalog; follow the quota and usage rules published by the source.'
}

// Build a user-facing introduction from stable identity fields. Keep audit labels and
// implementation-readiness fields out of the prose; they belong in the access facts.
const containsCjk = (value: string): boolean => /[\u3400-\u9fff]/u.test(value)

// Catalog values are audited in Chinese. In English the page should omit a value rather than
// splice an untranslated Chinese fragment into an English sentence.
export const presentDatabaseSourceMetadataValue = (value: string, language: string): string => {
  const trimmed = value.trim()
  if (!trimmed) return ''
  if (language.toLowerCase().startsWith('zh') || !containsCjk(trimmed)) return trimmed
  return ''
}

const DATABASE_RESOURCE_TYPE_EN: Readonly<Record<string, string>> = {
  '蛋白/结构/互作/通路': 'Protein structures, interactions and pathways',
  '电子数据采集/研究平台': 'Electronic data capture and research platform',
  '化学/药物/毒理': 'Chemistry, drugs and toxicology',
  '基因组/变异/表达/组学': 'Genomics, variants, expression and omics',
  临床数据标准: 'Clinical data standards',
  '临床数据标准/互操作': 'Clinical data standards and interoperability',
  '临床数据标准/真实世界研究': 'Clinical data standards and real-world research',
  '临床指南/证据知识库': 'Clinical guidelines and evidence',
  '人群调查/队列/登记库': 'Population surveys, cohorts and registries',
  '体细胞变异/肿瘤基因组': 'Somatic variants and tumor genomics',
  '文献索引/研究数据仓储': 'Literature indexes and research data repositories',
  药物性肝损伤知识库: 'Drug-induced liver injury knowledge base',
  '影像/神经/生理信号': 'Imaging, neuro and physiological signals',
  肿瘤精准用药知识库: 'Precision oncology knowledge base'
}

const DATABASE_ACCESS_MODE_EN: Readonly<Record<string, string>> = {
  公开API: 'Public API',
  '公开API（可选Key）': 'Public API (optional key)',
  '公开API（受限）': 'Restricted public API',
  混合: 'Mixed',
  申请制: 'Application-based',
  网页: 'Web',
  '网页/部署': 'Web or deployment',
  '网页/下载': 'Web or download',
  文件下载: 'File download',
  '文件下载/网页': 'File download or web',
  'API/网页': 'API or web',
  'Key API': 'Key-based API',
  'Token API': 'Token-based API'
}

export const presentDatabaseSourceResourceType = (
  source: SomaDatabaseSource,
  language: string
): string => {
  const value = source.resourceType.trim()
  if (language.toLowerCase().startsWith('zh')) return value
  return DATABASE_RESOURCE_TYPE_EN[value] ?? presentDatabaseSourceMetadataValue(value, language)
}

export const presentDatabaseSourceAccessMode = (
  source: SomaDatabaseSource,
  language: string
): string => {
  const value = source.accessMode.trim()
  if (language.toLowerCase().startsWith('zh')) return value
  return DATABASE_ACCESS_MODE_EN[value] ?? presentDatabaseSourceMetadataValue(value, language)
}

export const presentDatabaseSourceName = (source: SomaDatabaseSource, language: string): string => {
  if (language.toLowerCase().startsWith('zh')) return source.name
  return containsCjk(source.name) && source.englishName.trim()
    ? source.englishName.trim()
    : source.name
}

export const presentDatabaseSourceMetadataLine = (
  source: SomaDatabaseSource,
  language: string
): string =>
  [presentDatabaseSourceResourceType(source, language), source.dataLevel]
    .map((value) => presentDatabaseSourceMetadataValue(value, language))
    .filter(Boolean)
    .join(' · ')

export const presentDatabaseSourceIntroduction = (
  source: SomaDatabaseSource,
  language: string
): string => {
  const zh = language.toLowerCase().startsWith('zh')
  const category = presentDatabaseSourceCategoryLabel(source.category, language)
  const displayName = zh
    ? source.englishName && source.englishName !== source.name
      ? `${source.name}（${source.englishName}）`
      : source.name
    : presentDatabaseSourceName(source, language)
  const useCase: Record<string, [string, string]> = {
    'clinical-population': [
      '人群、暴露、结局、登记或真实世界证据',
      'populations, exposures, outcomes, registries or real-world evidence'
    ],
    'genomics-omics': [
      '基因组、转录组、表观组或多组学数据',
      'genomic, transcriptomic, epigenomic or multi-omic data'
    ],
    'literature-repositories': [
      '文献、预印本、引文或研究元数据',
      'literature, preprints, citations or research metadata'
    ],
    'protein-pathway': [
      '蛋白、通路、互作或功能注释',
      'proteins, pathways, interactions or functional annotation'
    ],
    'drug-toxicology': [
      '药物、靶点、安全性或毒理证据',
      'drugs, targets, safety or toxicology evidence'
    ],
    'imaging-neuro': [
      '影像、病理、神经或脑科学数据',
      'imaging, pathology, neuroscience or brain data'
    ],
    'clinical-knowledge': [
      '临床指南、试验、疾病或诊疗知识',
      'guidelines, trials, diseases or clinical knowledge'
    ],
    'protein-structure': ['蛋白、核酸或复合物结构', 'protein, nucleic-acid or complex structures'],
    'chemistry-knowledge': [
      '化合物、反应、性质或化学安全信息',
      'compounds, reactions, properties or chemical-safety information'
    ]
  }
  const [zhUseCase, enUseCase] = useCase[source.category] ?? [
    '该领域的研究数据',
    'research data in this field'
  ]
  const visible = (value: string): string => (zh || !containsCjk(value) ? value.trim() : '')
  const capabilityText = source.capabilities
    .map((capability) => visible(capability))
    .filter(Boolean)
    .slice(0, 4)
    .join(zh ? '、' : ', ')
  const formatText = source.responseFormats
    .map((format) => visible(format))
    .filter(Boolean)
    .join(zh ? '、' : ', ')
  const volumeText = visible(source.dataVolumeHint)
  const accessModeText = visible(source.accessMode)
  const officialText = visible(source.officialDescription)
  if (zh) {
    const opening = `${displayName}是${category}领域的${source.resourceType.trim() || '研究数据源'}，可用于查找和获取${zhUseCase}相关数据。`
    const facts = [
      capabilityText ? `支持以下操作：${capabilityText}` : '',
      formatText ? `常见格式包括${formatText}` : '',
      volumeText ? `数据体量为${volumeText}` : '',
      accessModeText ? `访问方式为${accessModeText}` : ''
    ].filter(Boolean)
    const guidance =
      '使用前请结合研究人群、变量与文件定义、数据版本和样本范围，判断数据是否适合当前分析。'
    const parts = [opening + (facts.length > 0 ? facts.join('；') + '。' : '') + guidance]
    if (officialText && containsCjk(officialText)) parts.push(`官方简介：${officialText}`)
    return parts.join('\n\n')
  }
  const parts = [
    `${displayName} supports research and analysis involving ${enUseCase} in ${category}.`
  ]
  if (capabilityText) parts.push(`The source provides ${capabilityText}.`)
  if (formatText) parts.push(`Available formats include ${formatText}.`)
  if (officialText) {
    parts.push(/[.!?。！？]$/u.test(officialText) ? officialText : `${officialText}.`)
  }
  return parts.join('\n\n')
}

const DATABASE_LIMITATION_PRESENTATIONS: Readonly<
  Record<string, Readonly<{ zh: string; en: string }>>
> = {
  '需要处理文件清单、版本、体积、编码和哈希；不属于单次检索接口。': {
    zh: '通常以文件或批量数据包提供，需要预留下载、存储与版本管理时间。',
    en: 'Usually provided as files or bulk packages; allow time for download, storage and version management.'
  },
  '按周期下载；无统一查询 API；后续由数据包/解析器处理': {
    zh: '数据按周期发布，需要下载后整理；没有统一的即时查询接口。',
    en: 'Released periodically for download and local preparation; there is no single real-time query API.'
  },
  '当前以官方网页为主，未证明存在稳定的机器可读取数接口。': {
    zh: '目前主要通过来源网站查询和下载，不能假定提供稳定的批量接口。',
    en: 'Currently accessed mainly through the source website; do not assume a stable bulk interface.'
  },
  '公开层与受控层需要分开实现和验收，不能合并成“全部公开”。': {
    zh: '同时包含公开数据与受控数据；受控部分需按来源机构流程单独申请，不能视为全部公开。',
    en: 'Includes both public and controlled data; controlled access must follow the official process and is not public.'
  },
  '已实测无 Token 返回 401；需要用户自己的 API Token': {
    zh: '需要用户自己的 API Token；未提供 Token 的请求会被拒绝。',
    en: 'Requires the user’s own API token; requests without a token are rejected.'
  },
  '指标接口可匿名测试；数据接口需要 API Key 和参数': {
    zh: '部分指标可匿名访问，完整数据接口需要 API Key 和参数。',
    en: 'Some indicators are publicly accessible; the full data API requires an API key and parameters.'
  },
  '搜索接口支持大量 filter；文件下载走返回的 href': {
    zh: '可通过筛选条件检索，文件下载需使用返回的下载地址。',
    en: 'Search supports filters; file downloads use the links returned by the service.'
  },
  '适合做 search/get 型薄连接器': {
    zh: '提供关键词检索和按 ID 读取接口，适合常规查询。',
    en: 'Provides keyword search and lookup by ID for routine queries.'
  },
  '通用研究数据仓储；数据集元数据、文件和版本接口齐全': {
    zh: '提供数据集元数据、文件和版本信息，适合按数据集定位和下载。',
    en: 'Provides dataset metadata, files and version information for locating and downloading datasets.'
  },
  '覆盖 SDTM、ADaM、CDASH、Define-XML 等临床数据交换标准；实现时需区分公开文档与受许可标准文件': {
    zh: '覆盖 SDTM、ADaM、CDASH、Define-XML 等临床数据交换标准；需区分公开文档与受许可标准文件。',
    en: 'Covers clinical data standards such as SDTM, ADaM, CDASH and Define-XML; public documentation and licensed standards are separate.'
  }
}

const INTERNAL_LIMITATION_COPY =
  /不属于单次检索接口|未证明存在稳定的机器可读取数接口|公开层与受控层需要分开实现和验收|后续由数据包\/解析器处理|实现时需区分|适合做 search\/get 型薄连接器/u

// Limitations in the audited catalog mix user-facing access conditions with engineering notes.
// Keep the conditions, replace internal delivery language, and never expose implementation or
// acceptance wording in the resource detail page.
export const presentDatabaseSourceLimitations = (
  source: SomaDatabaseSource,
  language: string
): string[] => {
  const zh = language.toLowerCase().startsWith('zh')
  return source.limitations.flatMap((limitation) => {
    const normalized = limitation.trim()
    if (!normalized) return []
    const presentation = DATABASE_LIMITATION_PRESENTATIONS[normalized]
    if (presentation) return [zh ? presentation.zh : presentation.en]
    if (INTERNAL_LIMITATION_COPY.test(normalized)) return []
    return [normalized]
  })
}

const sourceHaystack = (source: SomaDatabaseSource): string =>
  [
    source.id,
    source.slug,
    source.name,
    source.englishName,
    source.categoryLabel,
    source.resourceType,
    source.accessMode,
    source.adapterRoute,
    source.dataLevel,
    source.officialHome,
    source.officialDocs ?? '',
    ...source.tags,
    ...source.capabilities,
    ...source.limitations
  ]
    .join(' ')
    .toLocaleLowerCase()

export const matchesSomaDatabaseSource = (source: SomaDatabaseSource, query: string): boolean => {
  const terms = query.trim().toLocaleLowerCase().split(/\s+/u).filter(Boolean)
  if (terms.length === 0) return true
  const haystack = sourceHaystack(source)
  return terms.every((term) => haystack.includes(term))
}

export const buildSomaDatabaseSourceCatalog = (
  query = '',
  sources: readonly SomaDatabaseSource[] = SOMA_DATABASE_SOURCES
): SomaDatabaseSource[] => sources.filter((source) => matchesSomaDatabaseSource(source, query))

export type SomaDatabaseSourceSort = 'recommended' | 'name' | 'priority'

const databaseAccessRank = (
  source: SomaDatabaseSource,
  enabledConnectorIds?: ReadonlySet<string>
): number => {
  if (source.accessPath === 'connector') {
    const connectorId = SOMA_DATABASE_CONNECTOR_IDS[source.slug]
    return connectorId && enabledConnectorIds?.has(connectorId) ? 0 : 1
  }
  if (source.accessPath === 'browser') return 2
  if (source.accessPath === 'application') return 3
  if (source.accessPath === 'paid') return 4
  return 5
}

const databasePriorityRank = (source: SomaDatabaseSource): number =>
  source.priority === 'P0' ? 0 : source.priority === 'P1' ? 1 : 2

export const sortSomaDatabaseSources = (
  sources: readonly SomaDatabaseSource[],
  language: string,
  sort: SomaDatabaseSourceSort = 'recommended',
  enabledConnectorIds?: ReadonlySet<string>
): SomaDatabaseSource[] => {
  const byName = (left: SomaDatabaseSource, right: SomaDatabaseSource): number =>
    presentDatabaseSourceName(left, language).localeCompare(
      presentDatabaseSourceName(right, language),
      language
    )
  return [...sources].sort((left, right) => {
    if (sort === 'name') return byName(left, right)
    if (sort === 'priority') {
      return (
        databasePriorityRank(left) - databasePriorityRank(right) ||
        databaseAccessRank(left, enabledConnectorIds) -
          databaseAccessRank(right, enabledConnectorIds) ||
        byName(left, right)
      )
    }
    return (
      databaseAccessRank(left, enabledConnectorIds) -
        databaseAccessRank(right, enabledConnectorIds) ||
      databasePriorityRank(left) - databasePriorityRank(right) ||
      byName(left, right)
    )
  })
}

export const groupSomaDatabaseSources = (
  sources: readonly SomaDatabaseSource[],
  language: string,
  domains: readonly SomaDatabaseSourceDomain[] = SOMA_DATABASE_SOURCE_DOMAINS
): SomaDatabaseSourceSection[] => {
  const byDomain = new Map<string, SomaDatabaseSource[]>()
  for (const source of sources) {
    const domain = domains.find((candidate) =>
      candidate.sourceCategoryIds.includes(source.category)
    )
    if (!domain) continue
    const bucket = byDomain.get(domain.id)
    if (bucket) bucket.push(source)
    else byDomain.set(domain.id, [source])
  }
  return domains.flatMap((domain) => {
    const items = byDomain.get(domain.id)
    if (!items || items.length === 0) return []
    const zh = language.toLowerCase().startsWith('zh')
    return [
      {
        id: domain.id,
        label: zh ? domain.zhLabel : domain.enLabel,
        description: zh ? domain.zhDescription : domain.enDescription,
        items
      }
    ]
  })
}

export const SOMA_DATABASE_SOURCE_COUNT = SOMA_DATABASE_SOURCES.length
