import { describe, expect, it, vi } from 'vitest'

import { SomaOpsClient } from './ops-client'

const response = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' }
  })

describe('SomaOpsClient.listManagedModels', () => {
  it('returns only the public model contract', async () => {
    const fetchImpl = vi.fn(async () =>
      response({
        items: [
          {
            modelKey: 'deepseek-chat',
            displayName: 'DeepSeek Chat',
            inputPointsPerMillion: 3,
            cachedInputPointsPerMillion: 1,
            outputPointsPerMillion: 6,
            effectiveAt: '2026-10-23T00:00:00.000Z',
            contextWindow: 128000,
            maxOutputTokens: 8192,
            supportsImageInput: false
          }
        ]
      })
    )
    const client = new SomaOpsClient('https://soma.example', fetchImpl as typeof fetch)

    await expect(client.listManagedModels()).resolves.toEqual([
      {
        modelKey: 'deepseek-chat',
        displayName: 'DeepSeek Chat',
        inputPointsPerMillion: 3,
        cachedInputPointsPerMillion: 1,
        outputPointsPerMillion: 6,
        effectiveAt: '2026-10-23T00:00:00.000Z',
        contextWindow: 128000,
        maxOutputTokens: 8192,
        supportsImageInput: false
      }
    ])
    expect(fetchImpl).toHaveBeenCalledWith(
      'https://soma.example/v1/catalog/models',
      expect.any(Object)
    )
  })

  it('fails closed when the service leaks supplier cost fields', async () => {
    const fetchImpl = vi.fn(async () =>
      response({
        items: [
          {
            modelKey: 'deepseek-chat',
            displayName: 'DeepSeek Chat',
            inputPointsPerMillion: 3,
            cachedInputPointsPerMillion: 1,
            outputPointsPerMillion: 6,
            effectiveAt: '2026-10-23T00:00:00.000Z',
            providerCostRates: { input: 1 }
          }
        ]
      })
    )
    const client = new SomaOpsClient('https://soma.example', fetchImpl as typeof fetch)

    await expect(client.listManagedModels()).rejects.toThrow(/unrecognized key/iu)
  })
})

describe('SomaOpsClient.deleteAccount', () => {
  it('unwraps the server deletion receipt and preserves the idempotent request contract', async () => {
    const deletion = {
      requestId: '44444444-4444-4444-8444-444444444444',
      status: 'pending',
      requestedAt: '2026-10-23T00:00:00.000Z',
      finalizeAt: '2026-10-30T00:00:00.000Z',
      cancelledAt: null,
      finalizedAt: null,
      forfeitedPoints: 123400,
      deletionId: null,
      retention: { version: '2026-10-22.1' }
    }
    const fetchImpl = vi.fn(async () => response({ deletion, replayed: false }))
    const client = new SomaOpsClient('https://soma.example', fetchImpl as typeof fetch)

    await expect(
      client.deleteAccount('session-token', '123456', '11111111-1111-4111-8111-111111111111')
    ).resolves.toEqual(deletion)

    expect(fetchImpl).toHaveBeenCalledWith(
      'https://soma.example/v1/me/delete',
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({
          authorization: 'Bearer session-token',
          'idempotency-key': '11111111-1111-4111-8111-111111111111'
        }),
        body: JSON.stringify({ confirmation: 'DELETE_MY_SOMA_ACCOUNT', code: '123456' })
      })
    )
  })
})

describe('SomaOpsClient WeChat website login', () => {
  it('starts a challenge with the accepted policy versions', async () => {
    const challenge = {
      challengeId: '4d5b3e85-1ad6-4d56-9611-df2f7bac5d32',
      authUrl: 'https://open.weixin.qq.com/connect/qrconnect?scope=snsapi_login',
      expiresAt: '2026-12-06T12:00:00.000Z'
    }
    const fetchImpl = vi.fn(async () => response(challenge))
    const client = new SomaOpsClient('https://soma.example', fetchImpl as typeof fetch)

    await expect(
      client.startWechatLogin({
        termsVersion: '2026-11-17',
        privacyVersion: '2026-11-17'
      })
    ).resolves.toEqual(challenge)

    expect(fetchImpl).toHaveBeenCalledWith(
      'https://soma.example/v1/auth/wechat/challenge',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({
          termsVersion: '2026-11-17',
          privacyVersion: '2026-11-17'
        })
      })
    )
  })

  it('polls with the device identity while keeping the login challenge out of the body', async () => {
    const fetchImpl = vi.fn(async (_input: string | URL | Request, _init?: RequestInit) =>
      response({ status: 'pending', expiresAt: '2026-12-06T12:00:00.000Z' })
    )
    const client = new SomaOpsClient('https://soma.example', fetchImpl as typeof fetch)

    await client.pollWechatLogin('4d5b3e85-1ad6-4d56-9611-df2f7bac5d32', 'device-key-1234')

    expect(fetchImpl).toHaveBeenCalledWith(
      'https://soma.example/v1/auth/wechat/challenge/4d5b3e85-1ad6-4d56-9611-df2f7bac5d32/poll',
      expect.objectContaining({
        method: 'POST',
        body: expect.any(String)
      })
    )
    const request = fetchImpl.mock.calls[0]![1] as RequestInit
    expect(JSON.parse(String(request.body))).toEqual({
      device: {
        deviceKey: 'device-key-1234',
        platform: expect.stringMatching(/^(windows|macos|linux|unknown)$/u)
      }
    })
  })
})

describe('SomaOpsClient transient read recovery', () => {
  it('retries a dropped entitlement connection without duplicating a mutation', async () => {
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockRejectedValueOnce(new TypeError('fetch failed'))
      .mockResolvedValueOnce(response({ items: [] }))
    const client = new SomaOpsClient('https://soma.example', fetchImpl)

    await expect(client.listEntitlements('session-token')).resolves.toEqual([])
    expect(fetchImpl).toHaveBeenCalledTimes(2)
  })

  it('does not retry a POST that may already have been committed', async () => {
    const fetchImpl = vi.fn<typeof fetch>().mockRejectedValue(new TypeError('fetch failed'))
    const client = new SomaOpsClient('https://soma.example', fetchImpl)

    await expect(client.claimFreeCase('session-token', 'case-product-id')).rejects.toThrow(
      /无法连接/u
    )
    expect(fetchImpl).toHaveBeenCalledTimes(1)
  })

  it('retries a read that hits a transient CDN origin error', async () => {
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(response({ error: 'origin' }, 525))
      .mockResolvedValueOnce(response({ error: 'origin' }, 522))
      .mockResolvedValueOnce(response({ items: [] }))
    const client = new SomaOpsClient('https://soma.example', fetchImpl)

    await expect(client.listEntitlements('session-token')).resolves.toEqual([])
    expect(fetchImpl).toHaveBeenCalledTimes(3)
  })
})
