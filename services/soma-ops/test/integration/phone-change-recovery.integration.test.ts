import { resolve } from 'node:path'
import type { FastifyInstance } from 'fastify'
import type pg from 'pg'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { buildApp } from '../../src/app.js'
import { runMigrations, runSeedFiles } from '../../src/db/migrate.js'
import { createPool } from '../../src/db/pool.js'
import {
  bearer,
  CapturingSmsSender,
  createTestConfig,
  FakePaymentProvider,
  insertTestUser,
  insertUserSession,
  resetDatabase
} from '../support/test-app.js'
import { finalizeDueSomaAccountDeletions } from '../../src/services/account-lifecycle.js'

const config = createTestConfig()

let pool: pg.Pool
let app: FastifyInstance
let sms: CapturingSmsSender

beforeAll(async () => {
  pool = createPool(config)
  await resetDatabase(pool)
  await runMigrations(pool, resolve(process.cwd(), 'migrations'))
  await runSeedFiles(pool, resolve(process.cwd(), 'seeds'))

  sms = new CapturingSmsSender()
  app = await buildApp({
    config,
    pool,
    smsSender: sms,
    paymentProvider: new FakePaymentProvider(),
    closePoolOnShutdown: false
  })
})

afterAll(async () => {
  if (app) await app.close()
  if (pool) await pool.end()
})

async function sessionWorks(token: string): Promise<boolean> {
  const response = await app.inject({
    method: 'GET',
    url: '/v1/auth/session',
    headers: bearer(token)
  })
  return response.statusCode === 200
}

