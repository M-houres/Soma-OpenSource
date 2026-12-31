import {
  observeProviderFailure,
  type ProviderFailureObserver
} from './provider-failure-observation'
import { createLogger } from '@aipoch/diagnostics/node'
import type { ServerResponse } from 'node:http'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'

import {
  ProviderLoopbackHttpHost,
  ProviderLoopbackRequestError,
  writeProviderLoopbackJson as json,
  type ProviderLoopbackHttpRequest
} from './provider-loopback-http-host'
import {
  DeterministicProviderErrorReplay,
  isDeterministicProviderErrorStatus,
  providerErrorClientStatus,
  providerRequestHeadersFingerprint,
  providerRequestFingerprint,
  readBoundedProviderErrorBody
} from './provider-error-replay'
import { fetchProviderRequest } from './provider-fetch'
import { resolveProviderHttpAccess } from './provider-http-access'
import { ManagedCallIdRegistry } from './managed-call-id'

const WIRE_PATH = {
  'chat-completions': '/v1/chat/completions',
  responses: '/v1/responses'
} as const
const HOP_BY_HOP_HEADERS = new Set([
  'connection',
  'content-encoding',
  'content-length',
  'host',
  'keep-alive',
  'proxy-authenticate',
  'proxy-authorization',
  'te',
  'trailer',
  'transfer-encoding',
  'upgrade'
])
type ProviderErrorSnapshot = Readonly<{
  body: Buffer
  headers: Record<string, string>
  status: number
}>

export type OpenAiProviderBridgeAttribution = Readonly<{
  projectId?: string
  sessionId?: string
  caseId?: string
}>

export type OpenAiProviderBridgeTarget = Readonly<{
  id: string
  onProviderFailure?: ProviderFailureObserver
  wire: keyof typeof WIRE_PATH
  endpoint: string
  key?: string
  resolveCredential?: () => Promise<string | undefined>
  frameworkId?: string
  onUnauthorized?: () => Promise<void>
  attribution?: OpenAiProviderBridgeAttribution
  resolveAttribution?: (
    providerSessionId: string
  ) =>
    | OpenAiProviderBridgeAttribution
    | undefined
    | Promise<OpenAiProviderBridgeAttribution | undefined>
  model: string
  adaptRequest?: (request: Record<string, unknown>) => Record<string, unknown>
  allowInsecureHttp?: boolean
  isInsecureHttpAllowed?: (url: string) => Promise<boolean>
}>

export type OpenAiProviderBridgeConnection = Readonly<{
  baseUrl: string
  token: string
}>

const requestHeaders = (request: ProviderLoopbackHttpRequest, key?: string): Headers => {
  const headers = new Headers()
  for (const [name, value] of Object.entries(request.headers)) {
    const normalized = name.toLowerCase()
    if (
      HOP_BY_HOP_HEADERS.has(normalized) ||
      // Fetch decodes upstream responses, so it must negotiate its own supported encodings.
      normalized === 'accept-encoding' ||
      normalized === 'authorization' ||
      normalized === 'x-api-key' ||
      normalized.startsWith('sec-fetch-') ||
      value === undefined
    ) {
      continue
    }
    if (Array.isArray(value)) {
      for (const item of value) headers.append(name, item)
    } else {
      headers.set(name, value)
    }
  }
  if (key) headers.set('authorization', `Bearer ${key}`)
  headers.set('content-type', 'application/json')
  return headers
}

const responseHeaders = (source: Headers): Record<string, string> => {
  const headers: Record<string, string> = {}
  for (const [name, value] of source) {
    if (!HOP_BY_HOP_HEADERS.has(name.toLowerCase())) headers[name] = value
  }
  return headers
}

const replayHeaders = (source: Headers): Headers => {
  const headers = new Headers(source)
  headers.delete('authorization')
  headers.delete('x-api-key')
  headers.delete('x-soma-call-id')
  return headers
}

const MANAGED_GATEWAY_RETRY_CODES = new Set([
  'upstream_error',
  'model_upstream_unavailable',
  'model_gateway_saturated',
  'model_upstream_rate_limited'
])
const MAX_MANAGED_GATEWAY_RETRIES = 2
const MAX_MANAGED_GATEWAY_RETRY_DELAY_MS = 3_000
const log = createLogger('provider-bridge')

const retryDelayMs = (response: Response, attempt: number): number | undefined => {
  const retryAfter = response.headers.get('retry-after')?.trim()
  if (retryAfter && /^\d+$/.test(retryAfter)) {
    const delayMs = Number(retryAfter) * 1_000
    return delayMs <= MAX_MANAGED_GATEWAY_RETRY_DELAY_MS ? delayMs : undefined
  }
  return 250 * 2 ** attempt
}

