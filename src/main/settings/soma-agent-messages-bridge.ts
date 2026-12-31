import type { ServerResponse } from 'node:http'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'

import { countMessagesInputTokens } from '@aipoch/providers/protocol'

import { fetchProviderRequest } from './provider-fetch'
import { resolveProviderHttpAccess } from './provider-http-access'
import {
  observeProviderFailure,
  type ProviderFailureObserver
} from './provider-failure-observation'
import {
  DeterministicProviderErrorReplay,
  isDeterministicProviderErrorStatus,
  providerErrorClientStatus,
  providerRequestFingerprint,
  providerRequestHeadersFingerprint,
  readBoundedProviderErrorBody
} from './provider-error-replay'
import {
  copyProviderResponseHeaders,
  PROVIDER_HOP_BY_HOP_HEADERS,
  ProviderLoopbackHttpHost,
  ProviderLoopbackRequestError,
  withProviderConnectionMarker,
  writeProviderLoopbackJson as json,
  type ProviderLoopbackHttpRequest
} from './provider-loopback-http-host'

const ALLOWED_PATHS = new Set(['/v1/messages', '/v1/messages/count_tokens'])

type ProviderErrorSnapshot = Readonly<{
  body: Buffer
  headers: Record<string, string>
  status: number
}>

export type SomaAgentMessagesBridgeTarget = Readonly<{
  id: string
  endpoint: string
  key?: string
  model: string
  useApiKeyHeader?: boolean
  onProviderFailure?: ProviderFailureObserver
  allowInsecureHttp?: boolean
  isInsecureHttpAllowed?: (url: string) => Promise<boolean>
}>

export type SomaAgentMessagesBridgeConnection = Readonly<{
  baseUrl: string
  token: string
}>

const requestHeaders = (
  request: ProviderLoopbackHttpRequest,
  key?: string,
  useApiKeyHeader = false
): Headers => {
  const headers = new Headers()
  for (const [name, value] of Object.entries(request.headers)) {
    const normalized = name.toLowerCase()
    if (
      PROVIDER_HOP_BY_HOP_HEADERS.has(normalized) ||
      normalized === 'content-encoding' ||
      // Fetch decodes the upstream response and negotiates its own accepted encodings.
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
  if (key) {
    if (useApiKeyHeader) headers.set('x-api-key', key)
    else headers.set('authorization', `Bearer ${key}`)
  }
  headers.set('content-type', 'application/json')
  return headers
}

// Keeps provider credentials and endpoint selection in the Soma host process. The built-in Agent
// receives only a revocable loopback token and the exact Messages wire it was authenticated for.
export class SomaAgentMessagesBridge {
  private readonly host: ProviderLoopbackHttpHost<SomaAgentMessagesBridgeConnection>
  private readonly endpoint: URL
  private readonly fetchImpl: typeof fetch
  private readonly deterministicErrors =
    new DeterministicProviderErrorReplay<ProviderErrorSnapshot>()

  constructor(
    private readonly target: SomaAgentMessagesBridgeTarget,
    fetchImpl: typeof fetch = fetch
  ) {
    this.endpoint = new URL(target.endpoint)
    if (
      !['http:', 'https:'].includes(this.endpoint.protocol) ||
      this.endpoint.username ||
      this.endpoint.password
    ) {
      throw new Error('The Soma Agent Messages target has no valid endpoint URL.')
    }
    this.fetchImpl = fetchImpl
    this.host = new ProviderLoopbackHttpHost({
      diagnosticName: 'soma-agent-messages',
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
            message: error instanceof Error ? error.message : 'Messages provider request failed.'
          }
        })
      },
      handle: (request, response) => this.handle(request, response)
    })
  }

  start(): Promise<SomaAgentMessagesBridgeConnection> {
    return this.host.start()
  }

  async close(): Promise<void> {
    this.deterministicErrors.clear()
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
    if (!ALLOWED_PATHS.has(request.url.pathname)) {
      json(response, 404, { error: { type: 'not_found_error', message: 'Not found' } })
      return
    }
    if (request.url.pathname === '/v1/messages/count_tokens') {
      json(response, 200, {
        input_tokens: countMessagesInputTokens(await request.readJsonObject())
      })
      return
    }

    const parsed = await request.readJsonObject()
    const body = JSON.stringify({ ...parsed, model: this.target.model })
    const headersToForward = requestHeaders(
      request,
      this.target.key,
      this.target.useApiKeyHeader === true
    )
    const replayKey = providerRequestFingerprint(
      this.target.id,
      providerRequestHeadersFingerprint(headersToForward),
      body
    )
    const replay = this.deterministicErrors.get(replayKey)
    if (replay) {
      response.writeHead(replay.status, replay.headers)
      response.end(replay.body)
      return
    }

    const startedAt = Date.now()
    const allowInsecureHttp = await resolveProviderHttpAccess(this.target, this.endpoint)
    const upstream = await fetchProviderRequest(
      withProviderConnectionMarker(this.fetchImpl, response),
      this.endpoint,
      {
        method: 'POST',
        headers: headersToForward,
        body,
        signal: request.signal,
        allowInsecureHttp
      }
    )
    const headers = copyProviderResponseHeaders(upstream.headers)
    if (isDeterministicProviderErrorStatus(upstream.status)) {
      const upstreamBody = await readBoundedProviderErrorBody(upstream, {
        signal: request.signal
      })
      await observeProviderFailure(
        this.target.onProviderFailure,
        { model: this.target.model, endpoint: 'anthropic', startedAt },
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
