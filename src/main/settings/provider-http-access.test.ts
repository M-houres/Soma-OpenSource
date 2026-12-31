import { describe, expect, it, vi } from 'vitest'

import { MODEL_HTTP_DESTINATION_NOT_ALLOWED } from '../../shared/application-command-contract'
import { getCustomProviderBaseUrlError } from '../../shared/provider-base-url'
import { fetchProviderRequest } from './provider-fetch'
import { resolveProviderHttpAccess } from './provider-http-access'

describe('remote HTTP model provider access', () => {
  it('accepts an explicit allow only for a clean HTTP authority', () => {
    expect(
      getCustomProviderBaseUrlError('http://gateway.example:8080/v1', {
        allowInsecureHttp: true
      })
    ).toBeUndefined()
    expect(getCustomProviderBaseUrlError('http://gateway.example:8080/v1')).toBeDefined()
    expect(
      getCustomProviderBaseUrlError('http://user:pass@gateway.example:8080/v1', {
        allowInsecureHttp: true
      })
    ).toBeDefined()
    expect(
      getCustomProviderBaseUrlError('http://gateway.example:8080/v1?key=secret', {
        allowInsecureHttp: true
      })
    ).toBeDefined()
    expect(getCustomProviderBaseUrlError('https://gateway.example/v1')).toBeUndefined()
    expect(getCustomProviderBaseUrlError('http://127.0.0.1:8080/v1')).toBeUndefined()
  })

  it('keeps the request boundary closed unless the target grants insecure HTTP', async () => {
    const fetchImpl = vi.fn<typeof fetch>(async () => new Response('{}'))
    await expect(
      fetchProviderRequest(fetchImpl, 'http://gateway.example:8080/v1/chat/completions', {
        method: 'POST',
        headers: { authorization: 'Bearer secret' },
        body: '{}'
      })
    ).rejects.toThrow('Remote model URLs must use HTTPS')
    expect(fetchImpl).not.toHaveBeenCalled()

    await expect(
      fetchProviderRequest(fetchImpl, 'http://gateway.example:8080/v1/chat/completions', {
        method: 'POST',
        headers: { authorization: 'Bearer secret' },
        body: '{}',
        allowInsecureHttp: true
      })
    ).resolves.toBeInstanceOf(Response)
    expect(fetchImpl).toHaveBeenCalledOnce()
    const [, init] = fetchImpl.mock.calls[0]!
    expect(init?.redirect).toBe('manual')
    expect(init).not.toHaveProperty('allowInsecureHttp')
  })

  it('re-checks live shared authorization and emits a stable denial code', async () => {
    let allowed = true
    const target = {
      isInsecureHttpAllowed: async () => allowed
    }
    await expect(resolveProviderHttpAccess(target, 'http://gateway.example:8080/v1')).resolves.toBe(
      true
    )
    allowed = false
    await expect(
      resolveProviderHttpAccess(target, 'http://gateway.example:8080/v1')
    ).rejects.toMatchObject({
      code: MODEL_HTTP_DESTINATION_NOT_ALLOWED
    })
    await expect(resolveProviderHttpAccess(target, 'http://127.0.0.1:8080/v1')).resolves.toBe(false)
  })
})
