import {
  CODEX_SUBSCRIPTION_PROVIDER_ID,
  isCodexSubscriptionProviderId
} from '../../../../shared/settings'
import { parseAgentModelTransportFailure } from '../../../../shared/agent-model-error'
import {
  isMcpServerStartupTimeout,
  MCP_SERVER_STARTUP_TIMEOUT_MESSAGE
} from '../../../../shared/run-error-classification'

// Assembles a failed-run diagnostic report locally. Nothing here transmits anything: the helpers only
// build human-readable text for the user to review and copy. The runtime log stays on the device and
// is never inlined.

// Shown in the failure row AND seeded into the report when a failed run carries no error text. Defined
// once so the text the user sees always equals the text they report ("shown == reported").
export const RUN_FAILED_FALLBACK_ERROR = 'The run failed with no error message.'

const SOMA_GATEWAY_STATUS_PATTERN = /\bThe Soma model gateway returned status\s+(\d{3})\b/i
const WINDOWS_PROTECTED_RUNTIME_PATTERN =
  /\bWindows runtime is incompatible with protected execution\b/i
const WINDOWS_ACL_DENIED_PATTERN = /\bWINDOWS_ACL_(?:ACCESS_)?DENIED\b/i
const SOMA_GATEWAY_CONNECTION_FAILURE_PATTERN =
  /\bAPI Error:\s*502\s+(?:TypeError:\s*)?fetch failed\b/i
const INSUFFICIENT_BALANCE_PATTERN =
  /(?:\b(?:available |the )?credit balance is insufficient\b|\binsufficient_balance\b)/i
const LOCAL_BRIDGE_SENTENCE_PATTERN =
  /\s*If it persists,\s*check your inference gateway\b[^.]*(?:\.|$)/gi
const LOCAL_BRIDGE_ADDRESS_PATTERN = /\b(?:127\.0\.0\.1|localhost):\d+\b/gi

// Main-process failures can contain the loopback compatibility bridge that only exists inside the
// desktop app. It is actionable to a maintainer but misleading to a customer, so every renderer-facing
// fallback removes the address and the sentence that tells people to inspect it.
export const scrubLocalBridgeDetails = (error: string | null | undefined): string =>
  (error ?? '')
    .replace(LOCAL_BRIDGE_SENTENCE_PATTERN, '')
    .replace(LOCAL_BRIDGE_ADDRESS_PATTERN, 'Soma local bridge')
    .replace(/[ \t]+([.,;:])/g, '$1')
    .replace(/[ \t]{2,}/g, ' ')
    .trim()

export const normalizeRunFailureError = (error: string | null | undefined): string =>
  scrubLocalBridgeDetails(error) || RUN_FAILED_FALLBACK_ERROR

export type SomaRunFailureClassification =
  | 'insufficient-balance'
  | 'gateway-connection-failed'
  | 'model-provider-connection-failed'
  | 'model-request-failed'
  | 'mcp-startup-timeout'
  | { kind: 'gateway-unavailable'; status: number }
  | { kind: 'model-provider-unavailable'; status?: number }
  | { kind: 'model-provider-rejected'; status: number }
  | { kind: 'request-too-large'; status?: number }

const MODEL_PROVIDER_UNAVAILABLE_FRIENDLY_PATTERN =
  /\bThe model provider is temporarily unavailable(?: \(HTTP (\d{3})\))?/i
const MODEL_PROVIDER_REJECTED_FRIENDLY_PATTERN =
  /\bThe model provider rejected the request(?: \(HTTP (\d{3})\))?/i
const MODEL_PROVIDER_TOO_LARGE_FRIENDLY_PATTERN =
  /\bThe request is too large for the model provider(?: \(HTTP (\d{3})\))?/i
const MODEL_PROVIDER_CONNECTION_FRIENDLY_PATTERN =
  /\bCould not connect to the model provider\b/i
const MODEL_REQUEST_FAILED_PATTERN = /\bThe model request failed\. Try again\./i

const optionalStatus = (value: string | undefined): number | undefined => {
  if (!value) return undefined
  const status = Number(value)
  return Number.isInteger(status) ? status : undefined
}

