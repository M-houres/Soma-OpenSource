import { Tiktoken } from 'js-tiktoken/lite'
import o200kBase from 'js-tiktoken/ranks/o200k_base'
import { describe, expect, it } from 'vitest'

import { estimateModelInputTokens } from '../../src/lib/model-input-token-estimator.js'

const tokenizer = new Tiktoken(o200kBase)

function encodedTokens(value: unknown): number {
  return tokenizer.encode(JSON.stringify(value), 'all').length
}

describe('model input token estimate', () => {
  it('covers a realistic Claude tool-heavy request without treating every byte as a token', () => {
    const tools = Array.from({ length: 23 }, (_, index) => ({
      type: 'function',
      function: {
        name: `research_tool_${index}`,
        description:
          'Search scholarly literature and return bounded evidence with citations. '.repeat(8),
        parameters: {
          type: 'object',
          properties: {
            query: {
              type: 'string',
              description: 'A focused research query. '.repeat(20)
            },
            limit: { type: 'integer', minimum: 1, maximum: 50 }
          },
          required: ['query']
        }
      }
    }))
    const body = {
      model: 'deepseek-flash',
      stream: true,
      max_tokens: 32_000,
      system: 'You are a careful scientific research assistant. '.repeat(140),
      tools,
      messages: [
        {
          role: 'user',
          content: 'Analyze this paper and produce a rigorous evidence table. '.repeat(180)
        }
      ]
    }
    const bytes = Buffer.byteLength(JSON.stringify(body), 'utf8')
    const previousByteReservation = bytes + Math.max(256, Math.ceil(bytes / 10))
    const estimate = estimateModelInputTokens(body)

    expect(estimate).toBeGreaterThan(BigInt(encodedTokens(body)))
    expect(estimate).toBeLessThan(BigInt(previousByteReservation))
    expect(Number(estimate)).toBeLessThan(previousByteReservation / 3)
  })

  it('keeps a short Chinese prompt small enough for a new account', () => {
    const body = {
      messages: [{ role: 'user', content: '请帮我分析这篇论文的创新点和局限性。' }]
    }

    const estimate = estimateModelInputTokens(body)

    expect(estimate).toBeGreaterThan(256n)
    expect(estimate).toBeLessThan(2_000n)
  })

  it('uses a bounded vision budget for inline base64 images', () => {
    const image = `data:image/png;base64,${'A'.repeat(1_000_000)}`
    const body = {
      messages: [
        {
          role: 'user',
          content: [
            { type: 'text', text: 'Compare the two panels.' },
            { type: 'image_url', image_url: { url: image } }
          ]
        }
      ]
    }

    const estimate = estimateModelInputTokens(body)

    expect(estimate).toBeGreaterThan(4_096n)
    expect(estimate).toBeLessThan(10_000n)
  })

  it('uses the same bounded vision budget for remote image URLs', () => {
    const body = {
      messages: [
        {
          role: 'user',
          content: [
            { type: 'text', text: 'Compare the two panels.' },
            {
              type: 'image_url',
              image_url: { url: 'https://example.com/figure.png' }
            }
          ]
        }
      ]
    }

    const estimate = estimateModelInputTokens(body)

    expect(estimate).toBeGreaterThan(4_096n)
    expect(estimate).toBeLessThan(6_000n)
  })

  it('does not charge the requested output budget as prompt input', () => {
    const base = {
      model: 'deepseek-flash',
      messages: [{ role: 'user', content: 'Summarize the result.' }]
    }
    const smallOutput = estimateModelInputTokens({ ...base, max_tokens: 1 })
    const largeOutput = estimateModelInputTokens({ ...base, max_tokens: 32_000 })

    expect(largeOutput).toBe(smallOutput)
  })

  it('handles literal special-token text without failing the estimate', () => {
    const body = {
      messages: [{ role: 'user', content: 'Treat <|endoftext|> as literal text.' }]
    }

    expect(estimateModelInputTokens(body)).toBeGreaterThan(256n)
  })
})
