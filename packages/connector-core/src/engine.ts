import type { ConnectorCredentials, ToolContext, ToolDescriptor } from './types'
import { abortableDelay } from './abortable-delay'
import { CONNECTOR_RETRYABLE_STATUS, connectorRetryDelay } from './request-policy'
import { PublicResponseCache, type ResponseCacheOptions } from './response-cache'

const DEFAULT_TIMEOUT_MS = 30_000
const DEFAULT_TOTAL_TIMEOUT_MS = 120_000
const DEFAULT_MAX_RESPONSE_BYTES = 64 * 1024 * 1024

// Transient-failure retry policy shared by every connector call. Public bio APIs (PubChem PUG-REST,
// GTEx, NCBI) routinely return 429/5xx or a brief connection failure under load; a couple of
// backed-off retries turn those blips into successes instead of surfacing them to the notebook.
const DEFAULT_RETRIES = 2
const DEFAULT_BACKOFF_MS = 400

// Some public APIs (e.g. AlphaFold EBI) reject requests without a User-Agent; send a stable one.
const DEFAULT_USER_AGENT = 'connector-core/0.1.0'
const SENSITIVE_QUERY_PARAM =
  /^(?:api[_-]?key|key|token|access[_-]?token|auth|authorization|secret|password|passwd|signature|sig|email|mailto)$/i

type TimeoutPhase = 'waiting for response headers' | 'reading the response body'

// Strips credential query params (NCBI email/api_key) from a URL before it can land in an error
// message or log. Falls back to the raw string if it doesn't parse as a URL.
function redactUrl(url: string): string {
  try {
    const parsed = new URL(url)
    parsed.searchParams.delete('email')
    parsed.searchParams.delete('api_key')
    return parsed.toString()
  } catch {
    return url
  }
}

export class ConnectorHttpError extends Error {
  override readonly name = 'ConnectorHttpError'
  readonly status: number

  constructor(status: number, url: string, suffix = '') {
    super(`HTTP ${status} for ${redactUrl(url)}.${suffix}`)
    this.status = status
  }
}

class ConnectorRequestTimeoutError extends Error {
  override readonly name = 'ConnectorRequestTimeoutError'

  constructor(target: string, timeoutMs: number, attempts?: number, phase?: TimeoutPhase) {
    super(
      `${
        attempts === undefined
          ? `Connector call exceeded the ${timeoutMs}ms total deadline for ${target}`
          : `Connector request timed out after ${attempts} ${attempts === 1 ? 'attempt' : 'attempts'} of ${timeoutMs}ms for ${redactUrl(target)}${phase ? ` while ${phase}` : ''}`
      }. This is the Connector's own deadline; increasing an outer execution timeout will not extend it. Do not retry solely with a longer timeout.`
    )
  }
}

class ConnectorResponseTooLargeError extends Error {
  override readonly name = 'ConnectorResponseTooLargeError'

  constructor(url: string, maxResponseBytes: number) {
    super(`Connector response exceeded the ${maxResponseBytes}-byte limit for ${redactUrl(url)}`)
  }
}

// Generic executor shared by every connector: declarative { url, parse } or a run() escape hatch.
export class ParserEngine {
  private readonly redactDiagnosticText: (value: string) => string
  private readonly fetchImpl: typeof fetch
  private readonly userAgent: string
  private readonly timeoutMs: number
  private readonly totalTimeoutMs: number
  private readonly maxResponseBytes: number
  private readonly retries: number
  private readonly backoffMs: number
  private readonly responseCache?: PublicResponseCache

  constructor(opts?: {
    redactDiagnosticText?: (value: string) => string
    fetchImpl?: typeof fetch
    userAgent?: string
    timeoutMs?: number
    totalTimeoutMs?: number
    maxResponseBytes?: number
    retries?: number
    retryBackoffMs?: number
    responseCache?: ResponseCacheOptions
  }) {
    this.redactDiagnosticText = (value) => {
      try {
        return opts?.redactDiagnosticText?.(value) ?? '[redacted]'
      } catch {
        return '[redacted]'
      }
    }
    this.fetchImpl = opts?.fetchImpl ?? fetch
    this.userAgent = opts?.userAgent ?? DEFAULT_USER_AGENT
    this.timeoutMs = opts?.timeoutMs ?? DEFAULT_TIMEOUT_MS
    this.totalTimeoutMs = opts?.totalTimeoutMs ?? DEFAULT_TOTAL_TIMEOUT_MS
    this.maxResponseBytes = opts?.maxResponseBytes ?? DEFAULT_MAX_RESPONSE_BYTES
    this.retries = opts?.retries ?? DEFAULT_RETRIES
    this.backoffMs = opts?.retryBackoffMs ?? DEFAULT_BACKOFF_MS
    this.responseCache = opts?.responseCache
      ? new PublicResponseCache(opts.responseCache)
      : undefined
  }