// Recognizes the two stable, machine-authored failures from the Soma model gateway. The upstream
// retry copy is deliberately handled here, before arbitrary provider text reaches the user.
export const classifySomaRunFailure = (
  error: string | null | undefined
): SomaRunFailureClassification | undefined => {
  const message = error?.trim()
  if (!message) return undefined
  if (INSUFFICIENT_BALANCE_PATTERN.test(message)) return 'insufficient-balance'
  if (
    isMcpServerStartupTimeout(message) ||
    message === MCP_SERVER_STARTUP_TIMEOUT_MESSAGE
  ) {
    return 'mcp-startup-timeout'
  }

  const adapterFailure = parseAgentModelTransportFailure(message)
  if (adapterFailure) {
    if (adapterFailure.kind === 'network') return 'model-provider-connection-failed'
    if (adapterFailure.kind === 'protocol') return 'model-request-failed'
    if (adapterFailure.kind === 'limit') return { kind: 'request-too-large' }
    if (adapterFailure.status === 402) return 'insufficient-balance'
    if (adapterFailure.status === 413) {
      return { kind: 'request-too-large', status: adapterFailure.status }
    }
    if (
      adapterFailure.status === 408 ||
      adapterFailure.status === 429 ||
      adapterFailure.status >= 500
    ) {
      return { kind: 'model-provider-unavailable', status: adapterFailure.status }
    }
    return { kind: 'model-provider-rejected', status: adapterFailure.status }
  }

  const unavailable = MODEL_PROVIDER_UNAVAILABLE_FRIENDLY_PATTERN.exec(message)
  if (unavailable) {
    const status = optionalStatus(unavailable[1])
    return { kind: 'model-provider-unavailable', ...(status ? { status } : {}) }
  }
  const rejected = MODEL_PROVIDER_REJECTED_FRIENDLY_PATTERN.exec(message)
  if (rejected?.[1]) {
    return { kind: 'model-provider-rejected', status: Number(rejected[1]) }
  }
  const tooLarge = MODEL_PROVIDER_TOO_LARGE_FRIENDLY_PATTERN.exec(message)
  if (tooLarge) {
    const status = optionalStatus(tooLarge[1])
    return { kind: 'request-too-large', ...(status ? { status } : {}) }
  }
  if (MODEL_PROVIDER_CONNECTION_FRIENDLY_PATTERN.test(message)) {
    return 'model-provider-connection-failed'
  }
  if (MODEL_REQUEST_FAILED_PATTERN.test(message)) return 'model-request-failed'

  if (SOMA_GATEWAY_CONNECTION_FAILURE_PATTERN.test(message)) return 'gateway-connection-failed'
  const gatewayMatch = SOMA_GATEWAY_STATUS_PATTERN.exec(message)
  if (!gatewayMatch) return undefined
  const status = Number(gatewayMatch[1])
  return status >= 500 && status <= 599 ? { kind: 'gateway-unavailable', status } : undefined
}

export const isInsufficientBalanceRunFailure = (error: string | null | undefined): boolean =>
  classifySomaRunFailure(error) === 'insufficient-balance'

// Stable gateway failures that users can act on. Matching on the server's message text keeps the
// protocol unchanged; the first match wins, so specific causes precede the generic upstream failure.
const SOMA_GATEWAY_ERROR_KEYS: Array<[RegExp, string]> = [
  [
    /request is too large for the model gateway|request_too_large/i,
    'This Session has grown past the model request size limit. Start a new Session, or compact this one, then retry.'
  ],
  [
    /trial credit can only be used|trial_model_not_eligible/i,
    'Your trial credit only works with DeepSeek Flash. Switch models, or top up to use other models.'
  ],
  [
    /model service is at capacity|model service is busy|model_gateway_saturated/i,
    'The model service is busy right now. Try again in a moment.'
  ],
  [
    /low_balance_concurrency_limit|Your balance is low, so only one model call/i,
    'Your balance is low, so Soma runs one task at a time. Wait for the current task to finish, then try again.'
  ],
  [
    /too many model calls in flight|Too many active model reservations|model_gateway_user_limit|reservation_concurrency_limit/i,
    'This account has too many model calls running at once. Try again in a moment.'
  ],
  [
    /No model upstream is currently available|model_upstream_unavailable/i,
    'The Soma model service is temporarily unavailable. Try again in a moment.'
  ],
  [
    /requested model is not available|upstream model was not found|No active price exists for this model|model_not_found|model_price_unavailable/i,
    'This model is not available right now. Switch to another model.'
  ],
  [
    /upstream model request failed|upstream_error|upstream_timeout|upstream_unreachable|upstream_invalid_json|upstream response|upstream returned no response body/i,
    'The model request failed. Try again.'
  ]
]

