export type SomaResearchBrowserLanguage = 'en' | 'zh'

export type SomaResearchBrowserSource = Readonly<{
  id: string
  slug: string
  name: string
  entryUrl: string
  allowedHosts: readonly string[]
  language: SomaResearchBrowserLanguage
  boundaries: readonly string[]
}>

export const SOMA_RESEARCH_BROWSER_SOURCES: readonly SomaResearchBrowserSource[] = Object.freeze([
  Object.freeze({
    id: 'SOMA-DB-0001',
    slug: 'nhanes',
    name: 'NHANES',
    entryUrl: 'https://www.cdc.gov/nchs/nhanes/',
    allowedHosts: Object.freeze(['cdc.gov', 'www.cdc.gov', 'wwwn.cdc.gov']),
    language: 'en',
    boundaries: Object.freeze([
      'Public CDC pages only.',
      'Download only files offered by the official page.',
      'Data-use and attribution requirements remain with CDC.'
    ])
  }),
  Object.freeze({
    id: 'SOMA-DB-0059',
    slug: 'who-ictrp',
    name: 'WHO ICTRP',
    entryUrl: 'https://trialsearch.who.int/',
    allowedHosts: Object.freeze(['trialsearch.who.int', 'who.int', 'www.who.int']),
    language: 'en',
    boundaries: Object.freeze([
      'Public trial-search pages only.',
      'Do not bypass captchas, access controls, or terms.',
      'Registry records remain attributed to their source registry.'
    ])
  }),
  Object.freeze({
    id: 'SOMA-DB-0063',
    slug: 'chictr',
    name: 'ChiCTR',
    entryUrl: 'https://www.chictr.org.cn/',
    allowedHosts: Object.freeze(['chictr.org.cn', 'www.chictr.org.cn']),
    language: 'zh',
    boundaries: Object.freeze([
      'Public Chinese trial-registry pages only.',
      'Login-only records require the user to authenticate directly.',
      'Do not infer missing registry fields or bypass verification.'
    ])
  })
])

export const SOMA_RESEARCH_BROWSER_SOURCE_COUNT = SOMA_RESEARCH_BROWSER_SOURCES.length

export const findSomaResearchBrowserSource = (
  id: string
): SomaResearchBrowserSource | undefined =>
  SOMA_RESEARCH_BROWSER_SOURCES.find((source) => source.id === id)

export const isSomaResearchBrowserSource = (id: string): boolean =>
  Boolean(findSomaResearchBrowserSource(id))
