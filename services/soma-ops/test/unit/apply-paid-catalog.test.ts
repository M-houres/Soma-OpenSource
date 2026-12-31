import { describe, expect, it, vi } from 'vitest'
import { applyPaidCatalog } from '../../scripts/apply-paid-catalog.js'

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' }
  })
}

describe('apply paid catalog', () => {
  it('previews creates without writing by default', async () => {
    const fetchImpl = vi.fn(async () => jsonResponse({ items: [] }))
    const result = await applyPaidCatalog({
      baseUrl: 'https://soma.example',
      token: 'token',
      apply: false,
      fetchImpl
    })

    expect(fetchImpl).toHaveBeenCalledTimes(1)
    expect(result.items.every((item) => item.action === 'would-create')).toBe(true)
    expect(result.items).toHaveLength(4)
  })

  it('creates missing packages and patches stale ones when applied', async () => {
    const existing = {
      id: '11111111-1111-4111-8111-111111111111',
      code: 'SOMA_CREDITS_29000',
      name: 'old',
      description: 'old',
      priceCents: 1,
      points: 1,
      isActive: false,
      sortOrder: 0,
      metadata: {}
    }
    const writes: Array<{ url: string; method: string; body: unknown }> = []
    const fetchImpl = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      const url = String(input)
      if (!init?.method) return jsonResponse({ items: [existing] })
      const body = JSON.parse(String(init.body)) as Record<string, unknown>
      writes.push({ url, method: init.method, body })
      return jsonResponse({
        package: { id: url.endsWith(existing.id) ? existing.id : 'new-id', code: body.code }
      })
    })

    const result = await applyPaidCatalog({
      baseUrl: 'https://soma.example',
      token: 'token',
      apply: true,
      fetchImpl
    })

    expect(writes.filter((write) => write.method === 'PATCH')).toHaveLength(1)
    expect(writes.filter((write) => write.method === 'POST')).toHaveLength(3)
    expect(result.items.find((item) => item.code === existing.code)?.action).toBe('updated')
  })
})