export const somaGatewayErrorKey = (error: string | null | undefined): string | undefined => {
  const message = error?.trim()
  if (!message) return undefined
  const match = SOMA_GATEWAY_ERROR_KEYS.find(([pattern]) => pattern.test(message))
  return match?.[1]
}

// Protected Notebook execution needs to change the runtime folder DACL. A restricted launch token
// (for example an agent sandbox) cannot do that, so surface recovery instead of the raw probe error.
export const isWindowsProtectedRuntimeFailure = (error: string | null | undefined): boolean =>
  WINDOWS_PROTECTED_RUNTIME_PATTERN.test(error ?? '')

export const isWindowsProtectedRuntimeAclDenied = (error: string | null | undefined): boolean =>
  isWindowsProtectedRuntimeFailure(error) && WINDOWS_ACL_DENIED_PATTERN.test(error ?? '')

// Runtime versions the preload bridge exposes; kept loose so callers can pass a partial snapshot.
export type ReportRuntimeVersions = {
  electron?: string
  chrome?: string
  node?: string
}

// Everything the dialog knows about a failed run at report time. All optional but `error` so the
// bundle degrades gracefully when a field (provider, version) has not loaded yet.
export type ErrorReportContext = {
  error: string
  appVersion?: string
  platform?: string
  frameworkName?: string
  providerName?: string
  model?: string
  runtimeVersions?: ReportRuntimeVersions
}

// Maps process.platform to a human-readable OS name for the local copy-to-clipboard diagnostic report.
export const osLabelForPlatform = (platform: string | undefined): string | undefined => {
  switch (platform) {
    case 'win32':
      return 'Windows'
    case 'linux':
      return 'Linux'
    case 'darwin':
      return 'macOS'
    default:
      return undefined
  }
}

// Holds the session-level identifiers that tell us which framework and backend were active when the
// run failed. Both are optional because older sessions were persisted before these fields were added.
export type SessionReportSubject = {
  agentFrameworkId?: string
  agentBackendId?: string
  model?: string
}

// The framework/provider/model the report should attribute the failure to, resolved from the session's
// stored subject and run-time model snapshot so later settings changes cannot misattribute it.
export type ResolvedSubject = {
  frameworkName?: string
  providerName?: string
  model?: string
}

const normalizeSessionProviderId = (providerId: string | undefined): string | undefined => {
  if (!providerId) return undefined

  return isCodexSubscriptionProviderId(providerId) ||
    providerId === 'codex-shared' ||
    providerId === 'codex-isolated'
    ? CODEX_SUBSCRIPTION_PROVIDER_ID
    : providerId
}

// Agent backend ids encode the framework and provider as "{frameworkId}:{providerId}". Split only
// the first colon because provider ids may contain their own namespace (for example "ssh:box").
export const resolveSessionProviderId = (
  agentBackendId: string | undefined
): string | undefined => {
  if (!agentBackendId) return undefined
  const colonIndex = agentBackendId.indexOf(':')
  return normalizeSessionProviderId(
    colonIndex === -1 ? undefined : agentBackendId.slice(colonIndex + 1)
  )
}