describe('phone change and lost-phone recovery', () => {
  it('changes the bound phone only after both numbers confirm their codes', async () => {
    const userId = await insertTestUser(pool, { phone: '+8613800000701' })
    const sessionToken = await insertUserSession(pool, userId, 'desktop-phone-change')

    const oldCodeResponse = await app.inject({
      method: 'POST',
      url: '/v1/me/phone/code',
      headers: bearer(sessionToken),
      payload: { phone: '+8613800000701', purpose: 'old_phone' }
    })
    expect(oldCodeResponse.statusCode).toBe(202)

    const newCodeResponse = await app.inject({
      method: 'POST',
      url: '/v1/me/phone/code',
      headers: bearer(sessionToken),
      payload: { phone: '+8613800000702', purpose: 'new_phone' }
    })
    expect(newCodeResponse.statusCode).toBe(202)

    const change = await app.inject({
      method: 'POST',
      url: '/v1/me/phone/change',
      headers: bearer(sessionToken),
      payload: {
        currentPhoneCode: sms.latestCode('+8613800000701'),
        newPhone: '+8613800000702',
        newPhoneCode: sms.latestCode('+8613800000702')
      }
    })
    expect(change.statusCode).toBe(200)
    const body = change.json() as { phone: string; token: string }
    expect(body.phone).toBe('+8613800000702')
    expect(await sessionWorks(body.token)).toBe(true)
    expect(await sessionWorks(sessionToken)).toBe(false)

    const user = await pool.query<{ phone: string }>('SELECT phone FROM users WHERE id = $1', [
      userId
    ])
    expect(user.rows[0]?.phone).toBe('+8613800000702')

    const audit = await pool.query<{ metadata: { phone?: string } }>(
      `SELECT metadata FROM audit_logs
       WHERE actor_id = $1 AND action = 'account.phone_change'
       ORDER BY created_at DESC LIMIT 1`,
      [userId]
    )
    expect(audit.rows[0]?.metadata.phone).toBe('+861***0702')
  })

  it('refuses a login purpose code for the phone change flow', async () => {
    const userId = await insertTestUser(pool, { phone: '+8613800000711' })
    const sessionToken = await insertUserSession(pool, userId)

    const loginCode = await app.inject({
      method: 'POST',
      url: '/v1/auth/phone/code',
      payload: { phone: '+8613800000711' }
    })
    expect(loginCode.statusCode).toBe(202)
    const newCode = await app.inject({
      method: 'POST',
      url: '/v1/me/phone/code',
      headers: bearer(sessionToken),
      payload: { phone: '+8613800000712', purpose: 'new_phone' }
    })
    expect(newCode.statusCode).toBe(202)

    const change = await app.inject({
      method: 'POST',
      url: '/v1/me/phone/change',
      headers: bearer(sessionToken),
      payload: {
        currentPhoneCode: sms.latestCode('+8613800000711'),
        newPhone: '+8613800000712',
        newPhoneCode: sms.latestCode('+8613800000712')
      }
    })
    expect(change.statusCode).toBe(400)
    expect((change.json() as { error: { code: string } }).error.code).toBe('invalid_code')
  })

  it('refuses a number that already belongs to another account', async () => {
    const userId = await insertTestUser(pool, { phone: '+8613800000721' })
    await insertTestUser(pool, { phone: '+8613800000722' })
    const sessionToken = await insertUserSession(pool, userId)

    await app.inject({
      method: 'POST',
      url: '/v1/me/phone/code',
      headers: bearer(sessionToken),
      payload: { phone: '+8613800000721', purpose: 'old_phone' }
    })
    await app.inject({
      method: 'POST',
      url: '/v1/me/phone/code',
      headers: bearer(sessionToken),
      payload: { phone: '+8613800000722', purpose: 'new_phone' }
    })

    const change = await app.inject({
      method: 'POST',
      url: '/v1/me/phone/change',
      headers: bearer(sessionToken),
      payload: {
        currentPhoneCode: sms.latestCode('+8613800000721'),
        newPhone: '+8613800000722',
        newPhoneCode: sms.latestCode('+8613800000722')
      }
    })
    expect(change.statusCode).toBe(409)
    expect((change.json() as { error: { code: string } }).error.code).toBe('phone_in_use')
  })

  it('recovers a lost phone with a one-time recovery code', async () => {
    const userId = await insertTestUser(pool, { phone: '+8613800000731' })
    const oldSession = await insertUserSession(pool, userId)

    const issued = await app.inject({
      method: 'POST',
      url: '/v1/me/recovery-code',
      headers: bearer(oldSession)
    })
    expect(issued.statusCode).toBe(201)
    const recoveryCode = (issued.json() as { code: string }).code

    const status = await app.inject({
      method: 'GET',
      url: '/v1/me/recovery-code',
      headers: bearer(oldSession)
    })
    expect((status.json() as { active: boolean }).active).toBe(true)

    const requestCode = await app.inject({
      method: 'POST',
      url: '/v1/auth/recovery/code',
      payload: { recoveryCode, phone: '+8613800000732' }
    })
    expect(requestCode.statusCode).toBe(202)

    const complete = await app.inject({
      method: 'POST',
      url: '/v1/auth/recovery/complete',
      payload: {
        recoveryCode,
        phone: '+8613800000732',
        code: sms.latestCode('+8613800000732')
      }
    })
    expect(complete.statusCode).toBe(200)
    const body = complete.json() as { token: string; user: { phone: string } }
    expect(body.user.phone).toBe('+8613800000732')
    expect(await sessionWorks(body.token)).toBe(true)
    expect(await sessionWorks(oldSession)).toBe(false)

    const replay = await app.inject({
      method: 'POST',
      url: '/v1/auth/recovery/code',
      payload: { recoveryCode, phone: '+8613800000733' }
    })
    expect(replay.statusCode).toBe(400)
    expect((replay.json() as { error: { code: string } }).error.code).toBe('recovery_code_invalid')
  })

  it('revokes recovery codes when the account is deleted', async () => {
    const userId = await insertTestUser(pool, { phone: '+8613800000741' })
    const sessionToken = await insertUserSession(pool, userId)
    const issued = await app.inject({
      method: 'POST',
      url: '/v1/me/recovery-code',
      headers: bearer(sessionToken)
    })
    const recoveryCode = (issued.json() as { code: string }).code

    const deleteCodeRequest = await app.inject({
      method: 'POST',
      url: '/v1/me/delete/code',
      headers: bearer(sessionToken)
    })
    expect(deleteCodeRequest.statusCode, deleteCodeRequest.body).toBe(202)

    const deletion = await app.inject({
      method: 'POST',
      url: '/v1/me/delete',
      headers: { ...bearer(sessionToken), 'idempotency-key': `delete-${userId}` },
      payload: {
        confirmation: 'DELETE_MY_SOMA_ACCOUNT',
        code: sms.latestCode('+8613800000741')
      }
    })
    expect(deletion.statusCode, deletion.body).toBe(202)
    await pool.query(
      `UPDATE account_deletion_requests SET finalize_at = now() - interval '1 second'
       WHERE user_id = $1`,
      [userId]
    )
    await finalizeDueSomaAccountDeletions(pool)

    const requestCode = await app.inject({
      method: 'POST',
      url: '/v1/auth/recovery/code',
      payload: { recoveryCode, phone: '+8613800000742' }
    })
    expect(requestCode.statusCode).toBe(400)
  })
})
