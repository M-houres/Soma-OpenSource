import { describe, expect, it, vi } from 'vitest'

import type { DatabaseClient } from '../../src/db/transaction.js'
import { deleteSomaAccount } from '../../src/services/account-lifecycle.js'

const userId = '6f7db0c8-8c35-4f13-9bb2-0e73c9f10261'

const userRow = {
  id: userId,
  phone: '+8613800000000',
  status: 'active',
  display_name: null,
  phone_verified_at: null,
  last_login_at: null,
  created_at: new Date('2026-11-01T00:00:00.000Z'),
  updated_at: new Date('2026-11-01T00:00:00.000Z')
}

const databaseWithReservation = (
  status: string
): {
  database: DatabaseClient
  statements: string[]
} => {
  const statements: string[] = []
  const query = vi.fn(async (sql: string) => {
    statements.push(sql)
    if (sql.includes('FROM users WHERE id = $1 FOR UPDATE')) {
      return { rows: [userRow], rowCount: 1 }
    }
    if (sql.includes('FROM account_deletions')) {
      return { rows: [], rowCount: 0 }
    }
    if (sql.includes('FROM usage_reservations')) {
      return { rows: [{ status }], rowCount: 1 }
    }
    throw new Error(`Unexpected query: ${sql}`)
  })
  return {
    database: { query } as unknown as DatabaseClient,
    statements
  }
}

describe('Soma account deletion billing guards', () => {
  it.each([
    ['pending_settlement', 'account_has_pending_settlement'],
    ['in_flight', 'account_has_active_model_call']
  ])('refuses deletion while a reservation is %s', async (status, errorCode) => {
    const { database, statements } = databaseWithReservation(status)

    await expect(
      deleteSomaAccount(database, {
        userId,
        actorType: 'user',
        actorId: userId
      })
    ).rejects.toMatchObject({ statusCode: 409, code: errorCode })

    expect(statements.some((sql) => sql.includes('FROM usage_reservations'))).toBe(true)
    expect(statements.some((sql) => /UPDATE\s+users/u.test(sql))).toBe(false)
  })
})
