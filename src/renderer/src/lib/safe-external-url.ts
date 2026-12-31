export const safeExternalHttpUrl = (value: string | null | undefined): string | undefined => {
  const trimmed = value?.trim()
  if (!trimmed) return undefined
  try {
    const url = new URL(trimmed)
    if (
      (url.protocol === 'http:' || url.protocol === 'https:') &&
      url.username.length === 0 &&
      url.password.length === 0
    ) {
      return url.href
    }
  } catch {
    // Invalid URLs are not rendered as links.
  }
  return undefined
}

// Renderer pages load remote images under an `img-src https:` CSP. Keeping this check next to the
// HTTP check prevents a configured http image URL from becoming a silent broken-image state.
export const safeExternalHttpsUrl = (value: string | null | undefined): string | undefined => {
  const url = safeExternalHttpUrl(value)
  return url?.startsWith('https://') ? url : undefined
}
