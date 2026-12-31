import { createServer, type Server } from 'node:http'
import { gzipSync } from 'node:zlib'

import { fetch as nodeFetch } from 'undici'

import { afterEach, describe, expect, it, vi } from 'vitest'

import { adaptCodeBuddyChatCompletionsRequest } from './codebuddy-chat-request-adapter'
import { OpenAiProviderBridge, type OpenAiProviderBridgeTarget } from './openai-provider-bridge'
import { OPENCODE_TOOL_IMAGE_REQUEST_FIXTURE } from './provider-tool-image-wire.test-fixtures'
import { listenForLocalRpc } from '../local-rpc-transport'

type CapturedRequest = {
  authorization?: string
  body: Record<string, unknown>
  path?: string
}

const listen = async (server: Server): Promise<string> =>
  (
    await listenForLocalRpc(server, {
      name: 'openai-provider-bridge-test',
      transport: 'tcp'
    })
  ).endpoint

const close = async (server: Server): Promise<void> => {
  if (!server.listening) return
  await new Promise<void>((resolve, reject) =>
    server.close((error) => (error ? reject(error) : resolve()))
  )
}

const createUpstream = (): { requests: CapturedRequest[]; server: Server } => {
  const requests: CapturedRequest[] = []
  const server = createServer((request, response) => {
    const chunks: Buffer[] = []
    request.on('data', (chunk: Buffer) => chunks.push(chunk))
    request.on('end', () => {
      const body = JSON.parse(Buffer.concat(chunks).toString('utf8')) as Record<string, unknown>
      requests.push({
        authorization: request.headers.authorization,
        body,
        path: request.url
      })
      response.writeHead(200, { 'content-type': 'application/json' })
      response.end(JSON.stringify({ model: body.model }))
    })
  })
  return { requests, server }
}

