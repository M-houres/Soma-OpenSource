import { randomInt, randomUUID } from 'node:crypto'
import { resolve } from 'node:path'
import Fastify, { type FastifyInstance } from 'fastify'
import type pg from 'pg'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { buildApp } from '../../src/app.js'
import { createPool } from '../../src/db/pool.js'
import { runMigrations, runSeedFiles } from '../../src/db/migrate.js'
import { estimateModelInputTokens } from '../../src/lib/model-input-token-estimator.js'
import { UnconfiguredPaymentProvider } from '../../src/providers/payment.js'
import { UnconfiguredSmsSender } from '../../src/providers/sms.js'
import {
  bearer,
  createTestConfig,
  insertTestUser,
  insertUserSession,
  resetDatabase
} from '../support/test-app.js'

const upstream = Fastify({ logger: false })
const backupUpstream = Fastify({ logger: false })
let pool: pg.Pool
let app: FastifyInstance
let upstreamCalls = 0
let backupCalls = 0
let upstreamBurstInFlight = 0
let maxUpstreamBurstInFlight = 0
let lastAuthorization: string | null = null
let lastUpstreamBody: Record<string, unknown> | null = null
type InjectResult = Awaited<ReturnType<FastifyInstance['inject']>>

const uniquePhone = (): string =>
  `+8615${Array.from({ length: 9 }, () => randomInt(0, 10)).join('')}`

async function createFundedUser(balance: bigint): Promise<{ userId: string; token: string }> {
  const userId = await insertTestUser(pool, { phone: uniquePhone(), balance })
  const token = await insertUserSession(pool, userId)
  return { userId, token }
}

async function insertPrice(
  modelKey: string,
  providerCostRates: {
    input: number
    cachedInput: number
    output: number
  } | null = null
): Promise<void> {
  await pool.query(
    `INSERT INTO model_prices (
       model_key, display_name, input_points_per_million,
       cached_input_points_per_million, output_points_per_million,
       provider_input_cost_micros_per_million,
       provider_cached_input_cost_micros_per_million,
       provider_output_cost_micros_per_million,
       effective_at
     ) VALUES ($1, $1, 1000000, 0, 1000000, $2, $3, $4, now() - interval '1 minute')`,
    [
      modelKey,
      providerCostRates?.input ?? null,
      providerCostRates?.cachedInput ?? null,
      providerCostRates?.output ?? null
    ]
  )
}

async function chat(
  token: string,
  modelKey: string,
  callId: string,
  content: string,
  maxTokens = 10,
  stream = false,
  extraBody: Record<string, unknown> = {}
): Promise<InjectResult> {
  return app.inject({
    method: 'POST',
    url: '/v1/model-gateway/chat/completions',
    headers: {
      ...bearer(token),
      'x-soma-call-id': callId,
      'x-soma-project-id': 'project-gateway',
      'x-soma-session-id': 'session-gateway',
      'x-soma-case-id': 'case-gateway',
      'x-soma-framework-id': 'codex'
    },
    payload: {
      model: modelKey,
      messages: [{ role: 'user', content }],
      max_tokens: maxTokens,
      ...extraBody,
      ...(stream ? { stream: true } : {})
    }
  })
}

