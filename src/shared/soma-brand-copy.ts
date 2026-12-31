const LEGACY_PRODUCT_NAME = /\bOpen(?:-|\s)Science\b(?!\s+Framework)/g
const LEGACY_OWNER_NAME = /\bAIPOCH\b/g
const LEGACY_CLOUD_BRAND = /\bcodar\b/gi
const LEGACY_CLOUD_ENV = /\bCODAR_([A-Z0-9_]+)\b/g
const THIRD_PARTY_AGENT_NAME = /\bClaude Code\b/g
const LEGACY_AUTHOR_LINE = /^(?:author|skill-author):\s*AIPOCH\s*$/gim
const LEGACY_SOURCE_LINE = /^>\s*\*\*Source\*\*:\s*\[https:\/\/github\.com\/aipoch\/[^\]]+\]\([^)]*\)\s*$/gim
const RELATIVE_MARKDOWN_LINK =
  /(?<!!)\[([^\]\n]+)\]\((?!https?:\/\/|mailto:|#|\/)([^)\s\n]+)\)/g
const FRONTMATTER_BLOCK = /^---\r?\n([\s\S]*?)\r?\n---(?=\r?\n|$)/
const FRONTMATTER_IDENTIFIER_FIELD = /^(?:name|id|slug):[^\r\n]*$/gm

/**
 * Restores Skill identity fields after brand rewriting. A marketplace id such as
 * `codar-single-cell-...` is an identifier, not product copy: rewriting it desynchronizes the
 * projected directory name from the frontmatter and breaks runtime projection validation.
 */
const preserveSkillIdentifierFields = (source: string, sanitized: string): string => {
  const frontmatter = FRONTMATTER_BLOCK.exec(source)?.[1]
  if (!frontmatter) return sanitized
  const identifiers = frontmatter.match(FRONTMATTER_IDENTIFIER_FIELD)
  if (!identifiers) return sanitized

  let restored = sanitized
  for (const identifier of identifiers) {
    const key = identifier.slice(0, identifier.indexOf(':'))
    restored = restored.replace(new RegExp(`^${key}:[^\\r\\n]*$`, 'm'), () => identifier)
  }
  return restored
}

/** Replaces legacy product names in user-facing copy without changing internal identifiers or paths. */
export const sanitizeSomaProductText = (value: string): string =>
  value
    .replace(LEGACY_PRODUCT_NAME, 'Soma')
    .replace(LEGACY_OWNER_NAME, 'Soma')
    .replace(LEGACY_CLOUD_BRAND, 'Soma')

/**
 * Sanitizes a Skill document that Soma itself displays or projects to an agent. API library names,
 * credential variables, and `~/.open-science/...` compatibility paths are intentionally preserved.
 */
export const sanitizeSomaSkillDocument = (value: string): string =>
  preserveSkillIdentifierFields(
    value,
    sanitizeSomaProductText(value)
      .replace(THIRD_PARTY_AGENT_NAME, 'Soma')
      .replace(LEGACY_AUTHOR_LINE, '')
      .replace(LEGACY_SOURCE_LINE, '')
      .replace(/\n{3,}/g, '\n\n')
  )

/** Presents package-relative Skill links as readable paths without changing the Skill document. */
export const projectSomaSkillDocumentForDisplay = (value: string): string =>
  sanitizeSomaSkillDocument(value)
    // Display-only compatibility naming. Installed Skill files keep their executable environment
    // variable so a legacy workflow does not break just because the product surface is rebranded.
    .replace(LEGACY_CLOUD_ENV, 'SOMA_$1')
    .replace(
      RELATIVE_MARKDOWN_LINK,
      (_match, label: string) => `\`${label.replace(/`/g, '\\`')}\``
    )
