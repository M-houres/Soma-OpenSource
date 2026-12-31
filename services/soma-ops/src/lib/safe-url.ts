import { z } from 'zod'

// Operator-supplied URLs are rendered to users or fetched by previews, so they must never point at
// loopback, link-local, or private networks. This is deliberately a superset of the alert-route
// check: the same rule protects announcements, case links, site settings, and the WeChat QR image.
export const PRIVATE_HOST_PATTERN =
  /^(?:localhost|.*\.localhost|.*\.local|.*\.internal|0\.|10\.|100\.(?:6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.|127\.|169\.254\.|172\.(?:1[6-9]|2\d|3[01])\.|192\.0\.[02]\.|192\.168\.|198\.(?:18|19)\.|198\.51\.100\.|203\.0\.113\.|(?:22[4-9]|2[3-5]\d)\.|\[::1?\]|\[::ffff:|\[(?:fc|fd)[0-9a-f]{2}:|\[fe[89ab][0-9a-f]:)/iu

export function isPublicHost(hostname: string): boolean {
  return hostname.trim().length > 0 && !PRIVATE_HOST_PATTERN.test(hostname)
}

export function isHttpUrl(value: string): boolean {
  const trimmed = value.trim()
  if (!trimmed) return false
  try {
    const url = new URL(trimmed)
    return (
      (url.protocol === 'http:' || url.protocol === 'https:') &&
      url.username.length === 0 &&
      url.password.length === 0 &&
      isPublicHost(url.hostname)
    )
  } catch {
    return false
  }
}

export function isHttpsUrl(value: string): boolean {
  const trimmed = value.trim()
  if (!trimmed) return false
  try {
    const url = new URL(trimmed)
    return (
      url.protocol === 'https:' &&
      url.username.length === 0 &&
      url.password.length === 0 &&
      isPublicHost(url.hostname)
    )
  } catch {
    return false
  }
}

export function safeHttpUrlOrNull(value: string | null | undefined): string | null {
  return value && isHttpUrl(value) ? value : null
}

export function safeHttpsUrlOrNull(value: string | null | undefined): string | null {
  return value && isHttpsUrl(value) ? value : null
}

export const httpUrlStringSchema = z.string().trim().url().max(2048).refine(isHttpUrl, {
  message: 'Must be an HTTP(S) URL without embedded credentials.'
})
