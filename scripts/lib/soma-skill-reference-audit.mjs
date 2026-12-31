const referencePattern = new RegExp(
  String.raw`(?<![A-Za-z0-9_./-])(?:scripts|examples|assets|references|templates|data)\/[A-Za-z0-9_./-]+\.[A-Za-z0-9]+`,
  'g'
)
const urlPattern = /\bhttps?:\/\/[^\s<>"'`)]*/gi
const relativePrefixPattern =
  /(^|[^A-Za-z0-9_./-])\.\/(?=(?:scripts|examples|assets|references|templates|data)\/)/g

export const placeholderScriptPattern = /工作脚本占位|脚本占位|写入项目|\bplaceholder\b/i

export const extractReferencedAssets = (text) => {
  const withoutUrls = text.replace(urlPattern, ' ')
  const normalized = withoutUrls.replace(relativePrefixPattern, '$1')
  const matches = normalized.matchAll(referencePattern)
  return [...new Set([...matches].map((match) => match[0].replace(/[),.;]+$/, '')))]
}

export const classifyMissingReferences = ({ missingReferencedPaths, sourceText }) => {
  const hasPlaceholderScripts = placeholderScriptPattern.test(sourceText)
  const missingReferencedAssets = []
  const placeholderScriptPaths = []
  const unbundledDataPaths = []

  for (const asset of missingReferencedPaths) {
    if (asset.startsWith('data/')) {
      unbundledDataPaths.push(asset)
    } else if (asset.startsWith('scripts/') && hasPlaceholderScripts) {
      placeholderScriptPaths.push(asset)
    } else {
      missingReferencedAssets.push(asset)
    }
  }

  return { missingReferencedAssets, placeholderScriptPaths, unbundledDataPaths }
}
