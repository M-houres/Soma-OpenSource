import {
  createCipheriv,
  createSign,
  generateKeyPairSync,
  randomBytes,
  randomUUID
} from 'node:crypto'
import { resolve } from 'node:path'
import type { FastifyInstance } from 'fastify'
import type pg from 'pg'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { buildApp } from '../../src/app.js'
import type { WechatConfig } from '../../src/config.js'
import { runMigrations, runSeedFiles } from '../../src/db/migrate.js'
import { createPool } from '../../src/db/pool.js'
import { UnconfiguredSmsSender } from '../../src/providers/sms.js'
import { WechatPayProvider } from '../../src/providers/wechat-pay.js'
import { createTestConfig, insertTestUser, resetDatabase } from '../support/test-app.js'

// Exercises the shipped `/v1/webhooks/wechat/pay` route with the real WeChat Pay API v3 wire
// format: RSA-SHA256 header signature over `timestamp\nnonce\nbody\n` and an AES-256-GCM encrypted
// resource. Keys are generated locally, so this proves the runtime contract without a merchant
// account. A merchant-account run still has to happen before launch.

const apiV3Key = '0123456789abcdef0123456789abcdef'
const platformSerialNo = 'TESTPLATFORM0001'
const merchantKeys = generateKeyPairSync('rsa', { modulusLength: 2048 })
const platformKeys = generateKeyPairSync('rsa', { modulusLength: 2048 })
const impostorKeys = generateKeyPairSync('rsa', { modulusLength: 2048 })

const wechat: WechatConfig = {
  mchId: '1900000109',
  appId: 'wx1234567890abcdef',
  merchantSerialNo: 'TESTMERCHANTSERIAL01',
  merchantPrivateKeyPem: merchantKeys.privateKey
    .export({ format: 'pem', type: 'pkcs8' })
    .toString(),
  platformCertificatePem: platformKeys.publicKey.export({ format: 'pem', type: 'spki' }).toString(),
  platformSerialNo,
  apiV3Key,
  notifyUrl: 'https://api.soma.test/v1/webhooks/wechat/pay',
  apiBaseUrl: 'https://api.mch.weixin.qq.com'
}

const config = createTestConfig({ wechat })

interface NotificationOptions {
  eventType?: string
  transaction: Record<string, unknown>
  timestamp?: number
  serial?: string
  signingKey?: typeof platformKeys.privateKey
}

interface SignedNotification {
  body: string
  headers: Record<string, string>
}

function encryptResource(transaction: Record<string, unknown>): {
  ciphertext: string
  nonce: string
  associatedData: string
} {
  const nonce = randomBytes(6).toString('hex')
  const associatedData = 'transaction'
  const cipher = createCipheriv(
    'aes-256-gcm',
    Buffer.from(apiV3Key, 'utf8'),
    Buffer.from(nonce, 'utf8')
  )
  cipher.setAAD(Buffer.from(associatedData, 'utf8'))
  const encrypted = Buffer.concat([
    cipher.update(JSON.stringify(transaction), 'utf8'),
    cipher.final()
  ])
  return {
    ciphertext: Buffer.concat([encrypted, cipher.getAuthTag()]).toString('base64'),
    nonce,
    associatedData
  }
}

function buildNotification(options: NotificationOptions): SignedNotification {
  const resource = encryptResource(options.transaction)
  const body = JSON.stringify({
    id: `EVT${randomUUID().replaceAll('-', '').toUpperCase()}`,
    create_time: new Date().toISOString(),
    event_type: options.eventType ?? 'TRANSACTION.SUCCESS',
    resource_type: 'encrypt-resource',
    summary: '支付成功',
    resource: {
      algorithm: 'AEAD_AES_256_GCM',
      ciphertext: resource.ciphertext,
      associated_data: resource.associatedData,
      nonce: resource.nonce,
      original_type: 'transaction'
    }
  })
  const timestamp = String(options.timestamp ?? Math.floor(Date.now() / 1000))
  const nonce = randomBytes(8).toString('hex')
  const signature = createSign('RSA-SHA256')
    .update(`${timestamp}\n${nonce}\n${body}\n`, 'utf8')
    .sign(options.signingKey ?? platformKeys.privateKey, 'base64')
  return {
    body,
    headers: {
      'content-type': 'application/json',
      'wechatpay-timestamp': timestamp,
      'wechatpay-nonce': nonce,
      'wechatpay-signature': signature,
      'wechatpay-serial': options.serial ?? platformSerialNo
    }
  }
}