// Resolves the framework name and provider from the session's own stored identifiers. backendId is
// encoded as "${frameworkId}:${providerId}" (see service.ts) — we split on the first colon because
// provider ids can themselves contain colons (e.g. "ssh:alias"). Codex subscription sessions retain
// mode-specific backend ids, which normalize to the single provider card exposed in renderer settings.
export const resolveSessionSubject = (
  subject: SessionReportSubject,
  providers: Array<{ id: string; name: string }>,
  agentFrameworks: Array<{ id: string; displayName: string }>
): ResolvedSubject => {
  const frameworkName = subject.agentFrameworkId
    ? (agentFrameworks.find((f) => f.id === subject.agentFrameworkId)?.displayName ??
      subject.agentFrameworkId)
    : undefined

  if (!subject.agentBackendId) return { frameworkName, model: subject.model }

  const providerId = resolveSessionProviderId(subject.agentBackendId)

  const provider = providerId ? providers.find((p) => p.id === providerId) : undefined
  const providerName = provider?.name

  return { frameworkName, providerName, model: subject.model }
}
export const formatProviderModel = (context: ErrorReportContext): string => {
  if (context.providerName && context.model) return `${context.providerName} · ${context.model}`
  if (context.providerName) return context.providerName
  if (context.model) return context.model
  return 'Unknown'
}

// Joins the runtime versions into one line, e.g. "Electron 30.0.0, Chrome 124, Node 20.11".
const formatRuntimeVersions = (context: ErrorReportContext): string => {
  const runtime = context.runtimeVersions
  if (!runtime) return ''
  return [
    runtime.electron ? `Electron ${runtime.electron}` : undefined,
    runtime.chrome ? `Chrome ${runtime.chrome}` : undefined,
    runtime.node ? `Node ${runtime.node}` : undefined
  ]
    .filter(Boolean)
    .join(', ')
}

// Renders the full "Environment" section for the copy-to-clipboard bundle. Kept as a labelled list so
// a maintainer can read it at a glance and a user can scan it before sharing.
export const buildEnvironmentBlock = (context: ErrorReportContext): string => {
  const runtimeLine = formatRuntimeVersions(context)
  return [
    `- App version: ${context.appVersion ?? 'Unknown'}`,
    `- Operating system: ${osLabelForPlatform(context.platform) ?? context.platform ?? 'Unknown'}`,
    `- Agent framework: ${context.frameworkName ?? 'Unknown'}`,
    `- Provider / model: ${formatProviderModel(context)}`,
    runtimeLine ? `- Runtime: ${runtimeLine}` : undefined
  ]
    .filter(Boolean)
    .join('\n')
}

// Builds the full copy-to-clipboard report: the error, the environment block, and an explicit note
// that the local log is not included so the user knows to attach it themselves if they want to.
export const buildErrorReportText = (context: ErrorReportContext): string =>
  [
    '## What happened',
    '',
    context.error.trim() || 'A run failed with no error message.',
    '',
    '## Environment',
    '',
    buildEnvironmentBlock(context),
    '',
    '## Logs',
    '',
    'The runtime log is not included automatically. It stays on this device; attach it from',
    'Settings → General → Diagnostics if you want to share it.'
  ].join('\n')

const REPORT_BODY_LIMIT = 30_000

// Redacts values that are never useful to support and can expose the local machine or credentials.
// The full runtime log is still never included; this only makes the pasted error text safer to send.
export const sanitizeErrorForSupport = (error: string): string =>
  scrubLocalBridgeDetails(error)
    .replace(/\bBearer\s+[A-Za-z0-9._~+/=-]+/gi, 'Bearer [REDACTED]')
    .replace(/\bsk-[A-Za-z0-9_-]{12,}\b/g, 'sk-[REDACTED]')
    .replace(/([A-Za-z]:\\Users\\)[^\\\s]+/gi, '$1[user]')
    .replace(/\/Users\/[^/\s]+/g, '/Users/[user]')

// Opens the user's mail client with a complete, sanitized report already addressed to support. This
// is intentionally a mailto rather than a silent upload: the client has no support-write endpoint, and
// the app must not claim it sent data it only prepared.
export const buildErrorReportMailto = (
  context: ErrorReportContext,
  supportEmail: string
): string => {
  const sanitizedContext: ErrorReportContext = {
    ...context,
    error: sanitizeErrorForSupport(context.error) || RUN_FAILED_FALLBACK_ERROR
  }
  const subject = `[Soma] Error report${context.appVersion ? ` - v${context.appVersion}` : ''}`
  const body = buildErrorReportText(sanitizedContext).slice(0, REPORT_BODY_LIMIT)
  return `mailto:${supportEmail}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`
}
