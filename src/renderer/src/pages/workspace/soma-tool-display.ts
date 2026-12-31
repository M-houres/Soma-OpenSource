// User-facing projection for MCP tool identities. Internal server names remain untouched at the
// protocol and session layers; only labels rendered in the transcript and approval cards pass here.
const SOMA_MCP_SERVER_LABELS: Readonly<Record<string, string>> = {
  'open-science': 'Soma',
  'open-science-plan': 'Soma 研究规划',
  'open-science-skills': 'Soma 技能',
  'open-science-notebook': 'Soma Notebook',
  'open-science-artifacts': 'Soma 研究产物',
  'open-science-literature': 'Soma 文献',
  'open-science-library': 'Soma 文献库',
  skills: 'Soma 技能'
}

const humanizeToolSuffix = (value: string): string | undefined => {
  const words = value
    .split(/[./_-]+/u)
    .map((word) => word.trim())
    .filter(Boolean)
  if (words.length === 0) return undefined
  return words
    .map((word) => `${word.charAt(0).toUpperCase()}${word.slice(1).toLowerCase()}`)
    .join(' ')
}

// Match internal identifiers without rewriting the real "Open Science Framework" (OSF)
// database name or the general/open-science concept.
const INTERNAL_PRODUCT_BRAND_PATTERN = /\bopen[_-]?science\b/giu
const INTERNAL_TOOL_IDENTITY_PATTERN = /^(?:mcp(?:__|\.)|open[_-]?science(?:[/_-]|$))/iu

const formatSomaUserFacingBrand = (value: string): string =>
  value.replace(INTERNAL_PRODUCT_BRAND_PATTERN, 'Soma')

const isSomaInternalToolIdentity = (value: string): boolean =>
  INTERNAL_TOOL_IDENTITY_PATTERN.test(value.trim())

const formatSomaToolDisplayName = (value: string): string => {
  const trimmed = value.trim()
  if (!trimmed) return trimmed

  const namespace = trimmed.replace(/^mcp(?:__|\.)/iu, '')
  const serverOnly = namespace.replace(/_/gu, '-').toLowerCase()
  const serverOnlyLabel = SOMA_MCP_SERVER_LABELS[serverOnly]
  if (serverOnlyLabel) return serverOnlyLabel

  const separator = namespace.includes('__')
    ? '__'
    : namespace.includes('/')
      ? '/'
      : namespace.includes('.')
        ? '.'
        : undefined
  if (separator) {
    const separatorIndex = namespace.indexOf(separator)
    const server = namespace.slice(0, separatorIndex).replace(/_/gu, '-').toLowerCase()
    const label = SOMA_MCP_SERVER_LABELS[server]
    if (label) {
      const tool = humanizeToolSuffix(namespace.slice(separatorIndex + separator.length))
      return tool ? `${label} · ${tool}` : label
    }
  }

  // Unknown MCP servers are external provider identities. The raw server and tool names stay in
  // protocol/session records and diagnostics; the transcript uses a neutral label instead.
  if (/^mcp(?:__|\.)/iu.test(trimmed)) return 'External tool'

  return formatSomaUserFacingBrand(trimmed)
}

export { formatSomaToolDisplayName, formatSomaUserFacingBrand, isSomaInternalToolIdentity }