beforeAll(async () => {
  upstream.post('/chat/completions', async (request, reply) => {
    upstreamCalls += 1
    lastAuthorization =
      typeof request.headers.authorization === 'string' ? request.headers.authorization : null
    lastUpstreamBody = request.body as Record<string, unknown>
    const messages = lastUpstreamBody.messages as Array<{ content?: unknown }> | undefined
    const content = messages?.[0]?.content
    if (
      typeof lastUpstreamBody.model === 'string' &&
      lastUpstreamBody.model.startsWith('gateway-probe-rejected-')
    ) {
      reply.header('x-request-id', 'mock-probe-request-400')
      return reply.code(400).send({
        error: {
          message: 'probe model is not supported',
          type: 'invalid_request_error',
          code: 'model_not_supported'
        }
      })
    }
    const promptTokens = content === 'large-context' ? 3_000 : 12
    if (content === 'invalid-json') {
      reply.hijack()
      reply.raw.writeHead(200, { 'content-type': 'application/json' })
      reply.raw.end('{invalid-json')
      return
    }
    if (content === 'fail' || content === 'fail-all') {
      return reply.code(500).send({ error: { message: 'mock upstream failure' } })
    }
    if (content === 'rate-limit') {
      reply.header('retry-after', '0')
      return reply.code(429).send({ error: { message: 'mock upstream rate limit' } })
    }
    if (content === 'payment-required') {
      return reply.code(402).send({ error: { message: 'Insufficient Balance' } })
    }
    if (content === 'bad-request') {
      reply.header('x-request-id', 'mock-upstream-request-400')
      return reply.code(400).send({
        error: {
          message: 'mock upstream rejected the request',
          type: 'invalid_request_error',
          code: 'invalid_request_error'
        }
      })
    }
    if (content === 'context-overflow') {
      reply.header('x-request-id', 'mock-upstream-request-overflow')
      return reply.code(400).send({
        error: {
          message:
            "This model's maximum context length is 65536 tokens. However, you requested 190000 tokens.",
          type: 'invalid_request_error',
          code: 'context_length_exceeded'
        }
      })
    }
    if (content === 'slow') {
      await new Promise((resolveDelay) => setTimeout(resolveDelay, 120))
    }
    if (content === 'slow-long') {
      await new Promise((resolveDelay) => setTimeout(resolveDelay, 350))
    }
    if (content === 'slow-burst') {
      upstreamBurstInFlight += 1
      maxUpstreamBurstInFlight = Math.max(maxUpstreamBurstInFlight, upstreamBurstInFlight)
      try {
        await new Promise((resolveDelay) => setTimeout(resolveDelay, 300))
      } finally {
        upstreamBurstInFlight -= 1
      }
    }
    if (content === 'hang') {
      await new Promise((resolveDelay) => setTimeout(resolveDelay, 700))
    }
    if (content === 'oversized') {
      return reply.send({
        id: `mock-${randomUUID()}`,
        object: 'chat.completion',
        choices: [{ index: 0, message: { role: 'assistant', content: 'x'.repeat(8_192) } }],
        usage: { prompt_tokens: 12, completion_tokens: 5, total_tokens: 17 }
      })
    }
    if (lastUpstreamBody.stream === true) {
      reply.hijack()
      reply.raw.writeHead(200, { 'content-type': 'text/event-stream' })
      const writeChunk = (content: string): void => {
        if (reply.raw.destroyed || reply.raw.writableEnded) return
        reply.raw.write(
          `data: ${JSON.stringify({
            id: 'mock-stream',
            object: 'chat.completion.chunk',
            choices: [{ index: 0, delta: { role: 'assistant', content } }]
          })}\n\n`
        )
      }
      const writeUsage = (): void => {
        if (reply.raw.destroyed || reply.raw.writableEnded) return
        reply.raw.write(
          `data: ${JSON.stringify({
            id: 'mock-stream',
            object: 'chat.completion.chunk',
            choices: [],
            usage: {
              prompt_tokens: promptTokens,
              completion_tokens: 5,
              total_tokens: promptTokens + 5
            }
          })}\n\n`
        )
        reply.raw.end('data: [DONE]\n\n')
      }
      if (content === 'stream-paced') {
        for (const value of ['first', 'second', 'third']) {
          writeChunk(value)
          await new Promise((resolveDelay) => setTimeout(resolveDelay, 120))
        }
        writeUsage()
        return
      }
      if (content === 'stream-oversized') {
        for (let index = 0; index < 6; index += 1) {
          writeChunk('x'.repeat(1024))
        }
        writeUsage()
        return
      }
      if (content === 'stream-stall') {
        writeChunk('before-stall')
        await new Promise((resolveDelay) => setTimeout(resolveDelay, 600))
        writeUsage()
        return
      }
      reply.raw.write(
        `data: ${JSON.stringify({
          id: 'mock-stream',
          object: 'chat.completion.chunk',
          choices: [{ index: 0, delta: { role: 'assistant', content: 'streamed answer' } }]
        })}\n\n`
      )
      if (content !== 'stream-missing-usage') {
        reply.raw.write(
          `data: ${JSON.stringify({
            id: 'mock-stream',
            object: 'chat.completion.chunk',
            choices: [],
            usage: {
              prompt_tokens: promptTokens,
              completion_tokens: 5,
              total_tokens: promptTokens + 5
            }
          })}\n\n`
        )
      }
      reply.raw.end('data: [DONE]\n\n')
      return
    }
    if (content === 'cached') {
      return reply.send({
        id: `mock-${randomUUID()}`,
        object: 'chat.completion',
        choices: [
          {
            index: 0,
            message: { role: 'assistant', content: 'cached answer' },
            finish_reason: 'stop'
          }
        ],
        usage: {
          prompt_tokens: 12,
          completion_tokens: 5,
          total_tokens: 17,
          prompt_cache_hit_tokens: 8,
          prompt_cache_miss_tokens: 4
        }
      })
    }
    return reply.send({
      id: `mock-${randomUUID()}`,
      object: 'chat.completion',
      choices: [
        { index: 0, message: { role: 'assistant', content: 'mock answer' }, finish_reason: 'stop' }
      ],
      usage: {
        prompt_tokens: promptTokens,
        completion_tokens: 5,
        total_tokens: promptTokens + 5
      }
    })
  })
  backupUpstream.post('/chat/completions', async (request, reply) => {
    backupCalls += 1
    const body = request.body as Record<string, unknown>
    const messages = body.messages as Array<{ content?: unknown }> | undefined
    const content = messages?.[0]?.content
    if (content === 'fail-all') {
      return reply.code(500).send({ error: { message: 'backup upstream failure' } })
    }
    if (body.stream === true) {
      reply.hijack()
      reply.raw.writeHead(200, { 'content-type': 'text/event-stream' })
      reply.raw.write(
        `data: ${JSON.stringify({
          id: 'backup-stream',
          object: 'chat.completion.chunk',
          choices: [{ index: 0, delta: { role: 'assistant', content: 'backup streamed answer' } }]
        })}\n\n`
      )
      reply.raw.write(
        `data: ${JSON.stringify({
          id: 'backup-stream',
          object: 'chat.completion.chunk',
          choices: [],
          usage: { prompt_tokens: 12, completion_tokens: 5, total_tokens: 17 }
        })}\n\n`
      )
      reply.raw.end('data: [DONE]\n\n')
      return
    }
    return reply.send({
      id: `backup-${randomUUID()}`,
      object: 'chat.completion',
      choices: [
        {
          index: 0,
          message: { role: 'assistant', content: `backup answer for ${String(content)}` },
          finish_reason: 'stop'
        }
      ],
      usage: { prompt_tokens: 12, completion_tokens: 5, total_tokens: 17 }
    })
  })
  await upstream.listen({ host: '127.0.0.1', port: 0 })
  await backupUpstream.listen({ host: '127.0.0.1', port: 0 })
  const address = upstream.server.address()
  if (!address || typeof address === 'string')
    throw new Error('Mock upstream did not bind a TCP port.')
  const backupAddress = backupUpstream.server.address()
  if (!backupAddress || typeof backupAddress === 'string') {
    throw new Error('Backup upstream did not bind a TCP port.')
  }

  const config = createTestConfig({
    modelGatewayRateLimitMax: 3,
    modelGateway: {
      upstreamBaseUrl: `http://127.0.0.1:${address.port}`,
      upstreamApiKey: 'upstream-test-secret',
      upstreamName: 'mock-openai',
      upstreams: [
        {
          name: 'mock-openai',
          baseUrl: `http://127.0.0.1:${address.port}`,
          apiKey: 'upstream-test-secret',
          models: {},
          responseTimeoutMs: 500,
          maxConcurrentRequests: 16,
          requestsPerMinute: 0,
          tokensPerMinute: 0,
          queueTimeoutMs: 15_000,
          providerCostRates: null
        },
        {
          name: 'mock-backup',
          baseUrl: `http://127.0.0.1:${backupAddress.port}`,
          apiKey: 'backup-test-secret',
          models: {},
          responseTimeoutMs: 4000,
          maxConcurrentRequests: 16,
          requestsPerMinute: 0,
          tokensPerMinute: 0,
          queueTimeoutMs: 15_000,
          providerCostRates: null
        }
      ],
      idleTimeoutMs: 250,
      maxDurationMs: 4000,
      defaultMaxOutputTokens: 10,
      maxOutputTokens: 100,
      maxConcurrentRequests: 16,
      maxConcurrentRequestsPerUser: 1,
      maxQueuedRequests: 16,
      maxQueuedRequestsPerUser: 1,
      queueTimeoutMs: 5000,
      upstreamResponseTimeoutMs: 4000,
      circuitFailureThreshold: 100,
      circuitCooldownMs: 30_000,
      maxResponseBytes: 4096,
      streamDrainTimeoutMs: 1000,
      ipRateLimitMax: 10_000
    }
  })
  pool = createPool(config)
  await resetDatabase(pool)
  await runMigrations(pool, resolve(process.cwd(), 'migrations'))
  await runSeedFiles(pool, resolve(process.cwd(), 'seeds'))
  app = await buildApp({
    config,
    pool,
    smsSender: new UnconfiguredSmsSender(),
    paymentProvider: new UnconfiguredPaymentProvider(),
    closePoolOnShutdown: false
  })
})