describe('wechat pay callback contract', () => {
  let pool: pg.Pool
  let app: FastifyInstance
  let packageId: string

  const createPendingOrder = async (input: {
    amountCents: number
    points: number
  }): Promise<{ userId: string; orderId: string; orderNo: string }> => {
    const userId = await insertTestUser(pool, {
      phone: `+86139${randomUUID().slice(0, 8)}`
    })
    const orderNo = `SO${randomUUID().replaceAll('-', '').slice(0, 20).toUpperCase()}`
    const result = await pool.query<{ id: string }>(
      `INSERT INTO orders (
         order_no, user_id, kind, credit_package_id, status, amount_cents,
         currency, points_to_grant, payment_provider, idempotency_key, expires_at
       ) VALUES ($1, $2, 'credit_package', $3, 'pending_payment', $4, 'CNY', $5,
                 'wechat', $6, now() + interval '1 hour')
       RETURNING id`,
      [orderNo, userId, packageId, input.amountCents, input.points, `k-${randomUUID()}`]
    )
    const orderId = result.rows[0]?.id
    if (!orderId) throw new Error('Order insert failed.')
    return { userId, orderId, orderNo }
  }

  const balanceOf = async (userId: string): Promise<number> => {
    const result = await pool.query<{ balance: string }>(
      'SELECT balance FROM credit_accounts WHERE user_id = $1',
      [userId]
    )
    return Number(result.rows[0]?.balance ?? '0')
  }

  const orderState = async (
    orderId: string
  ): Promise<{ status: string; points_granted: string }> => {
    const result = await pool.query<{ status: string; points_granted: string }>(
      'SELECT status, points_granted FROM orders WHERE id = $1',
      [orderId]
    )
    const row = result.rows[0]
    if (!row) throw new Error('Order missing.')
    return row
  }

  const postNotification = async (notification: SignedNotification) =>
    app.inject({
      method: 'POST',
      url: '/v1/webhooks/wechat/pay',
      payload: notification.body,
      headers: notification.headers
    })

  beforeAll(async () => {
    pool = createPool(config)
    await resetDatabase(pool)
    await runMigrations(pool, resolve(process.cwd(), 'migrations'))
    await runSeedFiles(pool, resolve(process.cwd(), 'seeds'))
    app = await buildApp({
      config,
      pool,
      smsSender: new UnconfiguredSmsSender(),
      paymentProvider: new WechatPayProvider(wechat),
      closePoolOnShutdown: false
    })
    const pkg = await pool.query<{ id: string }>(
      `INSERT INTO credit_packages (code, name, price_cents, points)
       VALUES ($1, 'Callback contract pack', 1000, 1000)
       RETURNING id`,
      [`WX_CONTRACT_${randomUUID().slice(0, 8).toUpperCase()}`]
    )
    const id = pkg.rows[0]?.id
    if (!id) throw new Error('Package insert failed.')
    packageId = id
  }, 60_000)

  afterAll(async () => {
    await app.close()
    await pool.end()
  })

  it('credits a signed, encrypted TRANSACTION.SUCCESS exactly once', async () => {
    const order = await createPendingOrder({ amountCents: 1000, points: 1000 })
    const notification = buildNotification({
      transaction: {
        mchid: wechat.mchId,
        appid: wechat.appId,
        out_trade_no: order.orderNo,
        transaction_id: `42000${randomUUID().replaceAll('-', '').slice(0, 20)}`,
        trade_state: 'SUCCESS',
        success_time: new Date().toISOString(),
        amount: { total: 1000, payer_total: 1000, currency: 'CNY' }
      }
    })

    const response = await postNotification(notification)
    expect(response.statusCode, response.body).toBe(200)
    expect(response.json()).toEqual({ code: 'SUCCESS', message: '成功' })
    await expect(orderState(order.orderId)).resolves.toMatchObject({
      status: 'paid',
      points_granted: '1000'
    })
    await expect(balanceOf(order.userId)).resolves.toBe(1000)

    const replay = await postNotification(notification)
    expect(replay.statusCode, replay.body).toBe(200)
    await expect(balanceOf(order.userId)).resolves.toBe(1000)
    const events = await pool.query<{ count: string }>(
      'SELECT count(*)::text AS count FROM payment_events WHERE order_id = $1',
      [order.orderId]
    )
    expect(events.rows[0]?.count).toBe('1')
  })

  it('rejects a callback signed by any key other than the platform certificate', async () => {
    const order = await createPendingOrder({ amountCents: 1000, points: 1000 })
    const notification = buildNotification({
      signingKey: impostorKeys.privateKey,
      transaction: {
        mchid: wechat.mchId,
        out_trade_no: order.orderNo,
        amount: { total: 1000, currency: 'CNY' }
      }
    })

    const response = await postNotification(notification)
    expect(response.statusCode, response.body).toBe(401)
    expect(response.json().error.code).toBe('invalid_signature')
    await expect(orderState(order.orderId)).resolves.toMatchObject({ status: 'pending_payment' })
    await expect(balanceOf(order.userId)).resolves.toBe(0)
  })

  it('rejects stale timestamps and unknown platform serials before decrypting', async () => {
    const order = await createPendingOrder({ amountCents: 1000, points: 1000 })
    const stale = buildNotification({
      timestamp: Math.floor(Date.now() / 1000) - 600,
      transaction: { out_trade_no: order.orderNo, amount: { total: 1000, currency: 'CNY' } }
    })
    const staleResponse = await postNotification(stale)
    expect(staleResponse.statusCode, staleResponse.body).toBe(401)
    expect(staleResponse.json().error.code).toBe('stale_signature')

    const wrongSerial = buildNotification({
      serial: 'SOMEOTHERPLATFORM',
      transaction: { out_trade_no: order.orderNo, amount: { total: 1000, currency: 'CNY' } }
    })
    const serialResponse = await postNotification(wrongSerial)
    expect(serialResponse.statusCode, serialResponse.body).toBe(401)
    expect(serialResponse.json().error.code).toBe('invalid_signature_serial')
    await expect(balanceOf(order.userId)).resolves.toBe(0)
  })

  it('records an amount mismatch without granting points', async () => {
    const order = await createPendingOrder({ amountCents: 1000, points: 1000 })
    const notification = buildNotification({
      transaction: {
        mchid: wechat.mchId,
        appid: wechat.appId,
        out_trade_no: order.orderNo,
        trade_state: 'SUCCESS',
        amount: { total: 1, currency: 'CNY' }
      }
    })

    const response = await postNotification(notification)
    expect(response.statusCode, response.body).toBe(200)
    await expect(orderState(order.orderId)).resolves.toMatchObject({
      status: 'pending_payment',
      points_granted: '0'
    })
    await expect(balanceOf(order.userId)).resolves.toBe(0)
    const events = await pool.query<{ processing_status: string }>(
      'SELECT processing_status FROM payment_events WHERE order_id = $1',
      [order.orderId]
    )
    expect(events.rows.map((row) => row.processing_status)).toContain('amount_mismatch')
  })

  it('rejects a callback whose merchant identity does not match the configuration', async () => {
    const order = await createPendingOrder({ amountCents: 1000, points: 1000 })
    const notification = buildNotification({
      transaction: {
        mchid: '1900000999',
        out_trade_no: order.orderNo,
        trade_state: 'SUCCESS',
        amount: { total: 1000, currency: 'CNY' }
      }
    })

    const response = await postNotification(notification)
    expect(response.statusCode, response.body).toBe(400)
    expect(response.json().error.code).toBe('payment_merchant_mismatch')
    await expect(balanceOf(order.userId)).resolves.toBe(0)
  })
})
