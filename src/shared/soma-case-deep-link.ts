import { SOMA_CASE_ID_PATTERN, SOMA_CASE_VERSION_PATTERN } from './soma-case-identifiers'

export const SOMA_CASE_PROTOCOL = 'soma:'

export const SOMA_CASE_DEEP_LINK_EVENT_CHANNEL = 'soma-cases:deep-link'
export const SOMA_CASE_DEEP_LINK_READY_CHANNEL = 'soma-cases:deep-link-ready'

export type SomaCaseDeepLink = Readonly<{
  caseId: string
  version: string
}>

export type SomaCaseDeepLinkEvent = Readonly<
  SomaCaseDeepLink & {
    url: string
  }
>

export type SomaCaseDeepLinkErrorCode =
  | 'not-soma-url'
  | 'invalid-url'
  | 'unsupported-route'
  | 'invalid-case-id'
  | 'invalid-version'
  | 'unexpected-query'

export type SomaCaseDeepLinkParseResult =
  | Readonly<{ ok: true; value: SomaCaseDeepLink }>
  | Readonly<{ ok: false; code: SomaCaseDeepLinkErrorCode; message: string }>

const fail = (code: SomaCaseDeepLinkErrorCode, message: string): SomaCaseDeepLinkParseResult => ({
  ok: false,
  code,
  message
})

// Accepts only the published distribution route. The website must not smuggle payment, authorization
// or arbitrary paths through this protocol; those remain desktop-owned flows after import.
export const parseSomaCaseDeepLink = (input: string): SomaCaseDeepLinkParseResult => {
  const value = input.trim()
  if (!value.toLowerCase().startsWith(SOMA_CASE_PROTOCOL))
    return fail('not-soma-url', 'The link does not use the soma:// protocol.')

  let url: URL
  try {
    url = new URL(value)
  } catch {
    return fail('invalid-url', 'The soma:// link is malformed.')
  }
  if (url.protocol !== SOMA_CASE_PROTOCOL)
    return fail('not-soma-url', 'The link does not use the soma:// protocol.')
  if (url.username || url.password || url.port || url.hash)
    return fail('unsupported-route', 'The soma:// link contains unsupported URL components.')

  const route = url.hostname.toLowerCase()
  const segments = url.pathname.split('/').filter(Boolean)
  if (route !== 'case' || segments.length !== 1)
    return fail('unsupported-route', 'Only soma://case/<case-id> is supported.')

  let caseId: string
  try {
    caseId = decodeURIComponent(segments[0] ?? '')
  } catch {
    return fail('invalid-case-id', 'The case id contains invalid percent encoding.')
  }
  if (!SOMA_CASE_ID_PATTERN.test(caseId))
    return fail('invalid-case-id', 'The case id is not a valid lowercase slug.')

  // URLSearchParams applies HTML form decoding, where an unescaped "+" becomes a
  // space. SemVer build metadata legitimately contains "+", so decode the raw
  // query without form semantics while keeping the same strict shape.
  const rawQuery = url.search.startsWith('?') ? url.search.slice(1) : url.search
  const rawEntries = rawQuery ? rawQuery.split('&') : []
  if (rawEntries.length !== 1)
    return fail('unexpected-query', 'The link must contain exactly one version parameter.')
  const [rawKey, rawVersion, ...extraParts] = rawEntries[0].split('=')
  if (rawKey !== 'version' || rawVersion === undefined || extraParts.length > 0)
    return fail('unexpected-query', 'The link must contain exactly one version parameter.')

  let version: string
  try {
    version = decodeURIComponent(rawVersion).trim()
  } catch {
    return fail('invalid-version', 'The case version contains invalid percent encoding.')
  }
  if (!SOMA_CASE_VERSION_PATTERN.test(version))
    return fail('invalid-version', 'The case version is not a valid semantic version.')

  return { ok: true, value: Object.freeze({ caseId, version }) }
}

export const somaCaseDeepLinkUrl = ({ caseId, version }: SomaCaseDeepLink): string =>
  `soma://case/${encodeURIComponent(caseId)}?version=${encodeURIComponent(version)}`