beforeEach(() => {
  upstreamCalls = 0
  backupCalls = 0
  upstreamBurstInFlight = 0
  maxUpstreamBurstInFlight = 0
  lastAuthorization = null
  lastUpstreamBody = null
})

afterAll(async () => {
  await app.close()
  await pool.end()
  await upstream.close()
  await backupUpstream.close()
})

describe('Soma model gateway', () => {
  it('reserves before calling upstream, settles actual usage, and keeps the upstream key server-side', async () => {
    const { userId, token } = await createFundedUser(1_000n)
    const modelKey = `gateway-live-${randomUUID()}`
    await insertPrice(modelKey)
    const callId = randomUUID()

    const response = await chat(token, modelKey, callId, 'hello')
    expect(response.statusCode, response.body).toBe(200)
    expect(response.json()).toMatchObject({ id: callId })
    expect(response.headers['x-soma-charged-points']).toBe('17')
    expect(response.headers['x-soma-balance-after']).toBe('983')
    expect(upstreamCalls).toBe(1)
    expect(lastAuthorization).toBe('Bearer upstream-test-secret')
    expect(lastUpstreamBody).toMatchObject({ stream: false, max_tokens: 10 })

    const stored = await pool.query<{
      status: string
      charged_points: string
      project_id: string
      call_id: string
      provider_request_id: string
    }>(
      `SELECT r.status, u.charged_points, u.project_id, u.call_id, u.provider_request_id
       FROM usage_reservations r JOIN usage_records u ON u.reservation_id = r.id
       WHERE r.id = $1`,
      [response.headers['x-soma-reservation-id']]
    )
    expect(stored.rows[0]).toMatchObject({
      status: 'settled',
      charged_points: '17',
      project_id: 'project-gateway',
      call_id: callId,
      provider_request_id: expect.stringMatching(/^mock-/u)
    })
    const balance = await pool.query<{ balance: string }>(
      'SELECT balance FROM credit_accounts WHERE user_id = $1',
      [userId]
    )
    expect(balance.rows[0]?.balance).toBe('983')
  })

  it('rejects a call when the wallet is empty', async () => {
    const { userId, token } = await createFundedUser(0n)
    const modelKey = `gateway-underfunded-${randomUUID()}`
    await insertPrice(modelKey)

    const response = await chat(token, modelKey, randomUUID(), 'hello')
    expect(response.statusCode, response.body).toBe(402)
    expect(response.json().error.code).toBe('insufficient_balance')
    expect(upstreamCalls).toBe(0)
    const balance = await pool.query<{ balance: string }>(
      'SELECT balance FROM credit_accounts WHERE user_id = $1',
      [userId]
    )
    expect(balance.rows[0]?.balance).toBe('0')
  })

  it('answers an oversized body with a structured 413 instead of a 500', async () => {
    const { token } = await createFundedUser(1_000n)
    const response = await app.inject({
      method: 'POST',
      url: '/v1/model-gateway/chat/completions',
      headers: {
        ...bearer(token),
        'x-soma-call-id': randomUUID(),
        'content-type': 'application/json'
      },
      payload: JSON.stringify({
        model: 'deepseek-flash',
        messages: [{ role: 'user', content: 'x'.repeat(5 * 1024 * 1024) }]
      })
    })

    expect(response.statusCode, response.body).toBe(413)
    expect(response.headers['x-should-retry']).toBe('false')
    expect(response.json()).toMatchObject({
      error: {
        code: 'payload_too_large',
        details: null,
        requestId: expect.any(String)
      }
    })
    expect(upstreamCalls).toBe(0)
  })

  it('blocks a model call while refund debt is outstanding and resumes after the hold is cleared', async () => {
    const { userId, token } = await createFundedUser(1_000n)
    const modelKey = `gateway-billing-hold-${randomUUID()}`
    await insertPrice(modelKey)
    await pool.query(
      `UPDATE credit_accounts
       SET outstanding_points = 300,
           model_access_blocked_at = now(),
           model_access_block_reason = 'refund_outstanding_points'
       WHERE user_id = $1`,
      [userId]
    )

    const blocked = await chat(token, modelKey, randomUUID(), 'hello')
    expect(blocked.statusCode, blocked.body).toBe(403)
    expect(blocked.json().error.code).toBe('account_billing_hold')
    expect(upstreamCalls).toBe(0)
    const blockedReservations = await pool.query<{ count: string }>(
      'SELECT count(*)::text AS count FROM usage_reservations WHERE user_id = $1',
      [userId]
    )
    expect(blockedReservations.rows[0]?.count).toBe('0')

    await pool.query(
      `UPDATE credit_accounts
       SET outstanding_points = 0,
           model_access_blocked_at = NULL,
           model_access_block_reason = NULL
       WHERE user_id = $1`,
      [userId]
    )
    const recovered = await chat(token, modelKey, randomUUID(), 'hello')
    expect(recovered.statusCode, recovered.body).toBe(200)
    expect(recovered.headers['x-soma-charged-points']).toBe('17')
    expect(upstreamCalls).toBe(1)
  })

  it('preauthorizes the complete upstream request, including system and tool schemas', async () => {
    const { token } = await createFundedUser(50_000n)
    const modelKey = `gateway-full-body-${randomUUID()}`
    await insertPrice(modelKey)

    const response = await chat(token, modelKey, randomUUID(), 'large-context', 10, false, {
      system: 'system guidance '.repeat(1_000),
      tools: [
        {
          type: 'function',
          function: {
            name: 'search_literature',
            description: 'Search scholarly literature with a bounded result set.',
            parameters: {
              type: 'object',
              properties: {
                query: { type: 'string', description: 'PubMed query'.repeat(100) }
              },
              required: ['query']
            }
          }
        }
      ]
    })

    expect(response.statusCode, response.body).toBe(200)
    const stored = await pool.query<{
      status: string
      release_reason: string | null
      max_input_tokens: string
      input_tokens: string
    }>(
      `SELECT r.status, r.release_reason, r.max_input_tokens, u.input_tokens
       FROM usage_reservations r JOIN usage_records u ON u.reservation_id = r.id
       WHERE r.id = $1`,
      [response.headers['x-soma-reservation-id']]
    )
    expect(stored.rows[0]).toMatchObject({
      status: 'settled',
      release_reason: null,
      input_tokens: '3000'
    })
    expect(Number(stored.rows[0]?.max_input_tokens)).toBeGreaterThanOrEqual(3_000)
    expect(Number(stored.rows[0]?.max_input_tokens)).toBeGreaterThanOrEqual(
      Number(estimateModelInputTokens(lastUpstreamBody as Record<string, unknown>))
    )
  })

  it('preauthorizes a large tool catalog from its token count rather than its UTF-8 byte count', async () => {
    const { token } = await createFundedUser(30_000n)
    const modelKey = `gateway-token-estimate-${randomUUID()}`
    await insertPrice(modelKey)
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
            }
          },
          required: ['query']
        }
      }
    }))

    const response = await chat(token, modelKey, randomUUID(), 'hello', 10, false, {
      system: 'You are a careful scientific research assistant. '.repeat(140),
      tools,
      prompt_cache_key: `capture-${randomUUID()}`
    })

    expect(response.statusCode, response.body).toBe(200)
    const stored = await pool.query<{ max_input_tokens: string; reserved_points: string }>(
      `SELECT max_input_tokens, reserved_points
       FROM usage_reservations WHERE id = $1`,
      [response.headers['x-soma-reservation-id']]
    )
    expect(Number(stored.rows[0]?.max_input_tokens)).toBeLessThan(30_000)
    expect(Number(stored.rows[0]?.max_input_tokens)).toBe(
      Number(estimateModelInputTokens(lastUpstreamBody as Record<string, unknown>))
    )
    expect(Number(stored.rows[0]?.reserved_points)).toBe(0)
  })

  it('releases the hold and charges nothing when upstream fails', async () => {
    const { userId, token } = await createFundedUser(1_000n)
    const modelKey = `gateway-failure-${randomUUID()}`
    await insertPrice(modelKey)

    const response = await chat(token, modelKey, randomUUID(), 'fail-all')
    expect(response.statusCode).toBe(502)
    expect(response.json().error.code).toBe('upstream_error')
    expect(upstreamCalls).toBe(1)
    expect(backupCalls).toBe(1)
    const usage = await pool.query('SELECT id FROM usage_records WHERE user_id = $1', [userId])
    expect(usage.rows).toHaveLength(0)
    const reservations = await pool.query<{ status: string }>(
      'SELECT status FROM usage_reservations WHERE user_id = $1',
      [userId]
    )
    expect(reservations.rows).toEqual([{ status: 'released' }])
    const balance = await pool.query<{ balance: string }>(
      'SELECT balance FROM credit_accounts WHERE user_id = $1',
      [userId]
    )
    expect(balance.rows[0]?.balance).toBe('1000')
  })

  it('keeps the hold pending when a non-streaming upstream response cannot be parsed', async () => {
    const { userId, token } = await createFundedUser(1_000n)
    const modelKey = `gateway-invalid-json-${randomUUID()}`
    await insertPrice(modelKey)

    const response = await chat(token, modelKey, randomUUID(), 'invalid-json')
    expect(response.statusCode, response.body).toBe(502)
    expect(response.json().error.code).toBe('upstream_invalid_json')
    expect(upstreamCalls).toBe(1)
    expect(backupCalls).toBe(0)
    const reservations = await pool.query<{
      status: string
      settlement_error: string
      actual_input_tokens: string | null
    }>(
      `SELECT status, settlement_error, actual_input_tokens
       FROM usage_reservations WHERE user_id = $1`,
      [userId]
    )
    expect(reservations.rows[0]).toEqual({
      status: 'pending_settlement',
      settlement_error: 'upstream_invalid_json',
      actual_input_tokens: null
    })
    const usage = await pool.query('SELECT id FROM usage_records WHERE user_id = $1', [userId])
    expect(usage.rows).toHaveLength(0)
    const balance = await pool.query<{ balance: string }>(
      'SELECT balance FROM credit_accounts WHERE user_id = $1',
      [userId]
    )
    expect(balance.rows[0]?.balance).toBe('1000')
  })

  it('does not replay an ambiguous upstream timeout on the backup route', async () => {
    const { userId, token } = await createFundedUser(1_000n)
    const modelKey = `gateway-timeout-${randomUUID()}`
    await insertPrice(modelKey)

    const response = await chat(token, modelKey, randomUUID(), 'hang')
    expect(response.statusCode, response.body).toBe(504)
    expect(response.json().error.code).toBe('upstream_response_timeout')
    expect(upstreamCalls).toBe(1)
    expect(backupCalls).toBe(0)

    const reservations = await pool.query<{ status: string; settlement_error: string }>(
      'SELECT status, settlement_error FROM usage_reservations WHERE user_id = $1',
      [userId]
    )
    expect(reservations.rows).toEqual([
      { status: 'pending_settlement', settlement_error: 'upstream_response_timeout' }
    ])
  })

  it('does not replay an ambiguous stream-header timeout on the backup route', async () => {
    const { userId, token } = await createFundedUser(1_000n)
    const modelKey = `gateway-stream-timeout-${randomUUID()}`
    await insertPrice(modelKey)

    const response = await chat(token, modelKey, randomUUID(), 'hang', 10, true)
    expect(response.statusCode, response.body).toBe(504)
    expect(response.json().error.code).toBe('upstream_response_timeout')
    expect(upstreamCalls).toBe(1)
    expect(backupCalls).toBe(0)

    const reservations = await pool.query<{ status: string; settlement_error: string }>(
      'SELECT status, settlement_error FROM usage_reservations WHERE user_id = $1',
      [userId]
    )
    expect(reservations.rows).toEqual([
      { status: 'pending_settlement', settlement_error: 'upstream_response_timeout' }
    ])
  })

  it('rejects an oversized upstream response without replaying it', async () => {
    const { userId, token } = await createFundedUser(1_000n)
    const modelKey = `gateway-oversized-${randomUUID()}`
    await insertPrice(modelKey)

    const response = await chat(token, modelKey, randomUUID(), 'oversized')
    expect(response.statusCode, response.body).toBe(502)
    expect(response.json().error.code).toBe('upstream_response_too_large')
    expect(upstreamCalls).toBe(1)
    expect(backupCalls).toBe(0)

    const reservations = await pool.query<{ status: string; settlement_error: string }>(
      'SELECT status, settlement_error FROM usage_reservations WHERE user_id = $1',
      [userId]
    )
    expect(reservations.rows).toEqual([
      { status: 'pending_settlement', settlement_error: 'upstream_response_too_large' }
    ])
  })

  it('stops an oversized SSE response and keeps the hold for reconciliation', async () => {
    const { userId, token } = await createFundedUser(1_000n)
    const modelKey = `gateway-stream-oversized-${randomUUID()}`
    await insertPrice(modelKey)

    const response = await chat(token, modelKey, randomUUID(), 'stream-oversized', 10, true)
    expect(response.statusCode, response.body).toBe(200)
    expect(response.body).toContain('upstream_response_too_large')
    expect(upstreamCalls).toBe(1)
    expect(backupCalls).toBe(0)

    const reservations = await pool.query<{ status: string; settlement_error: string }>(
      'SELECT status, settlement_error FROM usage_reservations WHERE user_id = $1',
      [userId]
    )
    expect(reservations.rows).toEqual([
      { status: 'pending_settlement', settlement_error: 'upstream_response_too_large' }
    ])
  })

  it('isolates a user that exhausts its own model-call queue', async () => {
    const { token } = await createFundedUser(1_000n)
    const modelKey = `gateway-user-limit-${randomUUID()}`
    await insertPrice(modelKey)

    const first = chat(token, modelKey, randomUUID(), 'slow-long')
    await new Promise((resolveDelay) => setTimeout(resolveDelay, 80))
    const second = chat(token, modelKey, randomUUID(), 'slow-long')
    await new Promise((resolveDelay) => setTimeout(resolveDelay, 80))
    const rejected = await chat(token, modelKey, randomUUID(), 'hello')

    expect(rejected.statusCode, rejected.body).toBe(429)
    expect(rejected.json().error).toMatchObject({
      code: 'model_gateway_user_limit',
      details: { reason: 'user_queue_full' }
    })
    const [firstResponse, secondResponse] = await Promise.all([first, second])
    expect(firstResponse.statusCode, firstResponse.body).toBe(200)
    expect(secondResponse.statusCode, secondResponse.body).toBe(200)
    expect(upstreamCalls).toBe(2)
  })

  it('allows only one in-flight upstream call for the same call identifier', async () => {
    const { userId, token } = await createFundedUser(1_000n)
    const modelKey = `gateway-duplicate-${randomUUID()}`
    await insertPrice(modelKey)
    const callId = randomUUID()

    const [first, second] = await Promise.all([
      chat(token, modelKey, callId, 'slow'),
      chat(token, modelKey, callId, 'slow')
    ])
    expect([first.statusCode, second.statusCode].sort()).toEqual([200, 409])
    expect(upstreamCalls).toBe(1)
    const usage = await pool.query('SELECT id FROM usage_records WHERE user_id = $1', [userId])
    expect(usage.rows).toHaveLength(1)
  })

  it('prices cache hits at the configured rate and records automatic supplier cost', async () => {
    const { userId, token } = await createFundedUser(1_000n)
    const modelKey = `gateway-cached-${randomUUID()}`
    await insertPrice(modelKey, { input: 1_000_000, cachedInput: 100_000, output: 2_000_000 })

    const callId = randomUUID()
    const response = await chat(token, modelKey, callId, 'cached')
    expect(response.statusCode, response.body).toBe(200)
    expect(response.headers['x-soma-charged-points']).toBe('9')
    expect(response.headers['x-soma-balance-after']).toBe('991')

    const usage = await pool.query<{
      input_tokens: string
      cached_input_tokens: string
      output_tokens: string
    }>(
      `SELECT input_tokens, cached_input_tokens, output_tokens
       FROM usage_records WHERE reservation_id = $1`,
      [response.headers['x-soma-reservation-id']]
    )
    expect(usage.rows[0]).toEqual({
      input_tokens: '4',
      cached_input_tokens: '8',
      output_tokens: '5'
    })

    const cost = await pool.query<{
      provider: string
      provider_event_id: string
      event_type: string
      cost_micros: string
      usage_id: string
      reservation_id: string
    }>(
      `SELECT provider, provider_event_id, event_type, cost_micros, usage_id, reservation_id
       FROM cost_events WHERE reservation_id = $1`,
      [response.headers['x-soma-reservation-id']]
    )
    expect(cost.rows[0]).toMatchObject({
      provider: 'mock-openai',
      provider_event_id: expect.stringMatching(/^mock-/u),
      event_type: 'provider_usage',
      cost_micros: '15',
      usage_id: response.headers['x-soma-usage-id'],
      reservation_id: response.headers['x-soma-reservation-id']
    })
    expect(upstreamCalls).toBe(1)
    expect(userId).toBeTruthy()
  })

  it('streams SSE while reserving first and settles the final real usage', async () => {
    const { userId, token } = await createFundedUser(1_000n)
    const modelKey = `gateway-stream-${randomUUID()}`
    await insertPrice(modelKey)

    const callId = randomUUID()
    const response = await chat(token, modelKey, callId, 'stream', 10, true)
    expect(response.statusCode, response.body).toBe(200)
    expect(response.headers['content-type']).toContain('text/event-stream')
    expect(response.headers['x-soma-reservation-id']).toEqual(expect.any(String))
    expect(response.body).toContain('streamed answer')
    expect(response.body).toContain('data: [DONE]')
    expect(response.body).toContain(': soma-usage ')
    const streamedEvents = response.body
      .split(/\r?\n/u)
      .filter((line) => line.startsWith('data: ') && line !== 'data: [DONE]')
      .map((line) => JSON.parse(line.slice(6)) as Record<string, unknown>)
    expect(streamedEvents.length).toBeGreaterThan(0)
    expect(streamedEvents.every((event) => event.id === callId)).toBe(true)
    expect(lastUpstreamBody).toMatchObject({
      stream: true,
      stream_options: { include_usage: true },
      max_tokens: 10
    })

    const stored = await pool.query<{
      status: string
      input_tokens: string
      cached_input_tokens: string
      output_tokens: string
      charged_points: string
      provider_request_id: string
    }>(
      `SELECT r.status, u.input_tokens, u.cached_input_tokens, u.output_tokens, u.charged_points,
              u.provider_request_id
       FROM usage_reservations r JOIN usage_records u ON u.reservation_id = r.id
       WHERE r.id = $1`,
      [response.headers['x-soma-reservation-id']]
    )
    expect(stored.rows[0]).toEqual({
      status: 'settled',
      input_tokens: '12',
      cached_input_tokens: '0',
      output_tokens: '5',
      charged_points: '17',
      provider_request_id: 'mock-stream'
    })
    const balance = await pool.query<{ balance: string }>(
      'SELECT balance FROM credit_accounts WHERE user_id = $1',
      [userId]
    )
    expect(balance.rows[0]?.balance).toBe('983')
  })

  it('keeps the hold pending for reconciliation when a stream omits usage', async () => {
    const { userId, token } = await createFundedUser(1_000n)
    const modelKey = `gateway-stream-usage-missing-${randomUUID()}`
    await insertPrice(modelKey)

    const response = await chat(token, modelKey, randomUUID(), 'stream-missing-usage', 10, true)
    expect(response.statusCode, response.body).toBe(200)
    expect(response.body).toContain('event: soma.error')
    expect(response.body).toContain('upstream_usage_missing')

    const reservations = await pool.query<{ status: string; settlement_error: string }>(
      `SELECT status, settlement_error FROM usage_reservations
       WHERE id = $1`,
      [response.headers['x-soma-reservation-id']]
    )
    expect(reservations.rows[0]).toEqual({
      status: 'pending_settlement',
      settlement_error: 'upstream_usage_missing'
    })
    const usage = await pool.query('SELECT id FROM usage_records WHERE user_id = $1', [userId])
    expect(usage.rows).toHaveLength(0)
    const balance = await pool.query<{ balance: string }>(
      'SELECT balance FROM credit_accounts WHERE user_id = $1',
      [userId]
    )
    expect(balance.rows[0]?.balance).toBe('1000')
  })

  it('keeps a stream alive while data keeps arriving after the idle window', async () => {
    const { userId, token } = await createFundedUser(1_000n)
    const modelKey = `gateway-stream-paced-${randomUUID()}`
    await insertPrice(modelKey)

    const response = await chat(token, modelKey, randomUUID(), 'stream-paced', 10, true)
    expect(response.statusCode, response.body).toBe(200)
    expect(response.body).toContain('first')
    expect(response.body).toContain('second')
    expect(response.body).toContain('third')
    expect(response.body).toContain(': soma-usage ')
    expect(response.body).not.toContain('event: soma.error')

    const stored = await pool.query<{ status: string; charged_points: string }>(
      `SELECT r.status, u.charged_points
       FROM usage_reservations r JOIN usage_records u ON u.reservation_id = r.id
       WHERE r.id = $1`,
      [response.headers['x-soma-reservation-id']]
    )
    expect(stored.rows[0]).toEqual({ status: 'settled', charged_points: '17' })
    const balance = await pool.query<{ balance: string }>(
      'SELECT balance FROM credit_accounts WHERE user_id = $1',
      [userId]
    )
    expect(balance.rows[0]?.balance).toBe('983')
  })

  it('keeps a partially delivered idle stream pending instead of releasing it', async () => {
    const { userId, token } = await createFundedUser(1_000n)
    const modelKey = `gateway-stream-idle-${randomUUID()}`
    await insertPrice(modelKey)

    const response = await chat(token, modelKey, randomUUID(), 'stream-stall', 10, true)
    expect(response.statusCode, response.body).toBe(200)
    expect(response.body).toContain('before-stall')
    expect(response.body).toContain('event: soma.error')
    expect(response.body).toContain('upstream_idle_timeout')

    const reservations = await pool.query<{ status: string; settlement_error: string }>(
      `SELECT status, settlement_error FROM usage_reservations
       WHERE id = $1`,
      [response.headers['x-soma-reservation-id']]
    )
    expect(reservations.rows[0]).toEqual({
      status: 'pending_settlement',
      settlement_error: 'upstream_idle_timeout'
    })
    const usage = await pool.query('SELECT id FROM usage_records WHERE user_id = $1', [userId])
    expect(usage.rows).toHaveLength(0)
    const balance = await pool.query<{ balance: string }>(
      'SELECT balance FROM credit_accounts WHERE user_id = $1',
      [userId]
    )
    expect(balance.rows[0]?.balance).toBe('1000')
  })

  it('probes an active model without creating a reservation or charging points', async () => {
    const { userId, token } = await createFundedUser(1_000n)
    const modelKey = `gateway-probe-${randomUUID()}`
    await insertPrice(modelKey)

    const response = await app.inject({
      method: 'POST',
      url: '/v1/model-gateway/probe',
      headers: bearer(token),
      payload: { model: modelKey }
    })

    expect(response.statusCode, response.body).toBe(200)
    expect(response.json()).toEqual({ ok: true, status: 200, model: modelKey })
    expect(lastUpstreamBody).toMatchObject({
      model: modelKey,
      messages: [{ role: 'user', content: 'ping' }],
      max_tokens: 1,
      stream: false
    })
    const reservations = await pool.query<{ count: string }>(
      'SELECT count(*)::text AS count FROM usage_reservations WHERE user_id = $1',
      [userId]
    )
    const usage = await pool.query<{ count: string }>(
      'SELECT count(*)::text AS count FROM usage_records WHERE user_id = $1',
      [userId]
    )
    const balance = await pool.query<{ balance: string }>(
      'SELECT balance FROM credit_accounts WHERE user_id = $1',
      [userId]
    )
    expect(reservations.rows[0]?.count).toBe('0')
    expect(usage.rows[0]?.count).toBe('0')
    expect(balance.rows[0]?.balance).toBe('1000')
  })

  it('preserves an upstream 4xx rejection from a model probe', async () => {
    const { token } = await createFundedUser(1_000n)
    const modelKey = `gateway-probe-rejected-${randomUUID()}`
    await insertPrice(modelKey)

    const response = await app.inject({
      method: 'POST',
      url: '/v1/model-gateway/probe',
      headers: bearer(token),
      payload: { model: modelKey }
    })

    expect(response.statusCode, response.body).toBe(400)
    expect(response.json().error).toMatchObject({
      code: 'upstream_invalid_request',
      message: expect.stringContaining('probe model is not supported'),
      details: {
        upstreamStatus: 400,
        upstreamRequestId: 'mock-probe-request-400',
        upstreamErrorCode: 'model_not_supported'
      }
    })
  })

  it('fails over to the secondary upstream after a retryable primary failure', async () => {
    const { userId, token } = await createFundedUser(1_000n)
    const modelKey = `gateway-failover-${randomUUID()}`
    await insertPrice(modelKey, { input: 900, cachedInput: 300, output: 1800 })
    const callId = randomUUID()

    const response = await chat(token, modelKey, callId, 'fail')
    expect(response.statusCode, response.body).toBe(200)
    expect(response.json()).toMatchObject({ id: callId })
    expect(response.body).toContain('backup answer')
    expect(upstreamCalls).toBe(1)
    expect(backupCalls).toBe(1)

    const stored = await pool.query<{ status: string; charged_points: string; provider: string }>(
      `SELECT r.status, u.charged_points, p.provider
       FROM usage_reservations r
       JOIN usage_records u ON u.reservation_id = r.id
       LEFT JOIN cost_events p ON p.usage_id = u.id
       WHERE r.id = $1`,
      [response.headers['x-soma-reservation-id']]
    )
    expect(stored.rows[0]).toMatchObject({
      status: 'settled',
      charged_points: '17',
      provider: 'mock-backup'
    })
    const balance = await pool.query<{ balance: string }>(
      'SELECT balance FROM credit_accounts WHERE user_id = $1',
      [userId]
    )
    expect(balance.rows[0]?.balance).toBe('983')
  })

  it('fails over when the primary upstream account cannot pay (402)', async () => {
    const funded = await createFundedUser(1_000n)
    const modelKey = `gateway-payment-required-${randomUUID()}`
    await insertPrice(modelKey)

    backupCalls = 0
    const unpaid = await chat(funded.token, modelKey, randomUUID(), 'payment-required')
    expect(unpaid.statusCode, unpaid.body).toBe(200)
    expect(unpaid.body).toContain('backup answer')
    expect(backupCalls).toBe(1)
  })

  it('fails over on a 429 and does not fail over on a non-retryable 400', async () => {
    const funded = await createFundedUser(1_000n)
    const modelKey = `gateway-status-class-${randomUUID()}`
    await insertPrice(modelKey)

    const limited = await chat(funded.token, modelKey, randomUUID(), 'rate-limit')
    expect(limited.statusCode, limited.body).toBe(200)
    expect(limited.body).toContain('backup answer')
    expect(backupCalls).toBe(1)

    backupCalls = 0
    const rejected = await chat(funded.token, modelKey, randomUUID(), 'bad-request')
    expect(rejected.statusCode, rejected.body).toBe(400)
    expect(rejected.json().error).toMatchObject({
      code: 'upstream_invalid_request',
      message: expect.stringContaining('mock upstream rejected the request'),
      details: {
        upstreamStatus: 400,
        upstreamRequestId: 'mock-upstream-request-400',
        upstreamErrorCode: 'invalid_request_error'
      }
    })
    expect(backupCalls).toBe(0)
  })

  it('preserves an upstream context-overflow rejection so the client can compact and retry', async () => {
    const funded = await createFundedUser(1_000n)
    const modelKey = `gateway-context-overflow-${randomUUID()}`
    await insertPrice(modelKey)

    backupCalls = 0
    const rejected = await chat(funded.token, modelKey, randomUUID(), 'context-overflow')
    expect(rejected.statusCode, rejected.body).toBe(400)
    expect(rejected.json().error).toMatchObject({
      code: 'upstream_invalid_request',
      details: {
        upstreamStatus: 400,
        upstreamErrorCode: 'context_length_exceeded'
      }
    })
    expect(rejected.json().error.message).toContain('maximum context length')
    expect(backupCalls).toBe(0)
  })

  it('preserves a non-retryable rejection before an SSE stream starts', async () => {
    const funded = await createFundedUser(1_000n)
    const modelKey = `gateway-stream-rejected-${randomUUID()}`
    await insertPrice(modelKey)

    backupCalls = 0
    const rejected = await chat(funded.token, modelKey, randomUUID(), 'bad-request', 10, true)
    expect(rejected.statusCode, rejected.body).toBe(400)
    expect(rejected.headers['content-type']).toContain('application/json')
    expect(rejected.json().error).toMatchObject({
      code: 'upstream_invalid_request',
      details: { upstreamStatus: 400 }
    })
    expect(backupCalls).toBe(0)
  })

  it('fails over before an SSE stream starts', async () => {
    const { userId, token } = await createFundedUser(1_000n)
    const modelKey = `gateway-stream-failover-${randomUUID()}`
    await insertPrice(modelKey)

    const response = await chat(token, modelKey, randomUUID(), 'fail', 10, true)
    expect(response.statusCode, response.body).toBe(200)
    expect(response.body).toContain('backup streamed answer')
    expect(response.body).toContain(': soma-usage ')
    expect(upstreamCalls).toBe(1)
    expect(backupCalls).toBe(1)
    const balance = await pool.query<{ balance: string }>(
      'SELECT balance FROM credit_accounts WHERE user_id = $1',
      [userId]
    )
    expect(balance.rows[0]?.balance).toBe('983')
  })

  it('reports model-gateway capacity and upstream circuit state without secrets', async () => {
    const { token } = await createFundedUser(1_000n)
    const response = await app.inject({
      method: 'GET',
      url: '/v1/model-gateway/status',
      headers: bearer(token)
    })

    expect(response.statusCode, response.body).toBe(200)
    expect(response.json()).toMatchObject({
      configured: true,
      processLocal: true,
      admission: {
        maxConcurrent: 16,
        maxQueued: 16,
        maxActivePerUser: 1,
        maxQueuedPerUser: 1
      },
      upstreams: [
        { id: 'primary', routeOrder: 1, state: 'closed', maxConcurrentRequests: 16 },
        { id: 'secondary', routeOrder: 2, state: 'closed', maxConcurrentRequests: 16 }
      ]
    })
    expect(response.body).not.toContain('upstream-test-secret')
    expect(response.body).not.toContain('backup-test-secret')
    expect(response.body).not.toContain('127.0.0.1')
  })

  it('rate-limits each account instead of a shared client IP', async () => {
    const firstUser = await createFundedUser(1_000n)
    const secondUser = await createFundedUser(1_000n)
    const modelKey = `gateway-user-rate-limit-${randomUUID()}`
    await insertPrice(modelKey)

    for (let index = 0; index < 3; index += 1) {
      const allowed = await chat(firstUser.token, modelKey, randomUUID(), 'hello')
      expect(allowed.statusCode, allowed.body).toBe(200)
    }
    const limited = await chat(firstUser.token, modelKey, randomUUID(), 'hello')
    expect(limited.statusCode, limited.body).toBe(429)
    expect(limited.json().error).toMatchObject({
      code: 'rate_limit_exceeded',
      details: { reason: 'model_gateway_chat_rate_limit', limit: 3 }
    })

    const otherUser = await chat(secondUser.token, modelKey, randomUUID(), 'hello')
    expect(otherUser.statusCode, otherUser.body).toBe(200)
  })

  it('serves a concurrent burst across accounts without serializing upstream calls', async () => {
    const modelKey = `gateway-burst-${randomUUID()}`
    await insertPrice(modelKey)
    const users = await Promise.all(Array.from({ length: 16 }, () => createFundedUser(1_000n)))

    const responses = await Promise.all(
      users.map((user) => chat(user.token, modelKey, randomUUID(), 'slow-burst'))
    )
    expect(responses.every((response) => response.statusCode === 200)).toBe(true)
    expect(upstreamCalls).toBe(16)
    expect(maxUpstreamBurstInFlight).toBeGreaterThanOrEqual(12)

    const status = await app.inject({
      method: 'GET',
      url: '/v1/model-gateway/status',
      headers: bearer(users[0]!.token)
    })
    expect(status.json().admission).toMatchObject({ active: 0, queued: 0, maxConcurrent: 16 })
  })
})
