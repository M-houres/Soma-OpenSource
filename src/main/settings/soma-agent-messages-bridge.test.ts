import { createServer, type Server } from 'node:http'
import { once } from 'node:events'
import type { AddressInfo } from 'node:net'

import { afterEach, describe, expect, it, vi } from 'vitest'

import { SomaAgentMessagesBridge } from './soma-agent-messages-bridge'

const cleanup: Array<() => Promise<void>> = []

afterEach(async () => {
  for (const close of cleanup.splice(0).reverse()) await close()
})

const startUpstream = async (
  handler: (
    request: import('node:http').IncomingMessage,
    body: Record<string, unknown>,
    response: import('node:http').ServerResponse
  ) => void
): Promise<{ endpoint: string; server: Server }> => {
  const server = createServer(async (request, response) => {
    const chunks: Buffer[] = []
    for await (const chunk of request) chunks.push(Buffer.from(chunk))
    const body = JSON.parse(Buffer.concat(chunks).toString('utf8')) as Record<string, unknown>
    handler(request, body, response)
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  cleanup.push(
    () =>
      new Promise<void>((resolve) => {
        server.closeAllConnections()
        server.close(() => resolve())
      })
  )
  return {
    server,
    endpoint: `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1/messages`
  }
}

describe('SomaAgentMessagesBridge', () => {
  it('keeps the provider key in the host and forwards only the selected model', async () => {
    const received: Array<{ body: Record<string, unknown>; key?: string }> = []
    const upstream = await startUpstream((request, body, response) => {
      received.push({ body, key: request.headers.authorization })
      response.writeHead(200, { 'content-type': 'application/json' })
      response.end(JSON.stringify({ id: 'message-1', type: 'message', content: [] }))
    })
    const bridge = new SomaAgentMessagesBridge({
      id: 'official:anthropic:model',
      endpoint: upstream.endpoint,
      key: 'provider-secret',
      model: 'selected-model'
    })
    cleanup.push(() => bridge.close())
    const connection = await bridge.start()

    const response = await fetch(`${connection.baseUrl}/v1/messages`, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${connection.token}`,
        'content-type': 'application/json'
      },
      body: JSON.stringify({ model: 'caller-model', messages: [] })
    })

    expect(response.status).toBe(200)
    expect(received).toEqual([
      {
        key: 'Bearer provider-secret',
        body: { model: 'selected-model', messages: [] }
      }
    ])
  })

  it('uses x-api-key for Anthropic-compatible vendors', async () => {
    let apiKey: string | string[] | undefined
    const upstream = await startUpstream((request, _body, response) => {
      apiKey = request.headers['x-api-key']
      response.writeHead(200, { 'content-type': 'application/json' })
      response.end('{}')
    })
    const bridge = new SomaAgentMessagesBridge({
      id: 'anthropic:model',
      endpoint: upstream.endpoint,
      key: 'provider-secret',
      model: 'selected-model',
      useApiKeyHeader: true
    })
    cleanup.push(() => bridge.close())
    const connection = await bridge.start()

    await fetch(`${connection.baseUrl}/v1/messages`, {
      method: 'POST',
      headers: {
        'x-api-key': connection.token,
        'content-type': 'application/json'
      },
      body: JSON.stringify({ model: 'ignored', messages: [] })
    })

    expect(apiKey).toBe('provider-secret')
  })

  it('counts messages locally without forwarding a provider request', async () => {
    const bridge = new SomaAgentMessagesBridge({
      id: 'anthropic:model',
      endpoint: 'https://provider.example.test/v1/messages',
      model: 'selected-model'
    })
    cleanup.push(() => bridge.close())
    const connection = await bridge.start()

    const response = await fetch(`${connection.baseUrl}/v1/messages/count_tokens`, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${connection.token}`,
        'content-type': 'application/json'
      },
      body: JSON.stringify({ model: 'selected-model', messages: [] })
    })

    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ input_tokens: expect.any(Number) })
  })

  it('replays deterministic authentication failures and reports health once', async () => {
    let requests = 0
    const onProviderFailure = vi.fn()
    const upstream = await startUpstream((_request, _body, response) => {
      requests += 1
      response.writeHead(401, { 'content-type': 'application/json' })
      response.end(
        JSON.stringify({ error: { type: 'authentication_error', message: 'Incorrect API key' } })
      )
    })
    const bridge = new SomaAgentMessagesBridge({
      id: 'anthropic:model',
      endpoint: upstream.endpoint,
      key: 'wrong-secret',
      model: 'selected-model',
      onProviderFailure
    })
    cleanup.push(() => bridge.close())
    const connection = await bridge.start()
    const send = (): Promise<Response> =>
      fetch(`${connection.baseUrl}/v1/messages`, {
        method: 'POST',
        headers: {
          authorization: `Bearer ${connection.token}`,
          'content-type': 'application/json'
        },
        body: JSON.stringify({ messages: [{ role: 'user', content: 'hello' }] })
      })

    const first = await send()
    const second = await send()

    expect(first.status).toBe(400)
    expect(second.status).toBe(400)
    expect(second.headers.get('x-open-science-upstream-status')).toBe('401')
    expect(requests).toBe(1)
    expect(onProviderFailure).toHaveBeenCalledExactlyOnceWith({
      category: 'auth',
      endpoint: 'anthropic',
      model: 'selected-model',
      startedAt: expect.any(Number),
      status: 401
    })
  })
})