  async call(
    descriptor: ToolDescriptor,
    args: Record<string, unknown>,
    credentials: ConnectorCredentials,
    signal?: AbortSignal
  ): Promise<unknown> {
    signal?.throwIfAborted()
    for (const key of descriptor.required ?? []) {
      if (args[key] == null) throw new Error(`missing required arg: ${key}`)
    }
    const totalTimeoutMs = descriptor.totalTimeoutMs ?? this.totalTimeoutMs
    const requestTimeoutMs = descriptor.requestTimeoutMs ?? this.timeoutMs
    const deadline = Date.now() + totalTimeoutMs
    const controller = new AbortController()
    const callSignal = signal ? AbortSignal.any([signal, controller.signal]) : controller.signal
    const totalTimer = setTimeout(
      () =>
        controller.abort(
          new ConnectorRequestTimeoutError(
            `${descriptor.connector}/${descriptor.id}`,
            totalTimeoutMs
          )
        ),
      totalTimeoutMs
    )
    let onAbort: () => void = () => {}
    const aborted = new Promise<never>((_, reject) => {
      onAbort = () => reject(callSignal.reason)
      callSignal.addEventListener('abort', onAbort, { once: true })
    })
    const execute = async (): Promise<unknown> => {
      const ctx = this.makeContext(
        descriptor.credentialKeys
          ? Object.fromEntries(descriptor.credentialKeys.map((key) => [key, credentials[key]]))
          : credentials,
        callSignal,
        deadline,
        descriptor.maxResponseBytes ?? this.maxResponseBytes,
        requestTimeoutMs,
        descriptor.retryTimeouts === true
      )
      let result: unknown
      if (descriptor.run) {
        result = await descriptor.run(ctx, args)
      } else {
        if (!descriptor.url || !descriptor.parse) {
          throw new Error(`descriptor ${descriptor.id} needs either run() or url()+parse()`)
        }
        const url = descriptor.url(args)
        const raw =
          descriptor.format === 'text' ? await ctx.fetchText(url) : await ctx.fetchJson(url)
        result = await descriptor.parse(raw, args)
      }
      callSignal.throwIfAborted()
      return result
    }
    try {
      return await Promise.race([execute(), aborted])
    } finally {
      clearTimeout(totalTimer)
      callSignal.removeEventListener('abort', onAbort)
      // Stop sibling requests if a run-style descriptor fails partway through a batch.
      controller.abort()
    }
  }