const waitForRetry = (delayMs: number, signal: AbortSignal): Promise<void> => {
  if (signal.aborted) {
    return Promise.reject(signal.reason ?? new DOMException('The request was aborted.', 'AbortError'))
  }
  if (delayMs <= 0) return Promise.resolve()
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', abort)
      resolve()
    }, delayMs)
    const abort = (): void => {
      clearTimeout(timer)
      signal.removeEventListener('abort', abort)
      reject(signal.reason ?? new DOMException('The request was aborted.', 'AbortError'))
    }
    signal.addEventListener('abort', abort, { once: true })
  })
}

const retryableManagedGatewayCode = async (
  response: Response
): Promise<string | undefined> => {
  if (response.status !== 429 && response.status !== 502 && response.status !== 503) {
    return undefined
  }
  const inspected = await readBoundedProviderErrorBody(response.clone(), {
    maxBytes: 16 * 1024,
    timeoutMs: 2_000
  })
  if (!inspected.complete || inspected.body.byteLength === 0) return undefined
  try {
    const parsed = JSON.parse(inspected.body.toString('utf8')) as {
      error?: { code?: unknown }
    }
    const code = parsed.error?.code
    return typeof code === 'string' && MANAGED_GATEWAY_RETRY_CODES.has(code)
      ? code
      : undefined
  } catch {
    return undefined
  }
}

export class OpenAiProviderBridge {
  private readonly targets: ReadonlyMap<string, OpenAiProviderBridgeTarget>
  private readonly wire: OpenAiProviderBridgeTarget['wire']
  private readonly host: ProviderLoopbackHttpHost<OpenAiProviderBridgeConnection>
  private target: OpenAiProviderBridgeTarget
  private readonly fetchImpl: typeof fetch
  private readonly managedCallIds = new ManagedCallIdRegistry()
  private readonly deterministicErrors =
    new DeterministicProviderErrorReplay<ProviderErrorSnapshot>()

  constructor(
    targets: readonly OpenAiProviderBridgeTarget[],
    initialTargetId: string,
    fetchImpl: typeof fetch = fetch
  ) {
    this.targets = new Map(targets.map((target) => [target.id, target]))
    const initial = this.targets.get(initialTargetId)
    this.fetchImpl = fetchImpl
    if (!initial) throw new Error('The initial OpenAI bridge target is not registered.')
    this.target = initial
    this.wire = initial.wire
    this.host = new ProviderLoopbackHttpHost({
      diagnosticName: 'openai',
      credentialMode: 'bearer-or-api-key',
      createConnection: (origin, token) => Object.freeze({ baseUrl: origin, token }),
      onUnauthorized: (response) =>
        json(response, 401, {
          error: { type: 'authentication_error', message: 'Unauthorized' }
        }),
      onError: (error, response) => {
        if (response.headersSent) {
          response.destroy(error instanceof Error ? error : undefined)
          return
        }
        const requestError = error instanceof ProviderLoopbackRequestError
        json(response, requestError ? 400 : 502, {
          error: {
            type: requestError ? 'invalid_request_error' : 'api_error',
            message: error instanceof Error ? error.message : 'OpenAI provider request failed.'
          }
        })
      },
      handle: (request, response) => this.handle(request, response)
    })
  }

  setTarget(targetId: string): boolean {
    const target = this.targets.get(targetId)
    if (!target || target.wire !== this.wire) return false
    if (this.target.id !== target.id) {
      this.deterministicErrors.clear()
      this.managedCallIds.clear()
    }
    this.target = target
    return true
  }

  clearErrorReplay(): void {
    this.deterministicErrors.clear()
  }

  async start(): Promise<OpenAiProviderBridgeConnection> {
    return this.host.start()
  }

  async close(): Promise<void> {
    this.deterministicErrors.clear()
    this.managedCallIds.clear()
    await this.host.close()
  }