describe('OpenAiProviderBridge', () => {
  const servers: Server[] = []
  const bridges: OpenAiProviderBridge[] = []

  afterEach(async () => {
    await Promise.all(bridges.splice(0).map((bridge) => bridge.close()))
    await Promise.all(servers.splice(0).map(close))
  })

  it('reads the current Soma session for every request and scopes each call id', async () => {
    const requests: Array<{
      authorization?: string
      callId?: string
      frameworkId?: string
      projectId?: string
      sessionId?: string
      caseId?: string
    }> = []
    const upstream = createServer((request, response) => {
      request.resume()
      request.on('end', () => {
        requests.push({
          authorization: request.headers.authorization,
          callId: request.headers['x-soma-call-id'] as string | undefined,
          frameworkId: request.headers['x-soma-framework-id'] as string | undefined,
          projectId: request.headers['x-soma-project-id'] as string | undefined,
          sessionId: request.headers['x-soma-session-id'] as string | undefined,
          caseId: request.headers['x-soma-case-id'] as string | undefined
        })
        response.writeHead(200, { 'content-type': 'application/json' })
        response.end('{}')
      })
    })
    servers.push(upstream)
    let session = 'session-a'
    const target: OpenAiProviderBridgeTarget = {
      id: 'soma-managed/model-a',
      wire: 'chat-completions',
      endpoint: `${await listen(upstream)}/v1/chat/completions`,
      model: 'model-a',
      frameworkId: 'opencode',
      resolveCredential: async () => session
    }
    const bridge = new OpenAiProviderBridge([target], target.id)
    bridges.push(bridge)
    const connection = await bridge.start()
    const send = (): Promise<Response> =>
      fetch(`${connection.baseUrl}/v1/chat/completions`, {
        method: 'POST',
        headers: {
          authorization: `Bearer ${connection.token}`,
          'content-type': 'application/json',
          'x-soma-call-id': 'caller-controlled',
          'x-soma-project-id': 'caller-controlled-project'
        },
        body: JSON.stringify({ messages: [] })
      })

    expect((await send()).status).toBe(200)
    session = 'session-b'
    expect((await send()).status).toBe(200)

    expect(requests.map(({ authorization }) => authorization)).toEqual([
      'Bearer session-a',
      'Bearer session-b'
    ])
    expect(requests.map(({ frameworkId }) => frameworkId)).toEqual(['opencode', 'opencode'])
    expect(requests.map(({ callId }) => callId)).toEqual([
      expect.stringMatching(/^[0-9a-f-]{36}$/u),
      expect.stringMatching(/^[0-9a-f-]{36}$/u)
    ])
    expect(new Set(requests.map(({ callId }) => callId)).size).toBe(2)
    expect(requests.map(({ callId }) => callId)).not.toContain('caller-controlled')
    expect(requests.map(({ projectId }) => projectId)).toEqual([undefined, undefined])
    expect(requests.map(({ sessionId }) => sessionId)).toEqual([undefined, undefined])
    expect(requests.map(({ caseId }) => caseId)).toEqual([undefined, undefined])
  })

  it('resolves trusted Soma Agent attribution for managed requests', async () => {
    const requests: Array<Record<string, string | string[] | undefined>> = []
    const upstream = createServer((request, response) => {
      request.resume()
      request.on('end', () => {
        requests.push(request.headers)
        response.writeHead(200, { 'content-type': 'application/json' })
        response.end('{}')
      })
    })
    servers.push(upstream)
    const resolveAttribution = vi.fn(async () => ({
      projectId: 'trusted-project',
      sessionId: 'trusted-session',
      caseId: 'trusted-case'
    }))
    const target: OpenAiProviderBridgeTarget = {
      id: 'soma-managed/model-a',
      wire: 'chat-completions',
      endpoint: `${await listen(upstream)}/v1/chat/completions`,
      model: 'model-a',
      frameworkId: 'soma-agent',
      resolveCredential: async () => 'account-session',
      resolveAttribution
    }
    const bridge = new OpenAiProviderBridge([target], target.id)
    bridges.push(bridge)
    const connection = await bridge.start()
    const response = await fetch(`${connection.baseUrl}/v1/chat/completions`, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${connection.token}`,
        'content-type': 'application/json',
        'x-soma-agent-session-id': 'provider-session',
        'x-soma-project-id': 'forged-project'
      },
      body: JSON.stringify({ messages: [] })
    })

    expect(response.status).toBe(200)
    expect(resolveAttribution).toHaveBeenCalledExactlyOnceWith('provider-session')
    expect(requests[0]).toMatchObject({
      'x-soma-project-id': 'trusted-project',
      'x-soma-session-id': 'trusted-session',
      'x-soma-case-id': 'trusted-case',
      'x-soma-framework-id': 'soma-agent'
    })
    expect(requests[0]?.['x-soma-agent-session-id']).toBeUndefined()
  })

  it('reuses a managed call id only for an SDK retry of the same request', async () => {
    const callIds: string[] = []
    const upstream = createServer((request, response) => {
      request.resume()
      request.on('end', () => {
        callIds.push(request.headers['x-soma-call-id'] as string)
        response.writeHead(200, { 'content-type': 'application/json' })
        response.end('{}')
      })
    })
    servers.push(upstream)
    const target: OpenAiProviderBridgeTarget = {
      id: 'soma-managed/model-a',
      wire: 'chat-completions',
      endpoint: `${await listen(upstream)}/v1/chat/completions`,
      model: 'model-a',
      frameworkId: 'opencode',
      resolveCredential: async () => 'session-a'
    }
    const bridge = new OpenAiProviderBridge([target], target.id)
    bridges.push(bridge)
    const connection = await bridge.start()
    const send = (messages: unknown[], retryCount?: number): Promise<Response> =>
      fetch(`${connection.baseUrl}/v1/chat/completions`, {
        method: 'POST',
        headers: {
          authorization: `Bearer ${connection.token}`,
          'content-type': 'application/json',
          'x-soma-call-id': 'caller-controlled',
          ...(retryCount === undefined ? {} : { 'x-stainless-retry-count': String(retryCount) })
        },
        body: JSON.stringify({ messages })
      })

    expect((await send([{ role: 'user', content: 'hello' }])).status).toBe(200)
    expect((await send([{ role: 'user', content: 'hello' }], 1)).status).toBe(200)
    expect((await send([{ role: 'user', content: 'different' }], 1)).status).toBe(200)

    expect(callIds).toHaveLength(3)
    expect(callIds[0]).toMatch(/^[0-9a-f-]{36}$/u)
    expect(callIds[1]).toBe(callIds[0])
    expect(callIds[2]).not.toBe(callIds[0])
    expect(callIds).not.toContain('caller-controlled')
  })

  it('retries released managed-gateway upstream_errors with fresh call ids', async () => {
    const callIds: string[] = []
    const fetchImpl = vi.fn(async (_url: Parameters<typeof fetch>[0], init?: RequestInit) => {
      const callId = new Headers(init?.headers).get('x-soma-call-id') ?? ''
      callIds.push(callId)
      if (callIds.length <= 2) {
        return Response.json(
          { error: { code: 'upstream_error', message: 'The upstream model request failed.' } },
          { status: 502, headers: { 'retry-after': '0' } }
        )
      }
      return new Response(
        [
          'data: {"choices":[{"index":0,"delta":{"role":"assistant","content":"recovered"},"finish_reason":null}]}',
          '',
          'data: {"choices":[{"index":0,"delta":{},"finish_reason":"stop"}]}',
          '',
          'data: [DONE]',
          '',
          ''
        ].join('\r\n'),
        { headers: { 'content-type': 'text/event-stream; charset=utf-8' } }
      )
    })
    const target: OpenAiProviderBridgeTarget = {
      id: 'soma-managed/model-a',
      wire: 'chat-completions',
      endpoint: 'https://soma.example.test/v1/model-gateway/chat/completions',
      model: 'model-a',
      frameworkId: 'soma-agent',
      resolveCredential: async () => 'session-a'
    }
    const bridge = new OpenAiProviderBridge([target], target.id, fetchImpl)
    bridges.push(bridge)
    const connection = await bridge.start()

    const response = await fetch(`${connection.baseUrl}/v1/chat/completions`, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${connection.token}`,
        'content-type': 'application/json'
      },
      body: JSON.stringify({ messages: [{ role: 'user', content: 'hello' }] })
    })

    expect(response.status).toBe(200)
    expect(response.headers.get('content-type')).toContain('text/event-stream')
    await expect(response.text()).resolves.toContain('"content":"recovered"')
    expect(fetchImpl).toHaveBeenCalledTimes(3)
    expect(callIds[0]).toMatch(/^[0-9a-f-]{36}$/u)
    expect(callIds[1]).toMatch(/^[0-9a-f-]{36}$/u)
    expect(callIds[2]).toMatch(/^[0-9a-f-]{36}$/u)
    expect(callIds[1]).not.toBe(callIds[0])
    expect(callIds[2]).not.toBe(callIds[1])
  })

  it('does not retry a billing-uncertain managed-gateway failure', async () => {
    const fetchImpl = vi.fn(async () =>
      Response.json(
        {
          error: {
            code: 'upstream_unreachable',
            message: 'The upstream model service could not be reached.'
          }
        },
        { status: 502 }
      )
    )
    const target: OpenAiProviderBridgeTarget = {
      id: 'soma-managed/model-a',
      wire: 'chat-completions',
      endpoint: 'https://soma.example.test/v1/model-gateway/chat/completions',
      model: 'model-a',
      frameworkId: 'soma-agent',
      resolveCredential: async () => 'session-a'
    }
    const bridge = new OpenAiProviderBridge([target], target.id, fetchImpl)
    bridges.push(bridge)
    const connection = await bridge.start()

    const response = await fetch(`${connection.baseUrl}/v1/chat/completions`, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${connection.token}`,
        'content-type': 'application/json'
      },
      body: JSON.stringify({ messages: [{ role: 'user', content: 'hello' }] })
    })

    expect(response.status).toBe(502)
    expect(fetchImpl).toHaveBeenCalledOnce()
  })

  it('forces a fresh call id for its own retry even during an SDK retry', async () => {
    const callIds: string[] = []
    const fetchImpl = vi.fn(async (_url: Parameters<typeof fetch>[0], init?: RequestInit) => {
      const callId = new Headers(init?.headers).get('x-soma-call-id') ?? ''
      callIds.push(callId)
      if (callIds.length === 2) {
        return Response.json(
          { error: { code: 'upstream_error', message: 'The upstream model request failed.' } },
          { status: 502, headers: { 'retry-after': '0' } }
        )
      }
      return Response.json({ model: 'model-a' })
    })
    const target: OpenAiProviderBridgeTarget = {
      id: 'soma-managed/model-a',
      wire: 'chat-completions',
      endpoint: 'https://soma.example.test/v1/model-gateway/chat/completions',
      model: 'model-a',
      frameworkId: 'soma-agent',
      resolveCredential: async () => 'session-a'
    }
    const bridge = new OpenAiProviderBridge([target], target.id, fetchImpl)
    bridges.push(bridge)
    const connection = await bridge.start()
    const send = (retryCount?: string): Promise<Response> =>
      fetch(`${connection.baseUrl}/v1/chat/completions`, {
        method: 'POST',
        headers: {
          authorization: `Bearer ${connection.token}`,
          'content-type': 'application/json',
          ...(retryCount ? { 'x-stainless-retry-count': retryCount } : {})
        },
        body: JSON.stringify({ messages: [{ role: 'user', content: 'hello' }] })
      })

    expect((await send()).status).toBe(200)
    expect((await send('1')).status).toBe(200)
    expect(fetchImpl).toHaveBeenCalledTimes(3)
    expect(callIds[1]).toBe(callIds[0])
    expect(callIds[2]).not.toBe(callIds[1])
  })

  it('retries a short managed rate-limit hint', async () => {
    let calls = 0
    const fetchImpl = vi.fn(async () => {
      calls += 1
      if (calls < 3) {
        return Response.json(
          {
            error: {
              code: 'model_upstream_rate_limited',
              message: 'The model provider is at its configured request limit. Retry shortly.'
            }
          },
          { status: 429, headers: { 'retry-after': '0' } }
        )
      }
      return Response.json({ model: 'model-a' })
    })
    const target: OpenAiProviderBridgeTarget = {
      id: 'soma-managed/model-a',
      wire: 'chat-completions',
      endpoint: 'https://soma.example.test/v1/model-gateway/chat/completions',
      model: 'model-a',
      frameworkId: 'soma-agent',
      resolveCredential: async () => 'session-a'
    }
    const bridge = new OpenAiProviderBridge([target], target.id, fetchImpl)
    bridges.push(bridge)
    const connection = await bridge.start()

    const response = await fetch(`${connection.baseUrl}/v1/chat/completions`, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${connection.token}`,
        'content-type': 'application/json'
      },
      body: JSON.stringify({ messages: [{ role: 'user', content: 'hello' }] })
    })

    expect(response.status).toBe(200)
    await response.body?.cancel()
    expect(fetchImpl).toHaveBeenCalledTimes(3)
  })

  it('preserves a long managed Retry-After instead of stalling the user', async () => {
    const fetchImpl = vi.fn(async () =>
      Response.json(
        {
          error: {
            code: 'model_upstream_rate_limited',
            message: 'The model provider is at its configured request limit. Retry shortly.'
          }
        },
        { status: 429, headers: { 'retry-after': '10' } }
      )
    )
    const target: OpenAiProviderBridgeTarget = {
      id: 'soma-managed/model-a',
      wire: 'chat-completions',
      endpoint: 'https://soma.example.test/v1/model-gateway/chat/completions',
      model: 'model-a',
      frameworkId: 'soma-agent',
      resolveCredential: async () => 'session-a'
    }
    const bridge = new OpenAiProviderBridge([target], target.id, fetchImpl)
    bridges.push(bridge)
    const connection = await bridge.start()

    const response = await fetch(`${connection.baseUrl}/v1/chat/completions`, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${connection.token}`,
        'content-type': 'application/json'
      },
      body: JSON.stringify({ messages: [{ role: 'user', content: 'hello' }] })
    })

    expect(response.status).toBe(429)
    expect(response.headers.get('retry-after')).toBe('10')
    expect(fetchImpl).toHaveBeenCalledOnce()
  })

  it('fails closed without calling upstream when the Soma session is unavailable', async () => {
    const upstream = vi.fn<typeof fetch>(async () => Response.json({}))
    const target: OpenAiProviderBridgeTarget = {
      id: 'soma-managed/model-a',
      wire: 'chat-completions',
      endpoint: 'https://soma.example.test/v1/model-gateway/chat/completions',
      model: 'model-a',
      frameworkId: 'opencode',
      resolveCredential: async () => undefined
    }
    const bridge = new OpenAiProviderBridge([target], target.id, upstream)
    bridges.push(bridge)
    const connection = await bridge.start()
    const response = await fetch(`${connection.baseUrl}/v1/chat/completions`, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${connection.token}`,
        'content-type': 'application/json'
      },
      body: JSON.stringify({ messages: [] })
    })

    expect(response.status).toBe(401)
    expect(await response.json()).toEqual({
      error: {
        type: 'authentication_error',
        message: 'Sign in to Soma before using managed models.'
      }
    })
    expect(upstream).not.toHaveBeenCalled()
  })

  it('clears the Soma session after an upstream authentication failure', async () => {
    const onUnauthorized = vi.fn(async () => undefined)
    const target: OpenAiProviderBridgeTarget = {
      id: 'soma-managed/model-a',
      wire: 'chat-completions',
      endpoint: 'https://soma.example.test/v1/model-gateway/chat/completions',
      model: 'model-a',
      resolveCredential: async () => 'expired-session',
      onUnauthorized
    }
    const bridge = new OpenAiProviderBridge([target], target.id, async () =>
      Response.json({ error: { message: 'expired' } }, { status: 401 })
    )
    bridges.push(bridge)
    const connection = await bridge.start()
    const response = await fetch(`${connection.baseUrl}/v1/chat/completions`, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${connection.token}`,
        'content-type': 'application/json'
      },
      body: JSON.stringify({ messages: [] })
    })

    expect(response.status).toBe(400)
    expect(onUnauthorized).toHaveBeenCalledOnce()
  })

  it.each([false, true])(
    'decodes upstream compression when the client accepts zstd (stream=%s)',
    async (stream) => {
      const json = '{"type":"message_stop"}'
      const payload = stream ? `event: message_stop\ndata: ${json}\n\n` : json
      // Real Zstandard frames: reproduces the '(' (0x28) JSON error without a zstd runtime dependency.
      const zstd = Buffer.from(
        stream
          ? 'KLUv/SAzfQEAdAJldmVudDogbWVzc2FnZV9zdG9wCmRhdGE6IHsidHlwZSI6IiJ9CgoBAHtuPgE='
          : 'KLUv/SAXuQAAeyJ0eXBlIjoibWVzc2FnZV9zdG9wIn0=',
        'base64'
      )
      const upstream = createServer((request, response) => {
        request.resume()
        request.on('end', () => {
          const encoding = request.headers['accept-encoding']?.includes('zstd') ? 'zstd' : 'gzip'
          response.writeHead(200, {
            'content-type': stream ? 'text/event-stream' : 'application/json',
            'content-encoding': encoding
          })
          response.end(encoding === 'zstd' ? zstd : gzipSync(payload))
        })
      })
      servers.push(upstream)
      const target: OpenAiProviderBridgeTarget = {
        id: 'compressed-provider',
        wire: 'chat-completions',
        endpoint: `${await listen(upstream)}/v1/chat/completions`,
        model: 'model-a'
      }
      const bridge = new OpenAiProviderBridge(
        [target],
        target.id,
        nodeFetch as unknown as typeof fetch
      )
      const requestPath = '/v1/chat/completions'
      bridges.push(bridge)
      const connection = await bridge.start()
      const response = await fetch(`${connection.baseUrl}${requestPath}`, {
        method: 'POST',
        headers: {
          authorization: `Bearer ${connection.token}`,
          'content-type': 'application/json',
          'accept-encoding': 'gzip, deflate, br, zstd'
        },
        body: JSON.stringify({ model: 'model-a', messages: [], stream })
      })
      expect(response.status).toBe(200)
      expect(response.headers.get('content-encoding')).toBeNull()
      if (stream) expect(await response.text()).toBe(payload)
      else expect(await response.json()).toEqual({ type: 'message_stop' })
    }
  )

  it('retargets endpoint, credential, and model without replacing the loopback connection', async () => {
    const first = createUpstream()
    const second = createUpstream()
    servers.push(first.server, second.server)
    const targets: OpenAiProviderBridgeTarget[] = [
      {
        id: 'provider-a/model-a',
        wire: 'chat-completions',
        endpoint: `${await listen(first.server)}/v1/chat/completions`,
        key: 'key-a',
        model: 'model-a'
      },
      {
        id: 'provider-b/model-b',
        wire: 'chat-completions',
        endpoint: `${await listen(second.server)}/custom/chat/completions`,
        key: 'key-b',
        model: 'model-b'
      }
    ]
    const bridge = new OpenAiProviderBridge(targets, targets[0].id)
    bridges.push(bridge)
    const connection = await bridge.start()

    const send = (model: string): Promise<Response> =>
      fetch(`${connection.baseUrl}/v1/chat/completions?ignored=1`, {
        method: 'POST',
        headers: {
          authorization: `Bearer ${connection.token}`,
          'content-type': 'application/json'
        },
        body: JSON.stringify({ model, messages: [] })
      })

    await expect((await send('untrusted-model')).json()).resolves.toEqual({ model: 'model-a' })
    expect(bridge.setTarget(targets[1].id)).toBe(true)
    await expect((await send('still-untrusted')).json()).resolves.toEqual({ model: 'model-b' })

    expect(first.requests).toEqual([
      {
        authorization: 'Bearer key-a',
        body: { model: 'model-a', messages: [] },
        path: '/v1/chat/completions'
      }
    ])
    expect(second.requests).toEqual([
      {
        authorization: 'Bearer key-b',
        body: { model: 'model-b', messages: [] },
        path: '/custom/chat/completions'
      }
    ])
  })

  it('forwards the Responses wire and fails closed for other paths and unknown targets', async () => {
    const upstream = createUpstream()
    servers.push(upstream.server)
    const target: OpenAiProviderBridgeTarget = {
      id: 'provider/model-a',
      wire: 'responses',
      endpoint: `${await listen(upstream.server)}/v1/responses`,
      key: 'key-a',
      model: 'model-a'
    }
    const bridge = new OpenAiProviderBridge([target], target.id)
    bridges.push(bridge)
    const connection = await bridge.start()

    expect(bridge.setTarget('missing/model')).toBe(false)
    const wrongPath = await fetch(`${connection.baseUrl}/v1/chat/completions`, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${connection.token}`,
        'content-type': 'application/json'
      },
      body: JSON.stringify({ model: 'ignored', input: [] })
    })
    const response = await fetch(`${connection.baseUrl}/v1/responses`, {
      method: 'POST',
      headers: {
        'x-api-key': connection.token,
        'content-type': 'application/json'
      },
      body: JSON.stringify({ model: 'ignored', input: [] })
    })

    expect(wrongPath.status).toBe(404)
    expect(response.status).toBe(200)
    expect(upstream.requests).toEqual([
      {
        authorization: 'Bearer key-a',
        body: { model: 'model-a', input: [] },
        path: '/v1/responses'
      }
    ])
  })

  it.each([
    [400, { error: { code: 'model_not_found', message: 'synthetic-secret' } }, 'model-not-found'],
    [404, { error: { type: 'model_not_found' } }, 'model-not-found'],
    [400, { error: { type: 'invalid_request_error', message: 'model not found' } }, undefined],
    [403, { error: { type: 'permission_error' } }, 'auth'],
    [404, { error: { type: 'not_found_error' } }, undefined],
    [429, { error: { type: 'rate_limit_error' } }, undefined],
    [500, { error: { type: 'server_error' } }, undefined]
  ] as const)(
    'reports only definitive failure for upstream %s %j',
    async (status, body, category) => {
      const onProviderFailure = vi.fn()
      const target: OpenAiProviderBridgeTarget = {
        id: 'provider/model-a',
        wire: 'responses',
        endpoint: 'https://provider.example.test/v1/responses',
        model: 'model-a',
        onProviderFailure
      }
      const bridge = new OpenAiProviderBridge([target], target.id, async () =>
        Response.json(body, { status })
      )
      bridges.push(bridge)
      const connection = await bridge.start()
      const response = await fetch(`${connection.baseUrl}/v1/responses`, {
        method: 'POST',
        headers: {
          authorization: `Bearer ${connection.token}`,
          'content-type': 'application/json'
        },
        body: JSON.stringify({ input: 'hello' })
      })
      expect(response.status).toBe(status >= 429 ? status : 400)
      if (category)
        expect(onProviderFailure).toHaveBeenCalledExactlyOnceWith({
          startedAt: expect.any(Number),
          category,
          status,
          model: 'model-a',
          endpoint: 'responses'
        })
      else expect(onProviderFailure).not.toHaveBeenCalled()
    }
  )

  it('keeps the failed request observer when its target changes during the request', async () => {
    const firstObserver = vi.fn()
    const nextObserver = vi.fn()
    let finish!: (response: Response) => void
    let started!: () => void
    const accepted = new Promise<void>((resolve) => {
      started = resolve
    })
    const targets: OpenAiProviderBridgeTarget[] = ['first', 'next'].map((name, index) => ({
      id: name,
      wire: 'responses',
      endpoint: `https://${name}.example.test/v1/responses`,
      model: `${name}-model`,
      onProviderFailure: index ? nextObserver : firstObserver
    }))
    const bridge = new OpenAiProviderBridge(targets, 'first', async () => {
      started()
      return new Promise((resolve) => {
        finish = resolve
      })
    })
    bridges.push(bridge)
    const connection = await bridge.start()
    const pending = fetch(`${connection.baseUrl}/v1/responses`, {
      method: 'POST',
      headers: { authorization: `Bearer ${connection.token}`, 'content-type': 'application/json' },
      body: JSON.stringify({ input: 'hello' })
    })
    await accepted
    expect(bridge.setTarget('next')).toBe(true)
    finish(Response.json({ error: { type: 'authentication_error' } }, { status: 401 }))
    expect((await pending).status).toBe(400)
    expect(firstObserver).toHaveBeenCalledExactlyOnceWith({
      startedAt: expect.any(Number),
      category: 'auth',
      status: 401,
      model: 'first-model',
      endpoint: 'responses'
    })
    expect(nextObserver).not.toHaveBeenCalled()
  })

  it('preserves the original failure response if health persistence fails', async () => {
    const target: OpenAiProviderBridgeTarget = {
      id: 'provider/model-a',
      wire: 'responses',
      endpoint: 'https://provider.example.test/v1/responses',
      model: 'model-a',
      onProviderFailure: async () => {
        throw new Error('synthetic-secret-in-persistence-error')
      }
    }
    const bridge = new OpenAiProviderBridge([target], target.id, async () =>
      Response.json({ error: { type: 'authentication_error' } }, { status: 401 })
    )
    bridges.push(bridge)
    const connection = await bridge.start()
    const response = await fetch(`${connection.baseUrl}/v1/responses`, {
      method: 'POST',
      headers: { authorization: `Bearer ${connection.token}`, 'content-type': 'application/json' },
      body: JSON.stringify({ input: 'hello' })
    })
    expect(response.status).toBe(400)
    expect(await response.json()).toEqual({ error: { type: 'authentication_error' } })
  })

  it('filters Fetch Metadata headers before invoking the upstream fetch', async () => {
    let upstreamHeaders: Headers | undefined
    const fetchImpl: typeof fetch = async (_input, init) => {
      upstreamHeaders = new Headers(init?.headers)
      return new Response(JSON.stringify({ ok: true }), {
        headers: { 'content-type': 'application/json' }
      })
    }
    const target: OpenAiProviderBridgeTarget = {
      id: 'provider/model-a',
      wire: 'responses',
      endpoint: 'https://provider.example.test/v1/responses',
      key: 'key-a',
      model: 'model-a'
    }
    const bridge = new OpenAiProviderBridge([target], target.id, fetchImpl)
    bridges.push(bridge)
    const connection = await bridge.start()

    const response = await fetch(`${connection.baseUrl}/v1/responses`, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${connection.token}`,
        'content-type': 'application/json',
        'sec-fetch-site': 'same-origin',
        'x-request-id': 'request-1',
        'session-id': 'codex-conversation',
        'x-opencode-session': 'opencode-conversation'
      },
      body: JSON.stringify({ model: 'ignored', input: [] })
    })

    expect(response.status).toBe(200)
    expect(upstreamHeaders?.get('sec-fetch-site')).toBeNull()
    expect(upstreamHeaders?.get('x-request-id')).toBe('request-1')
    expect(upstreamHeaders?.get('session-id')).toBe('codex-conversation')
    expect(upstreamHeaders?.get('x-opencode-session')).toBe('opencode-conversation')
  })

  it('replays an identical deterministic provider error without a second upstream request', async () => {
    const onProviderFailure = vi.fn()
    const fetchImpl = vi.fn(async () =>
      Response.json(
        { error: { type: 'authentication_error', message: 'Incorrect API key provided' } },
        { status: 401 }
      )
    )
    const target: OpenAiProviderBridgeTarget = {
      id: 'provider/model-a',
      wire: 'responses',
      endpoint: 'https://provider.example.test/v1/responses',
      key: 'wrong-key',
      onProviderFailure,
      model: 'model-a'
    }
    const bridge = new OpenAiProviderBridge([target], target.id, fetchImpl)
    bridges.push(bridge)
    const connection = await bridge.start()
    const send = (): Promise<Response> =>
      fetch(`${connection.baseUrl}/v1/responses`, {
        method: 'POST',
        headers: {
          authorization: `Bearer ${connection.token}`,
          'content-type': 'application/json'
        },
        body: JSON.stringify({ model: 'ignored', input: 'hello' })
      })

    const first = await send()
    const second = await send()

    expect(first.status).toBe(400)
    expect(second.status).toBe(400)
    expect(second.headers.get('x-open-science-upstream-status')).toBe('401')
    await expect(second.json()).resolves.toMatchObject({
      error: { type: 'authentication_error', message: 'Incorrect API key provided' }
    })
    expect(fetchImpl).toHaveBeenCalledOnce()
    expect(onProviderFailure).toHaveBeenCalledExactlyOnceWith({
      startedAt: expect.any(Number),
      category: 'auth',
      status: 401,
      model: 'model-a',
      endpoint: 'responses'
    })
  })

  it('labels a bounded fallback error as JSON on the first response and replay', async () => {
    const fetchImpl = vi.fn(
      async () =>
        new Response('oversized', {
          status: 401,
          headers: {
            'content-encoding': 'gzip',
            'content-length': String(256 * 1024 + 1),
            'content-type': 'text/event-stream'
          }
        })
    )
    const target: OpenAiProviderBridgeTarget = {
      id: 'provider/model-a',
      wire: 'responses',
      endpoint: 'https://provider.example.test/v1/responses',
      key: 'wrong-key',
      model: 'model-a'
    }
    const bridge = new OpenAiProviderBridge([target], target.id, fetchImpl)
    bridges.push(bridge)
    const connection = await bridge.start()
    const send = (): Promise<Response> =>
      fetch(`${connection.baseUrl}/v1/responses`, {
        method: 'POST',
        headers: {
          authorization: `Bearer ${connection.token}`,
          'content-type': 'application/json'
        },
        body: JSON.stringify({ model: 'ignored', input: 'hello' })
      })

    for (const response of [await send(), await send()]) {
      expect(response.headers.get('content-type')).toBe('application/json')
      expect(response.headers.get('content-encoding')).toBeNull()
      await expect(response.json()).resolves.toMatchObject({
        error: { message: 'Provider request failed with status 401' }
      })
    }
    expect(fetchImpl).toHaveBeenCalledOnce()
  })

  it('does not replay an error after an upstream-visible request header changes', async () => {
    const fetchImpl = vi.fn(async (_url: Parameters<typeof fetch>[0], init?: RequestInit) => {
      const headers = new Headers(init?.headers)
      return headers.get('x-provider-feature') === 'invalid'
        ? Response.json({ error: { message: 'Invalid feature' } }, { status: 400 })
        : Response.json({ output: [], model: 'model-a' })
    })
    const target: OpenAiProviderBridgeTarget = {
      id: 'provider/model-a',
      wire: 'responses',
      endpoint: 'https://provider.example.test/v1/responses',
      key: 'key-a',
      model: 'model-a'
    }
    const bridge = new OpenAiProviderBridge([target], target.id, fetchImpl)
    bridges.push(bridge)
    const connection = await bridge.start()
    const send = (feature?: string): Promise<Response> =>
      fetch(`${connection.baseUrl}/v1/responses`, {
        method: 'POST',
        headers: {
          authorization: `Bearer ${connection.token}`,
          'content-type': 'application/json',
          ...(feature ? { 'x-provider-feature': feature } : {})
        },
        body: JSON.stringify({ model: 'ignored', input: 'hello' })
      })

    expect((await send('invalid')).status).toBe(400)
    expect((await send()).status).toBe(200)
    expect(fetchImpl).toHaveBeenCalledTimes(2)
  })

  it('keeps retryable 429 responses out of the deterministic replay cache', async () => {
    const fetchImpl = vi.fn(async () =>
      Response.json(
        { error: { message: 'Rate limited' } },
        { status: 429, headers: { 'retry-after': '2' } }
      )
    )
    const target: OpenAiProviderBridgeTarget = {
      id: 'provider/model-a',
      wire: 'responses',
      endpoint: 'https://provider.example.test/v1/responses',
      key: 'key-a',
      model: 'model-a'
    }
    const bridge = new OpenAiProviderBridge([target], target.id, fetchImpl)
    bridges.push(bridge)
    const connection = await bridge.start()
    const send = (): Promise<Response> =>
      fetch(`${connection.baseUrl}/v1/responses`, {
        method: 'POST',
        headers: {
          authorization: `Bearer ${connection.token}`,
          'content-type': 'application/json'
        },
        body: JSON.stringify({ model: 'ignored', input: 'hello' })
      })

    const first = await send()
    expect(first.status).toBe(429)
    expect(first.headers.get('retry-after')).toBe('2')
    expect((await send()).status).toBe(429)
    expect(fetchImpl).toHaveBeenCalledTimes(2)
  })

  it('preserves the captured OpenCode MCP image fixture at the final Chat boundary', async () => {
    const upstream = createUpstream()
    servers.push(upstream.server)
    const target: OpenAiProviderBridgeTarget = {
      id: 'provider/model-a',
      wire: 'chat-completions',
      endpoint: `${await listen(upstream.server)}/v1/chat/completions`,
      key: 'key-a',
      model: 'model-a'
    }
    const bridge = new OpenAiProviderBridge([target], target.id)
    bridges.push(bridge)
    const connection = await bridge.start()
    await fetch(`${connection.baseUrl}/v1/chat/completions`, {
      method: 'POST',
      headers: { authorization: `Bearer ${connection.token}`, 'content-type': 'application/json' },
      body: JSON.stringify({
        ...OPENCODE_TOOL_IMAGE_REQUEST_FIXTURE,
        model: 'untrusted'
      })
    })

    expect(upstream.requests[0].body).toMatchObject({
      model: 'model-a',
      messages: OPENCODE_TOOL_IMAGE_REQUEST_FIXTURE.messages
    })
  })

  it('applies a target-scoped CodeBuddy request adapter before forwarding', async () => {
    const upstream = createUpstream()
    servers.push(upstream.server)
    const target: OpenAiProviderBridgeTarget = {
      id: 'codebuddy/provider/model-a',
      wire: 'chat-completions',
      endpoint: `${await listen(upstream.server)}/v1/chat/completions`,
      key: 'key-a',
      model: 'model-a',
      adaptRequest: adaptCodeBuddyChatCompletionsRequest
    }
    const bridge = new OpenAiProviderBridge([target], target.id)
    bridges.push(bridge)
    const connection = await bridge.start()
    await fetch(`${connection.baseUrl}/v1/chat/completions`, {
      method: 'POST',
      headers: { authorization: `Bearer ${connection.token}`, 'content-type': 'application/json' },
      body: JSON.stringify({
        model: 'untrusted',
        messages: [
          {
            role: 'user',
            content:
              'Earlier image.\n<image_local_path>/data/clipboard-images/clipboard-2026-08-27T12-02-12-366Z-c876a6d7.png</image_local_path>'
          },
          {
            role: 'user',
            content: [
              {
                type: 'text',
                text: '<image_local_path>/data/clipboard-images/clipboard-2026-08-27T12-02-12-366Z-c876a6d7.png</image_local_path>'
              },
              { type: 'image_url', image_url: { url: 'data:image/png;base64,AQID' } }
            ]
          }
        ]
      })
    })

    expect(upstream.requests[0].body).toEqual({
      model: 'model-a',
      messages: [
        { role: 'user', content: 'Earlier image.' },
        {
          role: 'user',
          content: [{ type: 'image_url', image_url: { url: 'data:image/png;base64,AQID' } }]
        }
      ]
    })
  })
})

it('refuses a persisted remote HTTP target before forwarding a prompt or credential', async () => {
  const upstream = vi.fn<typeof fetch>(async () => new Response('{}'))
  const bridge = new OpenAiProviderBridge(
    [
      {
        id: 'legacy',
        wire: 'chat-completions',
        endpoint: 'http://remote-gateway.invalid/v1/chat/completions',
        key: 'PRIVATE_KEY_CANARY',
        model: 'test-model'
      }
    ],
    'legacy',
    upstream
  )
  const connection = await bridge.start()
  try {
    const response = await fetch(`${connection.baseUrl}/v1/chat/completions`, {
      method: 'POST',
      headers: { authorization: `Bearer ${connection.token}`, 'content-type': 'application/json' },
      body: JSON.stringify({ messages: [{ role: 'user', content: 'PRIVATE_RESEARCH_CANARY' }] })
    })
    expect(upstream).not.toHaveBeenCalled()
    expect(response.ok).toBe(false)
    expect(await response.text()).toContain('HTTPS')
  } finally {
    await bridge.close()
  }
})