  private makeContext(
    credentials: ConnectorCredentials,
    signal: AbortSignal,
    deadline: number,
    maxResponseBytes: number,
    requestTimeoutMs: number,
    retryTimeouts: boolean
  ): ToolContext {
    const credentialsAllowCache = Object.values(credentials).every(
      (value) => value == null || String(value).trim() === ''
    )
    const cacheKeyFor = (url: string, accept: string, allow: boolean): string | undefined => {
      if (!this.responseCache || !allow || !credentialsAllowCache) return undefined
      try {
        const parsed = new URL(url)
        if (parsed.username || parsed.password) return undefined
        for (const key of parsed.searchParams.keys()) {
          if (SENSITIVE_QUERY_PARAM.test(key)) return undefined
        }
      } catch {
        return undefined
      }
      return `${accept}\n${url}`
    }
    const responseAllowsCache = (response: Response): boolean => {
      if (!response.ok) return false
      const cacheControl = response.headers?.get?.('cache-control') ?? ''
      if (/\b(?:no-store|private|no-cache)\b/i.test(cacheControl)) return false
      if (response.headers?.get?.('set-cookie')) return false
      const vary = response.headers?.get?.('vary') ?? ''
      if (/(^|,)\s*(?:\*|authorization|cookie)\s*(?:,|$)/i.test(vary)) return false
      return true
    }
    const doFetch = async (
      url: string,
      accept: string,
      init?: RequestInit,
      retries = this.retries,
      allowHttpStatuses: readonly number[] = []
    ): Promise<{ response: Response; bodyText?: string }> => {
      for (let attempt = 0; ; attempt++) {
        signal.throwIfAborted()
        const controller = new AbortController()
        let idleTimer: ReturnType<typeof setTimeout> | undefined
        let timedOut = false
        let timeoutPhase: TimeoutPhase | undefined
        const armTimeout = (phase: TimeoutPhase): void => {
          if (idleTimer) clearTimeout(idleTimer)
          idleTimer = setTimeout(() => {
            timedOut = true
            timeoutPhase = phase
            controller.abort()
          }, requestTimeoutMs)
        }
        const requestSignal = AbortSignal.any([controller.signal, signal])
        let res: Response | undefined
        let bodyText: string | undefined
        let bodyComplete = false
        let caught = false
        let failure: unknown
        try {
          armTimeout('waiting for response headers')
          res = await this.fetchImpl(url, {
            ...init,
            headers: { accept, 'user-agent': this.userAgent, ...init?.headers },
            signal: requestSignal
          })
          if ((res.ok || allowHttpStatuses.includes(res.status)) && res.body) {
            const reader = res.body.getReader()
            // Native fetch observes abort too; explicitly cancel injected/independent streams.
            const cancelReader = (): void => {
              void reader.cancel(requestSignal.reason).catch(() => {})
            }
            requestSignal.addEventListener('abort', cancelReader, { once: true })
            if (requestSignal.aborted) cancelReader()
            const decoder = new TextDecoder()
            const chunks: string[] = []
            let responseBytes = 0
            try {
              armTimeout('reading the response body')
              for (;;) {
                const chunk = await reader.read()
                requestSignal.throwIfAborted()
                if (chunk.done) {
                  bodyComplete = true
                  break
                }
                if (chunk.value.byteLength === 0) continue
                responseBytes += chunk.value.byteLength
                if (responseBytes > maxResponseBytes) {
                  const error = new ConnectorResponseTooLargeError(url, maxResponseBytes)
                  controller.abort(error)
                  throw error
                }
                chunks.push(decoder.decode(chunk.value, { stream: true }))
                armTimeout('reading the response body')
              }
              chunks.push(decoder.decode())
              bodyText = chunks.join('')
            } finally {
              requestSignal.removeEventListener('abort', cancelReader)
              reader.releaseLock()
            }
          }
        } catch (err) {
          caught = true
          failure = err
        } finally {
          if (idleTimer) clearTimeout(idleTimer)
          // Do not drain unbounded error bodies or wait for a broken cancellation hook.
          // A cleanup failure must never replace the HTTP/read error.
          if (res?.body && !bodyComplete) {
            void res.body.cancel().catch(() => {})
            controller.abort()
          }
        }
        signal.throwIfAborted()
        if (caught) {
          if (failure instanceof ConnectorResponseTooLargeError) throw failure
          if (timedOut) {
            const delay = connectorRetryDelay(attempt, null, this.backoffMs)
            if (
              retryTimeouts &&
              attempt < retries &&
              Date.now() + delay + requestTimeoutMs <= deadline
            ) {
              await abortableDelay(delay, signal)
              continue
            }
            throw new ConnectorRequestTimeoutError(url, requestTimeoutMs, attempt + 1, timeoutPhase)
          }
          // Immediate network failures may be transient, so retry them within the bounded budget.
          if (attempt < retries) {
            await abortableDelay(connectorRetryDelay(attempt, null, this.backoffMs), signal)
            continue
          }
          throw failure
        }
        if (!res) throw new Error(`No response for ${redactUrl(url)}`)
        if (res.ok || allowHttpStatuses.includes(res.status)) {
          signal?.throwIfAborted()
          return { response: res, ...(bodyText !== undefined ? { bodyText } : {}) }
        }
        // Retry only transient upstream statuses; never shorten the server's requested wait.
        const retryable = CONNECTOR_RETRYABLE_STATUS.has(res.status)
        const retryAfter = res.headers?.get?.('retry-after') ?? null
        const delay = retryable ? connectorRetryDelay(attempt, retryAfter, this.backoffMs) : 0
        const insufficientBudget = delay >= deadline - Date.now()
        if (attempt < retries && retryable && !(retryAfter && insufficientBudget)) {
          await abortableDelay(delay, signal)
          continue
        }
        const retryHint =
          retryable && retryAfter
            ? ` Retry after ${Math.ceil(delay / 1_000)}s.${insufficientBudget ? ' The remaining call budget cannot accommodate this wait.' : ''}`
            : ''
        throw new ConnectorHttpError(res.status, url, retryHint)
      }
    }
    const postFormText = async (url: string, body: FormData): Promise<string> => {
      // Native fetch supplies the multipart boundary. Do not resubmit a job after a lost reply.
      const { response, bodyText } = await doFetch(
        url,
        'application/json',
        { method: 'POST', body },
        0
      )
      return bodyText === undefined ? response.text() : bodyText
    }
    const postUrlEncodedText = async (url: string, body: URLSearchParams): Promise<string> => {
      const { response, bodyText } = await doFetch(
        url,
        'application/json',
        {
          method: 'POST',
          headers: { 'content-type': 'application/x-www-form-urlencoded' },
          body
        },
        0
      )
      return bodyText === undefined ? response.text() : bodyText
    }
    return {
      rawFetch: (input, init) => {
        const headers = new Headers(
          init?.headers ?? (input instanceof Request ? input.headers : undefined)
        )
        if (!headers.has('user-agent')) headers.set('user-agent', this.userAgent)
        return this.fetchImpl(input, { ...init, headers: Object.fromEntries(headers) })
      },
      redactDiagnosticText: this.redactDiagnosticText,
      ...(signal ? { signal } : {}),
      credentials,
      fetchJson: async (url) => {
        const cacheKey = cacheKeyFor(url, 'application/json', true)
        if (cacheKey) {
          const cached = this.responseCache?.get(cacheKey)
          if (cached !== undefined) return JSON.parse(cached)
        }
        const { response, bodyText } = await doFetch(url, 'application/json')
        if (bodyText === undefined) return response.json()
        const parsed = JSON.parse(bodyText)
        if (cacheKey && responseAllowsCache(response)) this.responseCache?.set(cacheKey, bodyText)
        return parsed
      },
      fetchJsonWithHeaders: async (url, options) => {
        const { response, bodyText } = await doFetch(
          url,
          'application/json',
          undefined,
          this.retries,
          options?.allowHttpStatuses
        )
        return {
          body: bodyText === undefined ? await response.json() : JSON.parse(bodyText),
          headers: response.headers,
          status: response.status
        }
      },
      fetchText: async (url, accept = 'text/plain, application/xml, */*', options) => {
        const cacheKey = options?.retry === false ? undefined : cacheKeyFor(url, accept, true)
        if (cacheKey) {
          const cached = this.responseCache?.get(cacheKey)
          if (cached !== undefined) return cached
        }
        const { response, bodyText } = await doFetch(
          url,
          accept,
          undefined,
          options?.retry === false ? 0 : this.retries
        )
        if (bodyText === undefined) return response.text()
        if (cacheKey && responseAllowsCache(response)) this.responseCache?.set(cacheKey, bodyText)
        return bodyText
      },
      postFormText,
      postUrlEncodedText,
      postForm: async (url, body) => {
        const { response, bodyText } = await doFetch(
          url,
          'application/json',
          { method: 'POST', body },
          0
        )
        return bodyText === undefined ? response.json() : JSON.parse(bodyText)
      },
      postJson: async (url, body, options) => {
        const serializedBody = JSON.stringify(body)
        const { response, bodyText } = await doFetch(
          url,
          'application/json',
          {
            method: 'POST',
            headers: {
              'content-type': 'application/json',
              ...(options?.includeContentLength
                ? { 'content-length': String(Buffer.byteLength(serializedBody, 'utf8')) }
                : {})
            },
            body: serializedBody
          },
          options?.retry === false ? 0 : this.retries
        )
        if (options?.allowNoContent && response.status === 204) return undefined
        return bodyText === undefined ? response.json() : JSON.parse(bodyText)
      }
    }
  }
}