  private async handle(
    request: ProviderLoopbackHttpRequest,
    response: ServerResponse
  ): Promise<void> {
    if (request.method !== 'POST') {
      json(response, 405, {
        error: { type: 'invalid_request_error', message: 'Method not allowed' }
      })
      return
    }

    const requestUrl = request.url
    if (requestUrl.pathname !== WIRE_PATH[this.wire]) {
      json(response, 404, { error: { type: 'not_found_error', message: 'Not found' } })
      return
    }

    const target = this.target
    const parsed = await request.readJsonObject()
    const adapted = target.adaptRequest?.(parsed) ?? parsed
    const endpoint = new URL(target.endpoint)
    if (endpoint.protocol !== 'http:' && endpoint.protocol !== 'https:') {
      throw new Error('The OpenAI provider target has no valid endpoint URL.')
    }
    const body = JSON.stringify({ ...adapted, model: target.model })
    const headersToForward = requestHeaders(request, target.key)
    let managedCallIdKey: string | undefined
    if (target.resolveCredential) {
      for (const name of [...headersToForward.keys()]) {
        if (name.toLowerCase().startsWith('x-soma-')) headersToForward.delete(name)
      }
      const credential = await target.resolveCredential().catch(() => undefined)
      if (!credential?.trim()) {
        json(response, 401, {
          error: {
            type: 'authentication_error',
            message: 'Sign in to Soma before using managed models.'
          }
        })
        return
      }
      headersToForward.set('authorization', `Bearer ${credential.trim()}`)
      const providerSessionId = request.headers['x-soma-agent-session-id']
      const trustedProviderSessionId =
        typeof providerSessionId === 'string' ? providerSessionId.trim() : undefined
      const requestAttribution = target.resolveAttribution
        ? trustedProviderSessionId &&
          trustedProviderSessionId.length <= 256 &&
          !trustedProviderSessionId.includes(',')
          ? await target.resolveAttribution(trustedProviderSessionId)
          : undefined
        : undefined
      const attribution = requestAttribution ?? target.attribution
      const callIdKey = providerRequestFingerprint(
        target.id,
        credential.trim(),
        requestUrl.pathname,
        body,
        JSON.stringify(attribution ?? null)
      )
      managedCallIdKey = callIdKey
      headersToForward.set(
        'x-soma-call-id',
        this.managedCallIds.callIdFor(request.headers, callIdKey)
      )
      if (target.frameworkId) headersToForward.set('x-soma-framework-id', target.frameworkId)
      if (attribution?.projectId) headersToForward.set('x-soma-project-id', attribution.projectId)
      if (attribution?.sessionId) headersToForward.set('x-soma-session-id', attribution.sessionId)
      if (attribution?.caseId) headersToForward.set('x-soma-case-id', attribution.caseId)
    }
    const replayKey = providerRequestFingerprint(
      target.id,
      requestUrl.pathname,
      providerRequestHeadersFingerprint(replayHeaders(headersToForward)),
      body
    )
    const replay = this.deterministicErrors.get(replayKey)
    if (replay) {
      response.writeHead(replay.status, replay.headers)
      response.end(replay.body)
      return
    }

    const startedAt = Date.now()
    const allowInsecureHttp = await resolveProviderHttpAccess(target, endpoint)
    let upstream: Response | undefined
    for (let attempt = 0; attempt <= MAX_MANAGED_GATEWAY_RETRIES; attempt += 1) {
      if (attempt > 0 && managedCallIdKey) {
        headersToForward.set(
          'x-soma-call-id',
          this.managedCallIds.callIdFor(request.headers, managedCallIdKey, { forceNew: true })
        )
      }
      upstream = await fetchProviderRequest(this.fetchImpl, endpoint, {
        method: 'POST',
        headers: headersToForward,
        body,
        signal: request.signal,
        allowInsecureHttp
      })
      const retryCode = managedCallIdKey
        ? await retryableManagedGatewayCode(upstream)
        : undefined
      const delayMs = retryDelayMs(upstream, attempt)
      if (
        attempt >= MAX_MANAGED_GATEWAY_RETRIES ||
        !retryCode ||
        delayMs === undefined
      ) {
        break
      }
      log.warn('retrying releasable managed model-gateway failure', {
        attempt: attempt + 1,
        status: upstream.status,
        code: retryCode,
        delayMs
      })
      await upstream.body?.cancel().catch(() => undefined)
      await waitForRetry(delayMs, request.signal)
    }
    if (!upstream) throw new Error('The OpenAI provider request was not dispatched.')
    if (upstream.status === 401 && target.onUnauthorized) {
      await target.onUnauthorized().catch(() => undefined)
    }
    const headers = responseHeaders(upstream.headers)
    if (isDeterministicProviderErrorStatus(upstream.status)) {
      const upstreamBody = await readBoundedProviderErrorBody(upstream, {
        signal: request.signal
      })
      await observeProviderFailure(
        target.onProviderFailure,
        {
          model: target.model,
          endpoint: target.wire === 'responses' ? 'responses' : 'openai',
          startedAt
        },
        upstream.status,
        upstreamBody.complete ? upstreamBody.body.toString('utf8') : undefined
      )
      delete headers['content-encoding']
      if (!upstreamBody.complete) headers['content-type'] = 'application/json'
      const bodyToReplay = upstreamBody.complete
        ? upstreamBody.body
        : Buffer.from(
            JSON.stringify({
              error: {
                type: 'invalid_request_error',
                message: `Provider request failed with status ${upstream.status}`
              }
            })
          )
      const snapshot = {
        body: bodyToReplay,
        headers: {
          ...headers,
          'content-length': String(bodyToReplay.byteLength),
          'x-open-science-upstream-status': String(upstream.status)
        },
        status: providerErrorClientStatus(upstream.status)
      }
      this.deterministicErrors.remember(replayKey, upstream.status, snapshot)
      response.writeHead(snapshot.status, snapshot.headers)
      response.end(snapshot.body)
      return
    }
    response.statusCode = upstream.status
    response.statusMessage = upstream.statusText
    for (const [name, value] of Object.entries(headers)) response.setHeader(name, value)
    if (!upstream.body) {
      response.end()
      return
    }
    await pipeline(Readable.from(upstream.body as AsyncIterable<Uint8Array>), response)
  }
}
